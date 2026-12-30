// Tests d'accès, à lancer sur le Supabase LOCAL seulement :
//   npx supabase start && npx supabase status -o env > /tmp/env && node --env-file=/tmp/env tests/acces.mjs
const U = process.env.API_URL, PUB = process.env.PUBLISHABLE_KEY ?? process.env.ANON_KEY, SEC = process.env.SECRET_KEY ?? process.env.SERVICE_ROLE_KEY
if (!/127\.0\.0\.1|localhost/.test(U)) throw Error('Tests réservés à la base locale.')
let ko = 0
const ok = (nom, v, vu = '') => { if (!v) ko++; console.log(v ? 'ok   ' : 'ÉCHEC', nom, v ? '' : JSON.stringify(vu)) }
const req = async (chemin, { method = 'POST', corps, jeton, ip = '10.0.0.1', cle = PUB } = {}) => {
  const r = await fetch(U + chemin, { method, body: corps && JSON.stringify(corps), headers: { apikey: cle, ...(jeton || cle === SEC && !SEC.startsWith('sb_') ? { Authorization: 'Bearer ' + (jeton || cle) } : {}), 'Content-Type': 'application/json', Prefer: 'return=representation', 'cf-connecting-ip': ip } })
  const t = await r.text(); let d; try { d = JSON.parse(t) } catch { d = t }
  return { s: r.status, d }
}
const compte = (action, corps, o = {}) => req('/functions/v1/compte', { corps: { action, ...corps }, ...o })
const adresse = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s.toLowerCase())))].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 40) + '@comptes.invalid'
const entrer = async (s, p) => req('/auth/v1/token?grant_type=password', { corps: { email: await adresse(s), password: p } })
const n = String.fromCharCode(...[...crypto.getRandomValues(new Uint8Array(6))].map(x => 97 + x % 26)), ip = i => `${n}-${i}`, P = 'motdepasse-test'
let r

// Inscription
r = await compte('inscription', { surnom: 'A' + n, mot_de_passe: P }, { ip: ip(1) }); ok('refus sans confirmation d\'âge', r.s === 400, r)
r = await compte('inscription', { surnom: 'A' + n, mot_de_passe: 'court', majeur: true }, { ip: ip(1) }); ok('refus d\'un mot de passe court', r.s === 400, r)
for (const s of ['ab', 'a b c', 'a@b.com', 'moi655501234', 'Аdmin', 'moderateur1']) { r = await compte('inscription', { surnom: s, mot_de_passe: P, majeur: true }, { ip: ip(1) }); ok('refus du surnom ' + s, r.s === 400, r) }
const a = await compte('inscription', { surnom: 'É_' + n, mot_de_passe: P, majeur: true }, { ip: ip(1) }); ok('compte A créé avec un code', /^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$/.test(a.d.code), a)
r = await compte('inscription', { surnom: 'é_' + n.toUpperCase(), mot_de_passe: P, majeur: true }, { ip: ip(2) }); ok('surnom unique malgré la casse', r.s === 409, r)
const b = await compte('inscription', { surnom: 'B' + n, mot_de_passe: P, majeur: true }, { ip: ip(1) }); ok('compte B créé', !!b.d.code, b)
await compte('inscription', { surnom: 'C' + n, mot_de_passe: P, majeur: true }, { ip: ip(1) })
r = await compte('inscription', { surnom: 'D' + n, mot_de_passe: P, majeur: true }, { ip: ip(1) }); ok('4e inscription du jour refusée', r.s === 429, r)
r = await req('/auth/v1/signup', { corps: { email: n + '@exemple.com', password: P } }); ok('inscription directe fermée', r.s >= 400, r)

// Accès
const ja = await entrer('É_' + n, P), jb = await entrer('B' + n, P), A = ja.d.access_token, B = jb.d.access_token, ida = ja.d.user?.id
ok('A et B se connectent', A && B, ja)
r = await entrer('B' + n, 'mauvais-mot'); ok('mauvais mot de passe refusé', r.s === 400, r)
r = await req('/rest/v1/profils?select=*', { method: 'GET', jeton: B }); ok('B ne lit que son profil', r.d.length === 1 && r.d[0].surnom === 'B' + n, r)
r = await req('/rest/v1/profils?select=*', { method: 'GET' }); ok('un visiteur ne lit aucun profil', r.s >= 400, r)
for (const t of ['secours', 'limites']) for (const [q, j] of [['visiteur', ], ['B', B]]) { r = await req(`/rest/v1/${t}?select=*`, { method: 'GET', jeton: j }); ok(`${t} fermée : ${q}`, r.s >= 400, r) }
r = await req('/rest/v1/profils?id=not.is.null', { method: 'PATCH', corps: { role: 'moderateur' }, jeton: B }); ok('B ne peut pas se nommer modérateur', r.s >= 400, r)
r = await req('/rest/v1/profils?id=not.is.null', { method: 'DELETE', jeton: B }); ok('B ne peut effacer aucun profil', r.s >= 400, r)
r = await req('/rest/v1/profils', { corps: { id: ida, surnom: 'Pirate' }, jeton: B }); ok('B ne peut pas créer de profil', r.s >= 400, r)
for (const [f, c] of [['limiter', { p_cle: 'x', p_action: 'x', p_max: 1, p_secondes: 1 }], ['creer_profil', { p_id: ida, p_surnom: 'xxx', p_empreinte: 'x' }], ['fermer_sessions', { p_id: ida, p_empreinte: 'x' }]])
  for (const j of [undefined, B]) { r = await req('/rest/v1/rpc/' + f, { corps: c, jeton: j }); ok(`fonction ${f} fermée : ${j ? 'B' : 'visiteur'}`, r.s >= 400, r) }

