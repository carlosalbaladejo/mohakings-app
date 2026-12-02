# MohaKings League — diseño inicial

**Proyecto:** `mohakings-app`

**Estado:** propuesta funcional y técnica; sin implementación ni despliegue.

## 1. Alcance

Web en español, pensada primero para móvil, para consultar los carteles publicados, el historial y la clasificación. La lectura no requiere cuenta; una única cuenta de administración introduce y corrige los datos.

La competición consiste en un partido semanal, normalmente el martes. **Blanco** y **Negro** identifican los lados de cada partido, no plantillas permanentes: un mismo jugador puede cambiar de lado de una semana a otra. Este contexto sirve para diseñar el producto, no para añadir lemas, explicaciones o etiquetas a la interfaz.

## 2. Navegación y pantallas públicas

Propuesta: barra inferior con **Inicio**, **Partidos** y **Clasificación**. Desde la ficha de un partido se puede volver al listado. No hay un botón de inicio de sesión en ninguna pantalla pública.

### Inicio

- Una portada con desplazamiento vertical reúne los carteles de más nuevo a más antiguo por orden de publicación, no por fecha del partido. Cada publicación muestra únicamente la fecha del partido arriba, su título y la imagen subida por el administrador.
- Tocar la imagen de cualquier publicación abre el cartel ampliado. Solo el encabezado de **Puntos** enlaza a la ficha del partido de esa fecha, en `/partidos/<fecha>`. **Convocatoria** y **Alineación** no enlazan a otra pantalla y no hay pantalla de próximo partido.

### Partidos

- Histórico ordenado por fecha, con los más recientes primero. Cada fila es pulsable: `<Fecha> · Blanco 5 – 4 Negro`.
- La ficha tiene URL propia y presenta, de arriba abajo:
  1. **Marcador**: escudo de Blanco, goles de Blanco, separador, goles de Negro y escudo de Negro.
  2. **Goleadores**: bajo el escudo de cada equipo, quién marcó y cuántos goles hizo.
  3. **Tarjetas**: debajo de los goleadores, jugadores amonestados o expulsados, con símbolos distintos para amarilla y roja.
  4. **Selector**: una franja de etiquetas redondeadas entre el resumen y el campo: **Puntos**, **Puntos Totales** y **Valor**. Cambia la cifra bajo el nombre de todos los jugadores sin mover la alineación. Junto al escudo de cada equipo, en su cabecera del campo, muestra la media de puntos del partido, la media de puntos acumulados o la suma del valor de mercado, según la opción activa. Por defecto, **Puntos**.
  5. **Campo vertical**: primero Blanco, después Negro. Cada equipo tiene ocho posiciones: **1 portero, 3 defensas, 3 centrocampistas y 1 delantero**. Cada posición muestra la foto de la cara y el nombre del jugador en pequeño. Las tarjetas van arriba a la izquierda de la foto; los goles (balón) y las asistencias (bota) arriba a la derecha, con recuento cuando corresponda. Si llegó tarde y se marcó la sanción, se muestra un reloj de arena encima de la foto.

**Puntos** son los asignados a ese jugador en ese partido. Como propuesta, **Puntos Totales** se interpreta como el acumulado al cierre de esa jornada, incluida la propia jornada; así, un resultado posterior no cambia lo que se veía en la ficha histórica. La fórmula de **Valor** queda pendiente; si falta el valor de algún integrante, el total del equipo muestra «—», no cero.

### Clasificación

La vista inicial **Puntos** conserva su clasificación general, con partidos jugados, puntos, media y valor de mercado. Las demás pestañas muestran **Goles**, **Asistencias** y puntos como **Delantero**, **Defensa**, **Centrocampista** o **Portero**. La fila de pestañas admite desplazamiento horizontal. Un empate conserva la misma posición; los nombres se ordenan alfabéticamente.

Cada ranking por posición suma solo los partidos jugados en ese puesto. Los acumulados de una hoja histórica se guardan aparte de las incidencias de partido; una cifra no disponible no se convierte en cero. Las alineaciones futuras no cuentan.

## 3. Administración

Acceso directo en `/login` en el mismo dominio, sin enlace desde la portada. Tras iniciar sesión, el administrador llega al panel privado. Conocer la URL no da acceso a las operaciones de edición.

