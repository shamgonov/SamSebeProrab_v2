const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const W = (p, s) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, '\uFEFF' + s.trim() + '\n', 'utf8'); console.log('✅ создан ' + p); };
let FAIL = false; const ck = (ok, m) => { console.log((ok ? '✅ ЧЕК ' : '❌ ОТКАЗ ') + m); if (!ok) FAIL = true; };

W('js/core/hooks.js', `
/* js/core/hooks.js — шина расширения. Новые фичи подключаются БЕЗ правок game.js/renderer.js. */
(function () {
"use strict";
var H = window.Hooks = {
    _frame: [], _act: [], _info: [], _hint: [], _strokes: {}, _t: 0,
    onFrame: function (f) { this._frame.push(f); },
    onAction: function (f) { this._act.push(f); },
    onInfo: function (f) { this._info.push(f); },
    onHint: function (f) { this._hint.push(f); },
    registerStroke: function (d) { this._strokes[d.id] = d; },
    strokeDef: function (id) { return this._strokes[id]; },
    runFrame: function (dt) { for (var i = 0; i < this._frame.length; i++) { try { this._frame[i](dt); } catch (e) { console.error('[hook frame]', e); } } },
    actions: function (o, u) { var r = []; for (var i = 0; i < this._act.length; i++) { try { var a = this._act[i](o, u); if (a && a.length) r = r.concat(a); } catch (e) { console.error('[hook act]', e); } } return r; },
    info: function (o, u) { var r = []; for (var i = 0; i < this._info.length; i++) { try { var a = this._info[i](o, u); if (a && a.length) r = r.concat(a); } catch (e) {} } return r; },
    hint: function (o, u) { for (var i = 0; i < this._hint.length; i++) { try { var h = this._hint[i](o, u); if (h) return h; } catch (e) {} } return null; },
    matchStroke: function (u, o) { for (var k in this._strokes) { try { if (this._strokes[k].match(u, o)) return k; } catch (e) {} } return null; }
};
var GL = window.GameLogic, R = window.GameRenderer;
if (!GL || GL.__hooked) return;
GL.__hooked = true;
var O = {
    loop: GL.loop, getContextActions: GL.getContextActions, buildHint: GL.buildHint,
    strokeKindFor: GL.strokeKindFor, beginStroke: GL.beginStroke, updateStroke: GL.updateStroke,
    renderStrokeHUD: GL.renderStrokeHUD, dabAtTarget: GL.dabAtTarget, describeTarget: GL.describeTarget
};
function normal(hit) {
    var n = (R._fxN || (R._fxN = new THREE.Vector3()));
    if (hit && hit.face) n.copy(hit.face.normal).transformDirection(hit.object.matrixWorld); else n.set(0, 1, 0);
    return n;
}
function makeCtx(self, s, delta) {
    var hit = self.lastHit;
    var obj = hit ? self.resolveInteractable(hit.object) : s.obj;
    var ud = obj.userData || {};
    var uv = (hit && hit.uv) ? { x: hit.uv.x, y: hit.uv.y } : null;
    var moved = (uv && s.lastUV) ? Math.hypot(uv.x - s.lastUV.x, uv.y - s.lastUV.y) : 0;
    return {
        game: self, R: R, obj: obj, ud: ud, hit: hit, uv: uv, moved: moved, delta: delta, s: s,
        end: function () { self.endStroke(); },
        hint: function (t) { self.showHintText(t); },
        hud: function (pct, res, tip, title) { s._hud = { pct: pct, res: res, tip: tip, title: title }; self.renderStrokeHUD(); },
        fx: function (kind, n) { if (hit) R.spawnStrokeFX(hit.point, normal(hit), kind, n || 1); },
        ring: function (kind, moving) { if (hit) R.setContactRing(hit.point, normal(hit), kind, moving); },
        sound: function (kind, sp) { if (window.GameAudio) window.GameAudio.setStroke(kind, sp); }
    };
}
GL.loop = function () {
    O.loop.call(this);
    var now = performance.now();
    var dt = Math.min(0.1, (now - (H._t || now)) / 1000); H._t = now;
    H.runFrame(dt);
};
GL.getContextActions = function (obj, ud) {
    var acts = O.getContextActions.call(this, obj, ud);
    return acts.concat(H.actions(obj, ud));
};
GL.buildHint = function (ud) {
    var obj = this.lastHit ? this.resolveInteractable(this.lastHit.object) : null;
    var h = H.hint(obj, ud);
    return h || O.buildHint.call(this, ud);
};
GL.strokeKindFor = function (ud) {
    var obj = this.lastHit ? this.resolveInteractable(this.lastHit.object) : null;
    return H.matchStroke(ud, obj) || O.strokeKindFor.call(this, ud);
};
GL.beginStroke = function () {
    var t = this.currentTarget();
    if (!t) return false;
    var kind = this.strokeKindFor(t.ud), def = H.strokeDef(kind);
    if (!def) return O.beginStroke.call(this);
    if (def.canStart && !def.canStart(t.obj, t.ud, this)) return false;
    this.stroke = { kind: kind, obj: t.obj, lastUV: null, speed: 0, cells: 0, announced: false, custom: true };
    if (this.crosshairEl) this.crosshairEl.classList.add("stroking");
    this.renderStrokeHUD();
    return true;
};
GL.updateStroke = function (delta) {
    var s = this.stroke;
    if (!s || !s.custom) return O.updateStroke.call(this, delta);
    var def = H.strokeDef(s.kind);
    if (!def || !this.sweeping || (this.menu && this.menu.open) || this.process) { this.endStroke(); return; }
    if (!this.lastHit || this.lastHit.distance > this.interactDistance) {
        s.speed = 0; R.setContactRing(null); if (window.GameAudio) window.GameAudio.setStroke("off", 0);
        this.renderStrokeHUD(); return;
    }
    var c = makeCtx(this, s, delta);
    if (c.obj !== s.obj) { s.obj = c.obj; s.lastUV = null; s.announced = false; }
    def.update(c);
    if (this.stroke === s) { s.lastUV = c.uv; s.speed = c.moved; }
};
GL.renderStrokeHUD = function () {
    var s = this.stroke;
    if (!s || !s.custom) return O.renderStrokeHUD.call(this);
    if (!this.strokeEl) return;
    var h = s._hud || { pct: 0, res: 1, tip: "ВЕДИ МЫШЬЮ", title: s.kind };
    if (this.strokeTitleEl) this.strokeTitleEl.textContent = (h.title || "").toUpperCase();
    if (this.strokeCovFillEl) this.strokeCovFillEl.style.width = Math.round((h.pct || 0) * 100) + "%";
    if (this.strokeCovPctEl) this.strokeCovPctEl.textContent = Math.round((h.pct || 0) * 100) + "%";
    if (this.strokeChgFillEl) { this.strokeChgFillEl.style.width = Math.round(Math.max(0, Math.min(1, h.res || 0)) * 100) + "%"; this.strokeChgFillEl.className = (h.res || 0) < 0.2 ? "low" : ""; }
    if (this.strokeChgPctEl) this.strokeChgPctEl.textContent = Math.round((h.res || 0) * 100) + "%";
    if (this.strokeTipEl) this.strokeTipEl.textContent = h.tip || "";
    this.strokeEl.classList.add("active");
};
GL.dabAtTarget = function () {
    var t = this.currentTarget();
    if (!t) return O.dabAtTarget.call(this);
    var kind = this.strokeKindFor(t.ud), def = H.strokeDef(kind);
    if (!def || !def.dab) return O.dabAtTarget.call(this);
    def.dab(makeCtx(this, { kind: kind, obj: t.obj, lastUV: null }, 0));
};
GL.describeTarget = function (obj, ud) {
    var s = O.describeTarget.call(this, obj, ud);
    if (ud && ud._tool) s += " · с валиком";
    if (window.IS) { var ex = window.IS.summary(obj); if (ex) s += ex; }
    return s;
};
})();
`);

