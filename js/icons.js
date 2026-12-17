// js/icons.js
// Draws a Lucide icon from the small sprite in vendor/lucide/sprite.svg.
// Only the icons this app uses are in that file (licence: vendor/lucide/LICENSE).

const SPRITE = new URL('../vendor/lucide/sprite.svg', import.meta.url).href;

export function iconSvg(name, className = 'icon') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `${SPRITE}#${name}`);
  svg.appendChild(use);
  return svg;
}
