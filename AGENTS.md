# Guía para agentes de IA — ICT · Explora l'edifici

Simulador 3D didáctico de la **ICT** (infraestructura común de telecomunicaciones, RD 346/2011). Tiene dos modelos con
la misma interfaz, que se eligen con el selector «Edifici / Cases adossades» de la cabecera:

- **Edificio** plurifamiliar (`index.html`): RITI en planta baja y RITS en la cubierta. Las plantas, las viviendas por planta y la
  topología de la fibra se eligen al empezar (ver «Edificio configurable»).
- **Casas adosadas** (`cases.html`): cuatro casas con aparcamiento subterráneo comunitario y un **RITU** (ver
  «Modelo de casas adosadas»).

Página web estática publicada con GitHub Pages en <https://ddelapaz1.github.io/edifici_ict/>.

## Estructura

| Archivo | Contenido | ¿Se edita? |
|---|---|---|
| `index.html` | Página del edificio: marcado de la interfaz y carga de los scripts | **Sí** |
| `cases.html` | Página de las casas adosadas (mismo marcado, con `data-model="cases"` y sus vistas) | **Sí** |
| `css/ict.css` | Estilos de la interfaz (compartidos) | **Sí** |
| `js/dades.js` | Datos: `UNITS`, `SERVICES`, `TRAMS`, `TECHS`, registro `EL`, `CONCEPTS`, `SIMPLIFICATIONS` | **Sí** |
| `js/app.js` | Aplicación: geometría, interfaz, visibilidad, selección, etiquetas y arranque (`init()`) | **Sí** |
| `js/coaxial.js` | Red interior de usuario de todos los servicios: rutas empotradas, registros de paso, tabiques (`ENVANS`), trasdosado del RTR (`XTR`) y comprobador | **Sí** |
| `js/interiors.js` | Tapas practicables e interior de PAU de fibra, cajas de segregación, roseta de pares y BAT (`lidBox()`) | **Sí** |
| `js/locals.js` | Locales de la planta baja del edificio (solo `index.html`): `SHOPS` (horno, informática, farmacia, peluquería, comestibles) y `buildOffice()` | **Sí** |
| `js/flight.js` | Vol lliure: cámara, límites, teclado, ratón, mando y punto de mira | **Sí** |
| `js/passeig.js` | Passeig a peu en primera persona (los dos modelos): colisiones, escaleras, balanceo, ruta de la ICT; `FLIGHT.walk`, `WALK_SITE` | **Sí** |
| `js/ascensor.js` | Ascensor (solo `index.html`): cabina, botoneras, llamada desde el rellano, puertas y movimiento (`liftTick()`) | **Sí** |
| `js/llums.js` | Iluminación de las viviendas: tabla de estancias (`llumsTable`), puntos de luz, interruptores y conmutadores; el sombreador sale de la misma tabla | **Sí** |
| `js/grafics.js` | Motor gráfico: niveles de calidad, sombreadores, cielo y sol, sombras, posprocesado (AO, resplandor, mapa de tonos) y señal animada | **Sí** |
| `js/entorn.js` | Entorno: terreno, árboles, bosque, hierba, farolas y cuadrícula de estudio del modo «Només ICT» | **Sí** |
| `js/hud.js` | Interfaz flotante: barra de modos, selector de plantas, señal, hora del día, pantalla de carga; `hudSync()` | **Sí** |
| `js/mesura.js` | Medidor de campo virtual: modelo de señal (`mesPath()`, `mesRead()`, `mesFO()`), puntos (`mesPoints()`) y pantalla (`meterDraw()`) | **Sí** |
| `js/banc.js` | Banco de actividades: `bancBuild(semilla)` | **Sí** |
| `js/activitats.js` | Modo «Comprova què has après» (`Q`) y trabajo del alumno (`WORK`): registro de pasos, puntuación, guardar y continuar | **Sí** |
| `js/informe.js` | Contenedor cifrado `.ict` (`icPack()`, `icUnpack()`) e informe PDF (`PdfDoc`, `reportPDF()`), sin librerías | **Sí** |
| `js/professor.js` | Modo profesor: nombres ocultos, escenas, tareas por enlace (`?feina=`) y revisión de entregas (`revCheck()`) | **Sí** |
| `css/eines.css` | Estilos de las cinco piezas anteriores | **Sí** |
| `js/config.js` | Ventana «Configura l'edifici» (solo `index.html`), selectores de plantas y viviendas, y arranque `confStart()` | **Sí** |
| `fonts/` | Tipografía Barlow (OFL) en woff2 | **No** |
| `js/dades-cases.js` | Datos del modelo de casas (solo `cases.html`): casas, registros secundarios, textos del RITU | **Sí** |
| `js/cases.js` | Construcción del modelo de casas (solo `cases.html`): sustituye `buildArchitecture`, `buildICT`… | **Sí** |
| `vendor/three.min.js` | Three.js r160 (UMD, define el global `THREE`) | **No** |
| `vendor/OrbitControls.js` | OrbitControls de Three.js adaptado a script clásico | **No** |
| `models/` | Modelos glTF de los equipos (`*.glb`) y sus fuentes (`src/`: `.blend`, texturas, scripts de Blender). Ver `models/README.md` | Sí (regenerando con los scripts) |
| `.github/workflows/static.yml` | Despliegue a GitHub Pages en cada push a `main` (sube toda la carpeta) | Solo si hace falta |

No hay *build*, ni npm, ni módulos ES: los `<script>` son clásicos y comparten el ámbito global.
Cualquier archivo nuevo que necesite la web debe ir dentro del repositorio y referenciarse con **ruta relativa**
(nada de CDN), para que funcione igual en local y en GitHub Pages.

Los scripts se cargan en este orden: `vendor/*`, `js/dades.js`, `js/llums.js`, `js/grafics.js`, `js/entorn.js`, (`js/dades-cases.js`), `js/app.js`, `js/coaxial.js`, `js/interiors.js`, (`js/locals.js`), (`js/ascensor.js`), `js/flight.js`, `js/passeig.js`,
(`js/cases.js` o `js/config.js`), `js/hud.js`, `js/mesura.js`, `js/banc.js`, `js/activitats.js`, `js/informe.js`, `js/professor.js` y, al final, `init()` en las casas o `confStart()` en el edificio (inline en la página). Los cambios en `js/app.js` y `js/dades.js` afectan a los dos
modelos: compruébalos en las dos páginas.

