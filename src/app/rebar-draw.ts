/**
 * 철근의 번호와 일람표를 도면에 그리고 맞추는 일(REBAR — 813차). 넣을 것을 모두 지어 도면의 것과 견주고 다른 것만 한 번에 바꾼다: 명령 취소 한 번에 번호와 글과 표가 함께 되돌아간다. 바꿀 것이 없으면 도면과 맞는 것이다
 *  - 값은 번호 글에 적는다. 지름 · 간격 · 개수를 판에서 고치면 배근의 글도 그 수만 바꾼다
 *  - 사람이 옮긴 번호는 옮긴 데에 둔다. 일람표의 블록 안을 사람이 고쳤으면 두고 말한다
 *  - 철근의 선과 범위의 선은 표지만 달고 모양은 바꾸지 않는다
 */
import { type BlockDef, type CircleEntity, type Entity, type InsertEntity, type Layer, MODEL_SPACE, type TextEntity, type Vec2, type XData, entityDefaults, tableKey } from '../core/model';
import { boxCorners, hasTextBox, textBox } from '../edit/express/textbox';
import { type BarMark, REBAR_APP, type Role, barMark, linkMark, readLinks, ringMark, ringOf, sheetMark, sheetOf } from '../edit/rebar/mark';
import { type Sheet, type SheetInk, sheetFig } from '../edit/rebar/sheet';
import { readBar, rewrite } from '../edit/rebar/words';
import { far, sub, unit } from '../edit/runs/plane';
import type { EditOp } from '../edit/session';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import type { LateThing } from './drawnlate';
import { sheetWord } from './drawntext';
import { figEntities, figSum, sameFig, sameInk, textStyleOf, withApp } from './figblock';
import { uiFill, uiText } from './i18n-text';
import { unlockedOnly } from './layers';
import { type Group, type Own, type Rebar, firstValues, newGroup, plainOf, rebarOf, spotOf } from './rebar';
import { newUid } from './roomkeep';
import { currentUcs } from './ucs';

type Word = (ko: string) => string;
const LAYERS = { no: ['철근-번호', 2], sheet: ['철근-일람표', 7] } as const;
type LayerKey = keyof typeof LAYERS;
const INKS: Record<SheetInk, number> = { line: 0, thin: 8, bar: 3 };

export interface Kept {
  /** 사람이 고친 일람표, 고칠 수를 찾지 못한 배근의 글, 잠긴 도면층의 것, 부재가 없어진 표 */
  hand: number;
  said: number;
  locked: number;
  lost: number;
}
export interface Planned {
  ops: EditOp[];
  kept: Kept;
  sheets: number;
}
const close = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-7 + 1e-10 * (Math.abs(a) + Math.abs(b));
const sameMark = (a: XData | undefined, b: XData): boolean => !!a && a.items.length === b.items.length && a.items.every((x, i) => ((y) => x.code === y.code && (typeof x.value === 'number' && typeof y.value === 'number' ? close(x.value, y.value) : x.value === y.value))(b.items[i]!));
const markOn = (e: Entity): XData | undefined => e.xdata?.find((x) => x.app === REBAR_APP);
const withMark = <T extends Entity>(e: T, mark: XData | null): T => {
  const after = { ...e, xdata: [...(e.xdata ?? []).filter((x) => x.app !== REBAR_APP), ...(mark ? [mark] : [])] };
  delete (after as { dwgRaw?: unknown }).dwgRaw;
  return after;
};

export class RebarDraw {
  constructor(private readonly s: Rebar) {}

  /** 도면에 적는 말. 도면 글꼴로 그릴 수 없으면 모두 영어로 */
  words = (): Promise<Word> => sheetWord(this.s.app, (w) => WORDS.forEach(w));

