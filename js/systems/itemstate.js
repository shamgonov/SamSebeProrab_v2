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
        // Инструменты хранят вид в toolName, а не в type — иначе паспорт теряет материал и впитываемость
        var key = ud.type;
        if (key === "tool" && ud.toolName) key = ud.toolName;
        var p = P[key] || { n: ud.name || "Объект", c: "Объект", m: "—", o: "—", ab: false, life: 1000, u: "циклов" };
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
        var s = this.state(o);
        if (s && s.wet > 0) return s.wet;
        return o.userData.wetness || 0;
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

document.addEventListener("keydown", function (e) {
    if (e.code !== "KeyI" || e.repeat) return;
    var t = window.GameLogic.currentTarget();
    if (!t || !t.obj) { window.GameLogic.showHintText("Наведись на предмет"); return; }
    if (window.IS) window.IS.card(t.obj);
});
})();
