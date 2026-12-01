const fs = require('node:fs');
const path = require('node:path');
const db = require('../database');
const { resolverCliente } = require('./clienteResolver');

// =====================================================================
// CONFIGURACIÓN DE GEMINI
// =====================================================================
// Prioridad: variable de entorno > .env (cargado por dotenv en server.js)
function obtenerApiKey() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    throw new Error(
      'Falta GEMINI_API_KEY. Configúrala en backend/.env o como variable de entorno.'
    );
  }
  return key;
}

// SIEMPRE usa el endpoint de Generative Language API.
// Las claves AQ.* de AI Studio funcionan perfectamente con este endpoint.
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const GEMINI_TIMEOUT_MS = Number(process.env.GEMINI_TIMEOUT_MS) || 120000;
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

async function extraerConGemini(filePath) {
  const apiKey = obtenerApiKey();
  const pdfBase64 = fs.readFileSync(filePath).toString('base64');

  const prompt = `Eres un analista documental experto de MAMUSA Industrial S.A. / CONFLUVENSA S.A. (Sucursal Guayana, Venezuela). Analiza todas las paginas de este PDF escaneado y extrae con maxima precision los datos reales del documento. Responde UNICAMENTE con un objeto JSON valido con esta estructura exacta: {"empresa_emisora":"","rif_emisor":"","tipo_documento":"ORDEN_PEDIDO","numero_documento":"","orden_compra_cliente":"","fecha_emision":"YYYY-MM-DD","ano_documento":2018,"cliente_nombre":"nombre real del cliente industrial (ej: SIDOR, BAUXILUM, VENALUM, FERROMINERA, BRIQUETERA DEL ORINOCO, COMSIGUA, VENPRECAR, FERROVEN, FIBRANOVA)","cliente_rif":"","cliente_direccion":"","vendedor":"","forma_pago":"","moneda":"Bs","subtotal":0,"alicuota_iva":12,"monto_iva":0,"monto_total":0,"observaciones_pie":"","notas_manuscritas":"","documentos_en_pdf":[{"tipo":"ORDEN_PEDIDO","num":"","paginas":"1-5"}],"items":[{"linea":1,"codigo":"codigo de material o MM- si existe, si no S/C","descripcion":"descripcion tecnica completa del articulo","cantidad":1,"unidad":"PZA","precio_unitario":0,"total_linea":0}],"texto_ocr_completo":"transcripcion completa y ordenada del texto legible de todas las paginas"}. Extrae TODOS los renglones/articulos reales que aparezcan en las tablas sin inventar datos.`;

  const url = `${GEMINI_URL}?key=${encodeURIComponent(apiKey)}`;

  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { mimeType: 'application/pdf', data: pdfBase64 } },
            { text: prompt },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!resp.ok) {
    const errTxt = await resp.text();
    throw new Error(`Gemini API HTTP ${resp.status}: ${errTxt.slice(0, 300)}`);
  }

  const jsonResp = await resp.json();
  const rawText =
    jsonResp?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
  return JSON.parse(rawText);
}

