{
const $ = s => document.querySelector(s), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';')
const SUJETS = { sport: 'Sport', politique: 'Politique', humour: 'Humour', musique: 'Musique', relations: 'Relations', travail: 'Travail', croyances: 'Croyances' }
const MOTIFS = { insultes: 'Insultes ou harcèlement', argent: 'Demande d\'argent', contacts: 'Partage ou demande de contacts', mineur: 'Semble mineur', danger: 'Menace ou danger' }
const sb = CONFIG.url && supabase.createClient(CONFIG.url, CONFIG.cle)
let moi = null, code = '', choix = [], toastT
let liste = null, suite = false, num = 0, filtre = '', murY = 0, murLe = 0, fil = null, sujetEcrit = '', brouillon = {}

// Adresse technique tirée du surnom. Doit rester identique à adresse() dans la fonction « compte ».
const adresse = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s.normalize('NFC').toLowerCase())))]
  .map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 40) + '@comptes.invalid'

async function compte(action, d) {
  const { data, error } = await sb.functions.invoke('compte', { body: { action, ...d } })
  if (error) throw Error((await error.context?.json?.().catch(() => 0))?.erreur || 'Connexion impossible. Vérifie ton réseau.')
  return data
}
async function entrer(surnom, password) {
  const { error } = await sb.auth.signInWithPassword({ email: await adresse(surnom), password })
  if (error) throw Error(error.code === 'invalid_credentials' ? 'Surnom ou mot de passe incorrect.' : error.status === 429 ? 'Trop d\'essais. Attends quelques minutes.' : 'Connexion impossible. Vérifie ton réseau.')
  await charger()
}
async function charger() {
  const { data: { session } } = await sb.auth.getSession()
  if (!session) return moi = null
  const { data, error } = await sb.from('profils').select('surnom,sujets').eq('id', session.user.id).maybeSingle()
  if (error) throw Error('Connexion impossible. Vérifie ton réseau.')
  if (!data) await sb.auth.signOut({ scope: 'local' })
  liste = fil = null; brouillon = {}; filtre = ''
  moi = data; choix = [...(data?.sujets || [])]
}

async function rpc(f, args) {
  const { data, error } = await sb.rpc(f, args)
  if (error) throw Error(error.code === 'P0001' ? error.message : 'Connexion impossible. Vérifie ton réseau.')
  return data
}
async function chargerMur(n = 0) {
  const f = filtre, d = await rpc('mur', { p_sujet: f || null, p_page: n })
  if (f !== filtre) return // un autre filtre a été choisi entre-temps
  const vus = new Set(n ? liste.map(t => t.id) : [])
  liste = [...(n ? liste : []), ...d.filter(t => !vus.has(t.id))]; num = n; suite = d.length === 20; murLe = Date.now()
}
const quand = d => { const m = Math.max(0, (Date.now() - new Date(d)) / 6e4 | 0); return m < 2 ? 'à l\'instant' : m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${m / 60 | 0} h` : `il y a ${m / 1440 | 0} j` }

function motif(n, size) {
  let h = 7; for (const c of n) h = (h * 31 + c.charCodeAt()) >>> 0
  const sh = ['M0 0H12V12Z', 'M0 12L12 0V12Z', 'M6 1L11 6L6 11L1 6Z', 'M0 0A12 12 0 0 1 12 12H0Z', 'M2 2H10V10H2Z', 'M0 5H12V7H0ZM5 0H7V12H5Z']
  const pal = [['#26309a', '#fff'], ['#ff6a45', '#1b1738'], ['#ffd23f', '#26309a'], ['#8fd0e6', '#1b1738'], ['#f7b5c8', '#26309a'], ['#fff', '#26309a']][h % 6]
  const q = [0, 1, 2, 3].map(i => `<path transform="translate(${i % 2 * 12} ${(i >> 1) * 12})" d="${sh[(h >>> (3 + i * 4)) % 6]}"/>`).join('')
  return `<svg class="mo" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true"><path fill="${pal[0]}" d="M0 0H48V48H0Z"/><g fill="${pal[1]}">${['', 'translate(48 0) scale(-1 1)', 'translate(0 48) scale(1 -1)', 'translate(48 48) scale(-1 -1)'].map(t => `<g transform="${t}">${q}</g>`).join('')}</g></svg>`
}
const retour = (t, vers = 'accueil') => `<header class="top"><button class="ic" data-a="go:${vers}" aria-label="Retour"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><h2>${t}</h2></header>`
const surnom = '<div><label for="nick">Surnom</label><input id="nick" maxlength="20" autocomplete="username" autocapitalize="none" spellcheck="false" required></div>'
const mdp = (t, a) => `<div><label for="pw">${t}</label><input id="pw" type="password" autocomplete="${a}" minlength="8" maxlength="72" required></div>`
const err = '<p class="err" role="alert"></p>'
const puces = () => `<div class="chips">${Object.entries(SUJETS).map(([k, v]) => `<button type="button" class="chip" data-a="sujet:${k}" aria-pressed="${choix.includes(k)}">${v}</button>`).join('')}</div>`

