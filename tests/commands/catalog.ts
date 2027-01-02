/**
 * AutoCAD 명령어 사전 쪽(autocad-commands/)의 자료를 만드는 규칙 — 시험(tests/commands/commands.test.ts)이 진짜 시작 길(src/editor.ts startEditor)로
 * 등록된 명령(App.register — 이름·제목·별칭)을 모아 이 규칙으로 site/commands/commands.json·try.json을 짓고, 커밋한 자료와 견준다.
 * 명령이 바뀌면 `npm run update:commands`로 다시 뽑는다(새 명령은 먼저 아래 분류 표에 넣는다).
 *
 * - 분류(GROUPS): 앱 리본(src/app/ui/shell.ts RIBBON)의 탭·패널과 명령을 등록하는 파일 갈래(draw.ts·modify.ts·dimcmds.ts …)로 정했다.
 *   리본 패널이 섞인 곳(홈 › 주석·유틸리티, 뷰 › 팔레트)은 명령마다 그 일의 갈래로, 명령행판(-LAYER 등)은 원래 명령의 갈래로, 이 브라우저·도면 변수
 *   명령(FIELDEVAL·COMPARECOLOR1 …)은 그 기능의 갈래로 넣었다. 「기타」는 없다 — 보이는 명령은 모두 한 갈래에 든다.
 *   표 안의 차례가 쪽의 차례다(자주 쓰는 것부터).
 * - 숨김(HIDDEN): 등록은 되었지만 사전에 싣지 않는 것 — 도움말(F1, src/editor.ts HELP)도 숨기는 앱 안 이름과 이 웹 버전에 없는 변수.
 * - 써 보기(TRY_GROUPS·NO_TRY): 링크로 예제 도면에서 바로 시작해도 되는 명령. 도면 작업 갈래만 되고, 그 안에서도 이 브라우저에 남는 설정을 바꾸는 것·
 *   파일 고르기·내려받기·클립보드·전체 화면·새 도면을 만드는 것·프롬프트 안에서만 쓰는 것은 뺀다. 저장·내보내기·파일·출력·설정·도구·외부 참조·
 *   도면 비교·클립보드 갈래는 통째로 뺀다. 앱(src/app/trycmd.ts)은 자료의 써 보기 목록(try.json)에 든 이름만 주소로 시작한다.
 * - 자주 쓰는 단축키(TOP): 앱 기본 별칭(acad.pgp 자리 — ALIASEDIT의 「기본」)에 있는 것만.
 * - 덧붙임(NOTES): AutoCAD와 다르거나 일부만 되는 것을 앱 README·코드의 사실대로 짧게(모르는 것은 적지 않는다).
 */

/** 갈래(쪽의 차례) — title은 쪽의 제목(사전 열쇠) */
export const CATEGORIES: readonly { id: string; title: string }[] = [
  { id: 'draw', title: '그리기' },
  { id: 'modify', title: '객체 수정' },
  { id: 'hatch', title: '해치' },
  { id: 'text', title: '문자' },
  { id: 'dim', title: '치수' },
  { id: 'leader', title: '지시선' },
  { id: 'table', title: '표' },
  { id: 'block', title: '블록·속성' },
  { id: 'layer', title: '도면층' },
  { id: 'props', title: '특성' },
  { id: 'select', title: '선택·그룹' },
  { id: 'param', title: '파라메트릭' },
  { id: 'annoscale', title: '주석 축척' },
  { id: 'view', title: '뷰' },
  { id: 'inquiry', title: '조회·측정' },
  { id: 'layout', title: '배치·뷰포트' },
  { id: 'edit', title: '명령 취소·클립보드' },
  { id: 'draft', title: '제도 설정' },
  { id: 'xref', title: '외부 참조·이미지' },
  { id: 'plot', title: '출력·내보내기' },
  { id: 'file', title: '파일' },
  { id: 'compare', title: '도면 비교' },
  { id: 'tools', title: '도구·자동화' },
  { id: 'settings', title: '설정' },
];

