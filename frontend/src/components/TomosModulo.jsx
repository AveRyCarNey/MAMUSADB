import React, { useState, useEffect, useRef } from 'react';
import {
  FolderArchive,
  FolderOpen,
  UploadCloud,
  Plus,
  Eye,
  Trash2,
  ArrowLeft,
  Search,
  CheckCircle2,
  AlertCircle,
  Clock,
  FileText,
  Layers,
  Image,
  X
} from 'lucide-react';
import OrdenDetalleView from './OrdenDetalleView';

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|bmp|tiff?)$/i;

function isImageFile(file) {
  return Boolean(file && (file.type?.startsWith('image/') || IMAGE_EXT_RE.test(file.name || '')));
}

function sortFilesNaturally(files) {
  return [...files].sort((a, b) => {
    const ka = a.webkitRelativePath || a.name || '';
    const kb = b.webkitRelativePath || b.name || '';
    return ka.localeCompare(kb, undefined, { numeric: true, sensitivity: 'base' });
  });
}

async function readAllDroppedEntries(dataTransfer) {
  const items = Array.from(dataTransfer?.items || []);
  const out = [];

  async function traverse(entry) {
    if (!entry) return;
    if (entry.isFile) {
      await new Promise(resolve => {
        entry.file(
          f => {
            if (isImageFile(f)) out.push(f);
            resolve();
          },
          () => resolve()
        );
      });
    } else if (entry.isDirectory) {
      const reader = entry.createReader();
      await new Promise(resolve => {
        const readBatch = () => {
          reader.readEntries(
            async entries => {
              if (!entries || entries.length === 0) {
                resolve();
                return;
              }
              for (const child of entries) {
                await traverse(child);
              }
              readBatch();
            },
            () => resolve()
          );
        };
        readBatch();
      });
    }
  }

  const entries = items.map(it => it.webkitGetAsEntry && it.webkitGetAsEntry()).filter(Boolean);
  if (entries.length > 0) {
    for (const en of entries) {
      await traverse(en);
    }
    return sortFilesNaturally(out);
  }

  return sortFilesNaturally(Array.from(dataTransfer?.files || []).filter(isImageFile));
}

