(() => { // une fonction, pas un simple bloc : l'ancien Safari perd les constantes d'un bloc
'use strict'
const $ = s => document.querySelector(s), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';')
// Langue des menus : français, ou anglais si la personne l'a choisi. Les textes restent en français ici ; en.js les traduit à l'affichage.
let langue = 'fr'; try { if (localStorage.langue === 'en') langue = 'en' } catch {}
function T(x) {
  if (!window.EN) return x
  const k = x.replace(/\u00a0/g, ' ').trim(), { mots, formes } = window.EN; if (!k) return x
  let v = Object.prototype.hasOwnProperty.call(mots, k) ? mots[k] : null
  for (let i = 0; v === null && i < formes.length; i++) { const m = formes[i][0].exec(k); if (m) v = formes[i][1](T, ...m.slice(1)) }
  if (v === null && k.includes(', ')) { const l = k.split(', '); if (l.every(p => Object.prototype.hasOwnProperty.call(mots, p))) v = l.map(p => mots[p]).join(', ') }
  return v === null ? x : /^\s*/.exec(x)[0] + v + /\s*$/.exec(x)[0]
}
// Jamais ce que les membres écrivent : ces éléments portent translate="no".
function traduire(z) {
  if (!window.EN || !z) return
  const garde = e => !e || e.closest('[translate=no],textarea,script,style')
  const un = t => { if (!garde(t.parentElement)) { const v = T(t.data); if (v !== t.data) t.data = v } }
  if (z.nodeType === 3) return un(z)
  if (z.nodeType !== 1) return
  const w = document.createTreeWalker(z, 4); while (w.nextNode()) un(w.currentNode)
  for (const e of [z, ...z.querySelectorAll('a[href]')]) { const v = window.EN.pages[e.getAttribute('href')]; if (v) e.setAttribute('href', v) }
  for (const e of [z, ...z.querySelectorAll('[aria-label],[placeholder],[alt]')]) for (const a of ['aria-label', 'placeholder', 'alt']) { const o = e.getAttribute(a), v = o && T(o); if (v && v !== o) e.setAttribute(a, v) }
}
// La même liste est dans la base (fonction sujets_connus).
const SUJETS = { confessions: 'Confessions', relations: 'Relations', sexe: 'Sexe', humour: 'Humour', musique: 'Musique', cinema: 'Cinéma et séries', manga: 'Animé et manga', gaming: 'Gaming', sport: 'Sport', danse: 'Danse', mode: 'Mode', cuisine: 'Cuisine', voyage: 'Voyages', livres: 'Livres', art: 'Art', famille: 'Famille', reves: 'Rêves', bienetre: 'Bien-être',
  etudes: 'Études', travail: 'Travail', argent: 'Argent', tech: 'Technologie', science: 'Sciences', auto: 'Voitures', nature: 'Nature', animaux: 'Animaux', politique: 'Politique', croyances: 'Croyances' }
const LIENS = '<small class="liens"><a href="conditions.html" target="_blank">Conditions d\'utilisation</a> · <a href="confidentialite.html" target="_blank">Confidentialité</a> · <a href="protection-mineurs.html" target="_blank">Protection des mineurs</a></small>'
const MOTIFS = { insultes: 'Insultes ou harcèlement', argent: 'Demande d\'argent', contacts: 'Partage ou demande de contacts', mineur: 'Semble mineur', danger: 'Menace ou danger' }
let moi = null, panne = '', code = '', nomCode = '', noms = [], attend = null, regIa = null, choix = [], toastT
let liste = null, suite = false, num = 0, filtre = '', murY = 0, murLe = 0, fil = null, sujetEcrit = '', brouillon = {}
// jour : question du jour et confessions. mode : ce qu'on écrit. apres : pensée ouverte par un lien partagé, à montrer après la connexion.
let jour = null, salons = null, mode = 'pensee', vus = [], apres = '', cible = ''
// ouverts : commentaires dépliés. saut : commentaire à montrer, demandé par une notification (#pensee-…/…).
let ouverts = [], saut = '', chiffres = null
const penseeId = () => location.hash.slice(8).split('/')[0]
const arrivee = () => { const p = apres; apres = ''; return p || 'mur' }
// Conversations. « decalage » corrige l'horloge du téléphone avec celle du serveur.
let convs = null, conv = null, decalage = 0, cherche = 0, nouveau = false, finies = [], bloques = null, dossiers = null, exclus = [], lecture = 0, bouge = 0, reluLe = 0
const ETAPES = [['5 minutes', 3e5, 6e4], ['1 heure', 36e5, 6e5], ['24 heures', 864e5, 72e5], ['permanente']]

// Installation sur l'écran d'accueil. Android et ordinateur : le navigateur la propose ; iPhone : à la main.
let invite = null
const IPHONE = /iPhone|iPad|iPod/.test(navigator.userAgent), IOS = /iP(?:hone|ad|od).*? OS (\d+)_(\d+)/.exec(navigator.userAgent)
const iosAncien = IOS && +IOS[1] + IOS[2] / 100 < 16.04 // pas de notifications avant iOS 16.4
const installee = () => navigator.standalone || matchMedia('(display-mode: standalone)').matches
const boutonInstaller = () => installee() ? '' : '<button class="alt" data-a="installer">Installer l\'application</button>'
addEventListener('beforeinstallprompt', e => { e.preventDefault(); invite = e; proposer() })
const TABLETTE = /Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1, ANDROID = /Android/.test(navigator.userAgent) // un iPad récent se présente comme un Mac
// Lien ouvert dans WhatsApp, Instagram, TikTok… : l'installation n'y marche pas. Chrome sur un vieil iPhone non plus.
const dansAutre = () => /FBAN|FBAV|FB_IAB|Instagram|TikTok|musical_ly|Bytedance|Snapchat|WhatsApp|; wv\)/i.test(navigator.userAgent) || (IPHONE || TABLETTE) && !/Safari\//.test(navigator.userAgent) || iosAncien && /CriOS|FxiOS|EdgiOS/.test(navigator.userAgent)
const dessin = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`
const PARTAGER = dessin('M12 15V3M8 7l4-4 4 4M8 11H5v10h14V11h-3'), TROIS = dessin('M4 12h.5M11.750 12h.5M19.500 12h.5'), AJOUTER = dessin('M4 4h16v16H4zM12 8v8M8 12h8'), FAIT = dessin('M5 12l5 5 9-10'), COPIER = dessin('M9 9h11v12H9zM5 15V3h10')
function guideInstaller() {
  const u = navigator.userAgent, ios = IPHONE || TABLETTE, safari = ios && !/CriOS|FxiOS|EdgiOS/.test(u), v26 = safari && /Version\/(\d+)/.exec(u)?.[1] >= 26, tel = safari && /iPhone|iPod/.test(u)
  const autre = dansAutre(), nav = ios ? 'Safari' : 'Chrome'
  const pas = autre ? [[TROIS, `Ouvre le menu de cette page, puis choisis « Ouvrir dans ${nav} » ou « Ouvrir dans le navigateur ».`], [COPIER, `Si tu ne le trouves pas, copie le lien et colle-le dans ${nav}.`]]
    : ios ? [v26 && tel ? [TROIS, 'Touche les trois points en bas à droite, puis « Partager ».'] : [PARTAGER, `Touche le bouton Partager, ${tel ? 'en bas' : 'en haut'} de l'écran.`], [AJOUTER, 'Fais défiler et choisis « Sur l\'écran d\'accueil ».'], [FAIT, 'Touche « Ajouter ».']]
      : [[TROIS, 'Dans Chrome, ouvre le menu : les trois points.'], [AJOUTER, 'Choisis « Installer l\'application » ou « Ajouter à l\'écran d\'accueil ».']]
  feuille(`<div class="in"><h2>${autre ? `Ouvre d'abord dans ${nav}` : 'Installe Anonymous'}</h2><p>${autre ? 'Ici, l\'application ne peut pas s\'installer.' : !ios ? 'Elle s\'ouvrira depuis ton écran d\'accueil, comme les autres.' : moi ? 'Au premier lancement, reconnecte-toi avec ton surnom et ton mot de passe.' : 'Fais-le avant de t\'inscrire : tu n\'auras pas à te reconnecter.'}</p><ol class="pas">${pas.map(([d, t]) => `<li>${d}<span>${t.replace(/« /g, '«\u00a0').replace(/ »/g, '\u00a0»')}</span></li>`).join('')}</ol>${err}${autre ? '<button class="go" data-a="copierSite">Copier le lien</button>' : ''}<button class="txt" data-a="fermer">Plus tard</button>${tel && !autre ? `<i class="vers${v26 ? ' droite' : ''}">${dessin('M12 4v16M5 13l7 7 7-7')}</i>` : ''}</div>`)
}
// Sur téléphone, propose l'installation dès l'ouverture du lien, une fois par semaine au plus. Jamais pendant qu'on écrit.
function proposer() {
  if (installee() || !(IPHONE || TABLETTE || ANDROID)) return
  setTimeout(() => {
    if (!pret || ANDROID && !invite && !dansAutre() || !['accueil', 'mur', 'pensee'].includes(page()) || $('#dlg').open || $('#d-reponse')?.value || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return
    try { if (Date.now() - localStorage.installer < 6048e5) return; localStorage.installer = Date.now() } catch { return }
    if (invite) feuille('<div class="in"><h2>Installe Anonymous</h2><p>Elle s\'ouvrira depuis ton écran d\'accueil, comme les autres. C\'est gratuit et ça prend quelques secondes.</p><button class="go" data-a="installer">Installer</button><button class="txt" data-a="fermer">Plus tard</button></div>')
    else guideInstaller()
  }, 1000)
}
let pret = false // vrai une fois le premier écran affiché
addEventListener('appinstalled', () => { invite = null; document.querySelector('[data-a=installer]')?.remove(); toast('Application installée.') })

// Notifications. « avis » : l'abonnement de cet appareil, ou null.
let avis = null
const avisPossible = () => 'PushManager' in window && 'Notification' in window && 'serviceWorker' in navigator
async function envoyerAvis() { const { endpoint, keys } = avis.toJSON(); await rpc('abonner', { adresse: endpoint, p256dh: keys.p256dh, auth: keys.auth }) }
async function relierAvis() { // à chaque ouverture : rattache l'appareil à la session en cours
  if (!avisPossible()) return
  avis = await (await navigator.serviceWorker.ready).pushManager.getSubscription()
  if (avis) await envoyerAvis()
  if (page() === 'profil') dessiner()
}
async function couperAvis() { const a = avis; avis = null; await a?.unsubscribe().catch(() => {}) }

// Après un commentaire, propose les notifications. Une fois par semaine au plus, et plus jamais si la personne les a désactivées.
function inviter() {
  const aInstaller = IPHONE && !iosAncien && !installee()
  const cle = aInstaller ? 'installer' : 'invite'; let vu; try { vu = localStorage[cle] } catch { return }
  if (avis || vu && !(Date.now() - vu > 6048e5) || !aInstaller && (!avisPossible() || Notification.permission === 'denied')) return
  setTimeout(() => {
    if (avis || page() !== 'pensee' || $('#dlg').open || $('#d-reponse')?.value) return
    localStorage[cle] = Date.now()
    feuille(`<div class="in"><h2>Savoir quand on te répond ?</h2><p>${aInstaller ? 'Mets d\'abord Anonymous sur ton écran d\'accueil : sur iPhone, les notifications ne marchent que comme ça. Ensuite, active-les dans ton profil.' : 'Active les notifications. En les touchant, tu arrives directement sur le commentaire.'}</p><button class="go" data-a="${aInstaller ? 'installer">Comment l\'installer' : 'activerAvis">Activer les notifications'}</button><button class="txt" data-a="fermer">Plus tard</button></div>`)
  }, 1500)
}

// Toutes les demandes passent par le serveur ; la session est dans un cookie que ce code ne peut pas lire.
async function rpc(f, a = {}) {
  // Sans réponse après 12 secondes, on le dit au lieu d'attendre toujours.
  let r, d; const stop = new AbortController(), t = setTimeout(() => stop.abort(), 12e3)
  try { r = await fetch('/api', { signal: stop.signal, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ f, a }) }); d = await r.json() } catch { throw Error('Connexion impossible. Vérifie ton réseau.') } finally { clearTimeout(t) }
  if (r.ok) return d.d
  if (r.status === 401 && moi) { vider(); moi = null; aller('accueil') }
  throw Object.assign(Error(d.erreur || 'Le service a un problème. Réessaie dans un instant.'), { statut: r.status })
}
function vider() { liste = fil = convs = conv = jour = salons = null; mode = 'pensee'; vus = []; cherche = 0; nouveau = false; avisRecus = dernierVu = null; nbAvis = 0; bloques = dossiers = null; finies = []; brouillon = {}; filtre = '' }
async function charger() {
  vider()
  try { moi = await rpc('moi') } catch (x) { if (x.statut !== 401) throw x; moi = null }
  choix = [...(moi?.sujets || [])]
  if (!moi || moi.suspendu || moi.a_accepter) return
  voirNouveaux().catch(() => {}); relierAvis().catch(() => {})
  if (moi.a_avertir) feuille('<div class="in"><h2>Avertissement de la modération</h2><p>Un de tes textes a été retiré parce qu\'il ne respectait pas les règles : pas d\'insultes, pas de demande d\'argent, pas d\'informations personnelles. La prochaine fois, ton compte peut être suspendu.</p><button class="go" data-a="compris">J\'ai compris</button></div>')
}
// avisRecus : la liste de l'espace Notifications. nbAvis : réponses pas encore vues. dernierVu : la dernière annoncée, null à l'ouverture.
let avisRecus = null, nbAvis = 0, dernierVu = null
const CIBLES = { pensee: 'ta pensée', sondage: 'ton sondage', confession: 'ta confession', commentaire: 'ton commentaire', message: 'ton message' }
const cloche = () => `<button class="ic cloche" data-a="go:notifications" aria-label="${nbAvis ? `Notifications, ${nbAvis} à lire` : 'Notifications'}">${dessin('M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4')}${nbAvis ? `<b>${nbAvis > 9 ? '9+' : nbAvis}</b>` : ''}</button>`
function sonner(n) { nbAvis = n; const b = $('.cloche'); if (b) b.outerHTML = cloche(); $('nav [data-a="go:mur"]')?.classList.toggle('neuf', !!n) }
async function voirNouveaux() {
  const d = await rpc('nouveautes'), x = d.dernier, avant = dernierVu; if (!moi) return
  poserConvs(d.conversations || []); dernierVu = x ? x.id : ''; if (page() !== 'notifications') sonner(d.avis || 0)
  // Annonce une réponse arrivée pendant que l'application est ouverte, sauf si on est déjà dessus ou en conversation.
  if (x && avant !== null && x.id !== avant && !['notifications', 'conv'].includes(page()) && !(page() === 'pensee' && penseeId() === x.pensee)) toast(`${x.surnom} a répondu à ${CIBLES[x.quoi]}`, 'Voir', () => aller(`pensee-${x.pensee}/${x.id}`))
}
function poserConvs(l) {
  convs = l; caler(convs[0]); nouveau = convs.some(c => c.nouveau)
  $('nav [data-a="go:conversations"]')?.classList.toggle('neuf', nouveau)
}
const caler = c => { if (c) decalage = new Date(c.maintenant) - Date.now() }
const reste = c => new Date(c.fin) - Date.now() - decalage
const duree = ms => { const s = Math.max(0, Math.ceil(ms / 1e3)), d = x => String(x).padStart(2, '0'); return s >= 3600 ? `${s / 3600 | 0} h ${d(s % 3600 / 60 | 0)}` : `${s / 60 | 0}:${d(s % 60)}` }
const convId = () => location.hash.slice(6)

async function chercher() {
  if (!cherche) return
  try {
    const id = await rpc('chercher')
    if (!cherche) return id ? undefined : rpc('arreter_recherche') // annulé pendant l'appel
    if (id) { cherche = 0; aller('conv-' + id) }
    else if (Date.now() - cherche > 4e4 && $('#attente')) $('#attente').textContent = 'Personne de nouveau pour l\'instant. Tu peux attendre ou revenir plus tard.'
  } catch (x) { cherche = 0; if (page() === 'salon') dessiner(); throw x }
}
function arreter() { if (cherche) { cherche = 0; if (moi) rpc('arreter_recherche').catch(() => {}) } }

const dernierId = c => c.messages.length ? c.messages[c.messages.length - 1].id : 0
async function majConv() {
  const id = convId(), l = ++lecture, d = await rpc('lire_conversation', { p_id: id })
  if (l !== lecture || page() !== 'conv' || convId() !== id) return
  const change = !conv || !d || conv.id !== d.id || conv.etape !== d.etape || conv.fin !== d.fin
  if (!d) $('#toast').hidden = true
  if (d && conv?.id === d.id && d.etape > conv.etape) toast(d.etape === 3 ? 'Vous êtes d\'accord tous les deux : la conversation est permanente.' : `Vous êtes d'accord tous les deux : ${ETAPES[d.etape][0]} de plus.`)
  if (change || dernierId(d) !== dernierId(conv)) bouge = Date.now()
  caler(d); conv = d || false
  if (change) dessiner(); else messages()
}
function messages() {
  const z = $('#fil'); if (!z || !conv) return
  const bas = !z.dataset.vu || z.scrollHeight - z.scrollTop - z.clientHeight < 120; z.dataset.vu = 1
  z.innerHTML = `<p class="note">${conv.etape === 3 ? 'Conversation permanente. Chacun peut la quitter à tout moment.' : `Vous avez ${ETAPES[conv.etape][0]}. Le temps continue même si tu fermes l'application.`}</p>` + conv.messages.map(m => `<p translate="no" class="m ${m.moi ? 'moi_' : ''}">${esc(m.texte)}</p>`).join('')
  if (bas) z.scrollTop = 1e9
  tic()
}
// Affichage du temps. Le serveur, lui, refuse tout message après la fin.
function tic() {
  document.querySelectorAll('[data-fin]').forEach(e => { e.textContent = duree(new Date(e.dataset.fin) - Date.now() - decalage) })
  const z = $('#accord'); if (page() !== 'conv' || !conv || !z || conv.etape === 3) return
  const r = reste(conv), [, total, avant] = ETAPES[conv.etape]
  $('#jauge').style.width = Math.max(0, Math.min(100, 100 * r / total)) + '%'
  if (r <= 0) { if (!conv.close) { conv.close = 1; setTimeout(() => lancer(majConv, $('#view')), 700) } return }
  const cle = r <= avant ? 'q' + conv.mon_accord : ''
  if (z.dataset.k === cle) return
  z.dataset.k = cle
  z.innerHTML = !cle ? '' : conv.mon_accord == null ? `<b>${conv.etape === 2 ? 'Rendre cette conversation permanente ?' : `Continuer pendant ${ETAPES[conv.etape + 1][0]} ?`}</b><div><button data-a="decider:1">Continuer</button><button class="n" data-a="decider:">M'arrêter là</button></div>`
    : conv.mon_accord ? '<span>Ton choix est noté. Si l\'autre est aussi d\'accord, la conversation continue.</span>' : '<span>La conversation s\'arrêtera à la fin du temps.</span><div><button class="n" data-a="decider:1">Finalement, continuer</button></div>'
  if ($('#fil')) $('#fil').scrollTop = 1e9
}

