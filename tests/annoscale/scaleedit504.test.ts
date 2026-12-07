/**
 * 504차: 도면 축척 편집(SCALELISTEDIT)의 「축척 편집」 상자가 용지·도면 단위 칸을 소수 넷째 자리로 반올림한 글로 채워,
 * 칸에 손대지 않고 확인해도(이름만 바꿔도) 축척 비가 바뀌던 것 — 기본 영국식 1/128" = 1'-0"은 용지 단위 0.0078125가
 * 0.0078이 되어 1:1536이 1:1538.46으로. 칸에는 값 그대로(다시 읽으면 같은 수)를 채운다. 축척 비 글(표시만)은 그대로 둔다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { scaleListDialog } from '../../src/app/annoscale-ui';
import { createNewDocument } from '../../src/core/newdoc';
import { defaultScales, readScaleList } from '../../src/edit/annoscale';
import { makeHarness } from '../cmds2/harness';

const { JSDOM } = createRequire(import.meta.url)('jsdom');

type Field = { key: string; type: string; value: string | number };
type FormOpt = { validate?: (v: Record<string, string | number | boolean>) => string | null };
const forms: { title: string; fields: Field[] }[] = [];
/** 상자에서 사용자가 친 글(열쇠 = 칸). 없는 칸은 채워진 글 그대로 확인 */
let typed: Record<string, string> = {};
vi.mock('../../src/app/ui/dom', async (orig) => {
  const real = await orig<typeof import('../../src/app/ui/dom')>();
  return {
    ...real,
    // ui/dom.ts form과 같은 꼴: 칸 글은 String(value), 숫자 칸은 parseDecimal로 다시 읽는다
    form: vi.fn(async (title: string, fields: Field[], opt: FormOpt = {}) => {
      forms.push({ title, fields });
      const out: Record<string, string | number> = {};
      for (const f of fields) {
        const text = typed[f.key] ?? String(f.value);
        out[f.key] = f.type === 'number' ? real.parseDecimal(text) : text;
      }
      return opt.validate?.(out) ? null : out;
    }),
  };
});
const bodies: HTMLElement[] = [];
let answer: ((v: 'ok' | 'cancel') => void) | undefined;
vi.mock('../../src/app/util2-ui', async (orig) => ({
  ...(await orig<object>()),
  modal: vi.fn((_title: string, body: HTMLElement) => {
    bodies.push(body);
    return { done: new Promise((r) => (answer = r)), close: () => {}, back: body };
  }),
}));

afterEach(() => {
  answer?.('cancel');
  answer = undefined;
  forms.length = 0;
  bodies.length = 0;
  typed = {};
  vi.unstubAllGlobals();
});

/** 새 영국식 도면(사전·기본 축척 리스트가 영국식) */
function setup() {
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>');
  for (const name of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'Event', 'MouseEvent'])
    vi.stubGlobal(name, (dom.window as unknown as Record<string, unknown>)[name]);
  const h = makeHarness((doc) => Object.assign(doc, createNewDocument('imperial')));
  const list = readScaleList(h.doc);
  return { h, dom, base: list.length ? list : defaultScales(false) };
}

/** 마이크로태스크만 비운다(이벤트 고리를 넘기지 않음 — 가짜 form이 곧 답한다) */
const flush = async () => {
  for (let k = 0; k < 20; k++) await Promise.resolve();
};
const items = () => [...bodies[0]!.querySelectorAll('.as-item')];
const nameOf = (el: Element) => el.textContent!.replace(/^▶?\s*/, '');
const num = (f: Field[], key: string) => Number(String(f.find((x) => x.key === key)!.value));

/** 목록 i번째를 두 번 눌러 「축척 편집」을 열고(가짜 form이 곧 답함) 그 칸들 */
async function editAt(dom: { window: { MouseEvent: typeof MouseEvent } }, i: number): Promise<Field[]> {
  items()[i]!.dispatchEvent(new dom.window.MouseEvent('dblclick', { bubbles: true }));
  await flush();
  const f = forms.at(-1)!;
  expect(f.title).toBe('축척 편집');
  return f.fields;
}

describe('축척 편집 상자의 단위 칸은 값 그대로(504차)', () => {
  it('기본 영국식 축척마다 용지·도면 단위 칸을 다시 읽으면 같은 수다', async () => {
    const { dom, base, h } = setup();
    expect(base.find((s) => s.name === '1/128" = 1\'-0"')?.paper).toBe(0.0078125);
    void scaleListDialog(h.app, h.st);
    expect(items().map(nameOf)).toEqual(base.map((s) => s.name));
    const changed: string[] = [];
    for (let i = 0; i < base.length; i++) {
      const f = await editAt(dom, i);
      if (num(f, 'paper') !== base[i]!.paper || num(f, 'drawing') !== base[i]!.drawing) changed.push(`${base[i]!.name} ${num(f, 'paper')}:${num(f, 'drawing')}`);
    }
    expect(changed).toEqual([]);
  });

  it('이름만 바꾸고 확인하면 도면의 축척 비는 그대로다(1/128" = 1\'-0" — 0.0078125 : 12)', async () => {
    const { dom, base, h } = setup();
    const done = scaleListDialog(h.app, h.st);
    const i = base.findIndex((s) => s.name === '1/128" = 1\'-0"');
    typed = { name: 'Q128' };
    await editAt(dom, i);
    answer!('ok');
    await done;
    const got = readScaleList(h.doc).find((s) => s.name === 'Q128');
    expect(got && [got.paper, got.drawing]).toEqual([0.0078125, 12]);
    expect(h.printed.join('\n')).not.toMatch(/0\.0078[^1]/);
  });

  it('칸에 새 값을 치면 그 값이 들어간다(다시 열면 그 값)', async () => {
    const { dom, h } = setup();
    void scaleListDialog(h.app, h.st);
    typed = { paper: '0.5', drawing: '7' };
    await editAt(dom, 0);
    typed = {};
    const f = await editAt(dom, 0);
    expect([num(f, 'paper'), num(f, 'drawing')]).toEqual([0.5, 7]);
  });
});
