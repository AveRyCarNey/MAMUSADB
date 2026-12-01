import React, { useState, useEffect } from 'react';
import { X, Download, Eye, FileText, CheckCircle2, Folder, ExternalLink } from 'lucide-react';

export default function DocumentModal({ isOpen, onClose, selectedItem }) {
  const [documentos, setDocumentos] = useState([]);
  const [docActivo, setDocActivo] = useState(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    if (isOpen) {
      cargarDocumentos();
    }
  }, [isOpen, selectedItem]);

  const cargarDocumentos = async () => {
    try {
      setCargando(true);
      const res = await fetch("/api/documentos" + (selectedItem?.tomo_id ? "?tomoId=" + selectedItem.tomo_id : (selectedItem?.cliente_id ? "?clienteId=" + selectedItem.cliente_id : "")));
      const data = await res.json();
      if (data.success) {
        setDocumentos(data.data);
        if (selectedItem && ((selectedItem.documento_origen_id || selectedItem.tomo_id) || selectedItem.tomo_id)) {
          const match = data.data.find(d => d.id === ((selectedItem.documento_origen_id || selectedItem.tomo_id) || selectedItem.tomo_id));
          setDocActivo(match || data.data[0]);
        } else if (data.data.length > 0) {
          setDocActivo(data.data[0]);
        }
      }
    } catch (err) {
      console.error('Error al cargar documentos:', err);
    } finally {
      setCargando(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      background: 'rgba(0, 0, 0, 0.65)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 100,
      backdropFilter: 'blur(3px)'
    }}>
      <div style={{
        background: '#ffffff',
        width: '92%',
        maxWidth: '1200px',
        height: '88vh',
        borderRadius: '8px',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)'
      }}>
        {/* Header Modal */}
        <div style={{
          padding: '14px 20px',
          background: '#1e293b',
          color: '#ffffff',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <FileText size={20} color="#38bdf8" />
            <div>
              <div style={{ fontWeight: '700', fontSize: '15px' }}>
                Archivo Digital de Documentos Físicos — Sucursal Guayana
              </div>
              <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                Visualización y Descarga de Comprobantes, Órdenes de Compra y Facturas Digitalizadas
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#94a3b8',
              cursor: 'pointer',
              padding: '6px',
              borderRadius: '4px'
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Modal Body */}
        <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
          
          {/* Left: Document List & Physical Binder details */}
          <div style={{
            width: '340px',
            borderRight: '1px solid #e2e8f0',
            background: '#f8fafc',
            display: 'flex',
            flexDirection: 'column',
            overflowY: 'auto'
          }}>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid #e2e8f0', fontWeight: '700', fontSize: '12px', color: '#475569', textTransform: 'uppercase' }}>
              Documentos Digitalizados ({documentos.length})
            </div>

            <div style={{ padding: '8px' }}>
              {documentos.map(doc => {
                const isSelected = docActivo && docActivo.id === doc.id;
                return (
                  <div
                    key={doc.id}
                    onClick={() => setDocActivo(doc)}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '6px',
                      cursor: 'pointer',
                      marginBottom: '6px',
                      background: isSelected ? '#e0f2fe' : '#ffffff',
                      border: isSelected ? '1px solid #7dd3fc' : '1px solid #e2e8f0',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                      <FileText size={16} color={isSelected ? '#0284c7' : '#64748b'} />
                      <span style={{ fontSize: '12px', fontWeight: '700', color: isSelected ? '#0369a1' : '#1e293b' }}>
                        {doc.nombre_archivo}
                      </span>
                    </div>

                    <div style={{ fontSize: '11px', color: '#64748b', marginLeft: '24px' }}>
                      <div>Archivador: <strong>{doc.archivador_codigo || 'ARC-001'}</strong> ({doc.estante || 'Estante 1'})</div>
                      <div>Páginas: {doc.total_paginas} | Tamaño: {(doc.tamano_bytes / 1024 / 1024).toFixed(1)} MB</div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Selected Document Details Box */}
            {docActivo && (
              <div style={{ margin: 'auto 12px 12px 12px', padding: '12px', background: '#f1f5f9', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
                <div style={{ fontWeight: '700', fontSize: '12px', color: '#1e293b', marginBottom: '6px' }}>
                  Ubicación en Archivo Físico:
                </div>
                <div style={{ fontSize: '11px', color: '#475569', lineHeight: '1.5' }}>
                  <div><strong>Código:</strong> {docActivo.archivador_codigo}</div>
                  <div><strong>Rótulo:</strong> {docActivo.archivador_rotulo}</div>
                  <div><strong>Ubicación:</strong> {docActivo.estante}, {docActivo.nivel}</div>
                </div>

                <div style={{ marginTop: '10px', display: 'flex', gap: '8px' }}>
                  <a
                    href={`/api/documentos/${docActivo.id}/descargar`}
                    download
                    style={{
                      flex: 1,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      background: '#107c41',
                      color: '#ffffff',
                      textDecoration: 'none',
                      padding: '7px',
                      borderRadius: '4px',
                      fontSize: '11px',
                      fontWeight: '600'
                    }}
                  >
                    <Download size={14} />
                    <span>Descargar PDF</span>
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* Right: PDF Viewer iframe / preview */}
          <div style={{ flex: 1, background: '#525659', display: 'flex', flexDirection: 'column' }}>
            {docActivo ? (
              <iframe
                title="Visor PDF"
                src={`/api/documentos/${docActivo.id}/preview`}
                style={{ width: '100%', height: '100%', border: 'none' }}
              />
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#ffffff' }}>
                Seleccione un documento para visualizar
              </div>
            )}
          </div>

        </div>
      </div>
    </div>
  );
}

