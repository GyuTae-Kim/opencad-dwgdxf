/**
 * 448차 (B) CI: 러너 잃음·배정 없음 가르기(NC 326·STEP 337·SKP 340차와 같은 주제 — NC tests/triage326 꼴). 표는 docs/CHANGELOG.md 448차 절.
 * 시험 조각이 러너를 받지 못하거나(러너 이름 빔) 러너가 보고를 멈춰(실패한 단계 없이 cancelled) 끊기면 조각 안 「Note where a cancelled test shard stopped」
 * (443차)는 그 작업 안 단계라 돌지 못해 작업 요약이 비었다 — 리드가 작업 목록을 손으로 열어 「코드 무관 → 실패한 조각만 다시」를 판단했다.
 * mobile-validation.yml `triage` 작업이 조각 가운데 failure·cancelled가 있을 때만 이 실행의 작업 목록을 받아 끝난 조각을 까닭으로 가른다.
 *  가) 워크플로 글: needs: test·if(세 조건)·runs-on·timeout-minutes 5·permissions actions: read 하나·체크아웃·npm·uses 없음·단계 하나(continue-on-error·
 *      GH_TOKEN·RETRY_PAUSE 15)·준비 단계 이름이 test 작업의 실제 단계 이름.
 *  나) run: 블록을 꺼내 가짜 gh(PATH 앞 — 부를 때마다 다른 응답·502 흉내, 응답 JSON을 진짜 jq로 거름)로 실제 bash를 돌려 갈래(test·setup·no runner·
 *      cancelled·runner lost·steps not listed yet·other)·경고 수·gh 부른 수를 단언한다. 작업 목록 API는 끝난 작업의 단계·단계 결론을 늦게 채운다
 *      (12-04 리드 바로잡음·덧고침 — NC #371): 단계 0·실패 단계 없음은 쉬었다 두 번까지 더 받고, 끝내 단계가 없으면 경고 없이 「단계를 직접 보라」.
 * 자식 셸의 작업 요약 파일은 시험이 만든 임시 폴더 안(공용 규칙 26번), 파일 끝에 그 폴더를 지운다.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const lines = readFileSync(join(process.cwd(), '.github/workflows/mobile-validation.yml'), 'utf8').split('\n');
const jobAt = lines.findIndex((l) => /^ {2}triage:\s*$/.test(l));
const jobEnd = lines.findIndex((l, i) => i > jobAt && /^ {2}[\w-]+:\s*$/.test(l));
const job = jobAt < 0 ? [] : lines.slice(jobAt + 1, jobEnd < 0 ? undefined : jobEnd);
const runAt = job.findIndex((l) => /^ {8}run: \|\s*$/.test(l));
const script =
  runAt < 0
    ? ''
    : job
        .slice(runAt + 1)
        .filter((l) => l.startsWith('          ') || !l.trim())
        .map((l) => l.slice(10))
        .join('\n');
/** 작업 머리·단계 env의 YAML 키 값 */
const key = (indent: number, name: string) => job.map((l) => new RegExp(`^ {${indent}}${name}:\\s*(.+?)\\s*$`).exec(l)?.[1]).find(Boolean);

/** 시험 조각 작업(test)의 단계 이름(작업 목록 API 꼴 — 이름 없는 uses·run 단계는 「Run …」) */
const shardSteps = (() => {
  const at = lines.findIndex((l) => /^ {2}test:\s*$/.test(l));
  const end = lines.findIndex((l, i) => i > at && /^ {2}[\w-]+:\s*$/.test(l));
  const body = lines.slice(at + 1, end);
  const out: string[] = [];
  for (let i = 0; i < body.length; i++) {
    const m = /^ {6}- (name|uses|run): (.+?)\s*$/.exec(body[i]!);
    if (!m) continue;
    out.push(m[1] === 'name' ? m[2]! : `Run ${m[2]}`);
  }
  return out;
})();

