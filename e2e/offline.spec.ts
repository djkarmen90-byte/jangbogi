import { addButton, btn, expect, test, total, typePrice, URL_APP } from './app.ts';

test('준비가 끝난 뒤에는 통신 없이 다시 켜서 실제로 읽는다', async ({ launch }) => {
  const { page, context } = await launch();
  const outside: string[] = [];
  context.on('request', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(URL_APP)) outside.push(r.url()); });
  await expect(addButton(page)).toBeVisible({ timeout: 40_000 });
  await typePrice(page, '500');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  const again = await context.newPage();
  await page.close();
  const failed: string[] = [];
  again.on('requestfailed', (r) => failed.push(r.url()));
  await again.goto(URL_APP);
  await expect(total(again)).toHaveText('500원');
  await expect(addButton(again)).toHaveText('판매가12,980원 담기', { timeout: 40_000 });
  await again.waitForTimeout(400);
  await addButton(again).click();
  await expect(total(again)).toHaveText('13,480원');
  expect(failed).toEqual([]);
  expect(outside).toEqual([]);
});

test('준비 파일을 못 받으면 알리고, 직접 입력은 계속 된다', async ({ launch }) => {
  const { page, context } = await launch({ allow: false, script: `
    const real = window.fetch; window.fetch = (u, o) => String(u).includes('/ocr/') && !window.__ok ? Promise.reject(new TypeError('x')) : real(u, o);
    const W = window.Worker; window.Worker = class extends W { constructor(u, o) { if (!window.__ok) throw new Error('blocked'); super(u, o); } };` });
  await expect(page.getByText(/가격 읽기 준비를 못 했어요/)).toBeVisible();
  await typePrice(page, '700');
  await expect(total(page)).toHaveText('700원');
  await page.evaluate('window.__ok = true');
  await btn(page, '다시 준비').click();
  await expect(page.getByText(/가격 읽기 준비를 못 했어요/)).toHaveCount(0);
  await context.close();
});

test('홈 화면 설치 정보', async ({ launch }) => {
  const { page, context } = await launch({ allow: false });
  const m = await page.evaluate(async () => (await fetch('./manifest.webmanifest')).json());
  expect(m).toMatchObject({ name: '장보기 계산기', display: 'standalone', start_url: './', lang: 'ko' });
  expect(m.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
  await page.evaluate(() => navigator.serviceWorker.ready);
  const cdp = await context.newCDPSession(page);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  expect(installabilityErrors.filter((e) => e.errorId !== 'in-incognito')).toEqual([]);
});