async function chargerMur(n = 0) {
  const f = filtre, [d, j] = await Promise.all([rpc('mur', { p_sujet: f || null, p_page: n }), n ? jour : rpc('aujourdhui').catch(() => jour)])
  jour = j
  if (f !== filtre) return // un autre filtre a été choisi entre-temps
  const vus = new Set(n ? liste.map(t => t.id) : [])
  liste = [...(n ? liste : []), ...d.filter(t => !vus.has(t.id))]; num = n; suite = d.length === 20; murLe = Date.now()
}
const quand = d => { const m = Math.max(0, (Date.now() - new Date(d)) / 6e4 | 0); return m < 2 ? 'à l\'instant' : m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${m / 60 | 0} h` : `il y a ${m / 1440 | 0} j` }

// Photo de profil : un personnage dessiné à partir du surnom. Le même surnom donne toujours le même personnage.
const CORPS = ['M6 48V29a18 18 0 0 1 36 0V48Z', 'M2 48C2 32 9 20 24 20S46 32 46 48Z', 'M8 48V23q0-9 9-9h14q9 0 9 9V48Z', 'M5 48C5 34 13 12 24 12S43 34 43 48Z', 'M4 48V35a10 10 0 0 1 6-13 14 14 0 0 1 28 0 10 10 0 0 1 6 13V48Z', 'M7 48V21c0-10 13-8 17-1 4-7 17-9 17 1V48Z', 'M5 48V30q0-3 2-5l5-7 6 4 6-8 6 8 6-4 5 7q2 2 2 5V48Z', 'M4 48c0-7 3-9 4-15C9 21 14 14 24 14s15 7 16 19c1 6 4 8 4 15Z']
const TETE = [16, 20, 14, 12, 14, 19, 14, 14] // haut de chaque corps, pour poser l'accessoire
const TEINTES = [['#ff5c35', '#1b0d0a'], ['#ffb52e', '#7a1f3d'], ['#7c5cff', '#ffd0e6'], ['#12b886', '#0b2b2a'], ['#ff8fb8', '#a3123f'], ['#2e6bff', '#ffd84a'], ['#ffe2c4', '#ff5c35'], ['#3a1a5e', '#ff7ab0'], ['#0e4f4a', '#ffb52e'], ['#c9f04d', '#263a12'], ['#e0245e', '#ffe2c4'], ['#8fd3ff', '#1a2f7a']]
function hasard(n) { // tirages toujours identiques pour un même surnom
  let h = 2166136261; for (const c of n.toLowerCase()) h = Math.imul(h ^ c.codePointAt(), 16777619) >>> 0
  return m => { h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; h = (h ^ (h >>> 13)) >>> 0; return h % m }
}
function motif(n, size) {
  const de = hasard(n), [fond, peau] = TEINTES[de(12)], c = de(8), y = 31 + de(3), e = 6.500 + de(3), r = 5.200 + de(3) * .6, dx = [-2, 0, 2][de(3)], dy = [-1.500, 0, 1.200][de(3)], genre = de(8), t = TETE[c]
  const oeil = (x, k) => genre === 6 || genre === 7 && k ? `<path d="M${x - 4.500} ${y}q4.500 4.500 9 0" fill="none" stroke="${fond}" stroke-width="2.600" stroke-linecap="round"/>`
    : `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/><circle cx="${x + dx}" cy="${y + dy}" r="${r * .5}" fill="#140a08"/>${genre === 4 || genre === 5 ? `<path d="M${x - r - .5} ${y - .5}a${r + .5} ${r + .5} 0 0 1 ${2 * r + 1} 0Z" fill="${peau}"/>` : ''}`
  const yeux = genre === 3 ? `<circle cx="24" cy="${y}" r="8.500" fill="#fff"/><circle cx="${24 + dx * 1.300}" cy="${y + dy}" r="4.200" fill="#140a08"/>` : oeil(24 - e, 0) + oeil(24 + e, 1)
  const plus = ['', '', `<path d="M24 ${t + 2}V${t - 6}" stroke="${peau}" stroke-width="2.400"/><circle cx="24" cy="${t - 7}" r="3.200" fill="${peau}"/>`, `<path d="M12 ${t + 9}L10 ${t - 4}L21 ${t + 3}ZM36 ${t + 9}L38 ${t - 4}L27 ${t + 3}Z" fill="${peau}"/>`, `<path d="M24 ${t + 2}q-1-9-9-8 1 8 9 8Zq1-9 9-8-1 8-9 8Z" fill="${peau}"/>`][de(5)]
  return `<svg class="mo" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true"><path fill="${fond}" d="M0 0H48V48H0Z"/>${plus}<path d="${CORPS[c]}" fill="${peau}"/>${yeux}</svg>`
}
// Couleur de carte assortie au personnage de l'auteur (style.css, .s0 à .s11).
const sombre = n => 's' + hasard(n)(12)
// Le logo : une bulle qui te regarde. « dort » : yeux fermés.
const bulle = (size, dort) => `<svg class="bulle" width="${size}" height="${size}" viewBox="10 12 80 80" aria-hidden="true"><path d="M50 14c22 0 38 14 38 33S72 80 50 80c-3 0-7 0-10-1L22 90l3-18C17 66 12 57 12 47 12 28 28 14 50 14Z" fill="#170b09"/>${dort ? '<path d="M25 47q10 9 20 0M55 47q10 9 20 0" fill="none" stroke="#fff3e6" stroke-width="5" stroke-linecap="round"/>' : '<g class="yeux"><circle cx="35.500" cy="47" r="13" fill="#fff3e6"/><circle cx="64.500" cy="47" r="13" fill="#fff3e6"/><g class="regard"><circle cx="40" cy="43" r="6.500" fill="#170b09"/><circle cx="69" cy="43" r="6.500" fill="#170b09"/></g></g>'}</svg>`
const INCONNU = '<svg class="mo" width="132" height="132" viewBox="0 0 48 48" aria-hidden="true"><path fill="#fff3e6" d="M0 0H48V48H0Z"/><path d="M6 48V29a18 18 0 0 1 36 0V48Z" fill="#170b09"/><text x="24" y="40" text-anchor="middle" font-size="22" font-weight="700" fill="#fff3e6">?</text></svg>'
// Bulle répond à chaque pensée, sauf si la personne l'a désactivée dans son profil.
const avecBulle = () => { try { return moi.ia && localStorage.bulle !== 'non' } catch { return moi.ia } }
const visage = (r, size) => r.ia ? `<span class="mo rb">${bulle(size - 10)}</span>` : motif(r.surnom, size)
// Bulle est en train d'écrire : on relit la pensée jusqu'à sa réponse, 15 secondes au plus.
const deBulle = () => fil.reponses.filter(r => r.ia).length
const attendre = id => { attend = { id, n: 0, fin: Date.now() + 15e3 } }
const fleche = (vers, c = '') => `<button class="ic${c}" data-a="go:${vers}" aria-label="Retour"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>`
const POINTS = '<svg viewBox="0 0 24 24"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg>'
const vedette = x => `<div class="vedette">${x}</div>`
const affiche = (tete, corps, vers) => `<div class="affiche"><div class="tete">${tete}</div>${vers === undefined ? '' : `${fleche(vers, ' rond')}`}${corps}</div>`
// Profil : des blocs de lignes. « actif » : un interrupteur (vrai ou faux), une flèche (absent), ou rien (null).
const SUITE = '<svg class="suite" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>'
const ligne = (a, d, t, sous, actif, c = '') => `<button class="ran${c}" data-a="${a}"${typeof actif === 'boolean' ? ` role="switch" aria-checked="${actif}"` : ''}>${dessin(d)}<span>${t}${sous ? `<small>${sous}</small>` : ''}</span>${typeof actif === 'boolean' ? '<i class="inter"></i>' : actif === null ? '' : SUITE}</button>`
const groupe = (t, ...l) => `<section><h3>${t}</h3><div class="bloc">${l.filter(Boolean).join('')}</div></section>`
// Les chiffres d'un membre, visibles par lui seul.
const LIEU = langue === 'en' ? 'en-GB' : 'fr-FR', nb = n => n.toLocaleString(LIEU), pluriel = (n, m) => m + ((langue === 'en' ? n !== 1 : n > 1) && !m.endsWith('»') ? 's' : '')
const tuiles = l => `<div class="tuiles">${l.map(([n, m, ou]) => `<div><strong>${nb(n)}</strong><span>${pluriel(n, m)}</span>${ou ? `<small>${ou}</small>` : ''}</div>`).join('')}</div>`
const barres = l => { const max = Math.max(4, ...l.map(x => x.n)), nom = d => new Date(d + 'T12:00:00Z').toLocaleDateString(LIEU, { weekday: 'short', timeZone: 'UTC' }).replace('.', '')
  return `<svg class="barres" viewBox="0 0 322 150" role="img" aria-label="${l.map(x => `${nom(x.jour)} ${x.n}`).join(', ')}"><path class="sol" d="M0 120.5H322"/>${l.map((x, i) => { const h = x.n / max * 92, X = i * 46 + 11, r = Math.min(4, h), t = i === 6 ? 'auj.' : nom(x.jour)
    return (x.n ? `<path class="b" d="M${X} 120v${r - h}q0-${r} ${r}-${r}h${24 - 2 * r}q${r} 0 ${r} ${r}v${h - r}z"/><text x="${X + 12}" y="${112 - h}">${nb(x.n)}</text>` : '') + `<text class="j" x="${X + 12}" y="140">${t}</text>` }).join('')}</svg>` }
