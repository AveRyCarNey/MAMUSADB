require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('node:path');
const fs = require('node:fs');
const multer = require('multer');
const db = require('./database');
const { procesarDocumentoOcr } = require('./services/ocrService');
const { generarEmbedding, similitudCoseno } = require('./services/embeddingService');
const { procesarLoteAPdf } = require('./services/imageToPdfService');
const {
  subirPdfADrive,
  descargarStreamDesdeDrive,
  respaldarBaseDatosEnDrive,
} = require('./services/googleDriveService');
const {
  CHUNKS_TABLE,
  FTS_TABLE,
  asegurarIndicesLexicos,
  buscarLexico,
  construirMatch,
} = require('./services/busquedaLexica');

const app = express();
const PORT = process.env.PORT || 3001;
const DB_FILE_PATH = path.join(__dirname, 'mamusa_guayana.db');
const DOCS_DIR = path.join(__dirname, '..', 'DOCUMENTOS');

// El índice léxico FTS5 (tabla virtual, triggers y reindexación automática) y
// la búsqueda viven en services/busquedaLexica.js. server.js solo lo asegura
// y da forma a la respuesta de /api/rag/buscar.
const TABLA_CHUNKS = CHUNKS_TABLE;
const UPLOADS_DIR = path.join(DOCS_DIR, 'uploads');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// Configuración de Multer para subir múltiples fotos o PDFs (máx. 15 MB por archivo)
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + '-' + file.originalname.replace(/\s+/g, '_'));
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
});

app.use(cors());
app.use(express.json());
app.use('/archivos', express.static(DOCS_DIR));

const FRONTEND_DIST = path.join(__dirname, '..', 'frontend', 'dist');
if (fs.existsSync(FRONTEND_DIST)) {
  app.use(express.static(FRONTEND_DIST));
}

// =====================================================================
// MÓDULO 1: RESUMEN GENERAL DE PEDIDOS (KPIs y Dashboard)
// =====================================================================
app.get('/api/modulos/resumen', (req, res) => {
  try {
    const totalTomos = db.prepare('SELECT COUNT(*) as cnt FROM tomo').get().cnt;
    const totalPedidos = db.prepare('SELECT COUNT(*) as cnt FROM pedido').get().cnt;
    const totalClientes = db.prepare('SELECT COUNT(*) as cnt FROM cliente').get().cnt;
    const totalItems = db.prepare('SELECT COUNT(*) as cnt FROM pedido_item').get().cnt;

    const estados = db.prepare(`
      SELECT estado_despacho, COUNT(*) as cantidad, SUM(monto_total) as monto_acumulado
      FROM pedido
      GROUP BY estado_despacho
    `).all();

    const tomosResumen = db.prepare(`
      SELECT t.id, t.titulo, t.ano, t.codigo_tomo, t.estante, t.nivel,
             COUNT(p.id) as total_pedidos, COALESCE(SUM(p.monto_total), 0) as monto_tomo
      FROM tomo t
      LEFT JOIN pedido p ON p.tomo_id = t.id
      GROUP BY t.id
      ORDER BY t.ano DESC, t.id ASC
    `).all();

    const topClientes = db.prepare(`
      SELECT c.codigo_cliente, c.nombre_normalizado, c.alias_pestana,
             COUNT(p.id) as pedidos_totales, COALESCE(SUM(p.monto_total), 0) as monto_total
      FROM cliente c
      LEFT JOIN pedido p ON p.cliente_id = c.id
      GROUP BY c.id
      ORDER BY pedidos_totales DESC, monto_total DESC
      LIMIT 6
    `).all();

    res.json({
      success: true,
      data: {
        kpis: {
          total_tomos: totalTomos,
          total_pedidos: totalPedidos,
          total_clientes: totalClientes,
          total_renglones_articulos: totalItems,
        },
        estados_despacho: estados,
        tomos: tomosResumen,
        top_clientes: topClientes,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message, error: error.message });
  }
});

// =====================================================================
// MÓDULO 2: HISTÓRICO ANUAL (MATRIZ EXCEL POR CLIENTE Y AÑO)
// =====================================================================
app.get('/api/clientes', (req, res) => {
  try {
    const clientes = db.prepare(`
      SELECT c.id, c.codigo_cliente, c.nombre_normalizado, c.alias_pestana,
             c.sector_industrial, c.rif, c.contacto,
             COUNT(DISTINCT pi.id) as total_articulos_historicos
      FROM cliente c
      LEFT JOIN pedido p ON p.cliente_id = c.id
      LEFT JOIN pedido_item pi ON pi.pedido_id = p.id
      GROUP BY c.id
      ORDER BY 
        CASE 
          WHEN c.alias_pestana LIKE '%BRIQ DEL ORINOCO%' THEN 1
          WHEN c.alias_pestana = 'BAUXILUM' THEN 2
          WHEN c.alias_pestana = 'VENALUM' THEN 3
          WHEN c.alias_pestana = 'FERROMINERA' THEN 4
          WHEN c.alias_pestana = 'SIDOR' THEN 5
          WHEN c.alias_pestana LIKE '%VENPRECAR%' THEN 6
          ELSE 7
        END, c.id
    `).all();

    res.json({ success: true, data: clientes });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message, error: error.message });
  }
});

