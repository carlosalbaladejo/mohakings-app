# MohaKings League

Web app de fútbol para consultar convocatorias, resultados y clasificación. El panel de administración permite gestionar jugadores, alineaciones y estadísticas de cada partido.

## Estado

Este repositorio, **mohakings-app**, contiene la maqueta local y la implementación para Cloudflare Workers + D1. La maqueta y el Worker mantienen bases separadas.

- [Documento de diseño](docs/diseno.md): pantallas, administración, modelo de datos y propuesta de despliegue con Cloudflare Workers y D1.
- Pendiente: validar en móvil la dirección de arte y definir la fórmula del valor de mercado.

El repositorio no incluye nombres, fotos ni estadísticas reales de jugadores, capturas de convocatorias o credenciales.

## Maqueta local

Con Node.js 24 o posterior y sin instalar dependencias:

```bash
node preview/server.mjs
```

Abrir `http://127.0.0.1:8137/`. Para verla en un móvil de la misma red, añadir la IPv4 privada del equipo a `MOHAKINGS_BIND` (lista de direcciones separadas por comas) y abrir esa dirección en el móvil con el puerto `8137`. Puede cambiarse el puerto con `MOHAKINGS_PORT`.

En `/login` se pueden publicar convocatorias y alineaciones por separado: fecha, ocho jugadores de Blanco, ocho de Negro y un cartel JPG, PNG o WebP. Para publicar Puntos, se elige un partido del historial o la fecha de una alineación publicada. Al tocar un jugador en el campo se abren sus estadísticas: goles, asistencias, tarjetas, puntos y retraso. En el mismo cuadro se puede sustituir por otro jugador disponible o dar de alta a uno nuevo. El alta se guarda al publicar o al guardar la corrección del resultado. En **Jugadores** se editan el nombre y la foto.

Inicio muestra las publicaciones de más nueva a más antigua por orden de publicación, independientemente de la fecha del partido que figura encima del cartel. Al tocar cualquier imagen se abre el cartel ampliado. Solo el encabezado de Puntos enlaza a `/partidos/<fecha>`. Si no se ha subido ningún cartel, Inicio no muestra publicaciones.

La maqueta conserva tres resultados ficticios. El selector cambia las cifras de los jugadores y el resumen junto al escudo de cada equipo. Los retratos son generados; el partido de ejemplo 5–4 incluye valores de mercado de prueba, sin aplicar una fórmula.

La clasificación ofrece Puntos, Goles, Asistencias y puntos en las cuatro posiciones. Los puntos por posición cuentan únicamente los partidos jugados ahí. Los acumulados importados se guardan por separado y no inventan goles ni asistencias por partido.

En el directorio de estado local, `league-archive.json` y `archive-media/` pueden contener una copia privada del histórico. Sin ese archivo, la maqueta utiliza datos ficticios. El repositorio y GitHub Pages no incluyen la base de datos ni datos reales; Pages usa solamente ejemplos inventados.

En **Publicaciones → Genérica**, el administrador puede publicar un título, texto e imagen sin asociarlos a ningún partido. Inicio muestra esos tres elementos en ese orden.

El selector **Publicación existente** permite editar o borrar los carteles publicados desde el panel. Editar no cambia el orden en Inicio; borrar un cartel de Puntos no borra el resultado del partido. Al publicar Puntos hay que elegir un MVP. Se puede conceder, además, un único premio adicional del partido, incluso al mismo jugador.

El servidor genera la contraseña local la primera vez y la guarda en `~/.local/state/mohakings-preview/admin-password`. La base SQLite de la maqueta queda junto a ella, fuera del repositorio. Usa `MOHAKINGS_STATE_DIR` para aislar las pruebas. El acceso de la maqueta es solo local; no es la autenticación prevista para Cloudflare.

## Cloudflare Workers

El Worker sirve la web en el mismo origen que la API. D1 guarda resultados, publicaciones, jugadores, imágenes y sesiones. El inicio de sesión exige una contraseña nueva y las modificaciones de estadísticas y publicaciones se guardan en un lote atómico de D1. La migración inicial crea 24 fichas editables sin resultados ni carteles de ejemplo; no importa automáticamente la maqueta ni el cartel de clasificación.

## Pruebas y despliegue

Ejecuta `npm test`. Para probar también el contrato HTTP del Worker, usa una D1 desechable y el siguiente servidor local:

```bash
mohakings_test_state=$(mktemp -d)
npx --yes wrangler@4.170.0 d1 migrations apply DB --local --persist-to "$mohakings_test_state"
mohakings_test_hash=$(printf '%s' 'fictional-test-password' | sha256sum | cut -d' ' -f1)
npx --yes wrangler@4.170.0 dev --local --persist-to "$mohakings_test_state" \
  --ip 127.0.0.1 --port 18138 --var "ADMIN_PASSWORD_HASH:$mohakings_test_hash"
```

En otra terminal, ejecuta `MOHAKINGS_TEST_WORKER_URL=http://127.0.0.1:18138 npm test`. Las pruebas crean publicaciones ficticias; no se ejecutan contra producción.

`wrangler.jsonc` tiene un ID de ejemplo para pruebas. Para producción, usa una copia ignorada por Git llamada `wrangler.production.jsonc`, con el ID de la D1 de destino. Tras pasar las pruebas, aplica solo las migraciones de esquema con `npx --yes wrangler@4.170.0 d1 migrations apply DB --remote -c wrangler.production.jsonc` y despliega con `npx --yes wrangler@4.170.0 deploy -c wrangler.production.jsonc`. Las cargas de datos reales se ejecutan por separado, con archivos fuera del repositorio y solo cuando se autoricen.

Para un despliegue nuevo, sustituye el ID de D1 por el de la nueva base y pasa un archivo privado a `deploy --secrets-file`. El archivo debe definir `ADMIN_PASSWORD_HASH`: el SHA-256 hexadecimal de una contraseña aleatoria de al menos 192 bits, distinta de la local. Guarda la contraseña original fuera del repositorio. Los despliegues ordinarios conservan el secreto ya configurado.
