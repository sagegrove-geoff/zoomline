// Zoomline simulation: tracks, physics, bot driver. Pure JS, no rendering.
(function (root) {
  'use strict';
  const DT = 1 / 60;
  const GRAV = 26;

  // ---------- seeded random ----------
  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function smooth(t) { return t * t * (3 - 2 * t); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  // ---------- track definitions ----------
  // Commands: ['S', len, opts] straight, ['L'|'R', degrees, radius, opts] arc.
  // opts: y (height at end), gap, boost, ice
  const TRACKS = [
    {
      id: 'meadow', name: 'Sunny Meadows', blurb: 'Rolling hills and easy curves. Learn the ropes.',
      theme: 'meadow', width: 16, hills: 30, seed: 11,
      cmds: [
        ['S', 70], ['R', 60, 60], ['S', 50, { y: 3 }], ['L', 100, 45], ['S', 40],
        ['L', 50, 70, { y: 6 }], ['S', 70, { y: 2 }], ['R', 130, 50], ['S', 60, { y: 0 }],
        ['L', 80, 55], ['S', 40, { boost: 1 }], ['S', 50], ['R', 60, 80], ['S', 90]
      ]
    },
    {
      id: 'canyon', name: 'Canyon Run', blurb: 'Red rock hairpins and a jump over the river.',
      theme: 'canyon', width: 15, hills: 70, seed: 22,
      cmds: [
        ['S', 60], ['L', 90, 38], ['S', 50], ['R', 160, 26], ['S', 40],
        ['S', 40], ['S', 36, { y: 5, ramp: 1 }], ['S', 22, { y: 1, gap: 1 }], ['S', 60, { y: 0 }],
        ['L', 70, 45], ['S', 40], ['R', 90, 30], ['L', 90, 30], ['S', 50, { boost: 1 }],
        ['S', 30], ['R', 70, 50], ['L', 40, 60], ['S', 80]
      ]
    },
    {
      id: 'frost', name: 'Frosty Peaks', blurb: 'Climb the mountain. Watch out for ice!',
      theme: 'frost', width: 15, hills: 90, seed: 33,
      cmds: [
        ['S', 60, { y: 6 }], ['L', 80, 50, { y: 14 }], ['S', 50], ['R', 110, 40, { ice: 1 }],
        ['S', 60, { y: 22 }], ['R', 60, 50], ['S', 30, { y: 22 }], ['S', 40, { y: 28, ramp: 1 }], ['S', 24, { y: 21, gap: 1 }],
        ['S', 70, { y: 14 }], ['L', 120, 36, { ice: 1 }], ['S', 50, { y: 8, boost: 1 }],
        ['R', 90, 34], ['L', 60, 50, { y: 4 }], ['S', 40], ['R', 40, 80, { y: 0 }], ['S', 80]
      ]
    },
    {
      id: 'city', name: 'Neon City', blurb: 'Night streets, sharp corners and a highway leap.',
      theme: 'city', width: 14, hills: 0, seed: 44,
      cmds: [
        ['S', 80], ['R', 90, 18], ['S', 60], ['L', 90, 18], ['S', 40, { boost: 1 }], ['S', 40],
        ['L', 90, 22], ['S', 50, { y: 8 }], ['S', 40, { y: 14, ramp: 1 }], ['S', 24, { y: 8, gap: 1 }],
        ['S', 50, { y: 0 }], ['R', 90, 20], ['S', 50], ['R', 90, 20], ['L', 90, 24],
        ['S', 40, { boost: 1 }], ['S', 30], ['L', 90, 30], ['S', 60], ['R', 45, 40], ['S', 80]
      ]
    },
    {
      id: 'sky', name: 'Sky Rails', blurb: 'A road in the clouds. Fall off and you drop!',
      theme: 'sky', width: 13, hills: 0, seed: 55, noGround: true,
      cmds: [
        ['S', 60], ['L', 90, 45, { y: 6 }], ['S', 40, { boost: 1 }], ['S', 40],
        ['S', 36, { y: 11, ramp: 1 }], ['S', 22, { y: 5, gap: 1 }], ['S', 80, { y: 0 }], ['R', 180, 36],
        ['S', 50, { y: -6 }], ['L', 90, 34], ['S', 30, { boost: 1 }], ['S', 40],
        ['S', 40, { y: -1, ramp: 1 }], ['S', 22, { y: -7, gap: 1 }], ['S', 80, { y: -8 }],
        ['R', 120, 34, { y: -2 }], ['L', 120, 34, { y: 4 }], ['S', 40, { boost: 1 }], ['S', 40],
        ['S', 40, { y: 9, ramp: 1 }], ['S', 24, { y: 3, gap: 1 }], ['S', 70, { y: 2 }],
        ['L', 70, 50], ['S', 90]
      ]
    }
  ];

  const F_GAP = 1, F_BOOST = 2, F_ICE = 4, F_RAMP = 8;

  function buildTrack(def) {
    const px = [], py = [], pz = [], hd = [], fl = [];
    let x = 0, z = 0, y = 0, h = 0;
    const push = (f) => { px.push(x); py.push(y); pz.push(z); hd.push(h); fl.push(f); };
    push(0);
    for (const c of [['S', 17]].concat(def.cmds)) {
      const kind = c[0];
      const o = (kind === 'S' ? c[2] : c[3]) || {};
      const f = (o.gap ? F_GAP : 0) | (o.boost ? F_BOOST : 0) | (o.ice ? F_ICE : 0) | (o.ramp ? F_RAMP : 0);
      const y0 = y, y1 = o.y !== undefined ? o.y : y;
      let len, rad = 0, sign = 0;
      const SC = def.scale || 1.5;
      if (kind === 'S') len = c[1] * SC;
      else { rad = c[2] * SC; len = Math.abs(c[1]) * Math.PI / 180 * rad; sign = kind === 'L' ? 1 : -1; }
      const n = Math.max(1, Math.round(len));
      const step = len / n;
      for (let i = 1; i <= n; i++) {
        if (sign) h += sign * step / rad;
        x += Math.sin(h) * step; z += Math.cos(h) * step;
        const t = i / n;
        y = (o.gap || o.ramp) ? y0 + (y1 - y0) * t : y0 + (y1 - y0) * smooth(t);
        push(f);
      }
    }
    const N = px.length;
    // smooth heights except around ramps and gaps so crests don't launch the car
    const lock = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (fl[i] & (F_GAP | F_RAMP)) for (let k = -2; k <= 2; k++) if (i + k >= 0 && i + k < N) lock[i + k] = 1;
    for (let pass = 0; pass < 3; pass++) {
      const src = py.slice();
      for (let i = 0; i < N; i++) {
        if (lock[i]) continue;
        let sum = 0, cnt = 0;
        for (let k = -18; k <= 18; k++) { const j = i + k; if (j >= 0 && j < N) { sum += src[j]; cnt++; } }
        py[i] = sum / cnt;
      }
    }
    const tr = {
      def, N, px: Float32Array.from(px), py: Float32Array.from(py), pz: Float32Array.from(pz),
      hd: Float32Array.from(hd), fl: Uint8Array.from(fl), hw: def.width / 2
    };
    // smooth gap flags: sample i is gap if both neighbours in a gap command
    // checkpoints at roughly 1/4, 2/4, 3/4 avoiding gaps
    const cps = [];
    const nCp = 3;
    for (let k = 1; k <= nCp; k++) {
      let i = Math.round(N * k / (nCp + 1));
      const nearGap = (i) => { for (let k = -10; k <= 10; k++) if (tr.fl[clamp(i + k, 0, N - 1)] & F_GAP) return true; return false; };
      while (i < N - 1 && nearGap(i)) i++;
      cps.push(i);
    }
    tr.cps = cps;
    tr.finish = N - 6;
    // bounds
    let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9, miny = 1e9;
    for (let i = 0; i < N; i++) {
      minx = Math.min(minx, px[i]); maxx = Math.max(maxx, px[i]);
      minz = Math.min(minz, pz[i]); maxz = Math.max(maxz, pz[i]);
      miny = Math.min(miny, py[i]);
    }
    tr.bounds = { minx, maxx, minz, maxz, miny };
    buildTerrain(tr);
    return tr;
  }

  // Terrain heightfield following the road and rising into hills further away.
  function noise2(r) {
    const waves = [];
    for (let i = 0; i < 6; i++) waves.push([r() * 6.28, (0.004 + r() * 0.012), r() * 6.28, r()]);
    return function (x, z) {
      let s = 0;
      for (const w of waves) {
        const a = w[0];
        s += Math.sin((x * Math.cos(a) + z * Math.sin(a)) * w[1] * (1 + w[3]) + w[2]);
      }
      return s / waves.length * 0.5 + 0.5;
    };
  }
  function buildTerrain(tr) {
    tr.grid = null; return; // every track floats; ground is scenery only
    const M = 160, cell = 6;
    const b = tr.bounds;
    const gx0 = Math.floor((b.minx - M) / cell) * cell, gz0 = Math.floor((b.minz - M) / cell) * cell;
    const nx = Math.ceil((b.maxx + M - gx0) / cell) + 1, nz = Math.ceil((b.maxz + M - gz0) / cell) + 1;
    const H = new Float32Array(nx * nz), D = new Float32Array(nx * nz), P = new Uint8Array(nx * nz);
    const noise = noise2(rng(tr.def.seed));
    const hw = tr.hw;
    // spatial bins of samples for speed
    const B = 30, bins = new Map();
    for (let i = 0; i < tr.N; i += 2) {
      const k = Math.floor(tr.px[i] / B) + ',' + Math.floor(tr.pz[i] / B);
      if (!bins.has(k)) bins.set(k, []);
      bins.get(k).push(i);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = gx0 + i * cell, z = gz0 + j * cell;
      let best = 1e12, bi = 0, pit = false;
      const R = 5;
      const cx = Math.floor(x / B), cz = Math.floor(z / B);
      const near = [];
      for (let a = -R; a <= R; a++) for (let c = -R; c <= R; c++) {
        const list = bins.get((cx + a) + ',' + (cz + c));
        if (!list) continue;
        for (const s of list) {
          const dx = tr.px[s] - x, dz = tr.pz[s] - z, d2 = dx * dx + dz * dz;
          if (d2 < best) { best = d2; bi = s; }
          if (d2 < (hw + 22) * (hw + 22)) near.push(s);
          if ((tr.fl[s] & F_GAP) && d2 < (hw + 16) * (hw + 16)) pit = true;
        }
      }
      const d = best < 1e12 ? Math.sqrt(best) : 999;
      let base = best < 1e12 ? tr.py[bi] : 0;
      for (const s of near) if (Math.abs(s - bi) > 60 && tr.py[s] < base - 3) base = tr.py[s];
      const k = smooth(clamp((d - hw - 18) / 110, 0, 1));
      let hgt = base - 0.25 + k * (tr.def.hills * noise(x, z) + (tr.def.hills ? 4 : 0));
      if (pit) { hgt = Math.min(base, 0) - 18; P[j * nx + i] = 1; }
      H[j * nx + i] = hgt; D[j * nx + i] = d;
    }
    tr.grid = { x0: gx0, z0: gz0, nx, nz, cell, H, D, P };
  }
  function gridSample(g, arr, x, z) {
    const fx = (x - g.x0) / g.cell, fz = (z - g.z0) / g.cell;
    const i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= g.nx - 1 || j >= g.nz - 1) return null;
    const u = fx - i, v = fz - j, n = g.nx;
    // match the triangle split used by the renderer (diagonal from (i,j+1) to (i+1,j))
    const a = arr[j * n + i], b = arr[j * n + i + 1], c = arr[(j + 1) * n + i], d = arr[(j + 1) * n + i + 1];
    if (u + v <= 1) return a + (b - a) * u + (c - a) * v;
    return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  function terrainHeight(tr, x, z) {
    if (!tr.grid) return -1e9;
    const g = tr.grid;
    const fx = Math.round((x - g.x0) / g.cell), fz = Math.round((z - g.z0) / g.cell);
    if (fx >= 0 && fz >= 0 && fx < g.nx && fz < g.nz && g.P[fz * g.nx + fx]) {
      // inside a pit: allow falling
      const h = gridSample(g, g.H, x, z);
      return h === null ? -1e9 : h;
    }
    const h = gridSample(g, g.H, x, z);
    return h === null ? -1e9 : h;
  }

  // ---------- road query ----------
  // returns {i, lat, along, roadY, onRoad, flags}
  function nearest(tr, x, y, z, i0, win) {
    let best = 1e18, bi = i0;
    const a = Math.max(0, i0 - win), b = Math.min(tr.N - 1, i0 + win);
    for (let i = a; i <= b; i++) {
      const dx = x - tr.px[i], dz = z - tr.pz[i];
      let dy = tr.py[i] - y;
      dy = dy > 0 ? dy * 3 : -dy * 0.5;
      const d = dx * dx + dz * dz + dy * dy;
      if (d < best) { best = d; bi = i; }
    }
    return bi;
  }
  function nearestGlobal(tr, x, y, z) {
    return nearest(tr, x, y, z, 0, tr.N);
  }
  function roadInfo(tr, x, z, i) {
    const h = tr.hd[i];
    const fx = Math.sin(h), fz = Math.cos(h);
    const dx = x - tr.px[i], dz = z - tr.pz[i];
    const along = dx * fx + dz * fz;
    const lat = dx * -fx * 0 + (dx * -Math.cos(h) + dz * Math.sin(h)); // right = (-cos h, sin h)
    let j = i + (along >= 0 ? 1 : -1);
    j = clamp(j, 0, tr.N - 1);
    const t = Math.min(1, Math.abs(along));
    const ry = tr.py[i] + (tr.py[j] - tr.py[i]) * t;
    return { lat, along, ry };
  }

  // ---------- car physics ----------
  // v5: a real rigid-body car on raycast suspension (cannon-es RaycastVehicle, a port of the
  // Bullet raycast vehicle). The car has four sprung wheels, can pitch, roll, flip, bounce
  // off the barrier walls, and can be rotated in the air.
  function getC() {
    if (root.CANNON) return root.CANNON;
    if (typeof require !== 'undefined') return require('./cannon.cjs.js');
    throw new Error('physics engine missing');
  }
  const START = 26;
  const MASS = 150;
  const RIDE = 0.62;          // chassis centre height above the ground at rest
  const WALL = 1.2;           // barrier inner face, beyond the road half width
  const WH = { r: 0.46, rest: 0.34, fx: 1.0, fz: 1.42, rz: -1.42, cy: 0.06 };
  const TUNE = {
    acc: 19,        // m/s^2 engine
    drag: 0.0016,   // per unit mass, * v^2
    brake: 30,      // m/s^2 braking
    rev: 12,        // reverse accel
    revMax: 14,     // reverse top speed m/s
    boost: 24,      // extra m/s^2 on boost pads
    down: 0.0022,   // downforce per unit mass * v^2 (when wheels touch)
    slip: 3.2,      // tyre friction (multiplied by the wheel load)
    slipIce: 1.15,
    steer: 0.42,    // max wheel angle at rest
    steerFall: 16,  // speed (m/s) where steering halves
    air: 8        // air rotation control
  };

  function surfaceQuad(tr, i, lat, dy) {
    const h = tr.hd[i];
    return [tr.px[i] - Math.cos(h) * lat, tr.py[i] + dy, tr.pz[i] + Math.sin(h) * lat];
  }
  // The engine's built-in triangle lookup is slow for long thin road strips, so each mesh
  // keeps a plain list of triangle boxes and checks those instead (same results, much faster).
  function fastMesh(tm) {
    const n = tm.indices.length / 3, bb = new Float32Array(n * 6), V = tm.vertices, I = tm.indices;
    for (let t = 0; t < n; t++) {
      const o = t * 6;
      bb[o] = bb[o + 1] = bb[o + 2] = 1e9; bb[o + 3] = bb[o + 4] = bb[o + 5] = -1e9;
      for (let j = 0; j < 3; j++) {
        const vi = I[t * 3 + j] * 3;
        for (let a = 0; a < 3; a++) { bb[o + a] = Math.min(bb[o + a], V[vi + a] - 0.01); bb[o + 3 + a] = Math.max(bb[o + 3 + a], V[vi + a] + 0.01); }
      }
    }
    const query = (lx, ly, lz, ux, uy, uz, result) => {
      result.length = 0;
      for (let t = 0; t < n; t++) {
        const o = t * 6;
        if (bb[o] > ux || bb[o + 3] < lx || bb[o + 1] > uy || bb[o + 4] < ly || bb[o + 2] > uz || bb[o + 5] < lz) continue;
        result.push(t);
      }
      return result;
    };
    tm.getTrianglesInAABB = (aabb, result) => query(aabb.lowerBound.x, aabb.lowerBound.y, aabb.lowerBound.z,
      aabb.upperBound.x, aabb.upperBound.y, aabb.upperBound.z, result);
    tm.tree = {
      rayQuery(ray, tf, result) {
        const p = tf.position, f = ray.from, t = ray.to;
        return query(Math.min(f.x, t.x) - p.x, Math.min(f.y, t.y) - p.y, Math.min(f.z, t.z) - p.z,
          Math.max(f.x, t.x) - p.x, Math.max(f.y, t.y) - p.y, Math.max(f.z, t.z) - p.z, result);
      }
    };
    return tm;
  }
  function buildWorld(tr) {
    if (tr.world) return tr.world;
    const C = getC();
    const w = new C.World({ gravity: new C.Vec3(0, -GRAV, 0) });
    w.broadphase = new C.SAPBroadphase(w);
    w.solver.iterations = 10;
    w.defaultContactMaterial.friction = 0.0;
    w.defaultContactMaterial.restitution = 0.0;
    const N = tr.N, W = tr.hw + WALL, CH = 32;
    for (let s = 0; s < N - 1; s += CH) {
      const e = Math.min(N - 1, s + CH);
      const ox = tr.px[s], oy = tr.py[s], oz = tr.pz[s];
      // two meshes per chunk: the road (wheels ride on it) and the barriers (wheels ignore them)
      for (const part of ['road', 'wall']) {
        const V = [], I = [];
        const add = (p) => { V.push(p[0] - ox, p[1] - oy, p[2] - oz); return V.length / 3 - 1; };
        const quad = (a, b, c, d) => {
          // a,b at sample i; c,d at sample i+1. Road faces point up for the wheel rays.
          const ax = V[a * 3], az = V[a * 3 + 2];
          const ux = V[b * 3] - ax, uz = V[b * 3 + 2] - az, vx = V[c * 3] - ax, vz = V[c * 3 + 2] - az;
          if (uz * vx - ux * vz > 0) I.push(a, b, c, b, d, c); else I.push(a, c, b, b, c, d);
        };
        for (let i = s; i < e; i++) {
          if ((tr.fl[i] | tr.fl[i + 1]) & F_GAP) continue;
          if (part === 'road') {
            quad(add(surfaceQuad(tr, i, -W, 0)), add(surfaceQuad(tr, i, W, 0)), add(surfaceQuad(tr, i + 1, -W, 0)), add(surfaceQuad(tr, i + 1, W, 0)));
          } else {
            for (const lat of [-W, W]) {
              const a = add(surfaceQuad(tr, i, lat, -0.7)), b = add(surfaceQuad(tr, i, lat, 1.7));
              const c = add(surfaceQuad(tr, i + 1, lat, -0.7)), d = add(surfaceQuad(tr, i + 1, lat, 1.7));
              I.push(a, b, c, b, d, c);
            }
          }
        }
        if (!I.length) continue;
        const b = new C.Body({ mass: 0, type: C.Body.STATIC, collisionFilterGroup: part === 'road' ? 1 : 2 });
        b.addShape(fastMesh(new C.Trimesh(V, I)));
        b.position.set(ox, oy, oz);
        w.addBody(b);
      }
    }
    // wheel rays only see the road, never the barriers (so cars can't drive up walls)
    const rayOpts = { skipBackfaces: true, collisionFilterMask: 1 };
    w.rayTest = function (from, to, result) { return this.raycastClosest(from, to, rayOpts, result); };
    tr.world = w;
    return w;
  }

  function makeVehicle(tr) {
    const C = getC();
    const w = buildWorld(tr);
    if (tr._veh) { tr._veh.removeFromWorld(w); w.removeBody(tr._veh.chassisBody); tr._veh = null; }
    const ch = new C.Body({ mass: MASS });
    for (const z of [-1.25, 0, 1.25]) ch.addShape(new C.Sphere(0.42), new C.Vec3(0, 0.22, z));
    // bumpers around the wheels so the tyres can't poke through the barriers
    for (const x of [-WH.fx, WH.fx]) for (const z of [WH.fz, WH.rz]) ch.addShape(new C.Sphere(0.3), new C.Vec3(x * 1.05, 0.1, z));
    // a low, wide racing car is much harder to roll over than a ball: raise roll and pitch inertia
    ch.inertia.set(ch.inertia.x * 2.2, ch.inertia.y, ch.inertia.z * 5);
    ch.invInertia.set(1 / ch.inertia.x, 1 / ch.inertia.y, 1 / ch.inertia.z);
    ch.updateInertiaWorld(true);
    ch.angularDamping = 0.25;
    ch.linearDamping = 0;
    ch.allowSleep = false;
    w.addBody(ch);
    const veh = new C.RaycastVehicle({ chassisBody: ch, indexRightAxis: 0, indexUpAxis: 1, indexForwardAxis: 2 });
    const base = {
      radius: WH.r, directionLocal: new C.Vec3(0, -1, 0), suspensionStiffness: 55, suspensionRestLength: WH.rest,
      frictionSlip: TUNE.slip, dampingRelaxation: 4.2, dampingCompression: 6, maxSuspensionForce: 1e6,
      rollInfluence: 0.01, axleLocal: new C.Vec3(-1, 0, 0), maxSuspensionTravel: 0.4,
      customSlidingRotationalSpeed: -30, useCustomSlidingRotationalSpeed: true
    };
    for (const [x, z] of [[-WH.fx, WH.fz], [WH.fx, WH.fz], [-WH.fx, WH.rz], [WH.fx, WH.rz]]) {
      veh.addWheel(Object.assign({}, base, { chassisConnectionPointLocal: new C.Vec3(x, WH.cy, z) }));
    }
    veh.addToWorld(w);
    tr._veh = veh;
    return veh;
  }

  function placeBody(tr, car, idx) {
    const ch = car._veh.chassisBody;
    const h = tr.hd[idx];
    ch.position.set(tr.px[idx], tr.py[idx] + RIDE + 0.05, tr.pz[idx]);
    ch.quaternion.setFromAxisAngle(new (getC().Vec3)(0, 1, 0), h);
    ch.velocity.set(0, 0, 0); ch.angularVelocity.set(0, 0, 0);
    ch.force.set(0, 0, 0); ch.torque.set(0, 0, 0);
    ch.previousPosition.copy(ch.position); ch.interpolatedPosition.copy(ch.position);
    for (const wi of car._veh.wheelInfos) { wi.suspensionLength = WH.rest; wi.deltaRotation = 0; wi.engineForce = 0; wi.brake = 0; }
    readBody(tr, car);
    car.grounded = true; car.contacts = 4; // placed on the road: wheels touch it
  }

  function readBody(tr, car) {
    const ch = car._veh.chassisBody, q = ch.quaternion, p = ch.position;
    // body axes
    const fx = 2 * (q.x * q.z + q.w * q.y), fy = 2 * (q.y * q.z - q.w * q.x), fz = 1 - 2 * (q.x * q.x + q.y * q.y);
    const ux = 2 * (q.x * q.y - q.w * q.z), uy = 1 - 2 * (q.x * q.x + q.z * q.z), uz = 2 * (q.y * q.z + q.w * q.x);
    car.up = uy;
    car.x = p.x - ux * RIDE; car.y = p.y - uy * RIDE; car.z = p.z - uz * RIDE;
    car.h = Math.atan2(fx, fz);
    car.pitch = Math.asin(clamp(fy, -1, 1));
    car.q = car.q || { x: 0, y: 0, z: 0, w: 1 };
    car.q.x = q.x; car.q.y = q.y; car.q.z = q.z; car.q.w = q.w;
    car.vx = ch.velocity.x; car.vy = ch.velocity.y; car.vz = ch.velocity.z;
    car.r = ch.angularVelocity.y;
    const ws = car._veh.wheelInfos;
    let n = 0;
    for (let k = 0; k < 4; k++) { if (ws[k].isInContact) n++; car.wheels[k] = WH.rest - ws[k].suspensionLength - 0.118; }
    car.grounded = n > 0; car.contacts = n;
  }

  function newCar(tr, idx) {
    idx = idx || START;
    const car = {
      x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, vy: 0,
      idx, grounded: true, surf: 'road', cp: 0, steps: 0, finished: false, lastCp: idx, lat: 0,
      fallen: false, pitch: 0, roll: 0, steerVis: 0, cpTimes: [], wheels: [0, 0, 0, 0], flipT: 0, drift: 0
    };
    Object.defineProperty(car, '_veh', { value: makeVehicle(tr), enumerable: false, writable: true });
    placeBody(tr, car, idx);
    return car;
  }
  function respawn(tr, car) {
    const idx = car.lastCp;
    car.idx = idx; car.steerVis = 0; car.fallen = false; car.flipT = 0;
    placeBody(tr, car, idx);
  }

  // input: {up, down, left, right, hb}  steer: -1 left .. +1 right (analog ok)
  function step(tr, car, inp) {
    if (car.finished) return;
    car.steps++;
    const C = getC();
    const veh = car._veh, ch = veh.chassisBody, w = tr.world;
    const steerIn = clamp((inp.right ? 1 : 0) - (inp.left ? 1 : 0) + (inp.steer || 0), -1, 1);
    car.steerVis += clamp(steerIn - car.steerVis, -DT * 8, DT * 8);
    const steer = car.steerVis;
    const q = ch.quaternion;
    const fx = 2 * (q.x * q.z + q.w * q.y), fy = 2 * (q.y * q.z - q.w * q.x), fz = 1 - 2 * (q.x * q.x + q.y * q.y);
    const v = ch.velocity;
    const u = v.x * fx + v.y * fy + v.z * fz;    // forward speed
    const spd = v.length();
    const fl = tr.fl[car.idx];
    const ice = fl & F_ICE, boost = fl & F_BOOST;
    // engine / brakes (force on each wheel touching the ground)
    let acc = 0;
    if (inp.up) acc += TUNE.acc;
    if (inp.down) acc -= u > 1 ? TUNE.brake : (u > -TUNE.revMax ? TUNE.rev : 0);
    if (inp.up && inp.down) acc = u > 1 ? -TUNE.brake * 0.5 : 0;
    if (boost && car.grounded) acc += TUNE.boost;
    // Drive and brake forces push the car at its centre of mass (stable, arcade-style),
    // scaled by how many wheels touch the road. Tyres still give all the cornering grip.
    const nC = car.contacts || 0;
    const F = MASS * acc * nC / 4;
    ch.force.x += fx * F; ch.force.y += fy * F; ch.force.z += fz * F;
    for (let k = 0; k < 4; k++) {
      const wi = veh.wheelInfos[k];
      // rear tyres grip a bit more than the fronts so the car stays stable (no spin-outs)
      wi.frictionSlip = (ice ? TUNE.slipIce : TUNE.slip) * (k < 2 ? 1 : (inp.hb ? 0.45 : 1.25));
      veh.applyEngineForce(0, k);
      veh.setBrake(!inp.up && !inp.down && Math.abs(u) < 1.5 ? 6 : 0, k);
    }
    const sa = -steer * TUNE.steer / (1 + Math.abs(u) / TUNE.steerFall);
    veh.setSteeringValue(sa, 0); veh.setSteeringValue(sa, 1);
    // air drag (and rolling resistance when coasting)
    const dragK = MASS * TUNE.drag * spd;
    ch.force.x -= v.x * dragK; ch.force.y -= v.y * dragK; ch.force.z -= v.z * dragK;
    if (car.grounded && !inp.up && Math.abs(u) > 1.5) {
      const rr = MASS * 1.2 * Math.sign(u);
      ch.force.x -= fx * rr; ch.force.z -= fz * rr;
    }
    // downforce along the car's own down axis keeps it planted at speed
    const ux = 2 * (q.x * q.y - q.w * q.z), uy = 1 - 2 * (q.x * q.x + q.z * q.z), uz = 2 * (q.y * q.z + q.w * q.x);
    if (car.grounded) {
      if (nC >= 2) {
        // tyres on the road resist rolling over (keeps the car flat after bumps and wall hits)
        const bx = 2 * (q.x * q.z + q.w * q.y), by = 2 * (q.y * q.z - q.w * q.x), bz = 1 - 2 * (q.x * q.x + q.y * q.y);
        const av = ch.angularVelocity, roll = av.x * bx + av.y * by + av.z * bz;
        av.x -= bx * roll * 0.25; av.y -= by * roll * 0.25; av.z -= bz * roll * 0.25;
      }
      const df = MASS * TUNE.down * u * u;
      ch.force.x -= ux * df; ch.force.y -= uy * df; ch.force.z -= uz * df;
    } else {
      // air control: W/S pitch the nose, A/D yaw
      const pitchIn = (inp.up ? 1 : 0) - (inp.down ? 1 : 0);
      const lx = 1 - 2 * (q.y * q.y + q.z * q.z), ly = 2 * (q.x * q.y + q.w * q.z), lz = 2 * (q.x * q.z - q.w * q.y);
      const a = TUNE.air * DT;
      const av = ch.angularVelocity;
      av.x += (lx * pitchIn * a) - ux * steerIn * a; av.y += (ly * pitchIn * a) - uy * steerIn * a; av.z += (lz * pitchIn * a) - uz * steerIn * a;
      av.x *= 0.985; av.y *= 0.985; av.z *= 0.985;
    }
    // two physics substeps per frame so fast cars don't pass through walls
    // (the engine clears forces after each substep, so they are re-applied for the second one)
    const sfx = ch.force.x, sfy = ch.force.y, sfz = ch.force.z;
    w.step(DT / 2);
    ch.force.set(sfx, sfy, sfz);
    w.step(DT / 2);
    readBody(tr, car);

    let idx = nearest(tr, car.x, car.y, car.z, car.idx, 14);
    car.idx = idx;
    const ri = roadInfo(tr, car.x, car.z, idx);
    car.lat = ri.lat;
    const fl2 = tr.fl[idx];
    car.surf = fl2 & F_BOOST ? 'boost' : fl2 & F_ICE ? 'ice' : 'road';
    // safety net: if the car somehow got through a barrier while level with it, put it back
    const lim = tr.hw + WALL - 0.3;
    if (Math.abs(ri.lat) > lim && Math.abs(ri.lat) < tr.hw + 5 && !(fl2 & F_GAP) && car.y > ri.ry - 0.8 && car.y < ri.ry + 1.0) {
      const hh = tr.hd[idx], rx = -Math.cos(hh), rz = Math.sin(hh), side = Math.sign(ri.lat);
      const push = Math.abs(ri.lat) - lim;
      ch.position.x -= rx * side * push; ch.position.z -= rz * side * push;
      const vn = (v.x * rx + v.z * rz) * side;
      if (vn > 0) { v.x -= rx * side * vn * 1.3; v.z -= rz * side * vn * 1.3; }
      readBody(tr, car);
    }
    // sideways slide amount for skid marks
    const sp2 = Math.hypot(car.vx, car.vz);
    if (sp2 > 12 && car.grounded) {
      const slip = Math.abs(Math.sin(Math.atan2(car.vx, car.vz) - car.h));
      car.drift = clamp(slip * 5 - 0.35, 0, 1);
    } else car.drift = 0;
    // wall hit strength (for sounds)
    const dv = Math.hypot(car.vx - (car._pvx || car.vx), car.vz - (car._pvz || car.vz));
    if (dv > 4) car.wallHit = dv;
    car._pvx = car.vx; car._pvz = car.vz;

    // upside down and stuck: put it back on the road
    if (car.up < 0.3 && sp2 < 6) car.flipT++; else car.flipT = 0;
    // falling out
    if (car.y < ri.ry - 10 || Math.abs(ri.lat) > 170 || car.flipT > 90 || car.y < tr.bounds.miny - 40) {
      respawn(tr, car); car.fallen = true; car.falls = (car.falls || 0) + 1; return;
    }
    // checkpoints
    if (car.cp < tr.cps.length) {
      const c = tr.cps[car.cp];
      if (idx >= c && idx <= c + 25 && Math.abs(ri.lat) < tr.hw + 4) {
        car.cp++; car.lastCp = c; car.cpTimes.push(car.steps);
        car.cpEvent = car.cp;
      }
    } else if (idx >= tr.finish && Math.abs(ri.lat) < tr.hw + 4) {
      car.finished = true;
    }
    void C;
  }

  // ---------- bot ----------
  function botInput(tr, car, skill) {
    const sp = Math.hypot(car.vx, car.vz);
    if (!car.grounded) {
      // keep the car level in the air
      return { steer: 0, up: car.pitch > 0.12, down: car.pitch < -0.18 };
    }
    const look = Math.round(5 + sp * 0.3);
    const ti = Math.min(tr.N - 1, car.idx + look);
    const tx = tr.px[ti], tz = tr.pz[ti];
    const want = Math.atan2(tx - car.x, tz - car.z);
    let da = want - car.h;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    const steer = clamp(-da * 2.4 + (car.r || 0) * 0.3, -1, 1);
    // target speed from upcoming curvature
    let vmax = 200;
    const horizon = Math.round(10 + sp * 1.8);
    const k = skill.k;
    for (let j = 4; j < horizon; j += 3) {
      const i = Math.min(tr.N - 2, car.idx + j);
      const i2 = Math.min(tr.N - 1, i + 6);
      const dh = Math.abs(tr.hd[i2] - tr.hd[i]) / 6;
      if (dh < 1e-4) continue;
      const R = 1 / dh;
      const ice = tr.fl[i] & F_ICE;
      let v = Math.sqrt(R * (ice ? 11 : 52));
      v *= k;
      const allowed = Math.sqrt(v * v + 2 * 26 * j);
      vmax = Math.min(vmax, allowed);
    }
    const cap = 112 * Math.sqrt(k);
    return { steer, up: sp < Math.min(vmax, cap), down: sp > vmax + 3 };
  }

  function botStuck(tr, car) {
    // a bot that has stopped dead (wedged on a wall) goes back to its checkpoint
    if (Math.hypot(car.vx, car.vz) < 2) car.stuckT = (car.stuckT || 0) + 1; else car.stuckT = 0;
    if (car.stuckT > 120) { car.stuckT = 0; respawn(tr, car); car.fallen = true; car.falls = (car.falls || 0) + 1; }
  }
  function runBot(tr, skill, maxSteps) {
    const car = newCar(tr);
    const ghost = [];
    maxSteps = maxSteps || 60 * 240;
    let falls = 0;
    while (!car.finished && car.steps < maxSteps) {
      const inp = botInput(tr, car, skill);
      if (car.steps % 2 === 0) ghostPush(ghost, car);
      step(tr, car, inp);
      botStuck(tr, car);
      if (car.fallen) { falls++; car.fallen = false; }
    }
    ghostPush(ghost, car);
    return { steps: car.steps, finished: car.finished, ghost, falls, cpTimes: car.cpTimes };
  }

  // ghost frame: x, y, z, qx, qy, qz, qw (recorded every 2 steps)
  const GS = 7;
  function ghostPush(g, car) {
    const q = car.q || { x: 0, y: Math.sin(car.h / 2), z: 0, w: Math.cos(car.h / 2) };
    g.push(Math.round(car.x * 50) / 50, Math.round(car.y * 50) / 50, Math.round(car.z * 50) / 50,
      Math.round(q.x * 1000) / 1000, Math.round(q.y * 1000) / 1000, Math.round(q.z * 1000) / 1000, Math.round(q.w * 1000) / 1000);
  }
  function ghostAt(g, steps, out) {
    const n = g.length / GS;
    let f = steps / 2;
    if (f >= n - 1) f = n - 1.0001;
    if (f < 0) f = 0;
    const i = Math.floor(f), t = f - i;
    const a = i * GS, b = Math.min(n - 1, i + 1) * GS;
    out.x = g[a] + (g[b] - g[a]) * t;
    out.y = g[a + 1] + (g[b + 1] - g[a + 1]) * t;
    out.z = g[a + 2] + (g[b + 2] - g[a + 2]) * t;
    let s = g[a + 3] * g[b + 3] + g[a + 4] * g[b + 4] + g[a + 5] * g[b + 5] + g[a + 6] * g[b + 6] < 0 ? -1 : 1;
    let qx = g[a + 3] + (s * g[b + 3] - g[a + 3]) * t, qy = g[a + 4] + (s * g[b + 4] - g[a + 4]) * t;
    let qz = g[a + 5] + (s * g[b + 5] - g[a + 5]) * t, qw = g[a + 6] + (s * g[b + 6] - g[a + 6]) * t;
    const m = Math.hypot(qx, qy, qz, qw) || 1;
    out.q = { x: qx / m, y: qy / m, z: qz / m, w: qw / m };
    const q = out.q;
    out.h = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
    out.done = steps / 2 >= n - 1;
    return out;
  }

  const api = { botStuck, START, DT, TRACKS, buildTrack, buildWorld, newCar, step, respawn, botInput, runBot, ghostPush, ghostAt, GS, TUNE, WH, RIDE,
    terrainHeight, gridSample, rng, F_GAP, F_BOOST, F_ICE, nearestGlobal, roadInfo };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SIM = api;
})(this);
