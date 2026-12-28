import type { Box } from '../vision/layout.ts';
import type { NumberToken, TagReading } from '../ocr/readTag.ts';

export interface Candidate {
  id: string;
  amount: number;
  /** '행사카드', '1개', '2개 총' 등 가격표에서 실제로 읽힌 조건. 없으면 빈 문자열 */
  label: string;
  /** 묶음 가격이면 몇 개 묶음인지 */
  bundleSize?: number;
  box: Box;
}

/**
 * ok       가격 하나가 분명함
 * choose   조건이 다른 가격이 여러 개 → 사용자가 고름
 * unitOnly 100g당 같은 단위가격만 보임
 * mixed    구분할 수 없는 가격이 섞임(구분되는 것만 candidates에 있음)
 * unclear  숫자가 흐리거나 잘림
 * none     가격이 없음
 */
export type Status = 'ok' | 'choose' | 'unitOnly' | 'mixed' | 'unclear' | 'none';
export interface Interpretation { status: Status; candidates: Candidate[] }

const MIN_CONFIDENCE = 70;
const MAX_PRICE = 9_999_999;

/** '12,980' → 12980. 가격으로 볼 수 없는 모양이면 null */
export function parsePriceText(text: string): number | null {
  const t = text.replace(/[\s₩]/g, '').replace(/[원윈]$/, '').replace(/^[W\\]/, '').replace(/\./g, ',');
  if (!/^\d{1,3}(,\d{3})+$/.test(t) && !/^\d{3,7}$/.test(t)) return null;
  if (/^0/.test(t)) return null;
  const n = Number(t.replace(/,/g, ''));
  // 매장 판매가는 10원 단위다. 649원 같은 값은 단위가격이거나 잘못 읽은 숫자다.
  return n >= 100 && n <= MAX_PRICE && n % 10 === 0 ? n : null;
}

