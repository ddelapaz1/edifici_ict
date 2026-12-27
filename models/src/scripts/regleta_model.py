# Regleta de telefonia de 10 parells, contactes per desplaçament d'aïllant (Televes 2172): 122,5 × 21 × 40 mm. Forma de la foto del
# suport 2182; s'hi ha tret la tapa transparent per veure els ponts. Sense logotip. Origen al centre de la cara posterior.
import sys, os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from comu import *
start('REGLETA')
mat('taronja','F39200',0,0.45); mat('fosc','26282B',0,0.7); mat('blanc','EEEDE8',0,0.5)
L=122.5; Hh=21
box('taronja',-L/2,L/2,0,33,-Hh/2,Hh/2,0.6,1); box('fosc',-57.4,57.4,33,33.3,-Hh/2+0.8,Hh/2-0.8)
for s in (-1,1):
    for k in range(21): x=-57.25+k*5.725; box('taronja',x-1.75,x+1.75,33,40,s*3.2,s*(Hh/2-0.3))
    for k in range(20): x=-54.39+k*5.725; box('blanc',x-0.25,x+0.25,33.3,38,s*4,s*9)          # contactes
box('taronja',-58,58,33,37,-2.9,2.9)
for k in range(10): text('fosc',str((k+1)%10),-51.5+k*11.45,37.1,0,5.2)
for e in (-1,1): box('taronja',e*57.6,e*L/2,33,40,-Hh/2+0.3,Hh/2-0.3,0.6,1); box('blanc',e*L/2,e*(L/2+4),0,9,-7,7,1,1); box('fosc',e*L/2,e*(L/2+0.3),20,31,-3.5,3.5)
finish('regleta')
