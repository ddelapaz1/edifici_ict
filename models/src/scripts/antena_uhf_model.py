# Antena UHF de triple bum (Televes DAT BOSS 149921): 1.142 × 560 × 736 mm. Mides generals de la fitxa; posicions preses dels plànols
# CAD02230025 i CAD06190043 (perspectives, no alçats): els angles dels bums i del reflector són aproximats. Sense logotip.
# Origen a l'eix del màstil, a l'alçada del bum; el bum principal passa pel costat del màstil (x = 45). Buit f: connector F.
import sys, os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from comu import *
start('ANTENA_UHF')
mat('metall_alu','D3D6D8',0.6,0.38); mat('gris','A9A7A6',0,0.55); mat('taronja','F39200',0,0.42); mat('galv','B4B2A8',0.6,0.45); mat('metall','C9CCCF',0.6,0.32); mat('fosc','2B2D30',0,0.6)
X=45
bar('metall_alu',(X,-60,0),(X,340,0),20,20); box('fosc',X-9,X+9,-60.6,-60,-9,9)
clamp(X)
# --- ròtula i reflector: dos panells de 6 varetes de 560 mm, plegables, a ±59° del bum
prism('gris',[(62,-78),(88,-88),(118,-60),(128,0),(118,60),(88,88),(62,78),(80,40),(86,0),(80,-40)],X-21,X+21,4)
cyl('gris',(X-25,104,0),(X+25,104,0),17,n=20); cyl('galv',(X-27,104,0),(X+27,104,0),7,n=6)
for s in (-1,1):
    c,q=math.cos(math.radians(59)),math.sin(math.radians(59)); pt=lambda x,u,w=0:(x,40+u*c-w*q,s*(28+u*q+w*c))
    bar('metall_alu',pt(X,20),pt(X,402),16,16,up=(0,1,0))
    for e in (-1,1):
        x=X+e*272; bar('gris',pt(x,0),pt(x,397),9,24,up=(0,c,s*q))
        for u in (3,394): cyl('gris',pt(x-6,u),pt(x+6,u),12,n=14)
    for u in (3,72,140,215,300,394): cyl('metall_alu',pt(X-280,u),pt(X+280,u),4,n=8)
# --- cos taronja amb el dipol i l'amplificador
B=[(290,-34),(284,6),(296,46),(326,72),(362,70),(384,50),(425,46),(478,26),(516,-2),(508,-26),(468,-46),(400,-62),(330,-60)]
prism('taronja',[(p[0],p[1]) for p in smooth([(a,b,0) for a,b in B],4,True)],X-36,X+36,13,3)
for e in (-1,1):
    bar('fosc',(X+e*36.2,400,-44),(X+e*36.2,488,-12),0.8,5); cyl('fosc',(X+e*36,420,12),(X+e*36.6,420,12),5,n=14)
    L=[(X+e*30,296,34),(X+e*62,276,62),(X+e*108,262,70),(X+e*132,262,46),(X+e*112,268,8),(X+e*88,272,-22),(X+e*58,280,-44),(X+e*30,296,-36)]
    tube('taronja',smooth(L,5),7.5,8,flat=0.55); tube('metall_alu',[(a,b+4.5,c) for a,b,c in smooth(L,5)],5,6,flat=0.5)
# --- tres bums amb directors de Ø6 mm; el de dalt és el més llarg
for (d0,z0),(d1,z1),n in (((330,48),(1082,150),7),((400,0),(1000,0),6),((400,-44),(900,-122),5)):
    bar('metall_alu',(X,d0,z0),(X,d1,z1),16,16)
    for k in range(n):
        d=d1-10-118*k; z=z0+(z1-z0)*(d-d0)/(d1-d0); cyl('metall_alu',(X-80,d,z),(X+80,d,z),3.2,n=8)
    t=Vector((d1-d0,z1-z0)).normalized(); bar('gris',(X,d1,z1),(X,d1+5*t.x,z1+5*t.y),18,18)
S=[(694,-112),(706,-122),(744,-122),(756,-108),(752,-60),(745,-46),(752,-20),(756,20),(747,46),(757,70),(756,122),(742,134),(708,134),(696,118),(698,0)]
prism('gris',S,X-20,X+20,5)
for z in (55,-56): cyl('fosc',(X-20.5,728,z),(X+20.5,728,z),5,n=12)
fconn('f',X,338,-58)
finish('antena_uhf')
