/**
 * Resolución de cliente por nombre/RIF, evitando atribuciones erróneas.
 *
 * Regla clave: un token genérico ("ORINOCO", "MATANZAS") no basta para
 * identificar a un cliente, porque aparece en varios (Orinoco Iron,
 * Carbonorca, Ferrominera). Solo se aceptan tokens que identifiquen a
 * un único cliente o una coincidencia directa del nombre completo.
 */

const GENERICOS = new Set([
  'orinoco', 'matanzas', 'guayana', 'venezuela', 'caroni', 'caroní',
  'central', 'oriente', 'nacional', 'industrial', 'empresa', 'grupo',
  'complejo', 'siderurgica', 'siderúrgica', 'minera', 'planta',
]);

const VACIAS = new Set([
  'para', 'del', 'los', 'las', 'de', 'la', 'el', 'y', 'por', 'con',
  'cvg', 'ca', 'sa', 'scs', 'cia', 'compania',
]);

function normalizar(valor) {
  return String(valor || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function digitosRif(valor) {
  return String(valor || '').replace(/\D/g, '');
}

function clientePorIdentificar(db) {
  const hallado = db.prepare("SELECT id FROM cliente WHERE codigo_cliente = '000000'").get();
  if (hallado) return hallado.id;
  return db
    .prepare(
      `INSERT INTO cliente (codigo_cliente, rif, nombre_normalizado, alias_pestana, sector_industrial, direccion_fiscal)
       VALUES ('000000', 'J-00000000-0', 'CLIENTE POR IDENTIFICAR', 'POR IDENTIFICAR', 'Sin clasificar', '')`
    )
    .run().lastInsertRowid;
}

function listarClientes(db) {
  return db
    .prepare('SELECT id, codigo_cliente, rif, nombre_normalizado, alias_pestana FROM cliente')
    .all()
    .filter((c) => c.codigo_cliente !== '000000')
    .map((c) => ({
      ...c,
      nombreNorm: normalizar(c.nombre_normalizado),
      aliasNorm: normalizar(c.alias_pestana),
      rifDigitos: digitosRif(c.rif),
    }));
}

/**
 * @param {object} db  instancia node:sqlite
 * @param {{nombre?: string, rif?: string}} datos
 * @returns {number} id del cliente (o el de "POR IDENTIFICAR")
 */
function resolverCliente(db, { nombre, rif } = {}) {
  const clientes = listarClientes(db);

  // 1) RIF: la señal más fiable.
  const rifBuscado = digitosRif(rif);
  if (rifBuscado.length >= 6) {
    const porRif = clientes.find((c) => c.rifDigitos && c.rifDigitos === rifBuscado);
    if (porRif) return porRif.id;
  }

  if (!nombre) return clientePorIdentificar(db);

  const norm = normalizar(nombre);
  if (!norm) return clientePorIdentificar(db);

  // 2) Coincidencia directa del nombre (contenido en cualquiera de los dos sentidos).
  const directo = clientes.find(
    (c) => c.nombreNorm && (c.nombreNorm.includes(norm) || norm.includes(c.nombreNorm))
  );
  if (directo) return directo.id;

  // 3) Tokens distintivos: solo cuentan si identifican a un único cliente.
  const tokens = [...new Set(norm.split(' ').filter((t) => t.length >= 4 && !VACIAS.has(t) && !GENERICOS.has(t)))];

  const conteo = new Map();
  for (const token of tokens) {
    const coincidencias = clientes.filter((c) => `${c.nombreNorm} ${c.aliasNorm}`.includes(token));
    if (coincidencias.length === 1) {
      const id = coincidencias[0].id;
      conteo.set(id, (conteo.get(id) || 0) + 1);
    }
  }

  let mejorId = null;
  let mejorConteo = 0;
  for (const [id, n] of conteo) {
    if (n > mejorConteo) {
      mejorId = id;
      mejorConteo = n;
    }
  }

  // Un solo token distintivo basta (p. ej. "CARBONES", "FIBRANOVA", "IRON").
  if (mejorId !== null && mejorConteo >= 1) return mejorId;

  return clientePorIdentificar(db);
}

module.exports = { resolverCliente, normalizar, clientePorIdentificar };
