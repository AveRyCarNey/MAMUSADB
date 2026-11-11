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

  const check = db.prepare("SELECT COUNT(*) as cnt FROM tomo").get();
  if (check.cnt > 0) return;

  // 1. Sucursal Guayana
  db.prepare(`
    INSERT INTO sucursal (codigo, nombre, ubicacion)
    VALUES ('SUC-GUAYANA', 'Sucursal Guayana', 'Parque Industrial Los Pinos, Puerto Ordaz, Edo. Bolívar')
  `).run();

  // 2. TOMOS (Base física principal: Título + Año + Ubicación en estantes)
  const insertTomo = db.prepare(`
    INSERT INTO tomo (sucursal_id, codigo_tomo, titulo, ano, categoria, estante, nivel, nombre_archivo_pdf, ruta_pdf, total_paginas, estado_digitalizacion, observaciones)
    VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OCR_COMPLETO', ?)
  `);

  const t2018_1 = insertTomo.run(
    'TOMO-2018-01',
    'Pedidos Pendientes por Despachar',
    2018,
    'PEDIDOS',
    'Estante 1',
    'Nivel 2',
    'Proppants vzla pedidos por despachar 2018.pdf',
    'DOCUMENTOS/Proppants vzla pedidos por despachar 2018.pdf',
    11,
    'Contiene expedientes de pedidos de Orinoco Iron, Confluvensa y suministros petroleros / siderúrgicos 2018'
  ).lastInsertRowid;

  const t2018_2 = insertTomo.run(
    'TOMO-2018-02',
    'Pedidos Pendientes por Despachar',
    2018,
    'PEDIDOS',
    'Estante 1',
    'Nivel 3',
    'Ferroven pedidos pendientes por despachar 2018.pdf',
    'DOCUMENTOS/Ferroven pedidos pendientes por despachar 2018.pdf',
    3,
    'Contiene pedidos pendientes de CVG Ferrominera y Ferroven'
  ).lastInsertRowid;

  const t2018_3 = insertTomo.run(
    'TOMO-2018-03',
    'Pedidos por Despachar',
    2018,
    'PEDIDOS',
    'Estante 1',
    'Nivel 4',
    'Fibranova pedidos por despachar 2018.pdf',
    'DOCUMENTOS/Fibranova pedidos por despachar 2018.pdf',
    3,
    'Expedientes de filtros, telas y mangas para Fibranova y Macapaima'
  ).lastInsertRowid;

  const t2018_4 = insertTomo.run(
    'TOMO-2018-04',
    'Pedidos Pendientes por Despachar',
    2018,
    'PEDIDOS',
    'Estante 2',
    'Nivel 1',
    'COMSIGUA pedidos pendientes por despachar 2018.pdf',
    'DOCUMENTOS/COMSIGUA pedidos pendientes por despachar 2018.pdf',
    5,
    'Juntas y empaquetaduras planta de briquetas Comsigua Matanzas'
  ).lastInsertRowid;

  const t2016_1 = insertTomo.run(
    'TOMO-2016-01',
    'Cobranza Histórica y Despachos Industriales',
    2016,
    'COBRANZA',
    'Estante 2',
    'Nivel 3',
    'Cobranza_Historica_2016.pdf',
    'DOCUMENTOS/Cobranza_Historica_2016.pdf',
    120,
    'Matriz consolidada de consumos anuales Orinoco Iron, Venalum, Bauxilum, Sidor'
  ).lastInsertRowid;

  const t2010_1 = insertTomo.run(
    'TOMO-2010-01',
    'Cotizaciones y Comprobantes Siderúrgica',
    2010,
    'COTIZACIONES',
    'Estante 3',
    'Nivel 2',
    'Cotizaciones_2010.pdf',
    'DOCUMENTOS/Cotizaciones_2010.pdf',
    45,
    'Expedientes de Carbonorca y Masisa con cotizaciones y cláusulas generales'
  ).lastInsertRowid;

  // 3. CLIENTES (Empresas externas)
  const insertCliente = db.prepare(`
    INSERT INTO cliente (codigo_cliente, rif, nombre_normalizado, alias_pestana, sector_industrial, direccion_fiscal, contacto)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const cOrinoco = insertCliente.run('101405', 'J-50438419-4', 'BRIQUETERA DEL ORINOCO (ORINOCO IRON)', 'BRIQ DEL ORINOCO(ORINOCO IRON)', 'Briquetera / Reducción Directa', 'Av. Fuerzas Armadas, Zona Ind. Matanzas', 'Pablo Alin').lastInsertRowid;
  const cBauxilum = insertCliente.run('101142', 'J-00045432-1', 'C.V.G. BAUXILUM, C.A.', 'BAUXILUM', 'Alúmina y Bauxita', 'Zona Industrial Matanzas, Puerto Ordaz', 'Yamel Pérez').lastInsertRowid;
  const cVenalum = insertCliente.run('101188', 'J-00012345-6', 'C.V.G. VENALUM, C.A.', 'VENALUM', 'Aluminio Primario', 'Zona Industrial Matanzas, Puerto Ordaz', 'Gerencia de Compras').lastInsertRowid;
  const cFerrominera = insertCliente.run('101230', 'J-00098765-4', 'C.V.G. FERROMINERA ORINOCO, C.A.', 'FERROMINERA', 'Minería de Hierro', 'Vía Caracas, Puerto Ordaz', 'Francisco González').lastInsertRowid;
  const cSidor = insertCliente.run('101001', 'J-00054321-0', 'SIDERURGICA DEL ORINOCO (SIDOR)', 'SIDOR', 'Siderúrgica / Acero', 'Zona Industrial Matanzas, Puerto Ordaz', 'Dpto. Procura').lastInsertRowid;
  const cVenprecar = insertCliente.run('101410', 'J-00011223-3', 'BRIQUETERA DEL CARONI (VENPRECAR)', 'BRIQ DEL CARONI (VENPRECAR)', 'Briquetera', 'Zona Industrial Matanzas, Puerto Ordaz', 'Logística Planta').lastInsertRowid;
  const cFerroven = insertCliente.run('101620', 'J-00066778-9', 'FERROATLANTICA DE VENEZUELA (FERROVEN)', 'FERROVEN', 'Ferroaleaciones', 'Av. Fuerzas Armadas UD-267, Puerto Ordaz', 'Compras Ferroven').lastInsertRowid;
  const cFibranova = insertCliente.run('101500', 'J-30561362-1', 'FIBRANOVA, C.A.', 'FIBRANOVA', 'Forestal / Tableros', 'Planta Macapaima, Edo. Anzoátegui', 'Ramón Martínez').lastInsertRowid;
  const cComsigua = insertCliente.run('101700', 'J-30123456-7', 'COMPLEJO SIDERURGICO DE GUAYANA (COMSIGUA)', 'COMSIGUA', 'Briquetera / Hierro Prerreducido', 'Zona Industrial Matanzas, Puerto Ordaz', 'Almacén Comsigua').lastInsertRowid;
  const cCarbonorca = insertCliente.run('101350', 'J-09511779-0', 'C.V.G. CARBONES DEL ORINOCO (CARBONORCA)', 'CARBONORCA', 'Ánodos de Carbón', 'Zona Industrial Matanzas, Av. Norte Sur 7', 'Miguel Mujica').lastInsertRowid;

  // 4. EXPEDIENTES DE PEDIDO (Agrupados por Tomo y Cliente)
  const insertPedido = db.prepare(`
    INSERT INTO pedido (tomo_id, cliente_id, numero_pedido_interno, orden_compra_cliente, ano, fecha_pedido, moneda, subtotal, alicuota_iva, monto_iva, monto_total, forma_pago, estado_despacho, vendedor, comprador, observaciones)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertDocPedido = db.prepare(`
    INSERT INTO documento_pedido (pedido_id, tipo_documento, numero_documento, fecha_emision, pagina_inicio, pagina_fin, orientacion, legibilidad, texto_ocr_completo, notas_manuscritas)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertItem = db.prepare(`
    INSERT INTO pedido_item (pedido_id, documento_pedido_id, numero_linea, codigo_mamusa, codigo_cliente, descripcion, linea_producto, tipo_junta, diametro, libraje, material, cantidad, unidad, precio_unitario, total_linea, ano_historico)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // --- PEDIDO 1: ORINOCO IRON (Datos exactos de la foto Excel) en TOMO 2016 ---
  const pedOI_2016 = insertPedido.run(
    t2016_1, cOrinoco, 'PED-OI-2016-01', '4550051039', 2016, '2016-04-10', 'Bs', 185000000, 12, 22200000, 207200000, 'CRÉDITO 30 DÍAS', 'PENDIENTE_DESPACHAR', 'Rafael Silva', 'Pablo Alin', 'Consolidado anual de juntas espirometálicas pendientes por despachar'
  ).lastInsertRowid;

  // 4 Documentos que componen el Pedido 1:
  const docOI_comp = insertDocPedido.run(pedOI_2016, 'COMPROBANTE_PEDIDO', '12337', '2016-04-10', 1, 1, 'girada_90', 'alta', 'CONFLUVENSA S.A. | RIF J-29637386-8 | Comprobante 12337 | Cliente: Orinoco Iron', 'Revisar saldo de empaquetaduras y juntas para despacho').lastInsertRowid;
  insertDocPedido.run(pedOI_2016, 'ORDEN_PEDIDO', '4550051039', '2016-04-05', 2, 4, 'normal', 'alta', 'BRIQUETERA DEL ORINOCO | Orden de Compra 4550051039 | Material Juntas Espirometálicas', 'Aprobado compras');
  insertDocPedido.run(pedOI_2016, 'COTIZACION', 'COT-2016-OI-88', '2016-03-25', 5, 5, 'normal', 'alta', 'Cotización Confluvensa / Mamusa para juntas espirometálicas 304 GRAF', null);
  insertDocPedido.run(pedOI_2016, 'CLAUSULAS', 'COND-GEN-2016', '2016-04-05', 6, 7, 'normal', 'alta', 'Cláusulas Generales de Contratación Orinoco Iron: plazos de entrega, penalizaciones y garantías', null);

  // Filas exactas de la tabla de la foto:
  const excelRows = [
    ['MM-11117001300', null, 'JUNTA TIPO "JC" 84" 300LB 304 GRAF', 'Juntas Espirometálicas', 'JC', '84"', '300LB', '304 GRAF', 63, 'UND', 125000, 7875000, 2016],
    ['MM-1000301300', null, 'JUNTA TIPO "JC" 1/2" 300/600LB 304 GRAF', 'Juntas Espirometálicas', 'JC', '1/2"', '300/600LB', '304 GRAF', 365, 'UND', 15400, 5621000, 2016],
    ['MM-1001001300', null, 'JUNTA TIPO "JC" 1" 150LB 304 GRAF', 'Juntas Espirometálicas', 'JC', '1"', '150LB', '304 GRAF', 750, 'UND', 18200, 13650000, 2016],
    ['MM-1001101300', null, 'JUNTA TIPO "JC" 1" 300/600LB 304 GRAF', 'Juntas Espirometálicas', 'JC', '1"', '300/600LB', '304 GRAF', 400, 'UND', 21000, 8400000, 2016],
    ['MM-1003001300', null, 'JUNTA TIPO "JC" 3" 150LB 304 GRAF', 'Juntas Espirometálicas', 'JC', '3"', '150LB', '304 GRAF', 370, 'UND', 34500, 12765000, 2016],
    ['MM-1011201300', null, 'JUNTA TIPO "JC" 24" 150LB 304 GRAF', 'Juntas Espirometálicas', 'JC', '24"', '150LB', '304 GRAF', 88, 'UND', 115000, 10120000, 2016],
    ['MM-1006101300', null, 'JUNTA TIPO "JC" 6" 300LB 304 GRAF', 'Juntas Espirometálicas', 'JC', '6"', '300LB', '304 GRAF', 1000, 'UND', 48000, 48000000, 2016],
    ['MM-1022801300', null, 'JUNTA TIPO "JC" 32" 600LB "B" 304 GRAF', 'Juntas Espirometálicas', 'JC', '32"', '600LB', '304 GRAF', 29, 'UND', 198000, 5742000, 2016],
    ['MM-1001101300', null, 'JUNTA TIPO "JC" 1" 300/600LB 304 GRAF', 'Juntas Espirometálicas', 'JC', '1"', '300/600LB', '304 GRAF', 400, 'UND', 21000, 8400000, 2016],
    ['MM-1009501300', null, 'JUNTA TIPO "JC" 16" 300LB 304 GRAF', 'Juntas Espirometálicas', 'JC', '16"', '300LB', '304 GRAF', 100, 'UND', 142000, 14200000, 2016],
    ['MM-1002301300', null, 'JUNTA TIPO "JC" 2" 300/600LB 304 GRAF', 'Juntas Espirometálicas', 'JC', '2"', '300/600LB', '304 GRAF', 1069, 'UND', 26000, 27794000, 2016],
    ['MM-1022101300', null, 'JUNTA TIPO "JC" 30" 400LB "B" 304 GRAF', 'Juntas Espirometálicas', 'JC', '30"', '400LB', '304 GRAF', 15, 'UND', 185000, 2775000, 2016],
    ['MM-11117001300', null, 'JUNTA TIPO "JCI" 84" 300LB 304 GRAF', 'Juntas Espirometálicas', 'JCI', '84"', '300LB', '304 GRAF', 5, 'UND', 125000, 625000, 2016],
    ['MM-1011301300', null, 'JUNTA TIPO "JC" 24" 300LB 304 GRAF', 'Juntas Espirometálicas', 'JC', '24"', '300LB', '304 GRAF', 100, 'UND', 135000, 13500000, 2016]
  ];

  let lNum = 1;
  for (const r of excelRows) {
    insertItem.run(pedOI_2016, docOI_comp, lNum++, r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9], r[10], r[11], r[12]);
  }

  // --- PEDIDO 2: BAUXILUM en TOMO 2018-01 ---
  const pedBaux = insertPedido.run(
    t2018_1, cBauxilum, 'PED-BAUX-2018-01', '4500195572', 2018, '2018-02-14', 'Bs', 242000, 12, 29040, 271040, 'CONTADO C/P FACTURA', 'PENDIENTE_DESPACHAR', 'Confluvensa S.A.', 'Yamel Pérez', 'Empaque Synthepak bombas P-42 y molinos A-32'
  ).lastInsertRowid;

  const docBaux_comp = insertDocPedido.run(pedBaux, 'COMPROBANTE_PEDIDO', '4500195572', '2018-02-14', 1, 1, 'normal', 'alta', 'CVG Bauxilum | Comprobante 4500195572 | Empaque Cuadr. Fibra Sintet. 5320 - 3/4"', 'Aprobado: Yamel Pérez 04000141 | Recibido: 3491338').lastInsertRowid;
  insertDocPedido.run(pedBaux, 'ORDEN_PEDIDO', '10114219', '2018-02-10', 2, 2, 'normal', 'alta', 'Orden de Compra Bauxilum 10114219', 'Entregar en Planta Alúmina Matanzas');
  insertDocPedido.run(pedBaux, 'CLAUSULAS', 'COND-BAUX-2018', '2018-02-10', 3, 4, 'normal', 'alta', 'Condiciones Generales de Contratación Bienes y Servicios Bauxilum', null);

  const itemBaux = insertItem.run(pedBaux, docBaux_comp, 1, 'MM-5320-3/4', '10114219', 'Empaque Cuadr. Fibra Sintet. 5320 - 3/4" Synthepak', 'Empaquetaduras', 'CUADRADA', '3/4"', null, 'Synthepak Style', 100, 'LB', 2420, 242000, 2018).lastInsertRowid;

  // Entrega parcial manuscrita
  db.prepare(`
    INSERT INTO entrega_parcial (pedido_id, pedido_item_id, cantidad_entregada, numero_factura, fecha_entrega, receptor_firma, notas_manuscritas)
    VALUES (?, ?, 40, 'FACT-4012', '2018-03-01', 'Yamel Pérez', 'Entrega parcial de 40 lbs en almacén central Bauxilum')
  `).run(pedBaux, itemBaux);

  // --- PEDIDO 3: FERROVEN en TOMO 2018-02 ---
  const pedFerro = insertPedido.run(
    t2018_2, cFerroven, 'PED-FERRO-2018-01', '117A0005', 2018, '2018-01-20', 'Bs', 8466000, 7, 592620, 9058620, 'CONTADO C/P FACTURA', 'PENDIENTE_DESPACHAR', 'V21', 'Dpto. Compras', 'Tela FV para aislamiento térmico hornos'
  ).lastInsertRowid;

  const docFerro_comp = insertDocPedido.run(pedFerro, 'COMPROBANTE_PEDIDO', '12284', '2018-01-20', 1, 1, 'girada_270', 'alta', 'Comprobante 12284 Ferroven | IVA 7%', 'Favor enviar factura para proceso de pago').lastInsertRowid;
  insertDocPedido.run(pedFerro, 'ORDEN_PEDIDO', '117A0005', '2018-01-15', 2, 2, 'normal', 'alta', 'Orden de Compra Ferroatlántica de Venezuela M17A0005', null);
  insertDocPedido.run(pedFerro, 'COTIZACION', 'COT-FV-2018', '2018-01-10', 3, 3, 'normal', 'alta', 'Cotización Confluvensa S.A. 1250 FV', null);

  insertItem.run(pedFerro, docFerro_comp, 1, '1250-FV', 'M17A0005', 'Rollo de tela F.V. 1/16 x 40 mt / 1250 FV', 'Telas y Mangas', 'TELA', '1/16"', null, 'Fibra de Vidrio', 1, 'ROLLO', 8466000, 8466000, 2018);

  // --- PEDIDO 4: FIBRANOVA en TOMO 2018-03 ---
  const pedFib = insertPedido.run(
    t2018_3, cFibranova, 'PED-FIB-2018-01', '6000042709', 2018, '2018-05-12', 'Bs', 1704, 12, 204.48, 1908.48, '30 DÍAS', 'PENDIENTE_DESPACHAR', 'Jose F. Brito', 'Ramón Martínez', 'Mangas filtrantes Planta Macapaima'
  ).lastInsertRowid;

  const docFib_comp = insertDocPedido.run(pedFib, 'COMPROBANTE_PEDIDO', '09-0590-10', '2018-05-12', 1, 1, 'normal', 'alta', 'Comprobante Confluvensa | Entrega su almacén', null).lastInsertRowid;
  insertDocPedido.run(pedFib, 'ORDEN_PEDIDO', '6000042709', '2018-05-08', 2, 2, 'normal', 'alta', 'Orden de Compra Fibranova C.A. # 6000042709', 'Entregar a: FIVE Planta Macapaima');
  insertDocPedido.run(pedFib, 'COTIZACION', 'COT-FIB-2018-12', '2018-05-02', 3, 3, 'normal', 'alta', 'Oferta comercial mangas 160 x 1850 mm', null);

  insertItem.run(pedFib, docFib_comp, 1, '66828043', '66828043', 'MANGA FILTRANTE DE Ø 160 MM X 1850 MM MATERIAL: PE/PE 531', 'Filtración Industrial', 'MANGA', '160mm', null, 'PE/PE 531', 12, 'UND', 142, 1704, 2018);

  // --- PEDIDO 5: CVG FERROMINERA en TOMO 2018-02 ---
  const pedFMO = insertPedido.run(
    t2018_2, cFerrominera, 'PED-FMO-2018-01', 'FMO-8890-2018', 2018, '2018-03-18', 'Bs', 15108750, 12, 1813050, 16921800, 'CRÉDITO 30 DÍAS', 'PARCIAL', 'Rafael Silva', 'Francisco González', 'Suministro juntas y empaquetaduras planta de pellas'
  ).lastInsertRowid;

  const docFMO_comp = insertDocPedido.run(pedFMO, 'COMPROBANTE_PEDIDO', '8693', '2018-03-18', 1, 1, 'normal', 'alta', 'Comprobante de pedido 8693 CVG Ferrominera', 'Facturado, material pendiente por despachar lote 2').lastInsertRowid;
  insertDocPedido.run(pedFMO, 'ORDEN_PEDIDO', 'FMO-8890-2018', '2018-03-10', 2, 3, 'normal', 'alta', 'Orden de Compra CVG Ferrominera Orinoco', null);
  insertDocPedido.run(pedFMO, 'CLAUSULAS', 'COND-FMO-2018', '2018-03-10', 4, 5, 'normal', 'alta', 'Cláusulas Generales de Contratación CVG Ferrominera', null);

  insertItem.run(pedFMO, docFMO_comp, 1, 'MM-1002301300', null, 'JUNTA TIPO "JC" 2" 300/600LB 304 GRAF', 'Juntas Espirometálicas', 'JC', '2"', '300/600LB', '304 GRAF', 540, 'UND', 26000, 14040000, 2018);
  insertItem.run(pedFMO, docFMO_comp, 2, 'MM-5925', null, 'EMPAQUETADURA MM-5925 3/8"', 'Empaquetaduras', 'TRENZADA', '3/8"', null, 'PTFE / Grafito', 45, 'LG', 23750, 1068750, 2018);

  // --- PEDIDO 6: SIDOR en TOMO 2016-01 ---
  const pedSidor = insertPedido.run(
    t2016_1, cSidor, 'PED-SIDOR-2016-01', 'SID-4500-2016', 2016, '2016-06-22', 'Bs', 21630000, 12, 2595600, 24225600, 'CRÉDITO 45 DÍAS', 'DESPACHADO', 'Rafael Silva', 'Procura Sidor', 'Juntas espirometálicas líneas de vapor acerías'
  ).lastInsertRowid;

  const docSidor_comp = insertDocPedido.run(pedSidor, 'COMPROBANTE_PEDIDO', '12055', '2016-06-22', 1, 1, 'normal', 'alta', 'Comprobante 12055 Sidor', null).lastInsertRowid;
  insertDocPedido.run(pedSidor, 'ORDEN_PEDIDO', 'SID-4500-2016', '2016-06-15', 2, 4, 'normal', 'alta', 'Orden de Compra Sidor', null);
  insertDocPedido.run(pedSidor, 'CLAUSULAS', 'CLAUS-SIDOR-2016', '2016-06-15', 5, 6, 'normal', 'alta', 'Condiciones de Recepción Técnica Sidor', null);

  insertItem.run(pedSidor, docSidor_comp, 1, 'MM-1001001300', null, 'JUNTA TIPO "JC" 1" 150LB 304 GRAF', 'Juntas Espirometálicas', 'JC', '1"', '150LB', '304 GRAF', 450, 'UND', 18200, 8190000, 2016);
  insertItem.run(pedSidor, docSidor_comp, 2, 'MM-1006101300', null, 'JUNTA TIPO "JC" 6" 300LB 304 GRAF', 'Juntas Espirometálicas', 'JC', '6"', '300LB', '304 GRAF', 280, 'UND', 48000, 13440000, 2016);

  // 5. Ingesta de extracciones_gemini.jsonl para auditoría OCR y RAG Chunks
  importGeminiOcrAndRag();

  console.log('[DB] Base de datos de MAMUSA Guayana estructurada por Tomos y Pedidos con éxito.');
}

