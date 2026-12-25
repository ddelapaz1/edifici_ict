/* =====================================================================
   XARXA INTERIOR COAXIAL (RTV i TBA): rutes encastades, registres de pas i comprovacions
   Coordenades de la disposició A de l'habitatge (x, z) i alçada y des del terra de la planta; els altres habitatges són
   simètrics: app.js hi aplica X(), Z() i yb() una sola vegada.
   Recorregut de cada ramal (un tub de Ø20 mm per presa, del RTR al registre de presa):
     fons del RTR → regata a la mitgera (puja) → franja alta → registre de pas 1 (rebedor) → envà x = −4,4, per sobre de
     les portes → registre de pas 2 → envà de l'estància → baixada fins al registre de presa.
   Criteris (RD 346/2011, annex III, 5.9–5.13): Ø exterior ≥ 20 mm; un registre de pas cada 15 m com a màxim, a cada gir de
   radi inferior a 120 mm i cada dues corbes de 90°; registre de pas de coaxial tipus C (mínim 100 × 160 × 40 mm).
   ===================================================================== */
'use strict';
const CX={
  r:0.010, R:0.12,                       // tub de Ø20 mm; corbes de 120 mm: per radi no demanen registre
  hs:[2.255,2.235,2.275],                // cota del tub més baix de la franja alta (preferència de disseny): es prova en aquest ordre
  dh:0.04, dg:0.12,                      // separació entre els dos tubs d'un registre i entre registres
  ym:1.215, z0:-4.70, zw:-4.87,          // boques al fons del RTR (cota i z) i eix de la regata a la mitgera
  xp:-4.385,                             // eix dels tubs a l'envà x = −4,4
  rec:0.08,                              // les caixes de presa coaxials s'encasten 8 cm respecte de PPOS (cara arran de l'envà)
  lim:{Lmax:15, Rmin:0.12, corbes:2, dmin:0.020}
};
/* ramals, d'esquerra a dreta al RTR (mateix ordre que les sortides dels PAU) i de baix a dalt a la franja alta: amb aquest
   ordre cap tub en creua un altre. xm: boca al RTR; zt: eix a l'envà de la presa; low: baixa per l'envà x = −4,4 i entra a la
   caixa pel costat (la presa és massa a prop de la cantonada per fer-hi dues corbes de 120 mm). */
const CXR=[
  {k:'rtv_cuina', xm:-3.58, zt:-1.815}, {k:'rtv_sala', xm:-3.54, zt:-1.785},
  {k:'rtv_d2',    xm:-3.50, zt:-2.185}, {k:'rtv_d1',   xm:-3.46, zt:1.615, low:true},
  {k:'tba_sala',  xm:-3.33, zt:-1.785}, {k:'tba_d1',   xm:-3.29, zt:1.615}
];
/* registres de pas: tres caixes de 160 × 120 mm apilades (una per parella de tubs, sense barrejar RTV i TBA). a0–a1: tram
   al llarg de la paret; n0–n1: fondària (n1 = cara vista, al rebedor). El primer és més fondo perquè la regata ho és. */
const CXP=[{id:1, axis:'x', a0:-4.10, a1:-3.94, n0:-4.89, n1:-4.75}, {id:2, axis:'z', a0:-2.76, a1:-2.60, n0:-4.41, n1:-4.35}];
const CXDIN=0.018;                       // tram de tub que entra dins de cada registre de pas

