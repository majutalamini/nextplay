// Biblioteca: vídeos (busca, categorias, cadastro e cópia com mensagem), treinamentos (links das gravações e materiais)
// e barras (respostas prontas com texto e imagens), com uma barra lateral para navegar entre as seções.
// Os componentes visuais (modais e toast) são do Bootstrap 5; aqui fica só a lógica da aplicação.
{
const $ = id => document.getElementById(id);
const DONOS_INICIAIS = ['Kauã', 'Maria Julia', 'Central de ajuda'];
const DEF_TPL = 'Confira esse vídeo que eu preparei sobre {titulo}:\n{link}';
const DEF_TPL_T = 'Segue o treinamento sobre {titulo}:\n{link}';
const STOP = new Set('de da do das dos o a os as e em no na nos nas um uma uns umas para pra por com como que se ao aos sobre video videos'.split(' '));
const ICON_COPY = '<svg class="ic" viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/></svg>';
const ICON_LINK = '<svg class="ic" viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>';
const ICON_OPEN = '<svg class="ic" viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
const ICON_EDIT = '<svg class="ic" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>';

let links = [], tpl = DEF_TPL, tplT = DEF_TPL_T, cat = '', editing = null, local = false, shown = [], loading = true, donos = [...DONOS_INICIAIS];

const bs = window.bootstrap;
const modal = id => bs ? bs.Modal.getOrCreateInstance($(id)) : null;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const words = s => norm(s).split(/[^a-z0-9]+/).filter(Boolean);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

function toast(t){
  $('toastMsg').textContent = t;
  if (bs) bs.Toast.getOrCreateInstance($('toast')).show();
}
function showErr(id, t){ const el=$(id); el.textContent=t; el.classList.toggle('d-none', !t); }

/* ---------- busca inteligente ---------- */
function lev(a,b){ if(Math.abs(a.length-b.length)>2) return 9; let p=[...Array(b.length+1).keys()];
  for(let i=1;i<=a.length;i++){ const c=[i]; for(let j=1;j<=b.length;j++) c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1)); p=c; } return p[b.length]; }

function score(l, toks){
  if(!toks.length) return {s:1,m:[]};
  const tw = words(l.titulo), ow = words((l.categoria||'')+' '+(l.tags||'')+' '+(l.dono||'')), hay = norm(l.titulo+' '+(l.categoria||'')+' '+(l.tags||'')+' '+(l.dono||''));
  let s=0, hit=0; const m=[];
  for(const t of toks){
    const tol = t.length>6 ? 2 : 1;
    let best=0, mark=null;
    for(const w of tw){ let v=0;
      if(w===t) v=4; else if(w.startsWith(t)) v=3;
      else if(t.length>=4 && (lev(t, w.slice(0,t.length+1))<=tol || lev(t,w)<=tol)) v=2;
      if(v>best){best=v;mark=w;} }
    if(!best) for(const w of ow){ if(w===t||w.startsWith(t)) best=Math.max(best,2.5); else if(t.length>=4&&lev(t,w)<=1) best=Math.max(best,1.5); }
    if(!best && t.length>=3 && hay.includes(t)) best=1;
    if(best){ hit++; s+=best; if(mark) m.push(mark); }
  }
  return {s: hit>=Math.ceil(toks.length*0.6) ? s+hit*3 : 0, m};
}

function highlight(text, marks){
  if(!marks.length) return esc(text);
  const n=[...text].map(c=>norm(c)); if(n.some(x=>x.length!==1)) return esc(text);
  const flat=n.join(''), on=new Array(flat.length).fill(false);
  for(const w of marks){ let i=-1; while((i=flat.indexOf(w,i+1))>-1){ if(i===0||!/[a-z0-9]/.test(flat[i-1])) for(let k=i;k<i+w.length;k++) on[k]=true; } }
  let out='', open=false;
  [...text].forEach((c,i)=>{ if(on[i]&&!open){out+='<mark>';open=true;} if(!on[i]&&open){out+='</mark>';open=false;} out+=esc(c); });
  return out+(open?'</mark>':'');
}

/* ---------- mensagem ---------- */
// *negrito* e _itálico_ (o mesmo padrão do WhatsApp) viram <strong>/<em> na versão HTML.
// Aplicado só ao modelo, antes de trocar as variáveis, para não mexer em "_" ou "*" de títulos e links.
function fmt(s){
  return s.replace(/\*([^*\s](?:[^*\n]*[^*\s])?)\*/g,'<strong>$1</strong>')
    .replace(/(^|[^\p{L}\p{N}_])_([^_\s](?:[^_\n]*[^_\s])?)_(?![\p{L}\p{N}_])/gmu,'$1<em>$2</em>');
}
const VARS=/\{(titulo|Titulo|link|categoria)\}/g;
// Texto da mensagem; com html=true devolve o HTML formatado (quebras de linha continuam como \n).
function message(l, modelo=tpl, html=false){
  const t=l.titulo||'';
  const low = t.length>1 && t[1]===t[1].toLowerCase() ? t[0].toLowerCase()+t.slice(1) : t;
  const raw = l.mensagem||modelo, url = l.url||'', e = html ? esc : s=>s;
  const v = {titulo:low, Titulo:t, link:url, categoria:l.categoria||''};
  const txt = (html ? fmt(esc(raw)) : raw).replace(VARS,(_,k)=>e(v[k]));
  // Garante que o link sempre vá junto, mesmo se a mensagem não tiver {link}
  return raw.includes('{link}') || !url ? txt : txt.trimEnd()+'\n'+e(url);
}
// HTML para a área de transferência: parágrafos nas linhas em branco e <br> nas quebras simples.
const paraHtml = h => h.split(/\n{2,}/).map(p=>`<p>${p.replace(/\n/g,'<br>')}</p>`).join('');

/* ---------- tela ---------- */
function cats(lista=links){ const m=new Map(); for(const l of lista){ const c=(l.categoria||'').trim()||'Sem categoria'; m.set(c,(m.get(c)||0)+1); } return [...m].sort((a,b)=>a[0].localeCompare(b[0],'pt-BR')); }
// Botões de filtro por categoria ("Todos" + uma por categoria, com a quantidade).
function chips(cs, total, atual){
  return [['',total],...cs].map(([c,n])=>{ const on=c===atual;
    return `<button type="button" class="btn btn-sm rounded-pill ${on?'btn-success':'btn-outline-secondary'}" data-c="${esc(c)}" aria-pressed="${on}">${c?esc(c):'Todos'} <span class="badge rounded-pill ${on?'text-bg-dark':'text-bg-secondary'} ms-1">${n}</span></button>`; }).join('');
}

// Deixa explícito na busca quando há um filtro de categoria: etiqueta dentro da barra e aviso logo abaixo,
// com quantos resultados ficaram de fora por causa do filtro.
function filtroVisivel(q, c, fora){
  const tag=$(q+'Filtro'), av=$(q+'Aviso');
  $(q).closest('.input-group').classList.toggle('filtrada', !!c);
  tag.hidden=av.hidden=!c;
  if(!c){ tag.innerHTML=av.innerHTML=''; return; }
  tag.innerHTML=`<span class="cor" style="--h:${hue(c)}"></span>${esc(c)}<span class="filtro-x" aria-hidden="true">×</span>`;
  tag.title=`Remover filtro de categoria “${c}”`; tag.setAttribute("aria-label", tag.title);
  av.innerHTML=`<svg class="ic" viewBox="0 0 24 24"><path d="M3 5h18l-7 8v6l-4-2v-4z"/></svg>Buscando só na categoria <strong>${esc(c)}</strong>${fora?` · ${fora} resultado${fora===1?'':'s'} em outras categorias`:''}<button type="button" class="btn btn-link btn-sm p-0 ms-2 align-baseline" data-limpa>Buscar em todas</button>`;
}
const naCat=(x,c)=>!c || ((x.categoria||'').trim()||'Sem categoria')===c;

