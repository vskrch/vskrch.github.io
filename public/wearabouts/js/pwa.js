/* PWA: the offline copy, and the offer to change to a new version. The scope is this folder only, so the other apps on the site are not touched. */
(function () {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:' || location.hostname === '127.0.0.1') return; /* the version on the person's own computer needs no offline copy */
  var asked = false;
  function offer(reg) {
    if (!reg.waiting || !navigator.serviceWorker.controller || document.getElementById('newver')) return;
    var d = document.createElement('div'), b = document.createElement('button'); d.id = 'newver'; d.setAttribute('role', 'status');
    d.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:60;display:flex;align-items:center;gap:12px;padding:8px 8px 8px 16px;border-radius:12px;background:#fff;color:#111;box-shadow:0 2px 14px rgba(0,0,0,.25);font-size:14px';
    b.type = 'button'; b.className = 'btn sm solid'; b.textContent = 'Reload'; d.append('A new version is ready. ', b);
    b.addEventListener('click', function () { asked = true; b.disabled = true; if (reg.waiting) reg.waiting.postMessage('use-new-version'); else location.reload(); });
    document.body.appendChild(d);
  }
  navigator.serviceWorker.addEventListener('controllerchange', function () { if (asked) { asked = false; location.reload(); } });
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (reg) {
      offer(reg);
      reg.addEventListener('updatefound', function () { var w = reg.installing; if (w) w.addEventListener('statechange', function () { if (w.state === 'installed') offer(reg); }); });
      /* an installed app can stay open for days: look again when it comes back to the front */
      document.addEventListener('visibilitychange', function () { if (!document.hidden) reg.update().catch(function () {}); });
    }).catch(function () {});
  });
})();
