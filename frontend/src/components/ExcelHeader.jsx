import React from 'react';
import { Search, FileText, Download, Sparkles, Database, Building2 } from 'lucide-react';

export default function ExcelHeader({ onOpenRag, onOpenDocs, clienteActual, totalRegistros }) {
  return (
    <div style={{ background: '#ffffff', borderBottom: '1px solid #d1d5db', padding: '12px 24px', boxShadow: '0 2px 4px rgba(0,0,0,0.04)' }}>
      {/* Top Banner with MAMUSA Logo, Title, and 65 Years Badge */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        
        {/* Left: Brand Logo & Branch Info */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '18px' }}>
          <div style={{ border: '2px solid #b91c1c', borderRadius: '4px', padding: '4px 14px', background: '#fff' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '2px' }}>
              <span style={{ fontSize: '26px', fontWeight: '900', color: '#dc2626', letterSpacing: '-0.5px' }}>
                MAMUSA
              </span>
              <span style={{ fontSize: '11px', fontWeight: 'bold', color: '#dc2626' }}>®</span>
            </div>
            <div style={{ fontSize: '9px', fontWeight: '800', color: '#111827', letterSpacing: '1px', marginTop: '-3px' }}>
              INDUSTRIAL, S.A.
            </div>
          </div>

          <div style={{ borderLeft: '2px solid #e5e7eb', paddingLeft: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Building2 size={16} color="#059669" />
              <span style={{ fontSize: '13px', fontWeight: '700', color: '#111827' }}>
                Sucursal Guayana — Puerto Ordaz
              </span>
              <span style={{ fontSize: '11px', background: '#ecfdf5', color: '#047857', padding: '2px 8px', borderRadius: '12px', fontWeight: '600', border: '1px solid #a7f3d0' }}>
                Sistema Digital RAG
              </span>
            </div>
            <div style={{ fontSize: '11px', color: '#6b7280', marginTop: '2px' }}>
              Base de Datos Histórica • Control de Pedidos y Despachos • Trazabilidad Digital
            </div>
          </div>
        </div>

        {/* Right: Actions & 65 Años Anniversary Seal */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          
          {/* Action Buttons */}
          <button
            onClick={onOpenRag}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              background: 'linear-gradient(135deg, #107c41 0%, #0b5c30 100%)',
              color: '#ffffff',
              border: 'none',
              padding: '8px 14px',
              borderRadius: '6px',
              fontSize: '12px',
              fontWeight: '600',
              cursor: 'pointer',
              boxShadow: '0 2px 4px rgba(16,124,65,0.2)'
            }}
          >
            <Sparkles size={15} />
            <span>Consultar con RAG IA</span>
          </button>

          <button
            onClick={onOpenDocs}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              background: '#ffffff',
              color: '#374151',
              border: '1px solid #d1d5db',
              padding: '8px 14px',
              borderRadius: '6px',
              fontSize: '12px',
              fontWeight: '600',
              cursor: 'pointer'
            }}
          >
            <FileText size={15} color="#dc2626" />
            <span>Archivos Origen (PDF)</span>
          </button>

          {/* 65 Años Badge matching photo */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '68px',
            height: '68px',
            borderRadius: '50%',
            border: '3px solid #1e40af',
            background: 'radial-gradient(circle, #ffffff 60%, #eff6ff 100%)',
            textAlign: 'center',
            flexDirection: 'column',
            boxShadow: '0 2px 6px rgba(30,64,175,0.15)'
          }}>
            <span style={{ fontSize: '20px', fontWeight: '900', color: '#1e3a8a', lineHeight: '1' }}>
              65
            </span>
            <span style={{ fontSize: '9px', fontWeight: '700', fontStyle: 'italic', color: '#dc2626', lineHeight: '1' }}>
              Años
            </span>
            <span style={{ fontSize: '7px', fontWeight: '800', color: '#1e40af', letterSpacing: '0.5px' }}>
              MAMUSA
            </span>
          </div>

        </div>

      </div>
    </div>
  );
}

