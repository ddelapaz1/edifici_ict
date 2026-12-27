/* =====================================================================
   INTERIORS PRACTICABLES (edifici i cases)
   Tapes dels equips que un instal·lador obre per treballar-hi, i el que hi ha a dins: PAU de fibra, caixes de segregació, roseta de
   parells i bases d'accés de terminal (BAT). Totes s'obren amb doble clic, amb la E en el vol lliure o amb el botó de la fitxa.
   Els repartidors i derivadors (PAU de RTV i de TBA) són blocs de zamac segellats: no s'obren a l'obra i aquí tampoc.
   ===================================================================== */
'use strict';
/* el botó «Obrir» de la fitxa actua sobre la tapa pròpia; la caixa encastada (registre de presa) obre la placa de la seva BAT */
{ const IN={
    pau_fo:"La tapa va amb un cargol (al model s'abat cap amunt). A dins, les dues fibres de l'escomesa donen unes voltes al rodet, que respecta un radi mínim de 20 mm, i s'empalmen per fusió amb dos pigtails; cada empalmament queda protegit amb una funda termoretràctil. Els pigtails acaben en connectors SC/APC endollats per darrere als dos adaptadors.",
    cseg:"Els tubs del cable de distribució hi passen de llarg; només s'obre el de les fibres d'aquest registre, que entra a la safata. A la safata, cada fibra s'empalma per fusió amb la de l'escomesa d'un habitatge i en queden unes voltes de reserva per poder refer l'empalmament.",
    pau_pt:"Sota la tapa hi ha un circuit amb dues preses RJ45 i els borns: el parell 1 (blanc i blau) va a la línia 1 i el parell 2 (blanc i taronja), a la línia 2. Cada parell acaba als contactes 4 i 5 de la seva presa.",
    rtv:"Darrere de la placa hi ha el mecanisme de zamac amb la brida que subjecta el coaxial: la malla fa contacte amb la brida i el conductor central, amb el born. A la caixa es deixa una mica de cable de reserva.",
    tba:"Darrere de la placa hi ha el mecanisme amb la brida que subjecta el coaxial: la malla fa contacte amb la brida i el conductor central, amb el born.",
    dat:"Darrere de la placa hi ha el mòdul RJ45 femella. Els vuit conductors del cable van als contactes per desplaçament d'aïllant (IDC), quatre a cada costat, segons el codi de colors T568B, i es destrenen tan poc com es pot.",
    fo:"Darrere de la placa hi ha unes voltes de fibra de reserva i un connector SC/APC endollat per dins a l'adaptador. La segona fibra queda enrotllada, sense connectar."};
  for(const e of Object.values(EL)){
    const m=/^(pau_fo|pau_pt|cseg|bat|rp)_/.exec(e.id); if(!m || e.id==='rp_fo' || e.id==='rp_pt') continue;
    if(m[1]==='rp'){ e.openOf='bat_'+e.id.slice(3); continue; }
    e.openOf=e.id; e.more=['Per dins (doble clic per obrir-ho)', IN[m[1]==='bat'?e.ptype:m[1]]];
  } }

/* fibra o fil solt entre dos punts (Bézier) */
const inFib=(p0,c0,c1,p1,r,c,n=12)=>pFib(bezS(p0,c0,c1,p1,n),r,c,6);
const inCyl=(a,b,r,c,r2=r,k=10)=>{ const A=V(...a), B=V(...b), d=B.clone().sub(A), q=new THREE.Quaternion().setFromUnitVectors(UP,d.clone().normalize());
  return [new THREE.CylinderGeometry(r2,r,d.length(),k),new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5),q,V(1,1,1)),c]; };
/* caixa buida de w × h entre z0 i z1, parets de gruix t; front: amb fons a z1 (tapa) o a z0 (base) */
const boxShell=(w,h,z0,z1,t,c,front)=>{ const a=w/2,b=h/2, zf=front?[z1-t,z1]:[z0,z0+t], zs=front?[z0,z1-t]:[z0+t,z1];
  return [pBox(-a,a,-b,b,...zf,c),pBox(-a,-a+t,-b,b,...zs,c),pBox(a-t,a,-b,b,...zs,c),pBox(-a+t,a-t,b-t,b,...zs,c),pBox(-a+t,a-t,-b,-b+t,...zs,c)]; };
