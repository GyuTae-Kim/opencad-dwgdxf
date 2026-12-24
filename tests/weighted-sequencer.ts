import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { BaseSequencer, type TestSpecification } from 'vitest/node';

/**
 * CI 2차(시험 조각 고르게): `vitest run --shard=i/n`의 기본 나눔은 파일 경로 해시로 같은 수씩이라 무거운 시험 파일이 한 조각에 몰렸다
 * (2026-11-28 CI — 조각 1·2·3의 시험 시간 합 84·180·137초, 걸린 시간 80·120·106초: draw-limits 52초·hatch-fill 25초·large-arrays111 21초가 조각 2).
 * 앞 CI 실행에서 잰 파일 시간(`tests/shard-weights.json`, ms)에 파일마다 여는 비용(PER_FILE_MS — transform·import 어림)을 더해,
 * 무거운 파일부터 지금 가장 가벼운 조각에 넣는다. 모든 조각이 같은 표·같은 파일 목록으로 같은 나눔을 셈하므로 겹치거나 빠지는 파일이 없다.
 * 표에 없는 새 파일은 표의 가운데 값으로 본다. 조각을 쓰지 않는 실행(`npx vitest run`)에는 닿지 않는다.
 * 표를 새로 만들 때: CI 시험 조각 기록의 「✓ tests/… (N tests) Xms」 줄에서 파일·ms를 모은다.
 * CI 16차: 실행 한 번의 기록으로 만들면 러너마다 시간이 ±15% 달라(같은 시험의 합 323~440초) 다음 실행에서 다시 기운다 — CI 13차 둘째(332차 기록 한 번) 뒤
 * 다섯 번 가운데 넷에서 조각 1이 가장 가벼웠다(조각 사이 시험 시간 합 차 31~65초). 무거운 시험 몇이 실행마다 크게 흔들려(robust/draw-limits 26~49초·alloc-failure 16~31초)
 * 평균으로도 그 흔들림은 남는다 — 최근 실행 여섯 번 가운데 파일마다 가장 긴 시간으로 만들고(하나 빼고 맞춰 본 밖 표본에서 가장 무거운 조각의 시험 시간 합이
 * 옛 표 평균 208.1초 → 199.5초), 기록에 없는 건너뛴 시험(↓ — oracle·fixtures)은 1. 더 고르려면 흔들리는 무거운 파일을 나눈다(CI 13차 꼴).
 * 402차: 표에 없던 새 파일 열넷(가운데 값 179 ms로 셈 — CI는 1.2~2.7초)을 넣고, 파일마다 지금 표 값과 최근 실행 둘(#456·#457)의 가장 긴 값으로 올렸다
 * (실행 둘로 표를 통째로 바꾸면 하나 빼고 맞춘 밖 표본에서 가장 무거운 조각이 오히려 늘었다 — 78.6·80.2 → 81.2·82.9초; 가장 긴 값 꼴은 76.9·79.8초).
 * 410차: 조각 시간 차이를 러너 CPU로 맞춰 보면(7763 기준 몫 — 9V74 1.25·9V45 1.56·6975P-C 1.44·8573C 1.18) 남는 기울기는 표가 1초 넘게 가볍게 본
 * 파일 넷과 표에 없던 406~409차 새 파일 넷 몫이다 — 그것만 러너 맞춘 가장 긴 값으로 올렸다(하나 빼고 맞춘 밖 표본 셋의 가장 무거운 조각 평균 85.8 → 81.9초;
 * 표 전체를 가장 긴 값으로 올리면 83.3, 통째로 새로 하면 85.2초).
 * 427차: 최근 성공 PR 다섯(422~426차)의 파일마다 가장 긴 값으로 올리기만 했다(내리지 않음 — 올린 193, 표에 없던 406~426차 새 파일 16 포함).
 * 다섯 실행에 다시 나눈 가장 무거운 조각 시험 합 평균 84.1 → 78.0초(밖 표본 — 넷으로 만든 표를 다섯째에 — 78.2초). 통째로 새로(479개를 내림)는
 * 74.7초였지만 내리기라 두었다. 러너 CPU 몫(위 410차)으로 바꿔 보면 92.1 → 90.1초 — 조각 시간 폭(한 실행 안 52~87초)은 러너 세대 몫이 더 크다
 */
