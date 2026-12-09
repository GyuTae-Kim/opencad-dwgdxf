import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { siteLocalization } from 'opencad-site-kit/i18n/localization-plugin';
import { siteMetadata } from 'opencad-site-kit/seo/site-plugin';
import { serviceWorker } from 'opencad-site-kit/pwa/sw-plugin';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { offline, site } from './tools/site.mjs';
import { WeightedSequencer } from './tests/weighted-sequencer';

/**
 * pdf.js가 필요할 때 받아 가는 자료(표준 글꼴, CMap, 그림 해독 wasm, ICC)를 `pdfjs/` 아래로 낸다.
 * 개발 서버는 node_modules에서 바로 주고, 빌드는 같은 경로로 복사한다(PDF 언더레이를 쓸 때만 받는다).
 */
function pdfjsAssets(): Plugin {
  const root = join(process.cwd(), 'node_modules/pdfjs-dist');
  const dirs = ['standard_fonts', 'cmaps', 'wasm', 'iccs'];
  const skip = /^quickjs/;
  return {
    name: 'opencad-pdfjs-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = /\/pdfjs\/([a-z_]+)\/([\w.-]+)$/.exec((req.url ?? '').split('?')[0]!);
        if (!m || !dirs.includes(m[1]!) || skip.test(m[2]!)) return next();
        try {
          const data = readFileSync(join(root, m[1]!, m[2]!));
          res.setHeader('Content-Type', m[2]!.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream');
          res.end(data);
        } catch {
          next();
        }
      });
    },
    generateBundle() {
      for (const d of dirs)
        for (const f of readdirSync(join(root, d))) {
          const p = join(root, d, f);
          if (skip.test(f) || !statSync(p).isFile()) continue;
          this.emitFile({ type: 'asset', fileName: `pdfjs/${d}/${f}`, source: readFileSync(p) });
        }
    },
  };
}

/**
 * 도구 쪽 입구(dwg-version-converter/index.html — DWG 버전 변환). 공용 사이트 도구의 검색 정보·언어 쪽은 아직 앱 뿌리 쪽(index.html)만 다룬다
 * (siteMetadata는 <!-- site-metadata --> 자리가 없는 HTML에서 멈추고, siteLocalization은 앱 뿌리 언어 고르기 줄을 넣는다).
 * opencad-site-kit 「도구 쪽(pages)」 설정이 들어올 때까지 두 플러그인의 HTML 고치기를 앱 뿌리 쪽에만 걸고, 도구 쪽은 HTML에 쓴 고정 제목·설명 그대로 낸다
 */
const TOOL_PAGES = { 'dwg-version-converter': resolve('dwg-version-converter/index.html') };
function rootPageOnly(plugin: Plugin): Plugin {
  const hook = plugin.transformIndexHtml;
  if (!hook) return plugin;
  const handler = typeof hook === 'function' ? hook : hook.handler;
  const tool = (file: string) => Object.values(TOOL_PAGES).includes(resolve(file));
  const wrapped: typeof handler = function (this: unknown, html, ctx) {
    return tool(ctx.filename) ? html : handler.call(this as never, html, ctx);
  };
  return { ...plugin, transformIndexHtml: typeof hook === 'function' ? wrapped : { ...hook, handler: wrapped } };
}

export default defineConfig({
  // GitHub Pages 프로젝트 사이트 경로(https://gyutae-kim.github.io/opencad-dwgdxf/)
  base: './',
  // 언어 페이지·검색 정보·언어별 앱 정보·사이트맵과 빌드 끝(언어 쪽까지 다 쓴 뒤)의 dist/sw.js(오프라인·공유 받기)는
  // 공용 사이트 도구(opencad-site-kit)가 tools/site.mjs 설정으로 만든다
  plugins: [rootPageOnly(siteLocalization(site)), rootPageOnly(siteMetadata(site)), pdfjsAssets(), serviceWorker(offline)],
  build: {
    target: 'es2022',
    sourcemap: true,
    // 앱 뿌리(편집기 — 조각 이름은 전처럼 index-*)와 도구 쪽 입구
    rollupOptions: { input: { index: resolve('index.html'), ...TOOL_PAGES } },
  },
  worker: {
    format: 'es',
  },
  test: {
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    testTimeout: 120_000,
    // CI 2차: --shard 조각을 파일 무게(tests/shard-weights.json)로 고르게 나눈다(tests/weighted-sequencer.ts)
    sequence: { sequencer: WeightedSequencer },
  },
});
