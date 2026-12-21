/**
 * 최근 문서: 이 브라우저의 IndexedDB(opencad-2d, recent)에만 저장한다(서버로 보내지 않는다).
 * 항목 꼴 { id: '이름:크기', name, size, time, data: ArrayBuffer }은 서비스 워커의 공유 받기(tools/sw-template.js)도 같이 쓴다.
 */
import { dateTimeText, screenLocale } from './datetext';

export interface RecentEntry {
  id: string;
  name: string;
  size: number;
  time: number;
}

/** 지운 최근 문서 기록(425차 「되돌리기」 사본 — 저장소의 항목 그대로, 바이트 포함) */
export type RecentRecord = RecentEntry & { data: ArrayBuffer };

/** 열쇠 「이름:크기」의 크기(값을 읽지 않고 — 425차). 꼴이 다르면 무한(사본을 만들지 않는다) */
const keySize = (k: IDBValidKey): number => {
  const m = /:(\d+)$/.exec(String(k));
  return m ? Number(m[1]) : Infinity;
};

/**
 * 저장해 둔 파일 읽기 결과: 있음 / 공유 받은 큰 파일(733차 — 최근 문서 한 파일 최대보다 커서 서비스 워커가 받은 파일(Blob) 그대로 담은 것: 바이트는 여는 쪽이 읽고
 * 기록은 지운다) / 없음(지워짐) / 지금 못 읽음(저장소 오류)
 */
export type RecentRead = { kind: 'ok'; name: string; data: ArrayBuffer } | { kind: 'file'; name: string; size: number; file: Blob } | { kind: 'missing' } | { kind: 'error' };

const DB = 'opencad-2d';
const STORE = 'recent';
export const RECENT_MAX = 8;
export const RECENT_MAX_SIZE = 60 * 1024 * 1024;
/**
 * 이 창이 본 가장 늦은 항목 때(목록을 읽을 때 적는다). 새로 적는 때는 지금, 다만 이것보다 앞서지 않게(378차 — 전에는 시계를 뒤로 돌리면
 * 방금 연 파일이 가장 옛 때라 8개가 차 있으면 곧 지워지고, 다시 연 파일이 맨 앞에 오지 않았다)
 */
let newest = 0;
const stamp = (): number => Math.max(Date.now(), newest + 1);

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => {
      const db = req.result;
      // 새 판 탭이 판을 올리려 하면 이 연결을 닫는다(396차 — 전에는 일하는 동안 연 연결이 새 탭의 열기를 막아(blocked) 그 탭이 포기했다;
      // 하던 거래는 끝나고, 늦게 열린 연결도 스스로 닫힌다)
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    // 다른 연결이 판 올리기를 막으면 기다리지 않는다(369차 — 전에는 약속이 끝나지 않아 최근 목록이 기다림에 남았다; autosave·fontstore 꼴)
    req.onblocked = () => reject(new Error('blocked'));
  });
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const r = fn(t.objectStore(STORE));
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
        // 연결은 일이 끝나면 닫는다(서비스 워커·다른 창이 같은 저장소를 연다)
        t.oncomplete = t.onabort = t.onerror = () => db.close();
      }),
  );
}

