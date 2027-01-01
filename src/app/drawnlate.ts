/**
 * 인쇄하거나 내보내기 전에, 도면에서 셈해 넣은 것(점 번호와 좌표표 · 평면 치수 · 방 면적표 · 물량표 · 면적 산출 근거)이 지금 도면과 맞는지 본다(804차). 도면을 고친 뒤 판을 열지 않고 인쇄하면
 * 옛 값이 나갔다. AutoCAD도 데이터 추출 표가 도면과 다르면 묻는다(도움말 「Data Extraction - Outdated Table Dialog Box」: 이 표 · 모두 갱신, 이 표 · 모두 건너뛰기). 여기서도 저절로 바꾸지 않고 묻는다. 무엇을 보는지는 정한 것이다
 *  - 점 번호와 좌표표는 도면에 적어 둔 표지로 안다. 평면 치수는 이 브라우저가 그 파일의 고르기를 기억할 때만(어느 벽을 어떻게 재기로 했는지 알아야 한다)
 *  - 지반의 등고선 · 단면도 · 토공량표(805차)는 표지에 넣을 때의 지문이 있다. 고르기를 이 브라우저가 기억할 때만 다시 셈해 견준다
 *  - 관로의 글과 종단도와 표(812차)는 값이 모두 도면에 적혀 있어 어느 도면에서나 다시 셈해 견준다
 *  - 철근의 번호와 일람표(813차)도 값이 도면에 적혀 있다
 *  - 고른 도형에서 넣은 면적 산출 근거(821차)도 도형의 핸들과 모양이 도면에 적혀 있다. 방 면적표의 방에서 넣은 것은 아래와 같다
 *  - 방의 전개도(819차)와 타일의 줄눈과 표(820차)도 그릴 때의 값이 도면에 적혀 있다
 *  - 전기 회로의 번호와 화살표와 부하표(822차)에는 어느 기구와 분전반의 것인지와 넣은 값이 적혀 있다
 *  - 조도 계산의 표(823차)와, 덮는 범위의 표와 빠진 데의 둘레(824차)에는 넣은 값이 적혀 있다
 *  - 방 면적표와 도면층 물량표는 이 창에서 넣었거나 목록을 연 것만: 목록이 도면 파일에 없다
 *  - 아무것도 넣지 않은 도면은 객체를 한 번 훑고 끝난다
 */
import { MODEL_SPACE } from '../core/model';
import { isBasisMark } from '../edit/basis/mark';
import { isCoverMark } from '../edit/cover/mark';
import { isLightTable } from '../edit/light/mark';
import { isCeilMark, isCircuitMark, isElevMark, isTileMark } from '../edit/elev/name';
import { isGroundMark } from '../edit/ground/mark';
import { isPlanMark } from '../edit/plandim/mark';
import { isPointMark } from '../edit/points/mark';
import { isRebarOwn } from '../edit/rebar/mark';
import { isSewerMark } from '../edit/sewer/mark';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import { h } from './ui/dom';
import { uiFill, uiText } from './i18n-text';
import { resultDialog } from './mgr-ui';

export interface LateThing {
  text: string;
  /** 지금 도면에 맞춘다 */
  fix?: (ctx: CommandContext) => unknown;
}
/** 이 창에서 연 목록들이 답한다(roomcmd.ts · layerqty.ts). 그 조각을 받지 않았으면 비어 있다 */
export const lateLists = new Set<(app: App, st: DocState) => Promise<LateThing[]>>();

