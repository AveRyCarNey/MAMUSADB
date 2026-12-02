import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Edit2,
  Printer,
  Image,
  ZoomIn,
  X
} from 'lucide-react';

export default function OrdenDetalleView({
  orden,
  esModal = false,
  onClose,
  onEditar
}) {
  const [mostrarImagenDetalle, setMostrarImagenDetalle] = useState(false);
  const [paginaActivaDetalle, setPaginaActivaDetalle] = useState(0);

  useEffect(() => {
    setPaginaActivaDetalle(0);
    setMostrarImagenDetalle(false);
  }, [orden?.id]);

  useEffect(() => {
    if (!esModal) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && onClose) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [esModal, onClose]);

  if (!orden) return null;

  const tieneImagenes = Boolean(
    orden.ruta_imagen_adjunta || (Array.isArray(orden.imagenes) && orden.imagenes.length > 0)
  );

  const listaImagenes = (Array.isArray(orden.imagenes) && orden.imagenes.length > 0)
    ? orden.imagenes
    : (orden.ruta_imagen_adjunta
        ? [{ ruta_imagen: orden.ruta_imagen_adjunta, nombre_archivo: orden.nombre_archivo_adjunto || 'escaneo_pagina_1.jpg', numero_pagina: 1 }]
        : []);

  const imgActual = listaImagenes[paginaActivaDetalle] || listaImagenes[0];

  const contenido = (
    <div className={esModal ? 'orden-modal-card' : ''} style={esModal ? {
      background: '#f8fafc',
      borderRadius: '10px',
      width: '100%',
      maxWidth: '1120px',
      maxHeight: '92vh',
      overflowY: 'auto',
      padding: '24px',
      boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
      boxSizing: 'border-box'
    } : undefined}>
      {/* Estilos para exportación a PDF / Impresión fiel */}
      <style>{`
        @media print {
          body, html {
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
          }
          header, nav, .no-print, button {
            display: none !important;
          }
          .orden-modal-backdrop {
            position: static !important;
            background: #ffffff !important;
            padding: 0 !important;
            display: block !important;
          }
          .orden-modal-card {
            max-height: none !important;
            overflow: visible !important;
            box-shadow: none !important;
            padding: 0 !important;
            background: #ffffff !important;
          }
          .print-sheet {
            box-shadow: none !important;
            border: none !important;
            padding: 0 !important;
            margin: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
          }
          @page {
            size: letter portrait;
            margin: 8mm;
          }
        }
      `}</style>

      {/* Top actions */}
      <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '10px' }}>
        <button
          type="button"
          onClick={onClose}
          style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#ffffff', border: '1px solid #d1d5db', padding: '8px 14px', borderRadius: '6px', fontSize: '13px', fontWeight: '600', cursor: 'pointer', color: '#111827' }}
        >
          {esModal ? <X size={16} /> : <ArrowLeft size={16} />}
          <span>{esModal ? 'Cerrar Vista' : 'Volver a la Lista'}</span>
        </button>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          {tieneImagenes && (
            <button
              type="button"
              onClick={() => setMostrarImagenDetalle(!mostrarImagenDetalle)}
              style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#0f766e', color: '#fff', border: 'none', padding: '8px 14px', borderRadius: '6px', fontSize: '13px', fontWeight: '600', cursor: 'pointer' }}
            >
              <Image size={16} />
              <span>
                {mostrarImagenDetalle
                  ? 'Ocultar Fotos'
                  : `Ver Fotos / Escaneos (${listaImagenes.length} pág)`}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#3b82f6', color: '#fff', border: 'none', padding: '8px 14px', borderRadius: '6px', fontSize: '13px', fontWeight: '600', cursor: 'pointer' }}
          >
            <Printer size={16} />
            <span>Exportar PDF / Imprimir Formato</span>
          </button>

          {onEditar && (
            <button
              type="button"
              onClick={() => onEditar(orden.id)}
              style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#f59e0b', color: '#fff', border: 'none', padding: '8px 14px', borderRadius: '6px', fontSize: '13px', fontWeight: '600', cursor: 'pointer' }}
            >
              <Edit2 size={16} />
              <span>Editar Orden</span>
            </button>
          )}
        </div>
      </div>

      {/* Panel de Visualización de Fotos Multi-Página */}
      {tieneImagenes && mostrarImagenDetalle && (
        <div className="no-print" style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '16px', marginBottom: '20px' }}>
          {listaImagenes.length > 1 && (
            <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', borderBottom: '1px solid #e2e8f0', paddingBottom: '10px', overflowX: 'auto' }}>
              {listaImagenes.map((img, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setPaginaActivaDetalle(idx)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '20px',
                    fontSize: '12px',
                    fontWeight: '700',
                    cursor: 'pointer',
                    border: paginaActivaDetalle === idx ? '2px solid #0f766e' : '1px solid #cbd5e1',
                    background: paginaActivaDetalle === idx ? '#ccfbf1' : '#ffffff',
                    color: paginaActivaDetalle === idx ? '#0f766e' : '#475569'
                  }}
                >
                  Página {img.numero_pagina || idx + 1}
                </button>
              ))}
            </div>
          )}

          {imgActual && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <div style={{ fontWeight: '800', color: '#0f172a', fontSize: '13px' }}>
                  Página {(imgActual.numero_pagina || paginaActivaDetalle + 1)} de {listaImagenes.length}: {imgActual.nombre_archivo || 'Foto adjunta'}
                </div>
                <a
                  href={imgActual.ruta_imagen}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: '#2563eb', fontSize: '12px', fontWeight: '600', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '4px' }}
                >
                  <ZoomIn size={14} />
                  <span>Abrir tamaño completo</span>
                </a>
              </div>
              <div style={{ textAlign: 'center', background: '#e2e8f0', borderRadius: '6px', padding: '12px' }}>
                <img
                  src={imgActual.ruta_imagen}
                  alt={`Página ${paginaActivaDetalle + 1}`}
                  style={{ maxWidth: '100%', maxHeight: '520px', objectFit: 'contain', borderRadius: '4px', boxShadow: '0 4px 10px rgba(0,0,0,0.15)' }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* DOCUMENT SHEET */}
      <div className="print-sheet" style={{ background: '#ffffff', borderRadius: '8px', border: '1px solid #cbd5e1', boxShadow: '0 4px 12px rgba(0,0,0,0.06)', padding: '36px', maxWidth: '1050px', margin: '0 auto', fontFamily: 'Arial, sans-serif' }}>

        {/* Cabecera del documento */}
        <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '2px solid #111827', paddingBottom: '16px', marginBottom: '20px', gap: '16px' }}>

          {/* Empresa Compradora */}
          <div style={{ maxWidth: '40%' }}>
            <div style={{ fontSize: '11px', fontWeight: '700', color: '#6b7280', textTransform: 'uppercase' }}>Empresa Compradora</div>
            <div style={{ fontSize: '18px', fontWeight: '900', color: '#1e3a8a', marginTop: '2px' }}>
              {orden.cliente_nombre}
            </div>
            <div style={{ fontSize: '11px', color: '#374151', marginTop: '2px' }}>
              RIF: <strong>{orden.cliente_rif || 'No indicado'}</strong> {orden.cliente_nit ? `• NIT: ${orden.cliente_nit}` : ''}
            </div>
            <div style={{ fontSize: '10px', color: '#6b7280', marginTop: '4px' }}>
              {orden.cliente_direccion_fiscal || ''}
            </div>
            {orden.tomo_titulo && (
              <div className="no-print" style={{ marginTop: '6px', display: 'inline-block', fontSize: '10px', fontWeight: '700', background: '#eff6ff', color: '#1d4ed8', padding: '2px 8px', borderRadius: '4px', border: '1px solid #bfdbfe' }}>
                Tomo: {orden.tomo_titulo} ({orden.tomo_ano})
              </div>
            )}
          </div>

          {/* Centro: Lugar de Entrega */}
          <div style={{ maxWidth: '30%', fontSize: '10px', color: '#4b5563', lineHeight: '1.4' }}>
            <div><strong>LUGAR DE ENTREGA:</strong></div>
            <div>{orden.cliente_direccion_entrega || orden.lugar_entrega || 'No especificado'}</div>
            {orden.cliente_telefono && <div>Teléf: {orden.cliente_telefono}</div>}
            {orden.cliente_fax && <div>Fax: {orden.cliente_fax}</div>}
          </div>

          {/* Cuadro Pedido / Orden */}
          <div style={{ border: '2px solid #000', borderRadius: '4px', width: '260px', overflow: 'hidden' }}>
            <div style={{ background: '#e5e7eb', padding: '6px 10px', fontWeight: '900', fontSize: '13px', textAlign: 'center', borderBottom: '1px solid #000' }}>
              {(orden.tipo_documento || 'ORDEN_COMPRA').replace('_', ' ')}
            </div>
            <div style={{ padding: '8px 10px', fontSize: '11px', lineHeight: '1.4' }}>
              <div><strong>Núm. orden / Fecha:</strong></div>
              <div style={{ color: '#1e40af', fontWeight: '800' }}>{orden.numero_orden_compra} / {orden.fecha_emision}</div>

              {orden.cliente_departamento && <div style={{ marginTop: '4px' }}><strong>Departamento:</strong> {orden.cliente_departamento}</div>}
              {orden.cliente_analista_compras && <div style={{ fontSize: '10px', color: '#374151' }}>{orden.cliente_analista_compras}</div>}

              {orden.cliente_email && <div style={{ marginTop: '4px' }}><strong>Correo:</strong> {orden.cliente_email}</div>}
              <div style={{ marginTop: '4px' }}><strong>Nuestra ref:</strong> {orden.nuestra_referencia || 'No indicada'}</div>
            </div>
          </div>

        </div>

        {/* Datos del Proveedor y Suministro */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '20px', fontSize: '11px', borderBottom: '1px solid #e5e7eb', paddingBottom: '14px' }}>
          <div>
            <div style={{ fontWeight: '800', color: '#dc2626', textTransform: 'uppercase', marginBottom: '4px' }}>
              Proveedor / Empresa Beneficiaria:
            </div>
            <div style={{ fontWeight: '900', fontSize: '13px', color: '#111827' }}>
              {orden.proveedor_nombre || 'No especificado'}
            </div>
            <div style={{ color: '#4b5563' }}>RIF: {orden.proveedor_rif || 'No indicado'} {orden.proveedor_nit ? `• NIT: ${orden.proveedor_nit}` : ''}</div>
            {orden.proveedor_direccion && <div style={{ color: '#4b5563' }}>{orden.proveedor_direccion}</div>}
            {orden.proveedor_telefono && <div style={{ color: '#4b5563' }}>Telf/Fax: {orden.proveedor_telefono}</div>}
            {orden.proveedor_email && <div style={{ color: '#4b5563' }}>Correo: {orden.proveedor_email}</div>}
            {orden.proveedor_codigo_sector && (
              <div style={{ marginTop: '4px', fontWeight: '700', color: '#1e40af' }}>
                Código de proveedor: {orden.proveedor_codigo_sector}
              </div>
            )}
          </div>

          <div>
            <div style={{ marginBottom: '6px' }}>
              <strong>Persona Responsable:</strong>
              <div>{orden.proveedor_responsable || 'No asignada'}</div>
            </div>

            <div style={{ marginBottom: '6px' }}>
              <strong>Entregar en:</strong>
              <div>{orden.lugar_entrega || orden.cliente_direccion_entrega || 'No especificado'}</div>
            </div>

            <div style={{ marginBottom: '6px' }}>
              <strong>Fecha de entrega:</strong> <strong>{orden.fecha_entrega_limite || 'No definida'}</strong>
            </div>

            <div>
              <strong>Condiciones de Pago:</strong>
              <div style={{ color: '#b45309', fontWeight: '700' }}>{orden.condiciones_pago || 'No especificadas'}</div>
            </div>
          </div>
        </div>

        {/* TABLA DE MATERIALES */}
        <div style={{ marginBottom: '24px' }}>
          <div style={{ fontSize: '12px', fontWeight: '800', color: '#111827', marginBottom: '8px' }}>
            MATERIALES DE LA COMPRA ({orden.items?.length || 0})
          </div>

          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px', border: '1px solid #cbd5e1' }}>
            <thead>
              <tr style={{ background: '#f1f5f9', borderBottom: '2px solid #cbd5e1', textAlign: 'left' }}>
                <th style={{ padding: '8px', borderRight: '1px solid #cbd5e1', width: '50px' }}>Núm.</th>
                <th style={{ padding: '8px', borderRight: '1px solid #cbd5e1', width: '90px' }}>Código</th>
                <th style={{ padding: '8px', borderRight: '1px solid #cbd5e1' }}>Descripción del Material y Detalles</th>
                <th style={{ padding: '8px', borderRight: '1px solid #cbd5e1', textAlign: 'right', width: '70px' }}>Cant.</th>
                <th style={{ padding: '8px', borderRight: '1px solid #cbd5e1', width: '50px' }}>Unidad</th>
                <th style={{ padding: '8px', borderRight: '1px solid #cbd5e1', textAlign: 'right', width: '90px' }}>Precio Unit.</th>
                <th style={{ padding: '8px', textAlign: 'right', width: '100px' }}>Total</th>
              </tr>
            </thead>
            <tbody>
              {(!orden.items || orden.items.length === 0) ? (
                <tr>
                  <td colSpan="7" style={{ padding: '16px', textAlign: 'center', color: '#64748b' }}>
                    No se detectaron líneas de material en las fotos. Puedes editar la orden para agregarlas.
                  </td>
                </tr>
              ) : (
                orden.items.map((it, idx) => (
                  <tr key={idx} style={{ borderBottom: '1px solid #e2e8f0', verticalAlign: 'top' }}>
                    <td style={{ padding: '8px', borderRight: '1px solid #cbd5e1', fontWeight: '800' }}>
                      {it.posicion}
                    </td>
                    <td style={{ padding: '8px', borderRight: '1px solid #cbd5e1', color: '#4b5563' }}>
                      {it.codigo_material_cliente || it.codigo_mamusa || 'S/C'}
                    </td>
                    <td style={{ padding: '8px', borderRight: '1px solid #cbd5e1' }}>
                      <div style={{ fontWeight: '800', color: '#111827' }}>
                        {it.denominacion}
                      </div>

                      <div style={{ background: '#f8fafc', padding: '6px 8px', borderRadius: '4px', marginTop: '6px', fontSize: '10px', color: '#475569', lineHeight: '1.4' }}>
                        {Array.isArray(it.equivalencias) && it.equivalencias.length > 0 ? (
                          it.equivalencias.map((eq, eIdx) => (
                            <div key={eIdx}>
                              • Fabricante {eIdx + 1}: <strong>{eq.fabricante || 'No indicado'}</strong>
                              {eq.nombre_eq_fab ? ` | Modelo: ${eq.nombre_eq_fab}` : ''}
                              {' '}| Código de parte: <strong>{eq.num_parte || 'No indicado'}</strong>
                              {eq.espesor ? ` | Espesor: ${eq.espesor}` : ''}
                            </div>
                          ))
                        ) : (
                          <>
                            <div>• Fabricante 1: <strong>{it.fabricante1 || 'No indicado'}</strong>{it.nombre_eq_fab1 ? ` | Modelo: ${it.nombre_eq_fab1}` : ''} | Código de parte: <strong>{it.num_parte1 || it.codigo_mamusa || 'No indicado'}</strong></div>
                            {it.fabricante2 && (
                              <div>• Fabricante 2 (Alternativo): {it.fabricante2}{it.nombre_eq_fab2 ? ` | Modelo: ${it.nombre_eq_fab2}` : ''} | Código de parte: {it.num_parte2}</div>
                            )}
                          </>
                        )}
                        {(it.espesor || it.ancho || it.largo || it.diametro || it.tipo_empacadura) && (
                          <div>• Medidas: {it.tipo_empacadura ? `Tipo: ${it.tipo_empacadura} | ` : ''}Espesor: {it.espesor || 'N/A'} | Ancho: {it.ancho || 'N/A'} | Largo: {it.largo || 'N/A'} {it.diametro ? `| Diámetro: ${it.diametro}` : ''}</div>
                        )}
                        {(it.temperatura || it.presion) && (
                          <div>• Capacidad: Temperatura: {it.temperatura || 'N/A'} | Presión: {it.presion || 'N/A'}</div>
                        )}
                        {it.material && (
                          <div>• Material de fabricación: {it.material}</div>
                        )}
                        {it.especificaciones_tecnicas && (
                          <div style={{ marginTop: '4px', whiteSpace: 'pre-line', color: '#64748b' }}>• Otros detalles: {it.especificaciones_tecnicas}</div>
                        )}
                      </div>
                    </td>
                    <td style={{ padding: '8px', borderRight: '1px solid #cbd5e1', textAlign: 'right', fontWeight: '800' }}>
                      {it.cantidad}
                    </td>
                    <td style={{ padding: '8px', borderRight: '1px solid #cbd5e1' }}>
                      {it.unidad}
                    </td>
                    <td style={{ padding: '8px', borderRight: '1px solid #cbd5e1', textAlign: 'right' }}>
                      {Number(it.precio_unitario || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })}
                    </td>
                    <td style={{ padding: '8px', textAlign: 'right', fontWeight: '800', color: '#059669' }}>
                      {Number(it.total_linea || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* TOTALES FINANCIEROS */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '24px' }}>
          <div style={{ width: '280px', border: '1px solid #cbd5e1', borderRadius: '4px', overflow: 'hidden', fontSize: '11px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 12px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc' }}>
              <span>Subtotal:</span>
              <span style={{ fontWeight: '700' }}>{Number(orden.subtotal || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })} {orden.moneda}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 12px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc' }}>
              <span>IVA ({orden.alicuota_iva}%):</span>
              <span style={{ fontWeight: '700' }}>{Number(orden.monto_iva || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })} {orden.moneda}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 12px', background: '#e2e8f0', fontWeight: '900', fontSize: '13px', color: '#0f172a' }}>
              <span>TOTAL GENERAL:</span>
              <span>{Number(orden.monto_total || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })} {orden.moneda}</span>
            </div>
          </div>
        </div>

        {/* SECCIÓN DE FIRMAS */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', borderTop: '1px solid #cbd5e1', paddingTop: '16px', fontSize: '11px' }}>
          <div style={{ border: '1px solid #cbd5e1', borderRadius: '4px', padding: '12px', minHeight: '80px', position: 'relative' }}>
            <div style={{ fontWeight: '700', color: '#475569' }}>Aprobado por (Cliente):</div>
            <div style={{ marginTop: '14px', fontStyle: 'italic', color: '#1e3a8a', fontSize: '14px', fontWeight: '700' }}>
              {orden.aprobado_por ? `✍️ ${orden.aprobado_por}` : '______________________'}
            </div>
            <div style={{ fontSize: '10px', color: '#64748b', marginTop: '4px' }}>
              Fecha de aprobación: {orden.fecha_aprobacion || 'Sin fecha registrada'}
            </div>
          </div>

          <div style={{ border: '1px solid #cbd5e1', borderRadius: '4px', padding: '12px', minHeight: '80px' }}>
            <div style={{ fontWeight: '700', color: '#475569' }}>Recibido por (Proveedor):</div>
            <div style={{ marginTop: '14px', fontStyle: 'italic', color: '#1e3a8a', fontSize: '14px', fontWeight: '700' }}>
              {orden.recibido_por ? `✍️ ${orden.recibido_por}` : '______________________'}
            </div>
            <div style={{ fontSize: '10px', color: '#64748b', marginTop: '4px' }}>
              Fecha de recepción: {orden.fecha_recepcion || 'Pendiente de firma'}
            </div>
          </div>
        </div>

        {/* HISTORIAL DE ENTREGAS Y NOTAS */}
        {(orden.entregas?.length > 0 || orden.notas_manuscritas || orden.observaciones) && (
          <div style={{ marginTop: '20px', borderTop: '1px solid #cbd5e1', paddingTop: '14px', fontSize: '11px' }}>
            {(orden.entregas?.length > 0 || orden.notas_manuscritas) && (
              <div style={{ fontWeight: '800', color: '#111827', marginBottom: '6px' }}>
                Entregas Realizadas y Notas Escritas a Mano:
              </div>
            )}

            {orden.notas_manuscritas && (
              <div style={{ background: '#fffbeb', border: '1px solid #fef3c7', padding: '8px 12px', borderRadius: '4px', color: '#92400e', marginBottom: '10px' }}>
                <strong>Notas escritas a mano:</strong> {orden.notas_manuscritas}
              </div>
            )}

            {orden.observaciones && (
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', padding: '8px 12px', borderRadius: '4px', color: '#475569', marginBottom: '10px', whiteSpace: 'pre-line', fontSize: '10px' }}>
                <strong>Observaciones / Cláusulas:</strong> {orden.observaciones}
              </div>
            )}

            {orden.entregas?.length > 0 && (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10px', marginTop: '6px' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #cbd5e1', textAlign: 'left' }}>
                    <th style={{ padding: '6px' }}>Fecha</th>
                    <th style={{ padding: '6px' }}>Factura / N/E</th>
                    <th style={{ padding: '6px', textAlign: 'right' }}>Cantidad Entregada</th>
                    <th style={{ padding: '6px' }}>Observaciones</th>
                  </tr>
                </thead>
                <tbody>
                  {orden.entregas.map((en, i) => (
                    <tr key={i} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '6px' }}>{en.fecha_entrega}</td>
                      <td style={{ padding: '6px', fontWeight: '700' }}>{en.numero_factura || 'S/N'}</td>
                      <td style={{ padding: '6px', textAlign: 'right', fontWeight: '800', color: '#047857' }}>{en.cantidad_entregada}</td>
                      <td style={{ padding: '6px', color: '#64748b' }}>{en.observaciones}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Pie de página */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '20px', paddingTop: '10px', borderTop: '1px solid #e2e8f0', fontSize: '9px', color: '#94a3b8' }}>
          <div>Código del formato: <strong>{orden.codigo_formulario || 'No indicado'}</strong></div>
          <div>PÁGINA {orden.pagina_actual || 1} DE {orden.paginas_totales || listaImagenes.length || 1}</div>
        </div>

      </div>
    </div>
  );

  if (esModal) {
    return (
      <div
        className="orden-modal-backdrop"
        onClick={(e) => {
          if (e.target === e.currentTarget && onClose) onClose();
        }}
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(15, 23, 42, 0.65)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px',
          zIndex: 1100
        }}
      >
        {contenido}
      </div>
    );
  }

  return contenido;
}
