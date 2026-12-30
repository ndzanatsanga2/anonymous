// Réseau d'abord ; la copie locale sert seulement hors connexion. Aucune donnée de compte n'est gardée ici.
const C = 'coque-1', F = ['./', 'style.css', 'app.js', 'manifest.json', 'figtree.woff2', 'gabarito.woff2', 'icone-192.png']
addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(F)).then(() => skipWaiting())))
addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k !== C).map(k => caches.delete(k)))).then(() => clients.claim())))
addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin || e.request.url.includes('/api')) return
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(e.request, k))) }
    return r
  }).catch(async () => await caches.match(e.request, { ignoreSearch: true }) || Response.error()))
})