W('js/systems/itemstate.js', `
/* js/systems/itemstate.js — паспорт, износ, циклы, влага предметов, лужи, карточка информации. */
(function () {
"use strict";
var R = window.GameRenderer, D = window.GameData;
var P = {
    scraper:        { n: "Скребок малярный 100 мм", c: "Инструмент", m: "Сталь / пластик", o: "Россия", ab: false, life: 900, u: "проходов" },
    roller:         { n: "Валик полиакриловый 180 мм", c: "Инструмент", m: "Полиакрил / сталь", o: "Германия", ab: true, life: 1400, u: "проходов" },
    rag:            { n: "Тряпка х/б 30×30", c: "Расходник", m: "Хлопок", o: "—", ab: true, life: 60, u: "стирок" },
    broom:          { n: "Веник сорговый", c: "Инструмент", m: "Сорго / дерево", o: "—", ab: false, life: 2000, u: "взмахов" },
    dustpan:        { n: "Совок металлический", c: "Инструмент", m: "Оцинковка", o: "Россия", ab: false, life: 3000, u: "сборов" },
    bucket:         { n: "Ведро оцинкованное 10 л", c: "Тара", m: "Оцинкованная сталь", o: "Россия", ab: false, life: 5000, u: "наливов" },
    tray:           { n: "Ванночка малярная 2 л", c: "Тара", m: "Полипропилен", o: "Китай", ab: false, life: 2000, u: "наливов" },
    glue_can:       { n: "Клей обойный ПВА 5 л", c: "Материал", m: "ПВД-канистра", o: "Россия", ab: false, life: 400, u: "открываний" },
    primer_can:     { n: "Грунт глубокого проникновения 5 л", c: "Материал", m: "ПВД-канистра", o: "Россия", ab: false, life: 400, u: "открываний" },
    knife:          { n: "Нож строительный 18 мм", c: "Инструмент", m: "Углеродистая сталь", o: "Япония", ab: false, life: 500, u: "резов" },
    tape_measure:   { n: "Рулетка 5 м", c: "Измеритель", m: "Стальная лента / ABS", o: "Германия", ab: false, life: 4000, u: "замеров" },
    wallpaper_roll: { n: "Обои бумажные, рулон 10 м", c: "Материал", m: "Бумага", o: "—", ab: true, life: 1, u: "рулон" },
    wallpaper_piece:{ n: "Полотно обоев", c: "Материал", m: "Бумага", o: "—", ab: true, life: 1, u: "полотно" },
    trashBag:       { n: "Мешок строительный 120 л", c: "Тара", m: "ПВД", o: "—", ab: false, life: 30, u: "выносов" },
    testCube:       { n: "Куб бетонный тестовый", c: "Объект", m: "Бетон", o: "—", ab: false, life: 9999, u: "—" },
    tap_valve:      { n: "Смеситель однорычажный", c: "Сантехника (стационар)", m: "Латунь хромированная", o: "Германия", ab: false, life: 200000, u: "открываний", fix: true },
    sink:           { n: "Умывальник настенный", c: "Сантехника (стационар)", m: "Санфаянс", o: "Россия", ab: false, life: 100000, u: "циклов", fix: true },
    exit:           { n: "Выход на лестничную клетку", c: "Зона", m: "—", o: "—", ab: false, life: 1e9, u: "—", fix: true },
    spill:          { n: "Пролив на полу", c: "Среда", m: "Жидкость", o: "—", ab: false, life: 1, u: "—", fix: true },
    wallpaper:      { n: "Обои бумажные (старый фонд)", c: "Отделка (стационар)", m: "Бумага на клею КМЦ", o: "СССР", ab: true, life: 1, u: "полоса", fix: true },
    surface:        { n: "Поверхность", c: "Конструкция", m: "—", o: "—", ab: false, life: 1e9, u: "—", fix: true }
};
var SURF = {
    floor: { n: "Пол — доска сосновая, лак", m: "Сосна / лак", o: "—", ab: true },
    wall: { n: "Стена — бетонная панель", m: "Бетон", o: "—", ab: true },
    ceiling: { n: "Потолок — плита перекрытия", m: "Бетон / побелка", o: "—", ab: true }
};
var IS = window.IS = {
    rate: { paper: 0.020, wood: 0.014, concrete: 0.010, metal: 0.055, plastic: 0.05, fabric: 0.028, ceramic: 0.04 },
    state: function (o) {
        if (!o || !o.userData) return null;
        var ud = o.userData;
        if (ud._is) return ud._is;
        var p = P[ud.type] || { n: ud.name || "Объект", c: "Объект", m: "—", o: "—", ab: false, life: 1000, u: "циклов" };
        if (ud.type === "surface" && SURF[ud.surfaceKind]) {
            var s = SURF[ud.surfaceKind];
            p = { n: s.n, c: "Конструкция (стационар)", m: s.m, o: s.o, ab: s.ab, life: 1e9, u: "—", fix: true };
        }
        ud._is = { wear: 0, uses: 0, wet: ud.wetness || 0, dirt: 0, wrung: false, p: p, born: Date.now() };
        return ud._is;
    },
    isPaper: function (o) { var s = this.state(o); return !!(s && s.p.ab && /Бумага|Хлопок|Полиакрил|Сорго/.test(s.p.m)); },
    absorbent: function (o) { var s = this.state(o); return !!(s && s.p.ab); },
    use: function (o, amt) {
        var s = this.state(o); if (!s) return;
        s.uses += amt;
        s.wear = Math.min(1, s.wear + amt / s.p.life);
    },
    wetOf: function (o) {
        if (!o || !o.userData) return 0;
        if (o.userData.type === "surface" || o.userData.type === "wallpaper") return R.wetnessOf(o);
        var s = this.state(o); return s ? s.wet : 0;
    },
    addWet: function (o, amt) {
        var s = this.state(o); if (!s) return 0;
        var cap = this.absorbent(o) ? 1 : 0.6;
        s.wet = Math.min(cap, s.wet + amt);
        if (o.userData.type !== "surface" && o.userData.type !== "wallpaper") {
            R.registerWetProp(o); o.userData.wetness = s.wet; R.tintWetProp(o, s.wet);
        }
        return s.wet;
    },
    takeWet: function (o, amt) {
        var s = this.state(o); if (!s) return 0;
        var got = Math.min(s.wet, amt);
        s.wet -= got;
        if (o.userData.type !== "surface" && o.userData.type !== "wallpaper") {
            o.userData.wetness = s.wet; R.tintWetProp(o, s.wet);
        }
        return got;
    },
    summary: function (o) {
        var s = this.state(o); if (!s) return "";
        var out = [];
        if (s.wear > 0.01) out.push("износ " + Math.round(s.wear * 100) + "%");
        if (s.dirt > 0.05) out.push("грязь " + Math.round(s.dirt * 100) + "%");
        if (o.userData.type !== "surface" && o.userData.type !== "wallpaper" && s.wet > 0.05) out.push("влага " + Math.round(s.wet * 100) + "%");
        return out.length ? " · " + out.join(" · ") : "";
    },
    card: function (o) {
        var s = this.state(o); if (!s) return;
        var el = document.getElementById("item-card");
        if (!el) { el = document.createElement("div"); el.id = "item-card"; document.getElementById("ui-layer").appendChild(el); }
        var rows = [
            ["Класс", s.p.c], ["Материал", s.p.m], ["Происхождение", s.p.o],
            ["Ресурс", s.p.life >= 1e9 ? "не расходуется" : Math.max(0, Math.round((1 - s.wear) * 100)) + "% (" + s.p.u + ")"],
            ["Циклов", Math.round(s.uses)], ["Износ", Math.round(s.wear * 100) + "%"],
            ["Влага", Math.round(this.wetOf(o) * 100) + "%"], ["Загрязнение", Math.round(s.dirt * 100) + "%"],
            ["Впитывает влагу", s.p.ab ? "да — тряпкой не высушить" : "нет — можно протереть насухо"],
            ["Заменяемый", s.p.fix ? "да, монтируется новый" : "да, расходуется"]
        ];
        var extra = window.Hooks.info(o, o.userData);
        for (var i = 0; i < extra.length; i++) rows.push([extra[i].k, extra[i].v]);
        var wearCls = s.wear > 0.8 ? "bad" : (s.wear > 0.5 ? "warn" : "ok");
        var html = '<div class="ic-head"><span class="ic-title">' + s.p.n + '</span><span class="ic-close">Q — закрыть</span></div>';
        html += '<div class="ic-bar"><div class="ic-fill ' + wearCls + '" style="width:' + Math.round((1 - s.wear) * 100) + '%"></div></div>';
        html += '<div class="ic-grid">';
        for (var j = 0; j < rows.length; j++) html += '<div class="ic-k">' + rows[j][0] + '</div><div class="ic-v">' + rows[j][1] + '</div>';
        html += '</div>';
        el.innerHTML = html;
        el.classList.add("visible");
        clearTimeout(this._cardT);
        this._cardT = setTimeout(function () { el.classList.remove("visible"); }, 14000);
    }
};
window.Hooks.onAction(function (o, ud) {
    if (!ud || (!ud.interactive && !ud.isDebris)) return [];
    return [{ id: "iteminfo", label: "Информация о предмете", icon: "ℹ️", run: function () { IS.card(o); } }];
});
window.Hooks.onFrame(function (dt) {
    var list = R.interactableObjects, i, j, o, ud, s;
    for (i = 0; i < list.length; i++) {
        o = list[i]; ud = o.userData;
        if (!ud || ud.isHeld || ud.isCarried || ud.isGhost) continue;
        if (ud.type === "surface" || ud.type === "wallpaper" || ud.type === "spill" || ud.type === "exit" || ud.type === "tap_valve" || ud.type === "sink") continue;
        s = IS.state(o); if (!s) continue;
        if (R.spillDecals && o.position.y < 0.6) {
            for (j = 0; j < R.spillDecals.length; j++) {
                var d = R.spillDecals[j];
                var rad = 0.4 * d.scale.x;
                if (Math.hypot(d.position.x - o.position.x, d.position.z - o.position.z) > rad) continue;
                IS.addWet(o, (IS.absorbent(o) ? 0.22 : 0.10) * dt);
                if (d.userData.spillLiquid !== "water") s.dirt = Math.min(1, s.dirt + 0.05 * dt);
                break;
            }
        }
        if (s.wet > 0) {
            var base = IS.rate[/Бумага/.test(s.p.m) ? "paper" : (/Хлопок/.test(s.p.m) ? "fabric" : (/сталь|Сталь|Латунь|Оцинков/.test(s.p.m) ? "metal" : (/Поли|ПВД|ABS|пластик/.test(s.p.m) ? "plastic" : "concrete")))];
            s.wet = Math.max(0, s.wet - base * dt * (s.wrung ? 2.6 : 1));
            ud.wetness = s.wet; R.tintWetProp(o, s.wet);
        }
    }
    var held = [D.rightHand, D.leftHand];
    for (i = 0; i < 2; i++) {
        if (!held[i]) continue;
        var m = R.heldToolMeshes[i === 0 ? "right" : "left"];
        if (!m) continue;
        var st = IS.state(m);
        if (st && st.wet > 0) {
            st.wet = Math.max(0, st.wet - 0.03 * dt * (st.wrung ? 2.6 : 1));
            m.userData.wetness = st.wet; R.tintWetProp(m, st.wet);
        }
    }
});
document.addEventListener("keydown", function (e) {
    if (e.code === "KeyQ" || e.code === "Escape") {
        var el = document.getElementById("item-card");
        if (el) el.classList.remove("visible");
    }
});
})();
`);

