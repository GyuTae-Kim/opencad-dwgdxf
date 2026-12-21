/**
 * 456차 (B) CI: 쓰지 않는 것 감사 — 재발 막기(소스 글만 — 새 도구 0).
 * tsc noUnusedLocals는 다른 파일이 부르지 않는 export를 잡지 못한다. 이 시험은 src의 선언 내보내기 이름(function·const·let·class·
 * interface·type·enum)마다 저장소 코드(src·tests·scripts·tools·vite.config.ts·index.html·도구 쪽 dwg-version-converter/index.html·dwg-pdf-converter/index.html·autocad-commands/index.html·wechat/index.html — 이 파일 빼고)에서 그 낱말이 나오는 파일·횟수를
 * 한 번에 세어, 정의 줄 한 번뿐인 이름(다른 파일·같은 파일 어디에도 다시 나오지 않음 — 아무도 안 씀)을 둔 표와 견준다. 보수적이다:
 * 다른 파일 어디든 같은 낱말이 있으면(주석·같은 이름의 다른 것 포함) 쓰임으로 본다. 456차 셈: 고유 이름 5,031 — 시험 밖이 부름 3,803·
 * 시험만 393·그 파일 안에서만 755·아무도 안 씀 80(src/app 한두 줄 아홉을 지움 — 나머지 71은 표, 다음 차수).
 * 나) 어느 코드 파일도 가져오지 않는 src 코드 파일(진입점 index.html·워커 new URL·?url·동적 import·vi.mock까지 상대 경로를 풀어 견줌)은
 *     앰비언트 형 선언 하나뿐이다.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, posix, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SELF = 'tests/unused456.test.ts';
const rel = (f: string): string => relative(ROOT, f).split('\\').join('/');
const CODE = /\.(?:[cm]?[jt]sx?|html)$/;
const walk = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : CODE.test(n) ? [rel(p)] : [];
  });
const FILES = [...['src', 'tests', 'scripts', 'tools'].flatMap((d) => walk(join(ROOT, d))), 'vite.config.ts', 'index.html', 'dwg-version-converter/index.html', 'dwg-pdf-converter/index.html', 'autocad-commands/index.html', 'wechat/index.html'].filter((f) => f !== SELF);
const TEXT = new Map(FILES.map((f) => [f, readFileSync(join(ROOT, f), 'utf8')] as const));
const SRC = FILES.filter((f) => f.startsWith('src/'));

const APP_NEXT = '다음 차수 — src/app(몸이 크거나 첫 화면 ui/dom.ts·듣개 장부 고리·몸이 쓰는 가져오기 정리 — 456차는 한두 줄 아홉만 지움)';
const CORE_NEXT = '다음 차수 — 읽기·쓰기·편집 쪽(src/core·edit·geom·io·render·text — 형 이름·공개 꼴인지 함께 판단)';
/** 아무도 쓰지 않는 내보내기 중 남겨 둔 것: 파일 → [이름들, 까닭] */
const KEEP: Readonly<Record<string, readonly [readonly string[], string]>> = {
  'src/app/cadstandards.ts': [['setStandardSources'], APP_NEXT],
  'src/app/constraints.ts': [['constraintDisplayOf'], APP_NEXT],
  'src/app/dimassoc.ts': [['isAssociativeDimension'], APP_NEXT],
  'src/app/mlinecmds.ts': [['openMLEdit'], APP_NEXT],
  'src/app/psltscale.ts': [['viewportAnnoName'], APP_NEXT],
  'src/app/textedit/index.ts': [['makeEditor'], APP_NEXT],
  'src/app/transmit.ts': [['transmitPackage'], APP_NEXT],
  'src/app/ui/dom.ts': [['escapeHtml'], APP_NEXT],
  'src/app/viewtools-iso.ts': [['onIsoChange'], APP_NEXT],
  'src/core/lwpoly.ts': [['lwBulge', 'lwX', 'lwY'], CORE_NEXT],
  // Z_AXIS는 735차부터 스플라인·지시선 법선의 함께 쓰는 얼린 Z축(core/model.ts shareZAxis)으로 쓴다
  'src/core/model.ts': [['EntityType', 'LW_DEFAULT'], CORE_NEXT],
  'src/core/units.ts': [['unitName'], CORE_NEXT],
  'src/edit/annoscale/context.ts': [['CLASS_CPP', 'dimRecordWith'], CORE_NEXT],
  'src/edit/annoscale/represent.ts': [['isAnnotative'], CORE_NEXT],
  'src/edit/annoscale/scales.ts': [['scaleByHandle'], CORE_NEXT],
  'src/edit/annoscale/vars.ts': [['isVarObject'], CORE_NEXT],
  'src/edit/annoscale/xdata.ts': [['blockAnnotativeOps', 'blockMatchesLayout', 'dimStyleAnnotativeOps', 'mleaderStyleAnnotativeOps', 'textStyleAnnotativeOps'], CORE_NEXT],
  'src/edit/assocarray/layout.ts': [['pathEnds', 'sameMatrix'], CORE_NEXT],
  'src/edit/assocnet/constraints.ts': [['importedGroup'], CORE_NEXT],
  'src/edit/assocnet/network.ts': [['objectsOfType'], CORE_NEXT],
  'src/edit/constraint/equations.ts': [['constraintSatisfied'], CORE_NEXT],
  'src/edit/constraint/glyphs.ts': [['constraintTargets'], CORE_NEXT],
  'src/edit/constraint/prims.ts': [['curveKind'], CORE_NEXT],
  'src/edit/constraint/types.ts': [['DIM_LABEL'], CORE_NEXT],
  'src/edit/dynblock/cblock.ts': [['measureIn'], CORE_NEXT],
  'src/edit/dynblock/definition.ts': [['GUID_APP', 'definitionKeyOf'], CORE_NEXT],
  'src/edit/dynblock/types.ts': [['ActionKind'], CORE_NEXT],
  'src/edit/express/textfit.ts': [['strokeUnitWidth'], CORE_NEXT],
  'src/edit/express/textmask.ts': [['isMaskOf'], CORE_NEXT],
  'src/edit/express/torient.ts': [['isReadable'], CORE_NEXT],
  'src/edit/field/code.ts': [['hasFieldCode'], CORE_NEXT],
  'src/edit/geom/math.ts': [['affIsIdentity', 'lerp', 'tolAt'], CORE_NEXT],
  'src/edit/geom/ocs.ts': [['cleanExt'], CORE_NEXT],
  'src/edit/geom/offset.ts': [['offsetOne'], CORE_NEXT],
  'src/edit/layerfilter/model.ts': [['COLUMN_BY_KEY', 'ancestorsOf'], CORE_NEXT],
  'src/edit/layerfilter/store.ts': [['findStoredFilter'], CORE_NEXT],
  'src/edit/layerstate/store.ts': [['linetypesOf'], CORE_NEXT],
  'src/edit/lisp/types.ts': [['isCallable', 'isList'], CORE_NEXT],
  'src/edit/mline/geom.ts': [['cutElement'], CORE_NEXT],
  'src/edit/refedit/names.ts': [['stripXrefPrefix'], CORE_NEXT],
  'src/edit/table/geometry.ts': [['tableGridSegments'], CORE_NEXT],
  'src/edit/viewtools/iso.ts': [['isoCursorAngles'], CORE_NEXT],
  'src/geom/matrix.ts': [['isMirrored'], CORE_NEXT],
  'src/io/acis.ts': [['dxfSatWires', 'sabWires'], CORE_NEXT],
  'src/io/dwg/container/r2004.ts': [['R2004File'], CORE_NEXT],
  'src/io/dwg/ctxcodec.ts': [['CTX_CPP'], CORE_NEXT],
  'src/io/dwg/streams.ts': [['Streams'], CORE_NEXT],
  'src/io/dxf/tagwriter.ts': [['codepageCanEncode'], CORE_NEXT],
  'src/io/dxf/wcontext.ts': [['isImageDef', 'isLayoutObject'], CORE_NEXT],
  'src/render/styles.ts': [['STYLE_FLAG_TEXT'], CORE_NEXT],
  'src/text/arctext.ts': [['arcTextBox'], CORE_NEXT],
  'src/text/fonts.ts': [['OutlineMode', 'strokeHas'], CORE_NEXT],
  'src/text/layout.ts': [['GlyphSink'], CORE_NEXT],
};

