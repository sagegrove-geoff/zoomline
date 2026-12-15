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
    }
    // end caps at gaps
    for (let i = 1; i < N; i++) {
      const g0 = tr.fl[i - 1] & SIM.F_GAP, g1 = tr.fl[i] & SIM.F_GAP;
      if (g0 === g1) continue;
      const k = g1 ? i - 1 : i;
      const a = P(k, -hw - 1.2, 0.18), b = P(k, hw + 1.2, 0.18), c = P(k, -hw - 1.2, -1.4), d = P(k, hw + 1.2, -1.4);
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
    if (tr.grid) scene.add(buildTerrain(tr, th, r));
    // pillars under raised road / for pits water
    const pillarM = lam(th.under);
    for (let i = 0; i < tr.N; i += 14) {
      if (tr.fl[i] & SIM.F_GAP) continue;
      const base = tr.grid ? SIM.terrainHeight(tr, tr.px[i], tr.pz[i]) : tr.py[i] - 30;
      const hgt = tr.py[i] - 1.4 - base;
      if (hgt > 2.5) {
        const p = new T.Mesh(new T.BoxGeometry(3, hgt, 3), pillarM);
        p.position.set(tr.px[i], base + hgt / 2, tr.pz[i]); p.rotation.y = tr.hd[i];
        if (!tr.grid) { p.material = lam(th.under, { transparent: true, opacity: 0.0 }); continue; }
        scene.add(p);
      }
    }
    // pit fill (water / void)
    if (tr.grid) {
      for (let i = 0; i < tr.N; i++) {
        if ((tr.fl[i] & SIM.F_GAP) && !(tr.fl[i - 1] & SIM.F_GAP)) {
          let j = i; while (j < tr.N && (tr.fl[j] & SIM.F_GAP)) j++;
          const mid = Math.floor((i + j) / 2);
          const len = j - i + 40;
          const water = new T.Mesh(new T.PlaneGeometry(tr.hw * 2 + 40, len),
            new T.MeshLambertMaterial({ color: th.pit, emissive: th.pit, emissiveIntensity: 0.25 }));
          water.rotation.x = -Math.PI / 2; water.rotation.z = tr.hd[mid];
          const base = Math.min(tr.py[i - 1], tr.py[j]);
          water.position.set(tr.px[mid], Math.min(base, 0) - 9, tr.pz[mid]);
          scene.add(water);
        }
      }
    }
    // gates
    const gates = [];
    scene.add(gate(tr, 4, 'start', th));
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
    const place = (count, make, minD, maxD) => {
      let tries = 0, n = 0;
      while (n < count && tries < count * 20) {
        tries++;
        const x = b.minx - 150 + r() * (b.maxx - b.minx + 300), z = b.minz - 150 + r() * (b.maxz - b.minz + 300);
        let d = 999, y = 0;
        if (tr.grid) {
          d = SIM.gridSample(tr.grid, tr.grid.D, x, z); if (d === null) continue;
          y = SIM.terrainHeight(tr, x, z);
          const fx = Math.round((x - tr.grid.x0) / tr.grid.cell), fz = Math.round((z - tr.grid.z0) / tr.grid.cell);
          if (tr.grid.P[fz * tr.grid.nx + fx]) continue;
        }
        if (d < minD || d > maxD) continue;
        const o = make(); o.position.set(x, y, z); o.rotation.y = r() * 6; scene.add(o); n++;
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
      for (let i = 10; i < tr.N; i += 30) {
        if (tr.fl[i] & SIM.F_GAP) continue;
        for (const s of [-1, 1]) {
          const l = streetLight(); const h = tr.hd[i], off = s * (hw + 4);
          l.position.set(tr.px[i] - Math.cos(h) * off, tr.py[i], tr.pz[i] + Math.sin(h) * off); scene.add(l);
        }
      }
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
    { id: 'racer', name: 'Racer' }, { id: 'wedge', name: 'Wedge' }, { id: 'buggy', name: 'Buggy' },
    { id: 'truck', name: 'Monster' }, { id: 'classic', name: 'Classic' }
  ];
  const PAINTS = ['#ff3e3e', '#ff8a1f', '#ffd23f', '#3fd46a', '#18c7c2', '#2d7dff', '#7a4dff', '#ff4fa0', '#ffffff', '#2b2d3a', '#8a5a35', '#b7f34a'];
  const WHEELS = ['#1d1f27', '#ffffff', '#ffd23f', '#ff3e3e', '#2d7dff'];

  function makeCar(design, ghost) {
    design = Object.assign({ body: 'racer', paint: '#ff3e3e', accent: '#ffffff', wheel: '#1d1f27', number: 7 }, design || {});
    const g = new T.Group();
    const mat = (c) => ghost ? new T.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.38, depthWrite: false })
      : new T.MeshLambertMaterial({ color: c, flatShading: true });
    const paint = mat(design.paint), accent = mat(design.accent), dark = mat('#1a1c26'), glass = mat('#7fd3ff'),
      wheelM = mat('#16171d'), rim = mat(design.wheel), light = mat('#fff6c2'), tail = mat('#ff3030');
    const box = (w, h, d, m, x, y, z) => { const b = new T.Mesh(new T.BoxGeometry(w, h, d), m); b.position.set(x, y, z); g.add(b); return b; };
    const wheels = [];
    const wheel = (x, y, z, r, w) => {
      const wg = new T.Group();
      const t = new T.Mesh(new T.CylinderGeometry(r, r, w, 8), wheelM); t.rotation.z = Math.PI / 2; wg.add(t);
      const c = new T.Mesh(new T.CylinderGeometry(r * 0.55, r * 0.55, w + 0.04, 6), rim); c.rotation.z = Math.PI / 2; wg.add(c);
      wg.position.set(x, y, z); g.add(wg); wheels.push(wg);
    };
    const b = design.body;
    if (b === 'racer') {
      box(2.0, 0.5, 4.3, paint, 0, 0.55, 0);
      box(1.3, 0.45, 1.6, glass, 0, 0.98, -0.2);
      box(1.9, 0.12, 0.8, accent, 0, 1.25, -1.95); box(0.15, 0.5, 0.3, dark, -0.7, 1.0, -1.95); box(0.15, 0.5, 0.3, dark, 0.7, 1.0, -1.95);
      box(0.5, 0.52, 4.32, accent, 0, 0.56, 0);
      box(2.1, 0.2, 0.5, dark, 0, 0.35, 2.15);
      box(0.4, 0.15, 0.1, light, -0.6, 0.62, 2.16); box(0.4, 0.15, 0.1, light, 0.6, 0.62, 2.16);
      box(0.4, 0.15, 0.1, tail, -0.6, 0.62, -2.16); box(0.4, 0.15, 0.1, tail, 0.6, 0.62, -2.16);
      for (const [x, z] of [[-1.05, 1.35], [1.05, 1.35], [-1.05, -1.35], [1.05, -1.35]]) wheel(x, 0.42, z, 0.42, 0.45);
    } else if (b === 'wedge') {
      const geo = new T.BufferGeometry();
      const v = [ // wedge prism
        -1, 0.3, 2.3, 1, 0.3, 2.3, -1, 0.3, -2.1, 1, 0.3, -2.1, -1, 1.15, -2.1, 1, 1.15, -2.1, -0.9, 0.45, 2.3, 0.9, 0.45, 2.3];
      const idx = [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 6, 4, 7, 7, 4, 5, 0, 6, 1, 1, 6, 7, 0, 2, 4, 0, 4, 6, 1, 7, 5, 1, 5, 3];
      geo.setAttribute('position', new T.Float32BufferAttribute(v, 3)); geo.setIndex(idx);
      const ng = geo.toNonIndexed(); ng.computeVertexNormals();
      const m = new T.Mesh(ng, paint); m.material.side = T.DoubleSide; g.add(m);
      box(1.1, 0.3, 1.2, glass, 0, 1.0, -0.9);
      box(2.1, 0.1, 0.3, accent, 0, 0.5, 2.1);
      box(2.2, 0.1, 0.6, accent, 0, 1.3, -2.0);
      box(0.6, 0.12, 0.1, light, -0.55, 0.42, 2.33); box(0.6, 0.12, 0.1, light, 0.55, 0.42, 2.33);
      box(1.8, 0.15, 0.1, tail, 0, 0.9, -2.12);
      for (const [x, z] of [[-1.05, 1.4], [1.05, 1.4], [-1.05, -1.3], [1.05, -1.3]]) wheel(x, 0.42, z, 0.42, 0.42);
    } else if (b === 'buggy') {
      box(1.4, 0.35, 3.4, paint, 0, 0.75, 0);
      box(1.2, 0.3, 1.0, accent, 0, 1.0, 1.2);
      for (const x of [-0.6, 0.6]) { box(0.12, 1.1, 0.12, dark, x, 1.45, -0.4); box(0.12, 0.12, 1.4, dark, x, 2.0, -0.1); box(0.12, 1.1, 0.12, dark, x, 1.45, 0.6); }
      box(1.32, 0.12, 0.12, dark, 0, 2.0, -0.8); box(1.32, 0.12, 0.12, dark, 0, 2.0, 0.6);
      box(0.7, 0.6, 0.7, mat('#444'), 0, 1.15, -1.3);
      box(0.3, 0.15, 0.1, light, -0.4, 0.85, 1.72); box(0.3, 0.15, 0.1, light, 0.4, 0.85, 1.72);
      for (const [x, z] of [[-1.15, 1.25], [1.15, 1.25], [-1.2, -1.25], [1.2, -1.25]]) wheel(x, 0.6, z, 0.6, 0.6);
    } else if (b === 'truck') {
      box(2.1, 0.8, 4.0, paint, 0, 1.6, 0);
      box(1.9, 0.75, 1.8, paint, 0, 2.35, -0.2);
      box(1.92, 0.5, 1.4, glass, 0, 2.4, -0.15);
      box(2.2, 0.25, 4.1, accent, 0, 1.25, 0);
      box(1.0, 0.2, 0.15, light, 0, 2.8, 0.7);
      box(0.5, 0.25, 0.1, light, -0.65, 1.7, 2.02); box(0.5, 0.25, 0.1, light, 0.65, 1.7, 2.02);
      box(0.5, 0.25, 0.1, tail, -0.65, 1.7, -2.02); box(0.5, 0.25, 0.1, tail, 0.65, 1.7, -2.02);
      for (const [x, z] of [[-1.2, 1.35], [1.2, 1.35], [-1.2, -1.35], [1.2, -1.35]]) wheel(x, 0.85, z, 0.85, 0.75);
    } else { // classic
      box(1.9, 0.6, 4.4, paint, 0, 0.7, 0);
      box(1.6, 0.6, 2.0, paint, 0, 1.3, -0.3);
      box(1.62, 0.42, 1.7, glass, 0, 1.32, -0.3);
      box(1.95, 0.12, 4.45, accent, 0, 0.82, 0);
      box(1.92, 0.2, 0.25, mat('#d8dbe2'), 0, 0.5, 2.25); box(1.92, 0.2, 0.25, mat('#d8dbe2'), 0, 0.5, -2.25);
      box(0.35, 0.3, 0.1, light, -0.6, 0.85, 2.21); box(0.35, 0.3, 0.1, light, 0.6, 0.85, 2.21);
      box(0.3, 0.2, 0.1, tail, -0.7, 0.85, -2.21); box(0.3, 0.2, 0.1, tail, 0.7, 0.85, -2.21);
      for (const [x, z] of [[-0.95, 1.4], [0.95, 1.4], [-0.95, -1.4], [0.95, -1.4]]) wheel(x, 0.45, z, 0.45, 0.4);
    }
    // number decal on roof / side
    if (!ghost && design.number !== undefined && design.number !== null && design.number !== '') {
      const c = document.createElement('canvas'); c.width = 64; c.height = 64;
      const x = c.getContext('2d');
      x.fillStyle = '#ffffff'; x.beginPath(); x.arc(32, 32, 30, 0, 7); x.fill();
      x.fillStyle = '#111'; x.font = '900 38px Arial Black, Arial'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(String(design.number).slice(0, 2), 32, 35);
      const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
      const dm = new T.MeshBasicMaterial({ map: tex, transparent: true });
      const top = { racer: 0.81, wedge: 0.92, buggy: 0.94, truck: 2.01, classic: 1.01 }[b];
      const zz = { racer: 1.2, wedge: 0.6, buggy: 0.5, truck: 1.4, classic: 1.4 }[b];
      const d1 = new T.Mesh(new T.PlaneGeometry(0.9, 0.9), dm); d1.rotation.x = -Math.PI / 2; d1.position.set(0, top + 0.01, zz);
      if (b === 'wedge') { d1.rotation.x = -Math.PI / 2 + 0.2; d1.position.y = 0.62; }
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

  root.RENDER = { THEMES, buildLevel, makeCar, BODIES, PAINTS, WHEELS };
})(this);
