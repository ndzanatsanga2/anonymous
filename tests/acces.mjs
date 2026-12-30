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

// Mur. A2, B et C sont trois comptes différents.
const rpc = (f, corps, jeton) => req('/rest/v1/rpc/' + f, { corps, jeton })
const C = (await entrer('C' + n, P)).d.access_token
for (const t of ['pensees', 'reponses', 'masques', 'signalements']) for (const [q, j] of [['visiteur'], ['B', B]]) {
  r = await req(`/rest/v1/${t}?select=*`, { method: 'GET', jeton: j }); ok(`table ${t} fermée : ${q}`, r.s >= 400, r)
}
r = await req('/rest/v1/pensees', { corps: { auteur: ida, sujet: 'sport', texte: 'faux' }, jeton: B }); ok('B ne peut pas écrire au nom de A', r.s >= 400, r)
for (const [f, c] of [['membre', {}], ['nettoyer', { p_texte: 'x' }], ['freiner', { p_membre: ida, p_action: 'pensee', p_max: 0, p_secondes: 86400, p_message: 'x' }]]) { r = await rpc(f, c, B); ok(`fonction interne ${f} fermée`, r.s >= 400, r) }
r = await rpc('publier', { p_sujet: 'sport', p_texte: ' <b>Pensée</b>\u200b de B ' + n }, B); const pb = r.d; ok('B publie', r.s === 200, r)
r = await rpc('mur', {}); ok('mur fermé aux visiteurs', r.s >= 400, r)
r = await rpc('publier', { p_sujet: 'sport', p_texte: 'x' }); ok('publication fermée aux visiteurs', r.s >= 400, r)
for (const [s, t] of [['sport', '  \u200b '], ['sport', 'x'.repeat(281)], ['inconnu', 'texte']]) { r = await rpc('publier', { p_sujet: s, p_texte: t }, B); ok(`publication refusée : ${s}, ${t.length} caractères`, r.s >= 400, r) }
await rpc('choisir_sujets', { p_sujets: ['sport'] }, A2); await rpc('choisir_sujets', { p_sujets: ['musique'] }, C)
const voit = async (j, id, s = null) => (await rpc('mur', { p_sujet: s }, j)).d.find(t => t.id === id)
r = await voit(A2, pb); ok('A lit la pensée, texte nettoyé', r?.texte === '<b>Pensée</b> de B ' + n && r.a_moi === false, r)
ok('ni compteur ni identifiant de compte dans le mur', Object.keys(r).sort().join() === 'a_moi,cree_le,id,sujet,surnom,texte' && !JSON.stringify(r).includes(jb.d.user.id), r)
ok('C (musique) ne la voit pas dans ses sujets', !await voit(C, pb)); ok('C la voit dans « tout »', await voit(C, pb, 'tout')); ok('B voit la sienne comme à lui', (await voit(B, pb))?.a_moi)
r = await rpc('repondre', { p_pensee: pb, p_texte: 'Réponse de A' }, A2); ok('A répond', r.s < 300, r)
await rpc('repondre', { p_pensee: pb, p_texte: 'Réponse de C' }, C)
const fil = async j => (await rpc('lire_pensee', { p_id: pb }, j)).d
let f = await fil(B); ok('B lit les deux réponses dans l\'ordre', f.reponses.map(x => x.texte).join() === 'Réponse de A,Réponse de C', f)
ok('ni compteur ni identifiant dans la pensée', Object.keys(f).sort().join() === 'a_moi,cree_le,id,reponses,sujet,surnom,texte' && Object.keys(f.reponses[0]).sort().join() === 'a_moi,id,surnom,texte', f)
const [rA, rC] = f.reponses.map(x => x.id)
r = await rpc('supprimer', { p_id: pb }, C); ok('C ne supprime pas la pensée de B', r.s >= 400, r)
r = await rpc('supprimer', { p_id: rA }, C); ok('C ne supprime pas la réponse de A', r.s >= 400, r)
await rpc('masquer', { p_id: rC }, B); ok('B masque la réponse de C, pour lui seul', (await fil(B)).reponses.length === 1 && (await fil(A2)).reponses.length === 2)
await rpc('masquer', { p_id: rC, p_actif: false }, B); ok('B annule le masquage', (await fil(B)).reponses.length === 2)
r = await rpc('signaler', { p_id: pb, p_motif: 'insultes' }, B); ok('B ne signale pas son propre texte', r.s >= 400, r)
r = await rpc('signaler', { p_id: pb, p_motif: 'autre' }, C); ok('motif inconnu refusé', r.s >= 400, r)
await rpc('signaler', { p_id: pb, p_motif: 'insultes' }, C); r = await rpc('signaler', { p_id: pb, p_motif: 'danger' }, C); ok('C signale deux fois sans erreur', r.s < 300, r)
r = await req('/rest/v1/signalements?select=copie,motif&cible=eq.' + pb, { method: 'GET', cle: SEC }); ok('un seul signalement, avec copie', r.d.length === 1 && r.d[0].copie.includes(n), r)
ok('texte signalé masqué pour C seulement', !await voit(C, pb, 'tout') && await fil(C) === null && await voit(A2, pb))
r = await rpc('supprimer', { p_id: rA }, A2); ok('A supprime sa réponse', r.s < 300 && (await fil(B)).reponses.length === 1, r)
await rpc('publier', { p_sujet: 'sport', p_texte: 'deux' }, B); await rpc('publier', { p_sujet: 'sport', p_texte: 'trois' }, B)
r = await rpc('publier', { p_sujet: 'sport', p_texte: 'quatre' }, B); ok('4e pensée du jour refusée', r.s >= 400 && /demain/.test(r.d.message), r)
r = await Promise.all(Array.from({ length: 12 }, () => rpc('repondre', { p_pensee: pb, p_texte: 'rafale' }, A2))); ok('rafale de réponses freinée', r.filter(x => x.s < 300).length <= 10 && r.some(x => /Doucement/.test(x.d?.message)), r.map(x => x.s))

