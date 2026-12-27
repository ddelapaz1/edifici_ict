/* =====================================================================
   MESURADOR DE CAMP VIRTUAL (els dos models)
   - Model de senyal: nivell a la sortida de la capçalera menys les pèrdues reals del camí: metres de cable del model
     (G.cables), pas i derivació dels derivadors (TAPS), PAU repartidor (PAURTV) i presa. El MER surt de la C/N.
   - Cada treball (js/activitats.js) té una llavor: les lectures varien una mica d'un alumne a l'altre.
   - Pantalla: un canvas 640 × 400 amb les vistes d'un mesurador professional.
   Límits a la presa: RD 346/2011, annex I, 4.5 (redacció del RD 250/2025; el RD 958/2026, en vigor el 6-2-2027, no canvia
   els valors que es fan servir aquí). Fibra: annex II, atenuació del registre principal al PAU ≤ 2 dB (recomanat ≤ 1,55 dB).
   ===================================================================== */
const MES={open:false, pt:'', band:'ter', ch:0, view:'mes', hold:false, span:false, seed:1+Math.floor(Math.random()*1e6), saved:[], timer:0, sum:''};
/* generador repetible: el mateix text i la mateixa llavor donen sempre el mateix valor */
function hash53(s,seed=0){ let a=0xdeadbeef^seed, b=0x41c6ce57^seed; for(let i=0;i<s.length;i++){ const c=s.charCodeAt(i); a=Math.imul(a^c,2654435761); b=Math.imul(b^c,1597334677); }
  a=Math.imul(a^(a>>>16),2246822507)^Math.imul(b^(b>>>13),3266489909); b=Math.imul(b^(b>>>16),2246822507)^Math.imul(a^(a>>>13),3266489909); return 4294967296*(2097151&b)+(a>>>0); }
const mesR=k=>(hash53(k,MES.seed)%100003)/100003*2-1;      // −1…1
const nf1=(v,d=1)=>v.toFixed(d).replace('.',',').replace('-','−');

/* ---------- bandes i canals (exemple) ---------- */
const BANDS={
  ter:{n:'TDT', lo:470, hi:694, bw:8, lim:[47,70], cn:25, ch:TDTCH.map((c,i)=>({n:`C${c}`, t:`TDT ${i+1}`, f:306+8*c, mod:i===1?'DVB-T2 · 256QAM':'DVB-T · 64QAM 2/3', q:i===1?256:64, mer:i===1?22:21}))},
  fm:{n:'FM', lo:87, hi:108.5, bw:0.2, lim:[40,70], cn:38, ch:[88.7,90.5,93.9,96.6,98.8,102.8,105.0].map((f,i)=>({n:`${nf1(f)} MHz`, t:`FM ${i+1}`, f, mod:'FM estèreo', q:0}))},
  dab:{n:'DAB', lo:195, hi:230, bw:1.536, lim:[30,70], cn:18, ch:[['8A',195.936],['10A',209.936],['11B',218.64]].map(([n,f],i)=>({n, t:`DAB ${i+1}`, f, mod:'COFDM · DQPSK', q:4}))},
  sat:{n:'SAT-FI', lo:950, hi:2150, bw:36, lim:[47,77], cn:14, ch:[[1023,1],[1156,0],[1318,1],[1509,1],[1744,1],[1992,1]].map(([f,s2],i)=>({n:`${f} MHz`, t:`SAT A · ${i+1}`, f, mod:s2?'DVB-S2 · 8PSK 3/4':'DVB-S · QPSK 5/6', q:s2?8:4, cn:s2?14:11}))},
};
const FOL=[[1310,0.35],[1490,0.24],[1550,0.21]];          // nm i dB/km de la fibra G.657
const HEAD={ter:MODEL==='cases'||NF<=2?98:100, fm:88, dab:84, sat:107};             // sortida de la capçalera (dBµV)
const attCoax=f=>0.0055*Math.sqrt(f);                     // cable tipus T100: 0,12 dB/m a 500 MHz, 0,25 dB/m a 2.050 MHz

