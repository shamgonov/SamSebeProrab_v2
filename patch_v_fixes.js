const fs = require('fs'), { execSync } = require('child_process');
let FAIL = false; const ck = (o, m) => { console.log((o ? '✅ ЧЕК ' : '❌ ОТКАЗ ') + m); if (!o) FAIL = true; };
const rd = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const wr = (f, s) => fs.writeFileSync(f, '\uFEFF' + s, 'utf8');

/* ---------- 1. hands.js: фикс размера ---------- */
let h = rd('js/systems/hands.js');
h = h.replace(
  'var off = new THREE.Vector3(p[0] + bx + V.sx, p[1] + by + V.sy, p[2]);',
  'if (!m.userData._vmScale) m.userData._vmScale = m.scale.x;\n        var target = vm.two ? 0.30 : 0.17;\n        var sc = clamp(target / radius(m), 0.22, 4) * (m.userData._vmScale || vm.base);\n        m.scale.setScalar(sc);\n        var off = new THREE.Vector3(p[0] + bx + V.sx, p[1] + by + V.sy, p[2]);'
);
h = h.replace(
  'var sc = clamp(target / radius(m), 0.22, 4) * vm.base;',
  ''
);
wr('js/systems/hands.js', h);

/* ---------- 2. audio.js: звуки канистры ---------- */
let a = rd('js/systems/audio.js');
if (!a.includes('slosh')) {
  a = a.replace(
    'setMuted: function (m) { this.muted = !!m; this.ensure(); try { if (this.master) this.master.gain.value = this.muted ? 0 : 0.9; } catch (e) {} return this.muted; }',
    `setMuted: function (m) { this.muted = !!m; this.ensure(); try { if (this.master) this.master.gain.value = this.muted ? 0 : 0.9; } catch (e) {} return this.muted; },
    slosh: function (volume, dur) {
        this.ensure(); if (!this.ready || this.muted || volume <= 0.01) return;
        try {
            var t = this.ctx.currentTime;
            var len = Math.floor(this.ctx.sampleRate * dur);
            var buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
            var d = buf.getChannelData(0);
            for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(i / len * Math.PI) * 0.3;
            var src = this.ctx.createBufferSource(); src.buffer = buf;
            var bp = this.ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 400; bp.Q.value = 0.5;
            var g = this.ctx.createGain(); g.gain.value = Math.min(0.25, volume * 0.08);
            src.connect(bp); bp.connect(g); g.connect(this.master); src.start(t);
        } catch (e) {}
    },
    pour: function (dur) {
        this.ensure(); if (!this.ready || this.muted) return;
        try {
            var t = this.ctx.currentTime;
            var len = Math.floor(this.ctx.sampleRate * dur);
            var buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
            var d = buf.getChannelData(0);
            for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.4;
            var src = this.ctx.createBufferSource(); src.buffer = buf;
            var lp = this.ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 800;
            var g = this.ctx.createGain(); g.gain.value = 0.15;
            src.connect(lp); lp.connect(g); g.connect(this.master); src.start(t);
        } catch (e) {}
    },
    cap: function () { this.blip(180, 0.08, "square"); setTimeout(function () { window.GameAudio.blip(120, 0.06, "square"); }, 60); }`
  );
  wr('js/systems/audio.js', a);
}

/* ---------- 3. containers.js: звуки + фикс I ---------- */
let c = rd('js/systems/containers.js');

// Звуки при взятии/постановке канистры
c = c.replace(
  'window.Hooks.onAction(function (o, ud) {',
  `function playCanSound(ud, action) {
    if (window.GameAudio) {
        if (action === "pickup" && (ud.volume || 0) > 0.01) window.GameAudio.slosh(ud.volume, 0.4);
        else if (action === "putdown" && (ud.volume || 0) > 0.01) window.GameAudio.slosh(ud.volume * 0.6, 0.3);
        else if (action === "open") window.GameAudio.cap();
        else if (action === "pour") window.GameAudio.pour(0.8);
    }
}
window.Hooks.onAction(function (o, ud) {`
);

// Звук при открытии крышки
c = c.replace(
  'R.setCanisterOpen(obj, true);\n                        self.showHintText("Крышка открыта — она отлетела");',
  'R.setCanisterOpen(obj, true);\n                        playCanSound(ud, "open");\n                        self.showHintText("Крышка открыта — она отлетела");'
);

// Звук при сливе
c = c.replace(
  'onDone: function () { GL.showHintText("Канистра пуста — теперь её можно разрезать ножом"); } });',
  'onDone: function () { playCanSound(ud, "pour"); GL.showHintText("Канистра пуста — теперь её можно разрезать ножом"); } });'
);

