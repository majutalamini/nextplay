// NextPlay: biblioteca do suporte com três seções (vídeos, treinamentos e barras).
// Layout em três colunas: barra lateral (seções e categorias), lista com uma busca só e o painel do item escolhido,
// que mostra a mensagem exatamente como o cliente vai receber antes de copiar.
// Os modais e o aviso rápido são do Bootstrap 5; aqui fica a lógica da aplicação.
{
const $ = id => document.getElementById(id);
const DONOS_INICIAIS = ['Kauã', 'Maria Julia', 'Central de ajuda'];
const DEF_TPL = 'Confira esse vídeo que eu preparei sobre {titulo}:\n{link}';
const DEF_TPL_T = 'Segue o treinamento sobre {titulo}:\n{link}';
const STOP = new Set('de da do das dos o a os as e em no na nos nas um uma uns umas para pra por com como que se ao aos sobre video videos'.split(' '));
const ICON_COPY = '<svg class="ic" viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/></svg>';

let links = [], tpl = DEF_TPL, tplT = DEF_TPL_T, editing = null, local = false, loading = true, donos = [...DONOS_INICIAIS];

const bs = window.bootstrap;
const modal = id => bs ? bs.Modal.getOrCreateInstance($(id)) : null;
const algumModal = () => !!document.querySelector('.modal.show');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const words = s => norm(s).split(/[^a-z0-9]+/).filter(Boolean);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const plural = (n, um, varios) => `${n} ${n===1?um:varios}`;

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
  // Sem a pontuação do fim ("…Next Fit Pro?" + "." viraria "?.")
  const t=(l.titulo||'').replace(/[?.!\s]+$/,'');
  const low = t.length>1 && t[1]===t[1].toLowerCase() ? t[0].toLowerCase()+t.slice(1) : t;
  const raw = l.mensagem||modelo, url = l.url||'', e = html ? esc : s=>s;
  const v = {titulo:low, Titulo:t, link:url, categoria:l.categoria||''};
  const txt = (html ? fmt(esc(raw)) : raw).replace(VARS,(_,k)=>e(v[k]));
  // Garante que o link sempre vá junto, mesmo se a mensagem não tiver {link}
  return raw.includes('{link}') || !url ? txt : txt.trimEnd()+'\n'+e(url);
}
// HTML para a área de transferência: parágrafos nas linhas em branco e <br> nas quebras simples.
const paraHtml = h => h.split(/\n{2,}/).map(p=>`<p>${p.replace(/\n/g,'<br>')}</p>`).join('');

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
async function saveLink(l){ if(!local) await api({acao:'salvar',link:l}); putLocal(l); if(local) persist(); draw(); }
async function saveMany(ls){ if(!local) await api({acao:'importar',links:ls}); ls.forEach(putLocal); if(local) persist(); draw(); }
async function delLink(id){ if(!local) await api({acao:'excluir',id}); links=links.filter(x=>x.id!==id); if(local) persist(); draw(); }
async function saveTpl(t, tipo){
  if(!local) await api({acao:'modelo',texto:t,tipo});
  if(tipo==='treino') tplT=t; else tpl=t;
  if(local) persist(); draw();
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

// "Copiado" aparece por 2 s no botão do item que acabou de ser copiado.
let copiadoId='', copiadoTm=0;
function marcaCopiado(id){ copiadoId=id; clearTimeout(copiadoTm); copiadoTm=setTimeout(()=>{ copiadoId=''; draw(); },2000); draw(); }

async function doCopy(l, onlyUrl){
  const ok = await (onlyUrl ? copy(l.url) : copyMsg(l));
  toast(ok ? (onlyUrl ? 'Link copiado' : 'Mensagem copiada, é só colar') : 'O navegador bloqueou a cópia');
  if(!ok) return;
  l.copiadoEm=Date.now(); marcaCopiado(l.id);
  if(local) persist(); else api({acao:'copiado',id:l.id}).catch(()=>{});
}
async function copiaTreino(t, onlyUrl){
  const ok = await (onlyUrl ? copy(t.url) : copyMsg(t, tplT));
  toast(ok ? (onlyUrl ? 'Link copiado' : 'Mensagem copiada, é só colar') : 'O navegador bloqueou a cópia');
  if(ok){ t.copiadoEm=Date.now(); marcaCopiado(t.id); }
}

/* ---------- donos e categorias ---------- */
// Cor fixa tirada do nome, para cada dono/categoria manter sempre a mesma.
function hue(nome){ let h=0; for(const c of norm(nome)) h=(h*31+c.charCodeAt(0))%360; return h; }
function avatar(nome){
  const ini=[...nome.trim()][0]?.toUpperCase()||'?';
  return `<span class="avatar" style="--h:${hue(nome)}" aria-hidden="true">${esc(ini)}</span>`;
}
const corCat = c => c ? `<span class="cor" style="--h:${hue(c)}" aria-hidden="true"></span>` : '<span class="cor vazia" aria-hidden="true"></span>';
const qtd = n => plural(n,'vídeo','vídeos');
const mesmoNome = (a,b) => a.localeCompare(b,'pt-BR',{sensitivity:'accent'})===0;
const catDe = x => (x.categoria||'').trim()||'Sem categoria';
function cats(lista){ const m=new Map(); for(const l of lista){ const c=catDe(l); m.set(c,(m.get(c)||0)+1); } return [...m].sort((a,b)=>a[0].localeCompare(b[0],'pt-BR')); }
let catsNovas=[];  // categorias criadas no seletor que ainda não têm vídeo salvo

function donoItems(){
  const n=new Map(); for(const l of links) if(l.dono) n.set(l.dono,(n.get(l.dono)||0)+1);
  return donos.map(d=>({value:d, label:d, icon:avatar(d), meta:n.has(d)?qtd(n.get(d)):''}));
}
// Também usada pelos treinamentos e barras, com a lista, as categorias novas e o texto de quantidade deles.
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

/* ---------- dica do campo de link ---------- */
// Reconhece a plataforma pelo endereço e avisa na hora se o link já está na biblioteca.
const PLATAFORMAS=[
  [/(^|\.)(youtube\.com|youtu\.be)$/,'YouTube'], [/(^|\.)loom\.com$/,'Loom'], [/(^|\.)vimeo\.com$/,'Vimeo'],
  [/^drive\.google\.com$/,'Google Drive'], [/^docs\.google\.com$/,'Google Docs'], [/(^|\.)tinrec\.app$/,'TinRec'], [/(^|\.)cap\.so$/,'Cap'],
  [/(sharepoint\.com|onedrive\.live\.com|1drv\.ms)$/,'OneDrive'],
  [/(^|\.)notion\.(so|site)$/,'Notion'], [/(^|\.)canva\.com$/,'Canva'], [/(^|\.)figma\.com$/,'Figma'],
];
function plataforma(url){
  let h=''; try{ h=new URL(url).hostname.replace(/^www\./,''); }catch(e){}
  const p=PLATAFORMAS.find(([r])=>r.test(h));
  return p ? p[1] : h;
}
const urlOk = u => /^https?:\/\/\S+\.\S+$/i.test(u);
function dicaUrl(campo, dica, lista, atual, vazio){
  const u=$(campo).value.trim(), el=$(dica), dup=u && lista.find(x=>x.url===u && x.id!==atual?.id);
  el.className='dica'+(!u ? '' : dup||!urlOk(u) ? ' alerta' : ' ok');
  el.textContent = !u ? vazio : dup ? `Já existe: “${dup.titulo}”` : urlOk(u) ? `${plataforma(u)||'Link'} reconhecido` : 'O link precisa começar com https://';
}

/* ---------- novo / editar vídeo ---------- */
makePicker('fD', {
  items:donoItems, icone:avatar, placeholder:'De quem é', busca:'Buscar ou adicionar dono…',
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
function formVal(){ return {titulo:$('fT').value.trim(), url:$('fU').value.trim(), categoria:$('fC').value.trim(), tags:$('fK').value.trim(), mensagem:$('fM').value.trim(), dono:$('fD').value}; }
function prevLink(){
  const v=formVal(); $('fP').innerHTML=message({...v, titulo:v.titulo||'título do vídeo', url:v.url||'https://…'}, tpl, true);
  dicaUrl('fU','fUH',links,editing,'YouTube, Google Drive, Loom, TinRec ou Cap.');
}
function openLink(l){
  editing=l||null; $('mLinkT').textContent=l?'Editar vídeo':'Novo vídeo';
  $('fDel').classList.toggle('d-none',!l); confirmaDel(false,false); showErr('fE',''); delete $('fE').dataset.ok;
  $('fT').value=l?.titulo||''; $('fU').value=l?.url||''; setVal('fC', l?.categoria||(estado.cat&&estado.cat!=='Sem categoria'&&estado.secao==='videos'?estado.cat:'')); $('fK').value=l?.tags||''; $('fM').value=l?.mensagem||''; setVal('fD', donos.includes(l?.dono)?l.dono:'');
  prevLink(); modal('mLink')?.show();
}
['fT','fU','fM'].forEach(id=>$(id).addEventListener('input',prevLink));
$('fU').addEventListener('input',()=>delete $('fE').dataset.ok);
$('mLink').addEventListener('shown.bs.modal',()=>(editing?$('fT'):$('fU')).focus());
$('fLink').addEventListener('submit', async e=>{ e.preventDefault(); const v=formVal();
  if(!urlOk(v.url)) return showErr('fE','Cole um link que comece com https://');
  if(!v.titulo) return showErr('fE','Informe o título.');
  if(!donos.includes(v.dono)) return showErr('fE','Informe de quem é o vídeo.');
  const dup=links.find(x=>x.url===v.url && x.id!==editing?.id);
  if(dup && !$('fE').dataset.ok){ $('fE').dataset.ok='1'; return showErr('fE',`Este link já está salvo como “${dup.titulo}”. Clique em Salvar de novo para manter os dois.`); }
  const l={...(editing||{}), ...v, id:editing?.id||uid(), criadoEm:editing?.criadoEm||Date.now()};
  try{ await saveLink(l); estado.sel=l.id; modal('mLink')?.hide(); toast(editing?'Alterações salvas':'Salvo na biblioteca'); draw(); }catch(err){ fail(err); } });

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
    try{ await o.excluir(); modal(mod.id)?.hide(); fecharDet(); toast(o.msg); }catch(err){ $(p+'Ok').disabled=false; fail(err); } };
  return set;
}
const confirmaDel=makeConfirma('fDel', {nome:()=>editing.titulo, excluir:()=>delLink(editing.id), msg:'Vídeo excluído'});

/* ---------- mensagem padrão ---------- */
// O mesmo modal edita a mensagem dos vídeos ou a dos treinamentos, conforme a seção aberta.
let cfgTipo='';
const cfgPadrao = () => cfgTipo==='treino' ? DEF_TPL_T : DEF_TPL;
function prevCfg(){
  const ex = cfgTipo==='treino' ? {titulo:'Cadastro de planos e contratos', url:'https://www.loom.com/share/exemplo', categoria:'Contrato'}
    : {titulo:'Como cancelar uma venda e estornar o recebimento', url:'https://www.youtube.com/watch?v=exemplo', categoria:'Financeiro'};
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
// Botões "+ Título", "+ Link" e "+ Categoria": colocam a variável onde está o cursor.
document.querySelectorAll('[data-var]').forEach(b=>b.addEventListener('click',()=>{
  const ta=$('cT'); ta.setRangeText(`{${b.dataset.var}}`, ta.selectionStart, ta.selectionEnd, 'end'); ta.focus(); prevCfg();
}));
function openCfg(){
  cfgTipo = estado.secao==='treinamentos' ? 'treino' : '';
  $('mCfgT').textContent = cfgTipo==='treino' ? 'Mensagem padrão dos treinamentos' : 'Mensagem padrão dos vídeos';
  $('cT').value = cfgTipo==='treino' ? tplT : tpl; prevCfg();
  fecharSide(); modal('mCfg')?.show();
}
$('cT').addEventListener('input',prevCfg);
$('cR').onclick=()=>{ $('cT').value=cfgPadrao(); prevCfg(); };
$('fCfg').addEventListener('submit', async e=>{ e.preventDefault(); try{ await saveTpl($('cT').value.trim()||cfgPadrao(), cfgTipo); modal('mCfg')?.hide(); toast('Mensagem padrão salva'); }catch(err){ fail(err); } });

/* ---------- treinamentos ---------- */
// Cada treinamento é um link (gravação, pasta no Drive, Loom…), com título, categoria e descrição.
const API_T='/api/treinamentos', LS_T='videoteca-treinamentos';
let treinos=[], editT=null, tLoading=true, tErro=false;
let catsNovasT=[];  // categorias de treinamento criadas no seletor que ainda não têm treinamento salvo
const qtdT = n => plural(n,'treinamento','treinamentos');

function persistT(lista){ try{ localStorage.setItem(LS_T, JSON.stringify(lista)); }catch(e){ throw new Error('Não há espaço no navegador para salvar.'); } }
function readLocalT(){ try{ const d=JSON.parse(localStorage.getItem(LS_T)||'[]'); return Array.isArray(d)?d:[]; }catch(e){ return []; } }
async function saveTreino(t){
  const lista=[t, ...treinos.filter(x=>x.id!==t.id)];
  if(local) persistT(lista); else await api({acao:'salvar', treinamento:t}, API_T);
  treinos=lista; draw();
}
async function delTreino(t){
  const lista=treinos.filter(x=>x.id!==t.id);
  if(local) persistT(lista); else await api({acao:'excluir', id:t.id}, API_T);
  treinos=lista; draw();
}

makePicker('tC', {
  items:()=>catItems(treinos, catsNovasT, qtdT), icone:corCat, placeholder:'Sem categoria', vazio:'Sem categoria', busca:'Buscar ou criar categoria…',
  criar:t=>{ const c=t.slice(0,60); if(!catsNovasT.some(x=>mesmoNome(x,c))) catsNovasT.push(c); return c; },
  criarTxt:t=>`Criar categoria “${t}”`,
  onChange:()=>prevT(),
});
function prevT(){
  $('tP').innerHTML=message({titulo:$('tT').value.trim()||'título do treinamento', url:$('tU').value.trim()||'https://…', categoria:$('tC').value}, tplT, true);
  dicaUrl('tU','tUH',treinos,editT,'Gravação, pasta no Drive, Loom, YouTube ou página do treinamento.');
}
function openT(t){
  editT=t||null;
  $('mTreT').textContent=t?'Editar treinamento':'Novo treinamento';
  $('tDel').classList.toggle('d-none',!t); confirmaDelT(false,false); showErr('tE',''); delete $('tE').dataset.ok;
  $('tT').value=t?.titulo||''; $('tU').value=t?.url||''; $('tD').value=t?.descricao||'';
  setVal('tC', t?.categoria||(estado.cat&&estado.cat!=='Sem categoria'&&estado.secao==='treinamentos'?estado.cat:''));
  prevT(); modal('mTre')?.show();
}
['tT','tU'].forEach(id=>$(id).addEventListener('input',prevT));
$('mTre').addEventListener('shown.bs.modal',()=>(editT?$('tT'):$('tU')).focus());
$('tU').addEventListener('input',()=>delete $('tE').dataset.ok);
$('fTre').addEventListener('submit', async e=>{ e.preventDefault();
  const v={titulo:$('tT').value.trim(), url:$('tU').value.trim(), categoria:$('tC').value.trim(), descricao:$('tD').value.trim()};
  if(!urlOk(v.url)) return showErr('tE','Cole um link que comece com https://');
  if(!v.titulo) return showErr('tE','Informe o título.');
  const dup=treinos.find(x=>x.url===v.url && x.id!==editT?.id);
  if(dup && !$('tE').dataset.ok){ $('tE').dataset.ok='1'; return showErr('tE',`Este link já está salvo como “${dup.titulo}”. Clique em Salvar de novo para manter os dois.`); }
  const t={...(editT||{}), ...v, id:editT?.id||uid(), criadoEm:editT?.criadoEm||Date.now()};
  try{ await saveTreino(t); estado.sel=t.id; modal('mTre')?.hide(); toast(editT?'Alterações salvas':'Salvo na biblioteca'); draw(); }
  catch(err){ showErr('tE', err?.message||'Não foi possível salvar. Tente de novo.'); }
});
const confirmaDelT=makeConfirma('tDel', {nome:()=>editT.titulo, excluir:()=>delTreino(editT), msg:'Treinamento excluído'});

/* ---------- barras ---------- */
// Respostas prontas do suporte: título, categoria, texto e imagens.
// "Copiar barra" leva o texto e as imagens juntos; clicar numa imagem do painel copia só aquela imagem.
const API_B='/api/barras', LS_B='nextplay-barras';
const MAX_IMGS=10, MAX_LADO=1920, MAX_IMG=1000000, MAX_ENVIO=3500000;  // tamanhos em caracteres da data URL

let barras=[], editB=null, bLoading=true, bErro=false, bImgs=[];
let catsNovasB=[];  // categorias de barra criadas no seletor que ainda não têm barra salva
const qtdB = n => plural(n,'barra','barras');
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
  toast(r==='ok' ? 'Barra copiada, é só colar'
    : r==='texto' ? 'Só o texto foi copiado; copie as imagens clicando nelas' : 'O navegador bloqueou a cópia');
  if(!r) return;
  b.copiadoEm=Date.now(); marcaCopiado(b.id);
  if(local){ try{ persistB(barras); }catch(e){} } else api({acao:'copiado', id:b.id}, API_B).catch(()=>{});
}
async function copiarImagem(src){
  try{
    if(!window.ClipboardItem || !navigator.clipboard?.write) throw new Error();
    await navigator.clipboard.write([new ClipboardItem({'image/png':pngBlob(src)})]);
    toast('Imagem copiada');
  }catch(e){ toast('O navegador bloqueou a cópia da imagem'); }
}

/* armazenamento das barras */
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
  barras=lista; draw();
}
async function delBarra(b){
  const lista=barras.filter(x=>x.id!==b.id);
  if(local) persistB(lista); else await api({acao:'excluir', id:b.id}, API_B);
  barras=lista; draw();
}

