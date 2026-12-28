import { createWorker, OEM } from 'tesseract.js';
import { CORE_PLAIN, CORE_SIMD, LANGS, OCR_CACHE, OCR_DIR, WORKER } from './assets.ts';
import type { Recognizer } from './readTag.ts';
import { makeRecognizer } from './tesseractRecognizer.ts';

// 벡터 연산(SIMD)을 쓸 수 있는지 확인하는 최소 WebAssembly 조각
const SIMD_PROBE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
const core = () => (WebAssembly.validate(SIMD_PROBE) ? CORE_SIMD : CORE_PLAIN);
const dir = () => new URL(`${import.meta.env.BASE_URL}${OCR_DIR}`, document.baseURI).href;

/** 매장에서 통신 없이 쓰려면 필요한 파일 전부 */
export const ocrUrls = () => [WORKER, core(), ...LANGS.map((l) => `${l}.traineddata.gz`)].map((f) => `${dir()}/${f}`);

export async function isOcrCached(): Promise<boolean> {
  if (!('caches' in globalThis)) return false;
  try {
    const cache = await caches.open(OCR_CACHE);
    return (await Promise.all(ocrUrls().map((u) => cache.match(u)))).every(Boolean);
  } catch { return false; }
}

/**
 * 빠진 파일만 내려받아 기기에 보관한다.
 * 보관에 실패해도(저장 공간 부족 등) 온라인에서는 쓸 수 있으므로 false만 돌려준다.
 */
export async function cacheOcr(onProgress: (ratio: number) => void): Promise<boolean> {
  if (!('caches' in globalThis)) return false;
  const cache = await caches.open(OCR_CACHE);
  const urls = ocrUrls();
  const missing: string[] = [];
  for (const u of urls) if (!(await cache.match(u))) missing.push(u);
  const part = missing.map(() => 0);
  await Promise.all(missing.map(async (u, i) => {
    const res = await fetch(u, { cache: 'no-cache' });
    if (!res.ok || !res.body) throw new Error(`준비 파일을 받지 못함: ${res.status}`);
    const total = Number(res.headers.get('Content-Length')) || 4_000_000;
    const chunks: BlobPart[] = [];
    let got = 0;
    for (const reader = res.body.getReader(); ;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); got += value.length;
      part[i] = Math.min(0.99, got / total);
      onProgress(part.reduce((a, b) => a + b, 0) / part.length);
    }
    const type = u.endsWith('.js') ? 'text/javascript' : 'application/octet-stream';
    await cache.put(u, new Response(new Blob(chunks, { type }), { headers: { 'Content-Type': type } }));
  }));
  return isOcrCached();
}

/** 작업 스레드는 앱이 켜져 있는 동안 한 번만 만들어 계속 다시 쓴다. */
export async function startEngine(): Promise<Recognizer> {
  const make = (lang: string) => new Promise<Awaited<ReturnType<typeof createWorker>>>((resolve, reject) => {
    createWorker(lang, OEM.LSTM_ONLY, {
      workerPath: `${dir()}/${WORKER}`,
      corePath: `${dir()}/${core()}`,
      langPath: dir(),
      workerBlobURL: false,
      cacheMethod: 'none', // 보관은 서비스 워커가 맡는다
      errorHandler: reject,
    }).then(resolve, reject);
  });
  const [eng, kor] = await Promise.all(LANGS.map(make));
  return makeRecognizer(eng as never, kor as never);
}
