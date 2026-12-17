/**
 * 자동 저장과 도면 복구: SAVETIME(분, 0이면 끔), DRAWINGRECOVERY(도면 복구 관리자), DRAWINGRECOVERYHIDE, RECOVER.
 * 바뀐 도면을 SAVETIME마다 이 브라우저(IndexedDB)에 QSAVE와 같은 형식으로 저장해 둔다(AutoCAD의 .sv$ 자리).
 * 저장하거나 닫으면 지우고, 브라우저가 갑자기 닫히면 남아 다음에 열 때 복구할 수 있다. 파일은 이 컴퓨터를 떠나지 않는다.
 */
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import { quickSaveTarget } from './save';
import { syncActiveVports } from './vports';
import { baseName, download } from './export';
import { ask, dialog, h, toast } from './ui/dom';
import { ft } from './filetext';
import { prefGet, prefNumber, prefSet } from './prefstore';
import { failureLine } from './openerror';

const DB = 'opencad-recovery';
const STORE = 'docs';
const PREF = 'opencad.savetime';
/** 이 창(탭)의 열쇠 앞머리: 여러 창이 같은 저장소를 써도 섞이지 않게 */
const SESSION = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
/** 자동 저장본을 남기지 못했을 때(AUTOSAVENOW·새 판 바꾸기 — 370차, 다섯 언어 사전) */
export const AUTOSAVE_FAILED = '자동 저장하지 못했습니다(이 브라우저 저장소가 가득 찼거나 막혔습니다). 도면을 파일로 저장하십시오.';

export interface RecoveryEntry {
  id: string;
  name: string;
  format: 'dwg' | 'dxf';
  version: string;
  savedAt: number;
  size: number;
  data: Uint8Array;
}

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
      req.onsuccess = () => {
        const db = req.result;
        // 새 판 탭이 판을 올리려 하면 닫는다(396차 — recent.ts 꼴; 하던 자동 저장 거래는 끝난다)
        db.onversionchange = () => db.close();
        resolve(db);
      };
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function withStore<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore, done: (v: T) => void) => void, fallback: T): Promise<T> {
  const db = await openDb();
  if (!db) return fallback;
  try {
    return await new Promise<T>((resolve) => {
      const tx = db.transaction(STORE, mode);
      let out = fallback;
      fn(tx.objectStore(STORE), (v) => (out = v));
      tx.oncomplete = () => resolve(out);
      tx.onerror = () => resolve(fallback);
      tx.onabort = () => resolve(fallback);
    });
  } catch {
    return fallback;
  } finally {
    db.close();
  }
}

export function listRecovery(): Promise<RecoveryEntry[]> {
  return withStore<RecoveryEntry[]>(
    'readonly',
    (s, done) => {
      const req = s.getAll();
      // 다른 꼴 항목(옛 판·다른 값 — 369차)은 거른다: 시작 알림·관리자가 id 글·이름·바이트를 쓴다(recent.ts list 꼴)
      const ok = (e: RecoveryEntry) => !!e && typeof e.id === 'string' && typeof e.name === 'string' && ArrayBuffer.isView(e.data) && Number.isFinite(e.savedAt);
      req.onsuccess = () => done((req.result as RecoveryEntry[]).filter(ok).sort((a, b) => b.savedAt - a.savedAt));
    },
    [],
  );
}

function putRecovery(e: RecoveryEntry): Promise<boolean> {
  return withStore<boolean>('readwrite', (s, done) => (s.put(e).onsuccess = () => done(true)), false);
}

export function deleteRecovery(id: string): Promise<boolean> {
  return withStore<boolean>('readwrite', (s, done) => (s.delete(id).onsuccess = () => done(true)), false);
}

// ---------------------------------------------------------------------------
// 살아 있는 창(380차 — 여러 탭 견딤): 다른 탭이 지금 편집 중인 도면의 자동 저장본은 「복구할 도면」이 아니다(열면 두 탭이 같은 도면을 따로
// 고치고, 지우면 그 탭이 꺼질 때 복구본이 없다). 창마다 살아 있는 동안 Web Locks 잠금을 쥔다 — 탭이 닫히거나 꺼지면 브라우저가 놓는다
// ---------------------------------------------------------------------------

