const fs = require('fs'), { execSync } = require('child_process');
let FAIL = false; const ck = (o, m) => { console.log((o ? '✅ ЧЕК ' : '❌ ОТКАЗ ') + m); if (!o) FAIL = true; };
const rd = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const wr = (f, s) => fs.writeFileSync(f, '\uFEFF' + s, 'utf8');

function findMethod(src, name) {
  const re = new RegExp('(^|[\\s,{])' + name + '\\s*:\\s*function\\s*\\(', 'm');
  const m = re.exec(src); if (!m) return null;
  const start = m.index + m[1].length;
  const p = src.indexOf(')', m.index + m[0].length - 1);
  let i = src.indexOf('{', p); if (i < 0) return null;
  let depth = 0, j = i, inS = null, inLC = false, inBC = false;
  for (; j < src.length; j++) {
    const c = src[j], n = src[j + 1];
    if (inLC) { if (c === '\n') inLC = false; continue; }
    if (inBC) { if (c === '*' && n === '/') { inBC = false; j++; } continue; }
    if (inS) { if (c === '\\') { j++; continue; } if (c === inS) inS = null; continue; }
    if (c === '/' && n === '/') { inLC = true; j++; continue; }
    if (c === '/' && n === '*') { inBC = true; j++; continue; }
    if (c === "'" || c === '"' || c === '`') { inS = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) { j++; break; } }
  }
  let end = j, k = end;
  while (k < src.length && /\s/.test(src[k])) k++;
  if (src[k] === ',') end = k + 1;
  return { start, end };
}
function setMethod(src, name, code) {
  const l = findMethod(src, name);
  if (!l) { ck(false, 'метод не найден: ' + name); return src; }
  return src.slice(0, l.start) + code + src.slice(l.end);
}

/* ---------- game.js ---------- */
let g = rd('js/game.js');

// 1. takeToolToHand: сброс lastHit и меню
g = setMethod(g, 'takeToolToHand', `takeToolToHand: function (obj, ud) {
    var data = window.GameData;
    var side = data.giveItemToHand(ud.toolName, this.preferredHand);
    if (!side) {
        window.GameData.ui.currentHint = "Руки заняты, сначала освободи";
        window.GameData.ui.hintVisible = true;
        this.renderHint();
        return;
    }
    window.GameRenderer.attachToolToHand(obj, side);
    data.addHistory("Взято в " + this.handLabel(side) + " руку: " + ud.name);
    this.renderHeldItems();
    this.lastHit = null;
    if (this.closeMenu) this.closeMenu();
    if (window.GameData.ui) { window.GameData.ui.currentHint = ""; window.GameData.ui.hintVisible = false; }
    this.renderHint();
},`);

// 2. Q: флаг закрытия меню
g = setMethod(g, 'setupInput', `setupInput: function () {
    var self = this;
    this._qClosedMenu = false;
    document.addEventListener("keydown", function (e) {
        if (e.code === "Tab") e.preventDefault();
        if (self.menu && self.menu.open) {
            if (e.repeat) return;
            if (e.code === "KeyW" || e.code === "ArrowUp") { self.moveMenu(-1); return; }
            if (e.code === "KeyS" || e.code === "ArrowDown") { self.moveMenu(1); return; }
            if (e.code === "KeyE" || e.code === "Enter" || e.code === "Space") { self.keys.e = true; self.confirmMenu(); return; }
            if (e.code === "KeyQ" || e.code === "Escape") { self.closeMenu(); self._qClosedMenu = true; return; }
            var n = parseInt(e.key, 10);
            if (n >= 1 && n <= self.menu.items.length) { self.menu.index = n - 1; self.confirmMenu(); return; }
            return;
        }
        switch (e.code) {
            case "KeyW": self.keys.w = true; break;
            case "KeyA": self.keys.a = true; break;
            case "KeyS": self.keys.s = true; break;
            case "KeyD": self.keys.d = true; break;
            case "KeyE":
                if (e.repeat) return;
                self.keys.e = true; self.eHeldAt = performance.now();
                if (window.GameAudio) window.GameAudio.resume();
                break;
            case "KeyQ":
                if (e.repeat) return;
                self.keys.q = true;
                self.qHeldAt = performance.now();
                if (self.process) { self.cancelProcess(); return; }
                break;
            case "KeyR": if (!e.repeat) self.quickChargeRoller(); break;
            case "KeyF": if (!e.repeat) self.flipAimTarget(); break;
            case "KeyM": if (!e.repeat) self.toggleSound(); break;
            case "KeyH": if (!e.repeat) self.toggleTasks(); break;
            case "KeyI": if (!e.repeat) { var m2 = window.GameRenderer.heldToolMeshes.right || window.GameRenderer.heldToolMeshes.left; if (m2 && window.IS) window.IS.card(m2); } break;
            case "Tab": if (!e.repeat) self.swapHands(); break;
        }
    });
    document.addEventListener("keyup", function (e) {
        switch (e.code) {
            case "KeyW": self.keys.w = false; break;
            case "KeyA": self.keys.a = false; break;
            case "KeyS": self.keys.s = false; break;
            case "KeyD": self.keys.d = false; break;
            case "KeyQ":
                var qHeld = performance.now() - (self.qHeldAt || 0);
                self.keys.q = false;
                if (self._qClosedMenu) { self._qClosedMenu = false; return; }
                if (qHeld < 400) { self.dropFromHands(); }
                else {
                    var side = window.GameData.rightHand ? "right" : (window.GameData.leftHand ? "left" : null);
                    if (side && window.GameRenderer.softPlace) {
                        window.GameRenderer.softPlace(side);
                        window.GameData.freeHand(side);
                        self.showHintText("Предмет аккуратно поставлен");
                        self.renderHeldItems();
                    }
                }
                break;
            case "KeyE":
                var held = performance.now() - (self.eHeldAt || 0);
                self.keys.e = false;
                if (self.process) { self.cancelProcess(); break; }
                if (self.menu && self.menu.open) break;
                if (held < (self.HOLD_MS || 260)) {
                    var t = self.currentTarget();
                    if (t && self.strokeKindFor(t.ud)) self.dabAtTarget();
                    else self.primaryAction();
                }
                break;
        }
    });
    var canvas = window.GameRenderer.renderer.domElement;
    document.addEventListener("click", function () {
        if (window.GameAudio) window.GameAudio.resume();
        self.requestLock();
    });
    document.addEventListener("pointerlockerror", function () {
        self._lockFailAt = performance.now();
        self.setLockMsg("Захват отклонён браузером. Подожди 1 секунду и кликни снова.");
    });
    document.addEventListener("mousedown", function (e) {
        if (!self.isLocked) return;
        if (e.button === 0) {
            if (self.menu && self.menu.open) { self.confirmMenu(); return; }
            self.sweeping = true;
            self.beginStroke();
        }
        if (e.button === 2) {
            e.preventDefault();
            if (self.menu && self.menu.open) self.closeMenu();
            else if (window.GameData.handWith("tape_measure")) window.GameRenderer.clearTapeMeasure();
        }
    });
    document.addEventListener("mouseup", function (e) {
        if (e.button === 0) { self.sweeping = false; self.endStroke(); }
    });
    document.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    document.addEventListener("wheel", function (e) {
        if (!self.isLocked) return;
        var dir = e.deltaY > 0 ? 1 : -1;
        if (self.menu && self.menu.open) { self.moveMenu(dir); return; }
        if (self.stroke) return;
        var t = self.currentTarget();
        if (t && window.GameRenderer.rotateObjectYClamped) window.GameRenderer.rotateObjectYClamped(t.obj, dir);
    }, { passive: true });
    document.addEventListener("pointerlockchange", function () {
        self.isLocked = (document.pointerLockElement === canvas);
        self.setOverlay(!self.isLocked);
        if (!self.isLocked) {
            self._lockFailAt = performance.now();
            self.keys.w = self.keys.a = self.keys.s = self.keys.d = false;
            self.keys.e = false; self.keys.q = false; self.sweeping = false;
            self.endStroke();
            if (self.closeMenu) self.closeMenu();
            if (self.process) self.cancelProcess();
        } else { self.setLockMsg(""); }
    });
    document.addEventListener("mousemove", function (e) {
        if (!self.isLocked || (self.menu && self.menu.open)) return;
        self.yaw -= e.movementX * self.mouseSensitivity;
        self.pitch -= e.movementY * self.mouseSensitivity;
        self.pitch = Math.max(-self.pitchLimit, Math.min(self.pitchLimit, self.pitch));
    });
},`);

