/**
 * 400차: 워크플로가 Node 20을 대상으로 하는 액션 판을 다시 들이지 않게(GitHub이 Node 20을 걷어 Node 24로 억지로 돌리며 경고 — actions/cache·upload-artifact v4).
 * 액션마다 Node 24로 도는 가장 낮은 큰 판(각 액션 action.yml의 runs.using: node24 — 400차 확인)보다 낮거나 표에 없는 액션이면 실패.
 * 새 액션을 쓰면 그 판의 runs.using을 확인하고 표에 더한다.
 * 418차: 모든 작업에 작업 단위 timeout-minutes가 있다(아래 JOB_TIMEOUT 표 — GitHub 기본 360분이면 걸린 작업이 PR 검사·배포를 여섯 시간 노란 채로 두고 러너를 붙잡는다).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

/** 액션(소유자/이름 — 하위 경로 restore·save는 같은 판) → Node 24로 도는 가장 낮은 큰 판 */
const NODE24: Record<string, number> = {
  'actions/checkout': 5,
  'actions/setup-node': 5,
  'actions/cache': 5,
  'actions/upload-artifact': 6,
  'peaceiris/actions-gh-pages': 4,
};

describe('워크플로 액션 판(Node 24)', () => {
  it('.github/workflows의 uses가 모두 표의 Node 24 판 이상이다', () => {
    const dir = join(process.cwd(), '.github/workflows');
    const fails: string[] = [];
    let seen = 0;
    for (const f of readdirSync(dir).filter((n) => /\.ya?ml$/.test(n))) {
      readFileSync(join(dir, f), 'utf8')
        .split('\n')
        .forEach((line, i) => {
          const m = /^\s*(?:-\s+)?uses:\s*([\w.-]+\/[\w.-]+)(?:\/[\w./-]+)?@v(\d+)/.exec(line);
          if (!m) return;
          seen++;
          const [, name, major] = m;
          const min = NODE24[name!];
          if (min === undefined) fails.push(`${f}:${i + 1} ${name} — 표에 없는 액션(그 판의 runs.using을 보고 표에 더한다)`);
          else if (Number(major) < min) fails.push(`${f}:${i + 1} ${name}@v${major} — Node 24 판은 v${min}부터`);
        });
    }
    expect(seen, '워크플로 uses 줄을 찾지 못함').toBeGreaterThan(10);
    expect(fails).toEqual([]);
  });
});

/**
 * 작업 단위 시간 제한 표(418차): 「워크플로 파일 작업 이름」 → timeout-minutes. 값은 최근 실행의 가장 긴 실제 시간 × 3 이상(올림, 최소 10분 —
 * 잰 값은 docs/CHANGELOG.md 418차 절). deploy 작업은 글꼴 캐시가 없는 첫 실행의 apt 길(#451 326초 — 공용 규칙 20번)을 셈해 같은 글꼴 길의 baseline-reports와 같은 20.
 * 새 작업을 더하면 잰 시간으로 값을 정해 여기에 더한다. 단계 제한은 그 작업 제한을 넘지 않는다.
 */
const JOB_TIMEOUT: Record<string, number> = {
  'deploy.yml build': 10,
  'deploy.yml test': 15,
  'deploy.yml deploy': 20,
  'deploy.yml baseline-reports': 20,
  'mobile-validation.yml test': 15,
  'mobile-validation.yml validate-mobile': 25,
  'mobile-validation.yml browser-check': 20,
  'seo-check.yml validate': 10,
};

