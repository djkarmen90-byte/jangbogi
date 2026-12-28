import { addButton, btn, expect, test, total, typePrice } from './app.ts';

test.describe('카메라로 담기 (가짜 카메라 + 실제 글자 인식)', () => {
  test('5초 비춰도 0원, 빠른 두 번 탭에도 한 번만 담김, 한 개 더·취소', async ({ launch }) => {
    const { page } = await launch();
    await expect(total(page)).toHaveText('0원');
    await expect(addButton(page)).toHaveText('판매가12,980원 담기', { timeout: 40_000 });
    await expect(page.getByTestId('price-box')).toBeVisible();
    await page.waitForTimeout(5000);
    await expect(total(page)).toHaveText('0원');
    const box = (await addButton(page).boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.touchscreen.tap(x, y); await page.touchscreen.tap(x, y); await page.touchscreen.tap(x - 60, y + 30);
    await expect(total(page)).toHaveText('12,980원');
    await expect(page.locator('.toast')).toHaveText('12,980원 담았어요');
    await expect(page.getByTestId('announce')).toContainText('예상 합계 12,980원');
    await page.waitForTimeout(5000); // 같은 가격표가 계속 읽혀도 그대로
    await expect(total(page)).toHaveText('12,980원');
    await expect(addButton(page)).toHaveCount(0);
    await btn(page, '한 개 더').click();
    await expect(total(page)).toHaveText('25,960원');
    await page.waitForTimeout(600);
    await btn(page, '방금 담은 것 취소').click();
    await expect(total(page)).toHaveText('12,980원');
    await page.waitForTimeout(600);
    await btn(page, '다음 상품').click();
    await expect(addButton(page)).toBeVisible();
    await expect(total(page)).toHaveText('12,980원');
  });

  test('가격이 같은 다른 상품으로 옮기면 잠금이 풀리고 또 담을 수 있다', async ({ launch }) => {
    const { page } = await launch({ scenes: [['plain-3500', 7], ['empty-shelf', 1], ['other-3500', 7], ['empty-shelf', 1]] });
    await addButton(page).click({ timeout: 40_000 });
    await expect(total(page)).toHaveText('3,500원');
    await expect(addButton(page)).toHaveText(/3,500원 담기/, { timeout: 30_000 });
    await page.waitForTimeout(400);
    await addButton(page).click();
    await expect(total(page)).toHaveText('7,000원');
    await btn(page, '담은 목록 2개').click();
    await expect(page.getByRole('listitem')).toHaveCount(2);
  });

  test('정상가/행사카드 중 누른 금액만 담긴다', async ({ launch }) => {
    const { page } = await launch({ scenes: [['card', 2]] });
    await expect(addButton(page)).toHaveCount(2, { timeout: 40_000 });
    await expect(addButton(page).nth(0)).toHaveText('정상가15,980원 담기');
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: /행사카드/ }).click();
    await expect(total(page)).toHaveText('12,980원');
    await btn(page, '담은 목록 1개').click();
    await expect(page.getByRole('listitem')).toContainText('행사카드');
  });

  test('2개 묶음은 5,000원 한 줄로 기록된다', async ({ launch }) => {
    const { page } = await launch({ scenes: [['bundle', 2]] });
    await expect(btn(page, '1개 3,000원 담기')).toBeVisible({ timeout: 40_000 });
    await page.waitForTimeout(400);
    await btn(page, '2개 총 5,000원 담기').click();
    await expect(total(page)).toHaveText('5,000원');
    await btn(page, '담은 목록 2개').click();
    await expect(page.getByRole('listitem')).toHaveCount(1);
    await expect(page.getByRole('listitem')).toContainText('5,000원 × 1묶음');
  });

  test('단위가격만 있으면 안내와 직접 입력, 섞이면 안내만', async ({ launch }) => {
    const meat = await launch({ scenes: [['meat-unit-only', 2]] });
    await expect(meat.page.getByText('포장지의 총가격을 비춰 주세요')).toBeVisible({ timeout: 40_000 });
    await expect(btn(meat.page, '금액 직접 입력')).toBeVisible();
    await expect(addButton(meat.page)).toHaveCount(0);
    const two = await launch({ scenes: [['two-products', 2]] });
    await expect(two.page.getByText(/가격이 여러 개예요/)).toBeVisible({ timeout: 40_000 });
    await expect(addButton(two.page)).toHaveCount(0);
  });

  test('화면 고정 후 읽기', async ({ launch }) => {
    const { page } = await launch({ scenes: [['yellow-red', 2]] });
    await btn(page, '화면 고정 후 읽기').click({ timeout: 40_000 });
    await expect(btn(page, '다시 비추기')).toBeVisible();
    await expect(addButton(page)).toHaveText('행사가9,900원 담기');
    await page.waitForTimeout(400);
    await addButton(page).click();
    await expect(total(page)).toHaveText('9,900원');
    await expect(page.locator('video')).toBeVisible();
  });

  test('화면을 떠나면 카메라를 끄고 돌아오면 다시 읽는다. 마이크는 요청하지 않는다', async ({ launch }) => {
    const { page } = await launch({ script: `
      window.__calls = []; window.__tracks = [];
      const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (c) => { window.__calls.push(c); const s = await real(c); window.__tracks.push(...s.getTracks()); return s; };
      let state = 'visible'; Object.defineProperty(document, 'visibilityState', { get: () => state });
      window.__go = (v) => { state = v; document.dispatchEvent(new Event('visibilitychange')); };` });
    await expect(addButton(page)).toBeVisible({ timeout: 40_000 });
    await page.evaluate('__go("hidden")');
    await expect(addButton(page)).toHaveCount(0);
    expect(await page.evaluate('__tracks.every((t) => t.readyState === "ended")')).toBe(true);
    await page.evaluate('__go("visible")');
    await expect(addButton(page)).toBeVisible();
    expect(await page.evaluate('__calls.every((c) => c.audio === false && c.video.facingMode.ideal === "environment")')).toBe(true);
  });
});

