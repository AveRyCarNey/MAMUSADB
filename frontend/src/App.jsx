import React, { useState } from 'react';
import Navbar from './components/Navbar';
import ResumenModulo from './components/ResumenModulo';
import OrdenesCompraCRUD from './components/OrdenesCompraCRUD';
import TomosModulo from './components/TomosModulo';

export default function App() {
  const [moduloActivo, setModuloActivo] = useState('resumen');
  const [ordenEditarId, setOrdenEditarId] = useState(null);

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: '#f3f4f6' }}>
      
      {/* Barra de navegación superior */}
      <Navbar
        moduloActivo={moduloActivo}
        setModuloActivo={setModuloActivo}
      />

      {/* Renderizado de Módulos */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        {moduloActivo === 'resumen' && (
          <ResumenModulo
            onIrAOrdenes={() => setModuloActivo('ordenes')}
            onCrearOrden={() => setModuloActivo('ordenes')}
          />
        )}

        {moduloActivo === 'ordenes' && (
          <OrdenesCompraCRUD
            ordenEditarId={ordenEditarId}
            onOrdenEditarConsumida={() => setOrdenEditarId(null)}
          />
        )}

        {moduloActivo === 'tomos' && (
          <TomosModulo
            onEditarOrden={(id) => {
              setOrdenEditarId(id);
              setModuloActivo('ordenes');
            }}
          />
        )}
      </main>

    </div>
  );
}
