const fs = require('fs'), { execSync } = require('child_process');
let FAIL = false; const ck = (o, m) => { console.log((o ? '✅ ЧЕК ' : '❌ ОТКАЗ ') + m); if (!o) FAIL = true; };
const W = (p, s) => { fs.writeFileSync(p, '\uFEFF' + s.trim() + '\n', 'utf8'); console.log('✅ ' + p); };

W('js/systems/visuals.js', `
/* js/systems/visuals.js — уровень жидкости, капли на мокрых предметах, мусор в мешке. */
(function () {
"use strict";
var R = window.GameRenderer, D = window.GameData;
var LIQ = { water: 0x3d7ea6, glue: 0xd9a441, primer: 0xa9c6d6 };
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
function bucketLiquid(o) {
    var ud = o.userData;
    if (!ud._liq) {
        var m = new THREE.Mesh(new THREE.CylinderGeometry(0.139, 0.121, 1, 16),
            new THREE.MeshLambertMaterial({ color: 0x3d7ea6, transparent: true, opacity: 0.92 }));
        m.userData = { isFX: true }; o.add(m); ud._liq = m;
    }
    var f = Math.max(0, Math.min(1, (ud.volumeUsed || 0) / (ud.volume || 10)));
    var lying = ud.upright === false;
    ud._liq.visible = f > 0.004 && !lying;
    if (!ud._liq.visible) return;
    var h = f * 0.272;
    ud._liq.scale.set(1, h, 1);
    ud._liq.position.y = -0.138 + h / 2;
    ud._liq.material.color.copy(col(ud.content, ud.dirty));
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
`);

W('js/systems/tracks.js', `
/* js/systems/tracks.js — следы обуви: вода, клей, грунтовка разносятся по полу и высыхают. */
(function () {
"use strict";
var R = window.GameRenderer, GL = window.GameLogic;
var shoe = { kind: null, amount: 0 }, last = null, side = 1, tracks = [];
var NAME = { water: "Следы воды", glue: "Следы клея", primer: "Следы грунтовки" };
var COL = { water: "#4a7fa5", glue: "#c3922f", primer: "#9db9c9" };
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
    m.position.set(x, 0.018 + tracks.length * 0.00002, z);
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
        t.material.opacity = Math.max(0, Math.min(0.75, t.userData._volume / 0.028 * 0.75));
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
`);

