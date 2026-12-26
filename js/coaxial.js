/* =====================================================================
   XARXA INTERIOR D'USUARI (RTV, TBA, parells trenats i fibra): rutes encastades, registres de pas i comprovacions
   Coordenades de la disposició A de l'habitatge (x, z) i alçada y des del terra de la planta; els altres habitatges són
   simètrics: app.js hi aplica X(), Z() i yb() una sola vegada.
   Recorregut de cada ramal (un tub de Ø20 mm per presa, del RTR al registre de presa), sempre per dins de paret:
     lateral del RTR → extradossat del rebedor → puja per l'envà x = −4,4 → franja alta, per sobre de les portes →
     registre de pas → envà de l'estància → baixada fins al registre de presa.
   Criteris (RD 346/2011, annex III, 5.9–5.13): Ø exterior ≥ 20 mm; un registre de pas cada 15 m com a màxim, a cada gir de
   radi inferior a 120 mm i cada dues corbes de 90°; registre de pas tipus C per a coaxial (mínim 100 × 160 × 40 mm) i
   tipus B per a parells trenats i fibra (100 × 100 × 40 mm).
   ===================================================================== */
'use strict';
const CX={
  r:0.010, R:0.12,                       // tub de Ø20 mm; corbes de 120 mm: per radi no demanen registre
  x0:-3.66,                              // boques dins del RTR (la cara lateral és a x = −3,7)
  xN:-4.385, xF:-4.42,                   // els dos plans de tubs dins de l'envà x = −4,4 (N: cap al rebedor; F: cap a la cuina)
  zs:[-4.645,-4.617,-4.589,-4.561,-4.533,-4.505],   // files de tubs dins de l'extradossat, del fons cap a la cara vista
  rec:0.08,                              // les caixes de presa s'encasten 8 cm respecte de PPOS (cara arran de l'envà)
  lim:{Lmax:15, Rmin:0.12, corbes:2, dmin:0.020}
};
/* extradossat del rebedor: engruixeix la mitgera fins a la cara del RTR (z = −4,45), que així queda encastat */
const XTR={x0:-4.35, x1:-2.2, z0:-4.75, z1:-4.45, t:0.03, rtr:[-3.7,-2.7,1.1,1.9], conf:[-2.6,-2.3,0.2,0.5]};
/* ramals. p: pla de l'envà x = −4,4; s: fila (CX.zs); ym: boca al RTR; h: cota a la franja alta; zt: eix a l'envà de la presa;
   low: baixa per l'envà x = −4,4 i entra a la caixa pel costat (la presa és massa a prop de la cantonada per fer-hi dues corbes).
   Perquè no es creuin: dins de cada pla, com més al fons és la fila, més alta és la franja; a la mateixa fila, la boca del pla
   F és per sota de la del pla N; a cada envà, el tub que va més lluny passa per sobre dels que baixen abans. */
const CXR=[
  {k:'rtv_cuina', p:'N', s:2, ym:1.27,  h:2.43, zt:-1.815}, {k:'rtv_sala', p:'N', s:1, ym:1.24,  h:2.47, zt:-1.785},
  {k:'rtv_d2',    p:'F', s:2, ym:1.21,  h:2.51, zt:-2.185}, {k:'rtv_d1',   p:'F', s:1, ym:1.18,  h:2.55, zt:1.615, low:true},
  {k:'tba_sala',  p:'N', s:0, ym:1.165, h:2.63, zt:-1.785}, {k:'tba_d1',   p:'F', s:0, ym:1.135, h:2.67, zt:1.615},
  {k:'dat_cuina', p:'N', s:3, ym:1.232, h:2.27, zt:-1.815}, {k:'dat_d2',   p:'F', s:3, ym:1.155, h:2.35, zt:-2.215},
  {k:'dat_sala',  p:'N', s:4, ym:1.232, h:2.23, zt:-1.785}, {k:'fo_sala',  p:'N', s:5, ym:1.232, h:2.19, zt:-1.785},
  {k:'dat_d1',    p:'F', s:5, ym:1.155, h:2.31, zt:1.585}
];
/* registres de pas: tres caixes encastades a l'envà x = −4,4, una sobre l'altra i amb la tapa al rebedor, sense barrejar parells
   i fibra, RTV i TBA. a0–a1: tram al llarg de la paret (z); n0–n1: fondària (x; n1 = cara vista); y0–y1: alçada */
