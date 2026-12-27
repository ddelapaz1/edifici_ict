/* =====================================================================
   ASCENSOR (només l'edifici): cabina amb botonera, botons de trucada i
   indicador de posició a cada replà, portes de cabina i moviment real.
   LIFT és a js/app.js. Serveix del soterrani a l'última planta
   d'habitatges; a la coberta s'hi puja per l'escala.
   ===================================================================== */
const LIFTQ={v:1.6, a:1.1, dwell:2.6, idle:8};   // velocitat (m/s), acceleració (m/s²), segons amb les portes obertes entre viatges i fins que es tanquen soles
const LIFTFL=[-1,0,...FLOORS];                   // parades
const liftTxt=f=>f===-1?'S':f===0?'PB':String(f);
Object.assign(LIFT,{y:0, vel:0, dir:0, open:false, moving:false, hold:0, req:new Map(), leaves:[], btns:[], disp:null, shown:''});

/* demana l'ascensor a la planta f; key: botó que s'il·lumina fins que hi arriba */
function liftCall(f,key){
  if(!LIFTFL.includes(f)) return;
  if(!LIFT.moving&&LIFT.floor===f){ LIFT.open=true; LIFT.hold=LIFTQ.idle; announce('Ascensor: portes obertes.'); invalidate(); return; }
  if(!LIFT.req.has(f)) LIFT.req.set(f,new Set());
  LIFT.req.get(f).add(key||`cab:${f}`);
  if(liftRider()) LIFT.hold=Math.min(LIFT.hold,0.5);
  announce(`Ascensor: ${FLOORNAME(f).toLowerCase()}.`); liftPadSync(); invalidate();
}
function liftDoors(v){
  if(LIFT.moving) return;
  LIFT.open=v; LIFT.hold=v?LIFTQ.idle:0; invalidate();
}
/* qui passeja és dins de la cabina? */
function liftRider(){ const w=FLIGHT.walk; return !!w&&w.pos.x>0.4&&w.pos.x<1.9&&w.pos.z>2.78&&w.pos.z<4.75&&Math.abs(w.pos.y-LIFT.y)<0.35; }
function liftBlocked(){ const w=FLIGHT.walk; return !!w&&Math.abs(w.pos.y-LIFT.y)<1&&w.pos.x>0.5&&w.pos.x<1.9&&w.pos.z>2.755-WALK_R&&w.pos.z<2.83+WALK_R; }   // cèl·lula de les portes
/* parada següent: primer les que hi ha en el sentit de la marxa (col·lectiu), sempre que hi hagi espai per frenar */
function liftNext(){
  const brake=LIFT.vel*LIFT.vel/(2*LIFTQ.a), all=[...LIFT.req.keys()];
  const ahead=all.filter(f=>LIFT.dir&&(yb(f)-LIFT.y)*LIFT.dir>=brake-0.02), L=ahead.length?ahead:all;
  return L.sort((a,b)=>Math.abs(yb(a)-LIFT.y)-Math.abs(yb(b)-LIFT.y))[0];
}
/* avança el moviment; retorna si cal continuar dibuixant */
function liftTick(dt){
  if(!LIFT.cab) return false;
  if(LIFT.moving){
    const f=liftNext();
    const to=f===undefined?yb(LIFT.floor):yb(f), d=to-LIFT.y, D=Math.abs(d), y0=LIFT.y;
    LIFT.dir=Math.sign(d)||LIFT.dir;
    LIFT.vel=Math.min(LIFTQ.v*(S.reduced?3:1),LIFT.vel+LIFTQ.a*dt,Math.sqrt(2*LIFTQ.a*D)+0.03);
    const rider=liftRider(), stop=D<=Math.max(0.002,LIFT.vel*dt);
    LIFT.y=stop?to:y0+LIFT.dir*LIFT.vel*dt; LIFT.cab.position.y=LIFT.y;
    liftFloorSet(THREE.MathUtils.clamp(Math.round(LIFT.y/3),-1,NF));
    if(rider) walkCarry(LIFT.y-y0,stop?9:dt);
    if(stop){ LIFT.moving=false; LIFT.vel=0; LIFT.open=true; LIFT.req.delete(LIFT.floor); LIFT.hold=LIFT.req.size?LIFTQ.dwell:LIFTQ.idle; if(!LIFT.req.size) LIFT.dir=0;
      gfxShadowsDirty(); announce(`Ascensor: ${FLOORNAME(LIFT.floor).toLowerCase()}. S'obren les portes.`); liftPadSync(); }
    liftDisplay(); dirty=true; return true;
  }
  if(LIFT.req.has(LIFT.floor)){ LIFT.req.delete(LIFT.floor); LIFT.open=true; LIFT.hold=LIFTQ.dwell; liftPadSync(); }
  const pend=LIFT.req.size>0;
  if(LIFT.open){
    /* sense trucades, les portes només es tanquen soles durant el passeig a peu */
    if(!pend&&!FLIGHT.walk) return false;
    LIFT.hold-=dt;
    if(liftBlocked()) LIFT.hold=Math.max(LIFT.hold,0.6);
    if(LIFT.hold<=0) LIFT.open=false;
    return true;
  }
  const shut=LIFT.leaves.every(l=>l.cur<0.02);
  if(!shut&&liftBlocked()){ LIFT.open=true; LIFT.hold=1.5; return true; }
  if(pend&&shut){ LIFT.moving=true; LIFT.vel=0; LIFT.dir=Math.sign(yb(liftNext())-LIFT.y); liftDisplay(); }
  return pend||!shut;
}
/* planta on és la cabina (per a la visibilitat per plantes) */
function liftFloorSet(f){
  if(f===LIFT.floor&&LIFT.set) return; LIFT.floor=f; LIFT.set=true;
  LIFT.cab.traverse(m=>{ if(m.isMesh){ m.userData.floor=f; if(sceneReady) m.visible=archVisible(m.userData); } });
  liftDisplay(); liftPadSync();
}
/* col·loca la cabina de cop (reinici i «Tornar»). Durant el passeig no es mou: hi pot haver algú a dins */
function liftPlace(f,open){
  if(FLIGHT.walk){ if(!LIFT.moving) LIFT.open=false; return; }
  LIFT.req.clear(); LIFT.moving=false; LIFT.vel=0; LIFT.dir=0; LIFT.open=!!open; LIFT.y=yb(f); LIFT.cab.position.y=LIFT.y; liftFloorSet(f); liftDisplay(); liftPadSync();
}

