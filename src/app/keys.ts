/**
 * Ctrl(맥은 ⌘) 단축키 가운데 AutoCAD 2026의 제도 보조·입력 키(Shift·Alt 없이):
 *   Ctrl+G 격자, Ctrl+B 스냅, Ctrl+L 직교, Ctrl+F 객체 스냅, Ctrl+U 극좌표, Ctrl+H PICKSTYLE(그룹 선택),
 *   Ctrl+I 상태 막대 좌표 표시 돌리기(COORDS), Ctrl+K 하이퍼링크, Ctrl+0 화면 정리, Ctrl+8 빠른 계산기, Ctrl+J·Ctrl+M Enter, Ctrl+\ 취소.
 * 브라우저가 페이지에 넘기지 않는 조합(Ctrl+N·W·T·Tab, 맥의 ⌘H·⌘M·⌘Q)은 여기서 다룰 수 없다.
 * 열기·저장·명령 취소 같은 그 밖의 Ctrl 키는 app.ts onKey가 직접 다룬다.
 */
export type Toggle = 'grid' | 'snap' | 'ortho' | 'osnap' | 'polar' | 'pickstyle' | 'coords';

export type KeyAction = { toggle: Toggle } | { run: string } | { enter: true } | { cancel: true };

const MAP: Record<string, KeyAction> = {
  g: { toggle: 'grid' },
  b: { toggle: 'snap' },
  l: { toggle: 'ortho' },
  f: { toggle: 'osnap' },
  u: { toggle: 'polar' },
  h: { toggle: 'pickstyle' },
  i: { toggle: 'coords' },
  k: { run: 'HYPERLINK' },
  '0': { run: 'CLEANSCREENON' },
  '8': { run: 'QUICKCALC' },
  j: { enter: true },
  m: { enter: true },
  '\\': { cancel: true },
};

/**
 * 단축키로 읽을 글자(377차 — 입력기·자판 배치 감사). 적힌 글자(e.key)가 먼저다: 라틴 자판(AZERTY·Dvorak·독일어)은 적힌 글자 그대로
 * (악센트 글자·Dvorak 기호 키도 — AZERTY Ctrl+Z는 물리 키 KeyW여도 z, Dvorak의 ; 자리 KeyZ는 ;).
 * 적힌 글자가 라틴 밖 문자 글자(한글 ㅋ·키릴 я·かな)이거나 입력기가 가로챈 Process일 때만 물리 키(e.code)의 라틴 글자로(KeyZ → z).
 * 숫자 줄(Digit0~9)은 물리 키로 — AZERTY는 Shift 없이 &·é·à를 적어 적힌 글자로는 Ctrl+1이 닿지 않는다(전부터 Ctrl+0·Ctrl+8이 이 꼴, 운영 체제 바로 가기도 숫자 줄 자리).
 * 글자 하나가 아닌 키(Tab·PageDown)는 그 이름의 소문자
 */
export function shortcutKey(ev: { key: string; code?: string }): string {
  const digit = /^Digit([0-9])$/.exec(ev.code ?? '')?.[1];
  if (digit) return digit;
  const letter = /^Key([A-Z])$/.exec(ev.code ?? '')?.[1];
  if (letter && (ev.key === 'Process' || (/^\p{L}$/u.test(ev.key) && !/^\p{Script=Latin}$/u.test(ev.key)))) return letter.toLowerCase();
  return ev.key.toLowerCase();
}

/** 입력기(한글·일본어 등)가 조합 중인 키(377차): isComposing, 또는 Safari처럼 조합을 끝내는 키를 keyCode 229로만 알리는 꼴(tablecell.ts 29차와 같은 판정) */
export function composing(ev: { isComposing?: boolean; keyCode?: number }): boolean {
  return !!ev.isComposing || ev.keyCode === 229;
}

/**
 * 글자 하나를 친 키인지(452차 — AltGr·Option 감사): 수식 키 없는 글자 키, 그리고 AltGr·맥 Option으로 친 특수 글자.
 * 독일어·폴란드어·프랑스어 자판은 @·{·[·]·}·\·|·€·~를 AltGr로 친다 — 윈도 브라우저는 AltGr를 Ctrl+Alt로 보내고(getModifierState('AltGraph') 참),
 * 맥은 Option+키로 특수 글자를 친다(altKey 참, key는 그 글자). 전에는 도면에서 친 글자를 명령행·고른 표 셀로 보내는 길이 Ctrl·Alt가 붙은 키를 모두 버려
 * 상대 좌표 @(AltGr+Q·Option+L)를 칠 수 없었다. Ctrl·⌘ 단축키, Alt(Ctrl+Alt)와 함께인 라틴 글자·숫자·빈칸(윈도 Alt+Q = q는 브라우저 메뉴 키,
 * US 자판 Ctrl+Alt+7 = 7, 맥 Option+빈칸 = 줄 바꿈 없는 빈칸)과 죽은 키는 글자가 아니다
 */