const retour = (t, vers = 'accueil') => `<header class="top">${fleche(vers)}<h2>${t}</h2></header>`
const surnom = '<div><label for="nick">Surnom</label><input id="nick" maxlength="20" autocomplete="username" autocapitalize="none" spellcheck="false" required></div>'
const mdp = (t, a) => `<div><label for="pw">${t}</label><input id="pw" type="password" autocomplete="${a}" minlength="8" maxlength="72" required></div>`
const err = '<p class="err" role="alert"></p>'
let tous = false // la liste complète des sujets est dépliée
const rangs = () => [...new Set([...Object.keys(SUJETS).filter(k => moi.sujets.includes(k)), ...Object.keys(SUJETS)])] // les siens d'abord
const signe = k => choix.includes(k) ? 'M6 12.500l4 4 8-9' : 'M12 6v12M6 12h12'
const puces = l => `<div class="chips choix">${l.map(k => `<button type="button" class="chip" data-a="sujet:${k}" aria-pressed="${choix.includes(k)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${signe(k)}"/></svg>${SUJETS[k]}</button>`).join('')}</div>`
const aEnregistrer = () => choix.length && [...choix].sort().join() !== [...(moi?.sujets || [])].sort().join()

// Traduction à la demande. trad : ce qui est déjà traduit, par texte. La langue d'un texte se devine à ses petits mots.
let trad = {}
const MOTS = { fr: new Set('le la les un une des du est et je tu il elle nous vous pas que qui dans pour sur avec mon ma mes ton ta tes ce cette mais suis ai très trop quand quoi au aux en moi toi oui non ça ne se sa ses leur comme fait faut être avoir bien jamais toujours merci salut bonjour c j d l n qu sont était peut tout rien ici'.split(' ')), en: new Set('the is are was were i you he she it we they my your his her and not that this what with for have has had do dont does did will would can of to in at from be been so if when why how who just like love want never always yes about because there their all get out up too very good hello thanks people am im its m t s ve re'.split(' ')) }
function autreLangue(t) {
  const l = t.toLowerCase().match(/[a-zà-ÿœ]+/g) || [], n = k => l.filter(x => MOTS[k].has(x)).length, f = n('fr') + (/[éèêàùçœ]/i.test(t) ? 1 : 0), e = n('en')
  return f === e ? l.length > 4 : (f > e ? 'fr' : 'en') !== langue
}
const faite = t => { const x = trad[t.id]; return x && x.source === t.texte ? x : null }
const lu = t => { const x = faite(t); return x && x.vue ? { ...t, texte: x.texte, options: x.options || t.options } : t }
const traduction = t => { const x = faite(t); return !x && !(moi.traduction && autreLangue(t.texte)) ? '' : `<button class="txt rep" data-a="traduire:${t.id}">${x && x.vue ? 'Voir l\'original' : 'Traduire'}</button>${x && x.vue ? '<small class="parIa">Traduit par l\'IA</small>' : ''}` }

const points = (id, moi_, qui) => `<button class="ic" data-a="options:${id}:${moi_ ? 1 : ''}" aria-label="Options pour le texte de ${esc(qui)}">${POINTS}</button>`
const typo = t => esc(t).replace(/ ([?!:;»])/g, '\u00a0$1') // pas de « ? » seul à la ligne
const qui = t => `${esc(t.surnom)}${t.a_moi ? ' <small>(toi)</small>' : ''}`
// Les choix à voter. Les pourcentages n'arrivent du serveur qu'après le vote, ou pour l'auteur.
const choixVote = t => !t.options ? '' : `<div class="votes" role="group" aria-label="Voter">${t.options.map((o, i) => `<button data-a="voter:${t.id}:${i}" aria-pressed="${t.vote === i}" ${t.a_moi && t.genre !== 'sondage' ? 'disabled' : ''}>${t.resultat ? `<svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect width="${t.resultat[i]}" height="10"/></svg>` : ''}<span${t.genre === 'sondage' ? ' translate="no"' : ''}>${esc(o)}</span>${t.resultat ? `<b>${t.resultat[i]} %</b>` : ''}</button>`).join('')}</div>${t.a_moi && !t.resultat ? '<small class="clair">Tu verras ici ce que les autres en pensent.</small>' : ''}`
const carte = (t, seule) => `<article class="th ${sombre(t.surnom)}"><div class="who">${motif(t.surnom, 46)}<span>${qui(t)}${seule && t.a_moi ? ' <i class="au">Auteur</i>' : ''}<br><i>${t.genre === 'confession' ? 'Confession de 21 h' : SUJETS[t.sujet] || 'Nouveau sujet'}, ${quand(t.cree_le)}</i></span>${points(t.id, t.a_moi, t.surnom)}</div><p class="big" translate="no">${typo(lu(t).texte)}</p>${traduction(t) && `<div class="tr">${traduction(t)}</div>`}${seule || t.genre === 'sondage' ? choixVote(lu(t)) : ''}${seule ? actes(t) : `<button class="verre" data-a="go:pensee-${t.id}">Lire et répondre</button>`}</article>`
// Sans vote possible, le serveur a repéré une détresse : ni vote, ni « moi aussi », ni partage.
const actes = t => t.genre !== 'question' && !t.options ? '' : `${t.echos ? `<small class="clair">${t.echos > 1 ? 'Plusieurs personnes se reconnaissent' : 'Quelqu\'un se reconnaît'} dans ta pensée.</small>` : ''}<div class="chips">${!t.a_moi && ['pensee', 'confession'].includes(t.genre) ? `<button class="verre" data-a="moiAussi" aria-pressed="${t.echo}">Moi aussi</button>` : ''}${t.genre === 'confession' ? '' : '<button class="verre" data-a="partager">Partager</button>'}</div>`
const carteJour = (q, seule) => `<article class="th jour"><div class="who"><span>Question du jour</span></div><p class="big">${typo(q.texte)}</p>${choixVote(q)}${seule ? actes(q) : `<button class="verre" data-a="go:pensee-${q.id}">${!q.verrou ? 'Lire les réponses' : q.options ? 'Répondre' : 'Répondre pour lire les autres'}</button>`}</article>`
const LUNE = '<span class="mo lune"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14a8 8 0 1 1-10-10 7 7 0 0 0 10 10Z"/></svg></span>'
const hautMur = () => !jour ? '' : filtre === '21h' ? `<div class="banniere"><h2>Confessions de 21 h</h2><p>${jour.ouvertes ? 'C\'est ouvert jusqu\'à minuit.' : 'On peut écrire de 21 h à minuit, heure du Cameroun.'} Chaque confession disparaît après 24 heures.</p>${jour.ouvertes ? '<button class="go" data-a="confier">Me confesser</button>' : ''}</div>`
  : filtre && filtre !== 'tout' ? '' : `${jour.question ? carteJour(jour.question) : ''}<button class="rang" data-a="filtre:21h">${LUNE}<span><b>Confessions de 21 h</b><small>${jour.ouvertes ? '<strong>Ouvert jusqu\'à minuit</strong>' : jour.a_lire ? 'À lire avant qu\'elles disparaissent' : 'Ouvre ce soir à 21 h'}</small></span></button>`
// Les réponses à un commentaire se rangent sous lui. Dans un salon, tout reste dans l'ordre, avec un rappel du message visé.
const visee = r => r.parent && fil.reponses.find(x => x.id === r.parent)
const racine = r => { for (let p; (p = visee(r)); r = p); return r }
const debut = (t, n = 60) => { const s = t.replace(/\s+/g, ' ').trim(); return s.length <= n ? s : s.slice(0, n).replace(/\s\S*$/, '') + '…' } // le début, sans couper un mot
const ecrits = n => `${n} réponse${n > 1 ? 's' : ''}`
// « n » : nombre de réponses rangées sous ce commentaire. Elles ne s'affichent que si on le déplie.
const reponse = (r, sous, n) => { const v = visee(r), o = ouverts.includes(r.id)
  return `<div class="re${sous ? ' sous' : ''}" id="r-${r.id}">${visage(r, sous ? 30 : 36)}<div><b>${qui(r)}</b>${r.ia ? ' <i class="ia">IA</i>' : r.auteur ? ' <i class="au">Auteur</i>' : ''}${v ? `<button class="cite" data-a="revoir:${v.id}"><b>${esc(v.surnom)}</b> <span translate="no">${esc(debut(lu(v).texte, 40))}</span></button>` : ''}<p><span translate="no">${esc(lu(r).texte)}</span>${r.modifie ? ' <small>(modifié)</small>' : ''}</p><button class="txt rep" data-a="viser:${r.id}" aria-label="Répondre à ${esc(r.surnom)}">Répondre</button>${traduction(r)}${n ? `<button class="txt rep" data-a="deplier:${r.id}" aria-expanded="${o}">${o ? 'Masquer' : 'Voir'} ${ecrits(n)}</button>` : ''}</div>${points(r.id, r.a_moi, r.surnom)}</div>` }
const commentaires = () => fil.genre === 'salon' ? fil.reponses.map(r => reponse(r)).join('') : fil.reponses.filter(r => !visee(r)).map(r => { const l = fil.reponses.filter(x => x !== r && racine(x) === r); return reponse(r, 0, l.length) + (ouverts.includes(r.id) ? l.map(x => reponse(x, 1)).join('') : '') }).join('')
const ouvrirSous = id => { const r = fil.reponses.find(x => x.id === id), k = r && racine(r).id; if (k && !ouverts.includes(k)) ouverts.push(k) }
// Amène un commentaire au milieu de l'écran, même s'il est replié sous un autre.
function montrer(id) {
  if (page() !== 'pensee' || !fil || !fil.reponses.some(r => r.id === id)) return false
  if (racine(fil.reponses.find(r => r.id === id)).id !== id) ouvrirSous(id)
  majFil(); const z = $('.scr'), e = document.getElementById('r-' + id), a = e.getBoundingClientRect(), b = z.getBoundingClientRect()
  z.scrollTop += a.top - b.top - Math.max(0, (b.height - a.height) / 2); e.classList.add('vu'); return true
}
const suiteFil = () => fil.genre === 'salon' ? `<p class="note pad">Ici, tout le monde se parle. Les messages disparaissent après 7 jours.</p>${commentaires() || '<p class="note">Personne n\'a encore parlé. Lance la discussion.</p>'}`
  : (fil.genre === 'question' ? carteJour(fil, 1) : carte(fil, 1)) + commentaires() + (attend?.id === fil.id ? `<div class="re" role="status">${visage({ ia: 1 }, 36)}<div><b>Bulle</b> <i class="ia">IA</i><p class="ecrit">écrit…</p></div></div>` : fil.reponses.length ? '' : `<p class="pad"><small>${fil.verrou ? `${fil.options ? 'Vote ou réponds' : 'Réponds'} pour lire ce que les autres ont dit.` : 'Pas encore de réponse.'}</small></p>`) + '<div class="pad"><button class="alt" data-a="suivante">Pensée suivante</button></div>'
