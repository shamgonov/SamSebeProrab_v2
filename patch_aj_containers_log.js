const fs = require('fs'), { execSync } = require('child_process');

let c = fs.readFileSync('js/systems/containers.js', 'utf8').replace(/^\uFEFF/, '');

// Удаляем все строки с console.log
const lines = c.split('\n');
const cleaned = lines.filter(l => !l.includes('console.log(')).join('\n');

fs.writeFileSync('js/systems/containers.js', '\uFEFF' + cleaned, 'utf8');
console.log('✅ containers.js: все console.log удалены');

try { execSync('"' + process.execPath + '" --check js/systems/containers.js"'); console.log('✅ ЧЕК'); } catch (e) { console.log('❌ синтаксис'); }

const check = fs.readFileSync('js/systems/containers.js', 'utf8');
if (check.includes('console.log')) {
  console.log('❌ Ещё остались console.log!');
} else {
  console.log('✅ Ни одного console.log в файле');
}

console.log('\n🎉 Ctrl+Shift+R — консоль будет чистой.');