/** 최근 문서의 때: 오늘이면 시각, 올해면 월·일·시각, 그 전이면 연·월·일(지금 화면 언어로 — 345차부터 datetext.ts 한 곳) */
export function recentTimeLabel(time: number, now: number, locale = screenLocale()): string {
  // 앞날 때(시계를 뒤로 돌린 뒤의 기록 — 위 stamp도 그렇게 적을 수 있다)는 지금으로(378차 — 전에는 내일 날짜로 보였다)
  const t = new Date(Math.min(time, now));
  const n = new Date(now);
  const sameYear = t.getFullYear() === n.getFullYear();
  const sameDay = sameYear && t.getMonth() === n.getMonth() && t.getDate() === n.getDate();
  const opts: Intl.DateTimeFormatOptions = sameDay ? { hour: 'numeric', minute: '2-digit' } : sameYear ? { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' } : { year: 'numeric', month: 'short', day: 'numeric' };
  return dateTimeText(t, opts, locale);
}

export class RecentStore {
  async list(): Promise<RecentEntry[]> {
    try {
      const all = (await tx('readonly', (s) => s.getAll())) as (RecentEntry & { data?: ArrayBuffer })[];
      // 크기·때가 수가 아닌 기록(옛 판·다른 값 — 410차: 시작 화면이 「NaN MB · Invalid Date」를 보였고 넘침 지우기 차례가 흔들렸다)은 건너뛴다 — 지우지는 않는다
      const list = all
        .filter((e) => e && typeof e.id === 'string' && typeof e.name === 'string' && Number.isFinite(e.size) && Number.isFinite(e.time))
        .map(({ id, name, size, time }) => ({ id, name, size, time }))
        .sort((a, b) => b.time - a.time);
      for (const e of list) if (Number.isFinite(e.time) && e.time > newest) newest = e.time;
      return list;
    } catch {
      return [];
    }
  }

  /** 남겼으면 true(60MB보다 크거나 저장소를 못 쓰면 false) */
  async add(name: string, data: ArrayBuffer): Promise<boolean> {
    if (data.byteLength > RECENT_MAX_SIZE) return false;
    try {
      const id = `${name}:${data.byteLength}`;
      const put = () => tx('readwrite', (s) => s.put({ id, name, size: data.byteLength, time: stamp(), data }));
      await put();
      let list = await this.list();
      // 맨 앞이 아니면(다른 창·공유 받기가 더 늦은 때로 적었거나 이 창이 목록을 아직 읽지 않음) 이제 안 가장 늦은 때 뒤로 한 번 더(378차)
      if (list[0] && list[0].id !== id) {
        await put();
        list = await this.list();
      }
      for (const old of list.slice(RECENT_MAX)) await tx('readwrite', (s) => s.delete(old.id));
      return true;
    } catch {
      /* 저장 공간을 쓸 수 없는 환경(비공개 창 등) */
      return false;
    }
  }

  /** 파일 바이트(순서를 맨 앞으로 올린다). 없거나 못 읽으면 null */
  async get(id: string): Promise<ArrayBuffer | null> {
    const r = await this.read(id);
    return r.kind === 'ok' ? r.data : r.kind === 'file' ? r.file.arrayBuffer().catch(() => null) : null;
  }

  /** 파일 이름과 바이트(순서를 맨 앞으로 올린다) */
  async read(id: string): Promise<RecentRead> {
    let r: (RecentEntry & { data?: ArrayBuffer | Blob }) | undefined;
    try {
      r = (await tx('readonly', (s) => s.get(id))) as (RecentEntry & { data?: ArrayBuffer | Blob }) | undefined;
    } catch {
      return { kind: 'error' };
    }
    if (!r?.data) return { kind: 'missing' };
    // 공유 받은 큰 파일(733차 — tools/sw-template.js receiveShare): 열면 지우므로 순서를 올리지 않는다(큰 바이트를 다시 써 넣지 않게)
    if (Object.prototype.toString.call(r.data) !== '[object ArrayBuffer]' && typeof (r.data as Blob).arrayBuffer === 'function') {
      const file = r.data as Blob;
      return { kind: 'file', name: r.name, size: Number.isFinite(r.size) ? r.size : file.size, file };
    }
    try {
      await tx('readwrite', (s) => s.put({ ...r, time: stamp() }));
    } catch {
      /* 순서만 못 바꿈 */
    }
    return { kind: 'ok', name: r.name, data: r.data as ArrayBuffer };
  }

  /** 지운다. keep이면 지운 기록(「되돌리기」 사본 — 425차, drop). 저장소를 못 쓰면 빈 목록 */
  remove(id: string, keep = false): Promise<RecentRecord[]> {
    return this.drop(id, keep).catch(() => []);
  }

  clear(keep = false): Promise<RecentRecord[]> {
    return this.drop(null, keep).catch(() => []);
  }

  /** 지운 기록을 그대로 되살린다(425차 「되돌리기」 — 이름·크기·때·바이트 그대로라 차례도 그대로). 저장소를 못 쓰면 조용히 */
  async restore(rows: RecentRecord[]): Promise<void> {
    try {
      for (const r of rows) await tx('readwrite', (s) => s.put(r));
    } catch {
      /* 저장소를 못 씀 */
    }
  }

  /**
   * 하나(id) 또는 모두(null)를 한 거래로 지운다. keep이고 지울 크기 합(열쇠 「이름:크기」로 셈 — 바이트를 읽지 않는다)이 한 파일 최대 이하면 지우기 전에
   * 읽은 기록을 돌려준다(425차 — 넘으면 읽지 않고 되돌리기 없이 지금처럼: 되돌리기 사본으로 큰 할당을 만들지 않는다, 휴대폰 탭 메모리)
   */
  private drop(id: string | null, keep: boolean): Promise<RecentRecord[]> {
    return open().then(
      (db) =>
        new Promise<RecentRecord[]>((resolve, reject) => {
          const t = db.transaction(STORE, 'readwrite');
          const s = t.objectStore(STORE);
          let kept: RecentRecord[] = [];
          const take = (sum: number) => {
            if (sum <= RECENT_MAX_SIZE) {
              const got = id === null ? s.getAll() : s.get(id);
              got.onsuccess = () => (kept = ([] as RecentRecord[]).concat(got.result ?? []));
            }
            if (id === null) s.clear();
            else s.delete(id);
          };
          if (!keep) take(Infinity);
          else if (id !== null) take(keySize(id));
          else {
            const keys = s.getAllKeys();
            keys.onsuccess = () => take(keys.result.reduce<number>((a, k) => a + keySize(k), 0));
          }
          t.oncomplete = () => (db.close(), resolve(kept));
          t.onabort = () => (db.close(), reject(t.error));
        }),
    );
  }
}
