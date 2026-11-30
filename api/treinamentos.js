// API dos Treinamentos (Vercel Function), no mesmo Postgres do Neon que os vídeos.
// Cada treinamento é um link (gravação, pasta no Drive, página do treinamento…).
//
// GET  /api/treinamentos                       -> { treinamentos: [...] }
// POST /api/treinamentos { acao: 'salvar',  treinamento }
// POST /api/treinamentos { acao: 'excluir', id }

const { DB_URL, sql, str } = require('./_db');

const MAX_TREINAMENTOS = 2000;

// Erro com mensagem para mostrar ao usuário (os demais viram uma mensagem genérica).
const aviso = msg => Object.assign(new Error(msg), { aviso: true });
// Texto de várias linhas: mantém as quebras de linha.
const texto = (v, max) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim().slice(0, max) : '');

let ready = null;
function setup() {
  ready ??= sql(`CREATE TABLE IF NOT EXISTS treinamentos (
      id text PRIMARY KEY, titulo text NOT NULL, url text NOT NULL,
      categoria text NOT NULL DEFAULT '', descricao text NOT NULL DEFAULT '',
      criado_em bigint NOT NULL)`).catch(e => { ready = null; throw e; });
  return ready;
}

function clean(t) {
  if (!t || typeof t !== 'object') throw aviso('Treinamento inválido.');
  const v = {
    id: str(t.id, 40), titulo: str(t.titulo, 160), url: str(t.url, 2000),
    categoria: str(t.categoria, 60), descricao: texto(t.descricao, 1000),
    criadoEm: Number.isFinite(t.criadoEm) ? Math.trunc(t.criadoEm) : Date.now(),
  };
  if (!/^[a-z0-9]{4,40}$/i.test(v.id)) throw aviso('Identificador inválido.');
  if (!v.titulo) throw aviso('Informe o título.');
  if (!/^https?:\/\/\S+$/i.test(v.url)) throw aviso('O link precisa começar com https://');
  return v;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!DB_URL) return res.status(500).json({ erro: 'Banco de dados não configurado.' });
  try {
    await setup();

    if (req.method === 'GET') {
      const rows = await sql('SELECT * FROM treinamentos ORDER BY criado_em DESC');
      return res.status(200).json({
        treinamentos: rows.map(r => ({
          id: r.id, titulo: r.titulo, url: r.url, categoria: r.categoria, descricao: r.descricao,
          criadoEm: Number(r.criado_em),
        })),
      });
    }

    if (req.method !== 'POST') return res.status(405).json({ erro: 'Método não permitido.' });
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});

    switch (b.acao) {
      case 'salvar': {
        const t = clean(b.treinamento);
        const [existe] = await sql('SELECT 1 FROM treinamentos WHERE id=$1', [t.id]);
        if (!existe) {
          const [{ total }] = await sql('SELECT count(*)::int AS total FROM treinamentos');
          if (total >= MAX_TREINAMENTOS) throw aviso(`Limite de ${MAX_TREINAMENTOS} treinamentos atingido.`);
        }
        await sql(`INSERT INTO treinamentos (id, titulo, url, categoria, descricao, criado_em)
          VALUES ($1,$2,$3,$4,$5,$6)
          ON CONFLICT (id) DO UPDATE SET titulo=$2, url=$3, categoria=$4, descricao=$5`,
          [t.id, t.titulo, t.url, t.categoria, t.descricao, t.criadoEm]);
        break;
      }
      case 'excluir':
        await sql('DELETE FROM treinamentos WHERE id=$1', [str(b.id, 40)]);
        break;
      default:
        return res.status(400).json({ erro: 'Ação desconhecida.' });
    }
    return res.status(200).json({ ok: true });
  } catch (e) {
    if (!e.aviso) console.error(e);
    return res.status(e.aviso ? 400 : 500).json({ erro: e.aviso ? e.message : 'Não foi possível acessar o banco de dados.' });
  }
};
