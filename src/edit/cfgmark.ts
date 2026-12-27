/** 넣은 표에 적어 두는 값(벽 물량 816차에서 떼어 냄 — 기초 · 슬래브 물량과 함께 쓴다): 확장 자료의 글 여럿에 나눠 적은 JSON. 첫 글은 「table」이다 */
import type { Entity, XData } from '../core/model';

/** 글 하나에 드는 길이. 한글은 \u로 적어 글자 수가 바이트 수다 */
const CHUNK = 240;
export function packCfg(app: string, value: unknown): XData {
  const all = JSON.stringify(value).replace(/[^\x21-\x7e]/g, (x) => `\\u${x.charCodeAt(0).toString(16).padStart(4, '0')}`);
  return { app, items: ['table', ...Array.from({ length: Math.ceil(all.length / CHUNK) }, (_, i) => all.slice(i * CHUNK, (i + 1) * CHUNK))].map((v) => ({ code: 1000, value: v })) };
}
/** 없거나 읽지 못하면 undefined */
export function readCfg(app: string, e: Entity | undefined): unknown {
  const words = e?.xdata?.find((x) => x.app === app)?.items.filter((i) => i.code === 1000).map((i) => String(i.value)) ?? [];
  if (words[0] !== 'table') return undefined;
  try {
    return JSON.parse(words.slice(1).join('')) as unknown;
  } catch {
    return undefined;
  }
}
