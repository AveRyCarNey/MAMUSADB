import React, { useState, useEffect } from 'react';
import { FolderArchive, Download, Eye, FileText, CheckCircle2 } from 'lucide-react';

export default function TomosModulo() {
  const [tomos, setTomos] = useState([]);
  const [tomoActivo, setTomoActivo] = useState(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    fetch('/api/tomos')
      .then(r => r.json())
      .then(d => {
        if (d.success) {
          setTomos(d.data);
          if (d.data.length > 0) setTomoActivo(d.data[0]);
        }
      })
      .catch(console.error)
      .finally(() => setCargando(false));
  }, []);

  return (
    <div style={{ padding: '24px', maxWidth: '1400px', margin: '0 auto', display: 'flex', gap: '20px', height: 'calc(100vh - 120px)' }}>
      
      {/* Left List of Tomos */}
      <div style={{ width: '380px', display: 'flex', flexDirection: 'column', background: '#ffffff', borderRadius: '8px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
        
        <div style={{ padding: '14px 16px', borderBottom: '1px solid #e5e7eb', background: '#fafafa' }}>
          <div style={{ fontWeight: '700', fontSize: '13px', color: '#111827' }}>
            Tomos Físicos Digitalizados ({tomos.length})
          </div>
          <div style={{ fontSize: '11px', color: '#6b7280', marginTop: '2px' }}>
            Archivadores físicos escaneados en Guayana
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '8px' }}>
          {cargando ? (
            <div style={{ padding: '20px', textAlign: 'center', color: '#9ca3af' }}>Cargando tomos...</div>
          ) : (
            tomos.map(t => {
              const isSelected = tomoActivo && tomoActivo.id === t.id;
              return (
                <div
                  key={t.id}
                  onClick={() => setTomoActivo(t)}
                  style={{
                    padding: '12px',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    marginBottom: '8px',
                    background: isSelected ? '#ecfdf5' : '#ffffff',
                    border: isSelected ? '1px solid #10b981' : '1px solid #e5e7eb',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '4px' }}>
                    <span style={{ fontSize: '10px', fontWeight: '800', background: isSelected ? '#a7f3d0' : '#e2e8f0', color: '#065f46', padding: '2px 6px', borderRadius: '4px' }}>
                      {t.codigo_tomo}
                    </span>
                    <span style={{ fontSize: '11px', fontWeight: '800', color: '#1e40af' }}>
                      {t.ano}
                    </span>
                  </div>

                  <div style={{ fontWeight: '700', fontSize: '13px', color: '#111827' }}>
                    {t.titulo}
                  </div>

                  <div style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>
                    <div>Ubicación: <strong>{t.estante || 'Estante 1'}</strong>, {t.nivel || 'Nivel 2'}</div>
                    <div style={{ marginTop: '2px' }}>Archivo: {t.nombre_archivo_pdf || 'Sin archivo'}</div>
                  </div>
                </div>
              );
            })
          )}
        </div>

      </div>

      {/* Right: PDF Viewer iframe / preview */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: '#525659', borderRadius: '8px', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.1)' }}>
        
        {tomoActivo ? (
          <>
            <div style={{ background: '#1e293b', padding: '10px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#ffffff' }}>
              <div>
                <span style={{ fontWeight: '700', fontSize: '13px' }}>
                  {tomoActivo.titulo} — {tomoActivo.ano}
                </span>
                <span style={{ fontSize: '11px', color: '#94a3b8', marginLeft: '10px' }}>
                  ({tomoActivo.nombre_archivo_pdf})
                </span>
              </div>

              <a
                href={`/api/tomos/${tomoActivo.id}/descargar`}
                download
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: '#107c41',
                  color: '#ffffff',
                  textDecoration: 'none',
                  padding: '6px 12px',
                  borderRadius: '4px',
                  fontSize: '11px',
                  fontWeight: '600'
                }}
              >
                <Download size={13} />
                <span>Descargar PDF</span>
              </a>
            </div>

            {tomoActivo.existe_archivo === false && !tomoActivo.drive_file_id ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flex: 1, gap: '10px', color: '#e2e8f0', padding: '30px', textAlign: 'center' }}>
                <FileText size={40} color="#94a3b8" />
                <div style={{ fontSize: '13px', fontWeight: '700' }}>
                  El PDF de este tomo no está en la carpeta DOCUMENTOS/
                </div>
                <div style={{ fontSize: '11px', color: '#94a3b8', maxWidth: '420px' }}>
                  El registro existe en la base de datos, pero el archivo físico
                  «{tomoActivo.nombre_archivo_pdf || 'sin nombre'}» no se encontró
                  en disco ni en Google Drive. Escanéalo o corrige su ruta para poder visualizarlo.
                </div>
              </div>
            ) : (
              <iframe
                title="Visor Tomo PDF"
                src={`/api/tomos/${tomoActivo.id}/preview`}
                style={{ width: '100%', flex: 1, border: 'none' }}
              />
            )}
          </>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#ffffff' }}>
            Seleccione un tomo para visualizar su archivo PDF escaneado
          </div>
        )}

      </div>

    </div>
  );
}

