/**
 * 451차 (B) CI: 워크플로 되풀이 단계 감사(NC 329·STEP 340·SKP 343차와 같은 주제 — NC tests/steps329 꼴). 표는 docs/CHANGELOG.md 451차 절.
 * 같은 단계 글이 워크플로 셋(seo-check·mobile-validation·deploy)의 여러 작업에 복사돼 있어 하나를 고치면 다른 자리가 빠지기 쉽다 —
 * 최근 20커밋 가운데 6이 복사본을 손으로 고쳤다(449차 npm ci 9자리·442차 Node 판 7자리·429차 도구 설치 3자리·424차 Chrome 데우기 복사·409차 배포 조각 복사·423차 배포 조각 조건).
 * 묶지 않는다: 로컬 복합 액션은 단계 이름이 바뀌어 가르기 작업(448차 triage)의 준비 단계 판정과, 재사용 워크플로는 검사 이름이 바뀌어 배포의 「proven」 조각 셈과 맞물린다.
 * 대신 묶음마다 같은 글이 모든 자리에서 같고 자리 수가 표와 같은지 고정한다 — 한 자리만 고치면 실패해 같은 묶음의 다른 자리(파일:줄)를 알린다.
 *  가) 14묶음 58자리: 열쇠 정규식으로 모은 자리의 정규화한 글(줄 묶음은 앞 「- 」·「run: 」을 뗀 줄, 단계 묶음은 name·id·if 줄과 주석을 뺀 단계 몸)이
 *      모두 같고, 파일마다 자리 수가 표와 같다
 *  나) 일부러 다른 자리(예외 표)는 그 까닭대로 남아 있다
 * npm ci 깃발·자리 합은 tests/npmci449, Node 판 한곳은 tests/workflow-node24-400·tests/app/location442가 본다 — 여기는 같은 글인지만 본다.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = join(process.cwd(), '.github/workflows');
const FILES = ['deploy.yml', 'mobile-validation.yml', 'seo-check.yml'] as const;
type Wf = (typeof FILES)[number];
const LINES = new Map<Wf, string[]>(FILES.map((f) => [f, readFileSync(join(DIR, f), 'utf8').split('\n')]));

const comment = (l: string): boolean => /^\s*#/.test(l);
/** 줄 묶음의 정규화: 앞뒤 빈칸·목록 표시 「- 」·「run: 」을 뗀다(단계 머리 줄과 run 블록 안 줄이 같은 글이 되게) */
const lineText = (l: string): string => l.trim().replace(/^- /, '').replace(/^run: /, '');
/** 단계 머리 줄(작업 단계 목록 — 들여쓰기 6) */
const STEP = /^ {6}- /;
/** i줄이 든 단계의 몸: name·id·if 줄과 주석·빈 줄을 뺀 줄들(조건·이름·참조 id는 자리마다 다를 수 있다 — 하는 일만 견준다) */
function stepText(ls: readonly string[], i: number): string {
  let start = i;
  while (start > 0 && !STEP.test(ls[start]!)) start--;
  let end = start + 1;
  while (end < ls.length && !STEP.test(ls[end]!) && !/^ {0,4}\S/.test(ls[end]!)) end++;
  return ls
    .slice(start, end)
    .filter((l) => l.trim() && !comment(l))
    .map((l) => l.trim().replace(/^- /, ''))
    .filter((l) => !/^(?:name|id|if):/.test(l))
    .join(' ⏎ ');
}

type Group = {
  /** 묶음 이름(CHANGELOG 표와 같은 번호) */
  k: string;
  /** 자리를 모으는 열쇠(주석 줄 밖) */
  key: RegExp;
  /** line: 그 줄 하나 · step: 그 줄이 든 단계의 몸 */
  unit: 'line' | 'step';
  /** 파일마다 자리 수(없으면 0) */
  want: Partial<Record<Wf, number>>;
  /** 일부러 다른 글을 같은 꼴로(까닭은 나) 예외 표) */
  canon?: (s: string) => string;
};
const mv = (n: number, dp = 0, seo = 0): Partial<Record<Wf, number>> => ({ 'mobile-validation.yml': n, 'deploy.yml': dp, 'seo-check.yml': seo });

