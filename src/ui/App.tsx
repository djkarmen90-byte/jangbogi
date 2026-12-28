import { useCallback, useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { useCamera } from '../camera/useCamera.ts';
import { cartReducer, cartTotal, formatWon, itemCount, MAX_QTY, type NewItem } from '../cart/cart.ts';
import { loadCart, saveCart } from '../cart/storage.ts';
import { useEngine } from '../ocr/useEngine.ts';
import type { Candidate } from '../price/interpret.ts';
import { useScanner } from '../scan/useScanner.ts';
import { CameraView } from './CameraView.tsx';
import { CartList, ClearDialog } from './CartList.tsx';
import { Keypad } from './Keypad.tsx';
import { useSheets } from './useSheets.ts';

/** 담은 직후 이 시간 안에 온 탭은 손이 떨려 두 번 눌린 것으로 보고 무시한다. */
const DOUBLE_TAP_MS = 700;
const TOAST_MS = 2200;

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const buzz = (ms: number) => { try { navigator.vibrate?.(ms); } catch { /* 진동 미지원 */ } };
const safeStorage = (): Storage | null => { try { return window.localStorage; } catch { return null; } };

interface Props { cameraSource?: () => Promise<MediaStream>; devTools?: ReactNode }

export function App({ cameraSource, devTools }: Props) {
  const [cart, dispatch] = useReducer(cartReducer, null, () => { const s = safeStorage(); return s ? loadCart(s) : { lines: [], adds: [], trash: null }; });
  const [saved, setSaved] = useState(true);
  useEffect(() => { const s = safeStorage(); setSaved(s ? saveCart(s, cart) : false); }, [cart]);

  const { sheets, open, close } = useSheets();
  const { state: engineState, engine, retry } = useEngine();
  const { state: camera, video, start } = useCamera(cameraSource);
  const live = camera.kind === 'live';
  const scanner = useScanner({ video, engine, active: live && !sheets.length && engineState.kind === 'ready' });
  const { view } = scanner;

  const total = cartTotal(cart), count = itemCount(cart);
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
  const say = useCallback((text: string) => setToast({ text, key: Date.now() }), []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), TOAST_MS); return () => clearTimeout(t); }, [toast]);

  const [lastLine, setLastLine] = useState<string | null>(null);
  const last = cart.lines.find((l) => l.id === lastLine);
  const quietUntil = useRef(0);
  const guarded = (fn: () => void) => () => { if (performance.now() >= quietUntil.current) fn(); };

  const add = (item: NewItem) => {
    const id = newId();
    quietUntil.current = performance.now() + DOUBLE_TAP_MS;
    dispatch({ type: 'add', id, item });
    setLastLine(id);
    say(`${formatWon(item.price)} 담았어요`);
    buzz(60);
  };

  // 손가락이 닿을 때 금액을 붙잡고, 뗄 때 그 금액만 담는다.
  const releaseTimer = useRef(0);
  const pressing = useRef(false);
  const onDown = (c: Candidate) => {
    if (performance.now() < quietUntil.current) return;
    clearTimeout(releaseTimer.current);
    pressing.current = scanner.press(c.id);
  };
  useEffect(() => {
    const drop = () => { clearTimeout(releaseTimer.current); releaseTimer.current = window.setTimeout(() => { if (pressing.current) { pressing.current = false; scanner.cancelPress(); } }, 150); };
    window.addEventListener('pointerup', drop); window.addEventListener('pointercancel', drop);
    return () => { window.removeEventListener('pointerup', drop); window.removeEventListener('pointercancel', drop); };
  });
  const onTap = (c: Candidate) => {
    if (performance.now() < quietUntil.current) return;
    // 화면 읽기 기능이나 키보드로 누르면 pointerdown 없이 click만 온다.
    if (!pressing.current && !scanner.press(c.id)) return say('가격이 방금 바뀌었어요. 다시 눌러 주세요');
    pressing.current = false;
    const picked = scanner.commit();
    if (!picked) return;
    const item: NewItem = { price: picked.amount };
    if (picked.label) item.label = picked.label;
    if (picked.bundleSize) item.bundleSize = picked.bundleSize;
    add(item);
  };

  const more = () => {
    if (!last) return;
    if (last.qty >= MAX_QTY) return say(`한 상품은 ${MAX_QTY}개까지 담을 수 있어요`);
    quietUntil.current = performance.now() + 350;
    dispatch({ type: 'more', id: last.id });
    say(`한 ${last.bundleSize ? '묶음' : '개'} 더 담았어요 · 모두 ${last.qty + 1}${last.bundleSize ? '묶음' : '개'}`);
    buzz(60);
  };
  const undo = () => {
    const id = cart.adds.at(-1), line = cart.lines.find((l) => l.id === id);
    if (!line) return say('취소할 상품이 없어요');
    quietUntil.current = performance.now() + 500;
    dispatch({ type: 'undoAdd' });
    say(`${formatWon(line.price)} 취소했어요`);
    buzz(30);
    if (line.qty === 1 && view.phase === 'locked') scanner.next();
  };
  // 목록에서 방금 담은 상품을 지웠다면 '한 개 더'를 보여 줄 대상이 없다.
  const orphan = view.phase === 'locked' && !last;
  useEffect(() => { if (orphan) scanner.next(); }, [orphan]);

  const { status, candidates } = view.shown;
  const guide =
    view.phase === 'locked' ? '다음 가격표를 비춰 주세요'
    : status === 'unitOnly' ? '포장지의 총가격을 비춰 주세요'
    : status === 'mixed' ? '가격이 여러 개예요. 한 상품만 네모에 맞춰 주세요'
    : status === 'unclear' ? '숫자가 잘 안 보여요. 숫자 전체를 네모 안에 또렷하게 비춰 주세요'
    : status === 'choose' ? '맞는 가격을 눌러 주세요'
    : '가격을 네모 안에 맞춰 주세요';

  const top = sheets.at(-1);
  const editing = top?.kind === 'price' ? cart.lines.find((l) => l.id === top.id) : undefined;
  const label = (c: Candidate) => (/^1개$|총$|1개$/.test(c.label) ? `${c.label} ` : '');

  return (
    <>
      <main className="app" inert={sheets.length > 0}>
        <h1 className="sr">장보기 계산기</h1>
        <header className="top">
          <div className="top-row">
            <span className="total-label">예상 합계</span>
            <button className="btn outline list-open" onClick={() => open({ kind: 'list' })}>담은 목록 {count}개</button>
          </div>
          <strong className={`total${total >= 10_000_000 ? ' long' : ''}`} data-testid="total">{formatWon(total)}</strong>
        </header>

        <CameraView
          state={camera} video={video} still={scanner.still} frozen={scanner.frozen} guide={guide}
          boxes={view.phase === 'ready' ? candidates : []} imageWidth={view.imageWidth} onStart={() => void start()}
        >
          {live && engineState.kind === 'ready' && view.phase !== 'locked' && (
            <button className={`btn freeze${scanner.slow || scanner.struggling ? ' suggest' : ''}`} onClick={guarded(scanner.frozen ? scanner.unfreeze : scanner.freeze)}>
              {scanner.frozen ? '다시 비추기' : '화면 고정 후 읽기'}
            </button>
          )}
          {toast && <p key={toast.key} className="toast">{toast.text}</p>}
          {devTools}
        </CameraView>

        <section className="bottom" aria-label="담기">
          {engineState.kind === 'preparing' && engineState.firstTime && (
            <p className="note" role="status">처음 한 번 준비 중 <b>{Math.round(engineState.progress * 100)}%</b> · 직접 입력 가능</p>
          )}
          {engineState.kind === 'failed' && (
            <p className="note warn" role="alert">가격 읽기 준비를 못 했어요. 인터넷을 확인해 주세요 <button className="btn outline" onClick={() => void retry()}>다시 준비</button></p>
          )}
          {engineState.kind === 'ready' && !engineState.offline && import.meta.env.PROD && <p className="note">통신이 끊기면 가격 읽기가 안 될 수 있어요</p>}
          {!saved && <p className="note warn">이 브라우저에서는 목록이 저장되지 않아요</p>}

          <div className="actions" data-phase={view.phase}>
            {view.phase === 'locked' && last ? (
              <>
                <p className="added">✓ {formatWon(last.price)} 담았어요 · {last.qty}{last.bundleSize ? '묶음' : '개'}</p>
                <div className="pair">
                  <button className="btn outline big" onClick={guarded(more)}>한 {last.bundleSize ? '묶음' : '개'} 더</button>
                  <button className="btn dark big" onClick={guarded(() => { scanner.next(); if (!live) open({ kind: 'keypad' }); })}>다음 상품</button>
                </div>
              </>
            ) : view.phase === 'ready' ? (
              candidates.map((c) => (
                <button key={c.id} className={`btn add${candidates.length === 1 ? ' fill' : ''}`} data-testid="add"
                  onPointerDown={() => onDown(c)} onClick={() => onTap(c)} onContextMenu={(e) => e.preventDefault()}>
                  {!label(c) && c.label && <small>{c.label}</small>}
                  <span>{label(c)}{formatWon(c.amount)} 담기</span>
                </button>
              ))
            ) : !live && camera.kind !== 'starting' && camera.kind !== 'checking' && camera.kind !== 'paused' || status === 'unitOnly' ? (
              <button className="btn add fill" onClick={guarded(() => open({ kind: 'keypad' }))}><span>금액 직접 입력</span></button>
            ) : (
              <button className="btn add fill" disabled>
                <span>{engineState.kind !== 'ready' ? '가격 읽기 준비 중' : view.almost ? '가격을 확인하고 있어요' : '가격을 찾고 있어요'}</span>
              </button>
            )}
          </div>
          <div className="pair always">
            <button className="btn outline" aria-disabled={!cart.adds.length} onClick={guarded(undo)}>방금 담은 것 취소</button>
            <button className="btn outline" onClick={guarded(() => open({ kind: 'keypad' }))}>직접 입력</button>
          </div>
        </section>
      </main>
      <p className="sr" role="status" aria-live="polite" data-testid="announce">{toast ? `${toast.text}. ` : ''}예상 합계 {formatWon(total)}</p>

      {sheets.some((s) => s.kind === 'list') && (
        <div inert={top?.kind !== 'list'}>
          <CartList cart={cart} dispatch={dispatch} onClose={close} onEdit={(id) => open({ kind: 'price', id })} onClear={() => open({ kind: 'clear' })} />
        </div>
      )}
      {top?.kind === 'keypad' && (
        <Keypad onClose={close} onDone={(price) => {
          if (performance.now() < quietUntil.current) return;
          add({ price }); scanner.lockManual(); close();
        }} />
      )}
      {editing && <Keypad current={editing.price} onClose={close} onDone={(price) => {
        dispatch({ type: 'setPrice', id: editing.id, price }); close();
      }} />}
      {top?.kind === 'clear' && <ClearDialog count={count} onNo={close} onYes={() => { dispatch({ type: 'clear' }); close(); }} />}
    </>
  );
}
