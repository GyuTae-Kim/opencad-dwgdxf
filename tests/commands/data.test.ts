// @vitest-environment jsdom
/**
 * AutoCAD 명령어 사전(autocad-commands/)의 자료. 진짜 시작 길(src/editor.ts startEditor — 셸·앱·모든 명령, 가짜 화면·글꼴·엔진)을 한 번 띄워
 *  가) 자료 = 등록된 명령: App.commands(이름·제목)와 기본 별칭 표(App.aliasEntries — ALIASEDIT의 「기본」, acad.pgp 자리)를
 *      tests/commands/catalog.ts 규칙으로 지은 것이 커밋한 site/commands/commands.json·try.json과 같다 — `npm run update:commands`
 *      (이 파일만 --mode update-commands로 — 자료 파일 둘을 다시 쓴다)에서만 엄격히 견준다.
 *      평소 실행(npm test·CI)에서는 자료가 등록 목록보다 늦어도(새 명령·바뀐 제목·사라진 명령) 실패하지 않는다: DWG 차수 PR이 명령을
 *      더하거나 고칠 때마다 사전 자료 때문에 그 PR이 막히지 않게(사전은 가끔 다시 뽑는다). 사라진 명령은 써 보기 주소가 시작하지 않는다(trycmd)
 *  나) 분류: 등록된 명령은 모두 한 갈래에 들거나 까닭 있는 숨김이다(update 모드에서만 — 평소엔 표 안의 겹침만 본다)
 *  나) 분류: 등록된 명령은 모두 한 갈래에 들거나 까닭 있는 숨김이고, 표에만 있는 이름이 없다(「기타」 없음)
 *  다) 써 보기 목록: 금지 갈래·위험한 이름·뺀 명령이 없다(시작했을 때 바깥을 건드리지 않는지는 tests/commands/trycmd.test.ts)
 *  라) 자주 쓰는 단축키 30은 앱 기본 별칭이고 그 명령은 써 보기 가능하다
 * 시험 끝에 가짜 전역·spy를 되돌린다(시계는 setupFiles가 비운다).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { startEditor } from '../../src/editor';
import { createFakeIndexedDB } from '../app/fake-idb';
import { settle } from '../polish/real-app';
import { CATEGORIES, type CommandData, GROUPS, HIDDEN, NOTES, NO_TRY, TOP, TRY_GROUPS, buildCommandData, groupOf, registeredCommands, serializeCommandData, tryNames } from './catalog';

vi.mock('../../src/render/webgl', async (orig) => ({
  ...(await orig<object>()),
  GLRenderer: class {
    constructor() {
      const noop: object = new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => noop) });
      return noop;
    }
  },
}));
vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  class OpenView extends FakeView {
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  // 명령 등록만 본다 — 문서를 열지 않는다(저장 길이 감싸는 save는 있어야 한다 — refedit installSaveGuard)
  class QuietEngine extends FakeEngine {
    async save(): Promise<never> {
      throw new Error('save');
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...(await orig<object>()), EngineClient: QuietEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const committed = (): CommandData => JSON.parse(read('site/commands/commands.json'));
const names = (d: CommandData) => d.categories.flatMap((c) => c.commands.map((x) => x.name));

let app: App;

beforeAll(async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }),
  );
  vi.stubGlobal('indexedDB', createFakeIndexedDB().indexedDB);
  vi.stubGlobal('ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null);
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  // 사용자 별칭 되살리기(registerAliasEdit)는 다음 차례 — 이 시험 저장소에는 없다
  await settle();
});

afterAll(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** 자료를 다시 뽑는 실행(npm run update:commands)인가 — 이때만 등록 목록과 엄격히 견준다 */
const UPDATE = import.meta.env.MODE === 'update-commands';

