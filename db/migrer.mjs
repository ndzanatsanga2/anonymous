// Installe dans la base les fichiers SQL pas encore appliqués, dans l'ordre. Lancé à chaque mise en ligne.
import { readdirSync, readFileSync } from 'node:fs'
import pg from 'pg'
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL
if (!url) {
  if (process.env.VERCEL_ENV === 'production') { console.error('DATABASE_URL manque : relie la base Neon au projet.'); process.exit(1) }
  console.log('Pas de base reliée : rien à installer.'); process.exit(0)
}
const c = new pg.Client({ connectionString: url })
await c.connect()
await c.query('select pg_advisory_lock(7300)')
await c.query('create table if not exists public.migrations (nom text primary key, le timestamptz not null default now())')
const faits = new Set((await c.query('select nom from public.migrations')).rows.map(r => r.nom))
for (const f of readdirSync(new URL('.', import.meta.url)).filter(f => f.endsWith('.sql')).sort((a, b) => parseInt(a) - parseInt(b))) {
  if (faits.has(f)) continue
  await c.query('begin')
  await c.query(readFileSync(new URL(f, import.meta.url), 'utf8'))
  await c.query('insert into public.migrations (nom) values ($1)', [f])
  await c.query('commit')
  console.log('Installé :', f)
}
await c.end()
