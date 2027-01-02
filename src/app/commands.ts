/** 1단계 명령: 보기·조회·도면층·파일 */
import { type AcisCurve, type AcisEntity, type CircleEntity, type Entity, type Vec3, entityDefaults, tableKey } from '../core/model';
import { packLw } from '../core/lwpoly';
import { entityPath } from '../edit/geom/path';
import { isPlanarExt } from '../edit/geom/ocs';
import { type Mat, apply, applyDir, planInvert, withOcs } from '../geom/matrix';
import { type MassProps, type RegionLoop, curveLoop, massPropsOfGroups, regionGroups, wiresToRings } from '../edit/geom/massprop';
import { type TiltedMass, pieceCurve, pieceRing, tiltedMass } from '../edit/geom/tiltmass';
import { type Fill, plainFill } from '../edit/util/fill';
import { baseName, download } from './export';
import { formatAngle, formatLength, parseLength, unitAbbr } from '../core/units';
import type { App, CommandContext, EntityPick, PointResult } from './app';
import { CancelError } from './app';
import type { DocState } from './docstate';
import { type LayerPatch, patchLayers } from './layers';
import { type ListFrame, entityLength, entityProperties, typeName, zeroish } from './inquiry';
import type { Pt } from './view';
import { h } from './ui/dom';
import { type MeasureFormat, angleResult, areaResult, distance3d, distanceResult, pointResult, radiusResult, totalAreaResult, volumeResult } from './measure-result';
import { type Ucs, WORLD, currentUcs, dirToUcs, isWorld, toUcs } from './ucs';
import { displayDirection } from './polar';
import { type MultiHost, type PathVertex, encloses, measureMultiple } from './distmulti';
import { polyPreview } from './draw';
import type { ViewportSnap } from './snap';
import type { ViewportXf } from './scene';
import { type PaperPick, modelToPaperVp, paperProjection, paperToModelVp, projectedDelta } from './vpsnap';
import { type LimitsRect, parseZoomFactor } from './vpzoom';
import { ft } from './filetext';
import { uiFill, uiText } from './i18n-text';
import { padWide, textWidth } from './util2-ui';
import { VP_PICK } from './dimcmds';
import { type Extents, type Target, areaCaution, areaOf, sideAt, targetOf } from './measurepick';
import { quickFirst, setDocVar } from './docvars';

function pointOf(r: PointResult): Pt | null {
  return 'point' in r ? r.point : null;
}

async function needPoint(ctx: CommandContext, prompt: string, base?: Pt | null): Promise<Pt> {
  for (;;) {
    const r = await ctx.getPoint(prompt, { base });
    if ('enter' in r) throw new CancelError();
    const p = pointOf(r);
    if (p) return p;
  }
}

/** 이 창에서 MEASUREGEOM이 마지막에 쓴 옵션(MEASUREMODE 0이 그것으로 시작한다 — 776차) */
const lastOption = new WeakMap<App, string>();

/** 조회 명령(DIST·MEASUREGEOM 거리·ID)의 점: 평면 좌표와 그 Z */
type Pt3 = Pt & { z: number };

/**
 * 점 결과의 Z: 좌표에 준 Z(x,y,z·@ 상대 좌표·점 필터), 객체에 잡힌 스냅 점의 Z(snapZ — OSNAPZ 0, 1이면 고도), 아니면 지금 고도
 * (도움말 DIST: Z를 생략한 점은 지금 고도. ID: 3D 객체에 스냅하면 Z는 그 객체의 고른 지점의 Z)
 */
function point3(app: App, r: Extract<PointResult, { point: Pt }>): Pt3 {
  return { x: r.point.x, y: r.point.y, z: r.z !== undefined && Number.isFinite(r.z) ? r.z : app.elevation() };
}

/** 다음 점 요청의 기준점: 고도가 아닌 Z면 함께(@ 상대 좌표·동적 입력·직접 거리가 그 Z를 잇는다 — LINE과 같다) */
function base3(app: App, p: Pt3): Pt & { z?: number } {
  return p.z !== app.elevation() ? p : { x: p.x, y: p.y };
}

async function needPoint3(app: App, ctx: CommandContext, prompt: string, base?: Pt3): Promise<Pt3> {
  for (;;) {
    const r = await ctx.getPoint(prompt, { base: base ? base3(app, base) : null, snapZ: true });
    if ('enter' in r) throw new CancelError();
    if ('point' in r) return point3(app, r);
  }
}

/** DIST의 첫 점: 도면 공간에서는 뷰포트에 보이는 모형 객체에도 스냅하고 그 스냅(투영 거리)을 함께 */
async function needDistPoint(app: App, ctx: CommandContext, prompt: string): Promise<{ p: Pt3; vp: ViewportSnap | null }> {
  for (;;) {
    const r = await ctx.getPoint(prompt, { snapZ: true, viewportSnaps: true });
    if ('enter' in r) throw new CancelError();
    if ('point' in r) return { p: point3(app, r), vp: r.snap?.viewport ?? null };
  }
}

/** DIST와 MEASUREGEOM 거리: 첫 점 a(뷰포트 안 모형 스냅 va)와 둘째 점의 입력 r로 두 점이나 다중 점의 거리를 알린다. 잴 입력이 아니면 false */
async function measureTo(app: App, ctx: CommandContext, a: Pt3, va: ViewportSnap | null, r: PointResult): Promise<boolean> {
  if ('enter' in r || 'keyword' in r) {
    await multiDistance(app, ctx, a, { vp: va });
    return true;
  }
  if (!('point' in r)) return false;
  const b = point3(app, r);
  const vb = r.snap?.viewport ?? null;
  const vx = distProjection(app, [
    { p: a, viewport: va },
    { p: b, viewport: vb },
  ]);
  reportDistance(app, ctx, a, b, vx && va && vb ? projectedDelta(vx, va.model, vb.model) : undefined);
  return true;
}

/**
 * 도면 공간 DIST의 투영 뷰포트(vpsnap.ts — 도움말 DIST: 단일 뷰포트에 보이는 모형 공간 객체에 객체 스냅을 쓰면 화면과 나란한 평면에
 * 투영한 2D 모형 공간 거리). 배치의 도면 공간이고 점이 모두 같은 뷰포트 하나의 모형 스냅일 때만, 아니면 null
 */
function distProjection(app: App, pts: readonly PaperPick[]): ViewportXf | null {
  return paperProjection(app.active!, pts);
}

const VP_LOCKED_MSG = '화면표시가 잠긴 뷰포트는 축척을 바꾸지 않습니다.';

/**
 * ZOOM 축척 입력(도움말 ZOOM 축척): nX는 현재 뷰에 대해(MSPACE면 뷰포트 가운데를 두고), nXP는 도면 공간 단위에 대해 — 뷰포트 안 모형
 * 공간이면 뷰포트 축척을 n으로(화면표시가 잠긴 뷰포트는 축척을 바꾸지 않는다), 뷰포트 밖이면 이전처럼 nX.
 * 접미사 없는 n은 도면 한계에 대해(23차 — 2면 도면 한계로 줌했을 때 크기의 두 배, 뷰 가운데 그대로). 한계를 쓸 수 없으면 nX처럼
 */
function zoomByFactor(app: App, ctx: CommandContext, f: { n: number; unit: '' | 'x' | 'xp' }): void {
  if (f.unit === 'xp') {
    const r = app.view.zoomPaperScale(f.n);
    if (r === 'locked') ctx.print(VP_LOCKED_MSG, 'err');
    if (r !== 'none') return;
  }
  if (f.unit === '') {
    const lim = zoomLimitsOf(app);
    if (lim && app.view.zoomLimits(f.n, lim)) return;
  }
  app.view.zoomCenter(f.n);
}

/**
 * ZOOM n과 전체(A — 24차)의 기준 한계(도움말 ZOOM 축척 n — 도면 한계, LIMITS가 정한 격자 한계): 모형 공간과 뷰포트 안 모형 공간(MSPACE)은 모형 한계
 * ($LIMMIN·$LIMMAX), 배치의 도면 공간은 그 배치의 한계(없으면 $PLIMMIN·$PLIMMAX — LIMITS·STATUS와 같다). 값이 없으면 null
 */
function zoomLimitsOf(app: App): LimitsRect | null {
  const st = app.active;
  if (!st) return null;
  const h = st.doc.header;
  const v2 = (k: string) => {
    const v = h.get(k);
    return v && typeof v === 'object' && Number.isFinite(v.x) && Number.isFinite(v.y) ? { x: v.x, y: v.y } : null;
  };
  const layout = st.isModel ? null : st.layoutFor(st.space);
  const lo = st.isModel ? v2('$LIMMIN') : (layout?.limitsMin ?? v2('$PLIMMIN'));
  const hi = st.isModel ? v2('$LIMMAX') : (layout?.limitsMax ?? v2('$PLIMMAX'));
  return lo && hi ? { x0: lo.x, y0: lo.y, x1: hi.x, y1: hi.y } : null;
}

/** LIST가 일반 특성 가운데 보이는 것(도움말 LIST: BYLAYER가 아닐 때의 색상·선종류·선가중치·투명도, 0이 아닌 두께) */
const LIST_GENERAL = new Set(['색상', '선종류', '선가중치', '투명도', '두께']);

const L = (app: App, v: number) => formatLength(v, app.active!.units);
const area = (app: App, v: number) => {
  const u = app.active!.units;
  return formatLength(v, { lunits: u.lunits === 3 || u.lunits === 4 ? 2 : u.lunits, luprec: u.luprec });
};
/**
 * 길이 글 뒤의 단위 꼬리(INSUNITS 약자, 앞에 빈칸 — 단위 없는 도면은 빈 글). 건축·공학 단위(LUNITS 3·4)는 길이 글이 이미 피트-인치(`4'-2"`)라 붙이지 않는다
 * (240차 — 전에는 `4'-2" in`처럼 단위가 두 번 적혔다. Autodesk UNITS 도움말: 두 꼴은 피트-인치로 보이고 도면 단위 하나를 1인치로 본다.
 * 상태 막대 좌표·LIST 객체 줄·DIST 증분 줄도 꼬리 없이 쓴다). DIST·MEASUREGEOM·다중 점·LIST 합계·결과 카드가 이 꼬리를 쓴다
 */
