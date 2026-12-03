/**
 * 400차: 워크플로가 Node 20을 대상으로 하는 액션 판을 다시 들이지 않게(GitHub이 Node 20을 걷어 Node 24로 억지로 돌리며 경고 — actions/cache·upload-artifact v4).
 * 액션마다 Node 24로 도는 가장 낮은 큰 판(각 액션 action.yml의 runs.using: node24 — 400차 확인)보다 낮거나 표에 없는 액션이면 실패.
 * 새 액션을 쓰면 그 판의 runs.using을 확인하고 표에 더한다.
 * 418차: 모든 작업에 작업 단위 timeout-minutes가 있다(아래 JOB_TIMEOUT 표 — GitHub 기본 360분이면 걸린 작업이 PR 검사·배포를 여섯 시간 노란 채로 두고 러너를 붙잡는다).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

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
