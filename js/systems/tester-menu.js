
/* js/systems/tester-menu.js — меню для тестировщиков. */
(function () {
"use strict";
var menu = document.createElement('div');
menu.id = 'tester-menu';
menu.innerHTML = `
<div id="tester-toggle" style="position:fixed; top:10px; left:10px; background:#2c3e50; color:#ecf0f1; padding:8px 12px; border-radius:6px; cursor:pointer; z-index:100; font-size:12px; font-weight:700;">🧪 Тест</div>
<div id="tester-content" style="display:none; position:fixed; top:50px; left:10px; width:320px; max-height:70vh; overflow-y:auto; background:#2c3e50; color:#ecf0f1; padding:15px; border-radius:8px; z-index:100; font-size:13px; line-height:1.5;">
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
`;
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