/** 갈래마다 명령(등록 이름 그대로, 쪽의 차례) */
export const GROUPS: Readonly<Record<string, string>> = {
  draw: 'LINE PLINE CIRCLE ARC RECTANG POLYGON ELLIPSE SPLINE POINT XLINE RAY DONUT REVCLOUD WIPEOUT REGION BOUNDARY -BOUNDARY DIVIDE MEASURE MLINE MLSTYLE MLEDIT -MLEDIT SOLID HELIX SKETCH 3DPOLY 3DFACE TRACE BREAKLINE',
  modify:
    'ERASE OOPS MOVE COPY COPYM ROTATE SCALE MIRROR OFFSET OFFSETGAPTYPE EXOFFSET TRIM EXTRIM EXTEND BREAK BREAKATPOINT LENGTHEN STRETCH FILLET CHAMFER BLEND JOIN EXPLODE ALIGN REVERSE OVERKILL -OVERKILL MOCORO FLATTEN PEDIT MPEDIT SPLINEDIT ARRAY -ARRAY ARRAYRECT ARRAYPOLAR ARRAYPATH ARRAYCLASSIC ARRAYEDIT ARRAYCLOSE ARRAYASSOCIATIVITY UNION SUBTRACT INTERSECT DRAWORDER TEXTTOFRONT HATCHTOBACK CDORDER IMAGEFRAME WIPEOUTFRAME',
  hatch: 'HATCH -HATCH GRADIENT HATCHEDIT -HATCHEDIT HATCHGENERATEBOUNDARY HATCHSETBOUNDARY HATCHSETORIGIN',
  text: 'TEXT MTEXT TEXTEDIT STYLE -STYLE FIND SCALETEXT JUSTIFYTEXT TXT2MTXT TEXTALIGN ARCTEXT TCASE -TCASE TCOUNT TORIENT TEXTFIT TEXTMASK TEXTUNMASK TCIRCLE TXTEXP QTEXT QTEXTMODE FIELD UPDATEFIELD FIELDEVAL FIELDDISPLAY',
  dim: 'DIM DIMLINEAR DIMALIGNED DIMHORIZONTAL DIMVERTICAL DIMANGULAR DIMRADIUS DIMDIAMETER DIMARC DIMORDINATE DIMJOGGED DIMJOGLINE DIMCONTINUE DIMBASELINE QDIM PLANDIM DIMSPACE DIMBREAK DIMEDIT DIMTEDIT DIMOVERRIDE AIDIMFLIPARROW DIMSTYLE -DIMSTYLE DIMEX DIMIM DIMLIST DIMINSPECT -DIMINSPECT DIMASSOC DIMDISASSOCIATE DIMREASSOCIATE DIMREGEN TOLERANCE CENTERMARK CENTERLINE DIMCENTER',
  leader: 'MLEADER QLEADER LEADER MLEADEREDIT MLEADERALIGN MLEADERCOLLECT MLEADERSTYLE',
  table: 'TABLE TABLEDIT TABLECELL TABLESTYLE CTABLESTYLE MATCHCELL TABLEEXPORT TINSERT COUNTTABLE',
  block:
    'TITLESET WORDSET CHECKSET QTYSET SHEETLIST SENDSET BLOCK -BLOCK INSERT -INSERT MINSERT WBLOCK -WBLOCK BEDIT BCLOSE BSAVE BTESTBLOCK BPARAMETER BACTION BACTIONTOOL BCPARAMETER BVSTATE BVHIDE BVSHOW BLOOKUPTABLE DYNPROPS -DYNPROPS RESETBLOCK BLOCKREPLACE BURST BCOUNT COUNT NCOPY ATTDEF EATTEDIT -ATTEDIT ATTIPEDIT GATTE BATTMAN ATTSYNC ATTREDEF ATTDISP ATTOUT ATTIN ATTEXT -ATTEXT ATTNUMBER DATAEXTRACTION BLOCKSPALETTE BLOCKSPALETTECLOSE BASE',
  layer: 'LAYER -LAYER CLASSICLAYER LAYERCLOSE LAYOFF LAYON LAYFRZ LAYTHW LAYISO LAYUNISO LAYLCK LAYULK LAYCUR LAYMCUR LAYMCH LAYMRG LAYDEL LAYWALK LAYTRANS COPYTOLAYER LAYERP LAYERPMODE LAYERSTATE -LAYERSTATE FILTERS SETBYLAYER SETBYLAYERMODE',
  props: 'PROPERTIES QUICKPROPERTIES QPMODE CHPROP CHANGE MATCHPROP COLOR LINETYPE -LINETYPE LTSCALE CELTSCALE PSLTSCALE MSLTSCALE LWDISPLAY DDPTYPE TRANSPARENCYDISPLAY ELEV MKLTYPE',
  select: 'SELECT SELECTALL QSELECT SELECTSIMILAR FILTER SSX GETSEL ADDSELECTED SELECTIONCYCLING GROUP UNGROUP GROUPEDIT PICKSTYLE ISOLATEOBJECTS HIDEOBJECTS UNISOLATEOBJECTS',
  param: 'GEOMCONSTRAINT GCHORIZONTAL GCVERTICAL GCPERPENDICULAR GCPARALLEL GCTANGENT GCSMOOTH GCCOINCIDENT GCCONCENTRIC GCCOLLINEAR GCSYMMETRIC GCEQUAL GCFIX AUTOCONSTRAIN DELCONSTRAINT CONSTRAINTBAR DCDISPLAY DIMCONSTRAINT DCLINEAR DCHORIZONTAL DCVERTICAL DCALIGNED DCANGULAR DCRADIUS DCDIAMETER PARAMETERS',
  annoscale: 'CANNOSCALE CANNOSCALEVALUE SCALELISTEDIT -SCALELISTEDIT OBJECTSCALE -OBJECTSCALE AIOBJECTSCALEADD AIOBJECTSCALEREMOVE ANNORESET ANNOUPDATE ANNOALLVISIBLE ANNOAUTOSCALE HIDEXREFSCALES',
  view: 'ZOOM ZOOMEXTENTS ZOOMPREVIOUS PAN REGEN REDRAW VIEW -VIEW VPORTS -VPORTS PLAN VIEWRES UCS UCSICON UCSMAN FILL FILLMODE DRAGMODE DRAG BACKGROUND FULLSCREEN CLEANSCREENOFF VIEWLINK',
  inquiry: 'DIST MEASUREGEOM MEASUREMODE MEASUREANGLE AREA ROOMAREAS AREABASIS LAYERQTY RUNQTY SYMBOLCOUNT CIRCUITS ROOMLIGHT COVERAGE PARKING STAIR ROOMELEV TILELAYOUT CEILLAYOUT TERRAIN SEWER REBAR FRAMEQTY STEELQTY WALLQTY SLABQTY ROOFQTY COATQTY PAVEQTY BILLQTY POINTSET MASSPROP ID LIST DBLIST XLIST XDLIST STATUS TIME DWGINFO DWGPROPS CAL QUICKCALC',
  layout: 'MODEL LAYOUT LAYOUTMOVE LAYOUTWIZARD LAYOUTSET MVIEW MSPACE PSPACE CHSPACE VPCLIP VPLAYER LAYVPI VPMAX VPMIN VPMAXPREV VPMAXNEXT VPSCALE VPSYNC MVSETUP EXPORTLAYOUT',
  edit: 'U UNDO REDO MULTIPLE COPYCLIP CUTCLIP COPYBASE PASTECLIP PASTEORIG PASTEBLOCK PASTESPEC',
  draft: 'GRID SNAP ORTHO OSNAP -OSNAP DSETTINGS ISODRAFT ISOPLANE SNAPSTYL SNAPISOPAIR LIMITS',
  xref: 'EXTERNALREFERENCES CLASSICXREF -XREF XATTACH XBIND -XBIND XOPEN BLOCKTOXREF XCLIP CLIP REFEDIT REFSET REFCLOSE XFADECTL IMAGEATTACH -IMAGE IMAGECLIP IMAGEADJUST -IMAGEADJUST IMAGEQUALITY TRANSPARENCY PDFATTACH PDFCLIP PDFADJUST PDFLAYERS',
  plot: 'PLOT -PLOT PREVIEW PUBLISH PAGESETUP PSETUPIN -PSETUPIN PLOTSTAMP PLOTSTYLE CONVERTCTB CONVERTPSTYLES EXPORT PNGOUT JPGOUT BMPOUT SVGOUT WMFOUT IFCEXPORT',
  file: 'NEW OPEN QSAVE SAVEAS SAVEALL CLOSE CLOSEALL QQUIT REVERT RECOVER AUDIT PURGE -PURGE RENAME -RENAME DRAWINGRECOVERY DRAWINGRECOVERYHIDE AUTOSAVENOW SAVETIME IMPORT PDFIMPORT ETRANSMIT REDIR',
  compare:
    'COMPARE -COMPARE COMPAREINFO COMPARELIST COMPARESET COMPAREIMPORT COMPAREEXPORT COMPARECLOSE COMPARECOLOR1 COMPARECOLOR2 COMPARECOLORCOMMON COMPAREFRONT COMPAREHATCH COMPARETEXT COMPAREPROPS COMPARETOLERANCE COMPARERCSHAPE COMPARERCMARGIN COMPARESHOW1 COMPARESHOW2 COMPARESHOWCOMMON COMPARESHOWRC XCOMPARE XCOMPARECLOSE XCOMPARERCNEXT XCOMPARERCPREV XCOMPAREENABLE XCOMPARECOLORMODE',
  tools: 'SCRIPT RSCRIPT RESUME DELAY CMDECHO FILEDIA CMDDIA APPLOAD ADCENTER ADCCLOSE ADCADD HYPERLINK -HYPERLINK HYPERLINKOPEN HYPERLINKOPTIONS SHOWURLS STANDARDS CHECKSTANDARDS UNDEFINE REDEFINE HELP ABOUT',
  settings: 'OPTIONS DDGRIPS DDSELECT UNITS -UNITS SETVAR SYSVDLG ALIASEDIT COLORTHEME SHXFONTS',
};

