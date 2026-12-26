/* =====================================================================
   CONFIGURACIÓ DE L'EDIFICI (només index.html): finestra inicial per triar les plantes, els habitatges per planta i la
   topologia de la fibra. La tria va a l'adreça (?plantes=6&hab=3&fo=estrella&dorm=243&local=farmacia) i la pàgina es torna a carregar: dades.js la
   llegeix a CONF i tot el model es construeix amb aquells valors. També omple els selectors de plantes i portes. Els dormitoris de
   cada porta (dorm) i el tercer local de la planta baixa (local) no es trien: surten a l'atzar cada vegada que es genera l'edifici.
   ===================================================================== */
'use strict';
(function(){   // selectors i botons de vistes segons l'edifici (hud.js en llegeix les opcions)
  const opt=(v,t,sel)=>`<option value="${v}"${sel?' selected':''}>${t}</option>`, fl=FLOORS.map(f=>[f,`${f}a`]);
  $('#selFloor').innerHTML=[[-1,'Soterrani'],[0,'PB'],...fl,[ROOF,'Coberta']].map(([v,t])=>opt(v,t,v===CFG.floor0)).join('');
  $('#homeFloor').innerHTML=fl.map(([v,t])=>opt(v,t,v===CFG.floor0)).join('');
  for(const s of ['#selUnit','#homeUnit']) $(s).innerHTML=SIDES.map(k=>opt(k,k,k===CFG.side0)).join('');
  $('#fltFloor').innerHTML=opt('any','Totes les ubicacions')+opt(-1,'Soterrani')+opt(0,'Planta baixa i exterior')+FLOORS.map(f=>opt(f,FLOORNAME(f))).join('')+opt(ROOF,'Coberta')+opt('none','Fitxes sense model 3D');
  $$('.vgrid [data-view^="f"]').forEach(b=>b.remove());
  $('.vgrid [data-view="roof"]').insertAdjacentHTML('beforebegin',FLOORS.map(f=>`<button data-view="f${f}"${f===NF&&NF%2?' class="full"':''}>${FLOORNAME(f)}</button>`).join(''));
})();