app.get('/api/historico', (req, res) => {
  try {
    const { clienteId, codigoCliente, ano } = req.query;

    let targetClienteId = clienteId;
    if (!targetClienteId && codigoCliente) {
      const c = db.prepare('SELECT id FROM cliente WHERE codigo_cliente = ?').get(codigoCliente);
      if (c) targetClienteId = c.id;
    }
    if (!targetClienteId) {
      const c = db.prepare('SELECT id FROM cliente WHERE codigo_cliente = ?').get('101405');
      targetClienteId = c ? c.id : 1;
    }

    const clienteInfo = db.prepare('SELECT * FROM cliente WHERE id = ?').get(targetClienteId);

    let query = `
      SELECT pi.id as item_id, pi.ano_historico as ano, pi.codigo_mamusa as codigo_articulo,
             pi.descripcion as descripcion_articulo,
             (COALESCE(pi.codigo_mamusa, 'S/C') || ' - ' || pi.descripcion) as articulo,
             pi.cantidad, pi.unidad, pi.precio_unitario, pi.total_linea,
             p.id as pedido_id, p.numero_pedido_interno, p.orden_compra_cliente,
             p.fecha_pedido, p.estado_despacho,
             t.id as tomo_id, t.titulo as tomo_titulo, t.ano as tomo_ano,
             t.nombre_archivo_pdf as archivo_origen, t.ruta_pdf
      FROM pedido_item pi
      JOIN pedido p ON pi.pedido_id = p.id
      JOIN tomo t ON p.tomo_id = t.id
      WHERE p.cliente_id = ?
    `;

    const params = [targetClienteId];
    if (ano) {
      query += ` AND pi.ano_historico = ?`;
      params.push(Number(ano));
    }
    query += ` ORDER BY pi.id ASC`;

    const items = db.prepare(query).all(...params);

    res.json({
      success: true,
      cliente: clienteInfo,
      ano: ano || 'TODOS',
      filas_total: items.length,
      data: items,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message, error: error.message });
  }
});

// =====================================================================
// MÓDULO 3: EXPEDIENTES Y PEDIDOS
// =====================================================================
app.get('/api/pedidos', (req, res) => {
  try {
    const { tomoId, clienteId, estado, ano } = req.query;

    let sql = `
      SELECT p.id, p.numero_pedido_interno, p.orden_compra_cliente, p.ano, p.fecha_pedido,
             p.moneda, p.subtotal, p.alicuota_iva, p.monto_iva, p.monto_total,
             p.estado_despacho, p.vendedor, p.comprador,
             c.codigo_cliente, c.nombre_normalizado as cliente_nombre, c.alias_pestana,
             t.id as tomo_id, t.titulo as tomo_titulo, t.ano as tomo_ano, t.codigo_tomo,
             COUNT(DISTINCT dp.id) as total_documentos, COUNT(DISTINCT pi.id) as total_items
      FROM pedido p
      JOIN cliente c ON p.cliente_id = c.id
      JOIN tomo t ON p.tomo_id = t.id
      LEFT JOIN documento_pedido dp ON dp.pedido_id = p.id
      LEFT JOIN pedido_item pi ON pi.pedido_id = p.id
      WHERE 1=1
    `;

    const params = [];
    if (tomoId) { sql += ' AND p.tomo_id = ?'; params.push(tomoId); }
    if (clienteId) { sql += ' AND p.cliente_id = ?'; params.push(clienteId); }
    if (estado) { sql += ' AND p.estado_despacho = ?'; params.push(estado); }
    if (ano) { sql += ' AND p.ano = ?'; params.push(Number(ano)); }

    sql += ' GROUP BY p.id ORDER BY p.ano DESC, p.id DESC';
    const pedidos = db.prepare(sql).all(...params);
    res.json({ success: true, data: pedidos });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message, error: error.message });
  }
});

