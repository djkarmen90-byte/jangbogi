import { describe, expect, it } from 'vitest';
import { cartReducer, cartTotal, emptyCart, formatWon, itemCount, type Cart, type CartAction } from '../src/cart/cart.ts';
import { loadCart, saveCart } from '../src/cart/storage.ts';

const run = (actions: CartAction[], from: Cart = emptyCart) => actions.reduce(cartReducer, from);
const add = (id: string, price: number): CartAction => ({ type: 'add', id, item: { price } });
const memory = (initial?: string) => { let v = initial ?? null; return { getItem: () => v, setItem: (_: string, x: string) => { v = x; } }; };

describe('장바구니 계산', () => {
  it('요청서 시나리오: 19,980 → 취소 16,480 → 첫 상품 삭제 3,500', () => {
    let c = run([add('a', 12980), add('b', 3500), { type: 'more', id: 'b' }]);
    expect(cartTotal(c)).toBe(19980);
    c = run([{ type: 'undoAdd' }], c);
    expect(cartTotal(c)).toBe(16480);
    expect(c.lines).toHaveLength(2);
    c = run([{ type: 'remove', id: 'a' }], c);
    expect(cartTotal(c)).toBe(3500);
  });
  it('묶음 5,000원은 두 배가 되지 않는다', () => {
    let c = run([{ type: 'add', id: 'a', item: { price: 5000, bundleSize: 2, label: '2개 총' } }]);
    expect([cartTotal(c), c.lines.length, itemCount(c)]).toEqual([5000, 1, 2]);
    c = run([{ type: 'more', id: 'a' }], c);
    expect(cartTotal(c)).toBe(10000);
  });
  it('가격이 같은 다른 상품은 별도 줄이다', () => {
    const c = run([add('a', 3500), add('b', 3500)]);
    expect(c.lines.map((l) => l.seq)).toEqual([1, 2]);
    expect(cartTotal(c)).toBe(7000);
  });
  it('같은 담기가 두 번 전달돼도 한 번만 더한다', () => expect(cartTotal(run([add('a', 3500), add('a', 3500)]))).toBe(3500));
  it('수량을 바꾼 뒤에도 최근 것부터 하나씩 취소한다', () => {
    let c = run([add('a', 1000), add('b', 200), { type: 'setQty', id: 'a', qty: 3 }]);
    expect(cartTotal(c)).toBe(3200);
    const seen = [];
    while (c.adds.length) { c = run([{ type: 'undoAdd' }], c); seen.push(cartTotal(c)); }
    expect(seen).toEqual([2200, 1200, 1000, 0]);
    expect(run([{ type: 'undoAdd' }], c)).toBe(c);
  });
  it('수량을 줄여도 취소 기록과 어긋나지 않는다', () => {
    const c = run([add('a', 1000), { type: 'setQty', id: 'a', qty: 5 }, { type: 'setQty', id: 'a', qty: 2 }]);
    expect(c.adds).toEqual(['a', 'a']);
  });
  it('가격 수정은 합계에 바로 반영되고 잘못된 값은 막는다', () => {
    const c = run([add('a', 1000), { type: 'more', id: 'a' }, { type: 'setPrice', id: 'a', price: 1500 }]);
    expect(cartTotal(c)).toBe(3000);
    for (const bad of [0, -5, 1.5, NaN, Infinity, 10_000_000]) expect(run([{ type: 'setPrice', id: 'a', price: bad }, add('z', bad)], c)).toEqual(c);
    for (const qty of [0, -1, 1.2, 100]) expect(run([{ type: 'setQty', id: 'a', qty }], c)).toEqual(c);
  });
  it('한 줄 삭제를 취소하면 자리·수량·취소 순서까지 돌아온다', () => {
    const before = run([add('a', 100), add('b', 200), { type: 'more', id: 'b' }, add('c', 300)]);
    const after = run([{ type: 'remove', id: 'b' }, { type: 'restore' }], before);
    expect(after.lines).toEqual(before.lines);
    expect(cartTotal(after)).toBe(800);
    expect(after.adds).toHaveLength(4);
  });
  it('전체 삭제를 취소하면 그 뒤에 담은 것도 함께 남는다', () => {
    const c = run([add('a', 100), add('b', 200), { type: 'clear' }, add('c', 50), { type: 'restore' }]);
    expect(cartTotal(c)).toBe(350);
    expect(c.lines.map((l) => l.seq)).toEqual([1, 2, 3]);
    expect(run([{ type: 'restore' }], c)).toBe(c);
  });
  it('금액 표시', () => expect(formatWon(1290000)).toBe('1,290,000원'));
});

describe('기기 저장', () => {
  it('저장했다가 그대로 되살린다(삭제 취소 포함)', () => {
    const s = memory(), c = run([add('a', 12980), add('b', 3500), { type: 'more', id: 'b' }, { type: 'remove', id: 'a' }]);
    expect(saveCart(s, c)).toBe(true);
    const back = loadCart(s);
    expect(back).toEqual(c);
    expect(cartTotal(run([{ type: 'restore' }], back))).toBe(19980);
  });
  it('깨진 자료는 버리고 멈추지 않는다', () => {
    expect(loadCart(memory('{oops'))).toEqual(emptyCart);
    const c = loadCart(memory(JSON.stringify({ lines: [{ id: 'a', seq: 1, price: -3, qty: 1 }, { id: 'b', seq: 2, price: 500, qty: 2 }], adds: ['a', 'b', 'b'] })));
    expect(cartTotal(c)).toBe(1000);
    expect(c.adds).toEqual(['b', 'b']);
  });
  it('저장 공간이 막히면 false를 돌려준다', () => expect(saveCart({ getItem: () => null, setItem: () => { throw new Error('quota'); } }, emptyCart)).toBe(false));
});
