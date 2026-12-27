/**
 * 플롯 스탬프: PLOTSTAMP(설정 대화상자)와 PLOT 출력에 스탬프 넣기.
 * 설정은 이 브라우저(localStorage)에만 둔다. 화면에는 그리지 않고 PDF·SVG(플롯·게시·미리보기) 쪽에만 덧붙인다.
 */
import { MODEL_SPACE, tableKey } from '../core/model';
import { DEFAULT_STAMP, type PlotStampInfo, type PlotStampSettings, normalizeStamp, plotStampLines, stampDate, stampGeometry } from '../edit/filecmds/stamp';
import { DisplayListBuilder } from '../render/displaylist';
import { type GlyphGeom, strokeFace } from '../text/fonts';
import type { App } from './app';
import type { DocState } from './docstate';
import type { Page } from './export';
import type { PlotSettings } from './plot';
import { paperOf, paperSizeText } from './papers';
import { type SpaceScene, paperInfo } from './scene';
import { form } from './ui/dom';
import { drawnText } from './drawntext';
import { ft } from './filetext';
import { mergeChanged, unknownFields, withUnknown } from './prefstore';

const KEY = 'opencad.plotstamp';
let cached: PlotStampSettings | null = null;
/** 마지막 쓰기가 보관소에 남았는가 */
let kept = true;

/** 보관소의 값을 JSON으로 읽은 것 그대로(못 읽거나 없으면 null) */
function storedRaw(): unknown {
  try {
    const t = localStorage.getItem(KEY);
    return t ? JSON.parse(t) : null;
  } catch {
    return null;
  }
}

/** 보관소의 설정(못 읽거나 없으면 기본값) */
function storedStamp(): PlotStampSettings {
  return normalizeStamp(storedRaw());
}

/** 지금 플롯 스탬프 설정 */
export function plotStampSettings(): PlotStampSettings {
  cached ??= storedStamp();
  return cached;
}

/**
 * 설정을 남긴다. before(고치기 전에 본 설정)를 주면 쓰기 직전 보관소를 다시 읽어 바꾼 칸만 얹는다(380차 — 전에는 이 창 기억(cached) 전체로
 * 다시 써, 이 창이 처음 읽은 뒤 다른 탭이 바꾼 필드·위치를 되돌렸다)
 */
export function savePlotStampSettings(s: PlotStampSettings, before?: PlotStampSettings): void {
  // 앞 쓰기를 남기지 못했으면(보관소를 못 씀) 이 창 기억이 지금 값이다
  const raw = kept ? storedRaw() : null;
  cached = before ? normalizeStamp(mergeChanged(kept ? normalizeStamp(raw) : before, before, s)) : { ...s };
  try {
    // 700차: 보관소 지금 값의 모르는 칸(설정 칸 밖 — 이 앱보다 새 판 탭이 더한 칸)은 그대로 낸다(prefstore 한 곳 — 다시 쓸 수 없는 깊은 칸만 뺌).
    // 전에는 아는 칸만 고른 값(normalizeStamp)으로 다시 써 그 칸을 지웠다
    localStorage.setItem(KEY, withUnknown(unknownFields(raw, Object.keys(DEFAULT_STAMP)), cached));
    kept = true;
  } catch {
    /* 보관소를 못 쓰면 이번 세션만 */
    kept = false;
  }
}

export function plotStampOn(): boolean {
  return plotStampSettings().on;
}

/** 플롯 대화상자의 "플롯 스탬프 켜기"(켜기 칸만 — 380차) */
export function setPlotStampOn(on: boolean): void {
  const cur = plotStampSettings();
  if (cur.on !== on) savePlotStampSettings({ ...cur, on }, cur);
}

const trimNum = (v: number) => String(Math.round(v * 10000) / 10000);

/** 스탬프에 찍는 앱 글 */
const STAMP_WORDS = ['모형', '용지에 맞춤'];

