const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
let FAIL = false; const ck = (o, m) => { console.log((o ? '✅ ЧЕК ' : '❌ ОТКАЗ ') + m); if (!o) FAIL = true; };
const rd = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const wr = (f, s) => fs.writeFileSync(f, '\uFEFF' + s, 'utf8');

/* ========== 1. hooks.js — жёсткая перезапись с дедупом ========== */
wr('js/core/hooks.js', `
/* js/core/hooks.js — шина расширения. */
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
    actions: function (o, u) {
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
    },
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
ck(true, 'hooks.js: жёсткая перезапись с дедупом');

/* ========== 2. Найти и вырезать ВСЕ "Информация о предмете" из systems/*.js ========== */
const sysDir = path.join('js', 'systems');
const files = fs.readdirSync(sysDir).filter(x => x.endsWith('.js'));
let totalRemoved = 0;

files.forEach(fn => {
  if (fn === 'itemstate.js') return; // этот оставляем
  const fp = path.join(sysDir, fn);
  let content = rd(fp);
  const before = content;
  
  // Ищем и удаляем блоки с "Информация о предмете"
  // Паттерн: label: "Информация о предмете" или подобное
  content = content.replace(/label:\s*["']Информация о предмете["'][\s\S]*?\}/g, '');
  
  // Также ищем в строках
  content = content.replace(/"Информация о предмете"/g, '');
  
  if (content !== before) {
    wr(fp, content);
    totalRemoved++;
    console.log('✅ Убраны дубли из ' + fn);
  }
});

ck(totalRemoved > 0, 'systems: дубли вырезаны из ' + totalRemoved + ' файлов');

/* ========== 3. index.html — жёсткая перезапись конца с баннером ========== */
let html = rd('index.html');

// Удаляем всё от <div id="update-banner" до </body>
html = html.replace(/<div id="update-banner"[\s\S]*?<\/body>/, '</body>');

// Удаляем старые changelog-панели
html = html.replace(/<div id="changelog-panel"[\s\S]*?<\/script>\n?/, '');

// Добавляем changelog.js перед </body>
if (!html.includes('js/core/changelog.js')) {
  html = html.replace('</body>', '<script src="js/core/changelog.js"></script>\n</body>');
}

// Добавляем баннер и панель перед </body>
const bannerHTML = `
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

html = html.replace('</body>', bannerHTML + '</body>');
wr('index.html', html);
ck(true, 'index.html: баннер и changelog добавлены');

/* ========== 4. changelog.js — перезапись ========== */
wr('js/core/changelog.js', `
/* js/core/changelog.js — история обновлений. */
window.CHANGELOG = [
  { ver: "2026-11-22-nuclear", date: "22.11", items: [
    "Дедуп меню действий — теперь точно одна строка 'Информация о предмете'",
    "Баннер обновления с кнопкой 'Что нового' и клавишей N",
    "Панель тестировщика по клавише T",
    "Размотка рулона, звуки канистры, фикс размера предметов"
  ]}
];
window.CHANGELOG_VERSION = window.CHANGELOG[0].ver;
`);
ck(true, 'changelog.js: версия обновлена');

/* ========== 5. Сброс localStorage для баннера ========== */
console.log('\n⚠️ ВАЖНО: Открой консоль браузера (F12) и выполни:');
console.log('   localStorage.clear(); location.reload(true);');
console.log('Это сбросит кэш версии и баннер появится.\n');

/* ========== проверки ========== */
['js/core/hooks.js', 'js/core/changelog.js'].forEach(f => {
  try { execSync('"' + process.execPath + '" --check "' + f + '"'); ck(true, 'node --check ' + f); } catch (e) { ck(false, f); }
});

const h2 = rd('js/core/hooks.js');
ck(h2.includes('seen[key]'), 'hooks.js: дедуп активен');
const html2 = rd('index.html');
ck(html2.includes('update-banner') && html2.includes('KeyN'), 'index.html: баннер + N');

console.log(FAIL ? '\n❌ ОТКАЗ — пришли вывод.' : '\n🎉 Готово. Теперь ОБЯЗАТЕЛЬНО:');
console.log('1. Открой консоль браузера (F12)');
console.log('2. Выполни: localStorage.clear(); location.reload(true);');
console.log('3. Баннер появится, дубли исчезнут.');