/* ---------- indicador de posició: una textura per a tots els replans i la cabina ---------- */
function liftDisplay(){
  const D=LIFT.disp; if(!D) return; const a=LIFT.moving?LIFT.dir:0, s=liftTxt(LIFT.floor)+a; if(s===LIFT.shown) return; LIFT.shown=s;
  const g=D.g; g.fillStyle='#0A0D0F'; g.fillRect(0,0,192,96); g.fillStyle='#FFB02E'; g.textAlign='center'; g.textBaseline='middle'; g.font='700 74px Arial, sans-serif'; g.fillText(liftTxt(LIFT.floor),a?122:96,52);
  if(a){ g.beginPath(); const y=48, k=-a; g.moveTo(40,y+k*26); g.lineTo(64,y-k*16); g.lineTo(16,y-k*16); g.fill(); }
  D.tex.needsUpdate=true; const o=$('#liftPos'); if(o) o.textContent=(a>0?'▲ ':a<0?'▼ ':'')+FLOORNAME(LIFT.floor);
}

/* ---------- construcció ---------- */
function buildLift(){
  const L=BLD.lift, cab=new THREE.Group(); scene.add(cab); LIFT.cab=cab;
  const reg=(me,o)=>{ ud(me,Object.assign({kind:'arch'},o)); G.arch.push(me); return me; }, CF={cabin:true,floor:0};
  const cm=(x0,x1,y0,y1,z0,z1,m)=>{ const me=new THREE.Mesh(new THREE.BoxGeometry(x1-x0,y1-y0,z1-z0),m); me.position.set((x0+x1)/2,(y0+y1)/2,(z0+z1)/2); cab.add(me); return reg(me,CF); };
  const led=new THREE.MeshStandardMaterial({color:0xFFFFFF,emissive:0xFFF6E6,emissiveIntensity:1.6}), panel=archMetal(0xD3D6D6,0.55,0.12), floorM=archPlain(0x4A4F54,{roughness:0.8});
  cm(0.42,1.88,-0.08,0,2.79,4.72,floorM); cm(0.42,1.88,2.28,2.32,2.80,4.72,panel); cm(0.80,1.50,2.268,2.282,3.25,4.35,led);          // terra, sostre i plafó
  cm(0.425,0.455,0,2.3,2.82,4.72,panel); cm(1.845,1.875,0,2.3,2.82,4.72,panel); cm(0.42,1.88,0,2.3,4.695,4.725,panel);                // costats i fons
  cm(0.425,L.dx0,0,2.3,2.835,2.865,panel); cm(L.dx1,1.875,0,2.3,2.835,2.865,panel); cm(L.dx0,L.dx1,2.1,2.3,2.835,2.865,panel);       // front
  cm(0.60,1.70,0.88,0.92,4.63,4.66,AM.rail); for(const x of [0.7,1.6]) cm(x-0.015,x+0.015,0.89,0.91,4.65,4.70,AM.rail);              // passamà
  /* portes de cabina telescòpiques d'obertura central: quatre fulles de 225 mm */
  const w=(L.dx1-L.dx0)/4, isOpen=()=>LIFT.open;
  for(let i=0;i<4;i++){
    const piv=new THREE.Group(), x=L.dx0+w*(i+0.5), s=i<2?-1:1, inner=i===1||i===2; piv.position.set(x,0,inner?2.820:2.802); cab.add(piv);
    const me=new THREE.Mesh(new THREE.BoxGeometry(w+0.004,2.1,0.014),AM.liftDoor); me.position.y=1.05; piv.add(me); reg(me,{...CF,archLeaf:true});
    LIFT.leaves.push(regLeaf({key:`cab:${i}`,label:'portes de la cabina',piv,kind:'slide',base:x,open:s*w*(inner?2:1),arch:true,flags:CF,isOpen,act:()=>liftDoors(!LIFT.open)}));
  }
  /* indicador compartit */
  { const c=document.createElement('canvas'); c.width=192; c.height=96; const tex=new THREE.CanvasTexture(c); tex.colorSpace=THREE.SRGBColorSpace; tex.anisotropy=4;
    LIFT.disp={g:c.getContext('2d'),tex,mat:new THREE.MeshStandardMaterial({color:0x101214,roughness:0.3,emissive:0xFFFFFF,emissiveMap:tex,emissiveIntensity:1.1})}; }
  const disp=(par,w,h,x,y,z,ry,o)=>{ const me=new THREE.Mesh(new THREE.PlaneGeometry(w,h),LIFT.disp.mat); me.position.set(x,y,z); me.rotation.y=ry; par.add(me); reg(me,{...o,sign:true}); };
  /* polsador rodó retroil·luminat; la fulla fa de botó: s'enfonsa 3 mm i s'encén mentre la trucada és pendent */
  const hit=new THREE.MeshBasicMaterial({visible:false}), ring=archMetal(0xC9CED2,0.35,0.6);
  const button=(par,key,label,txt,x,y,z,ry,r,hw,hh,o,isOpen,act)=>{
    const g=new THREE.Group(), piv=new THREE.Group(); g.position.set(x,y,z); g.rotation.y=ry; par.add(g); g.add(piv);   // −X local: cap a la paret
    const T=on=>canvasTex(128,128,(c,W)=>{ c.fillStyle=on?'#FFB02E':'#20262B'; c.fillRect(0,0,W,W); c.fillStyle=on?'#201400':'#F2F5F6'; c.textAlign='center'; c.textBaseline='middle'; c.font=`700 ${txt.length>1?58:76}px Arial, sans-serif`; c.fillText(txt,64,68); });
    const off=T(false), on=T(true), mat=new THREE.MeshStandardMaterial({map:off,roughness:0.4,emissive:0xFFFFFF,emissiveMap:off,emissiveIntensity:0.35});
    const add=(geo,m)=>{ const me=new THREE.Mesh(geo,m); piv.add(me); return reg(me,{...o,archLeaf:true}); };
    add(new THREE.CylinderGeometry(r+0.003,r+0.003,0.010,28).rotateZ(Math.PI/2).translate(0.005,0,0),ring);
    add(new THREE.CircleGeometry(r,28).rotateY(Math.PI/2).translate(0.0106,0,0),mat);
    add(new THREE.BoxGeometry(0.012,hh,hw).translate(0.006,0,0),hit);
    LIFT.btns.push({isOpen,mat,off,on,lit:false});
    return regLeaf({key,label,piv,kind:'slide',base:0,open:-0.003,arch:true,flags:o,btn:true,isOpen,act,verb:()=>'Prémer'});
  };
  /* botonera de la cabina, a la paret de la dreta segons s'entra: dues columnes, de baix a dalt, i els botons d'obrir i tancar */
  const rows=Math.ceil(LIFTFL.length/2), p=0.062, yc=1.16, zc=3.32, top=yc+rows*p+0.02, X=1.845, RY=Math.PI;
  cm(X-0.008,X,yc-p*1.75,top+0.17,zc-0.10,zc+0.10,AM.frame);
  disp(cab,0.15,0.075,X-0.0095,top+0.095,zc,-Math.PI/2,CF);
  LIFTFL.forEach((f,i)=>button(cab,`btn:${f}`,`botonera: ${FLOORNAME(f).toLowerCase()}`,liftTxt(f),X-0.008,yc+Math.floor(i/2)*p,zc+(i%2?1:-1)*0.036,RY,0.021,p,p,CF,()=>!!LIFT.req.get(f)?.has(`cab:${f}`),()=>liftCall(f)));
  button(cab,'btn:obre','botonera: obrir portes','◂▸',X-0.008,yc-p*1.15,zc-0.036,RY,0.019,p,p,CF,()=>false,()=>liftDoors(true));
  button(cab,'btn:tanca','botonera: tancar portes','▸◂',X-0.008,yc-p*1.15,zc+0.036,RY,0.019,p,p,CF,()=>false,()=>liftDoors(false));
  /* replans: botons de trucada (pujar i baixar) i indicador de posició damunt de la porta */
  for(const f of LIFTFL){
    const y=yb(f), o={floor:f}, x=L.dx1+0.13, z=L.wz0-0.02;
    disp(scene,0.24,0.12,(L.dx0+L.dx1)/2,y+2.29,L.wz0-0.006,Math.PI,o);
    for(const [t,d,k] of [['▲',1,'puja'],['▼',-1,'baixa']]){ if(!LIFTFL.includes(f+d)) continue; const key=`tru:${f}:${k}`;
      button(scene,key,`botó de trucada de l'ascensor (${d>0?'pujar':'baixar'})`,t,x,y+1.10+d*0.04,z,Math.PI/2,0.028,0.1,0.078,o,()=>!!LIFT.req.get(f)?.has(key),()=>liftCall(f,key)).verb=()=>'Cridar l\'ascensor'; }
  }
  buildLiftPad(); setLiftFloor(0);
}
/* portes de replà: només s'obren si la cabina hi és; si no, la criden */
function liftLanding(l,f){
  LIFT.leaves.push(l); l.isOpen=()=>LIFT.open&&!LIFT.moving&&LIFT.floor===f;
  l.act=()=>l.isOpen()?liftDoors(false):liftCall(f,`tru:${f}:${f<NF?'puja':'baixa'}`);
  l.verb=()=>l.isOpen()?'Tancar':!LIFT.moving&&LIFT.floor===f?'Obrir':'Cridar l\'ascensor';
}

