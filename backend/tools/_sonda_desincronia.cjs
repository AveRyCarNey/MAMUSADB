// Sonda desechable: qué detecta y qué no detecta una desincronización FTS5
// (contenido externo). Solo lectura de la base real + copia temporal.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { DatabaseSync } = require('node:sqlite')
const {
  FTS_TABLE, CHUNKS_TABLE, TRIGGERS,
  crearTablaFTS, crearTriggers, columnasFTS, contarFilasFTS, filasIndexadasReales,
  verificarIntegridadLexica, reindexarLexico,
} = require('../services/busquedaLexica')

const BASE_REAL = path.resolve(__dirname, '..', 'mamusa_guayana.db')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sonda-desync-'))
const copia = path.join(dir, 'copia.db')
fs.copyFileSync(BASE_REAL, copia)
const db = new DatabaseSync(copia)

const base = () => db.prepare(`SELECT COUNT(*) c FROM ${CHUNKS_TABLE}`).get().c
const indexado = () => filasIndexadasReales(db)
const busqueda = (t) => db.prepare(`SELECT count(*) c FROM ${FTS_TABLE} WHERE ${FTS_TABLE} MATCH ?`).get(t).c
const integridad = () => { try { db.exec(`INSERT INTO ${FTS_TABLE}(${FTS_TABLE}) VALUES('integrity-check')`); return true } catch { return false } }
const borrarTriggers = () => { for (const t of TRIGGERS) db.exec(`DROP TRIGGER IF EXISTS ${t}`) }

const estado = (etiqueta) => console.log(etiqueta.padEnd(34), JSON.stringify({
  base: base(), contarFilasFTS: contarFilasFTS(db), docsize: indexado(), integrity: integridad(),
  hit_SONDA: busqueda('"sonatermino"'), fantasma: db.prepare(`SELECT count(*) c FROM ${FTS_TABLE} f LEFT JOIN ${CHUNKS_TABLE} c ON c.id=f.rowid WHERE f.rowid NOT IN (SELECT id FROM ${CHUNKS_TABLE})`).get().c,
}))

db.exec(`DROP TABLE IF EXISTS ${FTS_TABLE}`)
crearTablaFTS(db)
crearTriggers(db)
reindexarLexico(db)
console.log('columnas FTS:', columnasFTS(db).join(','))
estado('base sana')

console.log('\n== A. INSERT sin triggers ==')
borrarTriggers()
const idInsert = db.prepare(`INSERT INTO ${CHUNKS_TABLE}(tomo_id, indice_chunk, contenido_texto, metadata_json) VALUES ((SELECT id FROM tomo ORDER BY id LIMIT 1), 999901, 'texto con sonatermino insertado sin trigger', '{}')`).run().lastInsertRowid
estado('tras insert sin trigger')
console.log('rebuild repara:', (() => { db.exec(`INSERT INTO ${FTS_TABLE}(${FTS_TABLE}) VALUES('rebuild')`); return { docsize: indexado(), hit: busqueda('"sonatermino"') } })())
crearTriggers(db)
db.prepare(`DELETE FROM ${CHUNKS_TABLE} WHERE id=?`).run(idInsert)

console.log('\n== B. DELETE sin triggers ==')
const idBorrar = db.prepare(`INSERT INTO ${CHUNKS_TABLE}(tomo_id, indice_chunk, contenido_texto, metadata_json) VALUES ((SELECT id FROM tomo ORDER BY id LIMIT 1), 999902, 'fila con sonatermino que luego borro sin trigger', '{}')`).run().lastInsertRowid
crearTriggers(db)
console.log('indexado antes del borrado:', { hit: busqueda('"sonatermino"'), docsize: indexado() })
borrarTriggers()
db.prepare(`DELETE FROM ${CHUNKS_TABLE} WHERE id=?`).run(idBorrar)
estado('tras delete sin trigger')
console.log('rebuild repara:', (() => { db.exec(`INSERT INTO ${FTS_TABLE}(${FTS_TABLE}) VALUES('rebuild')`); return { docsize: indexado(), hit: busqueda('"sonatermino"'), fantasma: 0 } })())

console.log('\n== C. UPDATE sin triggers (misma cantidad de filas) ==')
crearTriggers(db)
const idUpd = db.prepare(`INSERT INTO ${CHUNKS_TABLE}(tomo_id, indice_chunk, contenido_texto, metadata_json) VALUES ((SELECT id FROM tomo ORDER BY id LIMIT 1), 999903, 'texto original sonatermino viejo', '{}')`).run().lastInsertRowid
borrarTriggers()
db.prepare(`UPDATE ${CHUNKS_TABLE} SET contenido_texto = ? WHERE id = ?`).run('texto nuevo sin vocabloviejo pero con sonaterminonuevo', idUpd)
estado('tras update sin trigger')
console.log('busca viejo (debería 0):', busqueda('"vocabloviejo"'), 'busca nuevo (debería 1):', busqueda('"sonaterminonuevo"'))
console.log('docsize de la fila modificada:', db.prepare(`SELECT sz FROM ${FTS_TABLE}_docsize WHERE id=?`).get(idUpd))
console.log('¿docsize delata el update? docsize=', indexado(), 'base=', base())

console.log('\n== D. ¿rebuild es idempotente y barato? ==')
for (const n of [1, 2]) {
  const t0 = Date.now()
  db.exec(`INSERT INTO ${FTS_TABLE}(${FTS_TABLE}) VALUES('rebuild')`)
  console.log(`rebuild #${n}: ms=${Date.now() - t0} docsize=${indexado()} base=${base()} integrity=${integridad()}`)
}
console.log('triggers presentes tras todo:', TRIGGERS.map(t => !!db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name=?").get(t)))

db.close()
fs.rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 })
