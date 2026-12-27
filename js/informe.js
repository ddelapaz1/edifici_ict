/* =====================================================================
   FITXERS DEL TREBALL: contenidor xifrat .ict i informe PDF
   - .ict: «ICTW», versió, opcions, longitud (4), sal (16), IV (12), 4 bytes reservats i dades en AES-256-GCM. La clau es deriva (PBKDF2) de la
     longitud total del fitxer i de la sal: si se'n canvia, se'n treu o se n'afegeix un sol byte, no es pot obrir.
     Límit: és una web estàtica i el codi és públic. Atura l'edició i la còpia casual, no algú que sàpiga programar.
   - PDF: xifrat estàndard (AES-256, revisió 6). S'obre sense contrasenya i es pot imprimir, però no modificar ni copiar-ne
     el text. A dins hi va el mateix contenidor .ict: el professorat el pot revisar i l'alumne, continuar-lo.
   ===================================================================== */
const IC_MAGIC=[73,67,84,87], IC_HEAD=42, IC_KEY='ICT·Explora l\'edifici·treball·v1';
const cat=(...a)=>{ const o=new Uint8Array(a.reduce((s,x)=>s+x.length,0)); let p=0; for(const x of a){ o.set(x,p); p+=x.length; } return o; }, utf=s=>new TextEncoder().encode(s), rndB=n=>crypto.getRandomValues(new Uint8Array(n));
function needCrypto(){ if(!globalThis.crypto?.subtle) throw new Error('Aquest navegador no permet xifrar fitxers des d\'aquesta adreça. Obre la pàgina des de la web (https).'); }
async function icKey(len,salt){ const k=await crypto.subtle.importKey('raw',utf(`${IC_KEY}|${len}`),'PBKDF2',false,['deriveKey']); return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:120000,hash:'SHA-256'},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt']); }
const pipe=async(b,s)=>new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(s)).arrayBuffer());
async function icPack(w){
  needCrypto(); let d=utf(JSON.stringify(w)), z=0; if(globalThis.CompressionStream) try{ d=await pipe(d,new CompressionStream('deflate')); z=1; }catch(_){}
  const len=IC_HEAD+d.length+16, salt=rndB(16), iv=rndB(12), head=cat(IC_MAGIC,[1,z],[len>>>24,len>>>16&255,len>>>8&255,len&255],salt,iv,[0,0,0,0]);
  return cat(head,new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:head},await icKey(len,salt),d)));
}
/* obre un .ict o un informe PDF (busca el contenidor a dins) */
async function icUnpack(b){
  needCrypto(); const pdf=b[0]===37&&b[1]===80; let at=pdf?-1:0;
  if(pdf) for(let i=b.length-IC_HEAD;i>=0;i--) if(b[i]===73&&b[i+1]===67&&b[i+2]===84&&b[i+3]===87&&b[i+4]===1){ const n=(b[i+6]<<24|b[i+7]<<16|b[i+8]<<8|b[i+9])>>>0; if(i+n<=b.length&&n>IC_HEAD){ at=i; break; } }
  if(at<0||!IC_MAGIC.every((c,i)=>b[at+i]===c)) throw new Error('Aquest fitxer no és un treball d\'aquesta aplicació.');
  const len=(b[at+6]<<24|b[at+7]<<16|b[at+8]<<8|b[at+9])>>>0; if(!pdf&&len!==b.length) throw new Error('El fitxer està incomplet o s\'ha modificat.');
  const c=b.subarray(at,at+len), head=c.slice(0,IC_HEAD); let d;
  try{ d=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:c.slice(26,38),additionalData:head},await icKey(len,c.slice(10,26)),c.slice(IC_HEAD))); }catch(_){ throw new Error('El fitxer s\'ha modificat o està malmès: no es pot obrir.'); }
  if(c[5]) d=await pipe(d,new DecompressionStream('deflate')); return JSON.parse(new TextDecoder().decode(d));
}

