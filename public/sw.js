// Réseau d'abord ; la copie locale sert hors connexion ou si le réseau est trop lent. Aucune donnée de compte n'est gardée ici.
const C = 'version-locale', F = ['./', 'style.css', 'app.js', 'en.js', 'secours.js', 'manifest.json', 'figtree.woff2', 'archivo.woff2', 'icone-192.png']
// La nouvelle version est rangée en entier avant de servir.
addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(C); await c.addAll(F.map(f => new Request(f, { cache: 'no-cache' })))
  // Mise en ligne encore en cours : les fichiers ne vont pas ensemble, on réessaiera au prochain contrôle.
  if (!(await (await c.match('app.js')).text()).includes(C)) throw Error('version incomplète')
  await skipWaiting()
})()))
addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k !== C && k !== 'aller').map(k => caches.delete(k)))).then(() => clients.claim())))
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
// Notifications : un commentaire s'affiche avec son auteur. Messages privés et confessions : ni surnom ni texte, l'écran verrouillé peut être vu.
const AVIS = { ecrire: ['Nouveau message', 'Quelqu\'un t\'a écrit.', 'conv-'], repondre: ['Nouvelle réponse', 'Quelqu\'un a répondu à ta pensée.', 'pensee-'], moi_aussi: ['Moi aussi', 'Quelqu\'un se reconnaît dans ta pensée.', 'pensee-'], repondre_a: ['Nouvelle réponse', 'Quelqu\'un a répondu à ton commentaire.', 'pensee-'], signaler: ['Modération', 'Un signalement attend une décision.', 'moderation'] }
const AVIS_EN = { ecrire: ['New message', 'Someone wrote to you.'], repondre: ['New reply', 'Someone replied to your thought.'], moi_aussi: ['Me too', 'Someone feels the same as you.'], repondre_a: ['New reply', 'Someone replied to your comment.'], signaler: ['Moderation', 'A report is waiting for a decision.'] }
addEventListener('push', e => {
  let d = {}; try { d = e.data.json() } catch {}
  const U = /^[0-9a-f-]{36}$/, [t, b, page] = AVIS[d.f] ?? ['Anonymous', 'Il y a du nouveau.', 'mur'], but = page + (U.test(d.id) ? d.id + (U.test(d.r) ? '/' + d.r : '') : '')
  const aMoi = d.f === 'repondre_a', enAnglais = caches.open('aller').then(c => c.match('langue')).then(r => r && r.text()).then(l => l === 'en', () => false)
  e.waitUntil(Promise.all([clients.matchAll({ type: 'window' }), enAnglais]).then(([l, en]) => {
    const [titre, body] = d.texte ? [en ? `${d.nom} replied to your ${aMoi ? 'comment' : 'thought'}` : `${d.nom} a répondu à ${aMoi ? 'ton commentaire' : 'ta pensée'}`, d.texte] : en ? AVIS_EN[d.f] ?? ['Anonymous', 'There\'s something new.'] : [t, b]
    // Application à l'écran : elle s'actualise. L'iPhone, lui, exige une notification à chaque envoi.
    const vues = l.filter(c => c.visibilityState === 'visible'); vues.forEach(c => c.postMessage('nouveau'))
    if (vues.length && !/iPhone|iPad|Macintosh/.test(navigator.userAgent)) return
    return registration.showNotification(titre, { body, tag: but, icon: 'icone-192.png', badge: 'badge.png', lang: en ? 'en' : 'fr', data: but })
  }))
})
// Ouvre l'endroit exact. L'iPhone ignore parfois l'adresse demandée : elle est aussi rangée ici, et l'application la lit à son réveil.
addEventListener('notificationclick', e => {
  e.notification.close(); const but = String(e.notification.data).split('#').pop()
  const range = caches.open('aller').then(c => c.put('aller', new Response(JSON.stringify({ but, le: Date.now() })))).catch(() => {})
  e.waitUntil((async () => {
    const c = (await clients.matchAll({ type: 'window' })).find(c => new URL(c.url).pathname === '/')
    const vue = c ? await c.focus().catch(() => c) : await clients.openWindow('./#' + but)
    await range; if (vue) vue.postMessage({ aller: but })
  })())
})
