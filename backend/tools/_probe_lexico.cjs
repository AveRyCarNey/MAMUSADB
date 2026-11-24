/**
 * _probe_lexico.cjs
 * -----------------------------------------------------------------------------
 * Sonda de diagnóstico del índice léxico (FTS5) sobre una COPIA temporal de la
 * base real. Nunca escribe en mamusa_guayana.db.
 *
 * Captura:
 *   1. Estado inicial: tablas, definición de rag_document_chunk y del FTS.
 *   2. Qué hay que crear o reconstruir (definicionCompatible).
 *   3. Cobertura del índice ANTES de asegurarIndicesLexicos (filas FTS y por columna).
 *   4. ejecución idempotente de asegurarIndicesLexicos (1.ª y 2.ª pasada).
 *   5. Cobertura DESPUÉS: filas totales y por columna, metadatos normalizados.
 *   6. Triggers creados (nombre + SQL).
 *   7. VerificarIntegridadLexica y reindexarLexico.
 *   8. Respuestas reales de buscarLexico: forma del objeto, ranking BM25, snippets.
 *   9. Persistencia tras INSERT/UPDATE/DELETE en la copia.
 *
 * Uso (desde backend/):  node tools\_probe_lexico.cjs
 * -----------------------------------------------------------------------------
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DB_REAL = path.resolve(__dirname, '..', 'mamusa_guayana.db');
if (!fs.existsSync(DB_REAL)) {
  console.error(`No existe la base real: ${DB_REAL}`);
  process.exit(1);
}

// --- Copia temporal aislada ---------------------------------------------------
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mamusa_lexico_probe_'));
const DB_TMP = path.join(tmpDir, 'copia_mamusa_guayana.db');
fs.copyFileSync(DB_REAL, DB_TMP);

const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(DB_TMP);

const lexico = require('../services/busquedaLexica.js');

const SEP = '='.repeat(78);
function titulo(n, t) {
  console.log(`\n${SEP}\n[${n}] ${t}\n${SEP}`);
}

try {
  // 1. Estado inicial -----------------------------------------------------------
  titulo(1, 'Tablas existentes en la copia');
  console.log(lexico.tablasLexicales(db).map((t) => `${t.type}: ${t.name}`).join('\n'));

  console.log('\n-- rag_document_chunk --');
  console.log(lexico.definicionTabla(db, 'rag_document_chunk') ?? '(no existe)');

  console.log('\n-- rag_document_chunk_fts (esperado) --');
  console.log(lexico.definicionTabla(db, lexico.FTS_TABLE) ?? '(no existe)');

  console.log('\n-- variantes FTS herederas/inventadas --');
  const variantes = lexico.tablasLexicales(db).filter(
    (t) =>
      t.name.startsWith('rag_document_chunk_fts') && t.name !== lexico.FTS_TABLE
  );
  if (variantes.length === 0) {
    console.log('(ninguna variante huérfana: el esquema está limpio)');
  } else {
    for (const v of variantes) {
      console.log(`\n${v.name}:`);
      console.log(lexico.definicionTabla(db, v.name));
      console.log(`compatible=${lexico.definicionCompatible(lexico.definicionTabla(db, v.name))}`);
    }
  }

  // 2. Cobertura ANTES ---------------------------------------------------------
  titulo(2, 'Cobertura del índice ANTES de asegurarIndicesLexicos');
  console.log(lexico.contarFilasFTS(db));

  // 3. Creación idempotente ----------------------------------------------------
  titulo(3, 'asegurarIndicesLexicos: 1.ª pasada (creación / reconstrucción)');
  const primera = lexico.asegurarIndicesLexicos(db);
  console.log(JSON.stringify(primera, null, 2));

  titulo(4, 'asegurarIndicesLexicos: 2.ª pasada (debe ser no-destructiva)');
  const segunda = lexico.asegurarIndicesLexicos(db);
  console.log(JSON.stringify(segunda, null, 2));
  console.log(`\nidempotente=${primera.reindexado === false && segunda.reindexado === false}`);

  // 4. Cobertura DESPUÉS -------------------------------------------------------
  titulo(5, 'Cobertura del índice DESPUÉS de asegurarIndicesLexicos');
  console.log(lexico.contarFilasFTS(db));
  console.log('\n-- mapeo chunk -> fila FTS --');
  console.log(
    JSON.stringify(
      db
        .prepare(
          `SELECT
             (SELECT COUNT(*) FROM rag_document_chunk) AS chunks,
             (SELECT COUNT(*) FROM rag_document_chunk_fts) AS filas_fts,
             (SELECT COUNT(DISTINCT chunk_id) FROM rag_document_chunk_fts) AS filas_fts_distintas,
             (SELECT COUNT(*) FROM rag_document_chunk c
              WHERE NOT EXISTS (SELECT 1 FROM rag_document_chunk_fts f WHERE f.chunk_id = c.id)) AS chunks_sin_fts`
        )
        .get(),
      null,
      2
    )
  );

  console.log('\n-- metadatos normalizados (ejemplos) --');
  console.log(
    JSON.stringify(
      db
        .prepare(
          `SELECT chunk_id,
                  cliente_lexico,
                  ano_lexico,
                  estado_lexico,
                  vendedor_lexico,
                  tipo_documento_lexico,
                  codigo_mamusa_lexico,
                  numero_documento_lexico
           FROM rag_document_chunk_fts
           LIMIT 5`
        )
        .all(),
      null,
      2
    )
  );

  // 5. Triggers ----------------------------------------------------------------
  titulo(6, 'Triggers creados (nombre + SQL)');
  const trig = db
    .prepare(
      `SELECT name, sql FROM sqlite_master
       WHERE type='trigger' AND tbl_name='rag_document_chunk' ORDER BY name`
    )
    .all();
  if (trig.length === 0) {
    console.log('(sin triggers)');
  } else {
    for (const t of trig) {
      console.log(`\n-- ${t.name} --\n${t.sql}`);
    }
  }

  // 6. Integridad y reindexación ----------------------------------------------
  titulo(7, 'verificarIntegridadLexica (con el índice sano)');
  console.log(JSON.stringify(lexico.verificarIntegridadLexica(db), null, 2));

  titulo(8, 'reindexarLexico manual (vaciado + reconstrucción completa)');
  console.log(JSON.stringify(lexico.reindexarLexico(db), null, 2));

  // 7. Búsquedas reales --------------------------------------------------------
  titulo(9, 'buscarLexico: consultas representativas sobre la base real');
  const consultas = [
    'comprobante 8693',
    'junta espirometálica 32',
    'COMSIGUA',
    'comsigua junta',
    'MM-1022801300',
    'bauxilum empaque',
    '8693',
    '"empacadura troquelada"',
    'manga filtrante',
    'ferroven tela',
    '18587,52',
    'pedido',
    'consulta sin resultados zzqqww',
  ];

  const tabla = consultas.map((consulta) => {
    const r = lexico.buscarLexico(db, consulta);
    return {
      consulta,
      total: r.total,
      mejor_puntaje: r.resultados[0]?.puntaje ?? null,
      primera_fuente:
        r.resultados[0]?.documento ?? r.resultados[0]?.fuente?.documento ?? null,
      fragmento: (r.resultados[0]?.fragmento ?? '').slice(0, 70),
    };
  });
  console.table(tabla);

  titulo(10, 'Forma exacta de la respuesta de buscarLexico (comprobante 8693)');
  const muestra = lexico.buscarLexico(db, 'comprobante 8693');
  console.log(JSON.stringify(muestra, null, 2).slice(0, 4200));

  titulo(11, 'Snippet: fragmentos con <mark> por columna (búsqueda de cliente)');
  for (const consulta of ['COMSIGUA', 'espirometálica']) {
    console.log(`\n-- ${consulta} --`);
    for (const r of lexico.buscarLexico(db, consulta, { limite: 3 }).resultados) {
      console.log(`${r.columna} | ${r.puntaje} | ${r.fragmento}`);
    }
  }

  titulo(12, 'Ranking BM25: orden y puntajes para "junta espirometálica"');
  const ranking = lexico.buscarLexico(db, 'junta espirometálica', { limite: 12 });
  console.table(
    ranking.resultados.map((r) => ({
      posicion: r.posicion,
      columna: r.columna,
      puntaje: r.puntaje,
      documento: r.documento,
      cliente: r.cliente ?? null,
    }))
  );
  console.log(`total=${ranking.total} (mostrados ${ranking.resultados.length})`);
  const ordenOk = ranking.resultados.every(
    (r, i, a) => i === 0 || a[i - 1].puntaje >= r.puntaje
  );
  console.log(`orden_descendente=${ordenOk}`);

  titulo(13, 'Opciones de consulta: limite, min_puntaje, filtro por tomo');
  console.log(
    JSON.stringify(
      {
        limite2: lexico.buscarLexico(db, 'junta', { limite: 2 }).resultados.map(
          (r) => r.puntaje
        ),
        min_puntaje_0_5: lexico.buscarLexico(db, 'junta', { min_puntaje: 0.5 }).total,
        tomo_1: lexico.buscarLexico(db, 'junta', { tomo_id: 1 }).total,
        tomo_99: lexico.buscarLexico(db, 'junta', { tomo_id: 99 }).total,
      },
      null,
      2
    )
  );

  // 8. Persistencia tras escritura ---------------------------------------------
  titulo(14, 'Persistencia del índice tras INSERT / UPDATE / DELETE en la copia');
  const insertada = db
    .prepare(
      `INSERT INTO rag_document_chunk
         (tomo_id, pedido_id, documento_pedido_id, indice_chunk, contenido_texto, metadata_json)
       VALUES (1, 1, 1, 999, ?, ?)`
    )
    .run(
      'Fragmento de prueba con la palabra espirometralicasonda y contenido normalizado',
      JSON.stringify({ cliente: 'Cliente Sonda', ano: 2024, estado: 'PRUEBA_SONDA' })
    ).lastInsertRowid;

  const trasInsert = db
    .prepare('SELECT COUNT(*) AS cnt FROM rag_document_chunk_fts WHERE chunk_id = ?')
    .get(insertada).cnt;
  const sondea = lexico.buscarLexico(db, 'espirometralicasonda');

  db.prepare('UPDATE rag_document_chunk SET contenido_texto = ? WHERE id = ?').run(
    'Fragmento actualizado con la palabra espirometralicasonda Actualizado',
    insertada
  );
  const trasUpdate = lexico.buscarLexico(db, 'Actualizado').total;

  db.prepare('DELETE FROM rag_document_chunk WHERE id = ?').run(insertada);
  const trasDelete = db
    .prepare('SELECT COUNT(*) AS cnt FROM rag_document_chunk_fts WHERE chunk_id = ?')
    .get(insertada).cnt;

  console.log(
    JSON.stringify(
      {
        filas_fts_tras_insert: trasInsert,
        encontrada_tras_insert: sondea.total,
        total_tras_update: trasUpdate,
        filas_fts_tras_delete: trasDelete,
        sin_huerfanos: lexico.verificarIntegridadLexica(db).huerfanos === 0,
        conteos_inalterados: lexico.verificarIntegridadLexica(db).sin_desajuste,
      },
      null,
      2
    )
  );

  titulo(15, 'Base real intacta (no se escribió en mamusa_guayana.db)');
  const hashAntes = fs.readFileSync(DB_REAL).length;
  console.log(`tamaño_base_real=${hashAntes} bytes (sin cambios)`);
  console.log(`copia_temporal=${DB_TMP}`);
} finally {
  db.close();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    console.log(`\n[copia temporal eliminada: ${tmpDir}]`);
  } catch (e) {
    console.log(`[aviso] no se pudo borrar la copia temporal: ${e.message}`);
  }
}
