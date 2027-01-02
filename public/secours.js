// Si l'application ne s'ouvre pas, l'écran le dit au lieu de rester vide. Écrit simplement pour les vieux navigateurs.
(function () {
  var detail = '', vue, debut
  // Relance après une mise à jour : on remet tout de suite l'écran que la personne regardait, le temps de recharger.
  try {
    var s = JSON.parse(sessionStorage.getItem('ecran')); sessionStorage.removeItem('ecran')
    if (s && s.page === location.hash) {
      window.reprise = s
      var o = new MutationObserver(function () { // dès que la page existe, avant son premier affichage
        if (!document.getElementById('toast')) return
        o.disconnect(); vue = document.getElementById('view'); debut = vue.innerHTML
        vue.innerHTML = s.html; vue.className = s.style
        var z = vue.querySelector('.scr'), l = vue.querySelector('.file'); if (z) z.scrollTop = s.haut; if (l) l.scrollLeft = s.gauche
      })
      o.observe(document.documentElement, { childList: true, subtree: true })
    }
  } catch (e) {}
  window.addEventListener('error', function (e) { if (e.message && !detail) detail = e.message + ' (' + String(e.filename).split('/').pop() + ':' + e.lineno + ')' })
  var en = false; try { en = localStorage.langue === 'en' } catch (e) {}
  setTimeout(function () {
    if (window.reprise && vue) vue.innerHTML = debut // l'application n'a pas pris le relais
    var z = document.getElementById('ouverture'); if (!z) return
    z.querySelector('p').textContent = (en ? 'The app won\'t open. ' : 'L\'application ne s\'ouvre pas. ') + (detail ? (en ? 'Detail to send us: ' : 'Détail à nous envoyer : ') + detail : en ? 'Check your network, then try again.' : 'Vérifie ton réseau, puis réessaie.')
    var b = document.createElement('button'); b.className = 'go'; b.textContent = en ? 'Try again' : 'Réessayer'
    b.onclick = function () {
      var r = function () { location.reload() }
      if (!window.caches) return r()
      caches.keys().then(function (l) { return Promise.all(l.map(function (k) { return caches.delete(k) })) }).then(r, r)
    }
    z.appendChild(b)
  }, 16000)
})()
