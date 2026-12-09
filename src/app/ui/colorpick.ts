/** 색 고르기: 색인 색(ACI 1~255), ByLayer·ByBlock, 트루컬러 */
import type { CadColor } from '../../core/model';
import { aciToRgb, nearestAci, rgbToCss } from '../../core/color';
import { colorText } from '../inquiry';
import { dialog, h, parseDecimal } from './dom';

/** ByLayer·ByBlock 풀이(438차 — WCAG 3.1.4 약어: 화면 어디에도 뜻이 없었다). 그 밖의 값은 undefined */
export const byTip = (v: string | null | undefined): string | undefined => (v === 'ByLayer' ? '도면층 설정을 따름' : v === 'ByBlock' ? '블록 참조 설정을 따름' : undefined);

/** 칸의 설명 속성(attr)을 보이는 값 v의 풀이로 — 풀이가 없는 값이면 지운다 */
export function markBy(el: Element, v: string | null | undefined, attr = 'title'): void {
  const t = byTip(v);
  if (t) el.setAttribute(attr, t);
  else el.removeAttribute(attr);
}

export function pickColor(current: CadColor, opt: { allowBy?: boolean; dark?: boolean } = {}): Promise<CadColor | null> {
  const dark = opt.dark ?? true;
  return new Promise((resolve) => {
    let chosen: CadColor = { ...current };
    let done = false;
    const preview = h('span', { class: 'swatch', style: 'width:36px;height:22px' });
    const label = h('b', {});
    const input = h('input', { type: 'color', 'aria-label': '트루컬러' }) as HTMLInputElement;
    // 색인 번호는 1~255 정수 — 휴대폰·태블릿에 숫자 자판(445차, 도면층 상태 투명도 칸과 같은 꼴)
    const aciIn = h('input', { type: 'text', inputmode: 'numeric', style: 'width:64px', 'aria-label': '색인 번호' }) as HTMLInputElement;
    const show = () => {
      const rgb = chosen.rgb !== undefined && chosen.aci !== 0 && chosen.aci !== 256 ? chosen.rgb : chosen.aci > 0 && chosen.aci < 256 ? aciToRgb(chosen.aci, dark) : null;
      preview.style.background = rgb === null ? 'transparent' : rgbToCss(rgb);
      preview.style.outline = rgb === null ? '1px dashed var(--border)' : '';
      label.textContent = colorText(chosen);
      if (rgb !== null) input.value = rgbToCss(rgb);
      aciIn.value = chosen.rgb === undefined && chosen.aci > 0 && chosen.aci < 256 ? String(chosen.aci) : '';
      // 고른 색 단추는 모양(class on)과 화면 읽기 상태(aria-pressed)를 함께 — 상태 막대 켜짐(405차)과 같은 토글 단추 꼴(571차, WCAG 4.1.2)
      for (const c of grid.querySelectorAll<HTMLButtonElement>('button')) {
        const on = chosen.rgb === undefined && Number(c.dataset.aci) === chosen.aci;
        c.classList.toggle('on', on);
        c.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
    };
    const set = (c: CadColor) => {
      chosen = c;
      show();
    };
    const cell = (aci: number, size = 14) => {
      const b = h('button', {
        class: 'aci',
        title: `색상 ${aci}`,
        'aria-label': `색상 ${aci}`,
        'data-aci': String(aci),
        style: `width:${size}px;height:${size}px;background:${rgbToCss(aciToRgb(aci, dark))}`,
      });
      b.addEventListener('click', () => set({ aci }));
      b.addEventListener('dblclick', () => finish());
      return b;
    };
    const grid = h('div', { class: 'aci-grid' });
    // 10~249: 열 = 색상(10씩), 행 = 밝기·채도(짝수 끝자리 위, 홀수 끝자리 아래)
    const big = h('div', { class: 'aci-big' });
    for (const off of [0, 2, 4, 6, 8, 1, 3, 5, 7, 9]) {
      for (let col = 0; col < 24; col++) big.append(cell(10 + col * 10 + off, 13));
    }
    const basics = h('div', { class: 'aci-row' }, ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((a) => cell(a, 20)));
    const greys = h('div', { class: 'aci-row' }, ...[250, 251, 252, 253, 254, 255].map((a) => cell(a, 20)));
    grid.append(big, basics, greys);
    input.addEventListener('input', () => {
      const v = parseInt(input.value.slice(1), 16);
      if (Number.isFinite(v)) set({ aci: nearestAci(v), rgb: v });
    });
    aciIn.addEventListener('change', () => {
      // 403차 숫자 칸 규칙(489차 — Number는 0x10을 색 16으로 읽었다; 전각 숫자는 이제 읽음)
      const n = parseDecimal(aciIn.value);
      if (Number.isInteger(n) && n >= 1 && n <= 255) set({ aci: n });
      else show();
    });
    const byRow = opt.allowBy
      ? h(
          'div',
          { style: 'display:flex;gap:6px' },
          h('button', { class: 'btn', title: byTip('ByLayer'), onclick: () => set({ aci: 256 }) }, 'ByLayer'),
          h('button', { class: 'btn', title: byTip('ByBlock'), onclick: () => set({ aci: 0 }) }, 'ByBlock'),
        )
      : null;
    const body = h(
      'div',
      { class: 'colorpick' },
      grid,
      h('div', { class: 'form-row' }, h('span', {}, '색인 번호'), aciIn),
      h('div', { class: 'form-row' }, h('span', {}, '트루컬러'), input),
      byRow,
      // 이름-값 짝: 이름 칸 term·값 칸 definition(값 칸 이름 = 이름 칸 — 428차, WCAG 1.3.1)
      h('div', { class: 'form-row' }, h('span', { role: 'term', id: 'cp-picked' }, '고른 색'), h('span', { role: 'definition', 'aria-labelledby': 'cp-picked', style: 'display:flex;gap:8px;align-items:center' }, preview, label)),
    );
    const finish = () => {
      if (done) return;
      done = true;
      back.remove();
      resolve(chosen);
    };
    const back = dialog('색 선택', body, [
      { label: '확인', primary: true, run: () => (finish(), true) },
      { label: '취소', run: () => undefined },
    ]);
    const observer = new MutationObserver(() => {
      if (!back.isConnected) {
        observer.disconnect();
        if (!done) {
          done = true;
          resolve(null);
        }
      }
    });
    observer.observe(document.body, { childList: true });
    show();
  });
}
