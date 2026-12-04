/* One manual bucket-drain transaction. Receiver must be synchronous. */
(function(root){
"use strict";
function step(ud,requested,receive){
    if(!ud || ud.type!=="bucket" || ud.cut)
        throw new Error("Ordinary bucket required");
    if(!Number.isFinite(requested) || requested<0 ||
        typeof receive!=="function")
        throw new Error("Invalid drain request");

    var bulk=ud.volumeUsed===undefined?0:ud.volumeUsed;
    if(!Number.isFinite(bulk) || bulk<0)
        throw new Error("Invalid bucket volume");
    var amount=Math.min(bulk,requested);
    if(!(amount>0))return {removed:0,deposited:0,retained:0};

    var kind=ud.content;
    if(!kind)throw new Error("Nonempty bucket has no content");
    var film=ud._waterFilmLitres||0;
    var retained=0;

    if(kind==="water" && root.ContainerResidue){
        var coated=root.ContainerResidue.coat(
            root.ContainerResidue.create(
                bulk,film,ud._waterFilmEvaporatedLitres||0),0.02);
        retained=Math.min(amount,Math.max(0,coated.filmLitres-film));
    }

    var deposited=amount-retained;
    // A throwing receiver leaves source accounting unchanged.
    if(deposited>0)receive(kind,deposited);

    ud.volumeUsed=bulk-amount;
    if(retained>0)ud._waterFilmLitres=film+retained;
    if(ud.volumeUsed===0)ud.content=null;
    return {removed:amount,deposited:deposited,retained:retained};
}
root.BucketDrain=Object.freeze({step:step});
})(typeof window!=="undefined"?window:globalThis);
