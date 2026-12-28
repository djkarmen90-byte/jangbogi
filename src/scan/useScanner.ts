import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { FrameGrabber } from '../camera/frame.ts';
import { readTag, type Recognizer } from '../ocr/readTag.ts';
import { interpret, type Candidate } from '../price/interpret.ts';
import { SceneTracker } from './scene.ts';
import { ScanSession, type SessionView } from './session.ts';

const TICK_MS = 120;
const FULL_WIDTH = 960;
const LIGHT_WIDTH = 720;

interface Options {
  video: RefObject<HTMLVideoElement | null>;
  engine: RefObject<Recognizer | null>;
  active: boolean;
}

/** 카메라 영상 → 글자 인식 → 버튼 상태를 잇는 반복 작업. 인식은 항상 한 번에 하나만 한다. */
export function useScanner({ video, engine, active }: Options) {
  const session = useMemo(() => new ScanSession(), []);
  const [view, setView] = useState<SessionView & { imageWidth: number }>(() => ({ ...session.view(), imageWidth: FULL_WIDTH }));
  const [frozen, setFrozen] = useState(false);
  const [slow, setSlow] = useState(false);
  const [struggling, setStruggling] = useState(false);
  const still = useRef<HTMLCanvasElement>(null);
  const width = useRef(FULL_WIDTH);
  const imageWidth = useRef(FULL_WIDTH);
  const epoch = useRef(0); // 장면이 바뀌면 올려서, 늦게 끝난 인식 결과를 버린다
  const tracker = useMemo(() => new SceneTracker(), []);
  const refresh = useCallback(() => setView({ ...session.view(), imageWidth: imageWidth.current }), [session]);

  const discard = useCallback(() => { epoch.current++; tracker.mark(null); }, [tracker]);

  useEffect(() => {
    if (!active) return;
    const grab = new FrameGrabber();
    let alive = true, busy = false, nextAt = 0, average = 0, stillReads = 0, blind = 0, viewSize = '';
    discard();

    const tick = () => {
      const src = frozen ? still.current : video.current;
      if (!src || (src instanceof HTMLVideoElement && src.readyState < 2)) return;
      const size = { w: src.clientWidth, h: src.clientHeight };
      const now = performance.now();
      let moving = false;
      // 버튼이 바뀌어 카메라 칸 크기가 달라진 것은 장면이 바뀐 것이 아니다.
      const nowSize = `${size.w}x${size.h}`;
      if (viewSize && nowSize !== viewSize) { epoch.current++; tracker.mark(null); }
      viewSize = nowSize;
      if (!frozen) {
        const thumb = grab.thumb(src, size);
        if (!thumb) return;
        const m = tracker.update(thumb);
        moving = m.moving;
        if (m.changed) { epoch.current++; session.onSceneChange(); refresh(); nextAt = Math.min(nextAt, now + 60); }
      }
      if (busy || now < nextAt || moving || !engine.current) return;

      // 멈춘 화면은 크기를 바꿔 두 번 읽어 서로 맞는지 확인한다.
      const w = frozen ? (stillReads++ % 2 ? 860 : FULL_WIDTH) : width.current;
      const img = grab.read(src, size, w);
      const seen = frozen ? null : grab.thumb(src, size);
      if (!img) return;
      busy = true;
      const mine = epoch.current;
      const fresh = () => alive && mine === epoch.current;
      readTag(img, engine.current, fresh).then((reading) => {
        const took = performance.now() - now;
        average = average ? average * 0.7 + took * 0.3 : took;
        if (average > 1800) width.current = LIGHT_WIDTH;
        setSlow(average > 2600);
        const settled = session.view().phase === 'locked' ? 900 : session.view().phase === 'ready' ? 600 : 100;
        nextAt = performance.now() + Math.max(settled, Math.min(1500, average * 0.5));
        if (!reading || !fresh()) return;
        const result = interpret(reading);
        imageWidth.current = w;
        const same = session.onReading(result, performance.now());
        if (same && seen) tracker.mark(seen); // 같은 가격표임을 확인했으니 기준 장면도 새로 맞춘다
        blind = result.status === 'unclear' || (frozen && !result.candidates.length) ? blind + 1 : 0;
        setStruggling(blind >= 4);
        refresh();
      }).catch((e: unknown) => { console.warn('인식 실패', e); nextAt = performance.now() + 1500; })
        .finally(() => { busy = false; });
    };
    const timer = setInterval(tick, TICK_MS);
    return () => { alive = false; clearInterval(timer); epoch.current++; };
  }, [active, frozen, video, engine, session, tracker, refresh, discard]);

  // 카메라가 멈췄다 돌아오면 이전 결과를 그대로 믿지 않는다.
  useEffect(() => { if (!active && session.view().phase === 'ready') { session.onSceneChange(); refresh(); } }, [active, session, refresh]);

  const unfreeze = useCallback(() => { setFrozen(false); setStruggling(false); }, []);
  return {
    view, frozen, slow, struggling, still,
    press: (id: string) => session.press(id, performance.now()),
    cancelPress: () => { session.cancelPress(); refresh(); },
    commit: (): Candidate | null => {
      const c = session.commit();
      if (c) { discard(); unfreeze(); }
      refresh();
      return c;
    },
    lockManual: () => { session.lockManual(); discard(); unfreeze(); refresh(); },
    next: () => { session.next(); discard(); unfreeze(); refresh(); },
    unfreeze: () => { session.onSceneChange(); unfreeze(); refresh(); },
    freeze: () => {
      const v = video.current, c = still.current;
      if (!v?.videoWidth || !c) return;
      c.width = v.videoWidth; c.height = v.videoHeight;
      c.getContext('2d')!.drawImage(v, 0, 0);
      session.onSceneChange();
      setFrozen(true); refresh();
    },
  };
}