- **Jugadores:** crear y editar nombre visible y foto; poder sustituir la foto sin desvincular la participación histórica. No se piden datos de contacto.
- **Partidos:** crear y corregir un partido, elegir la fecha y seleccionar los jugadores de cada lado por posición. Un jugador no puede ocupar dos puestos ni aparecer en ambos equipos en el mismo partido. El borrador puede guardarse incompleto; para publicar la convocatoria se comprueba la formación de ambos lados.
- **Resultado:** el campo muestra a los 16 jugadores. Al tocar uno, se abre un cuadro para editar sus puntos, goles, asistencias y tarjetas amarillas y rojas, o sustituirlo por otro de la lista que no esté ya en el campo o por un jugador nuevo. Los cambios quedan en el borrador hasta guardar el resultado, y las altas se guardan junto con él. La casilla de retraso está desmarcada por defecto y, al marcarla, aparece el reloj de arena sin descontar puntos automáticamente. El marcador suma los goles de cada lado. Si se necesitan reglas especiales, como goles en propia puerta, se concretarán antes de implementarlas.
- **Publicación:** convocatoria y alineación se publican de forma independiente para una fecha. Cada una exige ocho jugadores distintos por equipo (sin repetir entre equipos) y su propia imagen. La alineación añade la posición de cada jugador y puede partir de la convocatoria. Para publicar **Puntos** se parte de la alineación publicada o de un resultado existente, se introducen las estadísticas y se adjunta una imagen. Publicar coloca el cartel arriba en Inicio y actualiza «Partidos» y «Clasificación». Corregir solo las estadísticas no vuelve a publicar el cartel ni cambia su posición. No hay edición manual de los totales.
- **Genérica:** título, texto e imagen obligatorios, sin partido asociado. En Inicio aparecen en ese orden, sin la etiqueta del tipo de publicación.

Para las sesiones se utilizará una cookie `HttpOnly`, `Secure` y `SameSite`, con caducidad y cierre de sesión. El Worker verifica la sesión y el origen de las operaciones de escritura; se limitarán los intentos de acceso y se usará un verificador de contraseña con una implementación probada y medible en el entorno de Workers. El verificador y el material de firma se mantienen en secretos de Cloudflare, no en GitHub ni en el navegador. La elección concreta del mecanismo de autenticación se validará bajo el límite de CPU del plan gratuito.

## 4. Modelo de datos propuesto

| Entidad | Datos principales | Regla |
| --- | --- | --- |
| Jugador | ID estable, nombre visible, referencia a foto | Un cambio de nombre o foto no altera su historial estadístico. |
| Partido | ID, fecha, estado de publicación | Blanco y Negro son lados de este partido, no fichas de plantilla. |
| Participación | Partido, jugador, lado, puesto, puntos, goles, asistencias, amarillas, rojas y retraso | Un jugador solo tiene una participación en cada partido; cada puesto se ocupa una vez por lado. |
| Foto | ID, tipo y miniatura optimizada | Se gestiona desde el panel, fuera del repositorio. |

- D1 impone claves foráneas y unicidad de jugador y puesto por partido. La validación del Worker distingue los datos aún no introducidos en un borrador de los ceros reales. La fecha se interpreta en la zona horaria del partido.
- Para evitar un resultado a medio publicar, se guardan las participaciones y el estado en un lote atómico de D1. La clasificación agrega las participaciones finalizadas; el acumulado de la ficha usa el mismo criterio con corte en esa jornada. Una corrección histórica recalcula los acumulados afectados.
- El valor de mercado no se mezcla con la puntuación. Cuando se defina la ponderación se decidirá si basta calcularlo a partir de las estadísticas o si conviene guardar un valor por jornada para conservar la serie histórica.

## 5. Servidor y despliegue en Cloudflare

**Propuesta inicial: un Worker, una base D1 y un solo origen HTTPS.** La parte estática de la web se sirve con Workers Static Assets. El Worker entrega la API y las rutas protegidas, y accede a D1 mediante un binding `DB`. Todas las escrituras y las comprobaciones de permisos suceden en el Worker. No hace falta un servidor de aplicaciones aparte.

| Ruta | Acceso | Función |
| --- | --- | --- |
| `/` | Público | Carteles publicados. |
| `/partidos`, `/partidos/:fecha` | Público | Histórico y ficha por fecha. |
| `/clasificacion` | Público | Clasificación acumulada. |
| `/login`, `/admin` | Directo / protegido | Inicio de sesión y panel. |
| `/api/…` | Según operación | Lecturas públicas de datos publicados; escrituras solo con sesión de administrador. |

La propuesta para las fotos es reescalar y eliminar los metadatos de las fotos en el navegador, validar el formato y el tamaño en el Worker, y guardar en D1 únicamente las miniaturas (no los originales). Se servirán con URLs versionadas y caché. Así el administrador puede subir y cambiar fotos sin subir archivos a GitHub ni necesitar un servicio de almacenamiento adicional en la primera versión. La API y las fotos accesibles desde la app son públicas; en producción solo se cargarán nombres visibles y retratos acordados para ese uso. Capturas, imágenes de referencia y datos reales no forman parte del repo.

### Arranque del entorno

1. Crear el proyecto del Worker con Wrangler y definir el directorio de recursos estáticos y el binding `DB`.
2. Crear la base con `npx wrangler d1 create mohakings-app`. Versionar las migraciones SQL y probarlas primero con `npx wrangler d1 migrations apply DB --local` y `npx wrangler dev`, usando datos ficticios.
3. Aplicar las migraciones con `npx wrangler d1 migrations apply DB --remote`, configurar los secretos de administración con `wrangler secret put` y desplegar con `npx wrangler deploy`.
4. Verificar el flujo público y el privado en `https://mohakings-app.<subdominio>.workers.dev`, incluida la ruta `/login`. El subdominio real depende de la cuenta. Dejar la integración automática con GitHub como opción posterior; no hace falta para arrancar.

