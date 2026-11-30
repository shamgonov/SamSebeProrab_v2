/* Временный интеграционный тест влаги: циклы, двойная сушка, восстановление. */
const fs = require('fs');
const P = 'E:/SamSebeProrab_v2/';
let FAIL = 0;
const ck = (ok, msg) => { console.log((ok ? 'ЧЕК   ' : 'ОТКАЗ ') + msg); if (!ok) FAIL++; };

function fakeMesh(name, extra) {
    return {
        id: Math.floor(Math.random() * 1e6), isMesh: true,
        userData: Object.assign({ name }, extra || {}),
        traverse(fn) { fn(this); },
        material: { color: { getHex: () => 0xffffff, setRGB() {}, setHex() {} }, userData: {} },
        position: { x: 0, y: 0, z: 0 }
    };
}

const registry = [], wetProps = [];
global.window = global;
global.document = {
    addEventListener() {}, getElementById() { return null; }, querySelector() { return null; },
    createElement() { return { style: {}, classList: { add() {}, remove() {} } }; }, body: { appendChild() {} }
};
global.THREE = { Vector3: function () { this.clone = () => this; } };
global.Hooks = {
    _frame: [], _act: [], _info: [], _hint: [], _strokes: {},
    onFrame(f) { this._frame.push(f); }, onAction(f) { this._act.push(f); },
    onInfo(f) { this._info.push(f); }, onHint(f) { this._hint.push(f); },
    registerStroke(d) { this._strokes[d.id] = d; },
    actions(o, u) { let r = []; this._act.forEach(f => { const a = f(o, u); if (a) r = r.concat(a); }); return r; },
    info(o, u) { let r = []; this._info.forEach(f => { const a = f(o, u); if (a) r = r.concat(a); }); return r; },
    matchStroke(u, o) { for (const k in this._strokes) if (this._strokes[k].match(u, o)) return k; return null; }
};
global.GameData = {
    rightHand: null, leftHand: null, ragWet: false, ragDirty: false,
    rollerCharge: 0, rollerChargeMax: 1, rollerState: null,
    handWith(n) { return this.rightHand === n ? 'right' : (this.leftHand === n ? 'left' : null); },
    giveItemToHand() { return null; }, freeHand() {}, addHistory() {}
};
global.GameRenderer = {
    heldToolMeshes: { right: null, left: null },
    interactableObjects: registry, wetProps, spillDecals: [],
    registerWetProp(o) { if (!o.userData._wetProp) { o.userData._wetProp = true; wetProps.push(o); } },
    tintWetProp(o, w) { o.userData._tinted = w; },
    wetnessOf(o) { return o.userData._wetMax || o.userData.wetness || 0; },
    dryStamp() { return 0; }, wipeSpill() {}, growSpill() {}, updateTrayVisual() {},
    tapValve: null, scene: { add() {} }, spawnStrokeFX() {}, setContactRing() {}, spinRoller() {}
};
global.GameLogic = { showHintText() {}, renderHeldItems() {}, lastHit: null, stroke: null };

eval(fs.readFileSync(P + 'js/systems/itemstate.js', 'utf8').replace(/^\uFEFF/, ''));
eval(fs.readFileSync(P + 'js/systems/rag.js', 'utf8').replace(/^\uFEFF/, ''));
eval(fs.readFileSync(P + 'js/systems/wet-sync.js', 'utf8').replace(/^\uFEFF/, ''));
const IS = global.IS;

const tick = (sec, dt) => { const n = Math.round(sec / dt); for (let i = 0; i < n; i++) Hooks._frame.forEach(f => f(dt)); };

// ---------- Тест 1: влага не восстанавливается сама ----------
const rag = fakeMesh('Тряпка', { type: 'tool', toolName: 'rag' });
global.GameData.rightHand = 'rag';
global.GameRenderer.heldToolMeshes.right = rag;
IS.state(rag).wet = 0.6;
global.GameData.ragWet = true;

tick(1, 0.016);
const w1 = IS.state(rag).wet;
ck(w1 < 0.6, 'тряпка сохнет: 0.600 → ' + w1.toFixed(3));
ck(global.GameData.ragWet === true, 'ragWet ещё true при wet=' + w1.toFixed(2));

// прогон до полного высыхания
tick(30, 0.016);
const w2 = IS.state(rag).wet;
ck(w2 === 0, 'тряпка высохла до 0: ' + w2.toFixed(3));
ck(global.GameData.ragWet === false, 'ragWet сброшен после высыхания');

// после высыхания влага НЕ возвращается без команды
tick(5, 0.016);
ck(IS.state(rag).wet === 0, 'влага не восстановилась сама: ' + IS.state(rag).wet);

// ---------- Тест 2: повторная команда «намочить» работает ----------
// Действие game.js «Намочить тряпку» теперь напрямую зовёт IS.addWet(m, 0.6)
IS.addWet(rag, 0.6);
tick(0.05, 0.016);
const w3 = IS.state(rag).wet;
ck(w3 > 0.4, 'повторное намачивание через IS.addWet: ' + w3.toFixed(3));

