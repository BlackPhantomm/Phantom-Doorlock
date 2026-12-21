// Phantom Doorlock against a real FasterMP server with XEL, and players
// who send what their games would. Uses XEL's test harness:
//   XEL=<path to the xel repo> SIXM_SERVER=... SIXM_RESOURCES=... node tests/doorlock.test.mjs
// The server and the test player (TESTCLIENT) must be the same FasterMP build: the
// server turns other builds away.
import { cpSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const xel = process.env.XEL;
if (!xel) { console.error('Set XEL to a checkout of the XEL repository (its tests/harness.mjs is used).'); process.exit(2); }
const { Server, test, finish, until, sleep } = await import(join(xel, 'tests/harness.mjs'));
const here = dirname(fileURLToPath(import.meta.url));

const E = 'phantomdoorlock:';
const HASH = '6812ab5a722ab8ad';
const DOOR_AT = [100, 200, 30];

async function server(extra = '') {
  const s = new Server({ ours: ['xel_core'] });
  cpSync(join(here, '..', 'phantomdoorlock'), join(s.dir, 'resources', 'phantomdoorlock'), { recursive: true });
  if (extra) writeFileSync(join(s.dir, 'resources', 'phantomdoorlock', 'config.luau'),
    (await import('node:fs')).readFileSync(join(here, '..', 'phantomdoorlock', 'config.luau'), 'utf8') + '\n' + extra + '\n');
  writeFileSync(join(s.dir, 'server.toml'), 'empty_world = true\n');
  await s.start();
  await s.line(/phantomdoorlock\] \d+ doors loaded/);
  await s.line(/XEL [\d.]+ ready/, 20000);
  return s;
}

// A player with a character, standing somewhere.
async function person(s, name, at = DOOR_AT) {
  const p = await s.join(name, at);
  await sleep(500);
  await p.hello();
  await p.create(name, 'Test');
  p.emit(E + 'hello');
  await p.next(E + 'doors');
  return p;
}

// Waits after a save look at everything a player got (from 0): the broadcast can
// reach them before the saver hears back.
const last = (p, name) => [...p.events].reverse().find((e) => e.name === name);
const result = (p, from) => p.next(E + 'result', () => true, 8000, from).then((e) => e.args);

async function admin(s, name = 'Ann') {
  const a = await person(s, name);
  await s.run(`setgroup ${a.id} admin`, /admin/);
  await until('admin data', () => a.data.group === 'admin');
  return a;
}

async function save(a, door) {
  const from = a.events.length;
  a.emit(E + 'editor', 'save', door);
  const e = await a.next(E + 'editor', (args) => args[1] === 'ok' || args[1] === 'error', 8000, from);
  return { status: e.args[1], text: e.args[2], data: e.args[0] };
}

const door = (extra = {}) => ({
  name: 'Front Desk', group: 'mrpd',
  parts: [{ hash: HASH, x: DOOR_AT[0] + 1, y: DOOR_AT[1] + 1, z: DOOR_AT[2] }],
  start_locked: true, reach: 2, auto_lock: 0,
  access: { jobs: [{ name: 'police', grade: 1 }] },
  ...extra,
});

