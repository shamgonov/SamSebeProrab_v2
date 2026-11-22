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

let g = rd('js/game.js');

// 1. takeToolToHand: полный сброс состояния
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
    // Полный сброс: предмет взят, действие завершено
    this.lastHit = null;
    this.keys.e = false;
    this.eHeldAt = 0;
    this._raycastCooldown = 300; // 300мс без подсказок и меню
    if (this.closeMenu) this.closeMenu();
    if (window.GameData.ui) { window.GameData.ui.currentHint = ""; window.GameData.ui.hintVisible = false; }
    this.renderHint();
},`);

// 2. updateRaycast: кулдаун после действия
g = setMethod(g, 'updateRaycast', `updateRaycast: function () {
    if (this._raycastCooldown > 0) {
        this._raycastCooldown -= 16;
        return;
    }
    var cam = window.GameRenderer.camera;
    this.raycaster.setFromCamera(this.rayCenter, cam);
    var intersects = this.raycaster.intersectObjects(window.GameRenderer.interactableObjects, true);
    if (intersects.length > 0) {
        this.lastHit = intersects[0];
        var resolved = this.resolveInteractable(this.lastHit.object);
        var userData = resolved.userData || {};
        if (this.menu && this.menu.open) { this.renderHint(); return; }
        if (this.process) { this.renderHint(); return; }
        var hint = this.buildHint(userData);
        if (hint) {
            window.GameData.ui.currentHint = this.lastHit.distance > this.interactDistance ? "Подойди ближе" : hint;
            window.GameData.ui.hintVisible = true;
        } else {
            window.GameData.ui.currentHint = ""; window.GameData.ui.hintVisible = false;
        }
    } else {
        this.lastHit = null;
        if (!(this.menu && this.menu.open) && !this.process) { window.GameData.ui.currentHint = ""; window.GameData.ui.hintVisible = false; }
    }
    this.renderHint();
},`);

// 3. updateHoldMenu: проверка кулдауна
g = setMethod(g, 'updateHoldMenu', `updateHoldMenu: function () {
    if (this._raycastCooldown > 0) return;
    if ((this.menu && this.menu.open) || this.process || this.stroke || !this.keys.e) return;
    if (performance.now() - this.eHeldAt >= (this.HOLD_MS || 260)) this.openMenu();
},`);

wr('js/game.js', g);

try { execSync('"' + process.execPath + '" --check js/game.js"'); ck(true, 'node --check game.js'); } catch (e) { ck(false, 'game.js'); }

const g2 = rd('js/game.js');
ck(g2.includes('this._raycastCooldown = 300'), 'кулдаун после взятия');
ck(g2.includes('if (this._raycastCooldown > 0)'), 'пропуск raycast во время кулдауна');
ck(g2.includes('this.keys.e = false'), 'сброс E после взятия');

console.log(FAIL ? '\n❌ ОТКАЗ — пришли вывод.' : '\n🎉 Готово. Ctrl+Shift+R.');
console.log('Тест: возьми предмет → меню не горит, подсказок нет 300мс. Удерживай E на новом объекте → меню откроется. Действие атомарно: выбрал → выполнил → закрылось.');