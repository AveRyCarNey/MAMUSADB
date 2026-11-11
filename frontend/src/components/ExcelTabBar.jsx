import React from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';

export default function ExcelTabBar({ clientes, clienteActivo, onSelectCliente }) {
  return (
    <div style={{
      position: 'fixed',
      bottom: 0,
      left: 0,
      right: 0,
      background: '#f3f4f6',
      borderTop: '1px solid #d1d5db',
      display: 'flex',
      alignItems: 'center',
      padding: '4px 8px 4px 8px',
      zIndex: 40,
      height: '42px',
      boxShadow: '0 -2px 6px rgba(0,0,0,0.05)'
    }}>
      {/* Scroll controls */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '2px', marginRight: '8px' }}>
        <button style={{ border: 'none', background: 'transparent', padding: '4px', cursor: 'pointer', borderRadius: '3px' }}>
          <ChevronLeft size={16} color="#6b7280" />
        </button>
        <button style={{ border: 'none', background: 'transparent', padding: '4px', cursor: 'pointer', borderRadius: '3px' }}>
          <ChevronRight size={16} color="#6b7280" />
        </button>
      </div>

      {/* Sheet Tabs */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '4px',
        overflowX: 'auto',
        flex: 1,
        scrollbarWidth: 'none'
      }}>
        {clientes.map((c) => {
          const isActive = clienteActivo && clienteActivo.id === c.id;
          return (
            <button
              key={c.id}
              onClick={() => onSelectCliente(c)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 14px',
                fontSize: '11px',
                fontWeight: isActive ? '700' : '600',
                color: isActive ? '#065f46' : '#374151',
                background: isActive ? '#ffffff' : '#e5e7eb',
                border: isActive ? '1px solid #cbd5e1' : '1px solid #d1d5db',
                borderTop: isActive ? '3px solid #107c41' : '1px solid #d1d5db',
                borderBottom: isActive ? 'none' : '1px solid #d1d5db',
                borderRadius: '4px 4px 0 0',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                transition: 'all 0.1s ease',
                height: '34px'
              }}
            >
              <span>{c.alias_pestana}</span>
              {c.total_articulos_historicos > 0 && (
                <span style={{
                  fontSize: '9px',
                  background: isActive ? '#d1fae5' : '#d1d5db',
                  color: isActive ? '#065f46' : '#4b5563',
                  padding: '1px 5px',
                  borderRadius: '10px'
                }}>
                  {c.total_articulos_historicos}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Ready indicator */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingLeft: '12px', borderLeft: '1px solid #d1d5db', fontSize: '11px', color: '#6b7280' }}>
        <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#10b981' }}></span>
        <span>LISTO</span>
      </div>
    </div>
  );
}

