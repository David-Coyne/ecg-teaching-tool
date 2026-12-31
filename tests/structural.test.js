/* Catalogue and geometry checks for the structural conditions.
   Run with: node tests/structural.test.js */
'use strict';
var fs = require('fs');
var path = require('path');
var vm = require('vm');
var root = path.join(__dirname, '..');
var ctx = { console: console, Math: Math, window: {} };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'js/clinical.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'js/heartstruct.js'), 'utf8'), ctx);

var failed = 0;
function ok(cond, msg) {
  if (!cond) { failed++; console.error('FAIL', msg); }
  else console.log('ok', msg);
}

var ids = ['lvh', 'hcm', 'dcm', 'as', 'ar', 'mr', 'ms', 'rvh', 'effusion'];
ids.forEach(function (id) {
  var sc = ctx.STRUCTURAL[id];
  ok(!!sc, id + ' is catalogued');
  ok(sc && sc.desc && /[a-z]/.test(sc.desc), id + ' has a teaching note');
  ok(ctx.STRUCT_ECG[id], id + ' has ECG modifiers');
});
ok(ctx.STRUCTURAL.lvh.s4 && ctx.STRUCT_ECG.lvh.V5.r > 1.4 && ctx.STRUCT_ECG.lvh.V5.t < 0, 'LVH has voltage, strain and S4');
ok(ctx.STRUCT_ECG.hcm.V5.q > 2 && ctx.STRUCTURAL.hcm.murmur === 'hocm', 'HCM has deep Q waves and an outflow murmur');
ok(ctx.STRUCTURAL.dcm.ef < 35 && ctx.STRUCTURAL.dcm.s3 && ctx.STRUCT_ECG.dcm.volt < 1, 'DCM has low EF, S3 and reduced voltage');
ok(ctx.STRUCTURAL.as.murmur === 'as' && ctx.STRUCTURAL.ar.murmur === 'ar', 'AS and AR link to their murmurs');
ok(ctx.STRUCTURAL.mr.murmur === 'mr' && ctx.STRUCTURAL.ms.murmur === 'ms', 'MR and MS link to their murmurs');
ok(ctx.STRUCT_ECG.ms.II.pWide > 1.4 && ctx.STRUCT_ECG.ms.V1.pNeg, 'MS shows P mitrale');
ok(ctx.STRUCT_ECG.rvh.V1.r > 2 && ctx.STRUCT_ECG.effusion.alt && ctx.STRUCT_ECG.effusion.volt < 0.5, 'RVH and effusion ECG patterns');
ok(ctx.QUIZ_CASES.filter(function (c) { return c.struct; }).length >= 4, 'quiz includes structural cases');

var HS = ctx.HeartStruct;
function dist(a, b) { var dx = a[0] - b[0], dy = a[1] - b[1]; return Math.sqrt(dx * dx + dy * dy); }
var lvWall = [0.84, -0.42];
var lvCavity = [0.70, -0.42];
var septum = [0.16, -0.30];
var la = [0.82, 0.40];
var rvWall = [-0.78, -0.30];

HS.set(null);
ok(dist(HS.morph(lvWall[0], lvWall[1]), lvWall) < 1e-9, 'normal heart is unchanged');

HS.set('lvh');
var lvhC = HS.morph(lvCavity[0], lvCavity[1]);
ok(dist(lvhC, [0.54, -0.42]) < dist(lvCavity, [0.54, -0.42]) - 0.04, 'LVH shrinks the LV cavity');

HS.set('dcm');
var dcmC = HS.morph(lvCavity[0], lvCavity[1]);
ok(dist(dcmC, [0.54, -0.42]) > dist(lvCavity, [0.54, -0.42]) + 0.06, 'DCM dilates the LV cavity');

HS.set('hcm');
var hcmS = HS.morph(septum[0], septum[1]);
ok(hcmS[0] > septum[0] + 0.05, 'HCM bulges the septum into the LV');

HS.set('ms');
var msLa = HS.morph(la[0], la[1]);
ok(dist(msLa, [0.65, 0.40]) > dist(la, [0.65, 0.40]) + 0.03, 'MS enlarges the left atrium');

HS.set('rvh');
var rvhW = HS.morph(rvWall[0], rvWall[1]);
ok(dist(rvhW, [-0.46, -0.30]) < dist(rvWall, [-0.46, -0.30]), 'RVH thickens the RV wall inward');

HS.set('as');
ok(HS.id() === 'as', 'aortic stenosis stays selected');
HS.set('nope');
ok(HS.id() === null, 'unknown ids clear the remodel');

if (failed) {
  console.error(failed + ' failed');
  process.exit(1);
}
console.log('all structural checks passed');
