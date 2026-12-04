"use strict";
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");

const c={console};
c.window=c;
vm.createContext(c);

function load(file) {
    vm.runInContext(
        fs.readFileSync(path.join(__dirname,file),"utf8"),
        c,{filename:file}
    );
}

for(const file of [
    "js/lib/three.min.js",
    "js/systems/content-mass-properties.js",
    "js/systems/bucket-water-distribution.js",
    "js/systems/bucket-water-surface.js"
]) load(file);

let renderer=fs.readFileSync(
    path.join(__dirname,"js/render/renderer.js"),"utf8");
const init="window.GameRenderer.init();";
if(renderer.split(init).length!==2) {
    throw new Error("Cannot safely disable renderer startup.");
}
vm.runInContext(renderer.replace(init,""),c);

const R=c.GameRenderer,T=c.THREE;
R.scene=new T.Scene();
R.interactableObjects=[];
c.GameData={};

const frames=[];
let wakes=0;
c.Hooks={onFrame(fn){frames.push(fn);}};
R.wakeItem=function(){wakes++;};

load("js/systems/visuals.js");

const bucket=new T.Group();
bucket.add(new T.Mesh(
    new T.CylinderGeometry(0.16,0.13,0.3,20,1,true),
    new T.MeshBasicMaterial({side:T.DoubleSide})
));
const bottom=new T.Mesh(
    new T.CircleGeometry(0.13,20),
    new T.MeshBasicMaterial({side:T.DoubleSide})
);
bottom.rotation.x=-Math.PI/2;
bottom.position.y=-0.145;
bucket.add(bottom);

bucket.userData={
    type:"bucket",volume:10,volumeUsed:4,
    content:"water",upright:true
};
R.scene.add(bucket);
R.interactableObjects.push(bucket);

let passed=0;
function ck(ok,label) {
    if(!ok) throw new Error("FAIL: "+label);
    passed++;
    console.log("PASS: "+label);
}
function tick() {
    frames.forEach(fn=>fn());
    bucket.updateWorldMatrix(true,true);
}
function box() {
    return new T.Box3().setFromObject(bucket);
}
function inside(actual,reference) {
    return ["x","y","z"].every(axis=>
        actual.min[axis]>=reference.min[axis]-1e-7 &&
        actual.max[axis]<=reference.max[axis]+1e-7
    );
}

// Water surface at different actual orientations.
for(const angle of [0,0.3,0.8,Math.PI/2,Math.PI]) {
    bucket.rotation.set(angle,0.23,0.17);
    bucket.updateWorldMatrix(true,true);

    // Measure physical shell separately, without decorative children.
    const shell=new T.Box3();
    for(const child of [bucket.children[0],bottom]) {
        shell.union(new T.Box3().setFromObject(child));
    }

    tick();
    const mesh=bucket.userData._waterSurface;
    ck(!!mesh && mesh.visible,"water visible at angle "+angle);

    let min=Infinity,max=-Infinity;
    const attribute=mesh.geometry.attributes.position;
    for(let i=0;i<mesh.geometry.drawRange.count;i++) {
        const p=new T.Vector3().fromBufferAttribute(attribute,i)
            .applyMatrix4(mesh.matrixWorld);
        min=Math.min(min,p.y);
        max=Math.max(max,p.y);
    }
    ck(max-min<1e-6,"water surface horizontal");
    ck(inside(box(),shell),"water visual stays within shell AABB");
}

const surface=bucket.userData._waterSurface;
const geometry=surface.geometry;
const version=geometry.attributes.position.version;
for(let i=0;i<100;i++) tick();

ck(bucket.userData._waterSurface===surface &&
   surface.geometry===geometry &&
   geometry.attributes.position.version===version,
   "unchanged frames reuse surface and buffer");
ck(bucket.userData.volumeUsed===4 && wakes===0,
   "visual does not change contents or wake bucket");

// Regression: water -> empty invokes the legacy visual path.
bucket.userData.volumeUsed=0;
bucket.userData.content=null;
tick();
ck(!surface.visible,"empty state hides water surface");
ck(!!bucket.userData._liq && !bucket.userData._liq.visible,
   "legacy empty liquid mesh is hidden");

bucket.rotation.set(0,0,0);
bucket.position.set(0,0.15,0);
bucket.userData.upright=true;
tick();

const emptyBox=box();
ck(Math.abs(emptyBox.min.y)<1e-6 &&
   Math.abs(emptyBox.max.y-0.3)<1e-6,
   "empty upright bucket has 0.3 m bounds, not 1 m");

// Alternate between legacy and new visuals.
bucket.userData.volumeUsed=2;
bucket.userData.content="glue";
tick();
ck(!surface.visible && bucket.userData._liq.visible,
   "glue keeps legacy visual");

bucket.userData.volumeUsed=4;
bucket.userData.content="water";
tick();
ck(surface.visible && !bucket.userData._liq.visible,
   "water restores new surface and hides legacy mesh");

bucket.userData.volumeUsed=0;
bucket.userData.content=null;
tick();
ck(Math.abs(box().min.y)<1e-6 &&
   Math.abs(box().max.y-0.3)<1e-6,
   "repeated empty transition preserves correct bounds");

ck(wakes===0,"all visual transitions avoid wakeItem");
console.log("RESULT: "+passed+" checks passed.");