/* ---------- PDF ---------- */
const WIN={'€':128,'‚':130,'„':132,'…':133,'‘':145,'’':146,'“':147,'”':148,'•':149,'–':150,'—':151,'™':153}, WSUB={'≥':'>=','≤':'<=','→':'>','−':'-','✓':'','✗':'','Ω':'ohm','⁻':'-','⁵':'5','⁴':'4','ŀ':'l·','Ŀ':'L·','\u00a0':' ','\t':' '};
const winB=s=>{ const o=[]; for(const ch of String(s)){ const t=WSUB[ch]??ch; for(const c of t){ const n=c.codePointAt(0); o.push(WIN[c]??(n<256?n:63)); } } return o; };
const pdfEsc=s=>winB(s).map(c=>c===40||c===41||c===92?'\\'+String.fromCharCode(c):c<32?' ':String.fromCharCode(c)).join('');
const lat=s=>Uint8Array.from(s,c=>c.charCodeAt(0)&255), hex=b=>[...b].map(x=>x.toString(16).padStart(2,'0')).join('');
async function aes(key,iv,d,pad=true){ const k=await crypto.subtle.importKey('raw',key,'AES-CBC',false,['encrypt']), o=new Uint8Array(await crypto.subtle.encrypt({name:'AES-CBC',iv},k,d)); return pad?o:o.slice(0,o.length-16); }
async function h2B(pw,salt,u){                 // ISO 32000-2, algorisme 2.B
  const H=async(n,d)=>new Uint8Array(await crypto.subtle.digest('SHA-'+n,d)); let K=await H(256,cat(pw,salt,u)), e=null;
  for(let i=0;i<64||e[e.length-1]>i-32;i++){ const b=cat(pw,K,u), r=new Uint8Array(b.length*64); for(let j=0;j<64;j++) r.set(b,j*b.length); e=await aes(K.slice(0,16),K.slice(16,32),r,false); let m=0; for(let j=0;j<16;j++) m+=e[j]; K=await H([256,384,512][m%3],e); }
  return K.slice(0,32);
}
class PdfDoc{
  constructor(){ this.pages=[]; this.imgs=[]; this.cx=document.createElement('canvas').getContext('2d'); this.M=46; this.add(); }
  add(){ this.pages.push([]); this.y=790; }
  need(h){ if(this.y-h<56) this.add(); }
  w(s,sz,b){ this.cx.font=`${b?'bold ':''}${sz}px Helvetica, Arial, sans-serif`; return this.cx.measureText(s).width; }
  raw(s){ this.pages[this.pages.length-1].push(s); }
  t(s,x,y,sz=10,o={}){ if(o.r) x-=this.w(s,sz,o.b); this.raw(`BT /${o.b?'B':'F'} ${sz} Tf ${o.c||'0.1 0.16 0.2'} rg ${x.toFixed(1)} ${y.toFixed(1)} Td (${pdfEsc(s)}) Tj ET`); }
  box(x,y,w,h,c){ this.raw(`${c} rg ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`); }
  wrap(s,sz,w,b){ const L=[]; for(const par of String(s).split('\n')){ let l=''; for(let k of par.split(' ')){ while(this.w(k,sz,b)>w){ let n=k.length; while(this.w(k.slice(0,n),sz,b)>w) n--; if(l){ L.push(l); l=''; } L.push(k.slice(0,n)); k=k.slice(n); } const q=l?l+' '+k:k; if(this.w(q,sz,b)>w){ L.push(l); l=k; } else l=q; } L.push(l); } return L; }
  p(s,sz=10,o={}){ const x=o.x||this.M, w=o.w||595-this.M-x; for(const l of this.wrap(s,sz,w,o.b)){ this.need(sz*1.35); this.y-=sz*1.35; this.t(l,x,this.y,sz,o); } }
  h(s){ this.need(60); this.y-=30; this.t(s,this.M,this.y,14,{b:1,c:'0.05 0.32 0.4'}); this.y-=7; this.box(this.M,this.y,595-2*this.M,1,'0.96 0.77 0.09'); this.y-=4; }
  img(url,w,x,y){ const b=Uint8Array.from(atob(url.split(',')[1]),c=>c.charCodeAt(0)); let i=2,W=800,H=500; while(i<b.length){ if(b[i]!==255){ i++; continue; } const m=b[i+1]; if(m>=0xC0&&m<=0xC2){ H=b[i+5]<<8|b[i+6]; W=b[i+7]<<8|b[i+8]; break; } i+=2+(b[i+2]<<8|b[i+3]); } const n=this.imgs.push({b,W,H}), h=w*H/W; this.raw(`q ${w.toFixed(1)} 0 0 ${h.toFixed(1)} ${x.toFixed(1)} ${(y-h).toFixed(1)} cm /I${n} Do Q`); return h; }
  async bytes(title,pack){
    needCrypto(); const fk=rndB(32), o=[], enc=async d=>{ const iv=rndB(16); return cat(iv,await aes(fk,iv,d)); }, str=async s=>`<${hex(await enc(lat(pdfEsc(s).replace(/\\(.)/g,'$1'))))}>`, Z=new Uint8Array(16), none=new Uint8Array(0);
    /* diccionari de xifratge: contrasenya d'usuari buida i de propietari a l'atzar */
    const us=rndB(16), U=cat(await h2B(none,us.slice(0,8),none),us), UE=await aes(await h2B(none,us.slice(8),none),Z,fk,false), op=utf(hex(rndB(16))), os=rndB(16), O=cat(await h2B(op,os.slice(0,8),U),os), OE=await aes(await h2B(op,os.slice(8),U),Z,fk,false);
    const P=-1340, pb=new Uint8Array(16); new DataView(pb.buffer).setInt32(0,P,true); pb.set([255,255,255,255,84,97,100,98],4); pb.set(rndB(4),12); const perms=await aes(fk,Z,pb,false);
    const np=this.pages.length, ni=this.imgs.length, obj=(n,...d)=>{ o[n]=cat(...d.map(x=>typeof x==='string'?lat(x):x)); }, I0=7, P0=I0+ni, last=P0+np*2;
    const stream=async(n,dict,d)=>{ const e=await enc(d); obj(n,`<<${dict}/Length ${e.length}>>\nstream\n`,e,'\nendstream'); };
    obj(1,'<</Type/Catalog/Pages 2 0 R/Lang ',await str('ca'),'>>'); obj(2,`<</Type/Pages/Count ${np}/Kids[${this.pages.map((_,i)=>`${P0+i*2} 0 R`).join(' ')}]>>`);
    obj(3,'<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>'); obj(4,'<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>');
    obj(5,'<</Title ',await str(title),'/Producer ',await str('ICT Explora'),'>>');
    obj(6,`<</Filter/Standard/V 5/R 6/Length 256/P ${P}/EncryptMetadata true/CF<</StdCF<</Type/CryptFilter/CFM/AESV3/AuthEvent/DocOpen/Length 32>>>>/StmF/StdCF/StrF/StdCF/U<${hex(U)}>/UE<${hex(UE)}>/O<${hex(O)}>/OE<${hex(OE)}>/Perms<${hex(perms)}>>>`);
    for(let i=0;i<ni;i++){ const m=this.imgs[i]; await stream(I0+i,`/Type/XObject/Subtype/Image/Width ${m.W}/Height ${m.H}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode`,m.b); }
    const res=`<</Font<</F 3 0 R/B 4 0 R>>${ni?`/XObject<<${this.imgs.map((_,i)=>`/I${i+1} ${I0+i} 0 R`).join('')}>>`:''}>>`;
    for(let i=0;i<np;i++){ obj(P0+i*2,`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources${res}/Contents ${P0+i*2+1} 0 R>>`); await stream(P0+i*2+1,'',lat(this.pages[i].join('\n'))); }
    obj(last,`<</Type/ICTWork/Filter/Crypt/DecodeParms<</Type/CryptFilterDecodeParms/Name/Identity>>/Length ${pack.length}>>\nstream\n`,pack,'\nendstream');
    const out=[cat(lat('%PDF-1.7\n%'),[226,227,207,211,10])], pos=[]; let at=out[0].length; const push=b=>{ out.push(b); at+=b.length; };
    for(let n=1;n<o.length;n++){ pos[n]=at; push(cat(lat(`${n} 0 obj\n`),o[n],lat('\nendobj\n'))); }
    const id=hex(rndB(16)), x=at; push(lat(`xref\n0 ${o.length}\n0000000000 65535 f \n${pos.slice(1).map(p=>String(p).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<</Size ${o.length}/Root 1 0 R/Info 5 0 R/Encrypt 6 0 R/ID[<${id}><${id}>]>>\nstartxref\n${x}\n%%EOF\n`)); return cat(...out);
  }
}
const ansText=(a,r)=>!r||r.ans===null?'Sense resposta':a.type==='pick'?(EL[r.ans]?.name||r.ans):a.type==='num'?`${r.ans} ${a.unit}`:String(r.ans);
async function reportPDF(w,list,pack){
  const D=new PdfDoc(), M=D.M, R=595-M, m=workMark(w.res,list), code=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',pack))).slice(0,16).toUpperCase().replace(/(.{4})(?=.)/g,'$1-');
  D.box(0,772,595,70,'0.07 0.19 0.23'); D.box(0,769,595,3,'0.96 0.77 0.09'); D.t(w.task?.t||'Activitats d\'ICT',M,812,19,{b:1,c:'1 1 1'}); D.t('Infraestructura comuna de telecomunicacions · informe del treball',M,793,10.5,{c:'0.75 0.85 0.88'}); D.y=756;
  const edi=w.model==='cases'?'Conjunt de cases adossades amb RITU':`Edifici de ${CONF.nf} plantes i ${CONF.nh} ${CONF.nh===1?'habitatge':'habitatges'} per planta, fibra en ${CONF.star?'estrella':'arbre-branca'}`, ses=w.log.filter(e=>e[1]==='repren').length+1;
  for(const [a,b] of [['Alumne/a',w.name],['Grup',w.group],['Model',edi],['Inici',dt(w.created)],['Lliurament',dt(Date.now())],['Temps efectiu',`${mins(w.active)} en ${ses} ${ses===1?'sessió':'sessions'}`]]){ D.t(a,M,D.y-16,10,{c:'0.4 0.48 0.52'}); for(const l of D.wrap(b,10.5,R-M-92-134,1)){ D.y-=16; D.t(l,M+92,D.y,10.5,{b:1}); } }
  D.box(R-118,668,118,66,'0.93 0.96 0.97'); D.t('Nota automàtica',R-109,716,9.5,{c:'0.4 0.48 0.52'}); D.t(nf1(m.mark,2),R-109,688,25,{b:1}); D.t(`${nf1(m.pts,2)} / ${m.of} punts`,R-109,675,9,{c:'0.4 0.48 0.52'});
  D.h('Activitats'); D.p('Cada error resta un 25 % del valor. Les activitats de redacció les valora el professorat.',9,{c:'0.4 0.48 0.52'});
  list.forEach((a,i)=>{ const r=w.res[a.id], s=a.type==='text'?(r?.ok?'per valorar':'—'):r?.tries?nf1(qScore(a,r),2):'—', q=D.wrap(`${i+1}. ${a.q}`,10,R-M-70,1), an=D.wrap(ansText(a,r),10,R-M-84); D.need(Math.min(560,(q.length+an.length)*13.5+16)); D.y-=8; const c=!r?.tries?'0.55 0.6 0.63':a.type==='text'?'0.1 0.35 0.5':r.ok?'0.05 0.45 0.25':'0.7 0.15 0.1';
    q.forEach((l,k)=>{ D.need(13.5); D.y-=13.5; D.t(l,M,D.y,10,{b:1}); if(!k) D.t(s,R,D.y,10.5,{b:1,r:1,c}); }); an.forEach(l=>{ D.need(13.5); D.y-=13.5; D.t(l,M+14,D.y,10,{c}); }); if(r?.tries>1&&a.type!=='text'){ D.need(12); D.y-=12; D.t(`${r.tries} intents`,M+14,D.y,8.5,{c:'0.4 0.48 0.52'}); } });
  if(w.meas.length){ D.h('Mesures'); const X=[M,M+250,M+330,M+385,M+430,R], row=(c,o)=>{ D.need(16); D.y-=15; c.forEach((t,i)=>D.t(String(t),X[i],D.y,9,{...o,r:i>4})); }; row(['Punt','Senyal','dBµV','C/N','MER','Norma'],{b:1,c:'0.4 0.48 0.52'});
    for(const x of w.meas) row([D.wrap(ptName(x.pt),9,244)[0],x.band==='fo'?'Fibra 1.550 nm':BANDS[x.band].ch[x.ch].t,x.band==='fo'?`${nf1(x.wl[2],2)} dB`:nf1(x.level),x.band==='fo'?'':nf1(x.cn),x.mer==null?'':nf1(x.mer),x.ok===null?'punt intermedi':x.ok?'compleix':'no compleix']); }
  if(w.caps.length){ D.h('Captures'); for(const c of w.caps){ const wi=360; D.need(270); D.y-=8; D.y-=D.img(c.img,wi,M,D.y); D.y-=13; D.t(`${dt(c.t)}${c.el&&EL[c.el]?' · '+EL[c.el].name:''}`,M,D.y,9,{c:'0.4 0.48 0.52'}); } }
  D.h('Verificació'); D.p(`Codi del document: ${code}`,10,{b:1}); D.p('Aquest PDF inclou, xifrat, el registre complet del procés. Es comprova des de «Professor > Lliuraments» a la mateixa aplicació. Si s\'imprimeix i es torna a desar com a PDF, el registre es perd.',9,{c:'0.4 0.48 0.52'});
  D.pages.forEach((p,i)=>{ const k=D.pages; D.pages=[p]; D.t(`${w.name} · ${w.group}`,M,30,8.5,{c:'0.45 0.52 0.56'}); D.t(`${i+1} / ${k.length}`,R,30,8.5,{r:1,c:'0.45 0.52 0.56'}); D.pages=k; });
  return D.bytes(`ICT - ${w.name}`,pack);
}