/* part d'un model glTF: només els materials que compleixen re */
function modelPart(k,el,re,x,y,z){ const rec={}; MODELS[k].scene.traverse(n=>{ if(n.isMesh && !re.test(n.material.name)) rec[n.material.name]=null; }); return placeModel(k,el,x,y,z,rec,0); }
/* tapa practicable. M: matriu local de l'equip; h: frontissa en coordenades de l'equip; kind i open: gir (regLeaf);
   lid(q): construeix la tapa, amb q = desplaçament de l'origen de l'equip dins de la frontissa; inside(): el que només es veu oberta;
   solo: malles que només es veuen tancada (versió fusionada). own: no s'obre amb l'opció general «obre els registres» */
function lidBox(el, needs, M, h, kind, open, lid, inside, o={}){
  const g=new THREE.Group(), piv=new THREE.Group(), from=()=>G.meshes.length; g.applyMatrix4(M); piv.position.set(...h); g.add(piv); (ROOT||scene).add(g);
  let n=from(); withRoot(piv,()=>lid(h.map(v=>-v))); const lm=G.meshes.slice(n); G.pick.push(...lm.filter(m=>!m.userData.decal));
  n=from(); withRoot(g,inside); const inner=G.meshes.slice(n);
  return regLeaf({key:'tapa:'+el, of:el, own:true, needs, piv, kind, base:0, open, shell:o.solo?o.solo[0]:lm[0], inner:o.solo?[...lm,...inner]:inner, solo:o.solo});
}
/* safata d'empalmament de la CTO, a escala k i transformada per M (oberta cap a +z) */
function trayAt(parts, M, k, n, dark){
  const t=[], S=M.clone().multiply(new THREE.Matrix4().makeRotationY(Math.PI)).multiply(new THREE.Matrix4().makeScale(k,k,k));
  ctoTray(t,0,0,0,true,dark?{n,C:0x34373B,C2:0x4A4E53}:{n}); for(const [g,m,c] of t) parts.push([g,S.clone().multiply(m),c]);
}

/* ---------- PAU de fibra (231502) ---------- */
/* s: costat local per on entra l'escomesa (+1, dreta de qui mira la caixa) */
function openPauFo(u, el, PO, rot, s){
  const M=new THREE.Matrix4().makeRotationY(rot).setPosition(PO), gl=!!MODELS.pauFo.scene, H=0.0468, W=0.1194, C=0xF4F4F0;
  let base; const g=new THREE.Group(); g.applyMatrix4(M); (ROOT||scene).add(g);
  withRoot(g,()=>{ base=gl?modelPart('pauFo',el,/^(?!tapa|etiqueta)/,0,0,0)[0]:partsMesh(el,boxShell(W,2*H,0,0.0124,0.002,C)); addProxy(base,new THREE.BoxGeometry(0.15,0.13,0.05).translate(0,0,0.02)); });
  lidBox(el,`rtr_${u.id}`,M,[0,H,0.0128],'rotx',-2.0,q=>{
    if(gl) modelPart('pauFo',el,/^(tapa|etiqueta)/,...q);
    else { partsMesh(el,boxShell(W,2*H,0,0.0202,0.002,C,true).map(([b,m,c])=>[b,at4(0,-H,0).multiply(m),c]));
      rPlane(el,0.08,0.0243,V(0,-H-0.0123,0.0207),V(0,0,1),textTex(['PAU FIBRA ÒPTICA','1   2   3   4'],{w:400,h:120,fs:[40,34],bold:[true],bg:'#1A1A1B',fg:'#FFFFFF'})); } },
  ()=>{ const p=[], cx=0.02, cy=0.002, Y=0xF2C200;
    p.push(inCyl([s*0.0517,0.0233,0.007],[s*0.047,0.0233,0.007],0.0022,0x2A2D31));                                  // final de la coberta de l'escomesa
    for(let i=0;i<2;i++){ const c=FO12[i], r=0.0252+0.0007*i, top=cy+r, z=0.0045+0.0006*i, ys=-0.0404+0.0036*i, r2=r+0.0018, z2=0.0068, x=[-0.04123,-0.02158][i], mt=-0.05004+SC_MATE, ye=mt+SC_PLUG;
      p.push(s>0?inFib([0.047,0.0233,0.007],[0.042,0.0255,0.006],[0.034,top,z],[cx,top,z],0.0005,c):inFib([-0.047,0.0233,0.007],[-0.03,0.038,0.006],[0,top,z],[cx,top,z],0.0005,c));
      for(let k=0;k<3;k++) p.push([new THREE.TorusGeometry(r+k*0.0004,0.00045,5,48),at4(cx,cy,z-k*0.0004),c],[new THREE.TorusGeometry(r2+k*0.0004,0.00055,5,48),at4(cx,cy,z2+k*0.0005),PIGTAIL]);
      p.push(inFib([cx-r,cy,z],[cx-r,-0.022,z],[-0.014,ys,0.0045],[-0.002,ys,0.0045],0.0005,c), inCyl([-0.002,ys,0.0045],[0.041,ys,0.0045],0.0015,0xDCE6EC));                   // empalmament amb funda termoretràctil
      p.push(inFib([0.041,ys,0.0045],[0.054,ys,0.0045],[cx+r2,-0.024,z2],[cx+r2,cy,z2],0.00055,PIGTAIL), inFib([cx,cy+r2,z2],[-0.004,cy+r2+0.004,0.010],[x,0.042,0.0235],[x,ye,0.0235],0.00055,PIGTAIL));
      p.push([new THREE.BoxGeometry(0.009,0.0245,0.0074),at4(x,mt+0.0127,0.0235),SC_GREEN], inCyl([x,ye-0.027,0.0235],[x,ye,0.0235],0.0032,0x9CCFB0,0.0013)); }                      // connectors posteriors
    partsMesh(el,p,{pick:true}); });
}

