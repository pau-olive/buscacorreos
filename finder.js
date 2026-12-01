// Lógica de búsqueda de correos, portada del email-finder de la skill Lead Finder.
// Nunca se inventa una dirección (nada de nombre.apellido@): si no está publicada, se deja en blanco.

const SOCIAL_HOSTS = new Set(["facebook.com", "instagram.com", "linkedin.com", "twitter.com", "x.com", "youtube.com", "youtu.be",
  "tiktok.com", "threads.net", "pinterest.com", "fb.com", "wa.me", "whatsapp.com", "t.me", "snapchat.com", "google.com",
  "goo.gl", "apple.com", "spotify.com", "medium.com", "github.com"]);
const LINK_IN_BIO = new Set(["linktr.ee", "beacons.ai", "linkin.bio", "stan.store", "bio.link", "lnk.bio", "campsite.bio",
  "taplink.cc", "hoo.be", "solo.to", "msha.ke", "carrd.co"]);
const SHOP_HOSTS = new Set(["etsy.com", "amazon.com", "amazon.es", "ebay.com", "calendly.com", "square.site", "gofundme.com", "patreon.com"]);
const FREE_MAIL = new Set(["gmail.com", "yahoo.com", "yahoo.es", "hotmail.com", "hotmail.es", "outlook.com", "outlook.es", "aol.com",
  "icloud.com", "proton.me", "protonmail.com", "live.com", "msn.com", "comcast.net", "me.com", "gmx.com", "gmx.es"]);
const JUNK_LOCAL = new Set(["abuse", "admin", "administrator", "billing", "careers", "compliance", "dmca", "donotreply", "do-not-reply",
  "hostmaster", "hr", "jobs", "legal", "mailer-daemon", "no-reply", "noreply", "postmaster", "press", "privacy",
  "recruiting", "root", "security", "spam", "webmaster", "rgpd", "lopd", "privacidad"]);
const GENERIC_LOCAL = new Set(["contact", "contacto", "hello", "hola", "help", "info", "informacion", "inquiries", "enquiries", "mail",
  "office", "oficina", "reception", "sales", "ventas", "comercial", "service", "support", "soporte", "team", "equipo", "orders",
  "pedidos", "bookings", "booking", "reservas", "studio", "shop", "tienda", "administracion", "atencion", "clientes"]);
const JUNK_DOMAIN_PARTS = ["sentry", "wixpress", "example.", "domain.com", "email.com", "yourdomain", "mysite", "godaddy", "schema.org", "dominio.com", "tudominio"];
const EMAIL_RX = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}/g;
const EMAIL_FULL = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}$/;
const AT_RX = /([A-Za-z0-9._%+-]+)\s*[\[(]\s*(?:at|arroba)\s*[\])]\s*([A-Za-z0-9-]+)\s*[\[(]\s*(?:dot|punto)\s*[\])]\s*([A-Za-z]{2,24})(?![A-Za-z])/gi;
const SUBPAGE_RX = /contact|contacto|about|sobre|quienes|nosotros|team|equipo|work-with|hire|book|connect|aviso-legal|legal/i;
const RANK = { high: 0, medium: 1, low: 2, "": 3 };
const PAUSE_MS = 1000;
const MAX_BYTES = 1500000;

export const CONF_ES = { high: "alta", medium: "media", low: "baja", checked: "revisada", "": "—" };

export function hostOf(url) {
  try {
    let h = new URL(url).hostname.toLowerCase();
    return h.startsWith("www.") ? h.slice(4) : h;
  } catch { return ""; }
}

export function baseDomain(urlOrHost) {
  const host = urlOrHost.includes("/") ? hostOf(urlOrHost) : urlOrHost.toLowerCase().replace(/^www\./, "");
  const parts = host.split(".");
  if (parts.length >= 3 && parts.at(-1).length === 2 && ["co", "com", "org", "net", "ac", "gov", "gob", "edu"].includes(parts.at(-2))) {
    return parts.slice(-3).join(".");
  }
  return parts.length >= 2 ? parts.slice(-2).join(".") : host;
}

export function isSocial(url) { return SOCIAL_HOSTS.has(baseDomain(url)); }

export function platformOf(url) {
  const d = baseDomain(url);
  return { "instagram.com": "Instagram", "tiktok.com": "TikTok", "linkedin.com": "LinkedIn", "facebook.com": "Facebook",
    "x.com": "X", "twitter.com": "X", "youtube.com": "YouTube" }[d] || "Web";
}

