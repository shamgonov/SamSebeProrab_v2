/* js/systems/rag.js — тряпка: насыщение, правила протирания, отжим куда выберешь. */
(function () {
"use strict";
var R = window.GameRenderer, D = window.GameData, IS = window.IS;
function ragMesh() { var s = D.handWith("rag"); return s ? R.heldToolMeshes[s] : null; }
function st() { var m = ragMesh(); return m ? IS.state(m) : null; }
function sync() { var s = st(); if (!s) return; D.ragWet = s.wet > 0.15; D.ragDirty = s.dirt > 0.25; if (window.GameLogic) window.GameLogic.renderHeldItems(); }
window.Hooks.onHint(function (o, ud) {
    if (!ragMesh() || !ud) return null;
    var s = st();
    if (IS.isPaper(o) && IS.wetOf(o) > 0.03) return "Бумагу тряпкой не высушить — она впитала воду. Жди высыхания";
    if (s.wet >= 0.95 && (IS.wetOf(o) > 0.03 || ud.type === "spill")) return "Тряпка насыщена — отожми (удерживай E по ведру / раковине / полу)";
    return null;
});
window.Hooks.registerStroke({
    id: "ragwipe",
    label: "вытереть тряпкой", done: 1.0, // без cost: трётся за силу (stamina), не за заряд валика
    match: function (ud, o) {
        var m = ragMesh(); if (!m || !ud || !o) return false;
        var s = IS.state(m);
        if (ud.type === "spill") return s.wet < 0.95;
        var wet = IS.wetOf(o);
        // Поверхности/обои только вытираем — смачиваются валиком, не тряпкой
        if (ud.type === "surface" || ud.type === "wallpaper") return wet > 0.02 && s.wet < 0.95;
        if (wet > 0.02) {
            // Влажный предмет вытираем, но впитавшую бумагу/ткань насухо не вывести
            return s.wet < 0.95 && !IS.isPaper(o);
        }
        // Сухой впитывающий предмет мокрая тряпка смачивает (бумагу тоже можно намочить)
        return s.wet > 0.15 && IS.absorbent(o);
    },
    update: function (c) {
        var m = ragMesh(), s = IS.state(m);
        if (c.moved <= 0.002 && (c.s.lastUV || c.s.lastPoint)) { c.hud(1 - IS.wetOf(c.obj), 1 - s.wet, "ВЕДИ МЫШЬЮ — тряпка насыщена на " + Math.round(s.wet * 100) + "%", "протирание"); c.ring("wipe", false); c.sound("off", 0); return; }
        var gained = 0, gave = 0;
        if (c.ud.type === "spill") {
            if (c.uv) { R.wipeSpill(c.obj, c.uv, 1.4 - s.wet); gained = 0.06 * c.delta * 6; }
            if ((c.ud._wipe || 0) >= 1 || (c.ud._volume || 0) <= 0.01) {
                R.removeSpill(c.obj); s.dirt = Math.min(1, s.dirt + 0.2); IS.use(m, 1); sync();
                c.hint("Лужа убрана — тряпка грязная, постирай под краном"); c.end(); return;
            }
        } else if (c.ud.type === "surface") {
            if (c.uv && c.s.lastUV) {
                var steps = Math.min(14, Math.max(1, Math.ceil(c.moved / 0.035)));
                for (var i = 1; i <= steps; i++) {
                    var t = i / steps;
                    var rem = R.dryStamp(c.obj, { x: c.s.lastUV.x + (c.uv.x - c.s.lastUV.x) * t, y: c.s.lastUV.y + (c.uv.y - c.s.lastUV.y) * t }, 0.26 * (1 - s.wet));
                    gained += rem * 0.012;
                }
            } else if (c.uv) { gained += R.dryStamp(c.obj, c.uv, 0.2) * 0.012; }
        } else {
            var target = IS.wetOf(c.obj);
            if (s.wet > target + 0.03 && IS.absorbent(c.obj)) {
                // Мокрая тряпка отдаёт влагу сухому впитывающему предмету
                var give = Math.min(s.wet - target, c.moved * 4.0);
                if (give > 0) {
                    IS.addWet(c.obj, give);
                    s.wet = Math.max(0, s.wet - give * 0.55);
                    gave = give;
                    c.fx("water", 1);
                }
            } else {
                gained = IS.takeWet(c.obj, c.moved * 3.2 * (1 - s.wet));
                if (gained > 0) c.fx("wipe", 1);
            }
        }
        if (gained > 0) s.wet = Math.min(1, s.wet + gained);
        if (gave > 0 || gained > 0) { s.wrung = false; IS.use(m, 0.02); }
        m.userData.wetness = s.wet; R.tintWetProp(m, s.wet);
        D.stamina = Math.max(0, D.stamina - 0.18);
        sync();
        c.ring("wipe", c.moved > 0.002); c.sound("wipe", c.moved);
        var tip = s.wet > 0.8 ? "тряпка почти насыщена — отожми" : (gave > 0 ? "предмет намокает" : "води мышью — влага уходит в тряпку");
        c.hud(1 - IS.wetOf(c.obj), 1 - s.wet, tip, "протирание");
        if (IS.wetOf(c.obj) <= 0.02) { c.hint("Насухо. Тряпка влажная на " + Math.round(s.wet * 100) + "%"); if (window.GameAudio) window.GameAudio.success(); c.end(); }
        if (s.wet >= 0.99) { c.hint("Тряпка насыщена — больше не берёт. Отожми"); c.end(); }
    },
    dab: function (c) { c.hint("Зажми ЛКМ и веди мышью — точечный мазок почти ничего не даёт"); }
});
function wring(target, label, seconds, apply) {
    var m = ragMesh(), s = IS.state(m);
    return {
        id: "wring", label: label, icon: "🫗",
        disabled: s.wet < 0.05, reason: "Тряпка почти сухая",
        duration: seconds, progress: "Отжим тряпки",
        onDone: function () {
            var water = s.wet * 0.30;
            apply(water, s);
            s.wet = 0.10; s.wrung = true;
            m.userData.wetness = s.wet; R.tintWetProp(m, s.wet);
            IS.use(m, 1); sync();
            window.GameLogic.showHintText("Отжато ~" + water.toFixed(2) + " л. Тряпка сохнет быстрее");
        }
    };
}
window.Hooks.onAction(function (o, ud) {
    var m = ragMesh(); if (!m || !ud) return [];
    var s = IS.state(m), out = [];
    if (ud.type === "bucket") out.push(wring(o, "Отжать тряпку в ведро", 2.4, function (w) {
        var room = (ud.volume || 10) - (ud.volumeUsed || 0);
        var add = Math.min(w, room);
        ud.volumeUsed = (ud.volumeUsed || 0) + add;
        if (!ud.content) ud.content = "water";
        if (s.dirt > 0.2 || ud.content !== "water") ud.dirty = true;
        if (add < w) R.growSpill(o.position.x, o.position.z, "water", w - add);
    }));
    if (ud.type === "sink") {
        out.push(wring(o, "Отжать тряпку в раковину", 1.9, function () {}));
        out.push({ id: "washrag2", label: "Постирать тряпку под краном", icon: "🫧",
            disabled: !(R.tapValve && R.tapValve.userData.open), reason: "Кран закрыт — сначала открой",
            duration: 3.4, progress: "Стирка тряпки",
            onDone: function () { s.dirt = 0; s.wet = 0.85; s.wrung = false; IS.use(m, 1); sync(); window.GameLogic.showHintText("Тряпка чистая, мокрая — отожми перед работой"); } });
    }
    if (ud.type === "tray") out.push(wring(o, "Отжать тряпку в ванночку", 2.1, function (w) {
        var room = (ud.capacity || 2) - (ud.fill || 0);
        ud.fill = (ud.fill || 0) + Math.min(w, room);
        if (!ud.liquidType) ud.liquidType = "water";
        ud.dirty = true; R.updateTrayVisual(o);
    }));
    if (ud.type === "surface") out.push(wring(o, "Отжать тряпку на пол", 1.7, function (w) {
        var p = window.GameLogic.lastHit ? window.GameLogic.lastHit.point : o.position;
        R.growSpill(p.x, p.z, "water", w);
        if (ud.surfaceKind === "floor" && window.GameLogic.lastHit && window.GameLogic.lastHit.uv) R.wetStamp(o, window.GameLogic.lastHit.uv, 0.3);
    }));
    if (ud.type === "glue_can" || ud.type === "primer_can") out.push(wring(o, "Отжать тряпку в канистру", 2.6, function (w) {
        if (!ud.open) { window.GameLogic.showHintText("Канистра закрыта — вода пролилась мимо"); R.growSpill(o.position.x, o.position.z, "water", w); return; }
        ud.volume = (ud.volume || 0) + w; ud.dirty = true;
        window.GameLogic.showHintText("Вода попала в состав — он испорчен");
    }));
    return out;
});
window.Hooks.onInfo(function (o, ud) {
    if (!ud || ud.type !== "tool" || ud.toolName !== "rag") return [];
    var s = IS.state(o);
    return [{ k: "Насыщение", v: Math.round(s.wet * 100) + "% " + (s.wet >= 0.95 ? "(не берёт влагу)" : "") },
            { k: "Отжата", v: s.wrung ? "да — сохнет ×2.6" : "нет" }];
});
})();
