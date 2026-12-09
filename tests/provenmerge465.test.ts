/**
 * 465차 (B) CI: 병합 직후 배포 판정 감사(NC 343·STEP 354·SKP 357차와 같은 주제 — 공통 기준 topic-nc343). 표는 docs/CHANGELOG.md 465차 절.
 * main 배포 test 조각의 판정 단계(deploy.yml — 423·432차)는 `commits/$GITHUB_SHA/pulls`로 병합 PR을 찾는데, 스쿼시 병합 직후에는 그 연결이 늦게 채워져
 * 빈 답이면 3초씩 두 번 쉬고, 그래도 비면 「no merged pull request for this commit」로 시험을 다 돌았다(0bafde84 조각 7/7 — deploy가 15초 더 기다림).
 * 대체 길(NC 343·STEP 347 꼴): 첫 빈 답 뒤 쉬지 않고 커밋 글 첫 줄 끝 `(#N)`의 PR을 한 번 묻고, 병합됨·기준 main·병합 커밋 = 이 커밋일 때만
 * 그 머리로 같은 판정(트리 같음·머리 조각 모두 통과)을 잇는다.
 *  가) 정적: 판정 단계 env에 HEAD_MESSAGE(커밋 글은 env로만 — run 글에 `${{ }}` 0), 숫자만 뽑는 sed·`pulls/$n`·세 조건 case, 판정 실패 길(다시 묻기·no merged) 그대로
 *  나) 셸 조각을 가짜 gh·sleep으로 돌린다(출력·요약 파일은 시험이 만든 임시 폴더 안 — 공용 규칙 26번): (#N) 길로 건너뜀·쉼 0, 조건 셋 가운데 하나라도 다르거나
 *      (#N)이 없거나(둘째 줄에만 있어도) 읽기에 실패하면 지금처럼 3·3초 다시 묻고 시험이 돈다. 커밋 글에 셸 꼴이 있어도 숫자만 넘어가고 아무것도 돌지 않는다
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const WF = join(process.cwd(), '.github/workflows');
const deploy = readFileSync(join(WF, 'deploy.yml'), 'utf8').split('\n');
const jobOf = (lines: string[], name: string): string[] => {
  const s = lines.findIndex((l) => new RegExp(`^ {2}${name}:\\s*$`).test(l));
  const e = lines.findIndex((l, i) => i > s && /^ {2}[\w-]+:\s*$/.test(l));
  return s < 0 ? [] : lines.slice(s + 1, e < 0 ? undefined : e);
};
const job = jobOf(deploy, 'test');
const heads = job.map((l, i) => (/^ {6}- /.test(l) ? i : -1)).filter((i) => i >= 0);
const at = job.findIndex((l) => /^ {6}- name: Check whether a pull request already passed these test shards on this tree\s*$/.test(l));
const step = at < 0 ? [] : job.slice(at, heads.find((h) => h > at));
const runAt = step.findIndex((l) => /^ {8}run: \|\s*$/.test(l));
const script = step
  .slice(runAt + 1)
  .filter((l) => l.startsWith('          ') || !l.trim())
  .map((l) => l.slice(10))
  .join('\n');

const SHA = '63196cd6a1f0b8e4c2d7a9b5e3f1c0d8a6b4e2f0';
const HEAD = '5c1e7b9d3a2f4e6c8b0a1d3f5e7c9b2a4d6f8e0c';
const dir = mkdtempSync(join(tmpdir(), 'deploy-proven-465-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
// 가짜 gh: 받은 인자를 적고, 부른 곳(PR 목록·PR 하나·이 커밋 트리·머리 트리·머리 검사)마다 정해 둔 출력(--jq를 거친 꼴), FAKE_GH_RC가 0이 아니면 실패.
// 가짜 sleep은 쉰 초만 적는다
writeFileSync(join(dir, 'sleep'), '#!/bin/sh\nprintf \'%s\\n\' "$1" >> "$FAKE_SLEEPS"\n', { mode: 0o755 });
writeFileSync(
  join(dir, 'gh'),
  [
    '#!/bin/sh',
    'printf \'%s\\n\' "$*" >> "$FAKE_GH_ARGS"',
    'if [ "${FAKE_GH_RC:-0}" != 0 ]; then echo "HTTP 502: Bad Gateway" >&2; exit "$FAKE_GH_RC"; fi',
    'case "$2" in',
    '  */commits/*/pulls) printf \'%s\\n\' "$FAKE_PULLS" ;;',
    '  */pulls/*) printf \'%s\\n\' "$FAKE_PR" ;;',
    '  */git/commits/"$GITHUB_SHA") printf \'%s\\n\' "$FAKE_TREE_MINE" ;;',
    '  */git/commits/*) printf \'%s\\n\' "$FAKE_TREE_HEAD" ;;',
    '  */check-runs*) printf \'%s\\n\' "$FAKE_CHECKS" ;;',
    'esac',
    '',
  ].join('\n'),
  { mode: 0o755 },
);