/* formulário de nova / editar barra */
makePicker('bC', {
  items:()=>catItems(barras, catsNovasB, qtdB), icone:corCat, placeholder:'Sem categoria', vazio:'Sem categoria', busca:'Buscar ou criar categoria…',
  criar:t=>{ const c=t.slice(0,60); if(!catsNovasB.some(x=>mesmoNome(x,c))) catsNovasB.push(c); return c; },
  criarTxt:t=>`Criar categoria “${t}”`,
});
function prevB(){
  const t=$('bX').value.trim();
  $('bP').innerHTML=(t?fmt(esc(t)):'') + (bImgs.length?`<div class="prev-imgs">${bImgs.map(i=>`<img src="${esc(i.src)}" alt="">`).join('')}</div>`:'');
}
function drawImgs(){
  $('bImgs').innerHTML = bImgs.map((im,k)=>`<div class="barra-up"><img src="${esc(im.src)}" alt="Imagem ${k+1}"><button type="button" class="barra-up-x" data-rm="${k}" title="Remover imagem" aria-label="Remover imagem ${k+1}">×</button></div>`).join('')
    + (bImgs.length<MAX_IMGS ? `<button type="button" class="barra-add" data-add>${ICON_PLUS}<span>Adicionar imagem</span><small>ou Ctrl+V</small></button>` : '');
  prevB();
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
  $('mBarT').textContent=b?'Editar barra':'Nova barra';
  $('bDel').classList.toggle('d-none',!b); confirmaDelB(false,false); showErr('bE','');
  $('bT').value=b?.titulo||''; $('bX').value=b?.texto||'';
  setVal('bC', b?.categoria||(estado.cat&&estado.cat!=='Sem categoria'&&estado.secao==='barras'?estado.cat:''));
  bImgs=(b?.imagens||[]).map(i=>({...i})); drawImgs();
  modal('mBar')?.show();
}
$('mBar').addEventListener('shown.bs.modal',()=>$('bT').focus());
$('bX').addEventListener('input',prevB);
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
  if(!local && novas>MAX_ENVIO) return showErr('bE','As imagens novas são grandes demais para salvar de uma vez. Salve com menos imagens e adicione as outras editando a barra.');
  const b={...(editB||{}), ...v, imagens:bImgs.map(i=>({...i})), id:editB?.id||uid(), criadoEm:editB?.criadoEm||Date.now()};
  $('bSave').disabled=true;
  try{ await saveBarra(b); estado.sel=b.id; modal('mBar')?.hide(); toast(editB?'Alterações salvas':'Salvo na biblioteca'); draw(); }
  catch(err){ showErr('bE', err?.message||'Não foi possível salvar. Tente de novo.'); }
  finally{ $('bSave').disabled=false; }
});
const confirmaDelB=makeConfirma('bDel', {nome:()=>editB.titulo, excluir:()=>delBarra(editB), msg:'Barra excluída'});

