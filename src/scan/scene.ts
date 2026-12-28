/** 아주 작은 흑백 축소판으로 "다른 곳을 비추고 있는지"만 빠르게 판단한다. */
export const THUMB_W = 24;
export const THUMB_H = 14;

/** 1이면 같은 장면, 0 근처면 전혀 다른 장면 */
export function similarity(a: Uint8Array, b: Uint8Array): number {
  let ma = 0, mb = 0;
  for (let i = 0; i < a.length; i++) { ma += a[i]!; mb += b[i]!; }
  ma /= a.length; mb /= b.length;
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { const p = a[i]! - ma, q = b[i]! - mb; ab += p * q; aa += p * p; bb += q * q; }
  const flat = a.length * 9; // 밝기 차이가 거의 없는 빈 화면
  if (aa < flat && bb < flat) return 1;
  if (aa < flat || bb < flat) return 0;
  // 가격표 모양은 다 비슷한 네모라, 모양이 닮아도 명암 차이가 크게 달라졌으면 다른 장면이다.
  const contrast = Math.sqrt(Math.min(aa, bb) / Math.max(aa, bb));
  return (ab / Math.sqrt(aa * bb)) * (contrast < 0.6 ? contrast : 1);
}

export class SceneTracker {
  private ref: Uint8Array | null = null;
  private prev: Uint8Array | null = null;
  private drift = 0;

  /** 지금 장면을 기준으로 삼는다. */
  mark(thumb: Uint8Array | null): void { this.ref = thumb; this.drift = 0; }

  /** changed: 기준 장면에서 벗어남, moving: 지금 흔들리는 중 */
  update(thumb: Uint8Array): { changed: boolean; moving: boolean } {
    const moving = this.prev !== null && similarity(this.prev, thumb) < 0.8;
    this.prev = thumb;
    if (!this.ref) { this.ref = thumb; return { changed: false, moving }; }
    const s = similarity(this.ref, thumb);
    this.drift = s < 0.55 ? this.drift + 1 : 0;
    if (s < 0.25 || this.drift >= 2) { this.mark(thumb); return { changed: true, moving }; }
    return { changed: false, moving };
  }
}
