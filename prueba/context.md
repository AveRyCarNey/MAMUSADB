Gracias, con esta tanda ya aparecen varios patrones que cambian el diseño. Sigue mandando el resto cuando quieras.

**Hallazgos importantes**

1. **Hay varias empresas emisoras, no solo Confluvensa.** Los comprobantes llevan membrete de Confluvensa, Mamusa (Manufacturas Múltiples Industriales) y Filvensa. Mi prompt daba por hecho que Confluvensa era siempre el proveedor, y eso hay que corregirlo. El **RIF** impreso (por ejemplo J-30561362-1) sirve como clave para identificar cada empresa.
2. **El IVA no siempre es 12%.** Es 7% en el comprobante 12329 (154.370.000 → 10.805.900) y en el pedido de Ferroven (8.466.000 → 592.620), y 12% en otros (41.655.000 → 4.998.600). Mi validación usa 12% fijo y daría falsas alarmas, así que hay que calcular la tasa de cada documento y guardarla. También cambia la moneda (Bs.F, VEF, VEB, Bs.), así que conviene guardar un campo `moneda`.
3. **Los nombres de archivo no coinciden con el cliente.** `Ferroven_...pdf` contiene pedidos de CVG Ferrominera, y `Fibranova_...pdf` contiene un pedido de Ferroven. Parecen estar cruzados; confírmalo, pero el cliente debe sacarse del contenido, no del nombre.
4. **Hay páginas rotadas 90°** (comprobantes de Orinoco Iron y Ferrominera). Hay que corregir la orientación antes del OCR con Tesseract.
5. **Hay expedientes incompletos y duplicados.** Una orden dice "pág. 1 de 9" y solo trae 1 página (Carbonorca), otra "1 de 8" con 3, otra "1 de 3" con 2 (Orinoco Iron). Y el pedido 4500097789 aparece repetido dos veces seguidas en `CamScanner_10_12`. Conviene guardar páginas esperadas vs. presentes y un hash por página.
6. **Lo manuscrito tiene valor propio.** En el comprobante 5082 (Ferrominera) hay entregas parciales anotadas a mano con factura y fecha, y notas como "facturado, material no ha sido entregado". De ahí sale el saldo pendiente por pedido.
7. **El mismo producto tiene nombres distintos.** El comprobante dice "Disco de freno MM-6822-I" y la orden del cliente "Disco de embrague exterior MT-6822". Hace falta un catálogo con el código interno (MM-…) y el código del cliente.

**Entidades, en borrador**

Empresa (RIF, rol), contacto, expediente (agrupa los documentos de un pedido por el nº de orden de compra), documento (comprobante, orden de compra, cotización, solicitud de cotización, autorización de salida, condiciones), página, línea de ítem, producto y entrega parcial.

El PDF `CamScanner_10_23` no se cargó en esta tanda; si quieres que lo tenga en cuenta, súbelo otra vez.

¿Qué consultas necesita resolver la empresa? Por el nombre de los archivos ("pedidos pendientes por despachar") imagino que lo principal es saber qué falta por entregar, pero confírmamelo para decidir qué campos deben ser verificados.
Mi recomendación es **no reordenar los papeles ni crear carpetas por cliente**. Conviene ordenar el archivo digital por *archivador* y dejar que la base de datos haga la clasificación.

**Lo que veo en las fotos**

Hay dos esquemas distintos. Los estantes antiguos (2007-2018) se ordenan por período de cobranza, por tipo (cotizaciones, notas de entrega, comprobantes despachados) y por vendedor (Rafael Silva, Ernesto Domador). Los recientes (2022-2026) se ordenan por cliente o grupo y año. Además aparecen tres membretes: Confluvensa, Mamusa y Manufacturas Múltiples Industriales.

**Cómo ordenarlo**

1. **Un código por archivador** (ARC-001, ARC-002…), anotado en una hoja con su rótulo y su ubicación (estante y nivel). Esto te permite volver al papel original.
2. **Escanea archivador por archivador, respetando el orden físico.** Pon como primera página una foto del lomo. Si el archivador es muy grueso, divídelo en partes de unas 100 a 150 páginas.
3. **Nombres de archivo que identifiquen el origen**, por ejemplo `ARC-014_cobranza_2014-04_a_2014-07_parte01.pdf`.
4. **Estructura de carpetas mínima:** `originales/` (no se tocan nunca), `procesados/` y `resultados/`. No crees carpetas por cliente: un mismo pedido puede tener su comprobante en un archivador y la cotización en otro, y ya vimos que el nombre de un archivo no siempre coincide con su contenido.
5. **Una tabla `archivador` en la base de datos**, con código, rótulo, tipo, cliente o grupo, período, empresa, vendedor y ubicación. Cada página escaneada guardaría su archivador y número de página.

**Orden de escaneo**

Empieza con un piloto de 3 o 4 archivadores de tipos distintos (uno de cobranza antigua, uno de cotizaciones, uno reciente por cliente). Antes de escanear en masa, ábrelos y anota qué documentos traen realmente, porque el rótulo del lomo no garantiza el contenido. Después sigue con 2025-2026, que está mejor organizado, y deja el histórico para el final.

