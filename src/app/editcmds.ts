/**
 * 편집 명령: MATCHPROP(특성 일치), DRAWORDER(그리기 순서), TEXTEDIT(문자 고치기), PURGE(안 쓰는 항목 지우기)
 * TEXTEDIT와 문자·치수·다중 지시선·공차·지시선의 두 번 누르기는 제자리 문자 편집기(src/app/textedit)로 고친다.
 */
import type { DimensionEntity, Entity, LwPolylineEntity } from '../core/model';
import { maxOf, minOf, pushAll } from '../core/arrays';
import { mleaderBlockRefs, tableKey } from '../core/model';
import type { EditOp } from '../edit/session';
import { cloneEntity, isLayoutBlock } from '../edit/session';
import { drawOrder, sortentsOp } from '../edit/draworder';
import type { App, CommandContext } from './app';
import type { Pt } from './view';
import { addHook } from './hooks';
import { unlockedOnly } from './layers';
import { editEntityText, isTextEditable } from './textedit/entity';
import { type FormField, form } from './ui/dom';
import { loadPref, savePref, selectWithKeywords } from './util2-ui';
import { emptyText, purgeNamedOps, purgeRegAppOps, purgeableNamed, purgeableRegApps, removeWhereOps, zeroLength } from '../edit/purge';
import { lwCount, tidyWidths } from '../core/lwpoly';
import { tableTextStyleRefs } from '../edit/table/entity';
import { readTable } from '../edit/table/read';
import { findTableStyle, listTableStyles } from '../edit/table/style';
import { uiText } from './i18n-text';
import { dimensionBlockOps } from './dimcmds';
import { applyOverrides } from '../edit/annot/override';
import { updateTableOps } from '../edit/table/ops';
import type { EditEnv } from '../edit/annoscale';
import { commitOwn, envFor } from './annoscale-core';
import { matchAnnotative } from './annoscale-match';

/** MATCHPROP 설정(S): AutoCAD 특성 설정 대화상자의 항목. 끈 것은 옮기지 않는다 */
export const MATCH_SETTINGS: { key: string; label: string; short: string }[] = [
  { key: 'color', label: '색상', short: '색상' },
  { key: 'layer', label: '도면층', short: '도면층' },
  { key: 'linetype', label: '선종류', short: '선종류' },
  { key: 'ltscale', label: '선종류 축척', short: '선종류축척' },
  { key: 'lineweight', label: '선가중치', short: '선가중치' },
  { key: 'transparency', label: '투명도', short: '투명도' },
  { key: 'thickness', label: '두께', short: '두께' },
  { key: 'plotStyle', label: '플롯 스타일', short: '플롯스타일' },
  { key: 'dimension', label: '치수', short: '치수' },
  { key: 'text', label: '문자', short: '문자' },
  { key: 'hatch', label: '해치', short: '해치' },
  { key: 'polyline', label: '폴리선', short: '폴리선' },
  { key: 'table', label: '테이블', short: '테이블' },
  { key: 'mleader', label: '다중 지시선', short: '다중지시선' },
];
const MATCH_PREF = 'opencad.matchprop.off';

/** 지금 켠 MATCHPROP 설정(이 브라우저에 기억 — AutoCAD는 레지스트리에 둔다) */
export function matchSettings(): Set<string> {
  const off = new Set(loadPref<string[]>(MATCH_PREF, []));
  return new Set(MATCH_SETTINGS.map((m) => m.key).filter((k) => !off.has(k)));
}

/** before: 대화 상자를 연 때 설정 — 주면 그 사이 다른 탭이 켜고 끈 특성은 두고 이 탭이 바꾼 특성만 쓴다(380차) */
export function setMatchSettings(on: ReadonlySet<string>, before?: ReadonlySet<string>): void {
  const off = (s: ReadonlySet<string>) => MATCH_SETTINGS.map((m) => m.key).filter((k) => !s.has(k));
  savePref(MATCH_PREF, off(on), before && off(before));
}

/** 종류별 칸과 따로 옮기는 공통 특성 — 받는 대상 종류는 takesProp가 가린다(502차) */
const COMMON_PROPS = ['color', 'layer', 'linetype', 'ltscale', 'lineweight', 'transparency', 'thickness', 'plotStyle'] as const;

