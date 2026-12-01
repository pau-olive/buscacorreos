import { findFor, emailsIn, isSocial, unwrapLink, baseDomain, hostOf, platformOf, splitName, apolloMatch, CONF_ES } from "./finder.js";

const $ = (id) => document.getElementById(id);
let ctx = null;      // lo leído de la pestaña
let result = null;   // resultado de la búsqueda gratis
let apollo = null;   // resultado de Apollo

// ---------------------------------------------------------------- leer la pestaña (se ejecuta dentro de la página)

function grabPage() {
  const meta = (p) => (document.querySelector(`meta[property="${p}"],meta[name="${p}"]`) || {}).content || "";
  const links = [], mailtos = [];
  for (const a of document.querySelectorAll("a[href]")) {
    const h = a.href || "";
    if (/^mailto:/i.test(h)) mailtos.push(h.slice(7).split("?")[0]);
    else if (/^https?:/i.test(h)) links.push(h);
  }
  const h1 = (document.querySelector("h1") || {}).innerText || "";
  return {
    url: location.href, title: document.title, ogTitle: meta("og:title"), ogDesc: meta("og:description") || meta("description"),
    h1: h1.trim().slice(0, 120), text: (document.body ? document.body.innerText : "").slice(0, 300000), links, mailtos,
  };
}

function guessName(p) {
  let n = p.ogTitle || p.h1 || p.title || "";
  n = n.split(/\s[|•·–—-]\s|\(@|\s@|\son (Instagram|TikTok)|:\s/)[0];
  n = n.replace(/\s*(\(@[^)]*\)|\| LinkedIn|- YouTube|on X|en X|\/ X)$/i, "").trim();
  return n.length > 80 ? "" : n;
}

async function init() {
  updateCount();
  const { apolloKey } = await chrome.storage.local.get("apolloKey");
  $(apolloKey ? "apollo" : "sinApollo").classList.remove("hidden");

  const forced = Number(new URLSearchParams(location.search).get("tab")); // solo para pruebas
  const [tab] = forced ? [await chrome.tabs.get(forced)] : await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/^https?:/.test(tab.url || "")) {
    $("pagina").textContent = "Abre el perfil (Instagram, LinkedIn, TikTok…) o la web de la persona o negocio, y vuelve a pulsar la extensión.";
    $("btnBuscar").disabled = true;
    return;
  }
  try {
    const [{ result: p }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: grabPage });
    ctx = p;
  } catch (e) {
    $("pagina").textContent = "No puedo leer esta pestaña (" + e.message + ").";
    $("btnBuscar").disabled = true;
    return;
  }
  ctx.social = isSocial(ctx.url);
  ctx.platform = platformOf(ctx.url);
  $("pagina").textContent = (ctx.social ? `Perfil de ${ctx.platform}: ` : "Web: ") + hostOf(ctx.url) + new URL(ctx.url).pathname.slice(0, 50);
  $("nombre").value = guessName(ctx);

  // Webs candidatas
  const sel = $("webSel");
  const opts = [];
  const linkHub = /^(linktr\.ee|beacons\.ai|linkin\.bio|stan\.store|bio\.link|lnk\.bio|campsite\.bio|taplink\.cc|hoo\.be|solo\.to|msha\.ke)$/.test(hostOf(ctx.url));
  if (!ctx.social) opts.push(linkHub ? ctx.url.split("?")[0] : new URL(ctx.url).origin + "/");
  // En redes, los enlaces que pone la persona van envueltos (l.instagram.com, youtube.com/redirect, t.co…):
  // esos van primero. Los del pie de página de la propia plataforma se descartan.
  const PLATFORM_JUNK = /^(meta\.com|meta\.ai|threads\.com|threads\.net|muse\.ai|messenger\.com|oculus\.com|bytedance\.com|capcut\.com|effecthouse\.com|tiktokv\.com|x\.ai|grok\.com|microsoft\.com|youtubekids\.com|withgoogle\.com|blog\.google|lnkd\.in)$/;
  const seen = new Set(opts.map(baseDomain));
  const wrapped = [], plain = [];
  for (const raw of ctx.links) {
    const l = unwrapLink(raw);
    if (!/^https?:/i.test(l) || isSocial(l)) continue;
    const d = baseDomain(l);
    if (seen.has(d) || d === baseDomain(ctx.url) || PLATFORM_JUNK.test(d) || (linkHub && /linktr|beacons|stan\.store/.test(d))) continue;
    seen.add(d);
    (l !== raw || d === "t.co" ? wrapped : plain).push(l);
  }
  opts.push(...wrapped, ...plain.slice(0, Math.max(0, 15 - wrapped.length)));
  if (ctx.social || !opts.length) sel.append(new Option("— ninguna (solo el perfil) —", ""));
  for (const o of opts) sel.append(new Option(hostOf(o) + (o.length > hostOf(o).length + 12 ? " (" + new URL(o).pathname.slice(0, 25) + ")" : ""), o));
  sel.append(new Option("Escribir otra…", "__manual"));
  if (ctx.social && wrapped.length) sel.value = wrapped[0];
  sel.onchange = () => $("webManual").classList.toggle("hidden", sel.value !== "__manual");

  fillApollo();
}

