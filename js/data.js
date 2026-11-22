(function () {
"use strict";
var C = window.GAME_CONSTANTS;
window.GameData = {
     rollerCharge: 0,
     rollerChargeMax: 1.0,
     soundOn: true,
     ragWet: false,
     ragDirty: false,
     ui: { currentHint: "", hintVisible: false },
    world: { roomWidth: C.ROOM.WIDTH, roomHeight: C.ROOM.HEIGHT, roomDepth: C.ROOM.DEPTH },
    player: { position: { x: 0, y: C.PLAYER.EYE_HEIGHT, z: 1.5 }, speed: C.PLAYER.SPEED },
    stamina: C.STAMINA.MAX, maxStamina: C.STAMINA.MAX,
    trashCount: 0, maxTrash: C.TRASH.MAX,
    rightHand: null, leftHand: null,
    giveItemToHand: function (itemName, preferredSide) {
        var first = preferredSide === 'left' ? 'left' : 'right';
        var second = first === 'right' ? 'left' : 'right';
        if (this[first + 'Hand'] === null) { this[first + 'Hand'] = itemName; return first; }
        if (this[second + 'Hand'] === null) { this[second + 'Hand'] = itemName; return second; }
        return null;
    },
    handWith: function (itemName) {
         if (this.rightHand === itemName) return 'right';
         if (this.leftHand === itemName) return 'left';
         return null;
     },
     freeHand: function (side) { if (side === 'right') this.rightHand = null; else if (side === 'left') this.leftHand = null; },
    addHistory: function (msg) { console.log("[DATA]", msg); }
};
})();