/** 되풀이 묶음 표(451차 — CHANGELOG 451차 절 G1~G14) */
const GROUPS: readonly Group[] = [
  { k: 'G1 checkout', key: /uses: actions\/checkout@/, unit: 'line', want: mv(3, 4, 1) },
  { k: 'G2 setup-node', key: /uses: actions\/setup-node@/, unit: 'step', want: mv(3, 3, 1) },
  { k: 'G3 npm ci 단계', key: /^\s*(?:- )?run: npm ci/, unit: 'line', want: mv(3, 3, 1) },
  { k: 'G4 러너 줄', key: /^ {6}- name: Runner CPU\s*$/, unit: 'step', want: mv(2, 1) },
  { k: 'G5 글꼴 캐시 열쇠', key: /^ {6}- name: Pick the Korean glyph cache key\s*$/, unit: 'step', want: mv(2, 2) },
  { k: 'G6 글꼴 캐시 path', key: /^\s*path: .*noto-cjk/, unit: 'line', want: mv(3, 3) },
  { k: 'G6 글꼴 캐시 key', key: /^\s*key: .*glyph-key/, unit: 'line', want: mv(3, 3) },
  { k: 'G7 글꼴 뒤에서 깔기', key: /korean-glyphs\.sh >/, unit: 'line', want: mv(2, 1) },
  { k: 'G8 도구 설치(75초·두 번)', key: /timeout -k 5 75 npm install/, unit: 'line', want: mv(2, 1), canon: (s) => s.replace(/ (?:lighthouse|@playwright\/cli)@[\d.]+;/, ' <꾸러미>;') },
  { k: 'G9 Chrome 데우기', key: /warm-profile/, unit: 'line', want: mv(2, 1) },
  { k: 'G10 도구 기다림', key: /^\s*until \[ -e /, unit: 'line', want: mv(2, 1) },
  { k: 'G10 도구 기다림 기록 끝', key: /^\s*tail -n 3 "\$RUNNER_TEMP\/bg\//, unit: 'line', want: mv(2, 1) },
  { k: 'G10 도구 기다림 끝 값', key: /^\s*\[ "\$\(cat "\$RUNNER_TEMP\/bg\/fonts\.rc"\)"/, unit: 'line', want: mv(2, 1) },
  { k: 'G11 시험 조각', key: /vitest run --shard=/, unit: 'line', want: mv(1, 1) },
  { k: 'G11 조각 행렬', key: /^\s*shard: \[/, unit: 'line', want: mv(1, 1) },
  { k: 'G11 조각 작업 이름', key: /^\s*name: test \(/, unit: 'line', want: mv(1, 1) },
  { k: 'G12 서버 기다림', key: /^\s*for attempt in /, unit: 'line', want: mv(2, 1) },
  { k: 'G12 서버 기다림 쉼', key: /^\s*sleep 0\.\d\s*$/, unit: 'line', want: mv(2, 1) },
  { k: 'G13 lighthouse 차례 파일', key: /cp \.github\/lighthouse-rounds\.mjs/, unit: 'line', want: mv(1, 1) },
  { k: 'G14 vite build', key: /(?:^|[\s:])npx vite build/, unit: 'line', want: mv(3, 1) },
];

type Place = { at: string; text: string };
function places(g: Group): Place[] {
  const out: Place[] = [];
  for (const [f, ls] of LINES)
    ls.forEach((l, i) => {
      if (comment(l) || !g.key.test(l)) return;
      const t = g.unit === 'line' ? lineText(l) : stepText(ls, i);
      out.push({ at: `${f}:${i + 1}`, text: g.canon ? g.canon(t) : t });
    });
  return out;
}

describe('451차 (B) 워크플로 되풀이 단계 — 같은 글은 모든 자리에서 같다', () => {
  it('워크플로는 표의 셋(새 워크플로면 되풀이 묶음 표를 함께 본다)', () => {
    expect(readdirSync(DIR).filter((n) => /\.ya?ml$/.test(n)).sort()).toEqual([...FILES]);
  });

  it('가) 14묶음 58자리: 묶음마다 정규화한 글이 모두 같고 파일마다 자리 수가 표와 같다 — 다르면 같은 묶음의 다른 자리를 함께 고친다', () => {
    const fails: string[] = [];
    const ks = new Set<string>();
    let all = 0;
    for (const g of GROUPS) {
      const ps = places(g);
      // 같은 묶음의 여러 줄(G6·G10·G11·G12)은 같은 자리라 자리 셈은 묶음 번호마다 한 번
      const no = g.k.split(' ')[0]!;
      if (!ks.has(no)) {
        ks.add(no);
        all += ps.length;
      }
      for (const f of FILES) {
        const got = ps.filter((p) => p.at.startsWith(`${f}:`)).length;
        const want = g.want[f] ?? 0;
        if (got !== want) fails.push(`${g.k}: ${f} 자리 ${got}(표 ${want}) — 자리를 더하거나 뺐으면 표와 CHANGELOG를 함께, 아니면 열쇠 글이 바뀐 자리를 본다. 자리: ${ps.map((p) => p.at).join(', ') || '없음'}`);
      }
      const forms = new Map<string, string[]>();
      for (const p of ps) forms.set(p.text, [...(forms.get(p.text) ?? []), p.at]);
      if (forms.size > 1) fails.push(`${g.k}: 글이 ${forms.size}가지 — 한 자리만 고쳤으면 나머지도 함께:\n${[...forms].map(([t, at]) => `    ${at.join(', ')} → ${JSON.stringify(t)}`).join('\n')}`);
    }
    if (all !== 58) fails.push(`자리 합 ${all}(표 58)`);
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('나) 일부러 다른 자리는 까닭대로: 설치 꾸러미(재기 둘 lighthouse 같은 판 · browser-check playwright-cli), 글꼴 캐시 찾기만 하나(배포), 빌드 검사 둘은 npm run build', () => {
    const fails: string[] = [];
    const all = [...LINES].flatMap(([f, ls]) => ls.map((l, i) => ({ at: `${f}:${i + 1}`, l })).filter((x) => !comment(x.l)));
    const installs = all.filter((x) => /timeout -k 5 75 npm install/.test(x.l)).map((x) => /--no-fund ((?:lighthouse|@playwright\/cli)@[\d.]+);/.exec(x.l)?.[1] ?? `알 수 없음(${x.at})`);
    const lh = new Set(installs.filter((p) => p.startsWith('lighthouse@')));
    if (installs.filter((p) => p.startsWith('lighthouse@')).length !== 2 || lh.size !== 1) fails.push(`G8: lighthouse 설치 둘(휴대폰 검사·배포 기준 재기)이 같은 판이어야 — ${installs.join(', ')}`);
    if (installs.filter((p) => p.startsWith('@playwright/cli@')).length !== 1) fails.push(`G8: browser-check의 playwright-cli 설치 하나 — ${installs.join(', ')}`);
    const lookup = all.filter((x) => /^\s*lookup-only: true\s*$/.test(x.l));
    if (lookup.length !== 1 || !lookup[0]!.at.startsWith('deploy.yml:')) fails.push(`G6: 글꼴 캐시를 찾기만 하는 자리는 배포 하나(없을 때만 깔아 남김) — ${lookup.map((x) => x.at).join(', ') || '없음'}`);
    const full = all.filter((x) => /^\s*- run: npm run build\s*$/.test(x.l)).map((x) => x.at.split(':')[0]);
    if (full.join() !== 'deploy.yml,seo-check.yml') fails.push(`G14: tsc·두 검사까지 하는 npm run build는 배포 build·SEO validation 둘 — ${full.join(', ') || '없음'}`);
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});