function render(){
  const toks=words($('q').value.trim()).filter(w=>!STOP.has(w)), sort=$('sort').value, cs=cats();
  $('cats').innerHTML = chips(cs, links.length, cat);
  $('nVid').textContent = links.length || '';
  stats('count', loading, [[links.length,'vídeo','vídeos'], [cs.length,'categoria','categorias'], [new Set(links.map(l=>l.dono).filter(Boolean)).size,'dono','donos']]);

  const todos = links.map(l=>({l,...score(l,toks)})).filter(x=>x.s>0), r = todos.filter(x=>naCat(x.l,cat));
  filtroVisivel('q', cat, toks.length ? todos.length-r.length : 0);
  const by = {new:(a,b)=>(b.l.criadoEm||0)-(a.l.criadoEm||0), az:(a,b)=>a.l.titulo.localeCompare(b.l.titulo,'pt-BR'), used:(a,b)=>(b.l.copiadoEm||0)-(a.l.copiadoEm||0)};
  r.sort(sort==='rel' ? (toks.length ? (a,b)=>b.s-a.s||a.l.titulo.localeCompare(b.l.titulo,'pt-BR') : by.new) : by[sort]);
  shown = r.map(x=>x.l);
  $('info').textContent = toks.length||cat ? `${r.length} resultado${r.length===1?'':'s'}` : '';

  $('list').innerHTML = r.map(({l,m},i)=>`
    <article class="card video border rounded-4${i===0&&toks.length?' top':''}" data-id="${esc(l.id)}">
      <div class="card-body p-3 p-md-4">
        <div class="row g-3 align-items-center">
          <div class="col-lg">
            <div class="d-flex flex-wrap align-items-center gap-2 mb-1">
              <span class="badge rounded-pill text-bg-success">${esc(l.categoria||'Sem categoria')}</span>
              ${l.dono?`<span class="dono small text-body-secondary">${avatar(l.dono)}${esc(l.dono)}</span>`:''}
              ${i===0&&toks.length?'<span class="small text-success">Enter copia este</span>':''}
            </div>
            <h3 class="h6 fw-semibold mb-1">${highlight(l.titulo,m)}</h3>
            <div class="small text-body-secondary text-truncate url">${esc(l.url)}</div>
            <p class="small text-body-secondary mb-0 mt-2 msg">${message(l, tpl, true)}</p>
          </div>
          <div class="col-lg-auto d-flex flex-wrap gap-2">
            <button class="btn btn-success fw-semibold" data-a="msg">${ICON_COPY}Copiar mensagem com link</button>
            ${/^https:\/\//i.test(l.url)?`<a class="btn btn-outline-success" href="${esc(l.url)}" target="_blank" rel="noopener" aria-label="Abrir ${esc(l.titulo)}">${ICON_OPEN}Abrir</a>`:''}
            <button class="btn btn-link text-body-secondary" data-a="edit" aria-label="Editar ${esc(l.titulo)}">${ICON_EDIT}Editar</button>
          </div>
        </div>
      </div>
    </article>`).join('');

  $('empty').innerHTML = loading ? '' : !links.length
    ? `<div class="vazio rounded-4 text-center p-5 mt-2"><h2 class="h4 fw-bold">Sua biblioteca está vazia</h2><p class="text-body-secondary">Adicione o primeiro vídeo para a equipe encontrar tudo num lugar só.</p>
       <button class="btn btn-success fw-semibold" data-e="new">Novo vídeo</button></div>`
    : !r.length ? `<div class="vazio rounded-4 text-center p-5 mt-2"><h2 class="h5 fw-bold">Nada encontrado</h2><p class="text-body-secondary mb-0">${cat?`Nenhum resultado na categoria <strong>${esc(cat)}</strong>.`:'Tente outra palavra.'}</p>${cat?'<button type="button" class="btn btn-outline-light mt-3" data-limpa>Buscar em todas as categorias</button>':''}</div>` : '';
}

/* ---------- armazenamento ---------- */
// Na Vercel os dados ficam no banco (api/links.js); aberto direto do computador, no navegador.
const API='/api/links';
function persist(){ try{ localStorage.setItem('videoteca', JSON.stringify({links,tpl,tplT,donos})); }catch(e){} }
async function api(body, url=API){
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const d=await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(d.erro||'Não foi possível salvar. Tente de novo.');
  return d;
}
function putLocal(l){ const i=links.findIndex(x=>x.id===l.id); i>-1?links[i]=l:links.push(l); }
async function saveLink(l){ if(!local) await api({acao:'salvar',link:l}); putLocal(l); if(local) persist(); render(); }
async function saveMany(ls){ if(!local) await api({acao:'importar',links:ls}); ls.forEach(putLocal); if(local) persist(); render(); }
async function delLink(id){ if(!local) await api({acao:'excluir',id}); links=links.filter(x=>x.id!==id); if(local) persist(); render(); }
async function saveTpl(t, tipo){
  if(!local) await api({acao:'modelo',texto:t,tipo});
  if(tipo==='treino') tplT=t; else tpl=t;
  if(local) persist(); render(); renderT();
}
function fail(e){ toast(e&&e.message ? e.message : 'Não foi possível salvar. Tente de novo.'); }

/* ---------- copiar ---------- */
// Com html, copia em dois formatos: editores que aceitam formatação (chat do atendimento, e-mail) colam
// com negrito/itálico e quebras de linha; os de texto puro (WhatsApp) recebem *negrito* e _itálico_.
async function copy(text, html){
  if(html && window.ClipboardItem && navigator.clipboard?.write){
    try{ await navigator.clipboard.write([new ClipboardItem({'text/plain':new Blob([text],{type:'text/plain'}), 'text/html':new Blob([html],{type:'text/html'})})]); return true; }catch(e){}
  }
  try{ await navigator.clipboard.writeText(text); return true; }
  catch(e){ const ta=document.createElement('textarea'); ta.value=text; ta.style.position='fixed'; ta.style.opacity='0'; document.body.appendChild(ta); ta.select();
    let ok=false; try{ ok=document.execCommand('copy'); }catch(_){} ta.remove(); return ok; }
}
const copyMsg = (l, modelo=tpl) => copy(message(l, modelo), paraHtml(message(l, modelo, true)));
async function doCopy(l, onlyUrl){
  const ok = await (onlyUrl ? copy(l.url) : copyMsg(l));
  toast(ok ? (onlyUrl ? 'Link copiado' : 'Mensagem com link copiada, é só colar para o cliente') : 'O navegador bloqueou a cópia');
  if(!ok) return;
  l.copiadoEm=Date.now();
  if(local) persist(); else api({acao:'copiado',id:l.id}).catch(()=>{});
}

/* ---------- donos e categorias ---------- */
// Cor fixa tirada do nome, para cada dono/categoria manter sempre a mesma.
function hue(nome){ let h=0; for(const c of norm(nome)) h=(h*31+c.charCodeAt(0))%360; return h; }
// Bolinha com a inicial do dono.
function avatar(nome){
  const ini=[...nome.trim()][0]?.toUpperCase()||'?';
  return `<span class="avatar" style="--h:${hue(nome)}" aria-hidden="true">${esc(ini)}</span>`;
}
const corCat = c => c ? `<span class="cor" style="--h:${hue(c)}" aria-hidden="true"></span>` : '<span class="cor vazia" aria-hidden="true"></span>';
const qtd = n => `${n} vídeo${n===1?'':'s'}`;
const mesmoNome = (a,b) => a.localeCompare(b,'pt-BR',{sensitivity:'accent'})===0;
let catsNovas=[];  // categorias criadas no seletor que ainda não têm vídeo salvo

function donoItems(){
  const n=new Map(); for(const l of links) if(l.dono) n.set(l.dono,(n.get(l.dono)||0)+1);
  return donos.map(d=>({value:d, label:d, icon:avatar(d), meta:n.has(d)?qtd(n.get(d)):''}));
}
// Também usada pelos treinamentos, com a lista, as categorias novas e o texto de quantidade deles.
function catItems(lista=links, novas=catsNovas, conta=qtd){
  const m=new Map(cats(lista).filter(([c])=>c!=='Sem categoria'));
  for(const c of novas) if(![...m.keys()].some(k=>mesmoNome(k,c))) m.set(c,0);
  return [...m].sort((a,b)=>a[0].localeCompare(b[0],'pt-BR')).map(([c,n])=>({value:c, label:c, icon:corCat(c), meta:n?conta(n):'nova'}));
}
async function addDono(nome){
  const igual=donos.find(d=>mesmoNome(d,nome));
  if(igual) return igual;
  if(local){ donos.push(nome); persist(); return nome; }
  const r=await api({acao:'dono',nome}); if(!donos.includes(r.nome)) donos.push(r.nome); return r.nome;
}

/* ---------- seletor com busca ---------- */
// Substitui o <select> nativo: mostra os itens existentes, filtra enquanto digita
// e oferece criar um item novo quando o texto não bate com nenhum.
const ICON_CHECK='<svg class="ic ok" viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
const ICON_PLUS='<svg class="ic" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';
const ICON_FIND='<svg class="ic" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
const pickers={};

