(function () {
"use strict";
window.REACTIONS = {
    scraper: { wallpaper: { effects: ['tear'], staminaCost: 5, cooldown: 0.3 } },
    roller: {
        wallpaper: { effects: ['paint'], staminaCost: 2, cooldown: 0.2, variants: { water: { effects: ['wet'] }, primer: { effects: ['prime'] }, glue: { effects: ['glue'] } } },
        concrete: { effects: ['prime'], staminaCost: 2, cooldown: 0.2, condition: { rollerState: 'primer' } }
    }
};
})();