1. **Datos** (`js/dades.js`): `UNITS`, `SERVICES`, `TRAMS`, `TECHS` y el registro `EL` de elementos, creados con
   `def({...})`, `RD(...)` (elementos del RITS) y `RE(...)`. Cada elemento tiene `id`, `fam`, `layer`, `svc`, `floor`,
   `parent` y los textos de la ficha (`name`, `what`, `purpose`, `where`, `connects`, `example`, `confusion`), además
   de `nets`, `canals` y `links`. También `CONCEPTS` y `SIMPLIFICATIONS`. Las actividades están en `js/banc.js`.
2. **Aplicación** (`js/app.js`): geometría, interfaz, visibilidad, selección, etiquetas y arranque (`init()`).

## Cómo se construyen los modelos 3D

La mayor parte es **geometría procedural** de Three.js; los equipos principales son **modelos glTF** (ver más abajo). Cada pieza se crea con funciones auxiliares que la
registran con el `id` de un elemento de `EL`; esto es lo que hace funcionar la selección con clic, el resaltado, la
ficha, las capas y los filtros. **No crees `new THREE.Mesh` sueltos añadidos a la escena**: usa siempre estas
funciones.

Primitivas básicas (material Standard, para elementos esquemáticos):

- `ictMesh(geo, color, elId, o)` — malla genérica registrada al elemento.
- `iBox(elId, w, h, d, x, y, z, color, o)` — caja centrada en (x, y, z).
- `iCyl(elId, r, h, x, y, z, color, axis, o)`, `regBox(...)` (registro con tapa), `tube(...)` (canalización).
  Los tubos entran un pequeño tramo dentro de cada registro o recinto (`DINS` = 2,5 cm; 1–1,8 cm donde el registro es
  poco profundo o los cables giran cerca) y `o.mouth` (0, 1 o 2) dibuja un collar en esas bocas (se fusionan en
  `flushMouths()`). El cable debe salir **recto** por la boca y girar ya fuera del tubo.
- `cable(key, elId, pts, o)` — cable con datos de conexión (`from`, `to`, `via`); el color depende del modo. El diámetro y
  el radio mínimo de curvatura salen de `CBL` según la clave (`CBL_KEY`); no pases `r` salvo casos especiales.
  Los puntos pueden ser `[x,y,z,R]` (radio propio de esa esquina). `inTube(pts, v, R)` da el camino de un tubo
  desplazado `v` con el mismo radio: así el cable no sale del tubo ni en las curvas.

Primitivas «realistas» (material físico; requieren `ritsMats()`, que se ejecuta en `buildRITS()`):

- `rBox(el, x0, x1, y0, y1, z0, z1, color, mat, o)` — caja definida por sus límites.
- `rCyl(el, r, h, pos, dir, color, mat, o)`, `rHex(...)` (prisma hexagonal), `rPlane(el, w, h, pos, normal, tex, o)`.
- `rCable(...)` (RG-6, arcos de 33 mm), `polyR(...)`, `fFemale` / `fMale` / `fLoad` (conectores F), `rj45(...)` (RJ45 macho),
  `rrectGeo(...)` (rectángulo redondeado extruido), `mergeParts(...)` (fusiona geometrías en una sola malla).
- Materiales (`mat`): `'plastic'`, `'zamak'`, `'zamakDark'`, `'nickel'`, `'galv'`, `'steel'`, `'pvc'`, `'rubber'`,
  `'copper'`… (ver `ritsMats()`).
- Textos y serigrafías: `textTex(lines, o)` o `canvasTex(w, h, draw)` pegados con `rPlane`.

Opciones habituales en `o`: `{pick:true}` (seleccionable), `{pick:false}` (decorativo), `{opacity}`, `{cast:true}`
(proyecta sombra), `{lidOf:id}` (tapa practicable), `{led:0xRRGGBB}`.

**Modelos glTF:** ver la sección «Modelos glTF de los equipos».

Si un modelo tiene muchas piezas pequeñas, fusiónalas (`mergeParts`, colores por vértice) para no multiplicar
mallas: el edificio ya tiene unas 6.400.

### Rendimiento: qué no se dibuja

Bloque «RENDIMENT» antes de `loop()` en `js/app.js`:

- **Dibujo a demanda**: `loop()` solo dibuja si la cámara se ha movido, hay una animación (vuelo, puertas y tapas,
  zoom con la rueda) o se ha llamado a `invalidate()`. `applyMaterials()`, `onResize()` y `shadowRefresh()` ya lo
  hacen. En reposo no se solicita otro fotograma. **Si cambias la escena desde otro sitio (un temporizador, una carga
  asíncrona…), llama a `invalidate()`** o no se verá hasta que se mueva la cámara.
- **Oclusión**: lo que cabe entero dentro de un registro (`e.lid`, menos los recintos RITI/RITS, que no son cajas
  cerradas) no se dibuja si la tapa está cerrada y la cámara fuera (`OCC`, `occClosed()`).
- **Detalle**: no se dibujan las mallas con radio en pantalla < `OCC.px` (1 px CSS).
- Las mallas solo se ocultan durante `renderer.render()` (`cullBegin()`/`cullEnd()`): `m.visible` sigue siendo el de
  la aplicación. `scene.matrixWorldAutoUpdate` es `false`: las matrices se actualizan en `cullBegin()`.
- **Vol lliure**: `CFG.flightArea()` da la envolvente del conjunto en metros y `flightBounds()` añade 10 m por los
  lados y por encima de la cubierta. `flightTick()` comparte el bucle del visor y solicita fotogramas al mover la
  cámara. La mira sigue el centro óptico aunque un panel desplace la proyección; clic selecciona y E abre o cierra.

