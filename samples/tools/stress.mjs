// 개발용: 글꼴·기울기·흐림·밝기를 무작위로 바꾼 가격표를 만들어 "틀린 금액을 권하는 일"이 있는지 봅니다.
// 실행: npm run samples:stress  (컴퓨터로 그린 그림이라 실제 매장 인식률이 아닙니다)
import { chromium } from '@playwright/test';
import { mkdirSync, rmSync } from 'node:fs';
import { css } from './generate.mjs';
import { loadSample, realRecognizer } from '../../tests/helpers.ts';
import { readTag } from '../../src/ocr/readTag.ts';
import { interpret } from '../../src/price/interpret.ts';

const N = Number(process.argv[2] ?? 120), dir = new URL('../../.stress/', import.meta.url).pathname;
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir);
let seed = Number(process.argv[3] ?? 7); const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = (a) => a[Math.floor(rnd() * a.length)], range = (a, b) => a + rnd() * (b - a);
const fonts = ['Noto Sans CJK KR', 'DejaVu Sans', 'Liberation Sans', 'Liberation Sans Narrow', 'Noto Serif CJK KR', 'Roboto', 'Open Sans', 'Lato', 'Carlito'];
const price = () => { const v = pick([range(50, 999), range(100, 999), range(1000, 6000)]); return Math.round(v) * 10; };
const f = (n) => n.toLocaleString('ko-KR');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
const { ocr, close } = await realRecognizer();
const tally = { 정답: 0, '안내만(안전)': 0, 틀림: 0 };
for (let i = 0; i < N; i++) {
  const font = pick(fonts), fs = Math.round(range(100, 170)), w = pick([700, 900]), a = price(), b = a + price(), unit = Math.round(range(20, 990));
  const layout = pick(['unit', 'unit', 'plain', 'card', 'bundle', 'meat', 'won']);
  const num = (n, s = fs) => `<span style="font:${w} ${s}px '${font}'">${f(n)}</span>`;
  const [html, want] = {
    unit: [`<div class="name">국내산 감자 ${pick(['1kg', '500g', '3입'])}</div><div class="row"><b>${pick(['판매가', '행사가'])}</b><div>${num(a)}<span style="font-size:${fs * 0.4}px">원</span></div></div><div class="unit">100g당 ${f(unit)}원</div>`, [a]],
    plain: [`<div class="name">두부 한 모</div>${num(a)}`, [a]],
    won: [`<div class="name">바나나</div><div>${num(a).replace('>', '>₩')}</div>`, [a]],
    card: [`<div class="row mid"><b>정상가</b>${num(b, 92)}</div><div class="row mid red"><b>행사카드</b>${num(a, 92)}</div>`, [b, a]],
    bundle: [`<div class="row mid"><b>1개</b>${num(a, 92)}</div><div class="row mid red"><b>2개 구매 시</b>${num(b, 92)}</div>`, [a, b]],
    meat: [`<div class="name">한우 국거리</div><div class="row"><b style="font-size:${pick([46, 62])}px">100g당</b>${num(a, 130)}</div>`, []],
  }[layout];
  const blur = pick([0, 0, 1, 2, 3.5]), tf = `perspective(1700px) rotateY(${range(-12, 12)}deg) rotateX(${range(-10, 10)}deg) rotate(${range(-3.5, 3.5)}deg) scale(${range(0.6, 1)}) translate(${range(-60, 60)}px,${range(-30, 30)}px)`;
  await page.setContent(`<style>${css}</style><div style="transform:${tf};filter:blur(${blur}px) brightness(${range(0.55, 1.1)})"><div class="tag" style="background:${pick(['#fff', '#fff', '#ffe14d'])}">${html}</div></div>`);
  const path = `${dir}${i}-${layout}.jpg`; await page.screenshot({ path, type: 'jpeg', quality: 70 });
  const r = interpret(await readTag(loadSample(path), ocr)); const got = r.candidates.map((c) => c.amount);
  const ok = got.length === want.length && want.every((v) => got.includes(v));
  const wrong = got.some((v) => !want.includes(v));
  tally[wrong ? '틀림' : ok ? '정답' : '안내만(안전)']++;
  if (wrong || (!ok && process.env.V)) console.log(wrong ? '틀림' : '못읽음', path.split('/').pop(), font, w, 'blur', blur, '정답', want, '결과', r.status, got);
}
console.log(N, '장', tally); await browser.close(); await close();