/* envans interiors: [eix, inici, final, centre, portes [inici, final]]; gruix 10 cm, alçada 2,8 m, pas de porta 2,1 m */
const ENVANS={t:0.05, H:2.8, cut:1.1, door:2.1, W:[
  ['z',-4.75,4.75,-4.4,[[-3.6,-2.8],[-0.6,0.4],[1.75,2.45]]],
  ['x',-7.75,-4.4,-1.8,[[-5.6,-4.8]]],
  ['x',-4.4,-2.2,-2.2,[]],
  ['x',-4.4,-2.2,1.6,[]],
  ['x',-7.75,-6.0,3.2,[]],
  ['z',3.2,4.75,-6.0,[[3.4,4.1]]]
]};
/* volums massissos on pot anar un tub: mitgera, RTR i envans amb llindes */
function cxSolids(){
  const S=[[-7.75,-2.2,0,ENVANS.H,-5,-4.75],[-3.7,-2.7,1.1,1.9,-4.75,-4.45]], t=ENVANS.t;
  const add=(ax,a,b,c,y0,y1)=>{ if(b-a>1e-6) S.push(ax==='x'?[a,b,y0,y1,c-t,c+t]:[c-t,c+t,y0,y1,a,b]); };
  for(const [ax,a0,a1,c,ds] of ENVANS.W){ let a=a0; for(const [p,q] of ds){ add(ax,a,p,c,0,ENVANS.H); add(ax,p,q,c,ENVANS.door,ENVANS.H); a=q; } add(ax,a,a1,c,0,ENVANS.H); }
  return S;
}
const cxLane=(i,h0)=>h0+Math.floor(i/2)*CX.dg+(i%2)*CX.dh;
const cxRegY=(j,h0)=>h0+CX.dh/2+j*CX.dg;                                           // centre de la caixa j (0–2) de cada registre
/* ramal i a la cota h0: vèrtexs del camí (corbes de radi CX.R), talls als registres de pas i final */
function cxRoute(i, h0){
  const c=CXR[i], q=PPOS[c.k], h=cxLane(i,h0), yb0=0.35, e=RPW/2-0.008;   // el tub entra 8 mm dins de la caixa de presa
  const pts=[[c.xm,CX.ym,CX.z0],[c.xm,CX.ym,CX.zw],[c.xm,h,CX.zw],[CX.xp,h,CX.zw],[CX.xp,h,c.zt]];
  if(c.low) pts.push([CX.xp,yb0,c.zt],[q.x-e,yb0,c.zt]); else pts.push([q.x,h,c.zt],[q.x,yb0+e,c.zt]);
  const [A,B]=CXP, segs=[
    [...pts.slice(0,3),[A.a1-CXDIN,h,CX.zw]],
    [[A.a0+CXDIN,h,CX.zw],pts[3],[CX.xp,h,B.a0+CXDIN]],
    [[CX.xp,h,B.a1-CXDIN],...pts.slice(4)]];
  return {k:c.k, i, h, pts, segs, plate:[q.x,yb0,q.z-q.dir*CX.rec+q.dir*BATZ]};
}
/* incompliments d'un tram sense registres: L (m) i girs [{deg, R}] */
function cxRules(L, turns){
  const o=[], m=CX.lim;
  if(L>m.Lmax+1e-9) o.push(`tram de ${L.toFixed(2)} m sense registre (màxim ${m.Lmax} m)`);
  for(const t of turns) if(t.R<m.Rmin-1e-9) o.push(`gir de radi ${Math.round(t.R*1000)} mm sense registre (mínim ${m.Rmin*1000} mm)`);
  if(turns.reduce((s,t)=>s+t.deg,0)>m.corbes*90+0.5) o.push(`més de ${m.corbes} corbes de 90° entre registres`);
  return o;
}
/* mostreig d'un tub i girs que fa, amb el radi que hi cap de debò (Arc3) */
function cxSample(pts){
  const path=polyCurve(P(pts),0,CX.R), sm=pathSamples(path);
  return {sm, L:sm.L[sm.L.length-1], turns:path.curves.filter(c=>c instanceof Arc3).map(c=>({deg:c.ang*180/Math.PI, R:c.a.length()}))};
}
/* distància entre dos segments */
function cxSegDist(p1,q1,p2,q2){
  const d1=q1.clone().sub(p1), d2=q2.clone().sub(p2), r=p1.clone().sub(p2), a=d1.dot(d1), e=d2.dot(d2), f=d2.dot(r), c=d1.dot(r), b=d1.dot(d2), D=a*e-b*b, cl=v=>Math.min(1,Math.max(0,v));
  let s=D>1e-12?cl((b*f-c*e)/D):0, t=(b*s+f)/e;
  if(t<0){ t=0; s=cl(-c/a); } else if(t>1){ t=1; s=cl((b-c)/a); }
  return p1.clone().addScaledVector(d1,s).distanceTo(p2.clone().addScaledVector(d2,t));
}
/* comprova els sis ramals d'una cota h0: normes, contenció del volum exterior als envans i separació entre tubs */
function cxCheck(h0){
  const S=cxSolids(), R=CXR.map((_,i)=>cxRoute(i,h0)), out=R.map(()=>[]), T=[];
  const inside=p=>S.some(b=>p.x>=b[0]-1e-6&&p.x<=b[1]+1e-6&&p.y>=b[2]-1e-6&&p.y<=b[3]+1e-6&&p.z>=b[4]-1e-6&&p.z<=b[5]+1e-6);
  R.forEach((rt,i)=>{
    rt.len=[]; T[i]=[];
    rt.segs.forEach((sg,n)=>{
      const {sm,L,turns}=cxSample(sg); rt.len.push(L); T[i].push(sm.P);
      for(const e of cxRules(L,turns)) out[i].push(`tram ${n+1}: ${e}`);
      let bad=null;
      for(let k=1;k<sm.P.length&&!bad;k++){ const a=sm.P[k-1], b=sm.P[k], m=Math.max(1,Math.ceil(a.distanceTo(b)/0.02)), t=sm.T[k];
        const u=(Math.abs(t.y)<0.9?V(0,1,0):V(1,0,0)).cross(t).normalize(), w=t.clone().cross(u);
        for(let j=0;j<=m&&!bad;j++){ const c=a.clone().lerp(b,j/m); for(let g=0;g<8;g++){ const p=c.clone().addScaledVector(u,CX.r*Math.cos(g*Math.PI/4)).addScaledVector(w,CX.r*Math.sin(g*Math.PI/4)); if(!inside(p)){ bad=p; break; } } } }
      if(bad) out[i].push(`tram ${n+1}: surt de la paret a (${bad.toArray().map(v=>v.toFixed(3)).join(', ')})`);
    });
  });
  for(let i=0;i<R.length;i++) for(let j=i+1;j<R.length;j++){
    let d=Infinity; for(const p of T[i]) for(const q of T[j]) for(let a=1;a<p.length;a++) for(let b=1;b<q.length;b++) d=Math.min(d,cxSegDist(p[a-1],p[a],q[b-1],q[b]));
    if(d<CX.lim.dmin-1e-6) out[j].push(`se solapa amb el tub de ${R[i].k} (${(d*1000).toFixed(1)} mm entre eixos)`);
  }
  return {h0, routes:R, issues:out};
}
/* primera cota vàlida. Un ramal amb incidències a totes les cotes no es dibuixa (buildCoax) i queda a CXPLAN.issues */
let CXPLAN=null;
function cxPlan(){
  if(CXPLAN) return CXPLAN;
  let best=null; const n=c=>c.issues.filter(a=>a.length).length;
  for(const h of CX.hs){ const c=cxCheck(h); if(!best||n(c)<n(best)) best=c; if(!n(c)) break; }
  best.issues.forEach((a,i)=>{ if(a.length) console.warn(`Ramal coaxial ${CXR[i].k}: ${a.join('; ')}`); });
  return CXPLAN=best;
}

