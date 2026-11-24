/**
 * Embeddings opcionales con Gemini.
 *
 * El sistema funciona sin esto (búsqueda léxica normalizada). Si hay
 * GEMINI_API_KEY y los chunks tienen vector, el RAG suma similitud semántica.
 *
 * Configuración (.env):
 *   GEMINI_EMBED_MODEL=text-embedding-004
 *   ENABLE_EMBEDDINGS=0        # desactiva la consulta semántica en runtime
 */
const EMBED_MODEL = process.env.GEMINI_EMBED_MODEL || 'text-embedding-004';
const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
const MAX_CHARS = 8000; // límite prudente por fragmento
const TIMEOUT_MS = 30000;

function apiKey() {
  return process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || null;
}

/**
 * Genera el vector de un texto.
 * @param {string} texto
 * @param {'RETRIEVAL_DOCUMENT'|'RETRIEVAL_QUERY'} taskType
 * @returns {Promise<number[]|null>} null si no hay clave o no hay texto.
 */
async function generarEmbedding(texto, taskType = 'RETRIEVAL_DOCUMENT') {
  const key = apiKey();
  const limpio = String(texto || '').trim().slice(0, MAX_CHARS);
  if (!key || !limpio) return null;

  const url = `${BASE_URL}/models/${EMBED_MODEL}:embedContent?key=${encodeURIComponent(key)}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    body: JSON.stringify({
      model: `models/${EMBED_MODEL}`,
      content: { parts: [{ text: limpio }] },
      taskType,
    }),
  });

  if (!resp.ok) {
    const detalle = (await resp.text()).slice(0, 240);
    throw new Error(`Embedding HTTP ${resp.status}: ${detalle}`);
  }

  const json = await resp.json();
  const valores = json?.embedding?.values;
  return Array.isArray(valores) && valores.length ? valores : null;
}

/** Similitud coseno entre dos vectores. Devuelve 0 si no son comparables. */
function similitudCoseno(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) {
    return 0;
  }
  let producto = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    producto += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return producto / (Math.sqrt(normA) * Math.sqrt(normB));
}

module.exports = { generarEmbedding, similitudCoseno, EMBED_MODEL };
