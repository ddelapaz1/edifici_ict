/* =====================================================================
   MOTOR GRÀFIC (compartit pels dos models)
   Tot el que passa entre l'escena de Three.js i la pantalla:
   - Atmosfera: dispersió de Rayleigh i Mie calculada en una textura (LUT), núvols procedurals, sol, lluna i estrelles segons
     l'hora (S.hour). El cel mateix il·lumina l'escena (mapa d'entorn PMREM).
   - Sol amb ombres en dues cascades (a prop: segueix l'enquadrament; lluny: tot l'entorn).
   - Llums de cada estança, fanals i llum de càmera calculats al fragment shader (una sola làmpada per fragment, sigui quin
     sigui el nombre de llums): gfxPatch() els afegeix a tots els materials físics.
   - Postprocés en HDR: MSAA, oclusió ambiental (GTAO), resplendor (bloom), to neutre i trama.
   - Refinament progressiu: amb la càmera quieta s'acumulen fotogrames amb desplaçaments de menys d'un píxel i el sol
     mostrejat com un disc (vores i penombres netes). Quan s'acaba, no es torna a dibuixar res.
   El codi de l'aplicació (js/app.js) només crida gfxInit(), gfxFrame(), gfxHour(), gfxMode() i gfxShadowsDirty().
   ===================================================================== */
'use strict';
/* nivells de qualitat: px: relació de píxels màxima; msaa; ao: mostres (0: sense); acc: fotogrames de refinament */
const GFX_TIERS={
  baixa:  {name:'Baixa',   post:false, px:1,    msaa:0, ao:0, bloom:false, near:0,    far:0,    acc:0,  sunJit:false, grass:0,   oct:3},
  mitjana:{name:'Mitjana', post:true,  px:1.25, msaa:4, ao:2, bloom:true,  near:1024, far:2048, acc:8,  sunJit:false, grass:0.4, oct:4},
  alta:   {name:'Alta',    post:true,  px:1.5,    msaa:4, ao:3, bloom:true,  near:2048, far:2048, acc:24, sunJit:true,  grass:1,   oct:5},
  ultra:  {name:'Ultra',   post:true,  px:2,    msaa:4, ao:5, bloom:true,  near:4096, far:4096, acc:64, sunJit:true,  grass:1,   oct:6}
};
const GFX={tier:'alta', pick:'auto', k:0, w:0, h:0, sun:null, sunFar:null, sunDir:new THREE.Vector3(0.4,0.7,0.6), rt:null, envDay:null, envStudio:null,
  shadowDirty:true, envDirty:true, focus:new THREE.Vector3(1e9,0,0), radius:0, slow:0, fast:0, ready:false, anim:false};
const gfxT=()=>GFX_TIERS[S.lowq?'baixa':GFX.tier];
/* uniformes compartits per tots els materials (mateix objecte: n'hi ha prou de canviar-ne el valor) */
const GU={
  uSunDir:{value:GFX.sunDir}, uHaze:{value:new THREE.Color()}, uHazeSun:{value:new THREE.Color()}, uFogD:{value:0.0022},
  uHead:{value:0.4}, uAmb:{value:new THREE.Vector2(1,1)}, uLamp:{value:0.15}, uLampAll:{value:1}, uLampU:{value:new THREE.Vector2(0.45,0.1)}, uRooms:{value:LLUMS.mask}, uStreet:{value:0}, uTime:{value:0}
};

/* ---------- il·luminació afegida als materials de Three.js ----------
   Els blocs (ShaderChunk) s'editen un sol cop; només tenen efecte als materials que passen per gfxPatch() (GFX_ON). */
const GFX_ROOMS = llumsGLSL() + (MODEL==='cases' ? `
  /* cases: planta baixa (4 cases de 10 m), golfes i aparcament */
  float gfxRoom(vec3 p, out vec3 c, out float id){
    c=p; id=0.0;
    if(p.y<-0.15 && p.y>-3.05 && p.x>-20.0 && p.x<26.5 && p.z>-17.3 && p.z<0.0){ c=vec3((floor((p.x+19.5)/5.0)+0.5)*5.0-19.5,-0.5,p.z>-5.4?-2.6:p.z>-11.0?-8.2:-13.7); id=-1.0; return 1.0; }
    if(p.y<-0.1 || p.y>2.8 || abs(p.x)>19.75 || p.z>-0.2 || p.z<-7.25) return 0.0;
    float h=floor(p.x/10.0), ev=mod(h,2.0)<0.5?1.0:0.0, lx=p.x-h*10.0; if(ev>0.5) lx=10.0-lx;   // disposició A: x = z − 2, z = lx − 5
    vec2 r; float k=gfxHab(vec2(p.z-2.0,lx-5.0),0.0,r); c=vec3(h*10.0+(ev>0.5?5.0-r.y:5.0+r.y),2.55,r.x+2.0); id=100.0+16.0*(h+2.0)+k; return 1.0;
  }
  vec3 gfxPost(vec3 p){ return vec3(clamp(floor((p.x+18.0)/13.0+0.5),0.0,3.0)*13.0-18.0, 4.30, 5.4); }` : `
  /* edifici: estances de cada habitatge (en coordenades de l'habitatge A reflectides), nucli, planta baixa i aparcament */
  float gfxRoom(vec3 p, out vec3 c, out float id){
    c=p; id=0.0; float f=floor(p.y/3.0+0.0005), y=f*3.0;
    if(f<-0.5){ if(p.y<-3.05 || p.x<-11.5 || p.x>15.6 || p.z<-22.0 || p.z>4.75 || (p.x>11.5 && p.z>-12.0)) return 0.0;
      c=vec3(floor(p.x/5.0)*5.0+2.5,-0.5,floor(p.z/5.0)*5.0+2.5); id=-1.0; return 1.0; }
    if(f>${NF}.5 || abs(p.x)>11.26 || p.z<-14.76 || p.z>4.76) return 0.0;
    float ax=abs(p.x);
    if(f<0.5){ if(p.x<-2.1){ c=vec3(p.z<-6.05?(p.x<-7.0?-9.0:-4.6):p.x<-6.8?-9.05:-4.45, 2.6, p.z<-6.05?-10.4:p.z<-2.0?-4.0:1.6); id=3.0; return 1.0; }
      c=vec3(p.x<5.7?1.8:8.5, 2.6, p.x>5.7&&p.z>-2.5?1.6:floor(p.z/4.5)*4.5+2.25); id=p.x>5.7&&p.z>-2.5?3.0:-2.0; return 1.0; }
    if(ax<2.1){ if(p.z<-8.0) return 0.0; c=vec3(0.0,y+2.65,p.z<-1.0?-4.0:2.2); id=-2.0; return 1.0; }
    float s=sign(p.x), q=p.z<-5.0?1.0:0.0, z=q>0.5?-10.0-p.z:p.z; vec2 r;
    /* estances de les tres plantes tipus (js/llums.js); n: dormitoris de la porta */
    float n = q<0.5 ? (s<0.0?${CONF.dorm[0]}.0:${CONF.dorm[1]}.0) : (s>0.0?${CONF.dorm[2]}.0:${CONF.dorm[3]}.0);
    float k=gfxHab(vec2(-ax,z),n,r), i=q<0.5?(s<0.0?0.0:1.0):(s>0.0?2.0:3.0);
    c=vec3(-s*r.x, y+2.55, q>0.5?-10.0-r.y:r.y); id=100.0+16.0*((f-1.0)*4.0+i)+k; return 1.0;
  }
  vec3 gfxPost(vec3 p){ return vec3(floor((p.x+7.0)/14.0+0.5)*14.0-7.0, 5.30, 8.9); }`);
