/**
 * 여러 도면 점검 창의 「부호와 일람표」(809차): 짐작한 것(어느 표의 어느 열이 부호와 개수인지, 어느 꼴이 부호인지, 어느 도면이 평면이고 몇 번 세는지)을 보이고 고치게 한다. 셈은 crosscheck.ts.
 * 바꾸면 도면을 다시 읽지 않고 다시 견준다
 */
import type { Shape } from '../edit/check/crossread';
import { type CheckSet, pathOf } from './checkset';
import { uiFill, uiText } from './i18n-text';
import { h } from './ui/dom';

export const CROSS_STYLE = `
.ck-cross h3{margin:8px 0 2px;font-size:12.5px;font-weight:600}
.ck-cross ul{margin:0;padding:0;list-style:none;max-height:min(230px,32vh);overflow-y:auto}
.ck-cross li{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;padding:3px 0;border-top:1px solid var(--border)}
.ck-cross li>.bt-check{flex:1 1 220px;min-width:0}
.ck-cross li>.bt-check span{overflow-wrap:anywhere}
.ck-cross li>.bt-cell{flex:0 1 130px}
.ck-cross li>.bt-cell :is(select,input){width:100%;color:var(--text);font-size:12.5px}
`;
const SHAPES: Partial<Record<Shape, string>> = { round: '동그라미 안의 글', oval: '타원 안의 글', poly3: '세모 안의 글', poly4: '네모 안의 글', poly5: '오각형 안의 글', poly6: '육각형 안의 글', poly8: '팔각형 안의 글', text: '테두리 없이 적은 글' };
const shapeText = (s: Shape): string => (SHAPES[s] ? uiText(SHAPES[s]) : uiFill('{0}각형 안의 글', s.slice(4)));

/** say = 받지 않은 값을 창에 말한다 */
export function crossBox(set: CheckSet, again: () => void, say: (text: string) => void): { el: HTMLElement; paint: (busy: boolean) => void } {
  const parts = h('div', {});
  const el = h('details', { class: 'ck-what ck-cross', hidden: true }, h('summary', {}, '부호와 일람표를 비교하는 법'), h('p', { class: 'bt-hint' }, '일람표에 적힌 부호를 평면에서 세어 개수와 비교합니다. 짐작한 열 · 테두리 · 도면이 다르면 고치십시오.'), parts);
  const check = (label: string, on: boolean, take: (on: boolean) => void): HTMLElement => {
    const box = h('input', { type: 'checkbox' }) as HTMLInputElement;
    box.checked = on;
    box.addEventListener('change', () => (take(box.checked), again()));
    return h('label', { class: 'bt-check' }, box, h('span', { translate: 'no' }, label));
  };
  const column = (label: string, name: string, heads: readonly string[], value: number, take: (v: number) => void): HTMLElement => {
    const box = h('select', { 'aria-label': `${name}: ${uiText(label)}`, translate: 'no' }, h('option', { value: '-1' }, uiText('없음')), ...heads.map((t, i) => h('option', { value: String(i) }, t || String(i + 1)))) as HTMLSelectElement;
    box.value = String(value);
    box.addEventListener('change', () => (take(box.selectedIndex - 1), again()));
    return h('label', { class: 'bt-cell' }, h('span', {}, label), box);
  };
  let mark = '';
  return {
    el,
    paint(busy) {
      const { cross, pick } = set;
      el.hidden = !cross.tables.length;
      const now = JSON.stringify([busy, document.documentElement.lang, cross.tables, cross.shapes, cross.sheets], (k, v: unknown) => (k === 'file' ? undefined : v));
      if (now === mark) return;
      mark = now;
      const at = document.activeElement;
      // 다시 그려도 만지던 칸에 초점이 남는다
      const nth = at && parts.contains(at) ? [...parts.querySelectorAll('input,select')].indexOf(at) : -1;
      const tables = cross.tables.map((t) => {
        const name = t.name || uiText('제목 없는 표');
        const change = (to: { mark?: number; count?: number; off?: boolean }): void => void pick.tables.set(t.key, { mark: t.mark, count: t.count, ...pick.tables.get(t.key), ...to });
        return h('li', {}, check(`${name} · ${pathOf(t.file)} · ${uiFill('부호 {0}개 가운데 평면에서 찾은 것 {1}개', String(t.rows), String(t.met))}`, !t.off, (on) => change({ off: !on })), column('부호 열', name, t.heads, t.mark, (v) => change({ mark: v })), column('개수 열', name, t.heads, t.count, (v) => change({ count: v })));
      });
      const shapes = cross.shapes.map((s) => h('li', {}, check(`${shapeText(s.shape)} · ${uiFill('{0}개', String(s.n))} (${s.some.join(', ')})`, s.on, (on) => void pick.shapes.set(s.shape, on))));
      const sheets = cross.sheets.map((s) => {
        const times = h('input', { type: 'text', inputmode: 'numeric', value: String(s.times), 'aria-label': `${s.label}: ${uiText('같은 층의 수')}`, translate: 'no' }) as HTMLInputElement;
        const change = (to: { on?: boolean; times?: number }): void => void pick.sheets.set(s.key, { ...pick.sheets.get(s.key), ...to });
        times.addEventListener('change', () => {
          const v = /^\s*0*([1-9]\d?)\s*$/.exec(times.value.normalize('NFKC'))?.[1];
          say(v ? '' : '1부터 99까지의 수를 적으십시오. 앞의 값으로 두었습니다.');
          if (v) (change({ times: Number(v) }), again());
          else times.value = String(s.times);
        });
        return h('li', {}, check(`${s.label} · ${uiFill('부호 {0}개', String(s.n))}`, s.on, (on) => change({ on })), h('label', { class: 'bt-cell' }, h('span', {}, '같은 층의 수'), times));
      });
      parts.replaceChildren(h('h3', {}, '일람표'), h('ul', {}, ...tables), ...(shapes.length ? [h('h3', {}, '부호의 테두리'), h('ul', {}, ...shapes)] : []), ...(sheets.length ? [h('h3', {}, '부호를 셀 도면'), h('ul', {}, ...sheets)] : []));
      const boxes = [...parts.querySelectorAll<HTMLInputElement>('input,select')];
      for (const b of boxes) b.disabled = busy;
      if (nth >= 0) boxes[Math.min(nth, boxes.length - 1)]?.focus({ preventScroll: true });
    },
  };
}
