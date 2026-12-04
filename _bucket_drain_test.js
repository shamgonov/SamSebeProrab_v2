"use strict";
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const c={};vm.createContext(c);
for(const f of ["container-residue.js","bucket-drain.js"]){
    vm.runInContext(fs.readFileSync(
        path.join(__dirname,"js/systems",f),"utf8"),c);
}
let passed=0;
function ck(ok,label){
    if(!ok)throw new Error("FAIL: "+label);
    passed++;console.log("PASS: "+label);
}
function near(a,b){return Math.abs(a-b)<1e-9;}
function bucket(kind){
    return {type:"bucket",volumeUsed:4,content:kind};
}
const M=c.BucketDrain;

const water=bucket("water");
let received=0;
for(let i=0;i<300;i++){
    M.step(water,2/60,(kind,n)=>{
        if(kind!=="water")throw new Error("Wrong kind");
        received+=n;
    });
}
ck(water.volumeUsed===0 && water.content===null,"complete drain");
ck(near(received,3.98),"water transferred excluding film");
ck(near(water._waterFilmLitres,0.02),"film retained");
ck(near(received+water._waterFilmLitres,4),"complete balance");

const partial=bucket("water");
let partialReceived=0;
for(let i=0;i<10;i++){
    M.step(partial,2/60,(kind,n)=>{partialReceived+=n;});
}
ck(partial.volumeUsed>0,"interrupted drain retains bulk");
ck(near(partial.volumeUsed+(partial._waterFilmLitres||0)+
    partialReceived,4),"interrupted balance");

// A new drain after refilling must not add another full film.
water.volumeUsed=1;water.content="water";
let second=0;
M.step(water,1,(kind,n)=>{second+=n;});
ck(near(second,1) && near(water._waterFilmLitres,0.02),
    "existing film not duplicated");

for(const kind of ["glue","primer"]){
    const o=bucket(kind);let destinationKind,amount=0;
    M.step(o,4,(k,n)=>{destinationKind=k;amount+=n;});
    ck(destinationKind===kind && amount===4,
        kind+" preserves composition and quantity");
    ck(!o._waterFilmLitres,kind+" does not create water film");
}

const failing=bucket("water");
const before=JSON.stringify(failing);
let caught=false;
try{
    M.step(failing,4,()=>{throw new Error("Receiver failed");});
}catch(_){caught=true;}
ck(caught && JSON.stringify(failing)===before,
    "receiver failure preserves source");

const sink=bucket("water");let sinkWater=0;
M.step(sink,4,(kind,n)=>{sinkWater+=n;});
ck(near(sinkWater,3.98) && near(sink._waterFilmLitres,0.02),
    "sink receives drained water excluding film");

const tiny={type:"bucket",volumeUsed:1e-14,content:"water"};
M.step(tiny,1,()=>{throw new Error("No spill expected");});
ck(tiny.volumeUsed===0 && tiny._waterFilmLitres===1e-14,
    "tiny volume retained without deletion");

console.log("RESULT: "+passed+" checks passed.");
