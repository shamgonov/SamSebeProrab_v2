/* CDP-тест v4: ведро/нож/рулетка/канистры в руках, переключение Tab, реальные сценарии влаги. */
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
        // Провал обязан быть объясним: тащим стек, а не только сообщение
        const frames = ((d.stackTrace && d.stackTrace.callFrames) || [])
            .map(f => (f.functionName || '?') + '@' + (f.url || '').split('/').pop() + ':' + f.lineNumber).join(' <- ');
        const head = (d.exception && (d.exception.description || d.exception.value)) || d.text;
        exceptions.push(head + (frames ? ' << ' + frames : ''));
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
    // 1. ВСЕ ТИПЫ ПРЕДМЕТОВ В РУКАХ (ведро, нож, рулетка, канистра, ванночка)
    // ==========================================
    r = await evaluate(`(function(){
        function freeHands() {
            if (GameRenderer.heldToolMeshes.right) { GameRenderer.detachToolToGround('right'); GameData.freeHand('right'); }
            if (GameRenderer.heldToolMeshes.left) { GameRenderer.detachToolToGround('left'); GameData.freeHand('left'); }
        }
        function findByType(t) {
            for (var i = 0; i < GameRenderer.interactableObjects.length; i++) {
                var o = GameRenderer.interactableObjects[i];
                if (o.userData && o.userData.type === t) return o;
            }
            return null;
        }
        var log = [];
        var tests = [['bucket','bucket'], ['knife','knife'], ['tape_measure','tape_measure'], ['primer_can','primer_can'], ['tray','tray']];
        for (var i = 0; i < tests.length; i++) {
            freeHands();
            var obj = findByType(tests[i][0]);
            if (!obj) { log.push(tests[i][0] + ':нет'); continue; }
            GameRenderer.attachToolToHand(obj, 'right');
            GameData.giveItemToHand(tests[i][1]);
            for (var f = 0; f < 20; f++) window.Hooks.runFrame(0.016);
            var m = GameRenderer.heldToolMeshes.right;
            if (!m) { log.push(tests[i][0] + ':не в руке'); continue; }
            var bad = !isFinite(m.position.x) || !isFinite(m.scale.x) || !isFinite(m.quaternion.w);
            var dist = m.position.distanceTo(GameRenderer.camera.position);
            log.push(tests[i][0] + ':' + (bad ? 'NaN!' : 'ok') + ' dist=' + dist.toFixed(2) + ' scale=' + m.scale.x.toFixed(2));
        }
        freeHands();
        return log.join(', ');
    })()`);
    ck(!/NaN|:нет|не в руке/.test(String(r.result.value)), 'все типы в руках: ' + r.result.value);

    // ==========================================
    // 2. ПЕРЕКЛЮЧЕНИЕ ИНСТРУМЕНТОВ (Tab)
    // ==========================================
    r = await evaluate(`(function(){
        function freeHands() {
            if (GameRenderer.heldToolMeshes.right) { GameRenderer.detachToolToGround('right'); GameData.freeHand('right'); }
            if (GameRenderer.heldToolMeshes.left) { GameRenderer.detachToolToGround('left'); GameData.freeHand('left'); }
        }
        function findTool(name) {
            for (var i = 0; i < GameRenderer.interactableObjects.length; i++) {
                var o = GameRenderer.interactableObjects[i];
                if (o.userData && o.userData.type === 'tool' && o.userData.toolName === name) return o;
            }
            return null;
        }
        freeHands();
        var bad = [];
        var names = ['rag','scraper','roller','broom','dustpan'];
        for (var i = 0; i < names.length; i++) {
            var mesh = findTool(names[i]);
            if (!mesh) { bad.push(names[i] + ':нет'); continue; }
            var side = (i % 2) ? 'left' : 'right';
            GameRenderer.attachToolToHand(mesh, side);
            GameData.giveItemToHand(names[i]);
            for (var f = 0; f < 15; f++) {
                GameLogic.yaw += 0.02;
                window.Hooks.runFrame(0.016);
                var m = GameRenderer.heldToolMeshes[side];
                if (!m) continue;
                if (!isFinite(m.position.x) || !isFinite(m.scale.x) || !isFinite(m.quaternion.w)) bad.push(names[i] + ':NaN');
                if (m.scale.x === 0) bad.push(names[i] + ':zero');
            }
            GameRenderer.detachToolToGround(side);
            GameData.freeHand(side);
        }
        return bad.length ? bad.join(',') : '5 переключений чисто';
    })()`);
    ck(/чисто/.test(String(r.result.value)), 'переключение инструментов: ' + r.result.value);

    // ==========================================
    // 3. НАМОЧИТЬ ТРЯПКУ → ВИЗУАЛЬНО ТЕМНЕЕТ
    // ==========================================
    r = await evaluate(`(function(){
        function freeHands() {
            if (GameRenderer.heldToolMeshes.right) { GameRenderer.detachToolToGround('right'); GameData.freeHand('right'); }
            if (GameRenderer.heldToolMeshes.left) { GameRenderer.detachToolToGround('left'); GameData.freeHand('left'); }
        }
        freeHands();
        var rag = null;
        for (var i = 0; i < GameRenderer.interactableObjects.length; i++) {
            var o = GameRenderer.interactableObjects[i];
            if (o.userData && o.userData.type === 'tool' && o.userData.toolName === 'rag') { rag = o; break; }
        }
        if (!rag) return 'тряпки нет';
        GameRenderer.attachToolToHand(rag, 'right');
        GameData.giveItemToHand('rag');
        var s = IS.state(rag);
        s.wet = 0; rag.userData.wetness = 0;
        GameRenderer.tintWetProp(rag, 0);
        // Цвет до
        var colBefore = null;
        rag.traverse(function(n){ if (n.isMesh && n.material && n.material.color && colBefore === null) colBefore = n.material.color.getHex(); });
        // Реальный путь «Намочить тряпку»: IS.addWet(m, 0.6)
        IS.addWet(rag, 0.6);
        var colAfter = null;
        rag.traverse(function(n){ if (n.isMesh && n.material && n.material.color && colAfter === null) colAfter = n.material.color.getHex(); });
        var darker = false;
        if (colBefore !== null && colAfter !== null) {
            var b = ((colBefore>>16)&255) + ((colBefore>>8)&255) + (colBefore&255);
            var a = ((colAfter>>16)&255) + ((colAfter>>8)&255) + (colAfter&255);
            darker = a < b;
        }
        return 'wet=' + s.wet.toFixed(2) + ', цвет ' + (colBefore||0).toString(16) + '→' + (colAfter||0).toString(16) + ', темнее:' + darker;
    })()`);
    ck(/wet=0\.60.*темнее:true/.test(String(r.result.value)), 'намочить тряпку → темнеет: ' + r.result.value);

    // ==========================================
    // 4. ПРОТЕРЕТЬ СУХОЙ ПРЕДМЕТ → ПРЕДМЕТ НАМОКАЕТ
    // ==========================================
    r = await evaluate(`(function(){
        // Тряпка уже в руке после теста 3 (wet=0.6)
        var rag = GameRenderer.heldToolMeshes.right;
        if (!rag || rag.userData.toolName !== 'rag') return 'тряпки в руке нет';
        var m = new THREE.MeshLambertMaterial({ color: 0xb0a090 });
        var target = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), m);
        target.position.set(0.5, 0.8, 0.5);
        target.userData = { type: 'wallpaper_piece', name: 'тест', wetness: 0 };
        GameRenderer.scene.add(target);
        GameRenderer.interactableObjects.push(target);
        GameRenderer.registerWetProp(target);
        var colBefore = target.material.color.getHex();
        var def = Hooks._strokes.ragwipe;
        var ctx = {
            game: GameLogic, R: GameRenderer, obj: target, ud: target.userData,
            hit: { point: target.position.clone() }, uv: null, moved: 0.05, delta: 0.016,
            s: { lastUV: null, lastPoint: target.position.clone() },
            end(){}, hint(){}, hud(){}, fx(){}, ring(){}, sound(){}
        };
        for (var i = 0; i < 5; i++) def.update(ctx);
        var colAfter = target.material.color.getHex();
        var wetAfter = IS.wetOf(target);
        var darker = false;
        var b = ((colBefore>>16)&255) + ((colBefore>>8)&255) + (colBefore&255);
        var a = ((colAfter>>16)&255) + ((colAfter>>8)&255) + (colAfter&255);
        darker = a < b;
        // Убираем
        GameRenderer.scene.remove(target);
        var idx = GameRenderer.interactableObjects.indexOf(target);
        if (idx !== -1) GameRenderer.interactableObjects.splice(idx, 1);
        return 'влажность:' + wetAfter.toFixed(2) + ', цвет ' + colBefore.toString(16) + '→' + colAfter.toString(16) + ', темнее:' + darker;
    })()`);
    ck(/темнее:true/.test(String(r.result.value)), 'сухой предмет намокает: ' + r.result.value);

    // ==========================================
    // 5. СИНХРОНИЗАЦИЯ: IS.state().wet == userData.wetness
    // ==========================================
    r = await evaluate(`(function(){
        var mismatches = [];
        function check(o, tag) {
            if (!o || !o.userData) return;
            var s = IS.state(o);
            if (!s) return;
            var ud = o.userData.wetness || 0;
            if (Math.abs(s.wet - ud) > 0.02) mismatches.push(tag + ':' + s.wet.toFixed(2) + '/' + ud.toFixed(2));
        }
        check(GameRenderer.heldToolMeshes.right, 'right');
        check(GameRenderer.heldToolMeshes.left, 'left');
        for (var i = 0; i < GameRenderer.interactableObjects.length; i++) {
            var o = GameRenderer.interactableObjects[i];
            if (o.userData && o.userData._wetProp) check(o, 'obj' + i);
        }
        return mismatches.length ? mismatches.join(',') : 'синхронно';
    })()`);
    ck(/синхронно/.test(String(r.result.value)), 'IS.wet == ud.wetness: ' + r.result.value);

    // ==========================================
    // 6. ВАЛИК: цвет состава после намокания/высыхания
    // ==========================================
    r = await evaluate(`(function(){
        function freeHands() {
            if (GameRenderer.heldToolMeshes.right) { GameRenderer.detachToolToGround('right'); GameData.freeHand('right'); }
            if (GameRenderer.heldToolMeshes.left) { GameRenderer.detachToolToGround('left'); GameData.freeHand('left'); }
        }
        freeHands();
        var roller = null;
        for (var i = 0; i < GameRenderer.interactableObjects.length; i++) {
            var o = GameRenderer.interactableObjects[i];
            if (o.userData && o.userData.type === 'tool' && o.userData.toolName === 'roller') { roller = o; break; }
        }
        if (!roller) return 'валика нет';
        GameRenderer.attachToolToHand(roller, 'right');
        GameData.giveItemToHand('roller');
        // Состав: грунтовка (0xcccccc)
        GameLogic.updateRollerVisual(roller, 'primer');
        GameData.rollerState = 'primer';
        GameData.rollerCharge = 1;
        var s = IS.state(roller);
        for (var i = 0; i < 3; i++) window.Hooks.runFrame(0.016);
        var baseC = null, wetC = null;
        roller.traverse(function(n){ if (n.isMesh && n.geometry && n.geometry.parameters && n.geometry.parameters.radiusTop === 0.05) { baseC = n.userData._bc; wetC = n.material.color.getHex(); } });
        // Сушим полностью
        s.wet = 0; roller.userData.wetness = 0;
        GameRenderer.tintWetProp(roller, 0);
        var dryC = null;
        roller.traverse(function(n){ if (n.isMesh && n.geometry && n.geometry.parameters && n.geometry.parameters.radiusTop === 0.05) dryC = n.material.color.getHex(); });
        // Смена состава на клей после высыхания
        GameLogic.updateRollerVisual(roller, 'glue');
        var glueC = null;
        roller.traverse(function(n){ if (n.isMesh && n.geometry && n.geometry.parameters && n.geometry.parameters.radiusTop === 0.05) glueC = n.material.color.getHex(); });
        freeHands();
        return 'primer base:' + (baseC||0).toString(16) + ' wet:' + (wetC||0).toString(16) + ' dry:' + (dryC||0).toString(16) +
               ' → glue:' + (glueC||0).toString(16) + ', dry==base:' + (dryC === baseC) + ', glue ok:' + (glueC === 0xf5d76e);
    })()`);
    ck(/dry==base:true, glue ok:true/.test(String(r.result.value)), 'цвет валика по составу: ' + r.result.value);

    // ==========================================
    // 7. РЕАЛЬНЫЙ ПРОЦЕСС: намочить тряпку через действие
    // ==========================================
    r = await evaluate(`(function(){
        function freeHands() {
            if (GameRenderer.heldToolMeshes.right) { GameRenderer.detachToolToGround('right'); GameData.freeHand('right'); }
            if (GameRenderer.heldToolMeshes.left) { GameRenderer.detachToolToGround('left'); GameData.freeHand('left'); }
        }
        freeHands();
        var rag = null;
        for (var i = 0; i < GameRenderer.interactableObjects.length; i++) {
            var o = GameRenderer.interactableObjects[i];
            if (o.userData && o.userData.type === 'tool' && o.userData.toolName === 'rag') { rag = o; break; }
        }
        if (!rag) return 'тряпки нет';
        GameRenderer.attachToolToHand(rag, 'right');
        GameData.giveItemToHand('rag');
        var s = IS.state(rag);
        s.wet = 0; rag.userData.wetness = 0;
        // Находим действие "Намочить тряпку" на умывальнике
        var sink = null;
        for (var i = 0; i < GameRenderer.interactableObjects.length; i++) {
            var o = GameRenderer.interactableObjects[i];
            if (o.userData && o.userData.type === 'sink') { sink = o; break; }
        }
        if (!sink) return 'раковины нет';
        // Открываем кран
        if (GameRenderer.tapValve) GameRenderer.tapValve.userData.open = true;
        var acts = GameLogic.getContextActions(sink, sink.userData);
        var wetAct = null;
        for (var i = 0; i < acts.length; i++) if (acts[i].id === 'wetrag') { wetAct = acts[i]; break; }
        if (!wetAct) return 'действия wetrag нет';
        if (wetAct.disabled) return 'wetrag disabled: ' + wetAct.reason;
        wetAct.onDone();
        var afterWet = s.wet;
        var tinted = false;
        rag.traverse(function(n){ if (n.isMesh && n.material && n.material.color) { var c = n.material.color.getHex(); if (c !== 0xd8d4c8 && c !== 0xcfcabc) tinted = true; } });
        return 'wet после действия:' + afterWet.toFixed(2) + ', затемнена:' + tinted;
    })()`);
    ck(/wet после действия:0\.60, затемнена:true/.test(String(r.result.value)), 'процесс «Намочить тряпку»: ' + r.result.value);

    // ==========================================
    // 8. ПОСТИРАТЬ: влага 0.85, грязь 0
    // ==========================================
    r = await evaluate(`(function(){
        var rag = GameRenderer.heldToolMeshes.right;
        if (!rag || rag.userData.toolName !== 'rag') return 'тряпки в руке нет';
        var s = IS.state(rag);
        s.dirt = 0.7;
        var sink = null;
        for (var i = 0; i < GameRenderer.interactableObjects.length; i++) {
            var o = GameRenderer.interactableObjects[i];
            if (o.userData && o.userData.type === 'sink') { sink = o; break; }
        }
        if (!sink) return 'раковины нет';
        if (GameRenderer.tapValve) GameRenderer.tapValve.userData.open = true;
        var acts = GameLogic.getContextActions(sink, sink.userData);
        var washAct = null;
        for (var i = 0; i < acts.length; i++) if (acts[i].id === 'washrag') { washAct = acts[i]; break; }
        if (!washAct) return 'действия washrag нет';
        washAct.onDone();
        return 'wet:' + s.wet.toFixed(2) + ', dirt:' + s.dirt.toFixed(2) + ', флаг ragWet:' + GameData.ragWet + ', флаг ragDirty:' + GameData.ragDirty;
    })()`);
    ck(/wet:0\.85, dirt:0\.00/.test(String(r.result.value)), 'процесс «Постирать тряпку»: ' + r.result.value);

    // ==========================================
    // 9. ОТЖИМ: влага падает, не восстанавливается
    // ==========================================
    r = await evaluate(`(function(){
        var rag = GameRenderer.heldToolMeshes.right;
        if (!rag || rag.userData.toolName !== 'rag') return 'тряпки в руке нет';
        var s = IS.state(rag);
        s.wet = 0.85;
        var bucket = null;
        for (var i = 0; i < GameRenderer.interactableObjects.length; i++) {
            var o = GameRenderer.interactableObjects[i];
            if (o.userData && o.userData.type === 'bucket') { bucket = o; break; }
        }
        if (!bucket) return 'ведра нет';
        var acts = GameLogic.getContextActions(bucket, bucket.userData);
        var wr = null;
        for (var i = 0; i < acts.length; i++) if (acts[i].id === 'wring') { wr = acts[i]; break; }
        if (!wr) return 'действия wring нет';
        wr.onDone();
        var afterWring = s.wet;
        // 10 кадров — влага не должна скакнуть обратно
        for (var i = 0; i < 10; i++) window.Hooks.runFrame(0.016);
        var afterFrames = s.wet;
        return 'после отжима:' + afterWring.toFixed(2) + ', через 10 кадров:' + afterFrames.toFixed(2) + ', не восстановилась:' + (afterFrames <= afterWring + 0.02);
    })()`);
    ck(/не восстановилась:true/.test(String(r.result.value)), 'отжим: ' + r.result.value);

    // ==========================================
    // 10. ИТОГ
    // ==========================================
    ck(errors.length === 0, 'ошибок в консоли: ' + errors.length + (errors.length ? ' → ' + errors.slice(0, 4).join(' | ') : ''));
    ck(exceptions.length === 0, 'необработанных исключений: ' + exceptions.length);
    // Детали — всегда, иначе провал нечем объяснить (ошибок консоли может и не быть)
    if (exceptions.length) out.push('  ' + exceptions.slice(0, 3).join('\n  '));

    console.log(out.join('\n'));
    const failed = out.filter(l => l.startsWith('ОТКАЗ')).length;
    console.log('\nИтог: ' + (failed === 0 ? 'все проверки пройдены' : failed + ' проверок провалено'));
    ws.close();
    process.exit(failed ? 1 : 0);
};

ws.onerror = (e) => { console.log('WS error', e.message); process.exit(2); };
setTimeout(() => { console.log('ТАЙМАУТ'); process.exit(3); }, 60000);
