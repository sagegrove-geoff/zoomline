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
      while (i < N - 1 && (tr.fl[i] & F_GAP || tr.fl[i + 3] & F_GAP)) i++;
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
  const SURF = {
    road: { acc: 19, max: 120, grip: 15, corn: 90 },
    boost: { acc: 19, max: 140, grip: 15, corn: 90 },
    ice: { acc: 14, max: 120, grip: 5, corn: 40 },
    grass: { acc: 10, max: 30, grip: 8, corn: 50 }
  };

  const START = 26;
  function newCar(tr, idx) {
    idx = idx || START;
    return {
      x: tr.px[idx], y: tr.py[idx], z: tr.pz[idx], h: tr.hd[idx], vx: 0, vz: 0, vy: 0,
      idx, grounded: true, surf: 'road', cp: 0, steps: 0, finished: false, lastCp: idx, lat: 0,
      fallen: false, pitch: 0, roll: 0, steerVis: 0, cpTimes: []
    };
  }
  function respawn(tr, car) {
    const idx = car.lastCp;
    car.x = tr.px[idx]; car.y = tr.py[idx] + 0.5; car.z = tr.pz[idx]; car.h = tr.hd[idx];
    car.vx = car.vz = car.vy = 0; car.r = 0; car.steerVis = 0; car.idx = idx; car.grounded = false; car.fallen = false;
  }

  // input: {up, down, left, right, hb}  steer: -1 left .. +1 right (analog ok)
  function step(tr, car, inp) {
    if (car.finished) return;
    car.steps++;
    const S = SURF[car.surf] || SURF.road;
    const steerIn = clamp((inp.right ? 1 : 0) - (inp.left ? 1 : 0) + (inp.steer || 0), -1, 1);
    // steering wheel eases toward the input (keyboard smoothing)
    car.steerVis += clamp(steerIn - car.steerVis, -DT * 7, DT * 7);
    const steer = car.steerVis;
    // Bicycle-model car: front and rear tyres make sideways grip from their slip angle,
    // capped by friction. Grip turns the car without scrubbing much speed; when the rear
    // tyres run out of grip the tail slides out (drift).
    const A = 1.25, Bk = 1.35, INERT = 1.5;
    let h = car.h;
    let fx = Math.sin(h), fz = Math.cos(h), lx = Math.cos(h), lz = -Math.sin(h);
    let u = car.vx * fx + car.vz * fz;   // forward speed
    let v = car.vx * lx + car.vz * lz;   // sideways speed (left +)
    let r = car.r || 0;                  // yaw rate (left +)
    const sub = 4, dt = DT / sub;
    for (let k = 0; k < sub; k++) {
      let Fx = 0;
      if (car.grounded) {
        if (inp.up) Fx += S.acc - 0.0016 * u * Math.abs(u) - (u > S.max ? 6 : 0);
        else Fx -= 0.0016 * u * Math.abs(u) + Math.sign(u) * Math.min(Math.abs(u) / dt, 2.5);
        if (inp.down) Fx -= u > 0.5 ? 40 : (u > -15 ? 16 : 0);
        if (car.surf === 'boost') Fx += 22;
      }
      const au = Math.abs(u);
      const maxSteer = 0.55 / (1 + au / 22);
      const d = -steer * maxSteer;
      if (car.grounded) {
        if (au < 3) {
          // kinematic at very low speed: no slip
          r = u * Math.tan(d) / (A + Bk);
          v *= 0.8;
        } else {
          const us = Math.max(au, 3) * Math.sign(u || 1);
          const af = Math.atan2(v + A * r, Math.abs(us)) - d * Math.sign(us);
          const ar = Math.atan2(v - Bk * r, Math.abs(us));
          const capF = S.grip * 1.0, capR = S.grip * (inp.hb ? 0.35 : 0.96);
          const Fyf = clamp(-S.corn * af, -capF, capF);
          const Fyr = clamp(-S.corn * ar, -capR, capR);
          const cd = Math.cos(d), sd = Math.sin(d);
          const dv = Fyf * cd + Fyr - u * r;
          const dr = (A * Fyf * cd - Bk * Fyr) / INERT;
          const du = Fx - Fyf * sd * 0.5 + v * r;
          v += dv * dt; r += dr * dt; u += du * dt;
          r *= 1 - 0.6 * dt; // yaw damping
        }
        if (au < 3) u += Fx * dt;
      } else {
        r += (-steer * 1.2 - r) * 2 * dt; // a little air control
      }
      h += r * dt;
      fx = Math.sin(h); fz = Math.cos(h); lx = Math.cos(h); lz = -Math.sin(h);
    }
    car.vx = fx * u + lx * v; car.vz = fz * u + lz * v;
    car.r = r;
    car.drift = Math.abs(u) > 15 ? clamp(Math.abs(Math.atan2(v, Math.abs(u))) * 4 - 0.3, 0, 1) : 0;
    car.h = h;
    const ox = car.x, oz = car.z;
    car.x += car.vx * DT; car.z += car.vz * DT;

    // vertical
    const prevY = car.y;
    let pred = car.y + car.vy * DT - 0.5 * GRAV * DT * DT;
    let idx = nearest(tr, car.x, car.y, car.z, car.idx, 14);
    car.idx = idx;
    const ri = roadInfo(tr, car.x, car.z, idx);
    car.lat = ri.lat;
    const fl = tr.fl[idx];
    // barriers along both edges (none over jump gaps)
    const lim = tr.hw + 0.1;
    if (Math.abs(ri.lat) > lim && !(fl & F_GAP) && car.y > ri.ry - 1.5 && car.y < ri.ry + 2.2 && Math.abs(ri.lat) < tr.hw + 4) {
      const hh = tr.hd[idx];
      const rx = -Math.cos(hh), rz = Math.sin(hh); // right vector
      const side = Math.sign(ri.lat);
      const push = Math.abs(ri.lat) - lim;
      car.x -= rx * side * push; car.z -= rz * side * push;
      const vn = (car.vx * rx + car.vz * rz) * side;
      if (vn > 0) {
        car.vx -= rx * side * vn * 1.3; car.vz -= rz * side * vn * 1.3;
        car.vx *= 0.985; car.vz *= 0.985;
        car.r = (car.r || 0) * 0.4;
        car.wallHit = Math.max(car.wallHit || 0, vn);
      }
      ri.lat = side * lim; car.lat = ri.lat;
    }
    let ground, surf;
    const onRoad = Math.abs(ri.lat) <= tr.hw + 1.4 && !(fl & F_GAP) && ri.ry <= car.y + 1.6;
    if (onRoad) {
      ground = ri.ry;
      surf = fl & F_BOOST ? 'boost' : fl & F_ICE ? 'ice' : 'road';
    } else {
      ground = terrainHeight(tr, car.x, car.z);
      surf = tr.def.theme === 'frost' ? 'grass' : 'grass';
      if (ground > car.y + 2.5) { // hit a wall of terrain: bounce back
        car.x = ox; car.z = oz; car.vx *= -0.3; car.vz *= -0.3;
        ground = terrainHeight(tr, car.x, car.z);
        if (ground > car.y + 2.5) ground = car.y;
      }
    }
    const snap = car.grounded && car.vy < 6 && pred - ground < 0.45;
    if (pred <= ground || snap) {
      const wasAir = !car.grounded;
      let vy = (ground - prevY) / DT;
      if (vy > 14 || ground - prevY > 0.6) vy = 0; // a step up, not a ramp
      if (wasAir) vy = Math.min(vy, 0);
      car.y = ground;
      car.vy = vy;
      car.grounded = true;
      car.surf = surf;
    } else {
      car.y = pred;
      car.vy -= GRAV * DT;
      car.grounded = false;
    }
    // visuals
    const spv = Math.hypot(car.vx, car.vz) + 0.1;
    car.pitch += (Math.atan2(car.vy, spv) * (car.grounded ? 1 : 0.6) - car.pitch) * 0.2;

    // falling out
    const floor = tr.grid ? -12 + Math.min(0, tr.bounds.miny) : tr.bounds.miny - 30;
    if (car.y < floor || car.y < ri.ry - 7 || Math.abs(ri.lat) > 170) { respawn(tr, car); car.fallen = true; car.falls = (car.falls || 0) + 1; return; }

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
  }

  // ---------- bot ----------
  function botInput(tr, car, skill) {
    const sp = Math.hypot(car.vx, car.vz);
    const look = Math.round(6 + sp * 0.35);
    const ti = Math.min(tr.N - 1, car.idx + look);
    const tx = tr.px[ti], tz = tr.pz[ti];
    const want = Math.atan2(tx - car.x, tz - car.z);
    let da = want - car.h;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    // lateral correction
    const steer = clamp(-da * 2.6 + (car.r || 0) * 0.15, -1, 1);
    // target speed from upcoming curvature
    let vmax = 80;
    const horizon = Math.round(10 + sp * 1.9);
    const grip = skill.grip || 1;
    for (let k = 4; k < horizon; k += 3) {
      const i = Math.min(tr.N - 2, car.idx + k);
      const i2 = Math.min(tr.N - 1, i + 6);
      let dh = Math.abs(tr.hd[i2] - tr.hd[i]) / 6;
      if (dh < 1e-4) continue;
      const R = 1 / dh;
      // max speed where our turn rate allows radius R
      let v = Math.min(110, Math.sqrt(R * 22 * grip));
      const ice = tr.fl[i] & F_ICE ? 0.55 : 1;
      v *= ice * skill.k;
      // braking distance
      const dist = k;
      const allowed = Math.sqrt(v * v + 2 * 32 * dist);
      vmax = Math.min(vmax, allowed);
    }
    const cap = 115 * Math.sqrt(skill.k);
    const inp = { steer, up: sp < Math.min(vmax, cap), down: sp > vmax + 2.5 };
    return inp;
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
      if (car.fallen) { falls++; car.fallen = false; }
    }
    ghostPush(ghost, car);
    return { steps: car.steps, finished: car.finished, ghost, falls, cpTimes: car.cpTimes };
  }

  function ghostPush(g, car) {
    g.push(Math.round(car.x * 20) / 20, Math.round(car.y * 20) / 20, Math.round(car.z * 20) / 20,
      Math.round(car.h * 1000) / 1000);
  }
  // sample ghost at a step count (recorded every 2 steps)
  function ghostAt(g, steps, out) {
    const n = g.length / 4;
    let f = steps / 2;
    if (f >= n - 1) f = n - 1.0001;
    if (f < 0) f = 0;
    const i = Math.floor(f), t = f - i;
    const a = i * 4, b = Math.min(n - 1, i + 1) * 4;
    out.x = g[a] + (g[b] - g[a]) * t;
    out.y = g[a + 1] + (g[b + 1] - g[a + 1]) * t;
    out.z = g[a + 2] + (g[b + 2] - g[a + 2]) * t;
    let dh = g[b + 3] - g[a + 3];
    while (dh > Math.PI) dh -= 2 * Math.PI;
    while (dh < -Math.PI) dh += 2 * Math.PI;
    out.h = g[a + 3] + dh * t;
    out.done = steps / 2 >= n - 1;
    return out;
  }

  const api = { START, DT, TRACKS, buildTrack, newCar, step, respawn, botInput, runBot, ghostPush, ghostAt,
    terrainHeight, gridSample, rng, F_GAP, F_BOOST, F_ICE, nearestGlobal, roadInfo };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SIM = api;
})(this);
