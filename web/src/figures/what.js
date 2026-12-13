/* what: one Famly post becomes files on your disk, its details written
   into them; Immich is an optional second home. A narrow screen gets the
   same parts stacked, so the figure fits its width. */

const WIDE = {
  famly: [24, 56, 170, 60], post: [24, 172, 170, 126], bairn: [262, 205, 136, 60],
  login: [[330, 205], [330, 86], [194, 86]], loginNote: [206, 76],
  rest: [[194, 235], [262, 235]], toDisk: [[398, 235], [432, 235]],
  zone: [432, 40, 264, 392], files: [452, 88],
  immich: [452, 468, 224, 44], toImmich: [[330, 265], [330, 490], [452, 490]],
};
const NARROW = {
  famly: [10, 4, 170, 50], post: [10, 84, 170, 110], bairn: [232, 112, 126, 54],
  login: [[295, 112], [295, 29], [180, 29]], loginNote: [188, 20],
  rest: [[180, 139], [232, 139]], toDisk: [[295, 166], [295, 222]],
  zone: [10, 222, 344, 392], files: [24, 270],
  immich: [24, 640, 224, 44], toImmich: [[358, 139], [372, 139], [372, 662], [248, 662]],
};

export default function (mount, kit) {
  const alt = 'bairn logs in to Famly with GraphQL and reads a post from the REST feed: a photo or video with its caption, educator and date. It writes the files into a dated folder on your disk: the photo carries the details inside it as EXIF and XMP, and a video gets an .xmp sidecar beside it. A state file, kept in its own folder, records what is done. An optional dashed path uploads the files to your own Immich, tagged bairn.';
  const s = kit.svg(mount, 'What bairn keeps', alt);
  const f = kit.sheet(s, 1);
  const L = matchMedia('(max-width: 860px)').matches ? NARROW : WIDE;
  const [x, y] = L.files;

  f.part(...L.famly, 'Famly', 'nursery feed', { at: [0, 0.15] });
  f.part(...L.post, 'a post', ['photo or video', 'caption', 'educator', 'date'], { at: [0.05, 0.2] });
  f.flow(L.login, { at: [0.15, 0.35], faint: true });
  f.note(...L.loginNote, 'log in: GraphQL', { at: [0.2, 0.35], cls: 'lab lab-2' });

  f.part(...L.bairn, 'bairn', 'your machine', { hot: true, at: [0.2, 0.35] });
  f.flow(L.rest, { at: [0.3, 0.5], packet: 'REST' });

  f.zone(...L.zone, 'your disk', { at: [0.35, 0.5] });
  f.note(x, y, 'assets/<date>/', { at: [0.4, 0.55], cls: 'lab lab-2' });
  f.part(x, y + 14, 224, 64, 'photo.jpg', ['caption, educator, date', 'inside, as EXIF and XMP'], { at: [0.5, 0.65] });
  f.part(x, y + 94, 224, 44, 'clip.mp4', null, { at: [0.55, 0.7] });
  f.part(x, y + 146, 224, 64, 'clip.xmp', ['sidecar beside the video', 'caption, educator, date'], { at: [0.6, 0.75] });
  f.note(x, y + 246, 'state folder', { at: [0.62, 0.77], cls: 'lab lab-2' });
  f.part(x, y + 260, 224, 52, 'state.json', 'what is done', { at: [0.65, 0.8] });
  f.flow(L.toDisk, { at: [0.45, 0.6] });

  f.part(...L.immich, 'Immich', 'optional, tagged bairn', { ghost: true, at: [0.75, 0.9] });
  f.flow(L.toImmich, { at: [0.75, 1], faint: true });

  return { n: 1, update: f.update, alt: alt };
}
