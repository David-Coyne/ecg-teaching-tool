/* Structural remodelling of the procedural heart.
   The beat warp still runs afterwards, so External and Coronal stay in register.
   Each condition changes cavity size, wall thickness, valve look or the pericardium. */
var HeartStruct = (function () {
  'use strict';
  var id = null, shell = null, shellSec = null, calcified = false;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function sm(a, b, x) {
    var t = clamp((x - a) / (b - a || 1), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function gauss(dx, dy, sx, sy) {
    return Math.exp(-(dx * dx) / (2 * sx * sx) - (dy * dy) / (2 * sy * sy));
  }

  /* Map radius around a cavity: kIn scales the lumen, kOut scales the outer wall.
     Beyond the wall the displacement fades so the rest of the heart stays put. */
  function remap(x, y, cx, cy, rIn, rOut, kIn, kOut) {
    var dx = x - cx, dy = y - cy, r = Math.sqrt(dx * dx + dy * dy);
    if (r < 1e-5) return [x, y];
    var r2;
    if (r <= rIn) r2 = r * kIn;
    else if (r < rOut) {
      var u = (r - rIn) / (rOut - rIn);
      r2 = rIn * kIn + u * (rOut * kOut - rIn * kIn);
    } else {
      var fade = 1 - sm(rOut, rOut + 0.22, r);
      r2 = r + (rOut * kOut - rOut) * fade;
    }
    var s = r2 / r;
    return [cx + dx * s, cy + dy * s];
  }

  function morph(x, y) {
    if (!id) return [x, y];
    var p = [x, y];
    if (id === 'lvh' || id === 'as') {
      p = remap(p[0], p[1], 0.54, -0.42, 0.30, 0.58, id === 'lvh' ? 0.68 : 0.82, id === 'lvh' ? 1.08 : 1.04);
    } else if (id === 'hcm') {
      p = remap(p[0], p[1], 0.54, -0.42, 0.28, 0.56, 0.78, 1.02);
      /* Septal bulge into the left ventricular cavity and outflow tract. */
      var g = gauss(p[0] - 0.16, p[1] + 0.28, 0.13, 0.28);
      var lvot = gauss(p[0] - 0.22, p[1] - 0.02, 0.08, 0.10);
      p[0] += 0.22 * g + 0.09 * lvot;
      if (p[0] < 0.18) p[0] -= 0.04 * g;
    } else if (id === 'dcm') {
      p = remap(p[0], p[1], 0.54, -0.42, 0.30, 0.58, 1.46, 1.20);
      p = remap(p[0], p[1], -0.46, -0.30, 0.28, 0.52, 1.28, 1.12);
    } else if (id === 'ar') {
      p = remap(p[0], p[1], 0.54, -0.42, 0.30, 0.58, 1.34, 1.14);
    } else if (id === 'mr') {
      p = remap(p[0], p[1], 0.54, -0.42, 0.30, 0.58, 1.18, 1.08);
      p = remap(p[0], p[1], 0.65, 0.40, 0.18, 0.34, 1.38, 1.16);
    } else if (id === 'ms') {
      p = remap(p[0], p[1], 0.54, -0.42, 0.30, 0.56, 0.88, 0.98);
      p = remap(p[0], p[1], 0.65, 0.40, 0.18, 0.34, 1.48, 1.20);
    } else if (id === 'rvh') {
      p = remap(p[0], p[1], -0.46, -0.30, 0.28, 0.52, 0.72, 1.10);
      /* Septum bows toward the left ventricle. */
      var gs = gauss(p[0] - 0.08, p[1] + 0.35, 0.10, 0.26);
      p[0] += 0.08 * gs;
    } else if (id === 'effusion') {
      p = remap(p[0], p[1], 0.08, -0.15, 0.2, 1.15, 0.96, 0.96);
    }
    return p;
  }

  function makeShell(radius, depth) {
    var geo = new THREE.SphereGeometry(radius, 36, 24);
    var mat = new THREE.MeshPhysicalMaterial({
      color: 0x8eb7d8, transparent: true, opacity: 0.16, roughness: 0.18,
      metalness: 0, clearcoat: 0.6, side: THREE.DoubleSide, depthWrite: false
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.scale.set(1.15, 1.28, depth);
    mesh.position.set(0.06, -0.18, -0.12);
    mesh.visible = false;
    mesh.renderOrder = 2;
    return mesh;
  }

  function attach(model) {
    if (!model || shell) return;
    shell = makeShell(1.22, 0.72);
    model.ext.add(shell);
    shellSec = makeShell(1.18, 0.42);
    model.sec.add(shellSec);
    if (id) set(id);
  }

  function tintValves(on) {
    if (!window.HeartSection) return;
    /* Leaflet meshes live on the section; colour is enough to read as calcium. */
    var root = HeartSection.group;
    if (!root) return;
    if (calcified === on) return;
    calcified = on;
    root.traverse(function (m) {
      if (!m.isMesh || !m.userData || !m.userData.d) return;
      if (m.userData.d.v !== 'ao') return;
      /* Leaflets share one material, so the aortic cusps need their own copy. */
      if (!m.userData.ownMat) {
        m.material = m.material.clone();
        m.userData.ownMat = true;
        m.userData.baseColor = m.material.color.clone();
        m.userData.baseRough = m.material.roughness;
      }
      if (on) m.material.color.setRGB(0.82, 0.78, 0.62);
      else m.material.color.copy(m.userData.baseColor);
      m.material.roughness = on ? 0.72 : m.userData.baseRough;
    });
  }

  function set(next) {
    id = next && STRUCTURAL[next] ? next : null;
    if (shell) shell.visible = id === 'effusion';
    if (shellSec) shellSec.visible = id === 'effusion';
    tintValves(id === 'as');
  }

  function current() { return id; }
  function cfg() { return id && STRUCTURAL[id] ? STRUCTURAL[id] : null; }

  /* Systolic anterior motion: the anterior mitral leaflet is drawn toward the septum. */
  function samAngle(leaflet, opened, eject) {
    if (id !== 'hcm' || !leaflet || leaflet.v !== 'mv') return null;
    if (leaflet.shut > 90) return null;
    var pull = clamp((eject || 0) * 1.15, 0, 1);
    return leaflet.shut + (leaflet.open - leaflet.shut) * opened * (1 - 0.55 * pull) - 28 * pull;
  }

  return { morph: morph, set: set, id: current, cfg: cfg, attach: attach, samAngle: samAngle };
})();
