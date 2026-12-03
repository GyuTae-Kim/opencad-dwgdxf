/**
 * 사용자가 불러온 SHX 글꼴을 이 브라우저(IndexedDB)에 보관한다. 다음에 열 때 다시 고르지 않아도 된다.
 * 저장소를 쓸 수 없는 환경(사생활 보호 창 등)·가득 찬 저장소에서는 건너뛰고, 남기지 못했음을 부르는 쪽(shxfonts.ts addShxFonts)이 알린다(400차).
 */
const DB = 'opencad-fonts';
const STORE = 'shx';

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => {
        const db = req.result;
        // 새 판 탭이 판을 올리려 하면 닫는다(396차 — recent.ts 꼴)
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

/** 남겼으면 true(400차 — 저장소가 가득 차거나(거래 abort) 막히면 false: 부르는 쪽이 「이 세션에서만」을 알린다) */
export async function saveFonts(files: { name: string; data: Uint8Array }[]): Promise<boolean> {
  const db = await open();
  if (!db) return false;
  try {
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      const st = tx.objectStore(STORE);
      for (const f of files) st.put(f.data, f.name.toLowerCase());
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    });
  } catch {
    /* 보관하지 못해도 이번에는 쓴다 */
    return false;
  } finally {
    db.close();
  }
}

export async function loadFonts(): Promise<{ name: string; data: Uint8Array }[]> {
  const db = await open();
  if (!db) return [];
  try {
    return await new Promise((resolve) => {
      const out: { name: string; data: Uint8Array }[] = [];
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (!c) return resolve(out);
        // 바이트가 아닌 값(옛 판·다른 앱·손으로 고친 기록)은 건너뛴다 — 지우지 않는다(410차: 전에는 new Uint8Array(값)이 음수·아주 큰 수에서 이 처리 안에서
        // 던져 잡히지 않고 이 약속이 끝나지 않았으며, 글·객체는 빈 글꼴이 되었다)
        const v: unknown = c.value;
        const data = ArrayBuffer.isView(v) ? new Uint8Array(v.buffer, v.byteOffset, v.byteLength) : Object.prototype.toString.call(v) === '[object ArrayBuffer]' ? new Uint8Array(v as ArrayBuffer) : null;
        if (data) out.push({ name: String(c.key), data });
        c.continue();
      };
      req.onerror = () => resolve(out);
    });
  } catch {
    return [];
  } finally {
    db.close();
  }
}

export async function clearFonts(): Promise<void> {
  const db = await open();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    /* 무시 */
  } finally {
    db.close();
  }
}
