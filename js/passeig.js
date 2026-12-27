/* =====================================================================
   PASSEIG A PEU (els dos models): primera persona amb gravetat, escales,
   portes i ascensor. Fa servir l'entrada, la mira i la pausa del vol lliure
   (js/flight.js); FLIGHT.walk és aquest objecte mentre dura el passeig.
   Col·lisions: el cos és un cilindre vertical. COLL (js/app.js) té una caixa
   per peça d'arquitectura i de mobiliari; aquí s'hi afegeixen les parets
   dels recintes, i les portes es llegeixen de LEAVES a la posició que tenen.
   WALK_SITE és el que canvia d'un model a l'altre: el de l'edifici és aquí
   i js/cases.js el substitueix pel de les cases.
   ===================================================================== */
const WALK_R=0.21, WALK_STEP=0.30;       // radi del cos i esglaó màxim que es puja sense saltar (m)
const WALK={H:1.75, eye:1.64, HC:1.12, eyeC:1.0, v:1.9, run:4.4, slow:0.9,   // alçades dret i ajupit; velocitats (m/s)
  pos:V(0,0,0), vel:V(0,0,0), vy:0, eyeY:0, low:0, phase:0, amp:0, fov:66, grid:null, big:null, doors:null, cover:null, ghost:new Set(), stop:0, done:new Set(), hudT:0};
const WALK_REACH=2.5;                     // distància màxima per obrir o prémer (m)

