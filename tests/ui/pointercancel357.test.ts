// @vitest-environment jsdom
/**
 * 357차: 포인터 취소(WCAG 2.5.2 Pointer Cancellation) — 한 포인터로 하는 기능은 누르는 순간(pointerdown·mousedown·touchstart)에 끝나면 안 된다
 * (① 결과는 click·pointerup, ② 떼기 전에 밖으로 빼면 취소, ③ 끝난 뒤 되돌림(U·다시 누름), ④ 꼭 누르는 순간(끌기 시작) 가운데 하나면 통과).
 * 가) 명령행 물음 줄 키워드·명령 권하기 목록은 mousedown에서 옵션·명령을 곧바로 실행했다 — 이제 mousedown은 입력란 초점만 지키고(preventDefault) 실행은 click.
 *     누른 채 밖으로 빼고 떼면 click이 오지 않아 실행하지 않는다.
 * 나) 대화 상자 막(바깥) 누르기는 pointerdown에서 상자를 닫아 넣던 값·답을 버렸다(form·ask는 null — 손가락 톡은 막이 빠진 뒤 오는 click이 밑 칸을 눌렀다).
 *     이제 막에서 누르고 막에서 뗀 click에서 닫는다(상자 안에서 누른 채 막으로 끌어 뗀 click은 닫지 않음).
 * 다) 소스 셈 — src의 누름 사건 자리 29(표는 docs/CHANGELOG.md 357차 절)가 표 밖으로 새로 생기면 실패, 고친 셋과 ①·③ 근거 줄.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CommandLine, type CommandLineHost } from '../../src/app/commandline';
import { ask, dialog, form } from '../../src/app/ui/dom';

afterEach(() => {
  document.body.replaceChildren();
});

function commandLine(host: Partial<CommandLineHost> = {}): CommandLine {
  return new CommandLine(document.body, { submit() {}, cancel() {}, suggest: () => [], keyword() {}, repeat() {}, ...host });
}

/** 마우스 사건 하나(왼쪽 버튼) — 기본 동작을 막았는지 돌려준다 */
function mouse(el: Element, type: 'mousedown' | 'mouseup' | 'click'): boolean {
  const ev = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 });
  el.dispatchEvent(ev);
  return ev.defaultPrevented;
}
const press = (el: Element) => el.dispatchEvent(new Event('pointerdown', { bubbles: true }));

describe('가) 명령행 — 물음 줄 키워드·명령 권하기는 click에서 실행', () => {
  it('물음 줄 키워드: mousedown·mouseup만으로는 고르지 않고(입력란 초점을 지키려 기본 동작은 막음), click에서 한 번', () => {
    const keys: string[] = [];
    const cmd = commandLine({ keyword: (k) => void keys.push(k) });
    cmd.setPrompt('도면층 삭제 [예(Y)/아니오(N)] <아니오>:');
    const kws = [...document.querySelectorAll('.cmd-prompt .kw')];
    expect(kws.map((s) => s.textContent)).toEqual(['예(Y)', '아니오(N)']);
    expect(mouse(kws[0]!, 'mousedown')).toBe(true);
    expect(keys).toEqual([]);
    // 누른 채 밖으로 빼고 떼면 click이 없다 — 고르지 않음
    mouse(document.body, 'mouseup');
    expect(keys).toEqual([]);
    expect(mouse(kws[1]!, 'mousedown')).toBe(true);
    mouse(kws[1]!, 'mouseup');
    mouse(kws[1]!, 'click');
    expect(keys).toEqual(['N']);
  });

  it('명령 권하기 목록: mousedown만으로는 명령을 돌리지 않고 목록·입력도 그대로, click에서 그 명령', () => {
    const sent: string[] = [];
    const cmd = commandLine({ submit: (t) => void sent.push(t), suggest: () => [{ name: 'LINE', title: '선' }, { name: 'LAYER', title: '도면층' }] });
    cmd.setPrompt('');
    cmd.input.value = 'L';
    cmd.input.dispatchEvent(new Event('input', { bubbles: true }));
    const list = document.querySelector<HTMLElement>('.cmd-suggest')!;
    const items = [...list.children];
    expect(list.hidden).toBe(false);
    expect(items.map((d) => d.firstElementChild!.textContent)).toEqual(['LINE', 'LAYER']);
    expect(mouse(items[1]!, 'mousedown')).toBe(true);
    expect([sent, list.hidden, cmd.input.value]).toEqual([[], false, 'L']);
    mouse(items[1]!, 'click');
    expect([sent, list.hidden, cmd.input.value]).toEqual([['LAYER'], true, '']);
  });
});

