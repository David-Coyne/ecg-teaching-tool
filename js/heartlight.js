/* Studio lighting for the 3D heart, in the manner of a medical illustration: a warm key from
   the upper left of the picture, a cool fill from the right, a rim from behind to lift the
   silhouette off the dark background, and soft-box reflections that make the tissue look wet. */
var HeartLight = (function () {
  'use strict';

  function panel(scene, colour, w, h, pos) {
    var m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: colour, side: THREE.DoubleSide }));
    m.position.set(pos[0], pos[1], pos[2]);
    m.lookAt(0, 0, 0);
    scene.add(m);
  }

  /* What the wet surfaces reflect: a dim room with a few bright soft boxes. */
  function reflections(renderer) {
    if (!THREE.PMREMGenerator) return null;
    var room = new THREE.Scene();
    room.add(new THREE.Mesh(new THREE.BoxGeometry(30, 30, 30), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.030, 0.036, 0.048), side: THREE.BackSide })));
    panel(room, new THREE.Color(7.5, 6.8, 5.9), 7, 5, [-6, 8, 8]);
    panel(room, new THREE.Color(1.7, 2.1, 3.0), 5, 9, [11, 1, 5]);
    panel(room, new THREE.Color(2.5, 2.7, 3.2), 12, 3, [0, 6, -11]);
    panel(room, new THREE.Color(1.25, 0.82, 0.72), 10, 4, [0, -10, 3]);
    var gen = new THREE.PMREMGenerator(renderer);
    var env = gen.fromScene(room, 0.03).texture;
    gen.dispose();
    return env;
  }

  function setup(scene, renderer, nodes) {
    var env = null;
    try { env = reflections(renderer); } catch (e) { env = null; }
    if (env) scene.environment = env;

    scene.add(new THREE.HemisphereLight(0xfff1ea, 0x241216, env ? 0.16 : 0.38));

    var key = new THREE.DirectionalLight(0xffe9d2, 1.08);
    key.position.set(-2.0, 3.0, 3.6);
    key.castShadow = true;
    var shadowSize = Math.min(window.innerWidth || 1024, window.innerHeight || 1024) < 560 ? 1024 : 2048;
    key.shadow.mapSize.set(shadowSize, shadowSize);
    var cam = key.shadow.camera;
    cam.left = -2.5; cam.right = 2.5; cam.top = 2.7; cam.bottom = -2.7; cam.near = 0.5; cam.far = 12;
    key.shadow.bias = -0.0012;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 4;
    scene.add(key);

    var fill = new THREE.DirectionalLight(0xc4d2ea, 0.24);
    fill.position.set(3.0, 0.2, 2.2);
    scene.add(fill);

    /* Two rims, behind and to either side, so both borders of the heart catch an edge of light. */
    var rimL = new THREE.DirectionalLight(0xdfe8ff, 0.46);
    rimL.position.set(-3.2, 1.4, -2.6);
    scene.add(rimL);
    var rimR = new THREE.DirectionalLight(0xffd8c8, 0.34);
    rimR.position.set(3.2, 2.0, -2.8);
    scene.add(rimR);

    /* Activation glow lights driven by the cardiac cycle (see animHeart). */
    var gl1 = new THREE.PointLight(0xff2200, 0, 4.5);
    gl1.position.set(0, 0, 0.2);
    scene.add(gl1);
    var gl2 = new THREE.PointLight(0xff6600, 0, 3.0);
    gl2.position.set(0.3, -0.2, 0.1);
    scene.add(gl2);
    if (nodes) { nodes.gl1 = gl1; nodes.gl2 = gl2; }
    return { key: key, fill: fill, env: env };
  }

  return { setup: setup };
})();
