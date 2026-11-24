const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(path.resolve(__dirname, '..', 'mamusa_guayana.db'), { readOnly: true });
for (const r of db.prepare("SELECT name, sql FROM sqlite_master WHERE type IN ('table','trigger') ORDER BY type, name").all()) {
  console.log('---', r.type, r.name);
  console.log(r.sql);
}
db.close();
