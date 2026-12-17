import gifenc from 'gifenc';
import { PNG } from 'pngjs';

const { GIFEncoder, applyPalette, quantize } = gifenc;

const UNCHANGED_PIXEL = 255;
const PALETTE_SIZE_LEAVING_ONE_FOR_UNCHANGED_PIXELS = 255;
const FRAMES_SAMPLED_FOR_THE_SHARED_PALETTE = 6;

function sharedPalette(images) {
  const step = Math.max(1, Math.floor(images.length / FRAMES_SAMPLED_FOR_THE_SHARED_PALETTE));
  const sampled = images.filter((_, i) => i % step === 0).map((image) => image.data);
  const colors = quantize(new Uint8Array(Buffer.concat(sampled)), PALETTE_SIZE_LEAVING_ONE_FOR_UNCHANGED_PIXELS);
  while (colors.length <= UNCHANGED_PIXEL) colors.push([0, 0, 0]);
  return colors;
}

export function gifFrom(frames) {
  const images = frames.map((frame) => PNG.sync.read(frame.png));
  const { width, height } = images[0];
  const palette = sharedPalette(images);
  const usable = palette.slice(0, PALETTE_SIZE_LEAVING_ONE_FOR_UNCHANGED_PIXELS);
  const gif = GIFEncoder();
  let previous = null;
  images.forEach((image, i) => {
    const full = applyPalette(new Uint8Array(image.data), usable);
    const changedOnly = previous ? full.map((color, at) => (color === previous[at] ? UNCHANGED_PIXEL : color)) : full;
    gif.writeFrame(changedOnly, width, height, {
      palette: i === 0 ? palette : undefined,
      delay: frames[i].ms,
      transparent: i > 0,
      transparentIndex: UNCHANGED_PIXEL,
      dispose: 1,
    });
    previous = full;
  });
  gif.finish();
  return gif.bytes();
}
