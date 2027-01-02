/* Cycle timing and jet rules for the coronal blood-flow model.
   Run with: node tests/flow.test.js */
'use strict';
var fs = require('fs');
var path = require('path');
var vm = require('vm');
var root = path.join(__dirname, '..');
var ctx = {
  console: console,
  Math: Math,
  navigator: { deviceMemory: 8, hardwareConcurrency: 8 },
  window: {},
  matchMedia: function () { return { matches: false }; }
};
ctx.window = ctx;
ctx.window.matchMedia = ctx.matchMedia;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'js/heartflow.js'), 'utf8'), ctx);

var failed = 0;
function ok(cond, msg) {
  if (!cond) { failed++; console.error('FAIL', msg); }
  else console.log('ok', msg);
}

var F = ctx.HeartFlow;
ok(F.paths.length >= 8, 'right and left pathways are defined');
ok(F.paths.some(function (p) { return p.id === 'svc'; }) && F.paths.some(function (p) { return p.id === 'ao'; }), 'SVC and aorta are on the circuit');

var fill = { mv: 1, tv: 1, ao: 0, pv: 0, early: 1, aoGate: 1, pvGate: 1 };
var shut = { mv: 0, tv: 0, ao: 1, pv: 1, early: 0, aoGate: 1, pvGate: 1 };
var eject = { phase: 'eject', eject: 0.9, bpm: 70, preload: 0.5, sv: 70, kick: 0 };
var diastole = { phase: 'fill', eject: 0, bpm: 70, preload: 0.5, sv: 70, kick: 0.8 };
var ivc = { phase: 'ivc', eject: 0, bpm: 70, preload: 0.5, sv: 70 };

var tv = F.paths.filter(function (p) { return p.id === 'tv'; })[0];
var ao = F.paths.filter(function (p) { return p.id === 'ao'; })[0];
ok(F.pathSpeed(tv, diastole, fill) > F.pathSpeed(tv, eject, shut), 'mitral and tricuspid flow is diastolic');
ok(F.pathSpeed(ao, eject, shut) > F.pathSpeed(ao, diastole, fill), 'aortic flow is systolic');
ok(F.pathSpeed(tv, ivc, { mv: 0, tv: 0, ao: 0, pv: 0, early: 0 }) < 0.05, 'isovolumetric contraction stops AV flow');

var mr = F.jets.filter(function (j) { return j.id === 'mr'; })[0];
var ar = F.jets.filter(function (j) { return j.id === 'ar'; })[0];
var as = F.jets.filter(function (j) { return j.id === 'as'; })[0];
var ms = F.jets.filter(function (j) { return j.id === 'ms'; })[0];
ok(F.jetOn(mr, { mur: 'mr', eject: 0.8, phase: 'eject' }, shut), 'MR jet is systolic');
ok(!F.jetOn(mr, { mur: 'mr', eject: 0, phase: 'fill' }, fill), 'MR jet stops in diastole');
ok(F.jetOn(ar, { mur: 'ar', eject: 0, phase: 'fill' }, fill), 'AR jet is diastolic');
ok(!F.jetOn(ar, { mur: 'ar', eject: 0.8, phase: 'eject' }, shut), 'AR jet stops during ejection');
ok(F.jetOn(as, { mur: 'as', eject: 0.7, phase: 'eject' }, shut), 'AS jet is systolic');
ok(F.jetOn(ms, { mur: 'ms', eject: 0, phase: 'fill' }, fill), 'MS jet is diastolic');
ok(F.jetOn(mr, { mur: 'hocm', struct: 'hcm', eject: 0.7, phase: 'eject' }, shut), 'HCM also shows the SAM mitral jet');
var vsd = F.jets.filter(function (j) { return j.id === 'vsd'; })[0];
var pda = F.jets.filter(function (j) { return j.id === 'pda'; })[0];
ok(F.jetOn(vsd, { mur: 'vsd', eject: 0.7, phase: 'eject' }, shut), 'VSD shunt is systolic');
ok(F.jetOn(pda, { mur: 'pda', eject: 0.2, phase: 'fill', stall: 0 }, fill), 'PDA shunt is continuous');
ok(!F.jetOn(pda, { mur: 'pda', eject: 0.2, phase: 'fill', stall: 0.9 }, fill), 'PDA shunt stops when the circulation stalls');
ok(F.budget() >= 140 && F.budget() <= 420, 'particle budget stays capped');

ctx.navigator.deviceMemory = 2;
ctx.window.matchMedia = function () { return { matches: true }; };
ok(F.budget() === 140, 'phones and small devices use the lower particle cap');

if (failed) {
  console.error(failed + ' failed');
  process.exit(1);
}
console.log('all flow checks passed');
