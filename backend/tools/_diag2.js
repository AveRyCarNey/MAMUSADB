'use strict';
// Diagnóstico temporal: vocabulario real y parity JS vs léxico (copia temporal).
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  CHUNKS_TABLE,
  normalizarParaLexico,
  buscarLexico,
  asegurarIndicesLexicos,
} = require('../services/busquedaLexica.js');

const BASE = path.resolve(__dirname, '..', 'mamusa_guayana.db');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mamusa-diag-'));
const copia = path.join(dir, 'c.db');
fs.copyFileSync(BASE, copia);

const db = new DatabaseSync(copia);
asegurarIndicesLexicos(db, { forzar: true, silencioso: true });

const filas = db.prepare(`SELECT id, contenido_texto, metadata_json FROM ${CHUNKS_TABLE}`).all();

// Vocabulario derivado del contenido real, con la misma normalización.
const vocab = new Map();
for (const f of [...filas, { contenido_texto: filas.map((x) => x.metadata_json ?? '').join(' '), metadata_json: '' }]) {
  const t = normalizarParaLexico(f.contenido_texto) + ' ' + normalizarParaLexico(f.metadata_json ?? '');
  for (const w of t.split(' ')) {
    if (w) vocab.set(w, (vocab.get(w) ?? 0) + 1);
  }
}
const keys = [...vocab.keys()].sort();
const interesa = keys.filter(
  (k) => k.startsWith('espirom') || k.startsWith('volumen') || k.startsWith('ferro') || k.startsWith('guayan') || k.startsWith('mm') || k.includes('5925')
);

function escaneoJS(consulta) {
  const terms = normalizarParaLexico(consulta).split(' ').filter(Boolean);
  return filas
    .filter((c) => {
      const t = normalizarParaLexico(c.contenido_texto) + ' ' + normalizarParaLexico(c.metadata_json ?? '');
      return terms.some((x) => t.includes(x));
    })
    .map((c) => c.id)
    .sort((a, b) => a - b);
}

const consultas = ['espirometría', 'MM-5925', 'volumen', 'guayana', 'espirometría forzada', 'espirometric'];
const comparativas = consultas.map((q) => {
  const js = escaneoJS(q);
  const r = buscarLexico(db, q, { limite: 500, alcance: 'completo' });
  const lex = r.hits.map((h) => h.id).sort((a, b) => a - b);
  const perdidos = js.filter((id) => !lex.includes(id));
  const extra = lex.filter((id) => !js.includes(id));
  return { consulta: q, js: js.length, lex: lex.length, perdidos, extra: extra.length, motivo: r.motivo };
});

// Qué términos exactos del vocabulario son buscables por MATCH exacto.
const muestreados = keys.filter((k) => k.length > 3).slice(0, 60);
const noBuscables = muestreados.filter((k) => buscarLexico(db, k, { prefijo: false, limite: 1 }).hits.length === 0);

fs.writeFileSync(
  path.join(__dirname, 'diag2.json'),
  JSON.stringify({ totalChunks: filas.length, vocabTotal: keys.size, interesa, comparativas, noBuscables }, null, 2),
  'utf8'
);
db.close();
fs.rmSync(dir, { recursive: true, force: true });
console.log('ok');
