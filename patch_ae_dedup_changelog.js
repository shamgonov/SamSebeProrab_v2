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

/* ---------- 1. hooks.js: дедуп в шине actions ---------- */
let h = rd('js/core/hooks.js');
const newActions = `actions: function (o, u) {
        var r = [], seen = {};
        for (var i = 0; i < this._act.length; i++) {
            var a;
            try { a = this._act[i](o, u); } catch (e) { console.error('[hook act #' + i + ']', e.message); continue; }
            if (!a || !a.length) continue;
            for (var j = 0; j < a.length; j++) {
                var it = a[j], key = (it.id || it.label || '').toLowerCase();
                if (!key || seen[key]) continue;
                seen[key] = 1; r.push(it);
            }
        }
        return r;
    },`;
const la = findMethod(h, 'actions');
if (la) { h = h.slice(0, la.start) + newActions + h.slice(la.end); ck(true, 'hooks.js: actions переписан с дедупом'); }
else ck(false, 'hooks.js: метод actions не найден');
wr('js/core/hooks.js', h);

/* ---------- 2. changelog.js ---------- */
wr('js/core/changelog.js', `
/* js/core/changelog.js — история обновлений. Баннер и панель N читают отсюда. */
window.CHANGELOG = [
  { ver: "2026-11-22-dedup", date: "22.11", items: [
    "Убраны дубли в меню действий (шина теперь фильтрует одинаковые пункты)",
    "Панель тестировщика открывается по клавише T (кнопки-хака больше нет)",
    "Список предметов сверху убран — управление есть на стартовом экране",
    "История обновлений: баннер + клавиша N"
  ]},
  { ver: "2026-11-22-night", date: "22.11", items: [
    "Размотка рулона обоев (удерживай E)",
    "Звуки канистры: бульканье, слив, крышка",
    "Размер предмета больше не скачет при взятии/установке",
    "Клавиша I — карточка предмета только на наведённый объект"
  ]}
];
window.CHANGELOG_VERSION = window.CHANGELOG[0].ver;
`);

/* ---------- 3. index.html: баннер + панель N на основе changelog ---------- */
let html = rd('index.html');

// убираем старый хардкод-баннер, если есть
html = html.replace(/<div id="update-banner"[\s\S]*?<\/script>\n?/, '');
if (html.includes('js/core/changelog.js') === false) {
  html = html.replace('</body>', '<script src="js/core/changelog.js"></script>\n</body>');
}

const bannerBlock = `
<div id="update-banner" style="display:none;position:fixed;top:0;left:0;right:0;background:linear-gradient(90deg,#ffb020,#ff7043);color:#1a1206;padding:10px 18px;z-index:9999;box-shadow:0 4px 12px rgba(0,0,0,.3);">
  <div style="max-width:1200px;margin:0 auto;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
    <div><strong>🎉 Новое обновление</strong> <span id="ub-ver" style="margin-left:8px;font-weight:700;"></span></div>
    <div style="display:flex;gap:8px;">
      <button id="ub-what" style="background:rgba(26,18,6,.15);color:#1a1206;border:1px solid #1a1206;padding:7px 14px;border-radius:6px;font-weight:700;cursor:pointer;">Что нового</button>
      <button id="ub-reload" style="background:#1a1206;color:#ffb020;border:none;padding:7px 14px;border-radius:6px;font-weight:700;cursor:pointer;">Обновить</button>
    </div>
  </div>
</div>
<div id="changelog-panel" style="display:none;position:fixed;top:50px;left:10px;width:360px;max-height:75vh;overflow-y:auto;background:rgba(20,27,38,.97);color:#e8edf4;padding:15px;border-radius:10px;z-index:200;font-size:13px;line-height:1.55;border:1px solid rgba(79,195,247,.4);box-shadow:0 16px 44px rgba(0,0,0,.6);">
  <h3 style="margin:0 0 10px;color:#4fc3f7;font-size:15px;">📜 История обновлений (N — закрыть)</h3>
  <div id="changelog-body"></div>
</div>
<script>
(function(){
  var CL = window.CHANGELOG || [];
  var ver = window.CHANGELOG_VERSION || (CL[0] && CL[0].ver) || '';
  var body = document.getElementById('changelog-body');
  if (body) body.innerHTML = CL.map(function(c){
    return '<div style="margin-bottom:12px;"><div style="color:#ffb020;font-weight:800;font-size:12px;">'+c.date+' · '+c.ver+'</div><ul style="margin:4px 0 0;padding-left:18px;font-size:11.5px;color:#c3cedb;">'+c.items.map(function(i){return '<li>'+i+'</li>';}).join('')+'</ul></div>';
  }).join('');
  function openCL(){ var p=document.getElementById('changelog-panel'); if(p) p.style.display = p.style.display==='none'?'block':'none'; }
  document.addEventListener('keydown', function(e){ if(e.code==='KeyN'&&!e.repeat) openCL(); });
  var bw=document.getElementById('ub-what'); if(bw) bw.onclick=openCL;
  var br=document.getElementById('ub-reload'); if(br) br.onclick=function(){ localStorage.setItem('lastVersion', ver); location.reload(true); };
  if (localStorage.getItem('lastVersion') !== ver) {
    var b=document.getElementById('update-banner'); if(b) b.style.display='block';
    var v=document.getElementById('ub-ver'); if(v) v.textContent=ver;
  } else { localStorage.setItem('lastVersion', ver); }
})();
</script>
`;
html = html.replace('</body>', bannerBlock + '</body>');
wr('index.html', html);

/* ---------- 4. tester-menu.js: убрать свой баннер-версию, оставить T ---------- */
// (tester-menu уже без кнопки, T работает — не трогаем)

/* ---------- проверки ---------- */
['js/core/hooks.js', 'js/core/changelog.js'].forEach(f => {
  try { execSync('"' + process.execPath + '" --check "' + f + '"'); ck(true, 'node --check ' + f); } catch (e) { ck(false, f); }
});
const h2 = rd('js/core/hooks.js');
ck(h2.includes('seen[key]'), 'hooks.js: дедуп активен');
const html2 = rd('index.html');
ck(html2.includes('changelog.js') && html2.includes('KeyN'), 'index.html: changelog + клавиша N');
ck(!/id="update-banner"[\s\S]*?2026-11-22-night/.test(html2), 'index.html: старый хардкод-баннер убран');

console.log(FAIL ? '\n❌ ОТКАЗ — пришли вывод.' : '\n🎉 Готово. Ctrl+Shift+R.');
console.log('Тест: 1) Наведись на пол/валик → удерживай E → "Информация о предмете" ТЕПЕРЬ ОДНА строка. 2) Баннер "Новое обновление" всплывёт (новая версия). 3) Кнопка "Что нового" или клавиша N → список всех изменений. 4) T → панель тестировщика.');