/* ---------- punts de mesura ---------- */
let MPTS=null;
function mesPoints(){
  if(MPTS) return MPTS; const P=[], rit=MODEL==='cases'?'RITU':'RITS', add=(id,g,n,b,k)=>P.push({id,g,n,b,k});
  add('antena','Captació',"Antena de TDT (abans de la capçalera)",['ter'],'cap'); add('antena_fm','Captació',"Antena d'FM",['fm'],'cap'); add('antena_dab','Captació','Antena de DAB',['dab'],'cap'); add('lnb','Captació','LNB de la parabòlica (FI)',['sat'],'cap');
  add('capcalera','Distribució',`Sortida de la capçalera (${rit})`,['ter','sat','fm','dab'],'head');
  for(const k of Object.keys(EL).filter(k=>/^deriv_\d+$/.test(k)).sort((a,b)=>b.slice(6)-a.slice(6))) add(k,'Distribució',`Sortida del derivador · ${MODEL==='cases'?`registre secundari ${k.slice(6)}`:FLOORNAME(+k.slice(6)).toLowerCase()}`,['ter','sat','fm','dab'],'der');
  for(const u of UNITS){ const g=unitTitle(u); add(`pau_rtv_${u.id}`,g,'Entrada del PAU de RTV',['ter','sat','fm','dab'],'pau');
    for(const p of presesOf(u)) if(p.t==='rtv') add(`bat_${p.k}_${u.id}`,g,`Presa de RTV · ${ROOMN[p.room]||p.room}`,['ter','sat','fm','dab'],'bat');
    add(`pau_fo_${u.id}`,g,'PAU de fibra (roseta òptica)',['fo'],'fo'); add(`bat_fo_sala_${u.id}`,g,'Presa de fibra · sala',['fo'],'fob'); }
  return MPTS=P;
}
const ROOMN={sala:'sala',cuina:'cuina',d1:'dormitori 1',d2:'dormitori 2',d3:'dormitori 3',d4:'dormitori 4'};
const mesPt=id=>mesPoints().find(p=>p.id===id);
const ptName=id=>{ const p=mesPt(id); return p?`${p.n}${/Habitatge|Casa/.test(p.g)?` (${p.g})`:''}`:id; };
/* element de l'escena → punt on es pot connectar el mesurador */
function mesOf(id){
  if(!id) return ''; const u=EL[id]?.unit, t=[id,id.replace(/^rp_(rtv|fo)/,'bat_$1')];
  if(/^(torre|mastil|cab_capt)$/.test(id)) t.push('antena'); if(id==='parabola') t.push('lnb'); if(id==='rits'||/^cap_/.test(id)) t.push('capcalera');
  if(/^rs_\d+$/.test(id)) t.push(id.replace('rs','deriv')); if(u&&/^(rtr|xs_rtv)_/.test(id)) t.push(`pau_rtv_${u}`); if(u&&/^tv_/.test(id)) t.push(`bat_rtv_sala_${u}`); if(u&&/^ont_/.test(id)) t.push(`bat_fo_sala_${u}`);
  return t.find(mesPt)||'';
}