/* ---------- col·lisions ---------- */
const walkBox=(x0,x1,y0,y1,z0,z1)=>({x0,x1,y0,y1,z0,z1});
function walkInit(){
  if(WALK.grid) return;
  const own=[...WALK_SITE.own()], R=WALK_SITE.ramp, top=Math.max(R.y0,R.y1), put=(M,l)=>{ for(const [x0,x1,y0,y1,z0,z1] of l){ const b=new THREE.Box3(V(x0,y0,z0),V(x1,y1,z1)).applyMatrix4(M); own.push(walkBox(b.min.x,b.max.x,b.min.y,b.max.y,b.min.z,b.max.z)); } };
  put(RITSM,[[-0.46,-0.34,15,17.6,-4.99,-2.36],[3.34,3.46,15,17.6,-4.99,-2.36],[-0.34,3.34,15,17.6,-4.99,-4.72],[-0.34,2.255,15,17.6,-2.49,-2.35],[3.045,3.34,15,17.6,-2.49,-2.35],[ANT.TX-0.2,ANT.TX+0.2,15,21,ANT.TZ-0.2,ANT.TZ+0.2]]);   // RITS (o RITU) i torre
  put(WALK_SITE.riti(),[[1.675,2.425,0.95,1.95,-4.75,-4.45],[2.65,3.25,0.95,1.95,-4.75,-4.45]]);                       // registres principals, de superfície
  for(const x of [R.x0,R.x1]) own.push(walkBox(x-(x===R.x0?0.2:0.05),x+(x===R.x0?0.05:0.2),top+0.05,top+1,R.z0,R.z1));    // baranes de la rampa: sense caminar per sobre del mur
  WALK.grid=new Map(); WALK.big=[];
  for(const b of [...COLL,...own]){
    if(b.f?.cut===true||!(b.y1-b.y0>0.004)) continue;
    const i0=Math.floor(b.x0-0.3), i1=Math.floor(b.x1+0.3), j0=Math.floor(b.z0-0.3), j1=Math.floor(b.z1+0.3);
    if((i1-i0)*(j1-j0)>150){ WALK.big.push(b); continue; }
    for(let i=i0;i<=i1;i++) for(let j=j0;j<=j1;j++){ const k=i*1000+j; WALK.grid.has(k)?WALK.grid.get(k).push(b):WALK.grid.set(k,[b]); }
  }
  /* fulles que tallen el pas: portes (sempre) i armaris i nevera (només tancats). Caixa a les coordenades del seu eix */
  WALK.doors=[]; const box=new THREE.Box3(), m4=new THREE.Matrix4(), inv=new THREE.Matrix4(); scene.updateMatrixWorld(true);
  for(const l of LEAVES){
    const door=/^(sot|tra|pb|cob|ent|bal|ter|por|asc|cab|tan|jar):/.test(l.key)||/^(riti|rits)#/.test(l.key), shut=/^(arm|nev):/.test(l.key);
    if(!door&&!shut) continue;
    const b=new THREE.Box3(); inv.copy(l.piv.matrixWorld).invert();
    l.piv.traverse(m=>{ if(!m.isMesh) return; m.geometry.computeBoundingBox(); m4.multiplyMatrices(inv,m.matrixWorld); b.union(box.copy(m.geometry.boundingBox).applyMatrix4(m4)); });
    if(shut&&b.max.y-b.min.y<0.5) continue;
    if(!l.key.startsWith('cab')) { b.min.z=Math.max(b.min.z,-0.05); b.max.z=Math.min(b.max.z,0.05); }   // sense comptar les manetes
    if(l.key.startsWith('nev')) b.min.z=Math.max(b.min.z,-0.05);
    const e=l.piv.matrixWorld.elements; WALK.doors.push({l,b,shut,x:e[12],y:l.key.startsWith('cab')?null:e[13]+b.min.y,z:e[14]});
  }
}
const walkNear=(x,z)=>WALK.grid.get(Math.floor(x)*1000+Math.floor(z))||[];
/* empeny el punt p {x, z} fora d'un rectangle; retorna la penetració que hi havia */
function walkPush(p,x0,x1,z0,z1,r){
  const cx=Math.min(Math.max(p.x,x0),x1), cz=Math.min(Math.max(p.z,z0),z1), dx=p.x-cx, dz=p.z-cz, d2=dx*dx+dz*dz;
  if(d2>=r*r) return 0;
  if(d2>1e-10){ const d=Math.sqrt(d2), k=(r-d)/d; p.x+=dx*k; p.z+=dz*k; return r-d; }
  const e=[p.x-x0,x1-p.x,p.z-z0,z1-p.z], m=Math.min(...e), i=e.indexOf(m);   // el centre és a dins: surt pel costat més proper
  if(i===0) p.x=x0-r; else if(i===1) p.x=x1+r; else if(i===2) p.z=z0-r; else p.z=z1+r;
  return m+r;
}
const _wl=V(0,0,0), _wi=new THREE.Matrix4();
/* penetració amb una fulla i, si push, desplaçament per sortir-ne */
function walkDoor(d,p,y,h,push){
  const {l,b}=d, open=leafOpen(l), piv=l.piv;
  if(d.shut ? open||l.cur>0.02 : open&&l.cur<0.97) return 0;   // mentre s'obre no fa nosa
  piv.updateWorldMatrix(true,false); const e=piv.matrixWorld.elements;
  if(Math.abs(e[12]-p.x)>3||Math.abs(e[14]-p.z)>3||e[13]+b.min.y>y+h||e[13]+b.max.y<y+WALK_STEP) return 0;
  _wl.set(p.x,e[13],p.z).applyMatrix4(_wi.copy(piv.matrixWorld).invert()); const q={x:_wl.x,z:_wl.z}, k=walkPush(q,b.min.x,b.max.x,b.min.z,b.max.z,WALK_R);
  if(k&&push){ _wl.x=q.x; _wl.z=q.z; _wl.applyMatrix4(piv.matrixWorld); p.x=_wl.x; p.z=_wl.z; }
  return k;
}
const LIFT_WALLS=[[0.4,0.455,2.80,4.75],[1.845,1.9,2.80,4.75],[0.4,1.9,4.695,4.75],[0.4,0.75,2.83,2.87],[1.65,1.9,2.83,2.87]];
/* porta més baixa que els ulls (les dels jardins) a menys d'1,3 m i de cara: la mira hi passa per sobre */
function walkLowDoor(){
  const W=WALK, a=FLIGHT.angles.y;
  for(const d of walkDoors(W.pos.x,W.pos.y,W.pos.z)) if(d.l.key.startsWith('tan:')){
    d.b.getCenter(_wl).applyMatrix4(d.l.piv.matrixWorld); const x=_wl.x-W.pos.x, z=_wl.z-W.pos.z, r=Math.hypot(x,z);
    if(r<1.3&&-x*Math.sin(a)-z*Math.cos(a)>0.5*r) return {leaf:d.l,dist:r}; }
  return null;
}
/* resol les col·lisions del cos a p (peus a y, alçada h). Retorna la penetració que no s'ha pogut desfer */
const walkDoors=(x,y,z)=>WALK.doors.filter(d=>Math.abs(d.x-x)<2.5&&Math.abs(d.z-z)<2.5&&(d.y===null||d.y<y+2&&d.y>y-2.6));   // les que hi ha a prop
function walkSolve(p,y,h,doors=walkDoors(p.x,y,p.z)){
  let worst=0;
  for(let it=0;it<6;it++){
    worst=0; const hit=k=>{ if(k>worst) worst=k; };
    for(const list of [walkNear(p.x,p.z),WALK.big]) for(const b of list) if(b.y1>y+WALK_STEP&&b.y0<y+h) hit(walkPush(p,b.x0,b.x1,b.z0,b.z1,WALK_R));
    if(LIFT.cab&&LIFT.y+2.3>y+WALK_STEP&&LIFT.y<y+h) for(const w of LIFT_WALLS) hit(walkPush(p,...w,WALK_R));
    for(const d of doors) if(!WALK.ghost.has(d)) hit(walkDoor(d,p,y,h,true));
    if(worst<0.002) return 0;
  }
  return worst;
}
/* cota del terra sota p, fins a un esglaó per sobre dels peus */
function walkGround(x,z,y){
  const r=0.11, top=y+WALK_STEP; let g=-Infinity;
  for(const list of [walkNear(x,z),WALK.big]) for(const b of list) if(b.y1<=top&&b.y1>g&&x+r>b.x0&&x-r<b.x1&&z+r>b.z0&&z-r<b.z1) g=b.y1;
  const R=WALK_SITE.ramp; if(x>R.x0-0.1&&x<R.x1+0.1&&z>R.z0&&z<R.z1){ const s=R.y0+(R.y1-R.y0)*(z-R.z0)/(R.z1-R.z0); if(s<=top&&s>g) g=s; }
  if(LIFT.cab&&x>0.4&&x<1.9&&z>2.74&&z<4.75&&LIFT.y<=top&&LIFT.y>g) g=LIFT.y;
  return g;
}
/* un pas de (dx, dz) metres */
function walkMove(dx,dz){
  const W=WALK, h=W.low>0.5?W.HC:W.H, n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/0.08)), near=walkDoors(W.pos.x,W.pos.y,W.pos.z);
  /* una porta que s'ha mogut a sobre de qui passeja no l'empeny ni l'atrapa: no compta fins que se'n separa */
  W.ghost.clear(); for(const d of near) if(walkDoor(d,{x:W.pos.x,z:W.pos.z},W.pos.y,h,false)>0.05) W.ghost.add(d);
  for(let i=0;i<n;i++){
    const ox=W.pos.x, oz=W.pos.z, A=WALK_SITE.area;
    const p={x:THREE.MathUtils.clamp(ox+dx/n,A.x0,A.x1),z:THREE.MathUtils.clamp(oz+dz/n,A.z0,A.z1)};
    if(walkSolve(p,W.pos.y,h,near)>0.03){ W.vel.set(0,0,0); break; }   // racó sense sortida: es queda on era
    W.pos.x=p.x; W.pos.z=p.z;
    const g=walkGround(p.x,p.z,W.pos.y); if(g>W.pos.y) W.pos.y=g;
  }
}
const walkFloor=(y=WALK.pos.y)=>THREE.MathUtils.clamp(Math.floor((y+0.6)/3),-1,ROOF);