/* ---------- caixes de segregació ---------- */
/* edifici (231301): porta lateral, tubs en pas a l'esquerra i safata negra amb els empalmaments de la planta */
function openCseg(f){
  const el=`cseg_${f}`, y=yb(f)+CSEG.y, M=at4(CSEG.x,y,CSEG.zb), gl=!!MODELS.caixaFo.scene, W=0.153, hh=CSEG.hh, C=0xEFEDE3, zg=CSEG.gz-CSEG.zb, last=f===NF;
  const g=new THREE.Group(); g.applyMatrix4(M); scene.add(g);
  withRoot(g,()=>{ const b=gl?modelPart('caixaFo',el,/^(?!porta)/,0,0,0)[0]:partsMesh(el,boxShell(W,2*hh,0,0.0305,0.0025,C)); addProxy(b,new THREE.BoxGeometry(0.17,0.27,0.09).translate(0,0,0.04)); });
  lidBox(el,`rs_${f}`,M,[-W/2,0,0.031],'rot',-1.9,q=>{
    if(gl) modelPart('caixaFo',el,/^porta/,...q); else partsMesh(el,boxShell(W,2*hh,0,0.035,0.0025,C,true).map(([b,m,c])=>[b,at4(W/2,0,0).multiply(m),c])); },
  ()=>{ const p=[], tx=0.020, zt=0.031, xf=CSEG.xf-CSEG.x, mine=(f-1)%6, Y=0xF2C200, nh=SIDES.length;
    trayAt(p,at4(tx,0,zt).multiply(new THREE.Matrix4().makeRotationZ(Math.PI/2)),0.7,2*nh,true);
    for(const sx of [-1,1]) for(const sy of [-1,1]) p.push(inCyl([tx+sx*0.030,sy*0.044,0.0025],[tx+sx*0.030,sy*0.044,zt-0.001],0.003,C));
    /* cable de distribució: coberta fins a la brida, i sis tubs que segueixen cap a la planta següent (a l'última s'acaben) */
    p.push(inCyl([xf,-hh,zg],[xf,-0.088,zg-0.004],0.004,Y)); if(!last) p.push(inCyl([xf,0.088,zg-0.004],[xf,hh,zg],0.004,Y));
    for(let k=0;k<6;k++){ const x=xf-0.013+(k-2.5)*0.0030, a=[xf+(k-2.5)*0.0008,-0.088,zg-0.004], z=0.014, c=FO12[k];
      p.push(inFib(a,[a[0],-0.074,zg-0.006],[x,-0.070,z],[x,-0.050,z],0.0011,c));
      if(k===mine){ p.push(inFib([x,-0.050,z],[x,-0.012,z],[-0.022,-0.020,zt+0.002],[tx-0.0335,-0.030,zt+0.0025],0.0011,c));
        for(let i=0;i<nh*2;i++) p.push(inFib([tx-0.0335,-0.030,zt+0.0025],[tx-0.031,-0.012,zt+0.0025],[tx-0.0195-0.0004*i,0.004,zt+0.002],[tx-0.0195-0.0004*i,0.0168,zt+0.002],0.0002,FO12[i])); }
      if(last){ if(k!==mine) p.push(inCyl([x,-0.050,z],[x,0.018+k*0.007,z],0.0011,c), inCyl([x,0.018+k*0.007,z],[x,0.021+k*0.007,z],0.0014,0x2A2D31)); }
      else { p.push(inCyl([x,k===mine?0.020:-0.050,z],[x,0.050,z],0.0011,c), inFib([x,0.050,z],[x,0.070,z],[a[0],0.074,zg-0.006],[a[0],0.088,zg-0.004],0.0011,c)); if(k===mine) p.push(inCyl([x,0.017,z],[x,0.020,z],0.0014,0x2A2D31)); } }
    /* escomeses: dues fibres per habitatge, de la coberta a la safata */
    SIDES.forEach((k,n)=>{ const x=CSEG.gx[k]-CSEG.x; p.push(inCyl([x,hh,zg],[x,0.084,zg],0.0019,Y));
      for(let j=0;j<2;j++){ const i=2*n+j, xe=tx+0.0308-0.00028*i; p.push(inFib([x+(j-0.5)*0.0012,0.084,zg],[x+(j-0.5)*0.0012,0.066,zg+0.003],[xe,0.068,zt+0.004],[xe,0.0511,zt+0.003],0.00045,FO12[j])); } });
    partsMesh(el,p,{pick:true}); });
}
/* cases: caixa de 160 × 90 × 80 mm; el cable de distribució passa per darrere de la safata, de banda a banda */
function openCsegC(i, el, cx, cy, z0){
  const M=at4(cx,cy,z0), W=0.16, H=0.09, C=0xF2F2F2, zc=0.05, Y=0xF2C200, thru=i===2, us=[-0.03,0.03];
  const g=new THREE.Group(); g.applyMatrix4(M); (ROOT||scene).add(g);
  withRoot(g,()=>addProxy(partsMesh(el,boxShell(W,H,0,0.077,0.0025,C),{pick:true}),new THREE.BoxGeometry(0.26,0.26,0.2).translate(0,0,0.04)));
  lidBox(el,`rs_${i}`,M,[-W/2,0,0.077],'rot',-1.9,()=>partsMesh(el,[pBox(0,W,-H/2,H/2,0,0.003,C),pBox(0.03,0.13,-0.0005,0.0245,0.003,0.0055,0x0AA5C2),...boxShell(W-0.006,H-0.006,-0.004,-0.0001,0.0015,C).slice(1).map(([b,m,c])=>[b,at4(W/2,0,0).multiply(m),c])]),
  ()=>{ const p=[], zt=0.060, k=0.56;
    trayAt(p,at4(0,-0.004,zt),k,4); for(const sx of [-1,1]) p.push(inCyl([sx*0.034,-0.004,0.0025],[sx*0.034,-0.004,zt-0.001],0.003,0xD9DBDC));
    for(const s of thru?[-1,1]:[-1]) p.push(inCyl([s*0.080,0,zc],[s*0.068,0,zc],0.004,Y));
    const mine=2-i;
    for(let n=0;n<6;n++){ const y=-0.020+n*0.0045, a=(n-2.5)*0.0008, c=FO12[n], L=[-0.068,a,zc];
      if(n===mine) p.push(inFib(L,[-0.052,a,zc],[-0.052,0.033,zc+0.006],[-0.006,0.0265,zt+0.002],0.0011,c), ...[0,1,2,3].map(q=>inFib([-0.006,0.0265,zt+0.002],[0.002,0.0265,zt+0.002],[0.006,0.0116+0.0004*q,zt+0.0015],[0.0134,0.0116+0.0004*q,zt+0.0015],0.0002,FO12[q])));
      else if(thru) p.push(inFib(L,[-0.056,a,zc],[-0.056,y,0.036],[-0.036,y,0.036],0.0011,c), inCyl([-0.036,y,0.036],[0.036,y,0.036],0.0011,c), inFib([0.036,y,0.036],[0.056,y,0.036],[0.056,a,zc],[0.068,a,zc],0.0011,c));
      else p.push(inFib(L,[-0.056,a,zc],[-0.056,y,0.036],[-0.040+n*0.004,y,0.036],0.0011,c)); }
    us.forEach((x,n)=>{ p.push(inCyl([x,H/2,zc],[x,0.037,zc],0.0019,Y)); for(let j=0;j<2;j++){ const ye=-0.004-0.0246+0.0002*(2*n+j); const A=[0.050,0.0315+j*0.0008,zt+0.003]; p.push(inFib([x+(j-0.5)*0.0012,0.037,zc],[x+(j-0.5)*0.0012,0.0315,zc+0.006],[0.030,0.0325+j*0.0008,zt+0.003],A,0.00045,FO12[j]), inFib(A,[0.066,0.0305,zt+0.003],[0.066,ye-0.001,zt+0.004],[0.0415,ye,zt+0.003],0.00045,FO12[j])); } });
    partsMesh(el,p,{pick:true}); });
}

