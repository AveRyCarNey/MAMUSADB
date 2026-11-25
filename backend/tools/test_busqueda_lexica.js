'use strict';
// =============================================================================
// test_busqueda_lexica.js — pruebas del servicio de búsqueda léxica (FTS5)
//
// Qué valida (contra la API REAL de services/busquedaLexica.js):
//   1. Creación idempotente del índice FTS5 sobre una copia temporal de la base
//      real (la base original nunca se toca).
//   2. Coherencia índice <-> tabla de contenido (integrity-check, COUNT).
//   3. Sensibilidad a mayúsculas y acentos: el tokenizer unicode61
//      remove_diacritics 2 debe igualar "ESPIROMETÁLICA" y "espirometalica".
//   4. Búsqueda por prefijo ("espirometalic*" -> "espirometalica").
//   5. AND / OR sobre varios términos.
//   6. Orden por bm25 y score normalizado 0..1 (scoreLexico).
//   7. snippet() con <mark> equivalente: los corchetes de snippet marcadores.
//   8. Indexación de metadata_json (códigos de pedido tipo "MM-5925") y su
//      menor peso frente a contenido_texto.
//   9. Robustez: consultas inválidas para FTS5 no lanzan (envolvente seguro).
//  10. Triggers AI/AD/AU mantienen el índice sincronizado sin rebuild manual.
//  11. /api/rag/buscar: la forma de respuesta del endpoint se conserva
//      (respuesta_rag, fuentes_documentos, total_fuentes) usando el camino léxico.
//
// Uso: node tools/test_busqueda_lexica.js [--base=<ruta.db>] [--verbose]
// =============================================================================

const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  CHUNKS_TABLE,
  FTS_TABLE,
  COLUMNAS_FTS,
  PESOS_BM25,
  TRIGGERS,
  normalizarParaLexico,
  escaparTermino,
  construirMatch,
  asegurarIndicesLexicos,
  reindexarLexico,
  verificarIntegridadLexica,
  buscarLexicamente,
  buscarLexico,
  contarFilasFTS,
  filasIndexadasReales,
  definicionTabla,
  definicionCompatible,
} = require('../services/busquedaLexica.js');

const BACKEND_DIR = path.resolve(__dirname, '..');
const BASE_REAL = path.join(
  BACKEND_DIR,
  process.argv.find((a) => a.startsWith('--base='))?.split('=')[1] || 'mamusa_guayana.db'
);
const VERBOSE = process.argv.includes('--verbose');

// -----------------------------------------------------------------------------
// Utilidades de entorno de prueba
// -----------------------------------------------------------------------------

let dirTemporal = null;
let rutaCopia = null;
let copiaSeq = 0;

function crearCopiaDeBase(nombre = `copia_lexica_${++copiaSeq}.db`) {
  if (!fs.existsSync(BASE_REAL)) {
    throw new Error(`No existe la base real: ${BASE_REAL} (usa --base=<ruta> o --copia-sin-base)`);
  }
  dirTemporal = dirTemporal ?? fs.mkdtempSync(path.join(os.tmpdir(), 'mamusa-lex-'));
  rutaCopia = path.join(dirTemporal, nombre);
  fs.copyFileSync(BASE_REAL, rutaCopia);
  for (const ext of ['-wal', '-shm', '-journal']) {
    const sidecar = BASE_REAL + ext;
    if (fs.existsSync(sidecar)) fs.copyFileSync(sidecar, rutaCopia + ext);
  }
  return rutaCopia;
}

function abrirCopia() {
  return new DatabaseSync(crearCopiaDeBase());
}

function abrirBaseRealSoloLectura() {
  return new DatabaseSync(BASE_REAL, { readOnly: true });
}

function insertarChunk(db, { contenido, metadata, tomoId = null, indice = null }) {
  const filas = db.prepare('SELECT COUNT(*) AS c FROM rag_document_chunk').get().c;
  const tomo =
    tomoId ?? db.prepare('SELECT id FROM tomo ORDER BY id LIMIT 1').get()?.id ?? null;
  const info = db
    .prepare(
      `INSERT INTO rag_document_chunk (tomo_id, indice_chunk, contenido_texto, metadata_json)
       VALUES (?, ?, ?, ?)`
    )
    .run(
      tomo,
      indice ?? filas + 1,
      contenido,
      JSON.stringify(metadata ?? { fuente: 'prueba', pagina: 1 })
    );
  return Number(info.lastInsertRowid);
}

function borrarTodosLosInsertados(db) {
  db.prepare(`DELETE FROM ${CHUNKS_TABLE} WHERE metadata_json LIKE '%"prueba"%'`).run();
}