W('js/systems/rag.js', `
/* js/systems/rag.js — тряпка: насыщение, правила протирания, отжим куда выберешь. */
(function () {
"use strict";
var R = window.GameRenderer, D = window.GameData, IS = window.IS;
function ragMesh() { var s = D.handWith("rag"); return s ? R.heldToolMeshes[s] : null; }
function st() { var m = ragMesh(); return m ? IS.state(m) : null; }
function sync() { var s = st(); if (!s) return; D.ragWet = s.wet > 0.15; D.ragDirty = s.dirt > 0.25; if (window.GameLogic) window.GameLogic.renderHeldItems(); }
window.Hooks.onHint(function (o, ud) {
    if (!ragMesh() || !ud) return null;
    var s = st();
    if (IS.isPaper(o) && IS.wetOf(o) > 0.03) return "Бумагу тряпкой не высушить — она впитала воду. Жди высыхания";
    if (s.wet >= 0.95 && (IS.wetOf(o) > 0.03 || ud.type === "spill")) return "Тряпка насыщена — отожми (удерживай E по ведру / раковине / полу)";
    return null;
});
window.Hooks.registerStroke({
    id: "ragwipe",
    match: function (ud, o) {
        var m = ragMesh(); if (!m || !ud || !o) return false;
        var s = IS.state(m);
        if (s.wet >= 0.95) return false;
        if (IS.isPaper(o)) return false;
        if (ud.type === "spill") return true;
        return IS.wetOf(o) > 0.02;
    },
    update: function (c) {
        var m = ragMesh(), s = IS.state(m);
        if (c.moved <= 0.002 && c.s.lastUV) { c.hud(1 - IS.wetOf(c.obj), 1 - s.wet, "ВЕДИ МЫШЬЮ — тряпка насыщена на " + Math.round(s.wet * 100) + "%", "протирание"); c.ring("wipe", false); c.sound("off", 0); return; }
        var gained = 0;
        if (c.ud.type === "spill") {
            if (c.uv) { R.wipeSpill(c.obj, c.uv, 1.4 - s.wet); gained = 0.06 * c.delta * 6; }
            if ((c.ud._wipe || 0) >= 1 || (c.ud._volume || 0) <= 0.01) {
                R.removeSpill(c.obj); s.dirt = Math.min(1, s.dirt + 0.2); IS.use(m, 1); sync();
                c.hint("Лужа убрана — тряпка грязная, постирай под краном"); c.end(); return;
            }
        } else if (c.ud.type === "surface") {
            if (c.uv && c.s.lastUV) {
                var steps = Math.min(14, Math.max(1, Math.ceil(c.moved / 0.035)));
                for (var i = 1; i <= steps; i++) {
                    var t = i / steps;
                    var rem = R.dryStamp(c.obj, { x: c.s.lastUV.x + (c.uv.x - c.s.lastUV.x) * t, y: c.s.lastUV.y + (c.uv.y - c.s.lastUV.y) * t }, 0.26 * (1 - s.wet));
                    gained += rem * 0.012;
                }
            } else if (c.uv) { gained += R.dryStamp(c.obj, c.uv, 0.2) * 0.012; }
        } else {
            gained = IS.takeWet(c.obj, c.moved * 3.2 * (1 - s.wet));
            if (gained > 0) c.fx("wipe", 1);
        }
        s.wet = Math.min(1, s.wet + gained);
        s.wrung = false;
        if (gained > 0) { IS.use(m, 0.02); c.fx("wipe", 1); }
        m.userData.wetness = s.wet; R.tintWetProp(m, s.wet);
        D.stamina = Math.max(0, D.stamina - 0.18);
        sync();
        c.ring("wipe", c.moved > 0.002); c.sound("wipe", c.moved);
        c.hud(1 - IS.wetOf(c.obj), 1 - s.wet, s.wet > 0.8 ? "тряпка почти насыщена — отожми" : "води мышью — влага уходит в тряпку", "протирание");
        if (IS.wetOf(c.obj) <= 0.02) { c.hint("Насухо. Тряпка влажная на " + Math.round(s.wet * 100) + "%"); if (window.GameAudio) window.GameAudio.success(); c.end(); }
        if (s.wet >= 0.99) { c.hint("Тряпка насыщена — больше не берёт. Отожми"); c.end(); }
    },
    dab: function (c) { c.hint("Зажми ЛКМ и веди мышью — точечный мазок почти ничего не даёт"); }
});
function wring(target, label, seconds, apply) {
    var m = ragMesh(), s = IS.state(m);
    return {
        id: "wring", label: label, icon: "🫗",
        disabled: s.wet < 0.05, reason: "Тряпка почти сухая",
        duration: seconds, progress: "Отжим тряпки",
        onDone: function () {
            var water = s.wet * 0.30;
            apply(water, s);
            s.wet = 0.10; s.wrung = true;
            m.userData.wetness = s.wet; R.tintWetProp(m, s.wet);
            IS.use(m, 1); sync();
            window.GameLogic.showHintText("Отжато ~" + water.toFixed(2) + " л. Тряпка сохнет быстрее");
        }
    };
}
window.Hooks.onAction(function (o, ud) {
    var m = ragMesh(); if (!m || !ud) return [];
    var s = IS.state(m), out = [];
    if (ud.type === "bucket") out.push(wring(o, "Отжать тряпку в ведро", 2.4, function (w) {
        var room = (ud.volume || 10) - (ud.volumeUsed || 0);
        var add = Math.min(w, room);
        ud.volumeUsed = (ud.volumeUsed || 0) + add;
        if (!ud.content) ud.content = "water";
        if (s.dirt > 0.2 || ud.content !== "water") ud.dirty = true;
        if (add < w) R.growSpill(o.position.x, o.position.z, "water", w - add);
    }));
    if (ud.type === "sink") {
        out.push(wring(o, "Отжать тряпку в раковину", 1.9, function () {}));
        out.push({ id: "washrag2", label: "Постирать тряпку под краном", icon: "🫧",
            disabled: !(R.tapValve && R.tapValve.userData.open), reason: "Кран закрыт — сначала открой",
            duration: 3.4, progress: "Стирка тряпки",
            onDone: function () { s.dirt = 0; s.wet = 0.85; s.wrung = false; IS.use(m, 1); sync(); window.GameLogic.showHintText("Тряпка чистая, мокрая — отожми перед работой"); } });
    }
    if (ud.type === "tray") out.push(wring(o, "Отжать тряпку в ванночку", 2.1, function (w) {
        var room = (ud.capacity || 2) - (ud.fill || 0);
        ud.fill = (ud.fill || 0) + Math.min(w, room);
        if (!ud.liquidType) ud.liquidType = "water";
        ud.dirty = true; R.updateTrayVisual(o);
    }));
    if (ud.type === "surface") out.push(wring(o, "Отжать тряпку на пол", 1.7, function (w) {
        var p = window.GameLogic.lastHit ? window.GameLogic.lastHit.point : o.position;
        R.growSpill(p.x, p.z, "water", w);
        if (ud.surfaceKind === "floor" && window.GameLogic.lastHit && window.GameLogic.lastHit.uv) R.wetStamp(o, window.GameLogic.lastHit.uv, 0.3);
    }));
    if (ud.type === "glue_can" || ud.type === "primer_can") out.push(wring(o, "Отжать тряпку в канистру", 2.6, function (w) {
        if (!ud.open) { window.GameLogic.showHintText("Канистра закрыта — вода пролилась мимо"); R.growSpill(o.position.x, o.position.z, "water", w); return; }
        ud.volume = (ud.volume || 0) + w; ud.dirty = true;
        window.GameLogic.showHintText("Вода попала в состав — он испорчен");
    }));
    return out;
});
window.Hooks.onInfo(function (o, ud) {
    if (!ud || ud.type !== "tool" || ud.toolName !== "rag") return [];
    var s = IS.state(o);
    return [{ k: "Насыщение", v: Math.round(s.wet * 100) + "% " + (s.wet >= 0.95 ? "(не берёт влагу)" : "") },
            { k: "Отжата", v: s.wrung ? "да — сохнет ×2.6" : "нет" }];
});
})();
`);

