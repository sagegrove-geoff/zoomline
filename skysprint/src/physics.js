// Sky Sprint - car physics: a rigid body on four sprung raycast wheels, with
// arcade tyre grip that keeps speed through turns and drifts.
var SS = (typeof SS !== 'undefined') ? SS : require('./tracks.js');
(function (SS) {
  var TUNE = SS.TUNE = {
    g: 18,                 // gravity (m/s^2)
    rest: 0.42, radius: 0.4, k: 40, damp: 3.8, maxSpring: 85,
    accel: 19, vmax: 84, accelPow: 0.65,  // engine: accel*(1-v/vmax)^accelPow
    brake: 30, reverse: 12, vrev: 15, coast: 1.6, drag: 0.00035,
    muF: 2.9, muR: 2.65, slipF: 0.085, slipR: 0.11,
    keepSpeed: 0.8,        // share of cornering speed loss that is given back
    steerMax: 0.5, steerFall: 20, steerRate: 5, steerBack: 8,
    boost: 22,             // extra push on booster tiles
    airPitch: 3, airYaw: 4, airLevel: 4, airRoll: 0, rollInf: 0.08,
    angDampGround: 1.2, angDampAir: 1.5
  };
  var I = [2.2, 2.4, 0.9]; // inertia (pitch, yaw, roll) for mass 1
  var WHEELS = [
    { o: [0.88, -0.08, 1.38], front: true },
    { o: [-0.88, -0.08, 1.38], front: true },
    { o: [0.9, -0.08, -1.32], front: false },
    { o: [-0.9, -0.08, -1.32], front: false }
  ];
  SS.WHEELS = WHEELS;
  // points of the body that hit the road or walls: [x,y,z, radius]
  var HULL = [
    [0.75, -0.25, 2.15, 0.15], [-0.75, -0.25, 2.15, 0.15], [0.8, -0.25, -2.0, 0.15], [-0.8, -0.25, -2.0, 0.15],
    [0.6, 0.55, 0.9, 0.15], [-0.6, 0.55, 0.9, 0.15], [0.7, 0.55, -1.6, 0.15], [-0.7, 0.55, -1.6, 0.15],
    [0, 0.85, -0.3, 0.2],
    [1.08, -0.08, 1.38, 0.38], [-1.08, -0.08, 1.38, 0.38], [1.1, -0.08, -1.32, 0.38], [-1.1, -0.08, -1.32, 0.38]
  ];

  // ---- small vector / quaternion helpers ----
  function rot(q, v) {
    var x = v[0], y = v[1], z = v[2], qx = q[0], qy = q[1], qz = q[2], qw = q[3];
    var ix = qw * x + qy * z - qz * y, iy = qw * y + qz * x - qx * z, iz = qw * z + qx * y - qy * x, iw = -qx * x - qy * y - qz * z;
    return [ix * qw + iw * -qx + iy * -qz - iz * -qy, iy * qw + iw * -qy + iz * -qx - ix * -qz, iz * qw + iw * -qz + ix * -qy - iy * -qx];
  }
  function rotInv(q, v) { return rot([-q[0], -q[1], -q[2], q[3]], v); }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function norm(a) { var l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function quatYaw(y) { return [0, Math.sin(y / 2), 0, Math.cos(y / 2)]; }
  SS.rot = rot; SS.quatYaw = quatYaw;

  function Car(track) {
    this.track = track;
    this.near = [];
    this.wheels = WHEELS.map(function () { return { comp: 0, ground: false, spin: 0, slip: 0 }; });
    this.reset();
  }
  Car.prototype.reset = function (st) {
    if (st) {
      this.p = st.p.slice(); this.q = st.q.slice(); this.v = st.v.slice(); this.w = st.w.slice();
    } else {
      var sp = this.track.spawn();
      this.p = sp.pos.slice(); this.q = quatYaw(sp.yaw); this.v = [0, 0, 0]; this.w = [0, 0, 0];
    }
    this.steer = 0; this.grounded = 0; this.speed = 0; this.drift = 0; this.onBoost = false;
    this.wheels.forEach(function (w) { w.comp = 0; w.ground = false; w.slip = 0; });
  };
  Car.prototype.state = function () {
    return { p: this.p.slice(), q: this.q.slice(), v: this.v.slice(), w: this.w.slice() };
  };
  // angular impulse helpers (world space)
  Car.prototype.invI = function (t) {
    var b = rotInv(this.q, t);
    return rot(this.q, [b[0] / I[0], b[1] / I[1], b[2] / I[2]]);
  };
  Car.prototype.impulse = function (r, J) {
    this.v[0] += J[0]; this.v[1] += J[1]; this.v[2] += J[2];
    var a = this.invI(cross(r, J));
    this.w[0] += a[0]; this.w[1] += a[1]; this.w[2] += a[2];
  };
  // contact against a plane: point r (relative to centre), normal n, depth pen
  Car.prototype.contact = function (r, n, pen, rest, fric) {
    var vp = [this.v[0] + this.w[1] * r[2] - this.w[2] * r[1], this.v[1] + this.w[2] * r[0] - this.w[0] * r[2], this.v[2] + this.w[0] * r[1] - this.w[1] * r[0]];
    var vn = dot(vp, n);
    var push = Math.min(pen, 0.5) * 0.6;
    this.p[0] += n[0] * push; this.p[1] += n[1] * push; this.p[2] += n[2] * push;
    if (vn >= 0) return 0;
    var rn = cross(r, n), k = 1 + dot(n, cross(this.invI(rn), r));
    var j = -(1 + rest) * vn / k;
    this.impulse(r, [n[0] * j, n[1] * j, n[2] * j]);
    // friction
    var vt = [vp[0] - n[0] * vn, vp[1] - n[1] * vn, vp[2] - n[2] * vn], vtl = Math.hypot(vt[0], vt[1], vt[2]);
    if (vtl > 1e-4 && fric > 0) {
      var t = [vt[0] / vtl, vt[1] / vtl, vt[2] / vtl], rt = cross(r, t), kt = 1 + dot(t, cross(this.invI(rt), r));
      var jt = Math.min(vtl / kt, fric * j);
      this.impulse(r, [-t[0] * jt, -t[1] * jt, -t[2] * jt]);
    }
    return j;
  };

  // input: {up, down, left, right} booleans (or steer -1..1)
  Car.prototype.step = function (dt, inp) {
    var U = TUNE, tr = this.track, q = this.q, v = this.v;
    var up = rot(q, [0, 1, 0]), fwd = rot(q, [0, 0, 1]), right = rot(q, [-1, 0, 0]);
    tr.near(this.p[0], this.p[2], this.near);
    var near = this.near;
    var F = [0, -U.g, 0], Tq = [0, 0, 0];
    var spd = Math.hypot(v[0], v[1], v[2]);
    var vf = dot(v, fwd);
    // steering (gets smaller at high speed)
    var sIn = inp.steer !== undefined ? inp.steer : (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    var maxS = U.steerMax / (1 + spd / U.steerFall);
    var target = sIn * maxS;
    var rate = (sIn === 0 || sIn * this.steer < 0) ? U.steerBack : U.steerRate;
    rate *= maxS;
    if (this.steer < target) this.steer = Math.min(target, this.steer + rate * dt);
    else this.steer = Math.max(target, this.steer - rate * dt);
    var cs = Math.cos(this.steer), sn = Math.sin(this.steer);
    var latSum = [0, 0, 0], grounded = 0, nAvg = [0, 0, 0], boost = false, slipMax = 0;
    for (var i = 0; i < 4; i++) {
      var W = WHEELS[i], ws = this.wheels[i];
      var ro = rot(q, W.o), m = [this.p[0] + ro[0], this.p[1] + ro[1], this.p[2] + ro[2]];
      ws.ground = false;
      var hit = tr.surface(m[0], m[1], m[2], near, 0.4);
      var L = U.rest + U.radius;
      if (hit && !hit.wall) {
        var n = hit.n, nu = dot(n, up);
        if (nu > 0.35) {
          var t = n[1] * (m[1] - hit.h) / nu;
          if (t < L && t > -0.5) {
            var comp = L - t;
            var r = [ro[0] - up[0] * t, ro[1] - up[1] * t, ro[2] - up[2] * t];
            var vp = [v[0] + this.w[1] * r[2] - this.w[2] * r[1], v[1] + this.w[2] * r[0] - this.w[0] * r[2], v[2] + this.w[0] * r[1] - this.w[1] * r[0]];
            var vn = dot(vp, n);
            var fs = U.k * comp - U.damp * vn;
            fs = Math.max(0, Math.min(U.maxSpring, fs));
            if (comp > U.rest + 0.15) { // bottoming out: stop it going further
              this.p[0] += n[0] * (comp - U.rest - 0.15) * 0.5; this.p[1] += n[1] * (comp - U.rest - 0.15) * 0.5; this.p[2] += n[2] * (comp - U.rest - 0.15) * 0.5;
            }
            ws.comp = comp; ws.ground = true; grounded++;
            nAvg[0] += n[0]; nAvg[1] += n[1]; nAvg[2] += n[2];
            if (hit.p.ty.boost) boost = true;
            // tyre
            var wf = W.front ? [fwd[0] * cs + right[0] * sn, fwd[1] * cs + right[1] * sn, fwd[2] * cs + right[2] * sn] : fwd;
            var wn = dot(wf, n); wf = norm([wf[0] - n[0] * wn, wf[1] - n[1] * wn, wf[2] - n[2] * wn]);
            var wsd = cross(wf, n);
            var vlat = dot(vp, wsd), vlong = dot(vp, wf);
            var alpha = Math.atan2(vlat, Math.max(Math.abs(vlong), 3));
            var mu = W.front ? U.muF : U.muR, a0 = W.front ? U.slipF : U.slipR;
            var load = Math.min(fs, U.g * 1.6);
            var fl = -mu * load * Math.tanh(alpha / a0);
            var FL = [wsd[0] * fl, wsd[1] * fl, wsd[2] * fl];
            ws.slip = Math.abs(alpha);
            if (!W.front) slipMax = Math.max(slipMax, Math.abs(alpha));
            ws.spin += vlong * dt / U.radius;
            latSum[0] += FL[0]; latSum[1] += FL[1]; latSum[2] += FL[2];
            var Fs = [n[0] * fs, n[1] * fs, n[2] * fs];
            F[0] += Fs[0] + FL[0]; F[1] += Fs[1] + FL[1]; F[2] += Fs[2] + FL[2];
            // spring acts at the wheel mount; grip acts at the height of the centre of mass
            // (a low "roll influence", so the car leans a little but does not tip over in turns)
            var tq = cross(ro, Fs), ru = dot(ro, up) - U.rollInf * (t + dot(ro, up));
            var rl = [ro[0] - up[0] * ru, ro[1] - up[1] * ru, ro[2] - up[2] * ru], tq2 = cross(rl, FL);
            Tq[0] += tq[0] + tq2[0]; Tq[1] += tq[1] + tq2[1]; Tq[2] += tq[2] + tq2[2];
            continue;
          }
        }
      }
      ws.comp = 0;
      if (!ws.ground) ws.spin += (inp.up ? 0.6 : 0) - ws.spin * 0.02;
    }
    this.grounded = grounded;
    this.onBoost = boost;
    this.drift = slipMax;
    var hs = Math.hypot(v[0], v[2]);
    if (grounded > 0) {
      var nn = norm(nAvg), share = grounded >= 2 ? 1 : 0.5;
      var gf = norm([fwd[0] - nn[0] * dot(fwd, nn), fwd[1] - nn[1] * dot(fwd, nn), fwd[2] - nn[2] * dot(fwd, nn)]);
      var a = 0;
      if (inp.up && !inp.down) {
        if (vf < -1) a = U.brake;
        else a = U.accel * Math.pow(Math.max(0, 1 - Math.max(0, vf) / U.vmax), U.accelPow);
      } else if (inp.down && !inp.up) {
        if (vf > 1) a = -U.brake;
        else if (vf > -U.vrev) a = -U.reverse;
      } else {
        if (Math.abs(vf) > 0.3) a = -Math.sign(vf) * U.coast; else a = -vf / dt * 0.5;
      }
      if (boost) a += U.boost;
      F[0] += gf[0] * a * share; F[1] += gf[1] * a * share; F[2] += gf[2] * a * share;
      // give back most of the speed that sideways grip takes away
      if (hs > 2) {
        var vh = [v[0] / spd, v[1] / spd, v[2] / spd], c = dot(latSum, vh);
        if (c < 0) { F[0] -= vh[0] * c * U.keepSpeed; F[1] -= vh[1] * c * U.keepSpeed; F[2] -= vh[2] * c * U.keepSpeed; }
      }
    } else {
      // air control: up/down tilt, left/right spin
      var pitch = (inp.up ? 1 : 0) - (inp.down ? 1 : 0); // up = nose down
      var air = rot(q, [pitch * U.airPitch * I[0], -sIn * U.airYaw * I[1], 0]);
      // gentle self-levelling so jumps land on the wheels
      var lv = cross(up, [0, 1, 0]);
      Tq[0] += air[0] + lv[0] * U.airLevel; Tq[1] += air[1] + lv[1] * U.airLevel; Tq[2] += air[2] + lv[2] * U.airLevel;
    }
    // air drag
    F[0] -= v[0] * spd * U.drag; F[1] -= v[1] * spd * U.drag; F[2] -= v[2] * spd * U.drag;
    // integrate
    v[0] += F[0] * dt; v[1] += F[1] * dt; v[2] += F[2] * dt;
    var aa = this.invI(Tq);
    var w = this.w;
    w[0] += aa[0] * dt; w[1] += aa[1] * dt; w[2] += aa[2] * dt;
    var damp = Math.max(0, 1 - (grounded ? U.angDampGround : U.angDampAir) * dt);
    w[0] *= damp; w[1] *= damp; w[2] *= damp;
    this.p[0] += v[0] * dt; this.p[1] += v[1] * dt; this.p[2] += v[2] * dt;
    var dq = [w[0] * dt / 2, w[1] * dt / 2, w[2] * dt / 2];
    var nq = [
      q[0] + dq[0] * q[3] + dq[1] * q[2] - dq[2] * q[1],
      q[1] + dq[1] * q[3] + dq[2] * q[0] - dq[0] * q[2],
      q[2] + dq[2] * q[3] + dq[0] * q[1] - dq[1] * q[0],
      q[3] - dq[0] * q[0] - dq[1] * q[1] - dq[2] * q[2]];
    var ql = Math.hypot(nq[0], nq[1], nq[2], nq[3]);
    this.q = [nq[0] / ql, nq[1] / ql, nq[2] / ql, nq[3] / ql];
    this.collide();
    this.speed = Math.hypot(this.v[0], this.v[1], this.v[2]);
  };

  // body against road surface and barrier walls
  Car.prototype.collide = function () {
    var tr = this.track, near = this.near, hitWall = 0;
    for (var i = 0; i < HULL.length; i++) {
      var H = HULL[i], r = rot(this.q, H), pt = [this.p[0] + r[0], this.p[1] + r[1], this.p[2] + r[2]], rad = H[3];
      // road surface (from above)
      var s = tr.surface(pt[0], pt[1], pt[2], near, 1.0);
      if (s && pt[1] - rad < s.h) {
        var pen = (s.h - (pt[1] - rad)) * s.n[1];
        this.contact(r, s.n, pen, 0.05, 0.5);
      }
      // walls (side of the barrier)
      for (var k = 0; k < near.length; k++) {
        var p = near[k];
        if (!p.ty.walls) continue;
        var sd = p.sd(pt[0], pt[2]);
        if (sd.s < 0 || sd.s > 1) continue;
        var ad = Math.abs(sd.d);
        if (ad < SS.HW - rad || ad > SS.HW + SS.WALL_T + rad) continue;
        var base = p.height(sd.s);
        if (pt[1] > base + SS.WALL_H + rad * 0.5 || pt[1] < base - SS.DECK) continue;
        var dd = p.ddir(sd.s), sg = sd.d > 0 ? 1 : -1, n, pen2;
        if (ad < SS.HW + SS.WALL_T / 2) { n = [-dd[0] * sg, 0, -dd[1] * sg]; pen2 = ad - (SS.HW - rad); }
        else { n = [dd[0] * sg, 0, dd[1] * sg]; pen2 = SS.HW + SS.WALL_T + rad - ad; }
        var j = this.contact(r, n, pen2, 0.15, 0.08);
        if (j > hitWall) hitWall = j;
      }
    }
    this.wallHit = hitWall;
  };

  SS.Car = Car;

  // ---------- one run on a track: timer, checkpoints, finish, respawn, ghost recording ----------
  var DT = SS.DT = 1 / 120, GHOST_EVERY = 4;
  SS.GHOST_DT = DT * GHOST_EVERY;
  function Race(track) {
    this.track = track;
    this.car = new Car(track);
    this.restart();
  }
  Race.prototype.restart = function () {
    this.car.reset();
    this.steps = 0; this.started = false; this.finished = false;
    this.cps = {}; this.cpN = 0; this.last = null; this.splits = [];
    this.ghost = []; this.events = [];
    this.recordGhost();
  };
  Race.prototype.time = function () { return this.steps * DT; };
  Race.prototype.recordGhost = function () {
    var c = this.car;
    this.ghost.push(Math.round(c.p[0] * 100) / 100, Math.round(c.p[1] * 100) / 100, Math.round(c.p[2] * 100) / 100,
      Math.round(c.q[0] * 1000) / 1000, Math.round(c.q[1] * 1000) / 1000, Math.round(c.q[2] * 1000) / 1000, Math.round(c.q[3] * 1000) / 1000);
  };
  Race.prototype.respawn = function () {
    if (this.finished) return;
    if (this.last) this.car.reset(this.last.state);
    else { this.car.reset(); }
    this.events.push('respawn');
  };
  Race.prototype.step = function (inp) {
    if (this.finished) {
      var cv = this.car.v, k = 1 - 2.2 * DT;
      if (this.car.p[1] > this.track.minY - 30) { this.car.step(DT, { down: true }); cv[0] *= k; cv[2] *= k; }
      return;
    }
    if (!this.started) {
      if (inp.up || inp.down || inp.left || inp.right || inp.steer) this.started = true;
      else { this.car.step(DT, {}); return; }
    }
    this.car.step(DT, inp);
    this.steps++;
    if (this.steps % GHOST_EVERY === 0) this.recordGhost();
    var c = this.car, l = this.track.cellPieces(c.p[0], c.p[2]);
    if (l) for (var i = 0; i < l.length; i++) {
      var p = l[i];
      if (p.t !== 'cp' && p.t !== 'finish') continue;
      if (Math.abs(c.p[1] - p.oy) > 4.5) continue;
      var sd = p.sd(c.p[0], c.p[2]);
      if (Math.abs(sd.d) > SS.HW + 1 || sd.s < 0.3 || sd.s > 0.7) continue;
      if (p.t === 'cp' && !this.cps[p.id]) {
        this.cps[p.id] = true; this.cpN++;
        this.last = { state: c.state() };
        this.splits.push(this.time());
        this.events.push('cp');
      } else if (p.t === 'finish' && this.cpN >= this.track.cpCount) {
        this.finished = true;
        this.recordGhost();
        this.events.push('finish');
      }
    }
    if (c.p[1] < this.track.minY - 30) this.respawn();
    // stuck on its roof or side: put it back on the track after a moment
    var upy = rot(c.q, [0, 1, 0])[1];
    if (upy < 0.3 && c.speed < 3) { this.stuck = (this.stuck || 0) + 1; if (this.stuck > 150) { this.stuck = 0; this.respawn(); } }
    else this.stuck = 0;
  };
  SS.Race = Race;
  if (typeof module !== 'undefined') module.exports = SS;
})(SS);
