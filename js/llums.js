/* =====================================================================
   ENLLUMENAT DELS HABITATGES (compartit pels dos models)
   Una sola taula d'estances per a tot: el shader (js/grafics.js) en treu la làmpada que il·lumina cada fragment, i buildLlums()
   hi col·loca els punts de llum i els mecanismes. Coordenades de la disposició A (x, z), com a js/coaxial.js; si s'hi canvien
   els envans, cal canviar també els rectangles d'aquí.
   Estança: {k, name, r:[[x0,x1,z0,z1, x i z del punt de llum]…], t: tipus de lluminària, sw:[[x,z,sentit,alçada]…]}
     r: zones de l'estança, cadascuna amb el seu punt de llum (totes van al mateix circuit)
     sw: mecanismes. Amb un de sol és un interruptor; amb dos, commutadors (la llum s'encén i s'apaga des de tots dos)
   És decoratiu: l'enllumenat no forma part de la ICT.
   ===================================================================== */
'use strict';
const SWH=1.05, SWB=0.72;                    // alçada dels mecanismes: al costat de la porta i a la capçalera del llit
function llumsTable(n){                      // n: dormitoris (edifici) o 0 (cases)
  if(!n) return [
    {k:'reb', name:'rebedor', r:[[-5.5,-2.2,-4.75,-2.2,-3.8,-3.4]], sw:[[-2.2,-3.56,'-x'],[-5.45,-3.76,'+x']]},
    {k:'cui', name:'cuina', t:'led', r:[[-9.25,-5.5,-4.75,-1.8,-7.4,-3.2]], sw:[[-5.55,-2.62,'-x'],[-6.16,-1.85,'-z']]},
    {k:'sal', name:"sala d'estar", t:'gran', r:[[-9.25,-5.5,-1.8,2.95,-7.4,0.5]], sw:[[-6.16,-1.75,'+z'],[-5.55,1.58,'-x']]},
    {k:'d2', name:'dormitori 2', r:[[-5.5,-2.2,-2.2,1.6,-3.8,-0.3]], sw:[[-5.45,0.47,'+x'],[-4.18,1.55,'-z',SWB]]},
    {k:'d1', name:'dormitori 1', r:[[-5.5,-2.2,1.6,4.75,-3.8,3.2]], sw:[[-5.45,2.53,'+x'],[-5.45,4.52,'+x',SWB]]},
    {k:'ban', name:'bany', r:[[-9.25,-5.5,2.95,4.75,-7.3,3.8]], sw:[[-6.73,2.9,'-z']]}
  ];
  const xm=-5.2, xr=-11.25, b=-2.15, f=-1.1, d=1.6, q=n===4;
  const T=[
    {k:'reb', name:'rebedor', r:[[xm,-2.2,-4.75,f,-3.7,-2.9]], sw:[[-2.2,-2.32,'-x'],[-5.15,-2.3,'+x']]},
    {k:'sal', name:"sala d'estar", t:'gran', r:[[xm,-2.2,f,4.75,-3.7,1.6]], sw:[[-2.2,-0.85,'-x'],[-2.2,3.6,'-x']]},
    {k:'cui', name:'cuina', t:'led', r:[[q?-8.6:xr,xm,-4.75,b,q?-6.9:-8.0,-3.35]], sw:[[-5.25,-2.62,'-x']]},
    {k:'b1', name:'bany 1', t:'petit', r:[[-7.65,xm,f,0.25,-6.6,-0.45]], sw:[[-7.7,-0.12,'-x']]},
    {k:'b2', name:'bany 2', t:'petit', r:[[-6.9,xm,0.25,d,-6.3,0.8]], sw:[[-6.95,1.19,'-x']]},
    {k:'pas', name:'passadís', t:'petit', r:[[q?-9.5:-8.6,xm,b,f,-6.6,-1.62],[-8.6,-6.9,f,d,-8.1,0.7]], sw:[[-5.45,-2.1,'+z'],[-8.55,-0.5,'+x']]},
    {k:'P', name:'dormitori 1', r:[[xr,-7.75,d,4.75,-9.4,3.2]], sw:[[-8.6,d+0.05,'+z'],[xr,2.41,'+x',SWB]]},
    {k:'M', name:`dormitori ${n===2?2:3}`, r:[[xr,-8.6,q?f:b,d,-9.9,q?0.25:-0.3]], sw:[[-8.65,1.475,'-x'],[xr,q?0.07:-0.46,'+x',SWB]]},
    n===2 ? {k:'F', name:'menjador', t:'pendent', r:[[-7.75,xm,d,4.75,-5.8,3.17]], sw:[[-6.83,d+0.05,'+z']]}
      : {k:'F', name:'dormitori 2', r:[[-7.75,xm,d,4.75,-6.5,3.1]], sw:[[-6.83,d+0.05,'+z'],[-6.86,4.75,'-z',SWB]]}
  ];
  if(q) T.push({k:'R', name:'dormitori 4', r:[[xr,-8.6,-4.75,b,-9.9,-3.3]], sw:[[-9.52,b-0.05,'-z'],[xr,-3.2,'+x',SWB]]},
    {k:'saf', name:'safareig', t:'petit', r:[[xr,-9.5,b,f,-10.3,-1.5]], sw:[[-9.33,f-0.05,'-z']]});
  return T;
}
const LLT={}; const llumsOf=n=>LLT[n] ||= llumsTable(n);
const LLN = MODEL==='cases' ? 4 : 4*CONF.nf;                          // habitatges (o forats de terrassa) que coneix el shader
const llumsUnit = u => MODEL==='cases' ? UNITS.indexOf(u) : (u.f-1)*4+'ABCD'.indexOf(u.s);
/* GLSL: gfxHab(a, n, r) torna el número d'estança del punt a (disposició A) d'un habitatge de n dormitoris, i r, el punt de llum */
function llumsGLSL(){
  const F=v=>(+v).toFixed(3), one=n=>llumsOf(n).map((e,i)=>e.r.map(([x0,x1,z0,z1,x,z])=>`if(a.x>=${F(x0)} && a.x<${F(x1)} && a.y>=${F(z0)} && a.y<${F(z1)}){ r=vec2(${F(x)},${F(z)}); return ${i}.0; }`).join('\n')).join('\n');
  return `uniform float uRooms[${LLN}];
  float gfxHab(vec2 a, float n, out vec2 r){
    ${MODEL==='cases' ? one(0) : [2,3,4].map(n=>`if(n>${n-1}.5 && n<${n}.5){ ${one(n)} }`).join('\n')}
    r=a; return 15.0; }
  /* 1.0 si l'estança és encesa. id = 100 + 16 × habitatge + estança; uRooms: un bit per estança */
  float gfxLit(float id){ float i=id-100.0, u=floor(i/16.0+0.001), k=i-16.0*u; return step(0.5,mod(floor(uRooms[int(u+0.5)]/floor(exp2(k)+0.5)+0.001),2.0)); }`;
}

