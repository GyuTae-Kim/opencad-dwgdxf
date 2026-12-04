/**
 * 453차 (B) CI: 대소문자·경로 차이 감사(NC 331·STEP 342·SKP 345차와 같은 주제). 표는 docs/CHANGELOG.md 453차 절.
 * 로컬은 macOS(APFS — 대소문자를 가리지 않음, git core.ignorecase 참)이고 CI 러너는 리눅스(가림)다: 파일을 이름으로 부를 때 대소문자가 실제 이름과 다르면
 * 로컬은 통과하고 CI만 깨진다(또는 git이 대소문자만 바꾼 이름 바꿈을 놓친다). 읽기만 하는 정적 판정(저부하):
 *  가) 추적 파일·폴더에 대소문자만 다른 두 이름이 없다(git ls-files — git이 없으면 디스크 훑기)
 *  나) src·tests·scripts·tools·vite.config.ts·.github 글이 부르는 저장소 이름 — 상대 경로(./·../ — 그 파일 자리와 뿌리 두 기준), 뿌리 경로(src/·tests/·scripts/·
 *      tools/·public/·site/·docs/·.github/), 웹 자산(samples/·fonts/ → public/), 글꼴·견본 파일 이름(src·tools) — 대소문자를 빼면 같은 추적 이름이 있는데
 *      글자까지 같은 이름은 없으면 어김(확장자 없는 가져오기·주석의 시험 이름은 .ts·.test.ts 등을 붙여 본다; 추적 밖 이름 — dist·node_modules 등 — 은 셈 밖)
 *  다) TypeScript 가져오기는 tsc가 본다: tsconfig가 forceConsistentCasingInFileNames를 끄지 않고(TS 5부터 기본 참) TypeScript가 5 이상
 * 판정 글·정규식은 시험 글을 훑는 다른 가드(clock450·app/plain447·app/location442)와 워크플로 시험(steps451·triage448)의 표·낱말에 걸리지 않게 쓴다.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SELF = 'tests/pathcase453.test.ts';
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const SKIP = new Set(['node_modules', 'dist', '.git', '.runtime', '.claude', 'coverage']);
/** 디스크 훑기(git이 없을 때) — 뿌리 기준 경로 */
const walk = (d: string): string[] =>
  readdirSync(join(ROOT, d)).flatMap((n) => {
    if (SKIP.has(n)) return [];
    const p = d ? `${d}/${n}` : n;
    return statSync(join(ROOT, p)).isDirectory() ? walk(p) : [p];
  });
let byGit = true;
const FILES = ((): string[] => {
  try {
    return execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\0').filter(Boolean);
  } catch {
    byGit = false;
    return walk('');
  }
})();
const DIRS = new Set(FILES.flatMap((f) => f.split('/').slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join('/'))));
const NAMES = new Set([...FILES, ...DIRS]);
/** 소문자 → 실제 이름들 */
const LOWER = new Map<string, Set<string>>();
for (const n of NAMES) LOWER.set(n.toLowerCase(), new Set([...(LOWER.get(n.toLowerCase()) ?? []), n]));