/**
 * Autodesk 특성 설정 대화 상자: 선종류·선종류 축척은 속성·해치·여러 줄 문자·점·뷰포트를 뺀 모든 객체에, 두께는 호·속성·원·선·점·2D 폴리선·영역·문자에만 쓴다.
 * 502차 — 전에는 대상 종류와 관계없이 덮어 뷰포트 테두리 선종류까지 원본 선종류로 바꿨다. 속성은 속성 정의도(두께 목록의 속성은 고를 수 있는 속성 정의여야 뜻이 있다)
 */
const NO_LINETYPE = new Set(['ATTRIB', 'ATTDEF', 'HATCH', 'MTEXT', 'POINT', 'VIEWPORT']);
const THICKNESS_KINDS = new Set(['ARC', 'ATTRIB', 'ATTDEF', 'CIRCLE', 'LINE', 'POINT', 'LWPOLYLINE', 'REGION', 'TEXT']);
function takesProp(k: string, e: Entity): boolean {
  if (k === 'linetype' || k === 'ltscale') return !NO_LINETYPE.has(e.type);
  if (k === 'thickness') return THICKNESS_KINDS.has(e.type) || (e.type === 'POLYLINE' && e.kind === '2d');
  return true;
}

/**
 * 폴리선의 그리는 세그먼트가 모두 같은 폭이면 그 폭, 폭이 바뀌면 null(MATCHPROP 폴리선 칸).
 * 정점 폭이 0이면 전역 폭으로 그리고(그리기·경로와 같은 셈), 열린 폴리선의 끝 정점 폭은 그리지 않아 세지 않는다.
 */
function uniformWidth(e: LwPolylineEntity): number | null {
  const cw = e.constantWidth || 0;
  const ws = e.widths;
  if (!ws) return cw;
  const n = lwCount(e);
  const segs = e.closed ? n : n - 1;
  let first: number | null = null;
  for (let i = 0; i < segs * 2; i++) {
    const w = ws[i]! || cw;
    if (first === null) first = w;
    else if (w !== first) return null;
  }
  return first ?? cw;
}

/** 원본 특성을 대상에 옮긴 사본(켠 설정만) */
export function matchProps(src: Entity, dst: Entity, on: ReadonlySet<string> = matchSettings()): Entity {
  const c = cloneEntity(dst) as unknown as Record<string, unknown>;
  const s = src as unknown as Record<string, unknown>;
  for (const k of COMMON_PROPS) {
    if (!on.has(k) || !takesProp(k, dst)) continue;
    if (s[k] === undefined) delete c[k];
    else c[k] = structuredClone(s[k]);
  }
  // 같은 종류끼리는 종류별 특성도(AutoCAD 기본 설정과 같게)
  // 문자 칸은 한 줄·여러 줄 문자에만(특성 설정 대화 상자 — 503차, 전에는 속성·속성 정의의 문자 스타일·높이도 덮었다. 주석 길 annoscale-match와 같은 짝)
  const textual = (t: string) => t === 'TEXT' || t === 'MTEXT';
  if (on.has('text') && textual(src.type) && textual(dst.type)) {
    c.style = s.style;
    if (src.type === dst.type) {
      c.height = s.height;
      if (src.type !== 'MTEXT') {
        c.widthFactor = s.widthFactor;
        c.oblique = s.oblique;
      }
    }
  }
  if (on.has('dimension') && src.type === 'DIMENSION' && dst.type === 'DIMENSION') {
    const d = c as unknown as DimensionEntity;
    d.dimStyle = (src as DimensionEntity).dimStyle;
    // 재지정은 DSTYLE 확장 자료와 함께 바꾼다(DWG 쓰기는 확장 자료를 그대로 쓴다 — edit/annot/override.ts). 전에는 overrides만 옮겨 DWG에 옛 재지정이 남았다
    const ov = (src as DimensionEntity).overrides;
    const cleared = applyOverrides(d, null);
    const set = ov && Object.keys(ov).length ? applyOverrides(cleared, ov) : cleared;
    if (set.overrides) d.overrides = set.overrides;
    else delete d.overrides;
    if (set.xdata) d.xdata = set.xdata;
    else delete d.xdata;
  }
  if (on.has('hatch') && src.type === 'HATCH' && dst.type === 'HATCH') {
    for (const k of ['patternName', 'solid', 'patternType', 'patternAngle', 'patternScale', 'patternDouble', 'patternLines', 'gradient', 'hatchStyle'] as const) c[k] = structuredClone(s[k]);
  }
  if (on.has('polyline') && src.type === 'LWPOLYLINE' && dst.type === 'LWPOLYLINE') {
    // Autodesk 특성 설정 대화 상자: 폴리선은 폭과 선종류 생성을 옮기고, 원본이 폭이 바뀌는 폴리선이면 폭은 옮기지 않는다(맞춤·고도도 옮기지 않는다).
    // 164차 — 전에는 원본의 전역 폭 칸(폭이 바뀌는 폴리선은 0)으로 대상 정점 폭을 모두 덮어 대상 폭을 지웠고, 선종류 생성은 옮기지 않았다
    c.plinegen = s.plinegen;
    const w = uniformWidth(src);
    if (w !== null) {
      c.constantWidth = w;
      // 정점 폭도 모두 그 폭으로(0이면 정점 폭 없음)
      c.widths = tidyWidths(new Float64Array(lwCount(dst) * 2).fill(w));
    }
  }
  if (on.has('table') && src.type === 'ACAD_TABLE' && dst.type === 'ACAD_TABLE' && s.tableStyle !== undefined) c.tableStyle = s.tableStyle;
  if (on.has('mleader') && src.type === 'MULTILEADER' && dst.type === 'MULTILEADER' && s.styleHandle !== undefined) c.styleHandle = s.styleHandle;
  return c as unknown as Entity;
}

