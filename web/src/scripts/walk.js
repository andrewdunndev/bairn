import { start } from '@dunn.dev/reference/folio/walk.js';
import { cabinet } from '../brand/cabinet.js';

document.querySelectorAll('.head-mark').forEach(m => cabinet(m, { still: true }));

start({
  figures: import.meta.glob('../figures/*.js'),
  kit: { cover: mount => cabinet(mount) },
});