describe('나) 대화 상자 막 누르기는 click에서 닫는다', () => {
  const back = () => document.querySelector('.dialog-back')!;
  const click = (el: Element) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

  it('막 pointerdown만으로는 닫지 않고, 막에서 누르고 막에서 뗀 click에서 닫는다', () => {
    const b = dialog('도면층 이름', '이름을 고치십시오.');
    press(b);
    expect(b.isConnected).toBe(true);
    click(b);
    expect(b.isConnected).toBe(false);
  });

  it('상자 안에서 누른 채 막으로 끌어 뗀 click(공통 조상 = 막)·누르지 않은 click·상자 안 click은 닫지 않는다', () => {
    const b = dialog('도면층 이름', '이름을 고치십시오.');
    const body = b.querySelector('.dialog .body')!;
    press(body);
    click(b);
    expect(b.isConnected).toBe(true);
    click(b);
    expect(b.isConnected).toBe(true);
    press(b);
    click(body);
    expect(b.isConnected).toBe(true);
  });

  it('form: 막 누르기로 넣던 값을 버리지 않는다 — 확인 단추로 그 값이 돌아온다', async () => {
    const p = form('배열', [{ key: 'n', label: '개수', type: 'number', value: 3 }]);
    const input = back().querySelector('input')!;
    input.value = '7';
    press(back());
    expect(back().isConnected).toBe(true);
    expect(input.value).toBe('7');
    (back().querySelector('footer .btn.primary') as HTMLButtonElement).click();
    expect(await p).toEqual({ n: 7 });
  });

  it('ask: 막에서 누르고 뗀 click이면 답 없이 닫혀 null(누르기만으로는 답을 버리지 않음)', async () => {
    const p = ask('도면층 삭제', '도면층을 지우시겠습니까?', [
      { label: '예(Y)', value: 'yes', primary: true },
      { label: '아니오(N)', value: 'no' },
    ]);
    const b = back();
    press(b);
    expect(b.isConnected).toBe(true);
    click(b);
    expect(b.isConnected).toBe(false);
    expect(await p).toBeNull();
  });
});

