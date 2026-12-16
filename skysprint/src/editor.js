// Sky Sprint - track editor (top-down grid). Place pieces, set levels, test drive, save, share.
(function (SS) {
  var G = SS.G, $ = function (id) { return document.getElementById(id); };
  var E = SS.Editor = {};
  var TOOLS = [
    { t: 'straight', key: '1' }, { t: 'turn', key: '2' }, { t: 'wturn', key: '3' }, { t: 'slope', key: '4' },
    { t: 'ramp', key: '5' }, { t: 'boost', key: '6' }, { t: 'open', key: '7' }, { t: 'cp', key: '8' },
    { t: 'start', key: '9' }, { t: 'finish', key: '0' }, { t: 'erase', key: 'X', name: 'Eraser' }
  ];
  var TYPE_IDS = ['straight', 'turn', 'wturn', 'slope', 'ramp', 'boost', 'open', 'cp', 'start', 'finish'];
  var st = { tool: 'straight', rot: 0, level: 0, cx: 0, cz: 60, scale: 4, hover: null, def: null, undo: [] };
  var cv, ctx, built = false;

  function newDef() {
    return { id: 't' + Date.now().toString(36), name: 'My track', theme: 'meadow', author: null,
      pieces: [{ t: 'start', x: 0, z: 0, y: 0, r: 0 }, { t: 'straight', x: 0, z: 1, y: 0, r: 0 }, { t: 'straight', x: 0, z: 2, y: 0, r: 0 },
        { t: 'cp', x: 0, z: 3, y: 0, r: 0 }, { t: 'straight', x: 0, z: 4, y: 0, r: 0 }, { t: 'finish', x: 0, z: 5, y: 0, r: 0 }] };
  }
  function trackOf(def) { return new SS.Track({ pieces: def.pieces }); }

  function build() {
    if (built) return; built = true;
    cv = $('edc'); ctx = cv.getContext('2d');
    var bar = $('edTools');
    TOOLS.forEach(function (tl) {
      var b = document.createElement('button');
      b.className = 'tool'; b.dataset.t = tl.t;
      b.innerHTML = '<canvas width="44" height="44"></canvas><span>' + (tl.name || SS.TYPES[tl.t].name) + '</span><i>' + tl.key + '</i>';
      b.onclick = function () { setTool(tl.t); };
      bar.appendChild(b);
      drawIcon(b.querySelector('canvas'), tl.t);
    });
    $('edRot').onclick = function () { rotate(); };
    $('edUp').onclick = function () { setLevel(st.level + 1); };
    $('edDown').onclick = function () { setLevel(st.level - 1); };
    $('edTest').onclick = test;
    $('edSave').onclick = function () { save(true); };
    $('edNew').onclick = function () { if (confirm('Start a new empty track? (Save this one first if you want to keep it.)')) { load(newDef()); } };
    $('edExit').onclick = function () { save(false); G.menu(); };
    $('edShare').onclick = openShare;
    $('edUndo').onclick = undo;
    $('edName').oninput = function () { st.def.name = this.value.slice(0, 40); };
    var th = $('edTheme');
    Object.keys(SS.THEMES).forEach(function (k) { var o = document.createElement('option'); o.value = k; o.textContent = SS.THEMES[k].name; th.appendChild(o); });
    th.onchange = function () { st.def.theme = this.value; };
    $('edLoad').onchange = function () {
      var id = this.value; this.value = '';
      if (!id) return;
      var t = G.myTracks().find(function (x) { return x.id === id; });
      if (t) { save(false); load(JSON.parse(JSON.stringify(t))); }
    };
    $('edDelete').onclick = function () {
      if (!confirm('Delete "' + st.def.name + '" from your saved tracks?')) return;
      var l = G.myTracks().filter(function (x) { return x.id !== st.def.id; });
      G.store.set('tracks', l); load(newDef()); G.toast('Deleted');
    };
    $('shClose').onclick = function () { $('share').classList.remove('on'); };
    $('shCopy').onclick = function () { var t = $('shOut'); t.select(); try { document.execCommand('copy'); G.toast('Copied'); } catch (e) { } };
    $('shImport').onclick = function () {
      var d = decode($('shIn').value);
      if (!d) { alert('That code did not work. Check it was copied completely.'); return; }
      save(false); load(d); $('share').classList.remove('on'); save(true);
    };
    // mouse
    var down = null;
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    cv.addEventListener('pointerdown', function (e) { down = { x: e.clientX, y: e.clientY, cx: st.cx, cz: st.cz, b: e.button, moved: false }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', function (e) {
      if (down) {
        var dx = e.clientX - down.x, dy = e.clientY - down.y;
        if (Math.abs(dx) + Math.abs(dy) > 6) down.moved = true;
        if (down.moved) { st.cx = down.cx + dx / st.scale; st.cz = down.cz + dy / st.scale; }
      }
      st.hover = cellAt(e.clientX, e.clientY); draw();
    });
    cv.addEventListener('pointerup', function (e) {
      if (down && !down.moved) {
        var c = cellAt(e.clientX, e.clientY);
        if (down.b === 2 || st.tool === 'erase') erase(c); else place(c);
      }
      down = null; draw();
    });
    cv.addEventListener('pointerleave', function () { st.hover = null; draw(); });
    cv.addEventListener('wheel', function (e) { e.preventDefault(); zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15); }, { passive: false });
    window.addEventListener('resize', function () { if (cv.offsetParent) draw(); });
  }
  function zoom(f) { st.scale = Math.max(0.8, Math.min(9, st.scale * f)); draw(); }
  function setTool(t) {
    st.tool = t;
    Array.prototype.forEach.call(document.querySelectorAll('#edTools .tool'), function (b) { b.classList.toggle('sel', b.dataset.t === t); });
    draw();
  }
  function rotate() { st.rot = (st.rot + 1) % 4; draw(); }
  function setLevel(l) { st.level = Math.max(-4, Math.min(12, l)); $('edLevel').textContent = st.level; draw(); }

  // screen <-> world. Screen up = +z, screen right = -x (so right turns look right).
  function toScreen(x, z) { return [cv.width / 2 - (x - st.cx) * st.scale, cv.height / 2 - (z - st.cz) * st.scale]; }
  function cellAt(sx, sy) {
    var r = cv.getBoundingClientRect(), px = (sx - r.left) * cv.width / r.width, py = (sy - r.top) * cv.height / r.height;
    var x = st.cx - (px - cv.width / 2) / st.scale, z = st.cz - (py - cv.height / 2) / st.scale;
    return [Math.round(x / SS.T), Math.round(z / SS.T)];
  }

  function pushUndo() { st.undo.push(JSON.stringify(st.def.pieces)); if (st.undo.length > 60) st.undo.shift(); }
  function undo() { if (!st.undo.length) return; st.def.pieces = JSON.parse(st.undo.pop()); draw(); }
  function clash(a, b) {
    if (Math.abs(a.y - b.y) >= 2) return false;
    var ca = new SS.Piece(a).cells(), cb = new SS.Piece(b).cells();
    return ca.some(function (c) { return cb.some(function (d) { return c[0] === d[0] && c[1] === d[1]; }); });
  }
  function place(c) {
    var np = { t: st.tool, x: c[0], z: c[1], y: st.level, r: st.rot };
    pushUndo();
    st.def.pieces = st.def.pieces.filter(function (p) { return !clash(p, np) && !(np.t === 'start' && p.t === 'start'); });
    st.def.pieces.push(np);
    st.def.author = null;
    draw();
  }
  function erase(c) {
    var best = -1, by = -1e9;
    st.def.pieces.forEach(function (p, i) {
      if (new SS.Piece(p).cells().some(function (d) { return d[0] === c[0] && d[1] === c[1]; }) && p.y > by) { by = p.y; best = i; }
    });
    if (best >= 0) { pushUndo(); st.def.pieces.splice(best, 1); st.def.author = null; }
  }

  // ---------- drawing ----------
  function levelColor(y, a) {
    var l = 58 + y * 5; l = Math.max(30, Math.min(85, l));
    return 'hsla(215,12%,' + l + '%,' + (a || 1) + ')';
  }
  function piecePath(g, p, tf) {
    var n = p.ty.kind === 'arc' ? 16 : 2, pts = [];
    for (var i = 0; i <= n; i++) pts.push(p.at(i / n, -SS.HW));
    for (var i = n; i >= 0; i--) pts.push(p.at(i / n, SS.HW));
    g.beginPath();
    pts.forEach(function (q, i) { var s = tf(q[0], q[2]); if (i) g.lineTo(s[0], s[1]); else g.moveTo(s[0], s[1]); });
    g.closePath();
  }
  function drawPiece(g, p, tf, scale, alpha) {
    var col = p.t === 'ramp' ? '#f2b33d' : p.t === 'boost' ? '#3d4250' : levelColor(p.y);
    g.globalAlpha = alpha || 1;
    piecePath(g, p, tf);
    g.fillStyle = col; g.fill();
    // walls
    if (p.ty.walls) {
      g.strokeStyle = '#1d2027'; g.lineWidth = Math.max(1.5, scale * 0.8);
      [-1, 1].forEach(function (sg) {
        g.beginPath();
        var n = p.ty.kind === 'arc' ? 16 : 2;
        for (var i = 0; i <= n; i++) { var q = p.at(i / n, sg * (SS.HW + 0.3)), s = tf(q[0], q[2]); if (i) g.lineTo(s[0], s[1]); else g.moveTo(s[0], s[1]); }
        g.stroke();
      });
    }
    var mid = p.at(0.5, 0), ms = tf(mid[0], mid[2]), d = p.dir(0.5), ang = Math.atan2(d[1], -d[0]); // screen angle of travel
    function arrow(color, size) {
      g.save(); g.translate(ms[0], ms[1]); g.rotate(-ang); g.fillStyle = color;
      g.beginPath(); g.moveTo(size, 0); g.lineTo(-size * 0.6, size * 0.7); g.lineTo(-size * 0.3, 0); g.lineTo(-size * 0.6, -size * 0.7); g.closePath(); g.fill(); g.restore();
    }
    if (p.ty.gate) {
      var a = p.at(0.5, -SS.HW - 1), b = p.at(0.5, SS.HW + 1), sa = tf(a[0], a[2]), sb = tf(b[0], b[2]);
      g.strokeStyle = p.t === 'cp' ? '#ffd23f' : p.t === 'start' ? '#1db954' : '#ff3e5f'; g.lineWidth = Math.max(3, scale * 2);
      g.beginPath(); g.moveTo(sa[0], sa[1]); g.lineTo(sb[0], sb[1]); g.stroke();
      if (p.t === 'start') arrow('#1db954', scale * 4);
    }
    if (p.t === 'slope' || p.t === 'ramp') arrow(p.t === 'ramp' ? '#2b2e35' : 'rgba(255,255,255,.85)', scale * 3.5);
    if (p.t === 'boost') arrow('#ffb02e', scale * 3.5);
    if (p.t === 'open') { g.setLineDash([4, 4]); g.strokeStyle = '#fff'; g.lineWidth = 1; piecePath(g, p, tf); g.stroke(); g.setLineDash([]); }
    if (p.y !== 0 || p.t === 'slope') {
      g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3; g.font = 'bold ' + Math.max(11, scale * 4) + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      var lab = p.t === 'slope' ? p.y + '>' + (p.y + 1) : String(p.y);
      var q = p.t === 'slope' ? p.at(0.5, 0) : mid, s2 = tf(q[0], q[2]);
      g.strokeText(lab, s2[0], s2[1] + (p.ty.gate ? scale * 4 : 0)); g.fillText(lab, s2[0], s2[1] + (p.ty.gate ? scale * 4 : 0));
    }
    g.globalAlpha = 1;
  }
  function drawIcon(c, t) {
    var g = c.getContext('2d');
    g.fillStyle = '#1b2147'; g.fillRect(0, 0, 44, 44);
    if (t === 'erase') {
      g.strokeStyle = '#ff6a7f'; g.lineWidth = 5; g.beginPath(); g.moveTo(10, 10); g.lineTo(34, 34); g.moveTo(34, 10); g.lineTo(10, 34); g.stroke(); return;
    }
    var p = new SS.Piece({ t: t, x: 0, z: 0, y: 0, r: 0 });
    var foot = p.cells(), n = Math.max(1, Math.max.apply(null, foot.map(function (c) { return Math.max(Math.abs(c[0]), Math.abs(c[1])); })) + 1);
    var sc = 40 / (SS.T * n), ox = 22, oz = 22;
    var cxw = 0, czw = 0;
    foot.forEach(function (c) { cxw += c[0] * SS.T / foot.length; czw += c[1] * SS.T / foot.length; });
    drawPiece(g, p, function (x, z) { return [ox - (x - cxw) * sc, oz - (z - czw) * sc]; }, sc * 2);
  }
  function draw() {
    if (!cv) return;
    var w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    var g = ctx;
    g.fillStyle = '#0f1430'; g.fillRect(0, 0, w, h);
    // grid
    var T = SS.T, sc = st.scale;
    var x0 = st.cx - w / 2 / sc, x1 = st.cx + w / 2 / sc, z0 = st.cz - h / 2 / sc, z1 = st.cz + h / 2 / sc;
    g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 1;
    for (var i = Math.floor(x0 / T); i <= Math.ceil(x1 / T); i++) { var s = toScreen((i + 0.5) * T, 0)[0]; g.beginPath(); g.moveTo(s, 0); g.lineTo(s, h); g.stroke(); }
    for (var j = Math.floor(z0 / T); j <= Math.ceil(z1 / T); j++) { var s = toScreen(0, (j + 0.5) * T)[1]; g.beginPath(); g.moveTo(0, s); g.lineTo(w, s); g.stroke(); }
    var pcs = trackOf(st.def).pieces.slice().sort(function (a, b) { return a.y - b.y; });
    pcs.forEach(function (p) {
      // drop shadow for raised pieces
      if (p.y > 0) { g.save(); g.translate(p.y * 2, p.y * 2); g.globalAlpha = 0.25; piecePath(g, p, toScreen); g.fillStyle = '#000'; g.fill(); g.restore(); }
      drawPiece(g, p, toScreen, sc);
    });
    // hover preview
    if (st.hover) {
      if (st.tool === 'erase') {
        var a = toScreen((st.hover[0] - 0.5) * T, (st.hover[1] - 0.5) * T), b = toScreen((st.hover[0] + 0.5) * T, (st.hover[1] + 0.5) * T);
        g.strokeStyle = '#ff6a7f'; g.lineWidth = 2; g.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
      } else {
        var pp = new SS.Piece({ t: st.tool, x: st.hover[0], z: st.hover[1], y: st.level, r: st.rot });
        drawPiece(g, pp, toScreen, sc, 0.55);
        g.strokeStyle = '#31e8ff'; g.lineWidth = 2;
        pp.cells().forEach(function (c) {
          var a = toScreen((c[0] - 0.5) * T, (c[1] - 0.5) * T), b = toScreen((c[0] + 0.5) * T, (c[1] + 0.5) * T);
          g.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
        });
      }
    }
    // status
    var tr = trackOf(st.def), fin = tr.pieces.filter(function (p) { return p.t === 'finish'; }).length;
    $('edStatus').innerHTML = st.def.pieces.length + ' pieces - ' + tr.cpCount + ' checkpoints - ' +
      (tr.start ? '' : '<b class="bad">needs a Start</b> - ') + (fin ? '' : '<b class="bad">needs a Finish</b> - ') +
      'Author time: ' + (st.def.author ? G.fmt(st.def.author) : 'drive it to set one');
  }

  // ---------- save / share ----------
  function save(say) {
    if (!st.def || !st.def.pieces.length) return;
    var l = G.myTracks(), i = l.findIndex(function (x) { return x.id === st.def.id; });
    var copy = JSON.parse(JSON.stringify(st.def));
    if (i >= 0) l[i] = copy; else l.push(copy);
    G.store.set('tracks', l);
    if (say) G.toast('Saved "' + st.def.name + '"');
    fillLoad();
  }
  function fillLoad() {
    var s = $('edLoad'); s.innerHTML = '<option value="">My tracks...</option>';
    G.myTracks().forEach(function (t) { var o = document.createElement('option'); o.value = t.id; o.textContent = t.name; s.appendChild(o); });
  }
  function encode(def) {
    var o = { n: def.name, th: def.theme, a: def.author, p: def.pieces.map(function (p) { return [TYPE_IDS.indexOf(p.t), p.x, p.z, p.y, p.r]; }) };
    return 'SKY1.' + btoa(unescape(encodeURIComponent(JSON.stringify(o))));
  }
  function decode(s) {
    try {
      s = s.trim(); if (s.indexOf('SKY1.') !== 0) return null;
      var o = JSON.parse(decodeURIComponent(escape(atob(s.slice(5)))));
      return { id: 't' + Date.now().toString(36), name: String(o.n || 'Shared track').slice(0, 40), theme: SS.THEMES[o.th] ? o.th : 'meadow', author: +o.a || null,
        pieces: o.p.filter(function (a) { return TYPE_IDS[a[0]]; }).map(function (a) { return { t: TYPE_IDS[a[0]], x: a[1] | 0, z: a[2] | 0, y: a[3] | 0, r: a[4] & 3 }; }) };
    } catch (e) { return null; }
  }
  E.encode = encode; E.decode = decode;
  function openShare() { $('shOut').value = encode(st.def); $('shIn').value = ''; $('share').classList.add('on'); }

  function load(def) {
    st.def = def; st.undo = [];
    $('edName').value = def.name; $('edTheme').value = def.theme || 'meadow';
    // centre the view on the track
    var tr = trackOf(def);
    if (tr.pieces.length) {
      var xs = tr.pieces.map(function (p) { return p.ox; }), zs = tr.pieces.map(function (p) { return p.oz; });
      st.cx = (Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2; st.cz = (Math.min.apply(null, zs) + Math.max.apply(null, zs)) / 2;
    }
    draw();
  }
  function test() {
    save(false);
    var tr = trackOf(st.def);
    if (!tr.start) { alert('Add a Start piece first (key 9).'); return; }
    if (!tr.pieces.some(function (p) { return p.t === 'finish'; })) { alert('Add a Finish piece first (key 0).'); return; }
    G.playDef(st.def, { fromEditor: true });
  }
  E.finished = function (t) {
    if (!st.def.author || t < st.def.author) { st.def.author = Math.ceil(t * 1000) / 1000; save(false); }
  };

  E.open = function (def) {
    build();
    if (def) load(def); else if (!st.def) { var l = G.myTracks(); load(l.length ? JSON.parse(JSON.stringify(l[l.length - 1])) : newDef()); }
    fillLoad();
    setTool(st.tool); setLevel(st.level);
    G.show('editor');
    draw();
  };
  E.key = function (e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
    var k = e.key;
    var tl = TOOLS.find(function (t) { return t.key === k.toUpperCase(); });
    if (tl) { setTool(tl.t); return; }
    if (k === 'r' || k === 'R') rotate();
    else if (k === 'e' || k === 'E' || k === 'PageUp') setLevel(st.level + 1);
    else if (k === 'q' || k === 'Q' || k === 'PageDown') setLevel(st.level - 1);
    else if (k === 'z' && (e.ctrlKey || e.metaKey)) undo();
    else if (k === 'ArrowLeft' || k === 'a') { st.cx += 40 / st.scale * 3; draw(); }
    else if (k === 'ArrowRight' || k === 'd') { st.cx -= 40 / st.scale * 3; draw(); }
    else if (k === 'ArrowUp' || k === 'w') { st.cz += 40 / st.scale * 3; draw(); }
    else if (k === 'ArrowDown' || k === 's') { st.cz -= 40 / st.scale * 3; draw(); }
    else if (k === '+' || k === '=') zoom(1.2);
    else if (k === '-') zoom(1 / 1.2);
    else if (k === 'Enter') test();
    else if (k === 'Escape') { if ($('share').classList.contains('on')) $('share').classList.remove('on'); else { save(false); G.menu(); } }
    else return;
    e.preventDefault();
  };
  E.editTrack = function (def) { E.open(JSON.parse(JSON.stringify(def))); };
})(SS);