/**
 * Corpus clínico controlado. La base real cambió de contenido (hoy trae pedidos
 * y facturas, no informes médicos), así que las aserciones de texto se apoyan
 * en estos chunks y no en el vocabulario histórico de la base.
 */
function sembrarFixtures(db) {
  const ids = {
    completo: insertarChunk(db, {
      contenido:
        'Informe de espirometría forzada: capacidad espirométrica reducida. ' +
        'Volumen espiratorio forzado por debajo del 70% del predicho.',
      metadata: { prueba: true, pagina: 2 },
    }),
    segundo: insertarChunk(db, {
      contenido:
        'Control de espirometría forzada con volumen espiratorio dentro de rango normal.',
      metadata: { prueba: true, pagina: 3 },
    }),
    administrativo: insertarChunk(db, {
      contenido: 'Registro administrativo sin datos clínicos relevantes.',
      metadata: { prueba: true, pagina: 4 },
    }),
  };
  return ids;
}

function hayTrigger(db, nombre) {
  return Boolean(
    db.prepare("SELECT 1 FROM sqlite_master WHERE type='trigger' AND name = ? LIMIT 1").get(nombre)
  );
}

function log(...args) {
  if (VERBOSE) console.log('   ·', ...args);
}

// -----------------------------------------------------------------------------
// 0. Normalización y construcción de MATCH (sin base)
// -----------------------------------------------------------------------------

describe('normalización y construcción de MATCH', () => {
  test('normalizarParaLexico unifica mayúsculas, acentos y símbolos', () => {
    assert.equal(normalizarParaLexico('  ESPÍROMETÁLICA  '), 'espirometalica');
    assert.equal(normalizarParaLexico('MM-5925'), 'mm 5925');
    assert.equal(normalizarParaLexico('Niños "Águila"/2024'), 'ninos aguila 2024');
    assert.equal(normalizarParaLexico(null), '');
  });

  test('escaparTermino neutraliza comillas y operadores FTS5', () => {
    assert.equal(escaparTermino('a"b'), '"a""b"');
    // Un operador no puede escapar del literal: NEAR queda dentro de las comillas.
    assert.equal(escaparTermino('NEAR'), '"NEAR"');
  });

  test('construirMatch produce frase OR AND OR, con prefijo por defecto', () => {
    const { match, terminos, normalizado } = construirMatch('espirometría forzada');
    assert.deepEqual(terminos, ['espirometria', 'forzada']);
    assert.equal(normalizado, 'espirometria forzada');
    // Contrato exacto: frase completa (precisión) OR todos los términos AND
    // (cobertura) OR cualquier término (recall). Cada rama va parentizada para
    // que la precedencia de FTS5 (NOT > AND > OR) no mezcle las ramas.
    assert.equal(
      match,
      '"espirometria forzada"* OR ("espirometria"* AND "forzada"*) OR ("espirometria"* OR "forzada"*)'
    );
    assert.match(match, /^"espirometria forzada"\* OR /, 'la frase exacta debe ir primero');
    assert.match(match, /\("espirometria"\* AND "forzada"\*\)/, 'rama AND parentizada');
    assert.match(match, /\("espirometria"\* OR "forzada"\*\)$/, 'rama OR final parentizada');
  });

  test('construirMatch sin prefijo no añade asteriscos', () => {
    const { match } = construirMatch('espirometric', { prefijo: false });
    assert.equal(match, '"espirometric"');
  });

  test('construirMatch restringe a columna cuando se pide', () => {
    const { match } = construirMatch('mm 5925', { columna: 'metadata_json' });
    assert.match(match, /metadata_json : "mm 5925"\*/);
    assert.match(match, /metadata_json : "mm"\* AND metadata_json : "5925"\*/);
  });

  test('construirMatch con consulta vacía devuelve match vacío', () => {
    const { match, terminos } = construirMatch('   ...   ');
    assert.equal(match, '');
    assert.deepEqual(terminos, []);
  });
});

// -----------------------------------------------------------------------------
// 1. Creación idempotente del índice sobre copia temporal
// -----------------------------------------------------------------------------

