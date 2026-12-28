import { eraseBoxes, findLayout, leftBand, toPgm, type Box, type DigitRun, type GrayImage } from '../vision/layout.ts';

export interface Word { text: string; confidence: number; box: Box }
export interface NumberToken {
  text: string;
  confidence: number;
  box: Box;
  /** 덩어리 수·쉼표 위치가 읽은 숫자와 맞는지 */
  consistent: boolean;
  blurry: boolean;
  /** 숫자는 읽히지만 '100g당' 같은 작은 글씨는 못 읽을 만큼 초점이 덜 맞음 */
  soft: boolean;
  /** 인식 영역 끝에 걸렸거나 앞자리가 빠졌을 수 있음 */
  clipped: boolean;
}
export interface TagReading { numbers: NumberToken[]; words: Word[]; struck: Box[] }

/** 글자 인식기. 브라우저와 시험 환경이 같은 약속을 쓴다. */
export interface Recognizer {
  digits(pgm: Uint8Array): Promise<{ text: string; confidence: number }>;
  /** line이 true면 한 줄짜리 그림으로 읽는다. */
  text(pgm: Uint8Array, line?: boolean): Promise<Word[]>;
}

const MAX_RUNS = 8;
const BLUR_LIMIT = 12;
const SOFT_LIMIT = 0.22;

function parseRun(text: string, run: DigitRun) {
  const raw = text.replace(/\s/g, '');
  const clean = raw.replace(/^[W₩]+/, '').replace(/^[.,\-~]+|[.,\-~]+$/g, '');
  const digits = clean.replace(/\D/g, '');
  const commas: number[] = [];
  let seen = 0;
  for (const ch of clean) if (/\d/.test(ch)) seen++; else if (/[.,]/.test(ch)) commas.push(seen);
  const consistent = digits.length + clean.replace(/[\d.,]/g, '').length === run.digitCount &&
    commas.length === run.commaAfter.length && commas.every((c) => run.commaAfter.includes(c));
  return { clean, digits, consistent };
}

export async function readTag(img: GrayImage, ocr: Recognizer, stillWanted: () => boolean = () => true): Promise<TagReading | null> {
  const { runs, struck } = findLayout(img);
  const numbers: NumberToken[] = [];
  const source = new Map<NumberToken, DigitRun>();
  for (let run of runs.slice(0, MAX_RUNS)) {
    if (!stillWanted()) return null;
    let { text, confidence } = await ocr.digits(toPgm(run.strip));
    let read = parseRun(text, run);
    let clipped = run.leftNeighbor;
    if (run.withoutFirst && !(read.consistent && confidence >= 85)) {
      // ₩1,680: 첫 글자를 뺀 결과가 처음 읽은 숫자와 똑같을 때만 ₩로 인정한다.
      // 다르면 앞자리 숫자가 붙어 있었을 수 있으므로 쓰지 않는다.
      const again = await ocr.digits(toPgm(run.withoutFirst.strip));
      const rest = parseRun(again.text, run.withoutFirst);
      if (rest.consistent && (rest.digits === read.digits || /^[W₩]/.test(text.trim()))) {
        run = run.withoutFirst; read = rest; confidence = again.confidence; clipped = false;
      }
    }
    if (!read.digits) continue;
    const margin = run.box.h * 0.3;
    const token: NumberToken = {
      text: read.clean, confidence, box: run.box, consistent: read.consistent,
      blurry: run.sharpness < BLUR_LIMIT, soft: run.edge < SOFT_LIMIT,
      clipped: clipped || run.box.x < margin || run.box.x + run.box.w > img.width - margin,
    };
    numbers.push(token); source.set(token, run);
  }
  if (!numbers.length) return { numbers, words: [], struck };
  if (!stillWanted()) return null;
  const big = numbers.filter((n) => n.box.h >= 40 && n.confidence >= 40 && n.text.replace(/\D/g, '').length >= 3);
  const words = await ocr.text(toPgm(eraseBoxes(img, [...big.map((n) => n.box), ...struck])));

  // 기울어진 사진에서는 전체 읽기가 조건 글씨를 놓치곤 한다. 비어 있으면 그 자리만 다시 읽는다.
  for (const n of big) {
    if (!/^[\d.,]+$/.test(n.text)) continue;
    const b = n.box, mid = (o: Box) => o.y + o.h / 2;
    const sameRow = (o: Box) => mid(o) > b.y - b.h * 0.15 && mid(o) < b.y + b.h * 1.15 && o.x + o.w <= b.x + b.h * 0.15;
    if (words.some((w) => sameRow(w.box) && /[가-힣]/.test(w.text))) continue;
    if (!stillWanted()) return null;
    const wall = Math.max(0, ...big.filter((o) => o !== n && sameRow(o.box)).map((o) => o.box.x + o.box.w + 2));
    const band = leftBand(img, source.get(n)!, wall);
    if (!band) continue;
    const text = (await ocr.text(toPgm(band.image), true)).filter((w) => w.confidence >= 30).map((w) => w.text).join('');
    if (/[가-힣]/.test(text)) words.push({ text, confidence: 60, box: band.box });
  }
  return { numbers, words, struck };
}