/* ---------- model de senyal ---------- */
const MLEN=new Map();
function cabLen(test,k){           // metres d'un cable del model (cable de distribució 1)
  if(MLEN.has(k)) return MLEN.get(k); const c=Object.values(G.cables).find(test); let s=0;
  if(c){ const P=c.sm?.P||c.pts; for(let i=1;i<P.length;i++) s+=P[i].distanceTo(P[i-1]); }
  MLEN.set(k,s); return s;
}
const tapOf=n=>{ const db=(MODEL==='cases'?TAPCASES:TAPF)[n].db, t=TAPS.find(t=>t.db===db), v=(s,sat)=>{ const a=s.split(' / ').map(x=>+x.replace(',','.')); return sat&&a.length>1?a[1]:a[0]; }; return {der:s=>v(t.der,s), pas:s=>v(t.pas,s)}; };
/* pèrdues (dB) i metres des de la capçalera fins al punt */
function mesPath(p,f,sat){
  const steps=[], add=(n,m)=>steps.push({n:`Cable ${n}`, m, db:m*attCoax(f)}), dev=(n,db)=>steps.push({n,db,m:0});
  if(p.k==='cap'||p.k==='head') return steps;
  const u=EL[p.id].unit, xs=u&&Object.values(G.cables).find(c=>c.to===`pau_rtv_${u}`&&/^xs_rtv_a_/.test(c.key)), goal=xs?xs.from:p.id;
  let from='cap_mix'; add('capçalera → canalització principal',cabLen(c=>c.key==='xd_rtv_a_r','r'));
  for(let i=0;i<12;i++){ const c=Object.values(G.cables).find(c=>/^xd_rtv_a_\d/.test(c.key)&&c.from===from); if(!c) break;
    add(`fins a ${c.to.replace('deriv_',MODEL==='cases'?'registre ':'planta ')}`,cabLen(x=>x===c,c.key)); const n=+c.to.slice(6), T=tapOf(n);
    if(c.to===goal){ dev(`Derivació (${(MODEL==='cases'?TAPCASES:TAPF)[n].db} dB)`,T.der(sat)); break; }
    dev(`Pas pel derivador ${n}`,T.pas(sat)); from=c.to; }
  if(!u) return steps;
  add('de dispersió',cabLen(c=>c===xs,xs.key)); if(p.k==='pau') return steps;
  const nr=presesOf(UNIT(u)).filter(x=>x.t==='rtv').length, [a,b]=PAURTV[nr].db.replace(' dB','').split('/'); dev(`PAU repartidor (${nr} sortides)`,+(sat?b:a));
  add('interior',cabLen(c=>c.to===p.id,'i'+p.id)); dev('Presa',1); return steps;
}
/* lectura sense soroll d'un canal: {level, cn, mer, cber, vber, ok…} */
function mesRead(id,band,i){
  const p=mesPt(id), B=BANDS[band], c=B?.ch[i]; if(!p||!c||!p.b.includes(band)||!sceneReady) return null;
  const sat=band==='sat', loss=mesPath(p,c.f,sat).reduce((s,x)=>s+x.db,0);
  const own=mesR(`ch${band}${i}`), dif=mesR(`${id}${band}${i}`)*0.4;
  const weak=band==='ter'&&i!==1&&i===[0,2,3,4,5,6,7,8,9][Math.floor((mesR('feble')+1)/2*8.99)];   // un múltiplex arriba amb menys qualitat
  let level=p.k==='cap'?({ter:66,fm:62,dab:58,sat:74}[band])+own*5-(weak?6:0):HEAD[band]+own*0.9-loss; level+=dif;
  const cna={ter:weak?28.6:35,fm:50,dab:29,sat:c.q===4?14.5:17}[band]+mesR(`cn${band}${i}`)*(weak?0.4:1.2), nm={ter:12,fm:-3,dab:6,sat:20}[band];
  const cn=-10*Math.log10(10**(-cna/10)+10**(-(level-nm)/10))-(p.k==='cap'?0:0.4)+dif*0.4, mer=B.ch[i].q?Math.min(cn-(sat?0.6:band==='dab'?3:2.4),36):null;
  const o={id,band,ch:i,level,cn,mer,loss};
  if(band==='ter'){ const d=mer-21; o.cber=Math.max(1e-7,10**(-2-0.42*d)); o.vber=Math.max(1e-8,10**(-3.7-1.1*d)); }
  if(sat){ const d=mer-(c.q===4?9:10); o.cber=Math.max(1e-7,10**(-2.2-0.3*d)); o.vber=Math.max(1e-8,10**(-4-1.2*d)); }
  if(band==='dab') o.cber=Math.max(1e-7,10**(-3.4-0.25*(mer-18)));
  /* la norma fixa els valors a la presa; a l'antena de TDT, el MER mínim és de 23 dB */
  const lim=[]; if(p.k==='bat'){ lim.push(level>=B.lim[0]&&level<=B.lim[1], cn>=(c.cn||B.cn)); if(c.mer) lim.push(mer>=c.mer); if(o.vber&&c.q!==256&&c.q!==8) lim.push(o.vber<=9e-5); if(band==='dab') lim.push(o.cber<=5e-4); }
  if(id==='antena') lim.push(mer>=(c.q===256?24:23));
  o.ok=lim.length?lim.every(Boolean):null; return o;
}
/* atenuació òptica (dB) des del registre principal: connectors, fusions i fibra */
function mesFO(id){
  const p=mesPt(id); if(!p||!sceneReady) return null; const u=UNIT(EL[id].unit), int=p.k==='fob';
  const nf=1+(CONF.star&&MODEL!=='cases'?0:1), m=20+(MODEL==='cases'?30:3*u.f)+(int?cabLen(c=>c.to===id,'i'+id):0);
  const con=0.24+0.05*mesR('con'+u.id), base=2*con+nf*0.07+(int?0.27+0.04*mesR('fob'+u.id):0);
  return {id, m, nf, nc:int?3:2, wl:FOL.map(([l,k],i)=>({l, db:base+m/1000*k+0.02*(2-i)+0.015*mesR(id+l)})), get ok(){ return p.k==='fo'?this.wl.every(w=>w.db<=2):null; }};
}

