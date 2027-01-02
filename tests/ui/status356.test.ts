// @vitest-environment jsdom
/**
 * 356차: 상태 메시지(WCAG 4.1.3 Status Messages) — 초점을 옮기지 않고 나타나는 상태 글(명령 결과·오류·찾은 수·진행 끝·켜고 끄기)은
 * 화면 읽기 프로그램에 알려져야 한다(알림 영역 role=status·alert·log·aria-live 안에 들거나 같은 글을 그런 칸으로).
 * 가) 명령행 기록 줄(CommandLine.print — src의 명령 문맥 print 1,703줄이 모두 이 한 곳에 모임)은 알림 영역이 아니었다(.cmd-history에 role·aria-live 없음 —
 *     354차가 「팔레트 계열 칸의 오류는 명령행 기록 줄에만 — 기록이 알림 영역이 아니어서 바로 알려지지 않음」으로 보고 둠). 이제 기록 칸이 role="log"·aria-live="polite":
 *     새 줄만 차례로 읽힌다. 실제 사건 — 명령행에 없는 명령을 치고 Enter, 열기·받기 실패(App.reportOpenError·reportFetchError 진짜 함수).
 * 나) 그러면 같은 틱에 같은 소식을 기록 줄과 알림 줄(ui/dom.ts)로 함께 내는 곳(열기·받기 실패, LISP 알림, 외부 참조 바뀜, 참조 편집 내려받음, 외부 파일·SHX 글꼴 연결,
 *     휴대폰 보기 파일 연결 참고 글)이 거듭 읽힌다 — 기록이 읽히는 상태면 그 알림은 화면에만(aria-hidden, role=alert 없음). 보기 모드처럼 명령행이 숨으면,
 *     단추 든 알림, 다음 틱의 알림, 같은 틱의 둘째 알림은 그대로 읽힌다.
 * 다) 소스 셈 — 상태 글을 알리는 칸(aria-live·role status/alert/log)과 기록 줄 뒤 알림 짝(print 바로 뒤 알림)이 표 밖에 새로 생기면 실패
 *     (표는 docs/CHANGELOG.md 356차 절 — 알림 부르는 곳 수는 tests/ui/timing355.test.ts가 센다).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../../src/app/app';
import { CommandLine, type CommandLineHost } from '../../src/app/commandline';
import { unmark } from '../../src/app/filetext';
import { openErrorInfo } from '../../src/app/openerror';
import { h, toast } from '../../src/app/ui/dom';

afterEach(async () => {
  document.body.replaceChildren();
  // 남은 「방금 기록에 넣음」 표시는 다음 마이크로태스크에서 지워진다
  await Promise.resolve();
});

/** 진짜 명령행(없는 명령을 치면 기록에 오류 줄 — App.run 591과 같은 글) */
function commandLine(parent: HTMLElement = document.body): CommandLine {
  const host: CommandLineHost = {
    submit: (t) => cmd.print(`알 수 없는 명령 "${t}". 도움말은 F1을 누르십시오.`, 'err'),
    cancel() {},
    suggest: () => [],
    keyword() {},
    repeat() {},
  };
  const cmd = new CommandLine(parent, host);
  return cmd;
}

const log = () => document.querySelector('.cmd-history')!;
/** 기록 줄 글(도면 글 표시를 뺀 글) */
const lines = () => Array.from(log().children, (c) => unmark(c.textContent ?? ''));
/** 화면 읽기 프로그램에 읽히는 알림 줄(aria-hidden이 아닌 것)의 글 */
const spokenToasts = () => Array.from(document.querySelectorAll('.toast:not([aria-hidden="true"]) .toast-text'), (t) => unmark(t.textContent ?? ''));
const allToasts = () => Array.from(document.querySelectorAll('.toast-text'), (t) => unmark(t.textContent ?? ''));

