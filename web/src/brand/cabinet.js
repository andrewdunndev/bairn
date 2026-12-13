/* cabinet: the cover drawing, a card-index cabinet kept at home with one
   drawer pulled out. The cards drop into the drawer once; the one in moss
   lands last. Reduced motion, print and a narrow screen show the filed
   drawer. */
import * as iso from '@dunn.dev/reference/folio/iso.js';
import { win, outCubic } from '@dunn.dev/reference/folio/motion.js';

const STATIC = matchMedia('print, (prefers-reduced-motion: reduce), (max-width: 860px)');
const ALT = 'A card-index cabinet of six drawers on a plinth, drawn in isometric. The top drawer on the right is pulled out and holds a row of cards; one card, in moss green, stands taller than the rest.';
const P = 64; /* how far the open drawer is pulled out */

export function cabinet(mount, { still = false } = {}) {
  const { el, box } = iso;
  const cam = iso.camera({ ox: 0, oy: 0, k: 1 });
  const svg = el('svg', { role: 'img', 'aria-label': ALT, class: 'cabinet' });
  mount.replaceChildren(svg);
  const g = el('g', {}, svg);
  const put = o => g.appendChild(box(cam, o));

  g.appendChild(iso.plate(cam, { x: -16, y: -16, w: 212, d: 152 }));
  put({ x: 4, y: 4, z: 0, w: 92, d: 112, h: 8 });
  put({ x: 0, y: 0, z: 8, w: 100, d: 120, h: 150 });

  /* six drawer fronts with their pulls; the open one leaves a dark slot */
  for (const y of [6, 63]) for (const z of [14, 62, 110]) {
    if (y === 63 && z === 110) continue;
    put({ x: 100, y, z, w: 3, d: 51, h: 42 });
    put({ x: 103, y: y + 18, z: z + 28, w: 3, d: 15, h: 5 });
  }
  const slot = [[100, 63, 110], [100, 114, 110], [100, 114, 152], [100, 63, 152]].map(cam.pt).join(' ');
  el('polygon', { points: slot, class: 'cab-slot' }, g);

  /* the open drawer: floor and far wall, the cards, near wall, front */
  put({ x: 100, y: 65, z: 108, w: P, d: 47, h: 2 });
  put({ x: 100, y: 65, z: 110, w: P, d: 2, h: 20 });
  const cards = [0, 1, 2, 3, 4, 5, 6].map(i => {
    const c = box(cam, { x: 106 + i * 8, y: 70, z: 110, w: 2, d: 37, h: i === 4 ? 40 : 26, cls: i === 4 ? 'moss' : '' });
    g.appendChild(c);
    return c;
  });
  put({ x: 100, y: 110, z: 110, w: P, d: 2, h: 20 });
  put({ x: 100 + P, y: 63, z: 108, w: 3, d: 51, h: 44 });
  put({ x: 103 + P, y: 81, z: 138, w: 3, d: 15, h: 5 });

  const b = g.getBBox(), pad = 6;
  svg.setAttribute('viewBox', [b.x - pad, b.y - pad, b.width + 2 * pad, b.height + 2 * pad].map(v => +v.toFixed(1)).join(' '));

  if (still || STATIC.matches) return;
  /* the moss card lands last, from a little higher */
  const order = [0, 1, 2, 3, 5, 6, 4];
  const pose = p => order.forEach((i, k) => {
    const q = outCubic(win(p, k * 0.1, k * 0.1 + 0.4));
    const lift = i === 4 ? 90 : 60;
    cards[i].style.transform = q >= 1 ? '' : `translateY(${(-(1 - q) * lift).toFixed(1)}px)`;
    cards[i].style.opacity = q >= 1 ? '' : q.toFixed(3);
  });
  const ms = 1700;
  let t0 = null;
  const tick = now => {
    if (t0 === null) t0 = now;
    const p = STATIC.matches ? 1 : Math.min(1, (now - t0) / ms);
    pose(p);
    if (p < 1) requestAnimationFrame(tick);
  };
  pose(0);
  requestAnimationFrame(tick);
}