- **Passeig a peu** (`js/passeig.js`): reutiliza entrada, mira y pausa de `js/flight.js`. El cuerpo es un cilindro (radio `WALK_R`) que choca con `COLL`
  (cajas que registran `aBox()` y `aGeo()`; `noColl` las excluye), con los recintos de `walkInit()` y con las puertas de `LEAVES` en su posición real.
  Si añades una puerta con otro prefijo de clave, inclúyelo en `walkInit()`. Una pared hecha con `ictMesh` no choca: añádela a la lista `own`.
  Tras cambiar tabiques, muebles o puertas, comprueba que se sigue llegando a todas las estancias (inundación con `walkMove()`).
  `WALK_SITE` reúne lo que depende del modelo (salida, límites, rampa, colisiones propias, `where()`, `route()`, `way()`): el del edificio está en
  `passeig.js` y `cases.js` lo sustituye. En las casas, a pie se quita el corte del terreno (`S.cut`) y se repone al salir; las puertas de los jardines
  son hojas `tan:` y las balconeras traseras, `jar:`. Al sótano de las casas solo se baja por la rampa.
- **Ascensor** (`js/ascensor.js`): `LIFT` guarda cota, puertas y paradas pendientes (`req`). `liftCall(f)` lo llama; `setLiftFloor()` lo coloca de golpe.
  Hojas con `act`/`isOpen`/`verb` (puertas y botones) delegan la acción en lugar de guardar estado en `S.leaf`.

- **Hojas (`regLeaf`)**, campos opcionales: `needs` (registro que debe estar abierto; si se cierra, la hoja también), `inner` + `shell`
  (mallas que no se dibujan con la hoja cerrada), `shared` + `mate` (mallas que solo se ocultan si también está cerrada la hoja `mate`,
  como los adaptadores SC/APC de las CTO) y `onMove(l)` (geometría que sigue a la hoja, como las fibras flexibles de las CTO).

- **Equipos practicables** (`js/interiors.js`): `lidBox()` crea la hoja `tapa:<id>` de `pau_fo_*`, `cseg_*`, `pau_pt_*` y `bat_*`. Campos: `own` (no se
  abre con «obre els registres») y `solo` (mallas fusionadas que solo se ven con la tapa cerrada). Usan `EL[id].openOf`, no `lid`. Los modelos `pau_fo.glb` y `caixa_fo.glb` llevan
  la tapa en materiales aparte (`tapa*`, `etiqueta`, `porta*`), que coloca `modelPart()`. `batHoles()` recorta el tabique ante cada toma: si dos tomas de un tabique se acercan a menos de 8 cm, los huecos se solapan.
  Los repartidores y derivadores de zamak están sellados: no se abren.
- **Hojas cerradas de las viviendas** (`arm|int|por|rpl`): `leafProxies()` las fusiona por vivienda y tipo; las sueltas solo se dibujan si alguna del grupo está abierta.
- **Tabiques, puertas y muebles**: si mueves un tabique, cambia también `llumsTable()` y `doors`. Comprueba que ninguna hoja toca un mueble al abrirse
  (1 m libre ante el balcón, armarios y electrodomésticos). El dormitorio M lleva puerta corredera porque una batiente tocaría la cama.

### Motor gráfico (`js/grafics.js`)

- `gfxFrame(changed)` dibuja cada fotograma en HDR: escena → AO → resplandor y contorno de la selección → mapa de tonos. Con la
  cámara quieta **acumula** fotogramas (sol y subpíxel con *jitter*) hasta `acc` y después se detiene: en reposo no hay dibujo.
- `GFX_TIERS`: baixa, mitjana, alta y ultra (`#selQ`). En automático, `gfxPace()` baja un nivel si el movimiento no es fluido.
  `baixa` no usa posprocesado ni sombras; `baixa` y `mitjana` ponen la clase `lite` (sin desenfoque en la interfaz).
- `gfxPatch` es el `onBeforeCompile` de todos los materiales: un material nuevo ya recibe sombras en cascada, lámparas de sala
  (`GFX_ROOMS`), farolas y niebla. No añadas `THREE.Light` a la escena sin necesidad.
- El AO va a media resolución en pantallas HiDPI: lee siempre la profundidad en el **centro del píxel** (`tq()` en `PP.ao`). Con `vUv`
  directo, la muestra cae entre dos píxeles y salen franjas horizontales según el alto de la ventana.
- **No actives `logarithmicDepthBuffer`**: anula el descarte temprano y casi dobla el coste. La precisión sale de `gfxNear()`,
  que ajusta el plano cercano a la distancia de trabajo.
- **Parpadeo (z-fighting)**: `aBox()` infla cada caja con `archInf()`, que separa ≥ 1,4 mm las caras coplanares de materiales distintos; no vuelvas
  a un incremento por contador. No protege a `aGeo()` ni a las cajas `exact`: dales ≥ 4 mm de separación propia o no las solapes (la calzada acaba donde empieza la rigola).
- `sunSnap()` ajusta el mapa de sombras a la malla de téxeles: sin él, los bordes tiemblan al mover la cámara. En el paseo el plano cercano es de 8 cm.
- Si cambias geometría visible o puertas, llama a `gfxShadowsDirty()` (`applyVisibility()` y `shadowRefresh()` ya lo hacen).

### Interfaz (`css/ict.css`, `js/hud.js`)

- El visor ocupa toda la ventana y los paneles flotan encima. `drawerCover()` y `visArea()` descuentan lo que tapan.
- Paleta: petróleo (paneles), amarillo de fibra `--fo` (activo y seleccionado), verde `--green` (correcto). Textos ≥ 12 px y botones
  ≥ 38 px (se usa en pizarra digital).
- La barra y el selector de plantas no tienen lógica propia: llaman a `setMode`, `setView` o a los `select` del panel «Què es veu».
  Si cambia el estado desde otro sitio, `syncControls()` o `updateStatus()` ya llaman a `hudSync()`.

### Medidor, actividades y modo profesor

- **Medidor**: el nivel sale de `HEAD` menos las pérdidas reales del camino (longitud de `G.cables`, `TAPS`, `PAURTV`). Si cambias un derivador, un PAU o un recorrido,
  las lecturas cambian solas; comprueba que las tomas siguen dentro de norma en 2 × 1, 4 × 4, 8 × 4 y las casas. `MES.seed` varía las lecturas de cada alumno.