// =====================================================================
// PROCESAMIENTO DE DOCUMENTO (OCR + REGISTRO EN BD)
// =====================================================================
async function procesarDocumentoOcr({
  filePath,
  originalName,
  tomoTitulo,
  tomoAno,
  clienteNombre,
}) {
  const tamanoBytes = fs.statSync(filePath).size;

  // Contar páginas del PDF
  let totalPaginas = 1;
  try {
    const rawPdf = fs.readFileSync(filePath).toString('latin1');
    const m = rawPdf.match(/\/Type\s*\/Page[^s]/g);
    if (m && m.length > 0) totalPaginas = m.length;
  } catch {}

  // Intentar extracción con Gemini
  let ia = null;
  let modoExtraccion = 'GEMINI_IA';
  try {
    ia = await extraerConGemini(filePath);
    console.log(
      `[OCR] Gemini IA extrajo ${ia?.items?.length || 0} articulos de ${originalName}`
    );
  } catch (err) {
    modoExtraccion = 'OFFLINE_RESPALDO';
    console.warn('[OCR] Modo respaldo local activo:', err.message);
  }

  // Determinar año
  const anoIa = ia && Number(ia.ano_documento);
  const anoNum =
    anoIa && anoIa >= 1990 && anoIa <= 2035
      ? anoIa
      : parseInt(tomoAno, 10) || 2018;

  // Título del tomo
  const tituloStr =
    tomoTitulo && tomoTitulo.trim()
      ? tomoTitulo.trim()
      : 'Pedidos Pendientes por Despachar';

  const codTomo = `TOMO-${anoNum}-${Math.floor(100 + Math.random() * 900)}`;
  const rutaRel = `DOCUMENTOS/${originalName}`;

  // Insertar tomo
  const insT = db
    .prepare(
      'INSERT INTO tomo (sucursal_id, codigo_tomo, titulo, ano, estante, nivel, nombre_archivo_pdf, ruta_pdf, total_paginas, estado_digitalizacion) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      codTomo,
      tituloStr,
      anoNum,
      'Digital',
      'Local/Drive',
      originalName,
      rutaRel,
      totalPaginas,
      modoExtraccion === 'GEMINI_IA' ? 'OCR_GEMINI_OK' : 'PENDIENTE_IA'
    );
  const tomoId = insT.lastInsertRowid;

  // Resolución compartida con la ingesta JSONL: RIF primero, coincidencia
  // directa y tokens distintivos. Si no hay certeza, va a POR IDENTIFICAR.
  const clienteId = resolverCliente(db, {
    nombre: clienteNombre || ia?.cliente_nombre,
    rif: ia?.rif_cliente,
  });

  const clienteData = db
    .prepare('SELECT * FROM cliente WHERE id = ?')
    .get(clienteId);

  // Datos del documento
  const numDoc =
    ia?.numero_documento && String(ia.numero_documento).trim()
      ? String(ia.numero_documento).trim()
      : `DOC-${Date.now().toString().slice(-5)}`;

  const ocRef =
    ia?.orden_compra_cliente && String(ia.orden_compra_cliente).trim()
      ? String(ia.orden_compra_cliente).trim()
      : numDoc;

  const fechaEmision =
    ia?.fecha_emision && /^\d{4}-\d{2}-\d{2}$/.test(ia.fecha_emision)
      ? ia.fecha_emision
      : `${anoNum}-01-01`;

  const moneda = ia?.moneda || 'Bs';
  const subtotal = Number(ia?.subtotal) || 0;
  const alicuotaIva = Number(ia?.alicuota_iva) || 12;
  const montoIva = Number(ia?.monto_iva) || 0;
  const montoTotal = Number(ia?.monto_total) || subtotal + montoIva;
  const formaPago = ia?.forma_pago || 'CREDITO 30 DIAS';
  const vendedor = ia?.vendedor || 'SUCURSAL GUAYANA';
  const tipoDoc = ia?.tipo_documento || 'ORDEN_PEDIDO';
  const textoCompleto =
    ia?.texto_ocr_completo ||
    `Documento digitalizado ${originalName} (${totalPaginas} paginas).`;

  // Insertar pedido
  const insPed = db
    .prepare(
      'INSERT INTO pedido (tomo_id, cliente_id, numero_pedido_interno, orden_compra_cliente, ano, fecha_pedido, moneda, subtotal, alicuota_iva, monto_iva, monto_total, forma_pago, estado_despacho, vendedor) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      tomoId,
      clienteId,
      `PED-${anoNum}-${numDoc}`,
      ocRef,
      anoNum,
      fechaEmision,
      moneda,
      subtotal,
      alicuotaIva,
      montoIva,
      montoTotal,
      formaPago,
      'PENDIENTE_DESPACHAR',
      vendedor
    );
  const pedidoId = insPed.lastInsertRowid;

  // Insertar documento
  const docComprobanteId = db
    .prepare(
      'INSERT INTO documento_pedido (pedido_id, tipo_documento, numero_documento, fecha_emision, pagina_inicio, pagina_fin, empresa_emisora, rif_emisor, cliente_nombre, cliente_codigo, cliente_direccion, vendedor_nombre, observaciones_pie, forma_pago, orden_compra_ref, subtotal, iva, total, orientacion, legibilidad, texto_ocr_completo, notas_manuscritas) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      pedidoId,
      tipoDoc,
      numDoc,
      fechaEmision,
      totalPaginas,
      ia?.empresa_emisora || 'CONFLUVENSA S.A.',
      ia?.rif_emisor || 'J-29637386-8',
      clienteData.nombre_normalizado,
      clienteData.codigo_cliente,
      ia?.cliente_direccion || clienteData.direccion_fiscal || '',
      vendedor,
      ia?.observaciones_pie || '',
      formaPago,
      ocRef,
      subtotal,
      montoIva,
      montoTotal,
      'normal',
      'alta',
      textoCompleto,
      ia?.notas_manuscritas || null
    ).lastInsertRowid;

  // Insertar ítems
  const insItem = db.prepare(
    'INSERT INTO pedido_item (pedido_id, documento_pedido_id, numero_linea, codigo_mamusa, descripcion, cantidad, unidad, precio_unitario, descuento, neto, total_linea, ano_historico) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)'
  );

  const rawItems =
    ia && Array.isArray(ia.items) && ia.items.length > 0
      ? ia.items
      : [
          {
            linea: 1,
            codigo: 'S/C',
            descripcion: `DOCUMENTO ESCANEADO (${originalName}) - SIN CONEXION IA`,
            cantidad: 1,
            unidad: 'DOC',
            precio_unitario: 0,
            total_linea: 0,
          },
        ];

  const articulosExtraidos = rawItems.map((it, idx) => {
    const cant = Number(it.cantidad) || 1;
    const precio = Number(it.precio_unitario) || 0;
    const total = Number(it.total_linea) || cant * precio;
    const cod =
      it.codigo && String(it.codigo).trim() ? String(it.codigo).trim() : 'S/C';
    const desc =
      it.descripcion && String(it.descripcion).trim()
        ? String(it.descripcion).trim()
        : 'MATERIAL SIN DESCRIPCION';
    const uni =
      it.unidad && String(it.unidad).trim()
        ? String(it.unidad).trim()
        : 'PZA';
    const linea = Number(it.linea) || idx + 1;

    insItem.run(
      pedidoId,
      docComprobanteId,
      linea,
      cod,
      desc,
      cant,
      uni,
      precio,
      precio * cant,
      total,
      anoNum
    );

    return { linea, cod, desc, cant, uni, precio, desc_pct: 0, neto: precio * cant, total };
  });

  // Documentos dentro del PDF
  const docsEnPdf =
    ia && Array.isArray(ia.documentos_en_pdf) && ia.documentos_en_pdf.length > 0
      ? ia.documentos_en_pdf
      : [{ tipo: tipoDoc, num: numDoc, paginas: `1-${totalPaginas}` }];

  // RAG chunk (indice_chunk es NOT NULL en el esquema: antes este INSERT fallaba
  // en silencio y por eso el asistente RAG nunca encontraba nada).
  try {
    db.prepare(
      'INSERT INTO rag_document_chunk (tomo_id, pedido_id, documento_pedido_id, indice_chunk, contenido_texto, metadata_json) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      tomoId,
      pedidoId,
      docComprobanteId,
      0,
      textoCompleto,
      JSON.stringify({
        archivo: originalName,
        tipo_documento: tipoDoc,
        numero_documento: numDoc,
        pagina: 1,
        cliente: clienteData.nombre_normalizado,
        ano: anoNum,
      })
    );
  } catch (err) {
    console.error('[RAG] No se pudo indexar el documento:', err.message);
  }

  // Registro OCR
  db.prepare(
    'INSERT INTO ocr_registro (tomo_id, nombre_archivo, tamano_bytes, total_paginas, caracteres_extraidos, tablas_detectadas, documentos_identificados, estado, payload_json) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)'
  ).run(
    tomoId,
    originalName,
    tamanoBytes,
    totalPaginas,
    textoCompleto.length,
    docsEnPdf.map((d) => `${d.tipo} ${d.num}`).join(', '),
    modoExtraccion === 'GEMINI_IA' ? 'COMPLETO_IA' : 'OFFLINE_LOCAL',
    JSON.stringify({
      archivo: originalName,
      tomo_id: tomoId,
      pedido_id: pedidoId,
      articulos: articulosExtraidos,
    })
  );

  return {
    success: true,
    tomo_id: tomoId,
    tomo_titulo: tituloStr,
    ano: anoNum,
    pedido_id: pedidoId,
    documento_id: docComprobanteId,
    tipo_documento: tipoDoc,
    caracteres_extraidos: textoCompleto.length,
    texto_resumen: textoCompleto.slice(0, 1500),
    articulos: articulosExtraidos,
    documentos_en_pdf: docsEnPdf,
    comprobante_detalle: {
      empresa_emisora: ia?.empresa_emisora || 'CONFLUVENSA S.A.',
      rif_emisor: ia?.rif_emisor || 'J-29637386-8',
      numero: numDoc,
      fecha: fechaEmision,
      vendedor,
      cliente: clienteData.nombre_normalizado,
      codigo: clienteData.codigo_cliente,
      direccion: ia?.cliente_direccion || clienteData.direccion_fiscal || '',
      items: articulosExtraidos,
      totales: {
        subtotal: `${subtotal.toLocaleString('es-VE')} ${moneda}`,
        iva: `${montoIva.toLocaleString('es-VE')} ${moneda} (${alicuotaIva}%)`,
        total: `${montoTotal.toLocaleString('es-VE')} ${moneda}`,
      },
    },
  };
}

module.exports = { procesarDocumentoOcr };
