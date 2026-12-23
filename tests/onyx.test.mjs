// Phantom Doorlock with the Onyx framework, against a real FasterMP server.
// Besides what doorlock.test.mjs needs:
//   ONYX=<path to the onyx repo>
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const { XEL, ONYX } = process.env;
if (!XEL || !ONYX) { console.error('Set XEL (its tests/harness.mjs is used) and ONYX to checkouts of those repositories.'); process.exit(2); }
const { Server, test, finish, until, sleep } = await import(join(XEL, 'tests/harness.mjs'));
const here = dirname(fileURLToPath(import.meta.url));

const E = 'phantomdoorlock:';
const HASH = '6812ab5a722ab8ad';
const DOOR_AT = [100, 200, 30];
// The same, whatever order the fields come in.
const text = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));
const eq = (a, b, what) => { if (text(a) !== text(b)) throw new Error(`${what}: ${JSON.stringify(a)} instead of ${JSON.stringify(b)}`); };
const yes = (v, what) => { if (!v) throw new Error(what); };
const arr = (v) => (Array.isArray(v) ? v : []);
const clean = (s) => { const e = s.errors().filter((l) => /phantom|onyx|shop|sneak/.test(l)); if (e.length) throw new Error(e.join('\n')); };

// `on <function of Onyx> ...` and `door <function of ours> ...` in the console.
const SHOP = `
local function value(a)
    if a == "nil" then return nil elseif a == "true" then return true elseif a == "false" then return false end
    return tonumber(a) or a
end
local function ask(tag, to)
    register_command(tag .. NAME, function(_, args)
        local fn, n = table.remove(args, 1), #args
        local vals = {}
        for i, a in ipairs(args) do vals[i] = value(a) end
        local out = table.pack(call(to, fn, table.unpack(vals, 1, n)))
        print("RESULT " .. json.encode({ out[1] == nil and "nil" or out[1], out[2] == nil and "" or out[2] }))
    end)
end
ask("on", "onyx")
ask("door", "phantomdoorlock")
local function later(text) print("CHAR " .. text) end
register_command("make" .. NAME, function(_, args)
    local ok, why = call("onyx", "CreateCharacter", tonumber(args[1]), { first = args[2], last = "Test", birth = "1990-01-31" },
        function(c, no) later(c and c.id or no) end)
    if not ok then later(why) end
end)
register_command("pick" .. NAME, function(_, args)
    local ok, why = call("onyx", "PickCharacter", tonumber(args[1]), tonumber(args[2]), function(done, no) later(done and "playing" or no) end)
    if not ok then later(why) end
end)
register_command("rank" .. NAME, function(_, args)
    execute("add_ace identifier." .. player(tonumber(args[1])).key .. " onyx.rank." .. args[2] .. " allow")
end)
-- What Onyx has in its log about doors.
on("onyx:log", function(e) if e.category == "doors" then print("DOORLOG " .. e.text) end end)
`;

async function serve({ onyx = true, empty = true, config = '' } = {}) {
  const s = new Server({ ours: ['xel_core'], stocks: [] });
  const to = join(s.dir, 'resources');
  rmSync(join(to, 'xel_core'), { recursive: true });
  cpSync(join(here, '..', 'phantomdoorlock'), join(to, 'phantomdoorlock'), { recursive: true });
  for (const [name, tag] of [['shop', ''], ['sneak', '_sneak']]) {
    mkdirSync(join(to, name));
    writeFileSync(join(to, name, 'resource.toml'), 'description = "test"\nserver_scripts = ["server.luau"]\n');
    writeFileSync(join(to, name, 'server.luau'), `local NAME = "${tag}"\n` + SHOP);
  }
  const append = (file, text) => writeFileSync(join(to, file), '\n' + text + '\n', { flag: 'a' });
  if (onyx) {
    cpSync(join(ONYX, 'resources/onyx'), join(to, 'onyx'), { recursive: true });
    append('onyx/config/access.luau', 'Config.access.scripts.shop = { doors = true, jobs = true, gangs = true, characters = true }');
    append('onyx/config/settings.luau', 'Config.save_seconds = 0.2');
  }
  if (config) append('phantomdoorlock/config.luau', config);
  writeFileSync(join(s.dir, 'server.toml'), empty ? 'empty_world = true\n' : '');
  await s.start();
  await s.line(/phantomdoorlock\] \d+ doors loaded/);
  if (onyx) await s.line(/Onyx [\d.]+ is ready/);
  const ask = (tag) => async (fn, ...args) => JSON.parse((await s.run([tag, fn, ...args].join(' '), /RESULT (.*)/))[1]);
  s.on = ask('on'); s.door = ask('door'); s.sneak = ask('door_sneak');
  const char = async (line) => (await s.run(line, /CHAR (.*)/))[1];
  s.make = async (p, name) => { const id = Number(await char(`make ${p.id} ${name}`)); yes(id > 0, 'made ' + name); return id; };
  s.pick = async (p, id) => { eq(await char(`pick ${p.id} ${id}`), 'playing', 'picked'); await sleep(200); };
  s.leave = async (p) => { eq((await s.on('LeaveCharacter', p.id))[0], true, 'left'); await sleep(200); };
  s.set = async (fn, p, ...args) => { eq(await s.on(fn, p.id, ...args), [true, ''], fn); await sleep(200); };
  return s;
}