wr('js/game.js', g);

/* ---------- renderer.js: softPlace с защитой от провала ---------- */
let r = rd('js/render/renderer.js');

if (r.includes('softPlace: function')) {
  r = setMethod(r, 'softPlace', `softPlace: function (side) {
    var mesh = this.heldToolMeshes[side];
    if (!mesh) return null;
    var cam = this.camera;
    var forward = new THREE.Vector3();
    cam.getWorldDirection(forward);
    var pos = cam.position.clone().addScaledVector(forward, 1.0);
    var support = this.findSupport(pos.x, pos.z, cam.position.y + 0.5, mesh, 2.0);
    var restY = mesh.userData.restY || 0;
    pos.y = Math.max(0.05, support.y + restY);
    var halfW = window.GameData.world.roomWidth / 2 - 0.3;
    var halfD = window.GameData.world.roomDepth / 2 - 0.3;
    pos.x = Math.max(-halfW, Math.min(halfW, pos.x));
    pos.z = Math.max(-halfD, Math.min(halfD, pos.z));
    mesh.position.copy(pos);
    mesh.userData.isHeld = false;
    if (mesh.userData.isFlat) mesh.rotation.set(Math.PI / 2, 0, 0);
    else mesh.rotation.set(0, 0, 0);
    if (mesh.userData.velocity) mesh.userData.velocity.set(0, 0, 0);
    this.scene.add(mesh);
    if (this.interactableObjects.indexOf(mesh) === -1) this.interactableObjects.push(mesh);
    this.heldToolMeshes[side] = null;
    return mesh;
},`);
  wr('js/render/renderer.js', r);
}

try { execSync('"' + process.execPath + '" --check js/game.js"'); ck(true, 'node --check game.js'); } catch (e) { ck(false, 'game.js'); }
try { execSync('"' + process.execPath + '" --check js/render/renderer.js"'); ck(true, 'node --check renderer.js'); } catch (e) { ck(false, 'renderer.js'); }

const g2 = rd('js/game.js');
ck(g2.includes('this.lastHit = null'), 'takeToolToHand: сброс lastHit');
ck(g2.includes('this._qClosedMenu = true'), 'Q: флаг закрытия меню');
ck(g2.includes('if (self._qClosedMenu)'), 'Q: пропуск броска после закрытия меню');
ck(rd('js/render/renderer.js').includes('Math.max(0.05, support.y'), 'softPlace: защита от провала');

console.log(FAIL ? '\n❌ ОТКАЗ — пришли вывод.' : '\n🎉 Готово. Ctrl+Shift+R.');
console.log('Тест: возьми предмет → меню не горит. Удерживай E → меню → Q закрывает, предмет остаётся в руке. Короткое Q = бросить. Удержание Q = поставить перед собой.');