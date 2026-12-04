/* js/systems/visuals.js — уровень жидкости, капли на мокрых предметах, мусор в мешке. */
(function () {
"use strict";
var R = window.GameRenderer, D = window.GameData;
var LIQ = { water: 0xd6ecf7, glue: 0xe3bb45, primer: 0xf3f5f7 };
var ALPHA = { water: 0.30, glue: 0.86, primer: 0.72 };
function alpha(k, dirty) { var a = ALPHA[k] === undefined ? 0.7 : ALPHA[k]; return dirty ? Math.min(0.92, a + 0.2) : a; }
function col(k, dirty) { var c = new THREE.Color(LIQ[k] || 0x8899aa); if (dirty) c.multiplyScalar(0.62); return c; }
function localBox(o) {
    if (o.userData._lb) return o.userData._lb;
    var bb = new THREE.Box3();
    o.updateMatrixWorld(true);
    o.traverse(function (n) {
        if (!n.isMesh || !n.geometry || n.userData.isFX) return;
        n.updateMatrix(); n.geometry.computeBoundingBox();
        var b = n.geometry.boundingBox.clone(); b.applyMatrix4(n.matrix); bb.union(b);
    });
    if (bb.isEmpty()) bb.set(new THREE.Vector3(-0.1, -0.1, -0.1), new THREE.Vector3(0.1, 0.1, 0.1));
    o.userData._lb = bb; return bb;
}
function legacyBucketLiquid(o) {
    var ud = o.userData;
    if (!ud._liq) {
        var m = new THREE.Mesh(new THREE.CylinderGeometry(0.139, 0.121, 1, 20),
            new THREE.MeshLambertMaterial({ color: 0x4a90c2, transparent: true, opacity: 0.95 }));
        m.userData = { isFX: true }; o.add(m); ud._liq = m;
    }
    var f = Math.max(0, Math.min(1, (ud.volumeUsed || 0) / (ud.volume || 10)));
    // Hidden meshes still contribute to Box3 bounds.
    // Set safe dimensions before any visibility early return.
    var h = Math.max(0.008, f * 0.272);
    ud._liq.scale.set(1, h, 1);
    ud._liq.position.y = -0.138 + h / 2;
    var lying = ud.upright === false;
    ud._liq.visible = f > 0.004 && !lying;
    if (!ud._liq.visible) return;
    ud._liq.material.color.copy(col(ud.content, ud.dirty));
    ud._liq.material.opacity = alpha(ud.content, ud.dirty);
}

function waterSurface(o) {
    var ud=o.userData;
    if(ud._liq) ud._liq.visible=false;

    var litres=ud.volumeUsed||0;
    var mesh=ud._waterSurface;
    if(!(litres>0)) {
        if(mesh) mesh.visible=false;
        return;
    }

    // Reuse the same distribution used by physics.
    R.getCOM(o);
    var cache=ud._bucketWaterCOM;
    if(!cache || !cache.water) {
        if(mesh) mesh.visible=false;
        return;
    }

    if(!mesh) {
        var geometry=new THREE.BufferGeometry();
        geometry.setAttribute("position",
            new THREE.BufferAttribute(new Float32Array(192*3),3));
        geometry.setDrawRange(0,0);
        mesh=new THREE.Mesh(geometry,
            new THREE.MeshLambertMaterial({
                color:LIQ.water,transparent:true,
                opacity:ALPHA.water,side:THREE.DoubleSide,
                depthWrite:false
            }));
        mesh.userData={isFX:true};
        mesh.frustumCulled=false;
        o.add(mesh);
        ud._waterSurface=mesh;
    }

    if(ud._waterSurfaceKey!==cache.key) {
        o.updateWorldMatrix(true,false);
        var e=o.matrixWorld.elements;
        var length=Math.hypot(e[1],e[5],e[9]);
        var points=window.BucketWaterSurface.section(
            e[1]/length,e[5]/length,e[9]/length,cache.water.level);
        var attribute=mesh.geometry.attributes.position;
        var array=attribute.array;
        var count=0;

        for(var i=1;i<points.length-1;i++) {
            var triangle=[points[0],points[i],points[i+1]];
            for(var j=0;j<3;j++) {
                if(count>=192) throw new Error("Water surface buffer overflow");
                var p=triangle[j];
                array[count*3]=p.x;
                array[count*3+1]=p.y;
                array[count*3+2]=p.z;
                count++;
            }
        }

        // Box3 examines the full attribute, including unused vertices.
        // Keep unused entries inside the actual section.
        var fill=points.length ? points[0] : {x:0,y:0,z:0};
        for(var k=count;k<192;k++) {
            array[k*3]=fill.x;
            array[k*3+1]=fill.y;
            array[k*3+2]=fill.z;
        }

        mesh.geometry.setDrawRange(0,count);
        attribute.needsUpdate=true;
        mesh.geometry.computeVertexNormals();
        mesh.geometry.computeBoundingBox();
        mesh.geometry.computeBoundingSphere();
        ud._waterSurfaceKey=cache.key;
    }

    mesh.visible=mesh.geometry.drawRange.count>0;
    mesh.material.color.setHex(LIQ.water);
    if(ud.dirty) mesh.material.color.multiplyScalar(0.62);
    mesh.material.opacity=alpha("water",ud.dirty);
}

function bucketLiquid(o) {
    if(o.userData.content==="water" &&
        window.BucketWaterSurface &&
        window.BucketWaterDistribution &&
        window.ContentMassProperties) {
        waterSurface(o);
        return;
    }
    if(o.userData._waterSurface) o.userData._waterSurface.visible=false;
    legacyBucketLiquid(o);
}

function canGauge(o) {
    var ud = o.userData;
    if (ud.cut) return;
    if (!ud._gauge) {
        var fr = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.34, 0.006), new THREE.MeshLambertMaterial({ color: 0x22282e }));
        fr.position.set(-0.095, 0.2, 0.152); fr.userData = { isFX: true }; o.add(fr);
        var fl = new THREE.Mesh(new THREE.BoxGeometry(0.042, 1, 0.009), new THREE.MeshLambertMaterial({ color: 0xd9a441 }));
        fl.userData = { isFX: true }; o.add(fl);
        ud._gauge = fl;
    }
    var cap = ud.capacity || 5, f = Math.max(0, Math.min(1, (ud.volume || 0) / cap));
    ud._gauge.visible = f > 0.004;
    if (!ud._gauge.visible) return;
    var h = f * 0.315;
    ud._gauge.scale.set(1, h, 1);
    ud._gauge.position.set(-0.095, 0.042 + h / 2, 0.157);
    ud._gauge.material.color.copy(col(ud.content || (ud.type === "glue_can" ? "glue" : "primer"), ud.dirty));
}
function drops(o) {
    var ud = o.userData;
    if (!ud._drops) {
        var g = new THREE.SphereGeometry(0.012, 6, 5), grp = new THREE.Group();
        grp.userData = { isFX: true };
        for (var i = 0; i < 8; i++) {
            var m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0x7fc4ef, transparent: true, opacity: 0.9 }));
            m.visible = false; grp.add(m);
        }
        o.add(grp); ud._drops = grp; ud._dropSeed = [];
        var bb = localBox(o);
        for (var j = 0; j < 8; j++) ud._dropSeed.push({ s: Math.random() < 0.5 ? -1 : 1, a: Math.random(), t: Math.random(), ax: Math.random() < 0.5 });
    }
    var wet = ud.wetness || (ud._is ? ud._is.wet : 0) || 0;
    var dirt = ud._is ? ud._is.dirt : 0;
    var kind = (o.userData.toolName === "roller" && D.rollerState && D.rollerState !== "water") ? D.rollerState : "water";
    var c = dirt > 0.25 ? new THREE.Color(0x6b5a3c) : col(kind, false).lerp(new THREE.Color(0xffffff), 0.35);
    var n = Math.round(Math.min(1, wet) * 8), bb2 = localBox(o);
    for (var k = 0; k < 8; k++) {
        var m2 = ud._drops.children[k], sd = ud._dropSeed[k];
        m2.visible = k < n;
        if (!m2.visible) continue;
        sd.t += 0.0035; if (sd.t > 1) sd.t = 0;
        var y = bb2.max.y - (bb2.max.y - bb2.min.y) * sd.t;
        var x = sd.ax ? sd.s * bb2.max.x * 0.98 : (sd.a - 0.5) * (bb2.max.x - bb2.min.x) * 0.9;
        var z = sd.ax ? (sd.a - 0.5) * (bb2.max.z - bb2.min.z) * 0.9 : sd.s * bb2.max.z * 0.98;
        m2.position.set(x, y, z);
        m2.material.color.copy(c);
        m2.scale.setScalar(0.7 + wet * 0.7);
    }
}
function bagFill(o) {
    var ud = o.userData, f = Math.max(0, Math.min(1, D.trashCount / D.maxTrash));
    if (!ud._bits) {
        var grp = new THREE.Group(); grp.userData = { isFX: true };
        var cols = [0x6a3fa0, 0x8f7fbf, 0x9a9a92, 0x5c4a7a, 0xb9a7d6];
        for (var i = 0; i < 6; i++) {
            var m = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.035, 0.09), new THREE.MeshLambertMaterial({ color: cols[i % cols.length] }));
            m.position.set((Math.random() - 0.5) * 0.2, 0.3 + Math.random() * 0.07, (Math.random() - 0.5) * 0.2);
            m.rotation.set(Math.random(), Math.random(), Math.random());
            m.visible = false; grp.add(m);
        }
        o.add(grp); ud._bits = grp;
    }
    var n = Math.round(f * 6);
    for (var k = 0; k < 6; k++) ud._bits.children[k].visible = k < n;
}
window.Hooks.onFrame(function () {
    var list = R.interactableObjects;
    for (var i = 0; i < list.length; i++) {
        var o = list[i], ud = o.userData;
        if (!ud || ud.isGhost) continue;
        if (ud.type === "bucket") bucketLiquid(o);
        else if (ud.type === "glue_can" || ud.type === "primer_can") canGauge(o);
        else if (ud.type === "trashBag") bagFill(o);
        if (ud._liquidMesh) R.updateTrayVisual(o);
        if ((ud.wetness || 0) > 0.06 && ud.type !== "surface" && ud.type !== "wallpaper" && ud.type !== "spill") drops(o);
        else if (ud._drops) for (var j = 0; j < 8; j++) ud._drops.children[j].visible = false;
    }
    for (var s in R.heldToolMeshes) {
        var m = R.heldToolMeshes[s];
        if (!m) continue;
        if ((m.userData.wetness || 0) > 0.06 || (m.userData.toolName === "roller" && D.rollerCharge > 0.05)) drops(m);
        else if (m.userData._drops) for (var q = 0; q < 8; q++) m.userData._drops.children[q].visible = false;
    }
});
})();
