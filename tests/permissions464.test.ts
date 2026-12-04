/**
 * 464차(NC 342·STEP 353·SKP 356차와 같은 주제): 워크플로 토큰 권한 감사의 재발 막기 정적 시험. 표는 docs/CHANGELOG.md 464차 절.
 *  가) 작업마다 받는 권한(작업 permissions — 없으면 맨 위)이 표와 같다 — 넘침·모자람 0(표의 까닭은 그 작업이 실제로 부르는 API).
 *  나) 쓰기 권한은 까닭 있는 작업만 — deploy.yml deploy(gh-pages 밀기 — 맨 위 contents: write를 받음). PR에서 도는 워크플로(mobile-validation·seo-check)에 write 0.
 *  다) 권한이 커지는 이벤트(pull_request_target·workflow_run)·OIDC(id-token) 0, 토큰을 로그에 남길 수 있는 꼴(set -x·xtrace·printenv·env 덤프·토큰 echo·단계 디버그) 0.
 *  라) 토큰(github.token·secrets.GITHUB_TOKEN)을 쓰는 작업은 표의 다섯뿐이고 contents 밖 읽기(actions·checks·pull-requests)나 write를 받는다, 체크아웃하는 작업은 contents를 받는다.
 * deploy.yml 맨 위 write를 deploy 작업으로 옮기는 일은 PR에서 검증할 수 없어 사용자 결정 거리(NC 342) — 이 시험은 지금 꼴을 고정한다. 저장소 기본 토큰 권한은 read(464차 확인 — 설정은 읽기만).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type Perms = Record<string, string>;
interface Job {
  name: string;
  perms: Perms | null;
  body: string[];
}
interface Flow {
  file: string;
  top: Perms | null;
  on: string[];
  jobs: Job[];
  text: string;
}

const DIR = new URL('../.github/workflows/', import.meta.url);
const FILES = readdirSync(DIR)
  .filter((f) => /\.ya?ml$/.test(f))
  .sort();

/** 「permissions:」 줄(들여쓰기 indent) 아래 더 깊은 「scope: level」 줄들 — 한 줄 꼴(read-all·{} 등)은 '*' 하나 */
function permsAt(lines: readonly string[], i: number, indent: number): Perms {
  const head = lines[i]!.slice(indent + 'permissions:'.length).trim();
  if (head) return { '*': head };
  const out: Perms = {};
  for (let j = i + 1; j < lines.length; j++) {
    const m = /^( *)([a-z-]+):\s*(\S+)\s*$/.exec(lines[j]!);
    if (!m || m[1]!.length <= indent) break;
    out[m[2]!] = m[3]!;
  }
  return out;
}

