'use strict';
// =============================================================================
// busquedaLexica.js — búsqueda léxica con SQLite FTS5 (node:sqlite)
//
// Problema que resuelve: el scorer léxico anterior recorría los chunks en JS
// con `text.includes(término)`, lo que (a) no tokeniza, (b) no pondera por
// rareza del término, (c) no distingue "32 pulgadas" de "32", y (d) no escala.
//
// LECCIÓN DE LA VERSIÓN ANTERIOR (causa del fallo "filas = -1"):
//   La tabla FTS5 se declaró con columnas PROPIAS (`texto_lexico`,
//   `titulo_lexico`) pero en modo contenido externo
//   (`content='rag_document_chunk'`). FTS5 exige que, en modo contenido
//   externo, los nombres de columnas de la virtual existan en la tabla real
//   para poder leerla (`rebuild`, `COUNT(*)`, `integrity-check`). Como
//   `texto_lexico` no existe en `rag_document_chunk`, todo fallaba en silencio
//   y el conteo devolvía -1.
//
//   Además se usaba una función SQL registrada desde JS (`mamusa_lex`) dentro
//   de los triggers: esas funciones son por conexión y no están disponibles
//   para todo proceso que escriba la base, así que el índice se desincronizaba.
//
// DISEÑO ACTUAL (validado en tools/probe_fts8.js contra la base real):
//   * FTS5 en modo contenido externo, con las MISMAS columnas que la tabla:
//       contenido_texto, metadata_json
//   * tokenize='unicode61 remove_diacritics 2' => unifica MAYÚSCULAS/minúsculas
//     y acentos SIN necesidad de normalizar con SQL/JS. Los separadores
//     ( - . / " , ) rompen términos: "MM-5925" se indexa como "mm" + "5925",
//     por eso los códigos de pedido son buscables (también como frase
//     "mm 5925").
//   * Triggers en SQL puro (sin funciones JS): insert / delete / update. El
//     delete en cascada desde rag_tomo o documento también dispara el trigger
//     AFTER DELETE de rag_document_chunk, así que el índice se auto-limpia.
//   * `rebuild` e `integrity-check` disponibles => auto-curación en arranque.
//   * bm25(...) pondera contenido_texto (1.0) sobre metadata_json (0.15) para
//     que las CLAVES del JSON ("cliente", "pagina", "ano") no dominen el
//     ranking.
//
// API pública:
//   asegurarIndicesLexicos(db, opts)      -> { listo, filas, filasBase, filasIndexadas, reindexado }
//   reindexarLexico(db)                   -> fuerza 'rebuild'
//   verificarIntegridadLexica(db)         -> booleano
//   filasIndexadasReales(db)              -> filas en la sombra <fts>_docsize
//   buscarLexico(db, consulta, opts)      -> { disponible, hits, terminos } (nunca lanza)
//   buscarLexicamente(db, consulta, opts) -> [{ id, scoreLexico, bm25Crudo, snippet }]
//   construirMatch(consulta, opts)        -> cadena MATCH de FTS5
//
// POR QUÉ LA AUTO-CURACIÓN NO CONFIABA EN `COUNT(*)` NI EN `integrity-check`
// (sondeado en tools/_sonda_desincronia.cjs, base temporal):
//   Al borrar los triggers e insertar filas directamente en rag_document_chunk,
//   el índice deja de poder encontrarlas, PERO:
//     * `COUNT(*) FROM <fts>` sigue dando el mismo número que la tabla base
//       (porque lee la tabla de contenido, no el índice),
//     * `integrity-check` pasa en limpio
//   es decir: las dos señales clásicas dicen «todo bien» con el índice roto.
//   La sombra `<fts>_docsize` sí conserva el recuento real del índice, así que
//   `filasIndexadasReales !== filasBase` es la señal fiable de rebuild.
// =============================================================================

const CHUNKS_TABLE = 'rag_document_chunk';
const FTS_TABLE = 'rag_document_chunk_fts';