app.get('/api/pedidos/:id', (req, res) => {
  try {
    const pedido = db.prepare(`
      SELECT p.*, c.codigo_cliente, c.nombre_normalizado as cliente_nombre,
             c.rif as cliente_rif, c.direccion_fiscal as cliente_direccion,
             c.contacto as cliente_contacto, t.titulo as tomo_titulo, t.ano as tomo_ano,
             t.codigo_tomo, t.estante, t.nivel, t.nombre_archivo_pdf
      FROM pedido p
      JOIN cliente c ON p.cliente_id = c.id
      JOIN tomo t ON p.tomo_id = t.id
      WHERE p.id = ?
    `).get(req.params.id);

    if (!pedido) {
      return res.status(404).json({ success: false, message: 'Pedido no encontrado' });
    }

    const documentos = db.prepare('SELECT * FROM documento_pedido WHERE pedido_id = ? ORDER BY id ASC').all(req.params.id);
    const items = db.prepare('SELECT * FROM pedido_item WHERE pedido_id = ? ORDER BY numero_linea ASC, id ASC').all(req.params.id);
    const entregas = db.prepare('SELECT * FROM entrega_parcial WHERE pedido_id = ? ORDER BY id ASC').all(req.params.id);

    res.json({
      success: true,
      data: { pedido, documentos, items, entregas_parciales: entregas },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message, error: error.message });
  }
});

// =====================================================================
// MÓDULO 4: DOCUMENTOS ORIGINALES Y TOMOS FÍSICOS (LOCAL + GOOGLE DRIVE)
// =====================================================================
app.get('/api/tomos', (req, res) => {
  try {
    const tomos = db.prepare(`
      SELECT t.*, COUNT(p.id) as total_pedidos, COUNT(DISTINCT p.cliente_id) as total_clientes
      FROM tomo t
      LEFT JOIN pedido p ON p.tomo_id = t.id
      GROUP BY t.id
      ORDER BY t.ano DESC, t.id ASC
    `).all();

    // Marca si el PDF existe realmente en disco para que la UI no muestre un visor roto.
    const data = tomos.map((t) => {
      const fp = path.isAbsolute(t.ruta_pdf || '')
        ? t.ruta_pdf
        : path.join(__dirname, '..', t.ruta_pdf || '');
      let existe_archivo = false;
      try {
        existe_archivo = Boolean(t.ruta_pdf && fs.existsSync(fp));
      } catch {}
      return { ...t, existe_archivo };
    });

    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message, error: error.message });
  }
});

async function servirPdfTomo(req, res, comoDescarga = false) {
  const tomo = db.prepare('SELECT * FROM tomo WHERE id = ?').get(req.params.id);
  if (!tomo || !tomo.nombre_archivo_pdf) {
    return res.status(404).json({ success: false, message: 'Tomo o archivo no encontrado' });
  }

  const fullPath = path.isAbsolute(tomo.ruta_pdf)
    ? tomo.ruta_pdf
    : path.join(__dirname, '..', tomo.ruta_pdf || path.join('DOCUMENTOS', tomo.nombre_archivo_pdf));

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `${comoDescarga ? 'attachment' : 'inline'}; filename="${encodeURIComponent(tomo.nombre_archivo_pdf)}"`
  );

  // 1. Prioridad disco local (instantáneo y 100% offline si se va la luz)
  if (fs.existsSync(fullPath)) {
    return fs.createReadStream(fullPath).pipe(res);
  }

  // 2. Respaldo en Google Drive si no está en el disco local
  if (tomo.drive_file_id) {
    const driveStream = await descargarStreamDesdeDrive(tomo.drive_file_id);
    return driveStream.pipe(res);
  }

  return res.status(404).json({ success: false, message: 'Archivo físico no hallado en disco ni en Google Drive' });
}

app.get('/api/tomos/:id/descargar', async (req, res) => {
  try {
    await servirPdfTomo(req, res, true);
  } catch (error) {
    res.status(500).json({ success: false, message: error.message, error: error.message });
  }
});

