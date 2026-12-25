/* =====================================================================
   ENTORN (compartit pels dos models): relleu llunyà, bosc, arbres, gespa, enllumenat del carrer i plató del mode «Només ICT».
   Tot és procedural. Res d'aquí no és seleccionable ni entra a G.arch: no afecta la selecció, les vistes ni les col·lisions.
   ENV.land: paisatge (tots els modes menys «Només ICT»); ENV.site: vegetació i carrer (quan es veu el terreny);
   ENV.studio: quadrícula i plànol de línies de l'edifici («Només ICT»).
   ===================================================================== */
'use strict';
const ENV={land:null, site:null, studio:null, trees:[], grass:null, lamps:null, grassMax:0};

/* soroll de valor 2D amb derivada suau i suma fractal (relleu) */
function noise2(seed){ const r=rng(seed), n=256, T=Float32Array.from({length:n*n},r);
  return (x,y)=>{ const i=Math.floor(x), j=Math.floor(y), a=x-i, b=y-j, u=a*a*a*(a*(a*6-15)+10), v=b*b*b*(b*(b*6-15)+10), at=(p,q)=>T[((q%n+n)%n)*n+((p%n+n)%n)];
    return at(i,j)*(1-u)*(1-v)+at(i+1,j)*u*(1-v)+at(i,j+1)*(1-u)*v+at(i+1,j+1)*u*v; }; }
let TERRN=null; const terrN=(x,y)=>(TERRN ||= noise2(17))(x,y);
/* alçada del terreny: pla fins a uns 330 m, turons i serralades (més altes darrere de l'edifici, −z) */
function terrainH(x,z){
  const r=Math.hypot(x,z), near=sstep(330,900,r), far=sstep(900,2100,r), back=0.35+0.65*sstep(0.7,-0.6,z/Math.max(r,1));
  let h=0,a=1,f=1/640,w=1; for(let o=0;o<7;o++){ const q=2*terrN(x*f+o*31.7,z*f+o*17.3)-1; let n=o<2?1-q*q:1-Math.abs(q); h+=n*a*w; w=Math.min(1,n*n*1.3); a*=0.46; f*=2.03; }
  return -5+4.4*sstep(250,345,r)+near*back*(4+h*34)+far*back*Math.max(0,h-0.35)*150;
}
function buildTerrain3D(){
  const NA=384, NR=84, pos=[], col=[], idx=[], c=new THREE.Color(), grass=new THREE.Color(0x6F8A4E), wood=new THREE.Color(0x3F5B38), rock=new THREE.Color(0x857D72), snow=new THREE.Color(0xF2F5F8);
  for(let i=0;i<=NR;i++){ const t=i/NR, R=240*Math.pow(2700/240,t);
    for(let j=0;j<=NA;j++){ const a=j/NA*Math.PI*2, x=Math.cos(a)*R, z=Math.sin(a)*R; pos.push(x,terrainH(x,z),z); } }
  for(let i=0;i<NR;i++) for(let j=0;j<NA;j++){ const a=i*(NA+1)+j, b=a+NA+1; idx.push(a,a+1,b, a+1,b+1,b); }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); g.setIndex(idx); g.computeVertexNormals();
  const n=g.attributes.normal;
  for(let k=0;k<n.count;k++){ const x=pos[k*3], y=pos[k*3+1], z=pos[k*3+2], v=terrN(x/60+9,z/60), s=n.getY(k);
    c.copy(grass).lerp(wood,sstep(0.35,0.6,v+y/500)); c.lerp(rock,sstep(0.80,0.62,s)*sstep(30,110,y)); c.lerp(snow,sstep(165,215,y+v*40)*sstep(0.45,0.7,s)); col.push(c.r,c.g,c.b); }
  g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true, roughness:1, metalness:0, envMapIntensity:0.8})); return m;
}

/* ---------- arbres ----------
   Tronc i branques recursives, i fullatge de targetes amb textura de fulles; les normals de les fulles surten del centre de la
   capçada (ombrejat de volum). Tres variants instanciades. */