const ALIVE = 'opencad-recovery-alive:';
type Locks = { request(name: string, cb: () => Promise<void>): Promise<unknown>; query(): Promise<{ held?: { name?: string }[] }> };
const locks = (): Locks | undefined => (globalThis.navigator as { locks?: Locks } | undefined)?.locks;

/** 이 창이 살아 있는 동안 잠금을 쥔다(Web Locks가 없는 브라우저는 건너뜀 — 전처럼 모든 다른 창 것을 복구할 것으로 본다) */
function holdAlive(): void {
  try {
    void locks()
      ?.request(ALIVE + SESSION, () => new Promise<void>(() => {}))
      .catch(() => {});
  } catch {
    /* 쥐지 못함 */
  }
}

/** 다른 창이 남긴 자동 저장본 가운데 그 창이 지금 살아 있지 않은 것(복구할 것). 살아 있는 창을 모르면 모두 */
async function recoverable(): Promise<RecoveryEntry[]> {
  const items = (await listRecovery()).filter((e) => !e.id.startsWith(`${SESSION}-`));
  let live = new Set<string>();
  try {
    const q = await locks()?.query();
    live = new Set((q?.held ?? []).map((l) => l.name ?? '').filter((n) => n.startsWith(ALIVE)).map((n) => n.slice(ALIVE.length)));
  } catch {
    /* 물을 수 없음 — 모두 */
  }
  return items.filter((e) => !live.has(e.id.slice(0, e.id.indexOf('-'))));
}

// ---------------------------------------------------------------------------
// 자동 저장
// ---------------------------------------------------------------------------

/**
 * SAVETIME(분). 이 브라우저에 보관 — OPTIONS 「저장 간격」과 같은 보관 값(prefstore). 저장소를 못 쓰거나 가득 차면 이 창만
 * (369차 — 전에는 쓰기 실패 뒤에도 저장소만 읽어 SAVETIME 0으로 꺼도 기본 10분마다 자동 저장했다)
 */
export function saveTime(): number {
  // 빈 글·0~600 밖(SAVETIME 명령·OPTIONS가 받지 않는 값)은 기본 10분(410차 — 저장된 값 읽기 견딤: 전에는 손으로 비운 값·음수가 0으로 읽혀 자동 저장이 말없이 꺼졌다)
  const v = prefNumber(prefGet(PREF));
  return v >= 0 && v <= 600 ? Math.round(v) : 10;
}

function setSaveTime(v: number): void {
  prefSet(PREF, String(v));
}

const idOf = (st: DocState) => `${SESSION}-${st.docId}`;
/** 문서별 마지막 자동 저장(편집 세대, 단조 시계 때) */
const last = new WeakMap<DocState, { gen: number; at: number }>();
/**
 * 자동 저장 간격을 재는 시계 — 단조 시계(466차: 전에는 벽시계라 사용자가 시계를 돌리거나 NTP가 맞추면 앞뒤로 뛰어, 때가 아닌데 다음 30초 차례에
 * 곧바로 저장했다). 잠든 동안 멈추는 브라우저도 숨김(onHide)에 곧바로 남기므로 잃지 않는다. performance가 없는 환경만 벽시계
 */
const mono = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());
let busy = false;
/** 숨김·30초 시계 자동 저장이 남기지 못했음을 알렸다(400차 — 바뀐 도면이 모두 남으면 풂) */
let warned = false;

