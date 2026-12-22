// API dos Barras (respostas prontas do suporte), no mesmo Postgres do Neon que os vídeos.
// Cada barra tem título, categoria, texto e até 10 imagens. As imagens ficam numa tabela à parte
// e são servidas uma a uma, com cache longo, para a lista não trazer todas de novo a cada atualização.
//
// GET  /api/barras                         -> { barras: [...] }   (imagens: lista de ids)
// GET  /api/barras?img=ID                  -> a imagem
// POST /api/barras { acao: 'salvar',  barra }   (barra.imagens: [{ id, dados? }]; dados = data URL, só nas novas)
// POST /api/barras { acao: 'excluir', id }
// POST /api/barras { acao: 'copiado', id }

const { DB_URL, sql, str } = require('./_db');

const MAX_BARRAS = 2000;
const MAX_IMGS = 10;
const MAX_IMG = 1500000;  // tamanho máximo de cada imagem em data URL (~1,1 MB)
const ID = /^[a-z0-9]{4,40}$/i;
const DATA = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/;

// Erro com mensagem para mostrar ao usuário (os demais viram uma mensagem genérica).
const aviso = msg => Object.assign(new Error(msg), { aviso: true });
// Texto de várias linhas: mantém as quebras de linha e os espaços.
const texto = (v, max) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim().slice(0, max) : '');

let ready = null;
function setup() {
  ready ??= (async () => {
    await sql(`CREATE TABLE IF NOT EXISTS barras (
      id text PRIMARY KEY, titulo text NOT NULL, categoria text NOT NULL DEFAULT '',
      texto text NOT NULL DEFAULT '', imagens text NOT NULL DEFAULT '[]',
      criado_em bigint NOT NULL, copiado_em bigint)`);
    await sql(`CREATE TABLE IF NOT EXISTS barra_imagens (
      id text PRIMARY KEY, barra_id text NOT NULL, dados text NOT NULL, criado_em bigint NOT NULL)`);
    await sql('CREATE INDEX IF NOT EXISTS barra_imagens_barra ON barra_imagens (barra_id)');
  })().catch(e => { ready = null; throw e; });
  return ready;
}

function clean(b) {
  if (!b || typeof b !== 'object') throw aviso('Barra inválido.');
  const v = {
    id: str(b.id, 40), titulo: str(b.titulo, 160), categoria: str(b.categoria, 60), texto: texto(b.texto, 5000),
    criadoEm: Number.isFinite(b.criadoEm) ? Math.trunc(b.criadoEm) : Date.now(),
  };
  if (!ID.test(v.id)) throw aviso('Identificador inválido.');
  if (!v.titulo) throw aviso('Informe o título.');
  const imgs = Array.isArray(b.imagens) ? b.imagens : [];
  if (imgs.length > MAX_IMGS) throw aviso(`Cada barra aceita até ${MAX_IMGS} imagens.`);
  const vistos = new Set();
  v.imagens = imgs.map(i => {
    const id = str(i && i.id, 40);
    if (!ID.test(id) || vistos.has(id)) throw aviso('Imagem inválida.');
    vistos.add(id);
    if (i.dados == null) return { id, dados: null };
    if (typeof i.dados !== 'string' || i.dados.length > MAX_IMG || !DATA.test(i.dados)) throw aviso('Imagem inválida ou grande demais.');
    return { id, dados: i.dados };
  });
  if (!v.texto && !v.imagens.length) throw aviso('Escreva o texto ou adicione uma imagem.');
  return v;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!DB_URL) return res.status(500).json({ erro: 'Banco de dados não configurado.' });
  try {
    await setup();

    if (req.method === 'GET') {
      const img = new URL(req.url, 'http://local').searchParams.get('img');
      if (img) {
        const [r] = await sql('SELECT dados FROM barra_imagens WHERE id=$1', [str(img, 40)]);
        if (!r) return res.status(404).json({ erro: 'Imagem não encontrada.' });
        const virgula = r.dados.indexOf(',');
        res.setHeader('Content-Type', r.dados.slice(5, r.dados.indexOf(';')));
        // O id de cada imagem é único e ela nunca muda: o navegador pode guardar para sempre.
        res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
        return res.status(200).send(Buffer.from(r.dados.slice(virgula + 1), 'base64'));
      }
      const rows = await sql('SELECT id, titulo, categoria, texto, imagens, criado_em, copiado_em FROM barras ORDER BY criado_em DESC');
      return res.status(200).json({
        barras: rows.map(r => {
          let imagens = [];
          try { imagens = JSON.parse(r.imagens); } catch (e) {}
          return {
            id: r.id, titulo: r.titulo, categoria: r.categoria, texto: r.texto, imagens: Array.isArray(imagens) ? imagens : [],
            criadoEm: Number(r.criado_em), copiadoEm: r.copiado_em == null ? null : Number(r.copiado_em),
          };
        }),
      });
    }

    if (req.method !== 'POST') return res.status(405).json({ erro: 'Método não permitido.' });
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});

    switch (b.acao) {
      case 'salvar': {
        const v = clean(b.barra);
        const [existe] = await sql('SELECT 1 FROM barras WHERE id=$1', [v.id]);
        if (!existe) {
          const [{ total }] = await sql('SELECT count(*)::int AS total FROM barras');
          if (total >= MAX_BARRAS) throw aviso(`Limite de ${MAX_BARRAS} barras atingido.`);
        }
        for (const i of v.imagens) {
          if (i.dados) await sql(`INSERT INTO barra_imagens (id, barra_id, dados, criado_em) VALUES ($1,$2,$3,$4)
            ON CONFLICT (id) DO NOTHING`, [i.id, v.id, i.dados, Date.now()]);
        }
        // Mantém só as imagens que existem e são deste barra, na ordem enviada; apaga as removidas.
        const tem = new Set((await sql('SELECT id FROM barra_imagens WHERE barra_id=$1', [v.id])).map(r => r.id));
        const ids = v.imagens.map(i => i.id).filter(id => tem.has(id));
        await sql(`DELETE FROM barra_imagens WHERE barra_id=$1 AND id NOT IN (SELECT jsonb_array_elements_text($2::jsonb))`,
          [v.id, JSON.stringify(ids)]);
        await sql(`INSERT INTO barras (id, titulo, categoria, texto, imagens, criado_em)
          VALUES ($1,$2,$3,$4,$5,$6)
          ON CONFLICT (id) DO UPDATE SET titulo=$2, categoria=$3, texto=$4, imagens=$5`,
          [v.id, v.titulo, v.categoria, v.texto, JSON.stringify(ids), v.criadoEm]);
        break;
      }
      case 'excluir': {
        const id = str(b.id, 40);
        await sql('DELETE FROM barra_imagens WHERE barra_id=$1', [id]);
        await sql('DELETE FROM barras WHERE id=$1', [id]);
        break;
      }
      case 'copiado':
        await sql('UPDATE barras SET copiado_em=$2 WHERE id=$1', [str(b.id, 40), Date.now()]);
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
