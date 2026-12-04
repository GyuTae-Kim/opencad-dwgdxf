/**
 * 444차(CI: 워크플로 셸 문법 미리 검사 — NC 322·STEP 333·SKP 336차와 같은 주제): 워크플로 `run:` 블록 전체를 `bash -n`(그 단계 셸이 sh면 `sh -n`)으로
 * 문법만 본다. 319·421·441·443차가 단계 셸(gh·jq·case·while read·here-string)을 늘렸는데, 따옴표·case·here-string 짝이 어긋나면 그 단계가 도는
 * 실행에서야 드러났다 — 취소·main 배포 실패 때만 도는 갈래(if: cancelled()·cancelled 결론)는 PR 검사에서 한 번도 돌지 않는다.
 * - 뽑개(yaml 꾸러미 없이 줄 단위): `run: |`(`|-`·`|+`) 덩이는 키보다 깊이 들인 줄(빈 줄 포함)을 첫 줄 들여쓰기만큼 떼고, 한 줄 `run: 글`은 그 글.
 *   다른 키의 덩이 글(`path: |` 등)은 건너뛴다. 작업·단계 이름과 줄을 붙인다. 모르는 꼴(`run: >`·따옴표로 감싼 한 줄·여러 줄 평문·`defaults:`·
 *   bash·sh 밖 `shell:`)은 어김으로 알린다. 뽑은 블록 수 = 파일의 `run:` 키 줄 수(눈멂 막기 — 스크립트 안 글 「this run: …」은 줄 머리가 아니라 키가 아님).
 * - `${{ … }}`는 자리 낱말로 바꾼 뒤 검사한다(식 값은 실행 때 들어감). 러너 기본 셸은 bash(`bash --noprofile --norc -eo pipefail {0}`).
 * - 로컬 macOS bash 3.2와 러너 bash 5의 차이: bash 4+ 전용 꼴(BASH4)이 든 블록은 KNOWN_BASH4 표(까닭과 함께 — 지금 0)에 있어야 셈 밖, 표 밖이면 실패.
 * - 워크플로가 sh로 부르는 저장소 셸 파일(.github/*.sh)도 `sh -n`.
 * 어긴 블록 전체(파일·작업·단계·줄·셸 오류·스크립트)를 메시지로 낸다. 자식 셸에는 스크립트를 표준 입력으로만 주고 GITHUB_* 출력 대상을 주지 않는다(공용 규칙 26번).
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const WF = join(ROOT, '.github/workflows');

type Shell = 'bash' | 'sh';
interface Block {
  file: string;
  job: string;
  step: string;
  /** run: 키 줄(1부터) */
  line: number;
  shell: Shell;
  script: string;
}

