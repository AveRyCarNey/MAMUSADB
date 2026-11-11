const express = require('express');
const cors = require('cors');
const path = require('node:path');
const fs = require('node:fs');
const db = require('./database');

const app = express();
const PORT = process.env.PORT || 3001;
const DOCS_DIR = path.join(__dirname, '..', 'DOCUMENTOS');

app.use(cors());
app.use(express.json());

// Servir archivos estáticos de documentos si se quieren acceder directamente
app.use('/archivos', express.static(DOCS_DIR));

// Servir frontend compilado si existe
const FRONTEND_DIST = path.join(__dirname, '..', 'frontend', 'dist');
if (fs.existsSync(FRONTEND_DIST)) {
  app.use(express.static(FRONTEND_DIST));
}

// 1. Listar Clientes y pestañas disponibles
app.get('/api/clientes', (req, res) => {
  try {
    const clientes = db.prepare(`
      SELECT 
        c.id,
        c.codigo_cliente,
        c.nombre_normalizado,
        c.alias_pestana,
        c.sector_industrial,
        c.contacto,
        e.rif,
        e.direccion_fiscal,
        COUNT(DISTINCT ci.id) as total_articulos_historicos
      FROM cliente c
      JOIN empresa e ON c.empresa_id = e.id
      LEFT JOIN documento_fiscal df ON df.cliente_id = c.id
      LEFT JOIN comprobante_item ci ON ci.documento_fiscal_id = df.id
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

// 2. Obtener Histórico Anual por Cliente (Tabla idéntica al Excel)
app.get('/api/historico', (req, res) => {
  try {
    const { clienteId, codigoCliente, ano, agrupado } = req.query;

    let targetClienteId = clienteId;
    if (!targetClienteId && codigoCliente) {
      const c = db.prepare('SELECT id FROM cliente WHERE codigo_cliente = ?').get(codigoCliente);
      if (c) targetClienteId = c.id;
    }

    if (!targetClienteId) {
      // Default: Orinoco Iron (101405)
      const c = db.prepare('SELECT id FROM cliente WHERE codigo_cliente = ?').get('101405');
      targetClienteId = c ? c.id : 1;
    }

    // Cliente info
    const clienteInfo = db.prepare(`
      SELECT c.*, e.rif, e.razon_social 
      FROM cliente c 
      JOIN empresa e ON c.empresa_id = e.id 
      WHERE c.id = ?
    `).get(targetClienteId);

    let query = `
      SELECT 
        ci.id as item_id,
        ci.ano_historico as ano,
        ci.codigo_leido as codigo_articulo,
        ci.descripcion_leida as descripcion_articulo,
        (ci.codigo_leido || ' - ' || ci.descripcion_leida) as articulo,
        ci.cantidad,
        ci.unidad,
        ci.precio_unitario,
        ci.total_linea,
        df.id as documento_fiscal_id,
        df.numero_documento,
        df.tipo_documento,
        df.fecha as fecha_documento,
        df.vendedor,
        doc.id as documento_origen_id,
        doc.nombre_archivo as archivo_origen,
        doc.ruta_almacenamiento,
        dp.numero_pagina
      FROM comprobante_item ci
      JOIN documento_fiscal df ON ci.documento_fiscal_id = df.id
      LEFT JOIN documento_origen doc ON df.documento_origen_id = doc.id
      LEFT JOIN documento_pagina dp ON df.pagina_id = dp.id
      WHERE df.cliente_id = ?
    `;

    const params = [targetClienteId];

    if (ano) {
      query += ` AND ci.ano_historico = ?`;
      params.push(Number(ano));
    }

    query += ` ORDER BY ci.id ASC`;

    const items = db.prepare(query).all(...params);

    // Resumen consolidado (SUM)
    const resumenQuery = `
      SELECT 
        ci.ano_historico as ano,
        ci.codigo_leido as codigo_articulo,
        ci.descripcion_leida as descripcion_articulo,
        (ci.codigo_leido || ' - ' || ci.descripcion_leida) as articulo,
        SUM(ci.cantidad) as cantidad_total,
        ci.unidad
      FROM comprobante_item ci
      JOIN documento_fiscal df ON ci.documento_fiscal_id = df.id
      WHERE df.cliente_id = ?
      GROUP BY ci.ano_historico, ci.codigo_leido, ci.descripcion_leida, ci.unidad
      ORDER BY ci.ano_historico DESC, cantidad_total DESC
    `;
    const resumen = db.prepare(resumenQuery).all(targetClienteId);

    res.json({
      success: true,
      cliente: clienteInfo,
      ano: ano || 'TODOS',
      filas_total: items.length,
      data: items,
      resumen_agrupado: resumen
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 3. Listar Documentos Físicos y Digitalizados
app.get('/api/documentos', (req, res) => {
  try {
    const docs = db.prepare(`
      SELECT 
        d.id,
        d.nombre_archivo,
        d.ruta_almacenamiento,
        d.tamano_bytes,
        d.total_paginas,
        d.estado_proceso,
        d.fecha_escaneo,
        a.codigo as archivador_codigo,
        a.rotulo as archivador_rotulo,
        a.estante,
        a.nivel,
        COUNT(dp.id) as paginas_extraidas
      FROM documento_origen d
      LEFT JOIN archivador a ON d.archivador_id = a.id
      LEFT JOIN documento_pagina dp ON dp.documento_origen_id = d.id
      GROUP BY d.id
      ORDER BY d.id ASC
    `).all();

    res.json({ success: true, data: docs });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 4. Descargar Archivo Físico Original (PDF)
app.get('/api/documentos/:id/descargar', (req, res) => {
  try {
    const doc = db.prepare('SELECT * FROM documento_origen WHERE id = ?').get(req.params.id);
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Documento no encontrado' });
    }

    const fullPath = path.isAbsolute(doc.ruta_almacenamiento) 
      ? doc.ruta_almacenamiento 
      : path.join(__dirname, '..', doc.ruta_almacenamiento);

    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ success: false, message: 'Archivo físico no hallado en el disco' });
    }

    res.download(fullPath, doc.nombre_archivo);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 5. Visualizar Archivo PDF en el Navegador (Stream inline)
app.get('/api/documentos/:id/preview', (req, res) => {
  try {
    const doc = db.prepare('SELECT * FROM documento_origen WHERE id = ?').get(req.params.id);
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Documento no encontrado' });
    }

    const fullPath = path.isAbsolute(doc.ruta_almacenamiento) 
      ? doc.ruta_almacenamiento 
      : path.join(__dirname, '..', doc.ruta_almacenamiento);

    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ success: false, message: 'Archivo físico no hallado en el disco' });
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${doc.nombre_archivo}"`);
    fs.createReadStream(fullPath).pipe(res);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 6. Obtener Páginas y Metadatos de un Documento
app.get('/api/documentos/:id/paginas', (req, res) => {
  try {
    const paginas = db.prepare(`
      SELECT 
        dp.id,
        dp.numero_pagina,
        dp.rotacion_grados,
        dp.legibilidad,
        dp.texto_extraido,
        dp.metadatos_gemini_json,
        dp.fecha_procesamiento
      FROM documento_pagina dp
      WHERE dp.documento_origen_id = ?
      ORDER BY dp.numero_pagina ASC
    `).all(req.params.id);

    res.json({ success: true, data: paginas.map(p => ({
      ...p,
      metadatos_gemini: JSON.parse(p.metadatos_gemini_json || '{}')
    }))});
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// 7. Búsqueda RAG (Retrieval-Augmented Generation) sobre el archivo digital
app.post('/api/rag/buscar', (req, res) => {
  try {
    const { query } = req.body;
    if (!query || typeof query !== 'string') {
      return res.status(400).json({ success: false, message: 'Se requiere el campo "query"' });
    }

    const terminos = query
      .toLowerCase()
      .replace(/[,;.:?!()"'/\\]/g, ' ')
      .split(/\s+/)
      .filter(t => t.length > 2);

    // 1. Búsqueda en Chunks de RAG
    const allChunks = db.prepare(`
      SELECT 
        rc.id,
        rc.contenido_texto,
        rc.metadata_json,
        doc.id as doc_id,
        doc.nombre_archivo,
        dp.numero_pagina,
        dp.rotacion_grados,
        dp.legibilidad
      FROM rag_document_chunk rc
      JOIN documento_origen doc ON rc.documento_origen_id = doc.id
      JOIN documento_pagina dp ON rc.documento_pagina_id = dp.id
    `).all();

    // 2. Búsqueda en Ítems históricos de la base de datos
    const allItems = db.prepare(`
      SELECT 
        ci.id,
        ci.ano_historico,
        ci.codigo_leido,
        ci.descripcion_leida,
        ci.cantidad,
        ci.unidad,
        c.nombre_normalizado as cliente_nombre,
        c.codigo_cliente,
        doc.id as doc_id,
        doc.nombre_archivo
      FROM comprobante_item ci
      JOIN documento_fiscal df ON ci.documento_fiscal_id = df.id
      JOIN cliente c ON df.cliente_id = c.id
      LEFT JOIN documento_origen doc ON df.documento_origen_id = doc.id
    `).all();

    // Calificar relevancia
    const scoredChunks = allChunks.map(chunk => {
      let score = 0;
      const lower = chunk.contenido_texto.toLowerCase();
      terminos.forEach(t => {
        if (lower.includes(t)) score += 3;
      });
      return { ...chunk, score, meta: JSON.parse(chunk.metadata_json || '{}') };
    }).filter(c => c.score > 0).sort((a, b) => b.score - a.score).slice(0, 5);

    const scoredItems = allItems.map(item => {
      let score = 0;
      const text = `${item.cliente_nombre} ${item.codigo_leido} ${item.descripcion_leida} ${item.ano_historico}`.toLowerCase();
      terminos.forEach(t => {
        if (text.includes(t)) score += 2;
      });
      return { ...item, score };
    }).filter(i => i.score > 0).sort((a, b) => b.score - a.score).slice(0, 5);

    // Sintetizar respuesta tipo RAG
    let sintesis = '';
    if (scoredChunks.length > 0 || scoredItems.length > 0) {
      const topItems = scoredItems.map(i => `• ${i.cliente_nombre} (${i.ano_historico}): ${i.codigo_leido || ''} - ${i.descripcion_leida} | Cantidad: ${i.cantidad} ${i.unidad} [Archivo: ${i.nombre_archivo || 'N/A'}]`).join('\n');
      const topDocs = scoredChunks.map(c => `• ${c.nombre_archivo} (Pág. ${c.numero_pagina}): ${c.meta.tipo_documento || 'Doc'} Nº ${c.meta.numero || 'S/N'} (${c.meta.cliente || 'MAMUSA'})`).join('\n');
      
      sintesis = `Se encontraron coincidencias verificadas en la base de datos de la Sucursal Guayana:\n\n**Artículos / Pedidos Relacionados:**\n${topItems || 'Ningún renglón directo, pero sí expedientes escaneados.'}\n\n**Documentos Fuente:**\n${topDocs}`;
    } else {
      sintesis = `No se hallaron coincidencias exactas para "${query}". Intente buscar por código MAMUSA (ej: MM-11117001300), cliente (ej: Orinoco Iron, Bauxilum, Ferrominera) o año (ej: 2016).`;
    }

    res.json({
      success: true,
      query,
      respuesta_rag: sintesis,
      fuentes_documentos: scoredChunks.map(sc => ({
        documento_id: sc.doc_id,
        nombre_archivo: sc.nombre_archivo,
        numero_pagina: sc.numero_pagina,
        contenido: sc.contenido_texto,
        relevancia: sc.score,
        url_descarga: `/api/documentos/${sc.doc_id}/descargar`,
        url_preview: `/api/documentos/${sc.doc_id}/preview`
      })),
      coincidencias_items: scoredItems
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Iniciar servidor
// SPA fallback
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