/** 쪽마다 배치 이름·용지·축척·인쇄 가능 여백(mm, [왼쪽, 위, 오른쪽, 아래]) */
function pageInfos(st: DocState, s: PlotSettings, count: number, word: (ko: string) => string): { layout: string; paper: string; scale: string; inset: [number, number, number, number] }[] {
  const model = () => ({
    layout: word('모형'),
    paper: paperOf(s.paper)?.label ?? s.paper,
    scale: s.scale === 'fit' ? word('용지에 맞춤') : s.scale,
    inset: [s.margin, s.margin, s.margin, s.margin] as [number, number, number, number],
  });
  const ofLayout = (spaceKey: string) => {
    const l = st.layoutFor(spaceKey);
    if (!l) return model();
    const p = l.plot;
    const pi = paperInfo(l, st.scenes.get(spaceKey)?.bounds ?? null);
    const k = pi.mmPerUnit;
    const pr = pi.printable;
    const inset: [number, number, number, number] = pr ? [(pr[0] - pi.minX) * k, (pi.maxY - pr[3]) * k, (pi.maxX - pr[2]) * k, (pr[1] - pi.minY) * k] : [0, 0, 0, 0];
    // 용지 이름이 없으면 크기 글 — 디자인센터·페이지 설정 관리자·플롯 「배치 용지」와 같은 글(559차, 전에는 소수 넷째 반올림)
    const paper = p.paperName ? p.paperName.replace(/_/g, ' ') : paperSizeText(p.paperWidth, p.paperHeight);
    const scale = p.scaleNumerator > 0 && p.scaleDenominator > 0 ? `${trimNum(p.scaleNumerator)}:${trimNum(p.scaleDenominator)}` : '1:1';
    return { layout: l.name, paper, scale, inset };
  };
  if (s.what === 'layouts') {
    const lays = st.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE).sort((a, b) => a.tabOrder - b.tabOrder);
    return Array.from({ length: count }, (_, i) => (lays[i] ? ofLayout(tableKey(lays[i]!.blockName)) : model()));
  }
  if (s.what === 'layout' && st.onLayout) return Array.from({ length: count }, () => ofLayout(st.displaySpace));
  return Array.from({ length: count }, model);
}

/** 단선 글꼴(Hershey)에 없는 글자(한글 등)는 윤곽 글꼴로 */
async function glyphSource(app: App, text: string): Promise<(code: number) => GlyphGeom | null> {
  const need = new Set<number>();
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if (!strokeFace.has(c)) need.add(c);
  }
  if (need.size) await app.fontLib.require(need).catch(() => undefined);
  const q = strokeFace.glyph(63);
  return (code) => strokeFace.glyph(code) ?? (need.has(code) ? (app.fontLib.cjkFace.glyph(code) ?? app.fontLib.box(code)) : null) ?? q;
}

/** 출력 쪽마다 스탬프 레이어를 덧붙인다(용지 mm → 출력 단위 unitsPerMm) */
export async function stampPages(app: App, st: DocState, s: PlotSettings, pages: Page[], unitsPerMm: number): Promise<void> {
  const set = plotStampSettings();
  // 「모형」·「용지에 맞춤」은 앱 글 — 화면 언어로(741차, 도면 글꼴에 없는 글자가 든 낱말은 영어). 배치 이름은 도면 글
  const infos = pageInfos(st, s, pages.length, await drawnText(app, STAMP_WORDS));
  const date = new Date();
  const device = s.format === 'svg' ? 'SVG' : 'DWG To PDF.pc3';
  const all = infos.map((pi) => plotStampLines(set, { drawing: st.saveName, layout: pi.layout, date, device, paper: pi.paper, scale: pi.scale }));
  const glyph = await glyphSource(app, all.flat().join(''));
  // 검정, 불투명, 0.18 mm, 보임
  const styles = new Float32Array([0, 0, 0, 1, 0.18, 1, 0, 0]);
  pages.forEach((page, i) => {
    const lines = all[i]!;
    if (!lines.length) return;
    const g = stampGeometry(set, lines, { w: page.width / unitsPerMm, h: page.height / unitsPerMm }, infos[i]!.inset, glyph);
    const b = new DisplayListBuilder(() => false);
    for (let k = 0; k + 3 < g.segs.length; k += 4) b.segment(g.segs[k]!, g.segs[k + 1]!, g.segs[k + 2]!, g.segs[k + 3]!, 0);
    for (let k = 0; k + 5 < g.tris.length; k += 6) b.triangle(g.tris[k]!, g.tris[k + 1]!, g.tris[k + 2]!, g.tris[k + 3]!, g.tris[k + 4]!, g.tris[k + 5]!, 0);
    b.endEntity('PLOTSTAMP');
    const source = b.finish();
    page.layers.push({ scene: { source } as unknown as SpaceScene, m: [unitsPerMm, 0, 0, unitsPerMm, 0, 0], styles });
  });
}

