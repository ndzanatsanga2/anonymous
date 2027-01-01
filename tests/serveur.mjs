// Serveur local : sert public/ et api/ comme Vercel. DATABASE_URL doit viser une base locale.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { GET, POST } from '../api/index.js'
if (!/@?(127\.0\.0\.1|localhost)/.test(process.env.DATABASE_URL)) throw Error('Base locale seulement.')
process.env.IA_URL ??= 'http://127.0.0.1:3199' // jamais la vraie IA en local
const R = new URL('../', import.meta.url), T = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2' }
const entetes = Object.fromEntries(JSON.parse(readFileSync(new URL('vercel.json', R))).headers[0].headers.map(h => [h.key, h.value]))
createServer(async (q, r) => {
  const chemin = q.url.split('?')[0]
  if (chemin === '/api') {
    const corps = []; for await (const x of q) corps.push(x)
    const h = new Headers(Object.entries(q.headers)); h.set('x-real-ip', q.headers['x-test-ip'] ?? '127.0.0.1')
    const s = await (q.method === 'POST' ? POST : GET)(new Request('http://localhost/api', { method: q.method, headers: h, ...(q.method === 'POST' && { body: Buffer.concat(corps) }) }))
    r.writeHead(s.status, { ...entetes, ...Object.fromEntries(s.headers) }); return r.end(await s.text())
  }
  try { const f = chemin === '/' ? 'index.html' : chemin.slice(1); if (f.includes('..')) throw 0; const b = readFileSync(new URL('public/' + f, R)); r.writeHead(200, { ...entetes, 'Content-Type': T[f.split('.').pop()] }); r.end(b) } catch { r.writeHead(404); r.end() }
}).listen(+process.env.PORT || 3000, () => console.log('prêt'))