W('js/systems/soak.js', `
/* js/systems/soak.js — загрязнение валика, замачивание, валик внутри ванночки. */
(function () {
"use strict";
var R = window.GameRenderer, D = window.GameData, IS = window.IS;
function roller() { var s = D.handWith("roller"); return s ? R.heldToolMeshes[s] : null; }
window.Hooks.onFrame(function (dt) {
    var m = roller(); if (!m) return;
    var s = IS.state(m), g = window.GameLogic;
    if (g.stroke && (g.stroke.kind === "glue" || g.stroke.kind === "primer") && g.stroke.speed > 0.0006) {
        s.dirt = Math.min(1, s.dirt + dt * 0.055);
        IS.use(m, dt * 2.2);
    }
    if (g.stroke && g.stroke.kind === "water" && g.stroke.speed > 0.0006) IS.use(m, dt * 1.4);
    for (var i = 0; i < R.interactableObjects.length; i++) {
        var o = R.interactableObjects[i];
        if (!o.userData || o.userData.type !== "tray" || !o.userData._tool) continue;
        var tm = o.userData._tool, ts = IS.state(tm), ud = o.userData;
        if ((ud.fill || 0) > 0.05) {
            if (ud.liquidType === "water") { ts.dirt = Math.max(0, ts.dirt - dt * 0.09); ud.dirty = true; }
            else { D.rollerState = ud.liquidType; D.rollerCharge = Math.min(D.rollerChargeMax || 1, (D.rollerCharge || 0) + dt * 0.22); ts.dirt = Math.min(1, ts.dirt + dt * 0.03); }
            ud.fill = Math.max(0, ud.fill - dt * 0.01);
            R.updateTrayVisual(o);
        }
    }
});
function soakAct(label, sec, water, done) {
    var m = roller(), s = IS.state(m);
    return { id: "soak", label: label, icon: "🫧",
        disabled: s.dirt < 0.2 || !water, reason: s.dirt < 0.2 ? "Валик ещё чистый" : "Нужна вода",
        duration: sec, progress: "Замачивание валика",
        onDone: function () {
            s.dirt = Math.max(0, s.dirt - 0.85); s.wet = 1; s.wrung = false;
            IS.use(m, 3); done();
            window.GameLogic.showHintText("Ворс отмыт. Загрязнение " + Math.round(s.dirt * 100) + "%");
            if (window.GameLogic.paintRoller) window.GameLogic.paintRoller(m, D.rollerState);
        } };
}
window.Hooks.onAction(function (o, ud) {
    var m = roller(), out = [];
    if (m && ud) {
        var s = IS.state(m);
        if (ud.type === "bucket") out.push(soakAct("Замочить валик в ведре с водой", 6.0, ud.content === "water" && (ud.volumeUsed || 0) > 0.5, function () { ud.dirty = true; ud.volumeUsed = Math.max(0, (ud.volumeUsed || 0) - 0.2); }));
        if (ud.type === "sink") out.push(soakAct("Промыть валик под краном", 4.5, !!(R.tapValve && R.tapValve.userData.open), function () {}));
        if (ud.type === "tray") {
            out.push(soakAct("Замочить валик в ванночке с водой", 5.0, ud.liquidType === "water" && (ud.fill || 0) > 0.2, function () { ud.dirty = true; }));
            if (!ud._tool) out.push({ id: "putroller", label: "Оставить валик в ванночке", icon: "📥", run: function () {
                var side = D.handWith("roller"), mesh = R.heldToolMeshes[side];
                D.freeHand(side); R.heldToolMeshes[side] = null;
                mesh.userData.isHeld = false;
                mesh.position.set(0, 0.13, 0); mesh.rotation.set(0, 0, Math.PI / 2); mesh.scale.set(0.9, 0.9, 0.9);
                o.add(mesh); ud._tool = mesh;
                window.GameLogic.renderHeldItems();
                window.GameLogic.showHintText("Валик лежит в ванночке — пропитывается сам");
            } });
        }
        if (s.dirt > 0.5) out.push({ id: "warnroll", label: "Ворс забит — эффективность падает", icon: "⚠️", disabled: true, reason: "Замочи валик в воде" });
    }
    if (ud && ud.type === "tray" && ud._tool) {
        out.unshift({ id: "takeroller", label: "Достать валик из ванночки", icon: "📤", run: function () {
            var side = D.giveItemToHand("roller");
            if (!side) { window.GameLogic.showHintText("Руки заняты — освободи (Q)"); return; }
            var mesh = ud._tool; o.remove(mesh); ud._tool = null;
            mesh.scale.set(1, 1, 1); mesh.userData.isHeld = true;
            R.heldToolMeshes[side] = mesh;
            window.GameLogic.renderHeldItems();
            window.GameLogic.showHintText("Валик в руке, заряд " + Math.round((D.rollerCharge || 0) * 100) + "%");
        } });
    }
    return out;
});
window.Hooks.onInfo(function (o, ud) {
    if (!ud) return [];
    if (ud.type === "tool" && ud.toolName === "roller") {
        var s = IS.state(o);
        return [{ k: "Ворс", v: Math.round((1 - s.wear) * 100) + "% ресурса" },
                { k: "Забит составом", v: Math.round(s.dirt * 100) + "% " + (s.dirt > 0.5 ? "(замочить)" : "") }];
    }
    if (ud.type === "tray") return [{ k: "Содержимое", v: (ud.fill || 0).toFixed(2) + " л " + ({ water: "воды", glue: "клея", primer: "грунтовки" }[ud.liquidType] || "пусто") + (ud.dirty ? " (мутное)" : "") },
        { k: "Валик внутри", v: ud._tool ? "да, пропитывается" : "нет" }];
    if (ud.type === "bucket") return [{ k: "Вода", v: ud.dirty ? "мутная после отжима/замачивания" : "чистая" }];
    return [];
});
})();
`);

