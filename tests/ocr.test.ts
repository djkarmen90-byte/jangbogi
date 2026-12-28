// 샘플 가격표 사진을 앱과 똑같은 인식기·언어 데이터로 실제로 읽는다. (매장 인식률이 아님)
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { readTag, type Recognizer } from '../src/ocr/readTag.ts';
import { interpret } from '../src/price/interpret.ts';
import { loadSample, realRecognizer } from './helpers.ts';

let ocr: Recognizer, close: () => Promise<unknown>;
beforeAll(async () => { ({ ocr, close } = await realRecognizer()); }, 60_000);
afterAll(() => close());

const EXPECT: Record<string, unknown[]> = {
  'basic-unit': ['ok', ['판매가', 12980]],
  'tilted-dim': ['ok', ['판매가', 12980]],
  card: ['choose', ['정상가', 15980], ['행사카드', 12980]],
  bundle: ['choose', ['1개', 3000], ['2개 총', 5000, 2]],
  'bundle-other': ['choose', ['1개', 1980], ['3개 총', 4950, 3]],
  'meat-unit-only': ['unitOnly'],
  'noise-with-price': ['ok', ['', 3980]],
  'noise-only': ['none'],
  blurry: ['unclear'],
  'clipped-left': ['unclear'],
  'two-products': ['mixed'],
  'plain-number': ['ok', ['', 3500]],
  'plain-3500': ['ok', ['판매가', 3500]],
  'other-3500': ['ok', ['판매가', 3500]],
  strike: ['ok', ['', 12980]],
  'yellow-red': ['ok', ['행사가', 9900]],
  inverse: ['ok', ['행사가', 8900]],
  'won-prefix': ['ok', ['판매가', 7480]],
  million: ['ok', ['판매가', 1290000]],
  'empty-shelf': ['none'],
};

describe('샘플 사진 → 실제 글자 인식 → 가격 해석', () => {
  it.each(Object.entries(EXPECT))('%s', async (name, want) => {
    for (const width of [960, 860, 720]) {
      const img = loadSample(fileURLToPath(new URL(`../samples/images/${name}.jpg`, import.meta.url)), width);
      const i = interpret((await readTag(img, ocr))!);
      expect([i.status, ...i.candidates.map((c) => [c.label, c.amount, ...(c.bundleSize ? [c.bundleSize] : [])])], `너비 ${width}`).toEqual(want);
    }
  }, 30_000);
});
