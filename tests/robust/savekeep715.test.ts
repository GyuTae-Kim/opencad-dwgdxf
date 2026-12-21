/**
 * 715차 ① 「파일로 쓰고 다시 읽어도 같은 도면」: 모델 칸마다 기본이 아닌 값을 넣은 합성 도면(savekeep.ts)을 DWG 다섯 판·DXF 여섯 판으로 쓰고 다시 읽어
 * 머리말 변수·표 레코드·블록·배치·객체·도형의 칸을 하나하나 견준다. 그 판에 자리가 없거나 이미 아는 남은 일은 KNOWN 표에 까닭과 함께 두고, 쓰이지 않는 줄도 실패로 본다.
 * 719차: 표·테이블 스타일·필드·동적 블록은 모델 칸 대신 앱이 읽어 보이는 값(표 정의·스타일, 필드 템플릿, 동적 특성 행)을 같은 판들로 견준다(맨 아래).
 * 주석 축척 레코드(tests/annoscale/roundtrip.test.ts)·OLE·ACIS(tests/dwg/saveloss.test.ts·acis-save.test.ts)는 제 시험이 본다.
 */
import { describe, expect, it } from 'vitest';
import { DIM_VAR_DEFAULTS } from '../../src/core/dimvars';
import type { CadColor, CadDocument, CadObject, DictionaryObject, DimensionEntity, EllipseEntity, Entity, HatchEntity, InsertEntity, MTextEntity, ReadWarning, TableEntity, ViewportEntity, XRecordObject } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { ACI_RGB, nearestAci } from '../../src/core/color';
import { decodeCadEscapes } from '../../src/core/codepage';
import { packBulge } from '../../src/core/lwpoly';
import { createNewDocument } from '../../src/core/newdoc';
import { saveLossLines, saveLosses } from '../../src/app/saveloss';
import { setViewportAnnoScale } from '../../src/app/annoscale-core';
import { DocState, warningText } from '../../src/app/docstate';
import { drawingPropsOps } from '../../src/app/dwgprops';
import { type AnnoScale, dictVarOps, readDictVar, scaleList, scaleListOps } from '../../src/edit/annoscale';
import { storeOps } from '../../src/edit/constraint/store';
import { emptyStore } from '../../src/edit/constraint/types';
import { dynSetOps } from '../../src/edit/dynblock';
import { imageAttachOps } from '../../src/edit/blkcmds/attach';
import { LayerFilterWriter } from '../../src/edit/layerfilter/store';
import { importLayerStatesOps } from '../../src/edit/layerstate/import';
import { captureLayerState, listLayerStates } from '../../src/edit/layerstate/store';
import { readStandardsLink, standardsLinkOps } from '../../src/edit/layertools/standards';
import { type EditOp, EditSession, applyOps } from '../../src/edit/session';
import { drawingProps, emptyDrawingProps, tagsFromProps } from '../../src/io/dwgprops';
import { HEADER_DROPPED, OBJECTS_DROPPED, VALUES_DROPPED, versionLosses } from '../../src/io/verloss';
import { TABLE_APP, tableFromEntity } from '../../src/edit/table/entity';
import { readCadFile } from '../../src/io';
import { writeDwg } from '../../src/io/dwg';
import { WCtx } from '../../src/io/dwg/writer/context';
import { fingerprint } from '../../src/io/dwg/rawbody';
import { HEADER_VARS, R12_HEADER_VARS } from '../../src/io/dxf/headervars';
import { writeDxf } from '../../src/io/dxf/writer';
import { dxfRawFor } from '../../src/io/dxf/rawkeep';
import { SceneBuilder, buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { ShxLibrary } from '../../src/text/shx';
import { arcTextDefaults } from '../../src/text/arctext';
import { type Cell, type Fmt, PROXY_GFX, autocadOldDxf, compareDocuments, diffValue, dynamicDocument, escapedStrings, fullDocument, outsideNamesDocument, readDynamic, readOutsideNames, readTableField, tableFieldDocument } from './savekeep';
import { viewport as viewportEntity } from '../layertools/helpers';

const FORMATS: Fmt[] = [
  ...[1032, 1027, 1024, 1018, 1015].map((ver) => ({ ext: 'dwg' as const, ver })),
  ...[1032, 1027, 1021, 1018, 1015, 1009].map((ver) => ({ ext: 'dxf' as const, ver })),
];
const dwg = (f: Fmt): boolean => f.ext === 'dwg';
const dxf = (f: Fmt): boolean => f.ext === 'dxf';
const r12 = (f: Fmt): boolean => f.ver === 1009;
const below = (v: number) => (f: Fmt): boolean => f.ver < v;
const all = (): boolean => true;

/** 그 판에 있는 머리말 변수인지 */
const headerIn = (name: string, f: Fmt): boolean => (r12(f) ? R12_HEADER_VARS.some(([n]) => n === name) : (HEADER_VARS.find(([n]) => n === name)?.[3] ?? 0) <= f.ver);

/** 저장 경고 [코드, 종류(세부 types의 열쇠 — 없으면 코드만)] */
type Told = [code: string, type?: string];
interface Known {
  at: RegExp | ((c: Cell, f: Fmt) => boolean);
  in: (f: Fmt) => boolean;
  why: string;
  /** 값을 잃거나 바꾸는 줄: 그것을 알리는 저장 경고(716차 — 없으면 다시 열어도 뜻이 같거나 쓰기·읽기가 정하는 칸이다) */
  told?: Told | ((c: Cell, f: Fmt) => Told | undefined);
}
const VALUES = 'version.values_dropped';
const DIMVARS = 'version.dimvars_dropped';
const OBJECTS = 'version.objects_dropped';
/** 치수 스타일 변수 이름(경로 끝) */
const dimVar = (c: Cell): Told => [DIMVARS, c.path.split('.').pop()!];
const dimDefault = (c: Cell): string => JSON.stringify(DIM_VAR_DEFAULTS[c.path.split('.').pop()!]);
/** 쓰기가 정하는 머리말 변수(도면에 정한 값이 아니다): 코드 페이지·저장한 사람·시각 */
const WRITER_HEADER = /\.\$(DWGCODEPAGE|LASTSAVEDBY|TD\w+)$/;
/** 현재 치수 스타일의 값 — 머리말의 현재 치수 변수가 이것과 같으면 스타일이 남긴다(스타일에서 빠지면 치수 스타일 변수로 알린다) */
const STYLE_VARS = new Map(Object.entries(fullDocument().doc.dimStyles.get('내치수')!.vars).map(([k, v]) => [k, JSON.stringify(v)]));
const KNOWN: Known[] = [
  // 읽을 때 정하는 칸(잃은 값이 아니다)
  { at: /^머리말\.\$(ACADVER|HANDSEED)$/, in: all, why: '쓰는 판·다음 핸들 — 쓰기가 정한다' },
  { at: /^머리말\.\$DWGCODEPAGE$/, in: (f) => below(1021)(f), why: 'R2004 이하 DWG는 한글을 담을 코드 페이지로 바꿔 쓰고(dwg.write_codepage), R12 DXF에는 이 변수가 없다' },
  { at: /\.owner$/, in: (f) => dwg(f) || r12(f), why: '소유자 칸: DWG 리더는 블록 목록으로 갈음하고 R12에는 없다' },
  { at: /\.paperSpace$/, in: all, why: '종이 공간 표시는 읽을 때 붙는다' },
  { at: /^layers\..*\.plotStyle$|^blockRecords\..*\.layout$/, in: all, why: '플롯 스타일 Normal·배치 없음(0) 핸들을 쓰기가 채운다' },
  { at: (c) => c.want === '없음' && /\.(reactors|imageDefReactor|xdata|props|color|entries\.(ACAD_MATERIAL|ACAD_COLOR|ACAD_VISUALSTYLE|DWGPROPS))$/.test(c.path), in: all, why: '없던 칸이 생김: 그룹·이미지 반응자, 모델 칸을 담는 확장 자료, 다중 지시선의 나머지 본문 값, 판이 요구하는 사전' },
  { at: /^layers\.벽\.xdata\.length$|^객체 이미지 정의\.reactors\.length$/, in: (f) => !r12(f), why: '투명도·설명을 담는 확장 자료와 IMAGEDEF_REACTOR가 더해진다' },
  { at: /^지시선\.normal$/, in: dwg, why: '지시선 법선 (0, 0, 1)은 기본값이라 DWG 리더가 두지 않는다' },
  { at: /\.mtext\.owner$/, in: (f) => dxf(f) && f.ver >= 1032, why: 'DXF 2018 리더는 여러 줄 속성의 끼운 MTEXT에 속성의 공통 칸(소유자)을 그대로 준다 — 끼운 객체에는 제 소유자 칸이 없다' },
  { at: /^객체 XRECORD\.data/, in: (f) => !r12(f), why: 'DWG는 점 하나(10·20·30)가 한 칸, DXF는 수를 글로 둔다(값은 같다)' },
  // 자료 형식이 다른 칸
  { at: /^스플라인\((유리\)\.fitTolerance|맞춤점\)\.(knots|controlVerts|knotTolerance|controlTolerance))/, in: all, why: 'DWG에는 맞춤점·조정점 자료 중 하나만 남고(splineflags.ts) 맞춤점이 없으면 맞춤 공차를 적지 않는다' },
  { at: /^쉐이프\.name$/, in: dwg, why: 'DWG는 쉐이프 번호만 적는다' },
  { at: /^쉐이프\.(shapeNumber|styleHandle)$/, in: dxf, why: 'DXF는 쉐이프 이름만 적는다' },
  { at: /^MPOLYGON$/, in: dwg, why: 'DWG에는 HATCH로 쓴다', told: ['dwg.write_mpolygon'] },
  { at: /^머리말\.\$TDU(CREATE|UPDATE)$/, in: dwg, why: 'UTC 시각 변수는 DWG 머리말에 자리가 없다(현지 시각 TDCREATE·TDUPDATE가 남는다)' },
  // 판에 자리가 없는 것
  { at: (c, f) => c.path.startsWith('머리말.') && !headerIn(c.path.slice(4), f), in: below(1024), why: '그 판의 머리말에 없는 변수(headervars.ts)', told: (c) => (WRITER_HEADER.test(c.path) || c.want === STYLE_VARS.get(c.path.slice(5)) ? undefined : ['version.header_dropped', c.path.slice(4)]) },
  { at: /\.transparency$/, in: below(1018), why: '투명도는 R2004부터', told: [VALUES, '투명도'] },
  { at: /\.color\.(rgb|name|aci)$/, in: below(1018), why: '트루컬러·색상표는 R2004부터(DWG R2000 도형은 RTTcAl로 남긴다 — 표 레코드는 자리가 없다)', told: [VALUES, '트루컬러'] },
  { at: /xdata(\[0\]\.items)?\.length$/, in: (f) => dwg(f) && f.ver === 1015, why: 'R2000 DWG는 트루컬러를 ACAD 확장 자료 RTTcAl로 더한다' },
  { at: /\.gradient$/, in: below(1018), why: '그라데이션은 R2004부터', told: [VALUES, '그라데이션(단색으로)'] },
  { at: /shadePlot(Mode|Resolution|Dpi)$/, in: below(1018), why: '음영 플롯은 R2004부터', told: [VALUES, '음영 플롯'] },
  { at: /\.lockPosition$/, in: below(1021), why: '속성 위치 잠금은 R2007부터', told: [VALUES, '속성 자리 잠금'] },
  { at: /\.flipArrow[12]$/, in: below(1021), why: '화살표 반전은 R2007부터', told: [VALUES, '치수 화살표 뒤집기'] },
  { at: /^여러 줄 문자\(단\)\.rectHeight$/, in: below(1021), why: '정한 높이 칸은 R2007부터 — 단 묶음의 ACAD_MTEXT_DEFINED_HEIGHT 확장 자료로 남는다(mtextcols.ts)' },
  { at: /^이미지\.clipInverted$/, in: below(1024), why: '뒤집은 자르기는 R2010부터', told: [VALUES, '뒤집은 자르기(보통 자르기로)'] },
  // 726차: 나선·호 길이/꺾기 반지름 치수·메시·밑그림도 DWG가 DXF처럼(그대로 쓰면 프록시 그림이 없어 옛 프로그램에서 보이지 않는다 — 725차 결정)
  { at: /^나선\.helix$/, in: below(1021), why: 'HELIX는 R2007부터 — 스플라인으로 남는다(DXF·DWG)', told: [VALUES, '나선(스플라인으로)'] },
  { at: /^치수\((호 길이|꺾기 반지름)\)$/, in: below(1018), why: '호 길이·꺾기 반지름 치수는 R2004부터 — 그림 블록 참조로(DXF·DWG)', told: ['entity.dimension_as_insert'] },
  // 725차: DWG도 DXF처럼 — 이 앱은 프록시 그림을 쓰지 않아 그 판에 없는 다중 지시선·표를 그대로 쓰면 옛 프로그램에서 보이지 않는다
  { at: /^객체 TABLESTYLE|^객체 DICTIONARY:2A\./, in: below(1018), why: '표 스타일은 R2004부터(Standard 표 스타일은 새 도면에도 있다 — 잃는 것이 없다)' },
  { at: /^다중 지시선\(|^객체 (MLEADERSTYLE|내지시선|DICTIONARY:28\.)/, in: below(1021), why: '다중 지시선은 R2007부터 — 선과 문자·블록 참조로 나눈다(DXF·DWG)', told: (c) => (/내지시선/.test(c.path) ? [OBJECTS, 'MLEADERSTYLE'] : ['entity.mleader_exploded']) },
  { at: /^(메시|PDF 언더레이)$|^객체 (PDF 정의|ACAD_PDFDEFINITIONS\.)/, in: below(1024), why: 'MESH(폴리페이스로)·PDF 언더레이는 R2010부터(DXF·DWG)', told: (c) => (/^객체/.test(c.path) ? [OBJECTS, 'PDFDEFINITION'] : c.path === '메시' ? ['entity.mesh_as_polyface'] : ['entity.underlay_dropped', 'PDFUNDERLAY']) },
  { at: /^여러 줄 문자\(단\)\.columns$/, in: below(1032), why: '단 칸은 R2018부터 — 그 전 판은 단 객체·확장 자료로(mtextcols.ts, 글꼴로 줄을 재야 나눈다)' },
  // 이미 아는 남은 일(ROADMAP)
  { at: /^MPOLYGON\.fillColor$/, in: dxf, why: 'ROADMAP 155차: 63의 차례를 가를 AutoCAD 실물이 없다', told: [VALUES, 'MPOLYGON 채움 색'] },
  { at: /^dimStyles\..*\.DIMTFILLCLR$/, in: (f) => dxf(f) || f.ver < 1021, why: 'ROADMAP 153·154차: DIMSTYLE의 둘째 70은 참조서에 없고, 옛 DWG의 확장 자료는 앱 이름을 확인하지 못했다(core/dimvars.ts)', told: dimVar },
  { at: /^객체 벽선\.elements\[1\]\.color\.(rgb|aci)$/, in: (f) => dxf(f) || f.ver < 1018, why: 'ROADMAP 153·154차: MLINESTYLE의 420은 참조서에 없다', told: [VALUES, '트루컬러'] },
  { at: /^dimStyles\..*\.DIM(ALT)?MZF$/, in: (f) => dxf(f) || f.ver < 1021, why: '미터 아래 단위 배율(DIMMZF·DIMALTMZF)은 DXF 참조서 DIMSTYLE 표에 없고 DWG는 R2010부터(100은 기본값)' },
  { at: (c) => /^dimStyles\..*\.DIM(FXL|JOGANG)$/.test(c.path) && /^(1|0\.7853981633974483)$/.test(c.want), in: below(1021), why: '기본값(1·π/4)이면 확장 자료를 두지 않는다(AutoCAD도 — recxdata.ts)' },
  { at: /^dimStyles\..*\.DIM(FXL|FXLON|JOGANG|TFILL|ARCSYM|LTYPE|LTEX[12])$/, in: r12, why: 'R2007 치수 변수 — R12는 확장 자료로도 남기지 않는다', told: dimVar },
  { at: /^dimStyles\..*\.DIMTXTDIRECTION$/, in: below(1024), why: '치수 문자 방향(DIMTXTDIRECTION)은 R2010부터', told: dimVar },
  {
    at: /^치수\(정렬\)\.(overrides\.(70|294)|xdata\[0\]\.items(\.length|\[\d+\]\.(code|value)))$/,
    in: below(1024),
    why: '718차: 재지정의 문자 채우기 색(70)은 R2007부터·문자 방향(294)은 R2010부터 — 그 판의 DSTYLE에서 뺀다(뒤 칸이 당겨진다 — R2000 DWG는 RTTcAl이 뒤에 온다). R2000·R2004의 R2007 변수 일곱은 치수의 ACAD_DSTYLE_… 묶음으로 남는다(recxdata.ts oldDimOverrides)',
    told: [VALUES, '치수 재지정 변수'],
  },
  { at: /^blockRecords\.\*.*\.scalable$/, in: below(1021), why: '배치·치수 그림 블록(이름 *)의 같은 축척 칸 — 사용자가 삽입하는 블록이 아니다' },
  { at: /^blockRecords\..*\.(explodable|scalable)$/, in: below(1021), why: '블록 분해·같은 축척 칸은 R2007부터(단위는 DesignCenter 확장 자료로 남는다 — recxdata.ts)', told: (c) => [VALUES, /explodable$/.test(c.path) ? '블록 분해 금지' : '블록 같은 축척'] },
  // R12
  { at: /^(배치|객체 |블록 .*\.(recordHandle|endHandle)$|linetypes\.BY(LAYER|BLOCK)\.handle$)/, in: r12, why: 'R12에는 배치·객체 구역과 ByLayer·ByBlock 선종류 레코드가 없다(새 도면에도 있는 사전·기본 축척·Standard 스타일은 세지 않는다)', told: (c) => (/^배치\[\d\]\.(plot|limits|insertionBase|elevation|ucs)/.test(c.path) ? [VALUES, '배치의 페이지 설정'] : c.path === '객체 축척 1:75' ? [VALUES, '축척 리스트'] : /^객체 (벽선|내지시선|이미지 정의|PDF 정의|XRECORD|그룹|페이지 설정)$/.test(c.path) ? [OBJECTS, c.want] : undefined) },
  { at: /^blockRecords\./, in: r12, why: 'R12에는 블록 레코드가 없다(단위·분해 금지를 함께 잃는다)', told: (c) => (c.path === 'blockRecords.문' ? [VALUES, '블록 단위'] : undefined) },
  { at: /^블록 .*\.description$/, in: r12, why: '블록 설명은 R13부터', told: [VALUES, '블록 설명'] },
  { at: /\.lineweight$/, in: r12, why: '선가중치는 R2000부터', told: [VALUES, '선가중치'] },
  { at: /\.ltscale$/, in: r12, why: '객체 선종류 축척은 R13부터', told: [VALUES, '객체 선종류 축척'] },
  { at: /\.invisible$/, in: r12, why: '객체 숨김은 R13부터', told: [VALUES, '숨긴 객체(보이게 됨)'] },
  { at: /\.reactors$/, in: r12, why: '반응자는 R13부터(연관이 풀린다 — 연관 객체 자체가 빠지거나 바뀐다)' },
  { at: /^layers\..*\.plot$/, in: r12, why: '플롯 여부는 R2000부터', told: [VALUES, '플롯하지 않는 도면층(플롯됨)'] },
  { at: /^layers\.벽\.description$/, in: r12, why: '도면층 설명은 R2000부터', told: [VALUES, '도면층 설명'] },
  { at: (c) => /^dimStyles\..*\.DIM(DEC|TDEC|ALTU|ALTTD|LUNIT|DSEP|TOLJ|ATFIT|LWD|LWE|TXSTY)$/.test(c.path) && c.want === dimDefault(c), in: r12, why: 'R13·R2000에 생긴 치수 변수의 기본값(없으면 그 값으로 읽는다)' },
  { at: /^dimStyles\..*\.DIM(DEC|TDEC|ALTU|ALTTD|LUNIT|DSEP|TOLJ|ATFIT|LWD|LWE|TXSTY|LDRBLK|AZIN|ALTRND|ADEC|AUNIT|FRAC|TMOVE|JUST|SD1|SD2|TZIN|ALTZ|ALTTZ|UPT)$/, in: r12, why: 'R13·R2000에 생긴 치수 변수', told: dimVar },
  { at: /^치수\(.*\.(attachment|lineSpacing(Style|Factor))$/, in: r12, why: '치수 문자 부착·줄 간격은 R13부터', told: [VALUES, '치수 문자 부착·줄 간격'] },
  { at: /^치수\(회전\)\.overrides\.(344|7)$/, in: r12, why: '718차: R12 재지정의 화살 블록은 R12 치수 스타일처럼 핸들(344)이 아니라 이름(7)으로 쓴다(같은 블록)' },
  { at: /^치수\((회전|정렬)\)\.(overrides(\.(347|371))?|xdata(\[0\]\.items\.length)?)$/, in: r12, why: '718차: R12의 DSTYLE에는 R13 뒤 변수(선가중치·선종류·R2007 변수)를 쓰지 않는다', told: [VALUES, '치수 재지정 변수'] },
  { at: /^linetypes\.(GASLINE|FENCE)\.elements\[1\]\./, in: r12, why: '문자·쉐이프가 든 복합 선종류는 R13부터', told: [VALUES, '선종류의 문자·쉐이프'] },
  { at: /^views\.상세\.renderMode$|^ucs\.기준\.elevation$/, in: r12, why: '뷰의 렌더 모드·UCS 고도는 R2000부터', told: [VALUES, '뷰·UCS 설정'] },
  { at: /^(용지 )?뷰포트\.(ucs|styleSheet|renderMode|flags|clipBoundary)/, in: r12, why: '뷰포트 UCS·다각형 자르기·플롯 스타일은 R2000부터(R12 뷰포트는 MVIEW 묶음)', told: [VALUES, '뷰포트의 다각형 자르기·UCS·플롯 스타일'] },
  { at: /xdata\[0\]\.items\[\d\]\.code$|\.fontFlags$/, in: r12, why: 'R12에는 1071(긴 정수)이 없어 1070·1040으로 쓴다(값은 같다)' },
  { at: (c) => c.got === 'TEXT' || c.got === 'POLYLINE', in: r12, why: '폴리선(LWPOLYLINE → POLYLINE — 같은 모양)·타원·스플라인·여러 줄 문자·지시선은 R12 객체로 바꾼다', told: (c) => (c.want === 'LWPOLYLINE' ? undefined : [c.want === 'MTEXT' ? 'r12.mtext_as_text' : c.want === 'LEADER' ? 'r12.leader_as_polyline' : c.want === 'MULTILEADER' ? 'entity.mleader_exploded' : c.want === 'MESH' ? 'entity.mesh_as_polyface' : 'r12.approximated']) },
  { at: /^(여러 줄 속성 정의|블록 참조\(속성\)\.attribs\[1\])\.(text|mtext)$/, in: r12, why: 'R12에는 확장 사전이 없어 여러 줄 속성은 값의 줄을 빈칸으로 이은 한 줄 속성이 된다(717차)', told: [VALUES, '여러 줄 속성(한 줄로)'] },
  { at: /^이미지$/, in: r12, why: 'R12에 없는 객체', told: ['entity.image_dropped'] },
  { at: /^(구성선|반직선|공차|해치\(.*|MPOLYGON|마스크|여러 줄)$/, in: r12, why: 'R12에 없는 객체', told: (c) => ['r12.unsupported', c.want] },
];

const runs = new Map<Fmt, { cells: Cell[]; warnings: ReadWarning[] }>();
const run = (f: Fmt): { cells: Cell[]; warnings: ReadWarning[] } => {
  let r = runs.get(f);
  if (!r) {
    const full = fullDocument();
    const w = dwg(f) ? writeDwg(full.doc, { version: `AC${f.ver}` as never }) : writeDxf(full.doc, { version: `AC${f.ver}` as never });
    const back = readCadFile(w.data);
    expect(back.warnings, '읽기 경고').toEqual([]);
    runs.set(f, (r = { cells: compareDocuments(full, back), warnings: w.warnings }));
  }
  return r;
};
const matches = (k: Known, c: Cell, f: Fmt): boolean => k.in(f) && (typeof k.at === 'function' ? k.at(c, f) : k.at.test(c.path));
/** 그 줄이 말하는 경고(없으면 잃는 칸이 아니다) */
const toldOf = (k: Known, c: Cell, f: Fmt): Told | undefined => (typeof k.told === 'function' ? k.told(c, f) : k.told);
/** 쓰기 경고에 그 코드(와 종류)가 있는지 */
const tells = (warnings: ReadWarning[], [code, type]: Told): boolean =>
  warnings.some((w) => w.code === code && (type === undefined || ((w.detail as { types?: Record<string, number> } | undefined)?.types?.[type] ?? 0) > 0));

describe('715차 ① 모든 칸이 저장 왕복에서 그대로', () => {
  const used = new Set<Known>();
  it.each(FORMATS)('$ext AC$ver', (f) => {
    const left = run(f).cells.filter((c) => {
      const hit = KNOWN.filter((k) => matches(k, c, f));
      for (const k of hit) used.add(k);
      return !hit.length;
    });
    const lines = left.map((c) => `${c.path}: ${c.want} → ${c.got}`);
    expect(lines).toEqual([]);
  });
  it('KNOWN 표에 쓰이지 않는 줄이 없다(고친 칸이 표에 남지 않게)', () => {
    expect(KNOWN.filter((k) => !used.has(k)).map((k) => `${String(k.at)} — ${k.why}`)).toEqual([]);
  });
});

describe('716차 ③ 조용히 잃는 칸이 없다 — 빠지거나 바뀌는 칸마다 저장 경고(종류와 개수)가 있다', () => {
  it.each(FORMATS)('$ext AC$ver', (f) => {
    const { cells, warnings } = run(f);
    const silent = cells.flatMap((c) => {
      const told = KNOWN.filter((k) => matches(k, c, f)).map((k) => toldOf(k, c, f)).filter((x): x is Told => !!x);
      // 한 칸에 두 줄이 맞으면(예: R12에서 빠진 객체) 어느 하나라도 알리면 된다
      return told.length && !told.some((x) => tells(warnings, x)) ? [`${c.path}: ${c.want} → ${c.got} — ${told.map((x) => x.join(' ')).join(' · ')}`] : [];
    });
    expect(silent, `조용히 잃는 칸 ${silent.length}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 719차: 왕복 틀이 넣지 않던 개체 — 표·테이블 스타일·필드·동적 블록. 모델 칸 대신 앱이 읽어 보이는 값(표 정의·스타일, 필드 템플릿, 동적 특성 행)을 견준다
// ---------------------------------------------------------------------------

interface Known719 {
  at: RegExp;
  in: (f: Fmt) => boolean;
  why: string;
  told: Told | ((c: Cell) => Told);
}
const KNOWN719: Known719[] = [
  { at: /^(표|스타일)$/, in: below(1018), why: '표(ACAD_TABLE)·테이블 스타일은 R2004부터 — 표 그림 블록의 삽입으로 쓴다(725차: DWG도 DXF처럼)', told: ['entity.table_as_insert'] },
  {
    at: /^필드\(여러 줄\)$/,
    in: r12,
    why: 'R12의 여러 줄 문자는 한 줄 문자로 바꾼다(필드 템플릿은 여러 줄 문자의 서식이라 함께 빠진다 — 720차: 바뀜과 함께 필드 수를 알린다)',
    told: [VALUES, '필드(일반 문자로)'],
  },
  { at: /^동적\.insC$/, in: dwg, why: '값 목록이 있는 XY 매개변수는 목록의 DXF 코드를 확인하지 못해 DWG로 쓰지 않는다(io/dwg/dyncodec.ts — tests/dwg/dynblock.test.ts)', told: ['dwg.write_object_dropped', 'BLOCKXYPARAMETER'] },
  { at: /^동적\.ins[ABC]$/, in: r12, why: 'R12에는 객체 구역이 없어 동적 블록 정의가 빠진다(참조는 보이는 모양의 블록 참조로 남는다)', told: (c) => ['version.objects_dropped', c.path.endsWith('insC') ? 'BLOCKXYPARAMETER' : 'BLOCKLINEARPARAMETER'] },
];

describe('719차 ① 표·테이블 스타일·필드·동적 블록 — 모든 판의 왕복에서 앱이 읽는 값이 그대로, 빠지면 저장 경고가 있다', () => {
  const used = new Set<Known719>();
  it.each(FORMATS)('$ext AC$ver', (f) => {
    const opts = { version: `AC${f.ver}` as never };
    const write = (doc: CadDocument) => (dwg(f) ? writeDwg(doc, opts) : writeDxf(doc, opts));
    const tf = tableFieldDocument();
    const dyn = dynamicDocument();
    const wt = write(tf.doc);
    const wd = write(dyn.doc);
    const backT = readCadFile(wt.data);
    const backD = readCadFile(wd.data);
    expect([...backT.warnings, ...backD.warnings], '읽기 경고').toEqual([]);
    const got = readTableField(backT);
    const want = { 표: tf.table, 스타일: tf.style, '필드(여러 줄)': tf.mtextTemplate, '필드(한 줄)': tf.textTemplate, 동적: readDynamic(dyn.doc, dyn.refs) };
    const cells: Cell[] = [];
    diffValue(want, { 표: got.table, 스타일: got.style, '필드(여러 줄)': got.mtext, '필드(한 줄)': got.text, 동적: readDynamic(backD, dyn.refs) }, '', cells);
    const warnings = [...wt.warnings, ...wd.warnings];
    const left: string[] = [];
    const silent: string[] = [];
    for (const c of cells) {
      const line = `${c.path}: ${c.want} → ${c.got}`;
      const k = KNOWN719.find((x) => x.in(f) && x.at.test(c.path));
      if (!k) left.push(line);
      else {
        used.add(k);
        const told = typeof k.told === 'function' ? k.told(c) : k.told;
        if (!tells(warnings, told)) silent.push(`${line} — ${told.join(' ')}`);
      }
    }
    expect(left).toEqual([]);
    expect(silent, `조용히 잃는 칸 ${silent.length}`).toEqual([]);
  });
  it('KNOWN719 표에 쓰이지 않는 줄이 없다', () => {
    expect(KNOWN719.filter((k) => !used.has(k)).map((k) => `${String(k.at)} — ${k.why}`)).toEqual([]);
  });
});

describe('719차 ② R2004 이하 DXF의 원본 태그 글(\\U+XXXX)을 읽을 때 푼다', () => {
  it.each([1018, 1015])('DXF AC%s: 다시 연 도면에서 한글 이름의 동적 특성을 이름으로 고치고 한글 가시성 상태를 고른다(같은 판으로 다시 쓰면 \\U+ 글은 같은 꼴)', (ver) => {
    const dyn = dynamicDocument();
    const bytes = writeDxf(dyn.doc, { version: `AC${ver}` as never }).data;
    const back = readCadFile(bytes);
    const escaped = (b: Uint8Array): string[] => new TextDecoder().decode(b).split(/\r?\n/).filter((l) => l.includes('\\U+'));
    expect(escaped(writeDxf(back, { version: `AC${ver}` as never }).data)).toEqual(escaped(bytes));
    expect(escaped(bytes).length).toBeGreaterThan(10);
    const insA = (): InsertEntity => back.entityIndex.get(dyn.refs.insA) as InsertEntity;
    expect(readDynamic(back, { insA: dyn.refs.insA }).insA).toEqual([['폭', 20], ['모양', '둘 다'], ['반전', false], ['크기', '사용자'], ['각도', 0]]);
    let n = 0xa000;
    const nh = (): string => (n++).toString(16).toUpperCase();
    for (const [key, value] of [['폭', 15], ['모양', 'A'], ['모양', '둘 다']] as const) {
      const r = dynSetOps(back, insA(), { key, value }, nh);
      expect(r.ops.length, `${key} = ${value}: ${r.message ?? ''}`).toBeGreaterThan(0);
      applyOps(back, r.ops);
    }
    expect(readDynamic(back, { insA: dyn.refs.insA }).insA).toEqual([['폭', 15], ['모양', '둘 다'], ['반전', false], ['크기', '사용자'], ['각도', 0]]);
  });

  it('DXF AC1018: 테이블 스타일의 설명·문자 스타일과 확장 자료 없는 표(AutoCAD 표처럼 원본 태그만)의 셀 문자 스타일이 도면의 이름 그대로 — DWG·DXF 2018로 옮겨도', () => {
    const tf = tableFieldDocument();
    const back = readCadFile(writeDxf(tf.doc, { version: 'AC1018' }).data);
    const r = readTableField(back);
    expect([r.style?.description, r.style?.cells.header.textStyle]).toEqual(['공정 일정 표', '기울임']);
    expect(back.textStyles.has(tableKey(r.style!.cells.header.textStyle))).toBe(true);
    const te = back.blocks.get(MODEL_SPACE)!.entities.find((e): e is TableEntity => e.type === 'ACAD_TABLE')!;
    const noX: TableEntity = { ...te, xdata: te.xdata?.filter((x) => x.app.toUpperCase() !== TABLE_APP) };
    expect(tableFromEntity(noX, back)!.data.cells[9]!.textStyle).toBe('기울임');
    for (const again of [writeDwg(back, { version: 'AC1032' }).data, writeDwg(back, { version: 'AC1018' }).data, writeDxf(back, { version: 'AC1032' }).data]) {
      const s = readTableField(readCadFile(again)).style;
      expect([s?.description, s?.cells.header.textStyle]).toEqual(['공정 일정 표', '기울임']);
    }
  });
});

// ---------------------------------------------------------------------------
// 720차
// ---------------------------------------------------------------------------

describe('720차 ③ DXF 그라데이션 색: 색 번호로 고른 색은 색 번호로, 트루컬러는 트루컬러로 돌아온다(DWG처럼)', () => {
  /** 그라데이션 해치 하나인 도면 */
  const gradientDoc = (color1: CadColor, color2: CadColor): { doc: CadDocument; handle: string } => {
    const doc = createNewDocument('metric');
    const ms = doc.blocks.get(MODEL_SPACE)!;
    const verts = packBulge([{ x: 0, y: 0, bulge: 0 }, { x: 10, y: 0, bulge: 0 }, { x: 10, y: 10, bulge: 0 }, { x: 0, y: 10, bulge: 0 }]);
    const handle = 'A000';
    const e = {
      ...entityDefaults(), type: 'HATCH', handle, owner: ms.recordHandle, patternName: 'SOLID', solid: true, patternType: 1, patternAngle: 0, patternScale: 1, patternDouble: false, elevation: 0, pixelSize: 0,
      seedPoints: [], associative: false, hatchStyle: 0, patternLines: [], paths: [{ flags: 3, polyline: { closed: true, verts } }],
      gradient: { enabled: true, name: 'LINEAR', color1, color2, singleColor: false, tint: 0, angle: 0, shift: 0 },
    } as unknown as HatchEntity;
    ms.entities.push(e);
    doc.entityIndex.set(handle, e);
    return { doc, handle };
  };
  /** HATCH의 63·421 태그 */
  const colorTags = (data: Uint8Array): string[] => {
    const l = new TextDecoder().decode(data).split(/\r?\n/);
    const out: string[] = [];
    let hatch = false;
    for (let i = 0; i + 1 < l.length; i += 2) {
      const code = Number(l[i]!.trim());
      const v = l[i + 1]!.trim();
      if (code === 0) hatch = v === 'HATCH';
      else if (hatch && (code === 63 || code === 421)) out.push(`${code}:${v}`);
    }
    return out;
  };
  const colorsOf = (doc: CadDocument, h: string): CadColor[] => {
    const g = (doc.entityIndex.get(h) as HatchEntity).gradient!;
    return [g.color1, g.color2];
  };
  const app = (rgb: number): CadColor => ({ aci: nearestAci(rgb), rgb });
  const CASES: [string, CadColor, CadColor, string[]][] = [
    ['색 번호 5·2(GRADIENT 기본)', { aci: 5 }, { aci: 2 }, ['63:5', `421:${ACI_RGB[5]}`, '63:2', `421:${ACI_RGB[2]}`]],
    ['색 번호 7·255(흰색 — 같은 RGB의 두 번호)', { aci: 7 }, { aci: 255 }, ['63:7', `421:${ACI_RGB[7]}`, '63:255', `421:${ACI_RGB[255]}`]],
    ['앱이 고른 트루컬러(가장 가까운 색 번호 — 색상표와 같은 RGB도)', app(0x3366cc), app(0xff0000), [`421:${0x3366cc}`, `421:${0xff0000}`]],
    ['DWG에서 연 트루컬러(가장 가깝지 않은 색 번호)', { aci: 7, rgb: 0 }, { aci: 170, rgb: 0xff0000 }, ['63:7', '421:0', '63:170', `421:${0xff0000}`]],
  ];
  for (const ver of [1032, 1027, 1021, 1018] as const)
    it.each(CASES)(`DXF AC${ver}: %s`, (_, c1, c2, tags) => {
      const { doc, handle } = gradientDoc(c1, c2);
      const w = writeDxf(doc, { version: `AC${ver}` as never });
      expect(colorTags(w.data)).toEqual(tags);
      const back = readCadFile(w.data);
      expect(colorsOf(back, handle)).toEqual([c1, c2]);
      // 다시 연 도면을 DWG로 옮겨도 색 번호·트루컬러가 그대로(DWG는 색 CMC가 가른다)
      expect(colorsOf(readCadFile(writeDwg(back, { version: 'AC1032' }).data), handle)).toEqual([c1, c2]);
    });
  it('다른 프로그램의 꼴: 63 없이 421만 있으면 트루컬러(가장 가까운 색 번호), 63과 다른 RGB면 트루컬러(그 색 번호)', () => {
    const { doc, handle } = gradientDoc({ aci: 5 }, { aci: 2 });
    const text = new TextDecoder().decode(writeDxf(doc, { version: 'AC1032' }).data);
    const edited = text.replace(/\n\s*63\r?\n\s*5\r?\n/, '\n').replace(new RegExp(`\\n\\s*421\\r?\\n\\s*${ACI_RGB[2]}\\r?\\n`), `\n421\n${0x123456}\n`);
    expect(edited).not.toBe(text);
    expect(colorsOf(readCadFile(new TextEncoder().encode(edited)), handle)).toEqual([{ aci: 5, rgb: ACI_RGB[5] }, { aci: 2, rgb: 0x123456 }]);
  });
});

describe('720차 ② R12로 저장: 여러 줄 문자의 필드가 일반 문자가 되는 것을 저장 전 확인에 필드 수로 보인다', () => {
  it.each(FORMATS)('$ext AC$ver', (f) => {
    const tf = tableFieldDocument();
    const w = dwg(f) ? writeDwg(tf.doc, { version: `AC${f.ver}` as never }) : writeDxf(tf.doc, { version: `AC${f.ver}` as never });
    const lines = saveLossLines(saveLosses(w.warnings)).filter((l) => l.includes('필드'));
    // 여러 줄 필드 문자 하나에 필드 둘(파일 이름·날짜). 한 줄 문자의 필드는 R12에도 남는다(719차)
    expect(lines).toEqual(r12(f) ? [expect.stringMatching(/: .*필드\(일반 문자로\) 2/)] : []);
  });
});

// ---------------------------------------------------------------------------
// 721차
// ---------------------------------------------------------------------------

describe('721차 ① R12로 저장: 객체 구역과 함께 빠지는, 사용자가 보는 기록을 저장 전 확인에 종류와 개수로 보인다', () => {
  /** 앱의 편집 함수로 만든 기록(도면 특성·도면층 상태·도면층 필터·CAD 표준·축척 리스트·현재 주석 축척·뷰포트 주석 축척·구속)과 AutoCAD의 뷰포트 재지정 */
  const recordsDocument = (): { doc: CadDocument; vp: string } => {
    const doc = createNewDocument('metric');
    const session = new EditSession(doc, () => {});
    const nh = (): string => session.newHandle();
    const c = (ops: EditOp[] | null | undefined): void => {
      if (ops?.length) session.commit({ label: 'T', ops });
    };
    c(drawingPropsOps(doc, { ...drawingProps(doc), title: '평면도', author: '김' }, nh));
    c(importLayerStatesOps(doc, nh, [captureLayerState(doc, { name: '상태1' })]).ops);
    const fw = new LayerFilterWriter(doc, nh);
    fw.put({ name: '건축', kind: 'property', parent: null, rows: [{ NAME: 'A-*' }], layers: [] });
    c(fw.finish());
    c(standardsLinkOps(doc, ['office.dws'], nh));
    c(scaleListOps(doc, [...scaleList(doc), { name: '1:75', paper: 1, drawing: 75, unit: false } as AnnoScale], nh).ops);
    c(dictVarOps(doc, 'CANNOSCALE', '1:20', nh));
    c(storeOps(doc, { ...emptyStore(), userParams: [{ name: '폭', expr: '100', value: 100 }] }, nh));
    const st = new DocState(1, doc, 't.dwg', 0, 0);
    st.session = session;
    const paper = doc.layouts.find((l) => l.name === 'Layout1')!;
    const vp = { ...viewportEntity(), owner: paper.blockRecord, handle: nh() } as ViewportEntity;
    session.commit({ label: 'MVIEW', ops: [{ kind: 'add', block: tableKey(paper.blockName), entity: vp }] });
    setViewportAnnoScale(st, vp, '1:50', false, 1);
    // 뷰포트 재지정(VP 색상 — AutoCAD가 도면층 확장 사전에 둔다, core/vpoverrides.ts)
    const layer0 = doc.layers.get('0')!;
    const xd = nh();
    const rec = nh();
    doc.objects.set(xd, { type: 'DICTIONARY', handle: xd, owner: layer0.handle, entries: new Map([['ADSK_XREC_LAYER_COLOR_OVR', rec]]), hardOwner: true, cloning: 1 } as DictionaryObject);
    doc.objects.set(rec, { type: 'XRECORD', handle: rec, owner: xd, reactors: [xd], cloning: 1, data: [{ code: 335, value: vp.handle }, { code: 420, value: 0xc3000001 }] } as XRecordObject);
    doc.layers.set('0', { ...layer0, xdict: xd });
    return { doc, vp: vp.handle };
  };
  const KINDS = ['도면 특성 1', '도면층 상태 1', '도면층 필터 1', 'CAD 표준 1', '축척 리스트 1', '현재 주석 축척 1', '구속 1', '뷰포트 주석 축척 1', '뷰포트 재지정 1'];

  it.each(FORMATS)('$ext AC$ver', (f) => {
    const { doc } = recordsDocument();
    const w = dwg(f) ? writeDwg(doc, { version: `AC${f.ver}` as never }) : writeDxf(doc, { version: `AC${f.ver}` as never });
    const lines = saveLossLines(saveLosses(w.warnings));
    if (!r12(f)) {
      expect(lines.filter((l) => KINDS.some((k) => l.includes(k.split(' ')[0]!)))).toEqual([]);
      // 다른 판에는 그대로 남는다
      const back = readCadFile(w.data);
      expect([drawingProps(back).title, listLayerStates(back).length, readStandardsLink(back).length, readDictVar(back, 'CANNOSCALE')]).toEqual(['평면도', 1, 1, '1:20']);
      return;
    }
    const line = lines.find((l) => l.startsWith(VALUES_DROPPED));
    for (const k of KINDS) expect(line, k).toContain(k);
  });

  it('가드 — AutoCAD가 늘 두는 빈 도면 특성·1:1 현재 주석 축척·기본 축척과 앱·다른 프로그램의 XRECORD는 R12에서도 묻지 않는다(전처럼 객체로만 센다)', () => {
    const doc = createNewDocument('metric');
    const session = new EditSession(doc, () => {});
    const nh = (): string => session.newHandle();
    session.commit({ label: 'T', ops: [...dictVarOps(doc, 'CANNOSCALE', '1:1', nh)] });
    const root = doc.objects.get(doc.rootDictionary!.toUpperCase()) as DictionaryObject;
    const props = nh();
    const mine = nh();
    doc.objects.set(props, { type: 'XRECORD', handle: props, owner: root.handle, cloning: 1, data: tagsFromProps(emptyDrawingProps()) } as XRecordObject);
    doc.objects.set(mine, { type: 'XRECORD', handle: mine, owner: root.handle, cloning: 1, data: [{ code: 1, value: '앱 자료' }] } as XRecordObject);
    root.entries = new Map([...root.entries, ['DWGPROPS', props], ['MY_APP', mine]]);
    const w = writeDxf(doc, { version: 'AC1009' });
    expect(saveLossLines(saveLosses(w.warnings))).toEqual([]);
    expect(w.warnings.find((x) => x.code === OBJECTS)?.detail).toEqual({ types: { XRECORD: 1 } });
  });
});

// ---------------------------------------------------------------------------
// 722차
// ---------------------------------------------------------------------------

describe('722차 ② R12로 저장: 도면 변수 사전의 DIMLAYER·FIELDEVAL·도면 비교 변수가 빠지는 것을 저장 전 확인에 변수 이름으로 보인다(CANNOSCALE처럼)', () => {
  /** 앱이 도면 변수 사전에 두는 변수(docvars.ts — 640차 DIMLAYER·639차 FIELDEVAL·641차 도면 비교 변수) */
  const varsDocument = (vals: Record<string, string>): CadDocument => {
    const doc = createNewDocument('metric');
    const session = new EditSession(doc, () => {});
    const nh = (): string => session.newHandle();
    // DIMLAYER가 가리키는 도면층(한글 이름 — R2004 이하 DWG의 코드 페이지가 이것으로 정해진다)
    doc.layers.set(tableKey('치수'), { ...doc.layers.get('0')!, name: '치수', handle: nh() });
    for (const [k, v] of Object.entries(vals)) session.commit({ label: 'T', ops: dictVarOps(doc, k, v, nh) });
    return doc;
  };
  const SET = { DIMLAYER: '치수', FIELDEVAL: '0', COMPARETEXT: '0', COMPARERCMARGIN: '10' };

  it.each(FORMATS)('$ext AC$ver', (f) => {
    const w = dwg(f) ? writeDwg(varsDocument(SET), { version: `AC${f.ver}` as never }) : writeDxf(varsDocument(SET), { version: `AC${f.ver}` as never });
    const line = saveLossLines(saveLosses(w.warnings)).find((l) => l.startsWith(HEADER_DROPPED)) ?? '';
    if (!r12(f)) {
      expect(line).not.toMatch(/DIMLAYER|FIELDEVAL|COMPARE/);
      // 다른 판에는 그대로 남는다
      const back = readCadFile(w.data);
      expect(Object.keys(SET).map((k) => readDictVar(back, k))).toEqual(Object.values(SET));
      return;
    }
    for (const k of Object.keys(SET)) expect(line, k).toContain(k);
  });

  it('가드 — 처음 값(DIMLAYER 「.」·빈 글, FIELDEVAL 31, 도면 비교 변수의 처음 값)은 R12에서도 묻지 않는다', () => {
    for (const vals of [{ DIMLAYER: '.', FIELDEVAL: '31', COMPARETEXT: '1', COMPARERCMARGIN: '5' }, { DIMLAYER: '' }] as Record<string, string>[]) {
      expect(saveLossLines(saveLosses(writeDxf(varsDocument(vals), { version: 'AC1009' }).warnings)), JSON.stringify(vals)).toEqual([]);
    }
  });
});

// ---------------------------------------------------------------------------
// 723차
// ---------------------------------------------------------------------------

const writeAs = (doc: CadDocument, f: Fmt) => (dwg(f) ? writeDwg(doc, { version: `AC${f.ver}` as never }) : writeDxf(doc, { version: `AC${f.ver}` as never }));

describe('723차 ① 한글이 이름 밖에만 있는 도면(ANSI_1252) — 왕복에서 그 글 그대로(R2007 전 DWG가 \\U+XXXX로 쓰고 그 글 그대로 읽지 않는다)', () => {
  it.each(FORMATS.filter((f) => !r12(f)))('$ext AC$ver', (f) => {
    const { doc, line } = outsideNamesDocument();
    const w = writeAs(doc, f);
    const back = readCadFile(w.data);
    const want = readOutsideNames(doc, line);
    // R2000 머리말에 없는 변수는 빠지고 저장 전 확인에 보인다(716차 ③)
    if (!headerIn('$PROJECTNAME', f)) {
      want.$PROJECTNAME = undefined;
      expect(tells(w.warnings, ['version.header_dropped', '$PROJECTNAME'])).toBe(true);
    }
    expect(readOutsideNames(back, line)).toEqual(want);
    expect(escapedStrings(back)).toEqual([]);
    // R2007 전 DWG는 한글을 담는 코드 페이지를 골라 알린다(R2007 뒤는 유니코드)
    if (dwg(f) && f.ver < 1021) {
      expect(back.codepage).toBe('ANSI_949');
      expect(tells(w.warnings, ['dwg.write_codepage'])).toBe(true);
    }
  });
});

describe('723차 ② 이름 있는 객체 사전이 없는 도면(R12 DXF)에서 바꾼 도면 변수 — R13 뒤 판은 도면 변수 사전으로 쓰고, R12는 저장 전 확인에 보인다', () => {
  const SET = { DIMLAYER: '치수', FIELDEVAL: '5', COMPARETEXT: '0' };
  /** R12 DXF로 쓰고 다시 읽은 도면(사전 없음)에 파일 밖 칸(memoVars — 편집 작업 docVar, app/docvars.ts)으로 둔 변수 */
  const r12Vars = (): CadDocument => {
    const doc = readCadFile(writeDxf(createNewDocument('metric'), { version: 'AC1009' }).data);
    expect(doc.rootDictionary ?? '', '이름 있는 객체 사전 없음(시험 전제)').toBe('');
    applyOps(doc, Object.entries(SET).map(([name, after]) => ({ kind: 'docVar', name, before: undefined, after }) as EditOp));
    return doc;
  };

  it.each(FORMATS)('$ext AC$ver', (f) => {
    const doc = r12Vars();
    const w = writeAs(doc, f);
    const back = readCadFile(w.data);
    const line = saveLossLines(saveLosses(w.warnings)).find((l) => l.startsWith(HEADER_DROPPED)) ?? '';
    // 원래 문서는 그대로(쓰기는 사본에 사전을 만든다)
    expect([doc.rootDictionary ?? '', doc.objects.size, [...(doc.memoVars ?? [])].length]).toEqual(['', 0, 3]);
    if (r12(f)) {
      for (const k of Object.keys(SET)) expect(line, k).toContain(k);
      return;
    }
    expect(line).not.toMatch(/DIMLAYER|FIELDEVAL|COMPARE/);
    expect(Object.keys(SET).map((k) => readDictVar(back, k))).toEqual(Object.values(SET));
    expect(w.warnings.map((x) => x.code)).not.toContain('object.root_created');
    // 다시 쓴 도면은 다른 판으로도 그대로(사전이 생겼다)
    const again = readCadFile(writeDxf(back, { version: 'AC1032' }).data);
    expect(Object.keys(SET).map((k) => readDictVar(again, k))).toEqual(Object.values(SET));
  });

  it('가드 — 처음 값(DIMLAYER 「.」, FIELDEVAL 31, COMPARETEXT 1)은 R12에서 묻지 않는다', () => {
    const doc = readCadFile(writeDxf(createNewDocument('metric'), { version: 'AC1009' }).data);
    applyOps(doc, Object.entries({ DIMLAYER: '.', FIELDEVAL: '31', COMPARETEXT: '1' }).map(([name, after]) => ({ kind: 'docVar', name, before: undefined, after }) as EditOp));
    expect(saveLossLines(saveLosses(writeDxf(doc, { version: 'AC1009' }).warnings))).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 724차
// ---------------------------------------------------------------------------

describe('724차 ① 한 코드 페이지에 다 들지 않는 글(한글+태국 글자) — R2007 전 DWG가 남는 글자를 \\U+XXXX로 써도 다시 열면 그 글 그대로', () => {
  /** 태국 글자(ANSI_949에도 ANSI_874에도 한글과 함께 들지 않는다) */
  const THAI = '\u0E44\u0E17\u0E22';
  it.each(FORMATS.filter((f) => !r12(f)))('$ext AC$ver', (f) => {
    const { doc, line } = outsideNamesDocument(THAI);
    const w = writeAs(doc, f);
    const back = readCadFile(w.data);
    const want = readOutsideNames(doc, line);
    if (!headerIn('$PROJECTNAME', f)) want.$PROJECTNAME = undefined;
    expect(readOutsideNames(back, line)).toEqual(want);
    expect(escapedStrings(back)).toEqual([]);
  });

  it('다른 프로그램이 \\U+XXXX로 쓴 R2004·R2000 DWG(코드 페이지에 드는 글자도) — 머리말·사전 항목 이름·확장 자료·그룹 설명을 풀어 읽는다', () => {
    const { doc, line } = outsideNamesDocument();
    const esc = (s: string): string => [...s].map((c) => (c.charCodeAt(0) < 0x80 ? c : `\\U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`)).join('');
    const want = readOutsideNames(doc, line);
    // 모든 한글 자리를 \U+XXXX 글로(쓰기는 ASCII 그대로 쓰고 코드 페이지를 바꾸지 않는다)
    const { doc: raw } = outsideNamesDocument();
    const swap = (v: unknown): unknown => (typeof v === 'string' ? esc(v) : v);
    const walk = (o: unknown, seen = new WeakSet<object>()): void => {
      if (!o || typeof o !== 'object' || ArrayBuffer.isView(o) || seen.has(o)) return;
      seen.add(o);
      if (o instanceof Map) {
        for (const [k, v] of [...o]) {
          o.delete(k);
          o.set(swap(k), swap(v));
          walk(v, seen);
        }
        return;
      }
      for (const k of Object.keys(o)) {
        const r = o as Record<string, unknown>;
        r[k] = swap(r[k]);
        walk(r[k], seen);
      }
    };
    for (const k of ['header', 'linetypes', 'dimStyles', 'blocks', 'layouts', 'objects'] as const) walk(raw[k]);
    walk(raw.entityIndex.get(line));
    for (const ver of [1018, 1015]) {
      const w = writeDwg(raw, { version: `AC${ver}` as never });
      expect(w.warnings.map((x) => x.code), `AC${ver}`).not.toContain('dwg.write_codepage');
      const back = readCadFile(w.data);
      if (ver === 1015) want.$PROJECTNAME = undefined;
      expect(readOutsideNames(back, line), `AC${ver}`).toEqual(want);
      expect(escapedStrings(back), `AC${ver}`).toEqual([]);
    }
  });

  it('가드 — 도형의 글(여러 줄 문자의 \\\\U+ 글자 그대로·한 줄 문자)은 읽을 때 풀지 않는다(렌더러가 푼다 — DXF 리더와 같음)', () => {
    const doc = createNewDocument('metric');
    const ms = doc.blocks.get(MODEL_SPACE)!;
    const mt = { ...entityDefaults(), type: 'MTEXT', handle: 'A001', owner: ms.recordHandle, insert: { x: 0, y: 0, z: 0 }, height: 2.5, width: 0, attachment: 1, drawingDirection: 1, text: 'a\\\\U+0041b', style: 'Standard', rotation: 0, lineSpacingStyle: 1, lineSpacingFactor: 1, backgroundFlags: 0, backgroundScale: 1.5 } as never;
    ms.entities.push(mt);
    doc.entityIndex.set('A001', mt);
    for (const ver of [1018, 1015, 1032]) {
      const back = readCadFile(writeDwg(doc, { version: `AC${ver}` as never }).data);
      expect((back.entityIndex.get('A001') as { text?: string } | undefined)?.text, `AC${ver}`).toBe('a\\\\U+0041b');
    }
  });
});

describe('724차 ② R2000 DWG — 그 판 머리말에 없는 $PROJECTNAME의 한글로 코드 페이지를 바꾸지 않는다', () => {
  it.each([1015, 1018])('DWG AC%s', (ver) => {
    const doc = createNewDocument('metric');
    doc.header.set('$PROJECTNAME', '사업 이름');
    const w = writeDwg(doc, { version: `AC${ver}` as never });
    const back = readCadFile(w.data);
    if (ver === 1015) {
      // 쓰는 글에 한글이 없다: 처음 코드 페이지 그대로, 빠지는 변수만 알린다(716차)
      expect([back.codepage, tells(w.warnings, ['dwg.write_codepage'])]).toEqual(['ANSI_1252', false]);
      expect(tells(w.warnings, ['version.header_dropped', '$PROJECTNAME'])).toBe(true);
    } else {
      expect([back.codepage, tells(w.warnings, ['dwg.write_codepage']), back.header.get('$PROJECTNAME')]).toEqual(['ANSI_949', true, '사업 이름']);
    }
  });
});

describe('724차 ③ 새 도면을 DXF R2004·R2000으로 저장 — 그 판에 없는 Standard 다중 지시선·표 스타일의 사전 항목을 알리지 않는다', () => {
  it.each(FORMATS.filter((f) => !r12(f)))('$ext AC$ver', (f) => {
    const w = writeAs(createNewDocument('metric'), f);
    expect(w.warnings.filter((x) => /entry_dropped/.test(x.code)).map((x) => `${x.code} ${JSON.stringify(x.detail)}`)).toEqual([]);
    expect(saveLossLines(saveLosses(w.warnings))).toEqual([]);
  });

  /** 새 도면에 내 표 스타일(사용자 사전 항목 이름 「공정」)을 더한 것 */
  const withMyStyle = (): CadDocument => {
    const doc = createNewDocument('metric');
    const root = doc.objects.get(doc.rootDictionary!) as DictionaryObject;
    const dict = doc.objects.get(root.entries.get('ACAD_TABLESTYLE')!) as DictionaryObject;
    const std = doc.objects.get(dict.entries.get('Standard')!)!;
    doc.objects.set('B001', { ...std, handle: 'B001' });
    dict.entries.set('공정', 'B001');
    return doc;
  };

  it('가드 — 내 표 스타일은 R2000 DXF에서 빠짐을 저장 전 확인에 보이고(전에는 「참고」로 사전 항목만), R2004 DXF는 그대로 쓴다', () => {
    const r2000 = writeDxf(withMyStyle(), { version: 'AC1015' });
    expect(saveLossLines(saveLosses(r2000.warnings))).toEqual([`${OBJECTS_DROPPED} (1): TABLESTYLE`]);
    const r2004 = writeDxf(withMyStyle(), { version: 'AC1018' });
    expect(saveLossLines(saveLosses(r2004.warnings))).toEqual([]);
    const back = readCadFile(r2004.data);
    const root = back.objects.get(back.rootDictionary!) as DictionaryObject;
    expect([...(back.objects.get(root.entries.get('ACAD_TABLESTYLE')!) as DictionaryObject).entries.keys()].sort()).toEqual(['Standard', '공정']);
  });

  it('가드 — 없는 객체를 가리키는 사전 항목은 전처럼 알린다', () => {
    const doc = createNewDocument('metric');
    const root = doc.objects.get(doc.rootDictionary!) as DictionaryObject;
    root.entries.set('MYDICT', 'FFFF0');
    expect(writeDxf(doc, { version: 'AC1018' }).warnings.filter((x) => x.code === 'dictionary.entry_dropped').map((x) => (x.detail as { items?: string[] })?.items)).toEqual([['MYDICT']]);
  });
});

// ---------------------------------------------------------------------------
// 725차
// ---------------------------------------------------------------------------

describe('725차 ① 그 판보다 새 다중 지시선(R2007)·표(R2004) — DWG도 DXF처럼 R2004·R2000에서 나누고 R2000에서 그림 블록 참조로, 그 스타일은 뺀다(같은 결과·같은 알림)', () => {
  /** 다시 읽은 모형 공간: 다중 지시선·표와 그 스타일의 수, 다중 지시선 자리(핸들)의 종류, 나눈 문자의 스타일과 블록 참조 */
  const shape = (doc: CadDocument, handles: string[]) => {
    const ms = doc.blocks.get(MODEL_SPACE)!.entities;
    const n = (t: string) => ms.filter((e) => e.type === t).length + [...doc.objects.values()].filter((o) => o.type === t).length;
    return {
      kinds: { MULTILEADER: n('MULTILEADER'), ACAD_TABLE: n('ACAD_TABLE'), MLEADERSTYLE: n('MLEADERSTYLE'), TABLESTYLE: n('TABLESTYLE') },
      at: handles.map((h) => ms.find((e) => e.handle === h)?.type ?? '없음'),
      // 나눈 다중 지시선의 문자(그 스타일)와 블록 내용·표 그림의 블록 참조(R2000의 호 길이·꺾기 반지름 치수 그림 *D도 — 726차: DWG도)
      texts: ms.filter((e): e is MTextEntity => e.type === 'MTEXT').map((e) => `${decodeCadEscapes(e.text)}@${e.style}`),
      inserts: ms.filter((e): e is InsertEntity => e.type === 'INSERT').map((e) => e.block),
    };
  };
  const SPLIT = ['entity.mleader_exploded', 'entity.table_as_insert'];
  it.each([1032, 1027, 1024, 1018, 1015])('AC%s — DWG와 DXF가 같다', (ver) => {
    for (const make of [fullDocument, tableFieldDocument]) {
      const src = make().doc;
      const handles = src.blocks.get(MODEL_SPACE)!.entities.filter((e) => e.type === 'MULTILEADER' || e.type === 'ACAD_TABLE').map((e) => e.handle);
      const got = (['dwg', 'dxf'] as const).map((ext) => {
        const w = writeAs(make().doc, { ext, ver });
        return { ...shape(readCadFile(w.data), handles), told: w.warnings.filter((x) => SPLIT.includes(x.code)).map((x) => `${x.code}(${x.count})`).sort() };
      });
      expect(got[0], `${make.name} AC${ver}`).toEqual(got[1]);
      // 그 판에 있으면 그대로
      if (ver >= 1021) expect(got[0]!.at).toEqual(handles.map((h) => src.entityIndex.get(h)!.type));
    }
  });

  it('R2004·R2000: 다중 지시선 2개를 나누고(문자 스타일 「기울임」·블록 내용 「문」 그대로) 알리며, R2000은 표도 그림 블록 참조로 — 스타일은 R2004에서 다중 지시선, R2000에서 둘 다 빠진다', () => {
    for (const ver of [1018, 1015]) {
      const full = fullDocument().doc;
      const w = writeDwg(full, { version: `AC${ver}` as never });
      const back = readCadFile(w.data);
      const ms = back.blocks.get(MODEL_SPACE)!.entities;
      expect(ms.filter((e) => e.type === 'MULTILEADER')).toEqual([]);
      expect(w.warnings.find((x) => x.code === 'entity.mleader_exploded')?.count, `AC${ver}`).toBe(2);
      expect(ms.some((e) => e.type === 'MTEXT' && decodeCadEscapes(e.text) === '지시선 {\\C1;문자}' && e.style === '기울임'), `AC${ver}`).toBe(true);
      expect(ms.filter((e) => e.type === 'INSERT' && e.block === '문').length, `AC${ver}`).toBe(3);
      expect([...back.objects.values()].filter((o) => o.type === 'MLEADERSTYLE')).toEqual([]);
      // 726차: 그 판에 없는 PDF 정의도(PDF 밑그림을 빼므로 — DXF와 같다)
      expect(saveLossLines(saveLosses(w.warnings)).filter((l) => /MLEADERSTYLE/.test(l))).toEqual([`${OBJECTS_DROPPED} (2): MLEADERSTYLE, PDFDEFINITION`]);
      const t = writeDwg(tableFieldDocument().doc, { version: `AC${ver}` as never });
      const tb = readCadFile(t.data);
      expect(tb.blocks.get(MODEL_SPACE)!.entities.map((e) => e.type).sort(), `AC${ver}`).toEqual(ver === 1015 ? ['INSERT', 'MTEXT', 'TEXT'] : ['ACAD_TABLE', 'MTEXT', 'TEXT']);
      expect([...tb.objects.values()].filter((o) => o.type === 'TABLESTYLE').length, `AC${ver}`).toBe(ver === 1015 ? 0 : 2);
    }
  });

  it('DXF R2004·R2000·R12로 나눈 다중 지시선도 블록 내용(블록 참조 「문」)과 문자 스타일(「기울임」)을 지킨다 — 전에는 표·블록을 정하기 전에 나눠 늘 Standard·블록 참조 없음', () => {
    for (const ver of [1018, 1015, 1009]) {
      const ms = readCadFile(writeDxf(fullDocument().doc, { version: `AC${ver}` as never }).data).blocks.get(MODEL_SPACE)!.entities;
      // 블록 참조(속성)·블록 배열 둘 + 나눈 블록 내용 하나
      expect(ms.filter((e) => e.type === 'INSERT' && e.block === '문').length, `AC${ver}`).toBe(3);
      if (ver !== 1009) expect(ms.some((e) => e.type === 'MTEXT' && decodeCadEscapes(e.text) === '지시선 {\\C1;문자}' && e.style === '기울임'), `AC${ver}`).toBe(true);
    }
  });

  it('가드 — R2010 뒤 DWG는 전처럼 다중 지시선·표·스타일을 그대로 쓴다', () => {
    const w = writeDwg(fullDocument().doc, { version: 'AC1024' });
    expect(w.warnings.map((x) => x.code)).not.toContain('entity.mleader_exploded');
    expect(readCadFile(w.data).blocks.get(MODEL_SPACE)!.entities.filter((e) => e.type === 'MULTILEADER')).toHaveLength(2);
  });
});

/** 그 도형을 이 판에서 읽은 것처럼(원본 본문·지문 — 바이트는 쓰지 않고 계획만 본다) */
const asRead = (e: Entity, ver: number): void => {
  e.dwgRaw = { version: `AC${ver}`, typeName: e.type, typeNum: 0, data: new Uint8Array(0), dataBits: 0, handles: new Uint8Array(0), handleBits: 0, fingerprint: fingerprint(e) };
};
const planOf = (doc: CadDocument, ver: number) => {
  const ctx = new WCtx(doc, ver, []);
  ctx.plan();
  const ents = ctx.blocks.find((b) => b.key === MODEL_SPACE)!.ents;
  return { ents, objects: ctx.objects.map((p) => p.o.type) };
};

describe('725차 ② R2004·R2000 DWG — 같은 판의 원본 본문(AutoCAD가 쓴 그림 포함)이 그대로인 다중 지시선·표는 나누지 않고 그 스타일도 둔다', () => {
  it('R2004: 원본 본문 다중 지시선 하나는 그대로(스타일 둘도), 고친 다른 하나는 나눈다', () => {
    const doc = fullDocument().doc;
    const mls = doc.blocks.get(MODEL_SPACE)!.entities.filter((e) => e.type === 'MULTILEADER');
    asRead(mls[0]!, 1018);
    const p = planOf(doc, 1018);
    expect(p.ents.filter((x) => x.e.type === 'MULTILEADER').map((x) => [x.e.handle, !!x.raw])).toEqual([[mls[0]!.handle, true]]);
    expect(p.objects.filter((t) => t === 'MLEADERSTYLE')).toHaveLength(2);
    // 원본 본문이 없으면 둘 다 나누고 스타일은 뺀다
    const q = planOf(fullDocument().doc, 1018);
    expect(q.ents.filter((x) => x.e.type === 'MULTILEADER')).toEqual([]);
    expect(q.objects.filter((t) => t === 'MLEADERSTYLE')).toEqual([]);
  });
  it('R2000: 원본 본문 표는 그대로(테이블 스타일도), 없으면 그림 블록 참조로', () => {
    const doc = tableFieldDocument().doc;
    asRead(doc.blocks.get(MODEL_SPACE)!.entities.find((e) => e.type === 'ACAD_TABLE')!, 1015);
    const p = planOf(doc, 1015);
    expect(p.ents.filter((x) => x.e.type === 'ACAD_TABLE').map((x) => [!!x.raw, !!x.asInsert])).toEqual([[true, false]]);
    expect(p.objects.filter((t) => t === 'TABLESTYLE')).toHaveLength(2);
    const q = planOf(tableFieldDocument().doc, 1015);
    expect(q.ents.filter((x) => x.e.type === 'ACAD_TABLE').map((x) => [!!x.raw, !!x.asInsert])).toEqual([[false, true]]);
    expect(q.objects.filter((t) => t === 'TABLESTYLE')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 726차
// ---------------------------------------------------------------------------

/** 새 도면 + PDF·DWF·DGN 밑그림 하나씩(정의 사전과 함께) */
function underlayDocument(): CadDocument {
  const doc = createNewDocument('metric');
  const root = doc.objects.get(doc.rootDictionary!) as DictionaryObject;
  const ms = doc.blocks.get(MODEL_SPACE)!;
  let seq = 0x8000;
  const h = (): string => (seq++).toString(16).toUpperCase();
  for (const kind of ['PDF', 'DWF', 'DGN']) {
    const dict: DictionaryObject = { type: 'DICTIONARY', handle: h(), owner: root.handle, reactors: [root.handle], entries: new Map(), hardOwner: false, cloning: 1 };
    const def = { type: `${kind}DEFINITION`, handle: h(), owner: dict.handle, reactors: [dict.handle], fileName: `시트.${kind.toLowerCase()}`, name: '1' } as CadObject;
    dict.entries.set('시트 - 1', def.handle);
    root.entries.set(`ACAD_${kind}DEFINITIONS`, dict.handle);
    doc.objects.set(dict.handle, dict);
    doc.objects.set(def.handle, def);
    const u = { ...entityDefaults(), type: `${kind}UNDERLAY`, handle: h(), owner: ms.recordHandle, definition: def.handle, insert: { x: 1, y: 2, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: 0, flags: 2, contrast: 50, fade: 0, clipBoundary: [] } as unknown as Entity;
    ms.entities.push(u);
    doc.entityIndex.set(u.handle, u);
  }
  doc.header.set('$HANDSEED', h());
  return doc;
}

describe('726차 ① 그 판보다 새 나선(R2007)·메시(R2010)·밑그림(PDF R2010·DWF·DGN R2007)·호 길이/꺾기 반지름 치수(R2004) — DWG도 DXF처럼 스플라인·폴리페이스 메시·뺌·그림 블록 참조로(같은 결과·같은 저장 전 확인)', () => {
  /** 넷의 자리(핸들)에 다시 읽은 종류, 밑그림 정의 수 */
  const NEW_KIND = (e: Entity): boolean => (e.type === 'SPLINE' && !!e.helix) || e.type === 'MESH' || e.type.endsWith('UNDERLAY') || (e.type === 'DIMENSION' && !!e.subtype);
  const kindOf = (e: Entity | undefined): string => {
    if (!e) return '없음';
    if (e.type === 'SPLINE') return e.helix ? 'HELIX' : 'SPLINE';
    if (e.type === 'POLYLINE') return `POLYLINE(${e.kind} ${e.mCount}·${e.nCount})`;
    if (e.type === 'INSERT') return `INSERT(${e.block})`;
    if (e.type === 'DIMENSION') return e.subtype ?? 'DIMENSION';
    return e.type;
  };
  const CODES = ['entity.dimension_as_insert', 'entity.dimension_dropped', 'entity.underlay_dropped', 'entity.mesh_as_polyface', 'entity.invalid_dropped'];
  const shape = (src: CadDocument, w: { data: Uint8Array; warnings: ReadWarning[] }) => {
    const back = readCadFile(w.data);
    expect(back.warnings, '읽기 경고').toEqual([]);
    const ms = back.blocks.get(MODEL_SPACE)!.entities;
    const values = (w.warnings.find((x) => x.code === VALUES)?.detail as { types?: Record<string, number> } | undefined)?.types ?? {};
    const objects = (w.warnings.find((x) => x.code === OBJECTS)?.detail as { types?: Record<string, number> } | undefined)?.types ?? {};
    return {
      at: src.blocks.get(MODEL_SPACE)!.entities.filter(NEW_KIND).map((e) => `${e.handle} ${kindOf(ms.find((x) => x.handle === e.handle))}`),
      defs: [...back.objects.values()].filter((o) => /^(PDF|DWF|DGN)DEFINITION$/.test(o.type)).map((o) => o.type).sort(),
      // 저장 전 확인 줄(바꾸거나 뺀 도형)과 판별 손실의 나선·밑그림 정의
      lines: saveLossLines(saveLosses(w.warnings.filter((x) => CODES.includes(x.code)))).sort(),
      helix: values['나선(스플라인으로)'] ?? 0,
      defsDropped: Object.entries(objects).filter(([k]) => /DEFINITION$/.test(k)).sort(),
    };
  };
  it.each([1032, 1027, 1024, 1018, 1015])('AC%s — DWG와 DXF가 같다', (ver) => {
    for (const make of [() => fullDocument().doc, underlayDocument]) {
      const got = (['dwg', 'dxf'] as const).map((ext) => {
        const doc = make();
        return shape(doc, writeAs(doc, { ext, ver }));
      });
      expect(got[0], `AC${ver}`).toEqual(got[1]);
      // 그 판에 있으면 그대로
      const src = make().blocks.get(MODEL_SPACE)!.entities.filter(NEW_KIND);
      const since = (e: Entity): number => (e.type === 'DIMENSION' ? 1018 : e.type === 'SPLINE' || e.type === 'DWFUNDERLAY' || e.type === 'DGNUNDERLAY' ? 1021 : 1024);
      expect(got[0]!.at.filter((x, i) => ver >= since(src[i]!) && x !== `${src[i]!.handle} ${kindOf(src[i])}`), `AC${ver}`).toEqual([]);
    }
  });

  it('DWG R2004·R2000: 나선은 스플라인, 메시는 폴리페이스 메시(정점 5·면 4), 밑그림 셋과 정의는 빼고 알리며, R2000은 호 길이·꺾기 반지름 치수를 그 그림 블록 참조로', () => {
    for (const ver of [1018, 1015]) {
      const full = fullDocument();
      const hs = new Map([...full.label].map(([h, n]) => [n, h]));
      const dims = ['치수(호 길이)', '치수(꺾기 반지름)'].map((n) => full.doc.entityIndex.get(hs.get(n)!) as Extract<Entity, { type: 'DIMENSION' }>);
      const w = writeDwg(full.doc, { version: `AC${ver}` as never });
      const ms = readCadFile(w.data).blocks.get(MODEL_SPACE)!.entities;
      const at = (h: string | undefined) => kindOf(ms.find((x) => x.handle === h));
      expect(['나선', '메시', 'PDF 언더레이'].map((n) => at(hs.get(n))), `AC${ver}`).toEqual(['SPLINE', 'POLYLINE(polyface 5·4)', '없음']);
      expect(dims.map((d) => at(d.handle)), `AC${ver}`).toEqual(ver === 1015 ? dims.map((d) => `INSERT(${d.block})`) : ['ARC_DIMENSION', 'LARGE_RADIAL_DIMENSION']);
      const lines = saveLossLines(saveLosses(w.warnings));
      expect(lines.filter((l) => /치수 종류|밑그림|MESH|DEFINITION/.test(l)).sort(), `AC${ver}`).toEqual([
        ...(ver === 1015 ? ['이 버전에 없는 치수 종류를 치수 그림 블록의 삽입으로 썼습니다. (2): ARC_DIMENSION, LARGE_RADIAL_DIMENSION'] : []),
        '이 버전에 없거나 정의가 없는 밑그림을 쓰지 않았습니다. (1): PDFUNDERLAY',
        '이 버전에 없는 MESH를 폴리페이스 메시로 썼습니다. (1)',
        `${OBJECTS_DROPPED} (2): MLEADERSTYLE, PDFDEFINITION`,
      ].sort());
      expect(lines.some((l) => l.startsWith(VALUES_DROPPED) && l.includes('나선(스플라인으로) 1')), `AC${ver}`).toBe(true);
      const u = writeDwg(underlayDocument(), { version: `AC${ver}` as never });
      const ub = readCadFile(u.data);
      expect(ub.blocks.get(MODEL_SPACE)!.entities.filter((e) => e.type.endsWith('UNDERLAY'))).toEqual([]);
      expect([...ub.objects.values()].filter((o) => o.type.endsWith('DEFINITION'))).toEqual([]);
      expect(saveLossLines(saveLosses(u.warnings)).sort(), `AC${ver}`).toEqual([
        '이 버전에 없거나 정의가 없는 밑그림을 쓰지 않았습니다. (3): PDFUNDERLAY, DWFUNDERLAY, DGNUNDERLAY',
        `${OBJECTS_DROPPED} (3): PDFDEFINITION, DWFDEFINITION, DGNDEFINITION`,
      ].sort());
    }
  });

  it('가드 — R2010 뒤 DWG는 전처럼 나선·메시·밑그림·치수를 그대로 쓰고 묻지 않는다', () => {
    for (const ver of [1032, 1027, 1024]) {
      const w = writeDwg(underlayDocument(), { version: `AC${ver}` as never });
      expect(readCadFile(w.data).blocks.get(MODEL_SPACE)!.entities.map((e) => e.type), `AC${ver}`).toEqual(['PDFUNDERLAY', 'DWFUNDERLAY', 'DGNUNDERLAY']);
      expect(saveLossLines(saveLosses(w.warnings)), `AC${ver}`).toEqual([]);
    }
  });
});

describe('726차 ② R2004·R2000 DWG — 같은 판의 원본 본문(AutoCAD가 쓴 그림 포함)이 그대로인 나선·메시·밑그림·치수는 바꾸지 않고 밑그림 정의도 둔다', () => {
  it('R2004: 원본 본문 나선·메시·PDF 밑그림은 그대로(PDF 정의도 — 저장 전 확인에 묻지 않는다), 없으면 바꾸거나 뺀다', () => {
    const full = fullDocument();
    const hs = new Map([...full.label].map(([h, n]) => [n, h]));
    const pick = ['나선', '메시', 'PDF 언더레이'].map((n) => full.doc.entityIndex.get(hs.get(n)!)!);
    for (const e of pick) asRead(e, 1018);
    const p = planOf(full.doc, 1018);
    expect(pick.map((e) => [e.type, !!p.ents.find((x) => x.e.handle === e.handle)?.raw])).toEqual([['SPLINE', true], ['MESH', true], ['PDFUNDERLAY', true]]);
    expect(p.objects.filter((t) => t === 'PDFDEFINITION')).toHaveLength(1);
    const lines = saveLossLines(saveLosses(versionLosses(full.doc, 'dwg', 1018)));
    // 판별 손실은 원본 본문이 있으면 세지 않는다(쓰기와 같은 판단 — 고쳤는지는 보지 않는다)
    expect(lines.filter((l) => /나선|PDFDEFINITION/.test(l))).toEqual([]);
    const q = planOf(fullDocument().doc, 1018);
    expect(q.ents.filter((x) => x.e.type === 'MESH' || x.e.type === 'PDFUNDERLAY' || (x.e.type === 'SPLINE' && x.e.helix))).toEqual([]);
    expect(q.objects.filter((t) => t === 'PDFDEFINITION')).toEqual([]);
  });
  it('R2000: 원본 본문 호 길이 치수는 그대로, 없으면 그림 블록 참조로', () => {
    const full = fullDocument();
    const h = [...full.label].find(([, n]) => n === '치수(호 길이)')![0];
    asRead(full.doc.entityIndex.get(h)!, 1015);
    const at = (doc: CadDocument) => planOf(doc, 1015).ents.find((x) => x.e.handle === h)!;
    expect([at(full.doc).e.type, !!at(full.doc).raw]).toEqual(['DIMENSION', true]);
    expect([at(fullDocument().doc).e.type, !!at(fullDocument().doc).raw]).toEqual(['INSERT', false]);
  });
});

// ---------------------------------------------------------------------------
// 727차
// ---------------------------------------------------------------------------

/** 그 판보다 새 종류의 이름(나선·호 길이/꺾기 반지름 치수는 모델 종류가 SPLINE·DIMENSION) */
const kind727 = (e: Entity | undefined): string => {
  if (!e) return '없음';
  if (e.type === 'SPLINE') return e.helix ? 'HELIX' : 'SPLINE';
  if (e.type === 'DIMENSION') return e.subtype ?? 'DIMENSION';
  if (e.type === 'POLYLINE') return `POLYLINE(${e.kind})`;
  return e.type;
};
/** 저장 전 확인에서 그 판보다 새 종류·그 스타일·정의를 바꾸거나 뺀다는 줄 */
const NEWER_LINES = /MULTILEADER|ACAD_TABLE|MESH|밑그림|치수 종류|나선|MLEADERSTYLE|TABLESTYLE|DEFINITION/;

describe('727차 ① AutoCAD가 쓴 꼴의 R2004·R2000 DXF(그 판보다 새 종류 + 프록시 그림) — 같은 판 DXF로 저장하면 원본 태그·그림 그대로(스타일·정의도 둔다), 저장 전 확인에 묻지 않는다', () => {
  it.each([1018, 1015])('AC%s', (ver) => {
    const doc = readCadFile(autocadOldDxf(fullDocument().doc, ver));
    expect(doc.warnings, '읽기 경고').toEqual([]);
    const kept = doc.blocks.get(MODEL_SPACE)!.entities.filter((e) => e.dxfRaw);
    // 리더는 그 판보다 새 종류만 원본 태그와 그림을 남긴다(R2000은 호 길이·꺾기 반지름 치수도)
    expect(kept.map(kind727).sort()).toEqual(['HELIX', 'MESH', 'MULTILEADER', 'MULTILEADER', 'PDFUNDERLAY', ...(ver === 1015 ? ['ARC_DIMENSION', 'LARGE_RADIAL_DIMENSION'] : [])].sort());
    // 엔진 워커는 연 문서로 장면을 만든 뒤 그 문서로 저장한다 — 장면 만들기가 도형 값을 바꾸지 않아 원본 태그를 그대로 쓴다
    new SceneBuilder(doc, { text: new TextEngine(null) }).build(MODEL_SPACE);
    expect(kept.filter((e) => !dxfRawFor(e, ver)).map(kind727)).toEqual([]);
    const w = writeDxf(doc, { version: `AC${ver}` as never });
    expect(saveLossLines(saveLosses(w.warnings)).filter((l) => NEWER_LINES.test(l))).toEqual([]);
    const back = readCadFile(w.data);
    expect(back.warnings, '다시 읽은 경고').toEqual([]);
    const ms = back.blocks.get(MODEL_SPACE)!.entities;
    for (const e of kept) {
      const b = ms.find((x) => x.handle === e.handle);
      expect(kind727(b), e.handle).toBe(kind727(e));
      expect(b!.dxfRaw?.tags, `${kind727(e)} 원본 태그`).toEqual(e.dxfRaw!.tags);
      expect(Buffer.from(b!.dxfRaw!.graphics!).toString('hex').toUpperCase(), `${kind727(e)} 프록시 그림`).toBe(PROXY_GFX);
    }
    expect([...back.objects.values()].filter((o) => /^(MLEADERSTYLE|PDFDEFINITION)$/.test(o.type)).map((o) => o.type).sort()).toEqual(['MLEADERSTYLE', 'MLEADERSTYLE', 'PDFDEFINITION']);
    // 판별 손실(저장 전 확인)도 원본 그대로인 것은 세지 않는다
    const lines = saveLossLines(saveLosses(versionLosses(doc, 'dxf', ver)));
    expect(lines.filter((l) => /나선|MLEADERSTYLE|PDFDEFINITION/.test(l))).toEqual([]);
  });

  it('R2000: 표도 원본 태그 그대로(테이블 스타일도) — 전에는 표 그림 블록의 블록 참조로 바꿨다', () => {
    const doc = readCadFile(autocadOldDxf(tableFieldDocument().doc, 1015));
    const w = writeDxf(doc, { version: 'AC1015' });
    expect(saveLossLines(saveLosses(w.warnings)).filter((l) => NEWER_LINES.test(l))).toEqual([]);
    const back = readCadFile(w.data);
    expect(back.blocks.get(MODEL_SPACE)!.entities.map((e) => e.type).sort()).toEqual(['ACAD_TABLE', 'MTEXT', 'TEXT']);
    expect([...back.objects.values()].filter((o) => o.type === 'TABLESTYLE')).toHaveLength(2);
  });
});

describe('727차 ① 가드 — 고치거나 복사한 것·다른 판·DWG로는 전처럼 그 판에 있는 꼴로 바꾸고 알린다', () => {
  const read = (ver: number) => {
    const doc = readCadFile(autocadOldDxf(fullDocument().doc, ver));
    const session = new EditSession(doc, () => {});
    const mls = doc.blocks.get(MODEL_SPACE)!.entities.filter((e) => e.type === 'MULTILEADER');
    return { doc, session, mls };
  };
  const exploded = (w: { warnings: ReadWarning[] }) => w.warnings.find((x) => x.code === 'entity.mleader_exploded')?.count ?? 0;
  const multileaders = (w: { data: Uint8Array }) => readCadFile(w.data).blocks.get(MODEL_SPACE)!.entities.filter((e) => e.type === 'MULTILEADER').length;

  it('R2004: 색을 고친 다중 지시선 하나는 나누고(그 판의 꼴), 고치지 않은 하나는 그대로 — 스타일은 둔다', () => {
    const { doc, session, mls } = read(1018);
    session.commit({ label: 'CHPROP', ops: [{ kind: 'modify', block: MODEL_SPACE, before: mls[0]!, after: { ...mls[0]!, color: { aci: 3 } } }] });
    const w = writeDxf(doc, { version: 'AC1018' });
    expect([exploded(w), multileaders(w)]).toEqual([1, 1]);
    expect([...readCadFile(w.data).objects.values()].filter((o) => o.type === 'MLEADERSTYLE')).toHaveLength(2);
  });

  it('R2004: 옮긴(값을 고친) 것과 복사한 것(새 핸들)도 나눈다', () => {
    const { doc, session, mls } = read(1018);
    const m = mls[0]! as Extract<Entity, { type: 'MULTILEADER' }>;
    const copy = { ...mls[1]!, handle: session.newHandle() };
    session.commit({
      label: 'MOVE·COPY',
      ops: [
        { kind: 'modify', block: MODEL_SPACE, before: m, after: { ...m, context: { ...m.context, contentBase: { ...m.context.contentBase, x: m.context.contentBase.x + 1 } } } },
        { kind: 'add', block: MODEL_SPACE, entity: copy },
      ],
    });
    const w = writeDxf(doc, { version: 'AC1018' });
    expect([exploded(w), multileaders(w)]).toEqual([2, 1]);
  });

  it('다른 판 DXF(R2004 → R2000)·같은 판 DWG로는 전처럼 나누고 알린다(원본 태그는 그 판 DXF의 것)', () => {
    const a = writeDxf(read(1018).doc, { version: 'AC1015' });
    expect([exploded(a), multileaders(a)]).toEqual([2, 0]);
    const b = writeDwg(read(1018).doc, { version: 'AC1018' });
    expect([exploded(b), multileaders(b)]).toEqual([2, 0]);
  });
});

describe('727차 ② 통째로 빠지는 도형의 값(트루컬러·투명도·선가중치 …)을 「객체는 남습니다」 줄에 한 번 더 세지 않는다', () => {
  /** 밑그림 셋에 트루컬러·투명도 */
  const colored = (): CadDocument => {
    const doc = underlayDocument();
    for (const e of doc.blocks.get(MODEL_SPACE)!.entities) Object.assign(e, { color: { aci: 1, rgb: 0x123456 }, transparency: 50 });
    return doc;
  };
  const valuesOf = (warnings: ReadWarning[]) => (warnings.find((x) => x.code === VALUES)?.detail as { types?: Record<string, number> } | undefined)?.types ?? {};

  it.each(['dxf', 'dwg'] as const)('R2000 %s: 밑그림 셋을 빼면(밑그림 줄이 알린다) 그 트루컬러·투명도는 세지 않는다', (ext) => {
    const w = writeAs(colored(), { ext, ver: 1015 });
    expect(w.warnings.find((x) => x.code === 'entity.underlay_dropped')?.count).toBe(3);
    expect(valuesOf(w.warnings)).toEqual({});
  });

  it('R12 DXF: 빠지는 구성선의 선가중치·선종류 축척·투명도·트루컬러는 세지 않고, 남는 선의 것은 센다', () => {
    const doc = createNewDocument('metric');
    const ms = doc.blocks.get(MODEL_SPACE)!;
    const props = { ...entityDefaults(), color: { aci: 1, rgb: 0x123456 }, transparency: 50, lineweight: 35, ltscale: 2 };
    const p = (x: number, y: number) => ({ x, y, z: 0 });
    ms.entities.push({ ...props, type: 'XLINE', handle: 'A001', base: p(0, 0), direction: p(1, 0) } as Entity);
    const w = writeDxf(doc, { version: 'AC1009' });
    expect(w.warnings.find((x) => x.code === 'r12.unsupported')?.count).toBe(1);
    expect(valuesOf(w.warnings)).toEqual({});
    ms.entities.push({ ...props, type: 'LINE', handle: 'A002', start: p(0, 0), end: p(1, 1) } as Entity);
    expect(valuesOf(writeDxf(doc, { version: 'AC1009' }).warnings)).toEqual({ 투명도: 1, 트루컬러: 1, 선가중치: 1, '객체 선종류 축척': 1 });
  });

  it('가드 — 같은 판 원본 태그로 남는 R2000 DXF의 밑그림은 그 트루컬러를 센다(밑그림은 남고 그 판에 트루컬러 자리가 없다)', () => {
    const doc = readCadFile(autocadOldDxf(colored(), 1015));
    const w = writeDxf(doc, { version: 'AC1015' });
    expect(w.warnings.find((x) => x.code === 'entity.underlay_dropped')).toBeUndefined();
    expect(valuesOf(w.warnings)).toEqual({ 투명도: 3, 트루컬러: 3 });
  });
});

describe('728차 ① 쓰기가 실제로 통째로 뺀 도형의 값은 「객체는 남습니다」 줄에 세지 않는다(DXF — 손으로 옮긴 R12 종류 표 대신 쓰기가 뺀 것)', () => {
  const valuesOf = (warnings: ReadWarning[]) => (warnings.find((x) => x.code === VALUES)?.detail as { types?: Record<string, number> } | undefined)?.types ?? {};
  const p = (x: number, y: number, z = 0) => ({ x, y, z });
  const props = () => ({ ...entityDefaults(), color: { aci: 1, rgb: 0x123456 }, transparency: 50, lineweight: 35, ltscale: 2 });
  /** 쓰기가 통째로 빼는 것(그 판·까닭): 그림·와이어가 없는 ACIS, 그림 없는 모르는 객체, 이름 모르는 쉐이프, 모양이 잘못된 타원, 그림 블록 없는 표, 정의 없는 이미지 */
  const DROPPED: Record<string, () => Entity> = {
    '3DSOLID': () => ({ ...props(), type: '3DSOLID' }) as Entity,
    REGION: () => ({ ...props(), type: 'REGION' }) as Entity,
    BODY: () => ({ ...props(), type: 'BODY' }) as Entity,
    SURFACE: () => ({ ...props(), type: 'SURFACE' }) as Entity,
    'UNKNOWN(그림 없음)': () => ({ ...props(), type: 'UNKNOWN', originalType: 'ACME_THING' }) as Entity,
    'SHAPE(이름 없음)': () => ({ ...props(), type: 'SHAPE', insert: p(0, 0), size: 1, name: '', rotation: 0, widthFactor: 1, oblique: 0 }) as Entity,
    'ELLIPSE(축 0)': () => ({ ...props(), type: 'ELLIPSE', center: p(0, 0), majorAxis: p(0, 0), ratio: 0.5, startParam: 0, endParam: Math.PI * 2 }) as Entity,
    // 732차: 행·열이 있는 표는 쓰기가 셀 자료로 그림 블록을 지어 쓴다(io/dimblock.ts) — 통째로 빼는 것은 행·열도 없는 표
    'ACAD_TABLE(그림 블록·행·열 없음)': () => ({ ...props(), type: 'ACAD_TABLE', block: '', insert: p(0, 0), direction: p(1, 0), scale: p(1, 1, 1), rotation: 0, rows: 0, columns: 0, rowHeights: [], columnWidths: [] }) as unknown as Entity,
    'IMAGE(정의 없음)': () => ({ ...props(), type: 'IMAGE', insert: p(0, 0), u: p(1, 0), v: p(0, 1), size: { x: 10, y: 10 }, flags: 7, clip: false, brightness: 50, contrast: 50, fade: 0, clipBoundary: [] }) as unknown as Entity,
  };
  const docWith = (e: Entity, key = MODEL_SPACE): CadDocument => {
    const doc = createNewDocument('metric');
    e.handle = 'A728';
    if (!doc.blocks.has(key)) doc.blocks.set(key, { name: '*Paper_Space0', handle: '', recordHandle: '', basePoint: p(0, 0), flags: 0, entities: [] });
    doc.blocks.get(key)!.entities.push(e);
    doc.entityIndex.set(e.handle, e);
    return doc;
  };
  const cases = Object.keys(DROPPED).flatMap((kind) => [1009, 1015].map((ver) => [kind, ver] as const));

  it.each(cases)('%s — DXF AC%s: 다시 읽으면 없고, 빠짐 줄만 있다', (kind, ver) => {
    const w = writeDxf(docWith(DROPPED[kind]!()), { version: `AC${ver}` as never });
    expect(readCadFile(w.data).blocks.get(MODEL_SPACE)!.entities.map((e) => e.type)).toEqual([]);
    expect(saveLosses(w.warnings).filter((l) => !l.converted).length, '빠짐 줄').toBe(1);
    // 전에는 R12 3DSOLID에 「투명도 1, 트루컬러 1, 선가중치 1, 객체 선종류 축척 1」, R2000에 「투명도 1, 트루컬러 1」을 함께 셌다
    expect(valuesOf(w.warnings)).toEqual({});
  });

  it('R12 DXF: 쓰지 않는 둘째 배치의 선은 배치 줄이 알리고 그 값은 세지 않는다', () => {
    const w = writeDxf(docWith({ ...props(), type: 'LINE', start: p(0, 0), end: p(1, 1) } as Entity, '*PAPER_SPACE0'), { version: 'AC1009' });
    expect(saveLossLines(saveLosses(w.warnings))).toEqual(['R12에는 배치가 하나뿐이라 다른 배치를 쓰지 않았습니다. (1): *Paper_Space0']);
    expect(valuesOf(w.warnings)).toEqual({});
  });

  it.each([1009, 1015])('가드 — DXF AC%s: 남는 선과 와이어로 남는 ACIS는 그 값을 센다', (ver) => {
    const doc = docWith({ ...props(), type: 'LINE', start: p(0, 0), end: p(1, 1) } as Entity);
    const solid = { ...props(), type: '3DSOLID', handle: 'A729', wires: [[p(0, 0), p(5, 0)]] } as Entity;
    doc.blocks.get(MODEL_SPACE)!.entities.push(solid);
    doc.entityIndex.set(solid.handle, solid);
    const w = writeDxf(doc, { version: `AC${ver}` as never });
    expect(w.warnings.find((x) => x.code === 'entity.acis_as_wires')).toBeDefined();
    expect(valuesOf(w.warnings)).toEqual(ver === 1009 ? { 투명도: 2, 트루컬러: 2, 선가중치: 2, '객체 선종류 축척': 2 } : { 투명도: 2, 트루컬러: 2 });
  });
});

describe('729차 ①② DWG R2000·R2004도 쓰기가 실제로 통째로 뺀 도형(계획·도형 쓰기 뒤)의 값은 「객체는 남습니다」에 세지 않고, 쓰지 못해 뺀 도형은 저장 전 확인에 보인다', () => {
  const valuesOf = (warnings: ReadWarning[]) => (warnings.find((x) => x.code === VALUES)?.detail as { types?: Record<string, number> } | undefined)?.types ?? {};
  const p = (x: number, y: number, z = 0) => ({ x, y, z });
  const props = () => ({ ...entityDefaults(), color: { aci: 1, rgb: 0x123456 }, transparency: 50, lineweight: 35, ltscale: 2 });
  /** DWG 쓰기가 계획에서 통째로 빼는 것(dwg.write_entity_dropped): 그림·와이어가 없는 ACIS, 그림 없는 모르는 객체, 그림 블록 없는 표 */
  const DROPPED: Record<string, () => Entity> = {
    '3DSOLID': () => ({ ...props(), type: '3DSOLID' }) as Entity,
    REGION: () => ({ ...props(), type: 'REGION' }) as Entity,
    BODY: () => ({ ...props(), type: 'BODY' }) as Entity,
    SURFACE: () => ({ ...props(), type: 'SURFACE' }) as Entity,
    'UNKNOWN(그림 없음)': () => ({ ...props(), type: 'UNKNOWN', originalType: 'ACME_THING' }) as Entity,
    // 732차: 행·열이 있는 표는 쓰기가 셀 자료로 그림 블록을 지어 쓴다(io/dimblock.ts) — 통째로 빼는 것은 행·열도 없는 표
    'ACAD_TABLE(그림 블록·행·열 없음)': () => ({ ...props(), type: 'ACAD_TABLE', block: '', insert: p(0, 0), direction: p(1, 0), scale: p(1, 1, 1), rotation: 0, rows: 0, columns: 0, rowHeights: [], columnWidths: [] }) as unknown as Entity,
  };
  /**
   * 칸이 빠진 이미지(728차가 「정의 없는 이미지」로 둔 표본 — u·v·size·flags 이름이 모델과 달라 uVector·imageSize가 없다): DWG 쓰기가 본문을 쓰다 실패해 뺀다(dwg.write_entity_failed).
   * 바른 칸의 정의 없는 이미지는 DWG 쓰기가 그대로 쓰고 다시 읽어도 남는다(729차 셈)
   */
  const brokenImage = (): Entity => ({ ...props(), type: 'IMAGE', insert: p(0, 0), u: p(1, 0), v: p(0, 1), size: { x: 10, y: 10 }, flags: 7, clipping: true, clipInverted: true, brightness: 50, contrast: 50, fade: 0, clipBoundaryType: 1, clipBoundary: [] }) as unknown as Entity;
  const docWith = (...es: Entity[]): CadDocument => {
    const doc = createNewDocument('metric');
    es.forEach((e, i) => {
      e.handle = (0xa729 + i).toString(16).toUpperCase();
      doc.blocks.get(MODEL_SPACE)!.entities.push(e);
      doc.entityIndex.set(e.handle, e);
    });
    return doc;
  };
  const model = (data: Uint8Array) => readCadFile(data).blocks.get(MODEL_SPACE)!.entities.map((e) => e.type);

  it.each(Object.keys(DROPPED).flatMap((kind) => [1015, 1018].map((ver) => [kind, ver] as const)))('%s — DWG AC%s: 다시 읽으면 없고, 빠짐 줄만 있다', (kind, ver) => {
    const w = writeDwg(docWith(DROPPED[kind]!()), { version: `AC${ver}` as never });
    expect(model(w.data)).toEqual([]);
    expect(saveLosses(w.warnings).filter((l) => !l.converted).length, '빠짐 줄').toBe(1);
    // 전에는 R2000에 「투명도 1」을 함께 셌다(쓰기 전에 세어 쓰기가 뺄지 몰랐다)
    expect(valuesOf(w.warnings)).toEqual({});
  });

  it.each([1015, 1018, 1032])('DWG AC%s: 쓰지 못해 뺀 도형은 「도형을 쓰지 못해 뺐습니다」로 저장 전 확인에 보이고 그 값(투명도·뒤집은 자르기)은 세지 않는다', (ver) => {
    // 730차: 정의 없는 이미지는 쓰기 전에 「IMAGEDEF가 없거나」로 빠지므로(io/dxf/wconvert.ts unwritable) 정의를 붙여 부착한 이미지의 칸 이름만 틀리게 한다
    const doc = docWith({ ...props(), type: 'LINE', start: p(0, 0), end: p(1, 1) } as Entity);
    let seq = 0xb729;
    const { handle: _h, ...base } = props();
    const r = imageAttachOps(doc, { fileName: 'pic.png', widthPx: 10, heightPx: 10, space: MODEL_SPACE, insert: p(0, 0), width: 10, rotation: 0, props: base }, () => (seq++).toString(16).toUpperCase());
    applyOps(doc, r.ops);
    const img = doc.entityIndex.get(r.image.handle) as unknown as Record<string, unknown>;
    for (const k of ['uVector', 'vVector', 'imageSize', 'displayFlags']) delete img[k];
    Object.assign(img, { ...(brokenImage() as unknown as Record<string, unknown>), handle: img.handle, owner: img.owner, imageDef: img.imageDef, imageDefReactor: img.imageDefReactor });
    const w = writeDwg(doc, { version: `AC${ver}` as never });
    expect(model(w.data)).toEqual(['LINE']);
    const lines = saveLossLines(saveLosses(w.warnings));
    // 전에는 확인에 없고 저장 뒤 「참고:」로만 적었다. R2000은 「투명도 2, 뒤집은 자르기(보통 자르기로) 1」, R2004는 「뒤집은 자르기 1」을 셌다
    expect(lines.filter((l) => !l.startsWith('이 형식·버전에 자리가 없는 값'))).toEqual(['도형을 쓰지 못해 뺐습니다. (1)']);
    expect(valuesOf(w.warnings)).toEqual(ver === 1015 ? { 투명도: 1 } : {});
  });

  it('가드 — DWG AC1015: 남는 선·와이어로 남는 ACIS·바른 칸의 이미지는 그 값을 센다', () => {
    const solid = { ...props(), type: '3DSOLID', wires: [[p(0, 0), p(5, 0)]] } as Entity;
    const doc = docWith({ ...props(), type: 'LINE', start: p(0, 0), end: p(1, 1) } as Entity, solid);
    // 730차: 정의 없는 이미지는 DWG도 DXF처럼 뺀다 — 남는 이미지는 정의를 붙여 부착한다
    let seq = 0xb729;
    const { handle: _h, ...base } = props();
    applyOps(doc, imageAttachOps(doc, { fileName: 'pic.png', widthPx: 10, heightPx: 10, space: MODEL_SPACE, insert: p(0, 0), width: 10, rotation: 0, props: base }, () => (seq++).toString(16).toUpperCase()).ops);
    const w = writeDwg(doc, { version: 'AC1015' });
    expect(model(w.data).sort()).toEqual(['IMAGE', 'LINE', 'POLYLINE']);
    expect(w.warnings.find((x) => x.code === 'entity.acis_as_wires')).toBeDefined();
    expect(valuesOf(w.warnings)).toEqual({ 투명도: 3 });
  });
});

describe('729차 ③ 놓을 수 없는 원호 정렬 문자를 뺄 때(arctext.dropped) 저장 전 확인에 보이고 그 값은 세지 않는다', () => {
  const valuesOf = (warnings: ReadWarning[]) => (warnings.find((x) => x.code === VALUES)?.detail as { types?: Record<string, number> } | undefined)?.types ?? {};
  /** 원호 정렬 문자(트루컬러·투명도·선가중치·선종류 축척). 왼쪽·오른쪽 간격띄우기가 호를 다 차지하면 놓을 수 없다 */
  const arcText = (offset: number): CadDocument => {
    const doc = createNewDocument('metric');
    const e = {
      ...entityDefaults(),
      ...arcTextDefaults(),
      color: { aci: 1, rgb: 0x123456 },
      transparency: 50,
      lineweight: 35,
      ltscale: 2,
      type: 'ARCALIGNEDTEXT',
      handle: 'A729',
      text: 'ABC',
      center: { x: 0, y: 0, z: 0 },
      radius: 10,
      startAngle: 0,
      endAngle: Math.PI,
      style: 'Standard',
      height: 1,
      alignment: 4,
      leftOffset: offset,
      rightOffset: offset,
    } as unknown as Entity;
    doc.blocks.get(MODEL_SPACE)!.entities.push(e);
    doc.entityIndex.set(e.handle, e);
    return doc;
  };

  it.each(FORMATS)('$ext AC$ver: 다시 읽으면 없고, 저장 전 확인에 빠짐 줄 하나만', (f) => {
    const w = writeAs(arcText(20), f);
    expect(readCadFile(w.data).blocks.get(MODEL_SPACE)!.entities).toEqual([]);
    // 전에는 확인에 없고(저장 뒤 「참고:」로만) R2000·R12에서는 뺀 문자의 투명도·트루컬러 …를 「객체는 남습니다」에 셌다
    expect(saveLossLines(saveLosses(w.warnings))).toEqual(['배치할 수 없는 원호 정렬 문자를 쓰지 않았습니다. (1)']);
    expect(valuesOf(w.warnings)).toEqual({});
  });

  it.each([dxf, dwg].map((x) => FORMATS.find((f) => x(f) && f.ver === 1015)!))('가드 — $ext AC$ver: 놓을 수 있는 원호 정렬 문자는 블록 참조로 남아 그 값을 센다', (f) => {
    const w = writeAs(arcText(0), f);
    expect(readCadFile(w.data).blocks.get(MODEL_SPACE)!.entities.map((e) => e.type)).toEqual(['ARCALIGNEDTEXT']);
    expect(saveLosses(w.warnings)).toHaveLength(1);
    expect(valuesOf(w.warnings)).toEqual(dxf(f) ? { 투명도: 1, 트루컬러: 1 } : { 투명도: 1 });
  });
});

describe('730차 ① 어느 형식으로도 그대로 쓸 수 없는 도형(모양이 잘못된 객체·이름도 번호도 모르는 쉐이프·정의 없는 이미지·밑그림·그림 블록 이름이 없는 표) — DWG도 DXF처럼 빼고 같은 줄 하나로 알린다', () => {
  const valuesOf = (warnings: ReadWarning[]) => (warnings.find((x) => x.code === VALUES)?.detail as { types?: Record<string, number> } | undefined)?.types ?? {};
  const p = (x: number, y: number, z = 0) => ({ x, y, z });
  const props = () => ({ ...entityDefaults(), color: { aci: 1, rgb: 0x123456 }, transparency: 50, lineweight: 35, ltscale: 2 });
  const INVALID = '모양이 잘못된 객체를 쓰지 않았습니다. (1): ';
  const UNDERLAY = '이 버전에 없거나 정의가 없는 밑그림을 쓰지 않았습니다. (1): ';
  const image = (imageDef?: string) =>
    ({ ...props(), type: 'IMAGE', imageDef, insert: p(0, 0), uVector: p(1, 0), vVector: p(0, 1), imageSize: { x: 10, y: 10 }, displayFlags: 7, clipping: false, brightness: 50, contrast: 50, fade: 0, clipBoundaryType: 1, clipBoundary: [{ x: -0.5, y: -0.5 }, { x: 9.5, y: 9.5 }] }) as unknown as Entity;
  const underlay = (type: string) => ({ ...props(), type, insert: p(1, 2), scale: p(1, 1, 1), rotation: 0, flags: 2, contrast: 50, fade: 0, clipBoundary: [] }) as unknown as Entity;
  const spline = (degree: number, ctrl: number[]) =>
    ({ ...props(), type: 'SPLINE', degree, flags: 8, knots: ctrl.length ? [0, 0, 1, 1] : [], controlVerts: new Float64Array(ctrl), fitVerts: new Float64Array(0), knotTolerance: 1e-10, controlTolerance: 1e-10, fitTolerance: 1e-10 }) as unknown as Entity;
  /** [도형, 저장 전 확인 줄(판마다)] — 전에는 DWG가 다섯 판 모두 그대로 썼다(정의 핸들 0·쉐이프 번호 0·차수 0 스플라인은 다시 읽지 못함), 표는 R2000 두 줄·DXF R2004 뒤는 블록 핸들 0으로 씀 */
  const KINDS: Record<string, [() => Entity, (ver: number) => string]> = {
    'ELLIPSE(축 0)': [() => ({ ...props(), type: 'ELLIPSE', center: p(0, 0), majorAxis: p(0, 0), ratio: 0.5, startParam: 0, endParam: Math.PI * 2 }) as Entity, () => `${INVALID}ELLIPSE`],
    'ELLIPSE(비 0)': [() => ({ ...props(), type: 'ELLIPSE', center: p(0, 0), majorAxis: p(5, 0), ratio: 0, startParam: 0, endParam: Math.PI * 2 }) as Entity, () => `${INVALID}ELLIPSE`],
    'SPLINE(차수 0)': [() => spline(0, [0, 0, 0, 1, 1, 0]), () => `${INVALID}SPLINE`],
    'SPLINE(점 없음)': [() => spline(3, []), () => `${INVALID}SPLINE`],
    'LEADER(점 하나)': [
      () => ({ ...props(), type: 'LEADER', dimStyle: 'Standard', verts: new Float64Array([0, 0, 0]), arrowHead: true, pathType: 0, creation: 3, hooklineDirection: 0, hookline: false, textHeight: 0, textWidth: 0 }) as unknown as Entity,
      () => `${INVALID}LEADER`,
    ],
    'MESH(빈)': [() => ({ ...props(), type: 'MESH', verts: new Float64Array(0), faceData: [], edgePairs: [], subdivision: 0 }) as unknown as Entity, () => `${INVALID}MESH`],
    'SHAPE(이름·번호 없음)': [() => ({ ...props(), type: 'SHAPE', insert: p(0, 0), size: 1, name: '', rotation: 0, widthFactor: 1, oblique: 0 }) as Entity, () => '쉐이프 이름을 몰라 SHAPE를 쓰지 않았습니다. (1)'],
    'IMAGE(정의 없음)': [() => image(), () => 'IMAGEDEF가 없거나 R12라 IMAGE를 쓰지 않았습니다. (1)'],
    'IMAGE(없는 정의 핸들)': [() => image('FFF0'), () => 'IMAGEDEF가 없거나 R12라 IMAGE를 쓰지 않았습니다. (1)'],
    'PDFUNDERLAY(정의 없음)': [() => underlay('PDFUNDERLAY'), () => `${UNDERLAY}PDFUNDERLAY`],
    'DWFUNDERLAY(정의 없음)': [() => underlay('DWFUNDERLAY'), () => `${UNDERLAY}DWFUNDERLAY`],
    // 732차: 행·열이 있는 표는 셀 자료로 그림 블록을 지어 쓴다(io/dimblock.ts — 아래 732차 ③) — 빼는 것은 그림을 지을 수 없는(행·열 없는) 표
    'ACAD_TABLE(그림 블록 이름·행·열 없음)': [
      () => ({ ...props(), type: 'ACAD_TABLE', block: '', insert: p(0, 0), direction: p(1, 0), scale: p(1, 1, 1), rotation: 0, rows: 0, columns: 0, rowHeights: [], columnWidths: [] }) as unknown as Entity,
      (ver) => (ver < 1018 ? '이 버전에 없는 표(ACAD_TABLE)에 그림 블록이 없어 쓰지 않았습니다. (1)' : '그림 블록이 없는 표(ACAD_TABLE)를 쓰지 않았습니다. (1)'),
    ],
  };
  const docWith = (...es: Entity[]): CadDocument => {
    const doc = createNewDocument('metric');
    es.forEach((e, i) => {
      e.handle = (0xa730 + i).toString(16).toUpperCase();
      doc.blocks.get(MODEL_SPACE)!.entities.push(e);
      doc.entityIndex.set(e.handle, e);
    });
    return doc;
  };
  const model = (data: Uint8Array) => readCadFile(data).blocks.get(MODEL_SPACE)!.entities.map((e) => e.type);

  it.each(Object.keys(KINDS).flatMap((kind) => FORMATS.map((f) => [kind, `${f.ext} AC${f.ver}`, f] as const)))('%s — %s: 다시 읽으면 없고, 저장 전 확인에 같은 줄 하나만, 그 값은 세지 않는다', (kind, _name, f) => {
    const [make, line] = KINDS[kind]!;
    const w = writeAs(docWith(make()), f);
    expect(model(w.data)).toEqual([]);
    expect(saveLossLines(saveLosses(w.warnings))).toEqual([line(f.ver)]);
    expect(valuesOf(w.warnings)).toEqual({});
  });

  it.each(FORMATS.filter(dwg))('$ext AC$ver: 둘이 섞여도 종류마다 한 줄, 남는 선은 그대로', (f) => {
    const w = writeAs(docWith(KINDS['ELLIPSE(축 0)']![0](), KINDS['SPLINE(차수 0)']![0](), { ...entityDefaults(), type: 'LINE', start: p(0, 0), end: p(1, 1) } as Entity), f);
    expect(model(w.data)).toEqual(['LINE']);
    expect(saveLossLines(saveLosses(w.warnings))).toEqual(['모양이 잘못된 객체를 쓰지 않았습니다. (2): ELLIPSE, SPLINE']);
  });

  it.each(FORMATS)('가드 — $ext AC$ver: 번호만 있는 쉐이프(DWG에서 읽은 것)는 R12 DXF만 빼고 그 번호로 쓴다', (f) => {
    const w = writeAs(docWith({ ...props(), type: 'SHAPE', insert: p(0, 0), size: 1, name: '', shapeNumber: 5, rotation: 0, widthFactor: 1, oblique: 0 } as Entity), f);
    const back = readCadFile(w.data).blocks.get(MODEL_SPACE)!.entities;
    expect(back.map((e) => (e.type === 'SHAPE' ? e.shapeNumber : e.type))).toEqual(r12(f) ? [] : [5]);
  });

  it.each(FORMATS)('가드 — $ext AC$ver: 없는 블록을 가리키는 표(이름은 있음)는 빼지 않고 그 이름으로 쓴다(R2004 뒤 표, 그 전 블록 참조 — 732차부터 그 블록에 셀 자료의 그림)', (f) => {
    const t = { ...(KINDS['ACAD_TABLE(그림 블록 이름·행·열 없음)']![0]() as TableEntity), rows: 1, columns: 1, rowHeights: [1], columnWidths: [1] };
    t.block = '*T99';
    const back = readCadFile(writeAs(docWith(t), f).data).blocks.get(MODEL_SPACE)!.entities;
    expect(back.map((e) => `${e.type} ${(e as { block?: string }).block}`)).toEqual([f.ver < 1018 ? 'INSERT *T99' : 'ACAD_TABLE *T99']);
  });

  it.each([1015, 1032])('가드 — DWG AC%s: 정의가 있는 이미지·밑그림은 그대로 쓴다', (ver) => {
    const doc = underlayDocument();
    let seq = 0xb730;
    const { handle: _h, ...base } = props();
    applyOps(doc, imageAttachOps(doc, { fileName: 'pic.png', widthPx: 10, heightPx: 10, space: MODEL_SPACE, insert: p(0, 0), width: 10, rotation: 0, props: base }, () => (seq++).toString(16).toUpperCase()).ops);
    const w = writeDwg(doc, { version: `AC${ver}` as never });
    // R2000에는 밑그림 셋이 그 판에 없어 빠진다(726차) — 정의가 없어서가 아니다
    expect(model(w.data).sort()).toEqual(ver === 1015 ? ['IMAGE'] : ['DGNUNDERLAY', 'DWFUNDERLAY', 'IMAGE', 'PDFUNDERLAY']);
    expect(w.warnings.find((x) => x.code === 'entity.image_dropped')).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// 731차
// ---------------------------------------------------------------------------

/** DXF 글(표 구역·도형 구역)로 읽은 도면 */
const dxfDoc = (tables: string[], ents: string[]): CadDocument =>
  readCadFile(new TextEncoder().encode([...(tables.length ? ['0', 'SECTION', '2', 'TABLES', ...tables, '0', 'ENDSEC'] : []), '0', 'SECTION', '2', 'ENTITIES', ...ents, '0', 'ENDSEC', '0', 'EOF', ''].join('\n')));
const modelOf = (data: Uint8Array): Entity[] => readCadFile(data).blocks.get(MODEL_SPACE)!.entities;

describe('731차 ① 이름만 있는 쉐이프(DXF에서 읽음) — DWG는 불러온 쉐이프 파일(SHX)에서 찾은 번호로 쓰고, 못 찾으면 묻고 뺀다(전에는 세 판 모두 번호 0, 줄 없음)', () => {
  /** 쉐이프 파일 하나: [번호, 이름] 마다 펜 내림 · 동쪽으로 1 · 북쪽으로 1 */
  const shxOf = (shapes: [number, string][]): Uint8Array => {
    const u16 = (v: number) => [v & 255, v >> 8];
    const defs = shapes.map(([, name]) => [...Array.from(name, (c) => c.charCodeAt(0)), 0, 0x01, 0x10, 0x14, 0x00]);
    const nums = shapes.map(([n]) => n);
    const head = Array.from('AutoCAD-86 shapes 1.0\r\n', (c) => c.charCodeAt(0));
    return new Uint8Array([...head, 0x1a, ...u16(Math.min(...nums)), ...u16(Math.max(...nums)), ...u16(shapes.length), ...shapes.flatMap(([n], i) => [...u16(n), ...u16(defs[i]!.length)]), ...defs.flat()]);
  };
  /** 쉐이프 파일 스타일 둘(A.shx 핸들 A1, B.shx 핸들 B1)과 이름만 있는 SHAPE 하나(DXF SHAPE에는 번호·스타일 칸이 없다) */
  const shapeDoc = (name: string): CadDocument =>
    dxfDoc(
      ['0', 'TABLE', '2', 'STYLE', '5', '3', '70', '3', ...['A1', 'B1'].flatMap((h) => ['0', 'STYLE', '5', h, '2', '', '70', '1', '40', '0', '41', '1', '50', '0', '71', '0', '42', '0.2', '3', `${h[0]}.shx`, '4', '']), '0', 'ENDTAB'],
      ['0', 'SHAPE', '5', 'C1', '8', '0', '62', '1', '10', '10', '20', '10', '30', '0', '40', '2', '2', name],
    );
  /** 불러온 SHX — A.shx에는 BOX731이 7번, B.shx에는 3번 */
  const loaded = (): TextEngine => {
    const lib = new ShxLibrary();
    lib.add('A.shx', shxOf([[5, 'OTHER'], [7, 'BOX731']]));
    lib.add('B.shx', shxOf([[3, 'box731']]));
    const t = new TextEngine(null);
    t.shx = lib;
    return t;
  };
  const write = (doc: CadDocument, f: Fmt, text?: TextEngine) => (dwg(f) ? writeDwg(doc, { version: `AC${f.ver}` as never, text }) : writeDxf(doc, { version: `AC${f.ver}` as never, text }));
  /** 다시 읽은 쉐이프: 이름·번호·그 스타일의 쉐이프 파일 */
  const shapes = (data: Uint8Array) => {
    const back = readCadFile(data);
    return back.blocks.get(MODEL_SPACE)!.entities.map((e) =>
      e.type === 'SHAPE' ? { name: e.name, num: e.shapeNumber, file: [...back.textStyles.values()].find((s) => !!e.styleHandle && s.handle === e.styleHandle)?.font } : e.type,
    );
  };
  const LINE = '쉐이프 파일(SHX)에서 쉐이프 번호를 찾지 못해 SHAPE를 쓰지 않았습니다. (1)';

  it.each(FORMATS)('$ext AC$ver: 불러온 SHX가 없으면 DWG는 빼고 저장 전 확인에 한 줄(값 셈 없음), DXF는 이름 그대로', (f) => {
    const w = write(shapeDoc('BOX731'), f);
    expect(shapes(w.data)).toEqual(dwg(f) ? [] : [{ name: 'BOX731', num: undefined, file: undefined }]);
    expect(saveLossLines(saveLosses(w.warnings))).toEqual(dwg(f) ? [LINE] : []);
  });

  it.each(FORMATS)('$ext AC$ver: 불러온 SHX에서 찾으면 DWG는 그 번호와 그 쉐이프 파일 스타일로 쓰고(첫 쉐이프 파일 A의 7번, 이름은 대소문자 무시) 묻지 않는다', (f) => {
    const w = write(shapeDoc('box731'), f, loaded());
    expect(shapes(w.data)).toEqual(dwg(f) ? [{ name: '', num: 7, file: 'A.shx' }] : [{ name: 'box731', num: undefined, file: undefined }]);
    expect(saveLossLines(saveLosses(w.warnings))).toEqual([]);
  });

  it.each(FORMATS.filter(dwg))('$ext AC$ver: 쉐이프의 스타일 핸들이 가리키는 쉐이프 파일이 먼저(B의 3번)', (f) => {
    const doc = shapeDoc('BOX731');
    const e = doc.blocks.get(MODEL_SPACE)!.entities[0] as Entity & { styleHandle?: string };
    e.styleHandle = 'B1';
    expect(shapes(write(doc, f, loaded()).data)).toEqual([{ name: '', num: 3, file: 'B.shx' }]);
  });

  it.each(FORMATS.filter(dwg))('$ext AC$ver: SHX를 불러왔어도 도면의 쉐이프 파일에 없는 이름은 빼고 묻는다 — 섞인 선은 그대로', (f) => {
    const doc = shapeDoc('NOPE');
    doc.blocks.get(MODEL_SPACE)!.entities.push({ ...entityDefaults(), type: 'LINE', handle: 'D1', start: { x: 0, y: 0, z: 0 }, end: { x: 1, y: 1, z: 0 } } as Entity);
    const w = write(doc, f, loaded());
    expect(shapes(w.data)).toEqual(['LINE']);
    expect(saveLossLines(saveLosses(w.warnings))).toEqual([LINE]);
    expect((w.warnings.find((x) => x.code === VALUES)?.detail as { types?: object } | undefined)?.types ?? {}).toEqual({});
  });
});

describe('731차 ② 그림 블록이 없는 치수(DXF에서 블록 이름 없이 읽음·없는 블록을 가리킴) — DXF·DWG 모두 화면과 같은 그림으로 블록을 지어 쓴다(전에는 DXF가 빈 *D1, DWG가 블록 이름 빈칸)', () => {
  /** 회전 선형 치수(0,0)–(10,0), 치수선 y = 5. block: 2번 칸(없으면 쓰지 않는다), type: 70 */
  const dim = (block?: string, type = 0): string[] => [
    '0', 'DIMENSION', '5', `E${block ?? ''}${type}`.replace(/\*/g, ''), '8', '0', ...(block === undefined ? [] : ['2', block]),
    '10', '0', '20', '5', '30', '0', '11', '5', '21', '6', '31', '0', '70', String(type), '3', 'Standard',
    '13', '0', '23', '0', '33', '0', '14', '10', '24', '0', '34', '0', '50', '0',
  ];
  /** 화면: 선분 수와 둘레 상자(넷째 자리까지) */
  const screen = (doc: CadDocument) => {
    const s = buildSpace(doc, MODEL_SPACE, { text: new TextEngine(null) });
    const drawn = s.list.chunks.filter((c) => c.segCount > 0);
    const r = (v: number) => Math.round(v * 1e4) / 1e4;
    return {
      segs: s.list.chunks.reduce((a, c) => a + c.segCount, 0),
      box: drawn.length ? [Math.min(...drawn.map((c) => c.minX)), Math.min(...drawn.map((c) => c.minY)), Math.max(...drawn.map((c) => c.maxX)), Math.max(...drawn.map((c) => c.maxY))].map(r) : [],
      generated: s.warnings.some((w) => w.code === 'dimension.generated'),
    };
  };
  /** 다시 읽은 치수: 블록 이름과 그 블록의 객체 수 */
  const dims = (data: Uint8Array) => {
    const back = readCadFile(data);
    return back.blocks.get(MODEL_SPACE)!.entities.map((e) => (e.type === 'DIMENSION' ? `${e.block}:${back.blocks.get(tableKey(e.block))?.entities.length ?? '없음'}` : e.type));
  };

  it.each(FORMATS)('$ext AC$ver: 블록 이름이 없는 치수와 없는 블록(*D7)을 가리키는 치수 — 다시 열면 지은 블록으로 화면과 같게 그린다, 묻지 않는다', (f) => {
    const doc = dxfDoc([], [...dim(), ...dim('*D7')]);
    const want = screen(doc);
    expect(want.generated).toBe(true);
    const w = writeAs(doc, f);
    const names = dims(w.data);
    expect(names.map((x) => x.split(':')[0])).toEqual(['*D1', '*D7']);
    for (const x of names) expect(Number(x.split(':')[1])).toBeGreaterThan(0);
    const got = screen(readCadFile(w.data));
    expect(got.generated).toBe(false);
    expect({ ...got, generated: true }).toEqual(want);
    expect(w.warnings.map((x) => x.code)).not.toContain('block.missing');
    // R12는 그림 블록의 여러 줄 문자를 한 줄 문자로(치수 블록이 있는 치수를 R12로 쓸 때와 같다)
    expect(saveLossLines(saveLosses(w.warnings))).toEqual(r12(f) ? ['R12에 없는 MTEXT를 줄마다 TEXT로 썼습니다. (2)'] : []);
    if (r12(f)) {
      const withBlocks = readCadFile(writeDwg(doc, { version: 'AC1032' }).data);
      expect(saveLossLines(saveLosses(writeDxf(withBlocks, { version: 'AC1009' }).warnings)).filter((x) => x.includes('MTEXT')), '블록이 있는 치수를 R12로').toEqual(['R12에 없는 MTEXT를 줄마다 TEXT로 썼습니다. (2)']);
    }
  });

  it.each(FORMATS)('가드 — $ext AC$ver: 새 이름은 도면에 있는 *D 블록을 피하고, 블록이 있는 치수는 그대로', (f) => {
    const doc = dxfDoc([], [...dim(), ...dim(), '0', 'LINE', '8', '0', '10', '0', '20', '0', '30', '0', '11', '1', '21', '1', '31', '0']);
    const [a, b] = doc.blocks.get(MODEL_SPACE)!.entities as DimensionEntity[];
    a!.handle = 'A1';
    b!.handle = 'B1';
    b!.block = '*D1';
    doc.blocks.set('*D1', { name: '*D1', handle: '', recordHandle: '', basePoint: { x: 0, y: 0, z: 0 }, flags: 1, entities: [{ ...entityDefaults(), type: 'LINE', handle: '', start: { x: 0, y: 0, z: 0 }, end: { x: 2, y: 2, z: 0 } } as Entity] });
    const [made, kept, line] = dims(writeAs(doc, f).data);
    expect([made!.split(':')[0], kept, line]).toEqual(['*D2', '*D1:1', 'LINE']);
    expect(Number(made!.split(':')[1])).toBeGreaterThan(0);
  });

  it.each(FORMATS)('가드 — $ext AC$ver: 그림을 지을 수 없는 치수(종류 7)는 전의 DXF처럼 빈 블록 정의를 만들어 알린다(DWG도 같게 — 734차부터 block.missing 대신 저장 전 확인 줄)', (f) => {
    const w = writeAs(dxfDoc([], dim(undefined, 7)), f);
    expect(dims(w.data)).toEqual(['*D1:0']);
    expect(w.warnings.map((x) => x.code)).toContain('entity.dimension_unbuilt');
    expect(w.warnings.map((x) => x.code)).not.toContain('block.missing');
  });
});

describe('731차 ③ 비가 AutoCAD 범위(1E-6~1) 밖인 타원 — DWG도 DXF처럼 1보다 크면 축을 바꾸고 1E-6보다 작으면 1E-6으로(전에는 DWG가 읽은 비 그대로)', () => {
  /** 매개변수 t의 점(단축 = 법선 × 장축 × 비) */
  const at = (e: { center: { x: number; y: number }; majorAxis: { x: number; y: number }; ratio: number }, t: number) => {
    const r = (v: number) => Math.round(v * 1e6) / 1e6 + 0;
    return [r(e.center.x + e.majorAxis.x * Math.cos(t) - e.majorAxis.y * e.ratio * Math.sin(t)), r(e.center.y + e.majorAxis.y * Math.cos(t) + e.majorAxis.x * e.ratio * Math.sin(t))];
  };
  const ellipse = (ratio: number, p0: number, p1: number) => ({ ...entityDefaults(), type: 'ELLIPSE', handle: 'A731', center: { x: 1, y: 2, z: 0 }, majorAxis: { x: 10, y: 0, z: 0 }, ratio, startParam: p0, endParam: p1 }) as Entity;
  const docWith = (e: Entity): CadDocument => {
    const doc = createNewDocument('metric');
    doc.blocks.get(MODEL_SPACE)!.entities.push(e);
    doc.entityIndex.set(e.handle, e);
    return doc;
  };
  const NOT_R12 = FORMATS.filter((f) => !r12(f));

  it.each(NOT_R12)('$ext AC$ver: 비 1.5 호 — 비 2/3·축을 바꿔 쓰고 시작·끝 점은 그대로, 온 타원은 0~2π', (f) => {
    const arc = ellipse(1.5, 0.3, 2);
    const [back] = modelOf(writeAs(docWith(arc), f).data) as EllipseEntity[];
    expect(back!.ratio).toBeCloseTo(2 / 3, 12);
    expect([at(back!, back!.startParam), at(back!, back!.endParam)]).toEqual([at(arc as EllipseEntity, 0.3), at(arc as EllipseEntity, 2)]);
    const [full] = modelOf(writeAs(docWith(ellipse(1.5, 0, Math.PI * 2)), f).data) as EllipseEntity[];
    expect([full!.majorAxis.x, full!.majorAxis.y, full!.startParam, full!.endParam]).toEqual([0, 15, 0, Math.PI * 2]);
  });

  it.each(NOT_R12)('$ext AC$ver: 비 1E-7은 1E-6으로, 범위 안(1E-6·0.5·1)은 그대로', (f) => {
    for (const [ratio, want] of [[1e-7, 1e-6], [1e-6, 1e-6], [0.5, 0.5], [1, 1]] as const) {
      const [back] = modelOf(writeAs(docWith(ellipse(ratio, 0, Math.PI * 2)), f).data) as EllipseEntity[];
      expect([back!.ratio, back!.majorAxis.x, back!.majorAxis.y], `비 ${ratio}`).toEqual([want, 10, 0]);
    }
  });
});

// ---------------------------------------------------------------------------
// 732차
// ---------------------------------------------------------------------------

describe('732차 ② 블록은 있으나 비어 있는 치수 — 화면처럼 쓰기도 그 그림으로 블록을 채운다(전에는 모든 판에서 빈 블록 그대로 — AutoCAD에서 보이지 않음)', () => {
  /** 회전 선형 치수(0,0)–(10,0), 치수선 y = 5, 블록 이름 block. type: 70 */
  const dim = (handle: string, block: string, type = 0): string[] => [
    '0', 'DIMENSION', '5', handle, '8', '0', '2', block,
    '10', '0', '20', '5', '30', '0', '11', '5', '21', '6', '31', '0', '70', String(type), '3', 'Standard',
    '13', '0', '23', '0', '33', '0', '14', '10', '24', '0', '34', '0', '50', '0',
  ];
  /** 빈 블록 정의(익명이면 70 = 1) */
  const emptyBlock = (handle: string, name: string, anonymous: boolean): string[] => ['0', 'BLOCK', '5', handle, '8', '0', '2', name, '70', anonymous ? '1' : '0', '10', '0', '20', '0', '30', '0', '3', name, '1', '', '0', 'ENDBLK', '5', `${handle}E`, '8', '0'];
  /** 블록 구역·도형 구역으로 읽은 도면 */
  const blocksDoc = (blocks: string[], ents: string[]): CadDocument =>
    readCadFile(new TextEncoder().encode(['0', 'SECTION', '2', 'BLOCKS', ...blocks, '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', ...ents, '0', 'ENDSEC', '0', 'EOF', ''].join('\n')));
  /** 화면: 선분 수와 둘레 상자(넷째 자리까지) */
  const screen = (doc: CadDocument) => {
    const s = buildSpace(doc, MODEL_SPACE, { text: new TextEngine(null) });
    const drawn = s.list.chunks.filter((c) => c.segCount > 0);
    const r = (v: number) => Math.round(v * 1e4) / 1e4;
    return {
      segs: s.list.chunks.reduce((a, c) => a + c.segCount, 0),
      box: drawn.length ? [Math.min(...drawn.map((c) => c.minX)), Math.min(...drawn.map((c) => c.minY)), Math.max(...drawn.map((c) => c.maxX)), Math.max(...drawn.map((c) => c.maxY))].map(r) : [],
      generated: s.warnings.some((w) => w.code === 'dimension.generated'),
    };
  };
  /** 다시 읽은 모형 공간: 치수는 「블록 이름:그 블록의 객체 수」, 블록 참조는 「INSERT 이름:객체 수」 */
  const model = (data: Uint8Array) => {
    const back = readCadFile(data);
    const n = (name: string) => back.blocks.get(tableKey(name))?.entities.length ?? '없음';
    return back.blocks.get(MODEL_SPACE)!.entities.map((e) => (e.type === 'DIMENSION' ? `${e.block}:${n(e.block)}` : e.type === 'INSERT' ? `INSERT ${e.block}:${n(e.block)}` : e.type));
  };

  it.each(FORMATS)('$ext AC$ver: 그 치수 하나만 가리키는 빈 익명 블록(*D1)은 그 이름 그대로 채운다 — 다시 열면 그 블록으로 화면과 같게 그린다, 묻지 않는다', (f) => {
    const doc = blocksDoc(emptyBlock('B1', '*D1', true), dim('E1', '*D1'));
    const want = screen(doc);
    expect(want.generated).toBe(true);
    const w = writeAs(doc, f);
    const [d] = model(w.data);
    expect(d!.split(':')[0]).toBe('*D1');
    expect(Number(d!.split(':')[1])).toBeGreaterThan(0);
    const got = screen(readCadFile(w.data));
    expect(got.generated).toBe(false);
    expect({ ...got, generated: true }).toEqual(want);
    expect(w.warnings.map((x) => x.code)).not.toContain('block.missing');
    expect(saveLossLines(saveLosses(w.warnings))).toEqual(r12(f) ? ['R12에 없는 MTEXT를 줄마다 TEXT로 썼습니다. (1)'] : []);
  });

  it.each(FORMATS)('$ext AC$ver: 빈 블록을 다른 객체도 가리키면(치수 둘·이름 있는 블록의 블록 참조) 그 블록은 그대로 두고 치수마다 새 *Dn으로 짓는다', (f) => {
    const doc = blocksDoc(
      [...emptyBlock('B1', '*D1', true), ...emptyBlock('B2', 'DIMPIC', false)],
      [...dim('E1', '*D1'), ...dim('E2', '*D1'), ...dim('E3', 'DIMPIC'), '0', 'INSERT', '5', 'E4', '8', '0', '2', 'DIMPIC', '10', '0', '20', '0', '30', '0'],
    );
    const got = model(writeAs(doc, f).data);
    const names = got.slice(0, 3).map((x) => x.split(':')[0]);
    expect(names.every((x) => /^\*D\d+$/.test(x!) && x !== '*D1')).toBe(true);
    expect(new Set(names).size).toBe(3);
    for (const x of got.slice(0, 3)) expect(Number(x.split(':')[1])).toBeGreaterThan(0);
    // 이름 있는 블록의 블록 참조는 빈 블록 그대로(치수 그림을 넣지 않는다)
    expect(got[3]).toBe('INSERT DIMPIC:0');
  });

  it.each(FORMATS)('가드 — $ext AC$ver: 그림을 지을 수 없는 치수(종류 7)는 전처럼 그 빈 블록을 가리킨 채 — 새 이름·알림 없음', (f) => {
    const w = writeAs(blocksDoc(emptyBlock('B1', '*D1', true), dim('E1', '*D1', 7)), f);
    expect(model(w.data)).toEqual(['*D1:0']);
    expect(w.warnings.map((x) => x.code)).not.toContain('block.missing');
  });
});

describe('732차 ③ 그림 블록이 없거나 비어 있는 표(ACAD_TABLE) — 화면과 쓰기 모두 셀 자료로 표 만들기와 같은 그림을 지어 그리고 쓴다(전에는 화면에 없고 이름 없는 표는 쓰기가 뺐다)', () => {
  /** 2×2 표(행 높이 10, 열 너비 30, 셀 문자 A~D). block: 그림 블록 이름 */
  const table = (block: string, handle = 'A732'): TableEntity =>
    ({ ...entityDefaults(), type: 'ACAD_TABLE', handle, block, insert: { x: 5, y: 7, z: 0 }, direction: { x: 1, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: 0, rows: 2, columns: 2, rowHeights: [10, 10], columnWidths: [30, 30], cells: ['A', 'B', 'C', 'D'].map((text) => ({ text })) }) as unknown as TableEntity;
  const docWith = (...es: Entity[]): CadDocument => {
    const doc = createNewDocument('metric');
    for (const e of es) {
      doc.blocks.get(MODEL_SPACE)!.entities.push(e);
      doc.entityIndex.set(e.handle, e);
    }
    return doc;
  };
  const emptyAnon = (doc: CadDocument, name: string): void => void doc.blocks.set(tableKey(name), { name, handle: '', recordHandle: '', basePoint: { x: 0, y: 0, z: 0 }, flags: 1, entities: [] });
  /** 화면: 선분 수와 둘레 상자(넷째 자리까지) */
  const screen = (doc: CadDocument) => {
    const s = buildSpace(doc, MODEL_SPACE, { text: new TextEngine(null) });
    const drawn = s.list.chunks.filter((c) => c.segCount > 0);
    const r = (v: number) => Math.round(v * 1e4) / 1e4;
    return { segs: s.list.chunks.reduce((a, c) => a + c.segCount, 0), box: drawn.length ? [Math.min(...drawn.map((c) => c.minX)), Math.min(...drawn.map((c) => c.minY)), Math.max(...drawn.map((c) => c.maxX)), Math.max(...drawn.map((c) => c.maxY))].map(r) : [] };
  };
  /** 다시 읽은 모형 공간: 「종류 블록 이름:그 블록의 객체 수」 */
  const model = (data: Uint8Array) => {
    const back = readCadFile(data);
    return back.blocks.get(MODEL_SPACE)!.entities.map((e) => `${e.type} ${(e as { block?: string }).block}:${back.blocks.get(tableKey((e as { block?: string }).block ?? ''))?.entities.length ?? '없음'}`);
  };

  it('화면: 그림 블록이 없거나(이름 없음·없는 *T99) 비어 있는 표도 셀 자료로 지어 그린다 — 앱이 만든 블록이 있는 같은 표와 같게', () => {
    const want = screen(readCadFile(writeDwg(docWith(table('')), { version: 'AC1032' }).data));
    expect(want.segs).toBeGreaterThan(0);
    expect(screen(docWith(table('')))).toEqual(want);
    expect(screen(docWith(table('*T99')))).toEqual(want);
    const doc = docWith(table('*T1'));
    emptyAnon(doc, '*T1');
    expect(screen(doc)).toEqual(want);
  });

  it.each(FORMATS)('$ext AC$ver: 이름 없는 표 — *T1 블록을 지어 쓰고, 다시 열면 그 블록으로 화면과 같게 그린다. 저장 전 확인은 블록이 있는 같은 표를 그 판으로 쓸 때와 같다', (f) => {
    const doc = docWith(table(''));
    const want = screen(doc);
    const w = writeAs(doc, f);
    const [t] = model(w.data);
    expect(t!.split(':')[0]).toBe(f.ver < 1018 ? 'INSERT *T1' : 'ACAD_TABLE *T1');
    expect(Number(t!.split(':')[1])).toBeGreaterThan(0);
    expect(screen(readCadFile(w.data))).toEqual(want);
    const withBlock = readCadFile(writeDwg(doc, { version: 'AC1032' }).data);
    expect(saveLossLines(saveLosses(w.warnings))).toEqual(saveLossLines(saveLosses(writeAs(withBlock, f).warnings)));
    expect(w.warnings.map((x) => x.code)).not.toContain('entity.table_dropped');
  });

  it.each(FORMATS)('$ext AC$ver: 비어 있는 익명 블록(*T1)을 가리키는 표는 그 블록을 채우고, 없는 블록(*T99)을 가리키는 표는 그 이름으로 짓는다', (f) => {
    const doc = docWith(table('*T1', 'A1'), table('*T99', 'A2'));
    emptyAnon(doc, '*T1');
    const got = model(writeAs(doc, f).data);
    expect(got.map((x) => x.split(':')[0])).toEqual(f.ver < 1018 ? ['INSERT *T1', 'INSERT *T99'] : ['ACAD_TABLE *T1', 'ACAD_TABLE *T99']);
    for (const x of got) expect(Number(x.split(':')[1])).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// 733차
// ---------------------------------------------------------------------------

describe('733차 그리기 알림 — 블록을 지어 그린 치수·표만 「저장하면 이 그림으로 블록을 지어 넣습니다」, 지을 수 없어 간단히 그린 치수는 「저장한 파일에는 이 그림을 넣지 않습니다」', () => {
  /** 블록 이름이 없는 회전 선형 치수(0,0)–(10,0), 치수선 y = 5. type: 70 */
  const dim = (handle: string, type: number): string[] => [
    '0', 'DIMENSION', '5', handle, '8', '0',
    '10', '0', '20', '5', '30', '0', '11', '5', '21', '6', '31', '0', '70', String(type), '3', 'Standard',
    '13', '0', '23', '0', '33', '0', '14', '10', '24', '0', '34', '0', '50', '0',
  ];
  /** 2×2 표(행 높이 10, 열 너비 30, 셀 문자 A~D — 732차 ③ 꼴). block: 그림 블록 이름, n: 행·열 수 */
  const table = (block: string, handle: string, n = 2): TableEntity =>
    ({ ...entityDefaults(), type: 'ACAD_TABLE', handle, block, insert: { x: 5, y: 7, z: 0 }, direction: { x: 1, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: 0, rows: n, columns: n, rowHeights: Array(n).fill(10), columnWidths: Array(n).fill(30), cells: ['A', 'B', 'C', 'D'].slice(0, n * n).map((text) => ({ text })) }) as unknown as TableEntity;
  const docWith = (...es: Entity[]): CadDocument => {
    const doc = createNewDocument('metric');
    for (const e of es) {
      doc.blocks.get(MODEL_SPACE)!.entities.push(e);
      doc.entityIndex.set(e.handle, e);
    }
    return doc;
  };
  const NOTES = ['dimension.generated', 'dimension.simple', 'table.generated'];
  /** 화면의 그리기 알림(세 열쇠만): 열쇠 → 개수 */
  const notes = (doc: CadDocument): Record<string, number> =>
    Object.fromEntries(buildSpace(doc, MODEL_SPACE, { text: new TextEngine(null) }).warnings.filter((w) => NOTES.includes(w.code)).map((w) => [w.code, w.count ?? 1]));

  it('블록 없는 치수: 지어 그린 종류 0은 dimension.generated, 생성기가 아무것도 내지 못해 정의점으로 간단히 그린 종류 7은 dimension.simple(전에는 둘 다 「저장하면 … 지어 넣습니다」)', () => {
    expect(notes(dxfDoc([], [...dim('E0', 0), ...dim('E7', 7)]))).toEqual({ 'dimension.generated': 1, 'dimension.simple': 1 });
    expect(notes(dxfDoc([], dim('E7', 7)))).toEqual({ 'dimension.simple': 1 });
  });

  it.each(FORMATS)('$ext AC$ver: 알림 글대로 — 종류 0은 저장하면 그림 블록이 들고, 종류 7은 빈 블록(그 그림을 넣지 않는다)', (f) => {
    const back = readCadFile(writeAs(dxfDoc([], [...dim('E0', 0), ...dim('E7', 7)]), f).data);
    const n = back.blocks.get(MODEL_SPACE)!.entities.map((e) => (e.type === 'DIMENSION' ? back.blocks.get(tableKey(e.block))?.entities.length ?? 0 : -1));
    expect([n[0]! > 0, n[1]]).toEqual([true, 0]);
  });

  it('그림 블록이 없거나(이름 없음·없는 *T99) 비어 있는 표는 셀 자료로 지어 그리며 table.generated(전에는 알림 없음) — 앱이 만든 블록이 있는 표·행·열 없는 표(그리지 않음)는 알림 없음', () => {
    const empty = docWith(table('*T1', 'A3'));
    empty.blocks.set(tableKey('*T1'), { name: '*T1', handle: '', recordHandle: '', basePoint: { x: 0, y: 0, z: 0 }, flags: 1, entities: [] });
    expect(notes(docWith(table('', 'A1'), table('*T99', 'A2')))).toEqual({ 'table.generated': 2 });
    expect(notes(empty)).toEqual({ 'table.generated': 1 });
    expect(notes(readCadFile(writeDwg(docWith(table('', 'A1')), { version: 'AC1032' }).data))).toEqual({});
    expect(notes(docWith(table('', 'A4', 0)))).toEqual({});
  });

  it('알림 글(docstate warningText)', () => {
    expect(NOTES.map(warningText)).toEqual([
      '치수 블록이 없는 치수는 치수 스타일대로 다시 만들어 그렸습니다(저장하면 이 그림으로 블록을 지어 넣습니다).',
      '치수 블록이 없고 치수 스타일대로 다시 만들 수 없는 치수는 정의점으로 간단히 그렸습니다(저장한 파일에는 이 그림을 넣지 않습니다).',
      '그림 블록이 없는 표는 셀 자료로 다시 만들어 그렸습니다(저장하면 이 그림으로 블록을 지어 넣습니다).',
    ]);
  });
});

// ---------------------------------------------------------------------------
// 734차
// ---------------------------------------------------------------------------

describe('734차 지을 수 없어 정의점으로 간단히 그린 치수(종류 7) — 저장하면 빈 그림 블록이라 저장 전 확인에 묻는다(전에는 줄 없이 쓰고 저장 뒤 「참고: 없는 블록…」만)', () => {
  /** 회전 선형 치수(0,0)–(10,0), 치수선 y = 5. block: 2번 칸(없으면 쓰지 않는다), type: 70 */
  const dim = (handle: string, type: number, block?: string): string[] => [
    '0', 'DIMENSION', '5', handle, '8', '0', ...(block === undefined ? [] : ['2', block]),
    '10', '0', '20', '5', '30', '0', '11', '5', '21', '6', '31', '0', '70', String(type), '3', 'Standard',
    '13', '0', '23', '0', '33', '0', '14', '10', '24', '0', '34', '0', '50', '0',
  ];
  const UNBUILT = '치수 스타일대로 다시 만들 수 없는 치수는 빈 그림 블록으로 썼습니다(화면에 정의점으로 간단히 그린 그림은 넣지 않습니다).';
  /** 종류 0(지을 수 있음) · 종류 7 셋 — 블록 이름 없음 · 비어 있는 익명 블록 *D5 · 없는 블록 *D9 */
  const doc734 = (): CadDocument => {
    const doc = dxfDoc([], [...dim('E0', 0), ...dim('E7', 7), ...dim('F7', 7, '*D5'), ...dim('G7', 7, '*D9')]);
    doc.blocks.set(tableKey('*D5'), { name: '*D5', handle: '', recordHandle: '', basePoint: { x: 0, y: 0, z: 0 }, flags: 1, entities: [] });
    return doc;
  };
  /** 다시 읽은 치수: 블록 이름과 그 블록의 객체 수(0보다 많으면 「+」) */
  const dims = (data: Uint8Array) => {
    const back = readCadFile(data);
    return back.blocks.get(MODEL_SPACE)!.entities.map((e) => {
      const n = e.type === 'DIMENSION' ? back.blocks.get(tableKey(e.block))?.entities.length : undefined;
      return e.type === 'DIMENSION' ? `${e.block}:${n === undefined ? '없음' : n > 0 ? '+' : 0}` : e.type;
    });
  };

  it.each(FORMATS)('$ext AC$ver: 종류 7 셋은 「바뀜」 한 줄(3) — 빈 그림 블록(그 이름 그대로), 지을 수 있는 종류 0은 줄 없이 그림 블록', (f) => {
    const w = writeAs(doc734(), f);
    expect(saveLosses(w.warnings).filter((l) => l.message === UNBUILT)).toEqual([{ message: UNBUILT, count: 3, types: [], converted: true }]);
    expect(saveLossLines(saveLosses(w.warnings)).filter((l) => l.includes('치수'))).toEqual([`${UNBUILT} (3)`]);
    // 같은 일을 저장 뒤 「참고: 없는 블록을 가리키는 객체가 있어 빈 블록 정의를 만들었습니다」로 다시 적지 않는다
    expect(w.warnings.map((x) => x.code)).not.toContain('block.missing');
    expect(dims(w.data)).toEqual(['*D1:+', '*D2:0', '*D5:0', '*D9:0']);
  });

  it('가드 — 지을 수 있는 치수만 있으면 묻지 않고, 블록 참조가 가리키는 없는 블록은 전처럼 block.missing(「참고」)', () => {
    const doc = dxfDoc([], dim('E0', 0));
    const ins = { ...entityDefaults(), type: 'INSERT', handle: 'B1', block: 'part', insert: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] } as unknown as InsertEntity;
    doc.blocks.get(MODEL_SPACE)!.entities.push(ins);
    doc.entityIndex.set(ins.handle, ins);
    for (const f of FORMATS.filter((x) => x.ver === 1032)) {
      const w = writeAs(doc, f);
      expect(saveLosses(w.warnings).map((l) => l.message)).not.toContain(UNBUILT);
      expect(w.warnings.map((x) => x.code)).toContain('block.missing');
    }
  });

  it('화면 알림과 저장 전 확인이 같은 치수를 센다 — 화면 dimension.simple 3, 저장 「바뀜」 3', () => {
    const notes = buildSpace(doc734(), MODEL_SPACE, { text: new TextEngine(null) }).warnings.filter((w) => w.code.startsWith('dimension.'));
    expect(Object.fromEntries(notes.map((w) => [w.code, w.count ?? 1]))).toMatchObject({ 'dimension.generated': 1, 'dimension.simple': 3 });
  });
});