/** 바뀐 도면을 하나씩 자동 저장한다(때가 된 것만, force면 바뀐 것 모두). auto면 숨김·30초 시계(남기지 못하면 알림 한 번) */
async function autosaveTick(app: App, force = false, auto = false): Promise<number> {
  const minutes = saveTime();
  if (busy || (!force && minutes <= 0)) return 0;
  busy = true;
  let n = 0;
  let lost = 0;
  try {
    for (const st of [...app.docs]) {
      if (!st.session?.dirty) continue;
      const prev = last.get(st);
      if (prev && prev.gen === st.gen) continue;
      // 처음 바뀐 도면은 그때부터 SAVETIME 뒤에(AutoCAD와 같다)
      if (!prev && !force) {
        last.set(st, { gen: -1, at: mono() });
        continue;
      }
      // 단조 시계라 시계를 돌려도 차이가 그대로다(466차). 음수(performance 없는 벽시계 대체 길에서 시계를 뒤로 돌림)는 오래된 것으로 본다(378차)
      const age = prev ? mono() - prev.at : Infinity;
      const due = force || age < 0 || age >= minutes * 60_000;
      if (!due) continue;
      // QSAVE와 같은 바이트(728차): 같은 형식·버전·이진(다른 이름으로 저장한 뒤에도 — 아직 모르면 새 도면이라 DXF 2018), 같은 *Active 뷰(지금 화면 — 되살리면 그 화면으로)
      const t = quickSaveTarget(st) ?? { format: 'dxf' as const, version: 'AC1032', binary: false };
      try {
        await app.edits.flush(st);
        syncActiveVports(app, st);
        const gen = st.gen;
        const res = await app.engine.save(st.docId, t.format, t.version, t.binary, st.savedTab);
        if (!app.docs.includes(st)) continue;
        const ok = await putRecovery({ id: idOf(st), name: st.saveName, format: t.format, version: t.version, savedAt: Date.now(), size: res.data.byteLength, data: res.data });
        // 남기지 못했으면(저장소가 가득 참·막힘 — 369차) 그 세대는 자동 저장본이 없다: 아래 catch처럼 다음 차례에 다시(알림 없이)
        last.set(st, { gen: ok ? gen : -1, at: mono() });
        if (ok) n++;
        else lost++;
      } catch {
        // 자동 저장이 실패해도 작업은 계속한다(다음 차례에 다시)
        last.set(st, { gen: -1, at: mono() });
      }
    }
  } finally {
    busy = false;
  }
  // 숨김·30초 시계가 저장소에 남기지 못했으면 한 번 알린다(400차 — 전에는 조용히 다음 차례로 넘겨, 다음에 열면 되살릴 줄 안 고침이 없었다).
  // 다음 차례에는 그대로 다시 시도하되 같은 실패를 거듭 알리지 않고, 바뀐 도면이 모두 지금 세대까지 남으면(다시 됨 — 조용히) 다음 실패를 다시 알린다.
  // 엔진 저장 실패(위 catch — 메모리)는 원문의 까닭(저장소)과 달라 그대로 둔다
  if (auto && lost && !warned) {
    warned = true;
    toast(AUTOSAVE_FAILED, 'warn', 8000);
  } else if (auto && !lost && !app.docs.some((st) => st.session?.dirty && last.get(st)?.gen !== st.gen)) warned = false;
  return n;
}

/**
 * 바뀐 도면을 지금 모두 자동 저장한다(새 판으로 바꾸려고 다시 읽기 전 등). 지금 편집 세대의 자동 저장본이 있는 바뀐 도면 수
 * (369차 — 전에는 이번에 저장한 수: 앞 차례에 이미 남긴 도면은 빠지고, 저장소가 가득 차 못 남겨도 부르는 쪽이 알 수 없었다)
 */
export async function autosaveNow(app: App): Promise<number> {
  await autosaveTick(app, true);
  return app.docs.filter((st) => st.session?.dirty && last.get(st)?.gen === st.gen).length;
}

/** 저장하거나 닫은 도면의 자동 저장본을 지운다 */
export function forgetRecovery(st: DocState): void {
  last.delete(st);
  void deleteRecovery(idOf(st));
}

// ---------------------------------------------------------------------------
// 도면 복구 관리자
// ---------------------------------------------------------------------------

let manager: HTMLDivElement | null = null;

