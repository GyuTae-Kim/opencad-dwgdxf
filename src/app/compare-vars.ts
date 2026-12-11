/**
 * 도면 비교 시스템 변수(COMPARECOLOR1 …) — 저장 자리는 AutoCAD 도움말 그대로(641차):
 * - 「Saved in: Registry」 여섯(COMPARECOLOR1·COMPARECOLOR2·COMPARECOLORCOMMON·COMPAREPROPS·XCOMPAREENABLE·XCOMPARECOLORMODE)은
 *   이 브라우저의 localStorage(모든 도면이 함께).
 * - 「Saved in: Drawing」 열(COMPAREFRONT·COMPAREHATCH·COMPARETEXT·COMPARETOLERANCE·COMPARERCSHAPE·COMPARERCMARGIN·COMPARESHOW1·
 *   COMPARESHOW2·COMPARESHOWCOMMON·COMPARESHOWRC)은 그 도면의 변수(`docvars.ts` — 도면 변수 사전, 저장하면 파일에 남음).
 *   641차: 전에는 모두 이 브라우저 설정이라 도면 A에서 바꾼 값이 도면 B의 비교에 쓰이고 파일에는 남지 않았다.
 * 변수 이름이 곧 명령이다(투명 명령 — 레지스트리 변수는 도면이 없어도 된다): `COMPARETEXT에 대한 새 값 입력 <1>:`.
 * 도면을 주지 않으면 활성 도면(AutoCAD getvar·setvar처럼 — 앱이 변수 명령을 등록할 때 잇는다).
 */
import type { App, CommandContext } from './app';
import type { CadDocument } from '../core/model';
import type { DocState } from './docstate';
import { COMPARE_VARS, type CompareSettings, type CompareVar, XCOMPARE_VARS, compareVar, normalizeStored, parseInput, settingsFrom } from '../edit/compare/settings';
import { docVar, setDocVar } from './docvars';
import { prefGet, prefSet } from './prefstore';

const PREFIX = 'opencad.compare.';

/** 도면에 저장하는 변수(AutoCAD 도움말 「Saved in: Drawing」 — 641차 셈) */
const DRAWING_VARS: ReadonlySet<string> = new Set([
  'COMPAREFRONT',
  'COMPAREHATCH',
  'COMPARETEXT',
  'COMPARETOLERANCE',
  'COMPARERCSHAPE',
  'COMPARERCMARGIN',
  'COMPARESHOW1',
  'COMPARESHOW2',
  'COMPARESHOWCOMMON',
  'COMPARESHOWRC',
]);

interface Listener {
  /** gen0 = 그 도면 변수를 바꾸기 전의 그 도면 `gen`(그 도면을 보는 듣기에만 — 701차: 설정 확정을 도면 바뀜과 가르기) */
  f: (names: string[], gen0?: number) => void;
  /** 그 도면을 보는 듣기(다른 도면의 도면 변수 바뀜은 받지 않음) */
  st?: { readonly doc: CadDocument };
}
const listeners = new Set<Listener>();

/** 도면을 주지 않을 때 쓰는 도면(활성 도면) */
let activeOf: () => DocState | null = () => null;

/**
 * 저장한 글. 레지스트리 변수는 이 브라우저(저장소를 못 쓰거나 가득 차면 이 창만 — 공용 보관 값. 369차: 전에는 저장소를 먼저 읽어,
 * 가득 찬 저장소에 옛 값이 있으면 이 창에서 바꾼 값을 옛 값이 가렸다), 도면 변수는 그 도면(도면이 없으면 없음 — 처음 값)
 */
function readRaw(name: string, doc: CadDocument | null): string | null {
  if (!DRAWING_VARS.has(name)) return prefGet(PREFIX + name);
  return (doc && docVar(doc, name)) ?? null;
}

/** 변수 값(범위를 벗어난 저장값은 가장 가까운 허용 값). 도면 변수는 그 도면(주지 않으면 활성 도면)의 값 */
export function getCompareVar(name: string, doc: CadDocument | null = activeOf()?.doc ?? null): string | number {
  const v = compareVar(name);
  if (!v) throw new Error(`알 수 없는 변수 ${name}`);
  return normalizeStored(v, readRaw(v.name, doc));
}

