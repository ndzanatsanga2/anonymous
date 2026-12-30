// Si l'application ne s'ouvre pas, l'écran le dit au lieu de rester vide. Écrit simplement pour les vieux navigateurs.
(function () {
  var detail = ''
  window.addEventListener('error', function (e) { if (e.message && !detail) detail = e.message + ' (' + String(e.filename).split('/').pop() + ':' + e.lineno + ')' })
  setTimeout(function () {
    var z = document.getElementById('ouverture'); if (!z) return
    z.querySelector('p').textContent = 'L\'application ne s\'ouvre pas. ' + (detail ? 'Détail à nous envoyer : ' + detail : 'Vérifie ton réseau, puis réessaie.')
    var b = document.createElement('button'); b.className = 'go'; b.textContent = 'Réessayer'
    b.onclick = function () {
      var r = function () { location.reload() }
      if (!window.caches) return r()
      caches.keys().then(function (l) { return Promise.all(l.map(function (k) { return caches.delete(k) })) }).then(r, r)
    }
    z.appendChild(b)
  }, 16000)
})()
