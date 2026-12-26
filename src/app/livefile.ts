/**
 * 열려 있는 도면을 여러 도면을 다루는 창에 넣는 길(여러 도면 점검 CHECKSET — 799차, 두 말 도면 WORDSET — 801차). 볼 때는 저장할 때의 바이트이고, 고칠 때는 그 편집 세션에 바로 하고 한 번에 되돌린다
 */
import { newGroup } from './annoscale-core';
import type { App } from './app';
import type { BatchFile } from './batchrun';
import type { DocState } from './docstate';
import { saveDefaultBytes } from './save';

/** 새로 적을 글자의 글꼴을 받는다. 받지 못하면 대체 글꼴로 잰다 */
async function letters(app: App, texts: readonly string[]): Promise<void> {
  const codes = new Set(texts.flatMap((to) => [...to].map((c) => c.codePointAt(0)!)));
  if ([...codes].some((c) => c > 0xff)) await app.fontLib.require(codes).catch(() => undefined);
}

export function liveFile(app: App, st: DocState): BatchFile {
  const open = (): boolean => app.docs.includes(st);
  return {
    name: st.saveName,
    folder: '',
    size: 0,
    arrayBuffer: async () => (await saveDefaultBytes(app, st)).slice().buffer as ArrayBuffer,
    live: {
      stamp: () => st.gen,
      fix: async (job, locked) => {
        const { fixChecks } = await import('../edit/check/fix');
        await letters(app, job.cells.map((c) => c.value));
        return open() ? fixChecks(st.doc, st.session, job, app.text, { locked, group: newGroup() }).lines : [];
      },
      words: async () => {
        const { readWords } = await import('../edit/batch/wordput');
        const { doc } = st;
        return { ...readWords(doc), source: { format: doc.format === 'dxf' ? 'dxf' : 'dwg', version: doc.version, binary: !!doc.binary } };
      },
      put: async (job) => {
        const { putWords } = await import('../edit/batch/wordput');
        await letters(app, [...job.pairs, ...(job.spots ?? [])].map(([, to]) => to));
        return open() ? putWords(st.doc, st.session, job, app.text, newGroup()).lines : [];
      },
    },
  };
}
