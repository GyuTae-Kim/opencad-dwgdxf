/**
 * 치수 스타일 관리자: DIMSTYLE(D, DST, DDIM, DIMSTY)
 * 한 대화상자 안의 스타일 목록(모든·사용 중인 스타일, 현재 스타일 아래 <스타일 재지정>)·미리보기·설명과
 * 현재로 설정·새로 만들기·수정·재지정·비교. 목록의 오른쪽 클릭(또는 F2·Delete)으로 이름 바꾸기·삭제,
 * <스타일 재지정>은 현재 스타일에 저장·이름 바꾸기(새 스타일)·삭제.
 * 수정·새 스타일·재지정 대화상자는 선·기호 및 화살표·문자·맞춤·1차 단위·대체 단위·공차 7탭이 한 대화상자 안에 있고
 * 값을 바꾸면 미리보기가 따라간다. 스타일을 고치면 그 스타일을 쓰는 치수를 다시 만든다.
 * 재지정은 머리말 치수 변수(AutoCAD가 재지정을 두는 자리)에 두고, 새 치수(dimcmds.addDimension)가 그 값을 재지정으로 지닌다.
 * 탭 이름과 항목은 AutoCAD 2026 한국어판의 "치수 스타일 수정" 대화상자를 따른다.
 */
import { DIM_VAR_DEFAULTS } from '../core/dimvars';
import type { CadDocument, DimStyle, DimensionEntity, Entity, HeaderValue } from '../core/model';
import { tableKey } from '../core/model';
import { createLinearDimension, createRadialDimension, generateDimensionGeometry } from '../edit/dim';
import { DIM_VAR_BY_NAME, type Overrides } from '../edit/annot/override';
import type { EditOp } from '../edit/session';
import { hintOnce, modifyOp } from '../edit/session';
import type { App } from './app';
import { drawGeometry } from './blockpreview';
import { dimensionBlockOps } from './dimcmds';
import type { DocState } from './docstate';
import { ask, dialog, form, guardKeys, h, parseDecimal, showMenu, tabKeyTarget, toast } from './ui/dom';
import { xrefEditError, xrefNameError } from '../edit/util/xrefname';
import { ft } from './filetext';
import { uiFill, uiText } from './i18n-text';
import { annotativeFlag, withAnnotativeFlag } from '../edit/annoscale/xdata';

type Opt = { value: string; label: string };
interface VarField {
  v: string;
  label: string;
  kind: 'num' | 'int' | 'angle' | 'check' | 'select' | 'text' | 'style' | 'arrow' | 'color' | 'lw';
  options?: Opt[];
  /**
   * 음수도 받는 숫자 칸(288차 — DIMCEN 음수 = 중심선, DIMLFAC 음수 = 도면 공간 치수에서만, DIMTP·DIMTM 부호 있는 공차). 선가중치(lw — −1 도면층별·−2 블록별·
   * −3 기본값)도 같다. 숫자 칸은 휴대폰·태블릿에 소수 자판(inputmode="decimal")을 띄우는데 그 자판은 음수 기호를 약속하지 않아 이 칸들에는 두지 않는다
   */
  signed?: true;
  /** 정수 칸의 아래 한도(없으면 0). DIMADEC −1 = 1차 단위 정밀도(DIMDEC)를 따름(499차 — Autodesk 도움말 DIMADEC −1~8) */
  min?: number;
}

const ARROWS: Opt[] = [
  { value: '', label: '닫고 채움' },
  { value: '_CLOSEDBLANK', label: '닫힌 공백' },
  { value: '_CLOSED', label: '닫힘' },
  { value: '_DOT', label: '점' },
  { value: '_ARCHTICK', label: '건축 눈금' },
  { value: '_OBLIQUE', label: '기울기' },
  { value: '_OPEN', label: '열기' },
  { value: '_ORIGIN', label: '원점 표시기' },
  { value: '_OPEN90', label: '직각' },
  { value: '_OPEN30', label: '열린 30도' },
  { value: '_DOTSMALL', label: '작은 점' },
  { value: '_DOTBLANK', label: '공백 점' },
  { value: '_SMALL', label: '작은 표식' },
  { value: '_BOXBLANK', label: '상자' },
  { value: '_BOXFILLED', label: '채워진 상자' },
  { value: '_DATUMBLANK', label: '데이텀 삼각형' },
  { value: '_DATUMFILLED', label: '채워진 데이텀 삼각형' },
  { value: '_INTEGRAL', label: '적분' },
  { value: '_NONE', label: '없음' },
];

/**
 * 맞춤 탭 이름(119차): 한국어 글은 스플라인·폴리선 맞춤과 같은 "맞춤"이지만 중국어판 탭 이름이 调整(스플라인 맞춤은 拟合)이라
 * 끝에 보이지 않는 U+2060을 붙여 언어 사전 열쇠를 가른다(116차 CLIP "자르기"와 같은 방식 — 한국어 화면 글은 그대로)
 */
const FIT_TAB = '맞춤\u{2060}';

