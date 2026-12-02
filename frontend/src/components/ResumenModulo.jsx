import React, { useState, useEffect } from 'react';
import { 
  FileSpreadsheet, 
  ShoppingBag, 
  Users, 
  Layers, 
  AlertCircle, 
  CheckCircle2, 
  Clock, 
  ArrowRight, 
  PlusCircle,
  DollarSign
} from 'lucide-react';

export default function ResumenModulo({ onIrAOrdenes, onCrearOrden }) {
  const [resumen, setResumen] = useState(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    cargarResumen();
  }, []);

  const cargarResumen = () => {
    setCargando(true);
    fetch('/api/modulos/resumen')
      .then(r => r.json())
      .then(d => {
        if (d.success) setResumen(d.data);
      })
      .catch(console.error)
      .finally(() => setCargando(false));
  };

  if (cargando || !resumen) {
    return (
      <div style={{ padding: '60px', textAlign: 'center', color: '#6b7280', fontSize: '14px' }}>
        Cargando resumen de Órdenes de Compra...
      </div>
    );
  }

  const { kpis = {}, estados_despacho = [], top_clientes = [], ultimas_ordenes = [], por_moneda = [] } = resumen;
  const etiquetasEstado = {
    PENDIENTE_DESPACHAR: 'Pendiente por entregar',
    PARCIAL: 'Entrega parcial',
    DESPACHADO: 'Entregado'
  };

  return (
    <div style={{ padding: '24px', maxWidth: '1400px', margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>
      
      {/* Encabezado del Dashboard con Botones de Acción */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 style={{ fontSize: '22px', fontWeight: '800', color: '#111827', margin: 0 }}>
            Panel de Control — Órdenes de Compra
          </h1>
          <p style={{ fontSize: '13px', color: '#6b7280', margin: '4px 0 0 0' }}>
            Resumen general de órdenes de compra, materiales y entregas.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px' }}>
          <button
            onClick={onCrearOrden}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              background: '#dc2626',
              color: '#ffffff',
              border: 'none',
              padding: '9px 16px',
              borderRadius: '6px',
              fontSize: '13px',
              fontWeight: '700',
              cursor: 'pointer',
              boxShadow: '0 2px 4px rgba(220,38,38,0.2)'
            }}
          >
            <PlusCircle size={16} />
            <span>Nueva Orden de Compra</span>
          </button>

          <button
            onClick={onIrAOrdenes}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              background: '#107c41',
              color: '#ffffff',
              border: 'none',
              padding: '9px 16px',
              borderRadius: '6px',
              fontSize: '13px',
              fontWeight: '700',
              cursor: 'pointer',
              boxShadow: '0 2px 4px rgba(16,124,65,0.2)'
            }}
          >
            <ShoppingBag size={16} />
            <span>Ver Órdenes</span>
          </button>
        </div>
      </div>

      {/* KPI Cards Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        
        <div style={{ background: '#ffffff', borderRadius: '8px', padding: '18px 20px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: '11px', fontWeight: '700', color: '#6b7280', textTransform: 'uppercase' }}>Total Órdenes Registradas</div>
              <div style={{ fontSize: '28px', fontWeight: '900', color: '#111827', marginTop: '4px' }}>{kpis.total_pedidos || 0}</div>
              <div style={{ fontSize: '11px', color: '#2563eb', marginTop: '4px' }}>Órdenes guardadas</div>
            </div>
            <div style={{ background: '#eff6ff', padding: '12px', borderRadius: '8px' }}>
              <FileSpreadsheet size={24} color="#2563eb" />
            </div>
          </div>
        </div>

        <div style={{ background: '#ffffff', borderRadius: '8px', padding: '18px 20px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: '11px', fontWeight: '700', color: '#6b7280', textTransform: 'uppercase' }}>Clientes Compradores</div>
              <div style={{ fontSize: '28px', fontWeight: '900', color: '#111827', marginTop: '4px' }}>{kpis.total_clientes || 0}</div>
              <div style={{ fontSize: '11px', color: '#7c3aed', marginTop: '4px' }}>Empresas clientes registradas</div>
            </div>
            <div style={{ background: '#f5f3ff', padding: '12px', borderRadius: '8px' }}>
              <Users size={24} color="#7c3aed" />
            </div>
          </div>
        </div>

        <div style={{ background: '#ffffff', borderRadius: '8px', padding: '18px 20px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: '11px', fontWeight: '700', color: '#6b7280', textTransform: 'uppercase' }}>Materiales</div>
              <div style={{ fontSize: '28px', fontWeight: '900', color: '#111827', marginTop: '4px' }}>{kpis.total_renglones_articulos || 0}</div>
              <div style={{ fontSize: '11px', color: '#dc2626', marginTop: '4px' }}>Materiales registrados en órdenes</div>
            </div>
            <div style={{ background: '#fef2f2', padding: '12px', borderRadius: '8px' }}>
              <Layers size={24} color="#dc2626" />
            </div>
          </div>
        </div>

        <div style={{ background: '#ffffff', borderRadius: '8px', padding: '18px 20px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: '11px', fontWeight: '700', color: '#6b7280', textTransform: 'uppercase' }}>Monto Total Facturado</div>
              <div style={{ fontSize: '22px', fontWeight: '900', color: '#059669', marginTop: '8px' }}>
                {Number(kpis.monto_total_acumulado || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <div style={{ fontSize: '11px', color: '#059669', marginTop: '4px' }}>Monto acumulado general</div>
            </div>
            <div style={{ background: '#ecfdf5', padding: '12px', borderRadius: '8px' }}>
              <DollarSign size={24} color="#059669" />
            </div>
          </div>
        </div>

      </div>

      {/* Grid Central: Estados de Despacho & Distribución Monetaria */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(350px, 1fr))', gap: '20px', marginBottom: '24px' }}>
        
        {/* Estado de Despacho */}
        <div style={{ background: '#ffffff', borderRadius: '8px', padding: '20px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 style={{ fontSize: '14px', fontWeight: '700', color: '#111827', margin: 0 }}>
              Estado de Entregas
            </h3>
            <span style={{ fontSize: '11px', color: '#6b7280' }}>
              Control de Entregas
            </span>
          </div>

          {estados_despacho.length === 0 ? (
            <div style={{ padding: '24px', textAlign: 'center', color: '#9ca3af', fontSize: '12px' }}>
              No hay movimientos de despacho registrados.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {estados_despacho.map((est, idx) => {
                const isPend = est.estado_despacho === 'PENDIENTE_DESPACHAR';
                const isParc = est.estado_despacho === 'PARCIAL';
                const bg = isPend ? '#fef3c7' : (isParc ? '#e0f2fe' : '#dcfce7');
                const textC = isPend ? '#b45309' : (isParc ? '#0369a1' : '#15803d');
                const Icon = isPend ? AlertCircle : (isParc ? Clock : CheckCircle2);

                return (
                  <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', background: '#f9fafb', borderRadius: '6px', border: '1px solid #f3f4f6' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div style={{ background: bg, padding: '8px', borderRadius: '50%' }}>
                        <Icon size={16} color={textC} />
                      </div>
                      <div>
                        <div style={{ fontSize: '13px', fontWeight: '700', color: '#1f2937' }}>
                          {etiquetasEstado[est.estado_despacho] || est.estado_despacho.replace('_', ' ')}
                        </div>
                        <div style={{ fontSize: '11px', color: '#6b7280' }}>
                          Monto: {Number(est.monto_acumulado || 0).toLocaleString('es-VE')} Bs.
                        </div>
                      </div>
                    </div>
                    <div style={{ fontSize: '20px', fontWeight: '800', color: '#111827' }}>
                      {est.cantidad}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Monedas y Financiero */}
        <div style={{ background: '#ffffff', borderRadius: '8px', padding: '20px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 style={{ fontSize: '14px', fontWeight: '700', color: '#111827', margin: 0 }}>
              Distribución por Moneda
            </h3>
            <span style={{ fontSize: '11px', color: '#6b7280' }}>
              Divisas y Moneda Nacional
            </span>
          </div>

          {por_moneda.length === 0 ? (
            <div style={{ padding: '24px', textAlign: 'center', color: '#9ca3af', fontSize: '12px' }}>
              No hay monedas registradas aún.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {por_moneda.map((m, idx) => (
                <div key={idx} style={{ padding: '12px 14px', background: '#f8fafc', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ background: '#dbeafe', color: '#1e40af', padding: '3px 8px', borderRadius: '4px', fontWeight: '800', fontSize: '12px' }}>
                        {m.moneda}
                      </span>
                      <span style={{ fontSize: '12px', color: '#64748b' }}>
                        {m.cantidad} orden(es)
                      </span>
                    </div>
                    <span style={{ fontSize: '14px', fontWeight: '800', color: '#0f172a' }}>
                      {Number(m.total || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

      </div>

      {/* Tabla: Últimas Órdenes Registradas */}
      <div style={{ background: '#ffffff', borderRadius: '8px', padding: '20px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)', marginBottom: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <div>
            <h3 style={{ fontSize: '14px', fontWeight: '700', color: '#111827', margin: 0 }}>
              Órdenes de Compra Recientes
            </h3>
            <span style={{ fontSize: '11px', color: '#6b7280' }}>
              Últimos registros ingresados al sistema
            </span>
          </div>

          <button
            onClick={onIrAOrdenes}
            style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '12px', color: '#107c41', background: 'none', border: 'none', fontWeight: '700', cursor: 'pointer' }}
          >
            <span>Ver órdenes</span>
            <ArrowRight size={14} />
          </button>
        </div>

        {ultimas_ordenes.length === 0 ? (
          <div style={{ padding: '36px', textAlign: 'center', color: '#6b7280', fontSize: '13px' }}>
            No hay órdenes de compra registradas todavía. Presione <strong>"Nueva Orden de Compra"</strong> para comenzar.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
              <thead>
                <tr style={{ background: '#f9fafb', borderBottom: '2px solid #e5e7eb', color: '#4b5563', textAlign: 'left' }}>
                  <th style={{ padding: '10px 12px' }}>Nº Orden de Compra</th>
                  <th style={{ padding: '10px 12px' }}>Cliente / Comprador</th>
                  <th style={{ padding: '10px 12px' }}>Proveedor</th>
                  <th style={{ padding: '10px 12px' }}>Fecha Emisión</th>
                  <th style={{ padding: '10px 12px' }}>Materiales</th>
                  <th style={{ padding: '10px 12px' }}>Monto Total</th>
                  <th style={{ padding: '10px 12px' }}>Estado</th>
                </tr>
              </thead>
              <tbody>
                {ultimas_ordenes.map((oc) => {
                  const isPend = oc.estado_despacho === 'PENDIENTE_DESPACHAR';
                  const isParc = oc.estado_despacho === 'PARCIAL';
                  const bg = isPend ? '#fef3c7' : (isParc ? '#e0f2fe' : '#dcfce7');
                  const textC = isPend ? '#b45309' : (isParc ? '#0369a1' : '#15803d');

                  return (
                    <tr key={oc.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                      <td style={{ padding: '10px 12px', fontWeight: '800', color: '#1e40af' }}>
                        {oc.numero_orden_compra}
                      </td>
                      <td style={{ padding: '10px 12px', fontWeight: '600', color: '#111827' }}>
                        {oc.cliente_nombre}
                      </td>
                      <td style={{ padding: '10px 12px', color: '#4b5563' }}>
                        {oc.proveedor_nombre || 'N/A'}
                      </td>
                      <td style={{ padding: '10px 12px', color: '#6b7280' }}>
                        {oc.fecha_emision}
                      </td>
                      <td style={{ padding: '10px 12px', color: '#111827' }}>
                        {oc.total_items} material(es)
                      </td>
                      <td style={{ padding: '10px 12px', fontWeight: '700', color: '#059669' }}>
                        {Number(oc.monto_total || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })} {oc.moneda}
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        <span style={{ background: bg, color: textC, padding: '3px 8px', borderRadius: '10px', fontSize: '10px', fontWeight: '800' }}>
                          {etiquetasEstado[oc.estado_despacho] || oc.estado_despacho.replace('_', ' ')}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Clientes Registrados */}
      <div style={{ background: '#ffffff', borderRadius: '8px', padding: '20px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
        <h3 style={{ fontSize: '14px', fontWeight: '700', color: '#111827', margin: '0 0 16px 0' }}>
          Clientes Registrados
        </h3>

        {top_clientes.length === 0 ? (
          <div style={{ padding: '24px', textAlign: 'center', color: '#9ca3af', fontSize: '12px' }}>
            Aún no hay clientes registrados en las órdenes de compra.
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '12px' }}>
            {top_clientes.map((c, idx) => (
              <div key={idx} style={{ padding: '12px 16px', border: '1px solid #e5e7eb', borderRadius: '6px', background: '#f9fafb' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <span style={{ fontSize: '11px', fontWeight: '800', color: '#2563eb' }}>
                    RIF: {c.rif}
                  </span>
                  <span style={{ fontSize: '11px', fontWeight: '700', color: '#059669' }}>
                    {c.pedidos_totales} Orden(es)
                  </span>
                </div>
                <div style={{ fontWeight: '700', fontSize: '13px', color: '#111827', marginTop: '4px' }}>
                  {c.nombre_normalizado}
                </div>
                <div style={{ fontSize: '11px', color: '#6b7280', marginTop: '2px' }}>
                  Monto Acumulado: {Number(c.monto_total || 0).toLocaleString('es-VE')} Bs.
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

    </div>
  );
}
