// @vitest-environment jsdom
/**
 * 505차: 여러 줄 문자 편집기의 「열 설정」 상자가 높이·열 폭·거터 칸을 소수 넷째 자리로 반올림한 글로 채우고,
 * 확인할 때 세 칸을 다시 읽어 저장해 칸에 손대지 않고 확인해도 열 값이 바뀌던 것 — 인치 도면의 열 폭 2 1/32(2.03125)이
 * 2.0313, 거터 0.1171875(문자 높이 3/32의 1.25배)가 0.1172로, 미터 도면의 거터 0.003125가 0.0031로.
 * 칸에는 값 그대로(다시 읽으면 같은 수)를 채운다(504차 축척 편집 상자와 같은 꼴). 시계·기다림 없음 — 마이크로태스크만 비운다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { activeEditor, openTextEditor } from '../../src/app/textedit/editor';
import type { MTextColumns } from '../../src/core/model';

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

afterEach(() => {
  activeEditor()?.cancel();
  forms.length = 0;
  typed = {};
});

/** 문자 높이·열 폭·거터·열 높이(도면 단위) */
type Case = { height: number; width: number; gutter: number; colH: number };
/** 인치 도면: 문자 3/32, 열 폭 2 1/32, 거터 = 높이 × 1.25, 열 높이 1 17/32 */
const INCH: Case = { height: 0.09375, width: 2.03125, gutter: 0.1171875, colH: 1.53125 };
/** 미터 도면: 문자 2.5 mm, 열 폭 45.3125 mm, 거터 = 높이 × 1.25, 열 높이 39.6875 mm */
const METER: Case = { height: 0.0025, width: 0.0453125, gutter: 0.003125, colH: 0.0396875 };

const columns = (c: Case): MTextColumns => ({ type: 1, count: 2, width: c.width, gutter: c.gutter, autoHeight: false, flowReversed: false, heights: [c.colH] });

/** 정적 두 열 여러 줄 문자를 편집기로 연다 */
function openWith(c: Case) {
  const done = openTextEditor(null, { mode: 'mtext', label: '열 505', text: '가나다', height: c.height, style: 'Standard', width: c.width, columns: columns(c), rectHeight: c.colH });
  return { done, ed: activeEditor()! };
}

/** 마이크로태스크만 비운다(이벤트 고리를 넘기지 않음 — 가짜 form이 곧 답한다) */
const flush = async () => {
  for (let k = 0; k < 20; k++) await Promise.resolve();
};

/** 「열 설정」을 열고(가짜 form이 곧 답함) 그 칸들 */
async function settings(ed: NonNullable<ReturnType<typeof activeEditor>>): Promise<Field[]> {
  ed.setColumns('settings');
  await flush();
  const f = forms.at(-1)!;
  expect(f.title).toBe('열 설정');
  return f.fields;
}
const num = (f: Field[], key: string) => Number(String(f.find((x) => x.key === key)!.value));

describe('열 설정 상자의 높이·열 폭·거터 칸은 값 그대로(505차)', () => {
  it('인치·미터 도면 모두 칸을 다시 읽으면 저장된 열 값과 같은 수다', async () => {
    const got: string[] = [];
    for (const [name, c] of [['인치', INCH], ['미터', METER]] as const) {
      const { ed } = openWith(c);
      const f = await settings(ed);
      got.push(`${name} ${num(f, 'height')}:${num(f, 'width')}:${num(f, 'gutter')}`);
      ed.cancel();
    }
    expect(got).toEqual(['인치 1.53125:2.03125:0.1171875', '미터 0.0396875:0.0453125:0.003125']);
  });

  it('칸에 손대지 않고 확인하면 열 값·폭은 그대로이고 바뀐 것이 없다', async () => {
    const { ed, done } = openWith(INCH);
    await settings(ed);
    ed.confirm();
    const r = (await done)!;
    expect([r.columns?.width, r.columns?.gutter, r.columns?.heights[0], r.width, r.rectHeight]).toEqual([2.03125, 0.1171875, 1.53125, 2.03125, 1.53125]);
    expect(r.changed).toBe(false);
  });

  it('칸에 새 값을 치면 그 값이 들어간다', async () => {
    const { ed, done } = openWith(INCH);
    typed = { width: '3', gutter: '0.25' };
    await settings(ed);
    ed.confirm();
    const r = (await done)!;
    expect([r.columns?.width, r.columns?.gutter, r.width]).toEqual([3, 0.25, 3]);
    expect(r.changed).toBe(true);
  });
});