const TABS: [string, VarField[]][] = [
  [
    '선',
    [
      { v: 'DIMCLRD', label: '치수선 색상(ACI, 0 블록별·256 도면층별)', kind: 'color' },
      { v: 'DIMLWD', label: '치수선 선가중치(mm, -1 도면층별·-2 블록별)', kind: 'lw' },
      { v: 'DIMDLE', label: '눈금 너머로 연장', kind: 'num' },
      { v: 'DIMDLI', label: '기준선 간격', kind: 'num' },
      { v: 'DIMSD1', label: '치수선 1 억제', kind: 'check' },
      { v: 'DIMSD2', label: '치수선 2 억제', kind: 'check' },
      { v: 'DIMCLRE', label: '치수보조선 색상', kind: 'color' },
      { v: 'DIMLWE', label: '치수보조선 선가중치(mm)', kind: 'lw' },
      { v: 'DIMSE1', label: '치수보조선 1 억제', kind: 'check' },
      { v: 'DIMSE2', label: '치수보조선 2 억제', kind: 'check' },
      { v: 'DIMEXE', label: '치수선 너머로 연장', kind: 'num' },
      { v: 'DIMEXO', label: '원점에서 간격띄우기', kind: 'num' },
      { v: 'DIMFXLON', label: '고정 길이 치수보조선', kind: 'check' },
      { v: 'DIMFXL', label: '고정 길이', kind: 'num' },
    ],
  ],
  [
    '기호 및 화살표',
    [
      { v: 'DIMBLK1', label: '첫 번째 화살촉', kind: 'arrow' },
      { v: 'DIMBLK2', label: '두 번째 화살촉', kind: 'arrow' },
      { v: 'DIMLDRBLK', label: '지시선 화살촉', kind: 'arrow' },
      { v: 'DIMASZ', label: '화살표 크기', kind: 'num' },
      { v: 'DIMTSZ', label: '눈금 크기(0이면 화살촉)', kind: 'num' },
      { v: 'DIMCEN', label: '중심 표식(양수 표식, 음수 선, 0 없음)', kind: 'num', signed: true },
      {
        v: 'DIMARCSYM',
        label: '호 길이 기호',
        kind: 'select',
        options: [
          { value: '0', label: '앞의 치수 문자' },
          { value: '1', label: '위의 치수 문자' },
          { value: '2', label: '없음' },
        ],
      },
      { v: 'DIMJOGANG', label: '꺾기 각도(도)', kind: 'angle' },
    ],
  ],
  [
    '문자',
    [
      { v: 'DIMTXSTY', label: '문자 스타일', kind: 'style' },
      { v: 'DIMCLRT', label: '문자 색상', kind: 'color' },
      {
        v: 'DIMTFILL',
        label: '채우기 색상',
        kind: 'select',
        options: [
          { value: '0', label: '없음' },
          { value: '1', label: '배경' },
          { value: '2', label: '색상 지정(DIMTFILLCLR)' },
        ],
      },
      { v: 'DIMTFILLCLR', label: '채우기 색상 번호', kind: 'color' },
      { v: 'DIMTXT', label: '문자 높이', kind: 'num' },
      {
        v: 'DIMTAD',
        label: '수직 배치',
        kind: 'select',
        options: [
          { value: '0', label: '중심' },
          { value: '1', label: '위' },
          { value: '2', label: '외부' },
          { value: '3', label: 'JIS' },
          { value: '4', label: '아래' },
        ],
      },
      {
        v: 'DIMJUST',
        label: '수평 배치',
        kind: 'select',
        options: [
          { value: '0', label: '중심' },
          { value: '1', label: '치수보조선 1에' },
          { value: '2', label: '치수보조선 2에' },
          { value: '3', label: '치수보조선 1 너머' },
          { value: '4', label: '치수보조선 2 너머' },
        ],
      },
      { v: 'DIMGAP', label: '치수선에서 간격띄우기', kind: 'num' },
      { v: 'DIMTIH', label: '치수보조선 안쪽 문자 수평', kind: 'check' },
      { v: 'DIMTOH', label: '치수보조선 바깥쪽 문자 수평', kind: 'check' },
    ],
  ],
  [
    FIT_TAB,
    [
      {
        v: 'DIMATFIT',
        label: '맞춤 옵션(공간이 모자랄 때 밖으로)',
        kind: 'select',
        options: [
          { value: '3', label: '문자 또는 화살표(최대로 맞춤)' },
          { value: '1', label: '화살표' },
          { value: '2', label: '문자' },
          { value: '0', label: '문자와 화살표 모두' },
        ],
      },
      { v: 'DIMTIX', label: '항상 치수보조선 사이에 문자 유지', kind: 'check' },
      { v: 'DIMSOXD', label: '화살표가 맞지 않으면 억제', kind: 'check' },
      {
        v: 'DIMTMOVE',
        label: '문자가 기본 위치에 있지 않을 때',
        kind: 'select',
        options: [
          { value: '0', label: '치수선 옆에 배치' },
          { value: '1', label: '치수선 위, 지시선 사용' },
          { value: '2', label: '치수선 위, 지시선 없음' },
        ],
      },
      { v: 'DIMSCALE', label: '전체 축척 사용', kind: 'num' },
      { v: 'DIMTOFL', label: '치수보조선 사이에 치수선 그리기', kind: 'check' },
      { v: 'DIMUPT', label: '수동으로 문자 배치', kind: 'check' },
    ],
  ],
  [
    '1차 단위',
    [
      {
        v: 'DIMLUNIT',
        label: '단위 형식',
        kind: 'select',
        options: [
          { value: '1', label: '과학' },
          { value: '2', label: '십진' },
          { value: '3', label: '공학' },
          { value: '4', label: '건축' },
          { value: '5', label: '분수' },
          { value: '6', label: 'Windows 바탕 화면' },
        ],
      },
      { v: 'DIMDEC', label: '정밀도(소수 자릿수)', kind: 'int' },
      {
        v: 'DIMFRAC',
        label: '분수 형식',
        kind: 'select',
        options: [
          { value: '0', label: '수평' },
          { value: '1', label: '대각선' },
          { value: '2', label: '스택되지 않음' },
        ],
      },
      {
        v: 'DIMDSEP',
        label: '소수 구분 기호',
        kind: 'select',
        options: [
          { value: '46', label: "'.' (마침표)" },
          { value: '44', label: "',' (쉼표)" },
          { value: '32', label: "' ' (공백)" },
        ],
      },
      { v: 'DIMRND', label: '반올림', kind: 'num' },
      { v: 'DIMPOST', label: '머리말·꼬리말(<>가 값 자리)', kind: 'text' },
      { v: 'DIMLFAC', label: '측정 축척 비율', kind: 'num', signed: true },
      { v: 'DIMZIN', label: '0 억제(DIMZIN: 4 선행, 8 후행, 12 둘 다)', kind: 'int' },
      {
        v: 'DIMAUNIT',
        label: '각도 단위 형식',
        kind: 'select',
        options: [
          { value: '0', label: '십진 도수' },
          { value: '1', label: '도/분/초' },
          { value: '2', label: '그라디안' },
          { value: '3', label: '라디안' },
        ],
      },
      { v: 'DIMADEC', label: '각도 정밀도', kind: 'int', signed: true, min: -1 },
    ],
  ],
  [
    '대체 단위',
    [
      { v: 'DIMALT', label: '대체 단위 표시', kind: 'check' },
      // 752차: 형식·반올림·0 억제 칸(값은 전부터 치수 글에 쓰였다). 차례는 도움말의 대체 단위 탭
      {
        v: 'DIMALTU',
        label: '대체 단위 형식',
        kind: 'select',
        options: [
          { value: '1', label: '과학' },
          { value: '2', label: '십진' },
          { value: '3', label: '공학' },
          { value: '4', label: '건축 스택' },
          { value: '5', label: '분수 스택' },
          { value: '6', label: '건축' },
          { value: '7', label: '분수' },
          { value: '8', label: 'Windows 바탕 화면' },
        ],
      },
      { v: 'DIMALTD', label: '대체 단위 정밀도', kind: 'int' },
      { v: 'DIMALTF', label: '대체 단위 승수', kind: 'num' },
      { v: 'DIMALTRND', label: '대체 단위 반올림', kind: 'num' },
      { v: 'DIMAPOST', label: '대체 단위 머리말·꼬리말([]가 값 자리)', kind: 'text' },
      { v: 'DIMALTZ', label: '대체 단위 0 억제(DIMALTZ: 4 선행, 8 후행, 12 둘 다)', kind: 'int' },
    ],
  ],
  [
    '공차',
    [
      {
        v: 'DIMTOL',
        label: '공차 형식',
        kind: 'select',
        options: [
          { value: '0', label: '없음' },
          { value: '1', label: '대칭·편차' },
        ],
      },
      { v: 'DIMLIM', label: '한계 치수', kind: 'check' },
      { v: 'DIMTP', label: '위 값', kind: 'num', signed: true },
      { v: 'DIMTM', label: '아래 값', kind: 'num', signed: true },
      { v: 'DIMTDEC', label: '공차 정밀도', kind: 'int' },
      { v: 'DIMTFAC', label: '높이 축척', kind: 'num' },
      {
        v: 'DIMTOLJ',
        label: '수직 위치',
        kind: 'select',
        options: [
          { value: '0', label: '아래' },
          { value: '1', label: '중간' },
          { value: '2', label: '위' },
        ],
      },
      { v: 'DIMTZIN', label: '공차 0 억제(DIMTZIN: 4 선행, 8 후행, 12 둘 다)', kind: 'int' },
      { v: 'DIMALTTD', label: '대체 단위 공차 정밀도', kind: 'int' },
      { v: 'DIMALTTZ', label: '대체 단위 공차 0 억제(DIMALTTZ: 4 선행, 8 후행, 12 둘 다)', kind: 'int' },
    ],
  ],
];


type Vars = Record<string, number | string>;

/** 스타일의 변수(없는 것은 기본값) */
export function styleVars(s: DimStyle | undefined): Vars {
  return { ...DIM_VAR_DEFAULTS, ...(s?.vars ?? {}) };
}

const sameVal = (a: number | string | undefined, b: number | string | undefined): boolean => {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  return String(a ?? '').toUpperCase() === String(b ?? '').toUpperCase();
};

/** 재지정으로 쓰는 변수(이름을 핸들로 바꿔야 하는 화살촉·선종류는 빼고 문자 스타일은 이름으로) */
const OVERRIDE_VARS = Object.keys(DIM_VAR_DEFAULTS).filter((n) => !/^DIM(BLK\d?|LDRBLK|LTYPE|LTEX\d)$/.test(n));