**Al escanear**

Usa siempre la misma orientación, de 200 a 300 dpi, sin filtros de CamScanner, y quita clips y separadores. Evita pasar dos veces la misma hoja: ya encontré páginas duplicadas.

¿Qué necesita la empresa primero: consultar clientes actuales (2022-2026) o recuperar el histórico? De eso depende por dónde empezar.
Las pruebas de validación pasaron con las cifras reales de tus documentos, y ahora te entrego el script actualizado.

Actualicé `extraer_campos_gemini.py` con lo que acordamos. Probé el código de validación con las cifras reales de tus documentos (comprobante 8693, 12329, 12310 y el pedido de Ferroven), pero **no pude probar la llamada a Gemini**.

**Qué cambió**

- **Prompt nuevo, centrado en Mamusa Industrial.** Distingue `empresa_propia` (la que emite o vende) de `cliente` (la otra empresa), y pide el RIF de ambas.
- **Campos nuevos:** tipo de documento ampliado (cotización, factura, nota de entrega, autorización de salida…), `pagina_actual` y `paginas_totales` (para detectar expedientes incompletos), `moneda`, `alicuota_iva`, código interno y código del cliente por ítem, `entregas_parciales` (las anotaciones a mano de entregas) y `orientacion` (para detectar páginas giradas).
- **IVA variable.** Ya no asume 12%: usa la alícuota que escriba el documento (7% en 12329 y Ferroven, 12% en los demás).
- **Control nuevo por línea:** comprueba que cantidad × precio dé el total de cada ítem. También entiende números en formato `154,370,000.00`, que usan las órdenes de Orinoco Iron.

**Cómo aplicarlo**

1. Descarga el archivo desde la tarjeta y reemplaza el de la carpeta `prueba`.
2. Comprueba con `dir prueba` que pesa unos **11.300 bytes** (no 0, como la vez anterior).
3. Borra los resultados viejos para no mezclar formatos:
   ```
   Remove-Item extracciones_gemini.jsonl
   ```
4. Ejecútalo con unas pocas páginas, manteniendo el modelo que sí te funcionó:
   ```
   python prueba\extraer_campos_gemini.py DOCUMENTOS --modelo gemini-3.8-flash --max 3
   ```

**Un supuesto que debes confirmar**

En el prompt traté a Confluvensa, Filvensa y Manufacturas Múltiples Industriales como empresas relacionadas con Mamusa. Si alguna es en realidad un cliente o proveedor externo, dímelo y lo ajusto.

Cuando tengas resultados, pásame un par de líneas del `.jsonl` junto con lo que ves en esas páginas.
Voy a investigar la empresa en la web; hago varias búsquedas, una por cada punto.

Encontré el sitio oficial de la empresa, mamusa.net. Voy a leerlo con más detalle.

El sitio da mucha información. Voy a leer la página de historia y la de plantas para entender cómo está construida la empresa.

Investigué en el sitio oficial de la empresa (mamusa.net) y en la web. Esto es lo que encontré y lo que cambia para tu diseño.

**Qué es Mamusa**
- Fue fundada en 1960 por empresarios venezolanos asociados al grupo estadounidense Johns-Manville, para fabricar productos de control de fluidos para equipos rotativos y estáticos.
- Hoy se organiza en 17 divisiones que trabajan de forma independiente en seis centros de fabricación, con siete sucursales y centros de distribución en el país. Las plantas están en Ocumare del Tuy, Valencia, Cagua, Barquisimeto, Zulia y Tinaquillo.
- Vende sellos mecánicos, empaquetaduras, empacaduras en láminas, aislantes, fricción industrial, grapas para tuberías, filtración, lubricantes, correas y mangueras, y repara bombas y válvulas. Sus juntas espirometálicas vienen en tipos J, JI, JC, JCI, RM y RHO, los mismos que aparecen en tus documentos. Los códigos MM-xxxx son referencias de su catálogo: la web tiene una ficha por código, por ejemplo MM-3081.

**Con quién trabaja**
- Atiende siderúrgicas, aluminio, minería, cementeras, alimentos, química y petróleo y energía, entre otras industrias. Se presenta como proveedor tanto del sector privado como del público, y exporta a varios países de América Latina y el Caribe.
- Eso encaja con tus escaneos (Carbonorca, Ferrominera, Bauxilum, Comsigua, Orinoco Iron). Además, tiene un centro de atención en Guayana–Puerto Ordaz, en el Parque Industrial Los Pinos. Mi sospecha es que tu archivo es de esa sucursal, pero es una inferencia mía.