export function registerEditCommands(app: App): void {
  // ------------------------------------------------------------- MATCHPROP
  app.register({
    name: 'MATCHPROP',
    aliases: ['MA', 'PAINTER'],
    title: '특성 일치',
    async run(ctx) {
      const st = app.active!;
      const r = await ctx.getEntity('원본 객체 선택:');
      if (!('handle' in r)) return;
      const src = st.doc.entityIndex.get(r.handle);
      if (!src) return;
      let on = matchSettings();
      // 이름 목록은 문장에 끼워 넣으므로 미리 화면 언어로(번역 사전은 문장 틀 "현재 활성 설정: {0}"만 안다)
      const status = () => ctx.print(`현재 활성 설정: ${MATCH_SETTINGS.filter((m) => on.has(m.key)).map((m) => uiText(m.short)).join(' ')}`);
      status();
      app.clearSelection();
      for (;;) {
        const r2 = await selectWithKeywords(ctx, '대상 객체 선택 또는 [설정(S)]:', [{ key: 'S', label: '설정' }], false);
        if ('keyword' in r2) {
          // 특성 설정 대화상자: 옮길 특성을 고른다
          const v = await form(
            '특성 설정',
            MATCH_SETTINGS.map((m) => ({ key: m.key, label: m.label, type: 'check' as const, value: on.has(m.key) })),
            { ok: '확인', note: '고른 특성만 원본에서 대상 객체로 옮깁니다.' },
          );
          if (v) {
            const was = on;
            on = new Set(MATCH_SETTINGS.map((m) => m.key).filter((k) => v[k]));
            setMatchSettings(on, was);
          }
          status();
          continue;
        }
        const hs = unlockedOnly(app, r2);
        if (!hs.length) break;
        const ops: EditOp[] = [];
        const blockOps: EditOp[] = [];
        // 주석 여부가 바뀌는 대상(120차): 레코드 작업까지 이 모듈이 다루므로 확정 고리를 거치지 않는 변경으로 따로 확정한다(같은 명령 취소 단계)
        const annoOps: EditOp[] = [];
        const extra = new Set<string>();
        const taken = new Set<string>();
        // 주석 길의 치수 그림 이름도 extra로 겹치지 않게 고른다
        let env: EditEnv | null = null;
        for (const h of hs) {
          if (h === src.handle) continue;
          const e = st.doc.entityIndex.get(h);
          const block = st.session.ownerOf(h);
          if (!e || !block) continue;
          const am = matchAnnotative(app, st, (env ??= { ...envFor(st), taken: extra }), block, src, e, on, (s, d) => matchProps(s, d, on));
          if (am) {
            pushAll(annoOps, am.ops);
            if (am.after.type === 'DIMENSION' && !am.drawn)
              try {
                pushAll(annoOps, dimensionBlockOps(st, am.after, true, extra));
              } catch {
                /* 생성기가 못 다루는 치수는 정의만 바꾼다 */
              }
            annoOps.push(st.session.hinted({ kind: 'modify', block, before: e, after: am.after }));
            continue;
          }
          let c = matchProps(src, e, on);
          if (JSON.stringify(c) === JSON.stringify(e)) continue;
          // 표 스타일이 바뀐 표는 표 그림 블록을 새 스타일로 다시 만든다(스타일을 고쳤을 때 restyleTablesOps와 같게 — 72차, 전에는 옛 그림이 남았다)
          if (c.type === 'ACAD_TABLE' && e.type === 'ACAD_TABLE' && c.tableStyle !== e.tableStyle) {
            const entry = findTableStyle(st.doc, c.tableStyle);
            const rt = entry ? readTable(e, st.doc) : null;
            if (entry && rt) {
              const up = updateTableOps(st.doc, () => st.session.newHandle(), e, block, rt.data, entry.style, entry.handle, taken);
              pushAll(blockOps, up.ops.filter((o) => o.kind !== 'modify'));
              // 표 정의는 다시 만든 것, 공통 특성(도면층·색 …)은 맞춘 것
              const t = { ...up.table } as unknown as Record<string, unknown>;
              const m = c as unknown as Record<string, unknown>;
              for (const k of COMMON_PROPS) {
                if (m[k] === undefined) delete t[k];
                else t[k] = m[k];
              }
              c = t as unknown as Entity;
            }
          }
          // 치수 스타일·재지정이 바뀐 치수는 치수 블록을 생성기로 다시 만든다(특성 팔레트와 같게 블록 작업이 먼저 — 71차, 전에는 옛 그림이 남았다)
          if (c.type === 'DIMENSION' && e.type === 'DIMENSION' && (c.dimStyle !== e.dimStyle || JSON.stringify(c.overrides) !== JSON.stringify(e.overrides)))
            try {
              pushAll(blockOps, dimensionBlockOps(st, c, true, extra));
            } catch {
              /* 생성기가 못 다루는 치수는 정의만 바꾼다 */
            }
          // 자리 짐작(108차 — 큰 선택의 특성 일치가 적용 때 블록 전체의 자리 표를 만들지 않게)
          ops.push(st.session.hinted({ kind: 'modify', block, before: e, after: c }));
        }
        app.clearSelection();
        commitOwn(st, 'MATCHPROP', annoOps, ctx.group);
        if (ops.length) st.session.commit({ label: 'MATCHPROP', ops: [...blockOps, ...ops], group: ctx.group });
      }
    },
  });

  // ------------------------------------------------------------- DRAWORDER
  app.register({
    name: 'DRAWORDER',
    aliases: ['DR'],
    title: '그리기 순서',
    async run(ctx, arg) {
      const hs = unlockedOnly(app, await ctx.getSelection());
      if (!hs.length) return;
      let mode = (arg ?? '').toUpperCase();
      if (!['A', 'U', 'F', 'B'].includes(mode)) {
        const r = await ctx.getPoint('객체 순서 옵션 입력 [객체 위로(A)/객체 아래로(U)/맨 앞으로(F)/맨 뒤로(B)] <맨 뒤로>:', {
          keywords: [
            { key: 'A', label: '객체 위로' },
            { key: 'U', label: '객체 아래로' },
            { key: 'F', label: '맨 앞으로' },
            { key: 'B', label: '맨 뒤로' },
          ],
        });
        mode = 'keyword' in r ? r.keyword : 'B';
      }
      let ref: string[] = [];
      if (mode === 'A' || mode === 'U') {
        app.clearSelection();
        ref = await ctx.getSelection('참조 객체 선택:', { noPickfirst: true });
        if (!ref.length) return;
      }
      const n = reorder(app, hs, mode as 'A' | 'U' | 'F' | 'B', ref);
      app.clearSelection();
      ctx.print(n ? `객체 ${n}개의 그리기 순서를 바꿨습니다.` : '바꿀 것이 없습니다.');
    },
  });
  app.register({ name: 'TEXTTOFRONT', title: '문자·치수 맨 앞으로', run: (ctx) => {
    const st = app.active!;
    const space = st.doc.blocks.get(st.space)!;
    // 659차: 그리기 순서도 객체를 바꾸는 것 — 잠긴 도면층의 객체는 빼고 알린다(DRAWORDER와 같은 `unlockedOnly` — AutoCAD 도면층 잠금)
    const hs = unlockedOnly(app, space.entities.filter((e) => e.type === 'TEXT' || e.type === 'MTEXT' || e.type === 'DIMENSION' || e.type === 'MULTILEADER' || e.type === 'LEADER').map((e) => e.handle));
    const n = reorder(app, hs, 'F', []);
    ctx.print(`문자·치수 ${n}개를 맨 앞으로 옮겼습니다.`);
  } });
  app.register({ name: 'HATCHTOBACK', title: '해치 맨 뒤로', run: (ctx) => {
    const st = app.active!;
    const space = st.doc.blocks.get(st.space)!;
    const n = reorder(app, unlockedOnly(app, space.entities.filter((e) => e.type === 'HATCH').map((e) => e.handle)), 'B', []);
    ctx.print(`해치 ${n}개를 맨 뒤로 옮겼습니다.`);
  } });

  // ------------------------------------------------------------- TEXTEDIT
  app.register({
    name: 'TEXTEDIT',
    aliases: ['ED', 'DDEDIT'],
    title: '문자 편집',
    async run(ctx, arg) {
      const st = app.active!;
      // 두 번 누르기: 핸들(@점)을 받아 그 객체 하나만 고친다
      if (arg) {
        const [hd, at] = arg.split('@');
        const m = at ? /^(-?[\d.e+-]+),(-?[\d.e+-]+)$/i.exec(at) : null;
        if (st.doc.entityIndex.has(hd!.toUpperCase())) {
          await editText(app, hd!.toUpperCase(), ctx, m ? { x: Number(m[1]), y: Number(m[2]) } : null);
          app.clearSelection();
          return;
        }
      }
      // 이 명령 안에서 고친 것들(명령 취소(U)로 하나씩 되돌린다)
      const done: number[] = [];
      for (;;) {
        const mode = textEditMode(st.doc);
        const r = await ctx.getEntity('주석 객체 선택 또는 [명령 취소(U)/모드(M)]:', [
          { key: 'U', label: '명령 취소' },
          { key: 'M', label: '모드' },
        ]);
        if ('keyword' in r) {
          if (r.keyword === 'U') {
            const n = done.pop();
            if (n === undefined) ctx.print('명령 취소할 것이 없습니다.');
            else st.session.undoLastStep(ctx.group, n);
            continue;
          }
          const k = await ctx.getPoint(`문자 편집 모드 옵션 입력 [단일(S)/다중(M)] <${mode === 0 ? '단일' : '다중'}>:`, {
            keywords: [
              { key: 'S', label: '단일' },
              { key: 'M', label: '다중' },
            ],
          });
          if ('keyword' in k) setTextEditMode(st.doc, k.keyword === 'S' ? 0 : 1);
          continue;
        }
        if (!('handle' in r)) return;
        const before = st.session.opsInGroup(ctx.group);
        await editText(app, r.handle, ctx, r.point);
        const added = st.session.opsInGroup(ctx.group) - before;
        if (added > 0) done.push(added);
        app.clearSelection();
        if (textEditMode(st.doc) === 0) return;
      }
    },
  });

  // 문자·여러 줄 문자·속성 정의·치수·다중 지시선·공차·지시선을 두 번 누르면 TEXTEDIT(AutoCAD와 같다)
  addHook(app.dblClickHandlers, {
    name: 'textedit',
    dblclick(handle, entity, point) {
      if (!isTextEditable(entity) || app.busyCommand) return false;
      app.setSelection([handle], 'replace');
      void app.run('TEXTEDIT', `${handle}@${point.x},${point.y}`);
      return true;
    },
  });

  // ------------------------------------------------------------- PURGE
  app.register({
    name: 'PURGE',
    aliases: ['PU'],
    title: '소거',
    async run(ctx) {
      const st = app.active!;
      const doc = st.doc;
      const found = purgeable(app);
      const named = purgeableNamed(doc);
      const apps = purgeableRegApps(doc);
      const zeroEmpty = removeWhereOps(doc, (e) => zeroLength(e) || emptyText(e));
      const counts: Record<string, number> = {
        blocks: found.blocks.length,
        layers: found.layers.length,
        linetypes: found.linetypes.length,
        textStyles: found.textStyles.length,
        dimStyles: found.dimStyles.length,
        mleaderStyles: named.mleaderStyles.length,
        tableStyles: named.tableStyles.length,
        mlineStyles: named.mlineStyles.length,
        groups: named.groups.length,
        regApps: apps.length,
      };
      const total = Object.values(counts).reduce((a, b) => a + b, 0);
      if (!total && !zeroEmpty.length) {
        ctx.print('소거할 항목이 없습니다.');
        return;
      }
      const item = (key: string, label: string): FormField => ({ key, label: `${label} (${counts[key]})`, type: 'check', value: counts[key]! > 0 });
      const v = await form(
        '소거',
        [
          item('blocks', '블록'),
          item('layers', '도면층'),
          item('linetypes', '선종류'),
          item('textStyles', '문자 스타일'),
          item('dimStyles', '치수 스타일'),
          item('mleaderStyles', '다중 지시선 스타일'),
          item('tableStyles', '테이블 스타일'),
          item('mlineStyles', '다중선 스타일'),
          item('groups', '그룹'),
          item('regApps', '등록된 응용프로그램'),
          // AutoCAD처럼 기본은 끔(형상을 지운다)
          { key: 'zeroEmpty', label: `0 길이 형상과 빈 문자 객체 (${zeroEmpty.length})`, type: 'check', value: false },
        ],
        { ok: '소거', note: '쓰이지 않는 항목만 지웁니다. 명령 취소(U)로 되돌릴 수 있습니다.' },
      );
      if (!v) return;
      const ops: EditOp[] = [];
      if (v.blocks)
        for (const k of found.blocks) {
          ops.push({ kind: 'blockDef', key: k, before: st.doc.blocks.get(k)!, after: null });
          const rec = st.doc.blockRecords.get(k);
          if (rec) ops.push({ kind: 'blockRecord', key: k, before: rec, after: null });
        }
      if (v.layers) for (const k of found.layers) ops.push({ kind: 'layer', key: k, before: st.doc.layers.get(k)!, after: null });
      if (v.linetypes) for (const k of found.linetypes) ops.push({ kind: 'linetype', key: k, before: st.doc.linetypes.get(k)!, after: null });
      if (v.textStyles) for (const k of found.textStyles) ops.push({ kind: 'textStyle', key: k, before: st.doc.textStyles.get(k)!, after: null });
      if (v.dimStyles) for (const k of found.dimStyles) ops.push({ kind: 'dimStyle', key: k, before: st.doc.dimStyles.get(k)!, after: null });
      const namedSel = (['mleaderStyles', 'tableStyles', 'mlineStyles', 'groups'] as const).filter((k) => v[k]).flatMap((k) => named[k]);
      // 등록된 응용프로그램(수십만 개로 불어난 도면이 있다)·0 길이 형상(객체 수를 따른다)은 펼치지 않고 붙인다(110차)
      pushAll(ops, purgeNamedOps(doc, namedSel));
      if (v.regApps) pushAll(ops, purgeRegAppOps(doc, apps));
      let removed = 0;
      if (v.zeroEmpty) {
        pushAll(ops, zeroEmpty);
        removed = zeroEmpty.length;
      }
      if (!ops.length) return;
      st.session.commit({ label: 'PURGE', ops });
      // 소거한 항목 수: 고른 표 항목·블록·이름 있는 객체·응용프로그램(함께 지운 확장 사전·블록 레코드·사전 항목은 세지 않는다)
      const tableItems = (['blocks', 'layers', 'linetypes', 'textStyles', 'dimStyles'] as const).reduce((a, k) => a + (v[k] ? found[k].length : 0), 0);
      const items = tableItems + namedSel.length + (v.regApps ? apps.length : 0);
      ctx.print(`항목 ${items}개를 소거했습니다.`);
      if (removed) ctx.print(`0 길이 형상과 빈 문자 객체 ${removed}개를 지웠습니다.`);
    },
  });
}

