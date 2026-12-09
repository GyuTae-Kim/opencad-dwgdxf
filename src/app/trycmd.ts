/**
 * 써 보기 주소(?sample&cmd=<명령>): AutoCAD 명령어 사전 쪽(autocad-commands/)의 「써 보기」 링크가 예제 도면을 연 뒤 그 명령을 시작한다.
 * - 이름은 사전 자료의 써 보기 목록(site/commands/try.json — tests/commands/catalog.ts 규칙으로 뽑은 도면 작업 명령)에 든 등록 이름만 받는다.
 *   별칭(L)·명령행 앞붙이(_LINE·'ZOOM)·목록 밖 이름(저장·내보내기·파일·출력·설정·클립보드 …)은 받지 않는다. 대소문자는 가리지 않는다(line → LINE).
 * - 예제 도면이 열린 때만(다른 도면이 앞에 있거나 예제를 받지 못했거나 받는 동안 사용자가 명령을 시작했으면 시작하지 않는다).
 * - 휴대폰 보기 모드(app.viewOnly — 명령행·편집 리본이 없다)에서는 보기 모드가 여는 명령(재기·전체 보기·점 좌표 — VIEW_COMMANDS)만 시작하고
 *   나머지는 예제만 연다(248차: 보기 모드의 직전 명령 반복도 그 명령만 다시 돌린다). 편집 화면으로 바꾸면 사전의 명령을 쓸 수 있다.
 */
import names from '../../site/commands/try.json';
import type { App } from './app';
import { VIEW_COMMANDS } from './ui/mobileview';

const TRY: ReadonlySet<string> = new Set(names);

/** 예제 도면 이름(Shell.openSample이 여는 public/samples/opencad-sample.dxf) */
export const SAMPLE_NAME = 'opencad-sample.dxf';

/** 주소의 cmd 값 → 시작할 명령 이름(써 보기 목록의 이름이 아니면 null) */
export function tryCommandName(raw: string | null | undefined): string | null {
  const name = (raw ?? '').trim().toUpperCase();
  return TRY.has(name) ? name : null;
}

/**
 * 예제 도면을 연 뒤 주소의 명령을 시작한다(시작했으면 그 이름, 아니면 null). 예제를 받는 동안 사용자가 다른 도면을 열었거나(예제가 앞에 없음)
 * 명령을 시작했으면(도는 명령이 있음) 시작하지 않는다 — 사용자가 한 일을 덮지 않게
 */
export function startTryCommand(app: App, raw: string | null | undefined): string | null {
  const name = tryCommandName(raw);
  if (!name || app.active?.name !== SAMPLE_NAME || app.busyCommand || (app.viewOnly && !VIEW_COMMANDS.has(name))) return null;
  void app.run(name);
  return name;
}
