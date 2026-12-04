/* js/systems/tracks.js — следы обуви: вода, клей, грунтовка разносятся по полу и высыхают. */
(function () {
"use strict";
var R = window.GameRenderer, GL = window.GameLogic;
var shoe = { kind: null, amount: 0 }, last = null, side = 1, tracks = [];
var NAME = { water: "Следы воды", glue: "Следы клея", primer: "Следы грунтовки" };
var COL = { water: "#c3dcec", glue: "#c99a2e", primer: "#eef1f4" };
var OPA = { water: 0.34, glue: 0.78, primer: 0.66 };
var DRY = { water: 0.0013, glue: 0.00035, primer: 0.0007 };
function soleTex(kind) {
    var S = 64, cv = document.createElement("canvas"); cv.width = S; cv.height = S * 2;
    var x = cv.getContext("2d");
    x.fillStyle = COL[kind] || "#888";
    x.beginPath();
    x.moveTo(S * 0.22, S * 0.18); x.quadraticCurveTo(S * 0.5, S * 0.02, S * 0.78, S * 0.18);
    x.lineTo(S * 0.8, S * 0.95); x.quadraticCurveTo(S * 0.5, S * 1.12, S * 0.2, S * 0.95);
    x.closePath(); x.fill();
    x.fillRect(S * 0.24, S * 1.25, S * 0.52, S * 0.6);
    x.globalCompositeOperation = "destination-out";
    for (var i = 0; i < 5; i++) x.fillRect(S * 0.24, S * (0.3 + i * 0.14), S * 0.52, S * 0.045);
    for (var j = 0; j < 3; j++) x.fillRect(S * 0.26, S * (1.34 + j * 0.17), S * 0.48, S * 0.05);
    return new THREE.CanvasTexture(cv);
}
function print(x, z, kind, amount) {
    var m = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.29),
        new THREE.MeshLambertMaterial({ map: soleTex(kind), transparent: true, opacity: 0.72, depthWrite: false }));
    m.rotation.set(-Math.PI / 2, 0, -GL.yaw + (side > 0 ? 0.07 : -0.07));
    m.position.set(x, 0.0005 + tracks.length * 0.000001, z);
    m.userData = { interactive: true, type: "spill", track: true, spillLiquid: kind,
        name: NAME[kind] || "Следы", _volume: amount, _wipe: 0, bornAt: Date.now() };
    R.scene.add(m); R.interactableObjects.push(m); tracks.push(m);
    if (tracks.length > 90) { var old = tracks.shift(); R.removeSpill(old); }
}
window.Hooks.onFrame(function (dt) {
    var cam = R.camera, i;
    if (R.spillDecals) {
        for (i = 0; i < R.spillDecals.length; i++) {
            var d = R.spillDecals[i];
            if (Math.hypot(d.position.x - cam.position.x, d.position.z - cam.position.z) > 0.42 * d.scale.x) continue;
            shoe.kind = d.userData.spillLiquid; shoe.amount = Math.min(1, shoe.amount + dt * 1.4);
            break;
        }
    }
    shoe.amount = Math.max(0, shoe.amount - dt * 0.035);
    if (shoe.amount > 0.06 && shoe.kind) {
        var p = new THREE.Vector3(cam.position.x, 0, cam.position.z);
        if (!last) last = p.clone();
        if (p.distanceTo(last) > 0.34) {
            side = -side;
            var rx = Math.cos(GL.yaw) * 0.1 * side, rz = -Math.sin(GL.yaw) * 0.1 * side;
            print(p.x + rx, p.z + rz, shoe.kind, 0.022 * shoe.amount + 0.006);
            shoe.amount = Math.max(0, shoe.amount - 0.07);
            last.copy(p);
        }
    }
    for (i = tracks.length - 1; i >= 0; i--) {
        var t = tracks[i];
        if (!t.parent) { tracks.splice(i, 1); continue; }
        t.userData._volume -= (DRY[t.userData.spillLiquid] || 0.001) * dt;
        t.scale.set(1, 1, 1);
        t.material.opacity = Math.max(0, Math.min(OPA[t.userData.spillLiquid] || 0.7, t.userData._volume / 0.028 * (OPA[t.userData.spillLiquid] || 0.7)));
        if (t.userData._volume <= 0.001) { R.removeSpill(t); tracks.splice(i, 1); }
    }
});
var od = GL.describeTarget;
GL.describeTarget = function (o, ud) {
    if (ud && ud.track) {
        var v = ud._volume || 0, r = DRY[ud.spillLiquid] || 0.001;
        var s = Math.max(0, Math.round(v / r));
        return ud.name + " · " + (v * 1000).toFixed(0) + " мл · высохнет ~" + Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2) + " · стереть тряпкой";
    }
    return od.call(this, o, ud);
};
window.Hooks.onInfo(function (o, ud) {
    if (!ud || !ud.track) return [];
    return [{ k: "Тип", v: "Отпечаток обуви" }, { k: "Состав", v: { water: "вода", glue: "клей", primer: "грунтовка" }[ud.spillLiquid] || "—" }];
});
})();