const read = (p: string): string => {
  try {
    return readFileSync(p, 'utf8');
  } catch {
    return '';
  }
};
/**
 * 셸 상한(569차): 멈춘 셸만 잡는 몫. 셸 안 쉼은 가짜(진짜 쉼 0)라 따로 돌리면 셸 하나가 약 60~140 ms인데, 568차 끝 묶음(가져오기 합 598 s)에서
 * 20 s 상한에 끊겨 「끝 값 null·출력 「」」으로만 실패했다(따로 다시 돌리면 통과) — 상한을 넉넉히 하고, 끊기거나 못 띄우면 그 까닭으로 곧 실패한다.
 * `it` 상한(vite.config.ts testTimeout 120 s)보다 작게 둔다: 셸을 기다리는 동안 시험 몸이 이벤트 고리를 막아 vitest 시계는 몸이 끝난 뒤에야 세므로,
 * 이 상한이 먼저 끊고 까닭을 남긴다(남은 반은 같은 시험의 다른 셸 몫).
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
type Opt = { message?: string; pulls?: string; pr?: string; mine?: string; theirs?: string; checks?: string; rc?: number };
const run = (o: Opt) => {
  const id = ++seq;
  const f = (n: string) => join(dir, `${n}-${id}.txt`);
  const r = shell(['-e', '-o', 'pipefail', '-c', script], {
    cwd: dir,
    env: {
      PATH: `${dir}:${process.env.PATH ?? ''}`,
      GITHUB_REPOSITORY: 'owner/repo',
      GITHUB_SHA: SHA,
      GITHUB_OUTPUT: f('output'),
      GITHUB_STEP_SUMMARY: f('summary'),
      SHARDS: '7',
      HEAD_MESSAGE: o.message ?? '',
      FAKE_GH_ARGS: f('args'),
      FAKE_GH_RC: String(o.rc ?? 0),
      FAKE_PULLS: o.pulls ?? '',
      FAKE_PR: o.pr ?? `true main ${SHA} ${HEAD}`,
      FAKE_TREE_MINE: o.mine ?? 'tree465',
      FAKE_TREE_HEAD: o.theirs ?? 'tree465',
      FAKE_CHECKS: o.checks ?? '7 7',
      FAKE_SLEEPS: f('sleeps'),
    },
  });
  const lines = (n: string) => read(f(n)).trim().split('\n').filter(Boolean);
  // 인자는 부른 곳만(--jq 글 뺌)
  const calls = lines('args').map((a) => a.replace(/^api repos\/owner\/repo\//, '').replace(/ --jq .*$/, ''));
  return { status: r.status, out: `${r.stdout}${r.stderr}`, output: read(f('output')), summary: read(f('summary')), calls, sleeps: lines('sleeps').join(',') };
};

describe('465차 (B) 가) 판정 단계의 (#N) 대체 길 — 정적', () => {
  it('판정 단계 env에 HEAD_MESSAGE(커밋 글 — env로만), run 글에 식 0, 숫자만 뽑기·PR 하나 묻기·세 조건, 판정 실패 길 그대로', () => {
    const fails: string[] = [];
    if (at < 0 || runAt < 0) fails.push('deploy.yml test에 판정 단계(run: |)가 없음');
    if (!step.some((l) => /^ {10}HEAD_MESSAGE: \$\{\{ github\.event\.head_commit\.message \}\}\s*$/.test(l))) fails.push('판정 단계 env에 HEAD_MESSAGE: ${{ github.event.head_commit.message }} 없음');
    if (script.includes('${{')) fails.push('판정 단계 run 글에 ${{ }} 식 — 커밋 글·이벤트 값은 env로만(셸 주입 막기)');
    for (const need of [
      `n=$(printf '%s\\n' "$HEAD_MESSAGE" | sed -n '1s/.*(#\\([0-9][0-9]*\\))$/\\1/p')`,
      `gh api "$r/pulls/$n" --jq '[(.merged_at != null), .base.ref, .merge_commit_sha, .head.sha] | map(tostring) | join(" ")') || pr=''`,
      `case "$pr" in "true main $GITHUB_SHA "*) head=\${pr##* } ;; esac`,
      'for pause in 0 3 3; do',
      'sleep "$pause"',
      "why='no merged pull request for this commit'",
      'select(.merged_at != null and .base.ref == "main")',
    ])
      if (!script.includes(need)) fails.push(`판정 셸에 「${need}」 없음`);
    // 커밋 글을 읽는 식은 판정 단계 env 줄과 gh-pages 올리기의 with: 입력(commit_message — 셸을 거치지 않음)뿐 — 워크플로 셋 어디에도 run 글로 들어가지 않는다
    for (const f of readdirSync(WF).filter((n) => /\.ya?ml$/.test(n)))
      readFileSync(join(WF, f), 'utf8')
        .split('\n')
        .forEach((l, i) => {
          if (/head_commit\.message|github\.event\.commits/.test(l) && !/^ {10}(?:HEAD_MESSAGE|commit_message): /.test(l) && !/^\s*#/.test(l)) fails.push(`${f}:${i + 1} 커밋 글 식이 env·with 밖 — ${l.trim()}`);
        });
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});

describe('465차 (B) 나) 판정 셸을 가짜 gh로', () => {
  const MSG = `[🐛 fix] 무엇을 고침(465차) (#521)\n\n본문 줄 (#999)\nCo-Authored-By: 누구 <noreply@example.com>`;
  const SKIP = `Test shard skipped: pull request head ${HEAD} passed all 7 test shards on this tree`;
  const BASE = ['git/commits/' + SHA, 'git/commits/' + HEAD, `commits/${HEAD}/check-runs?per_page=100`];

  it('PR 연결이 빈 답이면 쉬지 않고 (#N) PR을 묻고 — 병합됨·main·병합 커밋 = 이 커밋이면 그 머리로 같은 판정(건너뜀·쉼 0)', () => {
    const fails: string[] = [];
    const ok = run({ message: MSG });
    if (ok.status !== 0 || !ok.output.includes('proven=true') || !ok.summary.includes(SKIP)) fails.push(`(#521) 길: 끝 값 ${ok.status}·출력 「${ok.output}」·요약 「${ok.summary}」 — ${ok.out}`);
    if (ok.calls.join(' | ') !== [`commits/${SHA}/pulls`, 'pulls/521', ...BASE].join(' | ')) fails.push(`(#521) 길 gh: ${ok.calls.join(' | ')}`);
    if (ok.sleeps) fails.push(`(#521) 길: 쉼 ${ok.sleeps}(바람 없음)`);
    // 연결이 곧 채워지면 대체 길은 묻지 않는다(지금 길 그대로)
    const linked = run({ message: MSG, pulls: HEAD });
    if (!linked.output.includes('proven=true') || linked.calls.join(' | ') !== [`commits/${SHA}/pulls`, ...BASE].join(' | ') || linked.sleeps) fails.push(`연결 있음: 출력 「${linked.output}」·gh ${linked.calls.join(' | ')}·쉼 ${linked.sleeps}`);
    // (#N) 길로 찾은 머리도 같은 판정 — 트리 다름·조각 실패면 시험이 돈다(쉼 0)
    const tree = run({ message: MSG, theirs: 'treeOTHER' });
    if (tree.output.includes('proven=true') || !tree.summary.includes(`differs from pull request head ${HEAD}`) || tree.sleeps) fails.push(`(#521) 길 트리 다름: 출력 「${tree.output}」·요약 「${tree.summary}」·쉼 ${tree.sleeps}`);
    const shard = run({ message: MSG, checks: '7 6' });
    if (shard.output.includes('proven=true') || !shard.summary.includes('test shards (finished, passed): 7 6')) fails.push(`(#521) 길 조각 실패: 출력 「${shard.output}」·요약 「${shard.summary}」`);
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('조건 셋 가운데 하나라도 다르거나·(#N)이 없거나(둘째 줄에만 있어도)·읽기에 실패하면 지금처럼 3·3초 다시 묻고 「no merged」로 시험이 돈다', () => {
    const fails: string[] = [];
    const cases: [string, Opt, string[]][] = [
      ['병합 안 됨', { message: MSG, pr: `false main ${SHA} ${HEAD}` }, ['pulls/521']],
      ['기준이 main 아님', { message: MSG, pr: `true develop ${SHA} ${HEAD}` }, ['pulls/521']],
      ['병합 커밋이 다른 커밋', { message: MSG, pr: `true main ${HEAD} ${HEAD}` }, ['pulls/521']],
      ['PR 답 빔', { message: MSG, pr: '' }, ['pulls/521']],
      ['(#N) 없음(직접 밀기)', { message: '직접 고침' }, []],
      ['(#N)이 둘째 줄에만', { message: '제목 줄\n\n(#521)' }, []],
      ['(#N) 뒤에 글', { message: '제목 (#521) 덧붙임' }, []],
      ['빈 커밋 글(손으로 돌림)', {}, []],
      ['읽기 실패', { message: MSG, rc: 1 }, ['pulls/521']],
    ];
    for (const [label, o, extra] of cases) {
      const r = run(o);
      const want = [`commits/${SHA}/pulls`, ...extra, `commits/${SHA}/pulls`, `commits/${SHA}/pulls`].join(' | ');
      if (r.status !== 0 || r.output.includes('proven=true')) fails.push(`${label}: 끝 값 ${r.status}·출력 「${r.output}」(proven이면 안 됨) — ${r.out}`);
      if (!r.summary.includes('Test shard runs: no merged pull request for this commit')) fails.push(`${label}: 요약 「${r.summary}」`);
      if (r.sleeps !== '3,3') fails.push(`${label}: 쉼 「${r.sleeps}」(바람 3,3 — 다시 묻기 그대로)`);
      if (r.calls.join(' | ') !== want) fails.push(`${label}: gh ${r.calls.join(' | ')}(바람 ${want} — 대체 길은 한 번만)`);
    }
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('커밋 글에 셸 꼴($(…)·`…`·;·따옴표)이 있어도 숫자만 넘어가고 아무것도 돌지 않는다', () => {
    const fails: string[] = [];
    const evil = `$(touch made-a) \`touch made-b\`; touch made-c "'" (#7)`;
    const r = run({ message: evil });
    if (r.status !== 0 || !r.output.includes('proven=true')) fails.push(`셸 꼴 글: 끝 값 ${r.status}·출력 「${r.output}」 — ${r.out}`);
    if (r.calls[1] !== 'pulls/7') fails.push(`셸 꼴 글: PR 물음 「${r.calls[1]}」(바람 pulls/7)`);
    const made = readdirSync(dir).filter((n) => n.startsWith('made-'));
    if (made.length) fails.push(`커밋 글의 명령이 돌았다: ${made.join(', ')}`);
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});
