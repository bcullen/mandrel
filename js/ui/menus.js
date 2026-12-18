// Dropdown menus in the top bar: the button toggles the menu, Esc or a click elsewhere closes it,
// arrow keys move between its items, and choosing an item closes it.
const menus = [];

function close(entry, { focusButton = false } = {}) {
  entry.menu.hidden = true;
  entry.button.setAttribute('aria-expanded', 'false');
  if (focusButton) entry.button.focus();
}

const items = (menu) => [...menu.querySelectorAll('[role="menuitem"]:not(:disabled)')];

export function initMenu(button, menu) {
  const entry = { button, menu };
  menus.push(entry);
  button.addEventListener('click', () => {
    const open = menu.hidden;
    for (const m of menus) close(m);
    if (open) {
      menu.hidden = false;
      button.setAttribute('aria-expanded', 'true');
      items(menu)[0]?.focus();
    }
  });
  menu.addEventListener('click', (e) => {
    if (e.target.closest('[role="menuitem"]')) close(entry);
  });
  menu.addEventListener('keydown', (e) => {
    const list = items(menu);
    const i = list.indexOf(document.activeElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close(entry, { focusButton: true });
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      list[(i + step + list.length) % list.length]?.focus();
    } else if (e.key === 'Tab') {
      close(entry);
    }
  });
}

document.addEventListener('pointerdown', (e) => {
  for (const m of menus) {
    if (!m.menu.hidden && !m.menu.contains(e.target) && !m.button.contains(e.target)) close(m);
  }
});