/** Columnas indexadas: DEBEN llamarse igual que en la tabla de contenido. */
const COLUMNAS_FTS = ['contenido_texto', 'metadata_json'];
/** Pesos bm25 por columna, en el mismo orden que COLUMNAS_FTS. */
const PESOS_BM25 = [1.0, 0.15];
/** Triggers de sincronización (AI / AD / AU). */
const TRIGGERS = ['rag_chunk_lex_ai', 'rag_chunk_lex_ad', 'rag_chunk_lex_au'];

/**
 * Normaliza texto de CONSULTA para que coincida con lo que produce el
 * tokenizer unicode61(remove_diacritics 2): minúsculas, sin acentos y con los
 * símbolos como separadores de término.
 */
function normalizarParaLexico(valor) {
  return String(valor ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // quita acentos
    .replace(/[^a-z0-9]+/g, ' ') // guiones y símbolos separan términos
    .replace(/\s+/g, ' ')
    .trim();
}

/** Término escapado como literal de FTS5. */
function escaparTermino(termino) {
  return `"${String(termino).replace(/"/g, '""')}"`;
}

/** `contenido_texto:"term"*` si hay columna, `"term"*` si no. */
function terminoFTS(termino, columna, prefijo) {
  const literal = escaparTermino(termino) + (prefijo ? '*' : '');
  return columna ? `${columna} : ${literal}` : literal;
}

/**
 * Construye la cadena MATCH a partir de texto libre.
 * prefijo=true habilita coincidencia inicial (espirometalic -> espirometalica).
 * columna='contenido_texto'|'metadata_json' restringe a esa columna.
 *
 * Estrategia de recall/precisión: frase completa (precisión) OR todos los
 * términos AND (cobertura) OR cualquier término (último recurso). bm25 ordena
 * y la frase exacta queda arriba.
 */
function construirMatch(consulta, { prefijo = true, columna = null } = {}) {
  const normalizado = normalizarParaLexico(consulta);
  const terminos = normalizado.split(' ').filter(Boolean);
  if (!terminos.length) return { match: '', terminos, normalizado };

  // Con restricción de columna, TODAS las ramas deben llevarla: si solo la lleva
  // la rama de frase, las ramas AND/OR siguen consultando todas las columnas y
  // `alcance: 'metadata'` devuelve también coincidencias de contenido.
  const pref = columna ? `${columna} : ` : '';
  const frase = `${pref}${escaparTermino(normalizado)}${prefijo ? '*' : ''}`;

  if (terminos.length === 1) return { match: frase, terminos, normalizado };

  const y = terminos.map((t) => `${pref}${escaparTermino(t)}${prefijo ? '*' : ''}`);
  const match = `${frase} OR (${y.join(' AND ')}) OR (${y.join(' OR ')})`;
  return { match, terminos, normalizado };
}

function tablaExiste(db, nombre) {
  return Boolean(
    db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type IN ('table','view') AND name = ? LIMIT 1"
      )
      .get(nombre)
  );
}

/** Devuelve el SQL con que está creada la virtual (para validar su forma). */
function definicionTabla(db, nombre) {
  const fila = db
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name = ?")
    .get(nombre);
  return fila ? String(fila.sql ?? '') : '';
}

/**
 * ¿La virtual existente es compatible con el diseño de contenido externo?
 * Detecta la versión antigua (columnas inventadas `texto_lexico`) para
 * migrarla, y cualquier FTS5 que no apunte a rag_document_chunk.
 */
function definicionCompatible(db) {
  const sql = definicionTabla(db, FTS_TABLE).toLowerCase();
  if (!sql) return false;
  const apuntaAChunks = sql.includes(`content='${CHUNKS_TABLE}'`);
  const columnasOk = COLUMNAS_FTS.every((c) => new RegExp(`(^|\\s)${c}[\\s,)]`, 'i').test(sql));
  const usaInventadas = /texto_lexico|titulo_lexico/.test(sql);
  return apuntaAChunks && columnasOk && !usaInventadas;
}

function crearTablaFTS(db) {
  db.exec(`
    CREATE VIRTUAL TABLE ${FTS_TABLE} USING fts5(
      ${COLUMNAS_FTS.join(', ')},
      content='${CHUNKS_TABLE}',
      content_rowid='id',
      tokenize='unicode61 remove_diacritics 2'
    )
  `);
}

