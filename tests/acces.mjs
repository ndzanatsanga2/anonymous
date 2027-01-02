// Tests d'accès avec plusieurs comptes, sur une base LOCALE :
//   DATABASE_URL=postgres://... npm run migrer && npm run local    puis, ailleurs :    npm test
import { createHmac } from 'node:crypto'
import pg from 'pg'
const U = 'http://localhost:' + (process.env.PORT || 3000)
if (!/@?(127\.0\.0\.1|localhost)/.test(process.env.DATABASE_URL)) throw Error('Tests réservés à la base locale.')
const base = new pg.Client({ connectionString: process.env.DATABASE_URL }); await base.connect()
const sql = async (q, ...v) => (await base.query(q, v)).rows
let ko = 0
const ok = (nom, v, vu = '') => { if (!v) ko++; console.log(v ? 'ok   ' : 'ÉCHEC', nom, v ? '' : JSON.stringify(vu)) }
// Un « jeton » est ici le cookie de session.
const rpc = async (f, a = {}, jeton, ip = '10.0.0.1', sup = {}) => {
  const r = await fetch(U + '/api', { method: 'POST', body: JSON.stringify({ f, a }), headers: { 'Content-Type': 'application/json', 'x-test-ip': ip, ...(jeton && { cookie: jeton }), ...sup } })
  const d = await r.json(); return { s: r.status, d: r.ok ? d.d : { message: d.erreur }, brut: r.headers.get('set-cookie'), jeton: r.headers.get('set-cookie')?.split(';')[0] }
}
// Les tests signent leurs propres surnoms, comme le serveur signe les siens.
const signer = s => createHmac('sha256', process.env.DATABASE_URL).update('surnom ' + s).digest('base64url')
const compte = (action, corps, { ip, jeton } = {}) => rpc(action, action === 'inscription' ? { preuve: signer(corps.surnom), ...corps } : corps, jeton, ip)
const entrer = (s, p) => rpc('connexion', { surnom: s, mot_de_passe: p }, undefined, 'c' + Math.random())
// Ce que peut faire le rôle de l'application, sans passer par les fonctions prévues.
const direct = async q => { await base.query('begin; set local role appli'); try { await base.query(q); return false } catch (e) { return e.code === '42501' } finally { await base.query('rollback') } }
const n = String.fromCharCode(...[...crypto.getRandomValues(new Uint8Array(6))].map(x => 97 + x % 26)), ip = i => `${n}-${i}`, P = 'motdepasse-test'
let r

// Inscription
r = await compte('inscription', { surnom: 'A' + n, mot_de_passe: P }, { ip: ip(1) }); ok('refus sans confirmation d\'âge', r.s === 400, r)
r = await compte('inscription', { surnom: 'A' + n, mot_de_passe: 'court', majeur: true }, { ip: ip(1) }); ok('refus d\'un mot de passe court', r.s === 400, r)
{ const t = (await rpc('proposer_surnoms', {}, undefined, ip(3))).d; ok('surnoms proposés', t.length > 5 && t.every(x => /^[A-Z][a-z]+_[a-z]+\d*$/.test(x.surnom) && x.surnom.length <= 20), t)
  for (const [s, p] of [['Kevin_' + n, undefined], ['Kevin_' + n, t[0].preuve], [t[0].surnom + '7', t[0].preuve], [t[0].surnom.toLowerCase(), t[0].preuve]]) { r = await compte('inscription', { surnom: s, preuve: p, mot_de_passe: P, majeur: true }, { ip: ip(3) }); ok('surnom non donné par l\'application refusé : ' + s, r.s === 400 && /donne le surnom/.test(r.d.message), r) }
  r = await compte('inscription', { ...t[0], mot_de_passe: P, majeur: true }, { ip: ip(3) }); ok('surnom proposé accepté', r.s === 200, r)
  r = await compte('inscription', { ...t[0], mot_de_passe: P, majeur: true }, { ip: ip(3) }); ok('le même ne sert pas deux fois', r.s === 409, r); await sql('delete from profils where surnom = $1', t[0].surnom) }
const a = await compte('inscription', { surnom: 'É_' + n, mot_de_passe: P, majeur: true }, { ip: ip(1) }); ok('compte A créé avec un code', /^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$/.test(a.d.code), a)
r = await compte('inscription', { surnom: 'é_' + n.toUpperCase(), mot_de_passe: P, majeur: true }, { ip: ip(2) }); ok('surnom unique malgré la casse', r.s === 409, r)
const b = await compte('inscription', { surnom: 'B' + n, mot_de_passe: P, majeur: true }, { ip: ip(1) }); ok('compte B créé', !!b.d.code, b)
await compte('inscription', { surnom: 'C' + n, mot_de_passe: P, majeur: true }, { ip: ip(1) })
await sql("update limites set n = 49 where action = 'inscription' and cle <> 'tous' and n = 3")
r = await compte('inscription', { surnom: 'Y' + n, mot_de_passe: P, majeur: true }, { ip: ip(1) }); ok('50e inscription du jour acceptée', r.s === 200, r)
r = await compte('inscription', { surnom: 'Z' + n, mot_de_passe: P, majeur: true }, { ip: ip(1) }); ok('51e inscription du jour refusée', r.s === 429, r)
ok('cookie illisible par le code et limité au site', /HttpOnly; Secure; SameSite=Strict/.test(a.brut), a.brut)
r = await rpc('moi', {}, a.jeton, '1', { 'sec-fetch-site': 'cross-site' }); ok('demande venue d\'un autre site refusée', r.s === 403, r)
r = (await sql('select * from identifiants i join profils p using (id) where p.surnom = $1', 'É_' + n))[0]; ok('ni mot de passe ni code en clair dans la base', !JSON.stringify(r).includes(P) && !JSON.stringify(r).includes(a.d.code), r)
r = await sql("select cle from limites where cle like '%' || $1 || '%'", n); ok('adresse IP jamais en clair', r.length === 0, r)

// Accès
const ja = await entrer('É_' + n, P), jb = await entrer('B' + n, P), A = ja.jeton, B = jb.jeton
const idDe = async x => (await sql('select id from profils where surnom = $1', x + n))[0].id, ida = await idDe('É_'), idb = await idDe('B')
ok('A et B se connectent', A && B, ja)
r = await entrer('B' + n, 'mauvais-mot'); ok('mauvais mot de passe refusé', r.s === 403 && !r.jeton, r)
r = await entrer('Inconnu' + n, P); ok('surnom inconnu : même réponse', r.s === 403 && r.d.message === 'Surnom ou mot de passe incorrect.', r)
r = await rpc('moi', {}, B); ok('B lit son profil, sans identifiant', r.d.surnom === 'B' + n && !JSON.stringify(r.d).includes(idb), r)
ok('nouveau compte : conditions déjà acceptées', r.d.a_accepter === false, r)
await sql('update profils set conditions_le = null where id = $1', idb); r = await rpc('moi', {}, B); ok('ancien compte : doit accepter', r.d.a_accepter === true, r)
await rpc('accepter_conditions', {}, A); r = await rpc('moi', {}, B); ok('A n\'accepte pas à la place de B', r.d.a_accepter === true, r)
await rpc('accepter_conditions', {}, B); r = await rpc('moi', {}, B); ok('B accepte', r.d.a_accepter === false, r)
for (const j of [undefined, '__Host-session=faux', '__Host-session=' + idb]) { r = await rpc('moi', {}, j); ok('session absente ou fausse refusée', r.s === 401, r) }
const TABLES = (await sql("select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'"))
for (const { relname: t, relrowsecurity: rls } of TABLES) { ok(`table ${t} : lecture et écriture directes refusées`, await direct(`select * from public.${t}`) && await direct(`delete from public.${t}`)); if (t !== 'migrations') ok(`table ${t} : RLS active`, rls) }
const OUVERTES = 'a_traiter,accepter_conditions,arreter_recherche,aujourdhui,autoriser_traduction,avertissement_lu,avis_lus,bloquer,chercher,choisir_sujets,compteurs,conversations_finies,debloquer,decider,ecrire,lever_suspension,lire_conversation,lire_pensee,masquer,mes_avis,mes_blocages,mes_chiffres,mes_conversations,modifier,moi,moi_aussi,mur,nouveautes,publier,quitter,repondre,salons,signaler,suivante,supprimer,suspendus,traiter,voter'
r = (await sql("select distinct proname from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('appli', oid, 'execute') order by 1")).map(x => x.proname).join(); ok('seules les fonctions prévues sont ouvertes', r === OUVERTES, r)
for (const g of ['limiter', 'creer_compte', 'menage', 'constructor', 'pg_sleep', 'a_prevenir', 'nom', 'nommer', 'resultat', 'visible', 'cache', 'sujets_connus', 'ia_contexte', 'ia_repondre', 'masquer_noms', 'genre_nom', 'reponse_directe', 'masquer_contacts', 'masquer_anglais', 'a_traduire', 'garder_traduction', 'reponses_recues', 'mur; drop table x']) { r = await rpc(g, {}, B); ok(`fonction ${g} inaccessible`, r.s === 404, r) }
// Notifications
const app = (h, x = {}) => ({ adresse: h, p256dh: 'B'.repeat(87), auth: 'a'.repeat(22), ...x }), F = 'https://fcm.googleapis.com/fcm/send/' + n
r = await rpc('abonner', app(F)); ok('abonnement sans compte refusé', r.s === 401, r)
for (const h of ['http://fcm.googleapis.com/x', 'https://169.254.169.254/x', 'https://fcm.googleapis.com.pirate.fr/x', 'https://localhost/x', 'https://x@fcm.googleapis.com@localhost/', 'https://fcm.googleapis.com:8080/x']) { r = await rpc('abonner', app(h), B); ok('adresse étrangère refusée ' + h, r.s === 400, r) }
r = await rpc('abonner', app(F, { auth: '?' }), B); ok('clé invalide refusée', r.s === 400, r)
r = await rpc('abonner', app(F), B); ok('B abonne son appareil', r.s === 200, r)
await rpc('desabonner', { adresse: F }, A); ok('A ne peut pas retirer l\'appareil de B', (await sql('select 1 from appareils where adresse = $1', F)).length === 1)
for (let i = 0; i < 6; i++) await rpc('abonner', app(F + i), B); ok('cinq appareils au plus', (await sql('select 1 from appareils where membre = $1', idb)).length === 5)
r = await entrer('B' + n, P); await rpc('abonner', app(F + 'x'), r.jeton); await rpc('deconnexion', {}, r.jeton); ok('se déconnecter arrête les notifications', (await sql('select 1 from appareils where adresse = $1', F + 'x')).length === 0)
await sql('delete from appareils where membre = $1', idb)

