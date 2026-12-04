/* Water film drying. Explicit gameplay rate; no paint/granular drying. */
(function(root){
"use strict";
if(!root.Hooks || !root.ContainerResidue || !root.GameRenderer) {
    throw new Error("Bucket residue dependencies missing");
}
var R=root.GameRenderer;
function dry(o,dt) {
    var u=o && o.userData;
    if(!u || u.type!=="bucket" || u.cut ||
        !((u._waterFilmLitres||0)>0) ||
        (u.volumeUsed||0)>0) return;

    var state=root.ContainerResidue.dry(
        root.ContainerResidue.create(
            0,u._waterFilmLitres,u._waterFilmEvaporatedLitres||0),
        dt,0.0002);
    u._waterFilmLitres=state.filmLitres;
    u._waterFilmEvaporatedLitres=state.evaporatedLitres;
    // Do not wake a resting object every frame for a tiny drying change.
    // COM cache includes film volume and updates on its next query.
}
root.Hooks.onFrame(function(dt){
    if(!Number.isFinite(dt) || dt<=0) return;
    var list=R.interactableObjects;
    for(var i=0;i<list.length;i++) dry(list[i],dt);

    var held=R.heldToolMeshes||{};
    var seen=[];
    for(var side in held) {
        var o=held[side];
        if(o && list.indexOf(o)<0 && seen.indexOf(o)<0) {
            seen.push(o);
            dry(o,dt);
        }
    }
});
})(window);
