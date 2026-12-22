/**
 * 753차: 프롬프트의 기본 각도와 설정 줄의 각도가 Enter를 치면 쓰는 값과 같은지(표는 docs/CHANGELOG.md 753차 절).
 * 전에는 늘 정수 도로 반올림해 22.5도를 23으로 보였다. 도면의 각도 단위·자릿수(AUNITS·AUPREC)로 적되, 그 자릿수가 값을 가리면 드러날 때까지 늘린다.
 */
import { describe, expect, it } from 'vitest';
import { registerDrawCommands } from '../../src/app/draw';
import { registerHatchCommands, settingsOf } from '../../src/app/hatchcmd';
import { registerHatchEditCommands } from '../../src/app/hatchedit';
import { registerModifyCommands } from '../../src/app/modify';
import { promptAngle } from '../../src/app/polar';
import type { CadDocument, HatchEntity, LineEntity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { numberAngleDegrees } from '../../src/core/units';
import { type Harness, type Input, makeHarness } from '../cmds2/harness';
import { arc, line, lw } from '../edit/make';

const D = 180 / Math.PI;
const u = (aunits: number, auprec: number) => ({ aunits, auprec });
const make = (header: Record<string, unknown> = {}) => {
  const h = makeHarness((doc: CadDocument) => {
    for (const [k, v] of Object.entries(header)) doc.header.set(k, v as never);
  });
  registerModifyCommands(h.app);
  registerDrawCommands(h.app);
  registerHatchCommands(h.app);
  registerHatchEditCommands(h.app);
  return h;
};
const all = (h: Harness) => h.doc.blocks.get(MODEL_SPACE)!.entities;
const at = (x: number, y: number): Input => ({ click: [x, y] });

describe('promptAngle', () => {
  it.each([
    [0, 0, 0, '0'],
    [90, 0, 0, '90'],
    [22.5, 0, 0, '22.5'],
    [22.5, 0, 2, '22.50'],
    [-7.25, 0, 0, '-7.25'],
    // 1:2 기울기 = 26.56505…도: 소수 넷째 자리면 차이가 0.00005도 안
    [Math.atan2(1, 2) * D, 0, 0, '26.5651'],
    // 정수에서 0.00001도 어긋난 값은 정수로(셈의 찌꺼기)
    [44.99999, 0, 0, '45'],
    [22.5, 1, 0, "22d30'"],
    [22.5, 1, 4, "22d30'0\""],
    [45, 2, 0, '50g'],
    [22.5, 2, 0, '25g'],
    [22.5, 4, 0, "22d30'"],
  ])('%s도(AUNITS %i · AUPREC %i) = %s', (deg, aunits, auprec, want) => {
    expect(promptAngle(deg / D, u(aunits, auprec))).toBe(want);
  });
  it('어느 단위든 보인 글을 다시 치면 같은 각(0.00005도 안)', () => {
    for (const aunits of [0, 1, 2, 3, 4])
      for (const auprec of [0, 2, 4, 8])
        for (const deg of [0, 1 / 3, 22.5, 26.565051177, 89.9999, 179.99996, 271.0125, 359.9])
          expect(Math.abs(numberAngleDegrees(promptAngle(deg / D, u(aunits, auprec))) - deg), `${aunits}/${auprec}/${deg}`).toBeLessThanOrEqual(5e-5);
  });
  it('방향은 0 이상 한 바퀴 아래로, 한 바퀴로 반올림되면 0', () => {
    expect(promptAngle(-45 / D, u(0, 0), true)).toBe('315');
    expect(promptAngle(-1e-9, u(0, 0), true)).toBe('0');
    expect(promptAngle(2 * Math.PI, u(0, 2), true)).toBe('0.00');
  });
});

describe('Enter를 치면 쓰는 값이 보인다', () => {
  it('ROTATE: 앞 회전 22.5, 참조 각도', async () => {
    const h = make();
    const e = h.add(line(0, 0, 10, 0));
    await h.run('ROTATE', [{ sel: [e.handle] }, at(0, 0), '22.5']);
    await h.run('ROTATE', [{ sel: [e.handle] }, at(0, 0), '']);
    expect(h.prompts.filter((p) => p.startsWith('회전 각도')).at(-1)).toBe('회전 각도 지정 또는 [복사(C)/참조(R)] <22.5>:');
    const l = h.doc.entityIndex.get(e.handle) as LineEntity;
    expect(Math.atan2(l.end.y, l.end.x) * D).toBeCloseTo(45, 9);
    await h.run('ROTATE', [{ sel: [e.handle] }, at(0, 0), 'R', '12.25', '45']);
    await h.run('ROTATE', [{ sel: [e.handle] }, at(0, 0), 'R', '', '12.25']);
    expect(h.prompts.filter((p) => p.startsWith('참조 각도')).at(-1)).toBe('참조 각도 지정 <12.25>:');
  });
  it('LENGTHEN: 증분 각도·전체 각도', async () => {
    const h = make();
    const e = h.add(arc(0, 0, 10, 0, 90));
    await h.run('LENGTHEN', ['DE', 'A', '7.5', { pick: e.handle, at: [0, 10] }, '']);
    await h.run('LENGTHEN', ['DE', 'A', '', { pick: e.handle, at: [0, 10] }, '']);
    expect(h.prompts.filter((p) => p.startsWith('증분 각도')).at(-1)).toBe('증분 각도 입력 <7.5>:');
    expect((h.doc.entityIndex.get(e.handle) as { endAngle: number }).endAngle * D).toBeCloseTo(105, 9);
    await h.run('LENGTHEN', ['T', 'A', '33.75', '']);
    await h.run('LENGTHEN', ['T', 'A', '', '']);
    expect(h.prompts.filter((p) => p.startsWith('전체 각도')).at(-1)).toBe('전체 각도 지정 <33.75>:');
  });
  it('CHAMFER의 각도: 묻는 줄과 현재 설정 줄', async () => {
    const h = make({ $CHAMFERC: 5, $CHAMFERD: 22.5 / D });
    const a = h.add(line(0, 0, 100, 0));
    const b = h.add(line(0, 0, 0, 100));
    await h.run('CHAMFER', ['A', '', '', { pick: a.handle, at: [50, 0] }, { pick: b.handle, at: [0, 50] }]);
    expect(h.prompts.find((p) => p.includes('각도') && p.includes('<22'))).toMatch(/<22\.5>:$/);
    await h.run('CHAMFER', ['']);
    expect(h.printed.filter((p) => p.includes('모따기 길이')).at(-1)).toMatch(/각도 = 22\.5$/);
  });
  it('HATCH의 현재 설정 줄', async () => {
    const h = make();
    Object.assign(settingsOf(h.st), { pattern: 'ANSI31', angle: 22.5 / D });
    await h.run('HATCH', ['']);
    expect(h.printed.find((p) => p.startsWith('현재 설정: 무늬'))).toContain('각도 = 22.5,');
  });
  it('도면의 각도 단위로: 도/분/초', async () => {
    const h = make({ $AUNITS: 1, $AUPREC: 0 });
    const e = h.add(line(0, 0, 10, 0));
    await h.run('ROTATE', [{ sel: [e.handle] }, at(0, 0), '22.5']);
    await h.run('ROTATE', [{ sel: [e.handle] }, at(0, 0), "22d30'"]);
    expect(h.prompts.at(-1)).toBe("회전 각도 지정 또는 [복사(C)/참조(R)] <22d30'>:");
  });
});

describe('해치 편집의 각도는 지금 UCS의 X축에서', () => {
  const UCS = { $UCSORG: { x: 10, y: 10, z: 0 }, $UCSXDIR: { x: Math.cos(30 / D), y: 0.5, z: 0 }, $UCSYDIR: { x: -0.5, y: Math.cos(30 / D), z: 0 } };
  const made = async (header: Record<string, unknown>, angle: number) => {
    const h = make(header);
    h.add(lw([[0, 0], [100, 0], [100, 60], [0, 60]], true));
    Object.assign(settingsOf(h.st), { pattern: '_USER', userSpacing: 5, angle: angle / D });
    await h.run('HATCH', [at(5, 5), '']);
    const id = all(h).find((e) => e.type === 'HATCH')!.handle;
    return { h, id, now: () => h.doc.entityIndex.get(id) as HatchEntity };
  };
  it('넣을 때 0이면 -HATCHEDIT도 0으로 보이고, Enter는 그대로, 15는 UCS에서 15도', async () => {
    const { h, id, now } = await made(UCS, 0);
    expect(now().patternAngle * D).toBeCloseTo(30, 9);
    const edit = (...i: Input[]) => h.run('-HATCHEDIT', [{ pick: id, at: [5, 5] }, 'P', 'U', ...i]);
    await edit('', '5', 'N');
    expect(h.prompts.filter((p) => p.startsWith('선 각도')).at(-1)).toBe('선 각도 지정 <0>:');
    expect(now().patternAngle * D).toBeCloseTo(30, 9);
    await edit('15', '5', 'N');
    expect(now().patternAngle * D).toBeCloseTo(45, 9);
    await edit('', '5', 'N');
    expect(h.prompts.filter((p) => p.startsWith('선 각도')).at(-1)).toBe('선 각도 지정 <15>:');
  });
  it('표준 좌표계에서는 전과 같다', async () => {
    const { h, id, now } = await made({}, 22.5);
    await h.run('-HATCHEDIT', [{ pick: id, at: [5, 5] }, 'P', 'U', '', '5', 'N']);
    expect(h.prompts.filter((p) => p.startsWith('선 각도')).at(-1)).toBe('선 각도 지정 <22.5>:');
    expect(now().patternAngle * D).toBeCloseTo(22.5, 9);
  });
});
