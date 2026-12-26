/**
 * 점 번호와 좌표표(POINTSET — 803차)의 좌표: 도면의 점을 적는 좌표로 옮기고 되돌린다. 적는 좌표는 늘 x = 동쪽(E), y = 북쪽(N)이고, N · E로 적을지는 글로 적을 때만 가른다.
 * 정한 것(AutoCAD에는 좌표를 ID로 하나씩 읽거나 데이터 추출로 뽑는 길만 있다):
 *  - 축척은 바꾸지 않는다: 두 점에 맞춰도 도면 단위의 크기로만 옮기고, 도면의 거리와 실제 거리의 차는 남겨서 말한다. 첫 점은 꼭 맞고 차는 둘째 점에 남는다
 *  - 반올림은 0에서 먼 쪽으로(1.0005 → 1.001). 표 · 파일 · 화면이 같은 글을 쓴다
 *  - 방위각은 북에서 시계 방향으로 잰 0° ~ 360°이고 초까지 적는다. 59.6″는 다음 분으로 올린다
 *  - 방위(804차): 북이나 남에서 동이나 서로 잰 90° 아래의 각. 꼭 동서남북이면 그 글자 하나다(AutoCAD의 측량 단위 AUNITS 4와 같다 — 도움말 UNITS). 도분초는 방위각과 같은 꼴로 적는다
 */
export interface Pt {
  x: number;
  y: number;
}
export interface Frame {
  /** 도면 단위 하나가 적는 단위로 얼마인지 */
  k: number;
  /** 도면의 기준점과 그 자리의 실제 좌표 */
  from: Pt;
  to: Pt;
  /** 도면을 반시계 방향으로 이만큼(라디안) 돌리면 실제의 방향이 된다 */
  turn: number;
  /** 도면의 높이 0이 실제로 얼마인지(적는 단위) */
  rise: number;
}

const spin = (a: number, p: Pt): Pt => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) });

/** 도면의 점 → 적는 좌표 */
export function told(f: Frame, p: Pt): Pt {
  const d = spin(f.turn, { x: (p.x - f.from.x) * f.k, y: (p.y - f.from.y) * f.k });
  return { x: f.to.x + d.x, y: f.to.y + d.y };
}
/** 적는 좌표 → 도면의 점 */
export function drawn(f: Frame, q: Pt): Pt {
  const d = spin(-f.turn, { x: (q.x - f.to.x) / f.k, y: (q.y - f.to.y) / f.k });
  return { x: f.from.x + d.x, y: f.from.y + d.y };
}

/** 도면의 두 점 a · b와 그 실제 좌표로 돌릴 각과, 두 거리의 차(실제 − 도면)를. 두 점이 한자리면 null */
export function fitTwo(k: number, a: Pt, b: Pt, A: Pt, B: Pt): { turn: number; gap: number; real: number } | null {
  const [d, D] = [Math.hypot(b.x - a.x, b.y - a.y) * k, Math.hypot(B.x - A.x, B.y - A.y)];
  if (!(d > 0) || !(D > 0)) return null;
  return { turn: Math.atan2(B.y - A.y, B.x - A.x) - Math.atan2(b.y - a.y, b.x - a.x), gap: D - d, real: D };
}

/** 자릿수까지 반올림한 정수. 이진수의 끝자리(1.0005 → 1.00049999…)와, 먼 좌표를 옮기고 돌리며 생기는 끝자리의 흔들림은 봐준다: 같은 점은 어느 길로 셈해도 같은 글이다 */
export function steps(v: number, digits: number): number {
  const n = Math.abs(v) * 10 ** digits;
  return (v < 0 ? -1 : 1) * Math.round(n + 1e-6) || 0;
}
/** 그 자릿수로 적은 수. 「-0.000」은 쓰지 않는다 */
export function fixed(v: number, digits: number): string {
  const n = steps(v, digits);
  const s = String(Math.abs(n)).padStart(digits + 1, '0');
  return `${n < 0 ? '-' : ''}${s.slice(0, s.length - digits)}${digits ? `.${s.slice(-digits)}` : ''}`;
}

const TURN = 1296000;
/** 방향의 방위각(북에서 시계 방향)을 초로 반올림한 정수 */
export const azimuth = (d: Pt): number => Math.round((((Math.atan2(d.x, d.y) * 648000) / Math.PI + TURN) % TURN)) % TURN;
/** 초를 도분초로 */
export function dms(sec: number): string {
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${Math.floor(sec / 3600)}\u00b0${two(Math.floor(sec / 60) % 60)}'${two(sec % 60)}"`;
}
/** 방위각의 초를 방위로: N 45°10'20" E */
export function quadrant(sec: number): string {
  const quarter = TURN / 4;
  if (sec % quarter === 0) return 'NESW'[sec / quarter]!;
  const south = sec > quarter && sec < 3 * quarter;
  const west = sec > 2 * quarter;
  return `${south ? 'S' : 'N'} ${dms(south ? Math.abs(sec - 2 * quarter) : west ? TURN - sec : sec)} ${west ? 'W' : 'E'}`;
}
/** 적은 방위각의 방향 */
export const heading = (sec: number): Pt => ({ x: Math.sin((sec * Math.PI) / 648000), y: Math.cos((sec * Math.PI) / 648000) });

/** 도 · 분 · 초나 도로 적은 각을 라디안으로. 읽지 못하면 null */
export function readAngle(s: string): number | null {
  const t = s.trim().replace(/[\u00b0도度]/g, 'd').replace(/[\u2032\u2019분分]/g, "'").replace(/[\u2033\u201d초秒]|''/g, '"').replace(/,/g, '.');
  const m = /^([+-]?)\s*(\d+(?:\.\d+)?)\s*(?:d\s*(?:(\d+(?:\.\d+)?)\s*'\s*(?:(\d+(?:\.\d+)?)\s*"?)?)?)?$/.exec(t);
  if (!m || Number(m[3] ?? 0) >= 60 || Number(m[4] ?? 0) >= 60) return null;
  return ((m[1] === '-' ? -1 : 1) * (Number(m[2]) + Number(m[3] ?? 0) / 60 + Number(m[4] ?? 0) / 3600) * Math.PI) / 180;
}
