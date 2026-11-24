'use strict';
/*
  Sonda de construcción de MATCH.

  Ya demostramos (tools/volcar_vocab_y_cobertura.cjs) que el índice NO está
  desincronizado: cobertura 100%, términos huérfanos 0, rebuild no cambia nada.
  Por tanto el cero de resultados tiene que estar en la cadena MATCH o en la
  sintaxis de FTS5.

  Esta sonda, sobre una COPIA de la base real:
    1. imprime la cadena MATCH que construye busquedaLexica para cada consulta
    2. ejecuta esa cadena cruda y reporta filas / error
    3. ejecuta variantes de referencia (sin prefijo, sin columna, término único)
    4. prueba en una tabla en memoria si FTS5 admite prefijo sobre frase de
       varios términos ("a b"*)
*/

const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const os = require('os');
const path = require('path');

const lexico = require('../services/busquedaLexica.js');

const DB_REAL = path.resolve(__dirname, '..', 'mamusa_guayana.db');
const copia = path.join(os.tmpdir(), `sonda_match_${process.pid}.db`);
for (const sufijo of ['', '-wal', '-shm']) {
  if (fs.existsSync(`${DB_REAL}${sufijo}`)) fs.copyFileSync(`${DB_REAL}${sufijo}`, `${copia}${sufijo}`);
}

const db = new DatabaseSync(copia);

function titulo(t) {
  console.log('\n' + '='.repeat(74));
  console.log(t);
  console.log('='.repeat(74));
}

// ---------------------------------------------------------------------------
// 1) ¿Qué cadenas MATCH genera realmente el servicio?
// ---------------------------------------------------------------------------
const CONSULTAS = [
  'Ferrominera',
  'ferrominera',
  'espirometria',
  'espirometría',
  'espirometrica',
  'espiro',
  'MM-5925',
  'mm-5925',
  '10_080',
  'carbon_orca',
  'Pedidos Pendientes por Despachar 2018',
  'cláusulas',
  'año',
  'orinoco iron',
  '11117001300',
  '111170013001',
  'b',
  '',
  '   ',
  'AND OR NOT',
  '"',
];

titulo('1) cadena MATCH generada por construirMatch + resultado crudo');
for (const q of CONSULTAS) {
  const { match, terminos, normalizado } = lexico.construirMatch(q, { prefijo: true });
  console.log(`\nconsulta=${JSON.stringify(q)}  normalizado=${JSON.stringify(normalizado)}  terminos=${terminos.length}`);
  console.log(`  MATCH = ${JSON.stringify(match)}`);
  if (!match) {
    console.log('  -> MATCH vacío: el servicio sale antes de consultar FTS');
    continue;
  }
  try {
    const filas = db.prepare(`SELECT rowid FROM ${lexico.FTS_TABLE} WHERE ${lexico.FTS_TABLE} MATCH ?`).all(match);
    console.log(`  -> filas MATCH global = ${filas.length}`);
    for (const col of ['contenido_texto', 'metadata_json']) {
      const mCol = lexico.construirMatch(q, { prefijo: true, columna: col }).match;
      if (!mCol) continue;
      let n = 'ERR';
      try {
        n = db.prepare(`SELECT rowid FROM ${lexico.FTS_TABLE} WHERE ${lexico.FTS_TABLE} MATCH ?`).all(mCol).length;
      } catch (e) {
        n = `ERR: ${e.message}`;
      }
      console.log(`     ${col} -> ${n}`);
    }
  } catch (e) {
    console.log(`  -> ERROR FTS5: ${e.message}`);
  }
}

