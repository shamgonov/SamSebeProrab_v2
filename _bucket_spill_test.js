"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = __dirname;
const source = fs.readFileSync(
    path.join(root, "js/systems/bucket-spill.js"), "utf8"
);
const c = {};
vm.createContext(c);
vm.runInContext(source, c);
const M = c.BucketSpill;

let passed = 0;
function ck(ok, label) {
    if (!ok) throw new Error("FAIL: " + label);
    passed++;
    console.log("PASS: " + label);
}

ck(M.retainedFraction(1) === 1, "upright retains capacity");
ck(M.retainedFraction(-1) === 0, "inverted retains nothing");
ck(M.retainedFraction(0) < 1e-10, "sideways drains");
const slight = Math.cos(Math.PI / 18);
ck(M.outflow(4, 10, slight, 1, 1.1) === 0, "small tilt retains 4 litres");
ck(M.outflow(10, 10, slight, 1, 1.1) > 0, "full tilted bucket overflows");

let previous = 1;
for (let deg = 0; deg <= 180; deg += 5) {
    const f = M.retainedFraction(Math.cos(deg * Math.PI / 180));
    ck(f >= 0 && f <= 1 && f <= previous + 1e-8,
        "bounded monotone retention: " + deg);
    previous = f;
}

// Exercise the registered handler with real local THREE.
// The receiving spill is a ledger, not the browser's real decal.
const game = {console};
game.window = game;
vm.createContext(game);
vm.runInContext(fs.readFileSync(
    path.join(root, "js/lib/three.min.js"), "utf8"
), game);
const T = game.THREE;

let frame, received = 0, failReceiver = false;
const bucket = new T.Group();
bucket.userData = {
    type:"bucket", volume:10, volumeUsed:4, content:"water"
};

game.Hooks = {onFrame(fn) { frame = fn; }};
game.GameRenderer = {
    interactableObjects:[bucket],
    growSpill(x, z, kind, amount) {
        if (failReceiver) throw new Error("Receiver failed");
        if (kind !== "water") throw new Error("Wrong liquid kind");
        received += amount;
    },
    updateComOffset() {},
    wakeItem() {}
};
vm.runInContext(source, game);

for (let i=0; i<120; i++) frame(1/60);
ck(bucket.userData.volumeUsed === 4 && received === 0,
    "handler: upright bucket does not spill");

bucket.rotation.x = Math.PI;
for (let i=0; i<600; i++) frame(1/60);
ck(bucket.userData.volumeUsed < 1e-9,
    "handler: inverted bucket empties");
ck(Math.abs(received + bucket.userData.volumeUsed - 4) < 1e-9,
    "handler: deducted volume equals received volume");

bucket.userData.volumeUsed = 4;
bucket.userData.content = "water";
received = 0;
for (let i=0; i<30; i++) frame(1/60);
bucket.rotation.set(0,0,0);
const remaining = bucket.userData.volumeUsed;
for (let i=0; i<120; i++) frame(1/60);
ck(bucket.userData.volumeUsed === remaining && remaining < 4,
    "handler: returning upright stops spill");

bucket.rotation.x = Math.PI;
bucket.userData.isHeld = true;
frame(1/60);
ck(bucket.userData.volumeUsed === remaining, "held bucket skipped");
bucket.userData.isHeld = false;

failReceiver = true;
let rejected = false;
try { frame(1/60); } catch (_) { rejected = true; }
ck(rejected && bucket.userData.volumeUsed === remaining,
    "receiver failure does not deduct liquid");

console.log("RESULT: " + passed + " checks passed.");
