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
    room.add(new THREE.Mesh(new THREE.BoxGeometry(30, 30, 30), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.035, 0.04, 0.055), side: THREE.BackSide })));
    panel(room, new THREE.Color(9, 8.2, 7.2), 7, 5, [-6, 8, 8]);
    panel(room, new THREE.Color(2.4, 3.0, 4.2), 5, 9, [11, 1, 5]);
    panel(room, new THREE.Color(3.2, 3.4, 4.0), 12, 3, [0, 6, -11]);
    panel(room, new THREE.Color(1.6, 1.0, 0.9), 10, 4, [0, -10, 3]);
    var gen = new THREE.PMREMGenerator(renderer);
    var env = gen.fromScene(room, 0.03).texture;
    gen.dispose();
    return env;
  }

  function setup(scene, renderer, nodes) {
    var env = null;
    try { env = reflections(renderer); } catch (e) { env = null; }
    if (env) scene.environment = env;

    scene.add(new THREE.HemisphereLight(0xfff1ea, 0x2a1418, env ? 0.26 : 0.42));

    var key = new THREE.DirectionalLight(0xffecd8, 0.86);
    key.position.set(-2.0, 3.0, 3.6);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    var cam = key.shadow.camera;
    cam.left = -2.5; cam.right = 2.5; cam.top = 2.7; cam.bottom = -2.7; cam.near = 0.5; cam.far = 12;
    key.shadow.bias = -0.0012;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 3;
    scene.add(key);

    var fill = new THREE.DirectionalLight(0xbfd0f4, 0.26);
    fill.position.set(3.0, 0.2, 2.2);
    scene.add(fill);
    /* Warm bounce from below, as if the wet tissue were lit by the table. */
    var bounce = new THREE.DirectionalLight(0xffc4ae, 0.16);
    bounce.position.set(0.3, -2.6, 1.8);
    scene.add(bounce);

    /* Two rims, behind and to either side, so both borders of the heart catch an edge of light. */
    var rimL = new THREE.DirectionalLight(0xdfe8ff, 0.62);
    rimL.position.set(-3.2, 1.4, -2.6);
    scene.add(rimL);
    var rimR = new THREE.DirectionalLight(0xffd8c8, 0.4);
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
