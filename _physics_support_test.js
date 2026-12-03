// Isolated support regression using local THREE and renderer methods.
// No browser, WebGL, fluids or runtime system hooks are executed.

"use strict";

const fs = require("node:fs");
const vm = require("node:vm");

function createWorld() {
    let now = 0;
    const context = {
        console,
        performance: {now: () => now},
        GameData: {
            world: {roomWidth: 5, roomDepth: 4, roomHeight: 3}
        }
    };
    context.window = context;
    vm.createContext(context);

    vm.runInContext(
        fs.readFileSync("js/lib/three.min.js", "utf8"),
        context,
        {filename: "three.min.js"}
    );

    let renderer = fs.readFileSync("js/render/renderer.js", "utf8");
    const init = "window.GameRenderer.init();";
    if (renderer.split(init).length !== 2) {
        throw new Error("Cannot safely disable renderer startup.");
    }
    renderer = renderer.replace(init, "");
    vm.runInContext(renderer, context, {filename: "renderer.js"});

    const R = context.GameRenderer;
    const T = context.THREE;
    if (!R || !T) throw new Error("Renderer or THREE missing.");

    R.scene = new T.Scene();
    R.interactableObjects = [];
    R.camera = new T.PerspectiveCamera();
    R.furnitureColliders = [];

    function tick(frames) {
        for (let i = 0; i < frames; i++) {
            now += 1000 / 60;

            // Same physical order as the supplied GameLogic.loop.
            R.scene.updateMatrixWorld(true);
            R.applyGravityToTools(1 / 60);
            R.applyTipping();
            R.separateItems();
            R.clampAllItems();
            R.scene.updateMatrixWorld(true);
        }
    }

    function support() {
        const o = new T.Mesh(
            new T.BoxGeometry(0.5, 0.5, 0.5),
            new T.MeshBasicMaterial()
        );
        o.position.set(0, 0.25, 0);
        o.userData = {
            type: "testCube",
            interactive: true,
            restY: 0.25,
            velocity: new T.Vector3()
        };
        R.scene.add(o);
        R.interactableObjects.push(o);
        return o;
    }

    function can(lying, z) {
        const o = R.addCanister(
            0, z, "primer_can", "ISOLATED_CAN",
            0xffffff, 0x222222
        );
        o.userData.volume = 0;
        o.userData.capacity = 5;
        o.userData.open = false;
        o.userData.upright = !lying;
        o.rotation.set(lying ? Math.PI / 2 : 0, 0, 0);
        o.position.set(0, 0, z);
        o.updateMatrixWorld(true);
        const box = new T.Box3().setFromObject(o);
        o.position.y += 0.5 - box.min.y;
        o.updateMatrixWorld(true);
        R.wakeItem(o);
        return o;
    }

    function snapshot(o) {
        const b = new T.Box3().setFromObject(o);
        return {
            position: o.position.toArray(),
            quaternion: o.quaternion.toArray(),
            bottom: b.min.y,
            top: b.max.y,
            asleep: !!(o.userData._sleep && o.userData._sleep.asleep),
            activeTip: !!o.userData._tip,
            starts: (o.userData._tipAxes || []).length
        };
    }

    return {R, T, tick, support, can, snapshot};
}

let failures = 0;
function check(ok, label, details) {
    console.log((ok ? "PASS " : "FAIL ") + label);
    if (details) console.log(JSON.stringify(details));
    if (!ok) failures++;
}

function run(label, fn) {
    console.log("\n=== " + label + " ===");
    try {
        fn(createWorld());
    } catch (error) {
        failures++;
        console.error("ERROR " + label + ": " + error.stack);
    }
}

run("A: centered upright can stays supported", w => {
    w.support();
    const o = w.can(false, 0);
    w.tick(360);
    const s = w.snapshot(o);
    check(
        Math.abs(s.bottom - 0.5) < 0.005 &&
        s.asleep && !s.activeTip,
        "centered can remains on support and sleeps",
        s
    );
});

