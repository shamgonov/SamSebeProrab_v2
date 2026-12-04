/* Water residue accounting only.
   Pure functions; no gameplay hooks, visuals or automatic material conversion. */
(function(root) {
"use strict";

function nonnegative(value,name) {
    if(!Number.isFinite(value) || value<0) {
        throw new Error("Invalid "+name);
    }
}

function validate(state) {
    if(!state || typeof state!=="object") {
        throw new Error("Water residue state required");
    }
    nonnegative(state.bulkLitres,"bulk volume");
    nonnegative(state.filmLitres,"film volume");
    nonnegative(state.evaporatedLitres,"evaporated volume");
}

function create(bulkLitres,filmLitres,evaporatedLitres) {
    var state={
        material:"water",
        bulkLitres:bulkLitres,
        filmLitres:filmLitres,
        evaporatedLitres:evaporatedLitres
    };
    validate(state);
    return Object.freeze(state);
}

function checkWater(state) {
    validate(state);
    if(state.material!=="water") {
        throw new Error("This model supports water only");
    }
}

// Transfer from bulk to film; never create additional water.
// Does not assume which wall areas were actually contacted.
function coat(state,targetFilmLitres) {
    checkWater(state);
    nonnegative(targetFilmLitres,"target film volume");
    var moved=Math.min(
        state.bulkLitres,
        Math.max(0,targetFilmLitres-state.filmLitres)
    );
    return create(
        state.bulkLitres-moved,
        state.filmLitres+moved,
        state.evaporatedLitres
    );
}

// Evaporate only film, not bulk contents or dry material.
function dry(state,dt,litresPerSecond) {
    checkWater(state);
    nonnegative(dt,"time");
    nonnegative(litresPerSecond,"evaporation rate");
    var requested=dt*litresPerSecond;
    if(!Number.isFinite(requested)) {
        throw new Error("Evaporation arithmetic overflow");
    }
    var removed=Math.min(state.filmLitres,requested);
    return create(
        state.bulkLitres,
        state.filmLitres-removed,
        state.evaporatedLitres+removed
    );
}

function waterMassKg(state,kgPerLitre) {
    checkWater(state);
    if(!Number.isFinite(kgPerLitre) || kgPerLitre<=0) {
        throw new Error("Positive density required");
    }
    return (state.bulkLitres+state.filmLitres)*kgPerLitre;
}

root.ContainerResidue=Object.freeze({
    create:create,
    coat:coat,
    dry:dry,
    waterMassKg:waterMassKg
});
})(typeof window!=="undefined"?window:globalThis);
