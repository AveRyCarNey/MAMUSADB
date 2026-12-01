-- =====================================================================
-- ESQUEMA DE BASE DE DATOS: MAMUSA INDUSTRIAL S.A. / CONFLUVENSA S.A.
-- SUCURSAL GUAYANA — DIGITALIZACIÓN MULTI-DOCUMENTO Y COMPROBANTES
-- =====================================================================

CREATE TABLE IF NOT EXISTS sucursal (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    codigo VARCHAR(20) NOT NULL UNIQUE,
    nombre VARCHAR(100) NOT NULL,
    ubicacion VARCHAR(255) NOT NULL,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tomo (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sucursal_id INTEGER NOT NULL REFERENCES sucursal(id),
    codigo_tomo VARCHAR(50) NOT NULL UNIQUE,
    titulo VARCHAR(150) NOT NULL,
    ano INTEGER NOT NULL,
    categoria VARCHAR(50) DEFAULT 'PEDIDOS',
    estante VARCHAR(50),
    nivel VARCHAR(50),
    nombre_archivo_pdf VARCHAR(255),
    ruta_pdf VARCHAR(500),
    total_paginas INTEGER DEFAULT 0,
    estado_digitalizacion VARCHAR(30) DEFAULT 'DIGITALIZADO',
    observaciones TEXT,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS cliente (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    codigo_cliente VARCHAR(50) NOT NULL UNIQUE,
    rif VARCHAR(25) NOT NULL,
    nombre_normalizado VARCHAR(150) NOT NULL,
    alias_pestana VARCHAR(50) NOT NULL,
    sector_industrial VARCHAR(100),
    direccion_fiscal TEXT,
    contacto VARCHAR(100),
    telefono VARCHAR(50),
    email VARCHAR(100),
    activo BOOLEAN DEFAULT 1
);

CREATE TABLE IF NOT EXISTS pedido (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tomo_id INTEGER NOT NULL REFERENCES tomo(id) ON DELETE CASCADE,
    cliente_id INTEGER NOT NULL REFERENCES cliente(id),
    numero_pedido_interno VARCHAR(50),
    orden_compra_cliente VARCHAR(50),
    ano INTEGER NOT NULL,
    fecha_pedido DATE,
    moneda VARCHAR(15) DEFAULT 'Bs',
    subtotal DECIMAL(18, 2) DEFAULT 0,
    alicuota_iva DECIMAL(5, 2) DEFAULT 12,
    monto_iva DECIMAL(18, 2) DEFAULT 0,
    monto_total DECIMAL(18, 2) DEFAULT 0,
    forma_pago VARCHAR(100),
    estado_despacho VARCHAR(30) DEFAULT 'PENDIENTE_DESPACHAR',
    vendedor VARCHAR(100),
    comprador VARCHAR(100),
    observaciones TEXT,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- DOCUMENTOS ESPECÍFICOS DEL EXPEDIENTE (Identificación por OCR)
-- COMPROBANTE_PEDIDO, ORDEN_PEDIDO, COTIZACION, CLAUSULAS, AUTORIZACION_SALIDA, NOTA_ENTREGA
CREATE TABLE IF NOT EXISTS documento_pedido (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pedido_id INTEGER NOT NULL REFERENCES pedido(id) ON DELETE CASCADE,
    tipo_documento VARCHAR(50) NOT NULL,
    numero_documento VARCHAR(50),
    fecha_emision DATE,
    pagina_inicio INTEGER DEFAULT 1,
    pagina_fin INTEGER DEFAULT 1,
    empresa_emisora VARCHAR(100) DEFAULT 'CONFLUVENSA S.A.',
    rif_emisor VARCHAR(25) DEFAULT 'J-29637386-8',
    -- Campos específicos del Comprobante de Pedido físico Confluvensa/Mamusa:
    cliente_nombre VARCHAR(150),
    cliente_codigo VARCHAR(50),
    cliente_direccion TEXT,
    vendedor_nombre VARCHAR(100),
    observaciones_pie TEXT,
    st VARCHAR(50),                         -- S.T.
    cst VARCHAR(50),                        -- C.S.T.
    ne_nota_entrega VARCHAR(50),            -- N/E
    forma_pago VARCHAR(100),                -- 1. FORMA DE PAGO: CREDITO 30 DÍAS
    orden_compra_ref VARCHAR(100),          -- 2. O/C/ Nº: OC-0012007
    fecha_entrega_prometida VARCHAR(50),    -- 3. ENTREGA: 11-07-2014
    transporte VARCHAR(50),                 -- 4. TRANSPORTE: NUESTRO
    firma_vendedor BOOLEAN DEFAULT 1,
    firma_sello_cliente BOOLEAN DEFAULT 0,
    subtotal DECIMAL(18, 2),
    iva DECIMAL(18, 2),
    total DECIMAL(18, 2),
    -- OCR y Trazabilidad:
    orientacion VARCHAR(20) DEFAULT 'normal',
    legibilidad VARCHAR(20) DEFAULT 'alta',
    texto_ocr_completo TEXT,
    notas_manuscritas TEXT,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- RENGLONES / LÍNEAS DE ARTÍCULOS
CREATE TABLE IF NOT EXISTS pedido_item (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pedido_id INTEGER NOT NULL REFERENCES pedido(id) ON DELETE CASCADE,
    documento_pedido_id INTEGER REFERENCES documento_pedido(id) ON DELETE SET NULL,
    numero_linea INTEGER DEFAULT 1,
    codigo_mamusa VARCHAR(50),
    codigo_cliente VARCHAR(50),
    descripcion VARCHAR(255) NOT NULL,
    linea_producto VARCHAR(100),
    tipo_junta VARCHAR(50),
    diametro VARCHAR(50),
    libraje VARCHAR(50),
    material VARCHAR(100),
    cantidad DECIMAL(14, 3) NOT NULL,
    unidad VARCHAR(20) DEFAULT 'UND',
    precio_unitario DECIMAL(18, 2),
    descuento DECIMAL(5, 2) DEFAULT 0,
    neto DECIMAL(18, 2),
    total_linea DECIMAL(18, 2),
    ano_historico INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS entrega_parcial (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pedido_id INTEGER NOT NULL REFERENCES pedido(id) ON DELETE CASCADE,
    pedido_item_id INTEGER REFERENCES pedido_item(id) ON DELETE CASCADE,
    cantidad_entregada DECIMAL(14, 3) NOT NULL,
    numero_factura VARCHAR(50),
    fecha_entrega DATE,
    receptor_firma VARCHAR(100),
    notas_manuscritas TEXT,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS ocr_registro (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tomo_id INTEGER REFERENCES tomo(id) ON DELETE CASCADE,
    nombre_archivo VARCHAR(255) NOT NULL,
    tamano_bytes BIGINT,
    total_paginas INTEGER,
    caracteres_extraidos INTEGER,
    tablas_detectadas INTEGER,
    documentos_identificados TEXT,
    estado VARCHAR(30) DEFAULT 'COMPLETO',
    payload_json TEXT,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS rag_document_chunk (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tomo_id INTEGER NOT NULL REFERENCES tomo(id) ON DELETE CASCADE,
    pedido_id INTEGER REFERENCES pedido(id) ON DELETE CASCADE,
    documento_pedido_id INTEGER REFERENCES documento_pedido(id) ON DELETE CASCADE,
    indice_chunk INTEGER NOT NULL,
    contenido_texto TEXT NOT NULL,
    metadata_json TEXT,
    embedding_vector TEXT,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ---------------------------------------------------------------------
-- Índice léxico FTS5 (búsqueda textual sobre los chunks).
--
-- Tabla FTS5 de contenido externo: el texto vive en rag_document_chunk y
-- rag_document_chunk_fts solo guarda el índice invertido. content_rowid='id'
-- garantiza que rowid FTS == rag_document_chunk.id.
--
-- unicode61 con remove_diacritics 2: 'ESPIROMETÁLICA' se indexa como
-- 'espirometalica' y 'Orinoco Iron' como 'orinoco iron', sin normalizar en JS.
-- Los guiones y barras se separan, así 'MM-11117001300' produce 'mm' y
-- '11117001300', y '32' queda indexado como término independiente.
-- ---------------------------------------------------------------------
CREATE VIRTUAL TABLE IF NOT EXISTS rag_document_chunk_fts USING fts5(
    contenido_texto,
    metadata_json,
    content='rag_document_chunk',
    content_rowid='id',
    tokenize='unicode61 remove_diacritics 2'
);

-- Sincronización índice <-> tabla de contenido. En FTS5 de contenido externo
-- hay que mantener el índice a mano con los comandos 'delete'/'insert'.
-- Los trigger de borrado usan IFNULL porque contenido_texto puede llegar nulo
-- y un NULL en el comando 'delete' desincronizaría el índice.
CREATE TRIGGER IF NOT EXISTS rag_chunk_lex_ai AFTER INSERT ON rag_document_chunk
BEGIN
    INSERT INTO rag_document_chunk_fts(rowid, contenido_texto, metadata_json)
    VALUES (new.id, IFNULL(new.contenido_texto, ''), IFNULL(new.metadata_json, ''));
END;

CREATE TRIGGER IF NOT EXISTS rag_chunk_lex_ad AFTER DELETE ON rag_document_chunk
BEGIN
    INSERT INTO rag_document_chunk_fts(rag_document_chunk_fts, rowid, contenido_texto, metadata_json)
    VALUES ('delete', old.id, IFNULL(old.contenido_texto, ''), IFNULL(old.metadata_json, ''));
END;

CREATE TRIGGER IF NOT EXISTS rag_chunk_lex_au AFTER UPDATE OF contenido_texto, metadata_json ON rag_document_chunk
BEGIN
    INSERT INTO rag_document_chunk_fts(rag_document_chunk_fts, rowid, contenido_texto, metadata_json)
    VALUES ('delete', old.id, IFNULL(old.contenido_texto, ''), IFNULL(old.metadata_json, ''));
    INSERT INTO rag_document_chunk_fts(rowid, contenido_texto, metadata_json)
    VALUES (new.id, IFNULL(new.contenido_texto, ''), IFNULL(new.metadata_json, ''));
END;

CREATE VIEW IF NOT EXISTS v_historico_anual_cliente AS
SELECT 
    c.id AS cliente_id,
    c.codigo_cliente,
    c.nombre_normalizado AS cliente_nombre,
    c.alias_pestana,
    pi.ano_historico AS ano,
    COALESCE(pi.codigo_mamusa, 'S/C') AS codigo_articulo,
    pi.descripcion AS descripcion_articulo,
    (COALESCE(pi.codigo_mamusa, 'S/C') || ' - ' || pi.descripcion) AS articulo_completo,
    SUM(pi.cantidad) AS cantidad_historica_anual,
    pi.unidad,
    t.id AS tomo_id,
    t.titulo AS tomo_titulo,
    t.ano AS tomo_ano,
    t.nombre_archivo_pdf AS archivo_origen
FROM pedido_item pi
JOIN pedido p ON pi.pedido_id = p.id
JOIN cliente c ON p.cliente_id = c.id
JOIN tomo t ON p.tomo_id = t.id
GROUP BY 
    c.id, c.codigo_cliente, c.nombre_normalizado, c.alias_pestana,
    pi.ano_historico, codigo_articulo, descripcion_articulo, pi.unidad
ORDER BY 
    pi.ano_historico DESC, cantidad_historica_anual DESC;