app.get('/api/tomos/:id/preview', async (req, res) => {
  try {
    await servirPdfTomo(req, res, false);
  } catch (error) {
    res.status(500).json({ success: false, message: error.message, error: error.message });
  }
});

// =====================================================================
// MÓDULO 5: DIGITALIZACIÓN (FOTOS MÚLTIPLES O PDF -> PDF + OCR + DRIVE)
// =====================================================================
app.post(
  '/api/digitalizar/upload',
  upload.fields([
    { name: 'archivos', maxCount: 30 },
    { name: 'archivo', maxCount: 1 },
  ]),
  async (req, res) => {
    try {
      const listaArchivos = [
        ...(req.files?.archivos || []),
        ...(req.files?.archivo || []),
      ];

      if (!listaArchivos.length) {
        return res.status(400).json({ success: false, message: 'No se envió ninguna foto ni PDF' });
      }

      const { tomoTitulo, tomoAno, clienteNombre } = req.body;
      const nombreBase = tomoTitulo || clienteNombre || 'Documento_MAMUSA';

      // 1. Comprimir fotos y unir en un único PDF dentro de DOCUMENTOS/
      const pdfGenerado = await procesarLoteAPdf(listaArchivos, DOCS_DIR, nombreBase);

      // 2. Registrar extracción y estructura en SQLite local
      const resultadoOcr = await procesarDocumentoOcr({
        filePath: pdfGenerado.rutaPdf,
        originalName: pdfGenerado.nombreArchivo,
        tomoTitulo,
        tomoAno,
        clienteNombre,
      });

      // 3. Subir copia de seguridad a Google Drive en segundo plano (no bloquea si están offline)
      subirPdfADrive(pdfGenerado.rutaPdf, pdfGenerado.nombreArchivo)
        .then(async (driveFileId) => {
          if (driveFileId && resultadoOcr.tomo_id) {
            db.prepare('UPDATE tomo SET drive_file_id = ?, sincronizado_drive = 1 WHERE id = ?')
              .run(driveFileId, resultadoOcr.tomo_id);
            await respaldarBaseDatosEnDrive(db, DB_FILE_PATH);
            console.log(`[Drive] Tomo ${resultadoOcr.tomo_id} y BD respaldados en Google Drive.`);
          }
        })
        .catch((err) =>
          console.warn('[Drive] Guardado local OK; respaldo en nube pendiente:', err.message)
        );

      res.json({
        success: true,
        message: pdfGenerado.totalPaginas
          ? `${pdfGenerado.totalPaginas} fotos optimizadas, unidas en PDF y registradas con éxito`
          : 'PDF procesado y registrado con éxito',
        data: resultadoOcr,
      });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message, error: error.message });
    }
  }
);

app.get('/api/ocr/historial', (req, res) => {
  try {
    const historial = db.prepare(`
      SELECT o.*, t.titulo as tomo_titulo, t.ano as tomo_ano
      FROM ocr_registro o
      LEFT JOIN tomo t ON o.tomo_id = t.id
      ORDER BY o.id DESC
      LIMIT 15
    `).all();

    res.json({ success: true, data: historial });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message, error: error.message });
  }
});

// =====================================================================
// ASISTENTE RAG
// =====================================================================
// Recuperación léxica con SQLite FTS5 sobre los chunks digitalizados.
//
// Por qué FTS5 y no un filtro `.includes()` en JS:
//   * El tokenizer `unicode61 remove_diacritics 2` unifica MAYÚSCULAS/minúsculas
//     y acentos, así que "espirometalica" encuentra "ESPIROMETÁLICA" sin
//     normalizar nada en JS.
//   * Los símbolos (- . / _ " ,) separan términos: "MM-5925" se indexa como
//     "mm" + "5925", lo que hace buscables los códigos de pedido tal como los
//     escribe una persona ("MM5925", "mm-5925" o la frase "mm 5925").
//   * bm25() pondera por rareza del término, así que "orinoco iron" no se
//     llena de chunks que solo repiten "orinoco", y la coincidencia de frase
//     completa ("32 pulgadas") puntúa por encima de los términos sueltos.
//   * No se leen los 1.695 chunks en memoria en cada petición.
//
// El ranking lo decide el SQL (services/busquedaLexica.js); server.js solo
// asegura el índice, hidrata los hits con su Tomo y da forma a la respuesta.