const GFX_PARS=`
#define GFX_ON
uniform vec3 uSunDir, uHaze, uHazeSun; uniform float uFogD, uHead, uLamp, uLampAll, uStreet; uniform vec2 uAmb, uLampU;
float gfxHash(float n){ return fract(sin(n*12.9898)*43758.5453); }
float gfxN(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); float n=i.x+i.y*57.0;
  return mix(mix(gfxHash(n),gfxHash(n+1.0),f.x),mix(gfxHash(n+57.0),gfxHash(n+58.0),f.x),f.y); }
#ifdef GFX_LIT
${GFX_ROOMS}
#endif
`;
(function(){
  const C=THREE.ShaderChunk;
  const loop='#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )', rect='#if ( NUM_RECT_AREA_LIGHTS > 0 )';
  const a=C.lights_fragment_begin.indexOf(loop), b=C.lights_fragment_begin.indexOf(rect);
  const orig=C.lights_fragment_begin.slice(a,b);
  const cascades=`
#if defined( GFX_ON ) && defined( RE_Direct ) && defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
  /* sol: la primera llum porta l'ombra de prop i la segona (sense intensitat) la de tot l'entorn */
  getDirectionalLightInfo( directionalLights[ 0 ], directLight );
  if( receiveShadow ){
    vec3 nc=vDirectionalShadowCoord[ 0 ].xyz/vDirectionalShadowCoord[ 0 ].w; vec2 ne=abs(nc.xy-0.5);
    float kn=1.0-smoothstep(0.44,0.49,max(ne.x,ne.y)), sn=1.0, sf=1.0;
    if(kn>0.0) sn=getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] );
    if(kn<1.0) sf=getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] );
    directLight.color*=mix(sf,sn,kn);
  }
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#else
${orig}
#endif
#if defined( GFX_ON ) && defined( RE_Direct )
  float gfxAmb=uAmb.x;
  {
    vec3 gN=inverseTransformDirection( geometryNormal, viewMatrix ), gP=cameraPosition-vViewPosition*mat3(viewMatrix), gC; float gId;
    float gIn=gfxRoom(gP+gN*0.09,gC,gId); gfxAmb=mix(uAmb.x,uAmb.y,gIn);
    vec3 gL=gC-gP; float gD=dot(gL,gL), gOn=0.0; vec3 gCol=vec3(1.0,0.80,0.56);
    if(gIn>0.5){ gOn=(gId>99.5?mix(uLampU.y,uLampU.x,gfxLit(gId)):uLamp*max(uLampAll, gId<0.0?1.0:step(0.42,gfxHash(gId))))*9.0/(gD+1.2); if(gId==-1.0) gCol=vec3(0.86,0.94,1.0); }
    else if(uStreet>0.0 && gP.y<4.6){ gL=gfxPost(gP)-gP; gD=dot(gL,gL); gOn=uStreet*34.0/(gD+2.0)*smoothstep(0.15,0.75,gL.y/sqrt(gD)); gCol=vec3(1.0,0.72,0.42); }
    if(gOn>0.002){ directLight.direction=normalize((viewMatrix*vec4(gL,0.0)).xyz); directLight.color=gCol*gOn; directLight.visible=true;
      RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight ); }
    /* llum de càmera: suau, perquè cap equip no quedi mai a les fosques */
    directLight.direction=normalize(vViewPosition+vec3(0.12,0.30,0.0)*length(vViewPosition)); directLight.color=vec3(1.0,0.985,0.96)*uHead; directLight.visible=true;
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  }
#endif
`;
  C.lights_fragment_begin=C.lights_fragment_begin.slice(0,a)+cascades+C.lights_fragment_begin.slice(b);
  C.lights_fragment_maps+=`
#if defined( GFX_ON ) && defined( RE_Direct )
  #if defined( RE_IndirectDiffuse )
    iblIrradiance*=gfxAmb;
  #endif
  #if defined( RE_IndirectSpecular )
    radiance*=gfxAmb;
  #endif
#endif
`;
  /* boira aèria: el color depèn de la direcció (més clar i càlid cap al sol) */
  C.fog_fragment=`#ifdef USE_FOG
  #if defined( GFX_ON ) && defined( GFX_LIT )
    float fD=length(vViewPosition); vec3 fV=normalize(-vViewPosition*mat3(viewMatrix));
    float fF=1.0-exp(-max(0.0,fD-55.0)*uFogD);
    gl_FragColor.rgb=mix(gl_FragColor.rgb, uHaze+uHazeSun*pow(max(dot(fV,uSunDir),0.0),6.0), fF);
  #endif
#endif`;
  /* to neutre (Khronos PBR Neutral): conserva els colors dels cables i equips i només comprimeix les altes llums */
  C.tonemapping_pars_fragment=C.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\(\s*vec3 color\s*\)\s*\{\s*return color;\s*\}/, GFX_NEUTRAL().replace('gfxNeutral','CustomToneMapping').replace('vec3 c)','vec3 color)').replace('{','{ vec3 c=color*toneMappingExposure;'));
})();
function GFX_NEUTRAL(){ return `vec3 gfxNeutral(vec3 c){
    float x=min(c.r,min(c.g,c.b)), o=x<0.08?x-6.25*x*x:0.04; c-=o;
    float p=max(c.r,max(c.g,c.b)); if(p<0.76) return c;
    float d=1.0-0.76, np=1.0-d*d/(p+d-0.76); c*=np/p; float g=1.0-1.0/(0.15*(p-np)+1.0); return mix(c,vec3(np),g); }`; }
function gfxPatch(sh){
  if(!sh.fragmentShader.includes('#include <common>')) return;
  const lit=sh.fragmentShader.includes('#include <lights_fragment_begin>');
  Object.assign(sh.uniforms,GU);
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\n'+(lit?'#define GFX_LIT\n':'')+GFX_PARS);
  if(!lit) return;
  sh.fragmentShader=sh.fragmentShader.replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\n#ifdef GFX_LEAF\n normal=normalize(vNormal);\n#endif');
  /* difusor dels punts de llum dels habitatges: brilla quan l'estança és encesa (js/llums.js) */
  sh.fragmentShader=sh.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
  #ifdef GFX_BULB
  { vec3 bC; float bI; if(gfxRoom(cameraPosition-vViewPosition*mat3(viewMatrix),bC,bI)>0.5 && bI>99.5) totalEmissiveRadiance+=vec3(1.0,0.84,0.62)*1.9*gfxLit(bI); }
  #endif`);
  /* variació de to a gran escala (trenca la repetició de les textures) i vidre amb reflexos opacs */
  sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
  #ifdef GFX_MACRO
  { vec3 mP=cameraPosition-vViewPosition*mat3(viewMatrix); vec2 mq=mP.xz+mP.y*vec2(0.61,0.37);
    float m1=gfxN(mq*0.21), m2=gfxN(mq*0.9+7.3), m3=gfxN(mq*0.045+3.1);
    #if GFX_MACRO==2
      diffuseColor.rgb*=mix(vec3(0.72,0.80,0.55),vec3(1.12,1.06,0.86),m1*0.55+m3*0.45); diffuseColor.rgb*=0.82+0.36*m2;
    #else
      diffuseColor.rgb*=0.93+0.09*m1+0.05*m2;
    #endif
  }
  #endif`).replace('#include <opaque_fragment>',`
  #ifdef GFX_GLASS
    diffuseColor.a=clamp(diffuseColor.a+dot(reflectedLight.directSpecular+reflectedLight.indirectSpecular,vec3(0.45)),0.0,0.96);
    outgoingLight=(outgoingLight-totalSpecular)+totalSpecular/max(diffuseColor.a,0.05);
  #endif
  #include <opaque_fragment>`);
}
THREE.Material.prototype.onBeforeCompile=gfxPatch;