/* ---------- PAU de parells: roseta doble RJ45 ---------- */
/* s1: costat local de la línia 1 */
function openPauPt(u, el, rx, ry, zw, rot, s1){
  const M=new THREE.Matrix4().makeRotationY(rot).setPosition(rx,ry,zw), W=0.062, h=W/2, C=0xF4F4F0, DK=0xE4E4DE;
  const g=new THREE.Group(); g.applyMatrix4(M); (ROOT||scene).add(g);
  withRoot(g,()=>{ const p=[[rrectGeo(0.072,0.072,0.006,0.006,0.002),at4(0,0,0.003),0xE9E9E3]];
    for(const dx of [-0.017,0.017]){ p.push(pBox(dx-0.00825,dx+0.00825,-h,-0.010,0.012,0.030,0xF7F7F4),pBox(dx-0.0068,dx+0.0068,-h-0.0003,-h+0.004,0.015,0.027,0x1E2022));      // preses RJ45, amb la boca cap avall
      for(let k=0;k<8;k++) p.push(pBox(dx-0.0053+k*0.0014,dx-0.0045+k*0.0014,-h-0.0005,-h+0.0003,0.018,0.024,0xC9A13A)); }
    addProxy(partsMesh(el,p,{pick:true}),new THREE.BoxGeometry(0.12,0.12,0.08).translate(0,0,0.02)); });
  lidBox(el,`rtr_${u.id}`,M,[0,h,0.006],'rotx',-2.0,()=>{ const z1=0.030, t=0.002;
    const p=[[rrectGeo(W,W,0.004,0.003,0.0015),at4(0,-h,z1-0.002),C],pBox(-h,-h+t,-W,0,0,z1-0.0015,C),pBox(h-t,h,-W,0,0,z1-0.0015,C),pBox(-h+t,h-t,-t,0,0,z1-0.0015,C)];
    for(const [a,b] of [[-h+t,-0.0256],[-0.0084,0.0084],[0.0256,h-t]]) p.push(pBox(a,b,-W,-W+t,0,z1-0.0015,C));                                                      // costat de baix, amb el pas de les boques
    p.push(pBox(-0.021,0.021,-h+0.0135,-h+0.0245,z1-0.0005,z1+0.0008,DK),pBox(-0.011,0.011,-h-0.002,-h+0.006,z1-0.0005,z1+0.0006,DK)); for(const dx of [-0.017,0.017]) p.push(pBox(dx-0.005,dx+0.005,-h-0.0155,-h-0.0105,z1-0.0005,z1+0.0006,DK));
    partsMesh(el,p); },
  ()=>{ const p=[pBox(-0.027,0.027,-0.027,0.024,0.0062,0.0078,0x1F6B45)], W1=0xF2F2EE;
    for(const [x,y] of [[-0.022,0.019],[0.022,0.019]]) p.push(inCyl([x,y,0.0078],[x,y,0.0092],0.0028,0xC4C8CB));                                                               // cargols del circuit
    [[s1,0x1F5FD0],[-s1,0xF07F14]].forEach(([s,c],n)=>{ const x=s*0.017;
      p.push(pBox(x-0.0075,x+0.0075,-0.005,0.007,0.0078,0.018,0xE8E6DC));
      [[-0.0035,c],[0.0035,W1]].forEach(([dx,cc],j)=>{ const X=x+dx; p.push(pBox(X-0.0004,X+0.0004,-0.004,0.0075,0.012,0.0184,0xC4C8CB),pBox(X-0.0004,X+0.0004,-0.010,-0.005,0.0078,0.0084,0xC9A13A));
        p.push(inFib([s*0.0012,-0.027+n*0.001,0.0125],[s*0.0015,0.004,0.014],[X,0.018,0.020],[X,0.0055,0.0178],0.00055,cc)); }); });
    p.push(inCyl([0,-0.031,0.010],[0,-0.025,0.0125],0.0022,0xE9E4D6)); partsMesh(el,p,{pick:true}); });
}

