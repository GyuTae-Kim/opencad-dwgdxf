/**
 * 715차 ① 「파일로 쓰고 다시 읽어도 같은 도면」: 모델 칸마다 기본이 아닌 값을 넣은 합성 도면(savekeep.ts)을 DWG 다섯 판·DXF 여섯 판으로 쓰고 다시 읽어
 * 머리말 변수·표 레코드·블록·배치·객체·도형의 칸을 하나하나 견준다. 그 판에 자리가 없거나 이미 아는 남은 일은 KNOWN 표에 까닭과 함께 두고, 쓰이지 않는 줄도 실패로 본다.
 * 표(tests/table2/roundtrip.test.ts)·동적 블록(tests/dynblock)·주석 축척 레코드(tests/annoscale/roundtrip.test.ts)·OLE·ACIS(tests/dwg/saveloss.test.ts·acis-save.test.ts)는 제 시험이 본다.
 */
import { describe, expect, it } from 'vitest';
import { readCadFile } from '../../src/io';
import { writeDwg } from '../../src/io/dwg';
import { HEADER_VARS, R12_HEADER_VARS } from '../../src/io/dxf/headervars';
import { writeDxf } from '../../src/io/dxf/writer';
import { type Cell, type Fmt, compareDocuments, fullDocument } from './savekeep';

const FORMATS: Fmt[] = [
  ...[1032, 1027, 1024, 1018, 1015].map((ver) => ({ ext: 'dwg' as const, ver })),
  ...[1032, 1027, 1021, 1018, 1015, 1009].map((ver) => ({ ext: 'dxf' as const, ver })),
];
const dwg = (f: Fmt): boolean => f.ext === 'dwg';
const dxf = (f: Fmt): boolean => f.ext === 'dxf';
const r12 = (f: Fmt): boolean => f.ver === 1009;
const below = (v: number) => (f: Fmt): boolean => f.ver < v;
const all = (): boolean => true;

/** 그 판에 있는 머리말 변수인지 */
const headerIn = (name: string, f: Fmt): boolean => (r12(f) ? R12_HEADER_VARS.some(([n]) => n === name) : (HEADER_VARS.find(([n]) => n === name)?.[3] ?? 0) <= f.ver);

