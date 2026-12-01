import React, { useState, useEffect } from 'react';
import { UploadCloud, FileText, CheckCircle2, ScanLine, Table, Clock, AlertCircle } from 'lucide-react';

export default function DigitalizarOcrModulo() {
  const [archivos, setArchivos] = useState([]);
  const [tomoTitulo, setTomoTitulo] = useState('Pedidos Pendientes por Despachar');
  const [tomoAno, setTomoAno] = useState('2018');
  const [clienteNombre, setClienteNombre] = useState('');
  const [procesando, setProcesando] = useState(false);
  const [resultadoOcr, setResultadoOcr] = useState(null);
  const [historialOcr, setHistorialOcr] = useState([]);

  useEffect(() => {
    cargarHistorial();
  }, []);

  const cargarHistorial = async () => {
    try {
      const res = await fetch('/api/ocr/historial');
      const data = await res.json();
      if (data.success) setHistorialOcr(data.data);
    } catch (err) {
      console.error(err);
    }
  };

  const handleSubirYOcr = async (e) => {
    e.preventDefault();
    if (!archivos.length) {
      alert('Por favor seleccione un archivo PDF o imagen escaneada');
      return;
    }

    const formData = new FormData();
    archivos.forEach(f => formData.append('archivos', f));
    formData.append('tomoTitulo', tomoTitulo);
    formData.append('tomoAno', tomoAno);
    formData.append('clienteNombre', clienteNombre);

    try {
      setProcesando(true);
      const res = await fetch('/api/digitalizar/upload', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (data.success) {
        setResultadoOcr(data.data);
        setArchivos([]);
        cargarHistorial();
      } else {
        alert('Error: ' + data.message);
      }
    } catch (err) {
      console.error(err);
      alert('Error al procesar el archivo');
    } finally {
      setProcesando(false);
    }
  };

  return (
    <div style={{ padding: '24px', maxWidth: '1300px', margin: '0 auto' }}>
      
      {/* Upload & Form Section */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '24px' }}>
        
        {/* Upload Form */}
        <div style={{ background: '#ffffff', borderRadius: '8px', padding: '20px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
            <ScanLine size={18} color="#107c41" />
            <h3 style={{ fontSize: '14px', fontWeight: '700', color: '#111827' }}>
              Cargar y Digitalizar Nuevo Documento Físico (OCR)
            </h3>
          </div>

          <form onSubmit={handleSubirYOcr}>
            <div style={{ marginBottom: '12px' }}>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                Título del Tomo / Archivador:
              </label>
              <input
                type="text"
                value={tomoTitulo}
                onChange={(e) => setTomoTitulo(e.target.value)}
                placeholder="Ej: Pedidos Pendientes por Despachar"
                style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box' }}
                required
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                  Año del Tomo:
                </label>
                <input
                  type="number"
                  value={tomoAno}
                  onChange={(e) => setTomoAno(e.target.value)}
                  placeholder="2018"
                  style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box' }}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: '#374151', marginBottom: '4px' }}>
                  Cliente / Empresa:
                </label>
                <input
                  type="text"
                  value={clienteNombre}
                  onChange={(e) => setClienteNombre(e.target.value)}
                  placeholder="Auto-detectar de la foto o escribir (ej. VENALUM, SIDOR)..."
                  style={{ width: '100%', padding: '7px 10px', fontSize: '12px', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box' }}
                  required
                />
              </div>
            </div>

            {/* Drop / Select File Box */}
            <div style={{ border: '2px dashed #cbd5e1', borderRadius: '6px', padding: '24px', textAlign: 'center', background: '#f8fafc', marginBottom: '14px', cursor: 'pointer' }}>
              <input
                type="file"
                id="file-upload"
                accept=".pdf,image/*"
                multiple onChange={(e) => setArchivos(Array.from(e.target.files || []))}
                style={{ display: 'none' }}
              />
              <label htmlFor="file-upload" style={{ cursor: 'pointer' }}>
                <UploadCloud size={32} color="#64748b" style={{ margin: '0 auto 6px auto' }} />
                <div style={{ fontSize: '12px', fontWeight: '600', color: '#1e293b' }}>
                  {archivos.length ? archivos.length + ' archivo(s): ' + archivos.map(f => f.name).join(', ') : 'Haz clic o arrastra un PDF / Escaneo aquí'}
                </div>
                <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '2px' }}>
                  Detecta caracteres, tablas de items y notas manuscritas
                </div>
              </label>
            </div>

            <button
              type="submit"
              disabled={procesando}
              style={{
                width: '100%',
                padding: '10px',
                background: procesando ? '#9ca3af' : '#107c41',
                color: '#ffffff',
                border: 'none',
                borderRadius: '6px',
                fontSize: '13px',
                fontWeight: '700',
                cursor: procesando ? 'not-allowed' : 'pointer'
              }}
            >
              {procesando ? 'Procesando OCR y Extrayendo Tablas...' : 'Digitalizar y Extraer con OCR'}
            </button>
          </form>
        </div>

        {/* Real-time OCR Results Card */}
        <div style={{ background: '#ffffff', borderRadius: '8px', padding: '20px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)', display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontWeight: '700', fontSize: '14px', color: '#111827', marginBottom: '14px' }}>
            Resultado de Extracción y Detección de Tablas
          </div>

          {resultadoOcr ? (
            <div style={{ flex: 1, overflowY: 'auto' }}>
              <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '6px', padding: '12px', marginBottom: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#15803d', fontWeight: '700', fontSize: '12px' }}>
                  <CheckCircle2 size={16} />
                  <span>Documento procesado exitosamente en Tomo: "{resultadoOcr.tomo_titulo}" ({resultadoOcr.ano})</span>
                </div>
                <div style={{ fontSize: '11px', color: '#166534', marginTop: '4px' }}>
                  Tipo Clasificado: <strong>{resultadoOcr.tipo_documento}</strong> | Caracteres Extraídos: <strong>{resultadoOcr.caracteres_extraidos}</strong>
                </div>
              </div>

              {/* Extracted Articles Table */}
              <div style={{ marginBottom: '12px' }}>
                <div style={{ fontWeight: '700', fontSize: '11px', color: '#475569', textTransform: 'uppercase', marginBottom: '6px' }}>
                  Tablas y Renglones Incorporados a la Base de Datos:
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px', border: '1px solid #e2e8f0' }}>
                  <thead>
                    <tr style={{ background: '#f1f5f9' }}>
                      <th style={{ padding: '6px', border: '1px solid #e2e8f0' }}>Código</th>
                      <th style={{ padding: '6px', border: '1px solid #e2e8f0' }}>Descripción</th>
                      <th style={{ padding: '6px', border: '1px solid #e2e8f0' }}>Cant.</th>
                      <th style={{ padding: '6px', border: '1px solid #e2e8f0' }}>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(resultadoOcr.articulos || resultadoOcr.comprobante_detalle?.items || []).map((art, idx) => (
                      <tr key={idx}>
                        <td style={{ padding: '6px', border: '1px solid #e2e8f0', fontFamily: 'monospace', fontWeight: '700' }}>{art.cod}</td>
                        <td style={{ padding: '6px', border: '1px solid #e2e8f0' }}>{art.desc}</td>
                        <td style={{ padding: '6px', border: '1px solid #e2e8f0', textAlign: 'right' }}>{art.cant} {art.uni}</td>
                        <td style={{ padding: '6px', border: '1px solid #e2e8f0', textAlign: 'right' }}>{Number(art.total).toLocaleString('es-VE')} Bs</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Character preview */}
              <div>
                <div style={{ fontWeight: '700', fontSize: '11px', color: '#475569', textTransform: 'uppercase', marginBottom: '4px' }}>
                  Texto Extraído (Vista Previa OCR):
                </div>
                <div style={{ background: '#f8fafc', padding: '8px', borderRadius: '4px', border: '1px solid #e2e8f0', fontSize: '11px', color: '#334155', whiteSpace: 'pre-wrap', maxHeight: '120px', overflowY: 'auto', fontFamily: 'monospace' }}>
                  {resultadoOcr.texto_resumen}
                </div>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1, color: '#9ca3af', fontSize: '12px', border: '1px dashed #e2e8f0', borderRadius: '6px' }}>
              Seleccione un archivo y presione "Digitalizar y Extraer" para ver los datos estructurados
            </div>
          )}
        </div>

      </div>

      {/* OCR Extraction History Table */}
      <div style={{ background: '#ffffff', borderRadius: '8px', padding: '20px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
        <h3 style={{ fontSize: '14px', fontWeight: '700', color: '#111827', marginBottom: '14px' }}>
          Historial de Digitalizaciones y OCR Procesados
        </h3>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
            <thead>
              <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #cbd5e1' }}>
                <th style={{ padding: '8px 10px', textAlign: 'left' }}>Archivo</th>
                <th style={{ padding: '8px 10px', textAlign: 'left' }}>Tomo Asignado</th>
                <th style={{ padding: '8px 10px', textAlign: 'center' }}>Año</th>
                <th style={{ padding: '8px 10px', textAlign: 'right' }}>Caracteres</th>
                <th style={{ padding: '8px 10px', textAlign: 'right' }}>Tablas</th>
                <th style={{ padding: '8px 10px', textAlign: 'center' }}>Estado</th>
                <th style={{ padding: '8px 10px', textAlign: 'center' }}>Fecha Registro</th>
              </tr>
            </thead>
            <tbody>
              {historialOcr.map((h, idx) => (
                <tr key={h.id || idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '8px 10px', fontWeight: '600', color: '#111827' }}>{h.nombre_archivo}</td>
                  <td style={{ padding: '8px 10px', color: '#4b5563' }}>{h.tomo_titulo || 'Pedidos Pendientes por Despachar'}</td>
                  <td style={{ padding: '8px 10px', textAlign: 'center', fontWeight: '700', color: '#1e40af' }}>{h.tomo_ano || 2018}</td>
                  <td style={{ padding: '8px 10px', textAlign: 'right', color: '#4b5563' }}>{h.caracteres_extraidos}</td>
                  <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: '600' }}>{h.tablas_detectadas}</td>
                  <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                    <span style={{ fontSize: '10px', fontWeight: '700', background: '#dcfce7', color: '#15803d', padding: '2px 6px', borderRadius: '10px' }}>
                      {h.estado}
                    </span>
                  </td>
                  <td style={{ padding: '8px 10px', textAlign: 'center', color: '#6b7280', fontSize: '11px' }}>{h.creado_en}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}