/** 순서 목록에서 고른 객체를 맨 앞(F)·맨 뒤(B)·참조 위(A)·아래(U)로 옮긴 새 목록. 옮길 자리가 없으면 null */
function moved(list: readonly Entity[], set: ReadonlySet<string>, mode: 'A' | 'U' | 'F' | 'B', ref: readonly string[]): Entity[] | null {
  const picked = list.filter((e) => set.has(e.handle));
  const rest = list.filter((e) => !set.has(e.handle));
  let at: number;
  if (mode === 'F') at = rest.length;
  else if (mode === 'B') at = 0;
  else {
    const refSet = new Set(ref);
    const idx = rest.map((e, i) => (refSet.has(e.handle) ? i : -1)).filter((i) => i >= 0);
    if (!idx.length) return null;
    at = mode === 'A' ? maxOf(idx) + 1 : minOf(idx);
  }
  return [...rest.slice(0, at), ...picked, ...rest.slice(at)];
}

/**
 * 그리기 순서 바꾸기: 고른 객체를 맨 앞(F)·맨 뒤(B)·참조 위(A)·아래(U)로.
 * 블록에 그리기 순서 표(ACAD_SORTENTS)가 있으면 화면 순서(표 순서)로 계산해 표를 같은 편집 단계에서 고친다(AutoCAD와 같다).
 */
