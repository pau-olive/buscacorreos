// Pruebas de la lógica pura de finder.js (sin navegador ni red). Ejecutar: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { emailsIn, cleanEmail, baseDomain, hostOf, isSocial, platformOf, unwrapLink, splitName, findFor } from "../finder.js";

test("encuentra correos normales y escritos con [at] / [arroba]", () => {
  const t = "Escríbenos a hola@panaderia-lumbre.test o a marta.ferran [arroba] panaderia-lumbre [punto] test. Otro: ana (at) taller-sur (dot) test";
  assert.deepEqual(emailsIn(t), ["hola@panaderia-lumbre.test", "marta.ferran@panaderia-lumbre.test", "ana@taller-sur.test"]);
});

test("descarta buzones basura, plantillas y falsos positivos", () => {
  assert.equal(cleanEmail("noreply@tienda-demo.test"), null);
  assert.equal(cleanEmail("privacidad@tienda-demo.test"), null);
  assert.equal(cleanEmail("nombre@tudominio.com"), null);
  assert.equal(cleanEmail("logo@2x.png"), null);
  assert.equal(cleanEmail("a1b2c3d4e5f60718293a@sentry.io"), null);
  assert.equal(cleanEmail("<Laura@Estudio-Norte.test>."), "laura@estudio-norte.test");
});

test("dominio base y host", () => {
  assert.equal(baseDomain("https://www.tienda.co.uk/x"), "tienda.co.uk");
  assert.equal(baseDomain("https://blog.panaderia-lumbre.test/"), "panaderia-lumbre.test");
  assert.equal(hostOf("https://www.instagram.com/demo"), "instagram.com");
});

test("reconoce redes sociales y deshace sus redirecciones", () => {
  assert.equal(isSocial("https://www.linkedin.com/in/demo"), true);
  assert.equal(platformOf("https://x.com/demo"), "X");
  assert.equal(platformOf("https://panaderia-lumbre.test"), "Web");
  assert.equal(unwrapLink("https://l.instagram.com/?u=https%3A%2F%2Fpanaderia-lumbre.test%2F&e=1"), "https://panaderia-lumbre.test/");
  assert.equal(unwrapLink("https://panaderia-lumbre.test/contacto"), "https://panaderia-lumbre.test/contacto");
});

test("separa nombre y apellidos solo si parecen un nombre real", () => {
  assert.deepEqual(splitName("Marta Ferrán Solé"), { first: "Marta", last: "Ferrán Solé" });
  assert.equal(splitName("PanaderiaLumbre"), null);
  assert.equal(splitName("La Lumbre 2019"), null);
});

test("findFor: correo en la bio = confianza alta, sin tocar la red", async () => {
  const r = await findFor({ bio: "Pan de masa madre. Encargos: marta [at] panaderia-lumbre [dot] test", profileUrl: "https://www.instagram.com/demo" });
  assert.equal(r.email, "marta@panaderia-lumbre.test");
  assert.equal(r.confidence, "high");
});

test("findFor: sin correo publicado no inventa ninguno", async () => {
  const r = await findFor({ bio: "Fotógrafa en Valencia. Reservas por mensaje directo.", profileUrl: "https://www.instagram.com/demo" });
  assert.equal(r.email, "");
  assert.ok(r.notes.length > 0);
});

test("findFor: un enlace a otra red social o a una tienda compartida no se lee", async () => {
  const r = await findFor({ bio: "", website: "https://www.etsy.com/shop/demo" });
  assert.equal(r.email, "");
  assert.match(r.notes.join(" "), /web compartida/);
});
