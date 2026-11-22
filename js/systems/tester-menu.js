
/* js/systems/tester-menu.js — панель тестировщика по клавише T. */
(function () {
"use strict";
var content = document.createElement('div');
content.id = 'tester-content';
content.style.cssText = 'display:none;position:fixed;top:50px;left:10px;width:340px;max-height:75vh;overflow-y:auto;background:rgba(20,27,38,.97);color:#e8edf4;padding:15px;border-radius:10px;z-index:200;font-size:13px;line-height:1.55;border:1px solid rgba(255,176,32,.4);box-shadow:0 16px 44px rgba(0,0,0,.6);';
content.innerHTML =
  '<h3 style="margin:0 0 10px;color:#ffb020;font-size:15px;">🧪 Тестовая панель (T — закрыть)</h3>' +
  '<p style="margin:0 0 10px;">Ты мастер по ремонту. Сделай ремонт в комнате: сними старые обои, подготовь стену, наклей новые.</p>' +
  '<h4 style="margin:14px 0 6px;color:#4fc3f7;">Что попробовать:</h4>' +
  '<ol style="margin:0;padding-left:20px;font-size:12px;">' +
  '<li>Подойди к инструменту → нажми E — взять</li>' +
  '<li>Скребок в правую руку → зажми ЛКМ и води по фиолетовым обоям — они сдираются</li>' +
  '<li>Валик в руку → R (обмакнуть в ведро) → зажми ЛКМ и води по обоям — они мокнут и темнеют</li>' +
  '<li>Веник → зажми ЛКМ и води по полу — мусор сметается в кучу</li>' +
  '<li>Совок → зажми ЛКМ по куче → E по мешку — вытряхнуть</li>' +
  '<li>Мешок в руку → иди к зелёному кубу у двери → E — вынести мусор</li>' +
  '<li>Рулетка в руку → ЛКМ точка А, ЛКМ точка Б на рулоне — замер</li>' +
  '<li>Нож в руку → E по размотанному рулону → отрезать по замеру</li>' +
  '</ol>' +
  '<h4 style="margin:14px 0 6px;color:#4fc3f7;">Прогресс:</h4>' +
  '<div id="tester-progress" style="font-size:11px;color:#93a1b1;">—</div>';
document.body.appendChild(content);

document.addEventListener('keydown', function (e) {
  if (e.code === 'KeyT' && !e.repeat) {
    content.style.display = content.style.display === 'none' ? 'block' : 'none';
  }
});

var kl = document.querySelector('.lock-keys');
if (kl && !kl.querySelector('[data-t]')) {
  var d = document.createElement('div'); d.setAttribute('data-t', '1');
  d.innerHTML = '<kbd>T</kbd><span>тестовая панель (для проверки)</span>'; kl.appendChild(d);
}

setInterval(function () {
  var data = window.GameData; if (!data) return;
  var pr = document.getElementById('tester-progress'); if (!pr) return;
  var t = [];
  if (data.rightHand || data.leftHand) t.push('✓ Инструмент в руке');
  if (data.trashCount > 0) t.push('✓ Мусор собран: ' + data.trashCount);
  if (data.stamina < 100) t.push('✓ Работаешь (стамина ' + Math.round(data.stamina) + ')');
  pr.innerHTML = t.length ? t.join('<br>') : 'Начни: подойди к инструменту и нажми E';
}, 1500);
})();
