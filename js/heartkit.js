/* Shared helpers for the 3D heart (js/heartsection.js and js/heart3d.js). */
var HeartKit = (function () {
  'use strict';
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function sm(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function v3(p) { return p && p.isVector3 ? p.clone() : new THREE.Vector3(p[0], p[1], p[2] || 0); }

  /* Hex colours are authored in sRGB; the renderer works in linear light. */
  function lin(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }

  /* Wet living tissue. The vendored Three r128 has no true subsurface
     scattering, so a small shader term adds the familiar red wrap at grazing
     angles: light appears to enter the surface, scatter, and leave through
     nearby tissue instead of stopping at a hard plastic silhouette. The
     fourth argument scales that effect (leaflets high, fat/vessels lower).
     It is deliberately subtle and costs one pow() per tissue fragment. */
  function tissue(hex, rough, coat, sss) {
    var m = new THREE.MeshPhysicalMaterial({
      color: lin(hex),
      roughness: rough == null ? 0.5 : rough,
      metalness: 0.0,
      clearcoat: coat == null ? 0.35 : coat,
      clearcoatRoughness: 0.28,
      envMapIntensity: 0.72,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0
    });
    /* r128 takes sheen as a colour; a deep red sheen softens the terminator. */
    m.sheen = lin(0x40120f);
    if ('sheenRoughness' in m) m.sheenRoughness = 0.72;
    var strength = sss == null ? 0.16 : sss;
    if (strength > 0) {
      m.onBeforeCompile = function (shader) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n' +
          '{\n' +
          '  vec3 heartViewDir = normalize(vViewPosition);\n' +
          '  float heartWrap = pow(1.0 - clamp(dot(normal, heartViewDir), 0.0, 1.0), 2.35);\n' +
          '  float heartBack = pow(clamp(dot(normal, normalize(vec3(-0.35, 0.55, -0.75))), 0.0, 1.0), 2.0);\n' +
          '  vec3 heartScatter = diffuseColor.rgb * vec3(1.15, 0.30, 0.24);\n' +
          '  totalEmissiveRadiance += heartScatter * (heartWrap * ' + strength.toFixed(3) +
          ' + heartBack * ' + (strength * 0.20).toFixed(3) + ');\n' +
          '}'
        );
      };
      m.customProgramCacheKey = function () { return 'heart-tissue-' + strength.toFixed(3); };
    }
    return m;
  }

  function tube(pts, radius, segs, mat, radial) {
    var curve = new THREE.CatmullRomCurve3(pts.map(v3));
    return new THREE.Mesh(new THREE.TubeGeometry(curve, segs || 28, radius, radial || 12, false), mat);
  }

  /* Keep the part of a geometry with z <= zMax, splitting triangles on the plane. */
  function clipMaxZ(geo, zMax) {
    var src = geo.index ? geo.toNonIndexed() : geo;
    var p = src.attributes.position.array, out = [];
    function vert(i) { return [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]; }
    function push(v) { out.push(v[0], v[1], v[2]); }
    function cut(a, b) {
      var dz = b[2] - a[2], t = dz === 0 ? 0 : (zMax - a[2]) / dz;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, zMax];
    }
    for (var t = 0; t < p.length / 9; t++) {
      var vs = [vert(t * 3), vert(t * 3 + 1), vert(t * 3 + 2)], inside = [];
      for (var k = 0; k < 3; k++) if (vs[k][2] <= zMax + 1e-5) inside.push(k);
      if (inside.length === 3) { push(vs[0]); push(vs[1]); push(vs[2]); }
      else if (inside.length === 1) {
        var i0 = inside[0], a = vs[i0];
        push(a); push(cut(a, vs[(i0 + 1) % 3])); push(cut(a, vs[(i0 + 2) % 3]));
      } else if (inside.length === 2) {
        var o = 0;
        while (inside.indexOf(o) !== -1) o++;
        var A = vs[(o + 1) % 3], B = vs[(o + 2) % 3], O = vs[o];
        var xA = cut(A, O), xB = cut(B, O);
        push(A); push(B); push(xB); push(A); push(xB); push(xA);
      }
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(out), 3));
    g.computeVertexNormals();
    return g;
  }

  /* Pose a unit-height cylinder so it spans from (ax, ay) to (bx, by). */
  function span(mesh, ax, ay, bx, by, z) {
    var dx = bx - ax, dy = by - ay;
    mesh.position.set((ax + bx) / 2, (ay + by) / 2, z);
    mesh.rotation.z = Math.atan2(dy, dx) - Math.PI / 2;
    mesh.scale.y = Math.sqrt(dx * dx + dy * dy) || 0.001;
  }

  /* A stream of blood: instanced streaks that travel along a curve. */
  function Flow(parent, spec) {
    this.id = spec.id;
    this.kind = spec.kind;
    this.gain = spec.gain == null ? 1 : spec.gain;
    this.mur = spec.mur || null;
    this.curve = new THREE.CatmullRomCurve3(spec.pts.map(v3));
    this.n = spec.n;
    this.u = [];
    /* Blood is not a neon basic material: a dark, glossy, slightly emissive
       physical material keeps the teaching colour readable while giving each
       streak a wet highlight and a shaded underside. */
    var mat = new THREE.MeshPhysicalMaterial({
      color: lin(spec.color), roughness: 0.24, metalness: 0,
      clearcoat: 0.75, clearcoatRoughness: 0.18, envMapIntensity: 0.85,
      emissive: lin(spec.color), emissiveIntensity: 0.16
    });
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 9, 7), mat, this.n);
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
  /* Streaks fade out where blood is not moving, unless it is pooling (arrest). */
  Flow.prototype.advance = function (speed, dtMs, jitter, t, pool) {
    var want = pool ? 0.85 : clamp(speed / 0.1, 0, 1);
    this.show = lerp(this.show == null ? want : this.show, want, 1 - Math.exp(-dtMs / 70));
    var w = 0.023 * this.show;
    for (var i = 0; i < this.n; i++) {
      this.u[i] += speed * (dtMs / 1000);
      if (this.u[i] > 1) this.u[i] -= 1;
      this.point(this.u[i], this.tmp);
      this.point(Math.min(1, this.u[i] + 0.03), this.tmp2);
      /* A little spread across the stream, so flowing blood reads as a current rather than a dotted line. */
      this.tmp.x += Math.sin(i * 2.4) * 0.016 * this.show;
      this.tmp.z += Math.cos(i * 1.7) * 0.012 * this.show;
      if (jitter) {
        this.tmp.x += Math.sin(t * 23 + i) * jitter;
        this.tmp.y += Math.cos(t * 19 + i * 0.7) * jitter;
      }
      var tan = this.tmp2.sub(this.tmp);
      if (tan.lengthSq() < 1e-8) tan.set(0, 1, 0); else tan.normalize();
      this.dummy.position.copy(this.tmp);
      this.dummy.quaternion.setFromUnitVectors(this.up, tan);
      /* Deterministic per-streak variation: a current of blood, not identical beads. */
      var vary = 0.78 + 0.38 * (0.5 + 0.5 * Math.sin(i * 12.9898));
      var stretch = 0.82 + 0.42 * (0.5 + 0.5 * Math.cos(i * 7.233));
      this.dummy.scale.set(w * 1.12 * vary,
        (0.07 + Math.min(0.14, speed * 0.13)) * this.show * stretch,
        w * 1.12 * (2 - vary) * 0.92);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  };

  return { clamp: clamp, lerp: lerp, sm: sm, v3: v3, lin: lin, tissue: tissue, tube: tube, clipMaxZ: clipMaxZ, span: span, Flow: Flow };
})();