// Sujets
r = await req('/rest/v1/rpc/choisir_sujets', { corps: { p_sujets: ['sport', 'humour', 'sport'] }, jeton: B }); ok('B choisit ses sujets', r.s < 300, r)
r = await req('/rest/v1/profils?select=sujets', { method: 'GET', jeton: B }); ok('sujets enregistrés sans doublon', r.d[0].sujets.length === 2, r)
r = await req('/rest/v1/profils?select=sujets', { method: 'GET', jeton: A }); ok('sujets de A inchangés', r.d[0].sujets.length === 0, r)
for (const s of [[], ['inconnu']]) { r = await req('/rest/v1/rpc/choisir_sujets', { corps: { p_sujets: s }, jeton: B }); ok('sujets refusés : ' + JSON.stringify(s), r.s >= 400, r) }
r = await req('/rest/v1/rpc/choisir_sujets', { corps: { p_sujets: ['sport'] } }); ok('sujets refusés à un visiteur', r.s >= 400, r)

// Code de secours
r = await compte('recuperation', { surnom: 'B' + n, code: a.d.code, mot_de_passe: P + 2 }, { ip: ip(3) }); ok('code de A refusé pour B', r.s === 403, r)
const c = await compte('recuperation', { surnom: 'É_' + n, code: a.d.code.toLowerCase().replaceAll('-', ' '), mot_de_passe: P + 2 }, { ip: ip(3) }); ok('A récupère son compte', !!c.d.code, c)
r = await compte('recuperation', { surnom: 'É_' + n, code: a.d.code, mot_de_passe: P + 3 }, { ip: ip(3) }); ok('ancien code inutilisable', r.s === 403, r)
r = await entrer('É_' + n, P); ok('ancien mot de passe refusé', r.s === 400, r)
r = await req('/auth/v1/token?grant_type=refresh_token', { corps: { refresh_token: ja.d.refresh_token } }); ok('anciennes sessions fermées', r.s >= 400, r)
const A2 = (await entrer('É_' + n, P + 2)).d.access_token
r = await compte('nouveau_code', { mot_de_passe: 'mauvais-mot' }, { jeton: A2 }); ok('nouveau code refusé sans bon mot de passe', r.s === 403, r)
r = await compte('nouveau_code', { mot_de_passe: P + 2 }, { jeton: A2 }); ok('nouveau code créé', r.d.code && r.d.code !== c.d.code, r)
for (let i = 0; i < 10; i++) r = await compte('recuperation', { surnom: 'B' + n, code: 'FAUX' + i, mot_de_passe: P }, { ip: ip(4) })
ok('10 codes faux : encore un refus simple', r.s === 403, r)
r = await compte('recuperation', { surnom: 'B' + n, code: b.d.code, mot_de_passe: P }, { ip: ip(4) }); ok('11e essai bloqué', r.s === 429, r)

// Suppression
r = await compte('suppression', { mot_de_passe: P }, {}); ok('suppression refusée à un visiteur', r.s === 401, r)
r = await compte('suppression', { mot_de_passe: 'mauvais-mot' }, { jeton: B }); ok('suppression refusée sans bon mot de passe', r.s === 403, r)
r = await compte('suppression', { mot_de_passe: P }, { jeton: B }); ok('B supprime son compte', r.d.ok, r)
r = await entrer('B' + n, P); ok('B ne peut plus se connecter', r.s === 400, r)
r = await req('/rest/v1/profils?select=surnom&surnom=eq.B' + n, { method: 'GET', cle: SEC }); ok('profil de B effacé', r.d.length === 0, r)
r = await req('/rest/v1/profils?select=surnom', { method: 'GET', jeton: A2 }); ok('A toujours présent', r.d.length === 1, r)
console.log(ko ? `\n${ko} échec(s)` : '\nTout est conforme.'); process.exit(ko ? 1 : 0)
