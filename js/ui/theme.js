// Light/dark UI theme. The page sets data-theme before first paint; this wires the rail toggle.
// With no saved choice the theme follows the system setting, live.
import { $ } from '../shared/dom.js';

const KEY = 'mandrel:theme';
const media = matchMedia('(prefers-color-scheme: dark)');

function saved() {
  try {
    const t = localStorage.getItem(KEY);
    return t === 'light' || t === 'dark' ? t : null;
  } catch { return null; }
}

function apply(theme) {
  document.documentElement.dataset.theme = theme;
  const label = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
  const btn = $('theme-btn');
  btn.title = label;
  btn.setAttribute('aria-label', label);
}

export function initTheme() {
  apply(saved() || (media.matches ? 'dark' : 'light'));
  $('theme-btn').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    // Choosing the system's own theme clears the override, so the app follows the system again.
    try {
      if (next === (media.matches ? 'dark' : 'light')) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, next);
    } catch { /* not critical */ }
    // Cross-fade where the browser can.
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.startViewTransition(() => apply(next));
    } else apply(next);
  });
  media.addEventListener('change', (e) => {
    if (!saved()) apply(e.matches ? 'dark' : 'light');
  });
}
