"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = __dirname;
const context = {console};
context.window = context;
vm.createContext(context);

vm.runInContext(fs.readFileSync(
    path.join(root, "js/lib/three.min.js"), "utf8"
), context);

let renderer = fs.readFileSync(
    path.join(root, "js/render/renderer.js"), "utf8"
);
const init = "window.GameRenderer.init();";
if (renderer.split(init).length !== 2) {
    throw new Error("Cannot safely disable startup.");
}
vm.runInContext(renderer.replace(init, ""), context);
const R = context.GameRenderer;

let passed = 0;
function ck(ok, label) {
    if (!ok) throw new Error("FAIL: " + label);
    passed++;
    console.log("PASS: " + label);
}
function bucket(litres, content) {
    return {userData:{
        type:"bucket", volume:10, volumeUsed:litres, content
    }};
}

ck(R.getMass(bucket(0,null)) === 1, "empty bucket mass");
ck(R.getMass(bucket(4,"water")) === 5, "four litres mass");
ck(R.getMass(bucket(10,"water")) === 11, "full water bucket mass");

const o = bucket(4,"water");
const before = JSON.stringify(o);
R.getMass(o);
ck(JSON.stringify(o) === before, "mass query does not mutate contents");

o.userData.volumeUsed = 2;
ck(R.getMass(o) === 3, "mass follows remaining water");

o.userData.volumeUsed = 0;
o.userData.content = null;
ck(R.getMass(o) === 1, "emptying returns dry mass");

ck(R.getMass(bucket(4,"glue")) === R.MASS_TABLE.bucket,
    "glue keeps legacy mass");
ck(R.getMass({userData:{type:"primer_can"}}) ===
    R.MASS_TABLE.primer_can, "canister unchanged");
ck(R.getMass({userData:{type:"tray"}}) === 2, "tray unchanged");
ck(R.getMass(bucket(NaN,"water")) === R.MASS_TABLE.bucket,
    "invalid amount does not produce NaN mass");

console.log("RESULT: " + passed + " checks passed.");
