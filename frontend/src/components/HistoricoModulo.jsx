import React, { useState, useEffect } from 'react';
import HistoricoTable from './HistoricoTable';
import ExcelTabBar from './ExcelTabBar';
import DocumentModal from './DocumentModal';

export default function HistoricoModulo() {
  const [clientes, setClientes] = useState([]);
  const [clienteActivo, setClienteActivo] = useState(null);
  const [items, setItems] = useState([]);
  const [filtroAno, setFiltroAno] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [isDocsOpen, setIsDocsOpen] = useState(false);
  const [itemSeleccionado, setItemSeleccionado] = useState(null);

  useEffect(() => {
    fetch('/api/clientes')
      .then(r => r.json())
      .then(d => {
        if (d.success && d.data.length > 0) {
          setClientes(d.data);
          const orinoco = d.data.find(c => c.codigo_cliente === '101405') || d.data[0];
          setClienteActivo(orinoco);
        }
      })
      .catch(console.error);
  }, []);

  useEffect(() => {
    if (clienteActivo) {
      let url = `/api/historico?clienteId=${clienteActivo.id}`;
      if (filtroAno) url += `&ano=${filtroAno}`;
      fetch(url)
        .then(r => r.json())
        .then(d => {
          if (d.success) setItems(d.data);
        })
        .catch(console.error);
    }
  }, [clienteActivo, filtroAno]);

  const handleVerDoc = (item) => {
    setItemSeleccionado(item);
    setIsDocsOpen(true);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
      <main style={{ flex: 1 }}>
        <HistoricoTable
          cliente={clienteActivo}
          items={items}
          filtroAno={filtroAno}
          setFiltroAno={setFiltroAno}
          busqueda={busqueda}
          setBusqueda={setBusqueda}
          onVerDocumento={handleVerDoc}
        />
      </main>

      {/* Pestañas de Excel al pie */}
      <ExcelTabBar
        clientes={clientes}
        clienteActivo={clienteActivo}
        onSelectCliente={(c) => {
          setClienteActivo(c);
          setFiltroAno('');
          setBusqueda('');
        }}
      />

      <DocumentModal
        isOpen={isDocsOpen}
        onClose={() => setIsDocsOpen(false)}
        selectedItem={itemSeleccionado}
      />
    </div>
  );
}

