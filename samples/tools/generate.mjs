// 개발용 샘플 가격표 이미지를 그립니다. 실행: npm run samples
// 휴대폰 세로 화면(1080x1920)으로 찍은 것처럼 만들어 앱의 카메라 경로와 같은 크기로 시험합니다.
import { chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';
const out = fileURLToPath(new URL('../images/', import.meta.url));

const tag = (inner, css = '') => `<div class="tag" style="${css}">${inner}</div>`;
const name = (t) => `<div class="name">${t}</div>`;
const big = (n, won = '원', css = '') => `<div class="big" style="${css}">${n}<small>${won}</small></div>`;
const barcode = `<div class="bar"></div><div class="barnum">8801234567890</div>`;

export const SAMPLES = {
  'basic-unit': tag(name('국내산 양파 2kg') + `<div class="row"><b>판매가</b>${big('12,980')}</div><div class="unit">100g당 649원</div>`),
  'card': tag(name('참기름 선물세트') + `<div class="row mid"><b>정상가</b><span>15,980원</span></div><div class="row mid red"><b>행사카드</b><span>12,980원</span></div>`),
  'bundle': tag(name('맑은 콩나물') + `<div class="row mid"><b>1개</b><span>3,000원</span></div><div class="row mid red"><b>2개 구매 시</b><span>5,000원</span></div>`),
  'meat-unit-only': tag(name('한돈 삼겹살') + `<div class="row"><b style="font-size:62px">100g당</b>${big('2,980')}</div>`),
  'noise-with-price': tag(name('탄산수 500mL') + `<div class="row"><b class="badge">1+1</b>${big('3,980')}</div><div class="unit">20% 할인 &nbsp; 12/20 ~ 12/31</div>${barcode}`),
  'noise-only': tag(`<div class="row"><b class="badge">1+1</b><div class="big">20%<small> 할인</small></div></div><div class="unit">500mL &nbsp; 12/20 ~ 12/31</div>${barcode}`),
  'plain-number': tag(name('두부 한 모') + big('3,500', '')),
  'plain-3500': tag(name('애호박') + `<div class="row"><b>판매가</b>${big('3,500')}</div>`),
  'other-3500': tag(name('팽이버섯 묶음 상품') + `<div class="row"><b>판매가</b>${big('3,500')}</div><div class="unit">국내산 / 농산 코너</div>`, 'background:#ffe14d'),
  'strike': tag(name('고추장 1kg') + `<div class="old">15,980원</div>${big('12,980', '원', 'color:#d40000')}`),
  'yellow-red': tag(name('제주 감귤 한 상자') + `<div class="row"><b>행사가</b>${big('9,900', '원', 'color:#d40000')}</div>`, 'background:#ffe14d'),
  'two-products': `<div style="display:flex;gap:14px;width:940px">${['4,980', '6,480'].map((p, i) => tag(name(['우유', '치즈'][i]) + big(p, '원', 'font-size:112px'), 'width:463px')).join('')}</div>`,
  'blurry': `<div style="filter:blur(13px)">${tag(name('국내산 대파') + `<div class="row"><b>판매가</b>${big('2,980')}</div>`)}</div>`,
  'tilted-dim': `<div style="transform:perspective(1600px) rotateY(9deg) rotate(-2.2deg);filter:brightness(.62) blur(1.2px)">${tag(name('국내산 양파 2kg') + `<div class="row"><b>판매가</b>${big('12,980')}</div><div class="unit">100g당 649원</div>`)}</div>`,
  'million': tag(name('한우 명품 세트') + `<div class="row"><b>판매가</b>${big('1,290,000', '원', 'font-size:126px')}</div>`),
  'won-prefix': tag(name('현미 누룽지') + `<div class="row"><b>판매가</b><div class="big" style="font-size:150px">₩7,480</div></div>`),
  'inverse': tag(`<div style="color:#fff">${name('주말 특가')}<div class="row"><b>행사가</b>${big('8,900')}</div></div>`, 'background:#c81414'),
  'clipped-left': `<div style="transform:translateX(-160px)">${tag(big('12,980'))}</div>`,
  'bundle-other': tag(name('햇반 210g') + `<div class="row mid"><b>1개</b><span>1,980원</span></div><div class="row mid red"><b>3개 구매 시</b><span>4,950원</span></div>`),
  'empty-shelf': '<div style="width:900px;height:460px;background:#9c8f80"></div>',
};
export const css = `body{margin:0;width:1080px;height:1920px;background:linear-gradient(#8b8178,#6f675f);display:flex;align-items:center;justify-content:center;font-family:'Noto Sans CJK KR'}
.tag{box-sizing:border-box;width:910px;min-height:450px;background:#fff;color:#111;padding:20px 34px;box-shadow:0 6px 30px #0006;display:flex;flex-direction:column;justify-content:center}
.name{font-size:46px;font-weight:500;white-space:nowrap}.row{display:flex;align-items:center;gap:26px;white-space:nowrap}.row b{font-size:46px}
.big{font-size:176px;font-weight:900;line-height:1.25;letter-spacing:-3px;white-space:nowrap}.big small{font-size:.42em;letter-spacing:0}
.mid{justify-content:space-between}.mid span{font-size:104px;font-weight:900;line-height:1.4}.red{color:#d40000}
.unit{font-size:40px}.old{font-size:74px;text-decoration:line-through;text-decoration-thickness:6px}
.badge{background:#d40000;color:#fff;padding:0 22px;font-size:72px!important;border-radius:14px}
.bar{height:46px;width:420px;background:repeating-linear-gradient(90deg,#111 0 4px,#fff 4px 9px,#111 9px 12px,#fff 12px 19px)}.barnum{font-size:28px;letter-spacing:7px}`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH }); const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  for (const [k, html] of Object.entries(SAMPLES)) {
    await p.setContent(`<style>${css}</style>${html}`); await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: `${out}${k}.jpg`, type: 'jpeg', quality: 88 });
  }
  await b.close(); console.log(Object.keys(SAMPLES).length, '장 생성');
}
