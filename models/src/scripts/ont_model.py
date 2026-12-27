# ONT (Televes ONU Basic 769507): 143 × 107 × 34 mm. Panell de connexions del plànol CAD07190208 (alimentació, LAN i PON, a 22,5, 71 i
# 118,5 mm de l'esquerra vist per darrere); forma de les fotos de catàleg. Sense logotip.
# Origen a la base, al centre, amb la cara posterior a d = 0. Buits: power, lan i pon (centre de cada boca, al pla del panell).
import sys, os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from comu import *
start('ONT')
mat('fosc','1F2124',0,0.5); mat('ranura','0C0D0E',0,0.7); mat('placa','55585B',0.2,0.4); mat('verd','2BA84A',0,0.5); mat('or','D9B44A',0.6,0.35)
N=10; side=[(66.5+5*math.sin(math.pi*k/N),4+99*k/N) for k in range(N+1)]
out=[(-x,d) for x,d in side]+[(x,d) for x,d in side[::-1]]
bm=bmesh.new(); lv=[]
for z,i in ((1.5,2),(3,0),(22,0),(30,4),(33,10),(34,16)):
    lv.append([bm.verts.new(P((x*(1-i/71.5),53.5+(d-53.5)*(1-i/53.5) if d>30 else d+i*0.12,z))) for x,d in out])
for a,b in zip(lv,lv[1:]):
    for k in range(len(out)): j=(k+1)%len(out); bm.faces.new((a[k],a[j],b[j],b[k]))
bm.faces.new(lv[0]); bm.faces.new(lv[-1]); add(bm,'fosc',30)
for e in (-1,1): box('fosc',e*60.5,e*70,0,8,1.5,29,2,1); box('fosc',e*44,e*55,12,22,0,2); box('fosc',e*44,e*55,86,96,0,2)
for k in range(22):                                   # reixeta de la cara superior, partida per la placa central
    d=16+k*3.6
    if 36<d<72:
        for e in (-1,1): box('ranura',e*20,e*54,d,d+1.5,34,34.15)
    else: box('ranura',-54,54,d,d+1.5,34,34.15)
box('ranura',-18,18,36,72,33.8,34.6,1,1); box('placa',-14.5,14.5,39.5,68.5,34.4,35.2,0.7,1)
for k in range(5): cyl('verd' if k<3 else 'placa',(-20+k*10,99,30.2),(-20+k*10,99.8,31.2),1.5,n=10)
# --- panell posterior
box('ranura',-66,66,3.6,3.9,3,27)
XP=lambda x:71.25-x                                   # el plànol és vist per darrere
cyl('placa',(XP(22.5),3.8,13.5),(XP(22.5),2.4,13.5),4.6,n=20); cyl('ranura',(XP(22.5),2.5,13.5),(XP(22.5),2.2,13.5),3,n=16); cyl('or',(XP(22.5),2.4,13.5),(XP(22.5),1.9,13.5),0.8,n=8)
x=XP(71.2); box('placa',x-8,x+8,2.8,3.8,6.5,20.5); box('ranura',x-6.2,x+6.2,2.5,2.9,8.6,17)
for k in range(8): box('or',x-3.8+k*1.02,x-3.2+k*1.02,2.3,2.6,8.8,11.5)
for e in (-1,1): box('verd',x+e*5.4-1.4,x+e*5.4+1.4,2.4,2.9,17.6,19.4)
x=XP(118.5); box('verd',x-6.8,x+6.8,0.6,3.8,8.4,18); box('ranura',x-4.9,x+4.9,0.3,0.7,9.6,16.8)
for n,q in (('power',22.5),('lan',71.2),('pon',118.5)): empty(n,(XP(q),2.6 if n!='pon' else 0.5,13.2))
finish('ont')
