// @vitest-environment jsdom
/** 829차: 속성 번호 매기기의 창(ATTNUMBER) — 어느 속성인지 고르고, 겹친 번호를 말하고, 새 번호를 미리 보이고, 적는다 */
import { afterEach, expect, it, vi } from 'vitest';
import { attNumber } from '../../src/app/attseq';
import { type InsertEntity, MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { PlanDoc, ctx, planApp } from '../plansheet';

afterEach(() => document.body.replaceChildren());

it('속성을 고르면 겹친 것을 말하고 새 번호를 보이고, 누르면 적는다', async () => {
  const d = new PlanDoc();
  const mark = d.block('카메라', () => void d.rect([-100, -100, 100, 100]));
  const at = (tag: string, text: string): object => ({ type: 'ATTRIB', tag, text, insert: { x: 0, y: 0, z: 0 }, height: 100, attFlags: 0, ...entityDefaults(), handle: 'A1', owner: '0', rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0 });
  const list = [['C-02', 3000], ['C-02', 0], ['C-02', 1500]].map(([no, x]) => mark({ insert: { x: x as number, y: 0, z: 0 }, attribs: [at('이름', '돔'), at('NO', no as string)] as never }));
  const bare = mark();
  const { st, app } = planApp(d);
  const said: string[] = [];
  const run = (hs: string[]): Promise<void> => attNumber(app, { ...ctx(), print: (t: string) => void said.push(t.replace(/[\u2068\u2069]/g, '')), getSelection: async () => hs } as never);
  await run([bare]);
  const done = run([...list, bare]);
  await vi.waitFor(() => expect(document.querySelector('.dialog')).not.toBeNull());
  const field = (name: string): HTMLInputElement => [...document.querySelectorAll('label')].find((l) => l.textContent!.startsWith(name))!.querySelector('input,select')!;
  const rows = (): string[] => [...document.querySelectorAll('.mgr-list tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent).join(' > '));
  const put = (name: string, v: string, ev = 'change'): void => ((x) => ((x.value = v), void x.dispatchEvent(new Event(ev))))(field(name));
  expect([[...field('번호를 매길 속성').querySelectorAll('option')].map((o) => o.textContent), rows(), document.body.textContent!.includes('도면에 겹친 번호 1가지: C-02 (3)')]).toEqual([['NO: C-02', '이름'], ['C-02 > C-02', 'C-02 > C-03', 'C-02 > C-04'], true]);
  put('무엇에', 'rest');
  expect([field('첫 번호').value, rows()]).toEqual(['C-03', ['C-02 > C-03', 'C-02 > C-04']]);
  put('차례', 'rows');
  put('첫 번호', '번호', 'input');
  expect(rows()).toEqual([]);
  put('첫 번호', 'C-10', 'input');
  [...document.querySelectorAll<HTMLButtonElement>('.dialog button')].find((b) => b.textContent === '번호 매기기')!.click();
  await done;
  const nos = st.doc.blocks.get(MODEL_SPACE)!.entities.flatMap((e) => (e.type === 'INSERT' ? [(e as InsertEntity).attribs[1]?.text ?? '-'] : []));
  // 왼쪽의 것이 번호를 지킨다
  expect([nos, said]).toEqual([['C-11', 'C-02', 'C-10', '-'], ['속성이 있는 블록을 고르지 않았습니다.', '블록 2개의 속성에 번호를 매겼습니다: C-10 ~ C-11']]);
  st.session.undo();
  expect(st.doc.blocks.get(MODEL_SPACE)!.entities.map((e) => (e as InsertEntity).attribs[1]?.text)).toEqual(['C-02', 'C-02', 'C-02', undefined]);
});
