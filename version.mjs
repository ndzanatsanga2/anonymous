// Lancé à chaque mise en ligne : inscrit dans l'application la marque de sa version (calculée sur le contenu de public/).
// Les téléphones comparent cette marque pour savoir s'ils doivent se mettre à jour. En local, elle reste « locale ».
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
const R = new URL('public/', import.meta.url), h = createHash('sha256')
for (const f of readdirSync(R, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => (f.parentPath + '/' + f.name)).sort()) h.update(f.split('/public/').pop()).update(readFileSync(f))
const v = h.digest('hex').slice(0, 12)
for (const f of ['app.js', 'sw.js']) {
  const t = readFileSync(new URL(f, R), 'utf8').split("'version-locale'")
  if (t.length !== 2) throw Error('Marque de version introuvable dans ' + f)
  writeFileSync(new URL(f, R), t.join(`'version-${v}'`))
}
writeFileSync(new URL('version.json', R), JSON.stringify({ version: 'version-' + v }))
console.log('Version', v)
