/* Great vessels, auricles and coronary circulation of the intact heart (see js/heartext.js). */
HeartExt.dress = function (g, H, E) {
  'use strict';
  var K = HeartKit, X = HeartExt, PI = Math.PI;
  function dressVessel(mat, kind, scatter) {
    if (typeof HeartTex === 'object' && HeartTex.vessel) {
      var tex = HeartTex.vessel(kind);
      mat.map = tex.tint;
      mat.bumpMap = tex.bump;
      mat.bumpScale = 0.004;
    }
    mat.sheen = K.lin(kind === 'vein' || kind === 'pulm' ? 0x243056 : 0x6a3028);
    K.flesh(mat, scatter);
    return mat;
  }
  /* Aorta is pale and fibroelastic; the pulmonary trunk is thinner and cooler; venae cavae are darker adventitia. */
  var aortic = dressVessel(K.tissue(0xa84e48, 0.44, 0.34), 'aorta', 0.16);
  var venous = dressVessel(K.tissue(0x3d4c78, 0.58, 0.16), 'vein', 0.12);
  var pulmV = dressVessel(K.tissue(0xb48480, 0.5, 0.22), 'pulmvein', 0.16);
  var auricle = K.tissue(0x7a3034, 0.46, 0.42), artery = K.tissue(0x9c2428, 0.3, 0.68), vein = K.tissue(0x2a3c78, 0.36, 0.52);
  var cord = K.tissue(0xe0cfb0, 0.6, 0.2);
  var pulmA = dressVessel(K.tissue(0x7a86b4, 0.44, 0.32), 'pulm', 0.2);
  var bedA = K.tissue(0x6a2428, 0.7, 0.06), bedV = K.tissue(0x243056, 0.68, 0.06);
  auricle.sheen = K.lin(0x5a2424);
  K.flesh(auricle, 0.26);
  K.flesh(artery, 0.16);
  K.flesh(vein, 0.12);
  artery.sheen = K.lin(0x5a1818);
  vein.sheen = K.lin(0x1c2850);
  [aortic, venous, pulmA, pulmV].forEach(function (m) { m.side = THREE.DoubleSide; });

  /* Tube whose radius follows rf(t), t = 0 at the first point. */
  /* hold(t) = how firmly that part of the vessel follows the heart (1) or stays put (0). */
  function shaped(pts, segs, radial, rf, mat, flat, hold) {
    var curve = new THREE.CatmullRomCurve3(pts.map(K.v3));
    var geo = new THREE.TubeGeometry(curve, segs, 1, radial, false), p = geo.attributes.position, c = new THREE.Vector3();
    var pulses = mat === aortic || mat === pulmA, axis = pulses ? new Float32Array(p.count * 3) : null, held = hold ? new Float32Array(p.count) : null;
    for (var i = 0; i <= segs; i++) {
      curve.getPointAt(i / segs, c);
      var r = rf(i / segs);
      for (var j = 0; j <= radial; j++) {
        var k = i * (radial + 1) + j;
        p.setXYZ(k, c.x + (p.getX(k) - c.x) * r, c.y + (p.getY(k) - c.y) * r, c.z + (p.getZ(k) - c.z) * r * (flat || 1));
        if (axis) { axis[k * 3] = c.x; axis[k * 3 + 1] = c.y; axis[k * 3 + 2] = c.z; }
        if (held) held[k] = hold(i / segs);
      }
    }
    geo.computeVertexNormals();
    var m = new THREE.Mesh(geo, mat);
    if (axis) { m.userData.axis = axis; m.userData.pulse = mat === aortic ? 0.085 : 0.1; m.userData.hold = held; }
    if (mat === auricle) H.track(m); /* only myocardium takes the activation glow */
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    E.soft.push(m);
    return m;
  }
  function taper(a, b) { return function (t) { return K.lerp(a, b, t); }; }

  /* A cut vessel end: a ring of wall around a dark lumen, so the tube does not read as a hollow pipe. */
  function mouth(pts, atEnd, r, wall, lumen) {
    var curve = new THREE.CatmullRomCurve3(pts.map(K.v3));
    var t = atEnd ? 1 : 0, p = curve.getPoint(t), tan = curve.getTangent(t);
    if (!atEnd) tan.negate();
    var q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan);
    var ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.62, r * 1.02, 22), wall);
    var hole = new THREE.Mesh(new THREE.CircleGeometry(r * 0.64, 22), new THREE.MeshBasicMaterial({ color: K.lin(lumen), side: THREE.DoubleSide }));
    /* Bake the placement into the vertices: the beat deforms raw positions, not mesh transforms. */
    [ring, hole].forEach(function (m, i) {
      m.geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(q));
      m.geometry.translate(p.x + tan.x * (i ? -0.004 : 0.001), p.y + tan.y * (i ? -0.004 : 0.001), p.z + tan.z * (i ? -0.004 : 0.001));
      m.castShadow = true;
      g.add(m);
      E.soft.push(m);
    });
  }

  /* Aorta: sinuses of Valsalva, ascending limb behind the pulmonary trunk, then the arch, which runs
     backwards as much as leftwards so that the descending limb lies behind the heart. */
  var AO = [[-0.06, 0.44, 0.04], [-0.24, 0.86, 0.08], [-0.34, 1.24, 0.05], [-0.22, 1.56, -0.08], [0.08, 1.68, -0.3], [0.36, 1.52, -0.52], [0.46, 1.1, -0.68], [0.46, 0.2, -0.76], [0.44, -0.7, -0.78]];
  shaped(AO, 80, 24,
    function (t) { return 0.2 + 0.04 * Math.exp(-Math.pow((t - 0.07) / 0.05, 2)) - 0.05 * K.sm(0.3, 0.6, t); }, aortic, 1,
    function (t) { return 1 - K.sm(0.12, 0.34, t); });
  function fixed() { return 0; }
  [[-0.2, 1.56, -0.08, -0.3, 2.0, -0.06, 0.085], [0.04, 1.68, -0.26, 0.06, 2.04, -0.22, 0.064], [0.26, 1.6, -0.44, 0.38, 2.0, -0.44, 0.072]].forEach(function (b) {
    var pts = [[b[0], b[1], b[2]], [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], [b[3], b[4], b[5]]];
    shaped(pts, 10, 12, taper(b[6] * 1.25, b[6]), aortic, 1, fixed);
  });
  /* Pulmonary trunk leaves the conus anteriorly and divides beneath the arch. */
  shaped([[-0.14, 0.1, 0.12], [-0.08, 0.44, 0.24], [0.0, 0.72, 0.28], [0.12, 0.96, 0.21], [0.28, 1.14, 0.07], [0.36, 1.2, -0.02]], 32, 22,
    function (t) { return 0.18 + 0.02 * Math.exp(-Math.pow((t - 0.45) / 0.1, 2)) - 0.04 * K.sm(0.45, 1, t); }, pulmA, 1,
    function (t) { return 1 - K.sm(0.45, 0.9, t); });
  var LPA = [[0.26, 1.15, 0.03], [0.6, 1.22, -0.1], [0.9, 1.26, -0.18], [1.2, 1.32, -0.22]];
  var RPA = [[0.36, 1.17, 0.0], [0.0, 1.12, -0.32], [-0.6, 1.1, -0.44], [-1.14, 1.16, -0.42]];
  shaped(LPA, 20, 16, taper(0.135, 0.095), pulmA, 1, fixed);
  shaped(RPA, 26, 16, taper(0.13, 0.095), pulmA, 1, fixed);
  /* Ligamentum arteriosum, from the pulmonary bifurcation to the underside of the arch. */
  shaped([[0.4, 1.27, -0.06], [0.39, 1.32, -0.28], [0.37, 1.38, -0.46]], 8, 8, taper(0.024, 0.024), cord);
  /* Venae cavae and the four pulmonary veins. */
  var SVC = [[-0.7, 0.5, -0.12], [-0.72, 1.0, -0.1], [-0.72, 1.5, -0.08], [-0.7, 2.0, -0.08]];
  var IVC = [[-0.76, 0.1, -0.38], [-0.9, -0.5, -0.44], [-0.97, -1.0, -0.46], [-0.98, -1.5, -0.46]];
  shaped(SVC, 24, 20, taper(0.16, 0.14), venous);
  mouth(SVC, true, 0.14, venous, 0x0c1430);
  shaped(IVC, 20, 16, taper(0.16, 0.15), venous);
  mouth(IVC, true, 0.15, venous, 0x0c1430);
  E.soft.pop(); E.soft.pop(); E.soft.pop(); /* the IVC and its cut end stay with the diaphragm */
  [[0.74, 0.58, -0.34, 1.34, 0.7, -0.42], [0.74, 0.34, -0.38, 1.34, 0.3, -0.44], [-0.3, 0.62, -0.48, -1.12, 0.84, -0.48], [-0.3, 0.42, -0.5, -1.12, 0.5, -0.48]].forEach(function (v) {
    var pts = [[v[0], v[1], v[2]], [(v[0] + v[3]) / 2, (v[1] + v[4]) / 2 - 0.02, (v[2] + v[5]) / 2 - 0.03], [v[3], v[4], v[5]]];
    shaped(pts, 12, 14, taper(0.1, 0.08), pulmV);
    mouth(pts, true, 0.08, pulmV, 0x3a0c10);
  });

  /* Auricles: crenellated pouches that wrap forwards around the arterial roots. */
  function lobe(pts, r) {
    var m = shaped(pts, 32, 18, function (t) {
      /* Crenellations deepen toward the tip, which closes rather than ending as an open ring. */
      return r * (1 - 0.94 * Math.pow(t, 1.45)) * (1 + 0.16 * Math.sin(t * 46) * K.sm(0.18, 0.42, t) + 0.06 * Math.sin(t * 17));
    }, auricle, 0.58);
    m.userData.pouch = true;
    return m;
  }
  lobe([[-0.9, 0.28, 0.0], [-0.82, 0.44, 0.17], [-0.68, 0.53, 0.27], [-0.52, 0.55, 0.34], [-0.42, 0.52, 0.37]], 0.18);
  lobe([[0.92, 0.4, -0.08], [0.84, 0.5, 0.1], [0.7, 0.53, 0.22], [0.56, 0.5, 0.3], [0.47, 0.45, 0.33]], 0.16);

  /* Epicardial vessels are laid on the surface, so they ride the same wall motion. */
  var lift = 0.007;
  function atLift(y, phi, L) {
    var q = X.surf(y, phi), c = X.lut(y)[0], dx = q.x - c, n = Math.sqrt(dx * dx + q.z * q.z) || 1;
    return [q.x + dx / n * L, q.y, q.z + q.z / n * L];
  }
  function at(y, phi) { return atLift(y, phi, lift); }
  function sink(pts, amt) {
    return pts.map(function (p) {
      var c = X.lut(p[1])[0], dx = p[0] - c, n = Math.sqrt(dx * dx + p[2] * p[2]) || 1;
      return [p[0] - dx / n * amt, p[1], p[2] - p[2] / n * amt];
    });
  }
  function onGroove(phi) {
    var y = 0.14;
    for (var i = 0; i < 4; i++) y = X.grooveY(X.surf(y, phi).x);
    return at(y - 0.01, phi);
  }
  function path(n, fn) {
    var pts = [];
    for (var i = 0; i <= n; i++) pts.push(fn(i / n, i));
    return pts;
  }
  function face(x0, y0, x1, y1, back, bend) {
    return path(8, function (t, i) {
      var y = K.lerp(y0, y1, t), x = K.lerp(x0, x1, t) + (bend || 0) * Math.sin(t * PI) + 0.012 * Math.sin(i * 2.1);
      return at(y, X.phiAt(x, y, back));
    });
  }
  function run(pts, r0, r1, mat) {
    /* A soft bed under each coronary so the vessel sits in the fat rather than on top of it. */
    var bed = mat === vein ? bedV : bedA;
    shaped(sink(pts, 0.008), pts.length * 4, 7, taper(r0 * 1.32, r1 * 1.28), bed);
    return shaped(pts, pts.length * 5, 8, taper(r0, r1), mat);
  }

  /* Left coronary: anterior descending with diagonals, circumflex with an obtuse marginal. */
  run(path(16, function (t, i) { var y = K.lerp(0.25, -1.22, t); return at(y, X.phiAt(X.ladX(y) + 0.014 * Math.sin(i * 1.9), y)); }), 0.026, 0.01, artery);
  run(face(X.ladX(-0.02), -0.02, 0.88, -0.48, false, 0.04), 0.015, 0.006, artery);
  run(face(X.ladX(-0.28), -0.28, 0.7, -0.7, false, 0.03), 0.012, 0.005, artery);
  run(face(X.ladX(-0.5), -0.5, 0.82, -0.98, false, 0.03), 0.012, 0.005, artery);
  run(face(X.ladX(-0.18), -0.18, 0.02, -0.58, false, -0.03), 0.011, 0.005, artery);
  run(face(X.ladX(-0.62), -0.62, 0.08, -0.95, false, -0.02), 0.01, 0.005, artery);
  /* Septal perforators dive into the anterior septum beside the LAD. */
  run(face(X.ladX(-0.22), -0.22, X.ladX(-0.34) - 0.08, -0.4, false, 0), 0.007, 0.004, artery);
  run(face(X.ladX(-0.55), -0.55, X.ladX(-0.68) - 0.07, -0.74, false, 0), 0.006, 0.003, artery);
  run(path(14, function (t) { return onGroove(K.lerp(0.34 * PI, -0.55 * PI, t)); }), 0.024, 0.011, artery);
  run(path(9, function (t) { return at(K.lerp(0.26, -0.78, t), K.lerp(0.02, 0.12, t) * PI); }), 0.015, 0.006, artery);
  run(path(8, function (t) { return at(K.lerp(0.18, -0.7, t), K.lerp(-0.18, -0.28, t) * PI); }), 0.012, 0.005, artery);
  /* Right coronary: conus branch, then round the right border to the crux, with acute marginal and posterior descending branches. */
  run(path(7, function (t) { return at(K.lerp(0.22, 0.02, t), K.lerp(0.72, 0.62, t) * PI); }), 0.01, 0.005, artery);
  run(path(18, function (t) { return onGroove(K.lerp(0.58 * PI, 1.52 * PI, t)); }), 0.025, 0.013, artery);
  run(face(-0.84, -0.02, -0.18, -1.02, false, -0.05), 0.014, 0.006, artery);
  run(face(-0.5, 0.05, -0.34, -0.52, false, 0.02), 0.011, 0.005, artery);
  run(face(-0.7, -0.15, -0.42, -0.78, false, -0.03), 0.01, 0.005, artery);
  run(path(12, function (t) { var y = K.lerp(0.1, -1.14, t); return at(y, X.phiAt(X.pdaX(y), y, true)); }), 0.02, 0.009, artery);
  run(path(8, function (t) { var y = K.lerp(0.02, -0.55, t); return at(y, X.phiAt(X.pdaX(y) + 0.16, y, true)); }), 0.011, 0.005, artery);
  /* Cardiac veins follow the arteries: great cardiac vein, coronary sinus, middle and small cardiac veins, posterior vein of the left ventricle. */
  run(path(14, function (t, i) { var y = K.lerp(0.2, -1.08, t); return at(y, X.phiAt(X.ladX(y) + 0.055 + 0.01 * Math.sin(i * 2.3), y)); }), 0.02, 0.008, vein);
  run(path(12, function (t) { var p = onGroove(K.lerp(-0.08 * PI, -0.85 * PI, t)); p[1] += 0.035; return p; }), 0.038, 0.028, vein);
  run(path(10, function (t) { var y = K.lerp(0.06, -1.02, t); return at(y, X.phiAt(X.pdaX(y) - 0.055, y, true)); }), 0.018, 0.008, vein);
  run(path(10, function (t) { var p = onGroove(K.lerp(1.15 * PI, 1.48 * PI, t)); p[1] -= 0.03; return p; }), 0.014, 0.008, vein);
  run(path(8, function (t) { return at(K.lerp(0.16, -0.62, t), K.lerp(-0.32, -0.4, t) * PI); }), 0.012, 0.006, vein);
};
