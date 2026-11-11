-- =====================================================================
-- ESQUEMA DE BASE DE DATOS: MAMUSA INDUSTRIAL S.A.
-- SUCURSAL: GUAYANA / PUERTO ORDAZ (PARQUE INDUSTRIAL LOS PINOS)
-- MODELO: Digitalización de Comprobantes, Trazabilidad, Histórico y RAG
-- =====================================================================

-- 1. SUCURSAL (Sede local única Guayana)
CREATE TABLE IF NOT EXISTS sucursal (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    codigo VARCHAR(20) NOT NULL UNIQUE,       -- 'SUC-PZO-01'
    nombre VARCHAR(100) NOT NULL,             -- 'Sucursal Guayana'
    ubicacion VARCHAR(255) NOT NULL,          -- 'Parque Industrial Los Pinos, Galpón 1-8, Puerto Ordaz, Edo. Bolívar'
    ciudad VARCHAR(50) DEFAULT 'Puerto Ordaz',
    estado VARCHAR(50) DEFAULT 'Bolívar',
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. ARCHIVADORES FÍSICOS (Ubicación real en estantes de la sucursal)
CREATE TABLE IF NOT EXISTS archivador (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sucursal_id INTEGER NOT NULL REFERENCES sucursal(id),
    codigo VARCHAR(30) NOT NULL UNIQUE,       -- 'ARC-001', 'ARC-014'
    rotulo VARCHAR(150) NOT NULL,             -- 'Cobranza 2014-04 a 2014-07', 'Pedidos Pendientes por Despachar 2018'
    estante VARCHAR(50),                      -- 'Estante 2'
    nivel VARCHAR(50),                        -- 'Nivel 3'
    tipo_archivo VARCHAR(50),                 -- 'COBRANZA', 'PEDIDOS_PENDIENTES', 'COTIZACIONES', 'CLIENTE_HISTORICO'
    vendedor_asignado VARCHAR(100),           -- 'Rafael Silva', 'Ernesto Domador'
    ano_inicio INTEGER,
    ano_fin INTEGER,
    observaciones TEXT,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 3. ARCHIVOS DE ORIGEN DIGITALIZADOS (PDFs / Escaneos)
CREATE TABLE IF NOT EXISTS documento_origen (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    archivador_id INTEGER REFERENCES archivador(id),
    nombre_archivo VARCHAR(255) NOT NULL,     -- 'Proppants vzla pedidos por despachar 2018.pdf'
    ruta_almacenamiento VARCHAR(500) NOT NULL,-- 'DOCUMENTOS/Proppants vzla pedidos por despachar 2018.pdf'
    hash_sha256 VARCHAR(64),                  -- Evita duplicidad
    tamano_bytes BIGINT,
    mime_type VARCHAR(100) DEFAULT 'application/pdf',
    total_paginas INTEGER DEFAULT 1,
    estado_proceso VARCHAR(30) DEFAULT 'PENDIENTE', -- 'PENDIENTE', 'OCR_COMPLETO', 'EXTRAIDO', 'ERROR'
    fecha_escaneo TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 4. PÁGINAS DEL DOCUMENTO (Nivel granular para OCR y RAG)
CREATE TABLE IF NOT EXISTS documento_pagina (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    documento_origen_id INTEGER NOT NULL REFERENCES documento_origen(id) ON DELETE CASCADE,
    numero_pagina INTEGER NOT NULL,
    ruta_imagen VARCHAR(500),                 -- Imagen renderizada PNG/JPG
    rotacion_grados INTEGER DEFAULT 0,        -- 0, 90, 180, 270
    legibilidad VARCHAR(20) DEFAULT 'alta',   -- 'alta', 'media', 'baja'
    texto_extraido TEXT,                      -- OCR crudo o texto recuperado
    metadatos_gemini_json TEXT,               -- Payload JSON extraído por Gemini
    fecha_procesamiento TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(documento_origen_id, numero_pagina)
);

-- 5. EMPRESAS (Propias del grupo MAMUSA, Clientes y Proveedores)
CREATE TABLE IF NOT EXISTS empresa (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rif VARCHAR(20) NOT NULL UNIQUE,          -- 'J-29637386-8', 'J-095117790'
    razon_social VARCHAR(200) NOT NULL,       -- 'CONFLUVENSA, S.A.', 'MAMUSA INDUSTRIAL, S.A.'
    nombre_comercial VARCHAR(150),
    tipo VARCHAR(20) NOT NULL,                -- 'PROPIA', 'CLIENTE', 'PROVEEDOR'
    grupo VARCHAR(100),                       -- 'GRUPO MAMUSA', 'CVG', etc.
    direccion_fiscal TEXT,
    telefono VARCHAR(50),
    email VARCHAR(100),
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 6. CLIENTES (Empresas compradoras con códigos y alias de sucursal)
CREATE TABLE IF NOT EXISTS cliente (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    empresa_id INTEGER NOT NULL REFERENCES empresa(id),
    codigo_cliente VARCHAR(50) NOT NULL UNIQUE, -- '101405' (Orinoco Iron), '10114219' (Bauxilum)
    nombre_normalizado VARCHAR(150) NOT NULL,   -- 'BRIQUETERA DEL ORINOCO (ORINOCO IRON)'
    alias_pestana VARCHAR(50) NOT NULL,         -- 'BRIQ DEL ORINOCO(ORINOCO IRON)' (coincide con Excel)
    sector_industrial VARCHAR(100),             -- 'Siderúrgico / Briquetas', 'Aluminio', 'Minería'
    contacto VARCHAR(100),
    telefono VARCHAR(50),
    email VARCHAR(100),
    activo BOOLEAN DEFAULT 1
);

-- 7. CATÁLOGO MAESTRO DE PRODUCTOS MAMUSA
CREATE TABLE IF NOT EXISTS producto (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    codigo_mamusa VARCHAR(50) NOT NULL UNIQUE,  -- 'MM-11117001300', 'MM-1000301300', 'MM-6822-I'
    descripcion VARCHAR(255) NOT NULL,          -- 'JUNTA TIPO "JC" 84" 300LB 304 GRAF'
    linea_producto VARCHAR(100),                -- 'Juntas Espirometálicas', 'Empaquetaduras', 'Láminas', 'Fricción'
    tipo_junta VARCHAR(50),                     -- 'JC', 'JCI', 'CG', 'RM', 'RHO'
    medida_diametro VARCHAR(50),                -- '84"', '1/2"', '1"', '24"', '32"'
    libraje VARCHAR(50),                        -- '150LB', '300LB', '300/600LB', '600LB'
    material VARCHAR(100),                      -- '304 GRAF', '316 GRAF', 'PE/PE 531'
    unidad_estandar VARCHAR(20) DEFAULT 'UND',  -- 'UND', 'PZA', 'ROLLO', 'LG', 'LB'
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 8. EQUIVALENCIAS / CÓDIGOS DE CLIENTE (Mapeo código cliente -> código MAMUSA)
CREATE TABLE IF NOT EXISTS producto_alias_cliente (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    producto_id INTEGER NOT NULL REFERENCES producto(id),
    cliente_id INTEGER NOT NULL REFERENCES cliente(id),
    codigo_cliente VARCHAR(50) NOT NULL,        -- '4000102218', '66828043'
    descripcion_cliente VARCHAR(255),
    UNIQUE(cliente_id, codigo_cliente)
);

-- 9. EXPEDIENTES / ÓRDENES DE PEDIDO
CREATE TABLE IF NOT EXISTS expediente_pedido (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sucursal_id INTEGER NOT NULL REFERENCES sucursal(id),
    cliente_id INTEGER NOT NULL REFERENCES cliente(id),
    orden_compra VARCHAR(50),                  -- '4500168483', '4550051039'
    ano INTEGER NOT NULL,                      -- 2016, 2017, 2018
    fecha_pedido DATE,
    moneda VARCHAR(15) DEFAULT 'Bs',
    estado VARCHAR(30) DEFAULT 'PENDIENTE',    -- 'PENDIENTE', 'DESPACHADO', 'PARCIAL', 'FACTURADO'
    observaciones TEXT,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 10. DOCUMENTOS FISCALES / COMPROBANTES EXTRAÍDOS
CREATE TABLE IF NOT EXISTS documento_fiscal (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    expediente_id INTEGER REFERENCES expediente_pedido(id),
    documento_origen_id INTEGER REFERENCES documento_origen(id),
    pagina_id INTEGER REFERENCES documento_pagina(id),
    tipo_documento VARCHAR(50) NOT NULL,       -- 'comprobante_pedido', 'orden_compra', 'cotizacion', 'factura', 'nota_entrega'
    numero_documento VARCHAR(50),              -- '12337', '4500195572', '1451'
    fecha DATE,
    empresa_propia_id INTEGER REFERENCES empresa(id),
    cliente_id INTEGER REFERENCES cliente(id),
    vendedor VARCHAR(100),                     -- 'RSILVA', 'Ernesto Domador', 'V21'
    comprador VARCHAR(100),
    subtotal DECIMAL(18, 2),
    alicuota_iva DECIMAL(5, 2),                -- 7.00, 12.00, 16.00
    iva DECIMAL(18, 2),
    total DECIMAL(18, 2),
    moneda VARCHAR(15) DEFAULT 'Bs',
    forma_pago VARCHAR(100),
    terminos_pago VARCHAR(100),
    transporte VARCHAR(100),
    notas_manuscritas TEXT,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 11. ÍTEMS DEL DETALLE (Líneas de comprobante con cantidad histórica)
CREATE TABLE IF NOT EXISTS comprobante_item (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    documento_fiscal_id INTEGER NOT NULL REFERENCES documento_fiscal(id) ON DELETE CASCADE,
    producto_id INTEGER REFERENCES producto(id),
    codigo_leido VARCHAR(100),                 -- Código transcrito del PDF
    descripcion_leida VARCHAR(255) NOT NULL,   -- Texto exacto del renglón
    cantidad DECIMAL(14, 3) NOT NULL,          -- 63.000, 365.000, 1000.000
    unidad VARCHAR(20) DEFAULT 'UND',          -- 'UND', 'PZA', 'ROLLO', 'LG'
    precio_unitario DECIMAL(18, 2),
    total_linea DECIMAL(18, 2),
    ano_historico INTEGER NOT NULL,            -- Año contable / pedido (ej: 2016)
    codigo_cliente_ref VARCHAR(50)             -- Código propio del cliente si aparece
);

-- 12. ENTREGAS PARCIALES (Anotadas a mano en comprobantes)
CREATE TABLE IF NOT EXISTS entrega_parcial (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    comprobante_item_id INTEGER NOT NULL REFERENCES comprobante_item(id) ON DELETE CASCADE,
    documento_fiscal_id INTEGER REFERENCES documento_fiscal(id),
    cantidad_entregada DECIMAL(14, 3) NOT NULL,
    numero_factura VARCHAR(50),
    fecha_entrega DATE,
    observacion_manuscrita TEXT,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 13. CHUNKS VECTORIALES / TEXTUALES PARA RAG
CREATE TABLE IF NOT EXISTS rag_document_chunk (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    documento_origen_id INTEGER NOT NULL REFERENCES documento_origen(id) ON DELETE CASCADE,
    documento_pagina_id INTEGER REFERENCES documento_pagina(id) ON DELETE CASCADE,
    documento_fiscal_id INTEGER REFERENCES documento_fiscal(id) ON DELETE SET NULL,
    cliente_id INTEGER REFERENCES cliente(id) ON DELETE SET NULL,
    indice_chunk INTEGER NOT NULL,
    contenido_texto TEXT NOT NULL,
    metadata_json TEXT,                        -- { "cliente": "ORINOCO IRON", "ano": 2016, "oc": "4550051039", "articulos": [...] }
    embedding_vector TEXT,                     -- Array JSON serializado de float32 o vector pgvector
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================================
-- VISTAS ANALÍTICAS (Generan la estructura exacta de la hoja Excel)
-- =====================================================================

CREATE VIEW IF NOT EXISTS v_historico_anual_cliente AS
SELECT 
    c.id AS cliente_id,
    c.codigo_cliente,
    c.nombre_normalizado AS cliente_nombre,
    c.alias_pestana,
    ci.ano_historico AS ano,
    COALESCE(p.codigo_mamusa, ci.codigo_leido, 'S/C') AS codigo_articulo,
    COALESCE(p.descripcion, ci.descripcion_leida) AS descripcion_articulo,
    (COALESCE(p.codigo_mamusa, ci.codigo_leido, 'S/C') || ' - ' || COALESCE(p.descripcion, ci.descripcion_leida)) AS articulo_completo,
    SUM(ci.cantidad) AS cantidad_historica_anual,
    ci.unidad,
    df.documento_origen_id,
    doc.nombre_archivo AS archivo_origen,
    doc.ruta_almacenamiento,
    dp.numero_pagina
FROM comprobante_item ci
JOIN documento_fiscal df ON ci.documento_fiscal_id = df.id
JOIN cliente c ON df.cliente_id = c.id
LEFT JOIN producto p ON ci.producto_id = p.id
LEFT JOIN documento_origen doc ON df.documento_origen_id = doc.id
LEFT JOIN documento_pagina dp ON df.pagina_id = dp.id
GROUP BY 
    c.id, c.codigo_cliente, c.nombre_normalizado, c.alias_pestana,
    ci.ano_historico, codigo_articulo, descripcion_articulo, ci.unidad
ORDER BY 
    ci.ano_historico DESC, cantidad_historica_anual DESC;

