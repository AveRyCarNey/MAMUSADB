const fs = require('fs');
const p = process.argv[2] || '.env';
const txt = fs.readFileSync(p, 'utf8');
for (const line of txt.split(/\r?\n/)) {
  const l = line.trim();
  if (!l || l.startsWith('#')) continue;
  const i = l.indexOf('=');
  if (i === -1) {
    console.log(l + ' = (no equals sign)');
    continue;
  }
  const name = l.slice(0, i);
  const val = l.slice(i + 1);
  console.log(name + ' = ' + (val ? 'SET(len=' + val.length + ')' : 'EMPTY'));
}