/** 머리말 치수 변수 중 스타일 값과 다른 것(<스타일 재지정>) */
export function headerOverrides(doc: CadDocument, styleName: string): Vars {
  const s = doc.dimStyles.get(tableKey(styleName));
  if (!s) return {};
  const sv = styleVars(s);
  const out: Vars = {};
  for (const n of OVERRIDE_VARS) {
    const hv = doc.header.get(`$${n}`);
    if (hv === undefined || typeof hv === 'object') continue;
    if (!sameVal(hv as number | string, sv[n])) out[n] = hv as number | string;
  }
  return out;
}

/** 재지정 변수 → 치수 객체의 재지정(그룹 코드 → 값). 문자 스타일은 핸들로 */
export function overridesOf(doc: CadDocument, ov: Vars): Overrides {
  const out: Overrides = {};
  for (const [n, v] of Object.entries(ov)) {
    const code = DIM_VAR_BY_NAME.get(n);
    if (code === undefined) continue;
    if (n === 'DIMTXSTY') {
      const ts = doc.textStyles.get(tableKey(String(v)));
      if (ts?.handle) out[code] = ts.handle;
      continue;
    }
    if (code >= 340) continue;
    out[code] = v;
  }
  return out;
}

/** 머리말 치수 변수를 vars로 맞추는 작업(머리말에 있는 변수만) */
function headerVarOps(doc: CadDocument, vars: Vars, only?: readonly string[]): EditOp[] {
  const ops: EditOp[] = [];
  for (const n of only ?? OVERRIDE_VARS) {
    const key = `$${n}`;
    const before = doc.header.get(key);
    if (before === undefined && !(only && only.includes(n))) continue;
    const after = vars[n];
    if (after === undefined || (before !== undefined && typeof before !== 'object' && sameVal(before as number | string, after))) continue;
    ops.push({ kind: 'header', name: key, before, after: after as HeaderValue });
  }
  return ops;
}

/** 이 스타일을 쓰는 치수(모든 공간·블록)를 다시 만드는 편집 */
function regenOps(st: DocState, styleName: string): EditOp[] {
  const ops: EditOp[] = [];
  const extra = new Set<string>();
  const key = tableKey(styleName);
  // 훑은 자리를 자리 짐작으로 단다(109차 — 핸들이 하나씩인 문서만, EditSession.scanHints. 치수 블록 작업은 객체 자리를 옮기지 않는다)
  const hint = hintOnce(() => st.session.scanHints());
  for (const [bk, b] of st.doc.blocks) {
    if (/^\*D\d+$/i.test(b.name)) continue;
    const list = b.entities;
    for (let i = 0; i < list.length; i++) {
      const e = list[i]!;
      if (e.type !== 'DIMENSION' || tableKey(e.dimStyle || 'Standard') !== key) continue;
      const copy = structuredClone(e) as DimensionEntity;
      try {
        const bo = dimensionBlockOps(st, copy, true, extra);
        ops.push(...bo, modifyOp(bk, e, copy as Entity, hint() ? i : undefined));
      } catch {
        /* 생성기가 못 다루는 치수는 그대로 둔다 */
      }
    }
  }
  return ops;
}

function usedStyles(st: DocState): Map<string, number> {
  const used = new Map<string, number>();
  for (const b of st.doc.blocks.values())
    for (const e of b.entities)
      if (e.type === 'DIMENSION' || e.type === 'LEADER' || e.type === 'TOLERANCE') {
        const k = tableKey((e as { dimStyle?: string }).dimStyle || 'Standard');
        used.set(k, (used.get(k) ?? 0) + 1);
      }
  return used;
}

/** 스타일 이름 바꾸기: 스타일 레코드와 그 이름을 쓰는 치수·지시선·공차, 머리말 $DIMSTYLE */
export function dimStyleRenameOps(st: DocState, from: string, to: string): EditOp[] {
  const doc = st.doc;
  const fk = tableKey(from);
  const s = doc.dimStyles.get(fk);
  if (!s) return [];
  const ops: EditOp[] = [
    { kind: 'dimStyle', key: fk, before: s, after: null },
    { kind: 'dimStyle', key: tableKey(to), before: null, after: { ...s, name: to } },
  ];
  // 훑은 자리를 자리 짐작으로 단다(109차 — 핸들이 하나씩인 문서만, 판정은 바꿀 객체가 있을 때만).
  // 바뀌는 칸만 새 값인 얕은 사본(110차 — 구조화 복제 없이. 확정한 문서 객체는 제자리에서 고치지 않는다)
  const hint = hintOnce(() => st.session.scanHints());
  for (const [bk, b] of doc.blocks) {
    const list = b.entities;
    for (let i = 0; i < list.length; i++) {
      const e = list[i]!;
      if ((e.type === 'DIMENSION' || e.type === 'LEADER' || e.type === 'TOLERANCE') && tableKey((e as { dimStyle: string }).dimStyle || 'Standard') === fk)
        ops.push(modifyOp(bk, e, { ...e, dimStyle: to } as Entity, hint() ? i : undefined));
    }
  }
  if (tableKey(String(doc.header.get('$DIMSTYLE') ?? '')) === fk) ops.push({ kind: 'header', name: '$DIMSTYLE', before: doc.header.get('$DIMSTYLE'), after: to });
  // 하위 스타일(이름$n)도 새 이름을 따른다
  for (const [k, c] of doc.dimStyles) {
    const m = CHILD_RE.exec(c.name);
    if (!m || tableKey(parentOf(c.name)) !== fk) continue;
    const nn = `${to}$${m[1]}`;
    ops.push({ kind: 'dimStyle', key: k, before: c, after: null }, { kind: 'dimStyle', key: tableKey(nn), before: null, after: { ...c, name: nn } });
  }
  return ops;
}

/** 하위 치수 스타일 이름(부모$n)과 종류 */
const CHILD_RE = /\$([0-7])$/;
const CHILD_KINDS: [string, string][] = [
  ['', '모든 치수'],
  ['0', '선형 치수'],
  ['2', '각도 치수'],
  ['4', '반지름 치수'],
  ['3', '지름 치수'],
  ['6', '세로좌표 치수'],
  ['7', '지시선 및 공차'],
];
const parentOf = (name: string): string => name.replace(CHILD_RE, '');

/** 변수 설명(대화상자 항목 이름) */
const LABELS = new Map<string, string>(TABS.flatMap(([, fs]) => fs.map((f) => [f.v, f.label] as const)));

export interface VarDiff {
  name: string;
  label: string;
  a: string;
  b: string;
}

const show = (v: number | string | undefined): string => (v === undefined ? '' : typeof v === 'number' ? String(+v.toFixed(6)) : v === '' ? '""' : v);

/** 두 스타일의 다른 변수(b가 없으면 a의 모든 변수) */
export function compareVars(a: Vars, b: Vars | null): VarDiff[] {
  const names = [...new Set([...Object.keys(a), ...(b ? Object.keys(b) : [])])].filter((n) => /^DIM/.test(n)).sort();
  const out: VarDiff[] = [];
  for (const n of names) {
    if (b && sameVal(a[n], b[n])) continue;
    out.push({ name: n, label: LABELS.get(n) ?? n, a: show(a[n]), b: b ? show(b[n]) : '' });
  }
  return out;
}

const PREVIEW = '__OPENCAD_PREVIEW__';

