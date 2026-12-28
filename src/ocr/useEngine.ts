import { useCallback, useEffect, useRef, useState } from 'react';
import { cacheOcr, isOcrCached, startEngine } from './engine.ts';
import type { Recognizer } from './readTag.ts';

export type EngineState =
  | { kind: 'preparing'; progress: number; firstTime: boolean }
  | { kind: 'ready'; offline: boolean }
  | { kind: 'failed' };

export function useEngine() {
  const [state, setState] = useState<EngineState>({ kind: 'preparing', progress: 0, firstTime: false });
  const engine = useRef<Recognizer | null>(null);
  const busy = useRef(false);

  const prepare = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const firstTime = !(await isOcrCached());
      setState({ kind: 'preparing', progress: 0, firstTime });
      let offline = !firstTime;
      let last = 0;
      if (firstTime) {
        offline = await cacheOcr((p) => { if (p - last >= 0.02) { last = p; setState({ kind: 'preparing', progress: p, firstTime }); } }).catch(() => false);
        void navigator.storage?.persist?.().catch(() => false);
      }
      engine.current ??= await startEngine();
      // 앱 화면 파일까지 보관돼야 통신 없이 다시 켤 수 있다.
      const shell = 'serviceWorker' in navigator && import.meta.env.PROD
        ? await Promise.race([navigator.serviceWorker.ready.then(() => true, () => false), new Promise<boolean>((r) => setTimeout(() => r(false), 8000))])
        : false;
      setState({ kind: 'ready', offline: offline && shell });
    } catch (e) {
      console.warn('글자 인식 준비 실패', e);
      setState({ kind: 'failed' });
    } finally { busy.current = false; }
  }, []);

  useEffect(() => { void prepare(); }, [prepare]);
  useEffect(() => {
    if (state.kind !== 'failed' && !(state.kind === 'ready' && !state.offline)) return;
    const again = () => void prepare();
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, [state, prepare]);

  return { state, engine, retry: prepare };
}