describe('워크플로 작업 시간 제한(418차)', () => {
  it('.github/workflows의 모든 작업에 표와 같은 작업 단위 timeout-minutes가 있고, 단계 제한은 작업 제한 안이다', () => {
    const dir = join(process.cwd(), '.github/workflows');
    const fails: string[] = [];
    const seen = new Set<string>();
    for (const f of readdirSync(dir).filter((n) => /\.ya?ml$/.test(n))) {
      const lines = readFileSync(join(dir, f), 'utf8').split('\n');
      const start = lines.findIndex((l) => /^jobs:\s*$/.test(l));
      if (start < 0) continue;
      let job = '';
      let jobLimit: number | null = null;
      const close = () => {
        if (!job) return;
        const key = `${f} ${job}`;
        seen.add(key);
        if (jobLimit === null) fails.push(`${key} — 작업 단위 timeout-minutes 없음(GitHub 기본 360분)`);
        else if (!(key in JOB_TIMEOUT)) fails.push(`${key} — 표에 없는 작업(잰 시간 × 3 이상, 최소 10분으로 JOB_TIMEOUT에)`);
        else if (JOB_TIMEOUT[key] !== jobLimit) fails.push(`${key} — timeout-minutes ${jobLimit}(표 ${JOB_TIMEOUT[key]})`);
      };
      let steps: [number, number][] = [];
      for (let i = start + 1; i < lines.length; i++) {
        const l = lines[i]!;
        if (/^\S/.test(l)) break;
        const head = /^ {2}([\w-]+):\s*$/.exec(l);
        if (head) {
          close();
          for (const [ln, v] of steps) if (jobLimit !== null && v > jobLimit) fails.push(`${f}:${ln} 단계 timeout-minutes ${v} > 작업 ${jobLimit}`);
          job = head[1]!;
          jobLimit = null;
          steps = [];
          continue;
        }
        const own = /^ {4}timeout-minutes:\s*(\d+)\s*$/.exec(l);
        if (own) jobLimit = Number(own[1]);
        const step = /^ {8}timeout-minutes:\s*(\d+)\s*$/.exec(l);
        if (step) steps.push([i + 1, Number(step[1])]);
      }
      close();
      for (const [ln, v] of steps) if (jobLimit !== null && v > jobLimit) fails.push(`${f}:${ln} 단계 timeout-minutes ${v} > 작업 ${jobLimit}`);
    }
    for (const k of Object.keys(JOB_TIMEOUT)) if (!seen.has(k)) fails.push(`표의 ${k} 작업이 워크플로에 없음`);
    expect(seen.size, '워크플로 작업을 찾지 못함').toBeGreaterThan(5);
    expect(fails).toEqual([]);
  });
});

/**
 * PR 검사의 앞 실행 멈춤(419차): pull_request로 도는 워크플로는 맨 위 concurrency의 group에 PR 번호를 넣고 cancel-in-progress: true —
 * 같은 PR에 새 커밋을 올리면 옛 커밋의 실행이 끝까지 돌며 러너 분·계정 동시 작업 칸(394차 — 20)을 쓰지 않게(덮는 일은 새 커밋 실행 그대로).
 * group은 워크플로마다 달라야 한다(같으면 한 PR의 두 워크플로가 서로를 멈춘다). 419차 전에는 seo-check.yml에만 없었다.
 */
describe('PR 워크플로 앞 실행 멈춤(419차)', () => {
  it('pull_request 워크플로마다 맨 위 concurrency(group에 PR 번호, cancel-in-progress: true)가 있고 group 이름이 겹치지 않는다', () => {
    const dir = join(process.cwd(), '.github/workflows');
    const fails: string[] = [];
    const groups = new Map<string, string>();
    let prFlows = 0;
    for (const f of readdirSync(dir).filter((n) => /\.ya?ml$/.test(n))) {
      const text = readFileSync(join(dir, f), 'utf8');
      if (!/^on:\s*\n(?:[ \t].*\n)*?\s+pull_request:/m.test(text)) continue;
      prFlows++;
      const block = /^concurrency:\s*\n((?:[ \t]+.*\n)+)/m.exec(text)?.[1] ?? '';
      const group = /^\s+group:\s*(.+?)\s*$/m.exec(block)?.[1];
      if (!group) fails.push(`${f} — 맨 위 concurrency group 없음(같은 PR의 옛 실행이 끝까지 돈다)`);
      else {
        if (!group.includes('github.event.pull_request.number')) fails.push(`${f} — group 「${group}」에 PR 번호 없음(다른 PR끼리 멈춘다)`);
        const other = groups.get(group);
        if (other) fails.push(`${f} — group 「${group}」가 ${other}와 같음(두 워크플로가 서로를 멈춘다)`);
        groups.set(group, f);
      }
      if (!/^\s+cancel-in-progress:\s*true\s*$/m.test(block)) fails.push(`${f} — cancel-in-progress: true 없음`);
    }
    expect(prFlows, 'pull_request 워크플로를 찾지 못함').toBeGreaterThanOrEqual(2);
    expect(fails).toEqual([]);
  });
});