/* ---------- BAT ---------- */
/* Finestres de l'envà on hi ha un registre de presa encastat (js/app.js, buildPartitions): [inici, final, y0, y1, dir] */
const BATW2=0.038;   // mig costat del forat: la placa (80 mm) el tapa
function batHoles(u,[ax,a0,a1,m]){ if(ax!=='x') return [];
  const D=distOf(u); return D.CXR.map(({k})=>D.PPOS[k]).filter(q=>Math.abs(q.z-q.dir*0.09-m)<0.003 && q.x>a0 && q.x<a1).map(q=>[q.x-BATW2,q.x+BATW2,0.35-BATW2,0.35+BATW2,q.dir]); }
/* peces compartides per totes les BAT d'un tipus: A, la placa amb les finestres; B, el mecanisme que queda a la caixa */
const BATG={};
/* ends: finals dels cables de dades o de fibra dins de la caixa (escena); L: peces locals que ha recollit batPlate() */
function openBat(el, t, dbl, Mw, L, solo, ends, labels){
  const F=BATZ+BATT, K=BATG[t+dbl] ||= (()=>{
    const sq=(w,h,r)=>{ const s=new THREE.Shape(), a=w/2,b=h/2; s.moveTo(-a+r,-b); s.lineTo(a-r,-b); s.quadraticCurveTo(a,-b,a,-b+r); s.lineTo(a,b-r); s.quadraticCurveTo(a,b,a-r,b); s.lineTo(-a+r,b); s.quadraticCurveTo(-a,b,-a,b-r); s.lineTo(-a,-b+r); s.quadraticCurveTo(-a,-b,-a+r,-b); return s; };
    const A=L.A.slice(), B=L.B.slice(), win=(x,w,h)=>{ const p=new THREE.Path(); p.moveTo(x-w/2,-h/2); p.lineTo(x-w/2,h/2); p.lineTo(x+w/2,h/2); p.lineTo(x+w/2,-h/2); p.closePath(); return p; };
    const plate=wins=>{ const s=sq(BATW-0.002,BATW-0.002,0.005); s.holes.push(...wins); A.push([new THREE.ExtrudeGeometry(s,{depth:BATT-0.002,bevelEnabled:true,bevelThickness:0.001,bevelSize:0.001,bevelOffset:0,bevelSegments:2,curveSegments:6}),at4(0,0,BATZ+0.001),BATC.plate]); };
    if(t==='dat') plate((dbl?[-0.0105,0.0105]:[0]).map(x=>win(x,0.0176,0.0206))); if(t==='fo') plate([win(0,0.0246,0.0226)]);
    const Z=0xB4BBC1, GV=0xC4C8CB;   // bastiment metàl·lic que subjecta el mecanisme a la caixa
    B.push(pBox(-0.035,0.035,0.029,0.035,0.0382,0.0396,GV),pBox(-0.035,0.035,-0.035,-0.029,0.0382,0.0396,GV),pBox(-0.035,-0.029,-0.029,0.029,0.0382,0.0396,GV),pBox(0.029,0.035,-0.029,0.029,0.0382,0.0396,GV));
    for(const x of [-0.032,0.032]) B.push(inCyl([x,0,0.0396],[x,0,0.0400],0.0026,0x8E959B));
    if(t==='rtv'||t==='tba'){ B.push([rrectGeo(0.052,0.030,0.018,0.003,0.001),at4(0,0,0.0312),Z]);
      for(const s of [-1,1]) B.push(pBox(s*0.0075-0.002,s*0.0075+0.002,0.014,0.024,0.010,0.034,Z),inCyl([s*0.0075,0.019,0.034],[s*0.0075,0.019,0.0362],0.0024,0x8E959B));
      B.push(pBox(-0.0095,0.0095,0.0155,0.0225,0.0300,0.0325,Z),pBox(-0.029,-0.024,-0.006,0.006,0.034,0.0385,GV),pBox(0.024,0.029,-0.006,0.006,0.034,0.0385,GV)); }                 // brida del coaxial
    if(t==='dat') for(const x of dbl?[-0.0105,0.0105]:[0]){ B.push(pBox(x-0.0072,x+0.0072,-0.009,0.009,0.024,0.0505,0xF1F1EC));
      for(const s of [-1,1]) B.push(pBox(x+s*0.0062-0.0018,x+s*0.0062+0.0018,-0.009,0.009,0.0185,0.024,0x3A3D41)); }
    if(t==='dat'||t==='fo') B.push(pBox(-0.029,0.029,-0.0115,-0.0095,0.037,0.0385,GV),pBox(-0.029,0.029,0.0095,0.0115,0.037,0.0385,GV));
    return {A:mergeParts(A),B:mergeParts(B)}; })();
  const std={std:{roughness:0.45,metalness:0,vertexColors:true}}, inv=Mw.clone().invert();
  lidBox(el,null,Mw,[0,BATW/2,BATZ],'rotx',-2.0,q=>{ ictMesh(K.A,0xFFFFFF,el,std).position.set(...q);
    for(const [tx,x,y,w,h] of labels) rPlane(el,w,h,V(x,y-BATW/2,F-BATZ+0.0002),V(0,0,1),tx,{opacity:0.999}); },
  ()=>{ G.pick.push(ictMesh(K.B,0xFFFFFF,el,std)); if(!ends.length) return;
    const p=[], E=ends.map(e=>V(...e).applyMatrix4(inv)).sort((a,b)=>a.x-b.x);
    if(t==='dat') E.forEach((e,n)=>{ const cx=dbl?[-0.0105,0.0105][n]:0;                       // vuit conductors, quatre a cada costat del mòdul
      for(let i=0;i<8;i++){ const s=i<4?-1:1, y=0.0066-(i%4)*0.0044, a=i*Math.PI/4;
        p.push(inFib([e.x+Math.cos(a)*0.0018,e.y,e.z+Math.sin(a)*0.0018],[e.x+Math.cos(a)*0.0024,e.y-0.012,e.z],[cx+s*0.0135,y,Math.min(0.012,e.z+0.012)],[cx+s*0.0066,y,0.0190],0.0005,T568B[i])); } });
    if(t==='fo'){ const e=E[0], mt=F+0.006-SC_MATE, ze=mt-SC_PLUG, zr=-0.030;
      p.push([new THREE.BoxGeometry(0.009,0.0074,0.0245),at4(0,0,mt-0.0127),SC_GREEN], inCyl([0,0,ze+0.027],[0,0,ze],0.0032,0x9CCFB0,0.0013));
      for(let i=0;i<2;i++){ const r=0.0265+0.001*i, c=FO12[i]; p.push(inFib([e.x+(i-0.5)*0.001,e.y,e.z],[e.x,e.y-0.030,e.z],[r,-0.024,zr],[r,0,zr],0.0005,c)); for(let k=0;k<4;k++) p.push([new THREE.TorusGeometry(r+0.0004*k,0.00045,5,44),at4(0,0,zr+0.0009*k),c]); }
      p.push(inFib([-0.0265,0,zr],[-0.0265,0.020,zr],[0,0,zr-0.004],[0,0,ze],0.0005,FO12[0])); }
    partsMesh(el,p); }, {solo});
}