// Dit à qui on répond, et rappelle le surnom tiré pour une confession.
const ici = () => { const v = cible && fil.reponses.find(r => r.id === cible); if (v) return `<span>Tu réponds à <b>${v.a_moi ? 'toi-même' : esc(v.surnom)}</b><small class="cite" translate="no">${esc(debut(lu(v).texte))}</small></span><button type="button" class="txt" data-a="viser:">Annuler</button>`
  return fil.genre === 'confession' && fil.a_moi ? `<span>Ici, tu es <b>${esc(fil.surnom)}</b>, pas ${esc(moi.surnom)}.</span>` : '' }
// Redessine la pensée sans toucher au texte en cours de saisie.
function majFil(fin) { const z = $('.scr'); if (page() !== 'pensee' || !fil || !z) return; const y = z.scrollTop, bas = fin || fil.genre === 'salon' && z.scrollHeight - y - z.clientHeight < 120; z.innerHTML = suiteFil(); $('#ici').innerHTML = ici(); traduire(z); z.scrollTop = bas ? 1e9 : y }

// Image à partager : le texte, jamais le surnom ni le personnage.
async function image(t) {
  try { await Promise.all([document.fonts.load('500 60px Archivo'), document.fonts.load('600 40px Figtree')]) } catch {}
  const c = document.createElement('canvas'), x = c.getContext('2d'), L = c.width = 1080, H = c.height = 1920
  const boite = (X, Y, l, h, r, teinte) => { x.fillStyle = teinte; x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + l, Y, X + l, Y + h, r); x.arcTo(X + l, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + l, Y, r); x.fill() }
  const rond = (X, Y, r, teinte) => { x.fillStyle = teinte; x.beginPath(); x.arc(X, Y, r, 0, 7); x.fill() }
  const lignes = (texte, large) => texte.split('\n').flatMap(p => { const l = ['']; for (let m of p.split(' ')) { while (x.measureText(m).width > large) { let k = m.length; while (k > 1 && x.measureText(m.slice(0, k)).width > large) k--; l.push(m.slice(0, k)); m = m.slice(k) } const essai = l[l.length - 1] ? l[l.length - 1] + ' ' + m : m; if (x.measureText(essai).width > large) l.push(m); else l[l.length - 1] = essai } return l.filter((v, i) => v || !i) })
  x.fillStyle = '#ff5c35'; x.fillRect(0, 0, L, H); x.textBaseline = 'middle'; x.textAlign = 'left'
  x.save(); x.translate(430, 190); x.scale(2.2, 2.2); x.fillStyle = '#170b09'; x.fill(new Path2D('M50 14c22 0 38 14 38 33S72 80 50 80c-3 0-7 0-10-1L22 90l3-18C17 66 12 57 12 47 12 28 28 14 50 14Z'))
  for (const k of [35.5, 64.5]) { rond(k, 47, 13, '#fff3e6'); rond(k + 4.5, 43, 6.5, '#170b09') } x.restore()
  const o = t.genre === 'sondage' || t.genre === 'question' ? t.options || [] : []; let taille = 84, l
  do { taille -= 4; x.font = `500 ${taille}px Archivo, sans-serif`; l = lignes(t.texte.replace(/ ([?!:;»])/g, '\u00a0$1'), 760) } while (taille > 40 && l.length * taille * 1.3 > 820 - o.length * 110)
  const corps = l.length * taille * 1.3, h = corps + (o.length ? o.length * 110 + 30 : 0) + 160, y = 880 - h / 2
  boite(80, y, 920, h, 70, '#f4eee7'); x.fillStyle = '#17100c'; l.forEach((v, i) => x.fillText(v, 160, y + 80 + (i + .5) * taille * 1.3))
  x.textAlign = 'center'; o.forEach((v, i) => { const Y = y + 110 + corps + i * 110; boite(160, Y, 760, 90, 45, '#e5dbd0'); x.fillStyle = '#17100c'; x.font = '600 38px Figtree, sans-serif'; x.fillText(v, L / 2, Y + 47, 700) })
  x.fillStyle = '#170b09'; x.font = '500 62px Archivo, sans-serif'; x.fillText(T('Et toi, tu en penses quoi ?'), L / 2, 1480, 940)
  x.font = '600 38px Figtree, sans-serif'; x.fillText(T('Réponds sans donner ton nom'), L / 2, 1560); boite(140, 1620, 800, 96, 48, '#170b09'); x.fillStyle = '#fff3e6'; x.fillText(location.host, L / 2, 1670, 740)
  return c
}
// Pour la modération : des nombres, jamais des surnoms. Relus toutes les 30 secondes.
let presents = null
const compteurs = () => !presents ? '' : tuiles([[presents.ligne, 'membre', 'en ligne maintenant'], [presents.comptes, 'compte', `${nb(presents.jour)} actifs en 24 h`]])
const reglageIa = () => `<h3 class="t">Bulle, l'IA</h3><section class="dossier"><p>${!regIa.cle ? 'Il manque la clé Groq.' : regIa.active ? 'Bulle est allumée.' : 'La clé est enregistrée. Bulle est éteinte.'}</p>${regIa.essai ? `<p class="copie" translate="no">« J'ai raté mon entretien ce matin, je me sens nul. »<br><b>Bulle :</b> ${esc(regIa.essai)}</p>` : ''}${regIa.cle ? `<div class="chips"><button class="chip" data-a="allumer:${regIa.active ? 0 : 1}">${regIa.active ? 'Éteindre' : 'Allumer'} Bulle</button></div>` : ''}<form data-f="cleIa"><label for="cle-ia">${regIa.cle ? 'Changer la clé' : 'Clé Groq'}</label><input id="cle-ia" type="password" autocomplete="off" autocapitalize="none" required><button class="go">Enregistrer et essayer</button></form><small>La clé reste sur le serveur. Personne ne peut la relire ici.</small></section>`
const onglets = p => `<nav aria-label="Principal">${[['mur', 'Mur', 'M4 5h16M4 12h16M4 19h10'], ['salon', 'Salon', 'M12 3a9 9 0 1 0 9 9M12 8a4 4 0 1 0 4 4M17 3l4 4M21 3l-4 4'], ['conversations', 'Conversations', 'M4 5h16v11H10l-5 4v-4H4z'], ['profil', 'Profil', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6']].map(([k, n, d]) => `<button data-a="go:${k}" class="${k === 'conversations' && nouveau || k === 'mur' && nbAvis ? 'neuf' : ''}" ${p === k ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>${n}</button>`).join('')}</nav>`

const V = {
  mur: () => `<header class="top"><h1 class="lu">Le mur</h1><button class="chip" data-a="filtre:" aria-pressed="${!filtre}">Pour moi</button>${cloche()}<button class="ic" data-a="actualiser" aria-label="Actualiser"><svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.3-5.7L20 8.500M20 4v4.500h-4.500"/></svg></button><button class="go" data-a="go:ecrire">Écrire</button></header><div class="chips file">${[['tout', 'Tout'], ['21h', '21 h'], ...rangs().map(k => [k, SUJETS[k]])].map(([k, v]) => `<button class="chip" data-a="filtre:${k}" aria-pressed="${filtre === k}">${v}</button>`).join('')}</div><div class="scr">${err}${!liste ? '<p class="pad">Chargement…</p>' : hautMur() + (liste.map(t => carte(t)).join('') || (filtre === '21h' ? '<p class="pad">Aucune confession pour le moment.</p>' : `<div class="pad"><h2>Rien ici pour le moment</h2><p>Écris la première pensée, ou regarde tous les sujets.</p></div>`))}${liste && suite ? '<div class="pad"><button class="alt" data-a="plus">Voir plus</button></div>' : ''}</div>`,
  conditions: () => affiche(bulle(72), `<div class="feuille"><h1>Nos conditions</h1><p>Anonymous a maintenant des conditions d'utilisation et une politique de confidentialité. Lis-les, puis accepte les conditions pour continuer.</p>${LIENS}${err}<button class="go" data-a="accepter">J'ai 18 ans ou plus et j'accepte</button><button class="alt" data-a="sortir">Se déconnecter</button><button class="txt bad" data-a="verif:suppression">Supprimer mon compte</button></div>`),
  panne: () => `<div class="salon">${vedette(bulle(150, 1))}<h1>Pas de connexion</h1><p>${esc(panne)}</p><button class="go" data-a="reessayer">Réessayer</button></div>`,
  suspendu: () => `<div class="salon">${vedette(bulle(150, 1))}<h1>Compte suspendu</h1><p>La modération a suspendu ce compte après un ou plusieurs signalements. Tu ne peux plus lire ni écrire.</p><button class="go" data-a="sortir">Se déconnecter</button><button class="txt" data-a="verif:suppression">Supprimer mon compte</button>${LIENS}</div>`,
  bloques: () => `${retour('Personnes bloquées', 'profil')}<div class="scr">${err}${!bloques ? '<p class="pad">Chargement…</p>' : bloques.map(b => `<div class="rang">${motif(b.surnom, 46)}<span><b>${esc(b.surnom)}</b></span><button class="alt" data-a="debloquer:${b.id}">Débloquer</button></div>`).join('') || '<p class="pad">Tu n\'as bloqué personne.</p>'}</div>`,
  moderation: () => `${retour('Modération', 'profil')}<div class="scr">${err}<div id="compteurs">${compteurs()}</div>${!dossiers ? '<p class="pad">Chargement…</p>' : dossiers.map((d, i) => `<section class="dossier"><h3>${d.motifs.map(m => MOTIFS[m]).join(', ')}</h3><small>${{ pensee: 'Pensée', reponse: 'Réponse', conversation: 'Conversation' }[d.origine]} de ${esc(d.surnom || 'un compte supprimé')}, ${quand(d.cree_le)}.${d.plusieurs ? ' Signalé par plusieurs personnes.' : ''}${d.deja_averti ? ' Déjà averti.' : ''}</small><p class="copie" translate="no">${esc(d.copie)}</p><div class="chips"><button class="chip" data-a="traiter:${i}:classer">Classer</button>${d.origine !== 'conversation' ? `<button class="chip" data-a="traiter:${i}:retirer">Retirer le texte</button>` : ''}${d.surnom ? `<button class="chip" data-a="traiter:${i}:avertir">Avertir</button><button class="chip bad" data-a="traiter:${i}:suspendre">Suspendre</button>` : ''}</div></section>`).join('') || '<p class="pad">Aucun signalement à traiter.</p>'}${exclus.length ? `<h3 class="t">Comptes suspendus</h3>${exclus.map(x => `<div class="rang"><span><b>${esc(x.surnom)}</b></span><button class="alt" data-a="lever:${esc(x.surnom)}">Rétablir</button></div>`).join('')}` : ''}${regIa ? reglageIa() : ''}</div>`,
  salon: () => cherche ? `<div class="salon" role="status">${vedette(`<div class="ondes"><i></i><i></i></div>${motif(moi.surnom, 150)}`)}<h1>On cherche quelqu'un</h1><p id="attente">Garde l'application ouverte. Rappel : ne donne ni nom, ni numéro, ni compte, ni adresse.</p><button class="txt" data-a="annuler">Annuler</button></div>`
    : `<div class="salon">${vedette(`<div class="duo">${motif(moi.surnom, 132)}${INCONNU}</div>`)}<h1>Cinq minutes avec quelqu'un</h1><p>Une personne au hasard. Vous continuez seulement si vous le voulez tous les deux.</p>${err}<button class="go" data-a="commencer">Commencer une conversation</button>${salons ? `<h2>Salons par thème</h2><div>${salons.map(x => `<button class="rang large" data-a="go:pensee-${x.id}">${motif(x.nom, 46)}<span><b>${esc(x.nom)}</b><small>${x.dernier ? 'Dernier message ' + quand(x.dernier) : 'Lance la discussion'}</small></span></button>`).join('')}</div>` : ''}</div>`,
  conversations: () => {
    const rang = c => `<button class="rang" data-a="go:conv-${c.id}">${motif(c.surnom, 46)}<span><b>${esc(c.surnom)}</b><small>${c.nouveau ? '<strong>Nouveau message</strong>' : c.apercu ? `<span translate="no">${esc(c.apercu)}</span>` : 'Aucun message'}</small></span>${c.fin ? `<small data-fin="${esc(c.fin)}">${duree(reste(c))}</small>` : ''}</button>`
    const a = (convs || []).filter(c => c.etape < 3), b = (convs || []).filter(c => c.etape === 3)
    return `<header class="top"><h1>Conversations</h1>${cloche()}</header><div class="scr">${err}${!convs ? '<p class="pad">Chargement…</p>' : `${convs.length ? '' : `<div class="banniere"><h2>Personne au bout du fil</h2><p>Va au salon pour rencontrer quelqu'un au hasard.</p><button class="go" data-a="go:salon">Aller au salon</button></div>`}<h3 class="t">En cours</h3>${a.map(rang).join('') || '<p class="t"><small>Aucune pour le moment.</small></p>'}<h3 class="t">Permanentes</h3>${b.map(rang).join('') || '<p class="t"><small>Elles apparaissent quand vous choisissez tous les deux de continuer jusqu\'au bout.</small></p>'}${finies.length ? `<h3 class="t">Terminées depuis moins de 24 heures</h3>${finies.map(f => `<div class="rang"><span><b>Conversation disparue</b><small>${quand(f.finie_le)}</small></span><button class="txt bad" data-a="motifs:${f.id}">Signaler</button></div>`).join('')}` : ''}`}</div>`
  },
  conv: () => conv === null ? `${retour('Conversation', 'conversations')}${err}<p class="pad">Chargement…</p>`
    : !conv ? `<div class="salon">${vedette(bulle(150, 1))}<h1>Conversation terminée</h1><p>Elle a disparu pour vous deux, et vous ne serez plus associés. Tu peux encore la signaler pendant 24 heures.</p><button class="go" data-a="go:salon">Rencontrer quelqu'un d'autre</button><button class="txt" data-a="motifs:${esc(convId())}">Signaler</button><button class="txt" data-a="bloquer:${esc(convId())}">Bloquer cette personne</button><button class="txt" data-a="go:mur">Retour au mur</button></div>`
    : `<header class="top">${fleche('conversations')}${motif(conv.surnom, 36)}<h2>${esc(conv.surnom)}</h2>${conv.fin ? `<span class="temps" role="timer" data-fin="${esc(conv.fin)}"></span>` : ''}<button class="ic" data-a="menuConv" aria-label="Options">${POINTS}</button></header>${conv.fin ? '<div class="piste"><i id="jauge"></i></div>' : ''}<div class="scr" id="fil" aria-live="polite"></div><div id="accord"></div><form class="bar" data-f="message">${err}<textarea id="d-message" rows="1" maxlength="500" placeholder="Ton message" aria-label="Ton message" required>${esc(brouillon.message || '')}</textarea><button class="go">Envoyer</button></form>`,
  ecrire: () => {
    const m = mode === 'confession' && !jour?.ouvertes ? 'pensee' : mode, conf = m === 'confession'
    return affiche(conf ? bulle(76) : motif(moi.surnom, 76), `<form class="feuille" data-f="publier" data-mode="${m}"><h1>${{ pensee: 'Une pensée', sondage: 'Un sondage', confession: 'Une confession' }[m]}</h1><div class="chips">${[['pensee', 'Pensée'], ['sondage', 'Sondage'], ...(jour?.ouvertes ? [['confession', 'Confession de 21 h']] : [])].map(([k, v]) => `<button type="button" class="chip" data-a="mode:${k}" aria-pressed="${m === k}">${v}</button>`).join('')}</div><div><label for="d-pensee">${{ pensee: 'Qu\'est-ce que tu penses vraiment ?', sondage: 'Ta question', confession: 'Qu\'est-ce que tu n\'as jamais dit ?' }[m]}</label><textarea id="d-pensee" rows="${m === 'sondage' ? 3 : 6}" maxlength="280" ${m === 'sondage' ? 'placeholder="Qui est le plus rapide ?"' : ''} required>${esc(brouillon.pensee || '')}</textarea></div>${m === 'sondage' ? `<div class="options"><b>Les choix</b>${[0, 1, 2, 3].map(i => `<input id="d-c${i}" maxlength="40" aria-label="Choix ${i + 1}" placeholder="${['Mbappé', 'Bale', 'Un autre choix, si tu veux', 'Un dernier, si tu veux'][i]}" value="${esc(brouillon['c' + i] || '')}" ${i < 2 ? 'required' : ''}>`).join('')}</div>` : ''}${conf ? '' : `<b>Sujet</b><div class="chips">${rangs().filter(k => tous || moi.sujets.includes(k) || k === sujetEcrit).map(k => `<button type="button" class="chip" data-a="sujetEcrit:${k}" aria-pressed="${(sujetEcrit || moi.sujets[0]) === k}">${SUJETS[k]}</button>`).join('')}${tous || moi.sujets.length === Object.keys(SUJETS).length ? '' : '<button type="button" class="chip plus" data-a="tous">Autres sujets</button>'}</div>`}<small>${conf ? 'Ta confession est signée d\'un surnom tiré au hasard, pas du tien. Elle disparaît dans 24 heures. Deux par soir au plus.' : `Signé ${esc(moi.surnom)}. Les autres peuvent partager ton texte en image, sans surnom. Trois par jour au plus.`} N'écris ni nom, ni adresse, ni numéro : ils sont masqués.</small>${avecBulle() ? '<small id="bulle">Bulle, l\'IA d\'Anonymous, va te répondre. Ta pensée lui est envoyée sans ton surnom. Tu peux la désactiver dans ton profil.</small>' : ''}${err}<button class="go">Publier</button></form>`, 'mur')
  },
  pensee: () => fil === null ? `${retour('Pensée', 'mur')}${err}<p class="pad">Chargement…</p>` : !fil ? `${retour('Pensée', 'mur')}<p class="pad">Cette pensée n'existe plus, ou tu l'as masquée.</p>` : `${fil.genre === 'salon' ? retour(esc(fil.texte), 'salon') : retour({ question: 'Question du jour', sondage: 'Sondage', confession: 'Confession' }[fil.genre] || 'Pensée', 'mur')}<div class="scr">${suiteFil()}</div><form class="bar" data-f="repondre"><small id="ici">${ici()}</small>${err}<textarea id="d-reponse" rows="${fil.genre === 'salon' ? 1 : 2}" maxlength="280" placeholder="${fil.genre === 'salon' ? 'Ton message' : fil.verrou ? 'Ta réponse' : 'Répondre'}" aria-label="Répondre" required>${esc(brouillon.reponse || '')}</textarea><button class="go">Envoyer</button></form>`,
  accueil: () => affiche(`${bulle(190)}<strong>Anonymous</strong><span>Découvre les gens par ce qu'ils pensent</span>`, `<div class="feuille"><h1>Dis ce que tu penses vraiment</h1><p>Pas de vraie photo, pas d'abonnés, pas de course aux likes.</p><button class="go" data-a="go:inscription">Recevoir un surnom</button><button class="alt" data-a="go:connexion">J'ai déjà un surnom</button>${boutonInstaller()}${LIENS}<button class="txt" data-a="parler:${langue === 'en' ? 'fr' : 'en'}">${langue === 'en' ? 'Français' : 'English'}</button></div>`),
  inscription: () => affiche(`<span id="apercu">${motif(noms[0]?.surnom || '', 96)}</span>`, `<form class="feuille" data-f="inscription"><h1>Ton surnom</h1><p>L'application te le donne, avec ton personnage, pour que personne ne te reconnaisse.</p><input id="nick" class="donne" value="${noms[0]?.surnom || '…'}" autocomplete="username" aria-label="Ton surnom" readonly><button type="button" class="alt" data-a="autre">Un autre surnom</button>${mdp('Mot de passe', 'new-password')}<small>8 caractères au moins. Retiens ton surnom\u00a0: il sert à te connecter et ne pourra plus changer.</small><label class="check"><input type="checkbox" id="age" required><span>J'ai 18 ans ou plus et j'accepte les <a href="conditions.html" target="_blank">conditions d'utilisation</a></span></label>${err}<button class="go">Continuer</button><small>Ni e-mail, ni numéro. Les autres ne voient que ton surnom. Le service, lui, traite des données techniques et peut devoir répondre à la justice. <a href="confidentialite.html" target="_blank">Politique de confidentialité</a></small></form>`, 'accueil'),
  connexion: () => affiche(bulle(72), `<form class="feuille" data-f="connexion"><h1>Se connecter</h1>${surnom}${mdp('Mot de passe', 'current-password')}${err}<button class="go">Entrer</button><button type="button" class="txt" data-a="go:recuperation">Mot de passe oublié</button></form>`, 'accueil'),
  recuperation: () => affiche(bulle(72), `<form class="feuille" data-f="recuperation"><h1>Retrouver ton compte</h1>${surnom}<div><label for="cs">Code de secours</label><input id="cs" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX" required></div>${mdp('Nouveau mot de passe', 'new-password')}${err}<button class="go">Changer le mot de passe</button><small>Tes autres appareils seront déconnectés et tu recevras un nouveau code.</small></form>`, 'accueil'),
  code: () => affiche(motif(nomCode, 96), `<div class="feuille"><h1>Note ton surnom et ce code</h1><p>Ton surnom\u00a0: <b>${esc(nomCode)}</b></p><p>Sans e-mail, ce code est le seul moyen de retrouver ton compte si tu oublies ton mot de passe. Il ne sera plus affiché.</p><div class="code">${esc(code)}</div><button class="alt" data-a="copier">Copier le surnom et le code</button><button class="go" data-a="note">Je l'ai noté</button></div>`),
  sujets: () => `<div class="scr pad"><h1>De quoi veux-tu parler ?</h1><p>Choisis au moins un sujet. Tu pourras changer plus tard. « Politique », « Croyances », « Sexe » et « Bien-être » peuvent révéler des choses intimes\u00a0: ils sont facultatifs. Sans le sujet « Sexe », ces pensées n'apparaissent pas dans « Tout ».</p>${puces(Object.keys(SUJETS))}${err}<button class="go colle" data-a="sujets" ${choix.length ? '' : 'disabled'}>Continuer</button></div>`,
  insights: () => { const c = chiffres, r = c?.recus, f = c?.faits
    return `${retour('Mes insights', 'profil')}<div class="scr pad">${err}${!c ? '<p>Chargement…</p>' : `<div class="heros"><strong>${nb(c.gens)}</strong><p>${!c.gens ? 'réaction pour le moment' : `${c.gens > 1 ? 'personnes ont réagi' : 'personne a réagi'} à ce que tu écris`}</p><small>Ces chiffres sont privés : personne d'autre ne les voit.</small></div>
<h3>Ce que tu reçois</h3>${tuiles([[r.commentaires, 'commentaire', 'sous tes pensées'], [r.reponses, 'réponse', 'à tes commentaires'], [r.votes, 'vote', 'sur tes pensées'], [r.echos, '« Moi aussi »', 'sur tes pensées']])}
${c.jours.some(x => x.n) ? `<h3>Commentaires et réponses reçus, 7 derniers jours</h3><div>${barres(c.jours)}</div>` : ''}
${c.top.length ? `<h3>Ce qui a fait le plus réagir</h3><div>${c.top.map(t => `<button class="rang large" data-a="go:pensee-${t.id}"><span><b translate="no">${esc(t.texte)}</b><small>${[[t.commentaires, 'commentaire'], [t.votes, 'vote'], [t.echos, '« Moi aussi »']].filter(x => x[0]).map(([n, m]) => `${nb(n)} ${pluriel(n, m)}`).join(', ')}</small></span></button>`).join('')}</div>` : '<p>Publie une pensée ou un sondage : tu verras ici ce qui fait le plus réagir.</p>'}
<h3>Ce que tu fais</h3>${tuiles([[f.pensees, 'pensée'], [f.sondages, 'sondage'], [f.commentaires, 'commentaire'], [f.votes, 'vote'], [f.echos, '« Moi aussi »'], [f.confessions, 'confession', 'en ligne'], [f.salons, 'message', 'en salon, 7 jours'], [f.rencontres, 'rencontre', 'au hasard']])}
<small>Un texte effacé ne compte plus. Les réponses de Bulle ne comptent pas.</small>`}</div>` },
  profil: () => { const n = moi.sujets.length
    return `<header class="top"><h1>Profil</h1>${cloche()}</header><div class="scr pad profil"><div class="carte ${sombre(moi.surnom)}">${motif(moi.surnom, 104)}<h2>${esc(moi.surnom).replace('_', '_<wbr>')}</h2><p>C'est ton identité ici. Seules tes confessions de 21 h ont un autre surnom.</p></div>${err}
${groupe('Mon activité', ligne('go:insights', 'M5 20v-7M12 20V5M19 20v-10', 'Mes insights', 'Tes réactions en chiffres'), ligne('go:messujets', 'M9 4L7 20M17 4l-2 16M4 9h16M4 15h16', 'Mes sujets', `${n} sujet${n > 1 ? 's' : ''} suivi${n > 1 ? 's' : ''}`))}
${groupe('Réglages', ligne('avis', 'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4', 'Notifications', 'Quand on te répond', !!avis), moi.ia && ligne('bulle', 'M4 5h16v11H10l-5 4v-4H4zM9 10.500h.01M15 10.500h.01', 'Réponses de Bulle', 'L\'IA répond à tes pensées', avecBulle()), ligne('langue', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', 'Langue', langue === 'en' ? 'English' : 'Français'), moi.traduction && ligne('traduction', 'M3 6h11M8 4v2M11.500 6c-1 4-4 7-8 8.500M5.500 9c1 2.500 3.500 4.500 6 5.500M12 20l4.500-10L21 20M13.700 16.500h5.600', 'Traduction de mes textes', 'Les autres les lisent dans leur langue', !!moi.traduire), !installee() && ligne('installer', 'M12 4v11M8 11l4 4 4-4M5 20h14', 'Installer l\'application'))}
${groupe('Sécurité', ligne('verif:nouveau_code', 'M12 8a4 4 0 1 0-8 0 4 4 0 0 0 8 0zM11 11l9 9M17 17l2-2', 'Nouveau code de secours'), ligne('go:bloques', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM5.700 5.700l12.600 12.600', 'Personnes bloquées'), moi.role === 'moderateur' && ligne('go:moderation', 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z', 'Modération'))}
${groupe('À propos', ...[['conditions', 'M6 3h9l4 4v14H6zM9 12h7M9 16h7', 'Conditions d\'utilisation'], ['confidentialite', 'M6 11h12v10H6zM8 11V8a4 4 0 0 1 8 0v3', 'Confidentialité'], ['protection-mineurs', 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 21c0-4 3-7 7-7s7 3 7 7', 'Protection des mineurs']].map(([p, d, t]) => `<a class="ran" href="${p}.html" target="_blank">${dessin(d)}<span>${t}</span>${SUITE}</a>`))}
${groupe('Compte', ligne('sortir', 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9', 'Se déconnecter', '', null), ligne('verif:suppression', 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', 'Supprimer mon compte', '', null, ' bad'))}
<small class="liens">Anonymous, version ${VERSION.slice(8, 14)}${prete ? ', mise à jour en attente' : ''}</small></div>` },
  notifications: () => `${retour('Notifications', 'mur')}<div class="scr">${err}${!avisRecus ? '<p class="pad">Chargement…</p>' : `${avis ? '' : `<button class="rang" data-a="activerAvis">${LUNE.replace(/<path.*?>/, '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>')}<span><b>Activer les notifications</b><small>Même quand l'application est fermée</small></span></button>`}${avisRecus.map(a => `<button class="rang recu${a.nouveau ? ' frais' : ''}" data-a="go:pensee-${a.pensee}/${a.id}">${motif(a.surnom, 46)}<span><b>${esc(a.surnom)} a répondu à ${CIBLES[a.quoi]}</b><small class="cite" translate="no">${esc(debut(a.cite))}</small><span translate="no">${esc(a.texte)}</span><small>${quand(a.cree_le)}</small></span></button>`).join('') || '<div class="pad"><h2>Rien pour le moment</h2><p>Les réponses à tes pensées et à tes commentaires arriveront ici.</p></div>'}`}</div>`,
  messujets: () => `${retour('Mes sujets', 'profil')}<div class="scr pad"><p>Choisis ce que tu veux voir dans « Pour moi ».</p>${err}${puces(rangs())}<button class="go colle" data-a="sujets" ${aEnregistrer() ? '' : 'disabled'}>Enregistrer</button></div>`,
}
const PUBLIC = ['accueil', 'inscription', 'connexion', 'recuperation']
function page() { // la page demandée, corrigée selon l'état du compte
  const p = location.hash.slice(1)
  if (panne) return 'panne'
  if (code) return 'code'
  if (!moi) { if (/^pensee-/.test(p)) apres = p; return PUBLIC.includes(p) ? p : 'accueil' }
  if (moi.suspendu) return 'suspendu'
  if (moi.a_accepter) return 'conditions'
  if (!moi.sujets.length) return 'sujets'
  const n = p.split('-')[0]
  return ['ecrire', 'pensee', 'salon', 'conversations', 'conv', 'profil', 'bloques', 'insights', 'messujets', 'notifications'].includes(n) || n === 'moderation' && moi.role === 'moderateur' ? n : 'mur'
}
function dessiner() { if (window.reprise) return; const p = page(); $('#view').innerHTML = V[p]() + (['mur', 'salon', 'conversations', 'profil'].includes(p) ? onglets(p) : ''); $('#view').classList.toggle('barre', !!$('#view nav')); if (p === 'conv') messages(); traduire($('#view')) }
// Redessine sans faire bouger la page.
function redessiner() { const z = () => $('.scr') || $('.affiche') || $('.salon'), y = z()?.scrollTop || 0; dessiner(); if (z()) z().scrollTop = y }
// Dessine l'écran demandé, puis charge ses données.
async function ouvrir() {
  const p = page()
  if (p !== 'salon') arreter()
  if (p === 'conv') {
    if (conv?.id !== convId()) { conv = null; brouillon.message = '' }
    dessiner(); await majConv()
  } else if (p === 'conversations') {
    if (!convs) dessiner()
    poserConvs(await rpc('mes_conversations')); finies = await rpc('conversations_finies'); if (page() === p) dessiner()
  } else if (p === 'notifications') {
    if ($('#toast button')) $('#toast').hidden = true
    dessiner(); const l = await rpc('mes_avis'); avisRecus = l; if (page() === p) { dessiner(); sonner(0); await rpc('avis_lus') }
  } else if (p === 'insights') {
    dessiner(); chiffres = await rpc('mes_chiffres'); if (page() === p) dessiner()
  } else if (p === 'bloques') {
    dessiner(); bloques = await rpc('mes_blocages'); if (page() === p) dessiner()
  } else if (p === 'moderation') {
    dessiner(); [dossiers, exclus, regIa, presents] = await Promise.all([rpc('a_traiter'), rpc('suspendus'), rpc('regler_ia'), rpc('compteurs')]); if (page() === p) dessiner()
  } else if (p === 'mur') {
    if (Date.now() - murLe > 3e5) liste = null
    if (!liste) { murY = 0; dessiner(); await chargerMur() }
    if (page() === 'mur') { dessiner(); $('.scr').scrollTop = murY; annoncer() }
  } else if (p === 'salon') {
    dessiner(); if (!cherche) { salons = await rpc('salons'); if (page() === p && !cherche) redessiner() }
  } else if (p === 'inscription') {
    dessiner(); if (!noms.length) await A.autre()
  } else if (p === 'pensee') {
    const id = penseeId()
    if (fil?.id !== id) { fil = null; brouillon.reponse = ''; ouverts = [] }
    dessiner()
    const d = await rpc('lire_pensee', { p_id: id })
    if (penseeId() === id) { const neuf = fil?.genre !== 'salon'; fil = d || false; if (!$('#d-reponse')?.value) dessiner(); else majFil(); if (neuf && fil?.genre === 'salon' && $('.scr')) $('.scr').scrollTop = 1e9
      if (saut) { const s = saut; saut = ''; if (!montrer(s) && fil) toast('Ce commentaire n\'est plus visible.') } }
  } else dessiner()
}
// Membres inscrits avant la traduction : rien n'est traduit tant qu'ils n'ont pas répondu ici.
function annoncer() {
  if (!moi.traduction || moi.traduire !== null || $('#dlg').open) return
  feuille(`<div class="in"><h2>Nouveau : la traduction</h2><p>Un bouton « Traduire » permet de lire les textes écrits dans une autre langue. Le texte est alors envoyé à une IA, Groq, sans le surnom. Les messages privés ne sont jamais traduits.</p><p>Les autres peuvent-ils traduire tes textes ? Tu pourras changer d'avis dans ton profil.</p>${err}<button class="go" data-a="traduction:oui">Oui, d'accord</button><button class="alt" data-a="traduction:non">Non, pas mes textes</button></div>`)
}
const route = () => { saut = location.hash.split('/')[1] || ''; lancer(ouvrir, $('#view')) }
function aller(p) { if (location.hash.slice(1) === p) route(); else location.hash = p }
function toast(t, bouton, fn) {
  const e = $('#toast'); e.innerHTML = `<span>${esc(t)}</span>${bouton ? `<button>${bouton}</button>` : ''}`
  if (bouton) e.querySelector('button').onclick = () => { e.hidden = true; lancer(fn, e) }
  e.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => e.hidden = true, 6000)
}
// Avant iOS 15.4, les fenêtres <dialog> n'existent pas : on les imite.
if (!$('#dlg').showModal) {
  const d = $('#dlg'); d.className = 'imite'
  d.showModal = () => { d.open = true; d.setAttribute('open', '') }
  d.close = () => { d.open = false; d.removeAttribute('open') }
}
// Toucher à côté de la fenêtre la ferme. Le doigt doit aussi s'être posé à côté : sélectionner un texte ne ferme rien.
{
  const d = $('#dlg'); let pose = false
  const dehors = e => { const r = d.getBoundingClientRect(); return e.target === d && (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) }
  d.addEventListener('pointerdown', e => { pose = dehors(e) })
  d.addEventListener('click', e => { if (pose && dehors(e)) d.close(); pose = false })
}
function feuille(html) { $('#dlg').innerHTML = html; if (!$('#dlg').open) $('#dlg').showModal() }
// Après un masquage ou une suppression : quitte la pensée si c'est elle, sinon recharge l'écran.
function retirer(id) { liste = liste?.filter(t => t.id !== id) ?? null; if (fil?.id === id) { fil = null; aller('mur') } else return ouvrir() }

