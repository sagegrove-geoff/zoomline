// Sky Sprint - 3D drawing with three.js: sky, floating track, car models, camera.
(function (SS) {
  var R = SS.R = {};
  var THEMES = SS.THEMES = {
    meadow: { name: 'Meadow', skyTop: '#3d8fe8', skyBot: '#d4ecff', ground: ['#5fae4c', '#79c25a', '#4c9440', '#a8d978'], rock: '#8e9aa6',
      road: '#a3a9b2', road2: '#979ea8', line: '#ffffff', wall: '#2b2e35', wallTop: '#e8e8ea', deck: '#6d7480', under: '#4d535c', sun: '#fff6e0', amb: 0.62, fogFar: 1300 },
    desert: { name: 'Desert', skyTop: '#4fa3f2', skyBot: '#ffe8bf', ground: ['#e3b46b', '#d39f57', '#edc78a', '#c98b4a'], rock: '#b0704a',
      road: '#b2aaa0', road2: '#a59d93', line: '#ffffff', wall: '#3a2e2a', wallTop: '#ffcf6a', deck: '#8a6a55', under: '#5a4638', sun: '#fff0d0', amb: 0.62, fogFar: 1300 },
    snow: { name: 'Snow', skyTop: '#6fb3ee', skyBot: '#f2f8ff', ground: ['#f4f8fc', '#e3edf7', '#ffffff', '#cddbea'], rock: '#7d8a99',
      road: '#9aa3ae', road2: '#8e97a2', line: '#ffffff', wall: '#2a3340', wallTop: '#7fd3ff', deck: '#5f6b7a', under: '#46505c', sun: '#ffffff', amb: 0.7, fogFar: 1100 },
    sunset: { name: 'Sunset', skyTop: '#3b3a8f', skyBot: '#ffa36b', ground: ['#7a5aa0', '#8e66a8', '#5f4a8a', '#b07aa8'], rock: '#4a3a6a',
      road: '#a39aa8', road2: '#968d9c', line: '#fff1d6', wall: '#2a2236', wallTop: '#ff8a5a', deck: '#6a5a78', under: '#463a55', sun: '#ffc89a', amb: 0.55, fogFar: 1200 },
    night: { name: 'Night', skyTop: '#05081f', skyBot: '#27306e', ground: ['#1b2250', '#222b60', '#161c44', '#2c3672'], rock: '#141836',
      road: '#4a5068', road2: '#42485f', line: '#3cf0ff', wall: '#10121c', wallTop: '#ff3ec8', deck: '#2c3148', under: '#1a1d2e', sun: '#a8b8ff', amb: 0.45, fogFar: 1100, stars: true }
  };
  var C = function (h) { return new THREE.Color(h); };

  R.init = function (canvas) {
    var r = R.renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    var sc = R.scene = new THREE.Scene();
    R.camera = new THREE.PerspectiveCamera(72, 1, 0.1, 4000);
    R.hemi = new THREE.HemisphereLight(0xffffff, 0x445566, 0.6);
    sc.add(R.hemi);
    var sun = R.sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    var cam = sun.shadow.camera; cam.left = -45; cam.right = 45; cam.top = 45; cam.bottom = -45; cam.near = 1; cam.far = 300;
    sun.shadow.bias = -0.0008;
    sc.add(sun); sc.add(sun.target);
    // sky dome
    R.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: C('#3d8fe8') }, bot: { value: C('#d4ecff') } },
      vertexShader: 'varying vec3 vp; void main(){ vp = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} ',
      fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying vec3 vp; void main(){ float h = normalize(vp).y; float t = clamp(h*1.6+0.15,0.0,1.0); gl_FragColor = vec4(mix(bot, top, t),1.0);\n#include <colorspace_fragment>\n}'
    });
    R.sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 24, 12), R.skyMat);
    R.sky.renderOrder = -1;
    sc.add(R.sky);
    R.world = new THREE.Group(); sc.add(R.world);
    R.resize();
    window.addEventListener('resize', R.resize);
  };
  R.resize = function () {
    var w = window.innerWidth, h = window.innerHeight;
    R.renderer.setSize(w, h, false);
    R.camera.aspect = w / h; R.camera.updateProjectionMatrix();
  };
  R.setQuality = function (low) {
    R.renderer.setPixelRatio(low ? 0.75 : Math.min(window.devicePixelRatio || 1, 1.5));
    R.renderer.shadowMap.enabled = !low;
    R.sun.castShadow = !low;
    R.resize();
  };

  // ---------- geometry helpers ----------
  function Builder() { this.pos = []; this.col = []; }
  Builder.prototype.tri = function (a, b, c, col) {
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (var i = 0; i < 3; i++) this.col.push(col.r, col.g, col.b);
  };
  Builder.prototype.quad = function (a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col); };
  Builder.prototype.mesh = function (mat) {
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    return new THREE.Mesh(g, mat);
  };
  R.Builder = Builder;

  function segsFor(p) {
    if (p.ty.kind === 'arc') return p.t === 'wturn' ? 20 : 10;
    if (p.ty.h === 'slope') return 20;
    if (p.ty.h === 'ramp') return 10;
    return 2;
  }

  function addPiece(b, gl, p, th, shade) {
    var HW = SS.HW, WO = SS.HW + SS.WALL_T, WH = SS.WALL_H, DK = SS.DECK, n = segsFor(p), walls = p.ty.walls;
    var road = C(shade ? th.road : th.road2), line = C(th.line), wall = C(th.wall), wtop = C(th.wallTop), deck = C(th.deck), under = C(th.under);
    if (p.t === 'ramp') road = C(shade ? '#f2b33d' : '#e6a42f');
    if (p.t === 'boost') road = C('#3d4250');
    var edge = walls ? WO : HW, e = 0.45;
    for (var i = 0; i < n; i++) {
      var s0 = i / n, s1 = (i + 1) / n;
      var A = function (s, d, dy) { return p.at(s, d, dy || 0); };
      // road
      b.quad(A(s0, -HW + e), A(s1, -HW + e), A(s1, HW - e), A(s0, HW - e), road);
      gl.quad(A(s0, -HW, 0.01), A(s1, -HW, 0.01), A(s1, -HW + e, 0.01), A(s0, -HW + e, 0.01), line);
      gl.quad(A(s0, HW - e, 0.01), A(s1, HW - e, 0.01), A(s1, HW, 0.01), A(s0, HW, 0.01), line);
      b.quad(A(s0, -HW), A(s1, -HW), A(s1, -HW + e), A(s0, -HW + e), road);
      b.quad(A(s0, HW - e), A(s1, HW - e), A(s1, HW), A(s0, HW), road);
      [-1, 1].forEach(function (sg) {
        if (walls) {
          b.quad(A(s0, sg * HW), A(s1, sg * HW), A(s1, sg * HW, WH), A(s0, sg * HW, WH), wall);
          b.quad(A(s0, sg * HW, WH), A(s1, sg * HW, WH), A(s1, sg * WO, WH), A(s0, sg * WO, WH), (i % 2) ? wall : wtop);
        }
        b.quad(A(s0, sg * edge, walls ? WH : 0), A(s1, sg * edge, walls ? WH : 0), A(s1, sg * edge, -DK), A(s0, sg * edge, -DK), deck);
      });
      b.quad(A(s0, -edge, -DK), A(s1, -edge, -DK), A(s1, edge, -DK), A(s0, edge, -DK), under);
    }
    // end caps
    [0, 1].forEach(function (s) {
      var a = p.at(s, -edge, -DK), bb = p.at(s, edge, -DK), c = p.at(s, edge, 0), d = p.at(s, -edge, 0);
      b.quad(a, bb, c, d, deck);
      if (walls) [-1, 1].forEach(function (sg) {
        b.quad(p.at(s, sg * HW, 0), p.at(s, sg * WO, 0), p.at(s, sg * WO, WH), p.at(s, sg * HW, WH), wall);
      });
    });
    // booster chevrons
    if (p.t === 'boost') {
      var org = C('#ffb02e');
      for (var k = 0; k < 4; k++) {
        var s0 = 0.12 + k * 0.2, s1 = s0 + 0.08;
        gl.quad(p.at(s0, -4.5, 0.02), p.at(s0 + 0.03, -4.5, 0.02), p.at(s1 + 0.03, 0, 0.02), p.at(s1, 0, 0.02), org);
        gl.quad(p.at(s1, 0, 0.02), p.at(s1 + 0.03, 0, 0.02), p.at(s0 + 0.03, 4.5, 0.02), p.at(s0, 4.5, 0.02), org);
      }
    }
    if (p.t === 'ramp') {
      var stripe = C('#2b2e35');
      for (var k = 0; k < 5; k++) {
        var s0 = 0.1 + k * 0.18;
        gl.quad(p.at(s0, -HW + e, 0.02), p.at(s0 + 0.07, -HW + e, 0.02), p.at(s0 + 0.07, HW - e, 0.02), p.at(s0, HW - e, 0.02), stripe);
      }
    }
  }

  function canvasTex(draw, w, h) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }
  var texCache = {};
  function gateTex(kind) {
    if (texCache[kind]) return texCache[kind];
    return texCache[kind] = canvasTex(function (g, w, h) {
      if (kind === 'finish' || kind === 'start') {
        var sq = h / 2;
        for (var x = 0; x < w / sq; x++) for (var y = 0; y < 2; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * sq, y * sq, sq, sq); }
        g.fillStyle = kind === 'start' ? '#1db954' : '#ff3e5f'; g.fillRect(w * 0.3, 0, w * 0.4, h);
        g.fillStyle = '#fff'; g.font = 'italic 900 ' + (h * 0.62) + 'px Arial Black, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(kind === 'start' ? 'START' : 'FINISH', w / 2, h / 2 + 2);
      } else {
        g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#1b1e27';
        for (var x = -h; x < w; x += h) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + h / 2, 0); g.lineTo(x + h, 0); g.lineTo(x + h / 2, h); g.fill(); }
      }
    }, 512, 64);
  }

  function makeGate(p, th) {
    var g = new THREE.Group(), kind = p.ty.gate;
    var colr = kind === 'cp' ? '#ffd23f' : kind === 'start' ? '#1db954' : '#ff3e5f';
    var post = new THREE.MeshLambertMaterial({ color: '#2a2d36' });
    var accent = new THREE.MeshBasicMaterial({ color: colr });
    var H = 6.2, X = SS.HW + 0.6;
    [-1, 1].forEach(function (sg) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(0.9, H, 0.9), post); m.position.set(sg * X, H / 2, 0); m.castShadow = true; g.add(m);
      var a = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.5, 0.95), accent); a.position.set(sg * X, 1.2, 0); g.add(a);
    });
    var beamMat = new THREE.MeshBasicMaterial({ map: gateTex(kind === 'cp' ? 'cp' : kind) });
    var beam = new THREE.Mesh(new THREE.BoxGeometry(X * 2 + 0.9, 1.6, 0.7), [post, post, post, post, beamMat, beamMat]);
    beam.position.set(0, H, 0); beam.castShadow = true; g.add(beam);
    if (kind === 'cp') {
      var band = new THREE.Mesh(new THREE.BoxGeometry(X * 2 + 1, 0.35, 0.75), accent);
      band.position.set(0, H - 0.95, 0); g.add(band);
      g.userData.accent = accent;
    }
    var c = p.at(0.5, 0, 0);
    g.position.set(c[0], c[1], c[2]);
    g.rotation.y = Math.atan2(p.f[0], p.f[1]);
    return g;
  }

  // value noise for the land far below
  function hash(x, y) { var s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
  function noise(x, y) {
    var ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    var a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  function makeLand(cx, cz, y0, th) {
    var size = 3600, N = 72, b = new Builder(), cols = th.ground.map(C), rock = C(th.rock);
    function H(x, z) {
      var dx = x - cx, dz = z - cz, r = Math.hypot(dx, dz);
      var hgt = noise(x / 160, z / 160) * 26 + noise(x / 50, z / 50) * 7;
      hgt += Math.max(0, r - 700) * 0.35 * noise(x / 300 + 7, z / 300); // mountains far away
      return y0 + hgt;
    }
    var st = size / N, x0 = cx - size / 2, z0 = cz - size / 2;
    for (var i = 0; i < N; i++) for (var j = 0; j < N; j++) {
      var xa = x0 + i * st, za = z0 + j * st, xb = xa + st, zb = za + st;
      var p00 = [xa, H(xa, za), za], p10 = [xb, H(xb, za), za], p01 = [xa, H(xa, zb), zb], p11 = [xb, H(xb, zb), zb];
      var h1 = (p00[1] + p10[1] + p11[1]) / 3 - y0, h2 = (p00[1] + p11[1] + p01[1]) / 3 - y0;
      var c1 = h1 > 70 ? rock : cols[Math.floor(hash(i, j) * cols.length)];
      var c2 = h2 > 70 ? rock : cols[Math.floor(hash(j + 3, i) * cols.length)];
      b.tri(p00, p11, p10, c1); b.tri(p00, p01, p11, c2);
    }
    var m = b.mesh(new THREE.MeshLambertMaterial({ vertexColors: true }));
    m.receiveShadow = false;
    return m;
  }
  function makeClouds(cx, cz, yLo, yHi, night) {
    var g = new THREE.Group(), mat = new THREE.MeshLambertMaterial({ color: night ? '#3a4380' : '#ffffff', emissive: night ? '#10153a' : '#c9d6e6', flatShading: true });
    var geo = new THREE.IcosahedronGeometry(1, 0);
    for (var i = 0; i < 34; i++) {
      var a = hash(i, 1) * Math.PI * 2, r = 150 + hash(i, 2) * 900;
      var cl = new THREE.Group();
      var k = 3 + Math.floor(hash(i, 3) * 4);
      for (var j = 0; j < k; j++) {
        var m = new THREE.Mesh(geo, mat), s = 10 + hash(i, j + 9) * 14;
        m.scale.set(s * 1.4, s * 0.8, s);
        m.position.set((j - k / 2) * s * 1.1, hash(j, i) * 5, hash(i + j, 4) * 10);
        cl.add(m);
      }
      cl.position.set(cx + Math.cos(a) * r, yLo + hash(i, 5) * (yHi - yLo), cz + Math.sin(a) * r);
      cl.rotation.y = hash(i, 6) * 6;
      g.add(cl);
    }
    return g;
  }
  function makeStars() {
    var pos = [];
    for (var i = 0; i < 900; i++) {
      var a = hash(i, 11) * Math.PI * 2, b = hash(i, 12) * 1.3 + 0.08;
      pos.push(Math.cos(a) * Math.cos(b) * 2800, Math.sin(b) * 2800, Math.sin(a) * Math.cos(b) * 2800);
    }
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    return new THREE.Points(g, new THREE.PointsMaterial({ color: '#ffffff', size: 2.2, sizeAttenuation: false, fog: false }));
  }

  // build everything for a track
  R.buildTrack = function (track) {
    var th = THEMES[track.theme] || THEMES.meadow;
    R.theme = th;
    while (R.world.children.length) {
      var o = R.world.children.pop();
      o.traverse(function (x) { if (x.geometry) x.geometry.dispose(); });
    }
    R.skyMat.uniforms.top.value = C(th.skyTop); R.skyMat.uniforms.bot.value = C(th.skyBot);
    R.scene.fog = new THREE.Fog(th.skyBot, 260, th.fogFar);
    R.hemi.color = C('#ffffff'); R.hemi.groundColor = C(th.ground[0]); R.hemi.intensity = th.amb;
    R.sun.color = C(th.sun); R.sun.intensity = th.stars ? 0.9 : 1.7;
    var b = new Builder(), gl = new Builder();
    var minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
    R.gates = [];
    track.pieces.forEach(function (p) {
      addPiece(b, gl, p, th, (p.x + p.z) % 2 === 0);
      if (p.ty.gate) { var g = makeGate(p, th); g.userData.piece = p; R.gates.push(g); R.world.add(g); }
      minx = Math.min(minx, p.ox); maxx = Math.max(maxx, p.ox); minz = Math.min(minz, p.oz); maxz = Math.max(maxz, p.oz);
    });
    var mesh = b.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    mesh.receiveShadow = true; mesh.castShadow = true;
    R.world.add(mesh);
    var glow = gl.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    R.world.add(glow);
    R.trackMesh = mesh;
    var cx = (minx + maxx) / 2 || 0, cz = (minz + maxz) / 2 || 0;
    R.world.add(makeLand(cx, cz, track.minY - 90, th));
    R.world.add(makeClouds(cx, cz, track.minY - 60, track.maxY + 70, th.stars));
    if (th.stars) R.world.add(makeStars());
    R.center = [cx, (track.minY + track.maxY) / 2, cz];
    R.extent = Math.max(maxx - minx, maxz - minz) + 60;
  };
  R.setGatePassed = function (piece, on) {
    R.gates.forEach(function (g) {
      if (g.userData.piece === piece && g.userData.accent) g.userData.accent.color.set(on ? '#3dff7a' : '#ffd23f');
    });
  };
  R.resetGates = function () { R.gates.forEach(function (g) { if (g.userData.accent) g.userData.accent.color.set('#ffd23f'); }); };

  // ---------- cars ----------
  // A box whose back face (z=zb) and front face (z=zf) can have different sizes.
  function wedge(zb, zf, wb, wf, yb0, yb1, yf0, yf1) {
    var v = [
      [-wb, yb0, zb], [wb, yb0, zb], [wb, yb1, zb], [-wb, yb1, zb],
      [-wf, yf0, zf], [wf, yf0, zf], [wf, yf1, zf], [-wf, yf1, zf]];
    var f = [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]];
    var pos = [];
    f.forEach(function (q) {
      [[q[0], q[1], q[2]], [q[0], q[2], q[3]]].forEach(function (t) { t.forEach(function (i) { pos.push(v[i][0], v[i][1], v[i][2]); }); });
    });
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }
  function box(w, h, d) { return new THREE.BoxGeometry(w, h, d); }
  SS.CAR_STYLES = [
    { id: 'dart', name: 'Dart' },
    { id: 'bolt', name: 'Bolt' },
    { id: 'brick', name: 'Brick' }
  ];
  SS.CAR_COLORS = ['#ff3e5f', '#ff8a1f', '#ffd23f', '#3ddc84', '#20c4ff', '#3b6bff', '#a259ff', '#ff5fc8', '#ffffff', '#9aa3ad', '#30343c', '#111318'];
  R.makeCar = function (design, ghost) {
    design = design || {};
    var g = new THREE.Group(), body = new THREE.Group();
    g.add(body);
    function mat(c) {
      return ghost ? new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.35, depthWrite: false })
        : new THREE.MeshLambertMaterial({ color: c, flatShading: true });
    }
    var M1 = mat(design.c1 || '#ff3e5f'), M2 = mat(design.c2 || '#ffffff'), MD = mat('#23262d'), MG = mat('#1a1c22'), MR = mat(design.c3 || '#d8dde5'), MH = mat(design.c2 || '#ffffff'), MV = mat('#0d0f14');
    function add(geo, m, x, y, z) { var o = new THREE.Mesh(geo, m); o.position.set(x || 0, y || 0, z || 0); o.castShadow = !ghost; body.add(o); return o; }
    var style = design.style || 'dart';
    var wheelR = 0.4, wheelW = 0.36, front = 0.36, rear = 0.4;
    if (style === 'dart') {
      add(wedge(-0.4, 2.3, 0.3, 0.12, -0.22, 0.2, -0.22, -0.04), M1);            // nose
      add(wedge(-2.0, -0.4, 0.42, 0.42, -0.25, 0.34, -0.25, 0.26), M1);          // tub
      add(wedge(-1.7, -0.1, 0.78, 0.78, -0.24, 0.08, -0.24, 0.12), M2);          // side pods
      add(wedge(-0.9, -0.1, 0.33, 0.3, 0.33, 0.36, 0.26, 0.27), MV);             // cockpit hole
      add(new THREE.IcosahedronGeometry(0.22, 1), MH, 0, 0.45, -0.45);         // helmet
      add(wedge(-1.95, -0.9, 0.18, 0.2, 0.3, 0.62, 0.3, 0.42), M1);              // engine cover
      add(box(2.0, 0.08, 0.5), M2, 0, -0.2, 2.3);                                // front wing
      add(box(0.06, 0.25, 0.55), M1, 0.98, -0.1, 2.3); add(box(0.06, 0.25, 0.55), M1, -0.98, -0.1, 2.3);
      add(box(1.6, 0.08, 0.5), M2, 0, 0.78, -2.05);                              // rear wing
      add(box(1.6, 0.06, 0.3), M1, 0, 0.62, -2.1);
      add(box(0.06, 0.5, 0.6), MD, 0.8, 0.52, -2.05); add(box(0.06, 0.5, 0.6), MD, -0.8, 0.52, -2.05);
      add(box(1.1, 0.12, 0.2), MD, 0, -0.12, 1.38); add(box(1.1, 0.12, 0.2), MD, 0, -0.12, -1.32); // axles
    } else if (style === 'bolt') {
      wheelR = 0.4;
      add(wedge(-2.15, 2.25, 0.98, 0.9, -0.3, 0.32, -0.3, -0.12), M1);           // low body
      add(wedge(-1.6, 0.9, 0.7, 0.55, 0.3, 0.62, 0.1, 0.18), MV);              // glass canopy
      add(wedge(-1.3, 0.5, 0.6, 0.45, 0.6, 0.66, 0.15, 0.2), M2);              // roof stripe
      add(box(1.9, 0.08, 0.35), M2, 0, 0.5, -2.05);                             // spoiler
      add(box(0.08, 0.25, 0.25), MD, 0.6, 0.36, -2.0); add(box(0.08, 0.25, 0.25), MD, -0.6, 0.36, -2.0);
      add(box(1.98, 0.1, 0.5), MD, 0, -0.28, 2.0);                              // splitter
      add(box(0.5, 0.06, 0.6), M2, 0, 0.0, 1.9);
    } else {
      wheelR = 0.42; wheelW = 0.45;
      add(wedge(-1.9, 1.9, 0.85, 0.8, -0.25, 0.4, -0.25, 0.2), M1);              // chunky body
      add(wedge(-1.4, 0.3, 0.7, 0.68, 0.4, 0.95, 0.4, 0.85), M2);               // cab
      add(wedge(-1.1, 0.33, 0.72, 0.7, 0.55, 0.85, 0.55, 0.78), MV);            // windows band
      add(box(1.9, 0.18, 0.25), MD, 0, -0.05, 2.0);                             // bumpers
      add(box(1.9, 0.18, 0.25), MD, 0, -0.05, -2.0);
      add(box(1.5, 0.1, 0.9), MD, 0, 1.0, -0.6);                                // roof rack
      add(box(0.3, 0.2, 0.1), mat('#fff6b0'), 0.5, 0.15, 1.96); add(box(0.3, 0.2, 0.1), mat('#fff6b0'), -0.5, 0.15, 1.96);
    }
    // wheels
    var tyre = new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 12); tyre.rotateZ(Math.PI / 2);
    var rim = new THREE.CylinderGeometry(wheelR * 0.55, wheelR * 0.55, wheelW + 0.02, 6); rim.rotateZ(Math.PI / 2);
    var wheels = [];
    SS.WHEELS.forEach(function (w, i) {
      var holder = new THREE.Group(), spin = new THREE.Group();
      var x = w.o[0] + (w.o[0] > 0 ? 0.08 : -0.08);
      holder.position.set(x, -0.39, w.o[2]);
      var t = new THREE.Mesh(tyre, MG); t.castShadow = !ghost; spin.add(t);
      spin.add(new THREE.Mesh(rim, MR));
      var bar = new THREE.Mesh(box(wheelW + 0.04, 0.08, wheelR * 1.5), MR); spin.add(bar);
      holder.add(spin); g.add(holder);
      wheels.push({ holder: holder, spin: spin, front: w.front, base: w.o[1] });
    });
    g.userData.wheels = wheels;
    return g;
  };
  R.poseCar = function (obj, p, q, car, alpha) {
    obj.position.set(p[0], p[1], p[2]);
    obj.quaternion.set(q[0], q[1], q[2], q[3]);
    if (!car) return;
    var L = SS.TUNE.rest + SS.TUNE.radius;
    obj.userData.wheels.forEach(function (w, i) {
      var ws = car.wheels[i];
      var t = ws.ground ? L - ws.comp : L;
      w.holder.position.y = w.base - t + SS.TUNE.radius;
      w.holder.rotation.y = w.front ? -car.steer : 0;
      w.spin.rotation.x = ws.spin;
    });
  };

  // ---------- camera ----------
  var camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), camDir = new THREE.Vector3(0, 0, 1), camInit = false;
  R.camMode = 0;
  R.resetCam = function () { camInit = false; };
  R.updateCamera = function (p, q, v, dt, speed) {
    var fwd = SS.rot(q, [0, 0, 1]);
    var fh = new THREE.Vector3(fwd[0], 0, fwd[2]);
    if (fh.lengthSq() < 0.01) fh.copy(camDir); fh.normalize();
    var vh = new THREE.Vector3(v[0], 0, v[2]), sp = vh.length();
    var want = fh.clone();
    if (sp > 4) { vh.normalize(); if (vh.dot(fh) > -0.2) want.lerp(vh, 0.55).normalize(); }
    if (!camInit) camDir.copy(want);
    camDir.lerp(want, 1 - Math.exp(-dt * 6)).normalize();
    var dist = [6.6, 9.5, 0][R.camMode], hgt = [2.35, 3.4, 0.55][R.camMode];
    var target;
    if (R.camMode === 2) {
      var up = SS.rot(q, [0, 1, 0]);
      target = new THREE.Vector3(p[0] + up[0] * 0.55 + fwd[0] * 0.3, p[1] + up[1] * 0.55 + fwd[1] * 0.3, p[2] + up[2] * 0.55 + fwd[2] * 0.3);
      camPos.copy(target);
      camLook.set(p[0] + fwd[0] * 20, p[1] + fwd[1] * 20 + 0.3, p[2] + fwd[2] * 20);
    } else {
      target = new THREE.Vector3(p[0] - camDir.x * dist, p[1] + hgt, p[2] - camDir.z * dist);
      if (!camInit) camPos.copy(target);
      camPos.x += (target.x - camPos.x) * (1 - Math.exp(-dt * 14));
      camPos.z += (target.z - camPos.z) * (1 - Math.exp(-dt * 14));
      camPos.y += (target.y - camPos.y) * (1 - Math.exp(-dt * 7));
      camLook.set(p[0] + camDir.x * 3, p[1] + 0.9, p[2] + camDir.z * 3);
    }
    camInit = true;
    R.camera.position.copy(camPos);
    R.camera.lookAt(camLook);
    var fov = 68 + Math.min(22, speed * 0.24);
    if (Math.abs(R.camera.fov - fov) > 0.05) { R.camera.fov += (fov - R.camera.fov) * Math.min(1, dt * 4); R.camera.updateProjectionMatrix(); }
    // keep the sun shadow box around the car
    R.sun.position.set(p[0] + 60, p[1] + 110, p[2] + 35);
    R.sun.target.position.set(p[0], p[1], p[2]);
    R.sky.position.copy(R.camera.position);
  };
  R.orbit = function (t) {
    var c = R.center || [0, 0, 0], r = (R.extent || 200) * 0.65;
    R.camera.position.set(c[0] + Math.cos(t * 0.08) * r, c[1] + r * 0.45, c[2] + Math.sin(t * 0.08) * r);
    R.camera.lookAt(c[0], c[1], c[2]);
    R.sun.position.set(c[0] + 60, c[1] + 110, c[2] + 35); R.sun.target.position.set(c[0], c[1], c[2]);
    R.sky.position.copy(R.camera.position);
    if (R.camera.fov !== 60) { R.camera.fov = 60; R.camera.updateProjectionMatrix(); }
  };
  R.draw = function () { R.renderer.render(R.scene, R.camera); };
})(SS);
