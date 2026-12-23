/* Phantom Doorlock page. Created by BlckPhantom
 * Everything here asks; the server decides. */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  // An empty Lua table arrives as {}, not [].
  const arr = (v) => (Array.isArray(v) ? v : []);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const DEMO = new URLSearchParams(location.search).get('demo');

  let T = {};
  let KEY = { use: 'E', pick: 'G' };
  const say = (k, d) => T[k] || d || k;

  const LOCK = (open) => `<svg viewBox="0 0 24 24"><path class="shackle"${open ? ' transform="translate(0 -1.6) rotate(32 16.5 10.5)"' : ''} d="M7.5 10.5V8a4.5 4.5 0 0 1 9 0v2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><rect x="4.5" y="10.5" width="15" height="10" rx="3" fill="currentColor"/><circle cx="12" cy="15" r="1.6" fill="#0a0e12"/><path d="M12 15.6v2" stroke="#0a0e12" stroke-width="1.6" stroke-linecap="round"/></svg>`;
  const ICON = (id) => `<svg><use href="#${id}"/></svg>`;

  /* ------------------------------------------------------------ talk */
  async function post(name, data = {}) {
    if (DEMO) return demoPost(name, data);
    try {
      const r = await fetch('/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      return await r.json().catch(() => ({}));
    } catch (e) {
      return {};
    }
  }

  /* ------------------------------------------------------------ sound
   * Made here with Web Audio, so the resource ships no sound files. */
  const Sound = {
    ctx: null,
    on: (() => { try { return localStorage.getItem('pdl-sound') !== 'off'; } catch (e) { return true; } })(),
    get() {
      if (!this.on) return null;
      try {
        this.ctx = this.ctx || new (window.AudioContext || window.webkitAudioContext)();
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return this.ctx;
      } catch (e) { return null; }
    },
    tone(f, dur, { type = 'sine', vol = 0.12, to = null, at = 0 } = {}) {
      const c = this.get(); if (!c) return;
      const t = c.currentTime + at;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t);
      if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
    },
    noise(dur, { vol = 0.08, from = 3000, to = 600, at = 0 } = {}) {
      const c = this.get(); if (!c) return;
      const t = c.currentTime + at;
      const b = c.createBuffer(1, Math.max(1, c.sampleRate * dur), c.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const s = c.createBufferSource(); s.buffer = b;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2;
      f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
      const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f).connect(g).connect(c.destination); s.start(t);
    },
    play(kind) {
      switch (kind) {
        case 'lock': this.noise(0.05, { vol: 0.12, from: 4000, to: 1500 }); this.tone(170, 0.16, { to: 70, vol: 0.2 }); this.tone(520, 0.06, { type: 'triangle', vol: 0.05, at: 0.02 }); break;
        case 'unlock': this.noise(0.04, { vol: 0.1, from: 5000, to: 2500 }); this.tone(660, 0.12, { type: 'triangle', vol: 0.09 }); this.tone(990, 0.2, { type: 'triangle', vol: 0.08, at: 0.07 }); break;
        case 'deny': this.tone(196, 0.11, { type: 'square', vol: 0.045 }); this.tone(165, 0.16, { type: 'square', vol: 0.045, at: 0.12 }); break;
        case 'beep': this.tone(1180 + Math.random() * 60, 0.07, { type: 'sine', vol: 0.06 }); break;
        case 'tick': this.tone(2400, 0.015, { type: 'square', vol: 0.012 }); break;
        case 'pin': this.tone(1320, 0.18, { type: 'triangle', vol: 0.08 }); this.tone(1980, 0.2, { vol: 0.04, at: 0.05 }); break;
        case 'open': this.noise(0.45, { vol: 0.05, from: 400, to: 4000 }); this.tone(440, 0.3, { vol: 0.04, to: 880, at: 0.05 }); break;
        case 'save': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.18, { type: 'triangle', vol: 0.06, at: i * 0.06 })); break;
        case 'alert': [880, 660, 880].forEach((f, i) => this.tone(f, 0.14, { type: 'sawtooth', vol: 0.035, at: i * 0.16 })); break;
        case 'hover': this.tone(1800, 0.02, { vol: 0.012 }); break;
      }
    },
    toggle() {
      this.on = !this.on;
      try { localStorage.setItem('pdl-sound', this.on ? 'on' : 'off'); } catch (e) {}
      paintSoundButton();
      if (this.on) this.play('beep');
    },
  };

  /* ------------------------------------------------------------ orbs */
  const orbs = new Map();
  const iconsEl = $('#icons');

  function orbActions(d) {
    if (d.hold) return `<span class="orb-act held">${ICON('i-pin')}${esc(d.hold === 'open' ? say('held_open', 'Held open') : say('held_unlocked', 'Held unlocked'))}</span>`;
    if (d.access) return `<span class="orb-act"><kbd>${esc(KEY.use)}</kbd>${esc(d.locked ? say('unlock', 'Unlock') : say('lock', 'Lock'))}</span>`;
    let h = '';
    if (d.keypad) h += `<span class="orb-act"><kbd>${esc(KEY.use)}</kbd>${esc(say('keypad', 'Keypad'))}</span>`;
    if (d.pick && d.locked) h += `<span class="orb-act pick"><kbd>${esc(KEY.pick)}</kbd>${esc(say('lockpick', 'Lockpick'))}</span>`;
    if (!h) h = `<span class="orb-act dim">${esc(say('no_access', 'No access'))}</span>`;
    return h;
  }

  function renderIcons(list) {
    const seen = new Set();
    const W = innerWidth, H = innerHeight;
    for (const d of arr(list)) {
      seen.add(d.id);
      let o = orbs.get(d.id);
      if (!o) {
        const el = document.createElement('div');
        el.className = 'orb';
        el.innerHTML = `<i class="tether"></i><div class="orb-in"><div class="orb-icon">${LOCK()}</div><div class="orb-body"><div class="orb-row"><div><div class="orb-name"></div><div class="orb-state"></div></div><div class="orb-actions"></div><span class="orb-dist"></span></div></div></div>`;
        iconsEl.appendChild(el);
        o = { el, key: '' };
        orbs.set(d.id, o);
      }
      const { el } = o;
      el.style.transform = `translate(${(d.x * W).toFixed(1)}px, ${(d.y * H).toFixed(1)}px)`;
      el.style.opacity = '1';
      el.style.zIndex = d.focus ? 10 : Math.round(100 - d.dist * 5);
      el.querySelector('.orb-in').style.setProperty('--s', clamp(1.16 - d.dist / 18, 0.74, 1.1).toFixed(3));
      const key = `${d.locked}|${d.focus}|${d.access}|${d.keypad}|${d.pick}|${d.name}|${d.fixed}|${d.hold}`;
      if (key !== o.key) {
        o.key = key;
        el.classList.toggle('open', !d.locked);
        el.classList.toggle('focus', !!d.focus);
        el.classList.toggle('fixed', !!d.fixed);
        el.classList.toggle('held', !!d.hold);
        el.querySelector('.orb-name').textContent = d.name;
        el.querySelector('.orb-state').textContent = d.hold === 'open' ? say('held_open', 'Held open')
          : d.hold ? say('held_unlocked', 'Held unlocked') : d.locked ? say('locked', 'Locked') : say('unlocked', 'Unlocked');
        el.querySelector('.orb-actions').innerHTML = orbActions(d);
      }
      el.querySelector('.orb-dist').textContent = d.focus ? '' : `${d.dist.toFixed(1)}m`;
    }
    for (const [id, o] of orbs) {
      if (!seen.has(id)) {
        orbs.delete(id);
        o.el.style.opacity = '0';
        setTimeout(() => o.el.remove(), 380);
      }
    }
  }

  function burst(id, locked) {
    const o = orbs.get(id);
    if (!o) return;
    o.el.classList.remove('flash'); void o.el.offsetWidth; o.el.classList.add('flash');
    for (const cls of ['ripple', 'ripple r2']) {
      const r = document.createElement('i');
      r.className = cls;
      r.style.setProperty('--rc', locked ? 'var(--rose)' : 'var(--mint)');
      r.style.left = '0px';
      o.el.appendChild(r);
      setTimeout(() => r.remove(), 1300);
    }
  }

  /* ------------------------------------------------------------ toasts */
  const TOAST_IC = {
    locked: () => LOCK(false), unlocked: () => LOCK(true), denied: () => ICON('i-x'),
    error: () => ICON('i-x'), alert: () => ICON('i-bell'), ok: () => ICON('i-shield'), info: () => ICON('i-door'),
  };
  const TOAST_K = { locked: 'Locked', unlocked: 'Unlocked', denied: 'Denied', error: 'Error', alert: 'Alert', ok: 'Done', info: 'Doorlock' };
  function toast(kind, text, ms = 3800) {
    if (!text) return;
    kind = TOAST_IC[kind] ? kind : 'info';
    const box = $('#toasts');
    // The same message again: drop the old copy, so pressing a button three
    // times doesn't stack three of them.
    for (const old of Array.from(box.children)) {
      if (old.dataset.text === kind + '|' + text) old.remove();
    }
    const el = document.createElement('div');
    el.dataset.text = kind + '|' + text;
    el.className = `toast ${kind}`;
    el.style.setProperty('--ms', ms + 'ms');
    el.innerHTML = `<div class="toast-ic">${TOAST_IC[kind]()}</div><div><div class="toast-k">${TOAST_K[kind]}</div><div class="toast-t">${esc(text)}</div></div>`;
    box.prepend(el);
    while (box.children.length > 5) box.lastChild.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 420); }, ms);
    if (kind === 'alert') Sound.play('alert');
  }

  /* ------------------------------------------------------------ keypad */
  const kp = { id: null, code: '', busy: false };
  const KEY_LETTERS = ['', 'ABC', 'DEF', 'GHI', 'JKL', 'MNO', 'PQRS', 'TUV', 'WXYZ'];

  function buildKeys() {
    const keys = $('#kp-keys');
    let h = '';
    for (let i = 1; i <= 9; i++) h += `<button class="key" data-k="${i}">${i}<small>${KEY_LETTERS[i - 1] || '&nbsp;'}</small></button>`;
    h += `<button class="key fn" data-k="clr">CLR</button><button class="key" data-k="0">0<small>&nbsp;</small></button><button class="key go" data-k="go">⏎</button>`;
    keys.innerHTML = h;
    keys.addEventListener('click', (e) => {
      const b = e.target.closest('.key');
      if (b) kpPress(b.dataset.k);
    });
  }

  function kpDots() {
    const n = kp.code.length;
    let h = '';
    for (let i = 0; i < Math.max(4, n + (n < 8 ? 1 : 0)); i++) h += i < n ? '<i></i>' : '<i class="ph"></i>';
    $('#kp-dots').innerHTML = h;
  }

  function kpPress(k) {
    if (kp.busy) return;
    const btn = $(`#kp-keys .key[data-k="${k}"]`);
    if (btn) { btn.classList.add('down'); setTimeout(() => btn.classList.remove('down'), 110); }
    const screen = $('#kp-screen');
    screen.classList.remove('bad', 'good');
    if (/^\d$/.test(k)) {
      if (kp.code.length >= 8) return Sound.play('deny');
      kp.code += k; Sound.play('beep');
    } else if (k === 'clr') {
      kp.code = ''; Sound.play('tick');
    } else if (k === 'back') {
      kp.code = kp.code.slice(0, -1); Sound.play('tick');
    } else if (k === 'go') {
      if (kp.code.length < 3) { screen.classList.add('bad'); $('#kp-msg').textContent = 'Too short'; Sound.play('deny'); return; }
      kp.busy = true;
      $('#kp-msg').textContent = 'Checking…';
      post('code', { id: kp.id, code: kp.code });
      return;
    }
    $('#kp-msg').textContent = kp.code ? `${kp.code.length} digit${kp.code.length > 1 ? 's' : ''}` : 'Enter code';
    kpDots();
  }

  function openKeypad(m) {
    closeAll(true);
    kp.id = m.id; kp.code = ''; kp.busy = false;
    $('#kp-name').textContent = m.name;
    $('#kp-led').classList.toggle('ok', !m.locked);
    $('#kp-msg').textContent = 'Enter code';
    $('#kp-screen').classList.remove('bad', 'good');
    kpDots();
    $('#keypad').hidden = false;
    Sound.play('open');
  }

  function keypadResult(m) {
    kp.busy = false;
    const screen = $('#kp-screen');
    screen.classList.remove('bad', 'good'); void screen.offsetWidth;
    $('#kp-msg').textContent = m.text || '';
    if (m.ok) {
      screen.classList.add('good'); $('#kp-led').classList.add('ok'); Sound.play('unlock');
    } else {
      screen.classList.add('bad'); Sound.play('deny');
      setTimeout(() => { kp.code = ''; kpDots(); }, 650);
    }
  }

  /* ------------------------------------------------------------ lockpick */
  const pk = { on: false, raf: 0 };

  function arcPath(cx, cy, r, a0, a1) {
    const p = (a) => [cx + r * Math.sin(a * Math.PI / 180), cy - r * Math.cos(a * Math.PI / 180)];
    const [x0, y0] = p(a0), [x1, y1] = p(a1);
    return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }

  function buildTicks() {
    let h = '';
    for (let i = 0; i < 72; i++) {
      const a = i * 5 * Math.PI / 180, long = i % 6 === 0;
      const r0 = long ? 160 : 166, r1 = 174;
      h += `<line x1="${200 + r0 * Math.sin(a)}" y1="${200 - r0 * Math.cos(a)}" x2="${200 + r1 * Math.sin(a)}" y2="${200 - r1 * Math.cos(a)}" stroke="rgba(255,255,255,${long ? 0.35 : 0.12})" stroke-width="${long ? 2 : 1}"/>`;
    }
    $('#pk-ticks').innerHTML = h;
  }

  function newZone() {
    let c;
    do { c = Math.random() * 360; } while (Math.abs(((c - pk.angle + 540) % 360) - 180) < 100);
    pk.center = c;
    $('#pk-zone').setAttribute('d', arcPath(200, 200, 150, c - pk.zone / 2, c + pk.zone / 2));
  }

  function paintPins() {
    $('#pk-pins').innerHTML = Array.from({ length: pk.pins }, (_, i) => `<i class="${i < pk.set ? 'set' : i === pk.set ? 'now' : ''}"></i>`).join('');
    $('#pk-count').innerHTML = pk.set >= pk.pins ? '<b>Open</b>' : `Pin <b>${pk.set + 1}</b> of ${pk.pins}`;
    $('#pk-progress').style.strokeDashoffset = String(766.5 * (1 - pk.set / pk.pins));
  }

  function openPick(m) {
    closeAll(true);
    Object.assign(pk, { on: true, id: m.id, token: m.token, pins: clamp(m.pins | 0, 1, 8), zone: clamp(+m.zone || 34, 10, 90), set: 0, angle: 0, dir: 1, speed: 150, last: 0, done: false, lastTick: 0 });
    $('#pk-name').textContent = m.name;
    $('#pick .pick-stage').classList.remove('won');
    const dial = $('#pk-dial');
    dial.classList.remove('hit', 'miss');
    $('#pk-lock').setAttribute('href', '#i-lock');
    newZone(); paintPins();
    $('#pick').hidden = false;
    Sound.play('open');
    cancelAnimationFrame(pk.raf);
    pk.raf = requestAnimationFrame(pickFrame);
  }

  function pickFrame(t) {
    if (!pk.on) return;
    if (!pk.last) pk.last = t;
    const dt = Math.min(0.05, (t - pk.last) / 1000);
    pk.last = t;
    if (!pk.done) {
      pk.angle = (pk.angle + pk.dir * pk.speed * dt + 360) % 360;
      $('#pk-needle').setAttribute('transform', `rotate(${pk.angle.toFixed(2)} 200 200)`);
      const tick = Math.floor(pk.angle / 15);
      if (tick !== pk.lastTick) { pk.lastTick = tick; Sound.play('tick'); }
    }
    pk.raf = requestAnimationFrame(pickFrame);
  }

  function pickTry() {
    if (!pk.on || pk.done) return;
    const diff = Math.abs(((pk.angle - pk.center + 540) % 360) - 180);
    const dial = $('#pk-dial');
    dial.classList.remove('hit', 'miss'); void dial.getBoundingClientRect();
    if (diff <= pk.zone / 2) {
      pk.set++;
      dial.classList.add('hit');
      Sound.play('pin');
      paintPins();
      if (pk.set >= pk.pins) {
        pk.done = true;
        $('#pick .pick-stage').classList.add('won');
        $('#pk-lock').setAttribute('href', '#i-lock-open');
        Sound.play('unlock');
        setTimeout(() => finishPick(true), 700);
        return;
      }
      pk.dir *= -1;
      pk.speed += 38 + Math.random() * 22;
      pk.zone = Math.max(14, pk.zone - 3);
      newZone();
    } else {
      pk.done = true;
      dial.classList.add('miss');
      Sound.play('deny');
      setTimeout(() => finishPick(false), 650);
    }
  }

  function finishPick(won) {
    if (!pk.on) return;
    pk.on = false;
    cancelAnimationFrame(pk.raf);
    $('#pick').hidden = true;
    post('pick', { token: pk.token, won });
  }

  /* ------------------------------------------------------------ editor */
  const ed = {
    data: null, view: 'doors', group: '', search: '', logs: [], logSearch: '',
    draft: null, saving: false, scan: [], sel: [], here: null, scanReturn: false,
  };
  const VIEWS = {
    doors: ['Overview', 'Doors'], scan: ['Find doors', 'Scan & add'],
    groups: ['Lockdowns', 'Groups'], logs: ['Who did what', 'Activity'],
    finder: ['Everything around you', 'Entity finder'],
  };

  function doorsList() { return arr(ed.data && ed.data.doors); }
  function usedHashes(exceptId) {
    const m = new Map();
    for (const d of doorsList()) if (d.id !== exceptId) for (const p of arr(d.parts)) m.set(p.hash, d);
    return m;
  }

  function openEditor(data) {
    ed.data = data || {};
    closeAll(true);
    $('#editor').hidden = false;
    setView(ed.view || 'doors', true);
    renderEditor();
    requestAnimationFrame(() => Move.fit('editor'));
    Sound.play('open');
  }

  function setView(v, quiet) {
    if (!VIEWS[v]) v = 'doors';
    ed.view = v;
    $$('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
    $$('.view').forEach((s) => s.classList.toggle('on', s.dataset.view === v));
    $('#view-eyebrow').textContent = VIEWS[v][0];
    $('#view-title').textContent = VIEWS[v][1];
    if (v === 'logs') post('editor', { action: 'logs' });
    if (v === 'scan') { paintRadar(); markSelection(); } else if (v === 'finder') { renderFinder(); markFinder(); } else post('mark', { marks: [] });
    if (!quiet) Sound.play('tick');
  }

  function renderEditor() {
    const doors = doorsList();
    const locked = doors.filter((d) => d.locked).length;
    const groups = arr(ed.data.groups);
    $('#nav-count').textContent = doors.length;
    const rules = ed.data.rules | 0, max = ed.data.max_rules || 256;
    $('#gauge-n').textContent = rules;
    $('#gauge .gauge-mid span').textContent = `of ${max}`;
    $('#gauge-fill').style.strokeDashoffset = String(314.16 * (1 - clamp(rules / max, 0, 1)));
    const st = $('#rail-status');
    st.classList.toggle('off', !ed.data.policy);
    st.querySelector('span').textContent = ed.data.policy ? 'Door policy online' : 'Needs empty world';
    const cat = ed.data.catalogue || {};
    const off = cat.xel ? '' : cat.onyx ? (cat.items_from ? '' : 'items') : cat.items_from ? 'jobs and gangs' : 'jobs, gangs and items';
    $('#xel-note').hidden = !off;
    $('#xel-note').textContent = off && (cat.onyx
      ? "Phantom Inventory isn't running, so items can be typed but are only checked once it is."
      : `Neither Onyx nor XEL is running, so ${off} can be typed but are only checked once one of them is${cat.items_from ? '' : ' (items: XEL or Phantom Inventory)'}.`);
    $('#players-by').textContent = cat.onyx ? 'by the character they play' : 'by their account';
    $('.picker[data-kind="players"] input').placeholder = cat.onyx ? 'Add someone online, by character…' : PICK_HINT.players;

    $('#stats').innerHTML = [
      ['', doors.length, 'doors'], ['rose', locked, 'locked now'],
      ['', doors.length - locked, 'unlocked now'], ['violet', groups.length, 'groups'],
    ].map(([c, n, l]) => `<div class="stat ${c}"><b>${n}</b><span>${l}</span></div>`).join('');

    if (ed.group && !groups.includes(ed.group)) ed.group = '';
    $('#group-chips').innerHTML = [`<button class="chip ${ed.group ? '' : 'on'}" data-g="">All</button>`]
      .concat(groups.map((g) => `<button class="chip ${ed.group === g ? 'on' : ''}" data-g="${esc(g)}">${esc(g)}</button>`)).join('');
    $('#group-options').innerHTML = groups.map((g) => `<option value="${esc(g)}">`).join('');
    renderDoors();
    renderGroups();
    paintRadar();
    if (ed.view === 'finder') renderFinderDetail();
  }

  function accessPills(d) {
    const a = d.access || {};
    if (a.everyone) return `<span class="pill m">${ICON('i-door')}Everyone</span>`;
    const out = [];
    const cat = (ed.data.catalogue || {});
    const labelOf = (list, name) => (arr(list).find((x) => x.name === name) || {}).label || name;
    for (const j of arr(a.jobs)) out.push(`<span class="pill m">${ICON('i-shield')}${esc(labelOf(cat.jobs, j.name))}${j.grade ? ' · ' + esc(gradeName('jobs', j.name, j.grade)) : ''}${j.duty ? ' · duty' : ''}</span>`);
    for (const g of arr(a.gangs)) out.push(`<span class="pill v">${ICON('i-groups')}${esc(labelOf(cat.gangs, g.name))}${g.grade ? ' · ' + esc(gradeName('gangs', g.name, g.grade)) : ''}</span>`);
    for (const it of arr(a.items)) out.push(`<span class="pill a">${ICON('i-key')}${esc(labelOf(cat.items, it.name))}</span>`);
    const people = arr(a.players).length;
    if (people) out.push(`<span class="pill">${people} player${people > 1 ? 's' : ''}</span>`);
    for (const ace of arr(a.aces)) out.push(`<span class="pill">${esc(ace)}</span>`);
    if (!out.length && !a.passcode) out.push('<span class="pill">Admins only</span>');
    return out.slice(0, 6).join('');
  }

  function renderDoors() {
    const q = ed.search.trim().toLowerCase();
    const list = doorsList().filter((d) => {
      if (ed.group && d.group !== ed.group) return false;
      if (!q) return true;
      const a = d.access || {};
      const hay = [d.name, d.group, ...arr(a.jobs).map((j) => j.name), ...arr(a.gangs).map((g) => g.name), ...arr(a.items).map((i) => i.name), ...arr(d.parts).map((p) => p.hash)].join(' ').toLowerCase();
      return hay.includes(q);
    });
    const box = $('#door-list');
    if (!doorsList().length) {
      box.innerHTML = `<div class="empty-state"><svg><use href="#i-logo"/></svg><h3>No doors yet</h3><p>Walk up to a door, open <b>Scan &amp; add</b>, and the radar finds it for you. Double doors and gates go in one entry.</p><button class="mint-btn" data-go="scan">${ICON('i-radar')}Start scanning</button></div>`;
      return;
    }
    if (!list.length) { box.innerHTML = `<div class="empty-state small"><svg><use href="#i-search"/></svg><p>Nothing matches.</p></div>`; return; }
    box.innerHTML = list.map((d, i) => `
      <div class="row ${d.locked ? '' : 'open'}" data-id="${d.id}" style="--i:${Math.min(i, 20)}">
        <div class="row-orb">${LOCK()}</div>
        <div class="row-main">
          <div class="row-name">${esc(d.name)}${d.group ? `<span class="tag">${esc(d.group)}</span>` : ''}</div>
          <div class="row-sub">${accessPills(d)}</div>
        </div>
        <div class="row-icons">
          <span title="${arr(d.parts).length} game door(s)" class="pill">${arr(d.parts).length > 1 ? arr(d.parts).length + ' doors' : '1 door'}</span>
          ${d.keypad ? `<span title="Passcode" class="on">${ICON('i-pad')}</span>` : ''}
          ${d.pick ? `<span title="Lockpickable" class="on">${ICON('i-pick')}</span>` : ''}
          ${d.auto_lock ? `<span title="Auto-lock ${d.auto_lock}s" class="on">${ICON('i-clock')}</span>` : ''}
        </div>
        <div class="row-side">
          <button class="holdbtn ${d.hold || ''}" data-hold="${d.id}" title="${HOLD_TIP[d.hold || 'off']}">${ICON('i-pin')}<span>${HOLD_LABEL[d.hold || 'off']}</span></button>
          <button class="lockswitch ${d.locked ? '' : 'open'} ${d.hold ? 'held' : ''}" data-switch="${d.id}"><span>${d.hold ? 'Held' : d.locked ? 'Locked' : 'Open'}</span><i>${LOCK()}</i></button>
          <button class="row-edit" data-edit="${d.id}">${ICON('i-edit')}</button>
        </div>
      </div>`).join('');
  }

  // The hold button steps through: normal, kept unlocked, kept open.
  const HOLD_NEXT = { off: 'unlocked', unlocked: 'open', open: null };
  const HOLD_LABEL = { off: 'Hold', unlocked: 'Kept unlocked', open: 'Kept open' };
  const HOLD_TIP = {
    off: 'Click to keep this door unlocked until you switch it off',
    unlocked: 'Kept unlocked. Click to keep it open as well',
    open: 'Kept open. Click to go back to normal',
  };

  function renderGroups() {
    const groups = arr(ed.data.groups);
    const box = $('#group-grid');
    if (!groups.length) {
      box.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><svg><use href="#i-groups"/></svg><h3>No groups</h3><p>Give doors a group in their editor (like <b>mrpd</b>) and lock a whole building down from here, or with <b>/doorgroup mrpd lock</b>.</p></div>`;
      return;
    }
    box.innerHTML = groups.map((g, i) => {
      const ds = doorsList().filter((d) => d.group === g);
      const open = ds.filter((d) => !d.locked).length;
      return `<div class="gcard ${open === 0 ? 'locked' : ''}" style="--i:${i}">
        <h3>${esc(g)}</h3>
        <div class="gsub">${ds.map((d) => esc(d.name)).slice(0, 3).join(' · ')}${ds.length > 3 ? ` · +${ds.length - 3}` : ''}</div>
        <div class="gbar"><i style="width:${ds.length ? (open / ds.length) * 100 : 0}%"></i></div>
        <div class="glegend"><span><b>${open}</b> open</span><span><b>${ds.length - open}</b> locked</span></div>
        <div class="gbtns">
          <button class="hold-btn" data-hold="lock" data-g="${esc(g)}"><i></i>${LOCK(false)}<span>Lockdown</span></button>
          <button class="hold-btn mint" data-hold="unlock" data-g="${esc(g)}"><i></i>${LOCK(true)}<span>Open all</span></button>
        </div>
        <div class="ghint">Hold a button to confirm</div>
      </div>`;
    }).join('');
  }

  function renderLogs() {
    const q = ed.logSearch.trim().toLowerCase();
    const now = Date.now() / 1000;
    const rows = arr(ed.logs).filter((r) => !q || `${r.door} ${r.who} ${r.action} ${r.how}`.toLowerCase().includes(q));
    const ago = (t) => {
      const s = Math.max(0, now - (t || 0));
      if (!t) return '';
      if (s < 60) return 'just now';
      if (s < 3600) return Math.floor(s / 60) + 'm ago';
      if (s < 86400) return Math.floor(s / 3600) + 'h ago';
      return Math.floor(s / 86400) + 'd ago';
    };
    const box = $('#timeline');
    if (!rows.length) { box.innerHTML = `<div class="empty-state small"><svg><use href="#i-pulse"/></svg><p>Nothing here yet.</p></div>`; return; }
    box.innerHTML = rows.map((r, i) => {
      const cls = r.how === 'pick' ? 'pick' : r.how === 'editor' && !/locked/.test(r.action) ? 'edit' : r.action === 'locked' ? 'locked' : '';
      return `<div class="ev ${cls}" style="--i:${Math.min(i, 30)}"><div class="ev-t">${esc(ago(r.t))}</div><div class="ev-main"><span class="who">${esc(r.who)}</span> ${esc(r.action)} <b>${esc(r.door)}</b></div><div class="ev-how">${esc(r.how)}</div></div>`;
    }).join('');
  }

  /* ---------------- holding buttons */
  function holdable(root, onDone) {
    let timer = null, btn = null;
    const stop = () => { if (btn) btn.classList.remove('holding'); clearTimeout(timer); btn = null; };
    root.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('.hold-btn');
      if (!b || b.disabled) return;
      btn = b; b.classList.add('holding'); Sound.play('tick');
      timer = setTimeout(() => { const done = btn; stop(); onDone(done); }, 1100);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => root.addEventListener(ev, stop));
  }

  /* ---------------- radar & scan */
  function paintRadar() {
    const box = $('#radar-blips');
    if (!box) return;
    const R = +$('#scan-radius').value || 6;
    $('#radar-range').textContent = `${R} m`;
    const used = usedHashes(ed.draft && ed.draft.id);
    const h = ed.here && typeof ed.here.heading === 'number' ? ed.here.heading * Math.PI / 180 : 0;
    box.innerHTML = ed.scan.map((d, i) => {
      let rx = 0, ry = 0;
      if (ed.here) {
        const dx = d.x - ed.here.x, dy = d.y - ed.here.y;
        const fwd = dx * -Math.sin(h) + dy * Math.cos(h);
        const right = dx * Math.cos(h) + dy * Math.sin(h);
        rx = clamp(right / R, -1, 1); ry = clamp(-fwd / R, -1, 1);
      }
      const sel = ed.sel.some((s) => s.hash === d.hash);
      return `<div class="blip ${sel ? 'sel' : ''} ${used.has(d.hash) ? 'used' : ''}" data-hash="${d.hash}" style="--i:${i};left:${50 + rx * 46}%;top:${50 + ry * 46}%"><b>${i + 1}</b><i></i></div>`;
    }).join('');
    renderScanList();
  }

  function renderScanList() {
    const used = usedHashes(ed.draft && ed.draft.id);
    const box = $('#scan-list');
    $('#scan-count').textContent = ed.scan.length ? `· ${ed.scan.length}` : '';
    if (ed.scan.length) {
      box.innerHTML = ed.scan.map((d, i) => {
        const owner = used.get(d.hash);
        const sel = ed.sel.some((s) => s.hash === d.hash);
        const state = d.manual ? 'typed in' : d.locked === true ? 'game: locked' : d.locked === false ? 'game: unlocked' : '';
        return `<div class="found ${sel ? 'sel' : ''} ${owner ? 'used' : ''}" data-hash="${d.hash}" style="--i:${i}">
          <div class="found-n">${i + 1}</div>
          <div><div class="found-id">${esc(d.hash)}</div><div class="found-sub">${owner ? `in “${esc(owner.name)}”` : esc(state)}${d.closed === false ? '<span>· open</span>' : ''}</div></div>
          <div style="display:flex;align-items:center;gap:12px"><span class="found-d">${d.manual ? '—' : (+d.distance).toFixed(1) + 'm'}</span><span class="found-check"></span></div>
        </div>`;
      }).join('');
    }
    const btn = $('#scan-create');
    btn.disabled = !ed.sel.length;
    btn.querySelector('span').textContent = ed.scanReturn
      ? `Use ${ed.sel.length || ''} door${ed.sel.length === 1 ? '' : 's'} for “${ed.draft && ed.draft.name || 'this door'}”`
      : ed.sel.length > 1 ? `Create one entry from ${ed.sel.length} doors` : 'Create door from selection';
  }

  function markSelection() {
    const marks = ed.scan.slice(0, 12).map((d, i) => {
      const sel = ed.sel.some((s) => s.hash === d.hash);
      return { x: d.x, y: d.y, z: d.z, selected: sel, text: `${sel ? '● ' : ''}${i + 1} · ${d.hash.slice(0, 6)}` };
    });
    post('mark', { marks });
  }

  function toggleSel(hash) {
    const d = ed.scan.find((x) => x.hash === hash);
    if (!d) return;
    if (usedHashes(ed.draft && ed.draft.id).has(hash)) { Sound.play('deny'); return toast('denied', 'That door is already in another entry.'); }
    const at = ed.sel.findIndex((s) => s.hash === hash);
    if (at >= 0) ed.sel.splice(at, 1);
    else if (ed.sel.length >= 4) { Sound.play('deny'); return toast('denied', 'At most 4 doors in one entry.'); }
    else ed.sel.push(d);
    Sound.play(at >= 0 ? 'tick' : 'beep');
    paintRadar();
    markSelection();
  }

  async function doScan() {
    const radar = $('#radar');
    radar.classList.add('scanning');
    Sound.play('open');
    const [here, res] = await Promise.all([post('here'), post('scan', { radius: +$('#scan-radius').value })]);
    setTimeout(() => radar.classList.remove('scanning'), 600);
    if (here && here.ok) ed.here = here;
    if (!res || !res.ok) {
      if (res && res.reason === 'old') $('#manual-id').focus();
      toast(res && res.reason === 'old' ? 'info' : 'error', res && res.reason === 'old'
        ? 'Scanning needs a newer FasterMP. For now: stand at the door, press F9, type doorprobe, and paste the 16-digit id in the box below.'
        : 'No doors found here. Walk closer and scan again.', res && res.reason === 'old' ? 9000 : 5200);
      return;
    }
    const manual = ed.scan.filter((d) => d.manual);
    ed.scan = arr(res.doors).concat(manual);
    ed.sel = ed.sel.filter((s) => ed.scan.some((d) => d.hash === s.hash));
    paintRadar();
    markSelection();
    toast('info', `${arr(res.doors).length} door${arr(res.doors).length === 1 ? '' : 's'} found.`, 2200);
  }

  async function addManual() {
    // Takes a bare id, 0x and all, or a whole doorprobe line ("1.23m id=6812ab5a722ab8ad ...").
    const raw = $('#manual-id').value.trim().toLowerCase();
    const m = raw.match(/id=(?:0x)?([0-9a-f]{16})\b/) || raw.match(/^(?:0x)?([0-9a-f]{16})$/) || raw.match(/\b(?:0x)?([0-9a-f]{16})\b/);
    const v = m ? m[1] : raw;
    if (!/^[0-9a-f]{16}$/.test(v)) { Sound.play('deny'); return toast('denied', 'A door id is 16 hex digits, as doorprobe shows it.'); }
    if (ed.scan.some((d) => d.hash === v)) return toggleSel(v);
    const here = await post('here');
    if (!here || !here.ok) return toast('error', 'Couldn’t read your position. Stand at the door and try again.');
    ed.here = here;
    ed.scan.push({ hash: v, x: here.x, y: here.y, z: here.z, distance: 0, manual: true });
    $('#manual-id').value = '';
    toggleSel(v);
  }


  /* ---------------- entity finder
   * Doors, map objects, ATMs and pumps come from this game (scan
   * answers at once); cars, people and players from the server
   * (a 'found' message just after). Aim mode reads what the camera
   * points at. */
  const CATS = {
    door: ['Doors', '#3ef0b5', 'i-door'],
    object: ['Objects', '#ffc25c', 'i-cube'],
    vehicle: ['Vehicles', '#58a6ff', 'i-car'],
    ped: ['People', '#a594ff', 'i-person'],
    player: ['Players', '#ff7ad9', 'i-crown'],
    atm: ['ATMs', '#6ee7ff', 'i-cash'],
    pump: ['Pumps', '#ff9f43', 'i-fuel'],
    hit: ['Aimed at', '#f4f7fa', 'i-target'],
  };
  const fd = { local: [], server: [], hits: [], cat: 'all', q: '', sel: null, notes: {}, serverNote: '', scanned: false };
  const LIST_MOST = 250;

  const short = (v, n = 10) => { v = String(v ?? ''); return v.length > n + 2 ? v.slice(0, n) + '…' : v; };
  const keyOf = (it) => `${it.cat}:${it.id}:${it.x}:${it.y}`;
  const f3 = (v) => (typeof v === 'number' ? v.toFixed(2) : '—');

  function fdItems() {
    const all = fd.hits.concat(fd.local, fd.server);
    if (fd.here) {
      // Server items are measured from the server's idea of where we are: keep one scale.
      for (const it of all) if (typeof it.distance !== 'number' && typeof it.x === 'number') {
        it.distance = Math.hypot(it.x - fd.here.x, it.y - fd.here.y, (it.z || 0) - (fd.here.z || 0));
      }
    }
    return all;
  }

  function fdTitle(it) {
    switch (it.cat) {
      case 'door': return `Door ${short(it.id, 6)}`;
      case 'object': return `Object ${short(String(it.model || '').replace(/^0x/, ''), 8)}`;
      case 'vehicle': return it.world ? 'World car' : it.ambient ? (it.parked ? 'Parked car' : 'Traffic car') : 'Player car';
      case 'ped': return it.ambient ? 'Local' : 'Person';
      case 'player': return (it.name || `Player ${it.id}`) + (it.you ? ' (you)' : '');
      case 'atm': return 'ATM';
      case 'pump': return it.kind === 'ev' ? 'Charging point' : it.kind === 'boat' ? 'Marina pump' : 'Fuel pump';
      case 'hit': return it.entity ? 'Aimed entity' : 'Aimed point';
    }
    return it.cat;
  }
  function fdSub(it) {
    switch (it.cat) {
      case 'door': return `${esc(it.id)} <span>· ${it.locked === true ? 'game: locked' : it.locked === false ? 'game: unlocked' : ''}${it.closed === false ? ' · open' : ''}</span>`;
      case 'object': case 'atm': case 'pump': return esc(it.model || it.id);
      case 'vehicle': case 'ped': return `#${esc(it.id)} · ${esc(short(it.model, 16))}${it.driving ? ' <span>· driving</span>' : ''}${it.seated ? ` <span>· ${it.seated} in it</span>` : ''}`;
      case 'player': return `#${esc(it.id)}${it.zone != null ? ` <span>· zone ${esc(it.zone)}</span>` : ''}`;
      case 'hit': return esc(it.entity || `${f3(it.x)}, ${f3(it.y)}, ${f3(it.z)}`);
    }
    return '';
  }

  function fdShown() {
    const q = fd.q.trim().toLowerCase();
    return fdItems().filter((it) => {
      if (fd.cat !== 'all' && it.cat !== fd.cat) return false;
      if (!q) return true;
      return [it.id, it.model, it.name, it.entity, it.owner_name, fdTitle(it)].some((v) => v != null && String(v).toLowerCase().includes(q));
    }).sort((a, b) => (a.cat === 'hit') - (b.cat === 'hit') ? (b.cat === 'hit') - (a.cat === 'hit') : (a.distance ?? 1e9) - (b.distance ?? 1e9));
  }

  function renderFinder() {
    const all = fdItems();
    const counts = {};
    for (const it of all) counts[it.cat] = (counts[it.cat] || 0) + 1;
    $('#f-cats').innerHTML = `<button class="chip all ${fd.cat === 'all' ? 'on' : ''}" data-cat="all">All <em>${all.length}</em></button>` +
      Object.entries(CATS).filter(([k]) => counts[k] || (!all.length && k !== 'hit') || fd.cat === k).map(([k, [label, c]]) =>
        `<button class="chip ${fd.cat === k ? 'on' : ''}" data-cat="${k}" style="--c:${c}"><i></i>${label} <em>${counts[k] || 0}</em></button>`).join('');
    paintFinderRadar();
    renderFinderList();
    renderFinderDetail();
  }

  function paintFinderRadar() {
    const R = +$('#f-radius').value || 15;
    $('#f-range').textContent = `${R} m`;
    const here = fd.here;
    const h = here && typeof here.heading === 'number' ? here.heading * Math.PI / 180 : 0;
    const shown = new Set(fdShown().map(keyOf));
    const all = fdItems().filter((it) => typeof it.x === 'number');
    $('#f-blips').innerHTML = all.map((it, i) => {
      let rx = 0, ry = 0;
      if (here) {
        const dx = it.x - here.x, dy = it.y - here.y;
        const fwd = dx * -Math.sin(h) + dy * Math.cos(h);
        const right = dx * Math.cos(h) + dy * Math.sin(h);
        rx = clamp(right / R, -1, 1); ry = clamp(-fwd / R, -1, 1);
      }
      const k = keyOf(it);
      const sel = fd.sel === k;
      const c = CATS[it.cat] ? CATS[it.cat][1] : '#fff';
      const cls = [it.cat, it.cat === 'object' ? 'small' : '', sel ? 'sel' : '', shown.has(k) ? '' : 'dim'].join(' ');
      return `<div class="fb ${cls}" data-k="${esc(k)}" style="--i:${Math.min(i, 80)};--c:${c};left:${50 + rx * 46}%;top:${50 + ry * 46}%"><i></i>${sel ? `<b>${esc(fdTitle(it))}</b>` : ''}</div>`;
    }).join('');
  }

  function renderFinderList() {
    const box = $('#f-list');
    const shown = fdShown();
    const total = fdItems().length;
    $('#f-count').textContent = fd.scanned || total ? `· ${shown.length}${shown.length !== total ? ` of ${total}` : ''}` : '';
    if (!fd.scanned && !total) return;
    if (!shown.length) {
      box.innerHTML = `<div class="empty-state small"><svg><use href="#i-search"/></svg><p>${total ? 'Nothing matches. Try another filter.' : 'Nothing found in range. Walk closer or widen the range.'}</p></div>`;
      return;
    }
    const notes = [];
    if (fd.notes.doors === 'old' || fd.notes.objects === 'old') {
      notes.push(`Your FasterMP can’t list ${fd.notes.doors === 'old' && fd.notes.objects === 'old' ? 'doors or map objects' : fd.notes.doors === 'old' ? 'doors' : 'map objects'} yet. They show up here once it can. Cars, people and players work now.`);
    }
    if (fd.notes.objects_total > 300 && (fd.cat === 'all' || fd.cat === 'object')) notes.push(`Showing the nearest 300 of ${fd.notes.objects_total} objects.`);
    if (fd.serverNote === 'nopos') notes.push('The server doesn’t know where you are yet, so no cars or players.');
    box.innerHTML = shown.slice(0, LIST_MOST).map((it, i) => {
      const [, c, icon] = CATS[it.cat] || ['', '#fff', 'i-target'];
      const k = keyOf(it);
      return `<div class="f-row ${fd.sel === k ? 'sel' : ''}" data-k="${esc(k)}" style="--i:${i};--c:${c}">
        <div class="f-ico">${ICON(icon)}</div>
        <div style="min-width:0"><div class="f-name">${esc(fdTitle(it))}</div><div class="f-sub">${fdSub(it)}</div></div>
        <div class="f-dist">${typeof it.distance === 'number' ? it.distance.toFixed(1) + 'm' : ''}</div>
      </div>`;
    }).join('') + (shown.length > LIST_MOST ? `<div class="f-more">${shown.length - LIST_MOST} more. Search or filter to narrow it.</div>` : '')
      + notes.map((n) => `<div class="f-more">${esc(n)}</div>`).join('');
  }

  function fdFields(it) {
    const out = [];
    const add = (label, value, wide) => { if (value !== undefined && value !== null && value !== '') out.push([label, String(value), wide]); };
    if (it.cat === 'hit') {
      add('Entity', it.entity || 'none: the ground or a building', true);
    } else if (it.cat === 'door') {
      add('Door id', it.id, true);
    } else if (it.cat === 'vehicle' || it.cat === 'ped' || it.cat === 'player') {
      add(it.cat === 'player' ? 'Player id' : 'Object id', it.id);
    }
    add('Model', it.model, it.cat === 'object' || it.cat === 'atm' || it.cat === 'pump');
    add('Position', `${f3(it.x)}, ${f3(it.y)}, ${f3(it.z)}`, true);
    if (typeof it.heading === 'number') add('Heading', it.heading.toFixed(1) + '°');
    if (typeof it.distance === 'number') add('Distance', it.distance.toFixed(2) + ' m');
    if (it.cat === 'door') { add('Game lock', it.locked === true ? 'locked' : it.locked === false ? 'unlocked' : 'unknown'); add('Closed', it.closed === true ? 'yes' : it.closed === false ? 'no' : 'unknown'); }
    if (it.cat === 'object' && it.kind != null) add('Kind', it.kind);
    if (it.cat === 'pump') add('Kind', it.kind);
    if (it.cat === 'vehicle' || it.cat === 'ped') {
      add('Made by', it.world ? 'a resource (world car)' : it.ambient ? 'the game' : 'a player or script');
      if (it.owner_name) add('Runs on', `${it.owner_name} (#${it.owner})`);
      if (it.cat === 'vehicle') add('State', it.parked ? 'parked' : it.driving ? 'driven' : 'standing');
      if (it.seated) add('Seated', it.seated);
    }
    if (it.zone != null) add('Zone', it.zone);
    if (it.normal) add('Surface faces', `${f3(it.normal.x)}, ${f3(it.normal.y)}, ${f3(it.normal.z)}`, true);
    return out;
  }

  function luau(it) {
    const q = (v) => JSON.stringify(String(v));
    const parts = [`kind = ${q(it.cat)}`];
    const id = it.cat === 'hit' ? it.entity : it.id;
    if (id != null && id !== '') parts.push(/^\d+$/.test(String(id)) && it.cat !== 'door' ? `id = ${id}` : `id = ${q(id)}`);
    if (it.model) parts.push(`model = ${q(it.model)}`);
    parts.push(`x = ${f3(it.x)}, y = ${f3(it.y)}, z = ${f3(it.z)}`);
    if (typeof it.heading === 'number') parts.push(`heading = ${it.heading.toFixed(1)}`);
    return `{ ${parts.join(', ')} }`;
  }

  function renderFinderDetail() {
    const box = $('#f-detail');
    const it = fdItems().find((x) => keyOf(x) === fd.sel);
    if (!it) { box.hidden = true; return; }
    const [label, c, icon] = CATS[it.cat] || ['', '#fff', 'i-target'];
    const used = it.cat === 'door' && usedHashes().get(it.id);
    box.style.setProperty('--c', c);
    box.hidden = false;
    box.innerHTML = `
      <div class="fd-head">
        <div class="f-ico">${ICON(icon)}</div>
        <div><div class="fd-cat">${esc(label.replace(/s$/, ''))}</div><div class="fd-title">${esc(fdTitle(it))}</div></div>
        <button class="close-btn small" data-fd="close" title="Close">${ICON('i-x')}</button>
      </div>
      <div class="fd-grid">${fdFields(it).map(([l, v, wide]) => `
        <div class="fd-cell ${wide ? 'wide' : ''}"><div><small>${esc(l)}</small><code>${esc(v)}</code></div><button class="copy" data-copy="${esc(v)}" title="Copy">${ICON('i-copy')}</button></div>`).join('')}
      </div>
      <div class="fd-actions">
        <button class="ghost-btn" data-fd="luau">${ICON('i-copy')}Copy as Luau</button>
        <button class="ghost-btn" data-fd="vec">${ICON('i-copy')}Copy x, y, z</button>
        <button class="ghost-btn" data-fd="mark">${ICON('i-pin')}Show in the world</button>
        ${it.cat === 'door' ? (used ? `<button class="ghost-btn" disabled>In “${esc(used.name)}”</button>` : `<button class="mint-btn" data-fd="door">${ICON('i-plus')}Make it a door</button>`) : ''}
      </div>`;
  }

  async function copyText(text, btn) {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (e) { /* fall back below */ }
    if (!ok) {
      const t = document.createElement('textarea');
      t.value = text; t.style.cssText = 'position:fixed;opacity:0;left:-9999px';
      document.body.appendChild(t); t.select();
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      t.remove();
    }
    if (ok) {
      Sound.play('beep');
      if (btn) { btn.classList.add('done'); setTimeout(() => btn.classList.remove('done'), 900); }
      toast('info', 'Copied.', 1400);
    } else {
      Sound.play('deny');
      toast('error', 'This game’s browser won’t copy. Select the text and press Ctrl+C.', 4200);
    }
  }

  function markFinder() {
    const it = fdItems().find((x) => keyOf(x) === fd.sel);
    post('mark', { marks: it ? [{ x: it.x, y: it.y, z: it.z, selected: true, text: `● ${fdTitle(it)}` }] : [] });
  }

  function fdSelect(k) {
    fd.sel = fd.sel === k ? null : k;
    Sound.play(fd.sel ? 'beep' : 'tick');
    paintFinderRadar();
    $$('#f-list .f-row').forEach((r) => r.classList.toggle('sel', r.dataset.k === fd.sel));
    renderFinderDetail();
    markFinder();
  }

  async function findScan() {
    const radar = $('#f-radar');
    radar.classList.add('scanning');
    Sound.play('open');
    const radius = +$('#f-radius').value;
    const [here, res] = await Promise.all([post('here'), post('find', { radius })]);
    setTimeout(() => radar.classList.remove('scanning'), 700);
    if (here && here.ok) fd.here = here;
    if (!res || !res.ok) {
      toast('error', res && res.reason === 'nopos' ? 'Couldn’t read where you are. Try again in a second.' : 'The scan didn’t run. Try again.', 4200);
      return;
    }
    fd.scanned = true;
    fd.local = arr(res.items);
    fd.notes = res.notes && typeof res.notes === 'object' ? res.notes : {};
    if (fd.sel && !fdItems().some((x) => keyOf(x) === fd.sel)) fd.sel = null;
    renderFinder();
  }

  function onFound(m) {
    if (m.status === 'busy') return;
    fd.serverNote = m.status;
    fd.server = arr(m.items);
    if (ed.view === 'finder') renderFinder();
    const n = fdItems().length;
    toast('info', `${n} thing${n === 1 ? '' : 's'} found.`, 1800);
  }

  // Aim mode. With world.raycast the game says what the camera hits. Without
  // it (older builds) we take the scanned thing nearest the line the camera
  // looks along: about 4 degrees either side, or a metre close up.
  function aimPick(cam) {
    if (!cam) return null;
    const h = (cam.heading || 0) * Math.PI / 180, p = (cam.pitch || 0) * Math.PI / 180;
    const dir = { x: -Math.sin(h) * Math.cos(p), y: Math.cos(h) * Math.cos(p), z: Math.sin(p) };
    let best = null, bestScore = Infinity;
    for (const it of fdItems()) {
      if (it.cat === 'hit' || it.you || typeof it.x !== 'number') continue;
      const v = { x: it.x - cam.x, y: it.y - cam.y, z: (it.z || 0) + (it.cat === 'player' || it.cat === 'ped' ? 0.9 : 0.5) - cam.z };
      const t = v.x * dir.x + v.y * dir.y + v.z * dir.z;
      if (t < 0.5 || t > 120) continue;
      const off = Math.hypot(v.x - dir.x * t, v.y - dir.y * t, v.z - dir.z * t);
      if (off > Math.max(1.0, t * 0.07)) continue;
      const score = off / t + t * 0.0005;
      if (score < bestScore) { bestScore = score; best = Object.assign({}, it, { distance: Math.hypot(v.x, v.y, v.z) }); }
    }
    return best;
  }
  function pickRows(it) {
    if (!it) return `<span>Looking at</span><code>nothing the scan found</code>`;
    const id = it.cat === 'player' ? `#${it.id} ${it.name || ''}` : it.cat === 'door' ? it.id : it.model || it.id;
    return `<span>Kind</span><code class="hot">${esc((CATS[it.cat] || [it.cat])[0].replace(/s$/, ''))}</code>
      <span>${it.cat === 'door' ? 'Door id' : it.cat === 'player' ? 'Player' : 'Model'}</span><code>${esc(id)}</code>
      <span>Distance</span><code>${typeof it.distance === 'number' ? it.distance.toFixed(1) + ' m' : '—'}</code>`;
  }
  function aimRows(hit) {
    if (!hit) return `<span>Looking at</span><code>nothing in ${'120'} m</code>`;
    return `<span>Entity</span><code class="${hit.entity ? 'hot' : ''}">${esc(hit.entity || 'none (ground, building)')}</code>
      <span>Point</span><code>${f3(hit.x)}, ${f3(hit.y)}, ${f3(hit.z)}</code>
      <span>Distance</span><code>${typeof hit.distance === 'number' ? hit.distance.toFixed(1) + ' m' : '—'}</code>`;
  }
  async function aimStart() {
    // Without world.raycast, aim picks from what a scan found: scan first.
    if (!fd.scanned) await findScan();
    const res = await post('aim', { on: true });
    if (!res || !res.ok) {
      Sound.play('deny');
      return toast('error', res && res.reason === 'old' ? 'This FasterMP build can’t read the camera, so aim mode can’t start. Use Scan everything.' : 'Aim mode didn’t start.', 4600);
    }
    fd.aimMode = res.mode || 'ray';
    $('#aim').classList.toggle('camera', fd.aimMode === 'camera');
    $('#aim-key').textContent = String(res.key || KEY.use || 'E').toUpperCase();
    $('#aim-rows').innerHTML = aimRows(null);
    $('#aim-title').textContent = 'Look at anything';
    $('#aim').hidden = false;
    $('#aim').classList.remove('locked');
    $('#editor').classList.add('aside');
    Sound.play('open');
  }
  function onAim(hit, cam) {
    if ($('#aim').hidden) return;
    if (fd.aimMode === 'camera') {
      const it = aimPick(cam);
      $('#aim').classList.toggle('locked', !!it);
      $('#aim-title').textContent = it ? `${fdTitle(it)} in sight` : 'Look at something the scan found';
      $('#aim-rows').innerHTML = pickRows(it);
      return;
    }
    $('#aim').classList.toggle('locked', !!(hit && hit.entity));
    $('#aim-title').textContent = hit && hit.entity ? 'Entity in sight' : hit ? 'A surface' : 'Look at anything';
    $('#aim-rows').innerHTML = aimRows(hit || null);
  }
  function onAimTake(m) {
    $('#aim').hidden = true;
    $('#editor').classList.remove('aside');
    if (!m.cancelled && !m.hit && fd.aimMode === 'camera') {
      const it = aimPick(m.cam);
      if (!it) return toast('info', 'Nothing the scan found is there. Scan again closer, or look straight at it.', 3200);
      fd.sel = keyOf(it);
      if (fd.cat !== 'all' && fd.cat !== it.cat) fd.cat = 'all';
      setView('finder', true);
      renderFinder();
      markFinder();
      Sound.play('pin');
      return;
    }
    if (m.cancelled || !m.hit) { if (!m.cancelled) toast('info', 'Nothing there to take.', 2000); return; }
    const hit = Object.assign({ cat: 'hit', id: m.hit.entity || `${m.hit.x},${m.hit.y}` }, m.hit);
    fd.hits = [hit].concat(fd.hits.filter((h) => keyOf(h) !== keyOf(hit))).slice(0, 5);
    const near = arr(m.near);
    for (const it of near) if (!fd.local.some((x) => keyOf(x) === keyOf(it))) fd.local.push(it);
    fd.scanned = true;
    fd.sel = keyOf(hit);
    if (fd.cat !== 'all' && fd.cat !== 'hit') fd.cat = 'all';
    setView('finder', true);
    renderFinder();
    markFinder();
    Sound.play('pin');
    if (near.length) toast('info', `Also there: ${near.length} door${near.length === 1 ? '' : 's'} or object${near.length === 1 ? '' : 's'}.`, 2600);
  }

  function finderDoor(it) {
    if (!ed.scan.some((d) => d.hash === it.id)) {
      ed.scan.push({ hash: it.id, x: it.x, y: it.y, z: it.z, distance: it.distance || 0, locked: it.locked, closed: it.closed });
    }
    if (fd.here) ed.here = fd.here;
    setView('scan');
    if (!ed.sel.some((s) => s.hash === it.id)) toggleSel(it.id);
  }

  function wireFinder() {
    const r = $('#f-radius');
    const paintR = () => { $('#f-radius-v').textContent = `${r.value} m`; setRange(r, r.value); paintFinderRadar(); };
    r.addEventListener('input', paintR);
    paintR();
    $('#f-scan').addEventListener('click', findScan);
    $('#f-aim').addEventListener('click', aimStart);
    $('#f-search').addEventListener('input', (e) => { fd.q = e.target.value; paintFinderRadar(); renderFinderList(); });
    $('#f-cats').addEventListener('click', (e) => {
      const b = e.target.closest('[data-cat]');
      if (!b) return;
      fd.cat = b.dataset.cat;
      Sound.play('tick');
      renderFinder();
    });
    const pick = (e) => { const el = e.target.closest('[data-k]'); if (el) fdSelect(el.dataset.k); };
    $('#f-list').addEventListener('click', pick);
    $('#f-blips').addEventListener('click', pick);
    $('#f-detail').addEventListener('click', (e) => {
      const c = e.target.closest('[data-copy]');
      if (c) return copyText(c.dataset.copy, c);
      const b = e.target.closest('[data-fd]');
      if (!b) return;
      const it = fdItems().find((x) => keyOf(x) === fd.sel);
      if (b.dataset.fd === 'close') return fdSelect(fd.sel);
      if (!it) return;
      if (b.dataset.fd === 'luau') copyText(luau(it), b);
      if (b.dataset.fd === 'vec') copyText(`${f3(it.x)}, ${f3(it.y)}, ${f3(it.z)}`, b);
      if (b.dataset.fd === 'mark') { markFinder(); toast('info', 'Marked in the world.', 1600); }
      if (b.dataset.fd === 'door') finderDoor(it);
    });
  }

  /* ---------------- windows you can move
   * Drag a window by its grip (or the editor by its header). Where it
   * sits is kept in this game's browser storage; double-click the grip
   * to put it back. */
  const Move = {
    pos: (() => { try { return JSON.parse(localStorage.getItem('pdl-pos') || '{}') || {}; } catch (e) { return {}; } })(),
    save() { try { localStorage.setItem('pdl-pos', JSON.stringify(this.pos)); } catch (e) { /* no storage: it stays for this session */ } },
    el(name) { return $(`.movable[data-movable="${name}"]`); },
    apply(name) {
      const el = this.el(name);
      if (!el) return;
      const p = this.pos[name] || { x: 0, y: 0 };
      el.style.setProperty('--dx', `${p.x}px`);
      el.style.setProperty('--dy', `${p.y}px`);
      this.paintReset();
    },
    // Keep at least a strip of it on screen, whatever the window size.
    fit(name) {
      const el = this.el(name);
      const p = this.pos[name];
      if (!el || !p || el.offsetParent === null) return;
      const r = el.getBoundingClientRect();
      const keep = 90;
      let nx = p.x, ny = p.y;
      if (r.right < keep) nx += keep - r.right;
      if (r.left > innerWidth - keep) nx -= r.left - (innerWidth - keep);
      if (r.top < 0) ny -= r.top;
      if (r.top > innerHeight - 60) ny -= r.top - (innerHeight - 60);
      if (nx !== p.x || ny !== p.y) { p.x = Math.round(nx); p.y = Math.round(ny); this.apply(name); this.save(); }
    },
    reset(name) {
      for (const n of name ? [name] : Object.keys(this.pos)) { delete this.pos[n]; this.apply(n); }
      this.save();
      this.paintReset();
      Sound.play('tick');
    },
    paintReset() {
      const b = $('#reset-pos');
      if (b) b.hidden = !Object.values(this.pos).some((p) => p && (p.x || p.y));
    },
    start(name, e) {
      const el = this.el(name);
      if (!el || e.button !== 0) return;
      e.preventDefault();
      const from = { x: e.clientX, y: e.clientY };
      const p0 = Object.assign({ x: 0, y: 0 }, this.pos[name]);
      el.classList.add('dragging');
      const move = (ev) => {
        this.pos[name] = { x: Math.round(p0.x + ev.clientX - from.x), y: Math.round(p0.y + ev.clientY - from.y) };
        this.apply(name);
      };
      const up = () => {
        el.classList.remove('dragging');
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        this.fit(name);
        this.save();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    },
    wire() {
      for (const el of $$('.movable')) this.apply(el.dataset.movable);
      document.addEventListener('pointerdown', (e) => {
        const g = e.target.closest('[data-move]');
        if (g) return this.start(g.dataset.move, e);
        // The editor's header moves it too, but not its buttons.
        const top = e.target.closest('.top');
        if (top && !e.target.closest('button, input, a')) this.start('editor', e);
      });
      document.addEventListener('dblclick', (e) => {
        const g = e.target.closest('[data-move]');
        if (g) return this.reset(g.dataset.move);
        if (e.target.closest('.top') && !e.target.closest('button, input, a')) this.reset('editor');
      });
      $('#reset-pos').addEventListener('click', () => this.reset());
      addEventListener('resize', () => Object.keys(this.pos).forEach((n) => this.fit(n)));
    },
  };

  /* ---------------- drawer */
  const blank = () => ({
    id: null, name: '', group: ed.group || '', parts: [], start_locked: true, reach: 2, auto_lock: 0,
    swing: false, hidden: false, pick: false, pick_level: 'normal', alert: false,
    access: { everyone: false, jobs: [], gangs: [], items: [], players: [], aces: [], passcode: null },
  });

  function cloneDoor(d) {
    const c = JSON.parse(JSON.stringify(d));
    const a = c.access = c.access || {};
    for (const k of ['jobs', 'gangs', 'items', 'players', 'aces']) a[k] = arr(a[k]);
    c.parts = arr(c.parts);
    return c;
  }

  function openDrawer(door) {
    ed.draft = door ? cloneDoor(door) : blank();
    fillDrawer();
    $('#drawer').classList.add('on');
    $('#veil').classList.add('on');
    Sound.play('open');
    setTimeout(() => { if (!ed.draft.name) $('#dr-name').focus(); }, 350);
  }

  function closeDrawer() {
    $('#drawer').classList.remove('on');
    $('#veil').classList.remove('on');
    closeMenus();
  }

  function setRange(el, v) {
    el.value = v;
    const p = ((el.value - el.min) / (el.max - el.min)) * 100;
    el.style.setProperty('--p', p + '%');
  }

  function fmtSecs(s) { return !s ? 'Off' : s < 60 ? `${s}s` : `${Math.floor(s / 60)}m${s % 60 ? ' ' + (s % 60) + 's' : ''}`; }

  function fillDrawer() {
    const d = ed.draft;
    $('#dr-eyebrow').textContent = d.id ? `Door #${d.id}` : 'New door';
    $('#dr-name').value = d.name || '';
    $('#dr-name').classList.remove('bad');
    $('#dr-group').value = d.group || '';
    $('#dr-everyone').checked = !!d.access.everyone;
    $('#dr-code').value = d.access.passcode || '';
    $('#dr-start').checked = d.start_locked !== false;
    setRange($('#dr-auto'), d.auto_lock || 0);
    setRange($('#dr-reach'), d.reach || 2);
    $('#dr-swing').checked = !!d.swing;
    $('#dr-keep').checked = !!d.hold;
    $('#dr-keep-open').checked = d.hold === 'open';
    $('#dr-hidden').checked = !!d.hidden;
    $('#dr-pick').checked = !!d.pick;
    $('#dr-alert').checked = !!d.alert;
    setSeg(d.pick_level || 'normal');
    $('#dr-delete').hidden = !d.id;
    $('#dr-meta').textContent = d.made_by ? `Made by ${d.made_by}${d.made_at ? ' · ' + new Date(d.made_at * 1000).toLocaleDateString() : ''}` : '';
    $$('.picker input').forEach((i) => { i.value = ''; });
    paintDrawer();
  }

  function paintDrawer() {
    const d = ed.draft;
    const orbOpen = $('#dr-keep').checked || (d.id ? d.locked === false : d.start_locked === false);
    const orb = $('#dr-orb');
    orb.classList.toggle('open', orbOpen);
    orb.innerHTML = LOCK(orbOpen);
    $('#dr-parts-n').textContent = `${d.parts.length}/4`;
    $('#dr-parts').innerHTML = d.parts.length
      ? d.parts.map((p, i) => `<div class="part"><b>${i + 1}</b><code>${esc(p.hash)}</code><small>${(+p.x).toFixed(1)}, ${(+p.y).toFixed(1)}</small><button data-rmpart="${i}">${ICON('i-x')}</button></div>`).join('')
      : `<div class="part"><code style="color:var(--faint)">No doors yet: scan for them.</code></div>`;
    $('#dr-access').classList.toggle('off', $('#dr-everyone').checked);
    $('#dr-auto-v').textContent = fmtSecs(+$('#dr-auto').value);
    $$('#dr-auto-presets button').forEach((b) => b.classList.toggle('on', +b.dataset.v === +$('#dr-auto').value));
    $('#dr-reach-v').textContent = (+$('#dr-reach').value).toFixed(1) + ' m';
    $('#dr-level').classList.toggle('off', !$('#dr-pick').checked);
    $('#dr-alert').closest('.toggle-row').style.opacity = $('#dr-pick').checked ? '' : '.4';
    $('#dr-hold').classList.toggle('on', $('#dr-keep').checked);
    $('#dr-hold').classList.toggle('wide', $('#dr-keep-open').checked);
    paintTokens();
  }

  function setSeg(v) {
    const btns = $$('#dr-level button');
    const i = Math.max(0, btns.findIndex((b) => b.dataset.v === v));
    btns.forEach((b, j) => b.classList.toggle('on', j === i));
    $('#dr-level i').style.transform = `translateX(${i * 100}%)`;
    if (ed.draft) ed.draft.pick_level = btns[i].dataset.v;
  }

  function catLabel(kind, name) {
    const list = arr((ed.data.catalogue || {})[kind]);
    return (list.find((x) => x.name === name) || {}).label || name;
  }

  // The grades of a job or gang, lowest first; [] when nobody told us.
  function gradesOf(kind, name) {
    const e = arr((ed.data.catalogue || {})[kind]).find((x) => x.name === name);
    return arr(e && e.grades);
  }

  // "Sergeant and up". Without names: "2+".
  function gradeName(kind, name, n) {
    const grades = gradesOf(kind, name);
    if (grades.length && n <= +grades[0].level) return 'Any grade';
    const g = grades.find((x) => +x.level === n);
    if (!g || !g.label) return `${n}+`;
    return g === grades[grades.length - 1] ? g.label : `${g.label} and up`;
  }

  function paintTokens() {
    const a = ed.draft.access;
    const grade = (kind, i, n) => `<span class="grade"><button data-grade="${kind}:${i}:-1">−</button>${esc(gradeName(kind, a[kind][i].name, n))}<button data-grade="${kind}:${i}:1">+</button></span>`;
    const rm = (kind, i) => `<button class="rm" data-rm="${kind}:${i}">${ICON('i-x')}</button>`;
    $('#acc-jobs').innerHTML = a.jobs.map((j, i) => `<span class="token">${esc(catLabel('jobs', j.name))}${grade('jobs', i, j.grade | 0)}<button class="duty ${j.duty ? 'on' : ''}" data-duty="${i}">DUTY</button>${rm('jobs', i)}</span>`).join('');
    $('#acc-gangs').innerHTML = a.gangs.map((g, i) => `<span class="token">${esc(catLabel('gangs', g.name))}${grade('gangs', i, g.grade | 0)}${rm('gangs', i)}</span>`).join('');
    $('#acc-items').innerHTML = a.items.map((it, i) => `<span class="token">${esc(catLabel('items', it.name))}${rm('items', i)}</span>`).join('');
    $('#acc-players').innerHTML = a.players.map((p, i) => `<span class="token">${esc(p.name)}${rm('players', i)}</span>`).join('');
    $('#acc-aces').innerHTML = a.aces.map((s, i) => `<span class="token">${esc(s)}${rm('aces', i)}</span>`).join('');
  }

  /* ---------------- pickers (search menus) */
  const PICK_HINT = { jobs: 'Add a job…', gangs: 'Add a gang…', items: 'Add an item…', players: 'Add an online player…', aces: 'Add an ace, like doorlock.pd…' };

  function buildPickers() {
    $$('.picker').forEach((p) => {
      const kind = p.dataset.kind;
      p.innerHTML = `${ICON('i-search')}<input placeholder="${PICK_HINT[kind]}" spellcheck="false" maxlength="64"><div class="menu" hidden></div>`;
      const input = p.querySelector('input'), menu = p.querySelector('.menu');
      const show = () => {
        const q = input.value.trim().toLowerCase();
        let opts = [];
        if (kind === 'players') opts = arr(ed.data.online).map((o) => ({ value: o.ref, label: o.name }));
        else if (kind !== 'aces') opts = arr((ed.data.catalogue || {})[kind]).map((o) => ({ value: o.name, label: o.label || o.name, small: o.name }));
        opts = opts.filter((o) => !q || `${o.label} ${o.value}`.toLowerCase().includes(q)).slice(0, 40);
        const free = q && kind !== 'players' && /^[\w.\-]+$/.test(input.value.trim()) && !opts.some((o) => o.value === input.value.trim());
        let h = opts.map((o, i) => `<button data-v="${esc(o.value)}" data-l="${esc(o.label)}" class="${i === 0 ? 'hl' : ''}">${esc(o.label)}${o.small && o.small !== o.label ? `<small>${esc(o.small)}</small>` : ''}</button>`).join('');
        if (free) h += `<button data-v="${esc(input.value.trim())}" data-l="${esc(input.value.trim())}" class="${opts.length ? '' : 'hl'}">Add “${esc(input.value.trim())}”<small>typed</small></button>`;
        if (!h) h = `<div class="none">${kind === 'players' ? 'Nobody online matches.' : 'Type a name.'}</div>`;
        menu.innerHTML = h;
        menu.hidden = false;
      };
      input.addEventListener('focus', show);
      input.addEventListener('input', show);
      input.addEventListener('keydown', (e) => {
        const btns = $$('button', menu);
        const at = btns.findIndex((b) => b.classList.contains('hl'));
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          if (!btns.length) return;
          const n = (at + (e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length;
          btns.forEach((b, i) => b.classList.toggle('hl', i === n));
          btns[n].scrollIntoView({ block: 'nearest' });
        } else if (e.key === 'Enter') {
          e.preventDefault();
          if (btns[at]) addToken(kind, btns[at].dataset.v, btns[at].dataset.l, input);
        } else if (e.key === 'Escape') {
          e.stopPropagation(); menu.hidden = true; input.blur();
        }
      });
      menu.addEventListener('mousedown', (e) => {
        const b = e.target.closest('button');
        if (b) { e.preventDefault(); addToken(kind, b.dataset.v, b.dataset.l, input); }
      });
      input.addEventListener('blur', () => setTimeout(() => { menu.hidden = true; }, 120));
    });
  }

  function addToken(kind, value, label, input) {
    const a = ed.draft.access;
    const list = a[kind];
    const has = kind === 'aces' ? list.includes(value) : kind === 'players' ? list.some((p) => p.ref === value) : list.some((x) => x.name === value);
    if (has) { Sound.play('deny'); return; }
    if (list.length >= (kind === 'players' ? 64 : 24)) { Sound.play('deny'); return; }
    if (kind === 'jobs') list.push({ name: value, grade: 0, duty: false });
    else if (kind === 'gangs') list.push({ name: value, grade: 0 });
    else if (kind === 'items') list.push({ name: value });
    else if (kind === 'players') list.push({ ref: value, name: label });
    else list.push(value);
    Sound.play('beep');
    input.value = '';
    input.blur();
    paintTokens();
  }

  function closeMenus() { $$('.picker .menu').forEach((m) => { m.hidden = true; }); }

  function collect() {
    const d = ed.draft;
    d.name = $('#dr-name').value.trim();
    d.group = $('#dr-group').value.trim();
    d.access.everyone = $('#dr-everyone').checked;
    d.access.passcode = $('#dr-code').value.replace(/\D/g, '') || null;
    d.start_locked = $('#dr-start').checked;
    d.auto_lock = +$('#dr-auto').value;
    d.reach = +$('#dr-reach').value;
    d.swing = $('#dr-swing').checked;
    d.hold = $('#dr-keep-open').checked ? 'open' : $('#dr-keep').checked ? 'unlocked' : null;
    d.hidden = $('#dr-hidden').checked;
    d.pick = $('#dr-pick').checked;
    d.alert = $('#dr-alert').checked;
    return d;
  }

  function save() {
    const d = collect();
    if (!d.name) { $('#dr-name').classList.add('bad'); $('#dr-name').focus(); Sound.play('deny'); return; }
    if (!d.parts.length) { Sound.play('deny'); return toast('denied', 'Scan and pick at least one door first.'); }
    if (d.access.passcode && (d.access.passcode.length < 3 || d.access.passcode.length > 8)) { Sound.play('deny'); return toast('denied', 'A passcode is 3 to 8 digits.'); }
    const out = {
      id: d.id || undefined, name: d.name, group: d.group,
      parts: d.parts.map((p) => ({ hash: p.hash, x: +p.x, y: +p.y, z: +p.z })),
      start_locked: d.start_locked, reach: d.reach, auto_lock: d.auto_lock, swing: d.swing, hold: d.hold, hidden: d.hidden,
      pick: d.pick, pick_level: d.pick_level, alert: d.alert,
      access: {
        everyone: d.access.everyone, jobs: d.access.jobs, gangs: d.access.gangs, items: d.access.items,
        players: d.access.players.map((p) => ({ ref: p.ref })), aces: d.access.aces, passcode: d.access.passcode || '',
      },
    };
    ed.saving = true;
    $('#dr-save').classList.add('saving');
    post('editor', { action: 'save', args: [out] });
  }

  function editorReply(m) {
    if (m.data) { ed.data = m.data; renderEditor(); }
    if (m.status === 'open') return;
    const ok = m.status === 'ok';
    if (ed.saving) {
      ed.saving = false;
      const btn = $('#dr-save');
      btn.classList.remove('saving');
      if (ok) {
        btn.classList.add('saved'); setTimeout(() => btn.classList.remove('saved'), 900);
        Sound.play('save');
        closeDrawer();
        ed.sel = []; ed.scanReturn = false;
        post('mark', { marks: [] });
        if (ed.view === 'scan') setView('doors');
      }
    }
    if (m.text) toast(ok ? 'ok' : 'error', m.text);
    if (!ok) Sound.play('deny');
  }

  /* ------------------------------------------------------------ wiring */
  function closeAll(silent) {
    $('#aim').hidden = true;
    $('#editor').classList.remove('aside');
    $('#keypad').hidden = true;
    if (pk.on) { pk.on = false; cancelAnimationFrame(pk.raf); }
    $('#pick').hidden = true;
    if (!silent || !$('#editor').hidden) { closeDrawer(); }
    $('#editor').hidden = true;
  }

  function paintSoundButton() {
    const b = $('#sound-btn');
    b.classList.toggle('muted', !Sound.on);
    b.querySelector('span').textContent = Sound.on ? 'Sounds on' : 'Sounds off';
  }

  function wire() {
    buildKeys();
    buildTicks();
    buildPickers();
    paintSoundButton();
    wireFinder();
    Move.wire();

    $('#nav').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setView(b.dataset.view); });
    $('#close-btn').addEventListener('click', () => post('close'));
    $('#sound-btn').addEventListener('click', () => Sound.toggle());
    $('#search').addEventListener('input', (e) => { ed.search = e.target.value; renderDoors(); });
    $('#group-chips').addEventListener('click', (e) => { const c = e.target.closest('.chip'); if (c) { ed.group = c.dataset.g; Sound.play('tick'); renderEditor(); } });
    $('#new-door').addEventListener('click', () => { ed.sel = []; ed.scanReturn = false; ed.draft = null; setView('scan'); toast('info', 'Stand at the door and scan. Then pick it on the radar.', 3200); });
    $('#door-list').addEventListener('click', (e) => {
      const go = e.target.closest('[data-go]');
      if (go) return setView(go.dataset.go);
      const hb = e.target.closest('[data-hold]');
      if (hb) {
        const d = doorsList().find((x) => x.id === +hb.dataset.hold);
        if (!d) return;
        const next = HOLD_NEXT[d.hold || 'off'];
        d.hold = next;
        if (next) d.locked = false;
        Sound.play(next ? 'unlock' : 'tick');
        renderEditor();
        post('editor', { action: 'hold', args: [d.id, next] });
        return;
      }
      const sw = e.target.closest('[data-switch]');
      if (sw) {
        const id = +sw.dataset.switch;
        const d = doorsList().find((x) => x.id === id);
        if (!d) return;
        if (d.hold) { Sound.play('deny'); return toast('info', `${d.name} is ${d.hold === 'open' ? 'kept open' : 'kept unlocked'}. Switch the hold off first.`); }
        sw.classList.toggle('open', d.locked);
        sw.closest('.row').classList.toggle('open', d.locked);
        sw.querySelector('span').textContent = d.locked ? 'Open' : 'Locked';
        Sound.play(d.locked ? 'unlock' : 'lock');
        post('editor', { action: 'set', args: [id, !d.locked] });
        return;
      }
      const row = e.target.closest('.row');
      if (row) openDrawer(doorsList().find((x) => x.id === +row.dataset.id));
    });
    $('#door-list').addEventListener('mouseover', (e) => { const r = e.target.closest('.row'); if (r && r !== ed.hover) { ed.hover = r; Sound.play('hover'); } });

    holdable($('#group-grid'), (b) => {
      post('editor', { action: 'group', args: [b.dataset.g, b.dataset.hold === 'lock'] });
      Sound.play(b.dataset.hold === 'lock' ? 'lock' : 'unlock');
    });
    holdable($('#drawer'), (b) => {
      if (b.id !== 'dr-delete' || !ed.draft || !ed.draft.id) return;
      post('editor', { action: 'delete', args: [ed.draft.id] });
      Sound.play('lock');
      closeDrawer();
    });

    $('#editor').addEventListener('pointermove', (e) => {
      const card = e.target.closest('.row, .gcard, .found');
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - r.left}px`);
      card.style.setProperty('--my', `${e.clientY - r.top}px`);
    });

    $('#log-search').addEventListener('input', (e) => { ed.logSearch = e.target.value; renderLogs(); });
    $('#log-refresh').addEventListener('click', () => post('editor', { action: 'logs' }));

    const radius = $('#scan-radius');
    const paintRadius = () => { setRange(radius, radius.value); $('#scan-radius-v').textContent = radius.value + ' m'; paintRadar(); };
    radius.addEventListener('input', paintRadius); paintRadius();
    $('#scan-btn').addEventListener('click', doScan);
    $('#radar-blips').addEventListener('click', (e) => { const b = e.target.closest('.blip'); if (b) toggleSel(b.dataset.hash); });
    $('#scan-list').addEventListener('click', (e) => { const f = e.target.closest('.found'); if (f) toggleSel(f.dataset.hash); });
    $('#manual-add').addEventListener('click', addManual);
    $('#manual-id').addEventListener('keydown', (e) => { if (e.key === 'Enter') addManual(); });
    $('#scan-create').addEventListener('click', () => {
      if (!ed.sel.length) return;
      const parts = ed.sel.map((d) => ({ hash: d.hash, x: d.x, y: d.y, z: d.z }));
      if (ed.scanReturn && ed.draft) {
        ed.draft.parts = parts;
        ed.scanReturn = false;
        setView('doors');
        $('#drawer').classList.add('on'); $('#veil').classList.add('on');
        paintDrawer();
        Sound.play('open');
      } else {
        const d = blank();
        d.parts = parts;
        setView('doors');
        openDrawer(d);
      }
      post('mark', { marks: [] });
    });

    // Drawer
    $('#dr-close').addEventListener('click', closeDrawer);
    $('#dr-cancel').addEventListener('click', closeDrawer);
    $('#veil').addEventListener('click', closeDrawer);
    $('#dr-save').addEventListener('click', save);
    $('#dr-name').addEventListener('input', () => $('#dr-name').classList.remove('bad'));
    $('#dr-scan').addEventListener('click', () => {
      collect();
      ed.scanReturn = true;
      ed.sel = ed.draft.parts.map((p) => ({ ...p }));
      for (const p of ed.sel) if (!ed.scan.some((d) => d.hash === p.hash)) ed.scan.push({ ...p, distance: 0, manual: true });
      closeDrawer();
      setView('scan');
    });
    $('#dr-parts').addEventListener('click', (e) => {
      const b = e.target.closest('[data-rmpart]');
      if (!b) return;
      ed.draft.parts.splice(+b.dataset.rmpart, 1);
      Sound.play('tick');
      paintDrawer();
    });
    $('#dr-access').addEventListener('click', (e) => {
      const rm = e.target.closest('[data-rm]');
      const gr = e.target.closest('[data-grade]');
      const du = e.target.closest('[data-duty]');
      const a = ed.draft.access;
      if (rm) { const [k, i] = rm.dataset.rm.split(':'); a[k].splice(+i, 1); Sound.play('tick'); }
      else if (gr) { const [k, i, s] = gr.dataset.grade.split(':'); const t = a[k][+i], g = gradesOf(k, t.name); t.grade = clamp((t.grade | 0) + +s, 0, g.length ? +g[g.length - 1].level : 99); Sound.play('tick'); }
      else if (du) { const t = a.jobs[+du.dataset.duty]; t.duty = !t.duty; Sound.play('beep'); }
      else return;
      paintTokens();
    });
    ['#dr-everyone', '#dr-pick', '#dr-start', '#dr-swing', '#dr-hidden', '#dr-alert', '#dr-keep', '#dr-keep-open'].forEach((s) => $(s).addEventListener('change', () => {
      Sound.play($(s).checked ? 'beep' : 'tick');
      // Open means unlocked too; not unlocked means not open either.
      if (s === '#dr-keep-open' && $(s).checked) $('#dr-keep').checked = true;
      if (s === '#dr-keep' && !$(s).checked) $('#dr-keep-open').checked = false;
      if (s === '#dr-start' && ed.draft) ed.draft.start_locked = $(s).checked;
      paintDrawer();
    }));
    $('#dr-auto').addEventListener('input', (e) => { setRange(e.target, e.target.value); paintDrawer(); });
    $('#dr-reach').addEventListener('input', (e) => { setRange(e.target, e.target.value); paintDrawer(); });
    $('#dr-auto-presets').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { setRange($('#dr-auto'), b.dataset.v); Sound.play('tick'); paintDrawer(); } });
    $('#dr-level').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { setSeg(b.dataset.v); Sound.play('tick'); } });
    $('#dr-code').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 8); });
    $('#dr-code-gen').addEventListener('click', () => {
      let c = '';
      for (let i = 0; i < 4; i++) c += Math.floor(Math.random() * 10);
      $('#dr-code').value = c; Sound.play('beep');
    });
    $('#dr-code-clear').addEventListener('click', () => { $('#dr-code').value = ''; Sound.play('tick'); });

    // Lockpick clicks
    $('#pk-dial').addEventListener('mousedown', pickTry);

    // Keys
    window.addEventListener('keydown', (e) => {
      const typing = e.target && (e.target.tagName === 'INPUT');
      if (!$('#keypad').hidden) {
        e.preventDefault();
        if (/^\d$/.test(e.key)) kpPress(e.key);
        else if (e.key === 'Backspace') kpPress('back');
        else if (e.key === 'Delete') kpPress('clr');
        else if (e.key === 'Enter' || e.key === 'NumpadEnter') kpPress('go');
        else if (e.key === 'Escape') post('close');
        return;
      }
      if (pk.on) {
        e.preventDefault();
        if (e.key === ' ' || e.key === 'Enter' || e.key.toLowerCase() === 'e') pickTry();
        else if (e.key === 'Escape') { pk.done = true; finishPick(false); }
        return;
      }
      if (!$('#editor').hidden && e.key === 'Escape') {
        e.preventDefault();
        if ($$('.picker .menu').some((m) => !m.hidden)) return closeMenus();
        if ($('#drawer').classList.contains('on')) return closeDrawer();
        post('close');
      } else if (!$('#editor').hidden && e.key === 'Enter' && typing && e.target.id === 'dr-name') {
        save();
      }
    });
  }

  /* ------------------------------------------------------------ messages */
  window.addEventListener('message', (e) => {
    const m = e.data || {};
    try {
      switch (m.type) {
        case 'config':
          T = m.text && typeof m.text === 'object' ? m.text : {};
          KEY = { use: String(m.use_key || 'e').toUpperCase(), pick: String(m.pick_key || 'g').toUpperCase() };
          for (const o of orbs.values()) o.key = '';
          break;
        case 'icons': renderIcons(m.list); break;
        case 'state':
          burst(m.id, m.locked);
          if (m.near) Sound.play(m.locked ? 'lock' : 'unlock');
          if (ed.data) {
            const d = doorsList().find((x) => x.id === m.id);
            if (d) { d.locked = m.locked; if (!$('#editor').hidden) { renderDoors(); renderGroups(); } }
          }
          break;
        case 'toast':
          toast(m.kind, m.text, m.ms || 3800);
          if (m.kind === 'denied' || m.kind === 'error') Sound.play('deny');
          break;
        case 'keypad': openKeypad(m); requestAnimationFrame(() => Move.fit('keypad')); break;
        case 'keypad_result': keypadResult(m); break;
        case 'pick': openPick(m); requestAnimationFrame(() => Move.fit('pick')); break;
        case 'editor':
          if (m.status === 'open' || $('#editor').hidden) openEditor(m.data);
          editorReply(m);
          break;
        case 'logs': ed.logs = arr(m.rows); renderLogs(); break;
        case 'found': onFound(m); break;
        case 'aim': onAim(m.hit, m.cam); break;
        case 'aim_take': onAimTake(m); break;
        case 'close': closeAll(false); break;
      }
    } catch (err) {
      console.error('phantomdoorlock page', err);
    }
  });

  wire();

  /* ------------------------------------------------------------ demo
   * index.html?demo=editor | keypad | pick | icons | all, in a browser. */
  function demoPost(name, data) {
    if (name === 'close') { closeAll(false); return {}; }
    if (name === 'here') return { ok: true, x: 100, y: 200, z: 30, heading: 20 };
    if (name === 'find') {
      const R = data.radius || 15;
      let seed = 7;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const objs = [];
      for (let i = 0; i < 46; i++) {
        const a = rnd() * Math.PI * 2, d = 1.5 + rnd() * (R - 1.5);
        const model = '0x' + Array.from({ length: 16 }, () => '0123456789abcdef'[(rnd() * 16) | 0]).join('');
        objs.push({ cat: 'object', id: model, model, kind: 12, x: 100 + Math.cos(a) * d, y: 200 + Math.sin(a) * d, z: 30 + rnd() * 2, distance: d });
      }
      setTimeout(() => window.postMessage({ type: 'found', status: 'ok', items: [
        { cat: 'player', id: '1', name: 'Admin Kai', you: true, x: 100, y: 200, z: 30, distance: 0, heading: 20, zone: 0 },
        { cat: 'player', id: '4', name: 'Officer Vale', x: 104.2, y: 207.9, z: 30.1, distance: 8.9, heading: 270, zone: 0 },
        { cat: 'vehicle', id: '311', model: '9c1f0e2b7a64d815', x: 92.4, y: 205.1, z: 30.2, distance: 9.2, heading: 88.5, ambient: true, parked: true, seated: 0 },
        { cat: 'vehicle', id: '342', model: '51a6e0c3b9d27f04', x: 108.7, y: 193.3, z: 30.3, distance: 11.0, heading: 181.2, owner: 4, owner_name: 'Officer Vale', driving: false, seated: 1 },
        { cat: 'vehicle', id: '355', model: 'e07b4c1d92af3368', x: 95.1, y: 189.6, z: 30.1, distance: 11.5, heading: 2.4, world: true, parked: true, seated: 0 },
        { cat: 'ped', id: '318', model: '7f02a9c4e15b6d30', x: 97.3, y: 196.2, z: 30, distance: 4.7, heading: 140, ambient: true },
        { cat: 'ped', id: '327', model: 'a2c9e471f0b35d18', x: 106.2, y: 202.8, z: 30, distance: 6.8, heading: 300, ambient: true },
      ].filter((x) => x.distance <= R) }, '*'), 260);
      return { ok: true, notes: { objects_total: objs.length }, items: [
        { cat: 'door', id: '6812ab5a722ab8ad', x: 101.2, y: 201.6, z: 30, distance: 2.04, locked: false, closed: true },
        { cat: 'door', id: '6812ab5a722ab8ae', x: 102.6, y: 201.3, z: 30, distance: 2.9, locked: false, closed: true },
        { cat: 'door', id: 'a4c09f11e0b2d377', x: 96.5, y: 203.1, z: 30, distance: 4.7, locked: true, closed: true },
        { cat: 'atm', id: '0x2b6a91f0d4c3e857', model: '0x2b6a91f0d4c3e857', x: 103.5, y: 197.2, z: 30, distance: 4.5 },
        { cat: 'pump', id: '0x5e19c7a03b2d48f6', model: '0x5e19c7a03b2d48f6', kind: 'car', x: 91.2, y: 198.4, z: 30, distance: 8.95 },
      ].concat(objs) };
    }
    if (name === 'aim') return { ok: true, key: 'E', mode: DEMO === 'aimcam' ? 'camera' : 'ray' };
    if (name === 'scan') return { ok: true, doors: [
      { hash: '6812ab5a722ab8ad', x: 101.2, y: 201.6, z: 30, distance: 2.04, locked: false, closed: true },
      { hash: '6812ab5a722ab8ae', x: 102.6, y: 201.3, z: 30, distance: 2.9, locked: false, closed: true },
      { hash: 'a4c09f11e0b2d377', x: 96.5, y: 203.1, z: 30, distance: 4.7, locked: true, closed: true },
      { hash: '1b77e0c9d2aa0f45', x: 103.9, y: 196.2, z: 30.4, distance: 5.4, locked: false, closed: false },
      { hash: 'cc01de55aa98b210', x: 98.1, y: 195, z: 30, distance: 5.6, locked: false, closed: true },
    ] };
    if (name === 'editor' && data.action === 'logs') {
      const t = Date.now() / 1000;
      setTimeout(() => window.postMessage({ type: 'logs', rows: [
        { t: t - 40, door: 'Front Desk', who: 'Officer Vale', action: 'unlocked', how: 'key' },
        { t: t - 300, door: 'Vault', who: 'Unknown', action: 'lockpick started', how: 'pick' },
        { t: t - 900, door: 'Armory', who: 'Sgt. Reyes', action: 'locked', how: 'group' },
        { t: t - 4000, door: 'Back Lot Gate', who: 'Console', action: 'locked', how: 'auto' },
        { t: t - 9000, door: 'Clinic Storage', who: 'Admin Kai', action: 'saved', how: 'editor' },
        { t: t - 90000, door: 'Studio', who: 'Mara', action: 'unlocked', how: 'code' },
      ] }, '*'), 80);
    }
    if (name === 'editor' && data.action === 'save') {
      setTimeout(() => window.postMessage({ type: 'editor', data: ed.data, status: 'ok', text: 'Door saved.' }, '*'), 400);
    }
    if (name === 'code') {
      setTimeout(() => window.postMessage({ type: 'keypad_result', ok: data.code === '1234', text: data.code === '1234' ? 'Unlocked · Records Room' : 'Wrong code.' }, '*'), 300);
    }
    return { ok: true };
  }

  if (DEMO) {
    document.body.classList.add('demo');
    const job = (name, grade, duty) => ({ name, grade, duty });
    const D = (id, name, group, locked, access, extra = {}) => ({
      id, name, group, locked, reach: 2, hidden: false, pick: false, keypad: !!access.passcode, start_locked: true, auto_lock: 0,
      swing: false, pick_level: 'normal', alert: false, made_by: 'Admin Kai', made_at: Date.now() / 1000 - 86400 * 3,
      pos: { x: 0, y: 0, z: 0 }, parts: [{ hash: (id * 0x9e3779b1 >>> 0).toString(16).padStart(8, '0') + 'a1b2c3d4', x: 0, y: 0, z: 0 }],
      access: Object.assign({ everyone: false, jobs: [], gangs: [], items: [], players: [], aces: [], passcode: null }, access), ...extra,
    });
    const ranks = (...names) => names.map((label, level) => ({ level, label }));
    const data = {
      policy: true, rules: 37, max_rules: 256, groups: ['bank', 'clinic', 'diner', 'docks', 'mrpd'],
      online: [{ ref: 'online:1', name: 'Mara Quinn' }, { ref: 'online:2', name: 'Officer Vale' }, { ref: 'online:3', name: 'Sgt. Reyes' }],
      catalogue: { onyx: true, items_from: 'inventory',
        jobs: [
          { name: 'police', label: 'Police', grades: ranks('Recruit', 'Officer', 'Sergeant', 'Lieutenant', 'Chief') },
          { name: 'ambulance', label: 'EMS', grades: ranks('Trainee', 'Medic', 'Doctor', 'Chief') },
          { name: 'mechanic', label: 'Mechanic', grades: ranks('Trainee', 'Mechanic', 'Boss') },
          { name: 'banker', label: 'Bank', grades: ranks('Teller', 'Clerk', 'Manager') }],
        gangs: [{ name: 'vipers', label: 'Vipers', grades: ranks('Runner', 'Member', 'Boss') }, { name: 'kings', label: 'Kings', grades: ranks('Runner', 'Member', 'Boss') }],
        items: [{ name: 'keycard', label: 'Keycard' }, { name: 'lockpick', label: 'Lockpick' }, { name: 'vault_key', label: 'Vault key' }] },
      doors: [
        D(1, 'Front Desk', 'mrpd', false, { jobs: [job('police', 0, false)] }),
        D(2, 'Armory', 'mrpd', true, { jobs: [job('police', 2, true)] }, { auto_lock: 30 }),
        D(3, 'Cells', 'mrpd', true, { jobs: [job('police', 1, true)] }, { parts: [{ hash: '6812ab5a722ab8ad', x: 0, y: 0, z: 0 }, { hash: '6812ab5a722ab8ae', x: 0, y: 0, z: 0 }] }),
        D(4, 'Vault', 'bank', true, { jobs: [job('banker', 2, false)], items: [{ name: 'vault_key' }] }, { pick: true, pick_level: 'hard', alert: true }),
        D(5, 'Records Room', 'mrpd', true, { passcode: '1234', jobs: [job('police', 2, false)] }),
        D(6, 'Clinic Storage', 'clinic', false, { jobs: [job('ambulance', 0, true)], items: [{ name: 'keycard' }] }, { auto_lock: 10 }),
        D(7, 'Warehouse', 'docks', true, { jobs: [job('mechanic', 2, false), job('police', 2, true)], gangs: [{ name: 'vipers', grade: 1 }], items: [{ name: 'keycard' }], players: [{ ref: 'p1', name: 'Mara Quinn' }] }),
        D(8, 'Back Lot Gate', 'mrpd', true, { jobs: [job('police', 0, false)], gangs: [] }, { swing: true }),
        D(9, 'Garage Door', '', false, { everyone: true }, { hold: 'open' }),
        D(10, 'Diner Front', 'diner', false, { jobs: [job('mechanic', 0, false)] }, { hold: 'unlocked', auto_lock: 60 }),
      ],
    };
    const mode = DEMO;
    window.postMessage({ type: 'config', use_key: 'e', pick_key: 'g', text: {} }, '*');
    const icons = () => window.postMessage({ type: 'icons', list: [
      { id: 1, x: 0.36, y: 0.46, locked: true, name: 'Front Desk', focus: true, access: true, keypad: false, pick: false, dist: 1.2 },
      { id: 4, x: 0.62, y: 0.38, locked: true, name: 'Vault', focus: false, access: false, keypad: false, pick: true, dist: 5.1 },
      { id: 6, x: 0.78, y: 0.52, locked: false, name: 'Clinic Storage', focus: false, access: false, keypad: false, pick: false, dist: 6.8 },
      { id: 9, x: 0.2, y: 0.6, locked: false, name: 'Garage Door', focus: false, access: true, keypad: false, pick: false, hold: 'open', dist: 4.2 },
    ] }, '*');
    setTimeout(() => {
      if (mode === 'icons' || mode === 'all' || mode === '1') {
        icons();
        setTimeout(() => window.postMessage({ type: 'toast', kind: 'unlocked', text: 'Unlocked · Front Desk' }, '*'), 400);
        setTimeout(() => window.postMessage({ type: 'toast', kind: 'alert', text: 'Someone is picking the lock at Vault.', ms: 9000 }, '*'), 700);
      }
      if (mode === 'pickfocus') {
        window.postMessage({ type: 'icons', list: [{ id: 4, x: 0.5, y: 0.45, locked: true, name: 'Vault', focus: true, access: false, keypad: true, pick: true, dist: 1.1 }] }, '*');
      }
      if (mode === 'editor' || mode === 'all' || mode === '1') window.postMessage({ type: 'editor', data, status: 'open' }, '*');
      if (mode === 'hold') { icons(); window.postMessage({ type: 'editor', data, status: 'open' }, '*'); setTimeout(() => openDrawer(data.doors[8]), 300); }
      if (mode === 'drawer') { window.postMessage({ type: 'editor', data, status: 'open' }, '*'); setTimeout(() => openDrawer(data.doors[6]), 300); }
      if (mode === 'scan') { window.postMessage({ type: 'editor', data, status: 'open' }, '*'); setTimeout(() => { setView('scan'); doScan().then(() => { toggleSel('a4c09f11e0b2d377'); toggleSel('1b77e0c9d2aa0f45'); }); }, 300); }
      if (mode === 'groups' || mode === 'logs') { window.postMessage({ type: 'editor', data, status: 'open' }, '*'); setTimeout(() => setView(mode), 300); }
      if (mode === 'finder' || mode === 'finderdoor') {
        window.postMessage({ type: 'editor', data, status: 'open' }, '*');
        setTimeout(() => { setView('finder'); findScan().then(() => setTimeout(() => {
          const v = fdItems().find((x) => x.cat === (mode === 'finder' ? 'vehicle' : 'door') && (mode === 'finder' ? x.owner : true));
          if (v) fdSelect(keyOf(v));
        }, 500)); }, 300);
      }
      if (mode === 'aim') {
        window.postMessage({ type: 'editor', data, status: 'open' }, '*');
        setTimeout(() => { setView('finder'); aimStart().then(() => window.postMessage({ type: 'aim', hit: { x: 112.418, y: 206.093, z: 31.27, distance: 13.6, entity: '0000000000000000a3f19c2e7b5d0481' } }, '*')); }, 300);
      }
      if (mode === 'aimcam') {
        window.postMessage({ type: 'editor', data, status: 'open' }, '*');
        // Standing at 100,200 looking at the parked car at 92.4,205.1 (heading ~56°, slightly down).
        setTimeout(() => { setView('finder'); aimStart().then(() => setTimeout(() => window.postMessage({ type: 'aim', hit: false, cam: { x: 100, y: 200, z: 31.6, heading: 56.1, pitch: -6.5 } }, '*'), 500)); }, 300);
      }
      if (mode === 'fixed') {
        window.postMessage({ type: 'icons', list: [{ id: 1, x: 0.5, y: 0.74, fixed: true, locked: true, name: 'Front Desk', focus: true, access: true, keypad: false, pick: false, dist: 1.2 }] }, '*');
      }
      if (mode === 'moved') {
        Move.pos.editor = { x: 120, y: 40 }; Move.apply('editor');
        window.postMessage({ type: 'editor', data, status: 'open' }, '*');
      }
      if (mode === 'keypad') window.postMessage({ type: 'keypad', id: 5, name: 'Records Room', locked: true }, '*');
      if (mode === 'pick') window.postMessage({ type: 'pick', id: 4, token: 'demo', name: 'Vault', pins: 4, zone: 34 }, '*');
    }, 60);
  }
})();