  sheet(g: Group, word: Word): Sheet {
    const { s } = this;
    const { opts } = g;
    const rows = s.rows(g, word);
    const dark = rows.filter((r) => r.kg === null).length;
    const n = (v: number): string => String(Math.round(v * 100) / 100);
    return sheetFig({
      title: `${word('철근 일람표')}${opts.title ? ` \u2014 ${opts.title}` : ''}`,
      rows,
      sums: s.sums([g]),
      times: opts.times,
      stock: opts.stock,
      h: s.tall(g),
      word,
      notes: [
        ...(opts.times > 1 ? [`${word('같은 부재의 수')}: ${n(opts.times)}`] : []),
        ...(opts.stock ? [`${word('정척(m)')}: ${n(opts.stock / 1000)}`] : []),
        ...(opts.inset ? [`${word('범위의 양 끝에서 저마다 뺀 길이(mm)')}: ${n(opts.inset)}`] : []),
        ...(dark ? [`${word('셈할 수 없어 합계에서 뺀 번호')}: ${rows.filter((r) => r.kg === null).map((r) => r.name).join(', ')}`] : []),
        word('구부리며 늘어나는 길이는 빼지 않았습니다. 모양 그림은 비례가 아닙니다.'),
      ],
    });
  }

  /** 번호가 놓일 자리(도면 좌표): 배근의 글 앞. 글이 없으면 가장 긴 변의 가운데 옆 */
  private seat(o: Own, h: number): Vec2 {
    const { st, k } = this.s;
    const e = o.links.says[0];
    // 한 글에 적힌 둘째 철근의 번호는 첫째의 앞에
    const r = ((1.6 + 2.2 * o.v.turn) * h) / k;
    if (e && hasTextBox(e)) {
      const b = textBox(e, st.doc);
      if (b) return ((c) => ((u) => ({ x: (c[0]!.x + c[3]!.x) / 2 - u.x * r, y: (c[0]!.y + c[3]!.y) / 2 - u.y * r }))(unit(sub(c[1]!, c[0]!))))(boxCorners(b));
    }
    const { angle } = currentUcs(st);
    const back = (p: Vec2, d: number): Vec2 => ({ x: p.x - Math.cos(angle) * d, y: p.y - Math.sin(angle) * d });
    if (e) {
      const at = e.type === 'DIMENSION' ? e.textMid : spotOf(e);
      return back(at, (0.45 * (o.text ?? '').length * h) / k + r);
    }
    const pts = o.shape?.pts;
    if (pts) {
      const f = 1 / (k * (this.s.groups.find((g) => g.bars.includes(o))?.opts.scale ?? 1));
      const i = pts.slice(1).reduce((m, p, j) => (far(p, pts[j]!) > far(pts[m + 1]!, pts[m]!) + 1e-9 ? j : m), 0);
      const u = unit(sub(pts[i + 1]!, pts[i]!));
      return { x: ((pts[i]!.x + pts[i + 1]!.x) / 2) * f - u.y * r, y: ((pts[i]!.y + pts[i + 1]!.y) / 2) * f + u.x * r };
    }
    const span = o.links.span[0];
    return span ? back(spotOf(span), r) : (o.e && spotOf(o.e)) || { x: 0, y: 0 };
  }