// Joined and standing there; with `character` also playing somebody of that first name.
async function enter(s, name, { at = DOOR_AT, character = name } = {}) {
  const p = await s.join(name, at);
  await sleep(500);
  p.emit(E + 'hello');
  await p.next(E + 'doors', () => true, 8000, 0);
  if (character) { p.char = await s.make(p, character); await s.pick(p, p.char); }
  // What pressing the key at the door gives.
  p.use = async (id = 1) => {
    const from = p.events.length;
    p.emit(E + 'use', id);
    await sleep(250);
    const e = p.events.slice(from).find((x) => x.name === E + 'result');
    return e ? e.args : [];
  };
  return p;
}
const last = (p, name) => [...p.events].reverse().find((e) => e.name === name);
const may = (p) => arr(last(p, E + 'access')?.args[0]);

async function admin(s, name = 'Ann') {
  const a = await enter(s, name);
  await s.run(`rank ${a.id} admin`);
  await sleep(200);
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
  access: { jobs: [{ name: 'police', grade: 2, duty: true }] },
  ...extra,
});
async function made(a, extra) {
  const saved = await save(a, door(extra));
  if (saved.status !== 'ok') throw new Error('save: ' + saved.text);
  return saved.data;
}
const locked = async (s, id = 1) => (await s.door('IsDoorLocked', id))[0];

const cases = {};

cases['job, grade and duty come from Onyx'] = async () => {
  const s = await serve();
  const ann = await admin(s), bob = await enter(s, 'Bob');
  await made(ann);
  await bob.use();
  eq(await locked(s), true, 'no job');
  await s.set('SetJob', bob, 'police', 1);
  await s.set('SetDuty', bob, true);
  await bob.use();
  eq(await locked(s), true, 'too low');
  await s.set('SetJob', bob, 'police', 2);
  await s.set('SetDuty', bob, false);
  await bob.use();
  eq(await locked(s), true, 'off duty');
  await s.set('SetDuty', bob, true);
  eq(may(bob), [1], 'told they may');
  await bob.use();
  eq(await locked(s), false, 'sergeant on duty');
  await s.set('SetJob', bob, 'police', 0);
  eq(may(bob), [], 'told they may not');
  await bob.use();
  eq(await locked(s), false, 'demoted');
  clean(s);
  return s;
};

cases['gangs come from Onyx, the editor has the names of grades'] = async () => {
  const s = await serve();
  const ann = await admin(s), bob = await enter(s, 'Bob');
  const g = { name: 'vipers' };
  const data = await made(ann, { access: { gangs: [{ name: g.name, grade: 1 }] } });
  eq([data.catalogue.onyx, data.catalogue.xel], [true, false], 'who the catalogue is from');
  eq(data.catalogue.jobs.find((j) => j.name === 'police').grades[2], { level: 2, label: 'Sergeant' }, 'grade');
  yes(data.catalogue.gangs.some((x) => x.name === g.name && x.grades.length), 'gang in the catalogue');
  yes(!data.catalogue.gangs.some((x) => x.name === 'none'), 'nobody\'s gang is not one of them');
  eq(await s.on('SetGang', bob.id, g.name, 0), [true, ''], 'SetGang');
  await bob.use();
  eq(await locked(s), true, 'too low');
  await s.set('SetGang', bob, g.name, 1);
  await bob.use();
  eq(await locked(s), false, 'in');
  clean(s);
  return s;
};

