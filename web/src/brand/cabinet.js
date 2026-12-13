/* cabinet: the cover drawing, a card-index cabinet kept at home with one
   drawer pulled out. The cards drop into the drawer once; the one in moss
   lands last. Reduced motion, print and a narrow screen show the filed
   drawer. */
import * as iso from '@dunn.dev/reference/folio/iso.js';
import { win, outCubic } from '@dunn.dev/reference/folio/motion.js';

const STATIC = matchMedia('print, (prefers-reduced-motion: reduce), (max-width: 860px)');
const ALT = 'A card-index cabinet of six drawers on a plinth, drawn in isometric. The top right drawer is pulled out and holds a row of cards; one card, in moss green, stands taller than the rest.';
const P = 84; /* how far the open drawer is pulled out */

export function cabinet(mount, { still = false } = {}) {
  const { el, box } = iso;
  const cam = iso.camera({ ox: 0, oy: 0, k: 1 });
  const svg = el('svg', { role: 'img', 'aria-label': ALT, class: 'cabinet' });
  mount.replaceChildren(svg);
  const g = el('g', {}, svg);
  const put = o => g.appendChild(box(cam, o));

  const cast = pts => el('polygon', { points: pts.map(cam.pt).join(' '), class: 'cab-cast' }, g);
  g.appendChild(iso.plate(cam, { x: -16, y: -16, w: 212, d: 152 }));
  cast([[0, 100, 0], [100, 100, 0], [88, 136, 0], [-12, 136, 0], [-12, 16, 0], [0, 0, 0]]);
  put({ x: 4, y: 4, z: 0, w: 92, d: 112, h: 8 });
  put({ x: 0, y: 0, z: 8, w: 100, d: 120, h: 150 });

  /* six drawer fronts with their pulls; the open one leaves a dark slot */
  for (const y of [6, 63]) for (const z of [14, 62, 110]) {
    if (y === 6 && z === 110) continue;
    put({ x: 100, y, z, w: 3, d: 51, h: 42 });
    /* the open drawer shades the front below it */
    if (y === 6 && z === 62) cast([[103, 6, 104], [103, 57, 104], [103, 57, 80], [103, 6, 92]]);
    put({ x: 103, y: y + 18, z: z + 28, w: 3, d: 15, h: 5 });
  }
  const slot = [[100, 6, 110], [100, 57, 110], [100, 57, 152], [100, 6, 152]].map(cam.pt).join(' ');
  el('polygon', { points: slot, class: 'cab-slot' }, g);

  /* the open drawer: floor and far wall, the cards, near wall, front */
  put({ x: 100, y: 8, z: 108, w: P, d: 47, h: 2 });
  put({ x: 100, y: 8, z: 110, w: P, d: 2, h: 20 });
  const cards = [0, 1, 2, 3, 4, 5, 6].map(i => {
    const c = box(cam, { x: 108 + i * 10, y: 13, z: 110, w: 2, d: 37, h: i === 4 ? 52 : 36, cls: i === 4 ? 'moss' : '' });
    g.appendChild(c);
    return c;
  });
  /* the one brand colour travels with the drawing, as a mark carries its own */
  for (const face of cards[4].querySelectorAll('polygon')) {
    face.style.fill = face.matches(':nth-of-type(1)') ? '#3e5637' : face.matches(':nth-of-type(2)') ? '#34482e' : '#4a6741';
  }
  put({ x: 100, y: 53, z: 110, w: P, d: 2, h: 20 });
  put({ x: 100 + P, y: 6, z: 108, w: 3, d: 51, h: 44 });
  put({ x: 103 + P, y: 24, z: 138, w: 3, d: 15, h: 5 });

  /* the frame, from the outermost corners: the plate, the carcass top and
     the open drawer, so a hidden mount still gets its viewBox */
  const corners = [[-16, -16, 0], [196, -16, 0], [196, 136, 0], [-16, 136, 0],
    [0, 0, 158], [100, 0, 158], [0, 120, 158], [100 + P + 3, 6, 152], [100 + P + 3, 57, 152], [148, 13, 162]];
  const xs = corners.map(c => cam.project(...c)[0]), ys = corners.map(c => cam.project(...c)[1]), pad = 6;
  const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad;
  svg.setAttribute('viewBox', [x0, y0, Math.max(...xs) + pad - x0, Math.max(...ys) + pad - y0].map(v => +v.toFixed(1)).join(' '));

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
