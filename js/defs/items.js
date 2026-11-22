(function () {
"use strict";
var C = window.GAME_CONSTANTS, K = window.ITEM_KEYS;
window.ITEMS = {
    scraper: { key: K.SCRAPER, name: 'Скребок', mass: 1.0, shape: 'box', radius: 0.26, restYFlat: 0.05, poses: ['flat'], physical: true, material: 'metal', staminaCost: 5 },
    roller: { key: K.ROLLER, name: 'Валик', mass: 1.0, shape: 'cylinder', radius: 0.26, restYFlat: 0.05, poses: ['flat'], physical: true, material: 'metal', staminaCost: 2 },
    bucket: { key: K.BUCKET, name: 'Ведро', mass: C.MATERIALS.BUCKET_VOLUME, shape: 'cylinder', radius: 0.18, restYFlat: 0.15, restYUpright: 0.15, poses: ['flat', 'upright'], physical: true, material: 'metal' },
    wallpaper_roll: { key: K.WALLPAPER_ROLL, name: 'Рулон обоев', mass: 9.0, shape: 'cylinder', radius: 0.45, restYFlat: 0.15, restYUpright: 0.4, poses: ['flat', 'upright'], physical: true, material: 'paper' },
    trashBag: { key: K.TRASH_BAG, name: 'Мешок', mass: 8.0, shape: 'cylinder', radius: 0.3, restYUpright: 0.35, poses: ['upright'], physical: false, material: 'fabric' }
};
})();