const CXG={a0:-2.76, a1:-2.60, n0:-4.445, n1:-4.35};
const CXP=[{el:'rpas', y0:2.17, y1:2.37}, {el:'rpc1', y0:2.41, y1:2.57}, {el:'rpc2', y0:2.60, y1:2.70}];
const CXDIN=0.018;                       // tram de tub que entra dins de cada registre de pas

/* xm: eix de l'envà principal; xr: cara interior de la façana del fons (el model de cases els desplaça, js/cases.js).
   envans interiors: [eix, inici, final, centre, portes [inici, final]]; gruix 10 cm, alçada 2,8 m, pas de porta 2,1 m */
const ENVANS={xm:-4.4, xr:-7.75, t:0.05, H:2.8, cut:1.1, door:2.1, W:[
  ['z',-4.75,4.75,-4.4,[[-3.6,-2.8],[-0.6,0.4],[1.75,2.45]]],
  ['x',-7.75,-4.4,-1.8,[[-5.6,-4.8]]],
  ['x',-4.4,-2.2,-2.2,[]],
  ['x',-4.4,-2.2,1.6,[]],
  ['x',-7.75,-6.0,3.2,[]],
  ['z',3.2,4.75,-6.0,[[3.4,4.1]]]
]};
/* volums massissos on pot anar un tub: mitgera, extradossat i envans amb llindes */
function cxSolids(){
  const S=[[ENVANS.xr,-2.2,0,ENVANS.H,-5,-4.75],[ENVANS.xm,XTR.x1,0,ENVANS.H,XTR.z0,XTR.z1]], t=ENVANS.t;
  const add=(ax,a,b,c,y0,y1)=>{ if(b-a>1e-6) S.push(ax==='x'?[a,b,y0,y1,c-t,c+t]:[c-t,c+t,y0,y1,a,b]); };
  for(const [ax,a0,a1,c,ds] of ENVANS.W){ let a=a0; for(const [p,q] of ds){ add(ax,a,p,c,0,ENVANS.H); add(ax,p,q,c,ENVANS.door,ENVANS.H); a=q; } add(ax,a,a1,c,0,ENVANS.H); }
  return S;
}
/* ramal i: vèrtexs del camí (corbes de radi CX.R), talls al registre de pas i final */
function cxRoute(i){
  const c=CXR[i], q=PPOS[c.k], h=c.h, xp=c.p==='N'?CX.xN:CX.xF, z=CX.zs[c.s], yb0=0.35, e=RPW/2-0.008;   // el tub entra 8 mm dins de la caixa de presa
  const pts=[[CX.x0,c.ym,z],[xp,c.ym,z],[xp,h,z],[xp,h,c.zt]];
  if(c.low) pts.push([xp,yb0,c.zt],[q.x-e,yb0,c.zt]); else pts.push([q.x,h,c.zt],[q.x,yb0+e,c.zt]);
  const segs=[[...pts.slice(0,3),[xp,h,CXG.a0+CXDIN]], [[xp,h,CXG.a1-CXDIN],...pts.slice(3)]];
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
/* comprova tots els ramals: normes, contenció del volum exterior als envans i separació entre tubs */
function cxCheck(){
  const S=cxSolids(), R=CXR.map((_,i)=>cxRoute(i)), out=R.map(()=>[]), T=[];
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
  return {routes:R, issues:out};
}
/* un ramal amb incidències no es dibuixa i queda a CXPLAN.issues */
let CXPLAN=null;
function cxPlan(){
  if(CXPLAN) return CXPLAN;
  CXPLAN=cxCheck();
  CXPLAN.issues.forEach((a,i)=>{ if(a.length) console.warn(`Ramal interior ${CXR[i].k}: ${a.join('; ')}`); });
  return CXPLAN;
}

/* ---------- geometria ---------- */
/* registres de pas de l'habitatge u: caixes encastades, cadascuna amb la seva tapa */
function buildCoaxRegs(u){
  const y=yb(u.f), X=x=>mx(u,x), Z=z=>mz(u,z), t=0.003, col=0x8D9AA8, {a0,a1,n0,n1}=CXG, W=a1-a0, D=n1-n0, am=(a0+a1)/2, nm=(n0+n1)/2;
  for(const g of CXP){
    const el=`${g.el}_${u.id}`, H=g.y1-g.y0, yc=y+(g.y0+g.y1)/2, parts=[];
    const add=(w,h,d,a,yy,n)=>parts.push([new THREE.BoxGeometry(d,h,w),new THREE.Matrix4().makeTranslation(X(n),yy,Z(a)),col]);
    add(W,H,t,am,yc,n0+t/2); for(const s of [-1,1]){ add(t,H,D,am+s*(W-t)/2,yc,nm); add(W,t,D,am,yc+s*(H-t)/2,nm); }
    const lid=ictMesh(new THREE.BoxGeometry(0.005,H+0.012,W+0.012),0xE4E7EA,el,{lidOf:el}); lid.position.set(X(n1+0.0125),yc,Z(am));
    G.pick.push(lid,ictMesh(mergeParts(parts),0xFFFFFF,el,{std:{roughness:0.6,metalness:0,vertexColors:true}}));
  }
}
/* tub d'un ramal (dos trams, tallats al registre de pas). Retorna la ruta, o null si no compleix */
function buildBranchTube(u, k, T){
  const plan=cxPlan(), i=CXR.findIndex(c=>c.k===k); if(plan.issues[i].length) return null;
  const rt=plan.routes[i], y=yb(u.f), w=p=>[mx(u,p[0]),y+p[1],mz(u,p[2])], el=`ci_${u.id}`, br=`${k}_${u.id}`, segs=rt.segs.map(s=>s.map(w));
  const m=ictMesh(mergeParts(segs.map(s=>[tubeGeo(P(s),CX.r,12,undefined,CX.R),new THREE.Matrix4()])),0x9AA3AD,el,{canal:true, opacity:0.32, svc:T.svc, branch:br});
  m.renderOrder=2; G.pick.push(m);
  segs.forEach((s,n)=>{ (G.tubes ||= []).push({el, pts:P(s), r:CX.r, R:CX.R, branch:br, tram:n+1}); tubeMouths(el,P(s),CX.r,{mouth:2, svc:T.svc}); });
  return Object.assign({w}, rt);
}
/* tub i cable d'un ramal coaxial, tots dos a partir del mateix camí. tail: final del connector F del PAU (escena); dins del
   RTR el cable avança fins a la fila del seu tub, hi baixa i surt pel lateral (el de més a l'esquerra, per la boca més alta) */
function buildCoaxBranch(u, k, tail, from, T){
  const rt=buildBranchTube(u,k,T); if(!rt) return;
  const w=rt.w, y=yb(u.f), U=u.id, br=`${k}_${U}`, D=CBL.rg6, [tx,ty,tz]=tail, m0=w(rt.pts[0]), ya=y+(k.startsWith('tba')?1.29:1.50);
  const head=[tail,[tx,ya,tz],[tx,ya,m0[2]],[tx,m0[1],m0[2]],m0];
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
/* informe per habitatge (consola: __ICT.coaxReport()): cables de l'escena, tub, registres i incidències */
function coaxReport(){
  const plan=cxPlan(), out=[];
  for(const u of UNITS) CXR.forEach((c,i)=>{ const br=`${c.k}_${u.id}`, dbl=PRESES.find(p=>p.k===c.k).dbl, tb=(G.tubes||[]).filter(t=>t.branch===br), inc=plan.issues[i].slice(), L=[];
    for(const ab of dbl?['a','b']:['']){ const g=G.cables[`xi_${c.k}${ab}_${u.id}`]; if(!g){ inc.push('sense cable'); continue; }
      L.push(+g.sm.L[g.sm.L.length-1].toFixed(2));
      if(g.to!==`bat_${br}`) inc.push('destinació incorrecta'); if(EL[g.to].unit!==u.id||EL[g.from].unit!==u.id) inc.push('acaba en un altre habitatge'); }
    if(tb.length!==2) inc.push(`${tb.length} trams de tub`);
    out.push({unit:u.id, svc:c.k.split('_')[0], room:c.k.split('_')[1], cable:L, trams:plan.routes[i].len.map(v=>+v.toFixed(2)), regs:1, inc}); });
  return out;
}