await test('an admin makes a door; the job gets in, nobody else does', async () => {
  const s = await server();
  try {
    const ann = await admin(s);
    const bob = await person(s, 'Bob');
    const saved = await save(ann, door());
    if (saved.status !== 'ok') throw new Error('save: ' + saved.text);
    const d = saved.data.doors[0];
    if (!d || !d.locked || d.parts[0].hash !== HASH) throw new Error(JSON.stringify(d));
    if (!saved.data.policy) throw new Error('door policy not seen as available');
    // Everyone hears of it, without access lists or keys.
    const list = await bob.next(E + 'doors', (a) => a[0].length === 1, 8000, 0);
    if (list.args[0][0].access) throw new Error('access sent to players');

    let from = bob.events.length;
    bob.emit(E + 'use', d.id);
    let [kind] = await result(bob, from);
    if (kind !== 'error') throw new Error('bob without a job got ' + kind);

    await s.run(`setjob ${bob.id} police 2`, /police/);
    await bob.next(E + 'access', (a) => Array.isArray(a[0]) && a[0].includes(d.id), 8000, 0);
    from = bob.events.length;
    bob.emit(E + 'use', d.id);
    [kind] = await result(bob, from);
    if (kind !== 'unlocked') throw new Error('police got ' + kind);
    await ann.next(E + 'state', (a) => a[0] === d.id && a[1] === false, 8000, 0);

    // From across the street, no.
    bob.move([150, 260, 30]);
    await sleep(400);
    from = bob.events.length;
    bob.emit(E + 'use', d.id);
    const [k2, msg] = await result(bob, from);
    if (k2 !== 'error' || !/far/.test(msg)) throw new Error('far away: ' + k2 + ' ' + msg);
    if (s.errors().length) throw new Error(s.errors().join('\n'));
  } finally { await s.remove(); }
});

await test('passcodes, and a lockout after wrong ones', async () => {
  const s = await server('Config.passcode_tries = 3');
  try {
    const ann = await admin(s);
    const carl = await person(s, 'Carl');
    const { data } = await save(ann, door({ access: { passcode: '4321' } }));
    const id = data.doors[0].id;
    if (data.doors[0].access.passcode !== '4321') throw new Error('editor should see the code');
    const pub = (await carl.next(E + 'doors', (a) => a[0].length === 1, 8000, 0)).args[0][0];
    if (!pub.keypad || JSON.stringify(pub).includes('4321')) throw new Error('code leaked to players: ' + JSON.stringify(pub));

    let from = carl.events.length;
    carl.emit(E + 'code', id, '4321');
    if ((await result(carl, from))[0] !== 'unlocked') throw new Error('right code refused');
    for (let i = 0; i < 3; i++) {
      from = carl.events.length;
      carl.emit(E + 'code', id, '0000');
      const [k] = await result(carl, from);
      if (k !== 'denied') throw new Error('wrong code: ' + k);
      await sleep(900);
    }
    from = carl.events.length;
    carl.emit(E + 'code', id, '4321');
    const [k, msg] = await result(carl, from);
    if (k !== 'denied' || !/Try again/.test(msg)) throw new Error('no lockout: ' + k + ' ' + msg);
  } finally { await s.remove(); }
});

await test('auto-lock, groups and the log', async () => {
  const s = await server();
  try {
    const ann = await admin(s);
    const bob = await person(s, 'Bob');
    await s.run(`setjob ${bob.id} police 1`, /police/);
    const a = await save(ann, door({ auto_lock: 2 }));
    const b = await save(ann, door({ name: 'Armory', parts: [{ hash: 'a4c09f11e0b2d377', x: 96, y: 203, z: 30 }, { hash: 'a4c09f11e0b2d378', x: 97, y: 203, z: 30 }] }));
    if (a.status !== 'ok' || b.status !== 'ok') throw new Error(a.text + ' / ' + b.text);
    const [d1] = a.data.doors;
    await bob.next(E + 'access', (x) => Array.isArray(x[0]) && x[0].length === 2, 8000, 0);
    let from = bob.events.length;
    bob.emit(E + 'use', d1.id);
    await result(bob, from);
    await bob.next(E + 'state', (x) => x[0] === d1.id && x[1] === true && x[2] === 'auto', 6000, from);

    // A cop locks down the station; a stranger can't open it again.
    const carl = await person(s, 'Carl');
    from = bob.events.length;
    bob.say('/doorgroup mrpd unlock');
    const [k] = await result(bob, from);
    if (k !== 'unlocked') throw new Error('group unlock: ' + k);
    from = carl.events.length;
    carl.say('/doorgroup mrpd lock');
    const [k2] = await result(carl, from);
    if (k2 !== 'error') throw new Error('stranger locked the group');

    from = ann.events.length;
    ann.emit(E + 'editor', 'logs');
    const logs = (await ann.next(E + 'logs', () => true, 8000, from)).args[0];
    if (!logs.some((l) => l.how === 'auto') || !logs.some((l) => l.how === 'group')) throw new Error(JSON.stringify(logs));
    if (JSON.stringify(logs).includes('.key')) throw new Error('keys in the log');
  } finally { await s.remove(); }
});

