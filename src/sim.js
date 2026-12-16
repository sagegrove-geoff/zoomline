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
      id: 'meadow', name: 'Sunny Meadows', blurb: 'Rolling hills and swoopy curves. Learn to roll.',
      theme: 'meadow', width: 12, seed: 11,
      cmds: [
        ['S', 50], ['S', 40, { y: -6 }], ['R', 70, 45], ['S', 40, { y: -2 }], ['L', 110, 38, { y: -8 }], ['S', 40],
        ['L', 50, 60, { y: -4 }], ['S', 50, { y: -10 }], ['R', 140, 40, { y: -12 }], ['S', 40, { boost: 1 }],
        ['S', 30, { y: -9 }], ['L', 80, 45], ['S', 40, { y: -16 }], ['R', 60, 60], ['S', 60, { y: -18 }]
      ]
    },
    {
      id: 'canyon', name: 'Canyon Run', blurb: 'Red rock hairpins and a leap over the river.',
      theme: 'canyon', width: 12, seed: 22,
      cmds: [
        ['S', 50, { y: -4 }], ['L', 90, 34], ['S', 40, { y: -8 }], ['R', 170, 24], ['S', 30],
        ['S', 30, { boost: 1 }], ['S', 18, { y: -4, ramp: 1 }], ['S', 11, { y: -10, gap: 1 }], ['S', 50, { y: -12 }],
        ['L', 80, 40], ['S', 30], ['R', 90, 26, { y: -16 }], ['L', 90, 26], ['S', 40, { boost: 1 }],
        ['S', 30, { y: -20 }], ['R', 80, 40], ['L', 50, 50], ['S', 70, { y: -24 }]
      ]
    },
    {
      id: 'frost', name: 'Frosty Peaks', blurb: 'Down the mountain. Watch out for ice!',
      theme: 'frost', width: 12, seed: 33,
      cmds: [
        ['S', 50, { y: -6 }], ['L', 80, 45, { y: -12 }], ['S', 40], ['R', 110, 36, { ice: 1 }],
        ['S', 50, { y: -20 }], ['R', 60, 45], ['S', 30, { boost: 1 }], ['S', 18, { y: -17, ramp: 1 }], ['S', 12, { y: -24, gap: 1 }],
        ['S', 60, { y: -30 }], ['L', 120, 32, { ice: 1 }], ['S', 40, { y: -34, boost: 1 }],
        ['R', 90, 30], ['L', 60, 45, { y: -40 }], ['S', 30], ['R', 40, 70, { y: -42 }], ['S', 70]
      ]
    },
    {
      id: 'city', name: 'Neon City', blurb: 'Night streets, tight corners and a highway leap.',
      theme: 'city', width: 12, seed: 44,
      cmds: [
        ['S', 60], ['R', 90, 20], ['S', 50], ['L', 90, 20], ['S', 30, { boost: 1 }], ['S', 30],
        ['L', 90, 24], ['S', 40, { y: 8 }], ['S', 30, { boost: 1 }], ['S', 18, { y: 12, ramp: 1 }], ['S', 11, { y: 5, gap: 1 }],
        ['S', 40, { y: 0 }], ['R', 90, 22], ['S', 40], ['R', 90, 22], ['L', 90, 26],
        ['S', 30, { boost: 1 }], ['S', 30], ['L', 90, 30], ['S', 50, { y: -6 }], ['R', 45, 40], ['S', 70, { y: -8 }]
      ]
    },
    {
      id: 'sky', name: 'Sky Rails', blurb: 'Open roads in the clouds. Fall off and you drop!',
      theme: 'sky', width: 13, seed: 55,
      cmds: [
        ['S', 50], ['L', 90, 45, { y: -6 }], ['S', 30, { boost: 1 }], ['S', 30, { open: 1 }],
        ['S', 18, { y: -3, ramp: 1, open: 1 }], ['S', 11, { y: -9, gap: 1 }], ['S', 50, { y: -12 }], ['R', 180, 34, { y: -16 }],
        ['S', 40, { y: -20, open: 1 }], ['L', 90, 32], ['S', 30, { boost: 1 }], ['S', 30],
        ['S', 18, { y: -17, ramp: 1 }], ['S', 11, { y: -24, gap: 1 }], ['S', 60, { y: -28, open: 1 }],
        ['R', 120, 34, { y: -32 }], ['L', 120, 34, { y: -36 }], ['S', 30, { boost: 1 }], ['S', 30],
        ['S', 18, { y: -33, ramp: 1 }], ['S', 12, { y: -40, gap: 1 }], ['S', 60, { y: -42, open: 1 }],
        ['L', 70, 50], ['S', 80, { y: -46 }]
      ]
    }
  ];

  const F_GAP = 1, F_BOOST = 2, F_ICE = 4, F_RAMP = 8, F_OPEN = 16;

  function buildTrack(def) {
    const px = [], py = [], pz = [], hd = [], fl = [];
    let x = 0, z = 0, y = 0, h = 0;
    const push = (f) => { px.push(x); py.push(y); pz.push(z); hd.push(h); fl.push(f); };
    push(0);
    for (const c of [['S', 17]].concat(def.cmds)) {
      const kind = c[0];
      const o = (kind === 'S' ? c[2] : c[3]) || {};
      const f = (o.gap ? F_GAP : 0) | (o.boost ? F_BOOST : 0) | (o.ice ? F_ICE : 0) | (o.ramp ? F_RAMP : 0) | (o.open ? F_OPEN : 0);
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
        for (let k = -18; k <= 18; k++) { const j = i + k; if (j >= 0 && j < N && !(fl[j] & F_GAP)) { sum += src[j]; cnt++; } }
        if (cnt) py[i] = sum / cnt;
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

  // ---------- ball physics ----------
  // A rolling ball in a curved channel. The road's cross-section is a flat floor with
  // quarter-pipe walls on both sides (no walls on "open" parts), so the ball can ride up
  // the walls in corners and fly off the edge if it goes over the top.
  const START = 26;
  const BALL_R = 1.0;
  const WALL_R = 3.6;           // radius of the curved side walls
  const RIM = 0.7;              // flat top of the wall
  const TUNE = {
    grav: 22,      // gravity m/s^2
    acc: 20,       // push from the keys on the ground
    air: 7,        // push from the keys in the air
    drag: 0.0135,  // air drag * v^2 (top speed on the flat ~ 38 m/s)
    roll: 0.6,     // rolling resistance m/s^2
    jump: 9.5,     // jump speed
    boost: 34,     // boost pad push
    iceAcc: 0.35,  // push on ice (fraction)
    bounce: 0.28,  // bounciness on hard landings
    wall: 9        // extra slowing while riding up a wall
  };
  const SUB = 4, sdt = DT / SUB;

  function fw(tr) { return tr.hw; }
  function newCar(tr, idx) {
    idx = idx || START;
    const car = {
      x: 0, y: 0, z: 0, h: 0, vx: 0, vy: 0, vz: 0, q: { x: 0, y: 0, z: 0, w: 1 },
      idx, grounded: true, surf: 'road', cp: 0, steps: 0, finished: false, lastCp: idx, lat: 0,
      fallen: false, pitch: 0, steerVis: 0, cpTimes: [], drift: 0, jumpCd: 0, airT: 0, nx: 0, ny: 1, nz: 0
    };
    place(tr, car, idx);
    return car;
  }
  function place(tr, car, idx) {
    car.x = tr.px[idx]; car.y = tr.py[idx] + BALL_R; car.z = tr.pz[idx]; car.h = tr.hd[idx];
    car.vx = car.vy = car.vz = 0; car.idx = idx; car.grounded = true; car.jumpCd = 0; car.airT = 0;
  }
  function respawn(tr, car) {
    car.fallen = false; car.steerVis = 0;
    place(tr, car, car.lastCp);
  }

  // Push the ball out of the channel surface. Returns true if touching.
  const _n = [0, 0, 0];
  function collide(tr, car, i, res) {
    const fl = tr.fl[i];
    if (fl & F_GAP) return false;
    const h = tr.hd[i];
    const fx = Math.sin(h), fz = Math.cos(h), rx = -Math.cos(h), rz = Math.sin(h);
    const dx = car.x - tr.px[i], dz = car.z - tr.pz[i];
    const along = dx * fx + dz * fz;
    let j = clamp(i + (along >= 0 ? 1 : -1), 0, tr.N - 1);
    if (tr.fl[j] & F_GAP) j = i;
    const t = Math.min(1, Math.abs(along));
    const ry = tr.py[i] + (tr.py[j] - tr.py[i]) * t;
    // slope along the track: tilt the local "up"
    const sl = j === i ? 0 : (tr.py[j] - tr.py[i]) * (along >= 0 ? 1 : -1);
    let ux = -sl * fx, uy = 1, uz = -sl * fz;
    const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
    const L = dx * rx + dz * rz;
    const Y = (car.y - ry) * uy;
    const a = Math.abs(L), s = L < 0 ? -1 : 1, F = fw(tr), r = BALL_R;
    const open = fl & F_OPEN;
    let nl = 0, ny = 0, pen = 0;
    if (a <= F || (open && a <= F + WALL_R)) {
      if (Y < r && Y > -1.6) { nl = 0; ny = 1; pen = r - Y; }
    } else if (!open && a <= F + WALL_R + 0.2) {
      // inside the curved wall: centre of the arc at (F, WALL_R)
      const cx = a - F, cy = Y - WALL_R;
      if (cy <= 0) {
        const d = Math.hypot(cx, cy) || 1e-6;
        if (d > WALL_R - r && d < WALL_R + 1.2) { nl = -cx / d; ny = -cy / d; pen = d - (WALL_R - r); }
      } else if (cx > WALL_R - r && cx < WALL_R + 0.3) {
        // vertical lip above the arc
        nl = -1; ny = 0; pen = cx - (WALL_R - r);
      }
    } else if (!open && a <= F + WALL_R + RIM + r) {
      // flat rim on top of the wall
      const top = WALL_R + 0.25;
      if (Y < top + r && Y > top - 0.6) { nl = 0; ny = 1; pen = top + r - Y; }
    }
    if (pen <= 0) return false;
    // lateral normal points back toward the middle on the wall
    const nxw = nl * s * rx + ny * ux, nyw = ny * uy, nzw = nl * s * rz + ny * uz;
    const nn = Math.hypot(nxw, nyw, nzw);
    res[0] = nxw / nn; res[1] = nyw / nn; res[2] = nzw / nn;
    car.x += res[0] * pen; car.y += res[1] * pen; car.z += res[2] * pen;
    return true;
  }

  // input: {up, down, left, right, jump}  or analog {fwd, steer}
  function step(tr, car, inp) {
    if (car.finished) return;
    car.steps++;
    const fwdIn = clamp((inp.up ? 1 : 0) - (inp.down ? 1 : 0) + (inp.fwd || 0), -1, 1);
    const steerIn = clamp((inp.right ? 1 : 0) - (inp.left ? 1 : 0) + (inp.steer || 0), -1, 1);
    car.steerVis += clamp(steerIn - car.steerVis, -DT * 8, DT * 8);
    const fl0 = tr.fl[car.idx];
    const ice = fl0 & F_ICE, boost = fl0 & F_BOOST;
    // the push direction follows the camera heading (which follows the ball)
    const h = car.h, hfx = Math.sin(h), hfz = Math.cos(h), hrx = -Math.cos(h), hrz = Math.sin(h);
    let ax = hfx * fwdIn + hrx * car.steerVis, az = hfz * fwdIn + hrz * car.steerVis;
    const al = Math.hypot(ax, az);
    if (al > 1) { ax /= al; az /= al; }
    if (car.jumpCd > 0) car.jumpCd--;
    if (inp.jump && car.grounded && car.jumpCd === 0) {
      car.vx += car.nx * TUNE.jump; car.vy += car.ny * TUNE.jump; car.vz += car.nz * TUNE.jump;
      car.grounded = false; car.jumpCd = 20; car.jumped = true;
    }
    let touched = false, gn = [0, 1, 0];
    for (let k = 0; k < SUB; k++) {
      const A = car.grounded ? TUNE.acc * (ice ? TUNE.iceAcc : 1) : TUNE.air;
      let px = ax * A, py = 0, pz = az * A;
      if (car.grounded) {
        // keep the push along the surface
        const d = px * car.nx + pz * car.nz;
        px -= car.nx * d; py -= car.ny * d; pz -= car.nz * d;
        if (boost) { const bh = tr.hd[car.idx]; px += Math.sin(bh) * TUNE.boost; pz += Math.cos(bh) * TUNE.boost; }
      }
      const sp = Math.hypot(car.vx, car.vy, car.vz);
      const onWall = car.grounded && car.ny < 0.8;
      const drag = TUNE.drag * sp + (car.grounded && sp > 0.1 ? (TUNE.roll + (onWall ? TUNE.wall : 0)) / sp : 0);
      car.vx += (px - car.vx * drag) * sdt;
      car.vy += (py - car.vy * drag - TUNE.grav) * sdt;
      car.vz += (pz - car.vz * drag) * sdt;
      car.x += car.vx * sdt; car.y += car.vy * sdt; car.z += car.vz * sdt;
      // collide with the channel near the ball (two nearest cross-sections)
      const i = nearest(tr, car.x, car.y, car.z, car.idx, 6);
      car.idx = i;
      let hit = false;
      for (let pass = 0; pass < 2; pass++) {
        if (!collide(tr, car, i, _n)) break;
        hit = true;
        const vn = car.vx * _n[0] + car.vy * _n[1] + car.vz * _n[2];
        if (vn < 0) {
          const e = vn < -7 ? TUNE.bounce : 0;
          car.vx -= (1 + e) * vn * _n[0]; car.vy -= (1 + e) * vn * _n[1]; car.vz -= (1 + e) * vn * _n[2];
          if (vn < -7) car.landHit = Math.max(car.landHit || 0, -vn);
        }
        gn[0] = _n[0]; gn[1] = _n[1]; gn[2] = _n[2];
      }
      if (hit) { touched = true; car.nx = gn[0]; car.ny = gn[1]; car.nz = gn[2]; }
      car.grounded = hit || (car.grounded && k > 0 && touched);
    }
    car.grounded = touched;
    if (!touched) { car.nx = 0; car.ny = 1; car.nz = 0; car.airT++; } else car.airT = 0;
    // heading follows the direction the ball is rolling
    const hs = Math.hypot(car.vx, car.vz);
    if (hs > 2.5) {
      let d = Math.atan2(car.vx, car.vz) - car.h;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      const rate = (car.grounded ? 3.2 : 1.6) * Math.min(1, (hs - 2.5) / 8) * (fwdIn < 0 ? 0.3 : 1);
      car.h += d * Math.min(1, rate * DT);
    } else if (Math.abs(steerIn) > 0 && hs < 2.5) {
      car.h -= steerIn * 2.2 * DT; // turn on the spot when stopped
    }
    // rolling spin for the visuals: axis = up x velocity
    const ox = car.ny * car.vz - car.nz * car.vy, oy = car.nz * car.vx - car.nx * car.vz, oz = car.nx * car.vy - car.ny * car.vx;
    const om = Math.hypot(ox, oy, oz);
    if (car.grounded && om > 1e-4) {
      const ang = om / BALL_R * DT, s2 = Math.sin(ang / 2) / om, c2 = Math.cos(ang / 2);
      const bx = ox * s2, by = oy * s2, bz = oz * s2, q = car.q;
      const nx = c2 * q.x + bx * q.w + by * q.z - bz * q.y;
      const ny = c2 * q.y - bx * q.z + by * q.w + bz * q.x;
      const nz = c2 * q.z + bx * q.y - by * q.x + bz * q.w;
      const nw = c2 * q.w - bx * q.x - by * q.y - bz * q.z;
      const m = Math.hypot(nx, ny, nz, nw);
      q.x = nx / m; q.y = ny / m; q.z = nz / m; q.w = nw / m;
    }
    const idx = car.idx;
    const ri = roadInfo(tr, car.x, car.z, idx);
    car.lat = ri.lat;
    const fl = tr.fl[idx];
    car.surf = fl & F_BOOST ? 'boost' : fl & F_ICE ? 'ice' : 'road';
    car.drift = 0;
    // fell off
    if (car.y < ri.ry - 14 || Math.abs(ri.lat) > 120 || car.y < tr.bounds.miny - 40) {
      respawn(tr, car); car.fallen = true; car.falls = (car.falls || 0) + 1; return;
    }
    // checkpoints
    const wide = tr.hw + WALL_R + 3;
    if (car.cp < tr.cps.length) {
      const c = tr.cps[car.cp];
      if (idx >= c && idx <= c + 25 && Math.abs(ri.lat) < wide) {
        car.cp++; car.lastCp = c; car.cpTimes.push(car.steps);
        car.cpEvent = car.cp;
      }
    } else if (idx >= tr.finish && Math.abs(ri.lat) < wide) {
      car.finished = true;
    }
  }

  // ---------- bot ----------
  function botInput(tr, car, skill) {
    const k = skill.k;
    const sp = Math.hypot(car.vx, car.vz);
    const look = Math.round(7 + sp * 0.45);
    const ti = Math.min(tr.N - 1, car.idx + look);
    // faster drivers cut to the inside of bends
    let bend = tr.hd[Math.min(tr.N - 1, ti + 8)] - tr.hd[Math.max(0, ti - 8)];
    const open = tr.fl[ti] & F_OPEN;
    const off = clamp(bend * 6, -1, 1) * tr.hw * (open ? 0.3 : 0.75) * Math.max(0, (k - 0.6) / 0.4);
    const hh = tr.hd[ti];
    let tx = tr.px[ti] + Math.cos(hh) * off - car.x, tz = tr.pz[ti] - Math.sin(hh) * off - car.z;
    const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    // target speed from the bends ahead (walls let it carry a bit more)
    let vmax = 60;
    const horizon = Math.round(10 + sp * 1.6);
    for (let j = 3; j < horizon; j += 3) {
      const i = Math.min(tr.N - 2, car.idx + j);
      const i2 = Math.min(tr.N - 1, i + 6);
      let dh = tr.hd[i2] - tr.hd[i];
      dh = Math.abs(dh) / 6;
      if (dh < 1e-4) continue;
      const R = 1 / dh;
      const ice = tr.fl[i] & F_ICE;
      const v = Math.sqrt(R * (ice ? 9 : 30)) * (0.6 + 0.4 * k);
      vmax = Math.min(vmax, Math.sqrt(v * v + 2 * 14 * j));
    }
    // slow down before jumps a little less: need speed to clear gaps
    for (let j = 0; j < 40; j++) { const i = Math.min(tr.N - 1, car.idx + j); if (tr.fl[i] & (F_GAP | F_RAMP)) { vmax = Math.max(vmax, 26); break; } }
    const cap = 52 * k;
    const want = Math.min(vmax, cap);
    // steer: turn the velocity toward the target point; throttle: full unless too fast
    const dvx = tx * sp - car.vx, dvz = tz * sp - car.vz;
    const h = car.h;
    let s = (dvx * -Math.cos(h) + dvz * Math.sin(h)) * 0.35;
    let f = sp < want ? 1 : (sp > want + 4 ? -1 : 0.2);
    if (Math.abs(s) > 0.6 && f > 0) f = Math.min(f, 0.8);
    return { fwd: clamp(f, -1, 1), steer: clamp(s, -1, 1) };
  }

  function botStuck(tr, car) {
    if (Math.hypot(car.vx, car.vz) < 1.5) car.stuckT = (car.stuckT || 0) + 1; else car.stuckT = 0;
    if (car.stuckT > 180) { car.stuckT = 0; respawn(tr, car); car.fallen = true; car.falls = (car.falls || 0) + 1; }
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

  // ghost frame: x, y, z, qx, qy, qz, qw (ball spin), recorded every 2 steps
  const GS = 7;
  function ghostPush(g, car) {
    const q = car.q;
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
    const s = g[a + 3] * g[b + 3] + g[a + 4] * g[b + 4] + g[a + 5] * g[b + 5] + g[a + 6] * g[b + 6] < 0 ? -1 : 1;
    const qx = g[a + 3] + (s * g[b + 3] - g[a + 3]) * t, qy = g[a + 4] + (s * g[b + 4] - g[a + 4]) * t;
    const qz = g[a + 5] + (s * g[b + 5] - g[a + 5]) * t, qw = g[a + 6] + (s * g[b + 6] - g[a + 6]) * t;
    const m = Math.hypot(qx, qy, qz, qw) || 1;
    out.q = { x: qx / m, y: qy / m, z: qz / m, w: qw / m };
    // heading from motion
    const c = Math.min(n - 1, i + 2) * GS, p = Math.max(0, i - 1) * GS;
    const mx = g[c] - g[p], mz = g[c + 2] - g[p + 2];
    out.h = Math.hypot(mx, mz) > 0.05 ? Math.atan2(mx, mz) : (out.h || 0);
    out.done = steps / 2 >= n - 1;
    return out;
  }

  const api = { botStuck, START, DT, TRACKS, buildTrack, newCar, step, respawn, botInput, runBot, ghostPush, ghostAt, GS, TUNE, BALL_R, WALL_R, RIM,
    terrainHeight, gridSample, rng, F_GAP, F_BOOST, F_ICE, F_OPEN, F_RAMP, nearestGlobal, roadInfo };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SIM = api;
})(this);