/** 치수 스타일 미리보기(선형 두 개·반지름 하나)를 캔버스에 */
export function drawDimPreview(app: App, canvas: HTMLCanvasElement, base: DimStyle | undefined, vars: Vars): void {
  const st = app.active;
  if (!st) return;
  const style: DimStyle = { ...(base ?? { handle: '0', flags: 0 }), name: PREVIEW, vars } as DimStyle;
  const pd = { ...st.doc, dimStyles: new Map(st.doc.dimStyles).set(tableKey(PREVIEW), style) } as CadDocument;
  const s = (Number(vars.DIMTXT) || 2.5) * (Number(vars.DIMSCALE) || 1);
  const L = s * 10;
  const ents: Entity[] = [];
  try {
    const ds = [
      createLinearDimension(pd, { x: 0, y: 0, z: 0 }, { x: L, y: 0, z: 0 }, { x: L / 2, y: L * 0.85, z: 0 }, { style: PREVIEW }),
      createLinearDimension(pd, { x: L, y: 0, z: 0 }, { x: L, y: L * 0.6, z: 0 }, { x: L + s * 3, y: L * 0.3, z: 0 }, { style: PREVIEW }),
      createRadialDimension(pd, { x: L * 0.35, y: L * 0.3, z: 0 }, L * 0.2, Math.PI / 4, { style: PREVIEW }),
    ];
    for (const d of ds) ents.push(...generateDimensionGeometry(pd, d).entities);
    const ln = (x0: number, y0: number, x1: number, y1: number) => ents.push({ type: 'LINE', handle: '', layer: '0', color: { aci: 256 }, linetype: 'ByLayer', lineweight: -1, ltscale: 1, transparency: -1, start: { x: x0, y: y0, z: 0 }, end: { x: x1, y: y1, z: 0 } } as Entity);
    ln(0, 0, L, 0);
    ln(L, 0, L, L * 0.6);
    ln(L, L * 0.6, 0, L * 0.6);
    ln(0, L * 0.6, 0, 0);
    ents.push({ type: 'CIRCLE', handle: '', layer: '0', color: { aci: 256 }, linetype: 'ByLayer', lineweight: -1, ltscale: 1, transparency: -1, center: { x: L * 0.35, y: L * 0.3, z: 0 }, radius: L * 0.2 } as Entity);
  } catch {
    /* 그릴 수 없는 값 */
  }
  let g = null;
  try {
    g = ents.length ? (app.picker()?.geometryOf(ents) ?? null) : null;
  } catch {
    g = null;
  }
  drawGeometry(canvas, g, '#cfd6e0');
}

// ---------------------------------------------------------------------------
// 수정·새 스타일·재지정 대화상자(7탭)
// ---------------------------------------------------------------------------

const CSS_IN = 'height:24px;background:var(--bg-input);color:var(--text);border:1px solid var(--border-soft);border-radius:3px;font:inherit;padding:0 4px';

/**
 * 탭 하나의 입력 칸(값이 바뀌면 vars를 고치고 change를 부른다). typed: 받지 않은 숫자 칸 글(변수 이름 → 글 — 429차, WCAG 3.3.7: 탭을 바꿨다 돌아오면
 * 칸을 vars 값으로 다시 그려 친 글·오류 알림을 잃었다). 대화 상자 동안 두고 다시 그린 칸에 되놓아 같은 알림을 다시 단다
 */
function tabPanel(st: DocState, vars: Vars, tab: VarField[], change: () => void, typed: Map<string, string>): HTMLElement {
  const styles = [...st.doc.textStyles.values()].filter((t) => t.name && !(t.flags & 1)).map((t) => t.name);
  const boxes = new Map<string, HTMLInputElement | HTMLSelectElement>();
  const rows = tab.map((f) => {
    const cur = vars[f.v] ?? DIM_VAR_DEFAULTS[f.v] ?? 0;
    let el: HTMLInputElement | HTMLSelectElement;
    const set = (v: number | string) => {
      vars[f.v] = v;
      // 화살촉을 따로 정하면 DIMSAH를 켠다(같으면 DIMBLK 하나로)
      if (f.v === 'DIMBLK1' || f.v === 'DIMBLK2') {
        const b1 = String(vars.DIMBLK1 ?? vars.DIMBLK ?? '');
        const b2 = String(vars.DIMBLK2 ?? vars.DIMBLK ?? '');
        if (b1.toUpperCase() === b2.toUpperCase()) {
          vars.DIMBLK = b1;
          vars.DIMSAH = 0;
        } else vars.DIMSAH = 1;
      }
      // 공차와 한계는 함께 켜지지 않는다(751차 — DIMTOL·DIMLIM 도움말). 같은 탭의 다른 칸도 끈 값으로 보인다
      const other = v === 1 && f.v === 'DIMTOL' ? 'DIMLIM' : v === 1 && f.v === 'DIMLIM' ? 'DIMTOL' : '';
      if (other) {
        vars[other] = 0;
        const box = boxes.get(other);
        if (box instanceof HTMLInputElement) box.checked = false;
        else if (box) box.value = '0';
      }
      change();
    };
    switch (f.kind) {
      case 'check': {
        const c = h('input', { type: 'checkbox', 'aria-label': f.label }) as HTMLInputElement;
        c.checked = Number(cur) !== 0;
        c.addEventListener('change', () => set(c.checked ? 1 : 0));
        el = c;
        break;
      }
      case 'select':
      case 'arrow':
      case 'style': {
        let opts: Opt[] = f.options ?? [];
        let v = String(cur);
        if (f.kind === 'arrow') {
          v = String(cur || (f.v !== 'DIMLDRBLK' ? (vars.DIMBLK ?? '') : '') || '').toUpperCase();
          opts = ARROWS.some((a) => a.value === v) ? ARROWS : [...ARROWS, { value: v, label: `사용자 블록 ${ft(v)}` }];
        } else if (f.kind === 'style') {
          opts = (styles.length ? styles : ['Standard']).map((n) => ({ value: n, label: n }));
          v = opts.find((o) => tableKey(o.value) === tableKey(v || 'Standard'))?.value ?? opts[0]!.value;
        }
        const sel = h('select', { 'aria-label': f.label, style: CSS_IN }, ...opts.map((o) => h('option', { value: o.value }, o.label))) as HTMLSelectElement;
        sel.value = v;
        sel.addEventListener('change', () => set(f.kind === 'select' ? Number(sel.value) : sel.value));
        el = sel;
        break;
      }
      default: {
        // 머리말·꼬리말(DIMPOST 「<>mm」)은 대소문자가 치수 글에 그대로 — 화면 자판의 첫 글자 대문자·자동 고침을 끈다(445차, 숫자 칸엔 영향 없음)
        const i = h('input', { 'aria-label': f.label, style: `${CSS_IN};width:110px`, inputmode: f.kind === 'text' || f.kind === 'lw' || f.signed ? undefined : 'decimal', autocapitalize: 'off', autocorrect: 'off' }) as HTMLInputElement;
        i.value = f.kind === 'angle' ? String(+((Number(cur) * 180) / Math.PI).toFixed(6)) : f.kind === 'lw' ? String(Number(cur) < 0 ? Number(cur) : Number(cur) / 100) : String(cur);
        guardKeys(i);
        // 숫자가 아니면 테두리 색만이 아니라 칸 줄 아래 글(있는 틀 「{0}: 숫자를 입력하십시오.」 — 이름표는 화면 언어, 바로 읽히는 알림)로 알리고
        // 그 칸에 잇는다(aria-invalid·aria-describedby — 354차, WCAG 3.3.1). 맞는 값이면 뗀다. 대화 상자에는 한 탭 쪽만 있어 변수 이름이 id로 겹치지 않는다
        const bad = h('span', { class: 'form-error', role: 'alert', id: `ds-error-${f.v}` });
        i.addEventListener('change', () => {
          if (f.kind === 'text') {
            // 마침표 하나는 비우기(751차 — SETVAR·DIMOVERRIDE와 같다)
            if (i.value.trim() === '.') i.value = '';
            return set(i.value);
          }
          // 숫자 칸 읽기 parseDecimal(403차 — 전에는 Number가 빈 칸을 0으로·0x10을 16으로 조용히 썼고 전각 ３을 거절했다)
          const n = parseDecimal(i.value);
          if (Number.isNaN(n)) {
            typed.set(f.v, i.value);
            i.style.borderColor = 'var(--danger)';
            bad.textContent = `${uiText(f.label)}: 숫자를 입력하십시오.`;
            i.setAttribute('aria-invalid', 'true');
            i.setAttribute('aria-describedby', bad.id);
            i.after(bad);
            return;
          }
          typed.delete(f.v);
          i.style.borderColor = '';
          bad.remove();
          i.removeAttribute('aria-invalid');
          i.removeAttribute('aria-describedby');
          const used = f.kind === 'int' ? Math.max(f.min ?? 0, Math.round(n)) : f.kind === 'lw' ? (n < 0 ? Math.round(n) : Math.round(n * 100)) : f.kind === 'color' ? Math.max(0, Math.min(256, Math.round(n))) : n;
          set(f.kind === 'angle' ? (n * Math.PI) / 180 : used);
          // 칸에는 쓰는 값을 다시 보인다(403차 — 정수·색 칸은 반올림·묶은 값(2.7 → 3·300 → 256)을 쓰고 칸에는 친 글이 남았다)
          i.value = String(f.kind === 'lw' && used >= 0 ? used / 100 : used);
        });
        el = i;
      }
    }
    boxes.set(f.v, el);
    const row = h('label', { class: 'form-row ds-row' }, h('span', {}, f.label), el);
    // 받지 않은 글을 되놓고 같은 알림을 다시 단다(429차 — 칸 처리기를 한 번 부른다. 줄에 붙은 뒤라 오류 글이 칸 바로 뒤에 선다)
    const kept = typed.get(f.v);
    if (kept !== undefined) {
      el.value = kept;
      el.dispatchEvent(new Event('change'));
    }
    return row;
  });
  return h('div', { class: 'ds-panel' }, ...rows);
}