const unitSuffix = (app: App) => {
  const u = app.active!.units;
  if (u.lunits === 3 || u.lunits === 4) return '';
  const a = unitAbbr(u.insunits);
  return a ? ` ${a}` : '';
};
/** DIST·MEASUREGEOM 거리의 XY 평면으로부터의 각도 글: 기운 각도라 측량 단위(방위)가 아니라 도/분/초로. 명령행과 결과 카드가 함께 쓴다(266차) */
const riseAngle = (app: App, a: number) => {
  const u = app.active!.units;
  return formatAngle(a, u.aunits === 4 ? { aunits: 1, auprec: u.auprec } : u);
};
/** 측정 결과 값(휴대폰 보기 모드의 결과 카드)을 명령행 글과 같은 단위 형식으로 */
const measureFormat = (app: App): MeasureFormat => {
  const abbr = unitAbbr(app.active!.units.insunits);
  return {
    length: (v) => L(app, v),
    angle: (a) => formatAngle(a, app.active!.units),
    rise: (a) => riseAngle(app, a),
    area: (v) => area(app, v),
    unit: unitSuffix(app),
    // 면적 글은 건축·공학 단위도 소수(area)라 제곱 단위는 길이 꼬리와 따로 그대로 붙인다(240차)
    areaUnit: abbr ? ` ${abbr}²` : '',
  };
};