/* ---------- moviment ---------- */
function walkCarry(dy,dt){ WALK.pos.y+=dy; WALK.eyeY+=dy; walkCamera(); walkHud(dt); }   // l'ascensor s'endú qui hi va
function walkCamera(){
  /* balanceig del pas: el cap baixa a cada petjada i es decanta cap a la cama de suport */
  const W=WALK, z=camera.fov/66, a=W.amp*z, s=Math.sin(W.phase), yaw=FLIGHT.angles.y, sx=s*0.026*a;
  camera.position.set(W.pos.x+Math.cos(yaw)*sx, W.eyeY-(1-Math.abs(Math.cos(W.phase)))*0.055*a, W.pos.z-Math.sin(yaw)*sx);
  FLIGHT.angles.z=-s*0.0055*a; camera.quaternion.setFromEuler(FLIGHT.angles);
}
/* avança dt segons; side i fwd: −1…1; retorna si cal continuar */
function walkTick(dt,side,fwd,down,run){
  const W=WALK, yaw=FLIGHT.angles.y, L=Math.max(1,Math.hypot(side,fwd));
  /* ajupir-se; per aixecar-se cal que hi hagi prou alçada */
  let low=down?1:0; if(!low&&W.low>0.5){ const p={x:W.pos.x,z:W.pos.z}; if(walkSolve(p,W.pos.y,W.H)>0||Math.hypot(p.x-W.pos.x,p.z-W.pos.z)>0.02) low=1; }
  W.low+=(low-W.low)*Math.min(1,dt*9); if(Math.abs(low-W.low)<0.004) W.low=low;
  const v=(low?W.slow:run?W.run:W.v)/L, wx=(side*Math.cos(yaw)-fwd*Math.sin(yaw))*v, wz=(-side*Math.sin(yaw)-fwd*Math.cos(yaw))*v, k=1-Math.exp(-dt*11);
  W.vel.x+=(wx-W.vel.x)*k; W.vel.z+=(wz-W.vel.z)*k;
  const ox=W.pos.x, oz=W.pos.z, oy=W.pos.y; let sp=Math.hypot(W.vel.x,W.vel.z);
  if(sp<0.02&&!side&&!fwd){ W.vel.set(0,0,0); sp=0; } else walkMove(W.vel.x*dt,W.vel.z*dt);
  /* gravetat */
  const g=walkGround(W.pos.x,W.pos.z,W.pos.y);
  if(W.pos.y>g+0.001){ W.vy=W.pos.y-g<0.32&&W.vy===0 ? 0 : W.vy-9.8*dt; W.pos.y=W.vy===0?g:Math.max(g,W.pos.y+W.vy*dt); if(W.pos.y<=g) W.vy=0; if(W.pos.y<-12) walkPlace(); } else W.vy=0;
  /* pas: una petjada cada 0,72 m (1,05 m corrent), segons el que s'ha avançat de debò */
  const run1=THREE.MathUtils.clamp((sp-W.v)/(W.run-W.v),0,1), adv=Math.hypot(W.pos.x-ox,W.pos.z-oz), real=dt>0?adv/dt:0;
  W.phase=(W.phase+adv*Math.PI/(0.72+0.33*run1))%(Math.PI*2);
  const amp=S.reduced?0:Math.min(1,real/1.2)*(low?0.6:1+0.75*run1); W.amp+=(amp-W.amp)*Math.min(1,dt*7); if(W.amp<0.004&&!amp) W.amp=0;
  const eye=W.pos.y+W.eye+(W.eyeC-W.eye)*W.low; W.eyeY+=(eye-W.eyeY)*(1-Math.exp(-dt*(W.vy?40:13))); if(Math.abs(eye-W.eyeY)<0.0008) W.eyeY=eye;
  walkCamera();
  const busy=sp>0||W.amp>0||W.eyeY!==eye||W.vy!==0||W.low!==low||W.pos.y!==oy;
  if(busy) walkHud(dt);
  return busy;
}
function walkZoom(d){ const f=THREE.MathUtils.clamp(camera.fov*Math.exp(d),16,66); if(f===camera.fov) return; camera.fov=f; camera.updateProjectionMatrix(); invalidate(); }
/* tecles pròpies del passeig (retorna true si l'ha fet servir) */
function walkKey(e){
  if(LIFT.cab&&liftKey(e.key)) return true;
  if(e.code==='KeyV'){ const x=S.mode!=='transp'; if(x){ WALK.mode=S.mode; WALK.op=S.transp; S.transp=0.05; } else S.transp=WALK.op??S.transp; setMode(x?'transp':WALK.mode||'oberta',true); announce(x?'Visió ICT: es veu la instal·lació a través de les parets.':'Visió normal.'); flightUI(); return true; }
  return false;
}

