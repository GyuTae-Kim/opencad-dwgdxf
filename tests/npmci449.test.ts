/**
 * 449차 (B) CI: 로그 잡음·`npm ci` 곁일(NC 327·SKP 341·STEP 338차와 같은 주제 — NC tests/npmci327 꼴). 표는 docs/CHANGELOG.md 449차 절.
 * 워크플로의 `npm ci`가 모두 깃발 없이 돌아 매번 레지스트리에 감사 요청 한 번을 보내고 감사·후원 글 10줄(감사 4·후원 2·빈 4)을 남겼다
 * (PR 한 번 10번·main 배포 2번 — #504 실행 47253121776·47253121749·47253412878). 앱 번들 취약점은 browser-check의
 * 「Note known vulnerabilities in app dependencies」(426차 — `npm audit --omit=dev`)가 따로 보므로 `npm ci`의 감사는 겹친다.
 *  가) 모든 `npm ci` 자리(조건부 꼴 포함·주석 줄 밖 — seo-check 1·deploy 3·mobile-validation 5)가 감사·후원을 끈 꼴이다
 *  나) 앱 번들 취약점을 따로 보는 단계가 남아 있고, 경고를 덮는 꼴·감사를 끄는 env 꼴은 없다
 *  다) 이름 없는 `npm ci` 단계의 작업 목록 이름이 바뀌어도 가르기 작업(448차 triage)의 준비 단계 판정(앞부분 맞춤)이 그 이름을 setup으로 본다
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = join(process.cwd(), '.github/workflows');
const files = readdirSync(DIR).filter((n) => /\.ya?ml$/.test(n)).sort();
const text = (f: string) => readFileSync(join(DIR, f), 'utf8');
/** 명령으로 부르는 `npm ci`(주석 줄 밖 — 단계 키 `run:` 한 줄·조건부 `then npm ci;` 꼴). 「Run npm ci)」처럼 글 속 이름은 셈 밖 */
const CALL = /(^|[\s;:])npm ci(\s|;|$)/;
const FLAGGED = 'npm ci --no-audit --no-fund';
/** 파일마다 `npm ci` 자리 수(449차 표) */
const SITES: Record<string, number> = { 'deploy.yml': 3, 'mobile-validation.yml': 5, 'seo-check.yml': 1 };

describe('449차 (B) npm ci 감사·후원 끄기', () => {
  it('가) 모든 npm ci 자리(조건부 포함·주석 밖 9)가 --no-audit --no-fund', () => {
    const fails: string[] = [];
    let all = 0;
    for (const f of files) {
      const sites = text(f)
        .split('\n')
        .filter((l) => !/^\s*#/.test(l) && CALL.test(l));
      all += sites.length;
      if (sites.length !== (SITES[f] ?? 0)) fails.push(`${f}: npm ci 자리 ${sites.length}(표 ${SITES[f] ?? 0}) — 새 자리면 표와 깃발을 함께`);
      for (const l of sites) if (!l.includes(FLAGGED)) fails.push(`${f}: 깃발 없는 npm ci — ${l.trim()}`);
    }
    if (all !== 9) fails.push(`npm ci 자리 합 ${all}(바람 9)`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('나) 앱 번들 취약점 단계는 그대로(npm audit --omit=dev), 경고를 덮는 꼴·감사를 끄는 env 꼴은 없다', () => {
    const fails: string[] = [];
    const mv = text('mobile-validation.yml');
    if (!/^ {6}- name: Note known vulnerabilities in app dependencies\s*$/m.test(mv)) fails.push('browser-check 취약점 알림 단계 없음');
    if (!mv.includes('npm audit --omit=dev --audit-level=high')) fails.push('앱 번들 감사 명령 없음');
    for (const f of files) {
      const t = text(f);
      if (/--no-deprecation/.test(t)) fails.push(`${f}: Node 낡음 경고를 덮는 꼴`);
      if (/NPM_CONFIG_(AUDIT|FUND)/i.test(t)) fails.push(`${f}: env로 감사·후원 끄기(npm audit 단계와 맞물림 불분명 — 깃발 꼴만)`);
      if (/--loglevel[= ](error|silent)/.test(t)) fails.push(`${f}: npm 경고 수준 낮춤(로그를 줄이려 경고를 감추지 않는다)`);
    }
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('다) test 조각의 npm ci 단계 이름(작업 목록 꼴 「Run npm ci --no-audit --no-fund」)을 triage 준비 단계 판정이 setup으로 본다', () => {
    const lines = text('mobile-validation.yml').split('\n');
    const at = lines.findIndex((l) => /^ {2}test:\s*$/.test(l));
    const end = lines.findIndex((l, i) => i > at && /^ {2}[\w-]+:\s*$/.test(l));
    const step = lines
      .slice(at + 1, end)
      .map((l) => /^ {6}- run: (npm ci.*?)\s*$/.exec(l)?.[1])
      .find(Boolean);
    expect(step, 'test 작업의 npm ci 단계').toBe(FLAGGED);
    const setup = /test\("(\^\([^)]*\))"\)\) then "setup"/.exec(text('mobile-validation.yml'))?.[1];
    expect(setup, 'triage 준비 단계 정규식').toBeTruthy();
    expect(new RegExp(setup!).test(`Run ${step}`), `「Run ${step}」 → setup`).toBe(true);
  });
});
