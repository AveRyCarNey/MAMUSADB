'use strict';
/**
 * Mantenimiento de los índices léxicos (FTS5) de MAMUSA.
 *
 * three operaciones:
 *   auditarIndicesLexicos  -> compara fila por fila rag_document_chunk con su índice FTS5.
 *   diagnosticarTokenizacion -> dice qué tokens está generando realmente el tokenizador
 *                               unicode61 y por qué un término de consulta no matchea.
 *   reconstruirIndicesLexicos -> 'rebuild' + 'integrity-check' + saneamiento de filas huérfanas.
 *
 * Uso normal (arranque):  require('./rag_fts_mantenimiento').asegurarIndicesLexicos(db)
 * Uso CLI:               node tools/rag_fts_mantenimiento.js --base <ruta> [--copia] [--rebuild]
 *                                                    [--terminos espirometrica,junta]
 */

// --------------------------------------------------------------------------
// utilidades de esquema
// --------------------------------------------------------------------------

function tablaExiste(db, nombre) {
  return Boolean(
    db.prepare('SELECT 1 AS ok FROM sqlite_master WHERE type = ? AND name = ? LIMIT 1').get('table', nombre)
  );
}

/** Índices FTS5 asociados a rag_document_chunk: [{ nombre, columnas, filaContenido }] */
function listarIndicesFTS(db) {
  const filas = db
    .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND sql LIKE '%fts5(%'")
    .all();
  const indices = [];
  for (const f of filas) {
    const sql = String(f.sql ?? '');
    const columnas = [
      ...sql.matchAll(/CREATE\s+VIRTUAL\s+TABLE\s+(?:\["?\w+"?\)|\w+)\s+USING\s+fts5\s*\(([\s\S]*?)\)/gi),
    ]
      .flatMap((m) => m[1].split(','))
      .map((c) => c.trim().split(/\s+/)[0].replace(/["[\]]/g, ''))
      .filter((c) => c && !/^content\s*=/i.test(c) && !/^content_rowid\s*=/i.test(c) && !/^tokenize\s*=/i.test(c));

    // Columnas reales leídas del propio índice: más fiables que parsear el DDL.
    let columnasReales = columnas;
    try {
      const muestra = db.prepare(`SELECT * FROM ${f.name} LIMIT 1`).all();
      if (muestra.length) columnasReales = Object.keys(muestra[0]);
    } catch {
      /* el índice puede estar vacío: se mantiene el DDL */
    }

    const match = /content\s*=\s*"?([\w"]+)"?/i.exec(sql);
    indices.push({
      nombre: f.name,
      columnas: columnasReales.filter(Boolean),
      filaContenido: match ? match[1].replace(/"/g, '') : null,
    });
  }
  return indices;
}

function listarTriggersLexicos(db) {
  return db
    .prepare(
      "SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND sql LIKE '%rag_document_chunk_fts%'"
    )
    .all();
}

// --------------------------------------------------------------------------
// 1) auditoría fila por fila
// --------------------------------------------------------------------------

/**
 * Compara cada fila de rag_document_chunk con su fila en el índice FTS5.
 * `faltantes` = chunks sin fila en el índice (cobertura rota).
 * `fantasma`  = filas en el índice cuyo chunk ya no existe (basura que puntúa).
 */
function auditarIndicesLexicos(db) {
  const indices = listarIndicesFTS(db);
  if (!tablaExiste(db, 'rag_document_chunk')) {
    return { ok: true, motivo: 'no hay tabla rag_document_chunk; nada que auditar', indices: [] };
  }

  const totalChunks = Number(
    db.prepare('SELECT COUNT(*) AS n FROM rag_document_chunk').get().n
  );
  const informe = { ok: true, totalChunks, indices: [] };

  for (const indice of indices) {
    if (!tablaExiste(db, indice.nombre)) continue;
    const filasIndice = Number(db.prepare(`SELECT COUNT(*) AS n FROM ${indice.nombre}`).get().n);

    const faltantes = db
      .prepare(
        `SELECT c.id, c.indice_chunk, substr(replace(c.contenido_texto, char(10), ' '), 1, 60) AS trozo
           FROM rag_document_chunk c
          WHERE NOT EXISTS (SELECT 1 FROM ${indice.nombre} f WHERE f.rowid = c.id)
          ORDER BY c.id`
      )
      .all();

    const fantasmas = db
      .prepare(
        `SELECT f.rowid FROM ${indice.nombre} f
          WHERE NOT EXISTS (SELECT 1 FROM rag_document_chunk c WHERE c.id = f.rowid)
          ORDER BY f.rowid`
      )
      .all()
      .map((f) => f.rowid);

    let chequeoIntegridad = null;
    try {
      db.prepare(`INSERT INTO ${indice.nombre}(${indice.nombre}) VALUES('integrity-check')`).run();
      chequeoIntegridad = 'ok';
    } catch (error) {
      chequeoIntegridad = `falló: ${error.message}`;
    }

    const sincronizado = faltantes.length === 0 && fantasmas.length === 0;
    informe.indices.push({
      nombre: indice.nombre,
      columnas: indice.columnas,
      filaContenido: indice.filaContenido,
      filasIndice,
      faltantes,
      fantasmas,
      chequeoIntegridad,
      sincronizado,
    });
    if (!sincronizado) informe.ok = false;
  }

  const triggers = listarTriggersLexicos(db);
  informe.triggers = triggers.map((t) => t.name);
  informe.triggersFaltantes = ['rag_chunk_lex_ai', 'rag_chunk_lex_au', 'rag_chunk_lex_ad'].filter(
    (n) => !triggers.some((t) => t.name === n)
  );
  if (informe.triggersFaltantes.length) informe.ok = false;
  return informe;
}

// --------------------------------------------------------------------------
// 2) diagnóstico de tokenización
// --------------------------------------------------------------------------

/**
 *unicode61 parte los tokens en cualquier cosa que no sea letra/dígito, y
 * `remove_diacritics 2` normaliza las vocales y ñ. Ese es el vocabulario real
 * del índice: si un término de consulta no está ahí, MATCH no puede encontrarlo.
 */
function normalizarTermoUnicode61(texto) {
  return String(texto ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ñ/g, 'n')
    .trim();
}

function tokensUnicode61(texto) {
  return normalizarTermoUnicode61(texto)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
}

/**
 * Para cada término, informa si existe como token indexado y en qué filas aparece.
 * `prefijo` prueba la forma truncada (`termino*`), que es lo que la búsqueda usa.
 */
function diagnosticarTokenizacion(db, { terminos = [], indice = 'rag_document_chunk_fts', muestra = 5 } = {}) {
  const columnas = (listarIndicesFTS(db).find((i) => i.nombre === indice) ?? indice.columnas);
  const textoColumn = columnas[0];
  const metaColumn = columnas[1];
  const resultado = [];

  for (const terminoBruto of terminos) {
    const termino = normalizarTermoUnicode61(terminoBruto);
    const entrada = { termino: terminoBruto, normalizado: termino, prefijo: `${termino}*` };

    for (const [modo, expresion] of [
      ['literal', termino],
      ['prefijo', `${termino}*`],
    ]) {
      try {
        const filas = db
          .prepare(
            `SELECT rowid FROM ${indice} WHERE ${indice} MATCH ? ORDER BY rowid LIMIT ?`
          )
          .all(expresion, muestra);
        entrada[modo] = { coincidencias: filas.length, rowids: filas.map((f) => f.rowid) };
      } catch (error) {
        entrada[modo] = { error: error.message };
      }
    }

    // ¿En qué chunks aparece el término como subcadena, aunque no sea un token?
    try {
      entrada.subcadenas = db
        .prepare(
          `SELECT id FROM rag_document_chunk
            WHERE lower(replace(contenido_texto, char(10), ' ')) LIKE ? LIMIT ?`
        )
        .all(`%${termino}%`, muestra)
        .map((f) => f.id);
    } catch {
      entrada.subcadenas = [];
    }

    // Tokens reales del chunk 1 que contienen el término: revela la palabra indexada.
    const palabraIndexada = new Set();
    for (const id of entrada.subcadenas.slice(0, 3)) {
      const fila = db.prepare('SELECT contenido_texto FROM rag_document_chunk WHERE id = ?').get(id);
      if (!fila) continue;
      for (const token of tokensUnicode61(fila.contenido_texto)) {
        if (token.includes(termino) || termino.includes(token.slice(0, Math.max(4, termino.length - 3)))) {
          palabraIndexada.add(token);
        }
      }
    }
    entrada.palabrasIndexadas = [...palabraIndexada].slice(0, 8);
    entrada.cubierto = entrada.prefijo?.coincidencias > 0;
    resultado.push(entrada);
  }
  return { indice, textoColumn, metaColumn, terminos: resultado };
}

// --------------------------------------------------------------------------
// 3) reconstrucción idempotente
// --------------------------------------------------------------------------

/** Triggers de mantenimiento del índice léxico (INSERT / UPDATE / DELETE). */
function definirTriggersLexicos(db) {
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS rag_chunk_lex_ai
    AFTER INSERT ON rag_document_chunk
    BEGIN
      INSERT INTO rag_document_chunk_fts(rowid, contenido_texto, metadata_json)
      VALUES (new.id, IFNULL(new.contenido_texto, ''), IFNULL(new.metadata_json, ''));
    END;

    -- UPDATE: hay que borrar la versión anterior del índice y volver a insertar la nueva.
    -- En una tabla FTS5 external content, 'delete' exige reconstruir exactamente la fila
    -- vieja; por eso usa old.* y no los valores nuevos.
    CREATE TRIGGER IF NOT EXISTS rag_chunk_lex_au
    AFTER UPDATE OF contenido_texto, metadata_json ON rag_document_chunk
    WHEN (IFNULL(old.contenido_texto, '') IS NOT IFNULL(new.contenido_texto, ''))
      OR (IFNULL(old.metadata_json, '') IS NOT IFNULL(new.metadata_json, ''))
    BEGIN
      DELETE FROM rag_document_chunk_fts WHERE rowid = old.id;
      INSERT INTO rag_document_chunk_fts(rowid, contenido_texto, metadata_json)
      VALUES (new.id, IFNULL(new.contenido_texto, ''), IFNULL(new.metadata_json, ''));
    END;

    CREATE TRIGGER IF NOT EXISTS rag_chunk_lex_ad
    AFTER DELETE ON rag_document_chunk
    BEGIN
      DELETE FROM rag_document_chunk_fts WHERE rowid = old.id;
    END;
  `);
  return listarTriggersLexicos(db).map((t) => t.name);
}

/**
 * Repara el índice FTS5: rebuild completo, re-siembra las tablas espejo vacías
 * y redefinen los triggers. Idempotente y seguro para llamarse en cada arranque:
 * si el índice ya está sincronizado, `rebuild` es barato y no cambia nada.
 */
function reconstruirIndicesLexicos(db, { forzar = false, semillaMinima = 400 } = {}) {
  const cambios = [];
  if (!tablaExiste(db, 'rag_document_chunk_fts')) {
    return { cambios: [], omitido: 'no existe rag_document_chunk_fts' };
  }

  const antes = auditarIndicesLexicos(db);
  const desincronizado = !antes.ok;

  if (forzar || desincronizado) {
    db.prepare(`INSERT INTO rag_document_chunk_fts(rag_document_chunk_fts) VALUES('rebuild')`).run();
    cambios.push(desincronizado ? 'rebuild (índice desincronizado)' : 'rebuild (forzado)');
  }
  db.prepare(`INSERT INTO rag_document_chunk_fts(rag_document_chunk_fts) VALUES('optimize')`).run();

  // Espejos léxicos derivados: si están vacíos, se re-siembran desde los chunks.
  const semillas = [
    {
      espejo: 'rag_documento',
      origen: `SELECT id, documento_id, archivo_original, pagina,
                      texto_normalizado, metadata_json, texto_lexico
                 FROM rag_documento`,
      resembrar: `INSERT INTO rag_documento_fts(rowid, texto_lexico, metadata_json)
                  SELECT d.id, d.texto_lexico, IFNULL(d.metadata_json, '')
                    FROM rag_documento d
                   WHERE NOT EXISTS (SELECT 1 FROM rag_documento_fts f WHERE f.rowid = d.id)`,
    },
    {
      espejo: 'rag_documento_seccion',
      origen: `SELECT id, documento_id, seccion_indice, titulo_normalizado,
                      texto_normalizado, metadata_json, texto_lexico
                 FROM rag_documento_seccion`,
      resembrar: `INSERT INTO rag_documento_seccion_fts(rowid, texto_lexico, metadata_json)
                  SELECT s.id, s.texto_lexico, IFNULL(s.metadata_json, '')
                    FROM rag_documento_seccion s
                   WHERE NOT EXISTS (SELECT 1 FROM rag_documento_seccion_fts f WHERE f.rowid = s.id)`,
    },
  ];

  for (const semilla of semillas) {
    if (!tablaExiste(db, semilla.espejo) || !tablaExiste(db, `${semilla.espejo}_fts`)) continue;
    const filasEspejo = Number(db.prepare(`SELECT COUNT(*) AS n FROM ${semilla.espejo}`).get().n);
    const filasFTS = Number(db.prepare(`SELECT COUNT(*) AS n FROM ${semilla.espejo}_fts`).get().n);
    if (filasEspejo >= semillaMinima || filasEspejo === 0) continue; // sembrado por ingesta: no tocar
    if (filasFTS >= filasEspejo) continue;
    db.prepare(semilla.resembrar).run();
    cambios.push(`${semilla.espejo}_fts re-sembrado (${filasFTS} -> ${semilla.espejo})`);
  }

  const triggers = definirTriggersLexicos(db);
  if (!['rag_chunk_lex_ai', 'rag_chunk_lex_au', 'rag_chunk_lex_ad'].every((n) => triggers.includes(n))) {
    cambios.push(`triggers incompletos: ${triggers.join(', ')}`);
  }

  const despues = auditarIndicesLexicos(db);
  return { cambios, antes, despues, sincronizado: despues.ok };
}

/**
 * Punto de entrada del arranque: audita y, solo si hace falta, reconstruye.
 * Nunca lanza: un fallo de mantenimiento no puede tumbar el servidor.
 */
function asegurarIndicesLexicos(db, { etiqueta = 'rag', forzar = false } = {}) {
  try {
    if (!tablaExiste(db, 'rag_document_chunk_fts')) {
      console.warn(`[${etiqueta}] índice léxico rag_document_chunk_fts ausente; búsqueda SQL no disponible`);
      return { ok: false, motivo: 'indice_faltante' };
    }
    const auditoria = auditarIndicesLexicos(db);
    const resultado = reconstruirIndicesLexicos(db, { forzar });
    if (!resultado.sincronizado) {
      for (const i of resultado.despues.indices) {
        if (!i.sincronizado) {
          console.warn(
            `[${etiqueta}] ${i.nombre}: faltan ${i.faltantes.length} chunks, ${i.fantasmas.length} filas huérfanas`
          );
        }
      }
    } else if (resultado.cambios.length) {
      console.log(`[${etiqueta}] índice léxico reparado: ${resultado.cambios.join(' | ')}`);
    }
    return { ok: true, auditoria, reparacion: resultado };
  } catch (error) {
    console.error(`[${etiqueta}] mantenimiento del índice léxico falló: ${error.message}`);
    return { ok: false, motivo: 'error', error: error.message };
  }
}

// --------------------------------------------------------------------------
// CLI
// --------------------------------------------------------------------------

function parsearArgv(argv) {
  const opciones = { rebuild: false, copia: false, terminos: [], base: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--rebuild') opciones.rebuild = true;
    else if (a === '--copia') opciones.copia = true;
    else if (a === '--base') opciones.base = argv[++i];
    else if (a === '--terminos') opciones.terminos = String(argv[++i] ?? '').split(',').filter(Boolean);
  }
  return opciones;
}

if (require.main === module) {
  const path = require('node:path');
  const fs = require('node:fs');
  const { DatabaseSync } = require('node:sqlite');

  const opciones = parsearArgv(process.argv.slice(2));
  const original = path.resolve(
    opciones.base ?? path.join(process.cwd(), 'mamusa_guayana.db')
  );

  let ruta = original;
  let copia = null;
  if (opciones.rebuild || opciones.copia) {
    copia = original.replace(/\.db$/, '') + '.auditoria.db';
    if (fs.existsSync(copia)) fs.rmSync(copia);
    // VACUUM INTO produce una copia consistente sin bloquear la base original.
    const fuente = new DatabaseSync(original, { readOnly: true });
    fuente.prepare('VACUUM INTO ?').run(copia);
    fuente.close();
    ruta = copia;
    console.log(`copia de trabajo: ${copia}`);
  }

  const db = new DatabaseSync(ruta, opciones.rebuild || opciones.copia ? {} : { readOnly: true });
  try {
    console.log('=== auditoría (antes) ===');
    const antes = auditarIndicesLexicos(db);
    console.log(JSON.stringify(antes, null, 2));

    if (opciones.terminos.length) {
      console.log('\n=== tokenización ===');
      console.log(JSON.stringify(diagnosticarTokenizacion(db, { terminos: opciones.terminos }), null, 2));
    }

    if (opciones.rebuild) {
      console.log('\n=== reconstrucción ===');
      const reparado = reconstruirIndicesLexicos(db, { forzar: true });
      console.log('cambios:', reparado.cambios);
      console.log('sincronizado:', reparado.sincronizado);
      console.log('\n=== auditoría (después) ===');
      console.log(JSON.stringify(reparado.despues, null, 2));
    }
  } finally {
    db.close();
    if (copia && !opciones.copia) fs.rmSync(copia, { force: true });
  }
}

module.exports = {
  tablaExiste,
  listarIndicesFTS,
  listarTriggersLexicos,
  normalizarTermoUnicode61,
  tokensUnicode61,
  auditarIndicesLexicos,
  diagnosticarTokenizacion,
  definirTriggersLexicos,
  reconstruirIndicesLexicos,
  asegurarIndicesLexicos,
};