describe('다) 소스 셈 — 누름 사건 자리', () => {
  const ROOT = process.cwd();
  const walk = (d: string): string[] =>
    readdirSync(d).flatMap((n) => {
      const p = join(d, n);
      return statSync(p).isDirectory() ? walk(p) : n.endsWith('.ts') ? [p] : [];
    });
  const SRC = new Map(walk(join(ROOT, 'src')).map((p) => [relative(ROOT, p).split('\\').join('/'), readFileSync(p, 'utf8')]));
  const count = (re: RegExp) => {
    const out: Record<string, number> = {};
    for (const [f, t] of [...SRC].sort(([a], [b]) => a.localeCompare(b))) {
      const n = [...t.matchAll(re)].length;
      if (n) out[f] = n;
    }
    return out;
  };

  it('누름 사건 이름 46(29파일 — 788차 앞 도면만 보기는 누르고 있는 동안만 보이고 떼거나 취소하면 되돌아가 ②와 같음, 표 #1~#29, 746차 명령행 완료·취소 단추 묶음은 #4와 같은 기본 동작 막기뿐, 749차 필드 객체 고르기는 기기 종류만 적음) — 새 자리는 표(①~④ 판정)에 더한 뒤 셈을 고친다', () => {
    expect(count(/'(?:pointerdown|mousedown|touchstart)'/g)).toEqual({
      'src/app/app.ts': 1,
      'src/app/blkcmds-palette.ts': 2,
      'src/app/commandline.ts': 3,
      'src/app/compare-ui.ts': 1,
      'src/app/designcenter.ts': 3,
      'src/app/editcmds2-qp.ts': 1,
      // 749차: 고르는 동안 마지막 누름이 손가락인지만 적는다(달기·떼기 — 누름으로 실행하는 것 없음)
      'src/app/fieldcmds.ts': 2,
      'src/app/gripmenu.ts': 1,
      'src/app/layerfilter-ui.ts': 2,
      'src/app/layerstate-ui.ts': 1,
      'src/app/layertools-ui.ts': 1,
      'src/app/laytrans.ts': 1,
      'src/app/refedit-ui.ts': 1,
      // 777차: 판의 사건 멈춤 배열(누름으로 실행하는 것 없음), 783차 · 785차 · 802차 · 803차: 같은 것(803차의 다른 하나는 도면층과 블록의 목록을 처음 누를 때 채우는 것)
      'src/app/comparelist-panel.ts': 2,
      'src/app/layerqty-panel.ts': 1,
      // 802차 +1: 평면의 마지막 구석을 누른 손가락의 클릭이 막 뜬 판에 떨어지는 것을 막기만 한다(누름으로 실행하는 것 없음)
      'src/app/plandim-ui.ts': 2,
      'src/app/pointset-ui.ts': 2,
      'src/app/runqty-ui.ts': 1,
      // 808차: 같은 것
      'src/app/symbolcount-ui.ts': 1,
      // 810차: 같은 것, 811차: 같은 것
      'src/app/parking-ui.ts': 1,
      'src/app/stairs-ui.ts': 1,
      // 812차: 같은 것
      'src/app/sewer-ui.ts': 1,
      // 813차: 같은 것
      'src/app/rebar-ui.ts': 1,
      // 815차: 같은 것
      'src/app/frame-ui.ts': 1,
      'src/app/steel-ui.ts': 1,
      'src/app/wallqty-ui.ts': 1,
      'src/app/slab-ui.ts': 1,
      'src/app/roof-ui.ts': 1,
      'src/app/pave-ui.ts': 1,
      'src/app/ceil-ui.ts': 1,
      'src/app/coat-ui.ts': 1,
      'src/app/bill-ui.ts': 1,
      'src/app/billdiff-ui.ts': 1,
      'src/app/bim-ui.ts': 1,
      'src/app/elev-ui.ts': 1,
      // 820차: 타일 나누기 판 — 위와 같다
      'src/app/tile-ui.ts': 1,
      // 822차: 전기 회로 판 — 위와 같다
      'src/app/circuit-ui.ts': 1,
      // 823차: 조도 계산 판 — 위와 같다
      'src/app/light-ui.ts': 1,
      'src/app/cover-ui.ts': 1,
      // 805차: 판의 사건 멈춤 배열(누름으로 실행하는 것 없음)
      'src/app/terrain-ui.ts': 1,
      'src/app/roompanel.ts': 1,
      // 798차: 근거의 나눈 선을 끌어 옮긴다 — holdDrag가 취소 · 숨음을 끝내고, 뗐을 때만 바꾼다
      'src/app/basis-ui.ts': 1,
      'src/app/textedit/editor.ts': 3,
      'src/app/ui/dom.ts': 3,
      'src/app/ui/palettes.ts': 1,
      'src/app/ui/shell.ts': 4,
      'src/app/view.ts': 1,
    });
    // 속성 꼴(h()의 onmousedown 등)·큰따옴표 꼴 0 — 손가락은 pointer 사건(touchstart 0)
    expect(count(/\bon(?:pointerdown|mousedown|touchstart)\b/gi)).toEqual({});
    expect(count(/"(?:pointerdown|mousedown|touchstart)"/g)).toEqual({});
  });

  it('고친 셋(표 #4·#5·#23): 명령행 mousedown은 기본 동작 막기뿐, 대화 상자 막 누르기는 닫지 않고 click이 닫는다', () => {
    const cl = SRC.get('src/app/commandline.ts')!;
    expect(cl.match(/\.addEventListener\('mousedown', \(ev\) => ev\.preventDefault\(\)\);/g)).toHaveLength(3);
    expect(cl).toContain('this.host.keyword(key);');
    expect(cl).toContain('this.submit(it.name);');
    const dom = SRC.get('src/app/ui/dom.ts')!;
    const down = dom.slice(dom.indexOf("back.addEventListener('pointerdown'"));
    expect(down.slice(0, down.indexOf('});'))).not.toMatch(/close\(\)|remove\(\)/);
    // 405차: 상자를 연 단추를 두 번 누른 둘째 누름(clickKind 'stray')은 막에 닿아도 닫지 않는다 — 막에서 누르고 막에서 뗀 click만 닫는 것은 그대로
    expect(dom).toMatch(/back\.addEventListener\('click', \(ev\) => \{\n\s*if \(downOnBack && ev\.target === back && clickKind\(ev, back\) !== 'stray'\) close\(\);/);
  });

  it('①·③ 근거 줄 — 빠지면 표를 다시 본다', () => {
    // #20 글 편집기 도구 모음 단추: 누르기는 선택 지키기뿐, 실행은 click(①)
    expect(SRC.get('src/app/textedit/editor.ts')).toContain("b.addEventListener('mousedown', (ev) => ev.preventDefault());");
    // #29g 도면 캔버스: 점 찍기·고르기는 뗄 때(①) — 손가락도 뗄 때
    const view = SRC.get('src/app/view.ts')!;
    expect(view).toContain('else if (!cancel) this.events?.click(this.screenToWorld(p.x, p.y), p, ev);');
    expect(view).toContain('else if (!cancel && tt === null) this.events?.click(this.screenToWorld(p.x, p.y), p, ev);');
    // #29c -VPORTS 결합은 되돌리기 기록(③), #18 글 편집기 확인은 addEntities(③), #29e 가운데 두 번 범위 줌은 이전 화면(③)
    expect(SRC.get('src/app/vports.ts')).toContain('st.session.commit({ label, ops: [replaceActives(st, actives)], group: ctx?.group });');
    expect(SRC.get('src/app/draw.ts')).toContain('st.session.commit({ label, ops, group: ctx.group });');
    expect(view).toContain('zoomExtents(remember = true): void {');
  });
});
