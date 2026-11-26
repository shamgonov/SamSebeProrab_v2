/* js/systems/soak.js — загрязнение валика, замачивание, валик внутри ванночки. */
(function () {
"use strict";
var R = window.GameRenderer, D = window.GameData, IS = window.IS;
function roller() { var s = D.handWith("roller"); return s ? R.heldToolMeshes[s] : null; }
window.Hooks.onFrame(function (dt) {
    var m = roller(); if (!m) return;
    var s = IS.state(m), g = window.GameLogic;
    if (g.stroke && (g.stroke.kind === "glue" || g.stroke.kind === "primer") && g.stroke.speed > 0.0006) {
        s.dirt = Math.min(1, s.dirt + dt * 0.055);
        IS.use(m, dt * 2.2);
    }
    if (g.stroke && g.stroke.kind === "water" && g.stroke.speed > 0.0006) IS.use(m, dt * 1.4);
    for (var i = 0; i < R.interactableObjects.length; i++) {
        var o = R.interactableObjects[i];
        if (!o.userData || o.userData.type !== "tray" || !o.userData._tool) continue;
        var tm = o.userData._tool, ts = IS.state(tm), ud = o.userData;
        if ((ud.fill || 0) > 0.05) {
            if (ud.liquidType === "water") { ts.dirt = Math.max(0, ts.dirt - dt * 0.09); ud.dirty = true; }
            else { D.rollerState = ud.liquidType; D.rollerCharge = Math.min(D.rollerChargeMax || 1, (D.rollerCharge || 0) + dt * 0.22); ts.dirt = Math.min(1, ts.dirt + dt * 0.03); }
            ud.fill = Math.max(0, ud.fill - dt * 0.01);
            R.updateTrayVisual(o);
        }
    }
});
function soakAct(label, sec, water, done) {
    var m = roller(), s = IS.state(m);
    return { id: "soak", label: label, icon: "🫧",
        disabled: s.dirt < 0.2 || !water, reason: s.dirt < 0.2 ? "Валик ещё чистый" : "Нужна вода",
        duration: sec, progress: "Замачивание валика",
        onDone: function () {
            s.dirt = Math.max(0, s.dirt - 0.85); s.wet = 1; s.wrung = false;
            m.userData.wetness = 1;
            IS.use(m, 3); done();
            window.GameLogic.showHintText("Ворс отмыт. Загрязнение " + Math.round(s.dirt * 100) + "%");
            if (window.GameLogic.paintRoller) window.GameLogic.paintRoller(m, D.rollerState);
        } };
}
window.Hooks.onAction(function (o, ud) {
    var m = roller(), out = [];
    if (m && ud) {
        var s = IS.state(m);
        if (ud.type === "bucket") out.push(soakAct("Замочить валик в ведре с водой", 6.0, ud.content === "water" && (ud.volumeUsed || 0) > 0.5, function () { ud.dirty = true; ud.volumeUsed = Math.max(0, (ud.volumeUsed || 0) - 0.2); }));
        if (ud.type === "sink") out.push(soakAct("Промыть валик под краном", 4.5, !!(R.tapValve && R.tapValve.userData.open), function () {}));
        if (ud.type === "tray") {
            out.push(soakAct("Замочить валик в ванночке с водой", 5.0, ud.liquidType === "water" && (ud.fill || 0) > 0.2, function () { ud.dirty = true; }));
            if (!ud._tool) out.push({ id: "putroller", label: "Оставить валик в ванночке", icon: "📥", run: function () {
                var side = D.handWith("roller"), mesh = R.heldToolMeshes[side];
                D.freeHand(side); R.heldToolMeshes[side] = null;
                mesh.userData.isHeld = false;
                mesh.position.set(0, 0.13, 0); mesh.rotation.set(0, 0, Math.PI / 2); mesh.scale.set(0.9, 0.9, 0.9);
                o.add(mesh); ud._tool = mesh;
                window.GameLogic.renderHeldItems();
                window.GameLogic.showHintText("Валик лежит в ванночке — пропитывается сам");
            } });
        }
        if (s.dirt > 0.5) out.push({ id: "warnroll", label: "Ворс забит — эффективность падает", icon: "⚠️", disabled: true, reason: "Замочи валик в воде" });
    }
    if (ud && ud.type === "tray" && ud._tool) {
        out.unshift({ id: "takeroller", label: "Достать валик из ванночки", icon: "📤", run: function () {
            var side = D.giveItemToHand("roller");
            if (!side) { window.GameLogic.showHintText("Руки заняты — освободи (Q)"); return; }
            var mesh = ud._tool; o.remove(mesh); ud._tool = null;
            mesh.scale.set(1, 1, 1); mesh.userData.isHeld = true;
            R.heldToolMeshes[side] = mesh;
            window.GameLogic.renderHeldItems();
            window.GameLogic.showHintText("Валик в руке, заряд " + Math.round((D.rollerCharge || 0) * 100) + "%");
        } });
    }
    return out;
});
window.Hooks.onInfo(function (o, ud) {
    if (!ud) return [];
    if (ud.type === "tool" && ud.toolName === "roller") {
        var s = IS.state(o);
        return [{ k: "Ворс", v: Math.round((1 - s.wear) * 100) + "% ресурса" },
                { k: "Забит составом", v: Math.round(s.dirt * 100) + "% " + (s.dirt > 0.5 ? "(замочить)" : "") }];
    }
    if (ud.type === "tray") return [{ k: "Содержимое", v: (ud.fill || 0).toFixed(2) + " л " + ({ water: "воды", glue: "клея", primer: "грунтовки" }[ud.liquidType] || "пусто") + (ud.dirty ? " (мутное)" : "") },
        { k: "Валик внутри", v: ud._tool ? "да, пропитывается" : "нет" }];
    if (ud.type === "bucket") return [{ k: "Вода", v: ud.dirty ? "мутная после отжима/замачивания" : "чистая" }];
    return [];
});
})();
