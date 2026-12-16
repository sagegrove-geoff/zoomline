// Sky Sprint - track pieces, track geometry queries and the built-in tracks.
// Tracks are built from square tiles on a grid (like a block track editor).
// This file has no browser code, so tools/bake.js can run it in Node.
var SS = (typeof SS !== 'undefined') ? SS : {};
(function (SS) {
  var T = 20;          // tile size (m)
  var HW = 7;          // half road width (m)
  var LH = 5;          // height of one level (m)
  var WALL_H = 0.9, WALL_T = 0.6, DECK = 1.4, RAMP_H = 3;
  SS.T = T; SS.HW = HW; SS.LH = LH; SS.WALL_H = WALL_H; SS.WALL_T = WALL_T; SS.DECK = DECK; SS.RAMP_H = RAMP_H;

  // grid directions: forward vector (x,z). The right-hand neighbour of d is d+1.
  var DIRS = [[0, 1], [-1, 0], [0, -1], [1, 0]];
  function fw(d) { return DIRS[((d % 4) + 4) % 4]; }
  SS.fw = fw;

  // Piece types. foot = cells used, as [right, forward] offsets from the anchor cell.
  // walls: true = low barrier walls on both edges.
  var TYPES = {
    straight: { name: 'Straight', kind: 'line', h: 'flat', foot: [[0, 0]], walls: true },
    turn:     { name: 'Turn', kind: 'arc', R: T / 2, foot: [[0, 0]], walls: true },
    wturn:    { name: 'Wide turn', kind: 'arc', R: 1.5 * T, foot: [[0, 0], [1, 0], [0, 1], [1, 1]], walls: true },
    slope:    { name: 'Slope', kind: 'line', h: 'slope', foot: [[0, 0], [0, 1]], n: 2, walls: true },
    ramp:     { name: 'Jump ramp', kind: 'line', h: 'ramp', foot: [[0, 0]], walls: true },
    open:     { name: 'Open road', kind: 'line', h: 'flat', foot: [[0, 0]], walls: false },
    boost:    { name: 'Booster', kind: 'line', h: 'flat', foot: [[0, 0]], walls: true, boost: true },
    cp:       { name: 'Checkpoint', kind: 'line', h: 'flat', foot: [[0, 0]], walls: true, gate: 'cp' },
    start:    { name: 'Start', kind: 'line', h: 'flat', foot: [[0, 0]], walls: true, gate: 'start' },
    finish:   { name: 'Finish', kind: 'line', h: 'flat', foot: [[0, 0]], walls: true, gate: 'finish' }
  };
  SS.TYPES = TYPES;

  function hOf(kind, s) {
    if (kind === 'slope') return LH * (1 - Math.cos(Math.PI * s)) / 2;
    if (kind === 'ramp') return RAMP_H * s * s;
    return 0;
  }
  function dhOf(kind, s) { // dh/ds
    if (kind === 'slope') return LH * Math.PI / 2 * Math.sin(Math.PI * s);
    if (kind === 'ramp') return 2 * RAMP_H * s;
    return 0;
  }
  SS.hOf = hOf;

  // A placed piece: {t:type, x, z (anchor cell), y (level), r (rotation 0..3)}
  function Piece(p) {
    var ty = TYPES[p.t];
    this.t = p.t; this.ty = ty; this.x = p.x; this.z = p.z; this.y = p.y; this.r = ((p.r % 4) + 4) % 4;
    this.f = fw(this.r); this.rt = fw(this.r + 1);
    this.ox = p.x * T; this.oz = p.z * T; this.oy = p.y * LH;
    this.n = ty.n || 1;
    this.len = ty.kind === 'arc' ? ty.R * Math.PI / 2 : T * this.n;
  }
  Piece.prototype.cells = function () {
    var out = [], self = this;
    this.ty.foot.forEach(function (o) {
      out.push([self.x + o[0] * self.rt[0] + o[1] * self.f[0], self.z + o[0] * self.rt[1] + o[1] * self.f[1]]);
    });
    return out;
  };
  // world (x,z) -> {s, d}. s: 0..1 along the piece, d: offset to the right of centre.
  Piece.prototype.sd = function (x, z) {
    var dx = x - this.ox, dz = z - this.oz;
    var u = dx * this.rt[0] + dz * this.rt[1], v = dx * this.f[0] + dz * this.f[1];
    if (this.ty.kind === 'line') return { s: (v + T / 2) / this.len, d: u, phi: 0 };
    var R = this.ty.R, ax = u - R, az = v + T / 2;
    if (az < -0.5 || ax > 0.5) return { s: -1, d: 0, phi: 0 };
    var r = Math.sqrt(ax * ax + az * az), phi = Math.atan2(az, -ax);
    return { s: phi / (Math.PI / 2), d: R - r, phi: phi };
  };
  // (s,d) -> world [x, y, z] on the road surface
  Piece.prototype.at = function (s, d, extraY) {
    var u, v;
    if (this.ty.kind === 'line') { u = d; v = s * this.len - T / 2; }
    else {
      var R = this.ty.R, phi = s * Math.PI / 2, r = R - d;
      u = R - r * Math.cos(phi); v = -T / 2 + r * Math.sin(phi);
    }
    return [this.ox + u * this.rt[0] + v * this.f[0],
            this.oy + hOf(this.ty.h, s) + (extraY || 0),
            this.oz + u * this.rt[1] + v * this.f[1]];
  };
  Piece.prototype.height = function (s) { return this.oy + hOf(this.ty.h, s); };
  // travel direction (world x,z) at s
  Piece.prototype.dir = function (s) {
    if (this.ty.kind === 'line') return [this.f[0], this.f[1]];
    var phi = s * Math.PI / 2, a = Math.sin(phi), b = Math.cos(phi);
    return [a * this.rt[0] + b * this.f[0], a * this.rt[1] + b * this.f[1]];
  };
  // direction in which d grows (world x,z) at s
  Piece.prototype.ddir = function (s) {
    if (this.ty.kind === 'line') return [this.rt[0], this.rt[1]];
    var phi = s * Math.PI / 2, a = Math.cos(phi), b = -Math.sin(phi);
    return [a * this.rt[0] + b * this.f[0], a * this.rt[1] + b * this.f[1]];
  };
  Piece.prototype.normal = function (s) {
    var g = dhOf(this.ty.h, s) / this.len;
    if (!g) return [0, 1, 0];
    var dd = this.dir(s), n = [-g * dd[0], 1, -g * dd[1]], l = Math.hypot(n[0], n[1], n[2]);
    return [n[0] / l, n[1] / l, n[2] / l];
  };
  SS.Piece = Piece;

  // ---------- Track ----------
  function Track(def) {
    this.def = def;
    this.name = def.name || 'Track';
    this.theme = def.theme || 'meadow';
    this.pieces = [];
    this.grid = {};
    this.cpCount = 0;
    this.minY = 0; this.maxY = 0;
    var self = this;
    (def.pieces || []).forEach(function (pp) {
      if (!TYPES[pp.t]) return;
      var p = new Piece(pp);
      p.id = self.pieces.length;
      self.pieces.push(p);
      p.cells().forEach(function (c) {
        var k = c[0] + ',' + c[1];
        (self.grid[k] = self.grid[k] || []).push(p);
      });
      if (p.t === 'cp') self.cpCount++;
      if (p.t === 'start' && !self.start) self.start = p;
      self.minY = Math.min(self.minY, p.oy); self.maxY = Math.max(self.maxY, p.oy + LH);
    });
    this.path = def.path || null;
    this.medals = def.medals || null;
  }
  Track.prototype.cellPieces = function (x, z) {
    return this.grid[Math.round(x / T) + ',' + Math.round(z / T)] || null;
  };
  // pieces near a point (3x3 cells)
  Track.prototype.near = function (x, z, out) {
    out.length = 0;
    var cx = Math.round(x / T), cz = Math.round(z / T);
    for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) {
      var l = this.grid[(cx + i) + ',' + (cz + j)];
      if (l) for (var k = 0; k < l.length; k++) if (out.indexOf(l[k]) < 0) out.push(l[k]);
    }
    return out;
  };
  // Highest road surface below (y + up) at (x,z). Returns null or {h, n, p, s, d}.
  Track.prototype.surface = function (x, y, z, list, up) {
    var best = null, bh = -1e9;
    up = up === undefined ? 0.6 : up;
    for (var i = 0; i < list.length; i++) {
      var p = list[i], q = p.sd(x, z);
      if (q.s < 0 || q.s > 1 || Math.abs(q.d) > HW + WALL_T) continue;
      var h = p.height(q.s);
      if (Math.abs(q.d) > HW) h += WALL_H; // top of the wall
      if (h <= y + up && h > bh) { bh = h; best = { h: h, p: p, s: q.s, d: q.d, wall: Math.abs(q.d) > HW }; }
    }
    if (best) best.n = best.wall ? [0, 1, 0] : best.p.normal(best.s);
    return best;
  };
  Track.prototype.spawn = function () {
    var p = this.start || this.pieces[0];
    if (!p) return { pos: [0, 1, 0], yaw: 0 };
    var a = p.at(0.35, 0, 0.9);
    return { pos: a, yaw: Math.atan2(p.f[0], p.f[1]) };
  };
  SS.Track = Track;

  // ---------- Turtle notation for the built-in tracks ----------
  // S straight, O open road (no walls), B booster, C checkpoint, F finish,
  // R/L tight turn, r/l wide turn, U slope up, D slope down (slopes are 2 tiles long), J jump ramp, G gap (empty tile).
  // A number after a letter repeats it, e.g. "S3".
  function compile(code) {
    var x = 0, z = 0, d = 0, y = 0, pieces = [], path = [];
    function add(t, ax, az, ay, r, rev) {
      pieces.push({ t: t, x: ax, z: az, y: ay, r: r });
      path.push({ i: pieces.length - 1, rev: !!rev });
    }
    function step(k) { var f = fw(d); x += f[0] * k; z += f[1] * k; }
    pieces.push({ t: 'start', x: 0, z: 0, y: 0, r: 0 }); path.push({ i: 0, rev: false });
    step(1);
    var toks = code.trim().split(/\s+/);
    toks.forEach(function (tok) {
      var c = tok[0], n = tok.length > 1 ? parseInt(tok.slice(1), 10) : 1;
      for (var k = 0; k < n; k++) {
        var f = fw(d), rt = fw(d + 1);
        switch (c) {
          case 'S': add('straight', x, z, y, d); step(1); break;
          case 'O': add('open', x, z, y, d); step(1); break;
          case 'B': add('boost', x, z, y, d); step(1); break;
          case 'C': add('cp', x, z, y, d); step(1); break;
          case 'F': add('finish', x, z, y, d); step(1); break;
          case 'J': add('ramp', x, z, y, d); step(1); break;
          case 'G': step(1); break;
          case 'U': add('slope', x, z, y, d); y += 1; step(2); break;
          case 'D': y -= 1; add('slope', x + f[0], z + f[1], y, d + 2, true); step(2); break;
          case 'R': add('turn', x, z, y, d); x += rt[0]; z += rt[1]; d = (d + 1) % 4; break;
          case 'L': add('turn', x, z, y, d + 1, true); x -= rt[0]; z -= rt[1]; d = (d + 3) % 4; break;
          case 'r': add('wturn', x, z, y, d); x += 2 * rt[0] + f[0]; z += 2 * rt[1] + f[1]; d = (d + 1) % 4; break;
          case 'l': {
            var ax = x + f[0] - rt[0], az = z + f[1] - rt[1];
            add('wturn', ax, az, y, d + 1, true);
            x = ax - rt[0]; z = az - rt[1]; d = (d + 3) % 4; break;
          }
        }
      }
    });
    return { pieces: pieces, path: path };
  }
  SS.compile = compile;

  // Centre line points for the CPU driver (built-in tracks only)
  SS.pathPoints = function (track) {
    var pts = [];
    (track.path || []).forEach(function (e) {
      var p = track.pieces[e.i], n = Math.max(2, Math.ceil(p.len / 2));
      for (var k = 0; k < n; k++) {
        var s = k / n; if (e.rev) s = 1 - s;
        var a = p.at(s, 0, 0);
        pts.push({ x: a[0], y: a[1], z: a[2], p: p });
      }
    });
    return pts;
  };

  SS.BUILTIN = [
    { id: 'b1', name: 'First Lap', theme: 'meadow',
      code: 'S2 C S r S2 C S l S3 r S r S2 C S R L S2 F S2' },
    { id: 'b2', name: 'Hilltop Hop', theme: 'desert',
      code: 'S2 U S2 r S C U S l S2 D S r S C D S2 R S L S U S r S2 D S2 F S2' },
    { id: 'b3', name: 'Switchback', theme: 'snow',
      code: 'S R S R S2 C L S L S2 R S R S C L L S2 r S U U C S l S2 D D S F S2' },
    { id: 'b4', name: 'Big Air', theme: 'sunset',
      code: 'S3 B S J G2 S6 C r S U S2 J G2 D S4 C l S2 B S J G2 S5 F S2' },
    { id: 'b5', name: 'Cloud Spiral', theme: 'night',
      code: 'S2 r U U r C U U r S U U r S C S2 B S J G2 D S2 D D D S2 C l S D D l S2 F S2' },
    { id: 'b6', name: 'Gauntlet', theme: 'meadow',
      code: 'S B S2 R L C S2 U J G2 S4 l S r S C R S2 L L S2 D D S2 B S J G2 S4 C r S R L S2 F S2' }
  ];
  SS.builtinTrack = function (b) {
    var c = compile(b.code);
    var tr = new Track({ name: b.name, theme: b.theme, pieces: c.pieces, path: c.path, medals: b.medals });
    tr.id = b.id;
    return tr;
  };

  if (typeof module !== 'undefined') module.exports = SS;
})(SS);
