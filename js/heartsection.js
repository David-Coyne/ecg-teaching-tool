/* Coronal section of the heart, anterior wall removed, seen from the front.
   x = patient's left, y = superior, z = anterior. The cut face lies in z = 0.
   The myocardium is one slab; the right and left heart are bays cut into it,
   each open at the top through its arterial root. */
var HeartSection = (function () {
  'use strict';
  var K = HeartKit, DEPTH = 0.34, ZMID = -0.15, S = null;

  var OUT_L = [[0.72, -1.32], [1.0, -0.9], [1.1, -0.4], [1.06, 0.0], [0.96, 0.14], [0.96, 0.42], [0.84, 0.7], [0.52, 0.77], [0.38, 0.7], [0.345, 0.74]];
  /* Aortic root with a sinus of Valsalva, aorto-mitral curtain, left atrium, mitral ring, LV free wall, apex, septum. */
  var LEFT = [[0.3, 0.74], [0.328, 0.6], [0.3, 0.46], [0.32, 0.3], [0.38, 0.13], [0.43, 0.3], [0.47, 0.56], [0.6, 0.66], [0.76, 0.6], [0.82, 0.4], [0.8, 0.12], [0.86, -0.3], [0.8, -0.75], [0.66, -1.1], [0.48, -0.95], [0.28, -0.55], [0.13, -0.1], [0.06, 0.2], [0.04, 0.46], [0.04, 0.74]];
  /* Pulmonary root, septum, RV apex, thin free wall, tricuspid ring, right atrium, infundibulum. */
  var RIGHT = [[-0.02, 0.74], [-0.02, 0.46], [-0.03, 0.2], [-0.06, -0.1], [0.1, -0.55], [0.31, -0.93], [-0.05, -1.04], [-0.44, -0.83], [-0.78, -0.48], [-0.91, -0.1], [-0.9, 0.12], [-0.9, 0.4], [-0.83, 0.62], [-0.73, 0.71], [-0.73, 0.92]];
  var OUT_R = [[-0.78, 0.92], [-0.79, 0.77], [-0.9, 0.68], [-0.96, 0.56], [-0.98, 0.4], [-0.94, 0.14], [-0.96, -0.1], [-0.82, -0.55], [-0.44, -0.95], [0.1, -1.22]];
  /* Wall between the right atrium and the outflow tract: crista, infundibulum and the medial lip of the SVC. */
  var CRISTA = [[-0.24, 0.74], [-0.268, 0.6], [-0.24, 0.46], [-0.28, 0.3], [-0.34, 0.12], [-0.38, 0.4], [-0.46, 0.6], [-0.54, 0.71], [-0.54, 0.92], [-0.49, 0.92], [-0.47, 0.76], [-0.34, 0.69], [-0.29, 0.74]];
  var MID = [[0.01, 0.765], [0.01, 0.3], [0.04, -0.1], [0.2, -0.55], [0.41, -0.94], [0.72, -1.32]];

  /* Cavities: weight centre, radii, wall falloff, and the point the wall moves towards. */
  var CAV = {
    lv: [0.56, -0.42, 0.34, 0.72, 0.95, 0.56, -0.5],
    rv: [-0.47, -0.3, 0.42, 0.62, 0.4, -0.15, -0.3],
    la: [0.65, 0.4, 0.24, 0.27, 0.4, 0.65, 0.4],
    ra: [-0.63, 0.42, 0.29, 0.3, 0.4, -0.63, 0.42]
  };
  var W = { lvx: 0, lvy: 0, rvx: 0, rvy: 0, la: 0, ra: 0, d: 0, qa: 0, qv: 0, t: 0 };
  var P = { x: 0, y: 0 };

  function chaikin(pts, rounds) {
    for (var r = 0; r < rounds; r++) {
      var out = [];
      for (var i = 0; i < pts.length; i++) {
        var a = pts[i], b = pts[(i + 1) % pts.length];
        out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
        out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      pts = out;
    }
    return pts;
  }

  function pull(x, y, c, kx, ky) {
    if (!kx && !ky) return;
    var ex = (x - c[0]) / c[2], ey = (y - c[1]) / c[3];
    var d = Math.sqrt(ex * ex + ey * ey);
    var g = d <= 1 ? 1 : Math.max(0, 1 - (d - 1) / c[4]) / d;
    P.x -= (x - c[5]) * kx * g;
    P.y -= (y - c[6]) * ky * g;
  }

  /* Displacement field of the beating heart: radial wall motion towards each
     cavity, descent of the atrioventricular plane, and fibrillatory quiver. */
  function warp(x, y) {
    if (typeof HeartStruct === 'object' && HeartStruct.morph) {
      var mp = HeartStruct.morph(x, y);
      x = mp[0]; y = mp[1];
    }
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

  function keepRest(mesh) {
    mesh.userData.rest = new Float32Array(mesh.geometry.attributes.position.array);
    return mesh;
  }

  function applyWarp(mesh) {
    var rest = mesh.userData.rest, pos = mesh.geometry.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      warp(rest[i * 3], rest[i * 3 + 1]);
      pos.setXY(i, P.x, P.y);
    }
    pos.needsUpdate = true;
  }

  function shapeOf(pts) {
    return new THREE.Shape(pts.map(function (p) { return new THREE.Vector2(p[0], p[1]); }));
  }

  /* Cut muscle on the face, paler fibrous tissue at the arterial roots, endocardium in the bays. */
  function paintSlab(geo) {
    var pos = geo.attributes.position, nor = geo.attributes.normal;
    var col = new Float32Array(pos.count * 3), c = new THREE.Color();
    var muscle = K.lin(0x7a2228), atrial = K.lin(0x8c3a40), root = K.lin(0xc4a888), endo = K.lin(0xe0b4b0), epi = K.lin(0x5c141c);
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), y = pos.getY(i), nz = nor.getZ(i);
      if (nz > 0.5) {
        if (y > 0.44 && Math.abs(x) < 0.37) c.copy(root);
        else if (y > 0.14) c.copy(atrial);
        else c.copy(muscle);
      } else if (nz < -0.5) c.copy(epi);
      else c.copy(endo);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }

  var RAD = Math.PI / 180;
  /* Leaflets seen edge-on: hinge point, length, direction when closed and when open (degrees from +x). */
  var LEAFLETS = [
    { v: 'mv', x: 0.4, y: 0.13, len: 0.3, shut: -15, open: -75 },
    { v: 'mv', x: 0.8, y: 0.12, len: 0.2, shut: 200, open: 252 },
    { v: 'tv', x: -0.9, y: 0.12, len: 0.3, shut: -14, open: -72 },
    { v: 'tv', x: -0.34, y: 0.12, len: 0.24, shut: 197, open: 252 },
    { v: 'ao', x: 0.04, y: 0.44, len: 0.15, shut: -22, open: 78 },
    { v: 'ao', x: 0.3, y: 0.44, len: 0.15, shut: 202, open: 102 },
    { v: 'pv', x: -0.24, y: 0.44, len: 0.13, shut: -22, open: 78 },
    { v: 'pv', x: -0.02, y: 0.44, len: 0.13, shut: 202, open: 102 }
  ];
  /* Papillary muscles: base in the wall, tip in the cavity, and the leaflets each one tethers. */
  var PAPS = [
    { bx: 0.82, by: -0.62, tx: 0.72, ty: -0.34, to: [0, 1] },
    { bx: 0.42, by: -0.74, tx: 0.52, ty: -0.44, to: [0, 1] },
    { bx: -0.7, by: -0.58, tx: -0.58, ty: -0.3, to: [2, 3] },
    { bx: 0.06, by: -0.44, tx: -0.12, ty: -0.3, to: [2, 3] }
  ];
  var BAND = [0.14, -0.62, -0.65, -0.58];

  function buildValves(g, H) {
    var leafMat = K.tissue(0xe6d0b4, 0.34, 0.4), papMat = K.tissue(0x8e3238, 0.4, 0.46);
    var chordMat = K.tissue(0xf4e6d4, 0.38, 0.28);
    leafMat.transparent = true;
    leafMat.opacity = 0.74;
    leafMat.side = THREE.DoubleSide;
    leafMat.sheen = K.lin(0xc8b090);
    if (typeof HeartTex === 'object' && HeartTex.leaflet) leafMat.map = HeartTex.leaflet();
    K.flesh(leafMat, 0.22);
    K.flesh(papMat, 0.2);
    LEAFLETS.forEach(function (d) {
      var semilunar = d.v === 'ao' || d.v === 'pv';
      var geo = new THREE.BoxGeometry(semilunar ? 0.016 : 0.02, d.len, 0.32, 1, 10, 1);
      geo.translate(0, d.len / 2, 0);
      /* Taper to a thin free edge, with the slight belly of a real leaflet. */
      var pos = geo.attributes.position, side = d.shut > 90 ? -1 : 1;
      for (var i = 0; i < pos.count; i++) {
        var f = pos.getY(i) / d.len;
        pos.setX(i, pos.getX(i) * (1 - 0.6 * f) - side * 0.035 * Math.sin(f * Math.PI) * (semilunar ? 1.2 : 0.7));
      }
      geo.computeVertexNormals();
      var m = H.track(new THREE.Mesh(geo, leafMat));
      m.castShadow = m.receiveShadow = true;
      m.position.z = ZMID;
      m.userData = { d: d, tipX: 0, tipY: 0, rest: new Float32Array(pos.array), side: side, belly: semilunar ? 1.2 : 0.7 };
      g.add(m);
      S.leaflets.push(m);
    });
    var papGeo = new THREE.CylinderGeometry(0.028, 0.058, 1, 12, 1);
    PAPS.forEach(function (d) {
      var m = H.track(new THREE.Mesh(papGeo, papMat));
      m.castShadow = m.receiveShadow = true;
      m.userData = { d: d, tipX: 0, tipY: 0 };
      g.add(m);
      S.paps.push(m);
    });
    S.band = H.track(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 8, 1), papMat));
    g.add(S.band);
    /* Chordae tendineae: a fan of cords from each papillary head to the leaflet edge and belly. */
    S.chords = [];
    PAPS.forEach(function (d, pi) {
      d.to.forEach(function (li) {
        for (var c = 0; c < 5; c++) {
          var cord = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0036, 1, 5), chordMat);
          cord.userData = { pap: pi, leaf: li, fan: c, z: ZMID + (c - 2) * 0.028 };
          g.add(cord);
          S.chords.push(cord);
        }
      });
    });
  }

  /* open = { mv, tv, ao, pv } in 0..1. Hinges, papillary muscles and chordae ride on the moving wall. */
  function poseValves(open) {
    var i, m, d;
    for (i = 0; i < S.leaflets.length; i++) {
      m = S.leaflets[i]; d = m.userData.d;
      var opened = K.clamp(open[d.v], 0, 1);
      var angDeg = K.lerp(d.shut, d.open, opened);
      if (typeof HeartStruct === 'object' && HeartStruct.samAngle) {
        var sam = HeartStruct.samAngle(d, opened, open.eject);
        if (sam != null) angDeg = sam;
      }
      var ang = angDeg * RAD;
      warp(d.x, d.y);
      m.position.x = P.x; m.position.y = P.y;
      m.rotation.z = ang - Math.PI / 2;
      /* Closed leaflets belly toward the atrium under pressure; open leaflets flatten against the wall. */
      var rest = m.userData.rest, lp = m.geometry.attributes.position;
      var bow = m.userData.side * 0.035 * m.userData.belly * (1 - opened) * (d.v === 'mv' || d.v === 'tv' ? 1.35 : 0.8);
      for (var vi = 0; vi < lp.count; vi++) {
        var f = rest[vi * 3 + 1] / d.len;
        lp.setX(vi, rest[vi * 3] - bow * Math.sin(f * Math.PI));
      }
      lp.needsUpdate = true;
      m.geometry.computeVertexNormals();
      m.userData.tipX = P.x + Math.cos(ang) * d.len;
      m.userData.tipY = P.y + Math.sin(ang) * d.len;
      m.userData.midX = P.x + Math.cos(ang) * d.len * 0.55;
      m.userData.midY = P.y + Math.sin(ang) * d.len * 0.55;
      m.userData.ang = ang;
    }
    for (i = 0; i < S.paps.length; i++) {
      m = S.paps[i]; d = m.userData.d;
      warp(d.bx, d.by);
      var bx = P.x, by = P.y;
      warp(d.tx, d.ty);
      K.span(m, bx, by, P.x, P.y, ZMID);
      m.userData.tipX = P.x; m.userData.tipY = P.y;
    }
    for (i = 0; i < S.chords.length; i++) {
      var cord = S.chords[i], pap = S.paps[cord.userData.pap].userData, lf = S.leaflets[cord.userData.leaf];
      var reach = [1, 0.82, 0.64, 0.46, 0.3][cord.userData.fan] || 0.5;
      var angL = lf.userData.ang, lx = lf.position.x + Math.cos(angL) * lf.userData.d.len * reach;
      var ly = lf.position.y + Math.sin(angL) * lf.userData.d.len * reach;
      K.span(cord, pap.tipX, pap.tipY, lx, ly, cord.userData.z);
    }
    warp(BAND[0], BAND[1]);
    var sx = P.x, sy = P.y;
    warp(BAND[2], BAND[3]);
    K.span(S.band, sx, sy, P.x, P.y, ZMID - 0.06);
  }

  var OXY = 0xb85a52, DEOXY = 0x5a6ea8;

  /* A vessel opened along the cut plane: the far wall remains, so the lumen is seen from the front. */
  function pipe(g, H, pts, r, hex, back) {
    var curve = new THREE.CatmullRomCurve3(pts.map(K.v3)), segs = 44, rad = 18, i, c = new THREE.Vector3();
    var full = new THREE.TubeGeometry(curve, segs, 1, rad, false), p = full.attributes.position;
    /* r is a radius, or [root radius, radius beyond the root]. */
    for (i = 0; i < p.count; i++) {
      var t = Math.floor(i / (rad + 1)) / segs, w = r.length ? K.lerp(r[0], r[1], K.sm(0.04, 0.22, t)) : r;
      curve.getPointAt(t, c);
      p.setXYZ(i, c.x + (p.getX(i) - c.x) * w, c.y + (p.getY(i) - c.y) * w, c.z + (p.getZ(i) - c.z) * w);
    }
    var geo = K.clipMaxZ(full, 0), axis = curve.getSpacedPoints(90), nor = geo.attributes.normal, v = new THREE.Vector3();
    p = geo.attributes.position;
    /* Smooth shading: normals point away from the nearest point of the centreline. */
    for (i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      var best = 0, bd = Infinity;
      for (var k = 0; k < axis.length; k++) { var d = v.distanceToSquared(axis[k]); if (d < bd) { bd = d; best = k; } }
      v.sub(axis[best]).normalize();
      nor.setXYZ(i, v.x, v.y, v.z);
      if (back) p.setZ(i, p.getZ(i) - back(p.getY(i)));
    }
    var wallMat = K.tissue(hex, 0.44, 0.34);
    K.flesh(wallMat, 0.16);
    var wallMesh = new THREE.Mesh(geo, wallMat);
    wallMesh.castShadow = wallMesh.receiveShadow = true;
    g.add(wallMesh);
    var lumen = new THREE.MeshStandardMaterial({ color: K.lin(hex).multiplyScalar(0.42), roughness: 0.4, side: THREE.BackSide });
    g.add(new THREE.Mesh(geo, lumen));
  }

  function buildVessels(g, H) {
    /* The aorta rises behind the pulmonary trunk; its arch runs backwards over the pulmonary
       bifurcation and the descending limb lies behind the heart. */
    function behind(y) { return 0.2 * K.sm(0.76, 1.06, y); }
    pipe(g, H, [[0.17, 0.66], [0.04, 0.94], [-0.2, 1.2], [-0.14, 1.5, -0.02], [0.12, 1.62, -0.18], [0.38, 1.48, -0.4], [0.48, 1.08, -0.52], [0.48, 0.4, -0.56]], [0.13, 0.17], OXY, behind);
    [[-0.16, 1.52, 0, -0.26, 1.98, 0, 0.075], [0.06, 1.62, -0.14, 0.08, 2.02, -0.12, 0.058], [0.28, 1.56, -0.32, 0.38, 1.98, -0.32, 0.065]].forEach(function (b) {
      pipe(g, H, [[b[0], b[1] - 0.06, b[2]], [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], [b[3], b[4], b[5]]], b[6], OXY, behind);
    });
    pipe(g, H, [[-0.13, 0.66], [-0.02, 0.92], [0.18, 1.1], [0.5, 1.2], [0.86, 1.22], [1.16, 1.3]], [0.11, 0.14], DEOXY);
    /* Right pulmonary artery passes behind the ascending aorta and the SVC. */
    pipe(g, H, [[0.3, 1.14, -0.3], [-0.2, 1.12, -0.46], [-0.7, 1.1, -0.46], [-1.12, 1.16, -0.4]], 0.1, DEOXY);
    pipe(g, H, [[-0.635, 0.84], [-0.65, 1.2], [-0.66, 1.62], [-0.65, 1.98]], [0.095, 0.13], DEOXY);
    /* The IVC rises behind the heart and opens into the floor of the right atrium. */
    pipe(g, H, [[-0.78, 0.22, -0.46], [-0.9, -0.3, -0.46], [-0.97, -0.8, -0.46], [-0.98, -1.5, -0.46]], 0.14, DEOXY);
    /* Pulmonary veins enter the back of the left atrium, two from each lung. */
    pipe(g, H, [[1.34, 0.68, -0.2], [1.1, 0.6, -0.2], [0.86, 0.52, -0.2]], 0.075, OXY);
    pipe(g, H, [[1.34, 0.3, -0.2], [1.1, 0.34, -0.2], [0.88, 0.36, -0.2]], 0.075, OXY);
    pipe(g, H, [[-1.12, 0.84, -0.44], [-0.4, 0.66, -0.42], [0.5, 0.56, -0.38]], 0.075, OXY);
    pipe(g, H, [[-1.12, 0.52, -0.44], [-0.4, 0.46, -0.42], [0.5, 0.42, -0.38]], 0.075, OXY);
  }

  var BLUE = 0x4a78d0, RED = 0xd4454c;
  var FLOWS = [
    { id: 'svc', kind: 'venous', color: BLUE, n: 14, pts: [[-0.65, 1.94, -0.06], [-0.655, 1.3, -0.06], [-0.64, 0.8, -0.1], [-0.62, 0.42, -0.12]] },
    { id: 'ivc', kind: 'venous', color: BLUE, n: 7, pts: [[-0.98, -1.45, -0.46], [-0.95, -0.7, -0.46], [-0.82, 0.05, -0.42], [-0.74, 0.3, -0.24], [-0.66, 0.42, -0.12]] },
    { id: 'tv', kind: 'av', color: BLUE, n: 14, pts: [[-0.62, 0.42, -0.12], [-0.6, 0.1, -0.12], [-0.52, -0.3, -0.12], [-0.34, -0.72, -0.12]] },
    { id: 'rvOut', kind: 'art', color: BLUE, n: 12, pts: [[-0.34, -0.72, -0.12], [-0.2, -0.3, -0.12], [-0.14, 0.2, -0.1], [-0.13, 0.6, -0.08]] },
    { id: 'pa', kind: 'art', color: BLUE, n: 9, pts: [[-0.13, 0.6, -0.06], [-0.02, 0.92, -0.05], [0.18, 1.1, -0.05], [0.5, 1.2, -0.05], [1.08, 1.29, -0.05]] },
    { id: 'pv', kind: 'venous', color: RED, n: 7, pts: [[1.3, 0.67, -0.2], [0.95, 0.56, -0.2], [0.7, 0.44, -0.14]] },
    { id: 'pv2', kind: 'venous', color: RED, n: 7, pts: [[1.3, 0.3, -0.2], [0.95, 0.35, -0.2], [0.7, 0.4, -0.14]] },
    { id: 'mv', kind: 'av', color: RED, n: 14, pts: [[0.66, 0.42, -0.12], [0.64, 0.1, -0.12], [0.66, -0.35, -0.12], [0.62, -0.82, -0.12]] },
    { id: 'lvOut', kind: 'art', color: RED, n: 12, pts: [[0.62, -0.82, -0.12], [0.4, -0.4, -0.12], [0.22, 0.1, -0.12], [0.17, 0.6, -0.1]] },
    { id: 'ao', kind: 'art', color: RED, n: 16, pts: [[0.17, 0.6, -0.1], [0.04, 0.94, -0.22], [-0.2, 1.2, -0.26], [-0.14, 1.5, -0.28], [0.12, 1.62, -0.42], [0.38, 1.48, -0.62], [0.48, 1.08, -0.72], [0.48, 0.5, -0.76]] },
    { id: 'mr', kind: 'regurg', mur: 'mr', color: RED, n: 6, pts: [[0.62, -0.1, -0.12], [0.62, 0.14, -0.12], [0.66, 0.34, -0.12], [0.7, 0.54, -0.12]] },
    { id: 'asJet', kind: 'jet', mur: 'as', color: RED, n: 7, pts: [[0.18, 0.42, -0.12], [0.17, 0.58, -0.12], [0.1, 0.78, -0.14], [0.02, 0.96, -0.18]] },
    { id: 'hocmJet', kind: 'jet', mur: 'hocm', color: RED, n: 6, pts: [[0.34, -0.08, -0.12], [0.24, 0.12, -0.12], [0.18, 0.32, -0.12], [0.16, 0.52, -0.12]] },
    { id: 'msJet', kind: 'jet', mur: 'ms', color: RED, n: 5, pts: [[0.64, 0.28, -0.12], [0.62, 0.12, -0.12], [0.6, -0.08, -0.12], [0.58, -0.32, -0.12]] },
    { id: 'tr', kind: 'regurg', mur: 'tr', color: BLUE, n: 6, pts: [[-0.58, -0.1, -0.12], [-0.6, 0.14, -0.12], [-0.64, 0.36, -0.12], [-0.66, 0.58, -0.12]] },
    { id: 'ar', kind: 'regurg', mur: 'ar', color: RED, n: 6, pts: [[0.17, 0.62, -0.12], [0.18, 0.36, -0.12], [0.26, 0.0, -0.12], [0.42, -0.4, -0.12]] },
    { id: 'pr', kind: 'regurg', mur: 'pr', color: BLUE, n: 6, pts: [[-0.13, 0.62, -0.1], [-0.14, 0.36, -0.12], [-0.16, 0.0, -0.12], [-0.24, -0.4, -0.12]] },
    { id: 'vsd', kind: 'shunt', mur: 'vsd', color: RED, n: 5, pts: [[0.36, -0.3, -0.12], [0.2, -0.3, -0.12], [0.04, -0.32, -0.12], [-0.14, -0.38, -0.12]] },
    { id: 'pda', kind: 'shunt', mur: 'pda', color: RED, n: 5, pts: [[0.4, 1.4, -0.56], [0.42, 1.3, -0.3], [0.5, 1.22, -0.08], [0.9, 1.23, -0.05]] }
  ];

  function buildFlows(g) {
    if (typeof HeartFlow === 'object' && HeartFlow.build) {
      HeartFlow.build(g);
      return;
    }
    FLOWS.forEach(function (spec) { S.flows.push(new K.Flow(g, spec)); });
  }

  function speedOf(f, m, open) {
    var hr = K.clamp((m.bpm || 70) / 70, 0.35, 2.3), s = 0;
    /* Veins fill the atria while the base descends in systole and again in early diastole;
       the ventricles fill fast at first, slow in diastasis, then take the atrial kick. */
    var pre = m.preload == null ? 0.5 : m.preload;
    var svN = (m.sv == null ? 70 : m.sv) / 70;
    if (f.kind === 'venous') s = 0.3 * (0.45 + 0.9 * pre) * Math.max(0.12, 0.3 + 0.5 * Math.max(m.lv || 0, m.rv || 0) + 0.5 * (open.early || 0) - 0.3 * (m.kick || 0));
    else if (f.kind === 'av') s = 0.7 * open[f.id] * (0.22 + 0.95 * (open.early || 0) + 1.1 * (m.kick || 0)) * (0.55 + 0.7 * pre);
    else if (f.kind === 'art') s = 1.05 * (m.eject || 0) * svN * (f.id === 'ao' || f.id === 'lvOut' ? open.aoGate : open.pvGate);
    else if (f.kind === 'regurg') s = 0.7 * (f.mur === 'mr' || f.mur === 'tr' ? m.eject || 0 : 1 - (m.eject || 0));
    else if (f.kind === 'jet') s = f.mur === 'ms' ? 0.55 * (open.mv || 0) * (0.4 + 0.8 * (open.early || 0)) : 0.95 * (m.eject || 0);
    else if (f.kind === 'shunt') s = 0.48 * (f.mur === 'vsd' ? m.eject || 0 : 0.65 + 0.35 * (m.eject || 0));
    return s * hr * (1 - (m.stall || 0));
  }

  /* open = smoothed valve openings { mv, tv, ao, pv } plus flow gates { aoGate, pvGate }. */
  function setField(m) {
    var lv = m.lv || 0, rv = m.rv || 0, a = m.a || 0, cpr = m.cpr || 0;
    var v = 0.6 * lv + 0.4 * rv;
    /* Volume, not just activation: diastole distends with preload, systole stops at the end-systolic volume. */
    var vol = m.vol == null ? 1 : m.vol;
    var empty = m.empty == null ? v : m.empty;
    var ef = (m.edv && m.esv != null) ? (m.edv - m.esv) / m.edv : 0.58;
    var squeeze = Math.max(empty * (0.34 + 0.98 * ef), v * 0.16);
    /* Live volume sets cavity size in every phase: diastole fills to EDV, systole stops at ESV. */
    var distend = vol - 1;
    var after = m.afterload == null ? 0.5 : m.afterload;
    W.t = (m.simMs || 0) * 0.001;
    W.lvx = 0.32 * lv * squeeze - 0.62 * distend + 0.1 * cpr; W.lvy = 0.11 * lv * squeeze - 0.18 * distend + 0.05 * cpr;
    W.rvx = 0.26 * rv * squeeze - 0.54 * distend + 0.12 * cpr; W.rvy = 0.11 * rv * squeeze - 0.15 * distend + 0.05 * cpr;
    /* Atria empty with the P wave and refill as the descending base stretches them. */
    W.la = 0.28 * a - 0.07 * lv; W.ra = 0.28 * a - 0.07 * rv;
    /* Isovolumetric contraction shortens the long axis while the cavity is still full.
       Higher afterload keeps that strain going until aortic pressure is reached. */
    var iso = (m.phase === 'ivc') ? v * (0.035 + 0.07 * after) : 0;
    W.d = 0.13 * v + 0.03 * cpr + iso;
    W.qa = m.quiverA || 0; W.qv = m.quiverV || 0;
  }

  function update(m, open, dt) {
    if (!S) return;
    setField(m);
    if (S.cond) S.cond(m, dt);
    for (var i = 0; i < S.warped.length; i++) applyWarp(S.warped[i]);
    S.slab.geometry.computeVertexNormals();
    poseValves({ mv: open.mv, tv: open.tv, ao: open.ao, pv: open.pv, eject: m.eject || 0 });
    if (typeof HeartFlow === 'object' && HeartFlow.update) {
      HeartFlow.update(m, open, dt);
      return;
    }
    var jitter = (m.vfib ? 0.03 : 0) + (m.mur === 'hocm' ? 0.02 * (m.eject || 0) : 0) + (m.pea ? 0.008 : 0);
    S.flows.forEach(function (f) {
      var on = !f.mur || f.mur === m.mur || (m.struct === 'hcm' && f.mur === 'mr');
      f.mesh.visible = on;
      if (on) f.advance(speedOf(f, m, open), dt, jitter, W.t, (m.stall || 0) > 0.5);
    });
  }

  function build(root, H) {
    var g = new THREE.Group();
    root.add(g);
    var warped = [];

    var outline = chaikin(OUT_L.concat(LEFT, [MID[0]], RIGHT, OUT_R), 2);
    if (HeartSection.trabeculate) outline = HeartSection.trabeculate(outline);
    var wall = shapeOf(outline);
    var slabGeo = new THREE.ExtrudeGeometry([wall, shapeOf(chaikin(CRISTA, 2))], { depth: DEPTH, bevelEnabled: false });
    slabGeo.translate(0, 0, -DEPTH);
    slabGeo.computeVertexNormals();
    paintSlab(slabGeo);
    /* Map the cut face by its own coordinates so the muscle grain stays put as the wall moves. */
    var sp = slabGeo.attributes.position, su = [];
    for (var si = 0; si < sp.count; si++) su.push((sp.getX(si) + 1.2) / 2.5, (sp.getY(si) + 1.4) / 2.4);
    slabGeo.setAttribute('uv', new THREE.Float32BufferAttribute(su, 2));
    var slabMat = K.tissue(0xffffff, 0.38, 0.5);
    slabMat.vertexColors = true;
    slabMat.clearcoatRoughness = 0.14;
    slabMat.sheen = K.lin(0x6a2828);
    K.flesh(slabMat, 0.24);
    if (typeof HeartTex === 'object' && HeartTex.cutFace) {
      var cut = HeartTex.cutFace();
      slabMat.map = cut.tint;
      slabMat.bumpMap = cut.bump;
      slabMat.bumpScale = 0.01;
      slabMat.roughnessMap = cut.rough;
      slabMat.normalMap = cut.normal;
      slabMat.normalScale = new THREE.Vector2(0.55, 0.55);
    }
    var slab = keepRest(H.track(new THREE.Mesh(slabGeo, slabMat)));
    slab.castShadow = slab.receiveShadow = true;
    g.add(slab);
    warped.push(slab);

    /* Blood-filled depths of each bay: oxygenated on the left, deoxygenated on the right. */
    function plate(pts, hex) {
      var m = new THREE.Mesh(new THREE.ShapeGeometry(shapeOf(chaikin(pts, 1))), new THREE.MeshPhysicalMaterial({ color: K.lin(hex), roughness: 0.28, metalness: 0, clearcoat: 0.45, clearcoatRoughness: 0.2 }));
      m.position.z = -DEPTH + 0.006;
      m.receiveShadow = true;
      g.add(keepRest(m));
      warped.push(m);
      return m;
    }
    /* Posterior wall, so the heart is closed when it is turned round. */
    var behind = OUT_L.concat([[0.3, 0.76], [-0.24, 0.76], [-0.5, 0.92]], OUT_R);
    var cover = H.track(new THREE.Mesh(new THREE.ShapeGeometry(shapeOf(chaikin(behind, 2))), K.tissue(0x7a1c22, 0.55, 0.25)));
    cover.material.side = THREE.BackSide;
    cover.position.z = -DEPTH - 0.004;
    g.add(keepRest(cover));
    warped.push(cover);
    var plates = [plate(OUT_L.concat(MID.slice(0, -1)), 0x5c1018), plate(MID.slice().reverse().concat(OUT_R), 0x182858)];

    S = { group: g, slab: slab, warped: warped, leaflets: [], paps: [], chords: null, flows: [] };
    if (HeartSection.lining) HeartSection.lining(g, S, { depth: DEPTH, plates: plates, keep: keepRest });
    buildValves(g, H);
    buildVessels(g, H);
    buildFlows(g, H);
    if (HeartSection.conduction) S.cond = HeartSection.conduction(g, S);
    return S;
  }

  return {
    build: build, update: update, setField: setField, warp: warp, P: P,
    get group() { return S && S.group; },
    /* [name, x, y, colour, short name for narrow panes] */
    labels: [
      ['RA', -0.63, 0.45, '#cfe0ff'], ['LA', 0.65, 0.42, '#ffd2d8'], ['RV', -0.45, -0.4, '#cfe0ff'], ['LV', 0.64, -0.5, '#ffd2d8'],
      ['Septum', 0.19, -0.5, '#ffe6ea', 'IVS'], ['Aorta', -0.18, 1.5, '#ffb0b0', 'Ao'], ['Pulmonary trunk', 0.52, 1.2, '#b4d0ff', 'PA'],
      ['SVC', -0.66, 1.6, '#b4d0ff'], ['IVC', -0.97, -1.1, '#b4d0ff'],
      ['Mitral', 0.98, 0.13, '#ffe6b0', 'MV'], ['Tricuspid', -1.02, 0.13, '#ffe6b0', 'TV']
    ]
  };
})();
