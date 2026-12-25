/**
 * ZIP 읽기(의존성 없음 — 790차): 목록은 끝의 목차만 읽고, 항목은 달라고 할 때 그 자리만 읽어 푼다. 큰 묶음도 통째로 기억에 올리지 않는다.
 * 저장(0)과 DEFLATE(8), ZIP64의 크기와 자리를 읽는다. 암호를 건 항목과 다른 압축은 그 항목을 풀 때 까닭을 던진다.
 * 이름은 UTF-8 표시(비트 11)가 있거나 UTF-8로 읽히면 UTF-8, 아니면 한글 Windows가 쓰는 CP949다
 */
import { crc32 } from './zip';

export interface ZipItem {
  /** 묶음 안 경로('/'로 나눈다) */
  path: string;
  size: number;
  bytes(): Promise<ArrayBuffer>;
}

/** 풀지 못한 까닭: 읽을 수 없는 묶음, 암호, 모르는 압축, 깨진 항목 */
export class ZipError extends Error {
  constructor(readonly code: 'zip' | 'locked' | 'method' | 'broken') {
    super(code);
  }
}

const slice = async (b: Blob, from: number, to: number): Promise<DataView> => new DataView(await b.slice(from, to).arrayBuffer());
const u64 = (v: DataView, at: number): number => v.getUint32(at, true) + v.getUint32(at + 4, true) * 2 ** 32;

function nameOf(raw: Uint8Array, utf8: boolean): string {
  try {
    return new TextDecoder('utf-8', { fatal: !utf8 }).decode(raw).normalize('NFC');
  } catch {
    return new TextDecoder('euc-kr').decode(raw);
  }
}

/** 목차의 자리와 크기. 끝에 붙은 메모(65,535바이트까지) 앞에서 찾는다 */
async function directory(b: Blob): Promise<{ at: number; size: number }> {
  const from = Math.max(0, b.size - 65557);
  const v = await slice(b, from, b.size);
  for (let i = v.byteLength - 22; i >= 0; i--) {
    if (v.getUint32(i, true) !== 0x06054b50 || i + 22 + v.getUint16(i + 20, true) > v.byteLength) continue;
    const [size, at] = [v.getUint32(i + 12, true), v.getUint32(i + 16, true)];
    if (size !== 0xffffffff && at !== 0xffffffff && v.getUint16(i + 10, true) !== 0xffff) return { at, size };
    const end = from + i;
    const loc = end >= 20 ? await slice(b, end - 20, end) : null;
    if (loc?.getUint32(0, true) !== 0x07064b50) return { at, size };
    const at64 = u64(loc, 8);
    const rec = await slice(b, at64, at64 + 56);
    if (rec.byteLength < 56 || rec.getUint32(0, true) !== 0x06064b50) throw new ZipError('zip');
    return { size: u64(rec, 40), at: u64(rec, 48) };
  }
  throw new ZipError('zip');
}

/** 묶음에 든 파일들(폴더는 뺀다) */
export async function readZip(b: Blob): Promise<ZipItem[]> {
  const { at, size } = await directory(b);
  const v = await slice(b, at, at + size);
  if (v.byteLength < size) throw new ZipError('zip');
  const out: ZipItem[] = [];
  for (let i = 0; i + 46 <= size && v.getUint32(i, true) === 0x02014b50; ) {
    const [flags, method, crc] = [v.getUint16(i + 8, true), v.getUint16(i + 10, true), v.getUint32(i + 16, true)];
    let [packed, full, head] = [v.getUint32(i + 20, true), v.getUint32(i + 24, true), v.getUint32(i + 42, true)];
    const [n, extra, note] = [v.getUint16(i + 28, true), v.getUint16(i + 30, true), v.getUint16(i + 32, true)];
    const path = nameOf(new Uint8Array(v.buffer, i + 46, n), !!(flags & 0x800)).replace(/\\/g, '/');
    // ZIP64: 32비트에 들지 않는 값만 차례로 적혀 있다
    for (let k = i + 46 + n; k + 4 <= i + 46 + n + extra; k += 4 + v.getUint16(k + 2, true)) {
      if (v.getUint16(k, true) !== 1) continue;
      let q = k + 4;
      const next = (now: number): number => (now === 0xffffffff ? u64(v, (q += 8) - 8) : now);
      [full, packed, head] = [next(full), next(packed), next(head)];
      break;
    }
    i += 46 + n + extra + note;
    if (path.endsWith('/')) continue;
    out.push({ path, size: full, bytes: () => unpack(b, { flags, method, crc, packed, full, head }) });
  }
  return out;
}

async function unpack(b: Blob, z: { flags: number; method: number; crc: number; packed: number; full: number; head: number }): Promise<ArrayBuffer> {
  if (z.flags & 1) throw new ZipError('locked');
  if (z.method !== 0 && z.method !== 8) throw new ZipError('method');
  const local = await slice(b, z.head, z.head + 30);
  if (local.byteLength < 30 || local.getUint32(0, true) !== 0x04034b50) throw new ZipError('broken');
  const from = z.head + 30 + local.getUint16(26, true) + local.getUint16(28, true);
  const body = b.slice(from, from + z.packed);
  let data: ArrayBuffer;
  try {
    data = await (z.method ? new Response(body.stream().pipeThrough(new DecompressionStream('deflate-raw'))) : body).arrayBuffer();
  } catch {
    throw new ZipError('broken');
  }
  if (data.byteLength !== z.full || crc32(new Uint8Array(data)) !== z.crc) throw new ZipError('broken');
  return data;
}
