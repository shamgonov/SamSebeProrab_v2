const fs = require('fs'), { execSync } = require('child_process');
let FAIL = false; const ck = (o, m) => { console.log((o ? '✅ ЧЕК ' : '❌ ОТКАЗ ') + m); if (!o) FAIL = true; };
const rd = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const wr = (f, s) => fs.writeFileSync(f, '\uFEFF' + s, 'utf8');

/* ---------- 1. itemstate.js: убрать дубль "Информация о предмете" ---------- */
let is = rd('js/systems/itemstate.js');

// Находим и убираем дублирующийся хук onAction
var actionHooks = is.match(/window\.Hooks\.onAction\([\s\S]*?\}\);/g);
if (actionHooks && actionHooks.length > 1) {
  // Оставляем только первый, убираем остальные
  var firstHook = actionHooks[0];
  var restHooks = actionHooks.slice(1);
  for (var i = 0; i < restHooks.length; i++) {
    is = is.replace(restHooks[i], '');
  }
  ck(true, 'itemstate.js: убран дубль onAction');
} else {
  ck(false, 'itemstate.js: дубль не найден');
}

wr('js/systems/itemstate.js', is);

/* ---------- 2. unroll.js: ослабить проверку свободного места ---------- */
let u = rd('js/systems/unroll.js');

// Уменьшаем MIN_SPACE с 2.0 до 1.0
u = u.replace('var MIN_SPACE = 2.0;', 'var MIN_SPACE = 1.0;');

// Добавляем отладку
u = u.replace(
  'function canUnroll(o) {',
  'function canUnroll(o) {\n    console.log(\'[unroll] проверяем размотку для\', o.userData.type, \'длина:\', o.userData.length);'
);

wr('js/systems/unroll.js', u);

/* ---------- 3. fixes.js: убрать хардкод 2.7 м ---------- */
let f = rd('js/systems/fixes.js');

// Заменяем хардкод на проверку замера
f = f.replace(
  'if (a.id === "cut") {\n            if (!measured) { a.disabled = true; a.reason = "Сначала отмерь рулеткой: ЛКМ точка А, ЛКМ точка Б"; }\n            else { a.label = "Отрезать " + len.toFixed(2) + " м (по замеру)"; }\n        }',
  'if (a.id === "cut") {\n            if (!measured) { a.disabled = true; a.reason = "Сначала отмерь рулеткой: ЛКМ точка А, ЛКМ точка Б"; a.label = "Отрезать полотно (нужен замер)"; }\n            else { a.label = "Отрезать " + len.toFixed(2) + " м (по замеру)"; }\n        }'
);

wr('js/systems/fixes.js', f);

/* ---------- 4. index.html: баннер обновления ---------- */
let html = rd('index.html');

if (!html.includes('update-banner')) {
  var banner = `
<div id="update-banner" style="display:none; position:fixed; top:0; left:0; right:0; background:linear-gradient(90deg,#ffb020,#ff7043); color:#1a1206; padding:12px 20px; z-index:9999; box-shadow:0 4px 12px rgba(0,0,0,0.3);">
    <div style="max-width:1200px; margin:0 auto; display:flex; justify-content:space-between; align-items:center;">
        <div>
            <strong>🎉 Доступно обновление!</strong>
            <span id="update-desc" style="margin-left:10px;">Исправлены баги, добавлены новые функции</span>
        </div>
        <button id="update-btn" style="background:#1a1206; color:#ffb020; border:none; padding:8px 16px; border-radius:6px; font-weight:700; cursor:pointer;">Обновить</button>
    </div>
</div>
<script>
(function() {
    var version = '2026-11-22-night';
    var lastVersion = localStorage.getItem('lastVersion');
    if (lastVersion !== version) {
        document.getElementById('update-banner').style.display = 'block';
        document.getElementById('update-desc').textContent = 'Исправлен размер предметов, добавлены звуки канистры, размотка рулона, I только на наведённый объект';
        document.getElementById('update-btn').onclick = function() {
            localStorage.setItem('lastVersion', version);
            location.reload(true);
        };
    } else {
        localStorage.setItem('lastVersion', version);
    }
})();
</script>
`;
  html = html.replace('<body>', '<body>' + banner);
  wr('index.html', html);
  ck(true, 'index.html: баннер обновления добавлен');
}