function makePicker(id, o){
  const hid=$(id);
  hid.insertAdjacentHTML('afterend', `<div class="picker">
    <button type="button" class="form-select picker-btn" id="${id}Btn" aria-haspopup="listbox" aria-expanded="false" aria-controls="${id}Menu"><span class="picker-val"></span></button>
    <div class="picker-menu" id="${id}Menu" hidden>
      <label class="picker-busca">${ICON_FIND}<input type="text" autocomplete="off" maxlength="60" placeholder="${esc(o.busca)}" aria-label="${esc(o.busca)}" role="combobox" aria-expanded="true" aria-controls="${id}List" aria-autocomplete="list"></label>
      <ul class="picker-list" id="${id}List" role="listbox"></ul>
    </div></div>`);
  const wrap=hid.nextElementSibling, btn=$(id+'Btn'), menu=$(id+'Menu'), q=menu.querySelector('input'), ul=$(id+'List'), mod=hid.closest('.modal');
  // O menu vai direto no .modal: dentro do .modal-dialog (que tem transform na animação) o "fixed" sairia do lugar.
  mod.appendChild(menu);
  let opts=[], act=0, busy=false;

  function show(){
    const it=o.items().find(x=>x.value===hid.value) || (hid.value ? {label:hid.value, icon:o.icone?.(hid.value)||''} : null);
    btn.querySelector('.picker-val').innerHTML = it ? `${it.icon||''}<span class="picker-txt">${esc(it.label)}</span>`
      : `${o.vazio?corCat(''):''}<span class="picker-txt text-body-secondary">${esc(o.placeholder)}</span>`;
  }
  function setAct(i){
    ul.querySelector('.active')?.classList.remove('active');
    act=i; const li=ul.querySelector(`[data-i="${i}"]`);
    li?.classList.add('active'); li?.scrollIntoView({block:'nearest'});
    q.setAttribute('aria-activedescendant', li ? li.id : '');
  }
  function build(){
    const t=q.value.trim().replace(/\s+/g,' '), n=norm(t), all=o.items();
    opts=all.filter(x=>!n || norm(x.label).includes(n));
    if(o.vazio && !n) opts.unshift({value:'', label:o.vazio, icon:corCat('')});
    if(t && o.criar && !all.some(x=>mesmoNome(x.label,t))) opts.push({novo:t, label:o.criarTxt(t)});
    ul.innerHTML = opts.length ? opts.map((x,i)=>{ const sel=!x.novo&&x.value===hid.value;
      return `${x.novo&&i?'<li class="picker-sep" role="separator"></li>':''}<li role="option" id="${id}-o${i}" data-i="${i}" class="picker-item${x.novo?' novo':''}" aria-selected="${sel}">${x.novo?ICON_PLUS:(x.icon||'')}<span class="picker-txt">${esc(x.label)}</span>${x.meta?`<span class="picker-meta">${esc(x.meta)}</span>`:''}${sel?ICON_CHECK:''}</li>`; }).join('')
      : '<li class="picker-nada">Nada encontrado</li>';
    const atual=opts.findIndex(x=>!x.novo&&x.value===hid.value);
    setAct(n ? 0 : Math.max(0,atual));
  }
  // O menu fica "fixed" para não ser cortado pela rolagem do modal; abre para cima se faltar espaço.
  function place(){
    const r=btn.getBoundingClientRect(), h=menu.offsetHeight, below=innerHeight-r.bottom;
    menu.style.left=r.left+'px'; menu.style.width=r.width+'px';
    if(below<h+12 && r.top>below){ menu.style.top='auto'; menu.style.bottom=(innerHeight-r.top+6)+'px'; }
    else { menu.style.bottom='auto'; menu.style.top=(r.bottom+6)+'px'; }
  }
  function open(){
    if(!menu.hidden) return;
    q.value=''; menu.hidden=false; btn.setAttribute('aria-expanded','true');
    build(); place(); q.focus();
    addEventListener('resize',place); document.addEventListener('scroll',place,true);
  }
  function close(focar){
    if(menu.hidden) return;
    menu.hidden=true; btn.setAttribute('aria-expanded','false');
    removeEventListener('resize',place); document.removeEventListener('scroll',place,true);
    if(focar) btn.focus();
  }
  function set(v){ hid.value=v??''; show(); }
  async function pick(i){
    const x=opts[i]; if(!x||busy) return;
    let v=x.value;
    if(x.novo){
      busy=true; q.disabled=true;
      try{ v=await o.criar(x.novo); }catch(e){ o.erro?.(e); return; }
      finally{ busy=false; q.disabled=false; }
      o.criado?.(v);
    }
    set(v); close(true); o.onChange?.(v);
  }

  btn.addEventListener('click',()=>menu.hidden?open():close());
  btn.addEventListener('keydown',e=>{ if(e.key==='ArrowDown'||e.key==='ArrowUp'){ e.preventDefault(); open(); } });
  q.addEventListener('input',build);
  q.addEventListener('keydown',e=>{
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){ e.preventDefault(); if(opts.length) setAct((act+(e.key==='ArrowDown'?1:-1)+opts.length)%opts.length); }
    else if(e.key==='Enter'){ e.preventDefault(); pick(act); }
    else if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); close(true); }
    else if(e.key==='Tab'){ close(true); }  // devolve o foco ao botão; o Tab segue para o próximo campo
  });
  ul.addEventListener('mousedown',e=>e.preventDefault());  // mantém o foco na busca
  ul.addEventListener('mousemove',e=>{ const li=e.target.closest('[data-i]'); if(li && +li.dataset.i!==act) setAct(+li.dataset.i); });
  ul.addEventListener('click',e=>{ const li=e.target.closest('[data-i]'); if(li) pick(+li.dataset.i); });
  document.addEventListener('pointerdown',e=>{ if(!menu.hidden && !wrap.contains(e.target) && !menu.contains(e.target)) close(); });
  mod.addEventListener('hide.bs.modal',()=>close());

  show();
  return pickers[id]={set, show};
}
const setVal=(id,v)=>pickers[id].set(v);
function refreshPickers(){ for(const p of Object.values(pickers)) p.show(); }

makePicker('fD', {
  items:donoItems, icone:avatar, placeholder:'Selecione…', busca:'Buscar ou adicionar dono…',
  criar:nome=>addDono(nome), criarTxt:t=>`Adicionar dono “${t}”`,
  criado:n=>{ showErr('fE',''); refreshPickers(); toast(`Dono “${n}” adicionado`); },
  erro:e=>showErr('fE', e.message||'Não foi possível adicionar o dono.'),
});
makePicker('fC', {
  items:()=>catItems(), icone:corCat, placeholder:'Sem categoria', vazio:'Sem categoria', busca:'Buscar ou criar categoria…',
  criar:t=>{ const c=t.slice(0,60); if(!catsNovas.some(x=>mesmoNome(x,c))) catsNovas.push(c); return c; },
  criarTxt:t=>`Criar categoria “${t}”`,
  onChange:()=>prevLink(),
});
/* ---------- novo / editar ---------- */
function formVal(){ return {titulo:$('fT').value.trim(), url:$('fU').value.trim(), categoria:$('fC').value.trim(), tags:$('fK').value.trim(), mensagem:$('fM').value.trim(), dono:$('fD').value}; }
function prevLink(){ const v=formVal(); $('fP').textContent=message({...v, titulo:v.titulo||'título do vídeo', url:v.url||'https://…'}); }
function openLink(l){
  editing=l||null; $('mLinkT').textContent=l?'Editar vídeo':'Novo vídeo';
  $('fDel').classList.toggle('d-none',!l); confirmaDel(false,false); showErr('fE',''); delete $('fE').dataset.ok;
  $('fT').value=l?.titulo||''; $('fU').value=l?.url||''; setVal('fC', l?.categoria||(cat&&cat!=='Sem categoria'?cat:'')); $('fK').value=l?.tags||''; $('fM').value=l?.mensagem||''; setVal('fD', donos.includes(l?.dono)?l.dono:'');
  prevLink(); modal('mLink')?.show();
}
['fT','fU','fM'].forEach(id=>$(id).addEventListener('input',prevLink));
$('mLink').addEventListener('shown.bs.modal',()=>$('fT').focus());
$('fLink').addEventListener('submit', async e=>{ e.preventDefault(); const v=formVal();
  if(!v.titulo) return showErr('fE','Informe o título.');
  if(!donos.includes(v.dono)) return showErr('fE','Selecione de quem é o vídeo.');
  if(!/^https?:\/\/\S+$/i.test(v.url)) return showErr('fE','O link precisa começar com https://');
  const dup=links.find(x=>x.url===v.url && x.id!==editing?.id);
  if(dup && !$('fE').dataset.ok){ $('fE').dataset.ok='1'; return showErr('fE',`Este link já está salvo como “${dup.titulo}”. Clique em Salvar de novo para manter os dois.`); }
  const l={...(editing||{}), ...v, id:editing?.id||uid(), criadoEm:editing?.criadoEm||Date.now()};
  try{ await saveLink(l); modal('mLink')?.hide(); toast(editing?'Vídeo atualizado':'Vídeo salvo'); }catch(err){ fail(err); } });
