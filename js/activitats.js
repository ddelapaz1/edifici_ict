/* =====================================================================
   ACTIVITATS I TREBALL DE L'ALUMNE (els dos models)
   - Q: activitat actual del mode «Comprova què has après». Sense treball començat és pràctica lliure (no compta).
   - WORK: treball identificat. Guarda respostes, mesures, captures i un registre encadenat dels passos (log). Es manté a
     sessionStorage mentre la pestanya és oberta; per continuar un altre dia es desa en un fitxer xifrat (js/informe.js).
   Puntuació: 1 punt per activitat; cada error resta un 25 %. Al test només hi ha un intent (un error val −0,25).
   ===================================================================== */
let QUIZ=[], WORK=null, WORKQ=Promise.resolve();
const Q={active:false, i:0, res:{}, fb:null, order:null, seed:MES.seed, t0:0, val:''};
/* tasca preparada pel professorat (?feina=…): {t: títol, a: [id], n: 1 = noms ocults} */
const TASK=(()=>{ try{ const s=new URLSearchParams(location.search).get('feina'); if(!s) return null; const o=JSON.parse(b64d(s)); return {t:String(o.t||'').slice(0,80), a:Array.isArray(o.a)?o.a.map(String):[], n:o.n?1:0}; }catch(_){ return null; } })();
function b64e(s){ let b=''; for(const c of new TextEncoder().encode(s)) b+=String.fromCharCode(c); return btoa(b).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); }
function b64d(s){ return new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))); }
const pad2=n=>String(n).padStart(2,'0'), dt=t=>{ const d=new Date(t); return `${pad2(d.getDate())}/${pad2(d.getMonth()+1)}/${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`; }, mins=ms=>{ const m=Math.round(ms/60000); return m<60?`${m} min`:`${Math.floor(m/60)} h ${pad2(m%60)} min`; };
/* adreça que torna a construir el mateix edifici (o les cases) */
function workUrl(){ const q=new URLSearchParams(); if(MODEL==='edifici'){ q.set('plantes',CONF.nf); q.set('hab',CONF.nh); q.set('fo',CONF.star?'estrella':'arbre'); q.set('dorm',CONF.dorm.slice(0,CONF.nh)); q.set('local',CONF.local); } return (MODEL==='cases'?'cases.html':'index.html')+(q.size??[...q].length?'?'+q:''); }
function taskUrl(url,task){ return task?url+(url.includes('?')?'&':'?')+'feina='+b64e(JSON.stringify(task)):url; }
function deviceId(){ try{ let d=localStorage.getItem('ict3d.dev'); if(!d){ d=rndId(8); localStorage.setItem('ict3d.dev',d); } return d; }catch(_){ return 'desconegut'; } }
const rndId=n=>[...crypto.getRandomValues(new Uint8Array(n))].map(b=>b.toString(16).padStart(2,'0')).join('');

