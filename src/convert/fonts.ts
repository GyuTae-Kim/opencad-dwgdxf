/**
 * 도구 쪽(DWG PDF 변환 pdf-make.ts·DWG 버전 변환 queue.ts)이 함께 쓰는 보관 SHX 글꼴 넣기: 편집기에서 불러 이 브라우저에 보관한 SHX 글꼴(app/fontstore.ts)을
 * 처음 파일 앞에 한 번 엔진 워커의 문자 엔진에 넣는다. 엔진이 워커를 끄면(cancel이 참 — 674차) 새 워커에는 없으니 잊고 다음 파일 앞에 다시 넣는다.
 * 못 읽으면(저장소를 쓸 수 없음) 넣지 않는다 — 대체 글꼴 그대로.
 * 732차: 전에는 PDF 변환만 넣어, 버전 변환은 이름만 있는 쉐이프(DXF에서 읽음)를 DWG로 바꿀 때 편집기에서 SHX를 불러 두었어도 번호를 찾지 못해 늘 뺐다
 * (731차 io/dwg/writer/context.ts shapeByName — 쓰기는 워커 문자 엔진의 SHX에서 찾는다). 편집기 저장과 같은 SHX로 쓴다.
 */
import { loadFonts } from '../app/fontstore';

/** 엔진 중 글꼴 넣기(app/engine.ts EngineClient.shx) */
export interface ShxEngine {
  shx?(files: { name: string; data: Uint8Array }[]): void;
}

export class StoredShx {
  private sent?: Promise<void>;

  constructor(private readonly engine: ShxEngine) {}

  /** 보관한 글꼴을 아직 넣지 않았으면 넣는다(읽는 동안 다시 불러도 한 번) */
  ready(): Promise<void> {
    if (!this.engine.shx) return Promise.resolve();
    return (this.sent ??= loadFonts().then(
      (files) => {
        if (files.length) this.engine.shx?.(files);
      },
      () => undefined,
    ));
  }

  /** 엔진이 워커를 껐다 — 다음 파일 앞에 새 워커에 다시 넣는다 */
  lost(): void {
    this.sent = undefined;
  }
}