- **Banco**: `mcq` con 5 opciones, la primera es la correcta (se barajan), retroacción en todas y longitudes parecidas. Cada error resta un 25 %. No cambies los `id`
  (están en trabajos guardados y enlaces de tarea) ni el orden de las llamadas a `rnd()`: cambiarían los enunciados de los trabajos ya empezados. Añade las nuevas al final.
- **Trabajo**: `workEvent()` encadena cada paso con el anterior (`workChain()` lo comprueba). `MES.saved` y `WORK.meas` son la misma lista: modifícala, no la sustituyas.
- **Cifrado**: la clave de los `.ict` depende de la longitud del fichero. El código es público: disuade, no es seguridad fuerte. Si cambias el formato, sube la versión de la cabecera.
- El PDF lleva cifrado estándar (AES-256, R6) y el `.ict` dentro. Tras tocarlo, ábrelo con Vista Previa y con Chrome.

### Dónde está cada cosa (busca por nombre de función)

| Zona | Funciones |
|---|---|
| Arquitectura del edificio | `buildArchitecture()` y siguientes (`buildGroundFloor`, `buildResidentialFloor`…) |
| ICT general, RITI, registros secundarios | `buildICT()` |
| CTO de fibra del RITI (dos tapas practicables por caja: bandejas de fusión y panel de 48 SC/APC) | `CTO_FO`, `ctoLines()` (altas), `ctoBox()`, `ctoTray()`, `ctoAdapters()`, `buildRITIFibre()`, `ctoView()`; hojas `cto:out\|op0\|op1:e\|d` |
| Repartidores Krone (STDP) | `KR`, `kroneModule()`, `kroneColumn()`, `buildRITIPairs()` |
| Viviendas y RTR (PAU, roseta, multiplexor) | `buildUnit()`, `buildInterior()`, `MUX`, `rj45()` |
| Red interior (tubos, cables y registros de paso `rpas_*` datos y fibra, `rpc1_*` RTV, `rpc2_*` TBA) | `CXR`, `cxRoute()`, `cxCheck()`, `buildBranchTube()`, `buildCoaxBranch()`, `buildCoaxRegs()` (`js/coaxial.js`); cables de datos y fibra en `buildInterior()`; mediera y tabiques: `partyWall()`, `buildPartitions()` |
| RITS (recinto, entrada, cabecera) | `buildRITSRoom()`, `buildRITSEntry()`, `buildCapVariant(v)` (variante `'A'` central programable / `'B'` monocanales T12), `buildMix740710()` |
| Derivadores de RTV (registros secundarios) | `TAPF` (pérdida por planta, en el bloque de datos), `DER`, `DPX`, `DERPORT`, bucle de registros secundarios en `buildICT()` |
| Arqueta de entrada practicable (los dos modelos; medidas según `CONF.N`) | `ARQD`, `ARQE` (edificio), `ARQ` (casas), `buildArqueta()`, `arqPass()` (cables por dentro); hoja `lid:arqueta` |
| Calle: acera de panot, bordillo, rigola y vado | `buildGround()`, `streetEdge()`, acabados `panot`, `vorada` y `asfalt` de `FINISHES`; `AM.sideX` es el tramo sobre la canalización externa, el único que se transparenta en el edificio |
| Locales y oficinas de la planta baja | `LOCS`, `buildGroundFloor()` (`js/app.js`), `SHOPS`, `buildOffice()` (`js/locals.js`) |
| Mánega de pares (50 en las casas; según `CONF.pt` en el edificio) y sangrado | `PT50`, `buildPairRiser()`, `pairWindow()`, `PAIRC` |
| Conectores F y cargas | `fFemale()`, `fMale()`, `coaxPlug()` (modelo 417101), `fLoad()` (modelo 4061) |
| PAU de RTV en la vivienda (519534; 519535 y 519536 con 3 y 4 dormitorios) | `PRD`, `PRD5`, `PRD6`, `pauRtvD()`, `pauRtvK()`, `pauRtvPos()`; cables de dispersión en `buildUnit()` (bucle en U por debajo) |
| PAU de TBA coaxial en la vivienda (519602, `div_tba_*`) | `PTD`, `pauTbaPos()`; salidas `TBAOUT`/`TBATAIL` en `buildInterior()` |
| Fibra en la vivienda (PAU 231502, SC/APC) | `pauFoPos()`, `scQuat()`, `scAdapter()`, `scPlug()`; presa óptica en el bucle de `PRESES` de `buildInterior()` |
| Modelos glTF | `MODELS`, `loadModel()`, `placeModel()`, `modelPoint()` (al final de `app.js`) |
| Paisaje de fondo | `buildLandscape()` y `landscapeVisibility()` en `app.js`; `entornBuild(spec)` y el resto en `js/entorn.js` |
| Cocina (módulos de 60 cm alineados con las juntas), nevera y lavavajillas practicables | `buildFurniture()`, `buildFridgeCansAndDoor()` (hoja `nev:<vivienda>`), `buildDishwasher()` (hoja `rpl:<vivienda>`) |
| Puertas interiores (hojas `por:`; lista `doors` de `distOf(u)`), armarios practicables (`arm:`) | `innerDoor()`, `armari()` |
| Interruptores y conmutadores (hojas `int:` con `light`) y puntos de luz | `buildLlums()`, `llumToggle()`, `llumsSync()` (`js/llums.js`) |
| Antenas y torre (Torre 180 procedural; antenas, parabólica y LNB en glTF; `ANTP`, puntos de reserva) | `ANT`, `ANTP`, `buildAntennas()` |
| Cotxes (Tesla Model 3, Corolla, RAV4, A4 Avant; colors per vèrtex, material `AM.carV`) | `CARS`, `carBody()`, `carClass()`, `carModel(x,y,z,dir,type,mat,o)` |

### Cables: diámetros y curvas

