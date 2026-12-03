/* Material inventory by mass. No physics or automatic recipes. */
(function (root) {
"use strict";

var materials = Object.freeze({
    water: Object.freeze({ phase: "liquid" }),
    glue: Object.freeze({ phase: "liquid" }),
    primer: Object.freeze({ phase: "liquid" }),
    sand: Object.freeze({ phase: "granular" }),
    cement: Object.freeze({ phase: "granular" }),
    dry_plaster: Object.freeze({ phase: "granular" }),
    dry_putty: Object.freeze({ phase: "granular" }),
    dry_tile_adhesive: Object.freeze({ phase: "granular" })
});

function validate(entries) {
    if (!entries || typeof entries !== "object" || Array.isArray(entries)) {
        throw new Error("Component map required");
    }
    Object.keys(entries).forEach(function (id) {
        if (!Object.prototype.hasOwnProperty.call(materials, id)) {
            throw new Error("Unknown material: " + id);
        }
        if (!Number.isFinite(entries[id]) || entries[id] < 0) {
            throw new Error("Invalid mass for " + id);
        }
    });
}

function create(entries) {
    entries = entries === undefined ? {} : entries;
    validate(entries);
    var result = Object.create(null);
    Object.keys(entries).forEach(function (id) {
        if (entries[id] > 0) result[id] = entries[id];
    });
    return Object.freeze(result);
}

function mass(entries) {
    validate(entries);
    return Object.keys(entries).reduce(function (sum, id) {
        return sum + entries[id];
    }, 0);
}

function combine(a, b) {
    validate(a);
    validate(b);
    var result = Object.assign(Object.create(null), a);
    Object.keys(b).forEach(function (id) {
        result[id] = (result[id] || 0) + b[id];
    });
    return create(result);
}

/*
 * Accounting split only.
 * Assumes a representative sample of uniformly mixed contents.
 * It does not simulate settling, segregation, pouring or chemical reactions.
 */
function splitUniform(entries, requestedKg) {
    var total = mass(entries);
    if (!Number.isFinite(requestedKg) ||
        requestedKg < 0 || requestedKg > total) {
        throw new Error("Requested mass outside available amount");
    }

    var taken = Object.create(null);
    var remaining = Object.create(null);
    var fraction = total > 0 ? requestedKg / total : 0;

    Object.keys(entries).forEach(function (id) {
        taken[id] = entries[id] * fraction;
        remaining[id] = entries[id] - taken[id];
    });

    return Object.freeze({
        taken: create(taken),
        remaining: create(remaining)
    });
}

root.MaterialContent = Object.freeze({
    materials: materials,
    create: create,
    mass: mass,
    combine: combine,
    splitUniform: splitUniform
});
})(typeof window !== "undefined" ? window : globalThis);
