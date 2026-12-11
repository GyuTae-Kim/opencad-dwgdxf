/**
 * 400차: 워크플로가 Node 20을 대상으로 하는 액션 판을 다시 들이지 않게(GitHub이 Node 20을 걷어 Node 24로 억지로 돌리며 경고 — actions/cache·upload-artifact v4).
 * 액션마다 Node 24로 도는 가장 낮은 큰 판(각 액션 action.yml의 runs.using: node24 — 400차 확인)보다 낮거나 표에 없는 액션이면 실패.
 * 새 액션을 쓰면 그 판의 runs.using을 확인하고 표에 더한다.
 * 418차: 모든 작업에 작업 단위 timeout-minutes가 있다(아래 JOB_TIMEOUT 표 — GitHub 기본 360분이면 걸린 작업이 PR 검사·배포를 여섯 시간 노란 채로 두고 러너를 붙잡는다).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

/**
 * 단계 셸 상한(569차 — 아래 421·422·423·426차 셸 시험이 함께 씀): 멈춘 셸만 잡는 몫. 셸 안 쉼·시계는 가짜(진짜 쉼 0)라 따로 돌리면 셸 하나가
 * 약 70~350 ms인데, 568차 끝 묶음(가져오기 합 598 s)에서 20 s 상한에 끊겨 「끝 값 null」로만 실패했다(따로 다시 돌리면 통과; 421차 셸은 상한도 없었다) —
 * 상한을 넉넉히 하고, 끊기거나 못 띄우면 그 까닭으로 곧 실패한다. `it` 상한(vite.config.ts testTimeout 120 s)보다 작게 둔다: 셸을 기다리는 동안
 * 시험 몸이 이벤트 고리를 막아 vitest 시계는 몸이 끝난 뒤에야 세므로, 이 상한이 먼저 끊고 까닭을 남긴다(남은 반은 같은 시험의 다른 셸 몫).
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
          // 695차: 커밋 SHA로 고정한 줄(`@<40자> # vN.N.N` — 아래 제3자 고정 시험)은 판 주석의 큰 판으로 센다
          const m = /^\s*(?:-\s+)?uses:\s*([\w.-]+\/[\w.-]+)(?:\/[\w./-]+)?@(?:v(\d+)|[0-9a-f]{40}\s+#\s*v(\d+))/.exec(line);
          if (!m) return;
          seen++;
          const name = m[1];
          const major = m[2] ?? m[3];
          const min = NODE24[name!];
          if (min === undefined) fails.push(`${f}:${i + 1} ${name} — 표에 없는 액션(그 판의 runs.using을 보고 표에 더한다)`);
          else if (Number(major) < min) fails.push(`${f}:${i + 1} ${name}@v${major} — Node 24 판은 v${min}부터`);
        });
    }
    expect(seen, '워크플로 uses 줄을 찾지 못함').toBeGreaterThan(10);
    expect(fails).toEqual([]);
  });

  /**
   * 695차(STEP 494차와 같은 꼴): GitHub 「Secure use reference」 「Pin references to actions to a commit SHA in your workflow files.」 —
   * GitHub 밖 제3자 액션(`actions/` 밖)은 40자 커밋 SHA로 고정하고 판 주석(`# vN.N.N`)을 단다(태그는 옮길 수 있다). `actions/*`는 범위 밖
   */
  it('제3자 액션은 40자 커밋 SHA와 판 주석으로 고정한다', () => {
    const dir = join(process.cwd(), '.github/workflows');
    const fails: string[] = [];
    let third = 0;
    for (const f of readdirSync(dir).filter((n) => /\.ya?ml$/.test(n))) {
      readFileSync(join(dir, f), 'utf8')
        .split('\n')
        .forEach((line, i) => {
          const m = /^\s*(?:-\s+)?uses:\s*([\w.-]+)\/[\w./-]+@(\S+)(.*)$/.exec(line);
          if (!m || m[1] === 'actions') return;
          third++;
          if (!/^[0-9a-f]{40}$/.test(m[2]!) || !/^\s+#\s*v\d+\.\d+\.\d+\s*$/.test(m[3]!)) fails.push(`${f}:${i + 1} ${line.trim()} — 40자 커밋 SHA + 「# vN.N.N」 주석이 아님`);
        });
    }
    expect(third, '제3자 액션 줄(gh-pages 올리기)을 찾지 못함').toBeGreaterThan(0);
    expect(fails).toEqual([]);
  });
});

/**
 * 작업 단위 시간 제한 표(418차): 「워크플로 파일 작업 이름」 → timeout-minutes. 값은 최근 실행의 가장 긴 실제 시간 × 3 이상(올림, 최소 10분 —
 * 잰 값은 docs/CHANGELOG.md 418차 절). deploy 작업은 글꼴 캐시가 없는 첫 실행의 apt 길(#451 326초 — 공용 규칙 20번)을 셈해 같은 글꼴 길의 baseline-reports와 같은 20.
 * 새 작업을 더하면 잰 시간으로 값을 정해 여기에 더한다. 단계 제한은 그 작업 제한을 넘지 않는다.
 * 422차: deploy 작업 맨 끝에 실제 사이트 확인(끝 660초 — 단계 13분)을 더해 20 → 30(글꼴 apt 길 최대 약 10분 + 확인 11분 + 앞 단계 약 1분).
 */
