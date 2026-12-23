/** 도면에 적힌 참조 파일 경로(외부 참조 · 이미지 · 밑그림)를 푸는 셈. 파일을 열지 않고 글만 본다 */

/** 드라이브 · 네트워크 · 맨 위 폴더에서 시작하거나 주소인 경로 */
export function isAbsolutePath(p: string): boolean {
  return /^[A-Za-z]:/.test(p) || /^[\\/]/.test(p) || /^[a-z][\w+.-]*:\/\//i.test(p);
}

/**
 * 참조 도면에 적힌 경로 p를 그 도면을 부르는 도면에서 본 경로로. via = 부르는 도면에 적힌 참조 도면의 경로.
 * 상대 경로는 적힌 도면의 폴더에서 푸는 것이라, 그 객체를 부르는 도면으로 옮기면 참조 도면의 폴더를 앞에 이어야 같은 파일이다(766차).
 * 절대 경로와, 폴더 없이 적힌 참조의 것은 그대로다
 */
export function pathThrough(via: string, p: string): string {
  const dir = /^.*[\\/]/s.exec(via)?.[0];
  if (!dir || !p || isAbsolutePath(p)) return p;
  // 드라이브 · 네트워크 공유 · 주소의 서버 · 맨 위 폴더: `..`이 이 위로 나가지 않는다
  const head = /^(?:[A-Za-z]:[\\/]?|[\\/]{2}[^\\/]+[\\/][^\\/]+[\\/]|[a-z][\w+.-]*:\/\/[^\\/]+\/|[\\/])/i.exec(dir)?.[0] ?? '';
  const out: string[] = [];
  const parts = `${dir.slice(head.length)}/${p}`.split(/[\\/]+/).filter((s) => s && s !== '.');
  for (const s of parts) {
    if (s !== '..') out.push(s);
    else if (out.length && out[out.length - 1] !== '..') out.pop();
    else if (!head) out.push(s);
  }
  const sep = dir.includes('\\') ? '\\' : '/';
  const here = !head && /^\.[\\/]/.test(dir) && out[0] !== '..' ? `.${sep}` : '';
  return head + here + out.join(sep);
}
