const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

const DB_PATH = path.join(__dirname, 'mamusa_guayana.db');
const SCHEMA_PATH = path.join(__dirname, '..', 'database', 'schema.sql');

const db = new DatabaseSync(DB_PATH);

function initDatabase() {
  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf-8');
  db.exec(schemaSql);

  const cols = db.prepare("PRAGMA table_info(orden_compra_item)").all().map(c => c.name);
  const newCols = [
    ['nombre_eq_fab1', 'VARCHAR(200)'],
    ['nombre_eq_fab2', 'VARCHAR(200)'],
    ['tipo_empacadura', 'VARCHAR(100)'],
    ['equivalencias_json', 'TEXT'],
    ['especificaciones_tecnicas', 'TEXT']
  ];
  for (const [col, type] of newCols) {
    if (!cols.includes(col)) {
      db.exec(`ALTER TABLE orden_compra_item ADD COLUMN ${col} ${type}`);
    }
  }

  const ocCols = db.prepare("PRAGMA table_info(orden_compra)").all().map(c => c.name);
  if (!ocCols.includes('tomo_id')) {
    db.exec('ALTER TABLE orden_compra ADD COLUMN tomo_id INTEGER REFERENCES tomo(id) ON DELETE SET NULL');
  }

  const tomoCols = db.prepare("PRAGMA table_info(tomo)").all().map(c => c.name);
  if (!tomoCols.includes('descripcion')) {
    db.exec('ALTER TABLE tomo ADD COLUMN descripcion TEXT');
  }

  const suc = db.prepare('SELECT id FROM sucursal LIMIT 1').get();
  if (!suc) {
    db.prepare(`
      INSERT INTO sucursal (codigo, nombre, ubicacion)
      VALUES ('MAMUSA-GUA', 'Sucursal Guayana — Puerto Ordaz', 'Puerto Ordaz, Estado Bolívar')
    `).run();
  }

  console.log('[DB] Esquema de base de datos verificado e inicializado sin datos mock.');
}

initDatabase();

module.exports = db;
