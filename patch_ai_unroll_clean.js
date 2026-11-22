const fs = require('fs'), { execSync } = require('child_process');

fs.writeFileSync('js/systems/unroll.js', '\uFEFF' + `
/* js/systems/unroll.js — размотка рулона обоев. */
(function () {
"use strict";
var R = window.GameRenderer, GL = window.GameLogic;
var UNROLL_SPEED = 0.8;
var MIN_SPACE = 1.0;

function canUnroll(o) {
    var ud = o.userData;
    if (!ud || ud.type !== 'wallpaper_roll') return false;
    if ((ud.length || 0) < 0.1) return false;
    var forward = new THREE.Vector3();
    R.camera.getWorldDirection(forward);
    var pos = R.camera.position.clone().addScaledVector(forward, 1.5);
    pos.y = 0;
    for (var i = 0; i < R.interactableObjects.length; i++) {
        var o2 = R.interactableObjects[i];
        if (o2 === o || !o2.position) continue;
        if (Math.hypot(o2.position.x - pos.x, o2.position.z - pos.z) < MIN_SPACE) return false;
    }
    return true;
}

window.Hooks.onAction(function (o, ud) {
    if (!canUnroll(o)) return [];
    return [{
        id: 'unroll',
        label: 'Размотать рулон (удерживай E)',
        icon: '🧻',
        duration: (ud.length || 10) / UNROLL_SPEED,
        progress: 'Размотка рулона',
        onTick: function (dt) {
            ud.unrolled = (ud.unrolled || 0) + dt * UNROLL_SPEED;
            if (ud.unrolled >= (ud.length || 10)) ud.unrolled = ud.length;
        },
        onDone: function () {
            ud.unrolled = ud.length;
            ud.upright = false;
            GL.showHintText('Рулон размотан: ' + ud.length.toFixed(1) + ' м');
        },
        onCancel: function () {
            GL.showHintText('Размотка прервана: ' + (ud.unrolled || 0).toFixed(1) + ' м');
        }
    }];
});
})();
`, 'utf8');

try { execSync('"' + process.execPath + '" --check js/systems/unroll.js"'); console.log('✅ ЧЕК unroll.js'); } catch (e) { console.log('❌ синтаксис'); }

const content = fs.readFileSync('js/systems/unroll.js', 'utf8');
if (content.includes('console.log')) {
  console.log('❌ В файле ещё есть console.log!');
} else {
  console.log('✅ Ни одного console.log в файле');
}

console.log('\n🎉 Ctrl+Shift+R — консоль будет чистой.');