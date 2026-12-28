import type { Box, GrayImage } from '../vision/layout.ts';
import { ROI_ASPECT, ROI_WIDTH } from '../vision/roi.ts';
import { THUMB_H, THUMB_W } from '../scan/scene.ts';

type Source = HTMLVideoElement | HTMLCanvasElement;
const sizeOf = (s: Source) => (s instanceof HTMLVideoElement ? [s.videoWidth, s.videoHeight] : [s.width, s.height]) as [number, number];

/** 화면에 보이는 네모(CSS 픽셀). 낮은 화면에서는 높이에 맞춰 줄인다. */
export function roiOnScreen(viewW: number, viewH: number): Box {
  const w = Math.min(viewW * ROI_WIDTH, viewH * 0.86 * ROI_ASPECT), h = w / ROI_ASPECT;
  return { x: (viewW - w) / 2, y: (viewH - h) / 2, w, h };
}

/** 화면의 네모가 원본 영상의 어디인지(object-fit: cover 기준) */
export function roiInSource(srcW: number, srcH: number, viewW: number, viewH: number): Box {
  const r = roiOnScreen(viewW, viewH), k = Math.max(viewW / srcW, viewH / srcH);
  return { x: (r.x + (srcW * k - viewW) / 2) / k, y: (r.y + (srcH * k - viewH) / 2) / k, w: r.w / k, h: r.h / k };
}

export class FrameGrabber {
  private canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;

  private gray(src: Source, view: { w: number; h: number }, w: number, h: number): GrayImage | null {
    const [sw, sh] = sizeOf(src);
    if (!sw || !sh || !view.w || !view.h) return null;
    const r = roiInSource(sw, sh, view.w, view.h);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.ctx.imageSmoothingQuality = 'high';
    this.ctx.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, w, h);
    const { data } = this.ctx.getImageData(0, 0, w, h);
    const out = new Uint8Array(w * h);
    for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = (data[j]! * 77 + data[j + 1]! * 150 + data[j + 2]! * 29) >> 8;
    return { data: out, width: w, height: h };
  }

  /** 가운데 네모만 잘라 낸 흑백 사진. 메모리에서만 쓰고 저장하지 않는다. */
  read(src: Source, view: { w: number; h: number }, width: number): GrayImage | null {
    return this.gray(src, view, width, Math.round(width / ROI_ASPECT));
  }

  private small = document.createElement('canvas');
  private smallCtx = this.small.getContext('2d', { willReadFrequently: true })!;
  thumb(src: Source, view: { w: number; h: number }): Uint8Array | null {
    const [sw, sh] = sizeOf(src);
    if (!sw || !sh || !view.w || !view.h) return null;
    const r = roiInSource(sw, sh, view.w, view.h);
    if (this.small.width !== THUMB_W) { this.small.width = THUMB_W; this.small.height = THUMB_H; }
    this.smallCtx.imageSmoothingQuality = 'high';
    this.smallCtx.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, THUMB_W, THUMB_H);
    const { data } = this.smallCtx.getImageData(0, 0, THUMB_W, THUMB_H);
    const out = new Uint8Array(THUMB_W * THUMB_H);
    for (let i = 0; i < out.length; i++) out[i] = (data[i * 4]! * 77 + data[i * 4 + 1]! * 150 + data[i * 4 + 2]! * 29) >> 8;
    return out;
  }
}
