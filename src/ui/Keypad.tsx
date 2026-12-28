import { useEffect, useRef, useState } from 'react';
import { formatWon, isValidPrice, MAX_PRICE } from '../cart/cart.ts';

interface Props { current?: number; onDone: (price: number) => void; onClose: () => void }
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0'];

export function Keypad({ current, onDone, onClose }: Props) {
  const [text, setText] = useState('');
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const price = Number(text || '0');
  const ok = isValidPrice(price);
  const editing = current !== undefined;
  const type = (k: string) => setText((t) => { const next = (t + k).replace(/^0+/, ''); return Number(next || '0') > MAX_PRICE ? t : next; });
  return (
    <section className="sheet keypad" role="dialog" aria-modal="true" aria-labelledby="keypad-title">
      <header className="sheet-head">
        <h2 id="keypad-title" ref={title} tabIndex={-1}>{editing ? '가격 고치기' : '직접 입력'}</h2>
        <button className="btn plain" onClick={onClose}>닫기</button>
      </header>
      <output className={`keypad-amount${text ? '' : ' empty'}`} aria-live="polite">{formatWon(price)}</output>
      {editing && <p className="keypad-note">지금 가격 {formatWon(current)}</p>}
      <div className="keys">
        {KEYS.map((k) => <button key={k} className="key" onClick={() => type(k)}>{k}</button>)}
        <button className="key erase" aria-label="한 자리 지우기" onClick={() => setText((t) => t.slice(0, -1))}>지우기</button>
      </div>
      <button className="btn add wide" disabled={!ok} onClick={() => onDone(price)}>
        {ok ? `${formatWon(price)}${editing ? '으로 고치기' : ' 담기'}` : '금액을 눌러 주세요'}
      </button>
    </section>
  );
}