const A = {
  go: aller,
  sujet(k) { // le bouton change sur place, la page ne bouge pas
    choix = choix.includes(k) ? choix.filter(x => x !== k) : [...choix, k]
    const b = $(`[data-a="sujet:${k}"]`); b.setAttribute('aria-pressed', choix.includes(k)); b.querySelector('path').setAttribute('d', signe(k)); $('[data-a=sujets]').disabled = !aEnregistrer()
  },
  tous() { tous = true; redessiner() },
  async sujets() {
    await rpc('choisir_sujets', { p_sujets: choix })
    const debut = !moi.sujets.length; moi.sujets = [...choix]; liste = null; aller(debut ? arrivee() : 'profil'); if (!debut) toast('Sujets enregistrés.')
  },
  async autre() { // change sur place : le mot de passe déjà tapé reste
    noms.shift(); if (!noms.length) noms = await rpc('proposer_surnoms')
    if ($('.donne') && noms[0]) { $('.donne').value = noms[0].surnom; $('#apercu').innerHTML = motif(noms[0].surnom, 96) }
  },
  copier() { return navigator.clipboard.writeText(`${T('Surnom')} : ${nomCode}\n${T('Code de secours')} : ${code}`).then(() => toast('Surnom et code copiés.'), () => toast('Copie impossible. Note-les à la main.')) },
  async note() { if (!moi) await charger(); code = ''; aller(!moi ? 'connexion' : moi.sujets.length ? arrivee() : 'mur') }, // réseau lent : le compte n'est pas encore chargé
  filtre(k) { filtre = k; liste = null; const x = $('.file').scrollLeft; const p = ouvrir(); $('.file').scrollLeft = x; return p.then(() => { if ($('.file')) $('.file').scrollLeft = x }) },
  async commencer() { cherche = Date.now(); dessiner(); await chercher() },
  annuler() { arreter(); dessiner() },
  async decider(v) { const id = conv.id; await rpc('decider', { p_id: id, p_oui: !!v }); await majConv(); if (conv) tic() },
  menuConv() { feuille(`<div class="in"><h2>${esc(conv.surnom)}</h2><button class="alt" data-a="motifs:${conv.id}">Signaler</button><button class="alt" data-a="demandeQuitter">Quitter la conversation</button><button class="alt bad" data-a="bloquer:${conv.id}">Bloquer</button><button class="txt" data-a="fermer">Annuler</button></div>`) },
  demandeQuitter() { feuille(`<div class="in"><h2>Quitter cette conversation ?</h2><p>Elle disparaîtra pour vous deux et vous ne serez plus associés.</p>${err}<button class="go" data-a="quitter">Quitter</button><button class="txt" data-a="fermer">Annuler</button></div>`) },
  bloquer(id) { feuille(`<div class="in"><h2>Bloquer cette personne ?</h2><p>Vous ne verrez plus vos textes, et vos conversations s'arrêtent. Elle n'est pas prévenue.</p>${err}<button class="go" data-a="bloquer2:${id}">Bloquer</button><button class="txt" data-a="fermer">Annuler</button></div>`) },
  async bloquer2(id) { await rpc('bloquer', { p_id: id }); A.fermer(); liste = null; toast('Personne bloquée.'); if (['mur', 'pensee'].includes(page())) { fil = null; aller('mur') } else await ouvrir() },
  async debloquer(id) { await rpc('debloquer', { p_id: id }); liste = null; await ouvrir() },
  async traiter(i, d) { const x = dossiers[i]; await rpc('traiter', { p_cible: x.cible, p_surnom: x.surnom, p_decision: d }); liste = null; await ouvrir(); toast('Signalement traité.') },
  bulle() { const v = avecBulle(); localStorage.bulle = v ? 'non' : 'oui'; redessiner(); toast(v ? 'Bulle ne te répondra plus sur cet appareil.' : 'Bulle répondra à tes pensées.') },
  async allumer(v) { regIa = { ...regIa, ...await rpc('regler_ia', { active: v === '1' }) }; moi = await rpc('moi'); dessiner(); toast(regIa.active ? 'Bulle est allumée.' : 'Bulle est éteinte.') },
  async lever(s) { await rpc('lever_suspension', { p_surnom: s }); await ouvrir(); toast('Compte rétabli.') },
  reessayer: () => demarrer(),
  async accepter() { await rpc('accepter_conditions'); await charger(); aller('mur') },
  async compris() { await rpc('avertissement_lu'); A.fermer() },
  async quitter() { await rpc('quitter', { p_id: conv.id }); A.fermer(); await majConv() },
  actualiser() { liste = null; return ouvrir() },
  async plus() { const y = $('.scr').scrollTop; await chargerMur(num + 1); if (page() === 'mur') { dessiner(); $('.scr').scrollTop = y } },
  sujetEcrit(k) { sujetEcrit = k; redessiner() },
  mode(k) { mode = k; redessiner() },
  viser(id) { cible = id; if (id && fil.genre !== 'salon') { ouvrirSous(id); majFil() } $('#ici').innerHTML = ici(); if (id) $('#d-reponse').focus() }, // le clavier s'ouvre seulement si l'appel suit le toucher
  async traduire(id) {
    const t = [...(liste || []), fil, ...(fil ? fil.reponses : [])].find(t => t && t.id === id), x = faite(t), b = $(`[data-a="traduire:${id}"]`)
    try { if (x) x.vue = !x.vue; else { b.textContent = 'Traduction…'; trad[id] = { source: t.texte, ...await rpc('traduire', { id, vers: langue }), vue: true } } } finally { if (page() === 'pensee') majFil(); else if (page() === 'mur') redessiner() }
  },
  async traduction(v) { // depuis l'annonce (oui, non) ou l'interrupteur du profil
    const oui = v ? v === 'oui' : !moi.traduire; await rpc('autoriser_traduction', { p_oui: oui }); moi.traduire = oui; if (v) A.fermer(); else redessiner()
    toast(oui ? 'Tes textes peuvent être traduits.' : 'Tes textes ne seront pas traduits.')
  },
  revoir(id) { montrer(id) }, // toucher la citation ramène au commentaire cité
  deplier(id) { if (ouverts.includes(id)) ouverts = ouverts.filter(x => x !== id); else ouverts.push(id); majFil() },
  modifier(id) { const r = fil.reponses.find(x => x.id === id); feuille(`<form data-f="modifier" data-id="${id}"><h2>Modifier ton commentaire</h2><textarea id="m-texte" rows="4" maxlength="280" aria-label="Ton commentaire" required>${esc(r.texte)}</textarea><small>Les autres verront « modifié » à côté.</small>${err}<button class="go">Enregistrer</button><button type="button" class="txt" data-a="fermer">Annuler</button></form>`); $('#m-texte').focus() },
  confier() { mode = 'confession'; aller('ecrire') },
  async voter(id, i) {
    const d = await rpc('voter', { p_id: id, p_choix: +i }), pour = [fil, jour?.question, ...(liste || [])].filter(t => t && t.id === id)
    for (const t of pour) { t.vote = +i; t.resultat = d; if (t.genre === 'question') t.verrou = false }
    if (page() !== 'pensee') return redessiner()
    if (fil.genre === 'question') fil = await rpc('lire_pensee', { p_id: id }) || fil // les réponses s'ouvrent
    majFil()
  },
  async moiAussi() { await rpc('moi_aussi', { p_id: fil.id }); fil.echo = !fil.echo; majFil(); if (fil.echo) toast('C\'est noté. Seul l\'auteur le saura, sans savoir qui.') },
  async suivante() {
    vus = [...vus.filter(x => x !== fil.id), fil.id].slice(-60); const id = await rpc('suivante', { p_id: fil.id, p_vus: vus })
    if (id) return aller('pensee-' + id)
    vus = []; toast('Tu as tout lu pour l\'instant. Écris ta propre pensée ?', 'Écrire', () => aller('ecrire'))
  },
  async partager() {
    const t = fil, lien = `${location.origin}/#pensee-${t.id}`, c = await image(t), b = await new Promise(f => c.toBlob(f, 'image/png'))
    try {
      const d = { files: [new File([b], 'anonymous.png', { type: 'image/png' })], text: `${T('Et toi, tu en penses quoi ?')} ${lien}` }
      if (navigator.canShare && navigator.canShare(d)) return await navigator.share(d)
    } catch (x) { if (x.name === 'AbortError') return } // fenêtre de partage fermée
    const u = c.toDataURL('image/jpeg', .9)
    feuille(`<div class="in"><h2>Partager cette pensée</h2><img class="apercu" src="${u}" alt="Image à partager"><p>Garde ton doigt sur l'image pour l'enregistrer, puis ajoute-la dans WhatsApp, TikTok ou Instagram.</p>${err}<button class="go" data-a="copierLien:${t.id}">Copier le lien</button><a class="alt bouton" download="anonymous.jpg" href="${u}">Télécharger l'image</a><button class="txt" data-a="fermer">Fermer</button></div>`)
  },
  copierLien(id) { const l = `${location.origin}/#pensee-${id}`; return navigator.clipboard.writeText(l).then(() => { A.fermer(); toast('Lien copié.') }, () => { throw Error('Copie impossible. Le lien : ' + l) }) },
  options(id, a_moi) { const mien = a_moi && page() === 'pensee' && fil.id !== id; feuille(`<div class="in">${mien ? `<h2>Ton commentaire</h2>${err}<button class="go" data-a="modifier:${id}">Modifier</button><button class="alt bad" data-a="supprimer:${id}">Supprimer définitivement</button>` : a_moi ? `<h2>Supprimer ce texte ?</h2><p>C'est définitif. Les réponses à une pensée disparaissent avec elle.</p>${err}<button class="go" data-a="supprimer:${id}">Supprimer</button>` : `<h2>Ce texte</h2>${err}<button class="alt" data-a="masquer:${id}">Masquer pour moi</button><button class="alt" data-a="motifs:${id}">Signaler</button><button class="alt bad" data-a="bloquer:${id}">Bloquer cette personne</button>`}<button class="txt" data-a="fermer">Annuler</button></div>`) },
  async supprimer(id) { await rpc('supprimer', { p_id: id }); A.fermer(); toast('Texte supprimé.'); await retirer(id) },
  async masquer(id) { await rpc('masquer', { p_id: id }); A.fermer(); toast('Texte masqué.', 'Annuler', async () => { await rpc('masquer', { p_id: id, p_actif: false }); liste = null; await ouvrir() }); await retirer(id) },
  motifs(id) { feuille(`<form data-f="signaler" data-id="${id}"><h2>Que se passe-t-il ?</h2>${Object.entries(MOTIFS).map(([k, v]) => `<label class="check"><input type="radio" name="motif" id="m-${k}" value="${k}" required>${v}</label>`).join('')}<small>Une copie est envoyée à la modération. L'autre personne n'est pas prévenue, et un texte du mur disparaît pour toi.</small>${err}<button class="go">Envoyer le signalement</button><button type="button" class="txt" data-a="fermer">Annuler</button></form>`) },
  async sortir() { arreter(); await rpc('deconnexion'); await couperAvis(); vider(); moi = null; aller('accueil') },
  verif(a) {
    const s = a === 'suppression'
    feuille(`<form data-f="${a}"><h2>${s ? 'Supprimer ton compte ?' : 'Nouveau code de secours'}</h2><p>${s ? 'Ton surnom et tout ce que tu as écrit seront effacés, sauf les copies jointes à un signalement. Tes conversations s\'arrêtent et disparaissent sous 48 heures. C\'est définitif.' : 'L\'ancien code ne fonctionnera plus.'}</p>${mdp('Ton mot de passe', 'current-password')}${err}<button class="go">${s ? 'Supprimer définitivement' : 'Créer le code'}</button><button type="button" class="txt" data-a="fermer">Annuler</button></form>`)
  },
  langue() { feuille(`<div class="in"><h2>Choisis ta langue</h2><p>Les menus changent de langue. Sous les textes des membres, touche « Traduire ».</p>${err}${[['fr', 'Français'], ['en', 'English']].map(([k, n]) => `<button class="${k === langue ? 'go' : 'alt'}" data-a="parler:${k}" aria-pressed="${k === langue}" lang="${k}">${n}</button>`).join('')}<button class="txt" data-a="fermer">Annuler</button></div>`) },
  async parler(k) { // rangée aussi pour sw.js, qui écrit les notifications
    if (k === langue) return A.fermer()
    localStorage.langue = k; try { await (await caches.open('aller')).put('langue', new Response(k)) } catch {}
    location.reload()
  },
  activerAvis() { A.fermer(); return A.avis() },
  // Chaque blocage s'explique dans une fenêtre : en haut du profil, le message passait inaperçu.
  async avis() { try { await A.avis2() } catch (x) { feuille(`<div class="in"><h2>Notifications</h2><p>${esc(x.message)}</p><button class="go" data-a="fermer">J'ai compris</button></div>`) } },
  async avis2() {
    if (avis) { const adresse = avis.endpoint; await couperAvis(); await rpc('desabonner', { adresse }); localStorage.invite = 'non'; redessiner(); return toast('Notifications désactivées.') }
    if (!avisPossible()) {
      if (iosAncien) throw Error(`Ton iPhone est en iOS ${IOS[1]}.${IOS[2]}. Apple permet ces notifications à partir d'iOS 16.4. Regarde dans Réglages, Général, Mise à jour logicielle. Si rien n'est proposé, ce modèle ne peut pas les recevoir.`)
      if (IPHONE && !installee()) return feuille('<div class="in"><h2>Installe d\'abord l\'application</h2><p>Sur iPhone, les notifications marchent seulement quand Anonymous est sur l\'écran d\'accueil. Installe-la, ouvre-la depuis son icône, puis reviens ici.</p><button class="go" data-a="installer">Comment l\'installer</button><button class="txt" data-a="fermer">Plus tard</button></div>')
      throw Error('Ce navigateur ne permet pas les notifications.')
    }
    // La demande doit suivre le toucher directement, sinon l'iPhone la refuse.
    if (await Notification.requestPermission() !== 'granted') throw Error(IPHONE ? 'Les notifications sont refusées pour Anonymous. Ouvre Réglages, Notifications, Anonymous, puis active « Autoriser les notifications ». Si Anonymous n\'est pas dans la liste, supprime son icône, réinstalle-la et touche « Autoriser ».' : 'Les notifications sont bloquées. Autorise-les dans les réglages du téléphone ou du navigateur, puis réessaie.')
    const cle = Uint8Array.from(atob((await rpc('cle_push')).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt())
    const lent = new Promise((_, non) => setTimeout(() => non(Error('Le téléphone ne répond pas. Ferme l\'application complètement, rouvre-la, puis réessaie.')), 15e3))
    avis = await Promise.race([navigator.serviceWorker.ready.then(s => s.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cle })).catch(x => { throw Error(`Le téléphone a refusé l'activation (${x.name}). Vérifie ta connexion, puis réessaie.`) }), lent])
    try { await envoyerAvis() } catch (x) { await couperAvis(); throw x }
    redessiner(); toast('Notifications activées.')
  },
  async installer() {
    if (!invite) return guideInstaller()
    const e = invite; invite = null; A.fermer(); await e.prompt()
  },
  copierSite() { const l = location.origin + (apres ? '/#' + apres : /^#pensee-/.test(location.hash) ? '/' + location.hash : ''); return navigator.clipboard.writeText(l).then(() => { A.fermer(); toast('Lien copié.') }, () => { throw Error('Copie impossible. Le lien : ' + l) }) },
  fermer() { $('#dlg').close() },
}
const F = {
  async cleIa() { regIa = await rpc('regler_ia', { cle: $('#cle-ia').value }); dessiner(); toast('Clé enregistrée.') },
  async inscription() {
    if (!noms.length) await A.autre()
    const r = await rpc('inscription', { ...noms[0], mot_de_passe: $('#pw').value, majeur: $('#age').checked }).catch(async x => { if (x.statut === 409) await A.autre(); throw x })
    nomCode = noms[0].surnom; noms = []; code = r.code; dessiner() // le code d'abord : il ne doit jamais se perdre
    await charger().catch(() => toast('Compte créé. Note ton code, puis connecte-toi.'))
  },
  async connexion() { await rpc('connexion', { surnom: $('#nick').value, mot_de_passe: $('#pw').value }); await charger(); aller(moi?.sujets.length ? arrivee() : 'mur') },
  async recuperation() {
    const s = $('#nick').value.trim(), p = $('#pw').value
    const r = await rpc('recuperation', { surnom: s, code: (/([a-z2-9]{4}-){3}[a-z2-9]{4}/i.exec($('#cs').value) || [$('#cs').value])[0], mot_de_passe: p })
    nomCode = s; code = r.code; dessiner()
    await charger().catch(() => toast('Mot de passe changé. Note ton code, puis connecte-toi.'))
  },
  async publier() {
    const m = $('#view form').dataset.mode, t = $('#d-pensee').value, ia = avecBulle(), sujet = m === 'confession' ? 'confessions' : sujetEcrit || moi.sujets[0]
    const id = await rpc('publier', { p_sujet: sujet, p_texte: t, ia, ...(m === 'confession' && { p_confession: true }), ...(m === 'sondage' && { p_options: [0, 1, 2, 3].map(i => $('#d-c' + i).value) }) }), p = await rpc('lire_pensee', { p_id: id }).catch(() => null)
    brouillon = {}; liste = null; mode = 'pensee'; if (m === 'confession') filtre = '21h'
    if (ia) attendre(id); aller(ia ? 'pensee-' + id : 'mur')
    const quoi = { pensee: 'Pensée publiée.', sondage: 'Sondage publié.', confession: 'Confession publiée.' }[m]; toast(p?.texte.includes('*****') && !t.includes('*****') ? quoi + ' Une information personnelle a été masquée.' : quoi)
  },
  async repondre() {
    const id = await rpc('repondre', { p_pensee: fil.id, p_texte: $('#d-reponse').value, ...(cible && { p_a: cible }) }); cible = ''; const n = deBulle()
    if (moi.ia && fil.a_moi && n && n < 4 && fil.reponses.every(r => r.ia || r.a_moi)) { attendre(fil.id); attend.n = n }
    brouillon.reponse = $('#d-reponse').value = ''; if (jour?.question?.id === fil.id) jour.question.verrou = false; await ouvrir(); montrer(id) // où qu'elle soit rangée
    if (fil && fil.genre !== 'salon') inviter()
  },
  async modifier(f) {
    const id = f.dataset.id, v = $('#m-texte').value, t = await rpc('modifier', { p_id: id, p_texte: v }); A.fermer(); await ouvrir(); montrer(id)
    toast(t.includes('*****') && !v.includes('*****') ? 'Commentaire modifié. Une information personnelle a été masquée.' : 'Commentaire modifié.')
  },
  async message() {
    const i = $('#d-message'), id = conv.id
    let etat
    try { etat = await rpc('ecrire', { p_id: id, p_texte: i.value }) } catch (x) { if (/terminée/.test(x.message)) return majConv(); throw x }
    brouillon.message = i.value = ''; await majConv(); if (conv) { $('#fil').scrollTop = 1e9; $('#d-message').focus() }
    if (etat !== 'ok') toast({ nom: 'Nom ou quartier masqué. Ici, personne ne dit qui il est.', masque: 'Information personnelle masquée. L\'autre ne voit que des étoiles.', dernier: 'Dernier avertissement : au prochain essai, la conversation sera fermée.', fermee: 'Conversation fermée : trop d\'essais de partage d\'informations personnelles.' }[etat])
  },
  async signaler(f) { const id = f.dataset.id; await rpc('signaler', { p_id: id, p_motif: new FormData(f).get('motif') }); A.fermer(); toast('Signalement envoyé. Merci.'); if (page() !== 'conv') await retirer(id) },
  async nouveau_code() { const r = await rpc('nouveau_code', { mot_de_passe: $('#dlg #pw').value }); A.fermer(); nomCode = moi.surnom; code = r.code; dessiner() },
  async suppression() { await rpc('suppression', { mot_de_passe: $('#dlg #pw').value }); A.fermer(); await couperAvis(); vider(); moi = null; aller('accueil'); toast('Compte supprimé.') },
}
// Un seul envoi à la fois ; l'erreur s'affiche près du bouton.
async function lancer(fn, zone, bouton) {
  const e = zone.querySelector('.err'); if (e) e.textContent = ''
  if (bouton) bouton.disabled = true
  try { await fn() } catch (x) { if (e?.isConnected) e.textContent = x.message; else toast(x.message) } finally { if (bouton?.isConnected) bouton.disabled = bouton.dataset.a === 'sujets' && !aEnregistrer() }
}
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; window.reprise = false; const [a, ...r] = b.dataset.a.split(':'); lancer(() => A[a](...r), b.closest('dialog') || $('#view'), b) })
document.addEventListener('submit', e => { e.preventDefault(); const b = e.target.querySelector('.go'); if (!b.disabled) lancer(() => F[e.target.dataset.f](e.target), e.target, b) })
document.addEventListener('input', e => { if (e.target.id.startsWith('d-')) brouillon[e.target.id.slice(2)] = e.target.value })
document.addEventListener('mousedown', e => { if (e.target.closest('.bar .go')) e.preventDefault() }) // garde le clavier ouvert
document.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target.id === 'd-message' && matchMedia('(hover:hover)').matches) { e.preventDefault(); e.target.form.requestSubmit() } })
// Relecture régulière : toutes les 3 secondes dans une conversation animée, 6 si elle est calme,
// 15 dans la liste, 30 ailleurs. Rien si l'application est cachée, pour ménager la base gratuite.
async function relire(force) {
  if (!moi || moi.suspendu || moi.a_accepter || document.hidden) return
  const p = page(), delai = p === 'conv' ? (Date.now() - bouge < 6e4 ? 3e3 : 6e3) : p === 'conversations' ? 15e3 : p === 'pensee' && fil?.genre === 'salon' ? 5e3 : 3e4
  if (force !== true && Date.now() - reluLe < delai) return
  reluLe = Date.now()
  try { if (p === 'conv' && conv) await majConv(); else if (p === 'pensee' && fil && (fil.genre === 'salon' || force === true)) { const id = fil.id, d = await rpc('lire_pensee', { p_id: id }); if (d && fil?.id === id && JSON.stringify(d) !== JSON.stringify(fil)) { fil = d; majFil() } } else if (p === 'mur' && force === true && murY < 5 && !filtre && Date.now() - murLe > 6e4) { await chargerMur(); if (page() === p && murY < 5) dessiner() } else if (p === 'conversations') { await ouvrir() } else if (p === 'moderation') { presents = await rpc('compteurs'); if (page() === p) $('#compteurs').innerHTML = compteurs() } else if (!cherche) await voirNouveaux(); if (force === true && (p === 'pensee' || p === 'mur')) await voirNouveaux() } catch {}
}
setInterval(async () => {
  if (!attend || document.hidden || page() !== 'pensee' || fil?.id !== attend.id) return
  const a = attend, d = await rpc('lire_pensee', { p_id: a.id }).catch(() => null)
  if (a !== attend || page() !== 'pensee' || fil?.id !== a.id) return
  if (d) fil = d; if (deBulle() > a.n || Date.now() > a.fin) attend = null
  const z = $('.scr'), bas = z.scrollHeight - z.scrollTop - z.clientHeight < 120; z.innerHTML = suiteFil(); if (bas) z.scrollTop = 1e9 // le texte en cours de saisie ne bouge pas
}, 1500)
setInterval(tic, 500); setInterval(relire, 1e3); document.addEventListener('visibilitychange', () => relire(true))
setInterval(() => { if (cherche && !document.hidden) lancer(chercher, $('#view')) }, 4e3)
document.addEventListener('scroll', e => { if (page() === 'mur' && liste && e.target.className === 'scr') murY = e.target.scrollTop }, true)
addEventListener('hashchange', () => { window.reprise = false; cible = ''; tous = false; choix = [...(moi?.sujets || [])]; if ($('#dlg').open) $('#dlg').close(); route(); proposer() })
// Mise à jour sans rien fermer. L'application compare sa version à celle du serveur ; si elle a changé, la nouvelle se
// télécharge en arrière-plan, puis l'application se relance quand rien n'est en cours, en gardant l'écran et la lecture.
const VERSION = 'version-locale', SW = navigator.serviceWorker, ESSAI = 6e5
let prete = '', preteLe = 0, rangee = '', touche = 0, veille = Date.now(), controleLe = 0
const demander = () => { if (SW && SW.controller) SW.controller.postMessage('version') }
async function verifier() {
  if (document.hidden || Date.now() - controleLe < 3e3) return
  controleLe = Date.now()
  try {
    const r = await fetch('version.json?' + Date.now(), { cache: 'no-store' }), v = r.ok && (await r.json()).version
    if (!v || v === VERSION) { prete = ''; return }
    if (prete !== v) { prete = v; preteLe = Date.now() }
    if (SW) { const g = await SW.getRegistration(); if (g) await g.update(); demander() }
  } catch {} // hors connexion : on réessaiera
}
const calme = () => !document.hidden && Date.now() - touche > 1500 && ['accueil', 'mur', 'salon', 'conversations', 'profil', 'notifications'].includes(page()) && !cherche && !tous && !window.reprise
  && !$('#dlg').open && $('#toast').hidden && !$('#view form') && String(choix) === String(moi?.sujets || []) && (page() !== 'mur' || liste)
