/**
 * 바뀐 것 목록을 도면에 남기는 표와 번호(786차 — 판의 단추, 명령은 COMPARELIST T · N · S). AutoCAD의 도면 비교는 구름을 화면에만 보이고 표와 번호가 없어 모두 정한 것이다.
 *
 *  - 표: 지금 공간에 넣는다(배치의 종이에도). 판에서 갈래를 거르고 있으면 그 갈래만 넣고 제목에 적는다
 *  - 번호: 바뀐 자리 곁에 세모 안의 번호를 블록 참조로, 화면에 구름을 보이고 있으면 그 구름도 함께 모형에 넣는다. 처음에는 넣지 않고, 같은 단추로 지운다.
 *    바뀐 것은 가리지 않고(788차), 제 것에서 떨어져 놓였으면 줄을 이어 가리킨다. 외부 참조 비교에서는 참조 안의 빈 곳을 찾는다. 제 도면층에 있어 도면층만 꺼도 된다
 *  - 넣은 것은 저절로 바뀌지 않는다. 다시 비교해 달라지면 판이 알리고, 한 번에 맞춘다. 표지(edit/compare/marks.ts)로 찾으므로 저장하고 다시 열어도 알아본다
 *  - 비교는 넣은 것을 견주지 않는다
 */
import { translate } from '../../site/i18n-core.mjs';
import type { AttribEntity, BlockDef, Entity, InsertEntity, Layer, LineEntity, LwPolylineEntity } from '../core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../core/model';
import { packLw } from '../core/lwpoly';
import { SNAPSHOT_LAYERS } from '../edit/compare';
import { type ChangeMark, MARK_APP, type PutMark, markData, putMarks } from '../edit/compare/marks';
import type { ChangeKind } from '../edit/compare/relate';
import { figureOf } from '../edit/compare/figures';
import { TRIANGLE, type Tag, digitScale, placeTags, takenBy } from '../edit/compare/tags';
import { missingAppOps } from '../edit/editcmds2/appid';
import type { EditOp } from '../edit/session';
import type { CommandContext } from './app';
import type { CompareList, Word } from './comparelist';
import { CLOUD_ACI } from './compare-session';
import { drawnText } from './drawntext';
import { uiText } from './i18n-text';
import { unlockedOnly } from './layers';
import { sliced } from './roomkeep';
import { type PutTable, middleTextHeight, placeTable, refitOps, tableDiffers } from './sheettable';
import { currentUcs } from './ucs';

/** 번호와 구름의 도면층. 비교 스냅샷(COMPAREEXPORT)이 구름을 두는 도면층과 같다 */
const LAYER = SNAPSHOT_LAYERS.cloud;
/** 번호의 블록과 속성 */
const BLOCK = '비교-번호';
const TAG = 'NO';
/** 표의 열이 넘지 않을 폭(글자 높이의 배): 긴 글이 바뀐 줄은 줄을 바꾼다 */
const WIDE = 36;

export class CompareMarks {
  /** 도면에 적을 말. 넣은 표가 있는지 처음 볼 때나 넣을 때 정한다 */
  private word: Word | null = null;
  private put: { of: unknown; list: PutMark[]; others: number } | null = null;
  private said: { key: unknown[]; table: boolean; numbers: boolean } | null = null;

  constructor(private readonly l: CompareList) {}

  /** 이 비교의 것으로 넣은 것들과, 다른 비교에서 넣은 번호의 수 */
  private get all(): { list: PutMark[]; others: number } {
    const { st, markKey } = this.l.s;
    if (this.put?.of !== st.gen) {
      const all = putMarks(st.doc);
      const list = all.filter((m) => m.mark.key === markKey);
      this.put = { of: st.gen, list, others: all.filter((m) => m.mark.at && m.mark.key !== markKey).length };
    }
    return this.put;
  }
  private get tables(): (PutTable & { only: ChangeKind | '' })[] {
    return this.all.list.flatMap(({ e, space, mark }) => (mark.kind === 'table' && (e.type === 'ACAD_TABLE' || e.type === 'INSERT') ? [{ e, space, only: mark.only as ChangeKind | '' }] : []));
  }
  /** 번호와 구름 */
  private get tags(): PutMark[] {
    return this.all.list.filter((m) => m.mark.kind !== 'table' && m.space === MODEL_SPACE);
  }
  get numbered(): boolean {
    return this.tags.length > 0;
  }