/* ---------- entrada i sortida ---------- */
function walkPlace(){
  const W=WALK; W.pos.set(WALK_SITE.start[0],0,WALK_SITE.start[1]); W.vel.set(0,0,0); W.vy=0; W.low=0; W.amp=0; W.eyeY=W.eye;
  FLIGHT.angles.set(0.02,WALK_SITE.start[2],0); walkCamera();
}
function enableWalk(){
  if(!sceneReady) return;
  navPush(); if(FLIGHT.enabled) exitFlight();
  if(S.selected) select(null);
  S.layers.facana=S.layers.estructura=true; WALK.mode='oberta'; setMode('oberta',true);
  if(S.cut){ WALK.cut=true; S.cut=false; syncControls(); applyVisibility(); }   // cases: a peu, el terreny és sencer
  walkInit();
  if(!WALK.cover){ scene.add(WALK.cover=new THREE.Group()); WALK_SITE.cover?.(WALK.cover); }
  WALK.cover.visible=true;
  camera.fov=WALK.fov; camera.updateProjectionMatrix();
  FLIGHT.walk=WALK; walkPlace(); enableFlight(); walkPlace();
  WALK.done.clear(); $('#walkHUD').hidden=false; $('#btnWalk').setAttribute('aria-pressed','true'); walkHud(9); gfxShadowsDirty();
}
function walkExit(){                       // ho crida exitFlight()
  if(!FLIGHT.walk) return; FLIGHT.walk=null; if(WALK.op!==undefined&&S.mode==='transp') S.transp=WALK.op; WALK.op=undefined; FLIGHT.angles.z=0;
  camera.fov=42; camera.updateProjectionMatrix(); WALK.cover.visible=false;
  $('#walkHUD').hidden=true; $('#btnWalk').setAttribute('aria-pressed','false'); if(LIFT.cab) liftPadSync();
  if(WALK.cut){ WALK.cut=false; S.cut=true; syncControls(); applyVisibility(); }
}