/* ---------- geometria ---------- */
/* registres de pas de l'habitatge u: caixes encastades i tapes (una frontissa per a les tres) */
function buildCoaxRegs(u){
  const {h0}=cxPlan(), y=yb(u.f), X=x=>mx(u,x), Z=z=>mz(u,z), t=0.003, H=CX.dg, col=0x8D9AA8;
  for(const g of CXP){
    const el=`rpc${g.id}_${u.id}`, parts=[], am=(g.a0+g.a1)/2, W=g.a1-g.a0, D=g.n1-g.n0, nm=(g.n0+g.n1)/2;
    const at=(a,yy,n)=>g.axis==='x'?V(X(a),yy,Z(n)):V(X(n),yy,Z(a)), bx=(w,h,d)=>g.axis==='x'?new THREE.BoxGeometry(w,h,d):new THREE.BoxGeometry(d,h,w);
    const add=(w,h,d,a,yy,n)=>{ const c=at(a,yy,n); parts.push([bx(w,h,d),new THREE.Matrix4().makeTranslation(c.x,c.y,c.z),col]); };
    for(let j=0;j<3;j++){
      const yc=y+cxRegY(j,h0), lc=at(am,yc,g.n1+0.0125);
      add(W,H,t,am,yc,g.n0+t/2); for(const s of [-1,1]){ add(t,H,D,am+s*(W-t)/2,yc,nm); add(W,t,D,am,yc+s*(H-t)/2,nm); }
      const lid=ictMesh(bx(W+0.012,H-0.004,0.005),0xE4E7EA,el,{lidOf:el}); lid.position.copy(lc); G.pick.push(lid);
    }
    G.pick.push(ictMesh(mergeParts(parts),0xFFFFFF,el,{std:{roughness:0.6,metalness:0,vertexColors:true}}));
  }
}
/* tub i cable d'un ramal, tots dos a partir del mateix camí. tail: final del connector F del PAU (escena); la resta del
   recorregut dins del RTR és en un pla propi (zf), per davant dels PAU i per darrere de la xarxa de dades i de la fibra */
