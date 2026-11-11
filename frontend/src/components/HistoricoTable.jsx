import React from 'react';
import { FileText, Download, Eye, ExternalLink } from 'lucide-react';

export default function HistoricoTable({
  cliente,
  items,
  filtroAno,
  setFiltroAno,
  busqueda,
  setBusqueda,
  onVerDocumento
}) {
  // Filtrado local por búsqueda
  const itemsFiltrados = items.filter(it => {
    if (!busqueda) return true;
    const q = busqueda.toLowerCase();
    return (
      (it.articulo && it.articulo.toLowerCase().includes(q)) ||
      (it.codigo_articulo && it.codigo_articulo.toLowerCase().includes(q)) ||
      (it.descripcion_articulo && it.descripcion_articulo.toLowerCase().includes(q))
    );
  });

  // Años disponibles en los datos
  const anosDisponibles = Array.from(new Set(items.map(it => it.ano))).filter(Boolean).sort((a,b) => b-a);

  return (
    <div style={{ background: '#ffffff', margin: '16px 20px 60px 20px', borderRadius: '4px', border: '1px solid #d4d4d4', boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}>
      
      {/* Sub-toolbar: Search & Year Filter */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 16px', background: '#fafafa', borderBottom: '1px solid #e5e7eb' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ fontSize: '12px', fontWeight: '600', color: '#4b5563' }}>
            Filtrar Año:
          </div>
          <select
            value={filtroAno}
            onChange={(e) => setFiltroAno(e.target.value)}
            style={{
              padding: '4px 8px',
              fontSize: '12px',
              border: '1px solid #cbd5e1',
              borderRadius: '4px',
              background: '#fff'
            }}
          >
            <option value="">Todos los Años</option>
            {anosDisponibles.map(a => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>

          <input
            type="text"
            placeholder="Buscar por código MM-... o descripción..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            style={{
              padding: '5px 12px',
              fontSize: '12px',
              border: '1px solid #cbd5e1',
              borderRadius: '4px',
              width: '280px'
            }}
          />
        </div>

        <div style={{ fontSize: '12px', color: '#6b7280' }}>
          Mostrando <strong>{itemsFiltrados.length}</strong> artículos registrados
        </div>
      </div>

      {/* Main Excel-like Table */}
      <div style={{ overflowX: 'auto' }}>
        <table className="excel-table">
          <thead>
            {/* Column coordinate row (A, B, C, D) */}
            <tr style={{ background: '#f3f3f3' }}>
              <th className="excel-row-num" style={{ width: '45px' }}></th>
              <th className="excel-col-letter" style={{ width: '100px' }}>A</th>
              <th className="excel-col-letter" style={{ minWidth: '480px' }}>B</th>
              <th className="excel-col-letter" style={{ width: '140px' }}>C</th>
              <th className="excel-col-letter" style={{ width: '100px' }}>D</th>
              <th className="excel-col-letter" style={{ width: '110px' }}>ORIGEN</th>
            </tr>

            {/* Row 6: Title with Client Code and Name */}
            <tr>
              <td className="excel-row-num">6</td>
              <td colSpan="5" className="excel-client-title">
                {cliente ? `${cliente.codigo_cliente} - ${cliente.nombre_normalizado}` : 'SELECCIONE CLIENTE'}
              </td>
            </tr>

            {/* Row 7: Header Columns matching the photo */}
            <tr>
              <td className="excel-row-num">7</td>
              <th className="excel-col-header" style={{ width: '100px' }}>AÑO</th>
              <th className="excel-col-header" style={{ textAlign: 'center' }}>ARTICULO</th>
              <th colSpan="2" className="excel-col-header">HISTORICA ANUAL</th>
              <th className="excel-col-header">TRAZABILIDAD</th>
            </tr>

            {/* Sub-header row for CANTIDAD and UNIDAD */}
            <tr>
              <td className="excel-row-num">8</td>
              <th className="excel-col-header"></th>
              <th className="excel-col-header"></th>
              <th className="excel-col-header" style={{ fontSize: '11px', background: '#e9eef7' }}>CANTIDAD</th>
              <th className="excel-col-header" style={{ fontSize: '11px', background: '#e9eef7' }}>UNIDAD</th>
              <th className="excel-col-header" style={{ fontSize: '11px', background: '#e9eef7' }}>DOC. DIGITAL</th>
            </tr>
          </thead>

          <tbody>
            {itemsFiltrados.length === 0 ? (
              <tr>
                <td className="excel-row-num">9</td>
                <td colSpan="5" style={{ textAlign: 'center', padding: '30px', color: '#9ca3af' }}>
                  No se encontraron renglones para este cliente o filtro de año.
                </td>
              </tr>
            ) : (
              itemsFiltrados.map((it, idx) => {
                const excelLineNum = 9 + idx;
                const formattedQty = Number(it.cantidad).toLocaleString('es-VE');

                return (
                  <tr key={it.item_id || idx} style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#fafafa' }}>
                    {/* Excel Row Number on left */}
                    <td className="excel-row-num">{excelLineNum}</td>

                    {/* Column A: AÑO */}
                    <td className="excel-cell-year">{it.ano}</td>

                    {/* Column B: ARTICULO */}
                    <td className="excel-cell-article">
                      {it.articulo}
                    </td>

                    {/* Column C: CANTIDAD */}
                    <td className="excel-cell-qty">
                      {formattedQty}
                    </td>

                    {/* Column D: UNIDAD */}
                    <td className="excel-cell-unit">
                      {it.unidad}
                    </td>

                    {/* Action column: View/Download original digital file */}
                    <td style={{ textAlign: 'center', padding: '3px 8px' }}>
                      <button
                        onClick={() => onVerDocumento(it)}
                        title="Ver comprobante de pedido físico original escaneado"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          background: '#f0fdf4',
                          border: '1px solid #86efac',
                          color: '#166534',
                          borderRadius: '4px',
                          padding: '3px 7px',
                          fontSize: '11px',
                          fontWeight: '600',
                          cursor: 'pointer'
                        }}
                      >
                        <FileText size={12} color="#16a34a" />
                        <span>Ver PDF</span>
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