/* ---------- treball ---------- */
function bankSet(seed,ids){ const all=bancBuild(seed); QUIZ=ids?.length?ids.map(i=>all.find(a=>a.id===i)).filter(Boolean):all; if(!QUIZ.length) QUIZ=all; Q.i=Math.min(Q.i,QUIZ.length-1); Q.order=null; Q.fb=null; }
function workStart(name,group){
  const t=Date.now(), id=rndId(12); WORK={v:1,id,seed:hash53(id)%2147483647,name,group,task:TASK,model:MODEL,url:workUrl(),created:t,dev:deviceId(),active:0,log:[],res:{},meas:[],caps:[],saves:[],dirty:true};
  workEvent('inici',{dev:WORK.dev,url:WORK.url}); workApply(); setLearn('quiz');
}
function workApply(){                       // el treball obert mana: llavor, respostes i mesures
  Q.res=WORK.res; Q.i=0; MES.seed=WORK.seed%1e6; MES.saved=WORK.meas; bankSet(WORK.seed,WORK.task?.a); const n=QUIZ.findIndex(a=>!qDone(a)); if(n>0) Q.i=n;
  if(WORK.task?.n) namesHide(true); workKeep(); workUI();
}
function workEnd(){ WORK=null; try{ sessionStorage.removeItem('ict3d.feina'); }catch(_){} Q.res={}; Q.i=0; MES.saved=[]; bankSet(Q.seed,TASK?.a); namesHide(!!TASK?.n); workUI(); renderQuiz(); }
/* registre: cada entrada porta el resum de l'anterior; si se n'esborra o se'n canvia una, la cadena es trenca */
function workEvent(type,data){
  if(!WORK) return; const L=WORK.log, t=Date.now(), last=L[L.length-1];
  if(type==='elem'){ if(last&&last[1]==='elem'&&last[2]===data) return; } else if(type==='desa'||type==='exporta') WORK.dirty=false; else if(type!=='fora'&&type!=='repren') WORK.dirty=true;
  const e=[t,type,data??null]; e.push(hash53(JSON.stringify(e)+(last?last[3]:WORK.id)).toString(36)); L.push(e); WORK.lastAct=t; if(type!=='elem') workKeep(); workUI();
}
const workChain=w=>w.log.every((e,i)=>e[3]===hash53(JSON.stringify(e.slice(0,3))+(i?w.log[i-1][3]:w.id)).toString(36));
function workKeep(){ if(!WORK) return; try{ sessionStorage.setItem('ict3d.feina',b64e(JSON.stringify(WORK))); }catch(_){} }
/* temps efectiu: només compta si hi ha hagut activitat durant l'últim minut */
let lastInput=0; for(const t of ['pointerdown','keydown','wheel','pointermove']) addEventListener(t,()=>{ lastInput=Date.now(); },{passive:true,capture:true});
setInterval(()=>{ if(WORK&&!document.hidden&&Date.now()-lastInput<60000){ WORK.active+=10000; workKeep(); } },10000);
let hidAt=0; document.addEventListener('visibilitychange',()=>{ if(!WORK) return; if(document.hidden) hidAt=Date.now(); else if(hidAt&&Date.now()-hidAt>8000) workEvent('fora',Math.round((Date.now()-hidAt)/1000)); });
let leaving=false; addEventListener('beforeunload',e=>{ workKeep(); if(WORK?.dirty&&!leaving&&WORK.log.length>1){ e.preventDefault(); e.returnValue=''; } });
/* obre un treball: del fitxer (parent = desat d'on ve) o de la pestanya, després de recarregar */
function workOpen(w,file){
  if(w.url!==workUrl()){ try{ sessionStorage.setItem('ict3d.feina',b64e(JSON.stringify({...w,resume:file?1:0}))); }catch(_){} leaving=true; location.href=taskUrl(w.url,w.task); return; }
  WORK=w; const f=file||w.resume; delete w.resume; if(f) workEvent('repren',{dev:deviceId(),save:w.saves.at(-1)||null}); workApply(); setLearn('quiz');
}
function workBoot(){                        // en carregar la pàgina
  bankSet(Q.seed,TASK?.a); if(TASK?.n) namesHide(true);
  try{ const s=sessionStorage.getItem('ict3d.feina'); if(s){ const w=JSON.parse(b64d(s)); if(w.url===workUrl()) workOpen(w); else PENDW=w; } }catch(_){}
  workUI(); if(TASK&&!WORK&&!PENDW) setLearn('quiz');
}
let PENDW=null;                             // treball obert que és d'un altre edifici

/* ---------- puntuació ---------- */
const qRes=a=>Q.res[a.id] ||= {tries:0,ok:false,ans:null,bad:[]};
const qDone=a=>{ const r=Q.res[a.id]; return !!r&&(r.ok||(a.type==='mcq'&&r.tries>0&&!!WORK)); };
const qScore=(a,r)=>!r||a.type==='text'?0:a.type==='mcq'?(r.ok?1-0.25*(r.tries-1):r.tries?-0.25:0):r.ok?Math.max(0,1-0.25*(r.tries-1)):0;
function workMark(res,list){ const L=list.filter(a=>a.type!=='text'), s=L.reduce((t,a)=>t+qScore(a,res[a.id]),0); return {pts:s, of:L.length, mark:L.length?Math.max(0,s/L.length*10):0}; }
function qTry(a,ok,ans,msg){
  const r=qRes(a); r.tries++; r.ok=ok; r.ans=ans; if(!ok) r.bad.push(ans); r.t=Date.now(); r.s=Math.round((r.t-Q.t0)/1000); if(a.type==='num'){ r.exp=+a.ans().toFixed(3); r.tol=a.tol; }
  Q.fb={ok,t:msg}; workEvent('resposta',{id:a.id,ok,ans,s:r.s}); renderQuiz();
}

