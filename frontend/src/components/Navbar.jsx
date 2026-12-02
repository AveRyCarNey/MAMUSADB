import React from 'react';
import { LayoutDashboard, ShoppingBag, Building2, FolderArchive } from 'lucide-react';

export default function Navbar({ moduloActivo, setModuloActivo }) {
  const modulos = [
    { id: 'resumen', label: 'Resumen General', icon: LayoutDashboard },
    { id: 'ordenes', label: 'Órdenes de Compra', icon: ShoppingBag },
    { id: 'tomos', label: 'Tomos y Carga Masiva', icon: FolderArchive },
  ];

  return (
    <header style={{ background: '#ffffff', borderBottom: '1px solid #d1d5db', boxShadow: '0 2px 4px rgba(0,0,0,0.04)' }}>
      {/* Top Bar with MAMUSA Brand and 65 Years badge */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 24px', borderBottom: '1px solid #f3f4f6' }}>
        
        {/* Brand */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div style={{ border: '2px solid #b91c1c', borderRadius: '4px', padding: '3px 12px', background: '#fff' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '2px' }}>
              <span style={{ fontSize: '24px', fontWeight: '900', color: '#dc2626', letterSpacing: '-0.5px' }}>
                MAMUSA
              </span>
              <span style={{ fontSize: '10px', fontWeight: 'bold', color: '#dc2626' }}>®</span>
            </div>
            <div style={{ fontSize: '8px', fontWeight: '800', color: '#111827', letterSpacing: '1px', marginTop: '-3px' }}>
              INDUSTRIAL, S.A.
            </div>
          </div>

          <div style={{ borderLeft: '2px solid #e5e7eb', paddingLeft: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Building2 size={15} color="#059669" />
              <span style={{ fontSize: '13px', fontWeight: '700', color: '#111827' }}>
                Sucursal Guayana — Puerto Ordaz
              </span>
              <span style={{ fontSize: '10px', background: '#ecfdf5', color: '#047857', padding: '2px 7px', borderRadius: '10px', fontWeight: '600', border: '1px solid #a7f3d0' }}>
                Módulo de Órdenes de Compra
              </span>
            </div>
            <div style={{ fontSize: '11px', color: '#6b7280', marginTop: '2px' }}>
              Control Integral de Órdenes de Compra • Proveedores • Clientes • Despachos Industriales
            </div>
          </div>
        </div>

        {/* Right side: 65 Años Anniversary Badge */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '54px',
            height: '54px',
            borderRadius: '50%',
            border: '2px solid #1e40af',
            background: 'radial-gradient(circle, #ffffff 60%, #eff6ff 100%)',
            textAlign: 'center',
            flexDirection: 'column',
            boxShadow: '0 2px 4px rgba(30,64,175,0.1)'
          }}>
            <span style={{ fontSize: '16px', fontWeight: '900', color: '#1e3a8a', lineHeight: '1' }}>
              65
            </span>
            <span style={{ fontSize: '8px', fontWeight: '700', fontStyle: 'italic', color: '#dc2626', lineHeight: '1' }}>
              Años
            </span>
            <span style={{ fontSize: '6px', fontWeight: '800', color: '#1e40af', letterSpacing: '0.5px' }}>
              MAMUSA
            </span>
          </div>
        </div>

      </div>

      {/* Navigation Tabs (Dashboard & Órdenes de Compra CRUD) */}
      <nav style={{ display: 'flex', gap: '4px', padding: '0 24px', background: '#f9fafb' }}>
        {modulos.map(m => {
          const Icon = m.icon;
          const isActive = moduloActivo === m.id;
          return (
            <button
              key={m.id}
              onClick={() => setModuloActivo(m.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '12px 20px',
                fontSize: '13px',
                fontWeight: isActive ? '800' : '600',
                color: isActive ? '#dc2626' : '#4b5563',
                background: isActive ? '#ffffff' : 'transparent',
                border: 'none',
                borderBottom: isActive ? '3px solid #dc2626' : '3px solid transparent',
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
            >
              <Icon size={16} color={isActive ? '#dc2626' : '#6b7280'} />
              <span>{m.label}</span>
            </button>
          );
        })}
      </nav>
    </header>
  );
}
