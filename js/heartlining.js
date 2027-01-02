/* Detail on the inner surfaces of the coronal section: trabeculae carneae in the ventricles,
   the openings in the atrial walls, and the coronary vessels cut across in the AV groove. */
(function () {
  'use strict';
  var K = HeartKit;
  /* Trabeculated parts of each ventricle. The outflow tracts and the upper septum stay smooth. */
  var ZONES = [
    { poly: [[0.82, 0.0], [0.86, -0.3], [0.8, -0.75], [0.66, -1.1], [0.48, -0.95], [0.28, -0.55], [0.22, -0.3], [0.48, -0.12]],
      apex: [0.64, -1.05], base: [0.58, -0.08], width: 0.58, count: 300, coarse: false, amp: 0.016, wave: 0.07 },
    { poly: [[-0.9, 0.04], [-0.91, -0.1], [-0.78, -0.48], [-0.44, -0.83], [-0.05, -1.04], [0.31, -0.93], [0.1, -0.55], [-0.01, -0.3], [-0.3, -0.06], [-0.62, 0.04]],
      apex: [0.1, -0.95], base: [-0.56, -0.02], width: 0.95, count: 460, coarse: true, amp: 0.024, wave: 0.09 }
  ];
  var BOX = [-1.15, -1.4, 1.2, 0.95];

  function nearEdge(p, poly, tol) {
    /* The last edge of each zone crosses the cavity at the base, so it is not a wall. */
    for (var i = 0; i < poly.length - 1; i++) {
      var a = poly[i], b = poly[i + 1], dx = b[0] - a[0], dy = b[1] - a[1];
      var t = K.clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy), 0, 1);
      var ex = p[0] - a[0] - dx * t, ey = p[1] - a[1] - dy * t;
      if (ex * ex + ey * ey < tol * tol) return true;
    }
    return false;
  }

  /* Raise muscular ridges along the ventricular walls of the (counter-clockwise) outline. */
  HeartSection.trabeculate = function (pts) {
    var out = [], s = 0;
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i], b = pts[(i + 1) % pts.length], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], zone = null;
      for (var z = 0; z < ZONES.length; z++) if (nearEdge(mid, ZONES[z].poly, 0.035)) zone = ZONES[z];
      var dx = b[0] - a[0], dy = b[1] - a[1], len = Math.sqrt(dx * dx + dy * dy);
      if (!zone || len < 1e-6) { out.push(a); s = 0; continue; }
      var n = Math.max(1, Math.round(len / 0.014));
      for (var k = 0; k < n; k++) {
        var t = k / n, h = Math.pow(Math.max(0, Math.sin(Math.PI * 2 * (s + len * t) / zone.wave)), 1.4);
        h *= zone.amp * (0.7 + 0.3 * Math.sin((s + len * t) * 23));
        /* The cavity lies to the right of the direction of travel. */
        out.push([a[0] + dx * t + dy / len * h, a[1] + dy * t - dx / len * h]);
      }
      s += len;
    }
    return out;
  };

  /* ctx = { depth, plates: [left, right], keep(mesh) } */
  HeartSection.lining = function (g, S, ctx) {
    var back = -ctx.depth + 0.012;
    function add(mesh) { g.add(ctx.keep(mesh)); S.warped.push(mesh); return mesh; }
    /* Openings are unlit, so they read as holes rather than as patches on the wall. */
    function disc(x, y, rx, ry, hex, lit) {
      var geo = new THREE.CircleGeometry(1, 28), col = K.lin(hex);
      geo.scale(rx, ry, 1); geo.translate(x, y, back);
      return add(new THREE.Mesh(geo, lit ? new THREE.MeshStandardMaterial({ color: col, roughness: 0.6 }) : new THREE.MeshBasicMaterial({ color: col })));
    }
    function rim(x, y, r, w, hex, from, sweep) {
      var geo = new THREE.RingGeometry(r, r + w, 28, 1, from || 0, sweep || Math.PI * 2);
      geo.translate(x, y, back + 0.003);
      return add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: K.lin(hex), roughness: 0.45 })));
    }
    /* A vessel or fat pad cut across by the section: a short rod through the depth of the slab. */
    function rod(x, y, r, hex, proud) {
      /* Short stubs: only the cut ends show, so nothing pokes out of the wall behind the section. */
      var len = 0.05 + (proud || 0);
      var geo = new THREE.CylinderGeometry(r, r, len, 18);
      geo.rotateX(Math.PI / 2); geo.translate(x, y, (proud || 0) - len / 2);
      return add(new THREE.Mesh(geo, K.tissue(hex, 0.5, 0.3)));
    }

    if (typeof HeartTex === 'object') {
      var tex = HeartTex.trabeculae(BOX, ZONES), w = BOX[2] - BOX[0], h = BOX[3] - BOX[1];
      tex.repeat.set(1 / w, 1 / h);
      tex.offset.set(-BOX[0] / w, -BOX[1] / h);
      ctx.plates.forEach(function (p) {
        p.material.bumpMap = tex;
        p.material.bumpScale = 0.042;
        p.material.roughness = 0.34;
        p.material.clearcoat = 0.4;
        p.material.clearcoatRoughness = 0.22;
      });
    }

    /* Right atrium: IVC opening with its Eustachian valve, coronary sinus opening, fossa ovalis and its limbus. */
    disc(-0.74, 0.3, 0.075, 0.075, 0x060b22);
    rim(-0.74, 0.3, 0.075, 0.02, 0x3f58a6, Math.PI * 0.95, Math.PI * 0.95);
    disc(-0.52, 0.2, 0.034, 0.034, 0x060b22);
    rim(-0.52, 0.2, 0.034, 0.012, 0x3f58a6, Math.PI * 1.1, Math.PI * 0.8);
    disc(-0.52, 0.43, 0.07, 0.07, 0x2a4190, true);
    rim(-0.52, 0.43, 0.07, 0.02, 0x3f58a6, Math.PI * 0.1, Math.PI * 1.3);
    /* Left atrium: openings of the two right pulmonary veins (the left pair enter through the cut wall). */
    disc(0.57, 0.5, 0.042, 0.042, 0x24040a);
    disc(0.57, 0.33, 0.042, 0.042, 0x24040a);

    /* Atrioventricular groove: fat, with the circumflex artery and great cardiac vein on the left,
       the right coronary artery and small cardiac vein on the right. */
    rod(0.96, 0.1, 0.058, 0xd8b877);
    rod(0.96, 0.085, 0.022, 0xb02a2e, 0.008);
    rod(0.978, 0.135, 0.026, 0x2f4288, 0.008);
    rod(-0.935, 0.115, 0.042, 0xd8b877);
    rod(-0.935, 0.1, 0.02, 0xb02a2e, 0.008);
    rod(-0.948, 0.145, 0.015, 0x2f4288, 0.008);
  };
})();