/* ---------- confirmação de exclusão ---------- */
// Abre no centro da tela por cima do formulário; enquanto aberta, o formulário fica inerte.
// "p" é o prefixo dos ids: p (botão Excluir), p+'Box', p+'Nome', p+'No' e p+'Ok'.
function makeConfirma(p, o){
  const box=$(p+'Box'), mod=box.closest('.modal'), dlg=mod.querySelector('.modal-dialog');
  function set(abrir, focar=true){
    box.classList.toggle('d-none',!abrir); dlg.inert=abrir; $(p+'Ok').disabled=false;
    if(abrir){ $(p+'Nome').textContent=`“${o.nome()}”`; $(p+'No').focus(); }
    else if(focar) $(p).focus();
  }
  $(p).onclick=()=>set(true);
  $(p+'No').onclick=()=>set(false);
  box.addEventListener('click',e=>{ if(e.target===e.currentTarget) set(false); });  // clique no fundo escuro cancela
  box.addEventListener('keydown',e=>{ if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); set(false); } });
  mod.addEventListener('hidden.bs.modal',()=>set(false,false));
  $(p+'Ok').onclick=async()=>{ $(p+'Ok').disabled=true;
    try{ await o.excluir(); modal(mod.id)?.hide(); toast(o.msg); }catch(err){ $(p+'Ok').disabled=false; fail(err); } };
  return set;
}
const confirmaDel=makeConfirma('fDel', {nome:()=>editing.titulo, excluir:()=>delLink(editing.id), msg:'Vídeo excluído'});

/* ---------- mensagem padrão ---------- */
// O mesmo modal edita a mensagem dos vídeos ou a dos treinamentos, conforme o botão que abriu.
let cfgTipo='';
const cfgPadrao = () => cfgTipo==='treino' ? DEF_TPL_T : DEF_TPL;
function prevCfg(){
  const ex = cfgTipo==='treino' ? {titulo:'Cadastro de planos e contratos', url:'https://www.loom.com/share/exemplo', categoria:'Contrato'}
    : {titulo:'Cancelar um título financeiro', url:'https://youtu.be/exemplo', categoria:'Next Fit Pay'};
  $('cP').innerHTML=message({...ex, mensagem:$('cT').value}, cfgPadrao(), true);
}
// Negrito/itálico: envolve o texto selecionado com * ou _ (botões B/I e Ctrl+B / Ctrl+I).
function marcar(ta, m){
  const {selectionStart:a, selectionEnd:b, value:v}=ta, sel=v.slice(a,b);
  if(sel && v.slice(a-1,a)===m && v.slice(b,b+1)===m){ ta.setRangeText(sel, a-1, b+1, 'select'); }   // já marcado: desfaz
  else { ta.setRangeText(m+sel+m, a, b, 'end'); if(!sel) ta.setSelectionRange(a+1, a+1); else ta.setSelectionRange(a+1, b+1); }
  ta.focus(); ta.dispatchEvent(new Event('input'));
}
document.addEventListener('click',e=>{ const b=e.target.closest('[data-fmt]'); if(b) marcar($(b.dataset.alvo), b.dataset.fmt); });
['cT','fM','bX'].forEach(id=>$(id).addEventListener('keydown',e=>{
  if(!(e.ctrlKey||e.metaKey) || e.altKey) return;
  const m={b:'*', i:'_'}[e.key.toLowerCase()]; if(m){ e.preventDefault(); marcar(e.target, m); }
}));
$('mCfg').addEventListener('show.bs.modal',e=>{
  cfgTipo = e.relatedTarget?.dataset.tipo==='treino' ? 'treino' : '';
  $('mCfgT').textContent = cfgTipo==='treino' ? 'Mensagem padrão dos treinamentos' : 'Mensagem padrão dos vídeos';
  $('cT').value = cfgTipo==='treino' ? tplT : tpl; prevCfg();
});
$('cT').addEventListener('input',prevCfg);
$('cR').onclick=()=>{ $('cT').value=cfgPadrao(); prevCfg(); };
$('fCfg').addEventListener('submit', async e=>{ e.preventDefault(); try{ await saveTpl($('cT').value.trim()||cfgPadrao(), cfgTipo); modal('mCfg')?.hide(); toast('Mensagem padrão salva'); }catch(err){ fail(err); } });

/* ---------- treinamentos ---------- */
// Cada treinamento é um link (gravação, pasta no Drive, Loom…), com título, categoria e descrição.
const API_T='/api/treinamentos', LS_T='videoteca-treinamentos';
const ICON_PLAY='<svg class="ic" viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"/></svg>';
const ICON_PASTA='<svg class="ic" viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
const ICON_DOC='<svg class="ic" viewBox="0 0 24 24"><path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4M9 13h6M9 17h4"/></svg>';
const ICON_PLUS_BTN='<svg class="ic" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';

let treinos=[], tShown=[], tcat='', editT=null, tLoading=true, tErro=false;
let catsNovasT=[];  // categorias de treinamento criadas no seletor que ainda não têm treinamento salvo

// Reconhece a plataforma pelo endereço, para mostrar o nome e um ícone com cor fixa.
const PLATAFORMAS=[
  [/(^|\.)(youtube\.com|youtu\.be)$/,'YouTube',ICON_PLAY], [/(^|\.)loom\.com$/,'Loom',ICON_PLAY], [/(^|\.)vimeo\.com$/,'Vimeo',ICON_PLAY],
  [/^drive\.google\.com$/,'Google Drive',ICON_PASTA], [/^docs\.google\.com$/,'Google Docs',ICON_DOC],
  [/(sharepoint\.com|onedrive\.live\.com|1drv\.ms)$/,'OneDrive',ICON_PASTA],
  [/(^|\.)notion\.(so|site)$/,'Notion',ICON_DOC], [/(^|\.)canva\.com$/,'Canva',ICON_DOC], [/(^|\.)figma\.com$/,'Figma',ICON_DOC],
];
function plataforma(url){
  let h=''; try{ h=new URL(url).hostname.replace(/^www\./,''); }catch(e){}
  const p=PLATAFORMAS.find(([r])=>r.test(h));
  return p ? {nome:p[1], icone:p[2]} : {nome:h||'Link', icone:ICON_LINK};
}
const qtdT = n => `${n} treinamento${n===1?'':'s'}`;