const PER_FILE_MS = 600;
/**
 * 불러온 모듈을 나눠 쓰는 파일(tests/shared-files.ts)을 여는 비용. 앞 파일이 불러온 것을 쓰므로 거의 들지 않는다. 대신 그 파일들이 여러 조각에 흩어지면 조각마다 일꾼 넷이 앱을 다시 불러와
 * 나눠 쓰는 뜻이 없다(2026-12-25: 일곱 조각에 흩었더니 CI의 일이 6%만 줄었다) — 앞 조각부터 채워 되도록 적은 조각에 몬다.
 */
const PER_SHARED_MS = 60;

export class WeightedSequencer extends BaseSequencer {
  override async shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const shard = this.ctx.config.shard;
    if (!shard) return files;
    const load = new Array<number>(shard.count).fill(0);
    const out: TestSpecification[] = [];
    const items = this.heavyFirst(files);
    const full = items.reduce((s, x) => s + x.w, 0) / load.length;
    let at = 0;
    for (const item of items) {
      if (!item.shared) continue;
      while (at < load.length - 1 && load[at]! + item.w > full) at++;
      load[at] = load[at]! + item.w;
      if (at === shard.index - 1) out.push(item.spec);
    }
    for (const item of items) {
      if (item.shared) continue;
      let k = 0;
      for (let i = 1; i < load.length; i++) if (load[i]! < load[k]!) k = i;
      load[k] = load[k]! + item.w;
      if (k === shard.index - 1) out.push(item.spec);
    }
    return out;
  }

  /**
   * 481차(SKP 372차 꼴 — 임계 경로 다시 재기): 조각 안 차례도 같은 무게 큰 것부터. 결과 캐시가 없는 CI에서 vitest 기본 차례(BaseSequencer.sort)는 파일 바이트 큰 것부터라,
   * 본문(화면 모으기)을 i18n-screens327-shared.ts에 둔 얇은 i18n-screens327-<언어> 다섯(3~5 KB·CI 4.2~11.4초)이 늘 그 조각 바이트 차례 91~106번째(112개 가운데)에 놓여
   * 조각 맨 끝에 혼자 돌았다 — #533~#536 PR 실행 넷의 조각 28개 가운데 20개에서 끝 파일이 그 다섯(혼자 꼬리 2.3~9.8초), 가장 늦은 조각(가장 큰 단일 단계 —
   * vitest 82~88초)은 넷 가운데 셋이 그 꼬리에 묶였다. 그 실행들의 파일 시간으로 흉내 내면 가장 늦은 조각 창 평균 −1.0초(여는 몫을 창에 맞춘 꼴)~−4.6초(혼자 꼬리의
   * 빈 일꾼 몫을 고루 나눈 꼴). 나눔(어느 파일이 어느 조각)은 그대로. 조각을 쓰지 않는 실행(npm test·로컬 vitest — 결과 캐시로 실패한 것·느린 것부터)은 vitest 기본 차례 그대로.
   * 이 순서기를 쓰면 vitest는 --sequence.shuffle.files의 RandomSequencer를 고르지 않는다(설정 풀이가 sequencer ??=) — 차례 섞기와의 맞물림은 sort를 덮기 전과 같다. tests/order481이 본다
   */
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    if (!this.ctx.config.shard) return super.sort(files);
    return this.heavyFirst(files).map((item) => item.spec);
  }

  /** 파일마다 무게(표 값 — 표에 없으면 표의 가운데 값) + PER_FILE_MS, 무거운 것부터(같으면 경로 사전 차례) */
  private heavyFirst(files: TestSpecification[]): { spec: TestSpecification; key: string; w: number; shared: boolean }[] {
    const root = this.ctx.config.root;
    const weights = JSON.parse(readFileSync(join(root, 'tests', 'shard-weights.json'), 'utf8')) as Record<string, number>;
    const known = Object.values(weights).sort((a, b) => a - b);
    const fallback = known.length ? known[Math.floor(known.length / 2)]! : 0;
    return files
      .map((spec) => {
        const key = relative(root, spec.moduleId).split('\\').join('/');
        const shared = spec.project?.name === 'shared';
        return { spec, key, w: (weights[key] ?? fallback) + (shared ? PER_SHARED_MS : PER_FILE_MS), shared };
      })
      .sort((a, b) => b.w - a.w || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  }
}
