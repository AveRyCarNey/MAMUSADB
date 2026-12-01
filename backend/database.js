const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

const DB_PATH = path.join(__dirname, 'mamusa_guayana.db');
const SCHEMA_PATH = path.join(__dirname, '..', 'database', 'schema.sql');
const JSONL_PATH = path.join(__dirname, '..', 'extracciones_gemini.jsonl');

const db = new DatabaseSync(DB_PATH);

function initDatabase() {
  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf-8');
  db.exec(schemaSql);
  try { db.exec('ALTER TABLE tomo ADD COLUMN drive_file_id TEXT;'); } catch {}
  try { db.exec('ALTER TABLE tomo ADD COLUMN sincronizado_drive INTEGER DEFAULT 0;'); } catch {}

  const check = db.prepare("SELECT COUNT(*) as cnt FROM tomo").get();
  if (check.cnt > 0) return;

  // 1. Sucursal
  db.prepare(`
    INSERT INTO sucursal (codigo, nombre, ubicacion)
    VALUES ('SUC-GUAYANA', 'Sucursal Guayana', 'Parque Industrial Los Pinos, Puerto Ordaz, Edo. Bolívar')
  `).run();

  // 2. Tomos
  const insertTomo = db.prepare(`
    INSERT INTO tomo (sucursal_id, codigo_tomo, titulo, ano, categoria, estante, nivel, nombre_archivo_pdf, ruta_pdf, total_paginas, estado_digitalizacion, observaciones)
    VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OCR_COMPLETO', ?)
  `);

  const tComsigua = insertTomo.run(
    'TOMO-2018-COMSIGUA',
    'Pedidos Pendientes por Despachar',
    2018,
    'PEDIDOS',
    'Estante 1',
    'Nivel 1',
    'COMSIGUA pedidos pendientes por despachar 2018.pdf',
    'DOCUMENTOS/COMSIGUA pedidos pendientes por despachar 2018.pdf',
    5,
    'Contiene Comprobante 8693 de COMSIGUA con empaquetaduras y juntas espirometálicas'
  ).lastInsertRowid;

  const tProppants = insertTomo.run(
    'TOMO-2018-PROPPANTS',
    'Pedidos Pendientes por Despachar',
    2018,
    'PEDIDOS',
    'Estante 1',
    'Nivel 2',
    'Proppants vzla pedidos por despachar 2018.pdf',
    'DOCUMENTOS/Proppants vzla pedidos por despachar 2018.pdf',
    11,
    'Expedientes de Orinoco Iron, Confluvensa y suministros petroleros'
  ).lastInsertRowid;

  const tFerroven = insertTomo.run(
    'TOMO-2018-FERROVEN',
    'Pedidos Pendientes por Despachar',
    2018,
    'PEDIDOS',
    'Estante 1',
    'Nivel 3',
    'Ferroven pedidos pendientes por despachar 2018.pdf',
    'DOCUMENTOS/Ferroven pedidos pendientes por despachar 2018.pdf',
    3,
    'Pedidos de Ferroven y CVG Ferrominera con telas FV y juntas'
  ).lastInsertRowid;

  const tFibranova = insertTomo.run(
    'TOMO-2018-FIBRANOVA',
    'Pedidos por Despachar',
    2018,
    'PEDIDOS',
    'Estante 1',
    'Nivel 4',
    'Fibranova pedidos por despachar 2018.pdf',
    'DOCUMENTOS/Fibranova pedidos por despachar 2018.pdf',
    3,
    'Filtros de aire y mangas filtrantes Planta Macapaima'
  ).lastInsertRowid;

  const t2016 = insertTomo.run(
    'TOMO-2016-COBRANZA',
    'Cobranza Histórica y Despachos Industriales',
    2016,
    'COBRANZA',
    'Estante 2',
    'Nivel 2',
    'Cobranza_Historica_2016.pdf',
    'DOCUMENTOS/Cobranza_Historica_2016.pdf',
    120,
    'Matriz anual consolidada Excel Orinoco Iron'
  ).lastInsertRowid;

  // 3. Clientes
  const insertCliente = db.prepare(`
    INSERT INTO cliente (codigo_cliente, rif, nombre_normalizado, alias_pestana, sector_industrial, direccion_fiscal, contacto)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const cComsigua = insertCliente.run('101700', 'J-30123456-7', 'COMPLEJO SIDERURGICO DE GUAYANA (COMSIGUA)', 'COMSIGUA', 'Briquetera / Hierro Prerreducido', 'SECTOR PUNTA CUCHILLO ZONA INDUST MATANZAS', 'Almacén Comsigua').lastInsertRowid;
  const cOrinoco = insertCliente.run('101405', 'J-50438419-4', 'BRIQUETERA DEL ORINOCO (ORINOCO IRON)', 'BRIQ DEL ORINOCO(ORINOCO IRON)', 'Briquetera / Reducción Directa', 'Av. Fuerzas Armadas, Zona Ind. Matanzas', 'Pablo Alin').lastInsertRowid;
  const cBauxilum = insertCliente.run('101142', 'J-00045432-1', 'C.V.G. BAUXILUM, C.A.', 'BAUXILUM', 'Alúmina y Bauxita', 'Zona Industrial Matanzas, Puerto Ordaz', 'Yamel Pérez').lastInsertRowid;
  const cVenalum = insertCliente.run('101188', 'J-00012345-6', 'C.V.G. VENALUM, C.A.', 'VENALUM', 'Aluminio Primario', 'Zona Industrial Matanzas, Puerto Ordaz', 'Gerencia Compras').lastInsertRowid;
  const cFerrominera = insertCliente.run('101230', 'J-00098765-4', 'C.V.G. FERROMINERA ORINOCO, C.A.', 'FERROMINERA', 'Minería de Hierro', 'Vía Caracas, Puerto Ordaz', 'Francisco González').lastInsertRowid;
  const cSidor = insertCliente.run('101001', 'J-00054321-0', 'SIDERURGICA DEL ORINOCO (SIDOR)', 'SIDOR', 'Acero y Laminados', 'Zona Industrial Matanzas', 'Procura').lastInsertRowid;
  const cVenprecar = insertCliente.run('101410', 'J-00011223-3', 'BRIQUETERA DEL CARONI (VENPRECAR)', 'BRIQ DEL CARONI (VENPRECAR)', 'Briquetera', 'Zona Industrial Matanzas', 'Logística').lastInsertRowid;
  const cFerroven = insertCliente.run('101620', 'J-00066778-9', 'FERROATLANTICA DE VENEZUELA (FERROVEN)', 'FERROVEN', 'Ferroaleaciones', 'Av. Fuerzas Armadas UD-267', 'Compras').lastInsertRowid;
  const cFibranova = insertCliente.run('101500', 'J-30561362-1', 'FIBRANOVA, C.A.', 'FIBRANOVA', 'Forestal / Fibras', 'Planta Macapaima', 'Ramón Martínez').lastInsertRowid;

  // 4. Expedientes de Pedido y Documentos
  const insertPedido = db.prepare(`
    INSERT INTO pedido (tomo_id, cliente_id, numero_pedido_interno, orden_compra_cliente, ano, fecha_pedido, moneda, subtotal, alicuota_iva, monto_iva, monto_total, forma_pago, estado_despacho, vendedor)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertDocPedido = db.prepare(`
    INSERT INTO documento_pedido (
      pedido_id, tipo_documento, numero_documento, fecha_emision, pagina_inicio, pagina_fin,
      empresa_emisora, rif_emisor, cliente_nombre, cliente_codigo, cliente_direccion,
      vendedor_nombre, observaciones_pie, st, cst, ne_nota_entrega, forma_pago,
      orden_compra_ref, fecha_entrega_prometida, transporte, firma_vendedor,
      subtotal, iva, total, orientacion, legibilidad, texto_ocr_completo, notas_manuscritas
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertItem = db.prepare(`
    INSERT INTO pedido_item (pedido_id, documento_pedido_id, numero_linea, codigo_mamusa, descripcion, cantidad, unidad, precio_unitario, descuento, neto, total_linea, ano_historico)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // =========================================================================
  // CASO REAL EXACTO: COMSIGUA (COMPROBANTE Nº 8693 DE LA FOTO DEL USUARIO)
  // =========================================================================
  const pedComsigua = insertPedido.run(
    tComsigua, cComsigua, 'PED-2014-COMSIGUA-8693', 'OC-0012007', 2014, '2014-06-28', 'Bs', 16596.00, 12, 1991.52, 18587.52, 'CREDITO 30 DÍAS', 'PENDIENTE_DESPACHAR', 'R. SILVA'
  ).lastInsertRowid;

  const docComsigua8693 = insertDocPedido.run(
    pedComsigua,
    'COMPROBANTE_PEDIDO',
    '8693',
    '2014-06-28',
    1,
    1,
    'CONFLUVENSA S.A.',
    'J-29637386-8',
    'COMSIGUA, C.A',
    null,
    'SECTOR PUNTA CUCHILLO ZONA INDUST MATANZAS',
    'R. SILVA',
    'FA1025',
    null,
    null,
    null,
    'CREDITO 30 DÍAS',
    'OC-0012007',
    '11-07-2014',
    'NUESTRO',
    1,
    16596.00,
    1991.52,
    18587.52,
    'normal',
    'alta',
    'CONFLUVENSA S.A. | RIF J-29637386-8 | COMPROBANTE DE PEDIDO Nº 8693 | Cliente: COMSIGUA, C.A | Dirección: SECTOR PUNTA CUCHILLO ZONA INDUST MATANZAS | Vendedor: R. SILVA | Fecha: 28/06/2014 | Cantidad 6 PZA Empacadura troquelada MM-4070 | Cantidad 12 PZA Junta Espirometálica 4" 150LB JC SS304 GRAFITO | Cantidad 2 PZA Junta Espirometálica 32" 150LB JC SS304 GRAFITO SERIE A | Subtotal 16.596 | IVA 1.991,52 | Total 18.587,52 | 1. FORMA DE PAGO: CREDITO 30 DÍAS | 2. O/C Nº OC-0012007 | 3. ENTREGA: 11-07-2014 | 4. TRANSPORTE: NUESTRO',
    'Anotación manuscrita: Signo de interrogación grande al lado del total 18.587,52. Vendedor R. Silva con rúbrica firmada.'
  ).lastInsertRowid;

  // 3 renglones exactos de la foto:
  insertItem.run(pedComsigua, docComsigua8693, 1, 'MM-4070', 'EMPACADURA TROQUELADA 20" X 1/16" 150 LB. R.F. MATERIAL MM-4070. MM-0-10-094', 6, 'PZA', 746.00, 0, 746.00, 4476.00, 2014);
  insertItem.run(pedComsigua, docComsigua8693, 4, 'MM-1004001300', 'JUNTA ESPIROMETALICA 4" 150 LB. "JC" MATERIAL SS304 GRAFITO', 12, 'PZA', 170.00, 0, 170.00, 2040.00, 2014);
  insertItem.run(pedComsigua, docComsigua8693, 7, 'MM-1022801300', 'JUNTA ESPIROMETALICA 32" 150 LB TIPO "JC" MATERIAL SS 304 GRAFITO, SERIE "A"', 2, 'PZA', 5040.00, 0, 5040.00, 10080.00, 2014);

  // Páginas 2 a 5 del PDF de Comsigua (Orden de compra, Cotización, Cláusulas, Autorización de salida):
  insertDocPedido.run(pedComsigua, 'ORDEN_PEDIDO', 'OC-0012007', '2014-06-20', 2, 3, 'COMSIGUA, C.A', 'J-30123456-7', 'COMSIGUA, C.A', '101700', 'SECTOR PUNTA CUCHILLO', 'Procura Comsigua', null, null, null, null, '30 DÍAS', 'OC-0012007', '11-07-2014', 'NUESTRO', 1, 16596, 1991.52, 18587.52, 'normal', 'alta', 'Orden de compra Comsigua materiales de sellado para planta de briquetas', 'Firmado compras Comsigua');
  insertDocPedido.run(pedComsigua, 'COTIZACION', 'COT-2014-089', '2014-06-15', 4, 4, 'CONFLUVENSA S.A.', 'J-29637386-8', 'COMSIGUA, C.A', null, null, 'R. SILVA', null, null, null, null, 'CREDITO', 'OC-0012007', null, null, 1, 16596, 1991.52, 18587.52, 'normal', 'alta', 'Oferta comercial por juntas espirometálicas serie JC y empacaduras troqueladas', null);
  insertDocPedido.run(pedComsigua, 'CLAUSULAS', 'COND-GEN-CSG', '2014-06-20', 5, 5, 'COMSIGUA, C.A', 'J-30123456-7', 'COMSIGUA, C.A', null, null, null, null, null, null, null, null, null, null, null, 0, null, null, null, 'normal', 'alta', 'Cláusulas Generales de Adquisición de Bienes y Materiales Comsigua', null);

  // =========================================================================
  // ORINOCO IRON (Datos exactos de la foto Excel)
  // =========================================================================
  const pedOI = insertPedido.run(
    t2016, cOrinoco, 'PED-OI-2016-01', '4550051039', 2016, '2016-04-10', 'Bs', 185000000, 12, 22200000, 207200000, 'CRÉDITO 30 DÍAS', 'PENDIENTE_DESPACHAR', 'Rafael Silva'
  ).lastInsertRowid;

  const docOI = insertDocPedido.run(
    pedOI, 'COMPROBANTE_PEDIDO', '12337', '2016-04-10', 1, 1, 'CONFLUVENSA S.A.', 'J-29637386-8', 'BRIQUETERA DEL ORINOCO', '101405', 'AV. FUERZAS ARMADAS MATANZAS', 'Rafael Silva', null, null, null, null, 'CRÉDITO 30 DÍAS', '4550051039', 'INMEDIATO', 'NUESTRO', 1, 185000000, 22200000, 207200000, 'girada_90', 'alta', 'Comprobante 12337 Orinoco Iron', null
  ).lastInsertRowid;

  const excelRows = [
    ['MM-11117001300', 'JUNTA TIPO "JC" 84" 300LB 304 GRAF', 63, 'UND', 125000, 7875000, 2016],
    ['MM-1000301300', 'JUNTA TIPO "JC" 1/2" 300/600LB 304 GRAF', 365, 'UND', 15400, 5621000, 2016],
    ['MM-1001001300', 'JUNTA TIPO "JC" 1" 150LB 304 GRAF', 750, 'UND', 18200, 13650000, 2016],
    ['MM-1001101300', 'JUNTA TIPO "JC" 1" 300/600LB 304 GRAF', 400, 'UND', 21000, 8400000, 2016],
    ['MM-1003001300', 'JUNTA TIPO "JC" 3" 150LB 304 GRAF', 370, 'UND', 34500, 12765000, 2016],
    ['MM-1011201300', 'JUNTA TIPO "JC" 24" 150LB 304 GRAF', 88, 'UND', 115000, 10120000, 2016],
    ['MM-1006101300', 'JUNTA TIPO "JC" 6" 300LB 304 GRAF', 1000, 'UND', 48000, 48000000, 2016],
    ['MM-1022801300', 'JUNTA TIPO "JC" 32" 600LB "B" 304 GRAF', 29, 'UND', 198000, 5742000, 2016],
    ['MM-1001101300', 'JUNTA TIPO "JC" 1" 300/600LB 304 GRAF', 400, 'UND', 21000, 8400000, 2016],
    ['MM-1009501300', 'JUNTA TIPO "JC" 16" 300LB 304 GRAF', 100, 'UND', 142000, 14200000, 2016],
    ['MM-1002301300', 'JUNTA TIPO "JC" 2" 300/600LB 304 GRAF', 1069, 'UND', 26000, 27794000, 2016],
    ['MM-1022101300', 'JUNTA TIPO "JC" 30" 400LB "B" 304 GRAF', 15, 'UND', 185000, 2775000, 2016],
    ['MM-11117001300', 'JUNTA TIPO "JCI" 84" 300LB 304 GRAF', 5, 'UND', 125000, 625000, 2016],
    ['MM-1011301300', 'JUNTA TIPO "JC" 24" 300LB 304 GRAF', 100, 'UND', 135000, 13500000, 2016]
  ];

  let lNo = 1;
  for (const r of excelRows) {
    insertItem.run(pedOI, docOI, lNo++, r[0], r[1], r[2], r[3], r[4], 0, r[4], r[5], r[6]);
  }

  // Clientes Bauxilum, Ferrominera, Ferroven, Fibranova, Sidor
  seedResto(insertPedido, insertDocPedido, insertItem, {
    tProppants, tFerroven, tFibranova, t2016,
    cBauxilum, cFerrominera, cFerroven, cFibranova, cSidor, cVenprecar
  });

  console.log('[DB] Base de datos MAMUSA Guayana con Comprobante 8693 y multi-documentos sembrada.');
}

function seedResto(insPed, insDoc, insIt, c) {
  // Bauxilum
  const pB = insPed.run(c.tProppants, c.cBauxilum, 'PED-BAUX-2018', '4500195572', 2018, '2018-02-14', 'Bs', 242000, 12, 29040, 271040, 'CONTADO C/P FACTURA', 'PENDIENTE_DESPACHAR', 'Confluvensa S.A.').lastInsertRowid;
  const dB = insDoc.run(pB, 'COMPROBANTE_PEDIDO', '4500195572', '2018-02-14', 1, 1, 'CONFLUVENSA S.A.', 'J-29637386-8', 'C.V.G. BAUXILUM C.A.', '101142', 'ZONA IND. MATANZAS', 'Yamel Pérez', 'SU-003 (2)', null, null, null, 'CONTADO C/P FACTURA', '10114219', '09/09/2014', 'NUESTRO', 1, 242000, 29040, 271040, 'normal', 'alta', 'Bauxilum empaques', 'Aprobado Yamel Pérez').lastInsertRowid;
  insIt.run(pB, dB, 1, 'MM-5320-3/4', 'Empaque Cuadr. Fibra Sintet. 5320 - 3/4" Synthepak', 100, 'LB', 2420, 0, 2420, 242000, 2018);

  // Ferroven
  const pF = insPed.run(c.tFerroven, c.cFerroven, 'PED-FERRO-2018', '117A0005', 2018, '2018-01-20', 'Bs', 8466000, 7, 592620, 9058620, 'Contado c/p factura', 'PENDIENTE_DESPACHAR', 'V21').lastInsertRowid;
  const dF = insDoc.run(pF, 'COMPROBANTE_PEDIDO', '12284', '2018-01-20', 1, 1, 'CONFLUVENSA S.A.', 'J-29637386-8', 'FERROATLANTICA DE VENEZUELA (FERROVEN) S.A.', '101620', 'UD-267 EDIF. FERROVEN', 'V21', 'Favor enviar factura', null, null, null, 'Contado c/p factura', '117A0005', 'INMEDIATA', 'NUESTRO', 1, 8466000, 592620, 9058620, 'girada_270', 'alta', 'Ferroven tela FV', 'IVA al 7%').lastInsertRowid;
  insIt.run(pF, dF, 1, '1250-FV', 'Rollo de tela F.V. 1/16 x 40 mt / 1250 FV', 1, 'ROLLO', 8466000, 0, 8466000, 8466000, 2018);

  // Fibranova
  const pFib = insPed.run(c.tFibranova, c.cFibranova, 'PED-FIB-2018', '6000042709', 2018, '2018-05-12', 'Bs', 1704, 12, 204.48, 1908.48, '30 DIAS', 'PENDIENTE_DESPACHAR', 'JOSE F. BRITO').lastInsertRowid;
  const dFib = insDoc.run(pFib, 'COMPROBANTE_PEDIDO', '09-0590-10', '2018-05-12', 1, 1, 'CONFLUVENSA S.A.', 'J-29637386-8', 'FIBRANOVA C.A.', '101500', 'Planta Macapaima', 'JOSE F. BRITO', 'ORDEN A NOMBRE DE FILVENSA', null, null, null, '30 DIAS', '6000042709', null, 'SU ALMACEN', 1, 1704, 204.48, 1908.48, 'normal', 'alta', 'Mangas filtrantes Macapaima', null).lastInsertRowid;
  insIt.run(pFib, dFib, 1, '66828043', 'MANGA FILTRANTE DE Ø 160 MM X 1850 MM MATERIAL: PE/PE 531', 12, 'UND', 142, 0, 142, 1704, 2018);
}

/**
 * Indexa en rag_document_chunk los documentos ya cargados en la base.
 * Se ejecuta solo si la tabla está vacía, para que el asistente RAG
 * funcione desde el primer arranque sin esperar a nuevas digitalizaciones.
 */
function sembrarChunksRag() {
  const yaHay = db.prepare('SELECT COUNT(*) as cnt FROM rag_document_chunk').get();
  if (yaHay.cnt > 0) return;

  const docs = db.prepare(`
    SELECT dp.id, dp.pedido_id, dp.tipo_documento, dp.numero_documento,
           dp.fecha_emision, dp.texto_ocr_completo, dp.notas_manuscritas,
           dp.subtotal, dp.iva, dp.total, dp.forma_pago, dp.orden_compra_ref,
           dp.cliente_nombre, dp.vendedor_nombre,
           p.tomo_id, p.ano, p.vendedor, p.orden_compra_cliente,
           c.nombre_normalizado as cliente, c.rif as cliente_rif
    FROM documento_pedido dp
    JOIN pedido p ON dp.pedido_id = p.id
    JOIN cliente c ON p.cliente_id = c.id
  `).all();

  const itemsPorPedido = db.prepare(`
    SELECT codigo_mamusa, descripcion, cantidad, unidad, precio_unitario, total_linea
    FROM pedido_item WHERE pedido_id = ? ORDER BY numero_linea, id
  `);

  const insert = db.prepare(`
    INSERT INTO rag_document_chunk
      (tomo_id, pedido_id, documento_pedido_id, indice_chunk, contenido_texto, metadata_json)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  let indice = 0;
  for (const d of docs) {
    const items = itemsPorPedido.all(d.pedido_id);
    const lineasItems = items
      .map(
        (it) =>
          `- ${it.cantidad} ${it.unidad} ${it.codigo_mamusa || 'S/C'} ${it.descripcion} (precio ${it.precio_unitario || 0}, total ${it.total_linea || 0})`
      )
      .join('\n');

    const texto = [
      `Tipo de documento: ${d.tipo_documento}`,
      `Número: ${d.numero_documento || 'sin número'}`,
      `Fecha: ${d.fecha_emision || 'sin fecha'} | Año: ${d.ano}`,
      `Cliente: ${d.cliente || d.cliente_nombre || 'sin cliente'}${d.cliente_rif ? ` (RIF ${d.cliente_rif})` : ''}`,
      `Vendedor: ${d.vendedor_nombre || d.vendedor || 'sin vendedor'}`,
      `Orden de compra: ${d.orden_compra_ref || d.orden_compra_cliente || 'sin O/C'}`,
      `Forma de pago: ${d.forma_pago || 'no indicada'}`,
      `Totales: subtotal ${d.subtotal ?? 0}, IVA ${d.iva ?? 0}, total ${d.total ?? 0}`,
      d.texto_ocr_completo ? `Texto del documento: ${d.texto_ocr_completo}` : '',
      d.notas_manuscritas ? `Notas manuscritas: ${d.notas_manuscritas}` : '',
      lineasItems ? `Artículos:\n${lineasItems}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    insert.run(
      d.tomo_id,
      d.pedido_id,
      d.id,
      indice++,
      texto,
      JSON.stringify({
        tipo_documento: d.tipo_documento,
        numero_documento: d.numero_documento,
        cliente: d.cliente,
        ano: d.ano,
        pagina: null,
      })
    );
  }

  if (docs.length) {
    console.log(`[RAG] ${docs.length} fragmentos indexados desde los documentos existentes.`);
  }
}

/**
 * Clientes base que deben existir aunque la base ya estuviera sembrada.
 * Se ejecuta en cada arranque y solo inserta lo que falte.
 */
function asegurarClientesBase() {
  const carbonorca = db
    .prepare("SELECT id FROM cliente WHERE codigo_cliente = '101420' OR alias_pestana = 'CARBONORCA'")
    .get();
  if (!carbonorca) {
    db.prepare(
      `INSERT INTO cliente (codigo_cliente, rif, nombre_normalizado, alias_pestana, sector_industrial, direccion_fiscal, contacto)
       VALUES ('101420', 'J-095117790', 'C.V.G. CARBONES DEL ORINOCO, C.A. (CARBONORCA)',
               'CARBONORCA', 'Carbón y Coque', 'Zona Industrial Matanzas, Puerto Ordaz', 'Compras Carbonorca')`
    ).run();
    console.log('[DB] Cliente base CARBONORCA creado.');
  }
}

initDatabase();
asegurarClientesBase();
sembrarChunksRag();

module.exports = db;

