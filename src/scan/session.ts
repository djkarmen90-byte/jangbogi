import type { Candidate, Interpretation } from '../price/interpret.ts';

/**
 * 담기 버튼에 무엇을 보여 줄지 정하는 상태 기계.
 *  searching → (같은 결과가 연달아) → ready → (누름) → locked → (장면 바뀜/다음 상품) → searching
 * 인식 결과가 장바구니를 바꾸는 길은 commit() 하나뿐이고, 한 번 담으면 잠긴다.
 */
export type Phase = 'searching' | 'ready' | 'locked';
export interface SessionView {
  phase: Phase;
  shown: Interpretation;
  /** 아직 확정되지 않았지만 읽는 중임을 알릴 때 */
  almost: boolean;
  last: Candidate | null;
}

const NONE: Interpretation = { status: 'none', candidates: [] };
export const STABLE_READS = 2;
/** 새 금액이 나타나자마자 눌린 탭은 이전 금액을 보고 누른 것일 수 있다. */
export const FRESH_GUARD_MS = 300;

const signature = (i: Interpretation) => `${i.status}:${i.candidates.map((c) => c.id).sort().join('/')}`;

export class ScanSession {
  private phase: Phase = 'searching';
  private shown: Interpretation = NONE;
  private shownSig = '';
  private pending = { sig: '', count: 0 };
  private misses = 0;
  private others = 0;
  private readyAt = 0;
  private pressed: Candidate | null = null;
  private sceneMoved = false;
  private last: Candidate | null = null;
  private lockSig: string | null = null;

  view(): SessionView {
    return { phase: this.phase, shown: this.shown, almost: this.phase === 'searching' && this.pending.count > 0 && /^(ok|choose)/.test(this.pending.sig), last: this.last };
  }

  /** 카메라 한 장을 읽은 결과. 돌려주는 값은 "같은 가격표가 다시 확인됨" 여부. */
  onReading(r: Interpretation, now: number): boolean {
    if (this.pressed) return false; // 누르고 있는 동안에는 버튼을 절대 바꾸지 않는다
    const sig = signature(r);
    if (this.phase === 'locked') {
      // 직접 입력으로 담은 경우, 그때 비추고 있던 가격표도 이미 담은 것으로 본다.
      this.lockSig ??= sig;
      if (sig === this.lockSig) { this.others = 0; return true; }
      if (++this.others < (r.candidates.length ? 2 : 3)) return false;
      this.reset();
    }
    if (this.phase === 'ready') {
      if (sig === this.shownSig) {
        this.misses = 0;
        // 버튼 순서는 처음 그대로 두고 카메라 속 테두리 위치만 새로 고친다.
        this.shown = { ...this.shown, candidates: this.shown.candidates.map((c) => ({ ...c, box: r.candidates.find((n) => n.id === c.id)?.box ?? c.box })) };
        return true;
      }
      if (!r.candidates.length && ++this.misses < 3) return false;
      this.reset();
    }
    this.pending = sig === this.pending.sig ? { sig, count: this.pending.count + 1 } : { sig, count: 1 };
    if (this.pending.count < STABLE_READS) {
      if (this.shown.status !== r.status && this.shown !== NONE) this.shown = NONE;
      return false;
    }
    this.shown = r;
    if (r.candidates.length) {
      this.phase = 'ready';
      this.shownSig = sig;
      this.readyAt = now;
      this.misses = 0;
      return true;
    }
    return false;
  }

  /** 가격표가 화면을 벗어나거나 장면이 바뀜 */
  onSceneChange(): void {
    if (this.pressed) { this.sceneMoved = true; return; }
    this.reset();
  }

  /** 손가락이 닿은 순간. 이때 버튼에 적힌 금액을 붙잡아 둔다. */
  press(id: string, now: number): boolean {
    if (this.phase !== 'ready' || now - this.readyAt < FRESH_GUARD_MS) return false;
    this.pressed = this.shown.candidates.find((c) => c.id === id) ?? null;
    return this.pressed !== null;
  }

  cancelPress(): void {
    this.pressed = null;
    if (this.sceneMoved) this.reset();
  }

  /** 손가락을 뗀 순간. 붙잡아 둔 금액을 한 번만 내준다. */
  commit(): Candidate | null {
    const c = this.pressed;
    if (!c) return null;
    this.lock(c, this.shownSig);
    return c;
  }

  /** 직접 입력으로 담은 뒤에도 '한 개 더 / 다음 상품'을 보여 준다. */
  lockManual(): void { this.lock(null, null); }

  next(): void { this.reset(); }

  private lock(c: Candidate | null, sig: string | null): void {
    this.reset();
    this.phase = 'locked';
    this.last = c;
    this.lockSig = sig;
  }

  private reset(): void {
    this.phase = 'searching';
    this.shown = NONE; this.shownSig = '';
    this.pending = { sig: '', count: 0 };
    this.misses = 0; this.others = 0;
    this.pressed = null; this.sceneMoved = false;
  }
}
