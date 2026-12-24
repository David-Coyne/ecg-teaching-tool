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
    /* Quantised so near-identical tissues share one shader program. */
    var strength = Math.round((sss == null ? 0.16 : sss) / 0.04) * 0.04;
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

  /* A stream of blood: instanced streaks that travel along a curve. */
  var flowMats = {};
  function flowMaterial(colour) {
    if (!flowMats[colour]) {
      flowMats[colour] = new THREE.MeshPhysicalMaterial({
        color: lin(colour), roughness: 0.24, metalness: 0,
        clearcoat: 0.75, clearcoatRoughness: 0.18, envMapIntensity: 0.85,
        emissive: lin(colour), emissiveIntensity: 0.16
      });
    }
    return flowMats[colour];
  }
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
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 9, 7), flowMaterial(spec.color), this.n);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.show = null;
    this.initialized = false;
    parent.add(this.mesh);
    this.dummy = new THREE.Object3D();
    this.tmp = new THREE.Vector3();
    this.tmp2 = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
    this.spreadX = []; this.spreadZ = []; this.vary = []; this.stretch = [];
    for (var i = 0; i < this.n; i++) {
      this.u.push((i + 0.15) / this.n);
      this.spreadX.push(Math.sin(i * 2.4) * 0.016);
      this.spreadZ.push(Math.cos(i * 1.7) * 0.012);
      this.vary.push(0.78 + 0.38 * (0.5 + 0.5 * Math.sin(i * 12.9898)));
      this.stretch.push(0.82 + 0.42 * (0.5 + 0.5 * Math.cos(i * 7.233)));
    }
  }
  Flow.prototype.point = function (u, target) {
    return this.curve.getPoint(clamp(u, 0, 1), target);
  };
  /* Streaks fade out where blood is not moving, unless it is pooling (arrest). */
  Flow.prototype.advance = function (speed, dtMs, jitter, t, pool) {
    if (dtMs === 0 && this.initialized) return;
    var want = pool ? 0.85 : clamp(speed / 0.1, 0, 1);
    this.show = lerp(this.show == null ? want : this.show, want, 1 - Math.exp(-dtMs / 70));
    /* A stream with no flow is not drawn at all, rather than as a row of
       zero-scale instances that still costs a draw call. */
    this.mesh.visible = pool || this.show > 0.01;
    if (!this.mesh.visible) { this.initialized = true; return; }
    var w = 0.023 * this.show;
    for (var i = 0; i < this.n; i++) {
      this.u[i] += speed * (dtMs / 1000);
      if (this.u[i] > 1) this.u[i] -= 1;
      this.point(this.u[i], this.tmp);
      this.point(Math.min(1, this.u[i] + 0.03), this.tmp2);
      /* A little spread across the stream, so flowing blood reads as a current rather than a dotted line. */
      this.tmp.x += this.spreadX[i] * this.show;
      this.tmp.z += this.spreadZ[i] * this.show;
      if (jitter) {
        this.tmp.x += Math.sin(t * 23 + i) * jitter;
        this.tmp.y += Math.cos(t * 19 + i * 0.7) * jitter;
      }
      var tan = this.tmp2.sub(this.tmp);
      if (tan.lengthSq() < 1e-8) tan.set(0, 1, 0); else tan.normalize();
      this.dummy.position.copy(this.tmp);
      this.dummy.quaternion.setFromUnitVectors(this.up, tan);
      /* Deterministic per-streak variation: a current of blood, not identical beads. */
      var vary = this.vary[i];
      var stretch = this.stretch[i];
      this.dummy.scale.set(w * 1.12 * vary,
        (0.07 + Math.min(0.14, speed * 0.13)) * this.show * stretch,
        w * 1.12 * (2 - vary) * 0.92);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.initialized = true;
  };

  return { clamp: clamp, lerp: lerp, sm: sm, v3: v3, lin: lin, tissue: tissue, Flow: Flow };
})();