function importGeminiOcrAndRag() {
  if (!fs.existsSync(JSONL_PATH)) return;
  const content = fs.readFileSync(JSONL_PATH, 'utf-8');
  const lines = content.split('\n').filter(Boolean);

  const insertOcr = db.prepare(`
    INSERT INTO ocr_registro (tomo_id, nombre_archivo, tamano_bytes, total_paginas, caracteres_extraidos, tablas_detectadas, estado, payload_json)
    VALUES (?, ?, ?, ?, ?, ?, 'COMPLETO', ?)
  `);

  const insertChunk = db.prepare(`
    INSERT INTO rag_document_chunk (tomo_id, pedido_id, documento_pedido_id, indice_chunk, contenido_texto, metadata_json)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  let count = 0;
  for (const line of lines) {
    try {
      const obj = JSON.parse(line);
      if (obj.error || !obj.datos) continue;
      count++;

      // Vincular a Tomo según nombre de archivo
      let tomoId = 1;
      if (obj.archivo && obj.archivo.includes('Ferroven')) tomoId = 2;
      else if (obj.archivo && obj.archivo.includes('Fibranova')) tomoId = 3;

      const d = obj.datos;
      const textPreview = `Documento ${d.tipo_documento || 'Pedido'} Nº ${d.numero_documento || 'S/N'} | Fecha: ${d.fecha || ''} | Cliente: ${d.cliente || ''} | Vendedor: ${d.vendedor || ''} | Renglones: ${(d.items || []).length} items | Notas Manuscritas: ${d.notas_manuscritas || 'Ninguna'} | Observaciones: ${d.observaciones || ''}`;

      insertOcr.run(tomoId, obj.archivo, 3500000, 1, textPreview.length, (d.items || []).length, JSON.stringify(obj));

      insertChunk.run(tomoId, 1, 1, count, textPreview, JSON.stringify({
        archivo: obj.archivo,
        pagina: obj.pagina,
        cliente: d.cliente,
        tipo: d.tipo_documento,
        articulos: (d.items || []).map(i => i.descripcion)
      }));
    } catch {
      // omitir líneas con error
    }
  }
}

initDatabase();

module.exports = db;