/* ---------- teclat de pantalla: es mostra mentre qui passeja és dins de la cabina ---------- */
function buildLiftPad(){
  const padFl=[]; for(let i=0;i<LIFTFL.length;i+=2) padFl.unshift(LIFTFL[i],LIFTFL[i+1]??null);   // mateixa disposició que la botonera de la cabina
  const d=document.createElement('div'); d.id='liftPad'; d.className='ov'; d.hidden=true; d.setAttribute('role','group'); d.setAttribute('aria-label','Botonera de l\'ascensor');
  d.innerHTML=`<output id="liftPos"></output><div class="lp">${padFl.map(f=>f===null?'<span></span>':`<button data-lift="${f}" title="${FLOORNAME(f)}"><b>${liftTxt(f)}</b><kbd>${f===-1?'−':f}</kbd></button>`).join('')}</div>
   <div class="lp"><button data-lift="obre" aria-label="Obrir les portes">◂ ▸</button><button data-lift="tanca" aria-label="Tancar les portes">▸ ◂</button></div><p>Tria la planta amb el número del teclat</p>`;
  d.addEventListener('pointerdown',e=>e.preventDefault());   // el focus es queda al visor
  d.addEventListener('click',e=>{ const k=e.target.closest('[data-lift]')?.dataset.lift; if(!k) return; k==='obre'?liftDoors(true):k==='tanca'?liftDoors(false):liftCall(+k); });
  $('#view3d').append(d);
}
function liftPadSync(){
  const d=$('#liftPad'); if(!d) return; d.hidden=!liftRider();
  $$('[data-lift]').forEach(b=>{ const f=+b.dataset.lift; if(Number.isNaN(f)) return; b.setAttribute('aria-pressed',String(LIFT.req.has(f))); b.classList.toggle('here',f===LIFT.floor); });
  for(const b of LIFT.btns){ const v=b.isOpen(); if(v===b.lit) continue; b.lit=v; b.mat.map=b.mat.emissiveMap=v?b.on:b.off; b.mat.emissiveIntensity=v?1.2:0.35; }
}
/* tecles 0–8 i − dins de la cabina */
function liftKey(k){
  if(!liftRider()) return false; const f=k==='-'?-1:/^\d$/.test(k)?+k:NaN;
  if(!LIFTFL.includes(f)) return false; liftCall(f); return true;
}