function leafTexture(){
  return canvasTex(256,256,(g,w,h)=>{ const r=rng(5); g.clearRect(0,0,w,h);
    for(let i=0;i<46;i++){ const a=r()*6.283, d=Math.sqrt(r())*98, x=w/2+Math.cos(a)*d, y=h/2+Math.sin(a)*d, s=15+r()*13, l=68+r()*42;
      g.save(); g.translate(x,y); g.rotate(a+(r()-0.5)*1.6); g.fillStyle=`rgb(${l*1.02|0},${l*1.42|0},${l*0.62|0})`; g.beginPath(); g.moveTo(-s,0); g.quadraticCurveTo(0,-s*0.62,s,0); g.quadraticCurveTo(0,s*0.62,-s,0); g.fill();
      g.strokeStyle=`rgba(235,245,200,0.35)`; g.lineWidth=1.2; g.beginPath(); g.moveTo(-s,0); g.lineTo(s,0); g.stroke(); g.restore(); } });
}
function treeGeos(seed, H, spread, dense){
  const r=rng(seed), wood=[], tips=[], up=new THREE.Vector3(0,1,0);
  const seg=(p,d,L,r0,depth)=>{ const q=p.clone().addScaledVector(d,L), r1=r0*0.68, g=new THREE.CylinderGeometry(r1,r0,L,depth>1?5:8,1,true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up,d)); const c=p.clone().lerp(q,0.5); g.translate(c.x,c.y,c.z); wood.push(g.toNonIndexed());
    if(depth>=3){ tips.push(q); return; } if(depth>=1) tips.push(p.clone().lerp(q,0.7));
    const n=depth===0?5:3, a0=r()*6.28; for(let i=0;i<n;i++){ const a=a0+i*6.283/n+(r()-0.5)*0.5, t=(depth===0?0.55:0.62)*spread+(r()-0.5)*0.25;
      const nd=d.clone().multiplyScalar(Math.cos(t)).add(new THREE.Vector3(Math.cos(a)*Math.sin(t),0.10,Math.sin(a)*Math.sin(t))).normalize(); seg(depth===0?p.clone().lerp(q,0.72+0.28*r()):q,nd,L*(depth===0?0.52:0.68)*(0.8+r()*0.4),r1*0.8,depth+1); } };
  seg(new THREE.Vector3(),new THREE.Vector3((r()-0.5)*0.06,1,(r()-0.5)*0.06).normalize(),H*0.42,H*0.024,0);
  const box=new THREE.Box3().setFromPoints(tips), cc=box.getCenter(new THREE.Vector3()), pos=[],nor=[],uv=[],col=[], e1=new THREE.Vector3(), e2=new THREE.Vector3(), nn=new THREE.Vector3(), p=new THREE.Vector3(), rad=box.getSize(new THREE.Vector3()).length()/2;
  for(const t of tips) for(let k=0;k<dense;k++){
    p.set(r()-0.5,r()-0.42,r()-0.5).multiplyScalar(H*0.17).add(t); const s=H*(0.050+r()*0.045);
    nn.set(r()-0.5,r()-0.3,r()-0.5).normalize(); e1.set(r()-0.5,r()-0.5,r()-0.5).cross(nn).normalize().multiplyScalar(s); e2.copy(nn).cross(e1).normalize().multiplyScalar(s);
    const o=p.clone().sub(cc), dl=o.length()/rad, sh=0.42+0.58*Math.min(1,dl*1.05)*(0.75+0.25*r()); o.normalize(); o.y+=0.25; o.normalize();
    for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]){ pos.push(p.x+e1.x*a+e2.x*b,p.y+e1.y*a+e2.y*b,p.z+e1.z*a+e2.z*b); nor.push(o.x,o.y,o.z); uv.push(a*0.5+0.5,b*0.5+0.5); col.push(sh*(0.92+0.12*r()),sh,sh*0.92); } }
  const L=new THREE.BufferGeometry(); for(const [n,a,s] of [['position',pos,3],['normal',nor,3],['uv',uv,2],['color',col,3]]) L.setAttribute(n,new THREE.Float32BufferAttribute(a,s));
  return {wood:mergeGeos(wood), leaf:L};
}
let TREEV=null;
function treeVariants(){ return TREEV ||= [treeGeos(3,6.2,1.0,5),treeGeos(8,7.0,0.82,5),treeGeos(21,5.4,1.18,5)]; }
/* es crida abans d'entornBuild(): registra un arbre (x, y del terra, z, alçada aproximada en metres) */
function plantTree(x,y,z,h){ ENV.trees.push([x,y,z,h]); }
function buildTrees(grp){
  const V3=treeVariants(), r=rng(77), leafM=new THREE.MeshStandardMaterial({map:leafTexture(), alphaTest:0.42, side:THREE.DoubleSide, vertexColors:true, roughness:0.78, metalness:0, envMapIntensity:1.15}), barkM=new THREE.MeshStandardMaterial({color:0x6E5B49, roughness:0.95});
  leafM.defines.GFX_LEAF=1; ENV.leafM=leafM; ENV.barkM=barkM; const lists=[[],[],[]]; ENV.trees.forEach((t,i)=>lists[i%3].push(t));
  const M=new THREE.Matrix4(), q=new THREE.Quaternion(), hs=[6.2,7.0,5.4], c=new THREE.Color();
  lists.forEach((ls,v)=>{ if(!ls.length) return; const a=new THREE.InstancedMesh(V3[v].wood,barkM,ls.length), b=new THREE.InstancedMesh(V3[v].leaf,leafM,ls.length);
    ls.forEach(([x,y,z,h],i)=>{ const s=h/hs[v]; q.setFromAxisAngle(UP,r()*6.283); M.compose(new THREE.Vector3(x,y-0.03,z),q,new THREE.Vector3(s,s*(0.94+r()*0.12),s)); a.setMatrixAt(i,M); b.setMatrixAt(i,M); const g=0.9+r()*0.2; c.setRGB(g*(0.92+r()*0.16),g,g*0.92); b.setColorAt(i,c); });
    for(const m of [a,b]){ m.castShadow=m.receiveShadow=true; m.computeBoundingSphere(); grp.add(m); } });
}
/* bosc llunyà: impostors (dues targetes en creu) amb la imatge d'un arbre real renderitzat en arrencar */
function buildForest(grp, avoid){
  const V3=treeVariants(), rt=new THREE.WebGLRenderTarget(256,256,{type:THREE.HalfFloatType, generateMipmaps:true, minFilter:THREE.LinearMipmapLinearFilter}), sc=new THREE.Scene(), cam=new THREE.OrthographicCamera(-3.6,3.6,7.0,-0.2,0.1,40);
  cam.position.set(0,0,20); cam.updateMatrixWorld(); const bm=new THREE.MeshBasicMaterial({color:0x5A4A3B}), lm=new THREE.MeshBasicMaterial({map:ENV.leafM.map, alphaTest:0.42, side:THREE.DoubleSide, vertexColors:true});
  sc.add(new THREE.Mesh(V3[0].wood,bm),new THREE.Mesh(V3[0].leaf,lm)); const pa=renderer.getClearAlpha(), pc=renderer.getClearColor(new THREE.Color());
  renderer.setClearColor(0x3C5128,0); renderer.setRenderTarget(rt); renderer.render(sc,cam); renderer.setRenderTarget(null); renderer.setClearColor(pc,pa);
  const pos=[],nor=[],uv=[]; for(const [dx,dz] of [[1,0],[0,1]]) for(const [a,b] of [[-1,0],[1,0],[1,1],[-1,0],[1,1],[-1,1]]){ pos.push(a*3.6*dx,b*7.2-0.2,a*3.6*dz); nor.push(a*0.45*dx+dz*0.25,0.75,a*0.45*dz+dx*0.25); uv.push(a*0.5+0.5,b); }
  const g=new THREE.BufferGeometry(); for(const [n,a,s] of [['position',pos,3],['normal',nor,3],['uv',uv,2]]) g.setAttribute(n,new THREE.Float32BufferAttribute(a,s)); g.computeBoundingSphere();
  const r=rng(33), M=new THREE.Matrix4(), q=new THREE.Quaternion(), ls=[];
  for(let i=0;i<16000 && ls.length<2600;i++){ const R=48+Math.pow(r(),1.5)*760, a=r()*6.283, x=Math.cos(a)*R, z=Math.sin(a)*R; if(terrN(x/46+3,z/46+8)<(R<330?0.60:0.42) || avoid(x,z)) continue; ls.push([x,(R<345?-0.2:terrainH(x,z)-0.3)-0.5*r(),z,0.6+r()*r()*1.1]); }
  const mt=new THREE.MeshStandardMaterial({map:rt.texture, alphaTest:0.4, side:THREE.DoubleSide, roughness:1, metalness:0, envMapIntensity:1.1}), m=new THREE.InstancedMesh(g,mt,ls.length), c=new THREE.Color(); mt.defines.GFX_LEAF=1;
  ls.forEach(([x,y,z,s],i)=>{ q.setFromAxisAngle(UP,r()*3.14); M.compose(new THREE.Vector3(x,y,z),q,new THREE.Vector3(s,s*(0.9+r()*0.3),s)); m.setMatrixAt(i,M); const k=0.75+r()*0.4; c.setRGB(k*(0.9+r()*0.2),k,k*0.85); m.setColorAt(i,c); });
  m.frustumCulled=false; m.receiveShadow=true; grp.add(m);
}
/* gespa: mates de fulles instanciades a prop de les construccions (zones [x0, x1, z0, z1, y]) */
function buildGrass(grp, zones, dens){
  const r=rng(12), pos=[],nor=[],col=[]; for(let i=0;i<6;i++){ const a=r()*6.283, ox=(r()-0.5)*0.12, oz=(r()-0.5)*0.12, h=0.055+r()*0.065, w=0.0085, lx=Math.cos(a), lz=Math.sin(a), bx=-lz*(0.02+r()*0.05), bz=lx*(0.02+r()*0.05);
    const P0=[ox-lx*w,0,oz-lz*w], P1=[ox+lx*w,0,oz+lz*w], P2=[ox+bx,h,oz+bz]; for(const [p,k] of [[P0,0.55],[P1,0.55],[P2,1.25]]){ pos.push(...p); nor.push(bx*2,1,bz*2); col.push(k,k,k*0.9); } }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3)); g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  const A=zones.map(z=>(z[1]-z[0])*(z[3]-z[2])), n=Math.round(A.reduce((a,b)=>a+b,0)*dens), m=new THREE.InstancedMesh(g,new THREE.MeshStandardMaterial({color:0x86A05A, vertexColors:true, side:THREE.DoubleSide, roughness:0.9}),n), M=new THREE.Matrix4(), q=new THREE.Quaternion(), c=new THREE.Color(), order=[];
  zones.forEach((z,i)=>{ for(let k=Math.round(A[i]*dens);k>0;k--) order.push(z); }); for(let i=order.length-1;i>0;i--){ const j=Math.floor(r()*(i+1)); [order[i],order[j]]=[order[j],order[i]]; }
  for(let i=0;i<n;i++){ const z=order[i]||zones[0], x=z[0]+r()*(z[1]-z[0]), zz=z[2]+r()*(z[3]-z[2]), s=0.7+r()*0.9; q.setFromAxisAngle(UP,r()*6.283); M.compose(new THREE.Vector3(x,z[4],zz),q,new THREE.Vector3(s,s*(0.75+r()*0.6),s)); m.setMatrixAt(i,M);
    const v=terrN(x*0.35,zz*0.35); c.setRGB(0.80+v*0.42,0.88+v*0.20,0.74+r()*0.2); m.setColorAt(i,c); }
  m.material.defines.GFX_LEAF=1; m.receiveShadow=true; m.frustumCulled=false; ENV.grass=m; ENV.grassMax=n; grp.add(m);
}
/* fanals: columna, braç i lluminària LED. xs: posicions; zp: columna; zh: capçal; h: alçada; y: cota de la vorera */
function buildLamps(grp, xs, zp, zh, h, y){
  const parts=[], heads=[], s=Math.sign(zh-zp)||1, cyl=(r0,r1,hh,x,yy,z)=>{ const g=new THREE.CylinderGeometry(r1,r0,hh,12); g.translate(x,yy+hh/2,z); parts.push(g.toNonIndexed()); }, box=(w,hh,d,x,yy,z,a)=>{ const g=new THREE.BoxGeometry(w,hh,d); g.translate(x,yy,z); a.push(g.toNonIndexed()); };
  for(const x of xs){ cyl(0.11,0.10,0.35,x,y,zp); cyl(0.065,0.045,h+0.1,x,y,zp); box(0.05,0.05,Math.abs(zh-zp)+0.1,x,y+h+0.06,(zp+zh)/2,parts); box(0.22,0.06,0.62,x,y+h+0.05,zh+s*0.1,parts); box(0.17,0.012,0.5,x,y+h+0.014,zh+s*0.1,heads); }
  const a=new THREE.Mesh(mergeGeos(parts),new THREE.MeshStandardMaterial({color:0x3E464C, roughness:0.45, metalness:0.7})); a.castShadow=a.receiveShadow=true; grp.add(a);
  ENV.lampM=new THREE.MeshStandardMaterial({color:0xF4F1E8, emissive:0xFFC27A, emissiveIntensity:0, roughness:0.4}); grp.add(new THREE.Mesh(mergeGeos(heads),ENV.lampM));
}
/* plató del mode «Només ICT»: quadrícula al terra i plànol de línies (arestes de façanes i forjats) */
function buildStudio(grp, y){
  const g=new THREE.Mesh(new THREE.PlaneGeometry(260,260).rotateX(-Math.PI/2),new THREE.ShaderMaterial({transparent:true, depthWrite:false,
    vertexShader:`#include <common>
    #include <logdepthbuf_pars_vertex>
    varying vec3 vP; void main(){ vP=(modelMatrix*vec4(position,1.0)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.0);
    #include <logdepthbuf_vertex>
    }`,
    fragmentShader:`#include <common>
    #include <logdepthbuf_pars_fragment>
    varying vec3 vP; float ln(vec2 p,float s,float w){ vec2 q=p/s, f=abs(fract(q-0.5)-0.5)/fwidth(q); return 1.0-min(min(f.x,f.y)/w,1.0); }
    void main(){
      #include <logdepthbuf_fragment>
      float d=length(vP.xz-vec2(0.0,-4.0)), k=exp(-d*d/2600.0), a=ln(vP.xz,1.0,1.0)*0.16+ln(vP.xz,5.0,1.3)*0.42; gl_FragColor=vec4(vec3(0.16,0.42,0.52)*1.15,a*k*(gl_FrontFacing?1.0:0.35)+0.05*k);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
 }`, side:THREE.DoubleSide}));
  g.position.y=y; g.renderOrder=-1; grp.add(g); ENV.grid=g; ENV.gridY=y;
  const P=[], M=new THREE.Matrix4(), v=new THREE.Vector3(); scene.updateMatrixWorld(true);
  for(const m of G.arch){ const d=m.userData; if(!(d.facade||d.slab) || d.ground || d.sign || d.archLeaf || m.material===AM.glass || m.material===AM.glassRail || d.cut!==undefined) continue;
    const e=new THREE.EdgesGeometry(m.geometry,28).attributes.position; M.copy(m.matrixWorld); for(let i=0;i<e.count;i++){ v.fromBufferAttribute(e,i).applyMatrix4(M); P.push(v.x,v.y,v.z); } }
  /* arestes duplicades (caixes veïnes) fora: menys línies i una intensitat uniforme */
  const seen=new Set(), out=[], k=a=>Math.round(a*50); for(let i=0;i<P.length;i+=6){ const a=[k(P[i]),k(P[i+1]),k(P[i+2])].join(), b=[k(P[i+3]),k(P[i+4]),k(P[i+5])].join(), id=a<b?a+'|'+b:b+'|'+a; if(a===b||seen.has(id)) continue; seen.add(id); out.push(...P.slice(i,i+6)); }
  const lg=new THREE.BufferGeometry(); lg.setAttribute('position',new THREE.Float32BufferAttribute(out,3));
  const l=new THREE.LineSegments(lg,new THREE.LineBasicMaterial({color:0x4FA9C4, transparent:true, opacity:0.17, depthWrite:false, blending:THREE.AdditiveBlending, toneMapped:false})); l.renderOrder=1; grp.add(l); ENV.lines=l;
}
/* spec: {zones, avoid, lamps:[xs,zp,zh,h,y], floorY} */
function entornBuild(spec){
  for(const k of ['land','site','studio']){ ENV[k]=new THREE.Group(); scene.add(ENV[k]); }
  ENV.land.add(buildTerrain3D()); buildTrees(ENV.site); buildForest(ENV.land,spec.avoid); buildGrass(ENV.site,spec.zones,spec.dens||16); buildLamps(ENV.site,...spec.lamps); buildStudio(ENV.studio,spec.floorY);
  /* el paisatge no es mou: les matrius no es recalculen a cada fotograma */
  for(const k of ['land','site','studio']){ ENV[k].updateMatrixWorld(true); ENV[k].traverse(o=>{ o.matrixAutoUpdate=false; }); }
}
function entornVisibility(){
  if(!ENV.land) return; const bg=gfxStudioBg();
  ENV.land.visible=!bg; ENV.studio.visible=bg; ENV.lines.visible=S.mode==='ict'; ENV.site.visible=!bg && archVisible({ground:true,floor:0});
  /* la quadrícula queda sota la planta aïllada */
  ENV.grid.position.y = S.mode==='ict' ? ENV.gridY : yb(Math.max(S.floor,-1))-0.9; ENV.grid.updateMatrix(); ENV.grid.updateMatrixWorld(true);
}
/* llum artificial segons l'hora i el mode: fanals, finestres i pantalles */
function entornMode(studio, night){
  if(ENV.lampM) ENV.lampM.emissiveIntensity=night*7;
  if(AM.lamp) AM.lamp.emissiveIntensity=0.4+night*5; if(AM.neon) AM.neon.emissiveIntensity=2.2;
}
function entornQuality(T){ if(ENV.grass){ ENV.grass.count=Math.round(ENV.grassMax*T.grass); ENV.grass.visible=T.grass>0; } }
