import { useCallback, useEffect, useRef, useState } from 'react';

export type CameraError = 'denied' | 'busy' | 'insecure' | 'unsupported' | 'missing' | 'other';
export type CameraState = { kind: 'checking' | 'ask' | 'starting' | 'live' | 'paused' } | { kind: 'error'; reason: CameraError };

const GRANTED_KEY = 'mart-calculator/camera-ok';
const remember = (ok: boolean) => { try { if (ok) localStorage.setItem(GRANTED_KEY, '1'); else localStorage.removeItem(GRANTED_KEY); } catch { /* 저장이 막혀도 동작에는 지장 없음 */ } };
const remembered = () => { try { return localStorage.getItem(GRANTED_KEY) === '1'; } catch { return false; } };

export function reasonOf(e: unknown): CameraError {
  switch ((e as DOMException)?.name) {
    case 'NotAllowedError': case 'SecurityError': return 'denied';
    case 'NotReadableError': case 'AbortError': return 'busy';
    case 'NotFoundError': return 'missing';
    default: return 'other';
  }
}

async function openRearCamera(): Promise<MediaStream> {
  const video: MediaTrackConstraints = { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } };
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: false, video });
  } catch (e) {
    if ((e as DOMException)?.name !== 'OverconstrainedError') throw e;
    return navigator.mediaDevices.getUserMedia({ audio: false, video: true });
  }
}

/** source를 주면 실제 카메라 대신 그 영상을 쓴다(개발용 샘플 모드). */
export function useCamera(source?: () => Promise<MediaStream>) {
  const [state, setState] = useState<CameraState>({ kind: 'checking' });
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const turn = useRef(0); // 늦게 도착한 이전 요청의 카메라가 켜진 채 남지 않게 한다
  const wanted = useRef(false);

  const stop = useCallback(() => {
    turn.current++;
    stream.current?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  }, []);

  const start = useCallback(async () => {
    if (!source) {
      if (!window.isSecureContext) return setState({ kind: 'error', reason: 'insecure' });
      if (!navigator.mediaDevices?.getUserMedia) return setState({ kind: 'error', reason: 'unsupported' });
    }
    stop();
    const mine = turn.current;
    wanted.current = true;
    setState({ kind: 'starting' });
    try {
      const s = await (source ?? openRearCamera)();
      if (mine !== turn.current) { s.getTracks().forEach((t) => t.stop()); return; }
      stream.current = s;
      const track = s.getVideoTracks()[0]!;
      track.onended = () => { stop(); setState({ kind: 'error', reason: 'busy' }); };
      void track.applyConstraints?.({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => undefined);
      const el = video.current;
      if (el) { el.srcObject = s; await el.play().catch(() => undefined); }
      if (mine !== turn.current) return;
      if (!source) remember(true);
      setState({ kind: 'live' });
    } catch (e) {
      if (mine !== turn.current) return;
      const reason = reasonOf(e);
      if (reason === 'denied') remember(false);
      setState({ kind: 'error', reason });
    }
  }, [source, stop]);

  useEffect(() => {
    let alive = true;
    let permission: PermissionStatus | null = null;
    void (async () => {
      if (source || !window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return void start();
      let answer: PermissionState | 'unknown' = 'unknown';
      try {
        permission = await navigator.permissions.query({ name: 'camera' as PermissionName });
        answer = permission.state;
        // 설정에서 권한을 다시 허용하고 돌아오면 바로 켠다.
        permission.onchange = () => { if (permission?.state === 'granted' && !stream.current && document.visibilityState === 'visible') void start(); };
      } catch { /* 권한 조회를 지원하지 않는 브라우저 */ }
      if (!alive) return;
      if (answer === 'granted' || (answer === 'unknown' && remembered())) void start();
      else if (answer === 'denied') setState({ kind: 'error', reason: 'denied' });
      else setState({ kind: 'ask' });
    })();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (!wanted.current || (!stream.current && turn.current === 0)) return;
        // 권한 창이 떠 있는 동안에는 멈추지 않는다.
        if (!stream.current) return;
        stop();
        setState({ kind: 'paused' });
      } else if (wanted.current && !stream.current) {
        setState((s) => { if (s.kind === 'paused' || (s.kind === 'error' && s.reason === 'busy')) queueMicrotask(() => void start()); return s; });
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => { alive = false; if (permission) permission.onchange = null; document.removeEventListener('visibilitychange', onVisibility); stop(); };
  }, [source, start, stop]);

  return { state, video, start };
}