export function typedChar(ev: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; getModifierState?(key: string): boolean }): boolean {
  if (ev.key.length !== 1 || ev.metaKey) return false;
  const altGraph = !!ev.getModifierState?.('AltGraph');
  if (!ev.altKey) return !ev.ctrlKey || altGraph;
  return altGraph || !/^[a-z0-9\s]$/i.test(ev.key);
}

/**
 * 두벌식 자판에서 호환 자모(U+3131 ㄱ ~ U+3163 ㅣ 차례)가 있는 키. 쌍자음·ㅒ·ㅖ는 Shift(대문자), 겹받침·겹모음은 두 키.
 * CHO·JONG은 음절의 초성·종성 번호 → 그 호환 자모의 이 표 자리(중성은 30 + 번호 — 모음은 호환 자모에서 차례 그대로)
 */
const DUBEOLSIK = 'r R rt s sw sg e E f fr fa fq ft fx fv fg a q Q qt t T d w W c z x v g k o i O j p u P h hk ho hl y n nj np nl b m ml l'.split(' ');
const CHO = [0, 1, 3, 6, 7, 8, 16, 17, 18, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29];
const JONG = [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 19, 20, 21, 22, 23, 25, 26, 27, 28, 29];

/**
 * 한글 자판(두벌식)을 켠 채 친 글을 같은 자리의 라틴 글자로(377차): 자모는 표 하나로, 조합된 음절(가~힣)은 유니코드 음절 공식
 * (0xAC00 + (초성 × 21 + 중성) × 28 + 종성)으로 초·중·종성으로 나눠 친 차례대로(ㅣㅑㅜㄷ → line, 챡칟 → circle). 한글이 아닌 글자는 그대로
 */
export function hangulKeys(s: string): string {
  let out = '';
  for (const ch of s) {
    const c = ch.charCodeAt(0);
    const i = c - 0xac00;
    if (i >= 0 && i < 11172) {
      const t = i % 28;
      out += DUBEOLSIK[CHO[Math.floor(i / 588)]!]! + DUBEOLSIK[30 + (Math.floor(i / 28) % 21)]! + (t ? DUBEOLSIK[JONG[t - 1]!]! : '');
    } else out += DUBEOLSIK[c - 0x3131] ?? ch;
  }
  return out;
}

/** 명령 이름으로 한 번 더 찾을 글(377차): 두벌식 자리의 라틴 글자 + 전각 라틴(ＬＩＮＥ — 입력기 전각 모드)을 반각으로(NFKC는 자모를 바꾸므로 자모를 먼저 바꾼 뒤) */
export function latinName(s: string): string {
  return hangulKeys(s).normalize('NFKC');
}

/** Ctrl+키(Shift·Alt 없이)의 동작. 이 표에 없으면 null */
export function ctrlAction(ev: { key: string; code?: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }): KeyAction | null {
  if (!(ev.ctrlKey || ev.metaKey) || ev.shiftKey || ev.altKey) return null;
  // 적힌 글자가 먼저, 라틴 밖 자판(한글 등)은 같은 자리의 키로(KeyG → g — shortcutKey). \ 자리(Backslash)는 전처럼 물리 키
  const k = ev.code === 'Backslash' ? '\\' : shortcutKey(ev);
  return MAP[k] ?? null;
}

/**
 * 브라우저 몫으로 넘기는 수식 키 조합(459차 — 브라우저·OS 예약 단축키 감사). 앱 키(도움말 창 F1 표)는 수식 키 없는 F3·F5·Esc·Delete이고 글 편집기의
 * 다시 하기는 Ctrl+Y·Ctrl+Shift+Z인데, 그 갈래들이 수식 키를 보지 않아 도움말에 없는 조합까지 앱 일로 먹고 브라우저 기능을 막았다:
 * Shift+F3 앞 찾기 · Shift·Ctrl·⌘+F5 캐시 무시 새로 고침 · Shift+Esc 브라우저 작업 관리자 · Ctrl·⌘+Shift+Delete 사용 기록 삭제 · Ctrl·⌘+Shift+Y 내려받기(Firefox).
 * 앱 키 처리(app.ts onKey — 되풀이 포함)·명령행·글 편집기가 이 조합이면 아무것도 하지 않고 기본 동작도 막지 않는다
 */
