/* what: one Famly post becomes files on your disk, its details written
   into them; Immich is an optional second home. */

export default function (mount, kit) {
  const alt = 'bairn logs in to Famly with GraphQL and reads a post from the REST feed: a photo or video with its caption, educator and date. It writes the files into a dated folder on your disk: the photo carries the details inside it as EXIF and XMP, and a video gets an .xmp sidecar beside it. A state file records what is done. An optional dashed path uploads the files to your own Immich, tagged bairn.';
  const s = kit.svg(mount, 'What bairn keeps', alt);
  const f = kit.sheet(s, 1);

  f.part(24, 56, 170, 60, 'Famly', 'nursery feed', { at: [0, 0.15] });
  f.part(24, 172, 170, 126, 'a post', ['photo or video', 'caption', 'educator', 'date'], { at: [0.05, 0.2] });
  f.flow([[330, 205], [330, 86], [194, 86]], { at: [0.15, 0.35], faint: true });
  f.note(206, 76, 'log in: GraphQL', { at: [0.2, 0.35], cls: 'lab lab-2' });

  f.part(262, 205, 136, 60, 'bairn', 'your machine', { hot: true, at: [0.2, 0.35] });
  f.flow([[194, 235], [262, 235]], { at: [0.3, 0.5], packet: 'REST' });

  f.zone(432, 40, 264, 352, 'your disk', { at: [0.35, 0.5] });
  f.note(452, 88, 'assets/<date>/', { at: [0.4, 0.55], cls: 'lab lab-2' });
  f.part(452, 102, 224, 64, 'photo.jpg', ['caption, educator, date', 'inside, as EXIF and XMP'], { at: [0.5, 0.65] });
  f.part(452, 182, 224, 44, 'clip.mp4', null, { at: [0.55, 0.7] });
  f.part(452, 234, 224, 64, 'clip.xmp', ['sidecar beside the video', 'caption, educator, date'], { at: [0.6, 0.75] });
  f.part(452, 318, 224, 52, 'state.json', 'what is done', { at: [0.65, 0.8] });
  f.flow([[398, 235], [432, 235]], { at: [0.45, 0.6] });

  f.part(452, 428, 224, 60, 'Immich', 'optional, tagged bairn', { ghost: true, at: [0.75, 0.9] });
  f.flow([[330, 265], [330, 458], [452, 458]], { at: [0.75, 1], faint: true });

  return { n: 1, update: f.update, alt };
}
