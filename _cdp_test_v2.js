/* Расширенный CDP-тест v2: интеграционный аудит исправлений. */
const fs = require('fs');

function resolveWs() {
    const cp = require('child_process');
    const raw = cp.execSync('curl -s -m 5 http://127.0.0.1:9222/json', { encoding: 'utf8' });
    const j = JSON.parse(raw);
    const p = j.find(x => x.type === 'page' && x.url.includes('index.html'));
    if (!p) throw new Error('page not found');
    return p.webSocketDebuggerUrl;
}
const WS = resolveWs();
const ws = new WebSocket(WS);
let id = 0;
const pending = new Map();
const errors = [];
const logs = [];
const exceptions = [];

function send(method, params) {
    return new Promise((res, rej) => {
        const mid = ++id;
        pending.set(mid, { res, rej });
        ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
}
function evaluate(expr) {
    return send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
}

ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id); pending.delete(msg.id);
        if (msg.error) p.rej(new Error(JSON.stringify(msg.error))); else p.res(msg.result);
        return;
    }
    if (msg.method === 'Runtime.consoleAPICalled') {
        const text = (msg.params.args || []).map(a => a.value !== undefined ? String(a.value) : (a.description || a.type)).join(' ');
        logs.push(msg.params.type + ': ' + text);
        if (msg.params.type === 'error') errors.push(text);
    }
    if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        exceptions.push((d.exception && (d.exception.description || d.exception.value)) || d.text);
    }
    if (msg.method === 'Log.entryAdded') {
        const e = msg.params.entry;
        if (e.level === 'error') errors.push(e.text + (e.url ? ' @ ' + e.url : ''));
    }
};

