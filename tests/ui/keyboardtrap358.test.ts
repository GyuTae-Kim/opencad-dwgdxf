// @vitest-environment jsdom
/**
 * 358차: 키보드 함정(WCAG 2.1.2 No Keyboard Trap) — 키보드로 초점이 들어간 칸에서는 키보드만으로 나올 수 있어야 한다
 * (보통 키 Tab·Shift+Tab, 대화 상자·팝업은 Esc — 보통 키가 아니면 그 길을 화면에 알린다).
 * 가) 표 셀 고르기(28차)는 셀을 고른 동안 Tab·Shift+Tab을 모두 받았다 — 표 끝(마지막 셀의 Tab·첫 셀의 Shift+Tab)에서도 키를 받아 아무 일도 하지 않아
 *     초점이 본문·명령행에서 어디로도 가지 못했다(나오는 길은 화면에 알리지 않은 Esc뿐). 이제 표 끝에서는 키를 받지 않는다(브라우저가 초점을 옮김, 고른 셀은 그대로).
 * 나) 통과 자리의 나오는 길: 대화 상자(aria-modal) 가두기는 Esc로 닫고 연 곳으로, 메뉴의 Tab은 닫고 막지 않는다.
 * 다) 소스 셈 — src의 Tab 처리 12줄(6파일)·초점을 잃을 때 듣는 자리 7·모달 1(표는 docs/CHANGELOG.md 358차 절)이 표 밖으로 새로 생기면 실패, 고친 자리와 통과 근거 줄.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { activeEditor } from '../../src/app/textedit/editor';
import { closeMenu, dialog, showMenu } from '../../src/app/ui/dom';
import { setup } from '../table2/fixture28';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => {
  activeEditor()?.cancel();
  closeMenu();
  document.body.replaceChildren();
});

/** 도면(명령행 밖 — 초점이 본문)에서 누른 키 하나 — 기본 동작(브라우저의 초점 옮기기)을 막았는지 돌려준다 */
function key(h: ReturnType<typeof setup>, k: string, o: KeyboardEventInit = {}): boolean {
  const ev = new KeyboardEvent('keydown', { key: k, cancelable: true, ...o });
  (h.app as unknown as { onKey(e: KeyboardEvent): void }).onKey(ev);
  return ev.defaultPrevented;
}

/** 지금 초점을 받은 요소에서 누른 키 하나(거품 오름) — 기본 동작을 막았는지 돌려준다 */
function keyAt(k: string, o: KeyboardEventInit = {}): boolean {
  const ev = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o });
  (document.activeElement ?? document.body).dispatchEvent(ev);
  return ev.defaultPrevented;
}

describe('가) 표 셀 고르기 — 표 끝의 Tab·Shift+Tab은 받지 않아 초점이 표 밖으로', () => {
  it('가운데 셀은 다음·이전 셀(키를 받음), 마지막 셀의 Tab·첫 셀의 Shift+Tab은 받지 않고 고른 셀은 그대로', () => {
    const h = setup();
    h.click(h.center(2, 0));
    expect(key(h, 'Tab')).toBe(true);
    expect(h.cur()).toEqual([2, 1, 2, 1]);
    expect(key(h, 'Tab', { shiftKey: true })).toBe(true);
    expect(h.cur()).toEqual([2, 0, 2, 0]);
    // 마지막 셀(A5 — B4:C5 병합 셀 뒤에는 셀이 없다): Tab은 받지 않는다, Shift+Tab은 앞 셀(병합 셀)로
    h.click(h.center(4, 0));
    expect(key(h, 'Tab')).toBe(false);
    expect(h.cur()).toEqual([4, 0, 4, 0]);
    expect(key(h, 'Tab', { shiftKey: true })).toBe(true);
    expect(h.cur()).toEqual([3, 1, 4, 2]);
    // 첫 셀(제목 행 — 모든 열 병합): Shift+Tab은 받지 않는다, Tab은 다음 셀(머리글 A2)로
    h.click(h.center(0, 0));
    expect(h.cur()).toEqual([0, 0, 0, 2]);
    expect(key(h, 'Tab', { shiftKey: true })).toBe(false);
    expect(h.cur()).toEqual([0, 0, 0, 2]);
    expect(key(h, 'Tab')).toBe(true);
    expect(h.cur()).toEqual([1, 0, 1, 0]);
    // Esc로 고르기를 푸는 길은 그대로
    expect(key(h, 'Escape')).toBe(true);
    expect(h.cur()).toBeNull();
  });
});