// Звук при взятии/постановке (через хук на giveItemToHand)
if (!c.includes('pickupCan')) {
  c += `
var oGive = window.GameData.giveItemToHand;
window.GameData.giveItemToHand = function (name, pref) {
    var res = oGive.call(this, name, pref);
    if (res) {
        var m = window.GameRenderer.heldToolMeshes[res];
        if (m && (m.userData.type === "glue_can" || m.userData.type === "primer_can")) playCanSound(m.userData, "pickup");
    }
    return res;
};
var oFree = window.GameData.freeHand;
window.GameData.freeHand = function (side) {
    var m = window.GameRenderer.heldToolMeshes[side];
    if (m && (m.userData.type === "glue_can" || m.userData.type === "primer_can")) playCanSound(m.userData, "putdown");
    return oFree.call(this, side);
};
`;
}
wr('js/systems/containers.js', c);

/* ---------- 4. itemstate.js: I только на наведённый объект ---------- */
let is = rd('js/systems/itemstate.js');
is = is.replace(
  'document.addEventListener("keydown", function (e) {\n    if (e.code === "KeyI" || e.repeat) return;\n    var m = R.heldToolMeshes.right || R.heldToolMeshes.left || (R.trashBag && R.trashBag.userData.isCarried ? R.trashBag : null);\n    if (!m) { GL.showHintText("Руки пусты — нечего осматривать"); return; }\n    if (window.IS) window.IS.card(m);\n});',
  'document.addEventListener("keydown", function (e) {\n    if (e.code !== "KeyI" || e.repeat) return;\n    var t = GL.currentTarget();\n    if (!t || !t.obj) { GL.showHintText("Наведись на предмет"); return; }\n    if (window.IS) window.IS.card(t.obj);\n});'
);
wr('js/systems/itemstate.js', is);

/* ---------- 5. unroll.js: размотка рулона ---------- */
wr('js/systems/unroll.js', `
/* js/systems/unroll.js — размотка рулона обоев. */
(function () {
"use strict";
var R = window.GameRenderer, GL = window.GameLogic, D = window.GameData;
var UNROLL_SPEED = 0.8;
var MIN_SPACE = 2.0;
function canUnroll(o) {
    var ud = o.userData;
    if (ud.type !== "wallpaper_roll") return false;
    if ((ud.length || 0) < 0.1) return false;
    var forward = new THREE.Vector3();
    GL.camera.getWorldDirection(forward);
    var pos = GL.camera.position.clone().addScaledVector(forward, 1.5);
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
        id: "unroll",
        label: "Размотать рулон (удерживай E)",
        icon: "🧻",
        duration: (ud.length || 10) / UNROLL_SPEED,
        progress: "Размотка рулона",
        onTick: function (dt) {
            ud.unrolled = (ud.unrolled || 0) + dt * UNROLL_SPEED;
            if (ud.unrolled >= (ud.length || 10)) ud.unrolled = ud.length;
        },
        onDone: function () {
            ud.unrolled = ud.length;
            ud.upright = false;
            GL.showHintText("Рулон размотан: " + ud.length.toFixed(1) + " м");
        },
        onCancel: function () {
            GL.showHintText("Размотка прервана: " + (ud.unrolled || 0).toFixed(1) + " м");
        }
    }];
});
})();
`);

/* ---------- 6. index.html ---------- */
let html = rd('index.html');
if (!html.includes('js/systems/unroll.js')) {
  html = html.replace('</body>', '<script src="js/systems/unroll.js"></script>\n</body>');
  wr('index.html', html);
}

/* ---------- проверки ---------- */
['js/systems/hands.js', 'js/systems/audio.js', 'js/systems/containers.js', 'js/systems/itemstate.js', 'js/systems/unroll.js'].forEach(f => {
  try { execSync('"' + process.execPath + '" --check "' + f + '"'); ck(true, 'node --check ' + f); } catch (e) { ck(false, f); }
});
const h2 = rd('js/systems/hands.js');
ck(h2.includes('_vmScale'), 'hands.js: сохранение масштаба');
ck(rd('js/systems/audio.js').includes('slosh:'), 'audio.js: бульканье');
ck(rd('js/systems/containers.js').includes('playCanSound'), 'containers.js: звуки канистры');
ck(rd('js/systems/itemstate.js').includes('GL.currentTarget()'), 'itemstate.js: I на наведённый');
ck(rd('js/systems/unroll.js').includes('Размотать рулон'), 'unroll.js: размотка');

console.log(FAIL ? '\n❌ ОТКАЗ — пришли вывод.' : '\n🎉 Готово. Ctrl+Shift+R.');
console.log('Тест: 1) Возьми канистру, положи — размер не меняется. 2) Канистра с жидкостью — булькает при взятии/постановке. 3) Рулон → удерживай E → "Размотать". 4) I на предмете на полу — карточка. I без наведения — "Наведись на предмет".');