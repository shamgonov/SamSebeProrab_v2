/* js/systems/containers.js — вытекание из лежащей тары, наполнение, разрез канистры, хранение инструментов. */
(function () {
"use strict";
var R = window.GameRenderer, D = window.GameData, GL = window.GameLogic;
var VOL = { scraper: 0.3, roller: 0.6, broom: 1.2, dustpan: 0.8, rag: 0.15, knife: 0.1, tape_measure: 0.25, wallpaper_piece: 0.4 };
var NECK = { glue_can: [0.08, 0.43, 0], primer_can: [0.08, 0.43, 0], bucket: [0, 0.15, 0] };
function isCont(ud) { return ud && (ud.type === "bucket" || ud.type === "tray" || ud.cut); }
function cap(ud) { return ud.cut ? (ud.capacity || 2.5) : (ud.type === "bucket" ? (ud.volume || 10) : (ud.capacity || 2)); }
function liq(ud) { return ud.type === "bucket" && !ud.cut ? (ud.volumeUsed || 0) : (ud.fill || 0); }
function setLiq(ud, v) {
    if (ud.type === "bucket" && !ud.cut) ud.volumeUsed = v; else ud.fill = v;
    // изменение объёма меняет ЦМ — будим предмет и пересчитываем смещение ЦМ
    var list = R.interactableObjects;
    for (var i = 0; i < list.length; i++) {
        if (list[i].userData === ud) {
            if (R.updateComOffset) R.updateComOffset(list[i]);
            R.wakeItem(list[i]);
            break;
        }
    }
}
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
// Пул: 495 vec3/100 кадров из isLying + neckWorld + Box3
var _cUp = new THREE.Vector3(0, 1, 0), _cNeck = new THREE.Vector3(), _cBox = new THREE.Box3(), _cDown = new THREE.Vector3(0, -1, 0);
function isLying(o) { var up = _cUp.set(0, 1, 0).applyQuaternion(o.quaternion); return Math.abs(up.y) < 0.6; }
function neckWorld(o, ud) {
    var p = NECK[ud.type] || [0, 0.2, 0];
    return o.localToWorld(_cNeck.set(p[0], p[1], p[2]));
}
window.Hooks.onFrame(function (dt) {
    var list = R.interactableObjects;
    for (var i = 0; i < list.length; i++) {
        var o = list[i], ud = o.userData;
        if (!ud || ud.isHeld || ud.isCarried || ud.cut) continue;
        var isCan = ud.type === "glue_can" || ud.type === "primer_can";
        var isBucket = ud.type === "bucket" && !window.BucketSpill;
        if (!isCan && !isBucket) continue;
        var vol = isCan ? (ud.volume || 0) : (ud.volumeUsed || 0);
        if (vol <= 0.001) { if (isCan && ud.content) ud.content = null; continue; }
        var open = isCan ? !!ud.open : true;
        var lying = isLying(o);
        if (!open || !lying) continue;
        o.updateMatrixWorld(true);
        var bb = _cBox.setFromObject(o);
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
        if (Math.random() < 0.5 && Math.abs(nk.x) < 2.5 && Math.abs(nk.z) < 2.0 && nk.y > 0.02) R.spawnStrokeFX(nk, _cDown, k === "water" ? "water" : "glue", 2);
        if (!ud._pouring) { ud._pouring = true; GL.showHintText((ud.name || "Тара") + " лежит открытой — вытекает"); }
    }
    for (var j = 0; j < list.length; j++) {
        var o2 = list[j], u2 = o2.userData;
        if (!u2) continue;
        var v2 = u2.type === "glue_can" || u2.type === "primer_can" ? (u2.volume || 0) : (u2.volumeUsed || 0);
        if (v2 <= 0.001 || !isLying(o2) || (u2.type !== "bucket" && !u2.open)) u2._pouring = false;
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
function playCanSound(ud, action) {
    if (window.GameAudio) {
        if (action === "pickup" && (ud.volume || 0) > 0.01) window.GameAudio.slosh(ud.volume, 0.4);
        else if (action === "putdown" && (ud.volume || 0) > 0.01) window.GameAudio.slosh(ud.volume * 0.6, 0.3);
        else if (action === "open") window.GameAudio.cap();
        else if (action === "pour") window.GameAudio.pour(0.8);
    }
}
// Наружные переопределения ниже живут вне IIFE — им нужна глобальная ссылка
window.playCanSound = playCanSound;
window.Hooks.onAction(function (o, ud) {
    if (!ud) return [];
    var baseActions = [];
    
    if (ud.type === "glue_can" || ud.type === "primer_can") {
    }
    var out = [], src = anySource(), knife = held("knife"), tool = held("scraper") || held("roller") || held("rag") || held("knife") || held("tape_measure") || held("dustpan");
    var isCan = ud.type === "glue_can" || ud.type === "primer_can";
    if (isCan && !ud.cut) {
        if (src && src.mesh !== o) out.push(pour(src.mesh.userData, o, 0.7, "Налить в канистру из " + (src.mesh.userData.type === "bucket" ? "ведра" : "ванночки")));
        if ((ud.volume || 0) > 0.01) {
            var kk = ud.content || (ud.type === "glue_can" ? "glue" : "primer");
            var kn = { water: "воду", glue: "клей", primer: "грунтовку" }[kk] || "жидкость";
            out.push({ id: "dumpcan", label: "Вылить " + kn + " на пол (" + (ud.volume || 0).toFixed(1) + " л)", icon: "💧",
                disabled: !ud.open, reason: ud.open ? "" : "Крышка закрыта — сначала открой (E по канистре)",
                duration: Math.max(0.8, (ud.volume || 0) / 0.9), progress: "Слив на пол",
                onTick: function (dt) {
                    var mv = Math.min(0.9 * dt, ud.volume || 0);
                    ud.volume -= mv;
                    R.growSpill(o.position.x, o.position.z, kk, mv);
                    if (ud.volume <= 0.001) { ud.volume = 0; ud.content = null; }
                    GL.renderHeldItems();
                },
                onDone: function () { playCanSound(ud, "pour"); GL.showHintText("Канистра пуста — теперь её можно разрезать ножом"); } });
            var tr = held("tray");
            if (tr) out.push({ id: "can2tray", label: "Перелить " + kn + " в ванночку", icon: "🫗",
                disabled: !ud.open, reason: "Канистра закрыта",
                duration: 2.0, progress: "Перелив в ванночку",
                onTick: function (dt) {
                    var tu = tr.mesh.userData, room = (tu.capacity || 2) - (tu.fill || 0);
                    var mv = Math.min(0.8 * dt, ud.volume || 0, room);
                    if (mv <= 0) return;
                    ud.volume -= mv; tu.fill = (tu.fill || 0) + mv; tu.liquidType = kk;
                    if (ud.volume <= 0.001) { ud.volume = 0; ud.content = null; }
                    R.updateTrayVisual(tr.mesh); GL.renderHeldItems();
                },
                onDone: function () { GL.showHintText("Перелито в ванночку"); } });
        }
        if ((ud.volume || 0) <= 0.01) out.push({ id: "cutcan", label: "Разрезать канистру → ванночка " + (Math.round((ud.capacity || 5) * 0.5 * 10) / 10) + " л", icon: "🪚",
            disabled: !knife, reason: "Нужен нож в руке", duration: 4.5, progress: "Раскрой канистры",
            onDone: function () { cutCan(o, ud); GL.showHintText("Открытая ёмкость на " + ud.capacity + " л — можно наливать и складывать инструмент"); } });
    }
    if (ud.type === "sink") {
        var ts = D.handWith("tray"), bs = D.handWith("bucket");
        var tapOn = !!(R.tapValve && R.tapValve.userData.open);
        if (ts) { var tm = R.heldToolMeshes[ts], tu = tm.userData;
            out.push({ id: "filltray", label: "Налить воду в ванночку", icon: "🚰",
                disabled: !tapOn || (tu.fill || 0) >= (tu.capacity || 2) - 0.01 || (tu.liquidType && tu.liquidType !== "water" && (tu.fill || 0) > 0.01),
                reason: !tapOn ? "Кран закрыт — открой кран" : "Ванночка полна или в ней другой состав",
                duration: 2.2, progress: "Наполнение ванночки",
                onTick: function (dt) { tu.fill = Math.min(tu.capacity || 2, (tu.fill || 0) + 0.9 * dt); tu.liquidType = "water"; R.updateTrayVisual(tm); GL.renderHeldItems(); },
                onDone: function () { GL.showHintText("Ванночка: " + (tu.fill || 0).toFixed(2) + " л воды"); } });
        }
        if (bs) { var bm = R.heldToolMeshes[bs], bu = bm.userData;
            out.push({ id: "fillbucket2", label: "Налить воду в ведро", icon: "🚰",
                disabled: !tapOn || (bu.volumeUsed || 0) >= (bu.volume || 10) - 0.01 || (bu.content && bu.content !== "water" && (bu.volumeUsed || 0) > 0.01),
                reason: !tapOn ? "Кран закрыт — открой кран" : "Ведро полно или в нём другой состав",
                duration: 4.0, progress: "Наполнение ведра",
                onTick: function (dt) { bu.volumeUsed = Math.min(bu.volume || 10, (bu.volumeUsed || 0) + 1.2 * dt); bu.content = "water"; GL.renderHeldItems(); },
                onDone: function () { GL.showHintText("Ведро: " + (bu.volumeUsed || 0).toFixed(1) + " л воды"); } });
        }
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
        baseActions = out.slice();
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
            onTick: function (dt) {
                if (ud.type !== "bucket" || ud.cut) return;
                window.BucketDrain.step(ud,
                    (ud.volume || 10) / 1.6 * dt, function (kind, amount) {
                        R.growSpill(o.position.x, o.position.z, kind, amount);
                    });
                R.wakeItem(o); GL.renderHeldItems();
            },
            onDone: function () {
                if (ud.type === "bucket" && !ud.cut) {
                    window.BucketDrain.step(ud, ud.volumeUsed || 0,
                        function (kind, amount) {
                            R.growSpill(o.position.x, o.position.z, kind, amount);
                        });
                    R.wakeItem(o); GL.renderHeldItems(); return;
                } R.growSpill(o.position.x, o.position.z, kindOf(ud) || "water", liq(ud)); setLiq(ud, 0); setKind(ud, null); if (ud._liquidMesh) R.updateTrayVisual(o); GL.renderHeldItems(); } });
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

var oGive = window.GameData.giveItemToHand;
window.GameData.giveItemToHand = function (name, pref) {
    var res = oGive.call(this, name, pref);
    if (res) {
        var m = window.GameRenderer.heldToolMeshes[res];
        if (m && (m.userData.type === "glue_can" || m.userData.type === "primer_can")) window.playCanSound(m.userData, "pickup");
    }
    return res;
};
var oFree = window.GameData.freeHand;
window.GameData.freeHand = function (side) {
    var m = window.GameRenderer.heldToolMeshes[side];
    if (m && (m.userData.type === "glue_can" || m.userData.type === "primer_can")) window.playCanSound(m.userData, "putdown");
    return oFree.call(this, side);
};