/* ---------- on som i ruta de la instal·lació ---------- */
/* start: [x, z, gir]; area: límits; ramp: rampa de vehicles (y0 a z0, y1 a z1); own: col·lisions pròpies; riti: matriu dels registres
   principals; where: [planta, lloc]; route: parades del recorregut del senyal; way: camí si la parada és en una altra planta */
let WALK_SITE={
  start:[3.05,9.2,0], area:{x0:-27,x1:27,z0:-36,z1:20}, ramp:{...BLD.bas.ramp,y0:-3,y1:0}, riti:()=>new THREE.Matrix4(),
  own:()=>[walkBox(-0.46,-0.34,0,2.8,-4.75,-2.4),walkBox(3.34,3.46,0,2.8,-4.75,-2.4),   // RITI
    walkBox(3.5,5.5,-0.3,0,4.99,8.0)],                                                  // tapa de la rasa de la vorera
  cover(g){ const add=(w,h,d,x,y,z,m)=>{ const me=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m); me.position.set(x,y,z); g.add(me); };   // vidre trepitjable sobre la rasa oberta de la vorera
    add(1.94,0.03,2.98,4.5,-0.012,6.49,AM.glass); for(const x of [3.53,5.47]) add(0.05,0.035,2.98,x,-0.012,6.49,AM.frame); for(const z of [5.03,6.49,7.96]) add(1.94,0.035,0.05,4.5,-0.012,z,AM.frame); },
  where(){ const p=this.place(); return [p==='Carrer'?'Exterior':FLOORNAME(walkFloor()),p]; },
  place(){
  const {x,y,z}=WALK.pos, f=walkFloor(), inX=x>BLD.x0&&x<BLD.x1&&z>BLD.z0&&z<BLD.z1, S0=BLD.stair, core=x>-2.1&&x<2.1;
  if(liftRider()) return 'Ascensor';
  if(f>=0&&!inX) return x>BLD.bas.ramp.x0-0.4&&x<BLD.bas.ramp.x1+0.4&&z>-12&&z<5?'Rampa del garatge':f===0?'Carrer':'Balcó';
  if(x>S0.x0-0.1&&x<S0.x1&&z>S0.z0&&(f<ROOF)) return 'Escala';
  if(f===-1) return x>BLD.bas.ramp.x0?'Rampa del garatge':z<-2.1?'Aparcament':core?'Vestíbul d\'independència':z<-0.85?'Passadís dels trasters':'Traster';
  if(f===0){ const l=LOCS.find(l=>x>l.r[0]&&x<l.r[1]&&z>l.r[2]&&z<l.r[3]); if(l) return l.name;
    if(x<-2.1) return 'Oficines'; if(x>-0.4&&x<3.4&&z>-4.8&&z<-2.4) return 'RITI'; if(x>2.1&&z<-2.6) return 'Local de serveis'; return z<-2.4?'Passadís posterior':'Vestíbul d\'entrada'; }
  if(f===ROOF) return x>-0.34&&x<3.34&&z>-4.8&&z<-2.4?'RITS':x>-2.1&&x<0.3&&z>0&&z<4.8?'Caseta d\'escala':'Coberta';
  if(core) return 'Distribuïdor';
  const s=x<0?(z>-5?'A':'D'):(z>-5?'B':'C'), u=UNITS.find(u=>u.f===f&&u.s===s); if(!u) return 'Terrassa comunitària';
  const ax=XS(u)*x, az=mz(u,z), r=llumsOf(u.nd||0).find(e=>e.r.some(([a,b,c,d])=>ax>=a&&ax<b&&az>=c&&az<d));
  return `Habitatge ${s}${r?' · '+r.name:''}`;
},
  /* recorregut del senyal: cada parada es marca quan s'hi arriba i, si té porta o tapa, s'obre */
  route(){ const u=UNITS.find(u=>u.f===1&&u.s==='A')||UNITS[0], y=yb(u.f), r=u.id; return [
  {id:'arqueta', t:'Arqueta d\'entrada', p:[4.5,0,7]}, {id:'riti', t:'RITI', p:[1.5,0,-3.4], r:1.9},
  {id:`rs_${u.f}`, t:`Registre secundari (${FLOORNAME(u.f).toLowerCase()})`, p:[0.95,y,-4.3]}, {id:`rtr_${r}`, t:`Registre de terminació de xarxa (${r})`, p:[mx(u,-3.2),y,mz(u,-4.5)]},
  {id:`bat_fo_sala_${r}`, t:`Presa de fibra de la sala (${r})`, p:[mx(u,-3.36),y,mz(u,-1.0)]},
  {id:'rits', t:'RITS (coberta)', p:[1.5,yb(ROOF),-3.6], r:1.9}, {id:'torre', t:'Antenes', p:[-4.6,yb(ROOF),-3.5], r:2.6}]; }
};

