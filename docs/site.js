'use strict';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* The page is published with the newest release in it, by .github/workflows/site.yml. This only helps in the
   minutes before that. GitHub answers 60 times an hour for one internet address, so it must never be needed. */
const KINDS = { setup: /-setup\.exe$/, msi: /\.msi$/, portable: /-portable\.zip$/, sums: /^SHA256SUMS\.txt$/ };

async function latest() {
  const key = 'forge-release';
  try {
    const kept = JSON.parse(sessionStorage.getItem(key));
    if (kept && Date.now() - kept.at < 600_000) return kept.release;
  } catch {}
  const answer = await fetch('https://api.github.com/repos/MRS028/Forge-IDE-Releases/releases/latest');
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status}`);
  const r = await answer.json();
  const release = {
    tag: r.tag_name, page: r.html_url, date: r.published_at, notes: r.body ?? '',
    files: r.assets.map((a) => ({ name: a.name, size: a.size, url: a.browser_download_url })),
  };
  try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), release })); } catch {}
  return release;
}

/** Text with **bold** and `code`, built without HTML from outside. */
function inline(text) {
  return text.split(/(\*\*.+?\*\*|`.+?`)/).map((part) => {
    const tag = part.startsWith('**') ? 'strong' : part.startsWith('`') ? 'code' : null;
    if (!tag) return part;
    const el = document.createElement(tag);
    el.textContent = part.replace(/^(\*\*|`)|(\*\*|`)$/g, '');
    return el;
  });
}

function show(r) {
  const day = $('[data-date]');
  if (!(Date.parse(r.date) > Date.parse(day.dateTime))) return;
  const files = Object.entries(KINDS).map(([kind, name]) => [kind, r.files.find((f) => name.test(f.name))]);
  // Until all files of a new version are there, the page keeps the one it names.
  if (files.some(([, file]) => !file)) return;
  for (const [kind, file] of files) {
    $$(`[data-file="${kind}"]`).forEach((a) => (a.href = file.url));
    $$(`[data-size="${kind}"]`).forEach((el) => (el.textContent = `${(file.size / 1e6).toFixed(1)} MB`));
  }
  $$('[data-version]').forEach((el) => (el.textContent = r.tag.replace(/^v/, '')));
  day.dateTime = r.date;
  day.textContent = new Date(r.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  $('[data-release]').href = r.page;
  const notes = r.notes.split(/\r?\n/).filter((l) => /^[-*] /.test(l)).slice(0, 5);
  if (notes.length) {
    $('[data-notes]').replaceChildren(...notes.map((line) => {
      const li = document.createElement('li');
      li.append(...inline(line.slice(2)));
      return li;
    }));
  }
}
latest().then(show).catch(() => {});

if (!/Windows/.test(navigator.userAgent)) $('.elsewhere').hidden = false;

/* Tabs */
const tabs = $$('[role="tab"]');
function pick(tab) {
  for (const t of tabs) {
    const on = t === tab;
    t.setAttribute('aria-selected', on);
    t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
  }
}
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => pick(tab));
  tab.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = tabs[(i + step + tabs.length) % tabs.length];
    pick(next);
    next.focus();
  });
});

/* Themes: the old picture stays until the new one is there. */
const themed = $('.themed');
const themes = $$('[data-theme]');
themes.forEach((b) =>
  b.addEventListener('click', async () => {
    themes.forEach((t) => t.setAttribute('aria-pressed', t === b));
    const next = new Image();
    next.src = `img/theme-${b.dataset.theme}-l.webp`;
    await next.decode().catch(() => {});
    if (b.getAttribute('aria-pressed') !== 'true') return;
    themed.src = next.src;
    themed.alt = `Forge IDE in the theme ${b.textContent}.`;
    themed.parentElement.dataset.zoom = `theme-${b.dataset.theme}`;
  }),
);

/* Enlarged screenshots */
const zoom = $('.zoom');
$$('[data-zoom]').forEach((b) =>
  b.addEventListener('click', () => {
    const big = $('img', zoom);
    big.src = `img/${b.dataset.zoom}-l.webp`;
    big.alt = $('img', b).alt;
    zoom.showModal();
  }),
);
zoom.addEventListener('click', () => zoom.close());

/* The bars are drawn when they come into view. */
const chart = $('.chart');
if (!still && 'IntersectionObserver' in window) {
  chart.classList.add('wait');
  new IntersectionObserver(([e], o) => {
    if (!e.isIntersecting) return;
    chart.classList.remove('wait');
    o.disconnect();
  }, { threshold: 0.3 }).observe(chart);
}