/**
 * 값을 저장하고 알린다(검사는 부르는 쪽이 한다). 도면 변수는 그 도면(주지 않으면 활성 도면)에 명령 취소 한 단계로 —
 * 같은 값이면 확정하지 않고, 도면이 없으면 바꾸지 않는다
 */
export function setCompareVars(values: Record<string, string | number>, st: DocState | null = activeOf()): void {
  const doc = st?.doc ?? null;
  const gen0 = st?.gen;
  const changed: string[] = [];
  for (const [k, val] of Object.entries(values)) {
    const v = compareVar(k);
    if (!v) continue;
    const before = getCompareVar(v.name, doc);
    if (!DRAWING_VARS.has(v.name)) prefSet(PREFIX + v.name, String(val));
    else if (st && String(before) !== String(normalizeStored(v, String(val)))) setDocVar(st, v.name, String(val));
    if (String(before) !== String(getCompareVar(v.name, doc))) changed.push(v.name);
  }
  if (!changed.length) return;
  const shared = changed.filter((n) => !DRAWING_VARS.has(n));
  for (const l of listeners) {
    const names = !l.st || l.st.doc === doc ? changed : shared;
    if (names.length) l.f(names, l.st && l.st.doc === doc ? gen0 : undefined);
  }
}

/** 비교 설정(도면 변수는 그 도면 — 주지 않으면 활성 도면) */
export function compareSettings(doc: CadDocument | null = activeOf()?.doc ?? null): CompareSettings {
  return settingsFrom((name) => getCompareVar(name, doc));
}

/** 변수가 바뀌면(설정 창·명령) 부른다 — `st`를 주면 그 도면의 도면 변수 바뀜만(레지스트리 변수는 늘). 돌려준 함수로 끊는다 */
export function onCompareVarsChange(f: (names: string[], gen0?: number) => void, st?: { readonly doc: CadDocument }): () => void {
  const l: Listener = { f, st };
  listeners.add(l);
  return () => listeners.delete(l);
}

/** 변수 값을 묻고 저장한다(-COMPARE 설정에서도 쓴다) */
export async function askCompareVar(ctx: CommandContext, name: string, arg?: string): Promise<void> {
  const v = compareVar(name);
  if (v) await askVar(ctx, v, arg);
}

async function askVar(ctx: CommandContext, v: CompareVar, arg?: string): Promise<void> {
  const cur = getCompareVar(v.name);
  let text = arg?.trim();
  for (;;) {
    if (text === undefined) {
      const r = await ctx.getPoint(`${v.name}에 대한 새 값 입력 <${cur}>:`, { allowText: true, preferNumber: true });
      if ('enter' in r) return;
      if ('keyword' in r) return;
      if ('point' in r) {
        // "255,0,0"은 점으로 읽힌다: 트루컬러는 RGB: 를 붙여야 한다
        ctx.print('색상 번호(1–255)나 RGB:r,g,b 또는 #rrggbb를 입력하십시오.', 'err');
        continue;
      }
      text = r.text;
    }
    if (text === '' || text === undefined) return;
    const p = parseInput(v, text);
    if ('error' in p) {
      ctx.print(p.error, 'err');
      if (arg !== undefined) return;
      text = undefined;
      continue;
    }
    setCompareVars({ [v.name]: p.value });
    return;
  }
}

/** 변수 명령 등록(도면 변수는 열린 도면의 것 — 639차 FIELDEVAL 꼴로 도면이 있어야 함) */
export function registerCompareVarCommands(app: App): void {
  activeOf = () => app.active ?? null;
  for (const v of [...COMPARE_VARS, ...XCOMPARE_VARS]) {
    app.register({
      name: v.name,
      title: `${v.name.startsWith('X') ? '외부 참조 비교' : '도면 비교'}: ${v.title}`,
      transparent: true,
      noDoc: !DRAWING_VARS.has(v.name),
      run: (ctx, arg) => askVar(ctx, v, arg),
    });
  }
}
