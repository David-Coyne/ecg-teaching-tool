/* The intact heart seen from outside, in the same frame as the coronal section
   (x = patient's left, y = superior, z = anterior).
   The myocardial mass is lofted along the cardiac long axis from apex to base.
   Each cross-section is the smooth union of chamber-shaped components: a round
   left ventricle, a crescentic right ventricle wrapping it anteriorly, the two
   atria above the atrioventricular groove, the right-ventricular outflow tract
   and the atrial appendages. Where components meet, the surface falls into the
   interventricular grooves; a pinch at the groove level forms the
   atrioventricular groove, and epicardial fat pads fill the grooves. */
var HeartExt = (function () {
  'use strict';
  var K = HeartKit, PI = Math.PI, E = null;
  /* 150x120 keeps the silhouette smooth at pane size for roughly
     two-thirds of the old vertex and triangle count. */
  var NT = 150, NTH = 120;

  /* Long axis, apex to atrial roof. The apex points left, anterior and down. */
  var AXIS = [[0.64, -1.30, 0.20], [0.46, -0.95, 0.17], [0.28, -0.55, 0.12], [0.15, -0.18, 0.06],
              [0.08, 0.16, 0.01], [0.03, 0.48, -0.04], [0.00, 0.76, -0.08], [-0.02, 0.97, -0.10]];
  var axisCurve = new THREE.CatmullRomCurve3(AXIS.map(K.v3));

  /* Smooth keyframe interpolation over t (0 = apex, 1 = atrial roof). */
  function keys(tab) {
    return function (t) {
      if (t <= tab[0][0]) return tab[0][1];
      for (var i = 1; i < tab.length; i++) {
        if (t <= tab[i][0]) {
          var a = tab[i - 1], b = tab[i], s = (t - a[0]) / (b[0] - a[0]);
          return K.lerp(a[1], b[1], s * s * (3 - 2 * s));
        }
      }
      return tab[tab.length - 1][1];
    };
  }
  function constK(v) { return function () { return v; }; }

  /* Cross-section components in the (u = patient-left, v = anterior) plane.
     e: ellipticity (radius modulation cos2), ea: angle of the wide axis. */
  var COMP = [
    /* Left ventricle: round, posterior-left, alone forms the apex. */
    { cu: keys([[0, 0.05], [0.15, 0.16], [0.3, 0.22], [1, 0.22]]), cv: keys([[0, -0.03], [0.2, -0.09], [1, -0.10]]), e: 0.03, ea: 0.4,
      r: keys([[0, 0.0], [0.03, 0.19], [0.08, 0.33], [0.15, 0.44], [0.28, 0.55], [0.48, 0.65], [0.64, 0.67], [0.71, 0.60], [0.79, 0.42], [0.89, 0.26], [1, 0.10]]) },
    /* Right ventricle: crescent wrapping the LV anteriorly and to the right; absent at the apex. */
    { cu: keys([[0, -0.06], [0.2, -0.22], [0.35, -0.28], [1, -0.28]]), cv: keys([[0, 0.06], [0.2, 0.15], [1, 0.18]]), e: 0.11, ea: 0.0,
      r: keys([[0, 0.0], [0.09, 0.04], [0.17, 0.32], [0.30, 0.52], [0.48, 0.65], [0.64, 0.67], [0.71, 0.58], [0.79, 0.36], [0.89, 0.18], [1, 0.06]]) },
    /* Right atrium: right-sided mass above the groove. */
    { cu: constK(-0.48), cv: constK(0.02), e: 0.05, ea: 0.2,
      r: keys([[0.52, 0.0], [0.64, 0.20], [0.74, 0.35], [0.85, 0.40], [0.94, 0.32], [1, 0.18]]) },
    /* Left atrium: posterior, central-left. */
    { cu: constK(0.16), cv: constK(-0.24), e: 0.04, ea: 0.0,
      r: keys([[0.52, 0.0], [0.64, 0.22], [0.74, 0.38], [0.85, 0.43], [0.94, 0.33], [1, 0.19]]) },
    /* Right-ventricular outflow (conus): rises anteriorly to the pulmonary root. */
    { cu: constK(0.04), cv: constK(0.34), e: 0.02, ea: 0.0,
      r: keys([[0.56, 0.0], [0.65, 0.17], [0.73, 0.23], [0.81, 0.16], [0.89, 0.05], [1, 0.0]]) },
    /* Aortic root fullness at the centre of the base. */
    { cu: constK(-0.03), cv: constK(0.05), e: 0.0, ea: 0.0,
      r: keys([[0.58, 0.0], [0.69, 0.18], [0.79, 0.21], [0.87, 0.13], [0.95, 0.04], [1, 0.0]]) },
    /* Right atrial appendage: wraps forward around the aortic root. */
    { cu: constK(-0.34), cv: constK(0.32), e: 0.10, ea: 0.5,
      r: keys([[0.70, 0.0], [0.79, 0.16], [0.86, 0.19], [0.92, 0.11], [1, 0.0]]) },
    /* Left atrial appendage: wraps forward around the pulmonary trunk. */
    { cu: constK(0.44), cv: constK(0.26), e: 0.10, ea: -0.5,
      r: keys([[0.68, 0.0], [0.77, 0.15], [0.84, 0.18], [0.91, 0.10], [1, 0.0]]) }
  ];

  function smin(a, b, k) {
    var h = K.clamp(0.5 + 0.5 * (b - a) / k, 0, 1);
    return K.lerp(b, a, h) - k * h * (1 - h);
  }
  /* Component values at one t, cached per loft row (rows are built in order). */
  var rowT = -1, rowC = [];
  function compsAt(t) {
    if (t === rowT) return rowC;
    rowT = t; rowC = [];
    for (var i = 0; i < COMP.length; i++) {
      var c = COMP[i], r = c.r(t);
      if (r > 0.001) rowC.push({ cu: c.cu(t), cv: c.cv(t), r: r, e: c.e, ea: c.ea });
    }
    return rowC;
  }
  function field(u, v, t) {
    var cs = compsAt(t), f = 1e9;
    for (var i = 0; i < cs.length; i++) {
      var c = cs[i], du = u - c.cu, dv = v - c.cv;
      var d = Math.sqrt(du * du + dv * dv) - c.r * (c.e ? 1 + c.e * Math.cos(2 * (Math.atan2(dv, du) - c.ea)) : 1);
      f = smin(f, d, 0.07);
    }
    return f;
  }

  /* The atrioventricular groove sits a little lower on the right. */
  function tGroove(theta) { return 0.692 + 0.030 * Math.cos(theta); }
  function ladTheta(t) { return K.lerp(1.54, 1.08, K.sm(0.04, 0.72, t)); }   /* ~88deg at apex, ~62deg at base */
  function pdaTheta(t) { return K.lerp(3.70, 4.12, K.sm(0.05, 0.65, t)); }   /* ~212deg to ~236deg */
  function angDiff(a, b) {
    var d = (a - b) % (2 * PI);
    if (d > PI) d -= 2 * PI; if (d < -PI) d += 2 * PI;
    return d;
  }
  function gauss(x) { return Math.exp(-x * x); }

  /* Epicardial fat: fills the grooves, pads the arterial roots and the acute margin. */
  function fatAt(t, theta) {
    var vent = 1 - K.sm(0.68, 0.80, t);
    var f = 0.90 * gauss((t - tGroove(theta)) / 0.036);
    f = Math.max(f, 0.85 * gauss(angDiff(theta, ladTheta(t)) / 0.13) * vent * K.sm(0.02, 0.12, t));
    f = Math.max(f, 0.85 * gauss(angDiff(theta, pdaTheta(t)) / 0.13) * vent * K.sm(0.02, 0.12, t));
    f = Math.max(f, 0.55 * gauss((t - 0.77) / 0.07) * gauss(angDiff(theta, 1.35) / 0.55));
    f = Math.max(f, 0.38 * gauss(angDiff(theta, 3.55) / 0.30) * vent * K.sm(0.15, 0.35, t));
    f = Math.max(f, 0.30 * gauss((t - 0.86) / 0.06) * gauss(angDiff(theta, 2.6) / 0.7));
    return K.clamp(f, 0, 1);
  }

  /* Contour radius at (t, theta): smooth union, groove pinches, fat fill, margins. */
  function radius(t, theta) {
    var cu = Math.cos(theta), sv = Math.sin(theta), lo = 0.0, hi = 1.35, mid, i;
    for (i = 0; i < 19; i++) {
      mid = (lo + hi) / 2;
      if (field(mid * cu, mid * sv, t) < 0) lo = mid; else hi = mid;
    }
    var r = (lo + hi) / 2;
    var vent = 1 - K.sm(0.68, 0.80, t);
    r *= 1 - 0.10 * gauss((t - tGroove(theta)) / 0.030) * (0.78 + 0.22 * Math.cos(theta - 0.5));
    r *= 1 - 0.055 * gauss(angDiff(theta, ladTheta(t)) / 0.085) * vent;
    r *= 1 - 0.055 * gauss(angDiff(theta, pdaTheta(t)) / 0.085) * vent;
    /* The acute margin is a sharp right-inferior ridge; the diaphragmatic face is flatter. */
    r *= 1 + 0.065 * gauss(angDiff(theta, 3.55) / 0.14) * vent;
    r *= 1 - 0.035 * gauss(angDiff(theta, 4.85) / 0.55) * vent;
    /* Fat pads bulge gently and lobulate. */
    var fat = fatAt(t, theta);
    r += fat * 0.026 * (0.60 + 0.40 * Math.sin(theta * 23 + t * 41) * Math.sin(theta * 7 - t * 17));
    /* Close the atrial roof into a dome. */
    r *= 1 - 0.72 * K.sm(0.95, 1.0, t);
    return Math.max(r, 0.004);
  }

  /* Parallel-transport frames along the axis; theta = 0 at the left border, PI/2 anterior. */
  var FRAMES = [];
  (function () {
    var T = new THREE.Vector3(), Tprev = new THREE.Vector3(), L = new THREE.Vector3(), N = new THREE.Vector3();
    var q = new THREE.Quaternion(), Xw = new THREE.Vector3(1, 0, 0);
    for (var i = 0; i < NT; i++) {
      var t = i / (NT - 1);
      axisCurve.getTangent(t, T).normalize();
      if (i === 0) {
        N.crossVectors(Xw, T).normalize();
        L.crossVectors(T, N).normalize();
      } else {
        q.setFromUnitVectors(Tprev, T);
        L.applyQuaternion(q); N.applyQuaternion(q);
        L.addScaledVector(T, -L.dot(T)).normalize();
        N.crossVectors(L, T).normalize();
        L.crossVectors(T, N).normalize();
      }
      Tprev.copy(T);
      var A = axisCurve.getPoint(t);
      FRAMES.push({ t: t, A: A, L: L.clone(), N: N.clone(), T: T.clone() });
    }
  })();

  /* Loft grid: positions, fat, and deformation weights per vertex. */
  var GRID = null;
  function buildGrid() {
    var pos = new Float32Array(NT * (NTH + 1) * 3);
    var fat = new Float32Array(NT * (NTH + 1));
    var i, j;
    for (j = 0; j < NT; j++) {
      var F = FRAMES[j], t = F.t;
      for (i = 0; i <= NTH; i++) {
        var theta = i / NTH * 2 * PI, r = radius(t, theta);
        var cu = Math.cos(theta), sv = Math.sin(theta), k = (j * (NTH + 1) + i) * 3;
        pos[k] = F.A.x + (F.L.x * cu + F.N.x * sv) * r;
        pos[k + 1] = F.A.y + (F.L.y * cu + F.N.y * sv) * r;
        pos[k + 2] = F.A.z + (F.L.z * cu + F.N.z * sv) * r;
        fat[j * (NTH + 1) + i] = fatAt(t, theta);
      }
    }
    GRID = { pos: pos, fat: fat };
    return GRID;
  }

  /* Bilinear surface lookup for dressing (coronaries ride this). */
  function surfUV(t, theta) {
    if (!GRID) buildGrid();
    var ft = K.clamp(t, 0, 1) * (NT - 1), j = Math.min(NT - 2, Math.floor(ft)), fj = ft - j;
    var th = ((theta % (2 * PI)) + 2 * PI) % (2 * PI), fi = th / (2 * PI) * NTH, i = Math.floor(fi) % NTH, fii = fi - Math.floor(fi);
    var row = (NTH + 1) * 3, a = j * row + i * 3, b = a + 3, c = a + row, d = c + 3, P = GRID.pos;
    var o = {
      x: K.lerp(K.lerp(P[a], P[b], fii), K.lerp(P[c], P[d], fii), fj),
      y: K.lerp(K.lerp(P[a + 1], P[b + 1], fii), K.lerp(P[c + 1], P[d + 1], fii), fj),
      z: K.lerp(K.lerp(P[a + 2], P[b + 2], fii), K.lerp(P[c + 2], P[d + 2], fii), fj),
      fat: 0
    };
    var fa = j * (NTH + 1) + i;
    o.fat = K.lerp(K.lerp(GRID.fat[fa], GRID.fat[fa + 1], fii),
                   K.lerp(GRID.fat[fa + NTH + 1], GRID.fat[fa + NTH + 2], fii), fj);
    /* Outward normal from grid neighbours. */
    var e = 0.004, p1 = surfRaw(t, theta + e), p2 = surfRaw(t, theta - e), p3 = surfRaw(t + e, theta), p4 = surfRaw(t - e, theta);
    var ux = p1.x - p2.x, uy = p1.y - p2.y, uz = p1.z - p2.z, vx = p3.x - p4.x, vy = p3.y - p4.y, vz = p3.z - p4.z;
    var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    var l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    /* Point away from the axis. */
    var F = FRAMES[Math.round(K.clamp(t, 0, 1) * (NT - 1))];
    if (nx * (o.x - F.A.x) + ny * (o.y - F.A.y) + nz * (o.z - F.A.z) < 0) { nx = -nx; ny = -ny; nz = -nz; }
    o.nx = nx / l; o.ny = ny / l; o.nz = nz / l;
    o.rel = t - tGroove(th);
    return o;
  }
  function surfRaw(t, theta) {
    var ft = K.clamp(t, 0, 1) * (NT - 1), j = Math.min(NT - 2, Math.floor(ft)), fj = ft - j;
    var th = ((theta % (2 * PI)) + 2 * PI) % (2 * PI), fi = th / (2 * PI) * NTH, i = Math.floor(fi) % NTH, fii = fi - Math.floor(fi);
    var row = (NTH + 1) * 3, a = j * row + i * 3, b = a + 3, c = a + row, d = c + 3, P = GRID.pos;
    return {
      x: K.lerp(K.lerp(P[a], P[b], fii), K.lerp(P[c], P[d], fii), fj),
      y: K.lerp(K.lerp(P[a + 1], P[b + 1], fii), K.lerp(P[c + 1], P[d + 1], fii), fj),
      z: K.lerp(K.lerp(P[a + 2], P[b + 2], fii), K.lerp(P[c + 2], P[d + 2], fii), fj)
    };
  }

  /* Deformation weights. The coronal warp is linear in (lv, rv, a, cpr), so each
     vertex stores its four basis displacements, extracted once from HeartSection. */
  function weightsFor(x, y, z, t, out) {
    var w = out || {};
    HeartSection.setField({ lv: 1, rv: 0, a: 0, cpr: 0, quiverA: 0, quiverV: 0, simMs: 0 });
    HeartSection.warp(x, y); w.dlx = HeartSection.P.x - x; w.dly = HeartSection.P.y - y;
    HeartSection.setField({ lv: 0, rv: 1, a: 0, cpr: 0, quiverA: 0, quiverV: 0, simMs: 0 });
    HeartSection.warp(x, y); w.drx = HeartSection.P.x - x; w.dry = HeartSection.P.y - y;
    HeartSection.setField({ lv: 0, rv: 0, a: 1, cpr: 0, quiverA: 0, quiverV: 0, simMs: 0 });
    HeartSection.warp(x, y); w.dax = HeartSection.P.x - x; w.day = HeartSection.P.y - y;
    HeartSection.setField({ lv: 0, rv: 0, a: 0, cpr: 1, quiverA: 0, quiverV: 0, simMs: 0 });
    HeartSection.warp(x, y); w.dcx = HeartSection.P.x - x; w.dcy = HeartSection.P.y - y;
    if (t != null) {
      var apical = K.sm(0.55, 0.05, t);
      w.wv = (1 - K.sm(0.66, 0.79, t)) * (0.55 + 0.45 * apical);
      w.wa = K.sm(0.68, 0.80, t) * (1 - K.sm(0.93, 1.0, t));
      w.tw = K.sm(0.64, 0.06, t);
    } else {
      w.wv = K.sm(0.3, -0.15, y) * (0.55 + 0.45 * K.sm(0.1, -1.25, y));
      w.wa = K.sm(0.12, 0.4, y) * (1 - K.sm(0.78, 1.0, y));
      w.tw = K.sm(0.1, -1.25, y);
    }
    return w;
  }

  /* Warp Jacobian basis per vertex (body only), so normals can be transformed
     analytically each frame instead of recomputed from the triangles. */
  function jacobianFor(x, y) {
    var h = 0.01, out = [];
    var mechs = [{ lv: 1, rv: 0, a: 0, cpr: 0 }, { lv: 0, rv: 1, a: 0, cpr: 0 }, { lv: 0, rv: 0, a: 1, cpr: 0 }, { lv: 0, rv: 0, a: 0, cpr: 1 }];
    for (var b = 0; b < 4; b++) {
      var m = mechs[b]; m.quiverA = 0; m.quiverV = 0; m.simMs = 0;
      HeartSection.setField(m);
      HeartSection.warp(x + h, y); var px = HeartSection.P.x, py = HeartSection.P.y;
      HeartSection.warp(x - h, y); var mx = HeartSection.P.x, my = HeartSection.P.y;
      HeartSection.warp(x, y + h); var qx = HeartSection.P.x, qy = HeartSection.P.y;
      HeartSection.warp(x, y - h); var rx = HeartSection.P.x, ry = HeartSection.P.y;
      out.push((px - mx) / (2 * h) - 1, (qx - rx) / (2 * h), (py - my) / (2 * h), (qy - ry) / (2 * h) - 1);
    }
    return out; /* per basis: dDx/dx, dDx/dy, dDy/dx, dDy/dy */
  }

  function registerSoft(mesh, opts) {
    opts = opts || {};
    var p = mesh.geometry.attributes.position, n = p.count;
    p.setUsage(THREE.DynamicDrawUsage);
    /* Rest-pose bounds are wrong once the wall moves; never cull these. */
    mesh.frustumCulled = false;
    var rest = new Float32Array(p.array);
    var W = new Float32Array(n * 11);
    /* Per-vertex phases for the organic wall wave and quiver, so the frame
       loop needs no atan2 or repeated phase arithmetic. */
    var phase = new Float32Array(n * 4);
    var wScratch = {};
    for (var i = 0; i < n; i++) {
      var t = opts.tt ? opts.tt[i] : null;
      var w = weightsFor(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2], t, wScratch);
      var rx = rest[i * 3], ry = rest[i * 3 + 1], rz = rest[i * 3 + 2];
      var theta = Math.atan2(rz, rx - 0.1), pk = i * 4;
      phase[pk] = ry * 5.2 + theta * 2.0 + Math.sin(theta * 3.0) * 0.7;
      phase[pk + 1] = ry * 4.0 + theta * 1.5;
      phase[pk + 2] = rx * 9 + ry * 6;
      phase[pk + 3] = rx * 12 + ry * 8;
      var k = i * 11;
      W[k] = w.dlx; W[k + 1] = w.dly; W[k + 2] = w.drx; W[k + 3] = w.dry;
      W[k + 4] = w.dax; W[k + 5] = w.day; W[k + 6] = w.dcx; W[k + 7] = w.dcy;
      W[k + 8] = w.wv; W[k + 9] = w.wa; W[k + 10] = w.tw;
    }
    mesh.userData.rest = rest;
    mesh.userData.W = W;
    mesh.userData.phase = phase;
    mesh.userData.axis = opts.axis || null;
    mesh.userData.hold = opts.hold || null;
    mesh.userData.pulse = opts.pulse || 0;
    if (opts.normals) {
      var JB = new Float32Array(n * 16);
      for (i = 0; i < n; i++) {
        var jb = jacobianFor(rest[i * 3], rest[i * 3 + 1]);
        for (var b = 0; b < 16; b++) JB[i * 16 + b] = jb[b];
      }
      mesh.userData.JB = JB;
      mesh.geometry.attributes.normal.setUsage(THREE.DynamicDrawUsage);
      mesh.userData.restN = new Float32Array(mesh.geometry.attributes.normal.array);
    }
    (opts.list || E.soft).push(mesh);
    return mesh;
  }

  function buildBody(g, H) {
    buildGrid();
    var pos = [], uv = [], idx = [], tt = [], i, j;
    for (j = 0; j < NT; j++) {
      for (i = 0; i <= NTH; i++) {
        var k = (j * (NTH + 1) + i) * 3;
        pos.push(GRID.pos[k], GRID.pos[k + 1], GRID.pos[k + 2]);
        uv.push(i / NTH, j / (NT - 1));
        tt.push(j / (NT - 1));
      }
    }
    /* Apex and roof caps. */
    var apexC = pos.length / 3;
    var F0 = FRAMES[0], F1 = FRAMES[NT - 1];
    pos.push(F0.A.x - F0.T.x * 0.03, F0.A.y - F0.T.y * 0.03, F0.A.z - F0.T.z * 0.03); uv.push(0.5, 0); tt.push(0);
    var roofC = pos.length / 3;
    pos.push(F1.A.x + F1.T.x * 0.05, F1.A.y + F1.T.y * 0.05, F1.A.z + F1.T.z * 0.05); uv.push(0.5, 1); tt.push(1);
    for (j = 0; j < NT - 1; j++) {
      for (i = 0; i < NTH; i++) {
        var a = j * (NTH + 1) + i, b = a + 1, d = a + NTH + 1, e = d + 1;
        idx.push(a, d, b, b, d, e);
      }
    }
    for (i = 0; i < NTH; i++) {
      idx.push(apexC, i + 1, i);
      var top = (NT - 1) * (NTH + 1) + i;
      idx.push(roofC, top, top + 1);
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    /* Wet epicardium: glossy serous coat over muscle and fat (maps painted in js/heartskin.js). */
    var mat = K.tissue(0xffffff, 0.42, 0.52, 0.20);
    mat.clearcoatRoughness = 0.24;
    mat.envMapIntensity = 0.82;
    /* The vendored Three (r128) takes sheen as a colour, not an intensity. */
    mat.sheen = K.lin(0x3d100e);
    if ('sheenRoughness' in mat) mat.sheenRoughness = 0.6;
    if (typeof HeartTex === 'object' && HeartTex.epicardium) {
      var tex = HeartTex.epicardium(function (u, v) {
        var q = surfUV(v, u * 2 * PI);
        return { fat: q.fat, rel: q.rel, fib: fibreAngle(v, u * 2 * PI), atr: K.sm(0.68, 0.80, v) };
      });
      mat.map = tex.tint;
      mat.bumpMap = tex.bump;
      mat.bumpScale = 0.016;
      if (tex.rough) { mat.roughnessMap = tex.rough; mat.roughness = 1.0; }
      if (tex.coat) mat.clearcoatRoughnessMap = tex.coat;
    } else mat.color.copy(K.lin(0x842226));
    var mesh = H.track(new THREE.Mesh(geo, mat));
    mesh.userData.seam = [NT, NTH];
    mesh.castShadow = mesh.receiveShadow = true;
    shade(mesh);
    g.add(mesh);
    registerSoft(mesh, { tt: tt, normals: true });
    return mesh;
  }

  /* Superficial fibre direction in (u, v) texture space: helical on the
     ventricles, winding into the apex; near-circumferential on the atria. */
  function fibreAngle(t, theta) {
    var atr = K.sm(0.68, 0.80, t);
    var du = K.lerp(0.42, 1.0, atr), dv = K.lerp(-1.0, -0.12, atr);
    return Math.atan2(dv, du);
  }

  /* Recompute normals and make them agree along the wrap seam. */
  function shade(mesh) {
    var geo = mesh.geometry, rows = mesh.userData.seam[0], cols = mesh.userData.seam[1];
    geo.computeVertexNormals();
    var n = geo.attributes.normal;
    for (var j = 0; j < rows; j++) {
      var a = j * (cols + 1), b = a + cols;
      var x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.sqrt(x * x + y * y + z * z) || 1;
      n.setXYZ(a, x / l, y / l, z / l);
      n.setXYZ(b, x / l, y / l, z / l);
    }
  }

  function build(g, H) {
    E = { group: g, soft: [], press: 0, last: performance.now() };
    E.body = buildBody(g, H);
    if (HeartExt.dress) HeartExt.dress(g, H, E);
    return E;
  }

  /* Twist axis: the coronal projection of the long axis, apex to base. */
  var TW0 = AXIS[0], TW1 = AXIS[4];
  function deform(mesh, lv, rv, a, cpr, zV, zA, tw, qv, qa, t) {
    var rest = mesh.userData.rest, W = mesh.userData.W, pos = mesh.geometry.attributes.position;
    var pa = pos.array;
    var axis = mesh.userData.axis, hold = mesh.userData.hold, swell = axis ? mesh.userData.pulse * E.press : 0;
    var JB = mesh.userData.JB, restN = mesh.userData.restN;
    var na = JB ? mesh.geometry.attributes.normal.array : null;
    var slope = (TW1[0] - TW0[0]) / (TW1[1] - TW0[1]);
    var phase = mesh.userData.phase, act = Math.max(lv, rv);
    for (var i = 0; i < pos.count; i++) {
      var i3 = i * 3;
      var x = rest[i3], y = rest[i3 + 1], z = rest[i3 + 2], k = i * 11;
      var px = x + lv * W[k] + rv * W[k + 2] + a * W[k + 4] + cpr * W[k + 6];
      var py = y + lv * W[k + 1] + rv * W[k + 3] + a * W[k + 5] + cpr * W[k + 7];
      var pz = z;
      if (axis) {
        /* Arteries distend with each ejection; beyond the pericardium the mediastinum holds them. */
        var h = hold ? hold[i] : 1, s = swell * (0.4 + 0.6 * h);
        var sx = x + (x - axis[i3]) * s, sy = y + (y - axis[i3 + 1]) * s, sz = z + (z - axis[i3 + 2]) * s;
        px = sx + (px - x) * h; py = sy + (py - y) * h; pz = sz + (pz - z) * h;
      }
      var zs = 1 - zV * W[k + 8] - zA * W[k + 9];
      pz *= zs;
      if (qv) pz += 0.02 * qv * W[k + 8] * Math.sin(t * 41 + phase[i * 4 + 2]);
      if (qa) pz += 0.016 * qa * W[k + 9] * Math.sin(t * 49 + phase[i * 4 + 3]);
      /* Organic wall motion: a travelling, non-uniform thickening wave rather
         than a perfectly uniform squeeze. Amplitude is tiny (about a
         hundredth of a model unit) and phase varies around and along the
         wall, so the surface breathes unevenly as real myocardium does.
         Driven by activation itself, so it stays locked to the trace. */
      if (act > 0.01 || a > 0.01) {
        var wave = Math.sin(phase[i * 4] - act * 3.1);
        var bulge = (0.010 * act * W[k + 8] + 0.006 * a * W[k + 9]) * wave;
        var rdx = px - 0.1, rdz = pz, rl = Math.sqrt(rdx * rdx + rdz * rdz) || 1;
        px += rdx / rl * bulge;
        pz += rdz / rl * bulge;
        py += 0.004 * act * W[k + 8] * Math.cos(phase[i * 4 + 1] - act * 2.4);
      }
      var ax = TW0[0] + (py - TW0[1]) * slope, dx = px - ax;
      var ang = tw * W[k + 10], cs = Math.cos(ang), sn = Math.sin(ang);
      pa[i3] = ax + dx * cs - pz * sn;
      pa[i3 + 1] = py;
      pa[i3 + 2] = dx * sn + pz * cs;
      if (JB) {
        /* Transform the rest normal by the inverse transpose of the warp Jacobian,
           the z-scale and the twist rotation. */
        var j = i * 16;
        var jxx = 1 + lv * JB[j] + rv * JB[j + 4] + a * JB[j + 8] + cpr * JB[j + 12];
        var jxy = lv * JB[j + 1] + rv * JB[j + 5] + a * JB[j + 9] + cpr * JB[j + 13];
        var jyx = lv * JB[j + 2] + rv * JB[j + 6] + a * JB[j + 10] + cpr * JB[j + 14];
        var jyy = 1 + lv * JB[j + 3] + rv * JB[j + 7] + a * JB[j + 11] + cpr * JB[j + 15];
        var det = jxx * jyy - jxy * jyx;
        var nx = restN[i3], ny = restN[i3 + 1], nz = restN[i3 + 2];
        var mx = (jyy * nx - jyx * ny) / det, my = (-jxy * nx + jxx * ny) / det, mz = nz / zs;
        var ox = mx * cs - mz * sn, oz = mx * sn + mz * cs;
        var il = 1 / (Math.sqrt(ox * ox + my * my + oz * oz) || 1);
        na[i3] = ox * il; na[i3 + 1] = my * il; na[i3 + 2] = oz * il;
      }
    }
    pos.needsUpdate = true;
    if (JB) mesh.geometry.attributes.normal.needsUpdate = true;
  }

  /* The per-frame deformation parameters, shared by the external heart and by
     internal structures the coronal stage registers with this system. */
  function mechParams(m) {
    var src = E.paramSrc;
    if (src && src.mech === m && src.simMs === (m.simMs || 0) &&
        src.lv === (m.lv || 0) && src.rv === (m.rv || 0) && src.a === (m.a || 0) &&
        src.cpr === (m.cpr || 0) && src.eject === (m.eject || 0) &&
        src.stall === (m.stall || 0) && src.qv === (m.quiverV || 0) && src.qa === (m.quiverA || 0)) {
      return E.params;
    }
    var lv = m.lv || 0, rv = m.rv || 0, a = m.a || 0, v = 0.6 * lv + 0.4 * rv;
    var now = performance.now(), dt = K.clamp(now - E.last, 0, 50);
    E.last = now;
    E.press = m.press != null
      ? Math.max(m.press * (1 - (m.stall || 0)), E.press * Math.exp(-dt / 240))
      : Math.max((m.eject || 0) * (1 - (m.stall || 0)), E.press * Math.exp(-dt / 240));
    if (!E.params) E.params = {};
    var P = E.params;
    P.lv = lv; P.rv = rv; P.a = a; P.cpr = m.cpr || 0;
    P.zV = 0.17 * v + 0.12 * (m.cpr || 0);
    P.zA = 0.16 * a - 0.04 * v;
    /* Apical twist with a hint of elastic recoil as ejection pressure falls. */
    P.tw = 0.30 * K.clamp(lv, 0, 1.1) - 0.06 * K.clamp(rv, 0, 1.1) + 0.035 * E.press;
    P.qv = m.quiverV || 0; P.qa = m.quiverA || 0; P.t = (m.simMs || 0) * 0.001;
    E.paramSrc = {
      mech: m, simMs: m.simMs || 0, lv: lv, rv: rv, a: a, cpr: m.cpr || 0,
      eject: m.eject || 0, stall: m.stall || 0, qv: P.qv, qa: P.qa
    };
    return P;
  }

  function deformMeshes(list, m) {
    if (!E || !list) return;
    var P = mechParams(m);
    for (var i = 0; i < list.length; i++) {
      deform(list[i], P.lv, P.rv, P.a, P.cpr, P.zV, P.zA, P.tw, P.qv, P.qa, P.t);
    }
  }

  /* Deform one rest point with precomputed weights (valve anchors, papillary tips). */
  function deformPoint(p, w, m, out) {
    var P = mechParams(m);
    var x0 = p.x !== undefined ? p.x : p[0], y0 = p.y !== undefined ? p.y : p[1], z0 = p.z !== undefined ? p.z : p[2];
    var px = x0 + P.lv * w.dlx + P.rv * w.drx + P.a * w.dax + P.cpr * w.dcx;
    var py = y0 + P.lv * w.dly + P.rv * w.dry + P.a * w.day + P.cpr * w.dcy;
    var pz = z0 * (1 - P.zV * w.wv - P.zA * w.wa);
    if (P.qv) pz += 0.02 * P.qv * w.wv * Math.sin(P.t * 41 + x0 * 9 + y0 * 6);
    if (P.qa) pz += 0.016 * P.qa * w.wa * Math.sin(P.t * 49 + x0 * 12 + y0 * 8);
    var slope = (TW1[0] - TW0[0]) / (TW1[1] - TW0[1]);
    var ax = TW0[0] + (py - TW0[1]) * slope, dx = px - ax;
    var ang = P.tw * w.tw, cs = Math.cos(ang), sn = Math.sin(ang);
    out = out || {};
    out.x = ax + dx * cs - pz * sn;
    out.y = py;
    out.z = dx * sn + pz * cs;
    return out;
  }

  function update(m) {
    if (!E) return;
    deformMeshes(E.soft, m);
  }

  /* Chamber landmarks for the coronal stage: cavity centres and valve planes. */
  var landmarks = {
    lvCavity: [0.42, -0.28, -0.02], rvCavity: [-0.10, -0.30, 0.24],
    laCavity: [0.17, 0.55, -0.28], raCavity: [-0.48, 0.52, -0.04],
    mitral: [0.32, 0.24, 0.00], tricuspid: [-0.30, 0.18, 0.14],
    aortic: [-0.02, 0.48, 0.06], pulmonary: [0.08, 0.42, 0.32],
    apex: [0.64, -1.30, 0.20], grooveY: function (x) { return 0.13 + 0.2 * x; }
  };

  return {
    build: build, update: update, registerSoft: registerSoft,
    deformMeshes: deformMeshes, deformPoint: deformPoint,
    pointWeights: function (x, y, z, t) { return weightsFor(x, y, z, t); },
    surfUV: surfUV, tGroove: tGroove,
    ladTheta: ladTheta, pdaTheta: pdaTheta, fatAt: fatAt,
    landmarks: landmarks,
    frameAt: function (t) { return FRAMES[Math.round(K.clamp(t, 0, 1) * (NT - 1))]; }
  };
})();