let h = fs.readFileSync('index.html', 'utf8').replace(/^\uFEFF/, '');
if (!h.includes('js/core/hooks.js')) {
  h = h.replace('</body>', '<script src="js/core/hooks.js"></script>\n<script src="js/systems/itemstate.js"></script>\n<script src="js/systems/rag.js"></script>\n<script src="js/systems/soak.js"></script>\n</body>');
  fs.writeFileSync('index.html', '\uFEFF' + h, 'utf8');
}
let c = fs.readFileSync('css/style.css', 'utf8').replace(/^\uFEFF/, '');
if (!c.includes('#item-card')) {
  c += `
#item-card{position:absolute;top:50%;right:22px;transform:translateY(-50%) translateX(12px);width:330px;max-width:86vw;
background:linear-gradient(160deg,rgba(22,30,42,.97),rgba(9,13,19,.98));border:1px solid rgba(79,195,247,.4);
border-radius:13px;padding:15px 17px;box-shadow:0 24px 64px rgba(0,0,0,.7);opacity:0;visibility:hidden;transition:opacity .16s,transform .16s;z-index:35;}
#item-card.visible{opacity:1;visibility:visible;transform:translateY(-50%) translateX(0);}
.ic-head{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin-bottom:9px;}
.ic-title{font-size:14px;font-weight:800;color:#4fc3f7;line-height:1.3;}
.ic-close{font-size:10px;color:#6b7787;white-space:nowrap;}
.ic-bar{height:7px;border-radius:4px;background:rgba(255,255,255,.1);overflow:hidden;margin-bottom:12px;}
.ic-fill{height:100%;border-radius:4px;transition:width .2s;}
.ic-fill.ok{background:linear-gradient(90deg,#2e7d32,#8bc34a);}
.ic-fill.warn{background:linear-gradient(90deg,#ef6c00,#ffb020);}
.ic-fill.bad{background:linear-gradient(90deg,#b71c1c,#ff5252);}
.ic-grid{display:grid;grid-template-columns:auto 1fr;gap:5px 12px;font-size:11.5px;}
.ic-k{color:#7d8b9c;white-space:nowrap;}
.ic-v{color:#dfe7ef;font-weight:600;text-align:right;}
`;
  fs.writeFileSync('css/style.css', '\uFEFF' + c, 'utf8');
}
let cp = fs.existsSync('PROJECT_CONTEXT.md') ? 'PROJECT_CONTEXT.md' : (fs.existsSync('docs/PROJECT_CONTEXT.md') ? 'docs/PROJECT_CONTEXT.md' : null);
if (cp) {
  let p = fs.readFileSync(cp, 'utf8').replace(/^\uFEFF/, '');
  if (!p.includes('F: хуки расширения')) {
    const e = `### 2026-11-22 (F: хуки расширения + тряпка, износ, замачивание)
- ✅ js/core/hooks.js: onFrame / onAction / onInfo / onHint / registerStroke. game.js и renderer.js больше не правятся
- ✅ Фича = новый файл в js/systems + строка в index.html
- ✅ IS: паспорт, материал, происхождение, износ, циклы, влага, грязь у каждого предмета и стационара
- ✅ Меню: «Информация о предмете» для любого объекта, карточка с ресурсом и заменяемостью
- ✅ Предмет в луже намокает по материалу, сохнет; отжатая тряпка сохнет ×2.6
- ✅ Тряпка: насыщение 0..100%, при 95%+ не берёт влагу; бумагу вытереть нельзя
- ✅ Отжим в ведро / раковину / ванночку / на пол / в канистру — объём переходит в приёмник
- ✅ Валик пачкается клеем и грунтом, замачивается в ведре, под краном, в ванночке
- ✅ Валик можно оставить в ванночке — виден, пропитывается сам, легенда «с валиком»
`;
    p = /#+\s*История изменений/.test(p) ? p.replace(/(#+\s*История изменений\s*\n)/, '$1' + e) : p + '\n\n## История изменений\n' + e;
    fs.writeFileSync(cp, '\uFEFF' + p, 'utf8');
  }
}
['js/core/hooks.js', 'js/systems/itemstate.js', 'js/systems/rag.js', 'js/systems/soak.js'].forEach(f => {
  try { execSync('"' + process.execPath + '" --check "' + f + '"'); ck(true, 'node --check ' + f); } catch (e) { ck(false, f); }
});
const h2 = fs.readFileSync('index.html', 'utf8');
ck(h2.indexOf('js/game.js') < h2.indexOf('js/core/hooks.js'), 'index.html: хуки грузятся после game.js');
ck(h2.includes('js/systems/soak.js'), 'index.html: все модули подключены');
ck(fs.readFileSync('css/style.css', 'utf8').includes('#item-card'), 'css: карточка информации');
console.log(FAIL ? '\n❌ ОТКАЗЫ — пришли вывод.' : '\n🎉 Готово. Ctrl+Shift+R. Дальше каждая фича — один файл на 30–80 строк.');
console.log('Тест: тряпка в руку → ЛКМ по луже, води → насыщение растёт → при 95% отказ → удерживай E по ведру → «Отжать тряпку в ведро» → ведро мутнеет, тряпка сохнет быстрее. Валик с клеем по стене → грязь → удерживай E по ведру с водой → «Замочить». Ванночка → «Оставить валик» → виден внутри, легенда «с валиком». Любое наведение → E-меню → «Информация о предмете».');