describe('가) 명령행 기록 줄은 알림 영역(role="log")', () => {
  it('기록 칸이 role="log"·aria-live="polite" — 줄은 그 안에 하나씩 붙는다', () => {
    const cmd = commandLine();
    expect(log().getAttribute('role')).toBe('log');
    expect(log().getAttribute('aria-live')).toBe('polite');
    cmd.print('3개를 찾음');
    cmd.print('거리 = 100.0000', 'res');
    expect(lines()).toEqual(['3개를 찾음', '거리 = 100.0000']);
    expect(log().lastElementChild!.className).toBe('res');
  });

  it('실제 사건: 명령행에 없는 명령을 치고 Enter → 오류 줄이 알림 영역에 한 번', () => {
    const cmd = commandLine();
    cmd.input.value = 'FOO';
    cmd.input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const live = document.querySelector('[role="log"][aria-live="polite"]')!;
    expect(live).toBe(log());
    expect(Array.from(live.children, (c) => [c.className, c.textContent])).toEqual([['err', '알 수 없는 명령 "FOO". 도움말은 F1을 누르십시오.']]);
    expect(allToasts()).toEqual([]);
  });
});

describe('나) 기록 줄과 같은 틱의 알림은 거듭 읽지 않는다', () => {
  const FETCH = '예제 도면을 받지 못했습니다(HTTP 404). 잠시 뒤 다시 시도하십시오.';

  it('받기 실패(App.reportFetchError): 기록 오류 줄이 읽히고 알림은 화면에만(aria-hidden, role=alert 없음)', () => {
    const cmd = commandLine();
    App.prototype.reportFetchError.call({ cmd, errorNoticed: false } as unknown as App, FETCH, 7000);
    expect(lines()).toEqual([FETCH]);
    expect(log().getAttribute('role')).toBe('log');
    expect(allToasts()).toEqual([FETCH]);
    const t = document.querySelector('.toast')!;
    expect(t.getAttribute('aria-hidden')).toBe('true');
    expect(t.getAttribute('role')).toBeNull();
    expect(spokenToasts()).toEqual([]);
  });

  it('열기 실패 — 도면을 보는 중(App.reportOpenError): 기록 줄 둘(문제·할 일)이 읽히고 같은 글의 알림은 화면에만', () => {
    const cmd = commandLine();
    const info = openErrorInfo('interrupted');
    App.prototype.reportOpenError.call({ cmd, active: {}, ui: {}, errorNoticed: false } as unknown as App, '지도.dwg', info);
    expect(lines()).toEqual([`지도.dwg — ${info.message}`, info.hint]);
    expect(allToasts()).toEqual([`지도.dwg — ${info.message}\n${info.hint}`]);
    expect(document.querySelector('.toast')!.getAttribute('aria-hidden')).toBe('true');
    expect(spokenToasts()).toEqual([]);
  });

  it('보기 모드(명령행이 숨음 — #app.view-mode .cmdline display:none)면 알림이 그대로 읽힌다(role=alert)', () => {
    const root = h('div', { id: 'app', class: 'view-mode' });
    document.body.append(root);
    const cmd = commandLine(root);
    App.prototype.reportFetchError.call({ cmd, errorNoticed: false } as unknown as App, FETCH, 7000);
    const t = document.querySelector('.toast')!;
    expect(t.getAttribute('role')).toBe('alert');
    expect(t.hasAttribute('aria-hidden')).toBe(false);
    expect(spokenToasts()).toEqual([FETCH]);
  });

  it('명령행이 숨은(display:none·visibility:hidden — 좁은 화면 키보드가 올라와 시트에서 입력 중) 기록이면 알림이 읽힌다', () => {
    const cmd = commandLine();
    cmd.el.style.display = 'none';
    cmd.print('파일 1개를 연결했습니다: a.png');
    toast('외부 파일 1개를 연결했습니다.', 'info', 3000);
    expect(spokenToasts()).toEqual(['외부 파일 1개를 연결했습니다.']);
    cmd.el.style.display = '';
    cmd.el.style.visibility = 'hidden';
    cmd.print('SHX 글꼴 1개를 불러왔습니다. 도면을 다시 그립니다.');
    toast('SHX 글꼴 1개를 불러왔습니다.', 'info', 3000);
    expect(spokenToasts()).toEqual(['외부 파일 1개를 연결했습니다.', 'SHX 글꼴 1개를 불러왔습니다.']);
  });

  it('다음 틱의 알림·단추 든 알림·같은 틱의 둘째 알림은 그대로 읽힌다(기록 줄 하나에 조용한 알림 하나)', async () => {
    const cmd = commandLine();
    cmd.print('도면을 저장했습니다.');
    await Promise.resolve();
    toast('클립보드에 쓰지 못했습니다.', 'warn');
    expect(spokenToasts()).toEqual(['클립보드에 쓰지 못했습니다.']);
    cmd.print('[알림] 끝');
    toast('새 버전이 있습니다.', 'info', 0, { label: '새로 고침', run() {} });
    toast('끝', 'info', 6000);
    toast('열린 도면이 없습니다.', 'warn');
    expect(allToasts()).toEqual(['클립보드에 쓰지 못했습니다.', '새 버전이 있습니다.', '끝', '열린 도면이 없습니다.']);
    expect(spokenToasts()).toEqual(['클립보드에 쓰지 못했습니다.', '새 버전이 있습니다.', '열린 도면이 없습니다.']);
  });

  it('명령행이 없으면(시작 전·명령행 없는 시험) 오류 알림은 전처럼 role=alert', () => {
    const t = toast('도면을 열지 못했습니다.', 'error', 9000);
    expect(t.getAttribute('role')).toBe('alert');
    expect(t.hasAttribute('aria-hidden')).toBe(false);
  });
});

