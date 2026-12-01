<p align="center"><img src="docs/cover.png" alt="Buscacorreos" width="100%"></p>

# Buscacorreos

Extensión de Chrome/Edge que encuentra el correo publicado de la persona o negocio que estás viendo (perfil de red social o su web), le pone un nivel de confianza y nunca se inventa una dirección.

![Licencia MIT](https://img.shields.io/badge/licencia-MIT-38bdf8)
![JavaScript](https://img.shields.io/badge/JavaScript-ES2022-f7df1e)
![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-4285f4)
![Estado](https://img.shields.io/badge/estado-funcional-22c55e)

## Qué hace

- Lee lo que ves en la pestaña (bio del perfil, texto de la página) y saca correos, incluidos los escritos para esquivar bots: `nombre [at] dominio [dot] com`, `(arroba)`, `[punto]`...
- Sigue el enlace de la bio (deshace redirecciones de Instagram, Linktree y similares) hasta la web de la persona y lee la portada y hasta 3 páginas de contacto, equipo, sobre nosotros o aviso legal. Respeta `robots.txt` y hace pausas entre lecturas.
- Clasifica cada correo: **alta** (en su propia bio o con nombre en su propia web), **media** (buzón general tipo `info@`, Gmail en su web, correo en un post) y **baja** (otro dominio o no verificado). Descarta `noreply@`, buzones de privacidad, plantillas tipo `nombre@tudominio.com` y falsos positivos como `logo@2x.png`.
- Opcional: busca en Apollo (people match) con tu propia clave y un tope de créditos configurable. Nunca pide teléfonos ni correos personales.
- Guarda leads y los exporta a CSV separado por `;` (se abre bien en Excel).

## Capturas

Todas salen de `npm run demo`, que carga la extensión de verdad en Chromium contra una web de ejemplo inventada.

| Resultado en el popup | Leads guardados |
|---|---|
| ![Resultado](docs/screenshots/01-popup-resultado.png) | ![Guardados](docs/screenshots/02-popup-guardados.png) |

| Web de ejemplo (inventada) | Opciones (Apollo) |
|---|---|
| ![Web de ejemplo](docs/screenshots/03-web-ejemplo.png) | ![Opciones](docs/screenshots/04-opciones.png) |

## Arquitectura

```mermaid
flowchart LR
  P[popup.js] -- chrome.scripting --> T[Pestaña activa: bio, enlaces, texto]
  P --> F[finder.js]
  F -- fetch + robots.txt --> W[Web de la persona: portada y páginas de contacto]
  F -. opcional .-> A[Apollo people/match]
  P --> S[(chrome.storage.local: leads, clave, créditos)]
  O[options.js] --> S
```

- `popup.js`: inyecta una función en la pestaña para leer nombre, bio y enlaces; muestra el resultado, guarda leads y exporta CSV.
- `finder.js`: la lógica pura (extraer y limpiar correos, dominios, redes sociales, clasificar confianza) y el recorrido por la web con `robots.txt`. Es un módulo ES sin dependencias, por eso se prueba con `node --test` sin navegador.
- `options.js`: clave de Apollo, tope de créditos y contador de gasto.

## Tecnologías

- JavaScript (módulos ES), Chrome Extensions Manifest V3 (`activeTab`, `scripting`, `storage`)
- Node.js `node:test` para las pruebas unitarias
- Playwright (Chromium) para la demo de extremo a extremo y las capturas

## Puesta en marcha

Requisitos: Chrome o Edge. Para las pruebas y la demo, Node.js 18 o superior.

### Instalar la extensión

1. Clona el repositorio: `git clone https://github.com/pau-olive/buscacorreos.git`
2. Abre `chrome://extensions` (o `edge://extensions`) y activa **Modo de desarrollador**.
3. Pulsa **Cargar descomprimida** y elige la carpeta del repositorio.
4. Fíjala en la barra (icono del puzle, chincheta).

No necesita ninguna configuración. Apollo es opcional: si quieres usarlo, pega tu clave en **Opciones** (icono del engranaje del popup).

### Pruebas y modo demo

```bash
npm install
npx playwright install chromium
npm test          # pruebas de la lógica de finder.js
npm run demo      # demo de extremo a extremo sin ventana (añade -- --ver para verla)
```

La demo levanta un servidor local con una web inventada (`demo/sitio/`, dominio reservado `.test` que no existe en Internet), carga la extensión en Chromium, pulsa **Buscar correo**, comprueba que la clasificación es la esperada y regenera las capturas de `docs/screenshots/`.

## Uso

1. Abre el perfil (Instagram, LinkedIn, TikTok, X, YouTube, Facebook) o la web de la persona o negocio.
2. Pulsa el icono de la extensión. El popup rellena el nombre y la web detectados; puedes corregirlos.
3. **Buscar correo**: verás el mejor correo con su confianza y de dónde sale, y debajo los demás encontrados.
4. **Guardar lead** y, en la pestaña **Guardados**, **Exportar CSV**.

Salida de la demo:

```
OK    lee el nombre del negocio de la página
Principal: marta.ferran@panaderia-lumbre.test | otros: hola@panaderia-lumbre.test (media), soporte@estudio-pixel.test (baja)
OK    el correo con nombre de su propia web sale primero (confianza alta)
OK    el buzón general queda como confianza media
OK    el correo de otro dominio queda como confianza baja
OK    descarta buzones de privacidad/legal
OK    guarda el lead
Demo completada: todo bien. Capturas en docs/screenshots/
```

## Estructura del repositorio

```
manifest.json        Manifest V3
popup.html/.css/.js  Interfaz principal (buscar, guardados, exportar)
options.html/.js     Clave de Apollo y tope de créditos
finder.js            Lógica de búsqueda y clasificación (módulo ES puro)
icons/               Iconos de la extensión
test/                Pruebas unitarias (node --test)
scripts/demo.mjs     Demo de extremo a extremo con Playwright
demo/sitio/          Web de ejemplo inventada para la demo
docs/                Portada y capturas
```

## Decisiones técnicas

- **Nunca inventar direcciones.** Nada de generar `nombre.apellido@dominio` y "verificarlo": solo se devuelven correos que alguien ha publicado, con la fuente enlazada. Si no hay, lo dice.
- **Confianza explicable.** Cada correo lleva su nivel y una frase de por qué (bio propia, web propia con nombre, buzón general, otro dominio), para que quien lo use decida.
- **Lógica separada del navegador.** `finder.js` no toca APIs de Chrome, así se prueba con `node --test` en milisegundos, y el popup solo orquesta.
- **Lectura educada.** Respeta `robots.txt`, limita a portada más 3 páginas relevantes y espera entre lecturas; no envía cookies (`credentials: "omit"`).
- **Demo con dominios `.test`.** La prueba E2E resuelve `*.test` al servidor local con `--host-resolver-rules`, así la extensión hace sus `fetch` reales sin salir a Internet. El popup acepta `?tab=ID` para que Playwright lo apunte a una pestaña concreta.

## Estado y siguientes pasos

Funcional y en uso personal. Pendiente:

- Publicarla en la Chrome Web Store (ahora se instala en modo desarrollador).
- Leer páginas renderizadas con JavaScript (ahora lee el HTML que devuelve el servidor).
- Un correo publicado sigue siendo un dato personal: úsalo con base legal (RGPD).

## Licencia

MIT. Ver [LICENSE](LICENSE).

## Autor

Pau Olivé - https://pau-olive.github.io - https://github.com/pau-olive
