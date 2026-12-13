// Service Worker para PWA - Margenta Recreação
// Cache-first strategy para assets estáticos, network-first para API

const CACHE_NAME = 'margenta-v3';
const STATIC_ASSETS = [
  '/manifest.json',
];

// Install - cache static assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS);
    })
  );
  self.skipWaiting();
});

// Activate - clean old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      );
    })
  );
  self.clients.claim();
});

// Fetch - cache first for static, network first for API
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET requests
  if (request.method !== 'GET') return;

  // Supabase (convites, telefones, PIX): nunca passa pelo cache do aparelho.
  // Num celular compartilhado, os dados não podem ficar guardados depois de sair da conta.
  if (url.hostname.includes('supabase.co')) return;

  // Só arquivos com hash do build (imutáveis) usam cache-first.
  // Páginas e o resto vão sempre à rede primeiro, para nunca servir versão velha.
  if (url.origin === self.location.origin && url.pathname.startsWith('/_next/static/')) {
    event.respondWith(cacheFirst(request));
    return;
  }

  event.respondWith(networkFirst(request));
});

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    // Return offline page for navigation requests
    if (request.mode === 'navigate') {
      return caches.match('/');
    }
    throw new Error('Offline');
  }
}

async function networkFirst(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await caches.match(request);
    if (cached) return cached;
    if (request.mode === 'navigate') {
      const home = await caches.match('/');
      if (home) return home;
    }
    throw new Error('Offline');
  }
}

// Background sync for offline actions
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-convites') {
    event.waitUntil(syncConvites());
  }
});

async function syncConvites() {
  // Implementar sincronização de respostas offline quando voltar online
  console.log('Syncing offline responses...');
}

// Push notifications
self.addEventListener('push', (event) => {
  if (!event.data) return;

  const data = event.data.json();
  const options = {
    body: data.body || 'Novo convite de evento!',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    vibrate: [200, 100, 200],
    tag: data.tag || 'margenta-notification',
    data: data.url || '/recreador',
    actions: [
      { action: 'accept', title: 'Aceitar' },
      { action: 'reject', title: 'Recusar' },
    ],
    requireInteraction: true,
  };

  event.waitUntil(
    self.registration.showNotification(data.title || 'Margenta Recreação', options)
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  if (event.action === 'accept' || event.action === 'reject') {
    // Handle quick actions
    event.waitUntil(
      clients.openWindow(`/recreador?action=${event.action}&id=${event.notification.data}`)
    );
  } else {
    event.waitUntil(
      clients.openWindow(event.notification.data || '/recreador')
    );
  }
});