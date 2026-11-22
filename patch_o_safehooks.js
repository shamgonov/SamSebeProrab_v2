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

g = setMethod(g, 'getContextActions', `getContextActions: function (obj, ud) {
    var R = window.GameRenderer, H = window.Hooks;
    var acts = (typeof this.getContextActionsBase === 'function') ? this.getContextActionsBase(obj, ud) : [];
    if (H && typeof H.actions === 'function') acts = acts.concat(H.actions(obj, ud));
    if (R) {
        var held = [R.heldToolMeshes.right, R.heldToolMeshes.left];
        for (var i = 0; i < held.length; i++) {
            var m = held[i];
            if (!m || !m.userData || m === obj) continue;
            if (H && typeof H.actions === 'function') {
                var hActs = H.actions(m, m.userData);
                for (var j = 0; j < hActs.length; j++) acts.push(hActs[j]);
            }
        }
    }
    return acts;
},`);

wr('js/game.js', g);

try { execSync('"' + process.execPath + '" --check js/game.js"'); ck(true, 'node --check game.js'); } catch (e) { ck(false, 'game.js'); }
const g2 = rd('js/game.js');
ck(g2.includes('H && typeof H.actions'), 'game.js: защита от отсутствия Hooks');
ck(g2.includes('held = [R.heldToolMeshes.right'), 'game.js: цикл по предметам в руке');

console.log(FAIL ? '\n❌ ОТКАЗ — пришли вывод.' : '\n🎉 Готово. Ctrl+Shift+R.');
console.log('Тест: игра стартует без ошибок в консоли. Возьми канистру с клеем в руку → удерживай E → "Вылить клей на пол".');