export function registerCommands(app: App): void {
  // ------------------------------------------------------------- 화면
  app.register({
    name: 'ZOOM',
    aliases: ['Z'],
    title: '확대/축소',
    transparent: true,
    async run(ctx, arg) {
      const kws = [
        { key: 'A', label: '전체' },
        { key: 'C', label: '중심' },
        { key: 'E', label: '범위' },
        { key: 'P', label: '이전' },
        { key: 'W', label: '윈도우' },
        { key: 'O', label: '객체' },
        { key: 'S', label: '축척' },
      ];
      let r: PointResult = arg ? { keyword: arg.toUpperCase() } : await ctx.getPoint('윈도우 구석 지정, 축척 비율(nX 또는 nXP) 입력, 또는 [전체(A)/중심(C)/범위(E)/이전(P)/윈도우(W)/객체(O)/축척(S)] <실시간>:', { keywords: kws, allowText: true });
      if ('text' in r) {
        const f = parseZoomFactor(r.text);
        if (f) {
          zoomByFactor(app, ctx, f);
          return;
        }
        r = { keyword: r.text.toUpperCase() };
      }
      if ('enter' in r) {
        ctx.print('휠을 굴리거나 가운데 버튼으로 끌어 확대·이동하십시오.');
        return;
      }
      if ('point' in r) {
        const a = r.point;
        const b = await needPoint(ctx, '반대 구석 지정:', a);
        app.view.zoomRect(a.x, a.y, b.x, b.y);
        return;
      }
      const k = (r as { keyword: string }).keyword;
      // 전체(A): 보이는 객체의 범위와 도면 한계(LIMITS) 가운데 큰 쪽(도움말 ZOOM 전체 — 둘을 함께 담는다), 범위(E): 객체 범위만.
      // 다른 명령 안의 투명 ZOOM('ZOOM)에서는 전체(A)를 쓰지 않고 알린다(25차 — 도움말 ZOOM 전체: 늘 도면을 재생성하므로 투명하게 쓸 수 없다).
      // 다른 옵션은 그대로 투명하게 돈다
      // 장면 범위는 편집 뒤 다시 그리기 전까지 옛 값이다. 범위를 쓰는 옵션은 미뤄 둔 다시 그리기를 먼저 끝낸다
      if (app.active && (k === 'E' || (k === 'A' && !ctx.transparent))) await app.edits.flush(app.active);
      if (k === 'A' && ctx.transparent) ctx.print('전체(A)는 도면을 늘 재생성하므로 다른 명령 중에 투명하게 쓸 수 없습니다.', 'err');
      else if (k === 'A') app.view.zoomAll(zoomLimitsOf(app));
      else if (k === 'E') app.view.zoomExtents();
      else if (k === 'P') {
        if (!app.view.zoomPrevious()) ctx.print('이전 화면이 없습니다.');
      } else if (k === 'W') {
        const a = await needPoint(ctx, '첫 번째 구석 지정:');
        const b = await needPoint(ctx, '반대 구석 지정:', a);
        app.view.zoomRect(a.x, a.y, b.x, b.y);
      } else if (k === 'O') {
        const hs = await app.selectedOrPick(ctx);
        // 구성선과 광선은 범위에 들지 않는다(Autodesk "About Construction Lines and Rays"): 그것만 골랐으면 말없이 두지 않고 알린다(768차)
        if (hs.length && !zoomToHandles(app, hs)) ctx.print('고른 객체에 범위가 없어 화면을 그대로 둡니다. 끝없는 구성선과 광선은 범위에 들지 않습니다.');
      } else if (k === 'C') {
        // 도움말 ZOOM 중심: 중심점과 배율 또는 높이(높이가 작을수록 크게). 배율은 축척과 같은 nX·nXP, Enter는 지금 높이
        const c = await needPoint(ctx, '중심점 지정:');
        const cur = app.view.viewHeight();
        for (;;) {
          const t = await ctx.getPoint(`배율 또는 높이 입력 <${L(app, cur)}>:`, { allowText: true });
          if ('enter' in t) {
            app.view.zoomCenterAt(c.x, c.y);
            return;
          }
          if (!('text' in t)) continue;
          // 높이는 안내의 기본값처럼 피트-인치로도 적는다(771차 — 전에는 건축 단위 도면에서 보인 값을 그대로 적어도 거절했다)
          const len = parseLength(t.text) ?? 0;
          const f = parseZoomFactor(t.text) ?? (len > 0 ? { n: len, unit: '' as const } : null);
          if (!f) {
            ctx.print('0보다 큰 값을 입력하십시오.', 'err');
            continue;
          }
          let height = f.unit === 'x' ? cur / f.n : f.n;
          if (f.unit === 'xp') {
            const vp = app.view.msViewport();
            if (vp?.locked) {
              ctx.print(VP_LOCKED_MSG, 'err');
              return;
            }
            // 뷰포트 안이면 뷰포트 축척 n(뷰 높이 = 뷰포트 높이 ÷ n), 밖이면 이전처럼 nX
            height = vp ? vp.height / f.n : cur / f.n;
          }
          app.view.zoomCenterAt(c.x, c.y, height);
          return;
        }
      } else if (k === 'S') {
        for (;;) {
          const t = await ctx.getPoint('축척 비율 입력(nX 또는 nXP):', { allowText: true });
          if (!('text' in t)) return;
          const f = parseZoomFactor(t.text);
          if (f) return zoomByFactor(app, ctx, f);
          // 못 읽는 글은 중심(C)처럼 알리고 다시 묻는다(771차 — 전에는 말없이 끝났다)
          ctx.print('0보다 큰 값을 입력하십시오.', 'err');
        }
      }
    },
  });
  app.register({ name: 'ZOOMEXTENTS', aliases: ['ZE'], title: '범위 줌', transparent: true, run: () => app.view.zoomExtents() });
  app.register({ name: 'ZOOMPREVIOUS', aliases: ['ZP'], title: '이전 화면', transparent: true, run: () => void app.view.zoomPrevious() });
  app.register({ name: 'ZOOMIN', title: '확대', transparent: true, run: () => app.view.zoomCenter(2) });
  app.register({ name: 'ZOOMOUT', title: '축소', transparent: true, run: () => app.view.zoomCenter(0.5) });
  app.register({
    name: 'PAN',
    aliases: ['P'],
    title: '초점이동',
    transparent: true,
    async run(ctx) {
      ctx.print('가운데 버튼으로 끌거나, 두 점을 찍어 이동합니다.');
      const a = await needPoint(ctx, '기준점 지정:');
      const b = await needPoint(ctx, '두 번째 점 지정:', a);
      // 배율은 그대로(MSPACE면 그 뷰포트의 뷰를 옮긴다 — 이전에는 화면 크기 창을 뷰포트에 맞춰 축소했다)
      app.view.panWorld(b.x - a.x, b.y - a.y);
    },
  });
  app.register({
    name: 'REGEN',
    aliases: ['RE', 'REGENALL', 'REA'],
    title: '재생성',
    async run() {
      // FIELDEVAL 재생성 비트(fieldcmds는 app.ts와 순환하므로 동적으로)
      (await import('./fieldcmds')).updateFieldsOn(app, 'regen');
      app.active?.touchLayers();
      app.view.requestRender();
    },
  });

  // ------------------------------------------------------------- 조회
  app.register({
    name: 'DIST',
    aliases: ['DI'],
    title: '거리',
    // 도움말 DIST: 투명 사용('DIST) — 다른 명령의 프롬프트에서 재고 그 명령으로 돌아간다. 단추·메뉴로 시작하면 이전처럼 앞 명령을 끝낸다
    quotedTransparent: true,
    async run(ctx) {
      // 배치의 도면 공간에서는 뷰포트에 보이는 모형 객체에도 스냅하고, 두 점이 같은 뷰포트 하나의 모형 스냅이면 투영 거리(vpsnap.ts)
      const { p: a, vp: va } = await needDistPoint(app, ctx, '첫 번째 점 지정:');
      // <다중 점>은 기본값(Enter — 도움말 용어집: 꺾쇠 괄호 안 값은 Enter로 받는 기본값), M도 같다
      for (;;) {
        const r = await ctx.getPoint('두 번째 점 지정 또는 <다중 점>:', { base: base3(app, a), snapZ: true, viewportSnaps: true, keywords: [{ key: 'M', label: '다중 점' }] });
        if (await measureTo(app, ctx, a, va, r)) return;
      }
    },
  });
  app.register({
    name: 'MEASUREGEOM',
    aliases: ['MEA'],
    title: '측정',
    async run(ctx, arg) {
      // 보기 모드에서는 도면 변수를 바꾸지 않는다
      const fixed = app.viewOnly;
      const kws = [
        { key: 'Q', label: '빠른 측정' },
        { key: 'D', label: '거리' },
        { key: 'R', label: '반지름' },
        { key: 'A', label: '각도' },
        { key: 'AR', label: '면적' },
        { key: 'V', label: '부피' },
        ...(fixed ? [] : [{ key: 'M', label: '모드' }]),
        { key: 'X', label: '종료' },
      ];
      const ask = (t: string): string => (fixed ? t.replace('/모드(M)', '') : t);
      // 도움말 MEASUREMODE: 1이면 늘 빠른 측정으로 시작하고, 0이면 마지막에 쓴 옵션이 기본이다(776차). 처음에는 거리다(정한 것). 빠른 측정은 모든 옵션을
      // 받으니 바로 시작하고, 나머지는 첫 물음에서 Enter로 고른다: 바로 들어가면 그 물음이 받지 않는 옵션과 첫 점을 칠 수 없다
      const last = fixed ? 'D' : (lastOption.get(app) ?? 'D');
      let mode = (arg ?? (last === 'Q' || quickFirst(app.active!.doc) ? 'Q' : 'D')).toUpperCase();
      let usual = arg === undefined && mode === 'D' ? kws.find((k) => k.key === last && last !== 'D') : undefined;
      for (;;) {
        if (mode === 'X') return;
        if (mode === 'M') {
          const now = quickFirst(app.active!.doc);
          const r = await ctx.getPoint(`빠른 측정을 늘 기본으로 쓰시겠습니까? [예(Y)/아니요(N)] <${now ? '예' : '아니요'}>:`, { keywords: [{ key: 'Y', label: '예' }, { key: 'N', label: '아니요' }] });
          if ('keyword' in r && now !== (r.keyword === 'Y')) setDocVar(app.active!, 'MEASUREMODE', r.keyword === 'Y' ? '1' : '0', ctx.group);
          mode = 'D';
          continue;
        }
        if (mode !== 'D') lastOption.set(app, mode);
        if (mode === 'Q') {
          const { quickMeasure } = await import('./quickcmd');
          const next = await quickMeasure(app, ctx, ask('잴 자리에 커서를 올리거나 누르기 또는 [거리(D)/반지름(R)/각도(A)/면적(AR)/부피(V)/모드(M)/종료(X)] <종료>:'), kws, () => measureFormat(app));
          if (!next) return;
          mode = next;
          continue;
        }
        if (mode === 'D') {
          // 배치의 도면 공간에서는 DIST와 같이 뷰포트에 보이는 모형 객체에도 스냅하고, 두 점이 그런 점이면 모형의 거리다(774차 — 도움말 MEASUREGEOM은
          // "AREA·DIST·MASSPROP과 같은 계산을 많이 한다"고만 적는다. 23차에는 근거가 약하다고 되돌려, 같은 두 점을 눌러도 두 명령의 답이 축척만큼 달랐다)
          const usualName = usual?.label;
          const q = (): string => ask('첫 번째 점 지정 또는 [빠른 측정(Q)/거리(D)/반지름(R)/각도(A)/면적(AR)/부피(V)/모드(M)/종료(X)] <거리>:').replace('<거리>', usualName ? `<${uiText(usualName)}>` : '<거리>');
          const r = await ctx.getPoint(q(), { keywords: kws, snapZ: true, viewportSnaps: true, relabel: q });
          const pick = 'keyword' in r ? r.keyword : 'enter' in r && usual?.key;
          usual = undefined;
          if (pick) {
            mode = pick;
            continue;
          }
          if ('enter' in r) return;
          if (!('point' in r)) continue;
          const a = point3(app, r);
          lastOption.set(app, 'D');
          // 도움말 MEASUREGEOM 거리: 다중 점은 이어지는 점 사이 거리의 누적 합계
          for (;;) {
            const r2 = await ctx.getPoint('두 번째 점 지정 또는 [다중 점(M)]:', { base: base3(app, a), snapZ: true, viewportSnaps: true, keywords: [{ key: 'M', label: '다중 점' }] });
            if ('enter' in r2) throw new CancelError();
            if (await measureTo(app, ctx, a, r.snap?.viewport ?? null, r2)) break;
          }
          continue;
        }
        if (mode === 'R') {
          const r = await ctx.getEntity(ask('호 또는 원 선택 [빠른 측정(Q)/거리(D)/각도(A)/면적(AR)/부피(V)/모드(M)/종료(X)]:'), kws, VP_PICK);
          if ('keyword' in r) {
            mode = r.keyword;
            continue;
          }
          if ('enter' in r) return;
          // Autodesk MEASUREGEOM 도움말 반지름: 호, 원, 폴리선 호의 반지름·지름을 잰다(187차 — 전에는 원·호만 받아 폴리선은 알림만).
          // 폴리선은 고른 점에 가장 가까운 세그먼트가 호일 때만. 블록·외부 참조 안과 뷰포트 너머의 것도 잰다(774차 — measurepick.ts)
          const { t } = targetOf(app, r, (x) => sideAt(x)?.pc.k === 'arc');
          const side = t && sideAt(t);
          if (!t) ctx.print(NOTHING_INSIDE, 'err');
          else if (side?.stretched) ctx.print(STRETCHED, 'err');
          else if (side?.pc.k !== 'arc') ctx.print('호나 원이 아닙니다.', 'err');
          else ctx.print(`반지름 = ${L(app, side.pc.r)}${unitSuffix(app)}\n지름 = ${L(app, side.pc.r * 2)}${unitSuffix(app)}`, 'res', radiusResult(measureFormat(app), side.pc.r));
          continue;
        }
        if (mode === 'A') {
          await measureAngle(app, ctx);
          mode = 'D';
          continue;
        }
        if (mode === 'AR' || mode === 'V') {
          await (mode === 'V' ? measureVolume(app, ctx) : measureArea(app, ctx));
          mode = 'D';
          continue;
        }
        mode = 'D';
      }
    },
  });
  app.register({
    name: 'MASSPROP',
    title: '질량 특성',
    async run(ctx) {
      const hs = await ctx.getSelection('객체 선택:');
      // 지금 UCS로 잰다(737차 — massGroups 주석)
      const picked = hs.map((h) => app.entity(h));
      const ucs = currentUcs(app.active);
      // 처음 고른 것이 기운 평면에 있으면 그 평면에서 잰다(775차 — tiltmass.ts). 아니면 기운 것을 뺀다
      const leaning = tiltedMass(picked, ucsMat(ucs));
      const flat = leaning ? null : massGroups(picked, ucs);
      const tilted = flat?.tilted ?? 0;
      const blocks = picked.filter((e) => e?.type === 'INSERT').length;
      const skipped = (leaning?.unfit ?? flat!.skipped) - blocks - tilted;
      if (blocks) ctx.print(`블록 참조 ${blocks}개는 뺐습니다. 안쪽 객체의 면적과 둘레는 AREA의 객체(O)로 재고, 관성 모멘트는 분해한 뒤 재십시오.`);
      if (tilted) ctx.print(`기운 평면에 놓인 ${tilted}개는 뺐습니다. 기운 객체만 따로 골라 재십시오.`);
      if (leaning?.apart) ctx.print(`처음 고른 객체와 한 평면에 있지 않은 ${leaning.apart}개는 뺐습니다.`);
      if (skipped) ctx.print(`영역이나 닫힌 객체가 아닌 ${skipped}개는 뺐습니다(3D 솔리드는 2D에서 잴 수 없습니다).`);
      const mp = leaning ? leaning.mass : massPropsOfGroups(flat!.groups);
      if (!mp) {
        ctx.print('잴 영역이 없습니다. 영역(REGION)이나 닫힌 객체를 고르십시오.', 'err');
        return;
      }
      for (const l of massPropLines(app, mp)) ctx.print(l, 'res');
      if (leaning) ctx.print('XY 평면에 놓이지 않은 객체라 관성 모멘트와 회전 반경은 내지 않습니다.');
      const w = await ctx.getPoint('분석 결과를 파일에 쓰시겠습니까? [예(Y)/아니요(N)] <아니요>:', { keywords: [{ key: 'Y', label: '예' }, { key: 'N', label: '아니요' }] });
      // 파일 글은 번역층이 닿지 않는다 — 화면 언어로 다시 짓는다(741차, 전에는 어느 언어 화면에서도 한국어)
      if ('keyword' in w && w.keyword === 'Y') download(new Blob([massPropLines(app, mp, uiFill).join('\r\n') + '\r\n'], { type: 'text/plain' }), `${baseName(app.active!.saveName)}.mpr`);
    },
  });
  // ACIS 영역을 만드는 명령: 형상(ACIS 자료)을 새로 써야 해서 아직 하지 않는다 — 무엇을 대신 쓸지 알린다
  for (const name of ['REGION', 'UNION', 'SUBTRACT', 'INTERSECT']) {
    app.register({
      name,
      aliases: name === 'REGION' ? ['REG'] : name === 'UNION' ? ['UNI'] : name === 'SUBTRACT' ? ['SU'] : ['IN'],
      title: name === 'REGION' ? '영역' : name === 'UNION' ? '합집합' : name === 'SUBTRACT' ? '차집합' : '교집합',
      async run(ctx) {
        ctx.print(`${name}은(는) ACIS 형상(영역)을 새로 만들어야 해서 이 웹 버전에서는 아직 할 수 없습니다. 닫힌 경계는 BOUNDARY(폴리선)로 만들고, 면적·도심·관성 모멘트는 MASSPROP으로 구하십시오. 열린 도면의 영역은 모서리를 그리고 잴 수 있습니다.`, 'err');
      },
    });
  }
  app.register({
    name: 'AREA',
    aliases: ['AA'],
    title: '면적',
    run: (ctx) => measureArea(app, ctx),
  });
  app.register({
    name: 'MEASUREANGLE',
    aliases: ['ANG'],
    title: '각도 측정',
    run: (ctx) => measureAngle(app, ctx),
  });
  app.register({
    name: 'MEASURERADIUS',
    title: '반지름 측정',
    run: (ctx) => app.run('MEASUREGEOM', 'R').then(() => void ctx),
  });
  app.register({
    name: 'MEASUREVOLUME',
    title: '부피 측정',
    async run() {
      await app.run('MEASUREGEOM', 'V');
    },
  });
  app.register({
    name: 'MEASUREQUICK',
    title: '빠른 측정',
    async run() {
      await app.run('MEASUREGEOM', 'Q');
    },
  });
  // 방마다의 면적표(777차). AutoCAD에 없는 명령이다
  app.register({
    name: 'ROOMAREAS',
    title: '방 면적표',
    run: async (ctx, arg) => (await import('./roomcmd')).roomAreas(app, ctx, arg),
  });
  // 벽과 개구부를 읽어 평면의 치수를 한꺼번에 넣기(802차). AutoCAD의 QDIM은 고른 객체의 점들로 한 줄을 만든다. 이 명령과 그 이름은 정한 것이다
  app.register({
    name: 'PLANDIM',
    title: '평면 치수',
    run: async (ctx, arg) => (await import('./plandim-ui')).planDim(app, ctx, arg),
  });
  // 점에 번호를 달고 좌표표와 측량기에 넣을 파일을 내기(803차). AutoCAD에 없는 명령이다(ID는 하나씩 읽고, 데이터 추출은 번호를 달지 않는다)
  app.register({
    name: 'POINTSET',
    title: '점 번호와 좌표표',
    run: async (ctx, arg) => (await import('./pointset-ui')).pointSet(app, ctx, arg),
  });
  // 방을 네모와 세모로 나눈 면적 산출 근거(798차). AutoCAD에 없는 명령이다
  app.register({
    name: 'AREABASIS',
    title: '면적 산출 근거',
    run: async (ctx, arg) => (await import('./basis-ui')).areaBasis(app, ctx, arg),
  });
  // 도면층마다의 물량표(783차). AutoCAD에 없는 명령이다
  app.register({
    name: 'LAYERQTY',
    title: '도면층 물량표',
    run: async (ctx, arg) => (await import('./layerqty')).layerQty(app, ctx, arg),
  });
  // 이어진 선을 따라가 계통과 굵기마다의 길이 · 이음쇠 · 기호의 수를 세기(804차). AutoCAD에 없는 명령이다(AutoCAD MEP와 Plant 3D는 관 객체에 굵기가 적혀 있다)
  app.register({
    name: 'RUNQTY',
    title: '배관 · 배선 수량',
    run: async (ctx, arg) => (await import('./runqty-ui')).runQty(app, ctx, arg),
  });
  // 블록이 아닌 기호를 모양으로 찾아 세기(808차). AutoCAD에 없는 이름이다: COUNT와 데이터 추출은 블록만 세고, BSEARCH는 같은 모양을 찾아 블록으로 바꾼다
  app.register({
    name: 'SYMBOLCOUNT',
    title: '기호 세기',
    run: async (ctx, arg) => (await import('./symbolcount-ui')).symbolCount(app, ctx, arg),
  });
  // 주차 구획 넣기와 세기(810차). AutoCAD에 없는 이름이다: 배열은 기둥에 걸리는 자리를 모르고, COUNT는 블록을 이름으로만 센다
  app.register({
    name: 'PARKING',
    title: '주차 구획',
    run: async (ctx, arg) => (await import('./parking-ui')).parking(app, ctx, arg),
  });
  // 관로 종단도(812차). 순정 AutoCAD에 없는 이름이다: 관 바닥의 높이를 셈하고, 값이나 선을 고치면 평면의 글과 종단도와 표가 함께 바뀐다
  app.register({
    name: 'SEWER',
    title: '관로 종단도',
    run: async (ctx, arg) => (await import('./sewer-ui')).sewer(app, ctx, arg),
  });
  // 철근 일람표(813차). 순정 AutoCAD에 없는 이름이다: 배근의 글과 철근의 선에서 개수 · 길이 · 무게를 세고, 고치면 번호와 일람표가 함께 바뀐다
  app.register({
    name: 'REBAR',
    title: '철근 일람표',
    run: async (ctx, arg) => (await import('./rebar-ui')).rebar(app, ctx, arg),
  });
  // 보 · 기둥 물량(815차). 순정 AutoCAD에 없는 이름이다: 구조 평면의 부호마다 길이를 재고 일람표의 단면과 배근을 찾아 콘크리트 · 거푸집 · 철근을 셈한다
  app.register({
    name: 'FRAMEQTY',
    title: '보 · 기둥 물량',
    run: async (ctx, arg) => (await import('./frame-ui')).frameQty(app, ctx, arg),
  });
  // 철골 물량(831차). 순정 AutoCAD에 없는 이름이다: 철골 평면의 부재마다 부호와 규격을 이어 길이 · 무게 · 칠하는 넓이를 셈한다
  app.register({
    name: 'STEELQTY',
    title: '철골 물량',
    run: async (ctx, arg) => (await import('./steel-ui')).steelQty(app, ctx, arg),
  });
  // 벽 물량(816차). 순정 AutoCAD에 없는 이름이다: 평면에서 벽을 두께 · 도면층 · 해치마다 나눠 길이와 넓이를 재고, 넣은 값으로 벽돌 · 석고보드 · 스터드의 수를 셈한다
  app.register({
    name: 'WALLQTY',
    title: '벽 물량',
    run: async (ctx, arg) => (await import('./wallqty-ui')).wallQty(app, ctx, arg),
  });
  // 기초 · 슬래브 물량(817차). 순정 AutoCAD에 없는 이름이다: 평면의 기초와 슬래브의 칸을 재고 일람표의 두께와 배근을 곱해 콘크리트 · 거푸집 · 철근과 버림콘크리트를 셈한다
  app.register({
    name: 'SLABQTY',
    title: '기초 · 슬래브 물량',
    run: async (ctx, arg) => (await import('./slab-ui')).slabQty(app, ctx, arg),
  });
  // 지붕 물량(827차). 순정 AutoCAD에 없는 이름이다: 지붕 평면의 면마다 물매로 기운 넓이를, 마루 · 추녀 · 골 · 처마 · 박공마다 기운 길이를 내고 넣은 크기에서 재료의 장수를 셈한다
  app.register({
    name: 'ROOFQTY',
    title: '지붕 물량',
    run: async (ctx, arg) => (await import('./roof-ui')).roofQty(app, ctx, arg),
  });
  // 포장 · 경계석 물량(828차). 순정 AutoCAD에 없는 이름이다: 배치도의 면마다 자재를 읽어 넓이 · 켜 · 장수를, 자재와 자재 사이의 경계석의 길이와 개수를 셈한다
  app.register({
    name: 'PAVEQTY',
    title: '포장 · 경계석 물량',
    run: async (ctx, arg) => (await import('./pave-ui')).paveQty(app, ctx, arg),
  });
  // 평면에서 IFC 만들기(834차). Architecture · MEP · Civil 3D에는 같은 이름의 명령이 있어 그 도구로 그린 벽과 문을 내지만, 순정 AutoCAD에는 없다: 여기서는 평면의 선에서 읽은 벽 · 문 · 창 · 방 · 기둥을 넣은 높이로 세운다
  app.register({
    name: 'IFCEXPORT',
    title: '평면에서 IFC 만들기',
    run: async (ctx, arg) => (await import('./bim-ui')).ifcExport(app, ctx, arg),
  });
  // 방수 · 단열 · 미장 물량(829차). 순정 AutoCAD에 없는 이름이다: 방의 이름마다 바닥과 벽과 천장의 어디에 얼마나 높이 바르는지를 정하면 넓이와 구석의 길이와 시키는 양을 셈한다
  app.register({
    name: 'COATQTY',
    title: '방수 · 단열 · 미장 물량',
    run: async (ctx, arg) => (await import('./coat-ui')).coatQty(app, ctx, arg),
  });
  // 천장 나누기(830차). 순정 AutoCAD에 없는 이름이다: 방마다 천장재의 줄눈을 나눠 온 장과 자른 장, 가장자리의 좁은 조각, 등과 디퓨저가 줄에 맞는지, 몰딩의 길이를 낸다
  app.register({
    name: 'CEILLAYOUT',
    title: '천장 나누기',
    run: async (ctx, arg) => (await import('./ceil-ui')).ceilLayout(app, ctx, arg),
  });
  // 물량 내역서(818차). 순정 AutoCAD에 없는 이름이다: 벽 · 마감 · 보 · 기둥 · 기초 · 슬래브 · 철근의 물량을 품목마다 모아 넣은 할증과 단가를 곱한다
  app.register({
    name: 'BILLQTY',
    title: '물량 내역서',
    run: async (ctx, arg) => (await import('./bill-ui')).billQty(app, ctx, arg),
  });
  // 방의 전개도(819차). 순정 AutoCAD에 없는 이름이다: 평면의 방마다 방 안에서 바라본 벽의 전개도와 방향 표시를 넣고, 평면이 바뀌면 맞춘다
  app.register({
    name: 'ROOMELEV',
    title: '방의 전개도',
    run: async (ctx, arg) => (await import('./elev-ui')).roomElev(app, ctx, arg),
  });
  // 타일 나누기(820차). 순정 AutoCAD에 없는 이름이다: 넣은 전개도의 벽과 방의 바닥과 닫힌 도형에 줄눈을 긋고, 온 장과 자른 장과 드는 장수를 센다
  app.register({
    name: 'TILELAYOUT',
    title: '타일 나누기',
    run: async (ctx, arg) => (await import('./tile-ui')).tileLayout(app, ctx, arg),
  });
  // 전등과 콘센트의 회로와 분전반 부하표(822차). 순정 AutoCAD에 없는 이름이다: 그려진 배선을 따라가 회로를 가르고 부하와 전류와 전압 강하를 내고, 번호와 화살표와 표를 넣고 맞춘다
  app.register({
    name: 'CIRCUITS',
    title: '전기 회로 · 부하표',
    run: async (ctx, arg) => (await import('./circuit-ui')).circuits(app, ctx, arg),
  });
  // 등의 개수와 방의 밝기(823차). 순정 AutoCAD에 없는 이름이다: 방마다 드는 등의 수와 점마다의 밝기를 내고, 등과 표를 넣고 맞춘다
  app.register({
    name: 'ROOMLIGHT',
    title: '조도 계산',
    run: async (ctx, arg) => (await import('./light-ui')).roomLight(app, ctx, arg),
  });
  // 감지기 · 소화기 · 공유기가 덮는 범위와 빠진 데(824차). 순정 AutoCAD에 없는 이름이다: 방마다 빠진 데와 가장 먼 점을 내고, 둘레와 표를 넣고 맞춘다
  app.register({
    name: 'COVERAGE',
    title: '덮는 범위',
    run: async (ctx, arg) => (await import('./cover-ui')).coverage(app, ctx, arg),
  });
  // 계단의 평면과 단면(811차). 순정 AutoCAD에 없는 이름이다: 층고에서 단을 셈하고, 값을 고치면 넣은 그림이 함께 바뀐다
  app.register({
    name: 'STAIR',
    title: '계단',
    run: async (ctx, arg) => (await import('./stairs-ui')).stairs(app, ctx, arg),
  });
  // 측량한 점에서 지반(삼각망) · 등고선 · 종단과 횡단 · 깎기와 쌓기의 양(805차). AutoCAD에 없는 명령이다(Civil 3D의 지표면이 하는 일이다)
  app.register({
    name: 'TERRAIN',
    title: '지반 · 등고선 · 토공량',
    run: async (ctx, arg) => (await import('./terrain-ui')).terrain(app, ctx, arg),
  });
  app.register({
    name: 'MEASUREMODE',
    title: '측정의 기본 옵션',
    transparent: true,
    async run(ctx, arg) {
      // 도면 변수(FIELDEVAL과 같은 꼴): 0 = 마지막에 쓴 옵션으로, 1 = 늘 빠른 측정으로 시작한다
      const st = app.active!;
      const now = quickFirst(st.doc) ? '1' : '0';
      let v = arg?.trim();
      if (!v) {
        const r = await ctx.getPoint(`MEASUREMODE에 대한 새 값 입력 <${now}>:`, { preferNumber: true });
        if (!('text' in r)) return;
        v = r.text.trim();
      }
      if (v !== '0' && v !== '1') ctx.print('0 또는 1을 입력하십시오.', 'err');
      else if (v !== now) setDocVar(st, 'MEASUREMODE', v, ctx.group);
    },
  });
  app.register({
    name: 'ID',
    title: '점 좌표',
    async run(ctx) {
      // AutoCAD 도움말 ID: 지정한 자리의 UCS 좌표 X·Y·Z를 보이고 그 점을 마지막 점으로 둔다. 3D 객체에 스냅하면 Z는 그 객체의 고른 지점의 Z.
      // 스냅이 없고 Z를 주지 않은 점은 지금 고도(ELEV). 이 앱의 UCS는 평면 안의 원점·회전뿐이라 Z는 WCS Z 그대로
      const p = await needPoint3(app, ctx, '점 지정:');
      const q = toUcs(currentUcs(app.active), p);
      const pu = { x: zeroish(q.x), y: zeroish(q.y) };
      ctx.print(`X = ${L(app, pu.x)}     Y = ${L(app, pu.y)}     Z = ${L(app, p.z)}`, 'res', pointResult(measureFormat(app), pu.x, pu.y, p.z));
      app.view.overlay.marks = [{ p: { x: p.x, y: p.y }, text: `${L(app, pu.x)}, ${L(app, pu.y)}` }];
      app.view.requestOverlay();
      // 명령이 끝나도 표시를 잠시 남긴다(DIST처럼 — 휴대폰 보기 모드에서 어디를 쟀는지 보이게)
      persistMarks(app);
    },
  });
  app.register({
    name: 'LIST',
    aliases: ['LI', 'LS'],
    title: '리스트',
    async run(ctx) {
      const hs = await app.selectedOrPick(ctx);
      // 고른 것 없이 끝나면 알린다(419차 — 빈 도면·고르지 않고 Enter: 전에는 아무 줄 없이 끝나 명령이 돌았는지 알 수 없었다; 고르기 명령들과 같은 글)
      if (!hs.length) {
        ctx.print('선택된 객체가 없습니다.');
        return;
      }
      const st = app.active!;
      // AutoCAD 도움말 LIST: 위치는 현재 UCS 기준 X·Y·Z, 색상·선종류·선가중치·투명도는 BYLAYER가 아닐 때, 두께는 0이 아닐 때,
      // 돌출 방향은 현재 UCS의 Z축과 다를 때 UCS 좌표로. 이 앱의 UCS는 평면 안의 원점·회전뿐이라 Z는 WCS Z 그대로(ID와 같다)
      const ucs = currentUcs(st);
      const frame: ListFrame = { point: (p) => ({ ...toUcs(ucs, p), z: p.z }), dir: (v) => ({ ...dirToUcs(ucs, v), z: v.z }) };
      let total = 0;
      let n = 0;
      for (const hd of hs.slice(0, 200)) {
        const e = app.entity(hd);
        if (!e) continue;
        // 도면 글(도면층·스타일 이름, 문자 내용)은 ft로 감싸 명령행 번역이 옮기지 않는다(104차).
        // 틀이 잡는 앱 낱말(객체 종류·공간·특성 이름·앱 값)은 번역층이 옮기지 않아 네 언어 모두 한국어였다 — 먼저 화면 언어로(327차, MATCHPROP 꼴 — 한국어는 그대로)
        ctx.print(`${uiText(typeName(e))}  도면층: "${ft(e.layer)}"  공간: ${uiText(st.isModel ? '모형 공간' : '도면 공간')}  핸들 = ${e.handle}`, 'res');
        const [general, ...groups] = entityProperties(st.doc, e, st.units, frame);
        const row = (r: { k: string; v: string; file?: boolean }) => ctx.print(`    ${uiText(r.k)}: ${r.file ? ft(r.v) : uiText(r.v)}`);
        for (const r of general!.rows) if (LIST_GENERAL.has(r.k) && !/^bylayer$/i.test(r.v)) row(r);
        for (const g of groups) for (const r of g.rows) row(r);
        const len = entityLength(e);
        if (len !== null) {
          total += len;
          n++;
        }
      }
      if (hs.length > 200) ctx.print(`… ${hs.length - 200}개는 생략`);
      if (n > 1) ctx.print(`길이 합계(${n}개) = ${L(app, total)}${unitSuffix(app)}`, 'res');
    },
  });
  app.register({
    name: 'PROPERTIES',
    aliases: ['PR', 'PROPS', 'CH', 'MO', 'DDMODIFY'],
    title: '특성',
    run: () => app.ui.openPalette('props'),
  });
  app.register({
    name: 'SELECTALL',
    aliases: ['AI_SELALL'],
    title: '모두 선택',
    run: async () => {
      const st = app.active!;
      await app.edits.flush(st);
      // 모두 선택 = 객체 선택 「ALL」과 같은 도면층 규칙(`DocState.allPick` 한 곳 — 끈 도면층 객체는 고르고 동결·잠긴 도면층과 MSPACE 중
      // 그 뷰포트 VP 동결 도면층 객체는 뺌). 682차: 도움말에 도면층 상태 문장이 없어 AutoCAD 원칙 — 문장 없음(이름이 곧 「Select All」);
      // 전에는 끈 도면층 객체를 빼고 잠긴 도면층 객체를 받았으며 VP 동결을 보지 않았다. 범위는 ALL·QSELECT·SELECTSIMILAR와 같은 한 곳
      // (695차 `DocState.allRange` — 전에는 장면이 아직 없으면 말없이 끝났고 숨긴 뒤 장면을 다시 짓기 전에는 숨긴 객체도 골랐다)
      const visible = st.allRange();
      app.setSelection(visible);
      app.cmd.print(`${visible.length}개를 선택했습니다.`);
    },
  });
  app.register({
    name: 'FIND',
    title: '문자 찾기',
    run: () => app.ui.openPalette('find'),
  });
  app.register({
    name: 'DIMLIST',
    aliases: ['DIMLST'],
    title: '치수 목록',
    run: () => app.ui.openPalette('dims'),
  });
  // ------------------------------------------------------------- 도면층
  app.register({ name: 'LAYER', aliases: ['LA', 'DDLMODES'], title: '도면층 특성', run: () => app.ui.openPalette('layers') });
  app.register({
    name: 'LAYOFF',
    title: '도면층 끄기',
    async run(ctx) {
      for (;;) {
        const r = await ctx.getEntity('끌 도면층의 객체 선택:');
        if (!('handle' in r)) return;
        const e = app.entity(r.handle)!;
        // 고를 때마다 확정하되 명령 묶음 번호로 — U 한 번이 이 명령에서 끈 도면층을 모두 되돌린다(636차)
        setLayer(app, e.layer, { on: false }, ctx.group);
        ctx.print(`도면층 "${ft(e.layer)}"을(를) 껐습니다.`);
      }
    },
  });
  app.register({
    name: 'LAYFRZ',
    title: '도면층 동결',
    async run(ctx) {
      for (;;) {
        const r = await ctx.getEntity('동결할 도면층의 객체 선택:');
        if (!('handle' in r)) return;
        const e = app.entity(r.handle)!;
        setLayer(app, e.layer, { frozen: true }, ctx.group);
        ctx.print(`도면층 "${ft(e.layer)}"을(를) 동결했습니다.`);
      }
    },
  });
  app.register({
    name: 'LAYON',
    title: '모든 도면층 켜기',
    run: (ctx) => {
      patchLayers(app, 'LAYON', [...app.active!.doc.layers.values()].map((l) => [l.name, { off: false }]));
      ctx.print('모든 도면층을 켰습니다.');
    },
  });
  app.register({
    name: 'LAYTHW',
    title: '모든 도면층 동결 해제',
    run: (ctx) => {
      patchLayers(app, 'LAYTHW', [...app.active!.doc.layers.values()].map((l) => [l.name, { frozen: false }]));
      ctx.print('모든 도면층의 동결을 풀었습니다.');
    },
  });
  app.register({
    name: 'LAYISO',
    title: '도면층 격리',
    async run(ctx) {
      const hs = await app.selectedOrPick(ctx, '격리할 도면층의 객체 선택:');
      const keep = new Set(hs.map((x) => tableKey(app.entity(x)?.layer ?? '')));
      const st = app.active!;
      isoSaved.set(st, new Map([...st.doc.layers].map(([k, l]) => [k, !l.off])));
      patchLayers(app, 'LAYISO', [...st.doc.layers].map(([k, l]) => [l.name, { off: !keep.has(k) }]));
      app.clearSelection();
      ctx.print(`도면층 ${keep.size}개만 남기고 껐습니다. LAYUNISO로 되돌립니다.`);
    },
  });
  app.register({
    name: 'LAYUNISO',
    title: '도면층 격리 해제',
    run: (ctx) => {
      const st = app.active!;
      const saved = isoSaved.get(st);
      if (!saved) {
        ctx.print('격리한 도면층이 없습니다.');
        return;
      }
      patchLayers(app, 'LAYUNISO', [...saved].filter(([k]) => st.doc.layers.has(k)).map(([k, on]) => [st.doc.layers.get(k)!.name, { off: !on }]));
      isoSaved.delete(st);
      ctx.print('도면층 격리를 풀었습니다.');
    },
  });

  // ------------------------------------------------------------- 표시
  app.register({
    name: 'LWDISPLAY',
    aliases: ['LWEIGHT', 'LW'],
    title: '선가중치 표시',
    transparent: true,
    noDoc: true,
    run: (ctx) => {
      app.view.lwDisplay = !app.view.lwDisplay;
      for (const d of app.docs) d.touchLayers();
      app.view.requestRender();
      app.ui.refreshStatus();
      ctx.print(app.view.lwDisplay ? '선가중치 표시 켜기' : '선가중치 표시 끄기');
    },
  });
  app.register({
    name: 'BACKGROUND',
    aliases: ['BG'],
    title: '배경색 전환',
    transparent: true,
    noDoc: true,
    run: () => {
      app.view.modelBg = app.view.modelBg === 0xffffff ? 0x212830 : 0xffffff;
      for (const d of app.docs) d.touchLayers();
      app.view.requestRender();
      app.ui.refreshStatus();
    },
  });
  app.register({ name: 'ORTHO', title: '직교 켜기/끄기', transparent: true, noDoc: true, run: () => app.toggleOrtho() });
  app.register({
    // 712차: TILEMODE는 변수(0 = 마지막 배치 탭, 1 = 모형 탭 — sysvars.ts). 전에는 이 명령의 별칭이라 「TILEMODE 0」도 모형 탭으로 갔다
    name: 'MODEL',
    title: '모형 탭',
    run: () => app.setSpace('*Model_Space'),
  });
}