interface Known {
  at: RegExp | ((c: Cell, f: Fmt) => boolean);
  in: (f: Fmt) => boolean;
  why: string;
}
const KNOWN: Known[] = [
  // 읽을 때 정하는 칸(잃은 값이 아니다)
  { at: /^머리말\.\$(ACADVER|HANDSEED)$/, in: all, why: '쓰는 판·다음 핸들 — 쓰기가 정한다' },
  { at: /^머리말\.\$DWGCODEPAGE$/, in: (f) => below(1021)(f), why: 'R2004 이하 DWG는 한글을 담을 코드 페이지로 바꿔 쓰고(dwg.write_codepage), R12 DXF에는 이 변수가 없다' },
  { at: /\.owner$/, in: (f) => dwg(f) || r12(f), why: '소유자 칸: DWG 리더는 블록 목록으로 갈음하고 R12에는 없다' },
  { at: /\.paperSpace$/, in: all, why: '종이 공간 표시는 읽을 때 붙는다' },
  { at: /^layers\..*\.plotStyle$|^blockRecords\..*\.layout$/, in: all, why: '플롯 스타일 Normal·배치 없음(0) 핸들을 쓰기가 채운다' },
  { at: (c) => c.want === '없음' && /\.(reactors|imageDefReactor|xdata|props|color|entries\.(ACAD_MATERIAL|ACAD_COLOR|ACAD_VISUALSTYLE|DWGPROPS))$/.test(c.path), in: all, why: '없던 칸이 생김: 그룹·이미지 반응자, 모델 칸을 담는 확장 자료, 다중 지시선의 나머지 본문 값, 판이 요구하는 사전' },
  { at: /^layers\.벽\.xdata\.length$|^객체 이미지 정의\.reactors\.length$/, in: (f) => !r12(f), why: '투명도·설명을 담는 확장 자료와 IMAGEDEF_REACTOR가 더해진다' },
  { at: /^지시선\.normal$/, in: dwg, why: '지시선 법선 (0, 0, 1)은 기본값이라 DWG 리더가 두지 않는다' },
  { at: /^객체 XRECORD\.data/, in: (f) => !r12(f), why: 'DWG는 점 하나(10·20·30)가 한 칸, DXF는 수를 글로 둔다(값은 같다)' },
  // 자료 형식이 다른 칸
  { at: /^스플라인\((유리\)\.fitTolerance|맞춤점\)\.(knots|controlVerts|knotTolerance|controlTolerance))/, in: all, why: 'DWG에는 맞춤점·조정점 자료 중 하나만 남고(splineflags.ts) 맞춤점이 없으면 맞춤 공차를 적지 않는다' },
  { at: /^쉐이프\.name$/, in: dwg, why: 'DWG는 쉐이프 번호만 적는다' },
  { at: /^쉐이프\.(shapeNumber|styleHandle)$/, in: dxf, why: 'DXF는 쉐이프 이름만 적는다' },
  { at: /^MPOLYGON$/, in: dwg, why: 'DWG에는 HATCH로 쓴다(dwg.write_mpolygon 알림)' },
  { at: /^머리말\.\$TDU(CREATE|UPDATE)$/, in: dwg, why: 'UTC 시각 변수는 DWG 머리말에 자리가 없다' },
  // 판에 자리가 없는 것
  { at: (c, f) => c.path.startsWith('머리말.') && !headerIn(c.path.slice(4), f), in: below(1024), why: '그 판의 머리말에 없는 변수(headervars.ts)' },
  { at: /\.transparency$/, in: below(1018), why: '투명도는 R2004부터' },
  { at: /\.color\.(rgb|name|aci)$/, in: below(1018), why: '트루컬러·색상표는 R2004부터(DWG R2000 도형은 RTTcAl로 남긴다 — PDF 언더레이·표 레코드는 자리가 없다)' },
  { at: /\.backgroundColor\.(rgb|aci)$/, in: (f) => f.ver === 1015, why: '다중 지시선 배경의 트루컬러는 R2004부터' },
  { at: /xdata(\[0\]\.items)?\.length$/, in: (f) => dwg(f) && f.ver === 1015, why: 'R2000 DWG는 트루컬러를 ACAD 확장 자료 RTTcAl로 더한다' },
  { at: /\.gradient$/, in: below(1018), why: '그라데이션은 R2004부터' },
  { at: /shadePlot(Mode|Resolution|Dpi)$/, in: below(1018), why: '음영 플롯은 R2004부터' },
  { at: /\.(rectHeight|lockPosition|flipArrow[12])$/, in: below(1021), why: '정의 높이·속성 위치 잠금·화살표 반전은 R2007부터' },
  { at: /^이미지\.clipInverted$/, in: below(1024), why: '뒤집은 자르기는 R2010부터' },
  { at: /^나선\.helix$/, in: (f) => dxf(f) && f.ver < 1021, why: 'HELIX는 R2007부터 — 스플라인으로 남는다' },
  { at: /^치수\((호 길이|꺾기 반지름)\)$|^객체 TABLESTYLE|^객체 DICTIONARY:2A\./, in: (f) => dxf(f) && f.ver < 1018, why: '호 길이·꺾기 반지름 치수(그림 블록 참조로)와 표 스타일은 R2004부터' },
  { at: /^다중 지시선\(|^객체 (MLEADERSTYLE|내지시선|DICTIONARY:28\.)/, in: (f) => dxf(f) && f.ver < 1021, why: '다중 지시선은 R2007부터 — 선과 문자로 나눈다(entity.mleader_exploded 알림)' },
  { at: /^다중 지시선\(.*\.lines\[0\]\.color$/, in: below(1024), why: '지시선 선마다의 색은 R2010부터' },
  { at: /^(메시|PDF 언더레이)$|^객체 (PDF 정의|ACAD_PDFDEFINITIONS\.)/, in: (f) => dxf(f) && f.ver < 1024, why: 'MESH(폴리페이스로)·PDF 언더레이(알림)는 R2010부터' },
  { at: /^여러 줄 문자\(단\)\.columns$/, in: below(1032), why: '단 칸은 R2018부터 — 그 전 판은 단 객체·확장 자료로(mtextcols.ts, 글꼴로 줄을 재야 나눈다)' },
  // 이미 아는 남은 일(ROADMAP)
  { at: /^MPOLYGON\.fillColor$/, in: dxf, why: 'ROADMAP 155차: 63의 차례를 가를 AutoCAD 실물이 없다' },
  { at: /^dimStyles\..*\.DIMTFILLCLR$/, in: dxf, why: 'ROADMAP 153·154차: DIMSTYLE의 둘째 70은 참조서에 없다' },
  { at: /^객체 벽선\.elements\[1\]\.color\.(rgb|aci)$/, in: (f) => dxf(f) || f.ver < 1018, why: 'ROADMAP 153·154차: MLINESTYLE의 420은 참조서에 없다' },
  { at: /^dimStyles\..*\.DIM(ALT)?MZF$/, in: (f) => dxf(f) || f.ver < 1021, why: '미터 아래 단위 배율(DIMMZF·DIMALTMZF)은 DXF 참조서 DIMSTYLE 표에 없고 DWG는 R2010부터' },
  { at: /^dimStyles\..*\.DIM(FXL|FXLON|JOGANG|TFILL|TFILLCLR|ARCSYM|LTYPE|LTEX[12])$/, in: below(1021), why: 'R2007 치수 변수 — AutoCAD는 옛 판에 ACAD_DSTYLE_… 확장 자료로 남긴다(715차 ROADMAP 남음)' },
  { at: /^dimStyles\..*\.DIMTXTDIRECTION$/, in: below(1024), why: '치수 문자 방향(DIMTXTDIRECTION)은 R2010부터' },
  { at: /^blockRecords\..*\.(insertUnits|explodable|scalable)$/, in: below(1021), why: '블록 단위·분해·같은 축척 칸은 R2007부터(옛 판의 확장 자료는 715차 ROADMAP 남음)' },
  { at: /^여러 줄 문자\.backgroundFlags$/, in: (f) => f.ver < 1032, why: '문자 틀(16)은 R2018부터 — AutoCAD는 옛 판에 폴리선과 ACAD_MTEXT_TEXT_BORDERS로 남긴다(715차 ROADMAP 남음)' },
  { at: /^여러 줄 문자\.background(Color|Scale)$/, in: below(1018), why: '배경은 R2004부터 — R2000은 BBRT 확장 자료로(틀이 함께 있으면 만들지 않는다)' },
  // R12
  { at: /^(배치|blockRecords\.|객체 |블록 .*\.(recordHandle|endHandle|description)$|linetypes\.BY(LAYER|BLOCK)\.handle$)/, in: r12, why: 'R12에는 배치·블록 레코드·객체 구역과 ByLayer·ByBlock 선종류 레코드가 없다' },
  { at: /\.(lineweight|ltscale|invisible|reactors|plot)$|^layers\.벽\.description$/, in: r12, why: '선가중치·객체 선종류 축척·숨김·반응자·플롯 여부·도면층 설명은 R13 뒤에 생겼다' },
  { at: /^dimStyles\..*\.DIM(DEC|TDEC|ALTU|ALTTD|LUNIT|DSEP|TOLJ|ATFIT|LWD|LWE|TXSTY|LDRBLK|AZIN|ALTRND|ADEC|AUNIT|FRAC|TMOVE|JUST|SD1|SD2|TZIN|ALTZ|ALTTZ|UPT)$/, in: r12, why: 'R13·R2000에 생긴 치수 변수' },
  { at: /^치수\(.*\.(attachment|lineSpacing(Style|Factor))$/, in: r12, why: '치수 문자 부착·줄 간격은 R13부터' },
  { at: /^linetypes\.(GASLINE|FENCE)\.elements\[1\]\./, in: r12, why: '문자·쉐이프가 든 복합 선종류는 R13부터' },
  { at: /^views\.상세\.renderMode$|^ucs\.기준\.elevation$|^(용지 )?뷰포트\.(ucs|styleSheet|renderMode|flags|clipBoundary)/, in: r12, why: '뷰의 렌더 모드·UCS 고도·뷰포트 UCS·다각형 자르기는 R2000부터(R12 뷰포트는 MVIEW 묶음)' },
  { at: /xdata\[0\]\.items\[\d\]\.code$|\.fontFlags$/, in: r12, why: 'R12에는 1071(긴 정수)이 없어 1070·1040으로 쓴다' },
  { at: (c) => c.got === 'TEXT' || c.got === 'POLYLINE', in: r12, why: '폴리선(LWPOLYLINE → POLYLINE)·타원·스플라인·여러 줄 문자·지시선은 R12 객체로 바꾼다(r12.approximated 등 알림)' },
  { at: /^(구성선|반직선|공차|해치\(.*|MPOLYGON|이미지|마스크|여러 줄)$/, in: r12, why: 'R12에 없는 객체(r12.unsupported 알림)' },
];

const run = (f: Fmt): Cell[] => {
  const full = fullDocument();
  const r = dwg(f) ? writeDwg(full.doc, { version: `AC${f.ver}` as never }) : writeDxf(full.doc, { version: `AC${f.ver}` as never });
  const back = readCadFile(r.data);
  expect(back.warnings, '읽기 경고').toEqual([]);
  return compareDocuments(full, back);
};
const matches = (k: Known, c: Cell, f: Fmt): boolean => k.in(f) && (typeof k.at === 'function' ? k.at(c, f) : k.at.test(c.path));

describe('715차 ① 모든 칸이 저장 왕복에서 그대로', () => {
  const used = new Set<Known>();
  it.each(FORMATS)('$ext AC$ver', (f) => {
    const left = run(f).filter((c) => {
      const hit = KNOWN.filter((k) => matches(k, c, f));
      for (const k of hit) used.add(k);
      return !hit.length;
    });
    const lines = left.map((c) => `${c.path}: ${c.want} → ${c.got}`);
    expect(lines).toEqual([]);
  });
  it('KNOWN 표에 쓰이지 않는 줄이 없다(고친 칸이 표에 남지 않게)', () => {
    expect(KNOWN.filter((k) => !used.has(k)).map((k) => `${String(k.at)} — ${k.why}`)).toEqual([]);
  });
});