cases['a player on a door is the character they play'] = async () => {
  const s = await serve();
  const ann = await admin(s), bob = await enter(s, 'Bob', { character: 'Marcus' });
  const other = await s.make(bob, 'Elena').catch(async () => {
    await s.leave(bob);
    return s.make(bob, 'Elena');
  });
  await s.pick(bob, bob.char).catch(() => {});
  let data = await made(ann, { access: { players: [{ ref: 'online:' + bob.id }] } });
  const entry = arr(data.doors)[0].access.players[0];
  eq(entry.name, 'Marcus Test', 'the name');
  yes(!('char' in entry) && !('key' in entry), 'no numbers of accounts or characters leave the server');
  await bob.use();
  eq(await locked(s), false, 'Marcus');
  // Saving again keeps them.
  data = await made(ann, { id: 1, access: { players: [{ ref: entry.ref }] } });
  eq(arr(data.doors)[0].access.players.length, 1, 'kept');
  await s.leave(bob);
  eq(may(bob), [], 'nobody while choosing');
  const before = await locked(s);
  await bob.use();
  eq(await locked(s), before, 'while choosing');
  const none = await save(ann, door({ id: 1, access: { players: [{ ref: 'online:' + bob.id }] } }));
  eq([none.status, /picking a character/.test(none.text)], ['error', true], 'adding somebody who is choosing');
  await s.pick(bob, other);
  await bob.use();
  eq(await locked(s), before, 'Elena');
  await s.leave(bob);
  await s.pick(bob, bob.char);
  await bob.use();
  eq(await locked(s), !before, 'Marcus again');
  clean(s);
  return s;
};

cases['staff of Onyx open the editor, others do not'] = async () => {
  const s = await serve();
  const bob = await enter(s, 'Bob');
  const tried = async () => {
    const from = bob.events.length;
    bob.emit(E + 'editor', 'open');
    await sleep(300);
    return bob.events.slice(from).some((e) => e.name === E + 'editor' && e.args[0]?.doors);
  };
  eq(await tried(), false, 'a player');
  eq(await s.door('OpenEditor', bob.id), ['nil', 'not_allowed'], 'through another script');
  await s.run(`rank ${bob.id} mod`); await sleep(200);
  eq(await tried(), false, 'a moderator');
  await s.run(`rank ${bob.id} admin`); await sleep(200);
  eq(await tried(), true, 'an admin');
  const from = bob.events.length;
  eq((await s.door('OpenEditor', bob.id))[0], true, 'from the admin menu');
  await bob.next(E + 'editor', (a) => a[0]?.doors, 8000, from);

  // The entity finder: the same staff, and people by the character they play.
  const eve = await enter(s, 'Eve', { character: 'Marcus' });
  const scan = async (p) => {
    const start = p.events.length;
    p.emit(E + 'editor', 'find', 20);
    await sleep(400);
    return p.events.slice(start).find((e) => e.name === E + 'found')?.args;
  };
  const [seen, status] = await scan(bob);
  eq(status, 'ok', 'an admin scans');
  yes(arr(seen).some((i) => i.cat === 'player' && i.id === String(eve.id) && i.name.startsWith('Marcus')), 'Eve is Marcus in the finder');
  eq(await scan(eve), undefined, 'a player scans');
  clean(s);
  return s;
};

