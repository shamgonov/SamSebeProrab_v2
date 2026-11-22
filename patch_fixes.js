const fs = require('fs');
let h = fs.readFileSync('index.html', 'utf8').replace(/^\uFEFF/, '');
if (!h.includes('js/systems/fixes.js')) {
  h = h.replace('</body>', '<script src="js/systems/fixes.js"></script>\n</body>');
  fs.writeFileSync('index.html', '\uFEFF' + h, 'utf8');
  console.log('✅ fixes.js подключён');
} else console.log('ℹ️ уже подключён');
try { require('child_process').execSync('"'+process.execPath+'" --check js/systems/fixes.js"'); console.log('✅ ЧЕК node --check fixes.js'); }
catch (e) { console.log('❌ синтаксис fixes.js'); }