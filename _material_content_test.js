"use strict";

const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const context = {};
vm.createContext(context);
vm.runInContext(
    fs.readFileSync(
        path.join(__dirname, "js/systems/material-content.js"), "utf8"
    ),
    context
);

const M = context.MaterialContent;
let passed = 0;

function check(ok, label) {
    if (!ok) throw new Error("FAIL: " + label);
    passed++;
    console.log("PASS: " + label);
}

function near(a, b) {
    return Math.abs(a - b) < 1e-10;
}

function rejects(fn, label) {
    let rejected = false;
    try { fn(); } catch (_) { rejected = true; }
    check(rejected, label);
}

const dry = M.create({sand:3, cement:1});
const water = M.create({water:2});
const wet = M.combine(dry, water);

check(M.mass(dry) === 4, "dry component mass");
check(M.mass(wet) === 6, "water adds mass");
check(wet.sand === 3 && wet.cement === 1 && wet.water === 2,
    "components remain distinct");
check(dry.water === undefined, "combination does not mutate source");
check(wet.recipe === undefined, "adding water does not invent a recipe");
check(Object.isFrozen(wet), "inventory is immutable");

const split = M.splitUniform(wet, 1.5);
check(near(M.mass(split.taken), 1.5), "requested sample mass");
check(near(M.mass(split.remaining), 4.5), "remaining mass");
check(near(M.mass(split.taken) + M.mass(split.remaining), 6),
    "total mass conserved");

for (const id of Object.keys(wet)) {
    check(near(split.taken[id] + split.remaining[id], wet[id]),
        "component conserved: " + id);
}

const all = M.splitUniform(wet, 6);
check(M.mass(all.remaining) === 0, "complete removal leaves empty inventory");
check(M.mass(all.taken) === 6, "complete removal preserves mass");

check(M.mass(M.create()) === 0, "empty inventory");
check(M.mass(M.splitUniform(M.create(), 0).taken) === 0,
    "empty split is valid");

for (const id of [
    "sand", "cement", "dry_plaster", "dry_putty", "dry_tile_adhesive"
]) {
    check(M.materials[id].phase === "granular",
        "registered granular material: " + id);
}

rejects(() => M.create({sand:-1}), "negative mass rejected");
rejects(() => M.create({sand:NaN}), "NaN rejected");
rejects(() => M.create({sand:Infinity}), "infinite mass rejected");
rejects(() => M.create({unknown:1}), "unknown material rejected");
rejects(() => M.splitUniform(wet, 7), "excess withdrawal rejected");
rejects(() => M.splitUniform(wet, -1), "negative withdrawal rejected");

console.log("\nRESULT: " + passed + " checks passed.");
