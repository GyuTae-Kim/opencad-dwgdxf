/**
 * 한 일꾼이 불러온 모듈을 나눠 쓰며 잇달아 돌릴 시험 파일들(vite.config.ts test.projects). 시험이 아니다.
 *
 * vitest는 시험 파일마다 새 환경에서 앱의 코드를 처음부터 다시 불러온다. 파일이 천 개가 넘어 CI에서 시험에 드는 일의 46%(2,019초 가운데 938초)가 그것이었다(2026-12-25).
 * 화면(jsdom)도 전역도 건드리지 않는 파일은 앞 파일이 불러온 것을 그대로 써도 답이 같다: 528개를 다섯 가지로 묶어 돌려 모두 통과했고, 80개를 견준 CPU가 64.7초에서 25.1초로 줄었다.
 *
 * 나눠 쓰지 않는 것(저마다 새 환경): 환경을 따로 고른 파일, 모듈 · 전역 · 시계 · 환경 변수를 바꿔 끼우는 파일(OWN), 무거운 파일(HEAVY — 기억을 많이 쓰거나 오래 걸려 이어 돌릴 까닭이 없다).
 * 여기 든 시험이 혼자 돌 때는 통과하고 CI에서만 실패하면 앞 파일이 모듈의 상태를 남긴 것이다: 그 파일이 상태를 되돌리게 하거나, 머리에 「@vitest-environment node」를 적어 떼어 낸다.
 */
import { readdirSync, readFileSync } from 'node:fs';

const OWN = /@vitest-environment\s|\bvi\.(?:mock|doMock|hoisted|stubGlobal|stubEnv|useFakeTimers|spyOn|resetModules)\b|\bglobalThis\s*[[.(]|as never as \{|\bprocess\.(?:env\.\w+\s*=[^=]|chdir|on)\b|\bdelete process\./;
/** 이보다 무거운 파일은 따로 돌린다(tests/shard-weights.json, ms) */
const HEAVY = 4000;

/** 나눠 쓸 시험 파일들. 시험을 돌릴 때만 훑는다(빌드도 이 설정을 읽는다) */
export function sharedFiles(): string[] {
  if (!process.env.VITEST) return [];
  const weights = JSON.parse(readFileSync('tests/shard-weights.json', 'utf8')) as Record<string, number>;
  return readdirSync('tests', { recursive: true, encoding: 'utf8' })
    .map((f) => `tests/${f.split('\\').join('/')}`)
    .filter((f) => f.endsWith('.test.ts') && (weights[f] ?? 0) <= HEAVY && !OWN.test(readFileSync(f, 'utf8')))
    .sort();
}
