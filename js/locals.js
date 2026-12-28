/* =====================================================================
   LOCALS DE LA PLANTA BAIXA (només index.html): interior dels locals comercials i de les oficines
   Cada funció de SHOPS moble el rectangle interior [x0, x1, z0, z1] (metres; aparador i porta a z1) d'un local de LOCS (js/app.js).
   Tot és arquitectura fusionada per material (aBoxB / aGeo): no afegeix elements de la ICT ni es pot seleccionar.
   Per afegir una activitat nova: una funció aquí, el nom a LOCALS3 (js/dades.js) i el rètol a LOCS.
   ===================================================================== */
'use strict';
let LMAT=null;
function localMats(){
  if(LMAT) return LMAT;
  const L=archPlain;
  LMAT={ pa:L(0xC98B45,{roughness:0.85}), pa2:L(0xA8662C,{roughness:0.85}), crema:L(0xF0DDB4), xoc:L(0x5A3522), blanc:L(0xF4F5F3,{roughness:0.45}), negre:L(0x1E2226,{roughness:0.5}),
    verd:L(0x2F8A5B), vermell:L(0xB8433A), blau:L(0x2A6FB0), groc:L(0xE0B23C), taronja:L(0xDB7A2B), lila:L(0x7A4A8C), sac:L(0xD8C7A0,{roughness:0.95}),
    pant:L(0x3D7FB8,{emissive:0x2C6FB0, emissiveIntensity:0.55, roughness:0.25}), creu:L(0x35C46B,{emissive:0x1FAF55, emissiveIntensity:0.9}), mirall:archMetal(0xC4CED4,0.08,0.95) };
  AM.list.push(...Object.values(LMAT)); return LMAT;
}
/* eines de modelatge: b, caixa amb col·lisió; d, detall sense col·lisió; c, cilindre vertical; e, el·lipsoide */
function localKit(o){
  const M=localMats(), g=(q,x,y,z,m)=>{ q.translate(x,y,z); aGeo(q,m,o); };
  const K={M, b:(x0,x1,y0,y1,z0,z1,m)=>aBoxB(x0,x1,y0,y1,z0,z1,m,o),
    d:(x0,x1,y0,y1,z0,z1,m)=>g(new THREE.BoxGeometry(Math.abs(x1-x0),y1-y0,Math.abs(z1-z0)),(x0+x1)/2,(y0+y1)/2,(z0+z1)/2,m),
    c:(x,z,r,y0,y1,m,rt=1,seg=16)=>g(new THREE.CylinderGeometry(r*rt,r,y1-y0,seg),x,(y0+y1)/2,z,m),
    e:(x,y,z,rx,ry,rz,m)=>{ const q=new THREE.SphereGeometry(1,12,8); q.scale(rx,ry,rz); g(q,x,y,z,m); }};
  const {b,d,c,e}=K;
  /* prestatgeria al llarg de x (fons a z0) o de z (fons a x0); fill(a, y, p): omple cada tram (a: al llarg; p: fondària) */
  K.shelf=(x0,x1,z0,z1,ys,m,fill,step=0.3)=>{ const lx=x1-x0>z1-z0, h=ys[ys.length-1]+0.38;
    if(lx) for(const x of [x0,x1-0.03]) b(x,x+0.03,0,h,z0,z1,m); else for(const z of [z0,z1-0.03]) b(x0,x1,0,h,z,z+0.03,m);
    for(const y of ys){ d(x0,x1,y-0.025,y,z0,z1,m); if(fill) for(let a=(lx?x0:z0)+step*0.6,i=0;a<(lx?x1:z1)-step*0.4;a+=step,i++) lx?fill(a,y,(z0+z1)/2,i):fill((x0+x1)/2,y,a,i); } };
  K.counter=(x0,x1,z0,z1,m,top=AM.stair)=>{ b(x0,x1,0.08,0.94,z0,z1,m); d(x0+0.04,x1-0.04,0,0.08,z0+0.04,z1-0.04,AM.frame); d(x0-0.03,x1+0.03,0.94,0.98,z0-0.03,z1+0.03,top); };
  K.till=(x,z,s=1)=>{ d(x-0.16,x+0.16,0.98,1.04,z-0.15,z+0.15,M.negre); d(x-0.15,x+0.15,1.08,1.30,z-0.012,z+0.012,M.negre); d(x-0.02,x+0.02,1.03,1.10,z-0.02,z+0.02,AM.frame); d(x-0.14,x+0.14,1.09,1.29,z-s*0.017,z-s*0.012,M.pant); };
  K.table=(x0,x1,z0,z1,h,m)=>{ b(x0,x1,h-0.04,h,z0,z1,m); for(const x of [x0+0.05,x1-0.05]) for(const z of [z0+0.05,z1-0.05]) c(x,z,0.022,0,h-0.04,AM.frame,1,8); };
  K.stool=(x,z,m=AM.shelf,h=0.46)=>{ c(x,z,0.17,h-0.04,h,m); c(x,z,0.02,0.02,h-0.04,AM.frame,1,8); c(x,z,0.17,0,0.02,AM.frame); };
  K.office=(x,z,s)=>{ c(x,z,0.24,0.44,0.50,AM.furn2); d(x-0.20,x+0.20,0.58,0.98,z+s*0.21,z+s*0.25,AM.furn2); d(x-0.02,x+0.02,0.46,0.62,z+s*0.20,z+s*0.23,AM.frame); c(x,z,0.03,0.08,0.44,AM.frame,1,8); c(x,z,0.26,0.02,0.07,AM.frame,0.5); };   // cadira giratòria: respatller cap a s·z
  /* pantalla amb peu sobre un pla (h), de cara a s·z; portàtil obert */
  K.monitor=(x,h,z,s)=>{ d(x-0.10,x+0.10,h,h+0.012,z-0.08,z+0.08,M.negre); d(x-0.02,x+0.02,h,h+0.16,z-0.015,z+0.015,M.negre); d(x-0.27,x+0.27,h+0.10,h+0.43,z-0.012,z+0.012,M.negre); d(x-0.255,x+0.255,h+0.115,h+0.415,z+s*0.012,z+s*0.016,M.pant); };
  K.laptop=(x,h,z,s)=>{ d(x-0.17,x+0.17,h,h+0.018,z-0.12,z+0.12,AM.liftDoor); d(x-0.15,x+0.15,h+0.018,h+0.021,z-0.05,z+0.09,M.negre); d(x-0.17,x+0.17,h+0.01,h+0.23,z-s*0.13,z-s*0.12,AM.liftDoor); d(x-0.155,x+0.155,h+0.025,h+0.22,z-s*0.12,z-s*0.117,M.pant); };
  K.plant=(x,z,h=1.2)=>{ c(x,z,0.17,0,0.36,M.blanc,1.2); for(const [a,q,r] of [[0,0,0.24],[0.14,0.08,0.18],[-0.12,0.10,0.17],[0.02,-0.15,0.17]]) e(x+a,h*0.62+r,z+q,r,h*0.32,r,AM.furn3); };
  K.wall=(x0,x1,z,door)=>wallOps((a,b2,y0,y1,t0,t1,m,f)=>aBoxB(a,b2,y0,y1,t0,t1,m,f),'x',x0,x1,z-0.05,z+0.05,0,BLD.H,[[door,door+0.85,0,2.1,'door']],AM.wall,o);   // envà amb pas de porta
  return K;
}
const SHOPS={
  /* forn de pa: botiga davant (taulell vitrina, prestatges de pa, dues tauletes) i obrador darrere (forn de tres pisos, taula, pastadora) */
  forn([x0,x1,z0,z1],o){
    const {M,b,d,c,e,shelf,counter,till,table,stool,wall}=localKit(o), zw=-1.7;
    const barra=(x,y,z)=>e(x,y+0.035,z,0.055,0.04,0.24,M.pa), pages=(x,y,z,m=M.pa)=>e(x,y+0.075,z,0.13,0.085,0.13,m);
    wall(x0,x1,zw,x1-1.15);
    shelf(x0+0.1,x1-1.3,zw+0.06,zw+0.50,[0.55,1.0,1.45,1.9],AM.shelf,(x,y,z,i)=>y>1.4?barra(x,y,z):pages(x,y,z,i%3?M.pa:M.pa2),0.32);
    counter(x0+0.1,x1-1.3,0.25,0.95,AM.shelf);                                                    // taulell amb vitrina de brioixeria
    const vx0=x0+0.15, vx1=x1-2.2; for(const y of [0.98,1.20]) d(vx0,vx1,y,y+0.012,0.35,0.92,AM.glass); d(vx0,vx1,1.42,1.435,0.35,0.92,AM.liftDoor); d(vx0,vx1,0.98,1.43,0.92,0.932,AM.glass); for(const x of [vx0,vx1]) d(x,x+0.012,0.98,1.43,0.35,0.92,AM.glass);
    for(let x=vx0+0.13,i=0;x<vx1-0.08;x+=0.17,i++) for(const z of [0.50,0.74]){ e(x,1.03,z,0.065,0.035,0.05,i%2?M.pa:M.pa2); i%3?c(x,z,0.05,1.212,1.25,i%2?M.crema:M.xoc,0.8):e(x,1.24,z,0.06,0.03,0.045,M.pa); }
    till(x1-1.7,0.6);
    for(const z of [2.0,3.35]){ c(x0+0.75,z,0.33,0.71,0.74,AM.shelf,1,24); c(x0+0.75,z,0.03,0.02,0.71,AM.frame,1,8); c(x0+0.75,z,0.2,0,0.02,AM.frame); stool(x0+0.3,z); stool(x0+1.2,z); }   // tauletes
    b(x0+0.35,x0+2.7,0,0.5,z1-0.7,z1-0.12,AM.shelf);                                              // aparador
    for(let x=x0+0.55,i=0;x<x0+2.6;x+=0.36,i++){ d(x-0.15,x+0.15,0.5,0.56,z1-0.65,z1-0.2,M.sac); i%2?pages(x,0.55,z1-0.42):[-0.07,0.05].forEach(a=>barra(x+a,0.55,z1-0.42)); }
    /* obrador */
    const f0=x0+0.05, f1=x0+1.85, fz=z0+1.35; b(f0,f1,0.15,2.0,z0+0.05,fz,AM.liftDoor); d(f0+0.05,f1-0.05,0,0.15,z0+0.1,fz-0.05,M.negre);
    for(const y of [0.35,0.88,1.41]){ d(f0+0.15,f1-0.4,y,y+0.36,fz,fz+0.02,M.negre); d(f0+0.2,f1-0.45,y+0.30,y+0.325,fz+0.03,fz+0.055,AM.liftDoor); d(f1-0.3,f1-0.12,y+0.06,y+0.28,fz,fz+0.012,M.blanc); }   // tres cambres de cocció
    c(f0+0.5,z0+0.5,0.13,2.0,2.78,AM.liftDoor);                                                    // xemeneia
    table(x0+0.6,x1-1.5,zw-1.75,zw-0.85,0.9,AM.stair); for(let i=0;i<5;i++) e(x0+0.9+i*0.35,0.94,zw-1.3,0.12,0.05,0.12,M.crema);
    c(x1-0.6,z0+0.65,0.32,0.45,0.85,AM.liftDoor,1.1,24); b(x1-0.85,x1-0.35,0,0.45,z0+0.35,z0+0.95,M.blanc); d(x1-0.72,x1-0.48,0.85,1.25,z0+0.12,z0+0.42,M.blanc);   // pastadora
    for(let i=0;i<3;i++) for(let j=0;j<=1;j++) e(x1-0.45,0.14+j*0.24,z0+1.75+i*0.45-j*0.1,0.27,0.13,0.21,M.sac);   // sacs de farina
    const rx=x0+2.4; for(const x of [rx,rx+0.56]) d(x,x+0.03,0.1,1.8,z0+0.15,z0+0.75,AM.liftDoor); for(let y=0.3;y<1.75;y+=0.24){ d(rx,rx+0.59,y,y+0.012,z0+0.15,z0+0.75,AM.liftDoor); for(const x of [rx+0.16,rx+0.42]) e(x,y+0.045,z0+0.45,0.055,0.035,0.22,M.pa); }   // carro de safates
  },
  /* botiga d'informàtica: taules amb portàtils, paret de monitors i accessoris, taulell i taller de reparacions */
  informatica([x0,x1,z0,z1],o){
    const {M,b,d,c,shelf,counter,till,table,wall,laptop,monitor,office}=localKit(o), zw=-2.3, box=[M.blau,M.negre,M.blanc,M.vermell,M.groc];
    const torre=(x,y,z)=>{ d(x-0.10,x+0.10,y,y+0.42,z-0.2,z+0.2,M.negre); d(x+0.05,x+0.06,y+0.05,y+0.37,z+0.2,z+0.206,M.pant); };
    wall(x0,x1,zw,x1-1.1);
    counter(x0+0.6,x1-1.5,-1.1,-0.5,AM.furn); till(x0+1.0,-0.8); laptop(x0+2.1,0.98,-0.8,-1);
    shelf(x0+0.1,x1-1.3,zw+0.06,zw+0.36,[0.5,0.95,1.4,1.85],AM.frame,(x,y,z,i)=>d(x-0.11,x+0.11,y,y+0.16+0.05*(i%3),z-0.1,z+0.1,box[(i+Math.round(y*10))%5]),0.27);
    for(const z of [0.55,2.15]){ table(x0+1.35,x0+2.95,z,z+0.8,0.88,AM.furn); for(const x of [1.75,2.55]){ laptop(x0+x,0.88,z+0.22,-1); laptop(x0+x,0.88,z+0.58,1); } }
    b(x0,x0+0.5,0,0.8,0.2,3.9,AM.furn);                                                            // moble lateral: monitors i torres
    for(let z=0.6;z<3.8;z+=0.72){ d(x0+0.10,x0+0.30,0.8,0.812,z-0.12,z+0.12,M.negre); d(x0+0.18,x0+0.21,0.8,0.95,z-0.02,z+0.02,M.negre); d(x0+0.18,x0+0.205,0.9,1.24,z-0.28,z+0.28,M.negre); d(x0+0.205,x0+0.21,0.915,1.225,z-0.265,z+0.265,M.pant); }
    for(let z=0.45;z<3.8;z+=0.5) for(const y of [1.45,1.72,1.99]) d(x0+0.005,x0+0.06,y,y+0.2,z-0.15,z+0.15,box[Math.round(z*4+y*9)%5]);   // accessoris penjats
    shelf(x1-0.36,x1-0.04,0.4,3.6,[0.4,0.9,1.4],AM.frame,(x,y,z,i)=>y<0.5?torre(x,y,z):d(x-0.13,x+0.13,y,y+0.22,z-0.13,z+0.13,box[(i*2+Math.round(y*3))%5]),0.42);
    b(x0+0.3,x0+2.8,0,0.5,z1-0.65,z1-0.12,AM.furn); for(let i=0;i<3;i++) i===1?torre(x0+0.75+i*0.8,0.5,z1-0.4):laptop(x0+0.75+i*0.8,0.5,z1-0.35,1);   // aparador
    /* taller */
    for(const [a,q] of [[x0+0.1,x0+3.2]]){ table(a,q,z0+0.08,z0+0.78,0.88,AM.stair); for(const x of [a+0.5,a+2.2]) monitor(x,0.88,z0+0.3,1); d(a+1.1,a+1.55,0.88,0.98,z0+0.2,z0+0.62,AM.liftDoor); d(a+1.15,a+1.5,0.98,0.986,z0+0.25,z0+0.57,AM.furn3); }   // banc amb un equip obert
    office(x0+0.7,z0+1.15,1); office(x0+2.3,z0+1.15,1);
    shelf(x1-0.45,x1-0.04,z0+0.1,zw-1.3,[0.3,0.8,1.3,1.8],AM.frame,(x,y,z,i)=>i%2?torre(x,y,z):d(x-0.15,x+0.15,y,y+0.28,z-0.15,z+0.15,AM.furn),0.42);
  },
  /* farmàcia: dos taulells, calaixera de medicaments, prestatges de parafarmàcia i creu verda a la cantonada */
  farmacia([x0,x1,z0,z1],o){
    const {M,b,d,c,shelf,counter,till,wall,plant}=localKit(o), zw=-0.75, box=[M.blanc,M.verd,M.blau,M.crema,M.taronja];
    const caps=(x,y,z,i)=>d(x-0.05,x+0.05,y,y+0.11+0.04*(i%3),z-0.05,z+0.05,box[(i+Math.round(y*7))%5]);
    wall(x0,x1,zw,x1-1.1);
    for(const [a,q] of [[x0+0.5,x0+1.9],[x0+2.4,x0+3.8]]){ counter(a,q,0.65,1.2,M.blanc,AM.tile); d(a+0.1,q-0.1,0.35,0.75,1.2,1.206,M.verd); till(a+0.45,0.92); }
    shelf(x0+0.1,x1-1.3,zw+0.06,zw+0.36,[0.95,1.3,1.65,2.0],M.blanc,caps,0.14); for(let x=x0+0.15;x<x1-1.7;x+=0.42) for(const y of [0.1,0.38,0.66]){ d(x,x+0.39,y,y+0.25,zw+0.06,zw+0.37,M.blanc); d(x+0.13,x+0.26,y+0.12,y+0.135,zw+0.37,zw+0.385,AM.liftDoor); }
    shelf(x0+0.02,x0+0.34,1.7,4.3,[0.3,0.7,1.1,1.5],M.blanc,caps,0.14); shelf(x1-0.34,x1-0.02,-0.2,4.3,[0.3,0.7,1.1,1.5],M.blanc,caps,0.14);
    shelf(x0+2.4,x0+3.9,2.4,2.8,[0.25,0.6,0.95],M.blanc,caps,0.15);
    b(x0+2.1,x0+4.9,0,0.45,z1-0.55,z1-0.12,M.blanc); for(let i=0;i<7;i++) c(x0+2.35+i*0.38,z1-0.33,0.05,0.45,0.66+0.05*(i%2),box[i%5]); plant(x1-0.6,z1-0.75,0.9);
    shelf(x0+0.1,x1-0.2,z0+0.05,z0+0.45,[0.3,0.75,1.2,1.65],AM.frame,caps,0.2);                      // rebotiga
    /* creu a la cantonada de l'edifici, per sobre del tendal i girada 45°: es veu de cara des del carrer i des del lateral, i cap balcó no la tapa */
    const fo={floor:0,facade:true,fside:'front',noColl:true}, L=0.92, W=0.30, yc=3.25, dc=0.42;
    const p=(l,h,t,s,y,m)=>{ const g=new THREE.BoxGeometry(l,h,t); g.rotateY(Math.PI/4); g.translate(BLD.x1+s*Math.SQRT1_2,y,BLD.z1+s*Math.SQRT1_2); aGeo(g,m,fo); };   // s: distància a la cantonada
    p(L,W,0.12,dc,yc,AM.frame); for(const k of [-1,1]) p(W,(L-W)/2,0.12,dc,yc+k*(L+W)/4,AM.frame);                       // caixa
    p(L-0.08,W-0.08,0.15,dc,yc,M.creu); for(const k of [-1,1]) p(W-0.08,(L-W)/2,0.15,dc,yc+k*((L+W)/4-0.04),M.creu);      // cares lluminoses
    for(const k of [-1,1]) p(0.04,0.04,dc,dc/2-0.03,yc+k*0.09,AM.frame);                                         // suports
  },
  /* perruqueria: tres tocadors amb mirall, dos rentacaps, recepció i zona d'espera */
  perruqueria([x0,x1,z0,z1],o){
    const {M,b,d,c,e,shelf,counter,till,plant,wall}=localKit(o), zw=-1.1, amp=[M.lila,M.blanc,M.crema,M.negre];
    wall(x0,x1,zw,x0+0.3);
    const seat=(x,z,s)=>{ b(x-0.27,x+0.27,0.42,0.55,z-0.26,z+0.26,M.negre); d(x-s*0.27-0.05,x-s*0.27+0.05,0.55,1.05,z-0.25,z+0.25,M.negre); for(const q of [-0.29,0.29]) d(x-0.2,x+0.2,0.66,0.71,z+q-0.03,z+q+0.03,M.negre); c(x,z,0.05,0.04,0.42,AM.liftDoor); c(x,z,0.3,0,0.04,AM.liftDoor,1,24); };
    for(const z of [0.7,2.2,3.7]){ d(x1-0.04,x1-0.015,0.85,2.05,z-0.4,z+0.4,AM.frame); d(x1-0.046,x1-0.04,0.88,2.02,z-0.37,z+0.37,M.mirall); b(x1-0.36,x1-0.01,0.76,0.82,z-0.5,z+0.5,AM.shelf); for(let i=0;i<4;i++) c(x1-0.14,z-0.33+i*0.1,0.027,0.82,1.0,amp[i],0.9,10); seat(x1-1.05,z,-1); }
    for(const x of [x0+2.0,x0+3.1]){ b(x-0.3,x+0.3,0.5,0.95,zw+0.08,zw+0.5,M.blanc); c(x,zw+0.42,0.2,0.92,0.955,AM.tile,1,20); d(x-0.012,x+0.012,0.95,1.12,zw+0.12,zw+0.145,AM.liftDoor); b(x-0.28,x+0.28,0.36,0.48,zw+0.55,zw+1.25,M.negre); b(x-0.25,x+0.25,0,0.36,zw+0.65,zw+1.15,AM.frame); }   // rentacaps
    counter(x0+0.15,x0+0.7,0.6,1.9,M.lila,AM.furn); till(x0+0.42,1.5);
    b(x0+0.05,x0+0.8,0.12,0.42,2.1,3.7,AM.furn2); d(x0+0.05,x0+0.22,0.42,0.85,2.1,3.7,AM.furn2b); d(x0+0.05,x0+0.8,0.42,0.58,2.08,2.2,AM.furn2b); d(x0+0.05,x0+0.8,0.42,0.58,3.6,3.72,AM.furn2b);   // sofà d'espera, fora de l'escombrada de la porta
    shelf(x0+3.7,x1-0.1,zw+0.06,zw+0.36,[0.5,0.95,1.4],AM.shelf,(x,y,z,i)=>c(x,z,0.035,y,y+0.2,amp[(i+Math.round(y*5))%4],0.8,10),0.13); plant(x0+2.2,z1-0.6,1.1);
    b(x0+0.2,x1-0.2,0,0.85,z0+0.05,z0+0.6,M.blanc);
  },
  /* queviures: fruita i verdura a l'aparador, góndola central, nevera de paret i taulell */
  queviures([x0,x1,z0,z1],o){
    const {M,b,d,c,e,shelf,counter,till,wall}=localKit(o), zw=-1.1, box=[M.vermell,M.groc,M.verd,M.blau,M.crema,M.taronja];
    const pot=(x,y,z,i)=>i%2?c(x,z,0.045,y,y+0.16,box[(i+Math.round(y*7))%6],1,10):d(x-0.05,x+0.05,y,y+0.2,z-0.05,z+0.05,box[(i*3+Math.round(y*5))%6]);
    wall(x0,x1,zw,x0+0.3);
    for(let i=0;i<4;i++){ const x=x0+2.3+i*0.72; for(const [z,h] of [[z1-0.4,0.75],[z1-0.95,0.5]]){ b(x-0.33,x+0.33,0,h,z-0.26,z+0.26,AM.shelf); for(let a=0;a<4;a++) for(let q=0;q<3;q++) e(x-0.22+a*0.145,h+0.045,z-0.16+q*0.16,0.066,0.06,0.066,[M.vermell,M.taronja,M.verd,M.groc][(i+(h>0.6?0:2))%4]); } }
    shelf(x0+2.0,x0+4.2,1.35,1.95,[0.25,0.65,1.05],AM.frame,(x,y,z,i)=>{ pot(x,y,z-0.18,i); pot(x,y,z+0.18,i+1); },0.14);
    b(x1-0.7,x1-0.02,0,2.0,-0.6,3.0,M.blanc); for(let z=-0.5;z<2.9;z+=0.86){ d(x1-0.712,x1-0.70,0.2,1.9,z,z+0.8,AM.glass); d(x1-0.704,x1-0.70,0.2,1.9,z,z+0.8,M.negre); for(const y of [0.45,0.85,1.25,1.65]) for(let q=0;q<5;q++) c(x1-0.74,z+0.1+q*0.15,0.03,y,y+0.18,box[(q+Math.round(y*3))%6],0.8,8); }   // nevera de paret
    shelf(x0+1.4,x1-1.0,zw+0.06,zw+0.40,[0.4,0.85,1.3,1.75],AM.frame,pot,0.14);
    counter(x0+0.15,x0+0.75,0.7,2.5,AM.shelf); till(x0+0.45,1.1);
    b(x0+1.2,x1-0.2,0,1.2,z0+0.05,z0+0.7,AM.furn);
  }
};
/* oficines: sis llocs de treball, sala de reunions amb mampara de vidre, arxiu, office i lavabo */
function buildOffice([x0,x1,z0,z1],o){
  const {M,b,d,c,shelf,counter,table,monitor,office,plant}=localKit(o), H=BLD.H, W=(a,q,t0,t1,ops)=>wallOps(WB,a,...q,t0,t1,0,H,ops,AM.wall,o);
  /* sala de reunions: cantonada del fons a l'esquerra */
  const rx=x0+3.6, rz=z0+3.7;
  b(x0,rx,0,2.4,rz-0.02,rz+0.02,AM.glass); for(const [a,q] of [[z0,z0+2.4],[z0+3.35,rz]]) b(rx-0.02,rx+0.02,0,2.4,a,q,AM.glass);
  for(const y of [0,2.36]) d(x0,rx,y,y+0.05,rz-0.03,rz+0.03,AM.frame); d(rx-0.03,rx+0.03,2.36,2.41,z0,rz,AM.frame); for(const z of [z0+2.4,z0+3.35,rz]) d(rx-0.03,rx+0.03,0,2.4,z-0.02,z+0.02,AM.frame);
  table(x0+0.95,x0+2.75,z0+1.3,z0+2.4,0.75,AM.furn); for(const x of [x0+1.4,x0+2.3]){ office(x,z0+0.95,-1); office(x,z0+2.75,1); }
  d(x0+0.02,x0+0.05,1.1,1.9,z0+1.1,z0+2.6,M.negre); d(x0+0.05,x0+0.055,1.13,1.87,z0+1.13,z0+2.57,M.pant);
  /* llocs de treball: dues files de tres, cara a cara */
  for(let i=0;i<3;i++){ const x=x0+1.1+i*1.65; for(const s of [-1,1]){ const zc=rz+2.0+s*0.42; table(x-0.78,x+0.78,Math.min(zc-0.4,zc+0.4),Math.max(zc-0.4,zc+0.4),0.74,AM.furn); monitor(x,0.74,zc-s*0.18,s); d(x-0.2,x+0.2,0.74,0.755,zc+s*0.12,zc+s*0.26,M.negre); office(x,zc+s*0.72,s); } d(x-0.78,x+0.78,0.74,1.1,rz+1.985,rz+2.015,AM.furn2b); }
  /* recepció, arxiu, office i lavabo */
  counter(x1-2.3,x1-0.95,rz+2.95,rz+3.5,AM.furn); monitor(x1-1.9,0.98,rz+3.2,-1); office(x1-1.6,rz+2.5,-1);
  const arx=[M.blau,M.vermell,M.verd,M.negre,M.crema]; shelf(rx+0.3,x1-2.1,z0+0.04,z0+0.38,[0.1,0.5],AM.furn,(x,y,z,i)=>d(x-0.035,x+0.035,y,y+0.31,z-0.13,z+0.13,arx[(i+Math.round(y*4))%5]),0.085);
  W('z',[z0,z0+1.9],x1-1.95,x1-1.85,[[z0+0.6,z0+1.35,0,2.1,'door']]); W('x',[x1-1.95,x1],z0+1.85,z0+1.95,[]);   // lavabo
  archDoor('pb:lavabo','porta del lavabo de les oficines',x1-1.9,0,z0+1.35,V(0,0,-1),0.75,2.1,V(-1,0,0),AM.door,{floor:0});
  c(x1-0.5,z0+0.5,0.17,0,0.4,M.blanc,1.15); b(x1-0.7,x1-0.3,0.4,0.8,z0+0.02,z0+0.2,M.blanc); b(x1-0.45,x1-0.02,0.75,0.85,z0+1.2,z0+1.7,M.blanc);
  counter(x1-0.65,x1-0.05,z0+2.1,z0+3.6,M.blanc); d(x1-0.45,x1-0.15,0.98,1.32,z0+2.3,z0+2.6,M.negre); b(x1-0.65,x1-0.05,0,1.7,z0+3.65,z0+4.25,AM.liftDoor);   // office: cafetera i nevera
  plant(x0+0.45,z1-0.5); plant(x1-0.35,rz+4.5);
}