  /** 넣은 표를 지금 목록과 견주려면 그 표의 말을 알아야 한다 */
  async ready(): Promise<void> {
    if (!this.word && this.tables.length) await this.words();
  }
  private async words(): Promise<Word> {
    // 이 목록이 쓰는 말을 모두 모아, 도면 글꼴로 그릴 수 있는 말로 옮긴다
    const used = new Set<string>();
    this.l.sheet('', (ko) => {
      used.add(ko);
      return ko;
    });
    const own = await drawnText(this.l.app, [...used]);
    // 몇 낱말만 영어로 바뀌면 한 표에 두 말이 섞인다: 하나라도 그릴 수 없으면 모두 영어로 적는다
    return (this.word = [...used].some((ko) => own(ko) !== uiText(ko)) ? (ko) => translate(ko, 'en') : own);
  }

  /** 넣은 표와 번호가 지금 목록과 다른지 */
  late(): { table: boolean; numbers: boolean } {
    const { l } = this;
    const { s } = l;
    const key = [s.st.gen, l.changes, s.diffBoxes, this.word];
    if (!this.said || key.some((k, i) => k !== this.said!.key[i])) {
      const known = !!l.changes && !l.failed;
      const table = known && this.tables.some((t) => tableDiffers(s.st.doc, t, () => l.sheet(t.only, this.word ?? uiText)));
      this.said = { key, table, numbers: known && this.shifted() };
    }
    return this.said;
  }

  /** 넣은 번호가 지금 붙일 번호와 다른지. 사용자가 비켜 놓거나 지운 번호는 다른 것이 아니다 */
  private shifted(): boolean {
    const old = this.tags.flatMap((m) => (m.mark.at ? [m.mark] : []));
    if (!old.length) return this.numbered && !this.l.changes!.length;
    const { list } = this.l.spots(old[0]!.only as ChangeKind | '');
    const { margin } = this.l.s.geometry();
    const at = new Map<number, { x: number; y: number }[]>();
    for (const { no, box } of list) at.set(no, [...(at.get(no) ?? []), middle(box)]);
    return old.some(({ at: q }) => q!.of !== list.length || !at.get(q!.no)?.some((p) => Math.abs(p.x - q!.x) <= margin && Math.abs(p.y - q!.y) <= margin));
  }

  /** 모형에 넣을 글자의 높이: 도면의 글자, 없으면 참조의 글자가 놓인 크기, 그것도 없으면 도면 크기에서 */
  private textHeight(space: string): number {
    const { s } = this.l;
    const own = middleTextHeight(s.st.doc.blocks.get(space)?.entities ?? []);
    const ref = s.placed && !own ? middleTextHeight(s.pair.cur.doc.blocks.get(MODEL_SPACE)?.entities ?? []) * s.placed.scale : 0;
    return own || ref || s.geometry().diag / 150;
  }

  // --- 표 ----------------------------------------------------------------------

  async insertTable(ctx: CommandContext): Promise<void> {
    const { l } = this;
    const { app, s } = l;
    const { st } = s;
    const only = l.kind;
    if (!l.changes!.length) return ctx.print('바뀐 것이 없습니다.', 'err');
    const word = await this.words();
    let rows = 0;
    const gen0 = st.gen;
    const handle = await placeTable(app, st, ctx, 'COMPARELIST', this.textHeight(st.space), async (picked) => {
      // 묻는 동안 비교가 다시 되었을 수 있다
      if (picked) await l.fresh();
      if (app.active !== st || ctx.signal?.aborted || s.closed || !l.changes?.length) return null;
      const texts = l.sheet(only, word);
      rows = texts.length - 2;
      return texts;
    }, { wide: WIDE, xdata: [markData({ kind: 'table', key: s.markKey, only })] });
    if (!handle) return;
    s.settle?.(gen0);
    l.panel.render();
    ctx.print(`바뀐 것 ${rows}줄의 표를 넣었습니다.`);
  }

  // --- 번호 ---------------------------------------------------------------------

  /** 번호가 있으면 지우고 없으면 넣는다 */
  async toggleNumbers(ctx: CommandContext): Promise<void> {
    const { l } = this;
    const { app, s } = l;
    if (this.numbered) {
      const ops = this.removals();
      this.commit(ctx, ops);
      if (ops.length) ctx.print('번호와 구름을 지웠습니다.');
      return;
    }
    if (!l.changes!.length) return ctx.print('바뀐 것이 없습니다.', 'err');
    const r = await this.numberOps(l.kind);
    if (ctx.signal?.aborted || s.closed || app.active !== s.st) return;
    this.commit(ctx, r.ops);
    if (r.n) ctx.print(`번호 ${r.n}개를 넣었습니다.`);
    if (r.n && this.all.others) ctx.print(`다른 비교에서 넣은 번호 ${this.all.others}개가 도면에 남아 있습니다.`);
    if (r.lost) ctx.print(`자리를 알 수 없는 줄 ${r.lost}개에는 번호를 붙이지 않았습니다.`);
  }

