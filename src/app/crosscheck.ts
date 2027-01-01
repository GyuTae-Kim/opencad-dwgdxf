/**
 * 도면끼리 맞는지 보기(여러 도면 점검 CHECKSET — 809차): 평면의 부호와 일람표의 개수, 참조 기호가 가리키는 도면과 상세, 도면 목록과 표제란을 견준다. 읽는 것은 edit/check/crossread.ts이고, 여기서는
 * 모은 것을 견줘 찾은 것으로 바꾼다. 화면을 모른다. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이고, 어느 쪽이 맞는지는 정하지 않는다: 두 값과 그 자리를 함께 준다
 *  - 무엇을 견주는지는 일람표가 정한다: 일람표에 적힌 부호와, 그것과 글자가 같은 꼴(D1이 있으면 D4)만 본다. 축선의 이름과 방 번호를 부호라고 하지 않는다
 *  - 부호를 두른 꼴이 있으면 꼴 안의 것만 센다. 표의 칸 · 범례 · 입면도와 상세도의 것은 세지 않는다. 표 · 꼴 · 도면은 사람이 바꿀 수 있다
 *  - 어느 평면에서도 부호를 하나도 찾지 못한 표는 견주지 않고 그렇다고 말한다: 다른 분야의 표다
 *  - 참조는 묶음에 있는 도면 번호와 꼴이 같은 것만 본다. 갈래의 글자가 묶음에 없는 번호(구조 도면)는 몇 곳인지만 말한다
 *  - 읽지 못한 것(겹친 글 · 수가 아닌 개수)은 세지 않고 따로 말한다
 */
import type { CellFact, CrossFacts, HeadFact, Shape, SheetFact, TableFact, TagFact } from '../edit/check/crossread';
import { callsIn, countIn, floorsIn, hasDetails, isMark, isPlanName, markKey, markSign, marksIn, nameKey, sheetKey, sheetStem, tagNames } from '../edit/check/crosswords';
import type { Spot } from '../edit/check/facts';

/** 찾은 것 하나를 말하는 글. {0}부터 값이 든다 */
export const CROSS_SAYS = {
  count: '{0}: 일람표 {1}개, 평면 {2}개({3})',
  gone: '{0}: 일람표에는 {1}개, 평면에는 없음',
  absent: '{0}: 일람표에는 있고 평면에는 없음',
  extra: '{0}: 평면에 {1}개, 일람표에는 없음',
  nosheet: '{0}: {1} 도면이 묶음에 없음',
  nodetail: '{0}: {1} 도면에 {2}번이 없음(있는 번호 {3})',
  double: '{0}번 상세가 이 도면에 {1}개',
  pair: '단면 기호의 양 끝이 다름: {0}, {1}',
  lone: '{0}번 {1}: 가리키는 기호가 없음',
  missing: '목록의 {0} {1}: 묶음에 없음',
  others: '목록에서 {0}(으)로 시작하는 도면 {1}장이 묶음에 없음: {2}',
  unlisted: '{0} {1}: 도면 목록에 없음',
  name: '{0}의 이름: 목록은 「{1}」, 표제란은 「{2}」',
  rev: '{0}의 개정: 목록은 {1}, 표제란은 {2}',
  twice: '{0}: 도면 목록에 {1}번 적힘',
  over: '글이 겹쳐 읽지 못한 부호: {0}',
  uncount: '{0}: 일람표의 개수 「{1}」을(를) 읽지 못함, 평면 {2}개',
} as const;
export type CrossSay = keyof typeof CROSS_SAYS;
export type CrossKind = 'tag' | 'call' | 'lone' | 'index' | 'vague';

/** 도면 하나에서 읽은 것과, 그 표제란들 */
export interface CrossFile<F> {
  file: F;
  facts: CrossFacts;
  /** 표제란마다: 줄의 핸들 · 번호 · 이름의 후보(나눠 적은 이름은 이은 것까지) · 개정 · 자리 */
  titles: { handle: string; number: string; names: string[]; rev: string; spot: Spot }[];
  /** 도면 이름을 모를 때 쓸 파일 이름 */
  stem: string;
}
/** 다른 도면에서 함께 볼 자리 */
export interface CrossPlace<F> {
  file: F;
  label: string;
  spot: Spot;
}
export interface CrossFound<F> {
  kind: CrossKind;
  say: CrossSay;
  args: string[];
  file: F | null;
  spot: Spot | null;
  /** 이 도면의 값과 견준 값 */
  mine: string;
  other: string;
  n: number;
  /** 다른 쪽의 자리들 */
  places: CrossPlace<F>[];
  /** 고르면 바꿀 글 자리와 새 글 */
  put?: { at: string; value: string };
}
/** 사람이 고른 것. 없는 것은 짐작을 따른다 */
export interface CrossPick {
  /** 머리글이 같은 표마다: 부호와 개수의 열(-1은 없음), 쓰지 않는 표 */
  tables: Map<string, { mark?: number; count?: number; off?: boolean }>;
  shapes: Map<Shape, boolean>;
  /** 부호를 셀 도면과, 그 평면을 몇 번 셀지 */
  sheets: Map<string, { on?: boolean; times?: number }>;
}
export const noPick = (): CrossPick => ({ tables: new Map(), shapes: new Map(), sheets: new Map() });