/** 도면과 맞지 않게 된 것들 */
export async function lateThings(app: App, st: DocState): Promise<LateThing[]> {
  const out: LateThing[] = [];
  let [points, plans, basis, ground, sewer, bars, elevs, tiles, ceils, wired, lit, reach] = [false, false, false, false, false, false, false, false, false, false, false, false];
  for (const [k, b] of st.doc.blocks)
    if (/^\*(MODEL|PAPER)_SPACE/i.test(k))
      for (const e of b.entities) {
        if (!e.xdata) continue;
        points ||= isPointMark(e);
        plans ||= k === MODEL_SPACE && isPlanMark(e);
        basis ||= isBasisMark(e);
        ground ||= isGroundMark(e);
        sewer ||= k === MODEL_SPACE && isSewerMark(e);
        bars ||= k === MODEL_SPACE && isRebarOwn(e);
        elevs ||= isElevMark(e);
        ceils ||= isCeilMark(e);
        tiles ||= isTileMark(e) && !isCeilMark(e);
        wired ||= isCircuitMark(e);
        lit ||= isLightTable(e);
        reach ||= isCoverMark(e);
      }
  // 배치만 본 도면이면 모형의 그림이 아직 없다
  if (points || plans || ground || sewer || bars || elevs || tiles || ceils || wired || lit || reach) await app.ensureScene(st, MODEL_SPACE);
  if (points) {
    const { labels, tables } = (await import('./pointbook')).latePoints(st, app.pickerFor(st, MODEL_SPACE));
    const fix = async (ctx: CommandContext): Promise<unknown> => (await import('./pointset')).pointsOf(app, st).put(ctx, true);
    if (labels.length) out.push({ text: uiFill('점이 옮겨졌거나 없어진 번호 {0}개', String(labels.length)), fix });
    if (tables.length) out.push({ text: uiFill('도면과 다른 좌표표 {0}개', String(tables.length)), fix });
  }
  if (plans) {
    const n = (await import('./plandim')).latePlanDims(app, st);
    if (n) out.push({ text: uiFill('벽과 맞지 않는 평면 치수 {0}개. PLANDIM으로 맞춥니다.', String(n)) });
  }
  if (ground) out.push(...(await (await import('./terrain-put')).lateGround(app, st)));
  if (sewer) out.push(...(await (await import('./sewer-draw')).lateSewer(app, st)));
  if (bars) out.push(...(await (await import('./rebar-draw')).lateRebar(app, st)));
  if (elevs) out.push(...(await import('./elev')).lateElevs(app, st));
  if (tiles) out.push(...(await (await import('./tile')).lateTiles(app, st)));
  if (ceils) out.push(...(await (await import('./ceil')).lateCeils(app, st)));
  if (wired) out.push(...(await (await import('./circuit')).lateCircuits(app, st)));
  if (lit) out.push(...(await (await import('./light')).lateLights(app, st)));
  if (reach) out.push(...(await (await import('./cover')).lateCovers(app, st)));
  if (basis) out.push(...(await (await import('./basis')).lateBasis(app, st)));
  for (const ask of lateLists) out.push(...(await ask(app, st)));
  return out;
}

const HEAD = '도면을 고친 뒤 맞추지 않은 것이 있습니다. 이대로면 옛 값이 나갑니다.';

/** 명령행에만 말한다: 스크립트 · 미리보기 · 화면 그림 */
export async function tellLate(app: App, ctx: CommandContext, docs: readonly DocState[] = app.active ? [app.active] : []): Promise<void> {
  for (const st of docs) for (const t of await lateThings(app, st)) ctx.print(`${uiText(HEAD)} ${t.text}`, 'err');
}
/** 맞출지 그대로 낼지 묻는다. 그만두면 거짓 */
export async function askLate(app: App, ctx: CommandContext, docs: readonly DocState[]): Promise<boolean> {
  const list: { st: DocState; t: LateThing }[] = [];
  for (const st of docs) for (const t of await lateThings(app, st)) list.push({ st, t });
  if (ctx.signal?.aborted) return false;
  if (!list.length) return true;
  // 다른 탭의 도면은 그 도면에서 맞춘다
  const fixes = app.viewOnly ? [] : [...new Set(list.flatMap(({ st, t }) => (t.fix && st === app.active ? [t.fix] : [])))];
  let as = false;
  let now: (() => void) | null = null;
  const lines = list.map(({ st, t }) => h('li', { translate: 'no' }, docs.length > 1 ? `${st.saveName}: ${t.text}` : t.text));
  const go = await resultDialog('도면과 다른 것', h('div', { class: 'mgr-dlg' }, h('p', {}, HEAD), h('ul', {}, ...lines)), {
    ok: fixes.length ? '맞추고 계속' : '그대로 계속',
    width: 460,
    bind: (s) => (now = s),
    ...(fixes.length ? { extra: [{ label: '그대로 계속', run: () => ((as = true), now?.()) }] } : {}),
    submit: () => true,
  });
  if (!go || ctx.signal?.aborted) return false;
  if (as) return true;
  for (const f of fixes) await f(ctx);
  if (!fixes.length) return true;
  const left = (await lateThings(app, app.active!)).length;
  if (left) ctx.print('잠긴 도면층에 있어 맞추지 못한 것이 있습니다.', 'err');
  return !ctx.signal?.aborted;
}
