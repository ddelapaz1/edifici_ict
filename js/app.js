/* =====================================================================
   APLICACIÓ: escena, geometria procedimental i connexions
   ===================================================================== */
'use strict';
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const V = (x,y,z) => new THREE.Vector3(x,y,z);
const yb = f => 3*f;
const DYR = yb(ROOF)-15;   // desplaçament de la coberta (RITS i antenes) respecte de l'edifici de quatre plantes, amb què es van dibuixar

/* ---------- Estat de la interfície ---------- */
const S0 = () => ({learn:'free', mode:'oberta', floor:CFG.floor0, unitSide:CFG.side0, layers:{facana:true,estructura:true,recintes:true,registres:true,canalitzacions:true,xarxes:true,punts:true,equips:true,etiquetes:true},
  svc:'all', colorBy:'real', allLabels:false, tubesSee:true, openRec:false, openReg:false, sat:true, transp:0.15,
  reduced: window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches, lowq:false,
  selected:null, hover:null, related:new Set(), openOv:new Map(), leaf:new Map(), openCanal:new Set(),
  cut:true, hour:10.5, signal:false, cap:'A', ritsLook:'real', ritsLight:false, ritsRoof:false, ritsFront:false, ritsCut:false, ritsXray:false, ritsHl:null});
let S = S0();
function curUnit(){ return CFG.unitFloors.includes(S.floor) ? `${S.floor}${S.unitSide}` : null; }

/* ---------- Registre de geometria ---------- */
const G = {meshes:[], byEl:{}, pick:[], cables:{}, arch:[], refs:[], refLabels:[], lids:[]};
let renderer=null, scene, camera, controls, sceneReady=false, pendingView=null;

/* materials compartits d'arquitectura (es creen a archMats(), building.js) */
const AM = {};
/* textures de patró per tecnologia (pista no cromàtica) */
const TEX = {};
function makeTex(kind){
  const c=document.createElement('canvas'); c.width=64; c.height=16; const g=c.getContext('2d');
  g.fillStyle='#fff'; g.fillRect(0,0,64,16);
  if(kind==='fo'){ g.fillStyle='#9a9a9a'; g.fillRect(28,0,8,16); }
  if(kind==='pt'){ g.strokeStyle='#8a8a8a'; g.lineWidth=5; for(let x=-16;x<80;x+=16){g.beginPath();g.moveTo(x,0);g.lineTo(x+16,16);g.stroke();} }
  const t=new THREE.CanvasTexture(c); t.wrapS=t.wrapT=THREE.RepeatWrapping; return t;
}
function ud(mesh, o){ mesh.userData = Object.assign({}, o); return mesh; }

/* element ICT: crea material propi (per poder ressaltar-lo) */
/* contenidor on es creen les malles (null: l'escena). El model de cases construeix el RITS i els habitatges dins de
   grups girats i desplaçats: el codi de cada peça fa servir les seves coordenades de sempre. */
let ROOT=null;
function withRoot(r, f){ const p=ROOT; ROOT=r; try{ return f(); } finally{ ROOT=p; } }
function ictMesh(geo, color, elId, o={}){
  const e=EL[elId]; if(!e) throw new Error('Element desconegut '+elId);
  const opacity = o.opacity ?? 1;
  let mat;
  if(o.std) mat=new THREE.MeshStandardMaterial(Object.assign({color, envMapIntensity:0.75}, o.std, {transparent: opacity<1, opacity, depthWrite: opacity>=1}));
  else mat=new THREE.MeshStandardMaterial({color, roughness:0.55, metalness:0, transparent: opacity<1, opacity, depthWrite: opacity>=1, map:o.map||null});
  const m=new THREE.Mesh(geo,mat);
  ud(m, Object.assign({kind:'ict', el:elId, base:color, baseOp:opacity}, o)); delete m.userData.map; delete m.userData.parent; if(o.std) m.userData.std=true;
  /* ombra pròpia (cs): tot el que és opac; gfxSunFrame() l'activa només si la peça es pot distingir al mapa d'ombres */
  m.userData.cs=m.castShadow=opacity>=1 && !o.decal && !o.didOnly; m.receiveShadow=true;
  (o.parent||ROOT||scene).add(m); G.meshes.push(m); (G.byEl[elId] ||= []).push(m); if(SCOPE) SCOPE.meshes.push(m);
  if(o.lidOf) G.lids.push(m);
  return m;
}
let ictN=0;
function iBox(elId,w,h,d,x,y,z,color,o={}){
  const e=0.0006*(1+(ictN++%5));
  const m=ictMesh(new THREE.BoxGeometry(w+2*e,h+2*e,d+2*e),color,elId,o); m.position.set(x,y,z);
  if(o.pick!==false){
    const pw=Math.max(w,0.26), ph=Math.max(h,0.26), pd=Math.max(d,0.2);
    if(pw>w||ph>h||pd>d){ addProxy(m,new THREE.BoxGeometry(pw,ph,pd)); } else G.pick.push(m);
  }
  return m;
}
const proxyMat = new THREE.MeshBasicMaterial({visible:false});
/* Els accessoris es defineixen a les coordenades de l'escena de muntatge. */
function attachAccessory(parent, child){
  if(parent.userData.sharedGeometry){ child.matrix.copy(parent.matrix).invert(); child.matrixAutoUpdate=false; }
  parent.add(child);
}
function addProxy(parent, geo){ const p=new THREE.Mesh(geo,proxyMat); p.userData={proxy:true}; attachAccessory(parent,p); G.pick.push(p); return p; }

/* ---------- dimensions físiques dels cables ----------
   d: diàmetre exterior; rb: radi mínim de curvatura (metres). Three.js rep RADIS: r = d/2.
   Referències consultades (fitxes del fabricant o del distribuïdor):
   rg6      coaxial RG-6 Televes T100 (2126xx / T100plus 2141xx): Ø6,6 mm, radi mínim 33 mm.
   foAcom   escomesa interior ICT de 2 fibres G.657A2, LSZH (holgada, aramida): Ø3,8 ± 0,2 mm, radi mínim 18 mm.
   foDist   distribució interior de 48 fibres G.657A2, 6 tubs × 8 (p. ex. Gescable 48 FO, Ikusi CFH-048): Ø8,0 mm;
            radi adoptat 10 × Ø (estàtic). 48 fibres: capacitat coherent amb el panell de sortida de 48 SC (CTO_FO).
   foAlim   cable d'operador interior/exterior 24 FO (Optronics OPCFOIE09, Ø7,9 mm): radi d'instal·lació 160 mm.
   foPatch  latiguillo SC/APC simplex G.657A2 Ø2,0 mm, radi 15 mm.
   pt50     mànega 50 × 2 × 0,5 mm F/UTP Cat 3 LSZH (Keynet 512D505BLP): Ø14,4 mm; radi adoptat 10 × Ø.
   ptAlim   mànega de l'operador (100 parells, representativa): Ø18 mm; radi 10 × Ø.
   pt2      escomesa interior de 2 parells 0,51 mm LSZH (SXA2, General Cable CABICTEL): Ø4 mm representatiu; radi 5 × Ø.
   pair     parell extret de la mànega: dos conductors de Ø0,9 mm (coure 0,5 mm + aïllament) trenats.
   cat6     U/UTP Cat 6 Televes DK6000 (2123, 219910): Ø6,2 ± 0,2 mm; radi 4 × Ø (instal·lat).
   catPatch latiguillo U/UTP Cat 6 (Televes 2090xx, representatiu): Ø5,5 mm; radi 4 × Ø. */
const CBL={
  rg6:{d:0.0066, rb:0.033}, foAcom:{d:0.0038, rb:0.018}, foDist:{d:0.008, rb:0.08}, foAlim:{d:0.0079, rb:0.16},
  foPatch:{d:0.002, rb:0.015}, pt50:{d:0.0144, rb:0.144}, ptAlim:{d:0.018, rb:0.18}, pt2:{d:0.004, rb:0.02},
  pair:{d:0.0018, rb:0.01, cond:0.0009}, cat6:{d:0.0062, rb:0.025}, catPatch:{d:0.0055, rb:0.022}
};
/* tipus de cable de cada tram (per la clau); els coaxials sempre RG-6 */
const CBL_KEY=[[/^xd_pt/,'pt50'],[/^xal_pt/,'ptAlim'],[/^xs_pt/,'pt2'],[/^xi_dat/,'cat6'],[/^(patch_(pau|rtr|eth|ret)|pc_patch)/,'catPatch'],
  [/^xd_fo/,'foDist'],[/^xal_fo/,'foAlim'],[/^(xs_fo|xi_fo)/,'foAcom'],[/^(patch_fo|pi_fo_l)/,'foPatch']];
/* l'edifici configurable: mànega de parells i cable de fibra segons els PAU (Ø de 25, 75 i 100 parells i de 96 fibres, aproximats;
   radi 10 × Ø) i, amb la fibra en estrella, un cable d'escomesa per habitatge a la vertical */
if(MODEL==='edifici'){
  const d={25:0.0108, 50:0.0144, 75:0.017, 100:0.0195}[CONF.pt]; CBL.pt50={d, rb:d*10};
  if(CONF.fib===96) CBL.foDist={d:0.010, rb:0.10};
  if(CONF.star) CBL_KEY.unshift([/^xd_fo/,'foAcom']);
}
function cableKind(key,tech){ for(const [re,k] of CBL_KEY) if(re.test(key)) return k; if(tech==='coax') return 'rg6'; throw new Error('Tipus de cable desconegut: '+key); }

/* arc de circumferència 3D: centre c, a = vector del centre a l'inici, b = tangent inicial (|a| = |b| = radi) */
class Arc3 extends THREE.Curve{
  constructor(c,a,b,ang){ super(); this.c=c; this.a=a; this.b=b; this.ang=ang; }
  getPoint(t,o=new THREE.Vector3()){ const th=this.ang*t; return o.copy(this.c).addScaledVector(this.a,Math.cos(th)).addScaledVector(this.b,Math.sin(th)); }
  getTangent(t,o=new THREE.Vector3()){ const th=this.ang*t; return o.copy(this.a).multiplyScalar(-Math.sin(th)).addScaledVector(this.b,Math.cos(th)).normalize(); }
  getLength(){ return this.a.length()*this.ang; }
}
const BEND=[];   // cantonades on el radi mínim no hi cap (validació: __ICT.BEND)
/* corba amb cantonades arrodonides a partir d'una polilínia.
   Sense radi: cantonada Bézier quadràtica retallada a cr (tubs i camins antics).
   Amb radi (argument R o propietat p.R del punt): arc tangent de radi R, és a dir, radi de curvatura real.
   Cada cantonada pot fer servir la meitat de cada tram (tot el tram si l'altre extrem és un extrem del camí);
   si no hi cap, el radi es redueix i, si queda per sota del mínim (tag.rb), es registra a BEND. */
function polyCurve(pts, cr=0.12, R, tag){
  if(R || pts.some(p=>p.R)) pts=pts.filter((B,i)=>{ if(i===0||i===pts.length-1) return true;      // punts alineats o repetits: no limiten el tram
    const a=B.clone().sub(pts[i-1]), c=pts[i+1].clone().sub(B); return a.length()>1e-6 && c.length()>1e-6 && a.angleTo(c)>2e-3; });
  const path=new THREE.CurvePath(); let prev=pts[0].clone(); const n=pts.length;
  for(let i=1;i<n;i++){
    const B=pts[i];
    if(i<n-1){
      const A=pts[i-1], C=pts[i+1];
      const la=B.distanceTo(A), lc=B.distanceTo(C), Rc=B.R ?? R;
      if(Rc){
        if(la<1e-6||lc<1e-6) continue;
        const u1=B.clone().sub(A).divideScalar(la), u2=C.clone().sub(B).divideScalar(lc), phi=Math.acos(THREE.MathUtils.clamp(u1.dot(u2),-1,1));
        if(phi<2e-3) continue;                                   // punt alineat: el tram continua recte
        const av=Math.min(i===1?la:la/2, i===n-2?lc:lc/2), tn=Math.tan(Math.min(phi,3.13)/2);
        let t=Rc*tn; if(t>av) t=av; const Re=t/tn;
        if(tag && Re<tag.rb*0.98) BEND.push({key:tag.key, i, R:+Re.toFixed(4), rb:tag.rb, at:B.toArray().map(v=>+v.toFixed(3))});
        const p1=B.clone().addScaledVector(u1,-t), nrm=u2.clone().addScaledVector(u1,-u1.dot(u2)).normalize();
        if(prev.distanceTo(p1)>1e-5) path.add(new THREE.LineCurve3(prev.clone(),p1));
        path.add(new Arc3(p1.clone().addScaledVector(nrm,Re), nrm.multiplyScalar(-Re), u1.clone().multiplyScalar(Re), phi));
        prev=B.clone().addScaledVector(u2,t); continue;
      }
      const la2=la, lc2=lc;
      const r=Math.min(cr, la2/2.2, lc2/2.2);
      const p1=B.clone().add(A.clone().sub(B).normalize().multiplyScalar(r));
      const p2=B.clone().add(C.clone().sub(B).normalize().multiplyScalar(r));
      if(prev.distanceTo(p1)>1e-4) path.add(new THREE.LineCurve3(prev.clone(),p1));
      if(r>1e-4) path.add(new THREE.QuadraticBezierCurve3(p1,B.clone(),p2)); prev=p2;
    } else if(prev.distanceTo(B)>1e-5) path.add(new THREE.LineCurve3(prev.clone(),B.clone()));
  }
  return path;
}
/* mostreig adaptatiu d'una corba: els trams rectes només als extrems i els arcs cada 7,5° (sense facetes visibles
   en corbes curtes i sense multiplicar anelles als trams llargs). Retorna punts, tangents i longitud acumulada. */
function pathSamples(path){
  const P=[], T=[], L=[]; let s=0;
  for(const c of path.curves){
    let n=1;
    if(c instanceof Arc3) n=Math.max(2,Math.ceil(c.ang/(Math.PI/24)));
    else if(c.isQuadraticBezierCurve3){ const a=c.v1.clone().sub(c.v0).normalize(), b=c.v2.clone().sub(c.v1).normalize(); n=Math.max(2,Math.ceil(Math.acos(THREE.MathUtils.clamp(a.dot(b),-1,1))/(Math.PI/24))+1); }
    for(let k=P.length?1:0;k<=n;k++){ const p=c.getPoint(k/n);
      if(P.length){ const d=p.distanceTo(P[P.length-1]); if(d<1e-7) continue; s+=d; }
      P.push(p); T.push(c.getTangent(k/n)); L.push(s); }
  }
  return {P,T,L};
}
/* cable solt (latiguillos): spline cúbic de curvatura contínua que passa pels punts, amb les tangents t0 i t1 als extrems
   (sentit de l'origen a la destinació). Sense trams rectes ni cantonades: cau i es corba com un cable real. El radi mínim
   es comprova igual que a polyCurve() (BEND). */
function softSamples(pts, t0, t1, tag){
  const n=pts.length-1, h=[], M=[], a=[], b=[], c=[], d=[];
  for(let i=0;i<n;i++) h.push(pts[i+1].distanceTo(pts[i]));
  a[0]=0; b[0]=1; c[0]=0; d[0]=V(...t0).normalize(); a[n]=0; b[n]=1; c[n]=0; d[n]=V(...t1).normalize();
  for(let i=1;i<n;i++){ a[i]=h[i]; b[i]=2*(h[i-1]+h[i]); c[i]=h[i-1];
    d[i]=pts[i+1].clone().sub(pts[i]).multiplyScalar(3*h[i-1]/h[i]).addScaledVector(pts[i].clone().sub(pts[i-1]),3*h[i]/h[i-1]); }
  for(let i=1;i<=n;i++){ const w=a[i]/b[i-1]; b[i]-=w*c[i-1]; d[i].addScaledVector(d[i-1],-w); }      // sistema tridiagonal: tangents als punts
  M[n]=d[n].divideScalar(b[n]); for(let i=n-1;i>=0;i--) M[i]=d[i].addScaledVector(M[i+1],-c[i]).divideScalar(b[i]);
  const P=[], T=[], L=[]; let s=0, Rm=Infinity, at=null;
  for(let i=0;i<n;i++){ const H=h[i], N=Math.max(6,Math.ceil(H/0.006)), A=pts[i], B=pts[i+1], c1=M[i].clone().multiplyScalar(H), D=B.clone().sub(A),
      c2=D.clone().multiplyScalar(3).addScaledVector(M[i],-2*H).addScaledVector(M[i+1],-H), c3=D.clone().multiplyScalar(-2).addScaledVector(M[i],H).addScaledVector(M[i+1],H);
    for(let k=i?1:0;k<=N;k++){ const u=k/N, p=A.clone().addScaledVector(c1,u).addScaledVector(c2,u*u).addScaledVector(c3,u*u*u),
        v=c1.clone().addScaledVector(c2,2*u).addScaledVector(c3,3*u*u), q=c2.clone().multiplyScalar(2).addScaledVector(c3,6*u), R=v.length()**3/Math.max(1e-12,v.clone().cross(q).length());
      if(R<Rm){ Rm=R; at=p; }
      if(P.length) s+=p.distanceTo(P[P.length-1]); P.push(p); T.push(v.normalize()); L.push(s); } }
  if(tag && Rm<tag.rb*0.98) BEND.push({key:tag.key, R:+Rm.toFixed(4), rb:tag.rb, at:at.toArray().map(v=>+v.toFixed(3))});
  return {P,T,L};
}
/* tros d'un mostreig entre les longituds s0 i s1 (talls de la mànega a la finestra del sangrat) */
function sliceSamples(S,s0,s1){
  const P=[],T=[],L=[], at=s=>{ let i=1; while(i<S.L.length-1 && S.L[i]<s) i++; const u=(s-S.L[i-1])/Math.max(1e-9,S.L[i]-S.L[i-1]);
    return [S.P[i-1].clone().lerp(S.P[i],THREE.MathUtils.clamp(u,0,1)), S.T[i-1].clone().lerp(S.T[i],THREE.MathUtils.clamp(u,0,1)).normalize()]; };
  const add=([p,t],s)=>{ P.push(p); T.push(t); L.push(s); };
  add(at(s0),s0); for(let i=0;i<S.L.length;i++) if(S.L[i]>s0+1e-6 && S.L[i]<s1-1e-6) add([S.P[i].clone(),S.T[i].clone()],S.L[i]); add(at(s1),s1);
  return {P,T,L};
}
/* tub escombrat al llarg d'un mostreig amb marcs de transport paral·lel (sense girs bruscos de la secció).
   a0–a1: obertura angular (per a la coberta oberta de la finestra del sangrat); off(i,j): desplaçament opcional. */
/* cap: tapa els dos extrems amb un disc (cables massissos: si no, es veuen buits per dins). Només amb el perímetre sencer. */
function sweepGeo(S, r, radial=8, a0=0, a1=Math.PI*2, upRef, cap=false){
  const n=S.P.length, cols=radial+1, cv = cap && a1-a0>=Math.PI*2-1e-6 ? 2*(cols+1) : 0, nv=n*cols+cv;
  const pos=new Float32Array(nv*3), nor=new Float32Array(nv*3), uv=new Float32Array(nv*2), idx=[];
  const T0=S.T[0]; let N=(upRef||(Math.abs(T0.y)<0.9?V(0,1,0):V(1,0,0))).clone(); N.addScaledVector(T0,-N.dot(T0)).normalize();
  const B=new THREE.Vector3(), d=new THREE.Vector3(), ax=new THREE.Vector3();
  for(let i=0;i<n;i++){
    const T=S.T[i];
    if(i>0){ ax.crossVectors(S.T[i-1],T); const sl=ax.length(); if(sl>1e-9) N.applyAxisAngle(ax.divideScalar(sl),Math.atan2(sl,S.T[i-1].dot(T))); N.addScaledVector(T,-N.dot(T)).normalize(); }
    B.crossVectors(T,N);
    for(let j=0;j<=radial;j++){ const a=a0+(a1-a0)*j/radial, k=(i*cols+j);
      d.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(B,Math.sin(a));
      pos[k*3]=S.P[i].x+d.x*r; pos[k*3+1]=S.P[i].y+d.y*r; pos[k*3+2]=S.P[i].z+d.z*r;
      nor[k*3]=d.x; nor[k*3+1]=d.y; nor[k*3+2]=d.z; uv[k*2]=S.L[i]*3; uv[k*2+1]=j/radial; }
  }
  /* cares cap enfora (ordre antihorari vist des de fora): amb l'ordre invers es veia la paret interior i el cable semblava buit */
  for(let i=0;i<n-1;i++) for(let j=0;j<radial;j++){ const a=i*cols+j, b=a+cols; idx.push(a,a+1,b, a+1,b+1,b); }
  if(cv) for(const [i,s] of [[0,-1],[n-1,1]]){                    // tapes: centre + còpia de l'anell amb normal axial (±T)
    const c=n*cols+(s>0?cols+1:0), T=S.T[i];
    for(let j=0;j<=cols;j++){ const k=c+j, src=j?((i*cols+j-1)*3):null;
      if(j){ pos[k*3]=pos[src]; pos[k*3+1]=pos[src+1]; pos[k*3+2]=pos[src+2]; } else { pos[k*3]=S.P[i].x; pos[k*3+1]=S.P[i].y; pos[k*3+2]=S.P[i].z; }
      nor[k*3]=T.x*s; nor[k*3+1]=T.y*s; nor[k*3+2]=T.z*s; }
    for(let j=1;j<cols;j++) s>0 ? idx.push(c,c+j,c+j+1) : idx.push(c,c+j+1,c+j); }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(pos,3)); g.setAttribute('normal',new THREE.BufferAttribute(nor,3)); g.setAttribute('uv',new THREE.BufferAttribute(uv,2)); g.setIndex(idx);
  return g;
}
function polyLen(pts){ let L=0; for(let i=1;i<pts.length;i++) L+=pts[i].distanceTo(pts[i-1]); return L; }
function tubeGeo(pts, r, radial=8, cr, R, tag, cap){ return sweepGeo(pathSamples(polyCurve(pts, cr ?? Math.max(r*1.6,0.06), R, tag)), r, radial, 0, Math.PI*2, null, cap); }
/* punts: [x,y,z] o [x,y,z,R] (R: radi de corba propi d'aquella cantonada) */
const P = a => a.map(p => Array.isArray(p) ? (p.length>3 ? Object.assign(V(p[0],p[1],p[2]),{R:p[3]}) : V(p[0],p[1],p[2])) : p);
/* camí d'un tub desplaçat un vector constant v: si el tub i el cable fan servir el mateix radi R a les cantonades,
   la corba del cable és exactament la del tub traslladada, i per tant hi queda a dins (distància a l'eix = |v|). */
const inTube = (pts,v,R) => pts.map(p=>[p[0]+v[0],p[1]+v[1],p[2]+v[2],R]);
/* Punt de gir fora del tub, prolongant el tram recte que travessa la boca. */
function pastMouth(pts,length){
  const [a,b]=P(pts.slice(-2)); return b.clone().addScaledVector(b.clone().sub(a).normalize(),length);
}

/* cable: tram de xarxa amb dades de connexió. o.k: tipus de CBL (si no, per la clau); o.r i o.R ho sobreescriuen.
   o.soft:[t0,t1]: cable solt, amb softSamples(). La resta fan arcs: els punts amb radi propi (dins dels tubs) el respecten i
   les altres cantonades s'obren fins a SOFTK vegades el radi mínim, tant com permet la llargada dels trams (excepte els coaxials
   de dispersió, que van per carrils molt junts al registre secundari, i l'alimentació, que gira arran de les boques). */
const SOFTK=+(new URLSearchParams(location.search).get('softk')||2.5);
function cable(key, elId, pts, o){
  pts=P(pts); const e=EL[elId];
  const tram=o.tram||e.tram, tech=o.tech||e.tech, svc=o.svc||e.svc;
  const D=CBL[o.k||cableKind(key,tech)], r=o.r ?? D.d/2;
  const real=o.real ?? realColorFor(key,tech);
  const color = cableColor(tram,tech,real);
  const Sm=o.soft ? softSamples(pts, ...o.soft, {key, rb:D.rb}) : pathSamples(polyCurve(pts, 0, o.R ?? D.rb*(/^(xs_rtv|xal)_/.test(key)?1:SOFTK), {key, rb:D.rb}));
  const m=ictMesh(sweepGeo(Sm,r,o.radial ?? (tram==='usr'?12:8),0,Math.PI*2,null,true), color, elId, {cable:key,   // latiguillos: secció més rodona (es veuen de prop)
    tram, tech, svc, real, texMap:TEX[tech]||null, map: S.colorBy==='real' ? null : (TEX[tech]||null)});
  addProxy(m, sweepGeo(Sm, o.pr ?? Math.max(r*3,0.02), 4));   // tolerància de selecció (invisible), independent del gruix real
  G.cables[key]={key, el:elId, pts, mesh:m, from:o.from||null, to:o.to||null, via:o.via||null, sm:Sm, r};
  return m;
}
/* colors d'aspecte real: coaxial del cable de distribució 1 blanc i del 2 negre, fibra groga, parells trenats gris, mànega marfil */
const REAL={white:0xF4F3EF, black:0x1C1D1F, fo:0xF2C200, pt:0x9EA4AA, pt50:0xD6D0BC};   // mànega de 50 parells: coberta LSZH marfil
function realColorFor(key,tech){ if(tech==='fo') return REAL.fo; if(tech==='pt') return /^xd_pt/.test(key) ? REAL.pt50 : REAL.pt; return /^(xd|xs)_rtv_b_/.test(key) ? REAL.black : REAL.white; }
function cableColor(tram,tech,real){ if(S.colorBy==='real') return real ?? (tech==='fo'?REAL.fo:tech==='pt'?REAL.pt:REAL.white); return new THREE.Color(S.colorBy==='tech' ? TECHS[tech].color : TRAMS[tram].color).getHex(); }

/* tub de canalització (contenidor físic). o.mouth: boques que queden dins d'un registre o recinte (0: inici, 1: final,
   2: totes dues); s'hi dibuixa un collar més opac perquè es vegi on acaba el tub i per on en surt el cable */
function tube(elId, pts, r, o={}){
  pts=P(pts);
  const m=ictMesh(tubeGeo(pts,r,12,o.cr,o.R), o.color||0x9AA3AD, elId, Object.assign({canal:true, opacity:0.32, svc:o.svc||'all'}, o));
  m.renderOrder=2; G.pick.push(m);
  (G.tubes ||= []).push({el:elId, pts, r, cr:o.cr, R:o.R});
  tubeMouths(elId,pts,r,o);
  return m;
}
function tubeMouths(elId, pts, r, o){
  for(const e of (o.mouth===2?[0,1]:o.mouth===undefined?[]:[o.mouth])){
    const p=pts[e?pts.length-1:0], t=p.clone().sub(pts[e?pts.length-2:1]).normalize().multiplyScalar(e?1:-1);
    const g=new THREE.CylinderGeometry(r*1.04,r*1.04,0.008,16,1,true); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP,t));
    g.translate(p.x-t.x*0.004,p.y-t.y*0.004,p.z-t.z*0.004);
    const key=[elId,o.svc,o.tubeSvc,o.color].join('|'); if(o.branch) o=Object.assign({},o,{branch:undefined});
    ((MOUTHS[key] ||= {elId, o, root:ROOT, g:[]}).g).push([g,new THREE.Matrix4()]);
  }
}
/* collars de les boques: una sola malla per element i servei (es fusionen en acabar buildICT) */
const MOUTHS={};
function flushMouths(){
  for(const [k,{elId,o,root,g}] of Object.entries(MOUTHS)){
    const c=withRoot(root,()=>ictMesh(mergeParts(g), o.color||0x9AA3AD, elId, Object.assign({canal:true, svc:o.svc||'all'}, o, {opacity:0.75, mouth:undefined})));
    c.material.side=THREE.DoubleSide; c.renderOrder=2; delete MOUTHS[k];
  }
}
function iCyl(elId, r, h, x,y,z, color, axis='y', o={}){
  const g=new THREE.CylinderGeometry(r,r,h,14); if(axis==='x') g.rotateZ(Math.PI/2); if(axis==='z') g.rotateX(Math.PI/2);
  const m=ictMesh(g,color,elId,o); m.position.set(x,y,z);
  if(o.pick!==false){ if(r<0.08) addProxy(m, new THREE.BoxGeometry(axis==='x'?h:0.2, axis==='y'?h:0.2, axis==='z'?h:0.2)); else G.pick.push(m); }
  return m;
}
/* registre o caixa amb tapa frontal (cara +z) */
function regBox(elId, w,h,d, x,y,z, color, lidColor, dir=1){
  const t=0.025;
  iBox(elId,w,h,t,x,y,z-dir*(d/2-t/2),color);              // fons
  iBox(elId,t,h,d,x-w/2+t/2,y,z,color); iBox(elId,t,h,d,x+w/2-t/2,y,z,color);
  iBox(elId,w,t,d,x,y+h/2-t/2,z,color); iBox(elId,w,t,d,x,y-h/2+t/2,z,color);
  if(lidColor!==undefined) iBox(elId,w+0.02,h+0.02,0.03,x,y,z+dir*(d/2+0.012),lidColor,{lidOf:elId});
}

/* porta abatible: frontissa vertical a x=hx; side=+1 la fulla creix cap a +x */
function doorLeaf(elId,hx,w,y0,y1,z,color,side){
  const h=y1-y0, piv=new THREE.Group(); piv.position.set(hx,y0+h/2,z); (ROOT||scene).add(piv);
  const m=ictMesh(new THREE.BoxGeometry(w,h,0.05),color,elId,{door:true}); scene.remove(m); piv.add(m); m.position.set(side*w/2,0,0); G.pick.push(m);
  const hd=ictMesh(new THREE.BoxGeometry(0.04,0.32,0.05),0x4A5560,elId,{door:true}); scene.remove(hd); piv.add(hd); hd.position.set(side*(w-0.12),-0.05,0.05);
  for(const yy of [-h/2+0.06,h/2-0.06]){ const st=ictMesh(new THREE.BoxGeometry(w-0.08,0.03,0.01),0x8494A6,elId,{door:true}); scene.remove(st); piv.add(st); st.position.set(side*w/2,yy,0.03); }
  (G.doors ||= []).push({piv, of:elId, side, cur:0});
}
function doorPair(elId,x0,x1,y0,y1,z,color){ const w=(x1-x0)/2-0.01; doorLeaf(elId,x0,w,y0,y1,z,color,1); doorLeaf(elId,x1,w,y0,y1,z,color,-1); }
/* RITI i RITS (parets formen part de l'element recinte) */
function buildEnclosures(){
  const C=0xB9C7D6, LID=0x9FB0C2;
  // RITI
  iBox('riti',0.12,2.8,2.35,-0.4,1.4,-3.575,C); iBox('riti',0.12,2.8,2.35,3.4,1.4,-3.575,C);
  iBox('riti',3.92,0.3,0.14,1.5,2.65,-2.4,C);                    // llinda
  doorPair('riti',-0.34,3.34,0.02,2.5,-2.36,LID);                   // dues portes abatibles
  iBox('riti',3.6,0.05,0.3,1.45,2.0,-4.55,0x8C96A0); // safata de cables
  iBox('riti',3.6,0.12,0.03,1.45,2.06,-4.4,0x8C96A0,{pick:false});
}

/* ---------- punt d'interconnexió òptic: caixes terminals òptiques (CTO) murals ----------
   Tres CTO apilades dins del registre principal òptic: a dalt, la de l'edifici (panell de sortida, etiqueta blava);
   a sota, una per operador (repartidor d'entrada, etiqueta taronja). Com les reals, cada CTO té dues tapes:
   - esquerra (frontissa a baix, s'abat cap endavant): el cable multifibra entra pel premsaestopes i es fixa a la brida; els
     tubs passen a les safates d'empalmament, muntades a la tapa, on cada fibra es fusiona amb un pigtail. Els pigtails tornen
     al cos (beina negra), s'enrotllen al rodet i es connecten per darrere als adaptadors del panell divisori;
   - dreta (frontissa lateral): cara de connexió del panell, amb 48 adaptadors SC/APC femella (6 files × 8), on s'endollen els
     latiguillos. Surten per la ranura de la base i pugen pel canal de la dreta fins a la CTO de sortida.
   Coordenades locals de cada CTO: origen a la cantonada inferior esquerra del fons; x, y com l'escena i z cap enfora. */
const CTO_FO = (()=>{
  /* mides d'una CTO multioperador de 48 SC: 450 × 180 × 150 mm (compartiment d'empalmaments 300 mm + connexions 145 mm) */
  const x0=1.78, W=0.45, h=0.18, D=0.15, zb=-4.725, xp=0.305;
  const ops=[{y0:1.37, num:'598005', z:0.028}, {y0:1.08, num:'570074', z:0.054}];
  for(const o of ops) o.gland=[x0-0.022, o.y0+0.065, zb+o.z];
  const outY0=1.66, out=[x0+0.06, outY0+h+0.022, zb+0.040];
  /* graella del panell: files de dalt a baix i columnes de davant (1) cap al fons (8). Passos de 25,5 i 15,5 mm */
  const row=p=>Math.floor((p-1)/8), col=p=>(p-1)%8, py=p=>0.09+(2.5-row(p))*0.0255, pz=p=>0.072+(3.5-col(p))*0.0155;
  const mouth=xp+0.0047, mate=mouth-0.0127;   // boca de l'adaptador i pla d'acoblament
  return {x0, W, h, D, zb, xp, ops, outY0, out, row, col, py, pz, mouth, mate};
})();
/* línies d'alta: [operador, port del repartidor, índex de l'habitatge a UNITS]. Cada habitatge té 2 fibres al panell de sortida
   (ports 2i+1 i 2i+2; amb més de 23 habitatges, només un: FPU). El port de l'operador és a la mateixa columna que el de sortida, i així
   cada latiguillo va en un pla vertical propi i no se'n creua cap. */
const ctoLines = () => { if(MODEL==='cases') return [[0,3,1],[0,7,3],[1,1,0]]; if(CONF.N===16) return [[0,1,4],[0,5,10],[0,3,13],[1,1,0],[1,7,7]];
  /* altres mides: tres altes del primer operador i dues del segon, repartides per l'edifici i en columnes diferents */
  const L=[], used=new Set(), cols=[new Set(),new Set()], n=UNITS.length;
  for(const [op,k0,max] of [[0,0.3,3],[1,0,2]]) for(let j=0,c=0;j<n&&c<max;j++){ const ui=(Math.floor(k0*n)+j*(n>6?5:1))%n, p=(FPU*ui)%8+1;
    if(used.has(ui)||cols[op].has(p)) continue; used.add(ui); cols[op].add(p); L.push([op,p,ui]); c++; }
  return L; };
const CTOG={};   // grups de les CTO: out, op0, op1
let LASER_TEX=null;
function laserTex(){ return canvasTex(128,112,(g,w,hh)=>{ g.clearRect(0,0,w,hh);
  const tri=(p,c)=>{ g.fillStyle=c; g.beginPath(); g.moveTo(w/2,p); g.lineTo(w-p*1.1,hh-p*0.75); g.lineTo(p*1.1,hh-p*0.75); g.closePath(); g.fill(); };
  tri(2,'#1A1A1A'); tri(14,'#F2C200');
  g.strokeStyle='#1A1A1A'; g.fillStyle='#1A1A1A'; g.lineWidth=4; g.beginPath(); g.arc(w/2,hh*0.64,7,0,7); g.fill();
  for(let a=0;a<8;a++){ const t=a*Math.PI/4; g.beginPath(); g.moveTo(w/2+Math.cos(t)*11,hh*0.64+Math.sin(t)*11); g.lineTo(w/2+Math.cos(t)*(a===0?40:18),hh*0.64+Math.sin(t)*(a===0?0:18)); g.stroke(); } }); }
/* mostreig d'una Bézier cúbica (fibres i tubs solts) */
function bezS(p0,c0,c1,p1,n=10){ const c=new THREE.CubicBezierCurve3(...[p0,c0,c1,p1].map(p=>Array.isArray(p)?V(...p):p)), P=[],T=[],L=[]; let s=0;
  for(let i=0;i<=n;i++){ const p=c.getPoint(i/n); if(i) s+=p.distanceTo(P[i-1]); P.push(p); T.push(c.getTangent(i/n)); L.push(s); }
  return {P,T,L}; }
const _I4=new THREE.Matrix4(), at4=(x,y,z)=>new THREE.Matrix4().makeTranslation(x,y,z);
const pBox=(x0,x1,y0,y1,z0,z1,c)=>[new THREE.BoxGeometry(x1-x0,y1-y0,z1-z0),at4((x0+x1)/2,(y0+y1)/2,(z0+z1)/2),c];
const pFib=(S,r,c,k=5)=>[sweepGeo(S,r,k),_I4,c];
/* diverses peces de colors en una sola malla */
function partsMesh(el, parts, o={}){ const m=ictMesh(mergeParts(parts),0xFFFFFF,el,Object.assign({std:{roughness:0.6,metalness:0,vertexColors:true}},o)); if(o.pick) G.pick.push(m); return m; }
/* 48 adaptadors SC/APC (sense la tapa antipols, perquè es vegi la boca) en una sola geometria, compartida per les tres CTO */
let CTO_AD=null;
function ctoAdapters(){
  if(CTO_AD) return CTO_AD;
  const K=CTO_FO, q=scQuat(V(-1,0,0),UP), src=[], parts=[];
  if(MODELS.adSC?.scene) MODELS.adSC.scene.traverse(n=>{ if(n.isMesh && n.material.name!=='tapa') src.push([n.geometry,n.matrixWorld,n.material.color.getHex()]); });
  else { const B=(w,l,h,y,c)=>src.push([new THREE.BoxGeometry(w,l,h),at4(0,y,0),c]);   // reserva sense glTF
    B(0.0155,0.0032,0.011,0.0016,SC_GREEN); B(0.0127,0.0222,0.0097,0.0143,SC_GREEN); B(0.0092,0.0004,0.0076,-0.0001,0x10301A); B(0.0026,0.0006,0.0026,-0.0002,0xF1EEE4); }
  for(let p=1;p<=48;p++){ const M=new THREE.Matrix4().compose(V(K.mouth,K.py(p),K.pz(p)),q,V(1,1,1)); for(const [g,m,c] of src) parts.push([g,M.clone().multiply(m),c]); }
  return CTO_AD=mergeParts(parts);
}
/* panell divisori, amb els 48 forats on encaixen els adaptadors (s'hi veu a través de la boca) */
const CTO_HOLE=[0.0062,0.0047];   // mig alt (y) i mig ample (z): una mica menys que el cos de l'adaptador (12,7 × 9,7 mm)
function ctoPanel(x,t,c){ const K=CTO_FO, s=new THREE.Shape(), z1=K.D-0.0005, y1=K.h-t, [a,b]=CTO_HOLE;   // forma en (−z, y), extrudida cap a x
  s.moveTo(-z1,t); s.lineTo(-t,t); s.lineTo(-t,y1); s.lineTo(-z1,y1); s.closePath();
  for(let p=1;p<=48;p++){ const u=-K.pz(p), v=K.py(p), h=new THREE.Path(); h.moveTo(u-b,v-a); h.lineTo(u-b,v+a); h.lineTo(u+b,v+a); h.lineTo(u+b,v-a); h.closePath(); s.holes.push(h); }
  const g=new THREE.ExtrudeGeometry(s,{depth:t,bevelEnabled:false}); g.rotateY(Math.PI/2); return [g,at4(x,0,0),c]; }
/* cara de connexió del panell: número de cada port a sobre de l'adaptador (els forats, transparents) */
let CTO_NUM=null;
function ctoNumTex(){ const K=CTO_FO, H=0.172, Wd=0.138; return CTO_NUM ||= canvasTex(1104,1376,(g,w,h)=>{ g.fillStyle='#DDE1E4'; g.fillRect(0,0,w,h); g.fillStyle='#2A2D31'; g.font='700 46px Arial, sans-serif'; g.textAlign='center'; g.textBaseline='middle';
  for(let p=1;p<=48;p++) { const X=(0.003+Wd-K.pz(p))/Wd*w, Y=v=>(0.004+H-v)/H*h; g.fillText(String(p),X,Y(K.py(p)+0.0128)); g.clearRect(X-CTO_HOLE[1]/Wd*w,Y(K.py(p)+CTO_HOLE[0]),2*CTO_HOLE[1]/Wd*w,2*CTO_HOLE[0]/H*h); } }); }
/* taula d'identificació de la cara interior de la tapa lateral: número de port (groc) i destinació */
function ctoTableTex(cells){ return canvasTex(1000,1140,(g,w,h)=>{ g.fillStyle='#FFFFFF'; g.fillRect(0,0,w,h); g.textAlign='center'; g.textBaseline='middle';
  const cw=w/8, ch=h/6; for(let p=1;p<=48;p++){ const x=CTO_FO.col(p)*cw, y=CTO_FO.row(p)*ch;
    g.fillStyle='#F2D024'; g.fillRect(x,y,cw,58); g.strokeStyle='#4A4E52'; g.lineWidth=3; g.strokeRect(x,y,cw,ch);
    g.fillStyle='#1A1A1A'; g.font='700 42px Arial, sans-serif'; g.fillText(String(p),x+cw/2,y+31);
    const t=cells[p]; if(t){ g.font='600 40px Arial, sans-serif'; t.split('|').forEach((s,i,a)=>g.fillText(s,x+cw/2,y+58+(ch-58)*(i+0.5)/a.length,cw-10)); } } }); }
/* colors normalitzats de 12 fibres i dels tubs */
const FO12=[0x1E63C6,0xF07F14,0x2E9B3F,0x7A4A21,0x8A9097,0xF4F4F0,0xC62828,0x26282B,0xF2C200,0x7B3FA0,0xF08FB0,0x4FC3D9];
const PIGTAIL=0xEDE6CC, CTO_WRAP=0x1C1D1F;
/* safata d'empalmament (centre a l'origen, oberta cap a −z): fons, vora, rodet i, si open, 12 empalmaments amb protector */
function ctoTray(parts, cx, cy, z, open, o={}){
  const w=0.150, h=0.112, t=0.009, C=o.C??0xD5D9DB, C2=o.C2??0xC3C9CD, nf=o.n??12;
  const rr=(P,x,y,r)=>{ P.moveTo(-x+r,-y); P.lineTo(x-r,-y); P.quadraticCurveTo(x,-y,x,-y+r); P.lineTo(x,y-r); P.quadraticCurveTo(x,y,x-r,y); P.lineTo(-x+r,y); P.quadraticCurveTo(-x,y,-x,y-r); P.lineTo(-x,-y+r); P.quadraticCurveTo(-x,-y,-x+r,-y); return P; };
  const ex=(s,d)=>new THREE.ExtrudeGeometry(s,{depth:d,bevelEnabled:false,curveSegments:5});
  const rim=rr(new THREE.Shape(),w/2,h/2,0.022); rim.holes.push(rr(new THREE.Path(),w/2-0.0015,h/2-0.0015,0.0205));
  parts.push([ex(rr(new THREE.Shape(),w/2,h/2,0.022),0.0012),at4(cx,cy,z-0.0012),C],[ex(rim,t),at4(cx,cy,z-t),C]);
  if(!open) return;
  const B=(x0,x1,y0,y1,z0,z1,c)=>parts.push(pBox(cx+x0,cx+x1,cy+y0,cy+y1,z-z1,z-z0,c)), F=(S,r,c)=>{ for(const p of S.P) p.add(V(cx,cy,z)); parts.push(pFib(S,r,c)); };
  const sx=-0.024, cyl=new THREE.CylinderGeometry(0.025,0.025,0.006,28); cyl.rotateX(Math.PI/2); parts.push([cyl,at4(cx+sx,cy,z-0.004),C2]);
  for(let k=0;k<4;k++){ const a=Math.PI/4+k*Math.PI/2, g=new THREE.BoxGeometry(0.018,0.007,0.001); g.rotateZ(a); parts.push([g,at4(cx+sx+Math.cos(a)*0.030,cy+Math.sin(a)*0.030,z-0.0085),C]); }   // aletes que retenen les fibres
  for(let i=0;i<=12;i++) for(const x of [0.017,0.041]) B(x,x+0.007,-0.0228+i*0.0038-0.0005,-0.0228+i*0.0038+0.0005,0.001,0.006,C2);   // pinta de 12 posicions
  for(let i=0;i<nf;i++){ const v=-0.0209+i*0.0038, c=FO12[i], rr2=0.0275+0.0006*i, d=-0.0025-0.0003*i, g=new THREE.CylinderGeometry(0.0013,0.0013,0.036,8); g.rotateZ(Math.PI/2);
    parts.push([g,at4(cx+0.0325,cy+v,z-0.0035),0xE3EAEE]);                                                                        // protector termoretràctil
    const ring=new THREE.TorusGeometry(rr2,0.0003,4,40); parts.push([ring,at4(cx+sx,cy,z+d),c]);                                  // reserva de fibra al rodet
    F(bezS([sx,rr2,d],[sx+0.02,rr2,d],[-0.002,v,-0.0035],[0.0145,v,-0.0035],10),0.0003,c);                                       // fibra del cable
    F(bezS([0.0505,v,-0.0035],[0.078,v,-0.0035],[0.078,-0.0465,d],[0.026,-0.0465+0.0004*i,d],14),0.00045,PIGTAIL);                 // pigtail
    F(bezS([0.026,-0.0465+0.0004*i,d],[-0.01,-0.0465+0.0004*i,d],[-0.05,-0.0465+0.0003*i,d],[-0.073,-0.044+0.0004*i,-0.004],8),0.00045,PIGTAIL); }
}
/* k: nom del grup (out, op0, op1); o: {num, tag, cable:[punts locals del cable dins la caixa], cel: element del cable, n: ports
   amb pigtail, trays: nombre de safates, cells: destinació de cada port} */
function ctoBox(k, y0, o){
  const K=CTO_FO, {W,h,D,xp}=K, el='pi_fo', t=0.003, zp=D-0.003;
  const GREY=0xD3D8DC, DOOR=0xDDE2E5, HINGE=0xBCC3C9, ZAM=0xB4BBC1, DARK=0x2A2D31, Zf=V(0,0,1);
  const g=CTOG[k]=new THREE.Group(); g.position.set(K.x0,y0,K.zb); (ROOT||scene).add(g);
  const inner=f=>{ const n=G.meshes.length; f(); return G.meshes.slice(n); };
  const flex=[], xh=xp-0.0015;
  withRoot(g,()=>{
    /* caixa buida (fons i quatre costats) i panell divisori */
    partsMesh(el,[pBox(0,W,0,h,0,t,GREY),pBox(0,W,0,t,t,D-0.006,GREY),pBox(0,W,h-t,h,t,D-0.006,GREY),pBox(0,t,t,h-t,t,D-0.006,GREY),pBox(W-t,W,t,h-t,t,D-0.006,GREY),
      ctoPanel(xh,t,GREY)],{pick:true,cast:true}).userData.leafNear='cto:'+k+':e';
    /* ranura de sortida dels latiguillos, amb goma */
    partsMesh(el,[pBox(0.358,0.432,-0.0015,t+0.001,0.012,0.134,HINGE),pBox(0.363,0.427,-0.002,t+0.0015,0.016,0.130,DARK)]);
    /* premsaestopes: dos a l'esquerra (cables d'operador), un de petit i, a la CTO de sortida, un a dalt (cable de distribució) */
    const gland=(pos,dir,r=0.008)=>{ rHex(el,r+0.004,0.006,pos.clone().addScaledVector(dir,0.003),dir,0xC9CED2,'plastic'); rCyl(el,r,0.016,pos.clone().addScaledVector(dir,0.012),dir,DARK,'rubber',{r2:r*0.75}); };
    for(const z of [0.028,0.054]) gland(V(0,0.065,z),V(-1,0,0));
    gland(V(0,0.125,0.041),V(-1,0,0),0.006);
    if(o.top) gland(V(0.06,h,0.040),UP,o.gr||0.007);
  });
  /* ---- tapa esquerra: s'abat cap endavant amb les safates ---- */
  const door=(x,label,key,kind,open,f)=>{ const piv=new THREE.Group(); piv.position.set(x,0,zp); g.add(piv); const r={}; withRoot(piv,()=>f(r)); return {key:`cto:${k}:${key}`, of:el, needs:'rp_fo', label, piv, kind, base:0, open, shell:r.shell, inner:r.inner}; };
  const lock=(x,y,r)=>{ rCyl(el,r,0.005,V(x,y,0.005),Zf,ZAM,'zamak'); rCyl(el,r*0.5,0.006,V(x,y,0.006),Zf,DARK,'zamakDark',{seg:3}); };
  const LT=door(0,`CTO ${o.num}, safates d'empalmament`,'e','rotx',1.66,r=>{
    const hs=[]; for(let i=0;i<6;i++){ const cx=0.03+i*0.048; for(const yy of [h-0.003,0.003]) hs.push(pBox(cx-0.009,cx+0.009,yy-0.004,yy+0.004,0,0.006,HINGE)); }
    r.shell=rBox(el,0.001,xh,0.001,h-0.001,-0.003,0.003,DOOR,'plastic',{pick:true,cast:true}); partsMesh(el,hs);
    lock(0.028,h-0.03,0.009); lock(0.272,h-0.03,0.009);
    rPlane(el,0.12,0.036,V(0.138,h*0.33,0.004),Zf,textTex([o.num],{w:320,h:96,size:64,bold:[true],border:'#1A1A1A',bw:3}));
    rBox(el,0.015,0.035,0.015,0.035,0.003,0.0045,o.tag,'plastic');
    r.inner=inner(()=>{
      const p=[]; for(let i=0;i<o.trays;i++) ctoTray(p,0.105+i*0.005,0.093,-0.012-i*0.0115,i===o.trays-1);
      const zt=-0.012-o.trays*0.0115;
      for(const y of [0.050,0.130]) p.push(pBox(0.012,0.022,y-0.004,y+0.004,zt,-0.003,0xB4BBC1),pBox(0.022,0.034+o.trays*0.005,y-0.003,y+0.003,-0.010,-0.003,0xB4BBC1));   // suport articulat de les safates
      for(const x of [0.028,0.272]) p.push(pBox(x-0.009,x+0.009,h-0.039,h-0.021,-0.009,-0.003,GREY));                                                         // cos dels panys
      p.push(pBox(0.002,xh-0.002,h-0.006,h-0.004,-0.006,-0.003,GREY));
      partsMesh(el,p,{pick:true,cast:true});
      /* beina negra dels pigtails, arran de la frontissa, i tubs i pigtails cap a cada safata */
      const w=[pFib(bezS([0.205,0.016,-0.012],[0.15,0.016,-0.012],[0.09,0.016,-0.012],[0.034,0.016,-0.012],4),0.004,CTO_WRAP,10)];
      for(let i=0;i<o.trays;i++){ const xe=0.032+i*0.005, ze=-0.016-i*0.0115;
        w.push(pFib(bezS([0.036,0.016,-0.012],[0.012,0.016,-0.012],[0.004,0.044,ze],[xe,0.049,ze],12),0.0014,PIGTAIL,6));
        w.push(pFib(bezS([0.009+i*0.0026,0.022,-0.012],[0.009+i*0.0026,0.05,-0.012],[xe-0.030,0.062,ze],[xe,0.062,ze],12),0.0010,FO12[i],6)); }
      partsMesh(el,w); });
  });
  LT.inner.push(...inner(()=>withRoot(g,()=>{
    const p=[], C2=0xC3C9CD;
    /* rodet de reserva amb cinc aletes i les espires dels pigtails */
    const cx=0.125, cy=0.108, cy1=new THREE.CylinderGeometry(0.031,0.031,0.020,28); cy1.rotateX(Math.PI/2); p.push([cy1,at4(cx,cy,0.013),C2]);
    for(let i=0;i<5;i++){ const a=0.3+i*Math.PI*0.4, b=new THREE.BoxGeometry(0.030,0.011,0.002); b.rotateZ(a); p.push([b,at4(cx+Math.cos(a)*0.041,cy+Math.sin(a)*0.041,0.0235),C2]); }
    for(let i=0;i<22;i++) p.push([new THREE.TorusGeometry(0.0335+(i*7%22)*0.0008,0.0006,4,44),at4(cx+Math.sin(i*2.1)*0.001,cy+Math.cos(i*1.7)*0.001,0.005+(i%8)*0.0022),PIGTAIL]);
    /* brida que fixa el cable i cargol de l'element de reforç */
    const [cp,cd]=o.clamp; p.push(pBox(cp[0]-0.007,cp[0]+0.007,cp[1]-0.008,cp[1]+0.008,t,cp[2]-0.002,GREY));
    p.push(cd==='x' ? pBox(cp[0]-0.004,cp[0]+0.004,cp[1]-0.010,cp[1]+0.010,cp[2]+0.0035,cp[2]+0.0055,ZAM) : pBox(cp[0]-0.010,cp[0]+0.010,cp[1]-0.004,cp[1]+0.004,cp[2]+0.0035,cp[2]+0.0055,ZAM));
    /* anella que agrupa els pigtails abans d'obrir-se cap als connectors */
    p.push(pBox(0.186,0.200,0.090,0.094,t,0.036,CTO_WRAP),pBox(0.186,0.200,0.118,0.122,t,0.036,CTO_WRAP),pBox(0.186,0.200,0.090,0.122,0.034,0.036,CTO_WRAP));
    /* connectors SC/APC posteriors i pigtails de 0,9 mm */
    const q=new THREE.CylinderGeometry(0.0013,0.0032,0.027,8); q.rotateZ(Math.PI/2); const bx=new THREE.BoxGeometry(0.0245,0.009,0.0074);
    for(let n=1;n<=o.n;n++){ const y=K.py(n), z=K.pz(n), xt=K.mate-SC_PLUG, a=n*2.4, r=0.0009*Math.sqrt(n), y1=0.106+r*Math.sin(a), z1=0.018+r*Math.cos(a);
      p.push([bx,at4(K.mate-0.0127,y,z),SC_GREEN],[q,at4(xt+0.0135,y,z),0x9CCFB0]);
      p.push(pFib(bezS([0.186,y1,z1],[0.215,y1,z1],[xt-0.034,y,z],[xt+0.001,y,z],10),0.00045,PIGTAIL,4)); }
    for(let i=0;i<10;i++) p.push(pFib(bezS([cx+0.01,cy+0.036+i*0.0015,0.008+i%4*0.003],[cx+0.045,cy+0.038+i*0.001,0.012],[0.160,0.100+i*0.001,0.018],[0.187,0.101+i*0.001,0.014+i%4*0.003],10),0.0006,PIGTAIL,4));
    p.push(pFib(bezS([0.214,0.022,0.040],[0.214,0.022,0.014],[0.175,0.030,0.012],[cx+0.012,cy-0.042,0.012],14),0.004,CTO_WRAP,10));   // beina: del rodet a la frontissa
    /* tubs del cable, de la brida a la frontissa */
    o.tubes.forEach((c,i)=>{ const [a,b]=o.strip, dx=0.0024*i; p.push(pFib(bezS([a[0],a[1]+(cd==='x'?0.0024*(i-1.5):0),a[2]+(i%2?0.001:-0.001)],b,[0.010+dx,0.030,0.034],[0.010+dx,0.024,0.045],16),0.0010,c,6)); });
    partsMesh(el,p,{pick:true}).userData.leafNear=LT.key;
    /* tros de cable dins de la caixa (pertany a la xarxa que hi arriba) */
    const e=EL[o.cel]; ictMesh(sweepGeo(pathSamples(polyCurve(P(o.cable),0,0.03)),o.cr,10,0,Math.PI*2,null,true),cableColor(e.tram,e.tech,REAL.fo),o.cel,{cableLike:true,tram:e.tram,tech:e.tech,svc:e.svc,real:REAL.fo});
    /* trams flexibles entre el cos i la tapa: es recalculen mentre s'obre (onMove) */
    const fx=(a,ta,b,tb,r,c,rad)=>{ const S=th=>{ const cs=Math.cos(th), sn=Math.sin(th), R=v=>V(v[0],v[1]*cs-v[2]*sn,v[1]*sn+v[2]*cs), A=V(...a), B=R(b).add(V(0,0,zp)); return bezS(A,A.clone().add(V(...ta)),B.clone().sub(R(tb)),B,16); };
      const m=ictMesh(sweepGeo(S(0),r,rad),c,el,{std:{roughness:0.6,metalness:0}}); flex.push(th=>{ const n=sweepGeo(S(th),r,rad), G0=m.geometry;
        for(const at of ['position','normal']){ G0.attributes[at].array.set(n.attributes[at].array); G0.attributes[at].needsUpdate=true; } G0.computeBoundingSphere(); G0.computeBoundingBox(); }); };
    fx([0.214,0.022,0.040],[0,0,0.035],[0.205,0.016,-0.012],[-0.030,0,0],0.004,CTO_WRAP,10);
    o.tubes.forEach((c,i)=>fx([0.010+0.0024*i,0.024,0.045],[0,-0.004,0.035],[0.009+0.0026*i,0.022,-0.012],[0,0.022,0],0.0010,c,6));
  })));
  LT.onMove=l=>{ for(const f of flex) f(l.open*l.cur); };
  regLeaf(LT);
  /* ---- tapa dreta: connexions ---- */
  const RT=door(W,`CTO ${o.num}, panell de connectors`,'d','rot',2.9,r=>{
    const a=xh+t-W, b=-0.001, hs=[]; for(const y of [0.03,0.09,0.15]) hs.push(pBox(-0.004,0.003,y-0.010,y+0.010,-0.001,0.005,HINGE));
    r.shell=rBox(el,a,b,0.001,h-0.001,-0.003,0.003,DOOR,'plastic',{pick:true,cast:true}); partsMesh(el,hs);
    lock(a+0.020,h*0.5,0.008);
    rBox(el,-0.033,-0.013,0.015,0.035,0.003,0.0045,o.tag,'plastic');
    const lm=rPlane(el,0.03,0.026,V((a+b)/2,h-0.038,0.004),Zf,LASER_TEX||(LASER_TEX=laserTex()),{decal:true});
    lm.material.transparent=true; lm.material.depthWrite=false; lm.material.alphaTest=0.01; lm.renderOrder=1;
    r.inner=inner(()=>{ rPlane(el,0.122,0.139,V((a+b)/2+0.006,h/2,-0.0036),V(0,0,-1),ctoTableTex(o.cells)); partsMesh(el,[pBox(a+0.012,a+0.028,h/2-0.008,h/2+0.008,-0.009,-0.003,GREY)]); });
  });
  /* els adaptadors travessen el panell: es veuen des dels dos costats i només s'amaguen amb les dues tapes tancades */
  withRoot(g,()=>{ const m=ictMesh(ctoAdapters(),0xFFFFFF,el,{std:{roughness:0.4,metalness:0,vertexColors:true}}); G.pick.push(m); m.userData.leafNear=LT.key;
    RT.shared=[m]; RT.mate=LT; RT.onMove=l=>{ m.userData.leafNear=(l.cur>0.001?RT:LT).key; }; });   // doble clic: la tapa del costat obert
  RT.inner.push(...inner(()=>withRoot(g,()=>{
    rPlane(el,0.138,0.172,V(xh+t+0.0003,0.09,0.072),V(1,0,0),ctoNumTex()).material.alphaTest=0.5;
    /* anelles guia al fons */
    const p=[]; for(const y of [0.05,0.12]) p.push(pBox(0.398,0.400,y-0.006,y+0.006,t,0.030,CTO_WRAP),pBox(0.428,0.430,y-0.006,y+0.006,t,0.030,CTO_WRAP),pBox(0.398,0.411,y-0.006,y+0.006,0.028,0.030,CTO_WRAP),pBox(0.417,0.430,y-0.006,y+0.006,0.028,0.030,CTO_WRAP)); partsMesh(el,p);
  })));
  regLeaf(RT);
}
function buildRITIFibre(){
  const K=CTO_FO, L=ctoLines(), lbl=u=>MODEL==='cases'?`casa|${u.n}`:u.name.replace(' ','|');
  /* CTO de sortida: les 48 fibres del cable de distribució (6 tubs × 8), 2 per habitatge i la resta, usos comuns i reserva */
  const co={}; UNITS.forEach((u,i)=>{ for(let k=1;k<=FPU;k++) co[FPU*i+k]=lbl(u); }); for(let p=FPU*UNITS.length+1;p<=48;p++) co[p]=p<=FPU*UNITS.length+2?'usos|com.':'res.';
  ctoBox('out',K.outY0,{num:'SORTIDA', tag:0x2F6FDE, top:true, n:48, trays:4, cells:co, cel:'xd_fo', cr:MODEL==='edifici'&&CONF.star?STARF.r*0.8:CBL.foDist.d/2, gr:MODEL==='edifici'&&CONF.star?STARF.r:0,
    cable:[[0.06,K.h+0.02,0.040],[0.06,0.128,0.040]], clamp:[[0.06,0.145,0.040],'y'], strip:[[0.06,0.130,0.040],[0.06,0.070,0.042]], tubes:FO12.slice(0,4)});
  /* CTO d'operador: cable de 24 fibres → 24 pigtails (files 1–3); les files 4–6 queden de reserva */
  K.ops.forEach((op,i)=>{ const c={}; for(const [oi,p,ui] of L) if(oi===i) c[p]=lbl(UNITS[ui]);
    ctoBox('op'+i,op.y0,{num:op.num, tag:0xE07B24, n:24, trays:2, cells:c, cel:'xal_fo', cr:CBL.foAlim.d/2,
      cable:[[-0.02,0.065,op.z],[0.05,0.065,op.z]], clamp:[[0.030,0.065,op.z],'x'], strip:[[0.049,0.065,op.z],[0.105,0.060,op.z+0.004]], tubes:FO12.slice(0,2)}); });
  /* latiguillos: del port del repartidor de l'operador al port de sortida de l'habitatge; tots dos extrems, amb connector SC/APC */
  L.forEach(([oi,p,ui],n)=>{ const op=K.ops[oi], q=FPU*ui+1, z=K.zb+K.pz(p), R=0.02, xe=K.x0+K.mate, D=V(1,0,0);
    const a=scPlug('pi_fo',V(xe,op.y0+K.py(p),z),D,UP), b=scPlug('pi_fo',V(xe,K.outY0+K.py(q),z),D,UP);
    const xo=K.x0+0.376, xr=K.x0+0.476+0.010*oi, yl=op.y0-0.034, yt=K.outY0-0.042+0.014*oi, xi=K.x0+0.376+0.014*oi;
    cable(`pi_fo_l${n}`,'pi_fo',[a,[xo,a[1],z,R],[xo,yl,z,R],[xr,yl,z,R],[xr,yt,z,R],[xi,yt,z,R],[xi,b[1],z,R],b],{tram:'usr',tech:'fo'}); });
}
/* enquadraments de la fitxa del punt d'interconnexió: obre la tapa de la CTO de sortida i hi porta la càmera */
function ctoView(k){
  const g=CTOG.out; if(!g) return; navPush(); ensureVisible('pi_fo');
  const l=LEAF_BY_KEY['cto:out:'+(k==='safates'?'e':'d')]; if(!leafOpen(l)) toggleLeaf(l,true);
  const [p,t]=k==='safates' ? [[0.22,0.44,0.66],[0.14,0.045,0.19]] : [[0.62,0.125,0.40],[0.335,0.085,0.075]];
  g.updateWorldMatrix(true,false); flyTo(V(...p).applyMatrix4(g.matrixWorld),V(...t).applyMatrix4(g.matrixWorld)); renderInfo();
}

/* ---------- telefonia per parells (STDP, RD 346/2011 annex II, xarxa de cables de parells) ----------
   Regletes tipus Krone (LSA, connexió per desplaçament d'aïllant) de 10 parells. Demanda: 16 habitatges × 2 línies
   + 4 locals × 3 + serveis comuns 2 = 46 línies; × 1,2 = 55,2 → mànega normalitzada de 75 parells (8 regletes de sortida).
   Regletes d'entrada: 1,5 × 75 = 112,5 → 12 regletes (120 parells). A cada planta, sangrat de 10 parells cap a una regleta
   del registre secundari: 8 connectats a les quatre escomeses de 2 parells i 2 lliures. */
const KR={L:0.1225, h:0.021, d:0.040, pitch:0.034};   // Televes 2172: 122,5 × 21 × 40 mm
const KRI={xl:2.7725, xr:3.1275, yTop:1.80, zb:-4.71, xm:2.95};
let KRONE_TEX=null;
function kroneTex(){ return KRONE_TEX ||= canvasTex(512,96,(g,w,h)=>{ g.fillStyle='#F2F1EC'; g.fillRect(0,0,w,h);
  const cw=(w-16)/20; for(let i=0;i<20;i++){ g.fillStyle='#55595D'; g.fillRect(8+i*cw+cw*0.38,4,cw*0.24,40); }
  g.fillStyle='#D3D0C8'; g.fillRect(0,47,w,3);
  g.fillStyle='#1A1A1A'; g.font='700 30px Arial, sans-serif'; g.textAlign='center'; g.textBaseline='middle';
  for(let p=0;p<10;p++) g.fillText(String((p+1)%10), 8+(p+0.5)*(w-16)/10, 73); }); }
/* posició del contacte del parell p (1–10) a la cara frontal d'una regleta centrada a xc */
const krX = (xc,p) => xc-KR.L/2+0.004+(p-0.5)*(KR.L-0.008)/10;
function kroneModule(el, xc, yc, zb, o={}){
  const {L,h,d}=KR, zf=zb+d;
  if(MODELS.regleta.scene){ const ms=placeModel('regleta',el,xc,yc,zb); if(o.pick!==false) G.pick.push(...ms); return; }
  rBox(el,xc-L/2,xc+L/2,yc-h/2,yc+h/2,zb,zf-0.0005,0xEDEBE4,'plastic',{pick:o.pick!==false});
  rPlane(el,L,h,V(xc,yc,zf),V(0,0,1),kroneTex());
  /* suports grisos dels extrems */
  rBox(el,xc-L/2-0.008,xc-L/2,yc-h/2-0.003,yc+h/2+0.003,zb-0.004,zb+d*0.7,0xA7ABAE,'plastic');
  rBox(el,xc+L/2,xc+L/2+0.008,yc-h/2-0.003,yc+h/2+0.003,zb-0.004,zb+d*0.7,0xA7ABAE,'plastic');
}
/* columna de regletes sobre dos perfils de muntatge, amb rètol */
function kroneColumn(el, xc, yTop, n, label){
  const {L,pitch}=KR, ys=[];
  for(let i=0;i<n;i++){ const yc=yTop-i*pitch; kroneModule(el,xc,yc,KRI.zb); ys.push(yc); }
  const y0=ys[n-1]-0.03, y1=yTop+0.03;
  for(const s of [-1,1]){ const xx=xc+s*(L/2+0.004); rBox(el,xx-0.006,xx+0.006,y0,y1,-4.725,KRI.zb-0.004,0xB9BEC2,'galv'); }
  rPlane(el,L+0.02,0.034,V(xc,y1+0.026,-4.718),V(0,0,1),textTex(label,{w:300,h:100,fs:[38,28],bold:[true,false],border:'#55595D',bw:3}));
  return ys;
}
function wire(el, pts, color, r=CBL.pair.d/2){ return ictMesh(tubeGeo(P(pts),r,6,0,CBL.pair.rb,undefined,true), color, el, {std:RM.pvc, fixedColor:true}); }   // pont de parell (2 × Ø0,9 mm)
/* regletes d'entrada i de sortida, rètols i ponts [regleta d'entrada, parell, regleta de sortida, parell] (el model de cases ho canvia) */
const KRP={nin:8, nout:5, lin:['OPERADOR','entrada · 80 parells'], lout:['EDIFICI','sortida · 50 parells'],
  J:[[0,2,0,1],[1,5,0,4],[2,1,1,3],[3,7,2,2],[4,3,3,6],[5,8,1,8],[6,4,2,7]]};
if(MODEL==='edifici'){
  Object.assign(KRP,{nin:CONF.nin, nout:CONF.nout, lin:['OPERADOR',`entrada · ${CONF.nin*10} parells`], lout:['EDIFICI',`sortida · ${CONF.pt} parells`]});
  const n=Math.min(7,UNITS.length);   // fins a set línies d'alta, del parell de la planta de cada habitatge (CONF.ppf per planta)
  KRP.J=Array.from({length:n},(_,i)=>{ const u=UNITS[Math.floor(i*UNITS.length/n)], q=CONF.ppf*(u.f-1)+2*SIDES.indexOf(u.s); return [Math.floor(i*CONF.nin/n),[2,5,1,7,3,8,4][i],Math.floor(q/10),q%10+1]; });
}
function buildRITIPairs(){
  const el='pi_pt', zf=KRI.zb+KR.d;
  const yl=kroneColumn(el,KRI.xl,KRI.yTop,KRP.nin,KRP.lin);
  const yr=kroneColumn(el,KRI.xr,KRI.yTop,KRP.nout,KRP.lout);
  /* anelles guia per als ponts */
  const rings=[1.74,1.62,1.50];
  for(const yy of rings){
    const t=ictMesh(new THREE.TorusGeometry(0.012,0.0022,6,16),0x2A2D31,el,{std:RM.plastic}); t.position.set(KRI.xm,yy,-4.672); t.rotation.y=Math.PI/2;
    rBox(el,KRI.xm-0.002,KRI.xm+0.002,yy-0.014,yy-0.010,-4.725,-4.672,0x2A2D31,'plastic');
  }
  /* ponts (línies d'alta): parell de la regleta d'entrada de l'operador → parell de la regleta de sortida de l'habitatge */
  KRP.J.forEach(([mi,p,mo,q],i)=>{
    const x1=krX(KRI.xl,p), y1=yl[mi]-0.005, x2=krX(KRI.xr,q), y2=yr[mo]-0.005;
    const ry=rings.find(r=>r<Math.min(y1,y2)-0.015) ?? rings[rings.length-1];
    wire(el,[[x1,y1,zf+0.001],[x1,y1-0.012,zf+0.012],[KRI.xm,ry,-4.672],[x2,y2-0.012,zf+0.012],[x2,y2,zf+0.001]], i%2?0x1565C0:0xC62828);
  });
}

/* ---------- mànega de 50 parells: baixant continu del RITI als registres secundaris ----------
   Un sol camí (radi de corba 144 mm = 10 × Ø14,4) que es talla a la finestra del sangrat de cada planta:
   dins del tub va a (x, z); al registre fa una S fins a la placa del fons (xp, zp), hi puja subjectada amb dues brides
   i torna a fer una S cap al tub superior. A la 4a planta la mànega acaba al registre amb un caputxó (parells 41–50 de reserva). */
const PT50={x:1.05, z:-4.56, xp:1.17, zp:-4.712, w0:1.74, w1:1.90};
/* colors del codi de parells telefònic (25/50 parells): primari a × secundari b */
const PAIRC={a:[0xF4F4F0,0xC62828,0x26282B,0xF2C200,0x7B3FA0], b:[0x1E63C6,0xF07F14,0x2E9B3F,0x7A4A21,0x8A9097]};
const pairCols = n => [PAIRC.a[Math.floor((n-1)/5)%5], PAIRC.b[(n-1)%5]];
/* mostres denses (cada ds) d'un camí, per enrotllar-hi conductors */
function denseSamples(path, ds){
  const L=path.getLength(), n=Math.max(2,Math.ceil(L/ds)), P=[], T=[], Ls=[];
  for(let i=0;i<=n;i++){ const u=i/n; P.push(path.getPointAt(u)); T.push(path.getTangentAt(u).normalize()); Ls.push(u*L); }
  return {P,T,L:Ls};
}
/* helicoide al voltant d'un mostreig (marcs de transport paral·lel): radi rh, pas pitch, fase ph */
function helixSamples(S, rh, pitch, ph, up){
  const P=[], T=[], L=[], N=(up||(Math.abs(S.T[0].y)<0.9?V(0,1,0):V(1,0,0))).clone(); N.addScaledVector(S.T[0],-N.dot(S.T[0])).normalize();
  const ax=new THREE.Vector3();
  for(let i=0;i<S.P.length;i++){
    if(i>0){ ax.crossVectors(S.T[i-1],S.T[i]); const sl=ax.length(); if(sl>1e-9) N.applyAxisAngle(ax.divideScalar(sl),Math.atan2(sl,S.T[i-1].dot(S.T[i]))); N.addScaledVector(S.T[i],-N.dot(S.T[i])).normalize(); }
    const B=S.T[i].clone().cross(N), a=ph+2*Math.PI*S.L[i]/pitch;
    P.push(S.P[i].clone().addScaledVector(N,rh*Math.cos(a)).addScaledVector(B,rh*Math.sin(a))); L.push(S.L[i]);
  }
  for(let i=0;i<P.length;i++) T.push(P[Math.min(i+1,P.length-1)].clone().sub(P[Math.max(i-1,0)]).normalize());
  return {P,T,L};
}
/* parell trenat: dos conductors de Ø0,9 mm, pas de 12 mm. Retorna les dues geometries per fusionar */
function twistedPair(S, cols){ const rc=CBL.pair.cond/2; return [0,1].map(k=>[sweepGeo(helixSamples(S,rc,0.012,k*Math.PI),rc,5,0,Math.PI*2,null,true),new THREE.Matrix4(),cols[k]]); }
/* malla de cable registrada a partir d'un mostreig ja fet (trams de la mànega) */
function cableFromSamples(key, elId, Sm, r, o={}){
  const e=EL[elId], tram=o.tram||e.tram, tech=o.tech||e.tech, svc=o.svc||e.svc, real=o.real ?? realColorFor(key,tech);
  const m=ictMesh(sweepGeo(Sm,r,o.radial||10,0,Math.PI*2,null,true), cableColor(tram,tech,real), elId, {cable:key, tram, tech, svc, real, texMap:TEX[tech]||null, map: S.colorBy==='real'?null:(TEX[tech]||null), branch:o.branch});
  addProxy(m, sweepGeo(Sm, Math.max(r*3,0.02), 4));
  G.cables[key]={key, el:elId, pts:o.pts||Sm.P, mesh:m, from:o.from||null, to:o.to||null, via:o.via||null, sm:Sm, r};
  return m;
}
function buildPairRiser(){
  const D=CBL.pt50, r=D.d/2, {x,z,xp,zp,w0,w1}=PT50, el='xd_pt', e=EL[el];
  /* RITI: surt de la columna de sortida, va per la safata i s'alinea amb el tub de parells (Ø50) abans d'entrar-hi a 2,20 m;
     als registres secundaris torna a l'eix del tub abans de sortir per dalt (y+2,65) */
  const pts=[[3.212,1.60,-4.705],[3.212,2.036,-4.66],[x+0.40,2.036,-4.66],[x,2.036,z]];
  for(const f of FLOORS){ const y=yb(f);
    pts.push([x,y+1.40,z],[xp,y+(D.rb>0.18?1.66:1.68),zp]);   // la de 100 parells fa la corba més ampla: comença abans per deixar recta la finestra
    if(f<NF) pts.push([xp,y+2.34,zp],[x,y+2.58,z]); else pts.push([xp,y+2.20,zp]);
  }
  const Sm=pathSamples(polyCurve(P(pts),0,D.rb,{key:'xd_pt',rb:D.rb}));
  const sAt=yy=>{ for(let i=1;i<Sm.P.length;i++){ const a=Sm.P[i-1], b=Sm.P[i];
      if(Math.abs(a.x-xp)<1e-4 && Math.abs(b.x-xp)<1e-4 && (a.y-yy)*(b.y-yy)<=0) return Sm.L[i-1]+(yy-a.y)/(b.y-a.y)*(Sm.L[i]-Sm.L[i-1]); }
    throw new Error('finestra del sangrat fora del tram recte'); };
  const cut=FLOORS.map(f=>[sAt(yb(f)+w0),sAt(yb(f)+w1)]), Lt=Sm.L[Sm.L.length-1];
  cableFromSamples('xd_pt_0',el,sliceSamples(Sm,0,cut[0][0]),r,{from:'pi_pt', to:'rs_1', via:'canal_principal'});
  for(const f of FLOORS.slice(0,-1)) cableFromSamples(`xd_pt_${f}`,el,sliceSamples(Sm,cut[f-1][1],cut[f][0]),r,{from:`rs_${f}`, to:`rs_${f+1}`, via:'canal_principal'});
  /* final de la mànega a la darrera planta, amb caputxó termoretràctil */
  const Se=sliceSamples(Sm,cut[NF-1][1],Lt), base={cableLike:true, tram:e.tram, tech:e.tech, svc:e.svc};
  const me=ictMesh(sweepGeo(Se,r,10,0,Math.PI*2,null,true),cableColor(e.tram,e.tech,REAL.pt50),el,Object.assign({real:REAL.pt50},base)); addProxy(me,sweepGeo(Se,0.02,4));
  const pe=Se.P[Se.P.length-1]; iCyl('xd_pt',r+0.0012,0.03,pe.x,pe.y-0.012,pe.z,0x2A2D31,'y',{pick:false});
  for(const f of FLOORS){ pairWindow(f,Sm,cut[f-1][0],cut[f-1][1]);
    /* brides de subjecció a la placa del fons */
    const y=yb(f), cl=[], t=0.0013, Rb=r+t/2, M=new THREE.Matrix4();
    for(const yy of (f<NF?[2.05,2.25]:[2.05])){
      const band=new THREE.TorusGeometry(Rb,t/2+0.0004,6,16,Math.PI); band.rotateX(Math.PI/2);   // mitja anella per davant
      cl.push([band,M.clone().makeTranslation(xp,y+yy,zp),0xE6E6E2]);
      for(const s of [-1,1]) cl.push([new THREE.BoxGeometry(0.008,0.012,0.0025),M.clone().makeTranslation(xp+s*(Rb+0.004),y+yy,-4.7235),0xE6E6E2]);
    }
    ictMesh(mergeParts(cl),0xFFFFFF,`rs_${f}`,{std:{roughness:0.6,metalness:0,vertexColors:true}});
  }
}
/* finestra del sangrat: obertura longitudinal de la coberta (es conserva la meitat del darrere i es veuen els talls),
   nucli de parells que continua en pas i els 10 parells de la planta, extrets i portats ordenadament a la regleta */
function pairWindow(f, Sm, s0, s1){
  const el='xd_pt', e=EL[el], y=yb(f), {xp,zp,w0}=PT50, r=CBL.pt50.d/2, ri=r-0.0012, front=V(0,0,1);
  const base={cableLike:true, tram:e.tram, tech:e.tech, svc:e.svc};
  const W=sliceSamples(Sm,s0,s1), op=1.0;
  /* coberta oberta (obertura de 115° cap endavant) i anelles de tall a banda i banda */
  const parts=[[sweepGeo(W,r-0.0006,14,op,Math.PI*2-op,front),new THREE.Matrix4()]];
  for(const i of [0,W.P.length-1]){ const g=new THREE.RingGeometry(ri,r,20); g.lookAt(W.T[i]); g.translate(W.P[i].x,W.P[i].y,W.P[i].z); parts.push([g,new THREE.Matrix4()]); }
  const jm=ictMesh(mergeParts(parts),cableColor(e.tram,e.tech,REAL.pt50),el,Object.assign({real:REAL.pt50, std:{roughness:0.7,metalness:0,side:THREE.DoubleSide}},base));
  addProxy(jm,sweepGeo(W,0.02,4));
  /* nucli en pas: 8 grups de parells cablejats en hèlix (representació simplificada dels parells que continuen) */
  const Wd=denseSamples(new THREE.LineCurve3(W.P[0],W.P[W.P.length-1]),0.004), core=[];
  for(let k=0;k<8;k++) core.push([sweepGeo(helixSamples(Wd,0.0033,0.09,k*Math.PI/4,front),0.0021,6,0,Math.PI*2,null,true),new THREE.Matrix4(),k%2?PAIRC.b[(k>>1)%5]:PAIRC.a[(k>>1)%5]]);
  ictMesh(mergeParts(core),0xFFFFFF,el,Object.assign({real:0xFFFFFF, vcol:true, std:{roughness:0.5,metalness:0,vertexColors:true}},base));
  /* 10 parells extrets: surten per l'obertura, van en cinta horitzontal (el primer a dalt) i pugen a la regleta per sota */
  const conds=[]; let mid=null;
  for(let p=1;p<=CONF.ppf;p++){
    const n=CONF.ppf*(f-1)+p, ox=(p-5.5)*0.0009, yl=y+1.86+(10-p)*0.003, kx=krX(RSK.x,p), zl=-4.686;
    const path=polyCurve(P([[xp+ox,y+w0+0.015,zp+0.0058],[xp+ox,yl,zp+0.0058],[xp+ox,yl,zl],[kx,yl,zl],[kx,y+RSK.y-KR.h/2,zl]]),0,CBL.pair.rb,{key:`xd_pt_s${f}`,rb:CBL.pair.rb});
    const Sd=denseSamples(path,0.0025); conds.push(...twistedPair(Sd,pairCols(n))); if(p===Math.min(5,CONF.ppf)) mid=Sd;
  }
  const pm=ictMesh(mergeParts(conds),0xFFFFFF,el,{cable:`xd_pt_s${f}`, tram:e.tram, tech:e.tech, svc:e.svc, real:0xFFFFFF, vcol:true, std:{roughness:0.5,metalness:0,vertexColors:true}});
  addProxy(pm,sweepGeo(mid,0.012,4));
  G.cables[`xd_pt_s${f}`]={key:`xd_pt_s${f}`, el, pts:mid.P, mesh:pm, from:`rs_${f}`, to:`bucle_${f}`, via:null};
}

/* ===================================================================
   ICT: geometria + connexions
   =================================================================== */
/* canalització principal (RD 346/2011): 6 tubs de Ø50 mm — RTV, 2 de coaxial (TBA), fibra, parells i reserva */
const RX={rtv:0.55, tba1:0.675, fo:0.80, tba2:0.925, pt:1.05, res:1.175}, RZ=-4.56, RPR=0.025;
/* edifici configurable: 5 tubs fins a 10 PAU, 6 fins a 20, 7 fins a 30 i 8 (mínim del càlcul específic) amb més */
if(MODEL==='edifici'){ if(CONF.tubs!==6) delete RX.tba2; if(CONF.tubs>6) Object.assign(RX,{pt2:0.925, res2:1.30}); if(CONF.tubs>7) RX.res3=1.425; }
const DER={a:0.48, b:0.68}; // derivadors dins del registre secundari (el «a», separat de la paret esquerra perquè els coaxials hi girin amb radi ≥ 33 mm)
const DPX={in:-0.0426, t1:-0.0256, t2:-0.0086, t3:0.0084, t4:0.0254, out:0.0424};   // ports F del derivador (reserva sense model glTF)
let TAPTX={};
function tapText(txt,w,h){ return TAPTX[txt] ||= canvasTex(w,h,(g)=>{ g.clearRect(0,0,w,h); g.fillStyle='#34373B';
  g.font=`500 ${Math.round(h*0.8)}px Menlo, Consolas, "DejaVu Sans Mono", monospace`; g.textBaseline='middle'; g.fillText(txt,1,h/2+1); }); }
const DERPORT={}; // extrems dels connectors F: planta, baixant i port
const RSK={x:1.40, y:1.95};          // regleta de parells dins del registre secundari (per sobre de la finestra del sangrat)
/* Registre secundari (x 0,325–1,575; placa del fons a z = −4,725). Ordre del cablejat, amb coordenades relatives a yb(f):
   - coaxials de dispersió: baixen 2 cm alineats amb el port, giren a un carril horitzontal arran de placa (zP) per sota
     dels derivadors i pugen per una columna pròpia junt a la paret del seu costat; dalt de tot avancen fins a la z del
     seu tub (el de RTV és el més alt). Carrils i columnes estan imbricats perquè no es creuïn; els coaxials del derivador
     «a» que van a la dreta passen per davant (zF) dels que van a l'esquerra des del «b».
   - fibra i parells de dispersió: pugen des de la caixa de segregació i la regleta i van horitzontals a l'alçada del seu tub,
     per davant de les columnes de coaxial.
   - baixants (RTV, fibra i mànega) dins dels tubs de la canalització principal en posicions fixes (RISE). */
const RSW={zP:-4.706, zF:-4.686, zIn:-4.64, yLoop:1.453};
const TAPR={a:{t1:{lane:1.43,col:0.388}, t2:{lane:1.42,col:0.3795}, t3:{lane:1.285,col:1.538,fwd:true}, t4:{lane:1.295,col:1.5295,fwd:true}},
            b:{t1:{lane:1.41,col:0.371}, t2:{lane:1.40,col:0.3625}, t3:{lane:1.305,col:1.521}, t4:{lane:1.315,col:1.5125}}};
const RISE={a:[RX.rtv-0.008,RZ], b:[RX.rtv+0.008,RZ], fo:[RX.fo,RZ]};   // posició (x, z) dels baixants dins dels tubs (Ø50)
/* caixa de segregació (Televes 231301, 153 × 214 × 67 mm): zb, cara posterior (sobre dos perfils, per deixar passar els coaxials); gz, eix dels
   cables; xf, cons de la distribució; gx, premsaestopes de les escomeses a la cara de dalt; hh, mitja alçada */
const CSEG={x:0.95, y:1.5, zb:-4.693, gz:-4.66, xf:0.9195, hh:0.107, gx:{A:0.946, D:0.964, C:0.984, B:1.004}};
/* fibra en estrella: un cable d'escomesa per habitatge, junts en un feix hexagonal a l'eix del tub de fibra. pos[id]: [dx, dz] de cada
   cable dins del feix; r: radi del feix. Els de les plantes baixes van al davant, perquè en surten primer i no creuen els altres. */
const STARF=(()=>{ if(MODEL!=='edifici'||!CONF.star) return null; const s=0.0043, P=[];
  for(let i=-4;i<=4;i++) for(let j=-4;j<=4;j++) P.push([s*(i+j/2),s*j*Math.sqrt(3)/2]);
  P.sort((a,b)=>Math.hypot(...a)-Math.hypot(...b)); const Q=P.slice(0,UNITS.length), r=Math.hypot(...Q[Q.length-1])+CBL.foAcom.d/2;
  Q.sort((a,b)=>Math.abs(a[1]-b[1])>1e-6?b[1]-a[1]:a[0]-b[0]);
  const U=[...UNITS].sort((a,b)=>a.f-b.f||CSEG.gx[a.s]-CSEG.gx[b.s]); return {r, pos:Object.fromEntries(U.map((u,i)=>[u.id,Q[i]]))}; })();
const RCS=0.10;   // radi de corba dels tubs de la canalització secundària (i dels cables que hi van a dins)
const RPW=0.085;  // registre de presa: caixa de 85 × 85 mm centrada a 35 cm del terra (la BAT de 80 × 80 mm la tapa)
const DINS=0.025; // tram de tub que entra dins d'un registre o recinte (en surt el cable), per veure per on arriba
const RIT=0.010;  // xarxa interior d'usuari: un tub de Ø20 mm (mínim RD 346/2011) del RTR a cada registre de presa
const DXI=0.0045; // presa doble: dos cables al mateix tub de Ø20, desplaçats ±DXI (vegeu inTube) sense tocar-se ni sortir-ne
const OFF={a:[-0.03,-0.02], b:[0.03,0.02]};
const mx=(u,x)=> (u.s==='A'||u.s==='D') ? x : -x;   // disposició A (x negatiu); B i C reflectits en x; C i D reflectits en z (vegeu building.js)

/* ---------- arqueta d'entrada (edifici i cases) ----------
   RD 346/2011, annex III: mides interiors mínimes segons els PAU (5.1: fins a 20, 400 × 400 × 600 mm; de 21 a 100, 600 × 600 × 800 mm);
   tapa de classe B 125 amb les sigles ICT, tancament de seguretat i dos punts d'estesa de cables a 150 mm del fons, a les parets
   oposades a les entrades de conductes (6.1). Aspecte: arqueta prefabricada de formigó i tapa de fosa de 400 × 400, sense marca. */
const ARQD=CONF.N>20?{w:0.6,h:0.8}:{w:0.4,h:0.6};
ARQD.t=0.08; ARQD.half=ARQD.w/2+0.1;      // paret de formigó; mig costat del forat del paviment
const ARQE={x:4.5, z:7.1, yt:-0.40};      // edifici: centre i cota dels tubs de la canalització externa
const arqFloor=y0=>y0-0.05-ARQD.h;
/* pas d'un cable per dins de l'arqueta: baixa una mica (d) entre les dues parets, amb el radi mínim del cable. s: +1, carrer; −1, edifici */
function arqPass(x,y,az,kind,s){
  const rb=CBL[kind].rb, R=rb*1.02, d=rb>0.17?0.045:0.055, L=Math.sqrt(d*(4*R-d)), t=R*Math.tan(Math.acos(1-d/(2*R))/2), zs=az+s*ARQD.w/2;
  return {d, p:[[x,y,zs-s*t,R],[x,y-d,zs-s*(L-t),R],[x,y-d,az]]};
}
/* tubs: [{x, y, k (cable) , svc, tag:[línies], at:[dx, dz]}]; sense k: tub de reserva, amb obturador i fil guia */
function buildArqueta(ax,y0,az,tubs){
  const {w,h,t,half}=ARQD, a=w/2, el='arqueta', yf=arqFloor(y0), yb0=y0-0.05, Y=UP, IRON=0x4A4E52, iron={roughness:0.62,metalness:0.45,vertexColors:true};
  /* cos: fons, solera i parets, amb la textura del formigó a escala */
  const con=(x0,x1,ya,yb,z0,z1,c=0xBDBAB3)=>{ const g=new THREE.BoxGeometry(x1-x0,yb-ya,z1-z0); g.translate((x0+x1)/2,(ya+yb)/2,(z0+z1)/2); surfaceUV(g); const m=ictMesh(g,c,el,{std:surfaceFinish('concrete')}); G.pick.push(m); return m; };
  con(ax-a-t-0.05,ax+a+t+0.05,yf-0.18,yf-0.08,az-a-t-0.05,az+a+t+0.05,0xA9A69F); con(ax-a-t,ax+a+t,yf-0.08,yf,az-a-t,az+a+t);
  for(const s of [-1,1]){ const z=az+s*(a+t/2); con(ax-a-t,ax+a+t,yf,yb0,z-t/2,z+t/2); const x=ax+s*(a+t/2); con(x-t/2,x+t/2,yf,yb0,az-a,az+a); }
  /* corona de morter entre el marc i el paviment */
  const O=a+0.05, ring=(r0,r1,ya,yb,f)=>{ f(ax-r1,ax+r1,ya,yb,az-r1,az-r0); f(ax-r1,ax+r1,ya,yb,az+r0,az+r1); f(ax-r1,ax-r0,ya,yb,az-r0,az+r0); f(ax+r0,ax+r1,ya,yb,az-r0,az+r0); };
  ring(O,half,yb0,y0-0.001,(...b)=>con(...b,0xA6A39C));
  /* marc de fosa: vora i galze on seu la tapa */
  const fr=[], F=(...b)=>fr.push(pBox(...b,0x3E4246)), l=a+0.028; ring(l+0.0025,O,yb0,y0,F); ring(a,O,yb0,y0-0.042,F); partsMesh(el,fr,{std:iron,pick:true});
  /* segellat de morter al voltant dels tubs, boques, obturadors dels tubs de reserva i punts d'estesa */
  const p=[], xs=tubs.map(q=>q.x), ys=tubs.map(q=>q.y), x0=Math.min(...xs)-0.045, x1=Math.max(...xs)+0.045, ya=Math.min(...ys)-0.045, yb=Math.max(...ys)+0.045, op=[];
  for(const s of [-1,1]){ const zw=az+s*a, z=(d0,d1)=>[Math.min(zw-s*d0,zw-s*d1),Math.max(zw-s*d0,zw-s*d1)];
    p.push(pBox(x0,x1,ya,yb,...z(0,0.004),0xCFCBC2));
    for(const q of tubs){
      p.push(inCyl([q.x,q.y,zw],[q.x,q.y,zw-s*0.005],0.0312,0x141516,0.0312,24));
      if(s>0) op.push([new THREE.CylinderGeometry(0.0315,0.0315,t+0.25+DINS,24,1,true),new THREE.Matrix4().makeRotationX(Math.PI/2).setPosition(q.x,q.y,zw+(t+0.25-DINS)/2),0x2F6B4A]);   // conducte de l'operador
      if(!q.k){ p.push(inCyl([q.x,q.y,zw-s*0.012],[q.x,q.y,zw-s*0.034],0.0335,0xE0A21C,0.0335,24),inCyl([q.x,q.y,zw-s*0.034],[q.x,q.y,zw-s*0.044],0.011,0x2A2D31)); } }
    const yh=yf+0.15; p.push(pBox(ax-0.045,ax+0.045,yh-0.02,yh+0.02,...z(0,0.004),0xA9AFB5),
      [new THREE.TorusGeometry(0.024,0.0055,8,20,Math.PI),new THREE.Matrix4().makeRotationX(s>0?-Math.PI/2:Math.PI/2).setPosition(ax,yh,zw-s*0.004),0xB9BFC5]); }
  for(const q of tubs) if(!q.k) p.push(inFib([q.x,q.y,az+a-0.044],[q.x,q.y-0.05,az+0.06],[q.x,q.y-0.05,az-0.06],[q.x,q.y,az-a+0.044],0.0016,0x3FA45B,18));
  partsMesh(el,p,{pick:true}); partsMesh(el,op,{pick:true,std:{roughness:0.55,metalness:0,vertexColors:true,side:THREE.DoubleSide}});
  /* etiquetes d'identificació dels cables */
  for(const q of tubs) if(q.k){ const [dx,dz]=q.at||[0,0], kind=cableKind('xal_'+q.k), y=q.y-arqPass(0,0,0,kind,1).d+CBL[kind].d/2+0.0015;
    const g=new THREE.PlaneGeometry(0.056,0.05); g.rotateX(-Math.PI/2); g.translate(q.x+dx,y,az+dz);
    ictMesh(g,0xFFFFFF,q.k==='pt'?'xal_pt':'xal_fo',{decal:true,std:{roughness:0.5,side:THREE.DoubleSide,map:canvasTex(224,200,(c,W,H)=>{ c.fillStyle=q.k==='pt'?'#F4F3EE':'#FFE27A'; c.fillRect(0,0,W,H); c.strokeStyle='#2C2C2B'; c.lineWidth=6; c.strokeRect(3,3,W-6,H-6); c.fillStyle='#1B1B1B'; c.textAlign='center'; c.textBaseline='middle';
      q.tag.forEach((s,i)=>{ c.font=`700 ${i?40:54}px Arial, sans-serif`; c.fillText(s,W/2,H*(i?0.7:0.33),W-20); }); })}}); }
  /* tapa de fosa: planxa, relleu antilliscant, sigles ICT, pany i forats d'elevació; per sota, nervis i passador del tancament */
  const T=[], bw=0.085, bh=0.05, n=Math.floor((l-0.028)/0.0255), lid=(...b)=>T.push(pBox(...b)), sq=new THREE.BoxGeometry(0.0165,0.003,0.0165), rot=new THREE.Matrix4().makeRotationY(Math.PI/4), zl=l-0.045, slots=[[-l+0.05,0],[l-0.05,0]];
  lid(ax-l,ax+l,y0-0.012,y0,az-l,az+l,IRON);
  for(let i=-n;i<=n;i++) for(let j=-n;j<=n;j++){ if((i+j)&1) continue; const x=i*0.0255, z=j*0.0255;
    if(Math.abs(x)<bw+0.012&&Math.abs(z)<bh+0.012 || Math.hypot(x,z-zl)<0.036 || slots.some(([u,v])=>Math.abs(x-u)<0.026&&Math.abs(z-v)<0.034)) continue;
    T.push([sq,rot.clone().setPosition(ax+x,y0+0.0012,az+z),0x63686D]); }
  for(const [r0,r1] of [[l-0.008,l]]) ring(r0,r1,y0,y0+0.0025,(...b)=>lid(...b,0x5A5F64));
  T.push(inCyl([ax,y0,az+zl],[ax,y0+0.0025,az+zl],0.024,0x5A5F64,0.024,28),inCyl([ax,y0+0.002,az+zl],[ax,y0+0.0032,az+zl],0.012,0x17181A,0.012,3));   // pany de clau triangular
  for(const [u,v] of slots) lid(ax+u-0.007,ax+u+0.007,y0,y0+0.0008,az+v-0.02,az+v+0.02,0x141516);
  ring(l-0.012,l,y0-0.04,y0-0.012,(...b)=>lid(...b,IRON));
  for(const k of [-1,0,1]){ lid(ax-l+0.012,ax+l-0.012,y0-0.034,y0-0.012,az+k*l*0.5-0.004,az+k*l*0.5+0.004,IRON); lid(ax+k*l*0.5-0.004,ax+k*l*0.5+0.004,y0-0.034,y0-0.012,az-l+0.012,az+l-0.012,IRON); }
  T.push(inCyl([ax,y0-0.012,az+zl],[ax,y0-0.042,az+zl],0.009,0xA9AFB5)); lid(ax-0.012,ax+0.012,y0-0.046,y0-0.04,az+zl-0.02,az+l-0.004,0xB9BFC5);
  const top=partsMesh(el,T,{lidOf:el,std:iron,pick:true});
  { const draw=bump=>(c,W,H)=>{ c.fillStyle=bump?'#000':'#4A4E52'; c.fillRect(0,0,W,H); c.strokeStyle=c.fillStyle=bump?'#fff':'#8A9096'; c.lineWidth=8; c.strokeRect(6,6,W-12,H-12); c.textAlign='center'; c.textBaseline='middle';
      c.font='700 150px Arial, sans-serif'; c.fillText('ICT',W/2,H*0.36); c.font='700 40px Arial, sans-serif'; c.fillText('TELECOMUNICACIONS',W/2,H*0.68,W-50); c.fillText('B 125 · EN 124',W/2,H*0.84); };
    const g=new THREE.PlaneGeometry(2*bw,2*bh); g.rotateX(-Math.PI/2); g.translate(ax,y0+0.0022,az);
    ictMesh(g,0xFFFFFF,el,{lidOf:el,decal:true,std:{roughness:0.62,metalness:0.45,map:canvasTex(512,300,draw(false)),bumpMap:canvasTex(512,300,draw(true),false),bumpScale:1.5}}); }
  return top;
}

function buildICT(){
  const C={reg:0x6F7F8F, regLid:0x8D9AA8, box:0xE8E8E8, dark:0x3A3F45, eq:0x4A5560, pt:0x6E5A2A};
  const ax=ARQE.x, az=ARQE.z, yx=ARQE.yt;   // arqueta d'entrada: es construeix més avall, amb les posicions dels tubs
  /* --- Canalització externa i enllaç inferior --- */
  /* RD 346/2011: externa, 4 tubs de Ø63 mm; enllaç inferior, el mateix nombre (Ø40–63 segons els cables: aquí Ø63 per
     l'alimentació de parells, Ø18 mm i radi de corba de 18 cm). Un tub per cable: fibra (2 operadors), parells i reserva.
     Cada cable va per l'eix del seu tub amb el mateix radi de corba (RAL), de manera que no en surt a les cantonades. */
  const RAL=0.25, ALX=CONF.ext===5?{fo2:-0.14, fo:-0.07, pt:0, res:0.07, res2:0.14}:{fo2:-0.105, fo:-0.035, pt:0.035, res:0.105}, alInf=dx=>[[ax+dx,yx,5.0],[ax+dx,yx,4.62,RAL]];
  const alUp=dx=>[[ax+dx,2.55,4.62,RAL],[ax+dx,2.55,-3.48+dx,RAL]];
  for(const dx of Object.values(ALX)){
    /* les boques entren uns 2,5 cm dins de l'arqueta, del registre d'enllaç i del RITI (DINS) */
    tube('canal_ext',[[ax+dx,yx,az-ARQD.w/2+DINS],[ax+dx,yx,5.0]],0.0315,{mouth:0});
    tube('canal_enllac_inf',[...alInf(dx),[ax+dx,0.395+DINS,4.62]],0.0315,{R:RAL, mouth:1});
    tube('canal_enllac_inf',[[ax+dx,0.845-DINS,4.62],...alUp(dx),[3.3,2.55,-3.48+dx]],0.0315,{R:RAL, mouth:2});
  }
  /* PEG: pas a través del fonament */
  iCyl('peg',0.17,0.42,ax,yx,4.9,0xD08A3A,'z');
  iBox('peg',0.46,0.4,0.03,ax,yx,5.12,0xE6B47A,{opacity:0.9});
  buildArqueta(ax,0,az,Object.entries(ALX).map(([k,dx])=>/^res/.test(k)?{x:ax+dx,y:yx}:{x:ax+dx,y:yx,k,tag:{fo:['FIBRA','Operador 1'],fo2:['FIBRA','Operador 2'],pt:['PARELLS','Operador 1']}[k],at:[0,{fo:-0.03,fo2:0.03,pt:0.03}[k]]}));
  /* Registre d'enllaç inferior */
  regBox('reg_enllac_inf',0.5,0.5,0.25,ax,0.62,4.6,C.reg,C.regLid);
  /* Xarxes d'alimentació: un cable per tub (vegeu ALX) */
  /* fibra: dos operadors, cadascun amb el seu cable fins al premsaestopes de la seva CTO (vegeu CTO_FO) */
  const foTail = op => { const g=CTO_FO.ops[op].gland, x=1.49+0.064*op; return [[x,2.11,g[2]],[x,g[1],g[2]],g]; };
  for(const [k,el,tail] of [['fo','xal_fo',foTail(0)],['fo2','xal_fo',foTail(1)],['pt','xal_pt',[[2.688,2.05,-4.6],[2.688,1.84,-4.705],[2.688,1.50,-4.705]]]]){
    const dx=ALX[k];
    const x=ax+dx, tx=tail[0][0];
    const kind=cableKind('xal_'+k), pin=arqPass(x,yx,az,kind,1).p, out=arqPass(x,yx,az,kind,-1).p;
    cable(`xal_${k}_1`, el, [[x,yx,14],...pin], {from:'operador', to:'arqueta'});
    cable(`xal_${k}_2`, el, [...out.reverse(),[x,yx,5.0]], {from:'arqueta', to:'peg', via:'canal_ext'});
    cable(`xal_${k}_3`, el, [...alInf(dx),...alUp(dx),[tx,2.55,-3.48+dx],...tail], {from:'peg', to: el==='xal_fo'?'pi_fo':'pi_pt', via:'canal_enllac_inf'});
  }
  /* --- RITI: registres principals i punts d'interconnexió --- */
  regBox('rp_fo',0.75,1.0,0.3,2.05,1.45,-4.6,C.reg,C.regLid);   // les CTO del punt d'interconnexió òptic es construeixen a buildRITIFibre()
  regBox('rp_pt',0.6,1.0,0.3,2.95,1.45,-4.6,C.reg,C.regLid);
  buildEnclosures();
  if(DYR){ RITS_ROOT=new THREE.Group(); RITS_ROOT.position.y=DYR; scene.add(RITS_ROOT); RITS_ROOT.updateMatrixWorld(true); RITSM.copy(RITS_ROOT.matrixWorld); }
  withRoot(RITS_ROOT,buildRITS); buildRITIFibre(); buildRITIPairs();
  /* --- Canalització principal: tubs de Ø50 mm (RX), interromputs pels registres secundaris --- */
  /* cada tram entra DINS dins dels registres secundaris (parets de 25 mm a y+0,95 i y+2,65) */
  const breaks=[[2.2,3.975+DINS],...FLOORS.map(f=>[yb(f)+2.625-DINS, f<NF?yb(f+1)+0.975+DINS:yb(ROOF)-0.04])];
  for(const [k,x] of Object.entries(RX)) for(const [y0,y1] of breaks)
    tube('canal_principal',[[x,y0,RZ],[x,y1,RZ]],RPR,{tubeSvc:k.replace(/\d/,''), mouth:2});
  /* --- Registres secundaris --- */
  /* càrrega de 75 Ω en una femella lliure del derivador (final de línia i derivacions sense habitatge) */
  const derLoad=(f,c,port,y)=>{ const q=modelPoint('deriv',port), x=DER[c]+(q?q.x:DPX[port]), el=`deriv_${f}`;
    if(MODELS.carrega?.scene){ const mc=placeModel('carrega',el,x,y+1.523,-4.706,{},[Math.PI,0,0]); if(mc[0]) addProxy(mc[0],new THREE.BoxGeometry(0.024,0.036,0.024).translate(x,y+1.509,-4.706)); }
    else iCyl(el,0.006,0.02,x,y+1.513,-4.706,0x222222,'y',{pick:false}); };
  for(const f of FLOORS){
    const y=yb(f);
    regBox(`rs_${f}`,1.3,1.7,0.4,0.95,y+1.8,-4.55,C.reg,C.regLid);
    buildSecTrunk(f,C);
    for(const c of ['a','b']){
      if(MODELS.deriv?.scene){
        const ms=placeModel('deriv',`deriv_${f}`,DER[c],y+1.55,-4.715);
        /* valor de derivació i referència d'aquesta planta, a la posició que tenen a la serigrafia del plànol */
        for(const [txt,dx,dy,w] of [[`${TAPF[f].db}dB`,-0.0276,-0.0033,0.0072],[`${TAPF[f].ref}/F 4D`,0.0314,-0.0003,0.0186]]){
          const tm=rPlane(`deriv_${f}`,w,0.0026,V(DER[c]+dx,y+1.55+dy,-4.715+0.0186),V(0,0,1),tapText(txt,Math.round(w*20000),52),{decal:true});
          tm.material.transparent=true; tm.material.depthWrite=false; tm.material.alphaTest=0.01; tm.renderOrder=1; }
        const pg=new THREE.BoxGeometry(0.14,0.12,0.08); pg.translate(DER[c],y+1.55,-4.706);
        addProxy(ms[0],pg);
      } else {
        iBox(`deriv_${f}`,0.109,0.054,0.018,DER[c],y+1.55,-4.706,0xD7DCE2);                            // reserva: 109 × 54 × 18 mm
      }
      /* connectors F dels cables (la femella del port és al model del derivador); DERPORT: on comença cada cable */
      const ports=DERPORT[`${f}${c}`]={}, us={t1:'A',t2:'D',t3:'C',t4:'B'};
      for(const name of ['in','out','t1','t2','t3','t4']){
        if((name==='out' && f===1) || (us[name] && !SIDES.includes(us[name]))){ derLoad(f,c,name,y); continue; }   // càrrega en lloc de cable
        const mp=modelPoint('deriv',name), q=mp||{x:DPX[name], y:-0.0267, z:0.009};
        const tip=V(DER[c]+q.x,y+1.55+q.y,-4.715+q.z), dir=V(0,-1,0);
        const el=us[name]?`xs_rtv_${f}${us[name]}`:'xd_rtv';
        ports[name]=coaxPlug(el,tip.addScaledVector(dir,-0.004),dir);
      }
    }
    /* caixa de segregació de fibra a la placa del fons; premsaestopes: distribució per sota i per dalt, escomeses per dalt */
    if(!CONF.star){
    openCseg(f);   // base, porta practicable i interior (js/interiors.js)
    for(const dy of [-0.07,0.07]) rBox(`cseg_${f}`,CSEG.x-0.07,CSEG.x+0.07,y+CSEG.y+dy-0.01,y+CSEG.y+dy+0.01,-4.725,CSEG.zb,0xB9BEC2,'galv');
    { const gl=[], cy=new THREE.CylinderGeometry(0.0065,0.0065,0.012,12), M=(x,yy)=>new THREE.Matrix4().makeTranslation(x,yy,CSEG.gz);
      for(const x of SIDES.map(k=>CSEG.gx[k])) gl.push([cy,M(x,y+CSEG.y+CSEG.hh+0.006),0x3A3F45]);
      ictMesh(mergeParts(gl),0xFFFFFF,`cseg_${f}`,{std:{roughness:0.8,metalness:0,vertexColors:true}}); } }
    /* punt de distribució de parells: regleta Krone de 10 parells sobre placa (entrada per sota des del sangrat, sortida per dalt) */
    rBox(`bucle_${f}`,RSK.x-0.085,RSK.x+0.085,y+RSK.y-0.04,y+RSK.y+0.04,-4.725,-4.715,0xB9BEC2,'galv',{pick:true});
    kroneModule(`bucle_${f}`,RSK.x,y+RSK.y,-4.715);
  }
  buildPairRiser();
  /* --- El sistema de captació (torre, antenes, parabòlica), l'enllaç superior i el RITS es construeixen a antenes.js i rits.js --- */
  /* --- Xarxa de distribució de RTV (2 cables, de dalt a baix) ---
     entrada: baixa del tub superior, passa per davant del derivador i fa un bucle (radi 33 mm) per entrar al port per sota;
     sortida: baixa 2 cm, gira endavant per sota dels carrils i torna a la seva posició dins del tub inferior. */
  const inRS=(c,y)=>{ const [tx,tz]=RISE[c], p=DERPORT[`${y/3}${c}`].in, x=p.x, yl=y+RSW.yLoop;
    return [[tx,y+2.05,tz],[x,y+1.80,RSW.zIn],[x,yl,RSW.zIn],[x,yl,RSW.zP],p]; };
  const outRS=(c,y)=>{ const [tx,tz]=RISE[c], p=DERPORT[`${y/3}${c}`].out, x=p.x, yl=y+RSW.yLoop;
    const d=Math.abs(x-tx);   // desplaçament curt fins a la posició dins del tub (Ø50): en diagonal suau, no amb dues cantonades seguides
    return [p,[x,yl,RSW.zP],[x,yl,tz],...(d<1e-3?[]:d<0.07?[[tx,yl-0.12,tz]]:[[tx,yl,tz]])]; };
  for(const c of ['a','b']){
    const [tx,tz]=RISE[c];
    cable(`xd_rtv_${c}_${NF}`,'xd_rtv',[ritsW(RITS_EXIT[c].clone()),[tx,yb(ROOF)-0.2,tz],...inRS(c,yb(NF))],{from:'cap_mix', to:`deriv_${NF}`, via:'canal_principal'});
    for(const f of FLOORS.slice(0,-1).reverse()) cable(`xd_rtv_${c}_${f}`,'xd_rtv',[...outRS(c,yb(f+1)),...inRS(c,yb(f))],{from:`deriv_${f+1}`, to:`deriv_${f}`, via:'canal_principal'});
  }
  /* --- Xarxa de distribució de fibra (de baix a dalt): entra i surt de la caixa de segregació pels premsaestopes;
         a sobre de la caixa es desplaça a x = 0,80 arran de placa, per darrere dels carrils de dispersió --- */
  const [fx,fz]=RISE.fo, gz=CSEG.gz, xf=CSEG.xf;
  const foIn = y => [[fx,y+1.02,fz],[xf,y+1.22,gz],[xf,y+CSEG.y-CSEG.hh,gz]];
  const foOut= y => [[xf,y+CSEG.y+CSEG.hh,gz],[xf,y+1.74,gz],[fx,y+1.86,-4.70],[fx,y+2.42,-4.70],[fx,y+2.54,fz]];
  /* a la safata del RITI la fibra passa per sobre de la mànega de parells i arran de placa fins que aquesta ja ha pujat (x = 1,05) */
  const go=CTO_FO.out, ysf=2.036+CBL.pt50.d/2+0.002+(CONF.star?STARF.r:CBL.foDist.d/2), xsf=fx+0.30;
  if(CONF.star) for(const u of UNITS){ const [dx,dz]=STARF.pos[u.id], yt=ysf+dx, z=go[2]+dz, R=0.06;   // tots els cables fan el mateix camí, desplaçat
    cable(`xd_fo_${u.id}`,'xd_fo',[[go[0]+dx,go[1],z],[go[0]+dx,yt,z,R],[xsf+dx,yt,z,R],[fx+dx,yt,fz+dz,R],[fx+dx,yb(u.f)+1.10,fz+dz]],{from:'pi_fo', to:`rs_${u.f}`, via:'canal_principal'}); }
  else {
  cable('xd_fo_0','xd_fo',[go,[go[0],ysf,go[2]],[xsf,ysf,go[2]],[fx,ysf,fz],...foIn(3)],{from:'pi_fo', to:'cseg_1', via:'canal_principal'});
  for(const f of FLOORS.slice(0,-1)) cable(`xd_fo_${f}`,'xd_fo',[...foOut(yb(f)),...foIn(yb(f+1))],{from:`cseg_${f}`, to:`cseg_${f+1}`, via:'canal_principal'});
  }

  /* --- Per habitatge --- */
  for(const u of UNITS) buildUnit(u, C);
  flushMouths();
}

/* canalització secundària (RD 346/2011), a cada costat del distribuïdor (esquerra: A i D; dreta: B i C):
   - tram comunitari: 4 tubs de Ø25 mm (atén 2 PAU), un per servei, del registre secundari (cara x = 0,3 o 1,6) al
     registre de pas, pel sostre del distribuïdor. Entren al registre de pas per la cara lateral (z = RPS.zf).
   - registre de pas (tipus A, 360 × 360 × 120 mm) a la paret del distribuïdor (x = ±2), sobre la mitgera z = −5.
   - accés: 3 tubs de Ø25 mm per habitatge (RTV; parells i fibra; TBA) des del fons del registre de pas, per dins de la
     paret, fins al RTR. h1: alçada d'arribada al RTR (1.26, 1.52, 1.78); al registre de pas, 2.20–2.52. */
const CS_H2 = h1 => 2.2 + (h1-1.26)/0.26*0.16;
const CSR=0.0125;
const RPD=0.012;  // el registre de pas és poc fondo (12 cm): els tubs només hi entren 12 mm   // tubs de Ø25 mm
const CSC={rtv:{h:2.52,z:-4.55}, fo:{h:2.40,z:-4.45}, pt:{h:2.32,z:-4.62}, tba:{h:2.20,z:-4.55}};   // tram comunitari (alçada i z)
const RPS={x:1.94, y:2.36, z:-5.0, zf:-4.82, w:0.36, d:0.12, zA:-4.90};   // registre de pas (|x| del centre); zA: z dels tubs d'accés de A/B
const cscPath = (R,y,k) => { const c=CSC[k]; return [[R<0?0.335:1.565,y+c.h,c.z],[R*RPS.x,y+c.h,c.z],[R*RPS.x,y+c.h,RPS.zf-0.02-RPD]]; };
/* desplaçament d'un cable dins del tram comunitari (s: mig pas). x: cap al fons del registre de pas el de l'habitatge que
   gira primer (A, B), cap enfora el que passa per davant seu (D, C); y: més alt el que passa per sobre de les columnes dels
   altres dins del registre secundari; z: perpendicular a la corba del sostre (x → −z) respecte del cable de l'altre habitatge.
   Al tub d'accés, cscW: separats només en y i z (mai en la direcció d'una corba), conservant l'ordre en alçada. */
const cscV = (u,s,up) => { const vx=mx(u,ZM(u)?s:-s); return [vx, up?s:-s, XS(u)===1?-vx:vx]; };
const cscW = (u,up) => { const a=up?0.004:-0.004; return [0, a, ZM(u)?-a:a]; };
function buildSecTrunk(f, C){
  const y=yb(f);
  for(const [R,k] of [[-1,'e'],[1,'d']]){ if(!EL[`csc_${f}${k}`]) continue;   // costat sense habitatges
    for(const t of Object.keys(CSC)) tube(`csc_${f}${k}`,cscPath(R,y,t),CSR,{tubeSvc:t, R:RCS, mouth:2});
    /* registre de pas: caixa amb tapa cap al distribuïdor (−x a la dreta, +x a l'esquerra) */
    const el=`rps_${f}${k}`, yc=y+RPS.y, h=RPS.w, w=RPS.w, d=RPS.d, t=0.02, xc=R*RPS.x;
    iBox(el,t,h,w,R*(2.0-t/2),yc,RPS.z,C.reg);
    for(const sg of [-1,1]){ iBox(el,d,h,t,xc,yc,RPS.z+sg*(w/2-t/2),C.reg); iBox(el,d,t,w,xc,yc+sg*(h/2-t/2),RPS.z,C.reg); }
    iBox(el,0.03,h+0.02,w+0.02,R*(RPS.x-d/2-0.012),yc,RPS.z,C.regLid,{lidOf:el});
  }
}
/* PAU de fibra (Televes 231502) al RTR de l'habitatge u: origen (centre de la cara posterior), gir, cara ampla dels SC i
   punts del model (sc1…sc4, entrada_d, entrada_e). La sortida 1 cau sempre a X(-3.16), sigui quina sigui l'orientació. */
const PFD={sc1:[-0.04123,-0.05004,0.0235], sc2:[-0.02158,-0.05004,0.0235], entrada_d:[0.0597,0.02334,0.007], entrada_e:[-0.0597,0.02334,0.007]};
/* costat (en x de l'escena) per on l'escomesa entra al PAU de fibra: el de la seva baixada, a X(−2,96) */
const xsFoSide=(u,at)=>{ const x=mx(u,-2.96), d=at('entrada_d').x, e=at('entrada_e').x; return Math.sign((Math.abs(d-x)<Math.abs(e-x)?d-e:e-d)); };
function pauFoPos(u){
  const sz=SZ(u), rot=sz<0?Math.PI:0, q=new THREE.Quaternion().setFromAxisAngle(UP,rot);
  const pt=n=>(modelPoint('pauFo',n)||new THREE.Vector3(...PFD[n])).applyQuaternion(q);
  const PO=new THREE.Vector3(mx(u,-3.16),yb(u.f)+1.645,mz(u,-4.722)).sub(new THREE.Vector3(pt('sc1').x,0,0));
  return {PO, rot, side:new THREE.Vector3(sz<0?-1:1,0,0), at:n=>PO.clone().add(pt(n))};
}
/* PAU + repartidor de RTV (Televes 519534, sense logotip): 109 × 54 × 18 mm, cargolat a la paret del fons del RTR amb els
   sis connectors F cap avall (entrada, entrada carregada i 4 sortides, a 17 mm). El model no es reflecteix (serigrafia):
   a les vivendes C i D està girat 180°, així que l'ordre dels ports en x depèn de l'habitatge. at(n): boca del port n. */
const PRD={in:-0.0426, inc:-0.0256, o1:-0.0086, o2:0.0084, o3:0.0254, o4:0.0424};
/* habitatges de 3 i 4 dormitoris: PAU de 5 i 6 sortides (519535 i 519536, 176 × 54 × 18 mm). Ports mesurats sobre els plànols CAD */
const PRD5={in:-0.0766, o1:-0.0426, o2:-0.0256, o3:-0.0086, o4:0.0084, o5:0.0254, inc:0.0424}, PRD6={in:-0.0766, o1:-0.0426, o2:-0.0256, o3:-0.0086, o4:0.0084, o5:0.0254, o6:0.0423, inc:0.0763};
const pauRtvD = u => ({5:PRD5, 6:PRD6})[(u.nd||2)+2]||PRD;
const pauRtvK = u => ({5:'pauRtv5', 6:'pauRtv6'})[(u.nd||2)+2]||'pauRtv';
function pauRtvPos(u){
  const sz=SZ(u), rot=sz<0?Math.PI:0, q=new THREE.Quaternion().setFromAxisAngle(UP,rot);
  const T=pauRtvD(u), pt=n=>(modelPoint(pauRtvK(u),n)||new THREE.Vector3(T[n],-0.0267,0.009)).applyQuaternion(q);
  const PO=new THREE.Vector3(mx(u,-3.48),yb(u.f)+1.60,mz(u,-4.722));
  return {PO, rot, at:n=>PO.clone().add(pt(n))};
}
/* PAU de TBA coaxial: repartidor 2D de 5–1220 MHz (Televes 519602, sense logotip), 74 × 54 × 18 mm, cargolat a la paret
   del fons del RTR, sota el PAU de RTV, amb els tres connectors F cap avall: entrada (x −25,6 mm) i 2 sortides (8,4 i 25,4).
   Com el de RTV, no es reflecteix: a les vivendes C i D està girat 180°. at(n): boca del port n. */
const PTD={in:-0.0256, o1:0.0084, o2:0.0254};
function pauTbaPos(u){
  const sz=SZ(u), rot=sz<0?Math.PI:0, q=new THREE.Quaternion().setFromAxisAngle(UP,rot);
  const pt=n=>(modelPoint('pauTba',n)||new THREE.Vector3(PTD[n],-0.0267,0.009)).applyQuaternion(q);
  const PO=new THREE.Vector3(mx(u,-3.30),yb(u.f)+1.38,mz(u,-4.722));
  return {PO, rot, at:n=>PO.clone().add(pt(n))};
}
/* tub d'accés: del fons del registre de pas, per dins de la paret, fins al lateral del RTR */
function csPath(u, y, h1){
  const h2=y+CS_H2(h1), H1=y+h1, R=XS(u)===1 ? -1 : 1, zA=mz(u,RPS.zA), zr=mz(u,-4.58);
  return [[R*(1.98-RPD),h2,zA],[R*2.45,h2,zA],[R*2.45,H1,zr],[R*(2.725+DINS),H1,zr]];
}
function buildUnit(u, C){
  const y=yb(u.f), id=u.id, X=x=>mx(u,x), Z=z=>mz(u,z), sz=SZ(u);
  for(const [yy,svc] of [[1.78,'rtv'],[1.52,'all'],[1.26,'tba']]) tube(`cs_${id}`,csPath(u,y,yy),CSR,{tubeSvc:svc, R:RCS, mouth:2});
  /* registre de terminació de xarxa (C i D: tapa cap a -z) */
  regBox(`rtr_${id}`,1.0,0.8,0.3,X(-3.2),y+1.5,Z(-4.6),0xE9E6DF,0xF4F2EE,SZ(u));
  /* dispersió: dins del registre secundari, recorreguts ordenats (vegeu RSW); dins dels tubs, el camí del tub traslladat
     un vector fix (mateix radi de corba RCS), de manera que el cable no en surt ni a les corbes: v al tram comunitari
     (cscV, compartit amb l'altre habitatge del costat) i w al tub d'accés. Al registre de pas, el cable baixa pel lateral
     fins a la z del seu tub d'accés i gira cap al fons. */
  const R=XS(u)===1?-1:1, zA=mz(u,RPS.zA);
  const accIn=(ap,w)=>[...inTube(ap.slice(0,-1),w,RCS), ap[ap.length-1].map((q,i)=>q+w[i])];
  /* surt recte per la boca i gira fora del tub; si el tub d'accés és pràcticament a la mateixa alçada, sense vèrtex a la boca */
  const viaRPS=(k,v,ap,w)=>{ const c=inTube(cscPath(R,y,k).slice(1),v,RCS), m=[R*RPS.x+v[0],ap[0][1]+w[1],zA+w[2]];
    return [c[0], ...(Math.abs(c[1][1]-m[1])<0.01?[]:[c[1].slice(0,3)]), m, ...accIn(ap,w).slice(1)]; };
  const port={A:'t1',D:'t2',C:'t3',B:'t4'}[u.s];
  for(const c of ['a','b']){
    const up=(R<0)===(c==='a'), w=cscW(u,up), v=cscV(u,0.0037,up), tp=csPath(u,y,1.78), t=TAPR[c][port];
    /* la columna puja arran de placa (per darrere dels carrils de fibra i parells) i avança fins a la z del tub just a sota
       de la sortida (el tub de RTV és el més alt, a 2,52) */
    const pe=DERPORT[`${u.f}${c}`][port], x=pe.x, z0=t.fwd?RSW.zF:RSW.zP, zt=CSC.rtv.z+v[2], H=y+CSC.rtv.h+v[1];
    const rs=[pe, ...(t.fwd?[[x,y+1.475,RSW.zP],[x,y+1.445,z0]]:[]), [x,y+t.lane,z0],[t.col,y+t.lane,z0],[t.col,y+2.41,z0],[t.col,H-0.066,zt],[t.col,H,zt]];
    /* RTR: el cable 1 (blanc) va a l'entrada del PAU i el 2 (negre) a l'entrada carregada (reserva). Els ports miren avall:
       el cable baixa per davant del PAU, fa una U (radi 33 mm) i puja fins al connector. El que va més lluny baixa més endavant per no tocar l'altre. */
    const PR=pauRtvPos(u), E=PR.at(c==='a'?'in':'inc').add(V(0,0.004-FC_LENGTH,0)), yu=E.y-0.06;
    const far=Math.abs(PR.at(c==='a'?'in':'inc').x-tp[tp.length-1][0]) > Math.abs(PR.at(c==='a'?'inc':'in').x-tp[tp.length-1][0]), zf=E.z+sz*(far?0.084:0.068);
    const te=tp[tp.length-1][1]+w[1];                                                   // alçada d'entrada al RTR
    const tail = [[E.x,te,zf],[E.x,yu,zf],[E.x,yu,E.z],[E.x,E.y,E.z]];
    cable(`xs_rtv_${c}_${id}`, `xs_rtv_${id}`, [...rs,...viaRPS('rtv',v,tp,w),pastMouth(accIn(tp,w),0.07),...tail], {tram:'disp',tech:'coax',svc:'rtv',from:`deriv_${u.f}`, to:`pau_rtv_${id}`, via:`cs_${id}`});
  }
  /* fibra: de la caixa de segregació puja i va horitzontal a l'alçada del tub; entra al PAU de fibra pel pretallat lateral
     del costat del tub, amb un passacables de goma */
  { const gx=CSEG.gx[u.s], w=cscW(u,true), v=cscV(u,0.004,ZM(u)), tp=csPath(u,y,1.52), zt=CSC.fo.z+v[2], H=y+CSC.fo.h+v[1], dz=Math.abs(zt-CSEG.gz), E=tp[tp.length-1][1]+w[1];
    const pf=pauFoPos(u), ed=pf.at('entrada_d'), ee=pf.at('entrada_e'), en=Math.abs(ed.x-X(-2.96))<Math.abs(ee.x-X(-2.96))?ed:ee, out=Math.sign(X(-2.96)-en.x);
    /* en estrella no hi ha caixa: el cable surt del feix de la vertical, avança fins a la z del tub i puja */
    const sp=CONF.star&&STARF?STARF.pos[id]:null, st=sp ? (([x,z])=>[[x,y+1.10,z],[x,y+1.18,z],[gx,y+1.45,zt]])([RISE.fo[0]+sp[0],RISE.fo[1]+sp[1]])
      : [[gx,y+CSEG.y+CSEG.hh,CSEG.gz],[gx,y+1.72,CSEG.gz],[gx,y+1.72+dz,zt]];
    rCyl(`pau_fo_${id}`,0.0036,0.003,V(en.x+out*0.001,en.y,en.z),V(1,0,0),0x2A2D31,'rubber',{r2:0.0036});
    cable(`xs_fo_${id}`, `xs_fo_${id}`, [...st,[gx,H,zt],...viaRPS('fo',v,tp,w),pastMouth(accIn(tp,w),0.055),
      [X(-2.96),E,en.z],[X(-2.96),en.y,en.z],[en.x-out*0.008,en.y,en.z]], {tram:'disp',tech:'fo',svc:'fo',from:sp?`rs_${u.f}`:`cseg_${u.f}`, to:`pau_fo_${id}`, via:`cs_${id}`}); }
  /* parells: escomesa de 2 parells des de la sortida (part de dalt) de la regleta; la del D passa per darrere de les del
     C i el B, i la del B per sobre de la columna del C */
  { const kx=krX(RSK.x,2*'ABCD'.indexOf(u.s)+1.5), w=cscW(u,false), v=cscV(u,0.004,(R<0)===ZM(u)), tp=csPath(u,y,1.52), zt=CSC.pt.z+v[2], H=y+CSC.pt.h+v[1], E=tp[tp.length-1][1]+w[1];
    const z0=-4.69, pp=X(-2.86);   // parells 1-2 (A), 3-4 (B), 5-6 (C), 7-8 (D); el 9 i el 10 lliures
    const col = u.s==='D' ? [[kx,y+2.20,z0],[kx,y+2.23,-4.66],[kx,H,-4.66],[1.28,H,-4.66],[1.22,H,zt]]
              : (yy=>[[kx,y+yy,z0],[kx,y+yy+Math.abs(zt-z0),zt],[kx,H,zt]])(u.s==='C'?2.16:2.00);
    cable(`xs_pt_${id}`, `xs_pt_${id}`, [[kx,y+RSK.y+0.014,z0],...col,...viaRPS('pt',v,tp,w),pastMouth(accIn(tp,w),0.045),[pp,E,Z(-4.705)],[pp,y+1.69,Z(-4.712)]], {tram:'disp',tech:'pt',svc:'pt',from:`bucle_${u.f}`, to:`pau_pt_${id}`, via:`cs_${id}`}); }
  buildInterior(u);
}

/* Posició dels registres de presa (disposició A; B reflectit).
   x, z: centre del registre; dir: cap on mira la placa (+1 → +z, -1 → -z) */
const PPOS = {
  dat_cuina:{x:-6.85,z:-1.89,dir:-1}, rtv_cuina:{x:-7.2,z:-1.89,dir:-1},
  tba_sala:{x:-7.4,z:-1.71,dir:1}, rtv_sala:{x:-6.95,z:-1.71,dir:1}, dat_sala:{x:-6.3,z:-1.71,dir:1}, fo_sala:{x:-5.92,z:-1.71,dir:1},
  rtv_d2:{x:-4.0,z:-2.11,dir:1}, dat_d2:{x:-3.83,z:-2.11,dir:1},
  rtv_d1:{x:-4.2,z:1.69,dir:1}, tba_d1:{x:-3.88,z:1.69,dir:1}, dat_d1:{x:-3.5,z:1.69,dir:1}
};
/* desplaçament (m) cap al fons respecte de la disposició A de l'edifici: dw, envà principal i el que s'hi recolza als dormitoris;
   db, sala, cuina i bany. A l'edifici són 0; les cases, més fondes, els canvien (js/cases.js) */
/* sx, sz: la sala; kx: la cuina; px: el dormitori principal i l'ordinador. Són els de les plantes tipus de l'edifici (js/coaxial.js) */
const HAB={dw:0, db:0, sx:0, sz:0, kx:0, px:0};
function dedupe(pts){ const o=[]; for(const p of pts){ const l=o[o.length-1]; if(!l || Math.hypot(l[0]-p[0],l[1]-p[1],l[2]-p[2])>1e-4) o.push(p); } return o; }

/* multiplexor passiu RJ45 de l'RTR (1 entrada, 8 sortides telefòniques i 1 sortida ADSL), 142 × 60 × 24 mm.
   Disposició del frontal en mm des de la cantonada superior esquerra; MUXJ() retorna [lx, ly] en metres des del centre. */
const MUX={W:0.142, H:0.06, D:0.024, cols:[17,37,57,77], rows:[20,42], rx:118, ry:{adsl:17, line:42}};
const MUXJ = n => { const mp=modelPoint('mux', typeof n==='number' ? 'j'+n : n); if(mp) return [mp.x,mp.y];   // boques del model glTF
  return n==='line' ? [(MUX.rx-71)/1000,(30-MUX.ry.line)/1000] : n==='adsl' ? [(MUX.rx-71)/1000,(30-MUX.ry.adsl)/1000]
                 : [(MUX.cols[(n-1)%4]-71)/1000,(30-MUX.rows[Math.floor((n-1)/4)])/1000]; };
/* cables interiors de parells trenats a l'RTR: a les BAT dobles de la sala i del dormitori 1, una boca és de telefonia
   (sortida del multiplexor) i l'altra de dades (latiguillo de l'encaminador); la resta queden lliures amb el connector RJ45 */
const MUXOUT={dat_sala_a:1, dat_d1_a:2};
const PATCHED={dat_sala_b:-2.95, dat_d1_b:-2.77};
const FREEEND={dat_cuina:-2.88, dat_d2:-2.85};
let MUX_TEX=null;
function muxTex(){ return MUX_TEX ||= canvasTex(568,240,(g,w,h)=>{ const k=4;
  g.fillStyle='#2C2E31'; g.fillRect(0,0,w,h); g.strokeStyle='#45484C'; g.lineWidth=6; g.strokeRect(3,3,w-6,h-6);
  const jack=(xm,ym)=>{ const x=xm*k, y=ym*k; g.fillStyle='#4A4D51'; g.fillRect(x-30,y-26,60,50); g.fillStyle='#0E0F10'; g.fillRect(x-24,y-20,48,38);
    g.fillStyle='#C9A13A'; for(let i=0;i<8;i++) g.fillRect(x-17+i*4.6,y-18,2.4,10); g.fillStyle='#0E0F10'; g.fillRect(x-8,y+14,16,8); };
  g.fillStyle='#8D9196'; g.font='600 20px Arial, sans-serif'; g.textAlign='center'; g.textBaseline='middle';
  MUX.rows.forEach((ry,r)=>MUX.cols.forEach((cx,c)=>{ jack(cx,ry); g.fillText('☎ '+(r*4+c+1), cx*k, (ry+9.5)*k); }));
  g.fillStyle='#36393C'; g.fillRect((MUX.rx-14)*k,5*k,28*k,51*k); g.strokeStyle='#5A5E62'; g.lineWidth=3; g.strokeRect((MUX.rx-14)*k,5*k,28*k,51*k);
  jack(MUX.rx,MUX.ry.adsl); jack(MUX.rx,MUX.ry.line);
  g.fillStyle='#8D9196'; g.font='600 16px Arial, sans-serif'; g.fillText('ADSL Out',(MUX.rx)*k,(MUX.ry.adsl+10)*k); g.fillText('Line In',(MUX.rx)*k,(MUX.ry.line+10)*k); }); }
/* ---------- connector RJ45 mascle (8P8C) ----------
   Mides reals: cos transparent d'11,7 mm d'ample, 6,6–8 mm d'alt i 21 mm de llarg; 8 contactes daurats a 1,02 mm de pas
   al costat oposat a la pestanya; conductors visibles a dins (codi T568B); pestanya de retenció; caputxó (bota) de protecció.
   Es fusiona en tres malles (cos, contactes i conductors, caputxó) per no carregar el dibuix. */
function mergeParts(list){
  const pos=[], nor=[], col=[], c=new THREE.Color();
  for(const [g0,m,hex] of list){ const g=g0.index?g0.toNonIndexed():g0.clone(); g.applyMatrix4(m);
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    if(hex!==undefined){ c.setHex(hex); for(let i=0;i<g.attributes.position.count;i++) col.push(c.r,c.g,c.b); } }
  const out=new THREE.BufferGeometry(); out.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); out.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
  if(col.length) out.setAttribute('color',new THREE.Float32BufferAttribute(col,3)); return out; }
const T568B=[0xF3D2B0,0xF07F14,0xD3EBCB,0x1F5FD0,0xCCD8F2,0x2E9B3F,0xE6D3BE,0x7A4A21];
const RJ={W:0.0117, H:0.0066, Hr:0.008, Lf:0.0135, L:0.021, out:0.041};
let RJ_GEO=null;
function rj45Geos(){
  if(RJ_GEO) return RJ_GEO;
  const B=(w,h,d)=>new THREE.BoxGeometry(w,h,d), M=(x,y,z,rx=0)=>new THREE.Matrix4().makeRotationX(rx).setPosition(x,y,z), {W,H,Hr,Lf,L}=RJ;
  const la=0.22, ll=0.013;
  const body=mergeParts([[B(W,H,Lf),M(0,0,Lf/2)],[B(W,Hr,L-Lf),M(0,(Hr-H)/2,(Lf+L)/2)],
    [B(0.0062,0.0009,ll),M(0,H/2+0.0006+Math.sin(la)*ll/2,0.0025+Math.cos(la)*ll/2,-la)],                // pestanya de retenció
    [B(0.0062,0.0016,0.002),M(0,H/2+0.0006,0.0018)]]);
  const parts=[];
  for(let i=0;i<8;i++){ const x=(i-3.5)*0.00102;
    parts.push([B(0.0007,0.0016,0.0035),M(x,-H/2+0.0005,0.0026),0xD9B44A]);                               // contacte daurat
    parts.push([B(0.0008,0.0008,0.0125),M(x,-0.0004,0.0115),T568B[i]]); }                                 // conductor
  parts.push([B(W-0.0016,0.0016,0.0028),M(0,-H/2+0.0012,0.0145),0xBFC5C9]);                                // falca de crimpat
  const det=mergeParts(parts);
  /* caputxó: cos rectangular i cua cònica de 16 mm que s'estreny fins al diàmetre del cable (Ø6,8 mm, cobreix el Cat 6 de Ø6,2) */
  const cyl=new THREE.CylinderGeometry(0.0034,0.0047,0.016,24);
  const boot=mergeParts([[B(0.0102,0.0088,0.006),M(0,(Hr-H)/2,L+0.003)],[cyl,new THREE.Matrix4().makeRotationX(Math.PI/2).setPosition(0,(Hr-H)/2,L+0.014)]]);
  return RJ_GEO={body,det,boot};
}
/* tip: punta del connector (on toca els contactes de la boca); dir: sentit d'inserció; up: costat de la pestanya.
   Retorna el punt on comença el cable (darrere del caputxó). */
function rj45(el, tip, dir, up, boot=0x8E949A){
  const z=dir.clone().normalize().negate(), yv=up.clone().sub(z.clone().multiplyScalar(up.dot(z))).normalize(), x=new THREE.Vector3().crossVectors(yv,z);
  const Mw=new THREE.Matrix4().makeBasis(x,yv,z).setPosition(tip), G0=rj45Geos();
  ictMesh(G0.body.clone().applyMatrix4(Mw),0xE4EDF1,el,{std:{roughness:0.12,metalness:0},opacity:0.55});
  ictMesh(G0.det.clone().applyMatrix4(Mw),0xFFFFFF,el,{std:{roughness:0.35,metalness:0.35,vertexColors:true}});
  ictMesh(G0.boot.clone().applyMatrix4(Mw),boot,el,{std:{roughness:0.6,metalness:0}});
  return new THREE.Vector3(0,(RJ.Hr-RJ.H)/2,RJ.out).applyMatrix4(Mw).toArray();   // eix de la cua del caputxó
}
/* empalmament RJ45 femella-femella vertical (uneix dos connectors mascles) */
function rj45Coupler(el,x,y,z){
  iBox(el,0.0165,0.03,0.0145,x,y,z,0x2A2D31,{pick:false});
  for(const s of [-1,1]) iBox(el,0.0125,0.0012,0.0085,x,y+s*0.0151,z,0x0E0F10,{pick:false});
}
/* rectangle arrodonit extrudit (centrat), per a caixes de plàstic i mobiliari */
function rrectGeo(w,h,d,r,bev,holes,seg){
  bev=Math.min(bev,w*0.24,h*0.24,d*0.24);
  const s=new THREE.Shape(), x=-w/2+bev, y=-h/2+bev, W=w-2*bev, H=h-2*bev, R=Math.max(0.0005,Math.min(r-bev,W*0.48,H*0.48));
  s.moveTo(x+R,y); s.lineTo(x+W-R,y); s.quadraticCurveTo(x+W,y,x+W,y+R); s.lineTo(x+W,y+H-R); s.quadraticCurveTo(x+W,y+H,x+W-R,y+H);
  s.lineTo(x+R,y+H); s.quadraticCurveTo(x,y+H,x,y+H-R); s.lineTo(x,y+R); s.quadraticCurveTo(x,y,x+R,y);
  for(const [hx,hy,hr] of holes||[]){ const h=new THREE.Path(); h.absarc(hx,hy,hr+bev,0,Math.PI*2,true); s.holes.push(h); }   // forats passants (el bisell els arrodoneix)
  const bs=seg?seg[0]:3, cs=seg?seg[1]:(holes?28:6);
  const g=new THREE.ExtrudeGeometry(s,{depth:Math.max(0.0005,d-2*bev), bevelEnabled:bev>0, bevelThickness:bev, bevelSize:bev, bevelSegments:bs, curveSegments:cs}); g.center(); return g; }
let PC_SCR_TEX=null, TV_SCR_TEX=null;
function pcScreenTex(){
  if(PC_SCR_TEX) return PC_SCR_TEX;
  let ctx, W=640, H=400;
  PC_SCR_TEX=canvasTex(W,H,(g,w,h)=>{
    ctx=g; g.save(); g.scale(2,2);
    const sw=w/2, sh=h/2;
    const gr=g.createLinearGradient(0,0,sw,sh); gr.addColorStop(0,'#0F1D30'); gr.addColorStop(1,'#1B3252'); g.fillStyle=gr; g.fillRect(0,0,sw,sh);
    g.fillStyle='#141C26'; g.fillRect(26,20,185,132); g.fillStyle='#23344A'; g.fillRect(26,20,185,16);
    for(let i=0;i<3;i++){ g.fillStyle=['#E06C75','#E5C07B','#98C379'][i]; g.beginPath(); g.arc(36+i*10,28,3,0,Math.PI*2); g.fill(); }
    g.fillStyle='#56B6C2'; g.fillRect(36,48,68,6); g.fillStyle='#98C379'; g.fillRect(36,62,110,5);
    g.fillStyle='#61AFEF'; g.fillRect(46,74,92,5); g.fillStyle='#C678DD'; g.fillRect(46,86,76,5);
    g.fillStyle='#ABB2BF'; g.fillRect(36,98,130,5); g.fillRect(36,110,85,5); g.fillStyle='#61AFEF'; g.fillRect(36,124,52,5);
    g.fillStyle='#192638'; g.fillRect(222,108,78,62); g.strokeStyle='#3B82F6'; g.lineWidth=2; g.beginPath(); g.moveTo(230,158); g.lineTo(246,140); g.lineTo(260,148); g.lineTo(278,122); g.lineTo(292,130); g.stroke();
    g.fillStyle='rgba(10,14,20,0.85)'; g.fillRect(0,sh-18,sw,18);
    g.fillStyle='#3B82F6'; g.fillRect(10,sh-13,10,8); g.fillStyle='#94A3B8'; g.fillRect(28,sh-11,22,4); g.fillRect(56,sh-11,22,4); g.fillRect(sw-34,sh-11,24,4);
    g.restore();
  });
  if(location.protocol!=='file:'){
    const img=new Image();
    img.onload=()=>{
      const th=182, tw=Math.round(th*img.naturalWidth/Math.max(1,img.naturalHeight));
      ctx.drawImage(img, W-22-tw, 20, tw, th);
      PC_SCR_TEX.needsUpdate=true; if(renderer) invalidate();
    };
    img.src='models/pc_logo.png';
  }
  return PC_SCR_TEX;
}
function tvScreenTex(){ return TV_SCR_TEX ||= canvasTex(384,216,(g,w,h)=>{
  const gr=g.createLinearGradient(0,0,0,h); gr.addColorStop(0,'#0C1829'); gr.addColorStop(0.55,'#1E3A5F'); gr.addColorStop(0.75,'#3E5C76'); gr.addColorStop(1,'#101923');
  g.fillStyle=gr; g.fillRect(0,0,w,h);
  g.fillStyle='#1A2E44'; g.beginPath(); g.moveTo(0,156); g.lineTo(68,108); g.lineTo(132,138); g.lineTo(214,88); g.lineTo(298,134); g.lineTo(352,102); g.lineTo(w,128); g.lineTo(w,h); g.lineTo(0,h); g.fill();
  g.fillStyle='#122030'; g.beginPath(); g.moveTo(0,168); g.lineTo(95,128); g.lineTo(180,152); g.lineTo(276,118); g.lineTo(w,148); g.lineTo(w,h); g.lineTo(0,h); g.fill();
  g.fillStyle='rgba(255,214,138,0.28)'; g.beginPath(); g.arc(285,62,28,0,Math.PI*2); g.fill();
  g.fillStyle='rgba(255,235,180,0.85)'; g.beginPath(); g.arc(285,62,12,0,Math.PI*2); g.fill();
  g.fillStyle='rgba(12,16,24,0.68)'; g.fillRect(18,h-42,w-36,28);
  g.fillStyle='#38BDF8'; g.fillRect(28,h-34,34,12); g.fillStyle='#E2E8F0'; g.fillRect(72,h-33,96,5); g.fillStyle='#94A3B8'; g.fillRect(72,h-24,62,4);
  for(let i=0;i<3;i++){ g.fillStyle=i===0?'#38BDF8':'rgba(255,255,255,0.22)'; g.fillRect(w-108+i*28,h-34,22,12); }
}); }
/* ---------- base d'accés terminal (BAT) ----------
   Placa blanca quadrada amb els connectors, com les preses comercials: RJ45 simple o doble, RTV (TV mascle + SAT femella,
   serigrafiats), coaxial de TBA (CATV, sense serigrafia) i òptica (allotjament quadrat amb l'adaptador SC/APC).
   Coordenades locals de la placa: x cap a la dreta de qui la mira de cara, y amunt, z sortint de la paret (z = 0 al centre
   del registre de presa). Es fusiona en una sola malla amb colors per vèrtex. Desa les boques a BATP[el] i retorna la boca
   de l'adaptador òptic (fo). */
const BATP={};                                                  // boques de cada BAT: {p (punt del frontal), n, t}
/* mides reals (m): placa de 80 × 80 mm i 10 mm de gruix, recolzada al frontal del registre de presa (z = BATZ) */
const BATZ=0.04, BATT=0.01, BATW=0.08, BATC={plate:0xF7F7F4, bezel:0xEDEDE9, step:0xE2E2DD, hole:0x2C2E31, strip:0x4A4D52, gold:0xD9B44A, pin:0x9A948F, ni:0xC9CCCF, cni:0x9A9FA5};
/* boca RJ45 en mm, centrada en el connector mascle (11,7 × 6,6 mm): cos a dalt (contactes) i ranures de la pestanya a baix */
const RJ45_OPEN=[[-6.1,3.6],[6.1,3.6],[6.1,-3.5],[4.7,-3.5],[4.7,-5.3],[3.4,-5.3],[3.4,-7.2],[-3.4,-7.2],[-3.4,-5.3],[-4.7,-5.3],[-4.7,-3.5],[-6.1,-3.5]];
function batPlate(el,t,dbl,C,N,ends=[]){
  const Rv=new THREE.Vector3().crossVectors(UP,N).normalize(), Mw=new THREE.Matrix4().makeBasis(Rv,UP,N).setPosition(C);
  const parts=[], LC={A:[],B:[]}, T=(x,y,z)=>Mw.clone().multiply(new THREE.Matrix4().makeTranslation(x,y,z)), RX=new THREE.Matrix4().makeRotationX(Math.PI/2);
  let to=LC.B; const add=(g,x,y,z,hex)=>{ parts.push([g,T(x,y,z),hex]); to?.push([g,at4(x,y,z),hex]); }, ports=BATP[el]=[], port=(x,y,z,t)=>ports.push({p:new THREE.Vector3(x,y,z).applyMatrix4(Mw), n:N.clone(), t});
  const cyl=(r,h,x,y,z,hex,seg=28)=>{ const g=new THREE.CylinderGeometry(r,r,h,seg); parts.push([g,T(x,y,z).multiply(RX),hex]); to?.push([g,at4(x,y,z).multiply(RX),hex]); };
  const shape=(pts,d,x,y,z,hex)=>{ const g=new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([a,b])=>new THREE.Vector2(a/1000,b/1000))),{depth:d,bevelEnabled:false}); add(g,x,y,z,hex); };
  const F=BATZ+BATT;                                                                     // frontal de la placa
  const CX = t==='rtv' ? [[-0.015,0,true],[0.015,0,false]] : t==='tba' ? [[-0.0165,0,true],[0.0165,0,false]] : [];
  to=CX.length?LC.A:null;                                                                // A: el que va amb la placa; B: el mecanisme (js/interiors.js)
  add(rrectGeo(BATW,BATW,BATT,0.006,0.001,CX.map(([x,y])=>[x,y,0.0065])),0,0,F-BATT/2,BATC.plate);   // placa (amb els forats de les preses coaxials)
  to=LC.B;
  const ring=(ro,ri,d,x,y,z,hex)=>{ const sh=new THREE.Shape(); sh.absarc(0,0,ro,0,Math.PI*2,false); const h=new THREE.Path(); h.absarc(0,0,ri,0,Math.PI*2,true); sh.holes.push(h);
    add(new THREE.ExtrudeGeometry(sh,{depth:d,bevelEnabled:false,curveSegments:24}),x,y,z-d,hex); };          // anell extrudit cap endins; z = cara de davant
  const jack=(cx,cy)=>{                                                                  // mòdul RJ45 (femella 8P8C) de 15 × 18 mm
    const py=cy+0.0018;                                                                  // centre del connector mascle
    add(rrectGeo(0.015,0.018,0.0025,0.0018,0.0004),cx,cy,F+0.00125,BATC.bezel);
    add(rrectGeo(0.0136,0.0166,0.0005,0.0014,0),cx,cy,F+0.00275,BATC.step);
    shape(RJ45_OPEN,0.0003,cx,py,F+0.003,BATC.hole);
    add(new THREE.BoxGeometry(0.009,0.0018,0.0003),cx,py+0.0025,F+0.00345,BATC.strip);
    for(let i=0;i<8;i++) add(new THREE.BoxGeometry(0.0006,0.0014,0.0003),cx+(i-3.5)*0.00102,py+0.0025,F+0.00375,BATC.gold);   // contactes a 1,02 mm de pas
    port(cx,py,F+0.003-0.013,'rj45'); };                                                 // el mascle hi entra 13 mm
  /* presa coaxial enrasada: forat de Ø13 mm amb l'insert fosc, el conductor exterior i el contacte central a dins, sense res que sobresurti */
  const coax=(cx,cy,male)=>{
    ring(0.0065,0.0048,0.008,cx,cy,F-0.0008,BATC.hole);                                  // insert de plàstic fosc
    cyl(0.0048,0.0004,cx,cy,F-0.0088,BATC.hole);                                          // fons
    if(male){ ring(0.0034,0.0025,0.006,cx,cy,F-0.002,BATC.cni); cyl(0.0006,0.005,cx,cy,F-0.0055,BATC.pin,12); }      // TV: conductor exterior i pin central
    else { ring(0.0042,0.0021,0.006,cx,cy,F-0.0015,BATC.cni); cyl(0.0021,0.0004,cx,cy,F-0.0075,BATC.hole,16); cyl(0.0005,0.004,cx,cy,F-0.0058,BATC.pin,12); }   // SAT: rosca F i contacte
    port(cx,cy,F,male?'tv':'sat'); };
  if(t==='rtv'){ to=LC.A;                                                                // caràtula Televes 5440: anell en relleu a cada boca i cargol central
    for(const [x,y] of CX) ring(0.0079,0.0065,0.0009,x,y,F+0.0007,BATC.bezel);
    cyl(0.0033,0.0012,0,0,F+0.0004,BATC.ni); for(const [w,h] of [[0.0042,0.0007],[0.0007,0.0042]]) add(new THREE.BoxGeometry(w,h,0.0002),0,0,F+0.00105,BATC.strip); to=LC.B; }
  let fo=null;
  if(t==='dat'){ for(const x of (dbl?[-0.0105,0.0105]:[0])) jack(x,0); }
  else if(CX.length){ for(const [x,y,male] of CX) coax(x,y,male); }
  else if(t==='fo'){                                                                     // allotjament per a l'adaptador SC/APC (brida de 15,5 × 11 mm)
    add(rrectGeo(0.022,0.02,0.0025,0.002,0.0004),0,0,F+0.00125,BATC.bezel);
    shape([[-8.25,-5.9],[8.25,-5.9],[8.25,5.9],[2,5.9],[2,7.4],[-2,7.4],[-2,5.9],[-8.25,5.9]],0.0003,0,0,F+0.0025,BATC.hole);
    fo=new THREE.Vector3(0,0,F+0.0028+0.0032).applyMatrix4(Mw); }                        // la brida (3,2 mm) recolza a l'allotjament
  const n0=G.meshes.length, labels=[], m=ictMesh(mergeParts(parts),0xFFFFFF,el,{std:{roughness:0.45,metalness:0,vertexColors:true}});
  addProxy(m,new THREE.BoxGeometry(0.14,0.14,0.08).applyMatrix4(T(0,0,F)));
  /* serigrafia: text sobre fons transparent (pren el to de la placa) */
  const lbl=(txt,x,y,w,h,fs)=>{ const pos=new THREE.Vector3(x,y,F+0.0002).applyMatrix4(Mw), pw=Math.round(w/h*64);
    const tx=_texCache['bat:'+txt] ||= canvasTex(pw*4,256,g=>{ g.fillStyle='#2A2A2A'; g.textAlign='center'; g.textBaseline='middle'; g.font=`500 ${fs}px Arial, sans-serif`; g.fillText(txt,pw*2,132); });
    labels.push([tx,x,y,w,h]); rPlane(el,w,h,pos,N,tx,{opacity:0.999}); };
  if(t==='rtv'){ lbl('TV/R',-0.015,0.014,0.014,0.0050,200); lbl('SAT',0.015,0.014,0.014,0.0050,200); }
  if(t==='fo') lbl('FO  ⚠ Làser',0,0.0215,0.04,0.0075,150);
  openBat(el,t,dbl,Mw,LC,G.meshes.slice(n0),ends,labels);
  return fo;
}
function buildInterior(u){
  const y=yb(u.f), U=u.id, X=x=>mx(u,x), Z=z=>mz(u,z), sz=SZ(u), XB=x=>X(x-HAB.db+HAB.sx), ZS=z=>Z(z+HAB.sz), XP=x=>X(x+HAB.px), DI=distOf(u);   // XB, ZS: equips de la sala; XP: ordinador
  /* PAU i elements dins del RTR */
  /* PAU + repartidor de RTV (Televes 519534, 519535 o 519536): entrada ← cable 1 (blanc), entrada carregada ← cable 2 (negre, en reserva),
     4 sortides → preses. Les sortides s'assignen d'esquerra a dreta (coordenades lògiques) a cuina, sala, dormitori 2 i 1. */
  const SZV=V(0,0,sz);
  const P0=`pau_rtv_${U}`, PR=pauRtvPos(u);
  const PK=pauRtvK(u), PW=PK==='pauRtv'?0.109:0.176;
  if(MODELS[PK].scene){
    const ms=placeModel(PK,P0,PR.PO.x,PR.PO.y,PR.PO.z,{},PR.rot);
    addProxy(ms[0],new THREE.BoxGeometry(PW+0.03,0.10,0.05).translate(PR.PO.x,PR.PO.y-0.01,PR.PO.z+sz*0.02));                  // zona de selecció
  } else {
    iBox(P0,PW,0.0263,0.018,PR.PO.x,PR.PO.y,PR.PO.z+sz*0.009,0xC2C6C9);                                                       // reserva: cos de 109 (o 176) × 54 × 18 mm
    for(const n of Object.keys(pauRtvD(u))){ const b=PR.at(n).add(V(0,0.0145,0)); fFemale(P0,b,V(0,-1,0)); }
  }
  const pPlug=(el,n)=>coaxPlug(el,PR.at(n).add(V(0,0.004,0)),V(0,-1,0));
  pPlug(`xs_rtv_${U}`,'in'); pPlug(`xs_rtv_${U}`,'inc');                                     // connectors F dels cables de dispersió
  const outs=Object.keys(pauRtvD(u)).filter(n=>/^o/.test(n)).map(n=>[n,X(PR.at(n).x)]).sort((a,b)=>a[1]-b[1]);
  const RTVOUT={}, RTVTAIL={};
  DI.rtv.forEach((k,i)=>{ RTVOUT[k]=outs[i][1]; RTVTAIL[k]=pPlug(`xi_rtv_${U}`,outs[i][0]); });
  /* PAU de fibra òptica (Televes 231502, sense logotip): 119 × 94 × 33 mm, cargolat a la paret del fons del RTR.
     Sortides SC/APC per la base (1 i 2 davant, 3 i 4 darrere); porta els 2 adaptadors de sèrie a les sortides 1 i 2.
     La sortida 1 cau sempre a X(-3.16), sigui quina sigui l'orientació de l'habitatge. */
  const PF=`pau_fo_${U}`, {PO,rot:PFR,side:PSIDE,at:pfAt}=pauFoPos(u);
  openPauFo(u,PF,PO,PFR,PSIDE.x*(xsFoSide(u,pfAt)));   // base, tapa practicable i interior (js/interiors.js)
  const sc1=pfAt('sc1'), sc2=pfAt('sc2');
  const PF_TAIL=scPlug(`xi_fo_${U}`,scAdapter(PF,sc1,UP,PSIDE,true),V(0,-1,0),PSIDE);      // sortida 1 → fibra interior cap a la sala
  scAdapter(PF,sc2,UP,PSIDE,false);                                                            // sortida 2: en reserva, amb la tapa tancada
  /* PAU de TBA coaxial (repartidor 2D Televes 519602): entrada lliure amb càrrega 4061 (no hi ha operador de cable);
     les 2 sortides, d'esquerra a dreta (coordenades lògiques), cap a la sala i el dormitori 1 */
  const PT0=`div_tba_${U}`, PT=pauTbaPos(u);
  if(MODELS.pauTba.scene){
    const ms=placeModel('pauTba',PT0,PT.PO.x,PT.PO.y,PT.PO.z,{},PT.rot);
    addProxy(ms[0],new THREE.BoxGeometry(0.10,0.09,0.05).translate(PT.PO.x,PT.PO.y-0.01,PT.PO.z+sz*0.02));                  // zona de selecció
  } else {
    iBox(PT0,0.0615,0.0241,0.018,PT.PO.x,PT.PO.y-0.0002,PT.PO.z+sz*0.009,0xC2C6C9);                                         // reserva: cos de 74 × 54 × 18 mm
    for(const n of Object.keys(PTD)){ const b=PT.at(n).add(V(0,0.0145,0)); fFemale(PT0,b,V(0,-1,0)); }
  }
  fLoad(PT0,PT.at('in').add(V(0,0.0025,0)),V(0,-1,0),false,PT0);
  const tOuts=['o1','o2'].map(n=>[n,X(PT.at(n).x)]).sort((a,b)=>a[1]-b[1]), TBAOUT={}, TBATAIL={};
  ['tba_sala','tba_d1'].forEach((k,i)=>{ TBAOUT[k]=tOuts[i][1]; TBATAIL[k]=coaxPlug(`xi_tba_${U}`,PT.at(tOuts[i][0]).add(V(0,0.004,0)),V(0,-1,0)); });
  let PAU_PATCH, FO_BAT;
  /* PAU de parells: roseta doble RJ45 de superfície (línia 1 i línia 2) a la paret del fons del RTR, amb les boques cap avall */
  {
    const el=`pau_pt_${U}`, rx=X(-2.86), ry=y+1.72, H=0.07, hb=(H-0.008)/2, zb=-4.722, zm=Z(zb+0.021);
    openPauPt(u,el,rx,ry,Z(zb),sz<0?Math.PI:0,(X(-2.877)>rx?1:-1)*sz);   // base, tapa practicable i borns (js/interiors.js)
    /* connector RJ45 a la línia 1 i cable fins al multiplexor passiu */
    const j1=X(-2.877);
    PAU_PATCH=rj45(el,V(j1,ry-hb+0.010,zm),V(0,1,0),SZV.clone());
  }
  /* multiplexor passiu (model inspirat en el Televes 546501, sense marca), cargolat a la paret del fons del RTR */
  const MX0=X(-2.86), MY=y+1.40, mzb=-4.722, mzf=mzb+MUX.D, mxw = lx => MX0+lx*sz;   // el frontal es llegeix d'esquerra a dreta des de l'habitatge
  if(MODELS.mux.scene){                                                                                  // model glTF (models/multiplexor.glb)
    const ms=placeModel('mux',`pau_pt_${U}`,MX0,MY,Z(mzb),{},sz<0?Math.PI:0);
    addProxy(ms[0],new THREE.BoxGeometry(0.15,0.07,0.03).translate(MX0,MY,Z(mzb)+sz*0.012));                                          // zona de selecció
  } else {
    const el=`pau_pt_${U}`;
    const body=ictMesh(rrectGeo(MUX.W,MUX.H,MUX.D,0.004,0.0015),0x2B2D30,el,{std:{roughness:0.6,metalness:0}}); body.position.set(MX0,MY,Z(mzb+MUX.D/2));
    addProxy(body,new THREE.BoxGeometry(0.18,0.1,0.06));
    rPlane(el,MUX.W-0.003,MUX.H-0.003,V(MX0,MY,Z(mzf+0.0003)),SZV,muxTex(),{rotZ:0});
    for(const s2 of [-1,1]){ const ex=MX0+s2*(MUX.W/2+0.006);                                             // orelles de fixació
      iBox(el,0.014,0.044,0.003,ex,MY-0.006,Z(mzb+0.0015),0x1F2124,{pick:false});
      iBox(el,0.004,0.012,0.0035,ex+s2*0.001,MY-0.012,Z(mzb+0.0015),0xD9D5CC,{pick:false}); }
  }
  /* connector RJ45 endollat a una boca del frontal; retorna on comença el cable */
  const muxPlug = (el,n) => { const [lx,ly]=MUXJ(n);
    return rj45(el,V(mxw(lx),MY+ly,Z(mzf-0.012)),V(0,0,-sz),V(0,MODELS.mux.scene?1:-1,0)); };   // pestanya cap a l'osca de la boca   // contactes cap amunt, pestanya cap avall (com les boques del frontal)
  const lineIn = muxPlug(`pau_pt_${U}`,'line');
  cable(`patch_pau_${U}`,`pau_pt_${U}`,[PAU_PATCH,[(PAU_PATCH[0]+lineIn[0])/2,MY+0.055,Z(mzf+0.062)],lineIn],{tram:'usr',tech:'pt',svc:'pt', soft:[[0,-1,0],[0,0,-sz]]});
  /* latiguillo al RTR: uneix el cable de retorn de la sala amb el de l'estància de destinació */
  /* cada extrem del latiguillo s'endolla a un empalmament femella-femella; per sota hi entra el cable interior */
  const CPY=y+1.365, CPZ=Z(-4.62);   // prou amunt perquè els cables interiors baixin rectes fins al pla de 1,234 m
  for(const px of Object.values(PATCHED)) rj45Coupler(`pau_pt_${U}`,X(px),CPY,CPZ);
  const pa=rj45(`pau_pt_${U}`,V(X(PATCHED.dat_sala_b),CPY+0.002,CPZ),V(0,-1,0),SZV.clone()), pb=rj45(`pau_pt_${U}`,V(X(PATCHED.dat_d1_b),CPY+0.002,CPZ),V(0,-1,0),SZV.clone());
  cable(`patch_rtr_${U}`,`pau_pt_${U}`,[pa,[X(-2.86),y+1.48,Z(-4.585)],pb],{tram:'usr',tech:'pt',svc:'pt', soft:[[0,1,0],[0,-1,0]]});
  buildCoaxRegs(u);
  /* tubs i cables en estrella, tots encastats (rutes i comprovacions: js/coaxial.js) */
  { /* registre de presa configurable, encastat a l'extradossat, sota el RTR */
    const [a,b]=XTR.conf, zc=XTR.z1-0.04;
    tube(`ci_${U}`,[[X(-2.74),y+1.143,Z(-4.505)],[X(-2.74),y+0.35,Z(-4.505)],[X(a+0.025+DINS),y+0.35,Z(-4.505)]],RIT,{R:CX.R, mouth:2});
    regBox(`rconf_${U}`,0.3,0.3,0.08,X((a+b)/2),y+0.35,Z(zc),0x8D9AA8,0xB7C1CC,sz); }
  DI.CXR.forEach(({k})=>{
    const q=DI.PPOS[k], xt=X(q.x), qz=Z(q.z-q.dir*CX.rec), dir=q.dir*sz;
    const p=presesOf(u).find(o=>o.k===k), T=PTYPE[p.t], pid=`${k}_${U}`, ends=[];   // ends: on acaba cada cable dins del registre de presa
    if(p.t==='rtv'||p.t==='tba') buildCoaxBranch(u,k,p.t==='rtv'?RTVTAIL[k]:TBATAIL[k],p.t==='rtv'?`pau_rtv_${U}`:`div_tba_${U}`,T);
    else {
      const rt=buildBranchTube(u,k,T), from=p.t==='fo'?`pau_fo_${U}`:`pau_pt_${U}`, el2=`${T.net}_${U}`;
      /* dins del tub: camí del tub traslladat v (dos cables: v oposats). Al dormitori 1 el cable «b» surt més a la dreta i va per sota */
      if(rt) for(const [ab,dx] of p.dbl ? [['a',-DXI],['b',DXI]] : [['',0]]){
        const g=k==='dat_d1'?-0.7:0.7, sh=inTube(rt.pts.map(rt.w),[dx,g*dx,g*dx],CX.R), key=ab?`${k}_${ab}`:k; let src;
        if(p.t==='fo') src=[PF_TAIL,[PF_TAIL[0],PF_TAIL[1]-0.035,PF_TAIL[2]]];
        /* sortida recta de 3,5–4,5 cm alineada amb el connector abans de corbar (radi del Cat 6: 25 mm) */
        else if(MUXOUT[key]){ const pl=muxPlug(el2,MUXOUT[key]); src=[pl,[pl[0],pl[1],pl[2]+sz*0.045]]; }
        else { const pl=rj45(el2,V(X(PATCHED[key]??DI.free[key]),CPY-0.002,CPZ),V(0,1,0),SZV.clone());   // a l'empalmament del latiguillo o connector lliure
          src=[pl,[pl[0],pl[1]-0.035,pl[2]]]; }
        /* avança fins a la fila del seu tub, hi baixa i surt pel lateral del RTR */
        const S0=src[src.length-1], [,my,mz0]=sh[0], se=sh[sh.length-1]; ends.push([se[0],se[1]-0.03,se[2]]);
        cable(`xi_${k}${ab}_${U}`, el2, [...src.slice(0,-1),...(MUXOUT[key]?[S0,[S0[0],S0[1],mz0]]:rowShift(S0,mz0,CBL.cat6.rb,0.015)),[S0[0],my,mz0],...sh.slice(1),[se[0],se[1]-0.03,se[2]]],
          {tram:'int',tech:T.tech,svc:T.svc, from, to:`bat_${pid}`, via:`ci_${U}`}).userData.branch=pid;
      }
    }
    /* registre de presa (caixa) i BAT (placa frontal) */
    { const M=new THREE.Matrix4().makeRotationY(dir<0?Math.PI:0).setPosition(xt,y+0.35,qz);   // encastada, 4 mm endins perquè només es vegi la placa
      const m=partsMesh(`rp_${pid}`,boxShell(RPW,RPW,-0.044,0.036,0.005,0x8D9AA8).map(([g,q,c])=>[g,M.clone().multiply(q),c]),{pick:true}); addProxy(m,new THREE.BoxGeometry(0.26,0.26,0.2).translate(xt,y+0.35,qz-dir*0.004)); }
    /* BAT: placa frontal de 80 × 80 mm a mida real (els connectors mascles hi encaixen) */
    { const N = V(0,0,dir), C = V(xt,y+0.35,qz);
      const fo = batPlate(`bat_${pid}`,p.t,!!p.dbl,C,N,ends);
      if(fo){ const S = V(1,0,0);
        /* adaptador SC/APC simplex a mida real al centre de la roseta; el latiguillo de l'ONT hi va endollat */
        FO_BAT=scPlug(`ont_${U}`,scAdapter(`bat_${pid}`,fo,N.clone().negate(),S,true),N,S); } }
  });
  /* equips de l'usuari a la sala: ONT i encaminador al costat de la presa òptica (fusionats en una sola malla per equip) */
  const devM=(cx,cy,cz)=>new THREE.Matrix4().makeBasis(V(sz,0,0),V(0,1,0),V(0,0,sz)).setPosition(cx,cy,cz);
  const devBuild=(el,M,fn,px)=>{
    const parts=[];
    const T=(x,y,z,rx,ry,rz)=>{ const m=M.clone().multiply(new THREE.Matrix4().makeTranslation(x,y,z));
      if(rx) m.multiply(new THREE.Matrix4().makeRotationX(rx)); if(ry) m.multiply(new THREE.Matrix4().makeRotationY(ry)); if(rz) m.multiply(new THREE.Matrix4().makeRotationZ(rz)); return m; };
    const box=(w,h,d,x,y,z,c,rx,ry,rz)=>parts.push([new THREE.BoxGeometry(w,h,d),T(x,y,z,rx,ry,rz),c]);
    const rr=(w,h,d,r,b,x,y,z,c,rx,ry,rz)=>parts.push([rrectGeo(w,h,d,r,b,null,[2,4]),T(x,y,z,rx,ry,rz),c]);
    const cyl=(r,h,x,y,z,c,seg=14,r2=r,rx,ry,rz)=>parts.push([new THREE.CylinderGeometry(r2,r,h,seg),T(x,y,z,rx,ry,rz),c]);
    fn({box,rr,cyl,T,parts});
    const m=ictMesh(mergeParts(parts),0xFFFFFF,el,{std:{roughness:0.46,metalness:0.12,vertexColors:true}});
    for(const [w,h,d,x,y,z] of px){ const g=new THREE.BoxGeometry(w,h,d); g.applyMatrix4(T(x,y,z)); addProxy(m,g); }
    return m;
  };
  /* ONT i encaminador: totes les connexions són al panell posterior, de cara a la paret. L'ONT queda sobre la presa òptica i
     l'encaminador sobre la BAT doble, i els latiguillos baixen per la ranura entre el prestatge i la paret sense creuar-se.
     Boques en coordenades de la disposició A (x) i alçada sobre el prestatge; ONTZ i ROUZ: cara posterior. */
  const SHY=y+0.97, ONTX=-5.85, ONTZ=-1.6425, ROUX=-6.16, ROUZ=-1.65, RJD=0.013;
  const OP={fo:[ONTX+0.04725,0.0132], lan:[ONTX,0.0132]}, RP={wan:[-6.06,0.026], lan:[-6.24,-6.215,-6.19,-6.165].map(x=>[x,0.026])};
  const jackBack=(box,cx,[x,h],zb,frame)=>{ const lx=(XB(x)-XB(cx))*sz;                         // boca RJ45 al panell posterior
    box(0.0165,0.0145,0.0012,lx,h,zb-0.0004,frame); box(0.0125,0.0095,0.0014,lx,h,zb-0.0006,0x0E0F10); box(0.009,0.0012,0.0016,lx,h-0.0036,zb-0.0006,0xD9B44A); };
  /* ONT (Televes 769507, 143 × 107 × 34 mm, sense logotip): alimentació, LAN al centre i PON al costat contrari de l'encaminador. A la
     meitat dels habitatges el model es reflecteix perquè els latiguillos hi facin el mateix camí sense creuar-se. */
  if(MODELS.ont.scene){ const ms=placeModel('ont',`ont_${U}`,XB(ONTX),SHY,ZS(ONTZ-0.003),{},sz<0?Math.PI:0,(XB(1)-XB(0))*sz>0);
    addProxy(ms[0],new THREE.BoxGeometry(0.16,0.07,0.14).translate(XB(ONTX),SHY+0.02,ZS(ONTZ+0.054))); }
  else devBuild(`ont_${U}`,devM(XB(ONTX),SHY,ZS(ONTZ+0.0535)),({box,rr})=>{ rr(0.143,0.034,0.107,0.006,0.002,0,0.017,0,0x1F2124);
    jackBack(box,ONTX,OP.lan,-0.0535,0x55585B); for(let i=0;i<5;i++) box(0.003,0.001,0.003,-0.02+i*0.01,0.0345,0.045,i<3?0x2BA84A:0x55585B); },[[0.16,0.07,0.14,0,0.02,0]]);
  /* Encaminador Wi-Fi: cos fosc bisellat, frontal inclinat amb LEDs, 3 antenes articulades i, al darrere, 1 WAN i 4 LAN */
  devBuild(`router_${U}`,devM(XB(ROUX),SHY,ZS(ROUZ+0.09)),({box,rr,cyl})=>{
    rr(0.28,0.052,0.18,0.01,0.004,0,0.032,0,0x2A2F36);
    box(0.26,0.008,0.16,0,0.004,0,0x1B1E22);
    box(0.24,0.012,0.006,0,0.032,0.089,0x1A1D21);
    for(let i=0;i<5;i++) box(0.009,0.004,0.004,-0.06+i*0.022,0.032,0.092,i<3?0x35B8F0:0x2E9E5B);
    jackBack(box,ROUX,RP.wan,-0.09,0x2F6FDE); for(const p of RP.lan) jackBack(box,ROUX,p,-0.09,0xE3B341);
    for(const ax of [-0.12,0,0.12]){
      cyl(0.008,0.018,ax,0.050,-0.085,0x22262B,10);
      rr(0.014,0.20,0.007,0.004,0.0015,ax,0.150,-0.09,0x262B31,-0.12);
    }
  },[[0.30,0.24,0.22,0,0.12,0]]);
  const BACK=V(0,0,-sz), backPlug=(el,[x,h],zb)=>rj45(el,V(XB(x),SHY+h,ZS(zb+RJD)),V(0,0,sz),UP);   // mascle endollat al panell posterior
  const softTo=(key,el,pts,t0,t1,o)=>cable(key,el,pts,Object.assign({tram:'usr',soft:[t0,t1]},o)), IN=[0,0,sz], OUT=[0,0,-sz];   // IN: cap a la sala; OUT: cap a la paret
  /* latiguillo SC/APC: surt de la presa òptica, puja per la ranura del prestatge i entra al port òptic del darrere de l'ONT */
  { const mate=V(XB(OP.fo[0]),SHY+OP.fo[1],ZS(ONTZ+0.0095)), ot=scPlug(`ont_${U}`,mate,BACK,V(1,0,0)), b=FO_BAT;
    softTo(`patch_fo_${U}`,`ont_${U}`,[b,[b[0],y+0.42,ZS(-1.664)],[XB(-5.875),y+0.67,ZS(-1.70)],[XB(-5.80),y+0.92,ZS(-1.722)],ot],IN,IN,{tech:'fo',svc:'fo', from:`bat_fo_sala_${U}`, to:`ont_${U}`}); }
  /* latiguillo Ethernet ONT → WAN de l'encaminador: fa una U per darrere dels dos equips */
  { const a=backPlug(`router_${U}`,OP.lan,ONTZ), b=backPlug(`router_${U}`,RP.wan,ROUZ);
    softTo(`patch_eth_${U}`,`router_${U}`,[a,[XB(-5.90),SHY+0.018,ZS(-1.722)],[XB(-6.0),SHY+0.020,ZS(-1.724)],b],OUT,IN,{tech:'pt',svc:'fo', from:`ont_${U}`, to:`router_${U}`}); }
  /* latiguillos endollats a les boques de les BAT (la més propera al recorregut original) */
  const near=(el,x,t)=>BATP[el].filter(q=>q.t===t).sort((a,b)=>Math.abs(a.p.x-x)-Math.abs(b.p.x-x))[0];
  const plugRJ=(el,q)=>V(...rj45(el,q.p,q.n.clone().negate(),V(0,-1,0))).addScaledVector(q.n,-0.006).toArray();   // el cable comença 6 mm dins del caputxó
  { const pl=plugRJ(`router_${U}`,near(`bat_dat_sala_${U}`,XB(-6.25),'rj45')), a=backPlug(`router_${U}`,RP.lan[0],ROUZ);
    softTo(`patch_ret_${U}`,`router_${U}`,[a,[XB(-6.243),y+0.92,ZS(-1.722)],[XB(-6.268),y+0.66,ZS(-1.708)],[pl[0],y+0.42,ZS(-1.668)],pl],OUT,OUT,{tech:'pt',svc:'pt', from:`router_${U}`, to:`bat_dat_sala_${U}`}); }
  /* Televisor 50" (112 × 64 cm): marc ultrafí, cos posterior escalonat, pedestal d'alumini i pantalla amb imatge */
  { const el=`tv_${U}`, tx=XB(-7.1), tz=ZS(-1.35);
    const pX=(XB(-6.92)-tx)*sz;                                                                   // panell de connectors (x del model)
    devBuild(el,devM(tx,y+0.45,tz),({box,rr})=>{
      rr(0.38,0.18,0.012,0.016,0.003,0,0.006,0.01,0x353B42,Math.PI/2);                            // base del pedestal arrodonida en planta
      rr(0.085,0.15,0.028,0.006,0.003,0,0.085,-0.012,0x2C3138);                                   // coll del suport
      rr(1.12,0.64,0.018,0.008,0.003,0,0.43,0,0x1B1E23);                                          // marc ultrafí
      box(1.10,0.014,0.020,0,0.115,0.001,0x252A30);                                               // vora inferior
      box(0.018,0.005,0.004,0,0.112,0.012,0x2E9E5B);                                              // LED d'estat
      rr(0.76,0.34,0.028,0.012,0.005,0,0.31,-0.020,0x22262C);                                     // electrònica posterior
      box(0.14,0.06,0.008,pX,0.22,-0.035,0x14171B);                                             // panell de connectors posterior
    },[[1.14,0.75,0.20,0,0.38,0]]);
    rPlane(el,1.085,0.598,V(tx,y+0.885,tz+sz*0.0096),V(0,0,sz),tvScreenTex(),{std:{roughness:0.18,metalness:0.05,map:tvScreenTex()}});
  }
  /* connector IEC femella acodat (90°): el tram estret (Ø9,2 mm) entra sencer dins de la boca TV fins al graó del cos;
     colze amb el caputxó gris cap avall. El cable comença dins del caputxó (no se'n veu l'extrem), baixa, fa una corba
     davant de la paret i puja fins al televisor */
  { const q=near(`bat_rtv_sala_${U}`,XB(-6.99),'tv'), at=d=>q.p.clone().addScaledVector(q.n,d), el=`tv_${U}`, MET=0xC3C7CB, BOOT=0x9EA3A8;
    rCyl(el,0.0046,0.0085,at(-0.00375),q.n,MET,'zamak',{seg:24});                                 // tram estret, dins del forat
    rCyl(el,0.0068,0.012,at(0.0065),q.n,MET,'zamak',{seg:28});                                    // cos (el graó queda arran de la placa)
    const e=at(0.0195);                                                                            // eix vertical del colze
    rCyl(el,0.0072,0.0135,e.clone().add(V(0,-0.00275,0)),UP,MET,'zamak',{seg:28});
    const hs=rMesh(el,new THREE.SphereGeometry(0.0072,28,10,0,Math.PI*2,0,Math.PI/2),MET,'zamak'); hs.position.copy(e).add(V(0,0.004,0));   // cap arrodonit
    rCyl(el,0.0062,0.0008,e.clone().add(V(0,-0.0094,0)),UP,0x6E7378,'zamakDark',{seg:28});        // junta
    rCyl(el,0.0062,0.016,e.clone().add(V(0,-0.0178,0)),UP,BOOT,'plastic',{seg:28,r2:0.0071});     // caputxó
    const st=e.clone().add(V(0,-0.02,0)), bk=ZS(-1.389);
    /* l'altre extrem entra per darrere del televisor, al panell de connectors (IEC recte) */
    const te=d=>V(XB(-6.92),y+0.67,bk-sz*d);
    rCyl(el,0.0085,0.002,te(0.001),q.n,0x2A2D31,'plastic',{seg:24}); rCyl(el,0.0068,0.014,te(0.009),q.n,MET,'zamak',{seg:28}); rCyl(el,0.0062,0.018,te(0.025),q.n,BOOT,'plastic',{seg:28});
    softTo(`tv_patch_${U}`,el,[st.toArray(),[st.x,y+0.2904,ZS(-1.7066)],[st.x,y+0.2777,ZS(-1.6785)],[st.x,y+0.2837,ZS(-1.6539)],[st.x,y+0.3068,ZS(-1.6316)],[XB(-6.945),y+0.53,ZS(-1.575)],te(0.032).toArray()],[0,-1,0],IN,{tech:'coax',svc:'rtv', from:`bat_rtv_sala_${U}`, to:el}); }
  /* Ordinador de sobretaula: monitor 24" amb peu ergonòmic, pantalla, teclat, ratolí i torre ATX detallada sota la taula */
  { const el=`pc_${U}`, mx0=XP(-2.78), mz0=Z(2.19), tx=XP(-2.54), tz=Z(2.27), ioX=(XP(-2.595)-tx)*sz;
    devBuild(el,devM(mx0,y+0.72,mz0),({box,rr,cyl})=>{
      /* monitor 24" (54 × 32 cm) amb suport inclinat i base bisellada */
      rr(0.21,0.155,0.009,0.016,0.0025,0,0.0045,0.02,0x2A2F36,Math.PI/2);                         // base arrodonida en planta
      rr(0.044,0.17,0.022,0.005,0.002,0,0.095,-0.025,0x333942,-0.12);                             // columna del suport
      rr(0.11,0.09,0.018,0.006,0.002,0,0.235,-0.018,0x252A30);                                    // muntura VESA
      rr(0.54,0.32,0.016,0.007,0.0025,0,0.245,0,0x1B1E23);                                        // carcassa pantalla
      box(0.53,0.012,0.018,0,0.092,0.001,0x252A30);                                               // vora inferior
      box(0.008,0.003,0.003,0.22,0.091,0.010,0x2E9E5B);                                           // LED
      rr(0.32,0.15,0.014,0.008,0.003,0,0.21,-0.013,0x23272D);                                     // cos posterior
      /* teclat compacte i ratolí sobre el taulell (enfront del monitor) */
      const kbX=-0.03*sz*XS(u);                                                                   // lleugerament centrat davant del monitor
      rr(0.33,0.118,0.012,0.008,0.0025,kbX,0.007,0.18,0x262B31,Math.PI/2+0.06);                   // cos del teclat
      box(0.215,0.005,0.072,kbX-0.042,0.014,0.178,0x16191D,0.06);                                 // bloc alfanumèric
      box(0.062,0.005,0.072,kbX+0.112,0.014,0.178,0x16191D,0.06);                                 // bloc numèric/fletxes
      box(0.11,0.006,0.014,kbX-0.042,0.014,0.216,0x1D2127,0.06);                                  // barra espaiadora
      const msX=kbX+0.215;
      rr(0.060,0.102,0.024,0.028,0.008,msX,0.012,0.185,0x23282E,Math.PI/2);                       // ratolí ergonòmic arrodonit en planta
      cyl(0.004,0.012,msX,0.024,0.162,0x3E4650,10,0.004,0,0,Math.PI/2);                           // rodeta
    },[[0.56,0.42,0.32,0,0.21,0.08]]);
    rPlane(el,0.516,0.290,V(mx0,y+0.971,mz0+sz*0.0086),V(0,0,sz),pcScreenTex(),{std:{roughness:0.2,metalness:0.05,map:pcScreenTex()}});
    /* torre ATX (21 × 45 × 43 cm) sota la taula: peus, frontal ventilat, LED, ports USB, lateral fumat i panell posterior */
    devBuild(el,devM(tx,y,tz),({box,rr,cyl})=>{
      for(const fx of [-0.075,0.075]) for(const fz of [-0.165,0.165]) cyl(0.014,0.016,fx,0.008,fz,0x171A1E,10);   // peus antivibració
      rr(0.21,0.44,0.43,0.008,0.003,0,0.236,0,0x2B3037);                                          // xassís principal
      rr(0.196,0.424,0.014,0.006,0.002,0,0.236,0.215,0x21252B);                                   // frontal
      for(let k=0;k<7;k++) box(0.145,0.008,0.006,0,0.075+k*0.026,0.222,0x15181C);                 // reixeta frontal
      box(0.006,0.34,0.005,0.082,0.236,0.222,0x2FA4E7);                                           // franja LED frontal
      cyl(0.008,0.004,0,0.415,0.222,0x35B8F0,12,0.008,Math.PI/2);                                 // botó d'encesa
      for(const ux of [-0.042,-0.024]) box(0.011,0.005,0.004,ux,0.415,0.222,0x1565C0);            // ports USB 3.0
      box(0.006,0.36,0.34,-0.104,0.24,0.01,0x18202A);                                             // lateral fumat
      for(const sy of [0.075,0.405]) for(const sz2 of [-0.145,0.165]) cyl(0.004,0.005,-0.107,sy,sz2,0x7A828C,8,0.004,0,0,Math.PI/2);
      box(0.16,0.09,0.006,0,0.075,-0.216,0x1A1D22);                                               // font d'alimentació posterior
      cyl(0.052,0.004,0,0.355,-0.216,0x1A1D22,16,0.052,Math.PI/2);                                // ventilador posterior
      box(0.045,0.14,0.006,ioX,0.24,-0.216,0x3C434C);                                             // panell I/O posterior
      box(0.0165,0.0145,0.0012,ioX,0.24,-0.2194,0xC9CCCF); box(0.0125,0.0095,0.0014,ioX,0.24,-0.2196,0x0E0F10);   // boca RJ45
    },[[0.23,0.46,0.45,0,0.23,0]]);
  }
  { const pl=plugRJ(`pc_${U}`,near(`bat_dat_d1_${U}`,XP(-3.44),'rj45')), b=rj45(`pc_${U}`,V(XP(-2.595),y+0.24,Z(2.27-0.219+RJD)),V(0,0,sz),UP);
    softTo(`pc_patch_${U}`,`pc_${U}`,[pl,[XP(-3.47),y+0.26,Z(1.745)],[XP(-3.36),y+0.06,Z(1.79)],[XP(-3.12),y+0.016,Z(1.83)],[XP(-2.80),y+0.018,Z(1.89)],[XP(-2.625),y+0.12,Z(1.955)],b],IN,IN,{tech:'pt',svc:'pt', from:`bat_dat_d1_${U}`, to:`pc_${U}`}); }
}

/* ===================================================================
   VISIBILITAT I ESTAT
   =================================================================== */
/* obertura: estat per element (botons i opcions generals) i, a sobre, estat per fulla (doble clic) */
function elOpenDefault(id){ const e=EL[id]; if(!e) return false; if(S.openOv.has(id)) return S.openOv.get(id); return e.layer==='recintes' ? S.openRec : S.openReg; }
function isOpen(id){ const ls=LEAF_OF[id]; if(ls && ls.length) return ls.some(leafOpen); return elOpenDefault(id); }
function setOpen(id,v){
  S.openOv.set(id,v); for(const l of (LEAF_OF[id]||[])) S.leaf.delete(l.key);
  pickCache=null; invalidate();
}
/* obre o tanca una fulla concreta (porta, tapa, porta d'armari) */
function toggleLeaf(l, v){
  if(l.light) return llumToggle(l);
  if(l.act){ l.act(l); liftPadSync(); invalidate(); return leafOpen(l); }   // ascensor (js/ascensor.js)
  const nv = v===undefined ? !leafOpen(l) : v;
  S.leaf.set(l.key,nv);
  if(l.pair){ S.leaf.set(l.pair,nv); }
  if(l.of){ applyVisibility(); if(S.selected===l.of || EL[S.selected]?.openOf===l.of) renderInfo(); }
  else invalidate();
  announce(`${leafName(l)}: ${nv?'oberta':'tancada'}.`);
  return nv;
}
function leafName(l){ if(l.label) return l.label[0].toUpperCase()+l.label.slice(1); const e=EL[l.of]; return e ? (e.layer==='recintes'?'Porta: ':'Tapa: ')+(e.sigla||e.name) : 'Porta'; }
/* verb de l'acció que fa una fulla (xip flotant i mira del vol i del passeig) */
function leafVerb(l){ return l.verb ? l.verb() : l.light ? (llumOn(l.light)?'Apagar':'Encendre') : leafOpen(l) ? 'Tancar' : 'Obrir'; }
function closeAllLeaves(){ S.leaf.clear(); S.openOv.clear(); S.openRec=false; S.openReg=false; setLiftFloor(0); syncControls(); applyVisibility(); renderInfo(); announce('S\'han tancat totes les portes i tapes.'); }
function announce(t){ const st=$('#statusNav'); if(st) st.textContent=t; }
function elAllowedByMode(e){
  const m=S.mode;
  if(m==='planta') return S.floor===-1 ? e.floor===-1 : (!!e.vertical || e.floor===S.floor);
  if(m==='habitatge'){ const u=curUnit(); return (u && e.unit===u) || (e.rs && e.floor===S.floor); }
  return true;
}
function elVisible(e){
  if(!e || e.noModel) return false;
  if(!S.layers[e.layer]) return false;
  if(e.optional && !S.sat) return false;
  if(e.variant && e.variant!==S.cap) return false;
  return elAllowedByMode(e);
}
function meshVisible(m){
  const d=m.userData, e=EL[d.el];
  if(!elVisible(e)) return false;
  if(d.svc && d.svc!=='all' && S.svc!=='all' && d.svc!==S.svc) return false;
  if(!d.svc && e.svc!=='all' && S.svc!=='all' && e.svc!==S.svc) return false;
  if(d.didOnly && S.ritsLook!=='did') return false;
  if(d.ritsPart==='roof' && S.ritsRoof) return false;
  if(d.ritsPart==='front' && S.ritsFront) return false;
  if(d.corrPiece==='openHalf' && S.ritsCut) return false;
  if(d.corrPiece==='cutEdge' && !S.ritsCut) return false;
  return true;
}
function archVisible(d){
  const m=S.mode;
  if(m==='ict') return false;
  if(d.cut!==undefined && d.cut!==S.cut) return false;   // peces amb tall transversal o sense (model de cases)
  if(d.facade){ if(!S.layers.facana || ((m==='planta' || m==='habitatge') && !d.inPlanta)) return false; }   // inPlanta: es veu a la planta aïllada
  else if(!S.layers.estructura) return false;
  if(d.ground) return m==='oberta'||m==='transp'||(m==='planta'&&S.floor===0);
  if(m==='oberta'||m==='transp') return true;
  if(m==='planta') return d.floor===S.floor;
  if(m==='habitatge'){ const u=curUnit(); return d.floor===S.floor && (d.slab || d.unit===u); }
  return true;
}
/* cadena de contenidors: un element interior és seleccionable si tots els seus contenidors visibles són oberts */
function innerPickable(id){
  let p=EL[id].parent;
  while(p){ const pe=EL[p]; if(pe.lid && elVisible(pe) && !isOpen(p) && !(p==='rits' && (S.ritsRoof||S.ritsFront))) return false; p=pe.parent; }
  return true;
}
function applyVisibility(){
  if(sceneReady){
    for(const m of G.arch) m.visible = archVisible(m.userData);
    applyArchOpacity();
    for(const m of G.meshes) m.visible = meshVisible(m);
    for(const l of G.refs) l.visible = (S.mode==='ict') || (S.mode==='planta' && l.userData.floor===S.floor);
    pickCache=null;
    ritsVisibility(); landscapeVisibility(); applyMaterials(); gfxMode(); gfxShadowsDirty();
  }
  $('#transpWrap').classList.toggle('hidden', S.mode!=='transp');
  updateStatus(); renderList(); needLabels=true;
}
function setOpacity(mat,opacity){
  const transparent=opacity<1;
  mat.opacity=opacity; mat.depthWrite=!transparent;
  if(mat.transparent!==transparent){ mat.transparent=transparent; mat.needsUpdate=true; }
}
function applyArchOpacity(){
  if(!sceneReady) return;
  const opacity=S.mode==='transp'?S.transp:1;
  for(const mat of AM.list) setOpacity(mat,opacity);
  for(const m of G.arch) m.castShadow=!!m.userData.cs&&opacity>=1;
  gfxShadowsDirty();
  invalidate();
}
/* ramal (presa i habitatge) de la BAT o del registre de presa seleccionat */
function selBranch(){ const e=EL[S.selected]; return e&&e.ptype ? S.selected.replace(/^(rp|bat)_/,'') : null; }
function applyEmissive(m){
  const d=m.userData, mat=m.material;
  if(!mat.emissive) return;
  const sb=selBranch(), on2=sb&&d.branch ? d.branch===sb : S.related.has(d.el);   // presa seleccionada: només el seu ramal
  const em=on2?0x00456E:d.el===S.hover&&d.el!==S.selected?0x3A3A3A:0;
  mat.emissive.setHex(em||d.led||0);
  if(d.std && em) mat.emissive.multiplyScalar(0.75);
  if(d.glow){
    const on=!em&&S.ritsLight;
    if(on) mat.emissive.setHex(0xFFF1D6);
    mat.emissiveIntensity=on?1.25:1;
  }
}
/* colors, opacitats i ressaltats */
function applyMaterials(){
  if(!sceneReady) return;
  for(const m of G.meshes){
    const d=m.userData, mat=m.material;
    if((d.cable || d.cableLike) && !d.fixedColor){ mat.color.setHex(cableColor(d.tram,d.tech,d.real));
      if(d.vcol){ const w=S.colorBy==='real'; if(mat.vertexColors!==w){ mat.vertexColors=w; mat.needsUpdate=true; } }
      const wm = S.colorBy==='real' ? null : (d.texMap||null); if(d.cable && mat.map!==wm){ mat.map=wm; mat.needsUpdate=true; } }
    if(d.corr) setOpacity(mat,S.ritsXray?0.2:1);
    else if(d.canal) setOpacity(mat,S.openCanal.has(d.el)?0.07:S.tubesSee?0.3:1);
    applyEmissive(m);
  }
  updateSelBox(); invalidate();
}
const _tmpBox=new THREE.Box3();
function meshWorldBox(m, out){
  const g=m.geometry; if(!g) return null;
  if(!g.boundingBox) g.computeBoundingBox();
  if(!g.boundingBox || g.boundingBox.isEmpty()) return null;
  return out.copy(g.boundingBox).applyMatrix4(m.matrixWorld);
}
function elBox(id, onlyVisible=true){
  const b=new THREE.Box3(); let any=false;
  for(const m of (G.byEl[id]||[])){
    if(onlyVisible && !m.visible) continue;
    m.updateMatrixWorld();
    if(meshWorldBox(m,_tmpBox)){ b.union(_tmpBox); any=true; }
  }
  if(!any && EL[id] && (EL[id].children||[]).length){ for(const c of EL[id].children){ if(ritsBad(c)) continue; const bb=elBox(c,onlyVisible); if(bb){ b.union(bb); any=true; } } }
  return any?b:null;
}
/* Resplendor (glow) de selecció en espai de pantalla: dibuixa la silueta de l'element seleccionat en una màscara,
   la difumina en dues passades gaussianes i la compon com un halo exterior daurat al voltant del contorn. */
const SEL_GLOW={scene:null, quadScene:null, quadCam:null, quad:null, maskMat:null, blurMat:null, compMat:null,
  rtMask:null, rtA:null, rtB:null, w:0, h:0, pairs:[], srcSet:new Set(), active:false};
const _glowClear=new THREE.Color(0x000000), _glowPrevCol=new THREE.Color();
function collectSelMeshes(id, out){
  let found=false;
  for(const m of (G.byEl[id]||[])){
    if(!m.visible || !m.geometry || m.userData.proxy || m.userData.halo || m.userData.decal) continue;
    out.push(m); found=true;
  }
  if(!found && EL[id] && (EL[id].children||[]).length){
    for(const c of EL[id].children){ if(!ritsBad(c)) collectSelMeshes(c,out); }
  }
}
function initSelGlow(){
  if(SEL_GLOW.scene) return;
  SEL_GLOW.scene=new THREE.Scene(); SEL_GLOW.scene.matrixWorldAutoUpdate=false;
  SEL_GLOW.quadScene=new THREE.Scene();
  SEL_GLOW.quadCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  SEL_GLOW.maskMat=new THREE.MeshBasicMaterial({color:0xffffff, side:THREE.DoubleSide, depthTest:false, depthWrite:false, toneMapped:false});
  const vs='varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }';
  SEL_GLOW.blurMat=new THREE.ShaderMaterial({
    depthTest:false, depthWrite:false,
    uniforms:{tSrc:{value:null}, uStep:{value:new THREE.Vector2()}},
    vertexShader:vs,
    fragmentShader:`
      uniform sampler2D tSrc; uniform vec2 uStep; varying vec2 vUv;
      void main(){
        float s = texture2D(tSrc, vUv).r * 0.1633;
        s += (texture2D(tSrc, vUv + uStep * 1.0).r + texture2D(tSrc, vUv - uStep * 1.0).r) * 0.1531;
        s += (texture2D(tSrc, vUv + uStep * 2.0).r + texture2D(tSrc, vUv - uStep * 2.0).r) * 0.1224;
        s += (texture2D(tSrc, vUv + uStep * 3.0).r + texture2D(tSrc, vUv - uStep * 3.0).r) * 0.0816;
        s += (texture2D(tSrc, vUv + uStep * 4.0).r + texture2D(tSrc, vUv - uStep * 4.0).r) * 0.0459;
        s += (texture2D(tSrc, vUv + uStep * 5.0).r + texture2D(tSrc, vUv - uStep * 5.0).r) * 0.0153;
        gl_FragColor = vec4(s, s, s, 1.0);
      }`
  });
  SEL_GLOW.compMat=new THREE.ShaderMaterial({
    transparent:true, depthTest:false, depthWrite:false, blending:THREE.NormalBlending,
    uniforms:{tMask:{value:null}, tBlur:{value:null}, uInner:{value:new THREE.Color(0xFFD54F)}, uOuter:{value:new THREE.Color(0xF59E00)}},
    vertexShader:vs,
    fragmentShader:`
      uniform sampler2D tMask; uniform sampler2D tBlur; uniform vec3 uInner; uniform vec3 uOuter; varying vec2 vUv;
      void main(){
        float m = texture2D(tMask, vUv).r;
        float b = texture2D(tBlur, vUv).r;
        float outer = max(0.0, b * (1.0 - m));
        if(outer < 0.004) discard;
        float a = clamp(pow(outer * 2.6, 0.65), 0.0, 0.92);
        vec3 col = mix(uOuter, uInner, smoothstep(0.06, 0.45, outer));
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }`
  });
  SEL_GLOW.quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2), SEL_GLOW.blurMat);
  SEL_GLOW.quad.frustumCulled=false;
  SEL_GLOW.quadScene.add(SEL_GLOW.quad);
}
function resizeSelGlow(w, h){
  const gw=Math.max(1,Math.round(w)), gh=Math.max(1,Math.round(h));
  if(SEL_GLOW.w===gw && SEL_GLOW.h===gh && SEL_GLOW.rtMask) return;
  SEL_GLOW.w=gw; SEL_GLOW.h=gh;
  for(const k of ['rtMask','rtA','rtB']) if(SEL_GLOW[k]){ SEL_GLOW[k].dispose(); SEL_GLOW[k]=null; }
  const opt={minFilter:THREE.LinearFilter, magFilter:THREE.LinearFilter, depthBuffer:false, stencilBuffer:false};
  const bw=Math.max(1,gw>>1), bh=Math.max(1,gh>>1);
  SEL_GLOW.rtMask=new THREE.WebGLRenderTarget(gw,gh,opt);
  SEL_GLOW.rtA=new THREE.WebGLRenderTarget(bw,bh,opt);
  SEL_GLOW.rtB=new THREE.WebGLRenderTarget(bw,bh,opt);
}
function updateSelBox(){
  SEL_GLOW.pairs.length=0; SEL_GLOW.srcSet.clear(); SEL_GLOW.active=false;
  if(SEL_GLOW.scene) SEL_GLOW.scene.clear();
  if(!S.selected || !sceneReady) return;
  const src=[]; collectSelMeshes(S.selected, src);
  const br=selBranch(); if(br) for(const m of G.meshes) if(m.userData.branch===br && m.visible) src.push(m);   // presa: també el seu ramal fins al PAU
  if(!src.length) return;
  initSelGlow();
  for(const m of src){
    const p=new THREE.Mesh(m.geometry, SEL_GLOW.maskMat);
    p.matrixAutoUpdate=false; p.frustumCulled=false;
    SEL_GLOW.scene.add(p); SEL_GLOW.pairs.push([m,p]); SEL_GLOW.srcSet.add(m);
  }
  SEL_GLOW.active=true;
}
function renderSelGlow(){
  if(!SEL_GLOW.active || !SEL_GLOW.pairs.length) return;
  const w=VIEW_W||renderer.domElement.clientWidth, h=VIEW_H||renderer.domElement.clientHeight;
  if(w<2 || h<2) return;
  resizeSelGlow(w,h);
  let any=false;
  for(const [src,dst] of SEL_GLOW.pairs){
    dst.visible=src.visible;
    if(src.visible){ dst.matrix.copy(src.matrixWorld); dst.matrixWorld.copy(src.matrixWorld); any=true; }
  }
  if(!any) return;
  const prevTarget=renderer.getRenderTarget(), prevAuto=renderer.autoClear, prevShadow=renderer.shadowMap.enabled;
  const prevAlpha=renderer.getClearAlpha(); renderer.getClearColor(_glowPrevCol);
  try{
    renderer.shadowMap.enabled=false;
    renderer.autoClear=true;
    renderer.setClearColor(_glowClear, 0);
    renderer.setRenderTarget(SEL_GLOW.rtMask);
    renderer.render(SEL_GLOW.scene, camera);
    const sx=1.4/SEL_GLOW.rtA.width, sy=1.4/SEL_GLOW.rtA.height;
    SEL_GLOW.quad.material=SEL_GLOW.blurMat;
    SEL_GLOW.blurMat.uniforms.tSrc.value=SEL_GLOW.rtMask.texture;
    SEL_GLOW.blurMat.uniforms.uStep.value.set(sx,0);
    renderer.setRenderTarget(SEL_GLOW.rtA);
    renderer.render(SEL_GLOW.quadScene, SEL_GLOW.quadCam);
    SEL_GLOW.blurMat.uniforms.tSrc.value=SEL_GLOW.rtA.texture;
    SEL_GLOW.blurMat.uniforms.uStep.value.set(0,sy);
    renderer.setRenderTarget(SEL_GLOW.rtB);
    renderer.render(SEL_GLOW.quadScene, SEL_GLOW.quadCam);
    renderer.setRenderTarget(prevTarget);
    renderer.autoClear=false;
    SEL_GLOW.quad.material=SEL_GLOW.compMat;
    SEL_GLOW.compMat.uniforms.tMask.value=SEL_GLOW.rtMask.texture;
    SEL_GLOW.compMat.uniforms.tBlur.value=SEL_GLOW.rtB.texture;
    renderer.render(SEL_GLOW.quadScene, SEL_GLOW.quadCam);
  }finally{
    renderer.shadowMap.enabled=prevShadow;
    renderer.setClearColor(_glowPrevCol, prevAlpha);
    renderer.autoClear=prevAuto;
    renderer.setRenderTarget(prevTarget);
  }
}

/* ===================================================================
   CÀMERA
   =================================================================== */
/* vista de conjunt pensada per a quatre plantes: amb una altra alçada, el centre puja o baixa i la distància s'hi adapta */
const viewH = v => { if(DYR){ const d=v.p.clone().sub(v.t).multiplyScalar(1+0.10*(NF-4)); v.t.y+=DYR/2; v.p.copy(v.t).add(d); } return v; };
const VIEWS = {
  start:   ()=>viewH(camera&&camera.aspect<1 ? {p:V(12,17,54+36*(1-camera.aspect)), t:V(0,9.0,-5)} : {p:V(15,16.5,45), t:V(0,9.2,-5)}),
  building:()=>viewH({p:V(35,21,39), t:V(0,9.6,-5)}),
  entry:   ()=>({p:V(4.9,1.75,3.9), t:V(1.4,1.05,-2.6)}),
  roof:    ()=>({p:V(7.5,25.5+DYR,10.5), t:V(-2.6,18.4+DYR,-4)}),
  basement:()=>({p:V(8,16,17), t:V(2.2,-3,-9)}),
  floor:   ()=>{ const f=S.floor, y=yb(f);
    if(f===ROOF) return {p:V(9,22.5+DYR,10), t:V(-0.5,16.2+DYR,-3)};
    if(f===-1) return VIEWS.basement();
    return {p:V(4,y+16,14), t:V(0,y+0.4,-5)}; },
  ritsElec:()=>({p:ritsW(V(1.25,17.55,-3.05)), t:ritsW(V(3.25,16.35,-3.35))}),
  ritsIn:  ()=>({p:ritsW(V(1.75,17.85,-2.45)), t:ritsW(V(1.40,16.20,-4.55))}),
  home:    ()=>{ const u=UNIT(curUnit()||'2A'), y=yb(u.f), x=mx(u,-6.7); return {p:V(x+mx(u,1.2),y+12.2,mz(u,9.4)), t:V(x,y+0.2,mz(u,0.1))}; }
};
let camAnim=null;
function flyTo(p,t){
  if(!sceneReady) return;
  exitFlight();
  WHEEL.d=0;
  if(S.reduced){ camAnim=null; camera.position.copy(p); controls.target.copy(t); controls.update(); }
  else { const L=camera.position.distanceTo(p); camAnim={p0:camera.position.clone(), t0:controls.target.clone(), p1:p.clone(), t1:t.clone(), s:performance.now(), d:THREE.MathUtils.clamp(560+L*14,620,1150)}; }
  invalidate();
}
/* vistes predefinides (menú «Vistes»): cada canvi es desa a l'historial de «Tornar» */
function setView(name, opt={}){
  if(!sceneReady){ if(renderer) pendingView=name; return; }
  if(!opt.noPush) navPush();
  if(name==='ritsIn'){ ritsInterior(); return; }
  if(name==='complet'){ S.mode='oberta'; S.layers.facana=true; S.layers.estructura=true; syncControls(); applyVisibility(); name='building'; }
  else if(name==='oberta'){ S.mode='oberta'; S.layers.facana=false; S.layers.estructura=true; syncControls(); applyVisibility(); name='building'; }
  else if(name==='basement'||name==='ground'||/^f[1-8]$/.test(name)){ S.floor = name==='basement'?-1 : name==='ground'?0 : +name[1]; S.mode='planta'; syncControls(); applyVisibility(); name='floor'; }
  else if(name==='roof'){ if(S.mode==='planta'||S.mode==='habitatge') S.mode='oberta'; syncControls(); applyVisibility(); }
  if(name==='home'){
    if(!curUnit()){ S.floor=CFG.floor0; S.unitSide=CFG.side0; }
    S.mode='habitatge'; syncControls(); applyVisibility();
  }
  if((name==='building'||name==='entry') && (S.mode==='planta'||S.mode==='habitatge')){ S.mode='oberta'; syncControls(); applyVisibility(); }
  if(name==='entry' && S.layers.facana){ S.layers.facana=false; syncControls(); applyVisibility(); }
  const v=VIEWS[name](); flyTo(v.p,v.t); navUI();
}
function frameEl(id){
  if(!sceneReady) return;
  /* element únic fora del RITS: vista sense obstacles (la mateixa que el clic a l'escena) */
  if(!Array.isArray(id) && !inRits(id)){ const v=bestView(id); if(v){ flyTo(v.p,v.t); return; } }
  let b;
  if(Array.isArray(id)){ b=new THREE.Box3(); for(const k of id){ const bb=elBox(k)||elBox(k,false); if(bb) b.union(bb); } if(b.isEmpty()) return; id=id[0]; }
  else { b=elBox(id) || elBox(id,false); if(!b) return; }
  const c=b.getCenter(new THREE.Vector3()), sz=b.getSize(new THREE.Vector3());
  const r=Math.max(sz.length()/2,0.35);
  const e=EL[id];
  let elev = e?.rs ? 0.12 : (e.floor>=1&&e.floor<=NF&&S.mode!=='habitatge') ? 0.28 : S.mode==='habitatge' ? 0.85 : 0.5;
  if(e.vertical) elev=0.15;
  const back = CFG.backOf ? CFG.backOf(e,c) : e.unit ? ZM(UNIT(e.unit)) : (c.z<-5.0 && c.y<yb(ROOF) && c.y>-0.5);
  let dir=V(THREE.MathUtils.clamp(c.x/9,-0.55,0.55), elev, back ? -1 : 1).normalize();   // habitatges C i D: des de la façana posterior
  let dist=THREE.MathUtils.clamp((r*2.6+(e?.rs?0.35:1.1))/visFrac(), (e?.rs?0.75:1.8), 45);
  const cl=c.clone().applyMatrix4(RITSI.copy(RITSM).invert());   // centre en coordenades del RITS
  if(inRits(id) && r<1.6 && cl.x>-0.4 && cl.x<3.4 && cl.z<-2.4 && cl.y>15){   // dins del RITS: des de l'espai de treball
    dir = cl.x>3.05 ? V(-1,0.4,0.25) : cl.x<-0.1 ? V(1,0.4,0.25) : V(THREE.MathUtils.clamp((1.5-cl.x)/4,-0.3,0.3),0.42,1);
    dir.transformDirection(RITSM); dist=THREE.MathUtils.clamp(r*2.2+0.2, 0.25, 2.0);
    if(!S.ritsRoof && !S.ritsFront){ S.ritsRoof=true; applyVisibility(); }
  } else if(inRits(id) && id!=='rits' && id!=='rits_porta'){
    if(!S.ritsRoof && !S.ritsFront){ S.ritsRoof=true; applyVisibility(); }
    flyTo(ritsW(V(1.5,19.7,-0.3)), ritsW(V(1.5,16.0,-3.7))); return;
  }
  flyTo(c.clone().add(dir.multiplyScalar(dist)), c);
}
/* garanteix que un element es pugui veure: capes, servei, mode i contenidors */
function ensureVisible(id){
  const e=EL[id]; if(!e||e.noModel) return;
  let ch=false;
  if(!S.layers[e.layer]){ S.layers[e.layer]=true; ch=true; }
  if(e.optional && !S.sat){ S.sat=true; ch=true; }
  if(S.svc!=='all' && e.svc!=='all' && e.svc!==S.svc){ S.svc='all'; ch=true; }
  if(e.fam==='xarxa' && !S.tubesSee){ S.tubesSee=true; ch=true; }
  const outside=['antena','antena_dab','antena_fm','torre','mastil','tirants','lnb','cab_dab','cab_fm','parabola','arqueta','canal_ext','peg','cab_capt','cab_sat','cab_sat2','canal_enllac_sup','reg_enllac_sup','xal_fo','xal_pt','rits'];
  if(S.layers.facana && !outside.includes(id) && !CFG.keepFacade?.(id) && S.mode!=='ict'){ S.layers.facana=false; ch=true; }
  if(S.mode==='oberta' && (id==='canal_ext'||id==='peg')){ S.mode='transp'; ch=true; }   // són sota el paviment
  if(S.mode==='planta' && !elAllowedByMode(e)){ if(e.floor!=null){ S.floor=e.floor; } else S.mode='oberta'; ch=true; }
  if(S.mode==='habitatge' && !elAllowedByMode(e)){ if(e.unit){ const u=UNIT(e.unit); S.floor=u.f; S.unitSide=u.s; } else if(e.rs && e.floor!=null){ S.floor=e.floor; } else S.mode='oberta'; ch=true; }
  if(e.variant && e.variant!==S.cap) setCap(e.variant);
  if(inRits(id) && id!=='rits' && id!=='rits_porta' && !S.ritsRoof && !S.ritsFront){ S.ritsRoof=true; ch=true; }
  let p=e.parent; while(p){ if(EL[p].lid && !isOpen(p)){ setOpen(p,true); ch=true; } p=EL[p].parent; }
  if(ch){ syncControls(); applyVisibility(); }
}

/* ===================================================================
   SELECCIÓ
   =================================================================== */
function select(id, opts={}){
  if(id && !EL[id]) id=null;
  const related=S.related, ob=selBranch();
  S.selected=id; S.related=new Set(); S.ritsHl=null;
  if(id && opts.fromList){ ensureVisible(id); }
  if(sceneReady){
    for(const key of new Set([...related,S.hover])) for(const m of (G.byEl[key]||[])) applyEmissive(m);
    const nb=selBranch(); if(ob||nb) for(const m of G.meshes) if(m.userData.branch) applyEmissive(m);
    updateSelBox(); invalidate();
  }
  renderInfo(); renderList(); updateStatus(); needLabels=true;
  $('#vCenter').disabled = !id || EL[id].noModel || !sceneReady;
  /* primer s'obre la fitxa: l'enquadrament ja té en compte l'espai que ocupa */
  if(id && opts.openPanel!==false) openDrawer('right',true);
  if(!id && !Q.active && !opts.keepPanel) openDrawer('right',false);
  if(id && opts.fromList && !EL[id].noModel) frameEl(id);
  if(id && Q.active) quizPick(id);
  if(id){ meterFollow(id); workEvent('elem',id); }
}
/* un segon clic sobre l'element seleccionat el deselecciona (al mode «Comprova», cada clic és una resposta) */
function clickDesel(id){ return !!id && id===S.selected && !Q.active; }
function relatedOf(id){
  const e=EL[id], s=new Set();
  for(const k of ['nets','canals','links','children']) for(const x of (e[k]||[])) if(EL[x]) s.add(x);
  if(e.parent) s.add(e.parent);
  for(const o of Object.values(EL)) if((o.nets||[]).includes(id)||(o.canals||[]).includes(id)||(o.links||[]).includes(id)) s.add(o.id);
  s.delete(id); for(const x of [...s]) if(ritsBad(x)) s.delete(x); return s;
}
function showConnections(id){
  S.related=relatedOf(id);
  for(const r of S.related){ const e=EL[r]; if(!e.noModel && !S.layers[e.layer]) S.layers[e.layer]=true; }
  syncControls(); applyVisibility(); needLabels=true;
  renderInfo();
}

/* ---------- Raycasting: clic vs arrossegament ---------- */
const ray=new THREE.Raycaster(), mouse=new THREE.Vector2();
function shown(o){ while(o){ if(!o.visible) return false; o=o.parent; } return true; }
const PRIO = {punts:4, equips:4, xarxes:3, canalitzacions:2, registres:1, recintes:0};
let pickCache=null;
function pickCandidates(){
  const allowed=new Map();
  const items=[...new Set(G.pick)].filter(o=>{
    const id=(o.userData.proxy?o.parent:o).userData.el;
    if(!id||!shown(o)) return false;
    if(!allowed.has(id)) allowed.set(id,innerPickable(id));
    return allowed.get(id);
  });
  /* el paviment i el terreny tapen el que hi ha soterrat, menys amb «Transparència» */
  const facade=G.arch.filter(m=>m.visible && (m.userData.facade || m.userData.ground && S.mode!=='transp') && m.material!==AM.glass && m.material!==AM.glassRail);
  return {items,facade};
}
function pickAt(cx,cy,{lookThrough=false,far=Infinity}={}){
  pickAt.dist=Infinity;
  if(!sceneReady) return null;
  const r=renderer.domElement.getBoundingClientRect();
  mouse.set(((cx-r.left)/r.width)*2-1, -((cy-r.top)/r.height)*2+1);
  ray.setFromCamera(mouse,camera);
  ray.far=far;
  const {items,facade}=pickCache ||= pickCandidates();
  let hits=ray.intersectObjects(items,false);
  if(hits.length&&facade.length&&!(lookThrough&&S.mode==='transp')){ const fh=ray.intersectObjects(facade,false)[0]; if(fh) hits=hits.filter(h=>h.distance<fh.distance+0.02); }
  const cand=[];
  for(const h of hits){
    const m = h.object.userData.proxy ? h.object.parent : h.object, d=m.userData;
    cand.push({id:d.el, dist:h.distance, m});
  }
  if(!cand.length){ pickAt.dist=Infinity; return null; }
  const d0=cand[0].dist; pickAt.dist=d0; pickAt.near=cand[0].m.userData.leafNear;
  // dins d'una petita profunditat, prioritza punts/equips/cables sobre contenidors
  const win=cand.filter(c=>c.dist<=d0+0.45);
  const pr=id=>EL[id].support ? 2.5 : PRIO[EL[id].layer];   // suports (torre, màstil, tirants, reflector): per sota dels cables
  win.sort((a,b)=> (pr(b.id)-pr(a.id)) || a.dist-b.dist);
  // amb tubs opacs, un tub davant del cable té prioritat
  if(!S.tubesSee && cand[0].m.userData.canal && !cand[0].m.userData.corr) return cand[0].id;
  if(!S.ritsXray && cand[0].m.userData.corr) return cand[0].id;
  return win[0].id;
}
/* ---------- Clic, doble clic i arrossegament ----------
   · Arrossegar (> 6 px o > 600 ms) només gira o desplaça la càmera: mai no selecciona ni obre.
   · Un clic s'executa amb un petit retard (DBL_MS) perquè, si arriba un segon clic, es tracti com a doble clic
     i no es faci el centratge del clic simple.
   · Doble clic sobre una porta, tapa o porta d'armari: l'obre; doble clic sobre la fulla oberta: la tanca. */
const DBL_MS=300;
let down=null, hoverQueued=null, pendingClick=null;
const _lr=new THREE.Raycaster();
function leafMeshes(){ const a=[]; for(const l of LEAVES) l.piv.traverse(o=>{ if(o.isMesh && o.userData.leafKey) a.push(o); }); return a; }
let LEAFM=null;
/* primer impacte sobre l'arquitectura visible (inclou fulles) o sobre una fulla d'element ICT */
function leafAt(cx,cy,lookThrough=false,glassLeaf=false){   // glassLeaf: el vidre d'una porta també compta (passeig a peu)
  if(!sceneReady) return null;
  const r=renderer.domElement.getBoundingClientRect();
  mouse.set(((cx-r.left)/r.width)*2-1, -((cy-r.top)/r.height)*2+1);
  _lr.setFromCamera(mouse,camera);
  LEAFM ||= leafMeshes();
  const objs=[...G.arch.filter(m=>m.visible && !m.userData.sign && (m.material!==AM.glass||glassLeaf&&m.userData.archLeaf) && m.material!==AM.glassRail && m.material!==AM.ghost &&
    (!lookThrough||!m.material.transparent||m.userData.archLeaf)), ...LEAFM.filter(m=>!m.userData.archLeaf && shown(m))];
  const h=_lr.intersectObjects(objs,false).find(h=>shown(h.object));
  if(!h || !h.object.userData.leafKey) return h ? {wall:true, dist:h.distance} : null;
  return {leaf:LEAF_BY_KEY[h.object.userData.leafKey], dist:h.distance};
}
function onPointerDown(ev){ if(!FLIGHT.enabled) down={x:ev.clientX,y:ev.clientY,t:performance.now(),moved:false,btn:ev.button}; }
function onPointerMove(ev){
  if(FLIGHT.enabled) return;
  if(down && Math.hypot(ev.clientX-down.x,ev.clientY-down.y)>6) down.moved=true;
  if(ev.pointerType==='touch') return;
  hoverQueued={x:ev.clientX,y:ev.clientY}; requestFrame();
}
function onPointerUp(ev){
  if(FLIGHT.enabled||!down) return; const d=down; down=null;
  if(d.moved || d.btn!==0 || performance.now()-d.t>600){ return; }  // ha estat un arrossegament: no es fa cap acció
  const now=performance.now(), x=ev.clientX, y=ev.clientY;
  if(pendingClick && now-pendingClick.t<DBL_MS && Math.hypot(x-pendingClick.x,y-pendingClick.y)<16){
    clearTimeout(pendingClick.timer); pendingClick=null; doubleAction(x,y); return;
  }
  if(pendingClick){ clearTimeout(pendingClick.timer); }
  pendingClick={t:now,x,y,timer:setTimeout(()=>{ pendingClick=null; singleAction(x,y); }, DBL_MS)};
}
/* clic simple: selecciona; amb la navegació interactiva, també centra i apropa */
function singleAction(x,y){
  const id=pickAt(x,y), lh=leafAt(x,y);
  if(lh && lh.leaf && lh.leaf.arch && (!id || lh.dist < pickAt.dist-0.05)){ if(lh.leaf.light||lh.leaf.btn) toggleLeaf(lh.leaf); showLeafChip(lh.leaf); return; }   // els mecanismes de llum i els botons de l'ascensor responen a un sol clic
  hideLeafChip();
  if(clickDesel(id)) select(null);
  else if(id){ if(NAV.on && !Q.active) navTo(id); else select(id); }
  else if(!Q.active) select(null);
}
/* doble clic: obre o tanca la fulla que hi ha sota el cursor */
function doubleAction(x,y){
  const lh=leafAt(x,y);
  if(lh && lh.leaf){ toggleLeaf(lh.leaf); if(LEAFCHIP===lh.leaf) showLeafChip(lh.leaf); return; }
  const id=pickAt(x,y); if(!id) return;
  const oid=EL[id].openOf||id, ls=LEAF_OF[oid];
  if(LEAF_BY_KEY[pickAt.near]?.of===oid) toggleLeaf(LEAF_BY_KEY[pickAt.near]);   // interior d'una CTO: només la seva tapa
  else if(ls && ls.length===1) toggleLeaf(ls[0]);
  else if(ls && ls.length){ setOpen(oid,!isOpen(oid)); applyVisibility(); renderInfo(); announce(`${EL[oid].name}: ${isOpen(oid)?'obert':'tancat'}.`); }
}
/* xip flotant per a portes d'arquitectura (no són elements de la ICT) */
let LEAFCHIP=null;
function showLeafChip(l){
  LEAFCHIP=l; const c=$('#leafChip'); c.classList.remove('hidden');
  c.innerHTML=`<span>${esc(leafName(l))}</span><button id="leafTog" class="on">${leafVerb(l)}</button><button id="leafX" aria-label="Amaga">×</button>`;
  $('#leafTog').onclick=()=>{ toggleLeaf(l); showLeafChip(l); };
  $('#leafX').onclick=hideLeafChip;
}
function hideLeafChip(){ LEAFCHIP=null; $('#leafChip')?.classList.add('hidden'); }
let lastHoverAt=0;
function doHover(now){
  if(!hoverQueued) return;
  if(camAnim){ hoverQueued=null; return; }
  if(down && down.moved){ hoverQueued=null; setHover(null); return; }
  if(now && now-lastHoverAt<35){ requestFrame(); return; }
  lastHoverAt=now||performance.now();
  const {x,y}=hoverQueued; hoverQueued=null;
  const id=pickAt(x,y); setHover(id, x, y);
}
function setHover(id,x,y){
  const tip=$('#tip'), cv=renderer.domElement;
  const previous=S.hover;
  if(id!==previous){
    S.hover=id;
    for(const key of [previous,id]) for(const m of (G.byEl[key]||[])) applyEmissive(m);
    invalidate();
  }
  if(!id){ tip.style.display='none'; cv.style.cursor='grab'; return; }
  cv.style.cursor='pointer';
  const r=$('#view3d').getBoundingClientRect(), e=EL[id], oid=e.openOf||id;
  const act = clickDesel(id) ? 'clic per deseleccionar' : NAV.on ? 'clic per apropar-t\'hi' : 'clic per seleccionar';
  if(tip.dataset.id!==id || tip.dataset.act!==act){
    tip.dataset.id=id; tip.dataset.act=act;
    tip.innerHTML=`${famIcon(e)} ${esc(e.sigla? e.sigla+' · ':'')}${esc(shortName(e))} <b>· ${act}${LEAF_OF[oid]?' · doble clic per obrir o tancar':''}</b>`;
  }
  tip.style.display='block';
  const tx=Math.min(x-r.left+14, r.width-tip.offsetWidth-6), ty=Math.max(y-r.top-30,4);
  tip.style.left=tx+'px'; tip.style.top=ty+'px';
}

/* ===================================================================
   ETIQUETES
   =================================================================== */
let needLabels=true; const LBL={}; const NOHOVER = matchMedia('(hover: none)').matches;
function famIcon(e){ return {xarxa:'〰',canal:'◯',recinte:'▣',punt:'●'}[e.fam]; }
function shortName(e){ return e.name; }
function labelText(e){
  let t = e.sigla ? e.sigla : e.name.split(' (')[0].split(' — ')[0];
  if(e.ptype){ const ty={rtv:'RTV',dat:'RJ45',tba:'TBA',fo:'fibra'}[e.ptype]; t = (e.sigla?'BAT ':'Registre ')+ty+(e.dbl?' doble':'')+' · '+ROOM(e.room).name; return `${famIcon(e)} ${t}`; }
  if(e.sigla && e.unit) t+=` ${UNIT(e.unit).name}`;
  else if(!e.sigla && e.unit) t+=` · ${UNIT(e.unit).name}`;
  else if(e.rs) t+=` · ${e.rsTag||e.floor+'a'}`;
  return `${famIcon(e)} ${t}`;
}
function anchorOf(id){
  const b=elBox(id); if(!b) return null;
  const c=b.getCenter(new THREE.Vector3()); c.y=b.max.y+0.05; return c;
}
function labelSet(){
  const s=new Set();
  if(!S.layers.etiquetes) { if(NOHOVER && S.selected) s.add(S.selected); return s; }
  for(const e of Object.values(EL)){
    if(!elVisible(e)) continue;
    if(S.allLabels) s.add(e.id);
  }
  /* sense ratolí (pantalla tàctil) no hi ha «hover»: es mostra només l'etiqueta de l'element seleccionat */
  if(NOHOVER && S.selected) s.add(S.selected);
  for(const id of [...s]) if(!(G.byEl[id]||[]).some(m=>m.visible)) s.delete(id);
  return s;
}
let curLabels=new Set(), refLabelEls=[], VIEW_W=0, VIEW_H=0;
function rebuildLabels(){
  needLabels=false;
  const want=labelSet(); const box=$('#labels');
  for(const id of curLabels) if(!want.has(id)){ LBL[id].el.remove(); delete LBL[id]; }
  const added=[];
  for(const id of want){
    if(!LBL[id]){ const d=document.createElement('div'); d.className='lbl'; d.textContent=labelText(EL[id]); box.appendChild(d); LBL[id]={el:d,w:0,h:0}; added.push(LBL[id]); }
    LBL[id].pos=anchorOf(id);
    const cls='lbl'+(id===S.selected?' sel':S.related.has(id)?' rel':'');
    if(LBL[id].el.className!==cls){ LBL[id].el.className=cls; added.push(LBL[id]); }
  }
  curLabels=want;
  for(const r of refLabelEls) r.el.remove(); refLabelEls=[];
  if(S.layers.etiquetes) for(const r of G.refLabels){
    let show=false;
    if(r.cls==='room') show = (S.mode==='habitatge' && curUnit()===r.unit) || (S.mode==='planta' && S.floor===r.floor && S.allLabels);
    else if(r.unitLbl) show = (S.mode==='planta' && r.floor===S.floor) || (S.mode==='habitatge' && r.unit===curUnit()) || (S.allLabels && S.mode==='oberta');
    else if(r.cls==='zone') show = (S.mode==='planta' && r.floor===S.floor) || (S.allLabels && S.mode==='oberta');
    else show = S.mode==='ict' || (S.mode==='planta' && r.floor===S.floor) || S.allLabels;
    if(S.mode==='habitatge' && r.unit && r.unit!==curUnit()) show=false;
    if(S.mode==='planta' && r.floor!==S.floor) show=false;
    if(!show) continue;
    const d=document.createElement('div'); d.className='lbl '+r.cls; d.textContent=r.text; box.appendChild(d);
    const item={el:d,pos:r.pos,w:0,h:0}; refLabelEls.push(item); added.push(item);
  }
  /* mesura les mides en bloc una sola vegada (sense reflows dins placeLabels) */
  for(const it of added){ it.el.style.display='block'; it.el.style.visibility='hidden'; }
  for(const it of added){ it.w=it.el.offsetWidth; it.h=it.el.offsetHeight; }
  for(const it of added){ it.el.style.visibility=''; }
}
const _v=new THREE.Vector3();
function placeLabels(){
  if(!curLabels.size && !refLabelEls.length) return;
  const W=VIEW_W||$('#view3d').clientWidth, H=VIEW_H||$('#view3d').clientHeight;
  const proj=(pos)=>{
    if(!pos) return null;
    _v.copy(pos).project(camera);
    if(_v.z>1||_v.z<-1||Math.abs(_v.x)>1.1||Math.abs(_v.y)>1.1) return null;
    return [(_v.x+1)*0.5*W, (1-_v.y)*0.5*H];
  };
  const placed=[];
  const order=[...curLabels].sort((a,b)=>(b===S.selected)-(a===S.selected) || (S.related.has(b))-(S.related.has(a)));
  for(const id of order){
    const it=LBL[id], pt=proj(it.pos);
    if(!pt){ it.el.style.display='none'; continue; }
    const x=pt[0]-it.w/2, y=pt[1]-it.h;
    if(id!==S.selected && placed.some(p=>x<p.x+p.w+2 && x+it.w+2>p.x && y<p.y+p.h+1 && y+it.h+1>p.y)){ it.el.style.display='none'; continue; }
    it.el.style.display='block';
    it.el.style.transform=`translate3d(${Math.round(x)}px,${Math.round(y)}px,0)`;
    placed.push({x,y,w:it.w,h:it.h});
  }
  for(const it of refLabelEls){
    const pt=proj(it.pos);
    if(!pt){ it.el.style.display='none'; continue; }
    it.el.style.display='block';
    it.el.style.transform=`translate3d(${Math.round(pt[0]-it.w/2)}px,${Math.round(pt[1]-it.h)}px,0)`;
  }
}

/* ===================================================================
   LLISTA LATERAL
   =================================================================== */
const esc = s => String(s).replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
/* text normalitzat per a la cerca: minúscules i sense accents ni punt volat (accés = acces, instal·lació = instalacio) */
const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[·.]/g,'').toLowerCase();
const famOpen = {xarxa:true, canal:true, recinte:true, punt:true};
function listOrder(e){ return (e.floor==null? (e.noModel?9:0.5) : e.floor===ROOF? -1 : e.floor) * 100 + (e.unit?50:0); }
function renderList(){
  const q=norm(($('#search').value||'').trim()), fl=$('#fltFloor').value;
  const box=$('#list'); let h='';
  for(const [fk,fam] of Object.entries(FAMILIES)){
    let items=Object.values(EL).filter(e=>e.fam===fk && !ritsBad(e.id));
    if(fl==='none') items=items.filter(e=>e.noModel);
    else if(fl!=='any') items=items.filter(e=>!e.noModel && (e.floor===+fl || (e.vertical)));
    if(q){ const words=q.split(/\s+/); items=items.filter(e=>{ const t=e._q ||= (x=>x+' '+x.replace(/ll/g,'l'))(norm(e.name+' '+(e.sigla||'')+' '+(e.what||'')+' '+(e.vt?Object.values(e.vt).map(v=>(v.name||'')+' '+(v.what||'')).join(' '):''))); return words.every(w=>t.includes(w)); }); }
    items.sort((a,b)=>listOrder(a)-listOrder(b));
    h+=`<details class="fam" data-fam="${fk}" ${famOpen[fk]||q?'open':''}><summary>${famIcon({fam:fk})} ${esc(fam.name)} <span class="muted small">(${items.length})</span></summary><ul>`;
    const li=e=>{ const vis = e.noModel ? 'sense 3D' : (elVisible(e) ? '' : 'ocult');
      return `<li><button class="item${e.id===S.selected?' sel':''}" data-id="${e.id}" aria-pressed="${e.id===S.selected}"><span class="ic" aria-hidden="true">${famIcon(e)}</span><span>${esc(e.name)}${e.sigla?` <b>(${esc(e.sigla)})</b>`:''}</span>${vis?`<span class="hid">${vis}</span>`:''}</button></li>`; };
    for(const e of items.filter(e=>!e.unit)) h+=li(e);
    for(const un of UNITS){
      const its=items.filter(e=>e.unit===un.id); if(!its.length) continue;
      const k=fk+'_'+un.id, open = q || famOpen[k] || (S.selected && EL[S.selected].unit===un.id && EL[S.selected].fam===fk);
      h+=`<li><details class="fam sub" data-fam="${k}" ${open?'open':''}><summary>${esc(unitTitle(un))} <span class="muted small">(${its.length})</span></summary><ul>${its.map(li).join('')}</ul></details></li>`;
    }
    h+='</ul></details>';
  }
  box.innerHTML=h;
}

/* ===================================================================
   PANELL D'EXPLICACIÓ
   =================================================================== */
function chip(id){ const e=EL[id]; if(!e) return ''; let t=e.name.split(' — ')[0]; if(e.sigla && !t.includes('('+e.sigla)) t=`${t} (${e.sigla})`; if(e.unit && !e.parent) t+=` · ${UNIT(e.unit).name}`; return `<button class="chip" data-goto="${id}">${famIcon(e)} ${esc(t)}</button>`; }
function renderInfo(){
  const box=$('#infoPanel'), id=S.selected;
  if(!id){
    box.innerHTML = Q.active ? '' : `<div class="card"><h2>Benvingut/da</h2>
    ${CFG.welcome || `<p>Aquest model mostra la <b>ICT</b> (infraestructura comuna de telecomunicacions) d'un edifici amb soterrani d'aparcament, planta baixa amb vestíbul, locals comercials i oficines, i ${NUMF[NF]} plantes amb ${nHab('un habitatge','# habitatges')} per planta (${llista(SIDES)}: ${CONF.N} habitatges), de 2 a 4 dormitoris triats a l'atzar (${SIDES.map((k,i)=>`${k}: ${CONF.dorm[i]}`).join(', ')})${TERR.length?' i terrassa comunitària':''}. La distribució de fibra és en <b>${CONF.star?'estrella':'arbre-branca'}</b>. Pots canviar-ho amb el botó <b>Configura</b>.</p>`}
    <p><b>Com començar:</b></p><ol class="small"><li>Fes clic en un element de l'escena: se selecciona i la càmera s'hi apropa. El botó <b>◀</b> torna a la vista anterior.</li><li>Fes <b>doble clic</b> en una porta, un armari o una tapa per obrir-la; torna-hi a fer doble clic per tancar-la.</li><li>Amb la <b>barra de baix</b> canvies el mode de visualització, actives el senyal i tries l'hora del dia; a <b>Capes</b> tries què es veu i hi tens la llegenda de colors; amb <b>Vistes</b> vas a una planta, a ${MODEL==='cases'?'una casa':'un habitatge'} o a l'interior del ${CFG.rits}.</li><li>Quan acabis d'explorar, posa't a prova amb <b>Comprova què has après</b>.</li></ol>
    <p class="small muted">Famílies: 〰 xarxes (cables) · ◯ canalitzacions (tubs) · ▣ recintes i registres (locals i caixes) · ● punts de connexió i equips.</p></div>`;
    return;
  }
  const e=Object.assign({}, EL[id], (EL[id].vt||{})[S.cap]||{}), fam=FAMILIES[e.fam];
  const loc = e.noModel ? 'No representat al model' : (e.unit? `${unitTitle(UNIT(e.unit))} · ` : '') + (e.floor==null? 'Diverses plantes (tram vertical)' : FLOORNAME(e.floor));
  const parentChain=[]; let p=e.parent; while(p){ parentChain.push(p); p=EL[p].parent; }
  const rel=relatedOf(id);
  const nets=[...rel].filter(x=>EL[x].fam==='xarxa'), cans=[...rel].filter(x=>EL[x].fam==='canal');
  const contains=(e.children||[]).filter(x=>!ritsBad(x));
  const openId=e.openOf||id, canOpen = (e.lid||e.openOf) && !e.noModel;
  box.innerHTML = `<div class="card" aria-label="Fitxa de l'element seleccionat">
   <h2>${famIcon(e)} ${esc(e.name)}${e.sigla?` <span class="muted">(${esc(e.sigla)})</span>`:''}</h2>
   <span class="fambadge">${esc(fam.name)}</span><span class="fambadge zone">Zona ${esc(e.zone||'—')}</span>
   <p style="margin:6px 0"><b>Què és?</b> ${esc(e.what)}</p>
   <p style="margin:6px 0"><b>Per a què serveix?</b> ${esc(e.purpose)}</p>
   <p style="margin:6px 0"><b>On es troba?</b> ${esc(e.where)} <span class="muted small">(${esc(loc)})</span></p>
   ${parentChain.length?`<div class="small"><b>Allotjat a:</b><div class="chips">${parentChain.map(chip).join(' ')}</div></div>`:''}
   ${contains.length?`<div class="small" style="margin-top:6px"><b>Allotja:</b><div class="chips">${contains.map(chip).join(' ')}</div></div>`:''}
   <div class="actions">
    <button data-act="center" ${e.noModel||!sceneReady?'disabled':''}>Centrar</button>
    <button data-act="conn">Veure connexions</button>
    ${canOpen?`<button data-act="open" class="primary" aria-pressed="${isOpen(openId)}">${isOpen(openId)?'Tancar':'Obrir'} ${openId==='rits'?'la porta':(G.doors||[]).some(d=>d.of===openId)&&EL[openId].layer==='recintes'?'les portes':EL[openId].layer==='recintes'?'el recinte':openId==='pi_fo'?'totes les CTO':'la tapa'}</button>`:''}
    ${id==='pi_fo'&&sceneReady?'<button data-act="cto" data-cto="safates">Veure les safates d\'empalmament</button><button data-act="cto" data-cto="panell">Veure els 48 connectors SC/APC</button>':''}
    ${e.fam==='canal'&&!e.noModel?`<button data-act="opencanal">${S.openCanal.has(id)?'Tancar el tram':'Obrir el tram (veure cables)'}</button>`:''}
    <button data-act="desel">Desseleccionar</button>
   </div>
   <details class="more"><summary>Amplia la informació</summary>
    <dl><dt>Què connecta o què allotja</dt><dd>${esc(e.connects)}</dd>
    ${nets.length?`<dt>Xarxes relacionades</dt><dd class="chips">${nets.map(chip).join(' ')}</dd>`:''}
    ${cans.length?`<dt>Canalitzacions relacionades</dt><dd class="chips">${cans.map(chip).join(' ')}</dd>`:''}
    ${(()=>{const o=[...rel].filter(x=>!['xarxa','canal'].includes(EL[x].fam)&&!contains.includes(x)&&!parentChain.includes(x)); return o.length?`<dt>Altres elements relacionats</dt><dd class="chips">${o.map(chip).join(' ')}</dd>`:'';})()}
    </dl>
    <div class="ex"><b>Exemple pràctic:</b> ${esc(e.example)}</div>
    <div class="cf"><b>Confusió habitual:</b> ${esc(e.confusion)}</div>
    ${e.more?`<div class="ex"><b>${esc(e.more[0])}:</b> ${esc(e.more[1])}</div>`:''}
   </details>
   ${S.related.size?`<p class="small muted" style="margin-bottom:0">Elements relacionats ressaltats en blau a l'escena.</p>`:''}
  </div>${inRits(id)||id==='rits'?ritsCardHTML(id):''}`;
}

/* ===================================================================
   MODES I CONTROLS
   =================================================================== */
function setMode(m, silent){
  if(!silent) navPush();
  if(m==='complet'){ m='oberta'; S.layers.facana=true; }
  S.mode=m;
  if(m==='habitatge' && !curUnit()){ S.floor=CFG.floor0; S.unitSide=CFG.side0; }
  syncControls(); applyVisibility();
  if(!silent && renderer){ if(m==='habitatge') flyTo(VIEWS.home().p,VIEWS.home().t); else if(m==='planta') flyTo(VIEWS.floor().p,VIEWS.floor().t); }
  navUI();
}
function syncControls(){
  $('#selMode').value=S.mode; $('#selFloor').value=String(S.floor); $('#selUnit').value=S.unitSide;
  $('#selUnit').disabled = !CFG.unitFloors.includes(S.floor);
  for(const [k] of Object.entries(LAYERS)){ const c=$(`#ly_${k}`); if(c) c.checked=S.layers[k]; }
  const sv=$(`input[name=svc][value=${S.svc}]`); if(sv) sv.checked=true;
  $(`input[name=colorBy][value=${S.colorBy}]`).checked=true;
  $('#optAllLabels').checked=S.allLabels; $('#optTubes').checked=S.tubesSee; $('#optOpenRec').checked=S.openRec; $('#optOpenReg').checked=S.openReg;
  $('#optSat').checked=S.sat; if($('#optCut')) $('#optCut').checked=S.cut; $('#optReduced').checked=S.reduced; $('#selQ').value=GFX.pick; $('#selQ').options[0].textContent=`Automàtica (${GFX_TIERS[GFX.auto||'alta'].name.toLowerCase()})`; $('#transp').value=S.transp; $('#optNav').checked=NAV.on;
  $('#homeFloor').value=String(curUnit()?S.floor:CFG.floor0); $('#homeUnit').value=S.unitSide;
  renderLegend(); hudSync();
}
function updateStatus(){
  const names={oberta:S.layers.facana?CFG.whole:'Façana oberta',transp:'Transparència',ict:'Només ICT',planta:'Planta aïllada',habitatge:CFG.homeMode||'Habitatge detallat'};
  let t=`<b>${names[S.mode]}</b>`;
  if(S.mode==='planta') t+=` · ${FLOORNAME(S.floor)}`;
  if(S.mode==='habitatge'){ const u=UNIT(curUnit()); if(u) t+=` · ${unitTitle(u)}`; }
  if(S.svc!=='all') t+=` · Servei: ${SERVICES[S.svc]}`;
  if(S.selected) t+=` · ${esc(EL[S.selected].sigla||EL[S.selected].name)}`;
  $('#statusChip').innerHTML=t;
  const eye=$('#btnEye'); if(eye){ const def=S0(); const diff=Object.keys(def.layers).some(k=>def.layers[k]!==S.layers[k]) || S.svc!=='all'; eye.classList.toggle('mod',diff); }
  hudSync();
}
function renderLegend(){
  const by=S.colorBy;
  if(by==='real'){ const sw=(c,t)=>`<span><span class="sw" style="background:${c};border:1px solid #888"></span>${t}</span>`;
    $('#legend').innerHTML=`<b>Llegenda — colors d'aspecte real:</b>`+sw('#F4F3EF','Coaxial de RTV · cable de distribució 1 (i cables interiors)')+sw('#1C1D1F','Coaxial de RTV · cable de distribució 2')+sw('#F2C200','Fibra òptica')+sw('#2E9B3F','Connectors de fibra SC/APC')+sw('#9EA4AA','Parells de coure (mànegues, escomeses i cables interiors)')+
      `<span><span class="sw tube"></span>Tub de canalització</span><span><span class="sw box"></span>Recinte o registre</span><span class="muted">Per veure el tram de xarxa, tria «Per tram de xarxa».</span>`; return; }
  let h=`<b>Llegenda — el color dels cables indica ${by==='tram'?'<u>el tram de xarxa</u>':'<u>la tecnologia del cable</u>'}:</b>`;
  if(by==='tram') for(const t of Object.values(TRAMS)) h+=`<span><span class="sw" style="background:${t.color}"></span>${t.sym} ${esc(t.name)}</span>`;
  else for(const t of Object.values(TECHS)) h+=`<span><span class="sw" style="background:${t.color}"></span>${t.sym} ${esc(t.name)} (${t.pattern})</span>`;
  h+=`<span><span class="sw tube"></span>Tub de canalització</span><span><span class="sw box"></span>Recinte o registre</span><span class="muted">Colors: codi didàctic, no obligatori. ${by==='tram'?'Patró de la superfície: tecnologia.':''}</span>`;
  $('#legend').innerHTML=h;
}
function resetView(){ const v=VIEWS.start(); flyTo(v.p,v.t); }
function resetAll(){
  exitFlight();   // abans de recol·locar l'ascensor: durant el passeig no es mou de cop
  meterOpen(false);
  LLUMS.on.clear(); Q.active=false; NAV.stack=[]; pendingView=null; hideLeafChip(); setLiftFloor(0);
  const {reduced,lowq}=S; S=S0(); S.reduced=reduced; S.lowq=lowq; if(sceneReady && CAPBUILT!==S.cap){ clearScope(); withRoot(RITS_ROOT,()=>buildCapVariant(S.cap)); } if(RG.spot) RG.spot.intensity=0;
  applyQuality(); gfxHour(); setSignal(false);
  setLearn('free'); syncControls(); applyVisibility(); select(null); resetView(); setPanel('eye',false); setPanel('views',false);
  for(const w of ['left','right']) openDrawer(w,false); navUI();
}
/* ===================================================================
   NAVEGACIÓ INTERACTIVA: doble clic → vista òptima; «Tornar» → vista anterior
   =================================================================== */
const NAV = {on:true, stack:[]};
const _rc = new THREE.Raycaster();
function pathPoint(pts,u){ let d=u*polyLen(pts); for(let i=1;i<pts.length;i++){ const L=pts[i].distanceTo(pts[i-1]); if(d<=L) return pts[i-1].clone().lerp(pts[i], L>0?d/L:0); d-=L; } return pts[pts.length-1].clone(); }
function bestView(id){
  if(!sceneReady) return null;
  const fixed=CFG.viewOf?.(id); if(fixed) return fixed;   // vista fixa que dona el model (p. ex. dins d'un registre)
  if(id==='arqueta'&&S.mode!=='ict'&&S.mode!=='transp'){ const b=elBox(id), k=b&&ARQD.w/0.4; if(b){ const c=b.getCenter(new THREE.Vector3()), y=MODEL==='cases'?KC.yWalk:0; return {p:V(c.x+0.22*k,y+1.25*k,c.z+0.85*k), t:V(c.x,y-0.12*k,c.z-0.04)}; } }   // des del carrer, per veure-hi a dins
  const b=elBox(id)||elBox(id,false); if(!b) return null;
  let c=b.getCenter(new THREE.Vector3()); const sz=b.getSize(new THREE.Vector3());
  let r=Math.max(sz.length()/2,0.08);
  const cabs=Object.values(G.cables).filter(k=>k.el===id && k.mesh && k.mesh.visible && k.pts.length>1);
  if(cabs.length){ const cb=cabs.reduce((a,k)=>polyLen(k.pts)>polyLen(a.pts)?k:a); c=pathPoint(cb.pts,0.5).applyMatrix4(cb.mesh.matrixWorld); r=Math.min(r,1.6); }
  const vis=visArea(), vf0=camera.fov*Math.PI/180, vf=2*Math.atan(Math.tan(vf0/2)*vis.y), hf=2*Math.atan(Math.tan(vf0/2)*camera.aspect*vis.x), fit=Math.min(vf,hf);
  const want=THREE.MathUtils.clamp(r/Math.sin(fit/2)*1.25, r<0.2 ? 0.22 : (EL[id]?.rs ? 0.55 : 0.75), 45);
  /* eix més prim: cara frontal de registres, preses i plaques */
  const dims=[sz.x,sz.y,sz.z], k=dims.indexOf(Math.min(...dims)), others=dims.filter((_,i)=>i!==k);
  const thin = dims[k] < 0.5*Math.min(...others) && k!==1;
  const own=new Set(G.byEl[id]||[]);
  scene.updateMatrixWorld();
  const reach=new THREE.Sphere(c,want), bounds=new THREE.Sphere();
  const nearby=m=>{
    if(!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
    return reach.intersectsSphere(bounds.copy(m.geometry.boundingSphere).applyMatrix4(m.matrixWorld));
  };
  const occA=G.arch.filter(m=>m.visible && m.material!==AM.glass && m.material!==AM.glassRail && m.material!==AM.ghost && !m.userData.sign && nearby(m));
  const openLeaf = m => { const k=m.userData.leafKey; return k && LEAF_BY_KEY[k] && leafOpen(LEAF_BY_KEY[k]); };   // fulles que s'estan obrint: no tapen
  const occ=[...occA, ...G.meshes.filter(m=>m.visible && !own.has(m) && !m.userData.cable && !openLeaf(m) && !(m.material.transparent && m.material.opacity<0.85) && nearby(m))];
  const curDir=camera.position.clone().sub(controls.target).normalize();
  const candidates=[];
  for(const el of [12,28,45,62,80]) for(let a=0;a<360;a+=20){
    const er=el*Math.PI/180, ar=a*Math.PI/180;
    const d=new THREE.Vector3(Math.cos(er)*Math.sin(ar), Math.sin(er), Math.cos(er)*Math.cos(ar));
    let score = 1 - Math.abs(el-35)/90 + 0.35*d.dot(curDir);
    if(thin){ const n=new THREE.Vector3(); n.setComponent(k,1); score += 1.6*Math.abs(d.dot(n)) - 0.9*(1-Math.abs(d.dot(n))); }
    candidates.push({d,score,order:candidates.length});
  }
  candidates.sort((a,b)=>b.score-a.score);
  let best=null;
  /* Un obstacle només resta punts. Si una direcció ja no pot guanyar, la resta tampoc. */
  for(const blockers of [occ,occA]){
    for(let {d,score,order} of candidates){
      if(best&&score<best.score) break;
      _rc.set(c,d); _rc.near=0; _rc.far=want;
      const h=_rc.intersectObjects(blockers,false)[0];
      const dist=h?h.distance*0.9:want;
      if((h&&dist<r*1.15+0.06)||dist<0.12) continue;
      if(h) score-=0.6*(1-dist/want);
      if(!best||score>best.score||(score===best.score&&order<best.order)) best={score,d,dist,order};
    }
    if(best||occ.length===occA.length) break;
  }
  if(!best) return null;
  return {p:c.clone().add(best.d.clone().multiplyScalar(best.dist)), t:c};
}
/* historial de navegació: càmera i context de visibilitat */
function navState(){ return {p:camera.position.clone(), t:controls.target.clone(), mode:S.mode, floor:S.floor, unitSide:S.unitSide, selected:S.selected,
  layers:Object.assign({},S.layers), svc:S.svc, sat:S.sat, cut:S.cut, tubesSee:S.tubesSee, open:new Map(S.openOv), leaf:new Map(S.leaf), openCanal:new Set(S.openCanal),
  openRec:S.openRec, openReg:S.openReg, ritsRoof:S.ritsRoof, ritsFront:S.ritsFront, ritsCut:S.ritsCut, ritsXray:S.ritsXray, ritsLook:S.ritsLook, lift:LIFT.floor, liftOpen:!!LIFT.open}; }
function navPush(){
  if(!sceneReady) return;
  const st=navState(), l=NAV.stack[NAV.stack.length-1];
  if(l && l.p.distanceTo(st.p)<0.02 && l.t.distanceTo(st.t)<0.02 && l.mode===st.mode && l.floor===st.floor && l.unitSide===st.unitSide && l.selected===st.selected && JSON.stringify(l.layers)===JSON.stringify(st.layers)) return;
  NAV.stack.push(st); if(NAV.stack.length>40) NAV.stack.shift(); navUI();
}
function navTo(id){
  if(!id || !sceneReady) return;
  navPush();
  ensureVisible(id);
  select(id);
  let v=bestView(id);
  if(!v && S.layers.facana){ S.layers.facana=false; syncControls(); applyVisibility(); v=bestView(id); }
  if(!v && EL[id].unit && S.mode!=='habitatge'){ const u=UNIT(EL[id].unit); S.floor=u.f; S.unitSide=u.s; S.mode='habitatge'; syncControls(); applyVisibility(); v=bestView(id); }
  if(v) flyTo(v.p,v.t); else frameEl(id);
  controls.minDistance=0.06;
  navUI();
}
function navBack(){
  const s=NAV.stack.pop(); if(!s) return;
  S.mode=s.mode; S.floor=s.floor; S.unitSide=s.unitSide; S.layers=Object.assign({},s.layers); S.svc=s.svc; S.sat=s.sat; S.cut=s.cut; S.tubesSee=s.tubesSee;
  S.openOv=new Map(s.open); S.leaf=new Map(s.leaf); S.openCanal=new Set(s.openCanal); S.openRec=s.openRec; S.openReg=s.openReg;
  S.ritsRoof=s.ritsRoof; S.ritsFront=s.ritsFront; S.ritsCut=s.ritsCut; S.ritsXray=s.ritsXray; S.ritsLook=s.ritsLook; exitFlight(); setLiftFloor(s.lift,s.liftOpen);
  S.selected=s.selected; S.related=new Set(); S.ritsHl=null;
  syncControls(); applyVisibility(); renderInfo();
  if(!s.selected && !Q.active) openDrawer('right',false);
  $('#vCenter').disabled=!s.selected || !!EL[s.selected]?.noModel;
  flyTo(s.p,s.t); navUI(); announce('Vista anterior recuperada.');
}
function setNav(on){
  NAV.on=on; if(controls) controls.minDistance=0.06;
  navUI(); syncControls();
  announce(on ? 'Navegació interactiva activada: un clic selecciona un element i hi apropa la càmera.' : 'Navegació interactiva desactivada: un clic només selecciona.');
}
function navUI(){
  const bk=$('#vBack'); if(!bk) return;
  bk.disabled=!NAV.stack.length;
  const n=NAV.stack.length;
  bk.title = n ? `Torna a la vista anterior (${n} ${n===1?'pas':'passos'} desats) · tecla Retrocés` : 'No hi ha cap vista anterior';
  bk.setAttribute('aria-label', n ? `Tornar a la vista anterior (${n})` : 'Tornar a la vista anterior (no disponible)');
  $('#backN').textContent = n>1 ? String(n) : '';
}

/* ===================================================================
   DIÀLEGS, ESDEVENIMENTS I INICI
   =================================================================== */
/* calaixos plegables: Elements (esquerra) i Fitxa (dreta).
   En pantalles petites són fulls inferiors i només n'hi ha un d'obert alhora. */
const DRW={left:'#btnLeft', right:'#btnRight'};
/* espai de l'escena tapat pels calaixos oberts (els calaixos se superposen a l'escena) */
function drawerCover(){
  const c={l:0,r:0,b:0}; const W=$('#view3d').clientWidth;
  for(const w of ['left','right']){ const el=$('#'+w); if(!el.classList.contains('open')) continue;
    if(innerWidth<=760) c.b=Math.max(c.b, el.offsetHeight); else if(w==='left') c.l=el.offsetWidth+28; else c.r=el.offsetWidth+28; }
  c.l=Math.min(c.l,W*0.5); c.r=Math.min(c.r,W*0.5); return c;
}
/* fracció visible de l'escena (per calcular la distància d'enquadrament) */
function visArea(){ const el=$('#view3d'), W=el.clientWidth||1, H=el.clientHeight||1, c=drawerCover(); return {x:Math.max(0.3,(W-c.l-c.r)/W), y:Math.max(0.3,(H-c.b-(innerWidth>760?110:0))/H)}; }   // la capçalera i la barra de modes també tapen
function visFrac(){ const v=visArea(); return Math.min(v.x,v.y); }
/* desplaça el centre de projecció cap a la part visible: l'element enquadrat no queda sota la fitxa */
const VOFF={x:0,y:0,tx:0,ty:0};
function syncViewOffset(instant){
  if(!renderer) return;
  const c=drawerCover(); VOFF.tx=(c.r-c.l)/2; VOFF.ty=c.b/2;
  if(instant || S.reduced){ VOFF.x=VOFF.tx; VOFF.y=VOFF.ty; applyViewOffset(); }
}
function applyViewOffset(){
  const el=$('#view3d'), W=el.clientWidth, H=el.clientHeight;
  if(Math.abs(VOFF.x)<0.5 && Math.abs(VOFF.y)<0.5) camera.clearViewOffset(); else camera.setViewOffset(W,H,VOFF.x,VOFF.y,W,H);
  camera.updateProjectionMatrix();
  flightPosition();
}
function openDrawer(which, open){
  const el=$('#'+which), btn=$(DRW[which]); if(!el) return;
  const v = open ?? !el.classList.contains('open');
  el.classList.toggle('open',v); btn.setAttribute('aria-expanded',String(v)); btn.classList.toggle('on',v);
  $('.app').classList.toggle(which+'Open',v);
  if(v && innerWidth<=760) for(const o of Object.keys(DRW)) if(o!==which && $('#'+o).classList.contains('open')) openDrawer(o,false);
  if(v && innerWidth<=760){ setPanel('eye',false); setPanel('views',false); }
  syncViewOffset(); needLabels=true; invalidate();
}
/* menús flotants del visor: ull (capes) i vistes */
function setPanel(which, open){
  const p=$(which==='eye'?'#eyePanel':'#viewMenu'), b=$(which==='eye'?'#btnEye':'#btnViews'); if(!p) return;
  const v = open ?? p.classList.contains('hidden');
  p.classList.toggle('hidden',!v); b.setAttribute('aria-expanded',String(v)); b.classList.toggle('on',v);
  if(v){ setPanel(which==='eye'?'views':'eye',false); if(innerWidth<=760) for(const o of Object.keys(DRW)) openDrawer(o,false); }
}
function buildStaticUI(){
  $('#layerBox').innerHTML=Object.entries(LAYERS).map(([k,n])=>`<label><input type="checkbox" id="ly_${k}" data-layer="${k}"> ${esc(n)}</label>`).join('');
  $('#svcBox').innerHTML=Object.entries(SERVICES).map(([k,n])=>`<label class="opt"><input type="radio" name="svc" value="${k}" ${k==='all'?'checked':''}> ${esc(n)}</label>`).join('');
  $('#conceptsBody').innerHTML=CONCEPTS.map(([t,x])=>`<div class="concept"><h3>${esc(t)}</h3><p style="margin:2px 0">${x}</p></div>`).join('');
  $('#aboutBody').innerHTML=`<h3>Simplificacions i limitacions</h3><ul>${SIMPLIFICATIONS.map(s=>`<li>${esc(s)}</li>`).join('')}</ul>
   ${CFG.about ?? `<h3>Configuració representada</h3><ul><li>RTV: torre de 6 m amb tres tirants i màstil amb antenes TDT, DAB i FM; parabòlica offset amb LNB doble (es pot amagar) → cinc coaxials independents per l\'enllaç superior → capçalera al RITS amb dos amplificadors de FI i mesclador (cable 1: terrestre + SAT A; cable 2: terrestre + SAT B) → dos cables de distribució en arbre-branca amb derivadors a cada registre secundari → dos cables de dispersió (blanc i negre) fins al PAU + repartidor (2 entrades F, una carregada; de 4 a 6 sortides) → xarxa interior en estrella.</li>
   <li>Fibra òptica: operador → arqueta → canalització externa → punt d'entrada general → enllaç inferior → registre principal òptic (punt d'interconnexió) → ${CONF.star?'un cable de dues fibres per habitatge, en estrella, que passa pels registres secundaris sense empalmaments':'cable multifibra de distribució → caixa de segregació amb empalmaments a cada planta → escomesa'} → roseta òptica (PAU) → fibra interior → presa òptica de la sala d'estar → ONT i encaminador (equips de l'usuari) → retorn per la BAT RJ45 doble fins al registre de terminació de xarxa → xarxa interior de parells trenats.</li>
   <li>Preses de cada habitatge (dotació mínima): una de RTV i un registre de parells trenats a la sala, la cuina i cada dormitori (BAT doble a la sala i al dormitori 1), 2 coaxials de TBA (sala i dormitori 1), 1 de fibra òptica a la sala i 1 registre configurable al rebedor. Els banys no en tenen.</li>
   <li>Parells (STDP): mànega de l'operador → ${CONF.nin} regletes Krone d'entrada → ponts → ${CONF.nout} regletes de sortida → mànega de ${CONF.pt} parells (${CONF.lin} línies × 1,2) → sangrat de ${CONF.ppf} parells a cada planta → regleta del registre secundari (${2*CONF.nh} parells connectats, ${PT_FREE} ${PT_FREE===1?'lliure':'lliures'}) → escomesa de 2 parells → dues rosetes RJ45 al PAU.</li></ul>
   <h3>Fonts tècniques</h3><ul><li>Reial decret 346/2011, d'11 de març, Reglament regulador de les infraestructures comunes de telecomunicacions (text consolidat, BOE-A-2011-5834): annex I (RTV), annex II (telefonia i banda ampla) i annex III (canalitzacions, recintes i elements complementaris; apartat 5.13 en la redacció de l'Ordre ECE/983/2019). <a href="https://www.boe.es/buscar/act.php?id=BOE-A-2011-5834" target="_blank" rel="noopener">boe.es</a></li></ul>
   <h3>Fonts dels models del RITS</h3><ul class="small">
    <li>Televes AVANT 12 PRO SAT, ref. 532204: 4 entrades VHF+UHF, 1 d'FM i 1 de satèl·lit (FI, guany 41 dB, alimentació de l'LNB); sortida TV (només terrestre) i sortida TV+SAT. <a href="https://www.televes.com/es/532204-central-programable-avant-12-pro-sat-para-terrestre-satelite-32-filtros-digitales-y-programacion-automatica-avanzada-mediante-asuite-bluetoothr.html" target="_blank" rel="noopener">televes.com</a></li>
    <li>Televes sèrie T12: 509812 (monocanal UHF), 508312 (banda III), 508012 (FI 950‑2150 MHz, alimenta l'LNB, 350 mA màx.), font 549812 (24 V, 2,5 A, classe II), carril 5071, pont F 5074. <a href="https://www.televes.com/es/508012-amplificador-t12-fi-sat-950-2150mhz.html" target="_blank" rel="noopener">televes.com</a></li>
    <li>Mescladors Televes 740710 (TERR + SAT A + SAT B → OUT A i OUT B) i 745210 (MATV + FI → 1 sortida). <a href="https://www.televes.com/es/740710-mezclador-de-se-al-terrestre-y-2-satelites-3-entradas-matv-fi-fi.html" target="_blank" rel="noopener">televes.com</a></li>
    <li>Televes filtre LTE/5G 403201, càrregues 4061 (amb bloqueig de CC) i 4058, adaptador F‑F 4173, connector F roscat 417101 (perfil del plànol CAD07190354 i fotos de referència), cables T100 (exterior PE negre i interior PVC blanc). <a href="https://www.televes.com" target="_blank" rel="noopener">televes.com</a></li>
    <li>Recinte (porta, safata, alimentació elèctrica, il·luminació, ventilació, placa i anell de terra): RD 346/2011, annex III, apartats 5.5 i 7.1. El model en fa una representació orientativa; no n'acredita el compliment.</li></ul>
   <h3>Fonts dels models d'antenes, ONT i registres</h3><ul class="small">
    <li>Televes: antena UHF 149921, antena DAB 1050, antena FM 1201, parabòlica 793102, LNB 747802, Torre 180 (3031, 3032 i 3038), ONT 769507, regleta 2172, caixa de segregació 231301 i PAU 519535 i 519536. <a href="https://www.televes.com" target="_blank" rel="noopener">televes.com</a></li></ul>
   <h3>L'edifici del model</h3><p class="small">Edifici plurifamiliar entre mitgeres amb nucli central d'escala i ascensor: soterrani d'aparcament (18 places, rampa de vehicles, trasters i vestíbul d'independència), planta baixa (vestíbul, local de serveis, RITI, tres locals comercials i oficines), ${NUMF[NF]} plantes amb ${nHab('un habitatge (A)','# habitatges ('+llista(SIDES)+')')}${TERR.length?' i terrassa comunitària':''} al voltant d'un distribuïdor comú i coberta transitable amb el RITS i les antenes. Les dimensions (forjats de 3 m entre plantes, escala de dos trams amb esglaons de 17 × 28 cm, portes de 0,9 m, cabina d'ascensor d'uns 1,4 × 1,9 m) són plausibles però <b>no constitueixen un projecte arquitectònic</b> ni acrediten el compliment del CTE (DB-SUA, DB-SI) ni de la normativa d'accessibilitat.</p>
   <ul class="small"><li>Tipologies generals d'habitatge plurifamiliar amb nucli central i distribuïdor (manuals de projecte i exemples docents d'arquitectura); dimensions d'escales i passos de referència del CTE DB-SUA 1 (consulta orientativa). <a href="https://www.codigotecnico.org" target="_blank" rel="noopener">codigotecnico.org</a></li></ul>
`}
   <h3>Tecnologia</h3><p class="small">Pàgina web estàtica amb Three.js r160 inclòs (sense connexió a internet). Els models glTF dels equips es carreguen si la pàgina se serveix des d'un servidor web; si no, se'n mostra una versió simplificada.</p>`;
}
function bindEvents(){
  $('#list').addEventListener('click',e=>{ const b=e.target.closest('[data-id]'); if(b) select(b.dataset.id,{fromList:true}); });
  $('#list').addEventListener('toggle',e=>{ const d=e.target.closest('details.fam'); if(d) famOpen[d.dataset.fam]=d.open; },true);
  $('#search').addEventListener('input',renderList); $('#fltFloor').addEventListener('change',renderList);
  $('#layerBox').addEventListener('change',e=>{ const k=e.target.dataset.layer; if(k){ S.layers[k]=e.target.checked; applyVisibility(); } });
  $('#svcBox').addEventListener('change',e=>{ if(e.target.name==='svc'){ S.svc=e.target.value; applyVisibility(); } });
  $$('input[name=colorBy]').forEach(r=>r.addEventListener('change',()=>{ S.colorBy=$('input[name=colorBy]:checked').value; applyMaterials(); renderLegend(); }));
  $('#optAllLabels').onchange=e=>{ S.allLabels=e.target.checked; needLabels=true; invalidate(); };
  $('#optTubes').onchange=e=>{ S.tubesSee=e.target.checked; applyMaterials(); };
  $('#optOpenRec').onchange=e=>{ S.openRec=e.target.checked; for(const k of [...S.openOv.keys()]) if(EL[k]?.layer==='recintes') S.openOv.delete(k); for(const l of LEAVES) if(l.of && EL[l.of]?.layer==='recintes') S.leaf.delete(l.key); applyVisibility(); renderInfo(); };
  $('#optOpenReg').onchange=e=>{ S.openReg=e.target.checked; for(const k of [...S.openOv.keys()]) if(EL[k]?.layer!=='recintes') S.openOv.delete(k); for(const l of LEAVES) if(l.of && EL[l.of]?.layer!=='recintes') S.leaf.delete(l.key); applyVisibility(); renderInfo(); };
  $('#optSat').onchange=e=>{ S.sat=e.target.checked; applyVisibility(); };
  if($('#optCut')) $('#optCut').onchange=e=>{ S.cut=e.target.checked; applyVisibility(); };
  $('#optReduced').onchange=e=>{ S.reduced=e.target.checked; };
  $('#selQ').onchange=e=>gfxSetTier(e.target.value);
  $('#selMode').onchange=e=>setMode(e.target.value);
  $('#transp').oninput=e=>{ S.transp=+e.target.value; applyArchOpacity(); };
  $('#selFloor').onchange=e=>{ navPush(); S.floor=+e.target.value; if(S.mode==='habitatge' && !curUnit()) S.mode='planta'; if(S.mode!=='habitatge') S.mode='planta'; syncControls(); applyVisibility(); setView(S.mode==='habitatge'?'home':'floor',{noPush:true}); };
  $('#selUnit').onchange=e=>{ navPush(); S.unitSide=e.target.value; applyVisibility(); if(S.mode==='habitatge') setView('home',{noPush:true}); };
  $('#homeGo').onclick=()=>{ navPush(); S.floor=+$('#homeFloor').value; S.unitSide=$('#homeUnit').value; setView('home',{noPush:true}); if(innerWidth<=760) setPanel('views',false); };
  $$('[data-view]').forEach(b=>b.onclick=()=>{ setView(b.dataset.view); if(innerWidth<=760) setPanel('views',false); });
  $('#zIn').onclick=()=>dolly(0.75); $('#zOut').onclick=()=>dolly(1.33);
  $('#vReset').onclick=()=>{ navPush(); resetView(); };
  $('#vCenter').onclick=()=>{ if(S.selected){ if(NAV.on) navTo(S.selected); else { ensureVisible(S.selected); frameEl(S.selected); } } };
  $('#optNav').onchange=e=>setNav(e.target.checked); $('#vBack').onclick=navBack;
  $('#btnEye').onclick=()=>setPanel('eye'); $('#btnViews').onclick=()=>setPanel('views');
  $('#btnCloseAll').onclick=closeAllLeaves;
  $$('.panelClose').forEach(b=>b.onclick=()=>{ setPanel(b.dataset.panel,false); $(b.dataset.panel==='eye'?'#btnEye':'#btnViews').focus(); });
  addEventListener('keydown',e=>{ if(e.key==='Backspace' && !FLIGHT.enabled && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName||'') && !document.querySelector('dialog[open]')){ e.preventDefault(); navBack(); } });
  $('#infoPanel').addEventListener('click',e=>{
    const g=e.target.closest('[data-goto]'); if(g){ select(g.dataset.goto,{fromList:true}); return; }
    const ra=e.target.closest('[data-ract]'); if(ra){ ritsAction(ra.dataset.ract); return; }
    const a=e.target.closest('[data-act]'); if(!a) return; const id=S.selected;
    if(a.dataset.act==='center'){ ensureVisible(id); frameEl(id); }
    if(a.dataset.act==='conn') showConnections(id);
    if(a.dataset.act==='desel') select(null);
    if(a.dataset.act==='cto') ctoView(a.dataset.cto);
    if(a.dataset.act==='open'){ const oid=EL[id].openOf||id, v=!isOpen(oid); if(v) for(const l of LEAF_OF[oid]||[]) if(l.needs && !isOpen(l.needs)) setOpen(l.needs,true); setOpen(oid,v); applyVisibility(); renderInfo(); announce(`${EL[oid].name}: ${isOpen(oid)?'obert':'tancat'}.`); }
    if(a.dataset.act==='opencanal'){ S.openCanal.has(id)?S.openCanal.delete(id):S.openCanal.add(id); applyMaterials(); renderInfo(); }
  });
  $('#infoPanel').addEventListener('change',e=>{
    if(e.target.name==='ritsCap'){ setCap(e.target.value); }
    if(e.target.name==='ritsLook'){ S.ritsLook=e.target.value; applyVisibility(); renderInfo(); }
  });
  bindQuiz();
  $$('[data-learn]').forEach(b=>b.onclick=()=>setLearn(b.dataset.learn));
  $('#btnConcepts').onclick=()=>$('#dlgConcepts').showModal(); $('#btnAbout').onclick=()=>$('#dlgAbout').showModal(); $('#btnHelp').onclick=()=>$('#help').classList.toggle('hidden');
  $$('.closeDlg').forEach(b=>b.onclick=()=>b.closest('dialog').close());
  $('#btnResetAll').onclick=resetAll;
  $$('.drawerClose').forEach(b=>b.onclick=()=>{ openDrawer(b.dataset.close,false); $(DRW[b.dataset.close]).focus(); }); $('#btnLeft').onclick=()=>openDrawer('left'); $('#btnRight').onclick=()=>openDrawer('right');
  $('#helpOk').onclick=()=>{ $('#help').classList.add('hidden'); try{ localStorage.setItem('ict3d.helpSeen','1'); }catch(_){} renderer?.domElement.focus(); };
  addEventListener('keydown',e=>{ if(e.key!=='Escape' || document.querySelector('dialog[open]')) return;
    if(pauseFlight()) return;
    if(!$('#eyePanel').classList.contains('hidden')||!$('#viewMenu').classList.contains('hidden')){ setPanel('eye',false); setPanel('views',false); return; }
    if(!$('#help').classList.contains('hidden')){ $('#help').classList.add('hidden'); return; }
    if(LEAFCHIP){ hideLeafChip(); return; }
    if(S.selected){ select(null); return; }
    for(const w of ['left','right']) openDrawer(w,false); });
  $('#view3d').addEventListener('pointerdown',e=>{ if(e.target===renderer?.domElement && innerWidth<=760){ setPanel('eye',false); setPanel('views',false); } });
}
function dolly(k){
  if(!sceneReady||FLIGHT.enabled) return;
  const off=camera.position.clone().sub(controls.target); const d=THREE.MathUtils.clamp(off.length()*k, controls.minDistance, controls.maxDistance);
  flyTo(controls.target.clone().add(off.setLength(d)), controls.target.clone());
}
function onResize(){
  if(!renderer) return;
  const el=$('#view3d'), w=el.clientWidth, h=el.clientHeight;
  VIEW_W=w; VIEW_H=h;
  const size=renderer.getSize(new THREE.Vector2());
  if(size.x!==w||size.y!==h) renderer.setSize(w,h,false);
  camera.aspect=w/Math.max(h,1); syncViewOffset(true); needLabels=true; invalidate();
}
function applyQuality(){
  if(!renderer) return;
  const ratio=gfxPixelRatio(); $('.app').classList.toggle('lite',GFX.tier==='baixa'||GFX.tier==='mitjana');   // sense vidre desenfocat
  gfxQuality();
  if(renderer.getPixelRatio()!==ratio){ renderer.setPixelRatio(ratio); onResize(); }
  shadowRefresh();
}
function initGL(){
  try{
    const c=document.createElement('canvas'); const ok=!!(window.WebGLRenderingContext && (c.getContext('webgl2')||c.getContext('webgl')));
    if(!ok) throw new Error('sense WebGL');
    renderer=new THREE.WebGLRenderer({antialias:true, powerPreference:'high-performance'});
  }catch(err){ renderer=null; $('#nogl').style.display='flex'; $('#help').classList.add('hidden'); return false; }
  renderer.domElement.tabIndex=0; renderer.domElement.setAttribute('aria-label',CFG.sceneLabel+'. Usa la llista d\'elements per seleccionar amb el teclat.');
  $('#view3d').prepend(renderer.domElement);
  scene=new THREE.Scene(); scene.matrixWorldAutoUpdate=false;   // ho fa cullBegin()
  camera=new THREE.PerspectiveCamera(42,1,0.01,3200);
  gfxInit(); renderer.setPixelRatio(gfxPixelRatio());   // cel, sol, ombres i postprocés: js/grafics.js
  controls=new OrbitControls(camera, renderer.domElement);
  controls.enableDamping=true; controls.dampingFactor=0.12; controls.minDistance=0.06; controls.maxDistance=80+2*Math.max(0,DYR); controls.zoomToCursor=true; controls.zoomSpeed=1.1; controls.rotateSpeed=0.8;
  controls.maxPolarAngle=Math.PI*0.495; controls.screenSpacePanning=true;
  controls.addEventListener('change',()=>{ const t=controls.target, K=CFG.clamp; t.x=THREE.MathUtils.clamp(t.x,...K.x); t.y=THREE.MathUtils.clamp(t.y,...K.y); t.z=THREE.MathUtils.clamp(t.z,...K.z); invalidate(); });
  controls.addEventListener('start',()=>{ camAnim=null; });
  const cv=renderer.domElement;
  // Zoom suau: la roda no mou la càmera de cop; s'acumula i loop() l'envia a OrbitControls a trossos (wheelTick)
  $('#view3d').addEventListener('wheel',e=>{ if(WHEEL.pass || e.target!==cv || S.reduced || !controls.enabled || !controls.enableZoom) return;
    e.preventDefault(); e.stopPropagation(); const d=e.deltaY*(e.deltaMode===1?33:e.deltaMode===2?400:1);
    if(Math.sign(d)!==Math.sign(WHEEL.d)) WHEEL.d=0; WHEEL.d+=d; WHEEL.x=e.clientX; WHEEL.y=e.clientY; requestFrame(); },{capture:true,passive:false});
  cv.addEventListener('pointerdown',onPointerDown); cv.addEventListener('pointermove',onPointerMove);
  cv.addEventListener('pointerup',onPointerUp); cv.addEventListener('pointerleave',()=>{ hoverQueued=null; setHover(null); });
  cv.addEventListener('pointercancel',()=>{ down=null; hoverQueued=null; setHover(null); });
  cv.addEventListener('webglcontextrestored',()=>{ SEL_GLOW.w=0; GFX.envStudio=null; gfxFreeTargets(); gfxHour(); invalidate(); });
  bindFlight(cv);
  addEventListener('resize',onResize); new ResizeObserver(onResize).observe($('#view3d'));
  return true;
}
const WHEEL={d:0,x:0,y:0,pass:false};
function wheelTick(dt){
  if(!WHEEL.d) return;
  let d=WHEEL.d*(1-Math.exp(-dt*16)); if(Math.abs(WHEEL.d-d)<0.5) d=WHEEL.d; WHEEL.d-=d;
  WHEEL.pass=true; renderer.domElement.dispatchEvent(new WheelEvent('wheel',{deltaY:d,clientX:WHEEL.x,clientY:WHEEL.y,bubbles:true,cancelable:true})); WHEEL.pass=false;
}
/* ===================================================================
   RENDIMENT: no es dibuixa el que no es veu
   - Oclusió: si un registre (RITI, secundari, RTR…) té la tapa tancada i la càmera és a fora, no es dibuixa
     res del que hi ha a dins (malles de G.meshes que hi caben senceres). Els recintes (RITI, RITS) no hi
     entren: el terra i el sostre són de l'edifici i en el mode «Només ICT» es veuen per dins.
   - Detall: les peces que a la pantalla farien menys d'un píxel (connectors, cargols… vistos de lluny).
   Les malles només s'amaguen mentre dura renderer.render(): m.visible de l'aplicació no canvia.
   - La imatge només es torna a dibuixar quan alguna cosa canvia (invalidate()).
   =================================================================== */
const OCC={cs:null, n:0, px:1}, HID=[], SMALL_MESHES=[];   // px: radi mínim a la pantalla (px CSS)
function occBoxes(){   // amb totes les tapes tancades (a l'arrencada)
  OCC.cs=[]; scene.updateMatrixWorld(true);
  for(const e of Object.values(EL)){ const own=e.lid && e.layer!=='recintes' && G.byEl[e.id]; if(!own || !own.length) continue;
    const box=new THREE.Box3();
    for(const m of own) if(meshWorldBox(m,_tmpBox)) box.union(_tmpBox);
    if(!box.isEmpty()) OCC.cs.push({id:e.id, own, box:box.expandByScalar(0.001), cam:box.clone().expandByScalar(0.08), items:[]}); }
}
function occAssign(){   // malles noves (p. ex. la variant de capçalera que es construeix més tard)
  for(; OCC.n<G.meshes.length; OCC.n++){
    const m=G.meshes[OCC.n], d=m.userData; m.updateWorldMatrix(true,false);
    if(meshWorldBox(m,_tmpBox)){
      for(const c of OCC.cs) if(c.id!==d.el && c.id!==d.lidOf && c.box.containsBox(_tmpBox)) c.items.push(m);
    }
    const g=m.geometry;
    if(g && m.frustumCulled){
      if(!g.boundingSphere) g.computeBoundingSphere();
      if(g.boundingSphere && g.boundingSphere.radius<0.6 && !m.children.some(ch=>!ch.userData.proxy)) SMALL_MESHES.push(m);
    }
  }
}
function occClosed(c){
  if(!elVisible(EL[c.id]) || isOpen(c.id) || c.cam.containsPoint(camera.position)) return false;
  for(const l of (LEAF_OF[c.id]||[])) if(l.cur>0.001) return false;   // tapa que encara s'està tancant
  for(const m of c.own) if(m.visible && m.material.transparent && m.material.opacity<1) return false;
  return true;
}
/* Portes, armaris i mecanismes tancats dels habitatges: es dibuixen fusionats (una malla per habitatge, tipus i material).
   Quan se n'obre algun, el seu grup torna a les fulles soltes. No compten per a la selecció: només existeixen mentre es dibuixa. */
const LEAFP=[];
function leafProxies(){
  scene.updateMatrixWorld(true); const gr=new Map();
  for(const l of LEAVES){ const t=/^(arm|int|por|rpl):/.exec(l.key); if(!t) continue; const k=l.flags.unit+t[1]; if(!gr.has(k)) gr.set(k,{leaves:[],ms:[]}); const g=gr.get(k); g.leaves.push(l); l.piv.traverse(m=>{ if(m.isMesh) g.ms.push(m); }); }
  for(const g of gr.values()){
    const by=new Map(); for(const m of g.ms){ if(!by.has(m.material)) by.set(m.material,[]); const c=m.geometry.clone().applyMatrix4(m.matrixWorld); by.get(m.material).push(c.index?c.toNonIndexed():c); }
    g.px=[...by].map(([mat,geos])=>{ const m=new THREE.Mesh(mergeGeos(geos),mat); m.receiveShadow=true; m.visible=false; scene.add(m); return m; }); LEAFP.push(g); }
}
const _sp=new THREE.Sphere();
function cullBegin(){
  for(const g of LEAFP) if(g.ms[0].visible && g.leaves.every(l=>l.cur<0.001)){ for(const m of g.ms){ m.visible=false; HID.push(m); } for(const m of g.px){ m.visible=true; m.castShadow=g.ms[0].castShadow; } }
  if(!OCC.cs) occBoxes(); occAssign();
  for(const c of OCC.cs) if(occClosed(c)) for(const m of c.items) if(m.visible){ m.visible=false; HID.push(m); }
  /* interior de les CTO i dels equips practicables amb la tapa tancada (solo: versió fusionada, només tancada) */
  const shut=l=>l.cur<0.001 && l.shell.visible && l.shell.material.opacity>=1, hide=a=>{ for(const m of a) if(m.visible){ m.visible=false; HID.push(m); } };
  for(const l of LEAVES) if(l.inner && !shut(l)){ if(l.solo) hide(l.solo); } else if(l.inner){ hide(l.inner); if(l.shared && shut(l.mate)) hide(l.shared); }
  scene.updateMatrixWorld();   // el renderer no ho torna a fer (matrixWorldAutoUpdate=false)
  const cp=camera.position, k=(VIEW_H||renderer.domElement.clientHeight)/2/Math.tan(camera.fov*Math.PI/360), sel=S.selected;
  for(let i=0;i<SMALL_MESHES.length;i++){
    const m=SMALL_MESHES[i];
    if(!m.visible || m.userData.el===sel || SEL_GLOW.srcSet.has(m)) continue;
    _sp.copy(m.geometry.boundingSphere).applyMatrix4(m.matrixWorld);
    const d=_sp.center.distanceTo(cp);
    if(d>_sp.radius && _sp.radius*k<OCC.px*d){ m.visible=false; HID.push(m); }
  }
}
function cullEnd(){ for(const g of LEAFP) for(const m of g.px) m.visible=false; for(const m of HID) m.visible=true; HID.length=0; }
/* Només es demana un fotograma quan cal actualitzar l'escena o comprovar el cursor. */
let dirty=true, frameRequest=0, lastFrame=0;
const _pm=new THREE.Matrix4(), _vm=new THREE.Matrix4();
function requestFrame(){ if(sceneReady&&!frameRequest&&!document.hidden) frameRequest=requestAnimationFrame(loop); }
function invalidate(){ dirty=true; requestFrame(); }
document.addEventListener('visibilitychange',()=>invalidate());
function viewOffsetMoving(){ return Math.abs(VOFF.x-VOFF.tx)>0.5 || Math.abs(VOFF.y-VOFF.ty)>0.5; }
function loop(now){
  const dt=lastFrame?Math.min((now-lastFrame)/1000,0.1):1/60; lastFrame=now;
  let moving=false;
  try{
    if(document.hidden) return;
    if(camAnim){ const u=THREE.MathUtils.clamp((now-camAnim.s)/camAnim.d,0,1), k=u*u*u*(u*(u*6-15)+10);
      camera.position.lerpVectors(camAnim.p0,camAnim.p1,k); controls.target.lerpVectors(camAnim.t0,camAnim.t1,k); if(u>=1) camAnim=null; }
    const liftMoving=!!LIFT.cab&&liftTick(dt);   // abans que el passeig: la cabina s'endú qui hi va a dins
    let cameraMoving;
    if(FLIGHT.enabled) cameraMoving=flightTick(dt);
    else { wheelTick(dt); cameraMoving=controls.update(); }
    if(viewOffsetMoving()){ const k=Math.min(1,dt*10); VOFF.x+=(VOFF.tx-VOFF.x)*k; VOFF.y+=(VOFF.ty-VOFF.y)*k; if(Math.abs(VOFF.x-VOFF.tx)<=0.5) VOFF.x=VOFF.tx; if(Math.abs(VOFF.y-VOFF.ty)<=0.5) VOFF.y=VOFF.ty; applyViewOffset(); }
    const leafMoving=leavesTick(dt);
    camera.updateMatrixWorld();
    if(leafMoving&&hoverQueued) scene.updateMatrixWorld();
    doHover(now);
    const cameraChanged=!_vm.equals(camera.matrixWorld)||!_pm.equals(camera.projectionMatrix);
    if(cameraChanged){ _vm.copy(camera.matrixWorld); _pm.copy(camera.projectionMatrix); }
    moving=cameraMoving||leafMoving||liftMoving||camAnim||WHEEL.d||viewOffsetMoving();
    const changed=dirty||cameraChanged||leafMoving||needLabels;
    if(!changed&&!gfxPending()) return;                         // res no ha canviat i la imatge ja està refinada
    dirty=false;
    if(GFX.anim) GU.uTime.value+=dt;
    if(leafMoving) gfxShadowsDirty();
    if(changed){ if(needLabels) rebuildLabels(); placeLabels(); }
    gfxPace(dt*1000,changed&&moving);
    try{ gfxFrame(changed); }finally{ cullEnd(); }
    if(changed) queueFlightAim();
  }finally{
    frameRequest=0;
    if(moving||dirty||gfxPending()) requestFrame();
    if(!frameRequest) lastFrame=0;
  }
}
/* =====================================================================
   ARQUITECTURA DE L'EDIFICI
   Soterrani (aparcament), planta baixa (vestíbul, RITI, local de serveis,
   locals comercials i oficines: js/locals.js), de dues a vuit plantes amb un a quatre habitatges (A, B, C, D; CONF, a dades.js) i coberta.
   Coordenades: x (amplada) -11,5..11,5, z (fondària) -15..5 (façana principal a z=5).
   Els habitatges es defineixen en coordenades de l'habitatge A i es reflecteixen:
   B (x → -x), D (z → -10-z) i C (x → -x, z → -10-z).
   ===================================================================== */
const BLD = {x0:-11.5, x1:11.5, z0:-15, z1:5, H:2.8,
  core:{x0:-2, x1:2},
  stair:{x0:-2.0, x1:0.3, lL:[-2.0,-0.88], lR:[-0.82,0.3], z0:1.3, tread:0.28, n:8, zl:3.54, z1:4.75},
  lift:{x0:0.4, x1:1.9, z0:2.75, z1:4.75, wz0:2.65, dx0:0.75, dx1:1.65},
  pat:{x0:-0.2, x1:1.64, z0:-5.25, z1:-4.75, zf:-4.35},
  well:{x0:-2, x1:2, z0:-15, z1:-8},
  bas:{x0:-11.5, x1:15.9, z0:-22, z1:5, ramp:{x0:11.8, x1:15.6, z0:-12, z1:5}}};
if(MODEL==='edifici' && DYR>0) CFG.shadowC=[0,4+DYR/2,-5]; if(MODEL==='edifici') CFG.shadowR=52;
CFG.flightArea=()=>({...BLD.bas,bottom:yb(-1),roof:yb(ROOF)});
const XS = u => (u.s==='A'||u.s==='D') ? 1 : -1;
const ZM = u => (u.s==='C'||u.s==='D');
const SZ = u => ZM(u) ? -1 : 1;
const mz = (u,z) => ZM(u) ? -10 - z : z;

/* ---------- acabats de superfície, amb textura periòdica i relleu a escala real ---------- */
const FINISHES={
  plaster:{size:[0.85,0.85], detail:[11,11,58,58], relief:0.0009, roughness:0.94, tone:8},
  concrete:{size:[1.6,1.6], detail:[7,7,72,72], relief:0.0022, roughness:0.88, tone:20},
  asphalt:{size:[1.4,1.4], detail:[6,6,106,106], relief:0.0025, roughness:0.98, tone:31},
  tile:{size:[2.4,2.4], detail:[8,8,45,45], relief:0.0015, roughness:0.46, tone:11, joints:4},
  pavers:{size:[2.4,1.6], detail:[8,8,54,54], relief:0.003, roughness:0.86, tone:18, joints:4},
  panot:{size:[1.6,1.6], detail:[7,7,230,230], relief:0.0035, roughness:0.9, tone:20, joints:8, n:1024},      // rajola hidràulica de 20 × 20 cm amb flor de quatre pètals
  vorada:{size:[4,4], detail:[9,9,250,250], relief:0.002, roughness:0.84, tone:24, joints:4, n:512},          // peces de pedra d'1 m
  asfalt:{size:[1.5,1.5], detail:[5,5,170,170], relief:0.004, roughness:0.97, tone:18, n:512},                // aglomerat amb l'àrid a la vista
  clay:{size:[1.2,0.9], detail:[7,5,46,46], relief:0.0018, roughness:0.79, tone:18},
  grass:{size:[5,5], detail:[14,16,110,112], relief:0.004, roughness:0.99, tone:17},
  hedge:{size:[0.9,0.9], detail:[30,30,84,84], relief:0.03, roughness:0.95, tone:62},
  fabric:{size:[0.16,0.16], detail:[4,4,64,64], relief:0.0012, roughness:0.96, tone:16},
  wood:{size:[0.62,2.2], detail:[18,3,112,9], relief:0.0008, roughness:0.57, tone:28}
};
const FINISH_MATS={};
function surfaceFinish(kind){
  if(FINISH_MATS[kind]) return FINISH_MATS[kind];
  const {size,detail,relief,roughness,tone,joints,n=256}=FINISHES[kind], mottling=kind==='grass'?0.45:1.3;
  let seed=137;
  const rand=()=>{ seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; };
  const noise=(nx,ny)=>{ const grid=Float32Array.from({length:nx*ny},rand);
    return (u,v)=>{ const x=u*nx,y=v*ny, i=Math.floor(x),j=Math.floor(y), a=x-i,b=y-j;
      const ax=a*a*(3-2*a), by=b*b*(3-2*b), at=(p,q)=>grid[(q%ny)*nx+p%nx];
      return THREE.MathUtils.lerp(THREE.MathUtils.lerp(at(i,j),at(i+1,j),ax),THREE.MathUtils.lerp(at(i,j+1),at(i+1,j+1),ax),by); }; };
  const broad=noise(detail[0],detail[1]), fine=noise(detail[2],detail[3]);
  const panels=joints?Float32Array.from({length:joints*joints},rand):null;
  const color=new Uint8ClampedArray(n*n), height=new Uint8ClampedArray(n*n);
  for(let y=0;y<n;y++) for(let x=0;x<n;x++){
    const u=x/n,v=y/n, i=y*n+x, large=broad(u,v)-0.5, grain=fine(u,v)-0.5;
    let shade=241+tone*(mottling*large+1.5*grain)+5*(rand()-0.5), depth=128+42*large+78*grain;
    if(joints){
      const row=v*joints, col=u*joints+(kind==='pavers'&&Math.floor(row)%2?0.5:0);
      const edge=Math.min(Math.abs(row-Math.round(row)),Math.abs(col-Math.round(col)));
      const seam=1-THREE.MathUtils.smoothstep(edge,0.003,kind==='tile'?0.012:kind==='vorada'?0.008:0.024);
      shade+=18*(panels[Math.floor(row)*joints+Math.floor(col)%joints]-0.5)-46*seam; depth-=64*seam;
    }
    if(kind==='panot'){   // solcs de la flor: contorn dels pètals, nervi central i botó
      const a=2*(u*joints%1)-1, b=2*(v*joints%1)-1, r=Math.hypot(a,b), k=Math.abs(Math.cos(2*Math.atan2(b,a))), q=Math.min(Math.abs(a),Math.abs(b));
      const e=Math.min(Math.abs(r-(0.24+0.56*Math.pow(k,0.75)-0.07*THREE.MathUtils.smoothstep(k,0.965,1))), r>0.2&&r<0.6?q:9, Math.abs(r-0.15)), g=1-THREE.MathUtils.smoothstep(e,0.018,0.05);
      shade-=44*g; depth-=70*g; }
    else if(kind==='asfalt'){ const st=THREE.MathUtils.smoothstep(grain,0.16,0.3), pit=THREE.MathUtils.smoothstep(-grain,0.2,0.34); shade+=-22+34*st*(0.5+0.5*rand())-46*pit; depth+=40*st-60*pit; }
    color[i]=shade; height[i]=depth;
  }
  const texture=(values,srgb)=>{
    const tex=canvasTex(n,n,(g)=>{ const pixels=g.createImageData(n,n);
      for(let i=0;i<values.length;i++){ const j=4*i; pixels.data[j]=pixels.data[j+1]=pixels.data[j+2]=values[i]; pixels.data[j+3]=255; }
      g.putImageData(pixels,0,0); },srgb);
    tex.wrapS=tex.wrapT=THREE.RepeatWrapping; tex.repeat.set(1/size[0],1/size[1]); return tex;
  };
  return FINISH_MATS[kind]={map:texture(color,true),bumpMap:texture(height,false),bumpScale:relief,roughness};
}
function archFinish(color,kind){ const m=new THREE.MeshStandardMaterial({color,...surfaceFinish(kind)}); m.defines.GFX_MACRO=kind==='grass'?2:1; return m; }   // GFX_MACRO: variació de to a gran escala
/* material llis d'arquitectura i mobiliari; r: rugositat, m: metal·licitat */
function archPlain(color,o={}){ return new THREE.MeshStandardMaterial(Object.assign({color, roughness:0.72, metalness:0},o)); }
function archMetal(color,r=0.42,m=0.75){ return archPlain(color,{roughness:r, metalness:m}); }
/* vidre: transparent, amb els reflexos sencers (GFX_GLASS, js/grafics.js) */
function archGlass(color,opacity){ const m=archPlain(color,{transparent:true, opacity, depthWrite:false, roughness:0.04, envMapIntensity:1.25}); m.defines.GFX_GLASS=1; return m; }
/* Projecció en metres abans de fusionar peces, amb les juntes alineades entre caixes veïnes. */
function surfaceUV(g,x=0,y=0,z=0){
  const {position:p,normal:n,uv}=g.attributes;
  for(let i=0;i<p.count;i++){
    const nx=Math.abs(n.getX(i)),ny=Math.abs(n.getY(i)),nz=Math.abs(n.getZ(i));
    if(ny>=nx&&ny>=nz) uv.setXY(i,p.getX(i)+x,p.getZ(i)+z);
    else if(nx>nz) uv.setXY(i,p.getZ(i)+z,p.getY(i)+y);
    else uv.setXY(i,p.getX(i)+x,p.getY(i)+y);
  }
}
function archMats(){
  const L=archPlain, F=archFinish, K=archMetal;
  AM.wall=F(0xEDE8DF,'plaster'); AM.wallIn=L(0xF6F3EE); AM.facade=F(0xE7DCCB,'plaster'); AM.facade2=F(0xC98F6B,'plaster'); AM.slab=F(0xD9D5CE,'concrete'); AM.roof=F(0xC9C4BB,'concrete');
  AM.edge=F(0xB9B2A6,'concrete'); AM.plinth=F(0xA8A39A,'concrete');
  AM.glass=archGlass(0x6E8C9C,0.26); AM.glassRail=archGlass(0x9CC0CC,0.20);
  AM.ghost=L(0xF6F3EE,{transparent:true, opacity:0.27, depthWrite:false});   // part alta dels envans
  AM.frame=K(0x3F444A,0.45,0.55); AM.rail=K(0x5B6168,0.38,0.8); AM.stair=L(0xCFCAC2); AM.stairEdge=L(0xB2ABA0); AM.furn=F(0xCBB391,'wood'); AM.furn2=F(0x8FA9C0,'fabric'); AM.furn2b=F(0xB4C7D7,'fabric'); AM.furn3=L(0x6C8C5B,{roughness:0.9});
  AM.hedge=F(0x5F8A4A,'hedge');
  AM.ground=F(0xB2C59C,'grass'); AM.side=F(0xA3A09A,'panot'); AM.sideX=F(0xA3A09A,'panot'); AM.terr=F(0xCFCCC6,'pavers'); AM.kerb=F(0xB4B1AA,'vorada'); AM.rig=F(0xC9C7C1,'vorada'); AM.street=F(0x7B7E82,'asfalt'); AM.soil=F(0x8B6B4A,'asphalt'); AM.found=F(0xB8B2A8,'concrete');
  AM.park=F(0x9EA2A6,'concrete'); AM.line=L(0xF4F4F0); AM.lineY=L(0xE8C547); AM.concrete=F(0xB7B5B0,'concrete'); AM.door=F(0x9A7A58,'wood'); AM.doorM=K(0x8E979F,0.5,0.5); AM.liftDoor=K(0xB9C0C6,0.34,0.85);
  AM.car1=L(0x3F6FB5); AM.car2=L(0xB8433A); AM.car3=L(0xD9D9D4); AM.car4=L(0x3E4348); AM.tyre=L(0x222222,{roughness:0.95});
  AM.carV=new THREE.MeshPhysicalMaterial({vertexColors:true, roughness:0.42, metalness:0.12, clearcoat:1, clearcoatRoughness:0.05});   // cotxes (colors per vèrtex)
  AM.shop=F(0xEFE6D2,'plaster'); AM.shelf=F(0xB98B5E,'wood'); AM.awning=L(0x2F8A5B); AM.tile=L(0xD8CDBB); AM.lobby=F(0xE2DBD0,'tile'); AM.shopFloor=F(0xD8CDBB,'tile');
  AM.fridgeLight=L(0xF6FAFF,{emissive:0xC8DCFF});
  /* textura de la llauna de beguda energètica (models/llauna_monki.jpg; reserva procedural si s'obre amb file://) */
  let canTex;
  if(location.protocol!=='file:'){
    canTex=new THREE.TextureLoader().load('models/llauna_monki.jpg',()=>{ if(renderer) invalidate(); });
    canTex.colorSpace=THREE.SRGBColorSpace; canTex.anisotropy=4;
  } else {
    canTex=canvasTex(256,256,(g,w,h)=>{ g.fillStyle='#101215'; g.fillRect(0,0,w,h); g.fillStyle='#C5C9CE'; g.fillRect(0,0,w,40); g.fillRect(0,244,w,12);
      g.fillStyle='#4CB2E0'; g.fillRect(0,40,w,36); g.fillStyle='#BD5121'; g.beginPath(); g.arc(w/2,132,38,0,Math.PI*2); g.fill();
      g.fillStyle='#fff'; g.beginPath(); g.arc(w/2-15,120,12,0,Math.PI*2); g.arc(w/2+15,120,12,0,Math.PI*2); g.fill();
      g.fillStyle='#4CB2E0'; g.font='700 22px Arial,sans-serif'; g.textAlign='center'; g.fillText('MONKI',w/2,205); g.fillStyle='#BD5121'; g.fillText('DONKY',w/2,228); });
  }
  AM.monkiCan=new THREE.MeshStandardMaterial({color:0xffffff, map:canTex, roughness:0.32, metalness:0.28});
  AM.ref=new THREE.LineBasicMaterial({color:0x5D6B7A});
  AM.list=[AM.sideX,AM.hedge,AM.wall,AM.wallIn,AM.facade,AM.facade2,AM.slab,AM.roof,AM.edge,AM.plinth,AM.frame,AM.rail,AM.stair,AM.stairEdge,AM.furn,AM.furn2,AM.furn2b,AM.furn3,AM.found,AM.park,AM.concrete,AM.door,AM.doorM,AM.liftDoor,AM.shop,AM.shelf,AM.tile,AM.lobby,AM.shopFloor,AM.car1,AM.car2,AM.car3,AM.car4,AM.tyre,AM.carV,AM.line,AM.lineY,AM.awning,AM.fridgeLight,AM.monkiCan];
}

/* ---------- cua de caixes d'arquitectura: es fusionen per material i etiquetes ---------- */
const ARCHQ = new Map(); const COLL=[];   // COLL: caixes per a les col·lisions del mode primera persona
let archN=0;
/* Increment de cada caixa (1,5–9 mm per costat; fins a 12 si cal). Dues cares al mateix pla, mirant cap al mateix costat i de material diferent parpellegen
   (z-fighting): es tria l'increment que les separa almenys ARCH_GAP de totes les que ja hi ha a prop. L'estructura prefereix
   increments petits i els acabats de façana, grans, perquè sempre quedi a sobre el mateix. */
const ARCH_GAP=0.0014, ARCH_E=[0,1,2,3,4,5,6,7,0.5,1.5,2.5,3.5,4.5].map(k=>0.0015*(1+k)), ARCH_C=3, ARCHB={grid:new Map(), big:[]};
function archInf(w,h,d,x,y,z,mat,exact){
  const lo=[x-w/2,y-h/2,z-d/2], hi=[x+w/2,y+h/2,z+d/2], near=new Set(ARCHB.big), cells=[], c0=lo.map(v=>Math.floor((v-0.02)/ARCH_C)), c1=hi.map(v=>Math.floor((v+0.02)/ARCH_C));
  const big=(c1[0]-c0[0]+1)*(c1[1]-c0[1]+1)*(c1[2]-c0[2]+1)>400;
  if(big) for(const l of ARCHB.grid.values()) for(const b of l) near.add(b);
  else for(let i=c0[0];i<=c1[0];i++) for(let j=c0[1];j<=c1[1];j++) for(let k=c0[2];k<=c1[2];k++){ const q=i+','+j+','+k; cells.push(q); for(const b of ARCHB.grid.get(q)||[]) near.add(b); }
  const riv=[]; for(const b of near) if(b.mat!==mat && [0,1,2].every(a=>b.lo[a]<hi[a]+0.02 && b.hi[a]>lo[a]-0.02)) riv.push(b);
  const gap=e=>{ let g=1; for(const b of riv) for(let a=0;a<3;a++){ const p=(a+1)%3, q=(a+2)%3;
    if(Math.min(hi[p]+e,b.hi[p])-Math.max(lo[p]-e,b.lo[p])<0.0003 || Math.min(hi[q]+e,b.hi[q])-Math.max(lo[q]-e,b.lo[q])<0.0003) continue;
    g=Math.min(g,Math.abs(hi[a]+e-b.hi[a]),Math.abs(lo[a]-e-b.lo[a])); } return g; };
  let e=0;
  if(!exact){ const n=archN++%6, m=mat===AM.slab||mat===AM.wall||mat===AM.concrete||mat===AM.roof||mat===AM.street||mat===AM.ground ? 0 : mat===AM.facade||mat===AM.facade2 ? 5 : n; let best=-1;
    for(let i=0;i<ARCH_E.length;i++){ const v=i<6 ? ARCH_E[m===5?5-i:(m+i)%6] : ARCH_E[i], g=riv.length?gap(v):1; if(g>best+1e-6){ best=g; e=v; } if(g>=ARCH_GAP) break; } }
  const b={mat,lo:lo.map(v=>v-e),hi:hi.map(v=>v+e)}; if(big) ARCHB.big.push(b); else for(const q of cells){ const l=ARCHB.grid.get(q); if(l) l.push(b); else ARCHB.grid.set(q,[b]); }
  return e;
}
function aBox(w,h,d,x,y,z,mat,o={}){   // o.exact: sense inflar (envans i mitgera, amb registres i preses encastats)
  if(w<=0.0005||h<=0.0005||d<=0.0005) return null;
  const e=archInf(w,h,d,x,y,z,mat,o.exact); if(o.exact){ o=Object.assign({},o); delete o.exact; }
  const g=new THREE.BoxGeometry(w+2*e,h+2*e,d+2*e); g.translate(x,y,z);
  const flags=Object.assign({}, o); aGeo(g,mat,flags,true); g.dispose();
  if(mat!==AM.line && mat!==AM.lineY && !o.noColl) COLL.push({x0:x-w/2,x1:x+w/2,y0:y-h/2,y1:y+h/2,z0:z-d/2,z1:z+d/2,f:flags});
  return null;
}
function aBoxB(x0,x1,y0,y1,z0,z1,mat,o){ return aBox(Math.abs(x1-x0),Math.abs(y1-y0),Math.abs(z1-z0),(x0+x1)/2,(y0+y1)/2,(z0+z1)/2,mat,o); }
/* geometria qualsevol a la cua d'arquitectura (es fusiona per material, com aBox) */
function aGeo(g, mat, o={}, boxed=false){
  if(!boxed && !o.noColl){ g.computeBoundingBox(); const {min:a,max:b}=g.boundingBox, L=Math.max(b.x-a.x,b.z-a.z);   // mobles i peces arrodonides: la caixa que les conté
    if((L>0.12||b.y-a.y>0.5&&L>0.03) && L<6) COLL.push({x0:a.x,x1:b.x,y0:a.y,y1:b.y,z0:a.z,z1:b.z,f:o}); }
  if(mat.bumpMap) surfaceUV(g);
  const key=mat.uuid+'|'+JSON.stringify(o);
  if(!ARCHQ.has(key)) ARCHQ.set(key,{mat,flags:Object.assign({},o),geos:[]});
  ARCHQ.get(key).geos.push(g.index ? g.toNonIndexed() : g);
}
function mergeGeos(geos){
  let n=0; for(const g of geos) n+=g.attributes.position.count;
  const pos=new Float32Array(n*3), nor=new Float32Array(n*3), uv=new Float32Array(n*2), col=geos[0].attributes.color ? new Float32Array(n*3) : null; let o=0;
  for(const g of geos){ pos.set(g.attributes.position.array,o*3); nor.set(g.attributes.normal.array,o*3); uv.set(g.attributes.uv.array,o*2); if(col) col.set(g.attributes.color.array,o*3); o+=g.attributes.position.count; g.dispose(); }
  const m=new THREE.BufferGeometry(); m.setAttribute('position',new THREE.BufferAttribute(pos,3)); m.setAttribute('normal',new THREE.BufferAttribute(nor,3)); m.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  if(col) m.setAttribute('color',new THREE.BufferAttribute(col,3));
  m.computeBoundingBox(); m.computeBoundingSphere(); return m;
}
function flushArch(){
  for(const {mat,flags,geos} of ARCHQ.values()){
    const m=new THREE.Mesh(mergeGeos(geos),mat); addArch(m,flags);
  }
  ARCHQ.clear();
}
/* ombres de l'arquitectura: en fa tot menys els vidres, els rètols i les línies pintades */
function archShadow(m){ const t=m.material; m.userData.cs=m.castShadow=!m.userData.sign && !t.transparent && t!==AM.line && t!==AM.lineY; m.receiveShadow=true; }
function addArch(mesh, o){ ud(mesh, Object.assign({kind:'arch'}, o)); archShadow(mesh); scene.add(mesh); G.arch.push(mesh); return mesh; }

/* ---------- cotxes d'exemple: quatre models procedurals amb les mides reals de catàleg ----------
   Carrosseria: perfil lateral superior (top) i inferior (bot) en [x, y] (morro a +x, origen al centre a terra), passos de
   roda circulars, laterals amb caiguda cap al sostre (tu) i extrems arrodonits en planta (pf, pr) i en alçat (be, bt).
   Els colors van per vèrtex (un sol material per a tots els cotxes): carrosseria, vidres, embellidors, fars, pilots,
   graelles, matrícules i plàstics. belt: línia de cintura; g: vidre lateral [x0, x1] (kr: inclinació del pilar posterior,
   m: marge del sostre); pil: pilars foscos; ws: parabrisa (al Tesla, tot el sostre de vidre menys la travessa bar);
   rw: lluneta [x0, x1, y mínima]; hl/tl: fars i pilots [x límit, y0, y1, |zn| mínim al frontal]; gr: graelles
   [y0, y1, |zn| màxim]; pf/pr: alçada de les matrícules; rim/spk: llanta i radis. */
const CARS={
  /* Tesla Model 3 (2024): 4.720 × 1.849 × 1.441 mm, batalla 2.875, pneumàtic 235/45 R18 */
  tesla:{L:4.72, W:1.849, H:1.441, wb:2.875, fo:0.86, R:0.334, tw:0.235, yb:0.95, tu:0.74, pf:0.12, pr:0.10, be:0.09, bt:0.035,
    top:[[-2.36,0.58],[-2.345,0.80],[-2.31,0.93],[-2.23,0.99],[-1.80,1.04],[-1.45,1.08],[-0.95,1.32],[-0.45,1.43],[0.05,1.441],[0.40,1.36],[0.80,1.17],[1.20,0.98],[1.65,0.89],[2.05,0.80],[2.25,0.70],[2.36,0.52]],
    bot:[[-2.36,0.32],[-2.20,0.22],[-1.90,0.15],[1.95,0.15],[2.25,0.22],[2.36,0.30]],
    belt:[[-2.36,0.99],[1.2,0.95],[2.36,0.85]], g:[-1.15,1.2], kr:1.6, m:0.05, pil:[[-0.02,0.08]],
    ws:[-1.45,1.2], bar:[0.34,0.46], hl:[2.0,0.66,0.80,0.42], tl:[-2.2,0.84,0.97,0.30], gr:[[0.22,0.33,0.55]], fpl:0.36, rpl:0.42,
    rim:0x9AA0A6, spk:0x4E5357, mir:'paint'},
  /* Toyota Corolla hatchback (E210): 4.370 × 1.790 × 1.435 mm, batalla 2.640, pneumàtic 225/45 R17 */
  corolla:{L:4.37, W:1.79, H:1.435, wb:2.64, fo:0.93, R:0.317, tw:0.225, yb:0.95, tu:0.75, pf:0.14, pr:0.12, be:0.08, bt:0.035,
    top:[[-2.185,0.56],[-2.17,0.86],[-2.13,0.98],[-2.06,1.06],[-1.92,1.28],[-1.78,1.39],[-1.4,1.425],[-0.6,1.435],[0.0,1.42],[0.25,1.37],[0.65,1.17],[1.05,0.97],[1.45,0.88],[1.90,0.78],[2.10,0.70],[2.185,0.52]],
    bot:[[-2.185,0.33],[-2.05,0.21],[-1.75,0.14],[1.85,0.14],[2.10,0.22],[2.185,0.30]],
    belt:[[-2.1,1.01],[1.05,0.95],[2.185,0.85]], g:[-1.88,1.05], kr:1.3, m:0.06, pil:[[-0.38,-0.28],[-1.52,-1.44]],
    ws:[0.25,1.05], rw:[-2.06,-1.78,1.05], hl:[1.85,0.70,0.80,0.45], tl:[-2.08,0.92,1.04,0.35], gr:[[0.24,0.47,0.6],[0.62,0.67,0.3]], fpl:0.36, rpl:0.70,
    rim:0xC4C8CC, spk:0x2E3135, mir:'paint'},
  /* Toyota RAV4 (XA50): 4.600 × 1.855 × 1.685 mm, batalla 2.690, pneumàtic 225/60 R18 */
  rav4:{L:4.60, W:1.855, H:1.685, wb:2.69, fo:0.925, R:0.365, tw:0.225, yb:1.04, tu:0.82, pf:0.10, pr:0.08, be:0.07, bt:0.03,
    top:[[-2.30,0.62],[-2.29,0.98],[-2.25,1.12],[-2.21,1.45],[-2.14,1.63],[-1.95,1.675],[-0.6,1.685],[0.30,1.67],[0.45,1.63],[0.85,1.38],[1.25,1.12],[1.65,1.06],[2.05,0.99],[2.22,0.92],[2.30,0.76]],
    bot:[[-2.30,0.46],[-2.12,0.33],[-1.85,0.20],[1.80,0.20],[2.15,0.33],[2.30,0.44]],
    belt:[[-2.2,1.14],[1.25,1.04],[2.3,0.95]], g:[-2.08,1.25], kr:2.2, m:0.08, pil:[[-0.02,0.10],[-1.55,-1.42]],
    ws:[0.45,1.25], rw:[-2.30,-2.12,1.18], hl:[2.08,0.86,0.96,0.45], tl:[-2.24,1.02,1.14,0.32], gr:[[0.30,0.52,0.62],[0.58,0.84,0.42]], fpl:0.42, rpl:0.80,
    clad:0.52, rails:[-1.85,0.25], rim:0x4A4E52, spk:0xB9BDC1, mir:'paint'},
  /* Audi A4 Avant (B9): 4.725 × 1.842 × 1.435 mm, batalla 2.820, pneumàtic 225/50 R17 */
  a4:{L:4.725, W:1.842, H:1.435, wb:2.82, fo:0.86, R:0.33, tw:0.225, yb:0.96, tu:0.75, pf:0.12, pr:0.10, be:0.08, bt:0.035,
    top:[[-2.3625,0.58],[-2.35,0.88],[-2.31,1.00],[-2.24,1.08],[-2.10,1.30],[-1.95,1.395],[-1.6,1.42],[-0.4,1.435],[0.25,1.41],[0.45,1.35],[0.85,1.16],[1.25,0.98],[1.70,0.89],[2.15,0.80],[2.30,0.71],[2.3625,0.53]],
    bot:[[-2.3625,0.33],[-2.15,0.21],[-1.85,0.14],[1.90,0.14],[2.20,0.22],[2.3625,0.30]],
    belt:[[-2.25,1.00],[1.25,0.96],[2.36,0.86]], g:[-2.02,1.25], kr:1.4, m:0.055, pil:[[-0.12,-0.02],[-1.42,-1.32]],
    ws:[0.45,1.25], rw:[-2.26,-1.96,1.06], hl:[1.98,0.70,0.80,0.45], tl:[-2.26,0.90,1.02,0.35], gr:[[0.30,0.68,0.40],[0.22,0.30,0.75]], fpl:0.42, rpl:0.74,
    rails:[-1.9,0.2], rim:0xC9CCCF, spk:0x2A2D30, mir:'paint'}
};
/* colors de les classes de triangle: 0 carrosseria, 1 vidre, 2 embellidor, 3 far, 4 pilot, 5 graella, 6 matrícula, 7 plàstic, 8 baixos */
const CARPAL=[0, 0x1B242D, 0x141618, 0xBFD3E0, 0xA3161A, 0x1A1C1E, 0xF0F0EE, 0x2B2D30, 0x0E0F10];
const CARB={};
/* semiamplada de la carrosseria a l'alçada y i a la posició x (caiguda del lateral i extrems arrodonits en planta) */
function carHW(M, x, y){
  const h=M.L/2, xf=h-M.fo, xr=xf-M.wb, yb=M.yb;
  const wy = y<=yb ? 1-0.05*((yb-y)/yb)**2 : 1-(1-M.tu)*Math.min(1,(y-yb)/(M.H-yb))**1.3;
  const e=xf+0.25, r=xr-0.25, px = x>e ? 1-M.pf*((x-e)/(h-e))**2 : x<r ? 1-M.pr*((r-x)/(r+h))**2 : 1;
  return M.W/2*wy*px;
}
function carBody(type){
  if(CARB[type]) return CARB[type];
  const M=CARS[type], h=M.L/2, hs=h-M.be, k=h/hs, xf=h-M.fo, wx=[xf, xf-M.wb], Ra=M.R+0.035;
  const lerp=(P,x)=>{ if(x<=P[0][0]) return P[0][1]; for(let i=1;i<P.length;i++) if(x<=P[i][0]){ const [a,b]=P[i-1],[c,d]=P[i]; return b+(d-b)*(x-a)/(c-a); } return P[P.length-1][1]; };
  /* estacions: pas de 6 cm, més els punts dels passos de roda i les vores dels vidres */
  let X=[]; const N=Math.round(M.L/0.06); for(let i=0;i<=N;i++) X.push(-hs+2*hs*i/N);
  for(const w of wx){ for(let a=0;a<=180;a+=12) X.push(w+Ra*Math.cos(a*Math.PI/180)); X.push(w-Ra-0.002, w+Ra+0.002); }
  for(const v of [M.g[0],M.g[1],...M.pil.flat()]) X.push(v/k);
  X=X.filter(x=>x>=-hs && x<=hs).sort((a,b)=>a-b).filter((x,i,a)=>i===0 || x-a[i-1]>0.008);
  const sm=a=>{ for(let n=0;n<2;n++){ const b=a.slice(); for(let i=1;i<a.length-1;i++) b[i]=(a[i-1]+2*a[i]+a[i+1])/4; a=b; } return a; };
  const top=sm(X.map(x=>lerp(M.top,x*k))), bot0=sm(X.map(x=>lerp(M.bot,x*k)));
  /* nivells de cada estació: baix, faldó, 2 intermedis, cintura, meitat del vidre, capçal del vidre, sostre */
  const LV=X.map((x,i)=>{
    let b=bot0[i]; for(const w of wx){ const d=Math.abs(x-w); if(d<Ra) b=Math.max(b,M.R+Math.sqrt(Ra*Ra-d*d)); }
    const t=Math.max(top[i],b), sx=x*k, be=Math.min(Math.max(lerp(M.belt,sx),b),t);
    let wt = sx>M.g[0] && sx<M.g[1] ? Math.min(t-M.m, be+(sx-M.g[0])*M.kr) : be; wt=Math.min(Math.max(wt,be),t);
    const l1=Math.min(b+0.12,be);
    return [b,l1,l1+(be-l1)/3,l1+2*(be-l1)/3,be,(be+wt)/2,wt,t];
  });
  const pos=[], idx=[], info=[];
  const vtx=(x,y,z)=>{ pos.push(x,y,z); return pos.length/3-1; };
  const tri=(a,b,c,f)=>{ idx.push(a,b,c); info.push(f); };
  /* laterals */
  for(const s of [1,-1]){
    const G=X.map((x,i)=>LV[i].map(y=>vtx(x,y,s*carHW(M,x,y))));
    for(let i=0;i<X.length-1;i++) for(let j=0;j<7;j++){
      const h0=LV[i][j+1]-LV[i][j], h1=LV[i+1][j+1]-LV[i+1][j]; if(h0<1e-5 && h1<1e-5) continue;
      const f={s:0, x:(X[i]+X[i+1])/2*k, xt:(X[i]+X[i+1])/2, y:(LV[i][j]+LV[i][j+1]+LV[i+1][j]+LV[i+1][j+1])/4, j, zn:s};
      const a=G[i][j], b=G[i+1][j], c=G[i+1][j+1], d=G[i][j+1];
      if(s>0){ if(h1>1e-5 || true) tri(a,b,c,f); if(h0>1e-5) tri(a,c,d,f); }
      else { tri(a,c,b,f); if(h0>1e-5) tri(a,d,c,f); }
    }
  }
  /* contorn (sentit antihorari vist des de +z): baixos, frontal, sostre i darrere */
  const Lp=[]; const n=X.length-1;
  for(let i=0;i<=n;i++) Lp.push([X[i],LV[i][0],i>0 && i<n]);                    // baixos i passos de roda: sense bombat
  for(let j=1;j<8;j++) Lp.push([X[n],LV[n][j]]);
  for(let i=n-1;i>=0;i--) Lp.push([X[i],LV[i][7]]);
  for(let j=6;j>=1;j--) Lp.push([X[0],LV[0][j]]);
  const P0=Lp.filter((p,i)=>{ const q=Lp[(i+Lp.length-1)%Lp.length]; return Math.hypot(p[0]-q[0],p[1]-q[1])>1e-5; }), P=[];
  /* trams llargs (frontal, portó) subdividits cada 4 cm; la semiamplada s'interpola perquè coincideixi amb la vora del lateral */
  P0.forEach((p,i)=>{ const q=P0[(i+1)%P0.length], hp=carHW(M,p[0],p[1]), hq=carHW(M,q[0],q[1]), m=Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1])/0.04);
    for(let t=0;t<m;t++){ const u=t/m; P.push([p[0]+(q[0]-p[0])*u, p[1]+(q[1]-p[1])*u, p[2]&&(t===0||q[2]), hp+(hq-hp)*u]); } });
  const sn=P.map((p,i)=>{ const q=P[(i+1)%P.length], dx=q[0]-p[0], dy=q[1]-p[1], l=Math.hypot(dx,dy); return [dy/l,-dx/l]; });
  let nr=P.map((p,i)=>{ const a=sn[(i+P.length-1)%P.length], b=sn[i], x=a[0]+b[0], y=a[1]+b[1], l=Math.hypot(x,y)||1; return [x/l,y/l]; });
  for(let it=0;it<4;it++) nr=nr.map((v,i)=>{ const a=nr[(i+P.length-1)%P.length], b=nr[(i+1)%P.length], x=a[0]+2*v[0]+b[0], y=a[1]+2*v[1]+b[1], l=Math.hypot(x,y)||1; return [x/l,y/l]; });   // normals suavitzades (bombat sense ondulacions)
  const K=8, W=P.map(([x,y],i)=>{ const [nx,ny]=nr[i], bu = ny<-0.3 || P[i][2] ? 0 : M.bt*Math.max(ny,0)+M.be*Math.abs(nx);
    return [...Array(K+1)].map((_,c)=>{ const zn=-1+2*c/K, b=bu*(1-zn*zn); return vtx(x+nx*b, y+ny*b, zn*P[i][3]); }); });
  for(let p=0;p<P.length;p++){ const q=(p+1)%P.length;
    for(let c=0;c<K;c++){
      const f={s:1, x:(P[p][0]+P[q][0])/2*k, xt:(P[p][0]+P[q][0])/2, y:(P[p][1]+P[q][1])/2, zn:-1+(2*c+1)/K, nx:sn[p][0], ny:sn[p][1]};
      tri(W[p][c],W[q][c],W[q][c+1],f); tri(W[p][c],W[q][c+1],W[p][c+1],f);
    }
  }
  let g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); g.setIndex(idx);
  g.computeVertexNormals(); g=g.toNonIndexed();
  g.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(g.attributes.position.count*2),2));
  const cls=new Uint8Array(info.map(f=>carClass(M,f,wx)));
  return CARB[type]={geo:g, cls, lv:{X,LV}};
}
/* classe (color) de cada triangle segons la posició: f.s 0 lateral / 1 contorn, f.x en coordenades del perfil */
function carClass(M, f, wx){
  const az=Math.abs(f.zn), inB=(y0,y1)=>f.y>=y0 && f.y<=y1;
  if(f.s && f.ny<-0.3) return 8;
  if(f.s && az<0.3 && ((f.nx>0.5 && inB(M.fpl,M.fpl+0.11)) || (f.nx<-0.5 && inB(M.rpl,M.rpl+0.11)))) return 6;
  if(f.x>M.hl[0] && inB(M.hl[1],M.hl[2]) && (!f.s || az>M.hl[3])) return 3;
  if(f.x<M.tl[0] && inB(M.tl[1],M.tl[2]) && (!f.s || az>M.tl[3])) return 4;
  if(f.s && f.nx>0.3) for(const g of M.gr) if(inB(g[0],g[1]) && az<g[2]) return 5;
  if(!f.s && (f.j===4 || f.j===5)) return M.pil.some(p=>f.x>p[0] && f.x<p[1]) ? 2 : 1;
  if(f.s && f.ny>0.1){ if(M.bar && f.x>M.bar[0] && f.x<M.bar[1]) return 0; if(f.x>M.ws[0] && f.x<M.ws[1]) return 1; }
  if(f.s && M.rw && f.x>M.rw[0] && f.x<M.rw[1] && f.y>M.rw[2] && f.ny>-0.3) return 1;
  if(f.s && f.y<0.24 && Math.abs(f.nx)>0.3) return 7;                       // part baixa dels para-xocs
  if(M.clad){
    if(!f.s && (f.j===0 || wx.some(w=>Math.hypot(f.xt-w,f.y-M.R)<M.R+0.12))) return 7;
    if(f.s && Math.abs(f.nx)>0.3 && f.y<M.clad) return 7;
  }
  return 0;
}
function vcol(g, hex){
  if(g.index) g=g.toNonIndexed();
  const c=new THREE.Color(hex), n=g.attributes.position.count, a=new Float32Array(n*3);
  for(let i=0;i<n;i++){ a[3*i]=c.r; a[3*i+1]=c.g; a[3*i+2]=c.b; }
  g.setAttribute('color',new THREE.BufferAttribute(a,3)); return g;
}
/* cotxe d'exemple. type: 'tesla', 'corolla', 'rav4' o 'a4'; dir: cap on mira el morro ('+z', '-z', '+x' o '-x');
   mat: material de color de la carrosseria (AM.car1…) */
function carModel(x, y, z, dir, type, mat, o={}){
  const M=CARS[type], B=carBody(type), paint=mat.color.getHex(), rot={'+z':-Math.PI/2,'-z':Math.PI/2,'+x':0,'-x':Math.PI}[dir];
  const T=g=>{ g.rotateY(rot); g.translate(x,y,z); return g; };            // local: x llargada (morro a +x), y alçada, z amplada
  const add=(g,hex)=>aGeo(T(vcol(g,hex)),AM.carV,o);
  /* carrosseria: colors per triangle */
  const g=B.geo.clone(), n=g.attributes.position.count, a=new Float32Array(n*3), C=CARPAL.map((h,i)=>new THREE.Color(i?h:paint));
  for(let t=0;t<n/3;t++){ const c=C[B.cls[t]]; for(let v=0;v<3;v++){ a[9*t+3*v]=c.r; a[9*t+3*v+1]=c.g; a[9*t+3*v+2]=c.b; } }
  g.setAttribute('color',new THREE.BufferAttribute(a,3)); aGeo(T(g),AM.carV,o);
  /* rodes: pneumàtic, llanta amb 5 radis i botó central */
  const h=M.L/2, xf=h-M.fo, R=M.R;
  for(const xw of [xf, xf-M.wb]) for(const s of [1,-1]){
    const zt=s*(carHW(M,xw,R)-M.tw/2-0.02);
    const ty=new THREE.CylinderGeometry(R,R,M.tw,22); ty.rotateX(Math.PI/2); ty.translate(xw,R,zt); add(ty,0x1E1F21);
    const zo=zt+s*(M.tw/2+0.003), rm=new THREE.CylinderGeometry(R*0.66,R*0.68,0.02,22); rm.rotateX(Math.PI/2); rm.translate(xw,R,zo-s*0.01); add(rm,M.rim);
    for(let q=0;q<5;q++){ const sp=new THREE.BoxGeometry(R*0.42,0.06,0.012); sp.translate(R*0.37,0,0); sp.rotateZ(q*2*Math.PI/5+0.3); sp.translate(xw,R,zo+s*0.002); add(sp,M.spk); }
    const hb=new THREE.CylinderGeometry(0.045,0.045,0.03,12); hb.rotateX(Math.PI/2); hb.translate(xw,R,zo+s*0.008); add(hb,M.spk);
  }
  /* retrovisors (a la base del pilar A) */
  const xm=M.g[1]*(h-M.be)/h-0.12, ym=Math.min(...M.belt.map(p=>p[1]))+0.07, wm=carHW(M,xm,ym);
  for(const s of [1,-1]){ const mb=new THREE.BoxGeometry(0.2,0.11,0.17); mb.translate(xm,ym,s*(wm+0.05)); add(mb,paint);
    const gl=new THREE.BoxGeometry(0.004,0.08,0.13); gl.translate(xm-0.1,ym,s*(wm+0.06)); add(gl,0x2A3440); }
  /* barres de sostre (RAV4 i A4 Avant) */
  if(M.rails){ const {X,LV}=B.lv, k=h/(h-M.be), ty=xx=>{ let i=X.findIndex(v=>v>=xx/k); return LV[Math.max(i,0)][7]; };
    for(const s of [1,-1]) for(let q=0;q<4;q++){ const x0=M.rails[0]+(M.rails[1]-M.rails[0])*q/4, x1=x0+(M.rails[1]-M.rails[0])/4, xc=(x0+x1)/2, yt=ty(xc)+0.03;
      const rb=new THREE.BoxGeometry(x1-x0,0.03,0.04); rb.translate(xc,yt,s*(carHW(M,xc,yt)-0.1)); add(rb,type==='a4'?0xB8BCC0:0x2A2C2E); } }
  /* col·lisió (mode primera persona) */
  const ex=dir[1]==='x' ? h : M.W/2+0.15, ez=dir[1]==='x' ? M.W/2+0.15 : h;
  COLL.push({x0:x-ex,x1:x+ex,y0:y,y1:y+M.H,z0:z-ez,z1:z+ez,f:Object.assign({},o)});
}

/* caixa en coordenades de l'habitatge A, reflectida per a l'habitatge u */
function UB(u,x0,x1,y0,y1,z0,z1,mat,o){ const a=mx(u,x0),b=mx(u,x1),c=mz(u,z0),d=mz(u,z1); return aBoxB(Math.min(a,b),Math.max(a,b),y0,y1,Math.min(c,d),Math.max(c,d),mat,o); }
/* punt (x, z) de la disposició A a l'escena (el model de cases la redefineix) */
function UXZ(u,x,z){ return V(mx(u,x),0,mz(u,z)); }
/* geometria unitària centrada (cilindre, esfera… simètrica respecte de y) escalada a una caixa de la disposició A.
   No s'infla com aBox: per a peces petites (tiradors, aixetes) i formes arrodonides del mobiliari. */
function UG(u,g,x0,x1,y0,y1,z0,z1,mat,o){
  const a=UXZ(u,x0,z0), b=UXZ(u,x1,z1);
  g.scale(Math.abs(b.x-a.x),y1-y0,Math.abs(b.z-a.z)); g.translate((a.x+b.x)/2,(y0+y1)/2,(a.z+b.z)/2); aGeo(g,mat,o);
}

/* paret amb obertures. axis 'x': paret al llarg de x (gruix en z); 'z': al llarg de z.
   ops: [a0,a1,b0,b1] (a: coordenada al llarg de la paret; b: alçada relativa a y0) */
function wallOps(B, axis, a0, a1, t0, t1, y0, y1, ops, mat, o, glass){
  const H=y1-y0, list=ops.slice().sort((p,q)=>p[0]-q[0]); let a=a0;
  const put=(p0,p1,q0,q1)=>{ if(p1-p0<1e-3||q1-q0<1e-3) return; if(axis==='x') B(p0,p1,y0+q0,y0+q1,t0,t1,mat,o); else B(t0,t1,y0+q0,y0+q1,p0,p1,mat,o); };
  for(const [s0,s1,b0,b1] of list){ put(a,s0,0,H); put(s0,s1,0,b0); put(s0,s1,b1,H); a=s1; }
  put(a,a1,0,H);
  if(glass) for(const op of list){ if(op[4]==='door') continue; const [s0,s1,b0,b1]=op, tm=(t0+t1)/2, fr=0.05;
    if(axis==='x'){ B(s0,s1,y0+b0,y0+b1,tm-0.01,tm+0.01,AM.glass,glass); B(s0,s1,y0+b0,y0+b0+fr,t0-0.02,t1+0.02,AM.frame,glass); B(s0,s1,y0+b1-fr,y0+b1,tm-0.03,tm+0.03,AM.frame,glass); B(s0,s0+fr,y0+b0,y0+b1,tm-0.03,tm+0.03,AM.frame,glass); B(s1-fr,s1,y0+b0,y0+b1,tm-0.03,tm+0.03,AM.frame,glass); if(s1-s0>1.1) B((s0+s1)/2-0.025,(s0+s1)/2+0.025,y0+b0,y0+b1,tm-0.03,tm+0.03,AM.frame,glass); }
    else { B(tm-0.01,tm+0.01,y0+b0,y0+b1,s0,s1,AM.glass,glass); B(t0-0.02,t1+0.02,y0+b0,y0+b0+fr,s0,s1,AM.frame,glass); B(tm-0.03,tm+0.03,y0+b1-fr,y0+b1,s0,s1,AM.frame,glass); B(tm-0.03,tm+0.03,y0+b0,y0+b1,s0,s0+fr,AM.frame,glass); B(tm-0.03,tm+0.03,y0+b0,y0+b1,s1-fr,s1,AM.frame,glass); if(s1-s0>1.1) B(tm-0.03,tm+0.03,y0+b0,y0+b1,(s0+s1)/2-0.025,(s0+s1)/2+0.025,AM.frame,glass); }
  }
}
const WB = (x0,x1,y0,y1,z0,z1,mat,o)=>aBoxB(Math.min(x0,x1),Math.max(x0,x1),y0,y1,Math.min(z0,z1),Math.max(z0,z1),mat,o);
const UWB = u => (x0,x1,y0,y1,z0,z1,mat,o)=>UB(u,x0,x1,y0,y1,z0,z1,mat,o);

/* forjat rectangular amb buits */
function slabHoles(x0,x1,z0,z1,y0,y1,holes,mat,o){
  const xs=[...new Set([x0,x1,...holes.flatMap(h=>[h[0],h[1]]).filter(v=>v>x0&&v<x1)])].sort((a,b)=>a-b);
  const zs=[...new Set([z0,z1,...holes.flatMap(h=>[h[2],h[3]]).filter(v=>v>z0&&v<z1)])].sort((a,b)=>a-b);
  for(let i=0;i<xs.length-1;i++){
    let run=null;
    for(let j=0;j<zs.length-1;j++){
      const cx=(xs[i]+xs[i+1])/2, cz=(zs[j]+zs[j+1])/2;
      const inHole=holes.some(h=>cx>h[0]&&cx<h[1]&&cz>h[2]&&cz<h[3]);
      if(!inHole){ if(run) run[1]=zs[j+1]; else run=[zs[j],zs[j+1]]; }
      if(inHole||j===zs.length-2){ if(run){ aBoxB(xs[i],xs[i+1],y0,y1,run[0],run[1],mat,o); run=null; } }
    }
  }
}

/* ---------- textures de text (rètols) ---------- */
function textPlane(lines, w, h, pos, normal, o={}){
  const c=document.createElement('canvas'), W=o.px||512, Hh=Math.round(W*h/w); c.width=W; c.height=Hh; const g=c.getContext('2d');
  g.fillStyle=o.bg||'#FFFFFF'; g.fillRect(0,0,W,Hh);
  if(o.border){ g.strokeStyle=o.border; g.lineWidth=Math.max(4,Hh*0.05); g.strokeRect(2,2,W-4,Hh-4); }
  g.fillStyle=o.fg||'#2C2C2B'; g.textAlign='center'; g.textBaseline='middle';
  const fs=o.size||Math.round(Hh/(lines.length+0.6)); lines.forEach((t,i)=>{ g.font=`${i===0&&o.bold!==false?'700 ':''}${i===0?fs:Math.round(fs*0.62)}px Arial, sans-serif`; g.fillText(t,W/2,Hh*(i+0.8)/(lines.length+0.6)); });
  const tex=new THREE.CanvasTexture(c); tex.anisotropy=4; if(THREE.SRGBColorSpace) tex.colorSpace=THREE.SRGBColorSpace;
  const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h), new THREE.MeshStandardMaterial({map:tex, roughness:0.55, emissive:0xffffff, emissiveMap:tex, emissiveIntensity:0.12}));
  m.position.copy(pos); m.lookAt(pos.clone().add(normal)); return addArch(m, Object.assign({sign:true}, o.flags||{}));
}

/* ---------- fulles practicables (portes, tapes) ---------- */
const LEAVES=[]; const LEAF_OF={}; const LEAF_BY_KEY={};
function regLeaf(l){ LEAVES.push(l); LEAF_BY_KEY[l.key]=l; if(l.of) (LEAF_OF[l.of] ||= []).push(l); l.cur=l.cur||0;
  l.piv.traverse(o=>{ if(o.isMesh) o.userData.leafKey=l.key; }); return l; }
/* porta abatible d'arquitectura: frontissa a (hx,hz), fulla al llarg de 'along' (vector unitari xz), obre cap a 'swing' */
function archDoor(key, label, hx, y0, hz, along, w, h, swing, mat, flags, o={}){
  const piv=new THREE.Group(); piv.position.set(hx,y0,hz); scene.add(piv);
  const rot0=Math.atan2(-along.z, along.x); piv.rotation.y=rot0;
  const mk=(geo,m,x,y,z)=>{ const me=new THREE.Mesh(geo,m); me.position.set(x,y,z); piv.add(me); ud(me,Object.assign({kind:'arch', archLeaf:true},flags)); G.arch.push(me); return me; };
  const t=o.t||0.045;
  if(o.glass){ mk(new THREE.BoxGeometry(w,0.06,t),AM.frame,w/2,0.03,0); mk(new THREE.BoxGeometry(w,0.06,t),AM.frame,w/2,h-0.03,0); mk(new THREE.BoxGeometry(0.06,h,t),AM.frame,0.03,h/2,0); mk(new THREE.BoxGeometry(0.06,h,t),AM.frame,w-0.03,h/2,0); mk(new THREE.BoxGeometry(w-0.1,h-0.1,0.012),AM.glass,w/2,h/2,0); }
  else mk(new THREE.BoxGeometry(w,h,t),mat,w/2,h/2,0);
  for(const s of [1,-1]) mk(new THREE.BoxGeometry(0.13,0.025,0.025),AM.frame,w-0.12,1.02,s*(t/2+0.03));
  // sentit d'obertura: el que porta l'extrem lliure cap a 'swing'
  const tip=d=>{ const a=rot0+d; return {x:Math.cos(a)*w, z:-Math.sin(a)*w}; };
  const tp=tip(1.6), ang = (tp.x*swing.x+tp.z*swing.z)>0 ? 1.6 : -1.6;
  return regLeaf({key, label, piv, kind:'rot', base:rot0, open:o.open??ang, arch:true, flags});
}
/* porta corredissa (ascensor) */
function slideDoor(key,label,x,y0,z,w,h,dx,mat,flags,t=0.04){
  const piv=new THREE.Group(); piv.position.set(x,y0,z); scene.add(piv);
  const me=new THREE.Mesh(new THREE.BoxGeometry(w,h,t),mat); me.position.set(0,h/2,0); piv.add(me); ud(me,Object.assign({kind:'arch',archLeaf:true},flags)); G.arch.push(me);
  return regLeaf({key,label,piv,kind:'slide',base:x,open:dx,arch:true,flags});
}
/* needs: fulla que és dins d'un registre; es tanca si se'n tanca la tapa (i torna a la seva posició quan s'obre) */
function leafOpen(l){ if(l.isOpen) return l.isOpen(); if(l.needs && !isOpen(l.needs)) return false; if(S.leaf.has(l.key)) return S.leaf.get(l.key); return l.of ? (l.own ? S.openOv.get(l.of)===true : elOpenDefault(l.of)) : false; }
function leavesTick(dt){   // retorna si alguna fulla s'ha mogut
  let mv=false;
  for(const l of LEAVES){
    const tg = leafOpen(l) ? 1 : 0;
    if(l.cur===tg) continue;
    l.cur = S.reduced || Math.abs(tg-l.cur)<1e-4 ? tg : l.cur + (tg-l.cur)*Math.min(1,dt*5); mv=true;
    if(l.kind==='rot') l.piv.rotation.y = l.base + l.open*l.cur;
    else if(l.kind==='rotx') l.piv.rotation.x = l.open*l.cur;
    else if(l.kind==='slide') l.piv.position.x = l.base + l.open*l.cur;
    l.onMove?.(l);
  }
  return mv;
}
/* tapes de registres i armaris: la tapa gira sobre una frontissa en comptes de desaparèixer */
function finalizeLids(){
  scene.updateMatrixWorld(true);   // tapes dins de grups (model de cases): caixes en coordenades de l'escena
  const groups={}; for(const m of new Set(G.lids)) (groups[m.userData.lidOf] ||= []).push(m);
  for(const [of,ms] of Object.entries(groups)){
    const lb=new THREE.Box3(); for(const m of ms){ m.updateMatrixWorld(true); lb.union(new THREE.Box3().setFromObject(m)); }
    const own=new Set(ms), bb=new THREE.Box3(); for(const m of (G.byEl[of]||[])) if(!own.has(m)){ m.updateMatrixWorld(true); bb.union(new THREE.Box3().setFromObject(m)); }
    const sz=lb.getSize(new THREE.Vector3()), lc=lb.getCenter(new THREE.Vector3()), bc=bb.isEmpty()?lc.clone():bb.getCenter(new THREE.Vector3());
    const dims=[sz.x,sz.y,sz.z], k=dims.indexOf(Math.min(...dims));
    const piv=new THREE.Group(); let l;
    if(k===1){ const out=Math.sign(lc.y-bc.y)||1; piv.position.set(lc.x,lb.max.y,lb.min.z); scene.add(piv); for(const m of ms) piv.attach(m); l={key:'lid:'+of, of, piv, kind:'rotx', open:-1.75*out}; }
    else if(k===2){ const out=Math.sign(lc.z-bc.z)||1; piv.position.set(lb.min.x,lc.y,lc.z); scene.add(piv); for(const m of ms) piv.attach(m); l={key:'lid:'+of, of, piv, kind:'rot', base:0, open:-1.75*out}; }
    else { const out=Math.sign(lc.x-bc.x)||1; piv.position.set(lc.x,lc.y,lb.min.z); scene.add(piv); for(const m of ms) piv.attach(m); l={key:'lid:'+of, of, piv, kind:'rot', base:0, open:1.75*out}; }
    regLeaf(l);
  }
  /* portes d'elements de la ICT (RITI, RITS, quadre del RITS) */
  (G.doors||[]).forEach((d,i)=>regLeaf({key:`${d.of}#${i}`, of:d.of, piv:d.piv, kind:'rot', base:0, open:-d.side*1.85}));
}

/* ===================================================================
   CONSTRUCCIÓ
   =================================================================== */
function buildArchitecture(){
  buildGround(); buildBasement(); buildGroundFloor();
  for(const f of FLOORS){ buildResidentialFloor(f); for(const s of TERR) buildTerrace(f,s); }
  buildRoof(); buildCore();
  for(const u of UNITS){ buildUnitShell(u); buildPartitions(u); buildFurniture(u); buildLlums(u); }
  flushArch();
}

const STREET_TREES=[-21,-13.4,18.6,27];
/* vorada de pedra i rigola entre la vorera i la calçada */
function streetEdge(x0,x1,Gd){ const X={...Gd,exact:true}; aBoxB(x0,x1,-0.32,0.002,8.35,8.5,AM.kerb,X); aBoxB(x0,x1,-0.17,-0.157,8.5,8.8,AM.rig,X); }
function buildGround(){
  const Gd={ground:true, floor:0};
  // terreny (amb buits per a l'edifici i la rampa)
  aBoxB(-30,BLD.x0,-0.32,-0.16,-40,5,AM.ground,Gd); aBoxB(BLD.bas.x1,30,-0.32,-0.16,-40,5,AM.ground,Gd);
  aBoxB(BLD.x0,BLD.bas.x1,-0.32,-0.16,-40,BLD.z0,AM.ground,Gd); aBoxB(BLD.x1,BLD.bas.x1,-0.32,-0.16,BLD.z0,-12,AM.ground,Gd);
  aBoxB(-30,30,-0.32,-0.16,8.8,21.7,AM.street,Gd);   // entre les dues rigoles: si hi passés per sota, parpellejarien de lluny
  /* vorera de panot (z 5..8,35) i vorada. Sobre la canalització externa, el tram de paviment i la rasa tenen material propi:
     tapats, no es veu res de sota; amb «Transparència», es veuen els tubs dins de la rasa */
  const R=BLD.bas.ramp, X={...Gd,exact:true}, ex=ARQE.x, ez=ARQE.z, H=ARQD.half, x0=ex-0.9, x1=ex+0.9, zk=8.35, yl=arqFloor(0)-0.18;
  aBoxB(-30,x0,-0.16,0,5,zk,AM.side,X); aBoxB(x1,R.x0,-0.16,0,5,zk,AM.side,X); aBoxB(R.x1,30,-0.16,0,5,zk,AM.side,X);
  aBoxB(x0,x1,-0.16,0,5,ez-H,AM.sideX,X); aBoxB(x0,x1,-0.16,0,ez+H,zk,AM.sideX,X); aBoxB(x0,ex-H,-0.16,0,ez-H,ez+H,AM.sideX,X); aBoxB(ex+H,x1,-0.16,0,ez-H,ez+H,AM.sideX,X);
  aBoxB(x0,x1,yl-0.05,yl-0.01,5,zk,AM.soil,Gd);
  aBoxB(x0-0.05,x0-0.01,yl,-0.17,5,zk,AM.soil,Gd); aBoxB(x1+0.01,x1+0.05,yl,-0.17,5,zk,AM.soil,Gd); aBoxB(x0,x1,yl,-0.17,zk+0.01,zk+0.05,AM.soil,Gd);
  streetEdge(-30,R.x0,Gd); streetEdge(R.x1,30,Gd);
  // gual del garatge: llambordes de pedra, vorada inclinada i línia groga a la calçada
  aBoxB(R.x0,R.x1,-0.16,0,5,7.9,AM.kerb,X);
  { const g=new THREE.BoxGeometry(R.x1-R.x0,0.16,0.6), p=g.attributes.position; for(let i=0;i<p.count;i++) if(p.getY(i)>0&&p.getZ(i)>0) p.setY(i,-0.055); g.translate((R.x0+R.x1)/2,-0.08,8.2); g.computeVertexNormals(); aGeo(g,AM.kerb,Gd); }
  aBoxB(R.x0,R.x1,-0.17,-0.157,8.5,8.8,AM.rig,X); aBoxB(R.x0,R.x1,-0.17,-0.152,8.82,8.94,AM.lineY,X);
  // escocells dels arbres del carrer
  for(const x of STREET_TREES){ for(const [a,b,c,d] of [[-0.5,0.5,-0.5,-0.44],[-0.5,0.5,0.44,0.5],[-0.5,-0.44,-0.44,0.44],[0.44,0.5,-0.44,0.44]]) aBoxB(x+a,x+b,-0.02,0.006,7.6+c,7.6+d,AM.kerb,X); aBoxB(x-0.44,x+0.44,-0.02,0.003,7.16,8.04,AM.soil,X); }
}

/* ---------- PAISATGE DE FONS ----------
   El cel, la boira i la llum són a js/grafics.js; el relleu, els arbres, la gespa i els fanals, a js/entorn.js. Aquí hi ha
   només la plana i el carrer que allarguen el terreny del model. */
let FOG=null;
function rng(seed){ return ()=>{ seed|=0; seed=seed+0x6D2B79F5|0; let t=Math.imul(seed^seed>>>15,1|seed); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
function buildLandscape(){
  const Gd={ground:true, floor:0, noColl:true}, F=345;
  // plana al voltant del terreny i carrer allargat a banda i banda
  aBoxB(-F,F,-0.32,-0.16,-F,-40,AM.ground,Gd); aBoxB(-F,F,-0.32,-0.16,30,F,AM.ground,Gd);
  aBoxB(-F,-30,-0.32,-0.16,-40,5,AM.ground,Gd); aBoxB(30,F,-0.32,-0.16,-40,5,AM.ground,Gd);
  for(const s of [-1,1]){ aBoxB(s*30,s*F,-0.16,0,5,8.35,AM.side,{...Gd,exact:true}); streetEdge(Math.min(s*30,s*F),Math.max(s*30,s*F),Gd); }
  aBoxB(-F,-30,-0.32,-0.16,8.8,21.7,AM.street,Gd); aBoxB(30,F,-0.32,-0.16,8.8,21.7,AM.street,Gd);
  // vorera i parc de l'altra banda, línies de la calçada
  aBoxB(-F,F,-0.16,-0.02,22.15,25,AM.side,{...Gd,exact:true}); aBoxB(-F,F,-0.2,-0.018,22,22.15,AM.kerb,{...Gd,exact:true}); aBoxB(-F,F,-0.17,-0.157,21.7,22,AM.rig,{...Gd,exact:true}); aBoxB(-F,F,-0.16,-0.06,25,30.2,AM.ground,Gd);
  for(let x=-180;x<180;x+=5) aBoxB(x,x+2.6,-0.16,-0.150,15.6,15.75,AM.line,Gd);
  for(const z of [10.9,19.6]) for(let x=-60;x<60;x+=5.5) if(!(z<12&&x>2&&x<17)) aBoxB(x,x+0.1,-0.16,-0.151,z<12?8.6:19.6,z<12?10.9:21.9,AM.line,Gd);
  for(const [x,z,d,t,m] of [[-20.0,9.75,'+x','a4',AM.car4],[-14.5,9.75,'+x','corolla',AM.car3],[20.4,9.75,'+x','rav4',AM.car2],[-25.6,20.75,'-x','tesla',AM.car1],[-3.6,20.75,'-x','a4',AM.car3],[12.9,20.75,'-x','corolla',AM.car1]]) carModel(x,-0.16,z,d,t,m,Gd);
  flushArch();
  for(const [x,z,h] of [...STREET_TREES.map((x,i)=>[x,7.6,[6.2,5.6,5.8,6.4][i]]),[-26,24,6.4],[-14,24,6],[4,24,5.6],[20,24,6.4],[33,24,6],[-17.5,-6,7.4],[-19,-15,8.4],[-15.5,-22,7],[20.5,-3,7],[22.5,-13,8.2],[18.4,-26,7.6],[-4,-29,8.4],[6,-33,7.4],[-24,-30,8.6],[27,-28,8.2],[-28,-4,7.8],[29,-6,7.4]]) plantTree(x,-0.16+(z>22?0.1:z>5?0.16:0),z,h);
  entornBuild({zones:[[-24,BLD.x0-0.05,-26,4.9,-0.16],[BLD.bas.x1+0.1,24,-26,4.9,-0.16],[BLD.x0,BLD.bas.x1,-30,-22.3,-0.16],[-24,24,25.1,29.5,-0.06]], dens:26, avoid:(x,z)=>(z>1&&z<34)||(Math.abs(x)<34&&Math.abs(z+6)<40),
    lamps:[[-35,-21,-7,7,21,35],8.15,8.9,5.3,0], floorY:-3.4});
}
function landscapeVisibility(){ if(scene) entornVisibility(); }

/* ---------- SOTERRANI: aparcament ---------- */
function buildBasement(){
  const y=-3, f=-1, o={floor:f}, ow={floor:f}, B=BLD.bas, H=2.8, xb=B.ramp.x0-0.3, xi=xb-0.25, xr=B.ramp.x1;   // xb: mur de la rampa; xi: la seva cara interior
  // terra
  aBoxB(B.x0,B.x1,y-0.2,y,B.z0,B.z1,AM.park,Object.assign({slab:true},o));
  // parets perimetrals (sota terra)
  WB(B.x0-0.25,B.x0,y,y+H+0.2,B.z0-0.25,B.z1,AM.concrete,ow);           // esquerra
  WB(B.x0,xb,y,y+H+0.2,4.75,5,AM.concrete,ow);                              // davant (sota la façana)
  WB(xi,xb+0.3,y,y+H+0.2,-12,4.75,AM.concrete,ow);                          // mur entre el soterrani i la rampa
  WB(xr,B.x1,y,y+H+0.2,-22,-12,AM.concrete,ow);
  WB(B.x0,B.x1,y,y+H+0.2,B.z0-0.25,B.z0,AM.concrete,ow);                   // fons
  // sostre sota el jardí (en planta aïllada no es mostra)
  // trasters de la part davantera i vestíbul d'independència
  WB(B.x0,-2.2,y,y+H,-2.2,-2,AM.wall,ow); WB(2.2,xi,y,y+H,-2.2,-2,AM.wall,ow);
  for(const s of [-1,1]) wallOps(WB,'z',-2.2,4.75,Math.min(s*2,s*2.2),Math.max(s*2,s*2.2),y,y+H,[[-1.95,-0.95,0,2.1,'door']],AM.wall,ow);
  wallOps(WB,'x',-2,2,-2.12,-1.98,y,y+H,[[-1.25,-0.25,0,2.1,'door']],AM.wall,ow);
  archDoor('sot:vest','porta del vestíbul d\'independència (resistent al foc)',-1.25,y,-2.05,V(1,0,0),1.0,2.1,V(0,0,1),AM.doorM,o);
  /* passadís d'1,1 m des del vestíbul i trasters amb la porta cap al passadís (des de l'aparcament les taparien els cotxes) */
  for(const x of [-8.3,-5.2,5.2,8.3]) WB(x-0.05,x+0.05,y,y+H,-0.8,4.75,AM.wall,ow);
  [[B.x0,-8.3],[-8.3,-5.2],[-5.2,-2.2],[2.2,5.2],[5.2,8.3],[8.3,xi]].forEach(([x0,x1],i)=>{ const a=x0+0.6; wallOps(WB,'x',x0,x1,-0.9,-0.8,y,y+H,[[a,a+0.9,0,2.1,'door']],AM.wall,ow);
    archDoor(`tra:${i+1}`,`porta del traster ${i+1}`,a,y,-0.85,V(1,0,0),0.9,2.1,V(0,0,1),AM.doorM,o); });
  // places: 4+4 als costats i 10 al fons
  const L=(x0,x1,z0,z1)=>{ if(z0<-2.2) aBoxB(x0,x1,y,y+0.012,z0,Math.min(z1,-2.2),AM.line,ow); };   // sense passar de la paret dels trasters
  const P=[];
  for(const [x0,x1] of [[B.x0,-6.25],[6.25,xi]]) for(let i=0;i<4;i++){ const z0=-12+i*2.5; P.push({x0,x1,z0,z1:z0+2.5,ax:'x'}); }
  for(let i=0;i<10;i++){ const x0=B.x0+0.6+i*2.5; P.push({x0,x1:x0+2.5,z0:-22,z1:-17,ax:'z'}); }
  P.forEach((p,i)=>{
    if(p.ax==='x'){ L(p.x0,p.x1,p.z0-0.05,p.z0+0.05); L(p.x0,p.x1,p.z1-0.05,p.z1+0.05); }
    else { L(p.x0-0.05,p.x0+0.05,p.z0,p.z1); L(p.x1-0.05,p.x1+0.05,p.z0,p.z1); }
    const c=V((p.x0+p.x1)/2, y+0.02, (p.z0+p.z1)/2);
    const off = p.ax==='x' ? V(p.x0<0? 1.7 : -1.7,0,0) : V(0,0,1.7);
    textPlane([String(i+1)],0.7,0.7,c.clone().add(off),V(0,1,0),{bg:'#9EA2A6',fg:'#FFFFFF',px:128,flags:{floor:f}});
  });
  // cotxes d'exemple
  carModel(-8.8,y,-10.75,'-x','a4',AM.car1,ow); carModel(8.75,y,-5.75,'+x','corolla',AM.car2,ow); carModel(0.35,y,-19.6,'-z','tesla',AM.car3,ow);
  carModel(5.35,y,-19.6,'-z','rav4',AM.car4,ow); carModel(-8.8,y,-3.25,'-x','corolla',AM.car3,ow);
  // pilars
  for(const [x,z] of [[-5.95,-12],[5.95,-12],[-5.95,-7],[5.95,-7],[-5.9,-16.8],[-0.9,-16.8],[4.1,-16.8],[9.1,-16.8]]) aBoxB(x-0.2,x+0.2,y,y+H,z-0.2,z+0.2,AM.concrete,ow);
  // fletxes i rètols
  textPlane(['Escala i ascensor','→ vestíbul d\'independència'],1.6,0.45,V(0.0,y+2.45,-2.2),V(0,0,-1),{bg:'#1F6E43',fg:'#FFFFFF',flags:{floor:f}});
  textPlane(['SORTIDA DE VEHICLES','rampa ↑'],1.8,0.45,V((B.ramp.x0+xr)/2,y+2.55,-12.05),V(0,0,-1),{bg:'#2C2C2B',fg:'#FFFFFF',flags:{floor:f}});
  // rampa d'accés (a cel obert entre la vorera i el soterrani)
  const R=B.ramp, len=R.z1-R.z0, ang=Math.atan2(3,len);
  { const g=new THREE.BoxGeometry(R.x1-R.x0, 0.25, Math.hypot(len,3)); g.rotateX(-ang); g.translate((R.x0+R.x1)/2,-1.5-0.125/Math.cos(ang),(R.z0+R.z1)/2);
    surfaceUV(g); const m=new THREE.Mesh(g,AM.concrete); addArch(m,{floor:f, ramp:true}); }
  for(let i=0;i<12;i++){ const z=R.z1-0.6-i*1.4; const yy=-3*(R.z1-z)/len; aBoxB(R.x0+0.3,R.x1-0.3,yy-0.01,yy+0.02,z-0.06,z+0.06,AM.lineY,ow); }
  WB(xb,xb+0.3,-3,0.1,R.z0,R.z1,AM.concrete,ow); WB(xr,B.x1,-3,0.1,R.z0,R.z1,AM.concrete,ow);
  for(const x of [xb+0.15,xr+0.15]){ WB(x-0.03,x+0.03,0.9,0.95,R.z0,R.z1,AM.rail,{floor:f}); for(let z=R.z0;z<=R.z1;z+=1.5) WB(x-0.02,x+0.02,0.1,0.92,z-0.02,z+0.02,AM.rail,{floor:f}); }
  WB(xb+0.15,xr+0.15,0.9,0.95,-12.08,-12.02,AM.rail,{floor:f}); for(let x=xb+0.15;x<=xr+0.2;x+=1.35) WB(x-0.02,x+0.02,0.1,0.92,-12.07,-12.03,AM.rail,{floor:f});   // barana sobre la llinda del garatge
  // porta del garatge (oberta, enrotllada a dalt) i llinda
  WB(R.x0,R.x1,y+2.35,0.1,-12.15,-11.95,AM.concrete,ow); WB(R.x0,R.x1,y+2.15,y+2.35,-12.1,-11.98,AM.doorM,ow);
}

/* ---------- PLANTA BAIXA ---------- */
/* locals: rectangle interior [x0, x1, z0, z1], aparador i porta a la façana (x), color del tendal i rètol. A l'esquerra, forn de pa i
   informàtica; a la dreta, el local que ha tocat (CONF.local); a la part de darrere, oficines amb entrada pel passadís */
const SHOPZ=-6.05, SHOPX=-6.8, LOCS=[
  {k:'forn', name:'Forn de pa', sign:['FORN DE PA','pa de massa mare · brioixeria'], col:0xB9672F, bg:'#8A4B22', r:[-11.25,SHOPX-0.07,SHOPZ+0.07,4.75], win:[-10.9,-8.5], door:-8.25},
  {k:'informatica', name:'Informàtica', sign:['BIT A BIT','informàtica · reparacions'], col:0x2A6FB0, bg:'#1F3A5F', r:[SHOPX+0.07,-2.2,SHOPZ+0.07,4.75], win:[-6.4,-4.0], door:-3.75},
  {k:CONF.local, name:LOCALS3[CONF.local], r:[5.8,11.25,-2.4,4.75], win:[7.6,10.9], door:6.3,
    ...{farmacia:{sign:['FARMÀCIA','servei de barri'], col:0x2F8A5B, bg:'#1F6E43'}, perruqueria:{sign:['PERRUQUERIA','talls i color'], col:0x7A4A8C, bg:'#4E2C5E'}, queviures:{sign:['QUEVIURES','fruita · verdura'], col:0x2F8A5B, bg:'#2F8A5B'}}[CONF.local]}];
function buildGroundFloor(){
  const f=0, y=0, H=BLD.H, o={floor:0}, xl=BLD.x0+0.25, xr=BLD.x1-0.25;
  slabHoles(BLD.x0,BLD.x1,BLD.z0,BLD.z1,y-0.2,y,[[BLD.stair.x0,BLD.stair.x1,BLD.stair.z0,BLD.stair.z1],[BLD.lift.x0,BLD.lift.x1,BLD.lift.z0,BLD.lift.z1]],AM.slab,{floor:0,slab:true});
  aBoxB(-2,5.6,y,y+0.01,-2.4,BLD.stair.z0,AM.lobby,o); aBoxB(2,5.6,y,y+0.01,BLD.stair.z0,4.75,AM.lobby,o);   // paviment del vestíbul
  const F={floor:0, facade:true, fside:'front'}, Fb={floor:0, facade:true, fside:'back'}, Fs={floor:0, facade:true, fside:'side'};
  // façana principal: aparador i porta de cada local, finestra de l'escala i porta del vestíbul
  wallOps(WB,'x',BLD.x0,BLD.x1,4.75,5,y,y+H,[...LOCS.flatMap(l=>[[...l.win,0.45,2.45],[l.door,l.door+0.95,0,2.4,'door']]),[-1.6,-0.4,1.0,2.3],[2.7,4.1,0,2.4,'door']],AM.plinth,F,F);
  for(const l of LOCS){ const [x0,x1,z0,z1]=l.r, a=Math.min(l.win[0],l.door)-0.15, b=Math.max(l.win[1],l.door+0.95)+0.15, aw=AM['aw_'+l.k]=archPlain(l.col,{roughness:0.8}); AM.list.push(aw);
    aBoxB(x0,x1,y,y+0.01,z0,z1,AM.shopFloor,o); aBoxB(a,b,2.42,2.50,5.0,5.85,aw,F); aBoxB(a,b,2.28,2.44,5.82,5.86,aw,F);   // paviment i tendal amb volant
    textPlane(l.sign,2.4,0.28,V((a+b)/2,2.65,5.035),V(0,0,1),{bg:l.bg,fg:'#FFFFFF',flags:F});
    archDoor('pb:'+l.k,`porta del local (${l.name.toLowerCase()})`,l.door,y,4.87,V(1,0,0),0.95,2.4,V(0,0,-1),null,o,{glass:true});
    SHOPS[l.k](l.r,o); }
  textPlane(['Núm. 12'],0.7,0.22,V(4.70,2.55,5.03),V(0,0,1),{bg:'#1F3A5F',fg:'#FFFFFF',px:256,flags:F});
  archDoor('pb:vest_a','porta d\'entrada',2.7,y,4.87,V(1,0,0),0.7,2.4,V(0,0,-1),null,o,{glass:true});
  archDoor('pb:vest_b','porta d\'entrada',4.1,y,4.87,V(-1,0,0),0.7,2.4,V(0,0,-1),null,o,{glass:true});
  LEAF_BY_KEY['pb:vest_a'].pair='pb:vest_b'; LEAF_BY_KEY['pb:vest_b'].pair='pb:vest_a';   // totes dues alhora
  // façana posterior i laterals
  wallOps(WB,'x',BLD.x0,BLD.x1,BLD.z0,BLD.z0+0.25,y,y+H,[[-10.6,-7.6,1.0,2.3],[-6.2,-3.2,1.0,2.3],[-1.45,-0.55,0,2.1,'door'],[5.0,8.0,1.2,2.2]],AM.facade,Fb,Fb);
  archDoor('pb:pati','porta posterior (pati)',-1.45,y,BLD.z0+0.12,V(1,0,0),0.9,2.1,V(0,0,1),AM.doorM,o);
  wallOps(WB,'z',BLD.z0+0.25,4.75,BLD.x0,xl,y,y+H,[[-13.6,-11.0,1.0,2.3],[-10.0,-7.4,1.0,2.3],[-4.6,-3.4,1.6,2.3]],AM.facade,Fs,Fs);
  wallOps(WB,'z',BLD.z0+0.25,4.75,xr,BLD.x1,y,y+H,[[-10,-7.5,1.2,2.2]],AM.facade,Fs,Fs);
  // parets dels locals: nucli, separació entre locals i oficines
  wallOps(WB,'z',BLD.z0+0.25,4.75,-2.2,-2,y,y+H,[[-8.6,-7.7,0,2.1,'door']],AM.wall,o);
  WB(SHOPX-0.07,SHOPX+0.07,y,y+H,SHOPZ+0.07,4.75,AM.wall,o); WB(xl,-2.2,y,y+H,SHOPZ-0.07,SHOPZ+0.07,AM.wall,o);
  aBoxB(xl,-2.2,y,y+0.01,BLD.z0+0.25,SHOPZ-0.07,AM.shopFloor,o); buildOffice([xl,-2.2,BLD.z0+0.25,SHOPZ-0.07],o);
  archDoor('pb:oficina','porta de les oficines',-2.1,y,-8.6,V(0,0,1),0.9,2.1,V(-1,0,0),AM.door,o);
  textPlane(['OFICINES','gestoria · enginyeria'],0.9,0.27,V(-1.985,y+2.32,-8.15),V(1,0,0),{bg:'#1F3A5F',fg:'#FFFFFF',flags:o,px:384});
  // vestíbul: paret amb el tercer local, bústies i banc
  WB(5.6,5.8,y,y+H,-2.4,4.75,AM.wall,o); WB(3.4,xr,y,y+H,-2.6,-2.4,AM.wall,o);
  aBoxB(5.4,5.6,y+0.9,y+1.9,1.2,3.6,AM.frame,o); for(let i=0;i<4;i++) for(let j=0;j<5;j++) aBoxB(5.37,5.4,y+0.95+i*0.24,y+1.15+i*0.24,1.25+j*0.47,1.65+j*0.47,AM.doorM,o);
  textPlane(['Bústies'],0.6,0.18,V(5.36,y+2.05,2.4),V(-1,0,0),{flags:o,px:256});
  aBoxB(5.17,5.57,y,y+0.45,-2.0,-0.7,AM.furn,o);                             // banc, a la paret lateral: davant del RITI no hi ha res que destorbi les portes
  // passadís posterior i RITI
  WB(-0.4,3.4,y,y+H,-5,-4.75,AM.wall,o);                                     // paret del fons del RITI
  wallOps(WB,'z',BLD.z0+0.25,-5,2,2.2,y,y+H,[[-6.6,-5.7,0,2.1,'door']],AM.wall,o); WB(3.4,3.6,y,y+H,-5,-2.6,AM.wall,o);
  archDoor('pb:local2','porta del local de serveis (passadís)',2.1,y,-6.6,V(0,0,1),0.9,2.1,V(1,0,0),AM.doorM,o);
  textPlane(['Local de serveis','comptadors · bicicletes'],1.2,0.36,V(1.985,y+2.34,-6.15),V(-1,0,0),{flags:o,px:384});
  textPlane(['RITI'],0.5,0.2,V(1.5,y+2.62,-2.29),V(0,0,1),{bg:'#2F6FDE',fg:'#FFFFFF',flags:o,px:256});
  for(const x of [6.4,7.6,8.8]) aBoxB(x-0.3,x+0.3,y,y+1.0,-12.9,-11.1,AM.rail,o);                // bicicletes (esquemàtic)
  for(let i=0;i<4;i++) aBoxB(xr-0.28,xr-0.01,y+0.5,y+1.9,-6.9+i*0.95,-6.05+i*0.95,AM.doorM,o);     // armaris de comptadors
}

/* ---------- PLANTES D'HABITATGES (parts comunes) ---------- */
function buildResidentialFloor(f){
  const y=yb(f), H=BLD.H, o={floor:f};
  const holes=[[BLD.stair.x0,BLD.stair.x1,BLD.stair.z0,BLD.stair.z1],[BLD.lift.x0,BLD.lift.x1,BLD.lift.z0,BLD.lift.z1]];
  if(f>=2) holes.push([BLD.well.x0,BLD.well.x1,BLD.well.z0,BLD.well.z1]);
  slabHoles(BLD.x0,BLD.x1,BLD.z0,BLD.z1,y-0.2,y,holes,AM.slab,{floor:f,slab:true});
  aBoxB(-2,2,y,y+0.01,-8,BLD.stair.z0,AM.lobby,o);
  // patinet d'instal·lacions (hi va la canalització principal i el registre secundari)
  const {x0:px0,x1:px1,z0:pz0,z1:pz1,zf}=BLD.pat, g=Object.assign({exact:true},o), gg=Object.assign({noColl:true},g), t=0.04, c=0.95, hs=2.14;
  WB(px0,1.42,y,y+H,pz0,pz1,AM.wall,o); WB(1.42,px1,y,y+H,pz1-t,pz1,AM.wall,g);   // més estret per darrere: deixa obrir la tapa del registre de pas de la dreta
  /* tancament davanter: la cara queda arran del registre secundari (x 0,3–1,6; y 0,95–2,65), que hi va encastat; translúcid a
     partir de la base del registre, per veure la canalització principal que hi passa per dins */
  WB(px0,px1,y,y+c,zf-t,zf,AM.wall,g); wallOps(WB,'x',px0,px1,zf-t,zf,y+c,y+H,[[0.3,1.6,0,1.7]],AM.ghost,gg);
  for(const [a,b] of [[px0,px0+t],[px1-t,px1]]){ WB(a,b,y,y+c,pz1,zf-t,AM.wall,g); WB(a,b,y+c,y+H,pz1,zf-t,AM.ghost,gg); }
  /* llinda i extradossat alts, a banda i banda: amaguen els tubs de la canalització secundària i encasten el registre de pas (RPS) */
  for(const [R,xp] of [[-1,px0],[1,px1]]){ const xw=R*2, xf=R*(RPS.x-RPS.d/2-0.012+0.015), h=RPS.w/2, zb=-4.70;
    WB(xp,xw,y+hs,y+H,zf-t,zf,AM.ghost,gg); WB(xp,xw,y+hs,y+hs+t,zb,zf-t,AM.ghost,gg); WB(xp,xf,y+hs+t,y+H,zb,zb+t,AM.ghost,gg);
    wallOps(WB,'z',-5.24,zb,Math.min(xf,xf+R*0.02),Math.max(xf,xf+R*0.02),y+hs,y+H,CSIDES.some(c=>c[0]===(R<0?'e':'d'))?[[RPS.z-h,RPS.z+h,RPS.y-h-hs,RPS.y+h-hs]]:[],AM.ghost,gg);
    WB(xf,xw,y+hs,y+hs+0.02,-5.24,zb,AM.ghost,gg); WB(xf,xw,y+hs,y+H,-5.26,-5.24,AM.ghost,gg); }
  // final del distribuïdor, amb finestra al pati de llums
  wallOps(WB,'x',-2,2,-8.1,-7.9,y,y+H,[[-1.1,1.1,0.9,2.2]],AM.wall,o,o);
  // façana del nucli (finestra de l'escala) i pati de llums
  const F={floor:f, facade:true, fside:'front'}, Fb={floor:f, facade:true, fside:'back'};
  wallOps(WB,'x',-2.2,2.2,4.75,5,y,y+H,[[-1.6,-0.4,1.9,2.6]],AM.facade,F,F);   // fins a ±2,2: revesteix també la testa de les parets del nucli
  WB(-2.2,2.2,y-(f>=2?0.2:0),y+H+(f===NF?0.2:0),BLD.z0,BLD.z0+0.25,AM.facade,Fb);   // al pati de llums no hi ha forjat: el mur és continu
  if(f===1) aBoxB(-2,2,y,y+0.02,BLD.well.z0+0.25,-8.1,AM.roof,o);   // fons del pati de llums (coberta de la planta baixa)
}

/* ---------- TERRASSA COMUNITÀRIA ----------
   Ocupa el lloc de l'habitatge s quan n'hi ha menys de quatre per planta (TERR): espai obert per la façana i pel lateral, amb
   porta des del distribuïdor. Coordenades de l'habitatge A, reflectides com les dels altres. */
function buildTerrace(f, s){
  const u={f,s}, y=yb(f), H=BLD.H, o={floor:f}, on=Object.assign({noColl:true},o), B=UWB(u), X=x=>mx(u,x), Z=z=>mz(u,z), xs=XS(u), sz=SZ(u);
  const next={A:'D',D:'A',B:'C',C:'B'}[s], xe=-BLD.x1, home=SIDES.includes(next), z0=home?-4.97:-5, F={floor:f, facade:true, fside:ZM(u)?'back':'front'};
  B(xe+0.02,-2.23,y,y+0.012,z0,4.98,AM.terr,o);                                                // paviment
  const door=[[-3.4,-2.5,0,2.1,'door']];
  wallOps(B,'z',-5,5,-2.2,-2,y,y+H,door,AM.wall,o); wallOps(B,'z',-5,5,-2.23,-2.2,y,y+H,door,AM.facade,o);   // paret del distribuïdor i de l'escala
  if(home) B(xe,-2.23,y,y+H,-5,-4.97,AM.facade,o);                                           // acabat exterior de la mitgera
  B(xe,-2.2,y+H-0.02,y+H+0.2,4.98,5.06,AM.facade2,F);                                        // cornisa de forjat, com la dels habitatges
  for(const [x,z] of [[xe+0.05,4.65],[-7.95,4.65],[-4.95,4.65],[xe+0.05,-0.15],...(home?[]:[[xe+0.05,-5]])]) B(x,x+0.3,y,y+H,z,z+0.3,AM.facade,o);   // pilars
  const rail=(x0,x1,za,zb)=>{ B(x0,x1,y+0.06,y+1.0,za,zb,AM.glassRail,o); B(x0-0.01,x1+0.01,y+1.0,y+1.05,za-0.01,zb+0.01,AM.rail,o); };
  rail(xe+0.35,-7.95,4.86,4.90); rail(-7.65,-4.95,4.86,4.90); rail(-4.65,-2.23,4.86,4.90); rail(xe+0.10,xe+0.14,0.15,4.65); rail(xe+0.10,xe+0.14,home?z0:-4.7,-0.15);
  archDoor(`ter:${f}${s}`,`porta de la terrassa comunitària (${FLOORNAME(f).toLowerCase()})`,X(-2.1),y,Z(-3.4),V(0,0,sz),0.9,2.1,V(-xs,0,0),null,o,{glass:true});
  textPlane(['Terrassa','comunitària'],0.42,0.2,V(X(-1.985),y+1.65,Z(-2.2)),V(xs,0,0),{bg:'#2F8A5B',fg:'#FFFFFF',px:256,flags:o});
  /* jardineres, bancs i taula */
  const pot=(x0,x1,za,zb,h)=>{ B(x0,x1,y,y+0.42,za,zb,AM.furn,o); B(x0+0.04,x1-0.04,y+0.42,y+h,za+0.04,zb-0.04,AM.hedge,on); };
  pot(-7.3,-5.2,4.15,4.60,0.92); pot(-4.4,-2.6,4.15,4.60,0.80); pot(xe+0.4,xe+0.85,0.6,2.9,1.0); pot(xe+0.4,xe+0.85,-3.9,-1.0,0.85); pot(-10.6,-8.4,4.15,4.60,0.85); pot(-9.0,-7.0,-2.6,-1.6,0.95);
  const bench=(x0,x1,za,zb)=>{ B(x0,x1,y+0.40,y+0.46,za,zb,AM.furn,o); const lx=x1-x0>zb-za; for(const k of [0.12,0.88]) lx ? B(x0+(x1-x0)*k-0.03,x0+(x1-x0)*k+0.03,y,y+0.40,za+0.04,zb-0.04,AM.frame,o) : B(x0+0.04,x1-0.04,y,y+0.40,za+(zb-za)*k-0.03,za+(zb-za)*k+0.03,AM.frame,o); };
  bench(-2.75,-2.30,-0.6,1.4); bench(-9.0,-7.0,-1.35,-0.95); bench(-9.6,-7.8,2.35,2.75); bench(-5.9,-4.1,2.35,2.75); bench(-5.9,-4.1,0.55,0.95);
  B(-5.9,-4.1,y+0.71,y+0.75,1.25,2.05,AM.furn,o); for(const x of [-5.6,-4.4]) B(x-0.04,x+0.04,y,y+0.71,1.4,1.9,AM.frame,o);
}

/* ---------- COBERTA ---------- */
function buildRoof(){
  const y=yb(ROOF), o={floor:ROOF}, F={floor:ROOF, facade:true, fside:'front'};
  slabHoles(BLD.x0,BLD.x1,BLD.z0,BLD.z1,y-0.2,y,[[BLD.stair.x0,BLD.stair.x1,BLD.stair.z0,BLD.stair.z1],[BLD.well.x0,BLD.well.x1,BLD.well.z0,BLD.well.z1]],AM.roof,{floor:ROOF,slab:true});
  // ampits perimetrals
  WB(BLD.x0,BLD.x1,y,y+1.05,4.75,5,AM.facade,F); WB(BLD.x0,BLD.x1,y,y+1.05,BLD.z0,BLD.z0+0.25,AM.facade,Object.assign({},F,{fside:'back'}));
  WB(BLD.x0,BLD.x0+0.25,y,y+1.05,BLD.z0,BLD.z1,AM.facade,Object.assign({},F,{fside:'side'})); WB(BLD.x1-0.25,BLD.x1,y,y+1.05,BLD.z0,BLD.z1,AM.facade,Object.assign({},F,{fside:'side'}));
  // ampit del pati de llums
  WB(-2.2,-2,y,y+1.05,BLD.well.z0,BLD.well.z1+0.2,AM.wall,o); WB(2,2.2,y,y+1.05,BLD.well.z0,BLD.well.z1+0.2,AM.wall,o); WB(-2.2,2.2,y,y+1.05,BLD.well.z1,BLD.well.z1+0.2,AM.wall,o);
  // caseta d'escala amb porta a la coberta
  const c={floor:ROOF};
  WB(-2.2,-2,y,y+2.6,-0.1,4.75,AM.wall,c); WB(0.3,0.4,y,y+2.6,-0.1,2.65,AM.wall,c);
  wallOps(WB,'x',-2.2,0.4,-0.1,0.1,y,y+2.6,[[-1.6,-0.7,0,2.1,'door']],AM.wall,c);
  WB(-2.2,0.4,y+1.05,y+2.6,4.75,5,AM.wall,c); WB(0.3,0.4,y+1.4,y+2.6,2.65,4.75,AM.wall,c);
  WB(-2.3,0.5,y+2.6,y+2.8,-0.2,4.85,AM.roof,c);
  archDoor('cob:porta','porta de la caseta d\'escala',-1.6,y,0.0,V(1,0,0),0.9,2.1,V(0,0,-1),AM.doorM,c);
  // barana de protecció del forat de l'escala a nivell de coberta
  WB(-2,-0.88,y,y+1.0,BLD.stair.z0-0.04,BLD.stair.z0,AM.rail,c); WB(BLD.stair.lL[1],BLD.stair.lR[0],y,y+1.0,BLD.stair.z0,BLD.stair.zl,AM.rail,c);   // davant del primer tram i a l'ull
  // sala de màquines de l'ascensor (volum exterior)
  WB(0.3,2.0,y,y+1.4,2.65,4.85,AM.concrete,c); WB(0.25,2.05,y+1.4,y+1.5,2.6,4.9,AM.roof,c);
  textPlane(['Ascensor'],0.6,0.18,V(1.15,y+1.1,2.64),V(0,0,-1),{flags:c,px:256});
  // ampit al costat de la caseta (façana davantera ja tapa el darrere)
}

/* ---------- NUCLI COMÚ: escala contínua i pou de l'ascensor ---------- */
const LIFT={floor:0, cab:null};
function buildCore(){
  const st=BLD.stair, rh=3/18;
  for(let f=-1; f<=NF; f++){
    const y=yb(f), o={floor:f};
    // tram 1 (carril esquerre, puja cap a la façana)
    for(let i=0;i<st.n;i++){ const top=y+(i+1)*rh, z0=st.z0+st.tread*i; aBoxB(st.lL[0],st.lL[1],top-0.3,top,z0,z0+st.tread,AM.stair,o); aBoxB(st.lL[0],st.lL[1],top-0.004,top+0.004,z0+st.tread-0.04,z0+st.tread,AM.stairEdge,o); }
    // replà intermedi
    aBoxB(st.x0,st.x1,y+1.5-0.2,y+1.5,st.zl,st.z1,AM.stair,o);
    // tram 2 (carril dret, torna cap al distribuïdor)
    for(let j=0;j<st.n;j++){ const top=y+1.5+(j+1)*rh, z1=st.zl-st.tread*j; aBoxB(st.lR[0],st.lR[1],top-0.3,top,z1-st.tread,z1,AM.stair,o); aBoxB(st.lR[0],st.lR[1],top-0.004,top+0.004,z1-st.tread,z1-st.tread+0.04,AM.stairEdge,o); }
    // mur central (ull de l'escala) i passamans
    aBoxB(st.lL[1],st.lR[0],y,y+3,st.z0,st.zl,AM.wall,o);
    const rail=(x,z0,z1,y0,y1)=>{ const L=Math.hypot(z1-z0,y1-y0), a=Math.atan2(y1-y0,z1-z0); const g=new THREE.BoxGeometry(0.05,0.05,L); g.rotateX(-a); g.translate(x,(y0+y1)/2+0.9,(z0+z1)/2); const m=new THREE.Mesh(g,AM.rail); addArch(m,o); };
    rail(st.lL[0]+0.06,st.z0,st.zl,y,y+1.5); rail(st.lR[1]-0.06,st.zl,st.z0,y+1.5,y+3);
    COLL.push({x0:st.lR[1]-0.08,x1:st.lR[1]-0.03,y0:y+2.3,y1:y+3.9,z0:st.z0,z1:st.zl,f:o});   // la barana no deixa caure pel costat obert de l'escala
    if(f===-1){ aBoxB(st.x0,st.x1,y,y+1.25,st.zl,st.z1,AM.wall,o); aBoxB(st.lR[0],st.lR[1],y,y+1.6,1.9,st.zl,AM.wall,o); }
  }
  // pou de l'ascensor: parets a cada planta i portes de replà
  const L=BLD.lift;
  for(let f=-1; f<=NF; f++){
    const y=yb(f), o={floor:f}, H=BLD.H;
    wallOps(WB,'x',0.3,2.0,L.wz0,L.z0,y,y+H,[[L.dx0,L.dx1,0,2.1,'door']],AM.concrete,o);
    WB(0.3,0.4,y,y+H,L.z0,4.75,AM.concrete,o); WB(1.9,2.0,y,y+H,L.z0,4.75,AM.concrete,o);
    aBoxB(L.dx0-0.06,L.dx1+0.06,y+2.1,y+2.2,L.wz0-0.03,L.wz0,AM.frame,o);
    for(const x of [L.dx0-0.06,L.dx1]) aBoxB(x,x+0.06,y,y+2.1,L.wz0-0.03,L.wz0,AM.frame,o);
    /* portes de replà telescòpiques (quatre fulles de 225 mm), per dins del pou: obertes, no sobresurten */
    const w=(L.dx1-L.dx0)/4;
    for(let i=0;i<4;i++){ const inner=i===1||i===2; liftLanding(slideDoor(`asc:${f}${'acdb'[i]}`,`porta de l'ascensor (${FLOORNAME(f).toLowerCase()})`,L.dx0+w*(i+0.5),y,inner?2.778:2.762,w+0.004,2.1,(i<2?-1:1)*w*(inner?2:1),AM.liftDoor,o,0.014),f); }
    aBoxB(L.dx1+0.08,L.dx1+0.18,y+1.0,y+1.2,L.wz0-0.02,L.wz0,AM.frame,o);    // placa dels botons de trucada
    textPlane([f===-1?'S':f===0?'PB':String(f)],0.22,0.22,V(L.dx0-0.2,y+1.7,L.wz0-0.005),V(0,0,-1),{bg:'#1F3A5F',fg:'#FFFFFF',px:128,flags:o});
  }
  buildLift();   // cabina, botoneres i indicadors: js/ascensor.js
}
function setLiftFloor(f,open){ if(!LIFT.cab){ LIFT.floor=f; return; } liftPlace(f,open); if(renderer){ gfxShadowsDirty(); invalidate(); } }

/* ---------- HABITATGES: envolupant, portes, balcons ---------- */
function buildUnitShell(u){
  const f=u.f, y=yb(f), H=BLD.H, o={floor:f, unit:u.id}, B=UWB(u);
  const F={floor:f, unit:u.id, facade:true, fside:ZM(u)?'back':'front'}, Fs={floor:f, unit:u.id, facade:true, fside:'side'};
  // paret amb el distribuïdor (porta d'entrada) i paret mitgera entre habitatges (z=-5)
  wallOps(B,'z',-5,5,-2.2,-2,y,y+H,[[-3.4,-2.5,0,2.1,'door']],AM.wall,o);
  partyWall(u,y,o);
  // façanes: principal (o posterior per a C i D) i lateral
  const L=distOf(u), xe=-BLD.x1; wallOps(B,'x',xe,-2.2,4.75,5,y,y+H,L.front,AM.facade,F,F);
  B(xe,-2.2,y+H-0.02,y+H+0.2,4.98,5.06,AM.facade2,F);       // cornisa de forjat
  wallOps(B,'z',-5,5,xe,xe+0.25,y,y+H,L.side,AM.facade,Fs,Fs);
  // balcó o terrassa de l'habitatge, amb accés des de la sala d'estar
  B(-7.8,-2.4,y-0.2,y,5,6.3,AM.slab,o); B(-7.8,-2.4,y-0.22,y-0.18,6.26,6.34,AM.edge,o);
  B(-7.8,-2.4,y,y+1.0,6.24,6.28,AM.glassRail,o); B(-7.8,-2.4,y+1.0,y+1.05,6.22,6.3,AM.rail,o);
  for(const x of [-7.8,-2.44]){ B(x,x+0.04,y,y+1.0,5,6.28,AM.glassRail,o); B(x,x+0.04,y+1.0,y+1.05,5,6.3,AM.rail,o); }
  // portes (fulles practicables). La del balcó té la frontissa a la dreta: oberta, no toca la taula de la sala
  const X=x=>mx(u,x), Z=z=>mz(u,z), xs=XS(u), sz=SZ(u);
  archDoor(`ent:${u.id}`,`porta d'entrada del ${u.name}`,X(-2.1),y,Z(-3.4),V(0,0,sz),0.9,2.1,V(-xs,0,0),AM.door,o);
  archDoor(`bal:${u.id}`,`porta del balcó del ${u.name}`,X(-3.3),y,Z(4.87),V(-xs,0,0),1.1,2.15,V(0,0,-sz),null,o,{glass:true});
  // rètol de la porta al distribuïdor
  textPlane([u.name],0.36,0.16,V(X(-1.985),y+1.65,Z(-2.25)),V(xs,0,0),{bg:'#FFFFFF',fg:'#1F3A5F',border:'#1F3A5F',px:256,flags:o});
}
/* llauna de beguda energètica de 500 ml (Ø66 × 168 mm, frontal a +Z) i nevera practicable plena de llaunes */
let MONKI_CAN_GEO=null;
function monkiCanGeo(){
  if(MONKI_CAN_GEO) return MONKI_CAN_GEO;
  /* perfil [radi, alçada, vTex]: base platejada, cos cilíndric amb l'etiqueta i coll/tapa platejats */
  const prof=[[0,0,0.01],[0.025,0,0.02],[0.033,0.010,0.044],[0.033,0.148,0.842],[0.0275,0.165,0.90],[0.0285,0.168,0.94],[0.0255,0.164,0.96],[0,0.164,0.99]];
  const pts=prof.map(([r,y])=>new THREE.Vector2(r,y));
  const g=new THREE.LatheGeometry(pts,12);
  const uv=g.attributes.uv, nv=prof.length;
  for(let i=0;i<uv.count;i++) uv.setY(i, prof[i%nv][2]);
  g.rotateY(Math.PI);                                                                     // u = 0,5 (cara del mico) cap a +Z
  /* anella de la tapa superior */
  const tab=new THREE.BoxGeometry(0.013,0.0022,0.021); tab.translate(0,0.1655,0.003);
  const tuv=tab.attributes.uv; for(let i=0;i<tuv.count;i++) tuv.setXY(i,0.5,0.93);
  MONKI_CAN_GEO=mergeGeos([g.toNonIndexed(), tab.toNonIndexed()]);
  return MONKI_CAN_GEO;
}
function buildFridgeCansAndDoor(u, y2, o){
  const UXZ_=(u,x,z)=>UXZ(u,x-HAB.db+HAB.kx,z);
  const canBase=monkiCanGeo();
  const pH=UXZ_(u,-5.20,-4.125), pE=UXZ_(u,-4.55,-4.125), pOut=UXZ_(u,-5.20,-4.00);
  const along=pE.clone().sub(pH).normalize(), swing=pOut.clone().sub(pH).normalize();
  const fwdAng=Math.atan2(swing.x, swing.z);                                              // orientació de la cara de la llauna cap a la cuina
  /* 6 nivells × 6 columnes × 2 fileres = 72 llaunes dins la nevera (fusionades en una sola malla per habitatge) */
  const shelves=[0.06,0.342,0.632,0.922,1.212,1.502];
  for(let si=0;si<shelves.length;si++){
    const sy=y2+shelves[si];
    for(let ri=0;ri<2;ri++){
      const lz=-4.54+ri*0.18;
      for(let ci=0;ci<6;ci++){
        const lx=-5.095+ci*0.088, p=UXZ_(u,lx,lz);
        const jit=(((si*7+ri*13+ci*5)%9)-4)*0.055;
        const g=canBase.clone(); g.rotateY(fwdAng+jit); g.translate(p.x,sy,p.z);
        aGeo(g, AM.monkiCan, o);
      }
    }
  }
  /* porta practicable de la nevera (obre ~112° cap a la cuina) amb 4 balcons interiors carregats de llaunes */
  const w=pE.distanceTo(pH), h=1.83, t=0.048, piv=new THREE.Group();
  piv.position.set(pH.x, y2+0.01, pH.z); scene.add(piv);
  const rot0=Math.atan2(-along.z, along.x); piv.rotation.y=rot0;
  const localZ=new THREE.Vector3().crossVectors(along, UP).normalize();
  const outS=localZ.dot(swing)>=0 ? 1 : -1;                                               // +outS: cara exterior; −outS: interior
  const leafFlags=Object.assign({kind:'arch', archLeaf:true}, o);
  const mk=(geo, mat, x=0, y=0, z=0)=>{ const me=new THREE.Mesh(geo, mat); me.position.set(x,y,z); piv.add(me); ud(me, leafFlags); G.arch.push(me); return me; };
  mk(new THREE.BoxGeometry(w, h, t), AM.liftDoor, w/2, h/2, 0);                           // fulla exterior metàl·lica
  mk(new THREE.BoxGeometry(w-0.04, h-0.04, 0.008), AM.wallIn, w/2, h/2, -outS*(t/2+0.004));   // folre blanc interior
  mk(new THREE.BoxGeometry(0.022, 0.48, 0.026), AM.frame, w-0.055, 1.12, outS*(t/2+0.026));   // tirador vertical exterior
  for(const hy of [0.92, 1.32]) mk(new THREE.BoxGeometry(0.016, 0.016, 0.024), AM.frame, w-0.055, hy, outS*(t/2+0.012));
  /* 4 balcons a l'interior de la porta + 20 llaunes que s'obren juntament amb la porta */
  const rackGeos=[], railGeos=[], doorCans=[], rZ=-outS*(t/2+0.048);
  const canFaceDoor=outS>0 ? Math.PI : 0;                                                 // la cara del mico mira cap endins (visible en obrir)
  for(let ri=0;ri<4;ri++){
    const ry=0.22+ri*0.38;
    const base=new THREE.BoxGeometry(w-0.07, 0.012, 0.088); base.translate(w/2, ry, rZ); rackGeos.push(base.toNonIndexed());
    const guard=new THREE.BoxGeometry(w-0.07, 0.062, 0.008); guard.translate(w/2, ry+0.036, rZ-outS*0.042); railGeos.push(guard.toNonIndexed());
    for(let ci=0;ci<5;ci++){
      const cx=0.095+ci*0.112, jit=(((ri*11+ci*7)%7)-3)*0.06;
      const cg=canBase.clone(); cg.rotateY(canFaceDoor+jit); cg.translate(cx, ry+0.006, rZ);
      doorCans.push(cg);
    }
  }
  mk(mergeGeos(rackGeos), AM.wallIn); mk(mergeGeos(railGeos), AM.glass); mk(mergeGeos(doorCans), AM.monkiCan);
  const tip=d=>{ const a=rot0+d; return {x:Math.cos(a)*w, z:-Math.sin(a)*w}; };
  const tp=tip(1.95), ang=(tp.x*swing.x+tp.z*swing.z)>0 ? 1.95 : -1.95;
  regLeaf({key:`nev:${u.id}`, label:`porta de la nevera ${u.del||'del '+u.name}`, piv, kind:'rot', base:rot0, open:ang, arch:true, flags:o});
}
/* rentaplats integrable de 60 cm sota el taulell, al costat de la nevera: buc d'acer amb dos cistells i porta abatible cap avall amb el
   mateix panell que els mobles. Coordenades pròpies: x des de l'eix del moble, z = 0 al pla dels frontals (+z cap a la cuina) */
function buildDishwasher(u, xc, zf, y2, o){
  const p=UXZ(u,xc,zf), n=UXZ(u,xc,zf+1).sub(p), yaw=Math.atan2(n.x,n.z), M=new THREE.Matrix4().makeRotationY(yaw).setPosition(p.x,y2,p.z);
  const box=(x0,x1,y0,y1,z0,z1)=>{ const g=new THREE.BoxGeometry(x1-x0,y1-y0,z1-z0); g.translate((x0+x1)/2,(y0+y1)/2,(z0+z1)/2); return g; };
  const cyl=(r0,r1,h,x,y,z,rx=0,rz=0,seg=14)=>{ const g=new THREE.CylinderGeometry(r0,r1,h,seg); g.rotateX(rx); g.rotateZ(rz); g.translate(x,y,z); return g; };
  const put=(g,m)=>{ g.applyMatrix4(M); aGeo(g,m,o); }, ST=AM.liftDoor, WH=AM.wallIn, W=0.284, zb=-0.51;
  /* costats i fons blancs per fora, d'acer per dins */
  for(const s of [-1,1]){ const a=s*0.3, b=s*0.29, c=s*W; put(box(Math.min(a,b),Math.max(a,b),0.1,0.86,-0.53,0),WH); put(box(Math.min(b,c),Math.max(b,c),0.1,0.86,-0.53,-0.004),ST); }
  put(box(-0.29,0.29,0.1,0.86,-0.53,zb),ST); put(box(-W,W,0.1,0.118,zb,-0.004),ST); put(box(-W,W,0.846,0.86,zb,-0.004),ST);
  put(cyl(0.05,0.05,0.004,0,0.12,-0.27),AM.frame); put(cyl(0.012,0.012,0.05,0,0.143,-0.27),AM.frame); put(box(-0.22,0.22,0.165,0.177,-0.29,-0.25),AM.frame);   // filtre i braç aspersor
  /* cistells de filferro: vores a dues alçades, varetes del fons i guies */
  const rack=(y,h)=>{
    const x=0.262, z0=-0.49, z1=-0.075, t=0.003;
    for(const yy of [y,y+h]){ for(const s of [-1,1]) put(box(s*x-t,s*x+t,yy-t,yy+t,z0,z1),ST); for(const z of [z0,z1]) put(box(-x,x,yy-t,yy+t,z-t,z+t),ST); }
    for(let i=0;i<=8;i++){ const a=-x+i*x/4; put(box(a-0.0015,a+0.0015,y-0.0015,y+0.0015,z0,z1),ST); for(const z of [z0,z1]) put(box(a-0.0015,a+0.0015,y,y+h,z-0.0015,z+0.0015),ST); }
    for(const s of [-1,1]) for(let i=1;i<4;i++){ const z=z0+(z1-z0)*i/4; put(box(s*x-0.0015,s*x+0.0015,y,y+h,z-0.0015,z+0.0015),ST); }
    for(const s of [-1,1]) put(box(Math.min(s*0.262,s*W),Math.max(s*0.262,s*W),y+0.02,y+0.03,z0,z1),AM.frame);
  };
  rack(0.21,0.11); rack(0.56,0.08);
  for(let i=0;i<7;i++) put(cyl(0.125,0.085,0.012,-0.215+i*0.042,0.34,-0.32,0,Math.PI/2-0.12,24),WH);          // plats drets (Ø25 cm)
  /* cistell de coberts amb culleres, forquilles i ganivets (mànec avall) */
  const CT=AM.car3; put(box(0.105,0.25,0.215,0.31,-0.25,-0.10),AM.frame);
  for(let i=0;i<9;i++){
    const x=0.128+(i%3)*0.049, z=-0.225+Math.floor(i/3)*0.05, y=0.43+(i*5%4)*0.006, k=(i+Math.floor(i/3))%3;
    put(box(x-0.0035,x+0.0035,0.30,y,z-0.0015,z+0.0015),CT);
    if(k===0){ const g=new THREE.SphereGeometry(1,12,8); g.scale(0.014,0.023,0.005); g.translate(x,y+0.018,z); put(g,CT); }
    else if(k===1){ put(box(x-0.012,x+0.012,y,y+0.016,z-0.0015,z+0.0015),CT); for(let t=0;t<4;t++) put(box(x-0.012+t*0.007,x-0.009+t*0.007,y+0.016,y+0.044,z-0.0015,z+0.0015),CT); }
    else put(box(x-0.008,x+0.008,y-0.045,y+0.045,z-0.001,z+0.001),CT);
  }
  for(let i=0;i<5;i++) for(const z of [-0.40,-0.29,-0.17]) put(cyl(0.028,0.034,0.10,-0.2+i*0.1,0.613,z),(i+(z<-0.35?1:0))%2?WH:AM.tile);   // gots i tasses cap per avall
  /* porta: frontissa a baix; en obrir queda horitzontal, amb la cara interior d'acer cap amunt */
  const y0=0.122, h=0.722, w=0.288, piv=new THREE.Group(); piv.rotation.order='YXZ'; piv.rotation.y=yaw; piv.position.set(p.x,y2+y0,p.z); scene.add(piv);
  const mk=(gs,m)=>{ const me=new THREE.Mesh(mergeGeos(gs.map(g=>g.toNonIndexed())),m); piv.add(me); ud(me,Object.assign({kind:'arch',archLeaf:true},o)); G.arch.push(me); };
  mk([box(-w,w,0,h,-0.004,0.016)],WH);                                                     // panell del moble
  mk([box(-0.278,0.278,0.004,h-0.004,-0.05,-0.004), box(-0.16,0.16,h-0.092,h-0.077,0.016,0.036)],ST);   // contraporta i tirador
  mk([box(-0.27,0.27,h-0.004,h-0.001,-0.044,-0.008), box(-0.07,0.07,0.36,0.47,-0.054,-0.05), cyl(0.026,0.026,0.004,0.13,0.415,-0.052,Math.PI/2)],AM.frame);   // comandaments al cantell, dosificador i abrillantador
  mk([-0.2,-0.17,-0.14,0.2].map(x=>box(x-0.005,x+0.005,h-0.001,h,-0.031,-0.021)),AM.fridgeLight);          // pilots
  regLeaf({key:`rpl:${u.id}`, label:`porta del rentaplats ${u.del||'del '+u.name}`, piv, kind:'rotx', base:0, open:Math.PI/2, arch:true, flags:o});
}
/* mitgera del costat del RTR (z −5 a −4,75) */
function partyWall(u, y, o){ UB(u,ENVANS.xr,-2.2,y,y+ENVANS.H,-5,-4.75,AM.wall,Object.assign({exact:true},o)); }
/* envans interiors (ENVANS, js/coaxial.js): opacs fins a mitja alçada i translúcids fins al sostre, amb les llindes de les
   portes; a la part alta es veu la franja de tubs que hi van encastats — disposició A */
function buildPartitions(u){
  const y=yb(u.f), o={floor:u.f,unit:u.id}, B=UWB(u), e=Object.assign({exact:true},o), eg=Object.assign({noColl:true},e), t=ENVANS.t, c=ENVANS.cut;
  for(const [ax,a0,a1,m,ds] of distOf(u).W){
    const bh=batHoles(u,[ax,a0,a1,m]);   // forats dels registres de presa, amb la cara del darrere tapada
    wallOps(B,ax,a0,a1,m-t,m+t,y,y+c,[...ds.map(d=>[...d,0,c]),...bh.map(b=>b.slice(0,4))],AM.wallIn,e);
    for(const [p,q,h0,h1,d] of bh) B(p,q,y+h0,y+h1,d>0?m-t:m+0.036,d>0?m-0.036:m+t,AM.wallIn,eg);
    const ops=ds.map(d=>[...d,0,ENVANS.door-c]); if(ax==='z'&&m===ENVANS.xm) ops.push([CXG.a0,CXG.a1,CXP[0].y0-c,CXP[2].y1-c]);
    wallOps(B,ax,a0,a1,m-t,m+t,y+c,y+ENVANS.H,ops,AM.ghost,eg);
  }
  /* extradossat del rebedor (XTR): la cara queda arran del RTR i del registre configurable; a dins hi van els tubs */
  { const {x0,x1,z1,t:tx,rtr:[a,b,h0,h1],conf}=XTR;
    wallOps(B,'x',x0,x1,z1-tx,z1,y,y+c,[conf],AM.wallIn,e);
    wallOps(B,'x',x0,x1,z1-tx,z1,y+c,y+ENVANS.H,[[a,b,h0-c,h1-c]],AM.ghost,eg); }
  B(-2.2,-2.0,y,y+0.012,-3.4,-2.5,AM.edge,o);                          // llindar
  for(const d of distOf(u).doors) innerDoor(u,d,o);
}
/* porta interior [clau, nom, eix de l'envà, centre m, frontissa h, extrem e, sentit d'obertura] amb bastiment. Eix 'z': envà al llarg de z.
   Sentit 0: corredissa encastada, que s'amaga dins de l'envà pel costat de la frontissa (on una fulla batent tocaria el llit) */
function innerDoor(u,[k,name,ax,m,h,e,dir],o){
  const y=yb(u.f), B=UWB(u), a=Math.min(h,e), b=Math.max(h,e), J=0.03, H=ENVANS.door, s=Math.sign(e-h), w=b-a-2*J;
  const J3=(p,q,y0,y1)=>UG(u,new THREE.BoxGeometry(1,1,1),...(ax==='x'?[p,q,y+y0,y+y1,m-0.056,m+0.056]:[m-0.056,m+0.056,y+y0,y+y1,p,q]),AM.door,o);
  J3(a,a+J,0,H); J3(b-J,b,0,H); J3(a,b,H-J,H);
  const P=(t,n)=>ax==='x'?UXZ(u,t,m+n):UXZ(u,m+n,t), key=`por:${u.id}:${k}`, label=`porta ${name} ${u.del||'del '+u.name}`;
  const p0=P(h+s*J,dir*0.028), al=P(h+s*J+s,dir*0.028).sub(p0);
  if(dir){ const sw=P(h+s*J,dir*1.028).sub(p0), l=archDoor(key,label,p0.x,y+0.008,p0.z,al,w,H-J-0.012,sw,AM.door,o,{t:0.038}); l.open*=0.89; return; }
  const g=new THREE.Group(), piv=new THREE.Group(); g.position.set(p0.x,y+0.008,p0.z); g.rotation.y=Math.atan2(-al.z,al.x); g.add(piv); scene.add(g);
  const mk=(bx,mt)=>{ const me=new THREE.Mesh(mergeGeos(bx.map(q=>{ const c=new THREE.BoxGeometry(q[1]-q[0],q[3]-q[2],q[5]-q[4]); c.translate((q[0]+q[1])/2,(q[2]+q[3])/2,(q[4]+q[5])/2); return c.toNonIndexed(); })),mt); piv.add(me); ud(me,Object.assign({kind:'arch',archLeaf:true},o)); G.arch.push(me); };
  mk([[0,w,0,H-J-0.012,-0.018,0.018]],AM.door); mk([-1,1].map(q=>[w-0.075,w-0.05,0.92,1.10,Math.min(q*0.018,q*0.021),Math.max(q*0.018,q*0.021)]),AM.frame);   // ungleres a ran de fulla
  regLeaf({key,label,piv,kind:'slide',base:0,open:-(w-0.06),arch:true,flags:o});
}
/* armari buit de portes batents. (xc, zf): centre del front; [dx, dz]: cap on mira; W, D: amplada i fondària; de y0 a y1; n: portes (parell);
   o2: {id, name, m: material, hy: alçada del tirador, hor: tirador horitzontal, inside(put, box, cyl): contingut} */
function armari(u,xc,zf,[dx,dz],W,D,y0,y1,n,o,o2){
  const y=yb(u.f), p=UXZ(u,xc,zf), v=UXZ(u,xc+dx,zf+dz).sub(p), yaw=Math.atan2(v.x,v.z), M=new THREE.Matrix4().makeRotationY(yaw).setPosition(p.x,y,p.z), T=0.018, c=W/2, m=o2.m, H=y1-y0, w=W/n;
  const box=(a,b,c0,d,e,f)=>{ const g=new THREE.BoxGeometry(b-a,d-c0,f-e); g.translate((a+b)/2,(c0+d)/2,(e+f)/2); return g; }, put=(g,mt)=>{ g.applyMatrix4(M); aGeo(g,mt,o); };
  const cyl=(r0,r1,x,ya,yc,z,seg=12)=>{ const g=new THREE.CylinderGeometry(r1,r0,yc-ya,seg); g.translate(x,(ya+yc)/2,z); return g; };
  put(box(-c,c,y0,y1,-D,-D+0.012),m); put(box(-c,c,y0,y0+T,-D+0.012,-0.002),m); put(box(-c,c,y1-T,y1,-D+0.012,-0.002),m);
  for(let i=0;i<=n;i+=2){ const x=Math.min(c-T/2,Math.max(-c+T/2,-c+i*w)); put(box(x-T/2,x+T/2,y0+T,y1-T,-D+0.012,-0.002),m); }     // costats i separacions
  for(let i=0;i<n;i+=2) o2.inside?.(put,box,cyl,-c+i*w+T,-c+(i+2)*w-T,D,i/2);
  for(let i=0;i<n;i++){
    const L=i%2===0, hx=-c+(L?i:i+1)*w, s=L?1:-1, piv=new THREE.Group(), q=V(hx,0,T).applyMatrix4(M); piv.position.set(q.x,y+y0,q.z); piv.rotation.y=yaw; scene.add(piv);
    const mk=(g,mt)=>{ if(mt.bumpMap) surfaceUV(g); const me=new THREE.Mesh(g,mt); piv.add(me); ud(me,Object.assign({kind:'arch',archLeaf:true},o)); G.arch.push(me); }, X=(a,b,...r)=>box(Math.min(s*a,s*b),Math.max(s*a,s*b),...r);
    mk(X(0.0015,w-0.0015,0.002,H-0.002,-T,0),m);                                                  // l'eix és a la cara de fora: oberta, no surt del costat del moble
    mk(o2.hor ? X(w/2-0.07,w/2+0.07,o2.hy-y0,o2.hy-y0+0.014,0,0.018) : X(w-0.045,w-0.031,o2.hy-y0-0.13,o2.hy-y0+0.13,0,0.02),AM.liftDoor);
    regLeaf({key:`arm:${u.id}:${o2.id}:${i}`, label:`${o2.name} ${u.del||'del '+u.name}`, piv, kind:'rot', base:yaw, open:-s*1.5, arch:true, flags:o, pair:`arm:${u.id}:${o2.id}:${i^1}`});
  }
}
/* mobiliari (disposició A). Peces bisellades i arrodonides fusionades per material (cua d'arquitectura): no afegeixen malles.
   El 2n A en té més (menjador, armaris, planta, balcó). */
function buildFurniture(u){
  const y2=yb(u.f), o={floor:u.f,unit:u.id};
  const cases=MODEL==='cases'; let q=HAB.sx-HAB.db, qz=HAB.sz;                                              // q, qz: desplaçament de l'estància que es mobla
  const F=(x0,x1,y0,y1,z0,z1,m)=>UB(u,x0+q,x1+q,y2+y0,y2+y1,z0+qz,z1+qz,m,o);                                       // caixa
  const D=(x0,x1,y0,y1,z0,z1,m)=>UG(u,new THREE.BoxGeometry(1,1,1),x0+q,x1+q,y2+y0,y2+y1,z0+qz,z1+qz,m,o);           // caixa sense inflar
  const C=(x0,x1,y0,y1,z0,z1,m,rt=1,seg=18)=>UG(u,new THREE.CylinderGeometry(0.5*rt,0.5,1,seg),x0+q,x1+q,y2+y0,y2+y1,z0+qz,z1+qz,m,o);   // cilindre el·líptic; rt: radi de dalt relatiu
  const E=(x0,x1,y0,y1,z0,z1,m)=>UG(u,new THREE.SphereGeometry(0.5,16,10),x0+q,x1+q,y2+y0,y2+y1,z0+qz,z1+qz,m,o);    // el·lipsoide
  /* caixa bisellada/arrodonida en coordenades reals (funciona igual en habitatges reflectits i cases girades) */
  const RB=(x0,x1,y0,y1,z0,z1,m,r=0.02,bev=r*0.55)=>{
    const a=UXZ(u,x0+q,z0+qz), b=UXZ(u,x1+q,z1+qz), sx=Math.abs(b.x-a.x), sy=y1-y0, sz=Math.abs(b.z-a.z);
    if(sx<1e-3||sy<1e-3||sz<1e-3) return;
    const bv=Math.min(bev,sx*0.24,sy*0.24,sz*0.24), rr=Math.min(Math.max(r,bv+0.001),sx*0.45,sy*0.45);
    const g=rrectGeo(sx,sy,sz,rr,bv,null,[2,4]); g.translate((a.x+b.x)/2,y2+(y0+y1)/2,(a.z+b.z)/2); aGeo(g,m,o);
  };
  const legs=(x0,x1,z0,z1,h,m,s=0.036,rt=1.3)=>{ for(const x of [x0,x1-s]) for(const z of [z0,z1-s]) C(x,x+s,0,h,z,z+s,m,rt,10); };
  const table=(x0,x1,z0,z1,h,m,lm=AM.frame)=>{
    RB(x0,x1,h-0.032,h,z0,z1,m,0.018,0.008);
    D(x0+0.04,x1-0.04,h-0.062,h-0.032,z0+0.04,z1-0.04,lm);
    legs(x0+0.04,x1-0.04,z0+0.04,z1-0.04,h-0.032,lm,0.032,1.25);
  };
  const chair=(cx,cz,dx,dz,m)=>{
    RB(cx-0.21,cx+0.21,0.43,0.475,cz-0.21,cz+0.21,m,0.022,0.01);
    legs(cx-0.19,cx+0.19,cz-0.19,cz+0.19,0.43,AM.frame,0.024,1.2);
    const bx=cx+dx*0.185, bz=cz+dz*0.185;
    for(const s of [-0.155,0.155]){
      const px=dx?bx:cx+s, pz=dz?bz:cz+s;
      C(px-0.012,px+0.012,0.47,0.84,pz-0.012,pz+0.012,AM.frame,1,8);
    }
    RB(dx?bx-0.018:cx-0.20, dx?bx+0.018:cx+0.20, 0.68,0.88, dz?bz-0.018:cz-0.20, dz?bz+0.018:cz+0.20, m, 0.022, 0.009);
  };
  const lamp=(cx,cz,y0)=>{
    C(cx-0.068,cx+0.068,y0,y0+0.022,cz-0.068,cz+0.068,AM.frame,0.85,16);
    C(cx-0.012,cx+0.012,y0+0.02,y0+0.21,cz-0.012,cz+0.012,AM.liftDoor,1,10);
    C(cx-0.105,cx+0.105,y0+0.19,y0+0.36,cz-0.105,cz+0.105,AM.tile,0.72,18);
    C(cx-0.035,cx+0.035,y0+0.355,y0+0.365,cz-0.035,cz+0.035,AM.frame,1,12);
  };
  /* tauleta de nit amb potes, sobre bisellat i 2 calaixos (frontal cap a face: '+x', '-x', '+z', '-z') */
  const nightstand=(x0,x1,z0,z1,face)=>{
    legs(x0+0.025,x1-0.025,z0+0.025,z1-0.025,0.08,AM.frame,0.024,1.2);
    RB(x0,x1,0.08,0.43,z0,z1,AM.shelf,0.01,0.005);
    RB(x0-0.01,x1+0.01,0.43,0.455,z0-0.01,z1+0.01,AM.shelf,0.012,0.006);
    for(const y of [0.10,0.265]){
      if(face==='+x'){ D(x1-0.005,x1+0.010,y,y+0.145,z0+0.02,z1-0.02,AM.shelf); D(x1+0.010,x1+0.020,y+0.065,y+0.08,z0+0.13,z1-0.13,AM.liftDoor); }
      else if(face==='-z'){ D(x0+0.02,x1-0.02,y,y+0.145,z0-0.010,z0+0.005,AM.shelf); D(x0+0.13,x1-0.13,y+0.065,y+0.08,z0-0.020,z0-0.010,AM.liftDoor); }
    }
  };
  /* llit: capçal a l'extrem 'head' ('x0' o 'z1'); a: distància des del capçal, b: de través */
  const bed=(x0,x1,z0,z1,head)=>{ const hx=head==='x0', L=hx?x1-x0:z1-z0, W=hx?z1-z0:x1-x0;
    const R=(a0,a1,b0,b1)=>hx ? [x0+a0,x0+a1,z0+b0,z0+b1] : [x0+b0,x0+b1,z1-a1,z1-a0];
    const B=(a0,a1,y0,y1,b0,b1,m,f=F)=>{ const [p,q,r,t]=R(a0,a1,b0,b1); f(p,q,y0,y1,r,t,m); };
    B(-0.06,0.01,0.06,0.96,-0.04,W+0.04,AM.shelf,RB);                                     // capçal bisellat
    B(0.005,0.035,0.42,0.90,0.04,W-0.04,AM.furn2b,RB);                                    // encoixinat del capçal
    B(0,L,0.12,0.31,0,W,AM.shelf,RB);                                                     // bastidor del somier
    for(const a of [0.06,L-0.10]) for(const b of [0.06,W-0.10]) B(a,a+0.04,0,0.12,b,b+0.04,AM.frame,C);   // potes cilíndriques
    B(0.02,L-0.02,0.30,0.50,0.02,W-0.02,AM.wallIn,(p,q,ya,yb,r,t,m)=>RB(p,q,ya,yb,r,t,m,0.045,0.03));    // matalàs arrodonit
    B(0.56,L+0.02,0.46,0.555,-0.02,W+0.02,AM.furn2,(p,q,ya,yb,r,t,m)=>RB(p,q,ya,yb,r,t,m,0.04,0.028));   // edredó tou
    B(0.48,0.68,0.48,0.56,-0.015,W+0.015,AM.furn2b,(p,q,ya,yb,r,t,m)=>RB(p,q,ya,yb,r,t,m,0.03,0.02));     // doblec superior
    B(0.58,L+0.02,0.32,0.52,-0.025,0.02,AM.furn2,RB); B(0.58,L+0.02,0.32,0.52,W-0.02,W+0.025,AM.furn2,RB); B(L-0.02,L+0.025,0.32,0.52,-0.02,W+0.02,AM.furn2,RB);
    const n=W>1.2?2:1, w=(W-0.12)/n; for(let i=0;i<n;i++) B(0.07,0.46,0.48,0.64,0.07+i*w,0.03+(i+1)*w,AM.wallIn,E);   // coixins bombats
  };
  /* bany de les cases (3,7 × 1,7 m; x sense desplaçar): dutxa d'obra de paret a paret, vàter, moble de 1 m amb dues piques, rentadora i
     tovalloler. La porta és a l'envà z = 2,95 (x de −6,6 a −5,85) */
  const bathC=()=>{
    RB(-9.23,-8.35,0,0.035,3.02,4.73,AM.tile,0.012,0.006); D(-8.90,-8.68,0.035,0.039,3.84,3.90,AM.frame);   // plat de 88 × 170 cm i desguàs
    D(-8.362,-8.35,0.035,2.0,3.75,4.73,AM.glass); D(-8.368,-8.344,2.0,2.018,3.75,4.73,AM.liftDoor); D(-8.368,-8.344,0.035,2.0,3.735,3.75,AM.liftDoor);   // mampara
    D(-8.81,-8.79,0.95,2.08,4.715,4.735,AM.liftDoor); D(-8.81,-8.79,2.06,2.08,4.40,4.735,AM.liftDoor); C(-8.92,-8.68,2.04,2.06,4.28,4.52,AM.liftDoor,1,18);   // columna i ruixador
    D(-8.90,-8.70,1.02,1.07,4.67,4.735,AM.liftDoor);
    C(-8.10,-7.74,0,0.38,4.14,4.58,AM.wallIn,1.2); C(-8.11,-7.73,0.38,0.415,4.10,4.58,AM.wallIn);           // vàter
    RB(-8.12,-7.72,0.41,0.80,4.54,4.73,AM.wallIn,0.015,0.008); C(-7.94,-7.90,0.80,0.808,4.61,4.65,AM.liftDoor,1,10);
    RB(-7.45,-6.45,0.28,0.78,4.28,4.73,AM.shelf,0.01,0.005); D(-7.43,-6.47,0.525,0.533,4.272,4.28,AM.frame); D(-6.954,-6.946,0.30,0.76,4.272,4.28,AM.frame);
    RB(-7.47,-6.43,0.78,0.83,4.26,4.73,AM.wallIn,0.012,0.006);
    for(const x of [-7.2,-6.7]){
      C(x-0.17,x+0.17,0.83,0.838,4.34,4.60,AM.tile,1,22); C(x-0.014,x+0.014,0.83,0.98,4.65,4.678,AM.liftDoor,1,8); D(x-0.01,x+0.01,0.955,0.975,4.54,4.67,AM.liftDoor);
      for(const y of [0.42,0.66]) D(x-0.07,x+0.07,y,y+0.014,4.258,4.272,AM.liftDoor); }
    D(-7.42,-6.48,1.02,1.72,4.725,4.735,AM.frame); D(-7.40,-6.50,1.04,1.70,4.717,4.725,AM.glassRail);           // mirall
    RB(-6.24,-5.64,0.01,0.85,4.13,4.73,AM.wallIn,0.012,0.006); D(-6.22,-5.66,0.72,0.728,4.122,4.13,AM.frame);     // rentadora (60 × 60 × 85 cm)
    for(const [r,z,m] of [[0.17,4.112,AM.liftDoor],[0.135,4.104,AM.frame]]){ const c=UXZ(u,-5.94,z), e=UXZ(u,-5.94,z+1), g=new THREE.CylinderGeometry(r,r,0.02,28); g.rotateX(Math.PI/2); g.rotateY(Math.atan2(e.x-c.x,e.z-c.z)); g.translate(c.x,y2+0.42,c.z); aGeo(g,m,o); }
    for(let i=0;i<7;i++) D(-7.75,-7.25,0.75+i*0.14,0.775+i*0.14,3.035,3.055,AM.liftDoor);                          // tovalloler
    for(const x of [-7.76,-7.26]) D(x,x+0.02,0.70,1.65,3.01,3.055,AM.liftDoor);
    RB(-7.4,-6.5,0,0.015,3.45,4.0,AM.furn3,0.02,0.005);                                                          // catifa
  };
  /* armari de dues portes: front a z1 (face 'z', al llarg de x), a x1 (face 'x', al llarg de z) o a x0 (face '-x'); s: sentit del front en z */
  let nArm=0;
  const roba=(put,box,cyl,a,b,D,i)=>{                                                       // barra amb roba penjada, prestatge i calaixos
    const col=[AM.furn2,AM.furn3,AM.car2,AM.furn2b,AM.frame,AM.tile,AM.car1], n=Math.floor((b-a-0.06)/0.075);
    put(box(a,b,1.74,1.758,-D+0.012,-0.03),AM.shelf); put(box(a,b,1.66,1.68,-D/2-0.01,-D/2+0.01),AM.liftDoor);
    for(let k=0;k<n;k++){ if((k*5+i*3)%7===6) continue; const x=a+0.05+k*0.075, h=0.62+0.13*((k*3+i)%4); put(box(x-0.018,x+0.018,1.63-h,1.63,-D/2-0.21,-D/2+0.20),col[(k*3+i*2)%7]); put(box(x-0.003,x+0.003,1.62,1.69,-D/2-0.004,-D/2+0.004),AM.liftDoor); }
    put(box(a,b,0.06,0.46,-D+0.012,-0.05),AM.shelf); for(const y of [0.255,0.45]) put(box(a+0.01,b-0.01,y-0.004,y,-0.05,-0.047),AM.frame); for(const y of [0.16,0.355]) put(box((a+b)/2-0.06,(a+b)/2+0.06,y,y+0.012,-0.05,-0.034),AM.liftDoor);
    put(box(a+0.05,a+0.05+(b-a)*0.45,1.758,1.94,-D+0.05,-0.10),AM.furn2b); put(box(b-0.05-(b-a)*0.32,b-0.05,1.758,1.90,-D+0.08,-0.14),AM.tile); };
  const wardrobe=(x0,x1,z0,z1,face,s=1)=>{
    const X=face!=='z', W=X?z1-z0:x1-x0, D=X?x1-x0:z1-z0, xf=face==='-x'?x0:face==='x'?x1:(x0+x1)/2, zf=X?(z0+z1)/2:s>0?z1:z0;
    armari(u,xf+q,zf+qz,face==='-x'?[-1,0]:X?[1,0]:[0,s],W,D,0,2.1,2*Math.max(1,Math.round(W/0.9)),o,{id:'d'+(++nArm),name:"porta de l'armari",m:AM.shelf,hy:1.05,inside:roba});
  };
  // SALA: sofà de tres places (respatller cap a +z) davant de la TV, amb coixins arrodonits i potes còniques
  legs(-7.56,-6.04,1.04,1.96,0.11,AM.frame,0.034,1.35);
  RB(-7.6,-6.0,0.11,0.35,1.0,2.0,AM.furn2,0.03,0.018);
  RB(-7.6,-6.0,0.34,0.84,1.76,2.0,AM.furn2,0.045,0.028);                                   // respatller
  RB(-7.6,-7.41,0.34,0.63,1.0,1.82,AM.furn2,0.04,0.025); RB(-6.19,-6.0,0.34,0.63,1.0,1.82,AM.furn2,0.04,0.025);   // reposabraços
  for(let i=0;i<3;i++){ const a=-7.41+i*0.406, b=a+0.398;
    RB(a,b,0.34,0.49,1.01,1.76,AM.furn2b,0.045,0.03);                                     // 3 coixins de seient
    RB(a,b,0.49,0.82,1.60,1.78,AM.furn2b,0.05,0.032); }                                   // 3 coixins de respatller
  E(-7.38,-7.16,0.48,0.70,1.42,1.62,AM.wallIn);                                           // coixí decoratiu
  /* coixí amb forma de gos (60 cm de llarg, models/coixi_gos.glb) recolzat al sofà mirant cap a la sala */
  if(MODELS.coixiGos?.scene){
    let src=null; MODELS.coixiGos.scene.traverse(n=>{ if(!src && n.isMesh) src=n; });
    if(src){
      if(!AM.coixiGos){
        if(src.material.map && renderer) src.material.map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
        AM.coixiGos=new THREE.MeshStandardMaterial({color:0xffffff, map:src.material.map||null, roughness:0.9, metalness:0});
        AM.list.push(AM.coixiGos);
      }
      const p0=UXZ(u,-6.56+q,1.38+qz), pF=UXZ(u,-6.56+q,1.28+qz), pC=UXZ(u,-6.80+q,1.38+qz);
      const fwd=pF.clone().sub(p0).normalize(), right=new THREE.Vector3().crossVectors(UP,fwd).normalize();
      const flip=right.dot(pC.clone().sub(p0))<0 ? Math.PI : 0;
      const M=new THREE.Matrix4().makeBasis(right,UP,fwd).setPosition(p0.x,y2+0.48,p0.z);
      M.multiply(new THREE.Matrix4().makeRotationY(flip+(flip?-0.16:0.16))).multiply(new THREE.Matrix4().makeRotationX(flip?0.20:-0.20));
      const m=new THREE.Mesh(src.geometry, AM.coixiGos);
      m.matrixAutoUpdate=false; m.matrix.copy(M); m.matrixWorldNeedsUpdate=true;
      addArch(m, o);
    }
  } else E(-6.44,-6.22,0.48,0.70,1.42,1.62,AM.wallIn);
  /* moble TV: sobre bisellat, portes laterals, forat central amb prestatge i potes fines */
  legs(-7.56,-6.64,-1.47,-1.18,0.09,AM.frame,0.028,1.3);
  RB(-7.6,-6.6,0.09,0.43,-1.5,-1.16,AM.furn,0.01,0.005);
  RB(-7.61,-6.59,0.425,0.45,-1.51,-1.14,AM.furn,0.012,0.006);                             // sobre
  D(-7.28,-6.92,0.12,0.40,-1.47,-1.155,AM.frame); D(-7.28,-6.92,0.25,0.27,-1.46,-1.16,AM.furn);   // forat central + prestatge
  for(const x of [-7.44,-6.76]){ D(x-0.14,x+0.14,0.12,0.40,-1.162,-1.150,AM.furn); D(x-0.045,x+0.045,0.355,0.37,-1.15,-1.132,AM.liftDoor); }
  /* prestatge de l'ONT/encaminador amb esquadres metàl·liques */
  RB(-6.35,-5.65,0.935,0.97,-1.70,-1.45,AM.furn,0.008,0.004);                              // ranura de 5 cm darrere, per als latiguillos
  for(const x of [-6.13,-5.70]){ D(x-0.012,x+0.012,0.83,0.935,-1.75,-1.73,AM.frame); D(x-0.012,x+0.012,0.915,0.935,-1.75,-1.55,AM.frame); }
  /* tauleta de centre amb prestatge inferior */
  table(-7.35,-6.75,0.1,0.6,0.4,AM.furn,AM.frame); RB(-7.31,-6.79,0.14,0.165,0.14,0.56,AM.furn,0.01,0.005);
  q=HAB.kx-HAB.db; qz=0;
  /* CUINA: taulell bisellat i tres mòduls que coincideixen amb les juntes: aigüera de dues portes (−7,7 a −6,45), forn amb la placa i la
     campana a sobre (−6,45 a −5,85) i rentaplats integrat (−5,85 a −5,25); després, la nevera */
  F(-7.7,-5.25,0,0.1,-4.7,-4.22,AM.frame); D(-6.45,-5.85,0.1,0.86,-4.7,-4.17,AM.wallIn); RB(-7.72,-5.23,0.86,0.9,-4.72,-4.12,AM.stair,0.01,0.005);
  const vaixella=(y0,y1)=>(put,box,cyl,a,b,D)=>{                                            // prestatge amb plats, gots i bols
    const ym=(y0+y1)/2, c=(a+b)/2; put(box(a,b,ym-0.008,ym+0.008,-D+0.012,-0.03),AM.wallIn);
    for(let k=0;k<6;k++) put(cyl(0.075,0.115,a+0.16,y0+0.018+k*0.016,y0+0.032+k*0.016,-D/2,20),k%3===2?AM.furn2b:AM.wallIn);
    for(let k=0;k<4;k++) for(const z of [-D/2-0.05,-D/2+0.05]) put(cyl(0.028,0.034,c+0.06+k*0.08,ym+0.008,ym+0.12,z),k%2?AM.tile:AM.furn2b);
    for(let k=0;k<3;k++) put(cyl(0.045,0.075,a+0.13,ym+0.008+k*0.03,ym+0.06+k*0.03,-D/2,18),AM.facade2); for(let k=0;k<3;k++) put(cyl(0.035,0.035,c+0.08+k*0.10,y0+0.018,y0+0.16,-D/2),[AM.furn,AM.furn3,AM.car2][k]); };
  D(-6.454,-6.446,0.12,0.84,-4.172,-4.164,AM.frame);
  armari(u,-7.075+q,-4.17,[0,1],1.25,0.53,0.1,0.86,2,o,{id:'pica',name:"porta de l'armari de l'aigüera",m:AM.wallIn,hy:0.74,hor:true,inside:(put,box,cyl,a,b,D)=>{   // sifó, galleda i productes de neteja
    const c=(a+b)/2; put(cyl(0.022,0.022,c,0.55,0.80,-0.27),AM.wallIn); put(cyl(0.045,0.045,c,0.45,0.56,-0.27),AM.wallIn); put(box(c-0.015,c+0.015,0.49,0.52,-D+0.02,-0.27),AM.wallIn);
    put(box(a+0.05,a+0.37,0.118,0.50,-0.45,-0.10),AM.frame); for(let k=0;k<5;k++){ const x=c+0.16+k*0.085, h=0.20+0.05*(k*2%3), m=[AM.car1,AM.furn3,AM.car2,AM.wallIn,AM.awning][k]; put(cyl(0.034,0.030,x,0.118,0.118+h,-0.22-0.08*(k%2)),m); put(cyl(0.012,0.012,x,0.118+h,0.15+h,-0.22-0.08*(k%2)),AM.frame); } }});
  buildDishwasher(u,-5.55+q,-4.17,y2,o);
  /* forn integrat sota la placa de cocció */
  D(-6.446,-5.854,0.20,0.78,-4.172,-4.158,AM.frame); D(-6.40,-5.90,0.30,0.62,-4.16,-4.152,AM.car4);
  D(-6.39,-5.91,0.65,0.67,-4.158,-4.132,AM.liftDoor);                                     // tirador del forn
  for(const kx of [-6.33,-6.15,-5.97]) C(kx-0.018,kx+0.018,0.71,0.745,-4.16,-4.142,AM.liftDoor,1,10);
  D(-7.325,-6.825,0.9,0.906,-4.62,-4.25,AM.liftDoor); D(-7.285,-6.865,0.906,0.908,-4.58,-4.29,AM.frame);   // aigüera
  C(-7.095,-7.055,0.9,1.14,-4.68,-4.64,AM.liftDoor,1,10); D(-7.085,-7.065,1.12,1.14,-4.66,-4.48,AM.liftDoor);   // aixeta
  RB(-6.45,-5.85,0.9,0.912,-4.65,-4.2,AM.frame,0.006,0.003);                              // placa de cocció
  for(const x of [-6.3,-6.0]) for(const z of [-4.3,-4.55]){ C(x-0.08,x+0.08,0.912,0.915,z-0.08,z+0.08,AM.car4,1,16); C(x-0.05,x+0.05,0.915,0.917,z-0.05,z+0.05,AM.frame,1,12); }
  RB(-6.5,-5.8,1.55,1.68,-4.7,-4.25,AM.liftDoor,0.01,0.005); F(-6.25,-6.05,1.68,2.78,-4.7,-4.52,AM.liftDoor);   // campana
  armari(u,-7.125+q,-4.38,[0,1],1.15,0.32,1.45,2.15,2,o,{id:'alt',name:"porta de l'armari alt de la cuina",m:AM.wallIn,hy:1.49,hor:true,inside:vaixella(1.45,2.15)});   // mobles alts
  RB(-5.2,-4.55,1.81,1.85,-4.7,-4.15,AM.liftDoor,0.01,0.004);                             // nevera practicable (sostre)
  D(-5.2,-4.55,0,0.05,-4.7,-4.15,AM.liftDoor); D(-5.2,-4.55,0.05,1.81,-4.7,-4.65,AM.liftDoor);   // base i fons
  D(-5.2,-5.16,0.05,1.81,-4.65,-4.15,AM.liftDoor); D(-4.59,-4.55,0.05,1.81,-4.65,-4.15,AM.liftDoor);   // laterals
  D(-5.16,-4.59,0.05,0.06,-4.65,-4.15,AM.wallIn); D(-5.16,-4.59,1.80,1.81,-4.65,-4.15,AM.wallIn);      // revestiment blanc interior
  D(-5.16,-4.59,0.06,1.80,-4.65,-4.64,AM.wallIn); D(-5.16,-5.15,0.06,1.80,-4.64,-4.15,AM.wallIn); D(-4.60,-4.59,0.06,1.80,-4.64,-4.15,AM.wallIn);
  D(-5.05,-4.70,1.792,1.80,-4.52,-4.34,AM.fridgeLight);                                   // llum interior LED
  for(const sy of [0.34,0.63,0.92,1.21,1.50]){                                            // 5 prestatges de vidre
    D(-5.15,-4.60,sy-0.008,sy,-4.64,-4.25,AM.glass); D(-5.15,-4.60,sy-0.012,sy+0.002,-4.255,-4.242,AM.wallIn);
  }
  buildFridgeCansAndDoor(u, y2, o);
  if(cases){ q=0; bathC(); }
  // DORMITORI 1: llit doble, tauleta de nit detallada, calaixera i escriptori de l'ordinador amb estructura metàl·lica i calaix
  q=cases?-HAB.dw:-6.85; bed(-4.35,-2.45,2.95,4.35,'x0');
  nightstand(-4.35,-3.95,2.5,2.9,'+x'); lamp(-4.15,2.7,0.455);
  q=0; if(cases) wardrobe(-3.42,-2.24,4.12,4.73,'z',-1); else wardrobe(-8.40,-7.81,3.05,4.70,'-x');
  q=HAB.px;
  /* escriptori de l'ordinador: sobre bisellat, bastidor metàl·lic fosc, potes fines i calaix esquerre (lliure a la dreta per a la torre) */
  RB(-3.3,-2.3,0.688,0.72,2.05,2.50,AM.furn,0.015,0.006);
  D(-3.26,-2.34,0.66,0.688,2.08,2.47,AM.frame);                                           // bastidor sota el taulell
  legs(-3.27,-2.33,2.08,2.47,0.688,AM.frame,0.030,1.15);                                  // potes metàl·liques
  D(-3.26,-2.34,0.16,0.185,2.085,2.11,AM.frame);                                          // travesser posterior
  RB(-3.24,-2.80,0.55,0.66,2.10,2.46,AM.furn,0.008,0.004);                                // calaix sota el costat esquerre
  D(-3.08,-2.96,0.60,0.614,2.46,2.478,AM.liftDoor);                                       // tirador del calaix
  /* tamboret/seient compacte semientrat a l'esquerra de l'escriptori (no tapa la torre del PC) */
  C(-3.12,-2.84,0.41,0.455,2.34,2.60,AM.furn2,0.95,16);
  C(-2.995,-2.965,0.06,0.41,2.455,2.485,AM.frame,1,10);
  C(-3.14,-2.82,0.02,0.06,2.32,2.62,AM.frame,0.45,14);
  q=0;
  if(cases){                                                                              // DORMITORI 2: llit (capçal a l'envà del dormitori 1), armari i escriptori a banda i banda de la porta
    bed(-3.55,-2.25,-0.35,1.55,'z1');
    nightstand(-4.05,-3.65,1.1,1.5,'-z'); lamp(-3.85,1.3,0.455);
    wardrobe(-5.44,-4.84,-2.12,-0.78,'x');
    table(-5.43,-4.88,0.48,1.50,0.74,AM.furn,AM.frame); chair(-4.72,0.99,1,0,AM.furn2);
    RB(-5.43,-5.22,1.25,1.27,0.55,1.45,AM.shelf,0.006,0.003);                               // prestatge
    RB(-3.0,-2.3,0,0.018,-3.3,-2.6,AM.furn3,0.02,0.006);                                    // estora del rebedor
    return;
  }
  /* ---------- plantes tipus de l'edifici (js/coaxial.js: distEdifici) ---------- */
  const n=u.nd, tall=(x0,x1,z0,z1)=>{                                                      // bany: dutxa [x0, x1] de paret a paret; z1: cara de l'envà del fons
    RB(x0,x1,0,0.04,z0,z1,AM.wallIn,0.012,0.006); C((x0+x1)/2-0.03,(x0+x1)/2+0.03,0.04,0.044,(z0+z1)/2-0.03,(z0+z1)/2+0.03,AM.frame,1,12);
    D(x0-0.006,x0+0.006,0.04,1.95,z0+0.55,z1,AM.glass); D(x0-0.012,x0+0.012,1.95,1.965,z0+0.55,z1,AM.liftDoor);
    D(x1-0.03,x1-0.01,0.95,2.05,(z0+z1)/2-0.01,(z0+z1)/2+0.01,AM.liftDoor); D(x1-0.22,x1-0.01,2.03,2.05,(z0+z1)/2-0.01,(z0+z1)/2+0.01,AM.liftDoor);
    C(x1-0.30,x1-0.12,2.01,2.03,(z0+z1)/2-0.09,(z0+z1)/2+0.09,AM.liftDoor,1,16); D(x1-0.05,x1-0.008,1.0,1.08,(z0+z1)/2-0.07,(z0+z1)/2+0.07,AM.liftDoor); };
  const wc=(cx,z1)=>{ C(cx-0.15,cx+0.15,0,0.38,z1-0.52,z1-0.12,AM.wallIn,1.25); C(cx-0.17,cx+0.17,0.38,0.415,z1-0.55,z1-0.12,AM.wallIn);
    RB(cx-0.18,cx+0.18,0.41,0.8,z1-0.17,z1-0.01,AM.wallIn,0.015,0.008); C(cx-0.02,cx+0.02,0.8,0.808,z1-0.11,z1-0.07,AM.liftDoor,1,10); };
  const basin=(x0,x1,z1)=>{ const c=(x0+x1)/2; RB(x0,x1,0.16,0.78,z1-0.34,z1-0.005,AM.shelf,0.01,0.005); D(x0+0.02,x1-0.02,0.50,0.51,z1-0.345,z1-0.34,AM.frame);
    for(const y of [0.34,0.66]) D(c-0.07,c+0.07,y,y+0.014,z1-0.355,z1-0.34,AM.liftDoor);
    RB(x0-0.02,x1+0.02,0.78,0.84,z1-0.36,z1-0.005,AM.wallIn,0.012,0.006); C(c-0.14,c+0.14,0.84,0.846,z1-0.30,z1-0.08,AM.tile,1,20);
    C(c-0.015,c+0.015,0.84,1.0,z1-0.06,z1-0.03,AM.liftDoor,1,8); D(c-0.01,c+0.01,0.97,0.99,z1-0.14,z1-0.04,AM.liftDoor);
    D(x0,x1,0.99,1.58,z1-0.012,z1-0.004,AM.frame); D(x0+0.01,x1-0.01,1.0,1.57,z1-0.016,z1-0.012,AM.glassRail); };
  tall(-6.12,-5.27,-1.03,0.18); wc(-6.50,0.20); basin(-7.42,-6.82,0.20);                                       // bany 1
  tall(-5.97,-5.27,0.32,1.53); wc(-6.18,1.55); basin(-6.82,-6.42,1.55);                                          // bany 2
  const washer=(cx,z0)=>{ RB(cx-0.3,cx+0.3,0.01,0.85,z0,z0+0.6,AM.wallIn,0.012,0.006); D(cx-0.28,cx+0.28,0.72,0.728,z0+0.6,z0+0.608,AM.frame); D(cx-0.17,cx+0.17,0.25,0.59,z0+0.6,z0+0.61,AM.car4); };
  const single=(sx,sz)=>{ bed(sx,sx+1.9,sz,sz+0.9,'x0'); };
  if(n>2){                                                                                  // dormitori del mig (F): llit individual sota la finestra, tauleta i armari
    bed(-6.26,-5.36,2.75,4.64,'z1'); nightstand(-6.74,-6.34,4.25,4.65,'-z'); lamp(-6.54,4.45,0.455);
    wardrobe(-7.69,-7.11,2.75,3.95,'x');
    table(-5.12,-4.42,2.95,4.05,0.75,AM.furn,AM.frame); chair(-4.16,3.17,1,0,AM.furn); chair(-4.16,3.68,1,0,AM.furn); chair(-4.77,4.32,0,1,AM.furn);   // taula de la sala, a tocar de la paret: deixa lliure la porta del balcó
  } else {                                                                                  // menjador obert a la sala
    table(-6.55,-5.05,2.75,3.6,0.76,AM.furn,AM.frame); for(const x of [-6.2,-5.4]){ chair(x,2.5,0,-1,AM.furn); chair(x,3.85,0,1,AM.furn); }
    armari(u,-7.30,3.1,[1,0],1.8,0.38,0,0.85,4,o,{id:'bufet',name:'porta del bufet',m:AM.shelf,hy:0.62,inside:vaixella(0,0.85)});        // bufet, a 75 cm de la taula
  }
  if(n===4){                                                                                // M i R individuals, i safareig al fons del passadís
    single(-11.19,0.62); nightstand(-11.19,-10.79,0.14,0.54,'+x'); lamp(-10.99,0.34,0.455); wardrobe(-9.24,-8.66,-1.02,0.35,'-x');
    single(-11.19,-4.68); nightstand(-11.19,-10.79,-3.7,-3.3,'+x'); lamp(-10.99,-3.5,0.455); wardrobe(-9.24,-8.66,-3.70,-2.86,'-x');   // l'armari, entre el llit i la porta: les seves portes no toquen el llit
    q=0; RB(-11.22,-10.62,0.01,0.85,-1.76,-1.16,AM.wallIn,0.012,0.006); D(-10.62,-10.612,0.72,0.728,-1.74,-1.18,AM.frame); D(-10.62,-10.61,0.25,0.59,-1.63,-1.29,AM.car4);   // rentadora al fons, de cara a la porta
    RB(-11.2,-9.95,0.86,0.9,-2.09,-1.80,AM.stair,0.01,0.005); D(-11.18,-9.97,0,0.86,-2.08,-1.82,AM.wallIn);   // moble estret
  } else {
    bed(-11.19,-9.29,0.12,1.47,'x0'); nightstand(-11.19,-10.79,-0.38,0.02,'+x'); lamp(-10.99,-0.18,0.455); wardrobe(-9.24,-8.66,-1.95,-0.25,'-x');
    table(-10.55,-9.35,-3.8,-3.0,0.75,AM.furn,AM.frame); for(const x of [-10.2,-9.7]){ chair(x,-4.02,0,-1,AM.furn2); chair(x,-2.78,0,1,AM.furn2); }   // office de la cuina
    washer(-8.9,-4.72);
  }
  RB(-3.3,-2.4,0,0.018,-3.3,-2.6,AM.furn3,0.02,0.006);                                    // estora del rebedor
  C(-4.98,-4.92,0,1.65,-4.27,-4.21,AM.shelf,0.8,10); C(-5.08,-4.82,0,0.03,-4.37,-4.11,AM.frame,0.9,14);         // penjador
  if(u.id==='2A'){
    /* planta amb test cònic i fulles escalonades */
    q=5.15; qz=1.95; C(-7.68,-7.38,0,0.34,2.3,2.6,AM.facade2,1.22,16); C(-7.70,-7.36,0.32,0.36,2.28,2.62,AM.facade2,1.02,16);
    C(-7.66,-7.40,0.32,0.35,2.32,2.58,AM.frame,1,12);
    for(const [dx,dz,y0,y1,rx,rz] of [[0,0,0.36,1.18,0.16,0.16],[-0.11,0.08,0.34,0.92,0.15,0.12],[0.10,-0.09,0.35,0.96,0.14,0.14],[0.08,0.11,0.36,0.85,0.13,0.13],[-0.09,-0.10,0.36,0.88,0.13,0.14]])
      E(-7.53+dx-rx,-7.53+dx+rx,y0,y1,2.45+dz-rz,2.45+dz+rz,AM.furn3);
    q=qz=0;
    RB(-4.95,-3.45,0,0.018,0.0,2.4,AM.awning,0.03,0.006);                                 // catifa
    C(-7.2,-6.6,0.7,0.73,5.4,6.0,AM.furn,1,24); C(-6.925,-6.875,0.04,0.7,5.675,5.725,AM.frame,1,12); C(-7.08,-6.72,0,0.04,5.52,5.88,AM.frame,0.7,16);   // taula rodona del balcó
    chair(-7.35,5.7,-1,0,AM.furn); chair(-6.25,5.7,1,0,AM.furn);
  }
}

/* ===================================================================
   REFERÈNCIES (mode «Només ICT» i etiquetes de zones)
   =================================================================== */
function buildRefs(){
  for(let f=-1; f<=ROOF; f++){
    const y = yb(f); const bas=f===-1;
    const Bs=BLD.bas, w=bas?Bs.x1-Bs.x0:BLD.x1-BLD.x0, d=bas?27:20, cx=bas?(Bs.x0+Bs.x1)/2:0, cz=bas?-8.5:-5;
    const g=new THREE.EdgesGeometry(new THREE.BoxGeometry(w,0.01,d)); const l=new THREE.LineSegments(g,AM.ref); l.position.set(cx,y,cz);
    l.userData={kind:'ref', floor:f}; scene.add(l); G.refs.push(l);
    G.refLabels.push({text: FLOORNAME(f), pos:V(BLD.x0-0.6,y+0.3,4.6), floor:f, cls:'ref'});
  }
  for(const u of UNITS) G.refLabels.push({text:`${unitTitle(u)} · ${u.nd} dormitoris`, pos:V(mx(u,-6.7),yb(u.f)+2.4,mz(u,4.2)), floor:u.f, unit:u.id, cls:'ref', unitLbl:true});
  for(const u of UNITS) for(const [t,x,z] of distOf(u).rooms) G.refLabels.push({text:t,pos:V(mx(u,x),yb(u.f)+1.25,mz(u,z)),floor:u.f,unit:u.id,cls:'room'});
  const Z=(t,x,y,z,f)=>G.refLabels.push({text:t,pos:V(x,y,z),floor:f,cls:'zone'});
  for(const f of FLOORS){ const y=yb(f); for(const s of TERR) Z('Terrassa comunitària',mx({s},-6.7),y+1.3,mz({s},0),f); Z('Distribuïdor',0,y+1.2,-2.2,f); Z('Escala',-1.4,y+1.6,2.4,f); Z('Ascensor',1.15,y+2.4,3.7,f); Z('Patinet d\'instal·lacions',0.8,y+2.95,-5.0,f); Z('Pati de llums',0,y+0.8,-11.5,f); }
  Z('Vestíbul d\'entrada',3.6,1.4,1.5,0); for(const l of LOCS) Z(l.name,(l.r[0]+l.r[1])/2,1.7,l.r[3]-2.6,0); Z('Oficines',-6.7,1.6,-10.5,0); Z('Local de serveis',7,1.4,-8.5,0); Z('Passadís posterior',-1.2,1.3,-10,0); Z('Escala',-1.4,1.6,2.4,0); Z('Ascensor',1.15,2.4,3.7,0);
  Z('Aparcament (18 places)',0,-1.4,-14.5,-1); Z('Rampa d\'accés de vehicles',13.7,-1.0,-4,-1); Z('Vestíbul d\'independència',0,-1.6,-0.8,-1); Z('Trasters',-6.7,-1.4,1.5,-1); Z('Trasters',6.7,-1.4,1.5,-1); Z('Escala',-1.4,-1.4,2.4,-1); Z('Ascensor',1.15,-0.6,3.7,-1);
  Z('Caseta d\'escala',-0.9,17.0+DYR,2.2,ROOF); Z('Pati de llums',0,15.6+DYR,-11.5,ROOF);
}

/* =====================================================================
   RITS DETALLAT: recinte d'obra, tubs corrugats, capçaleres i serveis
   Escala: recinte, equips, connectors i cables a escala real (mides dels catàlegs del fabricant)
   ===================================================================== */
let SCOPE=null;                       // meshes de la variant de capçalera en construcció
const VAR={meshes:[], keys:[], extra:[]};
const RI={x0:-0.34, x1:3.34, z0:-4.73, z1:-2.48, y0:15.02, y1:17.6};
/* posició del RITS a l'escena. A l'edifici és la identitat; el model de cases construeix el RITS (i les antenes) dins del
   grup RITS_ROOT i hi copia la matriu. ritsW(v): punt en coordenades del RITS → escena. */
const RITSM=new THREE.Matrix4(), RITSI=new THREE.Matrix4();
let RITS_ROOT=null;
const ritsW = v => v.applyMatrix4(RITSM);
const ZP=-4.715;                      // cara frontal de la placa de muntatge
const RFN={capt:0xA8742A, dist:0x2F6FDE, ac:0xD32F2F, dc:0xEF8A00, pe:0x2E9B3F, tube:0x7A8794, eq:0x455A64};
const RM={};                          // paràmetres de materials físics
const RG={sprites:[], halos:[], spot:null, fill:null, lumGlow:[]};

function canvasTex(w,h,draw,srgb=true){ const c=document.createElement('canvas'); c.width=w; c.height=h; const g=c.getContext('2d'); draw(g,w,h); const t=new THREE.CanvasTexture(c); if(srgb) t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=4; return t; }
function ritsMats(){
  const gy=canvasTex(64,8,(g)=>{ for(let i=0;i<4;i++){ g.fillStyle=i%2?'#E8C71A':'#2E9B3F'; g.beginPath(); g.moveTo(i*16,0); g.lineTo(i*16+16,0); g.lineTo(i*16+12,8); g.lineTo(i*16-4,8); g.fill(); } g.fillStyle='#2E9B3F'; g.beginPath(); g.moveTo(60,8); g.lineTo(64,8); g.lineTo(64,0); g.fill(); });
  gy.wrapS=gy.wrapT=THREE.RepeatWrapping; gy.repeat.set(4,1);
  Object.assign(RM,{
    plaster:surfaceFinish('plaster'), floor:surfaceFinish('tile'),
    paint:{roughness:0.5, metalness:0.1}, steel:{roughness:0.4, metalness:0.65},
    galv:{roughness:0.46, metalness:0.6}, zamak:{roughness:0.4, metalness:0.62}, zamakDark:{roughness:0.5, metalness:0.45},
    nickel:{roughness:0.24, metalness:0.85}, copper:{roughness:0.3, metalness:0.85},
    pvc:{roughness:0.55, metalness:0}, pe:{roughness:0.4, metalness:0}, plastic:{roughness:0.6, metalness:0}, rubber:{roughness:0.8, metalness:0},
    corr:{roughness:0.48, metalness:0, side:THREE.DoubleSide}, gy:{roughness:0.5, metalness:0, map:gy}, concrete:surfaceFinish('concrete')
  });
}
/* ---------- aparellatge modular de carril DIN (quadres elèctrics) ----------
   Magnetotèrmic 1P+N i diferencial 2P de 2 mòduls (36 mm), 85 mm d'alt, perfil esglaonat: cos de 44 mm des del carril
   amb els borns a dalt i a baix, i frontal elevat fins a 70 mm amb la maneta. Muntat a la paret dreta del RITS
   (carril a x = 3,31, frontal cap a −x). Cada aparell és una sola malla amb colors per vèrtex + la serigrafia. */
const DINW=0.036;
function dinDevice(el,kind,zc,yc,o={}){
  const Mw=new THREE.Matrix4().makeBasis(V(0,0,1),V(0,1,0),V(-1,0,0)).setPosition(3.31,yc,zc);   // local: x dreta, y amunt, z enfora
  const parts=[], T=(x,y,z)=>Mw.clone().multiply(new THREE.Matrix4().makeTranslation(x,y,z)), RX=new THREE.Matrix4().makeRotationX(Math.PI/2);
  const box=(w,h,d,x,y,z,c)=>parts.push([new THREE.BoxGeometry(w,h,d),T(x,y,z),c]);
  const rr=(w,h,d,r,b,x,y,z,c)=>parts.push([rrectGeo(w,h,d,r,b),T(x,y,z),c]);
  const cyl=(r,h,x,y,z,c,seg=20)=>parts.push([new THREE.CylinderGeometry(r,r,h,seg),T(x,y,z).multiply(RX),c]);
  const W=DINW-0.0008, BODY=0xF1F1EE, FRONT=0xF7F7F5, DARK=0x33363A, MET=0xB8BCC0, HAND=0x2A2C2F, SLOT=0xC4C8CC, LEV=0xFBFBF9;
  rr(W,0.085,0.044,0.002,0.0006,0,0,0.022,BODY);                                                // cos
  const ty = kind==='rcd' ? 0.0345 : 0.0335;
  for(const px of [-0.0088,0.0088]) for(const py of [ty,-ty]){                                  // borns: obertura, cargol i ranura en creu
    cyl(0.0052,0.001,px,py,0.0441,DARK); cyl(0.0038,0.0012,px,py,0.0446,MET);
    box(0.0056,0.0009,0.0004,px,py,0.0454,0x55595D); box(0.0009,0.0056,0.0004,px,py,0.0454,0x55595D); }
  let lbl;
  if(kind==='rcd'){                                                                              // diferencial: frontal més alt
    rr(W,0.054,0.026,0.003,0.0012,0,-0.001,0.057,FRONT);
    box(0.007,0.0055,0.002,-0.0085,-0.0035,0.0705,0xD5D8DB);                                     // polsador de prova «T»
    box(0.007,0.0018,0.0006,0.0075,-0.0035,0.0703,0xC62828);                                     // finestreta indicadora
    box(0.018,0.016,0.0006,0,-0.018,0.0703,SLOT);                                                 // allotjament de la maneta
    box(0.012,0.010,0.006,0,-0.0145,0.0730,LEV); box(0.013,0.003,0.0068,0,-0.0105,0.0738,HAND);   // maneta (ON, amunt) amb el capçal negre
    lbl={w:W-0.004,h:0.016,y:0.012,t:['ID 40 A','30 mA · AC'],fs:[44,36]};
  } else {                                                                                       // magnetotèrmic
    rr(W,0.046,0.026,0.003,0.0012,0,0,0.057,FRONT);
    box(W-0.006,0.020,0.0006,0,-0.009,0.0703,SLOT);                                              // allotjament de les palanques
    for(const px of [-0.0082,0.0082]) box(0.0105,0.010,0.006,px,-0.0055,0.0730,LEV);            // palanques (ON, amunt)
    box(W-0.007,0.003,0.0068,0,-0.0010,0.0738,HAND);                                              // barra d'unió negra
    lbl={w:W-0.004,h:0.0135,y:0.0135,t:[o.curve||'C16','1P+N  230 V'],fs:[48,30]};
  }
  const m=rMesh(el,mergeParts(parts),0xFFFFFF,{roughness:0.5,metalness:0,vertexColors:true},{cast:true}); G.pick.push(m);
  const at=(x,y,z)=>V(x,y,z).applyMatrix4(Mw), N=V(-1,0,0);
  rPlane(el,lbl.w,lbl.h,at(0,lbl.y,0.07005),N,textTex(lbl.t,{w:256,h:Math.round(256*lbl.h/lbl.w),fs:lbl.fs,bold:[true,false],bg:'#F7F7F5',fg:'#263238'}));
  rPlane(el,lbl.w,0.0012,at(0,lbl.y-lbl.h/2-0.0012,0.07005),N,textTex([''],{w:16,h:4,bg:'#3DCD58'}));   // franja verda
  for(const py of [ty,-ty]) rPlane(el,0.0035,0.0045,at(-0.0158,py,0.04405),N,textTex(['N'],{w:32,h:40,size:34,bold:[true],bg:'#F1F1EE',fg:'#1565C0'}));   // marca de neutre
}
/* ---------- primitives ---------- */
function rMesh(el, geo, color, mat, o={}){ return ictMesh(geo, color, el, Object.assign({std:RM[mat]||mat, rits:true}, o)); }
function rBox(el,x0,x1,y0,y1,z0,z1,color,mat,o={}){
  const x=(x0+x1)/2,y=(y0+y1)/2,z=(z0+z1)/2;
  const g=new THREE.BoxGeometry(Math.abs(x1-x0),Math.abs(y1-y0),Math.abs(z1-z0));
  if((RM[mat]||mat).bumpMap) surfaceUV(g,x,y,z);
  const m=rMesh(el,g,color,mat,o); m.position.set(x,y,z);
  if(o.pick) G.pick.push(m); return m;
}
const UP=new THREE.Vector3(0,1,0);
function orient(m,dir){ m.quaternion.setFromUnitVectors(UP, dir.clone().normalize()); return m; }
function rCyl(el,r,h,pos,dir,color,mat,o={}){
  const g=new THREE.CylinderGeometry(o.r2??r,r,h,o.seg||16,1,!!o.open); const m=rMesh(el,g,color,mat,o);
  m.position.copy(pos); orient(m,dir||UP); if(o.pick) G.pick.push(m); return m;
}
function rHex(el,r,h,pos,dir,color,mat,o={}){ return rCyl(el,r,h,pos,dir,color,mat,Object.assign({seg:6},o)); }
/* text en un pla (etiquetes, serigrafies) */
const _texCache={};
function textTex(lines,o={}){
  const key=JSON.stringify([lines,o]); if(_texCache[key]) return _texCache[key];
  const w=o.w||256, h=o.h||64;
  return _texCache[key]=canvasTex(w,h,(g)=>{ g.fillStyle=o.bg||'#FFFFFF'; g.fillRect(0,0,w,h);
    if(o.border){ g.strokeStyle=o.border; g.lineWidth=o.bw||4; g.strokeRect(2,2,w-4,h-4); }
    g.fillStyle=o.fg||'#1A1A1A'; g.textAlign='center'; g.textBaseline='middle';
    const n=lines.length; lines.forEach((t,i)=>{ const fs=(o.fs&&o.fs[i])||o.size||Math.floor(h/(n+0.6)); g.font=`${(o.bold&&o.bold[i])?'700':'500'} ${fs}px Arial, sans-serif`; g.fillText(t,w/2,h*(i+0.5)/n+(o.dy||0)); }); });
}
/* lookAt en coordenades del pare: Object3D.lookAt pren l'objectiu en coordenades del món i falla dins dels grups girats (RITU) */
const _LKM=new THREE.Matrix4();
function lookL(m,t){ _LKM.lookAt(t,m.position,m.up); m.quaternion.setFromRotationMatrix(_LKM); }
function rPlane(el,w,h,pos,normal,tex,o={}){
  const m=ictMesh(new THREE.PlaneGeometry(w,h),0xFFFFFF,el,Object.assign({std:{roughness:0.6,metalness:0,map:tex,side:o.double?THREE.DoubleSide:THREE.FrontSide}, rits:true},o));
  m.position.copy(pos); lookL(m,pos.clone().add(normal)); if(o.rotZ) m.rotateZ(o.rotZ); return m;
}
/* geometria de tub del RITS (mateix escombrat; R: radi de corba físic de les cantonades) */
function rTubeGeo(pts,r,radial=10,cr=0.03,R,tag,cap){ return sweepGeo(pathSamples(polyCurve(pts,cr,R,tag)),r,radial,0,Math.PI*2,null,cap); }
function halo(base, geo, color){
  const h=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color,side:THREE.BackSide,transparent:true,opacity:0.85,depthWrite:false}));
  h.userData={halo:true}; h.renderOrder=3; attachAccessory(base,h); RG.halos.push(h); if(SCOPE) SCOPE.extra.push(h); return h;
}
function boxHalo(m,color,pad=0.008){
  const p=m.geometry.parameters; const g=new THREE.BoxGeometry(p.width+2*pad,p.height+2*pad,p.depth+2*pad); return halo(m,g,color);
}
/* cable del RITS amb aspecte real (color fix) */
function rCable(key, el, pts, color, mat, o={}){
  const D=CBL.rg6, r=o.r ?? D.d/2, R=o.R ?? D.rb;
  const sample=p=>pathSamples(polyCurve(P(p),0,R,{key,rb:D.rb}));
  const duct=pts.findIndex(p=>p.T);
  let Sm;
  if(duct<0) Sm=sample(pts);
  else {
    const inside=pts[duct], last=inside.P.length-1, segments=[];
    if(duct>0) segments.push(sample([...pts.slice(0,duct),inside.P[0]]));
    segments.push(inside);
    if(duct<pts.length-1) segments.push(sample([inside.P[last],...pts.slice(duct+1)]));
    Sm={P:[],T:[],L:[]};
    for(const part of segments){ const length=Sm.L[Sm.L.length-1]??0;
      for(let i=Sm.P.length?1:0;i<part.P.length;i++){
        Sm.P.push(part.P[i]); Sm.T.push(part.T[i]); Sm.L.push(length+part.L[i]);
      }
    }
  }
  const m=ictMesh(sweepGeo(Sm,r,10,0,Math.PI*2,null,true), color, el, {std:RM[mat], cable:key, fixedColor:true, rits:true, tram:o.tram||EL[el].tram||'capt', tech:o.tech||'coax', svc:o.svc||EL[el].svc, cast:true});
  addProxy(m, sweepGeo(Sm, o.pr ?? 0.016, 5));
  if(o.halo!==false) halo(m, sweepGeo(Sm, r+0.003, 8), o.hc ?? RFN.capt);
  G.cables[key]={key, el, pts:Sm.P, mesh:m, from:o.from||null, to:o.to||null, via:o.via||null, sm:Sm, r};
  if(SCOPE) SCOPE.keys.push(key);
  return m;
}
/* Eix i marcs del corrugat. A cada arc circular el marc gira amb la tangent; als trams rectes es conserva. */
function ductFrames(path){
  const first=path.curves[0].getTangent(0);
  const ref=Math.abs(first.y)<0.9?V(0,1,0):V(1,0,0);
  let normal=ref.addScaledVector(first,-ref.dot(first)).normalize(), L=0;
  const spans=path.curves.map(c=>{
    const start=L, len=c.getLength(), N0=normal;
    const axis=c instanceof Arc3?c.a.clone().cross(c.b).normalize():null;
    const at=t=>{ const P=c.getPoint(t), T=c.getTangent(t), N=N0.clone();
      if(axis) N.applyAxisAngle(axis,t*c.ang);
      return {P,T,N,B:T.clone().cross(N)}; };
    L+=len; normal=at(1).N;
    return {start,len,steps:axis?Math.ceil(c.ang/(Math.PI/36)):1,at};
  });
  const at=s=>{ const part=spans.find(p=>s<=p.start+p.len)||spans[spans.length-1];
    return part.at(THREE.MathUtils.clamp((s-part.start)/part.len,0,1)); };
  return {spans,L,at};
}
/* El cable manté el seu lloc a la secció del tub durant tot el recorregut. */
function insidePath({ft},dn,db=0){
  const P=[],T=[],L=[];
  for(const span of ft.spans) for(let i=P.length?1:0;i<=span.steps;i++){
    const {P:p,T:t,N,B}=span.at(i/span.steps);
    P.push(p.addScaledVector(N,dn).addScaledVector(B,db)); T.push(t);
    L.push(P.length===1?0:L[L.length-1]+p.distanceTo(P[P.length-2]));
  }
  return {P,T,L};
}
/* ---------- tub corrugat: superfície amb anelles, gruix de paret i boques obertes ---------- */
function corrShell(ft, s0, s1, ri, profile, ang, half){
  const pos=[], nor=[], idx=[], radial=half?9:18;
  const ds=profile.pitch/4, ns=Math.max(1,Math.ceil((s1-s0)/ds));
  const ring=(s,rr,sign,dr)=>{ const [a0,a1]=ang(s), {P,T,N,B}=ft.at(s), base=pos.length/3;
    for(let j=0;j<=radial;j++){
      const a=a0+(a1-a0)*j/radial, d=N.clone().multiplyScalar(Math.cos(a)).addScaledVector(B,Math.sin(a));
      const p=P.clone().addScaledVector(d,rr), nn=d.multiplyScalar(sign).addScaledVector(T,-dr).normalize();
      pos.push(p.x,p.y,p.z); nor.push(nn.x,nn.y,nn.z);
    }
    return base;
  };
  const strip=(rows,inward)=>{ for(let k=0;k<rows.length-1;k++){
    const a=rows[k], b=rows[k+1];
    for(let j=0;j<radial;j++) inward ? idx.push(a+j,b+j,a+j+1,a+j+1,b+j,b+j+1) : idx.push(a+j,a+j+1,b+j,a+j+1,b+j+1,b+j);
  } };
  const outer=[], inner=[];
  for(let k=0;k<=ns;k++){ const s=s0+(s1-s0)*k/ns; outer.push(ring(s,profile.radius(s),1,profile.slope(s))); }
  // L'interior és llis: més anells als colzes, només als extrems dels trams rectes.
  inner.push(ring(s0,ri,-1,0));
  for(const {start,len,steps} of ft.spans) for(let k=1;k<=steps;k++){
    const s=start+len*k/steps;
    if(s>s0+1e-6&&s<s1-1e-6) inner.push(ring(s,ri,-1,0));
  }
  inner.push(ring(s1,ri,-1,0));
  strip(outer,false); strip(inner,true);
  if(half) for(const edge of [0,1]) for(let k=0;k<ns;k++){
    const base=pos.length/3;
    for(const s of [s0+(s1-s0)*k/ns,s0+(s1-s0)*(k+1)/ns]){
      const {P,T,N,B}=ft.at(s), a=ang(s)[edge];
      const d=N.multiplyScalar(Math.cos(a)).addScaledVector(B,Math.sin(a));
      const tn=T.clone().cross(d).multiplyScalar(edge?1:-1);
      for(const rr of [ri,profile.radius(s)]){
        const p=P.clone().addScaledVector(d,rr); pos.push(p.x,p.y,p.z); nor.push(tn.x,tn.y,tn.z);
      }
    }
    if(edge) idx.push(base,base+2,base+1,base+1,base+2,base+3);
    else idx.push(base,base+1,base+2,base+1,base+3,base+2);
  }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3)); g.setIndex(idx); return g;
}
function annulus(ft, s, r, ri, a0, a1, sign){
  const {P,T,N,B}=ft.at(s), pos=[], nor=[], idx=[], n=24;
  T.multiplyScalar(sign);
  for(let j=0;j<=n;j++){ const a=a0+(a1-a0)*j/n; const d=N.clone().multiplyScalar(Math.cos(a)).addScaledVector(B,Math.sin(a));
    for(const rr of [ri,r]){ const p=P.clone().addScaledVector(d,rr); pos.push(p.x,p.y,p.z); nor.push(T.x,T.y,T.z); } }
  for(let j=0;j<n;j++){ const b=j*2;
    if(sign>0) idx.push(b,b+1,b+2,b+1,b+3,b+2); else idx.push(b,b+2,b+1,b+1,b+2,b+3);
  }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3)); g.setIndex(idx); return g;
}
function corrTube(el, pts, r, o={}){
  pts=P(pts); const R=o.R??0.09, path=polyCurve(pts,0,R), ft=ductFrames(path), L=ft.L;
  const ri=r*0.80, pitch=o.pitch||0.016, amp=r*0.13, col=o.color??0x202225;
  const w=2*Math.PI/pitch;
  const profile={pitch,radius:s=>r-amp*0.5*(1-Math.cos(w*s)),slope:s=>-amp*0.5*w*Math.sin(w*s)};
  const full=()=>[0,Math.PI*2];
  const mk=(geo,extra)=>{ const m=rMesh(el,geo,col,'corr',Object.assign({corr:true, cast:true},extra)); G.pick.push(m); return m; };
  const cut=o.cut, cd=o.cutDir?o.cutDir.clone().normalize():V(0,0,1);
  const phi=s=>{ const {N,B}=ft.at(s); return Math.atan2(cd.dot(B),cd.dot(N)); };
  const back=s=>[phi(s)+Math.PI/2,phi(s)+Math.PI*1.5], front=s=>[phi(s)-Math.PI/2,phi(s)+Math.PI/2];
  const shell=(s0,s1,ang=full,half=false)=>corrShell(ft,s0,s1,ri,profile,ang,half);
  const aligned=s=>{ const a=phi(s)-Math.PI/2; return ()=>[a,a+Math.PI*2]; };
  const first=mk(shell(0,cut?cut[0]:L,cut?aligned(cut[0]):full));
  if(cut){
    mk(shell(cut[0],cut[1],back,true));
    mk(shell(cut[0],cut[1],front,true),{corrPiece:'openHalf'});
    mk(shell(cut[1],L,aligned(cut[1])));
    mk(annulus(ft,cut[0],profile.radius(cut[0]),ri,...front(cut[0]),1),{corrPiece:'cutEdge'});
    mk(annulus(ft,cut[1],profile.radius(cut[1]),ri,...front(cut[1]),-1),{corrPiece:'cutEdge'});
  }
  if(o.mouth0!==false) mk(annulus(ft,0,profile.radius(0),ri,...full(),-1));
  if(o.mouth1!==false) mk(annulus(ft,L,profile.radius(L),ri,...full(),1));
  halo(first,sweepGeo(pathSamples(path),r*1.28,12),RFN.tube);
  return {ft,L};
}
/* brida de subjecció d'un tub o cable a una superfície */
function clampAt(el, p, t, n, r, o={}){
  t=t.clone().normalize(); n=n.clone().normalize(); const w=o.w||0.016, d=o.stand ?? (r*1.12+0.006);
  const band=rCyl(el, r*1.12, w, p, t, 0xB9BEC4, 'galv', {open:true, seg:18}); band.material.side=THREE.DoubleSide;
  const foot=p.clone().addScaledVector(n, -d);
  const fb=rMesh(el,new THREE.BoxGeometry(0.034,0.006,0.034),0xB9BEC4,'galv'); fb.position.copy(foot.clone().addScaledVector(n,0.003)); fb.quaternion.setFromUnitVectors(UP,n);
  const sl=d-r*1.1; if(sl>0.001){ const st=rMesh(el,new THREE.BoxGeometry(0.008,sl,w),0xB9BEC4,'galv'); st.position.copy(p.clone().addScaledVector(n,-(r*1.1+sl/2))); st.quaternion.setFromUnitVectors(UP,n); const tq=new THREE.Quaternion().setFromUnitVectors(V(0,0,1).applyQuaternion(st.quaternion), t); if(Math.abs(t.dot(n))<0.9) st.quaternion.premultiply(tq); }
  rCyl(el,0.0045,0.004,foot.clone().addScaledVector(n,0.008),n,0x6E7378,'steel');
}
/* ---------- connectors F (mida real: femella hexagonal d'11 mm, rosca de 3/8") ---------- */
const NI=0xC9CCCF;
/* port femella d'un equip: base + rosca (sense conductor visible) */
function fFemale(el, base, dir, o={}){ dir=dir.clone().normalize();
  rHex(el,0.00625,0.0035,base.clone().addScaledVector(dir,0.00175),dir,NI,'nickel');
  const b=rCyl(el,0.00475,0.011,base.clone().addScaledVector(dir,0.009),dir,NI,'nickel');
  for(const k of [0.0055,0.008,0.0105,0.013]) rCyl(el,0.00495,0.0006,base.clone().addScaledVector(dir,k),dir,0xA9ACAF,'nickel');
  if(o.open){ rCyl(el,0.0031,0.0004,base.clone().addScaledVector(dir,0.0147),dir,0xF2F2EC,'plastic'); rCyl(el,0.0008,0.00045,base.clone().addScaledVector(dir,0.01485),dir,0x333333,'plastic'); }
  return b;
}
/* Connector roscat 417101: plànol CAD07190354, 21,10586 mm; boca a l'origen i cos cap a +Y. */
const FC_LENGTH=0.02110585939695954;
function coaxPlug(el,tip,dir){ dir=dir.clone().normalize();
  const end=tip.clone().addScaledVector(dir,FC_LENGTH);
  if(MODELS.conF?.scene){
    const q=new THREE.Quaternion().setFromUnitVectors(UP,dir), ms=placeModel('conF',el,tip.x,tip.y,tip.z,{},q);
    for(const m of ms){ m.userData.connectorF=true; }
    if(ms[0]){ const pg=new THREE.CylinderGeometry(0.009,0.009,FC_LENGTH,8); pg.applyQuaternion(q); pg.translate((tip.x+end.x)/2,(tip.y+end.y)/2,(tip.z+end.z)/2); addProxy(ms[0],pg); }
  } else {
    rHex(el,0.0063,0.0047,tip.clone().addScaledVector(dir,0.00235),dir,NI,'nickel');
    rCyl(el,0.0041,0.0053,tip.clone().addScaledVector(dir,0.00735),dir,NI,'nickel');
    rCyl(el,0.0044,0.0111,tip.clone().addScaledVector(dir,0.01555),dir,NI,'nickel');
  }
  return end;
}
/* Port de l'equip + connector del cable; retorna l'entrada del cable al cos moletejat. */
function fMale(el,base,dir,cel='cap_conF'){ dir=dir.clone().normalize();
  rHex(el,0.00625,0.0035,base.clone().addScaledVector(dir,0.00175),dir,NI,'nickel');
  return coaxPlug(cel,base.clone().addScaledVector(dir,0.0035),dir);
}
/* Connector solt: el viu és el del cable, la boca del model no porta un pin propi. */
function fMaleFree(el,tip,dir){ return coaxPlug(el,tip,dir); }
/* ---------- fibra: adaptador i connector SC/APC a mida real (models adaptador_sc.glb i sc_apc.glb) ----------
   Connector SC/APC simplex (IEC 61754-4): grip 9,0 × 7,4 mm, virola Ø2,5 mm, 52 mm de la punta al final de la mànega.
   Adaptador simplex femella-femella 12,7 × 9,7 × 25,4 mm amb el marc de la tapa autoblocant (15,5 × 11 × 3,2 mm) a la
   boca exterior; el pla d'acoblament és a 12,7 mm de la boca. side: direcció de la cara ampla (eix X dels models). */
const SC_PLUG=0.052, SC_MATE=0.0127, SC_GREEN=0x2E9B3F;
function scQuat(dir,side){ const y=dir.clone().normalize(), z=new THREE.Vector3().crossVectors(side,y).normalize(), x=new THREE.Vector3().crossVectors(y,z);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,z)); }
/* caixa orientada (reserva procedural): w segons side, l segons l'eix, h, centrada a c */
function oBox(el,w,l,h,c,q,col){ const m=ictMesh(new THREE.BoxGeometry(w,l,h),col,el,{std:{roughness:0.45,metalness:0}}); m.position.copy(c); m.quaternion.copy(q); return m; }
/* adaptador amb la boca exterior a mouth i l'eix cap endins (dir); plug: hi ha connector (sense tapa). Retorna el pla d'acoblament. */
function scAdapter(el,mouth,dir,side,plug){ const d=dir.clone().normalize(), q=scQuat(d,side);
  if(MODELS.adSC?.scene) placeModel('adSC',el,mouth.x,mouth.y,mouth.z,plug?{tapa:null}:{},q);
  else { oBox(el,0.0155,0.0032,0.011,mouth.clone().addScaledVector(d,0.0016),q,SC_GREEN); oBox(el,0.0127,0.0222,0.0097,mouth.clone().addScaledVector(d,0.0143),q,SC_GREEN); }
  return mouth.clone().addScaledVector(d,SC_MATE);
}
/* connector amb la punta de la virola a tip i el cable cap a dir; retorna on comença el cable */
function scPlug(el,tip,dir,side){ const d=dir.clone().normalize(), q=scQuat(d,side), end=tip.clone().addScaledVector(d,SC_PLUG);
  if(MODELS.scApc?.scene){ const ms=placeModel('scApc',el,tip.x,tip.y,tip.z,{},q);
    if(ms[0]){ const pg=new THREE.BoxGeometry(0.014,SC_PLUG,0.014).applyQuaternion(q); const c=tip.clone().addScaledVector(d,SC_PLUG/2); pg.translate(c.x,c.y,c.z); addProxy(ms[0],pg); } }
  else { oBox(el,0.009,0.0222,0.0074,tip.clone().addScaledVector(d,0.0139),q,SC_GREEN); rCyl(el,0.0012,0.025,tip.clone().addScaledVector(d,0.0395),d,0x24803F,'plastic',{r2:0.003}); }
  return end.toArray();
}
function fLoad(el, base, dir, dcBlock, loadEl='cap_carregues'){ dir=dir.clone().normalize();
  if(MODELS.carrega?.scene){                                     // càrrega 75 Ω 4061 (models/carrega.glb): la femella s'enrosca al port
    const q=new THREE.Quaternion().setFromUnitVectors(UP,dir), p=base.clone().addScaledVector(dir,0.0025), ms=placeModel('carrega',loadEl,p.x,p.y,p.z,{},q);
    if(ms[0]){ const pg=new THREE.CylinderGeometry(0.010,0.010,0.032,8); pg.applyQuaternion(q); const c=p.clone().addScaledVector(dir,0.014); pg.translate(c.x,c.y,c.z); addProxy(ms[0],pg); }
    return; }
  rHex(el,0.00625,0.0035,base.clone().addScaledVector(dir,0.00175),dir,NI,'nickel');
  rHex(loadEl,0.00675,0.0085,base.clone().addScaledVector(dir,0.00775),dir,NI,'nickel');
  const L = dcBlock?0.021:0.008;
  rCyl(loadEl,dcBlock?0.006:0.00525,L,base.clone().addScaledVector(dir,0.012+L/2),dir,dcBlock?0xD9DCDF:NI,'nickel');
  if(dcBlock) rCyl(loadEl,0.0061,0.002,base.clone().addScaledVector(dir,0.012+L*0.75),dir,0xC62828,'plastic');
}
/* etiqueta d'identificació de cable (brida + bandera amb text) */
/* p és la posició aproximada: la brida s'enganxa al punt més proper del cable (key, o els cables de l'element el)
   i s'orienta segons el cable en aquell punt; la bandera surt cap a side, perpendicular al cable */
function cableTag(el, p, side, text, axis, key){
  const cs = key ? [G.cables[key]] : Object.values(G.cables).filter(c=>c.el===el);
  let best=Infinity, q=null, t=null;
  for(const c of cs) if(c?.sm) for(let i=1;i<c.sm.P.length;i++){
    const a=c.sm.P[i-1], d=c.sm.P[i].clone().sub(a), L2=d.lengthSq(); if(L2<1e-12) continue;
    const k=THREE.MathUtils.clamp(p.clone().sub(a).dot(d)/L2,0,1), x=a.clone().addScaledVector(d,k), e=x.distanceTo(p);
    if(e<best){ best=e; q=x; t=d.normalize(); } }
  if(q){ p=q; axis=t; side=side.clone().addScaledVector(t,-side.dot(t));
    if(side.lengthSq()<1e-4) side=new THREE.Vector3().crossVectors(t,Math.abs(t.z)<0.9?V(0,0,1):V(0,1,0));
    side.normalize(); }
  rCyl(el,0.0045,0.006,p,axis||V(0,1,0),0xF5F5F0,'plastic',{seg:14});
  const w=Math.max(0.04,text.length*0.0027);                      // bandera prou ampla per al text (4 cm com a mínim)
  const tx=textTex([text],{w:Math.round(256*w/0.04),h:72,size:30,border:'#888',bw:3});
  /* la bandera (horitzontal, mirant a +Z) penja de la brida: a sota/a sobre si side és més vertical, i si no al costat */
  const vert=Math.abs(side.y)>Math.abs(side.x), off=vert ? V(0,Math.sign(side.y)*(0.004+0.0056),0) : V(Math.sign(side.x||1)*(0.004+w/2),0,0);
  const pos=p.clone().add(off).add(V(0,0,0.005));   // 5 mm endavant: passa per davant dels cables veïns
  const m=rPlane(el,w,0.0112,pos,V(0,0,1),tx,{double:true});
  lookL(m,pos.clone().add(V(0,0,1)));
  return m;
}
/* sprite de símbol (mode d'identificació didàctica) */
function symSprite(el, pos, text, color, sc=0.26){
  const w=Math.max(320, Math.ceil(text.length*25+40));
  const t=textTex([text],{w,h:80,size:40,bg:'#FFFFFF',fg:color,border:color,bw:6,bold:[true]});
  const s=new THREE.Sprite(new THREE.SpriteMaterial({map:t,depthTest:true,transparent:true}));
  s.position.copy(pos); const k=sc/320; s.scale.set(w*k,80*k,1); s.userData={sprite:true, el}; s.renderOrder=6; (ROOT||scene).add(s); RG.sprites.push(s); if(SCOPE) SCOPE.extra.push(s); return s;
}

/* =====================================================================
   RECINTE: parets, terra, sostre, porta, safata, terra, electricitat
   ===================================================================== */
const RITS_EXIT={}, RITS_OPEN=[];
const RF_WALL={y:16.95,z:-3.50,r:0.055};
function polyR(el, pts, r, color, mat, o={}){ pts=P(pts); const m=rMesh(el, rTubeGeo(pts,r,o.radial||10,o.cr??0.04,undefined,undefined,true), color, mat, Object.assign({cast:true},o)); if(o.pick!==false) addProxy(m, rTubeGeo(pts,Math.max(r*2,0.02),5,o.cr??0.04)); if(o.hc!==undefined) halo(m, rTubeGeo(pts,r+0.005,8,o.cr??0.04), o.hc); return m; }
function buildRITSRoom(){
  const W=0xE3E6E8, pk={cast:true, pick:true};
  rBox('rits',RI.x0,RI.x1,15.0,RI.y0,RI.z0,RI.z1,0x92999E,'floor',{pick:true});
  const wall=new THREE.Shape(); wall.moveTo(-4.99,15); wall.lineTo(-2.36,15); wall.lineTo(-2.36,17.6); wall.lineTo(-4.99,17.6); wall.closePath();
  const hole=new THREE.Path(); hole.absarc(RF_WALL.z,RF_WALL.y,RF_WALL.r,0,Math.PI*2,true); wall.holes.push(hole);
  const wallGeo=new THREE.ExtrudeGeometry(wall,{depth:0.12,bevelEnabled:false,curveSegments:16});
  wallGeo.rotateY(-Math.PI/2).translate(-0.34,0,0); surfaceUV(wallGeo);
  G.pick.push(rMesh('rits',wallGeo,W,'plaster',pk));
  rBox('rits',3.34,3.46,15.0,17.6,-4.99,-2.36,W,'plaster',pk);
  rBox('rits',-0.34,3.34,15.0,17.6,-4.99,-4.73,W,'plaster',pk);
  const F=Object.assign({ritsPart:'front'},pk);
  rBox('rits',-0.34,2.17,15.0,17.6,-2.48,-2.36,W,'plaster',F);
  rBox('rits',3.13,3.34,15.0,17.6,-2.48,-2.36,W,'plaster',F);
  rBox('rits',2.17,3.13,17.13,17.6,-2.48,-2.36,W,'plaster',F);
  // sostre (forjat) amb cara inferior arrebossada; es pot retirar
  rBox('rits',-0.50,3.50,17.615,17.76,-5.03,-2.32,0xB9BCBE,'concrete',{ritsPart:'roof',cast:true,pick:true});
  rBox('rits',RI.x0,RI.x1,17.6,17.615,RI.z0,RI.z1,W,'plaster',{ritsPart:'roof',cast:true});
  rBox('rits',-0.50,3.50,17.76,17.80,-5.03,-2.32,0x8E9396,'concrete',{ritsPart:'roof'});      // impermeabilització
  // sòcol de protecció a la base exterior
  rBox('rits',-0.47,3.47,15.0,15.08,-2.355,-2.345,0xA9AEB2,'concrete',{ritsPart:'front'});
  /* --- porta metàl·lica (una fulla, obre cap a fora, frontissa a la dreta) --- */
  const D='rits_porta', DC=0xC6CBC6, FR=Object.assign({ritsPart:'front',cast:true});
  rBox(D,2.17,2.255,15.02,17.13,-2.50,-2.34,0xB7BDB8,'paint',Object.assign({pick:true},FR));
  rBox(D,3.045,3.13,15.02,17.13,-2.50,-2.34,0xB7BDB8,'paint',Object.assign({pick:true},FR));
  rBox(D,2.255,3.045,17.05,17.13,-2.50,-2.34,0xB7BDB8,'paint',FR);
  rBox(D,2.17,3.13,15.0,15.028,-2.52,-2.34,0x9DA3A8,'steel',{ritsPart:'front'});     // llindar
  for(const y of [15.30,16.06,16.82]) rCyl(D,0.009,0.11,V(3.052,y,-2.334),UP,0x9DA3A8,'steel',{ritsPart:'front'});
  const piv=new THREE.Group(); piv.position.set(3.045,16.035,-2.375); (ROOT||scene).add(piv);
  const L=(geo,col,mat,x,y,z,o={})=>{ const m=rMesh(o.el||D,geo,col,mat,Object.assign({parent:piv,ritsPart:'front',cast:true},o)); m.position.set(x,y,z); return m; };
  const leaf=L(new THREE.BoxGeometry(0.788,2.028,0.045),DC,'paint',-0.395,0,-0.0225); G.pick.push(leaf);
  L(new THREE.BoxGeometry(0.70,0.006,0.004),0xB4BAB4,'paint',-0.395,0.62,0.0015); L(new THREE.BoxGeometry(0.70,0.006,0.004),0xB4BAB4,'paint',-0.395,-0.30,0.0015);
  // reixeta de ventilació baixa
  L(new THREE.BoxGeometry(0.46,0.22,0.004),0x3B4044,'steel',-0.395,-0.78,0.0015,{el:'rits_vent'});
  for(let i=0;i<7;i++) L(new THREE.BoxGeometry(0.44,0.012,0.02),0xB9BEB9,'paint',-0.395,-0.87+i*0.03,0.008,{el:'rits_vent'});
  // manetes (dues cares), placa i pany
  for(const sz of [1,-1]){ const zf= sz>0 ? 0.002 : -0.047;
    L(new THREE.BoxGeometry(0.05,0.22,0.008),0x8F969C,'steel',-0.71,0.02,zf+sz*0.004);
    L(new THREE.CylinderGeometry(0.009,0.009,0.05,12).rotateX(Math.PI/2),0x8F969C,'steel',-0.71,0.08,zf+sz*0.03);
    L(new THREE.BoxGeometry(0.14,0.018,0.018),0x9AA1A7,'steel',-0.66,0.08,zf+sz*0.055);
    L(new THREE.CylinderGeometry(0.011,0.011,0.012,14).rotateX(Math.PI/2),0xC9A227,'nickel',-0.71,-0.05,zf+sz*0.012); }
  (G.doors ||= []).push({piv, of:'rits', side:-1, cur:0});
  /* --- safata perimetral --- */
  const TS=0xB0B6BC, y0=17.30, y1=17.36;
  const trayRun=(x0,x1,z0,z1,along)=>{
    rBox('rits_safata',x0,x1,y0,y0+0.004,z0,z1,TS,'galv',{cast:true,pick:true});
    if(along==='x'){ rBox('rits_safata',x0,x1,y0,y1,z0,z0+0.003,TS,'galv',{cast:true}); rBox('rits_safata',x0,x1,y0,y1,z1-0.003,z1,TS,'galv',{cast:true});
      for(let x=x0+0.25;x<x1-0.1;x+=0.9){ rBox('rits_safata',x-0.015,x+0.015,y0-0.03,y0,z0-0.07,z1,0x9EA5AC,'galv'); } }
    else { rBox('rits_safata',x0,x0+0.003,y0,y1,z0,z1,TS,'galv',{cast:true}); rBox('rits_safata',x1-0.003,x1,y0,y1,z0,z1,TS,'galv',{cast:true}); }
  };
  trayRun(-0.27,3.27,-4.66,-4.46,'x');
  trayRun(-0.27,-0.07,-4.46,-2.55,'z'); trayRun(3.07,3.27,-4.46,-2.55,'z');
  rBox('rits_safata',-0.07,3.07,y0,y0+0.004,-2.75,-2.55,TS,'galv',{cast:true,pick:true}); rBox('rits_safata',-0.07,3.07,y0,y1,-2.553,-2.55,TS,'galv'); rBox('rits_safata',-0.07,3.07,y0,y1,-2.75,-2.747,TS,'galv');
  for(const z of [-3.2,-4.1]){ rBox('rits_safata',-0.34,-0.07,y0-0.03,y0,z-0.015,z+0.015,0x9EA5AC,'galv'); rBox('rits_safata',3.07,3.34,y0-0.03,y0,z-0.015,z+0.015,0x9EA5AC,'galv'); }
  for(const x of [0.6,1.8]) rBox('rits_safata',x-0.015,x+0.015,y0-0.03,y0,-2.75,-2.48,0x9EA5AC,'galv');
  // perforacions: franges fosques al fons
  for(let x=-0.2;x<3.2;x+=0.06) rBox('rits_safata',x,x+0.025,y0+0.0042,y0+0.0046,-4.62,-4.50,0x6F767C,'galv');
  /* --- anell de terra i barra col·lectora --- */
  const yr=17.18, o=0.012, ring=[[0.45,yr,RI.z0+o],[RI.x1-o,yr,RI.z0+o],[RI.x1-o,yr,RI.z1-o],[RI.x0+o,yr,RI.z1-o],[RI.x0+o,yr,RI.z0+o],[0.05,yr,RI.z0+o]];
  polyR('rits_terra',ring,0.006,0xFFFFFF,'gy',{cr:0.05,hc:RFN.pe});
  rBox('rits_terra',0.05,0.45,yr-0.016,yr+0.016,-4.718,-4.706,0xB87333,'copper',{cast:true,pick:true});
  for(const x of [0.08,0.42]){ rCyl('rits_terra',0.008,0.012,V(x,yr,-4.724),V(0,0,1),0x2B2B2B,'plastic'); }
  for(let x=0.10;x<0.42;x+=0.05) rHex('rits_terra',0.0045,0.006,V(x,yr,-4.703),V(0,0,1),0xC0C3C6,'nickel');
  for(const [x,z] of [[1.4,RI.z0+o],[2.6,RI.z0+o]]) rBox('rits_terra',x-0.01,x+0.01,yr-0.012,yr+0.012,RI.z0,z+0.006,0x2B2B2B,'plastic');
  for(const z of [-3.2,-4.1]){ rBox('rits_terra',RI.x0,RI.x0+0.018,yr-0.012,yr+0.012,z-0.01,z+0.01,0x2B2B2B,'plastic'); rBox('rits_terra',RI.x1-0.018,RI.x1,yr-0.012,yr+0.012,z-0.01,z+0.01,0x2B2B2B,'plastic'); }
  polyR('rits_terra',[[0.25,yr-0.016,-4.712],[0.25,15.10,-4.712],[0.25,14.96,-4.712]],0.006,0xFFFFFF,'gy',{cr:0.03,hc:RFN.pe});
  for(const y of [16.4,15.6]) rBox('rits_terra',0.24,0.26,y-0.008,y+0.008,-4.73,-4.704,0x2B2B2B,'plastic');
  cableTag('rits_terra',V(0.25,16.85,-4.712),V(1,0,0),'Cap a la terra general');
  symSprite('rits_terra',V(0.25,17.32,-4.60),'⊥ Terra','#2E7D32');
  /* --- connexions equipotencials comunes --- */
  const B=(pts)=>polyR('rits_equip',pts,0.004,0xFFFFFF,'gy',{cr:0.02,hc:RFN.pe});
  B([[0.10,yr-0.016,-4.700],[0.10,16.80,-4.700],[0.86,16.80,-4.700],[0.86,16.715,-4.705]]);              // placa
  rHex('rits_suport',0.008,0.006,V(0.86,16.70,-4.712),V(0,0,1),0xC0C3C6,'nickel');
  B([[0.40,yr+0.016,-4.700],[0.40,17.33,-4.700],[0.40,17.33,-4.663]]);                                   // safata
  B([[0.30,yr-0.016,-4.700],[0.30,17.04,-4.700],[3.326,17.04,-4.700],[3.326,17.04,-2.86],[3.326,16.66,-2.86]]); // quadre
  /* --- placa de muntatge --- */
  rBox('rits_suport',0.80,2.50,15.50,16.75,RI.z0,ZP,0xC3C8CC,'galv',{cast:true,pick:true});
  for(const [x,y] of [[0.84,15.54],[1.65,15.54],[2.46,15.54],[0.84,16.70],[1.65,16.71],[2.46,16.71]]) rHex('rits_suport',0.009,0.006,V(x,y,ZP+0.003),V(0,0,1),0x8D949A,'steel');
  rPlane('rits_suport',0.62,0.035,V(1.27,15.535,ZP+0.0012),V(0,0,1),textTex(['Equips i connectors a mida real · dimensions del fabricant'],{w:1024,h:58,size:34,bg:'#F4F6F7',fg:'#37474F'}));
  /* --- espai lliure de manteniment (només en mode didàctic) --- */
  const tape=textTex(['ESPAI LLIURE DE MANTENIMENT'],{w:1024,h:96,size:54,bg:'#FFD54F',fg:'#3E2723',bold:[true]});
  rPlane('rits',1.1,0.10,V(1.65,RI.y0+0.002,-3.55),V(0,1,0),tape,{didOnly:true});
  for(const [x0,x1,z0,z1] of [[0.75,2.55,-4.62,-4.58],[0.75,2.55,-3.44,-3.40],[0.75,0.79,-4.62,-3.40],[2.51,2.55,-4.62,-3.40]]) rBox('rits',x0,x1,RI.y0,RI.y0+0.002,z0,z1,0xF9A825,'plastic',{didOnly:true});
  buildRITSElectrical();
}
function buildRITSElectrical(){
  const E='rits_tub_elec', EC=0xD9DCDE;
  const C=(pts,o={})=>polyR(o.el||E,pts,0.011,EC,'pvc',Object.assign({cr:0.05,hc:RFN.ac},o));
  C([[3.30,14.96,-2.95],[3.30,16.25,-2.95]]);                                                        // escomesa
  C([[3.30,16.65,-2.90],[3.30,17.50,-2.90],[3.30,17.555,-2.95]]);                                   // enllumenat (paret)
  C([[3.30,17.53,-2.90],[3.30,17.555,-2.90],[1.50,17.555,-2.90],[1.50,17.555,-3.00]],{ritsPart:'roof'}); // enllumenat (sostre)
  C([[3.30,16.65,-2.70],[3.30,16.86,-2.70]]);                                                        // emergència
  rBox(E,2.01,2.09,17.515,17.6,-2.94,-2.86,0xE4E6E8,'plastic',{ritsPart:'roof'});                                      // caixa de derivació
  C([[2.05,17.555,-2.86],[2.05,17.555,-2.52]],{ritsPart:'roof'}); C([[2.05,17.60,-2.52],[2.05,16.17,-2.52]],{ritsPart:'front'}); // interruptor
  C([[3.30,16.25,-3.00],[3.30,16.10,-3.00],[3.30,16.10,-3.72]]);                                     // bases de servei
  C([[3.30,16.25,-2.85],[3.30,15.10,-2.85],[3.30,15.10,-4.69],[0.64,15.10,-4.69],[0.64,16.00,-4.69]]); // bases capçalera
  for(const [x,y,z,n] of [[3.30,15.6,-2.95,'x'],[3.30,17.1,-2.90,'x'],[3.30,15.6,-2.85,'x'],[2.4,15.10,-4.69,'z'],[1.2,15.10,-4.69,'z'],[0.64,15.6,-4.69,'z']]){
    const g=n==='x'?[0.012,0.03,0.03]:n==='y'?[0.03,0.012,0.03]:[0.03,0.03,0.012]; const m=rMesh(E,new THREE.BoxGeometry(...g),0xBFC3C6,'plastic'); m.position.set(n==='x'?3.334:x, n==='y'?17.594:y, n==='z'?-4.724:z); }
  symSprite(E,V(3.10,15.45,-2.95),'⚡ 230 V c.a.','#C62828');
  /* quadre de protecció amb tapa */
  const Q='rits_quadre';
  const QC=0xEDEFF0;
  rBox(Q,3.33,3.34,16.25,16.65,-3.03,-2.67,QC,'plastic',{cast:true,pick:true});
  rBox(Q,3.232,3.33,16.64,16.65,-3.03,-2.67,QC,'plastic',{cast:true,pick:true}); rBox(Q,3.232,3.33,16.25,16.26,-3.03,-2.67,QC,'plastic',{cast:true,pick:true});
  rBox(Q,3.232,3.33,16.26,16.64,-3.03,-3.02,QC,'plastic',{cast:true}); rBox(Q,3.232,3.33,16.26,16.64,-2.68,-2.67,QC,'plastic',{cast:true});
  /* aparellatge modular a mida real (2 mòduls = 36 mm): files del carril DIN de dalt (IGA + diferencial) i de baix
     (magnetotèrmics dels circuits), juxtaposats des de l'esquerra; la resta del carril queda tapada amb una tapa cega */
  const ROWS=[[16.545,[['mcb','IGA','25 A','C25'],['rcd','ID','30 mA']]],
              [16.385,[['mcb','Enllumenat','10 A','C10'],['mcb','Bases','16 A','C16'],['mcb','Capçalera RTV','16 A','C16']]]];
  for(const [y,devs] of ROWS){
    rBox(Q,3.31,3.33,y-0.0045,y+0.0045,-3.01,-2.68,0xA9AFB4,'steel');                         // carril DIN
    devs.forEach(([k,t1,t2,curve],i)=>{ const zc=-2.99+DINW*(i+0.5);
      dinDevice(Q,k,zc,y,k==='mcb'?{curve}:{});
      rPlane(Q,DINW-0.002,0.013,V(3.2545,y+0.056,zc),V(-1,0,0),textTex([t1,t2],{w:192,h:72,fs:[22,24],bold:[false,true],bg:'#FFFFFF',fg:'#263238',border:'#B0B6BB',bw:2})); });
    const z1=-2.99+DINW*devs.length;                                                           // tapa cega fins al final del carril
    rBox(Q,3.266,3.31,y-0.0225,y+0.0225,z1+0.001,-2.69,0xE4E6E7,'plastic');
  }
  rBox(Q,3.27,3.33,16.27,16.29,-2.99,-2.90,0x2E9B3F,'plastic'); rBox(Q,3.27,3.33,16.27,16.29,-2.90,-2.86,0xE8C71A,'plastic');
  rPlane(Q,0.30,0.04,V(3.3385,16.69,-2.85),V(-1,0,0),textTex(['Quadre de protecció del RITS · exemple didàctic'],{w:1024,h:120,size:46,bg:'#FFFFFF',fg:'#B71C1C'}));
  { const piv=new THREE.Group(); piv.position.set(3.226,16.45,-3.03); (ROOT||scene).add(piv);
    const lid=rMesh(Q,new THREE.BoxGeometry(0.006,0.40,0.36),0x9EA7AD,{roughness:0.15,metalness:0},{parent:piv,opacity:0.42}); lid.position.set(0,0,0.18); G.pick.push(lid);
    // perfils sense cares coplanàries amb la tapa (evita el «z-fighting» quan es mira la tapa oberta)
    const fr=rMesh(Q,new THREE.BoxGeometry(0.010,0.012,0.362),0xE7E9EA,'plastic',{parent:piv}); fr.position.set(-0.0015,0.1945,0.18);
    const fr2=rMesh(Q,new THREE.BoxGeometry(0.010,0.012,0.362),0xE7E9EA,'plastic',{parent:piv}); fr2.position.set(-0.0015,-0.1945,0.18);
    const kn=rMesh(Q,new THREE.BoxGeometry(0.012,0.05,0.016),0x6E777E,'plastic',{parent:piv}); kn.position.set(-0.006,0,0.345);
    G.doors.push({piv, of:Q, side:1, cur:0}); }
  /* bases de corrent Schuko */
  const schuko=(el,cx,cy,cz,nrm)=>{ // nrm: 'z' (paret del fons) o '-x' (paret dreta)
    const pos=(dx,dy,dn)=> nrm==='z' ? V(cx+dx,cy+dy,cz+dn) : V(cx-dn,cy+dy,cz+dx);
    const N = nrm==='z' ? V(0,0,1) : V(-1,0,0);
    const plate=rMesh(el,new THREE.BoxGeometry(0.078,0.078,0.010),0xF7F7F4,'plastic',{cast:true}); plate.position.copy(pos(0,0,0.005)); lookL(plate,plate.position.clone().add(N));
    const rec=rCyl(el,0.0205,0.006,pos(0,0,0.009),N,0xE6E6E2,'plastic',{seg:24});
    for(const dx of [-0.0095,0.0095]) rCyl(el,0.0026,0.004,pos(dx,0,0.0122),N,0x222222,'plastic',{seg:10});
    for(const dy of [-0.016,0.016]){ const c=rMesh(el,new THREE.BoxGeometry(0.010,0.004,0.004),0xC0C3C6,'nickel'); c.position.copy(pos(0,dy,0.0125)); lookL(c,c.position.clone().add(N)); }
  };
  rBox('rits_bases_cap',0.52,0.76,16.00,16.12,RI.z0,-4.69,0xEEEEEA,'plastic',{cast:true,pick:true});
  schuko('rits_bases_cap',0.58,16.06,-4.69,'z'); schuko('rits_bases_cap',0.70,16.06,-4.69,'z');
  rPlane('rits_bases_cap',0.16,0.016,V(0.64,16.135,-4.689),V(0,0,1),textTex(['Capçalera RTV · circuit 16 A'],{w:512,h:52,size:30}));
  rBox('rits_bases_srv',3.30,3.34,16.04,16.16,-4.02,-3.72,0xEEEEEA,'plastic',{cast:true,pick:true});
  schuko('rits_bases_srv',3.30,16.10,-3.80,'-x'); schuko('rits_bases_srv',3.30,16.10,-3.94,'-x');
  rPlane('rits_bases_srv',0.20,0.016,V(3.2995,16.172,-3.87),V(-1,0,0),textTex(['Bases de servei · 16 A'],{w:512,h:52,size:30}));
  /* enllumenat */
  const LM='rits_llum';
  rBox(LM,1.45,1.55,17.545,17.6,-4.20,-3.00,0xEEF0F1,'paint',{pick:true,ritsPart:'roof'});
  const dif=rMesh(LM,new THREE.CylinderGeometry(0.05,0.05,1.18,20,1,false,Math.PI/2,Math.PI).rotateX(Math.PI/2),0xF4F4F0,{roughness:0.35,metalness:0},{glow:true,ritsPart:'roof'}); dif.position.set(1.5,17.545,-3.6); dif.scale.set(1,0.55,1);
  RG.lumGlow.push(dif);
  rBox(LM,2.01,2.09,16.08,16.16,-2.495,-2.48,0xF7F7F4,'plastic',{ritsPart:'front',pick:true}); rBox(LM,2.035,2.065,16.10,16.14,-2.50,-2.495,0xE0E0DC,'plastic',{ritsPart:'front'});
  const EM='rits_emerg';
  rBox(EM,3.29,3.34,16.86,16.95,-2.78,-2.62,0xF5F5F2,'plastic',{pick:true,cast:true});
  rBox(EM,3.287,3.29,16.865,16.885,-2.76,-2.64,0xE8F5E9,'plastic',{glow:true});
  rPlane(EM,0.10,0.04,V(3.2865,16.92,-2.70),V(-1,0,0),textTex(['← SORTIDA'],{w:256,h:96,size:50,bg:'#2E7D32',fg:'#FFFFFF',bold:[true]}));
  rCyl(EM,0.003,0.003,V(3.287,16.875,-2.63),V(-1,0,0),0x43A047,'plastic',{led:0x2E7D32});
  /* ventilació alta */
  const VE='rits_vent';
  for(const xx of [3.336,3.464]){ const nx = xx<3.4 ? -1 : 1;
    rBox(VE,xx-0.006,xx+0.006,16.72,16.88,-4.43,-4.17,0xD7DADC,'plastic',{pick:true});
    for(let i=0;i<5;i++) rBox(VE,xx+nx*0.006-0.004,xx+nx*0.006+0.004,16.74+i*0.03,16.75+i*0.03,-4.42,-4.18,0x8D9399,'plastic'); }
  /* placa d'identificació */
  rBox('rits_placa',3.335,3.34,16.35,16.55,-3.50,-3.30,0xFFFFFF,'paint',{pick:true});
  rPlane('rits_placa',0.196,0.196,V(3.3345,16.45,-3.40),V(-1,0,0),textTex(['RITS','Recinte d\'instal·lacions','de telecomunicació superior','EXEMPLE DIDÀCTIC','Sense número de registre oficial'],{w:512,h:512,fs:[96,34,34,46,26],bold:[true,false,false,true,false],bg:'#FFFFFF',fg:'#0D47A1',border:'#0D47A1',bw:10}));
  /* llums */
  const sp=new THREE.SpotLight(0xFFF3E0,0,3.3,1.2,0.75,1.6); sp.position.set(1.5,17.50,-3.6); sp.target.position.set(1.5,15.0,-3.62);
  sp.castShadow=true; sp.shadow.mapSize.set(1024,1024); sp.shadow.bias=-0.0004; sp.shadow.normalBias=0.012; sp.shadow.camera.near=0.05; sp.shadow.camera.far=3.4;
  sp.visible=false; (ROOT||scene).add(sp); (ROOT||scene).add(sp.target); RG.spot=sp;
}

/* =====================================================================
   ENTRADA DES DE LES ANTENES I SORTIDA CAP A LA DISTRIBUCIÓ
   ===================================================================== */
const PE=0x1C1D1F, WH=0xF4F3EF;
const RFT={};   // taules de marcs dels corrugats (per a recorreguts de cables)
function buildRITSEntry(){
  /* sistema de captació complet (torre, antenes, parabòlica) */
  buildAntennas();
  const TX=ANT.TX, TZ=ANT.TZ, MX=TX+0.55;          // boca del tub d'enllaç (coll de cigne cap avall)
  /* enllaç superior (RD 346/2011): 2 tubs corrugats negres de Ø40 mm, paral·lels (el recorregut és al pla z = TZ):
     el 1 porta TDT, DAB i FM; el 2, les dues sortides de l'LNB. Des del peu de la torre fins al passamurs. */
  const ER=0.020, EZ=[TZ-0.025,TZ+0.025];
  const ext=z=>[[MX,15.62,z],[MX,15.82,z],[MX+0.18,15.82,z],[MX+0.18,15.06,z],[-0.62,15.06,z],[-0.62,16.95,z],[-0.40,16.95,z]];
  const ET=EZ.map(z=>corrTube('canal_enllac_sup',ext(z),ER,{cut:[2.70,3.30],cutDir:V(0,1,0.35),R:0.085,mouth1:false}));
  for(const z of EZ){
    for(const x of [-3.45,-2.75,-2.0,-1.25]) clampAt('canal_enllac_sup',V(x,15.06,z),V(1,0,0),V(0,1,0),ER);
    for(const y of [15.5,16.2]) clampAt('canal_enllac_sup',V(-0.62,y,z),V(0,1,0),V(1,0,0),ER,{stand:0.16});
  }
  rCyl('canal_enllac_sup',0.010,0.80,V(MX+0.18,15.40,TZ+0.07),UP,0xA7ADB2,'galv');
  rBox('canal_enllac_sup',MX+0.14,MX+0.22,15.0,15.012,TZ+0.03,TZ+0.11,0xA7ADB2,'galv');
  for(const [z,d] of [[EZ[1],0.045],[EZ[0],0.05]]) clampAt('canal_enllac_sup',V(MX+0.18,15.62,z),V(0,1,0),V(0,0,-1),ER,{stand:d});   // el tub 1 es lliga al 2
  /* passamurs a través de la paret esquerra */
  const {y:sy,z:sz,r:sr}=RF_WALL;
  const sl=rCyl('reg_enllac_sup',sr-0.001,0.14,V(-0.403,sy,sz),V(1,0,0),0xC7CBCF,'pvc',{open:true,seg:32,cast:true,pick:true}); sl.material.side=THREE.DoubleSide;
  const flange=new THREE.RingGeometry(sr-0.001,0.075,32).rotateY(-Math.PI/2).translate(-0.471,sy,sz);
  rMesh('reg_enllac_sup',flange,0xC7CBCF,{...RM.pvc,side:THREE.DoubleSide});
  /* registre d'enllaç interior amb tapa */
  const RC=0xD5D9DC, R='reg_enllac_sup';
  const rear=-3.74;
  rBox(R,-0.34,-0.205,17.095,17.10,rear,-3.40,RC,'plastic',{pick:true,cast:true});
  /* La base deixa el pas lliure just sobre el corrugat interior. */
  rBox(R,-0.34,-0.307,16.80,16.805,rear,-3.40,RC,'plastic',{pick:true,cast:true});
  rBox(R,-0.233,-0.205,16.80,16.805,rear,-3.40,RC,'plastic',{pick:true,cast:true});
  for(const [a,b] of [[rear,-3.721],[-3.647,-3.40]]) rBox(R,-0.307,-0.233,16.80,16.805,a,b,RC,'plastic',{pick:true,cast:true});
  rBox(R,-0.34,-0.205,16.805,17.095,rear,rear+0.005,RC,'plastic',{pick:true,cast:true}); rBox(R,-0.34,-0.205,16.805,17.095,-3.405,-3.40,RC,'plastic',{pick:true,cast:true});
  const lid=rBox(R,-0.205,-0.199,16.795,17.105,rear-0.005,-3.395,0xC9CED2,'plastic',{lidOf:R,pick:true,cast:true}); G.lids.push(lid);
  for(const y of [16.82,17.08]) for(const z of [rear+0.02,-3.42]) rCyl(R,0.006,0.004,V(-0.197,y,z),V(1,0,0),0x8A9096,'steel',{lidOf:R});
  rPlane(R,0.22,0.03,V(-0.1985,17.05,-3.55),V(1,0,0),textTex(['Registre d\'enllaç superior'],{w:512,h:70,size:34,bg:'#ECEFF1'}),{lidOf:R});
  rBox(R,-0.33,-0.30,16.83,17.07,-3.585,-3.515,0x9EA3A8,'plastic');      // suport de les unions
  /* cinc coaxials exteriors: antena → torre → gassa de degoteig → boca → tub → registre */
  const SV=[['tdt','cab_capt','capt_mast','capt_tube','antena','TDT'],['dab','cab_dab','dab_mast','dab_tube','antena_dab','DAB'],['fm','cab_fm','fm_mast','fm_tube','antena_fm','FM'],['sat','cab_sat','sat_1','sat_2','lnb','SAT A'],['sat2','cab_sat2','satb_1','satb_2','lnb','SAT B']];
  /* Cinc carrils al corrugat interior. El superior s'aparta del coaxial que passa per sota seu. */
  const RING=[0,1,2,3,4].map(i=>{ const a=(90+72*i)*Math.PI/180; return [0.016*Math.cos(a),0.016*Math.sin(a)]; });
  RING[0]=[-0.018,0.015];
  /* tubs d'enllaç (Ø40, Ø interior 32 mm): 3 cables a 120° al tub 1 i 2 cables al tub 2; [tub, dn, db] */
  const OFFE={tdt:[0,0,0.0055], fm:[0,-0.0048,-0.0028], dab:[0,0.0048,-0.0028], sat:[1,-0.005,0], sat2:[1,0.005,0]};
  const inT={};
  for(const [k,el,k1,,from] of SV){ const [ti,dn,db]=OFFE[k];
    const bore=inT[k]=insidePath(ET[ti],dn,db), p=bore.P[0];
    const h={tdt:15.37,dab:15.33,fm:15.40,sat:15.39,sat2:15.35}[k];
    rCable(k1,el,[...ANT.cab[k],[TX+0.30,h,ANT.ZB[k]],[p.x,h,p.z],p],PE,'pe',{from,to:'canal_enllac_sup',R:0.055});
  }
  /* unions F‑F: s'assignen per ordre d'arribada (de dalt a baix) perquè els cables no es creuin */
  const UY=[17.05,17.00,16.95,16.90,16.85];
  const ord=SV.map(x=>x[0]).sort((a,b)=>{ const A=inT[a].P.at(-1), B=inT[b].P.at(-1); return (B.y-A.y)||(A.z-B.z); });
  /* La boca superior deixa un tram recte vertical abans del primer colze. */
  const cin=[[-0.27,16.785,-3.684],[-0.27,16.67,-3.684],[-0.27,16.67,-4.64],[1.40,16.67,-4.64],[1.40,16.57,-4.64]];
  RFT.cin=corrTube('rits_corr_in',cin,0.035,{cut:[1.90,2.50],cutDir:V(0,0.3,1),R:0.07});
  RFT.cinRoute={}; RFT.ffY={};
  ord.forEach((k,r)=>{ const [,el,,k2]=SV.find(x=>x[0]===k); const y=UY[r];
    const U='rits_ff', uc=V(-0.25,y,-3.55);
    rHex(U,0.00675,0.015,uc,V(0,0,1),NI,'nickel',{pick:true});
    for(const s of [1,-1]) rCyl(U,0.00475,0.006,uc.clone().add(V(0,0,s*0.0105)),V(0,0,1),NI,'nickel');
    const tipE=uc.clone().add(V(0,0,0.0135)), tipI=uc.clone().add(V(0,0,-0.0135));
    const cE=fMaleFree(U,tipE,V(0,0,1)), cI=fMaleFree(U,tipI,V(0,0,-1));
    const extEnd=inT[k].P.at(-1), front=-3.45;
    rCable(k2,el,[inT[k],[-0.352,extEnd.y,extEnd.z],[-0.318,y,front],[uc.x,y,front],cE],PE,'pe',
      {from:'canal_enllac_sup',to:'rits_ff',via:'canal_enllac_sup'});
    const bore=insidePath(RFT.cin,...RING[r]), p=bore.P[0];
    RFT.cinRoute[k]=[cI,[cI.x,y,cI.z-0.018],[p.x,y,p.z],bore];
    RFT.ffY[k]=y;
  });
  cableTag('cab_capt',V(-0.265,RFT.ffY.tdt,-3.44),V(0,1,0),'Antena TDT',V(1,0,0));
  for(const z of [-3.95,-4.35]) clampAt('rits_corr_in',V(-0.27,16.67,z),V(0,0,1),V(1,0,0),0.035,{stand:0.07});
  for(const x of [0.45,1.25]) clampAt('rits_corr_in',V(x,16.67,-4.64),V(1,0,0),V(0,0,1),0.035,{stand:0.09});
  symSprite('rits_corr_in',V(0.20,16.80,-4.55),'〰 RF entrada','#8D5A1A');
  /* tub corrugat de sortida cap a la canalització principal */
  const cout=[[2.30,15.45,RZ],[2.30,15.30,RZ],[RX.rtv,15.30,RZ],[RX.rtv,14.95,RZ]];   // continua el tub de RTV de la principal (Ø50)
  RFT.cout=corrTube('rits_corr_out',cout,RPR,{cut:[0.55,1.15],cutDir:V(0,0.3,1),R:0.08,mouth1:false});
  for(const x of [1.85,Math.max(1.0,RX.rtv+0.15)]) clampAt('rits_corr_out',V(x,15.30,RZ),V(1,0,0),V(0,0,1),RPR,{stand:0.17});
  clampAt('rits_corr_out',V(2.30,15.40,RZ),V(0,1,0),V(0,0,1),RPR,{stand:0.17});
  symSprite('rits_corr_out',V(1.45,15.45,-4.50),'〰 RF distribució','#1E4FAE');
  /* tubs de la canalització principal sense ús al RITS (TBA, fibra, parells, reserva): tapats (al RITU, els de RITS_OPEN porten cables) */
  for(const k of Object.keys(RX)){ if(k==='rtv') continue; const x=RX[k];
    corrTube('canal_principal',[[x,14.95,RZ],[x,15.30,RZ]],RPR,{mouth1:false,mouth0:false});
    if(!RITS_OPEN.includes(k)) rCyl('canal_principal',RPR+0.006,0.03,V(x,15.31,RZ),UP,0x2B2B2B,'rubber'); }
  /* sortida dels dos cables de distribució al final del tub (els cables es fan amb cada capçalera) */
  RFT.out={a:insidePath(RFT.cout,-0.012),b:insidePath(RFT.cout,0.012)};
  for(const c of ['a','b']) RITS_EXIT[c]=RFT.out[c].P.at(-1).clone();
}

/* =====================================================================
   VARIANTS DE CAPÇALERA
   ===================================================================== */
function bond(pts){ return polyR('rits_equip',pts,0.004,0xFFFFFF,'gy',{cr:0.02,hc:RFN.pe}); }
function cord(el,pts){ return polyR(el,pts,0.0035,0x1E1E1E,'pvc',{cr:0.03,hc:RFN.ac}); }
function euroPlug(el, x, y){ // clavilla europea (sense terra) endollada a la base del fons
  rCyl(el,0.0175,0.036,V(x,y,-4.672),V(0,0,1),0x1E1E1E,'rubber',{seg:20,cast:true});
  rBox(el,x-0.012,x+0.012,y-0.03,y-0.016,-4.678,-4.664,0x1E1E1E,'rubber');
  return V(x,y-0.03,-4.671);
}
/* =====================================================================
   MESCLADOR TERR + 2 SAT (model fidel a l'exemple Televes ref. 740710)
   Unitats locals: mil·límetres. Origen: centre del cos a la cara posterior
   (z = 0 contra la paret, +z cap endavant, +y amunt, +x a la dreta).
   Mides del fabricant: 98 × 76 × 27 mm (amplada amb orelles × alçada amb
   connectors × fondària), 194 g, xassís de zamac, connectors F.
   ===================================================================== */
const MIX740710 = {
  W:98, H:76, D:27, BODY_H:55, PORT_DX:24, PORT_Z:13.5, TIP:38,
  ports:{ in:{sa:-24, ter:0, sb:24}, out:{a:-24, c:0, b:24} },
  /* etiqueta frontal: icones i textos de l'aparell (sense logotip de marca) */
  labelCanvas(){
    const c=document.createElement('canvas'); c.width=1320; c.height=720; const g=c.getContext('2d');
    g.fillStyle='#F3F3F1'; g.fillRect(0,0,1320,720);
    g.strokeStyle='#1B1B1B'; g.fillStyle='#1B1B1B'; g.lineCap='round'; g.lineJoin='round';
    const font=(w,s)=>{ g.font=`${w} ${s}px Arial, Helvetica, sans-serif`; };
    const arrowDown=(x,y0,y1,lw)=>{ g.lineWidth=lw; g.beginPath(); g.moveTo(x,y0); g.lineTo(x,y1-10); g.stroke(); g.beginPath(); g.moveTo(x-11,y1-18); g.lineTo(x,y1); g.lineTo(x+11,y1-18); g.closePath(); g.fill(); };
    const arrowUp=(x,y0,y1)=>{ g.lineWidth=5; g.beginPath(); g.moveTo(x,y0); g.lineTo(x,y1+10); g.stroke(); g.beginPath(); g.moveTo(x-9,y1+16); g.lineTo(x,y1); g.lineTo(x+9,y1+16); g.closePath(); g.fill(); };
    /* icona d'entrada: caixa oberta per dalt amb fletxa que hi entra */
    const iconIn=(x,y,ter)=>{ g.lineWidth=7; g.beginPath(); g.moveTo(x-30,y-28); g.lineTo(x-30,y+30); g.lineTo(x+30,y+30); g.lineTo(x+30,y-28); g.stroke();
      g.beginPath(); g.moveTo(x-38,y-28); g.lineTo(x-22,y-28); g.moveTo(x+22,y-28); g.lineTo(x+38,y-28); g.stroke();
      arrowDown(x,y-44,y+18,7); if(ter){ g.lineWidth=5; for(const [dy,w] of [[-38,16],[-30,11]]){ g.beginPath(); g.moveTo(x-w,y+dy); g.lineTo(x+w,y+dy); g.stroke(); } } };
    /* icona de sortida: caixa oberta per baix amb fletxa que en surt */
    const iconOut=(x,y)=>{ g.lineWidth=7; g.beginPath(); g.moveTo(x-30,y+28); g.lineTo(x-30,y-30); g.lineTo(x+30,y-30); g.lineTo(x+30,y+28); g.stroke();
      g.beginPath(); g.moveTo(x-38,y+28); g.lineTo(x-22,y+28); g.moveTo(x+22,y+28); g.lineTo(x+38,y+28); g.stroke(); arrowDown(x,y-16,y+44,7); };
    const dc=(x,y,left)=>{ arrowUp(left?x:x+70,y+20,y-22); font('700',30); g.textAlign=left?'left':'right'; g.fillText('DC',left?x+16:x+56,y+10); };
    g.textBaseline='middle';
    /* fila superior: SAT/A · TER · SAT/B */
    iconIn(150,90); dc(205,82,true); font('700',36); g.textAlign='center'; g.fillText('SAT/A',150,165);
    iconIn(660,90,true); g.fillText('TER',660,165);
    iconIn(1170,90); dc(1040,82,false); g.textAlign='center'; g.fillText('SAT/B',1170,165);
    /* zona central: designació i rang de freqüències */
    font('800',96); g.textAlign='center'; g.fillText('TER + 2 SAT',660,292);
    font('700',46); g.textAlign='left'; g.fillText('TER + 2 SAT MIXER',90,400);
    font('400',44); g.textAlign='right'; g.fillText('47-790 / 950-2400 MHz',1230,400);
    g.lineWidth=4; g.beginPath(); g.moveTo(90,432); g.lineTo(1230,432); g.stroke();
    font('700',42); g.textAlign='left'; g.fillText('Ref. 740710',90,468); font('400',42); g.fillText('ESW201LTE',370,468);
    font('400',34); g.textAlign='right'; g.fillText('0715',1230,470);
    /* fila inferior: SAT/A + TER · CE · SAT/B + TER */
    font('700',36); g.textAlign='center'; g.fillText('SAT/A + TER',175,548); iconOut(150,625); dc(205,640,true);
    font('400',92); g.textAlign='center'; g.fillText('CE',660,628);
    font('700',36); g.textAlign='center'; g.fillText('SAT/B + TER',1145,548); iconOut(1170,625); dc(1040,640,false);
    return c;
  },
  /* peces geomètriques: [{geo, color, mat, part}] en mm locals */
  parts(){
    const P=[], ZK=0xBFC3C6, NI=0xC7CACD;
    const add=(geo,color,mat,part)=>{ P.push({geo,color,mat,part}); return geo; };
    const rr=(w,h,r)=>{ const s=new THREE.Shape(), x=-w/2, y=-h/2; s.moveTo(x+r,y); s.lineTo(x+w-r,y); s.quadraticCurveTo(x+w,y,x+w,y+r); s.lineTo(x+w,y+h-r); s.quadraticCurveTo(x+w,y+h,x+w-r,y+h); s.lineTo(x+r,y+h); s.quadraticCurveTo(x,y+h,x,y+h-r); s.lineTo(x,y+r); s.quadraticCurveTo(x,y,x+r,y); return s; };
    /* cos: base de zamac (78 × 55) amb vores bisellades */
    let g=new THREE.ExtrudeGeometry(rr(76,53,3),{depth:15,bevelEnabled:true,bevelThickness:1.2,bevelSize:1,bevelSegments:2,curveSegments:6}); g.translate(0,0,1.2); add(g,ZK,'zamak','body');
    /* plataforma frontal elevada amb xamfrà (on va l'etiqueta) */
    g=new THREE.ExtrudeGeometry(rr(70,43,2.5),{depth:5.5,bevelEnabled:true,bevelThickness:2.2,bevelSize:2.2,bevelSegments:1,curveSegments:4}); g.translate(0,0,17.4); add(g,ZK,'zamak','body');
    /* nervis verticals a banda i banda de la plataforma (aspecte de fosa) */
    for(const sx of [-1,1]){ g=new THREE.BoxGeometry(2.2,46,4); g.translate(sx*38.2,0,18.5); add(g,0xB3B8BC,'zamak','body'); }
    /* orelles de fixació posteriors amb forat de Ø4 */
    for(const sx of [-1,1]){
      const s=new THREE.Shape(); const x0=36*sx, x1=49*sx, hw=21, r=4;
      if(sx>0){ s.moveTo(x0,-hw); s.lineTo(x1-r,-hw); s.quadraticCurveTo(x1,-hw,x1,-hw+r); s.lineTo(x1,hw-r); s.quadraticCurveTo(x1,hw,x1-r,hw); s.lineTo(x0,hw); s.lineTo(x0,-hw); }
      else { s.moveTo(x0,-hw); s.lineTo(x0,hw); s.lineTo(x1+r,hw); s.quadraticCurveTo(x1,hw,x1,hw-r); s.lineTo(x1,-hw+r); s.quadraticCurveTo(x1,-hw,x1+r,-hw); s.lineTo(x0,-hw); }
      const h=new THREE.Path(); h.absarc(44*sx,0,2.1,0,Math.PI*2,true); s.holes.push(h);
      g=new THREE.ExtrudeGeometry(s,{depth:6,bevelEnabled:true,bevelThickness:0.5,bevelSize:0.4,bevelSegments:1,curveSegments:16}); g.translate(0,0,0.5); add(g,ZK,'zamak','body');
    }
    /* bosses dels connectors i connectors F femella (3 a dalt, 2 a baix; la posició central inferior del motlle porta un tap) */
    const thread=()=>{ const pts=[V2(3.3,0),V2(5.6,0),V2(5.6,1.2),V2(4.7,1.2)]; const n=8, p=0.8, y0=1.4;
      for(let i=0;i<n;i++){ pts.push(V2(4.45,y0+i*p)); pts.push(V2(4.85,y0+i*p+p*0.5)); } pts.push(V2(4.45,y0+n*p)); pts.push(V2(4.45,y0+n*p+0.3)); pts.push(V2(3.2,y0+n*p+0.3)); pts.push(V2(3.2,0.4));
      return new THREE.LatheGeometry(pts,28); };
    const V2=(x,y)=>new THREE.Vector2(x,y);
    const TOP=27.5, L=this.TIP-TOP-3.5;              // el connector sobresurt fins a ±38 mm
    for(const [side,xs] of [[1,[-24,0,24]],[-1,[-24,0,24]]]) for(const x of xs){
      const tr=new THREE.Matrix4().makeTranslation(x,side*(TOP+1.75),this.PORT_Z); const rot=new THREE.Matrix4().makeRotationZ(side>0?0:Math.PI);
      g=new THREE.BoxGeometry(12,3.5,15); g.applyMatrix4(tr); add(g,ZK,'zamak','body');                                    // boss de fosa
      const base=new THREE.Matrix4().makeTranslation(x,side*(TOP+3.5),this.PORT_Z).multiply(rot);
      if(side<0 && x===0){                                                                   // posició del motlle sense ús: tap de plàstic negre
        g=new THREE.CylinderGeometry(5.0,5.3,5.5,24); g.translate(0,2.75,0); g.applyMatrix4(base); add(g,0x1E1E1E,'plastic','cap');
        g=new THREE.CylinderGeometry(4.2,5.0,0.8,24); g.translate(0,5.9,0); g.applyMatrix4(base); add(g,0x262626,'plastic','cap');
        continue; }
      g=new THREE.CylinderGeometry(5.6,5.6,1.4,6); g.translate(0,0.7,0); g.applyMatrix4(base); add(g,NI,'nickel','port');   // femella hexagonal
      g=thread(); g.scale(1,L/8,1); g.applyMatrix4(base); add(g,NI,'nickel','port');                                           // cos roscat 3/8"
      g=new THREE.CylinderGeometry(3.15,3.15,0.6,20); g.translate(0,L-0.6,0); g.applyMatrix4(base); add(g,0xF0EFE8,'plastic','port'); // dielèctric
      g=new THREE.CylinderGeometry(0.75,0.75,0.7,12); g.translate(0,L-0.5,0); g.applyMatrix4(base); add(g,0x262626,'plastic','port');  // contacte central
    }
    /* etiqueta adhesiva */
    g=new THREE.PlaneGeometry(68,37); g.translate(0,0,25.12); add(g,0xFFFFFF,'label','label');
    return P;
  }
};

/* model fidel del mesclador TER + 2 SAT a mida real; cx, cy: centre del cos a la placa */
function buildMix740710(cx,cy){
  if(MODELS.mix.scene){                                                    // model glTF (models/mesclador.glb), del plànol CAD
    const MX='cap_mix', ms=placeModel('mix',MX,cx,cy,ZP);
    if(ms[0]) addProxy(ms[0],new THREE.BoxGeometry(0.11,0.08,0.04).translate(cx,cy,ZP+0.015));
    halo(ms[0], new THREE.BoxGeometry(0.1,0.06,0.025).translate(cx,cy,ZP+0.0125), RFN.eq);
    const q=n=>{ const v=modelPoint('mix',n); return V(cx+v.x,cy+v.y,ZP+v.z); };
    const fe=q('forat_e'), fd=q('forat_d');
    for(const f of [fe,fd]){ rCyl(MX,0.0034,0.0016,f.clone().add(V(0,0,0.0008)),V(0,0,1),0x9AA0A6,'steel',{seg:20});   // cargols de fixació
      const sl=rMesh(MX,new THREE.BoxGeometry(0.0044,0.0007,0.0006),0x50555A,'steel'); sl.position.copy(f).add(V(0,0,0.0017)); }
    return {I:{sa:q('sa'), ter:q('ter'), sb:q('sb')}, O:{a:q('oa'), c:q('oc'), b:q('ob')}, screwR:fd.clone().add(V(0,0,0.0017))};
  }
  const MX='cap_mix', k=0.001, M=new THREE.Matrix4().makeTranslation(cx,cy,ZP).multiply(new THREE.Matrix4().makeScale(k,k,k));
  const tex=MIX740710._tex || (MIX740710._tex=canvasTex(1320,720,g=>g.drawImage(MIX740710.labelCanvas(),0,0)));
  const bodies=[];
  for(const p of MIX740710.parts()){ p.geo.applyMatrix4(M);
    const m=rMesh(MX,p.geo,p.color, p.mat==='label' ? {roughness:0.55,metalness:0,map:tex} : p.mat, {cast:p.part!=='label'});
    if(p.part==='body') bodies.push(m); }
  for(const m of bodies.slice(0,2)) G.pick.push(m);
  halo(bodies[0], new THREE.BoxGeometry(0.102,0.059,0.029).translate(cx,cy,ZP+0.0135), RFN.eq);
  for(const sx of [-1,1]){ rCyl(MX,0.0034,0.0016,V(cx+sx*0.044,cy,ZP+0.0076),V(0,0,1),0x9AA0A6,'steel',{seg:20});
    const sl=rMesh(MX,new THREE.BoxGeometry(0.0044,0.0007,0.0006),0x50555A,'steel'); sl.position.set(cx+sx*0.044,cy,ZP+0.0086); }
  const P=(x,s)=>V(cx+x*k, cy+s*MIX740710.TIP*k, ZP+MIX740710.PORT_Z*k);
  const pi=MIX740710.ports.in, po=MIX740710.ports.out;
  return {I:{sa:P(pi.sa,1), ter:P(pi.ter,1), sb:P(pi.sb,1)}, O:{a:P(po.a,-1), c:P(po.c,-1), b:P(po.b,-1)}, screwR:V(cx+0.044,cy,ZP+0.0086)};
}
function buildCapVariant(v){
  SCOPE=VAR;
  const Z=V(0,0,1), DN=V(0,-1,0);
  const IN=Object.fromEntries(Object.entries(RFT.cinRoute).map(([k,route])=>{
    const {P,T}=route.at(-1), straight=v==='A'&&k==='sat'?0.095:0.053;
    return [k,[...route,P.at(-1).clone().addScaledVector(T.at(-1),straight)]];
  }));
  const inner=IN.tdt;
  /* port d'entrada d'un amplificador de FI: femella sempre (sense parabòlica queda lliure) + connector del cable (opcional) */
  const satPort=(el,cel,p,dir)=>{ fFemale(el,p,dir,{open:true}); return fMale(cel,p.clone().addScaledVector(dir,0.006),dir,cel); };
  /* sèrie T12 a mida real (catàleg Televes): mòdul 35 × 198 × 103 mm, font 70 × 198 × 92 mm, penjats d'un suport de paret.
     Y0: base dels equips; ZB: cara posterior; ZF: frontal dels mòduls; ZFF: frontal de les fonts. */
  const Y0=16.10, TH=0.198, Y1=Y0+TH, ZB=ZP+0.008, ZF=ZB+0.103, ZFF=ZB+0.092, DCY=Y0+0.088;
  /* ports F del frontal (plànol CAD del fabricant): centrats, dues entrades a dalt i dues sortides a baix separades 20 mm.
     El pont F de 48 mm (ref. 5074) uneix la boca superior d'un mòdul amb la inferior del següent: 35 × 20 mm, 29,7° (Z) */
  const PP={in1:[0,0.1665], in2:[0,0.1465], out1:[0,0.0515], out2:[0,0.0315]};
  const t12=(M,xc,lab,o={})=>{
    if(MODELS.t12.scene){                                                                                                      // model glTF (models/t12.glb)
      const ms=placeModel('t12',M,xc,Y0,ZB,{banda:o.band||0xF57C00});
      if(ms[0]) addProxy(ms[0],new THREE.BoxGeometry(0.036,TH+0.004,0.108).translate(xc,Y0+TH/2,ZB+0.052));
      halo(ms[0],new THREE.BoxGeometry(0.0352,TH+0.002,0.105).translate(xc,Y0+TH/2,ZB+0.0515),RFN.eq);
      rPlane(M,0.026,0.034,V(xc,Y0+0.112,ZF+0.0006),Z,textTex(lab,{w:104,h:136,fs:[24,30,20],bold:[true,true],bg:'#F4F4F2',fg:'#1A1A1A',border:'#9E9E9E',bw:3}));
    } else {
      const mb=rBox(M,xc-0.0172,xc+0.0172,Y0,Y1,ZB,ZF,o.col||0x1E1F22,'zamakDark',{pick:true,cast:true}); boxHalo(mb,RFN.eq);
      for(let k=0;k<8;k++) rBox(M,xc-0.0176,xc+0.0176,Y0+0.03+k*0.018,Y0+0.034+k*0.018,ZB+0.01,ZF-0.012,0x2A2B2F,'zamakDark');   // aletes de dissipació
      rBox(M,xc-0.0165,xc+0.0165,Y1-0.014,Y1-0.003,ZF,ZF+0.001,o.band||0xF57C00,'plastic');                                     // franja superior
      rPlane(M,0.026,0.008,V(xc,Y1-0.0085,ZF+0.0012),Z,textTex(['T12'],{w:104,h:32,size:26,bold:[true],bg:o.bandCss||'#F57C00',fg:'#1E1F22'}));
      rPlane(M,0.026,0.034,V(xc,Y0+0.112,ZF+0.0006),Z,textTex(lab,{w:104,h:136,fs:[24,30,20],bold:[true,true],bg:'#F4F4F2',fg:'#1A1A1A',border:'#9E9E9E',bw:3}));
      rCyl(M,0.0015,0.002,V(xc+0.010,Y0+0.135,ZF+0.001),Z,0x43A047,'plastic',{led:0x1B8F2E});
      rCyl(M,0.0035,0.003,V(xc-0.008,Y0+0.135,ZF+0.0015),Z,0xD0D3D6,'plastic');                                                  // ajust de guany
      for(const dx of [-0.008,0.008]) rBox(M,xc+dx-0.003,xc+dx+0.003,DCY-0.0025,DCY+0.0025,ZF,ZF+0.004,0x111111,'plastic');   // connectors de 24 V
    }
    /* ports: si el model porta objectes buits port_in1, port_in2, port_out1 i port_out2, s'agafen d'allà */
    const ports={}; for(const [k,[dx,dy]] of Object.entries(PP)){ const mp=modelPoint('t12','port_'+k); ports[k]=mp ? V(xc+mp.x,Y0+mp.y,ZB+mp.z) : V(xc+dx,Y0+dy,ZF); }
    return {xc,ports,M};
  };
  const fontBox=(x0,tag,left)=>{ const FN='cap_font';
    if(MODELS.font.scene){                                                                                                   // model glTF (models/font_t12.glb)
      const xc=x0+0.035, ms=placeModel('font',FN,xc,Y0,ZB);
      if(ms[0]) addProxy(ms[0],new THREE.BoxGeometry(0.072,TH+0.004,0.096).translate(xc,Y0+TH/2,ZB+0.047));
      halo(ms[0],new THREE.BoxGeometry(0.0702,TH+0.002,0.094).translate(xc,Y0+TH/2,ZB+0.046),RFN.dc);
      rPlane(FN,0.044,0.05,V(xc+0.00516,Y0+0.1165,ZFF+0.0012),Z,textTex([tag,'549812','24 V c.c. · 2,5 A','230 V ~ · 60 W','Classe II ▣'],{w:352,h:400,fs:[56,46,36,36,36],bold:[true,true],bg:'#202124',fg:'#ECEFF1'}));
      const d=modelPoint('font','dc'); return V(xc+d.x,Y0+d.y,ZB+d.z);
    }
    const fb=rBox(FN,x0,x0+0.07,Y0,Y1,ZB,ZFF,0x2A2C2F,'zamakDark',{pick:true,cast:true}); boxHalo(fb,RFN.dc);
    for(let i=0;i<9;i++) for(const x of [x0-0.0015,x0+0.0715]) rBox(FN,x-0.0015,x+0.0015,Y0+0.02+i*0.018,Y0+0.025+i*0.018,ZB+0.01,ZFF-0.01,0x3A3D41,'zamakDark');
    rBox(FN,x0+0.003,x0+0.067,Y1-0.014,Y1-0.003,ZFF,ZFF+0.001,0xF57C00,'plastic');
    rPlane(FN,0.026,0.008,V(x0+0.035,Y1-0.0085,ZFF+0.0012),Z,textTex(['T12'],{w:104,h:32,size:26,bold:[true],bg:'#F57C00',fg:'#1E1F22'}));
    rPlane(FN,0.058,0.072,V(x0+0.035,Y0+0.135,ZFF+0.0006),Z,textTex([tag,'549812','24 V c.c. · 2,5 A','230 V ~ · 60 W','Classe II ▣'],{w:232,h:288,fs:[36,30,24,24,24],bold:[true,true],bg:'#2A2C2F',fg:'#ECEFF1'}));
    rCyl(FN,0.0015,0.002,V(x0+0.035,Y0+0.185,ZFF+0.001),Z,0x43A047,'plastic',{led:0x1B8F2E});
    const sx = left ? x0+0.012 : x0+0.058, sy = DCM ? Y0+DCM.y : DCY;                                                           // a l'alçada dels mòduls
    rBox(FN,sx-0.006,sx+0.006,sy-0.0025,sy+0.0025,ZFF,ZFF+0.004,0x111111,'plastic');                                           // sortida de 24 V
    return V(sx,sy,ZFF+0.004); };
  const fontCord=(x,plugX,y)=>{ const pl=euroPlug('rits_cordo',plugX,16.06); cord('rits_cordo',[[x,Y0,ZB+0.04],[x,y,ZB+0.04],[x,y,-4.706],[plugX,y,-4.706],[plugX,y+0.02,-4.672],pl]); };
  /* latiguillos de 24 V entre mòduls veïns (bucle cap endavant, com a la instal·lació real) */
  const DCM=modelPoint('t12','dc'), DCO=DCM?0.0025:0.008;                     // connector d'alimentació del model glTF, si n'hi ha
  const dcp=m=>DCM ? V(m.xc+DCM.x,Y0+DCM.y,ZB+DCM.z) : V(m.xc,DCY,ZF+0.004);
  const dcChain=(pts)=>{ for(let i=0;i<pts.length-1;i++){ const a=pts[i], b=pts[i+1], sg=Math.sign(b.x-a.x)||1;
      const A=a.clone().add(V(i===0?0:DCO*sg,0,0)), B=b.clone().add(V(-DCO*sg,0,0));
      for(const [dy,col] of [[0.0016,0xC62828],[-0.0016,0x212121]]) polyR('cap_dc',[A.clone().add(V(0,dy,0)),A.clone().add(V(0.002*sg,dy,0.012)),B.clone().add(V(-0.002*sg,dy,0.012)),B.clone().add(V(0,dy,0))],0.0011,col,'pvc',{cr:0.005,hc:RFN.dc,pick:false});
      rBox('cap_dc',Math.min(A.x,B.x),Math.max(A.x,B.x),DCY-0.008,DCY+0.008,A.z,A.z+0.014,0x000000,{roughness:1,metalness:0},{opacity:0.0,pick:true}); } };
  /* suport de paret: dos perfils galvanitzats darrere dels equips */
  const rail=(x0,x1)=>{ for(const [ya,yb] of [[Y1-0.03,Y1-0.012],[Y0+0.012,Y0+0.03]]) rBox('cap_rail',x0,x1,ya,yb,ZP,ZB,0xC3C8CC,'galv',{pick:true,cast:true});
    for(const x of [x0+0.01,x1-0.01]) for(const yy of [Y1-0.021,Y0+0.021]) rHex('cap_rail',0.004,0.004,V(x,yy,ZB+0.002),Z,0x8D949A,'steel'); };
  /* mesclador MATV‑FI a mida real (98 × 65 × 27 mm): entrades a dalt, sortides a baix */
  const mixer=(x0,h,ins,outs,lines)=>{ const MX='cap_mix', y0=15.66, y1=y0+h, zc=ZP+0.0135, W=0.084;
    const b=rBox(MX,x0,x0+W,y0,y1,ZP,ZP+0.027,0xBFC4C8,'zamak',{pick:true,cast:true}); boxHalo(b,RFN.eq);
    for(const x of [x0-0.007,x0+W+0.007]){ rBox(MX,x-0.007,x+0.007,y0+h/2-0.01,y0+h/2+0.01,ZP,ZP+0.003,0xBFC4C8,'zamak'); rHex(MX,0.003,0.003,V(x,y0+h/2,ZP+0.0045),Z,0x8D949A,'steel'); }
    rPlane(MX,W-0.01,h-0.016,V(x0+W/2,y0+h/2,ZP+0.0273),Z,textTex(lines,{w:512,h:Math.round(512*(h-0.016)/(W-0.01)),fs:lines.map((_,i)=>i===0?58:40),bold:[true],bg:'#C9CDD1',fg:'#263238'}));
    rHex(MX,0.0045,0.003,V(x0+W-0.01,y1-0.01,ZP+0.0285),Z,0xC0C3C6,'nickel');                   // cargol de terra
    const I={}, O={}; for(const [k,x] of ins) I[k]=V(x,y1,zc); for(const [k,x] of outs) O[k]=V(x,y0,zc);
    return {I,O,earth:V(x0+W-0.01,y1-0.01,ZP+0.03)}; };
  /* cable de distribució dins del RITS: de la sortida fins al tub corrugat de sortida */
  const bajant=(c,start,via,from)=>{ const bore=RFT.out[c], p=bore.P[0];
    rCable(`xd_rtv_${c}_r`,'xd_rtv',[start,...via,[p.x,15.55,p.z],bore],c==='a'?WH:PE,'pvc',
      {from,to:'canal_principal',via:'rits_corr_out',tram:'dist',hc:RFN.dist});
    cableTag('xd_rtv',V(p.x,15.505,RZ+0.002),V(c==='a'?-1:1,0,0),c==='a'?'Distribució 1':'Distribució 2'); };
  const jump=(key,pts,from,to)=>rCable(key,'cap_jump',pts,WH,'pvc',{from,to,cr:0.02});
  /* arribada d'un cable a un connector frontal (des de dalt i per davant) */
  const arrive=(p,yTop,depth=0.04)=>[[p.x,yTop,p.z+depth],[p.x,p.y,p.z+depth],p];   // tram frontal per a una corba de 33 mm

  if(v==='A'){
    /* ---- centraleta programable amb FI (AVANT 12 PRO SAT, 532204): 201 × 120 × 42 mm ---- */
    const A='cap_avant', ZFA=ZP+0.042, zc=ZP+0.021, GR=0xC5CACE, AV=!!MODELS.avant.scene;
    /* punt d'un objecte buit del model glTF (models/avant.glb), o el valor per defecte del model procedural */
    const ap=(n,fb)=>{ const q=modelPoint('avant',n); return q ? V(1.45+q.x,16.30+q.y,ZP+q.z) : fb; };
    if(AV){
      const ms=placeModel('avant',A,1.45,16.30,ZP);
      if(ms[0]) addProxy(ms[0],new THREE.BoxGeometry(0.205,0.125,0.048).translate(1.45,16.30,ZP+0.022));
      halo(ms[0],new THREE.BoxGeometry(0.204,0.124,0.044).translate(1.45,16.30,ZP+0.021),RFN.eq);
    } else {
      const body=rBox(A,1.3825,1.5175,16.25,16.35,ZP,ZFA,GR,'zamak',{pick:true,cast:true}); boxHalo(body,RFN.eq);
      for(const x0 of [1.3495,1.5175]){ const fl=rBox(A,x0,x0+0.033,16.24,16.36,ZP,ZP+0.035,GR,'zamak',{pick:true,cast:true}); boxHalo(fl,RFN.eq);
        for(const y of [16.25,16.35]) rCyl(A,0.00375,0.002,V(x0+0.0165,y,ZP+0.036),Z,0x55595D,'steel'); }
      for(let i=0;i<13;i++) rBox(A,1.390+i*0.0064,1.393+i*0.0064,16.2575,16.3425,ZFA,ZFA+0.006,GR,'zamak',{cast:true});   // aletes
      rPlane(A,0.0375,0.08,V(1.499,16.30,ZFA+0.0003),Z,textTex(['AVANT 12','PRO SAT','','532204'],{w:150,h:320,fs:[30,24,10,22],bold:[true,true],bg:'#C9CED2',fg:'#263238'}));
      rCyl(A,0.0095,0.005,V(1.499,16.285,ZFA+0.0025),Z,0xF57C00,'plastic',{seg:24});
      rPlane(A,0.125,0.01,V(1.45,16.346,ZFA+0.0063),Z,textTex(['1   2   3   4 · VHF+UHF   SAT'],{w:512,h:40,size:28,bg:'#C9CED2',fg:'#263238'}));
      rPlane(A,0.125,0.01,V(1.45,16.254,ZFA+0.0063),Z,textTex(['POWER      FM   TV   TV+SAT'],{w:512,h:40,size:26,bg:'#C9CED2',fg:'#263238'}));
      rCyl(A,0.0015,0.002,V(1.418,16.2625,ZFA+0.0065),Z,0x43A047,'plastic',{led:0x1B8F2E});
      rHex(A,0.004,0.004,V(1.534,16.285,ZP+0.037),Z,0xC0C3C6,'nickel');                     // cargol de terra
      rBox(A,1.390,1.404,16.244,16.25,zc-0.005,zc+0.005,0x2B2B2B,'plastic');
    }
    const ins=['in1','in2','in3','in4'].map((n,i)=>ap(n,V([1.4385,1.4555,1.4725,1.4895][i],16.35,zc)));
    const inEnd=fMale(A,ins[0],UP), dabEnd=fMale(A,ins[1],UP);
    for(let i=2;i<4;i++) fLoad(A,ins[i],UP,true);
    const sp=ap('sat',V(1.5065,16.35,zc));
    const satEnd=AV ? fMale('cab_sat_int',sp,UP,'cab_sat_int') : satPort(A,'cab_sat_int',sp,UP);   // entrada SAT (FI integrada); el model ja porta la femella
    const fmEnd=fMale(A,ap('fm',V(1.4725,16.25,zc)),DN);
    const tvEnd=fMale(A,ap('tv',V(1.4895,16.25,zc)),DN);                               // sortida TV (només terrestre)
    const tsEnd=fMale(A,ap('tvsat',V(1.5065,16.25,zc)),DN);                            // sortida TV+SAT
    /* cable de 230 V: clavilla C7 endollada a la presa «vuit» (C8) del lateral inferior */
    const pw=ap('power',V(1.397,16.244,zc));
    rBox('rits_cordo',pw.x-0.0075,pw.x+0.0075,pw.y-0.019,pw.y,pw.z-0.0065,pw.z+0.0065,0x1E1E1E,'rubber',{cast:true,pick:true});
    const pl=euroPlug('rits_cordo',0.70,16.06);
    cord('rits_cordo',[[pw.x,pw.y-0.019,pw.z],[pw.x,15.93,pw.z],[pw.x,15.93,-4.706],[0.70,15.93,-4.706],[0.70,15.95,-4.672],pl]);
    const top=(p)=>[[p.x,16.42,p.z],p];
    rCable('capt_in','cab_capt_int',[...inner,...top(inEnd)],WH,'pvc',{from:'rits_ff',to:'cap_avant',via:'rits_corr_in'});
    cableTag('cab_capt_int',V(inEnd.x,16.40,inEnd.z),V(-1,0,0),'TDT → entrada 1');
    rCable('dab_in','cab_dab_int',[...IN.dab,...top(dabEnd)],WH,'pvc',{from:'rits_ff',to:'cap_avant',via:'rits_corr_in'});
    rCable('fm_in','cab_fm_int',[...IN.fm,[1.31,16.42,-4.606],[1.31,16.15,-4.655],[fmEnd.x,16.15,fmEnd.z],fmEnd],WH,'pvc',{from:'rits_ff',to:'cap_avant',via:'rits_corr_in'});
    cableTag('cab_fm_int',V(1.31,16.30,-4.628),V(-1,0,0),'FM → entrada FM');
    rCable('sat_in','cab_sat_int',[...IN.sat,[1.49,16.445,-4.625],[satEnd.x,16.405,satEnd.z],satEnd],WH,'pvc',{from:'rits_ff',to:'cap_avant',via:'rits_corr_in'});
    cableTag('cab_sat_int',V(satEnd.x,16.40,satEnd.z),V(1,0,0),'SAT A → entrada SAT');
    /* segon amplificador de FI amb la seva font */
    rail(1.605,1.73);
    const fdc=fontBox(1.615,'Font');
    const fi=t12('cap_fi_2',1.7025,['FI','SAT B','508012'],{band:0x1565C0,bandCss:'#1565C0'});
    dcChain([fdc,dcp(fi)]);
    fontCord(1.65,0.58,15.90);
    const fiIn=satPort('cap_fi_2','cab_sat2_int',fi.ports.in1,Z);
    rCable('satb_in','cab_sat2_int',[...IN.sat2,[1.62,16.52,-4.62],...arrive(fiIn,16.40)],WH,'pvc',{from:'rits_ff',to:'cap_fi_2',via:'rits_corr_in',cr:0.02});
    cableTag('cab_sat2_int',V(fiIn.x,16.38,fiIn.z+0.03),V(1,0,0),'SAT B → FI 2',V(0,1,-1).normalize());
    const fiOut=fMale('cap_fi_2',fi.ports.out1,Z);
    /* mesclador MATV‑FI (745210) */
    const mx=mixer(2.258,0.065,[['terr',2.28],['sat',2.32]],[['out',2.30]],['745210','TERR        SAT','MATV + FI','OUT']);
    const mT=fMale('cap_mix',mx.I.terr,UP), mS=fMale('cap_mix',mx.I.sat,UP), mO=fMale('cap_mix',mx.O.out,DN);
    jump('cap_jump',[tvEnd,[tvEnd.x,16.17,zc],[1.55,16.05,-4.68],[2.20,15.86,-4.68],[mT.x,15.80,mT.z],mT],'cap_avant','cap_mix');
    cableTag('cap_jump',V(1.90,15.955,-4.68),V(0,-1,0),'TV → TERR',V(1,0,0),'cap_jump');
    jump('cap_jump_fi',[fiOut,[fiOut.x,fiOut.y,fiOut.z+0.05],[fiOut.x,16.04,fiOut.z+0.05],[2.30,15.92,-4.62],[mS.x,15.80,mS.z],mS],'cap_fi_2','cap_mix');
    cableTag('cap_jump',V(2.12,15.95,-4.60),V(0,-1,0),'FI 2 → SAT',V(1,0,-0.3).normalize(),'cap_jump_fi');
    /* cables de distribució: 1 directe de la centraleta (TV+SAT), 2 del mesclador */
    bajant('a',tsEnd,[[tsEnd.x,16.18,tsEnd.z],[1.61,15.92,-4.59],[2.16,15.58,RZ]],'cap_avant');
    bajant('b',mO,[[mO.x,mO.y-0.035,mO.z]],'cap_mix');
    { const ea=ap('terra',null);                                                         // born de terra de la centraleta
      if(ea) bond([[0.35,17.164,-4.700],[0.35,16.90,-4.688],[ea.x,16.90,-4.688],[ea.x,16.37,-4.700],[ea.x,ea.y+0.006,ea.z+0.003],[ea.x,ea.y+0.003,ea.z+0.001]]);
      else bond([[0.35,17.164,-4.700],[0.35,16.90,-4.688],[1.534,16.90,-4.688],[1.534,16.40,-4.688],[1.534,16.38,ZP+0.044],[1.534,16.295,ZP+0.044],[1.534,16.288,ZP+0.040]]); }
    bond([[0.20,17.164,-4.700],[0.20,15.80,-4.700],[2.34,15.80,-4.700],[2.34,15.74,-4.700],[mx.earth.x,mx.earth.y,mx.earth.z-0.002]]);
    symSprite(A,V(1.45,16.48,-4.60),'〰 RF','#8D5A1A',0.16);
    symSprite('cap_font',V(1.65,16.40,-4.55),'24 V c.c.','#E65100',0.20);
    symSprite('rits_cordo',V(1.00,15.86,-4.62),'⚡ 230 V c.a. · classe II','#C62828',0.30);
  } else {
    /* ---- capçalera de monocanals T12: F1 · FI 1 · FI 2 · TDT 10‑1 · DAB · FM · F2 ----
       Els mòduls de TDT es munten de dreta a esquerra (TDT 1 al costat de la DAB): així l'entrada superior lliure de la
       cadena en Z és la del TDT 1, on va el filtre LTE/5G, i la inferior lliure del TDT 10 es tanca amb una càrrega. */
    rail(1.38,2.05);
    const f1=fontBox(1.40,'Font 1',false), f2=fontBox(1.96,'Font 2',true);
    fontCord(1.43,0.58,15.93); fontCord(2.00,0.70,15.96);
    const XC=j=>1.4875+0.035*j;
    const M=[];
    M.push(t12('cap_fi_1',XC(0),['FI','SAT A','508012'],{band:0x1565C0,bandCss:'#1565C0'}));
    M.push(t12('cap_fi_2',XC(1),['FI','SAT B','508012'],{band:0x1565C0,bandCss:'#1565C0'}));
    for(let i=10;i>=1;i--) M.push(t12(`cap_t12_${i}`,XC(12-i),['UHF',`C${TDTCH[i-1]}`,'509812']));
    M.push(t12('cap_t12_dab',XC(12),['DAB','BIII','509012']));
    M.push(t12('cap_t12_fm',XC(13),['FM','87‑108','509012']));
    const TD=M.slice(2,12), TER=M.slice(2,14);                                        // TD: TDT 10 … TDT 1 (d'esquerra a dreta)
    /* alimentació: font 1 → FI 1, FI 2, TDT 10‑6; font 2 → FM, DAB, TDT 1‑5 */
    dcChain([f1,...M.slice(0,7).map(dcp)]); dcChain([f2,...M.slice(7,14).reverse().map(dcp)]);
    /* ponts F de 48 mm en Z (ref. 5074): de l'entrada/sortida superior d'un mòdul a la inferior del mòdul de la dreta */
    const bridge=(a,b)=>{ const PB='cap_ponts';
      const e=[a,b].map(p=>{ rHex(PB,0.0056,0.006,p.clone().addScaledVector(Z,0.003),Z,NI,'nickel');             // virolla del connector F ràpid
        rCyl(PB,0.0048,0.012,p.clone().addScaledVector(Z,0.012),Z,0xB5BABE,'zamak'); return p.clone().addScaledVector(Z,0.021); });
      const d=e[1].clone().sub(e[0]), mid=e[0].clone().add(e[1]).multiplyScalar(0.5);
      const bar=rMesh(PB,new THREE.BoxGeometry(d.length(),0.009,0.007),0xA9AEB3,'zamak',{cast:true}); bar.position.copy(mid); bar.rotation.z=Math.atan2(d.y,d.x); G.pick.push(bar); boxHalo(bar,RFN.capt);
      for(const p of e) rCyl(PB,0.0045,0.007,p,Z,0xA9AEB3,'zamak'); };
    for(let t=0;t<TD.length-1;t++) bridge(TD[t].ports.in1,TD[t+1].ports.in2);
    fLoad(TD[0].M,TD[0].ports.in2,Z,true);                                            // entrada lliure del TDT 10
    for(let t=0;t<TER.length-1;t++) bridge(TER[t].ports.out1,TER[t+1].ports.out2);
    fLoad(TER[0].M,TER[0].ports.out2,Z,false);                                        // sortida lliure del TDT 10
    const gOut=fMale('cap_t12_fm',TER[11].ports.out1,Z);                              // sortida MATV
    /* filtre LTE/5G (403201, 49 × 33 × 23 mm) endollat a l'entrada superior del TDT 1 */
    const FL='cap_filtre', fp=TD[9].ports.in1, fy=fp.y+0.004;
    rHex(FL,0.0068,0.0085,fp.clone().addScaledVector(Z,0.0078),Z,NI,'nickel');
    const flb=rBox(FL,fp.x-0.0165,fp.x+0.0165,fy-0.0115,fy+0.0115,fp.z+0.012,fp.z+0.061,0xC0C5C9,'zamak',{pick:true,cast:true}); boxHalo(flb,RFN.eq);
    rPlane(FL,0.03,0.02,V(fp.x,fy,fp.z+0.0612),Z,textTex(['LTE/5G','403201','≤694 MHz'],{w:150,h:100,fs:[30,24,22],bold:[true],bg:'#C0C5C9',fg:'#263238'}));
    const fOut=fMale(FL,fp.clone().addScaledVector(Z,0.061),Z);
    rCable('capt_in','cab_capt_int',[...inner,[1.46,16.424,-4.59],...arrive(fOut,16.375)],WH,'pvc',{from:'rits_ff',to:'cap_filtre',via:'rits_corr_in'});
    cableTag('cab_capt_int',V(fOut.x,16.40,-4.56),V(-1,0,0),'TDT → filtre → TDT 1',V(0,1,0));
    /* DAB i FM: entrada pròpia des de la seva antena */
    const dEnd=fMale('cap_t12_dab',M[12].ports.in1,Z), mEnd=fMale('cap_t12_fm',M[13].ports.in1,Z);
    fLoad('cap_t12_dab',M[12].ports.in2,Z,true); fLoad('cap_t12_fm',M[13].ports.in2,Z,true);
    rCable('dab_in','cab_dab_int',[...IN.dab,[1.52,16.46,-4.56],...arrive(dEnd,16.37)],WH,'pvc',{from:'rits_ff',to:'cap_t12_dab',via:'rits_corr_in'});
    rCable('fm_in','cab_fm_int',[...IN.fm,[1.51,16.47,-4.66],...arrive(mEnd,16.39)],WH,'pvc',{from:'rits_ff',to:'cap_t12_fm',via:'rits_corr_in'});
    cableTag('cab_dab_int',V(dEnd.x,16.36,dEnd.z+0.03),V(-1,0,0),'DAB',V(0,1,0));
    cableTag('cab_fm_int',V(mEnd.x,16.36,mEnd.z+0.03),V(1,0,0),'FM',V(0,1,0));
    /* amplificadors de FI: entrada des de l'LNB (si hi ha parabòlica) */
    const aIn=satPort('cap_fi_1','cab_sat_int',M[0].ports.in1,Z), bIn=satPort('cap_fi_2','cab_sat2_int',M[1].ports.in1,Z);
    rCable('sat_in','cab_sat_int',[...IN.sat,[1.32,16.46,-4.57],...arrive(aIn,16.39)],WH,'pvc',{from:'rits_ff',to:'cap_fi_1',via:'rits_corr_in'});
    rCable('satb_in','cab_sat2_int',[...IN.sat2,[1.35,16.43,-4.506],...arrive(bIn,16.36,0.075)],WH,'pvc',{from:'rits_ff',to:'cap_fi_2',via:'rits_corr_in'});
    cableTag('cab_sat_int',V(aIn.x,16.41,aIn.z+0.03),V(-1,0,0),'SAT A',V(0,1,0));
    cableTag('cab_sat2_int',V(bIn.x,16.39,bIn.z+0.03),V(1,0,0),'SAT B',V(0,1,0));
    const aOut=fMale('cap_fi_1',M[0].ports.out1,Z), bOut=fMale('cap_fi_2',M[1].ports.out1,Z);
    /* mesclador TERR + 2 SAT (740710) */
    const mx=buildMix740710(2.30,15.696);
    const mp=(p,dir)=>fMale('cap_mix',p.clone().addScaledVector(dir,-0.006),dir);      // connector F mascle roscat al port femella
    const mT=mp(mx.I.ter,UP), mA=mp(mx.I.sa,UP), mB=mp(mx.I.sb,UP);
    const oA=mp(mx.O.a,DN), oB=mp(mx.O.b,DN);
    jump('cap_jump',[gOut,[gOut.x,gOut.y,gOut.z+0.05],[gOut.x,16.06,gOut.z+0.05],[2.20,15.92,-4.64],[mT.x,15.80,mT.z],mT],'cap_t12_fm','cap_mix');
    cableTag('cap_jump',V(2.13,15.94,-4.63),V(0,-1,0),'MATV → TER',V(1,0,-0.3).normalize(),'cap_jump');
    jump('cap_jump_fia',[aOut,[aOut.x,aOut.y,aOut.z+0.05],[aOut.x,16.07,aOut.z+0.05],[1.60,16.04,-4.60],[2.20,15.95,-4.64],[mA.x,15.80,mA.z],mA],'cap_fi_1','cap_mix');
    jump('cap_jump_fib',[bOut,[bOut.x,bOut.y,bOut.z+0.05],[bOut.x,16.055,bOut.z+0.05],[1.62,16.025,-4.62],[2.25,15.935,-4.66],[mB.x,15.80,mB.z],mB],'cap_fi_2','cap_mix');
    cableTag('cap_jump',V(1.56,16.045,-4.60),V(0,-1,0),'FI 1 → SAT/A',V(1,0,0),'cap_jump_fia');
    /* cables de distribució: SAT/A + TER → cable 1 (blanc), SAT/B + TER → cable 2 (negre) */
    bajant('a',oA,[[oA.x,oA.y-0.035,oA.z]],'cap_mix');
    bajant('b',oB,[[oB.x,oB.y-0.035,oB.z]],'cap_mix');
    bond([[0.35,17.164,-4.700],[0.35,16.90,-4.686],[2.04,16.90,-4.686],[2.04,16.29,-4.70],[2.04,16.277,ZB+0.004]]);
    /* connexió equipotencial: terminal d'anella sota el cargol de fixació dret del mesclador */
    bond([[0.20,17.164,-4.700],[0.20,15.58,-4.700],[2.42,15.58,-4.700],[2.42,15.68,-4.700],[2.36,15.696,ZP+0.006],[mx.screwR.x+0.003,mx.screwR.y,ZP+0.0068]]);
    { const t=rMesh('rits_equip',new THREE.TorusGeometry(0.004,0.0011,8,20),0xC98A3A,'copper'); t.position.set(mx.screwR.x,mx.screwR.y,ZP+0.0068); }
    symSprite('cap_t12_5',V(1.72,16.48,-4.55),'〰 RF','#8D5A1A',0.16);
    symSprite('cap_font',V(1.435,16.40,-4.55),'24 V c.c.','#E65100',0.20); symSprite('cap_font',V(1.995,16.40,-4.55),'24 V c.c.','#E65100',0.20);
    symSprite('rits_cordo',V(0.80,15.86,-4.62),'⚡ 230 V c.a. · classe II','#C62828',0.30);
  }
  SCOPE=null; CAPBUILT=v;
}
let CAPBUILT=null;
function clearScope(){
  const rm=new Set(VAR.meshes);
  for(const m of VAR.meshes){ if(m.parent) m.parent.remove(m); m.traverse(o=>{ if(o.geometry&&!o.userData.sharedGeometry) o.geometry.dispose(); if(o.material && o.material!==proxyMat) o.material.dispose(); }); }
  let removed=0;
  G.meshes=G.meshes.filter((m,i)=>{ if(!rm.has(m)) return true; if(i<OCC.n) removed++; return false; });
  OCC.n-=removed;
  for(const c of OCC.cs||[]) c.items=c.items.filter(m=>!rm.has(m));
  for(let i=SMALL_MESHES.length-1;i>=0;i--) if(rm.has(SMALL_MESHES[i])) SMALL_MESHES.splice(i,1);
  for(const k of Object.keys(G.byEl)){ const a=G.byEl[k].filter(m=>!rm.has(m)); if(a.length) G.byEl[k]=a; else delete G.byEl[k]; }
  G.pick=G.pick.filter(p=>!rm.has(p) && !rm.has(p.parent));
  G.lids=G.lids.filter(m=>!rm.has(m));
  const ex=new Set(VAR.extra);
  for(const s of VAR.extra){ if(s.parent) s.parent.remove(s); if(s.isSprite) s.material.dispose(); }
  RG.sprites=RG.sprites.filter(s=>!ex.has(s)); RG.halos=RG.halos.filter(s=>!ex.has(s));
  for(const k of VAR.keys) delete G.cables[k];
  VAR.meshes=[]; VAR.keys=[]; VAR.extra=[];
}

/* =====================================================================
   ESTAT, INTERFÍCIE I LLUM DEL RITS
   ===================================================================== */
function buildRITS(){ ritsMats(); buildRITSRoom(); buildRITSEntry(); buildCapVariant(S.cap); }
const ritsBad = id => !!(id && EL[id] && EL[id].variant && EL[id].variant!==S.cap);
function inRits(id){ if(!id||!EL[id]) return false; if(id==='rits'||id==='rits_porta') return true; let p=EL[id].parent; while(p){ if(p==='rits') return true; p=EL[p].parent; } return false; }
function setCap(v){
  if(v===S.cap && (!sceneReady||CAPBUILT===v)) return;
  S.cap=v;
  if(sceneReady){ clearScope(); withRoot(RITS_ROOT,()=>buildCapVariant(v)); }
  if(ritsBad(S.selected)) S.selected='capcalera';
  if(ritsBad(S.hover)) S.hover=null;
  S.related=new Set([...S.related].filter(x=>!ritsBad(x)));
  if(S.ritsHl) S.related=ritsHlSet(S.ritsHl);
  for(const n of NAV.stack) if(ritsBad(n.selected)) n.selected='capcalera';
  applyVisibility(); renderInfo(); needLabels=true;
  if(sceneReady){ shadowRefresh(); if(v==='B') loadCapMixer(); }
  const st=$('#statusNav'); if(st) st.textContent = `Capçalera canviada: ${v==='A'?'centraleta programable amb FI':'amplificadors monocanal'}. S'han reconstruït els equips i les connexions.`;
}
function ritsHlSet(k){
  if(k==='in') return new Set(['cab_capt','cab_dab','cab_fm','cab_sat','cab_sat2','canal_enllac_sup','reg_enllac_sup','rits_ff','cab_capt_int','cab_dab_int','cab_fm_int','cab_sat_int','cab_sat2_int','rits_corr_in','cap_fi_2', ...(S.cap==='A'?['cap_avant']:['cap_filtre','cap_t12_1','cap_t12_dab','cap_t12_fm','cap_fi_1'])]);
  return new Set(['cap_mix','cap_jump','xd_rtv','rits_corr_out','canal_principal', ...(S.cap==='A'?['cap_avant']:[])]);
}
function ritsVisibility(){
  const did=S.ritsLook==='did';
  for(const s of RG.sprites){ const e=EL[s.userData.el]; s.visible = did && elVisible(e) && (G.byEl[s.userData.el]||[]).some(m=>m.visible); }
  for(const h of RG.halos) h.visible = did;
}
function shadowRefresh(){
  if(!renderer) return;
  const T=gfxT(), lum=S.ritsLight&&T.post;                       // la lluminària del RITS té ombra pròpia
  renderer.shadowMap.enabled=T.near>0; if(RG.spot){ RG.spot.visible=S.ritsLight; RG.spot.castShadow=lum; RG.spot.shadow.autoUpdate=false; RG.spot.shadow.needsUpdate=true; }
  gfxShadowsDirty(); invalidate();
}
function setRitsLight(on){
  S.ritsLight=on; if(RG.spot){ RG.spot.intensity = on ? 16 : 0; }
  shadowRefresh(); applyMaterials(); renderInfo();
}
function ritsInterior(){
  if(!sceneReady){ if(renderer) pendingView='ritsIn'; return; }
  navPush(); setOpen('rits',true); S.ritsRoof=true;
  if(!['oberta','ict','transp'].includes(S.mode)) S.mode='oberta';
  for(const k of ['recintes','equips','punts','xarxes','canalitzacions','registres']) S.layers[k]=true;
  if(S.svc!=='all' && S.svc!=='rtv') S.svc='all';
  syncControls(); applyVisibility(); renderInfo();
  const v=VIEWS.ritsIn(); flyTo(v.p,v.t);
}
function ritsCardHTML(id){
  const open = id==='rits'||id==='capcalera'||id==='rits_porta';
  const b=(act,on,t1,t0)=>`<button data-ract="${act}" aria-pressed="${!!on}" class="${on?'on':''}">${on?t0:t1}</button>`;
  return `<details class="card ritscfg" ${open?'open':''}><summary><b>Configuració del ${CFG.rits}</b></summary>
   <fieldset><legend>Tipus de capçalera</legend>
    <label class="opt"><input type="radio" name="ritsCap" value="A" ${S.cap==='A'?'checked':''}> Centraleta programable amb FI <span class="muted small">(exemple: Televes AVANT 12 PRO SAT, ref. 532204 · 2n amplificador de FI i mesclador 745210)</span></label>
    <label class="opt"><input type="radio" name="ritsCap" value="B" ${S.cap==='B'?'checked':''}> Amplificadors monocanal <span class="muted small">(exemple: Televes T12 · 10 de TDT, DAB, FM, 2 de FI i mesclador 740710)</span></label></fieldset>
   <div class="small" style="margin:6px 0 2px"><b>Vista</b></div>
   <div class="actions" style="margin-top:2px"><button data-ract="view" class="primary">Interior del ${CFG.rits}</button>
    ${b('door',isOpen('rits'),'Obrir la porta','Tancar la porta')}${b('roof',S.ritsRoof,'Retirar el sostre','Recuperar el sostre')}${b('front',S.ritsFront,'Retirar la paret frontal','Recuperar la paret frontal')}</div>
   <div class="small" style="margin:6px 0 2px"><b>Observar</b></div>
   <div class="actions" style="margin-top:2px">${b('light',S.ritsLight,'Encendre llum','Apagar llum')}${b('cut',S.ritsCut,'Obrir un tram de corrugat','Tancar el tram de corrugat')}
    <button data-ract="xray" aria-pressed="${S.ritsXray}" class="${S.ritsXray?'on':''}">Veure cables a través dels tubs</button>
    <button data-ract="hlIn" aria-pressed="${S.ritsHl==='in'}" class="${S.ritsHl==='in'?'on':''}">Destacar entrada des de les antenes</button>
    <button data-ract="hlOut" aria-pressed="${S.ritsHl==='out'}" class="${S.ritsHl==='out'?'on':''}">Destacar sortides de distribució</button></div>
   <fieldset><legend>Representació</legend>
    <label class="opt"><input type="radio" name="ritsLook" value="real" ${S.ritsLook==='real'?'checked':''}> Aparença real</label>
    <label class="opt"><input type="radio" name="ritsLook" value="did" ${S.ritsLook==='did'?'checked':''}> Identificació didàctica <span class="muted small">(contorns i símbols: 〰 RF · ⚡ 230 V c.a. · 24 V c.c. · ⊥ terra)</span></label></fieldset>
   <p class="small muted" style="margin-bottom:0">El recinte, els equips, els connectors i els cables de dins són a escala real. Models d'equips: exemples comercials documentats, no una recomanació.</p>
  </details>`;
}
function ritsAction(a){
  if(a==='view') ritsInterior();
  if(a==='door'){ setOpen('rits',!isOpen('rits')); applyVisibility(); }
  if(a==='roof'){ S.ritsRoof=!S.ritsRoof; applyVisibility(); }
  if(a==='front'){ S.ritsFront=!S.ritsFront; applyVisibility(); }
  if(a==='light'){ setRitsLight(!S.ritsLight); return; }
  if(a==='cut'){ S.ritsCut=!S.ritsCut; applyVisibility(); }
  if(a==='xray'){ S.ritsXray=!S.ritsXray; applyMaterials(); }
  if(a==='hlIn'||a==='hlOut'){ const k=a==='hlIn'?'in':'out';
    if(S.ritsHl===k){ S.ritsHl=null; S.related=new Set(); }
    else { S.ritsHl=k; S.related=ritsHlSet(k); S.ritsXray=true; for(const r of S.related) ensureVisible(r);
      frameEl(k==='in'?['reg_enllac_sup','rits_corr_in',...(S.cap==='A'?['cap_avant']:['cap_t12_1'])]:['cap_mix','rits_corr_out']); }
    applyVisibility(); needLabels=true; }
  renderInfo();
}

/* =====================================================================
   SISTEMA DE CAPTACIÓ A LA COBERTA
   Torre triangular de gelosia (6 m), màstil, tres tirants a 120°,
   antenes TDT, DAB i FM, parabòlica offset amb LNB i 5 coaxials.
   La geometria repetitiva es fusiona en poques malles (lleugera).
   ===================================================================== */
const ANT={TX:-4.6, TZ:-3.5, Y0:15.0, Y1:21.0, RL:0.104, RM:0.0225, yG:19.88, yT:24.80, yD:22.95, yF:21.45, RG:2.8,
  dish:{az:240, stub:0.235, y:16.0}, info:{}, cab:{}};
/* punts dels models (x, y amunt, z cap endavant) per si no es poden carregar */
const ANTP={antUhf:{f:[0.045,-0.072,0.338]}, antDab:{f:[0.057,-0.048,0.278]}, antFm:{f:[0.045,-0.058,0.104]}, lnb:{f1:[0,-0.0835,-0.076], f2:[0,-0.0835,-0.1035]},
  parab:{centre:[0,0,0.132], focus:[0,-0.109,0.622], brac0:[0,-0.292,0.244], brac1:[0,-0.179,0.651]}};
const ANT_GALV=0xB7BDC2, ANT_ALU=0xD5D9DC, ANT_OR=0xF07A1A, ANT_GUY=0xD3D7DA, ANT_YEL=0xF2C230;
const agV = p => Array.isArray(p) ? V(...p) : p;
function agSeg(a,b,r,seg=6){ a=agV(a); b=agV(b); const d=b.clone().sub(a), L=d.length();
  const g=new THREE.CylinderGeometry(r,r,L,seg,1,false);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP,d.normalize()));
  const m=a.clone().add(b).multiplyScalar(0.5); g.translate(m.x,m.y,m.z); return g; }
function agBox(c,w,h,d,q){ const g=new THREE.BoxGeometry(w,h,d); if(q) g.applyQuaternion(q); c=agV(c); g.translate(c.x,c.y,c.z); return g; }
function agMerge(list){
  let nv=0, ni=0; for(const g of list){ nv+=g.attributes.position.count; ni+=g.index?g.index.count:g.attributes.position.count; }
  const pos=new Float32Array(nv*3), nor=new Float32Array(nv*3), uv=new Float32Array(nv*2), idx=new Uint32Array(ni);
  let ov=0, oi=0;
  for(const g of list){ const p=g.attributes.position, n=g.attributes.normal, u=g.attributes.uv;
    pos.set(p.array,ov*3); nor.set(n.array,ov*3); if(u) uv.set(u.array,ov*2);
    if(g.index){ const a=g.index.array; for(let i=0;i<a.length;i++) idx[oi+i]=a[i]+ov; oi+=a.length; }
    else { for(let i=0;i<p.count;i++) idx[oi+i]=ov+i; oi+=p.count; }
    ov+=p.count; g.dispose(); }
  const G2=new THREE.BufferGeometry();
  G2.setAttribute('position',new THREE.BufferAttribute(pos,3)); G2.setAttribute('normal',new THREE.BufferAttribute(nor,3)); G2.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  G2.setIndex(new THREE.BufferAttribute(idx,1)); G2.computeBoundingSphere(); G2.computeBoundingBox(); return G2;
}
function agMesh(el, list, color, mat, o={}){ const m=rMesh(el, agMerge(list), color, mat, Object.assign({cast:true},o)); if(o.pick!==false) G.pick.push(m); return m; }
ANT.segs={};
function tSeg(kind,a,b,r,seg){ (ANT.segs[kind] ||= []).push([agV(a).clone(),agV(b).clone(),r]); return agSeg(a,b,r,seg); }
const azv = a => V(Math.cos(a*Math.PI/180),0,Math.sin(a*Math.PI/180));
const legP = (a,y) => V(ANT.TX,y,ANT.TZ).addScaledVector(azv(a),ANT.RL);
/* brida negra de plàstic al voltant d'un feix (anell obert) */
function agTie(list, c, axis, r){ const g=new THREE.CylinderGeometry(r,r,0.010,14,1,true); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP,axis.clone().normalize())); g.translate(c.x,c.y,c.z); list.push(g); }

function buildAntennas(){
  const {TX,TZ,Y0,Y1,RL,RM,yG}=ANT, LEGS=[60,180,300], RN=RM+0.014, BX=TX+0.075;
  /* ---------------- TORRE TRIANGULAR DE GELOSIA ----------------
     Televes Torre 180 (180 mm entre muntants de Ø20 mm): tram intermedi de 3 m (3031) i tram superior de 3 m (3032, plànol CAD02230046),
     que s'estreny a 0,65 m del capdamunt per agafar el màstil; base 3038 i placa de vents 3058. */
  const tw=[], tb=[], y1=20.345, y2=20.64, legN=(a,y)=>V(TX,y,TZ).addScaledVector(azv(a),RN);
  const tri=(rad,ya,yb2)=>{ const g=new THREE.CylinderGeometry(rad,rad,yb2-ya,3,1,false,Math.PI/6); g.translate(TX,(ya+yb2)/2,TZ); return g; };
  for(const a of LEGS){ tw.push(tSeg('torre',legP(a,Y0+0.012),legP(a,y1),0.010,8),tSeg('torre',legP(a,y1),legN(a,y2),0.010,8),tSeg('torre',legN(a,y2),legN(a,Y1),0.010,8));
    tw.push(tSeg('torre',legP(a,17.95),legP(a,18.05),0.0135,8),tSeg('torre',legP(a,17.93),legP(a,17.95),0.0165,6)); }      // unió dels dos trams
  const ys=[]; for(let y=15.10;y<20.25;y+=0.30) ys.push(+y.toFixed(3));
  const faces=[[60,180],[180,300],[300,60]];
  ys.forEach((y,k)=>{ for(const [a,b] of faces){ tw.push(tSeg('torre',legP(a,y),legP(b,y),0.004,5));
      if(k<ys.length-1){ const yn=ys[k+1]; tw.push(k%2 ? agSeg(legP(a,y),legP(b,yn),0.004,5) : agSeg(legP(b,y),legP(a,yn),0.004,5)); } } });
  // placa de vents i els dos collarets que agafen el màstil, amb els cargols
  tw.push(tri(0.135,yG-0.004,yG+0.004));
  for(const y of [20.71,20.96]){ tw.push(tri(RN+0.026,y-0.012,y+0.012)); for(const a of LEGS) tw.push(agSeg(V(TX,y,TZ).addScaledVector(azv(a+60),0.024),V(TX,y,TZ).addScaledVector(azv(a+60),0.050),0.005,6)); }
  // base triangular, peus dels muntants i perns d'ancoratge
  tb.push(tri(0.195,Y0,Y0+0.010));
  for(const a of LEGS){ const p=legP(a,0), q=V(TX,0,TZ).addScaledVector(azv(a),0.153);
    tb.push(agSeg([p.x,Y0+0.010,p.z],[p.x,Y0+0.055,p.z],0.0165,16),agSeg([p.x,Y0+0.028,p.z],[p.x,Y0+0.048,p.z],0.019,16));
    tb.push(agSeg([q.x,Y0,q.z],[q.x,Y0+0.040,q.z],0.006,8),agSeg([q.x,Y0+0.010,q.z],[q.x,Y0+0.021,q.z],0.011,6)); }
  const tower=agMesh('torre',tw,ANT_GALV,'galv',{pick:false});
  agMesh('torre',tb,0xA9AFB4,'galv');
  { const pg=new THREE.CylinderGeometry(0.15,0.15,Y1-Y0,6); pg.translate(TX,(Y0+Y1)/2,TZ); addProxy(tower,pg); }
  ANT.info.tower={base:Y0, top:Y1, legs:LEGS.map(a=>legP(a,Y0))};
  COLL.push({x0:TX-0.2,x1:TX+0.2,y0:Y0+DYR,y1:Y1+DYR,z0:TZ-0.2,z1:TZ+0.2,mesh:tower,f:{floor:ROOF}});

  /* ---------------- MÀSTIL (Ø45 × 2 mm, Televes 3010) ---------------- */
  const mm=agMesh('mastil',[tSeg('mast',[TX,20.66,TZ],[TX,25.10,TZ],RM,20)],0xC2C7CB,'galv',{pick:false});
  rCyl('mastil',RM+0.002,0.025,V(TX,25.112,TZ),UP,0x2B2B2B,'rubber');
  { const pg=new THREE.CylinderGeometry(0.08,0.08,4.3,6); pg.translate(TX,22.95,TZ); addProxy(mm,pg); }
  ANT.info.mast={y0:20.66, y1:25.125};

  /* ---------------- TIRANTS (3 a 120°) ---------------- */
  const gw=[], gf=[], gy=[]; ANT.info.guys=[];
  for(const a of LEGS){
    const d=azv(a), top=legP(a,ANT.yG).addScaledVector(d,0.022);
    const A=V(TX,Y0,TZ).addScaledVector(d,ANT.RG), E=A.clone().add(V(0,0.085,0));
    const u=top.clone().sub(E).normalize(), side=V(0,1,0).cross(d).normalize();
    const q=new THREE.Quaternion().setFromAxisAngle(UP,-a*Math.PI/180);
    // placa d'ancoratge amb 4 tacs químics i cargol d'ull
    gf.push(agBox([A.x,Y0+0.006,A.z],0.22,0.012,0.16,q));
    for(const s1 of [-1,1]) for(const s2 of [-1,1]){ const p=A.clone().addScaledVector(d,s1*0.08).addScaledVector(side,s2*0.055); gf.push(agSeg([p.x,Y0,p.z],[p.x,Y0+0.04,p.z],0.007,6)); gf.push(agSeg([p.x,Y0+0.012,p.z],[p.x,Y0+0.026,p.z],0.013,6)); }
    gf.push(agSeg([A.x,Y0+0.012,A.z],[A.x,Y0+0.05,A.z],0.012,8));
    { const eye=new THREE.TorusGeometry(0.03,0.007,6,16); const qq=new THREE.Quaternion().setFromUnitVectors(V(0,0,1),side); eye.applyQuaternion(qq); eye.translate(E.x,E.y,E.z); gf.push(eye); }
    // tensor (cos obert, dos cargols d'ull) i guardacaps
    const t0=E.clone().addScaledVector(u,0.03), t1=E.clone().addScaledVector(u,0.30);
    const perp=side.clone().cross(u).normalize();
    gf.push(agSeg(t0,E.clone().addScaledVector(u,0.09),0.006,6)); gf.push(agSeg(E.clone().addScaledVector(u,0.24),t1,0.006,6));
    for(const s of [-1,1]) gf.push(agSeg(E.clone().addScaledVector(u,0.09).addScaledVector(perp,s*0.014),E.clone().addScaledVector(u,0.24).addScaledVector(perp,s*0.014),0.0045,6));
    for(const k of [0.09,0.24]) gf.push(agSeg(E.clone().addScaledVector(u,k-0.012),E.clone().addScaledVector(u,k+0.012),0.016,8));
    for(const P2 of [t1.clone().addScaledVector(u,0.03), top.clone().addScaledVector(u,-0.03)]){ const th=new THREE.TorusGeometry(0.022,0.0055,6,14); th.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0,0,1),perp)); th.translate(P2.x,P2.y,P2.z); gf.push(th); }
    // grapes de cable (sujetacables) a cada extrem
    for(const k of [0.40,0.47]){ const c=E.clone().addScaledVector(u,k); gf.push(agBox(c.clone().addScaledVector(perp,0.006),0.03,0.03,0.022,new THREE.Quaternion().setFromUnitVectors(UP,u))); }
    for(const k of [0.16,0.23]){ const c=top.clone().addScaledVector(u,-k); gf.push(agBox(c.clone().addScaledVector(perp,0.006),0.03,0.03,0.022,new THREE.Quaternion().setFromUnitVectors(UP,u))); }
    // cable d'acer galvanitzat (amb la cua tornada) i funda groga de senyalització
    const w0=t1.clone().addScaledVector(u,0.055), w1=top.clone().addScaledVector(u,-0.055);
    gw.push(tSeg('guy',w0,w1,0.0055,6)); gw.push(tSeg('guy',w0.clone().addScaledVector(perp,0.011),E.clone().addScaledVector(u,0.52).addScaledVector(perp,0.011),0.0045,5));
    gw.push(tSeg('guy',w1.clone().addScaledVector(perp,0.011),top.clone().addScaledVector(u,-0.27).addScaledVector(perp,0.011),0.0045,5));
    gy.push(tSeg('guy',E.clone().addScaledVector(u,0.62),E.clone().addScaledVector(u,2.40),0.014,10));
    ANT.info.guys.push({az:a, top:w1.clone(), bot:w0.clone(), anchor:A.clone(), eye:E.clone()});
    COLL.push({x0:A.x-0.14,x1:A.x+0.14,y0:Y0+DYR,y1:Y0+DYR+0.4,z0:A.z-0.14,z1:A.z+0.14,mesh:null,virt:true,f:{floor:ROOF}});
  }
  const gm=agMesh('tirants',gw,ANT_GUY,'steel',{pick:false});
  agMesh('tirants',gf,0xAEB4B9,'galv',{pick:false}); agMesh('tirants',gy,ANT_YEL,'plastic',{pick:false});
  for(const g of ANT.info.guys) addProxy(gm,agSeg(g.bot,g.top,0.05,4));
  for(const g of ANT.info.guys) addProxy(gm,agBox([g.anchor.x,Y0+0.15,g.anchor.z],0.3,0.3,0.3));

  /* ---------------- ANTENES TERRESTRES (models glTF) ----------------
     Origen de cada model a l'eix del màstil, a l'alçada del bum. TDT i DAB miren cap a −x; l'anella d'FM queda cap a +z. */
  const ptOf=(k,n)=>modelPoint(k,n)||V(...ANTP[k][n]);
  const antenna=(k,el,y,rot,px,cel,spare)=>{ const M=new THREE.Matrix4().makeRotationY(rot).setPosition(TX,y,TZ);
    let ms=placeModel(k,el,TX,y,TZ,{},rot);
    if(!ms.length) ms=[agMesh(el,spare.map(([a,b,rr])=>agSeg(a,b,rr,6).applyMatrix4(M)),ANT_ALU,'steel',{pick:false})];       // reserva esquemàtica
    addProxy(ms[0],new THREE.BoxGeometry(px[0],px[1],px[2]).translate(px[3],px[4],px[5]).applyMatrix4(M));
    return coaxPlug(cel,ptOf(k,'f').applyMatrix4(M).add(V(0,0.004,0)),V(0,-1,0)); };
  const yT=ANT.yT, yD=ANT.yD, yF=ANT.yF;
  const tdtOut=antenna('antUhf','antena',yT,-Math.PI/2,[0.56,0.74,1.15,0.045,0,0.51],'antena',
    [[[0.045,0,-0.06],[0.045,0,1.0],0.01],...[-1,1].flatMap(s=>[0,0.13,0.26,0.39].map(q=>[[-0.235,s*(0.03+q*0.857),0.04+q*0.515],[0.325,s*(0.03+q*0.857),0.04+q*0.515],0.004])),...[0.3,0.4,0.52,0.64,0.76,0.88,0.99].map(z=>[[-0.035,0,z],[0.125,0,z],0.0032])]);
  ANT.info.tdt={yMin:yT-0.377, yMax:yT+0.377};
  const dabOut=antenna('antDab','antena_dab',yD,-Math.PI/2,[0.18,0.84,0.60,0.045,0,0.22],'antena_dab',
    [[[0.045,0,-0.06],[0.045,0,0.5],0.01],[[0.059,-0.42,0.067],[0.059,0.42,0.067],0.004],[[0.059,-0.345,0.3],[0.059,0.345,0.3],0.009],[[0.059,-0.295,0.457],[0.059,0.295,0.457],0.004]]);
  ANT.info.dab={yMin:yD-0.42, yMax:yD+0.42};
  const fmOut=antenna('antFm','antena_fm',yF,0,[0.56,0.14,0.70,0.045,0,0.30],'antena_fm',
    [[[0.045,0,-0.06],[0.045,0,0.15],0.01],...Array.from({length:24},(_,k)=>{ const p=q=>[0.045+0.245*Math.sin(q*Math.PI/12),0,0.355-0.245*Math.cos(q*Math.PI/12)]; return [p(k),p(k+1),0.005]; })]);
  ANT.info.fm={yMin:yF-0.058, yMax:yF+0.042};

  /* ---------------- PARABÒLICA OFFSET + LNB (models glTF) ----------------
     El reflector ja porta la inclinació (feix a 40° d'elevació) i l'LNB va exactament al focus, mirant al centre del plat. */
  const D=ANT.dish, d=azv(D.az), stub=V(TX,0,TZ).addScaledVector(d,D.stub), rotD=Math.atan2(d.x,d.z); ANT.info.stub=stub.clone();
  const DM=new THREE.Matrix4().makeRotationY(rotD).setPosition(stub.x,D.y,stub.z), dp=n=>ptOf('parab',n).applyMatrix4(DM), Cc=dp('centre'), Lf=dp('focus');
  let dish=placeModel('parab','parabola',stub.x,D.y,stub.z,{},rotD);
  if(!dish.length){ const g=new THREE.CylinderGeometry(0.40,0.40,0.02,40).rotateX(Math.PI/2-0.24).translate(0,0,0.132).applyMatrix4(DM); dish=[agMesh('parabola',[g,agSeg(dp('brac0'),dp('brac1'),0.0125,8)],0xEEF0F1,'paint',{pick:false})]; }
  G.pick.push(...dish);
  // pal vertical separat de la torre, amb braços en V i brides als muntants
  const sp=[tSeg('dish',[stub.x,15.55,stub.z],[stub.x,16.20,stub.z],0.021,16)];
  for(const y of [15.70,16.12]) for(const a of [180,300]){ const L=legP(a,y); sp.push(tSeg('dish',L,[stub.x,y,stub.z],0.009,8),tSeg('dish',L.clone().add(V(0,-0.025,0)),L.clone().add(V(0,0.025,0)),0.0155,10)); }
  agMesh('parabola',sp,0xC9CDD0,'galv',{pick:true}); rCyl('parabola',0.0225,0.016,V(stub.x,16.205,stub.z),UP,0x2B2B2B,'rubber');
  // LNB: z del model cap al centre del reflector
  const lz=Cc.clone().sub(Lf).normalize(), ax=lz.clone().negate(), lnbDown=V(0,-1,0).addScaledVector(lz,lz.y).normalize(), ly=lnbDown.clone().negate();
  const LM=new THREE.Matrix4().makeBasis(ly.clone().cross(lz),ly,lz).setPosition(Lf.x,Lf.y,Lf.z), lp=n=>ptOf('lnb',n).applyMatrix4(LM);
  let ln=placeModel('lnb','lnb',Lf.x,Lf.y,Lf.z,{},new THREE.Quaternion().setFromRotationMatrix(LM));
  if(!ln.length) ln=[agMesh('lnb',[agSeg(Lf,Lf.clone().addScaledVector(ax,0.06),0.024,16),new THREE.BoxGeometry(0.045,0.10,0.078).translate(0,-0.02,-0.099).applyMatrix4(LM)],ANT_OR,'plastic',{pick:false})];
  addProxy(ln[0],new THREE.BoxGeometry(0.09,0.13,0.15).translate(0,-0.02,-0.07).applyMatrix4(LM));
  const satOut=coaxPlug('lnb',lp('f1').addScaledVector(lnbDown,-0.004),lnbDown), satOut2=coaxPlug('lnb',lp('f2').addScaledVector(lnbDown,-0.004),lnbDown);
  ANT.info.dish={center:Cc.clone(), lnb:Lf.clone(), radius:0.4165};
  COLL.push({x0:Math.min(TX,Cc.x+0.6*d.x)-0.3,x1:Math.max(TX,Cc.x+0.6*d.x)+0.3,y0:Y0+DYR,y1:16.5+DYR,z0:Math.min(TZ,Cc.z+0.6*d.z)-0.3,z1:Math.max(TZ,Cc.z+0.6*d.z)+0.3,mesh:dish[0],f:{floor:ROOF}});

  /* ---------------- BRIDES DE CABLE (màstil i torre) ---------------- */
  const ties=[];
  const mties=[]; for(const y of [21.85,22.35,23.55,24.10]) agTie(mties,V(TX+0.003,y,TZ),UP,0.032); agMesh('mastil',mties,0x161616,'rubber',{pick:false});
  for(const y of ys.slice(1)) if(y>15.5){ ties.push(agBox([BX+0.006,y+0.010,TZ],0.004,0.008,0.09)); for(const s of [-1,1]) ties.push(agBox([BX-0.009,y+0.010,TZ+s*0.0455],0.034,0.008,0.004)); }
  agMesh('torre',ties,0x161616,'rubber',{pick:false});

  /* ---------------- RECORREGUTS DELS COAXIALS ----------------
     Baixen pel darrere del màstil, entre el tub i els perns de les brides, i després per la cara +x de la torre. */
  const slot=(ang)=>V(TX+(RM+0.0042)*Math.cos(ang*Math.PI/180),0,TZ+(RM+0.0042)*Math.sin(ang*Math.PI/180));
  const sT=slot(0), sD=slot(-40), ZB={fm:TZ+0.033, tdt:TZ+0.011, dab:TZ-0.011, sat:TZ-0.033, sat2:TZ-0.055};
  const A0=dp('brac0'), A1=dp('brac1'), au=A1.clone().sub(A0).normalize(), ad=V(0,-1,0).addScaledVector(au,au.y).normalize(), arm=(t,o)=>A0.clone().lerp(A1,t).addScaledVector(ad,o);
  const side=V(-d.z,0,d.x), sat=(out,s)=>{ const o=side.clone().multiplyScalar(s); return [out, ...[Lf.clone().addScaledVector(ax,0.076+(s>0?0.0275:0)).addScaledVector(lnbDown,0.172), arm(0.78,0.028), arm(0.40,0.028),
    V(stub.x,D.y-0.405,stub.z).addScaledVector(d,0.30), V(stub.x,15.58,stub.z).addScaledVector(d,0.045), V(stub.x,15.49,stub.z).addScaledVector(d,0.03), V(TX+0.02,15.50,TZ-0.215), V(TX+0.135,15.50,TZ-0.165)].map(p=>p.add(o)), V(TX+(s>0?0.17:0.15),15.47,TZ-(s>0?0.085:0.07))]; };
  ANT.cab={
    tdt:[tdtOut,[TX-0.338,yT-0.175,TZ+0.045],[TX-0.25,yT-0.155,TZ+0.072],[TX-0.10,yT-0.05,TZ+0.080],[TX+0.06,yT-0.03,TZ+0.078],[TX+0.10,yT-0.10,TZ+0.03],[sT.x,yT-0.19,sT.z],[sT.x,21.32,sT.z]],
    dab:[dabOut,[TX-0.278,yD-0.14,TZ+0.057],[TX-0.22,yD-0.15,TZ+0.03],[TX-0.06,yD-0.15,TZ-0.036],[TX,yD-0.165,TZ-0.042],[TX+0.03,yD-0.20,TZ-0.036],[sD.x,yD-0.26,sD.z],[sD.x,21.32,sD.z]],
    fm:[fmOut,[TX+0.045,yF-0.15,TZ+0.104],[BX-0.01,21.20,ZB.fm+0.03]],
    sat:sat(satOut,-0.006), sat2:sat(satOut2,0.006)
  };
  for(const k of ['tdt','dab','fm']) ANT.cab[k].push([BX,21.06,ZB[k]],[BX,15.62,ZB[k]],[BX,15.50,ZB[k]]);
  // brides dels cables de l'LNB al braç i al pal
  const st=[]; for(const t of [0.45,0.62,0.79]) agTie(st,arm(t,0.0075),au,0.027);
  agTie(st,V(stub.x,15.57,stub.z).addScaledVector(d,0.018),UP,0.040);
  agMesh('parabola',st,0x161616,'rubber',{pick:false});
  ANT.ZB=ZB;
}

async function init(){
  linkChildren(); buildStaticUI(); bindEvents();
  const gl=initGL();
  syncControls(); applyVisibility(); renderInfo(); navUI();
  let seen=false; try{ seen=localStorage.getItem('ict3d.helpSeen')==='1'; }catch(_){}
  if(seen) $('#help').classList.add('hidden');
  if(/[?&]debug\b/.test(location.search)) window.__ICT={BEND,look:(p,t)=>{camAnim=null; camera.position.set(...p); controls.target.set(...t); controls.update(); invalidate();},setCap,ANT,frameEl,setRitsLight,ritsAction,ritsInterior,RG,CAPB:()=>CAPBUILT,get S(){return S},EL,G,NAV,navTo,navBack,setNav,bestView,select,setMode,setView,pickAt,ensureVisible,applyVisibility,setLearn,Q,QUIZ,elBox,get camera(){return camera},get renderer(){return sceneReady?renderer:null},get controls(){return controls},
    LEAVES,LEAF_BY_KEY,LEAF_OF,leavesTick,toggleLeaf,leafOpen,isOpen,setOpen,leafAt,singleAction,doubleAction,onPointerDown,onPointerUp,LIFT,setLiftFloor,COLL,FLIGHT,UNITS,coaxReport,cxCheck,cxRules,cxPlan,GFX,GU,gfxHour,gfxSetTier,setSignal,setPanel,openDrawer,closeAllLeaves,navPush,resetAll,OCC,cullBegin,cullEnd,invalidate,get scene(){return scene},}; // per a proves
  if(!gl){ $('#loading3d').hidden=true; return; }

  controls.enabled=false;
  /* La fitxa, la cerca i les activitats ja responen mentre es carreguen els equips. */
  const toLoad=Object.keys(MODELS).filter(k=>k!=='mix'&&!modelUnused(k));
  let loadedN=0;
  await Promise.all(toLoad.map(k=>loadModel(k).then(()=>{ loadedN++; HUD.progress(0.7*loadedN/toLoad.length,`Carregant els equips (${loadedN} de ${toLoad.length})`); })));
  HUD.progress(0.85,'Construint el model…'); await new Promise(r=>setTimeout(r,60));   // deixa pintar abans de construir
  TEX.fo=makeTex('fo'); TEX.pt=makeTex('pt');
  scene.fog=FOG=new THREE.Fog(0xffffff,1,2);   // activa la boira aèria (els valors són a GU)
  archMats(); buildArchitecture(); buildLandscape(); buildICT(); finalizeLids(); leafProxies(); buildRefs();
  occBoxes(); occAssign();
  for(const m of G.arch) if(m.userData.cs===undefined) archShadow(m);   // portes i cabina
  sceneReady=true; controls.enabled=true; HUD.progress(1,'A punt'); HUD.ready(); applyQuality(); gfxHour();
  $('#btnFlight').disabled=false; if($('#btnWalk')) $('#btnWalk').disabled=false;
  onResize();
  const v=VIEWS.start(); camera.position.copy(v.p); controls.target.copy(v.t); controls.update();
  applyVisibility(); renderInfo();
  $('#vCenter').disabled=!S.selected||EL[S.selected].noModel;
  if(S.ritsLight) setRitsLight(true);
  if(pendingView) setView(pendingView,{noPush:true});
  else if(S.selected&&!EL[S.selected].noModel) frameEl(S.selected);
  else if(S.mode==='planta'||S.mode==='habitatge') setView(S.mode==='planta'?'floor':'home',{noPush:true});
  else hudIntro(v);
  pendingView=null;
  if(S.cap==='B') loadCapMixer();
}
/* ---------- models glTF opcionals (models/*.glb) ----------
   Si un fitxer no es pot carregar (no existeix, o la pàgina s'obre amb file://), es fa servir el model procedural. */
const MODELS={t12:{url:'models/t12.glb', scene:null}, font:{url:'models/font_t12.glb', scene:null}, mux:{url:'models/multiplexor.glb', scene:null}, avant:{url:'models/avant.glb', scene:null}, mix:{url:'models/mesclador.glb', scene:null}, deriv:{url:'models/derivador.glb', scene:null}, carrega:{url:'models/carrega.glb', scene:null}, conF:{url:'models/conector_f.glb', scene:null}, pauFo:{url:'models/pau_fo.glb', scene:null}, pauRtv:{url:'models/pau_rtv.glb', scene:null}, pauTba:{url:'models/pau_tba.glb', scene:null}, adSC:{url:'models/adaptador_sc.glb', scene:null}, scApc:{url:'models/sc_apc.glb', scene:null}, coixiGos:{url:'models/coixi_gos.glb', scene:null}};
for(const [k,f] of Object.entries({pauRtv5:'pau_rtv5', pauRtv6:'pau_rtv6', regleta:'regleta', caixaFo:'caixa_fo', ont:'ont', antUhf:'antena_uhf', antDab:'antena_dab', antFm:'antena_fm', parab:'parabolica', lnb:'lnb'})) MODELS[k]={url:`models/${f}.glb`, scene:null};
/* models que aquesta configuració no fa servir: no es descarreguen */
const modelUnused = k => MODEL==='cases' ? ['deriv','caixaFo','pauRtv5','pauRtv6'].includes(k)
  : k==='caixaFo' ? CONF.star : /^pauRtv[56]$/.test(k) && !UNITS.some(u=>(u.nd||2)+2===+k.slice(-1));
function loadModel(k){
  if(!THREE.GLTFLoader || location.protocol==='file:') return Promise.resolve();
  const m=MODELS[k];
  return m.request ||= new THREE.GLTFLoader().loadAsync(m.url).then(g=>{
    g.scene.updateMatrixWorld(true); m.scene=g.scene; m.points=new Map();
  }).catch(()=>{});
}
/* El 740710 només s'utilitza amb els monocanals. La reserva permet canviar de variant de seguida. */
function loadCapMixer(){
  if(MODELS.mix.request) return;
  loadModel('mix').then(()=>{
    if(!sceneReady||S.cap!=='B'||!MODELS.mix.scene) return;
    clearScope(); withRoot(RITS_ROOT,()=>buildCapVariant('B'));
    applyVisibility(); renderInfo(); shadowRefresh();
  });
}
/* col·loca una còpia del model k a la posició (x, y, z), girada rot (radians en Y, Euler [x,y,z] o quaternion), i registra
   cada malla a l'element el. recolor: {nomDeMaterial: color} per canviar colors (p. ex. la franja dels mòduls de FI);
   amb null, aquella peça no es dibuixa (p. ex. la tapa d'un adaptador SC amb el connector endollat). mirror: reflectit en x. */
function placeModel(k, el, x, y, z, recolor={}, rot=0, mirror=false){
  const tpl=MODELS[k]?.scene; if(!tpl) return [];
  const R=new THREE.Matrix4();
  if(rot?.isQuaternion) R.makeRotationFromQuaternion(rot);
  else if(typeof rot==='number') R.makeRotationY(rot);
  else if(Array.isArray(rot)) R.makeRotationFromEuler(new THREE.Euler(...rot));
  else if(rot && typeof rot==='object') R.makeRotationFromEuler(new THREE.Euler(rot.x||0, rot.y||0, rot.z||0));
  const T=new THREE.Matrix4().makeTranslation(x,y,z).multiply(R), out=[]; if(mirror) T.scale(new THREE.Vector3(-1,1,1));
  tpl.traverse(n=>{ if(!n.isMesh) return; const mt=n.material, nm=mt.name||'';
    if(recolor[nm]===null) return;
    const col = recolor[nm] ?? mt.color.getHex();
    const isDecal = !!(mt.alphaTest && mt.map), cast=/zam[aà]?[ck]|niquel|níquel|nickel|metal/i.test(nm);   // zamak i níquel: metalls (l'entorn s'hi reflecteix)
    if(mt.map && renderer) mt.map.anisotropy=Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const m=ictMesh(n.geometry,col,el,{std:{roughness:cast?Math.min(mt.roughness??0.4,0.4):mt.roughness??0.6, metalness:cast?Math.max(mt.metalness??0,0.62):mt.metalness??0, side:mt.side, map:mt.map||null, alphaTest:isDecal?0.01:(mt.alphaTest||0)}, cast:!mt.alphaTest, sharedGeometry:true, decal:isDecal});
    if(isDecal){ m.material.transparent=true; m.material.depthWrite=false; m.material.polygonOffset=true; m.material.polygonOffsetFactor=-1; m.material.polygonOffsetUnits=-1; m.renderOrder=1; }
    m.matrixAutoUpdate=false; m.matrix.multiplyMatrices(T,n.matrixWorld); m.matrixWorldNeedsUpdate=true;
    out.push(m);
  });
  return out;
}
/* posició d'un objecte buit del model (p. ex. 'port_in1') respecte de l'origen del model, o null */
function modelPoint(k, name){
  const {scene,points}=MODELS[k]; if(!scene) return null;
  if(!points.has(name)) points.set(name,scene.getObjectByName(name)?.getWorldPosition(new THREE.Vector3())||null);
  return points.get(name)?.clone()||null;
}

// pantalla completa (pissarra digital)
(function(){
  const b=document.getElementById('btnFS'), root=document.documentElement;
  if(!b || !(root.requestFullscreen || root.webkitRequestFullscreen)) return;
  const cur=()=>document.fullscreenElement || document.webkitFullscreenElement;
  const toggle=()=>{ if(cur()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else (root.requestFullscreen || root.webkitRequestFullscreen).call(root); };
  const sync=()=>{ const on=!!cur(); b.classList.toggle('isFS',on);
    b.setAttribute('aria-label',on?'Surt de la pantalla completa':'Pantalla completa');
    b.title=on?'Surt de la pantalla completa (F o Esc)':'Pantalla completa (F)'; };
  b.hidden=false; b.onclick=toggle;
  document.addEventListener('fullscreenchange',sync); document.addEventListener('webkitfullscreenchange',sync);
  addEventListener('keydown',e=>{ if((e.key==='f'||e.key==='F') && !e.ctrlKey && !e.metaKey && !e.altKey
    && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName) && !document.querySelector('dialog[open]')) toggle(); });
})();