/** Máximo de fragmentos que devuelve /api/rag/buscar. */
const LIMITE_FUENTES_RAG = Number(process.env.RAG_LIMITE_FUENTES || 5);

/** Evita revalidar el índice en cada petición dentro del mismo proceso. */
let indiceLexicoVerificado = false;

/** Asegura el índice FTS5 (idempotente) una sola vez por proceso. */
function asegurarIndiceLexico({ forzar = false, silencioso = true } = {}) {
  const estado = asegurarIndicesLexicos(db, { forzar, silencioso });
  indiceLexicoVerificado = Boolean(estado.listo);
  return estado;
}

/**
 * Hidrata los hits léxicos (rowid + score) con la fila del chunk y su Tomo.
 * Conserva el orden de relevancia que devolvió FTS5.
 */
function hidratarChunks(hits) {
  if (!hits.length) return [];
  const ids = hits.map((h) => h.id);
  const marcadores = ids.map(() => '?').join(', ');
  const filas = db
    .prepare(
      `SELECT rc.id, rc.tomo_id, rc.pedido_id, rc.documento_pedido_id,
              rc.contenido_texto, rc.metadata_json,
              t.titulo AS tomo_titulo, t.ano AS tomo_ano,
              t.nombre_archivo_pdf AS nombre_archivo, t.ruta_pdf
         FROM ${TABLA_CHUNKS} rc
         JOIN tomo t ON rc.tomo_id = t.id
        WHERE rc.id IN (${marcadores})`
    )
    .all(...ids);

  const porId = new Map(filas.map((f) => [Number(f.id), f]));
  return hits
    .map((h) => {
      const fila = porId.get(h.id);
      if (!fila) return null;
      return {
        ...fila,
        bm25: h.bm25Crudo,
        score: h.scoreLexico,
        alcance: h.columna,
        snippet: h.snippet,
      };
    })
    .filter(Boolean);
}

