(function () {
"use strict";
window.GAME_UTILS = {
    clamp: function (v, min, max) { return Math.max(min, Math.min(max, v)); },
    lerp: function (a, b, t) { return a + (b - a) * t; },
    distance2D: function (x1, z1, x2, z2) { return Math.hypot(x2 - x1, z2 - z1); },
    randomRange: function (min, max) { return min + Math.random() * (max - min); }
};
})();