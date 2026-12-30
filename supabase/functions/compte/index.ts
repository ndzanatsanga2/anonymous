// Inscription, récupération, nouveau code de secours et suppression du compte.
// Aucune dépendance : appels HTTP directs aux services Supabase du projet.
const URL_ = Deno.env.get('SUPABASE_URL')!
const CLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default
const DOMAINE = '@comptes.invalid' // adresse technique : ne reçoit jamais de message
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info' }
const JOUR = 86400

class Refus extends Error { constructor(m: string, public statut = 400) { super(m) } }
const enc = new TextEncoder()
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')
const sha = async (t: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(t)))
const hmac = async (t: string) => hex(await crypto.subtle.sign('HMAC',
  await crypto.subtle.importKey('raw', enc.encode(CLE), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), enc.encode(t)))
// Doit rester identique à adresse() dans public/app.js
const adresse = async (surnom: string) => (await sha(surnom.normalize('NFC').toLowerCase())).slice(0, 40) + DOMAINE

async function api(chemin: string, method = 'GET', corps?: unknown, jeton = CLE) {
  const r = await fetch(URL_ + chemin, {
    method, body: corps === undefined ? undefined : JSON.stringify(corps),
    headers: { apikey: CLE, Authorization: `Bearer ${jeton}`, 'Content-Type': 'application/json' },
  })
  const t = await r.text()
  return { ok: r.ok, statut: r.status, data: t ? JSON.parse(t) : null }
}
async function sql(fonction: string, args: unknown) {
  const r = await api('/rest/v1/rpc/' + fonction, 'POST', args)
  if (!r.ok) throw new Error(`${fonction} ${r.statut} ${r.data?.code ?? ''}`)
  return r.data
}
async function limite(cle: string, action: string, max: number, secondes: number, message: string) {
  if (!await sql('limiter', { p_cle: cle, p_action: action, p_max: max, p_secondes: secondes })) throw new Refus(message, 429)
}
function nouveauCode() { // 80 bits, sans caractères ambigus
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return [...crypto.getRandomValues(new Uint8Array(16))].map(x => A[x % 32]).join('').replace(/(.{4})(?=.)/g, '$1-')
}
const empreinte = (code: string) => sha(code.toUpperCase().replace(/[^A-Z0-9]/g, ''))
function motDePasse(v: unknown) {
  if (typeof v !== 'string' || v.length < 8 || enc.encode(v).length > 72) throw new Refus('Le mot de passe doit avoir au moins 8 caractères.')
  return v
}
async function connecte(req: Request) {
  const r = await api('/auth/v1/user', 'GET', undefined, (req.headers.get('authorization') ?? '').replace(/^Bearer /, ''))
  if (!r.ok || !r.data?.id) throw new Refus('Reconnecte-toi.', 401)
  return r.data as { id: string; email: string }
}