/* ---------- atmosfera ---------- */
const ATM={R:6360e3, Ra:6420e3, br:[5.8e-6,13.5e-6,33.1e-6], bm:7e-6, oz:[0.65e-6,1.88e-6,0.085e-6], Hr:8000, Hm:1200};
/* transmitància cap a l'espai des de terra en una direcció amb sinus d'elevació s */
function atmTrans(s){
  s=Math.max(s,-0.02); const y0=ATM.R+30, b=y0*s, L=-b+Math.sqrt(b*b-y0*y0+ATM.Ra*ATM.Ra), n=40, dt=L/n; let r=0,m=0;
  for(let i=0;i<n;i++){ const t=(i+0.5)*dt, h=Math.max(0,Math.sqrt(y0*y0+t*t+2*y0*t*s)-ATM.R); r+=Math.exp(-h/ATM.Hr)*dt; m+=Math.exp(-h/ATM.Hm)*dt; }
  return ATM.br.map((b0,i)=>Math.exp(-(b0+ATM.oz[i])*r-ATM.bm*1.1*m));
}
const FS_VS='varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }';
const FSQ={scene:new THREE.Scene(), cam:new THREE.OrthographicCamera(-1,1,1,-1,0,1), quad:null};
function fsMat(fs, uniforms, o={}){ return new THREE.ShaderMaterial(Object.assign({vertexShader:FS_VS, fragmentShader:fs, uniforms, depthTest:false, depthWrite:false, toneMapped:false},o)); }
function fsPass(mat, target){
  if(!FSQ.quad){ FSQ.quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),mat); FSQ.quad.frustumCulled=false; FSQ.scene.add(FSQ.quad); }
  FSQ.quad.material=mat; renderer.setRenderTarget(target); renderer.render(FSQ.scene,FSQ.cam);
}
const SKY={lut:null, mat:null, lutMat:null, dome:null, noise:null, scene:null, pmrem:null};
function skyInit(){
  SKY.lut=new THREE.WebGLRenderTarget(256,128,{type:THREE.HalfFloatType,depthBuffer:false,wrapS:THREE.RepeatWrapping,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter});
  SKY.lutMat=fsMat(`varying vec2 vUv; uniform vec3 uSun;
    const float R=6360e3, Ra=6420e3; const vec3 BR=vec3(5.8e-6,13.5e-6,33.1e-6), OZ=vec3(0.65e-6,1.88e-6,0.085e-6); const float BM=7e-6;
    float hit(vec3 o,vec3 d,float r){ float b=dot(o,d), c=dot(o,o)-r*r, h=b*b-c; return h<0.0?-1.0:-b+sqrt(h); }
    void main(){
      float ph=(vUv.x-0.5)*6.2831853, v=vUv.y*2.0-1.0, el=sign(v)*v*v*1.5707963;      // més resolució a l'horitzó
      vec3 d=vec3(cos(el)*cos(ph),max(sin(el),0.0015),cos(el)*sin(ph)); d=normalize(d);
      vec3 o=vec3(0.0,R+30.0,0.0); float L=hit(o,d,Ra), dt=L/28.0, mu=dot(d,uSun);
      float pr=0.0596831*(1.0+mu*mu), g=0.78, pm=0.1193662*(1.0-g*g)*(1.0+mu*mu)/((2.0+g*g)*pow(1.0+g*g-2.0*g*mu,1.5));
      vec3 sr=vec3(0.0), sm=vec3(0.0), ms=vec3(0.0); float or=0.0, om=0.0;
      for(int i=0;i<28;i++){ vec3 p=o+d*(float(i)+0.5)*dt; float h=length(p)-R, hr=exp(-h/8000.0)*dt, hm=exp(-h/1200.0)*dt; or+=hr; om+=hm;
        float Ls=hit(p,uSun,Ra), ds=Ls/8.0, lr=0.0, lm=0.0; bool sh=false;
        for(int j=0;j<8;j++){ float hh=length(p+uSun*(float(j)+0.5)*ds)-R; if(hh<-900.0){ sh=true; break; } lr+=exp(-max(hh,0.0)/8000.0)*ds; lm+=exp(-max(hh,0.0)/1200.0)*ds; }
        vec3 tv=exp(-(BR+OZ)*or-BM*1.1*om);
        if(!sh){ vec3 t=tv*exp(-(BR+OZ)*lr-BM*1.1*lm); sr+=t*hr; sm+=t*hm; }
        ms+=tv*(BR*hr+BM*hm)*exp(-BR*8000.0*0.7);                                       // dispersió múltiple aproximada
      }
      vec3 c=(sr*BR*pr+sm*BM*pm)*20.0+ms*1.1*smoothstep(-0.18,0.25,uSun.y);
      gl_FragColor=vec4(c,1.0);
    }`,{uSun:{value:GFX.sunDir}});
  /* soroll periòdic per als núvols */
  { const n=256, d=new Uint8Array(n*n*4), r=rng(91); for(let i=0;i<d.length;i++) d[i]=r()*255;
    SKY.noise=new THREE.DataTexture(d,n,n); SKY.noise.wrapS=SKY.noise.wrapT=THREE.RepeatWrapping; SKY.noise.minFilter=SKY.noise.magFilter=THREE.LinearFilter; SKY.noise.needsUpdate=true; }
  SKY.mat=new THREE.ShaderMaterial({side:THREE.BackSide, depthWrite:false, defines:{OCT:5},
    uniforms:{tLut:{value:SKY.lut.texture}, tNoise:{value:SKY.noise}, uSun:{value:GFX.sunDir}, uMoon:{value:new THREE.Vector3(-0.45,0.62,0.64).normalize()}, uSunCol:{value:new THREE.Color()}, uAmbCol:{value:new THREE.Color()},
      uGround:{value:new THREE.Color()}, uHaze:GU.uHaze, uNight:{value:0}, uStudio:{value:0}, uEnv:{value:0}, uTime:GU.uTime, uGain:{value:1}},
    vertexShader:`varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.0); gl_Position=vec4(p.xy,p.w*0.9999999,p.w); }`,
    fragmentShader:`varying vec3 vD; uniform sampler2D tLut,tNoise; uniform vec3 uSun,uMoon,uSunCol,uAmbCol,uGround,uHaze; uniform float uNight,uStudio,uEnv,uTime,uGain;
    float ns(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return texture2D(tNoise,(i+f+0.5)/256.0).r; }
    float fbm(vec2 p){ float a=0.5,s=0.0; for(int i=0;i<OCT;i++){ s+=a*ns(p); p=mat2(1.62,1.18,-1.18,1.62)*p+3.7; a*=0.5; } return s; }
    vec3 lut(vec3 d){ float el=asin(clamp(d.y,-1.0,1.0)), v=sign(el)*sqrt(abs(el)/1.5707963); return texture2D(tLut,vec2(atan(d.z,d.x)/6.2831853+0.5,v*0.5+0.5)).rgb; }
    float cloud(vec2 q){ float w=fbm(q*0.55+uTime*0.004); return smoothstep(0.50,0.86,fbm(q+w*1.4+vec2(uTime*0.012,0.0))*0.72+w*0.36); }
    void main(){
      vec3 d=normalize(vD), c;
      if(uStudio>0.5){                                                                  // «Només ICT»: plató fosc amb focus suaus
        float t=d.y*0.5+0.5; c=mix(vec3(0.014,0.026,0.034),vec3(0.034,0.062,0.078),smoothstep(0.05,0.75,t));
        c+=vec3(0.030,0.070,0.090)*pow(max(1.0-abs(d.y+0.05),0.0),7.0);
        if(uEnv>0.5){ c=vec3(0.16,0.20,0.23)+vec3(0.9,0.95,1.0)*smoothstep(0.55,0.95,d.y)*2.2; c+=vec3(1.0,0.93,0.82)*3.0*smoothstep(0.80,0.93,dot(d,normalize(vec3(0.8,0.35,0.6)))); c+=vec3(0.55,0.80,1.0)*2.2*smoothstep(0.82,0.95,dot(d,normalize(vec3(-0.9,0.2,-0.3)))); }
        gl_FragColor=vec4(c,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        return;
      }
      vec3 u=vec3(d.x,max(d.y,0.0),d.z); c=lut(normalize(u))*uGain;
      c+=vec3(0.0065,0.0105,0.022)*uNight*(1.0+1.6*pow(1.0-u.y,4.0));
      float mu=dot(d,uSun);
      if(uEnv<0.5 && d.y>-0.01){
        c+=uSunCol*(smoothstep(0.99994,0.99999,mu)*7.0+pow(max(mu,0.0),900.0)*0.35+pow(max(mu,0.0),60.0)*0.025);
        if(uNight>0.02){
          vec3 a=abs(d), s=d*(a.y>max(a.x,a.z)?1.0/a.y:a.x>a.z?1.0/a.x:1.0/a.z); vec2 g=(a.y>max(a.x,a.z)?s.xz:a.x>a.z?s.yz+7.0:s.xy+13.0)*130.0, ig=floor(g);
          vec4 h=texture2D(tNoise,(ig+0.5)/256.0); float st=smoothstep(0.16,0.0,length(fract(g)-0.2-0.6*h.xy))*step(0.93,h.z);
          c+=vec3(0.85,0.92,1.0)*st*(0.15+1.5*h.w*h.w*h.w)*uNight*smoothstep(0.02,0.25,d.y);
          float mm=dot(d,uMoon), md=smoothstep(0.99986,0.99991,mm); c=mix(c,vec3(1.35,1.40,1.42)*(0.72+0.28*ns(d.xy*260.0)),md*uNight); c+=vec3(0.10,0.14,0.20)*pow(max(mm,0.0),220.0)*uNight;
        }
      }
      if(d.y>0.012){
        vec2 q=d.xz/(d.y+0.10)*0.95+vec2(3.1,1.7); float k=cloud(q);
        if(k>0.003){ vec2 ld=normalize(uSun.xz+1e-4)*0.16; float k2=cloud(q+ld);
          float lit=exp(-k2*1.5)*0.80+0.20, sil=pow(max(mu,0.0),14.0)*exp(-k*3.0)*1.6;
          vec3 cc=uAmbCol*(1.0-0.35*k)+uSunCol*(0.20*lit+0.16*sil);
          c=mix(c,cc,k*0.93*smoothstep(0.012,0.17,d.y)); }
      }
      c=mix(c,uHaze,pow(1.0-clamp(d.y,0.0,1.0),22.0)*0.85);
      if(d.y<0.0) c=mix(uHaze,uGround,smoothstep(0.0,-0.10,d.y));
      if(uEnv>0.5){ float l=dot(c,vec3(0.2126,0.7152,0.0722)); c=mix(vec3(l)*vec3(1.03,1.0,0.96),c,0.34)*1.12; }   // ambient poc saturat: els blancs es veuen blancs
      gl_FragColor=vec4(min(c,vec3(9.0)),1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>

    }`});
  SKY.dome=new THREE.Mesh(new THREE.SphereGeometry(1,48,24),SKY.mat); SKY.dome.frustumCulled=false; SKY.dome.renderOrder=900; SKY.dome.onBeforeRender=()=>{};
  SKY.scene=new THREE.Scene(); SKY.envDome=new THREE.Mesh(new THREE.SphereGeometry(5,48,24),SKY.mat); SKY.envDome.frustumCulled=false; SKY.scene.add(SKY.envDome);
  scene.add(SKY.dome); SKY.pmrem=new THREE.PMREMGenerator(renderer);
}
/* posició del sol: latitud 41°, primavera (declinació 14°). Sud = +z (façana principal), est = +x */
function sunAt(h, out){
  const la=41.4*Math.PI/180, de=14*Math.PI/180, H=(h-13.5)*Math.PI/12;       // migdia solar cap a les 13:30 (hora oficial)
  const sy=Math.sin(la)*Math.sin(de)+Math.cos(la)*Math.cos(de)*Math.cos(H);
  return out.set(-Math.cos(de)*Math.sin(H), sy, Math.sin(la)*Math.cos(de)*Math.cos(H)-Math.cos(la)*Math.sin(de)).normalize();
}
const sstep=(a,b,x)=>{ const t=Math.min(1,Math.max(0,(x-a)/(b-a))); return t*t*(3-2*t); };
const _sd=new THREE.Vector3();
/* actualitza cel, sol, boira i llums a l'hora S.hour (o al plató del mode «Només ICT») */
function gfxHour(){
  if(!GFX.ready) return;
  const u=SKY.mat.uniforms, studio=S.mode==='ict', bg=gfxStudioBg(), d=sunAt(S.hour,GFX.sunDir), s=d.y;
  const night=1-sstep(-0.16,0.06,s), T=atmTrans(s), T0=atmTrans(0.8), up=sstep(-0.035,0.05,s);
  const col=T.map((t,i)=>t/T0[i]), gain=1+1.4*(1-sstep(0,0.35,s));
  u.uSunCol.value.setRGB(...col.map(c=>c*2.6*up)); u.uNight.value=night; u.uStudio.value=bg?1:0; GFX.studio=studio; u.uGain.value=gain;
  /* color mitjà de l'ambient i de la boira, a partir de l'elevació del sol */
  const dayA=[0.52,0.60,0.70], duskA=[0.42,0.26,0.24], nightA=[0.026,0.036,0.062], k1=sstep(0.02,0.42,s), k2=sstep(-0.14,0.04,s);
  const mixA=i=>nightA[i]+((duskA[i]+(dayA[i]-duskA[i])*k1)*k2-nightA[i]*k2);
  u.uAmbCol.value.setRGB(mixA(0),mixA(1),mixA(2));
  const hz=[[0.60,0.72,0.86],[0.66,0.40,0.27],[0.012,0.018,0.034]];
  GU.uHaze.value.setRGB(...[0,1,2].map(i=>hz[2][i]*(1-k2)+(hz[1][i]+(hz[0][i]-hz[1][i])*k1)*k2));
  GU.uHazeSun.value.setRGB(...col.map((c,i)=>c*up*[0.26,0.21,0.14][i]));
  u.uGround.value.setRGB(...[0.20,0.22,0.15].map((g,i)=>g*(mixA(i)*1.2+col[i]*up*Math.max(s,0)*0.9)));
  /* llum directa: sol de dia, lluna de nit (el canvi es fa quan cap de les dues no il·lumina) */
  const L=GFX.sun, moon=s<-0.045;
  GFX.lightDir=(GFX.lightDir||new THREE.Vector3()).copy(moon?u.uMoon.value:d); if(GFX.lightDir.y<0.03) GFX.lightDir.setY(0.03).normalize();
  if(moon) L.color.setRGB(0.52,0.68,1.0); else L.color.setRGB(col[0],col[1]*0.955,col[2]*0.86);
  L.intensity = studio ? 0 : moon ? 0.42*sstep(0.045,0.16,-s) : 4.3*up*(0.55+0.45*sstep(0,0.3,s));
  GFX.night=night; GFX.exposure = studio ? 1.0 : 1.0+0.30*(1-sstep(0.05,0.35,s))+0.35*night;
  GFX.envDirty=true; gfxMode(); gfxShadowsDirty(); invalidate();
}
/* fons de plató (sense paisatge): «Només ICT» i plantes o habitatges aïllats */
const gfxStudioBg=()=>S.mode==='ict' || S.mode==='habitatge' || (S.mode==='planta' && S.floor!==0);
/* valors que depenen de què s'està mirant (mode de visualització): llum interior, entorn i fons */
function gfxMode(){
  if(!GFX.ready) return;
  const studio=S.mode==='ict', closed=(S.mode==='oberta'&&S.layers.facana), n=GFX.night, u=SKY.mat.uniforms;
  u.uStudio.value=gfxStudioBg()?1:0;
  if(GFX.studio!==studio){ gfxHour(); return; }
  GU.uLamp.value = studio ? 0 : 0.10+0.62*n+(closed?0.10:0); GU.uLampAll.value = closed&&n>0.3 ? 0 : 1;
  GU.uLampU.value.set(studio?0:0.42+0.34*n, studio?0:0.10*(1-n)+0.006); llumsSync();          // estances dels habitatges: enceses, apagades
  GU.uStreet.value = studio ? 0 : n; GU.uAmb.value.set(studio?0.85:1, studio?0.85:closed?0.45:0.92); GU.uFogD.value = studio ? 0 : 0.0013;
  if(typeof entornMode==='function') entornMode(studio,n);
}
function gfxEnv(){
  if(!GFX.envDirty) return; GFX.envDirty=false;
  const u=SKY.mat.uniforms, studio=GFX.studio, bg=u.uStudio.value, auto=renderer.shadowMap.enabled; renderer.shadowMap.enabled=false;
  const key=studio?'envStudio':'envDay';
  if(!studio) fsPass(SKY.lutMat,SKY.lut);
  if(!studio || !GFX.envStudio){ u.uEnv.value=1; u.uStudio.value=studio?1:0; const rt=SKY.pmrem.fromScene(SKY.scene,0.02,0.1,50); u.uEnv.value=0; u.uStudio.value=bg; GFX[key]?.dispose(); GFX[key]=rt; }
  renderer.shadowMap.enabled=auto; renderer.setRenderTarget(null);
  scene.environment=GFX[key].texture;
}

