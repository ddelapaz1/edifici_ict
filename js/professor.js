/* =====================================================================
   MODE PROFESSOR (els dos models): noms ocults, escenes per projectar, tasques i revisió de lliuraments
   Les escenes es desen al navegador (localStorage, una llista per model) i es poden passar a un altre ordinador amb un fitxer.
   ===================================================================== */
const PROF={on:false, i:-1, list:[], show:false, peek:false, names:false};
const PKEY=`ict3d.escenes.${MODEL}`;
/* noms ocults: etiquetes, fitxa, cerca i rètols de la interfície (els cartells pintats al model es continuen veient) */
function namesHide(v){ PROF.names=v; PROF.peek=false; $('.app').classList.toggle('noNames',v); $('.app').classList.remove('peek'); $('#btnLeft').disabled=v; if(v) openDrawer('left',false); profUI(); }
function namesPeek(){ if(!PROF.names) return; PROF.peek=!PROF.peek; $('.app').classList.toggle('peek',PROF.peek); profUI(); }

/* ---------- escenes ---------- */
function sceneTake(){
  const s=navState(); if(FLIGHT.enabled) s.t=camera.position.clone().add(V(0,0,-3).applyQuaternion(camera.quaternion));
  return {p:s.p.toArray(),t:s.t.toArray(),mode:s.mode,floor:s.floor,unitSide:s.unitSide,selected:s.selected,layers:s.layers,svc:s.svc,sat:s.sat,cut:s.cut,tubesSee:s.tubesSee,open:[...s.open],leaf:[...s.leaf],openCanal:[...s.openCanal],openRec:s.openRec,openReg:s.openReg,
    ritsRoof:s.ritsRoof,ritsFront:s.ritsFront,ritsCut:s.ritsCut,ritsXray:s.ritsXray,ritsLook:s.ritsLook,lift:s.lift,liftOpen:s.liftOpen,hour:S.hour,colorBy:S.colorBy,signal:S.signal,cap:S.cap,transp:S.transp,allLabels:S.allLabels};
}
function sceneGo(i){
  const L=PROF.list; if(!L.length||!sceneReady) return; PROF.i=(i+L.length)%L.length; const v=L[PROF.i].v;
  if(v.cap&&v.cap!==S.cap) setCap(v.cap); Object.assign(S,{hour:v.hour,colorBy:v.colorBy,transp:v.transp,allLabels:v.allLabels}); PROF.peek=false; $('.app').classList.remove('peek');
  NAV.stack.push({...v,p:V(...v.p),t:V(...v.t),open:new Map(v.open.filter(([k])=>EL[k])),leaf:new Map(v.leaf.filter(([k])=>LEAF_BY_KEY[k])),openCanal:new Set(v.openCanal),selected:EL[v.selected]?v.selected:null}); navBack();
  setSignal(!!v.signal); gfxHour(); applyMaterials(); needLabels=true; if(PROF.show||PROF.names) for(const w of ['left','right']) openDrawer(w,false); profUI(); announce(`Escena ${PROF.i+1}: ${L[PROF.i].n}`);
}
function profKeep(){ try{ localStorage.setItem(PKEY,JSON.stringify(PROF.list)); }catch(_){} profUI(); }
/* seqüència d'exemple: el recorregut de la fibra i de la TDT */
function sceneExample(){
  const u=UNIT(`${CFG.floor0}${CFG.side0}`)||UNITS[0], d=Object.keys(EL).filter(k=>/^rs_\d+$/.test(k)).at(-1), c=MODEL==='cases', keep=sceneTake();
  const L=[['arqueta','L\'entrada dels operadors','Què hi arriba, des del carrer? Per on continua?'],[c?'rits':'riti',c?'El recinte únic (RITU)':'El recinte inferior (RITI)','Quins serveis hi acaben? Qui en té la clau?'],['capcalera','La capçalera de RTV','Per què s\'amplifica cada canal per separat?'],['torre','Les antenes','Quina antena capta cada servei?'],[d,'El registre secundari','Quins elements hi ha per a cada servei?'],[`rtr_${u.id}`,'El registre de terminació de xarxa','On acaba la part comuna i comença la de l\'usuari?'],[`bat_fo_sala_${u.id}`,'La presa de fibra','Què s\'hi connecta?']];
  for(const [id,n,q] of L){ if(!EL[id]) continue; navPush(); ensureVisible(id); if(EL[id].lid&&EL[id].layer!=='recintes'){ setOpen(id,true); applyVisibility(); } const v=bestView(id), s=sceneTake(); s.selected=null; if(v){ s.p=v.p.toArray(); s.t=v.t.toArray(); } PROF.list.push({n,q,v:s}); navBack(); }
  NAV.stack.push({...keep,p:V(...keep.p),t:V(...keep.t),open:new Map(keep.open),leaf:new Map(keep.leaf),openCanal:new Set(keep.openCanal)}); navBack(); profKeep();
}

