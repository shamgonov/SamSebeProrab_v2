"use strict";
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const c={console};c.window=c;
vm.createContext(c);
function load(f){vm.runInContext(
    fs.readFileSync(path.join(__dirname,f),"utf8"),c,{filename:f});}
for(const f of [
    "js/lib/three.min.js",
    "js/systems/content-mass-properties.js",
    "js/systems/bucket-water-distribution.js",
    "js/systems/container-residue.js"
]) load(f);

let renderer=fs.readFileSync(path.join(__dirname,"js/render/renderer.js"),"utf8");
const init="window.GameRenderer.init();";
if(renderer.split(init).length!==2)throw new Error("Startup anchor missing");
vm.runInContext(renderer.replace(init,""),c);
const R=c.GameRenderer,T=c.THREE;
let passed=0;
function ck(ok,label){
    if(!ok)throw new Error("FAIL: "+label);
    passed++;console.log("PASS: "+label);
}
function near(a,b){return Math.abs(a-b)<1e-9;}

const hooks=[];
c.Hooks={onFrame(fn){hooks.push(fn);}};
R.interactableObjects=[];R.heldToolMeshes={};
let received=0,reject=false;
R.growSpill=function(x,z,kind,n){
    if(reject)throw new Error("Receiver failed");
    if(kind!=="water")throw new Error("Wrong kind");
    received+=n;
};
R.updateComOffset=function(){};
R.wakeItem=function(){};

load("js/systems/bucket-spill.js");
load("js/systems/bucket-residue.js");

const o=new T.Group();
o.userData={type:"bucket",volume:10,volumeUsed:4,content:"water"};
R.interactableObjects.push(o);
const spill=hooks[0],dry=hooks[1];

for(let i=0;i<120;i++){spill(1/60);dry(1/60);}
ck(o.userData.volumeUsed===4 && !o.userData._waterFilmLitres,
    "upright standing water does not create film");

o.rotation.x=Math.PI;
for(let i=0;i<600;i++)spill(1/60);
ck(o.userData.volumeUsed===0,"bulk empties");
ck(near(o.userData._waterFilmLitres,0.02),"film retained");
ck(near(received,3.98),"spill excludes retained film");
ck(near(received+o.userData._waterFilmLitres,4),"drain balance");
ck(near(R.getMass(o),1.02),"mass includes remaining film");
ck(R.getCOM(o).clone().length()<1e-9,
    "film-only COM uses explicit shell-origin approximation");

const oldMass=R.getMass(o);
dry(10);
ck(near(o.userData._waterFilmLitres,0.018),"film dries");
ck(R.getMass(o)<oldMass,"evaporation reduces mass");
ck(near(received+o.userData._waterFilmLitres+
    o.userData._waterFilmEvaporatedLitres,4),"evaporation balance");

R.interactableObjects=[];
R.heldToolMeshes={right:o,left:o};
dry(10);
ck(near(o.userData._waterFilmLitres,0.016),
    "held film dries exactly once despite duplicate references");

o.userData.volumeUsed=1;o.userData.content="water";
const film=o.userData._waterFilmLitres;
dry(10);
ck(o.userData._waterFilmLitres===film,
    "film drying paused while bulk remains");

R.interactableObjects=[o];R.heldToolMeshes={};
reject=true;
const before=JSON.stringify(o.userData);
let caught=false;
try{spill(1/60);}catch(_){caught=true;}
ck(caught && JSON.stringify(o.userData)===before,
    "failed receiver preserves water accounting");

console.log("RESULT: "+passed+" integration checks passed.");
