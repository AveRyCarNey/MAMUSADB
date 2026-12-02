import React, { useState, useEffect, useMemo } from 'react';
import {
  FileText,
  Plus,
  Search,
  Filter,
  SlidersHorizontal,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Download,
  RotateCcw,
  Copy,
  Eye,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Clock,
  Printer,
  ArrowLeft,
  Save,
  PackageCheck,
  Building2,
  Calendar,
  Layers,
  ChevronLeft,
  ChevronRight,
  PlusCircle,
  X,
  UploadCloud,
  Image,
  Sparkles,
  RefreshCw,
  ZoomIn,
  Check
} from 'lucide-react';
import OrdenDetalleView from './OrdenDetalleView';
import {
  FILTROS_INICIALES,
  ORDEN_POR_DEFECTO,
  OPCIONES_ORDENAMIENTO,
  ETIQUETAS_ESTADO,
  filtrarOrdenes,
  ordenarOrdenes,
  extraerOpcionesFiltro,
  calcularResumenListado,
  descargarCsvOrdenes,
  requiereVerificacion
} from '../utils/ordenListadoUtils';

export default function OrdenesCompraCRUD({ ordenEditarId = null, onOrdenEditarConsumida }) {
  const [ordenes, setOrdenes] = useState([]);
  const [tomos, setTomos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [filtros, setFiltros] = useState(FILTROS_INICIALES);
  const [ordenamiento, setOrdenamiento] = useState(ORDEN_POR_DEFECTO);
  const [mostrarFiltrosAvanzados, setMostrarFiltrosAvanzados] = useState(false);
  const [paginaActualLista, setPaginaActualLista] = useState(1);
  const [tamanoPagina, setTamanoPagina] = useState(25);
  const [seleccionadas, setSeleccionadas] = useState([]);
  const [actualizandoLote, setActualizandoLote] = useState(false);
  const [copiadoId, setCopiadoId] = useState(null);
  
  // Modos de vista: 'lista' | 'detalle' | 'formulario'
  const [vistaModo, setVistaModo] = useState('lista');
  const [ordenSeleccionada, setOrdenSeleccionada] = useState(null);
  const [cargandoDetalle, setCargandoDetalle] = useState(false);
  const [esEdicion, setEsEdicion] = useState(false);

  // Modal de entrega parcial rápida
  const [modalEntrega, setModalEntrega] = useState(null);
  const [datosEntrega, setDatosEntrega] = useState({
    cantidad_entregada: '',
    numero_factura: '',
    fecha_entrega: new Date().toISOString().split('T')[0],
    observaciones: ''
  });

  // Estado del formulario de creación / edición
  const itemVacio = {
    posicion: '00010',
    codigo_material_cliente: '',
    codigo_mamusa: '',
    denominacion: '',
    fabricante1: '',
    nombre_eq_fab1: '',
    num_parte1: '',
    espesor: '',
    ancho: '',
    largo: '',
    diametro: '',
    temperatura: '',
    presion: '',
    tipo_empacadura: '',
    material: '',
    fabricante2: '',
    nombre_eq_fab2: '',
    num_parte2: '',
    equivalencias: [{ fabricante: '', nombre_eq_fab: '', num_parte: '', espesor: '' }],
    especificaciones_tecnicas: '',
    cantidad: 1,
    unidad: 'c/u',
    precio_unitario: 0,
    total_linea: 0
  };

  const ordenVacia = {
    tipo_documento: 'ORDEN_COMPRA',
    numero_orden_compra: '',
    numero_pedido_interno: '',
    fecha_emision: new Date().toISOString().split('T')[0],
    nuestra_referencia: '',
    pagina_actual: 1,
    paginas_totales: 1,
    codigo_formulario: '',
    
    // Cliente
    cliente_nombre: '',
    cliente_rif: '',
    cliente_nit: '',
    cliente_direccion_fiscal: '',
    cliente_direccion_entrega: '',
    cliente_analista_compras: '',
    cliente_departamento: '',
    cliente_telefono: '',
    cliente_fax: '',
    cliente_email: '',
    
    // Proveedor
    proveedor_nombre: '',
    proveedor_rif: '',
    proveedor_nit: '',
    proveedor_codigo_sector: '',
    proveedor_direccion: '',
    proveedor_responsable: '',
    proveedor_telefono: '',
    proveedor_email: '',
    
    // Condiciones
    lugar_entrega: '',
    fecha_entrega_limite: '',
    condiciones_pago: '',
    moneda: 'Bs.',
    transporte_flete: '',
    finalidad: '',
    estado_despacho: 'PENDIENTE_DESPACHAR',
    
    // Totales
    subtotal: 0,
    alicuota_iva: 12,
    monto_iva: 0,
    monto_total: 0,
    
    // Firmas
    aprobado_por: '',
    fecha_aprobacion: '',
    firma_aprobado: false,
    recibido_por: '',
    fecha_recepcion: '',
    firma_recibido: false,
    
    notas_manuscritas: '',
    observaciones: '',
    ruta_imagen_adjunta: '',
    nombre_archivo_adjunto: '',
    imagenes: [],
    items: [{ ...itemVacio }],
    entregas: []
  };

  const [formData, setFormData] = useState(ordenVacia);
  const [tabFormulario, setTabFormulario] = useState('doc'); // 'doc' | 'partes' | 'cond' | 'items' | 'firmas'

  // Estados de OCR y Digitalización Multi-Página / Arrastrar
  const [ocrCargando, setOcrCargando] = useState(false);
  const [ocrError, setOcrError] = useState('');
  const [ocrExito, setOcrExito] = useState('');
  const [arrastrandoArchivos, setArrastrandoArchivos] = useState(false);
  const [paginaActivaForm, setPaginaActivaForm] = useState(0);
  const [vistaPreviaImagen, setVistaPreviaImagen] = useState(null);
  const [mostrarImagenForm, setMostrarImagenForm] = useState(true);

  useEffect(() => {
    cargarOrdenes();
    cargarTomos();
  }, []);

  useEffect(() => {
    if (ordenEditarId) {
      iniciarEdicion(ordenEditarId);
      if (onOrdenEditarConsumida) onOrdenEditarConsumida();
    }
  }, [ordenEditarId]);

  const cargarTomos = async () => {
    try {
      const res = await fetch('/api/tomos');
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setTomos(data.data);
      }
    } catch (err) {
      console.error('Error al cargar tomos para filtros:', err);
    }
  };

  const cargarOrdenes = async () => {
    try {
      setCargando(true);
      const res = await fetch('/api/ordenes');
      const data = await res.json();
      if (data.success) {
        const lista = data.data || [];
        setOrdenes(lista);
        const idsValidos = new Set(lista.map(o => o.id));
        setSeleccionadas(prev => prev.filter(id => idsValidos.has(id)));
      }
    } catch (err) {
      console.error('Error al cargar órdenes:', err);
    } finally {
      setCargando(false);
    }
  };

  const opcionesFiltro = useMemo(
    () => extraerOpcionesFiltro(ordenes, tomos),
    [ordenes, tomos]
  );

  const ordenesFiltradas = useMemo(
    () => filtrarOrdenes(ordenes, filtros),
    [ordenes, filtros]
  );

  const ordenesOrdenadas = useMemo(
    () => ordenarOrdenes(ordenesFiltradas, ordenamiento.campo, ordenamiento.direccion),
    [ordenesFiltradas, ordenamiento]
  );

  const resumenListado = useMemo(
    () => calcularResumenListado(ordenesOrdenadas),
    [ordenesOrdenadas]
  );

  const totalPaginasLista = tamanoPagina === 'todas'
    ? 1
    : Math.max(1, Math.ceil(ordenesOrdenadas.length / Number(tamanoPagina)));

  const paginaSeguraLista = Math.min(paginaActualLista, totalPaginasLista);

  const ordenesPaginadas = useMemo(() => {
    if (tamanoPagina === 'todas') return ordenesOrdenadas;
    const size = Number(tamanoPagina);
    const inicio = (paginaSeguraLista - 1) * size;
    return ordenesOrdenadas.slice(inicio, inicio + size);
  }, [ordenesOrdenadas, tamanoPagina, paginaSeguraLista]);

  const seleccionSet = useMemo(() => new Set(seleccionadas), [seleccionadas]);

  const todasEnPaginaSeleccionadas = ordenesPaginadas.length > 0 &&
    ordenesPaginadas.every(oc => seleccionSet.has(oc.id));

  const cantidadFiltrosAvanzados = useMemo(() => {
    const keys = [
      'tipoDocumento', 'tomoId', 'ano', 'cliente', 'proveedor', 'analista',
      'fechaDesde', 'fechaHasta', 'montoMin', 'montoMax', 'rangoMonto',
      'adjuntos', 'fechaEntrega', 'calidad'
    ];
    return keys.filter(k => filtros[k] !== '' && filtros[k] !== null && filtros[k] !== undefined).length;
  }, [filtros]);

  const hayFiltrosOOrdenActivos = useMemo(() => {
    const algunFiltro = Object.values(filtros).some(v => v !== '' && v !== null && v !== undefined);
    const ordenDistinto = ordenamiento.campo !== ORDEN_POR_DEFECTO.campo || ordenamiento.direccion !== ORDEN_POR_DEFECTO.direccion;
    return algunFiltro || ordenDistinto;
  }, [filtros, ordenamiento]);

  const etiquetasFiltrosActivos = useMemo(() => {
    const tags = [];
    if (filtros.busqueda) tags.push({ key: 'busqueda', label: `Búsqueda: "${filtros.busqueda}"` });
    if (filtros.estado) tags.push({ key: 'estado', label: `Estado: ${ETIQUETAS_ESTADO[filtros.estado] || filtros.estado}` });
    if (filtros.moneda) tags.push({ key: 'moneda', label: `Moneda: ${filtros.moneda}` });
    if (filtros.tipoDocumento) {
      tags.push({
        key: 'tipoDocumento',
        label: `Tipo: ${filtros.tipoDocumento === 'ORDEN_COMPRA' ? 'Orden de Compra' : 'Pedido'}`
      });
    }
    if (filtros.tomoId) {
      if (filtros.tomoId === 'SIN_TOMO') {
        tags.push({ key: 'tomoId', label: 'Tomo: Sin tomo asignado' });
      } else {
        const tomoObj = opcionesFiltro.tomos.find(t => t.id === String(filtros.tomoId));
        const nombreTomo = tomoObj ? tomoObj.titulo : `#${filtros.tomoId}`;
        tags.push({
          key: 'tomoId',
          label: `Tomo: ${nombreTomo.length > 34 ? `${nombreTomo.slice(0, 34)}...` : nombreTomo}`
        });
      }
    }
    if (filtros.ano) tags.push({ key: 'ano', label: `Año: ${filtros.ano}` });
    if (filtros.cliente) tags.push({ key: 'cliente', label: `Cliente: ${filtros.cliente}` });
    if (filtros.proveedor) {
      tags.push({
        key: 'proveedor',
        label: `Proveedor: ${filtros.proveedor === 'SIN_PROVEEDOR' ? 'Sin proveedor' : filtros.proveedor}`
      });
    }
    if (filtros.analista) tags.push({ key: 'analista', label: `Comprador: ${filtros.analista}` });
    if (filtros.fechaDesde) tags.push({ key: 'fechaDesde', label: `Desde: ${filtros.fechaDesde}` });
    if (filtros.fechaHasta) tags.push({ key: 'fechaHasta', label: `Hasta: ${filtros.fechaHasta}` });
    if (filtros.montoMin !== '') tags.push({ key: 'montoMin', label: `Monto mín: ${filtros.montoMin}` });
    if (filtros.montoMax !== '') tags.push({ key: 'montoMax', label: `Monto máx: ${filtros.montoMax}` });
    if (filtros.rangoMonto) {
      tags.push({
        key: 'rangoMonto',
        label: filtros.rangoMonto === 'con_monto' ? 'Con monto (> 0)' : 'Monto en 0 / Por cotizar'
      });
    }
    if (filtros.adjuntos) {
      const mapAdj = {
        con_foto: 'Con foto adjunta',
        multi_pagina: 'Multi-página (> 1 foto)',
        una_pagina: '1 sola página',
        sin_foto: 'Sin foto adjunta'
      };
      tags.push({ key: 'adjuntos', label: `Adjuntos: ${mapAdj[filtros.adjuntos] || filtros.adjuntos}` });
    }
    if (filtros.fechaEntrega) {
      tags.push({
        key: 'fechaEntrega',
        label: filtros.fechaEntrega === 'con_fecha' ? 'Con fecha de entrega' : 'Sin fecha de entrega'
      });
    }
    if (filtros.calidad) {
      tags.push({
        key: 'calidad',
        label: filtros.calidad === 'por_verificar' ? 'Por verificar' : 'Datos completos'
      });
    }
    return tags;
  }, [filtros, opcionesFiltro.tomos]);

  const actualizarFiltro = (campo, valor) => {
    setFiltros(prev => ({ ...prev, [campo]: valor }));
    setPaginaActualLista(1);
  };

  const limpiarFiltros = () => {
    setFiltros(FILTROS_INICIALES);
    setOrdenamiento(ORDEN_POR_DEFECTO);
    setPaginaActualLista(1);
  };

  const alternarOrdenColumna = (campo) => {
    const opcion = OPCIONES_ORDENAMIENTO.find(o => o.value === campo);
    setOrdenamiento(prev => {
      if (prev.campo === campo) {
        return { campo, direccion: prev.direccion === 'asc' ? 'desc' : 'asc' };
      }
      return { campo, direccion: opcion?.defaultDir || 'asc' };
    });
    setPaginaActualLista(1);
  };

  const alternarSeleccionOrden = (id) => {
    setSeleccionadas(prev => (
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    ));
  };

  const alternarSeleccionPagina = () => {
    const idsPagina = ordenesPaginadas.map(oc => oc.id);
    if (todasEnPaginaSeleccionadas) {
      const setPag = new Set(idsPagina);
      setSeleccionadas(prev => prev.filter(id => !setPag.has(id)));
    } else {
      setSeleccionadas(prev => Array.from(new Set([...prev, ...idsPagina])));
    }
  };

  const copiarNumeroOrden = async (oc) => {
    if (!oc?.numero_orden_compra) return;
    try {
      await navigator.clipboard.writeText(String(oc.numero_orden_compra));
      setCopiadoId(oc.id);
      setTimeout(() => setCopiadoId(curr => (curr === oc.id ? null : curr)), 1500);
    } catch (_) {
      // Clipboard no disponible en contexto sin permisos
    }
  };

  const cambiarEstadoLote = async (nuevoEstado) => {
    if (seleccionadas.length === 0 || actualizandoLote) return;
    try {
      setActualizandoLote(true);
      const res = await fetch('/api/ordenes/estado-lote', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: seleccionadas, estado_despacho: nuevoEstado })
      });

      if (res.status === 404) {
        const seleccionadasObjs = ordenes.filter(o => seleccionSet.has(o.id));
        await Promise.all(seleccionadasObjs.map(o => fetch(`/api/ordenes/${o.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            estado_despacho: nuevoEstado,
            subtotal: o.subtotal,
            alicuota_iva: o.alicuota_iva,
            monto_iva: o.monto_iva,
            monto_total: o.monto_total
          })
        })));
      } else {
        const data = await res.json();
        if (!data.success) {
          throw new Error(data.error || 'No se pudo actualizar el estado en lote.');
        }
      }

      setSeleccionadas([]);
      await cargarOrdenes();
    } catch (err) {
      console.error('Error al actualizar estado en lote:', err);
      alert(err.message || 'Error de conexión al actualizar las órdenes seleccionadas.');
    } finally {
      setActualizandoLote(false);
    }
  };

  const verDetalle = async (id) => {
    try {
      setCargandoDetalle(true);
      const res = await fetch(`/api/ordenes/${id}`);
      const data = await res.json();
      if (data.success) {
        setOrdenSeleccionada(data.data);
      }
    } catch (err) {
      console.error('Error al ver detalle:', err);
    } finally {
      setCargandoDetalle(false);
    }
  };

  const iniciarCreacion = () => {
    setFormData({
      ...ordenVacia,
      imagenes: [],
      items: [{ ...itemVacio }]
    });
    setEsEdicion(false);
    setOcrError('');
    setOcrExito('');
    setVistaPreviaImagen(null);
    setPaginaActivaForm(0);
    setTabFormulario('doc');
    setVistaModo('formulario');
  };

  const iniciarEdicion = async (id) => {
    try {
      setCargandoDetalle(true);
      const res = await fetch(`/api/ordenes/${id}`);
      const data = await res.json();
      if (data.success) {
        const imgs = data.data.imagenes || [];
        const itemsNormalizados = (data.data.items && data.data.items.length > 0 ? data.data.items : [{ ...itemVacio }]).map(it => {
          const eqs = Array.isArray(it.equivalencias) && it.equivalencias.length > 0
            ? it.equivalencias
            : [
                ...(it.fabricante1 || it.nombre_eq_fab1 || it.num_parte1
                  ? [{ fabricante: it.fabricante1 || '', nombre_eq_fab: it.nombre_eq_fab1 || '', num_parte: it.num_parte1 || '', espesor: it.espesor || '' }]
                  : []),
                ...(it.fabricante2 || it.nombre_eq_fab2 || it.num_parte2
                  ? [{ fabricante: it.fabricante2 || '', nombre_eq_fab: it.nombre_eq_fab2 || '', num_parte: it.num_parte2 || '', espesor: '' }]
                  : [])
              ];
          return {
            ...itemVacio,
            ...it,
            equivalencias: eqs.length > 0 ? eqs : [{ fabricante: '', nombre_eq_fab: '', num_parte: '', espesor: '' }]
          };
        });
        setFormData({
          ...data.data,
          imagenes: imgs,
          items: itemsNormalizados
        });
        setEsEdicion(true);
        setOcrError('');
        setOcrExito('');
        setVistaPreviaImagen(imgs[0]?.ruta_imagen || data.data.ruta_imagen_adjunta || null);
        setPaginaActivaForm(0);
        setTabFormulario('doc');
        setVistaModo('formulario');
      }
    } catch (err) {
      console.error('Error al preparar edición:', err);
    } finally {
      setCargandoDetalle(false);
    }
  };

  const procesarImagenesConOCR = async (archivosEntrada, reemplazarTodo = false) => {
    const files = Array.from(archivosEntrada || []).filter(f => f.type.startsWith('image/') || f.name.toLowerCase().endsWith('.pdf'));
    if (files.length === 0) return;

    const esAdicionDePagina = !reemplazarTodo && Array.isArray(formData.imagenes) && formData.imagenes.length > 0;

    try {
      setOcrCargando(true);
      setOcrError('');
      setOcrExito('');

      const bodyFormData = new FormData();
      if (esAdicionDePagina) {
        bodyFormData.append('imagenes_previas', JSON.stringify(formData.imagenes));
      }
      files.forEach(f => {
        bodyFormData.append('imagenes_orden', f);
      });

      const res = await fetch('/api/ordenes/ocr-extraer', {
        method: 'POST',
        body: bodyFormData
      });

      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || 'No se pudieron leer las fotos cargadas.');
      }

      const ext = data.datos || {};
      const listaArchivos = data.archivos || (data.archivo ? [data.archivo] : []);

      let nuevosItems = [];
      if (Array.isArray(ext.items) && ext.items.length > 0) {
        nuevosItems = ext.items.map((it, idx) => {
          const specs = it.especificaciones_tecnicas || '';
          const equivalencias = Array.isArray(it.equivalencias) && it.equivalencias.length > 0
            ? it.equivalencias.map(eq => ({
                fabricante: (eq.fabricante || '').trim(),
                nombre_eq_fab: (eq.nombre_eq_fab || '').trim(),
                num_parte: (eq.num_parte || '').trim(),
                espesor: (eq.espesor || '').trim()
              }))
            : [];

          const fabricante1 = it.fabricante1 || equivalencias[0]?.fabricante || (specs.match(/Fabricante1?\s*:\s*([^\n\r]+)/i) || [])[1] || '';
          const nombre_eq_fab1 = it.nombre_eq_fab1 || equivalencias[0]?.nombre_eq_fab || '';
          const num_parte1 = it.num_parte1 || equivalencias[0]?.num_parte || (specs.match(/N[uú]m\.?\s*Parte\s*:\s*([^\n\r]+)/i) || [])[1] || '';
          const espesor = it.espesor || (specs.match(/Espesor[^:\n\r]*:\s*([^\n\r]+)/i) || [])[1] || '';
          const ancho = it.ancho || (specs.match(/Ancho[^:\n\r]*:\s*([^\n\r]+)/i) || [])[1] || '';
          const largo = it.largo || (specs.match(/Largo[^:\n\r]*:\s*([^\n\r]+)/i) || [])[1] || '';
          const diametro = it.diametro || (specs.match(/Di[aá]metro[^:\n\r]*:\s*([^\n\r]+)/i) || [])[1] || '';
          const temperatura = it.temperatura || (specs.match(/temp(?:\.|eratura)?\s*[:.]?\s*([^\n\r]+)/i) || [])[1] || '';
          const presion = it.presion || (specs.match(/Presi[oó]n[^:\n\r]*:\s*([^\n\r]+)/i) || [])[1] || '';
          const tipo_empacadura = it.tipo_empacadura || '';
          const material = it.material || (specs.match(/Material[^:\n\r]*:\s*([^\n\r]+)/i) || [])[1] || '';
          const fabricante2 = it.fabricante2 || equivalencias[1]?.fabricante || '';
          const nombre_eq_fab2 = it.nombre_eq_fab2 || equivalencias[1]?.nombre_eq_fab || '';
          const num_parte2 = it.num_parte2 || equivalencias[1]?.num_parte || '';

          if (equivalencias.length === 0 && (fabricante1 || nombre_eq_fab1 || num_parte1)) {
            equivalencias.push({
              fabricante: fabricante1.trim(),
              nombre_eq_fab: nombre_eq_fab1.trim(),
              num_parte: num_parte1.trim(),
              espesor: espesor.trim()
            });
          }

          const mmMatch = (`${it.denominacion || ''} ${num_parte1}`).match(/\b(MM-[A-Z0-9-]+)\b/i);
          const codigoMamusa = it.codigo_mamusa
            || (mmMatch ? mmMatch[1].toUpperCase() : '')
            || (/mamusa/i.test(fabricante1) && num_parte1 ? `MM-${num_parte1.split('-')[0].replace(/\D/g, '')}` : '');

          const cant = Number(it.cantidad) || 1;
          const precio = Number(it.precio_unitario) || 0;
          const totalLinea = Number(it.monto_total) || (cant * precio);

          return {
            posicion: String(it.posicion || (idx + 1) * 10).padStart(5, '0'),
            codigo_material_cliente: it.codigo_material || '',
            codigo_mamusa: codigoMamusa,
            denominacion: it.denominacion || 'Empacadura Industrial',
            fabricante1: fabricante1.trim(),
            nombre_eq_fab1: nombre_eq_fab1.trim(),
            num_parte1: num_parte1.trim(),
            espesor: espesor.trim(),
            ancho: ancho.trim(),
            largo: largo.trim(),
            diametro: diametro.trim(),
            temperatura: temperatura.trim(),
            presion: presion.trim(),
            tipo_empacadura: tipo_empacadura.trim(),
            material: material.trim(),
            fabricante2: fabricante2.trim(),
            nombre_eq_fab2: nombre_eq_fab2.trim(),
            num_parte2: num_parte2.trim(),
            equivalencias: equivalencias.length > 0 ? equivalencias : [{ fabricante: '', nombre_eq_fab: '', num_parte: '', espesor: '' }],
            especificaciones_tecnicas: specs.trim(),
            cantidad: cant,
            unidad: it.unidad_medida || 'c/u',
            precio_unitario: precio,
            total_linea: totalLinea
          };
        });
      } else {
        nuevosItems = formData.items && formData.items.length > 0 ? formData.items : [{ ...itemVacio }];
      }

      const combinarEquivalencias = (prevEqs = [], extEqs = []) => {
        const len = Math.max(prevEqs.length, extEqs.length);
        const out = [];
        for (let i = 0; i < len; i++) {
          const p = prevEqs[i] || {};
          const e = extEqs[i] || {};
          out.push({
            fabricante: p.fabricante || e.fabricante || '',
            nombre_eq_fab: p.nombre_eq_fab || e.nombre_eq_fab || '',
            num_parte: p.num_parte || e.num_parte || '',
            espesor: p.espesor || e.espesor || ''
          });
        }
        return out.length > 0 ? out : [{ fabricante: '', nombre_eq_fab: '', num_parte: '', espesor: '' }];
      };

      const mergeItems = (prevItems = [], extItems = []) => {
        if (!esAdicionDePagina) return extItems;
        const result = [];
        const usedPrevPos = new Set();

        extItems.forEach(extIt => {
          const prevIt = prevItems.find(p => p.posicion === extIt.posicion && (p.denominacion || p.codigo_material_cliente));
          if (!prevIt) {
            result.push(extIt);
            return;
          }
          usedPrevPos.add(prevIt.posicion);
          const cant = Number(prevIt.cantidad) > 1 ? Number(prevIt.cantidad) : (Number(extIt.cantidad) || Number(prevIt.cantidad) || 1);
          const precio = Number(prevIt.precio_unitario) > 0 ? Number(prevIt.precio_unitario) : (Number(extIt.precio_unitario) || 0);
          const totalLinea = (cant * precio) > 0 ? (cant * precio) : (Number(prevIt.total_linea) || Number(extIt.total_linea) || 0);
          const mergedEqs = combinarEquivalencias(prevIt.equivalencias, extIt.equivalencias);
          result.push({
            ...extIt,
            ...prevIt,
            codigo_material_cliente: prevIt.codigo_material_cliente || extIt.codigo_material_cliente,
            codigo_mamusa: prevIt.codigo_mamusa || extIt.codigo_mamusa,
            denominacion: prevIt.denominacion || extIt.denominacion,
            fabricante1: prevIt.fabricante1 || mergedEqs[0]?.fabricante || extIt.fabricante1,
            nombre_eq_fab1: prevIt.nombre_eq_fab1 || mergedEqs[0]?.nombre_eq_fab || extIt.nombre_eq_fab1,
            num_parte1: prevIt.num_parte1 || mergedEqs[0]?.num_parte || extIt.num_parte1,
            fabricante2: prevIt.fabricante2 || mergedEqs[1]?.fabricante || extIt.fabricante2,
            nombre_eq_fab2: prevIt.nombre_eq_fab2 || mergedEqs[1]?.nombre_eq_fab || extIt.nombre_eq_fab2,
            num_parte2: prevIt.num_parte2 || mergedEqs[1]?.num_parte || extIt.num_parte2,
            espesor: prevIt.espesor || extIt.espesor,
            ancho: prevIt.ancho || extIt.ancho,
            largo: prevIt.largo || extIt.largo,
            diametro: prevIt.diametro || extIt.diametro,
            temperatura: prevIt.temperatura || extIt.temperatura,
            presion: prevIt.presion || extIt.presion,
            tipo_empacadura: prevIt.tipo_empacadura || extIt.tipo_empacadura,
            material: prevIt.material || extIt.material,
            especificaciones_tecnicas: (extIt.especificaciones_tecnicas || '').length > (prevIt.especificaciones_tecnicas || '').length
              ? extIt.especificaciones_tecnicas
              : prevIt.especificaciones_tecnicas,
            equivalencias: mergedEqs,
            cantidad: cant,
            unidad: prevIt.unidad && prevIt.unidad !== 'c/u' ? prevIt.unidad : (extIt.unidad || prevIt.unidad || 'c/u'),
            precio_unitario: precio,
            total_linea: totalLinea
          });
        });

        prevItems.forEach(p => {
          if (!usedPrevPos.has(p.posicion) && (p.denominacion || p.codigo_material_cliente)) {
            result.push(p);
          }
        });

        return result.length > 0 ? result : extItems;
      };

      const hoy = new Date().toISOString().split('T')[0];

      setFormData(prev => {
        const itemsFinales = mergeItems(prev.items, nuevosItems);
        const alicFinal = ext.alicuota_iva !== undefined ? Number(ext.alicuota_iva) : (Number(prev.alicuota_iva) || 12);
        const calc = recalcularTotales(itemsFinales, alicFinal);
        const subtotalFinal = calc.subtotal > 0 ? calc.subtotal : (Number(ext.subtotal) || Number(prev.subtotal) || 0);
        const montoIvaFinal = calc.subtotal > 0 ? calc.monto_iva : (Number(ext.monto_iva) || (subtotalFinal * alicFinal / 100));
        const montoTotalFinal = calc.subtotal > 0 ? calc.monto_total : (Number(ext.monto_total) || (subtotalFinal + montoIvaFinal));
        const monedaNorm = ext.moneda === 'USD'
          ? 'USD'
          : (ext.moneda === 'Bs.F' ? 'Bs.F' : (ext.moneda === 'Bs' ? 'Bs' : (prev.moneda || 'Bs.')));

        const choose = (extVal, prevVal) => (esAdicionDePagina ? (prevVal || extVal) : (extVal || prevVal));

        return {
          ...prev,
          // Tab 1: Datos de la Orden
          tipo_documento: choose(ext.tipo_documento, prev.tipo_documento),
          numero_orden_compra: choose(ext.numero_orden_compra, prev.numero_orden_compra),
          numero_pedido_interno: choose(ext.numero_pedido_interno, prev.numero_pedido_interno),
          fecha_emision: (prev.fecha_emision === hoy ? (ext.fecha_emision || prev.fecha_emision) : choose(ext.fecha_emision, prev.fecha_emision)),
          nuestra_referencia: choose(ext.nuestra_referencia, prev.nuestra_referencia),
          codigo_formulario: choose(ext.codigo_formulario, prev.codigo_formulario),
          pagina_actual: ext.pagina_actual || prev.pagina_actual,
          paginas_totales: Math.max(Number(ext.paginas_totales || 1), listaArchivos.length, Number(prev.paginas_totales || 1)),

          // Tab 2: Cliente y Proveedor
          cliente_nombre: choose(ext.cliente_nombre, prev.cliente_nombre),
          cliente_rif: choose(ext.cliente_rif, prev.cliente_rif),
          cliente_nit: choose(ext.cliente_nit, prev.cliente_nit),
          cliente_direccion_fiscal: choose(ext.cliente_direccion_fiscal, prev.cliente_direccion_fiscal),
          cliente_direccion_entrega: choose(ext.cliente_direccion_entrega || ext.lugar_entrega, prev.cliente_direccion_entrega),
          cliente_analista_compras: choose(ext.cliente_analista_compras || ext.analista_comprador, prev.cliente_analista_compras),
          cliente_departamento: choose(ext.cliente_departamento, prev.cliente_departamento),
          cliente_telefono: choose(ext.cliente_telefono, prev.cliente_telefono),
          cliente_fax: choose(ext.cliente_fax, prev.cliente_fax),
          cliente_email: choose(ext.cliente_email, prev.cliente_email),

          proveedor_nombre: choose(ext.proveedor_nombre, prev.proveedor_nombre),
          proveedor_rif: choose(ext.proveedor_rif, prev.proveedor_rif),
          proveedor_nit: choose(ext.proveedor_nit, prev.proveedor_nit),
          proveedor_codigo_sector: choose(ext.proveedor_codigo_sector, prev.proveedor_codigo_sector),
          proveedor_direccion: choose(ext.proveedor_direccion, prev.proveedor_direccion),
          proveedor_responsable: choose(ext.proveedor_responsable, prev.proveedor_responsable),
          proveedor_telefono: choose(ext.proveedor_telefono || ext.proveedor_contacto, prev.proveedor_telefono),
          proveedor_email: choose(ext.proveedor_email, prev.proveedor_email),

          // Tab 3: Entrega y Pago
          lugar_entrega: choose(ext.lugar_entrega || ext.cliente_direccion_entrega, prev.lugar_entrega),
          fecha_entrega_limite: choose(ext.fecha_entrega_acordada, prev.fecha_entrega_limite),
          condiciones_pago: choose(ext.condiciones_pago, prev.condiciones_pago),
          moneda: monedaNorm,
          transporte_flete: choose(ext.transporte_flete, prev.transporte_flete),
          finalidad: choose(ext.finalidad, prev.finalidad),

          // Tab 4: Materiales y Totales
          subtotal: subtotalFinal,
          alicuota_iva: alicFinal,
          monto_iva: montoIvaFinal,
          monto_total: montoTotalFinal,
          items: itemsFinales,

          // Tab 5: Firmas y Notas
          aprobado_por: choose(ext.aprobado_por, prev.aprobado_por),
          fecha_aprobacion: choose(ext.fecha_aprobacion, prev.fecha_aprobacion),
          firma_aprobado: Boolean(prev.firma_aprobado || ext.firma_aprobado),
          recibido_por: choose(ext.recibido_por, prev.recibido_por),
          fecha_recepcion: choose(ext.fecha_recepcion, prev.fecha_recepcion),
          firma_recibido: Boolean(prev.firma_recibido || ext.firma_recibido),
          notas_manuscritas: choose(ext.notas_manuscritas, prev.notas_manuscritas),
          observaciones: (ext.observaciones && ext.observaciones.length > (prev.observaciones || '').length)
            ? ext.observaciones
            : (prev.observaciones || ext.observaciones),

          // Adjuntos
          ruta_imagen_adjunta: listaArchivos[0]?.ruta_imagen || prev.ruta_imagen_adjunta,
          nombre_archivo_adjunto: listaArchivos[0]?.nombre_archivo || prev.nombre_archivo_adjunto,
          imagenes: listaArchivos.length > 0 ? listaArchivos : prev.imagenes
        };
      });

      setPaginaActivaForm(esAdicionDePagina ? Math.max(0, listaArchivos.length - files.length) : 0);
      setVistaPreviaImagen(listaArchivos[0]?.ruta_imagen || null);
      setOcrExito(
        esAdicionDePagina
          ? `¡Página agregada! Ahora hay ${listaArchivos.length} página(s) leída(s) y combinadas en esta orden.`
          : `¡${listaArchivos.length} página(s) leída(s) con éxito! Revisa y corrige cualquier dato si es necesario.`
      );
    } catch (err) {
      console.error('Error al leer fotos:', err);
      setOcrError(err.message || 'No se pudieron leer las fotos cargadas.');
    } finally {
      setOcrCargando(false);
    }
  };

  const eliminarOrden = async (id, num) => {
    if (!window.confirm(`¿Está seguro de eliminar la Orden de Compra Nº "${num}"? Esta acción no se puede deshacer.`)) {
      return;
    }
    try {
      const res = await fetch(`/api/ordenes/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        alert('Orden de compra eliminada con éxito.');
        cargarOrdenes();
        if (ordenSeleccionada?.id === id) {
          setVistaModo('lista');
          setOrdenSeleccionada(null);
        }
      } else {
        alert(`Error: ${data.error}`);
      }
    } catch (err) {
      console.error('Error al eliminar orden:', err);
      alert('Error de conexión al eliminar orden.');
    }
  };

  // Recálculo automático de subtotales, IVA y total
  const recalcularTotales = (items, alicuota) => {
    const subtotal = items.reduce((sum, it) => {
      const c = Number(it.cantidad) || 0;
      const p = Number(it.precio_unitario) || 0;
      return sum + (c * p);
    }, 0);

    const alic = Number(alicuota) || 0;
    const montoIva = subtotal * (alic / 100);
    const montoTotal = subtotal + montoIva;

    return {
      subtotal,
      monto_iva: montoIva,
      monto_total: montoTotal
    };
  };

  const handleItemChange = (index, field, value) => {
    const nuevosItems = [...formData.items];
    nuevosItems[index] = {
      ...nuevosItems[index],
      [field]: value
    };

    if (field === 'cantidad' || field === 'precio_unitario') {
      const c = Number(field === 'cantidad' ? value : nuevosItems[index].cantidad) || 0;
      const p = Number(field === 'precio_unitario' ? value : nuevosItems[index].precio_unitario) || 0;
      nuevosItems[index].total_linea = c * p;
    }

    const { subtotal, monto_iva, monto_total } = recalcularTotales(nuevosItems, formData.alicuota_iva);

    setFormData({
      ...formData,
      items: nuevosItems,
      subtotal,
      monto_iva,
      monto_total
    });
  };

  const syncEquivalenciasToItem = (item, eqs) => ({
    ...item,
    equivalencias: eqs,
    fabricante1: eqs[0]?.fabricante || '',
    nombre_eq_fab1: eqs[0]?.nombre_eq_fab || '',
    num_parte1: eqs[0]?.num_parte || '',
    fabricante2: eqs[1]?.fabricante || '',
    nombre_eq_fab2: eqs[1]?.nombre_eq_fab || '',
    num_parte2: eqs[1]?.num_parte || ''
  });

  const handleEquivalenciaChange = (itemIndex, eqIndex, field, value) => {
    const nuevosItems = [...formData.items];
    const eqs = [...(nuevosItems[itemIndex].equivalencias || [])];
    eqs[eqIndex] = { ...eqs[eqIndex], [field]: value };
    nuevosItems[itemIndex] = syncEquivalenciasToItem(nuevosItems[itemIndex], eqs);
    setFormData({ ...formData, items: nuevosItems });
  };

  const agregarEquivalencia = (itemIndex) => {
    const nuevosItems = [...formData.items];
    const eqs = [...(nuevosItems[itemIndex].equivalencias || []), { fabricante: '', nombre_eq_fab: '', num_parte: '', espesor: '' }];
    nuevosItems[itemIndex] = syncEquivalenciasToItem(nuevosItems[itemIndex], eqs);
    setFormData({ ...formData, items: nuevosItems });
  };

  const eliminarEquivalencia = (itemIndex, eqIndex) => {
    const nuevosItems = [...formData.items];
    const eqs = (nuevosItems[itemIndex].equivalencias || []).filter((_, i) => i !== eqIndex);
    const finalEqs = eqs.length > 0 ? eqs : [{ fabricante: '', nombre_eq_fab: '', num_parte: '', espesor: '' }];
    nuevosItems[itemIndex] = syncEquivalenciasToItem(nuevosItems[itemIndex], finalEqs);
    setFormData({ ...formData, items: nuevosItems });
  };

  const agregarItem = () => {
    const posNum = (formData.items.length + 1) * 10;
    const nuevo = {
      ...itemVacio,
      equivalencias: [{ fabricante: '', nombre_eq_fab: '', num_parte: '', espesor: '' }],
      posicion: String(posNum).padStart(5, '0')
    };
    const nuevosItems = [...formData.items, nuevo];
    const { subtotal, monto_iva, monto_total } = recalcularTotales(nuevosItems, formData.alicuota_iva);

    setFormData({
      ...formData,
      items: nuevosItems,
      subtotal,
      monto_iva,
      monto_total
    });
  };

  const eliminarItem = (index) => {
    if (formData.items.length <= 1) {
      alert('La orden de compra debe tener al menos un material.');
      return;
    }
    const nuevosItems = formData.items.filter((_, idx) => idx !== index);
    const { subtotal, monto_iva, monto_total } = recalcularTotales(nuevosItems, formData.alicuota_iva);

    setFormData({
      ...formData,
      items: nuevosItems,
      subtotal,
      monto_iva,
      monto_total
    });
  };

  const guardarOrden = async (e) => {
    e.preventDefault();
    if (!formData.numero_orden_compra || !formData.cliente_nombre || !formData.fecha_emision) {
      alert('Por favor complete los campos requeridos: Nº de Orden, Cliente y Fecha de Emisión.');
      return;
    }

    try {
      const url = esEdicion ? `/api/ordenes/${formData.id}` : '/api/ordenes';
      const method = esEdicion ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData)
      });
      const data = await res.json();

      if (data.success) {
        alert(esEdicion ? 'Orden de compra actualizada con éxito.' : 'Orden de compra creada con éxito.');
        cargarOrdenes();
        if (esEdicion) {
          verDetalle(formData.id);
        } else if (data.data?.id) {
          verDetalle(data.data.id);
        } else {
          setVistaModo('lista');
        }
      } else {
        alert(`Error al guardar: ${data.error}`);
      }
    } catch (err) {
      console.error('Error al guardar orden:', err);
      alert('Error de conexión con el servidor.');
    }
  };

  const registrarEntrega = async (e) => {
    e.preventDefault();
    if (!datosEntrega.cantidad_entregada || Number(datosEntrega.cantidad_entregada) <= 0) {
      alert('Ingrese una cantidad válida mayor a cero.');
      return;
    }

    try {
      const res = await fetch(`/api/ordenes/${modalEntrega}/entregas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(datosEntrega)
      });
      const data = await res.json();
      if (data.success) {
        alert('Entrega parcial registrada exitosamente.');
        setModalEntrega(null);
        setDatosEntrega({
          cantidad_entregada: '',
          numero_factura: '',
          fecha_entrega: new Date().toISOString().split('T')[0],
          observaciones: ''
        });
        cargarOrdenes();
        if (ordenSeleccionada?.id === modalEntrega) {
          verDetalle(modalEntrega);
        }
      } else {
        alert(`Error: ${data.error}`);
      }
    } catch (err) {
      console.error('Error al registrar entrega:', err);
      alert('Error de conexión con el servidor.');
    }
  };

  return (
    <div style={{ padding: '24px', maxWidth: '1450px', margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>
      
      {/* ============================================================== */}
      {/* VISTA 1: LISTADO DE ÓRDENES DE COMPRA                         */}
      {/* ============================================================== */}
      {vistaModo === 'lista' && (() => {
        const inicioMostrado = ordenesOrdenadas.length === 0
          ? 0
          : (tamanoPagina === 'todas' ? 1 : ((paginaSeguraLista - 1) * Number(tamanoPagina)) + 1);
        const finMostrado = tamanoPagina === 'todas'
          ? ordenesOrdenadas.length
          : Math.min(paginaSeguraLista * Number(tamanoPagina), ordenesOrdenadas.length);

        const ordenesParaExportar = seleccionadas.length > 0
          ? ordenesOrdenadas.filter(oc => seleccionSet.has(oc.id))
          : ordenesOrdenadas;

        const columnasTabla = [
          { key: 'numero_orden_compra', label: 'Nº Orden / Pedido' },
          { key: 'cliente_nombre', label: 'Cliente / Comprador' },
          { key: 'proveedor_nombre', label: 'Proveedor' },
          { key: 'fecha_emision', label: 'Fecha de la Orden' },
          { key: 'total_items', label: 'Materiales' },
          { key: 'monto_total', label: 'Monto Total' },
          { key: 'estado_despacho', label: 'Estado de Entrega' }
        ];

        const chipsRapidos = [
          {
            id: 'todas',
            label: `Todas (${opcionesFiltro.contadoresRapidos.total})`,
            activo: !filtros.estado && !filtros.tipoDocumento && !filtros.calidad && !filtros.adjuntos,
            onClick: () => {
              setFiltros(prev => ({
                ...prev,
                estado: '',
                tipoDocumento: '',
                calidad: '',
                adjuntos: ''
              }));
              setPaginaActualLista(1);
            }
          },
          {
            id: 'pendientes',
            label: `Pendientes (${opcionesFiltro.contadoresRapidos.pendientes})`,
            activo: filtros.estado === 'PENDIENTE_DESPACHAR',
            onClick: () => actualizarFiltro('estado', filtros.estado === 'PENDIENTE_DESPACHAR' ? '' : 'PENDIENTE_DESPACHAR')
          },
          {
            id: 'parciales',
            label: `Parciales (${opcionesFiltro.contadoresRapidos.parciales})`,
            activo: filtros.estado === 'PARCIAL',
            onClick: () => actualizarFiltro('estado', filtros.estado === 'PARCIAL' ? '' : 'PARCIAL')
          },
          {
            id: 'entregadas',
            label: `Entregadas (${opcionesFiltro.contadoresRapidos.despachadas})`,
            activo: filtros.estado === 'DESPACHADO',
            onClick: () => actualizarFiltro('estado', filtros.estado === 'DESPACHADO' ? '' : 'DESPACHADO')
          },
          {
            id: 'oc',
            label: `Órdenes de Compra (${opcionesFiltro.contadoresRapidos.ordenesCompra})`,
            activo: filtros.tipoDocumento === 'ORDEN_COMPRA',
            onClick: () => actualizarFiltro('tipoDocumento', filtros.tipoDocumento === 'ORDEN_COMPRA' ? '' : 'ORDEN_COMPRA')
          },
          {
            id: 'pedidos',
            label: `Pedidos (${opcionesFiltro.contadoresRapidos.pedidos})`,
            activo: filtros.tipoDocumento === 'PEDIDO',
            onClick: () => actualizarFiltro('tipoDocumento', filtros.tipoDocumento === 'PEDIDO' ? '' : 'PEDIDO')
          },
          {
            id: 'verificar',
            label: `Por verificar (${opcionesFiltro.contadoresRapidos.porVerificar})`,
            activo: filtros.calidad === 'por_verificar',
            alerta: opcionesFiltro.contadoresRapidos.porVerificar > 0,
            onClick: () => actualizarFiltro('calidad', filtros.calidad === 'por_verificar' ? '' : 'por_verificar')
          },
          {
            id: 'multipag',
            label: `Multi-página (${opcionesFiltro.contadoresRapidos.multiPagina})`,
            activo: filtros.adjuntos === 'multi_pagina',
            onClick: () => actualizarFiltro('adjuntos', filtros.adjuntos === 'multi_pagina' ? '' : 'multi_pagina')
          }
        ];

        const paginasVisibles = [];
        if (totalPaginasLista > 1) {
          const inicioPag = Math.max(1, paginaSeguraLista - 2);
          const finPag = Math.min(totalPaginasLista, inicioPag + 4);
          const inicioAjustado = Math.max(1, finPag - 4);
          for (let p = inicioAjustado; p <= finPag; p += 1) {
            paginasVisibles.push(p);
          }
        }

        return (
          <div>
            <style>{`
              .oc-control {
                font-size: 13px;
                color: #111827;
                background: #ffffff;
                border: 1px solid #d1d5db;
                border-radius: 6px;
                transition: border-color 0.15s ease, box-shadow 0.15s ease;
              }
              .oc-control::placeholder {
                color: #6b7280;
                opacity: 1;
              }
              .oc-control:focus {
                outline: none;
                border-color: #1e40af;
                box-shadow: 0 0 0 3px rgba(30, 64, 175, 0.12);
              }
              .oc-btn:focus-visible, .oc-chip:focus-visible, .oc-th-sort:focus-visible {
                outline: 2px solid #1e40af;
                outline-offset: 2px;
              }
              .oc-btn:disabled {
                opacity: 0.5;
                cursor: not-allowed;
              }
              .oc-row {
                transition: background-color 0.12s ease;
              }
              .oc-row:hover {
                background-color: #f8fafc;
              }
              .oc-th-sort {
                cursor: pointer;
                user-select: none;
                transition: background-color 0.12s ease, color 0.12s ease;
              }
              .oc-th-sort:hover {
                background-color: #f1f5f9;
                color: #111827;
              }
              .oc-tabular {
                font-variant-numeric: tabular-nums;
              }
              @keyframes oc-spin {
                from { transform: rotate(0deg); }
                to { transform: rotate(360deg); }
              }
              .oc-spin {
                animation: oc-spin 0.9s linear infinite;
              }
            `}</style>

            {/* Header Bar */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', flexWrap: 'wrap', gap: '14px' }}>
              <div>
                <h2 style={{ fontSize: '20px', fontWeight: '800', color: '#111827', margin: 0 }}>
                  Órdenes de Compra y Pedidos
                </h2>
                <p style={{ fontSize: '13px', color: '#4b5563', margin: '4px 0 0 0' }}>
                  Búsqueda multi-campo, filtros operativos, ordenamiento y exportación de registros.
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="oc-btn"
                  disabled={ordenesParaExportar.length === 0}
                  onClick={() => descargarCsvOrdenes(ordenesParaExportar, seleccionadas.length > 0 ? 'ordenes_seleccion' : 'ordenes_filtradas')}
                  title="Descargar en formato CSV compatible con Excel"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '7px',
                    background: '#ffffff',
                    color: '#1f2937',
                    border: '1px solid #d1d5db',
                    padding: '9px 14px',
                    borderRadius: '6px',
                    fontSize: '13px',
                    fontWeight: '600',
                    cursor: ordenesParaExportar.length === 0 ? 'not-allowed' : 'pointer'
                  }}
                >
                  <Download size={15} />
                  <span>
                    {seleccionadas.length > 0
                      ? `Exportar selección (${ordenesParaExportar.length})`
                      : `Exportar CSV (${ordenesParaExportar.length})`}
                  </span>
                </button>

                <button
                  type="button"
                  className="oc-btn"
                  onClick={iniciarCreacion}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    background: '#dc2626',
                    color: '#ffffff',
                    border: 'none',
                    padding: '10px 18px',
                    borderRadius: '6px',
                    fontSize: '13px',
                    fontWeight: '700',
                    cursor: 'pointer',
                    boxShadow: '0 2px 4px rgba(220,38,38,0.2)'
                  }}
                >
                  <Plus size={16} />
                  <span>Nueva Orden de Compra</span>
                </button>
              </div>
            </div>

            {/* Panel de Búsqueda, Filtros y Ordenamiento */}
            <div style={{ background: '#ffffff', borderRadius: '8px', padding: '16px', border: '1px solid #e5e7eb', marginBottom: '16px', boxShadow: '0 1px 2px rgba(0,0,0,0.03)' }}>
              {/* Fila principal */}
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ flex: '1 1 300px', position: 'relative' }}>
                  <input
                    type="text"
                    className="oc-control"
                    aria-label="Buscar órdenes por múltiples campos"
                    placeholder="Buscar por N° orden, ref., cliente, RIF, comprador, material o código..."
                    value={filtros.busqueda}
                    onChange={(e) => actualizarFiltro('busqueda', e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape' && filtros.busqueda) {
                        actualizarFiltro('busqueda', '');
                      }
                    }}
                    style={{ width: '100%', padding: '9px 34px 9px 36px', boxSizing: 'border-box' }}
                  />
                  <Search size={16} color="#4b5563" style={{ position: 'absolute', left: '11px', top: '10px', pointerEvents: 'none' }} />
                  {filtros.busqueda && (
                    <button
                      type="button"
                      onClick={() => actualizarFiltro('busqueda', '')}
                      title="Limpiar búsqueda"
                      aria-label="Limpiar búsqueda"
                      style={{ position: 'absolute', right: '8px', top: '7px', background: '#f3f4f6', border: 'none', borderRadius: '4px', padding: '4px', cursor: 'pointer', color: '#4b5563', display: 'flex', alignItems: 'center' }}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                <select
                  className="oc-control"
                  aria-label="Filtrar por estado de entrega"
                  value={filtros.estado}
                  onChange={(e) => actualizarFiltro('estado', e.target.value)}
                  style={{ padding: '9px 10px' }}
                >
                  <option value="">Todos los Estados</option>
                  <option value="PENDIENTE_DESPACHAR">Pendiente por entregar</option>
                  <option value="PARCIAL">Entrega parcial</option>
                  <option value="DESPACHADO">Entregado</option>
                </select>

                <select
                  className="oc-control"
                  aria-label="Filtrar por moneda"
                  value={filtros.moneda}
                  onChange={(e) => actualizarFiltro('moneda', e.target.value)}
                  style={{ padding: '9px 10px' }}
                >
                  <option value="">Todas las Monedas</option>
                  {opcionesFiltro.monedas.map(mon => (
                    <option key={mon} value={mon}>{mon}</option>
                  ))}
                </select>

                {/* Control de Ordenamiento */}
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  <select
                    className="oc-control"
                    aria-label="Ordenar resultados por"
                    value={ordenamiento.campo}
                    onChange={(e) => {
                      const nuevoCampo = e.target.value;
                      const def = OPCIONES_ORDENAMIENTO.find(o => o.value === nuevoCampo);
                      setOrdenamiento({ campo: nuevoCampo, direccion: def?.defaultDir || 'desc' });
                      setPaginaActualLista(1);
                    }}
                    style={{ padding: '9px 10px', borderTopRightRadius: 0, borderBottomRightRadius: 0 }}
                  >
                    {OPCIONES_ORDENAMIENTO.map(op => (
                      <option key={op.value} value={op.value}>Ordenar: {op.label}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="oc-btn"
                    onClick={() => {
                      setOrdenamiento(prev => ({ ...prev, direccion: prev.direccion === 'asc' ? 'desc' : 'asc' }));
                      setPaginaActualLista(1);
                    }}
                    title={ordenamiento.direccion === 'asc' ? 'Orden ascendente (clic para cambiar)' : 'Orden descendente (clic para cambiar)'}
                    aria-label="Cambiar dirección de ordenamiento"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '9px 11px',
                      background: '#f8fafc',
                      border: '1px solid #d1d5db',
                      borderLeft: 'none',
                      borderTopRightRadius: '6px',
                      borderBottomRightRadius: '6px',
                      fontSize: '12px',
                      fontWeight: '700',
                      color: '#1f2937',
                      cursor: 'pointer'
                    }}
                  >
                    {ordenamiento.direccion === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
                    <span>{ordenamiento.direccion === 'asc' ? 'Asc' : 'Desc'}</span>
                  </button>
                </div>

                {/* Botón Más Filtros */}
                <button
                  type="button"
                  className="oc-btn"
                  onClick={() => setMostrarFiltrosAvanzados(prev => !prev)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '9px 12px',
                    background: mostrarFiltrosAvanzados || cantidadFiltrosAvanzados > 0 ? '#eff6ff' : '#ffffff',
                    border: mostrarFiltrosAvanzados || cantidadFiltrosAvanzados > 0 ? '1px solid #93c5fd' : '1px solid #d1d5db',
                    borderRadius: '6px',
                    fontSize: '13px',
                    fontWeight: '600',
                    color: mostrarFiltrosAvanzados || cantidadFiltrosAvanzados > 0 ? '#1e40af' : '#374151',
                    cursor: 'pointer'
                  }}
                >
                  <SlidersHorizontal size={15} />
                  <span>Más filtros</span>
                  {cantidadFiltrosAvanzados > 0 && (
                    <span className="oc-tabular" style={{ background: '#1e40af', color: '#ffffff', borderRadius: '999px', padding: '1px 7px', fontSize: '11px', fontWeight: '700' }}>
                      {cantidadFiltrosAvanzados}
                    </span>
                  )}
                </button>

                {/* Refrescar datos */}
                <button
                  type="button"
                  className="oc-btn"
                  onClick={() => {
                    cargarOrdenes();
                    cargarTomos();
                  }}
                  title="Actualizar datos desde el servidor"
                  aria-label="Actualizar datos"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '9px 10px',
                    background: '#f8fafc',
                    border: '1px solid #d1d5db',
                    borderRadius: '6px',
                    color: '#374151',
                    cursor: 'pointer'
                  }}
                >
                  <RefreshCw size={15} className={cargando ? 'oc-spin' : ''} />
                </button>

                {hayFiltrosOOrdenActivos && (
                  <button
                    type="button"
                    className="oc-btn"
                    onClick={limpiarFiltros}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '9px 12px',
                      background: '#fef2f2',
                      border: '1px solid #fecaca',
                      borderRadius: '6px',
                      fontSize: '12px',
                      fontWeight: '700',
                      color: '#b91c1c',
                      cursor: 'pointer'
                    }}
                  >
                    <RotateCcw size={14} />
                    <span>Limpiar</span>
                  </button>
                )}
              </div>

              {/* Accesos rápidos operativos */}
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', marginTop: '12px', paddingTop: '12px', borderTop: '1px solid #f3f4f6' }}>
                <span style={{ fontSize: '11px', fontWeight: '700', color: '#4b5563', marginRight: '4px' }}>
                  Vistas rápidas:
                </span>
                {chipsRapidos.map(chip => (
                  <button
                    key={chip.id}
                    type="button"
                    className="oc-chip oc-tabular"
                    onClick={chip.onClick}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '999px',
                      fontSize: '11px',
                      fontWeight: '700',
                      cursor: 'pointer',
                      border: chip.activo
                        ? '1px solid #1e3a8a'
                        : (chip.alerta ? '1px solid #fcd34d' : '1px solid #e2e8f0'),
                      background: chip.activo
                        ? '#1e3a8a'
                        : (chip.alerta ? '#fffbeb' : '#f8fafc'),
                      color: chip.activo
                        ? '#ffffff'
                        : (chip.alerta ? '#92400e' : '#374151'),
                      transition: 'all 0.12s ease'
                    }}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              {/* Panel desplegable de Filtros Avanzados */}
              {mostrarFiltrosAvanzados && (
                <div style={{ marginTop: '14px', paddingTop: '14px', borderTop: '1px solid #e5e7eb', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                      Tomo / Expediente
                    </label>
                    <select
                      className="oc-control"
                      value={filtros.tomoId}
                      onChange={(e) => actualizarFiltro('tomoId', e.target.value)}
                      style={{ width: '100%', padding: '7px 10px' }}
                    >
                      <option value="">Todos los tomos</option>
                      {opcionesFiltro.sinTomoCount > 0 && (
                        <option value="SIN_TOMO">Sin tomo asignado ({opcionesFiltro.sinTomoCount})</option>
                      )}
                      {opcionesFiltro.tomos.map(t => (
                        <option key={t.id} value={t.id}>
                          {t.titulo}{t.ano ? ` (${t.ano})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                      Tipo de Documento
                    </label>
                    <select
                      className="oc-control"
                      value={filtros.tipoDocumento}
                      onChange={(e) => actualizarFiltro('tipoDocumento', e.target.value)}
                      style={{ width: '100%', padding: '7px 10px' }}
                    >
                      <option value="">Todos los tipos</option>
                      <option value="ORDEN_COMPRA">Orden de Compra</option>
                      <option value="PEDIDO">Pedido</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                      Año de Emisión
                    </label>
                    <select
                      className="oc-control"
                      value={filtros.ano}
                      onChange={(e) => actualizarFiltro('ano', e.target.value)}
                      style={{ width: '100%', padding: '7px 10px' }}
                    >
                      <option value="">Todos los años</option>
                      {opcionesFiltro.anos.map(a => (
                        <option key={a} value={a}>{a}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                      Cliente
                    </label>
                    <select
                      className="oc-control"
                      value={filtros.cliente}
                      onChange={(e) => actualizarFiltro('cliente', e.target.value)}
                      style={{ width: '100%', padding: '7px 10px' }}
                    >
                      <option value="">Todos los clientes</option>
                      {opcionesFiltro.clientes.map(cli => (
                        <option key={cli} value={cli}>{cli}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                      Proveedor
                    </label>
                    <select
                      className="oc-control"
                      value={filtros.proveedor}
                      onChange={(e) => actualizarFiltro('proveedor', e.target.value)}
                      style={{ width: '100%', padding: '7px 10px' }}
                    >
                      <option value="">Todos los proveedores</option>
                      {opcionesFiltro.sinProveedorCount > 0 && (
                        <option value="SIN_PROVEEDOR">Sin proveedor ({opcionesFiltro.sinProveedorCount})</option>
                      )}
                      {opcionesFiltro.proveedores.map(prov => (
                        <option key={prov} value={prov}>{prov}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                      Comprador / Analista
                    </label>
                    <input
                      type="text"
                      list="lista-analistas-oc"
                      className="oc-control"
                      placeholder="Ej: Rosa, Said, Betty..."
                      value={filtros.analista}
                      onChange={(e) => actualizarFiltro('analista', e.target.value)}
                      style={{ width: '100%', padding: '7px 10px', boxSizing: 'border-box' }}
                    />
                    <datalist id="lista-analistas-oc">
                      {opcionesFiltro.analistas.map(an => (
                        <option key={an} value={an} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                      Fecha Emisión Desde
                    </label>
                    <input
                      type="date"
                      className="oc-control oc-tabular"
                      value={filtros.fechaDesde}
                      onChange={(e) => actualizarFiltro('fechaDesde', e.target.value)}
                      style={{ width: '100%', padding: '7px 10px', boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                      Fecha Emisión Hasta
                    </label>
                    <input
                      type="date"
                      className="oc-control oc-tabular"
                      value={filtros.fechaHasta}
                      onChange={(e) => actualizarFiltro('fechaHasta', e.target.value)}
                      style={{ width: '100%', padding: '7px 10px', boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                      Rango de Monto Total
                    </label>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        className="oc-control oc-tabular"
                        placeholder="Mín"
                        value={filtros.montoMin}
                        onChange={(e) => actualizarFiltro('montoMin', e.target.value)}
                        style={{ width: '50%', padding: '7px 8px', boxSizing: 'border-box' }}
                      />
                      <input
                        type="number"
                        min="0"
                        step="any"
                        className="oc-control oc-tabular"
                        placeholder="Máx"
                        value={filtros.montoMax}
                        onChange={(e) => actualizarFiltro('montoMax', e.target.value)}
                        style={{ width: '50%', padding: '7px 8px', boxSizing: 'border-box' }}
                      />
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                      Estado de Monto
                    </label>
                    <select
                      className="oc-control"
                      value={filtros.rangoMonto}
                      onChange={(e) => actualizarFiltro('rangoMonto', e.target.value)}
                      style={{ width: '100%', padding: '7px 10px' }}
                    >
                      <option value="">Todos los montos</option>
                      <option value="con_monto">Con monto (&gt; 0)</option>
                      <option value="monto_cero">Monto en 0 / Por cotizar</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                      Adjuntos y Páginas
                    </label>
                    <select
                      className="oc-control"
                      value={filtros.adjuntos}
                      onChange={(e) => actualizarFiltro('adjuntos', e.target.value)}
                      style={{ width: '100%', padding: '7px 10px' }}
                    >
                      <option value="">Todos</option>
                      <option value="con_foto">Con foto adjunta</option>
                      <option value="multi_pagina">Múltiples páginas (&gt; 1)</option>
                      <option value="una_pagina">Una sola página (1)</option>
                      <option value="sin_foto">Sin foto adjunta</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                      Fecha Límite de Entrega
                    </label>
                    <select
                      className="oc-control"
                      value={filtros.fechaEntrega}
                      onChange={(e) => actualizarFiltro('fechaEntrega', e.target.value)}
                      style={{ width: '100%', padding: '7px 10px' }}
                    >
                      <option value="">Todas</option>
                      <option value="con_fecha">Con fecha límite definida</option>
                      <option value="sin_fecha">Sin fecha límite</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                      Revisión de Datos
                    </label>
                    <select
                      className="oc-control"
                      value={filtros.calidad}
                      onChange={(e) => actualizarFiltro('calidad', e.target.value)}
                      style={{ width: '100%', padding: '7px 10px' }}
                    >
                      <option value="">Todas las órdenes</option>
                      <option value="por_verificar">Por verificar / Incompletas</option>
                      <option value="completas">Datos completos</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Etiquetas de filtros activos */}
              {etiquetasFiltrosActivos.length > 0 && (
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', marginTop: '12px', paddingTop: '10px', borderTop: '1px dashed #e5e7eb' }}>
                  <span style={{ fontSize: '11px', fontWeight: '700', color: '#4b5563' }}>Filtros activos:</span>
                  {etiquetasFiltrosActivos.map(tag => (
                    <button
                      key={tag.key}
                      type="button"
                      onClick={() => actualizarFiltro(tag.key, '')}
                      title="Quitar este filtro"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        background: '#eff6ff',
                        color: '#1e40af',
                        border: '1px solid #bfdbfe',
                        borderRadius: '6px',
                        padding: '3px 8px',
                        fontSize: '11px',
                        fontWeight: '700',
                        cursor: 'pointer'
                      }}
                    >
                      <span>{tag.label}</span>
                      <X size={12} />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Barra de Resumen Operativo + Paginación por tamaño */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px', padding: '0 2px' }}>
              <div className="oc-tabular" style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', fontSize: '12px', color: '#374151' }}>
                <span>
                  Mostrando <strong>{inicioMostrado}–{finMostrado}</strong> de <strong>{ordenesOrdenadas.length}</strong>
                  {ordenesOrdenadas.length !== ordenes.length ? ` (de ${ordenes.length} totales)` : ' órdenes'}
                </span>
                <span style={{ color: '#d1d5db' }}>|</span>
                <span>
                  <strong>{resumenListado.totalMateriales}</strong> material(es) • <strong>{resumenListado.totalUnidades.toLocaleString('es-VE')}</strong> und
                </span>
                {resumenListado.totalesPorMoneda.length > 0 && (
                  <>
                    <span style={{ color: '#d1d5db' }}>|</span>
                    <span style={{ display: 'inline-flex', gap: '8px', flexWrap: 'wrap' }}>
                      <span style={{ color: '#4b5563' }}>Suma filtrada:</span>
                      {resumenListado.totalesPorMoneda.map(tm => (
                        <strong key={tm.moneda} style={{ color: '#047857' }}>
                          {Number(tm.monto || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {tm.moneda}
                        </strong>
                      ))}
                    </span>
                  </>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '12px', color: '#374151' }}>
                {ordenesOrdenadas.length > ordenesPaginadas.length && seleccionadas.length > 0 && seleccionadas.length < ordenesOrdenadas.length && (
                  <button
                    type="button"
                    onClick={() => setSeleccionadas(ordenesOrdenadas.map(o => o.id))}
                    style={{ background: 'none', border: 'none', color: '#1d4ed8', fontWeight: '700', fontSize: '12px', cursor: 'pointer', textDecoration: 'underline' }}
                  >
                    Seleccionar todas las {ordenesOrdenadas.length} filtradas
                  </button>
                )}

                <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>Por página:</span>
                  <select
                    className="oc-control oc-tabular"
                    value={String(tamanoPagina)}
                    onChange={(e) => {
                      const val = e.target.value === 'todas' ? 'todas' : Number(e.target.value);
                      setTamanoPagina(val);
                      setPaginaActualLista(1);
                    }}
                    style={{ padding: '4px 8px', fontSize: '12px' }}
                  >
                    <option value="25">25</option>
                    <option value="50">50</option>
                    <option value="100">100</option>
                    <option value="todas">Todas</option>
                  </select>
                </label>
              </div>
            </div>

            {/* Tabla de Resultados */}
            <div style={{ background: '#ffffff', borderRadius: '8px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
              {/* Barra de Acciones en Lote */}
              {seleccionadas.length > 0 && (
                <div style={{ background: '#eff6ff', borderBottom: '1px solid #bfdbfe', padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <div className="oc-tabular" style={{ fontSize: '12px', fontWeight: '800', color: '#1e3a8a' }}>
                    {seleccionadas.length} orden(es) seleccionada(s)
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                    <button
                      type="button"
                      className="oc-btn"
                      disabled={actualizandoLote}
                      onClick={() => cambiarEstadoLote('DESPACHADO')}
                      style={{ padding: '5px 10px', fontSize: '11px', fontWeight: '700', background: '#15803d', color: '#ffffff', border: 'none', borderRadius: '5px', cursor: 'pointer' }}
                    >
                      Marcar Entregado
                    </button>
                    <button
                      type="button"
                      className="oc-btn"
                      disabled={actualizandoLote}
                      onClick={() => cambiarEstadoLote('PARCIAL')}
                      style={{ padding: '5px 10px', fontSize: '11px', fontWeight: '700', background: '#0369a1', color: '#ffffff', border: 'none', borderRadius: '5px', cursor: 'pointer' }}
                    >
                      Marcar Parcial
                    </button>
                    <button
                      type="button"
                      className="oc-btn"
                      disabled={actualizandoLote}
                      onClick={() => cambiarEstadoLote('PENDIENTE_DESPACHAR')}
                      style={{ padding: '5px 10px', fontSize: '11px', fontWeight: '700', background: '#b45309', color: '#ffffff', border: 'none', borderRadius: '5px', cursor: 'pointer' }}
                    >
                      Marcar Pendiente
                    </button>
                    <button
                      type="button"
                      className="oc-btn"
                      onClick={() => setSeleccionadas([])}
                      style={{ padding: '5px 10px', fontSize: '11px', fontWeight: '600', background: '#ffffff', color: '#374151', border: '1px solid #d1d5db', borderRadius: '5px', cursor: 'pointer' }}
                    >
                      Deseleccionar
                    </button>
                  </div>
                </div>
              )}

              {cargando ? (
                <div style={{ padding: '44px', textAlign: 'center', color: '#4b5563', fontSize: '13px' }}>
                  Cargando órdenes de compra...
                </div>
              ) : ordenesOrdenadas.length === 0 ? (
                <div style={{ padding: '44px 20px', textAlign: 'center', color: '#4b5563' }}>
                  <div style={{ fontWeight: '700', fontSize: '14px', color: '#111827', marginBottom: '6px' }}>
                    {ordenes.length === 0
                      ? 'Aún no hay órdenes de compra registradas'
                      : 'Ninguna orden coincide con la búsqueda y filtros activos'}
                  </div>
                  <p style={{ fontSize: '12px', color: '#4b5563', margin: '0 0 14px 0' }}>
                    {ordenes.length === 0
                      ? 'Crea una nueva orden manual o sube fotos en Tomos para poblar el sistema.'
                      : 'Prueba quitando algún filtro o limpiando la búsqueda para ver los registros disponibles.'}
                  </p>
                  {ordenes.length === 0 ? (
                    <button
                      type="button"
                      onClick={iniciarCreacion}
                      style={{ padding: '8px 16px', background: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
                    >
                      Crear Primera Orden
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={limpiarFiltros}
                      style={{ padding: '8px 16px', background: '#1e3a8a', color: '#ffffff', border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
                    >
                      Limpiar filtros y búsqueda
                    </button>
                  )}
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                    <thead>
                      <tr style={{ background: '#f9fafb', borderBottom: '2px solid #e5e7eb', color: '#374151', textAlign: 'left' }}>
                        <th style={{ padding: '12px 10px 12px 14px', width: '32px' }}>
                          <input
                            type="checkbox"
                            aria-label="Seleccionar todas las órdenes de esta página"
                            checked={todasEnPaginaSeleccionadas}
                            onChange={alternarSeleccionPagina}
                            style={{ cursor: 'pointer', width: '15px', height: '15px' }}
                          />
                        </th>
                        {columnasTabla.map(col => {
                          const activo = ordenamiento.campo === col.key;
                          return (
                            <th
                              key={col.key}
                              className="oc-th-sort"
                              tabIndex={0}
                              onClick={() => alternarOrdenColumna(col.key)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  alternarOrdenColumna(col.key);
                                }
                              }}
                              title={`Ordenar por ${col.label}`}
                              style={{ padding: '12px 14px', whiteSpace: 'nowrap', color: activo ? '#1e3a8a' : '#374151' }}
                            >
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                                <span>{col.label}</span>
                                {activo ? (
                                  ordenamiento.direccion === 'asc'
                                    ? <ArrowUp size={13} color="#1e40af" />
                                    : <ArrowDown size={13} color="#1e40af" />
                                ) : (
                                  <ArrowUpDown size={12} color="#6b7280" />
                                )}
                              </span>
                            </th>
                          );
                        })}
                        <th style={{ padding: '12px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ordenesPaginadas.map(oc => {
                        const isPend = oc.estado_despacho === 'PENDIENTE_DESPACHAR';
                        const isParc = oc.estado_despacho === 'PARCIAL';
                        const bg = isPend ? '#fef3c7' : (isParc ? '#e0f2fe' : '#dcfce7');
                        const textC = isPend ? '#92400e' : (isParc ? '#075985' : '#166534');
                        const estadoTexto = ETIQUETAS_ESTADO[oc.estado_despacho] || 'Entregado';
                        const verificacion = requiereVerificacion(oc);
                        const paginasAdjuntas = Number(oc.total_paginas_adjuntas || 0) || (oc.ruta_imagen_adjunta ? 1 : 0);
                        const esOC = (oc.tipo_documento || 'ORDEN_COMPRA') === 'ORDEN_COMPRA';
                        const seleccionada = seleccionSet.has(oc.id);

                        return (
                          <tr
                            key={oc.id}
                            className="oc-row"
                            style={{
                              borderBottom: '1px solid #f3f4f6',
                              backgroundColor: seleccionada ? '#f0f7ff' : undefined
                            }}
                          >
                            <td style={{ padding: '12px 10px 12px 14px', verticalAlign: 'top' }}>
                              <input
                                type="checkbox"
                                aria-label={`Seleccionar orden ${oc.numero_orden_compra}`}
                                checked={seleccionada}
                                onChange={() => alternarSeleccionOrden(oc.id)}
                                style={{ cursor: 'pointer', width: '15px', height: '15px', marginTop: '3px' }}
                              />
                            </td>

                            <td style={{ padding: '12px 14px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                <span className="oc-tabular" style={{ fontWeight: '800', color: '#1e40af', fontSize: '13px' }}>
                                  {oc.numero_orden_compra}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => copiarNumeroOrden(oc)}
                                  title="Copiar número de orden"
                                  aria-label={`Copiar número ${oc.numero_orden_compra}`}
                                  style={{ background: 'none', border: 'none', padding: '2px', cursor: 'pointer', color: copiadoId === oc.id ? '#059669' : '#6b7280', display: 'inline-flex', alignItems: 'center' }}
                                >
                                  {copiadoId === oc.id ? <Check size={12} /> : <Copy size={12} />}
                                </button>
                                <span style={{
                                  fontSize: '9px',
                                  fontWeight: '800',
                                  padding: '1px 5px',
                                  borderRadius: '4px',
                                  background: esOC ? '#eef2ff' : '#f1f5f9',
                                  color: esOC ? '#3730a3' : '#334155',
                                  border: esOC ? '1px solid #c7d2fe' : '1px solid #cbd5e1'
                                }}>
                                  {esOC ? 'OC' : 'PEDIDO'}
                                </span>
                              </div>
                              <div className="oc-tabular" style={{ fontSize: '10px', color: '#4b5563', marginTop: '2px' }}>
                                Ref: {oc.nuestra_referencia || oc.numero_pedido_interno || 'S/R'}
                              </div>
                              {(paginasAdjuntas > 0 || oc.tomo_titulo || verificacion.flag) && (
                                <div style={{ marginTop: '5px', display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                                  {paginasAdjuntas > 0 && (
                                    <span title="Foto original adjunta" style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', background: '#ecfdf5', color: '#047857', border: '1px solid #a7f3d0', padding: '1px 6px', borderRadius: '4px', fontSize: '9px', fontWeight: '700' }}>
                                      <Image size={10} /> {paginasAdjuntas > 1 ? `${paginasAdjuntas} Fotos` : 'Foto Adjunta'}
                                    </span>
                                  )}
                                  {oc.tomo_titulo && (
                                    <button
                                      type="button"
                                      onClick={() => actualizarFiltro('tomoId', String(oc.tomo_id) === String(filtros.tomoId) ? '' : String(oc.tomo_id))}
                                      title="Clic para filtrar por este tomo"
                                      style={{ display: 'inline-flex', alignItems: 'center', background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', padding: '1px 6px', borderRadius: '4px', fontSize: '9px', fontWeight: '700', cursor: 'pointer', textAlign: 'left' }}
                                    >
                                      {oc.tomo_titulo}
                                    </button>
                                  )}
                                  {verificacion.flag && (
                                    <span
                                      title={`Pendiente por verificar: ${verificacion.razones.join(', ')}`}
                                      style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', background: '#fffbeb', color: '#92400e', border: '1px solid #fcd34d', padding: '1px 6px', borderRadius: '4px', fontSize: '9px', fontWeight: '700' }}
                                    >
                                      <AlertTriangle size={10} /> Por verificar
                                    </span>
                                  )}
                                </div>
                              )}
                            </td>

                            <td style={{ padding: '12px 14px' }}>
                              <div style={{ fontWeight: '700', color: '#111827' }}>
                                {oc.cliente_nombre}
                              </div>
                              <div style={{ fontSize: '10px', color: '#4b5563', marginTop: '1px' }}>
                                RIF: {oc.cliente_rif || 'S/R'} • {oc.cliente_analista_compras || 'Procura'}
                              </div>
                            </td>

                            <td style={{ padding: '12px 14px' }}>
                              <div style={{ fontWeight: '600', color: '#1f2937' }}>
                                {oc.proveedor_nombre || 'Sin proveedor'}
                              </div>
                              <div style={{ fontSize: '10px', color: '#4b5563' }}>
                                Resp: {oc.proveedor_responsable || 'Ventas'}
                              </div>
                            </td>

                            <td className="oc-tabular" style={{ padding: '12px 14px', color: '#374151', whiteSpace: 'nowrap' }}>
                              <div>{oc.fecha_emision}</div>
                              {oc.fecha_entrega_limite && (
                                <div style={{ fontSize: '10px', color: '#4b5563' }}>Entrega: {oc.fecha_entrega_limite}</div>
                              )}
                            </td>

                            <td style={{ padding: '12px 14px', maxWidth: '240px' }}>
                              <div className="oc-tabular" style={{ fontWeight: '700', color: '#111827' }}>
                                {oc.total_items} material(es) ({oc.total_unidades_ordenadas} und)
                              </div>
                              <div style={{ fontSize: '11px', color: '#4b5563', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={oc.materiales_nombres || oc.primer_item || ''}>
                                {oc.primer_item || 'Sin descripción del material'}
                              </div>
                            </td>

                            <td className="oc-tabular" style={{ padding: '12px 14px', fontWeight: '800', color: '#047857', whiteSpace: 'nowrap' }}>
                              {Number(oc.monto_total || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })} {oc.moneda}
                            </td>

                            <td style={{ padding: '12px 14px' }}>
                              <span style={{ background: bg, color: textC, padding: '4px 8px', borderRadius: '12px', fontSize: '10px', fontWeight: '800', display: 'inline-block' }}>
                                {estadoTexto}
                              </span>
                              {oc.total_unidades_entregadas > 0 && (
                                <div className="oc-tabular" style={{ fontSize: '10px', color: '#4b5563', marginTop: '3px' }}>
                                  Entregado: {oc.total_unidades_entregadas} / Pend: {oc.saldo_pendiente_unidades}
                                </div>
                              )}
                            </td>

                            <td style={{ padding: '12px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                              <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                                <button
                                  type="button"
                                  onClick={() => verDetalle(oc.id)}
                                  title="Ver Ficha / Documento Oficial"
                                  style={{ background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', borderRadius: '4px', padding: '6px 8px', cursor: 'pointer' }}
                                >
                                  <Eye size={14} />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setModalEntrega(oc.id);
                                    setDatosEntrega({
                                      cantidad_entregada: '',
                                      numero_factura: '',
                                      fecha_entrega: new Date().toISOString().split('T')[0],
                                      observaciones: ''
                                    });
                                  }}
                                  title="Registrar Entrega Parcial"
                                  style={{ background: '#ecfdf5', color: '#047857', border: '1px solid #a7f3d0', borderRadius: '4px', padding: '6px 8px', cursor: 'pointer' }}
                                >
                                  <PackageCheck size={14} />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => iniciarEdicion(oc.id)}
                                  title="Editar Orden"
                                  style={{ background: '#fef3c7', color: '#92400e', border: '1px solid #fde68a', borderRadius: '4px', padding: '6px 8px', cursor: 'pointer' }}
                                >
                                  <Edit2 size={14} />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => eliminarOrden(oc.id, oc.numero_orden_compra)}
                                  title="Eliminar Orden"
                                  style={{ background: '#fee2e2', color: '#dc2626', border: '1px solid #fecaca', borderRadius: '4px', padding: '6px 8px', cursor: 'pointer' }}
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Paginación */}
              {totalPaginasLista > 1 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', padding: '12px 16px', background: '#f9fafb', borderTop: '1px solid #e5e7eb' }}>
                  <div className="oc-tabular" style={{ fontSize: '12px', color: '#4b5563' }}>
                    Página <strong>{paginaSeguraLista}</strong> de <strong>{totalPaginasLista}</strong>
                  </div>

                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                    <button
                      type="button"
                      className="oc-btn"
                      disabled={paginaSeguraLista <= 1}
                      onClick={() => setPaginaActualLista(p => Math.max(1, p - 1))}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '5px 10px', background: '#ffffff', border: '1px solid #d1d5db', borderRadius: '5px', fontSize: '12px', fontWeight: '600', color: '#374151', cursor: paginaSeguraLista <= 1 ? 'not-allowed' : 'pointer' }}
                    >
                      <ChevronLeft size={14} />
                      <span>Anterior</span>
                    </button>

                    {paginasVisibles.map(numPag => {
                      const activa = numPag === paginaSeguraLista;
                      return (
                        <button
                          key={numPag}
                          type="button"
                          className="oc-btn oc-tabular"
                          onClick={() => setPaginaActualLista(numPag)}
                          style={{
                            minWidth: '30px',
                            padding: '5px 8px',
                            borderRadius: '5px',
                            fontSize: '12px',
                            fontWeight: '700',
                            cursor: 'pointer',
                            border: activa ? '1px solid #1e3a8a' : '1px solid #d1d5db',
                            background: activa ? '#1e3a8a' : '#ffffff',
                            color: activa ? '#ffffff' : '#374151'
                          }}
                        >
                          {numPag}
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      className="oc-btn"
                      disabled={paginaSeguraLista >= totalPaginasLista}
                      onClick={() => setPaginaActualLista(p => Math.min(totalPaginasLista, p + 1))}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '5px 10px', background: '#ffffff', border: '1px solid #d1d5db', borderRadius: '5px', fontSize: '12px', fontWeight: '600', color: '#374151', cursor: paginaSeguraLista >= totalPaginasLista ? 'not-allowed' : 'pointer' }}
                    >
                      <span>Siguiente</span>
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* ============================================================== */}
      {/* MODAL: DETALLE FORMATO OFICIAL COMPARTIDO                      */}
      {/* ============================================================== */}
      {ordenSeleccionada && vistaModo === 'lista' && (
        <OrdenDetalleView
          orden={ordenSeleccionada}
          esModal={true}
          onClose={() => setOrdenSeleccionada(null)}
          onEditar={(id) => {
            setOrdenSeleccionada(null);
            iniciarEdicion(id);
          }}
        />
      )}

      {/* ============================================================== */}
      {/* VISTA 3: FORMULARIO DE CREACIÓN / EDICIÓN COMPLETO           */}
      {/* ============================================================== */}
      {vistaModo === 'formulario' && (
        <div style={{ background: '#ffffff', borderRadius: '8px', border: '1px solid #e5e7eb', boxShadow: '0 2px 8px rgba(0,0,0,0.06)', padding: '24px' }}>
          
          {/* Header Form */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e5e7eb', paddingBottom: '16px', marginBottom: '20px' }}>
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: '800', color: '#111827', margin: 0 }}>
                {esEdicion ? `Editar Orden de Compra Nº ${formData.numero_orden_compra}` : 'Nueva Orden de Compra'}
              </h2>
              <p style={{ fontSize: '12px', color: '#6b7280', margin: '4px 0 0 0' }}>
                Sube las fotos de la orden para llenar los datos automáticamente o complétalos paso a paso.
              </p>
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setVistaModo('lista')}
                style={{ padding: '8px 14px', background: '#f3f4f6', border: '1px solid #d1d5db', borderRadius: '6px', fontSize: '12px', fontWeight: '600', cursor: 'pointer' }}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={guardarOrden}
                style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 18px', background: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
              >
                <Save size={15} />
                <span>Guardar Orden de Compra</span>
              </button>
            </div>
          </div>

          {/* DIGITALIZACIÓN OCR OFFLINE MULTI-PÁGINA CON DRAG & DROP */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setArrastrandoArchivos(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              setArrastrandoArchivos(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setArrastrandoArchivos(false);
              if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                procesarImagenesConOCR(e.dataTransfer.files);
              }
            }}
            style={{
              background: arrastrandoArchivos ? '#fee2e2' : '#f8fafc',
              border: arrastrandoArchivos ? '2px dashed #dc2626' : '2px dashed #94a3b8',
              borderRadius: '8px',
              padding: '18px',
              marginBottom: '20px',
              transition: 'all 0.2s ease'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Sparkles size={18} color="#dc2626" />
                  <strong style={{ fontSize: '14px', color: '#0f172a' }}>
                    Cargar Fotos de la Orden (Lectura Automática)
                  </strong>
                  <span style={{ background: '#dcfce7', color: '#166534', padding: '2px 8px', borderRadius: '12px', fontSize: '10px', fontWeight: '800' }}>
                    VARIAS FOTOS
                  </span>
                </div>
                <p style={{ fontSize: '12px', color: '#64748b', margin: '4px 0 0 0' }}>
                  Arrastra aquí todas las fotos o páginas de la orden (página 1, 2, 3...) o selecciónalas para llenar el formulario automáticamente.
                </p>
              </div>

              <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#dc2626', color: '#fff', padding: '9px 18px', borderRadius: '6px', fontSize: '12px', fontWeight: '700', cursor: ocrCargando ? 'not-allowed' : 'pointer', boxShadow: '0 2px 4px rgba(220,38,38,0.2)' }}>
                  {ocrCargando ? <RefreshCw size={15} className="animate-spin" /> : <UploadCloud size={15} />}
                  <span>
                    {ocrCargando
                      ? 'Leyendo fotos...'
                      : (formData.imagenes && formData.imagenes.length > 0 ? '+ Agregar Otra Página' : 'Seleccionar o Arrastrar Fotos')}
                  </span>
                  <input
                    type="file"
                    multiple
                    accept="image/*,.pdf"
                    disabled={ocrCargando}
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        procesarImagenesConOCR(e.target.files);
                      }
                      e.target.value = '';
                    }}
                    style={{ display: 'none' }}
                  />
                </label>

                {((formData.imagenes && formData.imagenes.length > 0) || vistaPreviaImagen || formData.ruta_imagen_adjunta) && (
                  <>
                    <button
                      type="button"
                      onClick={() => setMostrarImagenForm(!mostrarImagenForm)}
                      style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#e2e8f0', color: '#334155', border: '1px solid #cbd5e1', padding: '8px 12px', borderRadius: '6px', fontSize: '12px', fontWeight: '600', cursor: 'pointer' }}
                    >
                      <Image size={15} />
                      <span>{mostrarImagenForm ? 'Ocultar Visor' : `Ver Páginas (${formData.imagenes?.length || 1})`}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFormData(prev => ({
                          ...prev,
                          imagenes: [],
                          ruta_imagen_adjunta: '',
                          nombre_archivo_adjunto: ''
                        }));
                        setVistaPreviaImagen(null);
                        setPaginaActivaForm(0);
                        setOcrExito('');
                        setOcrError('');
                      }}
                      title="Quitar fotos actuales para cargar otra orden"
                      style={{ display: 'flex', alignItems: 'center', gap: '4px', background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca', padding: '8px 10px', borderRadius: '6px', fontSize: '12px', fontWeight: '600', cursor: 'pointer' }}
                    >
                      <X size={14} />
                      <span>Quitar fotos</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Mensaje de arrastre activo */}
            {arrastrandoArchivos && (
              <div style={{ marginTop: '12px', textAlign: 'center', padding: '12px', background: '#ffffff', border: '1px solid #f87171', borderRadius: '6px', color: '#dc2626', fontWeight: '800', fontSize: '13px' }}>
                📂 ¡Suelta las fotos aquí para leer todas las páginas de la orden!
              </div>
            )}

            {/* Mensajes de Estado */}
            {ocrCargando && (
              <div style={{ marginTop: '12px', display: 'flex', alignItems: 'center', gap: '8px', color: '#2563eb', fontSize: '12px', fontWeight: '600' }}>
                <Clock size={16} />
                <span>Leyendo datos, materiales y precios de todas las fotos cargadas...</span>
              </div>
            )}

            {ocrExito && (
              <div style={{ marginTop: '12px', background: '#dcfce7', border: '1px solid #bbf7d0', borderRadius: '6px', padding: '8px 12px', color: '#15803d', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <CheckCircle2 size={16} />
                <span>{ocrExito}</span>
              </div>
            )}

            {ocrError && (
              <div style={{ marginTop: '12px', background: '#fee2e2', border: '1px solid #fecaca', borderRadius: '6px', padding: '8px 12px', color: '#b91c1c', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertCircle size={16} />
                <span>{ocrError}</span>
              </div>
            )}

            {/* Visualizador Multi-Página de las imágenes escaneadas */}
            {((formData.imagenes && formData.imagenes.length > 0) || vistaPreviaImagen || formData.ruta_imagen_adjunta) && mostrarImagenForm && (
              <div style={{ marginTop: '14px', background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '12px' }}>
                
                {/* Barra de pestañas por cada página escaneada */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0', paddingBottom: '8px', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflowX: 'auto', maxWidth: '80%' }}>
                    <span style={{ fontSize: '11px', fontWeight: '800', color: '#475569', marginRight: '4px' }}>
                      Páginas ({formData.imagenes?.length || 1}):
                    </span>
                    {(formData.imagenes && formData.imagenes.length > 0 ? formData.imagenes : [{ ruta_imagen: vistaPreviaImagen || formData.ruta_imagen_adjunta, nombre_archivo: 'pagina_1.jpg' }]).map((img, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setPaginaActivaForm(idx)}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '16px',
                          fontSize: '11px',
                          fontWeight: '700',
                          border: paginaActivaForm === idx ? '2px solid #dc2626' : '1px solid #cbd5e1',
                          background: paginaActivaForm === idx ? '#fee2e2' : '#f8fafc',
                          color: paginaActivaForm === idx ? '#dc2626' : '#64748b',
                          cursor: 'pointer'
                        }}
                      >
                        Pág. {idx + 1}
                      </button>
                    ))}
                  </div>

                  {(() => {
                    const lista = (formData.imagenes && formData.imagenes.length > 0) ? formData.imagenes : [{ ruta_imagen: vistaPreviaImagen || formData.ruta_imagen_adjunta }];
                    const activa = lista[paginaActivaForm] || lista[0];
                    return activa?.ruta_imagen ? (
                      <a
                        href={activa.ruta_imagen}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: '#2563eb', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px', fontWeight: '600' }}
                      >
                        <ZoomIn size={13} />
                        <span>Abrir en tamaño completo</span>
                      </a>
                    ) : null;
                  })()}
                </div>

                {/* Imagen de la página activa */}
                {(() => {
                  const lista = (formData.imagenes && formData.imagenes.length > 0) ? formData.imagenes : [{ ruta_imagen: vistaPreviaImagen || formData.ruta_imagen_adjunta }];
                  const activa = lista[paginaActivaForm] || lista[0];
                  return (
                    <div style={{ maxHeight: '420px', overflowY: 'auto', textAlign: 'center', background: '#f1f5f9', borderRadius: '4px', padding: '8px' }}>
                      {activa?.ruta_imagen ? (
                        <img
                          src={activa.ruta_imagen}
                          alt={`Página ${paginaActivaForm + 1}`}
                          style={{ maxWidth: '100%', maxHeight: '400px', objectFit: 'contain', borderRadius: '4px', boxShadow: '0 2px 6px rgba(0,0,0,0.1)' }}
                        />
                      ) : (
                        <div style={{ padding: '20px', color: '#94a3b8', fontSize: '12px' }}>Sin previsualización disponible</div>
                      )}
                    </div>
                  );
                })()}

              </div>
            )}
          </div>

          {/* Form Tabs */}
          <div style={{ display: 'flex', gap: '4px', borderBottom: '2px solid #f3f4f6', marginBottom: '20px' }}>
            {[
              { id: 'doc', label: '1. Datos de la Orden' },
              { id: 'partes', label: '2. Cliente y Proveedor' },
              { id: 'cond', label: '3. Entrega y Pago' },
              { id: 'items', label: `4. Materiales (${formData.items.length})` },
              { id: 'firmas', label: '5. Firmas y Notas' }
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTabFormulario(tab.id)}
                style={{
                  padding: '10px 16px',
                  fontSize: '12px',
                  fontWeight: '700',
                  border: 'none',
                  borderBottom: tabFormulario === tab.id ? '2px solid #dc2626' : '2px solid transparent',
                  background: tabFormulario === tab.id ? '#fef2f2' : 'transparent',
                  color: tabFormulario === tab.id ? '#dc2626' : '#6b7280',
                  cursor: 'pointer',
                  borderRadius: '4px 4px 0 0'
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <form onSubmit={guardarOrden}>
            
            {/* TAB 1: CONTROL DEL DOCUMENTO */}
            {tabFormulario === 'doc' && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                    Tipo de Documento *
                  </label>
                  <select
                    value={formData.tipo_documento}
                    onChange={(e) => setFormData({ ...formData, tipo_documento: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '6px' }}
                  >
                    <option value="ORDEN_COMPRA">ORDEN DE COMPRA</option>
                    <option value="PEDIDO">PEDIDO</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                    Número de Orden de Compra *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ej: 4500169891"
                    value={formData.numero_orden_compra}
                    onChange={(e) => setFormData({ ...formData, numero_orden_compra: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '6px', boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                    Número de Pedido Interno (MAMUSA)
                  </label>
                  <input
                    type="text"
                    placeholder="Ej: PED-2010-8693"
                    value={formData.numero_pedido_interno}
                    onChange={(e) => setFormData({ ...formData, numero_pedido_interno: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '6px', boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                    Fecha de la Orden *
                  </label>
                  <input
                    type="date"
                    required
                    value={formData.fecha_emision}
                    onChange={(e) => setFormData({ ...formData, fecha_emision: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '6px', boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                    Número de Referencia
                  </label>
                  <input
                    type="text"
                    placeholder="Ej: 3000219499"
                    value={formData.nuestra_referencia}
                    onChange={(e) => setFormData({ ...formData, nuestra_referencia: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '6px', boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                    Código del Formato
                  </label>
                  <input
                    type="text"
                    value={formData.codigo_formulario}
                    onChange={(e) => setFormData({ ...formData, codigo_formulario: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '6px', boxSizing: 'border-box' }}
                  />
                </div>

                <div style={{ display: 'flex', gap: '10px' }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                      Página Actual
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={formData.pagina_actual}
                      onChange={(e) => setFormData({ ...formData, pagina_actual: e.target.value })}
                      style={{ width: '100%', padding: '8px 12px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '6px', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                      Páginas Totales
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={formData.paginas_totales}
                      onChange={(e) => setFormData({ ...formData, paginas_totales: e.target.value })}
                      style={{ width: '100%', padding: '8px 12px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '6px', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: CLIENTE Y PROVEEDOR */}
            {tabFormulario === 'partes' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px' }}>
                
                {/* Cliente Comprador */}
                <div style={{ background: '#f9fafb', padding: '16px', borderRadius: '6px', border: '1px solid #e5e7eb' }}>
                  <h3 style={{ fontSize: '13px', fontWeight: '800', color: '#1e40af', marginBottom: '12px' }}>
                    Datos del Cliente / Comprador
                  </h3>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151' }}>Nombre de la Empresa Cliente *</label>
                      <input
                        type="text"
                        required
                        placeholder="Ej: C.V.G. BAUXILUM C.A."
                        value={formData.cliente_nombre}
                        onChange={(e) => setFormData({ ...formData, cliente_nombre: e.target.value })}
                        style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '4px', boxSizing: 'border-box' }}
                      />
                    </div>

                    <div style={{ display: 'flex', gap: '10px' }}>
                      <div style={{ flex: 1 }}>
                        <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151' }}>RIF</label>
                        <input
                          type="text"
                          placeholder="J-00111491-2"
                          value={formData.cliente_rif}
                          onChange={(e) => setFormData({ ...formData, cliente_rif: e.target.value })}
                          style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '4px', boxSizing: 'border-box' }}
                        />
                      </div>
                      <div style={{ flex: 1 }}>
                        <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151' }}>NIT</label>
                        <input
                          type="text"
                          value={formData.cliente_nit}
                          onChange={(e) => setFormData({ ...formData, cliente_nit: e.target.value })}
                          style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '4px', boxSizing: 'border-box' }}
                        />
                      </div>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151' }}>Dirección de la Empresa</label>
                      <textarea
                        rows="2"
                        value={formData.cliente_direccion_fiscal}
                        onChange={(e) => setFormData({ ...formData, cliente_direccion_fiscal: e.target.value })}
                        style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '4px', boxSizing: 'border-box' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151' }}>Lugar de Entrega</label>
                      <input
                        type="text"
                        placeholder="Planta Alúmina Bauxilum, Z.I. Matanzas"
                        value={formData.cliente_direccion_entrega}
                        onChange={(e) => setFormData({ ...formData, cliente_direccion_entrega: e.target.value })}
                        style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '4px', boxSizing: 'border-box' }}
                      />
                    </div>

                    <div style={{ display: 'flex', gap: '10px' }}>
                      <div style={{ flex: 1 }}>
                        <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151' }}>Persona de Contacto</label>
                        <input
                          type="text"
                          value={formData.cliente_analista_compras}
                          onChange={(e) => setFormData({ ...formData, cliente_analista_compras: e.target.value })}
                          style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '4px', boxSizing: 'border-box' }}
                        />
                      </div>
                      <div style={{ flex: 1 }}>
                        <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151' }}>Correo Electrónico</label>
                        <input
                          type="email"
                          value={formData.cliente_email}
                          onChange={(e) => setFormData({ ...formData, cliente_email: e.target.value })}
                          style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '4px', boxSizing: 'border-box' }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Proveedor MAMUSA / Confluvensa */}
                <div style={{ background: '#f9fafb', padding: '16px', borderRadius: '6px', border: '1px solid #e5e7eb' }}>
                  <h3 style={{ fontSize: '13px', fontWeight: '800', color: '#dc2626', marginBottom: '12px' }}>
                    Datos del Proveedor (MAMUSA / Confluvensa)
                  </h3>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151' }}>Nombre del Proveedor</label>
                      <input
                        type="text"
                        value={formData.proveedor_nombre}
                        onChange={(e) => setFormData({ ...formData, proveedor_nombre: e.target.value })}
                        style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '4px', boxSizing: 'border-box' }}
                      />
                    </div>

                    <div style={{ display: 'flex', gap: '10px' }}>
                      <div style={{ flex: 1 }}>
                        <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151' }}>RIF del Proveedor</label>
                        <input
                          type="text"
                          value={formData.proveedor_rif}
                          onChange={(e) => setFormData({ ...formData, proveedor_rif: e.target.value })}
                          style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '4px', boxSizing: 'border-box' }}
                        />
                      </div>
                      <div style={{ flex: 1 }}>
                        <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151' }}>Código de Proveedor</label>
                        <input
                          type="text"
                          value={formData.proveedor_codigo_sector}
                          onChange={(e) => setFormData({ ...formData, proveedor_codigo_sector: e.target.value })}
                          style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '4px', boxSizing: 'border-box' }}
                        />
                      </div>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151' }}>Dirección del Proveedor</label>
                      <textarea
                        rows="2"
                        value={formData.proveedor_direccion}
                        onChange={(e) => setFormData({ ...formData, proveedor_direccion: e.target.value })}
                        style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '4px', boxSizing: 'border-box' }}
                      />
                    </div>

                    <div style={{ display: 'flex', gap: '10px' }}>
                      <div style={{ flex: 1 }}>
                        <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151' }}>Persona Responsable</label>
                        <input
                          type="text"
                          value={formData.proveedor_responsable}
                          onChange={(e) => setFormData({ ...formData, proveedor_responsable: e.target.value })}
                          style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '4px', boxSizing: 'border-box' }}
                        />
                      </div>
                      <div style={{ flex: 1 }}>
                        <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151' }}>Teléfono / Fax</label>
                        <input
                          type="text"
                          value={formData.proveedor_telefono}
                          onChange={(e) => setFormData({ ...formData, proveedor_telefono: e.target.value })}
                          style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '4px', boxSizing: 'border-box' }}
                        />
                      </div>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151' }}>Correo del Proveedor</label>
                      <input
                        type="email"
                        value={formData.proveedor_email}
                        onChange={(e) => setFormData({ ...formData, proveedor_email: e.target.value })}
                        style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '4px', boxSizing: 'border-box' }}
                      />
                    </div>
                  </div>
                </div>

              </div>
            )}

            {/* TAB 3: ENTREGA Y PAGO */}
            {tabFormulario === 'cond' && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                    Condiciones de Pago
                  </label>
                  <input
                    type="text"
                    value={formData.condiciones_pago}
                    onChange={(e) => setFormData({ ...formData, condiciones_pago: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '6px', boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                    Fecha de Entrega
                  </label>
                  <input
                    type="date"
                    value={formData.fecha_entrega_limite}
                    onChange={(e) => setFormData({ ...formData, fecha_entrega_limite: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '6px', boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                    Moneda
                  </label>
                  <select
                    value={formData.moneda}
                    onChange={(e) => setFormData({ ...formData, moneda: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '6px' }}
                  >
                    <option value="Bs.">Bolívares (Bs.)</option>
                    <option value="Bs">Bs</option>
                    <option value="Bs.F">Bs.F</option>
                    <option value="USD">Dólares (USD)</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                    Transporte / Envío
                  </label>
                  <input
                    type="text"
                    value={formData.transporte_flete}
                    onChange={(e) => setFormData({ ...formData, transporte_flete: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '6px', boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                    Estado de la Entrega
                  </label>
                  <select
                    value={formData.estado_despacho}
                    onChange={(e) => setFormData({ ...formData, estado_despacho: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '6px' }}
                  >
                    <option value="PENDIENTE_DESPACHAR">Pendiente por entregar</option>
                    <option value="PARCIAL">Entrega parcial</option>
                    <option value="DESPACHADO">Entregado</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                    Uso o Finalidad del Material
                  </label>
                  <input
                    type="text"
                    placeholder="Mantenimiento de reactores, Hornos..."
                    value={formData.finalidad}
                    onChange={(e) => setFormData({ ...formData, finalidad: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '6px', boxSizing: 'border-box' }}
                  />
                </div>
              </div>
            )}

            {/* TAB 4: MATERIALES DE LA COMPRA */}
            {tabFormulario === 'items' && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                  <div style={{ fontSize: '13px', fontWeight: '800', color: '#111827' }}>
                    Materiales de la Compra ({formData.items.length})
                  </div>
                  <button
                    type="button"
                    onClick={agregarItem}
                    style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#059669', color: '#ffffff', border: 'none', padding: '7px 12px', borderRadius: '4px', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
                  >
                    <Plus size={14} />
                    <span>Agregar Material</span>
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  {formData.items.map((it, idx) => (
                    <div key={idx} style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '14px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', borderBottom: '1px solid #e2e8f0', paddingBottom: '6px' }}>
                        <span style={{ fontWeight: '800', fontSize: '12px', color: '#1e40af' }}>
                          Material #{idx + 1} — Línea {it.posicion}
                        </span>
                        <button
                          type="button"
                          onClick={() => eliminarItem(idx)}
                          style={{ background: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: '4px', padding: '4px 8px', fontSize: '11px', cursor: 'pointer', fontWeight: '700' }}
                        >
                          Eliminar
                        </button>
                      </div>

                      {/* Fila 1: Número de línea, Códigos y Descripción del Material */}
                      <div style={{ display: 'grid', gridTemplateColumns: '95px 145px 145px 1fr', gap: '10px', marginBottom: '10px' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '10px', fontWeight: '700', color: '#64748b' }}>Núm. de Línea</label>
                          <input
                            type="text"
                            value={it.posicion}
                            onChange={(e) => handleItemChange(idx, 'posicion', e.target.value)}
                            style={{ width: '100%', padding: '6px', fontSize: '11px', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box' }}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '10px', fontWeight: '700', color: '#64748b' }}>Código Cliente</label>
                          <input
                            type="text"
                            placeholder="4000025336"
                            value={it.codigo_material_cliente}
                            onChange={(e) => handleItemChange(idx, 'codigo_material_cliente', e.target.value)}
                            style={{ width: '100%', padding: '6px', fontSize: '11px', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box' }}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '10px', fontWeight: '700', color: '#64748b' }}>Código MAMUSA</label>
                          <input
                            type="text"
                            placeholder="MM-3078"
                            value={it.codigo_mamusa}
                            onChange={(e) => handleItemChange(idx, 'codigo_mamusa', e.target.value)}
                            style={{ width: '100%', padding: '6px', fontSize: '11px', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box' }}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '10px', fontWeight: '700', color: '#64748b' }}>Descripción del Material *</label>
                          <input
                            type="text"
                            required
                            placeholder="Empacadura Lámina: 1/16x50x50, MM-3078"
                            value={it.denominacion}
                            onChange={(e) => handleItemChange(idx, 'denominacion', e.target.value)}
                            style={{ width: '100%', padding: '6px', fontSize: '11px', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box' }}
                          />
                        </div>
                      </div>

                      {/* Fila 2: Medidas y Características */}
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(115px, 1fr))', gap: '8px', marginBottom: '10px' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '10px', fontWeight: '700', color: '#64748b' }}>Tipo de Material</label>
                          <input
                            type="text"
                            placeholder="Anillo, Trenzado..."
                            value={it.tipo_empacadura || ''}
                            onChange={(e) => handleItemChange(idx, 'tipo_empacadura', e.target.value)}
                            style={{ width: '100%', padding: '6px', fontSize: '11px', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box' }}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '10px', fontWeight: '700', color: '#64748b' }}>Diámetro</label>
                          <input
                            type="text"
                            placeholder='3", 4", 1/2"'
                            value={it.diametro || ''}
                            onChange={(e) => handleItemChange(idx, 'diametro', e.target.value)}
                            style={{ width: '100%', padding: '6px', fontSize: '11px', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box' }}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '10px', fontWeight: '700', color: '#64748b' }}>Espesor</label>
                          <input
                            type="text"
                            placeholder='1/16"'
                            value={it.espesor}
                            onChange={(e) => handleItemChange(idx, 'espesor', e.target.value)}
                            style={{ width: '100%', padding: '6px', fontSize: '11px', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box' }}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '10px', fontWeight: '700', color: '#64748b' }}>Ancho</label>
                          <input
                            type="text"
                            placeholder='50"'
                            value={it.ancho}
                            onChange={(e) => handleItemChange(idx, 'ancho', e.target.value)}
                            style={{ width: '100%', padding: '6px', fontSize: '11px', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box' }}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '10px', fontWeight: '700', color: '#64748b' }}>Largo</label>
                          <input
                            type="text"
                            placeholder='50"'
                            value={it.largo}
                            onChange={(e) => handleItemChange(idx, 'largo', e.target.value)}
                            style={{ width: '100%', padding: '6px', fontSize: '11px', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box' }}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '10px', fontWeight: '700', color: '#64748b' }}>Temperatura</label>
                          <input
                            type="text"
                            placeholder="370°C"
                            value={it.temperatura}
                            onChange={(e) => handleItemChange(idx, 'temperatura', e.target.value)}
                            style={{ width: '100%', padding: '6px', fontSize: '11px', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box' }}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '10px', fontWeight: '700', color: '#64748b' }}>Presión</label>
                          <input
                            type="text"
                            placeholder="1200 psi"
                            value={it.presion}
                            onChange={(e) => handleItemChange(idx, 'presion', e.target.value)}
                            style={{ width: '100%', padding: '6px', fontSize: '11px', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box' }}
                          />
                        </div>
                      </div>

                      {/* Lista de Fabricantes y Modelos Compatibles */}
                      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '6px', padding: '10px', marginBottom: '10px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                          <span style={{ fontSize: '11px', fontWeight: '800', color: '#334155' }}>
                            Fabricantes y Modelos Compatibles ({(it.equivalencias || []).length})
                          </span>
                          <button
                            type="button"
                            onClick={() => agregarEquivalencia(idx)}
                            style={{ display: 'flex', alignItems: 'center', gap: '4px', background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', padding: '3px 8px', borderRadius: '4px', fontSize: '10px', fontWeight: '700', cursor: 'pointer' }}
                          >
                            <Plus size={12} />
                            <span>Agregar Fabricante</span>
                          </button>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '64px 1fr 1.2fr 1fr 110px 30px', gap: '6px', marginBottom: '4px', padding: '0 2px', fontSize: '10px', fontWeight: '700', color: '#64748b' }}>
                          <span>Opción</span>
                          <span>Fabricante / Marca</span>
                          <span>Nombre del Producto</span>
                          <span>Código / Núm. de Parte</span>
                          <span>Espesor</span>
                          <span></span>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          {(it.equivalencias && it.equivalencias.length > 0 ? it.equivalencias : [{ fabricante: it.fabricante1 || '', nombre_eq_fab: it.nombre_eq_fab1 || '', num_parte: it.num_parte1 || '', espesor: '' }]).map((eq, eqIdx) => (
                            <div key={eqIdx} style={{ display: 'grid', gridTemplateColumns: '64px 1fr 1.2fr 1fr 110px 30px', gap: '6px', alignItems: 'center' }}>
                              <span style={{ fontSize: '10px', fontWeight: '800', color: '#64748b', textAlign: 'center', background: '#f1f5f9', padding: '5px 4px', borderRadius: '4px' }}>
                                Marca {eqIdx + 1}
                              </span>
                              <input
                                type="text"
                                placeholder="Ej: Mamusa, Garlock..."
                                value={eq.fabricante || ''}
                                onChange={(e) => handleEquivalenciaChange(idx, eqIdx, 'fabricante', e.target.value)}
                                style={{ width: '100%', padding: '5px 6px', fontSize: '11px', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box' }}
                              />
                              <input
                                type="text"
                                placeholder="Nombre del producto"
                                value={eq.nombre_eq_fab || ''}
                                onChange={(e) => handleEquivalenciaChange(idx, eqIdx, 'nombre_eq_fab', e.target.value)}
                                style={{ width: '100%', padding: '5px 6px', fontSize: '11px', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box' }}
                              />
                              <input
                                type="text"
                                placeholder="Código o núm. de parte"
                                value={eq.num_parte || ''}
                                onChange={(e) => handleEquivalenciaChange(idx, eqIdx, 'num_parte', e.target.value)}
                                style={{ width: '100%', padding: '5px 6px', fontSize: '11px', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box' }}
                              />
                              <input
                                type="text"
                                placeholder="Espesor"
                                value={eq.espesor || ''}
                                onChange={(e) => handleEquivalenciaChange(idx, eqIdx, 'espesor', e.target.value)}
                                style={{ width: '100%', padding: '5px 6px', fontSize: '11px', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box' }}
                              />
                              <button
                                type="button"
                                onClick={() => eliminarEquivalencia(idx, eqIdx)}
                                title="Quitar fabricante"
                                style={{ background: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: '4px', padding: '5px', cursor: 'pointer', display: 'flex', justifyContent: 'center' }}
                              >
                                <X size={12} />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Fila 3: Material de fabricación y otros detalles */}
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '10px', fontWeight: '700', color: '#64748b' }}>Material de Fabricación</label>
                          <input
                            type="text"
                            placeholder="Fibra sintética con caucho NBR"
                            value={it.material}
                            onChange={(e) => handleItemChange(idx, 'material', e.target.value)}
                            style={{ width: '100%', padding: '6px', fontSize: '11px', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box' }}
                          />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '10px', fontWeight: '700', color: '#64748b' }}>Otros Detalles del Material (Equipos, Uso, Notas...)</label>
                          <textarea
                            rows="2"
                            placeholder="Información adicional copiada de la orden..."
                            value={it.especificaciones_tecnicas || ''}
                            onChange={(e) => handleItemChange(idx, 'especificaciones_tecnicas', e.target.value)}
                            style={{ width: '100%', padding: '6px', fontSize: '11px', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box', fontFamily: 'inherit' }}
                          />
                        </div>
                      </div>

                      {/* Fila 4: Cantidad, Unidad, Precio por Unidad y Total */}
                      <div style={{ display: 'grid', gridTemplateColumns: '120px 100px 150px 1fr', gap: '10px', alignItems: 'flex-end' }}>

                        <div>
                          <label style={{ display: 'block', fontSize: '10px', fontWeight: '700', color: '#64748b' }}>Cantidad *</label>
                          <input
                            type="number"
                            min="0.001"
                            step="any"
                            value={it.cantidad}
                            onChange={(e) => handleItemChange(idx, 'cantidad', e.target.value)}
                            style={{ width: '100%', padding: '6px', fontSize: '11px', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box' }}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '10px', fontWeight: '700', color: '#64748b' }}>Unidad</label>
                          <input
                            type="text"
                            placeholder="c/u, lb, PZA, rollo"
                            value={it.unidad}
                            onChange={(e) => handleItemChange(idx, 'unidad', e.target.value)}
                            style={{ width: '100%', padding: '6px', fontSize: '11px', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box' }}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '10px', fontWeight: '700', color: '#64748b' }}>Precio por Unidad</label>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={it.precio_unitario}
                            onChange={(e) => handleItemChange(idx, 'precio_unitario', e.target.value)}
                            style={{ width: '100%', padding: '6px', fontSize: '11px', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box' }}
                          />
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '10px', fontWeight: '700', color: '#059669' }}>Total del Material</label>
                          <div style={{ padding: '6px', fontSize: '12px', fontWeight: '800', color: '#059669', background: '#ecfdf5', borderRadius: '4px', border: '1px solid #a7f3d0' }}>
                            {Number(it.total_linea || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })}
                          </div>
                        </div>
                      </div>

                    </div>
                  ))}
                </div>

                {/* Subtotales e Impuestos */}
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '20px' }}>
                  <div style={{ width: '320px', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '16px', fontSize: '12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                      <span style={{ color: '#64748b' }}>Subtotal:</span>
                      <span style={{ fontWeight: '700' }}>{Number(formData.subtotal || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })} {formData.moneda}</span>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <span style={{ color: '#64748b' }}>Porcentaje de IVA (%):</span>
                      <select
                        value={formData.alicuota_iva}
                        onChange={(e) => {
                          const alic = Number(e.target.value);
                          const { subtotal, monto_iva, monto_total } = recalcularTotales(formData.items, alic);
                          setFormData({ ...formData, alicuota_iva: alic, subtotal, monto_iva, monto_total });
                        }}
                        style={{ padding: '4px 8px', fontSize: '11px', border: '1px solid #cbd5e1', borderRadius: '4px' }}
                      >
                        <option value="12">12% (General)</option>
                        <option value="7">7% (Reducido)</option>
                        <option value="0">0% (Exento)</option>
                      </select>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                      <span style={{ color: '#64748b' }}>IVA:</span>
                      <span style={{ fontWeight: '700' }}>{Number(formData.monto_iva || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })} {formData.moneda}</span>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '2px solid #cbd5e1', paddingTop: '8px', fontWeight: '900', fontSize: '14px', color: '#0f172a' }}>
                      <span>TOTAL:</span>
                      <span style={{ color: '#059669' }}>{Number(formData.monto_total || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })} {formData.moneda}</span>
                    </div>
                  </div>
                </div>

              </div>
            )}

            {/* TAB 5: FIRMAS Y NOTAS */}
            {tabFormulario === 'firmas' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
                  
                  {/* Aprobación */}
                  <div style={{ background: '#f9fafb', padding: '16px', borderRadius: '6px', border: '1px solid #e5e7eb' }}>
                    <h3 style={{ fontSize: '13px', fontWeight: '800', color: '#111827', marginBottom: '10px' }}>
                      Aprobado por (Cliente)
                    </h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151' }}>Nombre de quien aprueba</label>
                        <input
                          type="text"
                          placeholder="Ej: RDERZ"
                          value={formData.aprobado_por}
                          onChange={(e) => setFormData({ ...formData, aprobado_por: e.target.value })}
                          style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '4px', boxSizing: 'border-box' }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151' }}>Fecha de aprobación</label>
                        <input
                          type="date"
                          value={formData.fecha_aprobacion}
                          onChange={(e) => setFormData({ ...formData, fecha_aprobacion: e.target.value })}
                          style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '4px', boxSizing: 'border-box' }}
                        />
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <input
                          type="checkbox"
                          id="firma_aprobado"
                          checked={formData.firma_aprobado}
                          onChange={(e) => setFormData({ ...formData, firma_aprobado: e.target.checked })}
                        />
                        <label htmlFor="firma_aprobado" style={{ fontSize: '12px', color: '#374151', cursor: 'pointer' }}>
                          Tiene firma o sello en el documento
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* Recepción */}
                  <div style={{ background: '#f9fafb', padding: '16px', borderRadius: '6px', border: '1px solid #e5e7eb' }}>
                    <h3 style={{ fontSize: '13px', fontWeight: '800', color: '#111827', marginBottom: '10px' }}>
                      Recibido por (Proveedor / MAMUSA)
                    </h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151' }}>Nombre de quien recibe</label>
                        <input
                          type="text"
                          placeholder="Nombre de quien recibe"
                          value={formData.recibido_por}
                          onChange={(e) => setFormData({ ...formData, recibido_por: e.target.value })}
                          style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '4px', boxSizing: 'border-box' }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151' }}>Fecha de recepción</label>
                        <input
                          type="date"
                          value={formData.fecha_recepcion}
                          onChange={(e) => setFormData({ ...formData, fecha_recepcion: e.target.value })}
                          style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '4px', boxSizing: 'border-box' }}
                        />
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <input
                          type="checkbox"
                          id="firma_recibido"
                          checked={formData.firma_recibido}
                          onChange={(e) => setFormData({ ...formData, firma_recibido: e.target.checked })}
                        />
                        <label htmlFor="firma_recibido" style={{ fontSize: '12px', color: '#374151', cursor: 'pointer' }}>
                          Tiene firma y sello de recibido
                        </label>
                      </div>
                    </div>
                  </div>

                </div>

                {/* Notas escritas a mano */}
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                    Notas Escritas a Mano en la Hoja
                  </label>
                  <textarea
                    rows="3"
                    placeholder="Anotaciones escritas a mano o con lápiz en la orden..."
                    value={formData.notas_manuscritas}
                    onChange={(e) => setFormData({ ...formData, notas_manuscritas: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '6px', boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                    Observaciones
                  </label>
                  <textarea
                    rows="2"
                    placeholder="Comentarios o detalles importantes del pedido..."
                    value={formData.observaciones}
                    onChange={(e) => setFormData({ ...formData, observaciones: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '6px', boxSizing: 'border-box' }}
                  />
                </div>
              </div>
            )}

            {/* Bottom Actions */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '24px', borderTop: '1px solid #e5e7eb', paddingTop: '16px' }}>
              <button
                type="button"
                onClick={() => setVistaModo('lista')}
                style={{ padding: '9px 18px', background: '#f3f4f6', border: '1px solid #d1d5db', borderRadius: '6px', fontSize: '13px', fontWeight: '600', cursor: 'pointer' }}
              >
                Cancelar
              </button>
              <button
                type="submit"
                style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '9px 24px', background: '#dc2626', color: '#ffffff', border: 'none', borderRadius: '6px', fontSize: '13px', fontWeight: '700', cursor: 'pointer' }}
              >
                <Save size={16} />
                <span>{esEdicion ? 'Actualizar Orden de Compra' : 'Registrar Orden de Compra'}</span>
              </button>
            </div>

          </form>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL: REGISTRAR ENTREGA PARCIAL                             */}
      {/* ============================================================== */}
      {modalEntrega && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div style={{ background: '#ffffff', borderRadius: '8px', padding: '24px', width: '100%', maxWidth: '480px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e5e7eb', paddingBottom: '12px', marginBottom: '16px' }}>
              <h3 style={{ fontSize: '15px', fontWeight: '800', color: '#111827', margin: 0 }}>
                Registrar Entrega Parcial / Facturación
              </h3>
              <button
                onClick={() => setModalEntrega(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6b7280' }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={registrarEntrega}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                    Cantidad Entregada *
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    placeholder="Cantidad de unidades"
                    value={datosEntrega.cantidad_entregada}
                    onChange={(e) => setDatosEntrega({ ...datosEntrega, cantidad_entregada: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', fontSize: '13px', border: '1px solid #d1d5db', borderRadius: '6px', boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                    Número de Factura o Nota de Entrega
                  </label>
                  <input
                    type="text"
                    placeholder="Ej: FA1025 o NE-4412"
                    value={datosEntrega.numero_factura}
                    onChange={(e) => setDatosEntrega({ ...datosEntrega, numero_factura: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', fontSize: '13px', border: '1px solid #d1d5db', borderRadius: '6px', boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                    Fecha de Entrega
                  </label>
                  <input
                    type="date"
                    required
                    value={datosEntrega.fecha_entrega}
                    onChange={(e) => setDatosEntrega({ ...datosEntrega, fecha_entrega: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', fontSize: '13px', border: '1px solid #d1d5db', borderRadius: '6px', boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                    Observaciones / Receptor
                  </label>
                  <textarea
                    rows="2"
                    placeholder="Firma de almacén, transportista..."
                    value={datosEntrega.observaciones}
                    onChange={(e) => setDatosEntrega({ ...datosEntrega, observaciones: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', fontSize: '12px', border: '1px solid #d1d5db', borderRadius: '6px', boxSizing: 'border-box' }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px', borderTop: '1px solid #f3f4f6', paddingTop: '14px' }}>
                <button
                  type="button"
                  onClick={() => setModalEntrega(null)}
                  style={{ padding: '8px 14px', background: '#f3f4f6', border: '1px solid #d1d5db', borderRadius: '6px', fontSize: '12px', fontWeight: '600', cursor: 'pointer' }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  style={{ padding: '8px 18px', background: '#059669', color: '#ffffff', border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
                >
                  Registrar Entrega
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
