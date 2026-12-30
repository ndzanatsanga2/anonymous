// Réseau d'abord ; la copie locale sert hors connexion ou si le réseau est trop lent. Aucune donnée de compte n'est gardée ici.
const C = 'version-locale', F = ['./', 'style.css', 'app.js', 'secours.js', 'manifest.json', 'figtree.woff2', 'archivo.woff2', 'img/accueil.webp', 'img/porte.webp', 'img/fil.webp', 'icone-192.png']
// La nouvelle version est rangée en entier avant de servir, avec les images déjà vues sur cet appareil.
const frais = f => new Request(f, { cache: 'no-cache' })
addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(C); await c.addAll(F.map(frais))
  // Mise en ligne encore en cours : les fichiers ne vont pas ensemble, on réessaiera au prochain contrôle.
  if (!(await (await c.match('app.js')).text()).includes(C)) throw Error('version incomplète')
  const vues = (await Promise.all((await caches.keys()).filter(k => k !== C).map(async k => (await (await caches.open(k)).keys()).map(r => r.url)))).flat()
  await Promise.all([...new Set(vues)].filter(u => u.endsWith('.webp')).map(async u => { if (!await c.match(u)) await c.add(frais(u)).catch(() => {}) }))
  await skipWaiting()
})()))
addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k !== C).map(k => caches.delete(k)))).then(() => clients.claim())))
let relanceLe = 0, lentLe = 0 // dernier passage à la copie locale : les fichiers suivants n'attendent plus
addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin || e.request.url.includes('/api') || e.request.url.includes('/version.json')) return
  const copie = () => caches.match(e.request, { ignoreSearch: true })
  if (Date.now() - relanceLe < 4e3) return e.respondWith(copie().then(r => r || fetch(e.request)))
  let fini = false
  const reseau = fetch(e.request).then(r => { fini = true; if (r.ok) { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)).catch(() => {}) } return r })
  e.waitUntil(reseau.catch(() => {}))
  // Réseau trop lent : après 4 secondes, la copie locale prend le relais.
  const lent = new Promise(f => setTimeout(f, Date.now() - lentLe < 2e4 ? 200 : 4e3)).then(copie).then(r => { if (!r) return reseau; if (!fini) lentLe = Date.now(); return r })
  e.respondWith(Promise.race([reseau, lent]).catch(async () => await copie() || Response.error()))
})
// L'application demande quelle version est prête, ou prévient qu'elle se relance (les copies toutes fraîches servent alors sans attendre).
addEventListener('message', e => { if (e.data === 'version') e.source.postMessage({ version: C }); if (e.data === 'relance') relanceLe = Date.now() })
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