/* ---------- seções ---------- */
// O que muda de uma seção para outra: de onde vêm os itens, como a busca os lê, o que aparece em cada linha e no painel.
const ICONES={
  videos:'<svg class="ic" viewBox="0 0 24 24"><path d="M4 6h16v12H4zM10.5 9.5v5l4-2.5z"/></svg>',
  treinamentos:'<svg class="ic" viewBox="0 0 24 24"><path d="m2 9 10-5 10 5-10 5zM6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5"/></svg>',
  barras:'<svg class="ic" viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4zM8 9h8M8 12h5"/></svg>',
};
const nImgs = n => n ? (n===1 ? '1 imagem' : `${n} imagens`) : '';
const SEC={
  videos:{ nome:'Vídeos', novo:'Novo vídeo', um:'vídeo', varios:'vídeos',
    itens:()=>links, carregando:()=>loading, erro:()=>false, abrir:openLink,
    campos:l=>l,
    meta:l=>[catDe(l), l.dono, plataforma(l.url)],
    msg:l=>message(l, tpl, true), copiar:(l,u)=>doCopy(l,u), copiarTxt:'Copiar mensagem com link',
    vazio:'Adicione o primeiro vídeo para a equipe encontrar tudo num lugar só.' },
  treinamentos:{ nome:'Treinamentos', novo:'Novo treinamento', um:'treinamento', varios:'treinamentos',
    itens:()=>treinos, carregando:()=>tLoading, erro:()=>tErro, abrir:openT,
    campos:t=>({titulo:t.titulo, categoria:t.categoria, tags:`${t.descricao||''} ${plataforma(t.url)}`}),
    meta:t=>[catDe(t), plataforma(t.url), t.criadoEm && new Date(t.criadoEm).toLocaleDateString('pt-BR')],
    msg:t=>message(t, tplT, true), copiar:(t,u)=>copiaTreino(t,u), copiarTxt:'Copiar mensagem com link',
    vazio:'Adicione os links das gravações e materiais dos treinamentos para a equipe encontrar tudo num lugar só.' },
  barras:{ nome:'Barras', novo:'Nova barra', um:'barra', varios:'barras',
    itens:()=>barras, carregando:()=>bLoading, erro:()=>bErro, abrir:openB,
    campos:b=>({titulo:b.titulo, categoria:b.categoria, tags:b.texto}),
    meta:b=>[catDe(b), nImgs(b.imagens.length)],
    msg:b=>b.texto?fmt(esc(b.texto)):'', copiar:b=>copiarBarra(b), copiarTxt:'Copiar barra',
    vazio:'Cadastre as respostas que você mais usa no suporte, com texto e imagens, e copie com um clique.' },
};