function fillApollo() {
  const n = splitName($("nombre").value);
  $("apFirst").value = n ? n.first : "";
  $("apLast").value = n ? n.last : "";
  const site = currentSite();
  $("apDomain").value = site ? baseDomain(site) : "";
  $("apLinkedin").value = ctx && ctx.platform === "LinkedIn" && /linkedin\.com\/in\//.test(ctx.url) ? ctx.url.split("?")[0] : "";
}

function currentSite() {
  const v = $("webSel").value;
  return v === "__manual" ? $("webManual").value.trim() : v;
}

// ---------------------------------------------------------------- buscar gratis

$("btnBuscar").onclick = async () => {
  $("btnBuscar").disabled = true;
  $("resultado").classList.add("hidden");
  apollo = null;
  const site = currentSite();
  const tabPage = !ctx.social ? { url: ctx.url, text: ctx.text, links: ctx.links, mailtos: ctx.mailtos } : null;
  const person = {
    bio: ctx.social ? ctx.text + " " + ctx.mailtos.join(" ") + " " + (ctx.ogDesc || "") : "",
    profileUrl: ctx.social ? ctx.url : "",
    website: site,
    homePage: tabPage && site && baseDomain(site) === baseDomain(ctx.url) ? tabPage : null,
  };
  try {
    result = await findFor(person, (s) => ($("progreso").textContent = s));
    $("progreso").textContent = "";
    render();
  } catch (e) {
    $("progreso").textContent = "Error: " + e.message;
  }
  $("btnBuscar").disabled = false;
  fillApollo();
};

function badge(c) { return `<span class="badge b-${c}">${CONF_ES[c] || c}</span>`; }
function esc(s) { return String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]); }
function srcLink(s) { return /^https?:/.test(s) ? `<a href="${esc(s)}" target="_blank">${esc(hostOf(s) + new URL(s).pathname.slice(0, 30))}</a>` : esc(s); }

function best() {
  const order = { high: 0, medium: 1, low: 2 };
  const cands = [result && result.email ? result : null, apollo].filter(Boolean);
  cands.sort((a, b) => order[a.confidence] - order[b.confidence]);
  return cands[0] || null;
}

function render() {
  $("resultado").classList.remove("hidden");
  const b = best();
  $("principal").innerHTML = b
    ? `<div class="card"><span class="email">${esc(b.email)}</span>${badge(b.confidence)}<button class="copy" data-copy="${esc(b.email)}">Copiar</button>
       <div class="muted">${esc(b.why)}${b.source ? " · " + srcLink(b.source) : ""}</div>
       ${b.confidence === "low" ? '<div class="muted"><b>Baja:</b> no lo uses sin comprobarlo tú antes.</div>' : ""}</div>`
    : `<div class="card"><b>Sin correo publicado.</b> <span class="muted">Es la respuesta correcta: no se inventa ninguno.</span></div>`;
  const others = (result ? result.others : []).concat(apollo && b !== apollo ? [apollo] : []).concat(result && result.email && b !== result ? [result] : []);
  $("otrosBox").classList.toggle("hidden", !others.length);
  $("nOtros").textContent = others.length;
  $("otros").innerHTML = others.map((o) => `<li>${esc(o.email)}${badge(o.confidence)}<button class="copy" data-copy="${esc(o.email)}">Copiar</button><div class="muted">${esc(o.why)}</div></li>`).join("");
  $("notas").innerHTML = (result ? result.notes : []).map((n) => `<li>${esc(n)}</li>`).join("");
  $("btnGuardar").classList.remove("hidden");
}

document.addEventListener("click", (e) => {
  const c = e.target.closest("[data-copy]");
  if (c) { navigator.clipboard.writeText(c.dataset.copy); c.textContent = "¡Copiado!"; setTimeout(() => (c.textContent = "Copiar"), 1200); }
});

// ---------------------------------------------------------------- Apollo

