/**
 * 461차 (B) CI: 워크플로 조건 단계 감사(NC 339·STEP 350·SKP 353차와 같은 주제 — 공통 기준 topic-nc339). 표는 docs/CHANGELOG.md 461차 절.
 * 워크플로 `if:`가 늘 거짓(그 워크플로 on:에 없는 이벤트·없는 출력을 봄)이면 그 단계는 영영 돌지 않고, 늘 참이면 조건은 읽는 짐만 된다.
 * 어느 단계도 읽지 않는 id·출력은 고칠 때 헷갈린다. 정적 판정(워크플로 글만 읽음 — 저부하, yaml 꾸러미 없이 줄 단위).
 *  가) 조건 표: 파일마다 `if:` 글이 표와 같다(461차 23 — deploy 10·mobile-validation 13·seo-check 0: 늘 거짓 0·호스트 러너에서 늘 참 4·뜻 있음 19).
 *      새·바뀐 조건은 판정을 더한다. 호스트 러너에서 늘 참인 글꼴 캐시 열쇠 조건(이미지 값이 없을 때만 none)은 그 까닭 주석이 남아 있을 때만 둔다
 *  나) 조건·식(`${{ }}`)이 그 워크플로 on:에 없는 이벤트를 보지 않는다(event_name 견줌·이벤트 몸·inputs)
 *  다) steps.<id>.outputs.<열쇠>는 같은 작업 앞 단계의 id이고 그 단계가 쓰는 열쇠다(GITHUB_OUTPUT 줄·캐시 되살리기 출력)
 *  라) 단계 id·GITHUB_OUTPUT 열쇠는 모두 같은 작업에서 읽고, 작업 outputs는 needs로 읽는다(461차: id 12·쓰는 자리 8)
 * 461차 실행 기록(gh 읽기 — 30일): Deploy push 259·손으로 0, Mobile validation 271, SEO validation 271 — 표의 판정과 단계 결론(건너뜀·돎)이 맞았다.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, '.github/workflows');
const FILES = ['deploy.yml', 'mobile-validation.yml', 'seo-check.yml'] as const;
type Wf = (typeof FILES)[number];

type Step = { line: number; id?: string; uses?: string; text: string[] };
type Job = { name: string; lines: [number, string][]; steps: Step[]; outputs: string[] };
type Cond = { line: number; job: string; cond: string };
type Parsed = { file: Wf; text: string; on: string[]; jobs: Job[]; conds: Cond[] };

const comment = (l: string): boolean => /^\s*#/.test(l);

function stepKey(s: Step, kv: string): void {
  const m = /^([a-z-]+):\s*(.*)$/.exec(kv);
  if (m?.[1] === 'id') s.id = m[2]!.trim();
  if (m?.[1] === 'uses') s.uses = m[2]!.trim();
}

/** 줄 단위 뽑개: on: 이벤트, 작업(2칸)·작업 키(4칸)·단계(6칸 「- 」)·단계 키(8칸), 조건(작업·단계 if:) */
function parse(file: Wf): Parsed {
  const text = readFileSync(join(DIR, file), 'utf8');
  const on: string[] = [];
  const jobs: Job[] = [];
  const conds: Cond[] = [];
  let sec = '';
  let job: Job | null = null;
  let step: Step | null = null;
  let outputs = false;
  for (const [i, l] of text.split('\n').entries()) {
    const n = i + 1;
    if (!l.trim() || comment(l)) continue;
    if (/^\S/.test(l)) {
      sec = l.replace(/:.*$/, '');
      job = null;
      step = null;
      continue;
    }
    if (sec === 'on') {
      const m = /^ {2}([a-z_]+):/.exec(l);
      if (m) on.push(m[1]!);
      continue;
    }
    if (sec !== 'jobs') continue;
    const jm = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(l);
    if (jm) {
      job = { name: jm[1]!, lines: [], steps: [], outputs: [] };
      jobs.push(job);
      step = null;
      outputs = false;
      continue;
    }
    if (!job) continue;
    job.lines.push([n, l]);
    const ifm = /^ {4,8}(?:- )?if:\s*(.+)$/.exec(l);
    if (ifm) conds.push({ line: n, job: job.name, cond: ifm[1]!.trim() });
    const jk = /^ {4}([a-z-]+):/.exec(l);
    if (jk) {
      outputs = jk[1] === 'outputs';
      continue;
    }
    if (outputs) {
      const om = /^ {6}([A-Za-z0-9_-]+):/.exec(l);
      if (om) job.outputs.push(om[1]!);
      continue;
    }
    const sm = /^ {6}- (.*)$/.exec(l);
    if (sm) {
      step = { line: n, text: [sm[1]!] };
      job.steps.push(step);
      stepKey(step, sm[1]!);
      continue;
    }
    if (step) {
      step.text.push(l.trim());
      const km = /^ {8}([a-z-]+:.*)$/.exec(l);
      if (km) stepKey(step, km[1]!);
    }
  }
  return { file, text, on, jobs, conds };
}

const WFS = FILES.map(parse);

