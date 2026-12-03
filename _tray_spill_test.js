"use strict";
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const source=fs.readFileSync(
    path.join(__dirname,"js/systems/tray-spill.js"),"utf8");
const pure={};
vm.createContext(pure);
vm.runInContext(source,pure);
const M=pure.TraySpill;
let passed=0;
function ck(ok,label) {
    if(!ok) throw new Error("FAIL: "+label);
    passed++; console.log("PASS: "+label);
}
for(const cut of [false,true]) {
    const label=cut?"cut can":"tray";
    ck(M.retention(cut,0,1,0)===1,label+": upright");
    ck(M.retention(cut,0,-1,0)===0,label+": inverted");
    ck(M.retention(cut,1,0,0)===0,label+": sideways");

    const a=Math.PI/9;
    for(const axis of ["x","z"]) {
        const s=Math.sin(a),c=Math.cos(a);
        const f=axis==="x"
            ? M.retention(cut,s,c,0)
            : M.retention(cut,0,c,s);
        const mirror=axis==="x"
            ? M.retention(cut,-s,c,0)
            : M.retention(cut,0,c,-s);
        ck(f>0 && f<1,label+": partial retention "+axis);
        ck(Math.abs(f-mirror)<1e-10,label+": symmetry "+axis);
    }

    const game={console};
    game.window=game;
    vm.createContext(game);
    vm.runInContext(fs.readFileSync(
        path.join(__dirname,"js/lib/three.min.js"),"utf8"),game);
    const o=new game.THREE.Group();
    o.userData={
        type:cut?"glue_can":"tray",cut,
        capacity:cut?2.5:2,fill:1,liquidType:"water"
    };
    let frame,received=0,wakes=0,reject=false;
    game.Hooks={onFrame(fn){frame=fn;}};
    game.GameRenderer={
        interactableObjects:[o],
        growSpill(x,z,kind,amount) {
            if(reject) throw new Error("Receiver failed");
            if(kind!=="water") throw new Error("Wrong kind");
            received+=amount;
        },
        updateTrayVisual(){},
        wakeItem(){wakes++;}
    };
    vm.runInContext(source,game);

    for(let i=0;i<120;i++) frame(1/60);
    ck(o.userData.fill===1 && received===0 && wakes===0,
        label+": upright does not drain or wake");

    o.rotation.x=Math.PI;
    for(let i=0;i<300;i++) frame(1/60);
    ck(o.userData.fill===0,label+": exactly empty");
    ck(o.userData.liquidType===null,label+": kind cleared");
    ck(Math.abs(received-1)<1e-9,label+": receiver conservation");

    o.userData.fill=1;
    o.userData.liquidType="water";
    received=0;
    for(let i=0;i<15;i++) frame(1/60);
    const remainder=o.userData.fill;
    o.rotation.set(0,0,0);
    for(let i=0;i<120;i++) frame(1/60);
    ck(remainder<1 && o.userData.fill===remainder,
        label+": returning upright stops drain");

    o.rotation.x=Math.PI;
    o.userData.isHeld=true;
    frame(1/60);
    ck(o.userData.fill===remainder,label+": held skipped");
    o.userData.isHeld=false;

    reject=true;
    let caught=false;
    try{frame(1/60);}catch(_){caught=true;}
    ck(caught && o.userData.fill===remainder,
        label+": failed receiver preserves contents");
    reject=false;

    o.userData.fill=1e-14;
    o.userData.liquidType="water";
    received=0;
    frame(1/60);
    ck(o.userData.fill===0 && o.userData.liquidType===null &&
        received===1e-14,label+": tiny residue transferred, not discarded");

    if(cut) {
        o.userData.cut=false;
        o.userData.volume=1;
        o.userData.open=false;
        received=0;
        frame(1/60);
        ck(o.userData.volume===1 && received===0,
            "uncut can ignored by tray handler");
    }
}
console.log("RESULT: "+passed+" checks passed.");
