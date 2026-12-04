"use strict";
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const c={console}; c.window=c;
vm.createContext(c);
for(const file of [
    "js/lib/three.min.js",
    "js/systems/content-mass-properties.js",
    "js/systems/bucket-water-distribution.js"
]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,file),"utf8"),c);
}
let source=fs.readFileSync(
    path.join(__dirname,"js/render/renderer.js"),"utf8");
const init="window.GameRenderer.init();";
if(source.split(init).length!==2) throw new Error("Startup anchor missing");
vm.runInContext(source.replace(init,""),c);
const R=c.GameRenderer,T=c.THREE,M=c.BucketWaterDistribution;
let passed=0;
function ck(ok,label) {
    if(!ok) throw new Error("FAIL: "+label);
    passed++; console.log("PASS: "+label);
}
function near(a,b){return Math.abs(a-b)<1e-8;}

const o=new T.Group();
o.userData={type:"bucket",volume:10,volumeUsed:4,content:"water"};
const expected=M.solve(4,10,0,1,0).centroid;
const first=R.getCOM(o).clone();
ck(near(first.y,expected.y*4/5),"weighted shell and water COM");
ck(R.getMass(o)===5,"mass agrees with water contents");

const cached=o.userData._bucketWaterCOM;
for(let i=0;i<100;i++) R.getCOM(o);
ck(o.userData._bucketWaterCOM===cached,"unchanged calls reuse cache");

o.position.set(2,1,-1);
const moved=R.getCOM(o).clone();
ck(near(moved.x,first.x+2)&&near(moved.y,first.y+1)&&
   near(moved.z,first.z-1),"world translation");
ck(o.userData._bucketWaterCOM===cached,"translation preserves cache");

o.position.set(0,0,0);
o.rotation.z=Math.PI/6;
const right=R.getCOM(o).clone();
o.rotation.z=-Math.PI/6;
const left=R.getCOM(o).clone();
ck(near(right.x,-left.x)&&near(right.y,left.y),"mirrored tilt");

const tiltedCache=o.userData._bucketWaterCOM;
o.userData.volumeUsed=2;
R.getCOM(o);
ck(o.userData._bucketWaterCOM!==tiltedCache,"volume invalidates cache");
ck(R.getMass(o)===3,"remaining mass");

o.rotation.set(0,0,0);
o.userData.volumeUsed=1e-14;
const tiny=R.getCOM(o).clone();
ck([tiny.x,tiny.y,tiny.z].every(Number.isFinite),"tiny volume finite");

o.userData.volumeUsed=0; o.userData.content=null;
ck(R.getCOM(o).length()<1e-12 && R.getMass(o)===1,"dry shell state");

const parent=new T.Group();
parent.position.set(1,2,3); parent.rotation.y=0.4; parent.add(o);
ck(R.getCOM(o).clone().distanceTo(parent.position)<1e-10,
    "parent transform included");

o.userData.volumeUsed=4; o.userData.content="glue";
const legacy=R.getCOM(o).clone();
ck([legacy.x,legacy.y,legacy.z].every(Number.isFinite),
    "other contents retain finite legacy COM");

console.log("RESULT: "+passed+" integration checks passed.");