// ---------------------------------------------------------------------------
// 2) Variantes de referencia: mismo texto, sintaxis más simple
// ---------------------------------------------------------------------------
titulo('2) variantes de sintaxis sobre las mismas consultas');
const VARIANTES = [
  'Ferrominera',
  'espirometria',
  'MM-5925',
  'Pedidos Pendientes por Despachar 2018',
  '11117001300',
];
for (const q of VARIANTES) {
  const norm = lexico.normalizarParaLexico(q);
  const terms = norm.split(' ').filter(Boolean);
  const pruebas = [
    ['frase sin prefijo', `"${norm}"`],
    ['frase con prefijo', `"${norm}"*`],
    ['terminos sueltos con prefijo, OR', terms.map((t) => `"${t}"*`).join(' OR ')],
    ['terminos sueltos sin prefijo, AND', terms.map((t) => `"${t}"`).join(' AND ')],
    ['termino 1 solo con prefijo', terms.length ? `"${terms[0]}"*` : ''],
    ['prefijo sin comillas', terms.length ? `${terms[0]}*` : ''],
  ];
  console.log(`\nconsulta=${JSON.stringify(q)}  terminos=${JSON.stringify(terms)}`);
  for (const [etiqueta, m] of pruebas) {
    if (!m) continue;
    try {
      const filas = db.prepare(`SELECT rowid FROM ${lexico.FTS_TABLE} WHERE ${lexico.FTS_TABLE} MATCH ?`).all(m);
      console.log(`  ${etiqueta.padEnd(34)} ${JSON.stringify(m).padEnd(52)} filas=${filas.length}`);
    } catch (e) {
      console.log(`  ${etiqueta.padEnd(34)} ${JSON.stringify(m).padEnd(52)} ERROR: ${e.message}`);
    }
  }
}

// ---------------------------------------------------------------------------
// 3) ¿FTS5 admite "a b"* (prefijo sobre frase multi-término)?
//    Es exactamente lo que hace construirMatch cuando prefijo=true.
// ---------------------------------------------------------------------------
titulo('3) prueba de sintaxis FTS5 en tabla en memoria');
const mem = new DatabaseSync(':memory:');
mem.exec('CREATE VIRTUAL TABLE t USING fts5(a, b, tokenize="unicode61 remove_diacritics 2")');
mem.exec("INSERT INTO t(a, b) VALUES ('mm 5925 pedido pendiente', '{\"cliente\":\"orinoco iron\"}')");
mem.exec("INSERT INTO t(a, b) VALUES ('espirometrica basal volumen', '{}')");

const PRUEBAS_SINTAXIS = [
  ['frase exacta', '"mm 5925"'],
  ['frase con estrella', '"mm 5925"*'],
  ['frase larga con estrella', '"mm 5925 pedido"*'],
  ['estrella sobre ultimo termino de frase', '"mm 5925 ped"*'],
  ['terminos con estrella sueltos', 'mm* AND 5925*'],
  ['estrella sola', 'espiro*'],
  ['frase con columna', 'a : "mm 5925"*'],
  ['frase con columna y espacio', 'a : "mm 5925" *'],
];
for (const [etiqueta, m] of PRUEBAS_SINTAXIS) {
  try {
    const filas = mem.prepare('SELECT rowid FROM t WHERE t MATCH ?').all(m);
    console.log(`  ${etiqueta.padEnd(36)} ${JSON.stringify(m).padEnd(28)} filas=${filas.length}`);
  } catch (e) {
    console.log(`  ${etiqueta.padEnd(36)} ${JSON.stringify(m).padEnd(28)} ERROR: ${e.message}`);
  }
}

// ---------------------------------------------------------------------------
// 4) buscarLexico tal como lo llama la ruta
// ---------------------------------------------------------------------------
titulo('4) buscarLexico / buscarLexicamente sobre la copia real');
for (const q of CONSULTAS) {
  const r = lexico.buscarLexico(db, q, { limite: 5 });
  const ids = r.hits.map((h) => h.id).join(',');
  console.log(
    `${JSON.stringify(q).padEnd(42)} disponible=${r.disponible} hits=${String(r.hits.length).padStart(2)} ` +
      `terminos=${JSON.stringify(r.terminos)} ids=[${ids}]${r.motivo ? ' motivo=' + r.motivo : ''}`
  );
}

db.close();
mem.close();
fs.rmSync(copia, { force: true });
for (const s of ['-wal', '-shm']) fs.rmSync(`${copia}${s}`, { force: true });
console.log('\n(copia temporal eliminada)');