// Vídeos com algo para ajustar: aparecem em "Para revisar", com o motivo.
function porque(l){
  if(/drive\.google\.com\/drive\/(u\/\d+\/)?(my-drive|home)\/?$/i.test(l.url||'')) return 'O link abre o Drive de quem clica, não o vídeo';
  const mesmo=links.find(y=>y.id!==l.id && y.url===l.url);
  if(mesmo) return mesmo.titulo===l.titulo ? 'Cadastrado duas vezes' : `Mesmo link de “${mesmo.titulo}”`;
  const c=(l.categoria||'').trim();
  if(!c || /^(sem )?categoria$/i.test(c)) return 'Falta escolher a categoria';
  return l.dono ? '' : 'Falta informar o dono';
}

/* ---------- estado da tela ---------- */
// A seção aberta fica no endereço (#videos, #treinamentos ou #barras); a busca vale para as três.
const estado={secao:'videos', cat:'', dono:'', revisar:false, sel:''};
let shown=[], atual=null;
const toks = () => words($('q').value.trim()).filter(w=>!STOP.has(w));
const telaPequena = () => matchMedia('(max-width: 860px)').matches;

function buscar(s, tk, todas){
  const cfg=SEC[s];
  let r=cfg.itens().map(x=>({x,...score(cfg.campos(x),tk)})).filter(z=>z.s>0);
  if(!todas) r=r.filter(({x})=>(!estado.cat||catDe(x)===estado.cat)
    && (s!=='videos' || ((!estado.dono||x.dono===estado.dono) && (!estado.revisar||porque(x)))));
  const ord=$('sort').value, titulo=(a,b)=>a.x.titulo.localeCompare(b.x.titulo,'pt-BR');
  const by={ rel: tk.length ? (a,b)=>b.s-a.s||titulo(a,b) : (a,b)=>(b.x.criadoEm||0)-(a.x.criadoEm||0),
    az: titulo, used:(a,b)=>(b.x.copiadoEm||0)-(a.x.copiadoEm||0) };
  return r.sort(by[ord]||by.rel);
}

