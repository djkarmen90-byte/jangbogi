import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { CameraError, CameraState } from '../camera/useCamera.ts';
import { roiOnScreen } from '../camera/frame.ts';
import type { Box } from '../vision/layout.ts';

const HELP: Record<CameraError, { title: string; body: string; retry: boolean }> = {
  denied: { title: '카메라 사용이 꺼져 있어요', body: '주소창 왼쪽 단추 → 권한 → 카메라를 ‘허용’으로 바꾼 뒤 다시 켜 주세요. 홈 화면 앱이면 휴대폰 설정 → 앱 → 권한에서 켤 수 있어요.', retry: true },
  busy: { title: '카메라를 쓸 수 없어요', body: '다른 앱이 카메라를 쓰고 있을 수 있어요. 카메라 앱이나 영상 통화를 닫고 다시 켜 주세요.', retry: true },
  insecure: { title: '이 주소에서는 카메라가 안 켜져요', body: '주소가 https:// 로 시작하는 곳에서 열어야 해요. 금액은 직접 입력할 수 있어요.', retry: false },
  unsupported: { title: '이 브라우저는 카메라를 못 써요', body: 'Chrome이나 삼성 인터넷으로 열어 주세요. 금액은 직접 입력할 수 있어요.', retry: false },
  missing: { title: '카메라를 찾지 못했어요', body: '카메라가 있는 휴대폰에서 열어 주세요. 금액은 직접 입력할 수 있어요.', retry: true },
  other: { title: '카메라를 켜지 못했어요', body: '잠시 뒤 다시 켜 주세요. 금액은 직접 입력할 수 있어요.', retry: true },
};

interface Props {
  state: CameraState;
  video: RefObject<HTMLVideoElement | null>;
  still: RefObject<HTMLCanvasElement | null>;
  frozen: boolean;
  guide: string;
  boxes: { id: string; box: Box }[];
  imageWidth: number;
  onStart: () => void;
  children?: ReactNode;
}

export function CameraView({ state, video, still, frozen, guide, boxes, imageWidth, onStart, children }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = host.current!;
    const watch = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const roi = roiOnScreen(size.w, size.h), k = roi.w / imageWidth;
  const live = state.kind === 'live';
  return (
    <div className="camera" ref={host}>
      <video ref={video} muted playsInline aria-hidden="true" style={{ visibility: live && !frozen ? 'visible' : 'hidden' }} />
      <canvas ref={still} aria-hidden="true" style={{ visibility: live && frozen ? 'visible' : 'hidden' }} />
      {live && size.w > 0 && (
        <>
          <div className="roi" style={{ left: roi.x, top: roi.y, width: roi.w, height: roi.h }}>
            {boxes.map(({ id, box }) => <i key={id} className="hit" data-testid="price-box" style={{ left: box.x * k - 14, top: box.y * k - 14, width: box.w * k + 20, height: box.h * k * 1.18 + 20 }} />)}
          </div>
          <p className="guide">{guide}</p>
        </>
      )}
      {state.kind === 'ask' && (
        <div className="camera-card">
          <p className="card-title">가격표를 읽으려면 카메라가 필요해요</p>
          <button className="btn light wide" onClick={onStart}>카메라 켜기</button>
          <p className="card-small">사진은 저장하거나 보내지 않아요</p>
        </div>
      )}
      {(state.kind === 'starting' || state.kind === 'checking' || state.kind === 'paused') && <div className="camera-card"><p className="card-title">카메라를 켜고 있어요</p></div>}
      {state.kind === 'error' && (
        <div className="camera-card" role="alert">
          <p className="card-title">{HELP[state.reason].title}</p>
          <p className="card-body">{HELP[state.reason].body}</p>
          {HELP[state.reason].retry && <button className="btn light wide" onClick={onStart}>카메라 다시 켜기</button>}
        </div>
      )}
      {children}
    </div>
  );
}