W('js/systems/containers.js', `
/* js/systems/containers.js — вытекание из лежащей тары, наполнение, разрез канистры, хранение инструментов. */
(function () {
"use strict";
var R = window.GameRenderer, D = window.GameData, GL = window.GameLogic;
var VOL = { scraper: 0.3, roller: 0.6, broom: 1.2, dustpan: 0.8, rag: 0.15, knife: 0.1, tape_measure: 0.25, wallpaper_piece: 0.4 };
var NECK = { glue_can: [0.08, 0.43, 0], primer_can: [0.08, 0.43, 0], bucket: [0, 0.15, 0] };
function isCont(ud) { return ud && (ud.type === "bucket" || ud.type === "tray" || ud.cut); }
function cap(ud) { return ud.cut ? (ud.capacity || 2.5) : (ud.type === "bucket" ? (ud.volume || 10) : (ud.capacity || 2)); }
function liq(ud) { return ud.type === "bucket" && !ud.cut ? (ud.volumeUsed || 0) : (ud.fill || 0); }
function setLiq(ud, v) { if (ud.type === "bucket" && !ud.cut) ud.volumeUsed = v; else ud.fill = v; }
function kindOf(ud) { return ud.type === "bucket" && !ud.cut ? ud.content : ud.liquidType; }
function setKind(ud, k) { if (ud.type === "bucket" && !ud.cut) ud.content = k; else ud.liquidType = k; }
function stored(ud) { if (!ud._stored) ud._stored = []; return ud._stored; }
function used(ud) { var s = stored(ud), v = liq(ud); for (var i = 0; i < s.length; i++) v += s[i].vol; return v; }
function free(ud) { return Math.max(0, cap(ud) - used(ud)); }
function held(name) { var s = D.handWith(name); return s ? { side: s, mesh: R.heldToolMeshes[s] } : null; }
function anySource() {
    var b = held("bucket"); if (b && (b.mesh.userData.volumeUsed || 0) > 0.01) return b;
    var t = held("tray"); if (t && (t.mesh.userData.fill || 0) > 0.01) return t;
    return null;
}
function neckWorld(o, ud) {
    var p = NECK[ud.type] || [0, 0.2, 0];
    return o.localToWorld(new THREE.Vector3(p[0], p[1], p[2]));
}
window.Hooks.onFrame(function (dt) {
    var list = R.interactableObjects;
    for (var i = 0; i < list.length; i++) {
        var o = list[i], ud = o.userData;
        if (!ud || ud.isHeld || ud.isCarried || ud.cut) continue;
        var isCan = ud.type === "glue_can" || ud.type === "primer_can";
        var isBucket = ud.type === "bucket";
        if (!isCan && !isBucket) continue;
        var vol = isCan ? (ud.volume || 0) : (ud.volumeUsed || 0);
        if (vol <= 0.001) { if (isCan && ud.content) ud.content = null; continue; }
        var open = isCan ? !!ud.open : true;
        var lying = ud.upright === false;
        if (!open || !lying) continue;
        o.updateMatrixWorld(true);
        var bb = new THREE.Box3().setFromObject(o);
        var capacity = isCan ? (ud.capacity || 5) : (ud.volume || 10);
        var surf = bb.min.y + (vol / capacity) * (bb.max.y - bb.min.y);
        var nk = neckWorld(o, ud);
        if (surf <= nk.y + 0.004) continue;
        var rate = isCan ? 0.42 : 1.1;
        var out = Math.min(vol, rate * dt);
        if (isCan) { ud.volume -= out; if (ud.volume <= 0.001) { ud.volume = 0; ud.content = null; } }
        else { ud.volumeUsed -= out; if (ud.volumeUsed <= 0.001) { ud.volumeUsed = 0; ud.content = null; } }
        var k = isCan ? (ud.content || (ud.type === "glue_can" ? "glue" : "primer")) : (ud.content || "water");
        R.growSpill(nk.x, nk.z, k, out);
        if (Math.random() < 0.5) R.spawnStrokeFX(nk, new THREE.Vector3(0, -1, 0), k === "water" ? "water" : "glue", 2);
        if (!ud._pouring) { ud._pouring = true; GL.showHintText((ud.name || "Тара") + " лежит открытой — вытекает"); }
    }
    for (var j = 0; j < list.length; j++) {
        var u2 = list[j].userData;
        if (!u2) continue;
        var v2 = u2.type === "glue_can" || u2.type === "primer_can" ? (u2.volume || 0) : (u2.volumeUsed || 0);
        var lying2 = u2.upright === false;
        if (v2 <= 0.001 || !lying2 || (u2.type !== "bucket" && !u2.open)) u2._pouring = false;
    }
});
function pour(srcUd, dst, rate, label) {
    var d = dst.userData;
    var kind = srcUd.type === "bucket" ? srcUd.content : srcUd.liquidType;
    var srcVol = function () { return srcUd.type === "bucket" ? (srcUd.volumeUsed || 0) : (srcUd.fill || 0); };
    var amt = Math.min(srcVol(), free(d));
    var mix = liq(d) > 0.01 && kindOf(d) && kindOf(d) !== kind;
    return { id: "fillcont", label: label, icon: "🫗",
        disabled: amt <= 0.01 || mix, reason: mix ? "Другая жидкость — сначала вылей" : (srcVol() <= 0.01 ? "Источник пуст" : "Ёмкость полна"),
        duration: Math.max(0.6, amt / rate), progress: label,
        onTick: function (dt) {
            var mv = Math.min(rate * dt, srcVol(), free(d));
            if (mv <= 0) return;
            if (srcUd.type === "bucket") { srcUd.volumeUsed -= mv; if (srcUd.volumeUsed <= 0.001) { srcUd.volumeUsed = 0; srcUd.content = null; } }
            else { srcUd.fill -= mv; if (srcUd.fill <= 0.001) { srcUd.fill = 0; srcUd.liquidType = null; } }
            setLiq(d, liq(d) + mv); setKind(d, kind);
            if (d._liquidMesh) R.updateTrayVisual(dst);
            GL.renderHeldItems();
        },
        onDone: function () { GL.showHintText("Налито: " + liq(d).toFixed(2) + " л"); GL.renderHeldItems(); } };
}
function cutCan(o, ud) {
    var newCap = Math.round((ud.capacity || 5) * 0.5 * 10) / 10;
    while (o.children.length) o.remove(o.children[0]);
    ud._cap = null; ud._gauge = null; ud._lb = null; ud._drops = null;
    var c = ud.type === "glue_can" ? 0xe8d9a8 : 0xdfe6ec;
    var mat = new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide });
    var H = 0.22, Wd = 0.3, Dp = 0.3, t = 0.014;
    var base = new THREE.Mesh(new THREE.BoxGeometry(Wd, t, Dp), mat); base.position.y = t / 2; o.add(base);
    var walls = [[Wd, H, t, 0, H / 2, Dp / 2], [Wd, H, t, 0, H / 2, -Dp / 2], [t, H, Dp, Wd / 2, H / 2, 0], [t, H, Dp, -Wd / 2, H / 2, 0]];
    for (var i = 0; i < 4; i++) { var w = walls[i]; var m = new THREE.Mesh(new THREE.BoxGeometry(w[0], w[1], w[2]), mat); m.position.set(w[3], w[4], w[5]); o.add(m); }
    var lq = new THREE.Mesh(new THREE.PlaneGeometry(Wd - 0.03, Dp - 0.03), new THREE.MeshLambertMaterial({ color: 0xd9a441, transparent: true, opacity: 0 }));
    lq.rotation.x = -Math.PI / 2; lq.position.y = 0.03; lq.userData = { isFX: true }; o.add(lq);
    ud._liquidMesh = lq;
    ud.cut = true; ud.capacity = newCap; ud.fill = 0; ud.liquidType = null;
    ud.open = true; ud.upright = true; ud.isFlat = false; ud.restY = 0; ud.volume = 0; ud.content = null;
    ud.name = "Ванночка из канистры (" + newCap + " л)";
    o.rotation.set(0, 0, 0);
    var sup = R.findSupport(o.position.x, o.position.z, o.position.y + 0.6, o, 2).y;
    o.position.y = sup;
    R.updateTrayVisual(o);
}
window.Hooks.onAction(function (o, ud) {
    if (!ud) return [];
    var out = [], src = anySource(), knife = held("knife"), tool = held("scraper") || held("roller") || held("rag") || held("knife") || held("tape_measure") || held("dustpan");
    var isCan = ud.type === "glue_can" || ud.type === "primer_can";
    if (isCan && !ud.cut) {
        if (src && src.mesh !== o) out.push(pour(src.mesh.userData, o, 0.7, "Налить в канистру из " + (src.mesh.userData.type === "bucket" ? "ведра" : "ванночки")));
        if ((ud.volume || 0) <= 0.01) out.push({ id: "cutcan", label: "Разрезать канистру → ванночка " + (Math.round((ud.capacity || 5) * 0.5 * 10) / 10) + " л", icon: "🪚",
            disabled: !knife, reason: "Нужен нож в руке", duration: 4.5, progress: "Раскрой канистры",
            onDone: function () { cutCan(o, ud); GL.showHintText("Открытая ёмкость на " + ud.capacity + " л — можно наливать и складывать инструмент"); } });
    }
    if (ud.type === "sink" && (D.handWith("glue_can") || D.handWith("primer_can"))) {
        var cs = D.handWith("glue_can") || D.handWith("primer_can"), cm = R.heldToolMeshes[cs], cu = cm.userData;
        out.push({ id: "fillcan", label: "Наполнить канистру водой", icon: "🚰",
            disabled: !(R.tapValve && R.tapValve.userData.open) || (cu.volume || 0) >= (cu.capacity || 5) - 0.01 || (cu.content && cu.content !== "water" && (cu.volume || 0) > 0.01),
            reason: !(R.tapValve && R.tapValve.userData.open) ? "Кран закрыт" : "Канистра полна или в ней другой состав",
            duration: 4.0, progress: "Наполнение канистры",
            onTick: function (dt) { cu.volume = Math.min(cu.capacity || 5, (cu.volume || 0) + 1.1 * dt); cu.content = "water"; GL.renderHeldItems(); },
            onDone: function () { GL.showHintText("Канистра: " + (cu.volume || 0).toFixed(1) + " л воды"); } });
    }
    if (isCont(ud)) {
        if (src && src.mesh !== o) out.push(pour(src.mesh.userData, o, 0.8, "Налить в ёмкость из " + (src.mesh.userData.type === "bucket" ? "ведра" : "ванночки")));
        if (tool && tool.mesh !== o) {
            var v = VOL[tool.mesh.userData.toolName] || 0.3;
            out.push({ id: "store", label: "Положить внутрь: " + (tool.mesh.userData.name || "инструмент") + " (" + v + " л)", icon: "📥",
                disabled: free(ud) < v, reason: "Не влезает — свободно " + free(ud).toFixed(2) + " л",
                run: function () {
                    var m = tool.mesh, s = tool.side;
                    if (m.userData._vm) m.scale.setScalar(m.userData._vm.base);
                    D.freeHand(s); R.heldToolMeshes[s] = null; m.userData.isHeld = false; m.userData._vmActive = false;
                    var n = stored(ud).length;
                    m.position.set((n % 2 ? 0.06 : -0.06), 0.06 + Math.floor(n / 2) * 0.05, 0);
                    m.rotation.set(0, n * 0.7, Math.PI / 2);
                    o.add(m); stored(ud).push({ mesh: m, name: m.userData.name, vol: v, key: m.userData.toolName });
                    GL.renderHeldItems(); GL.showHintText("Внутри: " + stored(ud).map(function (x) { return x.name; }).join(", "));
                } });
        }
        var st = stored(ud);
        for (var i = 0; i < st.length; i++) (function (rec, idx) {
            out.push({ id: "unstore", label: "Достать: " + rec.name, icon: "📤", run: function () {
                var side = D.giveItemToHand(rec.key);
                if (!side) { GL.showHintText("Руки заняты — освободи (Q)"); return; }
                o.remove(rec.mesh); st.splice(idx, 1);
                rec.mesh.userData.isHeld = true; R.heldToolMeshes[side] = rec.mesh;
                GL.renderHeldItems(); GL.showHintText(rec.name + " в руке");
            } });
        })(st[i], i);
        if (liq(ud) > 0.01) out.push({ id: "emptycont", label: "Вылить содержимое на пол", icon: "💧", duration: 1.6, progress: "Слив",
            onDone: function () { R.growSpill(o.position.x, o.position.z, kindOf(ud) || "water", liq(ud)); setLiq(ud, 0); setKind(ud, null); if (ud._liquidMesh) R.updateTrayVisual(o); GL.renderHeldItems(); } });
    }
    return out;
});
var od = GL.describeTarget;
GL.describeTarget = function (o, ud) {
    var s = od.call(this, o, ud);
    if (isCont(ud)) {
        var st = stored(ud);
        s += " · " + used(ud).toFixed(2) + "/" + cap(ud).toFixed(1) + " л";
        if (st.length) s += " · внутри: " + st.map(function (x) { return x.name; }).join(", ");
    }
    if ((ud.type === "glue_can" || ud.type === "primer_can") && !ud.cut && ud.upright === false && ud.open && (ud.volume || 0) > 0.01) s += " · ВЫТЕКАЕТ";
    return s;
};
window.Hooks.onInfo(function (o, ud) {
    if (!isCont(ud)) return [];
    var st = stored(ud);
    return [{ k: "Вместимость", v: cap(ud).toFixed(1) + " л" }, { k: "Занято", v: used(ud).toFixed(2) + " л (жидкость " + liq(ud).toFixed(2) + " л)" },
            { k: "Свободно", v: free(ud).toFixed(2) + " л" }, { k: "Внутри", v: st.length ? st.map(function (x) { return x.name; }).join(", ") : "пусто" },
            { k: "Назначение", v: "налив, замес, хранение инструмента" }];
});
})();
`);