// Conversation aléatoire. On vide l'attente et on avance l'horloge avec la clé de service, locale.
const sec = (chemin, method, corps) => req('/rest/v1/' + chemin, { method, corps, cle: SEC })
await sec('attente?membre=not.is.null', 'DELETE')
const dans = s => new Date(Date.now() + s * 1e3).toISOString(), lire = async (j, id) => (await rpc('lire_conversation', { p_id: id }, j)).d
for (const t of ['attente', 'conversations', 'messages', 'paires']) for (const [q, j] of [['visiteur'], ['B', B]]) { r = await req(`/rest/v1/${t}?select=*`, { method: 'GET', jeton: j }); ok(`table ${t} fermée : ${q}`, r.s >= 400, r) }
for (const [g, c] of [['prevenir', { p_membre: ida, p_conversation: ida }], ['en_cours', { p_id: ida, p_membre: ida }], ['menage', {}]]) { r = await rpc(g, c, B); ok(`fonction interne ${g} fermée`, r.s >= 400, r) }
r = await rpc('chercher', {}); ok('recherche fermée aux visiteurs', r.s >= 400, r)
r = await rpc('chercher', {}, A2); ok('A seul : attend', r.s === 200 && r.d === null, r)
r = await rpc('chercher', {}, A2); ok('A n\'est pas associé à lui-même', r.d === null, r)
const k = (await rpc('chercher', {}, B)).d; ok('B est associé', typeof k === 'string', k)
r = await rpc('chercher', {}, A2); ok('A retrouve la même conversation', r.d === k, r)
let v = await lire(A2, k); ok('5 minutes, fixées par le serveur', v.etape === 0 && Math.abs(new Date(v.fin) - new Date(v.maintenant) - 3e5) < 5e3, v)
ok('aucun identifiant de compte', !JSON.stringify(v).includes(jb.d.user.id) && !JSON.stringify(v).includes(ida), v)
ok('C ne lit pas la conversation', await lire(C, k) === null)
for (const [g, c] of [['ecrire', { p_id: k, p_texte: 'x' }], ['quitter', { p_id: k }], ['decider', { p_id: k, p_oui: true }]]) { r = await rpc(g, c, C); ok(`C ne peut pas ${g}`, r.s >= 400, r) }
await rpc('ecrire', { p_id: k, p_texte: 'Bonjour de A' }, A2)
r = (await rpc('mes_conversations', {}, B)).d; ok('B voit « nouveau », sans nombre', r[0].nouveau === true && r[0].id === k, r)
await rpc('ecrire', { p_id: k, p_texte: 'Bonjour de B' }, B)
v = await lire(B, k); ok('messages dans l\'ordre, bien attribués', v.messages.map(m => m.moi + m.texte).join() === 'falseBonjour de A,trueBonjour de B', v)
ok('C n\'a aucune conversation', (await rpc('mes_conversations', {}, C)).d.length === 0)
r = await rpc('decider', { p_id: k, p_oui: true }, A2); ok('accord refusé trop tôt', r.s >= 400, r)
for (const [et, avance] of [[0, 50], [1, 500], [2, 7000]]) {
  await sec('conversations?id=eq.' + k, 'PATCH', { fin: dans(avance) })
  await rpc('decider', { p_id: k, p_oui: true }, A2); v = await lire(B, k)
  ok(`étape ${et} : un seul accord ne suffit pas et ne se voit pas`, v.etape === et && v.mon_accord === null && !/accord_/.test(JSON.stringify(v)), v)
  await rpc('decider', { p_id: k, p_oui: false }, B); ok(`étape ${et} : oui et non, rien ne change`, (await lire(A2, k)).etape === et)
  await rpc('decider', { p_id: k, p_oui: true }, B); v = await lire(A2, k)
  const attendu = [36e5, 864e5][et]; ok(`étape ${et} : deux accords, on passe à la suivante`, v.etape === et + 1 && v.mon_accord === null && (attendu ? Math.abs(new Date(v.fin) - new Date(v.maintenant) - attendu) < 5e3 : v.fin === null), v)
}
r = await rpc('chercher', {}, A2); await rpc('chercher', {}, B); r = await rpc('chercher', {}, A2); ok('A et B ne sont jamais associés deux fois', r.d === null, r)
await rpc('arreter_recherche', {}, A2)
const k2 = (await rpc('chercher', {}, C)).d; ok('C est associé à B', !!k2 && !!await lire(B, k2))
await rpc('ecrire', { p_id: k2, p_texte: 'à effacer' }, C)
await sec('conversations?id=eq.' + k2, 'PATCH', { fin: dans(30) }); await rpc('decider', { p_id: k2, p_oui: true }, C)
await sec('conversations?id=eq.' + k2, 'PATCH', { fin: dans(-1) })
ok('temps écoulé sans accord : disparue pour les deux', await lire(B, k2) === null && await lire(C, k2) === null && (await rpc('mes_conversations', {}, C)).d.length === 0)
r = await rpc('ecrire', { p_id: k2, p_texte: 'trop tard' }, C); ok('message refusé après la fin', /terminée/.test(r.d.message), r)
r = await rpc('decider', { p_id: k2, p_oui: true }, B); ok('accord refusé après la fin', /terminée/.test(r.d.message), r)
await sec('rpc/menage', 'POST', {}); r = await sec('messages?select=texte&conversation=eq.' + k2, 'GET'); ok('messages gardés moins de 24 heures', r.d.length === 1, r)
await sec('conversations?id=eq.' + k2, 'PATCH', { finie_le: dans(-86500) }); await sec('rpc/menage', 'POST', {})
r = await sec('messages?select=texte&conversation=eq.' + k2, 'GET'); ok('messages effacés après 24 heures', r.d.length === 0, r)
await sec('attente?membre=not.is.null', 'DELETE'); await rpc('chercher', {}, A2)
await sec('attente?membre=eq.' + ida, 'PATCH', { vu_le: dans(-30) }); r = await rpc('chercher', {}, C); ok('une personne partie n\'est plus proposée', r.d === null, r)
r = await Promise.all([A2, C, A2, C, A2, C].map(j => rpc('chercher', {}, j))); const ks = [...new Set(r.map(x => x.d).filter(Boolean))]; ok('recherches simultanées : une seule conversation', ks.length === 1, r)
r = await Promise.all(Array.from({ length: 45 }, () => rpc('ecrire', { p_id: ks[0], p_texte: 'rafale' }, C))); ok('rafale de messages freinée', r.filter(x => x.s < 300).length <= 40 && r.some(x => /Doucement/.test(x.d?.message)), r.map(x => x.s).join())
await rpc('quitter', { p_id: ks[0] }, A2); ok('A quitte : disparue pour les deux', await lire(A2, ks[0]) === null && await lire(C, ks[0]) === null)