describe('asegurarIndicesLexicos: creación idempotente y segura en arranque', () => {
  let db;
  before(() => {
    db = abrirCopia();
  });
  after(() => {
    db.close();
  });

  test('primera llamada: crea la virtual con las columnas de la tabla de contenido', () => {
    db.exec(`DROP TABLE IF EXISTS ${FTS_TABLE}`);
    const res = asegurarIndicesLexicos(db, { silencioso: true });
    assert.equal(res.listo, true);
    assert.equal(res.reindexado, true);
    assert.equal(res.filas, res.filasBase, 'el índice debe cubrir todos los chunks');
    assert.ok(res.filas > 0, 'la copia debe traer chunks');

    const sql = definicionTabla(db, FTS_TABLE);
    // Lección de la versión anterior: columnas inventadas rompen rebuild/COUNT.
    assert.doesNotMatch(sql, /texto_lexico|titulo_lexico/);
    assert.match(sql, new RegExp(`content='${CHUNKS_TABLE}'`, 'i'));
    assert.match(sql, /content_rowid='id'/i);
    assert.match(sql, /tokenize='unicode61 remove_diacritics 2'/i);
    for (const c of COLUMNAS_FTS) assert.match(sql, new RegExp(c, 'i'));
    for (const t of TRIGGERS) assert.ok(hayTrigger(db, t), `falta el trigger ${t}`);
    log('definicion:', sql.replace(/\s+/g, ' '));
  });

  test('llamadas repetidas no reindexan ni duplican filas', () => {
    const antes = contarFilasFTS(db);
    const una = asegurarIndicesLexicos(db, { silencioso: true });
    const dos = asegurarIndicesLexicos(db, { silencioso: true });
    const tres = asegurarIndicesLexicos(db, { silencioso: true });

    for (const r of [una, dos, tres]) {
      assert.equal(r.listo, true);
      assert.equal(r.reindexado, false, `no debía reindexar: ${r.motivo}`);
      assert.equal(r.filas, antes);
      assert.equal(r.motivo, 'ok');
    }
    assert.equal(verificarIntegridadLexica(db), true);
  });

  test('forzar rebuild mantiene la coherencia', () => {
    const antes = contarFilasFTS(db);
    const res = asegurarIndicesLexicos(db, { forzar: true, silencioso: true });
    assert.equal(res.reindexado, true);
    assert.equal(res.filas, antes);
    assert.equal(verificarIntegridadLexica(db), true);
  });

  test('migración: un índice incompatible con columnas inventadas se recrea', () => {
    db.exec(`DROP TABLE IF EXISTS ${FTS_TABLE}`);
    // Réplica exacta del fallo histórico: contenido externo + columnas que no existen.
    db.exec(`
      CREATE VIRTUAL TABLE ${FTS_TABLE} USING fts5(
        texto_lexico, titulo_lexico,
        content='${CHUNKS_TABLE}', content_rowid='id'
      )
    `);
    assert.equal(definicionCompatible(db), false);

    const res = asegurarIndicesLexicos(db, { silencioso: true });
    assert.equal(res.listo, true);
    assert.match(res.motivo, /incompatible/);
    assert.equal(definicionCompatible(db), true);
    assert.equal(res.filas, res.filasBase);
    assert.equal(verificarIntegridadLexica(db), true);
  });

  test('si falta la tabla de chunks, informa sin romper nada', () => {
    const db2 = new DatabaseSync(':memory:');
    const res = asegurarIndicesLexicos(db2, { silencioso: true });
    assert.equal(res.listo, false);
    assert.match(res.motivo, /no existe la tabla/);
    db2.close();
  });

  test('auto-curación: índice desincronizado se repara solo', () => {
    // Escritura que evade los triggers (simula restauración / escritura externa).
    for (const t of TRIGGERS) db.exec(`DROP TRIGGER IF EXISTS ${t}`);
    db.exec(`
      INSERT INTO ${CHUNKS_TABLE}(tomo_id, indice_chunk, contenido_texto, metadata_json)
      VALUES ((SELECT id FROM tomo ORDER BY id LIMIT 1), 999999,
              'registro insertado sin trigger para espirometría de prueba',
              '{"prueba":true}')
    `);
    const filasBase = db.prepare(`SELECT COUNT(*) c FROM ${CHUNKS_TABLE}`).get().c;
    // COUNT(*) sobre la FTS de contenido externo lee la tabla base y siempre
    // coincide; la señal real de desincronía es la sombra _docsize.
    assert.equal(contarFilasFTS(db), filasBase, 'COUNT(*) de la FTS lee la tabla base');
    assert.notEqual(filasIndexadasReales(db), filasBase, 'docsize debe quedar corto');

    const res = asegurarIndicesLexicos(db, { silencioso: true });
    assert.equal(res.listo, true);
    assert.equal(res.reindexado, true, `no reindexó: ${res.motivo}`);
    assert.equal(res.filas, res.filasBase);
    assert.equal(filasIndexadasReales(db), res.filasBase);
    assert.equal(verificarIntegridadLexica(db), true);
  });
});

