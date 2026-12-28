import { beforeEach, describe, expect, it } from 'vitest';
import type { Candidate, Interpretation } from '../src/price/interpret.ts';
import { SceneTracker, THUMB_H, THUMB_W } from '../src/scan/scene.ts';
import { ScanSession } from '../src/scan/session.ts';
import { roiInSource } from '../src/camera/frame.ts';

const c = (amount: number, label = ''): Candidate => ({ id: `${amount}|${label}`, amount, label, box: { x: 0, y: 0, w: 1, h: 1 } });
const see = (...cs: Candidate[]): Interpretation => ({ status: cs.length > 1 ? 'choose' : cs.length ? 'ok' : 'none', candidates: cs });
let s: ScanSession, t: number;
const feed = (i: Interpretation, n = 1) => { for (let k = 0; k < n; k++) s.onReading(i, (t += 500)); };
const tap = (id: string) => (s.press(id, (t += 400)) ? s.commit() : null);
beforeEach(() => { s = new ScanSession(); t = 0; });

describe('담기 버튼 상태', () => {
  it('두 번 연달아 같아야 켜진다', () => {
    feed(see(c(12980))); expect(s.view().phase).toBe('searching');
    feed(see(c(3500))); expect(s.view().phase).toBe('searching');
    feed(see(c(3500))); expect(s.view().phase).toBe('ready');
  });
  it('5초 넘게 비춰도 저절로 담기지 않고, 담은 뒤에는 잠긴다', () => {
    feed(see(c(12980)), 12);
    expect(tap('12980|')?.amount).toBe(12980);
    expect(tap('12980|')).toBeNull();
    feed(see(c(12980)), 20);
    expect(s.view().phase).toBe('locked');
  });
  it('누르고 있는 동안 가격이 바뀌어도 누른 순간의 금액만 담는다', () => {
    feed(see(c(12980)), 2);
    s.press('12980|', (t += 400));
    feed(see(c(3500)), 5); s.onSceneChange();
    expect(s.view().shown.candidates[0]!.amount).toBe(12980);
    expect(s.commit()?.amount).toBe(12980);
  });
  it('누르다 만 사이 장면이 바뀌면 낡은 가격을 버린다', () => {
    feed(see(c(12980)), 2);
    s.press('12980|', (t += 400)); s.onSceneChange(); s.cancelPress();
    expect(s.view().phase).toBe('searching');
  });
  it('새 금액이 나타나자마자 온 탭은 무시한다', () => {
    feed(see(c(3500)), 2);
    expect(s.press('3500|', t + 100)).toBe(false);
    expect(s.press('3500|', t + 400)).toBe(true);
  });
  it('다른 금액이 한 번이라도 읽히면 버튼을 내린다', () => {
    feed(see(c(12980)), 2); feed(see(c(3500)));
    expect(s.view().phase).toBe('searching');
    expect(tap('12980|')).toBeNull();
  });
  it('후보 순서는 처음 그대로 유지한다', () => {
    const a = c(15980, '정상가'), b = c(12980, '행사카드');
    feed(see(a, b), 2); feed(see(b, a), 3);
    expect(s.view().shown.candidates.map((x) => x.amount)).toEqual([15980, 12980]);
  });
  it('장면이 바뀌거나 다음 상품을 누르면 같은 가격도 다시 담을 수 있다', () => {
    for (const unlock of [() => s.onSceneChange(), () => s.next(), () => feed(see(), 3)]) {
      feed(see(c(3500)), 2); expect(tap('3500|')?.amount).toBe(3500);
      unlock(); expect(s.view().phase).toBe('searching');
    }
    feed(see(c(3500)), 2); expect(tap('3500|')?.amount).toBe(3500);
  });
  it('직접 입력으로 담은 뒤 보고 있던 가격표를 다시 권하지 않는다', () => {
    s.lockManual(); feed(see(c(3500)), 10);
    expect(s.view().phase).toBe('locked');
  });
});

describe('장면 변화', () => {
  const picture = (shift: number, noise = 0) => Uint8Array.from({ length: THUMB_W * THUMB_H }, (_, i) => { const x = (i % THUMB_W) + shift, y = Math.floor(i / THUMB_W); return 120 + 90 * Math.sin(x / 2.1) * Math.cos(y / 2.5) + noise * ((i * 7919) % 11 - 5); });
  it('작은 떨림은 같은 장면, 옆으로 옮기면 다른 장면', () => {
    const k = new SceneTracker(); k.mark(picture(0));
    expect(k.update(picture(0.4, 1)).changed).toBe(false);
    expect(k.update(picture(0.6, 2)).changed).toBe(false);
    expect(k.update(picture(6)).changed).toBe(true);
  });

  it('같은 자리의 네모라도 가격표 → 빈 진열대는 다른 장면', () => {
    const rect = (v: number) => Uint8Array.from({ length: THUMB_W * THUMB_H }, (_, i) => (i % THUMB_W > 1 && i % THUMB_W < 22 && i > 48 && i < 290 ? v : 115));
    const k = new SceneTracker(); k.mark(rect(240));
    expect(k.update(rect(235)).changed).toBe(false);
    expect([k.update(rect(145)).changed, k.update(rect(145)).changed]).toContain(true);
  });
});

describe('화면 네모 ↔ 영상 좌표', () => {
  it('가운데를 자르고 영상 밖으로 나가지 않는다', () => {
    for (const [sw, sh] of [[1080, 1920], [1920, 1080], [640, 480]] as const) for (const [vw, vh] of [[360, 250], [412, 420], [360, 180]] as const) {
      const r = roiInSource(sw, sh, vw, vh);
      expect(r.x + r.w / 2).toBeCloseTo(sw / 2, 3); expect(r.y + r.h / 2).toBeCloseTo(sh / 2, 3);
      expect(r.x).toBeGreaterThanOrEqual(0); expect(r.y).toBeGreaterThanOrEqual(0);
    }
  });
});
