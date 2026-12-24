/**
 * 모든 시험 파일 공용 준비(vite.config.ts의 test.setupFiles): 시험이 끝날 때마다 이벤트 고리를 한 번 돌려준다
 * (까닭은 tests/event-loop.ts).
 * jsdom 시험 파일은 파일 끝에 앱이 건 시계를 모두 비운다(391차 — 까닭과 차례는 tests/file-end-timers.ts). 이 afterAll은 setupFiles라 먼저 등록되어
 * 그 파일 자신의 afterAll 고리들 뒤에 돈다. node 환경 파일은 건드리지 않는다.
 * 아무 일 없이 오래 기다리는 시험을 알리고 막는다(tests/idle-wait.ts).
 * 화면 시험의 요소 찾기를 빠른 것으로 바꾼다(tests/fast-dom.ts, 781차 — 답은 같다).
 * 앱의 코드를 시험 파일마다 다시 컴파일하지 않는다(tests/compile-cache.ts, 782차 — 다른 것을 불러오기 전에 켜야 해 맨 앞에 둔다).
 */
import './compile-cache';
import { afterAll, afterEach } from 'vitest';
import { yieldToEventLoop } from './event-loop';
import { installFileEndTimers } from './file-end-timers';
import './fast-dom';
import './idle-wait';

afterEach(yieldToEventLoop);

const fileEnd = installFileEndTimers();
if (fileEnd) afterAll(() => fileEnd.close());
