export const FILTROS_INICIALES = {
  busqueda: '',
  estado: '',
  moneda: '',
  tipoDocumento: '',
  tomoId: '',
  ano: '',
  cliente: '',
  proveedor: '',
  analista: '',
  fechaDesde: '',
  fechaHasta: '',
  montoMin: '',
  montoMax: '',
  rangoMonto: '',
  adjuntos: '',
  fechaEntrega: '',
  calidad: ''
};

export const ORDEN_POR_DEFECTO = {
  campo: 'fecha_emision',
  direccion: 'desc'
};

export const OPCIONES_ORDENAMIENTO = [
  { value: 'fecha_emision', label: 'Fecha de emisión', defaultDir: 'desc' },
  { value: 'numero_orden_compra', label: 'N° de Orden / Pedido', defaultDir: 'desc' },
  { value: 'monto_total', label: 'Monto total', defaultDir: 'desc' },
  { value: 'cliente_nombre', label: 'Cliente', defaultDir: 'asc' },
  { value: 'proveedor_nombre', label: 'Proveedor', defaultDir: 'asc' },
  { value: 'fecha_entrega_limite', label: 'Fecha límite de entrega', defaultDir: 'asc' },
  { value: 'total_items', label: 'Cantidad de materiales', defaultDir: 'desc' },
  { value: 'total_unidades_ordenadas', label: 'Unidades ordenadas', defaultDir: 'desc' },
  { value: 'saldo_pendiente_unidades', label: 'Saldo pendiente (und)', defaultDir: 'desc' },
  { value: 'estado_despacho', label: 'Estado de entrega', defaultDir: 'asc' },
  { value: 'total_paginas_adjuntas', label: 'Páginas / Fotos adjuntas', defaultDir: 'desc' },
  { value: 'id', label: 'Orden de registro (ID)', defaultDir: 'desc' }
];

export const ETIQUETAS_ESTADO = {
  PENDIENTE_DESPACHAR: 'Pendiente por entregar',
  PARCIAL: 'Entrega parcial',
  DESPACHADO: 'Entregado'
};

const RANK_ESTADO = {
  PENDIENTE_DESPACHAR: 1,
  PARCIAL: 2,
  DESPACHADO: 3
};

/**
 * Normaliza texto eliminando diacríticos y pasando a minúsculas para búsquedas tolerantes.
 */