/** 사전에 싣지 않는 등록 이름과 까닭 */
export const HIDDEN: Readonly<Record<string, string>> = {
  // 도움말(F1, src/editor.ts HELP)도 숨기는 앱 안 이름: 리본·보기 모드 단추가 부르는 한 걸음 확대·축소와 빠른 측정·반지름·부피 재기, 그립 메뉴가 부르는 그립 편집
  ZOOMIN: '앱 안 이름',
  ZOOMOUT: '앱 안 이름',
  MEASURERADIUS: '앱 안 이름',
  MEASUREVOLUME: '앱 안 이름',
  MEASUREQUICK: '앱 안 이름',
  GRIPEDIT: '앱 안 이름',
  // 제목이 「(이 웹 버전에는 없음)」 — 부르면 쓸 수 없다고만 알린다(src/app/xcompare.ts)
  XCOMPAREBAKPATH: '이 웹 버전에는 없음',
  XCOMPAREBAKSIZE: '이 웹 버전에는 없음',
};

/** 써 보기를 다는 갈래(도면 작업). 나머지 갈래(클립보드·제도 설정·외부 참조·출력·파일·도면 비교·도구·설정)는 통째로 뺀다 */
export const TRY_GROUPS: ReadonlySet<string> = new Set(['draw', 'modify', 'hatch', 'text', 'dim', 'leader', 'table', 'block', 'layer', 'props', 'select', 'param', 'annoscale', 'view', 'inquiry', 'layout']);

