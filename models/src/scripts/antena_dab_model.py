# Antena DAB (banda III) de 3 elements (Televes 1050) sobre el plànol CAD02230015: bum de 560 mm, reflector de 840 mm, dipol plegat de
# 690 mm i director de 590 mm. Sense logotip. Origen a l'eix del màstil; bum al costat (x = 45). Elements verticals. Buit f: connector F.
import sys, os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from comu import *
start('ANTENA_DAB')
mat('metall_alu','D3D6D8',0.6,0.38); mat('taronja','F39200',0,0.42); mat('galv','B4B2A8',0.6,0.45); mat('metall','C9CCCF',0.6,0.32); mat('fosc','2B2D30',0,0.6)
X=45; R=4
bar('metall_alu',(X,-60,0),(X,495,0),20,20); box('fosc',X-10,X+10,-62,-60,-10,10); box('taronja',X-11,X+11,488,500,-11,11,1)
clamp(X)
for d,h in ((67,420),(457,295)):
    cyl('metall_alu',(X+14,d,-h),(X+14,d,h),R,n=10); box('fosc',X+9,X+21,d-9,d+9,-16,16,2,1); cyl('galv',(X-14,d+0,0),(X-10,d,0),5,n=6)
d=300; a=9; H=345; arc=[(X+14,d-a*math.cos(t*math.pi/8),H-a+a*math.sin(t*math.pi/8)) for t in range(9)]
for s in (-1,1): tube('metall_alu',[(X+14,d-a,s*30)]+[(x,y,s*z) for x,y,z in arc]+[(X+14,d+a,s*30)],R,10)
revolve('taronja',[(0,33),(3,38),(26,38),(32,33)],(X-4,d,0),(1,0,0),36)
box('taronja',X+4,X+26,d-14,d+14,-54,54,3); box('taronja',X-13,X+13,d-62,d-30,-13,13,3)
box('fosc',X+28,X+28.4,d-15,d-3,-26,26); box('fosc',X+28,X+28.4,d+3,d+22,-26,26)
fconn('f',X+12,d-22,-34)
finish('antena_dab')