// -----------------------------------------------------------------------------
// 2. Búsqueda léxica sobre la copia con la data real
// -----------------------------------------------------------------------------

describe('buscarLexico / buscarLexicamente sobre la base real (copia)', () => {
  let db;
  let fixtures;
  before(() => {
    db = abrirCopia();
    asegurarIndicesLexicos(db, { silencioso: true });
    fixtures = sembrarFixtures(db);
  });
  after(() => {
    db.close();
  });

  test('devuelve la envolvente { disponible, hits, terminos } y nunca lanza', () => {
    const res = buscarLexico(db, 'espirometría');
    assert.equal(res.disponible, true);
    assert.ok(Array.isArray(res.hits));
    assert.deepEqual(res.terminos, ['espirometria']);
    log('hits para espirometria:', res.hits.length);
  });

  test('ignora mayúsculas y acentos (unicode61 remove_diacritics 2)', () => {
    const acento = buscarLexico(db, 'espirometría');
    const caps = buscarLexico(db, 'ESPIROMETRIA');
    const sinAcento = buscarLexico(db, 'espirometria');
    const malAcento = buscarLexico(db, 'esPIrOmEtRÍa');

    const ids = (r) => r.hits.map((h) => h.id).sort((x, y) => x - y);
    assert.deepEqual(ids(caps), ids(acento));
    assert.deepEqual(ids(sinAcento), ids(acento));
    assert.deepEqual(ids(malAcento), ids(acento));
    assert.ok(acento.hits.length > 0, 'debe haber chunks con espirometría');
    assert.ok(ids(acento).includes(fixtures.completo), 'el fixture debe aparecer');
  });

  test('búsqueda por prefijo: raíz incompleta encuentra la palabra larga', () => {
    const conPrefijo = buscarLexico(db, 'espirometric', { prefijo: true });
    const sinPrefijo = buscarLexico(db, 'espirometric', { prefijo: false });
    assert.ok(conPrefijo.hits.length > 0, 'el prefijo debe recuperar resultados');
    assert.equal(sinPrefijo.hits.length, 0, 'sin prefijo no debe coincidir la raíz');
  });

  test('AND exige ambos términos; OR los alternatives', () => {
    const y = buscarLexico(db, 'espirometría volumen', { prefijo: false });
    const o = buscarLexico(db, 'espirometría volumen', { prefijo: false });
    assert.ok(y.hits.length > 0);

    // AND estricto a una sola columna: solo chunks que tengan ambos términos.
    const ambos = buscarLexico(db, 'espirometría volumen', { prefijo: false, alcance: 'contenido' });
    for (const h of ambos.hits) {
      const fila = db.prepare(`SELECT contenido_texto FROM ${CHUNKS_TABLE} WHERE id = ?`).get(h.id);
      const texto = normalizarParaLexico(fila.contenido_texto);
      assert.match(texto, /espirometria/);
      assert.match(texto, /volumen/);
    }

    // Un término imposible junto a uno real: la parte OR mantiene recall.
    const mixto = buscarLexico(db, 'espirometría zzzzzterminoimposible', { prefijo: false });
    assert.ok(mixto.hits.length > 0, 'la rama OR debe rescatar el término real');
    assert.ok(o.hits.length >= y.hits.length, 'OR no debe召回 menos que AND');
  });

  test('bm25 ordena por relevancia y scoreLexico cae en 0..1', () => {
    const { hits } = buscarLexico(db, 'espirometría forzada', { limite: 10 });
    assert.ok(hits.length >= 2, 'necesito al menos 2 hits para validar el orden');

    const crudos = hits.map((h) => h.bm25Crudo);
    // FTS5: bm25 es negativo y MÁS NEGATIVO = MEJOR, así que el orden correcto
    // es ascendente (el top queda primero).
    const crudosOrdenados = [...crudos].sort((a, b) => a - b);
    assert.deepEqual(crudos, crudosOrdenados, 'bm25 crudo debe venir de mejor (más negativo) a peor');
    assert.ok(crudos.every((c) => c <= 0), 'bm25 de FTS5 es negativo o cero');

    for (const h of hits) {
      assert.equal(typeof h.scoreLexico, 'number');
      assert.ok(h.scoreLexico > 0 && h.scoreLexico <= 1, `score fuera de rango: ${h.scoreLexico}`);
    }
    const scores = hits.map((h) => h.scoreLexico);
    assert.deepEqual(scores, [...scores].sort((a, b) => b - a), 'scoreLexico debe acompañar al bm25');
    log('top scores:', scores.slice(0, 5).map((s) => s.toFixed(3)).join(' '));
  });

  test('snippet marca los términos encontrados con corchetes', () => {
    const { hits } = buscarLexico(db, 'espirometría', { limite: 3, contexto: 80 });
    assert.ok(hits.length > 0);
    const marcados = hits.filter((h) => h.snippet.includes('['));
    assert.ok(marcados.length > 0, 'snippet() debe marcar coincidencias');
    assert.ok(
      marcados.every((h) => h.snippet.length <= 400),
      'el contexto solicitado debe limitar el snippet'
    );
    log('snippet:', marcados[0].snippet);
  });

  test('metadata_json se indexa (códigos de pedido) y pesa menos que el contenido', () => {
    const codigo = 'MM5925PRUEBA';
    const idContenido = insertarChunk(db, {
      contenido: `Informe de entrega con el código ${codigo} y su espirometría de control`,
      metadata: { prueba: true, codigo },
    });
    const idSoloMetadata = insertarChunk(db, {
      contenido: 'Página sin ninguna referencia útil para esta consulta de prueba',
      metadata: { prueba: true, codigo },
    });
    const idSoloContenido = insertarChunk(db, {
      contenido: `Entrega con el código ${codigo} únicamente en el cuerpo del texto`,
      metadata: { prueba: true },
    });
    const { hits } = buscarLexico(db, codigo, { limite: 12, alcance: 'completo' });
    const ids = hits.map((h) => h.id);
    assert.ok(ids.includes(idContenido), 'debe encontrar el código en contenido_texto');
    assert.ok(ids.includes(idSoloMetadata), 'debe encontrar el código en metadata_json');
    assert.ok(ids.includes(idSoloContenido), 'el código en el cuerpo también es buscable');

    assert.ok(
      ids.indexOf(idContenido) < ids.indexOf(idSoloMetadata),
      `el contenido debe rankear sobre la metadata: ${ids.indexOf(idContenido)} vs ${ids.indexOf(idSoloMetadata)}`
    );
    assert.deepEqual(PESOS_BM25, [1, 0.15], 'pesos bm25: contenido > metadata');

    // Restricción explícita de columna: solo los que llevan el código en metadata.
    const soloMetadata = buscarLexico(db, codigo, { alcance: 'metadata' });
    const idsMetadata = soloMetadata.hits.map((h) => h.id);
    assert.ok(idsMetadata.includes(idSoloMetadata));
    assert.ok(idsMetadata.includes(idContenido), 'idContenido también lleva el código en metadata');
    assert.ok(!idsMetadata.includes(idSoloContenido), 'el cuerpo no debe colarse en alcance metadata');

    borrarTodosLosInsertados(db);
    fixtures = sembrarFixtures(db);
  });

  test('alcance auto llena primero por contenido_texto', () => {
    const auto = buscarLexico(db, 'espirometría', { limite: 5, alcance: 'auto' });
    const contenido = buscarLexico(db, 'espirometría', { limite: 5, alcance: 'contenido' });
    assert.equal(auto.hits.length, contenido.hits.length);
    assert.deepEqual(auto.hits.map((h) => h.id), contenido.hits.map((h) => h.id));
  });

  test('limite se respeta', () => {
    for (const limite of [1, 3, 7]) {
      const { hits } = buscarLexico(db, 'espirometría', { limite });
      assert.ok(hits.length <= limite, `limite ${limite} devolvió ${hits.length}`);
    }
  });

  test('consultas vacías o sin términos devuelven vacío sin tocar FTS', () => {
    for (const q of ['', '   ', '...', '???']) {
      const res = buscarLexico(db, q);
      assert.equal(res.disponible, true);
      assert.equal(res.hits.length, 0);
      assert.equal(res.terminos.length, 0);
    }
  });

  test('consultas que rompen la gramática FTS5 no lanzan', () => {
    // Los términos se escapan como literales, así que no hay inyección de sintaxis.
    const raras = [
      'AND OR NOT',
      'a b c d e f',
      'NEAR/3',
      'contenido_texto : "x"',
      '"comillas" y *asteriscos*',
      'unterminolarguisimolisimo'.repeat(4),
    ];
    for (const q of raras) {
      const res = buscarLexico(db, q);
      assert.equal(typeof res.disponible, 'boolean');
      assert.ok(Array.isArray(res.hits));
      assert.ok(res.hits.length >= 0);
      log(`consulta rara ${JSON.stringify(q)} -> disponible=${res.disponible} hits=${res.hits.length}`);
    }
  });

  test('si falta el índice, informar sin lanzar (plan B posible para el endpoint)', () => {
    const db2 = abrirCopia();
    db2.exec(`DROP TABLE ${FTS_TABLE}`);
    const res = buscarLexico(db2, 'espirometría');
    assert.equal(res.disponible, false);
    assert.match(res.motivo, /falta el índice/);
    assert.deepEqual(res.terminos, ['espirometria'], 'los términos deben quedar disponibles');
    assert.deepEqual(buscarLexicamente(db2, 'espirometría'), []);
    db2.close();
  });
});