const CONFUI=(()=>{
  const D=$('#dlgConf'), C={nf:CONF.nf, nh:CONF.nh, star:CONF.star};
  let start=false;   // la finestra s'ha obert abans de construir l'edifici
  const seg=(k,vals,txt)=>`<div class="cseg" role="group" aria-label="${txt}">${vals.map(v=>`<button type="button" data-ck="${k}" data-cv="${v}">${v}</button>`).join('')}</div>`;
  D.innerHTML=`<h2 id="dcfT">Configura l'edifici</h2>
   <div class="cgrid"><div>
    <h3>Plantes d'habitatges</h3>${seg('nf',[2,3,4,5,6,7,8],"Plantes d'habitatges")}
    <h3>Habitatges per planta</h3>${seg('nh',[1,2,3,4],'Habitatges per planta')}
    <p class="small muted" id="cfTerr"></p>
    <h3>Dormitoris i locals</h3>
    <p class="small" id="cfDorm"></p>
    <h3>Distribució de la fibra òptica</h3>
    <div class="cfo" role="group" aria-label="Distribució de la fibra òptica">
     <button type="button" data-ck="star" data-cv="0"><b>Arbre-branca</b><span>Un cable multifibra i una caixa de segregació a cada planta</span></button>
     <button type="button" data-ck="star" data-cv="1"><b>Estrella</b><span>Un cable de 2 fibres per habitatge, directe del RITI al PAU</span></button></div>
    <p class="small muted" id="cfNote" aria-live="polite"></p>
   </div><div class="cprev"><div id="cfPrev"></div><dl id="cfSum" aria-live="polite"></dl></div></div>
   <p class="cact"><button type="button" id="cfCancel">Cancel·lar</button><button type="button" id="cfGo" class="primary on">Genera l'edifici</button></p>`;

  /* esquema de la secció: nucli al mig, habitatges a banda i banda (D i A a l'esquerra; B i C a la dreta) i recorregut de la fibra */
  function preview(d, star){
    const W=300, h=Math.min(25,190/(d.nf+1)), y0=212, cw=54, sx=150, sw=50, top=y0-h*(d.nf+1), p=[], slots={D:[sx-sw/2-2*cw],A:[sx-sw/2-cw],B:[sx+sw/2],C:[sx+sw/2+cw]};
    p.push(`<rect class="g" x="${sx-sw/2-2*cw}" y="${y0-h}" width="${4*cw+sw}" height="${h}"/><rect class="s" x="${sx-sw/2}" y="${top}" width="${sw}" height="${h*(d.nf+1)}"/>`);
    const ord=['A','B','C','D'].slice(0,d.nh), fib=[]; let n=0; const N=d.N, gap=Math.min(5,(sw-12)/Math.max(1,N-1));
    for(let f=1;f<=d.nf;f++){ const y=y0-h*(f+1);
      for(const s of ['A','B','C','D']) p.push(`<rect class="${ord.includes(s)?'u':'t'}" x="${slots[s][0]+1.5}" y="${y+1.5}" width="${cw-3}" height="${h-3}" rx="1.5"/>`);
      if(star) for(const s of ord){ const L=s==='A'||s==='D', far=s==='C'||s==='D', x=sx-(N-1)*gap/2+gap*n++, yy=y+h*(far?0.32:0.68), xe=slots[s][0]+cw/2; fib.push(`<path d="M${x.toFixed(1)} ${y0-5}V${yy.toFixed(1)}H${xe}"/><circle cx="${xe}" cy="${yy.toFixed(1)}" r="2.4"/>`); }
      else { const ym=y+h*0.5; for(const s of ord){ const far=s==='C'||s==='D', yy=y+h*(far?0.32:0.68), xe=slots[s][0]+cw/2; fib.push(`<path d="M${sx} ${yy.toFixed(1)}H${xe}"/><circle cx="${xe}" cy="${yy.toFixed(1)}" r="2.4"/>`); }
        fib.push(`<rect class="b" x="${sx-5}" y="${(ym-h*0.3).toFixed(1)}" width="10" height="${(h*0.6).toFixed(1)}" rx="1"/>`); } }
    if(!star) fib.unshift(`<path class="k" d="M${sx} ${y0-5}V${(y0-h*(d.nf+0.5)).toFixed(1)}"/>`);
    p.push(`<rect class="r" x="${sx-sw/2+3}" y="${y0-9}" width="${sw-6}" height="8" rx="1.5"/><text x="${sx}" y="${y0+13}">RITI</text><path class="l" d="M4 ${y0}H${W-4}"/>`);
    return `<svg viewBox="0 0 ${W} 230" role="img" aria-label="Esquema: ${d.nf} plantes, ${d.nh} habitatges per planta, fibra en ${star?'estrella':'arbre-branca'}">${p.join('')}<g class="f">${fib.join('')}</g></svg>`;
  }
  function draw(){
    const d=ictDims(C.nf,C.nh), star=C.star&&d.starOK, on=(b,v)=>b.setAttribute('aria-pressed',String(v));
    D.querySelectorAll('[data-ck]').forEach(b=>{ const k=b.dataset.ck, v=+b.dataset.cv; on(b,k==='star'?!!v===star:C[k]===v); if(k==='star'&&v) b.disabled=!d.starOK; });
    $('#cfTerr').textContent = d.nh<4 ? `${d.nh===3?"L'espai de l'habitatge que falta és una terrassa comunitària":'Els espais lliures són terrasses comunitàries'} a cada planta.` : 'Quatre habitatges: A i B davant, C i D darrere.';
    $('#cfDorm').innerHTML = `Cada porta tindrà <b>de 2 a 4 dormitoris, a l'atzar</b>, i serà igual a totes les plantes. A la planta baixa hi haurà un forn de pa, una botiga d'informàtica, un tercer local a l'atzar i oficines.${start?'':`<br><span class="muted">Edifici actual: ${SIDES.map((k,i)=>`${k}, ${CONF.dorm[i]}`).join(' · ')} dormitoris.</span>`}`;
    $('#cfNote').textContent = d.starOK ? `Amb ${d.N} PAU es poden fer servir totes dues (RD 346/2011: estrella fins a ${FO_STAR_MAX} PAU).`
      : `Amb ${d.N} PAU (més de ${FO_STAR_MAX}) el model fa servir arbre-branca. El RD 346/2011 només admet l'estrella si la canalització principal ho permet i el projecte ho justifica.`;
    $('#cfPrev').innerHTML=preview(d,star);
    $('#cfSum').innerHTML=[['Habitatges (PAU)',d.N],['Dormitoris per habitatge','2 a 4'],['Línies de parells',`${d.lin} (× 1,2)`],['Canalització principal',`${d.tubs} tubs Ø50`],['Canalització externa',`${Math.max(4,d.ext)} tubs Ø63`],['Mànega de parells',`${d.pt} parells`],['Fibra vertical',star?`${d.N} cables de 2 fibres`:`1 cable de ${d.fib} fibres`]].map(([a,b])=>`<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
  }
  const close=()=>{ if(D.open) D.close(); };
  function build(){ if(start){ start=false; close(); init(); } else close(); }
  function go(){
    const d=ictDims(C.nf,C.nh), star=C.star&&d.starOK, q=new URLSearchParams(location.search);
    /* a l'inici ja hi ha una tria a l'atzar feta (CONF); si l'edifici ja és construït, se'n fa una de nova */
    const same=start&&C.nf===CONF.nf&&C.nh===CONF.nh&&star===CONF.star;
    q.set('plantes',C.nf); q.set('hab',C.nh); q.set('fo',star?'estrella':'arbre'); q.set('dorm',(same?CONF.dorm:rndDorm()).slice(0,C.nh)); q.set('local',same?CONF.local:rndLocal());
    try{ localStorage.setItem('ict3d.conf',JSON.stringify({nf:C.nf,nh:C.nh,star})); }catch(_){}
    if(same){ try{ history.replaceState(null,'','?'+q); }catch(_){} build(); }   // ja és l'edifici carregat
    else location.search='?'+q;
  }
  D.addEventListener('click',e=>{ const b=e.target.closest('[data-ck]'); if(!b||b.disabled) return; const k=b.dataset.ck, v=+b.dataset.cv; C[k]=k==='star'?!!v:v; draw(); });
  $('#cfGo').onclick=go; $('#cfCancel').onclick=build;
  D.addEventListener('cancel',e=>{ e.preventDefault(); build(); });   // Esc a l'inici: l'edifici per defecte
  function open(first){
    start=!!first; Object.assign(C,{nf:CONF.nf,nh:CONF.nh,star:CONF.star});
    if(first) try{ const m=JSON.parse(localStorage.getItem('ict3d.conf')); if(m&&m.nf>=2&&m.nf<=8&&m.nh>=1&&m.nh<=4) Object.assign(C,{nf:m.nf,nh:m.nh,star:!!m.star}); }catch(_){}
    $('#cfCancel').hidden=start; draw(); D.showModal(); $('#cfGo').focus({preventScroll:true}); D.scrollTop=0;   // al mòbil, la finestra comença per dalt
  }
  $('#btnConf').onclick=()=>open(false);
  return {open};
})();
/* una adreça sense els dormitoris o el local (d'abans que n'hi hagués) els pren a l'atzar i els desa, perquè en recarregar surti el mateix edifici */
if(CONF.set) try{ const q=new URLSearchParams(location.search); q.set('dorm',CONF.dorm.slice(0,CONF.nh)); q.set('local',CONF.local); history.replaceState(null,'','?'+q); }catch(_){}
/* arrencada: si l'adreça no diu quin edifici és, primer es tria (amb ?debug es carrega el de 4 × 4 directament) */
function confStart(){ if(CONF.set||/[?&]debug\b/.test(location.search)) init(); else CONFUI.open(true); }