const CORNERS: { value: PlotStampSettings['location']; label: string }[] = [
  { value: 'BL', label: '왼쪽 아래' },
  { value: 'TL', label: '왼쪽 위' },
  { value: 'TR', label: '오른쪽 위' },
  { value: 'BR', label: '오른쪽 아래' },
];

export function registerPlotStampCommand(app: App, reg: (c: Parameters<App['register']>[0]) => void): void {
  reg({
    name: 'PLOTSTAMP',
    title: '플롯 스탬프',
    noDoc: true,
    async run(ctx) {
      const cur = plotStampSettings();
      const st = app.active;
      const model = (await drawnText(app, STAMP_WORDS))('모형');
      const sample: PlotStampInfo = {
        drawing: st?.saveName ?? 'Drawing1.dwg',
        layout: st ? (st.onLayout ? (st.layoutFor(st.displaySpace)?.name ?? '') : model) : model,
        date: new Date(),
        device: 'DWG To PDF.pc3',
        paper: 'ISO A3 (420.00 x 297.00 MM)',
        scale: '1:1',
      };
      const v = await form(
        '플롯 스탬프',
        [
          { key: 'on', label: '플롯 스탬프 켜기', type: 'check', value: cur.on },
          { key: 'drawing', label: '도면 이름', type: 'check', value: cur.drawing },
          { key: 'layout', label: '배치 이름', type: 'check', value: cur.layout },
          { key: 'date', label: '날짜 및 시간', type: 'check', value: cur.date },
          { key: 'login', label: '로그인 이름', type: 'check', value: cur.login },
          { key: 'device', label: '장치 이름', type: 'check', value: cur.device },
          { key: 'paper', label: '용지 크기', type: 'check', value: cur.paper },
          { key: 'scale', label: '플롯 축척', type: 'check', value: cur.scale },
          // 사용자 자신의 로그인 이름(445차 — WCAG 1.3.5 입력 목적: 브라우저가 저장된 사용자 이름으로 채울 수 있게)
          { key: 'loginName', label: '로그인 이름(직접 입력)', type: 'text', value: cur.loginName, autocomplete: 'username' },
          { key: 'custom1', label: '사용자 정의 필드 1', type: 'text', value: cur.custom1 },
          { key: 'custom2', label: '사용자 정의 필드 2', type: 'text', value: cur.custom2 },
          { key: 'location', label: '위치', type: 'select', value: cur.location, options: CORNERS },
          {
            key: 'orientation',
            label: '방향',
            type: 'select',
            value: cur.orientation,
            options: [
              { value: 'H', label: '가로' },
              { value: 'V', label: '세로' },
            ],
          },
          // 간격띄우기는 음수(모서리 바깥쪽)도 받는다(288차 — 소수 자판을 두지 않음)
          { key: 'offsetX', label: 'X 간격띄우기(mm)', type: 'number', value: cur.offsetX, signed: true },
          { key: 'offsetY', label: 'Y 간격띄우기(mm)', type: 'number', value: cur.offsetY, signed: true },
          {
            key: 'relative',
            label: '간격띄우기 기준',
            type: 'select',
            value: cur.relative,
            options: [
              { value: 'printable', label: '인쇄 가능 영역에 상대적' },
              { value: 'border', label: '용지 경계에 상대적' },
            ],
          },
          { key: 'height', label: '문자 높이(mm)', type: 'number', value: cur.height },
          { key: 'singleLine', label: '한 줄로 플롯 스탬프', type: 'check', value: cur.singleLine },
        ],
        {
          ok: '확인',
          // 미리보기 글은 스탬프에 찍힐 글 그대로다(도면·배치 이름 등 — 화면 번역층이 옮기지 않게, 108차)
          note: `미리보기: ${plotStampLines({ ...cur, on: true }, sample).map(ft).join(' / ') || '(필드 없음)'} — 스탬프는 화면에 그리지 않고 PLOT·PUBLISH의 PDF·SVG에만 넣습니다.`,
          validate: (x) => (Number(x.height) > 0 ? null : '문자 높이는 0보다 커야 합니다.'),
        },
      );
      if (!v) return;
      const next = normalizeStamp({ ...DEFAULT_STAMP, ...v });
      savePlotStampSettings(next, cur);
      const lines = plotStampLines(next, sample);
      ctx.print(next.on ? `플롯 스탬프를 켰습니다: ${lines.map(ft).join(' / ') || '(필드 없음)'}` : '플롯 스탬프를 껐습니다.');
      if (next.on && next.date) ctx.print(`날짜 형식: ${stampDate(sample.date)}`);
    },
  });
}