describe('453차 (B) 대소문자·경로 차이 — 정적 판정', () => {
  it('가) 추적 파일·폴더에 대소문자만 다른 두 이름이 없다', () => {
    const twins = [...LOWER.values()].filter((s) => s.size > 1).map((s) => [...s].sort().join(' ↔ '));
    expect(FILES.length, `추적 파일(${byGit ? 'git ls-files' : '디스크 훑기'})`).toBeGreaterThan(1000);
    expect(twins, `대소문자만 다른 이름 ${twins.length}(파일 ${FILES.length}·폴더 ${DIRS.size})\n${twins.join('\n')}`).toEqual([]);
  });

  it('나) 글이 부르는 저장소 이름이 실제 이름과 대소문자까지 같다(상대·뿌리 경로·웹 자산·글꼴 이름)', () => {
    const NAME = '[\\w@.-]+';
    const EDGE = '(?<![\\w@./-])';
    const REL = new RegExp(`${EDGE}(\\.{1,2}/(?:\\.\\./)*${NAME}(?:/${NAME})*)`, 'g');
    const ROOTED = new RegExp(`${EDGE}((?:src|tests|scripts|tools|public|site|docs|\\.github)/${NAME}(?:/${NAME})*)`, 'g');
    const WEB = new RegExp(`${EDGE}((?:samples|fonts)/${NAME}(?:/${NAME})*)`, 'g');
    const ASSET = /['"`]([\w@.-]+\.(?:ttf|otf|woff2?|dxf|dwg|png|svg|jpg|webmanifest))['"`]/g;
    const EXT = ['', '.ts', '.test.ts', '.mts', '.mjs', '.js', '.json', '.d.mts', '/index.ts'];
    /** 뿌리 기준 경로가 추적 이름에 닿으면 exact(글자까지 같음)·case(대소문자만 다름), 아니면 null(추적 밖) */
    const look = (p: string): 'exact' | 'case' | null => {
      let ci = false;
      for (const e of EXT) {
        if (NAMES.has(p + e)) return 'exact';
        if (LOWER.has((p + e).toLowerCase())) ci = true;
      }
      return ci ? 'case' : null;
    };
    const clean = (p: string): string | null => {
      const q = posix.normalize(p).replace(/[./]+$/, '');
      return !q || q === '..' || q.startsWith('../') ? null : q;
    };
    const ASSETS = new Map<string, Set<string>>();
    for (const f of FILES.filter((x) => x.startsWith('public/'))) {
      const b = posix.basename(f);
      ASSETS.set(b.toLowerCase(), new Set([...(ASSETS.get(b.toLowerCase()) ?? []), b]));
    }
    const SCAN = FILES.filter((f) => f !== SELF && (/^(?:src|tests|scripts|tools|\.github)\//.test(f) || f === 'vite.config.ts') && /\.(?:ts|mts|mjs|js|ya?ml|sh|py)$/.test(f));
    const seen = { rel: 0, rooted: 0, web: 0, asset: 0 };
    const fails: string[] = [];
    for (const f of SCAN) {
      const lines = read(f).split('\n');
      const here = posix.dirname(f);
      const web = /^(?:src|tools)\//.test(f);
      lines.forEach((l, i) => {
        const at = `${f}:${i + 1}`;
        const judge = (kind: keyof typeof seen, tok: string, cands: string[]) => {
          const got = cands.map(clean).filter((c): c is string => c !== null).map(look);
          if (got.includes('exact')) seen[kind]++;
          else if (got.includes('case')) fails.push(`${at} ${kind} 「${tok}」 — 대소문자만 다른 추적 이름이 있다(리눅스 CI에서 못 찾음)`);
        };
        for (const m of l.matchAll(REL)) judge('rel', m[1]!, [posix.join(here, m[1]!), m[1]!]);
        for (const m of l.matchAll(ROOTED)) judge('rooted', m[1]!, [m[1]!]);
        for (const m of l.matchAll(WEB)) judge('web', m[1]!, [`public/${m[1]!}`]);
        if (!web) return;
        for (const m of l.matchAll(ASSET)) {
          const names = ASSETS.get(m[1]!.toLowerCase());
          if (!names) continue;
          if (names.has(m[1]!)) seen.asset++;
          else fails.push(`${at} asset 「${m[1]}」 — public/의 실제 이름은 ${[...names].join('·')}`);
        }
      });
    }
    const total = seen.rel + seen.rooted + seen.web + seen.asset;
    expect(SCAN.length, '훑은 파일').toBeGreaterThan(1000);
    expect(total, `글자까지 같은 이름 ${JSON.stringify(seen)}`).toBeGreaterThan(1500);
    expect(seen.web + seen.asset, '웹 자산·글꼴 이름(samples/·fonts/·Liberation… — src·tools)').toBeGreaterThan(3);
    expect(fails, `어긴 것 ${fails.length}(훑은 파일 ${SCAN.length}, 같음 ${JSON.stringify(seen)})\n${fails.join('\n')}`).toEqual([]);
  });

  it('다) tsconfig가 forceConsistentCasingInFileNames를 끄지 않고 TypeScript가 5 이상(그 기본값 참 — 가져오기 대소문자는 tsc가 본다)', () => {
    const cfg = JSON.parse(read('tsconfig.json')) as { compilerOptions?: Record<string, unknown> };
    expect(cfg.compilerOptions?.forceConsistentCasingInFileNames, 'tsconfig').not.toBe(false);
    const ver = String((JSON.parse(read('node_modules/typescript/package.json')) as { version: string }).version);
    expect(Number(ver.split('.')[0]), `TypeScript ${ver}`).toBeGreaterThanOrEqual(5);
  });
});