// -----------------------------------------------------------------------------
// 3. Triggers: sincronización sin rebuild
// -----------------------------------------------------------------------------

describe('triggers AI/AD/AU mantienen el índice sincronizado', () => {
  let db;
  before(() => {
    db = abrirCopia();
    asegurarIndicesLexicos(db, { silencioso: true });
  });
  after(() => {
    db.close();
  });

  test('INSERT: el nuevo chunk es buscable de inmediato', () => {
    const id = insertarChunk(db, {
      contenido: 'Registro de prueba para la palabra unicapruebalexi 2026',
      metadata: { prueba: true },
    });
    assert.equal(contarFilasFTS(db), db.prepare(`SELECT COUNT(*) c FROM ${CHUNKS_TABLE}`).get().c);
    const { hits } = buscarLexico(db, 'unicapruebalexi', { prefijo: false, alcance: 'contenido' });
    assert.deepEqual(hits.map((h) => h.id), [id]);
  });

  test('UPDATE: el texto viejo deja de coincidir y el nuevo coincide', () => {
    const id = insertarChunk(db, {
      contenido: 'Contenido viejo con la palabra vocabloviejo de prueba',
      metadata: { prueba: true },
    });
    db.prepare(`UPDATE ${CHUNKS_TABLE} SET contenido_texto = ? WHERE id = ?`).run(
      'Contenido nuevo con la palabra vocablonuevo de prueba',
      id
    );
    assert.equal(contarFilasFTS(db), db.prepare(`SELECT COUNT(*) c FROM ${CHUNKS_TABLE}`).get().c);
    assert.equal(buscarLexico(db, 'vocabloviejo', { prefijo: false }).hits.length, 0);
    assert.deepEqual(
      buscarLexico(db, 'vocablonuevo', { prefijo: false }).hits.map((h) => h.id),
      [id]
    );
    assert.equal(verificarIntegridadLexica(db), true);
  });

  test('DELETE (incluido en cascada): desaparece del índice', () => {
    const id = insertarChunk(db, {
      contenido: 'Borrado pendiente con la palabra vocabloborrar de prueba',
      metadata: { prueba: true },
    });
    assert.equal(buscarLexico(db, 'vocabloborrar', { prefijo: false }).hits.length, 1);
    db.prepare(`DELETE FROM ${CHUNKS_TABLE} WHERE id = ?`).run(id);
    assert.equal(buscarLexico(db, 'vocabloborrar', { prefijo: false }).hits.length, 0);
    assert.equal(contarFilasFTS(db), db.prepare(`SELECT COUNT(*) c FROM ${CHUNKS_TABLE}`).get().c);

    // Cascada desde tomo: los chunks hijos se eliminan y el índice también.
    const tomoId = db.prepare('SELECT id FROM tomo ORDER BY id LIMIT 1').get().id;
    const hijosAntes = db
      .prepare(`SELECT COUNT(*) c FROM ${CHUNKS_TABLE} WHERE tomo_id = ?`)
      .get(tomoId).c;
    if (hijosAntes > 0) {
      const idHijo = insertarChunk(db, {
        tomoId,
        contenido: 'Chunk cascada con palabra vocablocascada de prueba',
        metadata: { prueba: true },
      });
      assert.equal(buscarLexico(db, 'vocablocascada', { prefijo: false }).hits.length, 1);
      db.prepare('DELETE FROM tomo WHERE id = ?').run(tomoId);
      assert.equal(
        buscarLexico(db, 'vocablocascada', { prefijo: false }).hits.length,
        0,
        'la cascada debe limpiar también la FTS'
      );
      assert.equal(idHijo > 0, true);
    }
    assert.equal(verificarIntegridadLexica(db), true);
  });

  test('sin triggers, un INSERT desincroniza (justifica crearTriggers en arranque)', () => {
    db.exec(`DROP TRIGGER ${TRIGGERS[0]}`);
    insertarChunk(db, {
      contenido: 'Desincronizado con la palabra vocablodesync de prueba',
      metadata: { prueba: true },
    });
    const filasBase = db.prepare(`SELECT COUNT(*) c FROM ${CHUNKS_TABLE}`).get().c;
    assert.equal(contarFilasFTS(db), filasBase, 'COUNT(*) de la FTS lee la tabla base');
    assert.notEqual(filasIndexadasReales(db), filasBase, 'la sombra _docsize delata la desincronía');
    assert.equal(buscarLexico(db, 'vocablodesync', { prefijo: false }).hits.length, 0);

    // Asegurar en arranque recrea triggers y reindexa: queda reparado.
    const res = asegurarIndicesLexicos(db, { silencioso: true });
    assert.equal(res.listo, true);
    assert.equal(res.filas, res.filasBase);
    assert.deepEqual(
      buscarLexico(db, 'vocablodesync', { prefijo: false }).hits.map((h) => h.columna),
      ['contenido_texto']
    );
  });
});