/** 창이 보일 것 */
export interface CrossView<F> {
  tables: { key: string; file: F; name: string; heads: string[]; mark: number; count: number; off: boolean; rows: number; /** 평면에서 찾은 부호의 수 */ met: number }[];
  shapes: { shape: Shape; n: number; on: boolean; some: string[] }[];
  sheets: { key: string; file: F; label: string; n: number; on: boolean; times: number }[];
  /** 도면마다 할 말 */
  notes: Map<F, { say: CrossNote; args: string[] }[]>;
}
export const CROSS_NOTES = {
  unmet: '「{0}」의 부호 {1}개를 어느 평면에서도 찾지 못해 비교하지 않음',
  bare: '테두리 없이 적은 부호 {0}개는 세지 않음: {1}',
  kin: '일람표에 같은 글자가 없어 비교하지 않은 부호 {0}개: {1}',
  off: '평면으로 보지 않은 도면의 부호 {0}개는 세지 않음',
  legend: '범례의 부호 {0}개는 세지 않음',
  twins: '겹쳐 그린 부호 {0}개는 한 번만 셈',
  far: '묶음에 없는 갈래의 도면을 가리키는 곳 {0}: {1}',
  blind: '{0} 도면의 상세 번호를 읽지 못해 거기를 가리키는 {1}곳을 비교하지 않음',
} as const;
export type CrossNote = keyof typeof CROSS_NOTES;

interface Sheet<F> {
  key: string;
  /** 도면 한 장의 열쇠: 모형과 그것을 앉힌 배치가 표제란 하나를 나눠 쓰면 한 장이다 */
  one: string;
  from: CrossFile<F>;
  fact: SheetFact;
  number: string;
  names: string[];
  rev: string;
  spot: Spot | null;
  label: string;
}
interface Row {
  marks: string[];
  mark: CellFact;
  count: CellFact | null;
}

const spotOf = (space: string, place: string, list: readonly { tops: readonly string[]; box: Spot['boxes'][number] }[]): Spot => ({ space, place, handles: [...new Set(list.flatMap((t) => t.tops))], boxes: list.map((t) => t.box) });
const push = <K, V>(m: Map<K, V[]>, k: K, v: V): void => ((l) => (l ? void l.push(v) : void m.set(k, [v])))(m.get(k));
/** 적은 글에서 개정의 부호만: R1 · REV.1 · △1은 1이다 */
const revKey = (s: string): string => nameKey(s).replace(/^(?:REV(?:ISION)?\.?|R(?=\d)|[△Δ▲])/, '').replace(/^0+(?=\d)/, '');
const EMPTY = /^[-–—.\s]*$/;
/** 몇 가지까지 적고, 더 있으면 몇 가지가 더인지(827차) */
const few = (l: readonly string[], n = 8): string => l.slice(0, n).join(', ') + (l.length > n ? ` … (+${l.length - n})` : '');