function renderT(){
  const toks=words($('tq').value.trim()).filter(w=>!STOP.has(w)), cs=cats(treinos);
  $('tcats').innerHTML = chips(cs, treinos.length, tcat);
  $('nTre').textContent = treinos.length || '';
  stats('tcount', tLoading, [[treinos.length,'treinamento','treinamentos'], [cs.length,'categoria','categorias']]);

  const todosT = treinos.map(t=>({t,...score({titulo:t.titulo, categoria:t.categoria, tags:`${t.descricao||''} ${plataforma(t.url).nome}`}, toks)}))
    .filter(x=>x.s>0);
  filtroVisivel('tq', tcat, toks.length ? todosT.filter(x=>!naCat(x.t,tcat)).length : 0);
  const r = todosT.filter(x=>naCat(x.t,tcat))
    .sort(toks.length ? (a,b)=>b.s-a.s||a.t.titulo.localeCompare(b.t.titulo,'pt-BR') : (a,b)=>(b.t.criadoEm||0)-(a.t.criadoEm||0));
  tShown = r.map(x=>x.t);
  $('tinfo').textContent = toks.length||tcat ? `${r.length} resultado${r.length===1?'':'s'}` : '';

  $('tlist').innerHTML = r.map(({t,m})=>{ const p=plataforma(t.url); return `
    <article class="card video treino border rounded-4" data-id="${esc(t.id)}">
      <div class="card-body p-3 p-md-4">
        <div class="row g-3 align-items-center">
          <div class="col-auto"><span class="tipo" style="--h:${hue(p.nome)}" title="${esc(p.nome)}" aria-hidden="true">${p.icone}</span></div>
          <div class="col min-w-0">
            <div class="d-flex flex-wrap align-items-center gap-2 mb-1">
              <span class="badge rounded-pill text-bg-success">${esc(t.categoria||'Sem categoria')}</span>
              <span class="small text-body-secondary">${esc(p.nome)} · ${new Date(t.criadoEm).toLocaleDateString('pt-BR')}</span>
            </div>
            <h3 class="h6 fw-semibold mb-1">${highlight(t.titulo,m)}</h3>
            <div class="small text-body-secondary text-truncate detalhe">${esc(t.url)}</div>
            ${t.descricao?`<p class="small text-body-secondary mb-0 mt-2">${esc(t.descricao)}</p>`:''}
            <p class="small text-body-secondary mb-0 mt-2 msg">${message(t, tplT, true)}</p>
          </div>
          <div class="col-12 col-lg-auto d-flex flex-wrap gap-2">
            <button class="btn btn-success fw-semibold" data-a="msg">${ICON_COPY}Copiar mensagem com link</button>
            <a class="btn btn-outline-success" href="${esc(t.url)}" target="_blank" rel="noopener" aria-label="Abrir ${esc(t.titulo)}">${ICON_OPEN}Abrir</a>
            <button class="btn btn-link text-body-secondary" data-a="edit" aria-label="Editar ${esc(t.titulo)}">${ICON_EDIT}Editar</button>
          </div>
        </div>
      </div>
    </article>`; }).join('');

  $('tempty').innerHTML = tLoading ? '' : tErro && !treinos.length
    ? `<div class="vazio rounded-4 text-center p-5 mt-2"><h2 class="h5 fw-bold">Não foi possível carregar os treinamentos</h2><p class="text-body-secondary mb-0">Recarregue a página para tentar de novo.</p></div>`
    : !treinos.length
    ? `<div class="vazio rounded-4 text-center p-5 mt-2"><h2 class="h4 fw-bold">Nenhum treinamento ainda</h2><p class="text-body-secondary">Adicione os links das gravações e materiais dos treinamentos do sistema para a equipe encontrar tudo num lugar só.</p>
       <button class="btn btn-success fw-semibold" data-e="novo">${ICON_PLUS_BTN}Novo treinamento</button></div>`
    : !r.length ? `<div class="vazio rounded-4 text-center p-5 mt-2"><h2 class="h5 fw-bold">Nada encontrado</h2><p class="text-body-secondary mb-0">${tcat?`Nenhum resultado na categoria <strong>${esc(tcat)}</strong>.`:'Tente outra palavra.'}</p>${tcat?'<button type="button" class="btn btn-outline-light mt-3" data-limpa>Buscar em todas as categorias</button>':''}</div>` : '';
}

/* armazenamento dos treinamentos */
function persistT(lista){ try{ localStorage.setItem(LS_T, JSON.stringify(lista)); }catch(e){ throw new Error('Não há espaço no navegador para salvar.'); } }
function readLocalT(){ try{ const d=JSON.parse(localStorage.getItem(LS_T)||'[]'); return Array.isArray(d)?d:[]; }catch(e){ return []; } }
async function saveTreino(t){
  const lista=[t, ...treinos.filter(x=>x.id!==t.id)];
  if(local) persistT(lista); else await api({acao:'salvar', treinamento:t}, API_T);
  treinos=lista; renderT();
}
async function delTreino(t){
  const lista=treinos.filter(x=>x.id!==t.id);
  if(local) persistT(lista); else await api({acao:'excluir', id:t.id}, API_T);
  treinos=lista; renderT();
}

/* formulário de novo / editar treinamento */
makePicker('tC', {
  items:()=>catItems(treinos, catsNovasT, qtdT), icone:corCat, placeholder:'Sem categoria', vazio:'Sem categoria', busca:'Buscar ou criar categoria…',
  criar:t=>{ const c=t.slice(0,60); if(!catsNovasT.some(x=>mesmoNome(x,c))) catsNovasT.push(c); return c; },
  criarTxt:t=>`Criar categoria “${t}”`,
});
function openT(t){
  editT=t||null;
  $('mTreT').textContent=t?'Editar treinamento':'Novo treinamento';
  $('tDel').classList.toggle('d-none',!t); confirmaDelT(false,false); showErr('tE',''); delete $('tE').dataset.ok;
  $('tT').value=t?.titulo||''; $('tU').value=t?.url||''; $('tD').value=t?.descricao||'';
  setVal('tC', t?.categoria||(tcat&&tcat!=='Sem categoria'?tcat:''));
  modal('mTre')?.show();
}
$('mTre').addEventListener('shown.bs.modal',()=>$('tT').focus());
$('tU').addEventListener('input',()=>delete $('tE').dataset.ok);
$('fTre').addEventListener('submit', async e=>{ e.preventDefault();
  const v={titulo:$('tT').value.trim(), url:$('tU').value.trim(), categoria:$('tC').value.trim(), descricao:$('tD').value.trim()};
  if(!v.titulo) return showErr('tE','Informe o título.');
  if(!/^https?:\/\/\S+$/i.test(v.url)) return showErr('tE','O link precisa começar com https://');
  const dup=treinos.find(x=>x.url===v.url && x.id!==editT?.id);
  if(dup && !$('tE').dataset.ok){ $('tE').dataset.ok='1'; return showErr('tE',`Este link já está salvo como “${dup.titulo}”. Clique em Salvar de novo para manter os dois.`); }
  const t={...(editT||{}), ...v, id:editT?.id||uid(), criadoEm:editT?.criadoEm||Date.now()};
  try{ await saveTreino(t); modal('mTre')?.hide(); toast(editT?'Treinamento atualizado':'Treinamento salvo'); }
  catch(err){ showErr('tE', err?.message||'Não foi possível salvar. Tente de novo.'); }
});
const confirmaDelT=makeConfirma('tDel', {nome:()=>editT.titulo, excluir:()=>delTreino(editT), msg:'Treinamento excluído'});

$('tNew').onclick=()=>openT();
$('tq').addEventListener('input',renderT);
$('tq').addEventListener('keydown',async e=>{
  if(e.key==='Enter'&&tShown[0]){ e.preventDefault(); toast(await copyMsg(tShown[0], tplT) ? 'Mensagem com link copiada, é só colar para o cliente' : 'O navegador bloqueou a cópia'); }
  if(e.key==='Escape'){ $('tq').value=''; renderT(); }
});
$('tcats').addEventListener('click',e=>{ const b=e.target.closest('button[data-c]'); if(!b) return; tcat=b.dataset.c===tcat?'':b.dataset.c; renderT(); });
$('tlist').addEventListener('click',async e=>{ const b=e.target.closest('button[data-a]'); if(!b) return; const t=treinos.find(x=>x.id===b.closest('[data-id]').dataset.id); if(!t) return;
  if(b.dataset.a==='edit') return openT(t);
  toast(await copyMsg(t, tplT) ? 'Mensagem com link copiada, é só colar para o cliente' : 'O navegador bloqueou a cópia'); });
$('tempty').addEventListener('click',e=>{ if(e.target.closest('[data-e]')) openT(); else if(e.target.closest('[data-limpa]')){ tcat=''; renderT(); } });
$('tqFiltro').onclick=()=>{ tcat=''; renderT(); $('tq').focus(); };
$('tqAviso').addEventListener('click',e=>{ if(e.target.closest('[data-limpa]')){ tcat=''; renderT(); $('tq').focus(); } });

/* ---------- barras ---------- */
// Respostas prontas do suporte: título, categoria, texto e imagens.
// "Copiar barra" leva o texto e as imagens juntos; clicar numa miniatura copia só aquela imagem.
const API_B='/api/barras', LS_B='nextplay-barras';
const MAX_IMGS=10, MAX_LADO=1920, MAX_IMG=1000000, MAX_ENVIO=3500000;  // tamanhos em caracteres da data URL
const ICON_VER='<svg class="ic" viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const ICON_IMG='<svg class="ic" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/></svg>';

let barras=[], bShown=[], bcat='', editB=null, bLoading=true, bErro=false, bImgs=[];
let catsNovasB=[];  // categorias de barra criadas no seletor que ainda não têm barra salvo
const qtdB = n => `${n} barra${n===1?'':'s'}`;
const imgUrl = id => `${API_B}?img=${encodeURIComponent(id)}`;
// Na API as imagens chegam só com o id; no modo local cada uma já tem o conteúdo (data URL).
const doServidor = b => ({...b, imagens:(Array.isArray(b.imagens)?b.imagens:[]).filter(id=>typeof id==='string').map(id=>({id, src:imgUrl(id)}))});