/**
 * LAYISO 앞 도면층 켜짐(LAYUNISO가 되돌린다). 도면 열쇠(395차 — 전에는 문서 번호 열쇠라 LAYUNISO 전에 닫으면 남았고, 워커를 다시 띄운 뒤
 * 같은 번호로 연 다른 도면의 LAYUNISO가 그 저장으로 풀었다)
 */
const isoSaved = new WeakMap<DocState, Map<string, boolean>>();

export function setLayer(app: App, name: string, change: { on?: boolean; frozen?: boolean; locked?: boolean }, group?: number): void {
  const patch: LayerPatch = {};
  if (change.on !== undefined) patch.off = !change.on;
  if (change.frozen !== undefined) patch.frozen = change.frozen;
  if (change.locked !== undefined) patch.locked = change.locked;
  patchLayers(app, 'LAYER', [[name, patch]], group);
}

/** 객체들이 화면에 가득 차게 확대한다. 범위가 있는 객체가 없으면 그대로 두고 false */
export function zoomToHandles(app: App, hs: string[]): boolean {
  const pk = app.picker();
  if (!pk || !hs.length) return false;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const hd of hs) {
    const b = pk.box(hd);
    if (!b) continue;
    minX = Math.min(minX, b.minX);
    minY = Math.min(minY, b.minY);
    maxX = Math.max(maxX, b.maxX);
    maxY = Math.max(maxY, b.maxY);
  }
  if (!(minX <= maxX)) return false;
  const pad = Math.max(maxX - minX, maxY - minY, 1e-6) * 0.15;
  app.view.zoomRect(minX - pad, minY - pad, maxX + pad, maxY + pad);
  return true;
}

