/**
 * 446차(B): 빌드 재현성 정적 검사(NC 324차 build-repro324와 같은 꼴). 표는 docs/CHANGELOG.md 446차 절.
 * check:seo는 앱 지문(opencad-site-kit seo/app-fingerprint.mjs — index.html 내용 지문 + assets/의 js·mjs·css 이름 정렬·sha256)이 site/content-history.json
 * 기록과 같아야 통과한다. 같은 커밋을 두 번 빌드해 산출물이 달라지면 수정일 검사가 헛실패하거나, 앱이 그대로인데 수정일을 바꿔야 한다.
 * 446차 두 빌드 견주기(로컬 dist)·CI 자산 이름 견주기는 흔들림 0이었다 — 그 상태를 지키려고
 *  가) 빌드에 드는 글(vite.config.ts·tools/site.mjs·tools/sw-template.js·site/i18n.mjs·site/i18n-core.mjs·index.html·manifest)에 빌드 때 바뀌는 값
 *      (지금 시각·임의 값·빌드 머신 경로·이름·환경 변수)이 새로 들면 실패한다(허용 표 KNOWN — 까닭과 함께, 쓰이지 않는 허용 줄도 실패).
 *      그 글들이 가져오는 바깥 글이 표(BUILD_FILES·DATA·TEST_ONLY)에 없으면 실패한다 — 새 빌드 입력은 표에 더하며 같은 훑기를 받게.
 *  나) vite 설정에 define(빌드 때 상수 — 빌드 시각·커밋 넣기 꼴)이 없다.
 *  다) 지문 도구가 소스 맵·날짜를 빼고 이름을 정렬한다(site-kit 소스 글 — 바뀌면 이 표를 다시 본다).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

/** 빌드 산출물을 만드는 글(코드·쪽 틀) */
// + 도구 쪽(DWG 버전 변환·DWG PDF 변환·AutoCAD 명령어 사전·위챗 파일 열기): 쪽 목록 site/pages.mjs와 입구 HTML dwg-version-converter/index.html·dwg-pdf-converter/index.html·autocad-commands/index.html·wechat/index.html,
//   사전 쪽 표를 채우는 tools/commands-page.mjs(자료 site/commands/commands.json — 시험이 등록된 명령에서 뽑아 지킨다)
const BUILD_FILES = [
  'vite.config.ts',
  'tools/site.mjs',
  'tools/sw-template.js',
  'tools/commands-page.mjs',
  'site/i18n.mjs',
  'site/i18n-core.mjs',
  'site/pages.mjs',
  'index.html',
  'dwg-version-converter/index.html',
  'dwg-pdf-converter/index.html',
  'autocad-commands/index.html',
  'wechat/index.html',
  'public/manifest.webmanifest',
];
/** 빌드가 읽는 자료(값 — 훑지 않음) */
const DATA = [/^site\/metadata\.json$/, /^site\/content-history\.json$/, /^site\/locales\/[\w-]+\.json$/, /^site\/pages\/[\w-]+\.json$/, /^site\/commands\/[\w-]+\.json$/, /^public\/manifest\.webmanifest$/];
/** 설정이 가져오지만 산출물에 들지 않는 것 */
const TEST_ONLY = new Map([
  ['tests/weighted-sequencer', 'vitest 시험 조각 차례(test.sequence)만 — 빌드 산출물 밖'],
  ['tests/shared-files', '불러온 모듈을 나눠 쓸 시험 파일 고르기(test.projects)만 — 빌드 산출물 밖'],
  ['tests/local-workers', '개발 컴퓨터의 vitest 일꾼 수(test.maxWorkers)만 — 빌드 산출물 밖(767차)'],
]);