// Las redes envuelven los enlaces externos en redirecciones: l.instagram.com/?u=..., l.facebook.com/l.php?u=..., etc.
export function unwrapLink(href) {
  try {
    const u = new URL(href);
    if (isSocial(href) || hostOf(href).startsWith("l.")) {
      for (const k of ["u", "url", "q", "target", "redirect", "dest"]) {
        const v = u.searchParams.get(k);
        if (v && /^https?:\/\//i.test(v)) return v;
      }
    }
  } catch { /* nada */ }
  return href;
}

function privateHost(host) {
  if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal") || !host.includes(".")) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const [a, b] = host.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || a >= 224;
  }
  return host.includes(":"); // IPv6 literal
}

export function cleanEmail(raw) {
  let addr = raw.trim().replace(/^[.,;:<>()[\]]+|[.,;:<>()[\]]+$/g, "").toLowerCase().split("?")[0];
  try { addr = decodeURIComponent(addr); } catch { /* nada */ }
  if (!EMAIL_FULL.test(addr)) return null;
  const [local, domain] = addr.split("@");
  if (JUNK_LOCAL.has(local) || /^(noreply|no-reply|donotreply)/.test(local)) return null;
  if (JUNK_DOMAIN_PARTS.some((p) => domain.includes(p)) || /\.(png|jpe?g|gif|webp|svg|css|js)$/.test(addr)) return null;
  if (/^[a-f0-9]{16,}$/.test(local) || ["name", "user", "yourname", "email", "you", "firstname.lastname", "first.last", "nombre", "tunombre", "usuario"].includes(local)) return null;
  return addr;
}

export function emailsIn(text) {
  const found = [...(text || "").matchAll(EMAIL_RX)].map((m) => m[0]);
  for (const m of (text || "").matchAll(AT_RX)) found.push(`${m[1]}@${m[2]}.${m[3]}`);
  const out = [];
  for (const f of found) {
    const e = cleanEmail(f);
    if (e && !out.includes(e)) out.push(e);
  }
  return out;
}

function gradeOnSite(addr, site) {
  const [local, domain] = addr.split("@");
  if (FREE_MAIL.has(domain)) return ["medium", "correo gratuito (tipo Gmail) publicado en su web"];
  if (baseDomain(domain) !== baseDomain(site)) return ["low", "está en su web pero es de otro dominio: puede ser de otra persona (proveedor, agencia…)"];
  if (GENERIC_LOCAL.has(local)) return ["medium", "buzón general de su propia web: llega al negocio, quizá no a la persona"];
  return ["high", "correo con nombre en su propia web"];
}

// ---------------------------------------------------------------- lectura de webs

const robotsCache = new Map();

async function robotsOk(url) {
  const u = new URL(url);
  const root = `${u.protocol}//${u.host}`;
  if (!robotsCache.has(root)) {
    let rules = [];
    try {
      const r = await fetch(root + "/robots.txt", { credentials: "omit", signal: AbortSignal.timeout(10000) });
      if (r.ok) {
        let applies = false;
        for (const raw of (await r.text()).split(/\r?\n/)) {
          const line = raw.split("#")[0].trim();
          const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
          if (!m) continue;
          const key = m[1].toLowerCase(), val = m[2].trim();
          if (key === "user-agent") applies = val === "*";
          else if (applies && key === "disallow" && val) rules.push(["d", val]);
          else if (applies && key === "allow" && val) rules.push(["a", val]);
        }
      }
    } catch { /* sin robots.txt: se permite */ }
    robotsCache.set(root, rules);
  }
  const path = u.pathname + u.search;
  let best = null;
  for (const [kind, p] of robotsCache.get(root)) {
    const rx = new RegExp("^" + p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));
    if (rx.test(path) && (!best || p.length > best[1].length || (p.length === best[1].length && kind === "a"))) best = [kind, p];
  }
  return !best || best[0] === "a";
}

