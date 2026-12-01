import React, { useState, useEffect } from 'react';
import { ShoppingBag, FileText, CheckCircle2, AlertCircle, Clock, Eye, Download, Building2, Calendar, DollarSign, Layers, Printer } from 'lucide-react';
import ComprobantePedidoView from './ComprobantePedidoView';

export default function PedidosModulo() {
  const [pedidos, setPedidos] = useState([]);
  const [pedidoDetalle, setPedidoDetalle] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [cargandoDetalle, setCargandoDetalle] = useState(false);
  const [filtroEstado, setFiltroEstado] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [vistaModo, setVistaModo] = useState('comprobante'); // 'comprobante' | 'tabla' | 'pdf'

  useEffect(() => {
    cargarPedidos();
  }, [filtroEstado]);

  const cargarPedidos = async () => {
    try {
      setCargando(true);
      let url = '/api/pedidos';
      if (filtroEstado) url += `?estado=${filtroEstado}`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.success) {
        setPedidos(data.data);
        if (data.data.length > 0 && !pedidoDetalle) {
          verDetalle(data.data[0].id);
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setCargando(false);
    }
  };

  const verDetalle = async (id) => {
    try {
      setCargandoDetalle(true);
      const res = await fetch(`/api/pedidos/${id}`);
      const data = await res.json();
      if (data.success) {
        setPedidoDetalle(data.data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setCargandoDetalle(false);
    }
  };

  const pedidosFiltrados = pedidos.filter(p => {
    if (!busqueda) return true;
    const q = busqueda.toLowerCase();
    return (
      p.cliente_nombre.toLowerCase().includes(q) ||
      (p.orden_compra_cliente && p.orden_compra_cliente.toLowerCase().includes(q)) ||
      (p.tomo_titulo && p.tomo_titulo.toLowerCase().includes(q)) ||
      p.codigo_cliente.toLowerCase().includes(q)
    );
  });

  const comprobantePrincipal = pedidoDetalle?.documentos?.find(d => d.tipo_documento === 'COMPROBANTE_PEDIDO') || pedidoDetalle?.documentos?.[0];

  return (
    <div style={{ padding: '24px', maxWidth: '1450px', margin: '0 auto', display: 'flex', gap: '20px', height: 'calc(100vh - 120px)' }}>
      
      {/* Left List of Pedidos */}
      <div style={{ width: '380px', display: 'flex', flexDirection: 'column', background: '#ffffff', borderRadius: '8px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
        
        {/* Search & Filter */}
        <div style={{ padding: '14px', borderBottom: '1px solid #e5e7eb', background: '#fafafa' }}>
          <div style={{ fontWeight: '700', fontSize: '13px', color: '#111827', marginBottom: '8px' }}>
            Expedientes de Pedido ({pedidosFiltrados.length})
          </div>

          <input
            type="text"
            placeholder="Buscar por cliente, O/C o Tomo..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            style={{ width: '100%', padding: '6px 10px', fontSize: '12px', border: '1px solid #cbd5e1', borderRadius: '4px', marginBottom: '8px', boxSizing: 'border-box' }}
          />

          <select
            value={filtroEstado}
            onChange={(e) => setFiltroEstado(e.target.value)}
            style={{ width: '100%', padding: '6px 10px', fontSize: '12px', border: '1px solid #cbd5e1', borderRadius: '4px', background: '#fff' }}
          >
            <option value="">Todos los Estados</option>
            <option value="PENDIENTE_DESPACHAR">Pendientes por Despachar</option>
            <option value="PARCIAL">Despacho Parcial</option>
            <option value="DESPACHADO">Despachados</option>
          </select>
        </div>

        {/* Scrollable list */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '8px' }}>
          {cargando ? (
            <div style={{ padding: '20px', textAlign: 'center', color: '#9ca3af' }}>Cargando expedientes...</div>
          ) : pedidosFiltrados.length === 0 ? (
            <div style={{ padding: '20px', textAlign: 'center', color: '#9ca3af' }}>No se encontraron expedientes</div>
          ) : (
            pedidosFiltrados.map(p => {
              const isSelected = pedidoDetalle && pedidoDetalle.pedido.id === p.id;
              const isPend = p.estado_despacho === 'PENDIENTE_DESPACHAR';
              const badgeBg = isPend ? '#fef3c7' : '#dcfce7';
              const badgeColor = isPend ? '#b45309' : '#15803d';

              return (
                <div
                  key={p.id}
                  onClick={() => verDetalle(p.id)}
                  style={{
                    padding: '12px',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    marginBottom: '8px',
                    background: isSelected ? '#eff6ff' : '#ffffff',
                    border: isSelected ? '1px solid #3b82f6' : '1px solid #e5e7eb',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '4px' }}>
                    <span style={{ fontSize: '10px', fontWeight: '800', background: '#e2e8f0', color: '#334155', padding: '2px 6px', borderRadius: '4px' }}>
                      {p.tomo_titulo} ({p.ano})
                    </span>
                    <span style={{ fontSize: '10px', fontWeight: '700', background: badgeBg, color: badgeColor, padding: '2px 6px', borderRadius: '4px' }}>
                      {p.estado_despacho.replace('_', ' ')}
                    </span>
                  </div>

                  <div style={{ fontWeight: '700', fontSize: '12px', color: '#111827' }}>
                    {p.cliente_nombre}
                  </div>

                  <div style={{ fontSize: '11px', color: '#64748b', marginTop: '4px', display: 'flex', justifyContent: 'space-between' }}>
                    <span>O/C: <strong>{p.orden_compra_cliente || 'S/O'}</strong></span>
                    <span>Total: <strong>{Number(p.monto_total || 0).toLocaleString('es-VE')} Bs</strong></span>
                  </div>
                </div>
              );
            })
          )}
        </div>

      </div>

      {/* Right Detail Panel */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: '#ffffff', borderRadius: '8px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)', overflowY: 'auto' }}>
        
        {cargandoDetalle ? (
          <div style={{ padding: '60px', textAlign: 'center', color: '#9ca3af' }}>Cargando expediente...</div>
        ) : !pedidoDetalle ? (
          <div style={{ padding: '60px', textAlign: 'center', color: '#9ca3af' }}>Seleccione un expediente de pedido</div>
        ) : (
          <div style={{ padding: '20px 24px' }}>
            
            {/* View Mode Bar */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e5e7eb', paddingBottom: '14px', marginBottom: '16px' }}>
              <div>
                <span style={{ fontSize: '11px', fontWeight: '800', color: '#2563eb' }}>
                  TOMO: {pedidoDetalle.pedido.tomo_titulo} ({pedidoDetalle.pedido.tomo_ano})
                </span>
                <h2 style={{ fontSize: '17px', fontWeight: '800', color: '#111827', marginTop: '2px' }}>
                  {pedidoDetalle.pedido.cliente_nombre}
                </h2>
              </div>

              {/* Mode Switcher */}
              <div style={{ display: 'flex', gap: '4px', background: '#f1f5f9', padding: '3px', borderRadius: '6px' }}>
                <button
                  onClick={() => setVistaModo('comprobante')}
                  style={{
                    padding: '6px 12px',
                    fontSize: '11px',
                    fontWeight: '700',
                    border: 'none',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    background: vistaModo === 'comprobante' ? '#ffffff' : 'transparent',
                    color: vistaModo === 'comprobante' ? '#107c41' : '#64748b',
                    boxShadow: vistaModo === 'comprobante' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none'
                  }}
                >
                  Formato Comprobante Físico
                </button>
                <button
                  onClick={() => setVistaModo('tabla')}
                  style={{
                    padding: '6px 12px',
                    fontSize: '11px',
                    fontWeight: '700',
                    border: 'none',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    background: vistaModo === 'tabla' ? '#ffffff' : 'transparent',
                    color: vistaModo === 'tabla' ? '#107c41' : '#64748b',
                    boxShadow: vistaModo === 'tabla' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none'
                  }}
                >
                  Tabla Detallada
                </button>
              </div>
            </div>

            {/* Sub-documents Tab pills */}
            <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', overflowX: 'auto', paddingBottom: '4px' }}>
              {pedidoDetalle.documentos.map(doc => {
                let badge = '#e2e8f0';
                let label = doc.tipo_documento;
                if (doc.tipo_documento === 'COMPROBANTE_PEDIDO') { badge = '#dcfce7'; label = `Comprobante Nº ${doc.numero_documento}`; }
                if (doc.tipo_documento === 'ORDEN_PEDIDO') { badge = '#dbeafe'; label = `Orden de Compra ${doc.numero_documento}`; }
                if (doc.tipo_documento === 'COTIZACION') { badge = '#fef3c7'; label = `Cotización ${doc.numero_documento}`; }
                if (doc.tipo_documento === 'CLAUSULAS') { badge = '#f3e8ff'; label = `Cláusulas y Condiciones`; }

                return (
                  <div key={doc.id} style={{ fontSize: '11px', fontWeight: '700', background: badge, color: '#1e293b', padding: '4px 10px', borderRadius: '14px', whiteSpace: 'nowrap' }}>
                    📄 {label}
                  </div>
                );
              })}
            </div>

            {/* Mode 1: Printed Form View (Mirroring the physical photo) */}
            {vistaModo === 'comprobante' && (
              <div>
                <ComprobantePedidoView
                  comprobante={comprobantePrincipal}
                  items={pedidoDetalle.items}
                  alicuotaIva={pedidoDetalle.pedido.alicuota_iva}
                />
              </div>
            )}

            {/* Mode 2: Table View */}
            {vistaModo === 'tabla' && (
              <div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', border: '1px solid #e5e7eb' }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '1px solid #cbd5e1' }}>
                      <th style={{ padding: '8px 10px', textAlign: 'center', width: '40px' }}>#</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left', width: '130px' }}>CÓDIGO MAMUSA</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left' }}>DESCRIPCIÓN</th>
                      <th style={{ padding: '8px 10px', textAlign: 'right', width: '90px' }}>CANTIDAD</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center', width: '70px' }}>UNIDAD</th>
                      <th style={{ padding: '8px 10px', textAlign: 'right', width: '100px' }}>PRECIO</th>
                      <th style={{ padding: '8px 10px', textAlign: 'right', width: '110px' }}>TOTAL</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pedidoDetalle.items.map((it, idx) => (
                      <tr key={it.id} style={{ borderBottom: '1px solid #f1f5f9', background: idx % 2 === 0 ? '#fff' : '#fafafa' }}>
                        <td style={{ padding: '8px 10px', textAlign: 'center', color: '#64748b' }}>{it.numero_linea || idx + 1}</td>
                        <td style={{ padding: '8px 10px', fontWeight: '700', fontFamily: 'monospace', color: '#1e3a8a' }}>{it.codigo_mamusa || 'S/C'}</td>
                        <td style={{ padding: '8px 10px' }}>{it.descripcion}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: '800' }}>{Number(it.cantidad).toLocaleString('es-VE')}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', color: '#4b5563' }}>{it.unidad}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'right', color: '#4b5563' }}>{Number(it.precio_unitario || 0).toLocaleString('es-VE')} Bs</td>
                        <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: '700' }}>{Number(it.total_linea || 0).toLocaleString('es-VE')} Bs</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

          </div>
        )}

      </div>

    </div>
  );
}
