/**
 * 가격표 사진에서 "숫자 덩어리"만 찾아내는 단계.
 *
 * 글자 인식기에 가격표를 통째로 넣으면 큰 숫자 옆의 작은 '원'을 8로 읽어
 * 12,980 → 12,9808 처럼 자릿수가 늘어나는 일이 잦다. 그래서 높이가 같은
 * 글자끼리 먼저 묶고, 그 묶음만 잘라 읽은 뒤 자릿수를 다시 맞춰 본다.
 */
export interface GrayImage { data: Uint8Array | Uint8ClampedArray; width: number; height: number }
export interface Box { x: number; y: number; w: number; h: number }

export interface DigitRun {
  box: Box;
  /** 덩어리 수로 추정한 숫자 개수. 인식 결과와 다르면 버린다. */
  digitCount: number;
  /** 아래쪽에 붙은 작은 점(쉼표)이 몇 번째 숫자 뒤에 있는지 */
  commaAfter: number[];
  /** 첫 글자가 넓으면 ₩ 기호일 수 있다. 그 글자를 뺀 나머지 묶음 */
  withoutFirst?: DigitRun;
  /** 줄이 기울어진 정도와 글자·배경의 밝기 차이 */
  slope: number;
  contrast: number;
  /** 왼쪽에 묶이지 못한 비슷한 크기의 글자가 바로 붙어 있음(앞자리 누락 의심) */
  leftNeighbor: boolean;
  /** 획 경계가 얼마나 또렷한지(글자 높이 기준). 낮으면 흐린 사진이다. */
  sharpness: number;
  /** 한 픽셀에서 밝기가 바뀌는 비율. 낮으면 옆의 작은 조건 글씨는 뭉개졌을 수 있다. */
  edge: number;
  /** 흰 바탕 검은 글씨로 정리한, 인식기에 넣을 한 줄 이미지 */
  strip: GrayImage;
}
export interface Layout { runs: DigitRun[]; struck: Box[] }

interface Comp extends Box { area: number; label: number }

const MIN_GLYPH = 15;
const STRIP_H = 48;
const PAD = 14;

function localMask(img: GrayImage, light: boolean): Uint8Array {
  const { data, width: W, height: H } = img;
  const S = W + 1;
  const sum = new Float64Array(S * (H + 1));
  for (let y = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) {
      row += data[y * W + x]!;
      sum[(y + 1) * S + x + 1] = sum[y * S + x + 1]! + row;
    }
  }
  const r = Math.max(20, Math.round(W * 0.11));
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
    for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1);
      const mean = (sum[y1 * S + x1]! - sum[y0 * S + x1]! - sum[y1 * S + x0]! + sum[y0 * S + x0]!) / ((y1 - y0) * (x1 - x0));
      const v = data[y * W + x]!;
      out[y * W + x] = (light ? v > mean * 1.18 + 14 : v < mean * 0.82 - 4) ? 1 : 0;
    }
  }
  return out;
}

function components(mask: Uint8Array, W: number, H: number): { comps: Comp[]; labels: Int32Array } {
  const labels = new Int32Array(W * H);
  const stack = new Int32Array(W * H);
  const comps: Comp[] = [];
  let next = 0;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || labels[i]) continue;
    const label = ++next;
    let sp = 0, area = 0, x0 = W, x1 = 0, y0 = H, y1 = 0;
    stack[sp++] = i; labels[i] = label;
    while (sp) {
      const p = stack[--sp]!;
      const y = (p / W) | 0, x = p - y * W;
      area++;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= H) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= W) continue;
          const q = ny * W + nx;
          if (mask[q] && !labels[q]) { labels[q] = label; stack[sp++] = q; }
        }
      }
    }
    if (area >= 6) comps.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, area, label });
  }
  return { comps, labels };
}

/** 가로로 길고 가운데에 줄이 관통하면 줄 그은(취소선) 가격으로 본다. */
function isStruck(c: Comp, labels: Int32Array, W: number): boolean {
  if (c.h < 20 || c.w < c.h * 2.5 || c.area / (c.w * c.h) > 0.8) return false;
  for (let y = Math.round(c.y + c.h * 0.25); y < c.y + c.h * 0.75; y++) {
    let on = 0;
    for (let x = c.x; x < c.x + c.w; x++) if (labels[y * W + x] === c.label) on++;
    if (on > c.w * 0.93) return true;
  }
  return false;
}

const median = (a: number[]) => [...a].sort((p, q) => p - q)[a.length >> 1]!;