- `CBL` (antes de `cable()`) centraliza diámetro `d` y radio mínimo `rb` de cada tipo, con la referencia comercial
  citada en el comentario. Three.js recibe **radios** (`d/2`).
- `polyCurve(pts, cr, R, tag)`: con `R` las esquinas son arcos tangentes de ese radio (radio físico real); si el tramo
  no da para tanto, el radio se reduce y se anota en `BEND` (`__ICT.BEND` con `?debug`). Sin `R`, esquina Bézier
  (tubos y caminos antiguos). `pathSamples()` + `sweepGeo()` sustituyen a `TubeGeometry`: tramos rectos con dos anillos
  y arcos cada 7,5°.
- Latiguillos y cables sueltos: `cable(…, {soft:[t0,t1]})` usa `softSamples()`, un spline de curvatura continua con las tangentes de los
  extremos (nada de polilíneas con esquinas). En los demás cables, las esquinas sin radio propio se abren hasta `SOFTK` × `rb`.
- ONT, router, televisor y PC: **conectores en la cara trasera**. En `buildInterior()`, `OP`/`RP` dan las bocas del ONT y del router; los
  latiguillos bajan por la ranura entre la estantería y la pared, y ninguno debe atravesar un equipo.
- Registro secundario: constantes `RSW`, `TAPR`, `RISE`, `CSEG`, `RSK`, `PT50` (ver comentario junto a `RSK`).
- Canalización secundaria: tramo comunitario (4 × Ø25, `CSC`, `cscPath()`, `buildSecTrunk()`), registro de pas `RPS` y
  acceso a cada vivienda (3 × Ø25, `csPath()`). Desplazamiento de los cables en los tubos: `cscV()` (tramo comunitario) y
  `cscW()` (acceso), elegidos para que no se crucen en el registro secundario ni en el de pas.
  Mánega de 50 pares: `buildPairRiser()` y `pairWindow()` (sangrado). RTR: capas `LAY` en `buildInterior()`.
- Red interior (`js/coaxial.js`): un tubo Ø20 por toma, **siempre empotrado** (todos los servicios), con curvas de 120 mm. Lateral del
  RTR → trasdosado del recibidor (`XTR`) → sube por el tabique principal `ENVANS.xm` (−4,4 en las casas, −5,2 en el edificio) → franja alta (2,19–2,67 m), sobre las puertas → registro de
  paso (`CXP`, uno por servicio: `rpas`, `rpc1`, `rpc2`) → bajada a la toma. Tubo y cable salen del mismo camino (`cxRoute`,
  disposición A). Los tubos no se cruzan porque `CXR` ordena planos (`p`), filas (`s`) y cotas (`h`): lee su comentario antes de
  cambiarlos. Un ramal que incumpla (15 m, dos curvas de 90°, radio < 120 mm, salirse de la pared o solaparse) no se dibuja y avisa en
  la consola. Si cambias tabiques, puertas (`ENVANS`) o tomas (`PPOS`), mira `__ICT.cxPlan(D).issues` (`D = distOf(u)`) y
  `__ICT.coaxReport()`, que lista las incidencias de cada distribución.
- **RS y RTR empotrados**: la tapa queda a ras de pared. RTR: trasdosado `XTR` (`buildPartitions()`). RS del edificio: cierre del patinillo
  (`BLD.pat.zf`) con dintel sobre el distribuidor para la canalización secundaria y el registro de paso (`buildResidentialFloor()`). RS de las
  casas: trasdosado del muro delantero (`buildBasementC()`); bajo el RITU, tabique técnico (`ENVT`) y cajón de techo (`CALX`). Son translúcidos en la parte alta para ver los tubos.
- Tras tocar recorridos, comprueba `__ICT.BEND` y que no haya interpenetraciones (muestras en `G.cables[k].sm`, radio
  en `G.cables[k].r`).

## Edificio configurable

La URL decide el edificio: `index.html?plantes=2..8&hab=1..4&fo=estrella|arbre&dorm=3423&local=farmacia`. Sin parámetros se abre la ventana de `js/config.js`,
que recarga la página con ellos; con `?debug` se carga directamente el de 4 × 4 en árbol-rama (`dorm=3423`, `local=farmacia`).

- **Dormitorios** (`dorm`, un dígito de 2 a 4 por puerta A, B, C, D): se sortean con `rndDorm()` cada vez que se genera el edificio y quedan en la
  URL, así que al recargar sale el mismo. Cada puerta es igual en todas las plantas (`UNITS[].nd`).
- **Distribuciones** (`js/coaxial.js`): `distOf(u)` devuelve la de la vivienda (`distEdifici(n)`, n = 2, 3 o 4) con tabiques `W`, tomas `PPOS`,
  ventanas `front`/`side`, rótulos `rooms`, ramales `CXR` (los calcula `cxTable()`) y conectores libres `free`. En las casas devuelve las
  constantes de siempre. Con 2 dormitorios, la estancia central de la fachada es el comedor; con 4, el cuarto dormitorio va junto a la cocina.
  Las tomas de cada vivienda salen de `presesOf(u)`: no uses `PRESES` directamente.
- **Planta baja**: horno e informática fijos, tercer local (`local`) al azar entre `LOCALS3` (la cruz de la farmacia va en la esquina del edificio, a 45°), oficinas y sala de servicios detrás. Los 4
  locales (`NLOC`) cuentan 3 líneas de pares cada uno y se suman 2 del inmueble (RD 346/2011, anexo II, 3.1.2): el 4 × 4 lleva 75 pares. Su red interior
  no se dibuja (consta en `SIMPLIFICATIONS`).
- **Medidas**: el edificio mide 23 m de ancho (`BLD.x0/x1` = ∓11,5; viviendas de unos 86 m²); el sótano llega a x = 15,9 por la rampa y tiene 18 plazas.
- **Nada de números fijos**: usa `CONF` (`nf`, `nh`, `star`…), `NF`, `ROOF` (= NF + 1), `FLOORS`, `SIDES` (viviendas) y `TERR`
  (huecos con terraza), todos en `js/dades.js`. `ictDims(nf,nh)` dimensiona según el RD 346/2011: tubos de la canalización principal
  (5 hasta 10 PAU, 6 hasta 20, 7 hasta 30, 8 con más), externa, manguera de pares (×1,2) y fibras.