let hs = fs.readFileSync('js/systems/hands.js', 'utf8').replace(/^\uFEFF/, '');
hs = hs.replace(
`function prep(o) {
    var ud = o.userData;
    if (!ud._vm) ud._vm = { base: o.scale.x || 1, yaw: 0.4, pitch: -0.22, two: mass(o) >= 8 || !!ud.twoHanded };
    if (!o.parent) R.scene.add(o);
    return ud._vm;
}`,
`function prep(o) {
    var ud = o.userData;
    if (!ud._vm) ud._vm = { base: o.scale.x || 1, yaw: 0.4, pitch: -0.22, two: false };
    ud._vm.two = !!ud.twoHanded || mass(o) >= 25;
    if (!o.parent) R.scene.add(o);
    return ud._vm;
}`);
hs = hs.replace(
`    var obj = held || (t ? t.obj : null);
    if (!obj || obj.userData.type === "surface" || obj.userData.type === "wallpaper") return;
    e.stopImmediatePropagation(); e.preventDefault();`,
`    var obj = held || (t ? t.obj : null);
    if (!obj) return;
    var FIXED = { surface: 1, wallpaper: 1, spill: 1, exit: 1, sink: 1, tap_valve: 1, glued_wallpaper: 1 };
    if (!held && FIXED[obj.userData.type]) { e.stopImmediatePropagation(); e.preventDefault(); return; }
    e.stopImmediatePropagation(); e.preventDefault();`);
