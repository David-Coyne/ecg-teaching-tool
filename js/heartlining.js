/* Internal detail for the coronal section: trabeculae carneae, the fossa ovalis,
   crista terminalis and pectinates, vessel ostia, and the coronary vessels cut
   across in the AV groove at the rim of the cut face. */
(function () {
  'use strict';
  var K = HeartKit;
  var PI = Math.PI;

  HeartSection.detail = function (g, S, X) {
    var H = X.H, MAT = X.MAT;
    var trabMat = K.tissue(0xb57a72, 0.48, 0.55, 0.26);
    var paleMat = K.tissue(0xc79b90, 0.42, 0.62, 0.30);
    var fatMat = K.tissue(0xc9a86a, 0.82, 0.12, 0.08);
    var artMat = K.tissue(0x8f272d, 0.46, 0.42, 0.16);
    var veinMat = K.tissue(0x3d4d7d, 0.46, 0.42, 0.14);


    /* Detail is dozens of small ridges and rims sharing five materials.
       Queue the geometry and merge by material: one draw call each instead
       of one per ridge, with identical shading. */
    var buckets = new Map();
    function queue(geo, mat) {
      if (!buckets.has(mat)) buckets.set(mat, []);
      buckets.get(mat).push(geo);
    }
    function mergeGeos(geos) {
      var pos = [], nor = [], uv = [], tt = [], idx = [], base = 0;
      geos.forEach(function (geo) {
        var pa = geo.attributes.position, na = geo.attributes.normal;
        var ua = geo.attributes.uv, ta = geo.attributes.tt;
        for (var i = 0; i < pa.count; i++) {
          pos.push(pa.getX(i), pa.getY(i), pa.getZ(i));
          if (na) nor.push(na.getX(i), na.getY(i), na.getZ(i)); else nor.push(0, 0, 1);
          if (ua) uv.push(ua.getX(i), ua.getY(i)); else uv.push(0, 0);
          tt.push(ta ? ta.getX(i) : X.axisT(pa.getX(i), pa.getY(i), pa.getZ(i)));
        }
        var ia = geo.index ? geo.index.array : null;
        if (ia) for (var j = 0; j < ia.length; j++) idx.push(base + ia[j]);
        else for (var j2 = 0; j2 < pa.count; j2++) idx.push(base + j2);
        base += pa.count;
      });
      var g2 = new THREE.BufferGeometry();
      g2.setIndex(idx);
      g2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g2.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g2.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g2.setAttribute('tt', new THREE.Float32BufferAttribute(tt, 1));
      return g2;
    }
    function flushDetail() {
      buckets.forEach(function (geos, mat) {
        var mesh = X.addMesh(g, H, mergeGeos(geos), mat, { normals: true });
        /* Interior detail does not need to cast into the shadow map. */
        mesh.castShadow = false;
      });
      buckets.clear();
    }

    function inward(L, s, th, amt) {
      var p = X.loftPoint(L, s, th);
      var rings = L.rings, bi = 0, bd = Infinity;
      for (var i = 0; i < rings.length; i++) {
        var d = Math.abs(rings[i].s - s);
        if (d < bd) { bd = d; bi = i; }
      }
      var C = rings[bi].C;
      var dx = C.x - p.x, dy = C.y - p.y, dz = C.z - p.z;
      var l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      return [p.x + dx / l * amt, p.y + dy / l * amt, p.z + dz / l * amt];
    }
    function ridge(L, th, s0, s1, r, mat) {
      var pts = [];
      for (var i = 0; i <= 5; i++) pts.push(inward(L, K.lerp(s0, s1, i / 5), th, r * 0.4));
      var geo = X.tubeGeo(pts, 12, 8, function (s) { return r * (1 - 0.35 * s); });
      queue(X.clipGeo(geo, X.clipF, 0.004), mat || trabMat);
    }

    /* Trabeculae: fine in the LV, coarse in the RV. */
    var rand = HeartTex.rng(98765), k;
    for (k = 0; k < 24; k++) {
      var th = k / 24 * 2 * PI + (rand() - 0.5) * 0.12;
      ridge(S.cav.lv, th, 0.72, 0.12, 0.011 * (Math.cos(th) < 0 ? 0.65 : 1));
    }
    for (k = 0; k < 30; k++) {
      th = k / 30 * 2 * PI + (rand() - 0.5) * 0.14;
      ridge(S.cav.rv, th, 0.05, 0.50, 0.018);
    }
    for (k = 0; k < 8; k++) {
      th = PI + (k - 3.5) * 0.16;
      ridge(S.cav.rv, th, 0.62, 0.92, 0.014);
    }

    /* Fossa ovalis on the RA side of the interatrial septum, with its limbus. */
    var fo = inward(S.cav.ra, 0.55, 0.15, 0.004);
    var foC = new THREE.Vector3(fo[0], fo[1], fo[2]);
    var raC = new THREE.Vector3(-0.47, 0.52, -0.02);
    var foN = raC.clone().sub(foC).normalize();
    var foM = new THREE.Matrix4().lookAt(new THREE.Vector3(), foN.clone().negate(), new THREE.Vector3(0, 1, 0));
    var disc = new THREE.CircleGeometry(0.085, 24);
    disc.scale(1, 1.3, 1);
    disc.applyMatrix4(foM);
    disc.translate(foC.x, foC.y, foC.z);
    queue(X.clipGeo(disc, X.clipF, 0.004), paleMat);
    var limbus = new THREE.TorusGeometry(0.088, 0.011, 8, 28, 4.2);
    limbus.scale(1, 1.3, 1);
    limbus.applyMatrix4(new THREE.Matrix4().makeRotationZ(2.2));
    limbus.applyMatrix4(foM);
    limbus.translate(foC.x + foN.x * 0.004, foC.y + foN.y * 0.004, foC.z + foN.z * 0.004);
    queue(X.clipGeo(limbus, X.clipF, 0.004), trabMat);

    /* Crista terminalis down the lateral RA wall, pectinates fanning from it. */
    var cristaPts = [];
    for (k = 0; k <= 5; k++) cristaPts.push(inward(S.cav.ra, K.lerp(0.95, 0.10, k / 5), 2.9, 0.006));
    queue(X.clipGeo(X.tubeGeo(cristaPts, 16, 8, function () { return 0.015; }), X.clipF, 0.004), trabMat);
    for (k = 0; k < 7; k++) {
      ridge(S.cav.ra, 2.45 + k * 0.18, 0.55, 0.15, 0.007);
    }

    /* Ostia rims where vessels enter the atria, and the coronary sinus opening. */
    function rim(pos, dir, r, tube, mat) {
      var geo = new THREE.TorusGeometry(r, tube, 8, 24);
      var m4 = new THREE.Matrix4().lookAt(new THREE.Vector3(), new THREE.Vector3(dir[0], dir[1], dir[2]).normalize(), new THREE.Vector3(0, 1, 0));
      geo.applyMatrix4(m4);
      geo.translate(pos[0], pos[1], pos[2]);
      queue(X.clipGeo(geo, X.clipF, 0.004), mat || trabMat);
    }
    rim([0.49, 0.64, -0.34], [-0.7, -0.1, 0.4], 0.078, 0.008);
    rim([0.50, 0.48, -0.32], [-0.7, 0.1, 0.35], 0.078, 0.008);
    rim([-0.10, 0.62, -0.37], [0.7, -0.05, 0.4], 0.078, 0.008);
    rim([-0.08, 0.40, -0.37], [0.7, 0.15, 0.35], 0.078, 0.008);
    rim([-0.61, 0.83, -0.05], [0.1, -1, 0.05], 0.148, 0.010);
    rim([-0.67, 0.20, -0.27], [0.15, 1, 0.3], 0.152, 0.010);
    var csD = new THREE.CircleGeometry(0.035, 16);
    var csM = new THREE.Matrix4().lookAt(new THREE.Vector3(), new THREE.Vector3(0.29, -0.23, -0.03).normalize(), new THREE.Vector3(0, 1, 0));
    csD.applyMatrix4(csM);
    csD.translate(-0.16, 0.27, 0.03);
    queue(X.clipGeo(csD, X.clipF, 0.004), MAT.dark);
    rim([-0.16, 0.27, 0.03], [-0.29, 0.23, 0.03], 0.037, 0.008);

    /* Coronary vessels cut across in the AV groove at the rim of the cut face. */
    var PL = X.PL;
    var planeM = new THREE.Matrix4().makeBasis(PL.e1, PL.e2, PL.n);
    function grooveStub(theta) {
      var q = HeartExt.surfUV(HeartExt.tGroove(theta), theta);
      var p = new THREE.Vector3(q.x, q.y, q.z);
      var f = PL.n.x * (p.x - PL.p0.x) + PL.n.y * (p.y - PL.p0.y) + PL.n.z * (p.z - PL.p0.z);
      var c = p.addScaledVector(PL.n, -f + 0.004);
      var a = c.clone().addScaledVector(PL.e1, -0.03).addScaledVector(PL.e2, 0.015).addScaledVector(PL.n, 0.003);
      var vn = c.clone().addScaledVector(PL.e1, 0.035).addScaledVector(PL.e2, -0.02).addScaledVector(PL.n, 0.003);
      var fat = new THREE.CircleGeometry(0.09, 20);
      fat.applyMatrix4(planeM);
      fat.translate(c.x, c.y, c.z);
      queue(fat, fatMat);
      var art = new THREE.TorusGeometry(0.024, 0.008, 8, 20);
      art.applyMatrix4(planeM);
      art.translate(a.x, a.y, a.z);
      queue(art, artMat);
      var artD = new THREE.CircleGeometry(0.018, 16);
      artD.applyMatrix4(planeM);
      artD.translate(a.x, a.y, a.z);
      queue(artD, MAT.dark);
      var vein = new THREE.CircleGeometry(0.030, 18);
      vein.applyMatrix4(planeM);
      vein.translate(vn.x, vn.y, vn.z);
      queue(vein, veinMat);
    }
    grooveStub(0);
    grooveStub(PI);
    flushDetail();
  };
})();