/** 7탭 대화상자. 확인하면 변수와 주석 여부 */
function editDialog(app: App, title: string, base: DimStyle | undefined, start: Vars, annotative: boolean | undefined): Promise<{ vars: Vars; annotative: boolean | undefined } | null> {
  const st = app.active!;
  const vars: Vars = { ...start };
  /** 받지 않은 숫자 칸 글 — 탭을 오가도 남긴다(429차, tabPanel) */
  const typed = new Map<string, string>();
  let anno = annotative;
  return new Promise((resolve) => {
    let done = false;
    // 그림 이름(434차 — WCAG 1.1.1): 위 「미리보기」 글은 캔버스에 이어지지 않아 화면 낭독기에 「그림」으로만 읽혔다(관리자 캔버스도)
    const canvas = h('canvas', { role: 'img', 'aria-label': '미리보기', width: 240, height: 180, style: 'width:240px;height:180px;background:var(--canvas-model);border:1px solid var(--border-soft);border-radius:4px' }) as HTMLCanvasElement;
    const redraw = () => drawDimPreview(app, canvas, base, vars);
    const tabs = h('div', { role: 'tablist', style: 'display:flex;flex-wrap:wrap;gap:2px;margin-bottom:6px' });
    const panel = h('div', { style: 'min-height:300px;max-height:52vh;overflow:auto;padding-right:6px' });
    let active = TABS[0]![0];
    // 탭 줄은 Tab 한 자리(260차 — W3C APG 탭 꼴·리본 탭 꼴): 고른 탭만 tabindex 0, 왼쪽·오른쪽 화살표(끝에서 돌아감)·Home·End는 초점만 옮기고
    // Enter·Space(단추 누르기)로 고른다(수정 키와 함께면 넘김 — tabKeyTarget). 고르면 탭 줄을 다시 그리므로 초점은 같은 자리 탭(새 고른 탭)에 돌려준다
    const showTab = (name: string) => {
      active = name;
      const focusedAt = [...tabs.children].indexOf(document.activeElement as Element);
      tabs.replaceChildren(
        ...TABS.map(([t], i) => {
          const b = h('button', { type: 'button', role: 'tab', class: `btn ${t === active ? 'primary' : ''}`, 'aria-selected': t === active ? 'true' : 'false', tabindex: t === active ? 0 : -1 }, t);
          b.addEventListener('click', () => showTab(t));
          b.addEventListener('keydown', (ev) => {
            const to = tabKeyTarget(ev, i, TABS.length);
            if (to < 0) return;
            ev.preventDefault();
            ev.stopPropagation();
            (tabs.children[to] as HTMLElement | undefined)?.focus();
          });
          return b;
        }),
      );
      // 같은 자리 탭이라 화면을 옮기지 않는다(570차 — 465차 꼴: 이미 보던 자리)
      if (focusedAt >= 0) (tabs.children[focusedAt] as HTMLElement | undefined)?.focus({ preventScroll: true });
      const fields = TABS.find(([t]) => t === name)![1];
      const p = tabPanel(st, vars, fields, redraw, typed);
      if (name === FIT_TAB) {
        // 치수 피쳐 축척의 "주석"(AcadAnnotative)
        // 이름은 감싼 label의 보이는 글 그대로(353차 — WCAG 2.5.3: 전에는 「주석」뿐이라 풀이 「(축척은 주석 축척을 따름)」이, 영어·독일어는 낱말까지 이름에 없었다)
        const c = h('input', { type: 'checkbox', 'aria-label': '주석(축척은 주석 축척을 따름)' }) as HTMLInputElement;
        c.checked = !!anno;
        c.addEventListener('change', () => (anno = c.checked));
        p.append(h('label', { class: 'form-row ds-row' }, h('span', {}, '주석(축척은 주석 축척을 따름)'), c));
      }
      panel.replaceChildren(p);
    };
    showTab(active);
    const body = h('div', { class: 'dlg-cols', style: '--cols:minmax(300px,1fr) 240px' }, h('div', {}, tabs, panel), h('div', {}, h('div', { style: 'color:var(--text-dim);margin-bottom:4px' }, '미리보기'), canvas));
    const back = dialog(title, body, [
      { label: '취소', run: () => ((done = true), resolve(null)) },
      { label: '확인', primary: true, run: () => ((done = true), resolve({ vars, annotative: anno })) },
    ]);
    const box = back.querySelector('.dialog') as HTMLElement | null;
    if (box) box.style.width = 'min(720px, 100%)';
    setTimeout(redraw);
    new MutationObserver((_, obs) => {
      if (!back.isConnected) {
        obs.disconnect();
        if (!done) resolve(null);
      }
    }).observe(document.body, { childList: true });
  });
}