/**
 * DIST·MEASUREGEOM 거리의 결과 두 줄. AutoCAD 도움말 DIST: 모형 공간에서는 3D 거리이고 X·Y·Z 증분과 각도를 현재 UCS 기준으로 잰다.
 * Z를 생략한 점은 지금 고도(point3). 배치의 도면 공간에서는 2D 거리(도면 공간 단위)라 Z를 보지 않는다.
 * projected: 도면 공간에서 단일 뷰포트의 모형 객체 두 점을 화면과 나란한 평면에 투영한 증분(모형 단위, 화면 축 — vpsnap.ts projectedDelta).
 * 주면 그 값을 지금 UCS(도면 공간 UCS)로 돌려 거리·증분·각도로 쓴다(도움말에는 거리만 있어 증분·각도의 기준은 이 앱이 정했다)
 */
function reportDistance(app: App, ctx: CommandContext, a: Pt3, b: Pt3, projected?: Pt): void {
  const st = app.active!;
  // XY 평면에서의 각도는 도면 단위의 0 방향(ANGBASE)에서 양의 방향(ANGDIR)으로(측량 단위는 방위 — polar.ts displayDirection).
  // 이 앱의 UCS는 평면 안의 원점·회전뿐이라 UCS의 Z 증분은 WCS Z 증분과 같다
  const du = dirToUcs(currentUcs(st), projected ?? { x: b.x - a.x, y: b.y - a.y });
  // 투영 증분은 뷰 비틀기·UCS로 돌린 값이라 축과 나란한 선의 다른 증분이 계산 끝자리만큼 남는다 — 0으로
  const tiny = projected ? 1e-12 * Math.hypot(du.x, du.y) : 0;
  const dx = Math.abs(du.x) <= tiny ? 0 : du.x;
  const dy = Math.abs(du.y) <= tiny ? 0 : du.y;
  let dz = st.isModel ? b.z - a.z : 0;
  // 같은 높이로 보이는 두 점(스냅 Z의 계산 끝자리)은 0
  if (Math.abs(dz) <= 1e-12 * Math.max(1, Math.abs(a.z), Math.abs(b.z))) dz = 0;
  const { d, rise } = distance3d(dx, dy, dz);
  const u = st.units;
  const ang = displayDirection(Math.atan2(dy, dx), u);
  // XY 평면으로부터의 각도: 기운 각도라 측량 단위(방위)가 아니라 도/분/초로(결과 카드도 같은 riseAngle — 266차)
  const riseText = riseAngle(app, rise);
  // 두 줄이 같은 값을 단다(결과 카드는 한 덩어리로 묶는다 — 카드 보조 줄은 ΔZ가 0이 아닐 때 이 기운 각도도)
  const m = distanceResult(measureFormat(app), dx, dy, dz, ang);
  ctx.print(`거리 = ${L(app, d)}${unitSuffix(app)},  XY 평면에서의 각도 = ${formatAngle(ang, u)},  XY 평면으로부터의 각도 = ${riseText}`, 'res', m);
  ctx.print(`X 증분 = ${L(app, dx)},  Y 증분 = ${L(app, dy)},  Z 증분 = ${L(app, dz)}`, 'res', m);
  app.view.overlay.marks = [
    { p: a },
    { p: b, text: `${L(app, d)}${unitSuffix(app)}` },
  ];
  app.view.overlay.rubber = [{ pts: [a.x, a.y, b.x, b.y] }];
  persistMarks(app);
}