export function crossCheck<F>(files: readonly CrossFile<F>[], pick: CrossPick): { found: CrossFound<F>[]; view: CrossView<F> } {
  const found: CrossFound<F>[] = [];
  const notes: CrossView<F>['notes'] = new Map();
  const note = (f: F, say: CrossNote, ...args: string[]): void => push(notes, f, { say, args });
  const put = (kind: CrossKind, say: CrossSay, args: string[], file: F | null, spot: Spot | null, more: Partial<CrossFound<F>> = {}): void => void found.push({ kind, say, args, file, spot, mine: '', other: '', n: 1, places: [], ...more });

  const sheets = files.flatMap((from, i) =>
    from.facts.sheets.map((fact, k): Sheet<F> => {
      // 테두리의 것, 그 공간의 것, 파일에 하나뿐인 것
      const t = fact.title ? from.titles.find((x) => x.handle === fact.title) : ((own) => (own.length ? (own.length === 1 || !framed(from, fact) ? own[0] : undefined) : from.titles.length === 1 ? from.titles[0] : undefined))(from.titles.filter((x) => x.spot.space === fact.space));
      const names = t?.names.filter(Boolean) ?? [];
      return { key: `${i}|${k}`, one: `${i}|${t?.handle ?? `#${k}`}`, from, fact, number: t?.number ?? '', names, rev: t?.rev ?? '', spot: t?.spot ?? null, label: [t?.number, names.at(-1)].filter(Boolean).join(' ') || [from.stem, fact.place].filter(Boolean).join(' · ') };
    }),
  );
  const sheetAt = new Map(sheets.map((s) => [`${files.indexOf(s.from)}|${s.from.facts.sheets.indexOf(s.fact)}`, s]));
  const on = (from: CrossFile<F>, list: readonly number[]): Sheet<F>[] => ((i) => list.flatMap((k) => sheetAt.get(`${i}|${k}`) ?? []))(files.indexOf(from));
  const placeOf = (from: CrossFile<F>, space: string): string => from.facts.sheets.find((s) => s.space === space)?.place ?? '';

  const at = new Map<string, Sheet<F>[]>();
  for (const s of sheets) if (s.number) push(at, sheetKey(s.number), s);
  const signs = new Set([...at.keys()].map(markSign));
  const stems = new Set([...at.keys()].map(sheetStem));
  /** 도면 번호로 볼 글인지: 있는 번호, 같은 꼴의 번호, 갈래의 글자만 다른 번호(far) */
  const refOf = (text: string): { key: string; far: boolean } | null => {
    const key = sheetKey(text);
    if (!/\d/.test(key)) return null;
    if (at.has(key) || signs.has(markSign(key))) return { key, far: false };
    const tail = key.slice(sheetStem(key).length);
    const alike = [...at.keys()].some((k) => ((t) => t.length === tail.length && markSign(t) === markSign(tail))(k.slice(sheetStem(k).length)));
    return sheetStem(key) && !stems.has(sheetStem(key)) && alike ? { key, far: true } : null;
  };

  const view: CrossView<F> = { tables: [], shapes: [], sheets: [], notes };
  marks();
  calls();
  lists();
  return { found, view };

  // --- 부호와 일람표 --------------------------------------------------------------
  function marks(): void {
    const seen = new Set<string>();
    interface Plan {
      from: CrossFile<F>;
      table: TableFact;
      view: CrossView<F>['tables'][number];
      rows: Row[];
    }
    const plans = files.flatMap((from) =>
      from.facts.tables.flatMap((table): Plan[] => {
        const roles = table.heads.map((h) => h.role);
        const own = pick.tables.get(tableKeyOf(table));
        const [strong, weak] = [roles.indexOf('mark'), roles.indexOf('no')];
        const guess = strong >= 0 ? strong : weak;
        const mark = own?.mark ?? guess;
        const count = own?.count ?? (roles.includes('total') ? roles.indexOf('total') : roles.indexOf('count'));
        if (mark < 0 || (!own && roles.includes('number'))) return [];
        const rows = table.rows.flatMap((r): Row[] => {
          const m = r[mark];
          const l = m ? marksIn(m.text) : [];
          return m && l.length ? [{ marks: l, mark: m, count: count >= 0 ? (r[count] ?? null) : null }] : [];
        });
        // 「번호」의 열은 줄의 차례일 때가 많다: 개수의 열이 있고 부호에 글자가 있어야 한다
        const named = rows.filter((r) => /\p{L}/u.test(r.marks[0]!)).length;
        if (!own && (!rows.length || (strong < 0 && (count < 0 || named * 2 < rows.length)))) return [];
        return [{ from, table, rows, view: { key: tableKeyOf(table), file: from.file, name: table.name, heads: table.heads.map((h) => h.text), mark, count, off: own?.off === true, rows: rows.length, met: 0 } }];
      }),
    );
    view.tables = plans.map((p) => p.view);
    // 같은 표를 여러 도면에 붙여 둔 것은 하나다
    const used = plans.filter((p) => {
      if (p.view.off) return false;
      const k = JSON.stringify([p.view.mark, p.view.count, p.table.heads.map((h) => h.text), p.table.rows.map((r) => r.map((c) => c?.text ?? ''))]);
      return !seen.has(k) && !!seen.add(k);
    });
    const known = new Map<string, { plan: Plan; row: Row }[]>();
    for (const plan of used) for (const row of plan.rows) for (const m of new Set(row.marks)) push(known, m, { plan, row });
    const kinds = new Set([...known.keys()].filter((k) => /\p{L}/u.test(k)).map(markSign));

    // --- 평면의 부호 -------------------------------------------------------------
    interface Seen {
      from: CrossFile<F>;
      t: TagFact;
      name: string;
      /** 견줄 이름들: 나눠 적은 것은 어느 쪽을 먼저 적은 것인지 모른다 */
      names: string[];
      met: boolean;
    }
    const all = files.flatMap((from) => from.facts.tags.map((t): Seen => ((names) => ((hit) => ({ from, t, names, name: hit ?? names[0] ?? '', met: hit !== undefined }))(names.find((n) => known.has(n))))(tagNames(t.parts))));
    // 번호와 도면을 적은 것은 참조 기호다
    const isCall = ({ parts }: TagFact): boolean => (parts.length === 2 ? EMPTY.test(parts[1]!) || !!refOf(parts[1]!) : at.has(sheetKey(parts[0]!)));
    const plain = all.filter((s) => !s.t.in && !s.t.vague && s.name && (s.met || !isCall(s.t)));
    const like = (s: Seen): boolean => s.met || s.names.some((n) => kinds.has(markSign(n)));
    /** 그 갈래의 부호를 두른 꼴들. 없으면 홑글을 센다 */
    // 일람표에 그 이름의 줄만 빠진 것도, 번호와 종류를 어느 쪽 먼저 적었든 두른 부호다: 설명에 적은 같은 글까지 세지 않는다(810차)
    const framed = new Set(plain.flatMap((s) => (s.t.shape !== 'text' && (s.met || (like(s) && !isAxis(s.t))) ? [s.name, ...s.names].map(markSign) : [])));
    const byShape = new Map<Shape, Seen[]>();
    for (const s of plain) push(byShape, s.t.shape, s);
    const isOn = (s: Seen): boolean => pick.shapes.get(s.t.shape) ?? (s.t.shape !== 'text' || !framed.has(markSign(s.name)));
    if (used.length)
      view.shapes = [...byShape].flatMap(([shape, l]): CrossView<F>['shapes'] => {
        const own = l.filter(like);
        const counted = l.filter((s) => s.met && isOn(s));
        return own.length ? [{ shape, n: own.length, on: pick.shapes.get(shape) ?? counted.length > 0, some: [...new Set(own.map((s) => s.t.parts.join('/')))].slice(0, 4) }] : [];
      });
    /** 꼴의 반 넘게 일람표에 있으면, 그 꼴 안의 다른 글자의 부호도 일람표에 있어야 한다 */
    const sure = new Set<Shape>([...byShape].flatMap(([shape, l]): Shape[] => (shape !== 'text' && 2 * l.filter((s) => s.met).length >= l.length ? [shape] : [])));

    // --- 셀 도면 -----------------------------------------------------------------
    const countable = plain.filter((s) => isOn(s) && (like(s) || (sure.has(s.t.shape) && isMark(s.name) && /\p{L}/u.test(s.name) && !isAxis(s.t))));
    const perSheet = new Map<string, number>();
    for (const s of countable) for (const x of on(s.from, s.t.on)) perSheet.set(x.key, (perSheet.get(x.key) ?? 0) + 1);
    const listed = new Set(used.flatMap((p) => on(p.from, p.table.on).map((s) => s.key)));
    const some = sheets.filter((s) => perSheet.has(s.key));
    const says = new Map(some.map((s) => [s.key, isPlanName([...s.names, s.fact.place].filter(Boolean).join(' ') || s.from.stem)]));
    const guessOn = (s: Sheet<F>): boolean => {
      const said = says.get(s.key);
      if (said !== null && said !== undefined) return said;
      // 이름이 말하지 않으면: 일람표가 놓인 장은 부호마다 입면을 그린 창호도일 수 있다. 다른 데 평면이 없을 때만 센다
      return !listed.has(s.key) || !some.some((o) => o.key !== s.key && (says.get(o.key) ?? !listed.has(o.key)));
    };
    const state = new Map(some.map((s) => [s.key, { on: pick.sheets.get(s.key)?.on ?? guessOn(s), times: pick.sheets.get(s.key)?.times ?? Math.max(1, ...s.names.map(floorsIn)) }]));
    if (used.length) view.sheets = some.map((s) => ({ key: s.key, file: s.from.file, label: s.label, n: perSheet.get(s.key)!, ...state.get(s.key)! }));

    /** 부호 하나하나를 센 도면. 여러 배치가 보이는 것은 셀 도면 가운데 첫째의 것이다 */
    const has = new Map<string, { s: Seen; sheet: Sheet<F>; times: number }[]>();
    const away = new Map<F, number>();
    for (const s of countable) {
      const sheet = on(s.from, s.t.on).find((x) => state.get(x.key)?.on);
      if (!sheet) away.set(s.from.file, (away.get(s.from.file) ?? 0) + 1);
      else push(has, s.name, { s, sheet, times: state.get(sheet.key)!.times });
    }
    if (!used.length) return;
    for (const p of used) p.view.met = p.rows.reduce((n, r) => n + r.marks.filter((m) => has.has(m)).length, 0);
    const met = new Set(used.filter((p) => p.view.met));
    // 한 표를 옆으로 나눠 놓은 것: 같은 장의 같은 머리글인 표에서 찾았으면 이 토막도 이 평면의 표다(816차)
    for (const p of used) if (!met.has(p) && [...met].some((q) => q.from === p.from && q.table.on.join() === p.table.on.join() && tableKeyOf(q.table) === tableKeyOf(p.table))) met.add(p);
    for (const p of used) if (!met.has(p)) note(p.from.file, 'unmet', p.table.name || p.table.heads.map((h) => h.text).join(' · '), String(p.rows.length));

    const tagSpots = (l: readonly { s: Seen }[]): { from: CrossFile<F>; space: string; tags: TagFact[] }[] => {
      const by = new Map<string, { from: CrossFile<F>; space: string; tags: TagFact[] }>();
      for (const { s } of l) ((k) => ((g) => (g ? void g.tags.push(s.t) : void by.set(k, { from: s.from, space: s.t.space, tags: [s.t] })))(by.get(k)))(`${files.indexOf(s.from)}|${s.t.space}`);
      return [...by.values()];
    };
    const splits = (l: readonly { sheet: Sheet<F>; times: number }[]): string => {
      const by = new Map<string, { label: string; n: number; times: number }>();
      for (const { sheet, times } of l) ((g) => (g ? g.n++ : by.set(sheet.key, { label: sheet.number || sheet.label, n: 1, times })))(by.get(sheet.key));
      return [...by.values()].map((g) => `${g.label} ${g.n}${g.times > 1 ? `×${g.times}` : ''}`).join(', ');
    };
    for (const [m, rows] of known) {
      const live = rows.filter((r) => met.has(r.plan));
      if (!live.length) continue;
      const got = has.get(m) ?? [];
      const n = got.reduce((k, g) => k + g.times, 0);
      const { plan, row } = live[0]!;
      const place = placeOf(plan.from, plan.table.space);
      const cell = row.count ?? row.mark;
      const spot = (c: CellFact): Spot => ({ space: plan.table.space, place, handles: c.at ? [c.at.split(':')[0]!] : [], boxes: [c.box] });
      const places = tagSpots(got).map(({ from, space, tags }): CrossPlace<F> => ({ file: from.file, label: `${on(from, tags[0]!.on)[0]?.number || from.stem} ${tags.length}`, spot: spotOf(space, placeOf(from, space), tags) }));
      const shown = label(row, m);
      if (live.some((r) => r.plan.view.count < 0)) {
        if (!n) put('tag', 'absent', [shown], plan.from.file, spot(row.mark), { mine: '', other: shown });
        continue;
      }
      const counts = live.map((r) => (r.row.count ? countIn(r.row.count.text) : null));
      // 한 칸의 개수를 여러 부호가 나눠 쓰면 어느 것의 몫인지 모른다
      const shared = live.some((r) => r.row.marks.length > 1 || r.row.count?.wide);
      if (shared && live.length === 1) {
        const mates = [...new Set(plan.rows.filter((r) => r === row || (r.count?.wide && row.count?.wide && r.count.box.minY === row.count.box.minY && r.count.box.minX === row.count.box.minX)).flatMap((r) => r.marks))];
        if (mates[0] !== m) continue;
        const sum = mates.reduce((k, x) => k + (has.get(x) ?? []).reduce((q, g) => q + g.times, 0), 0);
        const want = counts[0]?.n;
        const name = row.marks.length > 1 ? row.mark.text.replace(/\n/g, ' ') : mates.join(', ');
        // 「D1 ~ D3, 각 2개」인지 「모두 2개」인지는 글이 말하지 않는다: 어느 쪽으로도 맞지 않을 때만
        if (want === undefined) put('vague', 'uncount', [name, row.count?.text ?? '', String(sum)], plan.from.file, spot(cell), { mine: row.count?.text ?? '', other: String(sum), places });
        else if (sum !== want && mates.some((x) => (has.get(x) ?? []).reduce((q, g) => q + g.times, 0) !== want)) put('tag', 'count', [name, String(want), String(sum), splits(mates.flatMap((x) => has.get(x) ?? []))], plan.from.file, spot(cell), { mine: String(want), other: String(sum), n: sum, places: tagSpots(mates.flatMap((x) => has.get(x) ?? [])).map(({ from, space, tags }) => ({ file: from.file, label: `${on(from, tags[0]!.on)[0]?.number || from.stem} ${tags.length}`, spot: spotOf(space, placeOf(from, space), tags) })) });
        continue;
      }
      if (counts.some((c) => !c)) {
        const k = counts.findIndex((c) => !c);
        const bad = live[k]!;
        put('vague', 'uncount', [shown, bad.row.count?.text ?? '', String(n)], bad.plan.from.file, { ...spot(bad.row.count ?? bad.row.mark), space: bad.plan.table.space, place: placeOf(bad.plan.from, bad.plan.table.space) }, { mine: bad.row.count?.text ?? '', other: String(n), places });
        continue;
      }
      const want = counts.reduce((k, c) => k + c!.n, 0);
      if (want === n) continue;
      const fixed = live.length === 1 && row.count?.at && counts[0]!.span ? { at: `${row.count.at}#${counts[0]!.span.join('-')}`, value: String(n) } : undefined;
      put('tag', n ? 'count' : 'gone', n ? [shown, String(want), String(n), splits(got)] : [shown, String(want)], plan.from.file, spot(cell), { mine: String(want), other: String(n), n, places, ...(fixed ? { put: fixed } : {}) });
    }
    if (met.size)
      for (const [name, l] of has) {
        if (known.has(name)) continue;
        for (const { from, space, tags } of tagSpots(l)) put('tag', 'extra', [tags[0]!.parts.join('/'), String(tags.length)], from.file, spotOf(space, placeOf(from, space), tags), { mine: tags[0]!.parts.join('/'), other: '', n: tags.length });
      }
    // --- 세지 않은 것 --------------------------------------------------------------
    for (const from of files) {
      const own = all.filter((s) => s.from === from);
      const bare = own.filter((s) => s.met && !s.t.in && !isOn(s) && on(from, s.t.on).some((x) => state.get(x.key)?.on ?? isPlanName([...x.names, x.fact.place].join(' ')) !== false));
      if (bare.length) note(from.file, 'bare', String(bare.length), few([...new Set(bare.map((s) => s.t.parts.join('/')))], 5));
      const kin = own.filter((s) => !s.t.in && !s.t.vague && s.t.shape !== 'text' && !like(s) && !sure.has(s.t.shape) && s.names.length > 0 && isMark(s.name) && /\p{L}/u.test(s.name) && !isCall(s.t) && !isAxis(s.t) && on(from, s.t.on).some((x) => (state.get(x.key)?.on ?? isPlanName([...x.names, x.fact.place].join(' '))) !== false));
      if (kin.length) note(from.file, 'kin', String(kin.length), few([...new Map(kin.map((s) => [s.name, s.t.parts.join('/')])).values()]));
      if (away.get(from.file)) note(from.file, 'off', String(away.get(from.file)));
      const legend = own.filter((s) => s.t.in === 'legend' && s.met).length;
      if (legend) note(from.file, 'legend', String(legend));
      const twins = own.reduce((n, s) => n + (s.met && !s.t.in ? s.t.twins : 0), 0);
      if (twins) note(from.file, 'twins', String(twins));
      for (const s of own) if (s.t.vague && !s.t.in && s.t.shape !== 'text' && (byShape.get(s.t.shape) ?? []).some((o) => o.met) && on(from, s.t.on).some((x) => (state.get(x.key)?.on ?? isPlanName([...x.names, x.fact.place].join(' '))) !== false)) put('vague', 'over', [s.t.parts.join(' · ')], from.file, spotOf(s.t.space, placeOf(from, s.t.space), [s.t]), { mine: s.t.parts.join(' · ') });
    }
  }

  // --- 참조 기호 -----------------------------------------------------------------
  function calls(): void {
    if (!at.size) return;
    interface Call {
      from: CrossFile<F>;
      space: string;
      sheets: Sheet<F>[];
      no: string;
      /** 가리키는 도면. 빈 글이면 제 도면 */
      key: string;
      far: boolean;
      said: string;
      t: { tops: string[]; box: Spot['boxes'][number] };
      tag?: TagFact;
      /** 상세 제목의 아래 칸: 어디서 가리키는지를 적은 것이라 가리키는 기호가 아니다 */
      back?: true;
    }
    const list: Call[] = [];
    const noKey = (s: string): string => s.normalize('NFKC').toUpperCase().replace(/[\s'’′.]/g, '');
    for (const from of files) {
      const { tags, notes: written, heads } = from.facts;
      const titled = new Set(heads.flatMap((h) => h.tops.map((x) => `${h.space}|${x}|${noKey(h.no)}`)));
      for (const t of tags) {
        if (t.in || t.vague || t.shape === 'text') continue;
        const base = { from, space: t.space, sheets: on(from, t.on), t, tag: t, said: t.parts.join('/') };
        if (t.parts.length === 1) for (const c of callsIn(t.parts[0]!)) ((r) => r && list.push({ ...base, no: noKey(c.no), ...r }))(refOf(c.sheet));
        if (t.parts.length !== 2) continue;
        const [a, b] = t.parts as [string, string];
        if (!/^[A-Z0-9]{1,3}['’′]?$/i.test(a.normalize('NFKC').trim()) || t.tops.some((x) => titled.has(`${t.space}|${x}|${noKey(a)}`))) continue;
        if (EMPTY.test(b)) list.push({ ...base, no: noKey(a), key: '', far: false });
        else ((r) => r && list.push({ ...base, no: noKey(a), ...r }))(refOf(b));
      }
      for (const w of written) for (const c of callsIn(w.text)) ((r) => r && list.push({ from, space: w.space, sheets: on(from, w.on), t: { tops: [w.top], box: w.box }, said: c.no ? `${c.no}/${c.sheet}` : c.sheet, no: noKey(c.no), ...r }))(refOf(c.sheet));
      // 제목 아래 칸에 적은, 이 상세를 가리키는 도면
      for (const h of heads) if (h.back && !EMPTY.test(h.back)) ((r) => r && list.push({ from, space: h.space, sheets: on(from, h.on), t: h, said: `${h.no}/${h.back}`, no: '', back: true, ...r }))(refOf(h.back));
    }
    /** 도면마다의 상세들 */
    const headsOf = new Map<Sheet<F>, { from: CrossFile<F>; h: HeadFact }[]>();
    for (const from of files) for (const h of from.facts.heads) for (const s of on(from, h.on)) push(headsOf, s, { from, h });
    const [met, wholes] = [new Set<HeadFact>(), new Set<Sheet<F>>()];
    const [far, blind] = [new Map<F, Call[]>(), new Map<string, Call[]>()];
    const bad = new Map<string, { say: 'nosheet' | 'nodetail'; args: string[]; calls: Call[] }>();
    const miss = (c: Call, say: 'nosheet' | 'nodetail', args: string[]): void => ((k) => ((g) => (g ? void g.calls.push(c) : void bad.set(k, { say, args, calls: [c] })))(bad.get(k)))([files.indexOf(c.from), c.space, say, c.said].join('|'));
    for (const c of list) {
      const to = c.key ? (at.get(c.key) ?? []) : c.sheets;
      if (c.far) push(far, c.from.file, c);
      else if (!to.length) miss(c, 'nosheet', [c.said, c.said.split('/').at(-1)!]);
      else if (c.back) continue;
      // 제 번호를 적은 것은 표제란의 칸이다
      else if (!c.no) for (const s of to) !c.sheets.some((x) => x.one === s.one) && wholes.add(s);
      else {
        const heads = to.flatMap((s) => headsOf.get(s) ?? []);
        const hit = heads.filter(({ h }) => noKey(h.no) === c.no);
        for (const { h } of hit) met.add(h);
        const label = to.map((s) => s.number).find(Boolean) ?? '';
        if (!heads.length) {
          // 제 도면의 상세를 가리키는데 제목이 없는 것은 견줄 데가 없다
          if (label) push(blind, label, c);
        } else if (!hit.length) miss(c, 'nodetail', [c.said, label, c.no, [...new Set(heads.map(({ h }) => h.no))].slice(0, 12).join(', ')]);
      }
    }
    for (const { say, args, calls: l } of bad.values()) put('call', say, args, l[0]!.from.file, spotOf(l[0]!.space, placeOf(l[0]!.from, l[0]!.space), l.map((c) => c.t)), { mine: args[0]!, other: args[1]!, n: l.length });
    for (const [f, l] of far) note(f, 'far', String(l.length), few([...new Set(l.map((c) => c.said.split('/').at(-1)!))]));
    for (const [label, l] of blind) note(l[0]!.from.file, 'blind', label, String(l.length));

    // --- 한 도면에 번호가 같은 상세 ----------------------------------------------------
    for (const [s, l] of headsOf) {
      const by = new Map<string, HeadFact[]>();
      for (const { h } of l) if (h.tops.length > 1) push(by, noKey(h.no), h);
      for (const [no, own] of by) if (own.length > 1 && own.every((h) => h.space === own[0]!.space)) put('call', 'double', [no, String(own.length)], s.from.file, spotOf(own[0]!.space, placeOf(s.from, own[0]!.space), own), { mine: no, other: String(own.length), n: own.length });
    }

    // --- 단면 기호의 짝 -------------------------------------------------------------
    const ends = list.filter((c) => c.tag?.tails.length);
    const paired = new Set<Call>();
    for (const c of ends) {
      if (paired.has(c)) continue;
      const mate = ends
        .flatMap((o) => {
          if (o === c || o.from !== c.from || o.space !== c.space || paired.has(o)) return [];
          const [dx, dy] = [o.tag!.c.x - c.tag!.c.x, o.tag!.c.y - c.tag!.c.y];
          const d = Math.hypot(dx, dy);
          const to = Math.atan2(dy, dx);
          /** 서로를 향한 선의 길이들 */
          const aimed = (t: TagFact, a: number): number[] => t.tails.flatMap((x) => (Math.cos(x.a - a) > 0.9998 ? [x.long * t.r] : []));
          const [mine, theirs] = [aimed(c.tag!, to), aimed(o.tag!, to + Math.PI)];
          // 끝에서 끝까지 그은 선이거나, 양 끝에만 그은 비슷한 길이의 두 토막이다
          const gap = d - c.tag!.r - o.tag!.r;
          /** 토막의 다른 끝이 다른 꼴에 닿았으면 그 꼴의 지시선이다 */
          const loose = (t: TagFact, a: number, l: number): boolean => ((p) => !c.from.facts.tags.some((x) => x !== t && x.space === t.space && x.shape !== 'text' && Math.hypot(x.c.x - p.x, x.c.y - p.y) < 1.3 * x.r))({ x: t.c.x + (t.r + l) * Math.cos(a), y: t.c.y + (t.r + l) * Math.sin(a) });
          const cut = mine.some((l) => Math.abs(l - gap) < 0.5 * c.tag!.r) || mine.some((l) => l < 0.45 * gap && theirs.some((m) => m < 0.45 * gap && m < 3 * l && l < 3 * m && loose(c.tag!, to, l) && loose(o.tag!, to + Math.PI, m)));
          return d > 0 && theirs.length && cut ? [{ o, d }] : [];
        })
        .sort((x, y) => x.d - y.d)[0]?.o;
      if (!mate) continue;
      paired.add(c).add(mate);
      if (c.no === mate.no && c.key === mate.key) continue;
      put('call', 'pair', [c.said, mate.said], c.from.file, spotOf(c.space, placeOf(c.from, c.space), [c.t, mate.t]), { mine: c.said, other: mate.said, n: 2 });
    }

    // --- 아무도 가리키지 않는 상세 ------------------------------------------------------
    if (!met.size) return;
    for (const [s, l] of headsOf) {
      if (!s.number || wholes.has(s)) continue;
      const details = hasDetails(s.names.join(' '));
      for (const { h } of l) if (!met.has(h) && (details || hasDetails(h.title)) && isPlanName(h.title) !== true && on(s.from, h.on)[0] === s) put('lone', 'lone', [h.no, h.title], s.from.file, spotOf(h.space, placeOf(s.from, h.space), [h]), { mine: h.no, other: '' });
    }
  }

  // --- 도면 목록 -----------------------------------------------------------------
  function lists(): void {
    interface Line {
      from: CrossFile<F>;
      table: TableFact;
      key: string;
      number: CellFact;
      name: CellFact | null;
      rev: CellFact | null;
    }
    const lines: Line[] = [];
    const seen = new Set<string>();
    for (const from of files)
      for (const table of from.facts.tables) {
        const roles = table.heads.map((h) => h.role);
        const [n, name, rev] = [roles.indexOf('number'), roles.indexOf('name'), roles.indexOf('rev')];
        if (n < 0 || name < 0) continue;
        const own = table.rows.flatMap((r): Line[] => ((c) => (c && /\d/.test(c.text) && c.text.length < 40 ? [{ from, table, key: sheetKey(c.text), number: c, name: r[name] ?? null, rev: rev >= 0 ? (r[rev] ?? null) : null }] : []))(r[n]));
        // 줄이 하나면 표제란의 칸이다
        if (own.length < 2) continue;
        const k = JSON.stringify(own.map((l) => [l.key, l.name?.text, l.rev?.text]));
        if (!seen.has(k)) (seen.add(k), lines.push(...own));
      }
    if (!lines.length || !at.size) return;
    const spot = (l: Line, c: CellFact): Spot => ({ space: l.table.space, place: placeOf(l.from, l.table.space), handles: c.at ? [c.at.split(':')[0]!] : [], boxes: [c.box] });
    const by = new Map<string, Line[]>();
    for (const l of lines) push(by, l.key, l);
    const others = new Map<string, Line[]>();
    for (const [key, own] of by) {
      const l = own[0]!;
      const number = l.number.text.trim();
      if (own.length > 1) put('index', 'twice', [number, String(own.length)], l.from.file, { ...spot(l, l.number), boxes: own.filter((x) => x.from === l.from && x.table.space === l.table.space).map((x) => x.number.box) }, { mine: number, other: String(own.length), n: own.length });
      const to = at.get(key);
      if (!to) {
        // 갈래가 통째로 없으면 한 줄로 말한다
        if (stems.has(sheetStem(key))) put('index', 'missing', [number, l.name?.text.replace(/\n/g, ' ') ?? ''], l.from.file, spot(l, l.number), { mine: number, other: '' });
        else push(others, sheetStem(key), l);
        continue;
      }
      const s = to[0]!;
      const places = s.spot ? [{ file: s.from.file, label: s.number, spot: s.spot }] : [];
      const text = l.name?.text.replace(/\n/g, ' ').trim() ?? '';
      if (text && s.names.length && !to.some((x) => x.names.some((v) => nameKey(v) === nameKey(text)))) put('index', 'name', [number, text, s.names[0]!], l.from.file, spot(l, l.name!), { mine: text, other: s.names[0]!, places, ...(l.name!.at ? { put: { at: l.name!.at, value: s.names[0]!.replace(/\n/g, ' ') } } : {}) });
      const [a, b] = [l.rev?.text.trim() ?? '', s.rev.trim()];
      if (a && b && !EMPTY.test(a) && !EMPTY.test(b) && !to.some((x) => revKey(x.rev) === revKey(a))) put('index', 'rev', [number, a, b], l.from.file, spot(l, l.rev!), { mine: a, other: b, places, ...(l.rev!.at ? { put: { at: l.rev!.at, value: b } } : {}) });
    }
    for (const [stem, l] of others) put('index', 'others', [stem || l[0]!.number.text, String(l.length), l.map((x) => x.number.text.trim()).slice(0, 12).join(', ')], l[0]!.from.file, { ...spot(l[0]!, l[0]!.number), boxes: l.filter((x) => x.from === l[0]!.from && x.table.space === l[0]!.table.space).map((x) => x.number.box) }, { mine: String(l.length), other: '', n: l.length });
    // 목록이 놓인 장은 제 번호를 적지 않는 일이 많다
    const told = new Set(lines.flatMap((l) => on(l.from, l.table.on).map((s) => s.one)));
    for (const [key, own] of at) if (!by.has(key)) for (const s of own) if (!told.has(s.one) && !!told.add(s.one)) put('index', 'unlisted', [s.number, s.names[0] ?? ''], s.from.file, s.spot, { mine: s.number, other: '' });
  }

  function label(row: Row, m: string): string {
    return row.marks.length === 1 ? row.mark.text.replace(/\n/g, ' ').trim() : m;
  }
}
/** 모형에 테두리가 여럿이면 그 밖의 것은 어느 표제란의 것도 아니다 */
const framed = <F>(from: CrossFile<F>, fact: SheetFact): boolean => from.facts.sheets.some((s) => s.space === fact.space && s.title);
/** 축선의 이름표: 꼴에서 아주 긴 선이 뻗었다 */
const isAxis = (t: TagFact): boolean => t.tails.some((x) => x.long >= 12);
/** 머리글이 같은 표는 고른 열을 함께 쓴다 */
export const tableKeyOf = (t: TableFact): string => t.heads.map((h) => markKey(h.text)).join('|');
