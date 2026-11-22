const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
let FAIL = false; const ck = (o, m) => { console.log((o ? '✅ ЧЕК ' : '❌ ОТКАЗ ') + m); if (!o) FAIL = true; };

fs.writeFileSync('js/systems/hands.js', '\uFEFF' + `
/* js/systems/hands.js — визуал предмета в руке, покачивание, вращение колесом по массе, F — поза, I — осмотр. */
(function () {
"use strict";
var R = window.GameRenderer, D = window.GameData, GL = window.GameLogic;
var V = { bob: 0, sx: 0, sy: 0, py: 0, pp: 0, told: false };
var POS = { right: [0.15, -0.30, -0.52], left: [-0.27, -0.34, -0.60], two: [0, -0.32, -0.58], work: [0.10, -0.15, -0.44] };
function mass(o) { try { return R.getMass(o) || 2; } catch (e) { return 2; } }
function radius(o) {
    var ud = o.userData;
    if (ud._vmR) return ud._vmR;
    var b = new THREE.Box3().setFromObject(o), s = new THREE.Vector3(); b.getSize(s);
    ud._vmR = Math.max(0.06, s.length() * 0.5);
    return ud._vmR;
}
function prep(o) {
    var ud = o.userData;
    if (!ud._vm) ud._vm = { base: o.scale.x || 1, yaw: 0.4, pitch: -0.22, two: mass(o) >= 8 || !!ud.twoHanded };
    if (!o.parent) R.scene.add(o);
    return ud._vm;
}
function lerp(a, b, t) { return a + (b - a) * t; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

window.Hooks.onFrame(function (dt) {
    var cam = R.camera;
    var dy = GL.yaw - V.py, dp = GL.pitch - V.pp; V.py = GL.yaw; V.pp = GL.pitch;
    V.sx = lerp(V.sx, clamp(-dy * 2.4, -0.06, 0.06), 0.14);
    V.sy = lerp(V.sy, clamp(-dp * 2.4, -0.06, 0.06), 0.14);
    var moving = GL.keys.w || GL.keys.a || GL.keys.s || GL.keys.d;
    V.bob += dt * (moving ? 9.5 : 2.2);
    var by = Math.sin(V.bob) * (moving ? 0.014 : 0.0035);
    var bx = Math.cos(V.bob * 0.5) * (moving ? 0.011 : 0.0025);
    var slots = [];
    if (R.heldToolMeshes.right) slots.push([R.heldToolMeshes.right, "right"]);
    if (R.heldToolMeshes.left) slots.push([R.heldToolMeshes.left, "left"]);
    if (R.trashBag && R.trashBag.userData.isCarried) slots.push([R.trashBag, R.trashBag.userData.carriedSide || "right"]);
    for (var i = 0; i < slots.length; i++) {
        var m = slots[i][0], side = slots[i][1], vm = prep(m);
        var work = !!GL.stroke && side === "right";
        var p = vm.two ? POS.two : (work ? POS.work : POS[side]);
        var target = vm.two ? 0.30 : 0.17;
        var sc = clamp(target / radius(m), 0.22, 4) * vm.base;
        m.scale.setScalar(sc);
        var off = new THREE.Vector3(p[0] + bx + V.sx, p[1] + by + V.sy, p[2]);
        off.applyQuaternion(cam.quaternion);
        m.position.copy(cam.position).add(off);
        var e = new THREE.Euler(vm.pitch + V.sy * 1.8 + (work ? -0.30 : 0), vm.yaw + V.sx * 1.8, vm.two ? 0 : (side === "left" ? 0.18 : -0.14), "YXZ");
        m.quaternion.copy(cam.quaternion).multiply(new THREE.Quaternion().setFromEuler(e));
        m.userData._vmActive = true;
    }
});

var odetach = R.detachToolToGround;
R.detachToolToGround = function (side) {
    var m = this.heldToolMeshes[side];
    if (m && m.userData._vm) { m.scale.setScalar(m.userData._vm.base); m.userData._vmActive = false; }
    return odetach.call(this, side);
};
var obag = R.dropTrashBag;
R.dropTrashBag = function () {
    var b = this.trashBag;
    if (b && b.userData._vm) { b.scale.setScalar(b.userData._vm.base); b.userData._vmActive = false; }
    return obag.call(this);
};
var ogive = D.giveItemToHand;
D.giveItemToHand = function (name, pref) {
    var heavy = null;
    for (var s in R.heldToolMeshes) { var m = R.heldToolMeshes[s]; if (m && m.userData._vm && m.userData._vm.two) heavy = m; }
    if (heavy) { GL.showHintText("«" + (heavy.userData.name || "Предмет") + "» несут двумя руками — сначала положи (Q)"); return null; }
    return ogive.call(this, name, pref);
};
var otake = GL.takeToolToHand;
GL.takeToolToHand = function (obj, ud) {
    otake.call(this, obj, ud);
    if (!V.told && (D.rightHand || D.leftHand)) { V.told = true; this.showHintText("I — осмотреть предмет в руке · колесо — повернуть · F — поза"); }
};

var oact = GL.getContextActions;
GL.getContextActions = function (obj, ud) {
    var acts = oact.call(this, obj, ud), out = [], i, cut = false;
    for (i = 0; i < acts.length; i++) if (acts[i].id !== "pose") out.push(acts[i]);
    for (i = 0; i < out.length; i++) if (out[i].id === "cut" && !out[i].disabled) cut = true;
    if (!cut) {
        for (i = 0; i < out.length; i++) if (out[i].id === "take" || out[i].id === "takep" || out[i].id === "takeb") { var t = out.splice(i, 1)[0]; out.unshift(t); break; }
    }
    return out;
};

GL.flipAimTarget = function () {
    var m = R.heldToolMeshes.right || R.heldToolMeshes.left;
    if (m && m.userData.type !== "wallpaper_piece") { R.toggleRestPose(m); this.showHintText("Поза изменена: " + (m.userData.upright ? "вертикально" : "горизонтально")); return; }
    if (m && m.userData.type === "wallpaper_piece") { R.toggleRollOrientation(m); this.renderHeldItems(); return; }
    var t = this.currentTarget();
    if (!t) { this.showHintText("Возьми предмет в руку или наведись на него — F меняет позу"); return; }
    R.toggleRestPose(t.obj);
};

document.addEventListener("wheel", function (e) {
    if (!GL.isLocked || (GL.menu && GL.menu.open)) return;
    var held = R.heldToolMeshes.right || R.heldToolMeshes.left;
    var t = GL.currentTarget();
    var obj = held || (t ? t.obj : null);
    if (!obj || obj.userData.type === "surface" || obj.userData.type === "wallpaper") return;
    e.stopImmediatePropagation(); e.preventDefault();
    var dir = e.deltaY > 0 ? 1 : -1;
    var step = (Math.PI / 12) / (1 + mass(obj) * 0.11);
    if (obj.userData._vmActive && obj.userData._vm) {
        if (e.shiftKey) obj.userData._vm.pitch = clamp(obj.userData._vm.pitch + dir * step, -1.4, 1.4);
        else obj.userData._vm.yaw += dir * step;
        return;
    }
    var axis = e.shiftKey ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    obj.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, dir * step));
    if (obj.userData.upright) obj.userData.yaw = (obj.userData.yaw || 0) + dir * step;
    obj.userData._watchQ = obj.quaternion.clone(); obj.userData._watchT = performance.now();
    if (R.clampToRoom) R.clampToRoom(obj);
}, { capture: true, passive: false });

document.addEventListener("keydown", function (e) {
    if (e.code !== "KeyI" || e.repeat) return;
    var m = R.heldToolMeshes.right || R.heldToolMeshes.left || (R.trashBag && R.trashBag.userData.isCarried ? R.trashBag : null);
    if (!m) { GL.showHintText("Руки пусты — нечего осматривать"); return; }
    if (window.IS) window.IS.card(m);
});

window.Hooks.onInfo(function (o, ud) {
    if (!ud || !ud._vm) return [];
    return [{ k: "Масса", v: mass(o).toFixed(1) + " кг" }, { k: "Хват", v: ud._vm.two ? "двумя руками" : "одной рукой" }];
});
var keys = document.querySelector(".lock-keys");
if (keys && !keys.querySelector("[data-i]")) {
    var d = document.createElement("div"); d.setAttribute("data-i", "1");
    d.innerHTML = "<kbd>I</kbd><span>осмотреть предмет в руке</span>"; keys.appendChild(d);
    var d2 = document.createElement("div");
    d2.innerHTML = "<kbd>Колесо</kbd><span>поворот (тяжёлое — медленнее), Shift — наклон</span>"; keys.appendChild(d2);
}
})();
` .trim() + '\n', 'utf8');

