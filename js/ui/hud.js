(function () {
"use strict";
window.GameUI = {
    elements: {},
    init: function () {
        this.elements.hint = document.getElementById('action-hint');
        console.log('[UI] initialized');
    },
    showHint: function (text) {
        if (!this.elements.hint) return;
        if (text) {
            this.elements.hint.textContent = text;
            this.elements.hint.classList.add('visible');
        } else {
            this.elements.hint.classList.remove('visible');
        }
    }
};
})();