test.describe('카메라 없이', () => {
  test('권한 거부 상태에서 직접 입력으로 장보기를 끝낸다', async ({ launch }) => {
    const { page } = await launch({ allow: false });
    const ask = btn(page, '카메라 켜기');
    if (await ask.isVisible().catch(() => false)) { await expect(page.getByText('가격표를 읽으려면 카메라가 필요해요')).toBeVisible(); await ask.click(); }
    await expect(page.getByText('카메라 사용이 꺼져 있어요')).toBeVisible();

    // 요청서 시나리오 1
    await typePrice(page, '12980');
    await expect(total(page)).toHaveText('12,980원');
    await page.waitForTimeout(800);
    await typePrice(page, '3500');
    await page.waitForTimeout(800);
    await btn(page, '한 개 더').click();
    await expect(total(page)).toHaveText('19,980원');
    await page.waitForTimeout(600);
    await btn(page, '방금 담은 것 취소').click();
    await expect(total(page)).toHaveText('16,480원');

    await btn(page, '담은 목록 2개').click();
    await btn(page, '상품 1 삭제').click();
    await expect(page.locator('.list-total')).toContainText('3,500원');
    await btn(page, '삭제 취소').click();
    await expect(page.locator('.list-total')).toContainText('16,480원');

    // 수량·가격 수정
    await btn(page, '상품 2 한 개 더하기').click();
    await btn(page, '상품 1 가격 수정').click();
    const pad = page.getByRole('dialog', { name: '가격 고치기' });
    for (const d of ['1', '0', '00', '0']) await pad.getByRole('button', { name: d, exact: true }).click();
    await pad.getByRole('button', { name: '한 자리 지우기' }).click();
    await pad.getByRole('button', { name: '1,000원으로 고치기' }).click();
    await expect(page.locator('.list-total')).toContainText('8,000원');

    // 앱을 다시 켜도 그대로
    await page.reload();
    await expect(total(page)).toHaveText('8,000원');

    // 새 장보기: 확인 → 전체 삭제 → 취소
    await btn(page, '담은 목록 3개').click();
    await btn(page, '새 장보기').click();
    await btn(page, '그대로 두기').click();
    await expect(page.getByRole('listitem')).toHaveCount(2);
    await btn(page, '새 장보기').click();
    await btn(page, '모두 지우기').click();
    await expect(page.locator('.list-total')).toContainText('0원');
    await btn(page, '삭제 취소').click();
    await expect(page.locator('.list-total')).toContainText('8,000원');
    await page.goBack(); // 휴대폰의 '뒤로'는 목록만 닫는다
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(total(page)).toHaveText('8,000원');
  });

  test('빈 값·0원은 담을 수 없다', async ({ launch }) => {
    const { page } = await launch({ allow: false });
    await btn(page, '직접 입력').click();
    const pad = page.getByRole('dialog');
    await expect(pad.getByRole('button', { name: '금액을 눌러 주세요' })).toBeDisabled();
    await pad.getByRole('button', { name: '0', exact: true }).click();
    await expect(pad.getByRole('button', { name: '금액을 눌러 주세요' })).toBeDisabled();
    for (const d of '99999999') await pad.getByRole('button', { name: d, exact: true }).click();
    await expect(pad.getByRole('button', { name: '9,999,999원 담기' })).toBeEnabled();
  });

  test('카메라 사용 중 / https 아님 안내', async ({ launch }) => {
    const busy = await launch({ script: `navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('x', 'NotReadableError'); };` });
    await expect(busy.page.getByText(/다른 앱이 카메라를 쓰고/)).toBeVisible();
    const http = await launch({ script: `Object.defineProperty(window, 'isSecureContext', { get: () => false });` });
    await expect(http.page.getByText(/https:\/\/ 로 시작하는/)).toBeVisible();
    await expect(btn(http.page, '직접 입력')).toBeVisible();
  });
});

test('360px 낮은 화면 + 큰 글씨: 단추가 화면 안에 있고, 담은 뒤 잠금이 유지된다', async ({ launch }) => {
  const { page } = await launch({ scenes: [['million', 2]], size: { width: 360, height: 560 }, script: `addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = '21px'; })` });
  const inside = async (name: string) => { const b = (await btn(page, name).boundingBox())!; expect(b.y + b.height, name).toBeLessThanOrEqual(560); expect(b.x + b.width, name).toBeLessThanOrEqual(360); expect(b.height, name).toBeGreaterThanOrEqual(56); };
  await expect(addButton(page)).toBeVisible({ timeout: 40_000 });
  await inside('방금 담은 것 취소'); await inside('직접 입력');
  await page.waitForTimeout(400);
  await addButton(page).click();
  await page.waitForTimeout(6000);
  await expect(btn(page, '한 개 더')).toBeVisible();
  await inside('한 개 더'); await inside('다음 상품'); await inside('방금 담은 것 취소'); await inside('직접 입력');
  expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.total, .btn, .added')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent))).toEqual([]);
});