/* ---------- estat ---------- */
const LLUMS={on:new Map(), mask:new Float32Array(LLN)};              // on: estances que algú ha encès o apagat a mà ('1A:cui' → true/false)
/* sense tocar res, de nit s'encenen totes; amb la façana tancada, només algunes finestres */
function llumAuto(i,k){ if(!GFX.night||GFX.night<=0.3) return false; if(GU.uLampAll.value>0.5) return true; const h=Math.sin((i*16+k+1)*12.9898)*43758.5453; return h-Math.floor(h)>0.42; }
function llumOn(key){ const v=LLUMS.on.get(key); if(v!==undefined) return v; const [id,k]=key.split(':'), u=UNITS.find(u=>u.id===id); return llumAuto(llumsUnit(u),llumsOf(u.nd||0).findIndex(e=>e.k===k)); }
function llumsSync(){
  for(let i=0;i<LLN;i++){ let m=0; for(let k=0;k<12;k++) if(llumAuto(i,k)) m+=2**k; LLUMS.mask[i]=m; }
  for(const [key,v] of LLUMS.on){ const [id,q]=key.split(':'), u=UNITS.find(u=>u.id===id), i=llumsUnit(u), k=llumsOf(u.nd||0).findIndex(e=>e.k===q), b=2**k, has=Math.floor(LLUMS.mask[i]/b)%2===1; if(has!==v) LLUMS.mask[i]+=v?b:-b; }
}
function llumToggle(l){                      // l: fulla del mecanisme (regLeaf amb light)
  S.leaf.set(l.key,!leafOpen(l)); const v=!llumOn(l.light); LLUMS.on.set(l.light,v); llumsSync(); invalidate();
  announce(`${leafName(l)}: llum ${v?'encès':'apagat'}.`); return v;
}