const UNIT_RIGHT = /^[/(]?(\d*(g|kg|mg|m|ml|l|cm|mm|cc|kcal)(?![a-z])|㎖|㎏|%|개입|개|입|매|장|구|인분|년|월\d|회|포|팩|병|캔)/i;
const DISCOUNT_RIGHT = /^원?(할인|적립|이상|OFF|off|즉시할인|쿠폰|추가할인|↓)/;

interface Labelled { label: string; bundleSize?: number }
type Meaning = Labelled | 'unit' | 'discount' | 'unknownCondition' | null;

/** 숫자 왼쪽(또는 위)의 글씨가 어떤 조건을 뜻하는지. 확실한 말만 해석한다. */
export function meaningOf(raw: string): Meaning {
  const t = raw.replace(/[^0-9A-Za-z가-힣+%]/g, '');
  if (!t) return null;
  const each = /(개|봉|팩|병|캔|입)당$/.test(t);
  if (/당$/.test(t) && !each) return 'unit';
  if (/단위(가격|당)?$/.test(t)) return 'unit';
  if (/(할인|적립|할인금액|할인액)$/.test(t)) return 'discount';
  const many = t.match(/(?:^|[^0-9+])(\d{1,2})개(이상)?(구매|구입|사면|묶음|골라|총|담으면|시|$)/);
  if (many) {
    const n = Number(many[1]);
    if (n === 1) return { label: '1개' };
    if (n < 2 || n > 20) return 'unknownCondition';
    if (each) return { label: `${n}개${many[2] ? ' 이상' : ''} 살 때 1개` };
    return { label: `${n}개 총`, bundleSize: n };
  }
  if (/(구매|구입|결제)시?$|사면$|이상$/.test(t) && !/카드|회원|멤버|쿠폰|앱/.test(t)) return 'unknownCondition';
  if (each) return { label: '1개' };
  const card = t.match(/(행사|신한|삼성|국민|KB|현대|롯데|하나|우리|농협|NH|비씨|BC|이마트|홈플러스|제휴|전용)?(카드)(결제|구매|할인|행사)*(가|시|가격)?$/);
  if (card) return { label: `${card[1] ?? ''}카드` };
  if (/(회원|멤버십|멤버쉽|클럽|포인트)(특|할인|전용)*(가|가격|시)?$/.test(t)) return { label: '회원가' };
  if (/쿠폰(적용|할인|사용)*(가|시|가격)?$/.test(t)) return { label: '쿠폰 적용' };
  if (/(정상|기존|원래|소비자|권장소비자)(판매)?가?격?$|정가$/.test(t)) return { label: '정상가' };
  if (/(판매)(가|가격)?$/.test(t)) return { label: '판매가' };
  if (/(행사|할인|특별|세일|혜택)(판매)?(가|가격)$|특가$/.test(t)) return { label: '행사가' };
  return null;
}

const cy = (b: Box) => b.y + b.h / 2;
const right = (b: Box) => b.x + b.w;
const covers = (a: Box, b: Box) => a.x < right(b) && right(a) > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const digitsOf = (n: NumberToken) => n.text.replace(/\D/g, '');

export function interpret(reading: TagReading): Interpretation {
  const none: Interpretation = { status: 'none', candidates: [] };
  const { numbers, words } = reading;
  if (!numbers.length) return none;

  const priceLike = (n: NumberToken) => /^[\d.,]+$/.test(n.text) && (digitsOf(n).length >= 3 || /\d[.,]\d/.test(n.text)) && digitsOf(n).length <= 7;
  const sound = (n: NumberToken) => n.consistent && !n.blurry && !n.clipped && n.confidence >= MIN_CONFIDENCE;
  const priceRows = numbers.filter(priceLike);

  type Item = { text: string; box: Box; number?: NumberToken };
  // 인식기가 지운 큰 숫자도 문맥으로 쓰기 위해 글자 목록에 합친다.
  const items: Item[] = [
    ...words.map((w) => ({ text: w.text, box: w.box })),
    ...numbers.filter((n) => !words.some((w) => covers(w.box, n.box))).map((n) => ({ text: n.text, box: n.box, number: n })),
  ];

  interface Found { token: NumberToken; amount: number | null; meaning: Meaning; hasWon: boolean }
  const found: Found[] = [];
  let sawUnit = false, unclear = false;
  const claimed = new Set<Item>();

  for (const token of priceRows) {
    const b = token.box;
    const own = words.filter((w) => covers(w.box, b) && cy(w.box) > b.y && cy(w.box) < b.y + b.h);
    // 같은 글자 덩어리에 단위·날짜·할인 기호가 붙어 있으면 가격이 아니다.
    if (own.some((w) => /[a-zＬ㎖㎏%/~+]/i.test(w.text.replace(/^[^0-9]+/, '')))) continue;
    const row = items.filter((i) => i.number !== token && !covers(i.box, b) && cy(i.box) > b.y - b.h * 0.15 && cy(i.box) < b.y + b.h * 1.15);
    const wall = Math.max(0, ...priceRows.filter((p) => p !== token && right(p.box) <= b.x && p.box.h > b.h * 0.6 && cy(p.box) > b.y && cy(p.box) < b.y + b.h && parsePriceText(p.text) !== null && digitsOf(p).length >= 4).map((p) => right(p.box)));
    const left = row.filter((i) => right(i.box) <= b.x + b.h * 0.15 && i.box.x >= wall).sort((p, q) => p.box.x - q.box.x);
    const rightText = row.filter((i) => i.box.x >= right(b) - b.h * 0.15 && i.box.x < right(b) + b.h * 1.1).sort((p, q) => p.box.x - q.box.x).map((i) => i.text).join('');
    if (/^[^원\d]{0,2}당/.test(rightText)) { sawUnit = true; continue; } // 100g당
    if (UNIT_RIGHT.test(rightText)) continue;
    if (DISCOUNT_RIGHT.test(rightText)) continue;

    let meaning = meaningOf(left.map((i) => i.text).join(''));
    // '당'이 뭉개져도 "100 ○ 2,980" 모양이면 단위가격으로 의심한다.
    if (!meaning && left.some((i) => /^(10|100|1000)([a-z9㎖㎏]|$)/i.test(i.text.replace(/[^0-9a-z㎖㎏]/gi, '')))) meaning = 'unit';
    if (/^원?\/?\d*(g|ml|kg|l)?당/i.test(rightText) || /^원?\/\d/.test(rightText)) meaning = 'unit';
    if (meaning) left.forEach((i) => claimed.add(i));
    if (meaning === 'unit') { sawUnit = true; continue; }
    if (meaning === 'discount') continue;
    found.push({ token, amount: parsePriceText(token.text), meaning, hasWon: /^[원윈웬]/.test(rightText) });
  }
  if (!found.length) return sawUnit ? { status: 'unitOnly', candidates: [] } : none;

  // 왼쪽에 조건이 없으면 바로 위의 글씨를 본다. 다른 가격이 쓴 글씨는 제외.
  for (const f of found) {
    if (f.meaning) continue;
    const b = f.token.box;
    const above = items.filter((i) => !i.number && !claimed.has(i) && i.box.y + i.box.h <= b.y + b.h * 0.15 && i.box.y + i.box.h > b.y - b.h * 0.7 && i.box.x < right(b) && right(i.box) > b.x - b.h);
    const m = meaningOf(above.sort((p, q) => p.box.x - q.box.x).map((i) => i.text).join(''));
    if (m && typeof m === 'object') f.meaning = m;
  }

  const tallest = Math.max(...found.map((f) => f.token.box.h));
  const kept = found.filter((f) => {
    const big = f.token.box.h >= tallest * 0.5;
    if (!big && !f.meaning) return false; // 상품명·규격에 섞인 작은 숫자
    if (f.meaning === 'unknownCondition') { unclear = true; return false; }
    if (f.amount === null || !sound(f.token)) { unclear = true; return false; }
    // 초점이 덜 맞아 조건 글씨가 뭉개졌다면 '100g당'을 놓쳤을 수 있다. 추측하지 않는다.
    if (!f.meaning && f.token.soft) { unclear = true; return false; }
    if (/^\d{3}$/.test(f.token.text) && !f.hasWon && !f.meaning) return false;
    // 쉼표도 '원'도 없는 숫자는 가장 큰 글씨일 때만 가격으로 본다.
    if (!/[.,]/.test(f.token.text) && !f.hasWon && !f.meaning && f.token.box.h < tallest * 0.8) return false;
    return true;
  });

  const toCandidate = (f: Found): Candidate => {
    const m = f.meaning as Labelled | null;
    const c: Candidate = { id: `${f.amount}|${m?.label ?? ''}`, amount: f.amount!, label: m?.label ?? '', box: f.token.box };
    if (m?.bundleSize) c.bundleSize = m.bundleSize;
    return c;
  };
  const unique = new Map<string, Candidate>();
  for (const c of kept.map(toCandidate)) if (!unique.has(c.id)) unique.set(c.id, c);
  let list = [...unique.values()].sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
  // 위아래 순서는 사진마다 흔들릴 수 있어 줄 단위로만 비교한다.
  list.sort((a, b) => (Math.abs(cy(a.box) - cy(b.box)) > Math.min(a.box.h, b.box.h) * 0.5 ? cy(a.box) - cy(b.box) : a.box.x - b.box.x));

  if (!list.length) return { status: unclear ? 'unclear' : sawUnit ? 'unitOnly' : 'none', candidates: [] };
  if (list.length === 1) {
    // 비슷하게 큰 다른 숫자를 읽지 못했다면 하나만 보여 주는 것도 추측이 된다.
    if (unclear) return list[0]!.label ? { status: 'mixed', candidates: list } : { status: 'unclear', candidates: [] };
    return { status: 'ok', candidates: list };
  }

  const plain = list.filter((c) => !c.label);
  const labelCount = new Map<string, number>();
  for (const c of list) labelCount.set(c.label, (labelCount.get(c.label) ?? 0) + 1);
  const repeated = list.some((c) => c.label && labelCount.get(c.label)! > 1);
  const main = plain.length === 1 && list.every((c) => c === plain[0] || c.box.h * 1.25 < plain[0]!.box.h) ? plain[0] : undefined;
  if (!unclear && !repeated && (plain.length === 0 || main)) {
    if (main) list = list.map((c) => (c === main ? { ...c, label: '큰 글씨 가격' } : c));
    return { status: 'choose', candidates: list };
  }
  return { status: 'mixed', candidates: list.filter((c) => c.label && labelCount.get(c.label) === 1) };
}