/** 글꼴 캐시 열쇠 조건 — 열쇠 단계가 러너 이미지 값(ImageOS·ImageVersion)이 없을 때만 none을 쓰므로 GitHub 호스트 러너에서는 늘 참 */
const HOST = "steps.glyph-key.outputs.key != 'none'";
const P = '뜻 있음';
const H = '호스트 러너에서 늘 참';
const proven = (): [string, string] => ["steps.proven.outputs.proven != 'true'", P];

/** 조건 표(461차 — 파일마다 줄 차례). 판정: 뜻 있음 · 호스트 러너에서 늘 참(까닭 주석이 있어 둠). 늘 거짓은 두지 않는다 */
const TABLE: Readonly<Record<Wf, readonly [string, string][]>> = {
  'deploy.yml': [
    ["github.event_name == 'push'", P],
    proven(),
    proven(),
    proven(),
    proven(),
    proven(),
    [HOST, H],
    [`${HOST} && steps.glyph-cache.outputs.cache-hit != 'true'`, P],
    ["steps.glyphs.outputs.staged == 'true'", P],
    [HOST, H],
  ],
  'mobile-validation.yml': [
    ['cancelled()', P],
    [HOST, H],
    ["steps.baseline-reports.outputs.cache-hit == 'true'", P],
    ["steps.baseline-measured.outputs.use != 'true'", P],
    ["steps.baseline-measured.outputs.use != 'true' && steps.baseline-cache.outputs.cache-hit == 'true'", P],
    ["steps.baseline-measured.outputs.use != 'true' && steps.baseline-cache.outputs.cache-hit != 'true'", P],
    ['always()', P],
    ['failure()', P],
    ["${{ !cancelled() && steps.audit-tools.outputs.glyphs-staged == 'true' }}", P],
    [HOST, H],
    ['failure()', P],
    ['failure()', P],
    ["${{ !cancelled() && (contains(needs.*.result, 'failure') || contains(needs.*.result, 'cancelled')) }}", P],
  ],
  'seo-check.yml': [],
};

