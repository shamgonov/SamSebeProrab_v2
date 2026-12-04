"use strict";

const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");

const context={};
vm.createContext(context);
vm.runInContext(fs.readFileSync(
    path.join(__dirname,"js/systems/bucket-water-distribution.js"),
    "utf8"
),context);

const M=context.BucketWaterDistribution;
let passed=0;

function ck(ok,label) {
    if(!ok) throw new Error("FAIL: "+label);
    passed++;
    console.log("PASS: "+label);
}
function near(a,b,tolerance=1e-8) {
    return Math.abs(a-b)<tolerance;
}
function rejects(fn,label) {
    let rejected=false;
    try{fn();}catch(_){rejected=true;}
    ck(rejected,label);
}

const empty=M.solve(0,10,0,1,0);
ck(empty.centroid===null && empty.litres===0,
    "empty water has no invented centroid");

const upright=M.solve(4,10,0,1,0);
ck(near(upright.centroid.x,0) && near(upright.centroid.z,0),
    "upright distribution is centered horizontally");
ck(upright.centroid.y>-0.145 && upright.centroid.y<0,
    "four-litre upright centroid lies in lower cavity");

const angle=Math.PI/6;
const right=M.solve(4,10,Math.sin(angle),Math.cos(angle),0);
const left=M.solve(4,10,-Math.sin(angle),Math.cos(angle),0);
ck(right.centroid.x<0,
    "water shifts toward lower side in local coordinates");
ck(near(right.centroid.x,-left.centroid.x) &&
   near(right.centroid.y,left.centroid.y),
   "mirrored tilt mirrors distribution");

const otherAxis=M.solve(4,10,0,Math.cos(angle),Math.sin(angle));
ck(near(right.centroid.x,otherAxis.centroid.z) &&
   near(right.centroid.y,otherAxis.centroid.y),
   "rotational symmetry around bucket axis");

const full=M.solve(10,10,0,1,0);
const fullTilt=M.solve(10,10,Math.sin(angle),Math.cos(angle),0);
ck(near(full.centroid.x,fullTilt.centroid.x) &&
   near(full.centroid.y,fullTilt.centroid.y) &&
   near(full.centroid.z,fullTilt.centroid.z),
   "full cavity centroid is independent of gravity direction");

const inverted=M.solve(4,10,0,-1,0);
ck(inverted.litres===4 && inverted.centroid!==null,
    "ongoing inverted overflow does not erase remaining mass");
ck(inverted.centroid.y>upright.centroid.y,
    "inverted water occupies opposite end of cavity");

// Independent upright reference: integrate frustum volume analytically.
const bottom=-0.145,top=0.15,rb=0.13,rt=0.16;
const k=(rt-rb)/(top-bottom);
function volume(h) {
    return rb*rb*h+rb*k*h*h+k*k*h*h*h/3;
}
function moment(h) {
    return rb*rb*h*h/2+2*rb*k*h*h*h/3+
        k*k*h*h*h*h/4;
}
let lo=0,hi=top-bottom;
const target=volume(hi)*0.4;
for(let i=0;i<60;i++) {
    const mid=(lo+hi)/2;
    if(volume(mid)<target) lo=mid; else hi=mid;
}
const height=(lo+hi)/2;
const referenceY=bottom+moment(height)/volume(height);
ck(near(upright.centroid.y,referenceY,0.0025),
    "upright centroid matches independent frustum reference");

for(const litres of [0.1,1,4,9,10]) {
    for(const degrees of [0,30,60,90,120,180]) {
        const a=degrees*Math.PI/180;
        const result=M.solve(litres,10,Math.sin(a),Math.cos(a),0);
        const c=result.centroid;
        ck(result.litres===litres &&
           [c.x,c.y,c.z].every(Number.isFinite) &&
           c.y>=bottom-1e-8 && c.y<=top+1e-8 &&
           Math.hypot(c.x,c.z)<=0.16+1e-8,
           "finite bounded COM: "+litres+" litres / "+degrees+" degrees");
    }
}

rejects(()=>M.solve(-1,10,0,1,0),"negative volume rejected");
rejects(()=>M.solve(11,10,0,1,0),"overcapacity rejected");
rejects(()=>M.solve(4,10,0,0,0),"zero direction rejected");
rejects(()=>M.solve(4,10,NaN,1,0),"NaN rejected");


// tiny-volume continuous-column regression
for(const litres of [1e-14,1e-9,0.0001,0.001,0.01,0.1,4]) {
    const vertical=M.solve(litres,10,0,1,0);
    const slight=M.solve(litres,10,1e-6,Math.sqrt(1-1e-12),0);

    for(const result of [vertical,slight]) {
        const c=result.centroid;
        const radius=0.13+(0.16-0.13)*(c.y+0.145)/0.295;
        ck(c.y>=-0.145-1e-12 && c.y<=0.15+1e-12 &&
           Math.hypot(c.x,c.z)<=radius+1e-10,
           "COM inside cavity at tiny volume "+litres);
    }

    // Finite precision matters at 1e-14 litres: use an explicit
    // absolute floor rather than claiming exact relative accuracy.
    const tolerance=Math.max(1e-13,litres*1e-7);
    ck(Math.abs(vertical.representedLitres-litres)<=tolerance &&
       Math.abs(slight.representedLitres-litres)<=tolerance,
       "integrated volume matches requested volume "+litres);

    if(litres>=0.001) {
        ck(Math.abs(slight.centroid.x-vertical.centroid.x)<0.001 &&
           Math.abs(slight.centroid.y-vertical.centroid.y)<0.001,
           "near-vertical COM has no centimetre jump "+litres);
    }
}

for(const litres of [0.001,0.01,0.1,1,4]) {
    const result=M.solve(litres,10,0,1,0);

    let low=0,high=top-bottom;
    const wanted=volume(high)*(litres/10);
    for(let i=0;i<64;i++) {
        const mid=(low+high)/2;
        if(volume(mid)<wanted) low=mid; else high=mid;
    }
    const h=(low+high)/2;
    const expected=bottom+moment(h)/volume(h);

    ck(Math.abs(result.centroid.y-expected)<1e-8,
       "continuous upright analytic reference "+litres);
}

console.log("RESULT: "+passed+" checks passed.");
