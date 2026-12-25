/**
 * 방 면적표 판의 「벽과 틈 설정」 칸(778차): 도면의 단위, 막을 틈, 안쪽 도형, 끊긴 선, 벽으로 볼 도면층. 고르기의 셈은 roomrule.ts에 있다.
 * 펼치면 목록 자리에 뜨고, 바꾸는 대로 목록 · 합계 · 도면의 그림이 다시 잰 값으로 바뀐다
 */
import { INSUNITS_NAMES, unitAbbr } from '../core/units';
import { uiFill, uiText } from './i18n-text';
import type { RoomList, Rooms } from './roomcmd';
import { type Ends, type RoomRule, type WallLayer, plainRule, wallLayers, withLayer } from './roomrule';
import { UNIT_CHOICES } from './rooms';
import { h, parseDecimal } from './ui/dom';

/** 한 번에 보이는 도면층의 수 */
const PAGE = 100;
const ENDS: [Ends, string][] = [['sure', '확실한 곳만 막기'], ['all', '모두 막기'], ['no', '막지 않기']];

export class RoomSettings {
  readonly el: HTMLElement;
  readonly unit = h('select');
  private readonly gap = h('input', { type: 'text', inputmode: 'decimal', 'aria-describedby': 'rm-gap-help' });
  private readonly bad = h('p', { class: 'rm-bad', role: 'alert', id: 'rm-gap-bad' });
  private readonly gapUnit = h('span', { translate: 'no' });
  private readonly ends = h('select', { 'aria-describedby': 'rm-ends-help' }, ...ENDS.map(([value, text]) => h('option', { value }, text)));
  private readonly isles = h('input', { type: 'checkbox' });
  private readonly broken = h('input', { type: 'checkbox' });
  private readonly find = h('input', { type: 'search', 'aria-label': '도면층 찾기', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' });
  private readonly names = h('div', { class: 'rm-layers' });
  private most = PAGE;
  private drawn = '';

  /** press = 도면에서 벽을 누르기 시작한다 */
  constructor(private readonly rooms: Rooms, press: () => void) {
    this.unit.addEventListener('change', () => {
      const l = this.rooms.current;
      if (l) this.rooms.setUnit(l, this.unit.value === '' ? null : Number(this.unit.value));
    });
    this.gap.addEventListener('change', () => this.setGap());
    this.gap.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.isComposing) this.setGap();
    });
    this.ends.addEventListener('change', () => this.change((r) => ({ ...r, ends: this.ends.value as Ends })));
    this.isles.addEventListener('change', () => this.change((r) => ({ ...r, isles: this.isles.checked })));
    this.broken.addEventListener('change', () => this.change((r) => ({ ...r, broken: this.broken.checked })));
    this.find.addEventListener('input', () => {
      this.most = PAGE;
      this.redraw();
    });
    const all = (only: boolean) => () => this.change((r) => ({ ...r, layers: { ...plainRule().layers, only } }));
    const check = (box: HTMLInputElement, text: string): HTMLElement => h('label', { class: 'rm-check' }, box, h('span', {}, text));
    this.el = h(
      'div',
      { class: 'rm-set', role: 'group', 'aria-label': '벽과 틈 설정', hidden: true },
      h('label', { class: 'rm-field' }, h('span', {}, '도면의 단위'), this.unit),
      h('label', { class: 'rm-field' }, h('span', {}, '막을 틈'), this.gap, this.gapUnit),
      this.bad,
      h('p', { id: 'rm-gap-help' }, '벽 끝 사이의 열린 자리를 이 길이까지 어림해 막고 잽니다. 막은 자리는 도면에 점선으로 보입니다.', ' ', '1.3 m보다 넓은 자리는 벽 끝이 확실할 때만 막습니다.'),
      h('label', { class: 'rm-field' }, h('span', {}, '막히지 않은 벽 끝'), this.ends),
      h('p', { id: 'rm-ends-help' }, '문이나 창 자리에서 벽의 두 줄이 막히지 않고 끝나면 벽 속이 방에 붙습니다. 그 두 줄 사이를 막고 잽니다.'),
      check(this.isles, '안쪽 도형 빼기(기둥 · 가구)'),
      check(this.broken, '끊긴 선도 벽으로 보기(중심선 · 숨은선)'),
      h('div', { class: 'rm-legend' }, '벽으로 볼 도면층'),
      h('div', { class: 'rm-btns' }, h('button', { type: 'button', onclick: press }, '벽을 눌러 고르기'), h('button', { type: 'button', onclick: all(false) }, '모두 켜기'), h('button', { type: 'button', onclick: all(true) }, '모두 끄기')),
      this.find,
      this.names,
    );
  }

  private change(to: (r: RoomRule) => RoomRule): void {
    const l = this.rooms.current;
    if (l) this.rooms.setRule(l, to(l.rule));
  }

  /** 비우면 막지 않는다. 읽지 못한 수면 전 값으로 재고 까닭을 칸 아래에 적는다 */
  private setGap(): void {
    const l = this.rooms.current;
    if (!l) return;
    const v = this.gap.value.trim() === '' ? 0 : parseDecimal(this.gap.value);
    const ok = v >= 0;
    this.bad.textContent = ok ? '' : '0 이상인 숫자를 입력하십시오.';
    this.gap.setAttribute('aria-describedby', ok ? 'rm-gap-help' : 'rm-gap-bad');
    if (!ok) {
      this.gap.setAttribute('aria-invalid', 'true');
      return;
    }
    this.gap.removeAttribute('aria-invalid');
    this.change((r) => ({ ...r, gap: v }));
    this.gap.value = this.gapText(l);
  }

  private gapText = ({ rule }: RoomList): string => (rule.gap ? String(rule.gap) : '');

  private redraw(): void {
    const l = this.rooms.current;
    if (l) this.render(l);
  }

  render(l: RoomList): void {
    const code = l.st.units.insunits;
    const auto = code ? `${unitAbbr(code)} (도면 단위)` : '단위 없음';
    if (this.unit.dataset.of !== String(code)) this.unit.replaceChildren(h('option', { value: '' }, auto), ...UNIT_CHOICES.filter((c) => c !== code).map((c) => h('option', { value: c }, INSUNITS_NAMES[c]!.name)));
    this.unit.dataset.of = String(code);
    this.unit.value = l.unit === null || l.unit === code ? '' : String(l.unit);
    if (this.el.hidden) return;
    if (document.activeElement !== this.gap && !this.gap.hasAttribute('aria-invalid')) this.gap.value = this.gapText(l);
    this.gap.placeholder = uiText('막지 않음');
    this.gapUnit.textContent = unitAbbr(l.unit ?? code);
    this.ends.value = l.rule.ends === 'old' ? 'no' : l.rule.ends;
    this.isles.checked = l.rule.isles;
    this.broken.checked = l.rule.broken;
    this.find.placeholder = uiText('도면층 찾기');
    const every = wallLayers(l.rule, l.st.layers);
    this.find.hidden = every.length <= 8;
    const want = this.find.hidden ? '' : this.find.value.trim().toUpperCase();
    this.drawLayers(l, want ? every.filter((x) => x.name.toUpperCase().includes(want)) : every);
  }

  /** 같은 목록이면 칸을 다시 만들지 않는다: 초점과 화면 낭독기의 자리가 남는다 */
  private drawLayers(l: RoomList, all: readonly WallLayer[]): void {
    const list = all.slice(0, this.most);
    const key = [l.st.docId, all.length, ...list.map((x) => x.key)].join('\n');
    if (key !== this.drawn) {
      this.drawn = key;
      const more = all.length - list.length;
      this.names.replaceChildren(
        ...list.map((x) => {
          const box = h('input', { type: 'checkbox' });
          box.addEventListener('change', () => this.change((r) => withLayer(r, x.key, box.checked)));
          return h('label', { class: 'rm-check' }, box, h('span', { translate: 'no' }, x.name));
        }),
        ...(more ? [h('button', { type: 'button', onclick: () => this.showMore(list.length) }, uiFill('{0}개 더 보기', String(Math.min(more, PAGE))))] : []),
        ...(list.length ? [] : [h('p', {}, '찾은 도면층이 없습니다.')]),
      );
    }
    this.names.querySelectorAll<HTMLInputElement>('input').forEach((box, i) => (box.checked = list[i]!.wall));
  }

  private showMore(had: number): void {
    this.most += PAGE;
    this.redraw();
    this.names.querySelectorAll('input')[had]?.focus();
  }
}