/* ---------- inicialització i qualitat ---------- */
function gfxInit(){
  const dbg=renderer.getContext().getExtension('WEBGL_debug_renderer_info'), gpu=dbg?String(renderer.getContext().getParameter(dbg.UNMASKED_RENDERER_WEBGL)):'';
  GFX.gpu=gpu;
  GFX.auto = !renderer.capabilities.isWebGL2 || /SwiftShader|llvmpipe|Basic Render/i.test(gpu) ? 'baixa'
    : /Intel(?!.*Arc)|Mali|Adreno|PowerVR|Radeon(\(TM\))? (HD|R[2-5]|Vega [38])/i.test(gpu) || matchMedia('(pointer: coarse)').matches&&innerWidth<900 || (navigator.hardwareConcurrency||8)<=4 ? 'mitjana' : 'alta';
  GFX.tier=GFX.auto;
  renderer.toneMapping=THREE.CustomToneMapping; renderer.shadowMap.type=THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate=true;
  for(const k of ['sun','sunFar']){ const l=new THREE.DirectionalLight(0xffffff,k==='sun'?3:0), c=l.shadow.camera; l.shadow.autoUpdate=false; c.near=1; c.far=260;
    scene.add(l); scene.add(l.target); GFX[k]=l; }
  skyInit(); GFX.ready=true;
}
/* aplica el nivell: mida dels mapes d'ombra, resolució i detall dels núvols i de la vegetació */
function gfxQuality(){
  if(!renderer||!GFX.ready) return;
  const T=gfxT();
  for(const [k,n] of [['sun',T.near],['sunFar',T.far]]){ const l=GFX[k]; l.castShadow=n>0; if(n && l.shadow.mapSize.x!==n){ l.shadow.mapSize.set(n,n); l.shadow.map?.dispose(); l.shadow.map=null; } }
  if(SKY.mat.defines.OCT!==T.oct){ SKY.mat.defines.OCT=T.oct; SKY.mat.needsUpdate=true; }
  document.documentElement.classList.toggle('lite',!T.post);
  if(typeof entornQuality==='function') entornQuality(T);
  gfxFreeTargets(); gfxShadowsDirty();
}
function gfxPixelRatio(){ return Math.min(devicePixelRatio||1, gfxT().px); }
function gfxSetTier(v){   // 'auto' o un nivell
  GFX.pick=v; S.lowq=v==='baixa'; GFX.tier = v==='auto' ? GFX.auto : v; if(GFX.tier==='baixa') S.lowq=true; GFX.slow=0; applyQuality();
}
/* en automàtic, si el moviment no és fluid es baixa un nivell (no es torna a pujar sol) */
function gfxPace(ms, moving){
  if(!moving || GFX.pick!=='auto' || ms>400){ return; }
  GFX.slow = ms>42 ? GFX.slow+1 : Math.max(0,GFX.slow-0.5);
  if(GFX.slow>26){ GFX.slow=0; const o=['baixa','mitjana','alta'], i=o.indexOf(GFX.tier); if(i>0){ GFX.auto=o[i-1]; gfxSetTier('auto'); syncControls(); } }
}
function gfxShadowsDirty(){ GFX.shadowDirty=true; GFX.k=0; }

