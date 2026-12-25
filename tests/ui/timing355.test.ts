// @vitest-environment jsdom
/**
 * 355차: 저절로 사라지는 알림의 시간 제한(WCAG 2.2 2.2.1 Timing Adjustable). 앱이 띄우고 시간이 지나면 저절로 닫는 내용은
 * (1) 누를 단추가 들었으면 시간으로 닫지 않거나 올림·초점 동안 시간을 멈추고, (2) 읽기만 하는 내용이면 같은 글이 다른 자리(명령행 기록 등)에
 * 남거나 올림·초점이 든 동안 시간을 멈추고 떠나면 다시 넉넉히(처음 시간 이상) 준다. 진행 막·여는 중처럼 일이 끝나면 닫히는 내용은 셈 밖이다.
 *
 * 가) 고친 것 — 알림 줄(ui/dom.ts toast): 단추 없는 알림은 시간(ms)이 지나면 닫혔고 포인터를 올려도 멈추지 않았다(경고·오류 가운데 명령행 기록에도
 *     남지 않는 글 — 클립보드·전체 화면·자동 저장본·도면 처리 모듈 다시 맞춤 등). 단추 든 알림은 ms를 주면 단추를 누르기 전에도 닫혔다(지금 부르는
 *     곳은 새 버전 알림 ms 0 하나). 가짜 시계로 본다.
 * 나) 소스 훑기: src의 시간 미룸(setTimeout·setInterval)과 알림을 띄우는 자리 수를 표와 견준다 — 표 밖 새 자리가 생기면 실패한다
 *     (시간으로 내용을 닫는지 보고 표에 더한다 — 표는 CHANGELOG 355차 절).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from '../../src/app/ui/dom';

const texts = () => [...document.querySelectorAll('.toast-text')].map((e) => e.textContent);
const enter = (t: Element) => t.dispatchEvent(new Event('pointerenter'));
const leave = (t: Element) => t.dispatchEvent(new Event('pointerleave'));

describe('가) 알림 줄 시간 닫힘(ui/dom.ts toast) — 가짜 시계', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('올리지 않으면 지금처럼 ms 뒤 닫힌다(기본 4.2초)', () => {
    toast('보기 링크를 복사했습니다.');
    vi.advanceTimersByTime(4199);
    expect(texts()).toEqual(['보기 링크를 복사했습니다.']);
    vi.advanceTimersByTime(1);
    expect(texts()).toEqual([]);
  });

  it('(2) 포인터를 올린 동안은 시간이 지나도 남고, 떠나면 처음 시간(8초)을 다시 준다', () => {
    const t = toast('클립보드에 쓰지 못했습니다.', 'warn', 8000);
    vi.advanceTimersByTime(7000);
    enter(t);
    vi.advanceTimersByTime(60_000);
    expect(texts()).toEqual(['클립보드에 쓰지 못했습니다.']);
    leave(t);
    vi.advanceTimersByTime(7999);
    expect(texts()).toEqual(['클립보드에 쓰지 못했습니다.']);
    vi.advanceTimersByTime(1);
    expect(texts()).toEqual([]);
  });

  it('(2) 초점이 든 동안도 멈춘다 — 올림과 초점이 둘 다 떠나야 다시 재고, 알림 안에서 옮긴 초점은 그대로 멈춤', () => {
    const t = toast('도면을 열지 못했습니다.', 'error', 9000);
    expect(t.getAttribute('role')).toBe('alert');
    t.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    enter(t);
    vi.advanceTimersByTime(30_000);
    leave(t);
    vi.advanceTimersByTime(30_000);
    expect(texts()).toEqual(['도면을 열지 못했습니다.']);
    const inner = document.createElement('button');
    t.append(inner);
    t.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: inner }));
    vi.advanceTimersByTime(30_000);
    expect(texts()).toEqual(['도면을 열지 못했습니다.']);
    t.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body }));
    vi.advanceTimersByTime(8999);
    expect(texts()).toEqual(['도면을 열지 못했습니다.']);
    vi.advanceTimersByTime(1);
    expect(texts()).toEqual([]);
  });

  it('(1) 단추 든 알림은 ms를 주어도 시간으로 닫지 않는다 — 닫기(✕)·단추로 닫는다', () => {
    const run = vi.fn();
    toast('새 버전이 있습니다.', 'info', 3000, { label: '새로 고침', run });
    toast('새 버전이 있습니다.', 'info', 0, { label: '새로 고침', run });
    vi.advanceTimersByTime(120_000);
    expect(document.querySelectorAll('.toast.has-action')).toHaveLength(2);
    (document.querySelector('.toast-close') as HTMLButtonElement).click();
    expect(document.querySelectorAll('.toast.has-action')).toHaveLength(1);
    (document.querySelector('.toast-action') as HTMLButtonElement).click();
    expect(run).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll('.toast')).toHaveLength(0);
  });

  it('같은 글 알림을 거듭 띄우면 옛 것은 빠지고 새 것의 시간만 잰다 — 올려 둔 옛 알림의 멈춤이 새 알림에 남지 않는다(271차)', () => {
    const a = toast('열린 도면이 없습니다.', 'warn');
    enter(a);
    const b = toast('열린 도면이 없습니다.', 'warn');
    expect(a.isConnected).toBe(false);
    vi.advanceTimersByTime(4200);
    expect(b.isConnected).toBe(false);
  });
});

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(join(ROOT, dir))) {
    const p = `${dir}/${n}`;
    if (statSync(join(ROOT, p)).isDirectory()) walk(p, out);
    else if (p.endsWith('.ts')) out.push(p);
  }
  return out;
}

const SRC = new Map(walk('src').map((f) => [f, read(f)]));

/** 파일마다 맞은 수(0은 뺌) */
function count(re: RegExp): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [f, s] of SRC) {
    const n = (s.match(re) ?? []).length;
    if (n) out[f] = n;
  }
  return out;
}

