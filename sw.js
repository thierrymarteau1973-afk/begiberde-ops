/**
 * BegiBerde — Service Worker PWA (Cache hors-ligne 7 jours)
 * Gère la mise en cache des ressources applicatives et des flux JSON OSINT
 * avec une durée de conservation maximale de 7 jours (604 800 000 ms).
 */

const CACHE_VERSION = "begiberde-v1.1.0";
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const DATA_CACHE = `${CACHE_VERSION}-data`;
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 jours

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./config.js",
  "./safety_guard.js",
  "./auth.js",
  "./ops_tools.js",
  "./dossiers.js",
  "./newsletter.js",
  "./search.js",
  "./idees_recues.js",
  "./app.js",
  "./manifest.json",
  "./assets/icon.svg",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./data/veille_data.json",
  "./data/archives_osint.json",
  "./data/idees_recues.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => {
      return Promise.allSettled(
        CORE_ASSETS.map((url) =>
          cache.add(new Request(url, { cache: "reload" })).catch(() => null)
        )
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => !k.startsWith(CACHE_VERSION))
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

async function putWithTimestamp(cacheName, request, response) {
  if (!response || !response.ok) return response;
  const cache = await caches.open(cacheName);
  const headers = new Headers(response.headers);
  headers.set("X-BegiBerde-Cached-At", String(Date.now()));
  const body = await response.clone().arrayBuffer();
  const stamped = new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
  await cache.put(request, stamped);
  return response;
}

function isFresh(response) {
  if (!response) return false;
  const ts = Number(response.headers.get("X-BegiBerde-Cached-At") || 0);
  if (!ts) return true;
  return Date.now() - ts <= MAX_AGE_MS;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  const isDataJson = url.pathname.includes("/data/") && url.pathname.endsWith(".json");

  if (isDataJson) {
    // Stratégie Network-First avec repli cache 7 jours pour les flux OSINT
    event.respondWith(
      fetch(request)
        .then((networkResp) => putWithTimestamp(DATA_CACHE, request, networkResp))
        .catch(async () => {
          const cache = await caches.open(DATA_CACHE);
          const cached = await cache.match(request);
          if (cached && isFresh(cached)) return cached;
          const staticMatch = await caches.match(request);
          if (staticMatch) return staticMatch;
          return new Response(JSON.stringify({ offline: true, items: [] }), {
            status: 200,
            headers: { "Content-Type": "application/json" }
          });
        })
    );
    return;
  }

  // Stratégie Cache-First + mise à jour en arrière-plan (7 jours) pour l'interface
  event.respondWith(
    caches.match(request).then(async (cached) => {
      if (cached && isFresh(cached)) {
        // Rafraîchissement discret en arrière-plan si en ligne
        fetch(request)
          .then((resp) => {
            if (resp && resp.ok && url.origin === self.location.origin) {
              putWithTimestamp(STATIC_CACHE, request, resp);
            }
          })
          .catch(() => {});
        return cached;
      }
      try {
        const resp = await fetch(request);
        if (resp && resp.ok && url.origin === self.location.origin) {
          await putWithTimestamp(STATIC_CACHE, request, resp);
        }
        return resp;
      } catch (_err) {
        if (cached) return cached;
        if (request.mode === "navigate") {
          return caches.match("./index.html");
        }
        return new Response("Hors-ligne — ressource non présente dans le cache 7 jours.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" }
        });
      }
    })
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "CLEAR_DATA_CACHE") {
    event.waitUntil(caches.delete(DATA_CACHE));
  }
});
