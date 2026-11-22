(function () {
"use strict";
var C = window.GAME_CONSTANTS;
window.MATERIALS = {
    paper: { absorbency: 0.8, dryTimeSec: C.TIMERS.WATER_DRY_SEC, tearResistance: 1.0, glueable: true },
    concrete: { absorbency: 0.5, dryTimeSec: C.TIMERS.PRIMER_DRY_SEC, tearResistance: 10.0, primeable: true },
    metal: { absorbency: 0.0, dryTimeSec: 0, tearResistance: 100.0 },
    fabric: { absorbency: 0.9, dryTimeSec: C.TIMERS.WATER_DRY_SEC, tearResistance: 0.5 }
};
})();