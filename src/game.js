// Zoomline game: loop, input, UI, storage, online sync.
(function () {
  'use strict';
  // ---- Online sync config: paste your Supabase project URL and anon key here to bake them in ----
  const CLOUD_DEFAULT = { url: '', key: '' };
  const SHOW_SYNC = false; // login + online sync are built but hidden for v1

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (steps) => {
    if (steps === null || steps === undefined) return '-:--.--';
    const ms = Math.round(steps * 1000 / 60);
    const m = Math.floor(ms / 60000), s = Math.floor(ms / 1000) % 60, c = Math.floor(ms / 10) % 100;
    return m + ':' + String(s).padStart(2, '0') + '.' + String(c).padStart(2, '0');
  };
  const fmt3 = (steps) => { const ms = Math.round(steps * 1000 / 60); return String(Math.floor(ms / 60000)).padStart(2, '0') + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0') + '.' + String(ms % 1000).padStart(3, '0'); };
  const fmtDiff = (d) => (d < 0 ? '-' : '+') + (Math.abs(d) / 60).toFixed(2);
  function hash(str) { // cyrb53
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  }
  function toast(msg, ms) {
    const t = $('toast'); t.textContent = msg; t.style.display = 'block';
    clearTimeout(toast._t); toast._t = setTimeout(() => { t.style.display = 'none'; }, ms || 2600);
  }

  // ---------- local storage ----------
  let storageOK = true;
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { storageOK = false; return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { storageOK = false; return false; } }
  };
  const GUEST = 'guest';
  const VERSION = 'v5';
  const DEFAULT_CAR = { body: 'open', paint: '#ff3e3e', accent: '#ffffff', wheel: '#d8dbe2', frame: '#1a1c26', pattern: 'stripe', number: 7 };
  let DB = LS.get('zoomline.v1', null);
  if (!DB || !DB.profiles) DB = { current: null, profiles: {}, settings: {} };
  DB.settings = Object.assign({ mute: false, cam: 0, qual: 1 }, DB.settings || {});
  const persist = () => LS.set('zoomline.v1', DB);
  const keyOf = (name) => name.trim().toLowerCase().replace(/\s+/g, ' ');
  function newProfile(name) { return { name, pin: null, car: Object.assign({}, DEFAULT_CAR), levels: {}, dirty: false }; }
  function profile() {
    const k = DB.current || GUEST;
    if (!DB.profiles[k]) DB.profiles[k] = newProfile(k === GUEST ? 'Guest' : k);
    const p = DB.profiles[k];
    if (!p.carV4) { p.car = Object.assign({}, p.car, { body: 'open' }); p.carV4 = true; }
    return p;
  }
  function loggedIn() { return !!DB.current; }
  // merge b into a, keeping the faster time per level
  function mergeLevels(a, b) {
    let changed = false;
    for (const id in (b || {})) {
      const x = a[id], y = b[id];
      if (!y || !y.best) continue;
      if (!x || !x.best || y.best < x.best || (y.best === x.best && !x.ghost && y.ghost)) { a[id] = y; changed = true; }
    }
    return changed;
  }

  // ---------- online sync (Supabase) ----------
  const Cloud = {
    cfg() { const c = LS.get('zoomline.cloud', null); return (c && c.url) ? c : CLOUD_DEFAULT; },
    on() { const c = this.cfg(); return !!(c.url && c.key); },
    status: 'off',
    async req(path, opts) {
      const c = this.cfg();
      const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = setTimeout(() => ctl && ctl.abort(), 9000);
      try {
        const r = await fetch(c.url.replace(/\/+$/, '') + path, Object.assign({
          signal: ctl ? ctl.signal : undefined,
          headers: { apikey: c.key, Authorization: 'Bearer ' + c.key, 'Content-Type': 'application/json' }
        }, opts || {}));
        const txt = await r.text();
        let body = null; try { body = txt ? JSON.parse(txt) : null; } catch (e) { body = txt; }
        if (!r.ok) { const err = new Error((body && body.message) || ('HTTP ' + r.status)); err.server = true; throw err; }
        this.setStatus('ok');
        return body;
      } catch (e) {
        if (!e.server) this.setStatus('offline');
        throw e;
      } finally { clearTimeout(timer); }
    },
    rpc(fn, args) { return this.req('/rest/v1/rpc/' + fn, { method: 'POST', body: JSON.stringify(args) }); },
    setStatus(s) { this.status = s; updateSyncPill(); },
    async login(name, pinHash) {
      return this.rpc('zl_login', { p_name: keyOf(name), p_pin: pinHash, p_display: name.trim() });
    },
    async save(p) {
      const data = { car: p.car, levels: p.levels };
      return this.rpc('zl_save', { p_name: keyOf(p.name), p_pin: p.pin, p_data: data });
    },
    async submit(p, levelId, lv) {
      return this.rpc('zl_submit', {
        p_name: keyOf(p.name), p_pin: p.pin, p_display: p.name, p_level: levelId,
        p_time: lv.best, p_ghost: lv.ghost || [], p_car: lv.car || p.car
      });
    },
    async top(levelId) {
      return this.req('/rest/v1/zl_runs?level=eq.' + encodeURIComponent(levelId) + '&select=id,display,name,time_ms,car&order=time_ms.asc&limit=25');
    },
    async ghost(id) {
      const r = await this.req('/rest/v1/zl_runs?id=eq.' + encodeURIComponent(id) + '&select=ghost');
      return r && r[0] ? r[0].ghost : null;
    }
  };
  function updateSyncPill() {
    const p = $('syncPill'); if (!p) return;
    if (!Cloud.on()) { p.textContent = 'not set up'; p.className = 'sync'; }
    else if (Cloud.status === 'ok') { p.textContent = 'online'; p.className = 'sync ok'; }
    else if (Cloud.status === 'offline') { p.textContent = 'offline, saving locally'; p.className = 'sync off'; }
    else { p.textContent = 'ready'; p.className = 'sync'; }
    renderWho();
  }
  let syncing = false;
  async function syncNow(quiet) {
    const p = profile();
    if (!loggedIn() || !Cloud.on() || !p.pin || syncing) return;
    syncing = true;
    try {
      const remote = await Cloud.login(p.name, p.pin);
      if (remote && remote.levels) mergeLevels(p.levels, remote.levels);
      if (remote && remote.car && !p.carTouched) p.car = remote.car;
      await Cloud.save(p);
      for (const id in p.levels) if (p.levels[id].unsent) { await Cloud.submit(p, id, p.levels[id]); delete p.levels[id].unsent; }
      p.dirty = false; persist();
      if (!quiet) toast('Progress synced');
    } catch (e) {
      if (!quiet) toast(e.server ? 'Sync problem: ' + e.message : 'Offline: progress saved on this computer');
    } finally { syncing = false; }
  }
  window.addEventListener('online', () => syncNow(true));
  setInterval(() => { if (profile().dirty) syncNow(true); }, 45000);

  // ---------- tracks, bots, medals ----------
  const BOTS = [
    ['Zara Zoom', 1.0, { body: 'open', pattern: 'twotone', frame: '#1a1c26', paint: '#31e8ff', accent: '#16163a', wheel: '#ffffff', number: 1 }],
    ['Captain Drift', 0.95, { body: 'open', paint: '#7a4dff', accent: '#ffd23f', wheel: '#ffd23f', number: 22 }],
    ['Turbo Tilly', 0.9, { body: 'open', pattern: 'side', frame: '#ffffff', paint: '#ff4fa0', accent: '#ffffff', wheel: '#ffffff', number: 9 }],
    ['Mo Mentum', 0.85, { body: 'open', paint: '#3fd46a', accent: '#2b2d3a', wheel: '#ffd23f', number: 4 }],
    ['Pip Piston', 0.8, { body: 'open', pattern: 'stripe', frame: '#1a1c26', paint: '#ff8a1f', accent: '#2b2d3a', wheel: '#1d1f27', number: 12 }],
    ['Rusty Bolt', 0.72, { body: 'open', paint: '#8a5a35', accent: '#ffd23f', wheel: '#1d1f27', number: 88 }],
    ['Sunday Sam', 0.64, { body: 'open', paint: '#ffd23f', accent: '#ff3e3e', wheel: '#ffffff', number: 3 }]
  ];
  const LEVELS = [];
  // Baked bot replays: Int16 frames (position deltas in 2 cm units, quaternion * 1000) kept
  // every few sim steps. Expand them to one frame every 2 steps like a recorded ghost.
  function decodeGhost(b, every) {
    const bin = atob(b.g), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const a = new Int16Array(u8.buffer), n = a.length / 7, fr = [];
    let x = b.first[0], y = b.first[1], z = b.first[2];
    for (let j = 0; j < n; j++) {
      x += a[j * 7]; y += a[j * 7 + 1]; z += a[j * 7 + 2];
      fr.push([x / 50, y / 50, z / 50, a[j * 7 + 3] / 1000, a[j * 7 + 4] / 1000, a[j * 7 + 5] / 1000, a[j * 7 + 6] / 1000]);
    }
    const out = [], per = every / 2, total = b.last / 2;
    for (let f = 0; f <= total; f++) {
      const t = f / per, i = Math.min(n - 1, Math.floor(t)), k = Math.min(n - 1, i + 1);
      const w = i === k ? 0 : Math.min(1, t - i), A = fr[i], B = fr[k];
      const s = A[3] * B[3] + A[4] * B[4] + A[5] * B[5] + A[6] * B[6] < 0 ? -1 : 1;
      out.push(A[0] + (B[0] - A[0]) * w, A[1] + (B[1] - A[1]) * w, A[2] + (B[2] - A[2]) * w);
      for (let c = 3; c < 7; c++) out.push(Math.round((A[c] + (s * B[c] - A[c]) * w) * 1000) / 1000);
    }
    return out;
  }
  function medalFor(L, steps) {
    if (!steps) return null;
    if (steps <= L.medals.author) return 'author';
    if (steps <= L.medals.gold) return 'gold';
    if (steps <= L.medals.silver) return 'silver';
    if (steps <= L.medals.bronze) return 'bronze';
    return null;
  }
  const MEDAL_NAMES = { author: 'Champion', gold: 'Gold', silver: 'Silver', bronze: 'Bronze' };
  const lvData = (i) => profile().levels[LEVELS[i].id];
  const unlocked = (i) => i === 0 || !!(lvData(i - 1) && lvData(i - 1).best);
  const beatTarget = (i) => !!(lvData(i) && lvData(i).best && lvData(i).best <= LEVELS[i].medals.silver);

  // ---------- renderer ----------
  const canvas = $('gl');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    $('loadmsg').textContent = 'This computer could not start 3D graphics (WebGL). Try another browser like Chrome or Edge.';
    return;
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const camera = new THREE.PerspectiveCamera(70, 1, 0.5, 3000);
  function applyQuality() {
    const dpr = window.devicePixelRatio || 1;
    renderer.setPixelRatio(DB.settings.qual ? Math.min(dpr, 2) : Math.min(dpr, 1) * 0.7);
    $('bQual').textContent = 'Graphics: ' + (DB.settings.qual ? 'high' : 'fast');
  }
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  // ---------- audio ----------
  const Sound = {
    ctx: null, eng: null,
    init() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      try {
        const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
        const ctx = this.ctx = new C();
        const g = ctx.createGain(); g.gain.value = 0; g.connect(ctx.destination);
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; f.connect(g);
        const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.connect(f); o1.start();
        const o2 = ctx.createOscillator(); o2.type = 'square'; o2.detune.value = -1200; const g2 = ctx.createGain(); g2.gain.value = 0.5; o2.connect(g2); g2.connect(f); o2.start();
        this.eng = { g, f, o1, o2 };
      } catch (e) { this.ctx = null; }
    },
    engine(speed, on, throttle) {
      if (!this.eng) return;
      const t = this.ctx.currentTime;
      const fq = 50 + speed * 3.4 + (throttle ? 12 : 0);
      this.eng.o1.frequency.setTargetAtTime(fq, t, 0.05);
      this.eng.o2.frequency.setTargetAtTime(fq, t, 0.05);
      this.eng.f.frequency.setTargetAtTime(500 + speed * 25, t, 0.05);
      this.eng.g.gain.setTargetAtTime(on && !DB.settings.mute ? 0.045 : 0, t, 0.08);
    },
    beep(freq, dur, type, vol, slide) {
      if (!this.ctx || DB.settings.mute) return;
      const ctx = this.ctx, t = ctx.currentTime;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'square'; o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
      g.gain.setValueAtTime(vol || 0.08, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02);
    },
    chord(notes) { notes.forEach((n, i) => setTimeout(() => this.beep(n, 0.25, 'triangle', 0.09), i * 110)); }
  };

  // ---------- input ----------
  const keys = {};
  const touch = { up: false, down: false, left: false, right: false };
  const typing = () => { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA'); };
  window.addEventListener('keydown', (e) => {
    if (typing()) return;
    keys[e.code] = true;
    if (mode === 'race' || mode === 'watch') {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (mode === 'watch' && e.code === 'Escape') { const i = race.li; toMenu(); openPre(i); return; }
      if (e.code === 'Escape' || e.code === 'KeyP' || e.code === 'Space') { pauseGame(); e.preventDefault(); return; }
      if (mode === 'race') {
        if ((e.code === 'Enter' || e.code === 'KeyR') && !e.repeat) { e.preventDefault(); respawnCar(); }
        if ((e.code === 'KeyT' || e.code === 'Backspace') && !e.repeat) { e.preventDefault(); startRace(race.li, race.vs, true); }
      }
      if (e.code === 'KeyC' && !e.repeat) cycleCam();
    } else if (e.code === 'Escape') { backFromScreen(); }
    Sound.init();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; if (mode === 'race' && race && !race.paused && !race.done) pauseGame(); });
  function readInput() {
    if (window.__zlBot && race) return SIM.botInput(race.tr, race.car, { k: window.__zlBot });
    return {
      up: keys.ArrowUp || keys.KeyW || touch.up,
      down: keys.ArrowDown || keys.KeyS || touch.down,
      left: keys.ArrowLeft || keys.KeyA || touch.left,
      right: keys.ArrowRight || keys.KeyD || touch.right,
      hb: keys.ShiftLeft || keys.ShiftRight
    };
  }
  const isTouch = ('ontouchstart' in window) || (window.matchMedia && matchMedia('(pointer: coarse)').matches);
  [['tL', 'left'], ['tR', 'right'], ['tG', 'up'], ['tB', 'down']].forEach(([id, k]) => {
    const el = $(id);
    const on = (e) => { e.preventDefault(); touch[k] = true; el.classList.add('on'); Sound.init(); };
    const off = (e) => { e.preventDefault(); touch[k] = false; el.classList.remove('on'); };
    el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off);
    el.addEventListener('pointercancel', off); el.addEventListener('pointerleave', off);
  });
  $('tRe').addEventListener('pointerdown', (e) => { e.preventDefault(); respawnCar(); });

  // ---------- screens ----------
  const SCREENS = ['title', 'levels', 'pre', 'finish', 'pause', 'garage', 'login', 'savecode', 'settings'];
  let current = 'title';
  function show(name) {
    current = name;
    for (const s of SCREENS) $(s).classList.toggle('on', s === name);
    $('hud').classList.toggle('on', name === null);
    $('touch').classList.toggle('on', name === null && isTouch && mode === 'race');
  }
  function backFromScreen() {
    const back = { levels: 'title', pre: 'levels', garage: 'title', login: 'title', savecode: 'title', settings: 'title', finish: 'levels' };
    if (current === 'pause') return resumeGame();
    if (current === 'garage') return closeGarage();
    if (back[current]) { if (current === 'finish') toMenu('levels'); else show(back[current]); }
  }

  function renderWho() {
    const p = profile();
    let s = loggedIn() ? 'Racing as <b>' + esc(p.name) + '</b>' : (SHOW_SYNC ? 'Playing as <b>Guest</b>. Log in to keep your progress.' : 'Progress saves in this browser. On a new computer, use a <b>save code</b>.');
    if (loggedIn() && Cloud.on()) s += ' · <span class="sync ' + (Cloud.status === 'ok' ? 'ok' : Cloud.status === 'offline' ? 'off' : '') + '">' + (Cloud.status === 'offline' ? 'offline' : 'sync on') + '</span>';
    if (!storageOK) s += '<br><span class="tiny">This browser is not saving progress. Use a save code.</span>';
    $('whoLine').innerHTML = s;
    $('bLogin').textContent = loggedIn() ? 'Switch racer' : 'Log in';
  }

  // ---------- level select ----------
  const THEME_BG = {
    meadow: 'linear-gradient(135deg,#9be15d,#5fbf4a)', canyon: 'linear-gradient(135deg,#ffb36b,#e0603a)',
    frost: 'linear-gradient(135deg,#ffffff,#a9d4ff)', city: 'linear-gradient(135deg,#ff3ec8,#3a2bd6)',
    sky: 'linear-gradient(135deg,#bfe9ff,#5fb2ff)'
  };
  function medalDots(L, steps) {
    const got = medalFor(L, steps);
    const order = ['bronze', 'silver', 'gold', 'author'];
    const gi = got ? order.indexOf(got) : -1;
    return order.map((m, i) => '<span class="m ' + m + (i <= gi ? '' : ' off') + '" title="' + MEDAL_NAMES[m] + '"></span>').join('');
  }
  function renderLevels() {
    $('lvGrid').innerHTML = LEVELS.map((L, i) => {
      const d = lvData(i);
      const lock = !unlocked(i);
      const city = L.def.theme === 'city';
      return '<button class="lv" data-i="' + i + '" style="background:' + THEME_BG[L.def.theme] + ';' + (city ? 'color:#fff' : '') + '">' +
        '<span class="n">' + (i + 1) + '</span><h3 style="' + (city ? 'color:#fff' : '') + '">' + esc(L.def.name) + '</h3>' +
        '<small>' + esc(L.def.blurb) + '</small>' +
        '<small><b>Best ' + fmt(d && d.best) + '</b> · Target ' + fmt(L.medals.silver) + '</small>' +
        '<div class="medals">' + medalDots(L, d && d.best) + '</div>' +
        (lock ? '<div class="lock">Finish ' + esc(LEVELS[i - 1].def.name) + ' to unlock</div>' : '') + '</button>';
    }).join('');
    $('lvGrid').querySelectorAll('.lv').forEach((b) => b.addEventListener('click', () => {
      const i = +b.dataset.i; if (!unlocked(i)) { toast('Finish the track before it first!'); return; }
      openPre(i);
    }));
  }

  // ---------- pre-race / records ----------
  let preIdx = 0, preVs = 'self';
  const recCache = {};
  function records(i) {
    const L = LEVELS[i], p = profile(), d = lvData(i);
    const list = L.bots.map((b) => ({ name: b.name, steps: b.steps, ghost: b.ghost, car: b.car, cpu: true, key: 'bot:' + b.name }));
    const cloud = recCache[L.id] || LS.get('zoomline.rec.' + L.id, []);
    for (const r of cloud) {
      if (loggedIn() && r.name === keyOf(p.name)) continue;
      list.push({ name: r.display || r.name, steps: Math.round(r.time_ms), car: r.car, cloudId: r.id, key: 'cloud:' + r.id });
    }
    if (d && d.best) list.push({ name: loggedIn() ? p.name + ' (you)' : 'You', steps: d.best, ghost: d.ghost, car: d.car || p.car, me: true, key: 'me' });
    list.sort((a, b) => a.steps - b.steps);
    return list;
  }
  async function refreshCloudRecords(i) {
    if (!Cloud.on()) return;
    const L = LEVELS[i];
    try {
      const r = await Cloud.top(L.id);
      if (Array.isArray(r)) { recCache[L.id] = r; LS.set('zoomline.rec.' + L.id, r); if (current === 'pre' && preIdx === i) renderPre(); }
    } catch (e) { /* offline: use cache */ }
  }
  function openPre(i) {
    preIdx = i; const d = lvData(i);
    preVs = d && d.ghost ? 'self' : 'none';
    renderPre(); show('pre'); setMenuLevel(i);
    refreshCloudRecords(i);
  }
  function renderPre() {
    const i = preIdx, L = LEVELS[i], d = lvData(i);
    $('preName').textContent = (i + 1) + '. ' + L.def.name;
    $('preBlurb').textContent = L.def.blurb;
    const best = d && d.best;
    $('preMedals').innerHTML = ['author', 'gold', 'silver', 'bronze'].map((m) =>
      '<span class="medal-big" style="font-size:15px"><span class="m ' + m + (best && best <= L.medals[m] ? '' : ' off') + '"></span>' +
      MEDAL_NAMES[m] + (m === 'silver' ? ' (target)' : '') + ' ' + fmt(L.medals[m]) + '</span>').join('') +
      '<span class="medal-big" style="font-size:15px">Your best ' + fmt(best) + '</span>';
    const open = beatTarget(i);
    $('recNote').innerHTML = open
      ? 'You beat the target. All records are open: watch any run to see the line it takes, or race against its ghost.'
      : 'Beat the target time <b>' + fmt(L.medals.silver) + '</b> to unlock the faster records and watch their racing lines.';
    const list = records(i);
    const mine = best || Infinity;
    $('recBody').innerHTML = list.map((r, k) => {
      const visible = open || r.me || r.steps >= mine;
      if (!visible) return '<tr class="locked"><td>' + (k + 1) + '</td><td>Locked record</td><td class="t">?:??.??</td><td></td></tr>';
      const canGhost = r.ghost || r.cloudId;
      const sel = preVs === r.key;
      return '<tr class="' + (r.me ? 'me' : '') + '"><td>' + (k + 1) + '</td><td>' + esc(r.name) + (r.cpu ? ' <span class="tiny">CPU</span>' : '') + '</td><td class="t">' + fmt(r.steps) + '</td><td style="text-align:right;white-space:nowrap">' +
        (canGhost ? '<button class="chip" data-w="' + esc(r.key) + '">Watch</button> <button class="chip ' + (sel || (r.me && preVs === 'self') ? 'sel' : '') + '" data-v="' + esc(r.key) + '">Race ghost</button>' : '') + '</td></tr>';
    }).join('');
    $('recBody').querySelectorAll('[data-w]').forEach((b) => b.addEventListener('click', () => watchRecord(b.dataset.w)));
    $('recBody').querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.v; const now = (k === 'me' ? 'self' : k);
      preVs = preVs === now ? 'none' : now; renderPre();
    }));
    const vsName = preVs === 'none' ? 'no ghost' : preVs === 'self' ? 'your best ghost' : (list.find((r) => r.key === preVs) || {}).name;
    $('vsLine').textContent = 'Ghost: ' + (vsName || 'no ghost') + '. Tap Race ghost on a record to change.';
  }
  async function resolveGhost(i, key) {
    const list = records(i);
    const r = list.find((x) => x.key === key);
    if (!r) return null;
    if (r.ghost) return { ghost: r.ghost, car: r.car, name: r.name };
    if (r.cloudId) {
      const ck = 'zoomline.g.' + r.cloudId;
      let g = LS.get(ck, null);
      if (!g) {
        try { g = await Cloud.ghost(r.cloudId); if (g) LS.set(ck, g); } catch (e) { toast('Need internet to load that ghost'); return null; }
      }
      if (g && g.length) return { ghost: g, car: r.car, name: r.name };
    }
    return null;
  }
  async function watchRecord(key) {
    const g = await resolveGhost(preIdx, key);
    if (!g) { toast('No replay for that run'); return; }
    startWatch(preIdx, g);
  }

  // ---------- race ----------
  let mode = 'menu';
  let race = null;
  const sceneCache = {};
  function levelScene(i) {
    if (!sceneCache[i]) sceneCache[i] = RENDER.buildLevel(LEVELS[i].tr);
    return sceneCache[i];
  }
  function clearRaceObjects() {
    if (!race) return;
    for (const o of race.objs) race.scene.remove(o);
    for (const g of race.scene.userData.gates) resetGate(g);
  }
  function resetGate(g) { g.userData.posts.color.set(g.parent ? g.parent.userData.theme.accent : 0xffffff); if (g.userData.band) g.userData.band.visible = true; }
  async function startRace(i, vs, quick) {
    Sound.init();
    clearRaceObjects();
    const L = LEVELS[i];
    const scene = levelScene(i);
    const p = profile();
    let ghost = null;
    if (vs === 'self') { const d = lvData(i); if (d && d.ghost) ghost = { ghost: d.ghost, car: d.car || p.car, name: 'Your best' }; }
    else if (vs && vs !== 'none') ghost = await resolveGhost(i, vs);
    const car = SIM.newCar(L.tr);
    const mesh = RENDER.makeCar(p.car);
    scene.add(mesh); scene.add(mesh.userData.shadow);
    const objs = [mesh, mesh.userData.shadow];
    let gmesh = null;
    if (ghost) { gmesh = RENDER.makeCar(ghost.car, true); scene.add(gmesh); objs.push(gmesh); }
    race = {
      li: i, L, tr: L.tr, scene, car, mesh, gmesh, ghost, vs, objs, rec: [], count: 0, waiting: true,
      prev: { x: car.x, y: car.y, z: car.z, h: car.h, q: Object.assign({}, car.q) }, paused: false, done: false, camH: car.h, banner: 0
    };
    mode = 'race';
    $('hName').textContent = L.def.name; $('pauseBtn').textContent = 'Pause';
    $('count').textContent = ''; $('banner').textContent = isTouch ? 'Tap ▲ to go' : 'Press ↑ or W to go'; $('split').style.opacity = 0;
    renderHudRight();
    placeCamera(true);
    show(null);
    acc = 0;
  }
  function startWatch(i, g) {
    clearRaceObjects();
    const L = LEVELS[i];
    const scene = levelScene(i);
    const gm = RENDER.makeCar(g.car, false);
    scene.add(gm); scene.add(gm.userData.shadow);
    const car = SIM.newCar(L.tr);
    race = { li: i, L, tr: L.tr, scene, car, mesh: gm, gmesh: null, ghost: g, vs: null, objs: [gm, gm.userData.shadow], rec: [], count: 0, prev: { x: car.x, y: car.y, z: car.z, h: car.h, q: Object.assign({}, car.q) }, paused: false, done: false, camH: car.h, watch: true, wsteps: 0 };
    mode = 'watch';
    $('hName').textContent = 'Watching ' + g.name;
    $('hR').innerHTML = '<div>Esc to stop watching</div>'; $('pauseBtn').textContent = 'Stop';
    $('count').textContent = ''; $('split').style.opacity = 0;
    $('banner').textContent = 'Replay: ' + g.name;
    placeCamera(true);
    show(null);
  }
  function renderHudRight() {
    if (!race) return;
    const L = race.L, d = lvData(race.li);
    const rows = ['author', 'gold', 'silver', 'bronze'].map((m) => '<div><span class="m ' + m + '" style="width:12px;height:12px;vertical-align:-1px"></span> ' + fmt(L.medals[m]) + '</div>');
    rows.push('<div style="margin-top:4px">Best ' + fmt(d && d.best) + '</div>');
    if (race.ghost) rows.push('<div class="tiny">Ghost: ' + esc(race.ghost.name) + '</div>');
    $('hR').innerHTML = rows.join('');
  }
  function respawnCar() {
    if (mode !== 'race' || !race || race.done || race.waiting) return;
    SIM.respawn(race.tr, race.car);
    Object.assign(race.prev, { x: race.car.x, y: race.car.y, z: race.car.z, h: race.car.h, q: Object.assign({}, race.car.q) });
    race.camH = race.car.h;
    placeCamera(true);
  }
  function pauseGame() {
    if (!race || race.done) return;
    race.paused = true; Sound.engine(0, false); show('pause');
  }
  function resumeGame() { if (!race) return; race.paused = false; show(null); acc = 0; }

  function tick() {
    const r = race;
    if (r.watch) {
      r.wsteps++;
      const o = SIM.ghostAt(r.ghost.ghost, r.wsteps, {});
      Object.assign(r.prev, { x: r.car.x, y: r.car.y, z: r.car.z, h: r.car.h, q: Object.assign({}, r.car.q) });
      r.car.x = o.x; r.car.y = o.y; r.car.z = o.z; r.car.h = o.h; r.car.q = o.q; r.car.steps = r.wsteps; r.car.grounded = true;
      const sp = Math.hypot(r.car.x - r.prev.x, r.car.z - r.prev.z) * 60;
      r.car.vx = Math.sin(r.car.h) * sp; r.car.vz = Math.cos(r.car.h) * sp;
      if (o.done && !r.done) { r.done = true; setTimeout(() => { if (race === r) { mode = 'menu'; clearRaceObjects(); race = null; openPre(r.li); } }, 1500); }
      return;
    }
    if (r.count > 0) {
      r.count--;
      const sec = Math.ceil(r.count / 60);
      const txt = r.count === 0 ? 'GO!' : (r.count > 120 ? '3' : r.count > 60 ? '2' : r.count > 30 || r.quickStart === false ? '1' : 'Ready');
      if ($('count').textContent !== txt) {
        $('count').textContent = txt;
        Sound.beep(r.count === 0 ? 880 : 440, r.count === 0 ? 0.4 : 0.15, 'square', 0.07);
      }
      if (r.count === 0) setTimeout(() => { if ($('count').textContent === 'GO!') $('count').textContent = ''; }, 600);
      void sec;
      return;
    }
    if (r.done) return;
    const c = r.car;
    if (r.waiting) {
      const i0 = readInput();
      if (!(i0.up || i0.down || i0.left || i0.right)) return;
      r.waiting = false; $('banner').textContent = ''; Sound.beep(880, 0.25, 'square', 0.06);
    }
    Object.assign(r.prev, { x: c.x, y: c.y, z: c.z, h: c.h, q: Object.assign({}, c.q) });
    if (c.steps % 2 === 0) SIM.ghostPush(r.rec, c);
    const inp = readInput();
    r.lastInp = inp;
    SIM.step(r.tr, c, inp);
    if (c.fallen) {
      c.fallen = false; r.banner = 90; $('banner').textContent = 'Back to checkpoint';
      Object.assign(r.prev, { x: c.x, y: c.y, z: c.z, h: c.h, q: Object.assign({}, c.q) }); r.camH = c.h; placeCamera(true);
    }
    if (c.cpEvent) {
      const n = c.cpEvent; c.cpEvent = 0;
      const gate = r.scene.userData.gates[n - 1];
      if (gate) { gate.userData.posts.color.set(0x3fd46a); if (gate.userData.band) gate.userData.band.visible = false; }
      Sound.chord([660, 990]);
      const d = lvData(r.li);
      const ref = r.ghost && r.ghost.name === 'Your best' && d && d.cps ? d.cps : (d && d.cps);
      const sp = $('split');
      if (ref && ref[n - 1]) {
        const diff = c.steps - ref[n - 1];
        sp.textContent = fmtDiff(diff); sp.style.color = diff <= 0 ? '#31e8ff' : '#ff5a5a';
        $('hDiff').textContent = (diff <= 0 ? '-' : '+') + fmt3(Math.abs(diff)); $('hDiff').style.color = diff <= 0 ? '#6fe3ff' : '#ff7a7a';
      } else { sp.textContent = 'Checkpoint ' + n; sp.style.color = '#fff'; }
      sp.style.opacity = 1; clearTimeout(sp._t); sp._t = setTimeout(() => { sp.style.opacity = 0; }, 1800);
    }
    if (r.banner > 0 && --r.banner === 0) $('banner').textContent = '';
    if (c.finished) { SIM.ghostPush(r.rec, c); finishRace(); }
  }

  function finishRace() {
    const r = race; r.done = true;
    Sound.engine(0, false);
    Sound.chord([523, 659, 784, 1047]);
    const L = r.L, p = profile();
    const steps = r.car.steps;
    const prevLv = p.levels[L.id];
    const prevBest = prevLv && prevLv.best;
    const wasUnlockedNext = r.li + 1 < LEVELS.length ? unlocked(r.li + 1) : true;
    const hadTarget = beatTarget(r.li);
    const isBest = !prevBest || steps < prevBest;
    if (isBest) {
      p.levels[L.id] = { best: steps, ghost: r.rec, cps: r.car.cpTimes.slice(), car: Object.assign({}, p.car), unsent: true, at: Date.now() };
      p.dirty = true;
    } else if (prevLv && !prevLv.ghost) {
      // restored from a save code without a ghost: keep a ghost of this run
      prevLv.ghost = r.rec; prevLv.ghostSteps = steps;
    }
    persist();
    if (isBest && loggedIn() && Cloud.on()) syncNow(true);
    const medal = medalFor(L, steps);
    $('finTitle').textContent = isBest ? (prevBest ? 'New best!' : 'Finished!') : 'Finished!';
    $('finTime').textContent = fmt(steps);
    $('finMedal').innerHTML = medal ? '<span class="m ' + medal + '"></span>' + MEDAL_NAMES[medal] + ' medal' : 'No medal yet. Bronze is ' + fmt(L.medals.bronze);
    const msgs = [];
    if (prevBest) msgs.push(isBest ? 'You beat your old time by ' + (Math.abs(steps - prevBest) / 60).toFixed(2) + ' s.' : fmtDiff(steps - prevBest) + ' s slower than your best (' + fmt(prevBest) + ').');
    if (!wasUnlockedNext && r.li + 1 < LEVELS.length) msgs.push('<b>' + esc(LEVELS[r.li + 1].def.name) + ' is unlocked!</b>');
    if (!hadTarget && beatTarget(r.li)) msgs.push('<b>Target beaten!</b> The faster records are unlocked. Open Records to watch their lines.');
    else if (!beatTarget(r.li)) msgs.push('Target time is ' + fmt(L.medals.silver) + '. Beat it to unlock the faster records.');
    if (r.li === LEVELS.length - 1 && !prevBest) msgs.push('<b>You finished every track!</b>');
    if (!loggedIn() && SHOW_SYNC) msgs.push('<span class="tiny">Playing as Guest. Log in so this time is saved to your racer.</span>');
    $('finMsg').innerHTML = msgs.join('<br>');
    $('bNext').style.display = r.li + 1 < LEVELS.length && unlocked(r.li + 1) ? '' : 'none';
    setTimeout(() => { if (race === r) show('finish'); }, 900);
  }

  // ---------- camera & visuals ----------
  const CAMS = [{ d: 5.4, h: 2.0, l: 1.0, name: 'chase' }, { d: 11, h: 4.5, l: 1.4, name: 'far' }, { d: -0.6, h: 1.25, l: 1.2, name: 'bumper' }];
  function cycleCam() { DB.settings.cam = (DB.settings.cam + 1) % CAMS.length; persist(); $('bCam').textContent = 'Camera: ' + CAMS[DB.settings.cam].name; }
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), camOff = new THREE.Vector3();
  let viz = { x: 0, y: 0, z: 0, h: 0 };
  function lerpAngle(a, b, t) { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * t; }
  function placeCamera(snap, dt) {
    const r = race; if (!r) return;
    const C = CAMS[DB.settings.cam];
    const c = r.car;
    const sp = Math.hypot(c.vx, c.vz);
    // camera follows travel direction when moving
    let target = c.h;
    if (sp > 4) { const vh = Math.atan2(c.vx, c.vz); target = lerpAngle(c.h, vh, Math.min(1, (sp - 4) / 10) * 0.85); }
    r.camH = snap ? c.h : lerpAngle(r.camH, target, 1 - Math.exp(-(dt || 0.016) * 6));
    const hx = Math.sin(r.camH), hz = Math.cos(r.camH);
    const want = new THREE.Vector3(viz.x - hx * C.d, viz.y + C.h, viz.z - hz * C.d);
    if (C.d < 0) { want.set(viz.x + Math.sin(viz.h) * 0.6, viz.y + C.h, viz.z + Math.cos(viz.h) * 0.6); r.camH = viz.h; }
    // smooth the camera's offset from the car (not its world position) so it never falls behind at speed
    want.x -= viz.x; want.y -= viz.y; want.z -= viz.z;
    if (snap || C.d < 0) camOff.copy(want); else camOff.lerp(want, 1 - Math.exp(-(dt || 0.016) * 10));
    camPos.set(viz.x + camOff.x, viz.y + camOff.y, viz.z + camOff.z);
    // keep camera above the road surface
    const ty = SIM.terrainHeight(r.tr, camPos.x, camPos.z);
    if (ty > -1e8 && camPos.y < ty + 1.5) camPos.y = ty + 1.5;
    camera.position.copy(camPos);
    const lookAhead = C.d < 0 ? 20 : 5;
    camLook.set(viz.x + Math.sin(r.camH) * lookAhead, viz.y + C.l, viz.z + Math.cos(r.camH) * lookAhead);
    camera.lookAt(camLook);
    const fov = 70 + Math.min(16, sp * 0.12);
    if (Math.abs(camera.fov - fov) > 0.1) { camera.fov += (fov - camera.fov) * 0.1; camera.updateProjectionMatrix(); }
  }
  const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
  // q: body rotation from the physics (or a ghost); susp: how far each wheel is pushed up
  function poseCar(mesh, x, y, z, h, q, steer, speed, dt, susp) {
    mesh.position.set(x, y, z);
    if (q) mesh.quaternion.set(q.x, q.y, q.z, q.w);
    else { mesh.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), h); }
    const w = mesh.userData.wheels;
    if (w) {
      for (let k = 0; k < w.length; k++) {
        const wh = w[k];
        if (wh.userData.baseY === undefined) wh.userData.baseY = wh.position.y;
        wh.position.y = wh.userData.baseY + (susp ? Math.max(-0.12, Math.min(0.3, susp[k] || 0)) : 0);
        wh.rotation.order = 'YXZ';
        wh.rotation.x += speed * dt / 0.46;
        if (k < 2) wh.rotation.y = -(steer || 0) * 0.4;
      }
    }
    const sh = mesh.userData.shadow;
    if (sh && race) {
      const near = race.tr && SIM.roadInfo ? roadY(x, z, y) : null;
      sh.visible = near !== null && y - near < 25;
      if (near !== null) { sh.position.set(x, near + 0.06, z); sh.rotation.z = -h; }
    }
  }
  // height of the road under a point, or null when off the road (for the shadow)
  function roadY(x, z, y) {
    const tr = race.tr, c = race.car;
    const i = c && Math.abs(c.x - x) < 30 && Math.abs(c.z - z) < 30 ? c.idx : SIM.nearestGlobal(tr, x, y, z);
    const ri = SIM.roadInfo(tr, x, z, i);
    if (Math.abs(ri.lat) > tr.hw + 1.2 || tr.fl[i] & SIM.F_GAP || ri.ry > y + 1) return null;
    return ri.ry;
  }
  function updateVisuals(alpha, dt) {
    const r = race; const c = r.car, p = r.prev;
    viz.x = p.x + (c.x - p.x) * alpha; viz.y = p.y + (c.y - p.y) * alpha; viz.z = p.z + (c.z - p.z) * alpha;
    viz.h = lerpAngle(p.h, c.h, alpha);
    if (p.q && c.q) {
      _q.set(p.q.x, p.q.y, p.q.z, p.q.w); _q2.set(c.q.x, c.q.y, c.q.z, c.q.w); _q.slerp(_q2, alpha);
      viz.q = { x: _q.x, y: _q.y, z: _q.z, w: _q.w };
    } else viz.q = c.q;
    const sp = Math.hypot(c.vx, c.vz);
    poseCar(r.mesh, viz.x, viz.y, viz.z, viz.h, viz.q, c.steerVis, sp, dt, r.watch ? null : c.wheels);
    if (!r.watch && c.grounded && (c.drift || 0) > 0.25) addSkid(r, viz, sp);
    if (r.gmesh && r.ghost) {
      const o = SIM.ghostAt(r.ghost.ghost, r.waiting ? 0 : c.steps + alpha, {});
      poseCar(r.gmesh, o.x, o.y, o.z, o.h, o.q, 0, o.done ? 0 : sp, dt);
    }
    placeCamera(false, dt);
    // HUD
    const steps = r.watch ? r.wsteps : c.steps;
    $('hT').textContent = fmt3(steps);
    $('hCp').textContent = (r.watch ? '-' : c.cp) + '/' + r.tr.cps.length;
    $('hSp').textContent = Math.round(sp * 3.6);
    if (!r.watch) $('hName').textContent = r.L.def.name + ' · CP ' + c.cp + '/' + r.tr.cps.length;
    if (!r.watch) Sound.engine(sp, !r.paused && !r.done, r.lastInp && r.lastInp.up);
  }

  // ---------- skid marks ----------
  const skidGeo = new THREE.PlaneGeometry(0.35, 1.2);
  const skidMat = new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.45, depthWrite: false });
  function addSkid(r, v, sp) {
    if (!r.skids) { r.skids = []; r.skidI = 0; }
    for (const side of [-0.95, 0.95]) {
      let m = r.skids[r.skidI];
      if (!m) { m = new THREE.Mesh(skidGeo, skidMat); m.rotation.order = 'YXZ'; r.skids.push(m); r.scene.add(m); r.objs.push(m); }
      const bx = v.x - Math.sin(v.h) * 1.4 - Math.cos(v.h) * side, bz = v.z - Math.cos(v.h) * 1.4 + Math.sin(v.h) * side;
      m.position.set(bx, v.y + 0.1, bz); m.rotation.set(-Math.PI / 2, 0, 0); m.rotation.y = Math.atan2(r.car.vx, r.car.vz);
      m.visible = true;
      r.skidI = (r.skidI + 1) % 400;
    }
    if (Math.random() < 0.15) Sound.beep(180 + Math.random() * 60, 0.08, 'sawtooth', 0.015);
  }

  // ---------- menu background (attract mode) ----------
  let menuIdx = 0, menuT = 0;
  function setMenuLevel(i) { menuIdx = i; menuT = 0; }
  const menuGhostMesh = {};
  function renderMenu(dt) {
    const L = LEVELS[menuIdx]; if (!L) return;
    const scene = levelScene(menuIdx);
    const bot = L.bots[0];
    if (!menuGhostMesh[menuIdx]) { menuGhostMesh[menuIdx] = RENDER.makeCar(bot.car); }
    const m = menuGhostMesh[menuIdx];
    if (m.parent !== scene) scene.add(m);
    menuT += dt * 60;
    const total = bot.ghost.length / SIM.GS * 2;
    if (menuT > total + 60) menuT = 0;
    const o = SIM.ghostAt(bot.ghost, menuT, {});
    poseCar(m, o.x, o.y, o.z, o.h, o.q, 0, 30, dt);
    const a = performance.now() / 5000;
    camera.position.set(o.x + Math.sin(a) * 22, o.y + 9, o.z + Math.cos(a) * 22);
    camera.lookAt(o.x, o.y + 1, o.z);
    if (camera.fov !== 60) { camera.fov = 60; camera.updateProjectionMatrix(); }
    renderer.render(scene, camera);
  }
  function hideMenuCars() { for (const k in menuGhostMesh) { const m = menuGhostMesh[k]; if (m.parent) m.parent.remove(m); } }

  // ---------- main loop ----------
  let last = performance.now(), acc = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if ((mode === 'race' || mode === 'watch') && race) {
      if (!race.paused) {
        acc += dt; let n = 0;
        while (acc >= SIM.DT && n < 8) { tick(); acc -= SIM.DT; n++; if (!race) return; }
        if (n === 8) acc = 0;
      }
      updateVisuals(race.paused ? 1 : acc / SIM.DT, race.paused ? 0 : dt);
      if (race.scene.userData.stars) race.scene.userData.stars.position.copy(camera.position);
      renderer.render(race.scene, camera);
    } else if (mode === 'garage') {
      renderGarage(dt);
      renderMenu(dt);
    } else {
      renderMenu(dt);
    }
  }
  function toMenu(screen) {
    if (race) { clearRaceObjects(); race = null; }
    mode = 'menu'; Sound.engine(0, false);
    if (screen === 'levels') renderLevels();
    show(screen || 'title');
  }

  // ---------- garage ----------
  let gR = null, gScene, gCam, gCar;
  function openGarage() {
    mode = 'garage'; show('garage');
    if (!gR) {
      try { gR = new THREE.WebGLRenderer({ canvas: $('gcv'), antialias: true, alpha: true }); } catch (e) { gR = null; }
      if (gR) {
        gR.outputColorSpace = THREE.SRGBColorSpace;
        gScene = new THREE.Scene();
        gScene.add(new THREE.HemisphereLight(0xffffff, 0x445, 1.3));
        const dl = new THREE.DirectionalLight(0xffffff, 1.4); dl.position.set(5, 10, 6); gScene.add(dl);
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.4, 0.3, 24), new THREE.MeshLambertMaterial({ color: 0x2a2a66 }));
        pad.position.y = -0.15; gScene.add(pad);
        gCam = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
      }
    }
    buildGarageUI(); refreshGarageCar();
  }
  function refreshGarageCar() {
    if (!gR) return;
    if (gCar) gScene.remove(gCar);
    gCar = RENDER.makeCar(profile().car); gScene.add(gCar);
  }
  function renderGarage(dt) {
    if (!gR) return;
    const cv = $('gcv'); const w = cv.clientWidth, h = cv.clientHeight;
    if (w && h && (cv.width !== Math.round(w * gR.getPixelRatio()) || cv.height !== Math.round(h * gR.getPixelRatio()))) { gR.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); gR.setSize(w, h, false); gCam.aspect = w / h; gCam.updateProjectionMatrix(); }
    if (gCar) gCar.rotation.y += dt * 0.7;
    gCam.position.set(7.5, 4.2, 7.5); gCam.lookAt(0, 0.9, 0);
    gR.render(gScene, gCam);
  }
  function buildGarageUI() {
    const car = profile().car;
    $('gBody').innerHTML = RENDER.BODIES.map((b) => '<button class="chip ' + (car.body === b.id ? 'sel' : '') + '" data-b="' + b.id + '">' + b.name + '</button>').join('');
    const sw = (list, field) => list.map((c) => '<button class="sw ' + (car[field] === c ? 'sel' : '') + '" style="background:' + c + '" data-f="' + field + '" data-c="' + c + '" aria-label="' + c + '"></button>').join('');
    $('gPaint').innerHTML = sw(RENDER.PAINTS, 'paint');
    $('gAccent').innerHTML = sw(RENDER.PAINTS, 'accent');
    $('gWheel').innerHTML = sw(RENDER.WHEELS, 'wheel');
    $('gFrame').innerHTML = sw(RENDER.FRAMES, 'frame');
    $('gPat').innerHTML = RENDER.PATTERNS.map((p) => '<button class="chip ' + ((car.pattern || 'solid') === p.id ? 'sel' : '') + '" data-pat="' + p.id + '">' + p.name + '</button>').join('');
    $('gPat').querySelectorAll('[data-pat]').forEach((b) => b.addEventListener('click', () => setCar({ pattern: b.dataset.pat })));
    $('gNum').value = car.number === undefined ? '' : car.number;
    $('gBody').querySelectorAll('[data-b]').forEach((b) => b.addEventListener('click', () => { setCar({ body: b.dataset.b }); }));
    document.querySelectorAll('#garage [data-f]').forEach((b) => b.addEventListener('click', () => { setCar({ [b.dataset.f]: b.dataset.c }); }));
  }
  function setCar(patch) {
    const p = profile(); p.car = Object.assign({}, p.car, patch); p.carTouched = true; p.dirty = true; persist();
    buildGarageUI(); refreshGarageCar();
  }
  $('gNum').addEventListener('input', () => { const v = $('gNum').value.replace(/[^0-9]/g, '').slice(0, 2); $('gNum').value = v; const p = profile(); p.car = Object.assign({}, p.car, { number: v }); p.dirty = true; persist(); refreshGarageCar(); });
  function closeGarage() { mode = 'menu'; show('title'); if (loggedIn()) syncNow(true); }

  // ---------- login ----------
  async function doLogin() {
    const name = $('lName').value.trim(), pin = $('lPin').value.trim();
    const msg = $('logMsg');
    if (name.length < 2) { msg.textContent = 'Pick a racer name with at least 2 letters.'; return; }
    if (!/^\d{4}$/.test(pin)) { msg.textContent = 'The PIN needs 4 numbers.'; return; }
    const k = keyOf(name);
    if (k === GUEST) { msg.textContent = 'Pick another name.'; return; }
    const pinHash = hash(k + ':' + pin);
    const local = DB.profiles[k];
    msg.textContent = 'Checking…';
    let remote = null, online = false;
    if (Cloud.on()) {
      try { remote = await Cloud.login(name, pinHash); online = true; } catch (e) {
        if (e.server) { msg.textContent = /pin/i.test(e.message) ? 'Wrong PIN for that racer name.' : 'Server says: ' + e.message; return; }
      }
    }
    if (!online && local && local.pin && local.pin !== pinHash) { msg.textContent = 'Wrong PIN for that racer name.'; return; }
    const p = local || newProfile(name);
    p.name = local ? p.name : name; p.pin = pinHash;
    const guest = DB.profiles[GUEST];
    const fresh = !local && !(remote && remote.levels && Object.keys(remote.levels).length);
    if (fresh && guest && Object.keys(guest.levels).length) { mergeLevels(p.levels, guest.levels); p.car = Object.assign({}, guest.car); }
    if (remote) { if (remote.levels) mergeLevels(p.levels, remote.levels); if (remote.car) p.car = remote.car; }
    DB.profiles[k] = p; DB.current = k; p.dirty = true; persist();
    msg.textContent = '';
    toast(online ? 'Welcome, ' + p.name + '! Progress synced.' : Cloud.on() ? 'Welcome, ' + p.name + '! Offline now, will sync later.' : 'Welcome, ' + p.name + '!');
    if (online) syncNow(true);
    renderWho(); show('title');
  }
  $('bLogGo').addEventListener('click', doLogin);
  $('lPin').addEventListener('keydown', (e) => { if (e.key === 'Enter') doLogin(); });
  $('bLogOut').addEventListener('click', () => { DB.current = null; persist(); renderWho(); show('title'); toast('Logged out'); });

  // ---------- save codes ----------
  function makeCode() {
    const p = profile();
    const l = {};
    for (const id in p.levels) if (p.levels[id].best) l[id] = p.levels[id].best;
    const obj = { v: 1, n: p.name, c: p.car, l };
    const json = JSON.stringify(obj);
    const b64 = btoa(unescape(encodeURIComponent(json))).replace(/=+$/, '');
    return 'ZL1-' + b64 + '-' + hash(json).slice(0, 6);
  }
  function loadCode(code) {
    const m = /^ZL1-([A-Za-z0-9+/]+)-([0-9a-f]{6})$/.exec(code.replace(/\s+/g, ''));
    if (!m) throw new Error('That does not look like a Zoomline save code.');
    const json = decodeURIComponent(escape(atob(m[1])));
    if (hash(json).slice(0, 6) !== m[2]) throw new Error('That code is damaged. Copy it again.');
    const o = JSON.parse(json);
    const p = profile();
    const lv = {};
    for (const id in o.l) lv[id] = { best: o.l[id], cps: null, ghost: null, unsent: true };
    mergeLevels(p.levels, lv);
    if (o.c) p.car = o.c;
    p.dirty = true; persist();
    return o;
  }
  $('bScCopy').addEventListener('click', async () => {
    const code = $('scOut').textContent;
    try { await navigator.clipboard.writeText(code); toast('Copied!'); } catch (e) {
      const sel = window.getSelection(); const rg = document.createRange(); rg.selectNodeContents($('scOut')); sel.removeAllRanges(); sel.addRange(rg);
      toast('Selected. Press Ctrl+C to copy.');
    }
  });
  $('bScLoad').addEventListener('click', () => {
    try { const o = loadCode($('scIn').value); $('scMsg').textContent = 'Loaded ' + Object.keys(o.l).length + ' track times for ' + o.n + '.'; $('scOut').textContent = makeCode(); syncNow(true); }
    catch (e) { $('scMsg').textContent = e.message; }
  });

  // ---------- settings ----------
  function renderSettings() {
    const c = LS.get('zoomline.cloud', null) || {};
    $('sUrl').value = c.url || CLOUD_DEFAULT.url; $('sKey').value = c.key || CLOUD_DEFAULT.key;
    $('bMute2').textContent = 'Sound: ' + (DB.settings.mute ? 'off' : 'on');
    $('bMute').textContent = $('bMute2').textContent;
    $('bCam').textContent = 'Camera: ' + CAMS[DB.settings.cam].name;
    updateSyncPill();
  }
  function toggleMute() { DB.settings.mute = !DB.settings.mute; persist(); renderSettings(); }
  $('bMute').addEventListener('click', toggleMute); $('bMute2').addEventListener('click', toggleMute);
  $('bCam').addEventListener('click', cycleCam);
  $('bQual').addEventListener('click', () => { DB.settings.qual = DB.settings.qual ? 0 : 1; persist(); applyQuality(); resize(); });
  $('bSetSave').addEventListener('click', async () => {
    const url = $('sUrl').value.trim(), key = $('sKey').value.trim();
    LS.set('zoomline.cloud', { url, key });
    if (!url || !key) { $('setMsg').textContent = 'Online sync turned off.'; Cloud.setStatus('off'); return; }
    $('setMsg').textContent = 'Testing…';
    try { await Cloud.top('meadow'); $('setMsg').textContent = 'Connected!'; syncNow(true); }
    catch (e) { $('setMsg').textContent = e.server ? 'Connected, but: ' + e.message + ' (did you run the setup SQL?)' : 'Could not reach it. Check the URL and your internet.'; }
  });

  // ---------- buttons ----------
  $('bPlay').addEventListener('click', () => { Sound.init(); renderLevels(); show('levels'); });
  $('bLvBack').addEventListener('click', () => show('title'));
  $('bPreBack').addEventListener('click', () => { renderLevels(); show('levels'); });
  $('bRace').addEventListener('click', () => { hideMenuCars(); startRace(preIdx, preVs, false); });
  $('bRetry').addEventListener('click', () => startRace(race ? race.li : preIdx, race ? race.vs : preVs, true));
  $('bNext').addEventListener('click', () => { const i = (race ? race.li : preIdx) + 1; toMenu(); openPre(i); });
  $('bFinRec').addEventListener('click', () => { const i = race ? race.li : preIdx; toMenu(); openPre(i); });
  $('bFinMenu').addEventListener('click', () => toMenu('levels'));
  $('bResume').addEventListener('click', resumeGame);
  $('bRestart').addEventListener('click', () => startRace(race.li, race.vs, true));
  $('bQuit').addEventListener('click', () => { const i = race ? race.li : 0; toMenu('levels'); setMenuLevel(i); });
  $('pauseBtn').addEventListener('click', () => { if (mode === 'watch') { const i = race.li; toMenu(); openPre(i); } else pauseGame(); });
  $('bGarage').addEventListener('click', openGarage);
  $('bGarBack').addEventListener('click', closeGarage);
  $('bLogin').addEventListener('click', () => { $('logMsg').textContent = ''; $('lName').value = loggedIn() ? profile().name : ''; $('lPin').value = ''; $('bLogOut').style.display = loggedIn() ? '' : 'none'; show('login'); setTimeout(() => $('lName').focus(), 50); });
  $('bLogBack').addEventListener('click', () => show('title'));
  $('bSave').addEventListener('click', () => { $('scOut').textContent = makeCode(); $('scMsg').textContent = ''; $('scIn').value = ''; show('savecode'); });
  $('bScBack').addEventListener('click', () => show('title'));
  $('bSettings').addEventListener('click', () => { renderSettings(); show('settings'); });
  $('bSetBack').addEventListener('click', () => show('title'));
  // Esc while watching exits
  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'race' && race && !race.done && race.count === 0) pauseGame(); });

  // ---------- boot ----------
  function boot() {
    if (!SHOW_SYNC) { $('bLogin').style.display = 'none'; $('syncBox').style.display = 'none'; }
    applyQuality(); resize();
    const defs = SIM.TRACKS;
    let i = 0;
    const msg = $('loadmsg');
    function next() {
      if (i >= defs.length) return done();
      msg.textContent = 'Building track ' + (i + 1) + ' of ' + defs.length + '…';
      setTimeout(() => {
        const def = defs[i];
        const tr = SIM.buildTrack(def);
        const baked = window.BOTDATA && BOTDATA.tracks[def.id];
        const bots = BOTS.map(([name, k, car]) => {
          const b = baked && baked.find((x) => x.k === k);
          if (b) return { name, k, car, steps: b.steps, ghost: decodeGhost(b, BOTDATA.every) };
          const r = SIM.runBot(tr, { k }); return { name, k, car, steps: r.steps, ghost: r.ghost };
        });
        const t = (k) => bots.find((b) => b.k === k).steps;
        const medals = { author: t(1.0), gold: Math.round(t(0.9) * 1.03), silver: Math.round(t(0.8) * 1.1), bronze: Math.round(t(0.72) * 1.3) };
        LEVELS.push({ id: def.id + '-v5', def, tr, bots, medals });
        i++; next();
      }, 16);
    }
    function done() {
      msg.textContent = 'Painting scenery…';
      setTimeout(() => {
        levelScene(0);
        $('loading').style.display = 'none';
        renderWho(); updateSyncPill(); show('title');
    $('ver').textContent = VERSION;
        requestAnimationFrame((t) => { last = t; frame(t); });
        if (!storageOK) toast('This browser is blocking saves. Use a save code to keep progress.', 5000);
        if (loggedIn()) syncNow(true);
      }, 16);
    }
    next();
  }
  boot();
})();
