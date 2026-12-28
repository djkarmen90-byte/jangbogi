/** 장바구니 계산. 화면이나 카메라를 전혀 모르는 순수한 계산만 둔다. 금액은 모두 원화 정수. */
export interface CartLine {
  id: string;
  /** '상품 3'의 3 */
  seq: number;
  /** 한 개(묶음이면 한 묶음)의 금액 */
  price: number;
  qty: number;
  label?: string;
  bundleSize?: number;
}
export interface Cart {
  lines: CartLine[];
  /** 담은 순서. 한 개를 담을 때마다 그 줄의 id가 하나씩 쌓인다. */
  adds: string[];
  /** 마지막으로 지운 것(한 줄 또는 전체) */
  trash: { lines: { line: CartLine; index: number }[]; adds: string[]; all: boolean } | null;
}
export interface NewItem { price: number; label?: string; bundleSize?: number }

export const MAX_PRICE = 9_999_999;
export const MAX_QTY = 99;
export const emptyCart: Cart = { lines: [], adds: [], trash: null };

export const isValidPrice = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= MAX_PRICE;
export const lineTotal = (l: CartLine) => l.price * l.qty;
/** 저장해 둔 합계를 쓰지 않고 항상 처음부터 다시 더한다. */
export const cartTotal = (c: Cart) => c.lines.reduce((sum, l) => sum + lineTotal(l), 0);
export const itemCount = (c: Cart) => c.lines.reduce((n, l) => n + l.qty * (l.bundleSize ?? 1), 0);
export const formatWon = (n: number) => `${n.toLocaleString('ko-KR')}원`;
export const lineName = (l: CartLine) => `상품 ${l.seq}`;

export type CartAction =
  | { type: 'add'; id: string; item: NewItem }
  | { type: 'more'; id: string }
  | { type: 'undoAdd' }
  | { type: 'setQty'; id: string; qty: number }
  | { type: 'setPrice'; id: string; price: number }
  | { type: 'remove'; id: string }
  | { type: 'clear' }
  | { type: 'restore' };

const dropLast = (adds: string[], id: string) => {
  const i = adds.lastIndexOf(id);
  return i < 0 ? adds : [...adds.slice(0, i), ...adds.slice(i + 1)];
};
const changeQty = (c: Cart, id: string, qty: number): Cart => ({ ...c, lines: c.lines.map((l) => (l.id === id ? { ...l, qty } : l)) });

export function cartReducer(cart: Cart, a: CartAction): Cart {
  switch (a.type) {
    case 'add': {
      if (!isValidPrice(a.item.price) || cart.lines.some((l) => l.id === a.id)) return cart;
      const line: CartLine = { id: a.id, seq: Math.max(0, ...cart.lines.map((l) => l.seq)) + 1, price: a.item.price, qty: 1 };
      if (a.item.label) line.label = a.item.label;
      if (a.item.bundleSize) line.bundleSize = a.item.bundleSize;
      return { ...cart, lines: [...cart.lines, line], adds: [...cart.adds, a.id] };
    }
    case 'more': {
      const line = cart.lines.find((l) => l.id === a.id);
      if (!line || line.qty >= MAX_QTY) return cart;
      return { ...changeQty(cart, a.id, line.qty + 1), adds: [...cart.adds, a.id] };
    }
    case 'undoAdd': {
      const id = cart.adds[cart.adds.length - 1];
      const line = cart.lines.find((l) => l.id === id);
      if (!id || !line) return cart;
      const adds = cart.adds.slice(0, -1);
      return line.qty > 1 ? { ...changeQty(cart, id, line.qty - 1), adds } : { ...cart, lines: cart.lines.filter((l) => l.id !== id), adds };
    }
    case 'setQty': {
      const line = cart.lines.find((l) => l.id === a.id);
      if (!line || !Number.isInteger(a.qty) || a.qty < 1 || a.qty > MAX_QTY) return cart;
      let adds = cart.adds;
      for (let i = line.qty; i < a.qty; i++) adds = [...adds, a.id];
      for (let i = line.qty; i > a.qty; i--) adds = dropLast(adds, a.id);
      return { ...changeQty(cart, a.id, a.qty), adds };
    }
    case 'setPrice':
      if (!isValidPrice(a.price)) return cart;
      return { ...cart, lines: cart.lines.map((l) => (l.id === a.id ? { ...l, price: a.price } : l)) };
    case 'remove': {
      const index = cart.lines.findIndex((l) => l.id === a.id);
      if (index < 0) return cart;
      return {
        lines: cart.lines.filter((l) => l.id !== a.id),
        adds: cart.adds.filter((id) => id !== a.id),
        trash: { lines: [{ line: cart.lines[index]!, index }], adds: cart.adds.filter((id) => id === a.id), all: false },
      };
    }
    case 'clear':
      if (!cart.lines.length) return cart;
      return { lines: [], adds: [], trash: { lines: cart.lines.map((line, index) => ({ line, index })), adds: cart.adds, all: true } };
    case 'restore': {
      if (!cart.trash) return cart;
      const { lines: gone, adds, all } = cart.trash;
      // 전체 삭제 뒤 새로 담은 것이 있으면 되살린 상품 뒤로 번호를 이어 준다.
      const shift = all ? Math.max(0, ...gone.map((g) => g.line.seq)) : 0;
      const lines = cart.lines.map((l) => (shift ? { ...l, seq: l.seq + shift } : l));
      for (const g of gone) lines.splice(Math.min(g.index, lines.length), 0, g.line);
      const used = new Set<number>();
      for (const [i, l] of lines.entries()) {
        let seq = l.seq;
        while (used.has(seq)) seq = Math.max(...lines.map((x) => x.seq)) + 1;
        used.add(seq);
        if (seq !== l.seq) lines[i] = { ...l, seq };
      }
      return { lines, adds: [...adds, ...cart.adds], trash: null };
    }
  }
}