export function reorder(app: App, handles: string[], mode: 'A' | 'U' | 'F' | 'B', ref: string[]): number {
  const st = app.active!;
  const ops: EditOp[] = [];
  // 공간(블록)별로
  const byBlock = new Map<string, string[]>();
  for (const h of handles) {
    const b = st.session.ownerOf(h);
    if (!b) continue;
    let l = byBlock.get(b);
    if (!l) byBlock.set(b, (l = []));
    l.push(h);
  }
  let count = 0;
  for (const [bk, hs] of byBlock) {
    const block = st.doc.blocks.get(bk)!;
    const set = new Set(hs);
    const list = block.entities;
    const next = moved(list, set, mode, ref);
    const visualNext = moved(drawOrder(st.doc, bk), set, mode, ref);
    const tableOp = visualNext ? sortentsOp(st.doc, bk, visualNext) : null;
    const listChanged = !!next && !next.every((e, i) => e === list[i]);
    if (!listChanged && !tableOp) continue;
    if (listChanged) {
      // 지우고(뒤에서부터) 새 자리에 넣기(앞에서부터)
      const at = next!.findIndex((e) => set.has(e.handle));
      const picked = list.filter((e) => set.has(e.handle));
      const removes: EditOp[] = [];
      list.forEach((e, i) => {
        if (set.has(e.handle)) removes.push({ kind: 'remove', block: bk, entity: e, index: i });
      });
      pushAll(ops, removes.reverse());
      picked.forEach((e, j) => ops.push({ kind: 'add', block: bk, entity: e, index: at + j }));
    }
    if (tableOp) ops.push(tableOp);
    count += hs.length;
  }
  if (ops.length) st.session.commit({ label: 'DRAWORDER', ops, rebuildNow: true });
  return count;
}

