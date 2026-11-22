(function () {
"use strict";
window.EventBus = {
    _listeners: {},
    on: function (event, callback) {
        if (!this._listeners[event]) this._listeners[event] = [];
        this._listeners[event].push(callback);
    },
    emit: function (event, data) {
        if (!this._listeners[event]) return;
        for (var i = 0; i < this._listeners[event].length; i++) {
            try { this._listeners[event][i](data); } catch (e) { console.error(e); }
        }
    }
};
})();