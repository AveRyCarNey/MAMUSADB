# MAMUSA Industrial S.A. — Sucursal Guayana
## Sistema de Digitalización, Base de Datos Histórica y RAG

Sistema integral para la digitalización de comprobantes, pedidos y expedientes de la sucursal Guayana (Puerto Ordaz, Parque Industrial Los Pinos), con vista idéntica a la matriz histórica de Excel, trazabilidad de archivos físicos originales y asistente semántico RAG.

---

### 1. Arquitectura y Estructura del Proyecto

```
servicio_comunitario_MAMUSA/
├── database/
│   └── schema.sql                  # DDL Relacional (Sucursal, Archivadores, Empresas, Clientes, Productos, RAG)
├── backend/
│   ├── database.js                 # Inicialización, sembrado y backfill del índice RAG con node:sqlite
│   ├── server.js                   # API REST Express + RAG híbrido + streaming y descarga de PDFs
│   ├── ingestar_jsonl.js           # Ingesta idempotente de extracciones_gemini.jsonl
│   ├── embedding_backfill.js       # Vectoriza fragmentos RAG (opcional, requiere API)
│   ├── services/
│   │   ├── ocrService.js           # Extracción con Gemini y registro en la base
│   │   ├── imageToPdfService.js    # Une fotos en un PDF optimizado
│   │   ├── googleDriveService.js   # Respaldo opcional en Google Drive
│   │   └── embeddingService.js     # Embeddings y similitud coseno
│   ├── .env.example                # Plantilla de configuración
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── ExcelHeader.jsx     # Membrete MAMUSA + 65 Años + botones RAG y Archivo
│   │   │   ├── HistoricoTable.jsx  # Tabla idéntica al Excel (Año, Artículo MM-..., Cantidad, Unidad)
│   │   │   ├── ExcelTabBar.jsx     # Pestañas inferiores (Orinoco Iron, Bauxilum, Venalum, Ferrominera, etc.)
│   │   │   ├── DocumentModal.jsx   # Visor de PDFs originales y ubicación en archivador físico
│   │   │   └── RagModal.jsx        # Asistente semántico RAG sobre comprobantes y notas manuscritas
│   │   ├── App.jsx
│   │   └── index.css               # Estilos cuadriculados tipo hoja de cálculo
│   ├── index.html
│   └── vite.config.js
├── DOCUMENTOS/                     # Archivos físicos escaneados (PDFs originales)
├── extracciones_gemini.jsonl       # Extracciones estructuradas por visión de IA
└── prueba/
    ├── context.md                  # Contexto operativo del archivo y sucursal
    └── extraer_campos_gemini.py    # Pipeline de extracción con Gemini
```

---

### 2. Puesta en Marcha Rápida

Requisitos: **Node.js 22.5 o superior** (`node:sqlite`).

#### Opción A: Servidor Unificado (Backend + Frontend Compilado en puerto 3001)
```bash
cd backend
npm install                 # solo la primera vez
cp .env.example .env        # completa GEMINI_API_KEY
npm start
```
Abre en tu navegador: **http://localhost:3001**

#### Opción B: Modo Desarrollo con Hot Reload (Vite en puerto 3000 + Backend en puerto 3001)
```bash
# Terminal 1: Backend
cd backend && npm start

# Terminal 2: Frontend
cd frontend
npm install
npm run dev
```
Abre en tu navegador: **http://localhost:3000**

#### Opción C: Recompilar el frontend para producción
```bash
cd frontend
NODE_OPTIONS=--max-old-space-size=4096 node node_modules/vite/bin/vite.js build
```

#### Ingesta de extracciones y embeddings (opcional)
```bash
cd backend
node ingestar_jsonl.js --dry        # simula sin escribir
node ingestar_jsonl.js              # importa extracciones_gemini.jsonl (idempotente)
node embedding_backfill.js --dry    # consulta cuántos fragmentos faltan vectorizar
node embedding_backfill.js          # vectoriza (requiere modelo de embeddings disponible)
```

---

### 3. Características Principales

1. **Tabla Histórica Anual (Fiel al Excel):**
   - Agrupación por cliente mediante pestañas (`BRIQ DEL ORINOCO`, `BAUXILUM`, `VENALUM`, `FERROMINERA`, `SIDOR`, `VENPRECAR`, `FIBRANOVA`, `CARBONORCA`).
   - Columnas exactas: `AÑO`, `ARTICULO` (código `MM-...` + descripción), `CANTIDAD` y `UNIDAD`.
   - Filtro interactivo por año y búsqueda en tiempo real.

2. **Trazabilidad y Archivo Digital:**
   - Cada renglón enlaza directamente al comprobante o PDF físico de origen en `DOCUMENTOS/`.
   - Identifica el archivador físico (`ARC-001`, `ARC-002`), estante y nivel en el almacén de Puerto Ordaz.
   - Visor integrado de PDF y descarga directa.

3. **Asistente RAG Híbrido:**
   - Búsqueda en lenguaje natural sobre el contenido extraído de los documentos (comprobantes, números de orden de compra, observaciones y notas manuscritas de entregas parciales).
   - **Léxica** con normalización de acentos (siempre disponible) y **semántica** con embeddings cuando el proveedor los soporta y los fragmentos están vectorizados.
   - Respuestas contextualizadas con citas directas al archivo y número de página.
   - Los documentos ya cargados se indexan automáticamente (`sembrarChunksRag`) y `extracciones_gemini.jsonl` se importa con `ingestar_jsonl.js`.

