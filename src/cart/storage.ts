import { emptyCart, isValidPrice, MAX_QTY, type Cart, type CartLine } from './cart.ts';

const KEY = 'mart-calculator/cart-v1';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

function readLine(v: unknown): CartLine | null {
  if (!v || typeof v !== 'object') return null;
  const l = v as Record<string, unknown>;
  if (typeof l.id !== 'string' || !isValidPrice(l.price)) return null;
  if (!Number.isInteger(l.qty) || (l.qty as number) < 1 || (l.qty as number) > MAX_QTY) return null;
  if (!Number.isInteger(l.seq) || (l.seq as number) < 1) return null;
  const line: CartLine = { id: l.id, seq: l.seq as number, price: l.price, qty: l.qty as number };
  if (typeof l.label === 'string' && l.label) line.label = l.label.slice(0, 40);
  if (Number.isInteger(l.bundleSize) && (l.bundleSize as number) > 1) line.bundleSize = l.bundleSize as number;
  return line;
}

export function loadCart(store: Store): Cart {
  try {
    const raw = JSON.parse(store.getItem(KEY) ?? 'null') as Record<string, unknown> | null;
    if (!raw || !Array.isArray(raw.lines)) return emptyCart;
    const lines = raw.lines.map(readLine).filter((l): l is CartLine => l !== null);
    const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
    const adds = strings(raw.adds).filter((id) => lines.some((l) => l.id === id));
    let trash: Cart['trash'] = null;
    const t = raw.trash as { lines?: unknown; adds?: unknown; all?: unknown } | null;
    if (t && Array.isArray(t.lines)) {
      const gone = t.lines.flatMap((g: { line?: unknown; index?: unknown }) => {
        const line = readLine(g?.line);
        return line && Number.isInteger(g.index) && !lines.some((l) => l.id === line.id) ? [{ line, index: g.index as number }] : [];
      });
      if (gone.length) trash = { lines: gone, adds: strings(t.adds), all: t.all === true };
    }
    return { lines, adds, trash };
  } catch {
    return emptyCart;
  }
}

/** 저장에 성공했는지 돌려준다. 저장 공간이 막힌 경우 화면에서 알린다. */
export function saveCart(store: Store, cart: Cart): boolean {
  try { store.setItem(KEY, JSON.stringify(cart)); return true; } catch { return false; }
}