// Filtre
const filtre = async t => (await sec('rpc/masquer_infos', 'POST', { p_texte: t })).d
for (const t of ['appelle 655501234', '6 55 50 12 34', '6.55.50.12.34', '+237 655-50-12-34', '6 5 5 5 0 1 2 3 4', '6️⃣5️⃣5️⃣5️⃣0️⃣1️⃣2️⃣3️⃣4️⃣', '６５５５０１２３４', '655 5O 12 34', 'six cinq cinq cinq zéro un deux trois quatre', 'six cent cinquante cinq cinquante douze trente quatre',
  'kiki@gmail.com', 'kiki @ gmail . com', 'kiki arobase gmail point com', 'kiki(at)gmail.com', '@kiki237', 'https://exemple.com/x', 'www.exemple.cm', 'exemple . com', 'wa.me/237655501234', 'mon site exemple point com',
  'insta : kiki', 'mon insta c\'est kiki', 'sur snap kiki_237', 'ajoute-moi sur Telegram kiki', 'i n s t a k i k i', 'k.i.k.i.2.3.7', '12 rue de la Joie', 'rue Joffre', 'quartier Bastos', 'BP 1234']) { r = await filtre(t); ok('masqué : ' + t, String(r).includes('*****') && !/kiki|234|Bastos|Joffre|exemple/i.test(r), r) }
