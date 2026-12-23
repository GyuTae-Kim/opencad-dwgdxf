/** 시험에 쓰는 작은 PDF를 손으로 짓는다(761차 시험에서 옮김) */
export interface Pdf {
  media?: string;
  /** 쪽 사전에 더할 것(/Rotate 90 등) */
  page?: string;
  resources?: string;
  /** 5번부터의 객체(흐름은 [사전, 내용]) */
  objects?: (string | [string, string])[];
  /** 카탈로그에 더할 것(/OCProperties …) */
  catalog?: string;
}

/** 압축하지 않은 PDF: 1 카탈로그 · 2 쪽 목록 · 3 쪽 · 4 내용 · 5부터 넘겨받은 객체 */
export function pdfFile(content: string, o: Pdf = {}): Uint8Array {
  const bodies: string[] = [
    `<< /Type /Catalog /Pages 2 0 R ${o.catalog ?? ''} >>`,
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox ${o.media ?? '[0 0 400 300]'} ${o.page ?? ''} /Contents 4 0 R /Resources << ${o.resources ?? ''} >> >>`,
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    ...(o.objects ?? []).map((b) => (typeof b === 'string' ? b : `<< ${b[0]} /Length ${b[1].length} >>\nstream\n${b[1]}\nendstream`)),
  ];
  let out = '%PDF-1.7\n';
  const at: number[] = [];
  bodies.forEach((b, i) => {
    at.push(out.length);
    out += `${i + 1} 0 obj\n${b}\nendobj\n`;
  });
  const x = out.length;
  out += `xref\n0 ${bodies.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${bodies.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(out, 'latin1'));
}

/** 원을 베지어 넷으로(kappa) */
export const pdfCircle = (cx: number, cy: number, rx: number, ry = rx, k = 0.5522847498) =>
  `${cx + rx} ${cy} m ${cx + rx} ${cy + k * ry} ${cx + k * rx} ${cy + ry} ${cx} ${cy + ry} c ${cx - k * rx} ${cy + ry} ${cx - rx} ${cy + k * ry} ${cx - rx} ${cy} c ${cx - rx} ${cy - k * ry} ${cx - k * rx} ${cy - ry} ${cx} ${cy - ry} c ${cx + k * rx} ${cy - ry} ${cx + rx} ${cy - k * ry} ${cx + rx} ${cy} c h`;
