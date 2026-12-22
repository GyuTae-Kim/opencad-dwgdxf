/**
 * 저장할 때 빠지거나 바뀌는 것: 쓰기 경고(DWG·DXF 쓰기의 warn 코드)를 사용자에게 보일 목록으로 고른다.
 * 저장은 워커에서 파일을 다 만든 뒤 내려받기·파일 쓰기 전에 이 목록을 보여 확인을 받는다(save.ts).
 *
 * - 도형이 빠지거나(…_dropped) 다른 모양으로 바뀌는(…_as_…, 분해·근사) 것은 모두 보인다.
 * - 객체가 빠지는 것은 2D 도면에 보이지 않는 3D·문서화 스타일(재질·비주얼 스타일·단면/상세 뷰 스타일)을 빼고 보인다.
 *   DXF로 쓸 수 없는 객체가 섞인 연관 동작을 통째로 뺀 것(object.assoc_dropped — 객체는 남고 연관만 풀린다)도 여기에 든다.
 * - 객체는 남지만 그 판에 자리가 없어 빠지는 값(716차 — io/verloss.ts versionLosses)은 종류와 개수를 보인다. 2D 도면에 보이지 않는 3D·카메라·위치 변수와
 *   새 도면이 처음부터 가진 값(detail.quiet)은 묻지 않는다.
 * - 고아 객체·빠진 객체를 가리키던 사전 항목은 위 항목의 결과라 따로 보이지 않는다.
 */
import type { ReadWarning } from '../core/model';

export interface SaveLoss {
  /** 쓰기 경고 문구(이미 번역 사전에 있다) */
  message: string;
  count: number;
  /** 빠지는 종류(객체·변수 이름 — 옮기지 않는다) */
  types: string[];
  /** 빠지는 값의 종류와 개수(화면 글 — 번역 사전에 있다) */
  kinds?: { name: string; count: number }[];
  /** 바뀜(남지만 모양이 다름) */
  converted: boolean;
}

/** 2D 도면에 보이지 않아 따로 묻지 않는 객체 종류 */
const QUIET_OBJECTS = new Set(['MATERIAL', 'VISUALSTYLE', 'ACDBSECTIONVIEWSTYLE', 'ACDBDETAILVIEWSTYLE', 'SCALE', 'DICTIONARYVAR', 'XRECORD']);

/** 도형이 빠지는 경고 */
const ENTITY_DROPS = new Set([
  'dwg.write_entity_dropped',
  'dwg.write_object_failed',
  // 쓰다 실패해 뺀 도형(729차 — 전에는 저장 뒤 「참고:」로만 적었다), 놓을 수 없어 뺀 원호 정렬 문자(io/arctext.ts)
  'dwg.write_entity_failed',
  'arctext.dropped',
  'entity.invalid_dropped',
  'entity.acis_dropped',
  'entity.unknown_dropped',
  'entity.ole_dropped',
  'entity.shape_dropped',
  'entity.image_dropped',
  'entity.underlay_dropped',
  'entity.table_dropped',
  'entity.dimension_dropped',
  'table.cells_dropped',
  'r12.unsupported',
  'r12.layout_dropped',
]);

/** 남지만 바뀌는 경고 */
const CONVERSIONS = new Set([
  'entity.acis_as_wires',
  'entity.mleader_exploded',
  'entity.table_as_insert',
  'dwg.write_table_as_insert',
  'entity.dimension_as_insert',
  'entity.mesh_as_polyface',
  'entity.proxy_as_geometry',
  'r12.approximated',
  'r12.mtext_as_text',
  'r12.leader_as_polyline',
  'dwg.write_spline_fit_dropped',
  // R2018 전 버전에 단 배치 근거가 없는 여러 단 문자(문자는 남고 단 정보만 빠진다 — 90차)
  'mtext.columns_dropped',
  // 여러 단 문자의 틀을 이어지지 않은 폴리선으로(716차)
  'mtext.frame_as_polyline',
  // 그림을 지을 수 없어 빈 그림 블록으로 쓴 치수(734차 — 치수는 남고 화면에 간단히 그린 그림만 빠진다, io/dimblock.ts)
  'entity.dimension_unbuilt',
]);

/** 객체는 남고 값만 빠지는 경고(716차 — io/verloss.ts) */
const VALUE_DROPS = new Set(['version.values_dropped', 'version.dimvars_dropped', 'version.header_dropped']);

/** 2D 도면에 보이지 않아 따로 묻지 않는 도면 변수: 3D 카메라·조명·솔리드·숨은선·위치, 색인·직교 UCS 원점처럼 프로그램이 쓰는 값 */
const QUIET_VARS =
  /^\$(CAMERADISPLAY|CAMERAHEIGHT|LENSLENGTH|STEPSPERSEC|STEPSIZE|3DDWFPREC|PSOLWIDTH|PSOLHEIGHT|LOFT\w+|LATITUDE|LONGITUDE|NORTHDIRECTION|TIMEZONE|LIGHTGLYPHDISPLAY|TILEMODELIGHTSYNCH|SOLIDHIST|SHOWHIST|REALWORLDSCALE|INTERFERECOLOR|CSHADOW|SHADOWPLANELOCATION|DISPSILH|HIDETEXT|HALOGAP|OBSCOLOR|OBSLTYPE|INTERSECTIONDISPLAY|INTERSECTIONCOLOR|TREEDEPTH|INDEXCTL|PROXYGRAPHICS|XEDIT|EXTNAMES|OLESTARTUP|P?UCSORG\w+|P?UCSORTHO\w+|P?UCSBASE)$/;

/** 객체가 빠지는 경고(종류에 따라) */
const OBJECT_DROPS = new Set(['dwg.write_object_dropped', 'object.no_data', 'object.corrupt_dropped', 'object.assoc_dropped', 'version.objects_dropped']);

