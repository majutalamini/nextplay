// Biblioteca: vídeos (busca, categorias, cadastro e cópia com mensagem) e treinamentos (arquivos e links anexados),
// com uma barra lateral para navegar entre as duas seções.
// Os componentes visuais (modais e toast) são do Bootstrap 5; aqui fica só a lógica da aplicação.
{
const $ = id => document.getElementById(id);
const DONOS_INICIAIS = ['Kauã', 'Maria Julia', 'Central de ajuda'];
const DEF_TPL = 'Confira esse vídeo que eu preparei sobre {titulo}:\n{link}';
const STOP = new Set('de da do das dos o a os as e em no na nos nas um uma uns umas para pra por com como que se ao aos sobre video videos'.split(' '));
const ICON_COPY = '<svg class="ic" viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/></svg>';
const ICON_LINK = '<svg class="ic" viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>';
const ICON_OPEN = '<svg class="ic" viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
const ICON_EDIT = '<svg class="ic" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>';

let links = [], tpl = DEF_TPL, cat = '', editing = null, local = false, shown = [], loading = true, donos = [...DONOS_INICIAIS];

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
function message(l){
  const t=l.titulo||'';
  const low = t.length>1 && t[1]===t[1].toLowerCase() ? t[0].toLowerCase()+t.slice(1) : t;
  const raw = l.mensagem||tpl, url = l.url||'';
  const txt = raw.replaceAll('{titulo}',low).replaceAll('{Titulo}',t).replaceAll('{link}',url).replaceAll('{categoria}',l.categoria||'');
  // Garante que o link sempre vá junto, mesmo se a mensagem não tiver {link}
  return raw.includes('{link}') || !url ? txt : txt.trimEnd()+'\n'+url;
}

/* ---------- tela ---------- */
function cats(lista=links){ const m=new Map(); for(const l of lista){ const c=(l.categoria||'').trim()||'Sem categoria'; m.set(c,(m.get(c)||0)+1); } return [...m].sort((a,b)=>a[0].localeCompare(b[0],'pt-BR')); }
// Botões de filtro por categoria ("Todos" + uma por categoria, com a quantidade).
function chips(cs, total, atual){
  return [['',total],...cs].map(([c,n])=>{ const on=c===atual;
    return `<button type="button" class="btn btn-sm rounded-pill ${on?'btn-success':'btn-outline-secondary'}" data-c="${esc(c)}" aria-pressed="${on}">${c?esc(c):'Todos'} <span class="badge rounded-pill ${on?'text-bg-dark':'text-bg-secondary'} ms-1">${n}</span></button>`; }).join('');
}

function render(){
  const toks=words($('q').value.trim()).filter(w=>!STOP.has(w)), sort=$('sort').value, cs=cats();
  $('cats').innerHTML = chips(cs, links.length, cat);
  $('nVid').textContent = links.length || '';
  $('count').textContent = links.length ? `${links.length} vídeo${links.length>1?'s':''} · ${cs.length} categoria${cs.length>1?'s':''}` : 'Nenhum vídeo salvo ainda';

  const r = links.filter(l=>!cat || ((l.categoria||'').trim()||'Sem categoria')===cat).map(l=>({l,...score(l,toks)})).filter(x=>x.s>0);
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
            <p class="small text-body-secondary mb-0 mt-2 msg">${esc(message(l))}</p>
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
    ? `<div class="vazio rounded-4 text-center p-5 mt-2"><h2 class="h4 fw-bold">Sua biblioteca está vazia</h2><p class="text-body-secondary">Adicione o primeiro vídeo ou cole a lista que hoje está no Discord.</p>
       <div class="d-flex flex-wrap justify-content-center gap-2"><button class="btn btn-success fw-semibold" data-e="new">Novo vídeo</button><button class="btn btn-outline-light" data-e="imp">Importar lista</button></div></div>`
    : !r.length ? `<div class="vazio rounded-4 text-center p-5 mt-2"><h2 class="h5 fw-bold">Nada encontrado</h2><p class="text-body-secondary mb-0">Tente outra palavra${cat?' ou remova o filtro de categoria':''}.</p></div>` : '';
}

/* ---------- armazenamento ---------- */
// Na Vercel os dados ficam no banco (api/links.js); aberto direto do computador, no navegador.
const API='/api/links';
function persist(){ try{ localStorage.setItem('videoteca', JSON.stringify({links,tpl,donos})); }catch(e){} }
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
async function saveTpl(t){ if(!local) await api({acao:'modelo',texto:t}); tpl=t; if(local) persist(); render(); }
function fail(e){ toast(e&&e.message ? e.message : 'Não foi possível salvar. Tente de novo.'); }

/* ---------- copiar ---------- */
async function copy(text){
  try{ await navigator.clipboard.writeText(text); return true; }
  catch(e){ const ta=document.createElement('textarea'); ta.value=text; ta.style.position='fixed'; ta.style.opacity='0'; document.body.appendChild(ta); ta.select();
    let ok=false; try{ ok=document.execCommand('copy'); }catch(_){} ta.remove(); return ok; }
}
async function doCopy(l, onlyUrl){
  const ok = await copy(onlyUrl ? l.url : message(l));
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

for(const id of ['fD','iD']) makePicker(id, {
  items:donoItems, icone:avatar, placeholder:'Selecione…', busca:'Buscar ou adicionar dono…',
  criar:nome=>addDono(nome), criarTxt:t=>`Adicionar dono “${t}”`,
  criado:n=>{ showErr(id==='fD'?'fE':'iE',''); refreshPickers(); toast(`Dono “${n}” adicionado`); },
  erro:e=>showErr(id==='fD'?'fE':'iE', e.message||'Não foi possível adicionar o dono.'),
});
for(const id of ['fC','iC']) makePicker(id, {
  items:()=>catItems(), icone:corCat, placeholder:'Sem categoria', vazio:'Sem categoria', busca:'Buscar ou criar categoria…',
  criar:t=>{ const c=t.slice(0,60); if(!catsNovas.some(x=>mesmoNome(x,c))) catsNovas.push(c); return c; },
  criarTxt:t=>`Criar categoria “${t}”`,
  onChange:()=>{ if(id==='fC') prevLink(); },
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
function prevCfg(){ $('cP').textContent=message({titulo:'Cancelar um título financeiro', url:'https://youtu.be/exemplo', categoria:'Next Fit Pay', mensagem:$('cT').value}); }
$('mCfg').addEventListener('show.bs.modal',()=>{ $('cT').value=tpl; prevCfg(); });
$('cT').addEventListener('input',prevCfg);
$('cR').onclick=()=>{ $('cT').value=DEF_TPL; prevCfg(); };
$('fCfg').addEventListener('submit', async e=>{ e.preventDefault(); try{ await saveTpl($('cT').value.trim()||DEF_TPL); modal('mCfg')?.hide(); toast('Mensagem padrão salva'); }catch(err){ fail(err); } });

/* ---------- importar ---------- */
$('mImp').addEventListener('show.bs.modal',()=>showErr('iE',''));
$('mImp').addEventListener('shown.bs.modal',()=>$('iT').focus());
$('fImp').addEventListener('submit', async e=>{ e.preventDefault(); const def=$('iC').value.trim(), dono=$('iD').value, out=[]; let bad=0;
  if(!donos.includes(dono)) return showErr('iE','Selecione de quem são os vídeos.');
  for(const raw of $('iT').value.split('\n')){ const line=raw.trim(); if(!line) continue;
    const um=line.match(/https?:\/\/\S+/i); if(!um){ bad++; continue; }
    let titulo, categoria=def;
    if(line.includes('|')){ const p=line.split('|').map(s=>s.trim()); titulo=p[0]; categoria=p[2]||def; }
    else titulo=line.replace(um[0],'').replace(/[\s\-–—:]+$/,'').replace(/^[\s\-–—:]+/,'').trim();
    const url=um[0].replace(/[)>,.]+$/,'');
    if(!titulo){ bad++; continue; }
    if(links.some(x=>x.url===url)||out.some(x=>x.url===url)) continue;
    out.push({id:uid(), titulo, url, categoria, dono, tags:'', mensagem:'', criadoEm:Date.now()});
  }
  if(!out.length) return showErr('iE', bad?'Nenhuma linha reconhecida. Cada linha precisa de um título e um link.':'Nada novo para importar.');
  try{ await saveMany(out); modal('mImp')?.hide(); $('iT').value='';
    toast(`${out.length} vídeo${out.length>1?'s':''} importado${out.length>1?'s':''}${bad?` · ${bad} linha(s) ignorada(s)`:''}`); }catch(err){ fail(err); } });

/* ---------- treinamentos ---------- */
// Cada treinamento tem um arquivo anexado, um link, ou os dois.
// Na nuvem o arquivo vai em partes de 2 MB (a Vercel limita cada requisição a 4,5 MB); no modo local fica no navegador.
const API_T='/api/treinamentos', MB=1024*1024, PARTE=2*MB, MAX_ARQ=20*MB, MAX_ARQ_LOCAL=2*MB, MAX_TOTAL=300*MB;
const LS_T='videoteca-treinamentos', LS_ARQ='videoteca-arquivo-';
const ICON_DOWN='<svg class="ic" viewBox="0 0 24 24"><path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14"/></svg>';
const ICON_FILE='<svg class="ic" viewBox="0 0 24 24"><path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4"/></svg>';
const ICON_CLIP='<svg class="ic" viewBox="0 0 24 24"><path d="m21 11-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7"/></svg>';

let treinos=[], tcat='', editT=null, tLoading=true, tErro=false, arqNovo=null, arqTirado=false, enviando=false;
let catsNovasT=[];          // categorias de treinamento criadas no seletor que ainda não têm treinamento salvo
const baixando=new Map();   // id do treinamento -> % já baixado

const tamanho = b => b<1024 ? `${b} B` : b<MB ? `${Math.round(b/1024)} KB` : `${(b/MB).toLocaleString('pt-BR',{maximumFractionDigits:1})} MB`;
const extensao = nome => (/\.([a-z0-9]{1,5})$/i.exec(nome||'')?.[1]||'').toUpperCase();
const qtdT = n => `${n} treinamento${n===1?'':'s'}`;
// Quadradinho com a extensão do arquivo (PDF, PPTX…), com cor fixa por tipo.
function tipoArq(nome){ const e=extensao(nome); return `<span class="tipo" style="--h:${hue(e||'arquivo')}" aria-hidden="true">${e?esc(e):ICON_FILE}</span>`; }
const txtBaixar = id => ICON_DOWN+(baixando.has(id) ? `Baixando ${baixando.get(id)}%` : 'Baixar');

function renderT(){
  const toks=words($('tq').value.trim()).filter(w=>!STOP.has(w)), cs=cats(treinos);
  $('tcats').innerHTML = chips(cs, treinos.length, tcat);
  $('nTre').textContent = treinos.length || '';
  $('tcount').textContent = tLoading ? 'Carregando…' : treinos.length ? `${qtdT(treinos.length)} · ${cs.length} categoria${cs.length>1?'s':''}` : 'Nenhum treinamento anexado ainda';

  const r = treinos.filter(t=>!tcat || ((t.categoria||'').trim()||'Sem categoria')===tcat)
    .map(t=>({t,...score({titulo:t.titulo, categoria:t.categoria, tags:`${t.descricao||''} ${t.arquivo?.nome||''}`}, toks)}))
    .filter(x=>x.s>0)
    .sort(toks.length ? (a,b)=>b.s-a.s||a.t.titulo.localeCompare(b.t.titulo,'pt-BR') : (a,b)=>(b.t.criadoEm||0)-(a.t.criadoEm||0));
  $('tinfo').textContent = toks.length||tcat ? `${r.length} resultado${r.length===1?'':'s'}` : '';

  $('tlist').innerHTML = r.map(({t,m})=>`
    <article class="card video treino border rounded-4" data-id="${esc(t.id)}">
      <div class="card-body p-3 p-md-4">
        <div class="row g-3 align-items-center">
          <div class="col-auto">${t.arquivo ? tipoArq(t.arquivo.nome) : `<span class="tipo link" aria-hidden="true">${ICON_LINK}</span>`}</div>
          <div class="col min-w-0">
            <div class="d-flex flex-wrap align-items-center gap-2 mb-1">
              <span class="badge rounded-pill text-bg-success">${esc(t.categoria||'Sem categoria')}</span>
              <span class="small text-body-secondary">Anexado em ${new Date(t.criadoEm).toLocaleDateString('pt-BR')}</span>
            </div>
            <h3 class="h6 fw-semibold mb-1">${highlight(t.titulo,m)}</h3>
            ${t.arquivo?`<div class="small text-body-secondary text-truncate detalhe">${esc(t.arquivo.nome)} · ${tamanho(t.arquivo.tamanho)}</div>`:''}
            ${t.url?`<div class="small text-body-secondary text-truncate detalhe">${esc(t.url)}</div>`:''}
            ${t.descricao?`<p class="small text-body-secondary mb-0 mt-2 msg">${esc(t.descricao)}</p>`:''}
          </div>
          <div class="col-12 col-lg-auto d-flex flex-wrap gap-2">
            ${t.arquivo?`<button class="btn btn-success fw-semibold" data-a="baixar"${baixando.has(t.id)?' disabled':''}>${txtBaixar(t.id)}</button>`:''}
            ${/^https?:\/\//i.test(t.url)?`<a class="btn ${t.arquivo?'btn-outline-success':'btn-success fw-semibold'}" href="${esc(t.url)}" target="_blank" rel="noopener" aria-label="Abrir o link de ${esc(t.titulo)}">${ICON_OPEN}Abrir link</a>`:''}
            <button class="btn btn-link text-body-secondary" data-a="edit" aria-label="Editar ${esc(t.titulo)}">${ICON_EDIT}Editar</button>
          </div>
        </div>
      </div>
    </article>`).join('');

  $('tempty').innerHTML = tLoading ? '' : tErro && !treinos.length
    ? `<div class="vazio rounded-4 text-center p-5 mt-2"><h2 class="h5 fw-bold">Não foi possível carregar os treinamentos</h2><p class="text-body-secondary mb-0">Recarregue a página para tentar de novo.</p></div>`
    : !treinos.length
    ? `<div class="vazio rounded-4 text-center p-5 mt-2"><h2 class="h4 fw-bold">Nenhum treinamento anexado</h2><p class="text-body-secondary">Anexe apostilas, apresentações e gravações dos treinamentos do sistema para a equipe encontrar tudo num lugar só.</p>
       <button class="btn btn-success fw-semibold" data-e="novo">${ICON_CLIP}Anexar treinamento</button></div>`
    : !r.length ? `<div class="vazio rounded-4 text-center p-5 mt-2"><h2 class="h5 fw-bold">Nada encontrado</h2><p class="text-body-secondary mb-0">Tente outra palavra${tcat?' ou remova o filtro de categoria':''}.</p></div>` : '';
}

/* armazenamento dos treinamentos */
const base64 = blob => new Promise((ok,erro)=>{ const fr=new FileReader();
  fr.onload=()=>ok(String(fr.result).split(',')[1]||''); fr.onerror=()=>erro(new Error('Não foi possível ler o arquivo.')); fr.readAsDataURL(blob); });
function persistT(lista){ try{ localStorage.setItem(LS_T, JSON.stringify(lista)); }catch(e){ throw new Error('Não há espaço no navegador para salvar.'); } }
function readLocalT(){ try{ const d=JSON.parse(localStorage.getItem(LS_T)||'[]'); return Array.isArray(d)?d:[]; }catch(e){ return []; } }

// Envia o arquivo novo (se houver) e depois salva o treinamento. "prog" recebe o % enviado.
async function saveTreino(t, arq, prog){
  const antigo=treinos.find(x=>x.id===t.id)?.arquivo;
  if(arq){
    const a={id:uid(), nome:arq.name.slice(0,200), tipo:(arq.type||'').slice(0,100), tamanho:arq.size, partes:Math.ceil(arq.size/PARTE)};
    if(local){ const dados=await base64(arq);
      try{ localStorage.setItem(LS_ARQ+a.id, dados); }catch(e){ throw new Error('Não há espaço no navegador para este arquivo.'); } }
    else for(let n=0;n<a.partes;n++){ prog(Math.round(n/a.partes*100)); await api({acao:'parte', arquivo:a.id, n, dados:await base64(arq.slice(n*PARTE,(n+1)*PARTE))}, API_T); }
    prog(100); t.arquivo=a;
  }
  const lista=[t, ...treinos.filter(x=>x.id!==t.id)];
  if(local){
    try{ persistT(lista); }catch(e){ if(arq) localStorage.removeItem(LS_ARQ+t.arquivo.id); throw e; }
    if(antigo && antigo.id!==t.arquivo?.id) localStorage.removeItem(LS_ARQ+antigo.id);
  } else await api({acao:'salvar', treinamento:t}, API_T);
  treinos=lista; renderT();
}
async function delTreino(t){
  if(!local) await api({acao:'excluir', id:t.id}, API_T);
  const lista=treinos.filter(x=>x.id!==t.id);
  if(local){ persistT(lista); if(t.arquivo) localStorage.removeItem(LS_ARQ+t.arquivo.id); }
  treinos=lista; renderT();
}

// Baixa o arquivo parte por parte, junta tudo e entrega ao navegador com o nome original.
async function baixar(t){
  const a=t.arquivo; if(!a || baixando.has(t.id)) return;
  const marca=()=>{ const b=$('tlist').querySelector(`[data-id="${CSS.escape(t.id)}"] [data-a="baixar"]`); if(b){ b.disabled=baixando.has(t.id); b.innerHTML=txtBaixar(t.id); } };
  baixando.set(t.id,0); marca();
  try{
    let blob;
    if(local){
      const b64=localStorage.getItem(LS_ARQ+a.id); if(!b64) throw new Error('Arquivo não encontrado neste navegador.');
      const bin=atob(b64), u8=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i);
      blob=new Blob([u8],{type:a.tipo||'application/octet-stream'});
    } else {
      const partes=[];
      for(let n=0;n<a.partes;n++){ baixando.set(t.id,Math.round(n/a.partes*100)); marca();
        const r=await fetch(`${API_T}?arquivo=${encodeURIComponent(a.id)}&parte=${n}`,{cache:'no-store'});
        if(!r.ok) throw new Error('Não foi possível baixar o arquivo. Tente de novo.');
        partes.push(await r.arrayBuffer()); }
      blob=new Blob(partes,{type:a.tipo||'application/octet-stream'});
    }
    const url=URL.createObjectURL(blob), el=document.createElement('a');
    el.href=url; el.download=a.nome; document.body.appendChild(el); el.click(); el.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }catch(err){ fail(err); }
  finally{ baixando.delete(t.id); marca(); }
}

/* formulário de anexar / editar treinamento */
makePicker('tC', {
  items:()=>catItems(treinos, catsNovasT, qtdT), icone:corCat, placeholder:'Sem categoria', vazio:'Sem categoria', busca:'Buscar ou criar categoria…',
  criar:t=>{ const c=t.slice(0,60); if(!catsNovasT.some(x=>mesmoNome(x,c))) catsNovasT.push(c); return c; },
  criarTxt:t=>`Criar categoria “${t}”`,
});

// Mostra a área para anexar ou o arquivo escolhido (novo ou o que já estava salvo).
function mostraArq(){
  const a = arqNovo ? {nome:arqNovo.name, tamanho:arqNovo.size} : (!arqTirado && editT?.arquivo) || null;
  $('tZona').classList.toggle('d-none',!!a); $('tArq').classList.toggle('d-none',!a);
  $('tArqInfo').innerHTML = a ? `${tipoArq(a.nome)}<div class="min-w-0"><div class="fw-medium text-truncate">${esc(a.nome)}</div><div class="small text-body-secondary">${tamanho(a.tamanho)}${arqNovo?' · será enviado ao salvar':''}</div></div>` : '';
}
function escolheArq(f){
  if(!f || enviando) return;
  const max=local?MAX_ARQ_LOCAL:MAX_ARQ;
  if(!f.size) return showErr('tE','O arquivo está vazio.');
  if(f.size>max) return showErr('tE',`O arquivo tem ${tamanho(f.size)} e o limite é ${tamanho(max)}. Para arquivos maiores, coloque no Drive e informe o link.`);
  const usado=treinos.reduce((s,t)=>s+(t.arquivo&&t.id!==editT?.id ? t.arquivo.tamanho : 0),0);
  if(!local && usado+f.size>MAX_TOTAL) return showErr('tE','Não há mais espaço para arquivos. Exclua treinamentos antigos ou informe um link.');
  showErr('tE',''); arqNovo=f; arqTirado=false; mostraArq();
  if(!$('tT').value.trim()) $('tT').value=f.name.replace(/\.[^.]+$/,'').replace(/_+/g,' ').trim().slice(0,160);
}
function openT(t){
  editT=t||null; arqNovo=null; arqTirado=false;
  $('mTreT').textContent=t?'Editar treinamento':'Anexar treinamento';
  $('tDel').classList.toggle('d-none',!t); confirmaDelT(false,false); showErr('tE','');
  $('tT').value=t?.titulo||''; $('tU').value=t?.url||''; $('tD').value=t?.descricao||'';
  setVal('tC', t?.categoria||(tcat&&tcat!=='Sem categoria'?tcat:''));
  $('tAH').textContent=`PDF, apresentação, planilha ou qualquer outro arquivo de até ${tamanho(local?MAX_ARQ_LOCAL:MAX_ARQ)}.`;
  mostraArq(); modal('mTre')?.show();
}
// Durante o envio o formulário fica travado e o modal não fecha.
function emEnvio(on){ enviando=on; document.querySelector('#mTre .modal-dialog').inert=on; $('tOk').textContent=on?'Enviando…':'Salvar'; }

$('mTre').addEventListener('shown.bs.modal',()=>(editT?$('tT'):$('tA')).focus());
$('mTre').addEventListener('hide.bs.modal',e=>{ if(enviando) e.preventDefault(); });
$('tA').addEventListener('change',()=>{ escolheArq($('tA').files[0]); $('tA').value=''; });
$('tTroca').onclick=()=>$('tA').click();
$('tTira').onclick=()=>{ arqNovo=null; arqTirado=true; mostraArq(); $('tA').focus(); };
// Soltar o arquivo em qualquer parte do modal também anexa.
$('tZona').addEventListener('dragenter',()=>$('tZona').classList.add('arrastando'));
$('tZona').addEventListener('dragleave',e=>{ if(!$('tZona').contains(e.relatedTarget)) $('tZona').classList.remove('arrastando'); });
$('mTre').addEventListener('dragover',e=>e.preventDefault());
$('mTre').addEventListener('drop',e=>{ e.preventDefault(); $('tZona').classList.remove('arrastando'); escolheArq(e.dataTransfer.files[0]); });

$('fTre').addEventListener('submit', async e=>{ e.preventDefault(); if(enviando) return;
  const v={titulo:$('tT').value.trim(), categoria:$('tC').value.trim(), url:$('tU').value.trim(), descricao:$('tD').value.trim()};
  const manter = arqNovo||arqTirado ? null : editT?.arquivo||null;
  if(!v.titulo) return showErr('tE','Informe o título.');
  if(v.url && !/^https?:\/\/\S+$/i.test(v.url)) return showErr('tE','O link precisa começar com https://');
  if(!arqNovo && !manter && !v.url) return showErr('tE','Anexe um arquivo ou informe um link.');
  const t={...(editT||{}), ...v, id:editT?.id||uid(), criadoEm:editT?.criadoEm||Date.now(), arquivo:manter};
  showErr('tE',''); emEnvio(true);
  try{
    await saveTreino(t, arqNovo, pct=>{ $('tOk').textContent=`Enviando ${pct}%`; });
    emEnvio(false); modal('mTre')?.hide(); toast(editT?'Treinamento atualizado':'Treinamento anexado');
  }catch(err){ showErr('tE', err?.message||'Não foi possível salvar. Tente de novo.'); }
  finally{ if(enviando) emEnvio(false); }
});
const confirmaDelT=makeConfirma('tDel', {nome:()=>editT.titulo, excluir:()=>delTreino(editT), msg:'Treinamento excluído'});

$('tNew').onclick=()=>openT();
$('tq').addEventListener('input',renderT);
$('tq').addEventListener('keydown',e=>{ if(e.key==='Escape'){ $('tq').value=''; renderT(); } });
$('tcats').addEventListener('click',e=>{ const b=e.target.closest('button[data-c]'); if(!b) return; tcat=b.dataset.c===tcat?'':b.dataset.c; renderT(); });
$('tlist').addEventListener('click',e=>{ const b=e.target.closest('button[data-a]'); if(!b) return; const t=treinos.find(x=>x.id===b.closest('[data-id]').dataset.id); if(!t) return;
  if(b.dataset.a==='edit') openT(t); else baixar(t); });
$('tempty').addEventListener('click',e=>{ if(e.target.closest('[data-e]')) openT(); });

/* ---------- navegação pela barra lateral ---------- */
// A seção aberta fica no endereço (#videos ou #treinamentos), então recarregar a página mantém a aba.
const SECOES={videos:{el:'secVideos', busca:'q', nome:'Vídeos'}, treinamentos:{el:'secTre', busca:'tq', nome:'Treinamentos'}};
let secao='';
function irPara(s){
  if(!SECOES[s]) s='videos';
  if(secao && s!==secao) scrollTo(0,0);
  secao=s;
  for(const [k,v] of Object.entries(SECOES)) $(v.el).hidden = k!==s;
  document.querySelectorAll('.lateral-link').forEach(a=>{ if(a.dataset.sec===s) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current'); });
  document.title=`${SECOES[s].nome} · Biblioteca`;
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
$('empty').addEventListener('click',e=>{ const b=e.target.closest('[data-e]'); if(!b) return; b.dataset.e==='new' ? openLink() : modal('mImp')?.show(); });

/* ---------- inicialização ---------- */
const LOCAL_MSG='Modo local: os vídeos e treinamentos ficam salvos só neste navegador.';
const NUVEM_MSG='Salvo na nuvem: todo mundo com o link vê os mesmos vídeos e treinamentos.';
function readLocal(){ try{ const d=JSON.parse(localStorage.getItem('videoteca')||'{}'); return {links:Array.isArray(d.links)?d.links:[], tpl:d.tpl||'', donos:Array.isArray(d.donos)&&d.donos.length?d.donos:null}; }catch(e){ return {links:[],tpl:'',donos:null}; } }
function useLocal(){ local=true; loading=false; const d=readLocal(); links=d.links; tpl=d.tpl||DEF_TPL; if(d.donos) donos=d.donos; treinos=readLocalT(); tLoading=false; refreshPickers(); $('mode').textContent=LOCAL_MSG; render(); renderT(); }

async function load(){
  const r=await fetch(API,{cache:'no-store'});
  const ct=r.headers.get('content-type')||'';
  if(!r.ok||!ct.includes('json')) throw new Error('sem api');
  const d=await r.json();
  links=d.links.filter(l=>typeof l.titulo==='string'&&typeof l.url==='string');
  tpl=d.modelo||DEF_TPL; loading=false;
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

render(); renderT();
(async()=>{
  $('mode').textContent='Carregando…';
  try{ await load(); }catch(e){ return useLocal(); }
  local=false; offerLocal();
  loadT().catch(()=>{ tLoading=false; tErro=true; renderT(); });
  // Atualiza as listas quando alguém mais altera: ao voltar para a aba e a cada 30 s com ela aberta.
  const refresh=()=>{ if(!document.hidden){ load().catch(()=>{}); loadT().catch(()=>{}); } };
  document.addEventListener('visibilitychange',refresh);
  setInterval(refresh,30000);
})();
}