describe('가) 자료 = 등록된 명령', () => {
  it.runIf(UPDATE)('site/commands/commands.json·try.json은 등록된 명령·기본 별칭을 분류 규칙으로 지은 것과 같다(npm run update:commands에서만)', () => {
    const data = buildCommandData(registeredCommands(app));
    const text = { commands: serializeCommandData(data), try: `${JSON.stringify(tryNames(data))}\n` };
    // npm run update:commands(vitest --mode update-commands)만 자료 파일을 다시 쓴다
    for (const [f, t] of Object.entries(text)) writeFileSync(join(ROOT, `site/commands/${f}.json`), t);
    // 무엇이 바뀌었는지
    const flat = (d: CommandData) => new Map(d.categories.flatMap((c) => c.commands.map((x) => [x.name, JSON.stringify({ ...x, category: c.id })] as const)));
    const was = flat(committed());
    const now = flat(data);
    const diff = {
      새: [...now.keys()].filter((n) => !was.has(n)),
      빠짐: [...was.keys()].filter((n) => !now.has(n)),
      바뀜: [...now].filter(([n, v]) => was.has(n) && was.get(n) !== v).map(([n]) => n),
    };
    expect(diff, '등록된 명령(이름·제목·별칭)이나 분류 규칙이 자료와 다르다 — npm run update:commands로 site/commands/*.json을 다시 뽑는다').toEqual({ 새: [], 빠짐: [], 바뀜: [] });
    expect([read('site/commands/commands.json'), read('site/commands/try.json')], '자료 파일 글(차례·꼴)이 다르다 — npm run update:commands').toEqual([text.commands, text.try]);
  });

  it('자료의 수: 실린 명령·써 보기 가능·자주 쓰는 단축키 30', () => {
    const data = committed();
    expect(data.count).toBe(names(data).length);
    expect(data.tryCount).toBe(tryNames(data).length);
    expect(data.count).toBeGreaterThan(450);
    expect(data.tryCount).toBeGreaterThan(250);
    expect(data.top).toHaveLength(30);
  });
});

