// Service worker "prima la cache": l'app si apre subito anche se la rete blocca il sito
// (Wi-Fi aziendale con filtri, pagina di blocco, connessione lenta). Si aggiorna in
// silenzio quando la rete risponde: dopo un aggiornamento servono due aperture per vederlo.
// Se modifichi i file dell'app, cambia il numero di versione qui sotto.
const CACHE = "cedolini-v3";
const SHELL = new URL("index.html", self.registration.scope).href;
const PRECACHE = [SHELL, new URL("icon.png", self.registration.scope).href,
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js"];

// scarica da rete (max 8 s) e salva solo se la risposta è buona; la pagina di blocco di un
// filtro aziendale (spesso "200 OK") non entra mai in cache. Non lancia mai errori.
async function refresh(url, isShell) {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    const res = await fetch(url, { signal: ctl.signal, mode: "cors", cache: "no-cache" });
    clearTimeout(t);
    if (!res.ok) return null;
    if (isShell && !(await res.clone().text()).includes("<title>Cedolini</title>")) return null;
    const c = await caches.open(CACHE);
    await c.put(url, res.clone());
    return res;
  } catch (e) { return null; }
}

self.addEventListener("install", e => {
  e.waitUntil(Promise.all(PRECACHE.map(u => refresh(u, u === SHELL))));
  self.skipWaiting();
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const u = new URL(req.url);
  const same = u.origin === location.origin;
  const nav = req.mode === "navigate" && same;
  const known = nav || (same && u.href.startsWith(self.registration.scope)) || PRECACHE.includes(u.href);
  if (!known) return;                       // il resto passa direttamente alla rete
  const key = nav ? SHELL : u.href;
  e.respondWith((async () => {
    const hit = await (await caches.open(CACHE)).match(key);
    const update = refresh(key, key === SHELL);
    if (hit) { e.waitUntil(update); return hit; }
    const res = await update;
    if (res) return res;
    return new Response("Impossibile caricare l'app: la rete blocca il sito o è assente. Aprila una volta con i dati mobili o un altro Wi-Fi.",
      { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  })());
});