/* ---------- ombres del sol ---------- */
const _fc=new THREE.Vector3(), _lx=new THREE.Vector3(), _ly=new THREE.Vector3();
function placeSun(l, c, r, jx, jy){
  const d=GFX.lightDir, D=110;
  _lx.set(0,1,0).cross(d).normalize(); _ly.copy(d).cross(_lx);
  _sd.copy(d).addScaledVector(_lx,jx).addScaledVector(_ly,jy).normalize();
  l.target.position.copy(c); l.position.copy(c).addScaledVector(_sd,D);
  const s=l.shadow, k=s.camera; if(k.right!==r){ k.left=k.bottom=-r; k.right=k.top=r; k.updateProjectionMatrix(); }
  const tx=2*r/s.mapSize.x; s.normalBias=Math.min(0.09,tx*1.6); s.bias=-Math.min(0.0004,tx*0.012);
  s.needsUpdate=true;
}
/* centre del mapa d'ombres ajustat a la malla de tèxels: en moure la càmera, les vores de les ombres no tremolen */
const _sn=new THREE.Vector3();
function sunSnap(c,r,n){
  const d=GFX.lightDir, t=2*r/n; _lx.set(0,1,0).cross(d).normalize(); _ly.copy(d).cross(_lx);
  const a=c.dot(_lx), b=c.dot(_ly); return _sn.copy(c).addScaledVector(_lx,Math.round(a/t)*t-a).addScaledVector(_ly,Math.round(b/t)*t-b);
}
function gfxSunFrame(k){
  const T=gfxT(); if(!T.near || GFX.sun.intensity<=0){ GFX.shadowDirty=false; return; }
  const dist=FLIGHT.enabled ? 7 : camera.position.distanceTo(controls.target);
  if(FLIGHT.enabled) _fc.set(0,0,-4).applyQuaternion(camera.quaternion).add(camera.position); else _fc.copy(controls.target);
  const r=Math.pow(1.35,Math.round(Math.log(THREE.MathUtils.clamp(dist*0.62,1.2,30))/Math.log(1.35)));
  const moved=r!==GFX.radius || _fc.distanceTo(GFX.focus)>r*0.18, a=k*2.39996, q=k?0.0095*Math.sqrt((k%T.acc+0.5)/T.acc):0;
  if(moved){ GFX.radius=r; GFX.focus.copy(_fc); }
  const jit=T.sunJit && k>0;   // en tornar a moure la càmera, el sol recupera la posició sense desplaçament
  if(moved || GFX.shadowDirty || jit || GFX.jit) placeSun(GFX.sun,sunSnap(GFX.focus,r,T.near),r,jit?Math.cos(a)*q:0,jit?Math.sin(a)*q:0);
  GFX.jit=jit;
  if(GFX.shadowDirty) placeSun(GFX.sunFar,_fc.set(...(CFG.shadowC||[0,4,-5])),CFG.shadowR||48,0,0);
  if(RG.spot && (GFX.shadowDirty||k===0)) RG.spot.shadow.needsUpdate=true;
  GFX.shadowDirty=false;
}

