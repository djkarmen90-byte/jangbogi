import { useEffect, useRef } from 'react';
import { cartTotal, formatWon, itemCount, lineName, lineTotal, MAX_QTY, type Cart, type CartAction } from '../cart/cart.ts';

interface Props {
  cart: Cart;
  dispatch: (a: CartAction) => void;
  onEdit: (id: string) => void;
  onClear: () => void;
  onClose: () => void;
}

export function CartList({ cart, dispatch, onEdit, onClear, onClose }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <section className="sheet list" role="dialog" aria-modal="true" aria-labelledby="list-title">
      <header className="sheet-head">
        <h2 id="list-title" ref={title} tabIndex={-1}>담은 목록 {itemCount(cart)}개</h2>
        <button className="btn plain" onClick={onClose}>닫기</button>
      </header>
      <p className="list-total"><span>예상 합계</span> <strong>{formatWon(cartTotal(cart))}</strong></p>
      {cart.trash && (
        <div className="restore">
          <span>{cart.trash.all ? '모두 지웠어요' : `${lineName(cart.trash.lines[0]!.line)} 지웠어요`}</span>
          <button className="btn outline" onClick={() => dispatch({ type: 'restore' })}>삭제 취소</button>
        </div>
      )}
      {!cart.lines.length && <p className="empty">아직 담은 상품이 없어요</p>}
      <ul className="lines">
        {cart.lines.map((l) => (
          <li key={l.id} aria-label={lineName(l)}>
            <div className="line-top">
              <div>
                <b>{lineName(l)}</b>
                {l.label && <span className="line-label">{l.bundleSize ? `${l.bundleSize}개 묶음` : l.label}</span>}
                <span className="line-price">{formatWon(l.price)} × {l.qty}{l.bundleSize ? '묶음' : '개'}</span>
              </div>
              <strong className="line-total">{formatWon(lineTotal(l))}</strong>
            </div>
            <div className="line-actions">
              <div className="stepper" role="group" aria-label={`${lineName(l)} 수량`}>
                <button aria-label={`${lineName(l)} 한 개 빼기`} disabled={l.qty <= 1} onClick={() => dispatch({ type: 'setQty', id: l.id, qty: l.qty - 1 })}>−</button>
                <span aria-live="polite">{l.qty}</span>
                <button aria-label={`${lineName(l)} 한 개 더하기`} disabled={l.qty >= MAX_QTY} onClick={() => dispatch({ type: 'setQty', id: l.id, qty: l.qty + 1 })}>+</button>
              </div>
              <button className="btn outline" aria-label={`${lineName(l)} 가격 수정`} onClick={() => onEdit(l.id)}>가격 수정</button>
              <button className="btn outline danger" aria-label={`${lineName(l)} 삭제`} onClick={() => dispatch({ type: 'remove', id: l.id })}>삭제</button>
            </div>
          </li>
        ))}
      </ul>
      {cart.lines.length > 0 && <button className="btn outline wide new-trip" onClick={onClear}>새 장보기</button>}
    </section>
  );
}

export function ClearDialog({ count, onYes, onNo }: { count: number; onYes: () => void; onNo: () => void }) {
  const no = useRef<HTMLButtonElement>(null);
  useEffect(() => no.current?.focus(), []);
  return (
    <div className="scrim">
      <div className="confirm" role="alertdialog" aria-modal="true" aria-labelledby="clear-title" aria-describedby="clear-text">
        <h2 id="clear-title">새로 장을 볼까요?</h2>
        <p id="clear-text">담은 상품 {count}개를 모두 지우고 0원부터 시작해요.</p>
        <button ref={no} className="btn outline wide" onClick={onNo}>그대로 두기</button>
        <button className="btn danger-fill wide" onClick={onYes}>모두 지우기</button>
      </div>
    </div>
  );
}