### Coste

Objetivo: **0 € de infraestructura**, manteniendo Workers y D1 en sus modalidades gratuitas y usando `workers.dev` sin comprar un dominio. Para una convocatoria y un resultado por semana el volumen previsto es pequeño. Se evitarán las consultas repetitivas, se paginará el historial si crece y se vigilarán las cuotas de peticiones, CPU, filas de D1 y almacenamiento; el objetivo de coste depende de mantenerse dentro de esos límites. No se propone activar planes de pago.

Cuotas gratuitas consultadas: **100.000 peticiones al Worker por día y 10 ms de CPU por petición**; los archivos servidos directamente como recursos estáticos no cuentan como invocaciones del Worker. En D1: **5 millones de filas leídas y 100.000 escritas al día**, con **500 MB por base de datos**. Estas cuotas son de la plataforma, no un presupuesto reservado para la app.

Referencias oficiales: [límites de Workers](https://developers.cloudflare.com/workers/platform/limits/), [precios de D1](https://developers.cloudflare.com/d1/platform/pricing/), [límites de D1](https://developers.cloudflare.com/d1/platform/limits/), [recursos estáticos](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/), [subdominio workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/).

## 6. Dirección visual

### Qué tomamos de las capturas de Sofascore

- **Jerarquía del resultado.** Fecha discreta, marcador grande y centrado entre los dos escudos. En el resumen, cada equipo tiene su propia columna, con sus goleadores y debajo sus tarjetas. Se muestran recuentos, no minutos que no se hayan registrado.
- **Un campo que se lee de arriba abajo.** Las líneas del terreno ayudan a situar las posiciones sin competir con las caras. En MohaKings, Blanco ocupa la mitad superior y Negro la inferior, con los delanteros cerca del centro. Se mantienen las cuatro filas por lado: portero, defensas, centrocampistas y delantero.
- **La cara como referencia.** Retrato circular, nombre debajo y la cifra elegida justo bajo el nombre, sin cambiar el tamaño de la ficha al alternar **Puntos**, **Puntos Totales** y **Valor**. Los iconos de tarjeta quedan arriba a la izquierda; balón y bota, arriba a la derecha, con un contador si corresponde.

### Propuesta propia para MohaKings

La maqueta utiliza fondo ciruela oscuro, acentos de fucsia y naranja y un degradado de atardecer con silueta urbana en las fichas de partido. La tipografía **Saira Condensed 900** en mayúsculas, con relleno crema y contorno oscuro, traslada el estilo de los carteles a los titulares, el marcador y los nombres de los jugadores. Los controles y los datos pequeños conservan la sans serif de sistema. El césped mantiene líneas discretas y verde oscuro para que los retratos y las cifras destaquen. No se copia la escala de notas por colores de Sofascore. Blanco y Negro se identifican también por nombre y escudo, y los sucesos por icono, no solo por color.

Se mantiene la barra inferior de MohaKings, sin añadir las pestañas intermedias, los filtros extra ni los botones de la referencia. Las capturas son referencias privadas y no se incorporan al repositorio ni a la app.

### Qué tomamos de los carteles de MohaKings

- **Convocatoria:** el cartel funciona como anuncio. La fecha se muestra encima del cartel. Si se quiere indicar la hora o el lugar en Inicio, se incluyen en el propio cartel.
- **Alineación previa y puntos:** las dos piezas mantienen la misma formación y los mismos nombres; la segunda añade las cifras bajo cada jugador. La app conserva esa continuidad en vertical. Los puntos pueden superar 10 y no son una nota de rendimiento de Sofascore. Un **0** registrado es distinto de un dato no disponible.
- **Identidad:** explorar escudos propios con un toro para Negro y un águila para Blanco, como en la alineación de referencia. Los violetas y naranjas de atardecer pueden concentrarse en el encabezado del resultado; el campo y la clasificación conservan un fondo más sobrio para que manden los nombres y los números.

Esta es una propuesta para contrastar con la maqueta local; no se trasladan los carteles, los logotipos ajenos ni los retratos reales a la interfaz.

## 7. Comprobaciones de la primera versión

- Una persona sin cuenta ve la convocatoria publicada, abre el resultado anterior y consulta la clasificación. No puede ver borradores ni editar.
- El administrador entra por `/login`, crea un jugador con foto, publica dos alineaciones de ocho y anota el resultado. Un jugador puede salir con Blanco en un partido y con Negro en el siguiente sin romper su historial.
- Al corregir un resultado ya publicado, cambian el marcador, su ficha y los totales correspondientes sin duplicar participaciones.
- En móvil se distinguen las 16 posiciones, se ven los iconos de goles, asistencias y tarjetas, y el selector cambia la cifra bajo cada jugador sin desplazar el campo.