function buildRun(img: GrayImage, digits: Comp[], commas: Comp[], light: boolean): DigitRun | null {
  const { data, width: W, height: H } = img;
  const h = median(digits.map((c) => c.h));
  const first = digits[0]!, last = digits[digits.length - 1]!;
  const bottom = (c: Comp) => c.y + c.h;
  // 살짝 기울어진 사진을 바로 세우기 위한 밑줄 기울기(최소제곱)
  const cx = digits.map((c) => c.x + c.w / 2), mx = cx.reduce((a, b) => a + b, 0) / cx.length;
  const my = digits.reduce((a, c) => a + bottom(c), 0) / digits.length;
  let num = 0, den = 0;
  digits.forEach((c, i) => { num += (cx[i]! - mx) * (bottom(c) - my); den += (cx[i]! - mx) ** 2; });
  const slope = den ? num / den : 0;

  const narrow = digits.filter((c) => c.w / c.h > 0.38 && c.w / c.h < 0.95).map((c) => c.w);
  const unitW = narrow.length ? median(narrow) : h * 0.62;
  const cells = (c: Comp) => (c.w / c.h > 0.95 ? Math.max(1, Math.round(c.w / unitW)) : 1);
  let digitCount = 0;
  const commaAfter: number[] = [];
  const order = [...digits.map((c) => ({ c, comma: false })), ...commas.map((c) => ({ c, comma: true }))].sort((a, b) => a.c.x - b.c.x);
  for (const { c, comma } of order) {
    if (comma) commaAfter.push(digitCount);
    else digitCount += cells(c);
  }

  // 글자·배경 밝기와 또렷함
  let fg = 0, fgN = 0, bg = 0, bgN = 0;
  const x0 = Math.max(0, first.x - 2), x1 = Math.min(W, last.x + last.w + 2);
  const boxY0 = Math.min(...digits.map((c) => c.y)), boxY1 = Math.max(...digits.map(bottom));
  const hist: number[] = [];
  for (let y = boxY0; y < boxY1; y += 2) for (let x = x0; x < x1; x += 2) hist.push(data[y * W + x]!);
  hist.sort((a, b) => a - b);
  const lo = hist[Math.floor(hist.length * 0.06)]!, hi = hist[Math.floor(hist.length * 0.94)]!;
  const mid = (lo + hi) / 2;
  for (const v of hist) if (v < mid) { fg += v; fgN++; } else { bg += v; bgN++; }
  if (!fgN || !bgN || hi - lo < 24) return null;
  const dark = fg / fgN, bright = bg / bgN, contrast = bright - dark;
  const slopes: number[] = [];
  for (const c of digits) {
    for (const f of [0.3, 0.5, 0.7]) {
      const y = Math.round(c.y + c.h * f);
      let best = 0;
      for (let x = Math.max(1, c.x - 4); x < Math.min(W, c.x + c.w + 4); x++) best = Math.max(best, Math.abs(data[y * W + x]! - data[y * W + x - 1]!));
      slopes.push(best / contrast);
    }
  }
  const edge = median(slopes), sharpness = edge * h;

  // 이 묶음에 속한 글자만 흰 종이에 옮겨 그린다. 옆의 '원'이나 테두리는 들어오지 않는다.
  const scale = STRIP_H / h;
  const tw = Math.round((x1 - x0) * scale) + PAD * 2, th = STRIP_H + PAD * 2 + Math.round(STRIP_H * 0.25);
  const strip = new Uint8Array(tw * th).fill(255);
  const base = my - slope * mx;
  for (const { c } of order) {
    const tx0 = Math.floor((c.x - 2 - x0) * scale) + PAD, tx1 = Math.ceil((c.x + c.w + 2 - x0) * scale) + PAD;
    for (let ty = 0; ty < th; ty++) for (let tx = Math.max(0, tx0); tx < Math.min(tw, tx1); tx++) {
      const sx = (tx - PAD) / scale + x0;
      const sy = (ty - PAD - STRIP_H) / scale + base + slope * sx;
      if (sx < c.x - 2 || sx > c.x + c.w + 1 || sy < c.y - 2 || sy > c.y + c.h + 1) continue;
      let acc = 0, n = 0;
      const r = Math.max(0, Math.min(3, Math.round(0.5 / scale - 0.5)));
      for (let oy = -r; oy <= r; oy++) for (let ox = -r; ox <= r; ox++) {
        const px = Math.min(W - 1, Math.max(0, Math.round(sx) + ox)), py = Math.min(H - 1, Math.max(0, Math.round(sy) + oy));
        acc += data[py * W + px]!; n++;
      }
      let v = ((acc / n - dark) / contrast) * 255;
      if (light) v = 255 - v;
      const o = ty * tw + tx;
      strip[o] = Math.min(strip[o]!, Math.max(0, Math.min(255, v)));
    }
  }
  return {
    box: { x: first.x, y: boxY0, w: last.x + last.w - first.x, h: boxY1 - boxY0 },
    digitCount, commaAfter, sharpness, edge, slope, contrast, leftNeighbor: false, strip: { data: strip, width: tw, height: th },
  };
}

