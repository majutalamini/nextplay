// Acesso ao Postgres do Neon pela API HTTP, direto com fetch, sem dependências.
// O "_" no nome faz a Vercel não publicar este arquivo como rota; ele só é usado pelas outras APIs.

const DB_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL;

async function sql(query, params = []) {
  const host = new URL(DB_URL).hostname;
  const r = await fetch(`https://${host}/sql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Neon-Connection-String': DB_URL },
    body: JSON.stringify({ query, params }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.message || `Erro no banco (${r.status})`);
  return data.rows || [];
}

// Texto de uma linha: junta espaços e quebras de linha.
const str = (v, max) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');

// Texto de várias linhas (mensagens): mantém as quebras de linha e no máximo uma linha em branco seguida.
const txt = (v, max) => (typeof v === 'string'
  ? v.replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max)
  : '');

module.exports = { DB_URL, sql, str, txt };