async function relancer() {
  // La nouvelle version est rangée sur le téléphone, ou l'attente a assez duré : le réseau fera le reste.
  if (!prete || !calme() || rangee !== prete && Date.now() - preteLe < 2e4) return
  const v = prete; prete = ''
  try {
    const [vu, le] = (sessionStorage.getItem('version') || '').split(' ')
    if (vu === v && Date.now() - le < ESSAI) return // déjà essayé : ne pas tourner en rond
    if (!(await fetch('./', { method: 'HEAD', cache: 'no-store' })).ok) return
    if (!calme()) { prete = v; return }
    sessionStorage.setItem('version', v + ' ' + Date.now())
    sessionStorage.setItem('ecran', JSON.stringify({ page: location.hash, html: $('#view').innerHTML, style: $('#view').className, haut: $('.scr')?.scrollTop || 0, gauche: $('.file')?.scrollLeft || 0, mur: page() === 'mur' && { liste, num, suite, filtre, jour } }))
  } catch { return }
  if (rangee === v) SW.controller?.postMessage('relance')
  location.reload()
}
if (SW) {
  SW.register('sw.js').catch(() => {})
  SW.addEventListener('message', e => { if (e.data?.aller) return suivreAvis(e.data.aller); if (!e.data?.version) return relire(true); rangee = e.data.version; relancer() })
  SW.addEventListener('controllerchange', demander); demander()
}
;['pointerdown', 'touchstart', 'touchmove', 'keydown', 'wheel', 'scroll'].forEach(t => document.addEventListener(t, () => { touche = Date.now() }, { passive: true, capture: true }))
document.addEventListener('visibilitychange', verifier); ['pageshow', 'focus', 'online'].forEach(t => addEventListener(t, verifier))
// Certains iPhone ne préviennent pas au réveil : un trou dans l'horloge le révèle.
setInterval(() => { const n = Date.now(), reveil = n - veille > 5e3; veille = n; if (reveil || n - controleLe > 15e3) verifier(); relancer() }, 1e3)
// Une notification a été touchée : l'adresse vient du message de sw.js, ou de la copie qu'il a rangée.
async function aTouche() {
  try { const c = await caches.open('aller'), r = await c.match('aller'); if (!r) return ''; await c.delete('aller'); const d = await r.json(); return Date.now() - d.le < 6e4 ? d.but : '' } catch { return '' }
}
async function suivreAvis(but) {
  if (document.hidden && !but) return
  const b = await aTouche() || but; if (!b) return
  if (moi) aller(b); else history.replaceState(null, '', '#' + b) // ouverture en cours, ou connexion à faire d'abord
}
document.addEventListener('visibilitychange', () => suivreAvis()); ['pageshow', 'focus'].forEach(t => addEventListener(t, () => suivreAvis()))
async function demarrer() {
  const b = await aTouche(); if (b) { window.reprise = false; history.replaceState(null, '', '#' + b) }
  try { await charger(); panne = '' } catch (x) { panne = x.message }
  const r = window.reprise
  if (r && r.mur && moi) { ({ liste, num, suite, filtre, jour } = r.mur); murY = r.haut; murLe = Date.now() }
  await route()
  if (window.reprise) { window.reprise = false; dessiner(); if ($('.scr')) $('.scr').scrollTop = r.haut; if ($('.file')) $('.file').scrollLeft = r.gauche }
  pret = true; proposer()
}
if (langue === 'en') {
  document.documentElement.lang = 'en'
  try { caches.open('aller').then(c => c.put('langue', new Response('en'))).catch(() => {}) } catch {} // sw.js la relit pour les notifications
  const e = document.createElement('script'); e.src = 'en.js'; e.onerror = demarrer
  e.onload = () => { traduire(document.body); new MutationObserver(l => l.forEach(m => m.type === 'characterData' ? traduire(m.target) : m.addedNodes.forEach(traduire))).observe(document.body, { childList: true, subtree: true, characterData: true }); demarrer() }
  document.body.appendChild(e)
} else demarrer()
})()