function fmtTime(t: number): string {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

async function openEntry(app: App, e: RecoveryEntry): Promise<void> {
  const ext = e.format === 'dwg' ? 'dwg' : 'dxf';
  const st = await app.openFile(`${baseName(e.name)}_recover.${ext}`, e.data.buffer.slice(e.data.byteOffset, e.data.byteOffset + e.data.byteLength) as ArrayBuffer);
  if (st) {
    st.saveName = e.name;
    app.cmd.print(`${ft(e.name)}의 자동 저장본(${fmtTime(e.savedAt)})을 열었습니다. 원래 파일에 저장하려면 다른 이름으로 저장하십시오.`);
  }
}

async function showManager(app: App): Promise<void> {
  manager?.remove();
  manager = null;
  const list = await recoverable();
  const body = h('div', { class: 'recovery' });
  const render = (items: RecoveryEntry[]) => {
    body.replaceChildren();
    if (!items.length) {
      body.append(h('p', {}, '복구할 도면이 없습니다.'));
      return;
    }
    body.append(h('p', { style: 'margin:0 0 8px;color:var(--text-dim)' }, '브라우저가 갑자기 닫히기 전에 자동 저장한 도면입니다. 열어서 확인한 뒤 저장하십시오.'));
    const rows = items.map((e) => {
      const open = h('button', { class: 'btn primary' }, '열기');
      const save = h('button', { class: 'btn' }, '내려받기');
      const del = h('button', { class: 'btn' }, '삭제');
      open.addEventListener('click', () => void openEntry(app, e));
      save.addEventListener('click', () => {
        // 복구본은 도면 크기라 내려받기 주소를 못 만들 수 있다(메모리) — 단추 처리기 밖으로 던지지 않고 알린다(370차)
        try {
          // 확장자는 열기(openEntry)와 같은 꼴 — 옛 판·다른 값의 모르는 형식 글을 파일 이름에 붙이지 않는다(410차)
          download(new Blob([e.data as BlobPart]), `${baseName(e.name)}_recover.${e.format === 'dwg' ? 'dwg' : 'dxf'}`);
        } catch (err) {
          // 메모리 실패는 영어 원문 대신 이미 있는 안내 글 한 줄(381차)
          toast(failureLine(err, (m) => `저장하지 못했습니다: ${m}`), 'error');
        }
      });
      del.addEventListener('click', async () => {
        // 다른 창이 남긴 하나뿐인 사본이라 묻는다(425차 — 잘못 누른 한 번에 말없이 지웠다; 「모두 삭제」 꼴. 되돌리기 알림은 이 모달 상자의 막 뒤에 가려 누를 수 없다)
        const a = await ask('도면 복구 관리자', `자동 저장본 "${ft(e.name)}"을(를) 지울까요?`, [
          { label: '삭제', value: 'yes', primary: true },
          { label: '취소', value: 'no' },
        ]);
        if (a !== 'yes') return;
        await deleteRecovery(e.id);
        render(items.filter((x) => x !== e));
      });
      return h(
        'tr',
        {},
        h('td', { translate: 'no' }, e.name),
        h('td', { style: 'white-space:nowrap' }, fmtTime(e.savedAt)),
        // 크기는 거른 바이트에서(410차 — size 칸이 빠진 옛 꼴 기록이면 「NaN KB」였다)
        h('td', { style: 'white-space:nowrap;text-align:right' }, `${(e.data.byteLength / 1024).toFixed(0)} KB`),
        h('td', { style: 'white-space:nowrap' }, open, ' ', save, ' ', del),
      );
    });
    body.append(h('table', { class: 'grid' }, h('thead', {}, h('tr', {}, h('th', {}, '도면'), h('th', {}, '자동 저장'), h('th', {}, '크기'), h('th', {}, ''))), h('tbody', {}, ...rows)));
  };
  render(list);
  manager = dialog('도면 복구 관리자', body, [
    {
      label: '모두 삭제',
      run: () => {
        void (async () => {
          const items = await recoverable();
          if (!items.length) return;
          const a = await ask('도면 복구 관리자', `자동 저장본 ${items.length}개를 모두 지울까요?`, [
            { label: '삭제', value: 'yes', primary: true },
            { label: '취소', value: 'no' },
          ]);
          if (a !== 'yes') return;
          for (const e of items) await deleteRecovery(e.id);
          render([]);
        })();
        return false;
      },
    },
    { label: '닫기', primary: true },
  ]);
}

export function registerAutosaveCommands(app: App): void {
  // 30초마다 때가 된 도면을 자동 저장
  setInterval(() => void autosaveTick(app, false, true), 30_000);
  // 탭이 숨거나 쪽을 떠나면(394차 — 휴대폰 브라우저는 숨은 탭을 알림 없이 없앨 수 있다) 때가 된 도면 셈과 상관없이 바뀐 도면을 곧바로 한 번.
  // 자동 저장을 껐으면(SAVETIME 0) 하지 않고, 이미 남긴 세대는 건너뛰며, 저장이 진행 중이면 건너뛴다(busy). 저장은 비동기 — 여기서는 시작만
  const prevHide = app.onHide;
  app.onHide = () => {
    prevHide?.();
    if (saveTime() > 0) void autosaveTick(app, true, true);
  };
  // 닫은 도면은 자동 저장본을 지운다
  const prevClosed = app.onClosed;
  app.onClosed = (st) => {
    prevClosed?.(st);
    forgetRecovery(st);
  };
  // 이 창이 살아 있음을 다른 창에 알리고(380차), 시작할 때 꺼진 다른 창에서 남은 자동 저장본이 있으면 알린다
  holdAlive();
  void recoverable().then((items) => {
    const n = items.length;
    if (n) toast(`복구할 수 있는 도면이 ${n}개 있습니다. DRAWINGRECOVERY로 여십시오.`, 'warn', 8000);
  });

  app.register({
    name: 'SAVETIME',
    title: '자동 저장 간격',
    noDoc: true,
    transparent: true,
    async run(ctx: CommandContext) {
      const cur = saveTime();
      const r = await ctx.getPoint(`SAVETIME에 대한 새 값 입력 <${cur}>:`, { preferNumber: true, allowText: true });
      if (!('text' in r)) return;
      const v = Math.round(Number(r.text));
      if (!Number.isFinite(v) || v < 0 || v > 600) {
        ctx.print('0과 600 사이의 정수를 입력하십시오.', 'err');
        return;
      }
      setSaveTime(v);
      ctx.print(v ? `${v}분마다 바뀐 도면을 이 브라우저에 자동 저장합니다.` : '자동 저장을 껐습니다.');
    },
  });

  app.register({
    name: 'DRAWINGRECOVERY',
    aliases: ['DRM'],
    title: '도면 복구 관리자',
    noDoc: true,
    run: () => showManager(app),
  });

  app.register({
    name: 'DRAWINGRECOVERYHIDE',
    title: '도면 복구 관리자 닫기',
    noDoc: true,
    run: () => {
      manager?.remove();
      manager = null;
    },
  });

  app.register({
    name: 'AUTOSAVENOW',
    title: '지금 자동 저장',
    async run(ctx) {
      const n = await autosaveTick(app, true);
      // 지금 세대의 자동 저장본이 없는 바뀐 도면이 남았으면 실패를 알린다(370차 — 전에는 저장소가 가득 차거나 막혀도 「없습니다」)
      if (app.docs.some((st) => st.session?.dirty && last.get(st)?.gen !== st.gen)) ctx.print(AUTOSAVE_FAILED, 'err');
      else ctx.print(n ? `바뀐 도면 ${n}개를 이 브라우저에 자동 저장했습니다.` : '자동 저장할 바뀐 도면이 없습니다.');
    },
  });

  app.register({
    name: 'RECOVER',
    title: '복구',
    noDoc: true,
    async run(ctx) {
      // 파일을 골라 열고 감사(AUDIT)로 고친다
      const input = h('input', { type: 'file', accept: '.dxf,.dwg,.DXF,.DWG', hidden: true }) as HTMLInputElement;
      document.body.append(input);
      const file = await new Promise<File | null>((resolve) => {
        input.addEventListener('change', () => resolve(input.files?.[0] ?? null), { once: true });
        input.addEventListener('cancel', () => resolve(null), { once: true });
        input.click();
      });
      input.remove();
      if (!file) return;
      const st = await app.openFile(file.name, await file.arrayBuffer());
      if (!st) return;
      ctx.print(`${ft(file.name)}을(를) 열었습니다. 도면을 검사합니다.`);
      if (app.findCommand('AUDIT')) await app.run('AUDIT', 'Y');
    },
  });
}
