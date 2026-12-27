# Registre secundari compacte de fibra (Televes 231301), usat com a caixa de segregació: 153 × 214 × 67 mm (plànol CAD07180148 i fitxa), 265 mm
# amb els cons i els premsaestopes. Sense logotip. Origen al centre de la cara posterior. Buits con_dalt i con_baix (puntes dels cons).
# Base i porta són peces buides i separades: els materials de la porta comencen per «porta» i la web els col·loca en una frontissa
# a x = −76,5, d = 31. L'interior (torretes de fixació, brides i pestell) segueix les fotos del fabricant; la safata i les fibres les fa la web.
import sys, os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from comu import *
start('CAIXA_FO')
mat('crema','EFEDE3',0,0.45); mat('con','DAD9D2',0,0.6); mat('fosc','2B2D30',0,0.6); mat('metall','C4C8CB',0.6,0.35)
mat('porta','EFEDE3',0,0.45); mat('porta_con','DAD9D2',0,0.6); mat('porta_fosc','2B2D30',0,0.6); mat('porta_metall','C4C8CB',0.6,0.35); mat('porta_groc','F2C200',0,0.5)
w,h=76.5,107
# base
shell('crema',-w,w,0,30.5,-h,h,2.5,False,4)
for z in (-70,68): box('crema',-w-9,-w+1,12,26,z-20,z+20,2,1)
for s in (-1,1):
    for k in range(6): r=18-k*2.4; cyl('con',(-30.5,33,s*(h+k*2.2)),(-30.5,33,s*(h+(k+1)*2.2)),r,r-0.8,n=24)
    box('con',-51,-10,3,29,s*(h-2.6),s*(h-5),0.6,1)
    empty('con_dalt' if s>0 else 'con_baix',(-30.5,33,s*(h+13)))
for x in (20,52): cyl('crema',(x,33,-h+1),(x,33,-h-4),14,n=6); cyl('crema',(x,33,-h-4),(x,33,-h-21),13,12,n=12); cyl('fosc',(x,33,-h-21),(x,33,-h-21.3),6,n=16); cyl('crema',(x,17,-h+2),(x,17,-h+8),12,n=6)
for x,z in [(a,b*c) for a in (-6,14,34) for b in (-1,1) for c in (66,86)]+[(-66,0),(-54,0),(-66,58),(-66,-58),(66,82),(66,-76)]:
    cyl('crema',(x,2,z),(x,9,z),4,3.6,n=14); box('fosc',x-1.4,x+1.4,8.6,9.2,z-1.4,z+1.4)
for x,z in ((-54,57),(-54,-57),(28,90)):          # brides de cable amb cargol
    box('con',x-8,x+8,2,9,z-5,z+5,1,1); cyl('metall',(x+4,9,z),(x+4,10.4,z),2.6,n=14); box('con',x-7,x-3,9,16,z-4,z+4,0.6,1)
box('con',60,72,2,24,-12,12,1.5,1)                # pestell on tanca el pany
for z in (-9,9): cyl('metall',(66,24,z),(66,25,z),2.4,n=14)
# porta
shell('porta',-w,w,31,66,-h,h,2.5,True,7,3)
box('porta_con',8,w-6,65.5,67,-11,22,1,1)
revolve('porta_fosc',[(0,13),(1.6,13),(2.4,11)],(48,66.6,5.5),(0,1,0),26); revolve('porta_metall',[(0,9.5),(3,9.5),(3.4,9)],(48,67,5.5),(0,1,0),24); box('porta_fosc',47,49,70,70.6,1,10)
cyl('porta_metall',(48,64,5.5),(48,50,5.5),8,n=20); cyl('porta_metall',(48,60,5.5),(48,57,5.5),12,n=6); box('porta_metall',44,66,49,51,1.5,9.5,0.5,1)   # cos del pany i llengüeta
prism('porta_fosc',[(38,76),(60,76),(49,95)],66,66.3,plane='xz'); prism('porta_groc',[(40,77.2),(58,77.2),(49,92.6)],66,66.6,plane='xz'); cyl('porta_fosc',(49,66.4,82),(49,66.8,82),2.4,n=12)
finish('caixa_fo')
