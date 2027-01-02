import { describe, expect, it } from 'vitest';
import { clipDimensions, clipFilename, computeCrop } from '../src/app/clipExport';

describe('clip export geometry and naming', () => {
  it('computes even dimensions for full-screen and 9:16 vertical clips', () => {
    const full = clipDimensions(1478, 924, 'full', 1280);
    expect(full.w % 2).toBe(0);
    expect(full.h % 2).toBe(0);
    expect(full.w).toBe(1280);
    expect(Math.abs(full.w / full.h - 1478 / 924)).toBeLessThan(0.01);

    const vert = clipDimensions(1478, 924, 'vertical', 1280);
    expect(vert).toEqual({ w: 720, h: 1280 });
    expect(vert.w / vert.h).toBeCloseTo(9 / 16, 3);
  });

  it('center-crops landscape canvases into 9:16 portrait without distortion', () => {
    const crop = computeCrop(1600, 900, 720, 1280);
    expect(crop.sy).toBe(0);
    expect(crop.sh).toBe(900);
    expect(crop.sw).toBeCloseTo(506.25, 2);
    expect(crop.sx).toBeCloseTo((1600 - 506.25) / 2, 2);

    const same = computeCrop(1280, 720, 1280, 720);
    expect(same).toEqual({ sx: 0, sy: 0, sw: 1280, sh: 720 });
  });

  it('formats clean filenames with 9x16 suffix for vertical clips', () => {
    expect(clipFilename('Softly (Official)', 'full')).toBe('softly-official.webm');
    expect(clipFilename('Softly (Official)', 'vertical')).toBe('softly-official-9x16.webm');
    expect(clipFilename('ਦਿਲ ਮੇਰਾ', 'vertical')).toBe('afterglow-clip-9x16.webm');
  });
});
