/* Service worker do Monitor Light (by CobraPloy). Gerado no build por pwaServiceWorker() em vite.config.ts. */
const PRECACHE = __PRECACHE__;
const CACHE_NAME = __CACHE_NAME__;
const API_ORIGIN = __API_ORIGIN__;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' })));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('cobra-light-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

function isApiRequest(url) {
  const apiOrigin = API_ORIGIN || self.location.origin;
  return url.origin === apiOrigin && url.pathname.startsWith('/api/');
}

async function networkFirstApi(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response && response.ok && response.type !== 'opaque') {
      await cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    return new Response(
      JSON.stringify({ error: 'Sem conexão e sem dados salvos para esta consulta.' }),
      { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Cobra-Light-Offline': '1' } },
    );
  }
}

async function handleNavigation(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response && response.ok) await cache.put('/index.html', response.clone());
    return response;
  } catch (error) {
    const cached = (await cache.match('/index.html')) || (await cache.match('/'));
    if (cached) return cached;
    return Response.error();
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // O SSE é um stream contínuo e nunca pode passar pelo cache.
  if (url.pathname === '/api/stream') return;

  // Dados da API: rede primeiro, cache como reserva offline.
  if (isApiRequest(url)) {
    event.respondWith(networkFirstApi(request));
    return;
  }

  // Tiles, estilos e outros domínios (OpenFreeMap/OSM) seguem direto para a rede.
  if (url.origin !== self.location.origin) return;

  // Navegação: tenta a rede e cai para o index.html salvo quando estiver offline.
  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
    return;
  }

  // Arquivos estáticos do app (JS, CSS, fontes, ícones e manifest): cache primeiro.
  if (PRECACHE.includes(url.pathname)) {
    event.respondWith(cacheFirst(request));
  }
});
