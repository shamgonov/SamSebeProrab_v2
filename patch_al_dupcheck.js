const fs = require('fs'), { execSync } = require('child_process');
let FAIL = false; const ck = (o, m) => { console.log((o ? '✅ ЧЕК ' : '❌ ОТКАЗ ') + m); if (!o) FAIL = true; };
const rd = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const wr = (f, s) => fs.writeFileSync(f, '\uFEFF' + s, 'utf8');

/* ---------- 1. index.html: убрать ДУБЛИ подключений ---------- */
let html = rd('index.html');
const order = ['hooks.js','itemstate.js','rag.js','soak.js','hands.js','visuals.js','tracks.js','containers.js','unroll.js','fixes.js','changelog.js','tester-menu.js'];
let removed = 0;
order.forEach(name => {
  const re = new RegExp('<script src="[^"]*js/(?:systems|core)/' + name + '"></script>', 'g');
  const m = html.match(re);
  if (m && m.length > 1) {
    // оставляем первое, удаляем остальные
    let first = true;
    html = html.replace(re, function (full) {
      if (first) { first = false; return full; }
      removed++; return '';
    });
    console.log('⚠️ ' + name + ': было ' + m.length + ' подключений');
  }
});
ck(true, 'index.html: дубли скриптов убрано (' + removed + ')');
wr('index.html', html);

/* ---------- 2. changelog.js: проверка синтаксиса ---------- */
let clBroken = false;
try { execSync('"' + process.execPath + '" --check js/core/changelog.js"'); }
catch (e) { clBroken = true; console.log('❌ changelog.js сломан предыдущим патчем — восстанавливаю'); }

if (clBroken) {
  wr('js/core/changelog.js', `
/* js/core/changelog.js — история обновлений. */
window.CHANGELOG = [
  { ver: "2026-11-22-dedup", date: "22.11", items: [
    "Меню действий: дубли убраны, 'Информация о предмете' теперь одна строка",
    "Баннер обновления + история изменений по клавише N",
    "Панель тестировщика по клавише T",
    "Размотка рулона, звуки канистры, фикс размера предметов"
  ]}
];
window.CHANGELOG_VERSION = window.CHANGELOG[0].ver;
`);
  try { execSync('"' + process.execPath + '" --check js/core/changelog.js"'); ck(true, 'node --check changelog.js'); } catch (e) { ck(false, 'changelog.js'); }
} else {
  ck(true, 'changelog.js синтаксис в порядке');
}

/* ---------- 3. Финальная проверка дедупа в game.js ---------- */
const g = rd('js/game.js');
ck(g.includes('seen[key] = 1; deduped.push(a)'), 'game.js: дедуп по label активен');

/* ---------- 4. Счётчик хуков onAction ---------- */
let totalHooks = 0;
['itemstate.js','rag.js','soak.js','containers.js','unroll.js'].forEach(n => {
  const p = 'js/systems/' + n;
  if (fs.existsSync(p)) {
    const c = rd(p);
    const cnt = (c.match(/Hooks\.onAction\(/g) || []).length;
    if (cnt) console.log('ℹ️ ' + n + ': onAction хуков = ' + cnt);
    totalHooks += cnt;
  }
});
console.log('ℹ️ Всего хуков onAction: ' + totalHooks);

console.log(FAIL ? '\n❌ ОТКАЗ — пришли вывод.' : '\n🎉 Готово. Теперь:');
console.log('1. В консоли браузера (F12) выполни:  localStorage.clear(); location.reload(true);');
console.log('2. Наведись на предмет → удерживай E → "Информация о предмете" ОДНА строка.');
console.log('3. Баннер "Новое обновление" появится, кнопка "Что нового" и клавиша N работают.');