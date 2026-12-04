"use strict";
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const c={console};c.window=c;
vm.createContext(c);
function read(f){return fs.readFileSync(path.join(__dirname,f),"utf8");}
vm.runInContext(read("js/lib/three.min.js"),c);
const T=c.THREE;
let frame;
c.Hooks={onFrame(fn){frame=fn;}};

const o=new T.Group();
const wall=new T.Mesh(
    new T.CylinderGeometry(0.16,0.13,0.3,20,1,true),
    new T.MeshBasicMaterial()
);
o.add(wall);
o.userData={
    type:"bucket",volumeUsed:0,
    _waterFilmLitres:0.02,
    _sleep:{asleep:true}
};
c.GameRenderer={interactableObjects:[o],heldToolMeshes:{}};
vm.runInContext(read("js/systems/bucket-residue-visual.js"),c);

let passed=0;
function ck(ok,label){
    if(!ok) throw new Error("FAIL: "+label);
    passed++;console.log("PASS: "+label);
}

for(const angle of [0,0.3,0.8,Math.PI/2,Math.PI]){
    o.rotation.set(angle,0.23,0.17);
    o.updateWorldMatrix(true,true);
    const before=new T.Box3().setFromObject(wall);
    frame();
    o.updateWorldMatrix(true,true);
    const after=new T.Box3().setFromObject(o);
    ck(["x","y","z"].every(a=>
        after.min[a]>=before.min[a]-1e-7 &&
        after.max[a]<=before.max[a]+1e-7),
        "film does not expand AABB at "+angle);
}

const group=o.userData._waterFilmVisual;
ck(group.visible,"film visible");
const opacity=group.children[0].material.opacity;
o.userData._waterFilmLitres=0.01;
frame();
ck(group.children[0].material.opacity<opacity,"drying fades film");
for(let i=0;i<100;i++) frame();
ck(o.userData._waterFilmVisual===group,"film mesh reused");
ck(o.userData.volumeUsed===0 &&
   o.userData._waterFilmLitres===0.01 &&
   o.userData._sleep.asleep,
   "visual preserves contents and sleep");

c.GameRenderer.interactableObjects=[];
c.GameRenderer.heldToolMeshes={right:o};
group.visible=false;
frame();
ck(group.visible,"held bucket film updates");
o.userData._waterFilmLitres=0;
frame();
ck(!group.visible,"dry film hidden");

// Source-level regression for the current floor decal offsets.
// This checks placement heights, not GPU occlusion or z-fighting.
const tracks=read("js/systems/tracks.js");
const renderer=read("js/render/renderer.js");
const trackMatch=tracks.match(
    /m\.position\.set\(x,\s*([\d.eE+-]+)\s*\+\s*tracks\.length\s*\*\s*([\d.eE+-]+),\s*z\)/
);
const spillMatch=renderer.match(
    /decal\.position\.set\(x,\s*([\d.eE+-]+),\s*z\)/
);
ck(!!trackMatch && !!spillMatch,"decal height expressions found");
const maxTrack=Number(trackMatch[1])+91*Number(trackMatch[2]);
const spill=Number(spillMatch[1]);
const bucketBottom=0.15-0.145;
ck(maxTrack>0 && maxTrack<bucketBottom,
    "footprints below upright bucket bottom");
ck(spill>0 && spill<bucketBottom,
    "spill below upright bucket bottom");

console.log("RESULT: "+passed+" checks passed.");