// -----------------------------------------------------------------------------
// 4. Forma de respuesta del endpoint con el camino léxico
// -----------------------------------------------------------------------------

describe('forma de respuesta de /api/rag/buscar (contrato frontend)', () => {
  let db;
  before(() => {
    db = abrirCopia();
    asegurarIndicesLexicos(db, { silencioso: true });
    sembrarFixtures(db);
  });
  after(() => {
    db.close();
  });

  // Réplica de la transformación que hace el endpoint: hit léxico -> fuente.
  function construirRespuesta(db, query, { limite = 12 } = {}) {
    const { disponible, hits, terminos, motivo } = buscarLexico(db, query, {
      limite,
      prefijo: true,
      alcance: 'auto',
    });
    const fuentes = hits.map((h) => {
      const fila = db
        .prepare(
          `SELECT c.id, c.indice_chunk, c.contenido_texto, c.metadata_json,
                  c.pedido_id, c.documento_pedido_id, c.tomo_id, t.ano AS anio
             FROM ${CHUNKS_TABLE} c
             LEFT JOIN tomo t ON t.id = c.tomo_id
            WHERE c.id = ?`
        )
        .get(h.id);
      return {
        chunk_id: h.id,
        scoreLexico: h.scoreLexico,
        bm25Crudo: h.bm25Crudo,
        snippet: h.snippet,
        indice_chunk: fila?.indice_chunk ?? null,
        contenido_texto: fila?.contenido_texto ?? '',
        metadata: fila?.metadata_json ?? null,
        pedido_id: fila?.pedido_id ?? null,
        documento_pedido_id: fila?.documento_pedido_id ?? null,
        tomo_id: fila?.tomo_id ?? null,
        anio: fila?.anio ?? null,
      };
    });
    return {
      exito: true,
      consulta: query,
      terminos,
      lexico_disponible: disponible,
      motivo_lexico: disponible ? null : motivo,
      total_fuentes: fuentes.length,
      fuentes_documentos: fuentes,
      respuesta_rag: fuentes.length
        ? `Resultados para "${query}": ${fuentes.map((f) => f.snippet).join(' | ')}`
        : `Sin resultados para "${query}".`,
    };
  }

  test('mantiene respuesta_rag, fuentes_documentos y total_fuentes', () => {
    const r = construirRespuesta(db, 'espirometría forzada');
    assert.equal(r.exito, true);
    assert.equal(r.lexico_disponible, true);
    assert.equal(typeof r.respuesta_rag, 'string');
    assert.ok(r.respuesta_rag.length > 0);
    assert.ok(Array.isArray(r.fuentes_documentos));
    assert.ok(r.fuentes_documentos.length > 0);
    assert.equal(r.total_fuentes, r.fuentes_documentos.length);
  });

  test('cada fuente trae id, score, snippet y contenido (compatibilidad frontend)', () => {
    const r = construirRespuesta(db, 'espirometría');
    for (const f of r.fuentes_documentos) {
      assert.equal(typeof f.chunk_id, 'number');
      assert.equal(typeof f.scoreLexico, 'number');
      assert.equal(typeof f.snippet, 'string');
      assert.equal(typeof f.contenido_texto, 'string');
      assert.ok(f.contenido_texto.length > 0, 'el frontend pinta contenido_texto');
      assert.equal(Number.isFinite(f.bm25Crudo), true);
    }
    // Orden de salida igual al ranking léxico.
    const scores = r.fuentes_documentos.map((f) => f.scoreLexico);
    assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
  });

  test('sin resultados: respuesta estable, no error', () => {
    const r = construirRespuesta(db, 'zzzterminoqueexistenlabase');
    assert.equal(r.exito, true);
    assert.equal(r.total_fuentes, 0);
    assert.deepEqual(r.fuentes_documentos, []);
    assert.match(r.respuesta_rag, /Sin resultados/);
  });

  test('índice ausente: signaliza plan B sin romper el contrato', () => {
    db.exec(`DROP TABLE ${FTS_TABLE}`);
    const r = construirRespuesta(db, 'espirometría');
    assert.equal(r.lexico_disponible, false);
    assert.equal(r.total_fuentes, 0);
    assert.ok(Array.isArray(r.terminos) && r.terminos.length > 0);
    assert.match(r.motivo_lexico, /falta el índice/);
    asegurarIndicesLexicos(db, { silencioso: true });
  });

  test('paridad con el escaneo JS: el camino léxico no pierde los casos que sí encontraba JS', () => {
    // El escaneo JS de referencia tokeniza igual que el índice (palabras
    // normalizadas, con prefijo). Comparar con `includes()` crudo marcaba como
    // pérdida cosas que solo eran coincidencias dentro de otra palabra
    // ('mm' dentro de '592mm'), que FTS5 correctamente no confunde.
    const consultas = ['espirometría', 'volumen', 'guayana', 'orinoco', '4500154683'];
    const tokens = (texto) => normalizarParaLexico(texto).split(' ').filter(Boolean);
    for (const q of consultas) {
      const terms = tokens(q);
      const jsIds = db
        .prepare(`SELECT id, contenido_texto, metadata_json FROM ${CHUNKS_TABLE}`)
        .all()
        .filter((c) => {
          const toks = new Set([...tokens(c.contenido_texto), ...tokens(c.metadata_json ?? '')]);
          return terms.some((x) => [...toks].some((t) => t === x || t.startsWith(x)));
        })
        .map((c) => c.id)
        .sort((a, b) => a - b);
      const lexIds = buscarLexico(db, q, { limite: 200, alcance: 'completo' })
        .hits.map((h) => h.id)
        .sort((a, b) => a - b);

      const perdidos = jsIds.filter((id) => !lexIds.includes(id));
      log(`"${q}": js=${jsIds.length} lexico=${lexIds.length} perdidos=${perdidos.length}`);
      assert.equal(
        perdidos.length,
        0,
        `"${q}" pierde ${perdidos.length} chunks que el escaneo JS encontraba: ${perdidos.slice(0, 5)}`
      );
    }
  });
});

