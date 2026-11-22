/* js/systems/fixes.js — точечные фиксы: ориентация при placement, резка только по замеру. */
(function () {
"use strict";
var R = window.GameRenderer, GL = window.GameLogic;

// 1. Запоминаем ориентацию в момент взятия
var oAttach = R.attachToolToHand;
R.attachToolToHand = function (mesh, side) {
    if (mesh) mesh.userData._heldQuat = mesh.quaternion.clone();
    return oAttach.call(this, mesh, side);
};

// 2. Аккуратная установка сохраняет то, как держал
var oSoft = R.softPlace;
R.softPlace = function (side) {
    var mesh = this.heldToolMeshes[side];
    var keep = (mesh && mesh.userData._heldQuat) ? mesh.userData._heldQuat.clone() : null;
    var res = oSoft.call(this, side);
    if (res && keep) res.quaternion.copy(keep);
    return res;
};

// 3. Резка без замера — недоступна; с замером — честная длина
var oActs = GL.getContextActions;
GL.getContextActions = function (obj, ud) {
    var acts = oActs.call(this, obj, ud);
    var tm = R.tapeMeasure;
    var measured = !!(tm && tm.a && tm.b);
    var len = measured ? tm.a.distanceTo(tm.b) : 0;
    for (var i = 0; i < acts.length; i++) {
        var a = acts[i];
        if (a.id === "cut") {
            if (!measured) { a.disabled = true; a.reason = "Сначала отмерь рулеткой: ЛКМ точка А, ЛКМ точка Б"; }
            else { a.label = "Отрезать " + len.toFixed(2) + " м (по замеру)"; }
        }
    }
    return acts;
};
})();