for (const t of ['ça coûte 10 000 000 FCFA', 'entre 2024 et 2025', '2024-2025', 'le 30/12/2026', 'je vis à Douala', 'TikTok est nul', 'il y a un an', 'j\'ai 25 ans', 'on a gagné 3-2, puis 4-1', 'un, deux, trois, partez', 'dans la rue des gens dansent', 'Facebook a changé nos vies', 'attends… c\'est ½', 'à 20h30 ou 21h15', '100 % d\'accord']) { r = await filtre(t); ok('laissé : ' + t, r === t, r) }

// Protection : D, E et la modératrice M
const nouv = {}; for (const [x, i] of [['D', 5], ['E', 6], ['M', 7]]) { await compte('inscription', { surnom: x + n, mot_de_passe: P, majeur: true }, { ip: ip(i) }); const j = await entrer(x + n, P); nouv[x] = { j: j.d.access_token, id: j.d.user.id } }
const D = nouv.D.j, E = nouv.E.j, M = nouv.M.j
await sec('profils?id=eq.' + nouv.M.id, 'PATCH', { role: 'moderateur' })
const reunir = async (x, y) => { await sec('attente?membre=not.is.null', 'DELETE'); await rpc('chercher', {}, x); return (await rpc('chercher', {}, y)).d }
const dernier = async (j, id) => (await lire(j, id))?.messages.at(-1)?.texte
for (const t of ['blocages', 'essais']) for (const [q, j] of [['visiteur'], ['D', D]]) { r = await req(`/rest/v1/${t}?select=*`, { method: 'GET', jeton: j }); ok(`table ${t} fermée : ${q}`, r.s >= 400, r) }
for (const [g, c] of [['personne', { p_id: ida, p_membre: ida }], ['bloques', { x: ida, y: ida }], ['moderateur', {}], ['masquer_infos', { p_texte: 'x' }]]) { r = await rpc(g, c, D); ok(`fonction interne ${g} fermée`, r.s >= 400, r) }
for (const [g, c] of [['a_traiter', {}], ['traiter', { p_cible: ida, p_surnom: 'x', p_decision: 'suspendre' }], ['suspendus', {}], ['lever_suspension', { p_surnom: 'x' }]]) { r = await rpc(g, c, D); ok(`${g} réservé à la modération`, /Réservé/.test(r.d.message), r) }
r = await compte('inscription', { surnom: 'insta_kiki', mot_de_passe: P, majeur: true }, { ip: ip(8) }); ok('surnom avec compte social refusé', r.s === 400, r)

