/**
 * Ingesta de extracciones_gemini.jsonl hacia la base SQLite + índice RAG.
 *
 * Uso:
 *   node ingestar_jsonl.js              # ingesta (idempotente)
 *   node ingestar_jsonl.js --dry        # simula y muestra el resumen
 *   node ingestar_jsonl.js --embeddings # además genera vectores (requiere GEMINI_API_KEY)
 *
 * El script:
 *  - Descarta las líneas con error y deduplica por (archivo, página),
 *    quedándose con la extracción más completa.
 *  - Crea los tomos que falten y resuelve el cliente por nombre.
 *  - Inserta pedido, documento, renglones y un fragmento RAG por documento.
 *  - No duplica trabajo: usa un número de pedido marcador por página.
 */
const fs = require('node:fs');
const path = require('node:path');
const db = require('./database');
const { resolverCliente, clientePorIdentificar } = require('./services/clienteResolver');

const JSONL_PATH = path.join(__dirname, '..', 'extracciones_gemini.jsonl');
const ARGS = process.argv.slice(2);
const DRY = ARGS.includes('--dry');
const CON_EMBEDDINGS = ARGS.includes('--embeddings');

// ---------- utilidades ----------

function slug(valor) {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toUpperCase();
}

/** Hash FNV-1a de 32 bits (8 hex) para claves de idempotencia sin colisiones. */
function hash8(valor) {
  let h = 0x811c9dc5;
  const s = String(valor || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

function marcadorDe(archivo, pagina) {
  return `JSONL-${hash8(archivo)}-p${pagina}`;
}

function aNumero(valor) {
  if (valor === null || valor === undefined || valor === '') return null;
  let s = String(valor).replace(/[^\d.,]/g, '');
  if (!s) return null;

  const soloComasMiles = /^\d{1,3}(,\d{3})+$/.test(s);
  const soloPuntosMiles = /^\d{1,3}(\.\d{3})+$/.test(s);

  if (s.includes('.') && s.includes(',')) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.')
      ? s.replace(/\./g, '').replace(',', '.')   // 1.234,56
      : s.replace(/,/g, '');                      // 1,234.56
  } else if (soloComasMiles || soloPuntosMiles) {
    s = s.replace(/[.,]/g, '');
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  }

  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function normalizarFecha(valor, anoRespaldo) {
  const fallback = anoRespaldo ? Number(anoRespaldo) : null;
  if (!valor) return { fecha: null, ano: fallback };

  const s = String(valor).trim();

  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) {
    const [, y, mo, d] = m;
    return { fecha: `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`, ano: Number(y) };
  }

  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) {
    let [, d, mo, y] = m;
    if (y.length === 2) y = '20' + y;
    const dia = Number(d);
    const mes = Number(mo);
    if (dia >= 1 && dia <= 31 && mes >= 1 && mes <= 12) {
      return {
        fecha: `${y}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`,
        ano: Number(y),
      };
    }
  }

  m = s.match(/(19|20)\d{2}/);
  return { fecha: null, ano: m ? Number(m[0]) : fallback };
}

function riqueza(valor) {
  if (valor === null || valor === undefined) return 0;
  if (Array.isArray(valor)) return valor.reduce((acc, v) => acc + riqueza(v), 0);
  if (typeof valor === 'object') {
    // campos_dudosos NO suma: marcar un campo como dudoso no debe hacer
    // que esa extracción gane la deduplicación.
    return Object.entries(valor)
      .filter(([clave]) => clave !== 'campos_dudosos')
      .reduce((acc, [, v]) => acc + riqueza(v), 0);
  }
  if (typeof valor === 'string') return valor.trim() ? 1 : 0;
  return 1;
}

function textoPlano(valor) {
  if (valor === null || valor === undefined) return '';
  if (typeof valor === 'string') return valor;
  return JSON.stringify(valor);
}

// ---------- lectura y deduplicación ----------

function leerRegistros() {
  if (!fs.existsSync(JSONL_PATH)) {
    throw new Error(`No se encontró ${JSONL_PATH}`);
  }

  const porPagina = new Map();
  let lineas = 0;
  let conError = 0;

  for (const linea of fs.readFileSync(JSONL_PATH, 'utf-8').split(/\r?\n/)) {
    if (!linea.trim()) continue;
    lineas++;
    let r;
    try {
      r = JSON.parse(linea);
    } catch {
      continue;
    }
    if (!r.datos || !r.archivo || !r.pagina) {
      if (r.error) conError++;
      continue;
    }

    const clave = `${r.archivo}::${r.pagina}`;
    const previo = porPagina.get(clave);
    if (!previo || riqueza(r.datos) > riqueza(previo.datos)) {
      porPagina.set(clave, r);
    }
  }

  return { registros: [...porPagina.values()], lineas, conError, omitidasPorDedupe: lineas - conError - porPagina.size };
}

