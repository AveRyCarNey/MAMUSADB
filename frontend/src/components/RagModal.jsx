import React, { useState } from 'react';
import { X, Sparkles, Search, FileText, ExternalLink, Download, CheckCircle, Database } from 'lucide-react';

export default function RagModal({ isOpen, onClose }) {
  const [query, setQuery] = useState('');
  const [cargando, setCargando] = useState(false);
  const [resultado, setResultado] = useState(null);

  const consultasRapidas = [
    'Pedidos de juntas espirometálicas para Orinoco Iron 2016',
    'Entregas parciales y notas manuscritas en comprobantes',
    'Comprobantes con IVA al 7% de Ferroven o Fibranova',
    'Pedidos de discos de freno MM-6822 para Carbonorca'
  ];

  const ejecutarBusqueda = async (textoABuscar) => {
    const q = textoABuscar || query;
    if (!q.trim()) return;

    try {
      setCargando(true);
      const res = await fetch('/api/rag/buscar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q })
      });
      const data = await res.json();
      if (data.success) {
        setResultado(data);
      }
    } catch (err) {
      console.error('Error en búsqueda RAG:', err);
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
        width: '90%',
        maxWidth: '850px',
        maxHeight: '85vh',
        borderRadius: '8px',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)'
      }}>
        {/* Header Modal */}
        <div style={{
          padding: '14px 20px',
          background: 'linear-gradient(135deg, #107c41 0%, #0b5c30 100%)',
          color: '#ffffff',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Sparkles size={20} color="#86efac" />
            <div>
              <div style={{ fontWeight: '700', fontSize: '15px' }}>
                Asistente RAG — Archivo Histórico MAMUSA Guayana
              </div>
              <div style={{ fontSize: '11px', color: '#bbf7d0' }}>
                Búsqueda Semántica sobre Documentos Físicos Escaneados y Extracciones de Gemini
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#ffffff',
              cursor: 'pointer',
              padding: '6px',
              borderRadius: '4px'
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Modal Body */}
        <div style={{ padding: '20px', overflowY: 'auto', flex: 1 }}>
          
          {/* Search Box */}
          <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
            <input
              type="text"
              placeholder="Pregunta o busca en los expedientes de la sucursal..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && ejecutarBusqueda()}
              style={{
                flex: 1,
                padding: '10px 14px',
                fontSize: '13px',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                outline: 'none'
              }}
            />
            <button
              onClick={() => ejecutarBusqueda()}
              disabled={cargando}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                background: '#107c41',
                color: '#ffffff',
                border: 'none',
                padding: '10px 18px',
                borderRadius: '6px',
                fontWeight: '600',
                cursor: 'pointer'
              }}
            >
              <Search size={16} />
              <span>{cargando ? 'Buscando...' : 'Consultar'}</span>
            </button>
          </div>

          {/* Quick Suggestions */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '20px' }}>
            <span style={{ fontSize: '11px', color: '#64748b', alignSelf: 'center', marginRight: '4px' }}>
              Ejemplos:
            </span>
            {consultasRapidas.map((cq, idx) => (
              <button
                key={idx}
                onClick={() => {
                  setQuery(cq);
                  ejecutarBusqueda(cq);
                }}
                style={{
                  fontSize: '11px',
                  background: '#f1f5f9',
                  border: '1px solid #e2e8f0',
                  color: '#334155',
                  padding: '4px 10px',
                  borderRadius: '12px',
                  cursor: 'pointer'
                }}
              >
                {cq}
              </button>
            ))}
          </div>

          {/* Results Area */}
          {resultado && (
            <div>
              {/* AI Synthesized Answer */}
              <div style={{
                background: '#f0fdf4',
                border: '1px solid #bbf7d0',
                borderRadius: '6px',
                padding: '16px',
                marginBottom: '20px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px', color: '#166534', fontWeight: '700', fontSize: '13px' }}>
                  <Sparkles size={16} color="#16a34a" />
                  <span>Respuesta del Asistente RAG:</span>
                </div>
                <div style={{ fontSize: '13px', color: '#1f2937', lineHeight: '1.6', whiteSpace: 'pre-wrap' }}>
                  {resultado.respuesta_rag}
                </div>
              </div>

              {/* Verified Origin Sources (PDF chunks & pages) */}
              {resultado.fuentes_documentos && resultado.fuentes_documentos.length > 0 && (
                <div>
                  <div style={{ fontWeight: '700', fontSize: '12px', color: '#475569', marginBottom: '10px', textTransform: 'uppercase' }}>
                    Documentos Físicos de Origen Citados ({resultado.fuentes_documentos.length})
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {resultado.fuentes_documentos.map((fuente, fIdx) => (
                      <div
                        key={fIdx}
                        style={{
                          background: '#ffffff',
                          border: '1px solid #e2e8f0',
                          borderRadius: '6px',
                          padding: '12px',
                          boxShadow: '0 1px 2px rgba(0,0,0,0.03)'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <FileText size={16} color="#dc2626" />
                            <span style={{ fontWeight: '700', fontSize: '12px', color: '#1e293b' }}>
                              {fuente.nombre_archivo} — Página {fuente.numero_pagina ?? '—'}
                            </span>
                          </div>
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <a
                              href={fuente.url_descarga}
                              download
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '4px',
                                fontSize: '11px',
                                background: '#f8fafc',
                                border: '1px solid #cbd5e1',
                                color: '#334155',
                                padding: '3px 8px',
                                borderRadius: '4px',
                                textDecoration: 'none',
                                fontWeight: '600'
                              }}
                            >
                              <Download size={12} />
                              <span>Descargar</span>
                            </a>
                          </div>
                        </div>

                        <div style={{ fontSize: '11px', color: '#64748b', background: '#f8fafc', padding: '8px', borderRadius: '4px', whiteSpace: 'pre-wrap', fontFamily: 'monospace' }}>
                          {fuente.contenido}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

        </div>
      </div>
    </div>
  );
}

