/* Shared container state. Pure model; no frame hooks or renderer patches. */
(function (root) {
"use strict";

function layout(ud) {
    if (!ud) throw new Error("Container data required");

    if (ud.cut || ud.type === "tray") {
        return {
            amount: "fill",
            kind: "liquidType",
            capacity: ud.capacity
        };
    }

    if (ud.type === "bucket") {
        return {
            amount: "volumeUsed",
            kind: "content",
            capacity: ud.volume
        };
    }

    if (ud.type === "glue_can" || ud.type === "primer_can") {
        return {
            amount: "volume",
            kind: "content",
            capacity: ud.capacity === undefined ? 5 : ud.capacity
        };
    }

    throw new Error("Unsupported container: " + ud.type);
}

function capacity(ud) {
    var value = layout(ud).capacity;
    if (!Number.isFinite(value) || value <= 0) {
        throw new Error("Invalid container capacity");
    }
    return value;
}

function amount(ud) {
    var key = layout(ud).amount;
    var value = ud[key] === undefined ? 0 : ud[key];

    if (!Number.isFinite(value) || value < 0 ||
        value > capacity(ud) + 1e-9) {
        throw new Error("Invalid liquid amount");
    }
    return value;
}

function kind(ud) {
    var map = layout(ud);
    if (amount(ud) === 0) return null;
    if (ud[map.kind]) return ud[map.kind];

    // Legacy uncut canisters initially omit content.
    if (!ud.cut && ud.type === "glue_can") return "glue";
    if (!ud.cut && ud.type === "primer_can") return "primer";

    throw new Error("Nonempty container has no liquid kind");
}

function setAmount(ud, litres, liquidKind) {
    var map = layout(ud);

    if (!Number.isFinite(litres) || litres < 0 ||
        litres > capacity(ud)) {
        throw new Error("Amount outside container capacity");
    }
    if (litres > 0 &&
        (typeof liquidKind !== "string" || !liquidKind.length)) {
        throw new Error("Liquid kind required");
    }

    ud[map.amount] = litres;
    ud[map.kind] = litres > 0 ? liquidKind : null;
}

function mass(ud, dryMassKg, densitiesKgPerLitre) {
    if (!Number.isFinite(dryMassKg) || dryMassKg <= 0) {
        throw new Error("Explicit positive dry mass required");
    }

    var litres = amount(ud);
    if (litres === 0) return dryMassKg;

    var liquidKind = kind(ud);
    var density = densitiesKgPerLitre &&
        densitiesKgPerLitre[liquidKind];

    if (!Number.isFinite(density) || density <= 0) {
        throw new Error("Explicit liquid density required: " + liquidKind);
    }

    return dryMassKg + litres * density;
}

root.ContainerModel = {
    capacity: capacity,
    amount: amount,
    kind: kind,
    setAmount: setAmount,
    mass: mass
};
})(typeof window !== "undefined" ? window : globalThis);
