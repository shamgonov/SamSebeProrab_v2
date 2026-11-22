(function () {
"use strict";
window.GameInteraction = {
    init: function () { console.log('[Interaction] initialized'); },
    execute: function (toolKey, targetType, targetObj, hit) {
        var reactions = window.REACTIONS;
        if (!reactions || !reactions[toolKey]) return false;
        var rule = reactions[toolKey][targetType];
        if (!rule) return false;
        // TODO: Применить эффекты из rule.effects
        return true;
    }
};
})();