- **Fibra**: estrella (un cable de 2 fibras por vivienda, haz `STARF`, sin cajas `cseg_*`) solo hasta `FO_STAR_MAX` = 20 PAU; con más,
  siempre árbol-rama. Los textos que cambian con la estrella están en el bloque `CONF.star` de `js/dades.js`.
- **RITS y antenas**: se construyen a la cota del edificio de 4 plantas dentro de `RITS_ROOT`, desplazado `DYR`. `ritsW()` pasa un
  punto a la escena; los cables `xd_rtv_*_r` tienen las muestras en coordenadas locales.
- **Terraza comunitaria**: `buildTerrace(f,s)` ocupa el hueco de cada vivienda que falta (D, C, B por este orden); puerta `ter:<planta><lado>`.
- Las casas adosadas no usan nada de esto. Tras tocar datos o geometría, prueba como mínimo 4 × 4, 8 × 4, 5 × 4 estrella, 2 × 1 y las casas, con
  viviendas de 2, 3 y 4 dormitorios; `__ICT.BEND` y las incidencias de `coaxReport()` deben quedar vacíos.

## Modelo de casas adosadas (`cases.html`)

Reutiliza todo el código del edificio. `js/dades.js` lee `MODEL` (atributo `data-model` de `<html>`) y, si no es
`'edifici'`, no crea las plantas ni las viviendas; `js/dades-cases.js` crea las casas (`defUnit(u)`), los registros
secundarios y cambia los textos (`CFG` guarda los parámetros de la interfaz que dependen del modelo). `js/cases.js` se carga
después de `js/app.js` y **redefine funciones** (`buildArchitecture`, `buildLandscape`, `buildICT`, `buildRefs`, `setView`,
`UB`) y amplía `VIEWS`.

- **Disposición** (`KC`): casas entre x = −20 y 20 (casa 1 a 4 de izquierda a derecha), fachadas en z = 0, calle hacia +z.
  Sótano entre x = −20 y el **tall transversal** (`KC.xc` = 26,5); rampa a la izquierda; RITU y torre a la derecha. El
  tall es la opción `S.cut` (las piezas con `cut:true/false` se muestran según el estado).
- **Distribución**: casas de 10 × 7,5 m (`KC.D`). `cases.js` parte de la disposición A y desplaza el tabique principal 1,1 m (`HAB.dw`) y la sala,
  la cocina y la fachada trasera 1,5 m (`HAB.db`); ajusta `ENVANS`, `XTR`, `CX`, `CXG` y `PPOS`. En el edificio `HAB` tiene sus propios valores (`js/coaxial.js`). En `buildFurniture()`,
  `q` es el desplazamiento de la estancia; el baño (`bathC`) y los armarios son propios de las casas.
- **Piscinas** (`POOLS`, `buildPool()`): casas 1 y 4, semienterradas; el vaso baja solo a −0,80 porque debajo está el aparcamiento.
- **Grupos girados** (`ROOT`/`withRoot()` de `app.js`): cada pareja de casas es un grupo `PG[i]` girado ±90° y, dentro,
  las coordenadas son las de las viviendas A y D (o B y C) del edificio: `buildInterior(u)` sirve para los dos modelos.
  `UW(u,x,y,z)` convierte coordenadas de la disposición A a la escena; `UB` (redefinida) hace lo mismo con las cajas de
  tabiques y muebles.
- **RITU**: es el RITS del edificio construido dentro del grupo `RITS_ROOT` (girado −90° y bajado 15 m); `RITSM` guarda su
  matriz para que las vistas y el encuadre del RITS (`ritsW()`, `frameEl`) funcionen. Los registros principales del RITI
  (`buildRITIFibre`, `buildRITIPairs`) se construyen en el grupo `RITI_ROOT`, en la pared de la puerta.
- **Canalización principal**: 5 tubos Ø50 que bajan del RITU y van por el techo del sótano junto al muro de delante
  (`mainPath`, `ML`), hasta los registros secundarios `rs_2` (x = 10, casas 3 y 4) y `rs_1` (x = −10, casas 1 y 2).
  Cada registro secundario es un grupo girado 180° (`RSG[i]`, `rsW()`); dentro: dos derivadores F 2D (`DRV`; cada registro solo sirve a dos casas), caja de
  segregación y regleta. La canalización secundaria (`csPathC`) sube por la medianera hasta el RTR.
- `RX` (posición de los tubos en el suelo del RITS), `KRP` (regletas del STDP) y `RITS_OPEN` se cambian en `buildICT()` de
  `cases.js`; en el edificio conservan sus valores.

## Escala y coordenadas

- Unidades: **metros**. Eje Y hacia arriba. Planta *f* empieza en `yb(f) = 3*f`.
- Las viviendas A, B, C y D son simétricas: dentro de `buildUnit`/`buildInterior` se usan `X(x)` y `Z(z)` (reflejan
  según la vivienda) y `sz = SZ(u)` (sentido hacia la vivienda). Usa siempre `X()`/`Z()` para que el modelo salga bien
  en las cuatro.
- RITS: recinto `RI`; placa de montaje con la cara frontal en `ZP = -4.715`.
- **Los equipos del RITI, del RTR y del RITS están a medida real** (dimensiones de catálogo del fabricante). Al
  añadir o mejorar un equipo, busca sus medidas reales y cítalas en un comentario. Fuera del RITS algunos elementos
  pequeños están ampliados para que se vean; está indicado en `SIMPLIFICATIONS`.
- Los modelos se inspiran en productos reales (sobre todo Televes) **sin logotipos de marca**.

## Modelos glTF de los equipos