/* ---------- aparell ---------- */
const MESUI=(()=>{
  const d=document.createElement('section'); d.id='meter'; d.className='ov'; d.hidden=true; d.setAttribute('aria-label','Mesurador de camp virtual');
  const VW=[['mes','Mesura'],['esp','Espectre'],['con','Constel·lació'],['lli','Canals'],['mem','Memòria']];
  d.innerHTML=`<div class="mtop"><b>Mesurador de camp</b><label>Punt <select id="mPt" aria-label="Punt de mesura"></select></label><button id="mClose" aria-label="Tanca el mesurador">×</button></div>
   <div class="mbody"><canvas id="mLcd" width="1280" height="800" role="img" aria-label="Pantalla del mesurador"></canvas>
   <div class="mkeys"><div class="mk4" role="group" aria-label="Banda">${Object.entries(BANDS).map(([k,b])=>`<button data-mb="${k}">${b.n}</button>`).join('')}<button data-mb="fo">Fibra</button></div>
    <div class="mch"><button data-mc="-1" aria-label="Canal anterior">◀</button><span>Canal</span><button data-mc="1" aria-label="Canal següent">▶</button></div>
    <button data-mx="span">Zoom</button><button data-mx="hold">Congela</button><button data-mx="save" class="msave">Desa la mesura</button></div>
   <div class="msoft" role="group" aria-label="Pantalla">${VW.map(([k,n])=>`<button data-mv="${k}">${n}</button>`).join('')}</div></div><p class="sr-only" id="mSum" aria-live="polite"></p>`;
  $('#view3d').append(d);
  const b=document.createElement('button'); b.id='btnMeter'; b.className='ibtn'; b.title='Mesurador de camp virtual: nivell, MER, BER, espectre i constel·lació'; b.setAttribute('aria-expanded','false'); b.setAttribute('aria-controls','meter');
  b.innerHTML='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M6 14.5l2.2-6 2.4 6 2-4 1.6 4H18M7 17.5h.1M12 17.5h.1M17 17.5h.1"/></svg>Mesura';
  $('#btnHelp').before(b); b.onclick=()=>meterOpen();
  $('#mClose').onclick=()=>{ meterOpen(false); b.focus(); };
  $('#mPt').onchange=e=>meterPoint(e.target.value,true);
  d.addEventListener('click',e=>{ const t=e.target.closest('button'); if(!t) return; const D=t.dataset;
    if(D.mb) meterBand(D.mb); if(D.mv){ MES.view=D.mv; } if(D.mc){ const n=BANDS[MES.band]?.ch.length||1; MES.ch=(MES.ch+ +D.mc+n)%n; }
    if(D.mx==='span') MES.span=!MES.span; if(D.mx==='hold') MES.hold=!MES.hold; if(D.mx==='save') meterSave(); meterDraw(true); });
  /* a la llista de canals, un clic a la fila tria el canal */
  $('#mLcd').onclick=e=>{ if(MES.view!=='lli'||!BANDS[MES.band]) return; const r=e.target.getBoundingClientRect(), i=Math.floor(((e.clientY-r.top)/r.height*400-66)/29); if(i>=0&&i<BANDS[MES.band].ch.length){ MES.ch=i; MES.view='mes'; meterDraw(true); } };
  /* s'arrossega per la part de dalt */
  const top=d.querySelector('.mtop'); let g=null;
  top.addEventListener('pointerdown',e=>{ if(e.target.closest('select,button')) return; const r=d.getBoundingClientRect(), v=$('#view3d').getBoundingClientRect(); g={x:e.clientX-r.left+v.left,y:e.clientY-r.top+v.top}; top.setPointerCapture(e.pointerId); });
  top.addEventListener('pointermove',e=>{ if(!g) return; const v=$('#view3d'); d.style.left=THREE.MathUtils.clamp(e.clientX-g.x,0,v.clientWidth-d.offsetWidth)+'px'; d.style.top=THREE.MathUtils.clamp(e.clientY-g.y,0,Math.max(0,v.clientHeight-d.offsetHeight))+'px'; d.style.bottom='auto'; });
  for(const t of ['pointerup','pointercancel']) top.addEventListener(t,()=>{ g=null; });
  return d;
})();
function meterOpen(v=!MES.open){
  if(v&&!sceneReady) return; MES.open=v; MESUI.hidden=!v; $('.app').classList.toggle('metering',v); $('#btnMeter').classList.toggle('on',v); $('#btnMeter').setAttribute('aria-expanded',String(v)); clearInterval(MES.timer);
  if(!v) return;
  const sel=$('#mPt'); if(!sel.options.length){ const gs=[...new Set(mesPoints().map(p=>p.g))]; sel.innerHTML='<option value="">Sense connectar</option>'+gs.map(g=>`<optgroup label="${esc(g)}">${mesPoints().filter(p=>p.g===g).map(p=>`<option value="${p.id}">${esc(p.n)}</option>`).join('')}</optgroup>`).join(''); }
  if(!MES.pt) meterPoint(mesOf(S.selected)); MES.timer=setInterval(()=>{ if(!document.hidden&&!MES.hold) meterDraw(); },S.reduced?1500:350); meterDraw(true);
}
function meterPoint(id,go){
  MES.pt=mesPt(id)?id:''; $('#mPt').value=MES.pt; const p=mesPt(MES.pt); if(!p){ meterDraw(true); return; }
  if(!p.b.includes(MES.band)) meterBand(p.b[0]); MES.hold=false; meterDraw(true);
  if(go){ if(FLIGHT.enabled) exitFlight(); select(id,{openPanel:false,keepPanel:true}); navTo(id); }
}
function meterBand(b){ if(b===MES.band) return; MES.band=b; MES.ch=0; if(b==='fo'&&!['mes','mem'].includes(MES.view)) MES.view='mes'; }
/* clic en un element: si s'hi pot mesurar, l'aparell s'hi connecta (ho crida select()) */
function meterFollow(id){ if(!MES.open) return; const k=mesOf(id); if(k&&k!==MES.pt) meterPoint(k); }
function meterSave(){
  const p=mesPt(MES.pt); if(!p||!p.b.includes(MES.band)){ meterMsg('Connecta el mesurador a un punt'); return; }
  let m; if(MES.band==='fo'){ const r=mesFO(p.id); m={pt:p.id,band:'fo',ch:0,wl:r.wl.map(w=>+w.db.toFixed(2)),ok:r.ok}; }
  else { const r=mesRead(p.id,MES.band,MES.ch); m={pt:p.id,band:MES.band,ch:MES.ch,level:+r.level.toFixed(1),cn:+r.cn.toFixed(1),mer:r.mer===null?null:+r.mer.toFixed(1),cber:r.cber||null,vber:r.vber||null,ok:r.ok}; }
  m.t=Date.now(); const o=MES.saved.findIndex(x=>x.pt===m.pt&&x.band===m.band&&x.ch===m.ch); if(o>=0) MES.saved.splice(o,1); MES.saved.push(m);   // la mateixa llista que WORK.meas
  workEvent('mesura',m); meterMsg(`Mesura ${MES.saved.length} desada`); announce('Mesura desada.');
  if(Q.active) renderQuiz();
}
function meterMsg(t){ MES.msg={t,e:performance.now()+1600}; meterDraw(true); }