let q = await reunir(D, E)
r = await rpc('ecrire', { p_id: q, p_texte: 'appelle 655 50 12 34' }, D); ok('1er essai masqué', r.d === 'masque' && await dernier(E, q) === 'appelle *****', r)
for (const t of ['655', '50']) await rpc('ecrire', { p_id: q, p_texte: t }, D)
r = await rpc('ecrire', { p_id: q, p_texte: '1234' }, D); v = await lire(E, q); ok('numéro coupé en messages : tout est masqué, dernier avertissement', r.d === 'dernier' && !/655|50|1234/.test(v.messages.map(m => m.texte).join()), v)
r = await rpc('ecrire', { p_id: q, p_texte: 'kiki@gmail.com' }, E); ok('les essais de E sont comptés à part', r.d === 'masque', r)
r = await rpc('ecrire', { p_id: q, p_texte: 'kiki@gmail.com' }, D); ok('3e essai : conversation fermée pour les deux', r.d === 'fermee' && await lire(E, q) === null && await lire(D, q) === null, r)
r = (await rpc('conversations_finies', {}, E)).d; ok('E peut encore la signaler', r.some(x => x.id === q), r)
r = await rpc('signaler', { p_id: q, p_motif: 'contacts' }, C); ok('C ne signale pas une conversation des autres', r.s >= 400, r)
r = await rpc('signaler', { p_id: q, p_motif: 'contacts' }, E); ok('E signale la conversation terminée', r.s < 300, r)

const pd = (await rpc('publier', { p_sujet: 'sport', p_texte: 'Écris-moi à kiki@gmail.com' }, D)).d; ok('filtre sur le mur', (await voit(E, pd, 'tout')).texte === 'Écris-moi à *****')
await rpc('repondre', { p_pensee: pd, p_texte: '6 55 50 12 34' }, E); ok('filtre sur les réponses', (await rpc('lire_pensee', { p_id: pd }, D)).d.reponses[0].texte === '*****')
const pe = (await rpc('publier', { p_sujet: 'sport', p_texte: 'Pensée de E' }, E)).d
await rpc('bloquer', { p_id: pd }, C)
ok('blocage : ni C ni D ne se voient', !await voit(C, pd, 'tout') && (await rpc('lire_pensee', { p_id: pd }, C)).d === null && !!await voit(E, pd, 'tout'))
r = await rpc('repondre', { p_pensee: pd, p_texte: 'x' }, C); ok('réponse impossible après un blocage', r.s >= 400, r)
ok('blocage : jamais associés', !await reunir(C, D))
r = (await rpc('mes_blocages', {}, C)).d; ok('C voit qui il a bloqué ; D n\'en sait rien', r.length === 1 && r[0].surnom === 'D' + n && (await rpc('mes_blocages', {}, D)).d.length === 0, r)
await rpc('debloquer', { p_id: r[0].id }, D); ok('D ne peut pas lever ce blocage', (await rpc('mes_blocages', {}, C)).d.length === 1)
await rpc('debloquer', { p_id: r[0].id }, C); ok('C débloque D', !!await voit(C, pd, 'tout'))
q = await reunir(E, M); await rpc('bloquer', { p_id: q }, E); ok('bloquer ferme la conversation', typeof q === 'string' && await lire(M, q) === null)