const BROWSER_PREF = '이 브라우저에 남는 설정을 바꾼다';
/** 써 보기 갈래 안에서 빼는 명령과 까닭 */
export const NO_TRY: Readonly<Record<string, string>> = {
  OFFSETGAPTYPE: BROWSER_PREF,
  ARRAYASSOCIATIVITY: BROWSER_PREF,
  // 639차: FIELDEVAL은 이제 도면 변수(DICTIONARYVAR) — 써 보기에서 빼는 까닭은 그림이 바뀌지 않음
  FIELDEVAL: '필드를 언제 다시 계산할지만 정한다(그림이 바뀌지 않음)',
  MEASUREMODE: '측정을 어느 옵션으로 시작할지만 정한다(그림이 바뀌지 않음)',
  FIELDDISPLAY: BROWSER_PREF,
  LAYERPMODE: BROWSER_PREF,
  SETBYLAYERMODE: BROWSER_PREF,
  QPMODE: BROWSER_PREF,
  TRANSPARENCYDISPLAY: BROWSER_PREF,
  PICKSTYLE: BROWSER_PREF,
  SELECTIONCYCLING: BROWSER_PREF,
  ANNOAUTOSCALE: BROWSER_PREF,
  HIDEXREFSCALES: BROWSER_PREF,
  QUICKCALC: '계산 기록을 이 브라우저에 남긴다',
  DIMEX: '파일 내려받기',
  DIMIM: '파일 고르기',
  TABLEEXPORT: '파일 내려받기',
  WBLOCK: '파일 내려받기',
  '-WBLOCK': '파일 내려받기',
  ATTOUT: '파일 내려받기',
  ATTIN: '파일 고르기',
  ATTEXT: '파일 고르기·내려받기',
  '-ATTEXT': '파일 고르기·내려받기',
  DATAEXTRACTION: 'CSV 내려받기',
  ROOMAREAS: 'CSV 내려받기',
  AREABASIS: 'CSV · PDF 내려받기',
  POINTSET: 'CSV · 엑셀 내려받기',
  RUNQTY: 'CSV · 엑셀 내려받기',
  PARKING: 'CSV · 엑셀 내려받기',
  SYMBOLCOUNT: 'CSV · 엑셀 · 기호 파일 내려받기',
  TERRAIN: 'CSV · 엑셀 내려받기',
  LAYERQTY: 'CSV 내려받기',
  MKLTYPE: '파일 내려받기',
  LAYTRANS: '표준 파일 고르기·내려받기',
  FILTERS: '이 도면의 도면층 필터를 지운다',
  FULLSCREEN: '전체 화면',
  CLEANSCREENOFF: '전체 화면',
  VIEWLINK: '클립보드',
  DRAG: '다른 명령의 프롬프트 안에서만 쓴다',
  EXPORTLAYOUT: '새 도면을 만든다',
};

