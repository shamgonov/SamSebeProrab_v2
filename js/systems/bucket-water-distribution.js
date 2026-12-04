/* Quasi-static bucket water approximation.
   Continuous partial-height columns; sampled cross-sectional area.
   Not connected to gameplay. No sloshing or granular flow. */
(function(root) {
"use strict";

var BOTTOM=-0.145, TOP=0.15, RB=0.13, RT=0.16;
var H=TOP-BOTTOM, K=(RT-RB)/H;
var columns=[];
var RINGS=16, ANGLES=64;

// Equal-area polar samples; opposite samples preserve symmetry.
for(var ring=0;ring<RINGS;ring++) {
    var radius=Math.sqrt((ring+0.5)/RINGS);
    for(var angle=0;angle<ANGLES;angle++) {
        var theta=2*Math.PI*angle/ANGLES;
        columns.push({
            u:radius*Math.cos(theta),
            v:radius*Math.sin(theta)
        });
    }
}
var WEIGHT=Math.PI/columns.length;
var FULL= Math.PI*H*(RB*RB+RB*RT+RT*RT)/3;

function integrate(nx,ny,nz,level) {
    var volume=0,mx=0,my=0,mz=0;

    for(var i=0;i<columns.length;i++) {
        var p=columns[i];
        var lateral=nx*p.u+nz*p.v;

        // Local point: x=u*r(y), z=v*r(y).
        // Its world height is linear in y because r(y) is linear.
        var slope=ny+K*lateral;
        var constant=(RB-K*BOTTOM)*lateral;
        var lo=BOTTOM,hi=TOP;

        if(Math.abs(slope)<1e-15) {
            if(constant>level) continue;
        } else {
            var limit=(level-constant)/slope;
            if(slope>0) hi=Math.min(hi,limit);
            else lo=Math.max(lo,limit);
        }
        if(!(hi>lo)) continue;

        var h=hi-lo;
        var mid=lo+h/2;
        var r=RB+K*(mid-BOTTOM);

        // Exact polynomial integrals over this partial column.
        // Midpoint form avoids subtracting nearly equal antiderivatives.
        var meanR2=r*r+K*K*h*h/12;
        var v=WEIGHT*h*meanR2;
        var yMoment=WEIGHT*h*(
            mid*meanR2+r*K*h*h/6
        );
        var r3=WEIGHT*h*(r*r*r+r*K*K*h*h/4);

        volume+=v;
        mx+=p.u*r3;
        my+=yMoment;
        mz+=p.v*r3;
    }
    return {volume:volume,mx:mx,my:my,mz:mz};
}

function solve(litres,capacity,nx,ny,nz) {
    if(!Number.isFinite(litres) || !Number.isFinite(capacity) ||
        capacity<=0 || litres<0 || litres>capacity) {
        throw new Error("Invalid contents or capacity");
    }
    if(![nx,ny,nz].every(Number.isFinite)) {
        throw new Error("Invalid orientation");
    }
    var length=Math.hypot(nx,ny,nz);
    if(!(length>0)) throw new Error("Zero orientation");
    nx/=length; ny/=length; nz/=length;

    if(litres===0) {
        return {
            litres:0,centroid:null,level:null,
            representedLitres:0
        };
    }

    var lateral=Math.hypot(nx,nz);
    var low=Math.min(ny*BOTTOM-lateral*RB,ny*TOP-lateral*RT);
    var high=Math.max(ny*BOTTOM+lateral*RB,ny*TOP+lateral*RT);
    var target=FULL*(litres/capacity);
    var result;

    if(litres===capacity) {
        result=integrate(nx,ny,nz,high+1);
    } else {
        for(var step=0;step<72;step++) {
            var middle=low+(high-low)/2;
            if(middle===low || middle===high) break;
            var sample=integrate(nx,ny,nz,middle);
            if(sample.volume<target) low=middle;
            else high=middle;
        }

        // Choose the closest representable volume, not an arbitrary side.
        var lower=integrate(nx,ny,nz,low);
        var upper=integrate(nx,ny,nz,high);
        if(lower.volume>0 &&
            Math.abs(lower.volume-target)<Math.abs(upper.volume-target)) {
            result=lower;
            high=low;
        } else {
            result=upper;
        }
    }

    if(!(result.volume>0)) {
        throw new Error("Positive water volume below numeric resolution");
    }

    var centroid={
        x:result.mx/result.volume,
        y:result.my/result.volume,
        z:result.mz/result.volume
    };
    if(![centroid.x,centroid.y,centroid.z].every(Number.isFinite)) {
        throw new Error("Invalid calculated centroid");
    }

    return {
        litres:litres,
        centroid:centroid,
        level:high,
        representedLitres:result.volume/FULL*capacity
    };
}

root.BucketWaterDistribution=Object.freeze({solve:solve});
})(typeof window!=="undefined"?window:globalThis);
