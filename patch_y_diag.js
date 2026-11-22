const fs = require('fs'), { execSync } = require('child_process');
const rd = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const wr = (f, s) => fs.writeFileSync(f, '\uFEFF' + s, 'utf8');

let h = rd('js/core/hooks.js');

// Добавляем имя хука в лог ошибки
h = h.replace(
  'for (var i = 0; i < this._act.length; i++) { try { var a = this._act[i](o, u); if (a && a.length) r = r.concat(a); } catch (e) { console.error(\'[hook act]\', e); } }',
  'for (var i = 0; i < this._act.length; i++) { try { var a = this._act[i](o, u); if (a && a.length) r = r.concat(a); } catch (e) { console.error(\'[hook act #\' + i + \']\', e.message, this._act[i].name || \'anon\'); } }'
);

wr('js/core/hooks.js', h);

try { execSync('"' + process.execPath + '" --check js/core/hooks.js"'); console.log('✅ ЧЕК hooks.js'); } catch (e) { console.log('❌ синтаксис'); }

console.log('🎉 Готово. Ctrl+Shift+R. Открой консоль (F12) — там будет номер хука и текст ошибки. Пришли скриншот.');