/** Triggers en SQL puro: no dependen de funciones registradas desde JS. */
function crearTriggers(db) {
  const colAI = COLUMNAS_FTS.map((c) => `IFNULL(new.${c}, '')`).join(', ');
  const colAD = COLUMNAS_FTS.map((c) => `IFNULL(old.${c}, '')`).join(', ');
  const colAU_NEW = COLUMNAS_FTS.map((c) => `IFNULL(new.${c}, '')`).join(', ');
  const cols = COLUMNAS_FTS.join(', ');

  db.exec(`
    DROP TRIGGER IF EXISTS ${TRIGGERS[0]};
    DROP TRIGGER IF EXISTS ${TRIGGERS[1]};
    DROP TRIGGER IF EXISTS ${TRIGGERS[2]};

    CREATE TRIGGER ${TRIGGERS[0]} AFTER INSERT ON ${CHUNKS_TABLE} BEGIN
      INSERT INTO ${FTS_TABLE}(rowid, ${cols}) VALUES (new.id, ${colAI});
    END;

    CREATE TRIGGER ${TRIGGERS[1]} AFTER DELETE ON ${CHUNKS_TABLE} BEGIN
      INSERT INTO ${FTS_TABLE}(${FTS_TABLE}, rowid, ${cols})
      VALUES ('delete', old.id, ${colAD});
    END;

    CREATE TRIGGER ${TRIGGERS[2]} AFTER UPDATE OF ${cols} ON ${CHUNKS_TABLE} BEGIN
      INSERT INTO ${FTS_TABLE}(${FTS_TABLE}, rowid, ${cols})
      VALUES ('delete', old.id, ${colAD});
      INSERT INTO ${FTS_TABLE}(rowid, ${cols}) VALUES (new.id, ${colAU_NEW});
    END;
  `);
}

/**
 * OJO: en una FTS5 de contenido externo, `COUNT(*) FROM <fts>` lee la TABLA DE
 * CONTENDO, no el índice. Por eso este conteo es idéntico a `filasBase` aunque
 * el índice esté vacío o desincronizado: no sirve como señal de fallo.
 */
function contarFilasFTS(db) {
  try {
    return db.prepare(`SELECT COUNT(*) AS c FROM ${FTS_TABLE}`).get().c;
  } catch {
    return -1;
  }
}

/**
 * Filas REALMENTE indexadas: una por fila en la tabla sombra `<fts>_docsize`.
 * A diferencia de `contarFilasFTS`, este conteo refleja el contenido del índice
 * y sí se desmarca cuando alguien escribe en `rag_document_chunk` sin pasar por
 * los triggers (importación, restauración, script externo).
 *   -1 => la sombra no es accesible (se desconoce, no se asume fallo).
 */
function filasIndexadasReales(db) {
  try {
    return db.prepare(`SELECT COUNT(*) AS c FROM ${FTS_TABLE}_docsize`).get().c;
  } catch {
    return -1;
  }
}

/** Columnas de la virtual (solo para diagnósticos). */
function columnasFTS(db) {
  try {
    return db.prepare(`SELECT * FROM ${FTS_TABLE} LIMIT 0`).columns().map((c) => c.name);
  } catch {
    return [];
  }
}

/** Comando 'rebuild' de FTS5: vuelve a leer toda la tabla de contenido. */
function reindexarLexico(db) {
  db.prepare(`INSERT INTO ${FTS_TABLE}(${FTS_TABLE}) VALUES('rebuild')`).run();
  return contarFilasFTS(db);
}

/** Comando 'integrity-check': detecta índice desincronizado. */
function verificarIntegridadLexica(db) {
  try {
    db.prepare(`INSERT INTO ${FTS_TABLE}(${FTS_TABLE}) VALUES('integrity-check')`).run();
    return true;
  } catch {
    return false;
  }
}

/**
 * Crea la virtual FTS5, sus triggers y la reindexa si falta, está desincronizada
 * o es de una versión anterior incompatible.
 * Idempotente: seguro para llamar en cada arranque del servidor.
 */