/** 이벤트 몸(github.event.<이름>)이 기대는 이벤트 */
const EVENT_BODY: Readonly<Record<string, string>> = { pull_request: 'pull_request', head_commit: 'push', commits: 'push', pusher: 'push', inputs: 'workflow_dispatch' };
/** 캐시 되살리기 액션의 출력 */
const CACHE_OUT = ['cache-hit', 'cache-primary-key', 'cache-matched-key'];
/** 단계가 GITHUB_OUTPUT에 쓰는 열쇠 */
const written = (s: Step): string[] => [...s.text.join('\n').matchAll(/echo "([A-Za-z0-9_-]+)=[^"]*" >> "\$GITHUB_OUTPUT"/g)].map((m) => m[1]!);
const report = (fails: readonly string[]): string => `어긴 것 ${fails.length}:\n${fails.join('\n')}`;

describe('461차 (B) 워크플로 조건 단계', () => {
  it('가) 파일마다 if: 글이 표와 같다 — 23(늘 거짓 0·호스트 러너에서 늘 참 4·뜻 있음 19), 늘 참 넷은 까닭 주석과 none 갈래가 남아 있다', () => {
    const fails: string[] = [];
    for (const w of WFS) {
      const got = w.conds.map((c) => c.cond);
      const want = TABLE[w.file].map(([c]) => c);
      if (got.join('\n') !== want.join('\n')) fails.push(`${w.file}: if: ${got.length}(표 ${want.length}) — 새·바뀐 조건은 판정(늘 거짓·늘 참·뜻 있음)을 표에:\n${w.conds.map((c) => `    ${c.line} [${c.job}] ${c.cond}`).join('\n')}`);
    }
    const all = Object.values(TABLE).flat();
    const host = all.filter(([, v]) => v === H).length;
    if (all.length !== 23 || host !== 4) fails.push(`표 ${all.length}(461차 23)·호스트 러너에서 늘 참 ${host}(461차 4)`);
    const mv = WFS.find((w) => w.file === 'mobile-validation.yml')!.text;
    if (!mv.includes('이미지 값을 모르면(자체 러너) 캐시를 쓰지 않는다')) fails.push('글꼴 캐시 열쇠 조건(호스트 러너에서 늘 참)의 까닭 주석이 없어짐 — 까닭이 없으면 조건을 걷는다');
    for (const w of WFS)
      for (const j of w.jobs)
        if (w.conds.some((c) => c.job === j.name && c.cond.includes(HOST)) && !j.lines.some(([, l]) => l.includes('else k=none')))
          fails.push(`${w.file} [${j.name}]: 열쇠 조건이 있는데 열쇠 단계에 none 갈래가 없음(늘 참 — 조건을 걷는다)`);
    expect(fails, report(fails)).toEqual([]);
  });

  it('나) 조건·식이 그 워크플로 on:에 없는 이벤트를 보지 않는다(event_name 견줌·이벤트 몸·inputs)', () => {
    const fails: string[] = [];
    const ons = Object.fromEntries(WFS.map((w) => [w.file, w.on.join(',')]));
    expect(ons, 'on: 이벤트(시험 전제 — 461차)').toEqual({ 'deploy.yml': 'push,workflow_dispatch', 'mobile-validation.yml': 'pull_request', 'seo-check.yml': 'pull_request' });
    let exprs = 0;
    for (const w of WFS) {
      const lines = w.text.split('\n').filter((l) => !comment(l));
      const found = [...lines.flatMap((l) => [...l.matchAll(/\$\{\{(.*?)\}\}/g)].map((m) => m[1]!)), ...w.conds.map((c) => c.cond)];
      exprs += found.length;
      for (const e of found) {
        for (const m of e.matchAll(/github\.event_name\s*[!=]=\s*'([a-z_]+)'/g)) if (!w.on.includes(m[1]!)) fails.push(`${w.file}: 「${e.trim()}」 — on:에 없는 ${m[1]}(늘 거짓·늘 참)`);
        for (const m of e.matchAll(/github\.event\.([a-z_]+)/g)) {
          const ev = EVENT_BODY[m[1]!];
          if (!ev) fails.push(`${w.file}: 「${e.trim()}」 — 모르는 이벤트 몸 ${m[1]}(어느 이벤트에 있는지 표에)`);
          else if (!w.on.includes(ev)) fails.push(`${w.file}: 「${e.trim()}」 — ${m[1]}은 ${ev} 이벤트 몸인데 on:에 없음(늘 빈 값)`);
        }
        if (/(?:^|[^.\w])inputs\./.test(e) && !w.on.includes('workflow_dispatch')) fails.push(`${w.file}: 「${e.trim()}」 — 입력(inputs)을 받는 이벤트가 on:에 없음`);
      }
    }
    expect(exprs, '훑은 식·조건(시험 전제)').toBeGreaterThan(40);
    expect(fails, report(fails)).toEqual([]);
  });

  it('다) steps.<id>.outputs.<열쇠>는 같은 작업 앞 단계의 id이고 그 단계가 쓰는 열쇠다 — 없는 출력을 보는 조건(늘 빈 값) 0', () => {
    const fails: string[] = [];
    let refs = 0;
    for (const w of WFS)
      for (const j of w.jobs)
        for (const [n, l] of j.lines)
          for (const m of l.matchAll(/steps\.([A-Za-z0-9_-]+)\.outputs\.([A-Za-z0-9_-]+)/g)) {
            refs++;
            const at = [...j.steps].reverse().find((s) => s.line <= n);
            const src = j.steps.find((s) => s.id === m[1]);
            if (!src) fails.push(`${w.file}:${n} [${j.name}] steps.${m[1]} — 그 작업에 없는 id(늘 빈 값)`);
            else if (at && src.line >= at.line) fails.push(`${w.file}:${n} [${j.name}] steps.${m[1]} — 앞 단계가 아님(아직 돌지 않아 빈 값)`);
            else {
              const keys = src.uses?.startsWith('actions/cache/restore@') ? CACHE_OUT : written(src);
              if (!keys.includes(m[2]!)) fails.push(`${w.file}:${n} [${j.name}] steps.${m[1]}.outputs.${m[2]} — 그 단계가 쓰지 않는 열쇠(늘 빈 값 — 쓰는 열쇠 ${keys.join('·') || '없음'})`);
            }
          }
    expect(refs, '출력을 읽는 자리(시험 전제 — 461차 28)').toBeGreaterThan(20);
    expect(fails, report(fails)).toEqual([]);
  });

  it('라) 단계 id·GITHUB_OUTPUT 열쇠는 모두 같은 작업에서 읽고, 작업 outputs는 needs로 읽는다 — id 12·쓰는 자리 8', () => {
    const fails: string[] = [];
    let ids = 0;
    let writes = 0;
    for (const w of WFS)
      for (const j of w.jobs) {
        const body = j.lines.map(([, l]) => l).join('\n');
        for (const s of j.steps) {
          const keys = written(s);
          writes += keys.length;
          if (keys.length && !s.id) fails.push(`${w.file}:${s.line} [${j.name}] id 없는 단계가 GITHUB_OUTPUT에 씀(${keys.join('·')}) — 읽을 길 없음`);
          if (!s.id) continue;
          ids++;
          if (!body.includes(`steps.${s.id}.`)) fails.push(`${w.file}:${s.line} [${j.name}] id ${s.id} — 읽는 곳 없음(id를 지운다)`);
          for (const k of keys) if (!body.includes(`steps.${s.id}.outputs.${k}`)) fails.push(`${w.file}:${s.line} [${j.name}] ${s.id}.${k} — 읽는 곳 없는 출력(쓰는 줄을 지운다)`);
        }
        for (const o of j.outputs) if (!w.text.includes(`needs.${j.name}.outputs.${o}`)) fails.push(`${w.file} [${j.name}] 작업 출력 ${o} — 읽는 작업 없음`);
      }
    if (ids !== 12 || writes !== 8) fails.push(`id ${ids}(461차 12)·GITHUB_OUTPUT 쓰는 자리 ${writes}(461차 8) — 바뀌면 다)·라)가 본 판정을 표(CHANGELOG)에`);
    expect(fails, report(fails)).toEqual([]);
  });
});
