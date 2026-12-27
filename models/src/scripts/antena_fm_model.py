# Antena d'FM omnidireccional (Televes 1201): dipol plegat i corbat en anella de Ø500 mm. Fitxa: 665 × 500 × 90 mm; formes dels
# plànols CAD02230016 i CAD07180001. Sense logotip. Origen a l'eix del màstil; braç al costat (x = 45). Buit f: connector F.
import sys, os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from comu import *
start('ANTENA_FM')
mat('metall_alu','D3D6D8',0.6,0.38); mat('taronja','F39200',0,0.42); mat('galv','B4B2A8',0.6,0.45); mat('metall','C9CCCF',0.6,0.32); mat('fosc','2B2D30',0,0.6)
X=45; R=245; C=355; r=5; h=32; g=math.radians(9)
bar('metall_alu',(X,-60,0),(X,150,0),20,20); box('fosc',X-10,X+10,-62,-60,-10,10); clamp(X)
ring=lambda a0,a1,z,n:[(X+R*math.sin(a),C-R*math.cos(a),z) for a in (a0+(a1-a0)*k/n for k in range(n+1))]     # 0 = costat del màstil
end=lambda s:[(X+s*(R+0)*math.sin(math.pi-g+0.13*math.sin(t*math.pi/10)),C-R*math.cos(math.pi-g+0.13*math.sin(t*math.pi/10)),h*math.cos(t*math.pi/10)) for t in range(1,10)]
q=math.pi-g; lo=math.radians(8)
tube('metall_alu',ring(-lo,-q,-h,26)[::1]+end(-1)[::-1]+ring(-q,q,h,56)+end(1)+ring(q,lo,-h,26),r,10)
prism('taronja',[(84,9),(84,24),(96,30),(124,30),(136,22),(140,9)],X-52,X+52,3)
for e in (-1,1): cyl('galv',(X+e*38,110,36),(X+e*38,110,42),6.5,n=6)
box('taronja',X-48,X+48,88,172,-46,-10,9,3); box('taronja',X-30,X+30,150,196,-38,-14,7,3)
for e in (-1,1): cyl('taronja',(X+e*30,108,-32),(X+e*52,113,-32),9,n=14)
fconn('f',X,104,-44)
finish('antena_fm')
