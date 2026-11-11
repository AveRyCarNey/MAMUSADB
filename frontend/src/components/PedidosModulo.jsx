import React, { useState, useEffect } from 'react';
import { ShoppingBag, FileText, CheckCircle2, AlertCircle, Clock, ChevronDown, ChevronUp, Eye, Download, Building2, Calendar, DollarSign, Layers } from 'lucide-react';

export default function PedidosModulo() {
  const [pedidos, setPedidos] = useState([]);
  const [pedidoDetalle, setPedidoDetalle] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [cargandoDetalle, setCargandoDetalle] = useState(false);
  const [filtroEstado, setFiltroEstado] = useState('');
  const [busqueda, setBusqueda] = useState('');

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

  return (
    <div style={{ padding: '24px', maxWidth: '1400px', margin: '0 auto', display: 'flex', gap: '20px', height: 'calc(100vh - 120px)' }}>
      
      {/* Left List of Pedidos */}
      <div style={{ width: '420px', display: 'flex', flexDirection: 'column', background: '#ffffff', borderRadius: '8px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
        
        {/* Search & Status Filter */}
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

        {/* Scrollable list of orders */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '8px' }}>
          {cargando ? (
            <div style={{ padding: '20px', textAlign: 'center', color: '#9ca3af' }}>Cargando...</div>
          ) : pedidosFiltrados.length === 0 ? (
            <div style={{ padding: '20px', textAlign: 'center', color: '#9ca3af' }}>No se encontraron expedientes</div>
          ) : (
            pedidosFiltrados.map(p => {
              const isSelected = pedidoDetalle && pedidoDetalle.pedido.id === p.id;
              const isPend = p.estado_despacho === 'PENDIENTE_DESPACHAR';
              const isParc = p.estado_despacho === 'PARCIAL';
              const badgeBg = isPend ? '#fef3c7' : (isParc ? '#e0f2fe' : '#dcfce7');
              const badgeColor = isPend ? '#b45309' : (isParc ? '#0369a1' : '#15803d');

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

      {/* Right Detail Panel: Comprobante, Orden, Cotización, Cláusulas, Ítems */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: '#ffffff', borderRadius: '8px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)', overflowY: 'auto' }}>
        
        {cargandoDetalle ? (
          <div style={{ padding: '60px', textAlign: 'center', color: '#9ca3af' }}>Cargando detalles del expediente...</div>
        ) : !pedidoDetalle ? (
          <div style={{ padding: '60px', textAlign: 'center', color: '#9ca3af' }}>Seleccione un expediente de pedido para ver sus documentos e ítems</div>
        ) : (
          <div style={{ padding: '24px' }}>
            
            {/* Header of the Selected Order */}
            <div style={{ borderBottom: '1px solid #e5e7eb', paddingBottom: '16px', marginBottom: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ fontSize: '11px', fontWeight: '800', color: '#2563eb', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    TOMO: {pedidoDetalle.pedido.tomo_titulo} — {pedidoDetalle.pedido.tomo_ano} ({pedidoDetalle.pedido.estante}, {pedidoDetalle.pedido.nivel})
                  </div>
                  <h2 style={{ fontSize: '18px', fontWeight: '800', color: '#111827', marginTop: '4px' }}>
                    {pedidoDetalle.pedido.cliente_nombre}
                  </h2>
                  <div style={{ fontSize: '12px', color: '#4b5563', marginTop: '2px' }}>
                    RIF: {pedidoDetalle.pedido.cliente_rif} | Código SAP: {pedidoDetalle.pedido.codigo_cliente} | Orden de Compra: <strong>{pedidoDetalle.pedido.orden_compra_cliente}</strong>
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '11px', color: '#6b7280' }}>Monto Total del Pedido</div>
                  <div style={{ fontSize: '20px', fontWeight: '900', color: '#111827' }}>
                    {Number(pedidoDetalle.pedido.monto_total || 0).toLocaleString('es-VE')} {pedidoDetalle.pedido.moneda}
                  </div>
                  <div style={{ fontSize: '11px', color: '#059669', fontWeight: '600' }}>
                    IVA ({pedidoDetalle.pedido.alicuota_iva}%): {Number(pedidoDetalle.pedido.monto_iva || 0).toLocaleString('es-VE')} Bs
                  </div>
                </div>
              </div>
            </div>

            {/* Sub-documents of this Order (Comprobante, Orden de pedido, Cotización, Cláusulas) */}
            <div style={{ marginBottom: '24px' }}>
              <h3 style={{ fontSize: '13px', fontWeight: '700', color: '#374151', textTransform: 'uppercase', marginBottom: '10px' }}>
                Documentos que Integran el Expediente ({pedidoDetalle.documentos.length})
              </h3>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                {pedidoDetalle.documentos.map(doc => {
                  let badge = '#e2e8f0';
                  let title = doc.tipo_documento;
                  if (doc.tipo_documento === 'COMPROBANTE_PEDIDO') { badge = '#dcfce7'; title = '1. Comprobante de Pedido'; }
                  if (doc.tipo_documento === 'ORDEN_PEDIDO') { badge = '#dbeafe'; title = '2. Orden de Compra (Cliente)'; }
                  if (doc.tipo_documento === 'COTIZACION') { badge = '#fef3c7'; title = '3. Cotización / Oferta'; }
                  if (doc.tipo_documento === 'CLAUSULAS') { badge = '#f3e8ff'; title = '4. Cláusulas y Condiciones'; }

                  return (
                    <div key={doc.id} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '6px', padding: '12px' }}>
                      <div style={{ fontSize: '10px', fontWeight: '800', background: badge, color: '#1e293b', padding: '2px 6px', borderRadius: '4px', display: 'inline-block', marginBottom: '6px' }}>
                        {title}
                      </div>
                      <div style={{ fontSize: '12px', fontWeight: '700', color: '#111827' }}>
                        Nº {doc.numero_documento || 'S/N'}
                      </div>
                      <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                        Fecha: {doc.fecha_emision || 'N/A'} | Pág. {doc.pagina_inicio} a {doc.pagina_fin}
                      </div>
                      {doc.notas_manuscritas && (
                        <div style={{ fontSize: '10px', color: '#b45309', background: '#fffbeb', padding: '4px 6px', borderRadius: '4px', marginTop: '6px', fontStyle: 'italic' }}>
                          ✍ Manuscrito: {doc.notas_manuscritas}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Table of Items */}
            <div>
              <h3 style={{ fontSize: '13px', fontWeight: '700', color: '#374151', textTransform: 'uppercase', marginBottom: '10px' }}>
                Renglones de Materiales y Juntas ({pedidoDetalle.items.length})
              </h3>

              <div style={{ border: '1px solid #e5e7eb', borderRadius: '6px', overflow: 'hidden' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                  <thead>
                    <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #cbd5e1' }}>
                      <th style={{ padding: '8px 10px', textAlign: 'center', width: '40px' }}>#</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left', width: '140px' }}>CÓDIGO MAMUSA</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left' }}>DESCRIPCIÓN TÉCNICA</th>
                      <th style={{ padding: '8px 10px', textAlign: 'right', width: '90px' }}>CANTIDAD</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center', width: '70px' }}>UNIDAD</th>
                      <th style={{ padding: '8px 10px', textAlign: 'right', width: '110px' }}>P. UNITARIO</th>
                      <th style={{ padding: '8px 10px', textAlign: 'right', width: '120px' }}>TOTAL</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pedidoDetalle.items.map((it, idx) => (
                      <tr key={it.id} style={{ borderBottom: '1px solid #f1f5f9', background: idx % 2 === 0 ? '#fff' : '#fafafa' }}>
                        <td style={{ padding: '8px 10px', textAlign: 'center', color: '#64748b' }}>{it.numero_linea || idx + 1}</td>
                        <td style={{ padding: '8px 10px', fontWeight: '700', fontFamily: 'monospace', color: '#1e3a8a' }}>
                          {it.codigo_mamusa || 'S/C'}
                        </td>
                        <td style={{ padding: '8px 10px', color: '#1f2937' }}>
                          {it.descripcion}
                          {it.material && <span style={{ fontSize: '10px', color: '#64748b', marginLeft: '6px' }}>({it.material})</span>}
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: '800', color: '#111827' }}>
                          {Number(it.cantidad).toLocaleString('es-VE')}
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', color: '#4b5563' }}>{it.unidad}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'right', color: '#4b5563' }}>
                          {it.precio_unitario ? `${Number(it.precio_unitario).toLocaleString('es-VE')} Bs` : '—'}
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: '700', color: '#111827' }}>
                          {it.total_linea ? `${Number(it.total_linea).toLocaleString('es-VE')} Bs` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Entregas Parciales if any */}
            {pedidoDetalle.entregas_parciales && pedidoDetalle.entregas_parciales.length > 0 && (
              <div style={{ marginTop: '20px', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '6px', padding: '14px' }}>
                <div style={{ fontWeight: '700', fontSize: '12px', color: '#92400e', marginBottom: '6px' }}>
                  Entregas Parciales Registradas a Mano:
                </div>
                {pedidoDetalle.entregas_parciales.map(ep => (
                  <div key={ep.id} style={{ fontSize: '11px', color: '#78350f', lineHeight: '1.5' }}>
                    • Cantidad entregada: <strong>{ep.cantidad_entregada}</strong> con Factura <strong>{ep.numero_factura}</strong> el {ep.fecha_entrega} — {ep.notas_manuscritas} ({ep.receptor_firma})
                  </div>
                ))}
              </div>
            )}

          </div>
        )}

      </div>

    </div>
  );
}