| Equipo (Televes, sin logotipo) | Archivo | Dónde se usa |
|---|---|---|
| Módulo T12 (35 × 198 × 103 mm) | `t12.glb` | Cabecera B (monocanales) y FI 2 de la cabecera A |
| Fuente T12 549812 (70 × 198 × 92) | `font_t12.glb` | Fuentes de ambas cabeceras |
| Central AVANT 12 PRO SAT 532204 (201 × 120 × 42) | `avant.glb` | Cabecera A |
| Mezclador TER + 2 SAT 740710 (98 × 76 × 27) | `mesclador.glb` | Cabecera B |
| Multiplexor pasivo RJ45 546501 (142 × 60 × 24) | `multiplexor.glb` | RTR de cada vivienda |
| Derivador F 4D 519345 (109 × 54 × 18) | `derivador.glb` | Registros secundarios (2 por planta) |
| Derivador F 2D 519322/519323 (74 × 54 × 18) | `derivador_2d.glb` | Registros secundarios de las casas (2 por registro; `MODELS.deriv2` en `cases.js`) |
| PAU repartidor 4D 519534 (109 × 54 × 18), entrada carregada | `pau_rtv.glb` | RTR de cada vivienda (`pauRtvPos(u)`) |
| PAU de TBA coaxial: repartidor 2D 5–1220 MHz 519602 (74 × 54 × 18), entrada cargada con 4061 | `pau_tba.glb` | RTR de cada vivienda (`pauTbaPos(u)`) |
| Carga 75 Ω 4061 (12 × 29 × 12) | `carrega.glb` | Entradas/salidas libres (`fLoad`) y paso de la 1.ª planta |
| Conector F macho roscado 417101 | `conector_f.glb` | Conexiones coaxiales (`coaxPlug`) |
| PAU de fibra óptica 231502 (119 × 94 × 33) | `pau_fo.glb` | RTR de cada vivienda (`pauFoPos(u)`) |
| Adaptador SC/APC simplex con tapa autoblocante | `adaptador_sc.glb` | PAU de fibra y presa óptica de la sala (`scAdapter`) |
| Conector SC/APC de latiguillo (52 mm) | `sc_apc.glb` | PAU, presa óptica y ONT (`scPlug`) |
| Antena UHF 149921 (1142 × 560 × 736) | `antena_uhf.glb` | Torre (`buildAntennas()`) |
| Antena DAB 1050 | `antena_dab.glb` | Torre |
| Antena FM 1201 (Ø500) | `antena_fm.glb` | Torre |
| Parabólica ISD 830 793102 (747 × 833) | `parabolica.glb` | Pal lateral de la torre |
| LNB doble 747802 | `lnb.glb` | Foco de la parabólica |
| ONT 769507 (143 × 107 × 34) | `ont.glb` | Sala de cada vivienda |
| Regleta de 10 pares 2172 (122,5 × 21 × 40) | `regleta.glb` | STDP y registros secundarios (`kroneModule`) |
| Caja de segregación 231301 (153 × 214 × 67) | `caixa_fo.glb` | Registros secundarios del edificio en árbol-rama (`CSEG`) |
| PAU de 5 salidas 519535 (176 × 54 × 18) | `pau_rtv5.glb` | RTR con 3 dormitorios (`pauRtvK(u)`) |
| PAU de 6 salidas 519536 (176 × 54 × 18) | `pau_rtv6.glb` | RTR con 4 dormitorios |

Cómo funcionan en la web:

- `MODELS` lista los archivos; `modelUnused(k)` evita descargar los que la configuración no usa. `init()` activa los paneles antes de cargar los equipos de la escena inicial. El
  mezclador 740710 se carga al entrar en la variante B. Si un archivo falta o la página se abre con
  `file://`, cada función usa su **modelo procedural de reserva** (mantenlo siempre).
- `placeModel(k, el, x, y, z, recolor, rot, mirror)` (`mirror`: reflejado en X, solo para modelos sin textos) comparte la geometría del modelo, registra cada malla al elemento `el` y devuelve las mallas
  (añádelas a `G.pick` si deben seleccionarse). `rot`: número (giro en Y), `[x,y,z]` (Euler) o un `THREE.Quaternion`.
  `recolor` cambia colores por **nombre de material** (p. ej. `{banda: 0x1565C0}` en los T12 de FI).
- Los **objetos vacíos** del modelo marcan puntos de anclaje y se leen con `modelPoint(k, nombre)`: puertos F
  (`port_in1`, `in`, `t1`… `out`, `inc`, `o1`… `o4`, `sa`, `ter`…), bocas RJ45 (`j1`… `j8`, `line`, `adsl`), conector de 24 V (`dc`),
  tomas (`power`, `terra`), tornillos (`forat_e`, `forat_d`), salidas SC del PAU (`sc1`… `sc4`) y entradas laterales
  (`entrada_d`, `entrada_e`). Los cables y conectores se enganchan ahí.
- `recolor` con `null` omite una pieza (p. ej. `{tapa: null}`: adaptador SC sin tapa porque lleva un conector).
- Convenios de los modelos: metros; frontal hacia −Y en Blender (+Z en glTF); origen en el centro de la cara posterior
  (T12 y fuente: centro de la arista inferior posterior). Materiales: zamak `C2C6C9`, níquel `C9CCCF` (metálico 0,5 en el
  archivo; `placeModel` lo sube a 0,62 o más porque la escena refleja el cielo mediante un mapa de entorno).

### Flujo para un modelo nuevo a partir del DWG del fabricante

1. `brew install libredwg` (ya instalado) y `dwg2dxf -y -o models/src/REF.dxf archivo.dwg`. Los planos de Televes son
   **vistas frontales 2D en mm** con el origen en el centro; la profundidad sale de la ficha del catálogo.
2. Sacar cotas del DXF con un script de Python (líneas horizontales/verticales largas, círculos, agrupación de puntos
   para los conectores). Renderizarlo a SVG ayuda a verlo en el navegador.
3. Serigrafía: `models/src/scripts/REF_serigrafia.py` (Pillow) rasteriza las líneas del plano a un PNG con alfa,
   **excluyendo el logotipo** y lo que varíe por unidad (valores, referencias); los textos mal trazados en el plano se
   reescriben con tipografía (Arial/Menlo).
4. Modelo: `models/src/scripts/REF_model.py` se ejecuta con
   `/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P script.py`; construye la geometría,
   une las piezas por material, guarda el `.blend` y exporta el `.glb`. Comprobar con un render EEVEE en segundo plano.
   Los scripts nuevos pueden usar `comu.py` (materiales, primitivas, conector F, exportación).
