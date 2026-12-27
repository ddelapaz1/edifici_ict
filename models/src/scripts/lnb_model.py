# LNB universal de dues sortides (Televes 747802): 138 × 114 mm (perfil, CAD07180376) i Ø62 mm de botzina. Sense logotip.
# Origen al centre de la boca de la botzina, que mira cap endavant; sortides F cap avall. Buits f1 i f2.
import sys, os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from comu import *
start('LNB')
mat('taronja','F39200',0,0.42); mat('blanc','F4F5F5',0,0.4); mat('metall','C9CCCF',0.6,0.32)
revolve('blanc',[(0,26),(1.2,28.5),(6,30),(16.5,30.8)],(0,0,0),(0,-1,0),36)
revolve('taronja',[(16.5,30.8),(20,30.2),(25,27),(28.5,22),(29.5,20),(62,20)],(0,0,0),(0,-1,0),36)
pr=[(-60,25.5),(-63,28),(-95,29.5),(-128,27),(-135,24),(-138.5,16),(-138.5,6),(-133,-68),(-60,-68)]
prism('taronja',pr,-22,22,6,3); box('taronja',-23,23,-137,-57,-69,-66,1,1)
for e in (-1,1):
    prism('taronja',[(-68,8),(-130,6),(-126,-58),(-68,-58)],e*21.4,e*23,1,1)
for n,d in (('f1',-76),('f2',-103.5)): fconn(n,0,d,-69,L=14.5)
finish('lnb')
