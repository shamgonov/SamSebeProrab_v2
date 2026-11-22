const fs = require('fs');
let u = fs.readFileSync('js/systems/unroll.js', 'utf8').replace(/^\uFEFF/, '');

u = u.replace(/\n\s*console\.log\('[unroll] проверяем размотку[\s\S]*?\);\n/g, '\n');
u = u.replace(/console\.log\('[unroll].*?\);/g, '');

fs.writeFileSync('js/systems/unroll.js', '\uFEFF' + u, 'utf8');
console.log('✅ unroll.js: отладочные логи удалены');

try { require('child_process').execSync('"' + process.execPath + '" --check js/systems/unroll.js"'); console.log('✅ ЧЕК'); } catch (e) { console.log('❌ синтаксис'); }
console.log('🎉 Ctrl+Shift+R — консоль очистится.');