/** 앞 숫자의 오른쪽 아래에 붙은 작은 점 */
const isComma = (c: Comp, prev: Comp) =>
  c.h <= prev.h * 0.62 && c.h >= prev.h * 0.08 && c.w <= prev.h * 0.45 &&
  c.y > prev.y + prev.h * 0.62 && c.y < prev.y + prev.h * 1.12 &&
  c.x >= prev.x + prev.w * 0.7 && c.x < prev.x + prev.w + prev.h * 0.5;

const overlaps = (a: Box, b: Box) => {
  const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return ix > 0 && iy > 0 && ix * iy > 0.3 * Math.min(a.w * a.h, b.w * b.h);
};

export function findLayout(img: GrayImage): Layout {
  const { width: W, height: H } = img;
  const runs: DigitRun[] = [], struck: Box[] = [];
  for (const light of [false, true]) {
    const { comps, labels } = components(localMask(img, light), W, H);
    for (const c of comps) if (!light && isStruck(c, labels, W)) struck.push({ x: c.x, y: c.y, w: c.w, h: c.h });
    const glyphs = comps
      .filter((c) => c.h >= MIN_GLYPH && c.h < H * 0.8 && c.w / c.h > 0.14 && c.w / c.h < 2.6 && c.area / (c.w * c.h) < 0.93 + (c.w / c.h < 0.4 ? 1 : 0))
      .sort((a, b) => a.x - b.x);
    const used = new Set<Comp>();
    for (const start of glyphs) {
      if (used.has(start)) continue;
      const chain = [start];
      for (;;) {
        const tail = chain[chain.length - 1]!;
        // 높이·윗선·밑선이 모두 비슷하고 가까운 다음 글자
        const nxt = glyphs.find((c) => !used.has(c) && c.x > tail.x + tail.w * 0.6 &&
          (c.x - (tail.x + tail.w) < tail.h * 0.4 || (c.x - (tail.x + tail.w) < tail.h * 0.9 && comps.some((d) => d.x < c.x && isComma(d, tail)))) &&
          Math.abs(c.h - tail.h) <= Math.max(2, tail.h * 0.12) && Math.abs(c.y - tail.y) <= Math.max(2, tail.h * 0.12) &&
          Math.abs(c.y + c.h - tail.y - tail.h) <= Math.max(2, tail.h * 0.12));
        if (!nxt) break;
        chain.push(nxt);
      }
      if (chain.length < 2) continue;
      chain.forEach((c) => used.add(c));
      const commas = comps.filter((c) => {
        const prev = [...chain].reverse().find((d) => d.x < c.x), next = chain.find((d) => d.x > c.x);
        return !!prev && !!next && isComma(c, prev);
      });
      const run = buildRun(img, chain, commas, light);
      if (run) {
        if (chain.length >= 4 && start.w > start.h * 0.8) {
          const rest = buildRun(img, chain.slice(1), commas, light);
          if (rest && !rest.commaAfter.includes(0)) run.withoutFirst = rest;
        }
        run.leftNeighbor = glyphs.some((c) => !chain.includes(c) && c.h > start.h * 0.72 && c.h < start.h * 1.3 && c.w < start.h * 1.3 &&
          c.x + c.w <= start.x + 2 && start.x - (c.x + c.w) < start.h * 0.22 && Math.abs(c.y + c.h - start.y - start.h) < start.h * 0.3);
      }
      if (run && run.digitCount >= 2 && run.digitCount <= 16 && !runs.some((r) => light && overlaps(r.box, run.box))) runs.push(run);
    }
  }
  runs.sort((a, b) => b.box.h - a.box.h);
  return { runs, struck };
}

