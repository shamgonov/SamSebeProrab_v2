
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
                var it = a[j];
                if (!it) continue;
                var key = (it.id || it.label || '').toLowerCase();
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
    // Предметы без UV: смещение считаем по точке попадания, иначе проход по предмету «не двигается»
    if (!uv && hit && hit.point && s.lastPoint) moved = hit.point.distanceTo(s.lastPoint);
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
    if (c.obj !== s.obj) { s.obj = c.obj; s.lastUV = null; s.lastPoint = null; s.announced = false; }
    def.update(c);
    if (this.stroke === s) {
        s.lastUV = c.uv;
        if (c.hit && c.hit.point) s.lastPoint = c.hit.point.clone(); else s.lastPoint = null;
        s.speed = c.moved;
    }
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