let WROUTE=null;
function walkHud(dt){
  const W=WALK; if((W.hudT-=dt)>0) return; W.hudT=0.12; if(!FLIGHT.walk) return;
  WROUTE ||= WALK_SITE.route(); const put=(q,t)=>{ const e=$(q); if(e.textContent!==t) e.textContent=t; };
  put('#walkWhere',WALK_SITE.where().join(' · '));
  const near=s=>Math.abs(s.p[1]-W.pos.y)<1&&Math.hypot(s.p[0]-W.pos.x,s.p[2]-W.pos.z)<(s.r||1.9), lid=s=>{ const k=EL[s.id]?.openOf||s.id; return LEAF_OF[k]?k:null; };
  for(const s of WROUTE) if(!W.done.has(s.id)&&near(s)&&(!lid(s)||isOpen(lid(s)))){ W.done.add(s.id); announce(`Ruta de la ICT: ${s.t}, vist.`); }
  /* la parada següent és la primera pendent després de l'última vista; les que s'han saltat queden per al final */
  const last=WROUTE.reduce((a,s,k)=>W.done.has(s.id)?k:a,-1), next=WROUTE.findIndex((s,k)=>k>last&&!W.done.has(s.id));
  const i=next>=0?next:WROUTE.findIndex(s=>!W.done.has(s.id)), n=WROUTE.length, A=$('#walkArrow');
  put('#walkCount',`${W.done.size}/${n}`);
  if(i<0){ put('#walkNext','Ruta completa: has seguit tota la instal·lació.'); A.hidden=true; }
  else { const s=WROUTE[i], dx=s.p[0]-W.pos.x, dz=s.p[2]-W.pos.z, df=Math.round((s.p[1]-W.pos.y)/3), here=near(s), way=here?null:WALK_SITE.way?.(s);
    put('#walkNext',`${s.t} · ${here?(EL[s.id].layer==='recintes'&&s.id!=='arqueta'?'obre la porta':'obre la tapa')+' (E)':way?way[2]:df?`${df>0?'puja':'baixa'} ${Math.abs(df)} ${Math.abs(df)===1?'planta':'plantes'}`:Math.round(Math.hypot(dx,dz))+' m'}`);
    A.hidden=here; const [ax,az]=way?[way[0]-W.pos.x,way[1]-W.pos.z]:[dx,dz], v=df&&!way; A.textContent=v?(df>0?'▲':'▼'):'↑'; A.style.transform=v?'':`rotate(${(Math.atan2(ax,-az)+FLIGHT.angles.y).toFixed(2)}rad)`; }
  if(LIFT.cab&&$('#liftPad').hidden===liftRider()) liftPadSync();
}