// ---------- Тест 2б: устаревший флаг ragWet не наращивает влагу ----------
const wBeforeFlag = IS.state(rag).wet;
global.GameData.ragWet = true; // флаг без прямого addWet (старый путь)
tick(0.05, 0.016);
const wAfterFlag = IS.state(rag).wet;
ck(wAfterFlag <= wBeforeFlag + 0.001, 'флаг ragWet сам влагу не добавляет: ' + wBeforeFlag.toFixed(3) + ' → ' + wAfterFlag.toFixed(3));

// ---------- Тест 3: тряпка отдала воду — влага не откатывается ----------
const piece = fakeMesh('Кусок', { type: 'wallpaper_piece' });
registry.push(piece); IS.state(piece);
const before = IS.state(rag).wet;
const def = Hooks._strokes.ragwipe;
for (let i = 0; i < 10; i++) {
    def.update({
        game: global.GameLogic, R: global.GameRenderer, obj: piece, ud: piece.userData,
        hit: { point: { x: 0, y: 1, z: 0 } }, uv: null, moved: 0.03, delta: 0.016,
        s: { lastUV: null, lastPoint: { x: 0, y: 1, z: 0 } },
        end() {}, hint() {}, hud() {}, fx() {}, ring() {}, sound() {}
    });
}
const afterGive = IS.state(rag).wet;
ck(afterGive < before, 'тряпка отдала влагу: ' + before.toFixed(3) + ' → ' + afterGive.toFixed(3));
ck(IS.wetOf(piece) > 0.02, 'предмет намок: ' + IS.wetOf(piece).toFixed(3));

tick(0.2, 0.016);
ck(IS.state(rag).wet <= afterGive + 0.001, 'влага тряпки не откатилась после отдачи: ' + IS.state(rag).wet.toFixed(3));

// ---------- Тест 4: валик — сброс влаги по фронту спада заряда ----------
const roller = fakeMesh('Валик', { type: 'tool', toolName: 'roller' });
global.GameData.leftHand = 'roller';
global.GameRenderer.heldToolMeshes.left = roller;
IS.state(roller).wet = 0.85;
// 4а: заряд был > 0 и упал до нуля → влага сбрасывается
global.GameData.rollerCharge = 0.5;
tick(0.05, 0.016);
const wetAfterCharge = IS.state(roller).wet;
global.GameData.rollerCharge = 0;
tick(0.05, 0.016);
ck(IS.state(roller).wet === 0, 'валик после исчерпания заряда сухой: 0.850 → ' + wetAfterCharge.toFixed(3) + ' → ' + IS.state(roller).wet);

// 4б: замачивание при нулевом заряде влагу не теряет
IS.state(roller).wet = 0.85; roller.userData.wetness = 0.85;
global.GameData.rollerCharge = 0;
tick(0.05, 0.016);
ck(IS.state(roller).wet > 0.5, 'замачивание при нулевом заряде сохраняет влагу: ' + IS.state(roller).wet.toFixed(3));

// ---------- Тест 5: пропитка даёт влагу ----------
global.GameData.rollerCharge = 1;
global.GameData.rollerState = 'water';
tick(0.05, 0.016);
ck(IS.state(roller).wet > 0.5, 'валик намок при пропите: ' + IS.state(roller).wet.toFixed(3));

// ---------- Тест 6: скорость сушки ровно одна (нет двойной) ----------
const test = fakeMesh('Тест', { type: 'wallpaper_piece' });
registry.push(test);
IS.state(test).wet = 1; test.userData.wetness = 1;
test.userData._wetProp = true; wetProps.push(test);
tick(1, 0.016);
const rate = 1 - IS.state(test).wet;
// paper: 0.021/с по паспорту itemstate
ck(rate > 0.015 && rate < 0.030, 'сушка за 1 с = ' + rate.toFixed(4) + ' (ожидалось ~0.021, не двойная ~0.042)');

// ---------- Тест 6б: реальный updateWetness из renderer.js не сушит предметы ----------
// Файл хранится в CRLF — нормализуем переводы строк, иначе regex по \n не находит метод
const rsrc = fs.readFileSync(P + 'js/render/renderer.js', 'utf8').replace(/\r\n/g, '\n');
const mm = rsrc.match(/updateWetness: function \(delta\) \{([\s\S]*?)\n    \},\n    render:/);
ck(!!mm, 'updateWetness извлечён из renderer.js');
if (mm) {
    const fn = new Function('delta', mm[1]);
    const victim = fakeMesh('Жертва', { type: 'wallpaper_piece', wetness: 1 });
    const fakeR = {
        _wetAcc: 0, wetRegistry: [], wetProps: [victim],
        WET_RATE: { paper: 0.021 }, wetMaterialOf: () => 'paper',
        tintWetProp() {}, growSpill() {}
    };
    fn.call(fakeR, 1.0);
    ck(victim.userData.wetness === 1, 'renderer.updateWetness НЕ сушит предметы: wetness=' + victim.userData.wetness);
}

// ---------- Тест 7: грязь из флага переносится один раз ----------
IS.state(rag).dirt = 0;
global.GameData.ragDirty = true;
tick(0.05, 0.016);
ck(IS.state(rag).dirt >= 0.29, 'грязь из флага перенесена: ' + IS.state(rag).dirt.toFixed(2));

console.log('\nИтог: ' + (FAIL === 0 ? 'все проверки пройдены' : FAIL + ' проверок провалено'));
process.exit(FAIL ? 1 : 0);