5. Integrar en `js/app.js` (`MODELS`, `placeModel`, puntos de anclaje, reserva procedural), actualizar la ficha en
   `EL`, `models/README.md` y esta tabla.
6. **Los DWG, DXF y SVG del fabricante no se publican** (`.gitignore`); sí el `.glb`, el `.blend` (sin el plano), la
   textura y los scripts.

## Criterios de diseño acordados

- **Medidas reales** de catálogo en RITI, RTR, RITS y registros secundarios; cítalas en un comentario.
- **Sin logotipos de marca** (Televes, LTE ready…). Nombres de producto y referencias sí.
- Cabecera de monocanales T12: puertos F **centrados** (entradas a 166,5 y 146,5 mm de la base, salidas a 51,5 y
  31,5 mm); puentes F de 48 mm (ref. 5074) en **Z**: de la boca superior de un módulo a la inferior del de la derecha.
  TDT 10 → 1 de izquierda a derecha (el filtro LTE va en la entrada superior del TDT 1).
- Toda entrada o salida F libre lleva una **carga 4061** (`fLoad`).
- PAU de TBA coaxial: repartidor 2D 519602 bajo el PAU de RTV; entrada libre con carga 4061 (no hay operador de cable), salidas
  de izquierda a derecha (lógica) a sala y dorm. 1.
- PAU de RTV (519534): cable blanco a la entrada, cable negro (reserva) a la **entrada cargada** (75 Ω interna, sin carga
  externa); los dos entran por debajo con una U de 33 mm. Salidas asignadas de izquierda a derecha (lógica) a cocina, sala, dorm. 2 y 1 en las casas;
  en el edificio, en el orden `distOf(u).rtv`. Con 3 dormitorios es un 519535 (5 salidas) y con 4 un 519536 (6 salidas), medidos sobre el plano de la ficha.
- Derivadores: la señal baja desde la cubierta, así que la **pérdida de derivación crece al subir**
  (`TAPF`: 1.ª 12 dB 519342, 2.ª 16 dB 519343, 3.ª 20 dB 519344, 4.ª 24 dB 519345); la 1.ª cierra el paso con carga.
- Canalizaciones (RD 346/2011): externa y enlace inferior 4 × Ø63 (`ALX`), enlace superior 2 × Ø40, principal 6 × Ø50
  (de 5 a 8 según los PAU; `RX`, `RZ`, `RPR`), secundaria 4 × Ø25 hasta un registro de pas por lado + 3 × Ø25 por vivienda, interior Ø20 (`RIT`).
- Red de pares: STDP con regletas Krone y manguera de 25 a 100 pares según las líneas (RD 346/2011, factor 1,2); en el RTR, roseta doble RJ45
  y multiplexor con teléfono solo en las BAT dobles de sala y dormitorio 1.
- Fondo: cielo calculado según la hora (`S.hour`, `gfxHour()`), terreno y montañas 3D con niebla aérea; en «Només ICT» y con
  plantas o viviendas aisladas, fondo de estudio azul petróleo.

## Ahorrar contexto (tokens)

- **No leas `js/app.js` ni `js/dades.js` enteros** (≈ 470 KB entre los dos): busca con `grep -n` el nombre de la función o
  del `id` y lee solo ese tramo. No abras `vendor/` ni los `.glb`/`.blend`.
- Para comprobar en el navegador, prefiere `javascript_tool` (datos) a capturas; usa capturas reducidas
  (`scale` 0,6) y solo las necesarias. El navegador cachea la página y los scripts: recarga con `?debug&v=N` y, si un cambio en `js/` no aparece,
  fuerza la recarga (`location.reload()` tras vaciar la caché).
- Ediciones de varios bloques: un script de Python con reemplazos exactos (`assert s.count(a)==1`) evita releer.

## Convenciones

- Textos de la interfaz, fichas y **comentarios del código en catalán**.
- No cambies los `id` de `EL`: los usan las fichas, el modo «Comprova», las vistas y las conexiones.
- Mantén el estilo del código que rodea el cambio (funciones compactas, comentarios cortos).
- Si cambias cómo funciona algo (topología, número de puertos, posición de un equipo), actualiza también la ficha del
  elemento en `EL` y, si procede, `SIMPLIFICATIONS` y el texto de «Sobre el model».
- No modifiques los archivos de `vendor/`.

## Cómo probar

1. Sirve la carpeta: `python3 -m http.server 8765` y abre <http://localhost:8765/index.html?debug> (o `cases.html?debug`).
2. Con `?debug` existe `window.__ICT` para inspeccionar desde la consola:
   - `__ICT.look([x,y,z],[tx,ty,tz])` — coloca la cámara y su objetivo.
   - `__ICT.setOpen('riti', true); __ICT.applyVisibility()` — abre puertas y tapas (`rp_fo`, `rp_pt`, `rs_1`, `rtr_1A`…).
   - `__ICT.ritsInterior()` — entra en el RITS; `__ICT.setCap('A'|'B')` — cambia la variante de cabecera.
   - `__ICT.setMode('ict')` — muestra solo la ICT; `__ICT.select('id')` — selecciona un elemento y abre su ficha.
   - `__ICT.G.meshes.length` — número de mallas; `__ICT.EL` — registro de elementos.
3. Comprueba que la consola no muestra errores y que el elemento modificado se ve bien desde varios ángulos y, si
   está en las viviendas, en una vivienda A y en una C (reflejada).
4. Comprobación rápida de sintaxis de los scripts:
   ```bash
   for f in js/*.js; do node --check "$f" || echo "ERR $f"; done
   ```

## Git

- Un commit por mejora, con mensaje en catalán que explique qué cambia y por qué.
- Antes de empezar, `git pull`: el proyecto lo pueden editar varias personas o agentes y casi todo está en `js/app.js`,
  así que dos cambios simultáneos chocan fácilmente (sobre todo en `js/app.js`).
- El push a `main` publica la web automáticamente.
