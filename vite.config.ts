import { createHash } from 'node:crypto';
import { createReadStream, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { CORE_PLAIN, CORE_SIMD, LANGS, OCR_CACHE, OCR_DIR, WORKER } from './src/ocr/assets.ts';

const root = import.meta.dirname;
const nm = (p: string) => join(root, 'node_modules', p);
const ocrFiles: Record<string, string> = {
  [WORKER]: nm('tesseract.js/dist/worker.min.js'),
  [CORE_SIMD]: nm(`tesseract.js-core/${CORE_SIMD}`),
  [CORE_PLAIN]: nm(`tesseract.js-core/${CORE_PLAIN}`),
  ...Object.fromEntries(LANGS.map((l) => [`${l}.traineddata.gz`, nm(`@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`)])),
};

/** 글자 인식 파일을 CDN이 아니라 이 앱의 주소에서 내려 주도록 한다. */
function selfHostedOcr(): Plugin {
  return {
    name: 'self-hosted-ocr',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = req.url?.split('?')[0]?.split(`/${OCR_DIR}/`)[1];
        const file = name ? ocrFiles[name] : undefined;
        if (!file) return next();
        res.setHeader('Content-Type', name!.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
        res.setHeader('Content-Length', statSync(file).size);
        createReadStream(file).pipe(res);
      });
    },
    generateBundle() {
      for (const [name, file] of Object.entries(ocrFiles)) this.emitFile({ type: 'asset', fileName: `${OCR_DIR}/${name}`, source: readFileSync(file) });
    },
  };
}

/** 빌드된 파일 목록을 넣어 서비스 워커를 만든다. */
function serviceWorker(): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    generateBundle(_, bundle) {
      const pub = join(root, 'public');
      const publicFiles = (readdirSync(pub, { recursive: true, withFileTypes: true }))
        .filter((d) => d.isFile()).map((d) => relative(pub, join(d.parentPath, d.name)).replaceAll('\\', '/'));
      const hash = createHash('sha256');
      const files = Object.keys(bundle).filter((f) => !f.startsWith(OCR_DIR) && !f.endsWith('.map')).sort();
      for (const f of files) { const b = bundle[f]!; hash.update(f).update(b.type === 'chunk' ? b.code : b.source); }
      for (const f of publicFiles) hash.update(f).update(readFileSync(join(pub, f)));
      const shell = ['./', ...new Set([...files.filter((f) => f !== 'index.html'), ...publicFiles])];
      const template = readFileSync(join(root, 'src/sw/sw.template.js'), 'utf8');
      this.emitFile({
        type: 'asset', fileName: 'sw.js',
        source: template.replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__SHELL__', JSON.stringify(shell)).replace('__OCR_CACHE__', OCR_CACHE),
      });
    },
  };
}

export default defineConfig({
  base: './', // 어떤 하위 주소에 올려도 동작
  plugins: [react(), selfHostedOcr(), serviceWorker()],
  build: { target: 'es2022' },
  // README의 임시 https 주소(cloudflared)로 휴대폰에서 시험할 때 필요
  preview: { port: 4173, allowedHosts: ['.trycloudflare.com'] },
});
