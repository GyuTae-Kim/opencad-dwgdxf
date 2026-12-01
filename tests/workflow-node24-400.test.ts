/**
 * 400차: 워크플로가 Node 20을 대상으로 하는 액션 판을 다시 들이지 않게(GitHub이 Node 20을 걷어 Node 24로 억지로 돌리며 경고 — actions/cache·upload-artifact v4).
 * 액션마다 Node 24로 도는 가장 낮은 큰 판(각 액션 action.yml의 runs.using: node24 — 400차 확인)보다 낮거나 표에 없는 액션이면 실패.
 * 새 액션을 쓰면 그 판의 runs.using을 확인하고 표에 더한다.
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