/** 면적 · 부피의 구석점을 받는 틀: 높이 없이 평면에서, 배치에서는 뷰포트로 본 모형의 스냅까지 */
const shapeHost = (app: App): MultiHost => ({
  point3: (r) => ({ ...r.point, z: 0 }),
  base: ({ x, y }) => ({ x, y }),
  length: (v) => L(app, v),
  unit: unitSuffix(app),
  flat: true,
  projection: (pts) => distProjection(app, pts)?.k ?? null,
  shape: true,
});

/**
 * DIST·MEASUREGEOM 거리의 다중 점(distmulti.ts): 끝나면 지나온 경로와 누적 거리를 잠시 남긴다.
 * dist를 주면 DIST(도면 공간에서 뷰포트 안 모형 객체 스냅과 투영 거리 — vp는 첫 점의 뷰포트 안 모형 스냅)
 */
async function multiDistance(app: App, ctx: CommandContext, first: Pt3, dist?: { vp: ViewportSnap | null }): Promise<void> {
  const flat = !app.active!.isModel;
  const host: MultiHost = { point3: (r) => point3(app, r), base: (p) => base3(app, p), length: (v) => L(app, v), unit: unitSuffix(app), flat };
  if (dist) host.projection = (pts) => distProjection(app, pts)?.k ?? null;
  const { vs, total } = await measureMultiple(ctx, first, host, dist?.vp ?? null);
  if (vs.length < 2) return;
  const end = vs[vs.length - 1]!;
  app.view.overlay.marks = [{ p: first }, { p: end, text: `${L(app, total)}${unitSuffix(app)}` }];
  app.view.overlay.rubber = [{ pts: polyPreview(vs, false) }];
  persistMarks(app);
}

/** 명령이 끝나도 결과 표시를 잠시 남긴다 */
function persistMarks(app: App): void {
  const o = app.view.overlay;
  const marks = o.marks;
  const rub = o.rubber;
  setTimeout(() => {
    if (!app.busyCommand) {
      o.marks = marks;
      o.rubber = rub;
      app.view.requestOverlay();
      setTimeout(() => {
        if (o.marks === marks && !app.busyCommand) {
          o.marks = [];
          o.rubber = [];
          app.view.requestOverlay();
        }
      }, 6000);
    }
  });
}

/** 블록 참조를 골랐는데 누른 자리에서 잴 객체를 찾지 못했다 */
const NOTHING_INSIDE = '블록 참조의 이 자리에는 잴 객체가 없습니다. 안쪽 객체의 선을 누르십시오.';
/** 원이나 호가 타원이 되어 반지름과 각도가 없다 */
const STRETCHED = '가로와 세로의 축척이 다른 블록 안이라 원이 타원이 되었습니다. 타원에는 반지름과 호의 각도가 없습니다.';

/** 선이나 호의 끝을 재는 각도. dir = 화면에서 본 선의 방향 */
type AngleSide = { sweep: number } | { dir: number } | { circle: Target; vx: ViewportXf | null } | { err: string };

/**
 * MEASUREANGLE이 재는 것: 선·호·원, 폴리선은 고른 자리에서 가장 가까운 세그먼트(748차 — 전에는 폴리선의 변을 받지 않았다. DIMANGULAR와 같다).
 * 블록·외부 참조 안과 뷰포트 너머의 것도 잰다(774차)
 */
function angleSide(app: App, r: EntityPick): AngleSide {
  const take = ({ e }: Target): boolean => e.type === 'LINE' || e.type === 'ARC' || e.type === 'CIRCLE' || e.type === 'LWPOLYLINE' || e.type === 'POLYLINE';
  const { t, vx } = targetOf(app, r, take);
  if (!t) return { err: NOTHING_INSIDE };
  const side = take(t) ? sideAt(t) : null;
  if (side?.stretched) return { err: STRETCHED };
  if (side && t.e.type === 'CIRCLE') return { circle: t, vx };
  if (side?.pc.k === 'arc') return { sweep: Math.abs(side.pc.sw) };
  if (side?.plan.k !== 'line') return { err: '호, 원, 선을 선택하십시오.' };
  const { a, b } = side.plan;
  return { dir: Math.atan2(b.y - a.y, b.x - a.x) - (vx?.twist ?? 0) };
}

async function measureAngle(app: App, ctx: CommandContext): Promise<void> {
  const r = await ctx.getEntity('호, 원, 선을 선택하거나 <정점 지정>:', undefined, VP_PICK);
  const u = app.active!.units;
  if ('handle' in r) {
    const side = angleSide(app, r);
    if ('err' in side) {
      ctx.print(side.err, 'err');
      return;
    }
    if ('sweep' in side) {
      ctx.print(`각도 = ${formatAngle(side.sweep, u)}`, 'res', angleResult(measureFormat(app), side.sweep));
      return;
    }
    if ('dir' in side) {
      const r2 = await ctx.getEntity('두 번째 선 선택:', undefined, VP_PICK);
      if (!('handle' in r2)) return;
      const f = angleSide(app, r2);
      if (!('dir' in f)) {
        ctx.print('err' in f && f.err === NOTHING_INSIDE ? f.err : '선이 아닙니다.', 'err');
        return;
      }
      let d = Math.abs(f.dir - side.dir) % Math.PI;
      if (d > Math.PI / 2) d = Math.PI - d;
      ctx.print(`각도 = ${formatAngle(d, u)}  (보각 ${formatAngle(Math.PI - d, u)})`, 'res', angleResult(measureFormat(app), d, true));
      return;
    }
    // 747차: 돌출 방향이 −Z인 원의 중심(OCS)도 화면 자리로. 기운 원은 그 원이 놓인 평면에서 잰다(774차)
    const { circle: t, vx } = side;
    const M = withOcs(t.m, t.e.extrusion);
    const { center } = t.e as CircleEntity;
    const c0 = apply(M, center.x, center.y, center.z);
    const by = t.by ?? { x: 0, y: 0 };
    const c = { x: c0.x + by.x, y: c0.y + by.y };
    const paper = (p: Pt): Pt => (vx ? modelToPaperVp(vx, p) : p);
    const p2 = await needPoint(ctx, '각도의 두 번째 끝점 지정:', paper(c));
    const onto = planInvert(M);
    const at = (p: Pt): number => {
      const q = vx ? paperToModelVp(vx, p) : p;
      const d = onto ? applyDir(onto, q.x - c.x, q.y - c.y) : { x: q.x - c.x, y: q.y - c.y };
      return Math.atan2(d.y, d.x);
    };
    const a0 = Math.abs(at(p2) - at(r.point));
    const a = a0 > Math.PI ? Math.PI * 2 - a0 : a0;
    ctx.print(`각도 = ${formatAngle(a, u)}`, 'res', angleResult(measureFormat(app), a));
    return;
  }
  if ('keyword' in r) return;
  const v = await needPoint(ctx, '각도 정점 지정:');
  const p1 = await needPoint(ctx, '각도의 첫 번째 끝점 지정:', v);
  const p2 = await needPoint(ctx, '각도의 두 번째 끝점 지정:', v);
  let a = Math.abs(Math.atan2(p2.y - v.y, p2.x - v.x) - Math.atan2(p1.y - v.y, p1.x - v.x));
  if (a > Math.PI) a = Math.PI * 2 - a;
  ctx.print(`각도 = ${formatAngle(a, u)}`, 'res', angleResult(measureFormat(app), a));
}