describe('나) 통과 자리의 나오는 길', () => {
  it('대화 상자(aria-modal) 가두기: Tab·Shift+Tab은 상자 안을 돌고, Esc는 닫고 연 곳으로 초점', async () => {
    const opener = document.body.appendChild(document.createElement('button'));
    opener.focus();
    const back = dialog('도면층 이름', '이름을 고치십시오.');
    const first = back.querySelector<HTMLElement>('.dialog header .icon-btn')!;
    const last = back.querySelector<HTMLElement>('.dialog footer .btn.primary')!;
    expect(document.activeElement).toBe(last);
    expect(keyAt('Tab')).toBe(true);
    expect(document.activeElement).toBe(first);
    expect(keyAt('Tab', { shiftKey: true })).toBe(true);
    expect(document.activeElement).toBe(last);
    expect(keyAt('Escape')).toBe(true);
    expect(back.isConnected).toBe(false);
    await vi.waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it('메뉴: Tab은 메뉴를 닫고 연 단추로 초점을 돌린 뒤 막지 않는다(브라우저가 다음 칸으로)', () => {
    const opener = document.body.appendChild(document.createElement('button'));
    opener.focus();
    showMenu(0, 0, [{ label: '복사', run: () => undefined }, { label: '붙여넣기', run: () => undefined }], { opener });
    const menu = document.querySelector<HTMLElement>('.menu')!;
    expect(menu.contains(document.activeElement)).toBe(true);
    expect(keyAt('Tab')).toBe(false);
    expect(menu.isConnected).toBe(false);
    expect(document.activeElement).toBe(opener);
  });
});

describe('다) 소스 셈 — Tab 처리·초점을 잃을 때 듣는 자리·모달 가두기', () => {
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

  it('Tab 처리 12줄(6파일 — 표 T1~T10) — 새 자리는 표(나오는 길 판정)에 더한 뒤 셈을 고친다', () => {
    expect(count(/'Tab'/g)).toEqual({
      'src/app/app.ts': 4,
      'src/app/commandline.ts': 3,
      'src/app/tablecell.ts': 1,
      'src/app/textedit/editor.ts': 1,
      'src/app/ui/dom.ts': 2,
      'src/app/ui/shell.ts': 1,
    });
    // 큰따옴표 꼴·키 번호 꼴 0
    expect(count(/"Tab"|keyCode === 9|\.which === 9/g)).toEqual({});
  });

  it('초점을 잃을 때 듣는 자리 9(8파일 — 표 B1~B7, 384차 B8, 788차 앞 도면만 보기의 단추는 초점을 잃으면 되돌림뿐)·모달 가두기 1(T9 대화 상자)', () => {
    expect(count(/'(?:blur|focusout)'/g)).toEqual({
      'src/app/app.ts': 1,
      'src/app/comparelist-panel.ts': 1,
      'src/app/gripmenu.ts': 1,
      'src/app/layerfilter-ui.ts': 1,
      'src/app/textedit/editor.ts': 1,
      'src/app/ui/dom.ts': 1,
      'src/app/ui/palettes.ts': 2,
      // B8(384차): 창 blur — 스페이스를 누른 채 창을 떠나면 스페이스 끌기를 푼다(초점을 가두지 않음 — 「누르고 있음」 풀기만)
      'src/app/view.ts': 1,
    });
    // 속성 꼴(h()의 onblur 등)·큰따옴표 꼴 0
    expect(count(/\bon(?:blur|focusout)\b/gi)).toEqual({});
    expect(count(/"(?:blur|focusout)"/g)).toEqual({});
    expect(count(/aria-modal/g)).toEqual({ 'src/app/ui/dom.ts': 1 });
  });

  it('고친 자리(T6)와 통과 근거 줄 — 빠지면 표를 다시 본다', () => {
    // T6 표 셀 고르기: 표 끝(다음·이전 셀 없음)이면 키를 받지 않는다
    const cell = SRC.get('src/app/tablecell.ts')!;
    const tab = cell.slice(cell.indexOf("if (ev.key === 'Tab') {"));
    expect(tab.slice(0, tab.indexOf('return true;'))).toContain('if (!n) return false;');
    // T1 Shift+Tab은 가로채지 않는다(동적 입력·스냅 순환)
    expect(SRC.get('src/app/app.ts')).toContain("if (ev.key === 'Tab' && !ev.shiftKey && !ev.ctrlKey && !ev.metaKey && !this.cmd.suggesting) return this.snapTab() || this.dynTab();");
    // T5 명령 권하기 목록이 없으면 넘긴다
    expect(SRC.get('src/app/commandline.ts')).toContain("if (ev.key === 'Tab' && this.sugg.hidden) return;");
    // T7 글 편집기: Esc 취소·Ctrl(⌘)+Enter 확인, 도구 모음 단추 title. B7 상자 blur는 연 뒤 0.8초 안·옮겨 간 곳이 없을 때만 되돌린다
    const ed = SRC.get('src/app/textedit/editor.ts')!;
    expect(ed).toMatch(/if \(key === 'Escape'\) \{\n\s*ev\.preventDefault\(\);\n\s*this\.cancel\(\);/);
    expect(ed).toContain('if (ev.ctrlKey || ev.metaKey) return this.confirm();');
    expect(ed).toContain("this.btn('cancel', '취소', '취소 (Esc)', () => this.cancel())");
    expect(ed).toContain('if ((to && to.nodeType === 1 && to !== document.body) || performance.now() - opened > 800) return;');
    // T10 접힌 리본 패널 팝업: 끝·처음에서 닫고 차례를 잇는다
    expect(SRC.get('src/app/ui/shell.ts')).toContain("if (ev.key !== 'Tab' || ev.altKey || ev.ctrlKey || ev.metaKey || ev.isComposing) return;");
  });
});
