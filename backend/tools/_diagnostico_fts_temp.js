import { getDB } from "../db/conexion.js";
import { normalizarParaLexico, escaparTermino, construirMatch } from "../services/busquedaLexica.js";

const db = getDB();
const sql = (q) => { try { return db.prepare(q).all(); } catch (e) { return { error: e.message }; } };

// 1. Version de SQLite
console.log("== version SQLite ==", sql("SELECT sqlite_version() AS v")[0]?.v);

// 2. Estado de la copia de prueba
console.log("\n== copia: conteos ==");
console.log(sql("SELECT (SELECT COUNT(*) FROM rag_document_chunk) AS contenido, (SELECT COUNT(*) FROM rag_document_chunk_fts_docsize) AS docsize"));

// 3. integrity-check de FTS5 (diagnóstico real de desincronización)
console.log("\n== copia: INSERT integrity-check ==");
try {
  db.prepare("INSERT INTO rag_document_chunk_fts(rag_document_chunk_fts) VALUES('integrity-check')").run();
  console.log("integrity-check OK (no lanzó error)");
} catch (e) {
  console.log("integrity-check FALLÓ:", e.message);
}

// 4. Términos presentes en el índice (via FTS5 'langid'? usar fts5vocab virtual table en memoria)
console.log("\n== copia: términos que realmente están en el índice ==");
db.prepare("CREATE VIRTUAL TABLE IF NOT EXISTS main.tmp_vocab USING fts5vocab(rag_document_chunk_fts, 'row')").exec();
const vocab = sql("SELECT term, n, documents FROM main.tmp_vocab ORDER BY n DESC LIMIT 20");
console.log("vocab total:", sql("SELECT COUNT(*) AS c FROM main.tmp_vocab")[0]?.c);
console.log(vocab);

// 5. Búsquedas de control
console.log("\n== copia: MATCH de control ==");
for (const q of ['"espirometria"', '"espirometria"*', 'espirometria', 'paciente', '"24228"', 'contenido_texto : espirometria']) {
  const r = sql(`SELECT id FROM main.rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ?`, );
}
console.log("(se omite, ver abajo)");

for (const q of ['"espirometria"', '"espirometria"*', 'espirometria', 'paciente', '"24228"', 'contenido_texto : espirometria']) {
  let rows;
  try { rows = db.prepare("SELECT id FROM main.rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ?").all(q); }
  catch (e) { rows = { error: e.message }; }
  console.log(JSON.stringify(q), "=>", Array.isArray(rows) ? rows.length + " hits " + rows.map(r => r.id).join(",") : rows);
}

// 6. Qué hay realmente en el contenido
console.log("\n== copia: contenido real con espirometría ==");
console.log(sql("SELECT id, substr(contenido_texto,1,60) AS txt FROM rag_document_chunk WHERE contenido_texto LIKE '%espirom%' LIMIT 5"));
console.log(sql("SELECT id, metadata_json FROM rag_document_chunk WHERE id IN (24,25)"));

db.close();