$("btnApollo").onclick = async () => {
  const q = { first: $("apFirst").value.trim(), last: $("apLast").value.trim(), domain: $("apDomain").value.trim(),
    organization: $("apOrg").value.trim(), linkedin: $("apLinkedin").value.trim() };
  if (!q.first || !q.last) return ($("apolloMsg").textContent = "Apollo necesita nombre y apellido reales.");
  if (!q.domain && !q.organization && !q.linkedin) return ($("apolloMsg").textContent = "Apollo necesita además una web, una empresa o un LinkedIn.");
  const { apolloKey, apolloUsed = 0, apolloMax = 100 } = await chrome.storage.local.get(["apolloKey", "apolloUsed", "apolloMax"]);
  if (apolloUsed >= apolloMax) return ($("apolloMsg").textContent = `Has llegado a tu tope de ${apolloMax} créditos. Súbelo en Opciones.`);
  $("btnApollo").disabled = true;
  $("apolloMsg").textContent = "Preguntando a Apollo…";
  try {
    apollo = await apolloMatch(apolloKey, q);
    if (apollo) {
      await chrome.storage.local.set({ apolloUsed: apolloUsed + 1 });
      $("apolloMsg").textContent = `Encontrado${apollo.title ? ": " + apollo.title : ""}${apollo.company ? " en " + apollo.company : ""}. Créditos usados: ${apolloUsed + 1}/${apolloMax}.`;
    } else $("apolloMsg").textContent = "Apollo no encuentra a esta persona con seguridad (0 créditos).";
    if (!result) result = { email: "", confidence: "", others: [], notes: [], website: currentSite() };
    render();
  } catch (e) { $("apolloMsg").textContent = e.message; }
  $("btnApollo").disabled = false;
};

// ---------------------------------------------------------------- guardados

async function updateCount() {
  const { leads = [] } = await chrome.storage.local.get("leads");
  $("nGuardados").textContent = leads.length;
  return leads;
}

$("btnGuardar").onclick = async () => {
  const b = best();
  const lead = {
    fecha: new Date().toISOString().slice(0, 16).replace("T", " "),
    nombre: $("nombre").value.trim(), plataforma: ctx.platform, perfil: ctx.url.split("?")[0],
    web: (result && result.website) || "", email: b ? b.email : "", confianza: b ? CONF_ES[b.confidence] : "",
    motivo: b ? b.why : "", fuente: b ? b.source : "",
    otros: (result ? result.others.map((o) => o.email) : []).filter((e) => !b || e !== b.email).join(" "),
  };
  const leads = await updateCount();
  const i = leads.findIndex((l) => l.perfil === lead.perfil);
  if (i >= 0) leads[i] = lead; else leads.push(lead);
  await chrome.storage.local.set({ leads });
  updateCount();
  $("btnGuardar").textContent = "Guardado";
  setTimeout(() => ($("btnGuardar").textContent = "Guardar lead"), 1500);
};

async function renderList() {
  const leads = await updateCount();
  $("lista").innerHTML = leads.length ? leads.map((l, i) => `<li><button class="del" data-del="${i}" title="Borrar" aria-label="Borrar"><svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M1 1l8 8M9 1l-8 8" stroke="currentColor" stroke-width="1.6"/></svg></button>
    <b>${esc(l.nombre || hostOf(l.perfil))}</b> <span class="muted">${esc(l.plataforma)}</span><br>
    ${l.email ? esc(l.email) + ` <span class="muted">(${esc(l.confianza)})</span>` : '<span class="muted">sin correo</span>'}<br>
    <a href="${esc(l.perfil)}" target="_blank" class="muted">${esc(l.perfil.slice(0, 60))}</a></li>`).join("")
    : '<li class="muted">Aún no has guardado ningún lead.</li>';
}

$("lista").onclick = async (e) => {
  const d = e.target.closest("[data-del]");
  if (!d) return;
  const leads = await updateCount();
  leads.splice(Number(d.dataset.del), 1);
  await chrome.storage.local.set({ leads });
  renderList();
};

$("btnCsv").onclick = async () => {
  const leads = await updateCount();
  const cols = ["fecha", "nombre", "plataforma", "perfil", "web", "email", "confianza", "motivo", "fuente", "otros"];
  const q = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
  const csv = "﻿" + [cols.join(";"), ...leads.map((l) => cols.map((c) => q(l[c])).join(";"))].join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `leads-${new Date().toISOString().slice(0, 10)}.csv` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};

$("btnBorrarTodo").onclick = async () => {
  if (!confirm("¿Borrar todos los leads guardados?")) return;
  await chrome.storage.local.set({ leads: [] });
  renderList();
};

for (const t of document.querySelectorAll(".tab")) t.onclick = () => {
  document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === t));
  $("buscar").classList.toggle("hidden", t.dataset.tab !== "buscar");
  $("guardados").classList.toggle("hidden", t.dataset.tab !== "guardados");
  if (t.dataset.tab === "guardados") renderList();
};

$("nombre").addEventListener("change", fillApollo);
init();
