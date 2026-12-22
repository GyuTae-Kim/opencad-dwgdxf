/**
 * 불러온 플롯 스타일 표(CTB·STB). 펜 표만 이 브라우저(localStorage)에 보관한다.
 */
import { type CtbPen, type CtbTable, readCtb } from '../render/ctb';
import { PIA_LINEWEIGHTS, standardCtbPens } from '../edit/filecmds/pia';
import { h, toast } from './ui/dom';
import { NOT_KEPT } from './prefstore';

const KEY = 'opencad.ctb';
/** 보관하는 표의 판. 758차 전(판 없음)에는 펜 굵기를 표의 다음 칸에서 읽어 한 칸 굵다 */
const EDITION = 2;
type Kept = CtbTable & { v?: number };
const tables = new Map<string, CtbTable>();
let restored = false;

/** 보관한 표 → 펜 표. 옛 판은 굵기를 한 칸 되돌린다(표준 굵기에 없는 값은 고친 표라 앞 칸을 알 수 없어 그대로) */
function read({ v, ...t }: Kept): CtbTable {
  if (v === EDITION) return t;
  const fix = (p: CtbPen): CtbPen => {
    const i = p?.lineweight == null ? -1 : PIA_LINEWEIGHTS.indexOf(p.lineweight);
    return i > 0 ? { ...p, lineweight: PIA_LINEWEIGHTS[i - 1]! } : p;
  };
  return { ...t, pens: t.pens.map(fix), ...(Array.isArray(t.named) && { named: t.named.map(([n, p]) => [n, fix(p)]) }) };
}

/** 보관소의 표(이름 소문자 → 표). 못 읽거나 깨졌으면 빈 것 */
function stored(): Map<string, CtbTable> {
  const out = new Map<string, CtbTable>();
  try {
    const raw = localStorage.getItem(KEY);
    // 항목마다(410차 — 저장된 값 읽기 견딤: 전에는 이름이 글이 아닌 항목에서 던져 그 뒤 표를 못 읽었고, 다음 표 넣기(persist)가 그 표들을 지웠다)
    if (raw) for (const t of JSON.parse(raw) as Kept[]) if (typeof t?.name === 'string' && t.name && Array.isArray(t.pens)) out.set(t.name.toLowerCase(), read(t));
  } catch {
    /* 보관소를 못 쓰면 이번 세션만 */
  }
  return out;
}

function restore(): void {
  if (restored) return;
  restored = true;
  for (const [k, t] of stored()) tables.set(k, t);
}

/** 이 창에서 불러온 표(보관소에 얹을 것) */
const added = new Map<string, CtbTable>();

/**
 * 이 창에서 불러온 표를 보관소에 얹는다. 쓰기 직전 보관소를 다시 읽는다(380차 — 전에는 이 창이 처음 되살린 목록 전체로 다시 써, 그 뒤 다른 탭이
 * 불러온 펜 표를 지웠다)
 */
function persist(): void {
  const all = stored();
  for (const [k, t] of added) all.set(k, t);
  try {
    localStorage.setItem(KEY, JSON.stringify([...all.values()].map((t): Kept => ({ ...t, v: EDITION }))));
  } catch {
    // 저장소가 가득 참·막힘(400차 — 전에는 알림 없이 다음에 열면 없었다): 알리고 이 세션에서는 쓴다(tables)
    toast(NOT_KEPT, 'warn');
  }
}

/** 표를 등록한다(보관소에도) */
export function addCtb(t: CtbTable): void {
  restore();
  tables.set(t.name.toLowerCase(), t);
  added.set(t.name.toLowerCase(), t);
  persist();
}

export function ctbList(): CtbTable[] {
  restore();
  return [...tables.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** 이름의 표. 불러오지 않았어도 AutoCAD와 함께 오는 「Screening n%.ctb」는 농도를 안다(758차 — 전에는 고르는 목록에 있어도 농도 100으로 나왔다) */
export function ctbByName(name: string | undefined): CtbTable | undefined {
  restore();
  if (!name) return undefined;
  const pens = tables.has(name.toLowerCase()) || !/^screening /i.test(name) ? null : standardCtbPens(name);
  return pens ? { name, pens } : tables.get(name.toLowerCase());
}

/**
 * CTB·STB 파일들을 읽어 등록한다(보관소에도). 불러온 표들 — 고르기 상자(pickCtbFiles)와 창에 끌어 놓은 파일(401차 — ui/shell.ts openFiles)이 같은 길
 */
export async function addCtbFiles(files: File[]): Promise<CtbTable[]> {
  restore();
  const out: CtbTable[] = [];
  for (const f of files) {
    if (f.size > 4 * 1024 * 1024) continue;
    // 읽지 못한 파일(옮김·지움 — 397차)은 건너뛴다: 전에는 거절이 `void done()`으로 버려져 이 약속이 끝나지 않아 부른 쪽(플롯 「플롯 스타일 불러오기」·
    // CONVERTPSTYLES)이 아무 글 없이 멈추고 명령이 진행 중으로 남았다 — 이제 부른 쪽이 「…을(를) 읽지 못했습니다」로 알린다
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await f.arrayBuffer());
    } catch {
      continue;
    }
    const t = await readCtb(bytes, f.name);
    if (t) {
      tables.set(t.name.toLowerCase(), t);
      added.set(t.name.toLowerCase(), t);
      out.push(t);
    }
  }
  if (out.length) persist();
  return out;
}

/** CTB 파일을 골라 불러온다. 불러온 표들 */
export function pickCtbFiles(): Promise<CtbTable[]> {
  restore();
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', multiple: true, accept: '.ctb,.stb', style: 'display:none' }) as HTMLInputElement;
    const done = async () => {
      const out = await addCtbFiles([...(input.files ?? [])]);
      input.remove();
      resolve(out);
    };
    input.addEventListener('change', () => void done());
    input.addEventListener('cancel', () => {
      input.remove();
      resolve([]);
    });
    document.body.append(input);
    input.click();
  });
}