function irPara(s, extra){
  if(!SEC[s]) s='videos';
  const mudou=s!==estado.secao;
  Object.assign(estado, {secao:s, cat:'', dono:'', revisar:false, sel:''}, extra);
  if(location.hash.slice(1)!==s) history.replaceState(null,'','#'+s);
  document.title=`${SEC[s].nome} · NextPlay`;
  fecharSide(); fecharDet();
  if(mudou) $('list').scrollTop=0;
  draw();
}
function fecharSide(){ $('side').classList.remove('open'); }
function fecharDet(){ $('det').classList.remove('open'); }

/* ---------- desenho ---------- */
// Só troca o HTML de um bloco quando ele mudou, para não piscar imagens nem perder a rolagem.
function poe(el, html){ if(el._html!==html){ el.innerHTML=html; el._html=html; } }

function draw(){
  const s=estado.secao, cfg=SEC[s], tk=toks(), carregando=cfg.carregando();
  const r=carregando ? [] : buscar(s,tk), itens=cfg.itens();
  shown=r.map(z=>z.x);
  atual=shown.find(x=>x.id===estado.sel) || shown[0] || null;

  // Barra lateral: seções (com quantos resultados a busca achou em cada uma) e categorias da seção aberta.
  const nSec=k=>SEC[k].carregando() ? '' : tk.length ? buscar(k,tk,true).length : SEC[k].itens().length;
  const secsHtml=mob=>Object.keys(SEC).map(k=>`<button type="button" class="nav${k===s?' on':''}" data-sec="${k}"${k===s?' aria-current="page"':''}>${ICONES[k]}${mob?esc(SEC[k].nome):`<span class="nav-txt">${esc(SEC[k].nome)}</span><span class="nav-n">${nSec(k)}</span>`}</button>`).join('');
  poe($('secs'), secsHtml(false));
  poe($('secsMob'), secsHtml(true));
  poe($('cats'), [['',itens.length],...cats(itens)].map(([c,n])=>{ const on=c===estado.cat && !estado.revisar;
    return `<button type="button" class="nav${on?' on':''}" data-c="${esc(c)}" aria-pressed="${on}"><span class="nav-txt">${c?esc(c):'Todas'}</span><span class="nav-n">${n}</span></button>`; }).join(''));
  const nRev=loading ? 0 : links.filter(porque).length;
  $('bRev').hidden=!nRev; $('nRev').textContent=nRev; $('bRev').classList.toggle('on', estado.revisar);

  // Cabeçalho e filtros
  $('titulo').textContent = estado.revisar ? 'Para revisar' : cfg.nome;
  $('tNovo').textContent = cfg.novo;
  $('count').textContent = carregando ? 'Carregando…' : plural(shown.length, cfg.um, cfg.varios);
  const filtro = estado.revisar ? 'Só os que precisam de ajuste' : estado.cat;
  $('chip').hidden=!filtro;
  if(filtro){ $('chip').innerHTML=`${esc(filtro)} <span aria-hidden="true">×</span>`; $('chip').setAttribute('aria-label',`Remover filtro: ${filtro}`); }
  poe($('outros'), tk.length ? Object.keys(SEC).filter(k=>k!==s && !SEC[k].carregando()).map(k=>[k,buscar(k,tk,true).length]).filter(([,n])=>n)
    .map(([k,n])=>`<button type="button" class="outro" data-sec="${k}">${n} em ${esc(SEC[k].nome)}</button>`).join('') : '');
  $('dono').hidden = s!=='videos';
  poe($('dono'), `<option value="">Todos os donos</option>`+donos.map(d=>`<option${d===estado.dono?' selected':''}>${esc(d)}</option>`).join(''));
  $('dono').value=estado.dono;

  // Lista
  let lista;
  if(carregando) lista='<div aria-label="Carregando">'+'<div class="sk"></div>'.repeat(6)+'</div>';
  else if(cfg.erro() && !itens.length) lista=`<div class="vazio"><h2>Não foi possível carregar ${esc(cfg.nome.toLowerCase())}</h2><p>Recarregue a página para tentar de novo.</p></div>`;
  else if(!itens.length) lista=`<div class="vazio"><h2>Nada por aqui ainda</h2><p>${esc(cfg.vazio)}</p><button type="button" class="btn btn-success" data-e="novo">${esc(cfg.novo)}</button></div>`;
  else if(!r.length) lista=`<div class="vazio"><h2>${tk.length?`Nada para “${esc($('q').value.trim())}” em ${esc(cfg.nome)}`:'Nada por aqui'}</h2><p>Tente outra palavra, limpe os filtros ou cadastre o que está faltando para a equipe.</p><div class="d-flex gap-2 flex-wrap justify-content-center"><button type="button" class="btn btn-outline-light" data-e="limpar">Limpar busca e filtros</button><button type="button" class="btn btn-outline-light" data-e="novo">${esc(cfg.novo)}</button></div></div>`;
  else lista=r.map(({x,m})=>{ const on=x===atual, why=estado.revisar&&s==='videos'?porque(x):'';
    return `<article class="item${on?' on':''}" data-id="${esc(x.id)}" id="r-${esc(x.id)}">
      <button type="button" class="item-pick" data-a="pick" aria-pressed="${on}">
        <span class="item-t">${highlight(x.titulo,m)}</span>
        <span class="item-m">${esc(cfg.meta(x).filter(Boolean).join(' · '))}</span>
        ${why?`<span class="item-w">${esc(why)}</span>`:''}
      </button>
      <button type="button" class="btn btn-outline-light item-copy" data-a="copy" aria-label="Copiar: ${esc(x.titulo)}">${copiadoId===x.id?'Copiado':'Copiar'}</button>
    </article>`; }).join('');
  poe($('list'), lista);

  // Painel do item escolhido
  poe($('det'), atual ? detalhe(s, cfg, atual) : `<button type="button" class="btn btn-outline-light mob m-3 align-self-start" data-d="voltar">Voltar para a lista</button><p class="det-vazio">${carregando?'Carregando…':'Escolha um item para ver a mensagem antes de copiar.'}</p>`);
}