const points = (id, moi_, qui) => `<button class="ic" data-a="options:${id}:${moi_ ? 1 : ''}" aria-label="Options pour le texte de ${esc(qui)}"><svg viewBox="0 0 24 24"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg></button>`
const carte = (t, seule) => `<article class="th ${t.sujet}"><div class="who">${motif(t.surnom, 36)}<span>${esc(t.surnom)}<br><i>${SUJETS[t.sujet]}, ${quand(t.cree_le)}</i></span>${points(t.id, t.a_moi, t.surnom)}</div><p class="big">${esc(t.texte)}</p>${seule ? '' : `<button data-a="go:pensee-${t.id}">Lire et répondre</button>`}</article>`
const onglets = p => `<nav aria-label="Principal">${[['mur', 'Mur', 'M4 5h16M4 12h16M4 19h10'], ['profil', 'Profil', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6']].map(([k, n, d]) => `<button data-a="go:${k}" ${p === k ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>${n}</button>`).join('')}</nav>`

const V = {
  mur: () => `<header class="top"><h1>Le mur</h1><button class="ic" data-a="actualiser" aria-label="Actualiser"><svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.3-5.7L20 8.500M20 4v4.500h-4.500"/></svg></button><button class="go" data-a="go:ecrire">Écrire</button></header><div class="chips file">${[['', 'Pour moi'], ['tout', 'Tout'], ...Object.entries(SUJETS)].map(([k, v]) => `<button class="chip" data-a="filtre:${k}" aria-pressed="${filtre === k}">${v}</button>`).join('')}</div><div class="scr">${err}${!liste ? '<p class="pad">Chargement…</p>' : liste.map(t => carte(t)).join('') || '<div class="pad"><h2>Rien ici pour le moment</h2><p>Écris la première pensée, ou regarde tous les sujets.</p></div>'}${liste && suite ? '<div class="pad"><button class="alt" data-a="plus">Voir plus</button></div>' : ''}</div>`,
  ecrire: () => `${retour('Une pensée', 'mur')}<form class="scr pad" data-f="publier"><div><label for="d-pensee">Qu'est-ce que tu penses vraiment ?</label><textarea id="d-pensee" rows="6" maxlength="280" required>${esc(brouillon.pensee || '')}</textarea></div><b>Sujet</b><div class="chips">${Object.entries(SUJETS).map(([k, v]) => `<button type="button" class="chip" data-a="sujetEcrit:${k}" aria-pressed="${(sujetEcrit || moi.sujets[0]) === k}">${v}</button>`).join('')}</div>${err}<button class="go">Publier</button><small>Trois pensées par jour au plus. N'écris rien qui permette de te reconnaître.</small></form>`,
  pensee: () => fil === null ? `${retour('Pensée', 'mur')}${err}<p class="pad">Chargement…</p>` : !fil ? `${retour('Pensée', 'mur')}<p class="pad">Cette pensée n'existe plus, ou tu l'as masquée.</p>` : `${retour('Pensée', 'mur')}<div class="scr">${carte(fil, 1)}${fil.reponses.map(r => `<div class="re">${motif(r.surnom, 36)}<div><b>${esc(r.surnom)}</b><p>${esc(r.texte)}</p></div>${points(r.id, r.a_moi, r.surnom)}</div>`).join('') || '<p class="pad"><small>Pas encore de réponse.</small></p>'}</div><form class="bar" data-f="repondre">${err}<textarea id="d-reponse" rows="2" maxlength="280" placeholder="Répondre" aria-label="Répondre" required>${esc(brouillon.reponse || '')}</textarea><button class="go">Envoyer</button></form>`,
  accueil: () => `<div class="scr"><div class="hero">${['Lanterne', 'Tison', 'Papaye', 'Kora_libre', 'Harmattan', 'Ndop', 'Sept_collines', 'Ombre', 'Braise', 'Sable', 'Rivage', 'Écho'].map(n => motif(n, 100)).join('')}</div><div class="pad"><h1>Anonymous</h1><p>Découvre les gens par ce qu'ils pensent. Pas de photo, pas d'abonnés, pas de chiffres.</p><button class="go" data-a="go:inscription">Créer un surnom</button><button class="alt" data-a="go:connexion">J'ai déjà un surnom</button></div></div>`,
  inscription: () => `${retour('Ton surnom')}<form class="scr pad" data-f="inscription">${surnom}${mdp('Mot de passe', 'new-password')}<small>8 caractères au moins. Pour rester anonyme, choisis un surnom que tu n'utilises nulle part ailleurs.</small><label class="check"><input type="checkbox" id="age" required>Je confirme avoir 18 ans ou plus</label>${err}<button class="go">Continuer</button><small>Ni e-mail, ni numéro. Les autres ne voient que ton surnom. Le service, lui, traite des données techniques et peut devoir répondre à la justice.</small></form>`,
  connexion: () => `${retour('Se connecter')}<form class="scr pad" data-f="connexion">${surnom}${mdp('Mot de passe', 'current-password')}${err}<button class="go">Entrer</button><button type="button" class="txt" data-a="go:recuperation">Mot de passe oublié</button></form>`,
  recuperation: () => `${retour('Retrouver ton compte')}<form class="scr pad" data-f="recuperation">${surnom}<div><label for="cs">Code de secours</label><input id="cs" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX" required></div>${mdp('Nouveau mot de passe', 'new-password')}${err}<button class="go">Changer le mot de passe</button><small>Tes autres appareils seront déconnectés et tu recevras un nouveau code.</small></form>`,
  code: () => `<div class="scr pad"><h1>Note ce code maintenant</h1><p>Sans e-mail, c'est le seul moyen de retrouver ton compte si tu oublies ton mot de passe. Il ne sera plus affiché.</p><div class="code">${esc(code)}</div><button class="alt" data-a="copier">Copier le code</button><button class="go" data-a="note">Je l'ai noté</button></div>`,
  sujets: () => `<div class="scr pad"><h1>De quoi veux-tu parler ?</h1><p>Choisis au moins un sujet. Tu pourras changer plus tard.</p>${puces()}${err}<button class="go" data-a="sujets" ${choix.length ? '' : 'disabled'}>Continuer</button></div>`,
  profil: () => `<header class="top"><h1>Profil</h1></header><div class="scr pad"><div class="moi">${motif(moi.surnom, 84)}<div><h2>${esc(moi.surnom)}</h2><small>Ce motif est dessiné à partir de ton surnom.</small></div></div><h3>Mes sujets</h3>${puces()}${err}<button class="go" data-a="sujets" ${choix.length && [...choix].sort().join() !== [...moi.sujets].sort().join() ? '' : 'disabled'}>Enregistrer mes sujets</button><h3>Compte</h3><button class="alt" data-a="verif:nouveau_code">Créer un nouveau code de secours</button><button class="alt" data-a="sortir">Se déconnecter</button><button class="txt bad" data-a="verif:suppression">Supprimer mon compte</button></div>`,
}
const PUBLIC = ['accueil', 'inscription', 'connexion', 'recuperation']
function page() { // la page demandée, corrigée selon l'état du compte
  const p = location.hash.slice(1)
  if (code) return 'code'
  if (!moi) return PUBLIC.includes(p) ? p : 'accueil'
  if (!moi.sujets.length) return 'sujets'
  const n = p.split('-')[0]
  return ['ecrire', 'pensee', 'profil'].includes(n) ? n : 'mur'
}
function dessiner() { const p = page(); $('#view').innerHTML = sb ? V[p]() + (['mur', 'profil'].includes(p) ? onglets(p) : '') : '<div class="pad"><h1>Configuration absente</h1><p>Renseigne l\'adresse et la clé publique du projet dans config.js.</p></div>' }
// Dessine l'écran demandé, puis charge ses données.
async function ouvrir() {
  const p = page()
  if (p === 'mur') {
    if (Date.now() - murLe > 3e5) liste = null
    if (!liste) { murY = 0; dessiner(); await chargerMur() }
    if (page() === 'mur') { dessiner(); $('.scr').scrollTop = murY }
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
function feuille(html) { $('#dlg').innerHTML = html; if (!$('#dlg').open) $('#dlg').showModal() }
// Après un masquage ou une suppression : quitte la pensée si c'est elle, sinon recharge l'écran.
function retirer(id) { liste = liste?.filter(t => t.id !== id) ?? null; if (fil?.id === id) { fil = null; aller('mur') } else return ouvrir() }

const A = {
  go: aller,
  sujet(k) { choix = choix.includes(k) ? choix.filter(x => x !== k) : [...choix, k]; const y = $('.scr').scrollTop; dessiner(); $('.scr').scrollTop = y },
  async sujets() {
    await rpc('choisir_sujets', { p_sujets: choix })
    const debut = !moi.sujets.length; moi.sujets = [...choix]; liste = null; if (debut) return aller('mur'); dessiner(); toast('Sujets enregistrés.')
  },
  copier() { return navigator.clipboard.writeText(code).then(() => toast('Code copié.'), () => toast('Copie impossible. Note le code à la main.')) },
  note() { code = ''; if (moi) aller('mur'); else aller('connexion') },
  filtre(k) { filtre = k; liste = null; const x = $('.file').scrollLeft; const p = ouvrir(); $('.file').scrollLeft = x; return p.then(() => { if ($('.file')) $('.file').scrollLeft = x }) },
  actualiser() { liste = null; return ouvrir() },
  async plus() { const y = $('.scr').scrollTop; await chargerMur(num + 1); if (page() === 'mur') { dessiner(); $('.scr').scrollTop = y } },
  sujetEcrit(k) { sujetEcrit = k; const y = $('.scr').scrollTop; dessiner(); $('.scr').scrollTop = y },
  options(id, a_moi) { feuille(`<div class="in">${a_moi ? `<h2>Supprimer ce texte ?</h2><p>C'est définitif.${fil && fil.id !== id && page() === 'pensee' ? '' : ' Les réponses à une pensée disparaissent avec elle.'}</p>${err}<button class="go" data-a="supprimer:${id}">Supprimer</button>` : `<h2>Ce texte</h2>${err}<button class="alt" data-a="masquer:${id}">Masquer pour moi</button><button class="alt" data-a="motifs:${id}">Signaler</button>`}<button class="txt" data-a="fermer">Annuler</button></div>`) },
  async supprimer(id) { await rpc('supprimer', { p_id: id }); A.fermer(); toast('Texte supprimé.'); await retirer(id) },
  async masquer(id) { await rpc('masquer', { p_id: id }); A.fermer(); toast('Texte masqué.', 'Annuler', async () => { await rpc('masquer', { p_id: id, p_actif: false }); liste = null; await ouvrir() }); await retirer(id) },
  motifs(id) { feuille(`<form data-f="signaler" data-id="${id}"><h2>Que se passe-t-il ?</h2>${Object.entries(MOTIFS).map(([k, v]) => `<label class="check"><input type="radio" name="motif" id="m-${k}" value="${k}" required>${v}</label>`).join('')}<small>Une copie du texte est envoyée à la modération. L'autre personne n'est pas prévenue, et tu ne verras plus ce texte.</small>${err}<button class="go">Envoyer le signalement</button><button type="button" class="txt" data-a="fermer">Annuler</button></form>`) },
  async sortir() { await sb.auth.signOut({ scope: 'local' }); moi = liste = fil = null; brouillon = {}; aller('accueil') },
  verif(a) {
    const s = a === 'suppression'
    feuille(`<form data-f="${a}"><h2>${s ? 'Supprimer ton compte ?' : 'Nouveau code de secours'}</h2><p>${s ? 'Ton surnom et tout ce que tu as écrit seront effacés, sauf les copies jointes à un signalement. C\'est définitif.' : 'L\'ancien code ne fonctionnera plus.'}</p>${mdp('Ton mot de passe', 'current-password')}${err}<button class="go">${s ? 'Supprimer définitivement' : 'Créer le code'}</button><button type="button" class="txt" data-a="fermer">Annuler</button></form>`)
  },
  fermer() { $('#dlg').close() },
}
const F = {
  async inscription() {
    const s = $('#nick').value.trim(), p = $('#pw').value
    const r = await compte('inscription', { surnom: s, mot_de_passe: p, majeur: $('#age').checked })
    code = r.code; dessiner() // le code d'abord : il ne doit jamais se perdre
    await entrer(s, p).catch(() => toast('Compte créé. Note ton code, puis connecte-toi.'))
  },
  async connexion() { await entrer($('#nick').value.trim(), $('#pw').value); aller('mur') },
  async recuperation() {
    const s = $('#nick').value.trim(), p = $('#pw').value
    const r = await compte('recuperation', { surnom: s, code: $('#cs').value, mot_de_passe: p })
    code = r.code; dessiner()
    await entrer(s, p).catch(() => toast('Mot de passe changé. Note ton code, puis connecte-toi.'))
  },
  async publier() { await rpc('publier', { p_sujet: sujetEcrit || moi.sujets[0], p_texte: $('#d-pensee').value }); brouillon.pensee = ''; liste = null; aller('mur'); toast('Pensée publiée.') },
  async repondre() { await rpc('repondre', { p_pensee: fil.id, p_texte: $('#d-reponse').value }); brouillon.reponse = $('#d-reponse').value = ''; await ouvrir(); $('.scr').scrollTop = 1e9 },
  async signaler(f) { const id = f.dataset.id; await rpc('signaler', { p_id: id, p_motif: new FormData(f).get('motif') }); A.fermer(); toast('Signalement envoyé. Merci.'); await retirer(id) },
  async nouveau_code() { const r = await compte('nouveau_code', { mot_de_passe: $('#dlg #pw').value }); A.fermer(); code = r.code; dessiner() },
  async suppression() { await compte('suppression', { mot_de_passe: $('#dlg #pw').value }); A.fermer(); await A.sortir(); toast('Compte supprimé.') },
}
// Un seul envoi à la fois ; l'erreur s'affiche près du bouton.
async function lancer(fn, zone, bouton) {
  const e = zone.querySelector('.err'); if (e) e.textContent = ''
  if (bouton) bouton.disabled = true
  try { await fn() } catch (x) { if (e?.isConnected) e.textContent = x.message; else toast(x.message) } finally { if (bouton?.isConnected && !bouton.dataset.a?.startsWith('sujet')) bouton.disabled = false }
}
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; const [a, ...r] = b.dataset.a.split(':'); lancer(() => A[a](...r), b.closest('dialog') || $('#view'), b) })
document.addEventListener('submit', e => { e.preventDefault(); const b = e.target.querySelector('.go'); if (!b.disabled) lancer(() => F[e.target.dataset.f](e.target), e.target, b) })
document.addEventListener('input', e => { if (e.target.id.startsWith('d-')) brouillon[e.target.id.slice(2)] = e.target.value })
document.addEventListener('scroll', e => { if (page() === 'mur' && liste && e.target.className === 'scr') murY = e.target.scrollTop }, true)
addEventListener('hashchange', () => { if ($('#dlg').open) $('#dlg').close(); route() })
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {})
if (sb) charger().catch(x => toast(x.message)).finally(route); else dessiner()
}