await test('lockpicks: the item, the time it takes, and an alert', async () => {
  const s = await server();
  try {
    const ann = await admin(s);
    const cop = await person(s, 'Cop', [400, 400, 30]);
    await s.run(`setjob ${cop.id} police 0`, /police/);
    await s.run(`setduty ${cop.id} on`).catch(() => {});
    const { data } = await save(ann, door({ pick: true, pick_level: 'easy', alert: true }));
    const id = data.doors[0].id;
    const dan = await person(s, 'Dan');

    let from = dan.events.length;
    dan.emit(E + 'pick_start', id);
    const [k, msg] = await result(dan, from);
    if (k !== 'denied' || !/Lockpick/i.test(msg)) throw new Error('no item: ' + k + ' ' + msg);

    await s.run(`giveitem ${dan.id} lockpick 2`, /lockpick/);
    await sleep(300);
    from = dan.events.length;
    dan.emit(E + 'pick_start', id);
    const go = (await dan.next(E + 'pick_go', () => true, 8000, from)).args;
    // Won at once: no person is that fast.
    dan.emit(E + 'pick_done', go[1], true);
    const [k2] = await result(dan, from);
    if (k2 === 'unlocked') throw new Error('an instant win was taken');
    if (data.doors[0].locked !== true) throw new Error('door not locked to begin with');

    await sleep(20500); // the cooldown
    from = dan.events.length;
    dan.emit(E + 'pick_start', id);
    const go2 = (await dan.next(E + 'pick_go', () => true, 8000, from)).args;
    await sleep(go2[2].pins * 600);
    dan.emit(E + 'pick_done', go2[1], true);
    const [k3] = await result(dan, from);
    if (k3 !== 'unlocked') throw new Error('a fair pick got ' + k3);
    // A ticket is used once.
    from = dan.events.length;
    dan.emit(E + 'pick_done', go2[1], true);
    await sleep(600);
    if (dan.events.slice(from).some((e) => e.name === E + 'state')) throw new Error('ticket used twice');
  } finally { await s.remove(); }
});

await test('the editor turns away strangers and rubbish', async () => {
  const s = await server();
  try {
    const ann = await admin(s);
    const eve = await person(s, 'Eve');
    let from = eve.events.length;
    eve.emit(E + 'editor', 'save', door());
    const [k] = await result(eve, from);
    if (k !== 'error') throw new Error('stranger saved a door');

    const bad = [
      [door({ name: '' }), /name/],
      [door({ parts: [] }), /at least one/],
      [door({ parts: [{ hash: 'nothex!', x: 1, y: 1, z: 1 }] }), /16 hex/],
      [door({ parts: [{ hash: HASH, x: 'a', y: 1, z: 1 }] }), /position/],
      [door({ access: { passcode: '12' } }), /3 to 8/],
      [door({ parts: Array.from({ length: 5 }, (_, i) => ({ hash: HASH.slice(0, 15) + i, x: 1, y: 1, z: 1 })) }), /At most/],
      ['just text', /Bad door/],
    ];
    for (const [d, why] of bad) {
      const r = await save(ann, d);
      if (r.status !== 'error' || !why.test(r.text)) throw new Error(`${JSON.stringify(d).slice(0, 80)} → ${r.status} ${r.text}`);
    }
    const ok = await save(ann, door());
    const again = await save(ann, door({ name: 'Copy' }));
    if (ok.status !== 'ok' || again.status !== 'error' || !/already part/.test(again.text)) throw new Error('same door twice: ' + again.text);
    // A player by an online ref becomes a stored entry the editor sees without a key.
    const payload = ok.data;
    const ref = payload.online.find((o) => o.name.startsWith('Eve')).ref;
    const d = { ...door(), id: payload.doors[0].id, access: { players: [{ ref }] } };
    const r = await save(ann, d);
    const people = r.data.doors[0].access.players;
    if (r.status !== 'ok' || people.length !== 1 || people[0].key || !people[0].ref) throw new Error(JSON.stringify(people));
    await eve.next(E + 'access', (a) => Array.isArray(a[0]) && a[0].includes(d.id), 8000, 0);
    if (s.errors().length) throw new Error(s.errors().join('\n'));
  } finally { await s.remove(); }
});