/** 워크플로 글을 줄로 읽는다(맨 위 권한·on 아래 이벤트·jobs 아래 작업마다 몸과 작업 권한) */
function parse(file: string): Flow {
  const text = readFileSync(new URL(file, DIR), 'utf8');
  const lines = text.split('\n');
  const topAt = lines.findIndex((l) => /^permissions:/.test(l));
  const onAt = lines.findIndex((l) => /^on:\s*$/.test(l));
  const on: string[] = [];
  for (let j = onAt + 1; onAt >= 0 && j < lines.length && !/^\S/.test(lines[j]!); j++) {
    const m = /^ {2}([a-z_]+):/.exec(lines[j]!);
    if (m) on.push(m[1]!);
  }
  const jobs: Job[] = [];
  const jobsAt = lines.findIndex((l) => /^jobs:\s*$/.test(l));
  for (let j = jobsAt + 1; jobsAt >= 0 && j < lines.length && !/^[^\s#]/.test(lines[j]!); j++) {
    const m = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(lines[j]!);
    if (m) jobs.push({ name: m[1]!, perms: null, body: [] });
    else if (jobs.length) {
      const job = jobs[jobs.length - 1]!;
      if (/^ {4}permissions:/.test(lines[j]!)) job.perms = permsAt(lines, j, 4);
      job.body.push(lines[j]!);
    }
  }
  return { file, top: topAt >= 0 ? permsAt(lines, topAt, 0) : null, on, jobs, text };
}

const FLOWS = FILES.map(parse);
const show = (p: Perms): string =>
  Object.keys(p)
    .sort()
    .map((k) => `${k}: ${p[k]}`)
    .join(', ');
/** 작업 → 받는 권한·어디서 */
const GOT = new Map(FLOWS.flatMap((w) => w.jobs.map((j) => [`${w.file} ${j.name}` as string, { perms: j.perms ?? w.top ?? {}, from: j.perms ? '작업' : '맨 위', job: j, flow: w }] as const)));

/** 작업 → [받는 권한, 어디서, 실제로 쓰는 것] — 464차 표(넘침 0·모자람 0) */
const WANT: Readonly<Record<string, readonly [Perms, '작업' | '맨 위', string]>> = {
  'deploy.yml build': [{ contents: 'read' }, '작업', 'checkout·cache save'],
  'deploy.yml test': [{ contents: 'read', checks: 'read', 'pull-requests': 'read' }, '작업', '배포 판정 단계 gh api — 커밋의 병합 PR(pull-requests)·트리(contents)·검사 결과(checks)'],
  'deploy.yml deploy': [{ contents: 'write' }, '맨 위', 'gh-pages 밀기(secrets.GITHUB_TOKEN)·cache'],
  'deploy.yml baseline-reports': [{ contents: 'read' }, '작업', 'checkout·cache'],
  'mobile-validation.yml test': [{ contents: 'read', actions: 'read' }, '작업', 'checkout, 끊긴 조각만 gh api 이 실행의 작업 목록(actions)'],
  'mobile-validation.yml validate-mobile': [{ contents: 'read' }, '맨 위', 'checkout·cache·upload-artifact(실행 토큰 — GITHUB_TOKEN 아님)'],
  'mobile-validation.yml browser-check': [{ contents: 'read', actions: 'read' }, '작업', 'checkout, gh run list·view — main 배포 실행(actions)'],
  'mobile-validation.yml triage': [{ actions: 'read' }, '작업', 'gh api 이 실행의 작업 목록(actions) — 체크아웃 없음'],
  'seo-check.yml validate': [{ contents: 'read' }, '맨 위', 'checkout·setup-node'],
};

/** 토큰을 쓰는 작업(github.token·secrets.GITHUB_TOKEN) */
const TOKEN_JOBS = ['deploy.yml deploy', 'deploy.yml test', 'mobile-validation.yml browser-check', 'mobile-validation.yml test', 'mobile-validation.yml triage'];

/** 주석 줄을 뺀 몸 */
const code = (ls: readonly string[]): string[] => ls.filter((l) => !/^\s*#/.test(l));

describe('464차 (B) 워크플로 토큰 권한', () => {
  it('가) 작업마다 받는 권한(작업 permissions — 없으면 맨 위)이 표와 같다', () => {
    expect(FILES).toEqual(['deploy.yml', 'mobile-validation.yml', 'seo-check.yml']);
    const fails: string[] = [];
    for (const k of new Set([...GOT.keys(), ...Object.keys(WANT)])) {
      const g = GOT.get(k);
      const w = WANT[k];
      if (!g || !w) fails.push(`${k}: ${g ? '표 밖 작업 — 받는 권한·쓰는 API를 보고 표에' : '표의 작업이 워크플로에 없음 — 표에서 뺀다'}`);
      else if (show(g.perms) !== show(w[0]) || g.from !== w[1]) fails.push(`${k}: ${show(g.perms)}(${g.from}) ≠ 표 ${show(w[0])}(${w[1]}) — ${w[2]}`);
    }
    expect(GOT.size, '작업 수').toBe(9);
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('나) 쓰기 권한은 deploy.yml deploy(맨 위 contents: write)뿐 — PR에서 도는 워크플로에 write 0', () => {
    const writes = [...GOT].flatMap(([k, g]) => Object.entries(g.perms).filter(([, v]) => v !== 'read' && v !== 'none').map(([s, v]) => `${k} ${s}: ${v}`));
    expect(writes).toEqual(['deploy.yml deploy contents: write']);
    const pr = FLOWS.filter((w) => w.on.includes('pull_request'));
    expect(pr.map((w) => w.file)).toEqual(['mobile-validation.yml', 'seo-check.yml']);
    const bad = pr.flatMap((w) => code(w.text.split('\n')).filter((l) => /:\s*write\b|write-all/.test(l)).map((l) => `${w.file}: ${l.trim()}`));
    expect(bad).toEqual([]);
  });

  it('다) 권한이 커지는 이벤트·OIDC 0, 토큰을 로그에 남길 수 있는 꼴 0', () => {
    const fails: string[] = [];
    for (const w of FLOWS) {
      for (const e of w.on) if (!['push', 'pull_request', 'workflow_dispatch'].includes(e)) fails.push(`${w.file}: 이벤트 ${e}`);
      code(w.text.split('\n')).forEach((l, i) => {
        if (/pull_request_target|workflow_run|id-token/.test(l)) fails.push(`${w.file}:${i + 1} 권한이 커지는 이벤트·OIDC — ${l.trim()}`);
        if (/\bset -x\b|set -o xtrace|\bprintenv\b|^\s*(?:run:\s*)?env\s*$|ACTIONS_STEP_DEBUG|echo[^#]*(?:GITHUB_TOKEN|GH_TOKEN|github\.token|secrets\.)/.test(l)) fails.push(`${w.file}:${i + 1} 토큰이 로그에 남을 수 있는 꼴 — ${l.trim()}`);
      });
    }
    expect(FLOWS.map((w) => `${w.file} ${w.on.join('·')}`)).toEqual(['deploy.yml push·workflow_dispatch', 'mobile-validation.yml pull_request', 'seo-check.yml pull_request']);
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('라) 토큰을 쓰는 작업은 표의 다섯이고 contents 밖 읽기나 write를 받는다, 체크아웃하는 작업은 contents를 받는다', () => {
    const users = [...GOT].filter(([, g]) => code(g.job.body).some((l) => /github\.token|secrets\.GITHUB_TOKEN/.test(l))).map(([k]) => k);
    expect(users.sort()).toEqual(TOKEN_JOBS);
    const fails: string[] = [];
    for (const k of TOKEN_JOBS) {
      const p = GOT.get(k)?.perms ?? {};
      if (!Object.entries(p).some(([s, v]) => v === 'write' || (s !== 'contents' && v === 'read'))) fails.push(`${k}: 토큰을 쓰는데 받는 권한 ${show(p)}`);
    }
    for (const [k, g] of GOT) if (code(g.job.body).some((l) => /uses: actions\/checkout@/.test(l)) && !g.perms.contents) fails.push(`${k}: 체크아웃하는데 contents 없음`);
    expect(fails, fails.join('\n')).toEqual([]);
  });
});
