/* Coronal section of the heart: a true four-chamber cut through the apex and
   both atrioventricular valves, built as a dissected specimen. The posterior
   shell is the stage-1 loft clipped at the cut plane; inside it sit lofted
   chamber cavities, a triangulated cut face showing wall thickness, working
   valves with chordae, opened arterial roots, blood-flow streams and the
   conduction system. Everything deforms through HeartExt's soft-body system,
   so the section beats in step with the intact heart.
   x = patient's left, y = superior, z = anterior. */
var HeartSection = (function () {
  'use strict';
  var K = HeartKit, S = null, PI = Math.PI;

  /* ---- Deformation field (shared with js/heartext.js weight extraction) ---- */
  var CAV = {
    lv: [0.56, -0.42, 0.34, 0.72, 0.95, 0.56, -0.5],
    rv: [-0.47, -0.3, 0.42, 0.62, 0.4, -0.15, -0.3],
    la: [0.65, 0.4, 0.24, 0.27, 0.4, 0.65, 0.4],
    ra: [-0.63, 0.42, 0.29, 0.3, 0.4, -0.63, 0.42]
  };
  var W = { lvx: 0, lvy: 0, rvx: 0, rvy: 0, la: 0, ra: 0, d: 0, qa: 0, qv: 0, t: 0 };
  var P = { x: 0, y: 0 };

  function pull(x, y, c, kx, ky) {
    if (!kx && !ky) return;
    var ex = (x - c[0]) / c[2], ey = (y - c[1]) / c[3];
    var d = Math.sqrt(ex * ex + ey * ey);
    var g = d <= 1 ? 1 : Math.max(0, 1 - (d - 1) / c[4]) / d;
    P.x -= (x - c[5]) * kx * g;
    P.y -= (y - c[6]) * ky * g;
  }

  function warp(x, y) {
    P.x = x; P.y = y;
    pull(x, y, CAV.lv, W.lvx, W.lvy);
    pull(x, y, CAV.rv, W.rvx, W.rvy);
    pull(x, y, CAV.la, W.la, W.la);
    pull(x, y, CAV.ra, W.ra, W.ra);
    P.y -= W.d * (y < 0.12 ? K.sm(-1.15, 0.12, y) : 1 - K.sm(0.42, 0.74, y));
    if (W.qv && y < 0.15) {
      P.x += 0.022 * W.qv * Math.sin(W.t * 37 + y * 9 + x * 5);
      P.y += 0.018 * W.qv * Math.cos(W.t * 43 + x * 8);
    }
    if (W.qa && y > 0.1 && y < 0.8 && Math.abs(x) > 0.3) {
      P.x += 0.02 * W.qa * Math.sin(W.t * 52 + x * 11 + y * 6);
      P.y += 0.016 * W.qa * Math.cos(W.t * 47 + y * 13);
    }
    return P;
  }

  function setField(m) {
    var lv = m.lv || 0, rv = m.rv || 0, a = m.a || 0, cpr = m.cpr || 0;
    var v = 0.6 * lv + 0.4 * rv;
    W.t = (m.simMs || 0) * 0.001;
    W.lvx = 0.3 * lv + 0.1 * cpr; W.lvy = 0.1 * lv + 0.05 * cpr;
    W.rvx = 0.24 * rv + 0.12 * cpr; W.rvy = 0.1 * rv + 0.05 * cpr;
    W.la = 0.24 * a - 0.07 * lv; W.ra = 0.24 * a - 0.07 * rv;
    W.d = 0.13 * v + 0.03 * cpr;
    W.qa = m.quiverA || 0; W.qv = m.quiverV || 0;
  }

  /* ---- The cut plane: through apex, mitral centre and tricuspid centre ---- */
  var LM = null; /* landmarks, filled in build */
  var PL = null;
  function makePlane() {
    var A = K.v3(LM.apex), M = K.v3(LM.mitral), T = K.v3(LM.tricuspid);
    var u = M.clone().sub(A), v = T.clone().sub(A);
    var n = new THREE.Vector3().crossVectors(u, v).normalize();
    if (n.z < 0) n.negate();
    var e2 = new THREE.Vector3(0, 1, 0).addScaledVector(n, -n.y).normalize();
    var e1 = new THREE.Vector3().crossVectors(e2, n).normalize();
    PL = { p0: A, n: n, e1: e1, e2: e2 };
    return PL;
  }
  function planeF(x, y, z) {
    return PL.n.x * (x - PL.p0.x) + PL.n.y * (y - PL.p0.y) + PL.n.z * (z - PL.p0.z);
  }
  function segDist(x, y, z, a, b) {
    var abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
    var t = K.clamp(((x - a[0]) * abx + (y - a[1]) * aby + (z - a[2]) * abz) / (abx * abx + aby * aby + abz * abz), 0, 1);
    var dx = x - a[0] - abx * t, dy = y - a[1] - aby * t, dz = z - a[2] - abz * t;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  /* The arterial roots are opened a little further forward than the main cut,
     as in a prepared specimen, so the semilunar cusps can be seen. */
  var WIN = [
    { a: [-0.02, 0.28, 0.06], b: [-0.12, 1.50, -0.10], r: 0.34, shift: 0.30 },
    { a: [0.02, 0.08, 0.37], b: [0.10, 0.82, 0.28], r: 0.33, shift: 0.31 }
  ];
  function clipF(x, y, z) {
    var f = planeF(x, y, z);
    for (var i = 0; i < WIN.length; i++) {
      var w = WIN[i];
      f -= w.shift * K.sm(1.0, 0.35, segDist(x, y, z, w.a, w.b) / w.r);
    }
    return f;
  }

  /* ---- Geometry helpers ---- */
  /* Clip an indexed geometry against field f(x,y,z) <= eps, interpolating
     position, normal, uv and the per-vertex cardiac t. Returns non-indexed. */
  function clipGeo(geo, field, eps) {
    var src = geo.index ? geo.toNonIndexed() : geo;
    var pa = src.attributes.position.array;
    var na = src.attributes.normal ? src.attributes.normal.array : null;
    var ua = src.attributes.uv ? src.attributes.uv.array : null;
    var ta = src.attributes.tt ? src.attributes.tt.array : null;
    var ca = src.attributes.color ? src.attributes.color.array : null;
    var n = src.attributes.position.count;
    var F = new Float32Array(n), i;
    for (i = 0; i < n; i++) F[i] = field(pa[i * 3], pa[i * 3 + 1], pa[i * 3 + 2]) - eps;
    var outP = [], outN = [], outU = [], outT = [], outC = [];
    function vert(k, f) {
      outP.push(pa[k * 3], pa[k * 3 + 1], pa[k * 3 + 2]);
      if (na) outN.push(na[k * 3], na[k * 3 + 1], na[k * 3 + 2]);
      if (ua) outU.push(ua[k * 2], ua[k * 2 + 1]);
      if (ta) outT.push(ta[k]);
      if (ca) outC.push(ca[k * 3], ca[k * 3 + 1], ca[k * 3 + 2]);
    }
    function cutVert(a, b) {
      var t = F[a] / (F[a] - F[b]);
      outP.push(pa[a * 3] + (pa[b * 3] - pa[a * 3]) * t, pa[a * 3 + 1] + (pa[b * 3 + 1] - pa[a * 3 + 1]) * t, pa[a * 3 + 2] + (pa[b * 3 + 2] - pa[a * 3 + 2]) * t);
      if (na) {
        var nx = na[a * 3] + (na[b * 3] - na[a * 3]) * t, ny = na[a * 3 + 1] + (na[b * 3 + 1] - na[a * 3 + 1]) * t, nz = na[a * 3 + 2] + (na[b * 3 + 2] - na[a * 3 + 2]) * t;
        var l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        outN.push(nx / l, ny / l, nz / l);
      }
      if (ua) outU.push(ua[a * 2] + (ua[b * 2] - ua[a * 2]) * t, ua[a * 2 + 1] + (ua[b * 2 + 1] - ua[a * 2 + 1]) * t);
      if (ta) outT.push(ta[a] + (ta[b] - ta[a]) * t);
      if (ca) outC.push(ca[a * 3] + (ca[b * 3] - ca[a * 3]) * t, ca[a * 3 + 1] + (ca[b * 3 + 1] - ca[a * 3 + 1]) * t, ca[a * 3 + 2] + (ca[b * 3 + 2] - ca[a * 3 + 2]) * t);
    }
    for (var t3 = 0; t3 < n; t3 += 3) {
      var vs = [t3, t3 + 1, t3 + 2], inside = [];
      for (var k = 0; k < 3; k++) if (F[vs[k]] <= 0) inside.push(k);
      if (inside.length === 3) { vert(vs[0]); vert(vs[1]); vert(vs[2]); }
      else if (inside.length === 1) {
        var i0 = inside[0];
        vert(vs[i0]); cutVert(vs[i0], vs[(i0 + 1) % 3]); cutVert(vs[i0], vs[(i0 + 2) % 3]);
      } else if (inside.length === 2) {
        var o = 0;
        while (inside.indexOf(o) !== -1) o++;
        var A2 = vs[(o + 1) % 3], B2 = vs[(o + 2) % 3], O = vs[o];
        vert(A2); vert(B2); cutVert(B2, O);
        vert(A2); cutVert(B2, O); cutVert(A2, O);
      }
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(outP, 3));
    if (na) g.setAttribute('normal', new THREE.Float32BufferAttribute(outN, 3));
    if (ua) g.setAttribute('uv', new THREE.Float32BufferAttribute(outU, 2));
    if (ta) g.setAttribute('tt', new THREE.Float32BufferAttribute(outT, 1));
    if (ca) g.setAttribute('color', new THREE.Float32BufferAttribute(outC, 3));
    return weldGeo(g);
  }

  /* Weld coincident vertices of a non-indexed geometry into an indexed one.
     The deformation runs per vertex, so this cuts its cost roughly threefold. */
  function weldGeo(geo) {
    var pa = geo.attributes.position.array;
    var na = geo.attributes.normal ? geo.attributes.normal.array : null;
    var ua = geo.attributes.uv ? geo.attributes.uv.array : null;
    var ta = geo.attributes.tt ? geo.attributes.tt.array : null;
    var ca = geo.attributes.color ? geo.attributes.color.array : null;
    var n = geo.attributes.position.count;
    var map = new Map(), idx = [], outP = [], outN = [], outU = [], outT = [], outC = [];
    function r(v, s) { return Math.round(v * s); }
    for (var i = 0; i < n; i++) {
      var key = r(pa[i * 3], 1e4) + ',' + r(pa[i * 3 + 1], 1e4) + ',' + r(pa[i * 3 + 2], 1e4);
      if (na) key += '|' + r(na[i * 3], 1e3) + ',' + r(na[i * 3 + 1], 1e3) + ',' + r(na[i * 3 + 2], 1e3);
      if (ua) key += '|' + r(ua[i * 2], 1e3) + ',' + r(ua[i * 2 + 1], 1e3);
      if (ta) key += '|' + r(ta[i], 1e3);
      if (ca) key += '|' + r(ca[i * 3], 1e3) + ',' + r(ca[i * 3 + 1], 1e3) + ',' + r(ca[i * 3 + 2], 1e3);
      var id = map.get(key);
      if (id === undefined) {
        id = outP.length / 3;
        map.set(key, id);
        outP.push(pa[i * 3], pa[i * 3 + 1], pa[i * 3 + 2]);
        if (na) outN.push(na[i * 3], na[i * 3 + 1], na[i * 3 + 2]);
        if (ua) outU.push(ua[i * 2], ua[i * 2 + 1]);
        if (ta) outT.push(ta[i]);
        if (ca) outC.push(ca[i * 3], ca[i * 3 + 1], ca[i * 3 + 2]);
      }
      idx.push(id);
    }
    var g = new THREE.BufferGeometry();
    g.setIndex(idx);
    g.setAttribute('position', new THREE.Float32BufferAttribute(outP, 3));
    if (na) g.setAttribute('normal', new THREE.Float32BufferAttribute(outN, 3));
    if (ua) g.setAttribute('uv', new THREE.Float32BufferAttribute(outU, 2));
    if (ta) g.setAttribute('tt', new THREE.Float32BufferAttribute(outT, 1));
    if (ca) g.setAttribute('color', new THREE.Float32BufferAttribute(outC, 3));
    return g;
  }

  /* Cardiac long-axis t of a rest point (nearest axis sample). */
  var axisSamples = null;
  function axisT(x, y, z) {
    if (!axisSamples) {
      axisSamples = [];
      for (var i = 0; i <= 60; i++) {
        var F = HeartExt.frameAt(i / 60);
        axisSamples.push({ t: i / 60, x: F.A.x, y: F.A.y, z: F.A.z });
      }
    }
    var best = 0, bd = Infinity;
    for (var k = 0; k < axisSamples.length; k++) {
      var s = axisSamples[k], dx = x - s.x, dy = y - s.y, dz = z - s.z, d = dx * dx + dy * dy + dz * dz;
      if (d < bd) { bd = d; best = s.t; }
    }
    return best;
  }

  /* Loft a cavity along an axis. section(s, theta, C, N, B) returns [du, dv]
     offsets in the ring frame; normals are built pointing into the cavity. */
  function loft(axisPts, rings, segs, section, opts) {
    opts = opts || {};
    var curve = new THREE.CatmullRomCurve3(axisPts.map(K.v3));
    var pos = [], uv = [], tt = [], idx = [];
    var C = new THREE.Vector3(), T = new THREE.Vector3(), Tp = new THREE.Vector3();
    var N = new THREE.Vector3(), B = new THREE.Vector3(), q = new THREE.Quaternion();
    var up = new THREE.Vector3(1, 0, 0), tmp = new THREE.Vector3();
    var ringData = [];
    for (var i = 0; i <= rings; i++) {
      var s = i / rings;
      curve.getPointAt(s, C);
      curve.getTangentAt(s, T).normalize();
      if (i === 0) {
        tmp.copy(Math.abs(T.x) > 0.9 ? new THREE.Vector3(0, 0, 1) : up);
        N.crossVectors(T, tmp).normalize();
        B.crossVectors(T, N).normalize();
        /* N should face patient-left where the axis allows. */
        if (N.x < 0) { N.negate(); B.negate(); }
      } else {
        q.setFromUnitVectors(Tp, T);
        N.applyQuaternion(q); B.applyQuaternion(q);
        N.addScaledVector(T, -N.dot(T)).normalize();
        B.crossVectors(T, N).normalize();
      }
      Tp.copy(T);
      ringData.push({ C: C.clone(), T: T.clone(), N: N.clone(), B: B.clone(), s: s, t: axisT(C.x, C.y, C.z) });
      for (var j = 0; j <= segs; j++) {
        var th = j / segs * 2 * PI;
        var off = section(s, th, ringData[i]);
        var px = C.x + N.x * off[0] + B.x * off[1];
        var py = C.y + N.y * off[0] + B.y * off[1];
        var pz = C.z + N.z * off[0] + B.z * off[1];
        if (opts.adjust) { var adj = opts.adjust(px, py, pz, s, th); px = adj[0]; py = adj[1]; pz = adj[2]; }
        pos.push(px, py, pz);
        uv.push(j / segs, s);
        tt.push(ringData[i].t);
      }
    }
    for (i = 0; i < rings; i++) {
      for (var j2 = 0; j2 < segs; j2++) {
        var a = i * (segs + 1) + j2, b = a + 1, d = a + segs + 1, e = d + 1;
        idx.push(a, b, d, b, e, d);
      }
    }
    if (opts.capStart) {
      var c0 = ringData[0], ci = pos.length / 3;
      pos.push(c0.C.x - c0.T.x * 0.02, c0.C.y - c0.T.y * 0.02, c0.C.z - c0.T.z * 0.02);
      uv.push(0.5, 0); tt.push(c0.t);
      for (j = 0; j < segs; j++) idx.push(ci, j + 1, j);
    }
    if (opts.capEnd) {
      var c1 = ringData[rings], ci2 = pos.length / 3, base = rings * (segs + 1);
      pos.push(c1.C.x + c1.T.x * 0.02, c1.C.y + c1.T.y * 0.02, c1.C.z + c1.T.z * 0.02);
      uv.push(0.5, 1); tt.push(c1.t);
      for (j = 0; j < segs; j++) idx.push(ci2, base + j, base + j + 1);
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('tt', new THREE.Float32BufferAttribute(tt, 1));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    /* Cavities are viewed from inside: turn the normals inward. */
    if (!opts.outward) {
      var na = geo.attributes.normal;
      for (i = 0; i < na.count; i++) na.setXYZ(i, -na.getX(i), -na.getY(i), -na.getZ(i));
      var ia = geo.index.array;
      for (i = 0; i < ia.length; i += 3) { var sw = ia[i + 1]; ia[i + 1] = ia[i + 2]; ia[i + 2] = sw; }
    }
    return { geo: geo, rings: ringData, curve: curve };
  }

  /* A point on a lofted cavity surface (for trabeculae, conduction, anchors). */
  function loftPoint(L, s, th) {
    var rings = L.rings, fi = K.clamp(s, 0, 1) * (rings.length - 1);
    var i = Math.min(rings.length - 2, Math.floor(fi)), f = fi - i;
    function at(r) {
      var off = L.section(r.s, th, r);
      return [r.C.x + r.N.x * off[0] + r.B.x * off[1], r.C.y + r.N.y * off[0] + r.B.y * off[1], r.C.z + r.N.z * off[0] + r.B.z * off[1]];
    }
    var a = at(rings[i]), b = at(rings[i + 1]);
    return new THREE.Vector3(K.lerp(a[0], b[0], f), K.lerp(a[1], b[1], f), K.lerp(a[2], b[2], f));
  }

  /* Register a mesh with the external heart's deformation system, on the section's own list. */
  function soft(mesh, opts) {
    opts = opts || {};
    opts.list = S.soft;
    if (mesh.geometry.attributes.tt && !opts.tt) opts.tt = mesh.geometry.attributes.tt.array;
    /* The deformation system wants a per-vertex axis point (the vessel centre
       nearest each vertex); callers pass the centreline points. */
    if (opts.axis && !ArrayBuffer.isView(opts.axis)) {
      var pa = mesh.geometry.attributes.position.array, nv = mesh.geometry.attributes.position.count;
      var ax = new Float32Array(nv * 3), pts = opts.axis.map(K.v3), P = new THREE.Vector3(), A = new THREE.Vector3(), Bv = new THREE.Vector3(), AB = new THREE.Vector3();
      for (var i = 0; i < nv; i++) {
        P.set(pa[i * 3], pa[i * 3 + 1], pa[i * 3 + 2]);
        var best = Infinity, bx = pts[0].x, by = pts[0].y, bz = pts[0].z;
        for (var j = 0; j < pts.length - 1; j++) {
          A.copy(pts[j]); Bv.copy(pts[j + 1]); AB.subVectors(Bv, A);
          var tt = AB.lengthSq() > 0 ? K.clamp(P.clone().sub(A).dot(AB) / AB.lengthSq(), 0, 1) : 0;
          var qx = A.x + AB.x * tt, qy = A.y + AB.y * tt, qz = A.z + AB.z * tt;
          var d = (P.x - qx) * (P.x - qx) + (P.y - qy) * (P.y - qy) + (P.z - qz) * (P.z - qz);
          if (d < best) { best = d; bx = qx; by = qy; bz = qz; }
        }
        ax[i * 3] = bx; ax[i * 3 + 1] = by; ax[i * 3 + 2] = bz;
      }
      opts.axis = ax;
    }
    HeartExt.registerSoft(mesh, opts);
    return mesh;
  }
  function addMesh(g, H, geo, mat, opts) {
    var m = H.track(new THREE.Mesh(geo, mat));
    m.castShadow = !opts || opts.shadow !== false;
    m.receiveShadow = true;
    g.add(m);
    if (!opts || !opts.noSoft) soft(m, opts);
    return m;
  }

  /* ---- Materials ---- */
  var MAT = {};
  function buildMaterials() {
    var epi = K.tissue(0xffffff, 0.42, 0.52, 0.20);
    epi.clearcoatRoughness = 0.24;
    epi.envMapIntensity = 0.82;
    epi.sheen = K.lin(0x3d100e);
    if ('sheenRoughness' in epi) epi.sheenRoughness = 0.6;
    if (typeof HeartTex === 'object' && HeartTex.epicardium) {
      var tex = HeartTex.epicardium(function (u, v) {
        var q = HeartExt.surfUV(v, u * 2 * PI);
        return { fat: q.fat, rel: q.rel, fib: Math.atan2(K.lerp(-1.0, -0.12, K.sm(0.68, 0.80, v)), K.lerp(0.42, 1.0, K.sm(0.68, 0.80, v))), atr: K.sm(0.68, 0.80, v) };
      });
      epi.map = tex.tint; epi.bumpMap = tex.bump; epi.bumpScale = 0.016;
      if (tex.rough) { epi.roughnessMap = tex.rough; epi.roughness = 1.0; }
      if (tex.coat) epi.clearcoatRoughnessMap = tex.coat;
    } else epi.color.copy(K.lin(0x842226));
    MAT.epi = epi;
    MAT.inner = K.tissue(0x4a1016, 0.5, 0.28, 0.22);
    MAT.inner.side = THREE.BackSide;
    var cap = K.tissue(0xe8d8d2, 0.42, 0.46, 0.18);
    cap.vertexColors = true;
    cap.clearcoatRoughness = 0.22;
    if (typeof HeartTex === 'object' && HeartTex.cutFace) {
      var cut = HeartTex.cutFace();
      cap.map = cut.tint; cap.bumpMap = cut.bump; cap.bumpScale = 0.010;
      if (cut.rough) { cap.roughnessMap = cut.rough; cap.roughness = 1.0; }
    }
    MAT.cap = cap;
    MAT.endo = K.tissue(0xd9b3aa, 0.4, 0.58, 0.24);
    MAT.endo.vertexColors = true;
    MAT.endo.envMapIntensity = 0.78;
    if (typeof HeartTex === 'object' && HeartTex.endocardium) {
      var endoTex = HeartTex.endocardium();
      MAT.endo.map = endoTex.tint;
      MAT.endo.bumpMap = endoTex.bump;
      MAT.endo.bumpScale = 0.014;
      MAT.endo.roughnessMap = endoTex.rough;
      MAT.endo.roughness = 1.0;
    }
    MAT.leaflet = K.tissue(0xe8d3b4, 0.28, 0.72, 0.42);
    MAT.leaflet.side = THREE.DoubleSide;
    MAT.leaflet.vertexColors = true;
    /* Semilunar cusps sit paler than AV leaflets so the three-cusp structure
       reads from straight front; vertex colours shade the commissures. */
    MAT.cusp = K.tissue(0xf0dfc2, 0.24, 0.78, 0.48);
    MAT.cusp.side = THREE.DoubleSide;
    MAT.cusp.vertexColors = true;
    MAT.pap = K.tissue(0x8e3038, 0.44, 0.44, 0.24);
    MAT.chord = K.tissue(0xead9c2, 0.36, 0.42, 0.30);
    MAT.annulus = K.tissue(0xdcc39e, 0.48, 0.3, 0.16);
    MAT.aortic = K.tissue(0x9c4a43, 0.34, 0.55, 0.15);
    MAT.aorticIn = K.tissue(0x6e2a28, 0.38, 0.42, 0.20);
    MAT.aorticIn.side = THREE.BackSide;
    MAT.pulmA = K.tissue(0x7a5f74, 0.36, 0.5, 0.14);
    MAT.pulmAIn = K.tissue(0x4e3548, 0.4, 0.36, 0.18);
    MAT.pulmAIn.side = THREE.BackSide;
    MAT.venous = K.tissue(0x465579, 0.38, 0.45, 0.12);
    MAT.venousIn = K.tissue(0x2c3858, 0.42, 0.34, 0.16);
    MAT.venousIn.side = THREE.BackSide;
    MAT.pulmV = K.tissue(0x8f4448, 0.36, 0.5, 0.15);
    if (typeof HeartTex === 'object' && HeartTex.vesselWall) {
      var wall = HeartTex.vesselWall();
      [MAT.aortic, MAT.aorticIn, MAT.pulmA, MAT.pulmAIn, MAT.venous, MAT.venousIn, MAT.pulmV].forEach(function (m) {
        m.envMapIntensity = 0.58;
        m.bumpMap = wall.bump; m.bumpScale = 0.006;
        m.roughnessMap = wall.rough; m.roughness = 1.0;
      });
    }
    MAT.dark = new THREE.MeshBasicMaterial({ color: K.lin(0x0a0508) });
  }

  /* ---- Posterior shell: the external loft clipped at the cut ---- */
  function buildShell(g, H) {
    var NT = 150, NTH = 116, pos = [], nor = [], uv = [], tt = [], idx = [];
    for (var j = 0; j < NT; j++) {
      var t = j / (NT - 1);
      for (var i = 0; i <= NTH; i++) {
        var th = i / NTH * 2 * PI, q = HeartExt.surfUV(t, th);
        pos.push(q.x, q.y, q.z);
        nor.push(q.nx, q.ny, q.nz);
        uv.push(i / NTH, t);
        tt.push(t);
      }
    }
    for (j = 0; j < NT - 1; j++) {
      for (i = 0; i < NTH; i++) {
        var a = j * (NTH + 1) + i, b = a + 1, d = a + NTH + 1, e = d + 1;
        idx.push(a, d, b, b, d, e);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('tt', new THREE.Float32BufferAttribute(tt, 1));
    geo.setIndex(idx);
    var clipped = clipGeo(geo, clipF, 0.002);
    addMesh(g, H, clipped, MAT.epi, { normals: true });
    var inner = H.track(new THREE.Mesh(clipped, MAT.inner));
    inner.receiveShadow = true;
    g.add(inner);
    /* The inner surface shares the shell geometry, which the outer mesh already deforms. */
  }

  /* ---- Chamber cavities ---- */
  function radKeys(tab) {
    return function (s) {
      if (s <= tab[0][0]) return [tab[0][1], tab[0][2]];
      for (var i = 1; i < tab.length; i++) {
        if (s <= tab[i][0]) {
          var a = tab[i - 1], b = tab[i], f = (s - a[0]) / (b[0] - a[0]);
          f = f * f * (3 - 2 * f);
          return [K.lerp(a[1], b[1], f), K.lerp(a[2], b[2], f)];
        }
      }
      var l = tab[tab.length - 1];
      return [l[1], l[2]];
    };
  }
  function angDiff(a, b) {
    var d = (a - b) % (2 * PI);
    if (d > PI) d -= 2 * PI; if (d < -PI) d += 2 * PI;
    return d;
  }
  function gauss(x) { return Math.exp(-x * x); }

  var LV_AXIS = [[0.60, -1.20, 0.16], [0.52, -0.80, 0.09], [0.44, -0.38, 0.03], [0.37, -0.02, 0.01], [0.32, 0.24, 0.00]];
  var LV_RAD = radKeys([[0, 0.03, 0.03], [0.25, 0.27, 0.24], [0.55, 0.34, 0.30], [0.8, 0.33, 0.29], [1, 0.29, 0.24]]);
  /* LV cross-section at height y, for the RV crescent clamp and the septum. */
  function lvAt(y) {
    var pts = LV_AXIS, i;
    if (y >= pts[4][1]) i = 3;
    else if (y <= pts[0][1]) i = 0;
    else { i = 0; while (i < 3 && y < pts[i + 1][1]) i++; }
    var a = pts[i], b = pts[i + 1], f = K.clamp((y - a[1]) / (b[1] - a[1]), 0, 1);
    var s = (i + f) / 4, r = LV_RAD(s);
    return { x: K.lerp(a[0], b[0], f), z: K.lerp(a[2], b[2], f), rx: r[0], rz: r[1] };
  }

  function buildCavity(g, H, def) {
    var L = loft(def.axis, def.rings, def.segs, def.section, { capStart: def.capStart, capEnd: def.capEnd, adjust: def.adjust });
    L.section = def.section;
    L.def = def;
    var geo = clipGeo(L.geo, clipF, 0.004);
    var pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
    for (var i = 0; i < pos.count; i++) {
      var s = geo.attributes.uv.getY(i);
      var sh = 0.72 + 0.28 * s;
      col[i * 3] = def.tint[0] * sh; col[i * 3 + 1] = def.tint[1] * sh; col[i * 3 + 2] = def.tint[2] * sh;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    var mesh = addMesh(g, H, geo, MAT.endo, { normals: true, shadow: false });
    L.mesh = mesh;
    return L;
  }

  function buildCavities(g, H) {
    S.cav = {};
    S.cav.lv = buildCavity(g, H, {
      axis: LV_AXIS, rings: 34, segs: 38, capStart: true, tint: [1.0, 0.84, 0.80],
      section: function (s, th) {
        var r = LV_RAD(s), du = r[0] * Math.cos(th), dv = r[1] * Math.sin(th);
        if (du < 0) du *= 1 - 0.18 * (-du / r[0]); /* septal flattening */
        var rip = 1 + 0.018 * Math.sin(th * 18) * (1 - s) * (1 - s);
        return [du * rip, dv * rip];
      }
    });
    S.cav.lvot = buildCavity(g, H, {
      axis: [[0.34, -0.05, 0.03], [0.18, 0.18, 0.05], [0.05, 0.36, 0.06], [-0.02, 0.48, 0.06]],
      rings: 16, segs: 30, tint: [1.0, 0.84, 0.80],
      section: (function () {
        var R = radKeys([[0, 0.24, 0.21], [0.4, 0.20, 0.18], [0.75, 0.175, 0.16], [1, 0.165, 0.155]]);
        return function (s, th) { var r = R(s); return [r[0] * Math.cos(th), r[1] * Math.sin(th)]; };
      })()
    });
    S.cav.rv = buildCavity(g, H, {
      axis: [[-0.30, 0.18, 0.14], [-0.37, -0.22, 0.25], [-0.24, -0.62, 0.30], [0.02, -0.90, 0.27], [0.00, -0.48, 0.35], [0.02, 0.02, 0.38], [0.08, 0.42, 0.32]],
      rings: 40, segs: 38, tint: [0.80, 0.84, 0.96],
      section: (function () {
        var R = radKeys([[0, 0.30, 0.24], [0.18, 0.31, 0.26], [0.38, 0.27, 0.24], [0.52, 0.16, 0.15], [0.66, 0.20, 0.18], [0.82, 0.19, 0.17], [1, 0.155, 0.145]]);
        return function (s, th) {
          var r = R(s), rip = 1 + 0.03 * Math.sin(th * 11 + s * 20) * (s < 0.55 ? 1 : 0.4);
          return [r[0] * Math.cos(th) * rip, r[1] * Math.sin(th) * rip];
        };
      })(),
      adjust: function (px, py, pz) {
        /* Crescent: the RV wraps the LV, so its section is pushed out of the LV ellipse plus septum. */
        var L = lvAt(py), ax = L.rx + 0.105, az = L.rz + 0.105;
        var e = Math.pow((px - L.x) / ax, 2) + Math.pow((pz - L.z) / az, 2);
        if (e < 1 && e > 1e-6) {
          var k = 1 / Math.sqrt(e);
          px = L.x + (px - L.x) * k; pz = L.z + (pz - L.z) * k;
        }
        if (py > 0.05) { /* and wraps the aortic root in the outflow tract */
          var dx = px + 0.03, dz = pz - 0.05, d = Math.sqrt(dx * dx + dz * dz);
          if (d < 0.21 && d > 1e-6) { px = -0.03 + dx / d * 0.21; pz = 0.05 + dz / d * 0.21; }
        }
        return [px, py, pz];
      },
      /* The cap field must honour the same crescent clamp, or the septum vanishes. */
      fieldAdjust: function (x, y, z, f) {
        var L = lvAt(y), ax = L.rx + 0.105, az = L.rz + 0.105;
        var e = Math.sqrt(Math.pow((x - L.x) / ax, 2) + Math.pow((z - L.z) / az, 2));
        f = Math.max(f, (1 - e) * 0.30);
        if (y > 0.05) {
          var dx = x + 0.03, dz = z - 0.05, d = Math.sqrt(dx * dx + dz * dz);
          f = Math.max(f, 0.21 - d);
        }
        return f;
      }
    });
    S.cav.la = buildCavity(g, H, {
      axis: [[0.32, 0.24, 0.00], [0.27, 0.40, -0.09], [0.20, 0.58, -0.20], [0.16, 0.72, -0.27], [0.15, 0.82, -0.30]],
      rings: 24, segs: 34, capEnd: true, tint: [1.0, 0.84, 0.80],
      section: (function () {
        var R = radKeys([[0, 0.29, 0.24], [0.3, 0.33, 0.29], [0.6, 0.34, 0.30], [0.85, 0.26, 0.23], [1, 0.03, 0.03]]);
        return function (s, th) { var r = R(s); return [r[0] * Math.cos(th), r[1] * Math.sin(th)]; };
      })()
    });
    S.cav.ra = buildCavity(g, H, {
      axis: [[-0.30, 0.18, 0.14], [-0.39, 0.33, 0.05], [-0.47, 0.52, -0.02], [-0.53, 0.68, -0.04], [-0.57, 0.80, -0.05]],
      rings: 24, segs: 34, capEnd: true, tint: [0.80, 0.84, 0.96],
      section: (function () {
        var R = radKeys([[0, 0.30, 0.24], [0.3, 0.32, 0.27], [0.6, 0.33, 0.29], [0.85, 0.27, 0.24], [1, 0.04, 0.04]]);
        return function (s, th) {
          var r = R(s);
          var bump = 1 + 0.05 * gauss(angDiff(th, PI) / 0.35) + 0.02 * Math.sin(th * 16) * K.sm(0.6, 1.0, Math.abs(angDiff(th, PI * 1.1)) < 1.2 ? 1 : 0);
          return [r[0] * Math.cos(th) * bump, r[1] * Math.sin(th) * bump];
        };
      })()
    });
  }

  /* Signed field of a lofted cavity: negative inside. */
  function cavityField(L, x, y, z) {
    var rings = L.rings, bi = 0, bd = Infinity, i;
    for (i = 0; i < rings.length; i++) {
      var C = rings[i].C, dx = x - C.x, dy = y - C.y, dz = z - C.z, d = dx * dx + dy * dy + dz * dz;
      if (d < bd) { bd = d; bi = i; }
    }
    var r = rings[bi];
    var rx = x - r.C.x, ry = y - r.C.y, rz = z - r.C.z;
    var du = rx * r.N.x + ry * r.N.y + rz * r.N.z;
    var dv = rx * r.B.x + ry * r.B.y + rz * r.B.z;
    var da = rx * r.T.x + ry * r.T.y + rz * r.T.z;
    var off = L.section(r.s, Math.atan2(dv, du), r);
    var rSec = Math.sqrt(off[0] * off[0] + off[1] * off[1]);
    var f = Math.sqrt(du * du + dv * dv) - rSec;
    if (bi === 0 && da < 0) f = Math.max(f, -da);
    if (bi === rings.length - 1 && da > 0) f = Math.max(f, da);
    if (L.def && L.def.fieldAdjust) f = L.def.fieldAdjust(x, y, z, f);
    return f;
  }

  /* Vessel lumens that cross the cut, for cap holes. */
  var LUMENS = [
    { pts: [[-0.02, 0.48, 0.06], [-0.08, 0.78, 0.03], [-0.15, 1.18, -0.01], [-0.13, 1.48, -0.10], [0.06, 1.66, -0.28], [0.30, 1.62, -0.48], [0.43, 1.32, -0.62], [0.46, 0.80, -0.72], [0.45, 0.10, -0.77]], r: 0.185, hex: 0x9c4a43 },
    { pts: [[0.08, 0.42, 0.32], [0.06, 0.60, 0.33], [0.09, 0.85, 0.26], [0.20, 1.04, 0.14], [0.28, 1.12, 0.05]], r: 0.15, hex: 0x7a5f74 },
    { pts: [[-0.66, 0.52, -0.10], [-0.69, 1.05, -0.08], [-0.69, 1.55, -0.06], [-0.67, 2.0, -0.05]], r: 0.145, hex: 0x465579 },
    { pts: [[-0.66, 0.16, -0.26], [-0.80, -0.35, -0.38], [-0.89, -0.92, -0.43], [-0.92, -1.45, -0.45]], r: 0.15, hex: 0x465579 }
  ];
  function lumenField(x, y, z, out) {
    var best = Infinity, hex = 0;
    for (var i = 0; i < LUMENS.length; i++) {
      var L = LUMENS[i], d = Infinity;
      for (var k = 0; k < L.pts.length - 1; k++) d = Math.min(d, segDist(x, y, z, L.pts[k], L.pts[k + 1]));
      var f = d - L.r;
      if (f < best) { best = f; hex = L.hex; }
    }
    out = out || {};
    out.f = best; out.hex = hex;
    return out;
  }

  /* Shell signed field at a plane point, via the loft grid. */
  function shellField(x, y, z, store) {
    var t = axisT(x, y, z), F = HeartExt.frameAt(t);
    var rx = x - F.A.x, ry = y - F.A.y, rz = z - F.A.z;
    var du = rx * F.L.x + ry * F.L.y + rz * F.L.z;
    var dv = rx * F.N.x + ry * F.N.y + rz * F.N.z;
    var th = Math.atan2(dv, du);
    var q = HeartExt.surfUV(t, th);
    var sx = q.x - F.A.x, sy = q.y - F.A.y, sz = q.z - F.A.z;
    var rSurf = Math.sqrt(sx * sx + sy * sy + sz * sz);
    var rP = Math.sqrt(du * du + dv * dv);
    var f = rP - rSurf;
    var da = rx * F.T.x + ry * F.T.y + rz * F.T.z;
    if (t <= 0.001 && da < 0) f = Math.max(f, -da - 0.02);
    if (t >= 0.999 && da > 0) f = Math.max(f, da - 0.02);
    if (store) { store.t = t; store.th = th; store.fat = q.fat; }
    return f;
  }

  /* ---- Cut face: marching triangles over a muscle field on the plane ---- */
  function buildCap(g, H) {
    var U0 = -1.75, U1 = 0.85, V0 = -0.25, V1 = 2.55, STEP = 0.016;
    var NU = Math.round((U1 - U0) / STEP) + 1, NV = Math.round((V1 - V0) / STEP) + 1;
    var G = new Float32Array(NU * NV), TT = new Float32Array(NU * NV), FAT = new Float32Array(NU * NV);
    var cavs = [S.cav.lv, S.cav.lvot, S.cav.rv, S.cav.la, S.cav.ra];
    var store = {}, lumenScratch = {};
    for (var j = 0; j < NV; j++) {
      for (var i = 0; i < NU; i++) {
        var u = U0 + i * STEP, v = V0 + j * STEP;
        var x = PL.p0.x + PL.e1.x * u + PL.e2.x * v;
        var y = PL.p0.y + PL.e1.y * u + PL.e2.y * v;
        var z = PL.p0.z + PL.e1.z * u + PL.e2.z * v;
        var sf = shellField(x, y, z, store);
        var cf = Infinity;
        for (var c = 0; c < cavs.length; c++) cf = Math.min(cf, cavityField(cavs[c], x, y, z));
        var lf = lumenField(x, y, z, lumenScratch);
        cf = Math.min(cf, lf.f);
        var k = j * NU + i;
        G[k] = Math.max(sf, -cf);
        TT[k] = store.t;
        FAT[k] = store.fat;
      }
    }
    var pos = [], nor = [], uv = [], tt = [], fatA = [], col = [];
    function sampleInto(o, i, j) {
      var k = j * NU + i;
      o.u = U0 + i * STEP; o.v = V0 + j * STEP; o.g = G[k]; o.t = TT[k]; o.fat = FAT[k];
      return o;
    }
    function emit(s) {
      var x = PL.p0.x + PL.e1.x * s.u + PL.e2.x * s.v;
      var y = PL.p0.y + PL.e1.y * s.u + PL.e2.y * s.v;
      var z = PL.p0.z + PL.e1.z * s.u + PL.e2.z * s.v;
      pos.push(x, y, z);
      nor.push(PL.n.x, PL.n.y, PL.n.z);
      uv.push(s.u * 0.42 + 0.5, s.v * 0.42 + 0.5);
      tt.push(s.t);
      fatA.push(s.fat);
    }
    var _poly = [null, null, null], _out = [null, null, null, null], _cut = [{}, {}, {}];
    function clipTri(a, b, c) {
      _poly[0] = a; _poly[1] = b; _poly[2] = c;
      var outN = 0, cutN = 0;
      for (var i = 0; i < 3; i++) {
        var p = _poly[i], q = _poly[(i + 1) % 3];
        if (p.g < 0) _out[outN++] = p;
        if ((p.g < 0) !== (q.g < 0)) {
          var t = p.g / (p.g - q.g), o = _cut[cutN++];
          o.u = K.lerp(p.u, q.u, t); o.v = K.lerp(p.v, q.v, t); o.g = 0;
          o.t = K.lerp(p.t, q.t, t); o.fat = K.lerp(p.fat, q.fat, t);
          _out[outN++] = o;
        }
      }
      for (var k = 1; k + 1 < outN; k++) { emit(_out[0]); emit(_out[k]); emit(_out[k + 1]); }
    }
    var s00 = {}, s10 = {}, s01 = {}, s11 = {};
    for (j = 0; j < NV - 1; j++) {
      for (i = 0; i < NU - 1; i++) {
        sampleInto(s00, i, j); sampleInto(s10, i + 1, j);
        sampleInto(s01, i, j + 1); sampleInto(s11, i + 1, j + 1);
        if (s00.g >= 0 && s10.g >= 0 && s01.g >= 0 && s11.g >= 0) continue;
        clipTri(s00, s10, s11);
        clipTri(s00, s11, s01);
      }
    }
    /* Paint: ventricular muscle, paler atrial muscle, fibrous skeleton at the
       annuli, epicardial fat in the grooves, vessel wall at lumen rims. */
    var muscle = K.lin(0x6e1d24), atrial = K.lin(0x8a383e), fib = K.lin(0xb89478), fatC = K.lin(0xc9a86a), c = new THREE.Color();
    var annuli = [LM.mitral, LM.tricuspid, LM.aortic, LM.pulmonary], lumenCols = {};
    for (i = 0; i < pos.length / 3; i++) {
      var x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      c.copy(muscle);
      var atr = K.sm(LM.grooveY(x) - 0.02, LM.grooveY(x) + 0.06, y);
      c.lerp(atrial, atr * 0.85);
      var dAnn = Infinity;
      for (var a2 = 0; a2 < annuli.length; a2++) {
        var dx = x - annuli[a2][0], dy = y - annuli[a2][1], dz = z - annuli[a2][2];
        dAnn = Math.min(dAnn, Math.sqrt(dx * dx + dy * dy + dz * dz));
      }
      c.lerp(fib, K.sm(0.38, 0.18, dAnn) * 0.8);
      c.lerp(fatC, fatA[i] * 0.8);
      var lf2 = lumenField(x, y, z, lumenScratch);
      if (lf2.f > -0.04 && lf2.f < 0.01) {
        if (!lumenCols[lf2.hex]) lumenCols[lf2.hex] = K.lin(lf2.hex);
        c.lerp(lumenCols[lf2.hex], 0.55);
      }
      col.push(c.r, c.g, c.b);
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('tt', new THREE.Float32BufferAttribute(tt, 1));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo = weldGeo(geo);
    var mesh = H.track(new THREE.Mesh(geo, MAT.cap));
    mesh.receiveShadow = true;
    g.add(mesh);
    soft(mesh, { normals: true });
    return mesh;
  }

  /* ---- Valves ---- */
  function annulusFrame(C, up, refDir, rx, rz) {
    var u = new THREE.Vector3(up[0], up[1], up[2]).normalize();
    var r = new THREE.Vector3(refDir[0], refDir[1], refDir[2]);
    var e1 = r.clone().addScaledVector(u, -r.dot(u)).normalize();
    var e2 = new THREE.Vector3().crossVectors(u, e1).normalize();
    var c = new THREE.Vector3(C[0], C[1], C[2]);
    return {
      C: c, up: u, e1: e1, e2: e2, rx: rx, rz: rz,
      wC: HeartExt.pointWeights(c.x, c.y, c.z, axisT(c.x, c.y, c.z)),
      w1: HeartExt.pointWeights(c.x + e1.x * rx, c.y + e1.y * rx, c.z + e1.z * rx, axisT(c.x, c.y, c.z)),
      w2: HeartExt.pointWeights(c.x + e2.x * rz, c.y + e2.y * rz, c.z + e2.z * rz, axisT(c.x, c.y, c.z)),
      dC: new THREE.Vector3(), d1: new THREE.Vector3(), d2: new THREE.Vector3(), dUp: new THREE.Vector3(),
      drx: rx, drz: rz
    };
  }
  var _p1 = new THREE.Vector3(), _p2 = new THREE.Vector3(), _tv = new THREE.Vector3();
  function deformFrame(F, m, contract) {
    HeartExt.deformPoint(F.C, F.wC, m, F.dC);
    _p1.copy(F.C).addScaledVector(F.e1, F.rx);
    HeartExt.deformPoint(_p1, F.w1, m, _p1);
    _p2.copy(F.C).addScaledVector(F.e2, F.rz);
    HeartExt.deformPoint(_p2, F.w2, m, _p2);
    F.d1.subVectors(_p1, F.dC);
    F.drx = F.d1.length() * contract;
    F.d1.normalize();
    _tv.subVectors(_p2, F.dC);
    F.d2.copy(_tv).addScaledVector(F.d1, -_tv.dot(F.d1));
    F.drz = F.d2.length() * contract;
    F.d2.normalize();
    F.dUp.crossVectors(F.d1, F.d2).normalize();
    if (F.dUp.dot(F.up) < 0) { F.d2.negate(); F.dUp.negate(); }
  }

  var LNU = 18, LNV = 11;
  /* opts: { cusp: bool, tint: [r,g,b] } — vertex colours bake a soft form shading
     (dark commissure edges, lit belly, bright free edge) so each cusp/leaflet
     reads as a separate flexible sheet even head-on. */
  function makeLeaflet(g, H, opts) {
    opts = opts || {};
    var tint = opts.tint || [1, 1, 1];
    var geo = new THREE.BufferGeometry();
    var pos = new Float32Array(LNU * LNV * 3), uv = new Float32Array(LNU * LNV * 2), col = new Float32Array(LNU * LNV * 3), idx = [];
    for (var iv = 0; iv < LNV; iv++) for (var iu = 0; iu < LNU; iu++) {
      var u = iu / (LNU - 1), v = iv / (LNV - 1), n = iv * LNU + iu;
      uv[n * 2] = u;
      uv[n * 2 + 1] = v;
      var edge = Math.pow(Math.sin(PI * u), opts.cusp ? 0.45 : 0.8);
      var sh = (opts.cusp ? 0.62 : 0.86) + (opts.cusp ? 0.44 : 0.16) * edge;
      sh *= 0.94 + 0.10 * Math.sin(PI * v);
      sh += 0.10 * K.sm(0.72, 1, v);            /* free-edge lift */
      sh -= 0.06 * (1 - v) * (1 - v);           /* hinge shadow */
      col[n * 3] = sh * tint[0];
      col[n * 3 + 1] = sh * tint[1];
      col[n * 3 + 2] = sh * tint[2];
    }
    for (iv = 0; iv < LNV - 1; iv++) for (iu = 0; iu < LNU - 1; iu++) {
      var a = iv * LNU + iu, b = a + 1, c2 = a + LNU, d = c2 + 1;
      idx.push(a, c2, b, b, c2, d);
    }
    geo.setIndex(idx);
    var posAttr = new THREE.BufferAttribute(pos, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr);
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    var mesh = H.track(new THREE.Mesh(geo, opts.cusp ? MAT.cusp : MAT.leaflet));
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    g.add(mesh);
    return { mesh: mesh, pos: pos };
  }
  function leafletPoint(L, u, v, out) {
    var fu = K.clamp(u, 0, 1) * (LNU - 1), fv = K.clamp(v, 0, 1) * (LNV - 1);
    var iu = Math.min(LNU - 2, Math.floor(fu)), iv = Math.min(LNV - 2, Math.floor(fv));
    var tu = fu - iu, tv = fv - iv, p = L.pos;
    function g(iu2, iv2, k) { return p[(iv2 * LNU + iu2) * 3 + k]; }
    for (var k = 0; k < 3; k++) {
      out.setComponent(k,
        K.lerp(K.lerp(g(iu, iv, k), g(iu + 1, iv, k), tu), K.lerp(g(iu, iv + 1, k), g(iu + 1, iv + 1, k), tu), tv));
    }
    return out;
  }

  var _H = new THREE.Vector3(), _Fc = new THREE.Vector3(), _Fo = new THREE.Vector3(), _rd = new THREE.Vector3(), _pc = new THREE.Vector3(), _po = new THREE.Vector3(), _tv2 = new THREE.Vector3();
  /* Leaflet flutter state, set per valve in poseValves: amplitude follows how
     fast the valve is moving and how much flow is crossing it. */
  var flutterAmp = 0, flutterPhase = 0;
  /* Pose one AV leaflet. def: {th0, th1, len, coapt:'line'|'centre'} */
  function poseAVLeaflet(L, F, def, open) {
    var ease = open * open * (3 - 2 * open);
    for (var iv = 0; iv < LNV; iv++) {
      var v = iv / (LNV - 1);
      for (var iu = 0; iu < LNU; iu++) {
        var u = iu / (LNU - 1);
        var th = def.th0 + u * (def.th1 - def.th0);
        var ct = Math.cos(th), st = Math.sin(th);
        _H.copy(F.dC).addScaledVector(F.d1, ct * F.drx).addScaledVector(F.d2, st * F.drz);
        _rd.copy(F.d1).multiplyScalar(ct).addScaledVector(F.d2, st).normalize();
        var len = def.len * (0.25 + 0.75 * Math.pow(Math.sin(PI * u), 0.8));
        if (def.coapt === 'line') _Fc.copy(F.dC).addScaledVector(F.d2, st * F.drz * 0.95).addScaledVector(F.d1, -0.02);
        else _Fc.copy(F.dC).addScaledVector(_rd, def.coaptR || 0.03);
        var dist = _H.distanceTo(_Fc);
        var belly = Math.max(0.014, (len - dist) * 0.58);
        _pc.lerpVectors(_H, _Fc, v).addScaledVector(F.dUp, belly * Math.sin(PI * v) + 0.003 * Math.sin(u * PI * 3) * v);
        _pc.addScaledVector(_rd, -0.045 * Math.sin(PI * u) * Math.sin(PI * v)); /* cupped toward the centre */
        /* Open: the free edge swings down into the ventricle, drawn toward the cavity centre.
           The sheet keeps a scoop — mid-leaflet pulled toward the axis, a belly toward the
           atrium, and a slight outward curl at the free edge — so it reads as a flexible
           cusp rather than a flat card. */
        _Fo.copy(_H).addScaledVector(F.dUp, -len * 0.88);
        _Fo.lerp(_tv2.copy(F.dC).addScaledVector(F.dUp, -len * 0.88), 0.35).addScaledVector(_rd, len * 0.02);
        var su = Math.sin(PI * u), sv = Math.sin(PI * v);
        _po.lerpVectors(_H, _Fo, v);
        _po.addScaledVector(_rd, -0.05 * su * Math.pow(sv, 1.4) + 0.02 * sv);
        _po.addScaledVector(F.dUp, 0.045 * sv * (0.35 + 0.65 * su));
        _po.addScaledVector(_rd, 0.03 * Math.pow(K.sm(0.78, 1, v), 2) * su);
        var w = K.sm(0, 1, ease * (1.2 - 0.35 * v));
        var k = (iv * LNU + iu) * 3;
        L.pos[k] = K.lerp(_pc.x, _po.x, w);
        L.pos[k + 1] = K.lerp(_pc.y, _po.y, w);
        L.pos[k + 2] = K.lerp(_pc.z, _po.z, w);
        if (flutterAmp > 0.01) {
          var fl = Math.sin(flutterPhase * 47 + u * 9 + v * 5) * 0.006 * flutterAmp *
                   Math.sin(PI * u) * 4 * v * (1 - v);
          L.pos[k] += F.dUp.x * fl; L.pos[k + 1] += F.dUp.y * fl; L.pos[k + 2] += F.dUp.z * fl;
        }
      }
    }
    L.mesh.geometry.attributes.position.needsUpdate = true;
    L.mesh.geometry.computeVertexNormals();
    if (!L.normalDynamic) {
      L.mesh.geometry.attributes.normal.setUsage(THREE.DynamicDrawUsage);
      L.normalDynamic = true;
    }
  }

  /* Pose one semilunar cusp. def: {phi (centre), h, rAnn, rSin} */
  function poseCusp(L, F, def, open) {
    var ease = open * open * (3 - 2 * open);
    for (var iv = 0; iv < LNV; iv++) {
      var v = iv / (LNV - 1);
      for (var iu = 0; iu < LNU; iu++) {
        var u = iu / (LNU - 1);
        var phi = def.phi + (u - 0.5) * (2 * PI / 3) * 1.04;
        var ct = Math.cos(phi), st = Math.sin(phi);
        _rd.copy(F.d1).multiplyScalar(ct).addScaledVector(F.d2, st).normalize();
        var hingeY = def.h * (0.5 - 0.5 * Math.cos(3 * (phi - def.phi)));
        _H.copy(F.dC).addScaledVector(_rd, def.rAnn * 1.01).addScaledVector(F.dUp, hingeY);
        _Fc.copy(F.dC).addScaledVector(F.dUp, def.h * 0.84).addScaledVector(_rd, 0.012);
        /* Closed: a deep pocket belly plus the nodulus bump at the free-edge centre,
           so the three cusps separate visually from straight front. */
        _pc.lerpVectors(_H, _Fc, v).addScaledVector(F.dUp, -0.06 * Math.sin(PI * v));
        _pc.addScaledVector(_rd, -0.032 * Math.sin(PI * u) * Math.sin(PI * v));
        var nod = Math.exp(-Math.pow((u - 0.5) / 0.15, 2)) * Math.exp(-Math.pow((v - 0.92) / 0.09, 2));
        _pc.addScaledVector(_rd, -0.013 * nod).addScaledVector(F.dUp, 0.006 * nod);
        var rSin = def.rAnn + (def.rSin - def.rAnn) * (0.35 + 0.65 * Math.pow(Math.cos(1.5 * (phi - def.phi)), 2));
        _Fo.copy(F.dC).addScaledVector(_rd, rSin * 0.96).addScaledVector(F.dUp, def.h * 0.55);
        _po.lerpVectors(_H, _Fo, v).addScaledVector(_rd, 0.02 * Math.sin(PI * v) - 0.012 * Math.sin(PI * u) * Math.sin(PI * v));
        var w = K.sm(0, 1, ease * (1.15 - 0.3 * v));
        var k = (iv * LNU + iu) * 3;
        L.pos[k] = K.lerp(_pc.x, _po.x, w);
        L.pos[k + 1] = K.lerp(_pc.y, _po.y, w);
        L.pos[k + 2] = K.lerp(_pc.z, _po.z, w);
        if (flutterAmp > 0.01) {
          var fl2 = Math.sin(flutterPhase * 53 + u * 7 + v * 6) * 0.005 * flutterAmp *
                    Math.sin(PI * u) * 4 * v * (1 - v);
          L.pos[k] += _rd.x * fl2; L.pos[k + 1] += _rd.y * fl2; L.pos[k + 2] += _rd.z * fl2;
        }
      }
    }
    L.mesh.geometry.attributes.position.needsUpdate = true;
    L.mesh.geometry.computeVertexNormals();
    if (!L.normalDynamic) {
      L.mesh.geometry.attributes.normal.setUsage(THREE.DynamicDrawUsage);
      L.normalDynamic = true;
    }
  }

  /* A vessel-style tube along a curve with a radius profile; returns geometry. */
  function tubeGeo(pts, rings, segs, radiusFn, closed) {
    var curve = new THREE.CatmullRomCurve3(pts.map(K.v3), !!closed);
    var pos = [], nor = [], uv = [], tt = [], idx = [];
    var T = new THREE.Vector3(), N = new THREE.Vector3(1, 0, 0), B = new THREE.Vector3(), C = new THREE.Vector3(), prevT = null;
    var R = closed ? rings : rings + 1;
    for (var i = 0; i < R; i++) {
      var s = closed ? i / rings : i / rings;
      curve.getPointAt(s, C);
      curve.getTangentAt(s, T);
      if (prevT) {
        var q = new THREE.Quaternion().setFromUnitVectors(prevT, T);
        N.applyQuaternion(q);
      } else {
        N.addScaledVector(T, -N.dot(T)).normalize();
      }
      B.crossVectors(T, N).normalize();
      N.crossVectors(B, T).normalize();
      prevT = T.clone();
      var tAxis = axisT(C.x, C.y, C.z);
      for (var j = 0; j < segs; j++) {
        var th = j / segs * 2 * PI;
        var r = radiusFn(s, th);
        var dx = N.x * Math.cos(th) + B.x * Math.sin(th);
        var dy = N.y * Math.cos(th) + B.y * Math.sin(th);
        var dz = N.z * Math.cos(th) + B.z * Math.sin(th);
        pos.push(C.x + dx * r, C.y + dy * r, C.z + dz * r);
        nor.push(dx, dy, dz);
        uv.push(j / segs, s);
        tt.push(tAxis);
      }
    }
    var ringCount = closed ? rings : rings + 1;
    for (i = 0; i < ringCount; i++) {
      var i2 = closed ? (i + 1) % rings : i + 1;
      if (!closed && i === ringCount - 1) break;
      for (j = 0; j < segs; j++) {
        var j2 = (j + 1) % segs;
        var a = i * segs + j, b = i * segs + j2, c2 = i2 * segs + j, d = i2 * segs + j2;
        idx.push(a, c2, b, b, c2, d);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setIndex(idx);
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('tt', new THREE.Float32BufferAttribute(tt, 1));
    return geo;
  }

  /* Semilunar root: three-lobed sinus wall, outer + inner, clipped by the cut. */
  function buildRoot(g, H, F, def, mat, matIn, pulse) {
    var C = F.C, up = F.up;
    var a0 = C.clone().addScaledVector(up, -0.08), a1 = C.clone().addScaledVector(up, def.h + 0.18);
    var pts = [[a0.x, a0.y, a0.z], [C.x, C.y, C.z], [a1.x, a1.y, a1.z]];
    var phi0 = def.cusps[0].phi;
    function radius(s, th) {
      var lob = 0.25 + 0.75 * (0.5 + 0.5 * Math.cos(3 * (th - phi0)));
      var bulge = Math.pow(Math.sin(PI * K.clamp(s * 1.12, 0, 1)), 1.3);
      return def.rAnn * (1 + (def.rSin / def.rAnn - 1) * bulge * lob) * (1 - 0.05 * K.sm(0.75, 1, s));
    }
    var geo = tubeGeo(pts, 24, 32, radius);
    /* tubeGeo frames start N toward +x, matching the annulus e1; lobes align with cusps. */
    var outer = addMesh(g, H, clipGeo(geo, clipF, 0.003), mat, { normals: true, axis: pts, pulse: pulse });
    var geoIn = tubeGeo(pts, 24, 32, function (s, th) { return radius(s, th) * 0.93; });
    var inner = addMesh(g, H, clipGeo(geoIn, clipF, 0.003), matIn, { normals: true, axis: pts, pulse: pulse, shadow: false });
    return { outer: outer, inner: inner };
  }

  function buildPapillary(g, H, base, tip, r0, r1) {
    var mid = [K.lerp(base[0], tip[0], 0.5), K.lerp(base[1], tip[1], 0.5), K.lerp(base[2], tip[2], 0.5)];
    var geo = tubeGeo([base, mid, tip], 12, 14, function (s) { return K.lerp(r0, r1, s) * (1 + 0.12 * Math.sin(s * PI)); });
    addMesh(g, H, clipGeo(geo, clipF, 0.004), MAT.pap, { normals: true, shadow: false });
    var head = new THREE.SphereGeometry(r1 * 1.25, 12, 10);
    head.translate(tip[0], tip[1], tip[2]);
    addMesh(g, H, clipGeo(head, clipF, 0.004), MAT.pap, { normals: true, shadow: false });
    var tv = new THREE.Vector3(tip[0], tip[1], tip[2]);
    return { tip: tv, w: HeartExt.pointWeights(tv.x, tv.y, tv.z, axisT(tv.x, tv.y, tv.z)) };
  }

  function buildValves(g, H) {
    var D = Math.PI / 180;
    S.valves = {};
    S.valves.mv = {
      frame: annulusFrame(LM.mitral, [-0.26, 0.84, -0.47], [-0.34, 0.24, 0.06], 0.29, 0.24),
      leaflets: [
        { th0: -64 * D, th1: 64 * D, len: 0.36, coapt: 'line', pap: 'split' },
        { th0: 56 * D, th1: 304 * D, len: 0.27, coapt: 'line', pap: 'split' }
      ],
      openSm: 1
    };
    S.valves.tv = {
      frame: annulusFrame(LM.tricuspid, [-0.46, 0.77, -0.46], [1, 0, 0.15], 0.30, 0.24),
      leaflets: [
        { th0: -59 * D, th1: 59 * D, len: 0.20, coapt: 'centre', coaptR: 0.10, pap: 'septal' },
        { th0: 51 * D, th1: 179 * D, len: 0.26, coapt: 'centre', pap: 'post' },
        { th0: 171 * D, th1: 309 * D, len: 0.32, coapt: 'centre', pap: 'ant' }
      ],
      openSm: 1
    };
    S.valves.ao = {
      frame: annulusFrame(LM.aortic, [-0.05, 0.999, -0.02], [1, 0, 0], 0.165, 0.165),
      h: 0.17, rAnn: 0.165, rSin: 0.195,
      cusps: [{ phi: 10 * D }, { phi: 130 * D }, { phi: 250 * D }],
      openSm: 0
    };
    S.valves.pv = {
      frame: annulusFrame(LM.pulmonary, [0.02, 0.99, -0.08], [1, 0, 0], 0.155, 0.155),
      h: 0.15, rAnn: 0.155, rSin: 0.18,
      cusps: [{ phi: 270 * D }, { phi: 30 * D }, { phi: 150 * D }],
      openSm: 0
    };
    ['mv', 'tv'].forEach(function (k) {
      S.valves[k].leaflets.forEach(function (lf, i) {
        lf.geo = makeLeaflet(g, H, { tint: i % 2 ? [0.97, 0.95, 0.92] : [1.03, 1.0, 0.96] });
      });
    });
    ['ao', 'pv'].forEach(function (k) {
      S.valves[k].cusps.forEach(function (cu, i) {
        cu.geo = makeLeaflet(g, H, { cusp: true, tint: [[1.04, 1.0, 0.94], [0.95, 0.93, 0.90], [1.0, 0.97, 1.02]][i % 3] });
        cu.def = { phi: cu.phi, h: S.valves[k].h, rAnn: S.valves[k].rAnn, rSin: S.valves[k].rSin };
      });
    });
    buildRoot(g, H, S.valves.ao.frame, S.valves.ao, MAT.aortic, MAT.aorticIn, 0.07);
    buildRoot(g, H, S.valves.pv.frame, S.valves.pv, MAT.pulmA, MAT.pulmAIn, 0.085);

    /* Coronary ostia: dark discs with short stubs in the left and right sinuses. */
    function ostium(F, phi, toward) {
      var rd = F.e1.clone().multiplyScalar(Math.cos(phi)).addScaledVector(F.e2, Math.sin(phi)).normalize();
      var c = F.C.clone().addScaledVector(rd, 0.185).addScaledVector(F.up, 0.10);
      var disc = new THREE.CircleGeometry(0.030, 16);
      var m4 = new THREE.Matrix4().lookAt(new THREE.Vector3(), rd.clone().negate(), F.up);
      disc.applyMatrix4(m4);
      disc.translate(c.x, c.y, c.z);
      addMesh(g, H, clipGeo(disc, clipF, 0.003), MAT.dark, { normals: true, shadow: false });
      var stub = tubeGeo([[c.x, c.y, c.z], toward], 6, 12, function () { return 0.030; });
      addMesh(g, H, clipGeo(stub, clipF, 0.003), MAT.aorticIn, { normals: true, shadow: false });
    }
    ostium(S.valves.ao.frame, 10 * D, [0.05, 0.56, 0.10]);
    ostium(S.valves.ao.frame, 250 * D, [-0.16, 0.55, 0.16]);

    /* Annulus rings (fibrous skeleton) at the AV valves. */
    ['mv', 'tv'].forEach(function (k) {
      var F = S.valves[k].frame, pts = [];
      for (var i = 0; i < 40; i++) {
        var th = i / 40 * 2 * PI;
        pts.push([
          F.C.x + F.e1.x * Math.cos(th) * F.rx + F.e2.x * Math.sin(th) * F.rz,
          F.C.y + F.e1.y * Math.cos(th) * F.rx + F.e2.y * Math.sin(th) * F.rz,
          F.C.z + F.e1.z * Math.cos(th) * F.rx + F.e2.z * Math.sin(th) * F.rz
        ]);
      }
      var geo = tubeGeo(pts, 48, 8, function () { return 0.010; }, true);
      addMesh(g, H, clipGeo(geo, clipF, 0.004), MAT.annulus, { normals: true, shadow: false });
    });

    /* Papillary muscles, moderator band, crista supraventricularis. */
    S.pap = {};
    S.pap.mvAL = buildPapillary(g, H, [0.66, -0.55, 0.10], [0.58, -0.30, 0.06], 0.055, 0.032);
    S.pap.mvPM = buildPapillary(g, H, [0.30, -0.70, -0.12], [0.38, -0.42, -0.06], 0.050, 0.030);
    S.pap.tvA = buildPapillary(g, H, [-0.55, -0.55, 0.30], [-0.48, -0.32, 0.26], 0.045, 0.028);
    S.pap.tvP = buildPapillary(g, H, [-0.15, -0.75, 0.10], [-0.20, -0.50, 0.12], 0.040, 0.025);
    S.pap.septal = [[0.00, -0.05, 0.10], [0.01, -0.25, 0.12], [-0.02, -0.45, 0.14]].map(function (p) {
      var v = new THREE.Vector3(p[0], p[1], p[2]);
      return { tip: v, w: HeartExt.pointWeights(v.x, v.y, v.z, axisT(v.x, v.y, v.z)) };
    });
    var mb = tubeGeo([[0.05, -0.55, 0.18], [-0.25, -0.58, 0.24], [-0.55, -0.55, 0.30]], 16, 10, function () { return 0.020; });
    addMesh(g, H, clipGeo(mb, clipF, 0.004), MAT.pap, { normals: true, shadow: false });
    var cr = tubeGeo([[0.10, -0.05, 0.22], [-0.08, 0.00, 0.30], [-0.25, 0.02, 0.34]], 16, 10, function () { return 0.028; });
    addMesh(g, H, clipGeo(cr, clipF, 0.004), MAT.pap, { normals: true, shadow: false });

    /* Chordae tendineae: one instanced mesh of thin cylinders. */
    var chordGeo = new THREE.CylinderGeometry(0.0038, 0.0038, 1, 5);
    S.chordae = H.track(new THREE.InstancedMesh(chordGeo, MAT.chord, 72));
    S.chordae.frustumCulled = false;
    S.chordae.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    g.add(S.chordae);
    S.chordList = [];
    var rows = [{ v: 1.0, us: [0.2, 0.35, 0.5, 0.65, 0.8] }, { v: 0.62, us: [0.3, 0.5, 0.7] }, { v: 0.4, us: [0.4, 0.6] }];
    function addChords(valve, papOf) {
      valve.leaflets.forEach(function (lf) {
        rows.forEach(function (row) {
          row.us.forEach(function (u) {
            S.chordList.push({ lf: lf, u: u, v: row.v, pap: papOf(lf, u) });
          });
        });
      });
    }
    addChords(S.valves.mv, function (lf, u) { return u <= 0.5 ? S.pap.mvAL : S.pap.mvPM; });
    var septalIdx = 0;
    addChords(S.valves.tv, function (lf) {
      if (lf.pap === 'ant') return S.pap.tvA;
      if (lf.pap === 'post') return S.pap.tvP;
      return S.pap.septal[(septalIdx++) % 3];
    });
    S.chordae.count = S.chordList.length;
  }

  var _cp = new THREE.Vector3(), _ct = new THREE.Vector3(), _cd = new THREE.Vector3(), _cmid = new THREE.Vector3(), _cm = new THREE.Matrix4(), _cq = new THREE.Quaternion(), _cs = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  function poseValves(m, open, dt, snap) {
    var V = S.valves;
    function approach(v, target) {
      if (snap) v.openSm = target;
      var prev = v.openSm;
      var rate = target < v.openSm ? dt * 0.055 : dt * 0.028;
      v.openSm += K.clamp(target - v.openSm, -rate, rate);
      /* Flutter: strongest while the leaflets are travelling or flow is
         crossing a partly-open valve; still when fully open or shut. */
      var speed = dt > 0 ? Math.abs(v.openSm - prev) / (dt / 1000) : 0;
      var flow = 4 * target * (1 - target);
      v.flutter = K.clamp(speed * 0.022 + flow * 0.38, 0, 1) *
        K.clamp(1 - (m.stall || 0) + 0.5 * (m.cpr || 0), 0, 1);
      return v.openSm;
    }
    flutterPhase = (m.simMs || 0) * 0.001;
    deformFrame(V.mv.frame, m, 1 - 0.10 * (m.lv || 0));
    deformFrame(V.tv.frame, m, 1 - 0.08 * (m.rv || 0));
    deformFrame(V.ao.frame, m, 1);
    deformFrame(V.pv.frame, m, 1);
    var om = approach(V.mv, open.mv), ot = approach(V.tv, open.tv);
    var oa = approach(V.ao, open.ao), op = approach(V.pv, open.pv);
    flutterAmp = V.mv.flutter || 0;
    V.mv.leaflets.forEach(function (lf) { poseAVLeaflet(lf.geo, V.mv.frame, lf, om); });
    flutterAmp = V.tv.flutter || 0;
    V.tv.leaflets.forEach(function (lf) { poseAVLeaflet(lf.geo, V.tv.frame, lf, ot); });
    flutterAmp = V.ao.flutter || 0;
    V.ao.cusps.forEach(function (cu) { poseCusp(cu.geo, V.ao.frame, cu.def, oa); });
    flutterAmp = V.pv.flutter || 0;
    V.pv.cusps.forEach(function (cu) { poseCusp(cu.geo, V.pv.frame, cu.def, op); });
    /* Chordae from deformed papillary tips to leaflet points. */
    for (var i = 0; i < S.chordList.length; i++) {
      var ch = S.chordList[i];
      HeartExt.deformPoint(ch.pap.tip, ch.pap.w, m, _ct);
      leafletPoint(ch.lf.geo, ch.u, ch.v, _cp);
      _cd.subVectors(_cp, _ct);
      var len = Math.max(0.001, _cd.length());
      _cd.normalize();
      _cq.setFromUnitVectors(_up, _cd);
      _cs.set(1, len, 1);
      _cm.compose(_cmid.addVectors(_ct, _cp).multiplyScalar(0.5), _cq, _cs);
      S.chordae.setMatrixAt(i, _cm);
    }
    S.chordae.instanceMatrix.needsUpdate = true;
  }

  /* ---- Great vessels (section versions) ---- */
  function buildVessel(g, H, pts, r0, r1, mat, matIn, pulse) {
    var rf = function (s) { return K.lerp(r0, r1, s); };
    var geo = tubeGeo(pts, 36, 20, rf);
    addMesh(g, H, clipGeo(geo, clipF, 0.003), mat, { normals: true, axis: pts, pulse: pulse });
    var geoIn = tubeGeo(pts, 36, 20, function (s) { return rf(s) * 0.92; });
    addMesh(g, H, clipGeo(geoIn, clipF, 0.003), matIn, { normals: true, axis: pts, pulse: pulse, shadow: false });
    /* Cut ends: dark disc slightly inside the rim. */
    var curve = new THREE.CatmullRomCurve3(pts.map(K.v3));
    [0, 1].forEach(function (s) {
      var C = curve.getPointAt(s), T = curve.getTangentAt(s);
      if (s === 0) T.negate();
      var disc = new THREE.CircleGeometry(rf(s) * 0.94, 20);
      var m4 = new THREE.Matrix4().lookAt(new THREE.Vector3(), T.clone().negate(), new THREE.Vector3(0, 1, 0));
      disc.applyMatrix4(m4);
      var inset = C.clone().addScaledVector(T, -rf(s) * 0.35);
      disc.translate(inset.x, inset.y, inset.z);
      addMesh(g, H, clipGeo(disc, clipF, 0.003), MAT.dark, { normals: true, axis: pts, pulse: pulse, shadow: false });
    });
  }
  function buildVessels(g, H) {
    buildVessel(g, H, [[-0.05, 0.72, 0.04], [-0.10, 0.95, 0.01], [-0.15, 1.18, -0.01], [-0.14, 1.48, -0.10], [0.06, 1.66, -0.28], [0.30, 1.62, -0.48], [0.43, 1.32, -0.62], [0.46, 0.80, -0.72], [0.45, 0.10, -0.77], [0.45, -0.35, -0.78]], 0.155, 0.13, MAT.aortic, MAT.aorticIn, 0.07);
    buildVessel(g, H, [[0.10, 0.66, 0.30], [0.09, 0.85, 0.26], [0.20, 1.04, 0.14], [0.28, 1.12, 0.05]], 0.15, 0.14, MAT.pulmA, MAT.pulmAIn, 0.085);
    buildVessel(g, H, [[0.28, 1.12, 0.05], [0.55, 1.20, -0.05], [1.05, 1.29, -0.17], [1.35, 1.33, -0.22]], 0.115, 0.10, MAT.pulmA, MAT.pulmAIn, 0.085);
    buildVessel(g, H, [[0.28, 1.12, 0.05], [-0.05, 1.10, -0.20], [-0.60, 1.09, -0.38], [-1.20, 1.15, -0.41]], 0.12, 0.10, MAT.pulmA, MAT.pulmAIn, 0.085);
    buildVessel(g, H, [[-0.60, 0.80, -0.05], [-0.66, 1.05, -0.08], [-0.69, 1.55, -0.06], [-0.67, 2.02, -0.05]], 0.145, 0.145, MAT.venous, MAT.venousIn, 0);
    buildVessel(g, H, [[-0.66, 0.16, -0.26], [-0.80, -0.35, -0.38], [-0.89, -0.92, -0.43], [-0.92, -1.45, -0.45]], 0.15, 0.15, MAT.venous, MAT.venousIn, 0);
    buildVessel(g, H, [[1.15, 0.82, -0.43], [0.80, 0.70, -0.38], [0.42, 0.62, -0.32]], 0.075, 0.075, MAT.pulmV, MAT.aorticIn, 0);
    buildVessel(g, H, [[1.15, 0.36, -0.44], [0.80, 0.40, -0.39], [0.44, 0.47, -0.31]], 0.075, 0.075, MAT.pulmV, MAT.aorticIn, 0);
    buildVessel(g, H, [[-0.95, 0.86, -0.47], [-0.60, 0.72, -0.42], [-0.27, 0.64, -0.40], [-0.02, 0.60, -0.33]], 0.075, 0.075, MAT.pulmV, MAT.aorticIn, 0);
    buildVessel(g, H, [[-0.95, 0.34, -0.45], [-0.60, 0.36, -0.42], [-0.25, 0.36, -0.42], [0.00, 0.44, -0.32]], 0.075, 0.075, MAT.pulmV, MAT.aorticIn, 0);
  }

  /* ---- Blood flow ---- */
  var BLUE = 0x3f66b8, RED = 0xc22430;
  function buildFlows(g, H) {
    var specs = [
      { id: 'svc', kind: 'venous', color: BLUE, n: 10, pts: [[-0.67, 1.95, -0.05], [-0.66, 1.30, -0.05], [-0.60, 0.85, -0.04], [-0.50, 0.55, -0.04]] },
      { id: 'ivc', kind: 'venous', color: BLUE, n: 12, pts: [[-0.92, -1.42, -0.44], [-0.86, -0.70, -0.40], [-0.74, -0.05, -0.30], [-0.62, 0.28, -0.14], [-0.52, 0.48, -0.05]] },
      { id: 'tv', kind: 'av', color: BLUE, n: 11, pts: [[-0.50, 0.52, -0.04], [-0.38, 0.24, 0.06], [-0.30, 0.02, 0.14], [-0.30, -0.40, 0.22], [-0.12, -0.78, 0.26]] },
      { id: 'rvOut', kind: 'art', color: BLUE, n: 12, pts: [[-0.12, -0.78, 0.26], [-0.05, -0.35, 0.34], [0.02, 0.08, 0.37], [0.07, 0.38, 0.33]] },
      { id: 'pa', kind: 'art', color: BLUE, n: 14, pts: [[0.07, 0.38, 0.33], [0.08, 0.62, 0.31], [0.16, 0.92, 0.20], [0.28, 1.10, 0.06], [0.55, 1.20, -0.05], [1.05, 1.29, -0.17]] },
      { id: 'paR', kind: 'art', color: BLUE, n: 10, gain: 0.7, pts: [[0.28, 1.10, 0.06], [-0.05, 1.10, -0.20], [-0.60, 1.09, -0.38], [-1.20, 1.15, -0.41]] },
      { id: 'pvL', kind: 'venous', color: RED, n: 9, pts: [[1.10, 0.80, -0.42], [0.80, 0.70, -0.38], [0.45, 0.62, -0.30], [0.22, 0.57, -0.27]] },
      { id: 'pvL2', kind: 'venous', color: RED, n: 9, pts: [[1.10, 0.38, -0.43], [0.80, 0.40, -0.39], [0.45, 0.47, -0.31], [0.24, 0.52, -0.27]] },
      { id: 'pvR', kind: 'venous', color: RED, n: 9, pts: [[-1.05, 0.84, -0.46], [-0.60, 0.72, -0.42], [-0.10, 0.62, -0.36], [0.12, 0.57, -0.29]] },
      { id: 'pvR2', kind: 'venous', color: RED, n: 9, pts: [[-0.90, 0.35, -0.44], [-0.60, 0.36, -0.42], [-0.25, 0.37, -0.41], [0.02, 0.45, -0.32]] },
      { id: 'mv', kind: 'av', color: RED, n: 11, pts: [[0.20, 0.55, -0.26], [0.28, 0.32, -0.08], [0.34, 0.05, 0.00], [0.44, -0.35, 0.02], [0.55, -0.85, 0.10]] },
      { id: 'lvOut', kind: 'art', color: RED, n: 12, pts: [[0.55, -0.85, 0.10], [0.38, -0.35, 0.04], [0.16, 0.12, 0.05], [0.02, 0.40, 0.06]] },
      { id: 'ao', kind: 'art', color: RED, n: 13, pts: [[0.02, 0.40, 0.06], [-0.06, 0.72, 0.04], [-0.14, 1.10, 0.00], [-0.13, 1.45, -0.10], [0.06, 1.64, -0.28], [0.30, 1.60, -0.48], [0.43, 1.30, -0.62], [0.46, 0.70, -0.72], [0.45, 0.00, -0.77]] },
      { id: 'mr', kind: 'regurg', mur: 'mr', phase: 'sys', color: RED, n: 10, pts: [[0.40, -0.05, 0.02], [0.34, 0.20, 0.00], [0.28, 0.40, -0.08], [0.24, 0.56, -0.20]] },
      { id: 'tr', kind: 'regurg', mur: 'tr', phase: 'sys', color: BLUE, n: 10, pts: [[-0.34, -0.05, 0.16], [-0.34, 0.18, 0.12], [-0.40, 0.40, 0.04], [-0.46, 0.58, -0.02]] },
      { id: 'ar', kind: 'regurg', mur: 'ar', phase: 'dia', color: RED, n: 10, pts: [[-0.02, 0.55, 0.06], [0.04, 0.30, 0.05], [0.16, 0.02, 0.04], [0.30, -0.35, 0.03]] },
      { id: 'pr', kind: 'regurg', mur: 'pr', phase: 'dia', color: BLUE, n: 10, pts: [[0.08, 0.52, 0.32], [0.04, 0.25, 0.35], [0.00, -0.05, 0.35], [-0.06, -0.40, 0.30]] },
      { id: 'vsd', kind: 'shunt', mur: 'vsd', color: RED, n: 10, pts: [[0.30, -0.30, 0.04], [0.14, -0.32, 0.08], [-0.02, -0.36, 0.14], [-0.16, -0.42, 0.20]] },
      { id: 'pda', kind: 'shunt', mur: 'pda', color: RED, n: 10, pts: [[0.34, 1.38, -0.50], [0.36, 1.28, -0.24], [0.42, 1.20, -0.02], [0.80, 1.24, -0.10]] }
    ];
    S.flows = specs.map(function (sp) {
      var f = new K.Flow(g, sp);
      f.phase = sp.phase;
      /* Rest points and weights let each stream ride the wall motion
         instead of floating in rest coordinates through a shrunken cavity. */
      f.restPts = sp.pts.map(function (pt) { return new THREE.Vector3(pt[0], pt[1], pt[2]); });
      f.weights = sp.pts.map(function (pt) {
        return HeartExt.pointWeights(pt[0], pt[1], pt[2], axisT(pt[0], pt[1], pt[2]));
      });
      return f;
    });
  }
  function forwardOpen(open, leak) {
    return K.clamp(((open || 0) - leak) / Math.max(0.05, 1 - leak), 0, 1);
  }
  function flowSpeed(fl, m, o) {
    var stall = K.clamp(m.stall || 0, 0, 1), cpr = K.clamp(m.cpr || 0, 0, 1);
    /* No output, no flow: VF, PEA and asystole pool rather than circulate.
       CPR partially restores forward flow. */
    var perf = K.clamp(1 - stall + cpr * 0.55, 0, 1);
    var hr = K.clamp((m.bpm || 70) / 70, 0.35, 2.2);
    if (m.vfib || m.pea) hr = Math.min(hr, 1);
    var mvF = forwardOpen(o.mv, m.mur === 'mr' ? 0.4 : 0);
    var tvF = forwardOpen(o.tv, m.mur === 'tr' ? 0.4 : 0);
    var aoF = forwardOpen(o.ao, m.mur === 'ar' ? 0.36 : 0);
    var pvF = forwardOpen(o.pv, m.mur === 'pr' ? 0.36 : 0);
    /* A stenotic valve passes a faster jet through a smaller opening. */
    var aoJet = 1 + 1.5 * (1 - (o.aoGate == null ? 1 : o.aoGate));
    var pvJet = 1 + 1.5 * (1 - (o.pvGate == null ? 1 : o.pvGate));
    var kick = m.kick || 0, sp = 0;
    if (m.flow && fl.kind !== 'regurg' && fl.kind !== 'shunt') {
      /* Stream speed is the simulated flow itself: venous return surges
         with the atrial kick, AV streams follow transmitral flow, arterial
         streams follow ejection — and all of them fall when preload falls
         or afterload rises, because the model says so. */
      if (fl.kind === 'venous') sp = 0.18 + 0.85 * m.flow.vr + 0.3 * kick;
      else if (fl.kind === 'av') sp = (fl.id === 'tv' ? m.flow.tv : m.flow.mv) * 1.15;
      else if (fl.kind === 'art') sp = ((fl.id === 'ao' || fl.id === 'lvOut') ? m.flow.ao * aoJet : m.flow.pv * pvJet) * 1.15;
      sp = sp * perf * (fl.gain || 1) * 0.42;
      return isFinite(sp) ? sp : 0;
    }
    if (fl.kind === 'venous') {
      var sideOpen = (fl.id === 'svc' || fl.id === 'ivc') ? tvF : mvF;
      sp = 0.25 + 0.75 * sideOpen + 0.35 * kick;
    } else if (fl.kind === 'av') {
      sp = (fl.id === 'tv' ? tvF : mvF) * (1 + 0.5 * kick);
    } else if (fl.kind === 'art') {
      sp = (fl.id === 'ao' || fl.id === 'lvOut') ? aoF * aoJet : pvF * pvJet;
    } else if (fl.kind === 'regurg' && fl.mur && m.mur === fl.mur) {
      if (fl.id === 'mr') sp = (1 - mvF) * (0.35 + 0.65 * (m.lv || 0));
      else if (fl.id === 'tr') sp = (1 - tvF) * (0.35 + 0.65 * (m.rv || 0));
      /* Early-diastolic decrescendo from the end of ejection (S2), not
         tied to AV-valve opening. */
      else if (fl.id === 'ar') sp = 0.95 * (S.regurgEnv || 0) * (1 - aoF) * K.clamp((o.ao || 0) / 0.36, 0, 1);
      else if (fl.id === 'pr') sp = 0.95 * (S.regurgEnv || 0) * (1 - pvF) * K.clamp((o.pv || 0) / 0.36, 0, 1);
    } else if (fl.kind === 'shunt' && fl.mur && m.mur === fl.mur) {
      if (fl.id === 'pda') sp = 0.45 + 0.45 * aoF;
      /* Holosystolic: no diastolic shunt flow. */
      else sp = 0.9 * Math.max(m.eject || 0, (m.lv || 0) * (1 - mvF));
    }
    sp = sp * perf * hr * (fl.gain || 1) * 0.42;
    return isFinite(sp) ? sp : 0;
  }
  function deformFlow(fl, m) {
    for (var i = 0; i < fl.restPts.length; i++) {
      HeartExt.deformPoint(fl.restPts[i], fl.weights[i], m, fl.curve.points[i]);
    }
  }

  /* ---- Build / update ---- */
  function build(root, H) {
    S = { group: root, soft: [], cav: {}, flows: [], cond: null, pap: {}, valves: {}, chordae: null, chordList: [], regurgEnv: 0, lastUpdateMs: 0 };
    LM = HeartExt.landmarks;
    makePlane();
    buildMaterials();
    buildShell(root, H);
    buildCavities(root, H);
    buildCap(root, H);
    buildValves(root, H);
    buildVessels(root, H);
    buildFlows(root, H);
    S.X = {
      H: H, loftPoint: loftPoint, soft: soft, addMesh: addMesh,
      MAT: MAT, PL: PL, LM: LM, clipF: clipF, clipGeo: clipGeo, tubeGeo: tubeGeo, axisT: axisT
    };
    if (HeartSection.detail) HeartSection.detail(root, S, S.X);
    if (HeartSection.conduction) S.cond = HeartSection.conduction(root, S, H);
    return S;
  }

  var _laC = new THREE.Vector3(), _laW = null;
  function update(m, open, dt) {
    if (!S) return;
    setField(m);
    HeartExt.deformMeshes(S.soft, m);
    /* The LA sits outside the old warp's atrial zone: add its contraction and AF quiver directly. */
    if (S.cav.la) {
      if (!_laW) _laW = HeartExt.pointWeights(0.17, 0.55, -0.28, axisT(0.17, 0.55, -0.28));
      HeartExt.deformPoint(_laC.set(0.17, 0.55, -0.28), _laW, m, _laC);
      var pos = S.cav.la.mesh.geometry.attributes.position;
      var rest = S.cav.la.mesh.userData.rest;
      var shrink = 0.10 * (m.a || 0), q = (m.quiverA || 0) * 0.006, tms = m.simMs || 0;
      if (shrink > 0.001 || q > 0.0005) {
        for (var i = 0; i < pos.count; i++) {
          var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          var ph = rest[i * 3] * 13 + rest[i * 3 + 1] * 17 + rest[i * 3 + 2] * 11;
          x += (_laC.x - x) * shrink + q * Math.sin(tms * 0.09 + ph);
          y += (_laC.y - y) * shrink + q * Math.cos(tms * 0.11 + ph * 1.3);
          z += (_laC.z - z) * shrink;
          pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
      }
    }
    var nowMs = performance.now();
    var snap = !!(S.lastUpdateMs && nowMs - S.lastUpdateMs > 250);
    S.lastUpdateMs = nowMs;
    poseValves(m, open, dt, snap);
    if (S.cond) S.cond(m, dt);
    if (Math.max(open.ao || 0, open.pv || 0) > 0.45) S.regurgEnv = 1;
    else S.regurgEnv = (S.regurgEnv || 0) * Math.exp(-dt / 320);
    var pool = (m.stall || 0) > 0.5;
    for (var f = 0; f < S.flows.length; f++) {
      var fl = S.flows[f];
      var speed = flowSpeed(fl, m, open);
      if (speed > 0.003 || pool || fl.mesh.visible || !fl.initialized) deformFlow(fl, m);
      var jit = 0.004 + 0.02 * (m.quiverV || 0) + ((fl.id === 'mv' || fl.id === 'tv') ? 0.008 * (m.quiverA || 0) : 0);
      fl.advance(speed, dt, jit, (m.simMs || 0) / 1000, pool);
    }
  }

  /* [code, x, y, colour, full text, z, preferred side (-1 left, 0 centre, 1 right),
     preferred vertical offset px, priority (1 = keep first when space runs out)] */
  var LABELS = [
    ['RA', -0.48, 0.55, '#7fb0ff', 'Right atrium — receives venous blood from the body', 0.05, -1, -6, 2],
    ['LA', 0.20, 0.60, '#ff8a7a', 'Left atrium — receives oxygenated blood from the lungs', -0.10, 1, -6, 2],
    ['RV', -0.35, -0.35, '#7fb0ff', 'Right ventricle — pumps blood to the lungs', 0.30, -1, 8, 2],
    ['LV', 0.45, -0.45, '#ff8a7a', 'Left ventricle — thick-walled, pumps blood to the body', 0.05, 1, 8, 2],
    ['IVS', 0.16, -0.45, '#e8e8e8', 'Interventricular septum', 0.02, 0, 26, 4],
    ['Ao', -0.18, 1.50, '#ff8a7a', 'Aorta — carries blood to the body', -0.05, -1, -4, 3],
    ['PA', 0.55, 1.22, '#7fb0ff', 'Pulmonary artery — carries blood to the lungs', 0.05, 1, -4, 3],
    ['SVC', -0.68, 1.60, '#7fb0ff', 'Superior vena cava', 0.0, -1, 0, 3],
    ['IVC', -0.90, -1.10, '#7fb0ff', 'Inferior vena cava', -0.35, -1, 0, 3],
    ['MV', 0.32, 0.24, '#ffd27f', 'Mitral valve — two leaflets', 0.10, 1, 10, 1],
    ['TV', -0.30, 0.18, '#ffd27f', 'Tricuspid valve — three leaflets', 0.22, -1, 10, 1],
    ['AoV', -0.02, 0.48, '#ffd27f', 'Aortic valve — three cusps', 0.16, -1, -16, 1],
    ['PV', 0.08, 0.42, '#ffd27f', 'Pulmonary valve — three cusps', 0.40, 1, -16, 1]
  ];

  return {
    build: build,
    update: update,
    setField: setField,
    warp: warp,
    P: P,
    labels: LABELS,
    plane: function () { return PL; },
    state: function () { return S; }
  };
})();