function detalhe(s, cfg, x){
  const why = s==='videos' ? porque(x) : '', imgs = s==='barras' ? x.imagens : [];
  const temUrl = s!=='barras' && /^https?:\/\//i.test(x.url||'');
  return `<div class="det-corpo">
    <button type="button" class="btn btn-outline-light mob align-self-start" data-d="voltar">Voltar para a lista</button>
    <div><p class="det-meta">${esc(cfg.meta(x).filter(Boolean).join(' · '))}</p><h2 class="det-t">${esc(x.titulo)}</h2></div>
    ${why?`<p class="det-aviso">${esc(why)}</p>`:''}
    ${s==='treinamentos'&&x.descricao?`<p class="det-desc">${esc(x.descricao)}</p>`:''}
    ${cfg.msg(x)||!imgs.length?`<div><h3 class="det-h">O cliente vai receber</h3><div class="bolha">${cfg.msg(x)}</div></div>`:''}
    ${imgs.length?`<div><h3 class="det-h">${imgs.length===1?'1 imagem vai junto':`${imgs.length} imagens vão junto`} com o texto. Clique numa para copiar só ela.</h3>
      <div class="det-imgs">${imgs.map((im,k)=>`<button type="button" class="det-img" data-img="${k}" aria-label="Copiar imagem ${k+1} de ${imgs.length}"><img src="${esc(im.src)}" alt="Imagem ${k+1} de ${imgs.length}" loading="lazy"><span aria-hidden="true">${ICON_COPY}Copiar imagem</span></button>`).join('')}</div></div>`:''}
  </div>
  <div class="det-acoes">
    <button type="button" class="btn btn-success btn-lg" data-d="copy">${copiadoId===x.id?'Copiado':esc(cfg.copiarTxt)}</button>
    <div class="d-flex gap-2">
      ${temUrl?`<button type="button" class="btn btn-outline-light" data-d="url">Só o link</button><a class="btn btn-outline-light" href="${esc(x.url)}" target="_blank" rel="noopener">${s==='videos'?'Assistir':'Abrir'}</a>`:''}
      <button type="button" class="btn btn-outline-light" data-d="edit">Editar</button>
    </div>
  </div>`;
}