/** 자주 쓰는 단축키(쪽 맨 위 요약 — 기본 별칭 → 명령) */
export const TOP: readonly string[] = 'L PL C A REC H M CO RO SC MI O TR EX F CHA X E J S AR DLI DT MT LA MA B I Z DI'.split(' ');

const OPENCAD_ONLY = 'OpenCAD에만 있는 명령입니다.';
const EXPRESS = 'AutoCAD에서는 Express Tools 명령입니다.';
/**
 * 덧붙임: AutoCAD와 다르거나 일부만 되는 것(README·코드의 사실).
 * - OpenCAD에만 있는 명령: AutoCAD에 같은 이름의 명령이 없는 것(범위·이전 줌과 각도 재기, 배경색, 도면 정보, 보기 링크, SHX 글꼴 불러오기, SVG 내보내기, 전체 화면)
 * - Express Tools: 앱 리본의 Express Tools 탭(src/app/ui/shell.ts)에 있는 명령과 제목에 (Express)를 단 명령
 */
export const NOTES: Readonly<Record<string, string>> = {
  ZOOMEXTENTS: OPENCAD_ONLY,
  ZOOMPREVIOUS: OPENCAD_ONLY,
  MEASUREANGLE: OPENCAD_ONLY,
  ROOMAREAS: OPENCAD_ONLY,
  AREABASIS: OPENCAD_ONLY,
  POINTSET: OPENCAD_ONLY,
  RUNQTY: OPENCAD_ONLY,
  SYMBOLCOUNT: OPENCAD_ONLY,
  PARKING: OPENCAD_ONLY,
  STAIR: OPENCAD_ONLY,
  SEWER: OPENCAD_ONLY,
  REBAR: OPENCAD_ONLY,
  FRAMEQTY: OPENCAD_ONLY,
  STEELQTY: OPENCAD_ONLY,
  WALLQTY: OPENCAD_ONLY,
  SLABQTY: OPENCAD_ONLY,
  ROOFQTY: OPENCAD_ONLY,
  PAVEQTY: OPENCAD_ONLY,
  COATQTY: OPENCAD_ONLY,
  CEILLAYOUT: OPENCAD_ONLY,
  ATTNUMBER: OPENCAD_ONLY,
  BILLQTY: OPENCAD_ONLY,
  IFCEXPORT: OPENCAD_ONLY,
  ROOMELEV: OPENCAD_ONLY,
  TILELAYOUT: OPENCAD_ONLY,
  CIRCUITS: OPENCAD_ONLY,
  ROOMLIGHT: OPENCAD_ONLY,
  COVERAGE: OPENCAD_ONLY,
  TERRAIN: OPENCAD_ONLY,
  LAYERQTY: OPENCAD_ONLY,
  COMPARELIST: OPENCAD_ONLY,
  COMPARESET: OPENCAD_ONLY,
  TITLESET: OPENCAD_ONLY,
  WORDSET: OPENCAD_ONLY,
  LAYOUTSET: OPENCAD_ONLY,
  PLANDIM: OPENCAD_ONLY,
  CHECKSET: OPENCAD_ONLY,
  QTYSET: OPENCAD_ONLY,
  SHEETLIST: OPENCAD_ONLY,
  SENDSET: OPENCAD_ONLY,
  BACKGROUND: OPENCAD_ONLY,
  DWGINFO: OPENCAD_ONLY,
  VIEWLINK: OPENCAD_ONLY,
  SHXFONTS: OPENCAD_ONLY,
  SVGOUT: OPENCAD_ONLY,
  FULLSCREEN: OPENCAD_ONLY,
  ...Object.fromEntries(
    'TCASE TCOUNT TORIENT TEXTFIT TEXTMASK TEXTUNMASK TCIRCLE TXTEXP GATTE NCOPY XLIST MPEDIT EXOFFSET BREAKLINE FLATTEN SSX GETSEL CDORDER MKLTYPE SHOWURLS REDIR XDLIST QQUIT REVERT'
      .split(' ')
      .map((n) => [n, EXPRESS]),
  ),
  // README 「EXPLODE는 … 3D 솔리드·바디는 ACIS 형상을 새로 만들어야 해서 분해하지 않습니다」
  EXPLODE: '3D 솔리드·바디는 분해하지 않습니다.',
  // README 「출력: 플롯(용지·축척·흑백·회색조, 선가중치, 미리보기, 간격띄우기·매수·브라우저 인쇄)」 — 프린터 드라이버 대신 PDF·브라우저 인쇄
  PLOT: 'PDF 파일이나 브라우저 인쇄로 출력합니다.',
  // 다른 이름으로 저장 형식 목록(src/app/save.ts SAVE_TYPES — DWG R2007은 없다, 같은 형식 저장은 R2004로)
  SAVEAS: 'DWG 2000~2018과 DXF R12~2018 형식으로 저장합니다. DWG 2007 형식으로는 저장하지 않습니다.',
  // README 「전자 전송(ETRANSMIT, 도면과 참조 파일을 zip으로)」
  ETRANSMIT: '도면과 참조 파일을 ZIP 파일로 내려받습니다.',
};

