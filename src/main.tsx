import { StrictMode, type ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App.tsx';
import './ui/styles.css';

async function boot() {
  let extra: ComponentProps<typeof App> = {};
  // 샘플 모드는 개발 서버에서만 존재한다. 빌드 결과에는 코드도 사진도 들어가지 않는다.
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('sample')) {
    const { sampleMode } = await import('./dev/sampleMode.tsx');
    extra = sampleMode();
  }
  createRoot(document.getElementById('root')!).render(<StrictMode><App {...extra} /></StrictMode>);
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch((e: unknown) => console.warn('오프라인 준비 실패', e));
  }
}
void boot();
