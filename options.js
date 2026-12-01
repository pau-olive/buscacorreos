import { apolloHealth } from "./finder.js";

const $ = (id) => document.getElementById(id);

async function load() {
  const { apolloKey = "", apolloMax = 100, apolloUsed = 0 } = await chrome.storage.local.get(["apolloKey", "apolloMax", "apolloUsed"]);
  $("key").value = apolloKey;
  $("max").value = apolloMax;
  $("used").textContent = apolloUsed;
}

$("save").onclick = async () => {
  await chrome.storage.local.set({ apolloKey: $("key").value.trim(), apolloMax: Math.max(0, parseInt($("max").value, 10) || 0) });
  $("msg").textContent = "Guardado.";
};

$("test").onclick = async () => {
  const key = $("key").value.trim();
  if (!key) return ($("msg").textContent = "Pega primero la clave.");
  $("msg").textContent = "Probando…";
  try { $("msg").textContent = (await apolloHealth(key)).msg; } catch (e) { $("msg").textContent = "No pude conectar con Apollo: " + e.message; }
};

$("reset").onclick = async (e) => {
  e.preventDefault();
  await chrome.storage.local.set({ apolloUsed: 0 });
  load();
};

load();
