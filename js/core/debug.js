(function () {
"use strict";
window.Debug = {
    state: function () {
        var d = window.GameData;
        console.log('[Debug] Stamina:', d.stamina, 'Trash:', d.trashCount, 'Hands:', d.rightHand, d.leftHand);
    }
};
})();