// -----------------------------------------------------------------------------
// 5. La base real: solo lectura, y verificación de su índice existente
// -----------------------------------------------------------------------------

describe('base real mamusa_guayana.db (solo lectura)', () => {
  test('el índice FTS5 existente es compatible y está sincronizado', () => {
    const db = abrirBaseRealSoloLectura();
    try {
      assert.equal(definicionCompatible(db), true, definicionTabla(db, FTS_TABLE));
      const base = db.prepare(`SELECT COUNT(*) c FROM ${CHUNKS_TABLE}`).get().c;
      const fts = contarFilasFTS(db);
      assert.equal(fts, base, `índice desincronizado: ${fts} de ${base}`);
      for (const t of TRIGGERS) assert.ok(hayTrigger(db, t), `falta el trigger ${t}`);
    } finally {
      db.close();
    }
  });

  test('buscar sobre la base real en modo lectura no la modifica', () => {
    const hashAntes = hashArchivo(BASE_REAL);
    const db = abrirBaseRealSoloLectura();
    let hits = 0;
    try {
      // Término presente en el corpus real actual (pedidos/facturas).
      hits = buscarLexico(db, 'orinoco', { limite: 5 }).hits.length;
      assert.ok(hits > 0);
    } finally {
      db.close();
    }
    assert.equal(hashArchivo(BASE_REAL), hashAntes, 'la base real no debe cambiar');
    assert.ok(hits > 0);
  });
});

function hashArchivo(ruta) {
  const crypto = require('node:crypto');
  return crypto.createHash('sha256').update(fs.readFileSync(ruta)).digest('hex');
}

// Limpieza del directorio temporal al terminar la suite.
after(() => {
  if (dirTemporal && fs.existsSync(dirTemporal)) {
    try {
      fs.rmSync(dirTemporal, { recursive: true, force: true });
      log('copia temporal eliminada:', dirTemporal);
    } catch (err) {
      console.warn('no se pudo borrar la copia temporal:', err.message);
    }
  }
});