// Modération
await rpc('signaler', { p_id: pd, p_motif: 'danger' }, C)
const cas = async c => (await rpc('a_traiter', {}, M)).d.find(x => x.cible === c)
r = (await rpc('a_traiter', {}, M)).d; const dc = r.find(x => x.origine === 'conversation' && x.surnom === 'D' + n); ok('M voit les signalements, copie comprise, sans leur auteur', dc?.copie.includes('Personne signalée : appelle *****') && !JSON.stringify(r).includes(nouv.E.id) && !dc.copie.includes('E' + n), dc)
await rpc('traiter', { p_cible: dc.cible, p_surnom: dc.surnom, p_decision: 'classer' }, M); ok('classer : le dossier sort de la liste', !await cas(dc.cible))
r = await rpc('traiter', { p_cible: pd, p_surnom: 'D' + n, p_decision: 'avertir' }, M); ok('avertir : texte retiré', r.s < 300 && !await voit(E, pd, 'tout'), r)
r = (await req('/rest/v1/profils?select=a_avertir', { method: 'GET', jeton: D })).d; ok('D reçoit l\'avertissement', r[0].a_avertir, r)
await rpc('avertissement_lu', {}, D); ok('avertissement lu', !(await req('/rest/v1/profils?select=a_avertir', { method: 'GET', jeton: D })).d[0].a_avertir)
r = await rpc('traiter', { p_cible: pd, p_surnom: 'D' + n, p_decision: 'suspendre' }, M); ok('un dossier ne se traite qu\'une fois', r.s >= 400, r)
q = await reunir(A2, E); await rpc('signaler', { p_id: pe, p_motif: 'insultes' }, C); await rpc('traiter', { p_cible: pe, p_surnom: 'E' + n, p_decision: 'suspendre' }, M)
ok('suspendre : conversations fermées', typeof q === 'string' && await lire(A2, q) === null)
for (const [g, c] of [['mur', {}], ['chercher', {}], ['publier', { p_sujet: 'sport', p_texte: 'x' }], ['mes_conversations', {}]]) { r = await rpc(g, c, E); ok(`suspendu : ${g} refusé`, /suspendu/.test(r.d.message), r) }
r = (await rpc('suspendus', {}, M)).d; ok('M voit les comptes suspendus', r.some(x => x.surnom === 'E' + n), r)
await rpc('lever_suspension', { p_surnom: 'E' + n }, M); r = await rpc('mur', {}, E); ok('suspension levée', r.s === 200, r)
const pm = (await rpc('publier', { p_sujet: 'sport', p_texte: 'Texte de M' }, M)).d; await rpc('signaler', { p_id: pm, p_motif: 'insultes' }, C)
ok('M ne traite pas un signalement qui la vise', !await cas(pm) && (await rpc('traiter', { p_cible: pm, p_surnom: 'M' + n, p_decision: 'classer' }, M)).s >= 400)
r = await compte('suppression', { mot_de_passe: P }, { jeton: D }); ok('D supprime son compte malgré les signalements', r.d.ok, r)

// Suppression
r = await compte('suppression', { mot_de_passe: P }, {}); ok('suppression refusée à un visiteur', r.s === 401, r)
r = await compte('suppression', { mot_de_passe: 'mauvais-mot' }, { jeton: B }); ok('suppression refusée sans bon mot de passe', r.s === 403, r)
r = await compte('suppression', { mot_de_passe: P }, { jeton: B }); ok('B supprime son compte', r.d.ok, r)
r = await entrer('B' + n, P); ok('B ne peut plus se connecter', r.s === 400, r)
r = await req('/rest/v1/profils?select=surnom&surnom=eq.B' + n, { method: 'GET', cle: SEC }); ok('profil de B effacé', r.d.length === 0, r)
ok('la conversation permanente avec B est terminée pour A', await lire(A2, k) === null)
ok('pensées et réponses de B effacées', !await voit(A2, pb, 'tout') && await fil(A2) === null)
r = await req('/rest/v1/signalements?select=vise,copie&cible=eq.' + pb, { method: 'GET', cle: SEC }); ok('le signalement garde sa copie', r.d.length === 1 && r.d[0].vise === null, r)
r = await req('/rest/v1/profils?select=surnom', { method: 'GET', jeton: A2 }); ok('A toujours présent', r.d.length === 1, r)
console.log(ko ? `\n${ko} échec(s)` : '\nTout est conforme.'); process.exit(ko ? 1 : 0)
