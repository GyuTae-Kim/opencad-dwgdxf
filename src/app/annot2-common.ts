/**
 * 주석 편집 명령(annot2*) 공통 도우미: 치수 미리보기, 각도 입력, 바뀐 객체 적용.
 */
import type { DimensionEntity, Entity } from '../core/model';
import { parseBearing, parseUnitAngle } from '../core/units';
import { generateDimensionGeometry, placeIn } from '../edit/dim';
import type { App, CommandContext } from './app';
import { commitResults } from './modify';
import { typedDirection, ucsAngle } from './ucs';
import type { OverlayGeom, Pt } from './view';

const RAD = Math.PI / 180;

/** 치수 그림 미리보기 */
export function dimGhost(app: App, make: (p: Pt) => DimensionEntity | DimensionEntity[] | null): (p: Pt) => OverlayGeom[] {
  return (p) => {
    const pk = app.picker();
    if (!pk) return [];
    try {
      const d = make(p);
      if (!d) return [];
      const list = Array.isArray(d) ? d : [d];
      const ents: Entity[] = [];
      const st = app.active!;
      for (const x of list) {
        // 자리가 없는 새 치수는 지금 공간에 놓인 것처럼(모형 공간 치수의 음수 DIMLFAC는 1 — edit/dim/vars.ts)
        let y = x;
        if (!x.owner && x.paperSpace === undefined) {
          y = { ...x };
          placeIn(st.doc, st.space, y);
        }
        ents.push(...generateDimensionGeometry(st.doc, y).entities);
      }
      return [pk.geometryOf(ents)];
    } catch {
      return [];
    }
  };
}

/**
 * 각도 입력(도). 숫자 또는 두 점. Enter면 def(없으면 null). direction이면 친 수를 방향으로 — 지금 UCS와 ANGBASE·ANGDIR에서 재고 WCS로 돌려준다(754차)
 */
export async function askAngle(ctx: CommandContext, prompt: string, def: number | null = null, base: Pt | null = null, direction = false): Promise<number | null> {
  const st = direction ? ctx.app.active : null;
  for (;;) {
    const r = await ctx.getPoint(prompt, { preferNumber: true, base });
    if ('enter' in r) return def;
    if ('text' in r) {
      const n = Number(r.text);
      if (Number.isFinite(n)) return direction ? typedDirection(st, n * RAD) : n * RAD;
      // 측량 방위(N45d0'0"E·정방위 글자 — 223차): 수와 같은 동쪽 0·반시계 각(AutoLISP angtof 4)
      // 단위 글자 꼴(45d30'·50g·0.7854r — 224차)도
      const b = parseBearing(r.text);
      if (b !== null) return direction ? ucsAngle(st) + b : b;
      const u = parseUnitAngle(r.text);
      if (u !== null) return direction ? typedDirection(st, u) : u;
      ctx.print('각도를 입력하십시오.', 'err');
      continue;
    }
    if ('point' in r) {
      const from = base ?? r.point;
      if (base) return Math.atan2(r.point.y - from.y, r.point.x - from.x);
      const r2 = await ctx.getPoint('두 번째 점 지정:', { base: r.point });
      if ('point' in r2) return Math.atan2(r2.point.y - r.point.y, r2.point.x - r.point.x);
      return def;
    }
    return def;
  }
}

/** 바뀐 치수(지시선 등)를 한 번에 적용한다(치수 블록은 다시 만든다) */
export function commitChanged(app: App, ctx: CommandContext, list: Entity[], label: string): number {
  if (!list.length) return 0;
  commitResults(app, ctx, [{ replace: list }], label, { quiet: true });
  return list.length;
}
