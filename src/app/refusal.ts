/** 고친 도면을 새 파일로 내지 않은 까닭의 글(여러 도면 표제란 고치기 — 792차에 두고 799차에 나눔). 보낼 묶음 만들기와 여러 도면 점검도 쓴다 */
import type { Refusal } from '../edit/batch/job';
import type { BatchReport, WriteWarning } from '../worker/protocol';
import { sourceLabel } from '../convert/rules';
import { wordsFor } from './compareset';
import { uiFill, uiText } from './i18n-text';
import { saveLossLines, saveLosses } from './saveloss';

/** 까닭마다 한 줄(화면 언어) */
export function refusalText(r: Refusal, source: BatchReport['source'] | undefined, warnings: readonly WriteWarning[]): string[] {
  if (r.why === 'lost') return [uiText('읽지 못한 것이 있는 도면이라, 새 파일로 내면 그것이 사라집니다.'), ...r.lost.map((w) => uiText(w.message))];
  if (r.why === 'version') return [uiFill('{0} 형식으로는 쓸 수 없습니다. 「여러 도면 바꾸기」에서 버전을 바꾼 뒤 넣으십시오.', source ? sourceLabel(source.format, source.version) : '')];
  if (r.why === 'loss') return [uiText('새 파일로 내면 빠지는 것이 있습니다.'), ...saveLossLines(saveLosses(warnings).filter((l) => !l.converted), uiText)];
  const w = wordsFor(undefined);
  return [
    uiText('다시 읽어 비교하니 고치지 않은 것이 달라져 있습니다.'),
    ...r.missed.map((c) => uiFill('넣은 문자가 그대로 남지 않음: {0}', c.after)),
    ...r.extra.map(({ space, row }) => {
      const { kind, name } = w.title(row);
      return [...(space ? [`${uiText('배치')} ${space}`] : []), kind, name, w.about(row)].filter(Boolean).join(' · ');
    }),
    ...(r.other ? [uiFill('그 밖에 달라진 것 {0}개', String(r.other))] : []),
  ];
}
