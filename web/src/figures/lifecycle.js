/* lifecycle: where one photo is at each step, and what the state file
   says about it. Steps: log in, fetch, Immich, verify, prune, undo. */

export default function (mount, kit) {
  const alt = 'Famly, bairn and Immich across the top, your disk below. Logging in saves a session file. Fetch reads the REST feed and saves photo.jpg; the state file marks it saved. With Immich set, the photo is uploaded and tagged bairn. Verify asks Immich whether it holds the same bytes. Prune deletes the copy on disk and keeps the one in Immich. Undo queues the photo again and fetch downloads it from Famly, under the same Immich asset.';
  const s = kit.svg(mount, 'The lifecycle of one photo', alt);
  const f = kit.sheet(s, 6);
  const always = { at: [-1, 0] };

  f.part(24, 40, 150, 60, 'Famly', 'nursery feed', always);
  f.part(285, 40, 160, 60, 'bairn', 'your machine', { hot: true, ...always });
  f.part(546, 40, 150, 60, 'Immich', 'optional', { ghost: true, ...always, until: 3 });
  f.part(546, 40, 150, 60, 'Immich', 'tagged bairn', { from: 3 });

  f.zone(190, 150, 340, 214, 'your disk', always);
  f.part(210, 190, 130, 44, 'session.json', null, { from: 1 });
  f.part(210, 256, 300, 80, '', null, always);
  f.note(230, 286, 'state.json', always);

  /* 1 log in */
  f.flow([[285, 70], [174, 70]], { from: 1, until: 2, packet: 'log in' });
  f.flow([[300, 100], [300, 190]], { from: 1, until: 2 });
  f.note(230, 314, 'no files yet', { from: 1, until: 2, cls: 'lab lab-2' });

  /* 2 fetch: the photo lands on disk */
  f.flow([[174, 70], [285, 70]], { from: 2, until: 3, packet: 'REST' });
  f.flow([[420, 100], [420, 190]], { from: 2, until: 3 });
  f.part(360, 190, 150, 44, 'photo.jpg', null, { from: 2, until: 5 });
  f.note(230, 314, 'photo.jpg: saved', { from: 2, until: 3, cls: 'lab lab-2' });

  /* 3 Immich: the same file uploaded */
  f.flow([[510, 212], [556, 212]], { from: 3, until: 4 });
  f.part(556, 190, 140, 44, 'photo.jpg', null, { from: 3 });
  f.note(230, 314, 'photo.jpg: uploaded', { from: 3, until: 4, cls: 'lab lab-2' });

  /* 4 verify: same bytes, same asset, not in the trash */
  f.flow([[445, 70], [546, 70]], { from: 4, until: 5, packet: 'check' });
  f.note(556, 258, 'same bytes', { from: 4, until: 5, cls: 'lab lab-2' });
  f.note(230, 314, 'photo.jpg: verified', { from: 4, until: 5, cls: 'lab lab-2' });

  /* 5 prune: asks Immich again, then deletes the disk copy */
  f.flow([[445, 70], [546, 70]], { from: 5, until: 6, packet: 'ask' });
  f.part(360, 190, 150, 44, 'photo.jpg', 'deleted here', { from: 5, until: 6, ghost: true });
  f.note(230, 314, 'photo.jpg: pruned', { from: 5, until: 6, cls: 'lab lab-2' });

  /* 6 undo: queued again, fetched from Famly, nothing uploaded twice */
  f.flow([[174, 70], [285, 70]], { from: 6, packet: 'retry' });
  f.flow([[420, 100], [420, 190]], { from: 6 });
  f.part(360, 190, 150, 44, 'photo.jpg', null, { from: 6 });
  f.note(230, 314, 'photo.jpg: saved, same asset', { from: 6, cls: 'lab lab-2' });

  /* the six steps, each shaded at its own */
  ['log in', 'fetch', 'Immich', 'verify', 'prune', 'undo'].forEach((t, k) => {
    f.part(24 + k * 114, 428, 102, 44, t, null, { tone: k + 1, ...always });
    kit.dim.nb(s, 24 + k * 114, 428, k + 1);
  });

  return { n: 6, update: f.update, enter: f.enter, exit: f.exit, alts: [
    'bairn logs in to Famly and saves a session file on your disk. The state file has no files yet.',
    'Fetch reads the REST feed and saves photo.jpg in a dated folder on your disk. The state file marks it saved.',
    'With Immich set, the same photo is uploaded to Immich and tagged bairn. The state file marks it uploaded.',
    'Verify asks Immich whether it holds the same bytes under the same asset, outside the trash. The state file marks it verified.',
    'Prune asks Immich again, then deletes the copy on disk. The copy in Immich stays. The state file marks it pruned.',
    alt,
  ] };
}