/** 큰 숫자를 지운 사진. 남은 작은 글씨(조건, 단위)를 한 번에 읽는 데 쓴다. */
export function eraseBoxes(img: GrayImage, boxes: Box[]): GrayImage {
  const data = new Uint8Array(img.data);
  const { width: W, height: H } = img;
  for (const b of boxes) {
    const p = 3;
    const x0 = Math.max(0, b.x - p), x1 = Math.min(W - 1, b.x + b.w + p), y0 = Math.max(0, b.y - p), y1 = Math.min(H - 1, Math.round(b.y + b.h * 1.2) + p);
    const edge: number[] = [];
    for (let x = x0; x <= x1; x += 3) edge.push(img.data[y0 * W + x]!, img.data[y1 * W + x]!);
    const fill = edge.length ? median(edge) : 255;
    for (let y = y0; y <= y1; y++) data.fill(fill, y * W + x0, y * W + x1 + 1);
  }
  return { data, width: W, height: H };
}

/**
 * 가격 왼쪽 띠를 기울기에 맞춰 바로 세워 잘라 낸다. 조건 글씨('행사카드', '100g당')가 있는 자리다.
 * 글씨로 보이는 흔적이 없으면 null.
 */
export function leftBand(img: GrayImage, run: DigitRun, wall: number): { image: GrayImage; box: Box } | null {
  const { data, width: W, height: H } = img;
  const b = run.box, x1 = Math.round(b.x - b.h * 0.12);
  const x0 = Math.max(0, Math.round(wall), Math.round(b.x - b.h * 9));
  if (x1 - x0 < b.h * 0.4) return null;
  const w = x1 - x0, y0 = Math.round(b.y - b.h * 0.05), h = Math.round(b.h * 1.1);
  const raw = new Uint8Array(w * h);
  const center = b.x + b.w / 2;
  for (let x = 0; x < w; x++) {
    const dy = run.slope * (x0 + x - center);
    for (let y = 0; y < h; y++) raw[y * w + x] = data[Math.min(H - 1, Math.max(0, Math.round(y0 + y + dy))) * W + x0 + x]!;
  }
  const near: number[] = [];
  for (let y = 0; y < h; y++) for (let x = Math.max(0, w - Math.round(b.h)); x < w; x++) near.push(raw[y * w + x]!);
  const bg = median(near);
  const ink = (x: number, y: number) => Math.abs(raw[y * w + x]! - bg) > run.contrast * 0.3;
  // 가격표 바깥(진열대)은 세로줄 전체가 다른 밝기이므로 거기서 멈춘다.
  let start = 0;
  for (let x = w - 1; x >= 0 && !start; x--) { let n = 0; for (let y = 0; y < h; y++) if (ink(x, y)) n++; if (n > h * 0.85) start = x + 4; }
  let top = h, bottom = -1, lx = w, rx = -1, count = 0;
  for (let y = 0; y < h; y++) {
    let n = 0;
    for (let x = start; x < w; x++) if (ink(x, y)) { n++; if (x < lx) lx = x; if (x > rx) rx = x; }
    count += n;
    if (n > 1) { if (y < top) top = y; bottom = y; }
  }
  const ih = bottom - top + 1, iw = rx - lx + 1;
  if (ih < 12 || iw < 12 || count < 40) return null;
  const k = Math.min(4, 40 / ih), pad = 12;
  const tw = Math.round(iw * k) + pad * 2, th = Math.round(ih * k) + pad * 2;
  const out = new Uint8Array(tw * th).fill(bg);
  for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
    const sx = lx + (x - pad) / k, sy = top + (y - pad) / k, ix = Math.floor(sx), iy = Math.floor(sy);
    if (ix < start || iy < 0 || ix + 1 >= w || iy + 1 >= h) continue;
    const fx = sx - ix, fy = sy - iy;
    out[y * tw + x] = (raw[iy * w + ix]! * (1 - fx) + raw[iy * w + ix + 1]! * fx) * (1 - fy) + (raw[(iy + 1) * w + ix]! * (1 - fx) + raw[(iy + 1) * w + ix + 1]! * fx) * fy;
  }
  return { image: { data: out, width: tw, height: th }, box: { x: x0 + lx, y: Math.round(b.y + b.h * 0.2), w: iw, h: Math.round(b.h * 0.6) } };
}

/** 압축 없는 흑백 이미지(PGM). 캔버스 없이도 인식기에 바로 넣을 수 있다. */
export function toPgm(img: GrayImage): Uint8Array {
  const head = new TextEncoder().encode(`P5\n${img.width} ${img.height}\n255\n`);
  const out = new Uint8Array(head.length + img.data.length);
  out.set(head); out.set(img.data, head.length);
  return out;
}
