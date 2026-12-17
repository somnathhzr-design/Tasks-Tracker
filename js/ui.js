// js/ui.js
// Small screen helpers shared by the two screens (like a utility package in PL/SQL).

// Create an element: el('div', 'class names', 'text')
export function el(tag, className = '', text = '') {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== '') e.textContent = text;
  return e;
}

// Bottom-sheet popups: open one overlay element, close it, lock page scrolling meanwhile
export function openSheet(overlay) {
  overlay.hidden = false;
  document.body.classList.add('no-scroll');
}
export function closeSheet(overlay) {
  overlay.hidden = true;
  document.body.classList.remove('no-scroll');
}

// A short message at the bottom of the screen that fades away by itself
let toastTimer = null;
export function toast(text) {
  const t = document.getElementById('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

// Show an error message in a status line (or as a toast if no line is given)
export function showError(err, line) {
  console.error(err);
  if (line) { line.textContent = err.message; line.className = 'error'; } else toast(err.message);
}