// ---------- resolución de entidades ----------
// La resolución de cliente vive en services/clienteResolver.js (compartida con el OCR).

function rutaPdfDe(archivo) {
  return path.join(__dirname, '..', 'DOCUMENTOS', archivo);
}

function asegurarTomo(archivo, ano) {
  const existente = db.prepare('SELECT id, total_paginas FROM tomo WHERE nombre_archivo_pdf = ? LIMIT 1').get(archivo);
  if (existente) return existente.id;

  let codigo = `TOMO-JSONL-${slug(archivo).slice(-24)}`;
  if (db.prepare('SELECT 1 FROM tomo WHERE codigo_tomo = ?').get(codigo)) {
    codigo = codigo.slice(0, 40) + '-' + Math.floor(100 + Math.random() * 900);
  }

  const ruta = path.relative(path.join(__dirname, '..'), rutaPdfDe(archivo)).replace(/\\/g, '/');
  return db
    .prepare(
      `INSERT INTO tomo (sucursal_id, codigo_tomo, titulo, ano, categoria, estante, nivel,
                         nombre_archivo_pdf, ruta_pdf, total_paginas, estado_digitalizacion, observaciones)
       VALUES (1, ?, 'Extracción Gemini (JSONL)', ?, 'PEDIDOS', 'Digital', 'JSONL', ?, ?, 0, 'OCR_GEMINI',
               'Importado desde extracciones_gemini.jsonl')`
    )
    .run(codigo, ano, archivo, ruta).lastInsertRowid;
}

// ---------- sentencias ----------

const insertPedido = db.prepare(`
  INSERT INTO pedido (tomo_id, cliente_id, numero_pedido_interno, orden_compra_cliente, ano,
                      fecha_pedido, moneda, subtotal, alicuota_iva, monto_iva, monto_total,
                      forma_pago, estado_despacho, vendedor, observaciones)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDIENTE_DESPACHAR', ?, ?)
`);

const insertDocumento = db.prepare(`
  INSERT INTO documento_pedido (
    pedido_id, tipo_documento, numero_documento, fecha_emision, pagina_inicio, pagina_fin,
    empresa_emisora, rif_emisor, cliente_nombre, cliente_codigo, cliente_direccion,
    vendedor_nombre, observaciones_pie, st, cst, ne_nota_entrega, forma_pago,
    orden_compra_ref, fecha_entrega_prometida, transporte, firma_vendedor,
    subtotal, iva, total, orientacion, legibilidad, texto_ocr_completo, notas_manuscritas
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?, ?, ?, 1,
            ?, ?, ?, ?, ?, ?, ?)
`);

