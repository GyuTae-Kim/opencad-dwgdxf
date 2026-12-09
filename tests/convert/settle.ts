/**
 * DWG 버전 변환 쪽 시험(쪽 page·차례 queue)이 함께 쓰는 기다림: 파일 읽기(Blob.arrayBuffer)·약속 고리·ZIP 만들기가 다 돌 때까지
 * 0 ms 매크로태스크를 스무 번 비운다. 시험마다 기다릴 조건이 달라(줄 수·상태 글·내려받기) 한 자리로 모은다 — sleeps458 가) 예산의 한 자리(합 0 ms)
 */
export const settle = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
};