await test('doors come back after a restart, in their start state', async () => {
  const s = await server();
  try {
    const ann = await admin(s);
    const { data } = await save(ann, door({ start_locked: false }));
    const id = data.doors[0].id;
    ann.emit(E + 'editor', 'set', id, true);
    await ann.next(E + 'state', (a) => a[0] === id && a[1] === true);
    await s.run('restart phantomdoorlock', /1 doors loaded/);
    ann.emit(E + 'hello');
    const list = (await ann.next(E + 'doors', (a) => a[0].length === 1)).args[0];
    if (list[0].locked !== false || list[0].name !== 'Front Desk') throw new Error(JSON.stringify(list));
    await s.run('doorlock', /#1 Front Desk \[mrpd\] unlocked/);
    if (s.errors().length) throw new Error(s.errors().join('\n'));
  } finally { await s.remove(); }
});

await test('kept open or unlocked: nothing locks it until the hold is off', async () => {
  const s = await server();
  try {
    const ann = await admin(s);
    const bob = await person(s, 'Bob');
    const carl = await person(s, 'Carl');
    await s.run(`setjob ${bob.id} police 1`, /police/);
    const saved = await save(ann, door({ hold: 'open', auto_lock: 2 }));
    if (saved.status !== 'ok') throw new Error('save: ' + saved.text);
    const d = saved.data.doors[0];
    if (d.locked !== false || d.hold !== 'open') throw new Error('held door: ' + JSON.stringify(d));
    const pub = (await bob.next(E + 'doors', (a) => a[0].length === 1, 8000, 0)).args[0][0];
    if (pub.hold !== 'open' || pub.locked !== false) throw new Error('players see: ' + JSON.stringify(pub));
    await bob.next(E + 'access', (a) => Array.isArray(a[0]) && a[0].includes(d.id), 8000, 0);

    // A key, the editor's switch and a group lock all leave it alone.
    let from = bob.events.length;
    bob.emit(E + 'use', d.id);
    const [k1, m1] = await result(bob, from);
    if (k1 !== 'denied' || !/kept open/.test(m1)) throw new Error('key on a held door: ' + k1 + ' ' + m1);
    from = ann.events.length;
    ann.emit(E + 'editor', 'set', d.id, true);
    const r = await ann.next(E + 'editor', (a) => a[1] === 'ok' || a[1] === 'error', 8000, from);
    if (r.args[1] !== 'error' || r.args[0].doors[0].locked !== false) throw new Error('editor locked a held door');
    from = bob.events.length;
    bob.say('/doorgroup mrpd lock');
    const [, m2] = await result(bob, from);
    if (!/0 doors locked/.test(m2)) throw new Error('group lock: ' + m2);
    await sleep(2600);
    await s.run('doorlock', /#1 Front Desk \[mrpd\] held open/);

    // Strangers can't switch it; someone with access can, and auto-lock counts again.
    from = carl.events.length;
    carl.say('/doorhold 1 off');
    if ((await result(carl, from))[0] !== 'error') throw new Error('a stranger switched the hold');
    from = bob.events.length;
    bob.say('/doorhold mrpd off');
    const [k3, m3] = await result(bob, from);
    if (k3 !== 'ok' || !/normally/.test(m3)) throw new Error('hold off: ' + k3 + ' ' + m3);
    await bob.next(E + 'state', (a) => a[0] === d.id && a[1] === true && a[2] === 'auto', 6000, from);

    // Kept unlocked from the editor's quick switch, and still so after a restart.
    from = ann.events.length;
    ann.emit(E + 'editor', 'hold', d.id, 'unlocked');
    const h = await ann.next(E + 'editor', (a) => a[1] === 'ok' || a[1] === 'error', 8000, from);
    if (h.args[1] !== 'ok' || h.args[0].doors[0].hold !== 'unlocked' || h.args[0].doors[0].locked !== false) {
      throw new Error('quick hold: ' + JSON.stringify(h.args));
    }
    await s.run('restart phantomdoorlock', /1 doors loaded/);
    from = ann.events.length;
    ann.emit(E + 'hello');
    const list = (await ann.next(E + 'doors', (a) => a[0].length === 1, 8000, from)).args[0];
    if (list[0].locked !== false || list[0].hold !== 'unlocked') throw new Error('after restart: ' + JSON.stringify(list[0]));
    await s.run('doorlock', /#1 Front Desk \[mrpd\] held unlocked/);

    from = ann.events.length;
    ann.emit(E + 'editor', 'logs');
    const logs = (await ann.next(E + 'logs', () => true, 8000, from)).args[0];
    // Kept through the restart too.
    for (const a of ['held open', 'hold off', 'held unlocked']) {
      if (!Array.isArray(logs) || !logs.some((l) => l.action === a)) throw new Error('no "' + a + '" in the log: ' + JSON.stringify(logs.map((l) => l.action)));
    }
    if (s.errors().length) throw new Error(s.errors().join('\n'));
  } finally { await s.remove(); }
});

await test('the entity finder: editors only, players in range, a short wait between scans', async () => {
  const s = await server();
  try {
    const ann = await admin(s);
    const bob = await person(s, 'Bob', [DOOR_AT[0] + 6, DOOR_AT[1], DOOR_AT[2]]);
    const far = await person(s, 'Fay', [DOOR_AT[0] + 400, DOOR_AT[1], DOOR_AT[2]]);
    await sleep(600); // positions reach the server

    let from = ann.events.length;
    ann.emit(E + 'editor', 'find', 20);
    const found = await ann.next(E + 'found', () => true, 8000, from);
    const [items, status] = found.args;
    if (status !== 'ok') throw new Error('status ' + status);
    const list = Array.isArray(items) ? items : [];
    const me = list.find((i) => i.cat === 'player' && i.you);
    const near = list.find((i) => i.cat === 'player' && i.id === String(bob.id));
    if (!me || !near) throw new Error('players missing: ' + JSON.stringify(list));
    if (list.some((i) => i.id === String(far.id) && i.cat === 'player')) throw new Error('a player 400 m away was in a 20 m scan');
    if (Math.abs(near.distance - 6) > 1.5) throw new Error('distance ' + near.distance);
    if (list.some((i) => i.distance > 20)) throw new Error('something beyond the range');

    // At once again: too soon.
    from = ann.events.length;
    ann.emit(E + 'editor', 'find', 20);
    const again = await ann.next(E + 'found', () => true, 8000, from);
    if (again.args[1] !== 'busy') throw new Error('no wait between scans: ' + again.args[1]);

    // A player who isn't an editor gets nothing but a refusal.
    from = bob.events.length;
    bob.emit(E + 'editor', 'find', 50);
    const [kind] = await result(bob, from);
    if (kind !== 'error') throw new Error('stranger got ' + kind);
    await sleep(500);
    if (bob.events.slice(from).some((e) => e.name === E + 'found')) throw new Error('stranger got a scan');
    if (s.errors().length) throw new Error(s.errors().join('\n'));
  } finally { await s.remove(); }
});

finish();