describe('456차 (B) 쓰지 않는 것', () => {
  it('가) 아무도 부르지 않는 src 내보내기(정의 줄 한 번뿐인 이름)는 둔 표와 같다', () => {
    const DECL = /^export +(?:declare +|async +|abstract +)*(?:const +enum|function\*?|const|let|class|interface|type|enum) +([A-Za-z0-9_$]+)/gm;
    const defined = new Map<string, string[]>();
    for (const f of SRC) for (const m of TEXT.get(f)!.matchAll(DECL)) defined.set(m[1]!, [...(defined.get(m[1]!) ?? []), f]);
    const uses = new Map<string, Map<string, number>>();
    for (const [f, t] of TEXT)
      for (const m of t.matchAll(/[A-Za-z_$][\w$]*/g)) {
        if (!defined.has(m[0])) continue;
        const by = uses.get(m[0]) ?? new Map<string, number>();
        by.set(f, (by.get(f) ?? 0) + 1);
        uses.set(m[0], by);
      }
    const got = [...defined]
      .filter(([n]) => {
        const by = uses.get(n)!;
        return by.size === 1 && [...by.values()][0] === 1;
      })
      .map(([n, fs]) => `${fs[0]} ${n}`)
      .sort();
    const table = Object.entries(KEEP)
      .flatMap(([f, [names]]) => names.map((n) => `${f} ${n}`))
      .sort();
    const fails = [
      ...got.filter((x) => !table.includes(x)).map((x) => `표 밖 ${x} — 아무도 부르지 않는다: 지우거나(몸이 쓰는 가져오기도) 까닭과 함께 표에`),
      ...table.filter((x) => !got.includes(x)).map((x) => `표의 ${x} — 이제 쓰이거나 지워짐: 표에서 뺀다`),
    ];
    expect(defined.size, '선언 내보내기 고유 이름').toBeGreaterThan(4000);
    expect(fails, `${fails.join('\n')}\n(고유 이름 ${defined.size}·아무도 안 씀 ${got.length}·표 ${table.length})`).toEqual([]);
  });

  it('나) 어느 코드 파일도 가져오지 않는 src 코드 파일은 앰비언트 형 선언 하나뿐', () => {
    const SPEC = /(?:from|import|import\(|URL\(|mock\(|src=)\s*['"]([^'"]+)['"]/g;
    const has = new Set(SRC);
    const reached = new Set<string>();
    for (const [f, t] of TEXT)
      for (const m of t.matchAll(SPEC)) {
        const s = m[1]!;
        if (!s.startsWith('.') && !s.startsWith('/')) continue;
        const bare = s.split('?')[0]!;
        const base = s.startsWith('/') ? posix.normalize(bare.slice(1)) : posix.join(posix.dirname(f), bare);
        const hit = [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, `${base}.mjs`, `${base}/index.ts`].find((c) => has.has(c));
        if (hit && hit !== f) reached.add(hit);
      }
    expect(SRC.length, 'src 코드 파일').toBeGreaterThan(500);
    expect(SRC.filter((f) => !reached.has(f))).toEqual(['src/text/opentype.d.ts']);
  });
});