/* ---------- postprocés ---------- */
const PP={};
function gfxFreeTargets(){ if(GFX.rt){ for(const t of [GFX.rt.scene,GFX.rt.ao,GFX.rt.ao2,GFX.rt.acc,GFX.rt.out,...GFX.rt.bl,...GFX.rt.up]) t?.dispose(); GFX.rt=null; } GFX.k=0; }
function gfxTargets(w,h,T){
  if(GFX.rt && GFX.rt.w===w && GFX.rt.h===h) return GFX.rt;
  gfxFreeTargets();
  const H=THREE.HalfFloatType, o={type:H, depthBuffer:false, minFilter:THREE.LinearFilter, magFilter:THREE.LinearFilter, generateMipmaps:false};
  const sc=new THREE.WebGLRenderTarget(w,h,Object.assign({},o,{depthBuffer:true, samples:renderer.getPixelRatio()>=1.5 && T!==GFX_TIERS.ultra ? Math.min(T.msaa,2) : T.msaa}));
  sc.depthTexture=new THREE.DepthTexture(w,h,THREE.FloatType); sc.depthTexture.minFilter=sc.depthTexture.magFilter=THREE.NearestFilter;
  const ak=renderer.getPixelRatio()>=1.5?0.5:1, aw=Math.max(1,Math.round(w*ak)), ah=Math.max(1,Math.round(h*ak)), an=Object.assign({},o,{minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});
  const R={w,h,scene:sc, ao:new THREE.WebGLRenderTarget(aw,ah,an), ao2:new THREE.WebGLRenderTarget(aw,ah,an), acc:new THREE.WebGLRenderTarget(w,h,o), out:new THREE.WebGLRenderTarget(w,h,o), bl:[], up:[]};
  let bw=w>>1, bh=h>>1; for(let i=0;i<6 && bw>4 && bh>4;i++){ R.bl.push(new THREE.WebGLRenderTarget(bw,bh,o)); R.up.push(new THREE.WebGLRenderTarget(bw,bh,o)); bw>>=1; bh>>=1; }
  return GFX.rt=R;
}
function ppInit(){
  const V2=()=>({value:new THREE.Vector2()}), V4=()=>({value:new THREE.Vector4()}), N=v=>({value:v??null});
  const Z=`uniform sampler2D tDepth; uniform vec4 uP; uniform vec2 uNF;
    float vz(vec2 uv){ return uNF.x*uNF.y/(uNF.y-texture2D(tDepth,uv).r*(uNF.y-uNF.x)); }
    vec3 vp(vec2 uv){ float z=vz(uv); return vec3((uv*2.0-1.0+uP.zw)*z/uP.xy,-z); }`;
  /* tq(): centre del píxel de profunditat. A mitja resolució vUv cau just entre dos píxels i, sense centrar-lo, l'arrodoniment
     tria l'un o l'altre segons la fila: el terra es feia ombra ell mateix i sortien franges horitzontals */
  PP.ao=fsMat(`varying vec2 vUv; ${Z} uniform vec2 uTx; uniform float uK;
    vec2 tq(vec2 uv){ return (clamp(floor(uv/uTx),vec2(0.0),floor(1.0/uTx+0.5)-1.0)+0.5)*uTx; }
    void main(){
      vec2 u0=tq(vUv+uTx*0.25); float d0=texture2D(tDepth,u0).r; if(d0>=0.9999999){ gl_FragColor=vec4(1.0,1e4,0.0,1.0); return; }
      vec3 P=vp(u0), a=vp(u0+vec2(uTx.x,0.0))-P, b=P-vp(u0-vec2(uTx.x,0.0)), c=vp(u0+vec2(0.0,uTx.y))-P, d=P-vp(u0-vec2(0.0,uTx.y));
      vec3 N=normalize(cross(abs(a.z)<abs(b.z)?a:b, abs(c.z)<abs(d.z)?c:d)), Vv=normalize(-P);
      float z=-P.z, R=min(z*0.085,1.35); P+=N*z*0.0012;
      vec2 px=gl_FragCoord.xy+uK*5.588238; float n1=fract(52.9829189*fract(dot(px,vec2(0.06711056,0.00583715)))), n2=fract(n1*7.31+uK*0.618034);
      vec2 sc=R*uP.xy/(z*2.0); float vis=0.0;
      for(int s=0;s<SL;s++){
        float ph=(float(s)+n1)*3.14159265/float(SL); vec2 dr=vec2(cos(ph),sin(ph)); vec3 D=vec3(dr,0.0), oD=D-dot(D,Vv)*Vv, ax=normalize(cross(D,Vv));
        vec3 pn=N-ax*dot(N,ax); float l=length(pn), cn=clamp(dot(pn,Vv)/max(l,1e-4),-1.0,1.0), n=sign(dot(oD,pn))*acos(cn);
        for(int e=0;e<2;e++){ float sg=e==0?-1.0:1.0, lo=cos(n+sg*1.5707963), hc=lo;
          for(int j=0;j<ST;j++){ float t=(float(j)+n2)/float(ST); t=t*t+0.012; vec3 S=vp(tq(u0+sg*dr*sc*t))-P; float L=length(S); hc=max(hc,mix(lo,dot(S/L,Vv),clamp(1.25-L*L/(R*R)*1.25,0.0,1.0))); }
          float h=n+clamp(sg*acos(clamp(hc,-1.0,1.0))-n,-1.5707963,1.5707963);
          vis+=l*(cn+2.0*h*sin(n)-cos(2.0*h-n))*0.25; }
      }
      gl_FragColor=vec4(clamp(vis/float(SL),0.0,1.0),z,0.0,1.0);
    }`,{tDepth:N(),uP:V4(),uNF:V2(),uTx:V2(),uK:N(0)},{defines:{SL:3,ST:5}});
  PP.blur=fsMat(`varying vec2 vUv; uniform sampler2D tA; uniform vec2 uD;
    void main(){ vec2 c=texture2D(tA,vUv).rg; float s=c.r,w=1.0; for(int i=-3;i<=3;i++){ if(i==0) continue; vec2 t=texture2D(tA,vUv+uD*float(i)).rg; float k=exp(-float(i*i)*0.14)*max(0.0,1.0-abs(t.g-c.g)/(0.018*c.g+0.002)); s+=t.r*k; w+=k; } gl_FragColor=vec4(s/w,c.g,0.0,1.0); }`,{tA:N(),uD:V2()});
  PP.down=fsMat(`varying vec2 vUv; uniform sampler2D tA; uniform vec2 uTx; uniform float uPre;
    vec3 g(vec2 o){ vec3 c=min(texture2D(tA,vUv+o*uTx).rgb,vec3(12.0)); if(uPre>0.5){ float m=max(c.r,max(c.g,c.b)); c*=smoothstep(0.95,1.9,m)/(1.0+m*0.15); } return c; }
    void main(){ gl_FragColor=vec4(g(vec2(0.0))*0.25+(g(vec2(-1.0,-1.0))+g(vec2(1.0,-1.0))+g(vec2(-1.0,1.0))+g(vec2(1.0,1.0)))*0.125+(g(vec2(-2.0,0.0))+g(vec2(2.0,0.0))+g(vec2(0.0,-2.0))+g(vec2(0.0,2.0)))*0.0625,1.0); }`,{tA:N(),uTx:V2(),uPre:N(0)});
  PP.up=fsMat(`varying vec2 vUv; uniform sampler2D tA,tB; uniform vec2 uTx;
    vec3 g(vec2 o){ return texture2D(tA,vUv+o*uTx).rgb; }
    void main(){ gl_FragColor=vec4(texture2D(tB,vUv).rgb+(g(vec2(0.0))*4.0+(g(vec2(-1.0,0.0))+g(vec2(1.0,0.0))+g(vec2(0.0,-1.0))+g(vec2(0.0,1.0)))*2.0+g(vec2(-1.0,-1.0))+g(vec2(1.0,-1.0))+g(vec2(-1.0,1.0))+g(vec2(1.0,1.0)))/16.0*0.85,1.0); }`,{tA:N(),tB:N(),uTx:V2()});
  /* composició: oclusió, resplendor, exposició i to. Surt en lineal [0,1] (l'acumulació fa la mitjana de la imatge ja revelada) */
  PP.comp=fsMat(`varying vec2 vUv; ${Z} uniform sampler2D tC,tAO,tBl; uniform vec2 uATx; uniform float uAO,uBl,uExp,uVig; uniform vec3 uTint;
    ${GFX_NEUTRAL()}
    void main(){
      vec3 c=texture2D(tC,vUv).rgb; float z=vz(vUv);
      if(uAO>0.0 && z<220.0){
        vec2 f=vUv/uATx-0.5, i=floor(f); f-=i; float s=0.0,w=0.0;
        for(int a=0;a<4;a++){ vec2 o=vec2(float(a%2),float(a/2)); vec2 t=texture2D(tAO,(i+o+0.5)*uATx).rg; float k=(abs(1.0-o.x-f.x)+0.01)*(abs(1.0-o.y-f.y)+0.01)*(0.0005+max(0.0,1.0-abs(t.g-z)/(0.04*z+0.002))); s+=t.r*k; w+=k; }
        float ao=mix(1.0,s/w,uAO*(1.0-smoothstep(90.0,210.0,z))); vec3 al=clamp(c,0.0,0.85); c*=max(vec3(ao),((ao*(2.0404*al-0.3324)+(-4.7951*al+0.6417))*ao+(2.7552*al+0.6903))*ao);
      }
      c+=texture2D(tBl,vUv).rgb*uBl; vec2 q=vUv-0.5; c*=uTint*(1.0-uVig*smoothstep(0.18,0.95,dot(q,q)*2.0));
      c=gfxNeutral(max(c*uExp,0.0)); float l=dot(c,vec3(0.2126,0.7152,0.0722)); c=mix(vec3(l),c,1.07);
      vec3 s2=pow(clamp(c,0.0,1.0),vec3(1.0/2.2)); s2=mix(s2,s2*s2*(3.0-2.0*s2),0.16); gl_FragColor=vec4(pow(s2,vec3(2.2)),1.0);
    }`,{tC:N(),tAO:N(),tBl:N(),tDepth:N(),uP:V4(),uNF:V2(),uATx:V2(),uAO:N(1),uBl:N(0.05),uExp:N(1),uVig:N(0.22),uTint:{value:new THREE.Vector3(1,1,1)}});
  PP.acc=fsMat(`varying vec2 vUv; uniform sampler2D tA; uniform float uA; void main(){ gl_FragColor=vec4(texture2D(tA,vUv).rgb,uA); }`,{tA:N(),uA:N(1)},{transparent:true, blending:THREE.CustomBlending, blendSrc:THREE.SrcAlphaFactor, blendDst:THREE.OneMinusSrcAlphaFactor, blendSrcAlpha:THREE.OneFactor, blendDstAlpha:THREE.ZeroFactor});
  PP.screen=fsMat(`varying vec2 vUv; uniform sampler2D tA; void main(){ gl_FragColor=vec4(texture2D(tA,vUv).rgb,1.0);
    #include <colorspace_fragment>
    float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715)))); gl_FragColor.rgb+=(n-0.5)/255.0; }`,{tA:N()});
}
/* intensitat de la llum de càmera: més forta a prop dels equips */
function gfxHead(){
  const d=FLIGHT.enabled?5:camera.position.distanceTo(controls.target), near=1-sstep(1.0,14,d);
  GU.uHead.value = S.mode==='ict' ? 0.75 : 0.10+0.85*near+GFX.night*0.10*(1-near);
}
/* pla proper segons la distància de treball: precisió de profunditat a totes les escales (de l'enquadrament d'un connector al de
   l'edifici) sense buffer logarítmic, que obligaria la GPU a ombrejar també tot el que queda tapat */
