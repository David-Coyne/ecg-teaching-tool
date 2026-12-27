/* Great vessels and coronary circulation of the intact heart (see js/heartext.js).
   Vessels are tubes swept along centrelines with parallel-transport frames;
   coronaries are laid on the epicardial surface in (t, theta) space so they
   ride the wall motion exactly. */
HeartExt.dress = function (g, H, E) {
  'use strict';
  var K = HeartKit, X = HeartExt, PI = Math.PI;

  /* Vessel walls: smooth, wet and faintly fibrous. Colours are living tissue
     rather than diagram paint — aorta brick-red, pulmonary trunk mauve-grey,
     venae cavae slate-blue — while staying instantly distinguishable. */
  var wall = (typeof HeartTex === 'object' && HeartTex.vesselWall) ? HeartTex.vesselWall() : null;
  function vessel(hex, rough, coat, sss) {
    var m = K.tissue(hex, rough, coat, sss == null ? 0.13 : sss);
    if (wall) {
      m.bumpMap = wall.bump;
      m.bumpScale = 0.006;
      m.roughnessMap = wall.rough;
      m.roughness = 1.0;
    }
    m.envMapIntensity = 0.58;
    m.vertexColors = true;
    m.side = THREE.DoubleSide;
    return m;
  }
  var aortic = vessel(0x9c4a43, 0.34, 0.55);
  var pulmA = vessel(0x7a5f74, 0.36, 0.5);
  var venous = vessel(0x465579, 0.38, 0.45);
  var pulmV = vessel(0x8f4448, 0.36, 0.5);
  var artery = vessel(0x8f272d, 0.3, 0.65, 0.16);
  var vein = vessel(0x3d4d7d, 0.34, 0.55, 0.12);
  var cord = vessel(0xcdbb9c, 0.55, 0.2, 0.06);

  function taper(a, b) { return function (t) { return K.lerp(a, b, t); }; }
  function fixed() { return 0; }

  /* Sweep a tube along pts. o: { segs, radial, r(t), mod(t,ang), mat, pulse,
     hold(t), cap: 'cut'|'dome'|null, capEnd, tts: per-ring surface t for weights } */
  function vtube(pts, o) {
    var curve = new THREE.CatmullRomCurve3(pts.map(K.v3));
    var segs = o.segs || 40, radial = o.radial || 16;
    var pos = [], col = [], uv = [], idx = [], axis = o.pulse ? [] : null, hold = o.hold ? [] : null, tt = o.tts ? [] : null;
    var C = new THREE.Vector3(), T = new THREE.Vector3(), Tp = new THREE.Vector3();
    var N = new THREE.Vector3(), B = new THREE.Vector3(), q = new THREE.Quaternion();
    var up = new THREE.Vector3(0, 1, 0), tmp = new THREE.Vector3();
    var rings = [], ringStarts = [];
    for (var i = 0; i <= segs; i++) {
      var t = i / segs;
      curve.getPointAt(t, C);
      curve.getTangentAt(t, T).normalize();
      if (i === 0) {
        tmp.copy(Math.abs(T.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up);
        N.crossVectors(tmp, T).normalize();
        B.crossVectors(T, N).normalize();
      } else {
        q.setFromUnitVectors(Tp, T);
        N.applyQuaternion(q); B.applyQuaternion(q);
        N.addScaledVector(T, -N.dot(T)).normalize();
        B.crossVectors(T, N).normalize();
      }
      Tp.copy(T);
      rings.push({ C: C.clone(), T: T.clone(), N: N.clone(), B: B.clone(), t: t });
    }
    function ring(ringIdx, scaleR, centre, shadeF) {
      var R0 = rings[ringIdx], t = R0.t, r = o.r(t) * (scaleR || 1);
      var start = pos.length / 3;
      ringStarts.push(start);
      for (var j = 0; j <= radial; j++) {
        var ang = j / radial * 2 * PI;
        var rr = r * (o.mod ? o.mod(t, ang) : 1);
        var cx = Math.cos(ang), sx = Math.sin(ang);
        pos.push(centre.x + (R0.N.x * cx + R0.B.x * sx) * rr,
                 centre.y + (R0.N.y * cx + R0.B.y * sx) * rr,
                 centre.z + (R0.N.z * cx + R0.B.z * sx) * rr);
        var sh = (shadeF == null ? 1 : shadeF) * (0.96 + 0.04 * Math.sin(ang * 3 + t * 9));
        col.push(sh, sh, sh);
        uv.push(t * 6, j / radial);
        if (axis) axis.push(R0.C.x, R0.C.y, R0.C.z);
        if (hold) hold.push(o.hold(t));
        if (tt) tt.push(o.tts[Math.min(o.tts.length - 1, Math.round(t * (o.tts.length - 1)))]);
      }
      return start;
    }
    var starts = [];
    for (i = 0; i <= segs; i++) starts.push(ring(i, 1, rings[i].C, 1));
    function quad(a, b) {
      for (var j = 0; j < radial; j++) idx.push(a + j, b + j, a + j + 1, a + j + 1, b + j, b + j + 1);
    }
    for (i = 0; i < segs; i++) quad(starts[i], starts[i + 1]);
    /* Cut end: a lip of wall turning into a dark lumen, so the vessel reads as hollow. */
    function cutCap(end) {
      var ri = end ? segs : 0, R0 = rings[ri], dir = end ? 1 : -1;
      var c1 = R0.C.clone().addScaledVector(R0.T, -dir * 0.014);
      var c2 = R0.C.clone().addScaledVector(R0.T, -dir * 0.055);
      var s1 = ring(ri, 0.80, c1, 0.55), s2 = ring(ri, 0.60, c2, 0.16);
      if (end) { quad(starts[ri], s1); quad(s1, s2); } else { quad(s1, starts[ri]); quad(s2, s1); }
      var centre = pos.length / 3;
      pos.push(c2.x, c2.y, c2.z); col.push(0.05, 0.05, 0.05); uv.push(0, 0);
      if (axis) axis.push(R0.C.x, R0.C.y, R0.C.z);
      if (hold) hold.push(o.hold(R0.t));
      if (tt) tt.push(o.tts[end ? o.tts.length - 1 : 0]);
      for (var j = 0; j < radial; j++) {
        if (end) idx.push(s2 + j, centre, s2 + j + 1); else idx.push(s2 + j, s2 + j + 1, centre);
      }
    }
    function domeCap(end) {
      var ri = end ? segs : 0, R0 = rings[ri], dir = end ? 1 : -1;
      var c1 = R0.C.clone().addScaledVector(R0.T, dir * o.r(R0.t) * 0.7);
      var s1 = ring(ri, 0.45, c1, 0.92);
      if (end) quad(starts[ri], s1); else quad(s1, starts[ri]);
      var centre = pos.length / 3;
      var c2 = R0.C.clone().addScaledVector(R0.T, dir * o.r(R0.t) * 1.05);
      pos.push(c2.x, c2.y, c2.z); col.push(0.9, 0.9, 0.9); uv.push(0, 0);
      if (axis) axis.push(R0.C.x, R0.C.y, R0.C.z);
      if (hold) hold.push(o.hold(R0.t));
      if (tt) tt.push(o.tts[end ? o.tts.length - 1 : 0]);
      for (var j = 0; j < radial; j++) {
        if (end) idx.push(s1 + j, centre, s1 + j + 1); else idx.push(s1 + j, s1 + j + 1, centre);
      }
    }
    if (o.cap === 'cut') cutCap(o.capEnd !== false);
    if (o.cap === 'dome') domeCap(o.capEnd !== false);
    if (o.capStart === 'cut') cutCap(false);
    if (o.capStart === 'dome') domeCap(false);

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    /* The duplicated seam vertices must share a normal, or a shading
       crease runs down every vessel. */
    var na = geo.attributes.normal;
    ringStarts.forEach(function (st) {
      var e = st + radial;
      var nx = na.getX(st) + na.getX(e), ny = na.getY(st) + na.getY(e), nz = na.getZ(st) + na.getZ(e);
      var l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      na.setXYZ(st, nx / l, ny / l, nz / l);
      na.setXYZ(e, nx / l, ny / l, nz / l);
    });
    var m = H.track(new THREE.Mesh(geo, o.mat));
    m.castShadow = o.shadow !== false;
    m.receiveShadow = true;
    g.add(m);
    X.registerSoft(m, {
      axis: axis ? new Float32Array(axis) : null,
      hold: hold ? new Float32Array(hold) : null,
      pulse: o.pulse || 0,
      tt: tt ? new Float32Array(tt) : null
    });
    return m;
  }

  /* ---- Aorta: sinuses of Valsalva, ascending limb, arch with its three branches,
     descending limb behind the heart. ---- */
  var AO = [[-0.02, 0.40, 0.05], [-0.08, 0.78, 0.03], [-0.15, 1.18, -0.01], [-0.13, 1.48, -0.10],
            [0.06, 1.66, -0.28], [0.30, 1.62, -0.48], [0.43, 1.32, -0.62], [0.46, 0.80, -0.72],
            [0.45, 0.10, -0.77], [0.44, -0.62, -0.78]];
  vtube(AO, {
    segs: 84, radial: 22, mat: aortic, pulse: 0.07, cap: 'cut',
    r: function (t) { return 0.198 + 0.018 * Math.exp(-Math.pow((t - 0.055) / 0.04, 2)) - 0.042 * K.sm(0.25, 0.55, t) - 0.012 * K.sm(0.6, 1, t); },
    mod: function (t, ang) { return 1 + 0.085 * Math.exp(-Math.pow((t - 0.055) / 0.04, 2)) * (0.5 + 0.5 * Math.cos(3 * ang + 0.7)); },
    hold: function (t) { return 1 - K.sm(0.10, 0.32, t); }
  });
  [[-0.10, 1.56, -0.12, -0.20, 2.02, -0.07, 0.082],
   [0.07, 1.67, -0.30, 0.09, 2.04, -0.26, 0.060],
   [0.26, 1.61, -0.46, 0.37, 2.00, -0.44, 0.068]].forEach(function (b) {
    vtube([[b[0], b[1], b[2]], [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], [b[3], b[4], b[5]]], {
      segs: 14, radial: 14, mat: aortic, pulse: 0.05, cap: 'cut', r: taper(b[6] * 1.3, b[6]), hold: fixed
    });
  });

  /* ---- Pulmonary trunk from the conus, dividing beneath the arch. ---- */
  vtube([[0.10, 0.34, 0.30], [0.06, 0.60, 0.33], [0.09, 0.85, 0.26], [0.20, 1.04, 0.14], [0.28, 1.12, 0.05]], {
    segs: 36, radial: 20, mat: pulmA, pulse: 0.085,
    r: function (t) { return 0.172 + 0.014 * Math.exp(-Math.pow((t - 0.5) / 0.12, 2)) - 0.03 * K.sm(0.5, 1, t); },
    hold: function (t) { return 1 - K.sm(0.4, 0.85, t); }
  });
  vtube([[0.26, 1.11, 0.06], [0.52, 1.19, -0.05], [0.86, 1.25, -0.14], [1.14, 1.30, -0.19]], {
    segs: 24, radial: 16, mat: pulmA, pulse: 0.06, cap: 'cut', r: taper(0.128, 0.092), hold: fixed
  });
  vtube([[0.30, 1.13, 0.02], [0.02, 1.11, -0.22], [-0.45, 1.08, -0.37], [-0.95, 1.11, -0.42], [-1.28, 1.16, -0.40]], {
    segs: 30, radial: 16, mat: pulmA, pulse: 0.06, cap: 'cut', r: taper(0.124, 0.09), hold: fixed
  });
  /* Ligamentum arteriosum to the underside of the arch. */
  vtube([[0.30, 1.17, 0.02], [0.35, 1.30, -0.26], [0.40, 1.44, -0.52]], {
    segs: 10, radial: 8, mat: cord, r: taper(0.022, 0.02), hold: fixed
  });

  /* ---- Venae cavae and pulmonary veins. ---- */
  vtube([[-0.66, 0.52, -0.10], [-0.69, 1.05, -0.08], [-0.69, 1.55, -0.06], [-0.67, 2.0, -0.05]], {
    segs: 28, radial: 20, mat: venous, cap: 'cut', r: taper(0.158, 0.14),
    hold: function (t) { return 0.8 * (1 - K.sm(0.1, 0.6, t)); }
  });
  vtube([[-0.66, 0.16, -0.26], [-0.80, -0.35, -0.38], [-0.89, -0.92, -0.43], [-0.92, -1.45, -0.45]], {
    segs: 22, radial: 18, mat: venous, cap: 'cut', r: taper(0.16, 0.148), hold: fixed
  });
  [[-0.27, 0.64, -0.40, -1.12, 0.86, -0.47], [-0.25, 0.36, -0.42, -1.12, 0.40, -0.48],
   [0.56, 0.66, -0.38, 1.16, 0.82, -0.44], [0.57, 0.38, -0.40, 1.16, 0.38, -0.45]].forEach(function (v) {
    vtube([[v[0], v[1], v[2]], [(v[0] + v[3]) / 2, (v[1] + v[4]) / 2 - 0.02, (v[2] + v[5]) / 2 - 0.03], [v[3], v[4], v[5]]], {
      segs: 16, radial: 14, mat: pulmV, cap: 'cut', r: taper(0.09, 0.074),
      hold: function (t) { return 0.65 * (1 - K.sm(0.05, 0.5, t)); }
    });
  });

  /* ---- Coronary vessels, laid on the surface in (t, theta-degrees) space. ---- */
  function surfPath(keys, n, sink) {
    var pts = [], tts = [], thetas = [], i, j;
    /* Smooth interpolation through the keys. */
    var curve = new THREE.CatmullRomCurve3(keys.map(function (k) { return new THREE.Vector3(k[0], k[1] * PI / 180, 0); }));
    for (i = 0; i <= n; i++) {
      var p = curve.getPoint(i / n), q = X.surfUV(p.x, p.y);
      var off = sink ? sink(i / n) : 0.45;
      pts.push([q.x + q.nx * off, q.y + q.ny * off, q.z + q.nz * off]);
      tts.push(p.x);
      thetas.push(p.y);
    }
    return { pts: pts, tts: tts, thetas: thetas };
  }
  function coronary(keys, r0, r1, mat, sink) {
    var s = surfPath(keys, Math.max(24, keys.length * 9), sink);
    /* Offset by a fraction of the local radius so the vessel sits proud of the fat. */
    var pts = s.pts.map(function (p, i) {
      var q = X.surfUV(s.tts[i], s.thetas[i]);
      var r = K.lerp(r0, r1, i / (s.pts.length - 1));
      var off = (sink ? sink(i / (s.pts.length - 1)) : 0.5) * r;
      return [q.x + q.nx * off, q.y + q.ny * off, q.z + q.nz * off];
    });
    return vtube(pts, { segs: pts.length, radial: 8, mat: mat, r: taper(r0, r1), cap: 'dome', tts: s.tts, shadow: false });
  }
  function dive(a, b) { return function (t) { return K.lerp(a, b, K.sm(0.55, 1, t)); }; }

  /* Left coronary: main stem, anterior descending with diagonals and septals, circumflex with marginals. */
  (function () {
    var end = X.surfUV(0.75, 60 * PI / 180);
    vtube([[-0.07, 0.55, 0.13], [-0.03, 0.52, 0.22], [end.x + end.nx * 0.01, end.y + end.ny * 0.01, end.z + end.nz * 0.01]], {
      segs: 12, radial: 12, mat: artery, r: taper(0.031, 0.027), tts: [0.76, 0.755, 0.75]
    });
  })();
  coronary([[0.75, 60], [0.66, 63], [0.55, 65], [0.44, 68], [0.33, 72], [0.22, 76], [0.12, 81], [0.05, 86], [0.015, 93]], 0.027, 0.008, artery);
  coronary([[0.60, 64], [0.50, 46], [0.40, 30], [0.33, 18]], 0.017, 0.006, artery);
  coronary([[0.45, 67], [0.35, 51], [0.26, 37], [0.20, 27]], 0.015, 0.006, artery);
  coronary([[0.30, 73], [0.21, 61], [0.14, 49]], 0.013, 0.005, artery);
  coronary([[0.55, 67], [0.47, 75], [0.42, 79]], 0.008, 0.002, artery, dive(0.45, -0.6));
  coronary([[0.38, 71], [0.31, 78], [0.27, 81]], 0.007, 0.002, artery, dive(0.45, -0.6));
  coronary([[0.74, 50], [0.72, 33], [0.705, 15], [0.70, -2], [0.695, -18], [0.69, -34], [0.685, -50]], 0.024, 0.010, artery);
  coronary([[0.70, 9], [0.58, 7], [0.46, 5], [0.36, 3]], 0.014, 0.005, artery);
  coronary([[0.695, -21], [0.57, -25], [0.45, -29]], 0.012, 0.005, artery);

  /* Right coronary: conus and RV branches, acute marginal, posterior descending at the crux. */
  (function () {
    var end = X.surfUV(0.73, 102 * PI / 180);
    vtube([[-0.18, 0.53, 0.09], [-0.16, 0.50, 0.18], [end.x + end.nx * 0.01, end.y + end.ny * 0.01, end.z + end.nz * 0.01]], {
      segs: 12, radial: 12, mat: artery, r: taper(0.028, 0.026), tts: [0.74, 0.735, 0.73]
    });
  })();
  coronary([[0.73, 102], [0.72, 120], [0.71, 142], [0.705, 165], [0.70, 188], [0.695, 210], [0.69, 231], [0.685, 249]], 0.026, 0.013, artery);
  coronary([[0.72, 105], [0.66, 101], [0.60, 98]], 0.010, 0.004, artery);
  coronary([[0.705, 151], [0.60, 147], [0.50, 143]], 0.011, 0.004, artery);
  coronary([[0.70, 201], [0.58, 205], [0.44, 208], [0.30, 211], [0.20, 213]], 0.014, 0.005, artery);
  coronary([[0.685, 238], [0.58, 236], [0.46, 233], [0.34, 229], [0.22, 224], [0.12, 218], [0.05, 212]], 0.019, 0.008, artery);
  coronary([[0.685, 232], [0.58, 220], [0.48, 210]], 0.012, 0.005, artery);

  /* Cardiac veins: great cardiac vein into the coronary sinus, middle and small cardiac veins. */
  coronary([[0.16, 88], [0.30, 83], [0.45, 78], [0.60, 73], [0.72, 69], [0.715, 46], [0.71, 20], [0.705, -4]], 0.009, 0.021, vein);
  coronary([[0.705, -2], [0.70, -30], [0.695, -60], [0.69, -88]], 0.030, 0.024, vein);
  coronary([[0.12, 211], [0.25, 217], [0.40, 223], [0.55, 228], [0.68, 232]], 0.007, 0.017, vein);
  coronary([[0.695, 196], [0.69, 224], [0.688, 246]], 0.013, 0.007, vein);
  coronary([[0.70, -38], [0.58, -44], [0.46, -50]], 0.011, 0.005, vein);
};