/* ---------- punts de llum i mecanismes d'un habitatge ---------- */
function buildLlums(u){
  AM.bulb ||= (()=>{ const m=archPlain(0xF4F1EA,{roughness:0.5}); m.defines.GFX_BULB=1; AM.list.push(m); return m; })();   // difusor: brilla si l'estança és encesa
  AM.pilot ||= (()=>{ const m=archPlain(0xD98A3A,{emissive:0xB4520E}); AM.list.push(m); return m; })();
  const y=yb(u.f), o={floor:u.f,unit:u.id}, H=ENVANS.H, C=(x,z,r,y0,y1,m,rt=1)=>UG(u,new THREE.CylinderGeometry(0.5*rt,0.5,1,28),x-r,x+r,y+y0,y+y1,z-r,z+r,m,o);
  const D=(x,z,a,b,y0,y1,m)=>UG(u,new THREE.BoxGeometry(1,1,1),x-a,x+a,y+y0,y+y1,z-b,z+b,m,o);
  for(const e of llumsOf(u.nd||0)){
    for(const [,,,,x,z] of e.r){
      if(e.t==='led'){ D(x,z,0.62,0.10,H-0.055,H,AM.liftDoor); D(x,z,0.60,0.085,H-0.068,H-0.05,AM.bulb); }                              // plafó lineal de la cuina
      else if(e.t==='pendent'){ C(x,z,0.05,H-0.025,H,AM.frame); C(x,z,0.004,2.2,H,AM.frame); C(x,z,0.20,1.98,2.20,AM.frame,0.32); C(x,z,0.17,1.972,1.984,AM.bulb); }   // sobre la taula
      else { const r=e.t==='gran'?0.24:e.t==='petit'?0.12:0.17; C(x,z,r,H-0.045,H,AM.liftDoor); C(x,z,r-0.012,H-0.075,H-0.04,AM.bulb); }  // plafó rodó
    }
    const w=e.sw.length>1?'commutador':'interruptor', light=`${u.id}:${e.k}`;
    e.sw.forEach(([x,z,s,h=SWH],i)=>{
      const v=s[0]==='-'?-1:1, p=UXZ(u,x,z), n=UXZ(u,x+(s[1]==='x'?v:0),z+(s[1]==='z'?v:0)).sub(p), yaw=Math.atan2(n.x,n.z), M=new THREE.Matrix4().makeRotationY(yaw).setPosition(p.x,y+h,p.z);
      const put=(g,m)=>{ g.applyMatrix4(M); aGeo(g,m,o); };
      put(rrectGeo(0.084,0.084,0.009,0.008,0.002,null,[2,3]).translate(0,0,0.0045),AM.tile);                                             // marc de 84 mm
      put(new THREE.BoxGeometry(0.010,0.003,0.002).translate(0,-0.0385,0.0095),AM.pilot);                                               // pilot de localització
      const piv=new THREE.Group(); piv.rotation.order='YXZ'; piv.rotation.y=yaw; piv.position.set(p.x+n.x*0.010,y+h,p.z+n.z*0.010); scene.add(piv);
      const g=rrectGeo(0.068,0.068,0.008,0.004,0.0015,null,[2,3]); g.rotateX(-0.07);
      const me=new THREE.Mesh(g,AM.wallIn); piv.add(me); ud(me,Object.assign({kind:'arch',archLeaf:true},o)); G.arch.push(me);          // tecla basculant
      regLeaf({key:`int:${light}:${i}`, label:`${w} · ${e.name} (${u.name})`, piv, kind:'rotx', base:0, open:0.14, arch:true, flags:o, light});
    });
  }
}
