(() => { // une fonction, pas un simple bloc : l'ancien Safari perd les constantes d'un bloc
'use strict'
const $ = s => document.querySelector(s), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';')
// La même liste est dans la base (fonction sujets_connus).
const SUJETS = { confessions: 'Confessions', relations: 'Relations', sexe: 'Sexe', humour: 'Humour', musique: 'Musique', cinema: 'Cinéma et séries', manga: 'Animé et manga', gaming: 'Gaming', sport: 'Sport', danse: 'Danse', mode: 'Mode', cuisine: 'Cuisine', voyage: 'Voyages', livres: 'Livres', art: 'Art', famille: 'Famille', reves: 'Rêves', bienetre: 'Bien-être',
  etudes: 'Études', travail: 'Travail', argent: 'Argent', tech: 'Technologie', science: 'Sciences', auto: 'Voitures', nature: 'Nature', animaux: 'Animaux', politique: 'Politique', croyances: 'Croyances' }
const LIENS = '<small class="liens"><a href="conditions.html" target="_blank">Conditions d\'utilisation</a> · <a href="confidentialite.html" target="_blank">Confidentialité</a> · <a href="protection-mineurs.html" target="_blank">Protection des mineurs</a></small>'
const MOTIFS = { insultes: 'Insultes ou harcèlement', argent: 'Demande d\'argent', contacts: 'Partage ou demande de contacts', mineur: 'Semble mineur', danger: 'Menace ou danger' }
let moi = null, panne = '', code = '', nomCode = '', noms = [], attend = null, regIa = null, choix = [], toastT
let liste = null, suite = false, num = 0, filtre = '', murY = 0, murLe = 0, fil = null, sujetEcrit = '', brouillon = {}
// Conversations. « decalage » corrige l'horloge du téléphone avec celle du serveur.
let convs = null, conv = null, decalage = 0, cherche = 0, nouveau = false, finies = [], bloques = null, dossiers = null, exclus = [], lecture = 0, bouge = 0, reluLe = 0
const ETAPES = [['5 minutes', 3e5, 6e4], ['1 heure', 36e5, 6e5], ['24 heures', 864e5, 72e5], ['permanente']]

// Installation sur l'écran d'accueil. Android et ordinateur : le navigateur la propose ; iPhone : à la main.
let invite = null
const installee = () => navigator.standalone || matchMedia('(display-mode: standalone)').matches
const boutonInstaller = () => installee() ? '' : '<button class="alt" data-a="installer">Installer l\'application</button>'
addEventListener('beforeinstallprompt', e => { e.preventDefault(); invite = e })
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
const boutonAvis = () => `<button class="alt" data-a="avis">${avis ? 'Désactiver' : 'Activer'} les notifications</button>`

// Toutes les demandes passent par le serveur ; la session est dans un cookie que ce code ne peut pas lire.
async function rpc(f, a = {}) {
  // Sans réponse après 12 secondes, on le dit au lieu d'attendre toujours.
  let r, d; const stop = new AbortController(), t = setTimeout(() => stop.abort(), 12e3)
  try { r = await fetch('/api', { signal: stop.signal, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ f, a }) }); d = await r.json() } catch { throw Error('Connexion impossible. Vérifie ton réseau.') } finally { clearTimeout(t) }
  if (r.ok) return d.d
  if (r.status === 401 && moi) { vider(); moi = null; aller('accueil') }
  throw Object.assign(Error(d.erreur || 'Le service a un problème. Réessaie dans un instant.'), { statut: r.status })
}
function vider() { liste = fil = convs = conv = null; cherche = 0; nouveau = false; bloques = dossiers = null; finies = []; brouillon = {}; filtre = '' }
async function charger() {
  vider()
  try { moi = await rpc('moi') } catch (x) { if (x.statut !== 401) throw x; moi = null }
  choix = [...(moi?.sujets || [])]
  if (!moi || moi.suspendu || moi.a_accepter) return
  voirNouveaux().catch(() => {}); relierAvis().catch(() => {})
  if (moi.a_avertir) feuille('<div class="in"><h2>Avertissement de la modération</h2><p>Un de tes textes a été retiré parce qu\'il ne respectait pas les règles : pas d\'insultes, pas de demande d\'argent, pas d\'informations personnelles. La prochaine fois, ton compte peut être suspendu.</p><button class="go" data-a="compris">J\'ai compris</button></div>')
}
async function voirNouveaux() {
  convs = await rpc('mes_conversations'); caler(convs[0]); nouveau = convs.some(c => c.nouveau)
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
  z.innerHTML = `<p class="note">${conv.etape === 3 ? 'Conversation permanente. Chacun peut la quitter à tout moment.' : `Vous avez ${ETAPES[conv.etape][0]}. Le temps continue même si tu fermes l'application.`}</p>` + conv.messages.map(m => `<p class="m ${m.moi ? 'moi_' : ''}">${esc(m.texte)}</p>`).join('')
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
  const f = filtre, d = await rpc('mur', { p_sujet: f || null, p_page: n })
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
const vedette = x => `<div class="vedette">${x}</div>`
const affiche = (tete, corps, vers) => `<div class="affiche"><div class="tete">${tete}</div>${vers === undefined ? '' : `<button class="ic rond" data-a="go:${vers}" aria-label="Retour"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>`}${corps}</div>`
const retour = (t, vers = 'accueil') => `<header class="top"><button class="ic" data-a="go:${vers}" aria-label="Retour"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><h2>${t}</h2></header>`
const surnom = '<div><label for="nick">Surnom</label><input id="nick" maxlength="20" autocomplete="username" autocapitalize="none" spellcheck="false" required></div>'
const mdp = (t, a) => `<div><label for="pw">${t}</label><input id="pw" type="password" autocomplete="${a}" minlength="8" maxlength="72" required></div>`
const err = '<p class="err" role="alert"></p>'
let tous = false // la liste complète des sujets est dépliée
const rangs = () => [...new Set([...Object.keys(SUJETS).filter(k => moi.sujets.includes(k)), ...Object.keys(SUJETS)])] // les siens d'abord
const signe = k => choix.includes(k) ? 'M6 12.500l4 4 8-9' : 'M12 6v12M6 12h12'
const puces = l => `<div class="chips choix">${l.map(k => `<button type="button" class="chip" data-a="sujet:${k}" aria-pressed="${choix.includes(k)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${signe(k)}"/></svg>${SUJETS[k]}</button>`).join('')}</div>`
const aEnregistrer = () => choix.length && [...choix].sort().join() !== [...(moi?.sujets || [])].sort().join()

const points = (id, moi_, qui) => `<button class="ic" data-a="options:${id}:${moi_ ? 1 : ''}" aria-label="Options pour le texte de ${esc(qui)}"><svg viewBox="0 0 24 24"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg></button>`
const carte = (t, seule) => `<article class="th ${sombre(t.surnom)}"><div class="who">${motif(t.surnom, 46)}<span>${esc(t.surnom)}<br><i>${SUJETS[t.sujet] || 'Nouveau sujet'}, ${quand(t.cree_le)}</i></span>${points(t.id, t.a_moi, t.surnom)}</div><p class="big">${esc(t.texte)}</p>${seule ? '' : `<button class="verre" data-a="go:pensee-${t.id}">Lire et répondre</button>`}</article>`
const suiteFil = () => carte(fil, 1) + fil.reponses.map(r => `<div class="re">${visage(r, 36)}<div><b>${esc(r.surnom)}</b>${r.ia ? ' <i class="ia">IA</i>' : ''}<p>${esc(r.texte)}</p></div>${points(r.id, r.a_moi, r.surnom)}</div>`).join('') + (attend?.id === fil.id ? `<div class="re" role="status">${visage({ ia: 1 }, 36)}<div><b>Bulle</b> <i class="ia">IA</i><p class="ecrit">écrit…</p></div></div>` : fil.reponses.length ? '' : '<p class="pad"><small>Pas encore de réponse.</small></p>')
const reglageIa = () => `<h3 class="t">Bulle, l'IA</h3><section class="dossier"><p>${!regIa.cle ? 'Il manque la clé Groq.' : regIa.active ? 'Bulle est allumée.' : 'La clé est enregistrée. Bulle est éteinte.'}</p>${regIa.essai ? `<p class="copie">« J'ai raté mon entretien ce matin, je me sens nul. »<br><b>Bulle :</b> ${esc(regIa.essai)}</p>` : ''}${regIa.cle ? `<div class="chips"><button class="chip" data-a="allumer:${regIa.active ? 0 : 1}">${regIa.active ? 'Éteindre' : 'Allumer'} Bulle</button></div>` : ''}<form data-f="cleIa"><label for="cle-ia">${regIa.cle ? 'Changer la clé' : 'Clé Groq'}</label><input id="cle-ia" type="password" autocomplete="off" autocapitalize="none" required><button class="go">Enregistrer et essayer</button></form><small>La clé reste sur le serveur. Personne ne peut la relire ici.</small></section>`
const onglets = p => `<nav aria-label="Principal">${[['mur', 'Mur', 'M4 5h16M4 12h16M4 19h10'], ['salon', 'Salon', 'M12 3a9 9 0 1 0 9 9M12 8a4 4 0 1 0 4 4M17 3l4 4M21 3l-4 4'], ['conversations', 'Conversations', 'M4 5h16v11H10l-5 4v-4H4z'], ['profil', 'Profil', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6']].map(([k, n, d]) => `<button data-a="go:${k}" class="${k === 'conversations' && nouveau ? 'neuf' : ''}" ${p === k ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>${n}</button>`).join('')}</nav>`

const V = {
  mur: () => `<header class="top"><h1>Le mur<small>Libre et sans nom</small></h1><button class="ic" data-a="actualiser" aria-label="Actualiser"><svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.3-5.7L20 8.500M20 4v4.500h-4.500"/></svg></button><button class="go" data-a="go:ecrire">Écrire</button></header><div class="chips file">${[['', 'Pour moi'], ['tout', 'Tout'], ...rangs().map(k => [k, SUJETS[k]])].map(([k, v]) => `<button class="chip" data-a="filtre:${k}" aria-pressed="${filtre === k}">${v}</button>`).join('')}</div><div class="scr">${err}${!liste ? '<p class="pad">Chargement…</p>' : liste.map(t => carte(t)).join('') || `<div class="pad"><h2>Rien ici pour le moment</h2><p>Écris la première pensée, ou regarde tous les sujets.</p></div>`}${liste && suite ? '<div class="pad"><button class="alt" data-a="plus">Voir plus</button></div>' : ''}</div>`,
  conditions: () => affiche(bulle(72), `<div class="feuille"><h1>Nos conditions</h1><p>Anonymous a maintenant des conditions d'utilisation et une politique de confidentialité. Lis-les, puis accepte les conditions pour continuer.</p>${LIENS}${err}<button class="go" data-a="accepter">J'ai 18 ans ou plus et j'accepte</button><button class="alt" data-a="sortir">Se déconnecter</button><button class="txt bad" data-a="verif:suppression">Supprimer mon compte</button></div>`),
  panne: () => `<div class="salon">${vedette(bulle(150, 1))}<h1>Pas de connexion</h1><p>${esc(panne)}</p><button class="go" data-a="reessayer">Réessayer</button></div>`,
  suspendu: () => `<div class="salon">${vedette(bulle(150, 1))}<h1>Compte suspendu</h1><p>La modération a suspendu ce compte après un ou plusieurs signalements. Tu ne peux plus lire ni écrire.</p><button class="go" data-a="sortir">Se déconnecter</button><button class="txt" data-a="verif:suppression">Supprimer mon compte</button>${LIENS}</div>`,
  bloques: () => `${retour('Personnes bloquées', 'profil')}<div class="scr">${err}${!bloques ? '<p class="pad">Chargement…</p>' : bloques.map(b => `<div class="rang">${motif(b.surnom, 46)}<span><b>${esc(b.surnom)}</b></span><button class="alt" data-a="debloquer:${b.id}">Débloquer</button></div>`).join('') || '<p class="pad">Tu n\'as bloqué personne.</p>'}</div>`,
  moderation: () => `${retour('Modération', 'profil')}<div class="scr">${err}${!dossiers ? '<p class="pad">Chargement…</p>' : dossiers.map((d, i) => `<section class="dossier"><h3>${d.motifs.map(m => MOTIFS[m]).join(', ')}</h3><small>${{ pensee: 'Pensée', reponse: 'Réponse', conversation: 'Conversation' }[d.origine]} de ${esc(d.surnom || 'un compte supprimé')}, ${quand(d.cree_le)}.${d.plusieurs ? ' Signalé par plusieurs personnes.' : ''}${d.deja_averti ? ' Déjà averti.' : ''}</small><p class="copie">${esc(d.copie)}</p><div class="chips"><button class="chip" data-a="traiter:${i}:classer">Classer</button>${d.origine !== 'conversation' ? `<button class="chip" data-a="traiter:${i}:retirer">Retirer le texte</button>` : ''}${d.surnom ? `<button class="chip" data-a="traiter:${i}:avertir">Avertir</button><button class="chip bad" data-a="traiter:${i}:suspendre">Suspendre</button>` : ''}</div></section>`).join('') || '<p class="pad">Aucun signalement à traiter.</p>'}${exclus.length ? `<h3 class="t">Comptes suspendus</h3>${exclus.map(x => `<div class="rang"><span><b>${esc(x.surnom)}</b></span><button class="alt" data-a="lever:${esc(x.surnom)}">Rétablir</button></div>`).join('')}` : ''}${regIa ? reglageIa() : ''}</div>`,
  salon: () => cherche ? `<div class="salon" role="status">${vedette(`<div class="ondes"><i></i><i></i></div>${motif(moi.surnom, 150)}`)}<h1>On cherche quelqu'un</h1><p id="attente">Garde l'application ouverte. Rappel : ne donne ni nom, ni numéro, ni compte, ni adresse.</p><button class="txt" data-a="annuler">Annuler</button></div>`
    : `<div class="salon">${vedette(`<div class="duo">${motif(moi.surnom, 132)}${INCONNU}</div>`)}<h1>Cinq minutes avec quelqu'un</h1><p>Une personne au hasard. Vous continuez seulement si vous le voulez tous les deux.</p>${err}<button class="go" data-a="commencer">Commencer une conversation</button></div>`,
  conversations: () => {
    const rang = c => `<button class="rang" data-a="go:conv-${c.id}">${motif(c.surnom, 46)}<span><b>${esc(c.surnom)}</b><small>${c.nouveau ? '<strong>Nouveau message</strong>' : esc(c.apercu || 'Aucun message')}</small></span>${c.fin ? `<small data-fin="${esc(c.fin)}">${duree(reste(c))}</small>` : ''}</button>`
    const a = (convs || []).filter(c => c.etape < 3), b = (convs || []).filter(c => c.etape === 3)
    return `<header class="top"><h1>Conversations</h1></header><div class="scr">${err}${!convs ? '<p class="pad">Chargement…</p>' : `${convs.length ? '' : `<div class="banniere"><h2>Personne au bout du fil</h2><p>Va au salon pour rencontrer quelqu'un au hasard.</p><button class="go" data-a="go:salon">Aller au salon</button></div>`}<h3 class="t">En cours</h3>${a.map(rang).join('') || '<p class="t"><small>Aucune pour le moment.</small></p>'}<h3 class="t">Permanentes</h3>${b.map(rang).join('') || '<p class="t"><small>Elles apparaissent quand vous choisissez tous les deux de continuer jusqu\'au bout.</small></p>'}${finies.length ? `<h3 class="t">Terminées depuis moins de 24 heures</h3>${finies.map(f => `<div class="rang"><span><b>Conversation disparue</b><small>${quand(f.finie_le)}</small></span><button class="txt bad" data-a="motifs:${f.id}">Signaler</button></div>`).join('')}` : ''}`}</div>`
  },
  conv: () => conv === null ? `${retour('Conversation', 'conversations')}${err}<p class="pad">Chargement…</p>`
    : !conv ? `<div class="salon">${vedette(bulle(150, 1))}<h1>Conversation terminée</h1><p>Elle a disparu pour vous deux, et vous ne serez plus associés. Tu peux encore la signaler pendant 24 heures.</p><button class="go" data-a="go:salon">Rencontrer quelqu'un d'autre</button><button class="txt" data-a="motifs:${esc(convId())}">Signaler</button><button class="txt" data-a="bloquer:${esc(convId())}">Bloquer cette personne</button><button class="txt" data-a="go:mur">Retour au mur</button></div>`
    : `<header class="top"><button class="ic" data-a="go:conversations" aria-label="Retour"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>${motif(conv.surnom, 36)}<h2>${esc(conv.surnom)}</h2>${conv.fin ? `<span class="temps" role="timer" data-fin="${esc(conv.fin)}"></span>` : ''}<button class="ic" data-a="menuConv" aria-label="Options"><svg viewBox="0 0 24 24"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg></button></header>${conv.fin ? '<div class="piste"><i id="jauge"></i></div>' : ''}<div class="scr" id="fil" aria-live="polite"></div><div id="accord"></div><form class="bar" data-f="message">${err}<textarea id="d-message" rows="1" maxlength="500" placeholder="Ton message" aria-label="Ton message" required>${esc(brouillon.message || '')}</textarea><button class="go">Envoyer</button></form>`,
  ecrire: () => affiche(motif(moi.surnom, 76), `<form class="feuille" data-f="publier"><h1>Une pensée</h1><div><label for="d-pensee">Qu'est-ce que tu penses vraiment ?</label><textarea id="d-pensee" rows="6" maxlength="280" required>${esc(brouillon.pensee || '')}</textarea></div><b>Sujet</b><div class="chips">${rangs().filter(k => tous || moi.sujets.includes(k) || k === sujetEcrit).map(k => `<button type="button" class="chip" data-a="sujetEcrit:${k}" aria-pressed="${(sujetEcrit || moi.sujets[0]) === k}">${SUJETS[k]}</button>`).join('')}${tous || moi.sujets.length === Object.keys(SUJETS).length ? '' : '<button type="button" class="chip plus" data-a="tous">Autres sujets</button>'}</div>${avecBulle() ? '<small id="bulle">Bulle, l\'IA d\'Anonymous, va te répondre. Ta pensée lui est envoyée sans ton surnom. Tu peux la désactiver dans ton profil.</small>' : ''}${err}<button class="go">Publier</button><small>Trois pensées par jour au plus. N'écris ni nom, ni adresse, ni numéro : ils sont masqués.</small></form>`, 'mur'),
  pensee: () => fil === null ? `${retour('Pensée', 'mur')}${err}<p class="pad">Chargement…</p>` : !fil ? `${retour('Pensée', 'mur')}<p class="pad">Cette pensée n'existe plus, ou tu l'as masquée.</p>` : `${retour('Pensée', 'mur')}<div class="scr">${suiteFil()}</div><form class="bar" data-f="repondre">${err}<textarea id="d-reponse" rows="2" maxlength="280" placeholder="Répondre" aria-label="Répondre" required>${esc(brouillon.reponse || '')}</textarea><button class="go">Envoyer</button></form>`,
  accueil: () => affiche(`${bulle(190)}<strong>Anonymous</strong><span>Découvre les gens par ce qu'ils pensent</span>`, `<div class="feuille"><h1>Dis ce que tu penses vraiment</h1><p>Pas de vraie photo, pas d'abonnés, pas de chiffres.</p><button class="go" data-a="go:inscription">Recevoir un surnom</button><button class="alt" data-a="go:connexion">J'ai déjà un surnom</button>${boutonInstaller()}${LIENS}</div>`),
  inscription: () => affiche(`<span id="apercu">${motif(noms[0]?.surnom || '', 96)}</span>`, `<form class="feuille" data-f="inscription"><h1>Ton surnom</h1><p>L'application te le donne, avec ton personnage, pour que personne ne te reconnaisse.</p><input id="nick" class="donne" value="${noms[0]?.surnom || '…'}" autocomplete="username" aria-label="Ton surnom" readonly><button type="button" class="alt" data-a="autre">Un autre surnom</button>${mdp('Mot de passe', 'new-password')}<small>8 caractères au moins. Retiens ton surnom\u00a0: il sert à te connecter et ne pourra plus changer.</small><label class="check"><input type="checkbox" id="age" required><span>J'ai 18 ans ou plus et j'accepte les <a href="conditions.html" target="_blank">conditions d'utilisation</a></span></label>${err}<button class="go">Continuer</button><small>Ni e-mail, ni numéro. Les autres ne voient que ton surnom. Le service, lui, traite des données techniques et peut devoir répondre à la justice. <a href="confidentialite.html" target="_blank">Politique de confidentialité</a></small></form>`, 'accueil'),
  connexion: () => affiche(bulle(72), `<form class="feuille" data-f="connexion"><h1>Se connecter</h1>${surnom}${mdp('Mot de passe', 'current-password')}${err}<button class="go">Entrer</button><button type="button" class="txt" data-a="go:recuperation">Mot de passe oublié</button></form>`, 'accueil'),
  recuperation: () => affiche(bulle(72), `<form class="feuille" data-f="recuperation"><h1>Retrouver ton compte</h1>${surnom}<div><label for="cs">Code de secours</label><input id="cs" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX" required></div>${mdp('Nouveau mot de passe', 'new-password')}${err}<button class="go">Changer le mot de passe</button><small>Tes autres appareils seront déconnectés et tu recevras un nouveau code.</small></form>`, 'accueil'),
  code: () => affiche(motif(nomCode, 96), `<div class="feuille"><h1>Note ton surnom et ce code</h1><p>Ton surnom\u00a0: <b>${esc(nomCode)}</b></p><p>Sans e-mail, ce code est le seul moyen de retrouver ton compte si tu oublies ton mot de passe. Il ne sera plus affiché.</p><div class="code">${esc(code)}</div><button class="alt" data-a="copier">Copier le surnom et le code</button><button class="go" data-a="note">Je l'ai noté</button></div>`),
  sujets: () => `<div class="scr pad"><h1>De quoi veux-tu parler ?</h1><p>Choisis au moins un sujet. Tu pourras changer plus tard. « Politique », « Croyances », « Sexe » et « Bien-être » peuvent révéler des choses intimes\u00a0: ils sont facultatifs. Sans le sujet « Sexe », ces pensées n'apparaissent pas dans « Tout ».</p>${puces(Object.keys(SUJETS))}${err}<button class="go colle" data-a="sujets" ${choix.length ? '' : 'disabled'}>Continuer</button></div>`,
  profil: () => `<header class="top"><h1>Profil</h1></header><div class="scr pad"><div class="moi">${motif(moi.surnom, 84)}<div><h2>${esc(moi.surnom)}</h2><small>Ton personnage est dessiné à partir de ton surnom. Il remplace ta photo.</small></div></div><h3>Mes sujets</h3>${puces(rangs().filter(k => tous || moi.sujets.includes(k) || choix.includes(k)))}${tous || moi.sujets.length === Object.keys(SUJETS).length ? '' : '<button class="alt" data-a="tous">Ajouter d\'autres sujets</button>'}${err}<button class="go${tous ? ' colle' : ''}" data-a="sujets" ${aEnregistrer() ? '' : 'disabled'}>Enregistrer mes sujets</button><h3>Compte</h3><button class="alt" data-a="verif:nouveau_code">Créer un nouveau code de secours</button><button class="alt" data-a="go:bloques">Personnes bloquées</button>${moi.role === 'moderateur' ? '<button class="alt" data-a="go:moderation">Modération</button>' : ''}${boutonAvis()}${moi.ia ? `<button class="alt" data-a="bulle">${avecBulle() ? 'Désactiver' : 'Activer'} les réponses de Bulle, l'IA</button>` : ''}${boutonInstaller()}<button class="alt" data-a="sortir">Se déconnecter</button><button class="txt bad" data-a="verif:suppression">Supprimer mon compte</button>${LIENS}<small class="liens">Version ${VERSION.slice(8, 14)}${prete ? ', mise à jour en attente' : ''}</small></div>`,
}
const PUBLIC = ['accueil', 'inscription', 'connexion', 'recuperation']
function page() { // la page demandée, corrigée selon l'état du compte
  const p = location.hash.slice(1)
  if (panne) return 'panne'
  if (code) return 'code'
  if (!moi) return PUBLIC.includes(p) ? p : 'accueil'
  if (moi.suspendu) return 'suspendu'
  if (moi.a_accepter) return 'conditions'
  if (!moi.sujets.length) return 'sujets'
  const n = p.split('-')[0]
  return ['ecrire', 'pensee', 'salon', 'conversations', 'conv', 'profil', 'bloques'].includes(n) || n === 'moderation' && moi.role === 'moderateur' ? n : 'mur'
}
function dessiner() { if (window.reprise) return; const p = page(); $('#view').innerHTML = V[p]() + (['mur', 'salon', 'conversations', 'profil'].includes(p) ? onglets(p) : ''); $('#view').classList.toggle('barre', !!$('#view nav')); if (p === 'conv') messages() }
// Redessine sans faire bouger la page.
function redessiner() { const z = () => $('.scr') || $('.affiche'), y = z()?.scrollTop || 0; dessiner(); if (z()) z().scrollTop = y }
// Dessine l'écran demandé, puis charge ses données.
async function ouvrir() {
  const p = page()
  if (p !== 'salon') arreter()
  if (p === 'conv') {
    if (conv?.id !== convId()) { conv = null; brouillon.message = '' }
    dessiner(); await majConv()
  } else if (p === 'conversations') {
    if (!convs) dessiner()
    await voirNouveaux(); finies = await rpc('conversations_finies'); if (page() === p) dessiner()
  } else if (p === 'bloques') {
    dessiner(); bloques = await rpc('mes_blocages'); if (page() === p) dessiner()
  } else if (p === 'moderation') {
    dessiner(); [dossiers, exclus, regIa] = await Promise.all([rpc('a_traiter'), rpc('suspendus'), rpc('regler_ia')]); if (page() === p) dessiner()
  } else if (p === 'mur') {
    if (Date.now() - murLe > 3e5) liste = null
    if (!liste) { murY = 0; dessiner(); await chargerMur() }
    if (page() === 'mur') { dessiner(); $('.scr').scrollTop = murY }
  } else if (p === 'inscription') {
    dessiner(); if (!noms.length) await A.autre()
  } else if (p === 'pensee') {
    const id = location.hash.slice(8)
    if (fil?.id !== id) { fil = null; brouillon.reponse = '' }
    dessiner()
    const d = await rpc('lire_pensee', { p_id: id })
    if (location.hash.slice(8) === id) { fil = d || false; if (!$('#d-reponse')?.value) dessiner() }
  } else dessiner()
}
const route = () => lancer(ouvrir, $('#view'))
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
    const debut = !moi.sujets.length; moi.sujets = [...choix]; liste = null; if (debut) return aller('mur'); dessiner(); toast('Sujets enregistrés.')
  },
  async autre() { // change sur place : le mot de passe déjà tapé reste
    noms.shift(); if (!noms.length) noms = await rpc('proposer_surnoms')
    if ($('.donne') && noms[0]) { $('.donne').value = noms[0].surnom; $('#apercu').innerHTML = motif(noms[0].surnom, 96) }
  },
  copier() { return navigator.clipboard.writeText(`Surnom : ${nomCode}\nCode de secours : ${code}`).then(() => toast('Surnom et code copiés.'), () => toast('Copie impossible. Note-les à la main.')) },
  async note() { if (!moi) await charger(); code = ''; aller(moi ? 'mur' : 'connexion') }, // réseau lent : le compte n'est pas encore chargé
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
  bulle() { const v = avecBulle(); localStorage.bulle = v ? 'non' : 'oui'; dessiner(); toast(v ? 'Bulle ne te répondra plus sur cet appareil.' : 'Bulle répondra à tes pensées.') },
  async allumer(v) { regIa = { ...regIa, ...await rpc('regler_ia', { active: v === '1' }) }; moi = await rpc('moi'); dessiner(); toast(regIa.active ? 'Bulle est allumée.' : 'Bulle est éteinte.') },
  async lever(s) { await rpc('lever_suspension', { p_surnom: s }); await ouvrir(); toast('Compte rétabli.') },
  reessayer: () => demarrer(),
  async accepter() { await rpc('accepter_conditions'); await charger(); aller('mur') },
  async compris() { await rpc('avertissement_lu'); A.fermer() },
  async quitter() { await rpc('quitter', { p_id: conv.id }); A.fermer(); await majConv() },
  actualiser() { liste = null; return ouvrir() },
  async plus() { const y = $('.scr').scrollTop; await chargerMur(num + 1); if (page() === 'mur') { dessiner(); $('.scr').scrollTop = y } },
  sujetEcrit(k) { sujetEcrit = k; redessiner() },
  options(id, a_moi) { feuille(`<div class="in">${a_moi ? `<h2>Supprimer ce texte ?</h2><p>C'est définitif.${fil && fil.id !== id && page() === 'pensee' ? '' : ' Les réponses à une pensée disparaissent avec elle.'}</p>${err}<button class="go" data-a="supprimer:${id}">Supprimer</button>` : `<h2>Ce texte</h2>${err}<button class="alt" data-a="masquer:${id}">Masquer pour moi</button><button class="alt" data-a="motifs:${id}">Signaler</button><button class="alt bad" data-a="bloquer:${id}">Bloquer cette personne</button>`}<button class="txt" data-a="fermer">Annuler</button></div>`) },
  async supprimer(id) { await rpc('supprimer', { p_id: id }); A.fermer(); toast('Texte supprimé.'); await retirer(id) },
  async masquer(id) { await rpc('masquer', { p_id: id }); A.fermer(); toast('Texte masqué.', 'Annuler', async () => { await rpc('masquer', { p_id: id, p_actif: false }); liste = null; await ouvrir() }); await retirer(id) },
  motifs(id) { feuille(`<form data-f="signaler" data-id="${id}"><h2>Que se passe-t-il ?</h2>${Object.entries(MOTIFS).map(([k, v]) => `<label class="check"><input type="radio" name="motif" id="m-${k}" value="${k}" required>${v}</label>`).join('')}<small>Une copie est envoyée à la modération. L'autre personne n'est pas prévenue, et un texte du mur disparaît pour toi.</small>${err}<button class="go">Envoyer le signalement</button><button type="button" class="txt" data-a="fermer">Annuler</button></form>`) },
  async sortir() { arreter(); await rpc('deconnexion'); await couperAvis(); vider(); moi = null; aller('accueil') },
  verif(a) {
    const s = a === 'suppression'
    feuille(`<form data-f="${a}"><h2>${s ? 'Supprimer ton compte ?' : 'Nouveau code de secours'}</h2><p>${s ? 'Ton surnom et tout ce que tu as écrit seront effacés, sauf les copies jointes à un signalement. Tes conversations s\'arrêtent et disparaissent sous 48 heures. C\'est définitif.' : 'L\'ancien code ne fonctionnera plus.'}</p>${mdp('Ton mot de passe', 'current-password')}${err}<button class="go">${s ? 'Supprimer définitivement' : 'Créer le code'}</button><button type="button" class="txt" data-a="fermer">Annuler</button></form>`)
  },
  async avis() {
    if (avis) { const adresse = avis.endpoint; await couperAvis(); await rpc('desabonner', { adresse }); dessiner(); return toast('Notifications désactivées.') }
    if (!avisPossible()) {
      const ios = /iP(?:hone|ad|od).*? OS (\d+)_(\d+)/.exec(navigator.userAgent)
      if (ios && +ios[1] + ios[2] / 100 < 16.04) throw Error('Sur iPhone, les notifications demandent iOS 16.4 ou plus récent. Regarde si une mise à jour existe dans Réglages, Général.')
      if (/iPhone|iPad|iPod/.test(navigator.userAgent) && !installee()) return feuille('<div class="in"><h2>Installe d\'abord l\'application</h2><p>Sur iPhone, les notifications marchent seulement quand Anonymous est sur l\'écran d\'accueil. Installe-la, ouvre-la depuis son icône, puis reviens ici.</p><button class="go" data-a="installer">Comment l\'installer</button><button class="txt" data-a="fermer">Plus tard</button></div>')
      throw Error('Ce navigateur ne permet pas les notifications.')
    }
    // La demande doit suivre le toucher directement, sinon l'iPhone la refuse.
    if (await Notification.requestPermission() !== 'granted') throw Error('Les notifications sont bloquées. Autorise-les dans les réglages du téléphone ou du navigateur, puis réessaie.')
    const cle = Uint8Array.from(atob((await rpc('cle_push')).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt())
    avis = await (await navigator.serviceWorker.ready).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cle })
    try { await envoyerAvis() } catch (x) { await couperAvis(); throw x }
    dessiner(); toast('Notifications activées.')
  },
  async installer() {
    if (invite) { const e = invite; invite = null; await e.prompt(); return }
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || /Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1
    feuille(`<div class="in"><h2>Installer l'application</h2><ol>${(ios
      ? ['Ouvre cette page dans Safari.', 'Touche le bouton Partager : un carré avec une flèche vers le haut.', 'Choisis « Sur l\'écran d\'accueil », puis « Ajouter ».']
      : ['Ouvre cette page dans Chrome.', 'Ouvre le menu du navigateur : les trois points.', 'Choisis « Installer l\'application » ou « Ajouter à l\'écran d\'accueil ».']).map(x => `<li>${x}</li>`).join('')}</ol>${ios ? '<p>Au premier lancement, reconnecte-toi avec ton surnom et ton mot de passe.</p>' : ''}<button class="go" data-a="fermer">J'ai compris</button></div>`)
  },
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
  async connexion() { await rpc('connexion', { surnom: $('#nick').value, mot_de_passe: $('#pw').value }); await charger(); aller('mur') },
  async recuperation() {
    const s = $('#nick').value.trim(), p = $('#pw').value
    const r = await rpc('recuperation', { surnom: s, code: (/([a-z2-9]{4}-){3}[a-z2-9]{4}/i.exec($('#cs').value) || [$('#cs').value])[0], mot_de_passe: p })
    nomCode = s; code = r.code; dessiner()
    await charger().catch(() => toast('Mot de passe changé. Note ton code, puis connecte-toi.'))
  },
  async publier() {
    const t = $('#d-pensee').value, ia = avecBulle()
    const id = await rpc('publier', { p_sujet: sujetEcrit || moi.sujets[0], p_texte: t, ia }), p = await rpc('lire_pensee', { p_id: id }).catch(() => null); brouillon.pensee = ''; liste = null
    if (ia) attendre(id); aller(ia ? 'pensee-' + id : 'mur'); toast(p?.texte.includes('*****') && !t.includes('*****') ? 'Pensée publiée. Une information personnelle a été masquée.' : 'Pensée publiée.') },
  async repondre() {
    await rpc('repondre', { p_pensee: fil.id, p_texte: $('#d-reponse').value }); const n = deBulle()
    if (moi.ia && fil.a_moi && n && n < 4 && fil.reponses.every(r => r.ia || r.a_moi)) { attendre(fil.id); attend.n = n }
    brouillon.reponse = $('#d-reponse').value = ''; await ouvrir(); if ($('.scr')) $('.scr').scrollTop = 1e9 },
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
  const p = page(), delai = p === 'conv' ? (Date.now() - bouge < 6e4 ? 3e3 : 6e3) : p === 'conversations' ? 15e3 : 3e4
  if (force !== true && Date.now() - reluLe < delai) return
  reluLe = Date.now()
  try { if (p === 'conv' && conv) await majConv(); else if (p === 'mur' && force === true && murY < 5 && !filtre && Date.now() - murLe > 6e4) { await chargerMur(); if (page() === p && murY < 5) dessiner() } else if (p === 'conversations') { await ouvrir() } else if (!cherche) await voirNouveaux() } catch {}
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
addEventListener('hashchange', () => { window.reprise = false; tous = false; if ($('#dlg').open) $('#dlg').close(); route() })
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
const calme = () => !document.hidden && Date.now() - touche > 1500 && ['accueil', 'mur', 'salon', 'conversations', 'profil'].includes(page()) && !cherche && !tous && !window.reprise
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
    sessionStorage.setItem('ecran', JSON.stringify({ page: location.hash, html: $('#view').innerHTML, style: $('#view').className, haut: $('.scr')?.scrollTop || 0, gauche: $('.file')?.scrollLeft || 0, mur: page() === 'mur' && { liste, num, suite, filtre } }))
  } catch { return }
  if (rangee === v) SW.controller?.postMessage('relance')
  location.reload()
}
if (SW) {
  SW.register('sw.js').catch(() => {})
  SW.addEventListener('message', e => { if (!e.data?.version) return relire(true); rangee = e.data.version; relancer() })
  SW.addEventListener('controllerchange', demander); demander()
}
;['pointerdown', 'touchstart', 'touchmove', 'keydown', 'wheel', 'scroll'].forEach(t => document.addEventListener(t, () => { touche = Date.now() }, { passive: true, capture: true }))
document.addEventListener('visibilitychange', verifier); ['pageshow', 'focus', 'online'].forEach(t => addEventListener(t, verifier))
// Certains iPhone ne préviennent pas au réveil : un trou dans l'horloge le révèle.
setInterval(() => { const n = Date.now(), reveil = n - veille > 5e3; veille = n; if (reveil || n - controleLe > 15e3) verifier(); relancer() }, 1e3)
async function demarrer() {
  try { await charger(); panne = '' } catch (x) { panne = x.message }
  const r = window.reprise
  if (r && r.mur && moi) { ({ liste, num, suite, filtre } = r.mur); murY = r.haut; murLe = Date.now() }
  await route()
  if (window.reprise) { window.reprise = false; dessiner(); if ($('.scr')) $('.scr').scrollTop = r.haut; if ($('.file')) $('.file').scrollLeft = r.gauche }
}
demarrer()
})()
