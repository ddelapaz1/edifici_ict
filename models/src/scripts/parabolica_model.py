# Parabòlica offset d'alumini (Televes ISD 830, 793102): reflector de 747 × 833 mm. Plànols CAD02230037 i CAD07190454. Sense logotip.
# El reflector és un paraboloide real: projecció circular de Ø747 mm sobre el feix → angle d'offset arccos(747/833) = 26,3°; amb la vora
# inferior a 25 mm de l'eix, f = (2·25 + 747)/(4·tan 26,3°) = 403 mm. Muntat a la inclinació de la pàgina: feix a 40° d'elevació.
# Origen a l'eix del pal vertical (Ø42 mm), a l'alçada del centre del reflector. Buits: centre, focus (boca de l'LNB) i brac.
import sys, os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from comu import *
start('PARABOLICA')
mat('plat','ECEEEE',0.0,0.38); mat('metall_alu','C9CDD0',0.6,0.4); mat('fosc','232528',0,0.55); mat('galv','B7BCC0',0.6,0.42)
EL=math.radians(40); A=373.5; h0=25; O=math.acos(747/833); F=(2*h0+747)/(4*math.tan(O)); C0=132
hc=h0+A; zc=hc*hc/(4*F); ce,se=math.cos(EL),math.sin(EL)
def W(x,h,z):                       # del sistema del paraboloide (h amunt, z segons el feix) a (x, d, z), amb el centre a d = C0
    u,v=h-hc,z-zc; return (x, C0+v*ce-u*se, u*ce+v*se)
para=lambda x,h:(x*x+h*h)/(4*F)
n,m=72,12
bm=bmesh.new(); R=[[bm.verts.new(P(W(0,hc,zc)))]]
for j in range(1,m+1):
    q=A*j/m; R.append([bm.verts.new(P(W(q*math.cos(a),hc+q*math.sin(a),para(q*math.cos(a),hc+q*math.sin(a))))) for a in (2*math.pi*k/n for k in range(n))])
rim=[]
for k in range(n):                  # vora doblegada enrere, 16 mm
    a=2*math.pi*k/n; q=A+4; x,h=q*math.cos(a),hc+q*math.sin(a); rim.append(bm.verts.new(P(W(x,h+16*math.sin(O),para(x,h)-16*math.cos(O)))))
for k in range(n): bm.faces.new((R[0][0],R[1][k],R[1][(k+1)%n]))
for a,b in list(zip(R[1:],R[2:]))+[(R[-1],rim)]:
    for k in range(n): bm.faces.new((a[k],b[k],b[(k+1)%n],a[(k+1)%n]))
add(bm,'plat',30)
surf=lambda x,u,off=0:(lambda p,nv:(p[0]+nv[0]*off,p[1]+nv[1]*off,p[2]+nv[2]*off))(W(x,hc+u,para(x,hc+u)),(0,math.cos(EL-O),math.sin(EL-O)))
# --- cargols (4) i suport posterior negre
for x,u in ((-68,-45),(68,-45),(-68,-262),(68,-262)): cyl('galv',surf(x,u,-30),surf(x,u,4),7,n=6); cyl('fosc',surf(x,u,0),surf(x,u,1.2),11,n=14)
# els muntants queden 27 mm darrere del plat: la corda té una fletxa d'uns 12 mm
for e in (-1,1):
    a,b=surf(e*68,-20,-27),surf(e*68,-285,-27); L=[(a[1],a[2]),(b[1],b[2]),(b[1]-14,b[2]),(62,-150),(38,-160),(34,-70),(70,-52)]
    prism('fosc',L,e*46-3,e*46+3)
    bar('fosc',(e*57,a[1]-2,a[2]),(e*57,b[1]-2,b[2]),26,5,up=(0,1,0))
    for d,z in ((52,-82),(54,-136)): cyl('fosc',(e*42,d,z),(e*66,d,z),12,n=16); bar('fosc',(e*68,d-18,z-12),(e*68,d+18,z+12),6,10); cyl('galv',(e*40,d,z),(e*72,d,z),4,n=8)
# --- brida galvanitzada al pal
box('galv',-43,43,23,27,-150,-66); box('galv',-43,43,-27,-23,-150,-66)
for e in (-1,1): box('galv',e*43,e*40,27,66,-150,-66)
for e in (-1,1):
    for z in (-134,-82): cyl('galv',(e*33,-40,z),(e*33,34,z),4,n=8); cyl('galv',(e*33,-34,z),(e*33,-27,z),7.5,n=6)
# --- braç quadrat i suport de l'LNB (coll de Ø40 mm)
f=W(0,0,F); c=W(0,hc,zc); ax=(Vector(f)-Vector(c)).normalized(); dn=Vector((0,0,-1)); dn=(dn-ax*dn.dot(ax)).normalized(); f=Vector(f)
nk=f+ax*43; e1=nk+dn*62; s0=Vector(surf(0,-300,-10))
bar('metall_alu',tuple(s0),tuple(e1),25,25); bar('fosc',tuple(e1-(e1-s0).normalized()*34),tuple(e1+(e1-s0).normalized()*20),32,32,bv=3)
bar('fosc',tuple(e1),tuple(nk+dn*24),24,24,up=(1,0,0))
K=24; bm=bmesh.new(); sd=ax.cross(dn); RR=[]
for s,r in ((-13,20.4),(13,20.4),(13,27),(-13,27)): RR.append([bm.verts.new(P(nk+ax*s+(dn*math.cos(2*math.pi*k/K)+sd*math.sin(2*math.pi*k/K))*r)) for k in range(K)])
for i in range(4):
    for k in range(K): bm.faces.new((RR[i][k],RR[i][(k+1)%K],RR[(i+1)%4][(k+1)%K],RR[(i+1)%4][k]))
add(bm,'fosc',40)
for e in (-1,1): box('fosc',e*26,e*36,nk.y-11,nk.y+11,nk.z-6,nk.z+6,1,1); cyl('galv',(e*31,nk.y,nk.z-10),(e*31,nk.y,nk.z+10),3,n=8)
for k,v in (('centre',c),('focus',f),('brac0',s0),('brac1',e1)): empty(k,tuple(v))
print('f',round(F,1),'offset',round(math.degrees(O),1),'centre',[round(v) for v in c],'focus',[round(v) for v in f],'brac',[round(v) for v in s0],[round(v) for v in e1])
finish('parabolica')