/** run: 키 줄(줄 머리 — 들여쓰기·목록 표지 뒤) */
const RUN_KEY = /^(\s*)(-\s+)?run:(.*)$/;
/** 덩이 글 키(`key: |`·`key: >` — 뒤 꾸밈 ±·주석) */
const BLOCK_KEY = /^(\s*)(-\s+)?([\w.-]+):\s*([|>])[-+]?\s*(#.*)?$/;
const indentOf = (l: string) => l.length - l.trimStart().length;
const blank = (l: string) => l.trim() === '' || l.trimStart().startsWith('#');

/** 키 줄 i 뒤의 덩이 글 줄들(키 들여쓰기보다 깊은 줄 — 빈 줄 포함). 끝 다음 줄 번호와 글 */
function blockBody(lines: string[], i: number, keyIndent: number): { next: number; body: string } {
  let j = i + 1;
  const got: string[] = [];
  while (j < lines.length && (lines[j]!.trim() === '' || indentOf(lines[j]!) > keyIndent)) got.push(lines[j++]!);
  while (got.length && got.at(-1)!.trim() === '') got.pop();
  const first = got.find((l) => l.trim() !== '');
  const cut = first ? indentOf(first) : 0;
  return { next: j, body: got.map((l) => l.slice(Math.min(cut, indentOf(l)))).join('\n') };
}

/** 워크플로 글 하나에서 run 블록과 모르는 꼴을 뽑는다 */
function extract(file: string, text: string): { blocks: Block[]; odd: string[] } {
  const lines = text.split('\n');
  const blocks: (Block & { stepId: number })[] = [];
  const odd: string[] = [];
  const shells = new Map<number, string>();
  let job = '';
  let inJobs = false;
  let stepsIndent = -1;
  let stepId = 0;
  let stepIndent = -1;
  let step = '';
  for (let i = 0; i < lines.length; ) {
    const l = lines[i]!;
    if (blank(l)) {
      i++;
      continue;
    }
    const ind = indentOf(l);
    if (/^jobs:\s*$/.test(l)) inJobs = true;
    if (/^\s*(-\s+)?defaults:/.test(l)) odd.push(`${file}:${i + 1} defaults: — 뽑개가 모르는 꼴(기본 셸·작업 폴더가 바뀔 수 있다)`);
    if (inJobs && ind === 2) {
      job = /^ {2}([\w-]+):/.exec(l)?.[1] ?? job;
      stepsIndent = -1;
    }
    if (stepsIndent >= 0 && ind <= stepsIndent) stepsIndent = -1;
    if (/^\s+steps:\s*$/.test(l)) stepsIndent = ind;
    else if (stepsIndent >= 0 && ind === stepsIndent + 2 && /^\s*-\s/.test(l)) {
      stepId++;
      stepIndent = ind;
      step = /^\s*-\s+name:\s*(.+?)\s*$/.exec(l)?.[1] ?? `(이름 없음 — ${l.trim().slice(2, 40)})`;
    } else if (stepIndent >= 0 && ind === stepIndent + 2) {
      const nm = /^\s+name:\s*(.+?)\s*$/.exec(l);
      if (nm) step = nm[1]!;
      const sh = /^\s+shell:\s*(.+?)\s*$/.exec(l);
      if (sh) shells.set(stepId, sh[1]!);
    }
    const run = RUN_KEY.exec(l);
    const bk = BLOCK_KEY.exec(l);
    if (run) {
      const keyIndent = run[1]!.length + (run[2]?.length ?? 0);
      const rest = run[3]!.trim();
      const at = `${file}:${i + 1} ${job} · ${step}`;
      if (/^[|][-+]?\s*(#.*)?$/.test(rest)) {
        const { next, body } = blockBody(lines, i, keyIndent);
        blocks.push({ file, job, step, line: i + 1, shell: 'bash', script: `${body}\n`, stepId });
        i = next;
        continue;
      }
      if (rest.startsWith('>')) odd.push(`${at}: run: > (접는 덩이) — 뽑개가 모르는 꼴`);
      else if (/^['"]/.test(rest)) odd.push(`${at}: 따옴표로 감싼 한 줄 run — 뽑개가 모르는 꼴`);
      else if (rest === '') odd.push(`${at}: 빈 run(다음 줄 평문) — 뽑개가 모르는 꼴`);
      else {
        const nextLine = lines.slice(i + 1).find((x) => !blank(x));
        if (nextLine !== undefined && indentOf(nextLine) > keyIndent && !/^\s*[\w-]+:(\s|$)/.test(nextLine)) odd.push(`${at}: 여러 줄 평문 run — 뽑개가 모르는 꼴`);
        else blocks.push({ file, job, step, line: i + 1, shell: 'bash', script: `${rest}\n`, stepId });
      }
      i++;
      continue;
    }
    if (bk) {
      // 다른 키의 덩이 글(path: | 등)은 건너뛴다 — 그 안 글을 키로 읽지 않게
      i = blockBody(lines, i, bk[1]!.length + (bk[2]?.length ?? 0)).next;
      continue;
    }
    i++;
  }
  const out: Block[] = [];
  for (const b of blocks) {
    const s = shells.get(b.stepId);
    if (s !== undefined && !/^(bash|sh)(\s|$)/.test(s)) odd.push(`${b.file}:${b.line} ${b.job} · ${b.step}: shell: ${s} — 뽑개가 모르는 셸`);
    out.push({ file: b.file, job: b.job, step: b.step, line: b.line, script: b.script, shell: s?.startsWith('sh') ? 'sh' : 'bash' });
  }
  return { blocks: out, odd };
}

/** `${{ … }}` → 자리 낱말(식 값은 실행 때 들어간다 — 따옴표 안·낱말 안 어디에 있어도 문법을 바꾸지 않는 글자) */
const unexpr = (s: string) => s.replace(/\$\{\{[\s\S]*?\}\}/g, 'GHA_EXPR');

/** 문법만 본다(실행하지 않음). 스크립트는 표준 입력으로 */
function syntax(shell: Shell, script: string): { ok: boolean; err: string } {
  const r = spawnSync(shell, ['-n'], { input: script, encoding: 'utf8', timeout: 10_000 });
  if (r.error) return { ok: false, err: `${shell}을(를) 띄우지 못함: ${r.error.message}` };
  return { ok: r.status === 0, err: `${r.stderr ?? ''}`.trim() || `끝 값 ${r.status}` };
}

/** bash 4+ 전용 꼴(로컬 macOS bash 3.2가 문법 오류로 읽어 러너 bash 5와 갈린다) */
const BASH4: [RegExp, string][] = [
  [/declare\s+-[a-zA-Z]*A/, 'declare -A(연관 배열)'],
  [/\$\{[^}]*(?:,,|\^\^)[^}]*\}/, '${x,,}·${x^^}(대소문자 바꿈)'],
  [/(?:^|[\s;&|(])(?:mapfile|readarray)\s/, 'mapfile·readarray'],
  [/\|&/, '|&(표준 오류까지 관)'],
  [/(?:^|[\s;&|(])coproc\s/, 'coproc'],
  [/&>>/, '&>>(둘 다 덧붙이기)'],
  [/;;&|;&/, ';;&·;&(case 이어 가기)'],
  [/(?:^|[\s;&|(])wait\s+-n(?:\s|$)/, 'wait -n'],
];
/** bash 4+ 꼴이 든 블록(파일:줄 → 까닭) — 셈 밖. 지금 0 */
const KNOWN_BASH4: Record<string, string> = {};

const FILES = readdirSync(WF).filter((n) => /\.ya?ml$/.test(n)).sort();
const PARSED = FILES.map((f) => {
  const text = readFileSync(join(WF, f), 'utf8');
  return { f, text, ...extract(f, text) };
});
const ALL = PARSED.flatMap((p) => p.blocks);

describe('444차 워크플로 셸 문법 미리 검사(bash -n)', () => {
  it('검사 자체가 돈다 — 맞는 글은 통과, 짝이 어긋난 글(if·case·따옴표·here-string 둘레)은 실패로 잡는다', () => {
    expect(syntax('bash', 'if true; then echo ok; fi\n').ok).toBe(true);
    expect(syntax('sh', 'case x in x) echo ok ;; esac\n').ok).toBe(true);
    for (const bad of ['if true; then echo ok\n', 'case "$x" in a) echo ;;\n', 'echo "unterminated\n', 'read -r a <<< "$x" || {\n'])
      expect(syntax('bash', bad).ok, bad).toBe(false);
    expect(syntax('sh', 'for n in 1 2; do echo $n\n').ok).toBe(false);
  });

  it('뽑개가 모든 run: 키를 블록으로 뽑고(키 줄 수와 같음) 모르는 꼴이 없다', () => {
    const fails: string[] = [];
    for (const p of PARSED) {
      const keys = p.text.split('\n').filter((l) => RUN_KEY.test(l)).length;
      if (p.blocks.length !== keys) fails.push(`${p.f}: 뽑은 블록 ${p.blocks.length} ≠ run: 키 줄 ${keys}`);
      fails.push(...p.odd);
    }
    expect(FILES.length, '워크플로 파일').toBeGreaterThanOrEqual(3);
    expect(ALL.length, '뽑은 run 블록(눈멀지 않음)').toBeGreaterThan(40);
    expect(fails).toEqual([]);
  });

  it('모든 run 블록이 그 셸의 -n(문법만)을 통과한다 — ${{ }}는 자리 낱말로, bash 4+ 꼴은 표에 있을 때만 셈 밖', () => {
    const fails: string[] = [];
    const bash4: string[] = [];
    for (const b of ALL) {
      const at = `${b.file}:${b.line}`;
      const script = unexpr(b.script);
      const hit = BASH4.filter(([re]) => re.test(script)).map(([, why]) => why);
      if (hit.length) {
        bash4.push(at);
        if (!(at in KNOWN_BASH4)) fails.push(`${at} ${b.job} · ${b.step}: bash 4+ 전용 꼴(${hit.join('·')}) — 로컬 bash 3.2와 러너가 갈린다(KNOWN_BASH4에 까닭과 함께 두거나 bash 3.2에도 있는 꼴로)`);
        continue;
      }
      const r = syntax(b.shell, script);
      if (!r.ok) fails.push(`${at} ${b.job} · ${b.step} (${b.shell} -n): ${r.err}\n--- 블록 ---\n${b.script}`);
    }
    for (const k of Object.keys(KNOWN_BASH4)) if (!bash4.includes(k)) fails.push(`KNOWN_BASH4의 ${k}에 이제 bash 4+ 꼴이 없음 — 표가 낡음`);
    expect(fails).toEqual([]);
  });

  it('워크플로가 sh로 부르는 저장소 셸 파일(.github/*.sh)도 sh -n을 통과한다', () => {
    const files = readdirSync(join(ROOT, '.github')).filter((n) => n.endsWith('.sh'));
    expect(files.length, '.github 셸 파일').toBeGreaterThanOrEqual(1);
    const called = ALL.filter((b) => files.some((f) => b.script.includes(`.github/${f}`)));
    expect(called.length, '워크플로가 그 파일을 부른다(시험 전제)').toBeGreaterThan(0);
    const fails: string[] = [];
    for (const f of files) {
      const r = syntax('sh', readFileSync(join(ROOT, '.github', f), 'utf8'));
      if (!r.ok) fails.push(`.github/${f} (sh -n): ${r.err}`);
    }
    expect(fails).toEqual([]);
  });
});
