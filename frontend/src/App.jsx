import React, { useState, useEffect } from 'react';
import ExcelHeader from './components/ExcelHeader';
import HistoricoTable from './components/HistoricoTable';
import ExcelTabBar from './components/ExcelTabBar';
import DocumentModal from './components/DocumentModal';
import RagModal from './components/RagModal';

export default function App() {
  const [clientes, setClientes] = useState([]);
  const [clienteActivo, setClienteActivo] = useState(null);
  const [items, setItems] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [filtroAno, setFiltroAno] = useState('');
  const [busqueda, setBusqueda] = useState('');
  
  // Modales
  const [isRagOpen, setIsRagOpen] = useState(false);
  const [isDocsOpen, setIsDocsOpen] = useState(false);
  const [docSeleccionado, setDocSeleccionado] = useState(null);

  // 1. Cargar clientes disponibles
  useEffect(() => {
    fetchClientes();
  }, []);

  // 2. Cargar items cuando cambia el cliente activo o el año
  useEffect(() => {
    if (clienteActivo) {
      cargarHistorico(clienteActivo.id, filtroAno);
    }
  }, [clienteActivo, filtroAno]);

  const fetchClientes = async () => {
    try {
      const res = await fetch('/api/clientes');
      const data = await res.json();
      if (data.success && data.data.length > 0) {
        setClientes(data.data);
        // Default: Orinoco Iron (código 101405 de la foto)
        const orinoco = data.data.find(c => c.codigo_cliente === '101405') || data.data[0];
        setClienteActivo(orinoco);
      }
    } catch (err) {
      console.error('Error cargando clientes:', err);
    }
  };

  const cargarHistorico = async (clienteId, ano) => {
    try {
      setCargando(true);
      let url = `/api/historico?clienteId=${clienteId}`;
      if (ano) url += `&ano=${ano}`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.success) {
        setItems(data.data);
      }
    } catch (err) {
      console.error('Error cargando histórico:', err);
    } finally {
      setCargando(false);
    }
  };

  const handleVerDocumento = (item) => {
    setDocSeleccionado(item);
    setIsDocsOpen(true);
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: '#f3f4f6' }}>
      
      {/* Header corporativo MAMUSA con logos y herramientas */}
      <ExcelHeader
        onOpenRag={() => setIsRagOpen(true)}
        onOpenDocs={() => {
          setDocSeleccionado(null);
          setIsDocsOpen(true);
        }}
        clienteActual={clienteActivo}
        totalRegistros={items.length}
      />

      {/* Tabla con la vista idéntica al Excel de la foto */}
      <main style={{ flex: 1 }}>
        <HistoricoTable
          cliente={clienteActivo}
          items={items}
          filtroAno={filtroAno}
          setFiltroAno={setFiltroAno}
          busqueda={busqueda}
          setBusqueda={setBusqueda}
          onVerDocumento={handleVerDocumento}
        />
      </main>

      {/* Pestañas de hoja de cálculo en la parte inferior */}
      <ExcelTabBar
        clientes={clientes}
        clienteActivo={clienteActivo}
        onSelectCliente={(c) => {
          setClienteActivo(c);
          setFiltroAno('');
          setBusqueda('');
        }}
      />

      {/* Modal de visualización y descarga de documentos físicos originales */}
      <DocumentModal
        isOpen={isDocsOpen}
        onClose={() => setIsDocsOpen(false)}
        selectedItem={docSeleccionado}
      />

      {/* Modal de búsqueda y consulta semántica RAG */}
      <RagModal
        isOpen={isRagOpen}
        onClose={() => setIsRagOpen(false)}
      />

    </div>
  );
}