/* ---------- pantalla ---------- */
const LC={bg:'#07131C',pan:'#0F2433',grid:'#1D3A4B',tx:'#EAF4F8',dim:'#8FB0BF',hi:'#FFD23F',ok:'#4BE08A',ko:'#FF7466',tr:'#5FD3F3'};
const sci=v=>v<=1.01e-8?'<1,0E−8':v<=1.01e-7?'<1,0E−7':v.toExponential(1).replace('.',',').replace('e-','E−');
function meterDraw(force){
  if(!MES.open) return; const cv=$('#mLcd'), x=cv.getContext('2d'); x.setTransform(2,0,0,2,0,0); x.textBaseline='alphabetic';
  const T=(s,X,Y,sz=15,c=LC.tx,al='left',w=500)=>{ x.font=`${w} ${sz}px Barlow, sans-serif`; x.fillStyle=c; x.textAlign=al; x.fillText(s,X,Y); }, R=(X,Y,W,H,c)=>{ x.fillStyle=c; x.fillRect(X,Y,W,H); };
  const fit=(s,w,sz,wt=500)=>{ x.font=`${wt} ${sz}px Barlow, sans-serif`; if(x.measureText(s).width<=w) return s; while(s.length>4&&x.measureText(s+'…').width>w) s=s.slice(0,-1); return s+'…'; };
  const p=mesPt(MES.pt), fo=MES.band==='fo', B=BANDS[MES.band], c=B?.ch[MES.ch], jit=MES.hold||S.reduced?0:1, J=a=>(Math.random()*2-1)*a*jit;
  for(const b of MESUI.querySelectorAll('[data-mb]')){ b.setAttribute('aria-pressed',b.dataset.mb===MES.band); b.disabled=!!p&&!p.b.includes(b.dataset.mb); }
  for(const b of MESUI.querySelectorAll('[data-mv]')){ b.setAttribute('aria-pressed',b.dataset.mv===MES.view); b.disabled=fo&&!['mes','mem'].includes(b.dataset.mv); }
  MESUI.querySelector('[data-mx=hold]').setAttribute('aria-pressed',MES.hold); const sp=MESUI.querySelector('[data-mx=span]'); sp.setAttribute('aria-pressed',MES.span); sp.disabled=MES.view!=='esp';
  R(0,0,640,400,LC.bg); R(0,0,640,30,LC.pan); T(fit(p?ptName(p.id):'Sense connectar',430,15,600),12,20,15,p?LC.hi:LC.dim,'left',600);
  const d=new Date(); T(`${d.getHours()}:${String(d.getMinutes()).padStart(2,'0')}`,588,20,14,LC.dim,'right'); x.strokeStyle=LC.dim; x.lineWidth=1.2; x.strokeRect(600,9,24,12); R(624,12,2.5,6,LC.dim); R(602,11,16,8,LC.ok); if(MES.hold) T('CONGELAT',538,20,12,LC.hi,'right',600);
  const done=t=>{ if(MES.msg&&MES.msg.e>performance.now()){ R(170,172,300,52,LC.hi); T(MES.msg.t,320,204,18,'#1D1700','center',600); } if(force&&t!==MES.sum){ MES.sum=t; $('#mSum').textContent=t; } };
  if(MES.view==='mem'){ T('Mesures desades',12,54,17,LC.tx,'left',600); const L=MES.saved.slice(-10).reverse(); if(!L.length) T('Encara no n\'hi ha cap. Prem «Desa la mesura».',12,90,15,LC.dim);
    L.forEach((m,i)=>{ const y=86+i*30; if(i%2) R(6,y-20,628,30,LC.pan); T(fit(ptName(m.pt),300,14),12,y,14); T(m.band==='fo'?'Fibra':BANDS[m.band].ch[m.ch].n,322,y,14,LC.hi); T(m.band==='fo'?`${nf1(m.wl[2],2)} dB a 1.550 nm`:`${nf1(m.level)} dBµV`,410,y,14); T(m.band==='fo'||m.mer===null?'':`MER ${nf1(m.mer)}`,510,y,14,LC.dim); if(m.ok!==null) T(m.ok?'OK':'NO',626,y,14,m.ok?LC.ok:LC.ko,'right',600); }); return done('Memòria de mesures'); }
  if(!p){ T('SENSE SENYAL',320,176,30,LC.dim,'center',600); T('Fes clic en una presa, un PAU, un derivador, la capçalera o una antena,',320,212,15,LC.dim,'center'); T('o tria el punt a la llista de dalt.',320,234,15,LC.dim,'center'); return done('Sense connectar'); }
  /* veredicte segons la norma */
  const verd=(ok,t,y=384)=>{ if(ok===null){ T(t||'Punt intermedi: la norma fixa els límits a la presa d\'usuari',320,y,14,LC.dim,'center'); return; } R(0,y-22,640,38,ok?'#123F2A':'#4C1F1F'); T(ok?'✓ '+t:'✗ '+t,320,y+3,17,ok?LC.ok:LC.ko,'center',600); };
  if(fo){ const r=mesFO(p.id); T('Atenuació òptica',12,58,19,LC.tx,'left',600); T('Font al registre principal òptic · referència 0,00 dBm',12,80,14,LC.dim); T(`${r.nc} connectors SC/APC · ${r.nf} ${r.nf===1?'fusió':'fusions'} · ${Math.round(r.m)} m de fibra`,628,58,14,LC.dim,'right');
    r.wl.forEach((w,i)=>{ const y=98+i*82, db=w.db+J(0.008), X=v=>210+v/2.4*400; R(8,y,624,72,LC.pan); T(`${w.l.toLocaleString('de-DE')} nm`,20,y+30,18,LC.tx,'left',600); T(`Potència ${nf1(-db,2)} dBm`,20,y+54,14,LC.dim); T(`${nf1(db,2)} dB`,626,y+30,24,LC.hi,'right',600);
      R(210,y+44,400,10,LC.grid); R(210,y+44,db/2.4*400,10,db<=1.55?LC.ok:db<=2?LC.hi:LC.ko); for(const [v,t] of [[1.55,'1,55'],[2,'2 dB']]){ R(X(v),y+38,1.5,22,LC.tx); T(t,X(v),y+70,11,LC.dim,'center'); } });
    if(p.k==='fo') verd(r.ok,r.ok?'Dins de norma: fins al PAU, màxim 2 dB':'Fora de norma: més de 2 dB fins al PAU',376); else verd(null,'La norma fixa el màxim (2 dB) fins al PAU; aquí s\'hi suma la fibra interior',376); return done(`Atenuació a 1550 nm: ${nf1(r.wl[2].db,2)} dB`); }
  if(!p.b.includes(MES.band)) return done('');
  const r=mesRead(p.id,MES.band,MES.ch), lev=r.level+J(0.15), k=p.k==='bat';
  if(MES.view==='lli'){ ['Canal','Freqüència','Nivell','C/N','MER',''].forEach((t,i)=>T(t,[14,150,330,420,510,626][i],52,13,LC.dim,i===5?'right':i>1?'right':'left'));
    B.ch.forEach((q,i)=>{ const y=66+i*29, m=mesRead(p.id,MES.band,i); if(i===MES.ch) R(6,y,628,28,'#1E4457'); T(`${q.t} · ${MES.band==='ter'||MES.band==='dab'?q.n:''}`.replace(/ · $/,''),14,y+20,15,i===MES.ch?LC.hi:LC.tx); T(`${nf1(q.f,MES.band==='sat'?0:1)} MHz`,150,y+20,15,LC.dim); T(nf1(m.level+J(0.15)),330,y+20,16,LC.tx,'right',600); T(nf1(m.cn+J(0.1)),420,y+20,15,LC.tx,'right'); T(m.mer===null?'—':nf1(m.mer+J(0.1)),510,y+20,15,LC.tx,'right'); if(m.ok!==null) T(m.ok?'OK':'NO',626,y+20,15,m.ok?LC.ok:LC.ko,'right',600); });
    T('Clica una fila per mesurar-ne el canal',320,384,13,LC.dim,'center'); return done(`Llista de canals de ${B.n}`); }
  if(MES.view==='esp'){ let lo=B.lo, hi=B.hi; if(MES.span){ const h={ter:20,fm:1.5,dab:4,sat:120}[MES.band]; lo=c.f-h; hi=c.f+h; }
    const L=B.ch.map((q,i)=>mesRead(p.id,MES.band,i)), ref=Math.ceil((Math.max(...L.map(l=>l.level))+6)/10)*10, X=f=>46+(f-lo)/(hi-lo)*584, Y=v=>44+(ref-v)/70*296;
    for(let i=0;i<=7;i++){ const v=ref-i*10; R(46,Y(v),584,1,LC.grid); T(v,40,Y(v)+4,12,LC.dim,'right'); } for(let i=0;i<=8;i++) R(46+i*73,44,1,296,LC.grid); for(let i=0;i<=4;i++){ const f=lo+(hi-lo)*i/4; T(nf1(f,hi-lo<50?1:0),46+i*146,356,12,LC.dim,i===4?'right':i?'center':'left'); }
    /* densitat: nivell del canal repartit a l'amplada, vist amb un filtre de resolució */
    const floor=ref-62, rbw={ter:5,fm:0,dab:3,sat:8}[MES.band]; x.beginPath(); for(let q=0;q<=584;q+=1.2){ const f=lo+q/584*(hi-lo); let v=10**(floor/10); L.forEach((l,i)=>{ const a=Math.abs(f-B.ch[i].f)/(B.bw/2), g=MES.band==='fm'?-9*Math.max(0,a-0.35)**1.3:a<0.94?0:MES.band==='sat'?-(a-0.94)*95:-((a-0.94)*330); if(g>-70) v+=10**((l.level-rbw+Math.max(g,a<2.2&&MES.band!=='fm'?-38-(a-1)*22:-90))/10); }); const y=Y(10*Math.log10(v)+(jit?(Math.random()-0.5)*2.4:Math.sin(q*1.7)*0.8)); q?x.lineTo(46+q,Math.min(y,340)):x.moveTo(46,Math.min(y,340)); }
    x.strokeStyle=LC.tr; x.lineWidth=1.3; x.stroke(); x.lineTo(630,340); x.lineTo(46,340); x.fillStyle='rgba(95,211,243,.13)'; x.fill();
    x.setLineDash([4,3]); x.strokeStyle=LC.hi; x.beginPath(); x.moveTo(X(c.f),44); x.lineTo(X(c.f),340); x.stroke(); x.setLineDash([]);
    T(c.n.endsWith('MHz')?c.t:`${c.t} · ${c.n}`,12,382,16,LC.hi,'left',600); T(`${nf1(c.f,1)} MHz`,240,382,15); T(`${nf1(lev)} dBµV`,400,382,17,LC.tx,'left',600); T(`C/N ${nf1(r.cn)} dB`,628,382,15,LC.tx,'right'); return done(`Espectre. ${c.t}: ${nf1(r.level)} decibels microvolt`); }
  if(MES.view==='con'){ const X0=20,Y0=44,N=320; R(X0,Y0,N,N,LC.pan); x.strokeStyle=LC.grid; if(!c.q){ T('L\'FM és analògica:',180,196,17,LC.dim,'center'); T('no té constel·lació',180,220,17,LC.dim,'center'); }
    else { const mer=r.mer, n=c.q>=64?Math.sqrt(c.q):0, sg=10**(-mer/20), pts=[]; if(n) for(let i=0;i<n;i++) for(let j=0;j<n;j++) pts.push([(2*i-n+1),(2*j-n+1)]); else for(let i=0;i<c.q;i++){ const a=Math.PI*(2*i+(c.q===4?1:0))/c.q; pts.push([Math.cos(a),Math.sin(a)]); }
      const rms=Math.sqrt(pts.reduce((s,q)=>s+q[0]*q[0]+q[1]*q[1],0)/pts.length), K=n?N/2/n*0.98:N/2*0.68, rr=MES.hold?mulberry(7):Math.random; if(n) for(let i=0;i<=n;i++){ R(X0+N*i/n,Y0,1,N,LC.grid); R(X0,Y0+N*i/n,N,1,LC.grid); } else { R(X0+N/2,Y0,1,N,LC.grid); R(X0,Y0+N/2,N,1,LC.grid); }
      const G2=()=>Math.sqrt(-2*Math.log(1-rr()))*Math.cos(2*Math.PI*rr()); x.fillStyle=LC.tr; for(let i=0;i<1500;i++){ const q=pts[Math.floor(rr()*pts.length)], s=sg*rms/Math.SQRT2; const a=X0+N/2+(q[0]+G2()*s)*K, b=Y0+N/2-(q[1]+G2()*s)*K; if(a>X0&&a<X0+N&&b>Y0&&b<Y0+N) x.fillRect(a-0.9,b-0.9,1.8,1.8); } }
    T(`${c.t} · ${c.n}`,364,72,21,LC.hi,'left',600); T(c.mod,364,98,16,LC.dim); T('Nivell',364,142,15,LC.dim); T(`${nf1(lev)} dBµV`,628,142,18,LC.tx,'right',600); if(r.mer!==null){ T('MER',364,176,15,LC.dim); T(`${nf1(r.mer+J(0.1))} dB`,628,176,18,LC.tx,'right',600); T('C/N',364,210,15,LC.dim); T(`${nf1(r.cn+J(0.1))} dB`,628,210,18,LC.tx,'right',600);
      ['Com més concentrat és cada núvol,','més gran és el MER. Si els punts','envaeixen la casella del costat,','apareixen errors.'].forEach((t,i)=>T(t,364,258+i*22,15,LC.dim)); } return done(`Constel·lació de ${c.mod}`); }
  /* mesura principal */
  T(`${c.t}`,14,62,24,LC.hi,'left',600); T(`${c.n===`${nf1(c.f)} MHz`||MES.band==='sat'?'':c.n+' · '}${nf1(c.f,MES.band==='dab'?3:MES.band==='sat'?0:1)} MHz`,14,86,17); T(c.mod,14,108,15,LC.dim);
  T(nf1(lev),548,96,62,LC.tx,'right',600); T('dBµV',628,96,24,LC.dim,'right');
  { const X=v=>14+(v-20)/90*612, y=124; R(14,y,612,20,LC.grid); if(k) R(X(B.lim[0]),y,X(B.lim[1])-X(B.lim[0]),20,'#1C5138'); R(14,y+5,Math.max(0,X(Math.min(110,lev))-14),10,!k?LC.tr:lev>=B.lim[0]&&lev<=B.lim[1]?LC.ok:LC.ko); for(let v=20;v<=110;v+=10) T(v,X(v),y+34,12,LC.dim,v===20?'left':v===110?'right':'center'); if(k) for(const v of B.lim) R(X(v)-1,y-3,2,26,LC.tx); }
  const rows=[['C/N',`${nf1(r.cn+J(0.1))} dB`,r.cn/45,r.cn>=(c.cn||B.cn),`≥ ${c.cn||B.cn} dB`]];
  if(r.mer!==null) rows.push(['MER',`${nf1(r.mer+J(0.1))} dB`,r.mer/45,!c.mer||r.mer>=c.mer,c.mer?`≥ ${c.mer} dB`:'—']);
  const t2=c.q===256||(MES.band==='sat'&&c.q===8), be=v=>1+Math.log10(v)/8; if(r.cber) rows.push(['CBER',sci(r.cber),1-Math.max(0,be(r.cber)),MES.band!=='dab'||r.cber<=5e-4,MES.band==='dab'?'≤ 5,0E−4':'—']); if(r.vber) rows.push([t2?'LBER':'VBER',sci(r.vber),1-Math.max(0,be(r.vber)),r.vber<=9e-5,t2?'—':'≤ 9,0E−5']);
  rows.forEach(([n,v,b,ok,l],i)=>{ const y=176+i*45; R(8,y,624,40,LC.pan); T(n,20,y+27,18,LC.dim,'left',600); T(v,250,y+28,22,LC.tx,'right',600); R(272,y+14,200,12,LC.grid); R(272,y+14,200*THREE.MathUtils.clamp(b,0.02,1),12,!k?LC.tr:ok?LC.ok:LC.ko); T(k||l==='—'?l:`presa: ${l}`,622,y+26,15,LC.dim,'right'); });
  if(p.id==='antena') verd(r.ok,r.ok?`MER d'antena suficient (≥ ${c.q===256?24:23} dB)`:`MER d'antena insuficient (cal ≥ ${c.q===256?24:23} dB)`); else verd(k?r.ok:null,k?(r.ok?`Dins de norma (${B.lim[0]}–${B.lim[1]} dBµV)`:`Fora de norma (nivell ${B.lim[0]}–${B.lim[1]} dBµV)`):'');
  done(`${c.t}: ${nf1(r.level)} dBµV${r.mer===null?'':`, MER ${nf1(r.mer)} dB`}${r.ok===null?'':r.ok?', dins de norma':', fora de norma'}`);
}
function mulberry(a){ return ()=>{ a=a+0x6D2B79F5|0; let t=Math.imul(a^a>>>15,1|a); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