/** 비교 대화상자 */
function compareDialog(app: App, first: string): void {
  const st = app.active!;
  const names = [...st.doc.dimStyles.values()].filter((s) => s.name).map((s) => s.name).sort((a, b) => a.localeCompare(b));
  const a = h('select', { 'aria-label': '비교', style: CSS_IN }, ...names.map((n) => h('option', { value: n }, n))) as HTMLSelectElement;
  const b = h('select', { 'aria-label': '대상', style: CSS_IN }, h('option', { value: '' }, '<없음>'), ...names.map((n) => h('option', { value: n }, n))) as HTMLSelectElement;
  a.value = names.find((n) => tableKey(n) === tableKey(first)) ?? names[0] ?? '';
  b.value = names.find((n) => tableKey(n) !== tableKey(a.value)) ?? '';
  const out = h('div', { style: 'max-height:50vh;overflow:auto;margin-top:8px' });
  let rows: VarDiff[] = [];
  const value = (t: string) => h('td', { translate: 'no', style: 'white-space:normal;overflow-wrap:anywhere' }, t);
  const render = () => {
    const va = styleVars(st.doc.dimStyles.get(tableKey(a.value)));
    const vb = b.value ? styleVars(st.doc.dimStyles.get(tableKey(b.value))) : null;
    rows = compareVars(va, vb);
    out.replaceChildren(
      h('div', { style: 'color:var(--text-dim);margin-bottom:4px' }, vb ? (rows.length ? `다른 점 ${rows.length}개` : '두 스타일이 같습니다.') : `${ft(a.value)}의 모든 특성`),
      h(
        'table',
        { class: 'grid' },
        h('thead', {}, h('tr', {}, h('th', {}, '설명'), h('th', {}, '변수'), h('th', { translate: 'no' }, a.value), ...(vb ? [h('th', { translate: 'no' }, b.value)] : []))),
        // 변수 값은 도면 글(109차 — 문자 스타일·화살촉 블록·선종류 이름이 든다). 긴 설명과 이름은 줄을 바꾼다(745차 — 휴대폰에서 둘째 스타일 칸이 표 밖으로 밀렸다)
        h('tbody', {}, ...rows.map((r) => h('tr', {}, h('td', { style: 'white-space:normal' }, r.label), h('td', { style: 'font-family:var(--mono)' }, r.name), value(r.a), ...(vb ? [value(r.b)] : [])))),
      ),
    );
  };
  a.addEventListener('change', render);
  b.addEventListener('change', render);
  render();
  const body = h('div', {}, h('div', { style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap' }, h('span', {}, '비교'), a, h('span', {}, '대상'), b), out);
  dialog('치수 스타일 비교', body, [
    {
      label: '클립보드로 복사',
      run: () => {
        // 설명 칸은 화면에 보이는 글과 같이 화면 언어로(739차 — 클립보드는 번역층이 닿지 않아 다른 언어에서도 한국어 설명이 갔다). 변수 이름·값은 그대로
        const text = rows.map((r) => [uiText(r.label), r.name, r.a, r.b].join('\t')).join('\n');
        // 클립보드가 없거나(보안 문맥 아님·iframe) 거절하면 알린다(370차 — 전에는 글 없이 닫혀 된 줄 알았다. 명령행 메뉴 ctxmenu.ts 꼴)
        const clip = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
        if (!clip?.writeText) toast('이 브라우저에서는 클립보드에 쓸 수 없습니다.', 'warn');
        else void clip.writeText(text).catch(() => toast('클립보드에 쓰지 못했습니다.', 'warn'));
        return true;
      },
    },
    { label: '닫기', primary: true },
  ]);
}

const BAD_NAME = /[<>/\\":;?*|,=`]/;

export function registerDimStyleCommands(app: App): void {
  app.register({
    name: 'DIMSTYLE',
    aliases: ['D', 'DST', 'DDIM', 'DIMSTY'],
    title: '치수 스타일 관리자',
    run(ctx) {
      const st = app.active!;
      const doc = st.doc;
      // 관리자 한 번(DIMSTYLE 명령 하나) 안의 모든 확정은 이 묶음 하나 — U 한 번에 함께 돌아간다(707차 — Autodesk 「UNDO (Command)」
      // 「Reverses the effect of commands.」·Layer 「Controls whether the layer dialog operations are combined as a single undo operation.」;
      // 전에는 단추마다 따로 확정해 U가 마지막 단추만 되돌렸다)
      const group = ctx.group;
      const curName = () => doc.dimStyles.get(tableKey(String(doc.header.get('$DIMSTYLE') ?? 'Standard')))?.name ?? String(doc.header.get('$DIMSTYLE') ?? 'Standard');
      /** 고른 줄: 스타일 이름, 또는 null = <스타일 재지정> */
      let picked: string | null = curName();
      let filter: 'all' | 'used' = 'all';
      const isPicked = (key: string | null) => (key === null ? picked === null : picked !== null && tableKey(picked) === tableKey(key));
      /** 그린 줄의 열쇠(차례대로 — ↑↓·Home·End가 고름을 옮길 자리, 576차) */
      let rowKeys: (string | null)[] = [];
      /** 줄 id(576차 — 활성 항목 aria-activedescendant가 가리키는 이름표): 열쇠마다 번호라 다시 그려도 같은 스타일이면 같은 id(<스타일 재지정>은 빈 열쇠).
       *  관리자는 한 번에 하나(모달)라 접두어 하나(573차 디자인센터 dc-opt-N 꼴) */
      const optIds = new Map<string, string>();
      const optId = (key: string | null): string => {
        const k = key === null ? '' : tableKey(key);
        let id = optIds.get(k);
        if (!id) optIds.set(k, (id = `dsm-opt-${optIds.size + 1}`));
        return id;
      };
      const list = h('div', { tabindex: '0', role: 'listbox', 'aria-label': '스타일', style: 'min-height:220px;max-height:46vh;overflow:auto;border:1px solid var(--border-soft);border-radius:4px;background:var(--bg-input);padding:2px' });
      const filterSel = h('select', { 'aria-label': '리스트', style: CSS_IN }, h('option', { value: 'all' }, '모든 스타일'), h('option', { value: 'used' }, '사용 중인 스타일')) as HTMLSelectElement;
      const canvas = h('canvas', { role: 'img', 'aria-label': '미리보기', width: 240, height: 180, style: 'width:240px;height:180px;background:var(--canvas-model);border:1px solid var(--border-soft);border-radius:4px' }) as HTMLCanvasElement;
      const desc = h('div', { style: 'color:var(--text-dim);margin-top:6px;white-space:pre-wrap;max-width:240px' });
      const head = h('div', { style: 'margin-bottom:6px' });
      const pickedStyle = () => doc.dimStyles.get(tableKey(picked ?? curName()));
      const render = () => {
        const cur = curName();
        const ov = headerOverrides(doc, cur);
        const used = usedStyles(st);
        // 스타일 이름은 도면 글(ft — 104차, 옮기지 않는다)
        head.textContent = `현재 치수 스타일: ${ft(cur)}`;
        const styles = [...doc.dimStyles.values()].filter((s) => s.name && (filter === 'all' || used.has(tableKey(s.name)) || tableKey(s.name) === tableKey(cur))).sort((a, b) => a.name.localeCompare(b.name));
        if (picked !== null && !doc.dimStyles.has(tableKey(picked))) picked = cur;
        if (picked === null && !Object.keys(ov).length) picked = cur;
        list.replaceChildren();
        rowKeys = [];
        let activeId = '';
        const row = (label: string, key: string | null, indent: boolean) => {
          const sel = isPicked(key);
          const id = optId(key);
          if (sel) activeId = id;
          rowKeys.push(key);
          const r = h('div', { id, role: 'option', 'aria-selected': sel ? 'true' : 'false', style: `padding:3px 6px;${indent ? 'padding-left:22px;' : ''}cursor:pointer;border-radius:3px;${sel ? 'background:var(--accent-soft);outline:1px solid var(--accent)' : ''}` }, label);
          r.addEventListener('click', () => {
            picked = key;
            render();
          });
          r.addEventListener('dblclick', () => void rename());
          r.addEventListener('contextmenu', (ev) => {
            ev.preventDefault();
            picked = key;
            render();
            showMenu(ev.clientX, ev.clientY, key === null
              ? [
                  { label: '현재 스타일에 저장', run: () => saveOverrides() },
                  { label: '이름 바꾸기', run: () => void rename() },
                  { label: '삭제', run: () => clearOverrides() },
                ]
              : [
                  { label: '현재로 설정', run: () => void setCurrent() },
                  { label: '이름 바꾸기', kbd: 'F2', run: () => void rename() },
                  { label: '삭제', kbd: 'Delete', run: () => void remove() },
                ]);
          });
          list.append(r);
        };
        for (const s of styles) {
          if (CHILD_RE.test(s.name) && doc.dimStyles.has(tableKey(parentOf(s.name)))) continue;
          const isCur = tableKey(s.name) === tableKey(cur);
          row(`${ft(s.name)}${isCur ? ' (현재)' : ''}${used.get(tableKey(s.name)) ? `  · ${used.get(tableKey(s.name))}` : ''}`, s.name, false);
          // 하위 스타일은 부모 아래에 종류 이름으로(AutoCAD 목록과 같다)
          for (const [suf, label] of CHILD_KINDS) {
            const c = suf ? doc.dimStyles.get(tableKey(`${s.name}$${suf}`)) : undefined;
            if (c) row(label, c.name, true);
          }
          if (isCur && Object.keys(ov).length) row('<스타일 재지정>', null, true);
        }
        // 활성 항목 = 고른 줄(576차 — 하나 고르기 listbox: 고름이 초점을 따름). 고른 줄이 거르기로 숨으면 지움
        if (activeId) list.setAttribute('aria-activedescendant', activeId);
        else list.removeAttribute('aria-activedescendant');
        const base = pickedStyle();
        const vars = picked === null ? { ...styleVars(base), ...ov } : styleVars(base);
        drawDimPreview(app, canvas, base, vars);
        if (picked === null) desc.textContent = `설명: ${ft(cur)} + ${Object.entries(ov).map(([k, v]) => `${LABELS.get(k) ?? k} = ${show(v)}`).join(', ')}`;
        else if (base) {
          const n = used.get(tableKey(base.name)) ?? 0;
          desc.textContent = `설명: ${ft(base.name)}\n문자 높이 ${show(vars.DIMTXT)}, 화살표 크기 ${show(vars.DIMASZ)}, 전체 축척 ${show(vars.DIMSCALE)}\n이 스타일을 쓰는 객체 ${n}개`;
        } else desc.textContent = '';
      };
      filterSel.addEventListener('change', () => {
        filter = filterSel.value as 'all' | 'used';
        render();
      });
      list.addEventListener('keydown', (ev) => {
        const e = ev as KeyboardEvent;
        const k = e.key;
        ev.stopPropagation();
        // ↑↓·Home·End: 고름을 옮긴다(576차 — APG 하나 고르기 listbox, 끝에서 돌지 않음). 누름과 같은 길(picked → render — 미리보기·설명·활성 항목이 따라감)이고
        // 고른 줄은 보이게 스크롤. 고른 줄이 거르기로 안 보이면 ↓·Home은 첫 줄, ↑·End는 끝 줄부터
        if ((k === 'ArrowDown' || k === 'ArrowUp' || k === 'Home' || k === 'End') && !e.altKey && !e.ctrlKey && !e.metaKey) {
          const n = rowKeys.length;
          if (!n) return;
          ev.preventDefault();
          const at = rowKeys.findIndex(isPicked);
          const down = k === 'ArrowDown';
          const next = rowKeys[k === 'Home' ? 0 : k === 'End' ? n - 1 : at < 0 ? (down ? 0 : n - 1) : Math.min(n - 1, Math.max(0, at + (down ? 1 : -1)))];
          if (next === undefined) return;
          picked = next;
          render();
          (list.children[rowKeys.findIndex(isPicked)] as HTMLElement | undefined)?.scrollIntoView?.({ block: 'nearest' });
          return;
        }
        if (k === 'F2') void rename();
        else if (k === 'Delete') void (picked === null ? clearOverrides() : remove());
      });
      // ------------------------------------------------------------------ 동작
      const commitStyle = (next: DimStyle, isNew: boolean, label = 'DIMSTYLE') => {
        const key = tableKey(next.name);
        const ops: EditOp[] = [{ kind: 'dimStyle', key, before: isNew ? null : (doc.dimStyles.get(key) ?? null), after: next }];
        // 현재 스타일을 고치면 머리말도 따라간다(재지정 유지)
        if (!isNew && key === tableKey(curName())) {
          const ov = headerOverrides(doc, next.name);
          ops.push(...headerVarOps(doc, { ...styleVars(next), ...ov }));
        }
        // 스타일 확정과 치수 다시 짓기는 한 묶음 — U 한 번에 함께 돌아간다(706차 — Autodesk 「U (Command)」 「Reverses the most recent operation.」;
        // 전에는 묶음 없이 따로 확정해 U가 다시 짓기만 되돌리고 스타일·머리말은 바뀐 채였다). 묶음은 관리자 한 번의 것(707차)
        st.session.commit({ label, ops, group });
        if (!isNew) {
          // 하위 스타일을 고치면 부모 스타일을 쓰는 치수를 다시 만든다(맨 위 스타일이면 그 스타일 치수)
          const rg = regenOps(st, parentOf(next.name));
          if (rg.length) st.session.commit({ label, ops: rg, rebuildNow: true, group });
        }
      };
      const setCurrent = async () => {
        const s = picked === null ? null : doc.dimStyles.get(tableKey(picked));
        if (!s) return;
        // 외부 참조의 치수 스타일은 현재로 만들 수 없다(721차 — -DIMSTYLE 복원·SETVAR와 같다)
        const xref = xrefNameError('dimStyle', s);
        if (xref) {
          app.cmd.print(xref, 'err');
          return;
        }
        const cur = curName();
        const ov = headerOverrides(doc, cur);
        if (tableKey(s.name) !== tableKey(cur) && Object.keys(ov).length) {
          const a = await ask('치수 스타일 관리자', '현재 스타일의 재지정을 버리시겠습니까?', [
            { label: '확인', value: 'ok', primary: true },
            { label: '취소', value: 'cancel' },
          ]);
          if (a !== 'ok') return;
        }
        const ops: EditOp[] = [{ kind: 'header', name: '$DIMSTYLE', before: doc.header.get('$DIMSTYLE'), after: s.name }, ...headerVarOps(doc, styleVars(s))];
        st.session.commit({ label: 'DIMSTYLE', ops, group });
        picked = s.name;
        render();
      };
      const create = async () => {
        const base = pickedStyle();
        if (!base) return;
        const v = await form(
          '새 치수 스타일 작성',
          [
            // 기본 이름은 화면 언어로(739차 — 입력 칸 값은 번역층이 옮기지 않는다: AutoCAD 영어판 「Copy of Standard」)
            { key: 'name', label: '새 스타일 이름', type: 'text', value: uiFill('{0} 사본', base.name) },
            { key: 'start', label: '시작', type: 'select', value: parentOf(base.name), options: [...doc.dimStyles.values()].filter((s) => s.name && !CHILD_RE.test(s.name)).map((s) => ({ value: s.name, label: s.name })) },
            { key: 'anno', label: '주석', type: 'check', value: annotativeFlag(base.xdata) ?? false },
            // 사용 대상: 모든 치수 = 새 스타일, 그 밖 = 시작 스타일의 하위 스타일(이름$n, 이름 칸은 쓰지 않는다)
            { key: 'use', label: '사용 대상', type: 'select', value: '', options: CHILD_KINDS.map(([suf, label]) => ({ value: suf, label })) },
          ],
          {
            ok: '계속',
            validate: (x) => {
              if (x.use) return doc.dimStyles.has(tableKey(`${x.start}$${x.use}`)) ? '그 치수 종류의 하위 스타일이 이미 있습니다.' : null;
              const n = String(x.name).trim();
              if (!n || BAD_NAME.test(n)) return '스타일 이름이 올바르지 않습니다.';
              return doc.dimStyles.has(tableKey(n)) ? '같은 이름의 스타일이 있습니다.' : null;
            },
          },
        );
        if (!v) return;
        const src = doc.dimStyles.get(tableKey(String(v.start))) ?? base;
        const name = v.use ? `${src.name}$${v.use}` : String(v.name).trim();
        const r = await editDialog(app, `새 치수 스타일: ${name}`, src, styleVars(src), !!v.anno);
        if (!r) return;
        let s: DimStyle = { ...structuredClone(src), name, handle: st.session.newHandle(), flags: 0, vars: r.vars };
        delete (s as { xdata?: unknown }).xdata;
        if (r.annotative) s = { ...s, xdata: withAnnotativeFlag(s.xdata, true) };
        commitStyle(s, true);
        picked = name;
        render();
      };
      const modify = async () => {
        if (picked === null) return override();
        const s = pickedStyle();
        if (!s) return;
        // 외부 참조 치수 스타일은 고칠 수 없다(722차 — Autodesk 「Dimension Style Manager」; 새로 만들기의 바탕으로는 쓴다)
        const xref = xrefEditError('dimStyle', s);
        if (xref) {
          app.cmd.print(xref, 'err');
          return;
        }
        const r = await editDialog(app, `치수 스타일 수정: ${s.name}`, s, styleVars(s), annotativeFlag(s.xdata));
        if (!r) return;
        let next: DimStyle = { ...structuredClone(s), vars: { ...s.vars, ...diffFrom(styleVars(s), r.vars) } };
        if (r.annotative !== undefined && (r.annotative || annotativeFlag(next.xdata) !== undefined)) next = { ...next, xdata: withAnnotativeFlag(next.xdata, r.annotative) };
        commitStyle(next, false);
        render();
      };
      const override = async () => {
        const cur = curName();
        const s = doc.dimStyles.get(tableKey(cur));
        if (!s) return;
        const ov = headerOverrides(doc, cur);
        const r = await editDialog(app, `현재 스타일 재지정: ${cur}`, s, { ...styleVars(s), ...ov }, annotativeFlag(s.xdata));
        if (!r) return;
        const ops = headerVarOps(doc, r.vars, OVERRIDE_VARS.filter((n) => !sameVal(r.vars[n], { ...styleVars(s), ...ov }[n]) || ov[n] !== undefined));
        if (ops.length) st.session.commit({ label: 'DIMSTYLE', ops, group });
        picked = Object.keys(headerOverrides(doc, cur)).length ? null : cur;
        render();
      };
      const saveOverrides = () => {
        const cur = curName();
        const s = doc.dimStyles.get(tableKey(cur));
        const ov = headerOverrides(doc, cur);
        if (!s || !Object.keys(ov).length) return;
        commitStyle({ ...structuredClone(s), vars: { ...s.vars, ...ov } }, false);
        picked = cur;
        render();
      };
      const clearOverrides = () => {
        const cur = curName();
        const s = doc.dimStyles.get(tableKey(cur));
        if (!s) return;
        const ops = headerVarOps(doc, styleVars(s));
        if (ops.length) st.session.commit({ label: 'DIMSTYLE', ops, group });
        picked = cur;
        render();
      };
      const rename = async () => {
        if (picked === null) {
          // <스타일 재지정> 이름 바꾸기: 현재 스타일 + 재지정으로 새 스타일을 만들어 현재로
          const cur = curName();
          const s = doc.dimStyles.get(tableKey(cur));
          if (!s) return;
          const v = await form('새 스타일 이름', [{ key: 'name', label: '새 스타일 이름', type: 'text', value: uiFill('{0} 재지정', cur) }], {
            validate: (x) => {
              const n = String(x.name).trim();
              if (!n || BAD_NAME.test(n)) return '스타일 이름이 올바르지 않습니다.';
              return doc.dimStyles.has(tableKey(n)) ? '같은 이름의 스타일이 있습니다.' : null;
            },
          });
          if (!v) return;
          const name = String(v.name).trim();
          const ns: DimStyle = { ...structuredClone(s), name, handle: st.session.newHandle(), flags: 0, vars: { ...s.vars, ...headerOverrides(doc, cur) } };
          st.session.commit({ label: 'DIMSTYLE', ops: [{ kind: 'dimStyle', key: tableKey(name), before: null, after: ns }, { kind: 'header', name: '$DIMSTYLE', before: doc.header.get('$DIMSTYLE'), after: name }], group });
          picked = name;
          render();
          return;
        }
        const s = pickedStyle();
        if (!s) return;
        if (tableKey(s.name) === 'STANDARD') {
          app.cmd.print('Standard 치수 스타일의 이름은 바꿀 수 없습니다.', 'err');
          return;
        }
        if (s.name.includes('|')) {
          app.cmd.print('외부 참조의 치수 스타일은 이름을 바꿀 수 없습니다.', 'err');
          return;
        }
        const v = await form('이름 바꾸기', [{ key: 'name', label: '새 이름', type: 'text', value: s.name }], {
          validate: (x) => {
            const n = String(x.name).trim();
            if (!n || BAD_NAME.test(n)) return '스타일 이름이 올바르지 않습니다.';
            if (tableKey(n) !== tableKey(s.name) && doc.dimStyles.has(tableKey(n))) return '같은 이름의 스타일이 있습니다.';
            return null;
          },
        });
        if (!v) return;
        const to = String(v.name).trim();
        if (to === s.name) return;
        st.session.commit({ label: 'RENAME', ops: dimStyleRenameOps(st, s.name, to), group });
        picked = to;
        render();
      };
      const remove = async () => {
        const s = pickedStyle();
        if (!s || picked === null) return;
        const xref = xrefEditError('dimStyle', s);
        if (xref) {
          app.cmd.print(xref, 'err');
          return;
        }
        const key = tableKey(s.name);
        if (key === 'STANDARD' || key === tableKey(curName()) || usedStyles(st).has(key)) {
          app.cmd.print(`치수 스타일 "${ft(s.name)}"은(는) 현재 스타일이거나 사용 중이라 삭제할 수 없습니다.`, 'err');
          return;
        }
        const a = await ask('치수 스타일 - 삭제', `치수 스타일 "${ft(s.name)}"을(를) 삭제하시겠습니까?`, [
          { label: '예', value: 'yes', primary: true },
          { label: '아니오', value: 'no' },
        ]);
        if (a !== 'yes') return;
        // 부모를 지우면 하위 스타일도 함께
        const kids = [...doc.dimStyles.entries()].filter(([k]) => CHILD_RE.test(k) && tableKey(parentOf(k)) === key);
        st.session.commit({ label: 'DIMSTYLE', ops: [{ kind: 'dimStyle', key, before: s, after: null }, ...kids.map(([k, c]) => ({ kind: 'dimStyle' as const, key: k, before: c, after: null }))], group });
        picked = curName();
        render();
      };
      const btn = (label: string, run: () => void) => {
        const b = h('button', { class: 'btn', type: 'button' }, label);
        b.addEventListener('click', run);
        return b;
      };
      const body = h(
        'div',
        {},
        head,
        h(
          'div',
          { class: 'dlg-cols', style: '--cols:minmax(160px,1fr) 240px minmax(120px,max-content);gap:10px' },
          h('div', {}, h('div', { style: 'color:var(--text-dim);margin-bottom:2px' }, '스타일'), list, h('div', { style: 'margin-top:6px;display:flex;gap:6px;align-items:center' }, h('span', { style: 'color:var(--text-dim)' }, '리스트'), filterSel)),
          h('div', {}, h('div', { style: 'color:var(--text-dim);margin-bottom:2px' }, '미리보기'), canvas, desc),
          h(
            'div',
            { class: 'dlg-acts' },
            btn('현재로 설정', () => void setCurrent()),
            btn('새로 만들기...', () => void create()),
            btn('수정...', () => void modify()),
            btn('재지정...', () => void override()),
            btn('비교...', () => compareDialog(app, picked ?? curName())),
          ),
        ),
      );
      const back = dialog('치수 스타일 관리자', body, [{ label: '닫기', primary: true }]);
      const box = back.querySelector('.dialog') as HTMLElement | null;
      if (box) box.style.width = 'min(720px, 100%)';
      render();
    },
  });
}

/** b에서 a와 다른 값만 */
function diffFrom(a: Vars, b: Vars): Vars {
  const out: Vars = {};
  for (const [k, v] of Object.entries(b)) if (!sameVal(a[k], v)) out[k] = v;
  return out;
}