/* ---------- eventos ---------- */
const novo = () => SEC[estado.secao].abrir();
const itemDe = el => SEC[estado.secao].itens().find(x=>x.id===el.closest('[data-id]')?.dataset.id);

document.addEventListener('click',e=>{ const b=e.target.closest('[data-sec]'); if(b) irPara(b.dataset.sec); });
$('cats').addEventListener('click',e=>{ const b=e.target.closest('[data-c]'); if(!b) return; estado.cat=b.dataset.c; estado.revisar=false; estado.sel=''; fecharSide(); draw(); });
$('bRev').onclick=()=>{ $('q').value=''; irPara('videos', {revisar:true}); };
$('bCfg').onclick=openCfg;
$('bNovo').onclick=novo;
$('chip').onclick=()=>{ estado.cat=''; estado.revisar=false; draw(); };
$('dono').addEventListener('change',e=>{ estado.dono=e.target.value; estado.sel=''; draw(); });
$('sort').addEventListener('change',draw);
$('bSide').onclick=()=>$('side').classList.add('open');
$('bSideX').onclick=fecharSide;

$('q').addEventListener('input',()=>{ estado.sel=''; draw(); });
$('q').addEventListener('keydown',e=>{
  if(e.key==='Escape'){ e.preventDefault(); $('q').value=''; estado.sel=''; draw(); }
  else if(e.key==='Enter' && atual){ e.preventDefault(); SEC[estado.secao].copiar(atual); }
  else if((e.key==='ArrowDown'||e.key==='ArrowUp') && shown.length){
    e.preventDefault();
    const i=shown.indexOf(atual), n=shown[Math.max(0,Math.min(shown.length-1, i+(e.key==='ArrowDown'?1:-1)))];
    estado.sel=n.id; draw(); $('r-'+n.id)?.scrollIntoView({block:'nearest'});
  }
});
// "/" leva para a busca de qualquer lugar da página.
document.addEventListener('keydown',e=>{ if(e.key==='/'&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)&&!algumModal()){ e.preventDefault(); $('q').focus(); } });