/* ---------- panell ---------- */
function renderQuiz(){
  const box=$('#modePanel'), a=QUIZ[Q.i]; if(!a||!Q.active) return; const r=Q.res[a.id], done=qDone(a), lock=done&&!!WORK;
  if(Q.shown!==a.id+(WORK?.id||'')){ Q.shown=a.id+(WORK?.id||''); Q.t0=Date.now(); Q.val=r?.ans&&['num','text'].includes(a.type)?r.ans:''; }
  let body='';
  if(a.type==='pick') body='<p class="small">Selecciona\'l fent clic a l\'escena.</p>';
  if(a.type==='mcq') body=`<div class="mcq">${a.opts.map((o,i)=>`<button data-mcq="${i}" ${lock?'disabled':''} class="${lock&&o.ok?'good':lock&&r.ans===o.t?'bad':''}">${String.fromCharCode(97+i)}) ${esc(o.t)}</button>`).join('')}</div>`;
  if(a.type==='order'){ Q.order ||= (lock?a.ok:a.items).slice();
    body=`<ol class="ord" style="padding-left:18px">${Q.order.map((o,i)=>`<li><span>${esc(o)}</span><button data-up="${i}" aria-label="Puja ${esc(o)}" ${i===0||lock?'disabled':''}>↑</button><button data-dn="${i}" aria-label="Baixa ${esc(o)}" ${i===Q.order.length-1||lock?'disabled':''}>↓</button></li>`).join('')}</ol>${lock?'':'<button data-qact="checkorder" class="on">Comprova l\'ordre</button>'}`; }
  if(a.type==='num') body=`<form class="qnum" data-qform><input id="qNum" inputmode="decimal" autocomplete="off" aria-label="Resposta" value="${esc(Q.val)}" ${lock?'disabled':''}><span>${esc(a.unit)}</span><button class="on" ${lock||(a.live&&!sceneReady)?'disabled':''}>Comprova</button></form>`;
  if(a.type==='mesura') body=lock?'':'<div class="stepnav"><button data-qact="meter">Obre el mesurador</button><button data-qact="checkmes" class="on">Comprova la mesura</button></div>';
  if(a.type==='text') body=`<textarea id="qText" rows="8" aria-label="Resposta" placeholder="Escriu la resposta (mínim ${a.min} caràcters)">${esc(Q.val)}</textarea><button data-qact="savetext" class="on">Desa la resposta</button><p class="small muted">La valora el professorat; no suma en la nota automàtica.</p>`;
  const fb=Q.fb||(lock&&!['text'].includes(a.type)?{ok:r.ok,t:r.ok?(a.good||''):(a.opts?.find(o=>o.t===r.ans)?.why||'')+' '+(a.good||'')}:null), m=workMark(Q.res,QUIZ), nd=QUIZ.filter(qDone).length;
  box.innerHTML=`<div class="modebox"><h2>${esc((WORK?.task||TASK)?.t||'Comprova què has après')}</h2>${workHead()}
   <div class="qlist" role="group" aria-label="Activitats">${QUIZ.map((x,i)=>{ const d=qDone(x), k=Q.res[x.id]; return `<button data-q="${i}" class="${d?(k.ok?'done':'fail'):''} ${i===Q.i?'on':''}" title="${GRUPS[x.g]}" aria-label="Activitat ${i+1} (${GRUPS[x.g]})${d?(k.ok?', feta':', fallada'):''}">${i+1}${d?(k.ok?' ✓':' ✗'):''}</button>`; }).join('')}</div>
   <h3>Activitat ${Q.i+1} de ${QUIZ.length} <span class="qtag">${GRUPS[a.g]}</span></h3><p><b>${esc(a.q)}</b></p>${body}
   ${fb?`<div class="fb ${fb.ok?'ok':'ko'}" role="status">${fb.ok?'✓ ':'✗ '}${esc(fb.t)}${fb.ok||lock?'':' Torna-ho a provar.'}</div>`:''}
   <div class="stepnav"><button data-qact="prev" ${Q.i===0?'disabled':''}>◀ Anterior</button><button data-qact="next" ${Q.i===QUIZ.length-1?'disabled':''}>Següent ▶</button><button data-qact="exit">Sortir</button></div>
   <p class="small muted" style="margin-bottom:0">${nd} de ${QUIZ.length} activitats fetes${WORK?` · ${nf1(m.pts,2)} punts de ${m.of}. Cada error resta un 25 %; al test només hi ha un intent.`:'. Pràctica lliure: pots repetir-les tant com vulguis i no se\'n desa res.'}</p></div>`;
}
function workHead(){
  if(PENDW) return `<div class="workbox"><p>Tens obert el treball de <b>${esc(PENDW.name)}</b>, fet en un altre model o edifici.</p><div class="stepnav"><button data-w="back" class="on">Torna-hi</button><button data-w="drop">Descarta'l</button></div></div>`;
  if(!WORK) return `<div class="workbox"><p>Per lliurar les activitats, comença un treball amb el teu nom.</p><div class="stepnav"><button data-w="new" class="on">Comença un treball</button><button data-w="load">Continua'n un de desat</button></div></div>`;
  return `<div class="workbox"><p><b>${esc(WORK.name)}</b> · ${esc(WORK.group)} <span class="muted small">· ${mins(WORK.active)} · ${WORK.meas.length} mesures</span></p><div class="stepnav"><button data-w="save" class="${WORK.dirty?'on':''}" title="Fitxer xifrat per continuar un altre dia">Desa el treball</button><button data-w="pdf" title="Informe per lliurar">Informe PDF</button><button data-w="cap" title="Afegeix la vista actual a l'informe" ${WORK.caps.length>=6||!sceneReady?'disabled':''}>Captura (${WORK.caps.length}/6)</button><button data-w="end">Tanca</button></div></div>`;
}
function workUI(){ const b=$('[data-learn=quiz]'); if(b) b.classList.toggle('wdirty',!!WORK?.dirty); const p=$('#btnProf'); if(p){ p.disabled=!!WORK; p.title=WORK?'No disponible mentre hi ha un treball obert':'Eines per a la classe: escenes, noms ocults, tasques i lliuraments'; } if(Q.active){ const h=$('.workbox'); if(h) h.outerHTML=workHead(); } }
function quizPick(id){ const a=QUIZ[Q.i]; if(a?.type!=='pick'||(WORK&&qDone(a))) return; const ok=a.ok(id); if(ok||Q.res[a.id]?.bad.at(-1)!==id) qTry(a,ok,id,ok?a.good:a.hint(id)); }
function setLearn(m){
  S.learn=m; $$('[data-learn]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.learn===m))); Q.active=m==='quiz';
  if(Q.active){ Q.fb=null; renderQuiz(); } else $('#modePanel').innerHTML='';
  renderInfo(); if(m!=='free') openDrawer('right',true);
}
function bindQuiz(){
  const go=i=>{ Q.i=THREE.MathUtils.clamp(i,0,QUIZ.length-1); Q.fb=null; Q.order=null; Q.shown=''; renderQuiz(); }, box=$('#modePanel');
  const swap=(i,j,k)=>{ [Q.order[i],Q.order[j]]=[Q.order[j],Q.order[i]]; Q.fb=null; renderQuiz(); $(`[data-${k}="${j}"]`)?.focus(); };
  box.addEventListener('click',e=>{ const b=e.target.closest('button'); if(!b) return; const a=QUIZ[Q.i], D=b.dataset, x=D.qact;
    if(D.w) return workAct(D.w); if(D.q!==undefined) return go(+D.q);
    if(x==='prev') go(Q.i-1); if(x==='next') go(Q.i+1); if(x==='exit') setLearn('free');
    if(D.mcq!==undefined){ const o=a.opts[+D.mcq]; if(WORK&&qDone(a)) return; qTry(a,o.ok,o.t,o.ok?a.good:o.why+(WORK?' '+a.good:'')); }
    if(D.up!==undefined) swap(+D.up,+D.up-1,'up'); if(D.dn!==undefined) swap(+D.dn,+D.dn+1,'dn');
    if(x==='checkorder'){ const ok=Q.order.join('|')===a.ok.join('|'); qTry(a,ok,Q.order.join(' → '),ok?a.good:a.bad); }
    if(x==='meter') meterOpen(true);
    if(x==='checkmes'){ const w=a.want, m=MES.saved.find(m=>m.pt===w.pt&&m.band===w.band&&m.ch===w.ch); if(!m&&!MES.saved.length){ Q.fb={ok:false,t:'Encara no has desat cap mesura.'}; return renderQuiz(); } const l=m||MES.saved.at(-1); qTry(a,!!m,`${ptName(l.pt)} · ${l.band==='fo'?'fibra':BANDS[l.band].ch[l.ch].t+' · '+nf1(l.level)+' dBµV'}`,m?a.good:a.hint); }
    if(x==='savetext'){ const v=$('#qText').value.trim(); if(v.length<a.min){ Q.fb={ok:false,t:`Hi ha ${v.length} caràcters i en calen ${a.min}.`}; Q.val=v; return renderQuiz(); } const r=qRes(a); r.tries++; r.ok=true; r.ans=v; r.t=Date.now(); r.s=Math.round((r.t-Q.t0)/1000); Q.val=v; Q.fb={ok:true,t:'Resposta desada. La pots modificar fins que lliuris el treball.'}; workEvent('text',{id:a.id,n:v.length}); renderQuiz(); } });
  box.addEventListener('submit',e=>{ e.preventDefault(); const a=QUIZ[Q.i], s=$('#qNum').value.trim(), v=parseFloat(s.replace(/\s/g,'').replace('−','-').replace(',','.')); Q.val=s; if(!s||!Number.isFinite(v)){ Q.fb={ok:false,t:'Escriu un nombre.'}; return renderQuiz(); } if(qDone(a)&&WORK) return;
    const ok=Math.abs(v-a.ans())<=a.tol+1e-6; qTry(a,ok,s,ok?a.good:a.hint); });
  box.addEventListener('input',e=>{ if(e.target.id==='qText'||e.target.id==='qNum') Q.val=e.target.value; });
  box.addEventListener('paste',e=>{ const n=(e.clipboardData?.getData('text')||'').length; if(n>15) workEvent('enganxa',{id:QUIZ[Q.i].id,n}); });
  workBoot();
}

/* ---------- accions del treball ---------- */
const fileName=ext=>{ const w=WORK, d=new Date(); return `ICT_${w.name.normalize('NFD').replace(/[^\w ]/g,'').trim().replace(/\s+/g,'_')}_${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}_${pad2(d.getHours())}${pad2(d.getMinutes())}.${ext}`; };
function download(bytes,name,type){ const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([bytes],{type})); a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),20000); }
function dlg(id,html){ let d=$('#'+id); if(!d){ d=document.createElement('dialog'); d.id=id; document.body.append(d); } d.innerHTML=html; if(!d.open) d.showModal(); d.onclick=e=>{ if(e.target.closest('[data-x]')) d.close(); }; return d; }
function workMsg(t){ const h=$('.workbox'); if(h){ let p=h.querySelector('.wmsg'); if(!p){ p=document.createElement('p'); p.className='wmsg small'; p.setAttribute('role','status'); h.append(p); } p.textContent=t; } announce(t); }
async function workAct(k){
  if(k==='new'){ const d=dlg('dlgWork',`<h2>Comença un treball</h2><form method="dialog"><p><label>Nom i cognoms<input id="wName" required minlength="3" maxlength="60" autocomplete="off"></label></p><p><label>Grup<input id="wGroup" required maxlength="20" autocomplete="off"></label></p>
     <p class="small muted">El nom no es podrà canviar. El fitxer del treball inclou el registre dels passos: respostes i intents, mesures, elements consultats, text enganxat, estones fora de la pàgina i un identificador d'aquest ordinador. Cada treball té valors diferents.</p><p><button class="on" value="ok">Comença</button> <button type="button" data-x>Cancel·la</button></p></form>`);
    d.querySelector('form').onsubmit=()=>{ workStart($('#wName').value.trim().replace(/\s+/g,' '),$('#wGroup').value.trim()); }; $('#wName').focus(); }
  if(k==='load'){ const i=document.createElement('input'); i.type='file'; i.accept='.ict,.pdf'; i.onchange=async()=>{ try{ workOpen(await icUnpack(new Uint8Array(await i.files[0].arrayBuffer())),true); }catch(err){ workMsg(err.message||'No s\'ha pogut obrir el fitxer.'); } }; i.click(); }
  if(k==='back'){ leaving=true; location.href=taskUrl(PENDW.url,PENDW.task); }
  if(k==='drop'){ dlg('dlgWork',`<h2>Vols descartar el treball?</h2><p>Si no l'has desat en un fitxer, es perdrà.</p><p><button class="on" id="wDrop">Descarta'l</button> <button data-x>Cancel·la</button></p>`); $('#wDrop').onclick=()=>{ PENDW=null; try{ sessionStorage.removeItem('ict3d.feina'); }catch(_){} $('#dlgWork').close(); workUI(); }; }
  if(k==='save'||k==='pdf'){ try{ workMsg(k==='save'?'Desant…':'Preparant l\'informe…'); const id=rndId(6); workEvent(k==='save'?'desa':'exporta',{save:id,dev:deviceId()}); WORK.saves.push(id); workKeep();
      const pack=await icPack(WORK); if(k==='save') download(pack,fileName('ict'),'application/octet-stream'); else download(await reportPDF(WORK,QUIZ,pack),fileName('pdf'),'application/pdf');
      workUI(); workMsg(k==='save'?'Treball desat. Guarda el fitxer .ict per continuar un altre dia.':'Informe creat. Aquest PDF també serveix per continuar el treball.'); }catch(err){ WORK.dirty=true; workUI(); workMsg('No s\'ha pogut crear el fitxer: '+err.message); } }
  if(k==='cap'){ const c=sceneShot(800); WORK.caps.push({t:Date.now(),el:S.selected,img:c}); workEvent('captura',{el:S.selected}); renderQuiz(); workMsg('Captura afegida a l\'informe.'); }
  if(k==='end'){ if(!WORK.dirty) return workEnd(); dlg('dlgWork',`<h2>Tanca el treball</h2><p>Hi ha canvis que no has desat en cap fitxer. Si tanques, es perdran.</p><p><button class="on" id="wSaveEnd">Desa i tanca</button> <button id="wEnd">Tanca sense desar</button> <button data-x>Cancel·la</button></p>`);
    $('#wSaveEnd').onclick=async()=>{ $('#dlgWork').close(); await workAct('save'); if(!WORK.dirty) workEnd(); }; $('#wEnd').onclick=()=>{ $('#dlgWork').close(); workEnd(); }; }
}
/* imatge JPEG de l'escena, amb la pantalla del mesurador si és oberta */
function sceneShot(w){
  try{ gfxFrame(true); }finally{ cullEnd(); } const s=renderer.domElement, c=document.createElement('canvas'); c.width=w; c.height=Math.round(w*s.height/s.width); const x=c.getContext('2d'); x.drawImage(s,0,0,c.width,c.height);
  if(MES.open){ const m=w*0.42; x.fillStyle='#22292D'; x.fillRect(c.width-m-16,c.height-m*0.625-16,m+8,m*0.625+8); x.drawImage($('#mLcd'),c.width-m-12,c.height-m*0.625-12,m,m*0.625); } invalidate(); return c.toDataURL('image/jpeg',0.72);
}
