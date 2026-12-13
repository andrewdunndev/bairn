/* lifecycle: where one photo is at each step, and what the state file
   says about it. Steps: log in, fetch, Immich, verify, prune, undo.
   A narrow screen gets the same parts stacked, so a still fits its width. */

const WIDE = {
  famly: [24, 40, 150, 60], bairn: [285, 40, 160, 60], immich: [546, 40, 150, 60],
  zone: [190, 150, 340, 214], session: [210, 190, 130, 44], photo: [360, 190, 150, 44],
  state: [210, 256, 300, 80], held: [556, 190, 140, 44], same: [556, 258, 'start'],
  toFamly: [[285, 70], [174, 70]], toSession: [[300, 100], [300, 190]], toPhoto: [[420, 100], [420, 190]],
  upload: [[510, 212], [556, 212]], toImmich: [[445, 70], [546, 70]],
  tile: k => [24 + k * 114, 428, 102, 44],
};
const NARROW = {
  famly: [10, 4, 148, 50], bairn: [116, 130, 150, 50], immich: [224, 4, 148, 50],
  zone: [10, 190, 362, 196], session: [24, 232, 150, 40], photo: [208, 232, 150, 40],
  state: [24, 290, 334, 80], held: [224, 60, 148, 40], same: [300, 118, 'end'],
  toFamly: [[116, 155], [70, 155], [70, 54]], toSession: [[140, 180], [140, 232]], toPhoto: [[236, 180], [236, 232]],
  upload: [[340, 232], [340, 100]], toImmich: [[266, 155], [312, 155], [312, 100]],
  tile: k => [10 + (k % 3) * 125, 410 + Math.floor(k / 3) * 56, 112, 40],
};

export default function (mount, kit) {
  const alt = 'Famly, bairn and Immich, with your disk below. The first login saves a device id in a session file. Fetch reads the REST feed and saves photo.jpg; the state file marks it saved. With Immich set, the photo is uploaded and tagged bairn. Verify asks Immich whether it holds the same bytes. Prune with --apply deletes the copy on disk and keeps the one in Immich. Undo queues the photo again and fetch downloads it from Famly, under the same Immich asset.';
  const s = kit.svg(mount, 'The lifecycle of one photo', alt);
  const f = kit.sheet(s, 6);
  const L = matchMedia('(max-width: 860px)').matches ? NARROW : WIDE;
  const always = { at: [-1, 0] };
  const back = pts => [...pts].reverse();
  const status = (str, o) => f.note(L.state[0] + 20, L.state[1] + 58, str, { ...o, cls: 'lab lab-2' });

  f.part(...L.famly, 'Famly', 'nursery feed', always);
  f.part(...L.bairn, 'bairn', 'your machine', { hot: true, ...always });
  f.part(...L.immich, 'Immich', 'optional', { ghost: true, ...always, until: 3 });
  f.part(...L.immich, 'Immich', 'tagged bairn', { from: 3 });

  f.zone(...L.zone, 'your disk', always);
  f.part(...L.session, 'session.json', null, { from: 1 });
  f.part(...L.state, '', null, always);
  f.note(L.state[0] + 20, L.state[1] + 30, 'state.json', always);

  /* 1 log in */
  f.flow(L.toFamly, { from: 1, until: 2, packet: 'log in' });
  f.flow(L.toSession, { from: 1, until: 2 });
  status('no files yet', { from: 1, until: 2 });

  /* 2 fetch: the photo lands on disk */
  f.flow(back(L.toFamly), { from: 2, until: 3, packet: 'REST' });
  f.flow(L.toPhoto, { from: 2, until: 3 });
  f.part(...L.photo, 'photo.jpg', null, { from: 2, until: 5 });
  status('photo.jpg: saved', { from: 2, until: 3 });

  /* 3 Immich: the same file uploaded */
  f.flow(L.upload, { from: 3, until: 4 });
  f.part(...L.held, 'photo.jpg', null, { from: 3 });
  status('photo.jpg: uploaded', { from: 3, until: 4 });

  /* 4 verify: same bytes, same asset, not in the trash */
  f.flow(L.toImmich, { from: 4, until: 5, packet: 'check' });
  f.note(L.same[0], L.same[1], 'same bytes', { from: 4, until: 5, cls: 'lab lab-2', anchor: L.same[2] });
  status('photo.jpg: verified', { from: 4, until: 5 });

  /* 5 prune --apply: asks Immich again, then deletes the disk copy */
  f.flow(L.toImmich, { from: 5, until: 6, packet: 'ask' });
  f.part(...L.photo, 'photo.jpg', '--apply deletes', { from: 5, until: 6, ghost: true });
  status('photo.jpg: pruned', { from: 5, until: 6 });

  /* 6 undo: queued again, fetched from Famly, nothing uploaded twice */
  f.flow(back(L.toFamly), { from: 6, packet: 'retry' });
  f.flow(L.toPhoto, { from: 6 });
  f.part(...L.photo, 'photo.jpg', null, { from: 6 });
  status('photo.jpg: saved, same asset', { from: 6 });

  /* the six steps, each shaded at its own */
  ['log in', 'fetch', 'Immich', 'verify', 'prune', 'undo'].forEach((t, k) => {
    const [x, y, w, h] = L.tile(k);
    f.part(x, y, w, h, t, null, { tone: k + 1, ...always });
    kit.dim.nb(s, x, y, k + 1);
  });

  return { n: 6, update: f.update, enter: f.enter, exit: f.exit, alts: [
    'bairn logs in to Famly, and the first login saves a device id in a session file on your disk. The state file has no files yet.',
    'Fetch reads the REST feed and saves photo.jpg in a dated folder on your disk. The state file marks it saved.',
    'With Immich set, the same photo is uploaded to Immich and tagged bairn. The state file marks it uploaded.',
    'Verify asks Immich whether it holds the same bytes under the same asset, outside the trash. The state file marks it verified.',
    'Prune with --apply asks Immich again, then deletes the copy on disk. The copy in Immich stays. The state file marks it pruned.',
    'Repair queues the pruned photo again and the retry downloads it from Famly to your disk. The copy in Immich stays the same asset. The state file marks it saved.',
  ] };
}