export default function TomosModulo({ onEditarOrden }) {
  const [vista, setVista] = useState('lista'); // 'lista' | 'crear' | 'detalle'
  const [tomos, setTomos] = useState([]);
  const [cargandoLista, setCargandoLista] = useState(true);

  // Detalle del tomo activo
  const [tomoActivo, setTomoActivo] = useState(null);
  const [ordenesTomo, setOrdenesTomo] = useState([]);
  const [cargandoTomo, setCargandoTomo] = useState(false);
  const [busquedaOrden, setBusquedaOrden] = useState('');
  const [resumenFinalizacion, setResumenFinalizacion] = useState(null);

  // Modal individual compartido
  const [ordenModal, setOrdenModal] = useState(null);
  const [cargandoModal, setCargandoModal] = useState(false);

  // Formulario carga masiva
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [ano, setAno] = useState(String(new Date().getFullYear()));
  const [archivosSeleccionados, setArchivosSeleccionados] = useState([]);
  const [nombreCarpeta, setNombreCarpeta] = useState('');
  const [arrastrando, setArrastrando] = useState(false);

  // Estado del proceso por lotes
  const [procesandoLote, setProcesandoLote] = useState(false);
  const [etapaProceso, setEtapaProceso] = useState(''); // 'escaneando' | 'agrupando'
  const [fotosProcesadas, setFotosProcesadas] = useState(0);
  const [ordenesDetectadasSet, setOrdenesDetectadasSet] = useState([]);
  const [ultimosRegistros, setUltimosRegistros] = useState([]);
  const [errorCarga, setErrorCarga] = useState('');
  const cancelarRef = useRef(false);

  useEffect(() => {
    cargarTomos();
  }, []);

  const cargarTomos = async () => {
    try {
      setCargandoLista(true);
      const res = await fetch('/api/tomos');
      const data = await res.json();
      if (data.success) {
        setTomos(data.data || []);
      }
    } catch (err) {
      console.error('Error al cargar tomos:', err);
    } finally {
      setCargandoLista(false);
    }
  };

  const abrirTomo = async (tomoId, resumen = null) => {
    try {
      setCargandoTomo(true);
      setResumenFinalizacion(resumen);
      setBusquedaOrden('');
      const res = await fetch(`/api/tomos/${tomoId}`);
      const data = await res.json();
      if (data.success && data.data) {
        setTomoActivo(data.data.tomo);
        setOrdenesTomo(data.data.ordenes || []);
        setVista('detalle');
      }
    } catch (err) {
      console.error('Error al abrir tomo:', err);
      alert('No se pudo cargar el contenido del tomo.');
    } finally {
      setCargandoTomo(false);
    }
  };

  const abrirModalOrden = async (ordenId) => {
    try {
      setCargandoModal(true);
      const res = await fetch(`/api/ordenes/${ordenId}`);
      const data = await res.json();
      if (data.success) {
        setOrdenModal(data.data);
      } else {
        alert(data.error || 'No se pudo cargar la orden.');
      }
    } catch (err) {
      console.error('Error al abrir detalle de orden:', err);
      alert('Error de conexión al abrir la orden.');
    } finally {
      setCargandoModal(false);
    }
  };

  const eliminarTomo = async (t) => {
    const tieneOrdenes = Number(t.total_ordenes) > 0;
    const msg = tieneOrdenes
      ? `¿Deseas eliminar el tomo "${t.titulo}"?\n\nLas ${t.total_ordenes} órdenes quedarán guardadas en el listado general (solo se eliminará el agrupador del tomo).`
      : `¿Está seguro de eliminar el tomo "${t.titulo}"?`;
    if (!window.confirm(msg)) return;

    try {
      const res = await fetch(`/api/tomos/${t.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        cargarTomos();
        if (tomoActivo?.id === t.id) {
          setTomoActivo(null);
          setVista('lista');
        }
      } else {
        alert(data.error || 'No se pudo eliminar el tomo.');
      }
    } catch (err) {
      console.error('Error al eliminar tomo:', err);
    }
  };

  const asignarArchivos = (fileList, nombreOrigen = '') => {
    const imagenes = sortFilesNaturally(Array.from(fileList || []).filter(isImageFile));
    if (imagenes.length === 0) {
      setErrorCarga('No se encontraron fotos válidas en la carpeta o selección (formatos JPG, PNG, WEBP).');
      return;
    }
    setErrorCarga('');
    setArchivosSeleccionados(imagenes);
    const rel = imagenes[0]?.webkitRelativePath || '';
    const carpetaAuto = nombreOrigen || (rel.includes('/') ? rel.split('/')[0] : `${imagenes.length} fotos seleccionadas`);
    setNombreCarpeta(carpetaAuto);
    if (!titulo.trim() && rel.includes('/')) {
      setTitulo(rel.split('/')[0].replace(/[_-]+/g, ' '));
    }
  };

  const iniciarCreacionTomo = () => {
    setTitulo('');
    setDescripcion('');
    setAno(String(new Date().getFullYear()));
    setArchivosSeleccionados([]);
    setNombreCarpeta('');
    setErrorCarga('');
    setFotosProcesadas(0);
    setOrdenesDetectadasSet([]);
    setUltimosRegistros([]);
    setEtapaProceso('');
    setProcesandoLote(false);
    cancelarRef.current = false;
    setVista('crear');
  };

  const procesarCargaMasiva = async (e) => {
    e.preventDefault();
    if (!titulo.trim()) {
      setErrorCarga('Por favor escribe un nombre para el tomo.');
      return;
    }
    if (archivosSeleccionados.length === 0) {
      setErrorCarga('Por favor selecciona la carpeta o las fotos del tomo.');
      return;
    }

    cancelarRef.current = false;
    setProcesandoLote(true);
    setEtapaProceso('escaneando');
    setErrorCarga('');
    setFotosProcesadas(0);
    setOrdenesDetectadasSet([]);
    setUltimosRegistros([]);

    let tomoIdCreado = null;

    try {
      // Paso 1: Crear registro del tomo
      const resInit = await fetch('/api/tomos/carga-masiva/iniciar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          titulo: titulo.trim(),
          descripcion: descripcion.trim(),
          ano: Number(ano) || new Date().getFullYear(),
          total_fotos: archivosSeleccionados.length
        })
      });
      const dataInit = await resInit.json();
      if (!dataInit.success) {
        throw new Error(dataInit.error || 'No se pudo iniciar el registro del tomo.');
      }

      tomoIdCreado = dataInit.data.tomo_id;
      const detectedNums = new Set();
      const CHUNK_SIZE = 4;

      // Paso 2: Enviar fotos por lotes para lectura automática sin cortes
      for (let i = 0; i < archivosSeleccionados.length; i += CHUNK_SIZE) {
        if (cancelarRef.current) {
          await fetch(`/api/tomos/carga-masiva/${tomoIdCreado}/cancelar`, { method: 'POST' });
          setErrorCarga('Carga detenida por el usuario. No se guardó el tomo incompleto.');
          setProcesandoLote(false);
          setEtapaProceso('');
          return;
        }

        const chunk = archivosSeleccionados.slice(i, i + CHUNK_SIZE);
        const fd = new FormData();
        fd.append('start_index', String(i));
        chunk.forEach(file => fd.append('fotos', file));

        const resLote = await fetch(`/api/tomos/carga-masiva/${tomoIdCreado}/escanear-lote`, {
          method: 'POST',
          body: fd
        });
        const dataLote = await resLote.json();
        if (!dataLote.success) {
          throw new Error(dataLote.error || `Error al leer el lote de fotos (${i + 1}-${i + chunk.length}).`);
        }

        const loteResumen = dataLote.resumen_lote || [];
        loteResumen.forEach(item => {
          if (item.numero_orden_compra) detectedNums.add(item.numero_orden_compra);
        });

        setFotosProcesadas(Math.min(i + chunk.length, archivosSeleccionados.length));
        setOrdenesDetectadasSet(Array.from(detectedNums));
        setUltimosRegistros(prev => [...loteResumen, ...prev].slice(0, 8));
      }

      // Paso 3: Agrupar hojas por número de orden y guardar todo el tomo
      setEtapaProceso('agrupando');
      const resFin = await fetch(`/api/tomos/carga-masiva/${tomoIdCreado}/finalizar`, {
        method: 'POST'
      });
      const dataFin = await resFin.json();
      if (!dataFin.success) {
        throw new Error(dataFin.error || 'Error al agrupar y guardar las órdenes del tomo.');
      }

      await cargarTomos();
      await abrirTomo(tomoIdCreado, dataFin.data);
    } catch (err) {
      console.error('Error en carga masiva de tomo:', err);
      setErrorCarga(err.message || 'Ocurrió un problema durante la carga del tomo.');
      if (tomoIdCreado) {
        try {
          await fetch(`/api/tomos/carga-masiva/${tomoIdCreado}/cancelar`, { method: 'POST' });
        } catch (_) {}
      }
    } finally {
      setProcesandoLote(false);
      setEtapaProceso('');
    }
  };

  const ordenesFiltradas = ordenesTomo.filter(oc => {
    const q = busquedaOrden.trim().toLowerCase();
    if (!q) return true;
    return (
      (oc.numero_orden_compra || '').toLowerCase().includes(q) ||
      (oc.cliente_nombre || '').toLowerCase().includes(q) ||
      (oc.primer_item || '').toLowerCase().includes(q) ||
      (oc.nuestra_referencia || '').toLowerCase().includes(q)
    );
  });

  const etiquetasEstado = {
    PENDIENTE_DESPACHAR: 'Pendiente por entregar',
    PARCIAL: 'Entrega parcial',
    DESPACHADO: 'Entregado'
  };

  const pct = archivosSeleccionados.length > 0
    ? Math.round((fotosProcesadas / archivosSeleccionados.length) * 100)
    : 0;

  return (
    <div style={{ padding: '24px', maxWidth: '1450px', margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>
      <div className={ordenModal ? 'no-print' : ''}>

        {/* ============================================================== */}
        {/* VISTA 1: LISTA DE TOMOS                                        */}
        {/* ============================================================== */}
        {vista === 'lista' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '14px' }}>
              <div>
                <h2 style={{ fontSize: '20px', fontWeight: '800', color: '#111827', margin: 0 }}>
                  Tomos y Carga Masiva de Órdenes
                </h2>
                <p style={{ fontSize: '13px', color: '#6b7280', margin: '4px 0 0 0' }}>
                  Sube una carpeta completa de fotos para registrar un tomo y agrupar automáticamente todas sus órdenes de compra y páginas.
                </p>
              </div>

              <button
                type="button"
                onClick={iniciarCreacionTomo}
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
                <span>Registrar Nuevo Tomo (Carga Masiva)</span>
              </button>
            </div>

            {cargandoLista ? (
              <div style={{ background: '#ffffff', borderRadius: '8px', padding: '50px', textAlign: 'center', color: '#6b7280', border: '1px solid #e5e7eb' }}>
                Cargando tomos registrados...
              </div>
            ) : tomos.length === 0 ? (
              <div style={{ background: '#ffffff', borderRadius: '8px', padding: '48px 24px', textAlign: 'center', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                <FolderArchive size={42} color="#9ca3af" style={{ margin: '0 auto 12px' }} />
                <div style={{ fontSize: '16px', fontWeight: '800', color: '#111827', marginBottom: '6px' }}>
                  Aún no hay tomos cargados
                </div>
                <p style={{ fontSize: '13px', color: '#6b7280', maxWidth: '520px', margin: '0 auto 18px' }}>
                  Presiona <strong>"Registrar Nuevo Tomo (Carga Masiva)"</strong>, selecciona la carpeta con todas las fotos y el sistema identificará cada orden de compra y sus páginas por el número de orden.
                </p>
                <button
                  type="button"
                  onClick={iniciarCreacionTomo}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', background: '#dc2626', color: '#ffffff', border: 'none', padding: '10px 20px', borderRadius: '6px', fontSize: '13px', fontWeight: '700', cursor: 'pointer' }}
                >
                  <UploadCloud size={16} />
                  <span>Cargar Carpeta de un Tomo</span>
                </button>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '18px' }}>
                {tomos.map(t => (
                  <div
                    key={t.id}
                    style={{
                      background: '#ffffff',
                      borderRadius: '8px',
                      border: '1px solid #e5e7eb',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
                      padding: '18px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '14px'
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                        <span style={{ fontSize: '10px', fontWeight: '800', background: '#f1f5f9', color: '#475569', padding: '3px 8px', borderRadius: '4px' }}>
                          {t.codigo_tomo}
                        </span>
                        <span style={{ fontSize: '12px', fontWeight: '800', background: '#dbeafe', color: '#1e40af', padding: '3px 10px', borderRadius: '12px' }}>
                          Año {t.ano}
                        </span>
                      </div>

                      <h3 style={{ fontSize: '16px', fontWeight: '800', color: '#111827', margin: '0 0 6px 0' }}>
                        {t.titulo}
                      </h3>

                      <p style={{ fontSize: '12px', color: '#6b7280', margin: '0 0 12px 0', minHeight: '34px' }}>
                        {t.descripcion_texto || 'Sin descripción registrada.'}
                      </p>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', background: '#f8fafc', padding: '10px', borderRadius: '6px', border: '1px solid #e2e8f0', textAlign: 'center' }}>
                        <div>
                          <div style={{ fontSize: '16px', fontWeight: '900', color: '#1e40af' }}>{t.total_ordenes || 0}</div>
                          <div style={{ fontSize: '10px', color: '#64748b', fontWeight: '700' }}>Órdenes</div>
                        </div>
                        <div>
                          <div style={{ fontSize: '16px', fontWeight: '900', color: '#059669' }}>{t.total_materiales || 0}</div>
                          <div style={{ fontSize: '10px', color: '#64748b', fontWeight: '700' }}>Materiales</div>
                        </div>
                        <div>
                          <div style={{ fontSize: '16px', fontWeight: '900', color: '#475569' }}>{t.total_paginas || 0}</div>
                          <div style={{ fontSize: '10px', color: '#64748b', fontWeight: '700' }}>Fotos / Hojas</div>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', borderTop: '1px solid #f3f4f6', paddingTop: '12px' }}>
                      <button
                        type="button"
                        onClick={() => abrirTomo(t.id)}
                        style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', background: '#1e40af', color: '#ffffff', border: 'none', padding: '8px 12px', borderRadius: '6px', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
                      >
                        <FolderOpen size={15} />
                        <span>Ver Órdenes del Tomo</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => eliminarTomo(t)}
                        title="Eliminar Tomo"
                        style={{ background: '#fee2e2', color: '#dc2626', border: '1px solid #fecaca', padding: '8px 10px', borderRadius: '6px', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ============================================================== */}
        {/* VISTA 2: FORMULARIO DE CARGA MASIVA DE TOMO                    */}
        {/* ============================================================== */}
        {vista === 'crear' && (
          <div style={{ background: '#ffffff', borderRadius: '8px', border: '1px solid #e5e7eb', boxShadow: '0 2px 8px rgba(0,0,0,0.06)', padding: '24px', maxWidth: '960px', margin: '0 auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e5e7eb', paddingBottom: '16px', marginBottom: '20px' }}>
              <div>
                <h2 style={{ fontSize: '18px', fontWeight: '800', color: '#111827', margin: 0 }}>
                  Registrar Tomo Completo (Carga Masiva)
                </h2>
                <p style={{ fontSize: '12px', color: '#6b7280', margin: '4px 0 0 0' }}>
                  Selecciona la carpeta con todas las fotos. Las hojas con el mismo número de orden se unirán automáticamente en una sola orden de compra.
                </p>
              </div>
              {!procesandoLote && (
                <button
                  type="button"
                  onClick={() => setVista('lista')}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#f3f4f6', border: '1px solid #d1d5db', padding: '8px 14px', borderRadius: '6px', fontSize: '12px', fontWeight: '600', cursor: 'pointer' }}
                >
                  <ArrowLeft size={15} />
                  <span>Volver</span>
                </button>
              )}
            </div>

            <form onSubmit={procesarCargaMasiva}>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '16px', marginBottom: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                    Nombre del Tomo *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={procesandoLote}
                    placeholder="Ej: Tomo 1 — Órdenes de Compra 2010"
                    value={titulo}
                    onChange={(e) => setTitulo(e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', fontSize: '13px', border: '1px solid #d1d5db', borderRadius: '6px', boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                    Año del Tomo *
                  </label>
                  <input
                    type="number"
                    required
                    min="1990"
                    max="2040"
                    disabled={procesandoLote}
                    value={ano}
                    onChange={(e) => setAno(e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', fontSize: '13px', border: '1px solid #d1d5db', borderRadius: '6px', boxSizing: 'border-box' }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                  Descripción del Tomo
                </label>
                <textarea
                  rows="2"
                  disabled={procesandoLote}
                  placeholder="Ej: Órdenes de compra físicas de Bauxilum y clientes industriales de Puerto Ordaz..."
                  value={descripcion}
                  onChange={(e) => setDescripcion(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', fontSize: '13px', border: '1px solid #d1d5db', borderRadius: '6px', boxSizing: 'border-box', fontFamily: 'inherit' }}
                />
              </div>

              {/* Zona de selección de carpeta / fotos */}
              <div
                onDragOver={(e) => {
                  if (procesandoLote) return;
                  e.preventDefault();
                  setArrastrando(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setArrastrando(false);
                }}
                onDrop={async (e) => {
                  e.preventDefault();
                  setArrastrando(false);
                  if (procesandoLote) return;
                  const dropped = await readAllDroppedEntries(e.dataTransfer);
                  asignarArchivos(dropped);
                }}
                style={{
                  background: arrastrando ? '#fee2e2' : '#f8fafc',
                  border: arrastrando ? '2px dashed #dc2626' : '2px dashed #94a3b8',
                  borderRadius: '8px',
                  padding: '24px',
                  textAlign: 'center',
                  marginBottom: '18px'
                }}
              >
                <FolderArchive size={36} color="#dc2626" style={{ margin: '0 auto 8px' }} />
                <div style={{ fontSize: '14px', fontWeight: '800', color: '#0f172a', marginBottom: '4px' }}>
                  Carpeta de Fotos del Tomo
                </div>
                <p style={{ fontSize: '12px', color: '#64748b', margin: '0 0 16px 0' }}>
                  Elige la carpeta completa donde están todas las fotos de las órdenes, o arrastra la carpeta/fotos aquí.
                </p>

                <div style={{ display: 'flex', justifyContent: 'center', gap: '12px', flexWrap: 'wrap' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', background: procesandoLote ? '#9ca3af' : '#dc2626', color: '#ffffff', padding: '10px 18px', borderRadius: '6px', fontSize: '13px', fontWeight: '700', cursor: procesandoLote ? 'not-allowed' : 'pointer' }}>
                    <FolderOpen size={16} />
                    <span>Seleccionar Carpeta Completa</span>
                    <input
                      type="file"
                      webkitdirectory=""
                      directory=""
                      multiple
                      disabled={procesandoLote}
                      onChange={(e) => {
                        if (e.target.files && e.target.files.length > 0) {
                          asignarArchivos(e.target.files);
                        }
                        e.target.value = '';
                      }}
                      style={{ display: 'none' }}
                    />
                  </label>

                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', background: procesandoLote ? '#e5e7eb' : '#ffffff', color: '#334155', border: '1px solid #cbd5e1', padding: '10px 18px', borderRadius: '6px', fontSize: '13px', fontWeight: '700', cursor: procesandoLote ? 'not-allowed' : 'pointer' }}>
                    <UploadCloud size={16} />
                    <span>Seleccionar Varias Fotos</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      disabled={procesandoLote}
                      onChange={(e) => {
                        if (e.target.files && e.target.files.length > 0) {
                          asignarArchivos(e.target.files);
                        }
                        e.target.value = '';
                      }}
                      style={{ display: 'none' }}
                    />
                  </label>
                </div>

                {archivosSeleccionados.length > 0 && !procesandoLote && (
                  <div style={{ marginTop: '16px', background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '6px', padding: '10px 14px', color: '#065f46', fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <CheckCircle2 size={16} />
                    <span>
                      <strong>{nombreCarpeta}</strong>: {archivosSeleccionados.length} fotos listas para leer
                      {' '}(desde <strong>{archivosSeleccionados[0].name}</strong> hasta <strong>{archivosSeleccionados[archivosSeleccionados.length - 1].name}</strong>).
                    </span>
                  </div>
                )}
              </div>

              {errorCarga && (
                <div style={{ marginBottom: '16px', background: '#fee2e2', border: '1px solid #fecaca', borderRadius: '6px', padding: '10px 14px', color: '#b91c1c', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <AlertCircle size={16} />
                  <span>{errorCarga}</span>
                </div>
              )}

              {/* Panel de progreso en tiempo real */}
              {procesandoLote && (
                <div style={{ marginBottom: '20px', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: '800', fontSize: '13px', color: '#1e40af' }}>
                      <Clock size={16} />
                      <span>
                        {etapaProceso === 'agrupando'
                          ? 'Agrupando hojas por número de orden y guardando el tomo...'
                          : `Leyendo foto ${fotosProcesadas} de ${archivosSeleccionados.length} (${pct}%)...`}
                      </span>
                    </div>
                    <span style={{ fontSize: '12px', fontWeight: '700', color: '#059669' }}>
                      Órdenes identificadas: {ordenesDetectadasSet.length}
                    </span>
                  </div>

                  <div style={{ width: '100%', height: '10px', background: '#e2e8f0', borderRadius: '999px', overflow: 'hidden', marginBottom: '12px' }}>
                    <div
                      style={{
                        width: `${etapaProceso === 'agrupando' ? 100 : pct}%`,
                        height: '100%',
                        background: etapaProceso === 'agrupando' ? '#059669' : '#2563eb',
                        transition: 'width 0.3s ease'
                      }}
                    />
                  </div>

                  {ultimosRegistros.length > 0 && (
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '12px' }}>
                      {ultimosRegistros.map((r, idx) => (
                        <span
                          key={idx}
                          style={{
                            fontSize: '11px',
                            background: '#ffffff',
                            border: '1px solid #cbd5e1',
                            padding: '3px 8px',
                            borderRadius: '4px',
                            color: '#334155'
                          }}
                        >
                          {r.archivo}: <strong>{r.numero_orden_compra || 'Continuación'}</strong>
                        </span>
                      ))}
                    </div>
                  )}

                  {etapaProceso === 'escaneando' && (
                    <div style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        onClick={() => { cancelarRef.current = true; }}
                        style={{ background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca', padding: '6px 12px', borderRadius: '4px', fontSize: '11px', fontWeight: '700', cursor: 'pointer' }}
                      >
                        Detener Carga
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  disabled={procesandoLote}
                  onClick={() => setVista('lista')}
                  style={{ padding: '10px 18px', background: '#f3f4f6', border: '1px solid #d1d5db', borderRadius: '6px', fontSize: '13px', fontWeight: '600', cursor: procesandoLote ? 'not-allowed' : 'pointer' }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={procesandoLote || archivosSeleccionados.length === 0}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '10px 22px',
                    background: (procesandoLote || archivosSeleccionados.length === 0) ? '#9ca3af' : '#dc2626',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '6px',
                    fontSize: '13px',
                    fontWeight: '700',
                    cursor: (procesandoLote || archivosSeleccionados.length === 0) ? 'not-allowed' : 'pointer'
                  }}
                >
                  <UploadCloud size={16} />
                  <span>{procesandoLote ? 'Procesando Tomo...' : 'Iniciar Carga y Lectura del Tomo'}</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ============================================================== */}
        {/* VISTA 3: DETALLE DEL TOMO CON LISTA DE ÓRDENES                 */}
        {/* ============================================================== */}
        {vista === 'detalle' && tomoActivo && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
              <button
                type="button"
                onClick={() => {
                  setVista('lista');
                  setResumenFinalizacion(null);
                  cargarTomos();
                }}
                style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#f3f4f6', border: '1px solid #d1d5db', padding: '8px 14px', borderRadius: '6px', fontSize: '13px', fontWeight: '600', cursor: 'pointer' }}
              >
                <ArrowLeft size={16} />
                <span>Volver a Tomos</span>
              </button>

              <button
                type="button"
                onClick={iniciarCreacionTomo}
                style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#dc2626', color: '#ffffff', border: 'none', padding: '8px 16px', borderRadius: '6px', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
              >
                <Plus size={15} />
                <span>Cargar Otro Tomo</span>
              </button>
            </div>

            {resumenFinalizacion && (
              <div style={{ marginBottom: '16px', background: '#dcfce7', border: '1px solid #bbf7d0', borderRadius: '8px', padding: '12px 16px', color: '#166534', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                <CheckCircle2 size={18} />
                <span>
                  <strong>¡Tomo guardado correctamente!</strong> Se procesaron <strong>{resumenFinalizacion.total_paginas}</strong> fotos y se identificaron <strong>{resumenFinalizacion.total_ordenes}</strong> órdenes de compra ({resumenFinalizacion.ordenes_creadas} nuevas, {resumenFinalizacion.ordenes_actualizadas} actualizadas).
                </span>
              </div>
            )}

            {/* Tarjeta de encabezado del tomo */}
            <div style={{ background: '#ffffff', borderRadius: '8px', border: '1px solid #e5e7eb', padding: '20px', marginBottom: '20px', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                    <span style={{ fontSize: '11px', fontWeight: '800', background: '#dbeafe', color: '#1e40af', padding: '2px 10px', borderRadius: '12px' }}>
                      Año {tomoActivo.ano}
                    </span>
                    <span style={{ fontSize: '11px', fontWeight: '700', color: '#6b7280' }}>
                      {tomoActivo.codigo_tomo}
                    </span>
                  </div>
                  <h2 style={{ fontSize: '20px', fontWeight: '800', color: '#111827', margin: '0 0 4px 0' }}>
                    {tomoActivo.titulo}
                  </h2>
                  <p style={{ fontSize: '13px', color: '#6b7280', margin: 0 }}>
                    {tomoActivo.descripcion_texto || 'Sin descripción registrada.'}
                  </p>
                </div>

                <div style={{ display: 'flex', gap: '14px' }}>
                  <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '6px', padding: '10px 16px', textAlign: 'center' }}>
                    <div style={{ fontSize: '20px', fontWeight: '900', color: '#1e40af' }}>{ordenesTomo.length}</div>
                    <div style={{ fontSize: '11px', fontWeight: '700', color: '#1d4ed8' }}>Órdenes en el Tomo</div>
                  </div>
                  <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '6px', padding: '10px 16px', textAlign: 'center' }}>
                    <div style={{ fontSize: '20px', fontWeight: '900', color: '#059669' }}>{tomoActivo.total_paginas || 0}</div>
                    <div style={{ fontSize: '11px', fontWeight: '700', color: '#047857' }}>Fotos / Hojas</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Buscador dentro del tomo */}
            <div style={{ background: '#ffffff', borderRadius: '8px', border: '1px solid #e5e7eb', padding: '14px', marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 300px', position: 'relative' }}>
                <input
                  type="text"
                  placeholder="Buscar orden dentro del tomo por número, cliente o material..."
                  value={busquedaOrden}
                  onChange={(e) => setBusquedaOrden(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px 9px 36px', fontSize: '13px', border: '1px solid #d1d5db', borderRadius: '6px', boxSizing: 'border-box' }}
                />
                <Search size={16} color="#9ca3af" style={{ position: 'absolute', left: '12px', top: '11px' }} />
              </div>
              <div style={{ fontSize: '12px', color: '#6b7280', fontWeight: '600' }}>
                Mostrando {ordenesFiltradas.length} de {ordenesTomo.length} órdenes
              </div>
            </div>

            {/* Lista de Órdenes del Tomo */}
            <div style={{ background: '#ffffff', borderRadius: '8px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
              {cargandoTomo ? (
                <div style={{ padding: '40px', textAlign: 'center', color: '#6b7280' }}>Cargando órdenes del tomo...</div>
              ) : ordenesFiltradas.length === 0 ? (
                <div style={{ padding: '40px', textAlign: 'center', color: '#6b7280' }}>
                  No se encontraron órdenes en este tomo con ese filtro.
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                    <thead>
                      <tr style={{ background: '#f9fafb', borderBottom: '2px solid #e5e7eb', color: '#4b5563', textAlign: 'left' }}>
                        <th style={{ padding: '12px 14px' }}>Nº Orden de Compra</th>
                        <th style={{ padding: '12px 14px' }}>Páginas</th>
                        <th style={{ padding: '12px 14px' }}>Cliente / Comprador</th>
                        <th style={{ padding: '12px 14px' }}>Fecha</th>
                        <th style={{ padding: '12px 14px' }}>Materiales</th>
                        <th style={{ padding: '12px 14px' }}>Monto Total</th>
                        <th style={{ padding: '12px 14px' }}>Estado</th>
                        <th style={{ padding: '12px 14px', textAlign: 'right' }}>Ver Detalle</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ordenesFiltradas.map(oc => {
                        const isPend = oc.estado_despacho === 'PENDIENTE_DESPACHAR';
                        const isParc = oc.estado_despacho === 'PARCIAL';
                        const bg = isPend ? '#fef3c7' : (isParc ? '#e0f2fe' : '#dcfce7');
                        const textC = isPend ? '#b45309' : (isParc ? '#0369a1' : '#15803d');
                        const numPags = Number(oc.total_paginas_adjuntas) || Number(oc.paginas_totales) || 1;

                        return (
                          <tr key={oc.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                            <td style={{ padding: '12px 14px' }}>
                              <div style={{ fontWeight: '800', color: '#1e40af', fontSize: '13px' }}>
                                {oc.numero_orden_compra}
                              </div>
                              <div style={{ fontSize: '10px', color: '#6b7280' }}>
                                Ref: {oc.nuestra_referencia || 'No indicada'}
                              </div>
                            </td>

                            <td style={{ padding: '12px 14px' }}>
                              <span style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                background: numPags > 1 ? '#ccfbf1' : '#f1f5f9',
                                color: numPags > 1 ? '#0f766e' : '#475569',
                                border: numPags > 1 ? '1px solid #99f6e4' : '1px solid #cbd5e1',
                                padding: '3px 8px',
                                borderRadius: '12px',
                                fontSize: '11px',
                                fontWeight: '700'
                              }}>
                                <Image size={12} />
                                {numPags} {numPags === 1 ? 'hoja' : 'hojas'}
                              </span>
                            </td>

                            <td style={{ padding: '12px 14px' }}>
                              <div style={{ fontWeight: '700', color: '#111827' }}>{oc.cliente_nombre}</div>
                              <div style={{ fontSize: '10px', color: '#6b7280' }}>RIF: {oc.cliente_rif || 'No indicado'}</div>
                            </td>

                            <td style={{ padding: '12px 14px', color: '#4b5563', whiteSpace: 'nowrap' }}>
                              {oc.fecha_emision}
                            </td>

                            <td style={{ padding: '12px 14px', maxWidth: '250px' }}>
                              <div style={{ fontWeight: '700', color: '#111827' }}>
                                {oc.total_items} material(es) ({oc.total_unidades_ordenadas} und)
                              </div>
                              <div style={{ fontSize: '11px', color: '#6b7280', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {oc.primer_item || 'Sin materiales detectados'}
                              </div>
                            </td>

                            <td style={{ padding: '12px 14px', fontWeight: '800', color: '#059669', whiteSpace: 'nowrap' }}>
                              {Number(oc.monto_total || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })} {oc.moneda}
                            </td>

                            <td style={{ padding: '12px 14px' }}>
                              <span style={{ background: bg, color: textC, padding: '4px 8px', borderRadius: '12px', fontSize: '10px', fontWeight: '800', display: 'inline-block' }}>
                                {etiquetasEstado[oc.estado_despacho] || oc.estado_despacho}
                              </span>
                            </td>

                            <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                              <button
                                type="button"
                                disabled={cargandoModal}
                                onClick={() => abrirModalOrden(oc.id)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  background: '#eff6ff',
                                  color: '#1d4ed8',
                                  border: '1px solid #bfdbfe',
                                  borderRadius: '6px',
                                  padding: '6px 12px',
                                  fontSize: '12px',
                                  fontWeight: '700',
                                  cursor: 'pointer'
                                }}
                              >
                                <Eye size={14} />
                                <span>Ver Orden</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

      </div>

      {/* MISMO MODAL QUE LA ORDEN DE COMPRA INDIVIDUAL */}
      {ordenModal && (
        <OrdenDetalleView
          orden={ordenModal}
          esModal={true}
          onClose={() => setOrdenModal(null)}
          onEditar={onEditarOrden ? (id) => {
            setOrdenModal(null);
            onEditarOrden(id);
          } : undefined}
        />
      )}
    </div>
  );
}
