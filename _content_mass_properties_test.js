"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const context = {};
vm.createContext(context);
vm.runInContext(fs.readFileSync(
    path.join(__dirname, "js/systems/content-mass-properties.js"), "utf8"
), context);

const M = context.ContentMassProperties;
let passed = 0;

function ck(ok, label) {
    if (!ok) throw new Error("FAIL: " + label);
    passed++;
    console.log("PASS: " + label);
}
function near(a,b) { return Math.abs(a-b) < 1e-10; }
function rejects(fn,label) {
    let rejected = false;
    try { fn(); } catch (_) { rejected = true; }
    ck(rejected,label);
}

// All masses and positions below are synthetic arithmetic fixtures.
const shell = {massKg:1, centroid:{x:0,y:0,z:0}};
const water = {massKg:4, centroid:{x:0,y:-0.1,z:0}};
const waterResult = M.combine([shell,water]);

ck(waterResult.massKg === 5, "shell plus water mass");
ck(near(waterResult.centroid.y,-0.08), "weighted water centroid");
ck(waterResult.centroid.x === 0 && waterResult.centroid.z === 0,
    "symmetric contents have no lateral shift");

const dry = [
    shell,
    {massKg:3, centroid:{x:0.1,y:-0.05,z:0}},
    {massKg:1, centroid:{x:-0.1,y:0.05,z:0}}
];
const dryResult = M.combine(dry);
ck(dryResult.massKg === 5, "dry components contribute mass");
ck(near(dryResult.centroid.x,0.04), "dry centroid weighted by mass");
ck(near(dryResult.centroid.y,-0.02), "dry vertical centroid");

const mirrored = M.combine(dry.map(p => ({
    massKg:p.massKg,
    centroid:{
        x:-p.centroid.x,
        y:p.centroid.y,
        z:p.centroid.z
    }
})));
ck(near(mirrored.centroid.x,-dryResult.centroid.x),
    "mirrored distribution mirrors COM");

const translated = M.combine(dry.map(p => ({
    massKg:p.massKg,
    centroid:{
        x:p.centroid.x+2,
        y:p.centroid.y+3,
        z:p.centroid.z-1
    }
})));
ck(near(translated.centroid.x,dryResult.centroid.x+2) &&
   near(translated.centroid.y,dryResult.centroid.y+3) &&
   near(translated.centroid.z,dryResult.centroid.z-1),
   "common translation preserved");

const scaledMass = M.combine(dry.map(p => ({
    massKg:p.massKg*7,
    centroid:p.centroid
})));
ck(near(scaledMass.centroid.x,dryResult.centroid.x) &&
   near(scaledMass.centroid.y,dryResult.centroid.y),
   "uniform mass scaling preserves COM");

const emptyContents = M.combine([shell,{massKg:0}]);
ck(emptyContents.massKg === 1 && emptyContents.centroid.y === 0,
    "empty contents return dry-shell COM");

const zero = M.combine([]);
ck(zero.massKg === 0 && zero.centroid === null,
    "zero total mass has undefined centroid, not invented origin");

const before = JSON.stringify(dry);
M.combine(dry);
ck(JSON.stringify(dry) === before, "inputs are not mutated");

rejects(() => M.combine([{massKg:-1}]), "negative mass rejected");
rejects(() => M.combine([{massKg:NaN}]), "NaN mass rejected");
rejects(() => M.combine([{massKg:1}]), "missing centroid rejected");
rejects(() => M.combine([{
    massKg:1,centroid:{x:Infinity,y:0,z:0}
}]), "infinite centroid rejected");

console.log("RESULT: " + passed + " checks passed.");