  /** 넣은 표와 번호를 지금 목록에 맞춘다(한 번에 되돌려진다) */
  async update(ctx: CommandContext): Promise<void> {
    const { l } = this;
    const { app, s } = l;
    const word = this.word ?? (await this.words());
    const { table, numbers } = this.late();
    const only = this.tags.find((m) => m.mark.at)?.mark.only ?? '';
    const made = numbers ? await this.numberOps(only as ChangeKind | '') : null;
    if (ctx.signal?.aborted || s.closed || app.active !== s.st) return;
    const ops = made ? this.removals() : [];
    // 잠긴 도면층의 번호를 지울 수 없으면 새 번호를 겹쳐 넣지 않는다
    if (made && (ops.length || !this.tags.length)) ops.push(...made.ops);
    if (table) for (const t of this.tables) if (tableDiffers(s.st.doc, t, () => l.sheet(t.only, word))) ops.push(...refitOps(app, s.st, t, l.sheet(t.only, word), WIDE));
    this.commit(ctx, ops);
    ctx.print(ops.length ? '넣은 표와 번호를 지금 목록에 맞췄습니다.' : '고칠 것이 없습니다.');
  }

  private commit(ctx: CommandContext, ops: EditOp[]): void {
    const { st } = this.l.s;
    const gen0 = st.gen;
    if (ops.length) {
      st.session.commit({ label: 'COMPARELIST', ops, group: ctx.group });
      this.l.s.settle?.(gen0);
    }
    this.l.panel.render();
  }

  /** 넣은 번호와 구름을 지우는 일. 하나라도 잠긴 도면층에 있으면 비었다 */
  private removals(): EditOp[] {
    const { app, s } = this.l;
    const tags = this.tags;
    const free = new Set(unlockedOnly(app, tags.map((m) => m.e.handle)));
    if (free.size < tags.length) return [];
    const ops: EditOp[] = [];
    const list = s.st.doc.blocks.get(MODEL_SPACE)?.entities ?? [];
    for (let index = list.length - 1; index >= 0; index--) if (free.has(list[index]!.handle)) ops.push({ kind: 'remove', block: MODEL_SPACE, entity: list[index]!, index });
    return ops;
  }

  /** 번호와 구름을 넣는 일 */
  private async numberOps(only: ChangeKind | ''): Promise<{ ops: EditOp[]; n: number; lost: number }> {
    const { app, s } = this.l;
    const { st } = s;
    const { doc } = st;
    const { list: at, sets, lost } = this.l.spots(only);
    // 거르고 있어도 다른 바뀐 것까지 비킨다
    const figs = new Map([...at, ...(only ? this.l.spots('').list : [])].map((q) => [q, q.parts.map((p) => figureOf(p.e, p.box, p.to))]));
    const taken = takenBy([...figs.values()].flat());
    const list = at.map((q) => ({ no: q.no, box: q.box, figs: figs.get(q)! }));
    const crowd = s.crowd?.();
    const h = this.textHeight(MODEL_SPACE);
    const angle = currentUcs(st).angle;
    const picker = app.pickerFor(st, MODEL_SPACE);
    const own = new Set(this.tags.map((m) => m.e.handle));
    const near = (b: { minX: number; minY: number; maxX: number; maxY: number }): number => picker?.touching([[b.minX, b.minY, b.maxX, b.maxY]]).filter((x) => !own.has(x) && !crowd?.own.has(x)).length ?? 0;
    const busy = (b: { minX: number; minY: number; maxX: number; maxY: number }): number => near(b) + (crowd?.count(b) ?? 0);
    const { gen } = st;
    const tags = await placeTags(list, h, angle, busy, sliced(() => {}), taken);
    // 자리를 찾는 사이 도면이 바뀌었으면 처음부터
    if (st.gen !== gen && !s.closed) return this.numberOps(only);
    if (!tags.length) return { ops: [], n: 0, lost };
    const nh = (): string => st.session.newHandle();
    const owner = doc.blocks.get(MODEL_SPACE)?.recordHandle;
    const base = (mark: Omit<ChangeMark, 'key' | 'only'>) => ({ ...entityDefaults(), layer: LAYER, handle: nh(), ...(owner ? { owner } : {}), xdata: [markData({ ...mark, key: s.markKey, only })] });
    const add = (entity: Entity): EditOp => ({ kind: 'add', block: MODEL_SPACE, entity });
    const clouds = s.settings.showRc ? s.clouds.filter((c) => sets.has(c.set)) : [];
    return {
      ops: [
        ...missingAppOps(doc, [MARK_APP], nh),
        ...this.layerOps(nh),
        ...this.blockOps(nh),
        ...clouds.map((c) => add({ ...base({ kind: 'cloud' }), type: 'LWPOLYLINE', ...packLw(c.verts), closed: true, plinegen: false, constantWidth: 0, elevation: 0 } as LwPolylineEntity)),
        ...tags.flatMap(({ link }) => (link ? [add({ ...base({ kind: 'cloud' }), type: 'LINE', start: { ...link[0], z: 0 }, end: { ...link[1], z: 0 } } as LineEntity)] : [])),
        ...tags.map((t) => add(this.tagOf(t, { ...base({ kind: 'number', at: { no: t.no, ...middle(t.box), of: list.length } }) }, h, angle, nh))),
      ],
      n: tags.length,
      lost,
    };
  }

