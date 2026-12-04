/* Bucket overflow approximation; no sloshing or mass changes. */
(function(root) {
"use strict";
var BOTTOM = -0.145, TOP = 0.15, RB = 0.13, RT = 0.16;
var SLICES = 128;

function diskFraction(t) {
    if (t <= -1) return 0;
    if (t >= 1) return 1;
    return (Math.asin(t) + Math.PI / 2 +
        t * Math.sqrt(Math.max(0, 1 - t*t))) / Math.PI;
}

function retainedFraction(upY) {
    if (!Number.isFinite(upY) || upY < -1.000001 ||
        upY > 1.000001) throw new Error("Invalid orientation");
    var a = Math.max(-1, Math.min(1, upY));
    if (a > 1 - 1e-10) return 1;
    if (a < -1 + 1e-10) return 0;
    var b = Math.sqrt(Math.max(0, 1 - a*a));
    var rim = a * TOP - b * RT;
    var kept = 0, total = 0;
    for (var i = 0; i < SLICES; i++) {
        var f = (i + 0.5) / SLICES;
        var y = BOTTOM + (TOP - BOTTOM) * f;
        var r = RB + (RT - RB) * f;
        var fraction = b < 1e-10
            ? (a*y <= rim ? 1 : 0)
            : diskFraction((rim - a*y) / (b*r));
        kept += r*r * fraction;
        total += r*r;
    }
    return Math.max(0, Math.min(1, kept / total));
}

function outflow(litres, capacity, upY, dt, rate) {
    if (!Number.isFinite(litres) || litres < 0 ||
        !Number.isFinite(capacity) || capacity <= 0 ||
        litres > capacity ||
        !Number.isFinite(dt) || dt < 0 ||
        !Number.isFinite(rate) || rate < 0) {
        throw new Error("Invalid outflow arguments");
    }
    return Math.min(
        Math.max(0, litres - capacity * retainedFraction(upY)),
        rate * dt
    );
}

if (!root.Hooks || !root.THREE || !root.GameRenderer) {
    root.BucketSpill = {retainedFraction:retainedFraction, outflow:outflow};
    return;
}

var R = root.GameRenderer;
var point = new root.THREE.Vector3();

root.Hooks.onFrame(function(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    var list = R.interactableObjects;
    for (var i = 0; i < list.length; i++) {
        var o = list[i], ud = o.userData;
        if (!ud || ud.type !== "bucket" || ud.cut ||
            ud.isHeld || ud.isCarried || ud.isGhost) continue;

        var litres = ud.volumeUsed || 0;
        ud._pouring = false;
        if (!(litres > 0)) continue;

        o.updateMatrixWorld(true);
        var e = o.matrixWorld.elements;
        var length = Math.hypot(e[4], e[5], e[6]);
        if (!(length > 0)) continue;
        var upY = Math.max(-1, Math.min(1, e[5] / length));

        if (ud._bucketSpillUpY !== upY) {
            ud._bucketSpillUpY = upY;
            ud._bucketRetained = retainedFraction(upY);
        }
        var capacity = ud.volume || 10;
        var excess = Math.max(0, litres - capacity * ud._bucketRetained);
        var amount = Math.min(excess, 1.1 * Math.min(dt, 0.1));
        if (!(amount > 0)) continue;
        if (!ud.content) throw new Error("Nonempty bucket has no content");

        var radial = Math.hypot(e[1], e[9]);
        point.set(
            radial > 1e-10 ? -RT * e[1] / radial : 0,
            TOP,
            radial > 1e-10 ? -RT * e[9] / radial : 0
        );
        o.localToWorld(point);

        var reserved = 0;
        if (ud.content === 'water' && root.ContainerResidue) {
            var coated = root.ContainerResidue.coat(
                root.ContainerResidue.create(litres,
                    ud._waterFilmLitres || 0,
                    ud._waterFilmEvaporatedLitres || 0), 0.02);
            reserved = coated.filmLitres - (ud._waterFilmLitres || 0);
        }
        var deposit = Math.max(0, amount - reserved);
        reserved = Math.min(reserved, amount);
        if (deposit > 0) {
            R.growSpill(point.x, point.z, ud.content, deposit);
        }
        ud._waterFilmLitres = (ud._waterFilmLitres || 0) + reserved;
        ud.volumeUsed = Math.max(0, litres - amount);
        if (ud.volumeUsed === 0) ud.content = null;
        if (R.updateComOffset) R.updateComOffset(o);
        R.wakeItem(o);
        ud._pouring = true;
    }
});

// Published after frame registration: legacy drain can now defer to us.
root.BucketSpill = {retainedFraction:retainedFraction, outflow:outflow};
})(typeof window !== "undefined" ? window : globalThis);