/* imagens: leitura, redução e conversão */
function carregarImg(src){
  return new Promise((ok,err)=>{ const i=new Image(); i.onload=()=>ok(i); i.onerror=()=>err(new Error('Não foi possível ler a imagem.')); i.src=src; });
}
// Reduz para no máximo MAX_LADO px. Mantém PNG (fica nítido em prints de tela); se ficar pesado, passa para JPEG.
async function prepImg(file){
  const url=URL.createObjectURL(file);
  try{
    const img=await carregarImg(url), k=Math.min(1, MAX_LADO/Math.max(img.naturalWidth, img.naturalHeight));
    const c=document.createElement('canvas'); c.width=Math.max(1,Math.round(img.naturalWidth*k)); c.height=Math.max(1,Math.round(img.naturalHeight*k));
    const g=c.getContext('2d'); g.drawImage(img,0,0,c.width,c.height);
    let d=c.toDataURL('image/png');
    if(d.length>MAX_IMG){
      g.globalCompositeOperation='destination-over'; g.fillStyle='#fff'; g.fillRect(0,0,c.width,c.height);  // fundo branco no lugar da transparência
      for(const q of [.9,.8,.7,.6,.5]){ d=c.toDataURL('image/jpeg',q); if(d.length<=MAX_IMG) break; }
    }
    if(d.length>MAX_IMG) throw new Error('Imagem grande demais. Tente uma menor.');
    return d;
  }finally{ URL.revokeObjectURL(url); }
}
async function pngBlob(src){
  const i=await carregarImg(src), c=document.createElement('canvas'); c.width=i.naturalWidth; c.height=i.naturalHeight;
  c.getContext('2d').drawImage(i,0,0);
  return new Promise((ok,err)=>c.toBlob(b=>b?ok(b):err(new Error('Não foi possível copiar a imagem.')),'image/png'));
}
// Para colar fora daqui (chat, e-mail), a imagem precisa ir dentro do HTML, como data URL.
async function dataUrl(src){
  if(src.startsWith('data:')) return src;
  const blob=await (await fetch(src)).blob();
  return new Promise((ok,err)=>{ const r=new FileReader(); r.onload=()=>ok(r.result); r.onerror=()=>err(r.error); r.readAsDataURL(blob); });
}

/* copiar */
async function barraHtml(b){
  const srcs=await Promise.all(b.imagens.map(i=>dataUrl(i.src)));
  return (b.texto?paraHtml(fmt(esc(b.texto))):'') + srcs.map(s=>`<p><img src="${s}" style="max-width:100%;height:auto"></p>`).join('');
}
// Devolve 'ok' (texto e imagens), 'texto' (só o texto, o navegador não deixou copiar as imagens) ou false.
async function copyBarra(b){
  const txt=b.texto||'';
  if(!b.imagens.length) return await copy(txt, paraHtml(fmt(esc(txt)))) ? 'ok' : false;
  if(window.ClipboardItem && navigator.clipboard?.write){
    try{
      // As imagens são carregadas depois do clique; o ClipboardItem aceita promessas para não perder a permissão de copiar.
      const tipos={'text/html': barraHtml(b).then(h=>new Blob([h],{type:'text/html'}))};
      if(txt) tipos['text/plain']=new Blob([txt],{type:'text/plain'});
      else if(b.imagens.length===1) tipos['image/png']=pngBlob(b.imagens[0].src);  // só uma imagem: cola até onde não aceita HTML (WhatsApp)
      await navigator.clipboard.write([new ClipboardItem(tipos)]);
      return 'ok';
    }catch(e){}
  }
  return txt && await copy(txt) ? 'texto' : false;
}
async function copiarBarra(b){
  const r=await copyBarra(b);
  toast(r==='ok' ? 'Barra copiado, é só colar para o cliente'
    : r==='texto' ? 'Só o texto foi copiado; copie as imagens clicando nelas' : 'O navegador bloqueou a cópia');
  if(!r) return;
  b.copiadoEm=Date.now();
  if(local){ try{ persistB(barras); }catch(e){} } else api({acao:'copiado', id:b.id}, API_B).catch(()=>{});
}
async function copiarImagem(src){
  try{
    if(!window.ClipboardItem || !navigator.clipboard?.write) throw new Error();
    await navigator.clipboard.write([new ClipboardItem({'image/png':pngBlob(src)})]);
    toast('Imagem copiada');
  }catch(e){ toast('O navegador bloqueou a cópia da imagem'); }
}

/* lista */
function renderB(){
  const toks=words($('bq').value.trim()).filter(w=>!STOP.has(w)), cs=cats(barras);
  $('bcats').innerHTML = chips(cs, barras.length, bcat);
  $('nBar').textContent = barras.length || '';
  stats('bcount', bLoading, [[barras.length,'barra','barras'], [cs.length,'categoria','categorias']]);

  const todos = barras.map(b=>({b,...score({titulo:b.titulo, categoria:b.categoria, tags:b.texto}, toks)})).filter(x=>x.s>0);
  filtroVisivel('bq', bcat, toks.length ? todos.filter(x=>!naCat(x.b,bcat)).length : 0);
  const r = todos.filter(x=>naCat(x.b,bcat))
    .sort(toks.length ? (x,y)=>y.s-x.s||x.b.titulo.localeCompare(y.b.titulo,'pt-BR') : (x,y)=>(y.b.criadoEm||0)-(x.b.criadoEm||0));
  bShown = r.map(x=>x.b);
  $('binfo').textContent = toks.length||bcat ? `${r.length} resultado${r.length===1?'':'s'}` : '';

  $('blist').innerHTML = r.map(({b,m},i)=>{ const n=b.imagens.length; return `
    <article class="card video barra border rounded-4${i===0&&toks.length?' top':''}" data-id="${esc(b.id)}">
      <div class="card-body p-3 p-md-4">
        <div class="row g-3 align-items-center">
          <div class="col-lg min-w-0">
            <div class="d-flex flex-wrap align-items-center gap-2 mb-1">
              <span class="badge rounded-pill text-bg-success">${esc(b.categoria||'Sem categoria')}</span>
              ${n?`<span class="small text-body-secondary">${ICON_IMG}${n} image${n===1?'m':'ns'}</span>`:''}
              ${i===0&&toks.length?'<span class="small text-success">Enter copia este</span>':''}
            </div>
            <h3 class="h6 fw-semibold mb-1">${highlight(b.titulo,m)}</h3>
            ${b.texto?`<p class="small text-body-secondary mb-0 msg">${fmt(esc(b.texto))}</p>`:''}
            ${n?`<div class="barra-thumbs mt-2">${b.imagens.map((im,k)=>`<button type="button" class="barra-thumb" data-img="${k}" title="Copiar esta imagem" aria-label="Copiar imagem ${k+1} de ${esc(b.titulo)}"><img src="${esc(im.src)}" alt="" loading="lazy"><span class="barra-thumb-ic" aria-hidden="true">${ICON_COPY}</span></button>`).join('')}</div>`:''}
          </div>
          <div class="col-lg-auto d-flex flex-wrap gap-2">
            <button class="btn btn-success fw-semibold" data-a="msg">${ICON_COPY}Copiar barra</button>
            <button class="btn btn-outline-light" data-a="ver" aria-label="Visualizar ${esc(b.titulo)}">${ICON_VER}Visualizar</button>
            <button class="btn btn-link text-body-secondary" data-a="edit" aria-label="Editar ${esc(b.titulo)}">${ICON_EDIT}Editar</button>
          </div>
        </div>
      </div>
    </article>`; }).join('');

  $('bempty').innerHTML = bLoading ? '' : bErro && !barras.length
    ? `<div class="vazio rounded-4 text-center p-5 mt-2"><h2 class="h5 fw-bold">Não foi possível carregar os barras</h2><p class="text-body-secondary mb-0">Recarregue a página para tentar de novo.</p></div>`
    : !barras.length
    ? `<div class="vazio rounded-4 text-center p-5 mt-2"><h2 class="h4 fw-bold">Nenhum barra ainda</h2><p class="text-body-secondary">Cadastre as respostas que você mais usa no suporte, com texto e imagens, e copie com um clique.</p>
       <button class="btn btn-success fw-semibold" data-e="novo">${ICON_PLUS_BTN}Novo barra</button></div>`
    : !r.length ? `<div class="vazio rounded-4 text-center p-5 mt-2"><h2 class="h5 fw-bold">Nada encontrado</h2><p class="text-body-secondary mb-0">${bcat?`Nenhum resultado na categoria <strong>${esc(bcat)}</strong>.`:'Tente outra palavra.'}</p>${bcat?'<button type="button" class="btn btn-outline-light mt-3" data-limpa>Buscar em todas as categorias</button>':''}</div>` : '';
}

