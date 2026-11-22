/* js/systems/audio.js — процедурный звук: кран, шорох прохода, щелчки. */
(function () {
"use strict";
window.GameAudio = {
    ctx: null, master: null, waterGain: null, strokeGain: null, strokeFilter: null, muted: false, ready: false,
    ensure: function () {
        if (this.ready) return;
        try {
            var AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            this.ctx = new AC();
            this.master = this.ctx.createGain();
            this.master.gain.value = this.muted ? 0 : 0.9;
            this.master.connect(this.ctx.destination);
            var len = Math.floor(this.ctx.sampleRate * 2);
            var buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
            var d = buf.getChannelData(0);
            for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.6;
            var s1 = this.ctx.createBufferSource(); s1.buffer = buf; s1.loop = true;
            var bp = this.ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 900; bp.Q.value = 0.6;
            var lp = this.ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2600;
            this.waterGain = this.ctx.createGain(); this.waterGain.gain.value = 0;
            s1.connect(bp); bp.connect(lp); lp.connect(this.waterGain); this.waterGain.connect(this.master); s1.start();
            var s2 = this.ctx.createBufferSource(); s2.buffer = buf; s2.loop = true;
            this.strokeFilter = this.ctx.createBiquadFilter();
            this.strokeFilter.type = "bandpass"; this.strokeFilter.frequency.value = 1400; this.strokeFilter.Q.value = 1.1;
            this.strokeGain = this.ctx.createGain(); this.strokeGain.gain.value = 0;
            s2.connect(this.strokeFilter); this.strokeFilter.connect(this.strokeGain); this.strokeGain.connect(this.master); s2.start();
            this.ready = true;
        } catch (e) { this.ready = false; }
    },
    resume: function () { this.ensure(); try { if (this.ctx && this.ctx.state === "suspended") this.ctx.resume(); } catch (e) {} },
    setWater: function (on) {
        this.ensure(); if (!this.ready) return;
        try { var t = this.ctx.currentTime; this.waterGain.gain.cancelScheduledValues(t);
            this.waterGain.gain.setTargetAtTime(on ? 0.16 : 0.0, t, 0.12); } catch (e) {}
    },
    setStroke: function (kind, speed) {
        this.ensure(); if (!this.ready) return;
        try {
            var t = this.ctx.currentTime;
            if (!kind || kind === "off" || !(speed > 0.0006)) { this.strokeGain.gain.setTargetAtTime(0, t, 0.05); return; }
            var tune = { water: { f: 700, q: 0.8, g: 0.10 }, primer: { f: 1100, q: 1.0, g: 0.11 },
                glue: { f: 520, q: 1.4, g: 0.13 }, tear: { f: 2600, q: 0.7, g: 0.16 },
                wipe: { f: 1500, q: 0.9, g: 0.12 } }[kind] || { f: 1200, q: 1.0, g: 0.1 };
            var v = Math.min(1, speed * 90);
            this.strokeFilter.frequency.setTargetAtTime(tune.f * (0.8 + v * 0.7), t, 0.06);
            this.strokeFilter.Q.setTargetAtTime(tune.q, t, 0.1);
            this.strokeGain.gain.setTargetAtTime(tune.g * (0.25 + v * 0.9), t, 0.05);
        } catch (e) {}
    },
    blip: function (freq, dur, type) {
        this.ensure(); if (!this.ready || this.muted) return;
        try {
            var t = this.ctx.currentTime;
            var o = this.ctx.createOscillator(), g = this.ctx.createGain();
            o.type = type || "triangle"; o.frequency.setValueAtTime(freq, t);
            g.gain.setValueAtTime(0.0001, t);
            g.gain.exponentialRampToValueAtTime(0.18, t + 0.01);
            g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
            o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
        } catch (e) {}
    },
    click: function () { this.blip(320, 0.09, "square"); },
    success: function () { this.blip(660, 0.12, "triangle"); var s = this; setTimeout(function () { s.blip(880, 0.16, "triangle"); }, 90); },
    fail: function () { this.blip(160, 0.16, "sawtooth"); },
    setMuted: function (m) { this.muted = !!m; this.ensure(); try { if (this.master) this.master.gain.value = this.muted ? 0 : 0.9; } catch (e) {} return this.muted; },
    slosh: function (volume, dur) {
        this.ensure(); if (!this.ready || this.muted || volume <= 0.01) return;
        try {
            var t = this.ctx.currentTime;
            var len = Math.floor(this.ctx.sampleRate * dur);
            var buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
            var d = buf.getChannelData(0);
            for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(i / len * Math.PI) * 0.3;
            var src = this.ctx.createBufferSource(); src.buffer = buf;
            var bp = this.ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 400; bp.Q.value = 0.5;
            var g = this.ctx.createGain(); g.gain.value = Math.min(0.25, volume * 0.08);
            src.connect(bp); bp.connect(g); g.connect(this.master); src.start(t);
        } catch (e) {}
    },
    pour: function (dur) {
        this.ensure(); if (!this.ready || this.muted) return;
        try {
            var t = this.ctx.currentTime;
            var len = Math.floor(this.ctx.sampleRate * dur);
            var buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
            var d = buf.getChannelData(0);
            for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.4;
            var src = this.ctx.createBufferSource(); src.buffer = buf;
            var lp = this.ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 800;
            var g = this.ctx.createGain(); g.gain.value = 0.15;
            src.connect(lp); lp.connect(g); g.connect(this.master); src.start(t);
        } catch (e) {}
    },
    cap: function () { this.blip(180, 0.08, "square"); setTimeout(function () { window.GameAudio.blip(120, 0.06, "square"); }, 60); }
};
})();