/* Anatomical beating heart for the ECG teaching tool.
   Local frame (before the view orbit on hGrp):
     +Y superior, -Y apex, +X patient's left, -Z posterior, +Z anterior.
   External: closed epicardium. Coronal: anterior wall removed, four chambers
   en face. Sagittal: left long-axis section, valves seen in profile. */
var Heart3D = (function () {
  'use strict';
  var TAU = Math.PI * 2;
  var model = null;
  var viewCam = null;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function v3(p) { return new THREE.Vector3(p[0], p[1], p[2]); }

  function tissue(hex, rough, coat) {
    return new THREE.MeshPhysicalMaterial({
      color: hex,
      roughness: rough == null ? 0.48 : rough,
      metalness: 0.04,
      clearcoat: coat == null ? 0.22 : coat,
      clearcoatRoughness: 0.45,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0
    });
  }

  function track(mesh, bucket) {
    if (!mesh) return mesh;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    if (bucket) bucket.push(mesh);
    return mesh;
  }

  function tube(pts, radius, segs, mat, radial) {
    var curve = new THREE.CatmullRomCurve3(pts.map(v3));
    var geo = new THREE.TubeGeometry(curve, segs || 28, radius, radial || 10, false);
    return new THREE.Mesh(geo, mat);
  }

  function clipMaxZ(geo, zMax) {
    var src = geo.index ? geo.toNonIndexed() : geo;
    var p = src.attributes.position.array;
    var out = [];
    function vert(i) { return [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]; }
    function push(v) { out.push(v[0], v[1], v[2]); }
    function cut(a, b) {
      var dz = b[2] - a[2];
      var t = dz === 0 ? 0 : (zMax - a[2]) / dz;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, zMax];
    }
    var tris = p.length / 9;
    for (var t = 0; t < tris; t++) {
      var vs = [vert(t * 3), vert(t * 3 + 1), vert(t * 3 + 2)];
      var inside = [];
      for (var k = 0; k < 3; k++) if (vs[k][2] <= zMax + 1e-5) inside.push(k);
      if (inside.length === 3) {
        push(vs[0]); push(vs[1]); push(vs[2]);
      } else if (inside.length === 1) {
        var i0 = inside[0];
        var a = vs[i0];
        var b = cut(a, vs[(i0 + 1) % 3]);
        var c = cut(a, vs[(i0 + 2) % 3]);
        push(a); push(b); push(c);
      } else if (inside.length === 2) {
        var o = 0;
        while (inside.indexOf(o) !== -1) o++;
        var iA = (o + 1) % 3, iB = (o + 2) % 3;
        var A = vs[iA], B = vs[iB], O = vs[o];
        var xA = cut(A, O), xB = cut(B, O);
        push(A); push(B); push(xB);
        push(A); push(xB); push(xA);
      }
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(out), 3));
    g.computeVertexNormals();
    return g;
  }

  function ellipseAnnulus(rx0, ry0, rx1, ry1, z) {
    var n = 48, pos = [], idx = [], k;
    for (k = 0; k <= n; k++) {
      var a = (k / n) * TAU, c = Math.cos(a), s = Math.sin(a);
      pos.push(c * rx0, s * ry0, z, c * rx1, s * ry1, z);
    }
    for (k = 0; k < n; k++) {
      var o = k * 2;
      idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(idx);
    var normals = new Float32Array((n + 1) * 2 * 3);
    for (k = 0; k < normals.length; k += 3) { normals[k] = 0; normals[k + 1] = 0; normals[k + 2] = 1; }
    g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    return g;
  }

  function sectionRadii(rx, ry, rz, z) {
    var s2 = 1 - (z / rz) * (z / rz);
    if (s2 <= 0.02) return null;
    var s = Math.sqrt(s2);
    return { x: rx * s, y: ry * s };
  }

  /* Ventricular epicardium. Vertex colours darken the sulci and warm the fat. */
  function buildEpicardium() {
    var pts = [
      [0.015, -1.34], [0.14, -1.16], [0.36, -0.9], [0.62, -0.55],
      [0.9, -0.18], [1.02, 0.08], [0.96, 0.26], [0.72, 0.4],
      [0.86, 0.58], [0.5, 0.78]
    ].map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    var geo = new THREE.LatheGeometry(pts, 80);
    var pos = geo.attributes.position;
    var col = new Float32Array(pos.count * 3);
    var base = new THREE.Color(0x6b1522);
    var deep = new THREE.Color(0x2c080e);
    var hi = new THREE.Color(0x8c2432);
    var fatC = new THREE.Color(0x8a6238);
    var tmp = new THREE.Color();
    var v = new THREE.Vector3();
    for (var i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      var y = v.y;
      var len = Math.sqrt(v.x * v.x + v.z * v.z) || 1;
      var ux = v.x / len, uz = v.z / len;
      var t = clamp((y + 1.34) / 2.12, 0, 1);
      var apex = Math.pow(clamp(1 - t * 2.05, 0, 1), 1.05);
      var anterior = Math.max(0, uz);
      var right = Math.max(0, -ux);
      var belt = Math.sin(Math.min(1, t) * Math.PI);
      var rv = anterior * (0.12 + right * 0.95) * Math.pow(belt, 0.85);
      var rad = len * (1 + 0.34 * rv) * (uz < 0 ? 0.8 : 1);
      var px = ux * rad + apex * 0.62 + Math.max(0, ux) * 0.06 * belt;
      var pz = uz * rad * (0.7 + 0.34 * anterior);
      var gx = px - (-0.06 + apex * 0.48);
      var gz = pz - (0.12 + 0.22 * (1 - apex));
      var g = Math.exp(-(gx * gx * 11 + gz * gz * 26)) * belt;
      px -= ux * g * 0.12;
      pz -= anterior * g * 0.1;
      var yy = y + apex * 0.02;
      pos.setXYZ(i, px, yy, pz);
      var waist = Math.exp(-Math.pow((yy - 0.34) / 0.16, 2));
      tmp.copy(base).lerp(hi, anterior * 0.55 * (1 - g));
      tmp.lerp(deep, g * 0.75 + (1 - anterior) * 0.28);
      tmp.lerp(fatC, waist * (1 - g) * 0.55);
      col[i * 3] = tmp.r;
      col[i * 3 + 1] = tmp.g;
      col[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    return geo;
  }

  function cuspGeo(radius) {
    var shape = new THREE.Shape();
    var w = radius * 0.7;
    var h = radius * 1.05;
    shape.moveTo(-w, 0);
    shape.quadraticCurveTo(-w * 0.2, h * 0.72, 0, h);
    shape.quadraticCurveTo(w * 0.2, h * 0.72, w, 0);
    shape.lineTo(-w, 0);
    var geo = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.012, radius * 0.12), bevelEnabled: false, steps: 1 });
    geo.translate(0, 0, -radius * 0.06);
    return geo;
  }

  function makeValve(radius, n, mat, annulusMat) {
    var g = new THREE.Group();
    var ring = new THREE.Mesh(new THREE.TorusGeometry(radius, Math.max(0.012, radius * 0.13), 8, 28), annulusMat);
    g.add(ring);
    var leaves = [];
    var geo = cuspGeo(radius * (n === 2 ? 1.02 : 0.82));
    for (var i = 0; i < n; i++) {
      var a = (i / n) * TAU + (n === 2 ? 0.2 : 0.15);
      var piv = new THREE.Group();
      piv.position.set(Math.cos(a) * radius * 0.72, Math.sin(a) * radius * 0.72, 0);
      piv.rotation.z = Math.PI / 2 + a;
      var leaf = new THREE.Mesh(geo, mat);
      piv.add(leaf);
      g.add(piv);
      leaves.push(leaf);
    }
    g.userData.leaves = leaves;
    g.userData.open = 0.2;
    g.userData.closedX = 0.04;
    g.userData.openX = 1.08;
    return g;
  }

  function makeProfileValve(radius, mat, annulusMat, flow) {
    var g = new THREE.Group();
    var ring = new THREE.Mesh(new THREE.TorusGeometry(radius, Math.max(0.01, radius * 0.1), 6, 18), annulusMat);
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
    var geo = cuspGeo(radius * 0.92);
    var leaves = [];
    [-1, 1].forEach(function (dir) {
      var piv = new THREE.Group();
      piv.position.set(dir * radius * 0.2, 0, 0.01);
      var leaf = new THREE.Mesh(geo, mat);
      leaf.userData.closedZ = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      leaf.userData.openZ = flow > 0 ? 0 : (dir > 0 ? Math.PI : -Math.PI);
      piv.add(leaf);
      g.add(piv);
      leaves.push(leaf);
    });
    g.userData.leaves = leaves;
    g.userData.profile = true;
    g.userData.open = 0.2;
    return g;
  }

  function setValve(valve, amount) {
    var t = clamp(amount, 0, 1);
    valve.userData.open = t;
    var leaves = valve.userData.leaves;
    var i;
    if (valve.userData.profile) {
      for (i = 0; i < leaves.length; i++) {
        leaves[i].rotation.z = lerp(leaves[i].userData.closedZ, leaves[i].userData.openZ, t);
      }
      return;
    }
    var ang = lerp(valve.userData.closedX, valve.userData.openX, t);
    for (i = 0; i < leaves.length; i++) leaves[i].rotation.x = ang;
  }

  function Flow(parent, spec) {
    this.id = spec.id;
    this.kind = spec.kind;
    this.gain = spec.gain == null ? 1 : spec.gain;
    this.mur = spec.mur || null;
    this.curve = new THREE.CatmullRomCurve3(spec.pts.map(v3));
    this.n = spec.n;
    this.u = [];
    this.phase = spec.phase || 0;
    var geo = new THREE.SphereGeometry(1, 7, 6);
    var mat = new THREE.MeshBasicMaterial({ color: spec.color });
    this.mesh = new THREE.InstancedMesh(geo, mat, this.n);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    parent.add(this.mesh);
    this.dummy = new THREE.Object3D();
    this.tmp = new THREE.Vector3();
    this.tmp2 = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
    for (var i = 0; i < this.n; i++) this.u.push((i + 0.15) / this.n);
  }

  Flow.prototype.point = function (u, target) {
    return this.curve.getPoint(clamp(u, 0, 1), target);
  };

  function build(hGrp, hMeshes, hN) {
    var epiPaint = tissue(0xffffff, 0.58, 0.03);
    epiPaint.vertexColors = THREE.VertexColors;
    var epi = tissue(0x6a1222, 0.62, 0.02);
    var epiDeep = tissue(0x541018, 0.64, 0.01);
    var meat = tissue(0xc24a58, 0.5, 0.04);
    meat.polygonOffset = true;
    meat.polygonOffsetFactor = -1;
    meat.polygonOffsetUnits = -2;
    var endo = tissue(0x3d1822, 0.72, 0);
    endo.side = THREE.BackSide;
    var fatMat = tissue(0xa07a45, 0.72, 0);
    var valveMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4e6c4, roughness: 0.38, metalness: 0.02, clearcoat: 0.45,
      clearcoatRoughness: 0.28, side: THREE.DoubleSide, transparent: true, opacity: 0.94,
      emissive: new THREE.Color(0x000000), emissiveIntensity: 0
    });
    var annulusMat = tissue(0xf0d7a4, 0.4, 0.3);
    var aoMat = tissue(0xa82838, 0.46, 0.04);
    var paMat = tissue(0x6a3d5c, 0.5, 0.02);
    var veinMat = tissue(0x3e3558, 0.55, 0);
    var pvMat = tissue(0xa33a48, 0.48, 0.02);
    var corMat = tissue(0xd24a52, 0.4, 0.2);
    var nodeMat = new THREE.MeshStandardMaterial({
      color: 0xffcc66, emissive: new THREE.Color(0xffaa22), emissiveIntensity: 0.4, roughness: 0.4
    });
    var avNodeMat = new THREE.MeshStandardMaterial({
      color: 0x88bbff, emissive: new THREE.Color(0x2266ff), emissiveIntensity: 0.25, roughness: 0.4
    });

    var root = new THREE.Group();
    root.name = 'anatomicalHeart';
    hGrp.add(root);

    var C = {
      lv: { c: [0.55, -0.32, 0.08], r: [0.56, 0.78, 0.46], wall: 0.24 },
      rv: { c: [-0.42, -0.16, 0.1], r: [0.5, 0.66, 0.4], wall: 0.055 },
      ra: { c: [-0.42, 0.46, 0.08], r: [0.34, 0.26, 0.26], wall: 0.045 },
      la: { c: [0.26, 0.44, 0.0], r: [0.36, 0.25, 0.24], wall: 0.045 }
    };

    function addChamber(key, mats, parent, table) {
      var spec = (table || C)[key];
      var rig = new THREE.Group();
      rig.position.set(spec.c[0], spec.c[1], spec.c[2]);
      var sc = new THREE.Group();
      rig.add(sc);
      var rx = spec.r[0], ry = spec.r[1], rz = spec.r[2], wall = spec.wall;
      var zCut = -rz * 0.18;
      var full = new THREE.SphereGeometry(1, 36, 28);
      full.scale(rx, ry, rz);
      var outer = clipMaxZ(full.clone(), zCut);
      var irx = Math.max(0.06, rx - wall);
      var iry = Math.max(0.06, ry - wall);
      var irz = Math.max(0.06, rz - wall * 0.85);
      var innerGeo = new THREE.SphereGeometry(1, 32, 24);
      innerGeo.scale(irx, iry, irz);
      innerGeo = clipMaxZ(innerGeo, zCut);
      var outerMesh = track(new THREE.Mesh(outer, mats.outer), hMeshes);
      var innerMesh = track(new THREE.Mesh(innerGeo, endo), hMeshes);
      var fullMesh = track(new THREE.Mesh(full, mats.full || mats.outer), hMeshes);
      sc.add(outerMesh);
      sc.add(innerMesh);
      sc.add(fullMesh);
      var cap = null;
      var oR = sectionRadii(rx, ry, rz, zCut);
      var iR = sectionRadii(irx, iry, irz, zCut);
      if (oR && iR) {
        cap = track(new THREE.Mesh(ellipseAnnulus(oR.x, oR.y, iR.x * 0.96, iR.y * 0.96, zCut), meat), hMeshes);
        sc.add(cap);
      }
      (parent || root).add(rig);
      return {
        key: key, rig: rig, scaleG: sc, spec: spec,
        full: fullMesh, outer: outerMesh, inner: innerMesh, cap: cap,
        rest: new THREE.Vector3()
      };
    }

    var lv = addChamber('lv', { outer: epiDeep, full: epiDeep });
    var rv = addChamber('rv', { outer: epi, full: epi });
    var ra = addChamber('ra', { outer: epi, full: epi });
    var la = addChamber('la', { outer: epiDeep, full: epiDeep });

    var vent = new THREE.Group();
    var epiMesh = track(new THREE.Mesh(buildEpicardium(), epiPaint), hMeshes);
    epiMesh.position.set(0.06, 0.02, 0.04);
    vent.add(epiMesh);
    root.add(vent);
    function openedShell(yaw, zCut) {
      var g = buildEpicardium();
      if (yaw) g.applyMatrix4(new THREE.Matrix4().makeRotationY(yaw));
      g = clipMaxZ(g, zCut);
      var m = track(new THREE.Mesh(g, epi), hMeshes);
      m.position.copy(epiMesh.position);
      vent.add(m);
      return m;
    }
    var corShell = openedShell(0, 0.04);
    var sagShell = openedShell(-Math.PI / 2, -0.02);

    function auricle(pos, scl, rot) {
      var g = new THREE.SphereGeometry(1, 18, 14);
      g.scale(scl[0], scl[1], scl[2]);
      var m = track(new THREE.Mesh(g, epi), hMeshes);
      m.position.set(pos[0], pos[1], pos[2]);
      if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
      root.add(m);
      return m;
    }
    var raa = auricle([0.30, 0.14, 0.20], [0.26, 0.16, 0.13], [0.5, 0.4, 0.6]);
    var laa = auricle([0.42, -0.10, 0.12], [0.13, 0.24, 0.12], [0.2, 0.2, -0.7]);
    ra.scaleG.add(raa);
    la.scaleG.add(laa);

    var fat = track(new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.034, 8, 32), fatMat), hMeshes);
    fat.rotation.x = Math.PI / 2;
    fat.scale.set(1.05, 0.62, 1);
    fat.position.set(0.04, 0.36, 0.1);
    vent.add(fat);

    var vessels = new THREE.Group();
    root.add(vessels);
    var ao = track(tube([
      [0.16, 0.18, 0.08], [0.10, 0.48, 0.10], [0.02, 0.82, 0.04],
      [-0.12, 1.08, -0.08], [-0.28, 0.86, -0.28], [-0.34, 0.48, -0.36]
    ], 0.145, 40, aoMat), hMeshes);
    var pa = track(tube([
      [-0.08, 0.22, 0.30], [-0.02, 0.52, 0.32], [0.06, 0.78, 0.16], [0.28, 0.90, -0.02]
    ], 0.125, 28, paMat), hMeshes);
    var paR = track(tube([[0.04, 0.74, 0.18], [-0.22, 0.84, 0.02], [-0.42, 0.78, -0.12]], 0.09, 16, paMat), hMeshes);
    var svc = track(tube([[-0.58, 1.22, 0.02], [-0.56, 0.86, 0.06], [-0.52, 0.62, 0.10]], 0.11, 16, veinMat), hMeshes);
    var ivc = track(tube([[-0.46, 0.22, 0.02], [-0.44, -0.05, -0.02], [-0.40, -0.48, -0.04]], 0.105, 16, veinMat), hMeshes);
    var pveins = [
      [[0.62, 0.48, -0.22], [0.46, 0.46, -0.12], [0.36, 0.42, -0.02]],
      [[0.55, 0.28, -0.28], [0.42, 0.34, -0.14], [0.32, 0.36, -0.02]],
      [[-0.02, 0.52, -0.30], [0.12, 0.48, -0.16], [0.22, 0.42, -0.02]],
      [[0.02, 0.30, -0.32], [0.14, 0.34, -0.16], [0.24, 0.36, 0.0]]
    ].map(function (pts) { return track(tube(pts, 0.055, 12, pvMat, 8), hMeshes); });
    vessels.add(ao, pa, paR, svc, ivc);
    pveins.forEach(function (m) { vessels.add(m); });

    var lad = track(tube([[0.08, 0.34, 0.34], [0.16, 0.02, 0.40], [0.34, -0.48, 0.30], [0.48, -0.95, 0.12]], 0.028, 24, corMat, 6), hMeshes);
    var rca = track(tube([[0.02, 0.40, 0.22], [-0.28, 0.36, 0.34], [-0.62, 0.12, 0.24], [-0.55, -0.28, 0.16]], 0.026, 24, corMat, 6), hMeshes);
    var lcx = track(tube([[0.08, 0.36, 0.26], [0.40, 0.30, 0.16], [0.66, 0.08, -0.02]], 0.024, 16, corMat, 6), hMeshes);
    vent.add(lad, rca, lcx);

    var septum = track(new THREE.Mesh(new THREE.SphereGeometry(1, 24, 18), meat), hMeshes);
    septum.scale.set(0.1, 0.52, 0.34);
    septum.position.set(0.06, -0.22, -0.02);
    var ias = track(new THREE.Mesh(new THREE.SphereGeometry(1, 18, 14), meat), hMeshes);
    ias.scale.set(0.045, 0.26, 0.24);
    ias.position.set(-0.06, 0.38, 0.06);
    root.add(septum, ias);

    var cutMuscles = [];
    function pap(parent, x, y, z) {
      var g = new THREE.ConeGeometry(0.04, 0.18, 8);
      g.translate(0, 0.09, 0);
      var m = track(new THREE.Mesh(g, meat), hMeshes);
      m.position.set(x, y, z);
      parent.add(m);
      cutMuscles.push(m);
      return m;
    }
    pap(lv.scaleG, -0.06, -0.28, -0.12);
    pap(lv.scaleG, 0.1, -0.32, -0.14);
    var band = track(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 6), meat), hMeshes);
    band.rotation.z = Math.PI / 2;
    band.position.set(0.0, -0.08, -0.1);
    rv.scaleG.add(band);
    cutMuscles.push(band);

    var mv = makeValve(0.20, 2, valveMat, annulusMat);
    var tv = makeValve(0.22, 3, valveMat, annulusMat);
    var aov = makeValve(0.15, 3, valveMat, annulusMat);
    var pv = makeValve(0.15, 3, valveMat, annulusMat);
    lv.rig.add(mv, aov);
    rv.rig.add(tv, pv);
    mv.rotation.x = -0.35;
    tv.rotation.x = -0.28;
    aov.rotation.x = -0.2;
    pv.rotation.x = -0.22;

    var valveRest = {
      mv: [-0.06, 0.08, 0.02],
      tv: [0.02, 0.06, 0.02],
      aov: [0.1, 0.28, 0.0],
      pv: [0.12, 0.26, 0.02]
    };
    function placeValve(valve, chamber, local) {
      valve.userData.chamber = chamber;
      valve.userData.local = local;
    }
    placeValve(mv, lv, valveRest.mv);
    placeValve(aov, lv, valveRest.aov);
    placeValve(tv, rv, valveRest.tv);
    placeValve(pv, rv, valveRest.pv);

    var SAG = {
      lv: { c: [-0.06, -0.24, 0.0], r: [0.48, 0.9, 0.42], wall: 0.22 },
      rv: { c: [0.46, -0.1, 0.04], r: [0.32, 0.58, 0.32], wall: 0.05 },
      ra: { c: [0.38, 0.42, 0.02], r: [0.28, 0.24, 0.22], wall: 0.04 },
      la: { c: [-0.14, 0.5, -0.02], r: [0.34, 0.26, 0.24], wall: 0.04 }
    };
    var sagRoot = new THREE.Group();
    root.add(sagRoot);
    var slv = addChamber('lv', { outer: epiDeep, full: epiDeep }, sagRoot, SAG);
    var srv = addChamber('rv', { outer: epi, full: epi }, sagRoot, SAG);
    var sra = addChamber('ra', { outer: epi, full: epi }, sagRoot, SAG);
    var sla = addChamber('la', { outer: epiDeep, full: epiDeep }, sagRoot, SAG);
    slv.full.visible = false;
    srv.full.visible = false;
    var smv = makeProfileValve(0.18, valveMat, annulusMat, -1);
    var stv = makeProfileValve(0.16, valveMat, annulusMat, -1);
    var saov = makeProfileValve(0.14, valveMat, annulusMat, 1);
    var spv = makeProfileValve(0.13, valveMat, annulusMat, 1);
    slv.rig.add(smv, saov);
    srv.rig.add(stv, spv);
    placeValve(smv, slv, [-0.02, 0.42, 0.02]);
    placeValve(saov, slv, [0.12, 0.58, 0.02]);
    placeValve(stv, srv, [-0.02, 0.28, 0.02]);
    placeValve(spv, srv, [0.04, 0.46, 0.02]);
    var sagSeptum = track(new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), meat), hMeshes);
    sagSeptum.scale.set(0.1, 0.7, 0.28);
    sagSeptum.position.set(0.2, -0.12, -0.02);
    sagRoot.add(sagSeptum);

    var sa = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), nodeMat);
    sa.position.set(-0.62, 0.58, 0.16);
    var avn = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), avNodeMat);
    avn.position.set(-0.02, 0.16, 0.12);
    root.add(sa, avn);
    hN.sa = sa;
    hN.av = avn;

    var deoxy = 0x3c86f0;
    var oxy = 0xff2d4a;
    var flows = [];
    function addFlow(parent, spec) {
      spec.pts = spec.pts;
      var f = new Flow(parent, spec);
      flows.push(f);
      return f;
    }
    addFlow(ra.scaleG, { id: 'svc', kind: 'venous', color: deoxy, n: 18, pts: [[-0.08, 0.28, 0.02], [0.02, 0.08, 0.0], [0.06, -0.12, 0.02]] });
    addFlow(ra.scaleG, { id: 'ivc', kind: 'venous', color: deoxy, n: 14, pts: [[0.04, -0.22, -0.02], [0.02, 0.0, 0.0], [0.08, 0.1, 0.02]] });
    addFlow(rv.scaleG, { id: 'tv', kind: 'av', color: deoxy, n: 16, pts: [[-0.04, 0.28, 0.02], [0.0, 0.05, 0.04], [0.02, -0.22, 0.06]] });
    addFlow(rv.scaleG, { id: 'rvOut', kind: 'art', color: deoxy, n: 12, pts: [[0.0, -0.2, 0.06], [0.1, 0.12, 0.08], [0.2, 0.4, 0.1]] });
    addFlow(vessels, { id: 'pa', kind: 'art', color: deoxy, n: 14, pts: [[-0.08, 0.28, 0.30], [-0.02, 0.55, 0.30], [0.16, 0.82, 0.08]] });
    addFlow(la.scaleG, { id: 'pv', kind: 'venous', color: oxy, n: 16, pts: [[0.2, 0.06, -0.12], [0.02, 0.0, -0.02], [-0.06, -0.08, 0.02]] });
    addFlow(lv.scaleG, { id: 'mv', kind: 'av', color: oxy, n: 16, pts: [[-0.06, 0.36, -0.02], [0.0, 0.08, 0.0], [0.04, -0.28, 0.02]] });
    addFlow(lv.scaleG, { id: 'lvOut', kind: 'art', color: oxy, n: 12, pts: [[0.02, -0.2, 0.02], [-0.08, 0.16, 0.04], [-0.18, 0.42, 0.08]] });
    addFlow(vessels, { id: 'ao', kind: 'art', color: oxy, n: 16, pts: [[0.14, 0.22, 0.1], [0.06, 0.55, 0.08], [-0.08, 0.95, -0.02], [-0.26, 0.7, -0.28]] });
    addFlow(lv.scaleG, { id: 'mr', kind: 'regurg', mur: 'mr', color: oxy, n: 8, gain: 0.85, pts: [[0.02, -0.05, 0.02], [-0.04, 0.22, 0.0], [-0.06, 0.4, -0.02]] });
    addFlow(rv.scaleG, { id: 'tr', kind: 'regurg', mur: 'tr', color: deoxy, n: 8, gain: 0.8, pts: [[0.02, -0.08, 0.04], [-0.02, 0.16, 0.02], [-0.04, 0.34, 0.0]] });
    addFlow(lv.scaleG, { id: 'ar', kind: 'regurg', mur: 'ar', color: oxy, n: 8, gain: 0.75, pts: [[-0.18, 0.46, 0.08], [-0.1, 0.28, 0.04], [0.0, 0.05, 0.02]] });
    addFlow(rv.scaleG, { id: 'pr', kind: 'regurg', mur: 'pr', color: deoxy, n: 7, gain: 0.7, pts: [[0.2, 0.42, 0.1], [0.12, 0.22, 0.08], [0.04, 0.02, 0.06]] });
    addFlow(root, { id: 'vsd', kind: 'shunt', mur: 'vsd', color: oxy, n: 8, gain: 0.8, pts: [[0.28, -0.2, 0.04], [0.08, -0.18, 0.08], [-0.16, -0.16, 0.16]] });
    addFlow(vessels, { id: 'pda', kind: 'shunt', mur: 'pda', color: oxy, n: 8, gain: 0.55, pts: [[0.0, 0.7, 0.06], [0.02, 0.74, 0.14], [0.04, 0.76, 0.2]] });
    addFlow(sla.scaleG, { id: 'pv', kind: 'venous', color: oxy, n: 12, pts: [[0.12, 0.08, -0.04], [0.0, 0.0, 0.0], [-0.04, -0.1, 0.02]] });
    addFlow(slv.scaleG, { id: 'mv', kind: 'av', color: oxy, n: 14, pts: [[-0.02, 0.4, 0.02], [0.0, 0.1, 0.0], [0.02, -0.35, 0.0]] });
    addFlow(slv.scaleG, { id: 'lvOut', kind: 'art', color: oxy, n: 10, pts: [[0.0, -0.15, 0.0], [0.08, 0.25, 0.02], [0.12, 0.55, 0.02]] });
    addFlow(sra.scaleG, { id: 'svc', kind: 'venous', color: deoxy, n: 10, pts: [[0.0, 0.16, 0.0], [0.02, 0.0, 0.02], [0.0, -0.12, 0.02]] });
    addFlow(srv.scaleG, { id: 'tv', kind: 'av', color: deoxy, n: 12, pts: [[-0.02, 0.26, 0.02], [0.0, 0.05, 0.02], [0.02, -0.22, 0.02]] });
    addFlow(srv.scaleG, { id: 'rvOut', kind: 'art', color: deoxy, n: 8, pts: [[0.0, -0.1, 0.02], [0.04, 0.16, 0.02], [0.06, 0.42, 0.02]] });

    lv.full.visible = false;
    rv.full.visible = false;
    var extOnly = [epiMesh, raa, laa, fat, lad, rca, lcx, ra.full, la.full];
    var corOnly = [corShell, lv.outer, lv.inner, lv.cap, rv.outer, rv.inner, rv.cap, ra.outer, ra.inner, ra.cap, la.outer, la.inner, la.cap, septum, ias, mv, tv, aov, pv, sa, avn].concat(cutMuscles);
    var sagOnly = [sagShell, slv.outer, slv.inner, slv.cap, srv.outer, srv.inner, srv.cap, sra.outer, sra.inner, sra.cap, sla.outer, sla.inner, sla.cap, sagSeptum, smv, stv, saov, spv];
    flows.forEach(function (f) {
      var sagId = f.mesh.parent === sla.scaleG || f.mesh.parent === slv.scaleG || f.mesh.parent === sra.scaleG || f.mesh.parent === srv.scaleG;
      if (sagId) sagOnly.push(f.mesh);
      else corOnly.push(f.mesh);
    });

    var wrap = document.getElementById('hwrap');
    var labels = [];
    function anchor(parent, local, text, color, plane) {
      var o = new THREE.Object3D();
      o.position.set(local[0], local[1], local[2]);
      parent.add(o);
      var el = document.createElement('div');
      el.className = 'clab hb-lab';
      el.textContent = text;
      el.style.color = color;
      el.style.display = 'none';
      if (wrap) wrap.appendChild(el);
      labels.push({ o: o, el: el, plane: plane });
    }
    anchor(ra.rig, [0, 0.02, 0.12], 'RA', '#ffb0c4', 'cor');
    anchor(la.rig, [0, 0.02, 0.12], 'LA', '#ffc4d4', 'cor');
    anchor(rv.rig, [0, -0.08, 0.16], 'RV', '#ff9aaa', 'cor');
    anchor(lv.rig, [0.08, -0.12, 0.18], 'LV', '#ffd0da', 'cor');
    anchor(septum, [0, 0, 0.55], 'Septum', '#ffe0ea', 'cor');
    anchor(root, [0.12, 0.95, 0.05], 'Ao', '#ff8866', 'cor');
    anchor(root, [0.05, 0.78, 0.32], 'PA', '#88bbff', 'cor');
    anchor(mv, [0, 0, 0.02], 'Mitral', '#ffe6b0', 'cor');
    anchor(tv, [0, 0, 0.02], 'Tricuspid', '#ffd090', 'cor');
    anchor(aov, [0, 0.02, 0], 'Aortic', '#fff0c0', 'cor');
    anchor(pv, [0, 0.02, 0], 'Pulmonary', '#ffe0a8', 'cor');
    anchor(sra.rig, [0, 0.02, 0.1], 'RA', '#ffb0c4', 'sag');
    anchor(sla.rig, [0, 0.02, 0.1], 'LA', '#ffc4d4', 'sag');
    anchor(srv.rig, [0, -0.04, 0.12], 'RV', '#ff9aaa', 'sag');
    anchor(slv.rig, [0.02, -0.08, 0.14], 'LV', '#ffd0da', 'sag');
    anchor(sagSeptum, [0, 0, 0.4], 'Septum', '#ffe0ea', 'sag');
    anchor(smv, [0, 0, 0.04], 'Mitral', '#ffe6b0', 'sag');
    anchor(saov, [0, 0, 0.04], 'Aortic', '#fff0c0', 'sag');

    var cavity = new THREE.PointLight(0xfff2ea, 0, 5.5, 2);
    cavity.position.set(0.05, 0.0, 0.35);
    root.add(cavity);

    model = {
      root: root, cut: false, plane: 'ext',
      ch: { lv: lv, rv: rv, ra: ra, la: la },
      sagCh: { lv: slv, rv: srv, ra: sra, la: sla },
      sagRoot: sagRoot, sagSeptum: sagSeptum,
      vent: vent, epiMesh: epiMesh,
      extOnly: extOnly, corOnly: corOnly, sagOnly: sagOnly,
      valves: { mv: mv, tv: tv, aov: aov, pv: pv },
      valvesSag: { mv: smv, tv: stv, aov: saov, pv: spv },
      flows: flows, labels: labels,
      vessels: [ao, pa, paR, svc, ivc].concat(pveins),
      cavity: cavity, sa: sa, avn: avn,
      septum: septum, ias: ias,
      tmp: new THREE.Vector3(),
      last: performance.now()
    };
    setPlane('ext');
    return model;
  }

  function setPlane(plane) {
    if (!model) return;
    if (plane !== 'sag' && plane !== 'cor') plane = 'ext';
    model.plane = plane;
    model.cut = plane !== 'ext';
    model.extOnly.forEach(function (m) { if (m) m.visible = plane === 'ext'; });
    model.corOnly.forEach(function (m) { if (m) m.visible = plane === 'cor'; });
    model.sagOnly.forEach(function (m) { if (m) m.visible = plane === 'sag'; });
    model.vessels.forEach(function (m) {
      m.material.transparent = false;
      m.material.opacity = 1;
      m.material.depthWrite = true;
      m.visible = plane !== 'sag';
    });
    if (model.cavity) model.cavity.intensity = model.cut ? 1.15 : 0;
    var key = document.getElementById('flowKey');
    if (key) key.hidden = !model.cut;
    if (!model.cut) model.labels.forEach(function (L) { L.el.style.display = 'none'; });
  }

  function setCutaway(on) { setPlane(on ? 'sag' : 'ext'); }

  function placeLabels() {
    if (!model || !model.cut) return;
    var wrap = document.getElementById('hwrap');
    var cv = document.getElementById('hc');
    var cam = viewCam;
    if (!wrap || !cv || !cam) return;
    var wr = wrap.getBoundingClientRect();
    var cr = cv.getBoundingClientRect();
    var w = cr.width || 1, h = cr.height || 1;
    if (w < 420 || h < 320) {
      model.labels.forEach(function (L) { L.el.style.display = 'none'; });
      return;
    }
    model.labels.forEach(function (L) {
      if (L.plane !== model.plane) { L.el.style.display = 'none'; return; }
      model.tmp.setFromMatrixPosition(L.o.matrixWorld);
      model.tmp.project(cam);
      if (model.tmp.z > 1) { L.el.style.display = 'none'; return; }
      var x = (model.tmp.x * 0.5 + 0.5) * w + (cr.left - wr.left);
      var y = (-model.tmp.y * 0.5 + 0.5) * h + (cr.top - wr.top);
      if (x < -20 || y < -12 || x > wr.width + 20 || y > wr.height) { L.el.style.display = 'none'; return; }
      L.el.style.display = 'block';
      L.el.style.left = x + 'px';
      L.el.style.top = y + 'px';
    });
  }

  function scaleChamber(ch, sx, sy, sz) {
    ch.scaleG.scale.set(sx, sy, sz);
  }

  function poseValves(sxLv, syLv, szLv, sxRv, syRv, szRv) {
    var V = model.valves;
    function put(valve, sx, sy, sz) {
      var p = valve.userData.local;
      valve.position.set(p[0] * sx, p[1] * sy, p[2] * sz);
    }
    put(V.mv, sxLv, syLv, szLv);
    put(V.aov, sxLv, syLv, szLv);
    put(V.tv, sxRv, syRv, szRv);
    put(V.pv, sxRv, syRv, szRv);
  }

  function flowSpeed(flow, mech, valveOpen) {
    var hr = clamp((mech.bpm || 70) / 70, 0.35, 2.3);
    var stall = mech.stall || 0;
    var s = 0;
    if (flow.kind === 'venous') s = 0.28 * (0.3 + 0.7 * mech.fill);
    else if (flow.kind === 'av') s = 0.62 * valveOpen * (0.45 + 1.1 * (mech.kick || 0));
    else if (flow.kind === 'art') s = 1.05 * (mech.eject || 0);
    else if (flow.kind === 'regurg') s = 0.7 * (mech.leak || 0);
    else if (flow.kind === 'shunt') s = 0.48 * (mech.shunt || 0);
    if (flow.mur && mech.mur !== flow.mur) s = 0;
    if (flow.id === 'mv' && mech.mur === 'ms') s *= 0.28;
    if (flow.id === 'ao' || flow.id === 'lvOut') {
      if (mech.mur === 'as') s *= 0.32;
      if (mech.mur === 'hocm') s *= 0.7;
    }
    if (flow.id === 'tv' && mech.mur === 'ts') s *= 0.3;
    if ((flow.id === 'pa' || flow.id === 'rvOut') && mech.mur === 'ps') s *= 0.34;
    return s * hr * flow.gain * (1 - stall);
  }

  function update(mech) {
    if (!model || !mech) return;
    var now = performance.now();
    var dt = clamp(now - model.last, 0, 50);
    model.last = now;
    var a = clamp(mech.a || 0, 0, 1);
    var lvC = clamp(mech.lv || 0, 0, 1);
    var rvC = clamp(mech.rv || 0, 0, 1);
    var t = (mech.simMs || 0) * 0.001;
    var qA = mech.quiverA || 0;
    var qV = mech.quiverV || 0;
    var qaL = qA * (0.65 * Math.sin(t * 46 + 0.4) + 0.35 * Math.sin(t * 71 + 1.2));
    var qaR = qA * (0.65 * Math.sin(t * 53 + 2.1) + 0.35 * Math.sin(t * 67));
    var qvL = qV * (0.7 * Math.sin(t * 39 + 0.6) + 0.3 * Math.sin(t * 63 + 2.4));
    var qvR = qV * (0.7 * Math.sin(t * 44 + 1.8) + 0.3 * Math.sin(t * 58 + 0.3));
    var cpr = mech.cpr || 0;

    var syL = clamp(1 - 0.16 * lvC - 0.07 * qvL - 0.12 * cpr, 0.62, 1.04);
    var sxL = clamp(1 - 0.09 * lvC - 0.05 * qvL - 0.04 * cpr, 0.7, 1.04);
    var szL = clamp(1 - 0.08 * lvC - 0.05 * Math.cos(t * 37) * qV, 0.72, 1.04);
    var syR = clamp(1 - 0.13 * rvC - 0.07 * qvR - 0.16 * cpr, 0.62, 1.04);
    var sxR = clamp(1 - 0.07 * rvC - 0.05 * qvR, 0.74, 1.04);
    var szR = clamp(1 - 0.1 * rvC - 0.06 * qvR - 0.06 * cpr, 0.7, 1.04);
    scaleChamber(model.ch.lv, sxL, syL, szL);
    scaleChamber(model.ch.rv, sxR, syR, szR);
    var twistL = 0.34 * lvC + 0.12 * qvL;
    var twistR = 0.2 * rvC - 0.1 * qvR;
    model.ch.lv.rig.rotation.y = twistL;
    model.ch.rv.rig.rotation.y = twistR;
    model.ch.lv.rig.rotation.z = (lvC - rvC) * 0.05;
    model.ch.rv.rig.position.y = model.ch.rv.spec.c[1] - 0.05 * cpr;

    var asy = clamp(1 - 0.14 * a + 0.045 * (mech.eject || 0) * (1 - a), 0.78, 1.06);
    var asx = clamp(1 - 0.1 * a, 0.82, 1.05);
    model.ch.la.scaleG.scale.set(asx + 0.05 * qaL, asy + 0.04 * qaL, asx + 0.04 * qaL);
    model.ch.ra.scaleG.scale.set(asx + 0.05 * qaR, asy + 0.045 * qaR, asx + 0.04 * qaR);
    model.ch.la.rig.rotation.z = qaL * 0.08;
    model.ch.ra.rig.rotation.z = qaR * -0.08;

    var avg = 0.6 * lvC + 0.4 * rvC;
    var vs = 1 - 0.12 * avg - 0.05 * qV - 0.1 * cpr;
    model.vent.scale.set(clamp(vs, 0.7, 1.02), clamp(1 - 0.2 * avg - 0.06 * qV - 0.14 * cpr, 0.62, 1.02), clamp(vs, 0.7, 1.02));
    model.vent.rotation.y = 0.42 * avg + (lvC - rvC) * 0.08;
    model.vent.position.y = 0.11 * avg - 0.08 * cpr;
    if (model.sagRoot) {
      model.sagRoot.rotation.y = (lvC - rvC) * 0.06;
      model.sagRoot.position.y = 0.08 * avg - 0.06 * cpr;
      scaleChamber(model.sagCh.lv, sxL, syL, szL);
      scaleChamber(model.sagCh.rv, sxR, syR, szR);
      model.sagCh.lv.rig.rotation.z = (lvC - rvC) * 0.04;
      model.sagCh.la.scaleG.scale.set(asx + 0.05 * qaL, asy + 0.04 * qaL, asx);
      model.sagCh.ra.scaleG.scale.set(asx + 0.05 * qaR, asy + 0.04 * qaR, asx);
      model.sagSeptum.scale.set(0.1 * (1 + 0.3 * avg), 0.7 * (1 - 0.12 * avg), 0.28);
    }

    model.septum.scale.set(0.1 * (1 + 0.28 * avg), 0.52 * (1 - 0.1 * avg), 0.34 * (1 - 0.05 * avg));
    model.septum.rotation.y = (twistL + twistR) * 0.5;
    model.ias.scale.set(0.045 * (1 + 0.15 * a), 0.26 * (1 - 0.12 * a), 0.24 * (1 - 0.08 * a));

    poseValves(sxL, syL, szL, sxR, syR, szR);
    if (model.valvesSag) {
      var hold = model.valves;
      model.valves = model.valvesSag;
      poseValves(sxL, syL, szL, sxR, syR, szR);
      model.valves = hold;
    }

    var limit = valveLimits(mech.mur);
    var avT = clamp(mech.avOpen == null ? 1 : mech.avOpen, 0, 1);
    var ejT = clamp(mech.eject || 0, 0, 1);
    if (mech.pea) { avT = 0.22; ejT = 0.08; }
    if (mech.vfib) { avT = 0.28; ejT = 0.12; }
    var mvT = limit.mvMin + (limit.mvMax - limit.mvMin) * avT;
    var tvT = limit.tvMin + (limit.tvMax - limit.tvMin) * avT;
    var aoT = limit.aoMin + (limit.aoMax - limit.aoMin) * ejT;
    var pvT = limit.pvMin + (limit.pvMax - limit.pvMin) * ejT;
    var k = 1 - Math.exp(-dt / 55);
    smoothValve(model.valves.mv, mvT, k);
    smoothValve(model.valves.tv, tvT, k);
    smoothValve(model.valves.aov, aoT, k);
    smoothValve(model.valves.pv, pvT, k);
    if (model.valvesSag) {
      smoothValve(model.valvesSag.mv, mvT, k);
      smoothValve(model.valvesSag.tv, tvT, k);
      smoothValve(model.valvesSag.aov, aoT, k);
      smoothValve(model.valvesSag.pv, pvT, k);
    }

    var leak = 0, shunt = 0;
    if (mech.mur === 'mr' || mech.mur === 'tr') leak = ejT;
    if (mech.mur === 'ar' || mech.mur === 'pr') leak = 1 - ejT;
    if (mech.mur === 'vsd') shunt = ejT;
    if (mech.mur === 'pda') shunt = 0.65 + 0.35 * ejT;
    mech.leak = leak;
    mech.shunt = shunt;
    var jitter = (mech.vfib ? 0.05 : 0) + (mech.mur === 'hocm' ? 0.03 * ejT : 0) + (mech.pea ? 0.012 : 0);
    model.flows.forEach(function (flow) {
      var open = (flow.id === 'mv' || flow.id === 'tv') ? ((flow.id === 'mv' ? mvT : tvT)) : 1;
      if (flow.kind === 'art' && (flow.id === 'ao' || flow.id === 'lvOut')) open = aoT;
      if (flow.id === 'pa' || flow.id === 'rvOut') open = pvT;
      var sp = flowSpeed(flow, mech, open);
      var i;
      for (i = 0; i < flow.n; i++) {
        flow.u[i] += sp * (dt / 1000);
        if (flow.u[i] > 1) flow.u[i] -= 1;
        flow.point(flow.u[i], flow.tmp);
        var u2 = Math.min(1, flow.u[i] + 0.03);
        flow.point(u2, flow.tmp2);
        if (jitter) {
          flow.tmp.x += Math.sin(t * 23 + i) * jitter;
          flow.tmp.y += Math.cos(t * 19 + i * 0.7) * jitter;
        }
        var tan = flow.tmp2.sub(flow.tmp);
        if (tan.lengthSq() < 1e-8) tan.set(0, 1, 0);
        else tan.normalize();
        flow.dummy.position.copy(flow.tmp);
        flow.dummy.quaternion.setFromUnitVectors(flow.up, tan);
        var streak = 0.05 + Math.min(0.08, sp * 0.06);
        flow.dummy.scale.set(0.028, streak, 0.028);
        flow.dummy.updateMatrix();
        flow.mesh.setMatrixAt(i, flow.dummy.matrix);
      }
      flow.mesh.instanceMatrix.needsUpdate = true;
    });

    if (model.cut) {
      model.root.updateMatrixWorld(true);
      placeLabels();
    }
  }

  function smoothValve(valve, target, k) {
    var cur = valve.userData.shown == null ? target : valve.userData.shown;
    cur = lerp(cur, target, k);
    valve.userData.shown = cur;
    setValve(valve, cur);
  }

  function valveLimits(mur) {
    var L = { mvMin: 0, mvMax: 1, tvMin: 0, tvMax: 1, aoMin: 0, aoMax: 1, pvMin: 0, pvMax: 1 };
    if (mur === 'ms') L.mvMax = 0.26;
    if (mur === 'mr') L.mvMin = 0.48;
    if (mur === 'as' || mur === 'hocm') L.aoMax = mur === 'hocm' ? 0.55 : 0.3;
    if (mur === 'ar') L.aoMin = 0.42;
    if (mur === 'ps') L.pvMax = 0.3;
    if (mur === 'pr') L.pvMin = 0.4;
    if (mur === 'tr') L.tvMin = 0.46;
    return L;
  }

  return {
    build: build,
    update: update,
    setCutaway: setCutaway,
    setPlane: setPlane,
    plane: function () { return model ? model.plane : 'ext'; },
    setCamera: function (cam) { viewCam = cam; },
    isCutaway: function () { return !!(model && model.cut); }
  };
})();
