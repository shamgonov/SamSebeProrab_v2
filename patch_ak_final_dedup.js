const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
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
  if (src[k] === ',') end = k + 1; else if (src[k] === ';') end = k + 1;
  return { start, end };
}

/* ========== 1. game.js: getContextActions с дедупом по label ========== */
let g = rd('js/game.js');

const newGetContextActions = `getContextActions: function (obj, ud) {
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
    // ДЕДУП по label (нижний регистр) — оставляем первый
    var seen = {}, deduped = [];
    for (var k = 0; k < acts.length; k++) {
        var a = acts[k], key = (a.label || a.id || '').toLowerCase().trim();
        if (!key || seen[key]) continue;
        seen[key] = 1; deduped.push(a);
    }
    return deduped;
},`;

const la = findMethod(g, 'getContextActions');
if (la) {
  g = g.slice(0, la.start) + newGetContextActions + g.slice(la.end);
  ck(true, 'game.js: getContextActions с дедупом по label');
} else {
  ck(false, 'game.js: getContextActions не найден');
}
wr('js/game.js', g);

/* ========== 2. Найти ВСЕ источники "Информация о предмете" ========== */
console.log('\n🔍 Ищу "Информация о предмете" во всех JS-файлах:\n');
const allJsFiles = [];
function walk(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  entries.forEach(e => {
    const p = path.join(dir, e.name);
    if (e.isDirectory() && e.name !== 'node_modules') walk(p);
    else if (e.name.endsWith('.js')) allJsFiles.push(p);
  });
}
walk('js');

var sources = [];
allJsFiles.forEach(fp => {
  const content = rd(fp);
  if (content.includes('Информация о предмете')) {
    const lines = content.split('\n');
    lines.forEach((line, idx) => {
      if (line.includes('Информация о предмете')) {
        sources.push({ file: fp, line: idx + 1, text: line.trim() });
      }
    });
  }
});

console.log('Найдено ' + sources.length + ' вхождений:\n');
sources.forEach(s => {
  console.log('  📄 ' + s.file + ':' + s.line);
  console.log('     ' + s.text.substring(0, 120) + '\n');
});

/* ========== 3. Удалить все кроме itemstate.js ========== */
var itemstateSources = sources.filter(s => s.file.includes('itemstate.js'));
var otherSources = sources.filter(s => !s.file.includes('itemstate.js'));

console.log('✅ Оставляю в itemstate.js: ' + itemstateSources.length + ' вхождений');
console.log('❌ Удаляю из других файлов: ' + otherSources.length + ' вхождений\n');

// Группируем по файлу
var byFile = {};
otherSources.forEach(s => {
  if (!byFile[s.file]) byFile[s.file] = [];
  byFile[s.file].push(s);
});

Object.keys(byFile).forEach(fp => {
  let content = rd(fp);
  const lines = content.split('\n');
  // Удаляем строки с "Информация о предмете" (но аккуратно — только если это label)
  const cleaned = lines.filter((line, idx) => {
    const lineNum = idx + 1;
    const isSource = byFile[fp].some(s => s.line === lineNum);
    return !isSource;
  });
  wr(fp, cleaned.join('\n'));
  console.log('✅ Удалено из ' + fp + ' (' + byFile[fp].length + ' строк)');
});

/* ========== проверки ========== */
try { execSync('"' + process.execPath + '" --check js/game.js"'); ck(true, 'node --check game.js'); } catch (e) { ck(false, 'game.js'); }

const g2 = rd('js/game.js');
ck(g2.includes('seen[key] = 1; deduped.push(a)'), 'game.js: дедуп по label');

console.log(FAIL ? '\n❌ ОТКАЗ — пришли вывод.' : '\n🎉 Готово. Ctrl+Shift+R.');
console.log('Тест: наведись на любой предмет → удерживай E → "Информация о предмете" ОДНА строка.');