function asegurarIndicesLexicos(db, { forzar = false, silencioso = false } = {}) {
  if (!tablaExiste(db, CHUNKS_TABLE)) {
    return { listo: false, motivo: `no existe la tabla ${CHUNKS_TABLE}` };
  }

  const filasBase = db.prepare(`SELECT COUNT(*) AS c FROM ${CHUNKS_TABLE}`).get().c;
  const yaExiste = tablaExiste(db, FTS_TABLE);
  const compatible = yaExiste && definicionCompatible(db);
  let reindexado = false;
  let motivo = '';

  if (yaExiste && !compatible) {
    // Migración: índice antiguo con columnas inventadas o apuntando a otra tabla.
    db.exec(`DROP TABLE IF EXISTS ${FTS_TABLE}`);
    motivo = 'indice anterior incompatible, recreado';
  }

  if (!tablaExiste(db, FTS_TABLE)) {
    crearTablaFTS(db);
    crearTriggers(db);
    reindexarLexico(db);
    reindexado = true;
    motivo = motivo || 'indice creado';
  } else {
    // Recrea triggers: son SQL puro, así que sobreviven restauraciones de base.
    crearTriggers(db);
  }

  let filas = contarFilasFTS(db);
  // Detección real de desincronización. `contarFilasFTS` engaña (lee la tabla de
  // contenido) y `integrity-check` ha demostrado pasar en limpio con el índice
  // inservible, así que la señal fiable es el contraste con la sombra _docsize.
  const filasIndexadas = filasIndexadasReales(db);
  const desincronizado =
    filas === -1 || filas !== filasBase || (filasIndexadas >= 0 && filasIndexadas !== filasBase);

  if (forzar || desincronizado) {
    reindexarLexico(db);
    filas = contarFilasFTS(db);
    reindexado = true;
    motivo =
      motivo ||
      (forzar
        ? 'rebuild forzado'
        : `indice desincronizado (indexadas ${filasIndexadas} de ${filasBase})`);
  } else if (!verificarIntegridadLexica(db)) {
    reindexarLexico(db);
    filas = contarFilasFTS(db);
    reindexado = true;
    motivo = 'integrity-check fallo, rebuild aplicado';
  }

  if (!silencioso) {
    console.log(
      `[FTS] ${FTS_TABLE}: ${filas}/${filasBase} chunks, indexadas ${filasIndexadasReales(db)} (${motivo || 'ok'})`
    );
  }

  return {
    listo: true,
    filas,
    filasBase,
    filasIndexadas: filasIndexadasReales(db),
    reindexado,
    motivo: motivo || 'ok',
  };
}

/**
 * bm25() de FTS5 devuelve valores NEGATIVOS y MÁS NEGATIVO = MEJOR.
 * (Por eso el SQL ordena `ORDER BY crude ASC`.) Cualquier conversión a 0..1
 * debe preservar ese orden: magnitud mayor => relevancia mayor.
 *
 * Versión anterior: `1 / (1 + |crude|/10)` invertía el ranking, colocando
 * primeras las peores coincidencias.
 *
 * Normalizado contra el mejor hit de la tanda, `|crude| / (|crude| + |mejor|)`
 * deja el top en ~0.5 y decrece hacia 0 para los peores, de modo que el orden
 * de scoreLexico coincide con el de bm25 (ascendente en crudo).
 */
function crudeToScore(crude, mejorCrudo = -1) {
  const propio = Math.abs(Number(crude) || 0);
  const mejor = Math.abs(Number(mejorCrudo) || 0) || 1;
  if (propio === 0) return 1;
  return propio / (propio + mejor);
}

function pesosBM25() {
  return PESOS_BM25.map((w) => Number(w).toFixed(2)).join(', ');
}

/**
 * Ejecuta un MATCH ya construido contra la tabla FTS.
 * `snippet: false` omite snippet() cuando el llamador va a leer la fila completa
 * desde `rag_document_chunk` de todos modos, evitando trabajo redundante.
 */