/** 맨 위에 놓인 객체의 면적·둘레(열린 곡선은 현으로 닫은 면적과 곡선 길이 — AutoCAD AREA와 같다). 잴 수 없으면 null(measurepick.ts areaOf) */
export const objectArea = (e: Entity): Extents | null => areaOf(e);

/** 면적 값이 눈에 보이는 넓이와 다를 수 있을 때의 알림 */
const CROSSED = '경계가 스스로 엇갈려, 이 면적은 겹친 곳을 두 번 세거나 반대로 도는 쪽을 뺀 값입니다. 엇갈리지 않게 나눠서 재십시오.';
const SKEW = '한 평면에 놓이지 않은 객체라, 이 면적은 위에서 내려다본 넓이입니다.';

/**
 * MASSPROP이 재는 묶음: REGION은 하나씩(ACIS 모서리의 정확한 곡선, 같은 면의 안쪽 고리만 구멍 — 서로 다른 영역은 AutoCAD처럼 더한다),
 * 닫힌 객체(원·닫힌 폴리선·타원·닫힌 스플라인)는 함께 하나의 영역으로(안에 든 것은 구멍 — 영역을 만들지 못하는 이 앱의 대신 쓰는 방법).
 * 좌표는 ucs로 옮겨 잰다(737차 — AutoCAD 도움말 MASSPROP: 결과는 지금 UCS 기준, 지금 UCS의 XY 평면에 놓인 영역의 경계 상자·도심은 그 UCS의 2D 값.
 * 이 앱의 UCS는 평면 안의 원점·회전뿐이라 모든 영역이 그 평면에 놓인다). 전에는 UCS를 옮겨도 WCS 값이라 ID·LIST(UCS 좌표)와 달랐다
 */
export function massGroups(ents: readonly (Entity | null | undefined)[], ucs: Ucs = WORLD): { groups: RegionLoop[][]; skipped: number; tilted: number } {
  const groups: RegionLoop[][] = [];
  const curves: RegionLoop[] = [];
  const world = isWorld(ucs);
  let skipped = 0;
  let tilted = 0;
  for (const e of ents) {
    if (e && isTilted(e) && (e.type === 'REGION' ? e.wires?.length : entityRings(e))) {
      skipped++;
      tilted++;
      continue;
    }
    if (e?.type === 'REGION') {
      const g = regionGroups(world ? e : regionInUcs(e, ucs));
      if (g.length) groups.push(...g);
      else skipped++;
      continue;
    }
    const ring = e ? entityRings(e)?.[0] : undefined;
    if (e && ring) {
      const cs = entityPath(e)!.pieces.map(pieceCurve);
      curves.push(world ? curveLoop(cs, ring) : curveLoop(cs.map((c) => curveInUcs(c, ucs)), ringInUcs(ring, ucs)));
    } else skipped++;
  }
  if (curves.length) groups.push(curves);
  return { groups, skipped, tilted };
}

/** 도면의 평면과 나란하지 않게 놓였는지. 위에서 본 고리로 재면 넓이가 눌린다(774차 — 전에는 눌린 값을 그대로 알렸다) */
function isTilted(e: Entity): boolean {
  const pieces = e.type === 'SPLINE' || (e.type === 'POLYLINE' && e.kind === '3d') ? (entityPath(e, true)?.pieces ?? []) : null;
  if (!pieces && e.type !== 'REGION') return !isPlanarExt(e.extrusion);
  const pts: Vec3[] = e.type === 'REGION' ? (e.wires ?? []).flat() : pieces!.flatMap((p) => (p.k === 'nurbs' ? p.n.ctrl : p.k === 'line' ? [{ ...p.a, z: p.za ?? 0 }, { ...p.b, z: p.zb ?? 0 }] : []));
  const span = (k: keyof Vec3): number => {
    let [lo, hi] = [Infinity, -Infinity];
    for (const p of pts) [lo, hi] = [Math.min(lo, p[k]), Math.max(hi, p[k])];
    return hi - lo;
  };
  return span('z') > 1e-6 * Math.max(span('x'), span('y'));
}

/** 도면 좌표를 UCS로 옮기는 변환(이 앱의 UCS는 평면 안의 원점과 회전뿐이다) */
function ucsMat(u: Ucs): Mat {
  const o = toUcs(u, { x: 0, y: 0 });
  const [x, y] = [dirToUcs(u, { x: 1, y: 0 }), dirToUcs(u, { x: 0, y: 1 })];
  return new Float64Array([x.x, y.x, 0, o.x, x.y, y.y, 0, o.y, 0, 0, 1, 0]);
}

/** 평면 고리 [x, y, …]의 UCS 좌표 */
function ringInUcs(ring: readonly number[], u: Ucs): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < ring.length; i += 2) {
    const q = toUcs(u, { x: ring[i]!, y: ring[i + 1]! });
    out.push(q.x, q.y);
  }
  return out;
}

/** 정확한 곡선을 UCS 좌표로(평면 안의 돌리기·옮기기라 곡선 꼴·매개변수·방향은 그대로) */
function curveInUcs(c: AcisCurve, u: Ucs): AcisCurve {
  const P = (p: Vec3): Vec3 => ({ ...toUcs(u, p), z: p.z });
  const D = (v: Vec3): Vec3 => ({ ...dirToUcs(u, v), z: v.z });
  return c.k === 'line' ? { ...c, a: P(c.a), b: P(c.b) } : c.k === 'ell' ? { ...c, c: P(c.c), u: D(c.u), v: D(c.v) } : { ...c, ctrl: c.ctrl.map(P) };
}

/** REGION의 모서리 선·정확한 곡선을 UCS 좌표로 */
function regionInUcs(e: AcisEntity, u: Ucs): Pick<AcisEntity, 'wires' | 'acisCurves' | 'acisLoops'> {
  return { wires: e.wires?.map((w) => w.map((p) => ({ ...toUcs(u, p), z: p.z }))), acisCurves: e.acisCurves?.map((c) => c && curveInUcs(c, u)), acisLoops: e.acisLoops };
}

/** MASSPROP·면적이 쓰는 닫힌 고리(REGION은 모서리 선을 이어서, 닫힌 곡선은 잘게 나눠서). 닫히지 않았으면 null */
export function entityRings(e: Entity): number[][] | null {
  if (e.type === 'REGION') {
    const r = wiresToRings(e.wires ?? []);
    return r.length ? r : null;
  }
  const path = entityPath(e);
  if (!path || !path.pieces.length || !path.closed) return null;
  const ring = pieceRing(path.pieces);
  return ring.length >= 6 ? [ring] : null;
}

/**
 * MASSPROP 보고(AutoCAD 영역 형식). 명령행에는 한국어 원문을 내고(번역층이 줄마다 옮긴다) 파일에는 fill(uiFill)로 화면 언어 글을 낸다.
 * 이름표 틀은 사전 열쇠(빈칸 하나로 누른 꼴)라, 값이 한 칸에서 시작하게 이름표와 축(X·Y·XY·I·J) 사이를 다시 채운다(한글·한자는 두 칸)
 */
function massPropLines(app: App, mp: MassProps | TiltedMass, fill: Fill = plainFill): string[] {
  const f = (v: number) => L(app, v);
  const ar = (v: number) => area(app, v);
  // 464차: 지수 꼴은 앱의 과학 꼴(LUNITS 1 — AutoCAD 「3.3333E+08」, SETVAR 과학 값과 같은 꼴). 전에는 JS 꼴 「3.3333e+8」(1 m 판 mm 도면도 1e8)
  const n = (v: number) => (Math.abs(v) >= 1e6 || (Math.abs(v) < 1e-3 && v !== 0) ? formatLength(v, { lunits: 1, luprec: 4 }) : v.toFixed(4));
  // 끝자리 잡음(1e-12쯤)은 0 — 「-0.0000」이 아니게(737차)
  const z = (v: number) => f(zeroish(v));
  // 기운 평면에서는 경계 상자와 도심이 3D이고, 관성 모멘트부터는 없다(775차)
  const rows =
    'principal' in mp
      ? [
          fill('경계 상자: X: {0} -- {1}', `${f(mp.box[0])} `, ` ${f(mp.box[2])}`),
          `Y: ${f(mp.box[1])}  --  ${f(mp.box[3])}`,
          fill('도심: X: {0}', f(mp.centroid[0])),
          `Y: ${f(mp.centroid[1])}`,
          fill('관성 모멘트: X: {0}', n(Math.abs(mp.ix))),
          `Y: ${n(Math.abs(mp.iy))}`,
          fill('관성 곱: XY: {0}', n(mp.ixy)),
          fill('회전 반경: X: {0}', f(mp.rx)),
          `Y: ${f(mp.ry)}`,
        ]
      : [
          fill('경계 상자: X: {0} -- {1}', `${z(mp.box[0]![0])} `, ` ${z(mp.box[0]![1])}`),
          ...(['Y', 'Z'] as const).map((k, i) => `${k}: ${z(mp.box[i + 1]![0])}  --  ${z(mp.box[i + 1]![1])}`),
          fill('도심: X: {0}', z(mp.centroid.x)),
          `Y: ${z(mp.centroid.y)}`,
          `Z: ${z(mp.centroid.z)}`,
        ];
  const dir = (d: readonly number[]) => d.map((v) => zeroish(v).toFixed(4)).join(' ');
  const [I, J] = 'principal' in mp ? mp.principal : [];
  const axes = I && J ? [fill('I: {0} 방향 [{1}]', n(Math.abs(I.i)), dir(I.dir)), fill('J: {0} 방향 [{1}]', n(Math.abs(J.i)), dir(J.dir))] : [];
  const cut = [fill('면적: {0}', ar(Math.abs(mp.area))), fill('둘레: {0}', f(mp.perimeter)), ...rows, ...axes].map((row) => {
    const [, label = '', axis = '', value = ''] = /^((?!(?:XY|[XYZIJ]): )[^:]*: ?)?((?:XY|[XYZIJ]): )?(.*)$/.exec(row)!;
    return { label: label.trimEnd(), axis, value };
  });
  const col = Math.max(25, ...cut.map((r) => textWidth(r.label) + 1 + r.axis.length));
  const out = cut.map((r) => padWide(r.label, col - r.axis.length) + r.axis + r.value);
  const head = fill('---------------- 영역 ----------------').replace(/^(-+) (.*) (-+)$/, '$1   $2   $3');
  return axes.length ? [head, ...out.slice(0, -2), fill('도심 기준 주 모멘트와 X-Y 방향:'), ...out.slice(-2)] : [head, ...out];
}