/** 빌드 때 바뀌는 값의 꼴 */
const VOLATILE: [RegExp, string][] = [
  [/Date\.now\(|new Date\(|performance\.now\(/, '지금 시각'],
  [/Math\.random\(|randomUUID\(|getRandomValues\(/, '임의 값'],
  [/process\.cwd\(|__dirname|__filename|\/Users\/|\/home\/|[A-Z]:\\\\/, '빌드 머신 경로'],
  [/hostname\(|homedir\(|userInfo\(|process\.env/, '빌드 머신 이름·환경'],
];

/** 허용 줄(파일: 줄 글 → 까닭) — 빌드 때 값이 산출물에 들지 않는 자리 */
const KNOWN = new Map([
  ['tools/sw-template.js: await request(db.transaction(RECENT_STORE, \'readwrite\').objectStore(RECENT_STORE).put({ id, name, size, time: Date.now(), data }));', '서비스 워커가 실행 때 부르는 코드 글(공유 받은 파일의 최근 문서 시각) — 빌드 때 값이 아님'],
  ["vite.config.ts: const root = join(process.cwd(), 'node_modules/pdfjs-dist');", 'pdf.js 자료를 읽는 자리 — 산출물에는 파일 내용만(경로 글 안 씀)'],
]);

/** 줄 주석·문서 주석 줄은 뺀다(설명 글의 낱말) */
const isComment = (line: string) => /^(\/\/|\*|\/\*|<!--)/.test(line.trim());

/** 상대 가져오기(import·new URL)의 뿌리 기준 경로 */
function localImports(file: string, text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/(?:from\s+|import\s+|new URL\(\s*)'(\.{1,2}\/[^']+)'/g)) out.push(posix.normalize(posix.join(posix.dirname(file), m[1]!)));
  return out;
}

describe('446차 빌드 재현성 — 빌드 글 정적 검사', () => {
  it('가) 빌드 글에 빌드 때 바뀌는 값(시각·임의 값·머신 경로·환경)이 허용 표 밖에 없고, 가져오는 바깥 글이 모두 표에 있다', () => {
    const fails: string[] = [];
    const used = new Set<string>();
    for (const file of BUILD_FILES) {
      if (!existsSync(join(ROOT, file))) {
        fails.push(`${file} 없음(표를 다시 — 시험 전제)`);
        continue;
      }
      const text = read(file);
      for (const line of text.split('\n')) {
        if (isComment(line)) continue;
        for (const [re, why] of VOLATILE) {
          if (!re.test(line)) continue;
          const key = `${file}: ${line.trim()}`;
          if (KNOWN.has(key)) used.add(key);
          else fails.push(`${why} — ${key.slice(0, 160)}`);
        }
      }
      if (!/\.(m?js|ts)$/.test(file)) continue;
      for (const dep of localImports(file, text)) {
        if (BUILD_FILES.includes(dep) || DATA.some((re) => re.test(dep)) || TEST_ONLY.has(dep)) continue;
        fails.push(`${file}가 표 밖 글 ${dep}를 가져옴 — 빌드 입력이면 BUILD_FILES에 더해 같은 훑기를 받게`);
      }
    }
    for (const key of KNOWN.keys()) if (!used.has(key)) fails.push(`허용 줄이 더 없음(표에서 빼기): ${key.slice(0, 120)}`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('나) vite 설정에 define(빌드 때 상수)이 없다', () => {
    const cfg = read('vite.config.ts')
      .split('\n')
      .filter((l) => !isComment(l))
      .join('\n');
    expect(cfg, 'vite.config.ts define — 빌드 시각·커밋을 산출물에 넣으면 같은 커밋의 두 빌드가 달라진다').not.toMatch(/(^|[\s{,])define\s*:/);
  });

  it('다) 지문 도구(site-kit)가 소스 맵·날짜를 빼고 이름을 정렬한다 — 바뀌면 표를 다시', () => {
    const fails: string[] = [];
    const kit = 'node_modules/opencad-site-kit';
    const fp = read(`${kit}/seo/app-fingerprint.mjs`);
    if (!fp.includes(".filter(file => /\\.(?:js|mjs|css)$/.test(file)).sort()")) fails.push('app-fingerprint: assets를 js·mjs·css만(소스 맵 뺌) 이름 정렬해 셈하지 않음');
    if (!/contentFingerprint\(readFileSync\(join\(root, 'index\.html'\)/.test(fp)) fails.push('app-fingerprint: index.html 내용 지문이 아님');
    const cd = read(`${kit}/seo/content-dates.mjs`);
    if (!cd.includes("!['dateModified', 'datePublished'].includes(key)")) fails.push('content-dates: 구조화 자료의 날짜를 빼지 않음');
    if (!cd.includes("body: tree(doc.querySelector('main'))")) fails.push('content-dates: main 나무를 셈하지 않음(표를 다시)');
    const sw = read(`${kit}/pwa/sw-plugin.mjs`);
    if (!sw.includes('return out.sort();')) fails.push('sw-plugin: dist 파일 목록을 정렬하지 않음 — 판 이름이 훑는 차례에 흔들림');
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});
