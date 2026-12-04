/* Approximate internal water film; visual only.
   Uniform coverage, no paint residue or individual flow tracks. */
(function(root){
"use strict";
var R=root.GameRenderer,T=root.THREE;
if(!R || !T || !root.Hooks) throw new Error("Missing film visual dependencies");

function update(o){
    var u=o && o.userData;
    if(!u || u.type!=="bucket" || u.cut || u.isGhost) return;
    var amount=u._waterFilmLitres||0;
    var group=u._waterFilmVisual;

    if(!(amount>0)){
        if(group) group.visible=false;
        return;
    }

    if(!group){
        group=new T.Group();
        group.userData={isFX:true,isWaterFilm:true};

        // Inside the actual 20-sided shell, with a small inward offset.
        var wall=new T.Mesh(
            new T.CylinderGeometry(0.157,0.129,0.286,20,1,true),
            new T.MeshLambertMaterial({
                color:0x416578,
                transparent:true,
                opacity:0,
                side:T.BackSide,
                depthWrite:false
            })
        );
        wall.position.y=0.001;
        wall.userData={isFX:true,isWaterFilm:true};
        group.add(wall);

        var bottom=new T.Mesh(
            new T.CircleGeometry(0.127,20),
            new T.MeshLambertMaterial({
                color:0x416578,
                transparent:true,
                opacity:0,
                side:T.DoubleSide,
                depthWrite:false
            })
        );
        bottom.rotation.x=-Math.PI/2;
        bottom.position.y=-0.143;
        bottom.userData={isFX:true,isWaterFilm:true};
        group.add(bottom);

        o.add(group);
        u._waterFilmVisual=group;
    }

    group.visible=true;
    var opacity=0.32*Math.min(1,amount/0.02);
    for(var i=0;i<group.children.length;i++){
        group.children[i].material.opacity=opacity;
    }
}

root.Hooks.onFrame(function(){
    var list=R.interactableObjects;
    for(var i=0;i<list.length;i++) update(list[i]);

    var held=R.heldToolMeshes||{};
    var seen=[];
    for(var side in held){
        var o=held[side];
        if(o && list.indexOf(o)<0 && seen.indexOf(o)<0){
            seen.push(o);
            update(o);
        }
    }
});
})(window);