/* ---------- barra ---------- */
const PROFUI=(()=>{
  try{ const l=JSON.parse(localStorage.getItem(PKEY)); if(Array.isArray(l)) PROF.list=l.filter(s=>s?.v?.p); }catch(_){}
  const b=document.createElement('button'); b.id='btnProf'; b.textContent='Professor'; b.setAttribute('aria-pressed','false'); $('#btnConcepts').before(b); b.onclick=()=>profMode();
  const d=document.createElement('section'); d.id='prof'; d.className='ov'; d.hidden=true; d.setAttribute('aria-label','Mode professor'); $('#view3d').append(d);
  d.addEventListener('click',e=>{ const t=e.target.closest('button'); if(!t) return; const D=t.dataset, i=+D.i, L=PROF.list;
    ({prev:()=>sceneGo(PROF.i-1),next:()=>sceneGo(PROF.i+1),go:()=>sceneGo(i),names:()=>namesHide(!PROF.names),peek:namesPeek,show:()=>profShow(!PROF.show),off:()=>profMode(false),task:taskDialog,rev:reviewDialog,example:sceneExample,
      add:()=>{ if(!sceneReady) return; const n=$('#scName').value.trim()||(S.selected&&EL[S.selected].name)||`Escena ${L.length+1}`; L.push({n,q:$('#scNote').value.trim(),v:sceneTake()}); PROF.i=L.length-1; profKeep(); },
      upd:()=>{ L[i].v=sceneTake(); profKeep(); announce('Escena actualitzada.'); }, del:()=>{ PROF.undo=[i,L.splice(i,1)[0]]; if(PROF.i>=i) PROF.i--; profKeep(); }, undo:()=>{ L.splice(PROF.undo[0],0,PROF.undo[1]); PROF.undo=null; profKeep(); }, up:()=>{ if(i){ [L[i-1],L[i]]=[L[i],L[i-1]]; if(PROF.i===i) PROF.i--; profKeep(); } },
      save:()=>download(utf(JSON.stringify({ict3d:'escenes',model:MODEL,url:workUrl(),list:L})),`escenes_ict_${MODEL}.json`,'application/json'),
      load:()=>{ const f=document.createElement('input'); f.type='file'; f.accept='.json'; f.onchange=async()=>{ try{ const o=JSON.parse(await f.files[0].text()); if(o.ict3d!=='escenes'||!Array.isArray(o.list)) throw 0; if(o.model!==MODEL) return profMsg('Aquestes escenes són de l\'altre model.'); PROF.list=[...L,...o.list.filter(s=>s?.v?.p&&s?.v?.t&&Array.isArray(s.v.open)&&Array.isArray(s.v.leaf)&&Array.isArray(s.v.openCanal))]; profKeep(); profMsg(o.url!==workUrl()?'Escenes afegides. Es van fer en un altre edifici: algunes poden no coincidir.':'Escenes afegides.'); }catch(_){ profMsg('El fitxer no conté escenes.'); } }; f.click(); }}[D.p])?.(); });
  d.addEventListener('change',e=>{ const k=e.target.dataset.f; if(k){ PROF.list[+e.target.dataset.i][k]=e.target.value; profKeep(); } });
  /* passador de diapositives o teclat, en qualsevol mode menys el vol i el passeig */
  addEventListener('keydown',e=>{ if(!PROF.on||FLIGHT.enabled||document.querySelector('dialog[open]')||/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName||'')) return; const k=e.key;
    if(k==='PageDown'||PROF.show&&k==='ArrowRight') sceneGo(PROF.i+1); else if(k==='PageUp'||PROF.show&&k==='ArrowLeft') sceneGo(PROF.i-1); else if(k==='n'||k==='N') PROF.names?namesPeek():namesHide(true); else if(k==='Escape'&&PROF.show) profShow(false); else return; e.preventDefault(); e.stopImmediatePropagation(); },true);
  return d;
})();
function profMsg(t){ const p=$('#profMsg'); if(p) p.textContent=t; announce(t); }
function profMode(v=!PROF.on){ if(WORK) return; PROF.on=v; if(!v){ profShow(false); namesHide(!!TASK?.n); } $('#btnProf').classList.toggle('on',v); $('#btnProf').setAttribute('aria-pressed',String(v)); if(v){ setPanel('eye',false); setPanel('views',false); } PROFUI.hidden=!v; profUI(); }
function profShow(v){ PROF.show=v; $('.app').classList.toggle('projecta',v); if(v){ for(const w of ['left','right']) openDrawer(w,false); setPanel('eye',false); setPanel('views',false); if(PROF.i<0&&PROF.list.length) sceneGo(0); } profUI(); if(renderer) onResize(); }
function profUI(){
  if(typeof PROFUI==='undefined'||!PROF.on) return; const L=PROF.list, s=L[PROF.i], open=PROFUI.querySelector('details')?.open??true, nm=`<button data-p="${PROF.names?'peek':'names'}" aria-pressed="${PROF.names&&!PROF.peek}" title="Tecla N">${!PROF.names?'Amaga els noms':PROF.peek?'Torna a amagar':'Mostra els noms'}</button>`;
  if(PROF.show){ PROFUI.innerHTML=`<div class="pcap">${s?`<h2>${PROF.names&&!PROF.peek?`Escena ${PROF.i+1}`:esc(s.n)}</h2>${s.q?`<p>${esc(s.q)}</p>`:''}`:'<h2>Encara no hi ha escenes</h2>'}</div><div class="pctl"><button data-p="prev" aria-label="Escena anterior">◀</button><span>${L.length?`${PROF.i+1} / ${L.length}`:'—'}</span><button data-p="next" aria-label="Escena següent">▶</button>${nm}<button data-p="show">Surt de la projecció</button></div>`; return; }
  PROFUI.innerHTML=`<div class="pophead"><h2>Mode professor</h2><button data-p="off" class="panelClose" aria-label="Tanca el mode professor">×</button></div>
   <div class="prow"><button data-p="show" class="on" ${L.length?'':'disabled'}>Projecta</button>${nm}${PROF.names?'<button data-p="names">Deixa d\'amagar-los</button>':''}</div>
   <div class="prow"><button data-p="task">Prepara una tasca</button><button data-p="rev">Revisa els lliuraments</button></div>
   <details ${open?'open':''}><summary>Escenes (${L.length})</summary>
    <ol class="scl">${L.map((x,i)=>`<li class="${i===PROF.i?'on':''}"><button data-p="go" data-i="${i}" aria-label="Veure l'escena ${i+1}">${i+1}</button><div><input data-f="n" data-i="${i}" value="${esc(x.n)}" aria-label="Títol de l'escena ${i+1}"><input data-f="q" data-i="${i}" value="${esc(x.q||'')}" placeholder="Pregunta o nota" aria-label="Nota de l'escena ${i+1}"><span class="sca"><button data-p="up" data-i="${i}" ${i?'':'disabled'}>Puja</button><button data-p="upd" data-i="${i}" title="Substitueix la vista per l'actual">Actualitza</button><button data-p="del" data-i="${i}">Esborra</button></span></div></li>`).join('')}</ol>
    ${PROF.undo?'<p><button data-p="undo">Desfés l\'esborrat</button></p>':''}
    <div class="scn"><input id="scName" placeholder="Títol de la vista actual" aria-label="Títol de l'escena nova"><input id="scNote" placeholder="Pregunta o nota (opcional)" aria-label="Nota de l'escena nova"><button data-p="add" class="on">Afegeix la vista actual</button></div>
    <div class="prow">${L.length?'<button data-p="save">Desa en un fitxer</button>':'<button data-p="example">Posa-hi un exemple</button>'}<button data-p="load">Obre un fitxer</button></div></details>
   <p id="profMsg" class="small muted" role="status">Av Pàg i Re Pàg canvien d'escena; N mostra o amaga els noms.</p>`;
}

