// Sky Sprint - menus, HUD, input, race loop, ghosts, medals, garage.
(function (SS) {
  var R = SS.R, VERSION = '1.0';
  var $ = function (id) { return document.getElementById(id); };
  var G = SS.G = {};

  // ---------- storage ----------
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem('ss_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('ss_' + k, JSON.stringify(v)); } catch (e) { } }
  };
  G.store = store;
  var settings = store.get('settings', { ghost: true, sound: true, low: false, cam: 0 });
  var design = store.get('car', { style: 'dart', c1: '#ff3e5f', c2: '#ffffff', c3: '#ffd23f' });

  function fmt(t) {
    if (t == null || !isFinite(t)) return '--:--.---';
    var m = Math.floor(t / 60), s = t - m * 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s.toFixed(3);
  }
  G.fmt = fmt;
  function hashStr(s) { var h = 5381; for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }
  G.hashStr = hashStr;

  var MEDALS = ['author', 'gold', 'silver', 'bronze'];
  var MEDAL_NAME = { author: 'Author', gold: 'Gold', silver: 'Silver', bronze: 'Bronze' };
  function medalFor(t, m) {
    if (!m || t == null) return null;
    for (var i = 0; i < MEDALS.length; i++) if (m[MEDALS[i]] && t <= m[MEDALS[i]]) return MEDALS[i];
    return null;
  }
  function medalDots(t, m) {
    if (!m) return '';
    var got = medalFor(t, m), gi = got ? MEDALS.indexOf(got) : 9;
    return MEDALS.slice().reverse().map(function (k) {
      if (!m[k]) return '';
      return '<span class="m ' + k + (MEDALS.indexOf(k) >= gi ? '' : ' off') + '" title="' + MEDAL_NAME[k] + ' ' + fmt(m[k]) + '"></span>';
    }).join('');
  }

  // ---------- tracks ----------
  function builtinList() {
    return SS.BUILTIN.map(function (b) {
      var copy = Object.assign({}, b); copy.medals = (SS.MEDALS || {})[b.id]; return copy;
    });
  }
  function myTracks() { return store.get('tracks', []); }
  G.myTracks = myTracks;
  function customKey(def) { return 'c_' + hashStr(JSON.stringify(def.pieces)); }

  // ---------- screens ----------
  var screen = 'menu';
  function show(id) {
    screen = id;
    ['menu', 'tracks', 'garage', 'help', 'pause', 'finish', 'hud', 'editor'].forEach(function (s) {
      var el = $(s); if (el) el.classList.toggle('on', s === id || (s === 'hud' && (id === 'play' || id === 'pause' || id === 'finish')));
    });
    $('touch').classList.toggle('on', id === 'play' && G.touch);
  }
  G.show = show;

  // ---------- input ----------
  var keys = {}, touchKeys = {};
  var MAP = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
  window.addEventListener('keydown', function (e) {
    Audio.unlock();
    if (screen === 'editor') return SS.Editor && SS.Editor.key(e);
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
    var k = MAP[e.code];
    if (k) { keys[k] = true; e.preventDefault(); }
    if (screen === 'play' || screen === 'finish') {
      if (e.code === 'KeyR' || e.code === 'Enter') { e.preventDefault(); if (screen === 'play') toCheckpoint(); else restart(); }
      if (e.code === 'KeyT' || e.code === 'Backspace' || e.code === 'Delete') { e.preventDefault(); restart(); }
      if (e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); if (screen === 'play') pause(); else leaveRace(); }
      if (e.code === 'KeyC') { R.camMode = (R.camMode + 1) % 3; settings.cam = R.camMode; store.set('settings', settings); }
      if (e.code === 'KeyG') { settings.ghost = !settings.ghost; store.set('settings', settings); toast(settings.ghost ? 'Ghost on' : 'Ghost off'); }
      if (e.code === 'KeyM') { toggleSound(); }
    } else if (screen === 'pause') {
      if (e.code === 'Escape' || e.code === 'KeyP') resume();
      if (e.code === 'KeyT' || e.code === 'Backspace') restart();
    } else if (e.code === 'Escape' && screen !== 'menu') { show(screen === 'tracks' || screen === 'garage' || screen === 'help' ? 'menu' : screen); if (screen === 'menu') menuScene(); }
  });
  window.addEventListener('keyup', function (e) { var k = MAP[e.code]; if (k) keys[k] = false; });
  window.addEventListener('blur', function () { keys = {}; if (screen === 'play') pause(); });
  function input() {
    return { up: !!(keys.up || touchKeys.up), down: !!(keys.down || touchKeys.down), left: !!(keys.left || touchKeys.left), right: !!(keys.right || touchKeys.right) };
  }

  // ---------- sound (tiny synth, no files) ----------
  var Audio = G.Audio = {
    ctx: null, on: settings.sound,
    unlock: function () {
      if (this.ctx || !this.on) return;
      try {
        var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
        var c = this.ctx = new AC();
        this.master = c.createGain(); this.master.gain.value = 0.22; this.master.connect(c.destination);
        this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 900; this.lp.connect(this.master);
        this.eg = c.createGain(); this.eg.gain.value = 0; this.eg.connect(this.lp);
        this.o1 = c.createOscillator(); this.o1.type = 'sawtooth'; this.o1.connect(this.eg); this.o1.start();
        this.o2 = c.createOscillator(); this.o2.type = 'square'; var g2 = c.createGain(); g2.gain.value = 0.35; this.o2.connect(g2); g2.connect(this.eg); this.o2.start();
      } catch (e) { this.ctx = null; }
    },
    engine: function (speed, thr, active) {
      if (!this.ctx) return;
      var t = this.ctx.currentTime, kmh = speed * 3.6;
      var gear = Math.min(5, Math.floor(kmh / 55)), within = (kmh - gear * 55) / 55;
      var f = 55 + within * 70 + gear * 10;
      this.o1.frequency.setTargetAtTime(f, t, 0.05); this.o2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
      this.lp.frequency.setTargetAtTime(500 + (thr ? 900 : 300) + kmh * 3, t, 0.1);
      this.eg.gain.setTargetAtTime(active && this.on ? (thr ? 0.55 : 0.32) : 0, t, 0.08);
    },
    beep: function (freqs, dur, type) {
      if (!this.ctx || !this.on) return;
      var c = this.ctx, t = c.currentTime;
      freqs.forEach(function (f, i) {
        var o = c.createOscillator(), g = c.createGain();
        o.type = type || 'triangle'; o.frequency.value = f;
        g.gain.setValueAtTime(0, t + i * dur); g.gain.linearRampToValueAtTime(0.5, t + i * dur + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + (i + 1) * dur + 0.15);
        o.connect(g); g.connect(Audio.master); o.start(t + i * dur); o.stop(t + (i + 1) * dur + 0.2);
      });
    },
    thump: function (amt) {
      if (!this.ctx || !this.on || amt < 2) return;
      var c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
      g.gain.setValueAtTime(Math.min(0.8, amt / 20), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.25);
    }
  };
  function toggleSound() {
    settings.sound = Audio.on = !Audio.on; store.set('settings', settings);
    if (Audio.on) Audio.unlock();
    toast(Audio.on ? 'Sound on' : 'Sound off');
  }

  // ---------- race ----------
  var cur = null; // {def, track, race, key, best, medals, carObj, ghostObj, custom, fromEditor}
  G.playDef = function (def, opt) {
    opt = opt || {};
    var track = def.code ? SS.builtinTrack(def) : new SS.Track(def);
    if (!track.start) { alert('This track needs a Start piece.'); return; }
    if (!track.pieces.some(function (p) { return p.t === 'finish'; })) { alert('This track needs a Finish piece.'); return; }
    var key = def.code ? def.id : customKey(def);
    R.buildTrack(track);
    var carObj = R.makeCar(design, false);
    var ghostObj = R.makeCar({ style: design.style, c1: '#ffffff', c2: '#cfe8ff', c3: '#ffffff' }, true);
    R.world.add(carObj); R.world.add(ghostObj);
    var medals = def.medals || (def.author ? { author: def.author } : null);
    cur = { def: def, track: track, race: new SS.Race(track), key: key, best: store.get('best_' + key, null), medals: medals,
      carObj: carObj, ghostObj: ghostObj, custom: !def.code, fromEditor: !!opt.fromEditor };
    $('hudName').textContent = def.name || 'My track';
    restart();
  };
  function restart() {
    if (!cur) return;
    cur.race.restart();
    cur.fin = false;
    R.resetGates(); R.resetCam();
    R.camMode = settings.cam || 0;
    $('split').className = 'split'; $('bigmsg').className = 'bigmsg';
    show('play');
    updateMedalPanel();
    $('hudCp').textContent = cur.track.cpCount ? '0 / ' + cur.track.cpCount : '';
    acc = 0;
  }
  G.restart = restart;
  function toCheckpoint() { if (cur && cur.race.started) { cur.race.respawn(); R.resetCam(); } else restart(); }
  function pause() { if (screen !== 'play') return; show('pause'); $('pauseName').textContent = cur.def.name || 'My track'; $('pEditor').style.display = cur.fromEditor ? '' : 'none'; }
  function resume() { show('play'); acc = 0; last = performance.now(); }
  function leaveRace() {
    if (cur && cur.fromEditor) { cleanupRace(); SS.Editor.open(); return; }
    showTracks();
  }
  G.leaveRace = leaveRace;

  function updateMedalPanel() {
    var m = cur.medals, html = '';
    if (m) MEDALS.forEach(function (k) { if (m[k]) html += '<div><span class="m ' + k + '"></span>' + fmt(m[k]) + '</div>'; });
    html += '<div' + (m ? ' class="pb"' : '') + '>Best ' + fmt(cur.best && cur.best.t) + '</div>';
    $('medalPanel').innerHTML = html;
  }

  function onEvent(e) {
    var race = cur.race;
    if (e === 'cp') {
      var i = race.splits.length - 1, t = race.splits[i];
      var b = cur.best && cur.best.s && cur.best.s[i];
      showSplit(t, b);
      Audio.beep([880, 1320], 0.07);
      $('hudCp').textContent = race.cpN + ' / ' + cur.track.cpCount;
      var c = race.car, l = cur.track.cellPieces(c.p[0], c.p[2]);
      if (l) l.forEach(function (p) { if (p.t === 'cp') R.setGatePassed(p, true); });
    } else if (e === 'finish') finish();
    else if (e === 'respawn') { R.resetCam(); }
  }
  function showSplit(t, b) {
    var el = $('split');
    var d = b != null ? t - b : null;
    el.innerHTML = fmt(t) + (d != null ? '<b class="' + (d <= 0 ? 'good' : 'bad') + '">' + (d <= 0 ? '-' : '+') + Math.abs(d).toFixed(3) + '</b>' : '');
    el.className = 'split show'; void el.offsetWidth;
    clearTimeout(showSplit.t); showSplit.t = setTimeout(function () { el.className = 'split'; }, 2200);
  }
  function finish() {
    var race = cur.race, t = race.time();
    cur.fin = true;
    var prev = cur.best ? cur.best.t : null, isBest = prev == null || t < prev;
    var oldMedal = medalFor(prev, cur.medals), medal = medalFor(t, cur.medals);
    if (isBest) {
      cur.best = { t: t, s: race.splits.slice(), g: race.ghost.slice() };
      store.set('best_' + cur.key, cur.best);
    }
    if (cur.fromEditor && SS.Editor) SS.Editor.finished(t);
    Audio.beep(isBest ? [660, 880, 1100, 1320] : [660, 520], 0.1);
    showSplit(t, prev);
    setTimeout(function () {
      if (!cur || !cur.fin || screen !== 'play') return;
      $('finTime').textContent = fmt(t);
      $('finBest').innerHTML = isBest ? (prev != null ? 'New best! <b class="good">-' + (prev - t).toFixed(3) + '</b>' : 'New best!') : 'Best ' + fmt(prev) + ' <b class="bad">+' + (t - prev).toFixed(3) + '</b>';
      var mm = $('finMedal');
      if (medal) { mm.innerHTML = '<span class="m mbig ' + medal + '"></span> ' + MEDAL_NAME[medal] + ' medal' + (medal !== oldMedal && isBest ? ' - new!' : ''); }
      else if (cur.medals) { mm.innerHTML = 'Bronze is ' + fmt(cur.medals.bronze || cur.medals.author); }
      else mm.textContent = '';
      $('finMedals').innerHTML = cur.medals ? MEDALS.filter(function (k) { return cur.medals[k]; }).map(function (k) { return '<div><span class="m ' + k + '"></span>' + MEDAL_NAME[k] + ' ' + fmt(cur.medals[k]) + '</div>'; }).join('') : '';
      var idx = SS.BUILTIN.findIndex(function (b) { return b.id === cur.key; });
      $('finNext').style.display = (!cur.custom && idx >= 0 && idx < SS.BUILTIN.length - 1) ? '' : 'none';
      $('finEditor').style.display = cur.fromEditor ? '' : 'none';
      $('finMenu').style.display = cur.fromEditor ? 'none' : '';
      show('finish');
      updateMedalPanel();
    }, 1100);
  }
  G.next = function () {
    var idx = SS.BUILTIN.findIndex(function (b) { return b.id === cur.key; });
    var l = builtinList();
    if (idx >= 0 && idx < l.length - 1) G.playDef(l[idx + 1]);
  };
  G.restartBtn = restart;
  G.resume = resume;

  // ---------- toast ----------
  function toast(msg) {
    var el = $('toast'); el.textContent = msg; el.className = 'toast show';
    clearTimeout(toast.t); toast.t = setTimeout(function () { el.className = 'toast'; }, 1300);
  }
  G.toast = toast;

  // ---------- ghost playback ----------
  function ghostPose(g, t, obj) {
    var n = g.length / 7; if (n < 2) { obj.visible = false; return; }
    var f = t / SS.GHOST_DT, i = Math.floor(f);
    if (i >= n - 1) { i = n - 2; f = n - 1; }
    var a = f - i, o = i * 7, o2 = o + 7;
    var p = [g[o] + (g[o2] - g[o]) * a, g[o + 1] + (g[o2 + 1] - g[o + 1]) * a, g[o + 2] + (g[o2 + 2] - g[o + 2]) * a];
    var q = [0, 0, 0, 0], dotq = 0;
    for (var k = 0; k < 4; k++) dotq += g[o + 3 + k] * g[o2 + 3 + k];
    var sg = dotq < 0 ? -1 : 1;
    for (var k = 0; k < 4; k++) q[k] = g[o + 3 + k] + (sg * g[o2 + 3 + k] - g[o + 3 + k]) * a;
    var l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; q = q.map(function (x) { return x / l; });
    obj.visible = true;
    R.poseCar(obj, p, q, null);
    obj.userData.wheels.forEach(function (w) { w.holder.position.y = w.base - (SS.TUNE.rest + SS.TUNE.radius - 0.11) + SS.TUNE.radius; });
  }

  // ---------- main loop ----------
  var acc = 0, last = performance.now(), clock = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.1, (now - last) / 1000); last = now; clock += dt;
    if (screen === 'play' || screen === 'finish') {
      var race = cur.race;
      acc += dt;
      var inp = screen === 'play' ? (G.autopilot ? G.autopilot(race.car) : input()) : {};
      var steps = 0;
      while (acc >= SS.DT && steps < 30) {
        race.step(inp);
        acc -= SS.DT; steps++;
        if (race.events.length) { race.events.forEach(onEvent); race.events = []; }
        if (race.car.wallHit > 4) Audio.thump(race.car.wallHit);
      }
      var c = race.car;
      R.poseCar(cur.carObj, c.p, c.q, c);
      var showGhost = settings.ghost && cur.best && cur.best.g && race.started;
      cur.ghostObj.visible = !!showGhost;
      if (showGhost) ghostPose(cur.best.g, race.time(), cur.ghostObj);
      R.updateCamera(c.p, c.q, c.v, dt, c.speed);
      $('hudTime').textContent = fmt(race.time());
      $('hudSpeed').textContent = Math.round(c.speed * 3.6);
      $('hudHint').style.opacity = race.started ? 0 : 1;
      Audio.engine(c.speed, inp.up, true);
    } else if (screen === 'garage') {
      Audio.engine(0, false, false);
      garageFrame(dt);
    } else if (screen === 'editor') {
      Audio.engine(0, false, false);
      return; // the editor draws its own 2D view
    } else {
      Audio.engine(0, false, false);
      if (screen !== 'pause') R.orbit(clock);
    }
    R.draw();
  }

  // ---------- menus ----------
  function card(def, i) {
    var key = def.code ? def.id : customKey(def), best = store.get('best_' + key, null), m = def.medals || (def.author ? { author: def.author } : null);
    var th = SS.THEMES[def.theme] || SS.THEMES.meadow;
    var el = document.createElement('button');
    el.className = 'lv';
    el.style.background = 'linear-gradient(160deg,' + th.skyTop + ',' + th.skyBot + ' 70%,' + th.ground[0] + ')';
    el.innerHTML = '<span class="n">' + (i != null ? i + 1 : '') + '</span><h3>' + esc(def.name || 'My track') + '</h3>' +
      '<small>' + th.name + (def.code ? '' : ' - ' + (def.pieces || []).length + ' pieces') + '</small>' +
      '<div class="pbt">Best ' + fmt(best && best.t) + '</div><div class="medals">' + medalDots(best && best.t, m) + '</div>';
    el.onclick = function () { G.playDef(def); };
    return el;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  G.esc = esc;
  function showTracks() {
    cleanupRace();
    var l = $('trackList'); l.innerHTML = '';
    builtinList().forEach(function (d, i) { l.appendChild(card(d, i)); });
    var my = $('myList'); my.innerHTML = '';
    var mine = myTracks();
    mine.forEach(function (d) { my.appendChild(card(d)); });
    $('myNone').style.display = mine.length ? 'none' : '';
    // medal count
    var n = 0, tot = 0;
    builtinList().forEach(function (d) { var b = store.get('best_' + d.id, null), md = medalFor(b && b.t, d.medals); tot += 4; if (md) n += 4 - MEDALS.indexOf(md); });
    $('medalCount').textContent = n + ' / ' + tot + ' medals';
    show('tracks');
    menuScene();
  }
  G.showTracks = showTracks;
  function cleanupRace() {
    if (cur) { R.world.remove(cur.carObj); R.world.remove(cur.ghostObj); cur = null; }
  }
  var menuTrackShown = null;
  function menuScene() {
    if (menuTrackShown) return;
    var l = builtinList();
    var d = l[Math.floor(Math.random() * l.length)];
    R.buildTrack(SS.builtinTrack(d));
    menuTrackShown = d.id;
  }
  G.editor = function () { cleanupRace(); SS.Editor.open(); };
  G.menu = function () { cleanupRace(); show('menu'); menuTrackShown = null; menuScene(); };

  // ---------- garage ----------
  var gCar = null, gAng = 0;
  function garageFrame(dt) {
    gAng += dt * 0.5;
    var sp = R.gSpawn;
    R.camera.position.set(sp[0] + Math.sin(gAng) * 7, sp[1] + 2.4, sp[2] + Math.cos(gAng) * 7);
    R.camera.lookAt(sp[0], sp[1] + 0.2, sp[2]);
    if (R.camera.fov !== 50) { R.camera.fov = 50; R.camera.updateProjectionMatrix(); }
    R.sun.position.set(sp[0] + 60, sp[1] + 110, sp[2] + 35); R.sun.target.position.set(sp[0], sp[1], sp[2]);
    R.sky.position.copy(R.camera.position);
  }
  function rebuildGarageCar() {
    if (gCar) R.world.remove(gCar);
    gCar = R.makeCar(design, false);
    var tr = SS.builtinTrack(SS.BUILTIN[0]), sp = tr.spawn();
    R.gSpawn = [sp.pos[0], sp.pos[1] - 0.1, sp.pos[2] + 16];
    gCar.position.set(R.gSpawn[0], R.gSpawn[1], R.gSpawn[2]);
    gCar.rotation.y = 0.6;
    gCar.userData.wheels.forEach(function (w) { w.holder.position.y = -0.39; });
    R.world.add(gCar);
  }
  G.garage = function () {
    cleanupRace();
    R.buildTrack(SS.builtinTrack(SS.BUILTIN[0])); menuTrackShown = 'garage';
    rebuildGarageCar();
    var st = $('styles'); st.innerHTML = '';
    SS.CAR_STYLES.forEach(function (s) {
      var b = document.createElement('button'); b.className = 'chip' + (design.style === s.id ? ' sel' : ''); b.textContent = s.name;
      b.onclick = function () { design.style = s.id; store.set('car', design); G.garage(); };
      st.appendChild(b);
    });
    ['c1', 'c2', 'c3'].forEach(function (k) {
      var box = $('sw_' + k); box.innerHTML = '';
      SS.CAR_COLORS.forEach(function (c) {
        var b = document.createElement('button'); b.className = 'sw' + (design[k] === c ? ' sel' : ''); b.style.background = c; b.title = c;
        b.onclick = function () { design[k] = c; store.set('car', design); G.garage(); };
        box.appendChild(b);
      });
    });
    show('garage');
  };
  G.leaveGarage = function () { if (gCar) { R.world.remove(gCar); gCar = null; } menuTrackShown = null; G.menu(); };

  // ---------- start ----------
  G.start = function () {
    R.init($('gl'));
    R.setQuality(settings.low);
    Audio.on = settings.sound;
    G.touch = ('ontouchstart' in window) && navigator.maxTouchPoints > 0;
    // touch buttons
    Array.prototype.forEach.call(document.querySelectorAll('#touch [data-k]'), function (b) {
      var k = b.getAttribute('data-k');
      b.addEventListener('pointerdown', function (e) { e.preventDefault(); touchKeys[k] = true; Audio.unlock(); });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { b.addEventListener(ev, function () { touchKeys[k] = false; }); });
    });
    $('touchR').onclick = function () { toCheckpoint(); };
    $('touchT').onclick = function () { restart(); };
    $('touchP').onclick = function () { pause(); };
    $('qLow').checked = !!settings.low;
    $('qLow').onchange = function () { settings.low = this.checked; store.set('settings', settings); R.setQuality(settings.low); };
    $('qSound').checked = !!settings.sound;
    $('qSound').onchange = function () { if (this.checked !== Audio.on) toggleSound(); };
    $('ver').textContent = 'v' + VERSION;
    G.menu();
    requestAnimationFrame(function (t) { last = t; frame(t); });
  };
})(SS);
