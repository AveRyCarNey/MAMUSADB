import React, { useState } from 'react';
import Navbar from './components/Navbar';
import ResumenModulo from './components/ResumenModulo';
import HistoricoModulo from './components/HistoricoModulo';
import PedidosModulo from './components/PedidosModulo';
import TomosModulo from './components/TomosModulo';
import DigitalizarOcrModulo from './components/DigitalizarOcrModulo';
import RagModal from './components/RagModal';

export default function App() {
  const [moduloActivo, setModuloActivo] = useState('historico'); // default to the Excel table view from the photo
  const [isRagOpen, setIsRagOpen] = useState(false);

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: '#f3f4f6' }}>
      
      {/* Barra de navegación superior con MAMUSA, 65 Años y selector de módulos */}
      <Navbar
        moduloActivo={moduloActivo}
        setModuloActivo={setModuloActivo}
        onOpenRag={() => setIsRagOpen(true)}
      />

      {/* Renderizado del Módulo Activo */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        {moduloActivo === 'resumen' && (
          <ResumenModulo
            onIrAPedidos={() => setModuloActivo('pedidos')}
            onIrAHistorico={() => setModuloActivo('historico')}
          />
        )}

        {moduloActivo === 'historico' && (
          <HistoricoModulo />
        )}

        {moduloActivo === 'pedidos' && (
          <PedidosModulo />
        )}

        {moduloActivo === 'tomos' && (
          <TomosModulo />
        )}

        {moduloActivo === 'ocr' && (
          <DigitalizarOcrModulo />
        )}
      </div>

      {/* Modal Asistente RAG */}
      <RagModal
        isOpen={isRagOpen}
        onClose={() => setIsRagOpen(false)}
      />

    </div>
  );
}