const insertItem = db.prepare(`
  INSERT INTO pedido_item (pedido_id, documento_pedido_id, numero_linea, codigo_mamusa,
                           codigo_cliente, descripcion, cantidad, unidad, precio_unitario,
                           descuento, neto, total_linea, ano_historico)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const insertChunk = db.prepare(`
  INSERT INTO rag_document_chunk (tomo_id, pedido_id, documento_pedido_id, indice_chunk,
                                  contenido_texto, metadata_json)
  VALUES (?, ?, ?, ?, ?, ?)
`);

/**
 * Migra los marcadores antiguos (JSONL-<slug truncado>-pN) al formato con hash.
 * Los datos del archivo y la página se recuperan del fragmento RAG asociado.
 */
function migrarMarcadoresAntiguos() {
  const filas = db.prepare(`
    SELECT p.id AS pedido_id, rc.metadata_json
    FROM pedido p
    JOIN rag_document_chunk rc ON rc.pedido_id = p.id
    WHERE p.numero_pedido_interno LIKE 'JSONL-%'
  `).all();

  const leer = db.prepare('SELECT numero_pedido_interno FROM pedido WHERE id = ?');
  const actualizar = db.prepare('UPDATE pedido SET numero_pedido_interno = ? WHERE id = ?');
  let migrados = 0;

  for (const fila of filas) {
    try {
      const meta = JSON.parse(fila.metadata_json || '{}');
      if (!meta.archivo || !meta.pagina) continue;
      const nuevo = marcadorDe(meta.archivo, meta.pagina);
      const actual = leer.get(fila.pedido_id)?.numero_pedido_interno;
      if (actual && actual !== nuevo) {
        actualizar.run(nuevo, fila.pedido_id);
        migrados++;
      }
    } catch {}
  }

  if (migrados) console.log(`[JSONL] ${migrados} marcadores migrados al formato con hash.`);
}

// ---------- ingesta ----------

function ingestar() {
  const { registros, lineas, conError, omitidasPorDedupe } = leerRegistros();
  const resumen = {
    lineas,
    con_error: conError,
    deduplicadas: Math.max(0, omitidasPorDedupe),
    registros_unicos: registros.length,
    tomos_creados: 0,
    pedidos_insertados: 0,
    pedidos_existentes: 0,
    documentos: 0,
    items: 0,
    chunks: 0,
    clientes_por_identificar: 0,
    clientes_reparados: 0,
    totales_reparados: 0,
    dry_run: DRY,
  };

  const tomosAntes = new Set(db.prepare('SELECT id FROM tomo').all().map((r) => r.id));
  const indiceInicial = db.prepare('SELECT COALESCE(MAX(indice_chunk), -1) AS m FROM rag_document_chunk').get().m + 1;
  let indice = indiceInicial;

  const archivosConteo = new Map();

  if (!DRY) migrarMarcadoresAntiguos();

  db.exec('BEGIN');
  try {
    // Dentro de la transacción: en modo --dry también se revierte.
    const sinIdentificarId = clientePorIdentificar(db);

    for (const r of registros) {
      const d = r.datos || {};
      const archivo = r.archivo;
      const pagina = Number(r.pagina) || 1;

      const fechaInfo = normalizarFecha(d.fecha, d.ano_documento);
      const ano = fechaInfo.ano || new Date().getFullYear();

      const numeroDoc = String(d.numero_documento || '').trim() || `S/N-${slug(archivo)}-p${pagina}`;
      const marcador = marcadorDe(archivo, pagina);

      const clienteNombre = d.cliente || d.comprador || d.empresa_propia || null;
      const clienteId = resolverCliente(db, { nombre: clienteNombre, rif: d.rif_cliente });

      const items = Array.isArray(d.items) ? d.items : [];
      const sumaItems = items.reduce((acc, it) => {
        const valor =
          aNumero(it.total) ??
          aNumero(it.neto) ??
          (aNumero(it.precio) ?? 0) * (aNumero(it.cantidad) ?? 1);
        return acc + (valor || 0);
      }, 0);

      const alicuota = aNumero(d.alicuota_iva);
      const subtotal = aNumero(d.subtotal) ?? (sumaItems > 0 ? sumaItems : null);
      const iva =
        aNumero(d.iva) ??
        (alicuota && subtotal !== null ? +((subtotal * alicuota) / 100).toFixed(2) : null);
      const total = aNumero(d.total) ?? (subtotal !== null ? subtotal + (iva ?? 0) : null);

      const existente = db
        .prepare('SELECT id, cliente_id, subtotal FROM pedido WHERE numero_pedido_interno = ?')
        .get(marcador);

      if (existente) {
        // Reparación de cliente mal atribuido en ingestas anteriores.
        if (existente.cliente_id !== clienteId) {
          const nuevo = db
            .prepare('SELECT nombre_normalizado, codigo_cliente FROM cliente WHERE id = ?')
            .get(clienteId);
          db.prepare('UPDATE pedido SET cliente_id = ? WHERE id = ?').run(clienteId, existente.id);
          db.prepare(
            'UPDATE documento_pedido SET cliente_nombre = ?, cliente_codigo = ? WHERE pedido_id = ?'
          ).run(nuevo?.nombre_normalizado || null, nuevo?.codigo_cliente || null, existente.id);
          resumen.clientes_reparados++;
        }

        // Reparación de totales en cero cuando los renglones sí tienen importes.
        if ((Number(existente.subtotal) || 0) === 0 && sumaItems > 0) {
          const ivaRep = iva ?? (alicuota ? +((sumaItems * alicuota) / 100).toFixed(2) : 0);
          db.prepare(
            'UPDATE pedido SET subtotal = ?, monto_iva = ?, monto_total = ? WHERE id = ?'
          ).run(sumaItems, ivaRep, sumaItems + ivaRep, existente.id);
          db.prepare(
            'UPDATE documento_pedido SET subtotal = ?, iva = ?, total = ? WHERE pedido_id = ?'
          ).run(sumaItems, ivaRep, sumaItems + ivaRep, existente.id);
          resumen.totales_reparados++;
        }

        resumen.pedidos_existentes++;
        continue;
      }

      const tomoId = asegurarTomo(archivo, ano);
      if (!tomosAntes.has(tomoId)) {
        tomosAntes.add(tomoId);
        resumen.tomos_creados++;
      }

      if (clienteId === sinIdentificarId) resumen.clientes_por_identificar++;

      if (DRY) {
        resumen.pedidos_insertados++;
        resumen.documentos++;
        resumen.items += items.length;
        continue;
      }

      const pedidoId = insertPedido.run(
        tomoId,
        clienteId,
        marcador,
        d.orden_compra || null,
        ano,
        fechaInfo.fecha,
        d.moneda || 'Bs',
        subtotal ?? 0,
        alicuota ?? 12,
        iva ?? 0,
        total ?? (subtotal ?? 0) + (iva ?? 0),
        d.forma_pago || d.terminos_pago || null,
        d.vendedor || null,
        d.observaciones || null
      ).lastInsertRowid;

      const paginaFin = Number(d.paginas_totales) || pagina;

      const documentoId = insertDocumento.run(
        pedidoId,
        d.tipo_documento || 'OTRO',
        numeroDoc,
        fechaInfo.fecha,
        Number(d.pagina_actual) || pagina,
        paginaFin,
        d.empresa_propia || 'CONFLUVENSA S.A.',
        d.rif_empresa_propia || null,
        d.cliente || d.comprador || null,
        null,
        d.direccion_cliente || d.direccion || null,
        d.vendedor || null,
        d.observaciones || null,
        d.forma_pago || null,
        d.orden_compra || null,
        d.fecha_entrega || null,
        d.transporte || null,
        subtotal,
        iva,
        total,
        d.orientacion || 'normal',
        d.legibilidad || 'media',
        textoPlano(d.texto_ocr_completo) || null,
        d.notas_manuscritas || null
      ).lastInsertRowid;

      items.forEach((it, idx) => {
        const cant = aNumero(it.cantidad) ?? 1;
        const precio = aNumero(it.precio);
        const neto = aNumero(it.neto) ?? (precio !== null ? precio * cant : null);
        const totalLinea = aNumero(it.total) ?? neto;

        insertItem.run(
          pedidoId,
          documentoId,
          Number(it.linea) || idx + 1,
          it.codigo_interno || it.codigo || null,
          it.codigo_cliente || null,
          it.descripcion || 'MATERIAL SIN DESCRIPCIÓN',
          cant,
          it.unidad || 'PZA',
          precio,
          aNumero(it.descuento) ?? 0,
          neto,
          totalLinea,
          ano
        );
        resumen.items++;
      });

      const lineasItems = items
        .map(
          (it) =>
            `- ${it.cantidad || ''} ${it.unidad || ''} ${it.codigo_interno || it.codigo || 'S/C'} ${it.descripcion || ''} (precio ${it.precio || 0}, total ${it.total || 0})`
        )
        .join('\n');

      const textoChunk = [
        `Archivo: ${archivo} | Página: ${pagina}`,
        `Tipo de documento: ${d.tipo_documento || 'OTRO'}`,
        `Número: ${numeroDoc}`,
        `Fecha: ${fechaInfo.fecha || d.fecha || 'sin fecha'} | Año: ${ano}`,
        `Empresa emisora: ${d.empresa_propia || 'CONFLUVENSA S.A.'}${d.rif_empresa_propia ? ` (RIF ${d.rif_empresa_propia})` : ''}`,
        `Cliente: ${d.cliente || d.comprador || 'sin cliente'}${d.rif_cliente ? ` (RIF ${d.rif_cliente})` : ''}`,
        `Vendedor: ${d.vendedor || 'sin vendedor'} | Comprador: ${d.comprador || '—'}`,
        `Orden de compra: ${d.orden_compra || 'sin O/C'} | Entrega: ${d.fecha_entrega || '—'} | Transporte: ${d.transporte || '—'}`,
        `Forma de pago: ${d.forma_pago || d.terminos_pago || 'no indicada'}`,
        `Totales: subtotal ${d.subtotal || 0}, IVA ${d.iva || 0} (${d.alicuota_iva || '?'}%), total ${d.total || 0} ${d.moneda || 'Bs'}`,
        d.observaciones ? `Observaciones: ${d.observaciones}` : '',
        d.notas_manuscritas ? `Notas manuscritas: ${d.notas_manuscritas}` : '',
        lineasItems ? `Artículos:\n${lineasItems}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      insertChunk.run(
        tomoId,
        pedidoId,
        documentoId,
        indice++,
        textoChunk,
        JSON.stringify({
          archivo,
          pagina,
          tipo_documento: d.tipo_documento || 'OTRO',
          numero_documento: numeroDoc,
          cliente: d.cliente || d.comprador || null,
          ano,
        })
      );

      resumen.pedidos_insertados++;
      resumen.documentos++;
      resumen.chunks++;
      archivosConteo.set(archivo, (archivosConteo.get(archivo) || 0) + 1);
    }

    if (DRY) db.exec('ROLLBACK');
    else db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return resumen;
}

try {
  const resumen = ingestar();
  console.log(JSON.stringify(resumen, null, 2));
  if (!DRY && CON_EMBEDDINGS) {
    console.log('AVISO: --embeddings requiere ejecutar backend/embedding_backfill.js después de esta ingesta.');
  }
  console.log(DRY ? '\nSimulación completada (no se escribió nada).' : '\nIngesta completada.');
} catch (err) {
  console.error('Error en la ingesta:', err.message);
  process.exitCode = 1;
}
