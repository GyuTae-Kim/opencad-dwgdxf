// @vitest-environment jsdom
/**
 * 458차 (A) 파일 글 주입 감사(NC 336·STEP 347·SKP 350차와 같은 주제 — 공통 기준 topic-nc336). 표는 docs/CHANGELOG.md 458차 절.
 * 사용자가 연 DWG·DXF·스크립트(SCR·LSP)의 글(이름·값·확장 자료·판 글)이 마크업·코드·객체 열쇠로 풀리지 않는지 본다.
 *  가) 정적: src HTML 자리(innerHTML·insertAdjacentHTML·html:) 71줄의 값은 표의 갈래뿐(비우기·고정 아이콘·고정 원문·h() 구현·dialog 글 몸 —
 *      파일 글 0, 376차 filetext376이 화면 자리를 이미 고정), dialog()를 글 몸으로 부르는 곳은 고정 원문뿐, new RegExp( 18(831차에 철골 규격 하나, 613차에 14, 794차에 여러 도면 수량의 찾는 글 하나, 800차에 엑셀 표의 요소 이름 둘)·new Function 2 자리가 표와 같다,
 *      파일·스크립트 글로 찾는 이름 표는 Object.create(null)(458차가 일곱을 바꿈)
 *  나) 이름 표: constructor·toString·valueOf·hasOwnProperty·__proto__·isPrototypeOf가 함수·Object.prototype을 돌려주지 않는다(458차가 고침 — 전에는
 *      색 값이 함수, -LAYERSTATE 옵션이 함수, MTEXT 단 확장 자료 뒤를 모두 버림). 그런 도면층 이름의 DXF도 던지지 않고 이름 그대로 읽는다
 *  다) 와일드카드(도면층 필터 식 — 파일): 거꾸로 범위([z-a]·[+-*])가 던지지 않고 맞지 않음(458차가 고침), 무늬의 정규식 글자는 글자 그대로
 *  라) 워커 전송 코덱(new Function): 따옴표·역빗금·줄바꿈·줄 구분 글자·</script>·__proto__ 열쇠가 코드로 풀리지 않고 그대로 왕복
 *  마) DXF $ACADVER가 constructor이면 DWGPROPS 형식 칸에 그 글 그대로(진짜 App — 전에는 「function Object() { [native code] }」)
 *  끝: Object.prototype 새 열쇠 0
 * 위험 글은 이 파일 안 글로만(실제 브라우저·망 0). 눈에 안 보이는 글자는 String.fromCharCode로(공용 규칙 15번).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { registerDwgProps } from '../src/app/dwgprops';
import { resolveStateOption } from '../src/app/layerstate-cmd';
import { parseColorInput } from '../src/app/propcmds';
import { type Layer, tableKey } from '../src/core/model';
import { createNewDocument } from '../src/core/newdoc';
import { parseLayerColor } from '../src/edit/layercmd';
import { expressionToRows } from '../src/edit/layerfilter/expr';
import { conditionMatches, matchContext } from '../src/edit/layerfilter/match';
import { withColumnXData } from '../src/edit/util/mtextcols';
import { parseColor } from '../src/edit/util/select';
import { wcmatch } from '../src/edit/util/wildcard';
import { readDxf } from '../src/io/dxf/reader';
import { Decoder, Encoder } from '../src/worker/codec';
import { makeApp, settle } from './polish/real-app';

vi.mock('../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('./polish/fakes')).FakeView }));
vi.mock('../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('./polish/fakes')).FakeCommandLine }));
vi.mock('../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('./polish/fakes')).FakeEngine }));
vi.mock('../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('./polish/fakes')).FakeFonts }));
vi.mock('../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));

const ROOT = process.cwd();
const rel = (f: string) => relative(ROOT, f).split('\\').join('/');
const walk = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : /\.ts$/.test(n) ? [p] : [];
  });
const SRC = new Map(walk(join(ROOT, 'src')).map((f) => [rel(f), readFileSync(f, 'utf8')] as const));
const PROTO_BEFORE = Object.getOwnPropertyNames(Object.prototype).sort();

/** Object.prototype에서 물려받는 이름(파일·스크립트 글로 올 수 있는 꼴) */
const INHERITED = ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__', 'isPrototypeOf'];