function gfxNear(){
  /* a peu, el cos (WALK_R) no deixa acostar-se tant a les parets; volant fora de l'edifici tampoc no cal un pla tan proper */
  const n=FLIGHT.enabled ? (FLIGHT.walk ? 0.08 : flightOutside() ? 0.1 : 0.03) : THREE.MathUtils.clamp(camera.position.distanceTo(controls.target)*0.02,0.004,0.35);
  if(Math.abs(Math.log(n/camera.near))>0.12){ camera.near=n; camera.updateProjectionMatrix(); _pm.copy(camera.projectionMatrix); }
}
/* cal continuar dibuixant encara que res no canviï? (refinament o animació del senyal) */
const gfxAccN=()=>gfxT().post && !GFX.anim ? gfxT().acc : 0;
const gfxPending=()=>GFX.ready && (GFX.anim || GFX.k<gfxAccN());
/* dibuixa un fotograma. changed: alguna cosa ha canviat des de l'anterior */
function gfxFrame(changed){
  if(changed) GFX.k=0;
  const T=gfxT(), k=GFX.k;
  gfxNear(); gfxEnv(); gfxHead(); gfxSunFrame(k); SKY.dome.position.copy(camera.position); SKY.dome.updateMatrixWorld();
  if(!T.post){
    renderer.toneMappingExposure=GFX.exposure; renderer.setRenderTarget(null); cullBegin(); signalSync(); renderer.render(scene,camera); renderSelGlow(); GFX.k=k+1; return;
  }
  if(!PP.ao) ppInit();
  const db=renderer.getDrawingBufferSize(new THREE.Vector2()), w=db.x, h=db.y, R=gfxTargets(w,h,T), P=camera.projectionMatrix.elements;
  /* desplaçament subpíxel (seqüència R2) durant el refinament */
  let jx=0, jy=0; if(k>0){ jx=((k*0.7548776662)%1-0.5)*2/w; jy=((k*0.5698402910)%1-0.5)*2/h; }
  P[8]+=jx; P[9]+=jy; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  try{
    cullBegin(); signalSync(); renderer.setRenderTarget(R.scene); renderer.render(scene,camera);
    const pv=[P[0],P[5],P[8],P[9]], dt=R.scene.depthTexture;
    let u=PP.ao.uniforms; if(PP.ao.defines.SL!==T.ao){ PP.ao.defines.SL=T.ao; PP.ao.needsUpdate=true; }
    u.tDepth.value=dt; u.uP.value.set(...pv); u.uNF.value.set(camera.near,camera.far); u.uTx.value.set(1/w,1/h); u.uK.value=k; fsPass(PP.ao,R.ao);
    u=PP.blur.uniforms; u.tA.value=R.ao.texture; u.uD.value.set(1/R.ao.width,0); fsPass(PP.blur,R.ao2); u.tA.value=R.ao2.texture; u.uD.value.set(0,1/R.ao.height); fsPass(PP.blur,R.ao);
    let src=R.scene; R.bl.forEach((t,i)=>{ const v=PP.down.uniforms; v.tA.value=src.texture; v.uTx.value.set(1/src.width,1/src.height); v.uPre.value=i?0:1; fsPass(PP.down,t); src=t; });
    let cur=R.bl[R.bl.length-1]; for(let i=R.bl.length-2;i>=0;i--){ const v=PP.up.uniforms; v.tA.value=cur.texture; v.tB.value=R.bl[i].texture; v.uTx.value.set(1/cur.width,1/cur.height); fsPass(PP.up,R.up[i]); cur=R.up[i]; }
    u=PP.comp.uniforms; u.tC.value=R.scene.texture; u.tAO.value=R.ao.texture; u.tBl.value=cur.texture; u.tDepth.value=dt; u.uP.value.set(...pv); u.uNF.value.set(camera.near,camera.far);
    u.uATx.value.set(1/R.ao.width,1/R.ao.height); u.uAO.value=S.mode==='ict'?0.8:1; u.uBl.value=S.mode==='ict'?0.32:0.14+0.10*GFX.night; u.uExp.value=GFX.exposure;
    if(gfxAccN()){ fsPass(PP.comp,R.out); PP.acc.uniforms.tA.value=R.out.texture; PP.acc.uniforms.uA.value=1/(k+1); renderer.autoClear=false; fsPass(PP.acc,R.acc); renderer.autoClear=true; PP.screen.uniforms.tA.value=R.acc.texture; }
    else { fsPass(PP.comp,R.out); PP.screen.uniforms.tA.value=R.out.texture; }
    fsPass(PP.screen,null);
  } finally { P[8]-=jx; P[9]-=jy; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); }
  renderSelGlow(); GFX.k=k+1;
}

