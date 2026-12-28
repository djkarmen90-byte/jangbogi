import { describe, expect, it } from 'vitest';
import type { NumberToken, TagReading, Word } from '../src/ocr/readTag.ts';
import { interpret, meaningOf, parsePriceText } from '../src/price/interpret.ts';

const num = (text: string, x: number, y: number, h: number, extra: Partial<NumberToken> = {}): NumberToken =>
  ({ text, confidence: 96, box: { x, y, w: text.length * h * 0.55, h }, consistent: true, blurry: false, soft: false, clipped: false, ...extra });
const word = (text: string, x: number, y: number, h = 40): Word => ({ text, confidence: 92, box: { x, y, w: text.length * h, h } });
const read = (numbers: NumberToken[], words: Word[] = []): TagReading => ({ numbers, words, struck: [] });
const offer = (r: TagReading) => { const i = interpret(r); return [i.status, ...i.candidates.map((c) => [c.label, c.amount, ...(c.bundleSize ? [c.bundleSize] : [])])]; };

describe('숫자 모양', () => {
  it.each([['12,980', 12980], ['12.980', 12980], ['₩7,480', 7480], ['3 500', 3500], ['3500', 3500], ['3,500원', 3500], ['1,290,000', 1290000]])('%s → %i', (t, n) => expect(parsePriceText(t)).toBe(n));
  it.each(['1+1', '20%', '12/20', '8801234567890', '649', '12,98', '1,2345', '-500', '', '050', '80'])('%s 는 가격이 아니다', (t) => expect(parsePriceText(t)).toBeNull());
});

describe('조건 글씨', () => {
  it.each([['행 사 카드', '행사카드'], ['신한카드 결제시', '신한카드'], ['정상가', '정상가'], ['판매가', '판매가'], ['멤버십 할인가', '회원가'], ['1개', '1개']])('%s', (t, l) => expect(meaningOf(t)).toEqual({ label: l }));
  it('묶음 개수', () => {
    expect(meaningOf('2개 구매 시')).toEqual({ label: '2개 총', bundleSize: 2 });
    expect(meaningOf('3개 이상 구매 시 1개당')).toEqual({ label: '3개 이상 살 때 1개' });
  });
  it('모르는 조건은 지어내지 않는다', () => {
    expect(meaningOf('구매 시')).toBe('unknownCondition');
    expect(meaningOf('햇양파')).toBeNull();
    expect(meaningOf('100g당')).toBe('unit');
  });
});

describe('가격표 해석(요청서 표)', () => {
  it('판매가 + 단위가격 → 판매가만', () => expect(offer(read([num('12,980', 230, 200, 130), num('649', 160, 400, 30)], [word('판매가', 70, 240), word('100g당', 60, 400, 25), word('원', 240, 400, 30)]))).toEqual(['ok', ['판매가', 12980]]));
  it('정상가 / 행사카드 → 둘 다 조건과 함께', () => expect(offer(read([num('12,980', 600, 350, 80), num('15,980', 600, 200, 80)], [word('정상가', 60, 210), word('행사카드', 60, 360)]))).toEqual(['choose', ['정상가', 15980], ['행사카드', 12980]]));
  it('1개 / 2개 구매 시', () => expect(offer(read([num('3,000', 600, 200, 80), num('5,000', 600, 350, 80)], [word('1개', 60, 210), word('2개', 60, 360), word('구매', 160, 360), word('시', 260, 360)]))).toEqual(['choose', ['1개', 3000], ['2개 총', 5000, 2]]));
  it('100g당만 있으면 담기를 권하지 않는다', () => expect(offer(read([num('2,980', 300, 200, 130), num('100', 60, 230, 46)], [word('g당', 170, 230)]))).toEqual(['unitOnly']));
  it("'당'이 뭉개져도 100 옆의 금액은 단위가격으로 의심한다", () => expect(offer(read([num('2,980', 300, 200, 130), num('100', 60, 230, 46)]))).toEqual(['unitOnly']));
  it('1+1·용량·할인율·날짜·바코드 제외', () => expect(offer(read([num('1+1', 60, 60, 90), num('500', 60, 200, 36), num('20%', 200, 200, 90), num('12/20', 60, 300, 30), num('8801234567890', 60, 400, 24)], [word('mL', 125, 200, 30)]))).toEqual(['none']));
  it('흐린 숫자 / 잘린 숫자 / 자릿수가 안 맞는 숫자', () => {
    for (const bad of [{ blurry: true }, { clipped: true }, { consistent: false }, { confidence: 40 }]) expect(offer(read([num('12,980', 230, 200, 130, bad)]))).toEqual(['unclear']);
  });
  it('조건 없는 가격 두 개 → 고르지 않고 안내', () => expect(offer(read([num('4,980', 60, 200, 86), num('6,480', 520, 200, 86)]))).toEqual(['mixed']));
  it('조건이 분명한 것만 고를 수 있게 한다', () => expect(offer(read([num('4,980', 600, 200, 86), num('6,480', 600, 350, 86)], [word('행사카드', 60, 210)]))).toEqual(['mixed', ['행사카드', 4980]]));
  it('할인액과 구매 조건 금액은 가격이 아니다', () => {
    expect(offer(read([num('3,000', 200, 200, 90)], [word('할인', 470, 210)]))).toEqual(['none']);
    expect(offer(read([num('50,000', 200, 200, 90)], [word('원', 510, 210), word('이상', 560, 210)]))).toEqual(['none']);
  });
  it('쉼표·원 표시가 없어도 가장 큰 숫자면 가격', () => expect(offer(read([num('3500', 60, 200, 130)], [word('두부', 60, 100)]))).toEqual(['ok', ['', 3500]]));
});
