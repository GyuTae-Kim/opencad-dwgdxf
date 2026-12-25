/** 읽은 파일과 같은 형식으로 다시 쓸 때의 형식과 버전: 저장(app/save.ts)과 여러 도면을 한꺼번에 바꾸는 워커가 함께 쓴다 */

/** 쓸 수 있는 버전(새 것부터). DWG R2007(AC1021)은 쓰지 않는다 */
const WRITABLE = { dwg: ['AC1032', 'AC1027', 'AC1024', 'AC1018', 'AC1015'], dxf: ['AC1032', 'AC1027', 'AC1024', 'AC1021', 'AC1018', 'AC1015', 'AC1009'] };

export function sameFormatAs(d: { format: string; version: string; binary?: boolean }): { format: 'dwg' | 'dxf'; version: string; binary: boolean } | null {
  if (d.format !== 'dwg' && d.format !== 'dxf') return null;
  const dwg = d.format === 'dwg';
  // R2007은 쓸 수 없어 R2004로, R12·R13·R14는 R2000으로
  const v = !dwg ? d.version : d.version === 'AC1021' ? 'AC1018' : d.version === 'AC1009' || d.version === 'AC1012' || d.version === 'AC1014' ? 'AC1015' : d.version;
  return { format: d.format, version: WRITABLE[d.format].includes(v) ? v : 'AC1032', binary: !dwg && !!d.binary };
}