/* ---------- tasques ---------- */
function taskDialog(){
  const A=bancBuild(1), g=Object.entries(GRUPS);
  const d=dlg('dlgTask',`<h2>Prepara una tasca</h2><p>Tria les activitats i copia l'enllaç al Moodle. Tothom farà la feina en aquest mateix edifici, amb valors i habitatges diferents per a cada alumne.</p>
   <p><label>Títol<input id="tkT" maxlength="80" value="Activitats d'ICT"></label></p><p><label class="opt"><input type="checkbox" id="tkN"> Noms ocults: sense etiquetes, fitxes ni cerca</label></p>
   <div class="tkg">${g.map(([k,n])=>`<fieldset><legend><label><input type="checkbox" data-g="${k}" checked> ${n}</label></legend>${A.filter(a=>a.g===k).map(a=>`<label class="opt"><input type="checkbox" data-a="${a.id}" data-k="${k}" checked> <span>${esc(a.q)}</span></label>`).join('')}</fieldset>`).join('')}</div>
   <p><label>Enllaç (<span id="tkC"></span>)<input id="tkU" readonly></label></p><p><button class="on" id="tkGo">Copia l'enllaç</button> <button data-x>Tanca</button> <span id="tkM" role="status"></span></p>`);
  const upd=()=>{ const a=[...d.querySelectorAll('[data-a]:checked')].map(x=>x.dataset.a), n=d.querySelectorAll('[data-a]').length; $('#tkC').textContent=`${a.length} ${a.length===1?'activitat':'activitats'}`; $('#tkGo').disabled=!a.length; $('#tkU').value=new URL(taskUrl(workUrl(),{t:$('#tkT').value.trim(),a:a.length===n?[]:a,n:$('#tkN').checked?1:0}),location.href).href; $('#tkM').textContent=''; };
  d.oninput=e=>{ const k=e.target.dataset?.g; if(k) d.querySelectorAll(`[data-k="${k}"]`).forEach(x=>{ x.checked=e.target.checked; }); upd(); }; upd();
  $('#tkGo').onclick=async()=>{ const i=$('#tkU'); i.select(); try{ await navigator.clipboard.writeText(i.value); $('#tkM').textContent='Enllaç copiat.'; }catch(_){ $('#tkM').textContent='Prem Ctrl+C per copiar-lo.'; } };
}

