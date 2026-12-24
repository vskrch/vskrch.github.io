/* One design size. K = 1 on a phone and in a computer window up to 1440 x 860. A larger computer window shows the same page K times larger.
   Every px size of css/style.css is written as calc(var(--k) * Npx) by scripts/wearabouts.mjs when the site is built, so here only --k is set.
   This runs before the first picture, so the page never shows at a wrong size. kz=1.3: a fixed K, to look at it. */
(function () {
  /* under 1100 px the card stands at the side when the window is wide enough for the figure and the card side by side */
  window.__side = function () { try { var s = new URLSearchParams(location.search).get('side'); if (s === '0') return false; var w = innerWidth, h = innerHeight; return w < 1100 && (w >= 700 || (w >= 640 && w >= 1.25 * h)); } catch (e) { return false; } };
  try { if (window.__side()) document.documentElement.classList.add('side'); } catch (e) {}
  window.__kfor = function () { try { var z = +new URLSearchParams(location.search).get('kz'); if (z > 0) return z; var w = innerWidth, h = innerHeight,
    k = matchMedia('(max-width: 1099px)').matches ? 1 : Math.min(1.7, 1 + 0.7 * (Math.min(w / 1440, h / 860) - 1)); return Math.round(Math.max(1, k) * 20) / 20; } catch (e) { return 1; } };
  window.__kcss = function (k) { document.documentElement.style.setProperty('--k', String(k)); };
  window.__kcss(window.__kfor());
})();