$('list').addEventListener('click',e=>{
  const v=e.target.closest('[data-e]');
  if(v){ if(v.dataset.e==='novo') novo(); else { $('q').value=''; Object.assign(estado,{cat:'',dono:'',revisar:false,sel:''}); draw(); } return; }
  const b=e.target.closest('[data-a]'); if(!b) return;
  const x=itemDe(b); if(!x) return;
  if(b.dataset.a==='copy') return SEC[estado.secao].copiar(x);
  estado.sel=x.id; draw();
  if(telaPequena()) $('det').classList.add('open');
});
$('det').addEventListener('click',e=>{
  const b=e.target.closest('[data-d],[data-img]'); if(!b) return;
  if(b.dataset.d==='voltar') return fecharDet();
  const x=atual; if(!x) return;
  if(b.dataset.img!=null){ const im=x.imagens?.[+b.dataset.img]; if(im) copiarImagem(im.src); return; }
  const cfg=SEC[estado.secao];
  if(b.dataset.d==='copy') cfg.copiar(x);
  else if(b.dataset.d==='url') cfg.copiar(x, true);
  else if(b.dataset.d==='edit') cfg.abrir(x);
});

/* ---------- tema ---------- */
function aplicaTema(t){
  document.documentElement.dataset.bsTheme=t;
  $('tTema').textContent = t==='light' ? 'Usar tema escuro' : 'Usar tema claro';
}
$('bTema').onclick=()=>{
  const t=document.documentElement.dataset.bsTheme==='light' ? 'dark' : 'light';
  aplicaTema(t); try{ localStorage.setItem('nextplay-tema', t); }catch(e){}
};
aplicaTema(document.documentElement.dataset.bsTheme==='light' ? 'light' : 'dark');

/* ---------- inicialização ---------- */
const LOCAL_MSG='Modo local: os dados ficam salvos só neste navegador.';
const NUVEM_MSG='Salvo na nuvem: a equipe toda vê a mesma biblioteca.';
function readLocal(){ try{ const d=JSON.parse(localStorage.getItem('videoteca')||'{}'); return {links:Array.isArray(d.links)?d.links:[], tpl:d.tpl||'', tplT:d.tplT||'', donos:Array.isArray(d.donos)&&d.donos.length?d.donos:null}; }catch(e){ return {links:[],tpl:'',tplT:'',donos:null}; } }
function useLocal(){ local=true; loading=false; const d=readLocal(); links=d.links; tpl=d.tpl||DEF_TPL; tplT=d.tplT||DEF_TPL_T; if(d.donos) donos=d.donos; treinos=readLocalT(); tLoading=false; barras=readLocalB(); bLoading=false; refreshPickers(); $('mode').textContent=LOCAL_MSG; draw(); }

async function getJson(url){
  const r=await fetch(url,{cache:'no-store'});
  const ct=r.headers.get('content-type')||'';
  if(!r.ok||!ct.includes('json')) throw new Error('sem api');
  return r.json();
}
async function load(){
  const d=await getJson(API);
  links=d.links.filter(l=>typeof l.titulo==='string'&&typeof l.url==='string');
  tpl=d.modelo||DEF_TPL; tplT=d.modeloTreino||DEF_TPL_T; loading=false;
  if(Array.isArray(d.donos)&&d.donos.length){ donos=d.donos; }
  refreshPickers(); draw();
}
async function loadT(){
  const d=await getJson(API_T);
  treinos=(Array.isArray(d.treinamentos)?d.treinamentos:[]).filter(t=>typeof t.titulo==='string');
  tLoading=false; tErro=false; refreshPickers(); draw();
}
async function loadB(){
  const d=await getJson(API_B);
  barras=(Array.isArray(d.barras)?d.barras:[]).filter(b=>b&&typeof b.titulo==='string').map(doServidor);
  bLoading=false; bErro=false; refreshPickers(); draw();
}

// Vídeos que ficaram salvos só neste navegador (antes do banco) podem ser enviados para a nuvem.
function offerLocal(){
  const pend=readLocal().links.filter(l=>l&&l.titulo&&l.url&&!links.some(x=>x.url===l.url));
  if(!pend.length){ $('mode').textContent=NUVEM_MSG; return; }
  $('mode').innerHTML=`${NUVEM_MSG} Há ${pend.length} vídeo${pend.length>1?'s':''} salvo${pend.length>1?'s':''} só neste navegador. <button type="button" class="btn btn-link" id="bSync">Enviar para a nuvem</button>`;
  $('bSync').onclick=async()=>{
    try{ await saveMany(pend.map(l=>({id:l.id||uid(),titulo:l.titulo,url:l.url,categoria:l.categoria||'',dono:l.dono||'',tags:l.tags||'',mensagem:l.mensagem||'',criadoEm:l.criadoEm||Date.now()})));
      localStorage.removeItem('videoteca'); $('mode').textContent=NUVEM_MSG; toast('Vídeos enviados para a nuvem'); }catch(err){ fail(err); }
  };
}

addEventListener('hashchange',()=>irPara(location.hash.slice(1)));
irPara(location.hash.slice(1));
(async()=>{
  try{ await load(); }catch(e){ return useLocal(); }
  local=false; offerLocal();
  loadT().catch(()=>{ tLoading=false; tErro=true; draw(); });
  loadB().catch(()=>{ bLoading=false; bErro=true; draw(); });
  // Atualiza as listas quando alguém mais altera: ao voltar para a aba e a cada 30 s com ela aberta.
  const refresh=()=>{ if(!document.hidden && !algumModal()){ load().catch(()=>{}); loadT().catch(()=>{}); loadB().catch(()=>{}); } };
  document.addEventListener('visibilitychange',refresh);
  setInterval(refresh,30000);
})();
}
