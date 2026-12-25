/**
 * 보낼 묶음 만들기 창(SENDSET — 795차): 왼쪽에 도면마다의 새 이름, 오른쪽에 할 일(외부 참조 · 정리 · 형식 · 이름 · PDF). 셈과 차례는 sendset.ts가 한다.
 * 창을 닫아도 일은 이어지고, 목록과 결과는 이 탭에만 있다
 */
import { COLOR_LABEL, RANGE_LABEL, pdfTarget } from '../convert/pdf-rules';
import { DWG_TARGETS, DXF_TARGETS, lossSummary, sourceLabel, targetOf } from '../convert/rules';
import { toCsv } from '../edit/extract';
import { zipBlobs } from '../edit/transmit/zip';
import type { App } from './app';
import { BATCH_STYLE, type Picker } from './batch-ui';
import { dropped, gather, saveInto } from './batchrun';
import { screenLocale } from './datetext';
import { DRAWING_ACCEPT } from './drawingfiles';
import { EngineClient } from './engine';
import { download } from './export';
import { errText } from './filetext';
import { loadFonts } from './fontstore';
import { uiFill, uiText } from './i18n-text';
import { MEMORY_TEXT, isMemoryFailure } from './openerror';
import { prefJson, prefSet } from './prefstore';
import { saveLossParts } from './saveloss';
import { type RefMode, type SendFile, type SendOptions, type SendPlan, type SendRow, SendSet, jobsOf, pathOf, purgedText, rolesIn } from './sendset';
import { GUESSED, type Role } from './sheetlist';
import { refusalText } from './titleset-ui';
import { dialog, formatBytes, guardKeys, h } from './ui/dom';

const STYLE = `
.sd .bt-head{flex-wrap:wrap;row-gap:2px}
.sd .bt-head label{flex:1 1 0}
.sd-name{flex:1 0 100%;min-width:0;display:flex;align-items:center;gap:6px;padding-inline-start:20px;padding-bottom:3px}
.sd-name input{flex:1}
.sd-name span{flex:none;color:var(--text-dim)}
.sd [data-clash] .sd-name input{border-color:var(--danger)}
.sd-tags{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:4px 8px}
.sd .bt-cell select{margin-top:2px;color:var(--text);font-size:12.5px}
@media (min-height:640px){.sd .bt-foot{position:sticky;bottom:-12px;z-index:4;background:var(--bg-panel);padding-bottom:12px;margin-bottom:-12px}.body:has(>.sd){scroll-padding-bottom:130px}}
@media (pointer:coarse){.bt .sd-name input,.bt.sd .bt-cell select{min-height:44px;font-size:16px}}
`;

/** 고를 규칙들. 화면이 한국어가 아니면 자리의 이름이 영어다 */
const rules = (): string[] => (screenLocale() === 'ko' ? ['{번호}_{이름}', '{번호}_{이름}_{판}', '{번호}'] : ['{number}_{name}', '{number}_{name}_{rev}', '{number}']);
const desks = new WeakMap<App, { set: SendSet; own: boolean; relang?: () => void }>();
/** 외부 참조 · 형식 · 이름의 규칙 · PDF(796차). 다음에 열어도 같은 설정으로 만든다 */
const KEPT = 'opencad.sendset';

function deskOf(app: App): { set: SendSet; own: boolean; relang?: () => void } {
  let d = desks.get(app);
  if (!d) {
    d = { set: new SendSet(new EngineClient(new URL('fonts/noto-sans-kr/', document.baseURI).href)), own: false };
    d.set.use(prefJson(KEPT));
    desks.set(app, d);
    const desk = d;
    void loadFonts().then((l) => desk.set.keep(l), () => undefined);
    document.getElementById('app')?.addEventListener('languagechange', () => desk.relang?.());
  }
  return d;
}