fs.writeFileSync('js/systems/hands.js', '\uFEFF' + hs, 'utf8');

let h = fs.readFileSync('index.html', 'utf8').replace(/^\uFEFF/, '');
['visuals', 'tracks', 'containers'].forEach(function (n) {
  if (!h.includes('js/systems/' + n + '.js')) h = h.replace('</body>', '<script src="js/systems/' + n + '.js"></script>\n</body>');
});
fs.writeFileSync('index.html', '\uFEFF' + h, 'utf8');

let cp = fs.existsSync('PROJECT_CONTEXT.md') ? 'PROJECT_CONTEXT.md' : (fs.existsSync('docs/PROJECT_CONTEXT.md') ? 'docs/PROJECT_CONTEXT.md' : null);
if (cp) {
  let p = fs.readFileSync(cp, 'utf8').replace(/^\uFEFF/, '');
  if (!p.includes('H: жидкости и тара')) {
    const e = `### 2026-11-22 (H: жидкости, тара, следы)
- ✅ Пол, стены, лужи, следы больше не вращаются колесом
- ✅ Двуручный хват только от 25 кг — ведро + валик снова берутся в разные руки
- ✅ Видно уровень воды в ведре, шкала уровня на канистре, капли на мокрых предметах, мусор торчит из мешка
- ✅ Следы обуви: наступил в лужу/клей — разносишь по полу, легенда «Следы клея · мл · высохнет», стираются тряпкой
- ✅ Открытая канистра лёжа вытекает, пока уровень выше горловины; пустая — можно наливать что угодно
- ✅ Разрез пустой канистры ножом → открытая ванночка на половину литража
- ✅ Ёмкости имеют вместимость: жидкость + инструмент, больше не влезет; хранение и извлечение инструментов
`;
    p = /#+\s*История изменений/.test(p) ? p.replace(/(#+\s*История изменений\s*\n)/, '$1' + e) : p + '\n\n## История изменений\n' + e;
    fs.writeFileSync(cp, '\uFEFF' + p, 'utf8');
  }
}
['js/systems/visuals.js', 'js/systems/tracks.js', 'js/systems/containers.js', 'js/systems/hands.js'].forEach(f => {
  try { execSync('"' + process.execPath + '" --check "' + f + '"'); ck(true, 'node --check ' + f); } catch (e) { ck(false, f); }
});
const h2 = fs.readFileSync('index.html', 'utf8'), hs2 = fs.readFileSync('js/systems/hands.js', 'utf8');
ck(h2.includes('js/systems/containers.js'), 'index.html: модули подключены');
ck(hs2.includes('mass(o) >= 25'), 'хват: порог 25 кг');
ck(hs2.includes('FIXED'), 'колесо: статика заблокирована');
console.log(FAIL ? '\n❌ ОТКАЗ — пришли вывод.' : '\n🎉 Готово. Ctrl+Shift+R.');
console.log('Тест: ведро в левую + валик в правую — берётся. Колесо по полу/луже — не крутится. В ведре виден уровень. Наступи в лужу и пройдись — следы, наведение «Следы воды». Канистру открой, положи лёжа (F) — течёт, на полу лужа; опустела → ножом «Разрезать канистру» → ванночка 2.5 л, внутрь валик и нож, третий не влезет.');