"use strict";
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
let passed=0;

function ck(ok,label){
    if(!ok)throw new Error("FAIL: "+label);
    passed++;console.log("PASS: "+label);
}
function near(a,b){return Math.abs(a-b)<1e-9;}

function world(kind){
    const actions=[];
    const c={console};
    c.window=c;
    c.GameData={
        rightHand:null,leftHand:null,ui:{},
        handWith(){return null;},
        addHistory(){},
        giveItemToHand(){return null;},
        freeHand(){}
    };
    c.Hooks={
        onFrame(){},
        onAction(fn){actions.push(fn);},
        onInfo(){}
    };
    const ledger={water:0,glue:0,primer:0};
    c.GameRenderer={
        heldToolMeshes:{right:null,left:null},
        interactableObjects:[],
        tapValve:{userData:{open:false}},
        growSpill(x,z,k,n){
            if(!(k in ledger))throw new Error("Unexpected kind: "+k);
            ledger[k]+=n;
        },
        makeSpill(){throw new Error("Fixed-volume puddle must not be used");},
        wakeItem(){},
        updateComOffset(){},
        updateTrayVisual(){}
    };
    vm.createContext(c);
    vm.runInContext(fs.readFileSync(
        path.join(__dirname,"js/lib/three.min.js"),"utf8"),c);

    for(const f of ["container-residue.js","bucket-drain.js"]){
        vm.runInContext(fs.readFileSync(
            path.join(__dirname,"js/systems",f),"utf8"),c);
    }

    let game=fs.readFileSync(path.join(__dirname,"js/game.js"),"utf8");
    const init="window.GameLogic.init();";
    if(game.split(init).length!==2)throw new Error("Game startup anchor missing");
    vm.runInContext(game.replace(init,""),c);

    const GL=c.GameLogic;
    GL.showHintText=function(){};
    GL.renderHeldItems=function(){};

    vm.runInContext(fs.readFileSync(
        path.join(__dirname,"js/systems/containers.js"),"utf8"),c);

    const o=new c.THREE.Group();
    o.userData={
        type:"bucket",toolName:"bucket",name:"TEST",
        volume:10,volumeUsed:4,content:kind
    };
    c.GameRenderer.interactableObjects.push(o);

    function getAction(id){
        let candidates;
        if(id==="drain"){
            c.GameData.handWith=function(name){
                return name==="bucket"?"right":null;
            };
            c.GameRenderer.heldToolMeshes.right=o;
            const sink={userData:{type:"sink"}};
            candidates=GL.getContextActionsBase(sink,sink.userData);
        }else if(id==="spillb"){
            candidates=GL.getContextActionsBase(o,o.userData);
        }else{
            candidates=actions.flatMap(fn=>fn(o,o.userData)||[]);
        }
        const action=candidates.find(a=>a.id===id);
        if(!action)throw new Error("Missing action: "+id);
        if(action.disabled)throw new Error("Disabled action: "+id);
        return action;
    }
    return {c,GL,o,ledger,getAction};
}

for(const id of ["drain","spillb","emptycont"]){
    for(const kind of ["water","glue","primer"]){
        const w=world(kind);
        const action=w.getAction(id);
        w.GL.startAction(action);
        w.GL.keys.e=true;

        for(let i=0;i<1200 && w.GL.process;i++){
            w.GL.updateProcess(1/60);
        }
        ck(!w.GL.process,id+"/"+kind+": process completes");
        ck(w.o.userData.volumeUsed===0 &&
           w.o.userData.content===null,
           id+"/"+kind+": source exactly empty");

        const received=id==="drain"
            ? (w.o.userData._sinkDrainLitres||0)
            : w.ledger[kind];
        const film=w.o.userData._waterFilmLitres||0;

        ck(near(received+film,4),id+"/"+kind+": complete balance");
        ck(near(film,kind==="water"?0.02:0),
            id+"/"+kind+": correct residue type");

        if(id==="drain"){
            ck(Object.values(w.ledger).every(n=>n===0),
                id+"/"+kind+": sink creates no floor puddle");
        }else{
            ck(Object.entries(w.ledger).every(([k,n])=>
                k===kind || n===0),
                id+"/"+kind+": receiving composition preserved");
        }
    }

    const w=world("water");
    const action=w.getAction(id);
    w.GL.startAction(action);
    w.GL.keys.e=true;
    for(let i=0;i<5;i++)w.GL.updateProcess(1/60);
    w.GL.cancelProcess();

    const received=id==="drain"
        ? (w.o.userData._sinkDrainLitres||0)
        : w.ledger.water;
    const remaining=w.o.userData.volumeUsed;
    const film=w.o.userData._waterFilmLitres||0;

    ck(!w.GL.process && remaining>0 && remaining<4,
        id+": cancellation preserves partial source");
    ck(near(remaining+film+received,4),
        id+": cancelled action conserves water");

    const snapshot=JSON.stringify({
        ud:w.o.userData,ledger:w.ledger
    });
    w.GL.updateProcess(1/60);
    ck(JSON.stringify({ud:w.o.userData,ledger:w.ledger})===snapshot,
        id+": no transfer after cancellation");
}
console.log("RESULT: "+passed+" action checks passed.");
