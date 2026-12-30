{
const $ = s => document.querySelector(s), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';')
const SUJETS = { sport: 'Sport', politique: 'Politique', humour: 'Humour', musique: 'Musique', relations: 'Relations', travail: 'Travail', croyances: 'Croyances' }
const sb = CONFIG.url && supabase.createClient(CONFIG.url, CONFIG.cle)
let moi = null, code = '', choix = [], toastT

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
  moi = data; choix = [...(data?.sujets || [])]
}

function motif(n, size) {
  let h = 7; for (const c of n) h = (h * 31 + c.charCodeAt()) >>> 0
  const sh = ['M0 0H12V12Z', 'M0 12L12 0V12Z', 'M6 1L11 6L6 11L1 6Z', 'M0 0A12 12 0 0 1 12 12H0Z', 'M2 2H10V10H2Z', 'M0 5H12V7H0ZM5 0H7V12H5Z']
  const pal = [['#26309a', '#fff'], ['#ff6a45', '#1b1738'], ['#ffd23f', '#26309a'], ['#8fd0e6', '#1b1738'], ['#f7b5c8', '#26309a'], ['#fff', '#26309a']][h % 6]
  const q = [0, 1, 2, 3].map(i => `<path transform="translate(${i % 2 * 12} ${(i >> 1) * 12})" d="${sh[(h >>> (3 + i * 4)) % 6]}"/>`).join('')
  return `<svg class="mo" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true"><path fill="${pal[0]}" d="M0 0H48V48H0Z"/><g fill="${pal[1]}">${['', 'translate(48 0) scale(-1 1)', 'translate(0 48) scale(1 -1)', 'translate(48 48) scale(-1 -1)'].map(t => `<g transform="${t}">${q}</g>`).join('')}</g></svg>`
}
const retour = t => `<header class="top"><button class="ic" data-a="go:accueil" aria-label="Retour"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><h2>${t}</h2></header>`
const surnom = '<div><label for="nick">Surnom</label><input id="nick" maxlength="20" autocomplete="username" autocapitalize="none" spellcheck="false" required></div>'
const mdp = (t, a) => `<div><label for="pw">${t}</label><input id="pw" type="password" autocomplete="${a}" minlength="8" maxlength="72" required></div>`
const err = '<p class="err" role="alert"></p>'
const puces = () => `<div class="chips">${Object.entries(SUJETS).map(([k, v]) => `<button type="button" class="chip" data-a="sujet:${k}" aria-pressed="${choix.includes(k)}">${v}</button>`).join('')}</div>`

const V = {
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
  return 'profil'
}
function dessiner() { $('#view').innerHTML = sb ? V[page()]() : '<div class="pad"><h1>Configuration absente</h1><p>Renseigne l\'adresse et la clé publique du projet dans config.js.</p></div>' }
function aller(p) { if (location.hash.slice(1) === p) dessiner(); else location.hash = p }
function toast(t) { $('#toast').textContent = t; $('#toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => $('#toast').hidden = true, 5000) }

const A = {
  go: aller,
  sujet(k) { choix = choix.includes(k) ? choix.filter(x => x !== k) : [...choix, k]; const y = $('.scr').scrollTop; dessiner(); $('.scr').scrollTop = y },
  async sujets() {
    const { error } = await sb.rpc('choisir_sujets', { p_sujets: choix })
    if (error) throw Error('Enregistrement impossible. Vérifie ton réseau.')
    moi.sujets = [...choix]; dessiner(); toast('Sujets enregistrés.')
  },
  copier() { return navigator.clipboard.writeText(code).then(() => toast('Code copié.'), () => toast('Copie impossible. Note le code à la main.')) },
  note() { code = ''; aller('profil') },
  async sortir() { await sb.auth.signOut({ scope: 'local' }); moi = null; aller('accueil') },
  verif(a) {
    const s = a === 'suppression'
    $('#dlg').innerHTML = `<form data-f="${a}"><h2>${s ? 'Supprimer ton compte ?' : 'Nouveau code de secours'}</h2><p>${s ? 'Ton surnom et tout ce que tu as écrit seront effacés. C\'est définitif.' : 'L\'ancien code ne fonctionnera plus.'}</p>${mdp('Ton mot de passe', 'current-password')}${err}<button class="go">${s ? 'Supprimer définitivement' : 'Créer le code'}</button><button type="button" class="txt" data-a="fermer">Annuler</button></form>`
    $('#dlg').showModal()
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
  async connexion() { await entrer($('#nick').value.trim(), $('#pw').value); aller('profil') },
  async recuperation() {
    const s = $('#nick').value.trim(), p = $('#pw').value
    const r = await compte('recuperation', { surnom: s, code: $('#cs').value, mot_de_passe: p })
    code = r.code; dessiner()
    await entrer(s, p).catch(() => toast('Mot de passe changé. Note ton code, puis connecte-toi.'))
  },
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
document.addEventListener('submit', e => { e.preventDefault(); const b = e.target.querySelector('.go'); if (!b.disabled) lancer(F[e.target.dataset.f], e.target, b) })
addEventListener('hashchange', dessiner)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {})
if (sb) charger().catch(x => toast(x.message)).finally(dessiner); else dessiner()
}