/* Heated steel: a torch passes behind the screenshot once and leaves its colours. The pointer heats it too. */
(() => {
  const hero = $('.hero');
  const canvas = $('.heat');
  const ctx = canvas.getContext('2d');
  const CELL = 12;
  const STOPS = [
    [0, 28, 34, 41], [0.16, 38, 45, 53], [0.34, 190, 152, 84], [0.48, 184, 114, 62],
    [0.63, 128, 78, 112], [0.77, 96, 84, 150], [0.9, 56, 104, 150], [1, 118, 164, 190],
  ];
  const ramp = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    const k = Math.max(1, STOPS.findIndex((s) => s[0] >= t));
    const [a, b] = [STOPS[k - 1], STOPS[k]];
    const f = (t - a[0]) / (b[0] - a[0]);
    for (let c = 0; c < 3; c++) ramp[i * 3 + c] = a[c + 1] + (b[c + 1] - a[c + 1]) * f;
  }

  let w, h, rest, tint, image, copy, seam, sweep = still ? 2 : -0.1, timer = 0, visible = true;

  function measure() {
    const box = hero.getBoundingClientRect();
    const nw = Math.ceil(box.width / CELL), nh = Math.ceil(box.height / CELL);
    const shot = $('.hero-shot').getBoundingClientRect();
    const text = $('.hero-copy').getBoundingClientRect();
    copy = { right: (text.right - box.left) / CELL + 2, bottom: (text.bottom - box.top) / CELL - 2 };
    if (nw === w && nh === h) return;
    [w, h] = [nw, nh];
    canvas.width = w;
    canvas.height = h;
    image = ctx.createImageData(w, h);
    tint = new Float32Array(w * h);
    rest = new Float32Array(w * h);
    seam = (shot.top - box.top + shot.height * 0.42) / CELL;
    const spread = (shot.height * 0.36) / CELL;
    for (let x = 0; x < w; x++) {
      const wave = 1 + 0.1 * Math.sin(x * 0.11) + 0.06 * Math.sin(x * 0.27 + 2);
      for (let y = 0; y < h; y++) {
        const d = (y - seam) / (spread * wave);
        rest[y * w + x] = Math.exp(-d * d * 1.05);
      }
    }
    if (sweep > 1) tint.set(rest);
  }

  function frame() {
    timer = 0;
    let busy = false;
    if (sweep < 1.15) {
      sweep += 0.014;
      busy = true;
    }
    const front = sweep * w;
    for (let i = 0, y = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        const goal = x < front ? rest[i] * Math.min(1, (front - x) / (w * 0.09)) : 0;
        const gap = goal - tint[i];
        if (gap > 0.002 || gap < -0.002) {
          tint[i] += gap * (gap > 0 ? 0.4 : 0.022);
          busy = true;
        }
        const c = ((Math.min(1, tint[i]) * 255) | 0) * 3;
        image.data[i * 4] = ramp[c];
        image.data[i * 4 + 1] = ramp[c + 1];
        image.data[i * 4 + 2] = ramp[c + 2];
        image.data[i * 4 + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    if (busy) wake();
  }
  // Nothing is drawn while the steel is at rest or out of sight.
  function wake() {
    if (!timer && visible) timer = requestAnimationFrame(frame);
  }

  measure();
  wake();
  new ResizeObserver(() => { measure(); wake(); }).observe(hero);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); }).observe(hero);

  if (!still && matchMedia('(hover: hover)').matches) {
    hero.addEventListener('pointermove', (e) => {
      const box = hero.getBoundingClientRect();
      const px = (e.clientX - box.left) / CELL, py = (e.clientY - box.top) / CELL;
      const R = 11;
      for (let y = Math.max(0, (py - R * 2) | 0); y < Math.min(h, py + R * 2); y++) {
        for (let x = Math.max(0, (px - R * 2) | 0); x < Math.min(w, px + R * 2); x++) {
          // The text stays on cold steel, so it can be read.
          const near = Math.max(x - copy.right, y - copy.bottom);
          if (near < 0) continue;
          const d2 = ((x - px) ** 2 + (y - py) ** 2) / (R * R);
          const heat = Math.exp(-d2 * 1.6) * 0.95 * Math.min(1, near / 6);
          const i = y * w + x;
          if (heat > tint[i]) tint[i] += (heat - tint[i]) * 0.35;
        }
      }
      wake();
    });
  }

  /* Brushed metal: one pixel high lines */
  const g = document.createElement('canvas');
  g.width = 256;
  g.height = 256;
  const gc = g.getContext('2d');
  for (let y = 0; y < 256; y++) {
    for (let x = 60 + Math.random() * 100, end = x + 256; x < end - 40; ) {
      const len = 40 + Math.random() * 160;
      const v = 90 + Math.random() * 76;
      gc.fillStyle = `rgb(${v},${v},${v})`;
      // Drawn twice, so that the lines go on where the picture repeats.
      gc.fillRect(x, y, len, 1);
      gc.fillRect(x - 256, y, len, 1);
      x += len;
    }
  }
  $('.grain').style.backgroundImage = `url(${g.toDataURL()})`;
})();