/* armazenamento dos barras */
function persistB(lista){ try{ localStorage.setItem(LS_B, JSON.stringify(lista)); }catch(e){ throw new Error('Não há espaço no navegador para salvar. Use menos imagens ou imagens menores.'); } }
function readLocalB(){
  try{ const d=JSON.parse(localStorage.getItem(LS_B)||'[]');
    return (Array.isArray(d)?d:[]).filter(b=>b&&typeof b.titulo==='string').map(b=>({...b, imagens:Array.isArray(b.imagens)?b.imagens:[]})); }
  catch(e){ return []; }
}
async function saveBarra(b){
  const lista=[b, ...barras.filter(x=>x.id!==b.id)];
  if(local) persistB(lista);
  else await api({acao:'salvar', barra:{id:b.id, titulo:b.titulo, categoria:b.categoria, texto:b.texto, criadoEm:b.criadoEm,
    imagens:b.imagens.map(i=>i.src.startsWith('data:') ? {id:i.id, dados:i.src} : {id:i.id})}}, API_B);
  barras=lista; renderB();
}
async function delBarra(b){
  const lista=barras.filter(x=>x.id!==b.id);
  if(local) persistB(lista); else await api({acao:'excluir', id:b.id}, API_B);
  barras=lista; renderB();
}

/* formulário de novo / editar barra */
makePicker('bC', {
  items:()=>catItems(barras, catsNovasB, qtdB), icone:corCat, placeholder:'Sem categoria', vazio:'Sem categoria', busca:'Buscar ou criar categoria…',
  criar:t=>{ const c=t.slice(0,60); if(!catsNovasB.some(x=>mesmoNome(x,c))) catsNovasB.push(c); return c; },
  criarTxt:t=>`Criar categoria “${t}”`,
});
function drawImgs(){
  $('bImgs').innerHTML = bImgs.map((im,k)=>`<div class="barra-up"><img src="${esc(im.src)}" alt="Imagem ${k+1}"><button type="button" class="barra-up-x" data-rm="${k}" title="Remover imagem" aria-label="Remover imagem ${k+1}">×</button></div>`).join('')
    + (bImgs.length<MAX_IMGS ? `<button type="button" class="barra-add" data-add>${ICON_PLUS}<span>Adicionar imagem</span><small>ou Ctrl+V</small></button>` : '');
}
let bProcessando=0;
async function addImgs(files){
  const lista=[...files].filter(f=>f&&f.type.startsWith('image/'));
  if(!lista.length) return;
  showErr('bE','');
  const livres=MAX_IMGS-bImgs.length;
  if(lista.length>livres) showErr('bE',`Cada barra aceita até ${MAX_IMGS} imagens.`);
  bProcessando++; $('bSave').disabled=true;
  try{
    for(const f of lista.slice(0,Math.max(0,livres))){
      try{ bImgs.push({id:uid(), src:await prepImg(f)}); drawImgs(); }catch(e){ showErr('bE', e.message); }
    }
  }finally{ if(!--bProcessando) $('bSave').disabled=false; }
}
function openB(b){
  editB=b||null;
  $('mBarT').textContent=b?'Editar barra':'Novo barra';
  $('bDel').classList.toggle('d-none',!b); confirmaDelB(false,false); showErr('bE','');
  $('bT').value=b?.titulo||''; $('bX').value=b?.texto||'';
  setVal('bC', b?.categoria||(bcat&&bcat!=='Sem categoria'?bcat:''));
  bImgs=(b?.imagens||[]).map(i=>({...i})); drawImgs();
  modal('mBar')?.show();
}
$('mBar').addEventListener('shown.bs.modal',()=>$('bT').focus());
$('bImgs').addEventListener('click',e=>{
  const rm=e.target.closest('[data-rm]');
  if(rm){ bImgs.splice(+rm.dataset.rm,1); drawImgs(); showErr('bE',''); return; }
  if(e.target.closest('[data-add]')) $('bFile').click();
});
$('bFile').addEventListener('change',e=>{ addImgs(e.target.files); e.target.value=''; });
// Arrastar e soltar imagens na área das imagens.
$('bImgs').addEventListener('dragover',e=>{ if([...e.dataTransfer.types].includes('Files')){ e.preventDefault(); $('bImgs').classList.add('arrastando'); } });
$('bImgs').addEventListener('dragleave',e=>{ if(!$('bImgs').contains(e.relatedTarget)) $('bImgs').classList.remove('arrastando'); });
$('bImgs').addEventListener('drop',e=>{ e.preventDefault(); $('bImgs').classList.remove('arrastando'); addImgs(e.dataTransfer.files); });
// Ctrl+V com o formulário aberto: imagens da área de transferência entram como imagens; texto cola normalmente.
document.addEventListener('paste',e=>{
  if(!$('mBar').classList.contains('show') || !$('bDelBox').classList.contains('d-none')) return;
  const imgs=[...(e.clipboardData?.items||[])].filter(i=>i.kind==='file'&&i.type.startsWith('image/')).map(i=>i.getAsFile());
  if(!imgs.length) return;
  e.preventDefault(); addImgs(imgs);
});
$('fBar').addEventListener('submit', async e=>{ e.preventDefault();
  if(bProcessando) return;
  const v={titulo:$('bT').value.trim(), categoria:$('bC').value.trim(), texto:$('bX').value.replace(/\r\n?/g,'\n').trim()};
  if(!v.titulo) return showErr('bE','Informe o título.');
  if(!v.texto && !bImgs.length) return showErr('bE','Escreva o texto ou adicione uma imagem.');
  const novas=bImgs.filter(i=>i.src.startsWith('data:')).reduce((s,i)=>s+i.src.length,0);
  if(!local && novas>MAX_ENVIO) return showErr('bE','As imagens novas são grandes demais para salvar de uma vez. Salve com menos imagens e adicione as outras editando o barra.');
  const b={...(editB||{}), ...v, imagens:bImgs.map(i=>({...i})), id:editB?.id||uid(), criadoEm:editB?.criadoEm||Date.now()};
  $('bSave').disabled=true;
  try{ await saveBarra(b); modal('mBar')?.hide(); toast(editB?'Barra atualizado':'Barra salvo'); }
  catch(err){ showErr('bE', err?.message||'Não foi possível salvar. Tente de novo.'); }
  finally{ $('bSave').disabled=false; }
});
const confirmaDelB=makeConfirma('bDel', {nome:()=>editB.titulo, excluir:()=>delBarra(editB), msg:'Barra excluído'});

$('bBarNew').onclick=()=>openB();
$('bq').addEventListener('input',renderB);
$('bq').addEventListener('keydown',e=>{
  if(e.key==='Enter'&&bShown[0]){ e.preventDefault(); copiarBarra(bShown[0]); }
  if(e.key==='Escape'){ $('bq').value=''; renderB(); }
});
$('bcats').addEventListener('click',e=>{ const b=e.target.closest('button[data-c]'); if(!b) return; bcat=b.dataset.c===bcat?'':b.dataset.c; renderB(); });
$('blist').addEventListener('click',e=>{
  const el=e.target.closest('button[data-a],button[data-img]'); if(!el) return;
  const b=barras.find(x=>x.id===el.closest('[data-id]').dataset.id); if(!b) return;
  if(el.dataset.img!=null){ const im=b.imagens[+el.dataset.img]; if(im) copiarImagem(im.src); return; }
  if(el.dataset.a==='edit') openB(b); else if(el.dataset.a==='ver') verB(b); else copiarBarra(b);
});

