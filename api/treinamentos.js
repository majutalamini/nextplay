// API dos Treinamentos (Vercel Function), no mesmo Postgres do Neon que os vídeos.
//
// Um treinamento tem um arquivo anexado, um link, ou os dois. O arquivo fica no banco
// dividido em partes de até 2 MB (em base64), porque a Vercel limita cada requisição e
// cada resposta a 4,5 MB: o navegador envia parte por parte e, ao baixar, junta tudo.
//
// GET  /api/treinamentos                      -> { treinamentos: [...] }
// GET  /api/treinamentos?arquivo=ID&parte=N   -> bytes da parte N do arquivo
// POST /api/treinamentos { acao: 'parte',   arquivo, n, dados }   (envia uma parte, dados em base64)
// POST /api/treinamentos { acao: 'salvar',  treinamento }          (depois de enviar todas as partes)
// POST /api/treinamentos { acao: 'excluir', id }

const { DB_URL, sql, str } = require('./_db');

const MB = 1024 * 1024;
const PARTE = 2 * MB;              // tamanho de cada parte (o navegador usa o mesmo valor)
const MAX_ARQUIVO = 20 * MB;       // por arquivo
const MAX_TOTAL = 300 * MB;        // soma de todos os arquivos, para não lotar o banco
const MAX_PARTES = MAX_ARQUIVO / PARTE;
const MAX_TREINAMENTOS = 1000;
const UM_DIA = 24 * 60 * 60 * 1000;

// Erro com mensagem para mostrar ao usuário (os demais viram uma mensagem genérica).
const aviso = msg => Object.assign(new Error(msg), { aviso: true });
const idOk = v => /^[a-z0-9]{4,40}$/i.test(v);
// Texto de várias linhas: mantém as quebras de linha.
const texto = (v, max) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim().slice(0, max) : '');

let ready = null;
function setup() {
  ready ??= (async () => {
    await sql(`CREATE TABLE IF NOT EXISTS treinamentos (
      id text PRIMARY KEY, titulo text NOT NULL, categoria text NOT NULL DEFAULT '',
      descricao text NOT NULL DEFAULT '', url text NOT NULL DEFAULT '',
      arquivo_id text UNIQUE, arquivo_nome text, arquivo_tipo text, arquivo_tamanho bigint, arquivo_partes int,
      criado_em bigint NOT NULL)`);
    await sql(`CREATE TABLE IF NOT EXISTS treinamento_partes (
      arquivo_id text NOT NULL, n int NOT NULL, dados text NOT NULL, criado_em bigint NOT NULL,
      PRIMARY KEY (arquivo_id, n))`);
  })().catch(e => { ready = null; throw e; });
  return ready;
}

function clean(t) {
  if (!t || typeof t !== 'object') throw aviso('Treinamento inválido.');
  const v = {
    id: str(t.id, 40), titulo: str(t.titulo, 160), categoria: str(t.categoria, 60),
    url: str(t.url, 2000), descricao: texto(t.descricao, 1000),
    criadoEm: Number.isFinite(t.criadoEm) ? Math.trunc(t.criadoEm) : Date.now(),
    arquivo: null,
  };
  if (!idOk(v.id)) throw aviso('Identificador inválido.');
  if (!v.titulo) throw aviso('Informe o título.');
  if (v.url && !/^https?:\/\/\S+$/i.test(v.url)) throw aviso('O link precisa começar com https://');
  const a = t.arquivo;
  if (a && typeof a === 'object') {
    const tamanho = Math.trunc(Number(a.tamanho));
    v.arquivo = { id: str(a.id, 40), nome: str(a.nome, 200), tipo: str(a.tipo, 100), tamanho, partes: Math.ceil(tamanho / PARTE) };
    if (!idOk(v.arquivo.id) || !v.arquivo.nome) throw aviso('Arquivo inválido.');
    if (!(tamanho > 0 && tamanho <= MAX_ARQUIVO)) throw aviso(`O arquivo precisa ter até ${MAX_ARQUIVO / MB} MB.`);
  }
  if (!v.url && !v.arquivo) throw aviso('Anexe um arquivo ou informe um link.');
  return v;
}

