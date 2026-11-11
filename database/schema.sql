-- =====================================================================
-- ESQUEMA DE BASE DE DATOS: MAMUSA INDUSTRIAL S.A. (SUCURSAL GUAYANA)
-- MODELO CENTRADO EN TOMOS, CLIENTES, EXPEDIENTES DE PEDIDO Y OCR
-- =====================================================================

-- 1. SUCURSAL (Sede local única Guayana / Puerto Ordaz)
CREATE TABLE IF NOT EXISTS sucursal (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    codigo VARCHAR(20) NOT NULL UNIQUE,       -- 'SUC-GUAYANA'
    nombre VARCHAR(100) NOT NULL,             -- 'Sucursal Guayana'
    ubicacion VARCHAR(255) NOT NULL,          -- 'Parque Industrial Los Pinos, Puerto Ordaz'
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. TOMOS (Unidad física de archivo principal: Título + Año)
-- Ejemplo: "Pedidos Pendientes por Despachar" (2018)
CREATE TABLE IF NOT EXISTS tomo (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sucursal_id INTEGER NOT NULL REFERENCES sucursal(id),
    codigo_tomo VARCHAR(50) NOT NULL UNIQUE,  -- 'TOMO-2018-PENDIENTES', 'TOMO-2016-COBRANZA'
    titulo VARCHAR(150) NOT NULL,             -- 'Pedidos Pendientes por Despachar'
    ano INTEGER NOT NULL,                     -- 2018, 2016, 2010
    categoria VARCHAR(50) DEFAULT 'PEDIDOS',  -- 'PEDIDOS', 'COBRANZA', 'COTIZACIONES', 'FACTURACION'
    estante VARCHAR(50),                      -- 'Estante 1'
    nivel VARCHAR(50),                        -- 'Nivel 2'
    nombre_archivo_pdf VARCHAR(255),          -- 'Proppants vzla pedidos por despachar 2018.pdf'
    ruta_pdf VARCHAR(500),                    -- 'DOCUMENTOS/...'
    total_paginas INTEGER DEFAULT 0,
    estado_digitalizacion VARCHAR(30) DEFAULT 'DIGITALIZADO', -- 'PENDIENTE', 'DIGITALIZADO', 'OCR_COMPLETO'
    observaciones TEXT,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 3. CLIENTES (Empresas compradoras / receptoras de mercancía)
-- Ejemplo: Briquetera del Orinoco, Ferrominera, Bauxilum, Sidor, Ferroven
CREATE TABLE IF NOT EXISTS cliente (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    codigo_cliente VARCHAR(50) NOT NULL UNIQUE, -- '101405' (Orinoco Iron), '101142' (Bauxilum)
    rif VARCHAR(25) NOT NULL,                   -- 'J-50438419-4', 'J-095117790'
    nombre_normalizado VARCHAR(150) NOT NULL,   -- 'BRIQUETERA DEL ORINOCO (ORINOCO IRON)'
    alias_pestana VARCHAR(50) NOT NULL,         -- 'BRIQ DEL ORINOCO(ORINOCO IRON)'
    sector_industrial VARCHAR(100),             -- 'Briquetera', 'Siderúrgica', 'Aluminio', 'Minería'
    direccion_fiscal TEXT,
    contacto VARCHAR(100),
    telefono VARCHAR(50),
    email VARCHAR(100),
    activo BOOLEAN DEFAULT 1
);

-- 4. EXPEDIENTES DE PEDIDO (Agrupador de compra / transacción)
-- Un pedido pertenece a un Tomo y a un Cliente específico
CREATE TABLE IF NOT EXISTS pedido (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tomo_id INTEGER NOT NULL REFERENCES tomo(id) ON DELETE CASCADE,
    cliente_id INTEGER NOT NULL REFERENCES cliente(id),
    numero_pedido_interno VARCHAR(50),        -- 'PED-2016-101405-01'
    orden_compra_cliente VARCHAR(50),         -- '4500168483', '4550051039', '117A0005'
    ano INTEGER NOT NULL,                     -- 2018, 2016
    fecha_pedido DATE,
    moneda VARCHAR(15) DEFAULT 'Bs',          -- 'Bs', 'Bs.F', 'USD'
    subtotal DECIMAL(18, 2) DEFAULT 0,
    alicuota_iva DECIMAL(5, 2) DEFAULT 12,    -- 7%, 12%, 16%
    monto_iva DECIMAL(18, 2) DEFAULT 0,
    monto_total DECIMAL(18, 2) DEFAULT 0,
    forma_pago VARCHAR(100),                  -- 'CONTADO', 'CRÉDITO 30 DÍAS'
    estado_despacho VARCHAR(30) DEFAULT 'PENDIENTE_DESPACHAR', -- 'PENDIENTE_DESPACHAR', 'PARCIAL', 'DESPACHADO'
    vendedor VARCHAR(100),                    -- 'Rafael Silva', 'Ernesto Domador', 'V21'
    comprador VARCHAR(100),                   -- 'Miguel Mujica', 'Pablo Alin'
    observaciones TEXT,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 5. DOCUMENTOS QUE COMPONEN EL PEDIDO
-- Se dividen en: Comprobante de pedido, Orden de compra/pedido, Cotización, Cláusulas, Nota de entrega
CREATE TABLE IF NOT EXISTS documento_pedido (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pedido_id INTEGER NOT NULL REFERENCES pedido(id) ON DELETE CASCADE,
    tipo_documento VARCHAR(50) NOT NULL,      -- 'COMPROBANTE_PEDIDO', 'ORDEN_PEDIDO', 'COTIZACION', 'CLAUSULAS', 'NOTA_ENTREGA'
    numero_documento VARCHAR(50),             -- '12337', '4550051039', '09-0590-10'
    fecha_emision DATE,
    pagina_inicio INTEGER DEFAULT 1,
    pagina_fin INTEGER DEFAULT 1,
    empresa_emisora VARCHAR(100) DEFAULT 'CONFLUVENSA S.A. / MAMUSA',
    rif_emisor VARCHAR(25) DEFAULT 'J-29637386-8',
    orientacion VARCHAR(20) DEFAULT 'normal', -- 'normal', 'girada_90', 'girada_270'
    legibilidad VARCHAR(20) DEFAULT 'alta',   -- 'alta', 'media', 'baja'
    texto_ocr_completo TEXT,                  -- OCR de texto y tablas
    notas_manuscritas TEXT,                   -- Entregas parciales manuscritas, sellos, firmas
    ruta_archivo VARCHAR(500),
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 6. RENGLONES / ÍTEMS DEL PEDIDO (Líneas de la tabla)
CREATE TABLE IF NOT EXISTS pedido_item (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pedido_id INTEGER NOT NULL REFERENCES pedido(id) ON DELETE CASCADE,
    documento_pedido_id INTEGER REFERENCES documento_pedido(id) ON DELETE SET NULL,
    numero_linea INTEGER DEFAULT 1,
    codigo_mamusa VARCHAR(50),                -- 'MM-11117001300', 'MM-1000301300', 'MM-6822-I'
    codigo_cliente VARCHAR(50),               -- '4000102218', '66828043'
    descripcion VARCHAR(255) NOT NULL,        -- 'JUNTA TIPO "JC" 84" 300LB 304 GRAF'
    linea_producto VARCHAR(100),              -- 'Juntas Espirometálicas', 'Empaquetaduras', 'Fricción'
    tipo_junta VARCHAR(50),                   -- 'JC', 'JCI', 'CG'
    diametro VARCHAR(50),                     -- '84"', '1/2"', '6"'
    libraje VARCHAR(50),                      -- '150LB', '300LB', '600LB'
    material VARCHAR(100),                    -- '304 GRAF', 'PE/PE 531'
    cantidad DECIMAL(14, 3) NOT NULL,         -- 63.000, 365.000, 1000.000
    unidad VARCHAR(20) DEFAULT 'UND',         -- 'UND', 'PZA', 'ROLLO', 'LG', 'LB'
    precio_unitario DECIMAL(18, 2),
    descuento DECIMAL(5, 2) DEFAULT 0,
    total_linea DECIMAL(18, 2),
    ano_historico INTEGER NOT NULL            -- 2018, 2016
);

-- 7. ENTREGAS PARCIALES (Anotadas a mano en comprobantes físicos)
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

-- 8. REGISTRO DE DIGITALIZACIONES Y RESULTADOS OCR (Auditoría)
CREATE TABLE IF NOT EXISTS ocr_registro (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tomo_id INTEGER REFERENCES tomo(id) ON DELETE CASCADE,
    nombre_archivo VARCHAR(255) NOT NULL,
    tamano_bytes BIGINT,
    total_paginas INTEGER,
    caracteres_extraidos INTEGER,
    tablas_detectadas INTEGER,
    estado VARCHAR(30) DEFAULT 'COMPLETO',    -- 'PROCESANDO', 'COMPLETO', 'ERROR'
    payload_json TEXT,                        -- JSON completo estructurado
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 9. FRAGMENTOS VECTORIALES / SEMÁNTICOS PARA RAG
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

-- =====================================================================
-- VISTAS ANALÍTICAS
-- =====================================================================

-- Vista para la matriz histórica Excel por Cliente y Año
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
