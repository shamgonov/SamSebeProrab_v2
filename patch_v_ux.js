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

/* ---------- game.js: чистое состояние после действия ---------- */
let g = rd('js/game.js');

// 1. confirmMenu: после выполнения действия — полный сброс
g = setMethod(g, 'confirmMenu', `confirmMenu: function () {
    if (!this.menu || !this.menu.open) return;
    var a = this.menu.items[this.menu.index];
    this.closeMenu();
    this.lastHit = null;
    this.keys.e = false;
    this.eHeldAt = 0;
    if (window.GameData.ui) { window.GameData.ui.currentHint = ""; window.GameData.ui.hintVisible = false; }
    this.startAction(a);
},`);

// 2. primaryAction: после мгновенного действия — сброс
g = setMethod(g, 'primaryAction', `primaryAction: function () {
    var t = this.currentTarget();
    if (!t) { this.showHintText("Подойди ближе и наведись на предмет"); return; }
    var items = this.getContextActions(t.obj, t.ud);
    if (!items.length) { this.showHintText("Нет доступных действий"); return; }
    var pick = null;
    for (var i = 0; i < items.length; i++) if (!items[i].disabled) { pick = items[i]; break; }
    if (!pick) { this.showHintText(items[0].reason || "Недоступно"); if (window.GameAudio) window.GameAudio.fail(); return; }
    this.lastHit = null;
    this.keys.e = false;
    this.eHeldAt = 0;
    if (window.GameData.ui) { window.GameData.ui.currentHint = ""; window.GameData.ui.hintVisible = false; }
    this.startAction(pick);
},`);

// 3. startAction: мгновенные действия тоже сбрасывают состояние
g = setMethod(g, 'startAction', `startAction: function (a) {
    if (!a) return;
    if (a.disabled) { this.showHintText(a.reason || "Недоступно"); if (window.GameAudio) window.GameAudio.fail(); return; }
    if (!a.duration) {
        if (a.run) a.run();
        // Мгновенное действие — сброс состояния
        this.lastHit = null;
        this.keys.e = false;
        this.eHeldAt = 0;
        if (window.GameData.ui) { window.GameData.ui.currentHint = ""; window.GameData.ui.hintVisible = false; }
        return;
    }
    this.process = { a: a, t: 0, dur: a.duration };
    if (this.processEl) {
        this.processEl.classList.add("visible");
        if (this.processLabelEl) this.processLabelEl.textContent = a.progress || a.label;
        if (this.processFillEl) this.processFillEl.style.width = "0%";
        if (this.processPctEl) this.processPctEl.textContent = "0%";
        if (this.processHintEl) this.processHintEl.textContent = "Удерживай E";
    }
},`);

// 4. updateProcess: после завершения — сброс
g = setMethod(g, 'updateProcess', `updateProcess: function (dt) {
    var p = this.process;
    if (!p) return;
    if (!this.keys.e) { this.cancelProcess(); return; }
    p.t += dt;
    if (p.a.onTick) p.a.onTick(dt, p);
    var f = Math.min(1, p.t / p.dur);
    if (p.a.autoDone && p.a.autoDone()) f = 1;
    if (this.processFillEl) this.processFillEl.style.width = Math.round(f * 100) + "%";
    if (this.processPctEl) this.processPctEl.textContent = Math.round(f * 100) + "%";
    if (f >= 1) {
        var a = p.a;
        this.process = null;
        this.lastHit = null;
        this.keys.e = false;
        this.eHeldAt = 0;
        if (this.processEl) this.processEl.classList.remove("visible");
        if (window.GameData.ui) { window.GameData.ui.currentHint = ""; window.GameData.ui.hintVisible = false; }
        if (a.onDone) a.onDone();
        if (window.GameAudio) window.GameAudio.success();
    }
},`);

// 5. cancelProcess: сброс состояния
g = setMethod(g, 'cancelProcess', `cancelProcess: function () {
    var p = this.process;
    if (!p) return;
    this.process = null;
    this.lastHit = null;
    this.keys.e = false;
    this.eHeldAt = 0;
    if (this.processEl) this.processEl.classList.remove("visible");
    if (window.GameData.ui) { window.GameData.ui.currentHint = ""; window.GameData.ui.hintVisible = false; }
    if (p.a.onCancel) p.a.onCancel(); else this.showHintText("Действие прервано");
    if (window.GameAudio) window.GameAudio.fail();
},`);

wr('js/game.js', g);

try { execSync('"' + process.execPath + '" --check js/game.js"'); ck(true, 'node --check game.js'); } catch (e) { ck(false, 'game.js'); }

const g2 = rd('js/game.js');
ck(g2.includes('this.lastHit = null;') && g2.includes('this.keys.e = false;'), 'сброс состояния после действия');
ck(g2.match(/this\.lastHit = null;/g).length >= 4, 'сброс в нескольких местах');

console.log(FAIL ? '\n❌ ОТКАЗ — пришли вывод.' : '\n🎉 Готово. Ctrl+Shift+R.');
console.log('Тест: выбрал действие из меню → выполнилось → меню закрылось, подсказок нет. Короткое E на новом объекте — новое меню. Q закрывает меню, предмет остаётся в руке.');