  /** 도면의 것과 견주어 바꿀 일들. 비면 맞는 것이다. drop = 풀 철근 */
  plan(word: Word, { force = false, drop = new Set<Own>() }: { force?: boolean; drop?: ReadonlySet<Own> } = {}): Planned {
    const { s } = this;
    const { st, k } = s;
    const { doc, session } = st;
    const kept: Kept = { hand: 0, said: 0, locked: 0, lost: 0 };
    const [edits, adds, gone]: [EditOp[], EditOp[], Entity[]] = [[], [], []];
    const model = doc.blocks.get(MODEL_SPACE)!;
    let sheets = 0;
    const layers = new Map<LayerKey, string>();
    const layer = (key: LayerKey): string => {
      let name = layers.get(key);
      if (name !== undefined) return name;
      const own = uiText(LAYERS[key][0]);
      const had = doc.layers.get(tableKey(own));
      layers.set(key, (name = had?.name ?? own));
      if (!had) edits.push({ kind: 'layer', key: tableKey(name), before: null, after: newLayer(name, key, session.newHandle()) });
      return name;
    };
    const locked = (e: Entity): boolean => !!doc.layers.get(tableKey(e.layer))?.locked;
    // 한 객체의 글과 표지를 함께 바꿀 수 있다
    const next = new Map<Entity, Entity>();
    const change = (e: Entity, f: (e: Entity) => Entity): void => void (locked(e) ? kept.locked++ : next.set(e, f(next.get(e) ?? e)));
    const add = (key: LayerKey, e: object, mark: XData): void => void adds.push({ kind: 'add', block: MODEL_SPACE, entity: { ...entityDefaults(), handle: session.newHandle(), layer: layer(key), ...(model.recordHandle ? { owner: model.recordHandle } : {}), ...e, xdata: [mark] } as Entity });
    const { angle } = currentUcs(st);
    const style = textStyleOf(doc);
    const rings = new Map<string, CircleEntity[]>();
    for (const e of model.entities) if (e.type === 'CIRCLE' && e.xdata) ((id) => id && rings.set(id, [...(rings.get(id) ?? []), e]))(ringOf(e));
    const want = new Map<Entity, { role: Role; id: string }[]>();

    // 판에서 고친 지름 · 간격 · 개수를 배근의 글에. 한 글에 두 철근이 적혔으면 이어서 고친다: 표지에는 다 고친 글을 적는다
    const texts = new Map<Entity, string>();
    for (const o of s.groups.flatMap((g) => g.bars)) {
      const e = o.links.says[0];
      if (!e || o.text === null || drop.has(o)) continue;
      const r = readBar(o.text, o.v.turn).said;
      if (!r || (r.d === o.v.d && r.grade === o.v.grade && r.gap === o.v.gap && r.n === o.v.n)) continue;
      const cur = next.get(e) ?? e;
      const raw = cur.type === 'TEXT' || cur.type === 'MTEXT' || cur.type === 'DIMENSION' ? cur.text : null;
      const to = raw === null ? null : rewrite(raw, o.v);
      // 서식이 든 글은 바꾼 뒤의 보이는 글까지 맞아야 한다
      const after = to === null ? null : plainOf({ ...cur, text: to } as Entity);
      const back = after === null ? null : readBar(after, o.v.turn).said;
      if (back && back.d === o.v.d && back.gap === o.v.gap && back.n === o.v.n && !locked(e)) (change(e, (x) => ({ ...x, text: to! }) as Entity), texts.set(e, after!));
      else kept.said++;
    }

    for (const g of s.groups) {
      const h = s.tall(g);
      for (const o of g.bars) {
        const old = o.m?.id ?? '';
        if (drop.has(o)) {
          if (o.e) (locked(o.e) ? kept.locked++ : gone.push(o.e));
          continue;
        }
        const id = o.copy || !old ? newUid() : old;
        for (const role of ['bar', 'span', 'says'] as const) for (const e of o.links[role]) want.set(e, [...(want.get(e) ?? []), { role, id }]);
        // 글의 지금 글자들: 판에서 고친 것은 위에서 바꿨다
        const said = (o.links.says[0] && texts.get(o.links.says[0])) ?? o.text ?? o.m?.said ?? '';
        // 글의 폭은 글꼴에 따라 다르다: 글이 그대로면 앞서 정한 자리를 그대로 쓴다. 그러지 않으면 다른 기기에서 연 도면을 옛것이라고 한다
        const anchor = o.links.says[0] ?? o.links.bar[0] ?? o.links.span[0];
        const rest = !!o.m && !force && !!o.e && !!anchor && close((o.e.height * k) / 0.9, h) && ((l) => !!l && far(l.at, spotOf(anchor)) <= 0.001 / k)(readLinks(anchor)) && (!o.links.says[0] || o.text === o.m.said);
        const seat = rest && o.links.says[0] ? o.m!.at : this.seat(o, h);
        const at = rest && far(seat, o.m!.at) <= 0.001 / k ? o.m!.at : seat;
        const now = o.e ? spotOf(o.e) : at;
        // 앱이 놓은 데에 그대로 있으면 새 자리로, 사람이 옮겼으면 거기 둔다
        const still = !o.e || !o.m || force || far(now, o.m.put) <= 0.001 / k;
        const by = o.m && !force ? sub(o.m.put, o.m.at) : { x: 0, y: 0 };
        const put = still ? { x: at.x + by.x, y: at.y + by.y } : now;
        const m: BarMark = { id, set: g.id, said, at, put, order: o.order, v: o.v, opts: g.opts };
        const mark = barMark(m);
        const size = (0.9 * h) / k;
        if (!o.e) add('no', { type: 'TEXT', text: o.v.name, insert: { ...put, z: 0 }, alignPoint: { ...put, z: 0 }, halign: 1, valign: 2, height: size, rotation: angle, widthFactor: 1, oblique: 0, style, generation: 0 }, mark);
        else if (!close(now.x, put.x) || !close(now.y, put.y) || o.e.text !== o.v.name || !close(o.e.height, size) || !sameMark(markOn(o.e), mark)) change(o.e, (x) => withMark({ ...x, text: o.v.name, height: size, insert: { ...put, z: (x as TextEntity).insert.z }, alignPoint: { ...put, z: (x as TextEntity).insert.z }, halign: 1, valign: 2 } as TextEntity, mark));
        // 동그라미는 번호를 따라간다
        const list = rings.get(old) ?? [];
        const mine = o.e && list.length ? list.reduce((a, b) => (far(b.center, now) < far(a.center, now) ? b : a)) : undefined;
        const radius = Math.max(0.9 * h, 0.36 * h * o.v.name.length + 0.3 * h) / k;
        if (mine) rings.set(old, list.filter((x) => x !== mine));
        if (mine && (!close(mine.center.x, put.x) || !close(mine.center.y, put.y) || !close(mine.radius, radius) || !sameMark(markOn(mine), ringMark(id)))) change(mine, (x) => withMark({ ...x, center: { ...put, z: (x as CircleEntity).center.z }, radius } as CircleEntity, ringMark(id)));
        if (!mine && (!o.e || force)) add('no', { type: 'CIRCLE', center: { ...put, z: 0 }, radius }, ringMark(id));
      }
    }
    // 임자가 없는 동그라미
    for (const l of rings.values()) for (const e of l) locked(e) ? kept.locked++ : gone.push(e);
    // 사람의 선과 글에 다는 표지
    const marked = new Set(model.entities.filter((e) => e.xdata && readLinks(e)));
    for (const e of new Set([...marked, ...want.keys()])) {
      const links = want.get(e);
      const mark = links ? linkMark(links, spotOf(e)) : null;
      if (mark ? sameMark(markOn(e), mark) : !markOn(e)) continue;
      change(e, (x) => withMark(x, mark));
    }

    // 일람표: 블록 하나를 여러 번 넣었으면 한 번만 고친다
    const made = new Map<string, string | null>();
    for (const [space, b] of doc.blocks) {
      if (!/^\*(MODEL|PAPER)_SPACE/i.test(space)) continue;
      for (const e of b.entities) {
        const m = e.xdata && e.type === 'INSERT' ? sheetOf(e) : null;
        if (!m || e.type !== 'INSERT') continue;
        const g = s.groups.find((x) => x.id === m.set);
        if (!g || g.bars.every((o) => drop.has(o))) {
          kept.lost++;
          continue;
        }
        if (locked(e)) {
          kept.locked++;
          continue;
        }
        const key = tableKey(e.block);
        let sum = made.get(key);
        if (sum === undefined) {
          const def = doc.blocks.get(key);
          if (!def || (!force && !sameFig(figSum(def.entities), m.sum))) sum = null;
          else {
            const left = drop.size ? { ...g, bars: g.bars.filter((o) => !drop.has(o)) } : g;
            const list = this.entities(this.sheet(left, word), def.recordHandle);
            sum = figSum(list);
            if (sameFig(sum, m.sum) && sameFig(sum, figSum(def.entities)) && sameInk(list, def.entities)) sum = m.sum;
            else (edits.push({ kind: 'blockDef', key, before: def, after: { ...def, entities: list } }), sheets++);
          }
          made.set(key, sum);
        }
        if (sum === null) kept.hand++;
        else if (sum !== m.sum) edits.push({ kind: 'modify', block: space, before: e, after: withMark(e, sheetMark(m.set, sum)) });
      }
    }
    for (const [before, after] of next) if (!gone.includes(before)) edits.push({ kind: 'modify', block: MODEL_SPACE, before, after });
    const at = new Map(gone.length ? model.entities.map((e, i) => [e.handle, i]) : []);
    const removes = gone.map((e) => ({ kind: 'remove' as const, block: MODEL_SPACE, entity: e, index: at.get(e.handle)! })).sort((a, b) => b.index - a.index);
    return { ops: withApp(doc, session, REBAR_APP, [...edits, ...removes, ...adds]), kept, sheets };
  }
  private entities(c: Sheet, owner: string): Entity[] {
    const { st, k } = this.s;
    return figEntities(st.doc, c.items, k, INKS, owner, () => st.session.newHandle());
  }