async function agir(req: Request, d: Record<string, unknown>) {
  const ip = await hmac(req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'inconnue')

  if (d.action === 'inscription') {
    const surnom = String(d.surnom ?? '').normalize('NFC').trim()
    if (!/^[A-Za-z0-9_À-ÖØ-öø-ÿ]{3,20}$/.test(surnom)) throw new Refus('Surnom : 3 à 20 lettres, chiffres ou « _ ».')
    if (surnom.replace(/\D/g, '').length > 5) throw new Refus('Le surnom ne peut pas ressembler à un numéro.')
    if (/^(admin|mod[ée]rat|support|anonymous)/i.test(surnom)) throw new Refus('Ce surnom est réservé.')
    if (/whatsapp|snapchat|telegram|facebook|tiktok|insta(_|gram|\d|$)/i.test(surnom)) throw new Refus('Le surnom ne peut pas indiquer un compte social.')
    const mdp = motDePasse(d.mot_de_passe)
    if (d.majeur !== true) throw new Refus('Il faut avoir 18 ans ou plus.')
    await limite(ip, 'essai', 30, 3600, 'Trop d\'essais. Réessaie dans une heure.')
    const pris = await api('/rest/v1/profils?select=id&surnom=ilike.' + encodeURIComponent(surnom.replace(/_/g, '\\_')))
    if (!pris.ok) throw new Error('profils ' + pris.statut)
    if (pris.data.length) throw new Refus('Ce surnom est déjà pris.', 409)
    await limite(ip, 'inscription', 3, JOUR, 'Trop de comptes créés depuis cette connexion. Réessaie demain.')
    await limite('tous', 'inscription', 200, 3600, 'Beaucoup d\'inscriptions en ce moment. Réessaie plus tard.')
    const u = await api('/auth/v1/admin/users', 'POST', { email: await adresse(surnom), password: mdp, email_confirm: true })
    if (u.statut === 422) throw new Refus('Ce surnom est déjà pris, ou le mot de passe est trop faible.', 409)
    if (!u.ok) throw new Error('création ' + u.statut)
    const code = nouveauCode()
    try { await sql('creer_profil', { p_id: u.data.id, p_surnom: surnom, p_empreinte: await empreinte(code) }) }
    catch (e) { await api('/auth/v1/admin/users/' + u.data.id, 'DELETE'); throw e }
    return { code }
  }

  if (d.action === 'recuperation') {
    const surnom = String(d.surnom ?? '').normalize('NFC').trim(), mdp = motDePasse(d.mot_de_passe)
    await limite(ip, 'recuperation', 10, 3600, 'Trop d\'essais. Réessaie dans une heure.')
    const e = await empreinte(String(d.code ?? ''))
    const r = await api(`/rest/v1/secours?select=id,profils!inner(surnom)&empreinte=eq.${e}`)
    if (!r.ok) throw new Error('secours ' + r.statut)
    const s = r.data[0]
    if (!s || s.profils.surnom.toLowerCase() !== surnom.toLowerCase()) throw new Refus('Surnom ou code incorrect.', 403)
    const m = await api('/auth/v1/admin/users/' + s.id, 'PUT', { password: mdp })
    if (!m.ok) throw new Refus('Ce mot de passe est refusé. Choisis-en un autre.')
    const code = nouveauCode()
    await sql('fermer_sessions', { p_id: s.id, p_empreinte: await empreinte(code) })
    return { code }
  }

  if (d.action === 'nouveau_code' || d.action === 'suppression') {
    const u = await connecte(req)
    await limite(u.id, 'verification', 10, 3600, 'Trop d\'essais. Réessaie dans une heure.')
    const v = await api('/auth/v1/token?grant_type=password', 'POST', { email: u.email, password: String(d.mot_de_passe ?? '') })
    if (!v.ok) throw new Refus('Mot de passe incorrect.', 403)
    if (d.action === 'suppression') {
      const r = await api('/auth/v1/admin/users/' + u.id, 'DELETE')
      if (!r.ok) throw new Error('suppression ' + r.statut)
      return { ok: true }
    }
    const code = nouveauCode()
    const r = await api('/rest/v1/secours?id=eq.' + u.id, 'PATCH', { empreinte: await empreinte(code) })
    if (!r.ok) throw new Error('secours ' + r.statut)
    return { code }
  }
  throw new Refus('Action inconnue.')
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
  const rep = (corps: unknown, status = 200) => Response.json(corps, { status, headers: { ...CORS, 'Cache-Control': 'no-store' } })
  try {
    if (req.method !== 'POST') throw new Refus('Méthode refusée.', 405)
    const d = await req.json().catch(() => null)
    if (!d || typeof d !== 'object') throw new Refus('Demande illisible.')
    return rep(await agir(req, d))
  } catch (e) {
    if (e instanceof Refus) return rep({ erreur: e.message }, e.statut)
    console.error((e as Error).message) // jamais de surnom, de mot de passe ni de code
    return rep({ erreur: 'Le service a un problème. Réessaie dans un instant.' }, 500)
  }
})
