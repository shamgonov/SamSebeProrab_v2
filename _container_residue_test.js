"use strict";
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const c={};
vm.createContext(c);
vm.runInContext(fs.readFileSync(
    path.join(__dirname,"js/systems/container-residue.js"),"utf8"),c);
const M=c.ContainerResidue;
let passed=0;

function ck(ok,label) {
    if(!ok) throw new Error("FAIL: "+label);
    passed++;console.log("PASS: "+label);
}
function near(a,b){return Math.abs(a-b)<1e-10;}
function total(s){
    return s.bulkLitres+s.filmLitres+s.evaporatedLitres;
}
function rejects(fn,label){
    let rejected=false;
    try{fn();}catch(_){rejected=true;}
    ck(rejected,label);
}

const initial=M.create(4,0,0);
const coated=M.coat(initial,0.02);
ck(near(coated.bulkLitres,3.98),"film deducted from bulk");
ck(near(coated.filmLitres,0.02),"film receives transferred water");
ck(near(total(coated),4),"coating conserves water");
ck(initial.bulkLitres===4 && initial.filmLitres===0,
    "input state unchanged");

let state=coated;
for(let i=0;i<1000;i++) state=M.coat(state,0.02);
ck(near(state.bulkLitres,3.98) && near(state.filmLitres,0.02),
    "repeated coating does not create water");

const small=M.coat(M.create(0.005,0,0),0.02);
ck(small.bulkLitres===0 && near(small.filmLitres,0.005),
    "film cannot exceed available water");

const empty=M.coat(M.create(0,0,0),0.02);
ck(total(empty)===0,"empty bucket cannot generate film");

const dried=M.dry(coated,10,0.0002);
ck(near(dried.filmLitres,0.018),"film evaporates");
ck(dried.bulkLitres===coated.bulkLitres,"bulk not dried by film model");
ck(near(total(dried),4),"evaporation recorded in balance");
ck(near(M.waterMassKg(dried,1),3.998),
    "remaining water mass includes bulk and film");

const fullyDry=M.dry(coated,1000,0.0002);
ck(fullyDry.filmLitres===0,"film can dry completely");
ck(near(fullyDry.evaporatedLitres,0.02),"evaporated amount bounded");
ck(near(total(fullyDry),4),"complete drying preserves accounting");
ck(M.dry(coated,0,0.0002).filmLitres===0.02,
    "zero time changes nothing");

rejects(()=>M.create(-1,0,0),"negative volume rejected");
rejects(()=>M.coat(initial,NaN),"invalid film target rejected");
rejects(()=>M.dry(initial,-1,1),"negative time rejected");
rejects(()=>M.waterMassKg(initial,0),"invalid density rejected");
rejects(()=>M.dry({
    material:"paint",bulkLitres:0,filmLitres:0.02,evaporatedLitres:0
},10,0.001),"paint cannot use water evaporation model");

console.log("RESULT: "+passed+" checks passed.");
