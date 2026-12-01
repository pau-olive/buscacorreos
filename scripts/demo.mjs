// Demo y prueba de extremo a extremo de la extensión.
// Sirve una web de ejemplo inventada (demo/sitio), carga la extensión en Chromium (Playwright),
// abre la web, pulsa "Buscar correo" en el popup, comprueba el resultado y guarda capturas en docs/screenshots/.
// Uso: npm run demo            (sin ventana)
//      npm run demo -- --ver   (con ventana, para verlo)
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = path.join(ROOT, "demo", "sitio");
const SHOTS = path.join(ROOT, "docs", "screenshots");
const HOST = "www.panaderia-lumbre.test"; // dominio .test reservado: nunca existe en Internet
const ver = process.argv.includes("--ver");

// 1) Servidor estático de la web de ejemplo
const TYPES = { ".html": "text/html; charset=utf-8", ".txt": "text/plain; charset=utf-8" };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  const file = path.join(SITE, path.normalize(p));
  if (!file.startsWith(SITE) || !fs.existsSync(file)) { res.writeHead(404); return res.end("no existe"); }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;

// 2) Chromium con la extensión cargada y los dominios .test apuntando al servidor local
// El ID de una extensión descomprimida sale del hash de su ruta absoluta.
const extId = [...crypto.createHash("sha256").update(ROOT).digest("hex").slice(0, 32)]
  .map((c) => String.fromCharCode(97 + parseInt(c, 16))).join("");
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "buscacorreos-demo-"));
const ctx = await chromium.launchPersistentContext(profile, {
  channel: "chromium", // el Chromium completo (el "headless shell" no carga extensiones)
  headless: !ver,
  args: [
    `--disable-extensions-except=${ROOT}`,
    `--load-extension=${ROOT}`,
    `--host-resolver-rules=MAP *.test 127.0.0.1:${port}`,
  ],
});

let ok = true;
const check = (cond, msg) => { console.log((cond ? "OK    " : "FALLO ") + msg); if (!cond) ok = false; };
try {
  fs.mkdirSync(SHOTS, { recursive: true });
  const web = await ctx.newPage();
  await web.setViewportSize({ width: 1100, height: 720 });
  await web.goto(`http://${HOST}/`);
  await web.screenshot({ path: path.join(SHOTS, "03-web-ejemplo.png") });

  // 3) Abrir el popup apuntando a la pestaña de la web (popup.html?tab=ID es el modo de pruebas)
  const popup = await ctx.newPage();
  await popup.setViewportSize({ width: 400, height: 640 });
  await popup.goto(`chrome-extension://${extId}/popup.html`);
  const tabId = await popup.evaluate(async (h) => (await chrome.tabs.query({ url: `*://${h}/*` }))[0].id, HOST);
  await popup.goto(`chrome-extension://${extId}/popup.html?tab=${tabId}`);
  await popup.waitForFunction(() => document.getElementById("nombre").value !== "");
  check((await popup.inputValue("#nombre")) === "Panadería La Lumbre", "lee el nombre del negocio de la página");

  await popup.click("#btnBuscar");
  await popup.waitForSelector("#resultado:not(.hidden)", { timeout: 60000 });
  await popup.click("#otrosBox summary");
  const principal = (await popup.textContent("#principal .email")) || "";
  const otros = await popup.$$eval("#otros li", (li) => li.map((x) => x.textContent));
  console.log("Principal:", principal, "| otros:", otros.map((o) => o.split("Copiar")[0].replace(/(alta|media|baja)$/, " ($1)")).join(", "));
  check(principal === "marta.ferran@panaderia-lumbre.test", "el correo con nombre de su propia web sale primero (confianza alta)");
  check(otros.some((o) => o.startsWith("hola@panaderia-lumbre.test") && o.includes("media")), "el buzón general queda como confianza media");
  check(otros.some((o) => o.startsWith("soporte@estudio-pixel.test") && o.includes("baja")), "el correo de otro dominio queda como confianza baja");
  check(!otros.some((o) => o.startsWith("privacidad@")), "descarta buzones de privacidad/legal");
  await popup.screenshot({ path: path.join(SHOTS, "01-popup-resultado.png"), fullPage: true });

  await popup.click("#btnGuardar");
  await popup.click('.tab[data-tab="guardados"]');
  await popup.waitForSelector("#lista li b");
  await popup.setViewportSize({ width: 400, height: 260 });
  check((await popup.textContent("#nGuardados")) === "1", "guarda el lead");
  await popup.screenshot({ path: path.join(SHOTS, "02-popup-guardados.png") });

  const opts = await ctx.newPage();
  await opts.setViewportSize({ width: 760, height: 620 });
  await opts.goto(`chrome-extension://${extId}/options.html`);
  await opts.screenshot({ path: path.join(SHOTS, "04-opciones.png") });
} catch (e) {
  console.error("FALLO", e.message);
  ok = false;
} finally {
  await ctx.close();
  server.close();
  fs.rmSync(profile, { recursive: true, force: true });
}
console.log(ok ? "Demo completada: todo bien. Capturas en docs/screenshots/" : "La demo ha fallado");
process.exit(ok ? 0 : 1);