/** 밑면 하나를 잰 것. scale = 뷰포트로 본 모형의 것이면 그 축척(종이 단위 / 모형 단위), at = 높이를 재는 점 */
interface Measured {
  a: number | null;
  per: number | null;
  at: Pt;
  scale: number;
}

/** 면적과 부피가 다른 곳: 이름표와 글, 밑면을 잰 뒤에 할 일 */
interface ExtentKind {
  add: string;
  subtract: string;
  /** 첫 프롬프트: 모드 없음, 더하기, 빼기 */
  ask: (mode: 'A' | 'S' | null) => string;
  /** 밑면을 잰 값에서 잴 값으로(부피는 높이를 묻는다). 알림까지 한다. 잴 수 없으면 null */
  report: (m: Measured, mode: 'A' | 'S' | null, total: number) => Promise<number | null>;
  total: (total: number) => void;
  mark: (value: number) => string;
  none: (t: Target) => string;
}

async function measureArea(app: App, ctx: CommandContext): Promise<void> {
  const fmt = measureFormat(app);
  await measureExtent(app, ctx, {
    add: '면적 추가',
    subtract: '면적 빼기',
    ask: (mode) =>
      mode === 'A' ? '(추가 모드) 첫 번째 구석점 지정 또는 [객체(O)/면적 빼기(S)/종료(X)]:' : mode ? '(빼기 모드) 첫 번째 구석점 지정 또는 [객체(O)/면적 추가(A)/종료(X)]:' : '첫 번째 구석점 지정 또는 [객체(O)/면적 추가(A)/면적 빼기(S)] <객체(O)>:',
    // 더하기·빼기 모드는 면적·둘레 줄 뒤에 총 면적 줄. 두 줄이 같은 측정 값(총 면적과 방금 잰 면적·둘레)을 달아 휴대폰 보기의 결과 카드가 한 덩어리로 보인다
    // (239차 — 전에는 따로 달아 카드가 총 면적만 「면적」 이름으로 보였다). 명령행 글·차례는 그대로
    report: async ({ a, per }, mode, total) => {
      const line = `면적 = ${a !== null ? area(app, a) : '-'},  둘레 = ${per !== null ? L(app, per) : '-'}`;
      if (!mode || a === null) {
        ctx.print(line, 'res', areaResult(fmt, a, per));
        return a;
      }
      const sum = total + (mode === 'A' ? a : -a);
      const m = totalAreaResult(fmt, sum, a, per);
      ctx.print(line, 'res', m);
      ctx.print(`총 면적 = ${area(app, sum)}`, 'res', m);
      return a;
    },
    total: (v) => ctx.print(`총 면적 = ${area(app, v)}`, 'res', totalAreaResult(fmt, v)),
    mark: (v) => `면적 ${area(app, v)}`,
    none: () => '면적을 잴 수 없는 객체입니다.',
  });
}

/** 부피를 낼 수 없는 3D 객체 */
const SOLIDS = new Set(['3DSOLID', 'BODY', 'SURFACE', 'PLANESURFACE', 'EXTRUDEDSURFACE', 'LOFTEDSURFACE', 'REVOLVEDSURFACE', 'SWEPTSURFACE', 'NURBSURFACE']);

/**
 * MEASUREGEOM 부피(775차 — 전에는 없었다). 도움말: 객체는 3D 솔리드나 2D 객체이고 2D 객체는 높이를 정해야 한다. 점으로 정하면 셋 이상이고, 닫지 않으면
 * 처음과 끝을 이은 것으로 셈한다. 부피 추가와 빼기는 총합을 잇는다. 정한 것: 높이는 크기만 보고(아래로 내린 높이도 같은 부피), 기운 객체는 제 넓이에
 * 그 평면과 수직인 높이를 곱한다. 3D 솔리드의 형상은 이 앱이 풀지 않으므로 까닭을 말한다
 */
async function measureVolume(app: App, ctx: CommandContext): Promise<void> {
  const fmt = measureFormat(app);
  await measureExtent(app, ctx, {
    add: '부피 추가',
    subtract: '부피 빼기',
    ask: (mode) =>
      mode === 'A' ? '(추가 모드) 첫 번째 구석점 지정 또는 [객체(O)/부피 빼기(S)/종료(X)]:' : mode ? '(빼기 모드) 첫 번째 구석점 지정 또는 [객체(O)/부피 추가(A)/종료(X)]:' : '첫 번째 구석점 지정 또는 [객체(O)/부피 추가(A)/부피 빼기(S)] <객체(O)>:',
    report: async ({ a, at, scale }, mode, total) => {
      if (a === null) return null;
      let height = 0;
      while (!(height > 0)) {
        const r = await ctx.getPoint('높이 지정:', { base: at, allowText: true });
        height = 'point' in r ? Math.hypot(r.point.x - at.x, r.point.y - at.y) / scale : 'text' in r ? Math.abs(parseLength(r.text) ?? 0) : 0;
        if (!(height > 0)) ctx.print('0이 아닌 높이를 숫자나 점으로 지정하십시오.', 'err');
      }
      const v = a * height;
      const line = `부피 = ${area(app, v)}`;
      if (!mode) {
        ctx.print(line, 'res', volumeResult(fmt, v));
        return v;
      }
      const sum = total + (mode === 'A' ? v : -v);
      const m = volumeResult(fmt, sum, v);
      ctx.print(line, 'res', m);
      ctx.print(`총 부피 = ${area(app, sum)}`, 'res', m);
      return v;
    },
    total: (v) => ctx.print(`총 부피 = ${area(app, v)}`, 'res', volumeResult(fmt, v, null)),
    mark: (v) => `부피 ${area(app, v)}`,
    none: ({ e }) => (SOLIDS.has(e.type) ? '3D 솔리드의 부피는 이 웹 버전에서 잴 수 없습니다. 밑면이 되는 2D 객체를 고르고 높이를 지정하십시오.' : '면적을 잴 수 없는 객체입니다.'),
  });
}

/** AREA와 MEASUREGEOM 면적 · 부피: 점으로 두르거나 객체를 골라 밑면을 재고, 더하기(A) · 빼기(S) 모드에서는 합계를 잇는다 */
async function measureExtent(app: App, ctx: CommandContext, kind: ExtentKind): Promise<void> {
  // 더하기(A)·빼기(S) 모드: 잴 때마다 합계를 고친다. 첫 측정 전에는 객체(O) 하나를 재고 끝난다
  let mode: 'A' | 'S' | null = null;
  let total = 0;
  const report = async (m: Measured): Promise<number | null> => {
    const v = await kind.report(m, mode, total);
    if (mode && v !== null) total += mode === 'A' ? v : -v;
    return v;
  };
  for (;;) {
    const r = await ctx.getPoint(kind.ask(mode), {
      keywords: [{ key: 'O', label: '객체' }, ...(mode === 'A' ? [] : [{ key: 'A', label: kind.add }]), ...(mode === 'S' ? [] : [{ key: 'S', label: kind.subtract }]), ...(mode ? [{ key: 'X', label: '종료' }] : [])],
      viewportSnaps: true,
    });
    if ('keyword' in r && (r.keyword === 'A' || r.keyword === 'S')) {
      mode = r.keyword;
      continue;
    }
    if (('keyword' in r && r.keyword === 'X') || ('enter' in r && mode)) {
      if (mode) kind.total(total);
      return;
    }
    if ('keyword' in r || 'enter' in r) {
      // 객체: 모드가 없으면 하나만, 더하기·빼기 모드면 Enter까지 이어서
      for (;;) {
        const er = await ctx.getEntity(mode ? `(${mode === 'A' ? '추가' : '빼기'} 모드) 객체 선택:` : '객체 선택:', undefined, VP_PICK);
        if (!('handle' in er)) {
          // 하나 재기에서 고른 것 없이 끝나면 알린다(419차 — LIST와 같은 글). 더하기·빼기 모드의 Enter는 다음 단계로(그대로)
          if (!mode) ctx.print('선택된 객체가 없습니다.');
          break;
        }
        const { t, vx } = targetOf(app, er, ({ e, m }) => areaOf(e, m) !== null);
        const m = t && areaOf(t.e, t.m);
        if (!t) ctx.print(NOTHING_INSIDE, 'err');
        else if (!m) ctx.print(kind.none(t), 'err');
        else {
          await report({ ...m, at: er.point, scale: vx?.k ?? 1 });
          const why = areaCaution(t.e, t.m);
          if (why) ctx.print(why === 'cross' ? CROSSED : SKEW);
        }
        if (!mode) return;
      }
      if (!mode) return;
      continue;
    }
    if (!('point' in r)) continue;
    // 구석점: 도움말의 호 · 길이 · 명령 취소는 거리의 다중 점과 같은 옵션이다(775차 — distmulti.ts, 전에는 곧은 변만 받았다)
    const { path, vs, k } = await measureMultiple(ctx, { ...r.point, z: 0 }, shapeHost(app), r.snap?.viewport ?? null);
    if (!encloses(path)) {
      ctx.print('점이 3개 이상 필요합니다.', 'err');
      if (!mode) return;
      continue;
    }
    // 점이 모두 뷰포트 하나로 본 모형 객체의 스냅이면 모형의 넓이다(774차 — DIST의 거리와 같은 규칙, 전에는 종이 위의 넓이)
    const shape = closedShape(path);
    const m = areaOf(shape)!;
    const pts = polyPreview(vs, true);
    const from = { x: vs[0]!.x, y: vs[0]!.y };
    app.view.overlay.rubber = [{ pts, closed: true, fill: true }];
    const v = await report({ ...m, at: from, scale: k });
    if (areaCaution(shape)) ctx.print(CROSSED);
    app.view.overlay.rubber = [{ pts, closed: true, fill: true }];
    if (v !== null) app.view.overlay.marks = [{ p: from, text: kind.mark(v) }];
    persistMarks(app);
    if (!mode) return;
  }
}

/** 점과 볼록으로 두른 닫힌 도형. 닫기로 처음 점에 돌아온 경로는 마지막 점을 뺀다 */
function closedShape(path: readonly PathVertex[]): Entity {
  const [a, b] = [path[0]!, path.at(-1)!];
  const vs = path.length > 2 && a.x === b.x && a.y === b.y ? path.slice(0, -1) : path;
  return { ...entityDefaults(), type: 'LWPOLYLINE', handle: '', ...packLw(vs.map(({ x, y, bulge }) => ({ x, y, bulge, startWidth: 0, endWidth: 0 }))), closed: true, plinegen: false, constantWidth: 0, elevation: 0 } as unknown as Entity;
}

export { h };
