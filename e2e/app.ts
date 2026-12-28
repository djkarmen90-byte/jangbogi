import { chromium, expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export const URL_APP = 'http://localhost:4173/';

/** 샘플 사진을 이어 붙여 30fps 영상을 만든다. 크롬이 이것을 후면 카메라로 여긴다. */
function fakeCamera(scenes: [string, number][]): string {
  mkdirSync(path('../.fake-camera'), { recursive: true });
  const file = path(`../.fake-camera/${scenes.map(([n, s]) => `${n}-${s}`).join('_')}.mjpeg`);
  if (!existsSync(file)) writeFileSync(file, Buffer.concat(scenes.flatMap(([n, sec]) => { const jpg = readFileSync(path(`../samples/images/${n}.jpg`)); return Array<Buffer>(Math.round(sec * 30)).fill(jpg); })));
  return file;
}

interface Options { scenes?: [string, number][]; allow?: boolean; size?: { width: number; height: number }; script?: string }
export const test = base.extend<{ launch: (o?: Options) => Promise<{ page: Page; context: BrowserContext }> }>({
  launch: async ({}, use) => {
    const open: { close(): Promise<void> }[] = [];
    await use(async ({ scenes = [['basic-unit', 2]] as [string, number][], allow = true, size = { width: 360, height: 640 }, script } = {}) => {
      const browser = await chromium.launch({
        ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
        args: ['--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${fakeCamera(scenes)}`],
      });
      open.push(browser);
      const context = await browser.newContext({ viewport: size, hasTouch: true, isMobile: true, deviceScaleFactor: 2, locale: 'ko-KR', permissions: allow ? ['camera'] : [] });
      if (script) await context.addInitScript(script);
      const page = await context.newPage();
      await page.goto(URL_APP);
      return { page, context };
    });
    for (const b of open) await b.close();
  },
});
export { expect };
export const total = (p: Page) => p.getByTestId('total');
export const addButton = (p: Page) => p.getByTestId('add');
export const btn = (p: Page, name: string | RegExp) => p.getByRole('button', { name, exact: typeof name === 'string' });
export async function typePrice(p: Page, digits: string) {
  await btn(p, '직접 입력').click();
  for (const d of digits) await p.getByRole('dialog').getByRole('button', { name: d, exact: true }).click();
  await p.getByRole('dialog').getByRole('button', { name: /담기$/ }).click();
  await expect(p.getByRole('dialog')).toHaveCount(0);
}
