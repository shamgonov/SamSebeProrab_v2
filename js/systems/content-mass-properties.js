/* Combine component masses and centroids in one coordinate frame.
   Does not calculate liquid distribution, granular flow or inertia. */
(function(root) {
"use strict";

function combine(parts) {
    if (!Array.isArray(parts)) throw new Error("Parts array required");

    var total = 0;
    var x = 0, y = 0, z = 0;

    parts.forEach(function(part) {
        if (!part || !Number.isFinite(part.massKg) || part.massKg < 0) {
            throw new Error("Invalid component mass");
        }
        if (part.massKg === 0) return;

        var c = part.centroid;
        if (!c || !Number.isFinite(c.x) ||
            !Number.isFinite(c.y) || !Number.isFinite(c.z)) {
            throw new Error("Finite centroid required for positive mass");
        }

        total += part.massKg;
        x += part.massKg * c.x;
        y += part.massKg * c.y;
        z += part.massKg * c.z;

        if (![total,x,y,z].every(Number.isFinite)) {
            throw new Error("Mass property overflow");
        }
    });

    return {
        massKg: total,
        centroid: total > 0
            ? {x:x/total, y:y/total, z:z/total}
            : null
    };
}

root.ContentMassProperties = Object.freeze({combine:combine});
})(typeof window !== "undefined" ? window : globalThis);