/**
 * 실패 진단(420차): 휴대폰 검사 두 작업(validate-mobile·browser-check)은 뒤에서 돈 설치·견줌 서버·브라우저 확인 기록이 RUNNER_TEMP·.runtime에만 있어
 * 실패해도 검사 알림이 「exit code 1」뿐이었다 — 실패 때만 도는 단계 하나가 그 끝 줄을 작업 요약($GITHUB_STEP_SUMMARY)에, 한 줄을 검사 알림(::error)에 남긴다.
 * 실패 때만 올리는 아티팩트(if: failure())는 보존 7일 이하(retention-days — 기본 90일). 성공 실행에서 도는 단계는 더하지 않는다(시험 조각의 실패는 vitest의
 * GitHub 보고기가 파일·시험 이름을 알림에 — vite.config에 reporters를 정하지 않아 GITHUB_ACTIONS에서 저절로 켜진다, 아래 둘째 시험).
 */
describe('워크플로 실패 진단(420차)', () => {
  /** 워크플로 파일의 작업 이름 → 작업 본문 */
  const jobs = (f: string): Map<string, string> => {
    const lines = readFileSync(join(process.cwd(), '.github/workflows', f), 'utf8').split('\n');
    const out = new Map<string, string>();
    let name = '';
    let started = false;
    for (const l of lines) {
      if (/^jobs:\s*$/.test(l)) started = true;
      else if (started && /^\S/.test(l)) break;
      else if (started) {
        const head = /^ {2}([\w-]+):\s*$/.exec(l);
        if (head) name = head[1]!;
        else if (name) out.set(name, `${out.get(name) ?? ''}${l}\n`);
      }
    }
    return out;
  };
  const steps = (body: string) => body.split(/\n(?= {6}- )/);

  it('휴대폰 검사 두 작업에 실패 때만 도는 요약·알림 단계가 하나씩 있고, 실패 때만 올리는 아티팩트는 retention-days 7 이하다', () => {
    const fails: string[] = [];
    const mv = jobs('mobile-validation.yml');
    for (const job of ['validate-mobile', 'browser-check']) {
      const body = mv.get(job);
      if (!body) {
        fails.push(`${job} 작업 없음`);
        continue;
      }
      const diag = steps(body).filter((s) => /^ {8}if: failure\(\)\s*$/m.test(s) && s.includes('>> "$GITHUB_STEP_SUMMARY"') && s.includes('::error title='));
      if (diag.length !== 1) fails.push(`${job} — 실패 때만 도는 요약·알림 단계 ${diag.length}개(1개)`);
    }
    if (!steps(mv.get('browser-check') ?? '').some((s) => s.includes('actions/upload-artifact@') && /^ {8}if: failure\(\)\s*$/m.test(s) && s.includes('browser.txt')))
      fails.push('browser-check — 실패 때 browser.txt를 올리는 아티팩트 없음');
    for (const f of readdirSync(join(process.cwd(), '.github/workflows')).filter((n) => /\.ya?ml$/.test(n)))
      for (const [job, body] of jobs(f))
        for (const s of steps(body)) {
          if (!s.includes('actions/upload-artifact@') || !/^ {8}if: failure\(\)\s*$/m.test(s)) continue;
          const days = Number(/^ {10}retention-days:\s*(\d+)\s*$/m.exec(s)?.[1] ?? NaN);
          if (!(days >= 1 && days <= 7)) fails.push(`${f} ${job} — 실패 때 아티팩트의 retention-days ${Number.isNaN(days) ? '없음(기본 90일)' : days}`);
        }
    expect(fails).toEqual([]);
  });

  it('시험 조각은 vitest를 보고기 지정 없이 돌린다(GitHub 보고기가 실패 파일·시험 이름을 검사 알림에 — 323차 PR 실행 46060302666 확인)', () => {
    const config = readFileSync(join(process.cwd(), 'vite.config.ts'), 'utf8');
    expect(config).not.toMatch(/reporters\s*:/);
    for (const f of ['mobile-validation.yml', 'deploy.yml']) {
      const body = jobs(f).get('test') ?? '';
      expect(body, f).toMatch(/run: npx vitest run --shard=/);
      expect(body, f).not.toMatch(/--reporter/);
    }
  });
});

