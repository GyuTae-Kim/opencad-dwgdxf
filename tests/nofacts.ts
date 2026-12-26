/** 찾은 것이 하나도 없는 도면의 점검 자료(여러 도면 점검의 시험들이 여기에 더해 쓴다 — 799차에 나눔) */
import type { DrawingFacts } from '../src/edit/check/facts';

export const NONE: DrawingFacts = { id: '', dims: [], papers: [], sums: [], late: [], typed: 0, mute: 0, titles: [], views: [], outside: [], loose: [], twins: [], zero: [], defp: [], layers: [], refs: [], fonts: [], big: [], looks: [], unused: { layers: [], inner: [], blocks: [] }, annos: [], unit: 4, hidden: 0, cross: { sheets: [], tags: [], tables: [], heads: [], notes: [] } };
