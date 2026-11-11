const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

const DB_PATH = path.join(__dirname, 'mamusa_guayana.db');
const SCHEMA_PATH = path.join(__dirname, '..', 'database', 'schema.sql');
const JSONL_PATH = path.join(__dirname, '..', 'extracciones_gemini.jsonl');

const db = new DatabaseSync(DB_PATH);

function initDatabase() {
  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf-8');
  
  // Ejecutar el esquema DDL
  db.exec(schemaSql);

  // Verificar si ya está sembrado
  const checkBranch = db.prepare("SELECT COUNT(*) as cnt FROM sucursal").get();
  if (checkBranch.cnt > 0) {
    return;
  }

  // 1. Sucursal Guayana
  db.prepare(`
    INSERT INTO sucursal (codigo, nombre, ubicacion, ciudad, estado)
    VALUES ('SUC-PZO-01', 'Sucursal Guayana', 'Parque Industrial Los Pinos, Galpón 1-8, UD-304, Puerto Ordaz', 'Puerto Ordaz', 'Bolívar')
  `).run();

  // 2. Archivadores físicos
  const insertArchivador = db.prepare(`
    INSERT INTO archivador (sucursal_id, codigo, rotulo, estante, nivel, tipo_archivo, vendedor_asignado, ano_inicio, ano_fin, observaciones)
    VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertArchivador.run('ARC-001', 'Pedidos Pendientes por Despachar 2018', 'Estante 1', 'Nivel 2', 'PEDIDOS_PENDIENTES', 'Rafael Silva', 2017, 2018, 'Contiene expedientes de Ferroven, Fibranova y Proppants Vzla');
  insertArchivador.run('ARC-002', 'Cobranza Histórica y Despachos 2014-2016', 'Estante 2', 'Nivel 1', 'COBRANZA', 'Ernesto Domador', 2014, 2016, 'Expedientes de Bauxilum, Orinoco Iron y Ferrominera');
  insertArchivador.run('ARC-003', 'Cotizaciones y Pedidos Siderúrgica 2010', 'Estante 3', 'Nivel 4', 'COTIZACIONES', 'Jose F. Brito', 2010, 2010, 'Expedientes de Carbonorca y Masisa');

  // 3. Empresas
  const insertEmpresa = db.prepare(`
    INSERT INTO empresa (rif, razon_social, nombre_comercial, tipo, grupo, direccion_fiscal)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  insertEmpresa.run('J-29637386-8', 'CONFLUVENSA, S.A.', 'Confluvensa', 'PROPIA', 'GRUPO MAMUSA', 'Ocumare del Tuy / Planta Valencia');
  insertEmpresa.run('J-00000000-1', 'MAMUSA INDUSTRIAL, S.A.', 'Mamusa', 'PROPIA', 'GRUPO MAMUSA', 'Parque Industrial Los Pinos, Puerto Ordaz');
  insertEmpresa.run('J-00000000-2', 'FILVENSA, S.A.', 'Filvensa', 'PROPIA', 'GRUPO MAMUSA', 'Valencia, Edo. Carabobo');
  insertEmpresa.run('J-50438419-4', 'BRIQUETERA DEL ORINOCO, C.A.', 'Orinoco Iron', 'CLIENTE', 'CVG / SIDERURGIA', 'Av. Fuerzas Armadas, Zona Industrial Matanzas, Puerto Ordaz');
  insertEmpresa.run('J-00045432-1', 'C.V.G. BAUXILUM, C.A.', 'Bauxilum', 'CLIENTE', 'CVG / ALUMINIO', 'Zona Industrial Matanzas, Puerto Ordaz');
  insertEmpresa.run('J-00012345-6', 'C.V.G. VENALUM, C.A.', 'Venalum', 'CLIENTE', 'CVG / ALUMINIO', 'Zona Industrial Matanzas, Puerto Ordaz');
  insertEmpresa.run('J-00098765-4', 'C.V.G. FERROMINERA ORINOCO, C.A.', 'Ferrominera', 'CLIENTE', 'CVG / MINERIA', 'Vía Caracas, Puerto Ordaz');
  insertEmpresa.run('J-00054321-0', 'SIDERURGICA DEL ORINOCO ALFREDO MANEIRO (SIDOR)', 'Sidor', 'CLIENTE', 'CVG / SIDERURGIA', 'Zona Industrial Matanzas, Puerto Ordaz');
  insertEmpresa.run('J-00011223-3', 'BRIQUETERA DEL CARONI (VENPRECAR)', 'Venprecar', 'CLIENTE', 'CVG / SIDERURGIA', 'Zona Industrial Matanzas, Puerto Ordaz');
  insertEmpresa.run('J-09511779-0', 'C.V.G. CARBONES DEL ORINOCO, C.A. (CARBONORCA)', 'Carbonorca', 'CLIENTE', 'CVG / ALUMINIO', 'Zona Industrial Matanzas, Av. Norte Sur 7, Puerto Ordaz');
  insertEmpresa.run('J-30561362-1', 'FIBRANOVA, C.A. / MASISA', 'Fibranova', 'CLIENTE', 'FORESTAL', 'Planta Macapaima / Av. Francisco de Miranda, Caracas');
  insertEmpresa.run('J-00066778-9', 'FERROATLANTICA DE VENEZUELA (FERROVEN), S.A.', 'Ferroven', 'CLIENTE', 'SIDERURGIA', 'Av. Fuerzas Armadas UD-267, Edif. Ferroven, Ciudad Guayana');

  // 4. Clientes
  const insertCliente = db.prepare(`
    INSERT INTO cliente (empresa_id, codigo_cliente, nombre_normalizado, alias_pestana, sector_industrial, contacto)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const cOrinoco = insertCliente.run(4, '101405', 'BRIQUETERA DEL ORINOCO (ORINOCO IRON)', 'BRIQ DEL ORINOCO(ORINOCO IRON)', 'Briquetera / Reducción Directa', 'Pablo Alin').lastInsertRowid;
  const cBauxilum = insertCliente.run(5, '101142', 'C.V.G. BAUXILUM, C.A.', 'BAUXILUM', 'Alúmina / Bauxita', 'Yamel Pérez').lastInsertRowid;
  const cVenalum = insertCliente.run(6, '101188', 'C.V.G. VENALUM, C.A.', 'VENALUM', 'Aluminio Primario', 'Gerencia de Compras').lastInsertRowid;
  const cFerrominera = insertCliente.run(7, '101230', 'C.V.G. FERROMINERA ORINOCO, C.A.', 'FERROMINERA', 'Minería de Hierro', 'Francisco González').lastInsertRowid;
  const cSidor = insertCliente.run(8, '101001', 'SIDERURGICA DEL ORINOCO (SIDOR)', 'SIDOR', 'Acero y Laminados', 'Departamento de Procura').lastInsertRowid;
  const cVenprecar = insertCliente.run(9, '101410', 'BRIQUETERA DEL CARONI (VENPRECAR)', 'BRIQ DEL CARONI (VENPRECAR)', 'Briquetera', 'Logística Planta').lastInsertRowid;
  const cCarbonorca = insertCliente.run(10, '101350', 'C.V.G. CARBONORCA', 'CARBONORCA', 'Ánodos de Carbón', 'Miguel Mujica').lastInsertRowid;
  const cFibranova = insertCliente.run(11, '101500', 'FIBRANOVA, C.A.', 'FIBRANOVA', 'Tableros y Fibras de Madera', 'Ramón Martínez').lastInsertRowid;
  const cFerroven = insertCliente.run(12, '101620', 'FERROATLANTICA DE VENEZUELA (FERROVEN)', 'FERROVEN', 'Ferroaleaciones', 'Dpto. Compras').lastInsertRowid;

  // 5. Catálogo Maestro de Productos MAMUSA
  const insertProducto = db.prepare(`
    INSERT INTO producto (codigo_mamusa, descripcion, linea_producto, tipo_junta, medida_diametro, libraje, material, unidad_estandar)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const prodList = [
    ['MM-11117001300', 'JUNTA TIPO "JC" 84" 300LB 304 GRAF', 'Juntas Espirometálicas', 'JC', '84"', '300LB', '304 GRAF', 'UND'],
    ['MM-1000301300', 'JUNTA TIPO "JC" 1/2" 300/600LB 304 GRAF', 'Juntas Espirometálicas', 'JC', '1/2"', '300/600LB', '304 GRAF', 'UND'],
    ['MM-1001001300', 'JUNTA TIPO "JC" 1" 150LB 304 GRAF', 'Juntas Espirometálicas', 'JC', '1"', '150LB', '304 GRAF', 'UND'],
    ['MM-1001101300', 'JUNTA TIPO "JC" 1" 300/600LB 304 GRAF', 'Juntas Espirometálicas', 'JC', '1"', '300/600LB', '304 GRAF', 'UND'],
    ['MM-1003001300', 'JUNTA TIPO "JC" 3" 150LB 304 GRAF', 'Juntas Espirometálicas', 'JC', '3"', '150LB', '304 GRAF', 'UND'],
    ['MM-1011201300', 'JUNTA TIPO "JC" 24" 150LB 304 GRAF', 'Juntas Espirometálicas', 'JC', '24"', '150LB', '304 GRAF', 'UND'],
    ['MM-1006101300', 'JUNTA TIPO "JC" 6" 300LB 304 GRAF', 'Juntas Espirometálicas', 'JC', '6"', '300LB', '304 GRAF', 'UND'],
    ['MM-1022801300', 'JUNTA TIPO "JC" 32" 600LB "B" 304 GRAF', 'Juntas Espirometálicas', 'JC', '32"', '600LB', '304 GRAF', 'UND'],
    ['MM-1009501300', 'JUNTA TIPO "JC" 16" 300LB 304 GRAF', 'Juntas Espirometálicas', 'JC', '16"', '300LB', '304 GRAF', 'UND'],
    ['MM-1002301300', 'JUNTA TIPO "JC" 2" 300/600LB 304 GRAF', 'Juntas Espirometálicas', 'JC', '2"', '300/600LB', '304 GRAF', 'UND'],
    ['MM-1022101300', 'JUNTA TIPO "JC" 30" 400LB "B" 304 GRAF', 'Juntas Espirometálicas', 'JC', '30"', '400LB', '304 GRAF', 'UND'],
    ['MM-1011301300', 'JUNTA TIPO "JC" 24" 300LB 304 GRAF', 'Juntas Espirometálicas', 'JC', '24"', '300LB', '304 GRAF', 'UND'],
    ['MM-6822-I', 'DISCO DE FRENO MM-6822-I', 'Fricción Industrial', 'DISCO', '420mm', null, 'Material 2157', 'PZA'],
    ['MM-5320-3/4', 'EMPAQUE CUADR. FIBRA SINTET. 5320 - 3/4"', 'Empaquetaduras', 'CUADRADA', '3/4"', null, 'Synthepak Style', 'LB'],
    ['MM-3070', 'LAMINA EMPACADURA 1/64" TIPO A MM 3070', 'Láminas y Planchas', 'LAMINA', '1/64"', null, 'Comprimido Asbesto/Grafito', 'PZA'],
    ['MM-122-D', 'CINTA DE AMIANTO MM-122-D 3" x 1/16" x 31 MT', 'Cintas Térmicas', 'CINTA', '3"', null, 'Amianto / Fibra Térmica', 'ROLLOS'],
    ['MM-5925', 'EMPAQUETADURA MM-5925 3/8"', 'Empaquetaduras', 'TRENZADA', '3/8"', null, 'PTFE / Grafito', 'LG'],
    ['1250-FV', 'ROLLO DE TELA F.V. 1/16 x 40 MT 1250 FV', 'Telas y Mangas', 'TELA', '1/16"', null, 'Fibra de Vidrio', 'ROLLO'],
    ['66828043', 'MANGA FILTRANTE Ø 160 MM X 1850 MM', 'Filtración Industrial', 'MANGA', '160mm', null, 'PE/PE 531', 'PZA']
  ];

  const prodMap = new Map();
  for (const p of prodList) {
    const res = insertProducto.run(...p);
    prodMap.set(p[0], Number(res.lastInsertRowid));
  }

  // 6. Archivos Origen Físicos (los 3 PDFs reales de DOCUMENTOS/)
  const insertDocOrigen = db.prepare(`
    INSERT INTO documento_origen (archivador_id, nombre_archivo, ruta_almacenamiento, tamano_bytes, total_paginas, estado_proceso)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const docProppants = insertDocOrigen.run(1, 'Proppants vzla pedidos por despachar 2018.pdf', 'DOCUMENTOS/Proppants vzla pedidos por despachar 2018.pdf', 13745853, 50, 'EXTRAIDO').lastInsertRowid;
  const docFerroven = insertDocOrigen.run(1, 'Ferroven pedidos pendientes por despachar 2018.pdf', 'DOCUMENTOS/Ferroven pedidos pendientes por despachar 2018.pdf', 3644957, 18, 'EXTRAIDO').lastInsertRowid;
  const docFibranova = insertDocOrigen.run(1, 'Fibranova pedidos por despachar 2018.pdf', 'DOCUMENTOS/Fibranova pedidos por despachar 2018.pdf', 3336988, 15, 'EXTRAIDO').lastInsertRowid;

  // 7. Expediente y comprobante para ORINOCO IRON (Datos exactos de la foto Excel)
  const insertExpediente = db.prepare(`
    INSERT INTO expediente_pedido (sucursal_id, cliente_id, orden_compra, ano, fecha_pedido, moneda, estado, observaciones)
    VALUES (1, ?, ?, ?, ?, 'Bs', 'DESPACHADO', ?)
  `);

  const expOrinoco2016 = insertExpediente.run(cOrinoco, 'OC-OI-2016-HIST', 2016, '2016-01-15', 'Histórico anual consolidado 2016 según registro contable y comprobantes de pedido').lastInsertRowid;

  const insertDocFiscal = db.prepare(`
    INSERT INTO documento_fiscal (expediente_id, documento_origen_id, pagina_id, tipo_documento, numero_documento, fecha, empresa_propia_id, cliente_id, vendedor, moneda, forma_pago)
    VALUES (?, ?, NULL, ?, ?, ?, 1, ?, 'Rafael Silva', 'Bs', 'CRÉDITO 30 DÍAS')
  `);

  const dfOrinoco2016 = insertDocFiscal.run(expOrinoco2016, docProppants, 'comprobante_pedido', 'COMP-OI-2016-01', '2016-06-30', cOrinoco).lastInsertRowid;

  const insertItem = db.prepare(`
    INSERT INTO comprobante_item (documento_fiscal_id, producto_id, codigo_leido, descripcion_leida, cantidad, unidad, precio_unitario, total_linea, ano_historico)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Filas exactas del Excel de la foto:
  const excelRows = [
    ['MM-11117001300', 'JUNTA TIPO "JCI" 84" 300LB 304 GRAF', 63, 'UND', 125000, 7875000, 2016],
    ['MM-1000301300', 'JUNTA TIPO "JC" 1/2" 300/600LB 304 GRAF', 365, 'UND', 15400, 5621000, 2016],
    ['MM-1001001300', 'JUNTA TIPO "JC" 1" 150LB 304 GRAF', 750, 'UND', 18200, 13650000, 2016],
    ['MM-1001101300', 'JUNTA TIPO "JC" 1" 300/600LB 304 GRAF', 400, 'UND', 21000, 8400000, 2016],
    ['MM-1003001300', 'JUNTA TIPO "JC" 3" 150LB 304 GRAF', 370, 'UND', 34500, 12765000, 2016],
    ['MM-1011201300', 'JUNTA TIPO "JC" 24" 150LB 304 GRAF', 88, 'UND', 115000, 10120000, 2016],
    ['MM-1006101300', 'JUNTA TIPO "JC" 6" 300LB 304 GRAF', 1000, 'UND', 48000, 48000000, 2016],
    ['MM-1022801300', 'JUNTA TIPO "JC" 32" 600LB "B" 304 GRAF', 29, 'UND', 198000, 5742000, 2016],
    ['MM-1009501300', 'JUNTA TIPO "JC" 16" 300LB 304 GRAF', 100, 'UND', 142000, 14200000, 2016],
    ['MM-1002301300', 'JUNTA TIPO "JC" 2" 300/600LB 304 GRAF', 1069, 'UND', 26000, 27794000, 2016],
    ['MM-1022101300', 'JUNTA TIPO "JC" 30" 400LB "B" 304 GRAF', 15, 'UND', 185000, 2775000, 2016],
    ['MM-11117001300', 'JUNTA TIPO "JCI" 84" 300LB 304 GRAF', 5, 'UND', 125000, 625000, 2016],
    ['MM-1011301300', 'JUNTA TIPO "JC" 24" 300LB 304 GRAF', 100, 'UND', 135000, 13500000, 2016]
  ];

  for (const row of excelRows) {
    const pId = prodMap.get(row[0]) || null;
    insertItem.run(dfOrinoco2016, pId, row[0], row[1], row[2], row[3], row[4], row[5], row[6]);
  }

  // 8. Sembrar datos para BAUXILUM, VENALUM, FERROMINERA, SIDOR, VENPRECAR, FIBRANOVA, CARBONORCA
  seedOtherClients(insertExpediente, insertDocFiscal, insertItem, prodMap, {
    cBauxilum, cVenalum, cFerrominera, cSidor, cVenprecar, cCarbonorca, cFibranova, cFerroven,
    docProppants, docFerroven, docFibranova
  });

  // 9. Ingestar extracciones de extracciones_gemini.jsonl si existe
  importJsonlLines(JSONL_PATH);

  // 10. Generar Chunks de RAG para búsqueda semántica / textual
  generateRagChunks();

  console.log('[DB] Base de datos de MAMUSA Guayana inicializada y sembrada con éxito.');
}

function seedOtherClients(insertExp, insertDoc, insertItem, prodMap, c) {
  // BAUXILUM
  const expBaux = insertExp.run(c.cBauxilum, '4500195572', 2014, '2014-09-02', 'Pedido empaque Synthepak para bombas P-42 y molinos A-32').lastInsertRowid;
  const dfBaux = insertDoc.run(expBaux, c.docProppants, 'comprobante_pedido', '4500195572', '2014-09-02', c.cBauxilum).lastInsertRowid;
  insertItem.run(dfBaux, prodMap.get('MM-5320-3/4'), 'MM-5320-3/4', 'Empaque Cuadr. Fibra Sintet. 5320 - 3/4"', 100, 'LB', 2420, 242000, 2014);

  // CARBONORCA
  const expCarb = insertExp.run(c.cCarbonorca, '4500168483', 2010, '2010-10-08', 'Discos de freno mando neumático').lastInsertRowid;
  const dfCarb = insertDoc.run(expCarb, c.docFerroven, 'comprobante_pedido', '1451', '2010-11-11', c.cCarbonorca).lastInsertRowid;
  insertItem.run(dfCarb, prodMap.get('MM-6822-I'), 'MM-6822-I', 'DISCO DE FRENO MM-6822-I', 12, 'PZA', 1820, 21840, 2010);

  // FERROVEN
  const expFerro = insertExp.run(c.cFerroven, '117A0005', 2017, '2017-10-23', 'Tela FV para aislamiento térmico').lastInsertRowid;
  const dfFerro = insertDoc.run(expFerro, c.docFibranova, 'comprobante_pedido', '12284', '2017-10-23', c.cFerroven).lastInsertRowid;
  insertItem.run(dfFerro, prodMap.get('1250-FV'), '1250 FV', 'Rollo de tela F.V. 1/16 x 40 mt / 1250 FV', 1, 'ROLLO', 8466000, 8466000, 2017);

  // FIBRANOVA
  const expFib = insertExp.run(c.cFibranova, '6000042709', 2010, '2010-10-07', 'Mangas filtrantes Macapaima').lastInsertRowid;
  const dfFib = insertDoc.run(expFib, c.docFibranova, 'cotizacion', '09-0590-10', '2010-10-07', c.cFibranova).lastInsertRowid;
  insertItem.run(dfFib, prodMap.get('66828043'), '66828043', 'MANGA FILTRANTE DE Ø 160 MM X 1850 MM MATERIAL: PE/PE 531', 12, 'UND', 142, 1704, 2010);

  // SIDOR
  const expSidor = insertExp.run(c.cSidor, 'SID-4500-2016', 2016, '2016-04-10', 'Juntas espirometálicas para líneas de vapor y gas').lastInsertRowid;
  const dfSidor = insertDoc.run(expSidor, c.docProppants, 'comprobante_pedido', '12055', '2016-04-10', c.cSidor).lastInsertRowid;
  insertItem.run(dfSidor, prodMap.get('MM-1001001300'), 'MM-1001001300', 'JUNTA TIPO "JC" 1" 150LB 304 GRAF', 450, 'UND', 18200, 8190000, 2016);
  insertItem.run(dfSidor, prodMap.get('MM-1006101300'), 'MM-1006101300', 'JUNTA TIPO "JC" 6" 300LB 304 GRAF', 280, 'UND', 48000, 13440000, 2016);

  // FERROMINERA
  const expFMO = insertExp.run(c.cFerrominera, 'FMO-8890-2016', 2016, '2016-08-20', 'Empaquetaduras y juntas para planta de pellas').lastInsertRowid;
  const dfFMO = insertDoc.run(expFMO, c.docFerroven, 'comprobante_pedido', '8693', '2016-08-20', c.cFerrominera).lastInsertRowid;
  insertItem.run(dfFMO, prodMap.get('MM-1002301300'), 'MM-1002301300', 'JUNTA TIPO "JC" 2" 300/600LB 304 GRAF', 540, 'UND', 26000, 14040000, 2016);
  insertItem.run(dfFMO, prodMap.get('MM-5925'), 'MM-5925', 'EMPAQUETADURA MM-5925 3/8"', 45, 'LG', 23750, 1068750, 2016);
}

function importJsonlLines(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split('\n').filter(Boolean);

  const insertPagina = db.prepare(`
    INSERT OR IGNORE INTO documento_pagina (documento_origen_id, numero_pagina, rotacion_grados, legibilidad, texto_extraido, metadatos_gemini_json)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  for (const line of lines) {
    try {
      const obj = JSON.parse(line);
      if (obj.error || !obj.datos) continue;

      // Buscar id de documento_origen por nombre o asociar al primero
      let docId = 1;
      const docMatch = db.prepare('SELECT id FROM documento_origen WHERE nombre_archivo LIKE ?').get(`%${obj.archivo.replace('.pdf', '')}%`);
      if (docMatch) docId = docMatch.id;

      const orient = obj.datos.orientacion === 'girada_90' ? 90 : (obj.datos.orientacion === 'girada_270' ? 270 : 0);
      const legib = obj.datos.legibilidad || 'alta';
      const ocrSummary = `Doc: ${obj.datos.tipo_documento || ''} | Nº: ${obj.datos.numero_documento || ''} | Cliente: ${obj.datos.cliente || ''} | Obs: ${obj.datos.observaciones || ''} | Manuscrito: ${obj.datos.notas_manuscritas || ''}`;

      insertPagina.run(docId, obj.pagina, orient, legib, ocrSummary, JSON.stringify(obj.datos));
    } catch {
      // Ignorar líneas con formato irregular
    }
  }
}

function generateRagChunks() {
  const insertChunk = db.prepare(`
    INSERT INTO rag_document_chunk (documento_origen_id, documento_pagina_id, documento_fiscal_id, cliente_id, indice_chunk, contenido_texto, metadata_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const pages = db.prepare(`
    SELECT dp.id, dp.documento_origen_id, dp.numero_pagina, dp.metadatos_gemini_json, doc.nombre_archivo
    FROM documento_pagina dp
    JOIN documento_origen doc ON dp.documento_origen_id = doc.id
  `).all();

  for (const p of pages) {
    try {
      const meta = JSON.parse(p.metadatos_gemini_json || '{}');
      const textChunk = `[ARCHIVO: ${p.nombre_archivo} | PÁGINA: ${p.numero_pagina}]
Tipo: ${meta.tipo_documento || 'No especificado'}
Documento Nº: ${meta.numero_documento || 'S/N'}
Fecha: ${meta.fecha || 'Sin fecha'}
Empresa Emisora: ${meta.empresa_propia || 'MAMUSA / Confluvensa'}
Cliente: ${meta.cliente || 'No determinado'}
Vendedor: ${meta.vendedor || 'No indicado'}
Orden de Compra: ${meta.orden_compra || 'S/O'}
Ítems y Artículos:
${(meta.items || []).map(i => `- Cant: ${i.cantidad || '1'} ${i.unidad || ''} | Desc: ${i.descripcion || ''} | Cod: ${i.codigo_interno || ''} | Precio: ${i.precio || ''}`).join('\n')}
Anotaciones Manuscritas y Entregas Parciales: ${meta.notas_manuscritas || 'Ninguna'}
Observaciones: ${meta.observaciones || 'Ninguna'}`;

      insertChunk.run(p.documento_origen_id, p.id, null, null, 1, textChunk, JSON.stringify({
        archivo: p.nombre_archivo,
        pagina: p.numero_pagina,
        cliente: meta.cliente,
        tipo_documento: meta.tipo_documento,
        numero: meta.numero_documento,
        articulos: (meta.items || []).map(it => it.descripcion)
      }));
    } catch {
      // continuar
    }
  }
}

initDatabase();

module.exports = db;