app.post('/api/rag/buscar', async (req, res) => {
  try {
    const { query } = req.body || {};
    if (!query) return res.status(400).json({ success: false, message: 'Query requerida' });

    if (!indiceLexicoVerificado) asegurarIndiceLexico();

    const { disponible, hits, terminos, motivo } = buscarLexico(db, query, {
      limite: LIMITE_FUENTES_RAG,
      alcance: 'auto',
      snippet: false,
    });
    const chunks = hidratarChunks(hits);

    // Forma que consume RagModal.jsx: contenido, nombre_archivo, numero_pagina, url_descarga.
    const fuentes_documentos = chunks.map((c) => {
      let pagina = null;
      try {
        pagina = JSON.parse(c.metadata_json || '{}').pagina ?? null;
      } catch {}
      return {
        id: c.id,
        tomo_id: c.tomo_id,
        pedido_id: c.pedido_id,
        documento_pedido_id: c.documento_pedido_id,
        tomo_titulo: c.tomo_titulo,
        tomo_ano: c.tomo_ano,
        nombre_archivo: c.nombre_archivo,
        numero_pagina: pagina,
        contenido: c.contenido_texto,
        url_descarga: `/api/tomos/${c.tomo_id}/descargar`,
        preview_url: `/api/tomos/${c.tomo_id}/preview`,
        score: c.score,
      };
    });

    let sintesis = '';
    if (fuentes_documentos.length > 0) {
      sintesis =
        `Se encontraron coincidencias verificadas en los Tomos y Expedientes de la Sucursal Guayana:\n\n` +
        fuentes_documentos
          .map(
            (sc) =>
              `• Tomo: "${sc.tomo_titulo || ''}" | Archivo: ${sc.nombre_archivo || 'sin archivo'} | Pág. ${sc.numero_pagina ?? '?'}\n  ${sc.contenido.slice(0, 240)}...`
          )
          .join('\n\n');
    } else {
      sintesis = `No se hallaron coincidencias exactas para "${query}". Intente buscar por Tomo (ej: Pedidos Pendientes por Despachar 2018), Cliente (ej: Orinoco Iron, Bauxilum) o Código (ej: MM-11117001300).`;
    }

    res.json({
      success: true,
      query,
      respuesta_rag: sintesis,
      fuentes_documentos,
      fuentes: chunks.map((c) => ({
        id: c.id,
        tomo_id: c.tomo_id,
        pedido_id: c.pedido_id,
        documento_pedido_id: c.documento_pedido_id,
        tomo_titulo: c.tomo_titulo,
        tomo_ano: c.tomo_ano,
        nombre_archivo: c.nombre_archivo,
        score: c.score,
        lexico: c.score,
        semantico: 0,
      })),
      total_fuentes: fuentes_documentos.length,
      busqueda: {
        motor: 'fts5',
        tabla: FTS_TABLE,
        disponible,
        terminos,
        motivo: motivo || (chunks.length ? '' : 'sin coincidencias'),
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message, error: error.message });
  }
});

/** Diagnóstico del índice y de la MATCH que arma cada consulta. */
app.get('/api/rag/lexico/diagnostico', (req, res) => {
  try {
    const estado = asegurarIndiceLexico({ forzar: req.query.rebuild === '1' });
    const query = String(req.query.query ?? '');
    const prefijo = construirMatch(query, { prefijo: true });
    const exacta = construirMatch(query, { prefijo: false });
    const resultado = query
      ? buscarLexico(db, query, { limite: Number(req.query.limite) || 10, snippet: false })
      : null;
    res.json({
      success: true,
      indice: { tabla: FTS_TABLE, base: TABLA_CHUNKS, ...estado },
      consulta: query,
      terminos: prefijo.terminos,
      match_prefijo: prefijo.match,
      match_exacta: exacta.match,
      coincidencias: resultado
        ? hidratarChunks(resultado.hits).map((c) => ({
            id: c.id,
            tomo_id: c.tomo_id,
            tomo_titulo: c.tomo_titulo,
            nombre_archivo: c.nombre_archivo,
            bm25: c.bm25,
            score: c.score,
            alcance: c.alcance,
          }))
        : null,
      motivo: resultado ? resultado.motivo || '' : '',
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message, error: error.message });
  }
});

/** Tras digitalizar chunks nuevos fuera de esta conexión, reindexa el léxico. */
app.post('/api/rag/lexico/reindexar', (req, res) => {
  try {
    res.json({
      success: true,
      indice: asegurarIndiceLexico({ forzar: true, silencioso: false }),
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message, error: error.message });
  }
});

app.get('/api/documentos', (req, res) => {
  try {
    const { tomoId, clienteId } = req.query;
    const campos = `id, nombre_archivo_pdf as nombre_archivo, codigo_tomo as archivador_codigo,
                    titulo as archivador_rotulo, estante, nivel, total_paginas, ruta_pdf, drive_file_id`;

    let rows;
    if (tomoId) {
      rows = db.prepare(`SELECT ${campos} FROM tomo WHERE id = ?`).all(Number(tomoId));
    } else if (clienteId) {
      rows = db.prepare(`SELECT ${campos} FROM tomo
                         WHERE id IN (SELECT DISTINCT tomo_id FROM pedido WHERE cliente_id = ?)
                         ORDER BY id DESC`).all(Number(clienteId));
    } else {
      rows = db.prepare(`SELECT ${campos} FROM tomo ORDER BY id DESC`).all();
    }

    const data = rows.map((r) => {
      const fp = path.isAbsolute(r.ruta_pdf || '')
        ? r.ruta_pdf
        : path.join(__dirname, '..', r.ruta_pdf || '');
      let tamano_bytes = 0;
      let existe_archivo = false;
      try {
        if (r.ruta_pdf && fs.existsSync(fp)) {
          tamano_bytes = fs.statSync(fp).size;
          existe_archivo = true;
        }
      } catch {}
      return {
        ...r,
        tamano_bytes,
        existe_archivo,
        disponible_en_drive: Boolean(r.drive_file_id),
      };
    });

    res.json({ success: true, data });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});
app.get("/api/documentos/:id/preview", async (req, res) => { try { await servirPdfTomo(req, res, false); } catch (e) { res.status(500).json({ success: false, error: e.message }); } });
app.get("/api/documentos/:id/descargar", async (req, res) => { try { await servirPdfTomo(req, res, true); } catch (e) { res.status(500).json({ success: false, error: e.message }); } });
// Fallback SPA
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api') || req.path.startsWith('/archivos')) {
    return next();
  }
  const indexPath = path.join(__dirname, '..', 'frontend', 'dist', 'index.html');
  if (fs.existsSync(indexPath)) {
    return res.sendFile(indexPath);
  }
  next();
});

app.listen(PORT, () => {
  console.log(`[API] Servidor MAMUSA Guayana activo en http://localhost:${PORT}`);
});