/* visualizar o barra completo: texto inteiro e imagens em tamanho grande */
let verBarra=null;
function verB(b){
  verBarra=b;
  $('mBarVT').textContent=b.titulo;
  $('bVCat').textContent=b.categoria||'Sem categoria';
  $('bVTexto').innerHTML=b.texto?fmt(esc(b.texto)):'';
  const n=b.imagens.length;
  $('bVImgs').innerHTML=b.imagens.map((im,k)=>`<button type="button" class="barra-ver-img" data-img="${k}" title="Copiar esta imagem" aria-label="Copiar imagem ${k+1} de ${n}"><img src="${esc(im.src)}" alt="Imagem ${k+1} de ${n}"><span class="barra-ver-img-ic" aria-hidden="true">${ICON_COPY}Copiar imagem</span></button>`).join('');
  modal('mBarV')?.show();
}
$('bVImgs').addEventListener('click',e=>{
  const el=e.target.closest('[data-img]'); if(!el||!verBarra) return;
  const im=verBarra.imagens[+el.dataset.img]; if(im) copiarImagem(im.src);
});
$('bVCopy').onclick=()=>{ if(verBarra) copiarBarra(verBarra); };
// Editar: fecha a visualização e só então abre o formulário, para não empilhar duas janelas.
$('bVEdit').onclick=()=>{
  const b=verBarra; if(!b) return;
  $('mBarV').addEventListener('hidden.bs.modal',()=>openB(b),{once:true});
  modal('mBarV')?.hide();
};
$('mBarV').addEventListener('hidden.bs.modal',()=>{ $('bVImgs').innerHTML=''; });
$('bempty').addEventListener('click',e=>{ if(e.target.closest('[data-e]')) openB(); else if(e.target.closest('[data-limpa]')){ bcat=''; renderB(); } });
$('bqFiltro').onclick=()=>{ bcat=''; renderB(); $('bq').focus(); };
$('bqAviso').addEventListener('click',e=>{ if(e.target.closest('[data-limpa]')){ bcat=''; renderB(); $('bq').focus(); } });

/* ---------- cabeçalho ---------- */
// Números da seção em "pílulas", na linha acima da lista.
function stats(id, carregando, itens){
  $(id).innerHTML = carregando ? '<span class="stat carregando">Carregando…</span>'
    : itens.map(([n,um,varios],i)=>`<span class="stat">${i?'':'<span class="ponto" aria-hidden="true"></span>'}<strong>${n}</strong> ${n===1?um:varios}</span>`).join(' ');
}

/* ---------- navegação pela barra lateral ---------- */
// A seção aberta fica no endereço (#videos, #treinamentos ou #barras), então recarregar a página mantém a aba.
const SECOES={videos:{el:'secVideos', busca:'q', nome:'Vídeos'}, treinamentos:{el:'secTre', busca:'tq', nome:'Treinamentos'}, barras:{el:'secBar', busca:'bq', nome:'Barras'}};
let secao='';
function irPara(s){
  if(!SECOES[s]) s='videos';
  if(secao && s!==secao) scrollTo(0,0);
  secao=s;
  for(const [k,v] of Object.entries(SECOES)) $(v.el).hidden = k!==s;
  document.querySelectorAll('.lateral-link').forEach(a=>{ if(a.dataset.sec===s) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current'); });
  document.title=`${SECOES[s].nome} · NextPlay`;
}
addEventListener('hashchange',()=>irPara(location.hash.slice(1)));
irPara(location.hash.slice(1));

/* ---------- eventos gerais ---------- */
$('bNew').onclick=()=>openLink();
$('q').addEventListener('input',render);
$('sort').addEventListener('change',render);
$('q').addEventListener('keydown',e=>{ if(e.key==='Enter'&&shown[0]){ e.preventDefault(); doCopy(shown[0]); } if(e.key==='Escape'){ $('q').value=''; render(); } });
document.addEventListener('keydown',e=>{ if(e.key==='/'&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)&&!document.querySelector('.modal.show')){ e.preventDefault(); $(SECOES[secao].busca).focus(); } });
$('cats').addEventListener('click',e=>{ const b=e.target.closest('button[data-c]'); if(!b) return; cat=b.dataset.c===cat?'':b.dataset.c; render(); });
$('list').addEventListener('click',e=>{ const b=e.target.closest('button[data-a]'); if(!b) return; const l=links.find(x=>x.id===b.closest('[data-id]').dataset.id); if(!l) return;
  if(b.dataset.a==='edit') openLink(l); else doCopy(l, b.dataset.a==='url'); });
$('empty').addEventListener('click',e=>{ if(e.target.closest('[data-e=new]')) openLink(); else if(e.target.closest('[data-limpa]')){ cat=''; render(); } });
$('qFiltro').onclick=()=>{ cat=''; render(); $('q').focus(); };
$('qAviso').addEventListener('click',e=>{ if(e.target.closest('[data-limpa]')){ cat=''; render(); $('q').focus(); } });

/* ---------- inicialização ---------- */
const LOCAL_MSG='Modo local: os vídeos, treinamentos e barras ficam salvos só neste navegador.';
const NUVEM_MSG='Salvo na nuvem: todo mundo com o link vê os mesmos vídeos, treinamentos e barras.';
function readLocal(){ try{ const d=JSON.parse(localStorage.getItem('videoteca')||'{}'); return {links:Array.isArray(d.links)?d.links:[], tpl:d.tpl||'', tplT:d.tplT||'', donos:Array.isArray(d.donos)&&d.donos.length?d.donos:null}; }catch(e){ return {links:[],tpl:'',tplT:'',donos:null}; } }
function useLocal(){ local=true; loading=false; const d=readLocal(); links=d.links; tpl=d.tpl||DEF_TPL; tplT=d.tplT||DEF_TPL_T; if(d.donos) donos=d.donos; treinos=readLocalT(); tLoading=false; barras=readLocalB(); bLoading=false; refreshPickers(); $('mode').textContent=LOCAL_MSG; render(); renderT(); renderB(); }

async function load(){
  const r=await fetch(API,{cache:'no-store'});
  const ct=r.headers.get('content-type')||'';
  if(!r.ok||!ct.includes('json')) throw new Error('sem api');
  const d=await r.json();
  links=d.links.filter(l=>typeof l.titulo==='string'&&typeof l.url==='string');
  tpl=d.modelo||DEF_TPL; tplT=d.modeloTreino||DEF_TPL_T; loading=false;
  if(Array.isArray(d.donos)&&d.donos.length){ donos=d.donos; }
  refreshPickers();
  if(!document.querySelector('.modal.show')) render();
}
async function loadT(){
  const r=await fetch(API_T,{cache:'no-store'});
  const ct=r.headers.get('content-type')||'';
  if(!r.ok||!ct.includes('json')) throw new Error('sem api');
  const d=await r.json();
  treinos=(Array.isArray(d.treinamentos)?d.treinamentos:[]).filter(t=>typeof t.titulo==='string');
  tLoading=false; tErro=false;
  refreshPickers();
  if(!document.querySelector('.modal.show')) renderT();
}
async function loadB(){
  const r=await fetch(API_B,{cache:'no-store'});
  const ct=r.headers.get('content-type')||'';
  if(!r.ok||!ct.includes('json')) throw new Error('sem api');
  const d=await r.json();
  barras=(Array.isArray(d.barras)?d.barras:[]).filter(b=>b&&typeof b.titulo==='string').map(doServidor);
  bLoading=false; bErro=false;
  refreshPickers();
  if(!document.querySelector('.modal.show')) renderB();
}

// Vídeos que ficaram salvos só neste navegador (antes do banco) podem ser enviados para a nuvem.
function offerLocal(){
  const pend=readLocal().links.filter(l=>l&&l.titulo&&l.url&&!links.some(x=>x.url===l.url));
  if(!pend.length){ $('mode').textContent=NUVEM_MSG; return; }
  $('mode').innerHTML=`${NUVEM_MSG} Há ${pend.length} vídeo${pend.length>1?'s':''} salvo${pend.length>1?'s':''} só neste navegador. <button type="button" class="btn btn-link btn-sm p-0 align-baseline" id="bSync">Enviar para a nuvem</button>`;
  $('bSync').onclick=async()=>{
    try{ await saveMany(pend.map(l=>({id:l.id||uid(),titulo:l.titulo,url:l.url,categoria:l.categoria||'',dono:l.dono||'',tags:l.tags||'',mensagem:l.mensagem||'',criadoEm:l.criadoEm||Date.now()})));
      localStorage.removeItem('videoteca'); $('mode').textContent=NUVEM_MSG; toast('Vídeos enviados para a nuvem'); }catch(err){ fail(err); }
  };
}

render(); renderT(); renderB();
(async()=>{
  $('mode').textContent='Carregando…';
  try{ await load(); }catch(e){ return useLocal(); }
  local=false; offerLocal();
  loadT().catch(()=>{ tLoading=false; tErro=true; renderT(); });
  loadB().catch(()=>{ bLoading=false; bErro=true; renderB(); });
  // Atualiza as listas quando alguém mais altera: ao voltar para a aba e a cada 30 s com ela aberta.
  const refresh=()=>{ if(!document.hidden){ load().catch(()=>{}); loadT().catch(()=>{}); loadB().catch(()=>{}); } };
  document.addEventListener('visibilitychange',refresh);
  setInterval(refresh,30000);
})();
}