export function browserKey(ev: { key: string; code?: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }): boolean {
  const mod = ev.ctrlKey || ev.metaKey;
  if (ev.key === 'F3' || ev.key === 'Escape') return ev.shiftKey;
  if (ev.key === 'F5') return ev.shiftKey || mod;
  if (ev.key === 'Delete') return mod && ev.shiftKey;
  return mod && ev.shiftKey && !ev.altKey && shortcutKey(ev) === 'y';
}

/**
 * 초점 칸이 글을 치는 칸인지(745차). 고르기 칸(select)·체크 상자·단추꼴 입력은 글이 없어 Ctrl+Z·A·C 같은 글 고치기 단축키를 쓰지 않는다 —
 * 그 칸에 초점이 남아 있어도(특성 팔레트에서 도면층을 고른 뒤 등) 앱 단축키가 받는다. 글자·Enter·화살표는 그 칸의 키 그대로(app.ts onKey)
 */
export function textEntry(t: Element | null): boolean {
  if (!t) return false;
  if (t.tagName === 'INPUT') return !/^(checkbox|radio|button|submit|reset|range|color|file|image)$/.test((t as HTMLInputElement).type);
  return t.tagName === 'TEXTAREA' || !!(t as HTMLElement).isContentEditable;
}

/**
 * 키를 누르고 있을 때(브라우저가 keydown을 repeat로 거듭 보낸다 — 처음 약 0.5초 뒤 30 ms 안팎마다, 384차) 처음 누름만 할 앱 키(app.ts onKey와 같은 조건):
 * 켜고 끄기 — F2·F3·F5·F7~F12·Ctrl+G·B·L·F·U·H·I·E·9·2, 한 번만 할 일 — F1·Ctrl+O·S·N·P·1·K·0·8·V·A·C·Shift+S·L·C·V
 * (402차 — Ctrl+A 모두 고르기·Ctrl+C 클립보드로 복사도: 되풀이마다 명령을 다시 시작해 1초에 31번 돌았다. 고른 것·복사한 것은 처음 누름과 같다).
 * 되돌리기·다시 하기(Ctrl+Z·Y·Shift+Z)·Ctrl+Tab·PageUp/Down·R·X·\·글자·화살표·Esc·Delete·Enter·Space는 되풀이 그대로
 * (Enter·Space·Ctrl+J·M의 직전 명령 반복은 pressEnter가 따로 본다). typing: 글 칸(친 글이 있는 명령행 포함), inCmd: 명령행
 */
export function onceKey(ev: { key: string; code?: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }, typing: boolean, inCmd: boolean): boolean {
  if (/^F([1235789]|1[012])$/.test(ev.key)) return true;
  const a = !typing || inCmd ? ctrlAction(ev) : null;
  if (a) return 'toggle' in a || 'run' in a;
  if (!(ev.ctrlKey || ev.metaKey) || ev.altKey) return false;
  const k = shortcutKey(ev);
  if (ev.shiftKey) return k === 's' || (!typing && /^[lcv]$/.test(k));
  return /^[o1ns9p]$/.test(k) || (!typing && /^[e2vac]$/.test(k));
}

/**
 * Ctrl(⌘) 한 번 누르기: Ctrl을 눌렀다가 그 사이 다른 키·클릭 없이 떼면 한 번 누른 것이다(다기능 그립의 Ctrl 순환).
 * Ctrl을 누른 채 찍기(그립 복사)·Ctrl 단축키는 누르기로 치지 않는다. 오래 누르고 있다가 떼도 치지 않는다.
 */
export class CtrlTap {
  private downAt: number | null = null;
  /** 이보다 오래 누르고 있으면 누르기가 아니다(밀리초) */
  constructor(private readonly maxHold = 1000) {}

  /** 키를 눌렀다(t: 밀리초) */
  keyDown(ev: { key: string; repeat?: boolean }, t: number): void {
    if (ev.key === 'Control' || ev.key === 'Meta') {
      if (!ev.repeat) this.downAt = t;
    } else this.downAt = null;
  }

  /** 키를 뗐다: Ctrl 한 번 누르기면 true */
  keyUp(ev: { key: string }, t: number): boolean {
    if (ev.key !== 'Control' && ev.key !== 'Meta') return false;
    const d = this.downAt;
    this.downAt = null;
    return d !== null && t - d <= this.maxHold;
  }

  /** 누르거나 끌었다(Ctrl을 누른 채 찍기·창 포커스 잃음) */
  cancel(): void {
    this.downAt = null;
  }
}
