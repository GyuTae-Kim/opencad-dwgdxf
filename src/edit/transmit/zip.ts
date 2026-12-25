/**
 * ZIP 쓰기(의존성 없음): 저장(STORE) 또는 DEFLATE(브라우저·Node의 CompressionStream('deflate-raw')), CRC-32,
 * UTF-8 파일 이름(일반 목적 플래그 비트 11 = 0x0800), DOS 날짜·시각. ZIP64는 없다(4GB·항목 65,535개까지).
 */

export interface ZipEntry {
  /** 패키지 안 경로('/'로 나눈다) */
  name: string;
  data: Uint8Array;
  modified?: Date;
}

export const MSG_ZIP_TOO_LARGE = '전송 패키지가 4GB를 넘어 만들 수 없습니다. 이 웹 버전은 ZIP64 없이 4GB까지 만듭니다.';

let table: Uint32Array | null = null;

function crcTable(): Uint32Array {
  if (table) return table;
  table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
}

/** CRC-32(ZIP·PNG와 같은 다항식). crc는 이어서 셀 때의 앞 값 */
export function crc32(data: Uint8Array, crc = 0): number {
  const t = crcTable();
  let c = (crc ^ 0xffffffff) >>> 0;
  for (let i = 0; i < data.length; i++) c = t[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** DEFLATE 원시 스트림(CompressionStream이 없으면 null) */
export async function deflateRaw(data: Uint8Array): Promise<Uint8Array | null> {
  const CS = (globalThis as { CompressionStream?: new (format: string) => TransformStream<Uint8Array, Uint8Array> }).CompressionStream;
  if (!CS) return null;
  try {
    const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CS('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return null;
  }
}

function dosTime(d: Date): { time: number; date: number } {
  const y = Math.min(2107, Math.max(1980, d.getFullYear()));
  return {
    time: ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | (Math.floor(d.getSeconds() / 2) & 31),
    date: (((y - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31),
  };
}

const enc = new TextEncoder();
/** ZIP64 없는 묶음의 크기와 자리의 한도 */
const LIMIT = 0xffffffff;

/** 패키지 안 경로 정리: 역슬래시 → '/', 앞의 '/'·'./' 없애기 */
export function zipName(name: string): string {
  return name
    .replace(/\\/g, '/')
    .split('/')
    .filter((s) => s && s !== '.')
    .join('/');
}

/** 항목 하나를 묶는다: 머리와 본문, 목차에 적을 줄. offset = 묶음 안에서 놓일 자리 */
async function packEntry(name: string, data: Uint8Array, offset: number, compress: boolean, modified = new Date()): Promise<{ local: Uint8Array; body: Uint8Array; cen: Uint8Array }> {
  const raw = enc.encode(zipName(name));
  if (data.length >= LIMIT) throw new Error(MSG_ZIP_TOO_LARGE);
  const crc = crc32(data);
  let method = 0;
  let body = data;
  if (compress && data.length > 0) {
    const d = await deflateRaw(data);
    if (d && d.length < data.length) {
      method = 8;
      body = d;
    }
  }
  const { time, date } = dosTime(modified);
  const local = new Uint8Array(30 + raw.length);
  const lv = new DataView(local.buffer);
  lv.setUint32(0, 0x04034b50, true);
  lv.setUint16(4, 20, true);
  lv.setUint16(6, 0x0800, true);
  lv.setUint16(8, method, true);
  lv.setUint16(10, time, true);
  lv.setUint16(12, date, true);
  lv.setUint32(14, crc, true);
  lv.setUint32(18, body.length, true);
  lv.setUint32(22, data.length, true);
  lv.setUint16(26, raw.length, true);
  lv.setUint16(28, 0, true);
  local.set(raw, 30);
  const cen = new Uint8Array(46 + raw.length);
  const cv = new DataView(cen.buffer);
  cv.setUint32(0, 0x02014b50, true);
  cv.setUint16(4, 20, true);
  cv.setUint16(6, 20, true);
  cv.setUint16(8, 0x0800, true);
  cv.setUint16(10, method, true);
  cv.setUint16(12, time, true);
  cv.setUint16(14, date, true);
  cv.setUint32(16, crc, true);
  cv.setUint32(20, body.length, true);
  cv.setUint32(24, data.length, true);
  cv.setUint16(28, raw.length, true);
  cv.setUint32(42, offset, true);
  cen.set(raw, 46);
  return { local, body, cen };
}

/** 묶음의 끝 */
function endRecord(count: number, cdSize: number, offset: number): Uint8Array {
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, count, true);
  ev.setUint16(10, count, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  return end;
}

const sizeOf = (l: readonly Uint8Array[]): number => l.reduce((n, c) => n + c.length, 0);

/**
 * ZIP 바이트를 만든다. compress가 거짓이면 모두 저장, 참이면 줄어들 때만 DEFLATE.
 * 4GB(32비트 크기·위치)나 항목 65,535개를 넘으면 MSG_ZIP_TOO_LARGE 오류.
 */
export async function buildZip(entries: readonly ZipEntry[], opt: { compress?: boolean } = {}): Promise<Uint8Array> {
  if (entries.length > 0xffff) throw new Error(MSG_ZIP_TOO_LARGE);
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const e of entries) {
    const { local, body, cen } = await packEntry(e.name, e.data, offset, opt.compress ?? true, e.modified);
    if (offset + local.length + body.length >= LIMIT) throw new Error(MSG_ZIP_TOO_LARGE);
    parts.push(local, body);
    central.push(cen);
    offset += local.length + body.length;
  }
  const cdSize = sizeOf(central);
  if (offset + cdSize + 22 >= LIMIT) throw new Error(MSG_ZIP_TOO_LARGE);
  const out = new Uint8Array(offset + cdSize + 22);
  let p = 0;
  for (const x of [...parts, ...central, endRecord(entries.length, cdSize, offset)]) {
    out.set(x, p);
    p += x.length;
  }
  return out;
}

/**
 * 파일 여럿을 ZIP으로(790차). 한 번에 하나만 기억에 올리고, 다 묶은 것은 Blob으로 넘겨 브라우저가 디스크로 내릴 수 있게 한다.
 * 묶음 하나가 most(ZIP64 없이 4GB)를 넘으면 다음 묶음으로 나눈다. 하나가 4GB를 넘는 파일만 MSG_ZIP_TOO_LARGE 오류다
 */
export async function zipBlobs(entries: readonly { name: string; blob: Blob }[], onEach?: (done: number) => void, most = LIMIT): Promise<Blob[]> {
  const out: Blob[] = [];
  let [parts, central, offset]: [Blob[], Uint8Array[], number] = [[], [], 0];
  const close = (): void => {
    if (!central.length) return;
    out.push(new Blob([...parts, ...central, endRecord(central.length, sizeOf(central), offset)] as BlobPart[], { type: 'application/zip' }));
    [parts, central, offset] = [[], [], 0];
  };
  for (const [i, e] of entries.entries()) {
    const room = e.blob.size + 2 * enc.encode(zipName(e.name)).length + 76;
    if (central.length >= 0xffff || offset + room + sizeOf(central) + 22 >= most) close();
    const { local, body, cen } = await packEntry(e.name, new Uint8Array(await e.blob.arrayBuffer()), offset, true);
    parts.push(new Blob([local, body] as BlobPart[]));
    central.push(cen);
    offset += local.length + body.length;
    onEach?.(i + 1);
  }
  close();
  return out;
}
