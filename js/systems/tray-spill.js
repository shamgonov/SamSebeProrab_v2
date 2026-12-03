/* Approximate open-container overflow; no sloshing. */
(function(root) {
"use strict";
function shape(cut) {
    return cut
        ? {x:0.143,z:0.143,bottom:0.014,top:0.22}
        : {x:0.22,z:0.145,bottom:0.05,top:0.115};
}
function retention(cut,nx,ny,nz) {
    if (![nx,ny,nz].every(Number.isFinite)) {
        throw new Error("Invalid orientation");
    }
    var length=Math.hypot(nx,ny,nz);
    if (!(length>0)) throw new Error("Zero orientation");
    nx/=length; ny/=length; nz/=length;
    if (ny>1-1e-10) return 1;
    if (ny<-1+1e-10) return 0;

    var s=shape(cut);
    var rim=ny*s.top-Math.abs(nx)*s.x-Math.abs(nz)*s.z;
    var N=48,total=0,height=s.top-s.bottom;
    for(var ix=0;ix<N;ix++) {
        var x=-s.x+2*s.x*(ix+0.5)/N;
        for(var iz=0;iz<N;iz++) {
            var z=-s.z+2*s.z*(iz+0.5)/N;
            var held;
            if(Math.abs(ny)<1e-10) {
                held=nx*x+nz*z<=rim ? height : 0;
            } else {
                var limit=(rim-nx*x-nz*z)/ny;
                held=ny>0
                    ? Math.max(0,Math.min(height,limit-s.bottom))
                    : Math.max(0,Math.min(height,s.top-limit));
            }
            total+=held/height;
        }
    }
    return Math.max(0,Math.min(1,total/(N*N)));
}
var api={retention:retention};
if(!root.Hooks || !root.THREE || !root.GameRenderer) {
    root.TraySpill=api;
    return;
}
var R=root.GameRenderer, point=new root.THREE.Vector3();
root.Hooks.onFrame(function(dt) {
    if(!Number.isFinite(dt) || dt<=0) return;
    var list=R.interactableObjects;
    for(var i=0;i<list.length;i++) {
        var o=list[i],ud=o.userData;
        if(!ud || (ud.type!=="tray" && !ud.cut) ||
            ud.isHeld || ud.isCarried || ud.isGhost) continue;

        var litres=ud.fill||0;
        ud._trayPouring=false;
        if(!(litres>0)) continue;

        o.updateMatrixWorld(true);
        var e=o.matrixWorld.elements;
        var length=Math.hypot(e[1],e[5],e[9]);
        if(!(length>0)) continue;
        var nx=e[1]/length,ny=e[5]/length,nz=e[9]/length;
        var cut=!!ud.cut;
        if(ud._traySpillNX!==nx || ud._traySpillNY!==ny ||
            ud._traySpillNZ!==nz || ud._traySpillCut!==cut) {
            ud._traySpillNX=nx; ud._traySpillNY=ny;
            ud._traySpillNZ=nz; ud._traySpillCut=cut;
            ud._trayRetention=retention(cut,nx,ny,nz);
        }
        var capacity=ud.capacity||(cut?2.5:2);
        var excess=Math.max(0,litres-capacity*ud._trayRetention);
        // Gameplay rate. Transfer even the final positive roundoff residue.
        var amount=Math.min(excess,0.8*Math.min(dt,0.1));
        if(!(amount>0)) continue;
        if(!ud.liquidType) throw new Error("Missing liquidType");

        var s=shape(cut);
        point.set(
            Math.abs(nx)<1e-10?0:(nx>0?-s.x:s.x),
            s.top,
            Math.abs(nz)<1e-10?0:(nz>0?-s.z:s.z)
        );
        o.localToWorld(point);
        R.growSpill(point.x,point.z,ud.liquidType,amount);

        ud.fill=Math.max(0,litres-amount);
        if(ud.fill===0) ud.liquidType=null;
        R.updateTrayVisual(o);
        R.wakeItem(o);
        ud._trayPouring=true;
    }
});
root.TraySpill=api;
})(typeof window!=="undefined"?window:globalThis);