describe('나) 시간으로 닫는 자리 표(src 소스 훑기)', () => {
  it('src .ts를 모두 읽는다(훑기가 비지 않게)', () => {
    expect(SRC.size).toBeGreaterThan(600);
    expect(SRC.has('src/app/ui/dom.ts') && SRC.has('src/app/commands.ts')).toBe(true);
  });

  it('알림 줄의 시간 닫힘은 단추 없는 알림과 「되돌리기」 알림만, 올림·초점 동안 멈추는 도우미(closeAfter) 하나로', () => {
    const dom = SRC.get('src/app/ui/dom.ts')!;
    expect(dom).toContain('if (ms > 0 && !action) closeAfter(t, ms);');
    // 425차 하나 더: 지운 뒤 「되돌리기」 알림(undoToast — 지운 사본을 쥐어 24시간 뒤 닫혀 놓는다; 705차 WCAG 2.2.1 20 Hour Exception, 전 10초). 같은 도우미라 올림·초점·숨은 탭 동안 멈춘다
    expect(dom).toContain("const t = toast(text, 'info', 0, { label: '되돌리기', run: undo });\n  closeAfter(t, ms);");
    expect(dom.match(/\bcloseAfter\(/g)).toHaveLength(3);
  });

  it('알림을 띄우는 자리 58(ui/dom.ts는 정의와 되돌리기 알림 — 425차) — 모두 위 도우미를 지난다', () => {
    // 공유용 HTML 하나(오류 — 올림·초점 멈춤, 9초): 만들지 못한 까닭(빈 파일·200 MB 넘음)·저장 실패 글(sharehtml.ts — 메뉴에서 부르는 일이라 명령행 기록이 없다)
    // 파일 주소로 열기 하나(올림·초점 멈춤 — 안내, 보기 링크 복사와 같은 갈래): 「링크 복사」의 「이 파일을 여는 링크를 복사했습니다.」(openurl.ts copyOpenLink — 링크는 클립보드에 남음).
    // 다른 사이트 받기 실패는 app.ts reportFetchError의 같은 자리(단추 「원래 주소 열기」가 든 알림 — 누르거나 닫을 때까지)
    // 470차 하나(올림·초점 멈춤 — 경고, 다른 자리 없는 글): 파일 꼴 끌기인데 목록이 빈 놓기의 「파일을 읽지 못했습니다.」(ui/shell.ts drop — tests/app/latepick470)
    // 412차 하나(단추 든 알림 — 시간으로 닫지 않음): 언어 사전 조각을 받지 못함(pwa-app offerReload — 새 판 배포 뒤 옛 탭, 「새로 고침」 단추·같은 실패는 하나만)
    // 408차 하나(ms 0 — 시간으로 닫지 않음): 그래픽 문맥을 잃은 동안 「그래픽을 다시 준비하는 중…」(view.ts 잃음 듣개 — 되찾으면 뗌, tests/ui/contextlost408)
    // 400차 셋(올림·초점 멈춤 — 경고): 숨김·30초 시계 자동 저장이 남기지 못함(autosave — 한 번), 넣은 SHX 글꼴·불러온 펜 표를 이 브라우저에 남기지 못함(shxfonts·ctblib)
    // 401차 하나(올림·초점 멈춤 — 안내, 기록 줄 바로 뒤 조용한 알림): 끌어 놓은(고른) SHX 글꼴을 불러옴(ui/shell.ts openFiles — SHXFONTS와 같은 글)
    // 표(CHANGELOG 355차 절): 오류 알림은 명령행 기록에도 남고(열기·받기 실패·보기 모드 명령 밖 오류·LISP alert·외부 참조 바뀜·참조 연결 안내),
    // 경고·안내 가운데 다른 자리가 없는 글(클립보드·전체 화면·자동 저장본·도면 처리 모듈 다시 맞춤·공유 받기 실패·최근 문서 못 읽음 등)은 올림·초점 멈춤으로.
    // 370차 넷도 그 갈래(올림·초점 멈춤): 치수 스타일 비교 복사의 클립보드 없음·거절(dimstyle 2), 도면 복구 관리자 내려받기 실패(autosave — 상자는 그대로 열려 다시 누름),
    // 새 판 바꾸기를 하지 않은 까닭(pwa-app — 곧이어 단추 든 「새 버전이 있습니다」가 다시 뜸).
    // 단추 든 알림은 새 버전·조각 받기 실패 다시 읽기(pwa-app — ms 0) 둘.
    // 425차 하나(ui/dom.ts 정의 옆 — undoToast 안의 부름, 단추 든 알림이지만 24시간 — 705차, 전 10초): 최근 문서 ✕·「모두 지우기」 뒤 「되돌리기」(ui/shell.ts offerUndo가 부른다)
    expect(count(/\btoast\(/g)).toEqual({
      'src/app/app.ts': 3,
      'src/app/autosave.ts': 3,
      // 785차 둘(올림·초점 멈춤 — 안내): 「CSV 파일을 내려받았습니다.」(판의 단추 — 명령 밖), 끝이 없는 선이라 화면을 옮기지 않은 까닭
      'src/app/comparelist-panel.ts': 2,
      'src/app/ctblib.ts': 1,
      'src/app/ctxmenu.ts': 4,
      'src/app/dimstyle.ts': 2,
      'src/app/hyperlink.ts': 1,
      // 783차 넷(올림·초점 멈춤 — 안내): 고른 객체가 없음, 「CSV 파일을 내려받았습니다.」(판의 단추 — 명령 밖), 도는 명령이 있어 고르지 못함, 뷰포트 안에서는 화면을 옮기지 않음
      'src/app/layerqty-panel.ts': 4,
      'src/app/lisp-host.ts': 1,
      'src/app/openurl.ts': 1,
      'src/app/pwa-app.ts': 4,
      'src/app/refedit.ts': 1,
      'src/app/refs.ts': 1,
      // 777차 둘(올림·초점 멈춤 — 안내): 명령행이 숨은 보기 모드의 「CSV 파일을 내려받았습니다.」, 뷰포트 안에서 줄을 눌러 화면을 옮기지 못한 까닭
      // 779차 둘 더(올림·초점 멈춤 — 안내): 간직하지 못했다는 말(저장소가 막힘, 창마다 한 번), 고른 앞 목록의 배치가 이 도면에 없음
      // 798차 둘(올림·초점 멈춤 — 안내): 보기 모드에서는 CSV와 PDF로만 낸다는 말, 집은 테두리를 간직하지 못했다는 말(저장소가 막힘)
      'src/app/basis-ui.ts': 1,
      'src/app/sheetpick.ts': 1,
      'src/app/roomcmd.ts': 2,
      'src/app/roompanel.ts': 2,
      'src/app/sharehtml.ts': 1,
      'src/app/shxfonts.ts': 2,
      'src/app/ui/dom.ts': 2,
      'src/app/ui/mobileview.ts': 5,
      'src/app/ui/shell.ts': 6,
      // 692차 하나 더(ms 0 — 시간으로 닫지 않음): 잃은 뒤 10초 안에 못 되찾으면 「다시 준비하는 중」을 할 일 안내로 바꿈(view.ts — 되찾으면 뗌, tests/app/glstuck692)
      'src/app/view.ts': 2,
      'src/app/viewlink-app.ts': 5,
      'src/app/xcompare.ts': 1,
      'src/editor.ts': 1,
    });
  });

  it('시간 미룸 setTimeout 61·setInterval 2 —내용을 시간으로 닫는 것은 알림 줄과 DIST 여러 점 결과 표시뿐', () => {
    // 시간으로 닫는 내용: ui/dom.ts 알림 줄(위), commands.ts persistMarks(DIST·MEASUREGEOM 여러 점의 경로·누적 거리 표시 6초 — 같은 글 「거리 = …」가
    // 명령행 기록에 남음). 셈 밖: plot.ts 인쇄 전용 칸 정리(화면에 보이지 않음 — 60초 뒤 afterprint 대신), export.ts 내려받기 주소 풀기,
    // 그 밖은 초점 옮기기·다음 틀 미루기·머묾 판정(351차 표)·고침 묶기·명령 기다리기(DELAY)·둘러보기(setInterval — 창·비교·참조 편집 갱신, 자동 저장).
    // 새 타이머가 생기면 내용을 시간으로 닫는지 보고 표에 더한다
    expect(count(/\bsetTimeout\(/g)).toEqual({
      'src/app/aliasedit.ts': 1,
      'src/app/app.ts': 7,
      'src/app/arctext.ts': 1,
      'src/app/blkcmds-palette.ts': 3,
      'src/app/blockinsert.ts': 1,
      'src/app/commands.ts': 2,
      'src/app/compare-session.ts': 1,
      'src/app/compare.ts': 1,
      // 788차: 움직임이 멈춘 뒤 비교 화면의 번호를 다시 놓게 청함(내용을 닫지 않음)
      'src/app/comparenumbers.ts': 1,
      'src/app/copytolayer.ts': 1,
      'src/app/designcenter.ts': 1,
      'src/app/dimstyle.ts': 1,
      'src/app/editcmds2-qp.ts': 1,
      'src/app/edits.ts': 1,
      'src/app/export.ts': 1,
      // 749차: 필드의 객체를 손가락으로 고른 뒤 따라오는 click을 기다리는 둘(0ms·늦어도 0.4초 — 내용을 닫지 않고 상자를 다시 보인다)
      'src/app/fieldcmds.ts': 2,
      'src/app/lisp-host.ts': 1,
      'src/app/lisp.ts': 2,
      'src/app/mgr-ui.ts': 1,
      // 인쇄 전용 칸 정리 하나 + 716차 쪽을 만드는 걸음마다 화면이 그릴 틈 하나(0ms — 내용을 닫지 않음)
      'src/app/plot.ts': 2,
      'src/app/psltscale.ts': 1,
      'src/app/pwa-app.ts': 1,
      // 777차 둘(0ms — 내용을 닫지 않음): 방을 다시 재는 사이 화면이 그릴 틈(779차에 roomkeep.ts로 옮김), 명령이 끝난 다음 판의 단추 맞추기
      'src/app/roomcmd.ts': 1,
      'src/app/roomkeep.ts': 1,
      'src/app/script.ts': 2,
      'src/app/tablecmds.ts': 1,
      'src/app/textedit/editor.ts': 2,
      // 398차: 뒤로 단추 감시자의 「지금 Esc」 표지를 다음 일 차례에 내리는 0ms 하나(내용을 닫지 않음)
      'src/app/ui/dom.ts': 4,
      // 484차: 시작 화면 최근 문서 때 글을 다음 자정에 다시 쓰는 시계 하나(내용을 닫지 않음 — 날이 바뀐 때 글로, 시작 화면이 숨으면 쓰지 않음)
      'src/app/ui/shell.ts': 3,
      'src/app/util2-misc.ts': 1,
      'src/app/util2-ui.ts': 1,
      // 408차: 그림 내보내기가 그래픽 문맥을 되찾을 때까지 기다리는 마감 하나(whenRestored — 내용을 닫지 않음, 되찾으면 거둠)
      // 692차: 문맥을 잃은 뒤 10초 시계 하나(안내를 할 일 글로 바꿈 — 내용을 닫지 않음, 되찾으면 거둠)
      'src/app/view.ts': 4,
      'src/app/viewtools-vpmax.ts': 1,
      'src/app/viewtools.ts': 1,
      'src/app/xcompare.ts': 2,
      // 762차: 외부 참조를 이 도면의 LTSCALE로 다시 짓기 전에 배율이 멈추기를 기다림(내용을 닫지 않음)
      'src/app/xreflt.ts': 1,
      // DWG 버전 변환 쪽 내려받기 주소 풀기(export.ts와 같은 1초 — 내용을 닫지 않음)
      // 도구 쪽 공통 몸(DWG 버전 변환·PDF 변환 — 버전 변환 쪽 page.ts에서 옮김): 내려받기 주소 풀기
      'src/convert/tool.ts': 1,
      'src/editor.ts': 1,
    });
    // 394차: 둘러보기 다섯(창·비교·참조 편집 갱신)은 ui/dom.ts visibleInterval 한 자리로 — 탭이 숨은 동안 멈추고 보이면 다시(내용을 시간으로 닫지 않음)
    expect(count(/\bsetInterval\(/g)).toEqual({
      'src/app/autosave.ts': 1,
      'src/app/ui/dom.ts': 1,
    });
    // DIST 결과 표시의 6초는 같은 글이 명령행 기록에 남는 것이 근거 — 그 줄(distmulti.ts)이 빠지면 다시 본다
    expect(SRC.get('src/app/commands.ts')).toContain('}, 6000);');
    expect(SRC.get('src/app/distmulti.ts')).toContain("ctx.print(`거리 = ${v}`, 'res', totalResult(v));");
  });
});