/**
 * main 배포 실패가 묻히지 않게(421차 — NC 299차 꼴): 11-26~27에 main 배포가 52번 잇달아 실패해(한 러너 전체 시험에서만 나는 차례 탓) 사이트가 약 38시간
 * 옛 판이었는데 PR 검사는 모두 통과해 그 사이 PR 53개가 병합됐다. PR 휴대폰 검사의 browser-check(임계 경로 밖) 작업이 끝난 main 배포 하나를 보고 실패면
 * 경고(::warning) 한 줄·작업 요약 한 줄을 남긴다 — PR 검사를 실패로 만들지 않는다(continue-on-error·읽기 실패도 0). 그 작업만 actions: read.
 * 단계 셸은 가짜 gh로 돌린다 — 작업 요약 파일은 시험이 만든 임시 폴더 안(러너에서는 자식 셸이 표준 출력 장치 파일을 열지 못한다 — SKP 313차 CI)
 */
describe('main 배포 실패 경고(421차)', () => {
  const lines = readFileSync(join(process.cwd(), '.github/workflows/mobile-validation.yml'), 'utf8').split('\n');
  const jobStart = lines.findIndex((l) => /^ {2}browser-check:\s*$/.test(l));
  const jobEnd = lines.findIndex((l, i) => i > jobStart && /^ {2}[\w-]+:\s*$/.test(l));
  const job = lines.slice(jobStart + 1, jobEnd < 0 ? undefined : jobEnd);
  const at = job.findIndex((l) => /^ {6}- name: Note a failed main deploy\s*$/.test(l));
  const stepEnd = job.findIndex((l, i) => i > at && /^ {6}- /.test(l));
  const step = job.slice(at, stepEnd < 0 ? undefined : stepEnd);
  const runAt = step.findIndex((l) => /^ {8}run: \|\s*$/.test(l));
  const script = step
    .slice(runAt + 1)
    .filter((l) => l.startsWith('          ') || !l.trim())
    .map((l) => l.slice(10))
    .join('\n');
  const dir = mkdtempSync(join(tmpdir(), 'deploy-note-421-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  // 가짜 gh: 받은 인자를 적고 정해 둔 출력·종료 값
  writeFileSync(join(dir, 'gh'), '#!/bin/sh\nprintf \'%s \' "$@" >> "$FAKE_GH_ARGS"\nprintf \'%s\\n\' "$FAKE_GH_OUT"\nexit "${FAKE_GH_RC:-0}"\n', { mode: 0o755 });
  let seq = 0;
  const run = (out: string, rc = 0) => {
    const summary = join(dir, `summary-${++seq}.md`);
    const args = join(dir, `args-${seq}.txt`);
    const r = spawnSync('bash', ['-e', '-c', script], {
      encoding: 'utf8',
      env: { PATH: `${dir}:${process.env.PATH ?? ''}`, GITHUB_REPOSITORY: 'owner/repo', GITHUB_STEP_SUMMARY: summary, FAKE_GH_OUT: out, FAKE_GH_RC: String(rc), FAKE_GH_ARGS: args },
    });
    return { status: r.status, out: `${r.stdout}${r.stderr}`, summary: existsSync(summary) ? readFileSync(summary, 'utf8') : '', args: existsSync(args) ? readFileSync(args, 'utf8') : '' };
  };

  it('browser-check 작업에만 actions: read, 단계는 늘 돌고(if 없음) 실패해도 PR 검사를 막지 않는다', () => {
    const fails: string[] = [];
    if (at < 0) fails.push('browser-check에 「Note a failed main deploy」 단계 없음');
    const perm = job.slice(0, job.findIndex((l) => /^ {4}steps:\s*$/.test(l))).join('\n');
    if (!/^ {4}permissions:\s*\n {6}contents: read\s*\n {6}actions: read\s*$/m.test(perm)) fails.push('browser-check 작업 permissions가 contents: read·actions: read가 아님');
    const top = lines.slice(0, lines.findIndex((l) => /^jobs:\s*$/.test(l))).join('\n');
    if (/actions:\s*read/.test(top)) fails.push('워크플로 전체에 actions: read(그 작업만이어야)');
    const others = lines.filter((l, i) => /^ {6}actions:\s*read\s*$/.test(l) && (i <= jobStart || (jobEnd >= 0 && i >= jobEnd)));
    if (others.length) fails.push(`다른 작업에도 actions: read ${others.length}`);
    if (!step.some((l) => /^ {8}continue-on-error: true\s*$/.test(l))) fails.push('continue-on-error: true 없음');
    if (step.some((l) => /^ {8}if:/.test(l))) fails.push('if 조건이 붙음(늘 돌아야)');
    if (!step.some((l) => /GH_TOKEN: \$\{\{ github\.token \}\}/.test(l))) fails.push('GH_TOKEN 없음');
    if (!script.includes('::warning title=Main deploy failed::') || !script.includes('>> "$GITHUB_STEP_SUMMARY"')) fails.push('경고·작업 요약 줄 없음');
    expect(fails).toEqual([]);
  });

  it('가짜 gh로 단계 셸을 돌린다: 끝난 main 배포가 실패면 경고·요약, 성공·취소면 조용히, gh가 실패해도 0으로 끝난다', () => {
    const URL1 = 'https://github.com/owner/repo/actions/runs/1';
    const failed = run(`failure\t519d43b3f04b37eda137fd45d57a57b0cd45fd28\t${URL1}`);
    const fails: string[] = [];
    if (failed.status !== 0) fails.push(`실패 배포: 끝 값 ${failed.status} — ${failed.out}`);
    if (!failed.out.includes('::warning title=Main deploy failed::The last finished main deploy (519d43b3) ended with failure')) fails.push(`실패 배포: 경고 줄 없음 — ${failed.out}`);
    if (!failed.out.includes(URL1)) fails.push('실패 배포: 경고에 실행 주소 없음');
    if (!/Main deploy failed.*519d43b3.*failure/.test(failed.summary)) fails.push(`실패 배포: 작업 요약 줄 없음 — ${failed.summary}`);
    if (failed.args.trim() !== "run list --repo owner/repo --workflow deploy.yml --branch main --status completed --limit 1 --json conclusion,headSha,url --jq .[0] | [.conclusion, .headSha, .url] | @tsv") fails.push(`gh 인자: ${failed.args}`);
    const timedOut = run(`timed_out\tabcdef0123456789\t${URL1}`);
    if (!timedOut.out.includes('::warning title=Main deploy failed::')) fails.push('시간 넘김 배포: 경고 없음');
    for (const quiet of ['success', 'cancelled']) {
      const r = run(`${quiet}\tabcdef0123456789\t${URL1}`);
      if (r.status !== 0 || r.out.includes('::warning') || r.summary) fails.push(`${quiet} 배포: 끝 값 ${r.status}·경고 ${r.out.includes('::warning')}·요약 「${r.summary}」`);
    }
    const broken = run('HTTP 403: Resource not accessible by integration', 1);
    if (broken.status !== 0 || broken.out.includes('::warning') || broken.summary) fails.push(`gh 실패: 끝 값 ${broken.status}·경고 ${broken.out.includes('::warning')}·요약 「${broken.summary}」`);
    if (!broken.out.includes('could not read the main deploys')) fails.push('gh 실패: 까닭 줄 없음');
    const none = run('');
    if (none.status !== 0 || none.out.includes('::warning')) fails.push(`배포 기록 없음: 끝 값 ${none.status}·경고 ${none.out.includes('::warning')}`);
    expect(fails).toEqual([]);
  });
});
