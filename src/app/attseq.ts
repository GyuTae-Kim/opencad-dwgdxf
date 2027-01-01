/**
 * 속성 번호 매기기(ATTNUMBER — 829차)의 차례: 고른 블록의 속성 가운데 번호를 사람이 고르면, 도면에 없는 번호를 차례로 미리 보이고 적는다. 셈은 edit/blkcmds/attseq.ts
 * TCOUNT(Express Tools)는 문자에만 번호를 매긴다. AutoCAD에 블록의 속성에 매기는 명령이 없어 모두 정한 것이다
 */
import type { InsertEntity } from '../core/model';
import { type Order, type What, inOrder, numberOps, planNumbers, tagsIn } from '../edit/blkcmds/attseq';
import { entityBounds } from '../edit/geom/query';
import type { App, CommandContext } from './app';
import { ft } from './filetext';
import { uiFill, uiText } from './i18n-text';
import { unlockedOnly } from './layers';
import { fail, resultDialog, row } from './mgr-ui';
import { h } from './ui/dom';

/** 미리 보이는 줄의 수 */
const ROWS = 200;
const own = (text: string, cls = ''): HTMLElement => h('p', { translate: 'no', ...(cls ? { class: cls } : {}) }, text);

export async function attNumber(app: App, ctx: CommandContext): Promise<void> {
  const st = app.active;
  if (!st) return;
  const hs = await ctx.getSelection('번호를 매길 블록 선택:');
  if (app.active !== st || ctx.signal?.aborted || !hs.length) return;
  const list = unlockedOnly(app, hs).flatMap((x): InsertEntity[] => ((e) => (e?.type === 'INSERT' && e.attribs.length ? [e] : []))(st.doc.entityIndex.get(x)));
  const tags = tagsIn(list);
  if (!tags.length) return ctx.print('속성이 있는 블록을 고르지 않았습니다.', 'err');
  const tag = h('select', {}, ...tags.map((t) => h('option', { value: t.tag, translate: 'no' }, `${t.tag}${t.like.length ? `: ${t.like.join(', ')}` : ''}`))) as HTMLSelectElement;
  const pick = (all: readonly (readonly [string, string])[]): HTMLSelectElement => h('select', {}, ...all.map(([v, t]) => h('option', { value: v }, t))) as HTMLSelectElement;
  const what = pick([['all', '고른 것 모두'], ['rest', '번호가 없거나 겹친 것만']]);
  const order = pick([['pick', '고른 차례'], ['rows', '위의 줄부터, 왼쪽에서 오른쪽으로'], ['cols', '왼쪽의 열부터, 위에서 아래로']]);
  const first = h('input', { type: 'text', inputmode: 'text', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' }) as HTMLInputElement;
  const said = h('div', {});
  const body = h('tbody', { translate: 'no' });
  /** 사람이 친 첫 번호. 속성이나 갈래를 바꾸면 다시 셈한다 */
  let typed = false;
  const boxes = new Map(list.map((e) => [e, entityBounds(e, st.doc) ?? { minX: e.insert.x, minY: e.insert.y, maxX: e.insert.x, maxY: e.insert.y }]));
  const plan = (): ReturnType<typeof planNumbers> => planNumbers(st.doc, inOrder(list, (e) => ((b) => ({ x0: b.minX, y0: b.minY, x1: b.maxX, y1: b.maxY }))(boxes.get(e)!), order.value as Order), tag.value, what.value as What, typed ? first.value.trim() : null);
  const show = (): void => {
    const p = plan();
    if (p && !typed) first.value = p.first;
    const lost = list.length - tags.find((t) => t.tag === tag.value)!.of;
    said.replaceChildren(
      ...(p?.twins.length ? [own(uiFill('도면에 겹친 번호 {0}가지: {1}', String(p.twins.length), p.twins.slice(0, 12).map((t) => `${t.text} (${t.on.length})`).join(', ') + (p.twins.length > 12 ? ' …' : '')), 'mgr-err')] : []),
      ...(lost ? [own(uiFill('그 속성이 없는 블록 {0}개는 그대로 둡니다.', String(lost)))] : []),
      own(p ? uiFill('블록 {0}개에 번호를 매깁니다.', String(p.rows.length)) + (p.rows.length > ROWS ? ` ${uiFill('앞의 {0}개만 보입니다.', String(ROWS))}` : '') : uiText('첫 번호에 수를 넣으십시오(예: S-12).')),
    );
    body.replaceChildren(...(p?.rows ?? []).slice(0, ROWS).map((r) => h('tr', {}, h('td', {}, r.from || '\u2013'), h('td', {}, r.to || '?'))));
  };
  first.addEventListener('input', () => ((typed = true), show()));
  for (const s of [tag, what, order]) s.addEventListener('change', () => ((typed &&= s === order), show()));
  show();
  const got = await resultDialog('속성 번호 매기기', h('div', { class: 'mgr-dlg' }, row('번호를 매길 속성', tag), row('무엇에', what), row('차례', order), row('첫 번호', first), h('p', { class: 'mgr-note' }, '마지막 수를 하나씩 늘리고, 앞뒤의 글자와 자릿수를 지킵니다. 도면에 이미 있는 번호는 건너뜁니다.'), said, h('div', { class: 'mgr-list' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, '지금 값'), h('th', { scope: 'col' }, '새 번호'))), body))), {
    ok: '번호 매기기',
    width: 460,
    submit: () => {
      const p = plan();
      return p?.first ? { p, tag: tag.value } : fail('첫 번호에 수를 넣으십시오(예: S-12).');
    },
  });
  if (!got || app.active !== st || ctx.signal?.aborted) return;
  const { p } = got;
  const ops = numberOps(p.rows, got.tag, (x) => st.session.ownerOf(x));
  if (ops.length) st.session.commit({ label: 'ATTNUMBER', ops, group: ctx.group });
  ctx.print(ops.length ? `블록 ${ops.length}개의 속성에 번호를 매겼습니다: ${ft(p.rows[0]!.to)} ~ ${ft(p.rows.at(-1)!.to)}` : '바꿀 번호가 없습니다.');
}