function typesOf(w: ReadWarning): string[] {
  const d = w.detail as { types?: Record<string, number>; items?: unknown[] } | undefined;
  if (d?.types && typeof d.types === 'object') return Object.keys(d.types);
  if (Array.isArray(d?.items)) return d.items.filter((x): x is string => typeof x === 'string');
  return [];
}

/** 쓰기 경고 → 사용자에게 확인받을 손실 목록(없으면 빈 목록) */
export function saveLosses(warnings: readonly ReadWarning[]): SaveLoss[] {
  const out: SaveLoss[] = [];
  for (const w of warnings) {
    const types = typesOf(w);
    if (ENTITY_DROPS.has(w.code) || CONVERSIONS.has(w.code)) {
      const d = w.detail as { types?: Record<string, number> } | undefined;
      // DWG 쓰기는 종류별 개수만 세고(count 1), DXF 쓰기는 경고마다 count를 센다
      const count = d?.types ? Math.max(Object.values(d.types).reduce((a, b) => a + (Number(b) || 0), 0), w.count ?? 1) : (w.count ?? 1);
      out.push({ message: w.message, count, types, converted: CONVERSIONS.has(w.code) });
    } else if (OBJECT_DROPS.has(w.code)) {
      const loud = types.filter((t) => !QUIET_OBJECTS.has(t.toUpperCase()));
      // 종류를 모르면(세부 없음) 보인다
      if (types.length && !loud.length) continue;
      const d = w.detail as { types?: Record<string, number> } | undefined;
      // 조용히 넘기는 종류(재질 등)는 개수에도 넣지 않는다. 종류별 개수를 모르면 보이는 종류 수만 센다
      const count = d?.types ? loud.reduce((a, t) => a + (Number(d.types![t]) || 0), 0) : loud.length < types.length ? loud.length : (w.count ?? 1);
      out.push({ message: w.message, count, types: loud, converted: false });
    } else if (VALUE_DROPS.has(w.code)) {
      const d = w.detail as { types?: Record<string, number>; quiet?: Record<string, number> } | undefined;
      const left = Object.entries(d?.types ?? {}).flatMap(([name, n]) => {
        const count = QUIET_VARS.test(name) ? 0 : (Number(n) || 0) - (Number(d?.quiet?.[name]) || 0);
        return count > 0 ? [{ name, count }] : [];
      });
      if (!left.length) continue;
      const count = left.reduce((a, x) => a + x.count, 0);
      // 변수는 이름만(옮기지 않는다), 값의 종류는 개수와 함께
      if (w.code === 'version.values_dropped') out.push({ message: w.message, count, types: [], kinds: left, converted: true });
      else out.push({ message: w.message, count, types: left.map((x) => x.name), converted: true });
    }
  }
  return out;
}

/** 손실 목록의 글(명령행). 한 줄에 하나. tr은 화면 언어로 옮기기(경고 글과 값의 종류 — 객체·변수 이름은 그대로) */
export function saveLossLines(losses: readonly SaveLoss[], tr: (s: string) => string = (s) => s): string[] {
  return losses.map((l) => {
    const names = l.kinds ? l.kinds.map((k) => `${tr(k.name)} ${k.count}`) : l.types;
    return `${tr(l.message)} (${l.count})${names.length ? `: ${names.join(', ')}` : ''}`;
  });
}

/** 2D 도면 그림에 쓰지 않는 객체의 이름(746차 — 저장 뒤 「참고:」 줄. 이름이 없는 문서화 뷰 스타일은 종류 그대로) */
const UNSEEN_OBJECTS: Record<string, string> = { VISUALSTYLE: '비주얼 스타일', MATERIAL: '재료', ACDBSECTIONVIEWSTYLE: '', ACDBDETAILVIEWSTYLE: '' };

/**
 * 묻지 않고 뺀 객체가 모두 2D 도면 그림에 쓰지 않는 것이면 무엇이 몇 개인지와 그림이 그대로임을 적는 글(746차), 아니면 null.
 * 전에는 예제 도면을 손대지 않고 DWG로 저장해도 「쓸 수 없는 객체 28개를 뺐습니다」만 나와 도형이 빠진 것처럼 읽혔다(비주얼 스타일 25·재료 3)
 */
export function unseenDropNote(w: ReadWarning, tr: (s: string) => string = (s) => s): string | null {
  const d = (w.detail as { types?: Record<string, number> } | undefined)?.types;
  const list = Object.entries(d ?? {});
  if (!OBJECT_DROPS.has(w.code) || !list.length || !list.every(([t]) => t in UNSEEN_OBJECTS)) return null;
  const names = list.map(([t, n]) => `${UNSEEN_OBJECTS[t] ? tr(UNSEEN_OBJECTS[t]) : t} ${n}`).join(', ');
  return tr(`2D 도면 그림에 쓰지 않는 객체 ${list.reduce((a, [, n]) => a + n, 0)}개는 저장하지 못했습니다(${names}). 도면 그림은 그대로입니다.`);
}

/** 손실 한 줄의 조각(확인창·버전 변환 쪽 공용): 「바뀜: 」 + 경고 글 + 개수 + 종류. 종류와 개수는 끝까지 보인다 */
export function saveLossParts(l: SaveLoss): { text: string; keep?: boolean }[] {
  return [
    { text: l.converted ? '바뀜: ' : '빠짐: ' },
    { text: l.message },
    { text: ` (${l.count})${l.types.length ? ` ${l.types.join(', ')}` : ''}`, keep: true },
    ...(l.kinds ?? []).flatMap((k, i) => [{ text: i ? ', ' : ' ', keep: true }, { text: k.name }, { text: ` ${k.count}`, keep: true }]),
  ];
}