describe('나) 분류 — 등록된 명령은 모두 한 갈래(기타 없음)', () => {
  it('등록된 명령은 모두 한 갈래에 들거나 까닭 있는 숨김이고(update 모드), 표에 두 번 든 이름·숨김과 겹친 이름이 없다', () => {
    const reg = new Set(registeredCommands(app).map((r) => r.name));
    const listed = Object.values(GROUPS).flatMap((s) => s.split(' '));
    const fails: string[] = [];
    if (UPDATE) for (const n of reg) if (!groupOf().has(n) && !(n in HIDDEN)) fails.push(`분류 표에 없는 새 명령 ${n}(${app.commands.get(n)!.title}) — tests/commands/catalog.ts GROUPS에 넣고 npm run update:commands`);
    if (UPDATE) for (const n of listed) if (!reg.has(n)) fails.push(`등록되지 않은 이름 ${n}이(가) 분류 표에 있다`);
    if (UPDATE) for (const n of Object.keys(HIDDEN)) if (!reg.has(n)) fails.push(`등록되지 않은 숨김 이름 ${n}`);
    for (const n of listed) if (n in HIDDEN) fails.push(`${n}은(는) 숨김인데 분류 표에도 있다`);
    const seen = new Set<string>();
    for (const n of listed) {
      if (seen.has(n)) fails.push(`${n}이(가) 두 번 있다`);
      seen.add(n);
    }
    expect(fails).toEqual([]);
    expect(CATEGORIES.map((c) => c.id).sort()).toEqual(Object.keys(GROUPS).sort());
    for (const id of TRY_GROUPS) expect(GROUPS[id], id).toBeTruthy();
  });

  it.runIf(UPDATE)('숨김 「앱 안 이름」은 도움말(F1) 명령 표가 빼는 이름과 같고, 나머지 숨김은 제목이 「이 웹 버전에는 없음」(update 모드)', () => {
    const help = /\.filter\(\(c\) => !\[([^\]]+)\]\.includes\(c\.name\)\)/.exec(read('src/editor.ts'))![1]!.match(/'([A-Z]+)'/g)!.map((s) => s.slice(1, -1));
    expect(Object.keys(HIDDEN).filter((n) => HIDDEN[n] === '앱 안 이름').sort()).toEqual(help.sort());
    for (const n of Object.keys(HIDDEN).filter((k) => HIDDEN[k] !== '앱 안 이름')) expect(app.commands.get(n)!.title, n).toContain('이 웹 버전에는 없음');
  });

  it('덧붙임은 실린 명령에만 — Express Tools 덧붙임은 앱 리본 Express Tools 탭의 명령이거나 제목에 (Express)', () => {
    const shell = read('src/app/ui/shell.ts');
    const tab = shell.slice(shell.indexOf("tab: 'Express Tools'"));
    const ribbon = new Set([...tab.slice(0, tab.indexOf('\n  },\n')).matchAll(/cmd: '([A-Z]+)/g)].map((m) => m[1]!));
    expect(ribbon.size).toBeGreaterThan(15);
    for (const [n, note] of Object.entries(NOTES)) {
      expect(groupOf().has(n), n).toBe(true);
      // 차수 PR이 그 명령을 없앴으면(자료가 늦음) 건너뛴다
      if (note.includes('Express Tools') && app.commands.has(n)) expect(ribbon.has(n) || app.commands.get(n)!.title.includes('(Express)'), n).toBe(true);
    }
  });
});

describe('다) 써 보기 목록', () => {
  /** 주소로 시작하면 안 되는 이름(저장·내보내기·열기·파일·출력·설정·클립보드·창·망) — 갈래 규칙과 따로 한 번 더 */
  const DANGER =
    /^-?(?:NEW|OPEN|CLOSE\w*|QSAVE|SAVE\w*|QQUIT|REVERT|RECOVER|AUDIT|PURGE|IMPORT|EXPORT\w*|PNGOUT|JPGOUT|BMPOUT|SVGOUT|WMFOUT|ATTOUT|PLOT|PREVIEW|PUBLISH|ETRANSMIT|\w*ATTACH|XOPEN|PDFIMPORT|APPLOAD|R?SCRIPT|RESUME|OPTIONS|DD(?:GRIPS|SELECT)|ALIASEDIT|SETVAR|SYSVDLG|UNDEFINE|REDEFINE|COLORTHEME|SHXFONTS|DRAWINGRECOVERY\w*|AUTOSAVENOW|SAVETIME|HYPERLINK\w*|VIEWLINK|FULLSCREEN|CLEANSCREEN\w*|COPYCLIP|CUTCLIP|COPYBASE|PASTE\w*|BLOCKTOXREF|WBLOCK|ATTIN|ATTEXT|DATAEXTRACTION|DIMEX|DIMIM|TABLEEXPORT|MKLTYPE|LAYTRANS|FILTERS|QUICKCALC|ADC\w*|STANDARDS|CHECKSTANDARDS|COMPARE\w*|XCOMPARE\w*)$/;

  it('써 보기는 도면 작업 갈래에만 있고, 위험한 이름·뺀 명령(NO_TRY)이 목록에 없다', () => {
    const data = committed();
    const fails: string[] = [];
    for (const c of data.categories)
      for (const x of c.commands) {
        if (!x.try) continue;
        if (!TRY_GROUPS.has(c.id)) fails.push(`${x.name}: 써 보기 금지 갈래(${c.title})`);
        if (DANGER.test(x.name)) fails.push(`${x.name}: 위험한 이름`);
        if (x.name in NO_TRY) fails.push(`${x.name}: 뺀 명령(${NO_TRY[x.name]})`);
      }
    for (const n of Object.keys(NO_TRY)) if (!TRY_GROUPS.has(groupOf().get(n) ?? '')) fails.push(`NO_TRY의 ${n}은(는) 써 보기 갈래 밖(표에서 뺀다)`);
    // 금지 갈래(파일·출력·설정·도구·외부 참조·도면 비교·클립보드·제도 설정)
    for (const id of ['file', 'plot', 'settings', 'tools', 'xref', 'compare', 'edit', 'draft']) if (TRY_GROUPS.has(id)) fails.push(`금지 갈래 ${id}가 써 보기 갈래에 있다`);
    // 위험한 이름이 정말 있는지(규칙이 눈멀지 않았다)
    const all = names(data);
    for (const n of ['SAVEAS', 'OPEN', 'PLOT', 'OPTIONS', 'ALIASEDIT', 'PURGE', 'PNGOUT', 'COPYCLIP', 'HYPERLINKOPEN', 'APPLOAD']) if (!all.includes(n) || !DANGER.test(n)) fails.push(`${n}: 위험한 이름 규칙이 잡지 못한다`);
    expect(fails).toEqual([]);
  });
});

describe('라) 자주 쓰는 단축키', () => {
  it('요약 표의 단축키는 모두 앱 기본 별칭이고 그 명령은 써 보기 가능하다', () => {
    const data = committed();
    const tryable = new Set(tryNames(data));
    expect(data.top.map((t) => t.alias)).toEqual([...TOP]);
    for (const { alias, name } of data.top) {
      // 평소엔 자료가 늦을 수 있다 — 그 명령이 아직 있을 때만 별칭을 견준다(update 모드는 늘)
      if (UPDATE || app.commands.has(name)) expect(app.findCommand(alias)?.name, alias).toBe(name);
      expect(tryable.has(name), name).toBe(true);
    }
  });
});