/* ---------- 5. tester-menu.js: меню для тестировщиков ---------- */
wr('js/systems/tester-menu.js', `
/* js/systems/tester-menu.js — меню для тестировщиков. */
(function () {
"use strict";
var menu = document.createElement('div');
menu.id = 'tester-menu';
menu.innerHTML = \`
<div id="tester-toggle" style="position:fixed; top:60px; right:10px; background:#2c3e50; color:#ecf0f1; padding:8px 12px; border-radius:6px; cursor:pointer; z-index:100; font-size:12px; font-weight:700;">🧪 Тест</div>
<div id="tester-content" style="display:none; position:fixed; top:100px; right:10px; width:320px; max-height:70vh; overflow-y:auto; background:#2c3e50; color:#ecf0f1; padding:15px; border-radius:8px; z-index:100; font-size:13px; line-height:1.5;">
    <h3 style="margin:0 0 10px 0; color:#ffb020;">🎮 Сам Себе Прораб</h3>
    <p style="margin:0 0 10px 0;">Ты — мастер по ремонту. Твоя задача — сделать ремонт в комнате: снять старые обои, подготовить стены, поклеить новые.</p>
    
    <h4 style="margin:15px 0 8px 0; color:#4fc3f7;">📋 Что попробовать:</h4>
    <ol style="margin:0; padding-left:20px;">
        <li style="margin-bottom:6px;"><strong>Взять инструмент</strong> — наведись на предмет и нажми E</li>
        <li style="margin-bottom:6px;"><strong>Снять обои</strong> — возьми скребок, зажми ЛКМ и води по стене</li>
        <li style="margin-bottom:6px;"><strong>Намочить обои</strong> — возьми валик, обмакни в ведро с водой (R), води по обоям</li>
        <li style="margin-bottom:6px;"><strong>Собрать мусор</strong> — возьми веник и совок, зажми ЛКМ</li>
        <li style="margin-bottom:6px;"><strong>Вынести мусор</strong> — возьми мешок, иди к зелёному кубу у двери</li>
        <li style="margin-bottom:6px;"><strong>Поклеить обои</strong> — возьми рулон, отмерь рулеткой, отрежь ножом, намажь клеем, приклей к стене</li>
    </ol>
    
    <h4 style="margin:15px 0 8px 0; color:#4fc3f7;">🎯 Управление:</h4>
    <div style="font-size:11px; line-height:1.6;">
        <div><kbd style="background:#34495e; padding:2px 6px; border-radius:3px;">WASD</kbd> — ходить</div>
        <div><kbd style="background:#34495e; padding:2px 6px; border-radius:3px;">Мышь</kbd> — смотреть</div>
        <div><kbd style="background:#34495e; padding:2px 6px; border-radius:3px;">E</kbd> — взять/действовать (удерживай для меню)</div>
        <div><kbd style="background:#34495e; padding:2px 6px; border-radius:3px;">ЛКМ</kbd> — работать инструментом (зажми и води)</div>
        <div><kbd style="background:#34495e; padding:2px 6px; border-radius:3px;">Q</kbd> — положить предмет</div>
        <div><kbd style="background:#34495e; padding:2px 6px; border-radius:3px;">R</kbd> — обмакнуть валик</div>
        <div><kbd style="background:#34495e; padding:2px 6px; border-radius:3px;">I</kbd> — осмотреть предмет (наведись сначала)</div>
    </div>
    
    <h4 style="margin:15px 0 8px 0; color:#4fc3f7;">✅ Прогресс:</h4>
    <div id="tester-progress" style="font-size:11px;">Загрузка...</div>
</div>
\`;
document.body.appendChild(menu);

document.getElementById('tester-toggle').onclick = function() {
    var content = document.getElementById('tester-content');
    content.style.display = content.style.display === 'none' ? 'block' : 'none';
};

// Обновляем прогресс каждые 2 секунды
setInterval(function() {
    var data = window.GameData;
    if (!data) return;
    var progress = document.getElementById('tester-progress');
    if (!progress) return;
    
    var tasks = [];
    if (data.rightHand || data.leftHand) tasks.push('✓ Инструмент в руке');
    if (data.trashCount > 0) tasks.push('✓ Мусор собран: ' + data.trashCount);
    if (data.stamina < 100) tasks.push('✓ Работа выполнена (стамина упала)');
    
    progress.innerHTML = tasks.length ? tasks.join('<br>') : 'Начни работу — возьми инструмент (E)';
}, 2000);
})();
`);

/* ---------- 6. index.html: подключить tester-menu ---------- */
html = rd('index.html');
if (!html.includes('js/systems/tester-menu.js')) {
  html = html.replace('</body>', '<script src="js/systems/tester-menu.js"></script>\n</body>');
  wr('index.html', html);
  ck(true, 'index.html: tester-menu подключён');
}

/* ---------- проверки ---------- */
['js/systems/itemstate.js', 'js/systems/unroll.js', 'js/systems/fixes.js', 'js/systems/tester-menu.js'].forEach(f => {
  try { execSync('"' + process.execPath + '" --check "' + f + '"'); ck(true, 'node --check ' + f); } catch (e) { ck(false, f); }
});

const is2 = rd('js/systems/itemstate.js');
var actionCount = (is2.match(/window\.Hooks\.onAction/g) || []).length;
ck(actionCount === 1, 'itemstate.js: ровно один onAction (было ' + actionCount + ')');

console.log(FAIL ? '\n❌ ОТКАЗ — пришли вывод.' : '\n🎉 Готово. Ctrl+Shift+R.');
console.log('Тест: 1) "Информация о предмете" — одна строка. 2) Рулон → удерживай E → "Размотать" (если есть место). 3) Баннер обновления при первом запуске. 4) Кнопка "🧪 Тест" в правом верхнем углу.');