import React, { useState, useEffect } from 'react';
import { FolderArchive, ShoppingBag, Users, Layers, AlertCircle, CheckCircle2, Clock, ArrowRight } from 'lucide-react';

export default function ResumenModulo({ onIrAPedidos, onIrAHistorico }) {
  const [resumen, setResumen] = useState(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    fetch('/api/modulos/resumen')
      .then(r => r.json())
      .then(d => {
        if (d.success) setResumen(d.data);
      })
      .catch(console.error)
      .finally(() => setCargando(false));
  }, []);

  if (cargando || !resumen) {
    return <div style={{ padding: '40px', textAlign: 'center', color: '#6b7280' }}>Cargando resumen de pedidos...</div>;
  }

  const { kpis, estados_despacho, tomos, top_clientes } = resumen;

  return (
    <div style={{ padding: '24px', maxWidth: '1300px', margin: '0 auto' }}>
      
      {/* KPI Cards Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        
        <div style={{ background: '#ffffff', borderRadius: '8px', padding: '16px 20px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: '11px', fontWeight: '700', color: '#6b7280', textTransform: 'uppercase' }}>Tomos Digitalizados</div>
              <div style={{ fontSize: '26px', fontWeight: '800', color: '#111827', marginTop: '4px' }}>{kpis.total_tomos}</div>
              <div style={{ fontSize: '11px', color: '#059669', marginTop: '4px' }}>Clasificados por Título y Año</div>
            </div>
            <div style={{ background: '#ecfdf5', padding: '10px', borderRadius: '8px' }}>
              <FolderArchive size={24} color="#059669" />
            </div>
          </div>
        </div>

        <div style={{ background: '#ffffff', borderRadius: '8px', padding: '16px 20px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: '11px', fontWeight: '700', color: '#6b7280', textTransform: 'uppercase' }}>Expedientes de Pedido</div>
              <div style={{ fontSize: '26px', fontWeight: '800', color: '#111827', marginTop: '4px' }}>{kpis.total_pedidos}</div>
              <div style={{ fontSize: '11px', color: '#2563eb', marginTop: '4px' }}>Con Comprobante, O/C y Cláusulas</div>
            </div>
            <div style={{ background: '#eff6ff', padding: '10px', borderRadius: '8px' }}>
              <ShoppingBag size={24} color="#2563eb" />
            </div>
          </div>
        </div>

        <div style={{ background: '#ffffff', borderRadius: '8px', padding: '16px 20px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: '11px', fontWeight: '700', color: '#6b7280', textTransform: 'uppercase' }}>Clientes Activos</div>
              <div style={{ fontSize: '26px', fontWeight: '800', color: '#111827', marginTop: '4px' }}>{kpis.total_clientes}</div>
              <div style={{ fontSize: '11px', color: '#7c3aed', marginTop: '4px' }}>Sector Siderúrgico, Aluminio y Minería</div>
            </div>
            <div style={{ background: '#f5f3ff', padding: '10px', borderRadius: '8px' }}>
              <Users size={24} color="#7c3aed" />
            </div>
          </div>
        </div>

        <div style={{ background: '#ffffff', borderRadius: '8px', padding: '16px 20px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: '11px', fontWeight: '700', color: '#6b7280', textTransform: 'uppercase' }}>Renglones de Artículos</div>
              <div style={{ fontSize: '26px', fontWeight: '800', color: '#111827', marginTop: '4px' }}>{kpis.total_renglones_articulos}</div>
              <div style={{ fontSize: '11px', color: '#dc2626', marginTop: '4px' }}>Juntas MM-..., Empaques y Mangas</div>
            </div>
            <div style={{ background: '#fef2f2', padding: '10px', borderRadius: '8px' }}>
              <Layers size={24} color="#dc2626" />
            </div>
          </div>
        </div>

      </div>

      {/* Grid: Estados de Pedido & Tomos Físicos */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '24px' }}>
        
        {/* Status of Pedidos */}
        <div style={{ background: '#ffffff', borderRadius: '8px', padding: '20px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 style={{ fontSize: '14px', fontWeight: '700', color: '#111827' }}>
              Estado de Pedidos en Sucursal Guayana
            </h3>
            <button
              onClick={onIrAPedidos}
              style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px', color: '#107c41', background: 'none', border: 'none', fontWeight: '600', cursor: 'pointer' }}
            >
              <span>Ver todos</span>
              <ArrowRight size={13} />
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {estados_despacho.map((est, idx) => {
              const isPend = est.estado_despacho === 'PENDIENTE_DESPACHAR';
              const isParc = est.estado_despacho === 'PARCIAL';
              const bg = isPend ? '#fef3c7' : (isParc ? '#e0f2fe' : '#dcfce7');
              const textC = isPend ? '#b45309' : (isParc ? '#0369a1' : '#15803d');
              const Icon = isPend ? AlertCircle : (isParc ? Clock : CheckCircle2);

              return (
                <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', background: '#f9fafb', borderRadius: '6px', border: '1px solid #f3f4f6' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{ background: bg, padding: '6px', borderRadius: '50%' }}>
                      <Icon size={16} color={textC} />
                    </div>
                    <div>
                      <div style={{ fontSize: '12px', fontWeight: '700', color: '#1f2937' }}>
                        {est.estado_despacho.replace('_', ' ')}
                      </div>
                      <div style={{ fontSize: '11px', color: '#6b7280' }}>
                        Monto Acumulado: {Number(est.monto_acumulado || 0).toLocaleString('es-VE')} Bs
                      </div>
                    </div>
                  </div>
                  <div style={{ fontSize: '18px', fontWeight: '800', color: '#111827' }}>
                    {est.cantidad}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Tomos Físicos Catalog */}
        <div style={{ background: '#ffffff', borderRadius: '8px', padding: '20px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 style={{ fontSize: '14px', fontWeight: '700', color: '#111827' }}>
              Tomos por Título y Año de Archivo
            </h3>
            <span style={{ fontSize: '11px', color: '#6b7280' }}>
              {tomos.length} Tomos Registrados
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '250px', overflowY: 'auto' }}>
            {tomos.map(t => (
              <div key={t.id} style={{ padding: '10px 14px', border: '1px solid #e5e7eb', borderRadius: '6px', background: '#ffffff' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <span style={{ fontWeight: '700', fontSize: '12px', color: '#111827' }}>
                    {t.titulo}
                  </span>
                  <span style={{ fontSize: '11px', fontWeight: '800', background: '#dbeafe', color: '#1e40af', padding: '2px 8px', borderRadius: '12px' }}>
                    {t.ano}
                  </span>
                </div>
                <div style={{ fontSize: '11px', color: '#6b7280', marginTop: '4px', display: 'flex', justifyContent: 'space-between' }}>
                  <span>Ubicación: <strong>{t.estante || 'Estante 1'}</strong>, {t.nivel || 'Nivel 2'}</span>
                  <span><strong>{t.total_pedidos}</strong> pedidos contenidos</span>
                </div>
              </div>
            ))}
          </div>
        </div>

      </div>

      {/* Top Clientes and Excel Historic Shortcut */}
      <div style={{ background: '#ffffff', borderRadius: '8px', padding: '20px', border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <div>
            <h3 style={{ fontSize: '14px', fontWeight: '700', color: '#111827' }}>
              Principales Clientes de la Sucursal
            </h3>
            <div style={{ fontSize: '11px', color: '#6b7280' }}>
              Empresas con pedidos registrados en los tomos físicos
            </div>
          </div>
          <button
            onClick={onIrAHistorico}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              background: '#107c41',
              color: '#ffffff',
              border: 'none',
              padding: '8px 14px',
              borderRadius: '6px',
              fontSize: '12px',
              fontWeight: '600',
              cursor: 'pointer'
            }}
          >
            <span>Ver Matriz Anual (Excel)</span>
            <ArrowRight size={14} />
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '12px' }}>
          {top_clientes.map((c, idx) => (
            <div key={idx} style={{ padding: '12px', border: '1px solid #e5e7eb', borderRadius: '6px', background: '#f9fafb' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '11px', fontWeight: '800', color: '#2563eb' }}>
                  CÓDIGO: {c.codigo_cliente}
                </span>
                <span style={{ fontSize: '11px', fontWeight: '600', color: '#059669' }}>
                  {c.pedidos_totales} Pedido(s)
                </span>
              </div>
              <div style={{ fontWeight: '700', fontSize: '13px', color: '#111827', marginTop: '4px' }}>
                {c.nombre_normalizado}
              </div>
              <div style={{ fontSize: '11px', color: '#6b7280', marginTop: '2px' }}>
                Total Transado: {Number(c.monto_total || 0).toLocaleString('es-VE')} Bs
              </div>
            </div>
          ))}
        </div>
      </div>

    </div>
  );
}

