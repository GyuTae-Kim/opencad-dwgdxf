/** 줄바꿈과 그 둘레의 빈칸을 빈칸 하나로(807차). 이어진 빈칸을 한 번에 집어, 빈칸이 길어도 길이만큼만 센다 */
export const oneLine = (s: string): string => s.replace(/\s+/g, (m) => (/[\r\n]/.test(m) ? ' ' : m));
