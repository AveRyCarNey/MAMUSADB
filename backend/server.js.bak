const express = require('express');
const cors = require('cors');
const path = require('node:path');
const fs = require('node:fs');
const multer = require('multer');
const db = require('./database');
const { procesarDocumentoOcr } = require('./services/ocrService');

const app = express();
const PORT = process.env.PORT || 3001;
const DOCS_DIR = path.join(__dirname, '..', 'DOCUMENTOS');
const UPLOADS_DIR = path.join(DOCS_DIR, 'uploads');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// Configuración de Multer para subir PDFs / Escaneos
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + '-' + file.originalname.replace(/\s+/g, '_'));
  }
});
const upload = multer({ storage });

app.use(cors());
app.use(express.json());

// Servir archivos estáticos de documentos
app.use('/archivos', express.static(DOCS_DIR));

// Servir frontend compilado si existe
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

    // Desglose de estados de pedidos
    const estados = db.prepare(`
      SELECT estado_despacho, COUNT(*) as cantidad, SUM(monto_total) as monto_acumulado
      FROM pedido
      GROUP BY estado_despacho
    `).all();

    // Resumen por Tomo (Título + Año)
    const tomosResumen = db.prepare(`
      SELECT 
        t.id,
        t.titulo,
        t.ano,
        t.codigo_tomo,
        t.estante,
        t.nivel,
        COUNT(p.id) as total_pedidos,
        COALESCE(SUM(p.monto_total), 0) as monto_tomo
      FROM tomo t
      LEFT JOIN pedido p ON p.tomo_id = t.id
      GROUP BY t.id
      ORDER BY t.ano DESC, t.id ASC
    `).all();

    // Top clientes con pedidos pendientes
    const topClientes = db.prepare(`
      SELECT 
        c.codigo_cliente,
        c.nombre_normalizado,
        c.alias_pestana,
        COUNT(p.id) as pedidos_totales,
        COALESCE(SUM(p.monto_total), 0) as monto_total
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
          total_renglones_articulos: totalItems
        },
        estados_despacho: estados,
        tomos: tomosResumen,
        top_clientes: topClientes
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// =====================================================================
// MÓDULO 2: HISTÓRICO ANUAL (MATRIZ EXCEL POR CLIENTE Y AÑO)
// =====================================================================
app.get('/api/clientes', (req, res) => {
  try {
    const clientes = db.prepare(`
      SELECT 
        c.id,
        c.codigo_cliente,
        c.nombre_normalizado,
        c.alias_pestana,
        c.sector_industrial,
        c.rif,
        c.contacto,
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
    res.status(500).json({ success: false, error: error.message });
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
      SELECT 
        pi.id as item_id,
        pi.ano_historico as ano,
        pi.codigo_mamusa as codigo_articulo,
        pi.descripcion as descripcion_articulo,
        (COALESCE(pi.codigo_mamusa, 'S/C') || ' - ' || pi.descripcion) as articulo,
        pi.cantidad,
        pi.unidad,
        pi.precio_unitario,
        pi.total_linea,
        p.id as pedido_id,
        p.numero_pedido_interno,
        p.orden_compra_cliente,
        p.fecha_pedido,
        p.estado_despacho,
        t.id as tomo_id,
        t.titulo as tomo_titulo,
        t.ano as tomo_ano,
        t.nombre_archivo_pdf as archivo_origen,
        t.ruta_pdf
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
      data: items
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// =====================================================================
// MÓDULO 3: EXPEDIENTES Y PEDIDOS (Tomo -> Cliente -> Pedido -> Documentos)
// =====================================================================
app.get('/api/pedidos', (req, res) => {
  try {
    const { tomoId, clienteId, estado, ano } = req.query;

    let sql = `
      SELECT 
        p.id,
        p.numero_pedido_interno,
        p.orden_compra_cliente,
        p.ano,
        p.fecha_pedido,
        p.moneda,
        p.subtotal,
        p.alicuota_iva,
        p.monto_iva,
        p.monto_total,
        p.estado_despacho,
        p.vendedor,
        p.comprador,
        c.codigo_cliente,
        c.nombre_normalizado as cliente_nombre,
        c.alias_pestana,
        t.id as tomo_id,
        t.titulo as tomo_titulo,
        t.ano as tomo_ano,
        t.codigo_tomo,
        COUNT(dp.id) as total_documentos,
        COUNT(pi.id) as total_items
      FROM pedido p
      JOIN cliente c ON p.cliente_id = c.id
      JOIN tomo t ON p.tomo_id = t.id
      LEFT JOIN documento_pedido dp ON dp.pedido_id = p.id
      LEFT JOIN pedido_item pi ON pi.pedido_id = p.id
      WHERE 1=1
    `;

    const params = [];
    if (tomoId) {
      sql += ' AND p.tomo_id = ?';
      params.push(tomoId);
    }
    if (clienteId) {
      sql += ' AND p.cliente_id = ?';
      params.push(clienteId);
    }
    if (estado) {
      sql += ' AND p.estado_despacho = ?';
      params.push(estado);
    }
    if (ano) {
      sql += ' AND p.ano = ?';
      params.push(Number(ano));
    }

    sql += ' GROUP BY p.id ORDER BY p.ano DESC, p.id DESC';

    const pedidos = db.prepare(sql).all(...params);
    res.json({ success: true, data: pedidos });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/pedidos/:id', (req, res) => {
  try {
    const pedido = db.prepare(`
      SELECT 
        p.*,
        c.codigo_cliente,
        c.nombre_normalizado as cliente_nombre,
        c.rif as cliente_rif,
        c.direccion_fiscal as cliente_direccion,
        c.contacto as cliente_contacto,
        t.titulo as tomo_titulo,
        t.ano as tomo_ano,
        t.codigo_tomo,
        t.estante,
        t.nivel,
        t.nombre_archivo_pdf
      FROM pedido p
      JOIN cliente c ON p.cliente_id = c.id
      JOIN tomo t ON p.tomo_id = t.id
      WHERE p.id = ?
    `).get(req.params.id);

    if (!pedido) {
      return res.status(404).json({ success: false, message: 'Pedido no encontrado' });
    }

    // Documentos que componen el pedido (Comprobante, Orden, Cotización, Cláusulas)
    const documentos = db.prepare(`
      SELECT * FROM documento_pedido WHERE pedido_id = ? ORDER BY id ASC
    `).all(req.params.id);

    // Renglones / Ítems de la tabla del pedido
    const items = db.prepare(`
      SELECT * FROM pedido_item WHERE pedido_id = ? ORDER BY numero_linea ASC, id ASC
    `).all(req.params.id);

    // Entregas parciales manuscritas
    const entregas = db.prepare(`
      SELECT * FROM entrega_parcial WHERE pedido_id = ? ORDER BY id ASC
    `).all(req.params.id);

    res.json({
      success: true,
      data: {
        pedido,
        documentos,
        items,
        entregas_parciales: entregas
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// =====================================================================
// MÓDULO 4: DOCUMENTOS ORIGINALES Y TOMOS FÍSICOS
// =====================================================================
app.get('/api/tomos', (req, res) => {
  try {
    const tomos = db.prepare(`
      SELECT 
        t.*,
        COUNT(p.id) as total_pedidos,
        COUNT(DISTINCT p.cliente_id) as total_clientes
      FROM tomo t
      LEFT JOIN pedido p ON p.tomo_id = t.id
      GROUP BY t.id
      ORDER BY t.ano DESC, t.id ASC
    `).all();

    res.json({ success: true, data: tomos });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/tomos/:id/descargar', (req, res) => {
  try {
    const tomo = db.prepare('SELECT * FROM tomo WHERE id = ?').get(req.params.id);
    if (!tomo || !tomo.nombre_archivo_pdf) {
      return res.status(404).json({ success: false, message: 'Tomo o archivo no encontrado' });
    }

    const fullPath = path.isAbsolute(tomo.ruta_pdf)
      ? tomo.ruta_pdf
      : path.join(__dirname, '..', tomo.ruta_pdf || path.join('DOCUMENTOS', tomo.nombre_archivo_pdf));

    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ success: false, message: 'Archivo físico no hallado en el disco' });
    }

    res.download(fullPath, tomo.nombre_archivo_pdf);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/tomos/:id/preview', (req, res) => {
  try {
    const tomo = db.prepare('SELECT * FROM tomo WHERE id = ?').get(req.params.id);
    if (!tomo || !tomo.nombre_archivo_pdf) {
      return res.status(404).json({ success: false, message: 'Tomo no encontrado' });
    }

    const fullPath = path.isAbsolute(tomo.ruta_pdf)
      ? tomo.ruta_pdf
      : path.join(__dirname, '..', tomo.ruta_pdf || path.join('DOCUMENTOS', tomo.nombre_archivo_pdf));

    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ success: false, message: 'Archivo físico no hallado en el disco' });
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${tomo.nombre_archivo_pdf}"`);
    fs.createReadStream(fullPath).pipe(res);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// =====================================================================
// MÓDULO 5: DIGITALIZACIÓN, CARGA DE ARCHIVOS Y OCR
// =====================================================================
app.post('/api/digitalizar/upload', upload.single('archivo'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No se envió ningún archivo' });
    }

    const { tomoTitulo, tomoAno, clienteNombre } = req.body;

    const resultadoOcr = procesarDocumentoOcr({
      filePath: req.file.path,
      originalName: req.file.originalname,
      tomoTitulo,
      tomoAno,
      clienteNombre
    });

    res.json({
      success: true,
      message: 'Archivo procesado con OCR y estructurado en la base de datos con éxito',
      data: resultadoOcr
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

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
    res.status(500).json({ success: false, error: error.message });
  }
});

// =====================================================================
// ASISTENTE RAG (Búsqueda Semántica sobre Chunks y Pedidos)
// =====================================================================
app.post('/api/rag/buscar', (req, res) => {
  try {
    const { query } = req.body;
    if (!query) return res.status(400).json({ success: false, message: 'Query requerida' });

    const terminos = query.toLowerCase().split(/\s+/).filter(t => t.length > 2);

    const allChunks = db.prepare(`
      SELECT 
        rc.*,
        t.titulo as tomo_titulo,
        t.ano as tomo_ano,
        t.nombre_archivo_pdf
      FROM rag_document_chunk rc
      JOIN tomo t ON rc.tomo_id = t.id
    `).all();

    const scored = allChunks.map(c => {
      let score = 0;
      const text = c.contenido_texto.toLowerCase();
      terminos.forEach(t => {
        if (text.includes(t)) score += 3;
      });
      return { ...c, score };
    }).filter(c => c.score > 0).sort((a,b) => b.score - a.score).slice(0, 5);

    let sintesis = '';
    if (scored.length > 0) {
      sintesis = `Se encontraron coincidencias verificadas en los Tomos y Expedientes de la Sucursal Guayana:\n\n` +
        scored.map(sc => `• Tomo: "${sc.tomo_titulo}" (${sc.tomo_ano}) | Archivo: ${sc.nombre_archivo_pdf}\n  ${sc.contenido_texto.slice(0, 220)}...`).join('\n\n');
    } else {
      sintesis = `No se hallaron coincidencias exactas para "${query}". Intente buscar por Tomo (ej: Pedidos Pendientes por Despachar 2018), Cliente (ej: Orinoco Iron, Bauxilum) o Código (ej: MM-11117001300).`;
    }

    res.json({
      success: true,
      query,
      respuesta_rag: sintesis,
      fuentes: scored
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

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