  // --- 도면에 -----------------------------------------------------------------------------

  private commit(p: Planned, ctx: Pick<CommandContext, 'group'>): Planned {
    if (p.ops.length) this.s.st.session.commit({ label: 'REBAR', ops: p.ops, group: ctx.group });
    this.s.load();
    return p;
  }
  /** 고친 값으로 모두 다시. null이면 그만두었거나 도면이 바뀌었다. edit = 말을 정한 뒤에 값을 고친다 */
  async apply(ctx: CommandContext, edit?: (s: Rebar) => void, more: { force?: boolean; drop?: ReadonlySet<Own> } = {}): Promise<Planned | null> {
    const { app, st } = this.s;
    const word = await this.words();
    if (app.active !== st || ctx.signal?.aborted || this.s.late) return (this.s.load(), null);
    edit?.(this.s);
    for (const g of this.s.groups) (this.s.pairUp(g), this.s.finish(g));
    return this.commit(this.plan(word, more), ctx);
  }
  /** 읽은 글마다 철근 하나씩. 부재가 없으면 새로 */
  async create(handles: readonly string[] | null, ctx: CommandContext, fresh: boolean): Promise<{ made: number; bars: number; spans: number; mixed: { text: string; at: Vec2 }[]; had: number; locked: number; beyond: Vec2[] } | null> {
    const { s } = this;
    const { doc } = s.st;
    let out: Awaited<ReturnType<RebarDraw['create']>> = null;
    const done = await this.apply(ctx, () => {
      const { found, mixed, had } = s.read(handles);
      const all = found.flatMap((f) => [f.word.h, ...f.bar, ...f.spans]);
      const open = new Set(unlockedOnly(s.app, [...new Set(all)]));
      const list = found.filter((f) => [f.word.h, ...f.bar, ...f.spans].every((h) => open.has(h)));
      // 글의 수로 센다: 번갈아 놓이는 두 지름은 글 하나다
      const texts = (l: typeof found): number => new Set(l.map((f) => f.word.h)).size;
      out = { made: texts(list), bars: texts(list.filter((f) => f.bar.length)), spans: texts(list.filter((f) => f.bar.length && (f.spans.length || f.word.said.gap === null))), mixed, had, locked: texts(found) - texts(list), beyond: [...new Set(list.flatMap((f) => f.beyond))].flatMap((h) => ((e) => (e ? [spotOf(e)] : []))(doc.entityIndex.get(h))) };
      if (!list.length) return;
      const g = this.groupFor(fresh);
      const of = (hs: readonly string[]): Entity[] => hs.flatMap((h) => doc.entityIndex.get(h) ?? []);
      let order = this.last(g);
      for (const f of list) {
        const o = s.blank('', firstValues(), ++order);
        s.take(o.v, f.word.said);
        s.inherit(o.v);
        o.links = { bar: of(f.bar), span: of(f.spans), says: of([f.word.h]) };
        o.text = o.links.says[0] ? plainOf(o.links.says[0]) : null;
        g.bars.push(o);
      }
      // 모양을 알아야 같은 철근인지 안다
      s.finish(g);
      s.nameAll(g);
    });
    return done && out;
  }
  /** 부재에서 가장 뒤의 차례 */
  last = (g: Group): number => g.bars.reduce((n, o) => Math.max(n, o.order), 0);
  groupFor(fresh: boolean): Group {
    const { s } = this;
    let g = fresh ? null : s.mine;
    if (!g) (s.groups.push((g = newGroup(newUid(), s.mine?.opts))), (s.id = g.id));
    return g;
  }
  /** 일람표를 넣는다. at = 왼쪽 위 구석 */
  async insertSheet(g: Group, at: Vec2, ctx: CommandContext): Promise<boolean> {
    const { s } = this;
    const { app, st } = s;
    const word = await this.words();
    if (app.active !== st || ctx.signal?.aborted || s.late) return false;
    const { doc, session } = st;
    let n = 1;
    while (doc.blocks.has(tableKey(`REBAR_${n}`)) || doc.blockRecords.has(tableKey(`REBAR_${n}`))) n++;
    const name = `REBAR_${n}`;
    const recordHandle = session.newHandle();
    const list = this.entities(this.sheet(g, word), recordHandle);
    const own = uiText(LAYERS.sheet[0]);
    const had = doc.layers.get(tableKey(own));
    const space = doc.blocks.get(st.space) ? st.space : MODEL_SPACE;
    const ops: EditOp[] = [
      ...(had ? [] : [{ kind: 'layer', key: tableKey(own), before: null, after: newLayer(own, 'sheet', session.newHandle()) } as EditOp]),
      { kind: 'blockRecord', key: tableKey(name), before: null, after: { name, handle: recordHandle, flags: 0, insertUnits: Number(doc.header.get('$INSUNITS') ?? 0) || 0, explodable: true, scalable: true } } as EditOp,
      { kind: 'blockDef', key: tableKey(name), before: null, after: { name, handle: session.newHandle(), recordHandle, basePoint: { x: 0, y: 0, z: 0 }, flags: 0, layer: '0', entities: list, endHandle: session.newHandle() } as BlockDef },
      { kind: 'add', block: space, entity: { ...entityDefaults(), type: 'INSERT', handle: session.newHandle(), layer: had?.name ?? own, owner: doc.blocks.get(space)!.recordHandle, block: name, insert: { ...at, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: currentUcs(st).angle, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [], xdata: [sheetMark(g.id, figSum(list))] } as InsertEntity },
    ];
    this.commit({ ops: withApp(doc, session, REBAR_APP, ops), kept: { hand: 0, said: 0, locked: 0, lost: 0 }, sheets: 1 }, ctx);
    return true;
  }
  async stale(): Promise<boolean> {
    return this.s.groups.length > 0 && this.plan(await this.words()).ops.length > 0;
  }
}
const newLayer = (name: string, key: LayerKey, handle: string): Layer => ({ name, handle, flags: 0, color: { aci: LAYERS[key][1] }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: true, transparency: 255 }) as Layer;
/** 인쇄하기 전의 물음(804차 — drawnlate.ts) */
export async function lateRebar(app: App, st: DocState): Promise<LateThing[]> {
  const draw = new RebarDraw(rebarOf(app, st));
  return (await draw.stale()) ? [{ text: uiFill('도면과 다른 철근 일람표 {0}', rebarOf(app, st).groups.map((g) => g.opts.title || uiText('이름 없는 부재')).join(', ')), fix: (ctx) => draw.apply(ctx) }] : [];
}
const WORDS = ['철근 일람표', '철근 번호', '철근 지름', '모양과 치수(mm)', '한 가닥의 길이(mm)', '한 부재의 개수', '철근 개수', '모두의 개수', '모두의 길이(m)', '무게(kg)', '합계', '단위 무게(kg/m)', '정척의 수', '남는 길이(m)', '갈고리', '정착', '이음', '같은 부재의 수', '정척(m)', '범위의 양 끝에서 저마다 뺀 길이(mm)', '셈할 수 없어 합계에서 뺀 번호', '구부리며 늘어나는 길이는 빼지 않았습니다. 모양 그림은 비례가 아닙니다.', '부재', '갈고리와 이음'];