function ejecutarMatch(db, match, { limite = 12, contexto = 160, snippet = true } = {}) {
  const columnas = ['rowid', `bm25(${FTS_TABLE}, ${pesosBM25()}) AS crude`];
  if (snippet) {
    columnas.push(`snippet(${FTS_TABLE}, 0, '[', ']', ' … ', ${Number(contexto) | 0}) AS snip`);
  }
  const sql = `SELECT ${columnas.join(', ')}
                 FROM ${FTS_TABLE}
                WHERE ${FTS_TABLE} MATCH ?
                ORDER BY crude ASC
                LIMIT ?`;
  return db.prepare(sql).all(match, limite);
}

/**
 * Búsqueda léxica pura. Lanza solo si el índice falta o la consulta es inválida.
 *
 * alcance:
 *   'auto'      -> primero solo contenido_texto (precisión, sin claves JSON);
 *                  si no llena el límite, amplía a la fila completa (recall).
 *   'contenido' -> solo contenido_texto.
 *   'metadata'  -> solo metadata_json.
 *   'completo'  -> fila completa (contenido_texto + metadata_json).
 */
function buscarLexicamente(
  db,
  consulta,
  { limite = 12, prefijo = true, contexto = 160, alcance = 'auto', snippet = true } = {}
) {
  if (!tablaExiste(db, FTS_TABLE)) return [];
  const tope = Math.max(1, Number(limite) || 12);

  const pasos = [];
  if (alcance === 'contenido' || alcance === 'auto') pasos.push('contenido_texto');
  if (alcance === 'metadata') pasos.push('metadata_json');
  if (alcance === 'completo' || alcance === 'auto') pasos.push(null);

  const porId = new Map();
  let terminos = [];

  for (const columna of pasos) {
    const { match, terminos: ts } = construirMatch(consulta, { prefijo, columna });
    if (match) terminos = ts;
    if (!match) continue;

    let filas;
    try {
      filas = ejecutarMatch(db, match, { limite: tope, contexto, snippet });
    } catch (err) {
      if (columna === 'contenido_texto') continue; // reintenta sin columna
      throw err;
    }

    for (const f of filas) {
      const id = Number(f.rowid);
      const previo = porId.get(id);
      // bm25 MÁS NEGATIVO es mejor: conserva la mejor marca.
      if (!previo || f.crude < previo.bm25Crudo) {
        porId.set(id, {
          id,
          scoreLexico: crudeToScore(f.crude),
          bm25Crudo: f.crude,
          snippet: String(f.snip ?? '').replace(/\s+/g, ' ').trim(),
          columna: columna ?? 'fila_completa',
        });
      }
    }

    if (porId.size >= tope && columna !== null) break; // contenido ya llena el cupo
  }

  // Orden FTS5: ascendente por bm25 (el más negativo primero).
  const ordenados = [...porId.values()].sort((a, b) => a.bm25Crudo - b.bm25Crudo).slice(0, tope);
  // Normaliza el score contra el mejor hit de la tanda: el top queda en ~0.5
  // y el orden de scoreLexico coincide exactamente con el de bm25Crudo.
  const mejorCrudo = ordenados.length ? ordenados[0].bm25Crudo : -1;
  for (const h of ordenados) h.scoreLexico = crudeToScore(h.bm25Crudo, mejorCrudo);
  return ordenados;
}

/** Envolvente segura: nunca lanza, informa si el índice no está disponible. */
function buscarLexico(db, consulta, opts = {}) {
  // Extrae los términos primero: si el índice falla, el llamador aun puede
  // usarlos para un plan B (escaneo por contención).
  const { terminos } = construirMatch(consulta, { prefijo: opts.prefijo !== false });
  if (!terminos.length) return { disponible: true, hits: [], terminos: [] };

  if (!tablaExiste(db, FTS_TABLE)) {
    return { disponible: false, motivo: `falta el índice ${FTS_TABLE}`, hits: [], terminos };
  }
  try {
    const hits = buscarLexicamente(db, consulta, opts);
    return { disponible: true, hits, terminos };
  } catch (err) {
    return { disponible: false, motivo: err.message, hits: [], terminos };
  }
}

module.exports = {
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
  // Utilidades expuestas para diagnósticos/herramientas de depuración.
  tablaExiste,
  contarFilasFTS,
  filasIndexadasReales,
  columnasFTS,
  crearTablaFTS,
  crearTriggers,
  definicionTabla,
  definicionCompatible,
};
