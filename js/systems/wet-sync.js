/* js/systems/wet-sync.js — единый источник влаги.
   Влажность живёт в двух местах: ud.wetness (пишут проходы game.js) и IS.state(o).wet (читает rag/soak/HUD).
   Без синхронизации предметы вечно «сухие»: прирост от валика затирается, а флаги ragWet/rollerCharge
   не превращаются в настоящую влагу. Модуль подключается ДО itemstate.js, чтобы не перетирать его сушку. */
(function () {
"use strict";
var R = window.GameRenderer, D = window.GameData;

function heldMesh(name) {
    var s = D.handWith(name);
    return s ? R.heldToolMeshes[s] : null;
}

// Прошлые признаки, чтобы ловить МОМЕНТ намокания валика
var prev = { ragWet: false, ragDirty: false, rollerCharge: 0, rollerState: null };

window.Hooks.onFrame(function () {
    var IS = window.IS;
    if (!IS) return;

    // 1. Тряпка: синхронизируем флаги с реальным состоянием (не фронт флага!)
    var rag = heldMesh("rag");
    if (rag) {
        var rs = IS.state(rag);
        if (D.ragDirty && !prev.ragDirty && rs.dirt < 0.25) rs.dirt = 0.3;
        D.ragWet = rs.wet > 0.15;
        D.ragDirty = rs.dirt > 0.25;
    }
    prev.ragWet = !!D.ragWet;
    prev.ragDirty = !!D.ragDirty;

    // 2. Валик: пропитка (заряд вырос) или смена состава (напр. «смочить под краном») = ворс мокрый.
    //    Когда заряд ИСЧЕРПАН (упал до нуля после работы), влага ворса сбрасывается.
    //    Замачивание при нулевом заряде влагу не теряет — сброс только по фронту спада.
    var roller = heldMesh("roller");
    if (roller) {
        var st = IS.state(roller);
        var ch = D.rollerCharge || 0;
        var switched = D.rollerState && D.rollerState !== prev.rollerState;
        if ((ch > prev.rollerCharge + 0.01 || switched) && st.wet < 0.85) IS.addWet(roller, 0.85);
        else if (prev.rollerCharge > 0.001 && ch <= 0.001 && st.wet > 0 && D.rollerState !== "water") {
            st.wet = 0; roller.userData.wetness = 0; R.tintWetProp(roller, 0);
        }
    }
    prev.rollerCharge = D.rollerCharge || 0;
    prev.rollerState = D.rollerState || null;

    // 3. Предметы на полу: ud.wetness — истина (его пишут и проходы, и IS.addWet/IS.takeWet)
    var list = R.interactableObjects;
    for (var i = 0; i < list.length; i++) {
        var o = list[i], ud = o.userData;
        if (!ud || ud.isHeld || ud.isCarried || ud.isGhost) continue;
        if (ud.type === "surface" || ud.type === "wallpaper" || ud.type === "spill" || !ud._wetProp) continue;
        var s = IS.state(o);
        if (!s) continue;
        var w = Math.min(1, ud.wetness || 0);
        if (Math.abs(w - s.wet) > 0.005) s.wet = w;
    }

    // 4. Предметы в руке: берём максимум (намокание пишет ud.wetness, отжим/протирка — s.wet),
    //    затем приводим ud.wetness к состоянию, чтобы затемнение материала не отставало
    var hands = [R.heldToolMeshes.right, R.heldToolMeshes.left];
    for (var j = 0; j < 2; j++) {
        var m = hands[j];
        if (!m) continue;
        var hs = IS.state(m);
        if (!hs) continue;
        var hw = Math.min(1, m.userData.wetness || 0);
        if (hw > hs.wet + 0.005) hs.wet = hw;
        if (Math.abs((m.userData.wetness || 0) - hs.wet) > 0.005) {
            m.userData.wetness = hs.wet;
            R.tintWetProp(m, hs.wet);
        }
    }
});
})();