/** 견본 DXF의 줄을 바꾼 바이트(filetext376 꼴 — 줄 통째로) */
function sampleWith(swap: ReadonlyMap<string, string>, once = false): Uint8Array {
  const left = new Map(swap);
  const lines = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'), 'utf8')
    .split('\n')
    .map((l) => {
      const to = left.get(l);
      if (to === undefined) return l;
      if (once) left.delete(l);
      return to;
    });
  return new TextEncoder().encode(lines.join('\n'));
}

afterAll(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

// ---------------------------------------------------------------------------
// 가) 정적 표
// ---------------------------------------------------------------------------

/** HTML 자리 갈래(앞에서부터 처음 맞는 것) — 458차 셈: 비우기 32·고정 아이콘 57(834차 평면에서 IFC 만들기 판의 닫기 하나, 833차 두 판의 물량 견주기 판의 닫기 하나, 832차 내역서의 구역 빼기 하나, 831차 철골 판의 닫기 하나, 830차 천장 판의 닫기 하나, 829차 방수 판의 닫기 하나, 828차 포장 판의 닫기 하나, 827차 지붕 판의 닫기 하나, 818차 물량 내역서 판의 닫기 하나, 817차 기초 · 슬래브 판의 닫기 하나, 816차 벽 판의 닫기 하나, 815차 보 · 기둥 판의 닫기 하나, 813차 철근 판의 닫기 하나, 812차 관로 판의 닫기 하나, 806차 모은 배관 표의 도면 빼기 하나, 805차 지반 판의 닫기 하나, 804차 배관 · 배선 수량 판의 닫기 · 이름 빼기 둘, 803차 점 번호 판의 닫기 · 줄 빼기 둘, 802차 평면 치수 판의 접기 · 닫기 둘, 788차 비교 화면의 번호 보이기 · 앞 도면만 보기 둘, 777차 방 면적표의 접기·닫기·줄 지우기 셋, 778차 벽과 틈 설정 하나, 785차 비교의 바뀐 것 목록의 닫기·줄 펴기 둘, 783차 도면층 물량표의 접기·닫기·줄 펴기·다시 세기 넷, 784차 표 넣기 하나, 786차 바뀐 것의 표 넣기·번호 넣기 둘)·아이콘+고정 원문 2·고정 원문 2·h() 구현 1·dialog 글 몸 1 = 84 */
const HTML_KINDS: readonly [string, RegExp, number][] = [
  ['비우기', /\.innerHTML = '';$/, 32],
  ['고정 아이콘', /(?:html: |\.innerHTML = )(?:icon\((?:'[A-Za-z0-9]+'|ic|ico|name|light \? 'moon' : 'sun')\)|IC\.[A-Za-z]+|ICON_[A-Z]+|nodeIcon\(n\)|toolIcon\(t\.key\)|S\('[^'$`]*'\)|'▾')/, 81],
  // 819차 전개도 판의 벽 그림: 반올림한 수로만 짓는 SVG(thumb). 부호와 방 이름은 글로 따로 단다
  // 820차 타일 나누기 판의 면 그림: 위와 같다
  ['수로 지은 그림', /html: thumb\((?:w, room\.tall|set, s, d)\)/, 2],
  ['아이콘 + 고정 원문', /html: `\$\{icon\('[A-Za-z0-9]+'\)\}<span>[^<$`]+<\/span>`/, 2],
  ['고정 원문 HTML', /html: '[^'$`]*'|\.innerHTML = `<span translate="no"><\/span><small><\/small>`;/, 2],
  ['h() 구현', /else if \(k === 'html'\) el\.innerHTML = String\(v\);/, 1],
  ['dialog 글 몸', /typeof body === 'string' \? h\('div', \{ html: body \}\) : body/, 1],
];
/**
 * new RegExp( 자리(파일마다) — 458차 표(CHANGELOG): 코드 상수 9·사용자 입력 무늬 3(이스케이프)·와일드카드 2(도면층 필터 식 — 파일).
 * 613차: 「익명 블록 앞(파일 — 영문만) 1」(edit/compare/transfer.ts planImport)은 스냅샷이 붙여넣기와 같은 정의 가져오기를 쓰게 되며 함수째 지워 15 → 14
 */
const REGEXPS: Readonly<Record<string, number>> = {
  'src/app/blkcmds-io.ts': 1,
  'src/app/blkcmds-palette.ts': 1,
  'src/app/commandline.ts': 4,
  'src/app/dashcmds-plot.ts': 1,
  'src/app/vports.ts': 1,
  // 794차: 여러 도면 수량에서 찾는 글과 이름 거르기 — 사용자가 친 글만 들고(파일의 글은 견줄 쪽이다), 특수 글자는 이스케이프, 이어진 *는 하나로 모은다
  'src/app/qtyset.ts': 1,
  'src/edit/geom/types.ts': 1,
  'src/edit/lisp/text.ts': 1,
  'src/edit/script/reader.ts': 2,
  // 831차: 철골 규격의 이름 — 무늬는 코드에 적은 글자와 수의 꼴이고, 파일의 글은 견줄 쪽이다. 수는 모두 자릿수를 정해 되돌이가 늘지 않는다
  'src/edit/steel/section.ts': 1,
  'src/edit/util/wildcard.ts': 2,
  // 800차: 엑셀 표의 요소와 속성의 이름 — 부르는 곳이 모두 코드에 적은 이름이고, 파일의 글은 견줄 쪽이다. 안쪽은 되도는 묶음이 없는 가장 짧은 맞춤이다
  'src/edit/util/xlsx.ts': 2,
};
/** 파일·스크립트 글로 찾아 Object.create(null)로 둔 이름 표(458차) */
const NULL_TABLES: readonly [string, string][] = [
  ['src/edit/util/mtextcols.ts', 'BLOCKS'],
  ['src/app/dwgprops.ts', 'FORMAT_NAMES'],
  ['src/app/compare.ts', 'RELEASE'],
  ['src/app/propcmds.ts', 'COLOR_NAMES'],
  ['src/edit/util/select.ts', 'COLOR_NAMES'],
  ['src/edit/layercmd.ts', 'NAME_TO_ACI'],
  ['src/app/layerstate-cmd.ts', 'GLOBAL'],
  ['src/convert/rules.ts', 'RELEASE'],
];

describe('458차 가) 정적 표', () => {
  it('HTML 자리 121줄의 값은 표의 갈래뿐(파일 글 0)이고, dialog()를 글 몸으로 부르는 곳은 고정 원문뿐', () => {
    const fails: string[] = [];
    const got = new Map<string, number>();
    let total = 0;
    for (const [f, text] of SRC) {
      text.split('\n').forEach((line, i) => {
        if (!/innerHTML|insertAdjacentHTML|outerHTML|DOMParser|html: /.test(line)) return;
        total++;
        const l = line.trim();
        const kind = HTML_KINDS.find(([, re]) => re.test(l));
        if (!kind) fails.push(`표 밖 ${f}:${i + 1} — 값의 출처를 판정해 표에(파일 글이면 textContent·글 마디로): ${l.slice(0, 140)}`);
        else got.set(kind[0], (got.get(kind[0]) ?? 0) + 1);
      });
      // dialog(제목, 글 몸) — 글 몸이 따옴표·템플릿 글이면 끼움 식 없는 고정 원문이어야
      for (const m of text.matchAll(/[^\w.]dialog\(\s*(?:'[^']*'|`[^`]*`|[\w.]+)\s*,\s*([`'"])/g)) {
        const q = m[1]!;
        const from = m.index! + m[0].length;
        const body = text.slice(from, text.indexOf(q, from));
        if (q === '`' && body.includes('${')) fails.push(`${f}: dialog 글 몸에 끼움 식 — Node로(글 마디) 만든다`);
        got.set('dialog 글 몸 부름', (got.get('dialog 글 몸 부름') ?? 0) + 1);
        if (f !== 'src/editor.ts') fails.push(`${f}: dialog 글 몸 부름(표는 editor.ts 정보 상자 하나)`);
      }
    }
    if (total !== 121) fails.push(`HTML 자리 ${total}줄(표 121)`);
    for (const [name, , n] of HTML_KINDS) if ((got.get(name) ?? 0) !== n) fails.push(`${name} ${got.get(name) ?? 0}줄(표 ${n})`);
    if (got.get('dialog 글 몸 부름') !== 1) fails.push(`dialog 글 몸 부름 ${got.get('dialog 글 몸 부름') ?? 0}(표 1)`);
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('new RegExp( 18자리·new Function 2자리(전송 코덱 — 열쇠는 JSON 글 리터럴)·eval 0, 이름 표 일곱은 Object.create(null)', () => {
    const fails: string[] = [];
    const seen: Record<string, number> = {};
    const fn: string[] = [];
    for (const [f, text] of SRC) {
      const lines = text.split('\n');
      const n = lines.filter((l) => /new RegExp\(/.test(l)).length;
      if (n) seen[f] = n;
      lines.forEach((l, i) => {
        if (/new Function\(|[^\w.]eval\(/.test(l)) fn.push(`${f}:${i + 1}`);
      });
    }
    for (const f of new Set([...Object.keys(seen), ...Object.keys(REGEXPS)])) if (seen[f] !== REGEXPS[f]) fails.push(`${f}: new RegExp( ${seen[f] ?? 0}(표 ${REGEXPS[f] ?? 0}) — 무늬에 파일 글이 들면 이스케이프·되돌이 판정을 표에`);
    if (fn.length !== 2 || fn.some((x) => !x.startsWith('src/worker/codec.ts:'))) fails.push(`new Function·eval 자리: ${fn.join(', ')}(표 worker/codec.ts 둘)`);
    const codec = SRC.get('src/worker/codec.ts') ?? '';
    if ((codec.match(/JSON\.stringify\(k\)/g) ?? []).length < 2) fails.push('worker/codec.ts: 함수 몸의 열쇠를 JSON.stringify로 글 리터럴로 만들지 않음');
    if ((codec.match(/'__proto__'/g) ?? []).length < 2) fails.push('worker/codec.ts: __proto__ 열쇠를 함수 몸에서 빼지 않음');
    for (const [f, name] of NULL_TABLES) if (!new RegExp(`const ${name}: Record<string, [a-z]+> = Object\\.assign\\(Object\\.create\\(null\\)`).test(SRC.get(f) ?? '')) fails.push(`${f} ${name}: 파일·스크립트 글로 찾는 표가 {}(Object.create(null)로)`);
    const nulls = [...SRC.values()].reduce((n, t) => n + (t.match(/Object\.create\(null\)/g) ?? []).length, 0);
    if (nulls !== NULL_TABLES.length) fails.push(`src Object.create(null) ${nulls}(표 ${NULL_TABLES.length})`);
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나) 이름 표
// ---------------------------------------------------------------------------

describe('458차 나) 이름 표 — 물려받는 이름이 함수·Object.prototype을 돌려주지 않는다', () => {
  it('색 입력 셋(-COLOR·CHPROP / QSELECT·FILTER·SSX / -LAYER·도면층 필터 COLOR)·-LAYERSTATE 옵션: 모르는 값(null)', () => {
    const fails: string[] = [];
    const show = (v: unknown) => (typeof v === 'object' && v ? JSON.stringify(v, (_, x) => (typeof x === 'function' ? `함수 ${x.name}` : x === Object.prototype ? 'Object.prototype' : x)) : String(v));
    for (const n of INHERITED) {
      if (parseColorInput(n) !== null) fails.push(`propcmds parseColorInput(${n}) = ${show(parseColorInput(n))}`);
      if (parseColor(n) !== null) fails.push(`select parseColor(${n}) = ${show(parseColor(n))}`);
      if (parseLayerColor(n) !== null) fails.push(`layercmd parseLayerColor(${n}) = ${show(parseLayerColor(n))}`);
      if (resolveStateOption(n) !== null) fails.push(`layerstate-cmd resolveStateOption(${n}) = ${typeof resolveStateOption(n)}`);
    }
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
    // 대조: 표에 있는 이름은 그대로
    expect(parseColorInput('red')).toEqual({ aci: 1 });
    expect(parseColor('Red')).toEqual({ aci: 1 });
    expect(parseLayerColor('red')).toEqual({ color: { aci: 1 }, off: false });
    expect(resolveStateOption('_SAVE')).toBe('S');
  });

  it('MTEXT 단 확장 자료(파일의 ACAD 1000 글)가 constructor·toString이어도 뒤 항목을 버리지 않는다', () => {
    const items = [
      { code: 1000, value: 'constructor' },
      { code: 1070, value: 46 },
      { code: 1040, value: 2.5 },
      { code: 1000, value: 'toString' },
      { code: 1000, value: '__proto__' },
      { code: 1000, value: 'K458' },
    ];
    const xd = [{ app: 'ACAD', items }];
    expect(withColumnXData(xd, null)).toEqual(xd);
  });

  it('도면층 이름 __proto__·constructor·toString의 DXF: 던지지 않고 이름 그대로 읽는다', () => {
    const doc = readDxf(
      sampleWith(
        new Map([
          ['가공', '__proto__'],
          ['문자', 'constructor'],
          ['숨은선', 'toString'],
        ]),
      ),
    );
    for (const n of ['__proto__', 'constructor', 'toString']) expect(doc.layers.get(tableKey(n))?.name, n).toBe(n);
    expect(Object.getOwnPropertyNames(Object.prototype).sort()).toEqual(PROTO_BEFORE);
  });
});

// ---------------------------------------------------------------------------
// 다) 와일드카드
// ---------------------------------------------------------------------------

describe('458차 다) 와일드카드 — 거꾸로 범위는 맞지 않음, 정규식 글자는 글자 그대로', () => {
  it('[z-a]·[+-*]: 던지지 않고 맞지 않음, 파일의 도면층 필터 식 NAME=="[z-a]"도 던지지 않는다', () => {
    const fails: string[] = [];
    for (const [text, pat] of [
      ['abc', '[z-a]'],
      ['+', '[+-*]'],
      ['m', 'A*,[z-a]'],
    ] as const) {
      try {
        if (wcmatch(text, pat)) fails.push(`wcmatch(${text}, ${pat}) 참`);
      } catch (e) {
        fails.push(`wcmatch(${text}, ${pat}) 던짐: ${(e as Error).name}`);
      }
    }
    const rows = expressionToRows('NAME=="[z-a]"');
    expect(rows).toEqual([{ NAME: '[z-a]' }]);
    try {
      if (conditionMatches('NAME', rows![0]!.NAME!, { name: 'Q' } as Layer, matchContext(createNewDocument('metric')))) fails.push('필터 NAME=="[z-a]"가 Q에 맞음');
    } catch (e) {
      fails.push(`필터 NAME=="[z-a]" 던짐: ${(e as Error).name}`);
    }
    expect(fails, fails.join('\n')).toEqual([]);
    // 대조: 바른 범위·쉼표 나열의 다른 무늬는 그대로
    expect(wcmatch('b', '[a-c]')).toBe(true);
    expect(wcmatch('ABC', 'A*,[z-a]')).toBe(true);
  });

  it('무늬의 정규식 글자 (a+)+$ 는 글자 그대로(되돌이 무늬로 풀리지 않음)', () => {
    expect(wcmatch('(a+)+$', '(a+)+$')).toBe(true);
    expect(wcmatch('aaaa', '(a+)+$')).toBe(false);
    expect(wcmatch('a|b', 'a|b')).toBe(true);
    expect(wcmatch('a', 'a|b')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 라) 워커 전송 코덱(new Function)
// ---------------------------------------------------------------------------

describe('458차 라) 워커 전송 코덱 — 열쇠가 코드로 풀리지 않는다', () => {
  it('따옴표·역빗금·줄바꿈·줄 구분 글자·</script>·물려받는 이름 열쇠, 제 __proto__ 열쇠: 그대로 왕복하고 전역·원형이 바뀌지 않는다', () => {
    const keys = ['a"b', 'c\\', 'd\ne', `u${String.fromCharCode(0x2028)}v`, '</script>', '"]; globalThis.__inj458 = 1; //', "'); globalThis.__inj458 = 2; //", 'constructor', 'toString', 'valueOf'];
    const obj = Object.fromEntries(keys.map((k, i) => [k, i]));
    const own = JSON.parse('{"__proto__": 7, "x": 8}') as Record<string, unknown>;
    const enc = new Encoder();
    for (const v of [obj, obj, own, own]) expect(enc.add(v)).toBe(true);
    const d = new Decoder(enc.finish());
    const back: Record<string, unknown>[] = [];
    while (d.more()) back.push(d.next() as Record<string, unknown>);
    expect(back).toHaveLength(4);
    for (const b of [back[0]!, back[1]!]) {
      expect(Object.keys(b)).toEqual(keys);
      expect(keys.map((k) => b[k])).toEqual(keys.map((_, i) => i));
      expect(Object.getPrototypeOf(b)).toBe(Object.prototype);
    }
    for (const b of [back[2]!, back[3]!]) {
      expect(Object.keys(b)).toEqual(['__proto__', 'x']);
      expect(Object.getOwnPropertyDescriptor(b, '__proto__')?.value).toBe(7);
      expect(Object.getPrototypeOf(b)).toBe(Object.prototype);
    }
    expect((globalThis as { __inj458?: unknown }).__inj458).toBeUndefined();
    expect(Object.getOwnPropertyNames(Object.prototype).sort()).toEqual(PROTO_BEFORE);
  });
});

// ---------------------------------------------------------------------------
// 마) DWGPROPS 형식 칸(진짜 App)
// ---------------------------------------------------------------------------

describe('458차 마) DXF $ACADVER가 constructor — DWGPROPS 형식 칸에 그 글 그대로', () => {
  it('파일의 판 글이 표 열쇠로 함수 글(function Object() …)이 되지 않는다', async () => {
    const read = readDxf(sampleWith(new Map([['AC1032', 'constructor']]), true));
    // 시험 전제: 리더가 판 글을 파일 그대로 둔다
    expect(read.version).toBe('constructor');
    const h = makeApp();
    registerDwgProps(h.app);
    h.doc.format = read.format;
    h.doc.version = read.version;
    const formatRow = () => [...document.querySelectorAll<HTMLElement>('.mgr-row')].find((r) => r.firstElementChild?.textContent === '형식') ?? null;
    const run = h.app.run('DWGPROPS');
    await vi.waitFor(() => expect(formatRow(), '형식 칸').not.toBeNull());
    const shown = formatRow()!.lastElementChild?.textContent ?? '';
    const dlg = formatRow()!.closest('.dialog');
    [...(dlg?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find((b) => (b.textContent ?? '').trim() === '취소')?.click();
    h.app.cancel();
    await run;
    await settle();
    expect(shown).toBe(`${read.format.toUpperCase()} — AutoCAD constructor 형식`);
  });
});

describe('458차 끝', () => {
  it('Object.prototype에 새 열쇠가 없고 ({}).polluted 없음', () => {
    expect(Object.getOwnPropertyNames(Object.prototype).sort()).toEqual(PROTO_BEFORE);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