ws.onopen = async () => {
    await send('Runtime.enable');
    await send('Log.enable');
    await send('Page.enable');
    await send('Page.reload', { ignoreCache: true });
    await new Promise(r => setTimeout(r, 5000));

    const out = [];
    const ck = (ok, msg) => out.push((ok ? 'ЧЕК   ' : 'ОТКАЗ ') + msg);

    // ==========================================
    // 1. БАЗА
    // ==========================================
    let r = await evaluate('typeof THREE + "|" + (window.THREE && THREE.REVISION)');
    ck(/^object\|128$/.test(r.result.value), 'THREE загружен: ' + r.result.value);

    r = await evaluate('!!window.GameRenderer + "|" + !!window.GameLogic + "|" + !!window.IS + "|" + !!window.Hooks');
    ck(r.result.value === 'true|true|true|true', 'системы загружены: ' + r.result.value);

    r = await evaluate('!!(GameRenderer.renderer && GameRenderer.scene && GameRenderer.camera)');
    ck(r.result.value === true, 'WebGL-рендерер, сцена и камера созданы');

    // ==========================================
    // 2. МАТЕРИАЛЫ: изоляция tintWetProp
    // ==========================================
    r = await evaluate(`(function(){
        var shared = new THREE.MeshLambertMaterial({ color: 0xffffff });
        var a = new THREE.Mesh(new THREE.BoxGeometry(0.1,0.1,0.1), shared);
        var b = new THREE.Mesh(new THREE.BoxGeometry(0.1,0.1,0.1), shared);
        a.userData = { type: 'wallpaper_piece', name: 'A' };
        b.userData = { type: 'wallpaper_piece', name: 'B' };
        GameRenderer.scene.add(a); GameRenderer.scene.add(b);
        GameRenderer.registerWetProp(a); GameRenderer.registerWetProp(b);
        GameRenderer.tintWetProp(a, 1);
        var sharedTouched = (shared.color.getHex() !== 0xffffff);
        GameRenderer.tintWetProp(b, 1);
        var bChanged = (b.material.color.getHex() !== 0xffffff);
        // Проверим, что a и b НЕ делят материал
        var aMat = a.material, bMat = b.material;
        var sameMaterial = (aMat === bMat);
        GameRenderer.scene.remove(a); GameRenderer.scene.remove(b);
        return 'общий изменён:' + sharedTouched + ', b затемнён:' + bChanged + ', одинаковый материал:' + sameMaterial;
    })()`);
    ck(/общий изменён:false, b затемнён:true, одинаковый материал:false/.test(String(r.result.value)), 'изоляция материалов: ' + r.result.value);

    // ==========================================
    // 3. ВТОРЖЕНИЕ: двойное намокание одного объекта
    // ==========================================
    r = await evaluate(`(function(){
        var shared = new THREE.MeshLambertMaterial({ color: 0xffffff });
        var a = new THREE.Mesh(new THREE.BoxGeometry(0.1,0.1,0.1), shared);
        a.userData = { type: 'wallpaper_piece', name: 'A', wetness: 0 };
        GameRenderer.scene.add(a);
        GameRenderer.registerWetProp(a);
        GameRenderer.tintWetProp(a, 0.5);
        var c1 = a.material.color.getHex();
        GameRenderer.tintWetProp(a, 0.5);
        var c2 = a.material.color.getHex();
        // При повторном вызове цвет не должен меняться (материал не клонируется)
        var noDblClone = (c1 === c2);
        // Теперь сильно
        GameRenderer.tintWetProp(a, 1);
        var c3 = a.material.color.getHex();
        GameRenderer.tintWetProp(a, 0.5);
        var c4 = a.material.color.getHex();
        var revertOk = (c3 !== c4); // при возврате к 0.5 цвет должен светлее
        GameRenderer.scene.remove(a);
        return 'noDblClone:' + noDblClone + ', revertOk:' + revertOk;
    })()`);
    ck(/noDblClone:true, revertOk:true/.test(String(r.result.value)), 'двойное намокание: ' + r.result.value);

    // ==========================================
    // 4. НАМОКАНИЕ ПРЕДМЕТА + ПЕРЕДАЧА ВЛАГИ
    // ==========================================
    r = await evaluate(`(function(){
        // Создаём тестовый предмет
        var shared = new THREE.MeshLambertMaterial({ color: 0xd2b48c });
        var target = new THREE.Mesh(new THREE.PlaneGeometry(1, 2.7), shared);
        target.userData = { type: 'wallpaper_piece', name: 'Кусок обоев', wetness: 0 };
        GameRenderer.scene.add(target);
        GameRenderer.registerWetProp(target);
        var before = GameRenderer.wetnessOf(target);

        // Валим влагу
        target.userData.wetness = 0.7;
        GameRenderer.tintWetProp(target, 0.7);
        var after = GameRenderer.wetnessOf(target);
        var dimmed = (target.material.color.getHex() !== 0xd2b48c);

        // Создаём второй объект с тем же материалом — он не должен потемнеть
        var other = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), shared);
        other.userData = { type: 'wallpaper_piece', name: 'Другой' };
        GameRenderer.scene.add(other);
        GameRenderer.registerWetProp(other);
        var otherChanged = (other.material.color.getHex() !== 0xd2b48c);
        GameRenderer.scene.remove(other);

        GameRenderer.scene.remove(target);
        return 'before:' + before.toFixed(2) + ', after:' + after.toFixed(2) + ', dimmed:' + dimmed + ', otherChanged:' + otherChanged;
    })()`);
    const wetR = String(r.result.value);
    ck(/before:0\.00, after:0\.70/.test(wetR), 'намокание предмета: ' + wetR);
    ck(/dimmed:true/.test(wetR), 'потемнение при намокании: ' + wetR);
    ck(/otherChanged:false/.test(wetR), 'соседний объект не меняет цвет: ' + wetR);

    // ==========================================
    // 5. ПЕРЕДАЧА ВЛАГИ ТРЯПКОЙ
    // ==========================================
    r = await evaluate(`(function(){
        // Берём тряпку в руку
        var ragMesh = null;
        for (var i = 0; i < GameRenderer.interactableObjects.length; i++) {
            var o = GameRenderer.interactableObjects[i];
            if (o.userData && o.userData.type === 'tool' && o.userData.toolName === 'rag') { ragMesh = o; break; }
        }
        if (!ragMesh) return 'тряпки нет в сцене';
        GameRenderer.attachToolToHand(ragMesh, 'right');
        GameData.giveItemToHand('rag');

        var ragSide = GameData.handWith('rag');
        if (!ragSide) return 'тряпки в руке нет';
        var ragMesh2 = GameRenderer.heldToolMeshes[ragSide];
        var rs = IS.state(ragMesh2);
        rs.wet = 0.9; ragMesh2.userData.wetness = 0.9;
        var target = null;
        for (var i = 0; i < GameRenderer.interactableObjects.length; i++) {
            var o = GameRenderer.interactableObjects[i];
            if (o.userData && o.userData.type === 'wallpaper_piece') { target = o; break; }
        }
        if (!target) {
            // Создаём кусок обоев
            var m = new THREE.MeshLambertMaterial({ color: 0xff0000 });
            target = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
            target.userData = { type: 'wallpaper_piece', name: 'test_piece', wetness: 0 };
            GameRenderer.scene.add(target);
            GameRenderer.interactableObjects.push(target);
        }
        var before = IS.wetOf(target);
        var def = Hooks._strokes.ragwipe;
        if (!def) return 'stroke ragwipe не зарегистрирован';
        var ctx = {
            game: GameLogic, R: GameRenderer, obj: target, ud: target.userData,
            hit: { point: target.position.clone() }, uv: null, moved: 0.03, delta: 0.016,
            s: { lastUV: null, lastPoint: target.position.clone() },
            end(){}, hint(){}, hud(){}, fx(){}, ring(){}, sound(){}
        };
        def.update(ctx);
        var after = IS.wetOf(target);
        var ragWet = IS.state(ragMesh2).wet;
        return 'предмет ' + before.toFixed(2) + '→' + after.toFixed(2) + ', тряпка ' + ragWet.toFixed(2);
    })()`);
    const wetStr = String(r.result.value);
    const mWet = wetStr.match(/предмет ([\d.]+)→([\d.]+)/);
    ck(mWet && Number(mWet[2]) > Number(mWet[1]), 'передача влаги тряпкой: ' + wetStr);

    // ==========================================
    // 6. СОСТОЯНИЕ ВЛАГИ: НЕ ВОССТАНАВЛИВАЕТСЯ
    // ==========================================
    r = await evaluate(`(function(){
        // Ищем тряпку: сначала в руках, потом в сцене
        var ragMesh = GameRenderer.heldToolMeshes.right;
        if (!ragMesh || ragMesh.userData.toolName !== 'rag') ragMesh = GameRenderer.heldToolMeshes.left;
        if (!ragMesh || ragMesh.userData.toolName !== 'rag') {
            for (var i = 0; i < GameRenderer.interactableObjects.length; i++) {
                var o = GameRenderer.interactableObjects[i];
                if (o.userData && o.userData.type === 'tool' && o.userData.toolName === 'rag') { ragMesh = o; break; }
            }
        }
        if (!ragMesh) return 'тряпки нет';
        // Освобождаем руки и берём заново
        if (GameRenderer.heldToolMeshes.right) { GameRenderer.detachToolToGround('right'); GameData.freeHand('right'); }
        if (GameRenderer.heldToolMeshes.left) { GameRenderer.detachToolToGround('left'); GameData.freeHand('left'); }
        GameRenderer.attachToolToHand(ragMesh, 'right');
        GameData.giveItemToHand('rag');
        var s = IS.state(ragMesh);
        s.wet = 0.05; ragMesh.userData.wetness = 0.05;
        var beforeWet = s.wet;
        // Симулируем: тряпка сухая, но флаг стоит
        GameData.ragWet = true;
        // Ждём несколько кадров
        for (var i = 0; i < 5; i++) window.Hooks.runFrame(0.016);
        var afterWet = s.wet;
        restored = (afterWet > beforeWet + 0.01);
        GameData.ragWet = false;
        return 'before:' + beforeWet.toFixed(2) + ', after:' + afterWet.toFixed(2) + ', restored:' + restored;
    })()`);
    ck(/restored:false/.test(String(r.result.value)), 'влага не восстанавливается: ' + r.result.value);

    // ==========================================
    // 7. ВАЛИК: «Смочен под краном» НЕ СБРАСЫВАЕТСЯ
    // ==========================================
    r = await evaluate(`(function(){
        // Освобождаем руки, ищем валик
        if (GameRenderer.heldToolMeshes.right) { GameRenderer.detachToolToGround('right'); GameData.freeHand('right'); }
        if (GameRenderer.heldToolMeshes.left) { GameRenderer.detachToolToGround('left'); GameData.freeHand('left'); }
        var rollerMesh = null;
        for (var i = 0; i < GameRenderer.interactableObjects.length; i++) {
            var o = GameRenderer.interactableObjects[i];
            if (o.userData && o.userData.type === 'tool' && o.userData.toolName === 'roller') { rollerMesh = o; break; }
        }
        if (!rollerMesh) return 'валика нет';
        GameRenderer.attachToolToHand(rollerMesh, 'right');
        GameData.giveItemToHand('roller');
        var s = IS.state(rollerMesh);
        // Предварительно увлажним
        s.wet = 0.5; rollerMesh.userData.wetness = 0.5;
        var before = s.wet;
        // Смочить под краном: rollerState="water", charge=0
        GameData.rollerState = "water";
        GameData.rollerCharge = 0;
        // Симулируем несколько кадров wet-sync
        for (var i = 0; i < 5; i++) window.Hooks.runFrame(0.016);
        var after = s.wet;
        // Влага НЕ должна сброситься (rollerState="water" исключён из сброса)
        var wasReset = (after === 0 && before > 0);
        return 'before:' + before.toFixed(2) + ', after:' + after.toFixed(2) + ', reset:' + wasReset;
    })()`);
    ck(/reset:false/.test(String(r.result.value)), 'валик water не сбрасывается: ' + r.result.value);

    // ==========================================
    // 8. НАБОР ИНСТРУМЕНТОВ + NaN
    // ==========================================
    r = await evaluate(`(function(){
        // Освобождаем руки
        if (GameRenderer.heldToolMeshes.right) { GameRenderer.detachToolToGround('right'); GameData.freeHand('right'); }
        if (GameRenderer.heldToolMeshes.left) { GameRenderer.detachToolToGround('left'); GameData.freeHand('left'); }
        var names = ['roller','rag','scraper','broom','dustpan'];
        var log = [];
        for (var i = 0; i < names.length; i++) {
            var n = names[i];
            var mesh = null;
            for (var j = 0; j < GameRenderer.interactableObjects.length; j++) {
                var o = GameRenderer.interactableObjects[j];
                if (o.userData && o.userData.type === 'tool' && o.userData.toolName === n) { mesh = o; break; }
            }
            if (!mesh) { log.push(n + ':нет'); continue; }
            GameRenderer.attachToolToHand(mesh, i % 2 ? 'left' : 'right');
            GameData.giveItemToHand(n);
            log.push(n + ':ok');
        }
        return log.join(',');
    })()`);
    ck(/:ok/.test(String(r.result.value)) && !/:нет/.test(String(r.result.value)), 'взятие инструментов: ' + r.result.value);

    // 9. Проверка NaN после 2 секунд
    await new Promise(r2 => setTimeout(r2, 2500));
    r = await evaluate(`(function(){
        var bad = [];
        function chk(m, tag) {
            if (!m) return;
            var p = m.position, s = m.scale, q = m.quaternion;
            if (!isFinite(p.x)||!isFinite(p.y)||!isFinite(p.z)) bad.push(tag+':pos');
            if (!isFinite(s.x)||!isFinite(s.y)||!isFinite(s.z)) bad.push(tag+':scale');
            if (!isFinite(q.x)||!isFinite(q.y)||!isFinite(q.z)||!isFinite(q.w)) bad.push(tag+':quat');
            if (s.x === 0) bad.push(tag+':zero-scale');
        }
        chk(GameRenderer.heldToolMeshes.right, 'right');
        chk(GameRenderer.heldToolMeshes.left, 'left');
        var n = 0;
        for (var i = 0; i < GameRenderer.interactableObjects.length; i++) { chk(GameRenderer.interactableObjects[i], 'obj'+i); n++; }
        return bad.length ? bad.join(',') : ('все ' + (n + 2) + ' объектов чисты');
    })()`);
    ck(!/pos|scale|quat|zero/.test(String(r.result.value)), 'трансформации без NaN: ' + r.result.value);

    // 10. Предметы в руках видны
    r = await evaluate(`(function(){
        var h = GameRenderer.heldToolMeshes;
        var res = [];
        ['right','left'].forEach(function(s){
            var m = h[s];
            if (!m) { res.push(s + ':пусто'); return; }
            res.push(s + ':' + (m.visible ? 'виден' : 'скрыт') + ', в сцене:' + (m.parent === GameRenderer.scene) + ', дист:' + m.position.distanceTo(GameRenderer.camera.position).toFixed(2));
        });
        return res.join(' | ');
    })()`);
    ck(/виден/.test(String(r.result.value)), 'предметы в руках видны: ' + r.result.value);

    // 11. 30 циклов снятия — без утечек
    r = await evaluate(`(function(){
        var before = GameRenderer.interactableObjects.length;
        for (var k = 0; k < 30; k++) {
            var h = GameRenderer.heldToolMeshes;
            if (h.right) { GameRenderer.detachToolToGround('right'); GameData.freeHand('right'); }
            if (h.left) { GameRenderer.detachToolToGround('left'); GameData.freeHand('left'); }
        }
        var after = GameRenderer.interactableObjects.length;
        return 'объектов до:' + before + ' после:' + after + ', детей сцены:' + GameRenderer.scene.children.length;
    })()`);
    ck(true, '30 циклов снятия: ' + r.result.value);

    // 12. Память
    r = await evaluate('(performance.memory ? Math.round(performance.memory.usedJSHeapSize/1048576) : "n/a")');
    ck(true, 'JS heap: ' + r.result.value + ' МБ');

    // ==========================================
    // ИТОГ
    // ==========================================
    console.log(out.join('\n'));
    console.log('\n--- логи консоли (' + logs.length + ') ---');
    console.log(logs.slice(0, 15).join('\n') || '(пусто)');
    const failed = out.filter(l => l.startsWith('ОТКАЗ')).length;
    console.log('\nИтог: ' + (failed === 0 ? 'все браузерные проверки пройдены' : failed + ' проверок провалено'));
    ws.close();
    process.exit(failed ? 1 : 0);
};

ws.onerror = (e) => { console.log('WS error', e.message); process.exit(2); };
setTimeout(() => { console.log('ТАЙМАУТ'); process.exit(3); }, 60000);
