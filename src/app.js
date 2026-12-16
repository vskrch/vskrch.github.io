// Progressive enhancement: category filter and screenshot switcher. The page is complete without this.
(() => {
  const cards = [...document.querySelectorAll('[data-card]')];
  const status = document.querySelector('[data-status]');
  const filters = document.querySelector('[data-filters]');

  if (filters) {
    filters.hidden = false;
    filters.addEventListener('click', (e) => {
      const chip = e.target.closest('button[data-cat]');
      if (!chip) return;
      const cat = chip.dataset.cat;
      for (const b of filters.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === chip));
      let shown = 0;
      for (const c of cards) {
        const on = !cat || c.dataset.category === cat;
        c.hidden = !on;
        if (on) shown++;
      }
      if (status) status.textContent = `${shown} ${shown === 1 ? 'project' : 'projects'}`;
    });
  }

  for (const card of cards) {
    const shots = card.querySelector('[data-shots]');
    const cover = card.querySelector('[data-cover]');
    if (!shots || !cover) continue;
    shots.hidden = false;
    shots.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-src]');
      if (!btn) return;
      cover.src = btn.dataset.src;
      cover.alt = btn.dataset.alt;
      for (const b of shots.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === btn));
    });
  }
})();