/* ---------- interfície ---------- */
(()=>{
  const d=document.createElement('div'); d.id='walkHUD'; d.className='ov'; d.hidden=true; d.setAttribute('role','region'); d.setAttribute('aria-label','Passeig a peu');
  d.innerHTML=`<b id="walkWhere"></b><p title="Ruta de la instal·lació"><span id="walkCount"></span><span id="walkArrow" aria-hidden="true">↑</span><span id="walkNext"></span></p>`;
  /* pantalles tàctils: creueta per caminar; amb un altre dit s'arrossega per mirar */
  const p=document.createElement('div'); p.id='walkPad'; p.className='ov'; p.setAttribute('role','group'); p.setAttribute('aria-label','Caminar');
  p.innerHTML=[['KeyW','▲','Endavant'],['KeyA','◀','Esquerra'],['ShiftLeft','»','Córrer'],['KeyD','▶','Dreta'],['KeyS','▼','Enrere']].map(([k,t,n])=>`<button data-key="${k}" aria-label="${n}">${t}</button>`).join('');
  const off=e=>{ const k=e.target.closest('[data-key]')?.dataset.key; if(k) FLIGHT.keys.delete(k); };
  p.addEventListener('pointerdown',e=>{ const b=e.target.closest('[data-key]'); if(!b) return; e.preventDefault(); b.setPointerCapture(e.pointerId); if(!FLIGHT.source) startFlight('drag'); FLIGHT.keys.add(b.dataset.key); requestFrame(); });
  for(const t of ['pointerup','pointercancel','lostpointercapture']) p.addEventListener(t,off);
  p.addEventListener('contextmenu',e=>e.preventDefault());
  $('#view3d').append(d,p);
  $('#btnWalk').onclick=()=>{ if(FLIGHT.walk){ exitFlight(); setPanel('views',false); $('#btnViews').focus(); } else enableWalk(); };
})();