**Cómo está construida**
Es un grupo con varias empresas bajo una marca. La web se titula "Mamusa Industrial | Confluvensa" y pone como sede principal en Ocumare del Tuy el RIF J-296373868, el mismo que está impreso en tus comprobantes de Confluvensa. En tus documentos, Manufacturas Múltiples Industriales y Filvensa llevan RIF distintos, así que son entidades legales separadas. Según la web, MAMUSA son las siglas de Manufacturas Múltiples Industriales, S.A. La dirección de la planta de Valencia coincide con el membrete de Filvensa y de un comprobante de Mamusa. No encontré información pública independiente sobre Filvensa ni sobre Confluvensa.

**Objetivos**
- Su misión es satisfacer a los clientes con productos de alta calidad para cualquier industria y mejorar continuamente su sistema de gestión. Tiene certificación ISO 9001 de Fondonorma y dice ser la empresa venezolana con más años certificada.
- En 2026 compró en Tinaquillo la planta que fue de Goodyear y Continental, que sería la única del país que fabrica correas, mangueras y bandas en una misma sede, con la meta de reducir importaciones y exportar. También lanzó la división Petróleo, Gas y Energía, centrada en compresores y turbinas, con alianza con Petrolink.

**Qué documentos guarda**
La web no lo dice, porque los archivos internos no son públicos. Por tus fotos: cobranza por períodos, comprobantes de pedidos despachados, cotizaciones, notas de entrega, facturas, contratos, inventarios y lubricantes. Al estar certificada ISO 9001, normalmente también debe conservar registros controlados, lo que le da valor a tu base de datos.

**Qué cambia en tu diseño**
1. La tabla `empresa` necesita RIF, rol (propia, cliente, proveedor) y grupo. La empresa propia no es una sola.
2. Conviene añadir `sucursal` y `division` para filtrar por línea de producto.
3. El catálogo de productos puede sembrarse con los códigos MM- de la web.
4. Siguen pendientes la moneda y la alícuota de IVA variables.

Ten en cuenta que casi todo viene de la propia empresa, así que es información de presentación y no está verificada por terceros.

¿Tu archivo es el de la sucursal Guayana–Puerto Ordaz? De eso depende si `sucursal` es un campo fijo o variable.
Sigo con tres páginas más del sitio: la atención al cliente, los canales de contacto y las vacantes, que muestran los departamentos.

Esto sale del sitio oficial de la empresa (mamusa.net) y de lo que ya vimos en tus documentos.

**Estructura general**
- Es un grupo con diecisiete divisiones que operan de forma independiente desde seis centros de fabricación, más sucursales y centros de distribución en todo el país.
- Tiene varias "cabezas". La sede administrativa y centro nacional de ventas está en Charallave (Torre Conex), y la web también ubica una sede principal en Caracas (Torre Paseo El Hatillo). La planta de Ocumare del Tuy lleva el RIF principal. Conviene guardar a qué sede pertenece cada cosa.

**La sede de Puerto Ordaz**
- Es un centro de atención y distribución, no una planta, en el Parque Industrial Los Pinos, con su propio correo de ventas Guayana. Hay centros equivalentes en Valencia, Barquisimeto, Maracaibo, Falcón y Puerto La Cruz.
- En 2025 el equipo visible allí incluía un gerente regional, un gerente técnico, un asesor técnico y un asistente administrativo. Es un equipo pequeño, así que la base de datos necesita pocos roles de usuario y un uso sencillo.
- Desde esa sede se presentó la división de Lubricantes, que se sumó a las quince existentes, lo que coincide con el archivador "Lubricantes 2025" de tus fotos. Probablemente la división 17 sea Petróleo, Gas y Energía, lanzada en 2026.

**Administración y calidad**
- Tiene certificaciones ISO 9001 y 9002 en varias líneas, además de normas como DIN, ASTM, NFPA y FMSI. Según la web, esa certificación asegura un proceso controlado desde la materia prima hasta la entrega al cliente. Eso implica trazabilidad de pedidos, entregas y reportes de servicio.
- No encontré datos públicos sobre acta constitutiva, accionistas, organigrama ni procesos administrativos internos. Eso solo lo puede dar la empresa.

**Flujo que sugieren tus archivadores (es una hipótesis)**
Cotización → orden de compra del cliente → comprobante de pedido → despacho y nota de entrega (a veces parcial) → factura → cobranza. Los rótulos de los lomos y los propios documentos encajan con esa secuencia.

**Qué implica para la base de datos**
1. Modelar el ciclo de vida del pedido, con estados y entregas parciales, y no solo "documentos".
2. Tabla `empresa` con RIF y rol. Las propias serían Confluvensa (J-29637386-8, que coincide con el RIF de la web), Manufacturas Múltiples Industriales (J-30683588-1) y Filvensa (J-29677531-1), estos últimos tomados de tus comprobantes.
3. Campos `sucursal` (aquí siempre Guayana), `division` y `linea_de_producto`.
4. Pocos roles de usuario, ajustados a ese equipo pequeño.
5. En una segunda fase, documentos técnicos e inventarios, que también aparecen en los archivadores.

Antes de cerrar el modelo, pídele a la empresa el organigrama de Puerto Ordaz, la lista de RIF y razones sociales que usan, quién crea cada documento y cómo se asigna el número de comprobante.