export function normalizarTexto(valor) {
  if (valor === null || valor === undefined) return '';
  return String(valor)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Evalúa si una orden tiene campos críticos pendientes o detectados de forma incompleta por OCR.
 */
export function requiereVerificacion(oc) {
  const razones = [];
  const clienteNorm = normalizarTexto(oc.cliente_nombre);
  if (!clienteNorm || clienteNorm.includes('verificar')) {
    razones.push('Cliente por verificar');
  }
  if (!oc.numero_orden_compra || /^SIN-NUM-/i.test(String(oc.numero_orden_compra))) {
    razones.push('N° de orden pendiente');
  }
  if (Number(oc.monto_total || 0) <= 0) {
    razones.push('Monto en 0');
  }
  if (!oc.proveedor_nombre || !String(oc.proveedor_nombre).trim()) {
    razones.push('Sin proveedor');
  }
  if (Number(oc.total_items || 0) === 0) {
    razones.push('Sin materiales');
  }
  return { flag: razones.length > 0, razones };
}

function textoBuscableOrden(oc) {
  return normalizarTexto([
    oc.numero_orden_compra,
    oc.numero_pedido_interno,
    oc.nuestra_referencia,
    oc.cliente_nombre,
    oc.cliente_rif,
    oc.cliente_analista_compras,
    oc.proveedor_nombre,
    oc.proveedor_responsable,
    oc.tomo_titulo,
    oc.tomo_ano,
    oc.primer_item,
    oc.materiales_nombres,
    oc.codigos_mamusa,
    oc.codigos_cliente,
    oc.numeros_parte,
    oc.numeros_parte_alt,
    oc.materiales_tipo,
    oc.facturas_entregas,
    oc.lugar_entrega,
    oc.condiciones_pago,
    oc.observaciones,
    oc.notas_manuscritas,
    oc.finalidad,
    oc.fecha_emision
  ].filter(Boolean).join(' '));
}

function obtenerTotalPaginas(oc) {
  const conteo = Number(oc.total_paginas_adjuntas || 0);
  if (conteo > 0) return conteo;
  return oc.ruta_imagen_adjunta ? 1 : 0;
}

/**
 * Filtra el listado de órdenes aplicando búsqueda multi-término y filtros avanzados.
 */
export function filtrarOrdenes(ordenes, filtros) {
  const tokens = normalizarTexto(filtros.busqueda).split(/\s+/).filter(Boolean);
  const tokensAnalista = normalizarTexto(filtros.analista).split(/\s+/).filter(Boolean);
  const clienteObjetivo = normalizarTexto(filtros.cliente);
  const proveedorObjetivo = filtros.proveedor === 'SIN_PROVEEDOR'
    ? 'SIN_PROVEEDOR'
    : normalizarTexto(filtros.proveedor);

  const montoMinNum = filtros.montoMin !== '' && filtros.montoMin !== null ? Number(filtros.montoMin) : null;
  const montoMaxNum = filtros.montoMax !== '' && filtros.montoMax !== null ? Number(filtros.montoMax) : null;

  return ordenes.filter((oc) => {
    if (tokens.length > 0) {
      const texto = textoBuscableOrden(oc);
      for (const tk of tokens) {
        if (!texto.includes(tk)) return false;
      }
    }

    if (filtros.estado && oc.estado_despacho !== filtros.estado) return false;
    if (filtros.moneda && (oc.moneda || '') !== filtros.moneda) return false;
    if (filtros.tipoDocumento && (oc.tipo_documento || 'ORDEN_COMPRA') !== filtros.tipoDocumento) return false;

    if (filtros.tomoId) {
      if (filtros.tomoId === 'SIN_TOMO') {
        if (oc.tomo_id) return false;
      } else if (String(oc.tomo_id || '') !== String(filtros.tomoId)) {
        return false;
      }
    }

    if (filtros.ano) {
      const anoOc = String(oc.fecha_emision || '').slice(0, 4);
      if (anoOc !== String(filtros.ano)) return false;
    }

    if (clienteObjetivo && normalizarTexto(oc.cliente_nombre) !== clienteObjetivo) return false;

    if (proveedorObjetivo) {
      const provNorm = normalizarTexto(oc.proveedor_nombre);
      if (proveedorObjetivo === 'SIN_PROVEEDOR') {
        if (provNorm) return false;
      } else if (provNorm !== proveedorObjetivo) {
        return false;
      }
    }

    if (tokensAnalista.length > 0) {
      const analistaNorm = normalizarTexto(oc.cliente_analista_compras);
      for (const tk of tokensAnalista) {
        if (!analistaNorm.includes(tk)) return false;
      }
    }

    if (filtros.fechaDesde && (!oc.fecha_emision || oc.fecha_emision < filtros.fechaDesde)) return false;
    if (filtros.fechaHasta && (!oc.fecha_emision || oc.fecha_emision > filtros.fechaHasta)) return false;

    const monto = Number(oc.monto_total || 0);
    if (montoMinNum !== null && !Number.isNaN(montoMinNum) && monto < montoMinNum) return false;
    if (montoMaxNum !== null && !Number.isNaN(montoMaxNum) && monto > montoMaxNum) return false;

    if (filtros.rangoMonto === 'con_monto' && monto <= 0) return false;
    if (filtros.rangoMonto === 'monto_cero' && monto > 0) return false;

    if (filtros.adjuntos) {
      const paginas = obtenerTotalPaginas(oc);
      if (filtros.adjuntos === 'con_foto' && paginas === 0) return false;
      if (filtros.adjuntos === 'multi_pagina' && paginas <= 1) return false;
      if (filtros.adjuntos === 'una_pagina' && paginas !== 1) return false;
      if (filtros.adjuntos === 'sin_foto' && paginas > 0) return false;
    }

    if (filtros.fechaEntrega) {
      const tieneFecha = Boolean(oc.fecha_entrega_limite && String(oc.fecha_entrega_limite).trim());
      if (filtros.fechaEntrega === 'con_fecha' && !tieneFecha) return false;
      if (filtros.fechaEntrega === 'sin_fecha' && tieneFecha) return false;
    }

    if (filtros.calidad) {
      const { flag } = requiereVerificacion(oc);
      if (filtros.calidad === 'por_verificar' && !flag) return false;
      if (filtros.calidad === 'completas' && flag) return false;
    }

    return true;
  });
}

function compararOpcionalTexto(aVal, bVal, factor) {
  const aStr = String(aVal || '').trim();
  const bStr = String(bVal || '').trim();
  if (!aStr && !bStr) return 0;
  if (!aStr) return 1;
  if (!bStr) return -1;
  return aStr.localeCompare(bStr, 'es', { numeric: true, sensitivity: 'base' }) * factor;
}

/**
 * Ordena un arreglo de órdenes según el campo y dirección indicados, manteniendo vacíos al final.
 */
export function ordenarOrdenes(ordenes, campo = 'fecha_emision', direccion = 'desc') {
  const factor = direccion === 'asc' ? 1 : -1;
  const copia = [...ordenes];

  copia.sort((a, b) => {
    let cmp = 0;

    switch (campo) {
      case 'numero_orden_compra':
        cmp = compararOpcionalTexto(a.numero_orden_compra, b.numero_orden_compra, factor);
        break;
      case 'cliente_nombre':
        cmp = compararOpcionalTexto(a.cliente_nombre, b.cliente_nombre, factor);
        break;
      case 'proveedor_nombre':
        cmp = compararOpcionalTexto(a.proveedor_nombre, b.proveedor_nombre, factor);
        break;
      case 'fecha_emision':
        cmp = compararOpcionalTexto(a.fecha_emision, b.fecha_emision, factor);
        break;
      case 'fecha_entrega_limite':
        cmp = compararOpcionalTexto(a.fecha_entrega_limite, b.fecha_entrega_limite, factor);
        break;
      case 'monto_total':
        cmp = (Number(a.monto_total || 0) - Number(b.monto_total || 0)) * factor;
        break;
      case 'total_items':
        cmp = (Number(a.total_items || 0) - Number(b.total_items || 0)) * factor;
        break;
      case 'total_unidades_ordenadas':
        cmp = (Number(a.total_unidades_ordenadas || 0) - Number(b.total_unidades_ordenadas || 0)) * factor;
        break;
      case 'saldo_pendiente_unidades':
        cmp = (Number(a.saldo_pendiente_unidades || 0) - Number(b.saldo_pendiente_unidades || 0)) * factor;
        break;
      case 'total_paginas_adjuntas':
        cmp = (obtenerTotalPaginas(a) - obtenerTotalPaginas(b)) * factor;
        break;
      case 'estado_despacho':
        cmp = ((RANK_ESTADO[a.estado_despacho] || 99) - (RANK_ESTADO[b.estado_despacho] || 99)) * factor;
        break;
      case 'id':
        cmp = (Number(a.id || 0) - Number(b.id || 0)) * factor;
        break;
      default:
        cmp = 0;
    }

    if (cmp !== 0) return cmp;

    const fechaCmp = String(b.fecha_emision || '').localeCompare(String(a.fecha_emision || ''));
    if (fechaCmp !== 0) return fechaCmp;
    return Number(b.id || 0) - Number(a.id || 0);
  });

  return copia;
}

/**
 * Extrae catálogos dinámicos de filtros y contadores rápidos a partir de las órdenes cargadas.
 */
export function extraerOpcionesFiltro(ordenes, tomos = []) {
  const monedasSet = new Set(['Bs.', 'Bs.F', 'Bs', 'USD']);
  const anosSet = new Set();
  const clientesMap = new Map();
  const proveedoresMap = new Map();
  const analistasSet = new Set();
  const tomosMap = new Map();

  let sinTomoCount = 0;
  let sinProveedorCount = 0;
  const contadoresRapidos = {
    total: ordenes.length,
    pendientes: 0,
    parciales: 0,
    despachadas: 0,
    ordenesCompra: 0,
    pedidos: 0,
    porVerificar: 0,
    multiPagina: 0
  };

  for (const t of tomos) {
    if (t && t.id) {
      tomosMap.set(String(t.id), {
        id: String(t.id),
        titulo: t.titulo || `Tomo #${t.id}`,
        ano: t.ano || ''
      });
    }
  }

  for (const oc of ordenes) {
    if (oc.moneda) monedasSet.add(oc.moneda);
    const ano = String(oc.fecha_emision || '').slice(0, 4);
    if (/^\d{4}$/.test(ano)) anosSet.add(ano);

    if (oc.cliente_nombre) {
      const k = normalizarTexto(oc.cliente_nombre);
      if (k && !clientesMap.has(k)) clientesMap.set(k, oc.cliente_nombre.trim());
    }

    if (oc.proveedor_nombre && String(oc.proveedor_nombre).trim()) {
      const k = normalizarTexto(oc.proveedor_nombre);
      if (k && !proveedoresMap.has(k)) proveedoresMap.set(k, oc.proveedor_nombre.trim());
    } else {
      sinProveedorCount += 1;
    }

    if (oc.cliente_analista_compras && String(oc.cliente_analista_compras).trim()) {
      analistasSet.add(String(oc.cliente_analista_compras).trim());
    }

    if (oc.tomo_id) {
      const tk = String(oc.tomo_id);
      if (!tomosMap.has(tk)) {
        tomosMap.set(tk, {
          id: tk,
          titulo: oc.tomo_titulo || `Tomo #${tk}`,
          ano: oc.tomo_ano || ''
        });
      }
    } else {
      sinTomoCount += 1;
    }

    if (oc.estado_despacho === 'PENDIENTE_DESPACHAR') contadoresRapidos.pendientes += 1;
    else if (oc.estado_despacho === 'PARCIAL') contadoresRapidos.parciales += 1;
    else if (oc.estado_despacho === 'DESPACHADO') contadoresRapidos.despachadas += 1;

    if ((oc.tipo_documento || 'ORDEN_COMPRA') === 'ORDEN_COMPRA') contadoresRapidos.ordenesCompra += 1;
    else contadoresRapidos.pedidos += 1;

    if (requiereVerificacion(oc).flag) contadoresRapidos.porVerificar += 1;
    if (obtenerTotalPaginas(oc) > 1) contadoresRapidos.multiPagina += 1;
  }

  return {
    monedas: Array.from(monedasSet),
    anos: Array.from(anosSet).sort((a, b) => b.localeCompare(a)),
    clientes: Array.from(clientesMap.values()).sort((a, b) => a.localeCompare(b, 'es')),
    proveedores: Array.from(proveedoresMap.values()).sort((a, b) => a.localeCompare(b, 'es')),
    analistas: Array.from(analistasSet).sort((a, b) => a.localeCompare(b, 'es')),
    tomos: Array.from(tomosMap.values()).sort((a, b) => String(b.ano).localeCompare(String(a.ano)) || a.titulo.localeCompare(b.titulo, 'es')),
    sinTomoCount,
    sinProveedorCount,
    contadoresRapidos
  };
}

/**
 * Calcula totales agregados del subconjunto filtrado para la barra de resumen.
 */
export function calcularResumenListado(ordenes) {
  let totalMateriales = 0;
  let totalUnidades = 0;
  let totalEntregado = 0;
  let totalPendiente = 0;
  const montosPorMoneda = new Map();

  for (const oc of ordenes) {
    totalMateriales += Number(oc.total_items || 0);
    totalUnidades += Number(oc.total_unidades_ordenadas || 0);
    totalEntregado += Number(oc.total_unidades_entregadas || 0);
    totalPendiente += Number(oc.saldo_pendiente_unidades || 0);

    const mon = oc.moneda || 'Bs.';
    const prev = montosPorMoneda.get(mon) || { moneda: mon, monto: 0, cantidad: 0 };
    prev.monto += Number(oc.monto_total || 0);
    prev.cantidad += 1;
    montosPorMoneda.set(mon, prev);
  }

  return {
    totalOrdenes: ordenes.length,
    totalMateriales,
    totalUnidades,
    totalEntregado,
    totalPendiente,
    totalesPorMoneda: Array.from(montosPorMoneda.values())
  };
}

function escaparCsv(valor) {
  const str = valor === null || valor === undefined ? '' : String(valor);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Genera contenido CSV UTF-8 con BOM listo para abrir en Excel.
 */
export function construirCsvOrdenes(ordenes) {
  const encabezados = [
    'ID',
    'Tipo Documento',
    'N° Orden / Pedido',
    'N° Pedido Interno',
    'Referencia',
    'Fecha Emisión',
    'Fecha Entrega Límite',
    'Cliente',
    'RIF Cliente',
    'Comprador / Analista',
    'Proveedor',
    'Responsable Proveedor',
    'Tomo',
    'Cant. Materiales',
    'Primer Material',
    'Unidades Ordenadas',
    'Unidades Entregadas',
    'Saldo Pendiente',
    'Moneda',
    'Monto Total',
    'Estado Entrega',
    'Páginas Adjuntas'
  ];

  const filas = ordenes.map((oc) => [
    oc.id,
    (oc.tipo_documento || 'ORDEN_COMPRA') === 'ORDEN_COMPRA' ? 'Orden de Compra' : 'Pedido',
    oc.numero_orden_compra || '',
    oc.numero_pedido_interno || '',
    oc.nuestra_referencia || '',
    oc.fecha_emision || '',
    oc.fecha_entrega_limite || '',
    oc.cliente_nombre || '',
    oc.cliente_rif || '',
    oc.cliente_analista_compras || '',
    oc.proveedor_nombre || '',
    oc.proveedor_responsable || '',
    oc.tomo_titulo || '',
    Number(oc.total_items || 0),
    oc.primer_item || '',
    Number(oc.total_unidades_ordenadas || 0),
    Number(oc.total_unidades_entregadas || 0),
    Number(oc.saldo_pendiente_unidades || 0),
    oc.moneda || 'Bs.',
    Number(oc.monto_total || 0).toFixed(2),
    ETIQUETAS_ESTADO[oc.estado_despacho] || oc.estado_despacho || '',
    obtenerTotalPaginas(oc)
  ]);

  const lineas = [
    encabezados.map(escaparCsv).join(','),
    ...filas.map((f) => f.map(escaparCsv).join(','))
  ];
  return '\uFEFF' + lineas.join('\r\n');
}

export function descargarCsvOrdenes(ordenes, prefijo = 'ordenes_mamusa') {
  const csv = construirCsvOrdenes(ordenes);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const fecha = new Date().toISOString().split('T')[0];
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = `${prefijo}_${fecha}.csv`;
  document.body.appendChild(enlace);
  enlace.click();
  document.body.removeChild(enlace);
  URL.revokeObjectURL(url);
}