const JOB_TIMEOUT: Record<string, number> = {
  'deploy.yml build': 10,
  'deploy.yml test': 15,
  'deploy.yml deploy': 30,
  'deploy.yml baseline-reports': 20,
  'mobile-validation.yml test': 15,
  'mobile-validation.yml validate-mobile': 25,
  'mobile-validation.yml browser-check': 20,
  // 448차: 실패한 시험 조각 가르기(tests/triage448) — 알리기만 하는 작업이라 「최소 10분」보다 짧게(NC 326차와 같은 5분). 가장 나쁜 꼴(목록 읽기 셋 +
  // 쉼 15초 둘 + 작업 준비) 약 50초 × 3보다 넉넉하다
  'mobile-validation.yml triage': 5,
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
    const r = shell(['-e', '-c', script], {
      env: { PATH: `${dir}:${process.env.PATH ?? ''}`, GITHUB_REPOSITORY: 'owner/repo', GITHUB_STEP_SUMMARY: summary, FAKE_GH_OUT: out, FAKE_GH_RC: String(rc), FAKE_GH_ARGS: args },
    });
    return { status: r.status, out: `${r.stdout}${r.stderr}`, summary: existsSync(summary) ? readFileSync(summary, 'utf8') : '', args: existsSync(args) ? readFileSync(args, 'utf8') : '' };
  };

  it('browser-check 작업(과 443차 시험 조각)에만 actions: read, 단계는 늘 돌고(if 없음) 실패해도 PR 검사를 막지 않는다', () => {
    const fails: string[] = [];
    if (at < 0) fails.push('browser-check에 「Note a failed main deploy」 단계 없음');
    const perm = job.slice(0, job.findIndex((l) => /^ {4}steps:\s*$/.test(l))).join('\n');
    if (!/^ {4}permissions:\s*\n {6}contents: read\s*\n {6}actions: read\s*$/m.test(perm)) fails.push('browser-check 작업 permissions가 contents: read·actions: read가 아님');
    const top = lines.slice(0, lines.findIndex((l) => /^jobs:\s*$/.test(l))).join('\n');
    if (/actions:\s*read/.test(top)) fails.push('워크플로 전체에 actions: read(그 작업만이어야)');
    // 443차: 시험 조각(test)의 끊긴 자리 요약 단계(if: cancelled())도 이 실행의 작업 목록을 읽는다(actions: read — tests/app/expiry443이 단계를 견줌)
    const testStart = lines.findIndex((l) => /^ {2}test:\s*$/.test(l));
    const testEnd = lines.findIndex((l, i) => i > testStart && /^ {2}[\w-]+:\s*$/.test(l));
    const inJob = (i: number, s: number, e: number) => s >= 0 && i > s && (e < 0 || i < e);
    // 448차: 실패한 시험 조각 가르기(triage)도 이 실행의 작업 목록을 읽는다(actions: read 하나 — tests/triage448이 견줌)
    const triageStart = lines.findIndex((l) => /^ {2}triage:\s*$/.test(l));
    const triageEnd = lines.findIndex((l, i) => i > triageStart && /^ {2}[\w-]+:\s*$/.test(l));
    const others = lines.filter((l, i) => /^ {6}actions:\s*read\s*$/.test(l) && !inJob(i, jobStart, jobEnd) && !inJob(i, testStart, testEnd) && !inJob(i, triageStart, triageEnd));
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

/**
 * 배포 뒤 실제 사이트 확인(422차 — NC 300·SKP 314·STEP 311차 꼴): gh-pages에 올린 뒤 GitHub가 따로 도는 Pages 빌드(pages-build-deployment)가 실패·취소·지연돼도
 * 배포 실행은 초록이었다(사이트는 옛 판 — 아무도 모름). deploy 작업 맨 끝 단계가 이 빌드의 서비스 워커 판 줄(dist/sw.js `const VERSION = …` — 앱 지문)이
 * 실제 주소(site/metadata.json url) sw.js 몸통에 보일 때까지 3초마다 받아 보고, 660초(CDN max-age 600 + 60) 안에 안 보이면 ::error·작업 요약으로 실패한다.
 * PR 검사 워크플로는 그대로. 단계 셸은 가짜 curl·date·sleep으로 돌린다 — 작업 요약 파일은 시험이 만든 임시 폴더 안(공용 규칙 26번)
 */
describe('배포 뒤 실제 사이트 확인(422차)', () => {
  const lines = readFileSync(join(process.cwd(), '.github/workflows/deploy.yml'), 'utf8').split('\n');
  const jobStart = lines.findIndex((l) => /^ {2}deploy:\s*$/.test(l));
  const jobEnd = lines.findIndex((l, i) => i > jobStart && /^ {2}[\w-]+:\s*$/.test(l));
  const job = lines.slice(jobStart + 1, jobEnd < 0 ? undefined : jobEnd);
  const heads = job.map((l, i) => (/^ {6}- /.test(l) ? i : -1)).filter((i) => i >= 0);
  const at = job.findIndex((l) => /^ {6}- name: Confirm the live site serves this build\s*$/.test(l));
  const stepEnd = job.findIndex((l, i) => i > at && /^ {6}- /.test(l));
  const step = job.slice(at, stepEnd < 0 ? undefined : stepEnd);
  const runAt = step.findIndex((l) => /^ {8}run: \|\s*$/.test(l));
  const script = step
    .slice(runAt + 1)
    .filter((l) => l.startsWith('          ') || !l.trim())
    .map((l) => l.slice(10))
    .join('\n');
  const dir = mkdtempSync(join(tmpdir(), 'live-site-422-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  // 가짜 curl: 받은 인자를 적고, 몇 번째 받기부터 새 몸통(FAKE_NEW_AFTER — 0이면 늘 옛 몸통), FAKE_CURL_RC가 0이 아니면 그 값으로 실패
  writeFileSync(
    join(bin, 'curl'),
    [
      '#!/bin/sh',
      'n=$(( $(cat "$FAKE_CURL_N") + 1 ))',
      'printf \'%s\\n\' "$n" > "$FAKE_CURL_N"',
      'printf \'%s\\n\' "$*" >> "$FAKE_CURL_ARGS"',
      'if [ "${FAKE_CURL_RC:-0}" != 0 ]; then exit "$FAKE_CURL_RC"; fi',
      'if [ "${FAKE_NEW_AFTER:-0}" -gt 0 ] && [ "$n" -ge "$FAKE_NEW_AFTER" ]; then cat "$FAKE_NEW"; else cat "$FAKE_OLD"; fi',
      '',
    ].join('\n'),
    { mode: 0o755 },
  );
  // 가짜 시계: 부를 때마다 FAKE_TICK초 앞으로, 가짜 쉼: 쉰 초를 적기만
  writeFileSync(join(bin, 'date'), '#!/bin/sh\nt=$(cat "$FAKE_CLOCK")\nprintf \'%s\\n\' "$(( t + FAKE_TICK ))" > "$FAKE_CLOCK"\nprintf \'%s\\n\' "$t"\n', { mode: 0o755 });
  writeFileSync(join(bin, 'sleep'), '#!/bin/sh\nprintf \'%s\\n\' "$1" >> "$FAKE_SLEEPS"\n', { mode: 0o755 });
  const NEW = 'const VERSION = "1a2b3c4d5e6f7a8b";';
  /** 빌드 폴더 꼴(dist/sw.js·site/metadata.json) — line이 없으면 판 줄 없는 sw.js */
  const work = (name: string, line: string | null) => {
    const w = join(dir, name);
    mkdirSync(join(w, 'dist'), { recursive: true });
    mkdirSync(join(w, 'site'), { recursive: true });
    // 주석에 VERSION 낱말이 먼저 와도 판 줄만 고른다(SKP 314차 — grep VERSION만 쓰면 주석이 먼저 걸림)
    writeFileSync(join(w, 'dist/sw.js'), `// Service worker: VERSION is the app fingerprint\n${line ?? ''}\nconst APP_PREFIX = 'opencad-dwgdxf-app-';\n`);
    writeFileSync(join(w, 'site/metadata.json'), JSON.stringify({ url: 'https://example.test/app/', image: { url: 'https://example.test/app/og.jpg' } }));
    return w;
  };
  const built = work('built', NEW);
  const noVersion = work('no-version', null);
  writeFileSync(join(dir, 'old.js'), '// sw\nconst VERSION = "0000aaaa1111bbbb";\n');
  writeFileSync(join(dir, 'new.js'), `// sw\n${NEW}\n`);
  let seq = 0;
  const run = (o: { cwd?: string; newAfter: number; tick: number; rc?: number }) => {
    const id = ++seq;
    const f = (n: string) => join(dir, `${n}-${id}.txt`);
    writeFileSync(f('n'), '0\n');
    writeFileSync(f('clock'), '1000\n');
    const r = shell(['-e', '-o', 'pipefail', '-c', script], {
      cwd: o.cwd ?? built,
      env: {
        PATH: `${bin}:${process.env.PATH ?? ''}`,
        GITHUB_STEP_SUMMARY: f('summary'),
        FAKE_CURL_N: f('n'),
        FAKE_CURL_ARGS: f('args'),
        FAKE_CURL_RC: String(o.rc ?? 0),
        FAKE_NEW_AFTER: String(o.newAfter),
        FAKE_OLD: join(dir, 'old.js'),
        FAKE_NEW: join(dir, 'new.js'),
        FAKE_CLOCK: f('clock'),
        FAKE_TICK: String(o.tick),
        FAKE_SLEEPS: f('sleeps'),
      },
    });
    const read = (n: string) => (existsSync(f(n)) ? readFileSync(f(n), 'utf8') : '');
    return { status: r.status, out: `${r.stdout}${r.stderr}`, summary: read('summary'), args: read('args').trim().split('\n').filter(Boolean), sleeps: read('sleeps').trim().split('\n').filter(Boolean) };
  };

  it('deploy 작업 맨 끝(되살린 dist 뒤)에 늘 도는 확인 단계 하나 — 끝 660초·3초 간격·curl --fail --silent --max-time 10, 시간 제한이 넉넉하고 PR 검사는 그대로', () => {
    const fails: string[] = [];
    if (at < 0) fails.push('deploy 작업에 「Confirm the live site serves this build」 단계 없음');
    else if (heads[heads.length - 1] !== at) fails.push('확인 단계가 deploy 작업 맨 끝이 아님(글꼴 남기기 뒤에 — 실패해도 글꼴 캐시는 남게)');
    const restore = job.findIndex((l) => /^ {6}- name: Restore this commit's build\s*$/.test(l));
    if (restore < 0 || restore > at) fails.push('확인 단계 앞에 이 커밋의 dist 되살리기가 없음');
    if (step.some((l) => /^ {8}(if|continue-on-error):/.test(l))) fails.push('확인 단계에 if·continue-on-error가 붙음(늘 돌고 실패하면 배포 실행이 실패해야)');
    const stepLimit = Number(/^ {8}timeout-minutes:\s*(\d+)\s*$/.exec(step.find((l) => /^ {8}timeout-minutes:/.test(l)) ?? '')?.[1] ?? 0);
    const limit = Number(/^limit=(\d+)$/m.exec(script)?.[1] ?? 0);
    if (limit !== 660) fails.push(`끝 시간 ${limit}초(바람 660 — CDN max-age 600 + 60)`);
    if (!(stepLimit * 60 >= limit + 10 + 3 + 60)) fails.push(`단계 timeout-minutes ${stepLimit} — 끝 시간 ${limit}초 + 받기·쉼보다 넉넉하지 않음`);
    if (!(JOB_TIMEOUT['deploy.yml deploy']! >= stepLimit + 10 + 1)) fails.push(`작업 timeout-minutes ${JOB_TIMEOUT['deploy.yml deploy']} — 확인 ${stepLimit}분 + 글꼴 apt 길 10분 + 앞 단계보다 넉넉하지 않음`);
    for (const need of ["grep -m 1 '^const VERSION = ' dist/sw.js", "require('./site/metadata.json').url", 'curl --fail --silent --max-time 10 "${site}sw.js"', 'sleep 3', '::error title=Live site check::', '>> "$GITHUB_STEP_SUMMARY"', 'case "$body" in'])
      if (!script.includes(need)) fails.push(`단계 셸에 「${need}」 없음`);
    if (/curl[^\n]*(?<!\|)\|(?!\|)/.test(script)) fails.push('curl 출력을 관으로 잇는다(curl 실패가 관 끝 종료 코드에 묻힘 — 몸통을 받아 case로)');
    for (const f of ['mobile-validation.yml', 'seo-check.yml'])
      if (readFileSync(join(process.cwd(), '.github/workflows', f), 'utf8').includes('Confirm the live site')) fails.push(`${f}(PR 검사)에 실제 사이트 확인이 들어감`);
    expect(fails).toEqual([]);
  });

  it('가짜 curl·시계로 단계 셸을 돌린다: 새 판이 보이면 곧 통과(요약 한 줄), 끝내 안 보이거나 받기가 실패하면 660초 뒤 ::error·요약으로 실패, 판 줄이 없으면 받지 않고 실패', () => {
    const fails: string[] = [];
    const URL = 'https://example.test/app/sw.js';
    // Pages 빌드가 끝나 셋째 받기에 새 판
    const later = run({ newAfter: 3, tick: 3 });
    if (later.status !== 0) fails.push(`셋째에 새 판: 끝 값 ${later.status} — ${later.out}`);
    if (later.args.length !== 3 || later.args.some((a) => a !== `--fail --silent --max-time 10 ${URL}`)) fails.push(`셋째에 새 판: curl 인자 ${JSON.stringify(later.args)}`);
    if (later.sleeps.join(',') !== '3,3') fails.push(`셋째에 새 판: 쉼 ${later.sleeps.join(',')}(바람 3,3)`);
    if (!later.summary.includes(`Live site https://example.test/app/ serves this build (${NEW})`)) fails.push(`셋째에 새 판: 작업 요약 줄 없음 — ${later.summary}`);
    if (later.out.includes('::error')) fails.push('셋째에 새 판: ::error가 나옴');
    // 앱 지문이 그대로인 차수(이미 같은 판): 첫 받기에 끝
    const same = run({ newAfter: 1, tick: 3 });
    if (same.status !== 0 || same.args.length !== 1 || same.sleeps.length) fails.push(`같은 판: 끝 값 ${same.status}·받기 ${same.args.length}·쉼 ${same.sleeps.length}(바람 0·1·0)`);
    // Pages 빌드가 실패·취소(옛 판이 그대로)
    const stale = run({ newAfter: 0, tick: 60 });
    if (stale.status !== 1) fails.push(`옛 판 그대로: 끝 값 ${stale.status}(바람 1) — ${stale.out}`);
    if (!stale.out.includes(`::error title=Live site check::${URL} did not serve this build (${NEW}) within 660 s`)) fails.push(`옛 판 그대로: ::error 줄 없음 — ${stale.out}`);
    if (!stale.summary.includes(`Live site check: ${URL} did not serve this build`)) fails.push(`옛 판 그대로: 작업 요약 줄 없음 — ${stale.summary}`);
    if (stale.args.length < 10 || stale.args.length > 12) fails.push(`옛 판 그대로: 받기 ${stale.args.length}번(가짜 시계 60초씩 660초 — 약 11번)`);
    // 받기 자체가 실패(사이트 404·연결 끊김 — curl --fail): 셸이 멈추지 않고 끝 시간까지 다시 받은 뒤 실패
    const broken = run({ newAfter: 1, tick: 165, rc: 22 });
    if (broken.status !== 1 || !broken.out.includes('::error title=Live site check::')) fails.push(`받기 실패: 끝 값 ${broken.status}·::error ${broken.out.includes('::error')} — ${broken.out}`);
    if (broken.args.length < 2) fails.push(`받기 실패: 받기 ${broken.args.length}번(다시 받지 않고 멈춤)`);
    // 빌드 폴더에 판 줄이 없으면(주석의 VERSION 낱말만) 받지 않고 실패
    const none = run({ cwd: noVersion, newAfter: 1, tick: 3 });
    if (none.status !== 1 || none.args.length || !none.out.includes('::error title=Live site check::No service worker version line')) fails.push(`판 줄 없음: 끝 값 ${none.status}·받기 ${none.args.length} — ${none.out}`);
    expect(fails).toEqual([]);
  });
});

/**
 * main 배포의 시험 되풀이(423차 — NC 301차 꼴): PR 휴대폰 검사(mobile-validation.yml)가 같은 이름·명령의 조각 일곱을 이미 돌렸고 병합된 main 커밋은 그 PR 머리와
 * 트리가 같다(최근 다섯 배포 모두). deploy.yml test 조각마다 첫 단계가 병합 PR 머리·두 트리·머리의 `test (` 검사(조각 수만큼 모두 success)를 API로 보고 맞을 때만
 * proven=true — 나머지 단계(checkout·setup-node·Runner CPU·npm ci·vitest)를 건너뛴다. 아니면(PR 없음·트리 다름·조각 실패·읽기 실패·손으로 돌림) 전처럼 돈다.
 * 판정 단계는 push에서만·continue-on-error(읽기 실패면 시험이 돈다). 단계 셸은 가짜 gh로 돌린다 — 출력·작업 요약 파일은 시험이 만든 임시 폴더 안(공용 규칙 26번)
 * 432차: 병합 바로 뒤 PR 연결을 API가 아직 돌려주지 않으면(47159608164 조각 7/7 — 그 조각만 시험을 다 돌려 올리기가 18초 늦음) 3초 뒤 두 번까지 다시 묻는다(가짜 sleep)
 */
describe('main 배포 시험 되풀이 건너뛰기(423차)', () => {
  const read = (f: string) => readFileSync(join(process.cwd(), '.github/workflows', f), 'utf8').split('\n');
  const jobOf = (lines: string[], name: string) => {
    const s = lines.findIndex((l) => new RegExp(`^ {2}${name}:\\s*$`).test(l));
    const e = lines.findIndex((l, i) => i > s && /^ {2}[\w-]+:\s*$/.test(l));
    return s < 0 ? [] : lines.slice(s + 1, e < 0 ? undefined : e);
  };
  const deploy = read('deploy.yml');
  const job = jobOf(deploy, 'test');
  const pr = jobOf(read('mobile-validation.yml'), 'test');
  const heads = job.map((l, i) => (/^ {6}- /.test(l) ? i : -1)).filter((i) => i >= 0);
  const stepAt = (i: number) => job.slice(heads[i]!, heads[i + 1]);
  const at = job.findIndex((l) => /^ {6}- name: Check whether a pull request already passed these test shards on this tree\s*$/.test(l));
  const step = at < 0 ? [] : job.slice(at, heads.find((h) => h > at));
  const runAt = step.findIndex((l) => /^ {8}run: \|\s*$/.test(l));
  const script = step
    .slice(runAt + 1)
    .filter((l) => l.startsWith('          ') || !l.trim())
    .map((l) => l.slice(10))
    .join('\n');
  const SKIP = /^ {6}- if: steps\.proven\.outputs\.proven != 'true'\s*$|^ {8}if: steps\.proven\.outputs\.proven != 'true'\s*$/m;
  const dir = mkdtempSync(join(tmpdir(), 'deploy-proven-423-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  // 가짜 gh: 받은 인자를 적고, 부른 곳(PR 목록·이 커밋 트리·머리 트리·머리 검사)마다 정해 둔 출력(--jq를 거친 꼴), FAKE_GH_RC가 0이 아니면 실패.
  // FAKE_PULLS_LATE(표지 파일)가 있으면 PR 목록 첫 물음만 빈 답(병합 바로 뒤 API가 연결을 아직 돌려주지 않는 꼴 — 432차). 가짜 sleep은 쉰 초만 적는다
  writeFileSync(join(dir, 'sleep'), '#!/bin/sh\nprintf \'%s\\n\' "$1" >> "$FAKE_SLEEPS"\n', { mode: 0o755 });
  writeFileSync(
    join(dir, 'gh'),
    [
      '#!/bin/sh',
      'printf \'%s\\n\' "$*" >> "$FAKE_GH_ARGS"',
      'if [ "${FAKE_GH_RC:-0}" != 0 ]; then echo "HTTP 403: Resource not accessible by integration" >&2; exit "$FAKE_GH_RC"; fi',
      'case "$2" in',
      '  */pulls) if [ -n "$FAKE_PULLS_LATE" ] && [ ! -e "$FAKE_PULLS_LATE" ]; then : > "$FAKE_PULLS_LATE"; echo; else printf \'%s\\n\' "$FAKE_PULLS"; fi ;;',
      '  */git/commits/"$GITHUB_SHA") printf \'%s\\n\' "$FAKE_TREE_MINE" ;;',
      '  */git/commits/*) printf \'%s\\n\' "$FAKE_TREE_HEAD" ;;',
      '  */check-runs*) printf \'%s\\n\' "$FAKE_CHECKS" ;;',
      'esac',
      '',
    ].join('\n'),
    { mode: 0o755 },
  );
  const SHA = '9e45ebd183680072bf2db0fd66deec6654609a8b';
  const HEAD = '9a3c1c50cb6ca3ce3ca4814b5a700b3081bd9529';
  let seq = 0;
  const run = (o: { pulls?: string; mine?: string; theirs?: string; checks?: string; rc?: number; late?: boolean }) => {
    const id = ++seq;
    const f = (n: string) => join(dir, `${n}-${id}.txt`);
    const r = shell(['-e', '-o', 'pipefail', '-c', script], {
      env: {
        PATH: `${dir}:${process.env.PATH ?? ''}`,
        GITHUB_REPOSITORY: 'owner/repo',
        GITHUB_SHA: SHA,
        GITHUB_OUTPUT: f('output'),
        GITHUB_STEP_SUMMARY: f('summary'),
        SHARDS: '7',
        FAKE_GH_ARGS: f('args'),
        FAKE_GH_RC: String(o.rc ?? 0),
        FAKE_PULLS: o.pulls ?? HEAD,
        FAKE_TREE_MINE: o.mine ?? 'tree55be3140',
        FAKE_TREE_HEAD: o.theirs ?? 'tree55be3140',
        FAKE_CHECKS: o.checks ?? '7 7',
        FAKE_PULLS_LATE: o.late ? f('late') : '',
        FAKE_SLEEPS: f('sleeps'),
      },
    });
    const text = (n: string) => (existsSync(f(n)) ? readFileSync(f(n), 'utf8') : '');
    const lines = (n: string) => text(n).trim().split('\n').filter(Boolean);
    return { status: r.status, out: `${r.stdout}${r.stderr}`, output: text('output'), summary: text('summary'), args: lines('args'), sleeps: lines('sleeps') };
  };

  it('deploy.yml test 조각 첫 단계가 판정(push에서만·continue-on-error·2분·GH_TOKEN·조각 수), 나머지 단계는 모두 판정이 참이면 건너뜀, 권한은 그 작업만 checks·pull-requests 읽기', () => {
    const fails: string[] = [];
    if (at < 0) fails.push('deploy.yml test에 「Check whether a pull request already passed these test shards on this tree」 단계 없음');
    else if (heads[0] !== at) fails.push('판정 단계가 test 작업 첫 단계가 아님');
    for (const need of [/^ {8}id: proven\s*$/, /^ {8}if: github\.event_name == 'push'\s*$/, /^ {8}continue-on-error: true\s*$/, /^ {8}timeout-minutes: 2\s*$/, /^ {10}GH_TOKEN: \$\{\{ github\.token \}\}\s*$/, /^ {10}SHARDS: \$\{\{ strategy\.job-total \}\}\s*$/])
      if (!step.some((l) => need.test(l))) fails.push(`판정 단계에 ${need.source} 없음`);
    for (let i = 1; i < heads.length; i++) if (!SKIP.test(stepAt(i).join('\n'))) fails.push(`test 단계 ${i + 1}(${stepAt(i)[0]!.trim()})에 if: steps.proven.outputs.proven != 'true' 없음`);
    if (heads.length !== 6) fails.push(`test 단계 ${heads.length}개(바람 6 — 판정·checkout·setup-node·Runner CPU·npm ci·vitest)`);
    const perm = job.slice(0, job.findIndex((l) => /^ {4}steps:\s*$/.test(l))).join('\n');
    if (!/^ {4}permissions:\s*\n {6}contents: read\s*\n {6}checks: read\s*\n {6}pull-requests: read\s*$/m.test(perm)) fails.push('test 작업 permissions가 contents·checks·pull-requests 읽기가 아님');
    if (deploy.filter((l) => /^ {6}checks: read\s*$/.test(l)).length !== 1) fails.push('deploy.yml의 다른 작업에도 checks: read');
    for (const need of ['select(.merged_at != null and .base.ref == "main")', '--jq .tree.sha', 'startswith("test (")', 'check-runs?per_page=100', '>> "$GITHUB_OUTPUT"', 'Test shard skipped:', 'Test shard runs:', '|| head=\'\'', 'for pause in 0 3 3; do', 'sleep "$pause"'])
      if (!script.includes(need)) fails.push(`판정 셸에 「${need}」 없음`);
    expect(fails).toEqual([]);
  });

  it('PR 조각(mobile-validation.yml)과 main 조각(deploy.yml)은 이름·조각 수·node 판·vitest 명령이 같고, PR 조각에는 판정 단계가 없다', () => {
    const fails: string[] = [];
    // 줄 머리(「- 」 단계 시작 — main 조각은 if 줄이 단계 머리)만 다르다
    const pick = (lines: string[], re: RegExp) => lines.filter((l) => re.test(l)).map((l) => l.trim().replace(/^- /, ''));
    // 442차: 판은 뿌리 .nvmrc 하나(node-version-file — tests/app/location442) — 두 조각이 같은 판 열쇠를 읽는지 그대로 견준다
    for (const re of [/^ {4}name: test \(/, /^ {8}shard: \[/, /^ {10}node-version(?:-file)?:/, /run: npx vitest run --shard=/, /^ {4}timeout-minutes:/, /^ {6}fail-fast:/]) {
      const a = pick(pr, re).join(' | ');
      const b = pick(job, re).join(' | ');
      if (!a || a !== b) fails.push(`${re.source}: PR 「${a}」 ↔ main 「${b}」`);
    }
    if (pr.some((l) => /proven/.test(l))) fails.push('PR 조각에 판정 단계가 들어감(PR은 늘 시험을 돈다)');
    expect(fails).toEqual([]);
  });

  it('가짜 gh로 판정 셸을 돌린다: 트리 같음·머리 조각 일곱 모두 통과면 proven=true·건너뜀 요약, 트리 다름·조각 실패·빠짐·PR 없음·읽기 실패면 시험이 돈다(끝 값 0)', () => {
    const fails: string[] = [];
    const ok = run({});
    if (ok.status !== 0 || !ok.output.includes('proven=true')) fails.push(`같은 트리·7/7: 끝 값 ${ok.status}·출력 「${ok.output}」 — ${ok.out}`);
    if (!ok.summary.includes(`Test shard skipped: pull request head ${HEAD} passed all 7 test shards on this tree`)) fails.push(`같은 트리·7/7: 작업 요약 「${ok.summary}」`);
    const want = [`api repos/owner/repo/commits/${SHA}/pulls --jq`, `api repos/owner/repo/git/commits/${SHA} --jq .tree.sha`, `api repos/owner/repo/git/commits/${HEAD} --jq .tree.sha`, `api repos/owner/repo/commits/${HEAD}/check-runs?per_page=100 --jq`];
    if (ok.args.length !== 4 || want.some((w, i) => !ok.args[i]?.startsWith(w))) fails.push(`gh 인자: ${JSON.stringify(ok.args)}`);
    if (ok.sleeps.length) fails.push(`같은 트리·7/7: 쉼 ${ok.sleeps.join(',')}(바람 없음 — 첫 물음에 찾음)`);
    // 432차: 병합 바로 뒤 PR 연결이 늦으면 3초 뒤 다시 물어 찾고 건너뛴다(판정 조건 그대로 — 트리·조각 일곱)
    const late = run({ late: true });
    if (late.status !== 0 || !late.output.includes('proven=true') || late.sleeps.join(',') !== '3') fails.push(`PR 연결 늦음: 끝 값 ${late.status}·출력 「${late.output}」·쉼 ${late.sleeps.join(',')}(바람 3) — ${late.out}`);
    if (late.args.filter((a) => a.includes('/pulls')).length !== 2 || late.args.length !== 5) fails.push(`PR 연결 늦음: gh 인자 ${JSON.stringify(late.args)}(PR 목록 두 번 + 트리 둘 + 검사)`);
    const cases: [string, Parameters<typeof run>[0], string][] = [
      ['트리 다름', { theirs: 'treeOTHER' }, 'differs from pull request head'],
      ['조각 하나 실패', { checks: '7 6' }, 'test shards (finished, passed): 7 6'],
      ['조각 하나 빠짐', { checks: '6 6' }, 'test shards (finished, passed): 6 6'],
      ['PR 없음', { pulls: '' }, 'no merged pull request for this commit'],
      ['읽기 실패', { rc: 1 }, 'no merged pull request for this commit'],
    ];
    for (const [label, o, why] of cases) {
      const r = run(o);
      if (r.status !== 0 || r.output.includes('proven=true')) fails.push(`${label}: 끝 값 ${r.status}·출력 「${r.output}」(proven이면 안 됨)`);
      if (!r.summary.includes(`Test shard runs: `) || !r.summary.includes(why)) fails.push(`${label}: 작업 요약 「${r.summary}」(바람 「${why}」)`);
      // PR을 못 찾으면 3초 뒤 두 번까지 다시 묻고(쉼 3,3 — 가짜 sleep), 찾은 뒤의 판정 갈래는 쉬지 않는다
      const pauses = o.pulls === '' || o.rc ? '3,3' : '';
      if (r.sleeps.join(',') !== pauses) fails.push(`${label}: 쉼 「${r.sleeps.join(',')}」(바람 「${pauses}」)`);
    }
    expect(fails).toEqual([]);
  });
});

/**
 * 단계 시간 흔들림(424차 — NC 302차 꼴): PR 실행 열 번에서 browser-check 확인 단계가 8~44초로 흔들렸다 — 느린 실행(r414)은 쪽을 열기 전 Chrome 찬 시작이
 * 약 32초(빠른 실행 1.4초). validate-mobile(CI 7차)과 같은 명령의 Chrome 데우기를 browser-check에도 두어(npm ci·빌드 앞, 뒤에서) 도구 기다림 단계가
 * warm.rc까지 기다린다 — 데우기 실패는 확인을 막지 않고, 확인 명령·쪽·덮는 일은 그대로. 시험 조각의 흔들림은 러너 CPU 세대(EPYC 7763 ↔ 9V45 — 1.7~1.8배)라 두었다
 */
describe('browser-check Chrome 데우기(424차)', () => {
  const lines = readFileSync(join(process.cwd(), '.github/workflows/mobile-validation.yml'), 'utf8').split('\n');
  const jobOf = (name: string) => {
    const start = lines.findIndex((l) => new RegExp(`^ {2}${name}:\\s*$`).test(l));
    const end = lines.findIndex((l, i) => i > start && /^ {2}[\w-]+:\s*$/.test(l));
    return lines.slice(start + 1, end < 0 ? undefined : end);
  };
  const stepsOf = (job: string[]) => job.join('\n').split(/\n(?= {6}- )/);
  const warmLine = (job: string[]) => job.find((l) => /^ {10}nohup sh -c '.*warm\.rc/.test(l))?.trim() ?? '';

  it('browser-check에 늘 도는 데우기 단계가 npm ci·빌드 앞에 있고 validate-mobile과 같은 명령, 도구 기다림은 warm.rc까지 기다리되 끝 값은 보지 않는다', () => {
    const fails: string[] = [];
    const bc = jobOf('browser-check');
    const steps = stepsOf(bc);
    const at = steps.findIndex((s) => /^ {6}- name: Start warming Chrome in the background\s*$/m.test(s));
    // 449차: npm ci는 감사·후원을 끈 꼴(tests/npmci449)
    const ci = steps.findIndex((s) => /^ {6}- run: npm ci --no-audit --no-fund\s*$/m.test(s));
    const build = steps.findIndex((s) => /^ {6}- run: npx vite build\s*$/m.test(s));
    if (at < 0) fails.push('browser-check에 「Start warming Chrome in the background」 단계 없음');
    else {
      if (!(at < ci && at < build)) fails.push(`데우기 단계 차례 ${at}(npm ci ${ci}·빌드 ${build}보다 앞이어야 — 겹쳐 돌게)`);
      if (/^ {8}if:/m.test(steps[at]!)) fails.push('데우기 단계에 if 조건(늘 돌아야)');
    }
    const warm = warmLine(bc);
    if (!warm) fails.push('browser-check 데우기 줄 없음');
    if (warm !== warmLine(jobOf('validate-mobile'))) fails.push(`데우기 명령이 validate-mobile과 다름: ${warm}`);
    for (const k of ['timeout 60', '--headless', '--user-data-dir="$RUNNER_TEMP/bg/warm-profile"', 'echo 0 > "$RUNNER_TEMP/bg/warm.rc"', '> "$RUNNER_TEMP/bg/warm.log" 2>&1 &'])
      if (!warm.includes(k)) fails.push(`데우기 줄에 「${k}」 없음`);
    // 확인과 같은 Chrome·같은 실행 인자(tools/mobile-browser.json — 시스템 Chrome)
    const cfg = JSON.parse(readFileSync(join(process.cwd(), 'tools/mobile-browser.json'), 'utf8')) as { browser: { launchOptions: { channel: string; args: string[] } } };
    if (cfg.browser.launchOptions.channel !== 'chrome' || !warm.includes('google-chrome-stable')) fails.push('확인 브라우저(channel chrome)와 데우는 Chrome이 다름');
    for (const a of cfg.browser.launchOptions.args) if (!warm.includes(a)) fails.push(`데우기 줄에 확인 실행 인자 ${a} 없음`);
    const wait = steps.find((s) => /^ {6}- name: Wait for browser check tools/m.test(s)) ?? '';
    if (!/until .*\[ -e "\$RUNNER_TEMP\/bg\/warm\.rc" \].*; do sleep 0\.5; done/.test(wait)) fails.push('도구 기다림이 warm.rc를 기다리지 않음');
    if (/cat "\$RUNNER_TEMP\/bg\/warm\.rc"/.test(wait)) fails.push('도구 기다림이 데우기 끝 값을 봄(실패해도 확인을 막지 않아야)');
    if (!wait.includes('"$RUNNER_TEMP/bg/warm.log"')) fails.push('도구 기다림이 데우기 기록 끝 줄을 보이지 않음');
    // 확인 단계는 그대로(새 세션으로 연다)
    const check = steps.find((s) => /^ {6}- name: Check the candidate build in a mobile browser\s*$/m.test(s)) ?? '';
    if (!check.includes('"$cli" -s="$session" open http://127.0.0.1:4321/ --config=tools/mobile-browser.json')) fails.push('확인 단계 여는 줄이 바뀜');
    expect(fails).toEqual([]);
  });
});

/**
 * 앱 번들 꾸러미 취약점 알림(426차 — NC 304차 꼴): 꾸러미 취약점·낡음 감사에서 알려진 취약점은 개발 도구(jsdom 22의 ws — high)뿐이고 앱 번들(dependencies)은 0이었다.
 * PR 휴대폰 검사의 browser-check(임계 경로 밖)가 `npm audit --omit=dev --audit-level=high`로 앱 번들만 보고, 높음 이상이 있으면 경고(::warning) 한 줄·작업 요약 한 줄을
 * 남긴다 — PR 검사를 실패로 만들지 않고(continue-on-error·읽기 실패도 0) lock을 바꾸지 않는다(audit fix·update 없음 — 판 올리기는 사람이 정함).
 * 단계 셸은 가짜 npm으로 돌린다 — 작업 요약 파일은 시험이 만든 임시 폴더 안(공용 규칙 26번)
 */
describe('앱 번들 꾸러미 취약점 알림(426차)', () => {
  const lines = readFileSync(join(process.cwd(), '.github/workflows/mobile-validation.yml'), 'utf8').split('\n');
  const jobStart = lines.findIndex((l) => /^ {2}browser-check:\s*$/.test(l));
  const jobEnd = lines.findIndex((l, i) => i > jobStart && /^ {2}[\w-]+:\s*$/.test(l));
  const job = lines.slice(jobStart + 1, jobEnd < 0 ? undefined : jobEnd);
  const at = job.findIndex((l) => /^ {6}- name: Note known vulnerabilities in app dependencies\s*$/.test(l));
  const stepEnd = job.findIndex((l, i) => i > at && /^ {6}- /.test(l));
  const step = at < 0 ? [] : job.slice(at, stepEnd < 0 ? undefined : stepEnd);
  const runAt = step.findIndex((l) => /^ {8}run: \|\s*$/.test(l));
  const script = step
    .slice(runAt + 1)
    .filter((l) => l.startsWith('          ') || !l.trim())
    .map((l) => l.slice(10))
    .join('\n');
  const dir = mkdtempSync(join(tmpdir(), 'audit-note-426-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  // 가짜 npm: 받은 인자를 적고 정해 둔 출력·종료 값
  writeFileSync(join(dir, 'npm'), '#!/bin/sh\nprintf \'%s \' "$@" >> "$FAKE_NPM_ARGS"\nprintf \'%s\\n\' "$FAKE_NPM_OUT"\nexit "${FAKE_NPM_RC:-0}"\n', { mode: 0o755 });
  let seq = 0;
  const run = (out: string, rc = 0) => {
    const summary = join(dir, `summary-${++seq}.md`);
    const args = join(dir, `args-${seq}.txt`);
    const r = shell(['-e', '-o', 'pipefail', '-c', script], {
      env: { PATH: `${dir}:${process.env.PATH ?? ''}`, GITHUB_STEP_SUMMARY: summary, FAKE_NPM_OUT: out, FAKE_NPM_RC: String(rc), FAKE_NPM_ARGS: args },
    });
    return { status: r.status, out: `${r.stdout}${r.stderr}`, summary: existsSync(summary) ? readFileSync(summary, 'utf8') : '', args: existsSync(args) ? readFileSync(args, 'utf8') : '' };
  };

  it('browser-check에 늘 도는 알림 단계(continue-on-error·if 없음)가 npm ci 뒤·빌드 앞에 있고 앱 번들만 높음 이상으로 본다 — lock을 바꾸는 audit fix·update는 워크플로에 없다', () => {
    const fails: string[] = [];
    if (at < 0) fails.push('browser-check에 「Note known vulnerabilities in app dependencies」 단계 없음');
    const ci = job.findIndex((l) => /^ {6}- run: npm ci --no-audit --no-fund\s*$/.test(l));
    const build = job.findIndex((l) => /^ {6}- run: npx vite build\s*$/.test(l));
    if (!(ci >= 0 && ci < at && at < build)) fails.push(`알림 단계 자리 ${at}(npm ci ${ci} 뒤·빌드 ${build} 앞이어야)`);
    if (!step.some((l) => /^ {8}continue-on-error: true\s*$/.test(l))) fails.push('continue-on-error: true 없음');
    if (step.some((l) => /^ {8}if:/.test(l))) fails.push('if 조건이 붙음(늘 돌아야)');
    for (const need of ['npm audit --omit=dev --audit-level=high', '::warning title=Known vulnerabilities in app dependencies::', '>> "$GITHUB_STEP_SUMMARY"'])
      if (!script.includes(need)) fails.push(`단계 셸에 「${need}」 없음`);
    for (const f of readdirSync(join(process.cwd(), '.github/workflows')).filter((n) => /\.ya?ml$/.test(n)))
      if (/npm audit fix|npm update/.test(readFileSync(join(process.cwd(), '.github/workflows', f), 'utf8'))) fails.push(`${f}에 lock을 바꾸는 npm audit fix·npm update`);
    expect(fails).toEqual([]);
  });

  it('가짜 npm으로 단계 셸을 돌린다: 취약점 0이면 조용히, 높음 이상이면 경고·요약(끝 값 0), npm audit을 읽지 못하면 까닭 한 줄만(끝 값 0)', () => {
    const fails: string[] = [];
    const clean = run('found 0 vulnerabilities');
    if (clean.status !== 0 || clean.out.includes('::warning') || clean.summary) fails.push(`취약점 0: 끝 값 ${clean.status}·경고 ${clean.out.includes('::warning')}·요약 「${clean.summary}」`);
    if (clean.args.trim() !== 'audit --omit=dev --audit-level=high') fails.push(`npm 인자: ${clean.args}`);
    const report = ['# npm audit report', '', 'pdfjs-dist  <=6.3.289', 'Severity: high', 'An advisory - https://github.com/advisories/GHSA-0000-0000-0000', '', '1 high severity vulnerability', '', 'To address all issues, run:', '  npm audit fix'].join('\n');
    const high = run(report, 1);
    if (high.status !== 0) fails.push(`높음 하나: 끝 값 ${high.status} — ${high.out}`);
    if (!high.out.includes('::warning title=Known vulnerabilities in app dependencies::npm audit --omit=dev: 1 high severity vulnerability')) fails.push(`높음 하나: 경고 줄 없음 — ${high.out}`);
    if (!high.summary.includes('**Known vulnerabilities in app dependencies:** npm audit --omit=dev: 1 high severity vulnerability')) fails.push(`높음 하나: 작업 요약 줄 없음 — ${high.summary}`);
    const many = run(['# npm audit report', '', '3 vulnerabilities (1 moderate, 2 critical)'].join('\n'), 1);
    if (many.status !== 0 || !many.out.includes('npm audit --omit=dev: 3 vulnerabilities (1 moderate, 2 critical)')) fails.push(`여럿: 끝 값 ${many.status} — ${many.out}`);
    const broken = run('npm error audit endpoint returned an error', 1);
    if (broken.status !== 0 || broken.out.includes('::warning') || broken.summary) fails.push(`읽기 실패: 끝 값 ${broken.status}·경고 ${broken.out.includes('::warning')}·요약 「${broken.summary}」`);
    if (!broken.out.includes('could not read npm audit (exit 1)')) fails.push(`읽기 실패: 까닭 줄 없음 — ${broken.out}`);
    expect(fails).toEqual([]);
  });
});
