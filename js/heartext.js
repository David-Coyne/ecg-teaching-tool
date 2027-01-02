/* The intact heart seen from outside, in the same frame as the coronal section
   (x = patient's left, y = superior, z = anterior) so both views share one
   silhouette and one wall-motion field. */
var HeartExt = (function () {
  'use strict';
  var K = HeartKit, Y0 = -1.32, Y1 = 0.87, N = 240, E = null;
  /* Left and right heart borders taken from the outline of the section. */
  var XMAX = [[-1.32, 0.72], [-0.9, 1.0], [-0.4, 1.1], [0, 1.06], [0.14, 0.98], [0.42, 0.96], [0.7, 0.84], [0.87, 0.5]];
  var XMIN = [[-1.32, 0.72], [-1.22, 0.1], [-0.95, -0.44], [-0.55, -0.82], [-0.1, -0.96], [0.14, -0.94], [0.4, -0.98], [0.56, -0.96], [0.7, -0.9], [0.87, -0.6]];
  var CX = [], HW = [], Q = { x: 0, y: 0, z: 0, fat: 0, rel: 0 };

  function tab(T, y) {
    for (var i = 1; i < T.length; i++) {
      if (y <= T[i][0] || i === T.length - 1) {
        var a = T[i - 1], b = T[i];
        return K.lerp(a[1], b[1], K.clamp((y - a[0]) / (b[0] - a[0]), 0, 1));
      }
    }
  }
  (function () {
    var i, p, y, lo, hi;
    for (i = 0; i < N; i++) {
      y = K.lerp(Y0, Y1, i / (N - 1));
      lo = tab(XMIN, y); hi = tab(XMAX, y);
      CX.push((lo + hi) / 2);
      /* Blunt apex below, domed roof of the atria above. */
      HW.push((hi - lo) / 2 * Math.sqrt(Math.max(0, 1 - Math.pow(K.clamp((y - 0.3) / 0.575, 0, 1), 2.6))));
    }
    for (p = 0; p < 6; p++) {
      for (i = 1; i < N - 1; i++) { CX[i] = (CX[i - 1] + 2 * CX[i] + CX[i + 1]) / 4; HW[i] = (HW[i - 1] + 2 * HW[i] + HW[i + 1]) / 4; }
    }
  })();
  function lut(L, y) {
    var f = K.clamp((y - Y0) / (Y1 - Y0), 0, 1) * (N - 1), i = Math.min(N - 2, Math.floor(f));
    return K.lerp(L[i], L[i + 1], f - i);
  }

  /* Atrioventricular groove (tilted, lower on the right) and the two interventricular grooves. */
  function grooveY(x) { return 0.13 + 0.2 * x + 0.02 * Math.sin(6.5 * x + 1.2); }
  function ladX(y) { return 0.24 + (0.2 - y) * 0.27; }
  function pdaX(y) { return 0.0 + (0.1 - y) * 0.36; }

  /* Epicardial surface at height y and angle phi (0 = left border, PI/2 = anterior, PI = right border). */
  function surf(y, phi) {
    var cx = lut(CX, y), hw = Math.max(0.004, lut(HW, y)), c = Math.cos(phi), s = Math.sin(phi);
    var ex = c, x = cx + hw * ex, rel = y - grooveY(x);
    var u = (y + 0.2) / (y > -0.2 ? 1.07 : 1.12);
    var prof = y > -0.2 ? Math.sqrt(Math.max(0, 1 - Math.pow(u, 2.2))) : Math.pow(Math.max(0, 1 - Math.pow(-u, 2.6)), 0.45);
    var above = K.sm(-0.02, 0.5, rel), depth, iv;
    if (s >= 0) {
      /* The atria lie behind; only the conus of the right ventricle carries on up to the pulmonary root. */
      var conus = Math.exp(-Math.pow((x + 0.04) / 0.3, 2)) * (1 - K.sm(0.5, 0.8, y));
      depth = K.lerp(0.54 + 0.05 * Math.exp(-Math.pow((x + 0.3) / 0.5, 2)), 0.38, above * (1 - conus)) + 0.07 * conus * above;
      iv = Math.exp(-Math.pow((x - ladX(y) - 0.02) / 0.045, 2)) * (1 - K.sm(0.0, 0.12, rel));
    } else {
      depth = K.lerp(0.54, 0.58, above);
      iv = Math.exp(-Math.pow((x - pdaX(y)) / 0.045, 2)) * (1 - K.sm(-0.05, 0.05, rel));
    }
    var av = Math.exp(-Math.pow(rel / (0.07 + 0.018 * Math.sin(x * 11 + s * 3)), 2));
    var dent = 1 - 0.055 * av - 0.04 * iv;
    Q.x = cx + hw * ex * dent; Q.y = y; Q.z = depth * prof * s * dent;
    Q.rel = rel;
    Q.fat = Math.max(av, 0.85 * iv, s > 0 ? 0.22 * K.sm(0.4, 0.6, y) * Math.exp(-Math.pow((x + 0.05) / 0.32, 2)) : 0);
    /* Fat fills the sulci and stands slightly proud, so the grooves read as pads rather than paint. */
    var mound = 0.028 * K.sm(0.12, 0.9, Q.fat);
    var rx = Q.x - cx, rn = Math.sqrt(rx * rx + Q.z * Q.z) || 1;
    Q.x += rx / rn * mound;
    Q.z += Q.z / rn * mound;
    return Q;
  }
  /* Angle on the anterior (or posterior) surface that lies at a given x. */
  function phiAt(x, y, back) {
    var e = K.clamp((x - lut(CX, y)) / Math.max(0.004, lut(HW, y)), -1, 1);
    var phi = Math.acos(e);
    return back ? -phi : phi;
  }

  function buildBody(g, H) {
    var rows = 96, cols = 120, pos = [], uv = [], idx = [], i, j;
    for (j = 0; j < rows; j++) {
      var y = K.lerp(Y0, Y1, 0.5 - 0.5 * Math.cos(Math.PI * j / (rows - 1)));
      /* The last column repeats the first so the texture can wrap. */
      for (i = 0; i <= cols; i++) {
        surf(y, i / cols * Math.PI * 2);
        pos.push(Q.x, Q.y, Q.z);
        uv.push(i / cols, (y - Y0) / (Y1 - Y0));
      }
    }
    for (j = 0; j < rows - 1; j++) {
      for (i = 0; i < cols; i++) {
        var a = j * (cols + 1) + i, b = a + 1, d = a + cols + 1, e = d + 1;
        idx.push(a, d, b, b, d, e);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    /* Wet epicardium: a glossy serous coat over muscle and fat, both painted in js/heartskin.js. */
    /* Roughness lives in the map; the material scale stays at 1 so wet muscle is not lacquered. */
    var mat = K.tissue(0xffffff, 1, 0.5);
    mat.clearcoatRoughness = 0.2;
    mat.sheen = K.lin(0x4a1c1c);
    mat.envMapIntensity = 0.95;
    K.flesh(mat, 0.18);
    if (typeof HeartTex === 'object' && HeartTex.epicardium) {
      var tex = HeartTex.epicardium(function (u, v) { return surf(K.lerp(Y0, Y1, v), u * Math.PI * 2); });
      mat.map = tex.tint;
      mat.bumpMap = tex.bump;
      mat.bumpScale = 0.006;
      mat.roughnessMap = tex.rough;
      mat.normalMap = tex.normal;
      mat.normalScale = new THREE.Vector2(0.72, 0.72);
    } else mat.color.copy(K.lin(0x6e2428));
    var mesh = H.track(new THREE.Mesh(geo, mat));
    mesh.userData.seam = [rows, cols];
    mesh.castShadow = mesh.receiveShadow = true;
    shade(mesh);
    g.add(mesh);
    return mesh;
  }

  /* Recompute normals and make them agree along the wrap seam. */
  function shade(mesh) {
    var geo = mesh.geometry, n = geo.attributes.normal, rows = mesh.userData.seam[0], cols = mesh.userData.seam[1];
    geo.computeVertexNormals();
    n = geo.attributes.normal;
    for (var j = 0; j < rows; j++) {
      var a = j * (cols + 1), b = a + cols;
      var x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.sqrt(x * x + y * y + z * z) || 1;
      n.setXYZ(a, x / l, y / l, z / l);
      n.setXYZ(b, x / l, y / l, z / l);
    }
  }

  function build(g, H) {
    E = { group: g, soft: [], body: buildBody(g, H), press: 0, last: performance.now() };
    E.soft.push(E.body);
    if (HeartExt.dress) HeartExt.dress(g, H, E);
    E.soft.forEach(function (m) {
      m.userData.rest = new Float32Array(m.geometry.attributes.position.array);
      if (!m.userData.pouch) return;
      var p = m.geometry.attributes.position, sx = 0, sy = 0, sz = 0;
      for (var i = 0; i < p.count; i++) { sx += p.getX(i); sy += p.getY(i); sz += p.getZ(i); }
      m.userData.centre = [sx / p.count, sy / p.count, sz / p.count];
    });
    return E;
  }

  /* Same wall-motion field as the section, plus antero-posterior shortening and systolic twist. */
  function deform(mesh, zV, zA, tw, qv, qa, t) {
    var rest = mesh.userData.rest, pos = mesh.geometry.attributes.position, P = HeartSection.P;
    var axis = mesh.userData.axis, hold = mesh.userData.hold, swell = axis ? mesh.userData.pulse * E.press : 0;
    var pouch = mesh.userData.pouch ? 1 - 0.16 * E.atrial : 1;
    for (var i = 0; i < pos.count; i++) {
      var x = rest[i * 3], y = rest[i * 3 + 1], z = rest[i * 3 + 2];
      if (axis) {
        /* Arteries distend with each ejection; beyond the pericardium they are held by the mediastinum. */
        var h = hold ? hold[i] : 1, k = swell * (0.4 + 0.6 * h);
        var px = x + (x - axis[i * 3]) * k, py = y + (y - axis[i * 3 + 1]) * k, pz = z + (z - axis[i * 3 + 2]) * k;
        if (h < 1) {
          HeartSection.warp(x, y);
          pos.setXYZ(i, px + (P.x - x) * h, py + (P.y - y) * h, pz);
          continue;
        }
        x = px; y = py; z = pz;
      }
      HeartSection.warp(x, y);
      var wv = K.sm(0.3, -0.15, y), wa = K.sm(0.12, 0.4, y) * (1 - K.sm(0.78, 1.0, y));
      var apical = K.sm(0.1, -1.25, y);
      z *= 1 - zV * wv * (0.55 + 0.45 * apical) - zA * wa;
      if (qv) z += 0.02 * qv * wv * Math.sin(t * 41 + x * 9 + y * 6);
      if (qa) z += 0.016 * qa * wa * Math.sin(t * 49 + x * 12 + y * 8);
      var ax = 0.3 + (0.2 - y) * 0.276, ang = tw * apical, cs = Math.cos(ang), sn = Math.sin(ang), dx = P.x - ax;
      var ox = ax + dx * cs - z * sn, oy = P.y, oz = dx * sn + z * cs;
      /* The auricles shorten toward their own centre during atrial systole. */
      if (pouch !== 1) {
        var c = mesh.userData.centre;
        ox = c[0] + (ox - c[0]) * pouch; oy = c[1] + (oy - c[1]) * pouch; oz = c[2] + (oz - c[2]) * pouch;
      }
      pos.setXYZ(i, ox, oy, oz);
    }
    pos.needsUpdate = true;
  }

  function update(m) {
    if (!E) return;
    HeartSection.setField(m);
    var lv = m.lv || 0, rv = m.rv || 0, v = 0.6 * lv + 0.4 * rv, t = (m.simMs || 0) * 0.001;
    var empty = m.empty == null ? v : m.empty;
    var vol = m.vol == null ? 1 : m.vol;
    var ef = (m.edv && m.esv != null) ? (m.edv - m.esv) / m.edv : 0.58;
    var zV = 0.2 * Math.max(empty * (0.34 + 0.98 * ef), v * 0.2) + 0.12 * (m.cpr || 0) - 0.28 * (vol - 1);
    if (m.phase === 'ivc') zV += 0.03 * v * (0.4 + (m.afterload == null ? 0.5 : m.afterload));
    var zA = 0.17 * (m.a || 0) - 0.045 * empty, tw = (0.34 * lv - 0.07 * rv) * (0.55 + 0.45 * empty);
    E.atrial = m.a || 0;
    /* Arterial pressure: rises with ejection, then runs off through diastole. Pulse size follows stroke volume. */
    var now = performance.now(), dt = K.clamp(now - E.last, 0, 50);
    E.last = now;
    var svN = (m.sv == null ? 70 : m.sv) / 70;
    var ppN = ((m.sys == null ? 120 : m.sys) - (m.dia == null ? 80 : m.dia)) / 40;
    var pulse = (m.eject || 0) * (1 - (m.stall || 0)) * (0.35 + 0.65 * svN) * (0.72 + 0.28 * ppN);
    E.press = Math.max(pulse, E.press * Math.exp(-dt / 240));
    for (var i = 0; i < E.soft.length; i++) deform(E.soft[i], zV, zA, tw, m.quiverV || 0, m.quiverA || 0, t);
    shade(E.body);
  }

  return { build: build, update: update, surf: surf, phiAt: phiAt, grooveY: grooveY, ladX: ladX, pdaX: pdaX, lut: function (y) { return [lut(CX, y), lut(HW, y)]; } };
})();