/** 등록된 명령 하나(시험이 App.commands·aliasEntries에서 모은다) */
export interface Registered {
  name: string;
  title: string;
  /** 기본 별칭(대문자) */
  aliases: string[];
}

export interface CommandEntry {
  name: string;
  title: string;
  aliases: string[];
  try: boolean;
  note?: string;
}

export interface CommandData {
  /** 실린 명령 수 */
  count: number;
  /** 써 보기 가능 수 */
  tryCount: number;
  top: { alias: string; name: string }[];
  categories: { id: string; title: string; commands: CommandEntry[] }[];
}

/** 앱에 등록된 명령(이름·제목)과 기본 별칭(App.commands·aliasEntries — 사용자 별칭을 되살리기 전 표) */
export function registeredCommands(app: { commands: ReadonlyMap<string, { name: string; title: string }>; aliasEntries(): [string, string][] }): Registered[] {
  const aliases = app.aliasEntries();
  return [...app.commands.values()].map((c) => ({ name: c.name, title: c.title, aliases: aliases.filter(([, n]) => n === c.name.toUpperCase()).map(([a]) => a) }));
}

/** 별칭 차례: 짧은 것부터, 같은 길이는 글자 차례 */
const aliasOrder = (a: string, b: string) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);

/** 갈래 표를 이름 → 갈래로 */
export function groupOf(): Map<string, string> {
  const m = new Map<string, string>();
  for (const [id, names] of Object.entries(GROUPS)) for (const n of names.split(' ')) m.set(n, id);
  return m;
}