describe('다) 소스 셈 — 상태 글을 알리는 칸과 기록 줄 뒤 알림 짝', () => {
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

  it('알림 영역 칸 — aria-live 셋(알림 줄·휴대폰 보기 카드를 감싼 칸·명령행 기록)과 기록 줄의 aria-live off(399차 — 한 번에 읽는 줄 수)', () => {
    // commandline 넷: 기록 칸 polite 하나 + 줄의 off 넣기·보기·빼기(399차 — 1초에 읽는 줄 수 LOG_BURST, 끝 줄은 새 마디로 한 번)
    expect(count(/'aria-live'/g)).toEqual({ 'src/app/commandline.ts': 4, 'src/app/ui/dom.ts': 1, 'src/app/ui/mobileview.ts': 1 });
  });

  it('role status·alert·log 칸 — 표의 #1~#7(대화 상자 안 오류·상태 글은 셈 밖이되 새로 생기면 표에)', () => {
    expect(count(/\brole: '(?:status|alert|log)'|setAttribute\('role', '(?:status|alert|log)'\)/g)).toEqual({
      'src/app/annot2-leader.ts': 1,
      'src/app/arctext.ts': 1,
      // 790차: 여러 도면 바꾸기 창의 상태와 오류
      'src/app/batch-ui.ts': 2,
      // 791차: 여러 도면 비교 창의 상태와 오류
      'src/app/compareset-ui.ts': 2,
      // 793차: 여러 도면 점검 창의 상태와 오류
      'src/app/checkset-ui.ts': 2,
      // 795차: 보낼 묶음 창의 상태, 겹친 이름, 오류
      'src/app/sendset-ui.ts': 3,
      // 797차: 모형에 든 도면 창의 상태와 오류
      'src/app/modelsheets-ui.ts': 2,
      // 798차: 면적 산출 근거 창의 상태와 오류
      'src/app/basis-ui.ts': 2,
      // 794차: 여러 도면 수량 창의 상태와 오류
      'src/app/qtyset-ui.ts': 2,
      // 792차: 표제란 고치기 창의 상태와 오류
      // 801차: 배치 한꺼번에 만들기 창의 상태 줄과 오류 줄
      'src/app/layoutset-ui.ts': 2,
      // 800차: 두 말 도면 창의 상태 줄과 오류 줄
      'src/app/wordset-ui.ts': 2,
      'src/app/titleset-ui.ts': 2,
      // 806차: 개정 표시 창의 상태 줄과 오류 줄
      'src/app/reviseset-ui.ts': 2,
      'src/app/commandline.ts': 1,
      'src/app/constraints.ts': 1,
      'src/app/copytolayer.ts': 1,
      'src/app/dimstyle.ts': 1,
      'src/app/fieldcmds.ts': 1,
      'src/app/filecmds-layout.ts': 1,
      // 399차: 도면층 수 상태 줄의 role=status는 팔레트의 늘 있는 칸으로(ui/palettes.ts) — 상태 줄은 다시 그릴 때마다 새로 만들어 글이 든 채 붙었다
      'src/app/layerfilter-ui.ts': 3,
      'src/app/mgr-ui.ts': 1,
      'src/app/mlinecmds.ts': 1,
      'src/app/polar-addlist.ts': 1,
      'src/app/refedit-ui.ts': 1,
      // 785차 둘: 비교의 바뀐 것 목록 — 견주는 중이라는 말과 고른 줄의 온 글(글이 달라졌을 때만 바꾼다)
      'src/app/comparelist-panel.ts': 2,
      // 777차: 방 면적표의 합계(글이 달라졌을 때만 바꾼다), 783차: 도면층 물량표의 합계(같음), 802차: 평면 치수를 넣은 결과, 803차: 점 번호를 넣은 결과
      'src/app/layerqty-panel.ts': 1,
      'src/app/plandim-ui.ts': 1,
      'src/app/pointset-ui.ts': 1,
      'src/app/runqty-ui.ts': 1,
      // 808차: 기호 세기 판의 결과
      'src/app/symbolcount-ui.ts': 1,
      // 810차: 주차 구획 판의 결과
      'src/app/parking-ui.ts': 1,
      // 811차: 계단 판의 결과
      'src/app/stairs-ui.ts': 1,
      // 812차: 관로 판의 결과
      'src/app/sewer-ui.ts': 1,
      // 813차: 철근 판의 결과
      'src/app/rebar-ui.ts': 1,
      // 815차: 보 · 기둥 판의 결과
      'src/app/frame-ui.ts': 1,
      'src/app/steel-ui.ts': 1,
      // 816차: 벽 판의 결과
      'src/app/wallqty-ui.ts': 1,
      // 818차: 물량 내역서 판의 결과
      'src/app/bill-ui.ts': 1,
      'src/app/billdiff-ui.ts': 1,
      'src/app/bim-ui.ts': 1,
      // 819차: 전개도 판의 결과
      'src/app/elev-ui.ts': 1,
      // 820차: 타일 나누기 판 — 위와 같다
      'src/app/tile-ui.ts': 1,
      // 822차: 전기 회로 판 — 위와 같다
      'src/app/circuit-ui.ts': 1,
      // 823차: 조도 계산 판 — 위와 같다
      'src/app/light-ui.ts': 1,
      'src/app/cover-ui.ts': 1,
      // 817차: 기초 · 슬래브 판의 결과
      'src/app/slab-ui.ts': 1,
      'src/app/roof-ui.ts': 1,
      'src/app/pave-ui.ts': 1,
      'src/app/ceil-ui.ts': 1,
      'src/app/coat-ui.ts': 1,
      // 805차: 지반 판의 결과
      'src/app/terrain-ui.ts': 1,
      'src/app/roompanel.ts': 1,
      // 787차: 높이의 틀린 값, 778차: 막을 틈의 틀린 수(값을 받을 때만 글이 든다)
      'src/app/roomfin-ui.ts': 1,
      'src/app/roomset.ts': 1,
      'src/app/startup.ts': 1,
      'src/app/tablecmds.ts': 1,
      'src/app/textedit/styledlg.ts': 1,
      'src/app/ui/dom.ts': 2,
      'src/app/ui/mobileview.ts': 1,
      'src/app/ui/palettes.ts': 1,
      // 시작 화면 열기 실패 안내 상자: 만들 때 alert, 보일 때 같은 틱 기록이 읽히면 role을 빼고 아니면 다시 alert(399차)
      'src/app/ui/shell.ts': 2,
    });
    // 알림 줄의 오류 알림(조용한 알림이 아니면 role=alert)
    expect(count(/\brole: kind === 'error'/g)).toEqual({ 'src/app/ui/dom.ts': 1 });
    // 상태 막대 글 칸(공간·단위·선택 수 — 표 #9·#10, 좌표 #8은 셈 밖)
    expect(count(/class: 'status-text'/g)).toEqual({ 'src/app/ui/shell.ts': 3 });
  });

  it('기록 줄은 CommandLine.print 한 곳이 붙이고, 붙인 뒤 알림 줄에 알린다 — 기록 칸 role=log', () => {
    const cl = SRC.get('src/app/commandline.ts')!;
    expect(cl).toContain("this.hist.setAttribute('role', 'log');");
    expect(cl).toContain("this.hist.setAttribute('aria-live', 'polite');");
    expect(cl.match(/this\.hist\.append\(/g)).toHaveLength(1);
    // 기록 줄을 붙인 뒤(같은 함수 안 — 줄 다섯 안; 404차가 맨 아래로 굴린 때의 보이는 높이 적기 한 줄을 더함) 알린다
    expect(cl).toMatch(/this\.hist\.append\(div\);(?:\n[^\n]*){0,4}\n\s*noteLogged\(this\.el\);\n\s*\}/);
    const dom = SRC.get('src/app/ui/dom.ts')!;
    expect(dom).toContain('export function noteLogged(el: Element): void {');
    expect(dom).toContain('const quiet = !action && logged !== null && logShown(logged);');
    // 기록 칸에 직접 줄을 붙이는 다른 길 없음(.cmd-history를 읽는 곳은 번역층 고르개뿐 — 389차: MULTIPLE의 마지막 줄 읽기는 화면 글이 아니라
    // 명령행 지켜보기의 원문으로 바뀌어 util2-misc.ts에서 빠졌다)
    expect(count(/cmd-history/g)).toEqual({ 'src/app/commandline.ts': 1, 'src/app/fileguard.ts': 1 });
  });

  // 401차: 끌어 놓은(고른) SHX 글꼴 불러옴 줄과 알림(ui/shell.ts openFiles — SHXFONTS(shxfonts.ts) 짝과 같은 꼴) 하나 더
  it('기록 줄 바로 뒤(여섯 줄 안) 알림을 부르는 짝 9 — 사이에 await이 없어 같은 틱(조용한 알림)', () => {
    const pairs: Record<string, number> = {};
    for (const [f, t] of SRC) {
      const ls = t.split('\n');
      ls.forEach((line, i) => {
        if (!/\btoast\(/.test(line) || /export function toast\(/.test(line)) return;
        const before = ls.slice(Math.max(0, i - 6), i + 1).join('\n');
        if (!/\.print\(/.test(before)) return;
        expect(before.slice(before.lastIndexOf('.print(')), `${f}:${i + 1}`).not.toMatch(/\bawait\b/);
        pairs[f] = (pairs[f] ?? 0) + 1;
      });
    }
    expect(Object.fromEntries(Object.entries(pairs).sort(([a], [b]) => a.localeCompare(b)))).toEqual({
      'src/app/app.ts': 2,
      'src/app/lisp-host.ts': 1,
      'src/app/refedit.ts': 1,
      'src/app/refs.ts': 1,
      'src/app/shxfonts.ts': 1,
      'src/app/ui/mobileview.ts': 1,
      'src/app/ui/shell.ts': 1,
      'src/app/xcompare.ts': 1,
    });
  });
});
