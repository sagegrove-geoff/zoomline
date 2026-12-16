// Zoomline rendering: scenes, track meshes, scenery, car models.
(function (root) {
  'use strict';
  const T = THREE;

  const THEMES = {
    meadow: {
      sky: 0x8fd6ff, fog: 0xbfe6ff, fogNear: 120, fogFar: 650, sun: 0xfff2d6, hemiTop: 0xcfeaff, hemiBot: 0x6a9a4a,
      ground: [0x7cc657, 0x5fae45, 0x93d46a], high: 0x4f8f3c, road: 0x4b5060, curb: [0xff4b4b, 0xffffff],
      line: 0xffffff, accent: 0xffd23f, under: 0x6b5a48, pit: 0x2f8fd6
    },
    canyon: {
      sky: 0xffc98f, fog: 0xffd9a8, fogNear: 120, fogFar: 700, sun: 0xffe0b8, hemiTop: 0xffe2c0, hemiBot: 0xb5562e,
      ground: [0xd9773f, 0xc8622f, 0xe38a4f], high: 0xa94a26, road: 0x5b4a46, curb: [0xffffff, 0xff7a1a],
      line: 0xffe9a8, accent: 0x29c3e0, under: 0x7a3e22, pit: 0x2aa6d8
    },
    frost: {
      sky: 0xbfe2ff, fog: 0xe6f4ff, fogNear: 90, fogFar: 560, sun: 0xffffff, hemiTop: 0xeaf6ff, hemiBot: 0x8fa9c8,
      ground: [0xf3f8ff, 0xe1ecf8, 0xffffff], high: 0xb9c9dd, road: 0x5a6273, curb: [0x2d7dff, 0xffffff],
      line: 0xffffff, accent: 0xff4fa0, under: 0x8695aa, pit: 0x203a66, ice: 0x9fdcff
    },
    city: {
      sky: 0x0b1033, fog: 0x161a44, fogNear: 60, fogFar: 520, sun: 0x8f9cff, hemiTop: 0x5560b0, hemiBot: 0x1a1830,
      ground: [0x23263a, 0x1f2133, 0x272a40], high: 0x23263a, road: 0x2a2d3f, curb: [0xff3ec8, 0x31e8ff],
      line: 0xffe14a, accent: 0x31e8ff, under: 0x3a3d55, pit: 0x10162e, night: true
    },
    sky: {
      sky: 0x6ec4ff, fog: 0xbfe4ff, fogNear: 150, fogFar: 800, sun: 0xffffff, hemiTop: 0xffffff, hemiBot: 0x7aa7d8,
      ground: [0xffffff], high: 0xffffff, road: 0xf4f1ea, curb: [0xffc93c, 0x3a7bff], line: 0x3a7bff,
      accent: 0xffc93c, under: 0xb9c6dc, pit: 0x000000, roadDark: true
    }
  };

  function col(c) { return new T.Color(c); }
  function lam(c, extra) { return new T.MeshLambertMaterial(Object.assign({ color: c, flatShading: true }, extra || {})); }

  // ---------- road ----------
  // Cross-section of the channel: flat floor with curved quarter-pipe walls and a flat rim.
  function profile(tr, open) {
    const F = tr.hw, R = SIM.WALL_R, RIM = SIM.RIM, top = R + 0.25, pts = [];
    if (open) {
      pts.push([-(F + R), 0, 'edge'], [-F, 0, 'floor'], [F, 0, 'floor'], [F + R, 0, 'edge']);
      return pts;
    }
    pts.push([-(F + R + RIM), top, 'rim'], [-(F + R), top, 'lip'], [-(F + R), R, 'wall']);
    const SEG = 7;
    for (let k = SEG - 1; k >= 0; k--) { const t = k / SEG * Math.PI / 2; pts.push([-(F + R * Math.sin(t)), R - R * Math.cos(t), 'wall']); }
    pts.push([F, 0, 'floor']);
    for (let k = 1; k <= SEG; k++) { const t = k / SEG * Math.PI / 2; pts.push([F + R * Math.sin(t), R - R * Math.cos(t), 'wall']); }
    pts.push([F + R, top, 'lip'], [F + R + RIM, top, 'rim']);
    return pts;
  }
  function buildRoad(tr, th) {
    const pos = [], cols = [];
    const N = tr.N;
    const C = (c) => col(c);
    const roadC = C(th.road), lineC = C(th.line), boostA = C(0xff8a1f), boostB = C(0xffd23f),
      iceC = C(th.ice || 0x9fdcff), cA = C(th.curb[0]), cB = C(th.curb[1]), under = C(th.under);
    const wallC = C(th.road).lerp(C(0xffffff), 0.28), wallC2 = C(th.road).lerp(C(0xffffff), 0.18);
    const sideDark = C(th.under).multiplyScalar(0.8);
    const profW = profile(tr, false), profO = profile(tr, true);
    function P(i, off, dy) {
      const h = tr.hd[i];
      return [tr.px[i] - Math.cos(h) * off, tr.py[i] + dy, tr.pz[i] + Math.sin(h) * off];
    }
    function quad(a, b, c, d, color) { // a-b at i, c-d at i+1
      pos.push(...a, ...c, ...b, ...b, ...c, ...d);
      for (let k = 0; k < 6; k++) cols.push(color.r, color.g, color.b);
    }
    for (let i = 0; i < N - 1; i++) {
      if ((tr.fl[i] & SIM.F_GAP) || (tr.fl[i + 1] & SIM.F_GAP)) continue;
      const f = tr.fl[i];
      const open = f & SIM.F_OPEN;
      const pr = open ? profO : profW;
      let floor = roadC;
      if (f & SIM.F_BOOST) floor = (Math.floor(i / 3) % 2) ? boostA : boostB;
      else if (f & SIM.F_ICE) floor = iceC;
      const curb = (Math.floor(i / 3) % 2) ? cA : cB;
      for (let k = 0; k < pr.length - 1; k++) {
        const p0 = pr[k], p1 = pr[k + 1];
        let c = floor;
        if (p0[2] === 'wall' || p1[2] === 'wall') c = (k % 2) ? wallC : wallC2;
        if (p0[2] === 'rim' || p0[2] === 'lip' && p1[2] === 'rim') c = curb;
        if (p0[2] === 'lip' && p1[2] === 'wall' || p0[2] === 'wall' && p1[2] === 'lip') c = curb;
        if (p0[2] === 'edge' || p1[2] === 'edge') c = curb;
        if (f & SIM.F_ICE && c !== curb) c = iceC;
        quad(P(i, p0[0], p0[1] + 0.02), P(i, p1[0], p1[1] + 0.02), P(i + 1, p0[0], p0[1] + 0.02), P(i + 1, p1[0], p1[1] + 0.02), c);
      }
      // dashed centre line
      if (!(f & (SIM.F_BOOST | SIM.F_ICE)) && (i % 8) < 4)
        quad(P(i, -0.25, 0.05), P(i, 0.25, 0.05), P(i + 1, -0.25, 0.05), P(i + 1, 0.25, 0.05), lineC);
      // outer sides and underside
      const L = pr[0], Rr = pr[pr.length - 1], dep = -1.2;
      quad(P(i, L[0], dep), P(i, L[0], L[1]), P(i + 1, L[0], dep), P(i + 1, L[0], L[1]), sideDark);
      quad(P(i, Rr[0], Rr[1]), P(i, Rr[0], dep), P(i + 1, Rr[0], Rr[1]), P(i + 1, Rr[0], dep), sideDark);
      quad(P(i, Rr[0], dep), P(i, L[0], dep), P(i + 1, Rr[0], dep), P(i + 1, L[0], dep), under);
    }
    // end caps at gaps
    for (let i = 1; i < N; i++) {
      const g0 = tr.fl[i - 1] & SIM.F_GAP, g1 = tr.fl[i] & SIM.F_GAP;
      if (g0 === g1) continue;
      const k = g1 ? i - 1 : i;
      const pr = tr.fl[k] & SIM.F_OPEN ? profO : profW;
      for (let q = 0; q < pr.length - 1; q++) {
        const a = P(k, pr[q][0], pr[q][1]), b = P(k, pr[q + 1][0], pr[q + 1][1]), c = P(k, pr[q][0], -1.2), d = P(k, pr[q + 1][0], -1.2);
        pos.push(...a, ...b, ...c, ...b, ...d, ...c, ...a, ...c, ...b, ...b, ...c, ...d);
        for (let z = 0; z < 12; z++) cols.push(sideDark.r, sideDark.g, sideDark.b);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
    g.computeVertexNormals();
    const m = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
    return new T.Mesh(g, m);
  }

  // ---------- terrain ----------
  function buildTerrain(tr, th, r) {
    const g = tr.grid;
    const geo = new T.BufferGeometry();
    const n = g.nx * g.nz;
    const pos = new Float32Array(n * 3), colors = new Float32Array(n * 3);
    const gc = th.ground.map(col), hc = col(th.high), pitC = col(th.pit);
    for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) {
      const k = j * g.nx + i;
      const y = g.H[k];
      pos[k * 3] = g.x0 + i * g.cell; pos[k * 3 + 1] = y; pos[k * 3 + 2] = g.z0 + j * g.cell;
      let c = gc[Math.floor(r() * gc.length)].clone();
      const t = Math.min(1, Math.max(0, (g.D[k] - 40) / 140));
      c.lerp(hc, t * 0.6);
      if (g.P[k]) c = pitC.clone().multiplyScalar(0.7);
      colors[k * 3] = c.r; colors[k * 3 + 1] = c.g; colors[k * 3 + 2] = c.b;
    }
    const idx = [];
    for (let j = 0; j < g.nz - 1; j++) for (let i = 0; i < g.nx - 1; i++) {
      const a = j * g.nx + i, b = a + 1, c = a + g.nx, d = c + 1;
      idx.push(a, c, b, d, b, c);
    }
    geo.setIndex(idx);
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('color', new T.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return new T.Mesh(geo, new T.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  }

  // ---------- scenery helpers ----------
  function merge(meshes) { const grp = new T.Group(); meshes.forEach(m => grp.add(m)); return grp; }
  function tree(r, snow) {
    const g = new T.Group();
    const trunk = new T.Mesh(new T.CylinderGeometry(0.4, 0.5, 2.4, 5), lam(0x7a5233));
    trunk.position.y = 1.2; g.add(trunk);
    const greens = snow ? [0x2f6b4f, 0x2a5e46] : [0x2f9e44, 0x3fb24f, 0x23863a];
    const h = 5 + r() * 4;
    for (let k = 0; k < 3; k++) {
      const cone = new T.Mesh(new T.ConeGeometry(2.6 - k * 0.6, h / 2.2, 6), lam(greens[k % greens.length]));
      cone.position.y = 2.6 + k * h / 4.5; g.add(cone);
      if (snow) {
        const cap = new T.Mesh(new T.ConeGeometry(1.4 - k * 0.3, h / 5, 6), lam(0xffffff));
        cap.position.y = cone.position.y + h / 7; g.add(cap);
      }
    }
    return g;
  }
  function roundTree(r) {
    const g = new T.Group();
    const trunk = new T.Mesh(new T.CylinderGeometry(0.35, 0.45, 3, 5), lam(0x8a5a35));
    trunk.position.y = 1.5; g.add(trunk);
    const top = new T.Mesh(new T.IcosahedronGeometry(2.4 + r() * 1.2, 0), lam([0x4cbf4f, 0x3aa84a, 0x6ad15a][Math.floor(r() * 3)]));
    top.position.y = 4.4; g.add(top);
    return g;
  }
  function rock(r, c) {
    const m = new T.Mesh(new T.DodecahedronGeometry(1 + r() * 2.5, 0), lam(c));
    m.scale.y = 0.6 + r() * 0.6; m.rotation.y = r() * 6;
    m.position.y = 0.5;
    return m;
  }
  function mesa(r) {
    const g = new T.Group();
    const h = 14 + r() * 30, w = 10 + r() * 14;
    const cols = [0xc75a2c, 0xd9773f, 0xb84d24];
    let y = 0;
    for (let k = 0; k < 3; k++) {
      const hh = h / 3;
      const m = new T.Mesh(new T.CylinderGeometry(w * (1 - k * 0.12) * 0.92, w * (1 - k * 0.12), hh, 7), lam(cols[k]));
      m.position.y = y + hh / 2; y += hh; g.add(m);
    }
    return g;
  }
  function cactus() {
    const g = new T.Group();
    const c = lam(0x3f9a4a);
    const s = new T.Mesh(new T.BoxGeometry(0.9, 5, 0.9), c); s.position.y = 2.5; g.add(s);
    const a = new T.Mesh(new T.BoxGeometry(0.7, 2, 0.7), c); a.position.set(1, 3, 0); g.add(a);
    const a2 = new T.Mesh(new T.BoxGeometry(1.2, 0.6, 0.7), c); a2.position.set(0.6, 2.2, 0); g.add(a2);
    return g;
  }
  function flower(r) {
    const m = new T.Mesh(new T.OctahedronGeometry(0.5, 0), lam([0xffe14a, 0xff6fa8, 0xffffff, 0xb57cff][Math.floor(r() * 4)]));
    m.position.y = 0.4; return m;
  }
  let windowTex = null;
  function getWindowTex() {
    if (windowTex) return windowTex;
    const c = document.createElement('canvas'); c.width = 64; c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = '#141633'; x.fillRect(0, 0, 64, 128);
    const r = SIM.rng(9);
    for (let j = 0; j < 16; j++) for (let i = 0; i < 4; i++) {
      const on = r() < 0.55;
      x.fillStyle = on ? ['#ffe9a3', '#9ff3ff', '#ffb3ec'][Math.floor(r() * 3)] : '#262a55';
      x.fillRect(4 + i * 15, 4 + j * 8, 10, 5);
    }
    windowTex = new T.CanvasTexture(c);
    windowTex.wrapS = windowTex.wrapT = T.RepeatWrapping;
    windowTex.colorSpace = T.SRGBColorSpace;
    return windowTex;
  }
  function building(r) {
    const w = 10 + r() * 16, d = 10 + r() * 16, h = 16 + r() * 60;
    const tex = getWindowTex().clone(); tex.needsUpdate = true;
    tex.repeat.set(Math.max(1, Math.round(w / 8)), Math.max(1, Math.round(h / 16)));
    const side = new T.MeshBasicMaterial({ map: tex, color: 0xffffff });
    const top = lam(0x1a1c33);
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), [side, side, top, top, side, side]);
    m.position.y = h / 2;
    const g = new T.Group(); g.add(m);
    if (r() < 0.5) {
      const neon = new T.Mesh(new T.BoxGeometry(w + 0.4, 0.6, d + 0.4), new T.MeshBasicMaterial({ color: [0xff3ec8, 0x31e8ff, 0xffe14a][Math.floor(r() * 3)] }));
      neon.position.y = h; g.add(neon);
    }
    return g;
  }
  function streetLight() {
    const g = new T.Group();
    const p = new T.Mesh(new T.BoxGeometry(0.3, 8, 0.3), lam(0x555a70)); p.position.y = 4; g.add(p);
    const l = new T.Mesh(new T.BoxGeometry(1.2, 0.5, 1.2), new T.MeshBasicMaterial({ color: 0xfff1b0 })); l.position.y = 8; g.add(l);
    return g;
  }
  function cloud(r) {
    const g = new T.Group();
    const m = lam(0xffffff, { emissive: 0x99aabb, emissiveIntensity: 0.3 });
    const n = 3 + Math.floor(r() * 4);
    for (let k = 0; k < n; k++) {
      const s = new T.Mesh(new T.IcosahedronGeometry(6 + r() * 8, 0), m);
      s.position.set((k - n / 2) * 8 + r() * 4, r() * 4, r() * 6);
      s.scale.y = 0.6; g.add(s);
    }
    return g;
  }
  function island(r) {
    const g = new T.Group();
    const w = 8 + r() * 14;
    const top = new T.Mesh(new T.CylinderGeometry(w, w * 0.9, 2, 7), lam(0x6fd15a)); g.add(top);
    const bot = new T.Mesh(new T.ConeGeometry(w * 0.9, w * 1.4, 7), lam(0x9a6b44)); bot.rotation.x = Math.PI; bot.position.y = -w * 0.7 - 1; g.add(bot);
    for (let k = 0; k < 3; k++) { const t = roundTree(r); t.position.set((r() - 0.5) * w, 1, (r() - 0.5) * w); t.scale.setScalar(0.8); g.add(t); }
    return g;
  }

  // ---------- gates ----------
  let checkerTex = null;
  function getChecker() {
    if (checkerTex) return checkerTex;
    const c = document.createElement('canvas'); c.width = 64; c.height = 16;
    const x = c.getContext('2d');
    for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#111' : '#fff'; x.fillRect(i * 4, j * 4, 4, 4); }
    checkerTex = new T.CanvasTexture(c); checkerTex.magFilter = T.NearestFilter; checkerTex.colorSpace = T.SRGBColorSpace;
    return checkerTex;
  }
  function textTex(text, bg, fg) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 64;
    const x = c.getContext('2d');
    x.fillStyle = bg; x.fillRect(0, 0, 512, 64);
    x.fillStyle = fg; x.font = 'italic 900 44px Arial Black, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(text, 256, 34);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  }
  function gate(tr, i, kind, th) {
    const g = new T.Group();
    const hw = tr.hw + SIM.WALL_R + SIM.RIM + 0.9;
    const postM = lam(kind === 'cp' ? th.accent : 0x222222);
    for (const s of [-1, 1]) {
      const p = new T.Mesh(new T.BoxGeometry(1, 8, 1), postM);
      p.position.set(s * hw, 4, 0); g.add(p);
    }
    let barM;
    if (kind === 'finish') { const t = getChecker().clone(); t.needsUpdate = true; t.wrapS = T.RepeatWrapping; t.repeat.set(3, 1); barM = new T.MeshBasicMaterial({ map: t }); }
    else if (kind === 'start') barM = new T.MeshBasicMaterial({ map: textTex('ZOOMLINE', '#ff3e7f', '#ffffff') });
    else barM = new T.MeshBasicMaterial({ map: textTex('CHECKPOINT', '#' + col(th.accent).getHexString(), '#16163a') });
    const bar = new T.Mesh(new T.BoxGeometry(hw * 2 + 1, 1.8, 0.6), barM);
    bar.position.y = 8; g.add(bar);
    if (kind === 'cp') {
      const band = new T.Mesh(new T.PlaneGeometry(hw * 2, 6), new T.MeshBasicMaterial({ color: th.accent, transparent: true, opacity: 0.16, side: T.DoubleSide, depthWrite: false }));
      band.position.y = 3.5; g.add(band); g.userData.band = band;
    }
    g.position.set(tr.px[i], tr.py[i], tr.pz[i]);
    g.rotation.y = tr.hd[i];
    g.userData.posts = postM;
    return g;
  }

  // ---------- full level ----------
  function buildLevel(tr) {
    const th = THEMES[tr.def.theme];
    const scene = new T.Scene();
    scene.background = col(th.sky);
    scene.fog = new T.Fog(th.fog, th.fogNear, th.fogFar);
    const hemi = new T.HemisphereLight(th.hemiTop, th.hemiBot, th.night ? 0.9 : 1.1);
    scene.add(hemi);
    const sun = new T.DirectionalLight(th.sun, th.night ? 0.6 : 1.6);
    sun.position.set(80, 140, 40); scene.add(sun);
    const r = SIM.rng(tr.def.seed * 7 + 1);
    scene.add(buildRoad(tr, th));
    // flat themed ground far below the floating track (scenery only, not driveable)
    const groundY = tr.bounds.miny - 16;
    scene.userData.groundY = groundY;
    const hasGround = tr.def.theme !== 'sky';
    if (hasGround) {
      const gw = tr.bounds.maxx - tr.bounds.minx + 900, gd = tr.bounds.maxz - tr.bounds.minz + 900;
      const geo = new T.PlaneGeometry(gw, gd, Math.ceil(gw / 24), Math.ceil(gd / 24));
      const cols = [], gc = th.ground.map(col), pos = geo.attributes.position;
      for (let k = 0; k < pos.count; k++) {
        const c = gc[Math.floor(r() * gc.length)];
        cols.push(c.r, c.g, c.b);
        pos.setZ(k, (r() - 0.5) * 1.2);
      }
      geo.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
      geo.computeVertexNormals();
      const ground = new T.Mesh(geo, new T.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
      ground.rotation.x = -Math.PI / 2;
      ground.position.set((tr.bounds.minx + tr.bounds.maxx) / 2, groundY, (tr.bounds.minz + tr.bounds.maxz) / 2);
      scene.add(ground);
      const pillarM = lam(th.under);
      for (let i = 6; i < tr.N; i += 18) {
        if (tr.fl[i] & SIM.F_GAP) continue;
        const hgt = tr.py[i] - 1.2 - groundY;
        const p = new T.Mesh(new T.BoxGeometry(2.6, hgt, 2.6), pillarM);
        p.position.set(tr.px[i], groundY + hgt / 2, tr.pz[i]); p.rotation.y = tr.hd[i];
        scene.add(p);
      }
    }
    // gates
    const gates = [];
    scene.add(gate(tr, SIM.START + 4, 'start', th));
    for (const c of tr.cps) { const gg = gate(tr, c, 'cp', th); scene.add(gg); gates.push(gg); }
    scene.add(gate(tr, tr.finish, 'finish', th));
    // boost arrows: floating chevrons
    const arrowM = new T.MeshBasicMaterial({ color: 0xfff1a8 });
    for (let i = 0; i < tr.N; i += 6) {
      if (!(tr.fl[i] & SIM.F_BOOST)) continue;
      const a = new T.Mesh(new T.ConeGeometry(0.9, 1.8, 3), arrowM);
      a.rotation.x = Math.PI / 2; a.scale.z = 0.3;
      const h = tr.hd[i];
      a.position.set(tr.px[i], tr.py[i] + 0.3, tr.pz[i]);
      a.rotation.set(-Math.PI / 2, 0, 0);
      const holder = new T.Group(); holder.add(a); holder.position.copy(a.position); a.position.set(0, 0, 0);
      holder.rotation.y = h; a.rotation.x = Math.PI / 2; a.scale.set(1, 1, 0.2);
      scene.add(holder);
    }
    // scenery
    const theme = tr.def.theme;
    const b = tr.bounds;
    const dist = (x, z) => {
      let best = 1e12;
      for (let i = 0; i < tr.N; i += 3) { const dx = tr.px[i] - x, dz = tr.pz[i] - z, d = dx * dx + dz * dz; if (d < best) best = d; }
      return Math.sqrt(best);
    };
    const place = (count, make, minD, maxD) => {
      let tries = 0, n = 0;
      while (n < count && tries < count * 20) {
        tries++;
        const x = b.minx - 150 + r() * (b.maxx - b.minx + 300), z = b.minz - 150 + r() * (b.maxz - b.minz + 300);
        const d = dist(x, z);
        if (d < minD || d > maxD) continue;
        const o = make(); o.position.set(x, groundY, z); o.rotation.y = r() * 6; scene.add(o); n++;
      }
    };
    const hw = tr.hw + SIM.WALL_R;
    if (theme === 'meadow') {
      place(140, () => r() < 0.5 ? roundTree(r) : tree(r), hw + 8, 260);
      place(120, () => flower(r), hw + 4, 80);
      place(30, () => rock(r, 0x9aa3ad), hw + 6, 200);
    } else if (theme === 'canyon') {
      place(40, () => mesa(r), hw + 30, 300);
      place(60, () => cactus(), hw + 6, 150);
      place(60, () => rock(r, 0xb5562e), hw + 5, 200);
    } else if (theme === 'frost') {
      place(170, () => tree(r, true), hw + 8, 260);
      place(40, () => rock(r, 0xaab8cc), hw + 6, 200);
    } else if (theme === 'city') {
      place(170, () => building(r), hw + 14, 260);
      // stars
      const sg = new T.BufferGeometry(); const sp = [];
      for (let k = 0; k < 500; k++) { const a = r() * 6.28, e = 0.15 + r() * 1.2, R = 900; sp.push(Math.cos(a) * Math.cos(e) * R, Math.sin(e) * R, Math.sin(a) * Math.cos(e) * R); }
      sg.setAttribute('position', new T.Float32BufferAttribute(sp, 3));
      const stars = new T.Points(sg, new T.PointsMaterial({ color: 0xffffff, size: 2, fog: false }));
      scene.userData.stars = stars; scene.add(stars);
    } else if (theme === 'sky') {
      for (let k = 0; k < 70; k++) {
        const c = cloud(r);
        c.position.set(b.minx - 300 + r() * (b.maxx - b.minx + 600), b.miny - 60 + r() * 120 - (r() < 0.5 ? 50 : 0), b.minz - 300 + r() * (b.maxz - b.minz + 600));
        scene.add(c);
      }
      for (let k = 0; k < 10; k++) {
        const isl = island(r);
        isl.position.set(b.minx - 200 + r() * (b.maxx - b.minx + 400), b.miny - 40 - r() * 60, b.minz - 200 + r() * (b.maxz - b.minz + 400));
        scene.add(isl);
      }
      const sea = new T.Mesh(new T.PlaneGeometry(6000, 6000), new T.MeshBasicMaterial({ color: 0xdff1ff }));
      sea.rotation.x = -Math.PI / 2; sea.position.y = b.miny - 160; scene.add(sea);
    }
    scene.userData.gates = gates;
    scene.userData.theme = th;
    return scene;
  }

  // ---------- balls ----------
  const BODIES = [
    { id: 'none', name: 'No hat' }, { id: 'cone', name: 'Party hat' }, { id: 'crown', name: 'Crown' }, { id: 'cap', name: 'Cap' },
    { id: 'horns', name: 'Horns' }, { id: 'prop', name: 'Propeller' }, { id: 'tophat', name: 'Top hat' }
  ];
  const PAINTS = ['#ff3e3e', '#ff8a1f', '#ffd23f', '#3fd46a', '#18c7c2', '#2d7dff', '#7a4dff', '#ff4fa0', '#ffffff', '#2b2d3a', '#8a5a35', '#b7f34a'];
  const WHEELS = ['#ffd23f', '#3fd46a', '#ff3e3e', '#2d7dff', '#ffffff', '#1d1f27', '#ff4fa0'];
  const FRAMES = ['#ffffff'];
  const PATTERNS = [{ id: 'solid', name: 'Solid' }, { id: 'stripe', name: 'Stripe' }, { id: 'twotone', name: 'Two-tone' }, { id: 'dots', name: 'Dots' }, { id: 'swirl', name: 'Swirl' }, { id: 'face', name: 'Face' }];

  function makeCar(design, ghost) {
    design = Object.assign({ body: 'none', paint: '#ff3e3e', accent: '#ffffff', wheel: '#ffd23f', pattern: 'stripe' }, design || {});
    const R = SIM.BALL_R;
    const outer = new T.Group();
    const mat = (c) => ghost ? new T.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.4, depthWrite: false })
      : new T.MeshLambertMaterial({ color: c, flatShading: true });
    // the ball: a sphere with its pattern painted on a texture
    const geo = new T.SphereGeometry(R, 40, 26);
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128;
    const x = cv.getContext('2d');
    x.fillStyle = design.paint; x.fillRect(0, 0, 256, 128);
    x.fillStyle = design.accent;
    const pat = design.pattern;
    if (pat === 'stripe') x.fillRect(0, 50, 256, 28);
    else if (pat === 'twotone') x.fillRect(0, 0, 256, 64);
    else if (pat === 'dots') { for (let k = 0; k < 6; k++) for (let j = 0; j < 3; j++) { x.beginPath(); x.ellipse(k * 43 + (j % 2) * 21 + 10, 26 + j * 38, 11, 9, 0, 0, 7); x.fill(); } }
    else if (pat === 'swirl') { x.lineWidth = 16; x.strokeStyle = design.accent; x.beginPath(); for (let u = 0; u <= 256; u += 4) x.lineTo(u, 64 + Math.sin(u / 256 * Math.PI * 4) * 34); x.stroke(); }
    else if (pat === 'face') {
      x.fillStyle = '#16171d'; for (const ex of [52, 76]) { x.beginPath(); x.ellipse(ex, 50, 6, 10, 0, 0, 7); x.fill(); }
      x.strokeStyle = design.accent; x.lineWidth = 6; x.beginPath(); x.arc(64, 64, 22, 0.25 * Math.PI, 0.75 * Math.PI); x.stroke();
    }
    const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace;
    const bm = ghost ? new T.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.4, depthWrite: false })
      : new T.MeshPhongMaterial({ map: tex, shininess: 60, specular: 0x444444 });
    const body = new T.Mesh(geo, bm);
    outer.add(body);
    // hat stays upright and faces the way the ball rolls
    const hat = new T.Group(); hat.position.y = R * 0.92; outer.add(hat);
    const hc = mat(design.wheel), hd = mat('#16171d');
    const add = (g, m, x, y, z) => { const o = new T.Mesh(g, m); o.position.set(x || 0, y || 0, z || 0); hat.add(o); return o; };
    const kind = design.body;
    if (kind === 'cone') { add(new T.ConeGeometry(0.38, 0.9, 10), hc, 0, 0.42); add(new T.SphereGeometry(0.11, 8, 6), mat('#ffffff'), 0, 0.9); }
    else if (kind === 'crown') {
      add(new T.CylinderGeometry(0.42, 0.42, 0.28, 10, 1, true), hc, 0, 0.12);
      for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; add(new T.ConeGeometry(0.1, 0.28, 4), hc, Math.cos(a) * 0.38, 0.38, Math.sin(a) * 0.38); }
    } else if (kind === 'cap') { add(new T.SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), hc, 0, -0.08); add(new T.BoxGeometry(0.62, 0.05, 0.45), hc, 0, -0.06, 0.55); }
    else if (kind === 'horns') { for (const sd of [-1, 1]) { const o = add(new T.ConeGeometry(0.13, 0.55, 8), hc, sd * 0.38, 0.12); o.rotation.z = -sd * 0.5; } }
    else if (kind === 'prop') {
      add(new T.SphereGeometry(0.42, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), hc, 0, -0.1);
      add(new T.CylinderGeometry(0.03, 0.03, 0.3, 6), hd, 0, 0.35);
      const blade = add(new T.BoxGeometry(1.0, 0.03, 0.12), mat('#ff3e3e'), 0, 0.5); hat.userData.spin = blade;
    } else if (kind === 'tophat') { add(new T.CylinderGeometry(0.55, 0.55, 0.05, 14), hd, 0, 0); add(new T.CylinderGeometry(0.34, 0.36, 0.6, 14), hd, 0, 0.3); add(new T.CylinderGeometry(0.365, 0.365, 0.1, 14), hc, 0, 0.1); }
    outer.userData.body = body; outer.userData.hat = hat; outer.userData.wheels = [];
    if (!ghost) {
      const sh = new T.Mesh(new T.CircleGeometry(1.0, 14), new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }));
      sh.rotation.x = -Math.PI / 2;
      outer.userData.shadow = sh;
    }
    return outer;
  }

  root.RENDER = { THEMES, buildLevel, makeCar, BODIES, PAINTS, WHEELS, FRAMES, PATTERNS };
})(this);
