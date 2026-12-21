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
      const key = `${d.locked}|${d.focus}|${d.access}|${d.keypad}|${d.pick}|${d.name}`;
      if (key !== o.key) {
        o.key = key;
        el.classList.toggle('open', !d.locked);
        el.classList.toggle('focus', !!d.focus);
        el.querySelector('.orb-name').textContent = d.name;
        el.querySelector('.orb-state').textContent = d.locked ? say('locked', 'Locked') : say('unlocked', 'Unlocked');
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
    const el = document.createElement('div');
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
    if (v === 'scan') { paintRadar(); markSelection(); } else post('mark', { marks: [] });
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
    $('#xel-note').hidden = !!(ed.data.catalogue && ed.data.catalogue.xel);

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
  }

  function accessPills(d) {
    const a = d.access || {};
    if (a.everyone) return `<span class="pill m">${ICON('i-door')}Everyone</span>`;
    const out = [];
    const cat = (ed.data.catalogue || {});
    const labelOf = (list, name) => (arr(list).find((x) => x.name === name) || {}).label || name;
    for (const j of arr(a.jobs)) out.push(`<span class="pill m">${ICON('i-shield')}${esc(labelOf(cat.jobs, j.name))}${j.grade ? ' ' + j.grade + '+' : ''}${j.duty ? ' · duty' : ''}</span>`);
    for (const g of arr(a.gangs)) out.push(`<span class="pill v">${ICON('i-groups')}${esc(labelOf(cat.gangs, g.name))}${g.grade ? ' ' + g.grade + '+' : ''}</span>`);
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
          <button class="lockswitch ${d.locked ? '' : 'open'}" data-switch="${d.id}"><span>${d.locked ? 'Locked' : 'Open'}</span><i>${LOCK()}</i></button>
          <button class="row-edit" data-edit="${d.id}">${ICON('i-edit')}</button>
        </div>
      </div>`).join('');
  }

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
      toast('error', res && res.reason === 'old'
        ? 'This FasterMP build can’t list doors yet. Type the id from doorprobe below.'
        : 'No doors found here. Walk closer and scan again.', 5200);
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
    const v = $('#manual-id').value.trim().toLowerCase();
    if (!/^[0-9a-f]{16}$/.test(v)) { Sound.play('deny'); return toast('denied', 'A door id is 16 hex digits, as doorprobe shows it.'); }
    if (ed.scan.some((d) => d.hash === v)) return toggleSel(v);
    const here = await post('here');
    if (!here || !here.ok) return toast('error', 'Couldn’t read your position. Stand at the door and try again.');
    ed.here = here;
    ed.scan.push({ hash: v, x: here.x, y: here.y, z: here.z, distance: 0, manual: true });
    $('#manual-id').value = '';
    toggleSel(v);
  }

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
    const orbOpen = d.id ? d.locked === false : d.start_locked === false;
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

  function paintTokens() {
    const a = ed.draft.access;
    const grade = (kind, i, n) => `<span class="grade"><button data-grade="${kind}:${i}:-1">−</button>${n}+<button data-grade="${kind}:${i}:1">+</button></span>`;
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
      start_locked: d.start_locked, reach: d.reach, auto_lock: d.auto_lock, swing: d.swing, hidden: d.hidden,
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

    $('#nav').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setView(b.dataset.view); });
    $('#close-btn').addEventListener('click', () => post('close'));
    $('#sound-btn').addEventListener('click', () => Sound.toggle());
    $('#search').addEventListener('input', (e) => { ed.search = e.target.value; renderDoors(); });
    $('#group-chips').addEventListener('click', (e) => { const c = e.target.closest('.chip'); if (c) { ed.group = c.dataset.g; Sound.play('tick'); renderEditor(); } });
    $('#new-door').addEventListener('click', () => { ed.sel = []; ed.scanReturn = false; ed.draft = null; setView('scan'); toast('info', 'Stand at the door and scan. Then pick it on the radar.', 3200); });
    $('#door-list').addEventListener('click', (e) => {
      const go = e.target.closest('[data-go]');
      if (go) return setView(go.dataset.go);
      const sw = e.target.closest('[data-switch]');
      if (sw) {
        const id = +sw.dataset.switch;
        const d = doorsList().find((x) => x.id === id);
        if (!d) return;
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
      else if (gr) { const [k, i, s] = gr.dataset.grade.split(':'); const t = a[k][+i]; t.grade = clamp((t.grade | 0) + +s, 0, 99); Sound.play('tick'); }
      else if (du) { const t = a.jobs[+du.dataset.duty]; t.duty = !t.duty; Sound.play('beep'); }
      else return;
      paintTokens();
    });
    ['#dr-everyone', '#dr-pick', '#dr-start', '#dr-swing', '#dr-hidden', '#dr-alert'].forEach((s) => $(s).addEventListener('change', () => {
      Sound.play($(s).checked ? 'beep' : 'tick');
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
        case 'keypad': openKeypad(m); break;
        case 'keypad_result': keypadResult(m); break;
        case 'pick': openPick(m); break;
        case 'editor':
          if (m.status === 'open' || $('#editor').hidden) openEditor(m.data);
          editorReply(m);
          break;
        case 'logs': ed.logs = arr(m.rows); renderLogs(); break;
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
    const data = {
      policy: true, rules: 37, max_rules: 256, groups: ['bank', 'clinic', 'mrpd', 'studio'],
      online: [{ ref: 'online:1', name: 'Mara Quinn' }, { ref: 'online:2', name: 'Officer Vale' }, { ref: 'online:3', name: 'Sgt. Reyes' }],
      catalogue: { xel: true,
        jobs: [{ name: 'police', label: 'Police' }, { name: 'ambulance', label: 'EMS' }, { name: 'mechanic', label: 'Mechanic' }, { name: 'banker', label: 'Bank' }],
        gangs: [{ name: 'vipers', label: 'Vipers' }, { name: 'saints', label: 'Saints' }],
        items: [{ name: 'keycard', label: 'Keycard' }, { name: 'lockpick', label: 'Lockpick' }, { name: 'vault_key', label: 'Vault key' }] },
      doors: [
        D(1, 'Front Desk', 'mrpd', false, { jobs: [job('police', 0, false)] }),
        D(2, 'Armory', 'mrpd', true, { jobs: [job('police', 3, true)] }, { auto_lock: 30 }),
        D(3, 'Cells', 'mrpd', true, { jobs: [job('police', 1, true)] }, { parts: [{ hash: '6812ab5a722ab8ad', x: 0, y: 0, z: 0 }, { hash: '6812ab5a722ab8ae', x: 0, y: 0, z: 0 }] }),
        D(4, 'Vault', 'bank', true, { jobs: [job('banker', 2, false)], items: [{ name: 'vault_key' }] }, { pick: true, pick_level: 'hard', alert: true }),
        D(5, 'Records Room', 'mrpd', true, { passcode: '1234', jobs: [job('police', 2, false)] }),
        D(6, 'Clinic Storage', 'clinic', false, { jobs: [job('ambulance', 0, true)], items: [{ name: 'keycard' }] }, { auto_lock: 10 }),
        D(7, 'Studio', 'studio', true, { players: [{ ref: 'p1', name: 'Mara Quinn' }], passcode: '0420' }),
        D(8, 'Back Lot Gate', 'mrpd', true, { jobs: [job('police', 0, false)], gangs: [] }, { swing: true }),
        D(9, 'Garage Door', '', false, { everyone: true }),
      ],
    };
    const mode = DEMO;
    window.postMessage({ type: 'config', use_key: 'e', pick_key: 'g', text: {} }, '*');
    const icons = () => window.postMessage({ type: 'icons', list: [
      { id: 1, x: 0.36, y: 0.46, locked: true, name: 'Front Desk', focus: true, access: true, keypad: false, pick: false, dist: 1.2 },
      { id: 4, x: 0.62, y: 0.38, locked: true, name: 'Vault', focus: false, access: false, keypad: false, pick: true, dist: 5.1 },
      { id: 6, x: 0.78, y: 0.52, locked: false, name: 'Clinic Storage', focus: false, access: false, keypad: false, pick: false, dist: 6.8 },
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
      if (mode === 'drawer') { window.postMessage({ type: 'editor', data, status: 'open' }, '*'); setTimeout(() => openDrawer(data.doors[3]), 300); }
      if (mode === 'scan') { window.postMessage({ type: 'editor', data, status: 'open' }, '*'); setTimeout(() => { setView('scan'); doScan().then(() => { toggleSel('a4c09f11e0b2d377'); toggleSel('1b77e0c9d2aa0f45'); }); }, 300); }
      if (mode === 'groups' || mode === 'logs') { window.postMessage({ type: 'editor', data, status: 'open' }, '*'); setTimeout(() => setView(mode), 300); }
      if (mode === 'keypad') window.postMessage({ type: 'keypad', id: 5, name: 'Records Room', locked: true }, '*');
      if (mode === 'pick') window.postMessage({ type: 'pick', id: 4, token: 'demo', name: 'Vault', pins: 4, zone: 34 }, '*');
    }, 60);
  }
})();