let h = fs.readFileSync('index.html', 'utf8').replace(/^\uFEFF/, '');
if (!h.includes('js/systems/hands.js')) {
  h = h.replace('</body>', '<script src="js/systems/hands.js"></script>\n</body>');
  fs.writeFileSync('index.html', '\uFEFF' + h, 'utf8');
}
let cp = fs.existsSync('PROJECT_CONTEXT.md') ? 'PROJECT_CONTEXT.md' : (fs.existsSync('docs/PROJECT_CONTEXT.md') ? 'docs/PROJECT_CONTEXT.md' : null);
if (cp) {
  let p = fs.readFileSync(cp, 'utf8').replace(/^\uFEFF/, '');
  if (!p.includes('G: руки и хват')) {
    const e = `### 2026-11-22 (G: руки и хват)
- ✅ Исправлено: E по рулону больше не меняет позу — только F; E берёт предмет
- ✅ Предмет в активной руке ВИДЕН: меш возвращается в сцену, нормализуется по габаритам, стоит внизу по центру
- ✅ Покачивание от ходьбы и инерция от мыши, рабочая подача вперёд во время прохода
- ✅ Колесо вращает любой предмет вокруг оси, шаг зависит от массы; Shift — наклон; работает и в руке, и на полу
- ✅ I — карточка информации о предмете в руке, не бросая его
- ✅ Двуручный хват: масса ≥ 8 кг занимает обе руки, второй предмет не взять
`;
    p = /#+\s*История изменений/.test(p) ? p.replace(/(#+\s*История изменений\s*\n)/, '$1' + e) : p + '\n\n## История изменений\n' + e;
    fs.writeFileSync(cp, '\uFEFF' + p, 'utf8');
  }
}
try { execSync('"' + process.execPath + '" --check js/systems/hands.js"'); ck(true, 'node --check js/systems/hands.js'); } catch (e) { ck(false, 'синтаксис hands.js'); }
const h2 = fs.readFileSync('index.html', 'utf8');
ck(h2.indexOf('js/systems/soak.js') < h2.indexOf('js/systems/hands.js'), 'index.html: hands после остальных систем');
ck(fs.readFileSync('js/systems/hands.js', 'utf8').includes('stopImmediatePropagation'), 'колесо перехватывает старый обработчик');
console.log(FAIL ? '\n❌ ОТКАЗ — пришли вывод.' : '\n🎉 Готово. Ctrl+Shift+R.');
console.log('Тест: E по рулону — берётся, поза НЕ меняется. F — вертикально/горизонтально. Предмет виден внизу по центру, качается при ходьбе. Колесо — крутит (канистра 14 кг медленнее ножа 0.2 кг), Shift — наклон. I — инфа о предмете в руке. Ведро/канистра ≥8 кг — двуручный хват.');