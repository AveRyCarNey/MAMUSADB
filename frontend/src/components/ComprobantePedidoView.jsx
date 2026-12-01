import React from 'react';

export default function ComprobantePedidoView({ comprobante, items = [], alicuotaIva }) {
  if (!comprobante) return null;

  // Renglones de la tabla (1 al 19 para calcar el formato pre-impreso)
  const lineasTotales = Array.from({ length: 14 }, (_, i) => i + 1);

  // Si el documento no trae totales de cabecera, se derivan de los renglones.
  const sumaItems = items.reduce((acc, it) => {
    const totalLinea = Number(it.total_linea);
    if (Number.isFinite(totalLinea) && totalLinea !== 0) return acc + totalLinea;
    const neto = Number(it.neto);
    if (Number.isFinite(neto) && neto !== 0) return acc + neto;
    return acc + (Number(it.precio_unitario) || 0) * (Number(it.cantidad) || 1);
  }, 0);

  const subtotalDoc = Number(comprobante.subtotal);
  const subtotal = Number.isFinite(subtotalDoc) && subtotalDoc !== 0 ? subtotalDoc : sumaItems;

  const ivaDoc = Number(comprobante.iva);
  const iva = Number.isFinite(ivaDoc) ? ivaDoc : 0;

  const totalDoc = Number(comprobante.total);
  const total = Number.isFinite(totalDoc) && totalDoc !== 0 ? totalDoc : subtotal + iva;

  const alicuota = Number(alicuotaIva) || 12;

  // Muestra "—" en lugar de inventar datos que el documento no trae.
  const texto = (valor) => {
    if (valor === null || valor === undefined) return '—';
    const s = String(valor).trim();
    return s ? s : '—';
  };
  const numero = (valor) => (Number.isFinite(Number(valor)) ? Number(valor).toLocaleString('es-VE') : '—');

  // Mapear items por numero_linea
  const itemsMap = new Map();
  items.forEach(it => {
    itemsMap.set(it.numero_linea || 1, it);
  });

  return (
    <div style={{
      background: '#fffdfa',
      border: '2px solid #b45309',
      borderRadius: '4px',
      padding: '20px 24px',
      maxWidth: '950px',
      margin: '0 auto',
      fontFamily: "'Courier New', Courier, monospace",
      boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
      position: 'relative'
    }}>
      
      {/* Top Banner: Logo CONFLUVENSA & Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #1e293b', paddingBottom: '12px', marginBottom: '12px' }}>
        
        {/* Logo Confluvensa */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ border: '2px solid #dc2626', borderRadius: '4px', padding: '4px 8px', textAlign: 'center', background: '#fff' }}>
            <div style={{ fontSize: '15px', fontWeight: '900', color: '#dc2626', letterSpacing: '-0.5px' }}>
              {texto(comprobante.empresa_emisora)}
            </div>
            <div style={{ fontSize: '8px', color: '#1e3a8a', fontWeight: 'bold' }}>
              RIF: {texto(comprobante.rif_emisor)}
            </div>
          </div>
          <div style={{ fontSize: '10px', color: '#475569', lineHeight: '1.2' }}>
            CONTROL DE FLUIDOS MULTIPLES DE VENEZUELA<br/>
            MAMUSA INDUSTRIAL • SUCURSAL GUAYANA
          </div>
        </div>

        {/* Title & Document Number */}
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '18px', fontWeight: '900', color: '#0f172a', letterSpacing: '0.5px' }}>
            COMPROBANTE DE PEDIDO
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: '6px', marginTop: '2px' }}>
            <span style={{ fontSize: '14px', fontWeight: 'bold', color: '#dc2626' }}>№</span>
            <span style={{ fontSize: '20px', fontWeight: '900', color: '#dc2626', fontFamily: 'monospace' }}>
              {texto(comprobante.numero_documento)}
            </span>
          </div>
        </div>

        {/* Date and Salesperson */}
        <div style={{ textAlign: 'right', fontSize: '12px' }}>
          <div>
            <span style={{ fontWeight: 'bold' }}>Fecha: </span>
            <span style={{ borderBottom: '1px solid #000', padding: '0 12px', fontWeight: 'bold', color: '#1e3a8a' }}>
              {texto(comprobante.fecha_emision)}
            </span>
          </div>
          <div style={{ marginTop: '6px' }}>
            <span style={{ fontWeight: 'bold' }}>Vendedor: </span>
            <span style={{ borderBottom: '1px solid #000', padding: '0 12px', fontWeight: 'bold', color: '#1e3a8a' }}>
              {texto(comprobante.vendedor_nombre)}
            </span>
          </div>
        </div>

      </div>

      {/* Client Header Fields */}
      <div style={{ fontSize: '12px', lineHeight: '1.8', marginBottom: '14px' }}>
        <div style={{ display: 'flex', gap: '10px' }}>
          <div style={{ flex: 1 }}>
            <span style={{ fontWeight: 'bold' }}>Cliente: </span>
            <span style={{ borderBottom: '1px dashed #333', padding: '0 8px', fontWeight: 'bold', color: '#111827' }}>
              {texto(comprobante.cliente_nombre)}
            </span>
          </div>
          <div style={{ width: '200px' }}>
            <span style={{ fontWeight: 'bold' }}>Código: </span>
            <span style={{ borderBottom: '1px dashed #333', padding: '0 8px', color: '#111827' }}>
              {texto(comprobante.cliente_codigo)}
            </span>
          </div>
        </div>

        <div>
          <span style={{ fontWeight: 'bold' }}>Dirección: </span>
          <span style={{ borderBottom: '1px dashed #333', padding: '0 8px', color: '#111827' }}>
            {texto(comprobante.cliente_direccion)}
          </span>
        </div>
      </div>

      {/* Pre-printed Table Form */}
      <table style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid #333', fontSize: '11px', marginBottom: '6px' }}>
        <thead>
          <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #333', textAlign: 'center' }}>
            <th style={{ border: '1px solid #333', width: '30px', padding: '4px' }}>#</th>
            <th style={{ border: '1px solid #333', width: '90px', padding: '4px' }}>CANTIDAD</th>
            <th style={{ border: '1px solid #333', padding: '4px', textAlign: 'left' }}>DESCRIPCIÓN</th>
            <th style={{ border: '1px solid #333', width: '85px', padding: '4px' }}>PRECIO</th>
            <th style={{ border: '1px solid #333', width: '70px', padding: '4px' }}>DESCUENTO</th>
            <th style={{ border: '1px solid #333', width: '75px', padding: '4px' }}>NETO</th>
            <th style={{ border: '1px solid #333', width: '95px', padding: '4px' }}>TOTAL</th>
          </tr>
        </thead>
        <tbody>
          {lineasTotales.map(num => {
            const it = itemsMap.get(num);
            return (
              <tr key={num} style={{ height: '22px' }}>
                <td style={{ border: '1px solid #999', textAlign: 'center', color: '#666' }}>{num}</td>
                <td style={{ border: '1px solid #999', textAlign: 'center', fontWeight: 'bold', color: '#1e3a8a' }}>
                  {it ? `${it.cantidad} ${it.unidad}` : ''}
                </td>
                <td style={{ border: '1px solid #999', paddingLeft: '6px', fontWeight: it ? '600' : 'normal', color: '#111' }}>
                  {it ? it.descripcion : ''}
                </td>
                <td style={{ border: '1px solid #999', textAlign: 'right', paddingRight: '6px', color: '#111' }}>
                  {it && it.precio_unitario ? Number(it.precio_unitario).toLocaleString('es-VE') : ''}
                </td>
                <td style={{ border: '1px solid #999', textAlign: 'center', color: '#666' }}>
                  {it && it.descuento ? `${it.descuento}%` : ''}
                </td>
                <td style={{ border: '1px solid #999', textAlign: 'right', paddingRight: '6px', color: '#111' }}>
                  {it && it.neto ? Number(it.neto).toLocaleString('es-VE') : ''}
                </td>
                <td style={{ border: '1px solid #999', textAlign: 'right', paddingRight: '6px', fontWeight: 'bold', color: '#111' }}>
                  {it && it.total_linea ? Number(it.total_linea).toLocaleString('es-VE') : ''}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* Totals Section */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '14px' }}>
        <table style={{ borderCollapse: 'collapse', fontSize: '12px', width: '260px' }}>
          <tbody>
            <tr>
              <td style={{ textAlign: 'right', padding: '2px 8px', fontWeight: 'bold' }}>SUBTOTAL:</td>
              <td style={{ border: '1px solid #333', textAlign: 'right', padding: '2px 8px', fontWeight: 'bold', width: '110px' }}>
                {numero(subtotal)} Bs
              </td>
            </tr>
            <tr>
              <td style={{ textAlign: 'right', padding: '2px 8px', fontWeight: 'bold' }}>I.V.A. ({alicuota}%):</td>
              <td style={{ border: '1px solid #333', textAlign: 'right', padding: '2px 8px', fontWeight: 'bold' }}>
                {numero(iva)} Bs
              </td>
            </tr>
            <tr style={{ background: '#fef3c7' }}>
              <td style={{ textAlign: 'right', padding: '4px 8px', fontWeight: '900', fontSize: '13px' }}>TOTAL:</td>
              <td style={{ border: '2px solid #000', textAlign: 'right', padding: '4px 8px', fontWeight: '900', fontSize: '13px', color: '#b45309' }}>
                {numero(total)} Bs
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Footer Section: Observaciones, ST/CST, Forma de Pago, O/C, Entrega, Transporte */}
      <div style={{ border: '1px solid #333', padding: '10px 12px', fontSize: '11px', display: 'grid', gridTemplateColumns: '1.2fr 1fr 1.5fr', gap: '12px' }}>
        
        {/* Col 1: Observaciones y Firma Vendedor */}
        <div>
          <div>
            <span style={{ fontWeight: 'bold' }}>OBSERVACIONES: </span>
            <span style={{ fontStyle: 'italic' }}>{texto(comprobante.observaciones_pie)}</span>
          </div>
          <div style={{ marginTop: '28px', borderTop: '1px solid #000', textAlign: 'center', width: '130px', fontWeight: 'bold', fontSize: '10px' }}>
            VENDEDOR
          </div>
        </div>

        {/* Col 2: S.T., C.S.T., N/E, Gerencia */}
        <div style={{ borderLeft: '1px solid #ccc', paddingLeft: '10px' }}>
          <div><span style={{ fontWeight: 'bold' }}>S.T.:</span> {comprobante.st || '—'}</div>
          <div style={{ marginTop: '2px' }}><span style={{ fontWeight: 'bold' }}>C.S.T.:</span> {comprobante.cst || '—'}</div>
          <div style={{ marginTop: '2px' }}><span style={{ fontWeight: 'bold' }}>N/E:</span> {comprobante.ne_nota_entrega || '—'}</div>
          <div style={{ marginTop: '16px', borderTop: '1px solid #000', textAlign: 'center', width: '110px', fontWeight: 'bold', fontSize: '10px' }}>
            GERENCIA
          </div>
        </div>

        {/* Col 3: Forma de pago, O/C, Entrega, Transporte */}
        <div style={{ borderLeft: '1px solid #ccc', paddingLeft: '10px', lineHeight: '1.6' }}>
          <div>
            <span style={{ fontWeight: 'bold' }}>1. FORMA DE PAGO: </span>
            <span style={{ color: '#1e3a8a', fontWeight: 'bold' }}>{texto(comprobante.forma_pago)}</span>
          </div>
          <div>
            <span style={{ fontWeight: 'bold' }}>2. O/C/ Nº: </span>
            <span style={{ color: '#1e3a8a', fontWeight: 'bold' }}>{texto(comprobante.orden_compra_ref)}</span>
          </div>
          <div>
            <span style={{ fontWeight: 'bold' }}>3. ENTREGA: </span>
            <span style={{ color: '#1e3a8a', fontWeight: 'bold' }}>{texto(comprobante.fecha_entrega_prometida)}</span>
          </div>
          <div>
            <span style={{ fontWeight: 'bold' }}>4. TRANSPORTE: </span>
            <span style={{ color: '#1e3a8a', fontWeight: 'bold' }}>{texto(comprobante.transporte)}</span>
          </div>
          <div style={{ marginTop: '10px', textAlign: 'center', fontSize: '9px', fontWeight: 'bold', color: '#666' }}>
            FIRMA Y SELLO DEL CLIENTE
          </div>
        </div>

      </div>

    </div>
  );
}