/** 등록된 명령 → 쪽 자료. 분류 표에 없는 이름·표에만 있는 이름은 던진다(시험이 먼저 견주어 알린다) */
export function buildCommandData(registered: readonly Registered[]): CommandData {
  const byName = new Map(registered.map((r) => [r.name, r]));
  const aliasTo = new Map<string, string>();
  for (const r of registered) for (const a of r.aliases) aliasTo.set(a, r.name);
  const categories = CATEGORIES.map(({ id, title }) => ({
    id,
    title,
    commands: GROUPS[id]!.split(' ').map((name): CommandEntry => {
      const r = byName.get(name);
      if (!r) throw new Error(`분류 표의 ${name}이(가) 등록된 명령에 없다`);
      const e: CommandEntry = { name, title: r.title, aliases: [...r.aliases].sort(aliasOrder), try: TRY_GROUPS.has(id) && !(name in NO_TRY) };
      if (NOTES[name]) e.note = NOTES[name];
      return e;
    }),
  }));
  const all = categories.flatMap((c) => c.commands);
  return {
    count: all.length,
    tryCount: all.filter((c) => c.try).length,
    top: TOP.map((alias) => {
      const name = aliasTo.get(alias);
      if (!name) throw new Error(`자주 쓰는 단축키 ${alias}이(가) 기본 별칭에 없다`);
      return { alias, name };
    }),
    categories,
  };
}

/** commands.json 글: 명령 하나·단축키 하나가 한 줄(바뀐 명령만 줄 차이로 보이게) */
export function serializeCommandData(data: CommandData): string {
  const j = (v: unknown) => JSON.stringify(v);
  const lines = ['{', `  "count": ${data.count},`, `  "tryCount": ${data.tryCount},`, '  "top": ['];
  data.top.forEach((t, i) => lines.push(`    ${j(t)}${i < data.top.length - 1 ? ',' : ''}`));
  lines.push('  ],', '  "categories": [');
  data.categories.forEach((c, i) => {
    lines.push(`    { "id": ${j(c.id)}, "title": ${j(c.title)}, "commands": [`);
    c.commands.forEach((x, k) => lines.push(`      ${j(x)}${k < c.commands.length - 1 ? ',' : ''}`));
    lines.push(`    ] }${i < data.categories.length - 1 ? ',' : ''}`);
  });
  lines.push('  ]', '}');
  return `${lines.join('\n')}\n`;
}

/** 앱이 주소로 시작해도 되는 이름(try.json — 글자 차례) */
export function tryNames(data: CommandData): string[] {
  return data.categories
    .flatMap((c) => c.commands)
    .filter((c) => c.try)
    .map((c) => c.name)
    .sort();
}
