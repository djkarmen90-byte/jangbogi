import { useState } from 'react';

const images = import.meta.glob<string>('../../samples/images/*.jpg', { eager: true, query: '?url', import: 'default' });
const names = Object.fromEntries(Object.entries(images).map(([p, url]) => [p.split('/').pop()!.replace('.jpg', ''), url]));

/** 샘플 사진을 캔버스에 그려 카메라 영상처럼 흘려보낸다. 이후 과정은 실제 카메라와 같다. */
export function sampleMode() {
  const canvas = document.createElement('canvas');
  canvas.width = 1080; canvas.height = 1920;
  const ctx = canvas.getContext('2d')!;
  const picture = new Image();
  const first = new URLSearchParams(location.search).get('sample') || 'basic-unit';
  const show = (name: string) => { picture.src = names[name] ?? names['basic-unit']!; };
  show(first);
  setInterval(() => { if (picture.complete) ctx.drawImage(picture, 0, 0, 1080, 1920); }, 100);

  function Picker() {
    const [now, setNow] = useState(first);
    return (
      <label className="dev-picker">개발용 샘플{' '}
        <select value={now} onChange={(e) => { setNow(e.target.value); show(e.target.value); }}>
          {Object.keys(names).map((n) => <option key={n}>{n}</option>)}
        </select>
      </label>
    );
  }
  const source = async () => canvas.captureStream(10);
  return { cameraSource: source, devTools: <Picker /> };
}
