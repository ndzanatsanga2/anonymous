// Réseau d'abord ; la copie locale sert seulement hors connexion. Aucune donnée de compte n'est gardée ici.
const C = 'coque-2', F = ['./', 'style.css', 'app.js', 'manifest.json', 'figtree.woff2', 'archivo.woff2', 'img/accueil.webp', 'img/porte.webp', 'icone-192.png']
addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(F)).then(() => skipWaiting())))
addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k !== C).map(k => caches.delete(k)))).then(() => clients.claim())))
addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin || e.request.url.includes('/api')) return
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(e.request, k))) }
    return r
  }).catch(async () => await caches.match(e.request, { ignoreSearch: true }) || Response.error()))
})
// Notifications : jamais de surnom ni de texte, l'écran verrouillé peut être vu par d'autres.
const AVIS = { ecrire: ['Nouveau message', 'Quelqu\'un t\'a écrit.', 'conv-'], repondre: ['Nouvelle réponse', 'Quelqu\'un a répondu à ta pensée.', 'pensee-'], signaler: ['Modération', 'Un signalement attend une décision.', 'moderation'] }
addEventListener('push', e => {
  let d = {}; try { d = e.data.json() } catch {}
  const [titre, body, page] = AVIS[d.f] ?? ['Anonymous', 'Il y a du nouveau.', 'mur'], but = page + (/^[0-9a-f-]{36}$/.test(d.id) ? d.id : '')
  e.waitUntil(clients.matchAll({ type: 'window' }).then(l => {
    // Application à l'écran : elle s'actualise. L'iPhone, lui, exige une notification à chaque envoi.
    const vues = l.filter(c => c.visibilityState === 'visible'); vues.forEach(c => c.postMessage('nouveau'))
    if (vues.length && !/iPhone|iPad|Macintosh/.test(navigator.userAgent)) return
    return registration.showNotification(titre, { body, tag: but, icon: 'icone-192.png', badge: 'badge.png', lang: 'fr', data: './#' + but })
  }))
})
addEventListener('notificationclick', e => {
  e.notification.close()
  e.waitUntil(clients.matchAll({ type: 'window' }).then(async l => { if (!l[0]) return clients.openWindow(e.notification.data); await l[0].focus(); return l[0].navigate(e.notification.data) }))
})