describe('448차 (B) 실패한 시험 조각 가르기 — 워크플로 글', () => {
  it('triage 작업: needs test·조건 셋·5분·actions: read 하나·체크아웃·npm·uses 없음·단계 하나(continue-on-error·GH_TOKEN·RETRY_PAUSE)', () => {
    const fails: string[] = [];
    if (jobAt < 0) fails.push('mobile-validation.yml에 triage 작업 없음');
    const want: [number, string, string][] = [
      [4, 'needs', 'test'],
      [4, 'if', "${{ !cancelled() && (contains(needs.*.result, 'failure') || contains(needs.*.result, 'cancelled')) }}"],
      [4, 'runs-on', 'ubuntu-latest'],
      [4, 'timeout-minutes', '5'],
      [8, 'continue-on-error', 'true'],
      [10, 'GH_TOKEN', '${{ github.token }}'],
      [10, 'RETRY_PAUSE', '15'],
    ];
    for (const [indent, name, value] of want) if (key(indent, name) !== value) fails.push(`${name}: 「${key(indent, name) ?? '없음'}」(바람 「${value}」)`);
    const perm = job.findIndex((l) => /^ {4}permissions:\s*$/.test(l));
    const scopes = perm < 0 ? [] : job.slice(perm + 1).filter((_l, i, a) => a.slice(0, i + 1).every((x) => /^ {6}\S/.test(x)));
    if (scopes.join('|') !== '      actions: read') fails.push(`permissions 「${scopes.map((s) => s.trim()).join('·')}」(바람 actions: read 하나)`);
    if (job.filter((l) => /^ {6}- /.test(l)).length !== 1) fails.push(`단계 ${job.filter((l) => /^ {6}- /.test(l)).length}개(하나)`);
    // 단계 키(uses)와 셸 명령 줄만 본다 — 갈래 jq의 준비 단계 이름 글(「Run actions/checkout」·「Run npm ci」)은 명령이 아니다
    if (job.slice(0, runAt < 0 ? undefined : runAt).some((l) => /^\s*(- )?uses:/.test(l))) fails.push('uses: 단계가 있음(체크아웃·setup-node 없이 gh 하나)');
    const commands = script.split('\n').filter((l) => /^\s*(npm|npx|node|git) /.test(l));
    if (commands.length) fails.push(`npm·node·git 명령 줄 ${commands.length}(체크아웃·npm 없이 gh 하나): ${commands.join(' / ')}`);
    for (const need of ['gh api "repos/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID/attempts/$GITHUB_RUN_ATTEMPT/jobs?per_page=100"', 'startswith("test (")', 'sleep "$RETRY_PAUSE"', '>> "$GITHUB_STEP_SUMMARY"', '::warning title='])
      if (!script.includes(need)) fails.push(`단계 셸에 「${need}」 없음`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('조각 이름 꼴·준비 단계·시험 단계 이름이 test 작업의 실제 이름과 맞는다(그 앱 단계 이름으로 — 바뀌면 갈래가 눈먼다)', () => {
    const name = /^ {4}name: (.+?)\s*$/.exec(lines.slice(lines.findIndex((l) => /^ {2}test:\s*$/.test(l))).find((l) => /^ {4}name: /.test(l)) ?? '')?.[1] ?? '';
    expect(name.startsWith('test ('), `조각 이름 「${name}」`).toBe(true);
    expect(shardSteps, 'test 작업 단계(시험 전제)').toEqual([
      'Run actions/checkout@v5',
      'Run actions/setup-node@v5',
      'Runner CPU',
      // 449차: 이름 없는 npm ci 단계는 깃발까지 이름에 든다(작업 목록 꼴) — 준비 갈래는 앞부분 맞춤이라 그대로 setup(아래 셸 사례)
      'Run npm ci --no-audit --no-fund',
      'Run npx vitest run --shard=${{ matrix.shard }}/7',
      'Note where a cancelled test shard stopped',
    ]);
    const setup = /test\("\^\(([^)]*)\)"\)/.exec(script)?.[1]?.split('|') ?? [];
    expect(setup, '준비 단계 갈래').toEqual(['Set up job', 'Run actions/checkout', 'Run actions/setup-node', 'Runner CPU', 'Run npm ci']);
    for (const s of setup.slice(1)) expect(shardSteps.some((x) => x.startsWith(s)), `준비 「${s}」가 test 작업 단계`).toBe(true);
    expect(script).toContain('startswith("Run npx vitest")');
    expect(shardSteps.some((x) => x.startsWith('Run npx vitest'))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 나) 가짜 gh로 단계 셸
// ---------------------------------------------------------------------------

type Step = { name: string; status: string; conclusion: string | null };
type Job = { name: string; conclusion: string | null; runner_name: string; steps: Step[] };
const step = (name: string, conclusion: string | null): Step => ({ name, status: conclusion ? 'completed' : 'in_progress', conclusion });
const SETUP = ['Set up job', 'Run actions/checkout@v5', 'Run actions/setup-node@v5', 'Runner CPU', 'Run npm ci'];
const VITEST = (n: number) => `Run npx vitest run --shard=${n}/7`;
/** 조각 n: 준비 단계 모두 success 뒤 시험 단계 결론(at이면 그 준비 단계에서 끊김) */
const shard = (n: number, conclusion: string, test: string | null, opt: { runner?: string; at?: string; post?: string; steps?: Step[] } = {}): Job => {
  const steps = opt.at
    ? [...SETUP.slice(0, SETUP.indexOf(opt.at)).map((s) => step(s, 'success')), step(opt.at, conclusion)]
    : [...SETUP.map((s) => step(s, 'success')), step(VITEST(n), test), ...(opt.post ? [step(opt.post, 'failure')] : []), step('Complete job', 'success')];
  return { name: `test (${n}/7)`, conclusion, runner_name: opt.runner ?? `GitHub Actions 100000${n}`, steps: opt.steps ?? steps };
};
/** 함께 끝난 다른 작업(셈 밖이어야 하는 것) */
const OTHERS: Job[] = [
  shard(1, 'success', 'success'),
  { name: 'validate-mobile', conclusion: 'failure', runner_name: 'GitHub Actions 2000001', steps: [step('Compare cold mobile loads', 'failure')] },
  { name: 'browser-check', conclusion: 'success', runner_name: 'GitHub Actions 2000002', steps: [] },
  { name: 'triage', conclusion: null, runner_name: 'GitHub Actions 2000003', steps: [] },
];
const list = (...jobs: Job[]) => JSON.stringify({ total_count: jobs.length + OTHERS.length, jobs: [...OTHERS, ...jobs] });

const root = mkdtempSync(join(tmpdir(), 'triage-448-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
// 가짜 gh: 부른 수를 세고 인자를 줄마다 적는다. fail-<n>이 있으면 502로 실패, 아니면 jobs-<n>.json(없으면 끝 응답)을 --jq로 거른다(진짜 jq)
const fake = join(root, 'bin');
mkdirSync(fake);
writeFileSync(
  join(fake, 'gh'),
  [
    '#!/bin/sh',
    'n=$(( $(cat "$F_DIR/calls") + 1 ))',
    'echo "$n" > "$F_DIR/calls"',
    'printf \'%s\\n\' "$*" >> "$F_DIR/args"',
    'if [ -e "$F_DIR/fail-$n" ]; then echo "HTTP 502: Bad Gateway" >&2; exit 1; fi',
    'f="$F_DIR/jobs-$n.json"',
    '[ -e "$f" ] || f="$F_DIR/jobs-last.json"',
    'while [ $# -gt 0 ]; do',
    '  if [ "$1" = --jq ]; then exec jq -r "$2" "$f"; fi',
    '  shift',
    'done',
    'cat "$f"',
    '',
  ].join('\n'),
  { mode: 0o755 },
);
/**
 * 단계 셸 상한(569차 — tests/provenmerge465·workflow-node24-400과 같은 꼴): 멈춘 셸만 잡는 몫. 셸 안 쉼은 0(`RETRY_PAUSE` 0)이라 따로 돌리면 짧은데,
 * 같은 꼴 셸 시험이 568차 끝 묶음(가져오기 합 598 s)에서 20 s 상한에 끊겨 「끝 값 null」로만 실패했다 — 상한을 넉넉히 하고, 끊기거나 못 띄우면 그 까닭으로
 * 곧 실패한다. `it` 상한(vite.config.ts testTimeout 120 s)보다 작게 둔다: 셸을 기다리는 동안 시험 몸이 이벤트 고리를 막아 vitest 시계는 몸이 끝난 뒤에야
 * 세므로, 이 상한이 먼저 끊고 까닭을 남긴다(남은 반은 같은 시험의 다른 셸 몫).
 */
const SHELL_LIMIT_MS = 60_000;
const shell = (args: string[], options: { cwd?: string; env: NodeJS.ProcessEnv }) => {
  const r = spawnSync('bash', args, { ...options, encoding: 'utf8', timeout: SHELL_LIMIT_MS });
  if (r.error || r.signal) {
    const code = (r.error as NodeJS.ErrnoException | undefined)?.code;
    const why =
      code === 'ETIMEDOUT'
        ? `시간 초과 — ${SHELL_LIMIT_MS} ms 상한 안에 끝나지 않아 끊음(신호 ${r.signal ?? '없음'})`
        : r.error
          ? `셸을 띄우지 못함(${code ?? r.error.message})`
          : `신호 ${r.signal}로 끝남`;
    throw new Error(`단계 셸 ${why} — 그때까지 출력 「${`${r.stdout ?? ''}${r.stderr ?? ''}`.slice(0, 300)}」`);
  }
  return r;
};
let seq = 0;
/** 응답 차례(부를 때마다 하나 — 끝 응답은 그 뒤에도 그대로; null이면 그 차례 502) */
function run(replies: (string | null)[]) {
  const dir = join(root, `case-${++seq}`);
  mkdirSync(dir);
  writeFileSync(join(dir, 'calls'), '0\n');
  replies.forEach((r, i) => writeFileSync(join(dir, r === null ? `fail-${i + 1}` : `jobs-${i + 1}.json`), r ?? ''));
  const last = [...replies].reverse().find((r) => r !== null);
  if (last) writeFileSync(join(dir, 'jobs-last.json'), last);
  const summary = join(dir, 'summary.md');
  const r = shell(['-e', '-o', 'pipefail', '-c', script], {
    env: { PATH: `${fake}:${process.env.PATH ?? ''}`, GITHUB_REPOSITORY: 'owner/repo', GITHUB_RUN_ID: '4711', GITHUB_RUN_ATTEMPT: '2', GITHUB_STEP_SUMMARY: summary, RETRY_PAUSE: '0', F_DIR: dir },
  });
  const out = `${r.stdout}${r.stderr}`;
  return {
    status: r.status,
    out,
    warnings: out.split('\n').filter((l) => l.startsWith('::warning')),
    summary: existsSync(summary) ? readFileSync(summary, 'utf8') : '',
    calls: Number(readFileSync(join(dir, 'calls'), 'utf8')),
    args: existsSync(join(dir, 'args')) ? readFileSync(join(dir, 'args'), 'utf8').split('\n').filter(Boolean) : [],
  };
}
const row = (name: string, result: string, kind: string, first: string) => `| ${name} | ${result} | ${kind} | ${first} |`;

describe('448차 (B) 실패한 시험 조각 가르기 — 가짜 gh로 단계 셸', () => {
  it('갈래: 시험 실패·준비 실패·러너 없음·끊김·그 밖 — 요약 표 한 줄씩, 경고는 러너 없음·준비뿐, 늘 0으로 끝남·gh 한 번', () => {
    expect(script, 'run 블록(시험 전제)').not.toBe('');
    const fails: string[] = [];
    const cases: { label: string; job: Job; row: string; warn: string | null }[] = [
      { label: '시험 실패', job: shard(3, 'failure', 'failure'), row: row('test (3/7)', 'failure', 'test', VITEST(3)), warn: null },
      { label: '준비 실패(npm ci)', job: shard(2, 'failure', null, { at: 'Run npm ci' }), row: row('test (2/7)', 'failure', 'setup', 'Run npm ci'), warn: '::warning title=test (2/7)::setup (Run npm ci) - not the code; re-run only the failed shards' },
      // 449차: 감사·후원을 끈 npm ci의 단계 이름(「Run npm ci --no-audit --no-fund」)도 setup — 정규식 앞부분 맞춤
      {
        label: '준비 실패(npm ci --no-audit --no-fund)',
        job: shard(2, 'failure', null, { steps: [...SETUP.slice(0, 4).map((s) => step(s, 'success')), step('Run npm ci --no-audit --no-fund', 'failure')] }),
        row: row('test (2/7)', 'failure', 'setup', 'Run npm ci --no-audit --no-fund'),
        warn: '::warning title=test (2/7)::setup (Run npm ci --no-audit --no-fund) - not the code; re-run only the failed shards',
      },
      { label: '러너 없음(이름 빔·단계 0)', job: shard(4, 'cancelled', null, { runner: '', steps: [] }), row: row('test (4/7)', 'cancelled', 'no runner', '-'), warn: '::warning title=test (4/7)::no runner (no failed step) - not the code; re-run only the failed shards' },
      { label: '시간 제한·끊김(시험 단계 cancelled)', job: shard(5, 'cancelled', 'cancelled'), row: row('test (5/7)', 'cancelled', 'cancelled', VITEST(5)), warn: null },
      { label: '뒤 단계 실패', job: shard(6, 'failure', 'success', { post: 'Post Run actions/setup-node@v5' }), row: row('test (6/7)', 'failure', 'other', 'Post Run actions/setup-node@v5'), warn: null },
    ];
    for (const c of cases) {
      const r = run([list(c.job)]);
      if (r.status !== 0) fails.push(`${c.label}: 끝 값 ${r.status} — ${r.out}`);
      if (!r.summary.startsWith('### Failed test shards\n\n| shard | result | sorted as | first failed step |\n|---|---|---|---|\n')) fails.push(`${c.label}: 요약 머리 「${r.summary}」`);
      if (!r.summary.endsWith(`${c.row}\n`) || r.summary.split('\n').filter((l) => l.startsWith('| test (')).length !== 1) fails.push(`${c.label}: 요약 「${r.summary}」(바람 줄 「${c.row}」)`);
      if (JSON.stringify(r.warnings) !== JSON.stringify(c.warn ? [c.warn] : [])) fails.push(`${c.label}: 경고 ${JSON.stringify(r.warnings)}`);
      if (r.calls !== 1 || !r.args[0]?.startsWith('api repos/owner/repo/actions/runs/4711/attempts/2/jobs?per_page=100 --jq ')) fails.push(`${c.label}: gh ${r.calls}번 ${JSON.stringify(r.args)}`);
    }
    // 두 조각(시험 실패 + 러너 없음) — 줄 둘·경고 하나
    const two = run([list(shard(3, 'failure', 'failure'), shard(4, 'cancelled', null, { runner: '', steps: [] }))]);
    if (two.summary.split('\n').filter((l) => l.startsWith('| test (')).length !== 2 || two.warnings.length !== 1 || two.calls !== 1) fails.push(`두 조각: 요약 「${two.summary}」·경고 ${two.warnings.length}·gh ${two.calls}`);
    // 실패·취소 조각이 없음(validate-mobile만 실패) — 요약 0
    const none = run([list()]);
    if (none.status !== 0 || none.summary || none.warnings.length || !none.out.includes('no failed or cancelled test shard')) fails.push(`조각 없음: ${none.status}·요약 「${none.summary}」·${none.out}`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('늦게 채워지는 목록(12-04 바로잡음·덧고침): 단계 0·결론 null은 두 번까지 더 받아 채워지면 그것으로, 끝내 단계 0이면 경고 없이·끝내 러너 잃음이면 그때 경고', () => {
    const fails: string[] = [];
    const late = shard(1, 'failure', null, { steps: [] });
    const filled = shard(1, 'failure', 'failure');
    const lost = shard(6, 'cancelled', null);
    const cases: { label: string; replies: (string | null)[]; calls: number; row: string; warn: string[]; also?: string }[] = [
      { label: '단계 0·러너 이름 있음 → 둘째 응답 시험 실패', replies: [list(late), list(filled)], calls: 2, row: row('test (1/7)', 'failure', 'test', VITEST(1)), warn: [] },
      {
        label: '끝내 단계 0',
        replies: [list(late)],
        calls: 3,
        row: row('test (1/7)', 'failure', 'steps not listed yet', '-'),
        warn: [],
        also: 'test (1/7): the jobs list has no steps for it yet - look at its steps directly',
      },
      { label: '시험 단계 결론 null → 둘째 응답 failure(덧고침)', replies: [list(shard(6, 'failure', null)), list(shard(6, 'failure', 'failure'))], calls: 2, row: row('test (6/7)', 'failure', 'test', VITEST(6)), warn: [] },
      { label: '끝내 러너 잃음', replies: [list(lost)], calls: 3, row: row('test (6/7)', 'cancelled', 'runner lost', '-'), warn: ['::warning title=test (6/7)::runner lost (no failed step) - not the code; re-run only the failed shards'] },
      { label: '다시 받기 가운데 502 — 앞 목록 그대로, 셋째에 채워짐', replies: [list(late), null, list(filled)], calls: 3, row: row('test (1/7)', 'failure', 'test', VITEST(1)), warn: [] },
    ];
    for (const c of cases) {
      const r = run(c.replies);
      if (r.status !== 0) fails.push(`${c.label}: 끝 값 ${r.status} — ${r.out}`);
      if (r.calls !== c.calls) fails.push(`${c.label}: gh ${r.calls}번(바람 ${c.calls})`);
      if (!r.summary.endsWith(`${c.row}\n`)) fails.push(`${c.label}: 요약 「${r.summary}」(바람 줄 「${c.row}」)`);
      if (JSON.stringify(r.warnings) !== JSON.stringify(c.warn)) fails.push(`${c.label}: 경고 ${JSON.stringify(r.warnings)}`);
      if (c.also && !r.out.includes(c.also)) fails.push(`${c.label}: 「${c.also}」 없음 — ${r.out}`);
      if (c.warn.length === 0 && /not the code|re-run/.test(r.out)) fails.push(`${c.label}: 경고 없는 갈래가 「not the code·re-run」이라 말함 — ${r.out}`);
    }
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('목록 읽기 502: 한 번은 쉬었다 다시 받아 가르고, 두 번 내리 실패면 「읽지 못함」 요약 한 줄·경고 하나·0으로 끝남', () => {
    const once = run([null, list(shard(3, 'failure', 'failure'))]);
    expect(once.status).toBe(0);
    expect(once.calls).toBe(2);
    expect(once.summary.endsWith(`${row('test (3/7)', 'failure', 'test', VITEST(3))}\n`), once.summary).toBe(true);
    expect(once.warnings).toEqual([]);
    const twice = run([null, null]);
    expect(twice.status).toBe(0);
    expect(twice.calls).toBe(2);
    expect(twice.summary).toBe('**Failed test shards:** could not read the jobs of this run (HTTP 502: Bad Gateway)\n');
    expect(twice.warnings).toEqual(['::warning title=Failed test shards::Could not read the jobs of this run twice - look at the failed shards directly']);
  });
});
