const express = require('express');
const cors = require('cors');
const path = require('node:path');
const fs = require('node:fs');
const { execFile } = require('node:child_process');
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
app.use(express.json({ limit: '10mb' }));

// Servir archivos estáticos de documentos y uploads
app.use('/archivos', express.static(DOCS_DIR));
app.use('/uploads', express.static(UPLOADS_DIR));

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
    const totalOrdenes = db.prepare('SELECT COUNT(*) as cnt FROM orden_compra').get().cnt;
    const totalClientes = db.prepare('SELECT COUNT(DISTINCT cliente_nombre) as cnt FROM orden_compra').get().cnt;
    const totalItems = db.prepare('SELECT COUNT(*) as cnt FROM orden_compra_item').get().cnt;
    const totalTomos = db.prepare('SELECT COUNT(*) as cnt FROM tomo').get().cnt;
    const montoTotalAcumulado = db.prepare('SELECT COALESCE(SUM(monto_total), 0) as total FROM orden_compra').get().total;

    // Desglose de estados de órdenes de compra
    const estados = db.prepare(`
      SELECT 
        estado_despacho, 
        COUNT(*) as cantidad, 
        COALESCE(SUM(monto_total), 0) as monto_acumulado
      FROM orden_compra
      GROUP BY estado_despacho
    `).all();

    // Top clientes por volumen de órdenes
    const topClientes = db.prepare(`
      SELECT 
        cliente_nombre as nombre_normalizado,
        COALESCE(cliente_rif, 'S/R') as rif,
        COUNT(id) as pedidos_totales,
        COALESCE(SUM(monto_total), 0) as monto_total
      FROM orden_compra
      GROUP BY cliente_nombre
      ORDER BY pedidos_totales DESC, monto_total DESC
      LIMIT 6
    `).all();

    // Distribución por moneda
    const porMoneda = db.prepare(`
      SELECT 
        moneda,
        COUNT(*) as cantidad,
        COALESCE(SUM(monto_total), 0) as total
      FROM orden_compra
      GROUP BY moneda
    `).all();

    // Últimas órdenes de compra
    const ultimasOrdenes = db.prepare(`
      SELECT 
        oc.id,
        oc.numero_orden_compra,
        oc.numero_pedido_interno,
        oc.cliente_nombre,
        oc.proveedor_nombre,
        oc.fecha_emision,
        oc.moneda,
        oc.monto_total,
        oc.estado_despacho,
        COUNT(oci.id) as total_items
      FROM orden_compra oc
      LEFT JOIN orden_compra_item oci ON oci.orden_compra_id = oc.id
      GROUP BY oc.id
      ORDER BY oc.fecha_emision DESC, oc.id DESC
      LIMIT 5
    `).all();

    res.json({
      success: true,
      data: {
        kpis: {
          total_pedidos: totalOrdenes,
          total_clientes: totalClientes,
          total_renglones_articulos: totalItems,
          monto_total_acumulado: montoTotalAcumulado,
          total_tomos: totalTomos
        },
        estados_despacho: estados,
        top_clientes: topClientes,
        por_moneda: porMoneda,
        ultimas_ordenes: ultimasOrdenes,
        tomos: []
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// =====================================================================
// MÓDULO CRUD: ÓRDENES DE COMPRA (COMPLETO)
// =====================================================================

// 0. OCR Offline para extracción automática de datos desde una o múltiples imágenes
app.post('/api/ordenes/ocr-extraer', upload.array('imagenes_orden', 25), (req, res) => {
  try {
    const newFiles = req.files || (req.file ? [req.file] : []);

    let prevFilesMeta = [];
    if (req.body && req.body.imagenes_previas) {
      try {
        const parsedPrev = JSON.parse(req.body.imagenes_previas);
        if (Array.isArray(parsedPrev)) {
          for (const img of parsedPrev) {
            const nombreArchivo = path.basename(String(img?.nombre_archivo || (img?.ruta_imagen || '').split('/').pop() || ''));
            if (!nombreArchivo) continue;
            const fullPath = path.join(UPLOADS_DIR, nombreArchivo);
            if (fs.existsSync(fullPath)) {
              prevFilesMeta.push({
                path: fullPath,
                nombre_original: img?.nombre_original || nombreArchivo,
                nombre_archivo: nombreArchivo,
                ruta_imagen: `/uploads/${nombreArchivo}`
              });
            }
          }
        }
      } catch (_) {}
    }

    const newFilesMeta = newFiles.map(f => ({
      path: f.path,
      nombre_original: f.originalname,
      nombre_archivo: f.filename,
      ruta_imagen: `/uploads/${f.filename}`
    }));

    const seenNames = new Set();
    const allFilesMeta = [...prevFilesMeta, ...newFilesMeta].filter(item => {
      if (seenNames.has(item.nombre_archivo)) return false;
      seenNames.add(item.nombre_archivo);
      return true;
    });

    if (allFilesMeta.length === 0) {
      return res.status(400).json({ success: false, error: 'No se subieron imágenes' });
    }

    const imagePaths = allFilesMeta.map(f => f.path);
    const pythonScript = path.join(__dirname, 'services', 'paddle_extractor.py');

    execFile('python', [pythonScript, ...imagePaths], { maxBuffer: 30 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        console.error('Error ejecutando OCR Python:', err, stderr);
        return res.status(500).json({ success: false, error: 'Error al procesar OCR con RapidOCR/PaddleOCR' });
      }

      try {
        const result = JSON.parse(stdout);
        const archivos = allFilesMeta.map((f, i) => ({
          numero_pagina: i + 1,
          nombre_original: f.nombre_original,
          nombre_archivo: f.nombre_archivo,
          ruta_imagen: f.ruta_imagen
        }));

        res.json({
          success: true,
          datos: result.datos || {},
          lineas_detectadas: result.lineas_detectadas || 0,
          paginas_procesadas: archivos.length,
          archivos,
          archivo: archivos[0] || null
        });
      } catch (parseError) {
        console.error('Error parseando JSON de Python OCR:', parseError, stdout);
        res.status(500).json({ success: false, error: 'Respuesta inválida del extractor OCR' });
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 1. Listar órdenes con filtros y búsqueda avanzada
app.get('/api/ordenes', (req, res) => {
  try {
    const {
      q,
      estado,
      cliente,
      proveedor,
      analista,
      moneda,
      tomo_id,
      tipo_documento,
      ano,
      fecha_desde,
      fecha_hasta,
      monto_min,
      monto_max,
      con_fotos,
      sort,
      dir
    } = req.query;

    let sql = `
      SELECT 
        oc.*,
        t.titulo as tomo_titulo,
        t.ano as tomo_ano,
        COUNT(DISTINCT oci.id) as total_items,
        COALESCE(SUM(oci.cantidad), 0) as total_unidades_ordenadas,
        COALESCE((SELECT SUM(oce.cantidad_entregada) FROM orden_compra_entrega oce WHERE oce.orden_compra_id = oc.id), 0) as total_unidades_entregadas,
        (SELECT COUNT(*) FROM orden_compra_imagen ocim WHERE ocim.orden_compra_id = oc.id) as total_paginas_adjuntas,
        (SELECT oci2.denominacion FROM orden_compra_item oci2 WHERE oci2.orden_compra_id = oc.id ORDER BY oci2.id ASC LIMIT 1) as primer_item,
        GROUP_CONCAT(DISTINCT oci.denominacion) as materiales_nombres,
        GROUP_CONCAT(DISTINCT oci.codigo_mamusa) as codigos_mamusa,
        GROUP_CONCAT(DISTINCT oci.codigo_material_cliente) as codigos_cliente,
        GROUP_CONCAT(DISTINCT oci.num_parte1) as numeros_parte,
        GROUP_CONCAT(DISTINCT oci.num_parte2) as numeros_parte_alt,
        GROUP_CONCAT(DISTINCT oci.material) as materiales_tipo,
        (SELECT GROUP_CONCAT(DISTINCT oce.numero_factura) FROM orden_compra_entrega oce WHERE oce.orden_compra_id = oc.id) as facturas_entregas
      FROM orden_compra oc
      LEFT JOIN tomo t ON t.id = oc.tomo_id
      LEFT JOIN orden_compra_item oci ON oci.orden_compra_id = oc.id
      WHERE 1=1
    `;
    const params = [];

    if (q) {
      sql += ` AND (
        oc.numero_orden_compra LIKE ? OR 
        oc.numero_pedido_interno LIKE ? OR 
        oc.cliente_nombre LIKE ? OR 
        oc.cliente_rif LIKE ? OR 
        oc.cliente_analista_compras LIKE ? OR
        oc.proveedor_nombre LIKE ? OR 
        oc.proveedor_responsable LIKE ? OR
        oc.nuestra_referencia LIKE ? OR
        oc.lugar_entrega LIKE ? OR
        oc.observaciones LIKE ? OR
        oc.notas_manuscritas LIKE ? OR
        t.titulo LIKE ? OR
        EXISTS (
          SELECT 1 FROM orden_compra_item oci_s
          WHERE oci_s.orden_compra_id = oc.id AND (
            oci_s.denominacion LIKE ? OR
            oci_s.codigo_mamusa LIKE ? OR
            oci_s.codigo_material_cliente LIKE ? OR
            oci_s.num_parte1 LIKE ? OR
            oci_s.num_parte2 LIKE ? OR
            oci_s.material LIKE ?
          )
        )
      )`;
      const search = `%${q}%`;
      for (let i = 0; i < 18; i += 1) params.push(search);
    }

    if (estado) {
      sql += ` AND oc.estado_despacho = ?`;
      params.push(estado);
    }

    if (cliente) {
      sql += ` AND oc.cliente_nombre LIKE ?`;
      params.push(`%${cliente}%`);
    }

    if (proveedor) {
      if (proveedor === 'SIN_PROVEEDOR') {
        sql += ` AND (oc.proveedor_nombre IS NULL OR TRIM(oc.proveedor_nombre) = '')`;
      } else {
        sql += ` AND oc.proveedor_nombre LIKE ?`;
        params.push(`%${proveedor}%`);
      }
    }

    if (analista) {
      sql += ` AND oc.cliente_analista_compras LIKE ?`;
      params.push(`%${analista}%`);
    }

    if (moneda) {
      sql += ` AND oc.moneda = ?`;
      params.push(moneda);
    }

    if (tomo_id) {
      if (tomo_id === 'SIN_TOMO') {
        sql += ` AND oc.tomo_id IS NULL`;
      } else {
        sql += ` AND oc.tomo_id = ?`;
        params.push(tomo_id);
      }
    }

    if (tipo_documento) {
      sql += ` AND oc.tipo_documento = ?`;
      params.push(tipo_documento);
    }

    if (ano) {
      sql += ` AND substr(oc.fecha_emision, 1, 4) = ?`;
      params.push(String(ano));
    }

    if (fecha_desde) {
      sql += ` AND oc.fecha_emision >= ?`;
      params.push(fecha_desde);
    }

    if (fecha_hasta) {
      sql += ` AND oc.fecha_emision <= ?`;
      params.push(fecha_hasta);
    }

    if (monto_min !== undefined && monto_min !== '') {
      sql += ` AND COALESCE(oc.monto_total, 0) >= ?`;
      params.push(Number(monto_min));
    }

    if (monto_max !== undefined && monto_max !== '') {
      sql += ` AND COALESCE(oc.monto_total, 0) <= ?`;
      params.push(Number(monto_max));
    }

    if (con_fotos === 'con') {
      sql += ` AND (oc.ruta_imagen_adjunta IS NOT NULL AND TRIM(oc.ruta_imagen_adjunta) != '')`;
    } else if (con_fotos === 'sin') {
      sql += ` AND (oc.ruta_imagen_adjunta IS NULL OR TRIM(oc.ruta_imagen_adjunta) = '')`;
    } else if (con_fotos === 'multi') {
      sql += ` AND (SELECT COUNT(*) FROM orden_compra_imagen ocim WHERE ocim.orden_compra_id = oc.id) > 1`;
    }

    const sortDir = String(dir).toLowerCase() === 'asc' ? 'ASC' : 'DESC';
    const sortMap = {
      fecha_emision: `oc.fecha_emision ${sortDir}, oc.id ${sortDir}`,
      fecha_entrega_limite: `CASE WHEN oc.fecha_entrega_limite IS NULL OR TRIM(oc.fecha_entrega_limite) = '' THEN 1 ELSE 0 END ASC, oc.fecha_entrega_limite ${sortDir}, oc.id DESC`,
      numero_orden_compra: `oc.numero_orden_compra ${sortDir}, oc.id ${sortDir}`,
      cliente_nombre: `oc.cliente_nombre ${sortDir}, oc.fecha_emision DESC`,
      proveedor_nombre: `COALESCE(oc.proveedor_nombre, '') ${sortDir}, oc.fecha_emision DESC`,
      monto_total: `COALESCE(oc.monto_total, 0) ${sortDir}, oc.id DESC`,
      total_items: `total_items ${sortDir}, oc.id DESC`,
      total_unidades_ordenadas: `total_unidades_ordenadas ${sortDir}, oc.id DESC`,
      estado_despacho: `oc.estado_despacho ${sortDir}, oc.fecha_emision DESC`,
      total_paginas_adjuntas: `total_paginas_adjuntas ${sortDir}, oc.id DESC`,
      id: `oc.id ${sortDir}`
    };
    const orderBy = sortMap[sort] || 'oc.fecha_emision DESC, oc.id DESC';

    sql += ` GROUP BY oc.id ORDER BY ${orderBy}`;

    const ordenes = db.prepare(sql).all(...params);

    const data = ordenes.map(o => ({
      ...o,
      saldo_pendiente_unidades: Math.max(0, o.total_unidades_ordenadas - o.total_unidades_entregadas)
    }));

    res.json({ success: true, count: data.length, data });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 1b. Cambio masivo de estado de entrega para selección múltiple
app.patch('/api/ordenes/estado-lote', (req, res) => {
  try {
    const { ids, estado_despacho } = req.body || {};
    const estadosPermitidos = new Set(['PENDIENTE_DESPACHAR', 'PARCIAL', 'DESPACHADO']);
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, error: 'Debe seleccionar al menos una orden' });
    }
    if (!estadosPermitidos.has(estado_despacho)) {
      return res.status(400).json({ success: false, error: 'Estado de despacho inválido' });
    }

    const numericIds = ids.map(Number).filter(n => Number.isInteger(n) && n > 0);
    if (numericIds.length === 0) {
      return res.status(400).json({ success: false, error: 'IDs de órdenes inválidos' });
    }

    const stmt = db.prepare('UPDATE orden_compra SET estado_despacho = ?, actualizado_en = CURRENT_TIMESTAMP WHERE id = ?');
    let updated = 0;
    db.exec('BEGIN');
    try {
      for (const ordenId of numericIds) {
        const r = stmt.run(estado_despacho, ordenId);
        updated += r.changes;
      }
      db.exec('COMMIT');
    } catch (txErr) {
      db.exec('ROLLBACK');
      throw txErr;
    }

    res.json({ success: true, updated, estado_despacho });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 2. Obtener una orden de compra por ID con items y entregas
app.get('/api/ordenes/:id', (req, res) => {
  try {
    const { id } = req.params;
    const orden = db.prepare(`
      SELECT oc.*, t.titulo as tomo_titulo, t.ano as tomo_ano
      FROM orden_compra oc
      LEFT JOIN tomo t ON t.id = oc.tomo_id
      WHERE oc.id = ?
    `).get(id);

    if (!orden) {
      return res.status(404).json({ success: false, error: 'Orden de compra no encontrada' });
    }

    const rawItems = db.prepare('SELECT * FROM orden_compra_item WHERE orden_compra_id = ? ORDER BY id ASC').all(id);
    const items = rawItems.map(it => {
      let equivalencias = [];
      if (it.equivalencias_json) {
        try {
          equivalencias = JSON.parse(it.equivalencias_json);
        } catch {
          equivalencias = [];
        }
      }
      if (!Array.isArray(equivalencias) || equivalencias.length === 0) {
        if (it.fabricante1 || it.nombre_eq_fab1 || it.num_parte1) {
          equivalencias.push({
            fabricante: it.fabricante1 || '',
            nombre_eq_fab: it.nombre_eq_fab1 || '',
            num_parte: it.num_parte1 || '',
            espesor: it.espesor || ''
          });
        }
        if (it.fabricante2 || it.nombre_eq_fab2 || it.num_parte2) {
          equivalencias.push({
            fabricante: it.fabricante2 || '',
            nombre_eq_fab: it.nombre_eq_fab2 || '',
            num_parte: it.num_parte2 || '',
            espesor: ''
          });
        }
      }
      return { ...it, equivalencias };
    });
    const entregas = db.prepare('SELECT * FROM orden_compra_entrega WHERE orden_compra_id = ? ORDER BY fecha_entrega ASC, id ASC').all(id);
    let imagenes = db.prepare('SELECT * FROM orden_compra_imagen WHERE orden_compra_id = ? ORDER BY numero_pagina ASC, id ASC').all(id);

    if (imagenes.length === 0 && orden.ruta_imagen_adjunta) {
      imagenes = [{
        id: 0,
        orden_compra_id: orden.id,
        numero_pagina: 1,
        ruta_imagen: orden.ruta_imagen_adjunta,
        nombre_archivo: orden.nombre_archivo_adjunto || 'escaneo_pagina_1.jpg'
      }];
    }

    const totalUnidades = items.reduce((sum, it) => sum + (Number(it.cantidad) || 0), 0);
    const totalEntregado = entregas.reduce((sum, en) => sum + (Number(en.cantidad_entregada) || 0), 0);

    res.json({
      success: true,
      data: {
        ...orden,
        items,
        entregas,
        imagenes,
        total_unidades_ordenadas: totalUnidades,
        total_unidades_entregadas: totalEntregado,
        saldo_pendiente_unidades: Math.max(0, totalUnidades - totalEntregado)
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

function insertOrdenItems(ordenId, items) {
  if (!Array.isArray(items) || items.length === 0) return;
  const insertItem = db.prepare(`
    INSERT INTO orden_compra_item (
      orden_compra_id, posicion, codigo_material_cliente, codigo_mamusa, denominacion,
      fabricante1, nombre_eq_fab1, num_parte1, espesor, ancho, largo, diametro, temperatura, presion,
      tipo_empacadura, material, fabricante2, nombre_eq_fab2, num_parte2,
      equivalencias_json, especificaciones_tecnicas, cantidad, unidad, precio_unitario, total_linea
    ) VALUES (
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?
    )
  `);

  items.forEach((it, idx) => {
    const pos = it.posicion || String((idx + 1) * 10).padStart(5, '0');
    const ctd = Number(it.cantidad) || 1;
    const pu = Number(it.precio_unitario) || 0;
    const tl = it.total_linea !== undefined ? Number(it.total_linea) : (ctd * pu);

    const eqs = Array.isArray(it.equivalencias) ? it.equivalencias : [];
    const fab1 = it.fabricante1 || eqs[0]?.fabricante || null;
    const nomEq1 = it.nombre_eq_fab1 || eqs[0]?.nombre_eq_fab || null;
    const np1 = it.num_parte1 || eqs[0]?.num_parte || null;
    const fab2 = it.fabricante2 || eqs[1]?.fabricante || null;
    const nomEq2 = it.nombre_eq_fab2 || eqs[1]?.nombre_eq_fab || null;
    const np2 = it.num_parte2 || eqs[1]?.num_parte || null;

    insertItem.run(
      ordenId,
      pos,
      it.codigo_material_cliente || null,
      it.codigo_mamusa || null,
      it.denominacion || 'Artículo sin descripción',
      fab1,
      nomEq1,
      np1,
      it.espesor || null,
      it.ancho || null,
      it.largo || null,
      it.diametro || null,
      it.temperatura || null,
      it.presion || null,
      it.tipo_empacadura || null,
      it.material || null,
      fab2,
      nomEq2,
      np2,
      eqs.length > 0 ? JSON.stringify(eqs) : null,
      it.especificaciones_tecnicas || null,
      ctd,
      it.unidad || 'c/u',
      pu,
      tl
    );
  });
}

function syncOrdenImages(ordenId, imagenes, replaceExisting = true) {
  if (replaceExisting) {
    db.prepare('DELETE FROM orden_compra_imagen WHERE orden_compra_id = ?').run(ordenId);
  }
  if (!Array.isArray(imagenes) || imagenes.length === 0) return;
  const insertImagen = db.prepare(`
    INSERT INTO orden_compra_imagen (
      orden_compra_id, numero_pagina, ruta_imagen, nombre_archivo
    ) VALUES (?, ?, ?, ?)
  `);
  imagenes.forEach((img, idx) => {
    insertImagen.run(
      ordenId,
      img.numero_pagina || (idx + 1),
      img.ruta_imagen,
      img.nombre_archivo || `pagina_${idx + 1}`
    );
  });
}

function createOrdenRecord(payload) {
  const {
    tomo_id = null,
    tipo_documento = 'ORDEN_COMPRA',
    numero_orden_compra,
    numero_pedido_interno,
    fecha_emision,
    nuestra_referencia,
    pagina_actual = 1,
    paginas_totales = 1,
    codigo_formulario = '',
    cliente_nombre,
    cliente_rif,
    cliente_nit,
    cliente_direccion_fiscal,
    cliente_direccion_entrega,
    cliente_analista_compras,
    cliente_departamento,
    cliente_telefono,
    cliente_fax,
    cliente_email,
    proveedor_nombre = '',
    proveedor_rif = '',
    proveedor_nit = '',
    proveedor_codigo_sector = '',
    proveedor_direccion,
    proveedor_responsable,
    proveedor_telefono,
    proveedor_email,
    lugar_entrega,
    fecha_entrega_limite,
    condiciones_pago,
    moneda = 'Bs.',
    transporte_flete = '',
    finalidad,
    estado_despacho = 'PENDIENTE_DESPACHAR',
    subtotal,
    alicuota_iva = 0,
    monto_iva,
    monto_total,
    aprobado_por,
    fecha_aprobacion,
    firma_aprobado = 0,
    recibido_por,
    fecha_recepcion,
    firma_recibido = 0,
    notas_manuscritas,
    observaciones,
    ruta_imagen_adjunta,
    nombre_archivo_adjunto,
    imagenes = [],
    items = [],
    entregas = []
  } = payload;

  let portadaRuta = ruta_imagen_adjunta;
  let portadaNombre = nombre_archivo_adjunto;
  if (!portadaRuta && Array.isArray(imagenes) && imagenes.length > 0) {
    portadaRuta = imagenes[0].ruta_imagen;
    portadaNombre = imagenes[0].nombre_archivo;
  }

  let calcSubtotal = Number(subtotal);
  if (!calcSubtotal && items.length > 0) {
    calcSubtotal = items.reduce((sum, it) => sum + ((Number(it.cantidad) || 0) * (Number(it.precio_unitario) || 0)), 0);
  }
  calcSubtotal = calcSubtotal || 0;

  const alic = Number(alicuota_iva) || 0;
  const calcIva = monto_iva !== undefined ? Number(monto_iva) : (calcSubtotal * alic / 100);
  const calcTotal = monto_total !== undefined ? Number(monto_total) : (calcSubtotal + calcIva);

  const insertOC = db.prepare(`
    INSERT INTO orden_compra (
      tomo_id, tipo_documento, numero_orden_compra, numero_pedido_interno, fecha_emision, nuestra_referencia,
      pagina_actual, paginas_totales, codigo_formulario,
      cliente_nombre, cliente_rif, cliente_nit, cliente_direccion_fiscal, cliente_direccion_entrega,
      cliente_analista_compras, cliente_departamento, cliente_telefono, cliente_fax, cliente_email,
      proveedor_nombre, proveedor_rif, proveedor_nit, proveedor_codigo_sector, proveedor_direccion,
      proveedor_responsable, proveedor_telefono, proveedor_email,
      lugar_entrega, fecha_entrega_limite, condiciones_pago, moneda, transporte_flete, finalidad, estado_despacho,
      subtotal, alicuota_iva, monto_iva, monto_total,
      aprobado_por, fecha_aprobacion, firma_aprobado, recibido_por, fecha_recepcion, firma_recibido,
      notas_manuscritas, observaciones, ruta_imagen_adjunta, nombre_archivo_adjunto
    ) VALUES (
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?
    )
  `);

  const result = insertOC.run(
    tomo_id || null,
    tipo_documento,
    numero_orden_compra.trim(),
    numero_pedido_interno || null,
    fecha_emision,
    nuestra_referencia || null,
    Number(pagina_actual) || 1,
    Number(paginas_totales) || 1,
    codigo_formulario || null,
    cliente_nombre.trim(),
    cliente_rif || null,
    cliente_nit || null,
    cliente_direccion_fiscal || null,
    cliente_direccion_entrega || null,
    cliente_analista_compras || null,
    cliente_departamento || null,
    cliente_telefono || null,
    cliente_fax || null,
    cliente_email || null,
    proveedor_nombre || null,
    proveedor_rif || null,
    proveedor_nit || null,
    proveedor_codigo_sector || null,
    proveedor_direccion || null,
    proveedor_responsable || null,
    proveedor_telefono || null,
    proveedor_email || null,
    lugar_entrega || null,
    fecha_entrega_limite || null,
    condiciones_pago || null,
    moneda || 'Bs.',
    transporte_flete || 'PROVEEDOR',
    finalidad || null,
    estado_despacho || 'PENDIENTE_DESPACHAR',
    calcSubtotal,
    alic,
    calcIva,
    calcTotal,
    aprobado_por || null,
    fecha_aprobacion || null,
    firma_aprobado ? 1 : 0,
    recibido_por || null,
    fecha_recepcion || null,
    firma_recibido ? 1 : 0,
    notas_manuscritas || null,
    observaciones || null,
    portadaRuta || null,
    portadaNombre || null
  );

  const ordenId = result.lastInsertRowid;
  syncOrdenImages(ordenId, imagenes, false);
  insertOrdenItems(ordenId, items);

  if (Array.isArray(entregas) && entregas.length > 0) {
    const insertEntrega = db.prepare(`
      INSERT INTO orden_compra_entrega (
        orden_compra_id, cantidad_entregada, numero_factura, fecha_entrega, observaciones
      ) VALUES (?, ?, ?, ?, ?)
    `);
    entregas.forEach(en => {
      insertEntrega.run(
        ordenId,
        Number(en.cantidad_entregada) || 0,
        en.numero_factura || null,
        en.fecha_entrega || null,
        en.observaciones || null
      );
    });
  }

  return ordenId;
}

// 3. Crear una nueva orden de compra con todos sus campos
app.post('/api/ordenes', (req, res) => {
  try {
    const { numero_orden_compra, cliente_nombre, fecha_emision } = req.body;
    if (!numero_orden_compra || !cliente_nombre || !fecha_emision) {
      return res.status(400).json({
        success: false,
        error: 'Los campos numero_orden_compra, cliente_nombre y fecha_emision son obligatorios'
      });
    }

    const ordenId = createOrdenRecord(req.body);

    res.status(201).json({
      success: true,
      message: 'Orden de compra creada exitosamente',
      data: { id: ordenId, numero_orden_compra }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 4. Actualizar una orden de compra existente
app.put('/api/ordenes/:id', (req, res) => {
  try {
    const { id } = req.params;
    const existente = db.prepare('SELECT * FROM orden_compra WHERE id = ?').get(id);
    if (!existente) {
      return res.status(404).json({ success: false, error: 'Orden de compra no encontrada' });
    }

    const {
      tipo_documento = existente.tipo_documento,
      numero_orden_compra = existente.numero_orden_compra,
      numero_pedido_interno = existente.numero_pedido_interno,
      fecha_emision = existente.fecha_emision,
      nuestra_referencia = existente.nuestra_referencia,
      pagina_actual = existente.pagina_actual,
      paginas_totales = existente.paginas_totales,
      codigo_formulario = existente.codigo_formulario,
      cliente_nombre = existente.cliente_nombre,
      cliente_rif = existente.cliente_rif,
      cliente_nit = existente.cliente_nit,
      cliente_direccion_fiscal = existente.cliente_direccion_fiscal,
      cliente_direccion_entrega = existente.cliente_direccion_entrega,
      cliente_analista_compras = existente.cliente_analista_compras,
      cliente_departamento = existente.cliente_departamento,
      cliente_telefono = existente.cliente_telefono,
      cliente_fax = existente.cliente_fax,
      cliente_email = existente.cliente_email,
      proveedor_nombre = existente.proveedor_nombre,
      proveedor_rif = existente.proveedor_rif,
      proveedor_nit = existente.proveedor_nit,
      proveedor_codigo_sector = existente.proveedor_codigo_sector,
      proveedor_direccion = existente.proveedor_direccion,
      proveedor_responsable = existente.proveedor_responsable,
      proveedor_telefono = existente.proveedor_telefono,
      proveedor_email = existente.proveedor_email,
      lugar_entrega = existente.lugar_entrega,
      fecha_entrega_limite = existente.fecha_entrega_limite,
      condiciones_pago = existente.condiciones_pago,
      moneda = existente.moneda,
      transporte_flete = existente.transporte_flete,
      finalidad = existente.finalidad,
      estado_despacho = existente.estado_despacho,
      subtotal,
      alicuota_iva,
      monto_iva,
      monto_total,
      aprobado_por = existente.aprobado_por,
      fecha_aprobacion = existente.fecha_aprobacion,
      firma_aprobado = existente.firma_aprobado,
      recibido_por = existente.recibido_por,
      fecha_recepcion = existente.fecha_recepcion,
      firma_recibido = existente.firma_recibido,
      notas_manuscritas = existente.notas_manuscritas,
      observaciones = existente.observaciones,
      ruta_imagen_adjunta = existente.ruta_imagen_adjunta,
      nombre_archivo_adjunto = existente.nombre_archivo_adjunto,
      imagenes,
      items,
      entregas
    } = req.body;

    let calcSubtotal = subtotal !== undefined ? Number(subtotal) : existente.subtotal;
    if (items && Array.isArray(items)) {
      calcSubtotal = items.reduce((sum, it) => sum + ((Number(it.cantidad) || 0) * (Number(it.precio_unitario) || 0)), 0);
    }
    const alic = alicuota_iva !== undefined ? Number(alicuota_iva) : existente.alicuota_iva;
    const calcIva = monto_iva !== undefined ? Number(monto_iva) : (calcSubtotal * alic / 100);
    const calcTotal = monto_total !== undefined ? Number(monto_total) : (calcSubtotal + calcIva);

    let portadaRuta = ruta_imagen_adjunta;
    let portadaNombre = nombre_archivo_adjunto;
    if (Array.isArray(imagenes) && imagenes.length > 0) {
      portadaRuta = imagenes[0].ruta_imagen;
      portadaNombre = imagenes[0].nombre_archivo;
    }

    const updateOC = db.prepare(`
      UPDATE orden_compra SET
        tipo_documento = ?,
        numero_orden_compra = ?,
        numero_pedido_interno = ?,
        fecha_emision = ?,
        nuestra_referencia = ?,
        pagina_actual = ?,
        paginas_totales = ?,
        codigo_formulario = ?,
        cliente_nombre = ?,
        cliente_rif = ?,
        cliente_nit = ?,
        cliente_direccion_fiscal = ?,
        cliente_direccion_entrega = ?,
        cliente_analista_compras = ?,
        cliente_departamento = ?,
        cliente_telefono = ?,
        cliente_fax = ?,
        cliente_email = ?,
        proveedor_nombre = ?,
        proveedor_rif = ?,
        proveedor_nit = ?,
        proveedor_codigo_sector = ?,
        proveedor_direccion = ?,
        proveedor_responsable = ?,
        proveedor_telefono = ?,
        proveedor_email = ?,
        lugar_entrega = ?,
        fecha_entrega_limite = ?,
        condiciones_pago = ?,
        moneda = ?,
        transporte_flete = ?,
        finalidad = ?,
        estado_despacho = ?,
        subtotal = ?,
        alicuota_iva = ?,
        monto_iva = ?,
        monto_total = ?,
        aprobado_por = ?,
        fecha_aprobacion = ?,
        firma_aprobado = ?,
        recibido_por = ?,
        fecha_recepcion = ?,
        firma_recibido = ?,
        notas_manuscritas = ?,
        observaciones = ?,
        ruta_imagen_adjunta = ?,
        nombre_archivo_adjunto = ?,
        actualizado_en = CURRENT_TIMESTAMP
      WHERE id = ?
    `);

    updateOC.run(
      tipo_documento ?? null,
      numero_orden_compra ?? null,
      numero_pedido_interno ?? null,
      fecha_emision ?? null,
      nuestra_referencia ?? null,
      pagina_actual ?? 1,
      paginas_totales ?? 1,
      codigo_formulario ?? null,
      cliente_nombre ?? null,
      cliente_rif ?? null,
      cliente_nit ?? null,
      cliente_direccion_fiscal ?? null,
      cliente_direccion_entrega ?? null,
      cliente_analista_compras ?? null,
      cliente_departamento ?? null,
      cliente_telefono ?? null,
      cliente_fax ?? null,
      cliente_email ?? null,
      proveedor_nombre ?? null,
      proveedor_rif ?? null,
      proveedor_nit ?? null,
      proveedor_codigo_sector ?? null,
      proveedor_direccion ?? null,
      proveedor_responsable ?? null,
      proveedor_telefono ?? null,
      proveedor_email ?? null,
      lugar_entrega ?? null,
      fecha_entrega_limite ?? null,
      condiciones_pago ?? null,
      moneda ?? 'Bs.',
      transporte_flete ?? null,
      finalidad ?? null,
      estado_despacho ?? 'PENDIENTE_DESPACHAR',
      calcSubtotal ?? 0,
      alic ?? 0,
      calcIva ?? 0,
      calcTotal ?? 0,
      aprobado_por ?? null,
      fecha_aprobacion ?? null,
      firma_aprobado ? 1 : 0,
      recibido_por ?? null,
      fecha_recepcion ?? null,
      firma_recibido ? 1 : 0,
      notas_manuscritas ?? null,
      observaciones ?? null,
      portadaRuta ?? null,
      portadaNombre ?? null,
      id
    );

    // Si se enviaron items, reemplazar items
    if (Array.isArray(items)) {
      db.prepare('DELETE FROM orden_compra_item WHERE orden_compra_id = ?').run(id);
      insertOrdenItems(id, items);
    }

    // Si se enviaron entregas, sincronizar
    if (Array.isArray(entregas)) {
      db.prepare('DELETE FROM orden_compra_entrega WHERE orden_compra_id = ?').run(id);
      const insertEntrega = db.prepare(`
        INSERT INTO orden_compra_entrega (
          orden_compra_id, cantidad_entregada, numero_factura, fecha_entrega, observaciones
        ) VALUES (?, ?, ?, ?, ?)
      `);
      entregas.forEach(en => {
        insertEntrega.run(
          id, Number(en.cantidad_entregada) || 0, en.numero_factura || null,
          en.fecha_entrega || null, en.observaciones || null
        );
      });
    }

    // Si se enviaron imágenes / páginas, sincronizar
    if (Array.isArray(imagenes)) {
      syncOrdenImages(id, imagenes, true);
    }

    res.json({ success: true, message: 'Orden de compra actualizada exitosamente' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 5. Eliminar orden de compra
app.delete('/api/ordenes/:id', (req, res) => {
  try {
    const { id } = req.params;
    db.prepare('DELETE FROM orden_compra_item WHERE orden_compra_id = ?').run(id);
    db.prepare('DELETE FROM orden_compra_entrega WHERE orden_compra_id = ?').run(id);
    db.prepare('DELETE FROM orden_compra_imagen WHERE orden_compra_id = ?').run(id);
    const result = db.prepare('DELETE FROM orden_compra WHERE id = ?').run(id);

    if (result.changes === 0) {
      return res.status(404).json({ success: false, error: 'Orden de compra no encontrada' });
    }

    res.json({ success: true, message: 'Orden de compra eliminada correctamente' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 6. Registrar entrega parcial en una orden
app.post('/api/ordenes/:id/entregas', (req, res) => {
  try {
    const { id } = req.params;
    const { cantidad_entregada, numero_factura, fecha_entrega, observaciones } = req.body;

    if (!cantidad_entregada || Number(cantidad_entregada) <= 0) {
      return res.status(400).json({ success: false, error: 'La cantidad entregada debe ser mayor a 0' });
    }

    db.prepare(`
      INSERT INTO orden_compra_entrega (
        orden_compra_id, cantidad_entregada, numero_factura, fecha_entrega, observaciones
      ) VALUES (?, ?, ?, ?, ?)
    `).run(id, Number(cantidad_entregada), numero_factura || null, fecha_entrega || new Date().toISOString().split('T')[0], observaciones || null);

    // Comprobar totales de entrega y actualizar estado si corresponde
    const totalOrdenado = db.prepare('SELECT COALESCE(SUM(cantidad), 0) as tot FROM orden_compra_item WHERE orden_compra_id = ?').get(id).tot;
    const totalEntregado = db.prepare('SELECT COALESCE(SUM(cantidad_entregada), 0) as tot FROM orden_compra_entrega WHERE orden_compra_id = ?').get(id).tot;

    let nuevoEstado = 'PARCIAL';
    if (totalEntregado >= totalOrdenado && totalOrdenado > 0) {
      nuevoEstado = 'DESPACHADO';
    }
    db.prepare('UPDATE orden_compra SET estado_despacho = ? WHERE id = ?').run(nuevoEstado, id);

    res.status(201).json({
      success: true,
      message: 'Entrega registrada exitosamente',
      data: {
        total_ordenado: totalOrdenado,
        total_entregado: totalEntregado,
        saldo_pendiente: Math.max(0, totalOrdenado - totalEntregado),
        estado_despacho: nuevoEstado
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
// MÓDULO 4: TOMOS Y CARGA MASIVA POR CARPETA / LOTES
// =====================================================================
function mapOcrItemToDb(it, idx) {
  const specs = it.especificaciones_tecnicas || '';
  const eqs = Array.isArray(it.equivalencias) ? it.equivalencias : [];
  const fab1 = it.fabricante1 || eqs[0]?.fabricante || '';
  const np1 = it.num_parte1 || eqs[0]?.num_parte || '';
  const mmMatch = (`${it.denominacion || ''} ${np1}`).match(/\b(MM-[A-Z0-9-]+)\b/i);
  const codigoMamusa = it.codigo_mamusa
    || (mmMatch ? mmMatch[1].toUpperCase() : '')
    || (/mamusa/i.test(fab1) && np1 ? `MM-${np1.split('-')[0].replace(/\D/g, '')}` : '');

  const cant = Number(it.cantidad) || 1;
  const pu = Number(it.precio_unitario) || 0;
  const tl = Number(it.monto_total) || (cant * pu);

  return {
    posicion: String(it.posicion || (idx + 1) * 10).padStart(5, '0'),
    codigo_material_cliente: it.codigo_material || '',
    codigo_mamusa: codigoMamusa,
    denominacion: it.denominacion || 'Material sin descripción',
    fabricante1: fab1,
    nombre_eq_fab1: it.nombre_eq_fab1 || eqs[0]?.nombre_eq_fab || '',
    num_parte1: np1,
    espesor: it.espesor || '',
    ancho: it.ancho || '',
    largo: it.largo || '',
    diametro: it.diametro || '',
    temperatura: it.temperatura || '',
    presion: it.presion || '',
    tipo_empacadura: it.tipo_empacadura || '',
    material: it.material || '',
    fabricante2: it.fabricante2 || eqs[1]?.fabricante || '',
    nombre_eq_fab2: it.nombre_eq_fab2 || eqs[1]?.nombre_eq_fab || '',
    num_parte2: it.num_parte2 || eqs[1]?.num_parte || '',
    equivalencias: eqs,
    especificaciones_tecnicas: specs,
    cantidad: cant,
    unidad: it.unidad_medida || 'c/u',
    precio_unitario: pu,
    total_linea: tl
  };
}

function buildOrderPayloadFromMergedOcr(ext, imagenes, { tomoId, defaultAno, fallbackSeq }) {
  const numOrden = (ext.numero_orden_compra || '').trim() || `SIN-NUM-${tomoId}-${fallbackSeq}`;
  const fechaEmision = (ext.fecha_emision || '').trim() || `${defaultAno || new Date().getFullYear()}-01-01`;
  const clienteNombre = (ext.cliente_nombre || '').trim() || 'Cliente por verificar';

  const mappedItems = Array.isArray(ext.items)
    ? ext.items.map((it, idx) => mapOcrItemToDb(it, idx))
    : [];

  let subtotal = mappedItems.reduce((sum, it) => sum + (Number(it.total_linea) || ((Number(it.cantidad) || 0) * (Number(it.precio_unitario) || 0))), 0);
  if (subtotal === 0 && Number(ext.subtotal) > 0) {
    subtotal = Number(ext.subtotal);
  }
  const hasIva = Number(ext.monto_iva) > 0;
  const alic = hasIva ? (Number(ext.alicuota_iva) || 12) : 0;
  const montoIva = hasIva ? Number(ext.monto_iva) : 0;
  const montoTotal = subtotal + montoIva || Number(ext.monto_total) || subtotal;
  const moneda = ext.moneda === 'USD' ? 'USD' : (ext.moneda === 'Bs.F' ? 'Bs.F' : (ext.moneda === 'Bs' ? 'Bs' : 'Bs.'));

  return {
    tomo_id: tomoId,
    tipo_documento: ext.tipo_documento || 'ORDEN_COMPRA',
    numero_orden_compra: numOrden,
    numero_pedido_interno: ext.numero_pedido_interno || null,
    fecha_emision: fechaEmision,
    nuestra_referencia: ext.nuestra_referencia || null,
    pagina_actual: 1,
    paginas_totales: Math.max(Number(ext.paginas_totales || 1), imagenes.length),
    codigo_formulario: ext.codigo_formulario || null,
    cliente_nombre: clienteNombre,
    cliente_rif: ext.cliente_rif || null,
    cliente_nit: ext.cliente_nit || null,
    cliente_direccion_fiscal: ext.cliente_direccion_fiscal || null,
    cliente_direccion_entrega: ext.cliente_direccion_entrega || ext.lugar_entrega || null,
    cliente_analista_compras: ext.cliente_analista_compras || ext.analista_comprador || null,
    cliente_departamento: ext.cliente_departamento || null,
    cliente_telefono: ext.cliente_telefono || null,
    cliente_fax: ext.cliente_fax || null,
    cliente_email: ext.cliente_email || null,
    proveedor_nombre: ext.proveedor_nombre || null,
    proveedor_rif: ext.proveedor_rif || null,
    proveedor_nit: ext.proveedor_nit || null,
    proveedor_codigo_sector: ext.proveedor_codigo_sector || null,
    proveedor_direccion: ext.proveedor_direccion || null,
    proveedor_responsable: ext.proveedor_responsable || null,
    proveedor_telefono: ext.proveedor_telefono || ext.proveedor_contacto || null,
    proveedor_email: ext.proveedor_email || null,
    lugar_entrega: ext.lugar_entrega || ext.cliente_direccion_entrega || null,
    fecha_entrega_limite: ext.fecha_entrega_acordada || null,
    condiciones_pago: ext.condiciones_pago || null,
    moneda,
    transporte_flete: ext.transporte_flete || null,
    finalidad: ext.finalidad || null,
    estado_despacho: 'PENDIENTE_DESPACHAR',
    subtotal,
    alicuota_iva: alic,
    monto_iva: montoIva,
    monto_total: montoTotal,
    aprobado_por: ext.aprobado_por || null,
    fecha_aprobacion: ext.fecha_aprobacion || null,
    firma_aprobado: ext.firma_aprobado ? 1 : 0,
    recibido_por: ext.recibido_por || null,
    fecha_recepcion: ext.fecha_recepcion || null,
    firma_recibido: ext.firma_recibido ? 1 : 0,
    notas_manuscritas: ext.notas_manuscritas || null,
    observaciones: ext.observaciones || null,
    imagenes,
    items: mappedItems
  };
}

function upsertOcrOrdenInDb(payload) {
  const existing = db.prepare('SELECT id FROM orden_compra WHERE numero_orden_compra = ?').get(payload.numero_orden_compra);
  if (!existing) {
    const id = createOrdenRecord(payload);
    return { id, status: 'created' };
  }

  const portadaRuta = payload.imagenes?.[0]?.ruta_imagen || null;
  const portadaNombre = payload.imagenes?.[0]?.nombre_archivo || null;

  db.prepare(`
    UPDATE orden_compra SET
      tomo_id = ?, tipo_documento = ?, fecha_emision = ?, nuestra_referencia = COALESCE(?, nuestra_referencia),
      paginas_totales = ?, codigo_formulario = COALESCE(?, codigo_formulario),
      cliente_nombre = ?, cliente_rif = COALESCE(?, cliente_rif), cliente_nit = COALESCE(?, cliente_nit),
      cliente_direccion_fiscal = COALESCE(?, cliente_direccion_fiscal),
      cliente_direccion_entrega = COALESCE(?, cliente_direccion_entrega),
      cliente_analista_compras = COALESCE(?, cliente_analista_compras),
      cliente_departamento = COALESCE(?, cliente_departamento),
      cliente_telefono = COALESCE(?, cliente_telefono), cliente_fax = COALESCE(?, cliente_fax),
      cliente_email = COALESCE(?, cliente_email),
      proveedor_nombre = COALESCE(?, proveedor_nombre), proveedor_rif = COALESCE(?, proveedor_rif),
      proveedor_nit = COALESCE(?, proveedor_nit), proveedor_codigo_sector = COALESCE(?, proveedor_codigo_sector),
      proveedor_direccion = COALESCE(?, proveedor_direccion), proveedor_responsable = COALESCE(?, proveedor_responsable),
      proveedor_telefono = COALESCE(?, proveedor_telefono), proveedor_email = COALESCE(?, proveedor_email),
      lugar_entrega = COALESCE(?, lugar_entrega), fecha_entrega_limite = COALESCE(?, fecha_entrega_limite),
      condiciones_pago = COALESCE(?, condiciones_pago), moneda = ?,
      finalidad = COALESCE(?, finalidad),
      subtotal = ?, alicuota_iva = ?, monto_iva = ?, monto_total = ?,
      aprobado_por = COALESCE(?, aprobado_por), fecha_aprobacion = COALESCE(?, fecha_aprobacion),
      firma_aprobado = ?, observaciones = COALESCE(?, observaciones),
      ruta_imagen_adjunta = COALESCE(?, ruta_imagen_adjunta),
      nombre_archivo_adjunto = COALESCE(?, nombre_archivo_adjunto),
      actualizado_en = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(
    payload.tomo_id || null, payload.tipo_documento, payload.fecha_emision, payload.nuestra_referencia,
    payload.paginas_totales, payload.codigo_formulario,
    payload.cliente_nombre, payload.cliente_rif, payload.cliente_nit,
    payload.cliente_direccion_fiscal, payload.cliente_direccion_entrega,
    payload.cliente_analista_compras, payload.cliente_departamento,
    payload.cliente_telefono, payload.cliente_fax, payload.cliente_email,
    payload.proveedor_nombre, payload.proveedor_rif, payload.proveedor_nit, payload.proveedor_codigo_sector,
    payload.proveedor_direccion, payload.proveedor_responsable, payload.proveedor_telefono, payload.proveedor_email,
    payload.lugar_entrega, payload.fecha_entrega_limite, payload.condiciones_pago, payload.moneda,
    payload.finalidad,
    payload.subtotal, payload.alicuota_iva, payload.monto_iva, payload.monto_total,
    payload.aprobado_por, payload.fecha_aprobacion, payload.firma_aprobado, payload.observaciones,
    portadaRuta, portadaNombre, existing.id
  );

  db.prepare('DELETE FROM orden_compra_item WHERE orden_compra_id = ?').run(existing.id);
  insertOrdenItems(existing.id, payload.items);
  syncOrdenImages(existing.id, payload.imagenes, true);
  return { id: existing.id, status: 'updated' };
}

function getDefaultSucursalId() {
  let suc = db.prepare('SELECT id FROM sucursal LIMIT 1').get();
  if (!suc) {
    const ins = db.prepare(`
      INSERT INTO sucursal (codigo, nombre, ubicacion)
      VALUES ('MAMUSA-GUA', 'Sucursal Guayana — Puerto Ordaz', 'Puerto Ordaz, Estado Bolívar')
    `).run();
    return ins.lastInsertRowid;
  }
  return suc.id;
}

app.get('/api/tomos', (req, res) => {
  try {
    const tomos = db.prepare(`
      SELECT 
        t.*,
        COALESCE(NULLIF(t.descripcion, ''), t.observaciones, '') as descripcion_texto,
        COUNT(DISTINCT oc.id) as total_ordenes,
        COUNT(DISTINCT p.id) as total_pedidos,
        COUNT(DISTINCT p.cliente_id) as total_clientes,
        COALESCE((
          SELECT COUNT(DISTINCT oci.id)
          FROM orden_compra oc2
          JOIN orden_compra_item oci ON oci.orden_compra_id = oc2.id
          WHERE oc2.tomo_id = t.id
        ), 0) as total_materiales
      FROM tomo t
      LEFT JOIN orden_compra oc ON oc.tomo_id = t.id
      LEFT JOIN pedido p ON p.tomo_id = t.id
      GROUP BY t.id
      ORDER BY t.ano DESC, t.id DESC
    `).all();

    res.json({ success: true, data: tomos });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/tomos/:id', (req, res) => {
  try {
    const { id } = req.params;
    const tomo = db.prepare(`
      SELECT *, COALESCE(NULLIF(descripcion, ''), observaciones, '') as descripcion_texto
      FROM tomo WHERE id = ?
    `).get(id);

    if (!tomo) {
      return res.status(404).json({ success: false, error: 'Tomo no encontrado' });
    }

    const ordenes = db.prepare(`
      SELECT 
        oc.*,
        COUNT(DISTINCT oci.id) as total_items,
        COALESCE(SUM(oci.cantidad), 0) as total_unidades_ordenadas,
        COALESCE((SELECT SUM(oce.cantidad_entregada) FROM orden_compra_entrega oce WHERE oce.orden_compra_id = oc.id), 0) as total_unidades_entregadas,
        (SELECT COUNT(*) FROM orden_compra_imagen ocim WHERE ocim.orden_compra_id = oc.id) as total_paginas_adjuntas,
        (SELECT oci2.denominacion FROM orden_compra_item oci2 WHERE oci2.orden_compra_id = oc.id ORDER BY oci2.id ASC LIMIT 1) as primer_item
      FROM orden_compra oc
      LEFT JOIN orden_compra_item oci ON oci.orden_compra_id = oc.id
      WHERE oc.tomo_id = ?
      GROUP BY oc.id
      ORDER BY oc.numero_orden_compra ASC, oc.id ASC
    `).all(id);

    res.json({
      success: true,
      data: {
        tomo,
        ordenes: ordenes.map(o => ({
          ...o,
          saldo_pendiente_unidades: Math.max(0, o.total_unidades_ordenadas - o.total_unidades_entregadas)
        }))
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/api/tomos/:id', (req, res) => {
  try {
    const { id } = req.params;
    const eliminarOrdenes = req.query.eliminarOrdenes === '1';

    db.prepare('DELETE FROM tomo_carga_pagina WHERE tomo_id = ?').run(id);
    if (eliminarOrdenes) {
      const ordenes = db.prepare('SELECT id FROM orden_compra WHERE tomo_id = ?').all(id);
      for (const o of ordenes) {
        db.prepare('DELETE FROM orden_compra_item WHERE orden_compra_id = ?').run(o.id);
        db.prepare('DELETE FROM orden_compra_entrega WHERE orden_compra_id = ?').run(o.id);
        db.prepare('DELETE FROM orden_compra_imagen WHERE orden_compra_id = ?').run(o.id);
      }
      db.prepare('DELETE FROM orden_compra WHERE tomo_id = ?').run(id);
    } else {
      db.prepare('UPDATE orden_compra SET tomo_id = NULL WHERE tomo_id = ?').run(id);
    }

    const resDel = db.prepare('DELETE FROM tomo WHERE id = ?').run(id);
    if (resDel.changes === 0) {
      return res.status(404).json({ success: false, error: 'Tomo no encontrado' });
    }

    res.json({ success: true, message: 'Tomo eliminado correctamente' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Carga masiva paso 1: iniciar tomo
app.post('/api/tomos/carga-masiva/iniciar', (req, res) => {
  try {
    const { titulo, descripcion = '', ano, total_fotos = 0 } = req.body;
    if (!titulo || !String(titulo).trim()) {
      return res.status(400).json({ success: false, error: 'El nombre del tomo es obligatorio' });
    }

    const anoNum = parseInt(ano, 10) || new Date().getFullYear();
    const sucursalId = getDefaultSucursalId();
    const codTomo = `TOMO-${anoNum}-${Date.now().toString().slice(-5)}${Math.floor(10 + Math.random() * 89)}`;

    const ins = db.prepare(`
      INSERT INTO tomo (
        sucursal_id, codigo_tomo, titulo, descripcion, ano, total_paginas, estado_digitalizacion, observaciones
      ) VALUES (?, ?, ?, ?, ?, ?, 'PROCESANDO', ?)
    `).run(sucursalId, codTomo, String(titulo).trim(), String(descripcion || '').trim(), anoNum, Number(total_fotos) || 0, String(descripcion || '').trim());

    res.status(201).json({
      success: true,
      data: {
        tomo_id: Number(ins.lastInsertRowid),
        codigo_tomo: codTomo,
        titulo: String(titulo).trim(),
        descripcion: String(descripcion || '').trim(),
        ano: anoNum
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Carga masiva paso 2: escanear lote de fotos de la carpeta
app.post('/api/tomos/carga-masiva/:tomoId/escanear-lote', upload.array('fotos', 25), (req, res) => {
  try {
    const { tomoId } = req.params;
    const tomo = db.prepare('SELECT id FROM tomo WHERE id = ?').get(tomoId);
    if (!tomo) {
      return res.status(404).json({ success: false, error: 'Tomo no encontrado' });
    }

    const files = req.files || [];
    if (files.length === 0) {
      return res.status(400).json({ success: false, error: 'No se recibieron fotos en el lote' });
    }

    const startIndex = parseInt(req.body.start_index, 10) || 0;
    const pythonScript = path.join(__dirname, 'services', 'paddle_extractor.py');
    const imagePaths = files.map(f => f.path);

    execFile('python', [pythonScript, '--scan-pages', ...imagePaths], { maxBuffer: 50 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        console.error('Error escaneando lote Python:', err, stderr);
        return res.status(500).json({ success: false, error: 'Error al leer las fotos del lote' });
      }

      try {
        const result = JSON.parse(stdout);
        const pages = Array.isArray(result.pages) ? result.pages : [];
        const insertStage = db.prepare(`
          INSERT INTO tomo_carga_pagina (
            tomo_id, orden_indice, nombre_original, nombre_archivo, ruta_imagen,
            numero_orden_compra, pagina_actual, paginas_totales, datos_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        const resumenLote = [];
        files.forEach((f, i) => {
          const pageObj = pages[i] || { success: false, datos: {} };
          const d = pageObj.datos || {};
          const numOc = (d.numero_orden_compra || '').trim();
          const pagAct = Number(d.pagina_actual) || 1;
          const pagTot = Number(d.paginas_totales) || 1;
          const rutaImg = `/uploads/${f.filename}`;

          insertStage.run(
            tomoId,
            startIndex + i,
            f.originalname,
            f.filename,
            rutaImg,
            numOc,
            pagAct,
            pagTot,
            JSON.stringify(d)
          );

          resumenLote.push({
            archivo: f.originalname,
            numero_orden_compra: numOc,
            pagina_actual: pagAct,
            paginas_totales: pagTot
          });
        });

        res.json({
          success: true,
          procesadas: files.length,
          resumen_lote: resumenLote
        });
      } catch (parseError) {
        console.error('Error parseando respuesta --scan-pages:', parseError);
        res.status(500).json({ success: false, error: 'Respuesta inválida al leer las fotos del lote' });
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Carga masiva paso 3: agrupar páginas por número de orden y guardar todas las órdenes del tomo
app.post('/api/tomos/carga-masiva/:tomoId/finalizar', (req, res) => {
  const { tomoId } = req.params;
  let tmpJsonPath = null;

  try {
    const tomo = db.prepare('SELECT * FROM tomo WHERE id = ?').get(tomoId);
    if (!tomo) {
      return res.status(404).json({ success: false, error: 'Tomo no encontrado' });
    }

    const stagedRows = db.prepare(`
      SELECT * FROM tomo_carga_pagina
      WHERE tomo_id = ?
      ORDER BY orden_indice ASC, id ASC
    `).all(tomoId);

    if (stagedRows.length === 0) {
      return res.status(400).json({ success: false, error: 'No hay fotos procesadas para guardar en este tomo' });
    }

    const groups = [];
    const groupByPo = new Map();

    for (const row of stagedRows) {
      const po = (row.numero_orden_compra || '').trim();
      const parsed = JSON.parse(row.datos_json || '{}');
      const cont = parsed._continuation || {};
      const hasContCue = Boolean(
        (cont.spec_lines && cont.spec_lines.length > 0) ||
        cont.precio_unitario > 0 ||
        cont.monto_total > 0 ||
        (row.pagina_actual && row.pagina_actual > 1) ||
        (parsed.observaciones && !parsed.cliente_nombre)
      );

      if (po) {
        if (groupByPo.has(po)) {
          const g = groupByPo.get(po);
          g.pages.push({ row, data: parsed });
          if (Number(row.paginas_totales) > g.expectedPages) {
            g.expectedPages = Number(row.paginas_totales);
          }
        } else {
          const g = {
            numero_orden_compra: po,
            expectedPages: Number(row.paginas_totales) || 1,
            pages: [{ row, data: parsed }]
          };
          groupByPo.set(po, g);
          groups.push(g);
        }
      } else if (groups.length > 0 && (hasContCue || groups[groups.length - 1].pages.length < groups[groups.length - 1].expectedPages)) {
        groups[groups.length - 1].pages.push({ row, data: parsed });
      } else {
        groups.push({
          numero_orden_compra: '',
          expectedPages: 1,
          pages: [{ row, data: parsed }]
        });
      }
    }

    tmpJsonPath = path.join(UPLOADS_DIR, `_merge_tomo_${tomoId}_${Date.now()}.json`);
    const groupsPayload = groups.map(g => g.pages.map(p => p.data));
    fs.writeFileSync(tmpJsonPath, JSON.stringify(groupsPayload), 'utf-8');

    const pythonScript = path.join(__dirname, 'services', 'paddle_extractor.py');
    execFile('python', [pythonScript, '--merge-json', tmpJsonPath], { maxBuffer: 50 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (tmpJsonPath && fs.existsSync(tmpJsonPath)) {
        try { fs.unlinkSync(tmpJsonPath); } catch (_) {}
      }

      if (err) {
        console.error('Error combinando órdenes del tomo:', err, stderr);
        return res.status(500).json({ success: false, error: 'Error al agrupar las órdenes del tomo' });
      }

      try {
        const mergedOut = JSON.parse(stdout);
        const ordenesRes = Array.isArray(mergedOut.ordenes) ? mergedOut.ordenes : [];
        let creadas = 0;
        let actualizadas = 0;
        const guardadas = [];

        db.exec('BEGIN');
        try {
          groups.forEach((g, idx) => {
            const ext = ordenesRes[idx]?.datos || g.pages[0]?.data || {};
            if (!ext.numero_orden_compra && g.numero_orden_compra) {
              ext.numero_orden_compra = g.numero_orden_compra;
            }
            const imagenes = g.pages.map((p, pIdx) => ({
              numero_pagina: pIdx + 1,
              ruta_imagen: p.row.ruta_imagen,
              nombre_archivo: p.row.nombre_archivo,
              nombre_original: p.row.nombre_original
            }));

            const payload = buildOrderPayloadFromMergedOcr(ext, imagenes, {
              tomoId: Number(tomoId),
              defaultAno: tomo.ano,
              fallbackSeq: idx + 1
            });

            const saved = upsertOcrOrdenInDb(payload);
            if (saved.status === 'created') creadas += 1;
            else actualizadas += 1;

            guardadas.push({
              id: Number(saved.id),
              numero_orden_compra: payload.numero_orden_compra,
              paginas: imagenes.length,
              status: saved.status
            });
          });

          db.prepare(`
            UPDATE tomo
            SET total_paginas = ?, estado_digitalizacion = 'DIGITALIZADO'
            WHERE id = ?
          `).run(stagedRows.length, tomoId);

          db.prepare('DELETE FROM tomo_carga_pagina WHERE tomo_id = ?').run(tomoId);
          db.exec('COMMIT');
        } catch (txErr) {
          db.exec('ROLLBACK');
          throw txErr;
        }

        const tomoFinal = db.prepare('SELECT * FROM tomo WHERE id = ?').get(tomoId);
        res.json({
          success: true,
          data: {
            tomo: tomoFinal,
            total_ordenes: guardadas.length,
            ordenes_creadas: creadas,
            ordenes_actualizadas: actualizadas,
            total_paginas: stagedRows.length,
            ordenes: guardadas
          }
        });
      } catch (innerErr) {
        console.error('Error guardando órdenes del tomo:', innerErr);
        res.status(500).json({ success: false, error: innerErr.message });
      }
    });
  } catch (error) {
    if (tmpJsonPath && fs.existsSync(tmpJsonPath)) {
      try { fs.unlinkSync(tmpJsonPath); } catch (_) {}
    }
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/tomos/carga-masiva/:tomoId/cancelar', (req, res) => {
  try {
    const { tomoId } = req.params;
    db.prepare('DELETE FROM tomo_carga_pagina WHERE tomo_id = ?').run(tomoId);
    db.prepare("DELETE FROM tomo WHERE id = ? AND estado_digitalizacion = 'PROCESANDO'").run(tomoId);
    res.json({ success: true });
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