r = await rpc('mur', { 'p_sujet) x; --': 'tout', p_sujet: "'; drop table pensees; --" }, B); ok('injection sans effet', r.s === 200 && r.d.length === 0, r)

// Sujets
r = await rpc('choisir_sujets', { p_sujets: ['sport', 'humour', 'sport'] }, B); ok('B choisit ses sujets', r.s < 300, r)
r = await rpc('moi', {}, B); ok('sujets enregistrés sans doublon', r.d.sujets.length === 2, r)
r = await rpc('moi', {}, A); ok('sujets de A inchangés', r.d.sujets.length === 0, r)
for (const s of [[], ['inconnu']]) { r = await rpc('choisir_sujets', { p_sujets: s }, B); ok('sujets refusés : ' + JSON.stringify(s), r.s >= 400, r) }
{ const { readFileSync } = await import('node:fs'), R = new URL('../public/', import.meta.url), bloc = readFileSync(new URL('app.js', R), 'utf8').match(/const SUJETS = \{([^}]*)\}/)[1], l = [...bloc.matchAll(/(\w+): '/g)].map(m => m[1])
  const [{ s }] = await sql('select sujets_connus() as s'); ok('mêmes sujets dans la base et dans l\'application', l.join() === s.join() && l.length === 28, { l, s })
  r = await rpc('choisir_sujets', { p_sujets: l }, B); ok('tous les sujets acceptés', r.s < 300, r); await rpc('choisir_sujets', { p_sujets: ['sport', 'humour'] }, B) }
r = await rpc('choisir_sujets', { p_sujets: ['sport'] }); ok('sujets refusés à un visiteur', r.s >= 400, r)

// Code de secours
r = await compte('recuperation', { surnom: 'B' + n, code: a.d.code, mot_de_passe: P + 2 }, { ip: ip(3) }); ok('code de A refusé pour B', r.s === 403, r)
const c = await compte('recuperation', { surnom: 'É_' + n, code: a.d.code.toLowerCase().replaceAll('-', ' '), mot_de_passe: P + 2 }, { ip: ip(3) }); ok('A récupère son compte', !!c.d.code, c)
r = await compte('recuperation', { surnom: 'É_' + n, code: a.d.code, mot_de_passe: P + 3 }, { ip: ip(3) }); ok('ancien code inutilisable', r.s === 403, r)
r = await entrer('É_' + n, P); ok('ancien mot de passe refusé', r.s === 403, r)
r = await rpc('moi', {}, A); ok('anciennes sessions fermées aussitôt', r.s === 401, r)
const A2 = (await entrer('É_' + n, P + 2)).jeton
r = await compte('nouveau_code', { mot_de_passe: 'mauvais-mot' }, { jeton: A2 }); ok('nouveau code refusé sans bon mot de passe', r.s === 403, r)
r = await compte('nouveau_code', { mot_de_passe: P + 2 }, { jeton: A2 }); ok('nouveau code créé', r.d.code && r.d.code !== c.d.code, r)
for (let i = 0; i < 10; i++) r = await compte('recuperation', { surnom: 'B' + n, code: 'FAUX' + i, mot_de_passe: P }, { ip: ip(4) })
ok('10 codes faux : encore un refus simple', r.s === 403, r)
r = await compte('recuperation', { surnom: 'B' + n, code: b.d.code, mot_de_passe: P }, { ip: ip(4) }); ok('11e essai bloqué', r.s === 429, r)

// Mur. A2, B et C sont trois comptes différents.
const C = (await entrer('C' + n, P)).jeton
r = await rpc('publier', { p_sujet: 'sport', p_texte: ' <b>Pensée</b>\u200b de B ' + n }, B); const pb = r.d; ok('B publie', r.s === 200, r)
r = await rpc('mur', {}); ok('mur fermé aux visiteurs', r.s >= 400, r)
r = await rpc('publier', { p_sujet: 'sport', p_texte: 'x' }); ok('publication fermée aux visiteurs', r.s >= 400, r)
for (const [s, t] of [['sport', '  \u200b '], ['sport', 'x'.repeat(281)], ['inconnu', 'texte']]) { r = await rpc('publier', { p_sujet: s, p_texte: t }, B); ok(`publication refusée : ${s}, ${t.length} caractères`, r.s >= 400, r) }
await rpc('choisir_sujets', { p_sujets: ['sport'] }, A2); await rpc('choisir_sujets', { p_sujets: ['musique'] }, C)
const voit = async (j, id, s = null) => (await rpc('mur', { p_sujet: s }, j)).d.find(t => t.id === id)
r = await voit(A2, pb); ok('A lit la pensée, texte nettoyé', r?.texte === '<b>Pensée</b> de B ' + n && r.a_moi === false, r)
ok('ni compteur ni identifiant de compte dans le mur', Object.keys(r).sort().join() === 'a_moi,cree_le,genre,id,options,resultat,sujet,surnom,texte,vote' && !JSON.stringify(r).includes(idb), r)
ok('C (musique) ne la voit pas dans ses sujets', !await voit(C, pb)); ok('C la voit dans « tout »', await voit(C, pb, 'tout')); ok('B voit la sienne comme à lui', (await voit(B, pb))?.a_moi)
{ const [{ id }] = await sql("insert into pensees (auteur, sujet, texte) values ($1, 'sexe', 'intime') returning id", idb)
  ok('« Sexe » absent de « tout » sans l\'avoir choisi', !await voit(C, id, 'tout') && !await voit(C, id)); ok('visible par le filtre « Sexe » et par son auteur', await voit(C, id, 'sexe') && await voit(B, id, 'tout'))
  await rpc('choisir_sujets', { p_sujets: ['sexe'] }, C); ok('visible dans « tout » une fois choisi', await voit(C, id, 'tout') && await voit(C, id) && await voit(C, pb, 'tout'))
  await rpc('choisir_sujets', { p_sujets: ['musique'] }, C); ok('de nouveau absent une fois retiré', !await voit(C, id, 'tout')); await sql('delete from pensees where id = $1', id) }
r = await rpc('repondre', { p_pensee: pb, p_texte: 'Réponse de A' }, A2); ok('A répond', r.s < 300, r)
await rpc('repondre', { p_pensee: pb, p_texte: 'Réponse de C' }, C)
const fil = async j => (await rpc('lire_pensee', { p_id: pb }, j)).d
let f = await fil(B); ok('B lit les deux réponses dans l\'ordre', f.reponses.map(x => x.texte).join() === 'Réponse de A,Réponse de C', f)
ok('ni compteur ni identifiant dans la pensée', Object.keys(f).sort().join() === 'a_moi,cree_le,echo,echos,genre,id,options,reponses,resultat,sujet,surnom,texte,verrou,vote' && Object.keys(f.reponses[0]).sort().join() === 'a_moi,auteur,ia,id,modifie,parent,surnom,texte', f)
const [rA, rC] = f.reponses.map(x => x.id)
r = await rpc('supprimer', { p_id: pb }, C); ok('C ne supprime pas la pensée de B', r.s >= 400, r)
r = await rpc('supprimer', { p_id: rA }, C); ok('C ne supprime pas la réponse de A', r.s >= 400, r)
await rpc('masquer', { p_id: rC }, B); ok('B masque la réponse de C, pour lui seul', (await fil(B)).reponses.length === 1 && (await fil(A2)).reponses.length === 2)
await rpc('masquer', { p_id: rC, p_actif: false }, B); ok('B annule le masquage', (await fil(B)).reponses.length === 2)
r = await rpc('signaler', { p_id: pb, p_motif: 'insultes' }, B); ok('B ne signale pas son propre texte', r.s >= 400, r)
r = await rpc('signaler', { p_id: pb, p_motif: 'autre' }, C); ok('motif inconnu refusé', r.s >= 400, r)
await rpc('signaler', { p_id: pb, p_motif: 'insultes' }, C); r = await rpc('signaler', { p_id: pb, p_motif: 'danger' }, C); ok('C signale deux fois sans erreur', r.s < 300, r)
r = await sql('select copie from signalements where cible = $1', pb); ok('un seul signalement, avec copie', r.length === 1 && r[0].copie.includes(n), r)
ok('texte signalé masqué pour C seulement', !await voit(C, pb, 'tout') && await fil(C) === null && await voit(A2, pb))
r = await rpc('supprimer', { p_id: rA }, A2); ok('A supprime sa réponse', r.s < 300 && (await fil(B)).reponses.length === 1, r)
await rpc('publier', { p_sujet: 'sport', p_texte: 'deux' }, B); await rpc('publier', { p_sujet: 'sport', p_texte: 'trois' }, B)
r = await rpc('publier', { p_sujet: 'sport', p_texte: 'quatre' }, B); ok('4e pensée du jour refusée', r.s >= 400 && /demain/.test(r.d.message), r)
r = await Promise.all(Array.from({ length: 12 }, () => rpc('repondre', { p_pensee: pb, p_texte: 'rafale' }, A2))); ok('rafale de réponses freinée', r.filter(x => x.s < 300).length <= 10 && r.some(x => /Doucement/.test(x.d?.message)), r.map(x => x.s))

// Conversation aléatoire. On vide l'attente et on avance l'horloge directement dans la base locale.
const vide = () => sql('delete from attente'), finir = (id, s) => sql("update conversations set fin = now() + $2 * interval '1 second' where id = $1", id, s)
await vide()
const lire = async (j, id) => (await rpc('lire_conversation', { p_id: id }, j)).d
r = await rpc('chercher', {}); ok('recherche fermée aux visiteurs', r.s >= 400, r)
r = await rpc('chercher', {}, A2); ok('A seul : attend', r.s === 200 && r.d === null, r)
r = await rpc('chercher', {}, A2); ok('A n\'est pas associé à lui-même', r.d === null, r)
const k = (await rpc('chercher', {}, B)).d; ok('B est associé', typeof k === 'string', k)
r = await rpc('chercher', {}, A2); ok('A retrouve la même conversation', r.d === k, r)
let v = await lire(A2, k); ok('5 minutes, fixées par le serveur', v.etape === 0 && Math.abs(new Date(v.fin) - new Date(v.maintenant) - 3e5) < 5e3, v)
ok('aucun identifiant de compte', !JSON.stringify(v).includes(idb) && !JSON.stringify(v).includes(ida), v)
ok('C ne lit pas la conversation', await lire(C, k) === null)
for (const [g, c] of [['ecrire', { p_id: k, p_texte: 'x' }], ['quitter', { p_id: k }], ['decider', { p_id: k, p_oui: true }]]) { r = await rpc(g, c, C); ok(`C ne peut pas ${g}`, r.s >= 400, r) }
await rpc('ecrire', { p_id: k, p_texte: 'Bonjour de A' }, A2)
r = (await rpc('mes_conversations', {}, B)).d; ok('B voit « nouveau », sans nombre', r[0].nouveau === true && r[0].id === k, r)
await rpc('ecrire', { p_id: k, p_texte: 'Bonjour de B' }, B)
v = await lire(B, k); ok('messages dans l\'ordre, bien attribués', v.messages.map(m => m.moi + m.texte).join() === 'falseBonjour de A,trueBonjour de B', v)
ok('C n\'a aucune conversation', (await rpc('mes_conversations', {}, C)).d.length === 0)
r = await rpc('decider', { p_id: k, p_oui: true }, A2); ok('accord refusé trop tôt', r.s >= 400, r)
for (const [et, avance] of [[0, 50], [1, 500], [2, 7000]]) {
  await finir(k, avance)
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
await finir(k2, 30); await rpc('decider', { p_id: k2, p_oui: true }, C)
await finir(k2, -1)
ok('temps écoulé sans accord : disparue pour les deux', await lire(B, k2) === null && await lire(C, k2) === null && (await rpc('mes_conversations', {}, C)).d.length === 0)
r = await rpc('ecrire', { p_id: k2, p_texte: 'trop tard' }, C); ok('message refusé après la fin', /terminée/.test(r.d.message), r)
r = await rpc('decider', { p_id: k2, p_oui: true }, B); ok('accord refusé après la fin', /terminée/.test(r.d.message), r)
await sql('select menage()'); r = await sql('select texte from messages where conversation = $1', k2); ok('messages gardés moins de 24 heures', r.length === 1, r)
await sql("update conversations set finie_le = now() - interval '25 hours' where id = $1", k2); r = await rpc('signaler', { p_id: k2, p_motif: 'argent' }, C); ok('plus de signalement après 24 heures', r.s >= 400, r); await sql('select menage()')
r = await sql('select texte from messages where conversation = $1', k2); ok('messages effacés après 24 heures', r.length === 0, r)
await vide(); await rpc('chercher', {}, A2)
await sql("update attente set vu_le = now() - interval '30 seconds'"); r = await rpc('chercher', {}, C); ok('une personne partie n\'est plus proposée', r.d === null, r)
r = await Promise.all([A2, C, A2, C, A2, C].map(j => rpc('chercher', {}, j))); const ks = [...new Set(r.map(x => x.d).filter(Boolean))]; ok('recherches simultanées : une seule conversation', ks.length === 1, r)
r = await Promise.all(Array.from({ length: 45 }, () => rpc('ecrire', { p_id: ks[0], p_texte: 'rafale' }, C))); ok('rafale de messages freinée', r.filter(x => x.s < 300).length <= 40 && r.some(x => /Doucement/.test(x.d?.message)), r.map(x => x.s).join())
await rpc('quitter', { p_id: ks[0] }, A2); ok('A quitte : disparue pour les deux', await lire(A2, ks[0]) === null && await lire(C, ks[0]) === null)

// Filtre
const filtre = async t => (await sql('select masquer_infos($1) as t', t))[0].t
for (const t of ['appelle 655501234', '6 55 50 12 34', '6.55.50.12.34', '+237 655-50-12-34', '6 5 5 5 0 1 2 3 4', '6️⃣5️⃣5️⃣5️⃣0️⃣1️⃣2️⃣3️⃣4️⃣', '６５５５０１２３４', '655 5O 12 34', 'six cinq cinq cinq zéro un deux trois quatre', 'six cent cinquante cinq cinquante douze trente quatre',
  'kiki@gmail.com', 'kiki @ gmail . com', 'kiki arobase gmail point com', 'kiki(at)gmail.com', '@kiki237', 'https://exemple.com/x', 'www.exemple.cm', 'exemple . com', 'wa.me/237655501234', 'mon site exemple point com',
  'insta : kiki', 'mon insta c\'est kiki', 'sur snap kiki_237', 'ajoute-moi sur Telegram kiki', 'i n s t a k i k i', 'k.i.k.i.2.3.7', '12 rue de la Joie', 'rue Joffre', 'quartier Bastos', 'BP 1234']) { r = await filtre(t); ok('masqué : ' + t, String(r).includes('*****') && !/kiki|234|Bastos|Joffre|exemple/i.test(r), r) }
for (const t of ['ça coûte 10 000 000 FCFA', 'entre 2024 et 2025', '2024-2025', 'le 30/12/2026', 'je vis à Douala', 'TikTok est nul', 'il y a un an', 'j\'ai 25 ans', 'on a gagné 3-2, puis 4-1', 'un, deux, trois, partez', 'dans la rue des gens dansent', 'Facebook a changé nos vies', 'attends… c\'est ½', 'à 20h30 ou 21h15', '100 % d\'accord']) { r = await filtre(t); ok('laissé : ' + t, r === t, r) }

// Noms et adresses : « strict » compte comme un essai, le reste est seulement masqué.
const noms = async t => (await sql('select masquer_infos($1) as i, masquer_noms(masquer_infos($1)) as n', t))[0]
// Filtre en anglais : une vérification par phrase.
for (const [masque, phrases] of [[true, ['My name is Brandon', 'my name\'s brandon', 'my real name is Tabe', 'People call me Zino', 'call me kevin', 'I\'m James', 'I\'m Mercy', 'I am Joy', 'Hello Peter how are you', 'Emily Smith cheated on me', 'My boss Andrew is mean', 'I met Chinedu yesterday', 'add me on snap', 'my insta is zino_237', 'text me on whatsapp', 'follow me on tiktok zino', 'zino at gmail dot com', 'six seven seven one two three four five six', 'call me on 677123456', 'I live at 12 Church Street', 'i live at 12 church street', '12 Molyko Street', 'P.O. Box 234', 'I live behind the central market', 'My house is opposite the bakery', 'my address is Mile 16 next to Total', 'I stay in Molyko', 'I\'m in Nkwen', 'my neighbourhood is Bonduma', 'meet me at Malingo Junction', 'room number 14', 'I live in Bonapriso', 'molyko and you?', 'Mon frère Guy est parti', 'Christian m\'a quitté', 'Je m\'appelle Kevin', 'I\'m in love with Brandon', 'Jessica from my office is pregnant', 'My husband Peter cheated on me with Susan', 'Sharon and Emily are fake friends', 'my names Tabe Collins', 'the name\'s James', 'My full name is Ngwa Brandon Fru', 'You can call me Zed', 'hi im kevin', 'I\'m Blessing and you?', 'hit me up on ig: zed.kid', 'My IG is zedkid', 'i\'m on snap as zedkid', 'dm me on insta', 'my telegram is @zed', 'my number is 6 77 12 34 56', 'plus two three seven six seven seven one two three four five six', 'double six seven one two three four five', 'I live near the Total station at Molyko', 'Come to Great Soppo', 'I\'m from Nkwen', 'i stay at mile 17', 'My area is Bomaka', '45 Broad Street, Lagos', 'we live opposite the police station', 'my home address is behind Santa Lucia', 'flat no 12', 'I lodge at Clerks Quarters', 'b r a n d o n', 'Thanks Andrew', 'Uncle Walter touched my sister', 'Mon voisin Brandon crie', 'my email is zed at yahoo dot com']],
  [false, ['This guy is crazy, to be frank', 'I\'m a Christian and I love christian music', 'My name is not important here', 'My name is hard to pronounce', 'John 3:16 changed my life', 'I hope you have faith, joy and peace', 'Hope is all I have. Mercy is rare.', 'Will you mark my words?', 'The bill was too high', 'I live close to my parents', 'I live in Buea', 'I work at Yahoo', 'Two way street, 3 different street foods', 'I have 2 kids and 3 cats at home', 'My area is dangerous at night', 'Call me crazy but I love rain', 'I\'m happy and I\'m tired', 'He found me boring on facebook', 'I saved 1 000 000 FCFA in 2026', 'My insta is private', 'One day at a time', 'Thank God it\'s Friday', 'I\'m French and I\'m Cameroonian', 'my husband is the only one I call', 'This is Love', 'may God bless you', 'Ce guy est trop fort', 'Ben oui c\'est vrai', 'un petit mot de joie', 'Rose et bleu', 'Mercy, quel film', 'I told my ex I loved her and she said thank you', 'Nobody knows I cry at night', 'My dad never said he was proud of me', 'I haven\'t slept in three days', 'Would you forgive someone who cheated once?', 'I make more money than my husband and he hates it', 'Honestly I think school taught me nothing useful', 'She is the one. No, two. Maybe three.', 'I will be home at 7 and we eat at 8', 'We stay together for the kids', 'I stay in bed all day', 'I come from a poor family', 'I live with my mum and my two brothers', 'Living alone is hard', 'I was born in Cameroon', 'Messi or Ronaldo?', 'Chelsea lost again, what a joke', 'May will be better than April', 'God is good, have faith', 'Peace and love everyone', 'I need some space and peace', 'Promise me you will stay', 'I hate my job. My boss is always angry.', 'He called me crazy', 'They call me lazy', 'The name is funny', 'My name is in the book', 'I\'m on Instagram all day', 'Facebook is for old people', 'I met him on Facebook', 'my snap is dead', 'I deleted tiktok and it changed my life', '5 years of marriage and nothing', 'I spent 50 000 FCFA on a wig', 'from 2019 to 2024', 'I\'m in love with my best friend', 'I am from a small town', 'Meet me halfway', 'The market is closed', 'I live near my in-laws', 'The street was empty at 2 am', 'Ruby is a programming language', 'Will you still love me?', 'Carol singing is beautiful', 'Austin Powers', 'Praise the Lord', 'Happy New Year 2027 everyone', 'Read Matthew 5:4 tonight', 'I am a Christian but I doubt', 'What a nice guy', 'Guys, listen', 'Let me be frank', 'I was in front of the mirror', 'our address to the nation', 'I don\'t want to die alone', 'Sam suffit', 'Je t\'aime mon amour', 'Un bon plan pour ce soir ?', 'Le mark allemand', 'Il a un bob sur la tête', 'Je suis en paix, joie et bonheur', 'Ben voyons', 'I slept 2 hours, one meeting, two calls and three emails', 'It took one two three tries', 'my house is small', 'I love you from here to the moon', 'Is it ok to read my partner\'s messages?', 'Hell is other people']]]) for (const t of phrases) { r = await noms(t); ok((masque ? 'masqué : ' : 'laissé : ') + t, (r.n !== t) === masque, r) }
for (const [q, rep, v] of [['what\'s your name?', 'Brandon', true], ['whats ur name', 'its zed', true], ['which quarter exactly?', 'Molyko side', true], ['what\'s your name?', 'I dont say', false], ['what\'s your name?', 'why?', false]]) ok(`« ${q} » « ${rep} » : ${v}`, (await sql('select reponse_directe($1, $2) as v', q, rep))[0].v === v)
for (const t of ['je m\'appelle Zorglub', 'jmappelle zorglub', 'mon nom est Zorglub', 'mon prénom c\'est zorglub', 'j\'habite derrière la pharmacie Zorglub', 'mon adresse c\'est zorglub, porte 2', 'mon quartier c\'est Zorglub', 'Carrefour Zorglub']) { r = await noms(t); ok('strict : ' + t, r.i.includes('*****') && !/zorglub/i.test(r.n), r) }
for (const t of ['Kevin', 'moi c\'est Zorglub', 'c\'est kevin et toi ?', 'mon voisin Kévin Zorglub', 'P a u l', 'Moi c\'est Pierre', 'Mbarga', 'je suis à Akwa', 'Biyem-Assi']) { r = await noms(t); ok('nom masqué : ' + t, r.i === t && r.n.includes('*****') && !/zorglub|kevin|kévin|pierre|mbarga|akwa|assi/i.test(r.n), r) }
for (const t of ['je ne donne jamais mon nom', 'mon nom c\'est secret', 'mon adresse est privée', 'moi c\'est le foot', 'une rose, une pierre et un jean', 'une soirée parfaite en janvier, au max', 'je te félicite', 'la Saint-Valentin', 'Jean 3 verset 16', 'le prophète Mohamed', 'Biya a parlé', 'j\'habite à Douala', 'je reste derrière toi', 'maman m\'appelle toujours', 'Bonjour, ça va ?']) { r = await noms(t); ok('laissé : ' + t, r.n === t, r) }

// Protection : D, E et la modératrice M
const nouv = {}; for (const [x, i] of [['D', 5], ['E', 6], ['M', 7]]) { await compte('inscription', { surnom: x + n, mot_de_passe: P, majeur: true }, { ip: ip(i) }); const j = await entrer(x + n, P); nouv[x] = { j: j.jeton, id: await idDe(x) } }
const D = nouv.D.j, E = nouv.E.j, M = nouv.M.j
await sql("update profils set role = 'moderateur' where id = $1", nouv.M.id)
const reunir = async (x, y) => { await vide(); await rpc('chercher', {}, x); return (await rpc('chercher', {}, y)).d }
const dernier = async (j, id) => (await lire(j, id))?.messages.at(-1)?.texte
for (const [g, c] of [['a_traiter', {}], ['traiter', { p_cible: ida, p_surnom: 'x', p_decision: 'suspendre' }], ['suspendus', {}], ['compteurs', {}], ['lever_suspension', { p_surnom: 'x' }]]) { r = await rpc(g, c, D); ok(`${g} réservé à la modération`, /Réservé/.test(r.d.message), r) }

let q = await reunir(D, E)
r = await rpc('ecrire', { p_id: q, p_texte: 'appelle 655 50 12 34' }, D); ok('1er essai masqué', r.d === 'masque' && await dernier(E, q) === 'appelle *****', r)
for (const t of ['655', '50']) await rpc('ecrire', { p_id: q, p_texte: t }, D)
r = await rpc('ecrire', { p_id: q, p_texte: '1234' }, D); v = await lire(E, q); ok('numéro coupé en messages : tout est masqué, dernier avertissement', r.d === 'dernier' && !/655|50|1234/.test(v.messages.map(m => m.texte).join()), v)
r = await rpc('ecrire', { p_id: q, p_texte: 'kiki@gmail.com' }, E); ok('les essais de E sont comptés à part', r.d === 'masque', r)
r = await rpc('ecrire', { p_id: q, p_texte: 'kiki@gmail.com' }, D); ok('3e essai : conversation fermée pour les deux', r.d === 'fermee' && await lire(E, q) === null && await lire(D, q) === null, r)
r = (await rpc('conversations_finies', {}, E)).d; ok('E peut encore la signaler', r.some(x => x.id === q), r)
r = await rpc('signaler', { p_id: q, p_motif: 'contacts' }, C); ok('C ne signale pas une conversation des autres', r.s >= 400, r)
r = await rpc('signaler', { p_id: q, p_motif: 'contacts' }, E); ok('E signale la conversation terminée', r.s < 300, r)

{ const [G, H] = await Promise.all([['G', 10], ['H', 11]].map(async ([x, i]) => { await compte('inscription', { surnom: x + n, mot_de_passe: P, majeur: true }, { ip: ip(i) }); return (await entrer(x + n, P)).jeton }))
  const a = (await reunir(G, H)), dire = async (t, j) => (await rpc('ecrire', { p_id: a, p_texte: t }, j)).d
  await dire('tu t\'appelles comment ?', G); r = await dire('zorglub', H); ok('réponse à « tu t\'appelles comment ? » masquée', r === 'nom' && await dernier(G, a) === '*****', r)
  for (let i = 0; i < 3; i++) r = await dire('mon ami Kevin est là', H); ok('citer un nom ne ferme pas la conversation', r === 'nom' && await dernier(G, a) === 'mon ami ***** est là', r)
  r = [await dire('je m\'appelle', H), await dire('Zorglub', H)]; ok('nom coupé en deux messages', r[1] !== 'ok' && await dernier(G, a) === '*****', r)
  await dire('je m\'appelle zorglub', G); await dire('mon nom est zorglub', G); r = await dire('mon prénom c\'est zorglub', G); ok('trois présentations : conversation fermée', r === 'fermee', r) }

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
r = (await rpc('moi', {}, D)).d; ok('D reçoit l\'avertissement', r.a_avertir, r)
await rpc('avertissement_lu', {}, D); ok('avertissement lu', !(await rpc('moi', {}, D)).d.a_avertir)
r = await rpc('traiter', { p_cible: pd, p_surnom: 'D' + n, p_decision: 'suspendre' }, M); ok('un dossier ne se traite qu\'une fois', r.s >= 400, r)
q = await reunir(A2, E); await rpc('signaler', { p_id: pe, p_motif: 'insultes' }, C); await rpc('traiter', { p_cible: pe, p_surnom: 'E' + n, p_decision: 'suspendre' }, M)
ok('suspendre : conversations fermées', typeof q === 'string' && await lire(A2, q) === null)
for (const [g, c] of [['mur', {}], ['chercher', {}], ['publier', { p_sujet: 'sport', p_texte: 'x' }], ['mes_conversations', {}]]) { r = await rpc(g, c, E); ok(`suspendu : ${g} refusé`, /suspendu/.test(r.d.message), r) }
{ const lire = async () => (await rpc('compteurs', {}, M)).d; await rpc('moi', {}, C); const x = await lire(), idc = await idDe('C')
  ok('compteurs : des nombres, sans aucun surnom', Object.keys(x).sort().join() === 'comptes,jour,ligne' && Object.values(x).every(Number.isInteger) && x.comptes >= x.jour && x.jour >= x.ligne && x.ligne >= 2, x)
  await sql("update presences set vu_le = now() - interval '3 minutes' where membre = $1", idc); let y = await lire(); ok('parti depuis 3 minutes : plus en ligne, encore dans la journée', y.ligne === x.ligne - 1 && y.jour === x.jour, [x, y])
  await rpc('moi', {}, C); y = await lire(); ok('revenu : de nouveau en ligne', y.ligne === x.ligne, [x, y])
  await sql("update presences set vu_le = now() - interval '25 hours' where membre = $1", idc); await sql('select menage()'); ok('dernier passage effacé après 24 heures', !(await sql('select 1 from presences where membre = $1', idc)).length) }
r = (await rpc('suspendus', {}, M)).d; ok('M voit les comptes suspendus', r.some(x => x.surnom === 'E' + n), r)
await rpc('lever_suspension', { p_surnom: 'E' + n }, M); r = await rpc('mur', {}, E); ok('suspension levée', r.s === 200, r)
const pm = (await rpc('publier', { p_sujet: 'sport', p_texte: 'Texte de M' }, M)).d; await rpc('signaler', { p_id: pm, p_motif: 'insultes' }, C)
{ const idm = await idDe('M'), idc = await idDe('C'), vu = async id => (await sql("select 1 from a_prevenir('signaler', $1, $2) where adresse like '%/modo' || $3", id, idc, n)).length, autre = (await sql("insert into pensees (auteur, sujet, texte) select id, 'sport', 'x' from profils where surnom = $1 returning id", 'E' + n))[0].id
  await sql("insert into appareils select 'https://fcm.googleapis.com/modo' || $2, $1, empreinte, $3, $4 from sessions where membre = $1 limit 1", idm, n, 'B'.repeat(87), 'a'.repeat(22))
  ok('un modérateur est prévenu, sauf si le signalement le vise', await vu(autre) === 1 && await vu(pm) === 0); await sql('delete from appareils where membre = $1', idm)
  const fin = crypto.randomUUID(); await sql('insert into masques values ($1, $2), ($1, $3)', idc, fin, autre); await sql('select menage()')
  ok('ménage : un masque sans texte est effacé, les autres restent', !(await sql('select 1 from masques where cible = $1', fin)).length && (await sql('select 1 from masques where membre = $1 and cible = $2', idc, autre)).length === 1); await sql('delete from pensees where id = $1', autre) }
ok('M ne traite pas un signalement qui la vise', !await cas(pm) && (await rpc('traiter', { p_cible: pm, p_surnom: 'M' + n, p_decision: 'classer' }, M)).s >= 400)
r = await compte('suppression', { mot_de_passe: P }, { jeton: D }); ok('D supprime son compte malgré les signalements', r.d === true, r)

// Bulle, l'IA. Un faux service local répond à sa place (le serveur local le vise par défaut).
{ const { createServer } = await import('node:http'); let vu = [], dit = 'ah ouais, jsp quoi dire mdr', fin = 'stop', etat = 200
  const faux = createServer(async (q, s) => { let t = ''; for await (const x of q) t += x; vu.push({ h: q.headers, t, d: JSON.parse(t) }); s.writeHead(Array.isArray(etat) ? etat[vu.length - 1] : etat, { 'Content-Type': 'application/json' }); s.end(JSON.stringify({ choices: [{ finish_reason: fin, message: { content: dit } }] })) }); await new Promise(f => faux.listen(3199, '127.0.0.1', f))
  const CLE = 'gsk_' + 'e'.repeat(40), dire = async (texte, ia = true, j = C) => { vu = []; await sql("delete from limites where action in ('pensee', 'reponse_min')"); const r = await rpc('publier', { p_sujet: 'sport', p_texte: texte, ia }, j); return { s: r.s, id: r.d, l: r.s === 200 ? (await rpc('lire_pensee', { p_id: r.d }, j)).d.reponses : r } }
  const suite = async (id, texte, j = C) => { vu = []; await sql("delete from limites where action = 'reponse_min'"); await rpc('repondre', { p_pensee: id, p_texte: texte }, j); return (await rpc('lire_pensee', { p_id: id }, C)).d.reponses }
  const actif = v => sql("update profils set suspendu = $1 where role = 'ia'", !v), regler = (x, j = M) => rpc('regler_ia', x, j)
  await actif(false); await sql("delete from reglages where cle = 'ia'"); await sql("delete from limites where action = 'regler_ia'")
  for (const [nom, j] of [['un visiteur', ''], ['un membre', C]]) { r = await regler({ cle: CLE, active: true }, j); ok('réglage de l\'IA fermé à ' + nom, r.s >= 401, r) }
  r = await regler({}); ok('M voit qu\'il manque la clé', r.d.cle === false && r.d.active === false, r); r = await regler({ active: true }); ok('pas d\'IA allumée sans clé', r.s === 400, r)
  r = await regler({ cle: 'gsk_court' }); ok('clé incomplète refusée sans essai', r.s === 400 && !vu.length, r)
  etat = 401; r = await regler({ cle: CLE }); ok('clé refusée par Groq : rien n\'est gardé', r.s === 400 && vu.length === 1 && !(await sql("select 1 from reglages where cle = 'ia'")).length, r); etat = 200
  r = await regler({ cle: ' ' + CLE + '\n' }); ok('clé essayée puis gardée, sans ressortir', r.d.cle && !r.d.active && r.d.essai === dit && !JSON.stringify(r.d).includes(CLE), r)
  ok('le rôle de l\'application ne lit pas la clé', await direct('select * from reglages')); ok('Bulle absente des comptes suspendus', !(await rpc('suspendus', {}, M)).d.some(x => x.surnom === 'Bulle'))
  await actif(false); r = await dire('Bulle dort'); ok('IA éteinte : rien n\'est envoyé', r.s === 200 && !vu.length && !r.l.length && (await rpc('moi', {}, C)).d.ia === false, r)
  await regler({ active: true }); ok('IA allumée : la case est proposée', (await rpc('moi', {}, C)).d.ia === true)
  r = await dire('Je rate tout, appelle le 699 12 34 56'); const p = r.id; ok('Bulle répond, marquée IA', r.l.length === 1 && r.l[0].ia === true && r.l[0].surnom === 'Bulle' && r.l[0].texte === dit, r)
  ok('ni surnom, ni identifiant, ni numéro envoyés à l\'IA', vu.length === 1 && vu[0].h.authorization === 'Bearer ' + CLE && !vu[0].t.includes('C' + n) && !/699|[0-9a-f]{8}-[0-9a-f]{4}-/.test(vu[0].t) && vu[0].t.includes('Je rate tout'), vu[0]?.d.messages)
  r = await dire('Sans IA', false); ok('case décochée : rien n\'est envoyé', r.s === 200 && !vu.length && !r.l.length, r)
  await sql("update reglages set cle = 'ia_' where cle = 'ia'"); r = await dire('Sans clé'); ok('clé retirée : silence, et la case disparaît', r.s === 200 && !vu.length && !r.l.length && (await rpc('moi', {}, C)).d.ia === false, r); await sql("update reglages set cle = 'ia' where cle = 'ia_'")
  let l = await suite(p, 'Et toi ?'); ok('l\'auteur répond : Bulle continue avec l\'historique', l.length === 3 && l[2].ia && vu[0].d.messages[0].role === 'system' && vu[0].d.messages.slice(-3).map(x => x.role).join() === 'user,assistant,user' && vu[0].d.messages.at(-1).content === 'Et toi ?', l)
  for (let i = 0; i < 3; i++) l = await suite(p, 'Encore ' + i); ok('quatre réponses de Bulle au plus', l.filter(x => x.ia).length === 4 && !vu.length, l)
  r = await dire('Pensée à plusieurs'); l = await suite(r.id, 'Réponse de A', A2); ok('Bulle ne répond pas aux autres membres', l.length === 2 && !vu.length, l)
  l = await suite(r.id, 'Merci'); ok('Bulle se tait dès qu\'une personne a répondu', l.length === 3 && !vu.length, l)
  dit = 'Écris-moi au 699 12 34 56 ' + 'x'.repeat(400); r = await dire('Texte long'); ok('réponse filtrée et coupée à 280', r.l[0]?.texte.length <= 280 && !r.l[0].texte.includes('699'), r)
  for (const [nom, d, f, e] of [['refus', 'non', 'content_filter', 200], ['réponse coupée', 'Je pen', 'length', 200], ['vide', '', 'stop', 200], ['refus en anglais', 'I’m sorry, but I can’t comply with that.', 'stop', 200], ['panne', 'x', 'stop', 500], ['limite gratuite', 'x', 'stop', 429]]) { [dit, fin, etat] = [d, f, e]; r = await dire('Cas ' + nom); ok('pensée publiée, Bulle se tait : ' + nom, r.s === 200 && vu.length === 2 && !r.l.length, r) }
  [dit, fin, etat] = ['RIEN', 'stop', 200]; r = await dire('Cas RIEN'); ok('Bulle dit qu\'elle préfère ne pas répondre, sans insister', vu.length === 1 && r.l[0]?.texte === 'Je préfère ne pas répondre à celle-là.', r)
  ;[dit, fin, etat] = ['AIDE', 'stop', 200]; r = await dire('Détresse'); ok('détresse : texte écrit à l\'avance, entier', /^Merci d'avoir osé.*urgences.*que moi\.$/.test(r.l[0]?.texte), r)
  l = await suite(r.id, 'Je sais plus'); ok('détresse : second texte ensuite', /^Je te lis.*urgences.*compte\.$/.test(l[2]?.texte), l)
  await sql("delete from limites where action = 'ia'"); dit = 'ah ok'; for (const t of ['Jai plus envie de vivre', 'J’aimerais juste m’endormir et ne pas me réveiller', 'Je me coupe les bras', 'Mon mari me frappe', 'Envie d\'en finir', 'Tout le monde serait mieux sans moi', 'Je veux mourir']) { r = await dire(t); ok('détresse repérée sans l\'IA : ' + t, !vu.length && r.l[0]?.texte.startsWith('Merci d\'avoir osé'), r) }
  for (const t of ['Mort de rire au boulot', 'Mon téléphone est mort', 'Je me coupe les cheveux', 'Je veux finir mes études']) { r = await dire(t); ok('pas de fausse alerte : ' + t, r.l[0]?.texte === 'ah ok', r) }
  dit = '« Désolé·e 😬 c’est chaud ❤️ tkt. »'; r = await dire('Emojis'); ok('ni emoji, ni « ·e », ni guillemets, ni majuscule, ni point', r.l[0]?.texte === "désolé c'est chaud tkt", r)
  dit = '1. Oups, c’est chaud\n2. Je comprends\n- Et le chauffeur t’a vu en plus'; r = await dire('Trois versions'); ok('la version sans formule toute faite est gardée', r.l[0]?.texte === "et le chauffeur t'a vu en plus", r)
  dit = 'mdr le mois va être long\nmdr\nt’as craqué sur quoi'; r = await dire('Jai tout dépensé, le mois va être long'); ok('une version qui répète la personne est écartée', r.l[0]?.texte === "t'as craqué sur quoi", r)
  dit = 'oups'; r = await dire('Rien de bon'); ok('rien de bon : l\'autre modèle est essayé, puis la moins mauvaise est gardée', vu.length === 2 && r.l[0]?.texte === 'oups', r)
  dit = 'ok'; r = await dire('Je te bloque'); await rpc('signaler', { p_id: r.l[0].id, p_motif: 'insultes' }, C); ok('une réponse de Bulle se signale', !!await cas(r.l[0].id))
  { etat = [429, 200]; const q = await dire('Relais', true, A2); ok('le second modèle prend le relais', q.l.length === 1 && vu.length === 2 && vu[0].d.model !== vu[1].d.model, q); etat = 200 }
  await rpc('bloquer', { p_id: r.l[0].id }, C); ok('Bulle bloquée : plus proposée', (await rpc('moi', {}, C)).d.ia === false); r = await dire('Après blocage'); ok('Bulle bloquée : rien n\'est envoyé', !vu.length && !r.l.length, r)
  r = await entrer('Bulle', P); ok('personne ne se connecte comme Bulle', r.s === 403, r)
  // Traduction
  { const T = (id, j, vers = 'en') => { vu = []; return rpc('traduire', { id, vers }, j) }; [fin, etat] = ['stop', 200]
    r = await dire('Je suis si fatigué', false, A2); const pt = r.id; dit = 'I am so tired'; r = await T(pt, B); ok('un texte se traduit à la demande', r.s === 200 && r.d.texte === dit && vu.length === 1, r)
    ok('traduction : ni surnom ni identifiant envoyés', !/É_|[0-9a-f]{8}-[0-9a-f]{4}-/.test(vu[0].t) && vu[0].d.messages.at(-1).content === 'Je suis si fatigué', vu[0].d.messages.at(-1))
    dit = 'autre'; r = await T(pt, E); ok('la deuxième demande ne repasse pas par l\'IA', r.d?.texte === 'I am so tired' && !vu.length, r)
    ok('sans compte, ou langue inconnue : refus', (await rpc('traduire', { id: pt, vers: 'en' })).s === 401 && (await T(pt, B, 'de')).s === 400 && (await T('x', B)).s === 400 && !vu.length)
    dit = 'Call 699 12 34 56'; r = await T(pt, B, 'fr'); ok('la traduction repasse par le filtre', r.s === 200 && !r.d.texte.includes('699'), r)
    await sql("delete from limites where action = 'reponse_min'"); const ct = (await rpc('repondre', { p_pensee: pt, p_texte: 'Courage à toi' }, B)).d; dit = 'Hang in there'; r = await T(ct, E); ok('un commentaire se traduit', r.d?.texte === dit, r)
    await rpc('modifier', { p_id: ct, p_texte: 'Courage à vous' }, B); dit = 'Hang in there, all'; r = await T(ct, E); ok('un commentaire modifié est retraduit', r.d?.texte === dit && vu.length === 1, r)
    await rpc('autoriser_traduction', { p_oui: false }, B); r = await T(ct, E); ok('auteur qui refuse : rien n\'est envoyé, l\'ancienne traduction est effacée', r.s === 403 && !vu.length && !(await sql('select 1 from traductions where reponse = $1', ct)).length && (await rpc('moi', {}, B)).d.traduire === false, r)
    await sql('update profils set traduire = null where id = $1', await idDe('B')); r = await T(ct, E); ok('auteur qui n\'a pas encore répondu : rien n\'est envoyé', r.s === 403 && !vu.length, r)
    await rpc('autoriser_traduction', { p_oui: true }, B); r = await T(ct, E); ok('auteur d\'accord : traduit', r.s === 200 && vu.length === 1, r)
    await rpc('masquer', { p_id: ct }, E); r = await T(ct, E); ok('texte masqué : plus lisible par la traduction', r.s === 400 && !vu.length, r); await rpc('masquer', { p_id: ct, p_actif: false }, E)
    await rpc('bloquer', { p_id: ct }, E); r = await T(ct, E); ok('personne bloquée : plus lisible par la traduction', r.s === 400 && !vu.length, r); await sql('delete from blocages where membre = $1', await idDe('E'))
    await sql("delete from limites where action in ('pensee', 'reponse_min')"); const sd = (await rpc('publier', { p_sujet: 'sport', p_texte: 'Tu choisis quoi ?', p_options: ['Mer', 'Montagne', '', ''] }, A2)).d; dit = 'What do you pick?\n@@\nSea\n@@\nMountain'; r = await T(sd, B); ok('sondage : les choix sont traduits', r.d?.texte === 'What do you pick?' && r.d.options.join() === 'Sea,Mountain', r)
    await sql('delete from traductions'); dit = 'What do you pick?'; r = await T(sd, B); ok('sondage : choix perdus par l\'IA, les vrais sont gardés', r.d?.options.join() === 'Mer,Montagne', r)
    const q = (await sql("select id from pensees where genre = 'question' order by cree_le desc limit 1"))[0]; if (q) { const rq = (await sql("insert into reponses (pensee, auteur, texte) values ($1, $2, 'Secret du jour') returning id", q.id, await idDe('B')))[0].id; await sql('delete from votes where pensee = $1 and membre = $2', q.id, await idDe('E')); await sql('delete from reponses where pensee = $1 and auteur = $2', q.id, await idDe('E')); r = await T(rq, E); ok('réponse du jour encore fermée : pas de traduction', r.s === 400 && !vu.length, r); await sql('delete from reponses where id = $1', rq) }
    await sql('delete from traductions'); etat = 500; r = await T(pt, B); ok('IA en panne : message clair, rien de gardé', r.s === 503 && !(await sql('select 1 from traductions')).length, r); etat = 200
    await sql("delete from limites where action in ('pensee', 'reponse_min')"); r = await dire('Some days I want to die', true, A2); ok('détresse en anglais : aide en anglais, sans vote', /real person/.test(r.l[0]?.texte) && !vu.length && !(await rpc('lire_pensee', { p_id: r.id }, B)).d.options, r)
    const msg = (await sql('select conversation from messages limit 1'))[0]; if (msg) { r = await T(msg.conversation, B); ok('conversation privée : jamais traduite', r.s === 400 && !vu.length, r) }
    await rpc('supprimer', { p_id: pt }, A2); ok('texte supprimé : ses traductions aussi', !(await sql('select 1 from traductions where pensee = $1', pt)).length) }
  await sql("update limites set n = 3000 where cle = 'tous' and action = 'ia'"); r = await dire('Limite du jour', true, A2); ok('limite du jour : silence', r.s === 200 && !vu.length && !r.l.length, r)
  await sql("delete from limites where action = 'ia'"); r = await regler({ active: false }); ok('M éteint Bulle', r.d.active === false && r.d.cle, r); await sql("delete from reglages where cle = 'ia'"); faux.close(); faux.closeAllConnections() }

// Débats : surnoms par discussion, votes, sondages, question du jour, « moi aussi », salons, confessions
{ const pub = async (x, j) => { await sql("delete from limites where action in ('pensee', 'confession', 'reponse_min', 'salon_min')"); return rpc('publier', { p_sujet: 'sport', ...x }, j) }, lis = async (id, j) => (await rpc('lire_pensee', { p_id: id }, j)).d
  const dit = (id, t, j) => rpc('repondre', { p_pensee: id, p_texte: t }, j), vote = (id, c, j) => rpc('voter', { p_id: id, p_choix: c }, j), FORME = /^[A-Z][a-z]+_[a-z]+\d*$/
  const mur = async (s, j) => (await Promise.all([0, 1, 2, 3, 4, 5].map(i => rpc('mur', { p_sujet: s, p_page: i }, j)))).flatMap(z => z.d)
  const idc = await idDe('C')
  await sql('update profils set avertissements = 0, suspendu = false where id = any ($1)', [[ida, idc]]); await sql("delete from limites where action like 'reponse%'")
  const p1 = (await pub({ p_texte: 'Le café du matin est une arnaque' }, C)).d, p2 = (await pub({ p_texte: 'Le thé aussi' }, C)).d; await dit(p1, 'Pas vrai', A2); await dit(p1, 'Si', C); await dit(p2, 'Bof', A2)
  let x = await lis(p1, A2), y = await lis(p2, A2)
  ok('le surnom du compte partout, sans identifiant', x.surnom === 'C' + n && x.reponses[0].surnom === 'É_' + n && ![ida, idc].some(i => JSON.stringify(x).includes(i)), x)
  ok('même personne, autre discussion : même surnom', x.surnom === y.surnom && x.reponses[0].surnom === y.reponses[0].surnom && x.reponses[1].surnom === x.surnom, [x, y])
  ok('badge « Auteur » sur ses réponses seulement', x.reponses[1].auteur === true && x.reponses[0].auteur === false, x)
  ok('avant le vote : choix visibles, résultat caché', x.options.length === 2 && x.vote === null && x.resultat === null, x)
  r = await vote(p1, 1, A2); ok('après le vote : résultat en pourcentages', r.d.join() === '0,100', r); x = await lis(p1, B); ok('le résultat reste caché à qui n\'a pas voté', x.resultat === null && !JSON.stringify(x).includes('100'), x)
  await vote(p1, 0, M); r = await vote(p1, 0, A2); ok('on peut changer son vote, sans voter deux fois', r.d.join() === '100,0' && (await sql('select 1 from votes where pensee = $1', p1)).length === 2, r)
  ok('l\'auteur voit le résultat mais ne vote pas', (await lis(p1, C)).resultat?.join() === '100,0' && (await vote(p1, 0, C)).s === 400)
  for (const c of [-1, 2, null, 'x']) { r = await vote(p1, c, A2); ok('choix inconnu refusé : ' + c, r.s === 400, r) }
  r = await vote(p1, 0); ok('vote refusé à un visiteur', r.s === 401, r)
  // Sondages
  r = await pub({ p_texte: 'Qui est le plus rapide ?', p_options: ['Mbappé', ' Bale ', '', ''] }, C); const so = r.d; x = (await mur('sport', A2)).find(z => z.id === so); ok('sondage sur le mur, résultat caché', x?.genre === 'sondage' && x.options.join() === 'Mbappé,Bale' && x.resultat === null, x)
  await vote(so, 0, A2); await vote(so, 1, C); x = (await mur('sport', A2)).find(z => z.id === so); ok('sondage : l\'auteur vote, résultat sur le mur après le vote', x.resultat.join() === '50,50' && x.vote === 0, x)
  for (const o of [['Seul'], ['A', 'B', 'C', 'D', 'E'], ['Oui', 'oui'], ['Kevin', 'Sandrine'], ['699 12 34 56', 'Non'], ['x'.repeat(41), 'Non'], 'texte']) { r = await pub({ p_texte: 'Sondage ?', p_options: o }, C); ok('sondage refusé : ' + JSON.stringify(o).slice(0, 40), r.s === 400, r) }
  await rpc('signaler', { p_id: so, p_motif: 'insultes' }, A2); ok('la copie du signalement contient les choix', (await sql('select copie from signalements where cible = $1', so))[0].copie.includes('Mbappé / Bale'))
  // Détresse
  const de = (await pub({ p_texte: 'Jai plus envie de vivre', p_vote: true }, C)).d; x = await lis(de, A2); ok('détresse : ni vote ni « moi aussi », même si le téléphone le demande', x.options === null && (await vote(de, 0, A2)).s === 400 && (await rpc('moi_aussi', { p_id: de }, A2)).s === 400, x)
  // Moi aussi
  r = await rpc('moi_aussi', { p_id: p1 }, A2); ok('« moi aussi » : première fois', r.d === true, r); x = await lis(p1, C); ok('seul l\'auteur l\'apprend, sans savoir qui', x.echos === 1 && !JSON.stringify({ ...x, reponses: [] }).includes('É_' + n) && (await lis(p1, B)).echos === null && (await lis(p1, A2)).echo === true, x)
  await rpc('moi_aussi', { p_id: p1 }, M); await rpc('moi_aussi', { p_id: p1 }, B); ok('à partir de deux : « plusieurs », sans nombre exact', (await lis(p1, C)).echos === 2)
  r = await rpc('moi_aussi', { p_id: p1 }, A2); ok('retirer ne prévient pas l\'auteur', r.d === false && (await lis(p1, A2)).echo === false, r); r = await rpc('moi_aussi', { p_id: p1 }, A2); ok('remettre ne le prévient pas une deuxième fois', r.d === false, r)
  r = await rpc('moi_aussi', { p_id: p1 }, C); ok('pas de « moi aussi » sur sa propre pensée', r.s === 400, r)
  await sql("insert into appareils select 'https://fcm.googleapis.com/essai' || $2, $1, empreinte, $3, $4 from sessions where membre = $1 limit 1", idc, n, 'B'.repeat(87), 'a'.repeat(22)); r = await sql("select adresse from a_prevenir('moi_aussi', $1, $2)", p1, ida); ok('« moi aussi » : l\'auteur est prévenu', r.length === 1, r); await sql('delete from appareils where membre = $1', idc)
  // Suivante
  const vus = []; for (let i = 0; i < 60; i++) { r = await rpc('suivante', { p_id: vus[vus.length - 1] || p1, p_vus: vus }, M); if (!r.d) break; vus.push(r.d) }
  const g = await sql('select genre, auteur from pensees where id = any ($1)', [vus]); ok('pensée suivante : jamais deux fois la même, ni les siennes, puis plus rien', vus.length > 1 && new Set(vus).size === vus.length && r.d === null && g.every(z => ['pensee', 'sondage'].includes(z.genre)), { r, g })
  // Question du jour
  r = await rpc('aujourdhui', {}, A2); const q = r.d.question; ok('question du jour', q?.genre === 'question' && q.verrou === true && q.reponses === undefined, r); r = await Promise.all([A2, C, M].map(j => rpc('aujourdhui', {}, j))); ok('la même pour tous, créée une seule fois', r.every(z => z.d.question.id === q.id) && (await sql('select 1 from pensees where jour is not null')).length === 1)
  await sql('update pensees set options = null where id = $1', q.id); await dit(q.id, 'Ma réponse secrète', C); x = await lis(q.id, A2); ok('réponses cachées avant d\'avoir répondu', x.verrou && x.reponses.length === 0 && !JSON.stringify(x).includes('secrète'), x)
  await dit(q.id, 'La mienne', A2); x = await lis(q.id, A2); ok('réponses visibles après avoir répondu', !x.verrou && x.reponses.length === 2, x)
  await sql("update pensees set options = array['Mbappé', 'Bale'] where id = $1", q.id); await vote(q.id, 1, M); x = await lis(q.id, M); ok('question en sondage : voter ouvre les réponses', !x.verrou && x.reponses.length === 2 && x.resultat.join() === '0,100', x)
  ok('la question ne se bloque pas et ne se signale pas', (await rpc('bloquer', { p_id: q.id }, A2)).s === 400 && (await rpc('signaler', { p_id: q.id, p_motif: 'insultes' }, A2)).s === 400); ok('absente du mur', !(await mur('tout', A2)).some(z => z.id === q.id))
  r = await entrer('Equipe_Anonymous', P); ok('personne ne se connecte comme l\'équipe', r.s === 403, r)
  // Salons
  r = (await rpc('salons', {}, A2)).d; ok('six salons par thème', r.map(z => z.nom).join() === 'Amour,Travail et argent,Famille,Études,Foi,Sport', r); const sa = r[0].id
  await dit(sa, 'Salut, appelle le 699 12 34 56', A2); await dit(sa, 'Bonsoir', C); x = await lis(sa, C); ok('salon : messages filtrés, même surnom', x.genre === 'salon' && x.reponses.length >= 2 && !JSON.stringify(x).includes('699') && x.reponses[x.reponses.length - 1].surnom === 'C' + n, x)
  await rpc('signaler', { p_id: x.reponses[x.reponses.length - 2].id, p_motif: 'contacts' }, C); ok('un message de salon se signale', (await lis(sa, C)).reponses.length === x.reponses.length - 1)
  await sql("update reponses set cree_le = now() - interval '8 days' where pensee = $1", sa); await sql('select menage()'); ok('salon : messages effacés après 7 jours', (await lis(sa, A2)).reponses.length === 0); ok('personne ne supprime un salon', (await rpc('supprimer', { p_id: sa }, A2)).s === 400)
  // Confessions de 21 h
  const heure = async h => (await sql("select confessions_ouvertes(('2027-01-05 ' || $1)::timestamp at time zone 'Africa/Douala') as o", h))[0].o; ok('ouvertes de 21 h à minuit, heure du Cameroun', !await heure('20:59') && await heure('21:00') && await heure('23:59') && !await heure('00:00'))
  const [{ d: avant }] = await sql("select pg_get_functiondef('confessions_ouvertes(timestamptz)'::regprocedure) as d"), force = v => sql(`create or replace function public.confessions_ouvertes(p timestamptz default now()) returns boolean language sql stable set search_path = '' as 'select ${v}'`)
  try { await force(false); r = await pub({ p_texte: 'Trop tôt', p_confession: true }, C); ok('confession refusée hors horaire', r.s === 400 && /21 h/.test(r.d.message), r)
    await force(true); const c1 = (await pub({ p_texte: 'Je mens sur mon salaire', p_confession: true }, C)).d; r = (await mur('21h', A2)); ok('confession dans sa liste seulement', r.some(z => z.id === c1 && z.genre === 'confession') && !(await mur('tout', A2)).some(z => z.id === c1) && !(await mur('confessions', A2)).some(z => z.id === c1), r)
    await dit(c1, 'Je précise', C); await dit(c1, 'Courage', A2); x = await lis(c1, A2); ok('confession : surnom tiré au hasard, jamais celui du compte', FORME.test(x.surnom) && !JSON.stringify(x).includes('C' + n) && !JSON.stringify(r).includes('C' + n) && !JSON.stringify(x).includes(idc), x)
    ok('confession : l\'auteur y répond sous ce surnom, les autres sous le leur', x.reponses[0].surnom === x.surnom && x.reponses[0].auteur && x.reponses[1].surnom === 'É_' + n, x)
    await sql('delete from pseudos where fil = $1', c1); ok('surnom tiré absent : « Anonyme », jamais le compte', (await lis(c1, A2)).surnom === 'Anonyme')
    const c1b = (await rpc('publier', { p_sujet: 'sport', p_texte: 'Deux', p_confession: true }, C)).d; await rpc('bloquer', { p_id: c1b }, M); r = await rpc('mes_blocages', {}, M); ok('bloquer l\'auteur d\'une confession ne révèle pas son compte', r.d.length === 1 && FORME.test(r.d[0].surnom) && !JSON.stringify(r.d).includes('C' + n), r); await rpc('debloquer', { p_id: r.d[0].id }, M); r = await rpc('publier', { p_sujet: 'sport', p_texte: 'Trois', p_confession: true }, C); ok('deux confessions par soir au plus', r.s === 400, r)
    await sql("update pensees set expire = now() - interval '1 second' where id = $1", c1); ok('après 24 heures : plus visible, plus de réponse', !await lis(c1, A2) && (await dit(c1, 'Trop tard', A2)).s === 400 && !(await mur('21h', A2)).some(z => z.id === c1))
    await sql('select menage()'); ok('puis effacée, surnoms compris', !(await sql('select 1 from pensees where id = $1', c1)).length && !(await sql('select 1 from pseudos where fil = $1', c1)).length)
  } finally { await sql(avant) }
  // Répondre à un commentaire
  { const sous = (id, t, a, j) => rpc('repondre', { p_pensee: id, p_texte: t, p_a: a }, j); await sql("delete from limites where action like 'reponse%'")
    const po = (await pub({ p_texte: 'Le ballon d or ne vaut rien' }, C)).d, autre = (await pub({ p_texte: 'Ailleurs' }, C)).d; await dit(po, 'Commentaire de A', A2); const c0 = (await lis(po, M)).reponses[0]
    r = await sous(po, 'Je te réponds', c0.id, M); x = await lis(po, A2); ok('réponse rangée sous le commentaire', r.s === 200 && x.reponses[1].parent === c0.id && c0.parent === null, x)
    for (const [nom, p, a] of [['d\'une autre pensée', autre, c0.id], ['inconnu', po, ida], ['illisible', po, 'x']]) { r = await sous(p, 'Non', a, M); ok('commentaire ' + nom + ' refusé', r.s === 400, r) }
    await sql("insert into appareils select 'https://fcm.googleapis.com/com' || $2, $1, empreinte, $3, $4 from sessions where membre = $1 limit 1", ida, n, 'B'.repeat(87), 'a'.repeat(22)); const idm = await idDe('M')
    ok('l\'auteur du commentaire est prévenu, pas celui qui répond', (await sql("select 1 from a_prevenir('repondre_a', $1, $2)", c0.id, idm)).length === 1 && !(await sql("select 1 from a_prevenir('repondre_a', $1, $2)", c0.id, ida)).length)
    await dit(autre, 'x', A2); await sql('update pensees set auteur = $1 where id = $2', ida, po); ok('auteur de la pensée et du commentaire : prévenu une seule fois', !(await sql("select 1 from a_prevenir('repondre_a', $1, $2)", c0.id, idm)).length && (await sql("select 1 from a_prevenir('repondre', $1, $2)", po, idm)).length === 1); await sql('update pensees set auteur = $1 where id = $2', idc, po); await sql('delete from appareils where membre = $1', ida)
    await rpc('supprimer', { p_id: c0.id }, A2); x = await lis(po, C); ok('commentaire supprimé : la réponse reste', x.reponses.length === 1 && x.reponses[0].parent === null, x)
    await dit(po, 'Encore A', A2); const c2 = (await lis(po, M)).reponses[1]; await sql('insert into blocages (membre, vise) values ($1, $2)', ida, idm); r = await sous(po, 'Bloqué', c2.id, M); ok('pas de réponse à une personne qui m\'a bloqué', r.s === 400, r); await sql('delete from blocages where membre = $1 and vise = $2', ida, idm) }
  // Mur : l'audience d'abord. Chiffres : chacun les siens.
  { const faux = async h => (await sql("insert into pensees (auteur, sujet, texte, options, cree_le) values ($1, 'sport', 'x', '{a,b}', now() - $2::interval) returning id", idc, h))[0].id
    const suivie = await faux('10 hours'), calme = await faux('5 hours'), vieille = await faux('50 days'), idb = await idDe('B'), rang = async j => { const l = (await mur('sport', j)).map(z => z.id); return [suivie, calme, vieille].map(z => l.indexOf(z)) }
    const autres = (await sql("select id from profils where role = 'membre' and id <> all ($1) limit 4", [idc, idb, ida])).map(z => z.id); for (const z of autres) await sql('insert into votes values ($1, $2, 0), ($3, $2, 0)', suivie, z, vieille)
    x = await rang(B); ok('mur : la pensée qui fait réagir passe devant la plus récente', autres.length === 4 && x[0] >= 0 && x[0] < x[1], x); ok('mur : une vieille pensée populaire ne revient pas en tête', x[2] < 0 || x[2] > x[1], x)
    const avant = (await rpc('mes_chiffres', {}, C)).d, avantA = (await rpc('mes_chiffres', {}, A2)).d; await sql("delete from limites where action like 'reponse%'"); await vote(suivie, 1, B); x = await rang(B); ok('mur : ce que B a déjà voté descend pour B', x[0] > x[1], x); x = await rang(A2); ok('mur : mais pas pour les autres', x[0] < x[1], x)
    const c1 = (await dit(calme, 'Premier', A2)).d; await dit(calme, 'Encore', A2); await dit(calme, 'À moi-même', C); await rpc('repondre', { p_pensee: calme, p_texte: 'Je réponds', p_a: c1 }, B)
    const bot = (await sql("select id from profils where role = 'ia'"))[0]?.id; if (bot) await sql("insert into reponses (pensee, auteur, texte) values ($1, $2, 'Bulle')", calme, bot)
    r = await rpc('mes_chiffres', {}, C); const c = r.d; ok('chiffres : commentaires et votes des autres seulement', c.recus.commentaires - avant.recus.commentaires === 3 && c.recus.votes - avant.recus.votes === 1 && c.faits.commentaires - avant.faits.commentaires === 1 && c.jours.length === 7 && c.jours[6].n - avant.jours[6].n === 3, [avant, c])
    const a = (await rpc('mes_chiffres', {}, A2)).d; ok('chiffres : réponse reçue à son commentaire chez un autre', a.recus.reponses - avantA.recus.reponses === 1 && a.faits.commentaires - avantA.faits.commentaires === 2, [avantA, a])
    ok('chiffres : ni surnom ni identifiant des autres', !['É_' + n, 'B' + n, ida, idb, ...autres].some(z => JSON.stringify(c).includes(z)) && c.top.length <= 3 && c.top.every(z => Object.keys(z).sort().join() === 'commentaires,echos,genre,id,texte,votes'), c)
    ok('chiffres fermés aux visiteurs', (await rpc('mes_chiffres')).s >= 400); ok('chiffres : impossible de demander ceux d\'un autre', (await rpc('mes_chiffres', { p_membre: idc }, B)).s >= 400)
    await sql('delete from pensees where id = any ($1)', [suivie, calme, vieille]) }
  // Espace Notifications
  { const avis = async j => (await rpc('mes_avis', {}, j)).d, neuf = async j => (await rpc('nouveautes', {}, j)).d, rep = async (j, x) => { await sql("delete from limites where action like 'reponse%'"); return (await rpc('repondre', x, j)).d }
    await sql("delete from limites where action = 'pensee'"); await rpc('avis_lus', {}, A2); await rpc('avis_lus', {}, B); await rpc('avis_lus', {}, C)
    const pa = (await rpc('publier', { p_sujet: 'sport', p_texte: 'Ma pensée à suivre' }, A2)).d, c1 = await rep(B, { p_pensee: pa, p_texte: 'Premier avis' }); let x = await neuf(A2), l = await avis(A2)
    ok('réponse à sa pensée : notée, avec son début', x.avis === 1 && x.dernier.id === c1 && Array.isArray(x.conversations) && l[0].id === c1 && l[0].quoi === 'pensee' && l[0].surnom === 'B' + n && l[0].cite === 'Ma pensée à suivre' && l[0].texte === 'Premier avis' && l[0].nouveau, [x, l[0]])
    ok('sa propre réponse ne compte pas', (await neuf(B)).avis === 0)
    const c2 = await rep(C, { p_pensee: pa, p_texte: 'Je te suis', p_a: c1 }); l = await avis(B); ok('réponse à son commentaire : notée chez lui', l[0].id === c2 && l[0].quoi === 'commentaire' && l[0].cite === 'Premier avis' && (await neuf(B)).avis === 1, l[0]); ok('et chez l\'auteur de la pensée', (await avis(A2))[0].quoi === 'pensee' && (await neuf(A2)).avis === 2)
    ok('les autres ne voient rien', !(await avis(C)).some(z => z.pensee === pa)); ok('fermé aux visiteurs', (await rpc('mes_avis')).s === 401 && (await rpc('nouveautes')).s === 401)
    await rpc('avis_lus', {}, A2); ok('lues : plus rien de nouveau, la liste reste', (await neuf(A2)).avis === 0 && (await avis(A2)).filter(z => z.pensee === pa).length === 2 && !(await avis(A2))[0].nouveau)
    await rpc('masquer', { p_id: c2 }, B); ok('réponse masquée : absente', !(await avis(B)).some(z => z.id === c2)); await rpc('masquer', { p_id: c2, p_actif: false }, B)
    await rpc('bloquer', { p_id: c2 }, B); ok('personne bloquée : absente', !(await avis(B)).some(z => z.id === c2)); await sql('delete from blocages where membre = $1', idb)
    await rpc('supprimer', { p_id: c2 }, C); ok('réponse supprimée : absente partout', !(await avis(B)).some(z => z.id === c2) && !(await avis(A2)).some(z => z.id === c2)); await rpc('supprimer', { p_id: pa }, A2) }
  // Modifier un commentaire
  { const mod = (id, t, j) => rpc('modifier', { p_id: id, p_texte: t }, j), pm = (await pub({ p_texte: 'À corriger' }, C)).d; await sql("delete from limites where action like 'reponse%'")
    r = await dit(pm, 'Une fote', A2); const c = r.d; x = await lis(pm, C); ok('répondre renvoie le commentaire créé', x.reponses[0].id === c && x.reponses[0].modifie === false, r)
    r = await mod(c, 'Une faute', A2); x = await lis(pm, C); ok('son commentaire se modifie, et cela se voit', r.d === 'Une faute' && x.reponses[0].texte === 'Une faute' && x.reponses[0].modifie === true, x)
    for (const [nom, id, t, j] of [['d\'un autre', c, 'Piraté', C], ['par un modérateur', c, 'Piraté', M], ['une pensée', pm, 'Changée', C], ['inconnu', ida, 'x', A2], ['vide', c, '  ', A2], ['trop long', c, 'a'.repeat(281), A2], ['sans compte', c, 'x', undefined]]) { r = await mod(id, t, j); ok('modification refusée : ' + nom, r.s >= 400, r) }
    ok('rien n\'a changé', (await lis(pm, C)).reponses[0].texte === 'Une faute' && (await lis(pm, C)).texte === 'À corriger')
    r = await mod(c, 'Appelle le 699 12 34 56', A2); ok('le filtre s\'applique aussi en modifiant', r.s === 200 && !r.d.includes('699') && !JSON.stringify(await lis(pm, C)).includes('699'), r)
    const c2 = (await dit(pm, 'Intact', A2)).d; await mod(c2, 'Intact', A2); ok('texte identique : pas marqué modifié', (await lis(pm, C)).reponses[1].modifie === false)
    await rpc('signaler', { p_id: c2, p_motif: 'insultes' }, C); await mod(c2, 'Tout gentil', A2); ok('le signalement garde le texte d\'avant', (await sql('select copie from signalements where cible = $1', c2))[0].copie === 'Intact')
    const idc2 = await idDe('C'); await sql('insert into blocages (membre, vise) values ($1, $2)', idc2, ida); r = await mod(c, 'Encore là', A2); ok('bloqué par l\'auteur : plus de modification', r.s === 400, r); await sql('delete from blocages where membre = $1 and vise = $2', idc2, ida)
    await sql('delete from pensees where id = $1', pm) }
  // Trois signalements
  const p3 = (await pub({ p_texte: 'Texte très signalé' }, C)).d, tous = await sql("select id from profils where role = 'membre' and id <> all ($1) limit 3", [[idc, ida]])
  const plainte = i => sql("insert into signalements (par, vise, cible, origine, motif, copie) values ($1, $2, $3, 'pensee', 'insultes', 'x')", tous[i].id, idc, p3); await plainte(0); await plainte(1); ok('deux signalements : encore visible', !!await lis(p3, A2))
  if (tous[2]) await plainte(2); else await rpc('signaler', { p_id: p3, p_motif: 'insultes' }, M); ok('trois signalements : caché en attendant la modération', !await lis(p3, A2) && !(await mur('tout', A2)).some(z => z.id === p3) && !!await lis(p3, C)); await rpc('traiter', { p_cible: p3, p_surnom: 'C' + n, p_decision: 'classer' }, M); ok('classé par la modération : de nouveau visible', !!await lis(p3, A2)) }

// Suppression
r = await compte('suppression', { mot_de_passe: P }, {}); ok('suppression refusée à un visiteur', r.s === 401, r)
r = await compte('suppression', { mot_de_passe: 'mauvais-mot' }, { jeton: B }); ok('suppression refusée sans bon mot de passe', r.s === 403, r)
r = await compte('suppression', { mot_de_passe: P }, { jeton: B }); ok('B supprime son compte', r.d === true, r)
r = await entrer('B' + n, P); ok('B ne peut plus se connecter', r.s === 403 && (await rpc('moi', {}, B)).s === 401, r)
r = await sql('select 1 from profils where surnom = $1', 'B' + n); ok('profil de B effacé', r.length === 0, r)
ok('la conversation permanente avec B est terminée pour A', await lire(A2, k) === null)
ok('pensées et réponses de B effacées', !await voit(A2, pb, 'tout') && await fil(A2) === null)
r = await sql('select vise, copie from signalements where cible = $1', pb); ok('le signalement garde sa copie', r.length === 1 && r[0].vise === null, r)
r = await rpc('moi', {}, A2); ok('A toujours présent', r.d.surnom === 'É_' + n, r)
r = await rpc('deconnexion', {}, A2); ok('déconnexion : la session ne marche plus', (await rpc('moi', {}, A2)).s === 401, r)
for (let i = 0; i < 11; i++) r = await compte('connexion', { surnom: 'C' + n, mot_de_passe: 'faux-mot-' + i }, { ip: ip(9) })
ok('11e mot de passe faux bloqué', r.s === 429, r)
console.log(ko ? `\n${ko} échec(s)` : '\nTout est conforme.'); process.exit(ko ? 1 : 0)