export function parsePage(html, url) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const mailtos = [], links = [];
  for (const a of doc.querySelectorAll("a[href]")) {
    const href = a.getAttribute("href").trim();
    if (/^mailto:/i.test(href)) { try { mailtos.push(decodeURIComponent(href.slice(7).split("?")[0])); } catch { mailtos.push(href.slice(7).split("?")[0]); } }
    else if (!/^(tel:|javascript:|#)/i.test(href)) { try { links.push(new URL(href, url).href); } catch { /* nada */ } }
  }
  doc.querySelectorAll("script,style,noscript,template").forEach((n) => n.remove());
  const text = (doc.body ? doc.body.textContent : "").replace(/\s+/g, " ");
  return { url, text, links, mailtos };
}

async function readPage(url) {
  const host = new URL(url).hostname.toLowerCase();
  if (privateHost(host)) throw new Error("es una dirección privada o local, no se lee");
  if (isSocial(url)) throw new Error("es una red social, no se lee automáticamente");
  if (!(await robotsOk(url))) throw new Error("su robots.txt no permite leerla");
  let r;
  try {
    r = await fetch(url, { credentials: "omit", redirect: "follow", signal: AbortSignal.timeout(25000), headers: { Accept: "text/html,*/*;q=0.5" } });
  } catch (e) { throw new Error("no responde (" + (e.name === "TimeoutError" ? "tiempo agotado" : "error de red") + ")"); }
  if (!r.ok) throw new Error("respondió con error " + r.status);
  const ctype = r.headers.get("content-type") || "";
  if (ctype && !/html|text/i.test(ctype)) throw new Error("no es una página web");
  const html = (await r.text()).slice(0, MAX_BYTES);
  return parsePage(html, r.url || url);
}

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

// person: { bio, profileUrl, website, mentions:[{text, sourceUrl}], homePage? (página ya leída de la pestaña) }
export async function findFor(person, onStep = () => {}) {
  const notes = [];
  const candidates = []; // [conf, addr, source, why]
  for (const addr of emailsIn(person.bio || "")) candidates.push(["high", addr, person.profileUrl || "perfil", "escrito en su propio perfil o bio"]);
  for (const m of person.mentions || []) for (const addr of emailsIn(m.text || "")) candidates.push(["medium", addr, m.sourceUrl || "", "escrito en uno de sus posts o comentarios"]);

  let site = (person.website || "").trim();
  let home = null;
  if (site) {
    if (!site.includes("://")) site = "https://" + site;
    const dom = baseDomain(site);
    if (SOCIAL_HOSTS.has(dom)) { notes.push("su enlace lleva a otra red social, que no se lee"); site = ""; }
    else if (SHOP_HOSTS.has(dom)) { notes.push(`su enlace lleva a ${dom}, una web compartida, no la suya`); site = ""; }
    else if (LINK_IN_BIO.has(dom)) {
      onStep("Leyendo su página de enlaces " + dom + "…");
      try {
        const hub = person.homePage && hostOf(person.homePage.url) === hostOf(site) ? person.homePage : await readPage(site);
        notes.push("seguí su página de enlaces " + site);
        const own = hub.links.map(unwrapLink).filter((l) => /^https?:/i.test(l) && ![...SOCIAL_HOSTS, ...LINK_IN_BIO, ...SHOP_HOSTS].includes(baseDomain(l)));
        for (const addr of emailsIn(hub.mailtos.join(" ") + " " + hub.text)) candidates.push(["medium", addr, hub.url, "en su página de enlaces"]);
        if (!own.length) { notes.push("su página de enlaces no lleva a una web propia"); site = ""; }
        else { site = own[0]; await sleep(PAUSE_MS); }
      } catch (e) { notes.push("no pude leer su página de enlaces: " + e.message); site = ""; }
    }
    if (site) {
      if (person.homePage && baseDomain(person.homePage.url) === baseDomain(site)) home = person.homePage;
      else {
        onStep("Leyendo " + hostOf(site) + "…");
        try { home = await readPage(site); } catch (e) { notes.push("no pude leer su web: " + e.message); }
      }
    }
  }

  if (home && site) {
    const pages = [home];
    const subs = [];
    for (const link of home.links) {
      try {
        if (baseDomain(link) === baseDomain(site) && SUBPAGE_RX.test(new URL(link).pathname)) {
          const clean = link.split("#")[0];
          if (!subs.includes(clean) && clean.replace(/\/$/, "") !== site.replace(/\/$/, "") && clean.replace(/\/$/, "") !== home.url.replace(/\/$/, "")) subs.push(clean);
        }
      } catch { /* nada */ }
    }
    for (const sub of subs.slice(0, 3)) {
      await sleep(PAUSE_MS);
      onStep("Leyendo " + new URL(sub).pathname + "…");
      try { pages.push(await readPage(sub)); } catch { /* sigue */ }
    }
    for (const p of pages) for (const addr of emailsIn(p.mailtos.join(" ") + " " + p.text)) {
      const [conf, why] = gradeOnSite(addr, site);
      candidates.push([conf, addr, p.url, why]);
    }
  }

  candidates.sort((a, b) => RANK[a[0]] - RANK[b[0]]);
  const result = { email: "", confidence: "", source: "", why: "", website: site, others: [], notes };
  if (candidates.length) {
    const [conf, addr, src, why] = candidates[0];
    Object.assign(result, { email: addr, confidence: conf, source: src, why });
    const seen = new Map();
    for (const c of candidates) if (c[1] !== addr && !seen.has(c[1])) seen.set(c[1], { email: c[1], confidence: c[0], source: c[2], why: c[3] });
    result.others = [...seen.values()];
  } else if (!notes.length) {
    notes.push(site ? "no hay ningún correo publicado en su web" : "no hay ningún correo publicado en su perfil ni web enlazada");
  }
  return result;
}

// ---------------------------------------------------------------- Apollo (opcional, con la clave del usuario)

export function splitName(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return null;
  const ok = (s) => /^[\p{L}][\p{L}'.-]*$/u.test(s);
  if (!parts.every(ok)) return null;
  return { first: parts[0], last: parts.slice(1).join(" ") };
}

export async function apolloMatch(key, q) {
  const body = { first_name: q.first, last_name: q.last, reveal_personal_emails: false, reveal_phone_number: false };
  if (q.domain) body.domain = baseDomain(q.domain);
  if (q.organization) body.organization_name = q.organization;
  if (q.linkedin) body.linkedin_url = q.linkedin.replace(/\/$/, "");
  let r;
  try {
    r = await fetch("https://api.apollo.io/api/v1/people/match", {
      method: "POST", credentials: "omit",
      headers: { "x-api-key": key, "Content-Type": "application/json", "Cache-Control": "no-cache" },
      body: JSON.stringify(body), signal: AbortSignal.timeout(60000),
    });
  } catch { throw new Error("No pude conectar con Apollo. Revisa la conexión."); }
  const msgs = {
    401: "Apollo rechaza la clave. Cópiala otra vez en Opciones.",
    403: "Esta clave no puede usar People Enrichment. Edítala en Apollo y marca People Enrichment (o hazla master key). Una cuenta gratis necesita correo de empresa.",
    402: "Apollo dice que no quedan créditos o que el plan no lo permite.",
    422: "Apollo dice que no quedan créditos o que el plan no lo permite.",
    429: "Demasiadas peticiones a Apollo. Espera un minuto.",
  };
  if (!r.ok) throw new Error(msgs[r.status] || (r.status >= 500 ? "Apollo tiene un problema. Prueba en unos minutos." : "Apollo rechazó la petición (" + r.status + ")."));
  const data = await r.json();
  const m = data.person;
  if (!m || !m.email) return null;
  if (body.linkedin_url && m.linkedin_url) {
    const tail = (s) => s.replace(/\/$/, "").split("/").pop().toLowerCase();
    if (tail(m.linkedin_url) !== tail(body.linkedin_url)) return null;
  } else if (m.last_name && m.last_name.toLowerCase() !== q.last.toLowerCase()) return null;
  const status = String(m.email_status || "").toLowerCase();
  const conf = String(m.match_confidence || "").toLowerCase();
  if (conf === "none") return null;
  let grade;
  if (status !== "verified") grade = ["low", `Apollo lo tiene como «${status || "no verificado"}»: puede ser una suposición por patrón. Revísalo antes de usarlo`];
  else if (conf === "high" || conf === "") grade = ["high", "Apollo lo ha verificado y la persona coincide con seguridad alta"];
  else if (conf === "medium") grade = ["medium", "Apollo lo ha verificado, pero la coincidencia con la persona es media"];
  else grade = ["low", "Apollo lo ha verificado, pero la coincidencia con la persona es baja"];
  return { email: m.email, confidence: grade[0], why: grade[1], source: "Apollo",
    title: m.title || "", company: (m.organization && m.organization.name) || "", linkedin: m.linkedin_url || "" };
}

export async function apolloHealth(key) {
  const r = await fetch("https://api.apollo.io/api/v1/auth/health", { headers: { "x-api-key": key, "Cache-Control": "no-cache" }, credentials: "omit" });
  if (r.status === 403) return { ok: true, msg: "Apollo conoce la clave (no tiene permiso para la comprobación, pero vale si tiene People Enrichment)." };
  if (!r.ok) return { ok: false, msg: "La clave no funciona (" + r.status + ")." };
  const d = await r.json().catch(() => ({}));
  return d.is_logged_in === false ? { ok: false, msg: "Apollo no reconoce la clave." } : { ok: true, msg: "Clave correcta. Esta comprobación no gasta créditos." };
}