cases['Onyx has the door edits in its log, not every lock'] = async () => {
  const s = await serve();
  const ann = await admin(s);
  const line = s.line(/DOORLOG .*/);
  await made(ann, { access: { everyone: true } });
  await line;
  await ann.use(); await sleep(200); await ann.use();
  await sleep(200);
  eq(s.lines.filter((l) => /\[shop\] DOORLOG/.test(l)).length, 1, 'only the edit in the log');
  const [m] = await s.run('doorhold 1 open', /DOORLOG .*/);
  yes(/keeps the door Front Desk \(#1\) open/.test(m), m);
  clean(s);
  return s;
};

cases['police on duty hear of a lockpick'] = async () => {
  const s = await serve();
  const ann = await admin(s), cop = await enter(s, 'Cop'), off = await enter(s, 'Off'), bob = await enter(s, 'Bob');
  for (const p of [cop, off]) await s.set('SetJob', p, 'police', 1);
  await s.set('SetDuty', cop, true);
  await s.set('SetDuty', off, false);
  await made(ann, { pick: true, alert: true, pick_level: 'easy' });
  const heard = cop.next(E + 'alert', () => true, 8000, 0);
  bob.emit(E + 'pick_start', 1);
  yes(/Front Desk/.test((await heard).args[0]), 'the text');
  await sleep(200);
  yes(!last(off, E + 'alert') && !last(bob, E + 'alert'), 'only who is on duty');
  clean(s);
  return s;
};

cases['other scripts ask about doors, and change them when allowed'] = async () => {
  const s = await serve();
  const ann = await admin(s), bob = await enter(s, 'Bob');
  await made(ann, { access: { jobs: [{ name: 'police', grade: 0 }], passcode: '4321' } });
  const [d] = (await s.sneak('GetDoors'))[0];
  eq([d.id, d.name, d.group, d.locked], [1, 'Front Desk', 'mrpd', true], 'the door');
  yes(!JSON.stringify(d).includes('4321') && !d.access && !d.parts, 'only that');
  eq(await s.door('GetDoor', 9), ['nil', 'no_such_door'], 'no door');
  eq((await s.door('CanOpenDoor', bob.id, 1))[0], false, 'Bob');
  await s.set('SetJob', bob, 'police', 0);
  eq((await s.door('CanOpenDoor', bob.id, 1))[0], true, 'Bob as police');
  eq(await s.door('CanOpenDoor', 999, 1), ['nil', 'no_such_player'], 'nobody');

  eq(await s.sneak('SetDoorLocked', 1, false), ['nil', 'not_allowed'], 'not allowed');
  eq(await s.sneak('SetGroupLocked', 'mrpd', false), ['nil', 'not_allowed'], 'not allowed, a group');
  eq(await locked(s), true, 'still locked');
  eq((await s.door('SetDoorLocked', 1, false, bob.id))[0], true, 'allowed');
  eq(await locked(s), false, 'unlocked');
  eq(await s.door('SetDoorLocked', 1, 'yes'), ['nil', 'bad_value'], 'not true or false');
  eq((await s.door('SetGroupLocked', 'mrpd', true))[0], 1, 'the group');
  eq(await locked(s), true, 'locked');
  eq(await s.door('SetGroupLocked', 'nowhere', true), ['nil', 'no_such_group'], 'no group');
  await s.run('doorhold 1 unlocked', /unlocked/);
  eq(await s.door('SetDoorLocked', 1, true), ['nil', 'held'], 'held');
  eq((await s.door('GetStatus'))[0], { doors: 1, locked: 0, unlocked: 1, used: 1, max: 256 }, 'the status');
  await s.run('onyx allow sneak doors', /sneak/);
  await s.run('doorhold 1 off', /normally/);
  eq((await s.sneak('SetDoorLocked', 1, false))[0], true, 'after onyx allow');
  clean(s);
  return s;
};

cases['without an empty world it says what is wrong'] = async () => {
  const s = await serve({ empty: false });
  eq((await s.door('GetStatus'))[0].problem, 'empty_world', 'the problem');
  return s;
};

cases['without Onyx, nobody gets in by a job and nobody edits'] = async () => {
  const s = await serve({ onyx: false });
  const bob = await enter(s, 'Bob', { character: null });
  eq(arr((await s.door('GetDoors'))[0]), [], 'doors');
  eq(await s.door('OpenEditor', bob.id), ['nil', 'not_allowed'], 'the editor');
  eq(await s.door('SetDoorLocked', 1, true), ['nil', 'not_allowed'], 'scripts');
  clean(s);
  return s;
};

const only = process.argv[2];
for (const [name, fn] of Object.entries(cases)) {
  if (only && !name.includes(only)) continue;
  await test(name, async () => {
    let s;
    try { s = await fn(); } finally { if (s) await s.remove(); }
  });
}
finish();