/* ---------- lliuraments ---------- */
const REV=[];
const triG=s=>{ const t=norm(s).replace(/[^a-z0-9 ]/g,'').replace(/\s+/g,' '), g=new Set(); for(let i=0;i+5<=t.length;i++) g.add(t.slice(i,i+5)); return g; };
const simil=(a,b)=>{ const A=triG(a), B=triG(b); if(A.size<20||B.size<20) return 0; let n=0; for(const x of A) if(B.has(x)) n++; return n/Math.min(A.size,B.size); };
/* activitats tal com les ha vist l'alumne (mateix model; si l'edifici és un altre, els enunciats són orientatius) */
function revList(w){ const all=bancBuild(w.seed); return w.task?.a?.length?w.task.a.map(i=>all.find(a=>a.id===i)).filter(Boolean):all; }
function revCheck(){
  const W=REV.filter(r=>r.w); for(const r of W){ const w=r.w, F=r.flags=[], add=(l,t)=>F.push([l,t]);
    if(!workChain(w)) add(2,'El registre de passos està alterat.');
    const dv=new Set(w.log.filter(e=>e[2]?.dev).map(e=>e[2].dev)); if(dv.size>1) add(0,`Fet en ${dv.size} ordinadors.`);
    const ps=w.log.filter(e=>e[1]==='enganxa'); if(ps.length) add(1,`Ha enganxat text ${ps.length} ${ps.length===1?'vegada':'vegades'} (${ps.reduce((s,e)=>s+e[2].n,0)} caràcters).`);
    const fast=w.log.filter(e=>e[1]==='resposta'&&e[2].ok&&e[2].s<6&&/^(cal|mes)_/.test(e[2].id)&&!/^mes_(tdt|sat)/.test(e[2].id)); if(fast.length) add(1,`${fast.length} ${fast.length===1?'càlcul o lectura encertat':'càlculs o lectures encertats'} en menys de 6 segons.`);
    const blind=w.log.filter((e,i)=>e[1]==='resposta'&&e[2].ok&&/^mes_(mer|perdua|fo|pitjor)$/.test(e[2].id)&&!w.log.slice(0,i).some(x=>x[1]==='mesura'||x[1]==='elem')); if(blind.length) add(1,'Lectures encertades sense haver consultat cap element ni desat cap mesura.');
    const out=w.log.filter(e=>e[1]==='fora').reduce((s,e)=>s+e[2],0); if(out>300) add(0,`${Math.round(out/60)} min fora de la pàgina.`); }
  for(let i=0;i<W.length;i++) for(let j=i+1;j<W.length;j++){ const a=W[i], b=W[j], put=(l,f)=>{ a.flags.push([l,f(b.w.name)]); b.flags.push([l,f(a.w.name)]); };
    if(a.w.id===b.w.id){ const n=Math.min(a.w.log.length,b.w.log.length); let k=0; while(k<n&&a.w.log[k][3]===b.w.log[k][3]) k++; if(k===n) put(a.w.name===b.w.name?0:2,()=>a.w.name===b.w.name?'Hi ha una altra versió del mateix treball.':'Mateix treball amb un altre nom.'); else { const dv=x=>x.w.log.slice(k).filter(e=>e[2]?.dev).at(-1)?.[2].dev||x.w.dev; put(dv(a)===dv(b)&&a.w.name===b.w.name?1:2,()=>`Mateix treball d'origen, continuat per separat${dv(a)===dv(b)?'':' en ordinadors diferents'} (${k} passos en comú).`); } continue; }
    if(a.w.dev===b.w.dev) put(0,n=>`Mateix ordinador que ${n}.`);
    for(const id of new Set([...Object.keys(a.w.res),...Object.keys(b.w.res)])){ const x=a.w.res[id], y=b.w.res[id]; if(!x?.ans||!y?.ans) continue; if(/^red_/.test(id)){ const s=simil(x.ans,y.ans); if(s>0.6) put(2,n=>`Redacció semblant a la de ${n} (${Math.round(s*100)} %).`); }
      else if(x.exp!=null&&y.exp!=null&&Math.abs(x.exp-y.exp)>2*(x.tol||0)+0.05){ const v=(r,o)=>r.bad.some(t=>Math.abs(parseFloat(String(t).replace(',','.'))-o.exp)<=(o.tol||0)+1e-6); if(v(x,y)) a.flags.push([2,`A «${id}» va respondre el valor que tocava a ${b.w.name}.`]); if(v(y,x)) b.flags.push([2,`A «${id}» va respondre el valor que tocava a ${a.w.name}.`]); } } }
  for(const r of W){ const seen=new Set(); r.flags=r.flags.filter(f=>!seen.has(f[1])&&seen.add(f[1])); }
}
const EVN={inici:'Comença el treball',repren:'Continua des d\'un fitxer',desa:'Desa el treball',exporta:'Crea l\'informe',resposta:'Resposta',mesura:'Mesura',captura:'Captura',text:'Redacció',enganxa:'Enganxa text',fora:'Surt de la pàgina',elem:'Consulta'};
const evText=e=>{ const d=e[2]; switch(e[1]){ case 'resposta': return `${d.id}: ${d.ok?'correcta':'incorrecta'} (${d.s} s)`; case 'mesura': return `${ptName(d.pt)} · ${d.band==='fo'?'fibra':BANDS[d.band]?.ch[d.ch]?.t||''}`; case 'text': case 'enganxa': return `${d.id}, ${d.n} caràcters`; case 'fora': return `${d} s`; case 'elem': return EL[d]?.name||d; default: return ''; } };
function reviewDialog(){
  const d=dlg('dlgRev',`<h2>Lliuraments</h2><p>Obre els informes PDF o els fitxers .ict de la classe, tots de cop. No surten d'aquest ordinador.</p><p><button class="on" id="rvAdd">Afegeix fitxers</button> <button id="rvCsv">Exporta les notes (CSV)</button> <button id="rvClr">Buida la llista</button> <button data-x>Tanca</button></p><div id="rvT" class="rvt"></div><div id="rvD"></div>`);
  const draw=()=>{ revCheck(); $('#rvCsv').disabled=$('#rvClr').disabled=!REV.length; $('#rvT').innerHTML=!REV.length?'<p class="muted">Encara no hi ha cap fitxer. També els pots arrossegar aquí.</p>':`<table><thead><tr><th>Alumne/a</th><th>Grup</th><th>Nota</th><th>Fetes</th><th>Temps</th><th>Avisos</th><th></th></tr></thead><tbody>${REV.map((r,i)=>{ if(!r.w) return `<tr><td colspan="6">${esc(r.f)}: <span class="fl2">${esc(r.err)}</span></td><td></td></tr>`; const L=r.list, m=workMark(r.w.res,L), mx=Math.max(-1,...r.flags.map(f=>f[0])); return `<tr><td>${esc(r.w.name)}</td><td>${esc(r.w.group)}</td><td><b>${nf1(m.mark,2)}</b></td><td>${L.filter(a=>r.w.res[a.id]?.tries).length}/${L.length}</td><td>${mins(r.w.active)}</td><td>${r.flags.length?`<span class="fl${mx}">${r.flags.filter(f=>f[0]===mx).length} ${['informatius','per mirar','importants'][mx]}</span>`:'Cap'}</td><td><button data-r="${i}">Detall</button></td></tr>`; }).join('')}</tbody></table>`; };
  const detail=r=>{ const w=r.w; $('#rvD').innerHTML=`<h3>${esc(w.name)} · ${esc(w.group)}</h3><p class="small muted">${w.model==='cases'?'Cases adossades':'Edifici'} · iniciat el ${dt(w.created)} · ${esc(w.task?.t||'sense tasca')} · ${esc(r.f)}</p>
    ${r.flags.length?`<ul class="rvf">${[...r.flags].sort((a,b)=>b[0]-a[0]).map(f=>`<li class="fl${f[0]}">${esc(f[1])}</li>`).join('')}</ul>`:'<p>Cap avís.</p>'}
    <table><thead><tr><th>Activitat</th><th>Resposta</th><th>Esperat</th><th>Intents</th><th>Punts</th></tr></thead><tbody>${r.list.map(a=>{ const x=w.res[a.id]; return `<tr><td>${esc(a.q)}</td><td>${esc(ansText(a,x))}</td><td>${x?.exp!=null?`${nf1(x.exp,2)} ${esc(a.unit||'')}`:a.type==='mcq'?esc(a.opts.find(o=>o.ok).t):''}</td><td>${x?.tries||0}</td><td>${a.type==='text'?'per valorar':nf1(qScore(a,x),2)}</td></tr>`; }).join('')}</tbody></table>
    ${w.caps.length?`<div class="rvc">${w.caps.filter(c=>/^data:image\/jpeg;base64,[\w+/=]+$/.test(c.img)).map(c=>`<img src="${c.img}" alt="Captura del ${dt(c.t)}">`).join('')}</div>`:''}
    <details><summary>Registre de passos (${w.log.length})</summary><ol class="rvl">${w.log.map(e=>`<li><time>${dt(e[0])}</time> ${esc(EVN[e[1]]||e[1])}${evText(e)?': '+esc(evText(e)):''}</li>`).join('')}</ol></details>`; $('#rvD').scrollIntoView({block:'start',behavior:S.reduced?'auto':'smooth'}); };
  const add=async fs=>{ for(const f of fs){ const r={f:f.name,flags:[]}; try{ r.w=await icUnpack(new Uint8Array(await f.arrayBuffer())); if(r.w.model!==MODEL) throw new Error(`és de ${r.w.model==='cases'?'les cases adossades':'l\'edifici'}: obre aquell model per revisar-lo.`); r.list=revList(r.w); }catch(e){ r.w=null; r.err=e.message; } const k=REV.findIndex(x=>x.f===r.f); if(k>=0) REV[k]=r; else REV.push(r); } $('#rvD').innerHTML=''; draw(); };
  $('#rvAdd').onclick=()=>{ const i=document.createElement('input'); i.type='file'; i.multiple=true; i.accept='.ict,.pdf'; i.onchange=()=>add([...i.files]); i.click(); };
  $('#rvClr').onclick=()=>{ REV.length=0; $('#rvD').innerHTML=''; draw(); };
  $('#rvT').onclick=e=>{ const b=e.target.closest('[data-r]'); if(b) detail(REV[+b.dataset.r]); };
  $('#rvCsv').onclick=()=>{ const q=s=>{ s=String(s); if(/^[=+\-@]/.test(s)) s="'"+s; return `"${s.replace(/"/g,'""')}"`; }, L=[['Alumne/a','Grup','Nota automàtica','Punts','Activitats fetes','Total','Minuts','Avisos']]; for(const r of REV) if(r.w){ const m=workMark(r.w.res,r.list); L.push([r.w.name,r.w.group,nf1(m.mark,2),nf1(m.pts,2).replace('−','-').replace(/^-/,'−'),r.list.filter(a=>r.w.res[a.id]?.tries).length,r.list.length,Math.round(r.w.active/60000),r.flags.map(f=>f[1]).join(' | ')]); } download(utf('\ufeff'+L.map(l=>l.map(q).join(';')).join('\r\n')),'notes_ict.csv','text/csv'); };
  d.ondragover=e=>e.preventDefault(); d.ondrop=e=>{ e.preventDefault(); add([...e.dataTransfer.files]); }; draw();
}