/** 내지 못했거나 내지 않은 까닭들(화면 언어) */
export function whyOf(f: SendFile): string[] {
  if (f.failure) return [f.failure.info.message, f.failure.info.hint].map(uiText).concat(f.failure.detail || []);
  const r = f.report?.refused;
  return r ? refusalText(r, f.needs?.source, f.report?.warnings ?? []) : [];
}

const spans = (list: readonly string[], gap = ' · '): (HTMLElement | string)[] => list.flatMap((t, i) => (i ? [gap, h('span', {}, t)] : [h('span', {}, t)]));

export function openSendSet(app: App): void {
  // 이미 열려 있으면 겹쳐 열지 않는다
  const open = document.querySelector<HTMLElement>('.dialog:has(.sd)');
  if (open) return open.focus({ preventScroll: true });
  const d = deskOf(app);
  const { set } = d;
  for (const [id, css] of [['bt-style', BATCH_STYLE], ['sd-style', STYLE]] as const) if (!document.getElementById(id)) document.head.append(h('style', { id }, css));

  const status = h('div', { class: 'bt-status', role: 'status' });
  const alert = h('div', { class: 'bt-alert', role: 'alert' });
  const clash = h('div', { class: 'bt-alert', role: 'alert' });
  const button = (label: string, run: () => void, primary = false): HTMLButtonElement => h('button', { type: 'button', class: `btn ${primary ? 'primary' : ''}`, onclick: run }, label) as HTMLButtonElement;
  let saving = false;
  let plan: SendPlan = set.plan();
  const busy = (): boolean => !!set.doing || saving;
  const by = (): Map<SendFile, SendRow> => new Map(plan.rows.map((r) => [r.f, r]));

  // --- 도면 -------------------------------------------------------------------
  let note: string[] = [];
  const take = async (picked: Promise<{ file: File; path: string }[]> | { file: File; path: string }[]): Promise<void> => {
    const { files, more, bad } = await gather(await picked);
    if (busy()) return;
    set.add(files, more);
    note = [`도면 ${files.length}개를 넣었습니다.`, ...(more.length ? [`그림 · 글꼴 같은 다른 파일은 ${more.length}개입니다.`] : [])];
    status.replaceChildren(...spans(note, ' '));
    alert.replaceChildren(...(bad.length ? [h('span', {}, 'ZIP을 읽지 못했습니다:'), ' ', h('span', { translate: 'no' }, bad.join(', '))] : []));
    await set.read();
  };
  const chooser = (folder: boolean): HTMLInputElement => {
    const input = h('input', { type: 'file', multiple: true, hidden: true, accept: `${DRAWING_ACCEPT},.zip,image/*,.pdf,.shx,.ttf,.otf,.ctb,.stb` }) as HTMLInputElement;
    if (folder) input.setAttribute('webkitdirectory', '');
    input.addEventListener('change', () => {
      const files = [...(input.files ?? [])].map((file) => ({ file, path: file.webkitRelativePath }));
      input.value = '';
      if (files.length) void take(files);
    });
    return input;
  };
  const [one, folder] = [chooser(false), chooser(true)];
  const addFiles = button('파일 추가…', () => one.click());
  const addFolder = button('폴더 추가…', () => folder.click());
  const clear = button('목록 비우기', () => {
    set.clear();
    status.textContent = '목록을 비웠습니다.';
    addFiles.focus({ preventScroll: true });
  });
  const list = h('ul', { class: 'bt-list', 'aria-label': '보낼 도면' });
  const none = h('li', { class: 'bt-none' }, '보낼 도면과, 도면이 쓰는 외부 참조 · 그림 · 글꼴을 폴더째 끌어 놓거나 「폴더 추가…」로 고르십시오. 원본은 바꾸지 않고 새 파일로 냅니다.');
  const lines = new Map<number, { li: HTMLElement; state: HTMLElement; more: HTMLButtonElement; detail: HTMLElement; box: HTMLInputElement; name: HTMLInputElement; ext: HTMLElement; wrap: HTMLElement }>();

  const stateOf = (r: SendRow): string[] => {
    const { f } = r;
    if (f.state === 'reading') return ['읽는 중…'];
    if (f.state === 'working') return ['만들고 확인하는 중…'];
    if (f.state === 'failed') return [f.failure!.info.message];
    if (!f.needs) return [formatBytes(f.file.size)];
    if (!r.send) return [set.options.refs === 'bind' && r.used ? '결합해 넣는 참조' : '보내지 않음'];
    if (f.report?.refused) return ['내지 않음'];
    const lost = set.missing(r, by()).length;
    const short = lost ? [`찾지 못함 ${lost}개`] : [];
    if (f.state === 'done' && set.fresh(r, plan)) return [...short, ...(f.pages ? [`PDF ${f.pages}쪽`] : []), '완료'];
    return [...(r.refs.length ? [`외부 참조 ${r.refs.length}개`] : []), ...short, ...(r.used ? ['다른 도면이 참조함'] : []), ...(r.why && r.why !== 'many' ? ['처음 이름 그대로'] : [])];
  };
  const names = (label: string, l: readonly string[]): HTMLElement[] => (l.length ? [h('p', {}, h('span', {}, `${uiText(label)}: `), h('span', { translate: 'no' }, l.join(', ')))] : []);
  const detailOf = (r: SendRow): HTMLElement[] => {
    const { f } = r;
    const out: HTMLElement[] = whyOf(f).map((t) => h('p', { translate: 'no' }, t));
    if (!f.needs) return out;
    const { source } = f.needs;
    const wrote = f.report?.wrote;
    out.push(h('p', { class: 'at', translate: 'no' }, [sourceLabel(source.format, source.version), ...(wrote ? [sourceLabel(wrote.format, wrote.version)] : [])].join(' → ')));
    const jobs = jobsOf(r, uiText);
    if (jobs.length) out.push(h('p', { translate: 'no' }, jobs.join(' · ')));
    const fonts = set.lostFonts(f);
    out.push(
      ...names('외부 참조', r.refs.flatMap((x, i) => (x ? [`${f.needs!.refs[i]!.name} ← ${pathOf(x.file)}`] : []))),
      ...(r.send ? names('찾지 못했거나 함께 넣지 않은 것', set.missing(r, by())) : []),
      ...names('받는 쪽에 없을 수 있는 글꼴', fonts.lost),
      ...names('AutoCAD에 함께 든 것으로 짐작한 글꼴(확인하지 않음)', fonts.assumed),
      ...names('트루타입 글꼴은 받는 쪽 컴퓨터의 것을 씀', f.needs.ttf),
      ...names('지운 것', purgedText(f.report?.purged ?? {}, uiText)),
    );
    for (const l of lossSummary(f.report?.warnings ?? []).losses) out.push(h('p', {}, ...saveLossParts(l).map((x) => h('span', x.keep ? { translate: 'no' } : {}, x.text))));
    for (const t of set.remarks(r, uiText)) out.push(h('p', { translate: 'no' }, t));
    for (const t of f.notes) out.push(h('p', {}, t));
    return out;
  };
  const paint = (r: SendRow): void => {
    const { f } = r;
    let line = lines.get(f.id);
    if (!line) {
      const [nameId, detailId] = [`sd-name-${f.id}`, `sd-detail-${f.id}`];
      const box = h('input', { type: 'checkbox', 'aria-labelledby': nameId }) as HTMLInputElement;
      box.addEventListener('change', () => {
        f.on = box.checked;
        paintAll();
      });
      const name = h('input', { type: 'text', 'aria-label': '새 이름', 'aria-describedby': nameId, autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' }) as HTMLInputElement;
      name.addEventListener('change', () => {
        f.typed = name.value.trim() || undefined;
        paintAll();
      });
      const ext = h('span', { translate: 'no' });
      const wrap = h('div', { class: 'sd-name' }, h('span', { 'aria-hidden': 'true' }, '→'), name, ext);
      const state = h('span', { class: 'bt-state' });
      const detail = h('div', { class: 'bt-detail', id: detailId, hidden: true });
      const more = h('button', { type: 'button', class: 'bt-more', 'aria-expanded': 'false', 'aria-controls': detailId, 'aria-describedby': nameId, hidden: true }, '자세히') as HTMLButtonElement;
      more.addEventListener('click', () => {
        detail.hidden = !detail.hidden;
        more.setAttribute('aria-expanded', String(!detail.hidden));
        detail.replaceChildren(...(detail.hidden ? [] : detailOf(plan.rows.find((x) => x.f === f)!)));
      });
      const li = h('li', { class: 'bt-row' }, h('div', { class: 'bt-head' }, h('label', {}, box, h('span', { id: nameId, translate: 'no' }, pathOf(f.file))), state, more, wrap), detail);
      lines.set(f.id, (line = { li, state, more, detail, box, name, ext, wrap }));
    }
    const pct = (f.state === 'reading' || f.state === 'working') && f.progress > 0 ? ` ${Math.round(f.progress * 100)}%` : '';
    const file = r.path.split('/').at(-1)!;
    const dot = file.lastIndexOf('.');
    line.box.checked = r.send;
    line.box.disabled = busy();
    line.wrap.hidden = !r.send || !f.needs;
    line.name.disabled = busy();
    if (document.activeElement !== line.name) line.name.value = dot < 0 ? file : file.slice(0, dot);
    line.ext.textContent = dot < 0 ? '' : file.slice(dot);
    line.li.toggleAttribute('data-clash', r.send && plan.clashes.some((c) => c.normalize('NFC').toLowerCase() === r.path.normalize('NFC').toLowerCase()));
    line.li.dataset.state = f.state === 'failed' || f.report?.refused ? 'failed' : f.state;
    line.state.replaceChildren(...spans(stateOf(r)), pct);
    line.more.hidden = !f.needs && !f.failure;
    if (!line.detail.hidden) line.detail.replaceChildren(...detailOf(r));
  };

  // --- 할 일 ------------------------------------------------------------------
  const change = <K extends keyof SendOptions>(k: K, v: SendOptions[K]): void => {
    set.options[k] = v;
    prefSet(KEPT, JSON.stringify(set.setup()));
    paintAll();
  };
  const check = (label: string, on: boolean, run: (v: boolean) => void): HTMLElement => {
    const input = h('input', { type: 'checkbox' }) as HTMLInputElement;
    input.checked = on;
    input.addEventListener('change', () => run(input.checked));
    return h('label', { class: 'bt-check' }, input, h('span', {}, label));
  };
  const select = (label: string, value: string, options: [string, string, boolean?][], run: (v: string) => void): HTMLSelectElement => {
    const s = h('select', { 'aria-label': label }, ...options.map(([v, t, keep]) => h('option', { value: v, ...(keep ? { translate: 'no' } : {}) }, t))) as HTMLSelectElement;
    s.value = value;
    s.addEventListener('change', () => run(s.value));
    return s;
  };
  const o = set.options;
  const rule = h('input', { type: 'text', value: o.rule, 'aria-label': '이름의 규칙', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' }) as HTMLInputElement;
  rule.addEventListener('input', () => change('rule', rule.value));
  d.own ||= !!o.rule && !rules().includes(o.rule);
  const preset = select('파일 이름', d.own ? 'own' : o.rule, [['', '처음 이름 그대로'], ...rules().map((r): [string, string, boolean] => [r, r, true]), ['own', '직접 적기']], (v) => {
    d.own = v === 'own';
    if (!d.own) rule.value = v;
    change('rule', rule.value);
  });
  const tags = h('div', { class: 'sd-tags' });
  const tagHint = h('p', { class: 'bt-hint' }, '{번호} · {이름} · {판} · {날짜} · {축척}은 표제란에서, {파일}은 처음 이름에서 읽습니다. 목록에서 하나씩 고칠 수도 있습니다.');
  const guess = h('p', { class: 'bt-hint', translate: 'no', hidden: true });
  const label: Partial<Record<Role, string>> = { number: '번호의 태그', name: '이름의 태그', rev: '판의 태그' };
  const paintTags = (): void => {
    rule.hidden = !d.own;
    const names = set.list();
    const all = names.tags();
    const roles = names.roles();
    const used = [...new Set(rolesIn(o.rule))].filter((r) => r in label);
    tags.hidden = !used.length || !all.length;
    tagHint.hidden = !o.rule && !d.own;
    const drawn = names.drawn();
    guess.hidden = !used.length || !drawn;
    guess.textContent = uiFill(GUESSED, String(drawn));
    const key = JSON.stringify([used, all, roles]);
    if (tags.dataset.key === key) return;
    tags.dataset.key = key;
    tags.replaceChildren(
      ...used.map((r: Role) =>
        h('label', { class: 'bt-cell' }, h('span', {}, label[r]!), select(label[r]!, roles[r], [['', '없음'], ...all.map((t): [string, string, boolean] => [t, t, true])], (v) => {
          set.tags.set(r, v);
          paintAll();
        })),
      ),
    );
  };
  const pdf = { range: o.paper.range as string, color: o.paper.color as string };
  const paper = (): void => change('paper', pdfTarget(pdf.range, pdf.color));
  const pdfMore = h('div', { style: 'display:flex;flex-direction:column;gap:6px' }, select('출력 범위', pdf.range, Object.entries(RANGE_LABEL) as [string, string][], (v) => ((pdf.range = v), paper())), select('색', pdf.color, Object.entries(COLOR_LABEL) as [string, string][], (v) => ((pdf.color = v), paper())));
  const format = o.target === 'same' ? 'same' : `${o.target.format}-${o.target.version}`;
  const jobs = h(
    'div',
    { class: 'bt-jobs' },
    h(
      'fieldset',
      {},
      h('legend', {}, '외부 참조'),
      select('외부 참조', o.refs, [['with', '함께 넣고 경로를 맞추기'], ['bind', '도면마다 결합해 넣기'], ['leave', '넣지 않고 목록에 적기']], (v) => change('refs', v as RefMode)),
      check('그림 · PDF 밑그림 · 글꼴 · 플롯 스타일도 함께 넣기', o.extras, (v) => change('extras', v)),
    ),
    h(
      'fieldset',
      {},
      h('legend', {}, '파일 형식'),
      select('파일 형식', format, [['same', '읽은 형식 그대로'], ...[...DWG_TARGETS, ...DXF_TARGETS.filter((t) => t.version !== 'AC1009')].map((t): [string, string, boolean] => [t.value, t.label, true])], (v) => {
        const t = targetOf(v);
        change('target', t ? { format: t.format, version: t.version } : 'same');
      }),
      check('쓰지 않는 도면층 · 블록 · 스타일 지우기', o.purge, (v) => change('purge', v)),
    ),
    h('fieldset', {}, h('legend', {}, '파일 이름'), preset, rule, tags, tagHint, guess, check('모든 파일을 한 폴더에 넣기', o.flat, (v) => change('flat', v))),
    h('fieldset', {}, h('legend', {}, 'PDF'), select('PDF', o.pdf, [['none', 'PDF는 내지 않음'], ['each', '도면마다 하나씩'], ['one', '모두 한 파일로']], (v) => change('pdf', v as SendOptions['pdf'])), pdfMore),
  );

  // --- 하기와 저장 --------------------------------------------------------------
  const bar = h('progress', { max: '1', value: '0', 'aria-label': '진행', hidden: true }) as HTMLProgressElement;
  const start = button('묶음 만들기', () => {
    alert.textContent = '';
    void set.run();
  }, true);
  const stop = button('멈추기', () => set.stop());
  const guarded = async (doing: string, work: () => Promise<string>): Promise<void> => {
    if (saving) return;
    saving = true;
    alert.textContent = '';
    status.textContent = doing;
    paintBar();
    try {
      status.textContent = await work();
    } catch (e) {
      status.textContent = '';
      // 폴더 고르기를 그만둔 것은 실패가 아니다
      if (!(e instanceof DOMException && e.name === 'AbortError')) alert.textContent = isMemoryFailure(e) ? MEMORY_TEXT : `저장하지 못했습니다: ${errText(e)}`;
    } finally {
      saving = false;
      paintAll();
    }
  };
  const csv = (): Blob => new Blob([toCsv(set.sheet(plan, uiText, whyOf))], { type: 'text/csv;charset=utf-8' });
  const files = async (): Promise<{ name: string; blob: Blob }[]> => [...(await set.outputs(plan, uiText('도면.pdf'))), { name: uiText('보낸목록.csv'), blob: csv() }];
  const zip = button('ZIP으로 저장', () =>
    void guarded('ZIP 파일을 만드는 중…', async () => {
      const all = await files();
      const made = await zipBlobs(all, (n) => (bar.value = n / all.length));
      const name = uiText('보낼묶음');
      made.forEach((b, i) => download(b, made.length > 1 ? `${name}-${i + 1}.zip` : `${name}.zip`));
      return made.length > 1 ? `4GB가 넘어 ZIP ${made.length}개로 나눠 저장했습니다.` : 'ZIP 파일을 저장했습니다.';
    }),
  );
  const picker = (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker?.bind(window);
  const into = button('폴더에 저장…', () =>
    void guarded('폴더에 저장하는 중…', async () => {
      const to = await picker!({ mode: 'readwrite' });
      const all = await files();
      const n = await saveInto(to, all, (k) => (bar.value = k / all.length));
      return `파일 ${n}개를 저장했습니다. 같은 이름의 파일은 덮어쓰지 않습니다.`;
    }),
  );
  const sheet = button('목록 CSV', () => download(csv(), uiText('보낸목록.csv')));

  function paintBar(): void {
    const sent = plan.rows.filter((r) => r.send && r.f.needs);
    const made = plan.rows.some((r) => r.f.out.length) || !!set.book;
    const stale = sent.some((r) => r.f.state === 'done' && !set.fresh(r, plan));
    for (const b of [addFiles, addFolder]) b.disabled = busy();
    clear.disabled = saving || !set.files.length;
    start.disabled = busy() || !sent.length || !!plan.clashes.length;
    stop.hidden = !set.doing;
    start.hidden = !!set.doing;
    // 고르기를 바꾼 뒤의 옛 결과는 목록과 맞지 않는다
    for (const b of [zip, into]) b.disabled = busy() || !made || stale;
    into.hidden = !picker;
    sheet.disabled = busy() || !set.files.some((f) => f.needs || f.failure);
    jobs.inert = busy();
    bar.hidden = !busy();
    if (set.doing) bar.value = set.finished / Math.max(1, set.todo);
    clash.replaceChildren(...(plan.clashes.length ? [h('span', {}, '새 이름이 겹칩니다. 목록에서 이름을 고치거나 규칙을 바꾸십시오:'), ' ', h('span', { translate: 'no' }, plan.clashes.join(', '))] : []));
    pdfMore.hidden = set.options.pdf === 'none';
    keepFocus();
  }
  const paintAll = (): void => {
    plan = set.plan();
    for (const [id, { li }] of lines)
      if (!set.files.some((f) => f.id === id)) {
        li.remove();
        lines.delete(id);
      }
    for (const r of plan.rows) paint(r);
    const want: HTMLElement[] = plan.rows.length ? plan.rows.map((r) => lines.get(r.f.id)!.li) : [none];
    // 이미 제자리면 두어 초점을 잃지 않게 한다
    if (want.length !== list.children.length || want.some((li, i) => li !== list.children[i])) list.replaceChildren(...want);
    paintTags();
    paintBar();
  };
  /** 누른 단추가 꺼지거나 숨으면 초점이 창 밖으로 빠진다: 도는 동안은 「멈추기」로, 끝나면 누른 단추로 돌린다 */
  let pressed: HTMLButtonElement | null = null;
  const lost = (b: HTMLButtonElement): boolean => b.disabled || !!b.hidden || !!b.closest('[inert],[hidden]');
  function keepFocus(): void {
    const now = document.activeElement;
    if (!pressed || !root.isConnected || (now && now !== document.body && !(now instanceof HTMLButtonElement && root.contains(now) && (lost(now) || now === stop)))) return;
    const to = set.doing ? stop : [pressed, zip, start, addFiles].find((b) => !lost(b));
    if (to && to !== now) to.focus({ preventScroll: true });
  }
  const root = h(
    'div',
    { class: 'bt sd' },
    h('div', { class: 'bt-cols' }, h('div', { class: 'bt-files' }, h('div', { class: 'bt-bar' }, addFiles, addFolder, clear, one, folder), list), jobs),
    h('div', { class: 'bt-foot' }, bar, status, clash, alert, h('div', { class: 'bt-bar' }, start, stop, zip, into, sheet)),
  );
  guardKeys(root);
  root.addEventListener('click', (ev) => {
    const b = (ev.target as Element).closest('button');
    if (b && b !== stop) pressed = b;
  }, true);
  set.onChange = (f) => {
    if (!f) return paintAll();
    const r = plan.rows.find((x) => x.f === f);
    if (r) paint(r);
    if (set.doing) bar.value = set.finished / Math.max(1, set.todo);
  };
  set.onEnd = (what, stopped) => {
    const sent = plan.rows.filter((r) => r.send);
    const failed = plan.rows.filter((r) => r.f.state === 'failed' || (r.send && r.f.report?.refused)).length;
    const told: string[] = [];
    if (stopped) told.push('멈췄습니다. 그때까지 낸 파일은 저장할 수 있습니다.');
    else if (what === 'read') told.push(...note);
    else told.push(`도면 ${sent.length}개 가운데 ${sent.filter((r) => r.f.out.length).length}개를 만들고, 다시 읽어 처음 도면과 같은 것을 확인했습니다.`);
    if (failed && !stopped) told.push(`${failed}개는 하지 못했습니다. 까닭은 목록에 있습니다.`);
    const gone = new Set(plan.rows.filter((r) => r.send && r.f.needs).flatMap((r) => set.missing(r, by()))).size;
    if (gone && !stopped) told.push(uiFill('찾지 못했거나 함께 넣지 않은 참조와 그림이 {0}개 있습니다. 목록에 적습니다.', String(gone)));
    status.replaceChildren(...spans(told, ' '));
    // 창을 닫아 두었으면 명령행에 알린다
    if (!root.isConnected) app.cmd.print(told.map(uiText).join(' '), 'res');
  };
  const back = dialog('보낼 묶음 만들기', root, [{ label: '닫기' }]);
  (back.querySelector('.dialog') as HTMLElement | null)?.style.setProperty('width', 'min(1120px, 100%)');
  // 창 어디에 놓아도 받는다. 뒤의 편집기가 도면으로 열지 않게 여기서 그친다
  for (const type of ['dragenter', 'dragover', 'dragleave', 'drop'] as const)
    back.addEventListener(type, (ev) => {
      if (![...(ev.dataTransfer?.types ?? [])].includes('Files')) return;
      ev.preventDefault();
      ev.stopPropagation();
      list.classList.toggle('over', type === 'dragenter' || type === 'dragover');
      if (type === 'drop' && !busy()) void take(dropped(ev.dataTransfer!));
    });
  d.relang = paintAll;
  paintAll();
  if (set.files.some((f) => f.out.length) && !set.doing) status.textContent = '앞서 낸 파일이 남아 있습니다.';
  (set.files.length ? list.querySelector<HTMLElement>('input') ?? addFiles : addFiles).focus({ preventScroll: true });
}
