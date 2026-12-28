import type { Recognizer, Word } from './readTag.ts';

/** tesseract.js 작업자에서 이 앱이 쓰는 부분만 */
interface TessWorker {
  setParameters(p: Record<string, string>): Promise<unknown>;
  recognize(img: never, opts: object, out: object): Promise<{ data: { text: string; confidence: number; blocks: TessBlock[] | null } }>;
}
interface TessBlock { paragraphs: { lines: { words: { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }[] }[] }[] }

/**
 * 숫자는 영어 모델, 조건 글씨는 한국어 모델로 나눠 읽는다.
 * 샘플 비교에서 숫자만은 영어 모델이 쉼표까지 훨씬 안정적이었다.
 */
export async function makeRecognizer(digitWorker: TessWorker, textWorker: TessWorker): Promise<Recognizer> {
  await digitWorker.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789,.%/+~-W' });
  let mode = '';
  return {
    async digits(pgm) {
      const { data } = await digitWorker.recognize(pgm as never, {}, { text: true });
      return { text: data.text, confidence: data.confidence };
    },
    async text(pgm, line = false) {
      const next = line ? '7' : '11';
      if (mode !== next) { await textWorker.setParameters({ tessedit_pageseg_mode: next }); mode = next; }
      const { data } = await textWorker.recognize(pgm as never, {}, { blocks: true, text: false });
      const words: Word[] = [];
      for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) for (const w of l.words) {
        words.push({ text: w.text, confidence: w.confidence, box: { x: w.bbox.x0, y: w.bbox.y0, w: w.bbox.x1 - w.bbox.x0, h: w.bbox.y1 - w.bbox.y0 } });
      }
      return words;
    },
  };
}
