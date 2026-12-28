import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import jpeg from 'jpeg-js';
import { createWorker, OEM } from 'tesseract.js';
import type { GrayImage } from '../src/vision/layout.ts';
import { makeRecognizer } from '../src/ocr/tesseractRecognizer.ts';
import { ROI_ASPECT, ROI_WIDTH } from '../src/vision/roi.ts';

/** 샘플 사진에서 앱과 같은 비율의 중앙 영역을 잘라 흑백으로 만든다. */
export function loadSample(path: string, width = 960): GrayImage {
  const { data, width: W, height: H } = jpeg.decode(readFileSync(path), { useTArray: true });
  const cw = W * ROI_WIDTH, ch = cw / ROI_ASPECT, x0 = (W - cw) / 2, y0 = (H - ch) / 2;
  const height = Math.round(width / ROI_ASPECT), out = new Uint8Array(width * height);
  const at = (x: number, y: number) => { const i = (Math.min(H - 1, y) * W + Math.min(W - 1, x)) * 4; return data[i]! * 0.299 + data[i + 1]! * 0.587 + data[i + 2]! * 0.114; };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const sx = x0 + (x * cw) / width, sy = y0 + (y * ch) / height, ix = Math.floor(sx), iy = Math.floor(sy), fx = sx - ix, fy = sy - iy;
    out[y * width + x] = (at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx) * (1 - fy) + (at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx) * fy;
  }
  return { data: out, width, height };
}

/** 앱에 들어가는 것과 똑같은 언어 데이터로 실제 인식기를 만든다. */
export async function realRecognizer() {
  const make = (lang: string) => createWorker(lang, OEM.LSTM_ONLY, {
    langPath: fileURLToPath(new URL(`../node_modules/@tesseract.js-data/${lang}/4.0.0_best_int`, import.meta.url)),
    cacheMethod: 'none',
  });
  const [eng, kor] = await Promise.all([make('eng'), make('kor')]);
  return { ocr: await makeRecognizer(eng as never, kor as never), close: () => Promise.all([eng.terminate(), kor.terminate()]) };
}