/* =====================================================================
   SENYAL: polsos de llum que recorren els cables en el sentit de distribució (S.signal)
   Cada cable de G.cables es defineix de l'origen a la destinació (from → to). El color indica el servei. El traç té un gruix
   mínim en píxels: els cables es poden seguir des de qualsevol distància.
   ===================================================================== */
const SIG={list:[], mats:{}, n:0};
const SIGCOL={rtv:0x4DB8FF, fo:0xFFC21A, pt:0x5BE08A, tba:0xFF8A4C};
function signalMat(svc){
  return SIG.mats[svc] ||= new THREE.ShaderMaterial({transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
    uniforms:{uTime:GU.uTime, uCol:{value:new THREE.Color(SIGCOL[svc]||0xffffff)}, uPx:SIG.uPx ||= {value:0.001}, uDim:{value:1}},
    vertexShader:`#include <common>
    #include <logdepthbuf_pars_vertex>
    attribute float aL; attribute float aR; uniform float uPx; varying float vL; varying float vW; varying vec3 vN; varying vec3 vE;
    void main(){ vec4 c=modelViewMatrix*vec4(position,1.0); float r=max(aR*1.25,uPx*-c.z); vW=r;
      vec4 mv=modelViewMatrix*vec4(position+normal*(r-aR),1.0); vL=aL; vN=normalMatrix*normal; vE=-mv.xyz; gl_Position=projectionMatrix*mv;
      #include <logdepthbuf_vertex>
    }`,
    fragmentShader:`#include <common>
    #include <logdepthbuf_pars_fragment>
    uniform float uTime; uniform vec3 uCol; uniform float uDim; varying float vL; varying float vW; varying vec3 vN; varying vec3 vE;
    void main(){
      #include <logdepthbuf_fragment>
      float sp=clamp(vW*150.0,0.35,3.2), q=exp2(floor(log2(sp)*2.0+0.5)*0.5), x=fract(vL/q-uTime*0.55), p=pow(x,7.0)+0.8*pow(x,40.0), f=pow(abs(dot(normalize(vN),normalize(vE))),1.4);
      gl_FragColor=vec4(uCol*(0.16+3.4*p)*f*uDim,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>

    }`});
}
function signalBuild(){
  if(SIG.n===Object.keys(G.cables).length && SIG.list.every(s=>G.cables[s.key]?.mesh===s.src)) return;
  for(const s of SIG.list){ s.m.removeFromParent(); s.m.geometry.dispose(); } SIG.list=[]; SIG.n=Object.keys(G.cables).length;
  for(const c of Object.values(G.cables)){
    if(!c.sm || !c.mesh || !(c.to||c.from)) continue;
    const Sm=c.sm, g=sweepGeo(Sm,c.r,6), n=g.attributes.position.count, rows=Sm.P.length, per=n/rows, L=new Float32Array(n), Rr=new Float32Array(n).fill(c.r);
    let d=0; for(let i=0;i<rows;i++){ if(i) d+=Sm.P[i].distanceTo(Sm.P[i-1]); for(let j=0;j<per;j++) L[i*per+j]=d; }
    g.setAttribute('aL',new THREE.BufferAttribute(L,1)); g.setAttribute('aR',new THREE.BufferAttribute(Rr,1));
    const e=EL[c.el], svc=c.mesh.userData.svc||e.svc, m=new THREE.Mesh(g,signalMat(SIGCOL[svc]?svc:'rtv')); m.renderOrder=3; m.frustumCulled=false; m.userData={signal:true};
    c.mesh.parent.add(m); m.position.copy(c.mesh.position); m.quaternion.copy(c.mesh.quaternion); m.scale.copy(c.mesh.scale); m.updateMatrixWorld(true);
    SIG.list.push({m, src:c.mesh, key:c.key, svc});
  }
}
function setSignal(on){
  S.signal=!!on; if(on && sceneReady) signalBuild();
  GFX.anim=!!on && !S.reduced; if(!on) for(const s of SIG.list) s.m.visible=false;
  GFX.k=0; if(typeof hudSync==='function') hudSync(); invalidate();
}
/* abans de cada fotograma: es veuen els polsos dels cables visibles */
function signalSync(){
  if(!S.signal){ return; }
  signalBuild(); SIG.uPx && (SIG.uPx.value=1.5*2*Math.tan(camera.fov*Math.PI/360)/(VIEW_H||800));
  for(const s of SIG.list){ let o=s.src, v=true; while(o){ if(!o.visible){ v=false; break; } o=o.parent; } s.m.visible=v; }
}