for (const lying of [false, true]) {
    run(lying ? "C: lying overhang" : "B: upright overhang", w => {
        w.support();

        // Lying case: origin over support; measured body offset is +Z.
        // Upright case: origin beyond the support edge.
        const o = w.can(lying, lying ? 0.20 : 0.34);
        const before = w.snapshot(o);

        if (lying) {
            w.R.scene.updateMatrixWorld(true);
            const box = new w.T.Box3().setFromObject(o);
            const sup = w.R.findSupport(
                o.position.x, o.position.z,
                box.max.y, o, 2, box.min.y + 0.02
            );
            const patch = w.R.getContactPatch(o, sup.y, sup);
            const c = w.R.getCOM(o);
            const cm = {x:c.x, y:c.y, z:c.z};
            const edge = patch.length >= 3
                ? w.R.hullEdgeDist(cm.x, cm.z, patch) : null;

            const validSetup = !sup.isFloor &&
                patch.length >= 3 && edge < -0.01;

            check(validSetup,
                "precondition: real support, COM outside contact patch",
                {com:cm, supportY:sup.y, edge, patch}
            );
            if (!validSetup) return;
        }

        w.tick(600);
        const settled = w.snapshot(o);
        const position = o.position.clone();
        const quaternion = o.quaternion.clone();
        const starts = settled.starts;

        w.tick(180);
        const after = w.snapshot(o);

        check(
            after.bottom < 0.1 && after.bottom >= -0.005,
            "overhanging can reaches floor without penetration",
            {before, after}
        );
        check(
            after.asleep && !after.activeTip &&
            after.starts === starts &&
            o.position.distanceTo(position) < 1e-4 &&
            1 - Math.abs(o.quaternion.dot(quaternion)) < 1e-6,
            "motion finishes; no new tipping during observation",
            {settled, after}
        );
    });
}

run("D: sleeping can loses support", w => {
    const base = w.support();
    const o = w.can(false, 0);

    w.tick(360);
    const before = w.snapshot(o);
    check(before.asleep, "precondition: can sleeps on support", before);

    w.R.scene.remove(base);
    const index = w.R.interactableObjects.indexOf(base);
    if (index >= 0) w.R.interactableObjects.splice(index, 1);

    // Deliberately do not wake the can: the system must detect loss.
    w.tick(360);
    const after = w.snapshot(o);

    check(
        after.bottom < 0.005 && after.bottom >= -0.005,
        "can detects removed support and falls to floor",
        after
    );
    const lateral = Math.hypot(
        after.position[0] - before.position[0],
        after.position[2] - before.position[2]
    );
    const dot = after.quaternion.reduce((sum, value, i) =>
        sum + value * before.quaternion[i], 0);
    check(
        lateral < 1e-4 && 1 - Math.abs(dot) < 1e-6 &&
        after.starts === before.starts && after.asleep &&
        !after.activeTip,
        "unsupported centered can falls without invented rotation",
        {lateral, quaternionDot:dot, before, after}
    );
});


for (const z of [-0.20, 0, 0.03, 0.08, 0.20]) {
    run("E: lying can position z=" + z, w => {
        w.support();
        const o = w.can(true, z);
        w.R.scene.updateMatrixWorld(true);

        const box = new w.T.Box3().setFromObject(o);
        const sup = w.R.findSupport(
            o.position.x, o.position.z,
            box.max.y, o, 2, box.min.y + 0.02
        );
        const patch = w.R.getContactPatch(o, sup.y, sup);
        const c = w.R.getCOM(o);
        const cm = {x:c.x, y:c.y, z:c.z};
        const edge = patch.length >= 3
            ? w.R.hullEdgeDist(cm.x, cm.z, patch) : null;

        const setupOK = !sup.isFloor && edge !== null &&
            Math.abs(edge) >= 0.005;
        check(setupOK, "valid contact setup", {z, edge});
        if (!setupOK) return;

        const initial = w.snapshot(o);
        const shouldFall = edge < 0;

        w.tick(600);
        const settled = w.snapshot(o);
        const p = o.position.clone();
        const q = o.quaternion.clone();

        w.tick(180);
        const after = w.snapshot(o);

        const stopped = after.asleep && !after.activeTip &&
            after.starts === settled.starts &&
            o.position.distanceTo(p) < 1e-4 &&
            1 - Math.abs(o.quaternion.dot(q)) < 1e-6;

        const outcome = shouldFall
            ? after.bottom >= -0.005 && after.bottom < 0.1 &&
              after.starts > 0
            : Math.abs(after.bottom - 0.5) < 0.005 &&
              after.starts === 0 &&
              Math.hypot(
                  after.position[0] - initial.position[0],
                  after.position[2] - initial.position[2]
              ) < 1e-4;

        check(outcome, "correct support/fall outcome",
            {z, edge, shouldFall, after});
        check(stopped, "motion settles without repeated tipping",
            {settled, after});
    });
}

console.log("\nRESULT: " + failures + " failed checks/errors");
process.exitCode = failures ? 1 : 0;
