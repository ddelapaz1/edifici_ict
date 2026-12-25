/* =====================================================================
   INTERFÍCIE FLOTANT: barra de modes (a baix), selector de plantes en
   forma de secció de l'edifici (a la dreta) i pantalla de càrrega.
   Els controls criden les mateixes funcions que els panells (setMode,
   setView, #selFloor…); hudSync() els posa al dia amb l'estat S.
   ===================================================================== */
const HUD=(()=>{
  const ic=(d,o='')=>`<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"${o}>${d}</svg>`;
  const cases=MODEL==='cases';
  const MODES=[
    ['complet','Exterior',cases?'Conjunt complet, amb façanes':'Edifici complet, amb façana','<path d="M5 21V4h14v17M3 21h18M9 8h2M13 8h2M9 12h2M13 12h2M10 21v-5h4v5"/>'],
    ['oberta','Façana oberta','Sense façana: es veuen els habitatges per dins','<path d="M4 4h16M4 9.5h16M4 15h16M4 20.5h16M12 4v16.5"/><path d="M4 4v16.5M20 4v16.5" stroke-dasharray="1.5 3"/>'],
    ['transp','Transparència','Arquitectura translúcida','<rect x="4" y="8" width="12" height="12" rx="1"/><path d="M8 8V4h12v12h-4" stroke-dasharray="2 2.6"/>'],
    ['ict','Només ICT','Només la infraestructura de telecomunicacions','<circle cx="12" cy="4.5" r="2"/><path d="M12 6.5V20M12 11H6v3M12 15h6v-3"/><circle cx="6" cy="16" r="1.8"/><circle cx="18" cy="10" r="1.8"/><path d="M9 20.5h6"/>'],
    ['planta','Planta','Una sola planta aïllada','<path d="M3 15l9-5 9 5-9 5z"/><path d="M7 8.5L12 5.7l5 2.8" stroke-dasharray="2 2.6"/>'],
    ['habitatge',cases?'Casa':'Habitatge',cases?'Una casa en detall':'Un habitatge en detall','<path d="M4 4h16v16H4zM4 12h7M11 4v5M15 20v-6h5"/>']];
  const dock=document.createElement('div'); dock.id='dock'; dock.className='ov';
  dock.innerHTML=`<div class="dk modes" role="group" aria-label="Mode de visualització">${MODES.map(([k,n,t,d])=>`<button data-dmode="${k}" aria-pressed="false" title="${t}">${ic(d)}<span>${n}</span></button>`).join('')}</div>
   <div class="dk env" role="group" aria-label="Senyal i hora del dia"><button id="btnSignal" aria-pressed="false" title="Polsos que recorren els cables en el sentit del senyal (animació didàctica)">${ic('<path d="M2.5 12h4l2.5-7 5 14 2.5-7h5"/>')}<span>Senyal</span></button>
   <label class="hour" title="Hora del dia: canvia el sol, el cel i els llums">${ic('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>')}<input type="range" id="hour" min="0" max="23.75" step="0.25" aria-label="Hora del dia"><output id="hourOut" for="hour"></output></label></div>`;
  const lift=document.createElement('div'); lift.id='lift'; lift.className='ov'; lift.setAttribute('role','group'); lift.setAttribute('aria-label','Plantes');
  const fl=[...$('#selFloor').options].map(o=>[+o.value,o.textContent]).reverse(), units=[...$('#selUnit').options].map(o=>[o.value,o.textContent]);
  lift.innerHTML=`${cases?'':'<svg class="mast" viewBox="0 0 62 26" width="62" height="26" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M20 26V3M13 6h14M15 10h10M17 14h6"/></svg>'}${fl.map(([f,n])=>`<button data-floor="${f}" class="${f<0?'under':f===0?'gnd':''}" aria-pressed="false" title="${esc(FLOORNAME(f))}">${esc(n)}</button>`).join('')}
   <div id="liftUnits" role="group" aria-label="${cases?'Cases':'Habitatges de la planta'}" hidden>${units.map(([v,n])=>`<button data-unit="${v}" aria-pressed="false" aria-label="${cases?'Casa':'Habitatge'} ${n}">${n}</button>`).join('')}</div>`;
  $('#view3d').append(dock,lift);

  const building=()=>{ const v=VIEWS.building(); flyTo(v.p,v.t); };
  dock.addEventListener('click',e=>{
    const b=e.target.closest('[data-dmode]'); if(!b||!sceneReady) return;
    const m=b.dataset.dmode, inside=S.mode==='planta'||S.mode==='habitatge';
    if(m==='planta'||m==='habitatge'){ setMode(m); return; }
    navPush();
    if(m==='complet'||m==='oberta'){ S.layers.facana=m==='complet'; S.layers.estructura=true; }
    setMode(m==='complet'?'oberta':m,true);
    if(inside) building();                 // des d'una planta o un habitatge, la càmera surt a veure el conjunt
  });
  /* el senyal va per dins dels cables: amb l'arquitectura al davant no es veuria */
  $('#btnSignal').onclick=()=>{ const on=!S.signal; if(!sceneReady) return;
    if(on&&(S.mode==='oberta'||S.mode==='transp')){ navPush(); setMode('ict',true); }
    if(on&&!S.layers.xarxes){ S.layers.xarxes=true; syncControls(); applyVisibility(); }
    setSignal(on); announce(on?'Senyal activat: els polsos recorren els cables.':'Senyal desactivat.'); };
  $('#hour').oninput=e=>{ S.hour=+e.target.value; gfxHour(); hudSync(); };
  /* mateixa lògica que els selectors del panell «Què es veu» */
  const pick=(sel,v)=>{ const s=$(sel); s.value=v; s.dispatchEvent(new Event('change',{bubbles:true})); };
  lift.addEventListener('click',e=>{ if(!sceneReady) return;
    const f=e.target.closest('[data-floor]'), u=e.target.closest('[data-unit]');
    if(f) pick('#selFloor',f.dataset.floor); if(u) pick('#selUnit',u.dataset.unit); });
  document.fonts?.ready.then(()=>{ for(const k of Object.keys(LBL)){ LBL[k].el.remove(); delete LBL[k]; } curLabels=new Set(); needLabels=true; invalidate(); });

  const L=$('#loading3d'), bar=L.querySelector('.fibre'), txt=L.querySelector('.ltxt');
  return {dock,lift,
    progress(k,t){ if(bar) bar.style.strokeDashoffset=1-k; if(txt) txt.textContent=t; },
    ready(){ L.classList.add('done'); setTimeout(()=>{ L.hidden=true; },S.reduced?0:650); }};
})();
function hudSync(){
  const on=(b,v)=>b.setAttribute('aria-pressed',String(v)), m=S.mode==='oberta'?(S.layers.facana?'complet':'oberta'):S.mode, inside=m==='planta'||m==='habitatge';
  $$('[data-dmode]').forEach(b=>on(b,b.dataset.dmode===m));
  const e=S.selected&&EL[S.selected];
  $$('[data-floor]').forEach(b=>{ const f=+b.dataset.floor; on(b,inside&&f===S.floor); b.classList.toggle('has',!!e&&!e.noModel&&e.floor===f); });
  $('#liftUnits').hidden=m!=='habitatge'; $$('[data-unit]').forEach(b=>on(b,b.dataset.unit===S.unitSide));
  on($('#btnSignal'),!!S.signal);
  const h=$('#hour'), H=Math.floor(S.hour), M=Math.round((S.hour-H)*60); h.value=S.hour; h.disabled=S.mode==='ict';
  h.parentElement.classList.toggle('off',h.disabled); h.style.setProperty('--k',S.hour/23.75);
  $('#hourOut').value=`${H}:${String(M).padStart(2,'0')}`; h.setAttribute('aria-valuetext',$('#hourOut').value);
}
/* entrada: la càmera baixa des de lluny fins a la vista inicial */
function hudIntro(v){
  if(S.reduced||document.hidden||/[?&]debug\b/.test(location.search)) return;
  const off=v.p.clone().sub(v.t), p0=v.t.clone().add(off.applyAxisAngle(new THREE.Vector3(0,1,0),0.55).multiplyScalar(1.7)); p0.y+=9;
  camera.position.copy(p0); controls.update();
  camAnim={p0, t0:v.t.clone(), p1:v.p.clone(), t1:v.t.clone(), s:performance.now()+120, d:2600}; invalidate();
}
