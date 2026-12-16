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
  function buildRoad(tr, th) {
    const pos = [], cols = [];
    const N = tr.N, hw = tr.hw;
    const C = (c) => col(c);
    const roadC = C(th.road), lineC = C(th.line), boostA = C(0xff8a1f), boostB = C(0xffd23f),
      iceC = C(th.ice || 0x9fdcff), cA = C(th.curb[0]), cB = C(th.curb[1]), under = C(th.under);
    const sideDark = C(th.under).multiplyScalar(0.8);
    const wallC = C(th.wall || 0x2b2e3b), wallTop = C(th.wallTop || 0x4a4e60);
    function P(i, off, dy) {
      const h = tr.hd[i];
      return [tr.px[i] - Math.cos(h) * off, tr.py[i] + dy, tr.pz[i] + Math.sin(h) * off];
    }
    function quad(a, b, c, d, color) { // a-b at i, c-d at i+1 ; a,c left
      pos.push(...a, ...c, ...b, ...b, ...c, ...d);
      for (let k = 0; k < 6; k++) cols.push(color.r, color.g, color.b);
    }
    for (let i = 0; i < N - 1; i++) {
      if ((tr.fl[i] & SIM.F_GAP) || (tr.fl[i + 1] & SIM.F_GAP)) continue;
      const f = tr.fl[i];
      let surf = roadC;
      if (f & SIM.F_BOOST) surf = (Math.floor(i / 3) % 2) ? boostA : boostB;
      else if (f & SIM.F_ICE) surf = iceC;
      const curb = (Math.floor(i / 3) % 2) ? cA : cB;
      const y = 0.06;
      // surface: left curb, road, right curb (curbs slightly raised)
      quad(P(i, -hw - 1.2, y + 0.12), P(i, -hw, y + 0.12), P(i + 1, -hw - 1.2, y + 0.12), P(i + 1, -hw, y + 0.12), curb);
      quad(P(i, -hw, y), P(i, hw, y), P(i + 1, -hw, y), P(i + 1, hw, y), surf);
      quad(P(i, hw, y + 0.12), P(i, hw + 1.2, y + 0.12), P(i + 1, hw, y + 0.12), P(i + 1, hw + 1.2, y + 0.12), curb);
      // dashed centre line
      if (!(f & (SIM.F_BOOST | SIM.F_ICE)) && (i % 8) < 4)
        quad(P(i, -0.25, y + 0.02), P(i, 0.25, y + 0.02), P(i + 1, -0.25, y + 0.02), P(i + 1, 0.25, y + 0.02), lineC);
      // sides and underside
      const dep = -1.4;
      quad(P(i, -hw - 1.2, dep), P(i, -hw - 1.2, y + 0.12), P(i + 1, -hw - 1.2, dep), P(i + 1, -hw - 1.2, y + 0.12), sideDark);
      quad(P(i, hw + 1.2, y + 0.12), P(i, hw + 1.2, dep), P(i + 1, hw + 1.2, y + 0.12), P(i + 1, hw + 1.2, dep), sideDark);
      quad(P(i, hw + 1.2, dep), P(i, -hw - 1.2, dep), P(i + 1, hw + 1.2, dep), P(i + 1, -hw - 1.2, dep), under);
      // barriers
      for (const sd of [-1, 1]) {
        const o1 = sd * (hw + 1.2), o2 = sd * (hw + 1.7), top = y + 1.15;
        quad(P(i, o1, y + 0.12), P(i, o1, top), P(i + 1, o1, y + 0.12), P(i + 1, o1, top), wallC);
        quad(P(i, o1, top), P(i, o2, top), P(i + 1, o1, top), P(i + 1, o2, top), wallTop);
        quad(P(i, o2, top), P(i, o2, dep), P(i + 1, o2, top), P(i + 1, o2, dep), sideDark);
      }
    }
    // end caps at gaps
    for (let i = 1; i < N; i++) {
      const g0 = tr.fl[i - 1] & SIM.F_GAP, g1 = tr.fl[i] & SIM.F_GAP;
      if (g0 === g1) continue;
      const k = g1 ? i - 1 : i;
      const a = P(k, -hw - 1.7, 0.18), b = P(k, hw + 1.7, 0.18), c = P(k, -hw - 1.7, -1.4), d = P(k, hw + 1.7, -1.4);
      pos.push(...a, ...b, ...c, ...b, ...d, ...c, ...a, ...c, ...b, ...b, ...c, ...d);
      for (let q = 0; q < 12; q++) cols.push(sideDark.r, sideDark.g, sideDark.b);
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
    const hw = tr.hw + 1.6;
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
        const hgt = tr.py[i] - 1.4 - groundY;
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
    const hw = tr.hw;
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

  // ---------- cars ----------
  const BODIES = [
    { id: 'open', name: 'Open-wheel' }, { id: 'gt', name: 'Sports' }, { id: 'racer', name: 'Racer' }, { id: 'wedge', name: 'Wedge' }, { id: 'buggy', name: 'Buggy' },
    { id: 'truck', name: 'Monster' }, { id: 'classic', name: 'Classic' }
  ];
  const PAINTS = ['#ff3e3e', '#ff8a1f', '#ffd23f', '#3fd46a', '#18c7c2', '#2d7dff', '#7a4dff', '#ff4fa0', '#ffffff', '#2b2d3a', '#8a5a35', '#b7f34a'];
  const WHEELS = ['#d8dbe2', '#1d1f27', '#ffffff', '#ffd23f', '#ff3e3e', '#2d7dff', '#ff8a1f'];
  const FRAMES = ['#1a1c26', '#3a3d4a', '#ffffff', '#d8dbe2', '#ff3e3e', '#ffd23f', '#2d7dff'];
  const PATTERNS = [{ id: 'solid', name: 'Solid' }, { id: 'stripe', name: 'Stripe' }, { id: 'twotone', name: 'Two-tone' }, { id: 'side', name: 'Side lines' }];

  function makeCar(design, ghost) {
    design = Object.assign({ body: 'open', paint: '#ff3e3e', accent: '#ffffff', wheel: '#d8dbe2', frame: '#1a1c26', pattern: 'stripe', number: 7 }, design || {});
    const g = new T.Group();
    const mat = (c) => ghost ? new T.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.38, depthWrite: false })
      : new T.MeshLambertMaterial({ color: c, flatShading: true });
    const paint = mat(design.paint), accent = mat(design.accent), dark = mat(design.frame || '#1a1c26'), glass = mat('#7fd3ff'),
      wheelM = mat('#16171d'), rim = mat(design.wheel), light = mat('#fff6c2'), tail = mat('#ff3030');
    const box = (w, h, d, m, x, y, z) => { const b = new T.Mesh(new T.BoxGeometry(w, h, d), m); b.position.set(x, y, z); g.add(b); return b; };
    const wheels = [];
    const wheel = (x, y, z, r, w) => {
      const wg = new T.Group();
      const t = new T.Mesh(new T.CylinderGeometry(r, r, w, 12), wheelM); t.rotation.z = Math.PI / 2; wg.add(t);
      const c = new T.Mesh(new T.CylinderGeometry(r * 0.62, r * 0.62, w + 0.02, 10), rim); c.rotation.z = Math.PI / 2; wg.add(c);
      if (!ghost) {
        const hub = new T.Mesh(new T.CylinderGeometry(r * 0.16, r * 0.16, w + 0.06, 6), wheelM); hub.rotation.z = Math.PI / 2; wg.add(hub);
        for (let k = 0; k < 5; k++) {
          const sp = new T.Mesh(new T.BoxGeometry(w + 0.04, r * 0.09, r * 0.5), wheelM);
          sp.position.set(0, Math.cos(k * Math.PI * 2 / 5) * r * 0.36, Math.sin(k * Math.PI * 2 / 5) * r * 0.36);
          sp.rotation.x = k * Math.PI * 2 / 5 - Math.PI / 2; wg.add(sp);
        }
      }
      wg.position.set(x, y, z); g.add(wg); wheels.push(wg);
    };
    const b = design.body;
    const loft = (secs, m) => { // each section: [z, halfWidthBottom, halfWidthTop, yBottom, yTop]
      const pos = [];
      const P = (sc, i) => [[-sc[1], sc[3], sc[0]], [sc[1], sc[3], sc[0]], [sc[2], sc[4], sc[0]], [-sc[2], sc[4], sc[0]]][i];
      const q = (A, B, C, D) => pos.push(...A, ...B, ...C, ...A, ...C, ...D);
      for (let k = 0; k < secs.length - 1; k++) for (let i = 0; i < 4; i++)
        q(P(secs[k], i), P(secs[k], (i + 1) % 4), P(secs[k + 1], (i + 1) % 4), P(secs[k + 1], i));
      for (const sc of [secs[0], secs[secs.length - 1]]) q(P(sc, 0), P(sc, 1), P(sc, 2), P(sc, 3));
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      geo.computeVertexNormals();
      const mm = m.clone(); mm.side = T.DoubleSide;
      const mesh = new T.Mesh(geo, mm); g.add(mesh); return mesh;
    };
    const spoiler = (z, y, w) => {
      box(w, 0.1, 0.55, accent, 0, y, z);
      box(0.12, y - 0.6, 0.25, dark, -w * 0.32, (y + 0.6) / 2, z + 0.05); box(0.12, y - 0.6, 0.25, dark, w * 0.32, (y + 0.6) / 2, z + 0.05);
      box(0.08, 0.35, 0.6, accent, -w / 2, y + 0.08, z); box(0.08, 0.35, 0.6, accent, w / 2, y + 0.08, z);
    };
    const lights = (zf, zb, y, x) => {
      box(0.42, 0.12, 0.06, light, -x, y, zf); box(0.42, 0.12, 0.06, light, x, y, zf);
      box(0.42, 0.12, 0.06, tail, -x, y, zb); box(0.42, 0.12, 0.06, tail, x, y, zb);
    };
    let wr = 0.42, wx = 0.98, wz = [1.4, -1.35], wy = 0.42, ww = 0.42;
    if (b === 'open') {
      // Low open-wheel wedge: long tapered body, side pods, white top stripe, exposed wheels
      const body = [[-2.15, .55, .45, .30, .62], [-1.6, .62, .52, .26, .78], [-0.6, .62, .5, .24, .8], [0.4, .5, .36, .24, .62], [1.4, .34, .22, .26, .46], [2.3, .16, .08, .28, .34]];
      loft(body, paint);
      loft([[-0.95, .9, .82, .26, .56], [0.35, .9, .82, .26, .52], [0.85, .55, .5, .28, .42]], design.pattern === 'twotone' ? accent : paint);
      loft([[-0.8, .3, .2, .76, .9], [0.05, .28, .13, .68, .82], [0.32, .2, .05, .63, .66]], mat('#1b2433'));
      if (design.pattern !== 'solid' && design.pattern !== 'twotone') {
        loft(body.map((q) => [q[0], .13, .13, q[4] + 0.004, q[4] + 0.022]), accent);
      }
      if (design.pattern === 'side') { box(0.04, 0.07, 1.6, accent, -0.91, 0.45, -0.2); box(0.04, 0.07, 1.6, accent, 0.91, 0.45, -0.2); }
      if (design.pattern === 'twotone') loft(body.map((q) => [q[0], .13, .13, q[4] + 0.004, q[4] + 0.022]), paint);
      box(1.15, 0.05, 0.28, dark, 0, 0.64, -2.12);            // small rear lip
      box(0.9, 0.12, 0.05, dark, 0, 0.36, -2.17);              // diffuser
      box(0.36, 0.08, 0.05, tail, 0, 0.5, -2.17);
      // suspension arms out to each wheel
      for (const z of [1.42, -1.42]) for (const sd of [-1, 1]) {
        box(0.5, 0.04, 0.06, dark, sd * 0.76, 0.52, z + 0.1); box(0.5, 0.04, 0.06, dark, sd * 0.76, 0.4, z - 0.1);
      }
      wr = 0.46; wy = 0.46; wx = 1.0; wz = [1.42, -1.42]; ww = 0.48;
    } else if (b === 'gt') {
      const body = [[-2.25, .98, .9, .32, .82], [-1.7, 1.02, .94, .28, .86], [-0.2, 1.02, .95, .26, .8], [1.2, 1.0, .9, .26, .66], [2.0, .9, .72, .3, .5], [2.35, .75, .55, .34, .42]];
      loft(body, paint);
      loft([[-1.35, .78, .5, .84, 1.14], [-0.6, .84, .6, .8, 1.3], [0.45, .82, .56, .78, 1.22], [1.05, .78, .6, .66, .7]], glass);
      loft([[-0.62, .6, .57, 1.28, 1.33], [0.38, .58, .55, 1.2, 1.25]], paint);
      const pat = design.pattern;
      if (pat === 'stripe') {
        loft(body.map((q) => [q[0] + (q[0] < 0 ? -0.01 : 0.01), .3, .3, q[4] + 0.005, q[4] + 0.02]), accent);
        loft([[-0.63, .3, .3, 1.33, 1.345], [0.39, .3, .3, 1.25, 1.265]], accent);
      } else if (pat === 'twotone') {
        loft(body.map((q) => [q[0] + (q[0] < 0 ? -0.01 : 0.01), q[1] + 0.015, q[1] + 0.02, q[3] - 0.01, q[3] + 0.26]), accent);
      } else if (pat === 'side') {
        box(0.06, 0.16, 3.9, accent, -1.02, 0.6, 0.05); box(0.06, 0.16, 3.9, accent, 1.02, 0.6, 0.05);
        box(0.06, 0.08, 3.6, accent, -1.02, 0.45, 0.05); box(0.06, 0.08, 3.6, accent, 1.02, 0.45, 0.05);
      }
      // frame parts: splitter, diffuser, skirts, mirrors, ducktail
      box(1.6, 0.08, 0.3, dark, 0, 0.3, 2.32); box(1.9, 0.18, 0.2, dark, 0, 0.33, -2.3);
      box(0.08, 0.14, 2.4, dark, -1.04, 0.33, 0); box(0.08, 0.14, 2.4, dark, 1.04, 0.33, 0);
      box(0.25, 0.12, 0.12, dark, -0.98, 0.95, 0.7); box(0.25, 0.12, 0.12, dark, 0.98, 0.95, 0.7);
      box(1.85, 0.08, 0.4, dark, 0, 0.93, -2.12);
      box(0.45, 0.1, 0.06, light, -0.55, 0.47, 2.33); box(0.45, 0.1, 0.06, light, 0.55, 0.47, 2.33);
      box(0.55, 0.1, 0.06, tail, -0.55, 0.7, -2.27); box(0.55, 0.1, 0.06, tail, 0.55, 0.7, -2.27);
      box(0.14, 0.14, 0.2, mat('#9aa0ad'), -0.45, 0.33, -2.42); box(0.14, 0.14, 0.2, mat('#9aa0ad'), 0.45, 0.33, -2.42);
      wr = 0.44; wy = 0.44; wx = 1.0; wz = [1.45, -1.45]; ww = 0.4;
    } else if (b === 'racer') {
      loft([[-2.2, .95, .85, .3, .78], [-1.4, 1.0, .9, .25, .82], [0.4, 1.0, .88, .25, .72], [1.5, .85, .6, .28, .55], [2.3, .55, .3, .32, .42]], paint);
      loft([[-1.1, .7, .42, .76, 1.16], [-0.2, .72, .45, .72, 1.18], [0.65, .66, .26, .68, .74]], glass);
      loft([[-2.21, .2, .2, .79, .8], [0.4, .2, .2, .73, .74], [1.5, .2, .18, .56, .57], [2.31, .16, .12, .43, .44]], accent);
      spoiler(-2.0, 1.2, 2.0); lights(2.31, -2.21, 0.4, 0.3);
      box(0.08, 0.16, 3.0, accent, -1.0, 0.36, 0); box(0.08, 0.16, 3.0, accent, 1.0, 0.36, 0);
    } else if (b === 'wedge') {
      loft([[-2.2, 1.0, .9, .3, .95], [-1.0, 1.05, .92, .25, .95], [0.6, 1.0, .8, .25, .6], [2.3, .8, .5, .28, .34]], paint);
      loft([[-1.3, .7, .36, .93, 1.22], [-0.3, .72, .42, .88, 1.24], [0.7, .64, .3, .6, .64]], glass);
      box(2.12, 0.1, 0.12, accent, 0, 0.36, 2.25); box(2.0, 0.12, 0.08, tail, 0, 0.78, -2.21);
      box(0.08, 0.25, 3.6, accent, -1.04, 0.45, 0); box(0.08, 0.25, 3.6, accent, 1.04, 0.45, 0);
      box(0.5, 0.1, 0.06, light, -0.55, 0.36, 2.31); box(0.5, 0.1, 0.06, light, 0.55, 0.36, 2.31);
      wx = 1.02;
    } else if (b === 'buggy') {
      loft([[-1.7, .72, .6, .55, 1.0], [0.9, .75, .55, .5, .92], [1.8, .5, .3, .6, .72]], paint);
      loft([[-1.5, .55, .5, .99, 1.12], [0.2, .55, .5, .93, 1.06]], accent);
      for (const x of [-0.6, 0.6]) { box(0.12, 1.1, 0.12, dark, x, 1.5, -0.5); box(0.12, 0.12, 1.4, dark, x, 2.05, -0.2); box(0.12, 1.15, 0.12, dark, x, 1.5, 0.5); }
      box(1.32, 0.12, 0.12, dark, 0, 2.05, -0.9); box(1.32, 0.12, 0.12, dark, 0, 2.05, 0.5);
      box(0.7, 0.5, 0.7, mat('#555'), 0, 1.2, -1.35);
      lights(1.82, -1.72, 0.75, 0.3);
      wr = 0.62; wy = 0.62; wx = 1.15; wz = [1.25, -1.25]; ww = 0.6;
    } else if (b === 'truck') {
      loft([[-2.1, 1.05, 1.0, .95, 1.7], [1.3, 1.05, 1.0, .95, 1.7], [2.15, 1.0, .85, 1.0, 1.5]], paint);
      loft([[-0.7, .95, .78, 1.69, 2.45], [0.5, .95, .78, 1.69, 2.42], [1.05, .92, .74, 1.69, 1.75]], glass);
      loft([[-0.75, .97, .8, 2.3, 2.5], [0.5, .97, .8, 2.28, 2.46]], paint);
      box(2.2, 0.22, 4.3, accent, 0, 1.0, 0);
      box(1.0, 0.18, 0.18, light, 0, 2.55, 0.45);
      lights(2.16, -2.11, 1.45, 0.6);
      wr = 0.85; wy = 0.85; wx = 1.2; wz = [1.35, -1.35]; ww = 0.75;
    } else { // classic
      loft([[-2.25, .92, .85, .35, .9], [-1.6, .95, .9, .32, .95], [1.6, .95, .9, .32, .92], [2.25, .9, .82, .35, .82]], paint);
      loft([[-1.25, .82, .6, .93, 1.5], [0.4, .84, .62, .93, 1.52], [1.0, .82, .7, .9, .96]], glass);
      loft([[-1.3, .84, .62, 1.48, 1.56], [0.4, .86, .64, 1.5, 1.58]], paint);
      box(1.96, 0.1, 4.52, accent, 0, 0.62, 0);
      box(1.9, 0.2, 0.2, mat('#d8dbe2'), 0, 0.4, 2.3); box(1.9, 0.2, 0.2, mat('#d8dbe2'), 0, 0.4, -2.3);
      lights(2.26, -2.26, 0.72, 0.55);
      wx = 0.92;
    }
    for (const z of wz) for (const x of [-wx, wx]) wheel(x, wy, z, wr, ww);
    wheels.sort((p, q) => q.position.z - p.position.z); // front wheels first
    // number decal on roof / side
    if (!ghost && design.number !== undefined && design.number !== null && design.number !== '') {
      const c = document.createElement('canvas'); c.width = 64; c.height = 64;
      const x = c.getContext('2d');
      x.fillStyle = '#ffffff'; x.beginPath(); x.arc(32, 32, 30, 0, 7); x.fill();
      x.fillStyle = '#111'; x.font = '900 38px Arial Black, Arial'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(String(design.number).slice(0, 2), 32, 35);
      const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
      const dm = new T.MeshBasicMaterial({ map: tex, transparent: true });
      const top = { open: 0.775, gt: 0.75, racer: 0.66, wedge: 0.97, buggy: 0.94, truck: 1.62, classic: 0.93 }[b];
      const zz = { open: -1.45, gt: 1.5, racer: 1.0, wedge: -1.7, buggy: 0.6, truck: 1.75, classic: 1.8 }[b];
      const ds = b === 'open' ? 0.62 : 0.9;
      const d1 = new T.Mesh(new T.PlaneGeometry(ds, ds), dm); d1.rotation.x = -Math.PI / 2; d1.position.set(0, top + 0.01, zz);
      g.add(d1);
    }
    g.userData.wheels = wheels;
    const outer = new T.Group(); outer.add(g); outer.userData.body = g; outer.userData.wheels = wheels;
    // blob shadow
    if (!ghost) {
      const sh = new T.Mesh(new T.CircleGeometry(1.5, 12), new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false }));
      sh.rotation.x = -Math.PI / 2; sh.scale.y = 1.6; sh.position.y = 0.08;
      outer.userData.shadow = sh;
    }
    return outer;
  }

  root.RENDER = { THEMES, buildLevel, makeCar, BODIES, PAINTS, WHEELS, FRAMES, PATTERNS };
})(this);
