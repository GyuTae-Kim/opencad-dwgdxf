/**
 * 사람에게 보이는 이름 목록의 차례 한 곳(456차): 화면 언어 꼴 비교에 숫자는 수로 — 「Layer9」 < 「Layer10」, 「T2」 < 「t3」 < 「T10」.
 * 고치기 전 도면층 판·블록 팔레트·삽입 대화 상자는 한국어 지역 고정 글자 차례(「Layer10」이 「Layer9」 앞)였고, BEDIT 목록은 지역 인자가 없어
 * 실행 환경 지역(작업자 ko_KR·CI C.UTF-8·사용자 브라우저)에 따라 한글·라틴 차례가 갈렸다. 화면 언어는 수·날짜 꼴과 같은 screenLocale(datetext.ts).
 * 대소문자·악센트는 같은 글자 다음 차례(Collator 기본 — 「a」 < 「B」 < 「é」). 지역마다 비교기를 한 번 만들어 둔다(모르는 꼬리표는 한국어).
 * 명령 이름·시스템 변수처럼 영문 고정 목록과 파일 차례 목록(배치 탭·선 종류)은 이 길을 쓰지 않는다.
 */
import { screenLocale } from './datetext';

const COLLATORS = new Map<string, Intl.Collator>();

function collator(lang: string): Intl.Collator {
  let c = COLLATORS.get(lang);
  if (!c) {
    let tag = 'ko';
    try {
      tag = Intl.Collator.supportedLocalesOf(lang)[0] ?? 'ko';
    } catch {
      // 꼬리표 꼴이 틀림(RangeError) — 한국어로 둔다
    }
    c = new Intl.Collator(tag, { numeric: true });
    COLLATORS.set(lang, c);
  }
  return c;
}

/**
 * 지금 화면 언어. 문서 뿌리 없는 문서(시험의 가짜 document — html lang을 못 읽어 screenLocale이 던진다)도 DOM 없는 곳처럼 한국어:
 * 목록 하나를 세우다 던지면 그 대화 상자·팔레트가 통째로 열리지 않는다(456차 끝 묶음 — BEDIT 가짜 문서 시험)
 */
function language(): string {
  try {
    return screenLocale();
  } catch {
    return 'ko';
  }
}

/** 사람에게 보이는 이름 둘의 차례(sort 비교 함수 꼴) — 지금 화면 언어 */
export function nameOrder(a: string, b: string): number {
  return collator(language()).compare(a, b);
}
