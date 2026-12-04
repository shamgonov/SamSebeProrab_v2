"use strict";
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const c={};
vm.createContext(c);
for(const file of [
    "js/systems/bucket-water-distribution.js",
    "js/systems/bucket-water-surface.js"
]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,file),"utf8"),c);
}
let passed=0;
function ck(ok,label) {
    if(!ok) throw new Error("FAIL: "+label);
    passed++; console.log("PASS: "+label);
}

for(const litres of [0.1,4,9]) {
    for(const degrees of [0,30,60,90,120,180]) {
        const a=degrees*Math.PI/180;
        const nx=Math.sin(a),ny=Math.cos(a),nz=0;
        const distribution=c.BucketWaterDistribution.solve(
            litres,10,nx,ny,nz);
        const polygon=c.BucketWaterSurface.section(
            nx,ny,nz,distribution.level);

        ck(polygon.length>=3,
            "surface exists: "+litres+" L / "+degrees+" deg");
        ck(polygon.every(p=>
            Math.abs(nx*p.x+ny*p.y+nz*p.z-distribution.level)<1e-9),
            "all vertices lie on horizontal world plane");

        ck(polygon.every(p=>{
            const radius=0.13+0.03*(p.y+0.145)/0.295;
            return p.y>=-0.145-1e-9 && p.y<=0.15+1e-9 &&
                Math.hypot(p.x,p.z)<=radius+1e-9;
        }),"surface remains inside cavity");

        let area2=0;
        const origin=polygon[0];
        for(let i=1;i<polygon.length-1;i++) {
            const b=polygon[i],d=polygon[i+1];
            const bx=b.x-origin.x,by=b.y-origin.y,bz=b.z-origin.z;
            const dx=d.x-origin.x,dy=d.y-origin.y,dz=d.z-origin.z;
            area2+=Math.hypot(by*dz-bz*dy,bz*dx-bx*dz,bx*dy-by*dx);
        }
        ck(area2>1e-12,"surface triangles have nonzero area");
    }
}

const diagonal=c.BucketWaterDistribution.solve(4,10,0.5,Math.SQRT1_2,0.5);
const polygon=c.BucketWaterSurface.section(
    0.5,Math.SQRT1_2,0.5,diagonal.level);
ck(polygon.length>=3 && polygon.every(p=>
    Math.abs(0.5*p.x+Math.SQRT1_2*p.y+0.5*p.z-diagonal.level)<1e-9),
    "compound tilt has planar surface");

ck(c.BucketWaterSurface.section(0,1,0,1).length===0,
    "plane outside bucket has no surface");

console.log("RESULT: "+passed+" checks passed.");
