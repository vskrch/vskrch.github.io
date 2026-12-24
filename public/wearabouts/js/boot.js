/* the fonts are in the page (r86). window.__fontsIn and the event 'fontsin' tell the page that they are ready to measure with; window.__fontsOver and
   'fontsover' tell it that the browser did not make them ready within 0.9 s (the page then measures with the fallback type). */
(function () {
  function over() { if (window.__fontsIn || window.__fontsOver) return; window.__fontsOver = true; try { window.dispatchEvent(new Event('fontsover')); } catch (e) {} }
  function inNow() { if (window.__fontsIn) return; window.__fontsIn = true; try { window.dispatchEvent(new Event('fontsin')); } catch (e) {} }
  try { Promise.all([document.fonts.load('400 25px "League Gothic"'), document.fonts.load('500 14px "Libre Franklin"'), document.fonts.load('600 14px "Libre Franklin"')]).then(inNow, over); } catch (e) { over(); }
  setTimeout(over, 900); })();
/* the start is watched from here, before any other code: a failure of a later script cannot leave an empty page without a word */
(function () { var first = '', done = false; function say() { if (done || !document.body || !document.body.classList.contains('booting')) return; done = true; document.body.classList.remove('booting');
    var d = document.createElement('div'); d.id = 'bootmsg'; d.setAttribute('role', 'alert'); d.textContent = 'The page did not start in the normal way. Close it and open it again.' + (first ? ' Reason: ' + first.slice(0, 200) : ' Reason: not known.'); document.body.appendChild(d); }
  /* after the start: the first fault of a script of this page is said one time (a fault of a picture or a font that did not load has no error object, and is not said) */
  var told = false; function late(e) { if (told || !e || !e.error || !document.body || document.body.classList.contains('booting') || document.getElementById('bootmsg')) return; told = true;
    var d = document.createElement('div'), s = document.createElement('span'), m = document.createElement('small'), b = document.createElement('button'); d.id = 'latemsg'; d.setAttribute('role', 'alert');
    s.textContent = 'A part of the page did not work just now. The rest still works.'; m.textContent = 'Reason: ' + String(e.message || e.error).slice(0, 200) + (e.lineno ? ' (line ' + e.lineno + ')' : ''); s.appendChild(m);
    b.type = 'button'; b.className = 'btn sm'; b.textContent = 'OK'; b.addEventListener('click', function () { d.remove(); }); d.appendChild(s); d.appendChild(b); document.body.appendChild(d); }
  window.addEventListener('error', function (e) { if (!first) first = String(e && e.message || 'a script failed') + (e && e.lineno ? ' (line ' + e.lineno + ')' : ''); setTimeout(say, 1500); late(e); });
  window.addEventListener('unhandledrejection', function (e) { if (!first) first = String(e && e.reason && (e.reason.message || e.reason) || 'a step failed'); });
  /* counted from the moment when every file has come: a slow connection is not a failure */
  window.addEventListener('load', function () { setTimeout(say, 8000); }); })();