  private layerOps(nh: () => string): EditOp[] {
    const key = tableKey(LAYER);
    const before = this.l.s.st.doc.layers.get(key) ?? null;
    if (before && !before.off && !before.frozen) return [];
    // 꺼 둔 도면층에 넣으면 보이지 않는다
    const after: Layer = before ? { ...before, off: false, frozen: false } : { name: LAYER, handle: nh(), flags: 0, color: { aci: CLOUD_ACI }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: true, transparency: 255 };
    return [{ kind: 'layer', key, before, after }];
  }

  /** 세모와 번호 속성 */
  private blockOps(nh: () => string): EditOp[] {
    const { doc } = this.l.s.st;
    const key = tableKey(BLOCK);
    if (doc.blocks.has(key)) return [];
    const recordHandle = doc.blockRecords.get(key)?.handle ?? nh();
    const entities: Entity[] = [
      { ...entityDefaults(), type: 'LWPOLYLINE', layer: '0', handle: nh(), owner: recordHandle, ...packLw(TRIANGLE.map(([x, y]) => ({ x, y, bulge: 0, startWidth: 0, endWidth: 0 }))), closed: true, plinegen: false, constantWidth: 0, elevation: 0 } as LwPolylineEntity,
      { ...this.numberText('1', 0, 0, 1, 0), type: 'ATTDEF', layer: '0', handle: nh(), owner: recordHandle, prompt: uiText('번호') } as AttribEntity,
    ];
    const def: BlockDef = { name: BLOCK, handle: nh(), recordHandle, basePoint: { x: 0, y: 0, z: 0 }, flags: 2, entities, endHandle: nh() };
    return [...(doc.blockRecords.has(key) ? [] : [{ kind: 'blockRecord' as const, key, before: null, after: { name: BLOCK, handle: recordHandle, flags: 0, insertUnits: 0, explodable: true, scalable: true } }]), { kind: 'blockDef', key, before: null, after: def }];
  }

  private numberText(text: string, x: number, y: number, height: number, rotation: number): Omit<AttribEntity, 'handle'> {
    const { textStyles } = this.l.s.st.doc;
    // 첫 정렬점은 왼쪽 아래다. 폭은 숫자의 흔한 폭으로 어림한다(가운데 정렬은 둘째 정렬점으로 그린다)
    const [dx, dy] = [text.length * height * 0.4, height / 2];
    const [c, s] = [Math.cos(rotation), Math.sin(rotation)];
    return {
      ...entityDefaults(),
      type: 'ATTRIB',
      layer: LAYER,
      insert: { x: x - dx * c + dy * s, y: y - dx * s - dy * c, z: 0 },
      alignPoint: { x, y, z: 0 },
      height,
      text,
      rotation,
      widthFactor: 1,
      oblique: 0,
      style: (textStyles.get('STANDARD') ?? [...textStyles.values()].find((t) => t.name))?.name ?? 'Standard',
      generation: 0,
      halign: 1,
      valign: 2,
      tag: TAG,
      attFlags: 0,
    };
  }

  private tagOf(t: Tag, base: Omit<InsertEntity, 'type' | 'block' | 'insert' | 'scale' | 'rotation' | 'columnCount' | 'rowCount' | 'columnSpacing' | 'rowSpacing' | 'attribs'>, h: number, angle: number, nh: () => string): InsertEntity {
    return {
      ...base,
      type: 'INSERT',
      block: BLOCK,
      insert: { x: t.x, y: t.y, z: 0 },
      scale: { x: h, y: h, z: h },
      rotation: angle,
      columnCount: 1,
      rowCount: 1,
      columnSpacing: 0,
      rowSpacing: 0,
      attribs: [{ ...this.numberText(String(t.no), t.x, t.y, h * digitScale(t.no), angle), handle: nh(), owner: base.handle }],
    };
  }
}

const middle = (b: { minX: number; minY: number; maxX: number; maxY: number }): { x: number; y: number } => ({ x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 });

/** 판에 적을 말 */
export const lateTexts = ({ table, numbers }: { table: boolean; numbers: boolean }): string => [...(table ? [uiText('도면에 넣은 표가 지금 목록과 다릅니다.')] : []), ...(numbers ? [uiText('도면에 넣은 번호가 지금 목록과 다릅니다.')] : [])].join(' ');