async function salvar(t) {
  const [antigo] = await sql('SELECT arquivo_id, arquivo_nome, arquivo_tipo, arquivo_tamanho, arquivo_partes FROM treinamentos WHERE id=$1', [t.id]);
  if (!antigo) {
    const [{ total }] = await sql('SELECT count(*)::int AS total FROM treinamentos');
    if (total >= MAX_TREINAMENTOS) throw aviso(`Limite de ${MAX_TREINAMENTOS} treinamentos atingido.`);
  }
  const mesmoArquivo = t.arquivo && antigo && t.arquivo.id === antigo.arquivo_id;
  if (mesmoArquivo) {
    // Arquivo já salvo: vale o que está no banco, não o que veio do navegador.
    t.arquivo = { id: antigo.arquivo_id, nome: antigo.arquivo_nome, tipo: antigo.arquivo_tipo,
      tamanho: Number(antigo.arquivo_tamanho), partes: antigo.arquivo_partes };
  } else if (t.arquivo) {
    const a = t.arquivo;
    const [{ usado }] = await sql('SELECT count(*)::int AS usado FROM treinamentos WHERE arquivo_id=$1', [a.id]);
    if (usado) throw aviso('Arquivo inválido.');
    const [{ total }] = await sql('SELECT count(*)::int AS total FROM treinamento_partes WHERE arquivo_id=$1 AND n < $2', [a.id, a.partes]);
    if (total !== a.partes) throw aviso('O envio do arquivo não terminou. Tente salvar de novo.');
    const [{ soma }] = await sql('SELECT coalesce(sum(arquivo_tamanho), 0)::bigint AS soma FROM treinamentos WHERE id<>$1', [t.id]);
    if (Number(soma) + a.tamanho > MAX_TOTAL) throw aviso(`Sem espaço: os arquivos somados podem ter até ${MAX_TOTAL / MB} MB. Exclua treinamentos antigos ou use um link.`);
  }
  const a = t.arquivo || {};
  await sql(`INSERT INTO treinamentos (id, titulo, categoria, descricao, url, arquivo_id, arquivo_nome, arquivo_tipo, arquivo_tamanho, arquivo_partes, criado_em)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
    ON CONFLICT (id) DO UPDATE SET titulo=$2, categoria=$3, descricao=$4, url=$5,
      arquivo_id=$6, arquivo_nome=$7, arquivo_tipo=$8, arquivo_tamanho=$9, arquivo_partes=$10`,
    [t.id, t.titulo, t.categoria, t.descricao, t.url, a.id ?? null, a.nome ?? null, a.tipo ?? null, a.tamanho ?? null, a.partes ?? null, t.criadoEm]);
  // Apaga o arquivo trocado/removido e partes de envios abandonados há mais de um dia.
  if (antigo?.arquivo_id && antigo.arquivo_id !== a.id) await sql('DELETE FROM treinamento_partes WHERE arquivo_id=$1', [antigo.arquivo_id]);
  await sql(`DELETE FROM treinamento_partes p WHERE p.criado_em < $1
    AND NOT EXISTS (SELECT 1 FROM treinamentos t WHERE t.arquivo_id = p.arquivo_id)`, [Date.now() - UM_DIA]);
}

async function parte(b) {
  const id = str(b.arquivo, 40), n = Number(b.n), dados = typeof b.dados === 'string' ? b.dados : '';
  if (!idOk(id) || !Number.isInteger(n) || n < 0 || n >= MAX_PARTES) throw aviso('Arquivo inválido.');
  if (!dados || dados.length > Math.ceil(PARTE / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(dados)) throw aviso('Arquivo inválido.');
  // Um arquivo já ligado a um treinamento não pode ser sobrescrito.
  const [usado] = await sql('SELECT 1 FROM treinamentos WHERE arquivo_id=$1', [id]);
  if (usado) throw aviso('Arquivo inválido.');
  await sql(`INSERT INTO treinamento_partes (arquivo_id, n, dados, criado_em) VALUES ($1,$2,$3,$4)
    ON CONFLICT (arquivo_id, n) DO UPDATE SET dados=$3, criado_em=$4`, [id, n, dados, Date.now()]);
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!DB_URL) return res.status(500).json({ erro: 'Banco de dados não configurado.' });
  try {
    await setup();

    if (req.method === 'GET') {
      const q = new URL(req.url, 'http://local').searchParams;
      if (q.has('arquivo')) {
        const [p] = await sql('SELECT dados FROM treinamento_partes WHERE arquivo_id=$1 AND n=$2',
          [str(q.get('arquivo'), 40), Math.trunc(Number(q.get('parte'))) || 0]);
        if (!p) return res.status(404).json({ erro: 'Arquivo não encontrado.' });
        res.setHeader('Content-Type', 'application/octet-stream');
        return res.status(200).send(Buffer.from(p.dados, 'base64'));
      }
      const rows = await sql('SELECT * FROM treinamentos ORDER BY criado_em DESC');
      return res.status(200).json({
        treinamentos: rows.map(r => ({
          id: r.id, titulo: r.titulo, categoria: r.categoria, descricao: r.descricao, url: r.url,
          criadoEm: Number(r.criado_em),
          arquivo: r.arquivo_id ? { id: r.arquivo_id, nome: r.arquivo_nome, tipo: r.arquivo_tipo || '',
            tamanho: Number(r.arquivo_tamanho), partes: r.arquivo_partes } : null,
        })),
      });
    }

    if (req.method !== 'POST') return res.status(405).json({ erro: 'Método não permitido.' });
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});

    switch (b.acao) {
      case 'parte':
        await parte(b);
        break;
      case 'salvar':
        await salvar(clean(b.treinamento));
        break;
      case 'excluir': {
        const id = str(b.id, 40);
        const [t] = await sql('DELETE FROM treinamentos WHERE id=$1 RETURNING arquivo_id', [id]);
        if (t?.arquivo_id) await sql('DELETE FROM treinamento_partes WHERE arquivo_id=$1', [t.arquivo_id]);
        break;
      }
      default:
        return res.status(400).json({ erro: 'Ação desconhecida.' });
    }
    return res.status(200).json({ ok: true });
  } catch (e) {
    if (!e.aviso) console.error(e);
    return res.status(e.aviso ? 400 : 500).json({ erro: e.aviso ? e.message : 'Não foi possível acessar o banco de dados.' });
  }
};