/** TEXTEDITMODE(0 단일, 1 다중 — 기본). 도면마다 여는 동안 */
const editModes = new WeakMap<object, number>();
export function textEditMode(doc: object): number {
  return editModes.get(doc) ?? 1;
}
export function setTextEditMode(doc: object, v: number): void {
  editModes.set(doc, v ? 1 : 0);
}

/**
 * 문자·여러 줄 문자·속성 정의·치수 문자·다중 지시선 문자·공차·지시선 주석·블록 속성을 고친다(제자리 편집기).
 * 바꿨으면 true. ctx가 있으면 그 명령의 묶음으로 확정한다.
 */
export async function editText(app: App, handle: string, ctx?: CommandContext, point?: Pt | null): Promise<boolean> {
  return editEntityText(app, handle, ctx, point);
}

/** 쓰이지 않는 표 항목과 블록 */
export function purgeable(app: App): { layers: string[]; linetypes: string[]; textStyles: string[]; dimStyles: string[]; blocks: string[] } {
  const d = app.active!.doc;
  const usedLayers = new Set<string>(['0', 'DEFPOINTS', tableKey(String(d.header.get('$CLAYER') ?? '0'))]);
  const usedLt = new Set<string>(['BYLAYER', 'BYBLOCK', 'CONTINUOUS', tableKey(String(d.header.get('$CELTYPE') ?? 'BYLAYER'))]);
  const usedTs = new Set<string>(['STANDARD', tableKey(String(d.header.get('$TEXTSTYLE') ?? 'STANDARD'))]);
  const usedDs = new Set<string>(['STANDARD', tableKey(String(d.header.get('$DIMSTYLE') ?? 'STANDARD'))]);
  const usedBlocks = new Set<string>();
  const visit = (e: Entity) => {
    const a = e as Entity & Record<string, unknown>;
    usedLayers.add(tableKey(e.layer));
    usedLt.add(tableKey(e.linetype));
    if (typeof a.style === 'string') usedTs.add(tableKey(a.style));
    if (e.type === 'INSERT') {
      usedBlocks.add(tableKey(e.block));
      for (const at of e.attribs) visit(at);
    }
    if (e.type === 'DIMENSION') {
      usedDs.add(tableKey(e.dimStyle));
      if (e.block) usedBlocks.add(tableKey(e.block));
    }
    if (e.type === 'ACAD_TABLE' || e.type === 'MULTILEADER') {
      const b = (a.block as string | undefined) ?? (a.blockName as string | undefined);
      if (b) usedBlocks.add(tableKey(b));
    }
    // 33차: 표 셀의 문자 스타일 재지정(확장 자료)과 AutoCAD 표 원본 태그의 문자 스타일(7) — 문자가 빈 셀은 표 그림에 문자 객체가 없어도 쓰인다
    for (const n of tableTextStyleRefs(e)) usedTs.add(tableKey(n));
  };
  for (const b of d.blocks.values()) for (const e of b.entities) visit(e);
  // 555차: 다중 지시선(내용·화살촉 블록 핸들)과 다중 지시선 스타일이 가리키는 블록 — 그리기와 같은 지도로 푼다.
  // 위 MULTILEADER 갈래는 다중 지시선에 없는 이름 필드만 봐, 다중 지시선이 그리는 블록을 어떤 핸들이든 소거했다
  for (const k of mleaderBlockRefs(d)) usedBlocks.add(k);
  for (const l of d.layers.values()) usedLt.add(tableKey(l.linetype));
  for (const ds of d.dimStyles.values()) {
    for (const v of Object.values(ds as unknown as Record<string, unknown>)) {
      if (typeof v === 'string') {
        const k = tableKey(v);
        if (d.textStyles.has(k)) usedTs.add(k);
        if (d.blocks.has(k)) usedBlocks.add(k);
        if (d.linetypes.has(k)) usedLt.add(k);
      }
    }
  }
  // 자식 치수 스타일(부모$0~$7: 각도·지름·반지름 등 치수 종류별 값)은 부모가 쓰이면 쓰인다 — 이 앱도 새 치수에 자식 값을 쓴다.
  // 자식이 쓰이면 부모도 남긴다
  for (const k of d.dimStyles.keys()) {
    const m = /^(.*)\$[0-7]$/.exec(k);
    if (!m) continue;
    if (usedDs.has(m[1]!)) usedDs.add(k);
    else if (usedDs.has(k)) usedDs.add(m[1]!);
  }
  // 문자 무늬가 있는 선종류가 쓰는 문자 스타일
  for (const lt of d.linetypes.values()) for (const el of lt.elements ?? []) if (el.styleHandle) for (const ts of d.textStyles.values()) if (ts.handle === el.styleHandle) usedTs.add(tableKey(ts.name));
  // 33차: 테이블 스타일의 셀 스타일(제목·머리글·데이터)이 쓰는 문자 스타일(치수 스타일의 문자 스타일처럼 쓰이는 것으로 센다)
  for (const s of listTableStyles(d)) for (const k of ['title', 'header', 'data'] as const) if (s.style.cells[k].textStyle) usedTs.add(tableKey(s.style.cells[k].textStyle));
  // 쓰이지 않는 블록 안의 객체가 쓰는 블록·도면층은 아직 쓰이는 것으로 본다(한 번 더 PURGE하면 지워진다)
  const blocks = [...d.blocks.entries()]
    .filter(([k, b]) => !isLayoutBlock(k) && !b.name.startsWith('*') && !(b.flags & 4) && !b.name.includes('|') && !usedBlocks.has(k))
    .map(([k]) => k);
  return {
    layers: [...d.layers.keys()].filter((k) => !usedLayers.has(k) && !k.includes('|')),
    linetypes: [...d.linetypes.keys()].filter((k) => !usedLt.has(k) && !k.includes('|')),
    textStyles: [...d.textStyles.entries()].filter(([k, s]) => !usedTs.has(k) && s.name !== '' && !(s.flags & 1) && !k.includes('|')).map(([k]) => k),
    dimStyles: [...d.dimStyles.keys()].filter((k) => !usedDs.has(k) && !k.includes('|')),
    blocks,
  };
}