function buildCoaxBranch(u, k, tail, from, T){
  const plan=cxPlan(), i=CXR.findIndex(c=>c.k===k); if(plan.issues[i].length) return;
  const rt=plan.routes[i], y=yb(u.f), X=x=>mx(u,x), Z=z=>mz(u,z), w=p=>[X(p[0]),y+p[1],Z(p[2])], U=u.id, br=`${k}_${U}`, zf=Z(-4.628), xm=X(CXR[i].xm);
  const segs=rt.segs.map(s=>s.map(w));
  const m=ictMesh(mergeParts(segs.map(s=>[tubeGeo(P(s),CX.r,12,undefined,CX.R),new THREE.Matrix4()])),0x9AA3AD,`ci_${U}`,{canal:true, opacity:0.32, svc:T.svc, branch:br});
  m.renderOrder=2; G.pick.push(m);
  segs.forEach((s,n)=>{ (G.tubes ||= []).push({el:`ci_${U}`, pts:P(s), r:CX.r, R:CX.R, branch:br, tram:n+1}); tubeMouths(`ci_${U}`,P(s),CX.r,{mouth:2, svc:T.svc}); });
  /* cable: RTR (radi del RG-6) + camí del tub (radi CX.R) + gir cap a la part posterior de la BAT (radi del RG-6) */
  const D=CBL.rg6, [tx,ty,tz]=tail, tba=k.startsWith('tba');
  const head=tba ? [tail,[tx,y+1.29,tz],[xm,y+1.29,zf],[xm,y+CX.ym,zf],w(rt.pts[0])]
                 : [tail,[tx,y+1.50,tz],[tx,y+1.50,zf],[tx,y+1.43,zf],[xm,y+1.29,zf],[xm,y+CX.ym,zf],w(rt.pts[0])];
  const end=rt.pts[rt.pts.length-1], c=[rt.plate[0],rt.plate[1],end[2]], key=`xi_${br}`, tag={key,rb:D.rb};
  const Sm=joinSamples([pathSamples(polyCurve(P(head),0,D.rb,tag)),pathSamples(polyCurve(P(rt.pts.map(w)),0,CX.R,tag)),pathSamples(polyCurve(P([end,c,rt.plate].map(w)),0,D.rb,tag))]);
  cableFromSamples(key,`${T.net}_${U}`,Sm,D.d/2,{radial:8, tram:'int', tech:T.tech, svc:T.svc, from, to:`bat_${br}`, via:`ci_${U}`, branch:br,
    pts:P([...head.slice(0,-1),...rt.pts.slice(1,-1).map(w),w(c),w(rt.plate)])});
}
/* uneix mostreigs consecutius (l'últim punt de cadascun és el primer del següent, amb la mateixa tangent) */
function joinSamples(list){
  const P=[],T=[],L=[]; let s0=0;
  for(const S of list){ for(let i=P.length?1:0;i<S.P.length;i++){ P.push(S.P[i]); T.push(S.T[i]); L.push(s0+S.L[i]); } s0=L[L.length-1]; }
  return {P,T,L};
}
/* informe per habitatge (consola: __ICT.coaxReport()): cable de l'escena, tub, registres i incidències */
function coaxReport(){
  const plan=cxPlan(), out=[];
  for(const u of UNITS) CXR.forEach((c,i)=>{ const br=`${c.k}_${u.id}`, g=G.cables[`xi_${br}`], tb=(G.tubes||[]).filter(t=>t.branch===br);
    const inc=plan.issues[i].slice(); if(!g) inc.push('sense cable'); else { if(g.to!==`bat_${br}`) inc.push('destinació incorrecta'); if(EL[g.to].unit!==u.id||EL[g.from].unit!==u.id) inc.push('acaba en un altre habitatge'); }
    if(tb.length!==CXP.length+1) inc.push(`${tb.length} trams de tub`);
    out.push({unit:u.id, svc:c.k.slice(0,3), room:c.k.slice(4), cable:g?+g.sm.L[g.sm.L.length-1].toFixed(2):null, tub:+plan.routes[i].len.reduce((a,b)=>a+b,0).toFixed(2), trams:plan.routes[i].len.map(v=>+v.toFixed(2)), regs:CXP.length, inc}); });
  return out;
}
