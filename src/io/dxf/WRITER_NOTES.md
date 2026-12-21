# DXF 쓰기 메모

`writeDxf(doc, options)`는 `CadDocument`를 DXF로 쓴다. AutoCAD DXF 참조서와 AutoCAD가 저장한 표본 DXF의
태그 순서를 따른 독자 구현이다(구조 확인에는 MIT인 ezdxf를 참고했다). 문서는 바꾸지 않는다.

```ts
writeDxf(doc, { version?: 'AC1009'|'AC1015'|'AC1018'|'AC1021'|'AC1024'|'AC1027'|'AC1032', binary?: boolean,
                codepage?: string, escapeNonAscii?: boolean }): { data: Uint8Array; warnings: ReadWarning[] }
entityTags(entity, new WriteContext(doc, { version })): RawTag[]   // 객체 하나(딸린 VERTEX·ATTRIB·SEQEND 포함), 부분 저장용
createNewDocument('metric' | 'imperial'): CadDocument               // src/core/newdoc.ts
```

기본값은 R2018(AC1032) ASCII다. R13·R14(AC1012·AC1014)를 달라고 하면 R2000으로, 모르는 버전은 R2018로 쓰고
`version.changed`로 알린다. 경고(`warnings`)는 종류마다 하나로 모으고 `count`와 `detail.items`(최대 20개)를 붙인다.

## 구성

| 파일 | 내용 |
| --- | --- |
| `writer.ts` | 진입점. HEADER·CLASSES 쓰기, 구역 순서, 모델이 해석하지 않은 구역(THUMBNAILIMAGE·ACDSDATA …) |
| `wcontext.ts` | 쓰기 계획: 핸들 정하기, 쓸 표 항목·블록·배치·객체 고르기, 소유자·사전 항목 정리, 필수 항목 만들기 |
| `wconvert.ts` | 버전에 없는 객체 바꾸기(분해·근사·삽입으로) |
| `wentities.ts` | 객체별 태그(`writeEntity`, `entityTags`), 공통 부분, 확장 자료 |
| `wtables.ts` | TABLES(VPORT·LTYPE·LAYER·STYLE·VIEW·UCS·APPID·DIMSTYLE·BLOCK_RECORD) |
| `wobjects.ts` | OBJECTS(사전·배치·플롯 설정·다중선/다중 지시선/표 스타일·축척·이미지 정의·그룹·XRECORD·공간 필터 …) |
| `tagwriter.ts` | 태그 → 바이트(ASCII·이진), 값 표기, 코드 페이지·`\U+XXXX`, 원본 태그 검사 |
| `headervars.ts` | 헤더 변수 표(버전별 순서·그룹 코드)와 acad.dwt·acadiso.dwt 기본값 |
| `classes.ts` | 문서에 클래스 정보가 없을 때 쓰는 표준 클래스 정의 |

## 핸들·소유자

- 문서의 핸들을 그대로 쓴다. 없거나(빈 문자열) 다른 객체와 겹치면 새 핸들을 붙인다(`handle.duplicate`). 표 머리는
  문서 값이나 AutoCAD 관례 핸들(BLOCK_RECORD 1, LAYER 2, STYLE 3, LTYPE 5, VIEW 6, UCS 7, VPORT 8, APPID 9, DIMSTYLE A)을
  쓰되, 관례 핸들을 문서의 다른 객체가 쓰고 있으면 새로 붙인다.
- `$HANDSEED`는 문서 안 모든 핸들(원본 태그·확장 자료의 핸들 포함)과 쓰는 동안 붙인 핸들(VERTEX·SEQEND 등)보다 크다.
- 쓴 핸들(126차): 정규 꼴(앞 0 없는 대문자 16진) 13자 이하(2^52 아래)는 값으로 `HandleSet`(`src/core/handleset.ts`)에, 앞에 0이 붙은 것·14~16자는
  문자열로 둔다(정규 꼴 문자열과 값이 일대일이라 "그 문자열이 쓰였는지"가 그대로다). 다음 새 핸들은 2^52 아래면 수로 센다. 헤더 `$HANDSEED`가 아주 큰
  R12 도면처럼 새 핸들이 2^52 위면 처음 그 위에서 줄 때의 다음 핸들을 기준으로 두고 기준과의 차를 수로 센다(기준 위 2^52 안의 정규 꼴 핸들도 차로 본다).
- 다른 객체를 가리키는 핸들(330·340·350·360·390 …)은 그 객체를 실제로 쓸 때만 쓴다. 원본 태그(XRECORD·모르는 객체)의
  320~369·390~399·480·481 핸들이 쓰지 않는 객체를 가리키면 `0`으로 쓴다. 확장 자료의 1005는 손대지 않는다.
- 객체(OBJECTS)는 소유자를 따라 쓸지 정한다. 소유자를 쓰지 않으면(뺀 도형의 확장 사전 등) 그 객체도 뺀다
  (`object.orphan_dropped`). 소유자가 문서에 없는 객체는 어떤 사전의 항목일 때만 그 사전을 소유자로 고쳐 쓴다.
- 사전 항목은 쓰는 객체만 남긴다(`dictionary.entry_dropped`). ACAD_LAYOUT 사전은 쓰는 배치로 다시 만든다.
  그 판에 없는 종류의 객체(`OBJECT_MIN_VERSION`)를 가리키는 항목은 알리지 않고 뺀다(724차 — 잃는 값은 `io/verloss.ts`가 센다: R2007 전의 Standard 아닌 다중 지시선 스타일,
  R2004 전의 Standard 아닌 표 스타일 …). 새 도면을 R2004·R2000 DXF로 저장할 때마다 Standard 스타일의 항목이 「참고」로 나왔다.
- 그룹 구성원에는 그룹을 반응자(102 {ACAD_REACTORS)로 붙이고, IMAGE마다 IMAGEDEF_REACTOR를 만들어 서로 잇는다.

## 필수 항목(없으면 만든다)

도면층 0, 선종류 ByBlock·ByLayer·Continuous, 문자 스타일 Standard, 치수 스타일 Standard, APPID ACAD, *Active 뷰포트,
*Model_Space·*Paper_Space 블록과 배치(Model·Layout1), 루트 사전과 ACAD_GROUP·ACAD_LAYOUT·ACAD_MLINESTYLE(Standard)·
ACAD_PLOTSETTINGS·ACAD_PLOTSTYLENAME(기본값 Normal 자리 표시), R2007+는 ACAD_MLEADERSTYLE(Standard),
표가 있으면 ACAD_TABLESTYLE(Standard). 객체가 가리키는데 정의가 없는 선종류·문자 스타일·블록은 빈 정의로 만든다
(`table.linetype_missing`, `table.style_missing`, `block.missing`). 그림 블록이 없는 치수(이름 없음·없는 블록)는 화면과 같은 생성기로 `*Dn`(없는 이름이면 그 이름) 블록을 지어 쓴다(731차 `../dimblock.ts` — 지을 수 없으면 빈 블록).
732차: 비어 있는 블록을 가리키는 치수와 그림 블록이 없거나 비어 있는 표(ACAD_TABLE — 셀 자료로 표 만들기와 같은 그림, 새 이름 `*Tn`)도 같은 한 곳에서 지어 쓴다.

## 헤더

- R2000+는 `headervars.ts`의 표 순서대로 그 버전에 있는 변수를 모두 쓴다. 문서 값이 없으면 acad.dwt 기본값을 쓴다.
  표에 없는 문서 변수는 읽을 때 남긴 그룹 코드(`doc.headerCodes`)로 뒤에 붙인다. R12는 R12 변수만 쓴다.
- 늘 쓰는 값: `$ACADVER`(대상 버전), `$ACADMAINTVER`, `$DWGCODEPAGE`(문서 값, 없으면 ANSI_1252), `$HANDSEED`, `$HANDLING` 1.
- `$CLAYER`·`$CELTYPE`·`$TEXTSTYLE`·`$DIMSTYLE`·`$CMLSTYLE`·`$DIMTXSTY`는 쓰는 표에 있는 이름일 때만, 아니면 기본값.
  핸들 변수(320~369·390~399)는 가리키는 객체를 쓸 때만 쓴다.
- `$INSUNITS`가 없는 문서는 0(단위 없음)으로 쓴다. 날짜($TDCREATE …)·GUID가 없으면 지금 시각·새 GUID를 쓴다
  (`$TDCREATE`·`$TDUPDATE`는 쓰는 곳의 현지 벽시계, `$TDUCREATE`·`$TDUUPDATE`는 UTC — `src/core/julian.ts`, 346차.
  UTC 변수만 없고 현지 변수가 있으면 그 값을 옮긴다 — 저장한 곳의 시간대를 몰라 바꾸지 않는다).
  `$TDUPDATE`는 문서 값을 그대로 쓴다(저장 시각으로 바꾸려면 쓰기 전에 헤더를 고친다).

## 문자열

- R2007(AC1021)+는 UTF-8. 그 전 버전은 기본으로 모든 비ASCII 문자를 `\U+XXXX`로 써서 파일 전체가 ASCII다
  (`$DWGCODEPAGE`는 문서 값 그대로). `options.codepage`를 주면 그 코드 페이지 바이트로 쓰고 없는 문자만 `\U+XXXX`로 쓴다
  (`text.escaped`). 리더는 이름(도면층·블록·스타일)과 머리말 글·표 레코드와 객체의 글 칸·사전 항목 이름·확장 자료·XRECORD 글의 `\U+`를 풀고(715차 — `tagutil.ts` `plain`),
  객체와 표(ACAD_TABLE) 같은 원본 태그(raw)의 글도 푼다(719차 — 동적 블록 매개변수·가시성 상태·조회 값, 테이블 스타일의 설명·문자 스타일, 표 셀의 문자 스타일 재지정을
  원본 태그에서 읽는다. 쓸 때는 태그 쓰기가 그 판의 꼴로 다시 적는다). 그리는 문자 내용은 그대로 두므로(렌더러가 푼다),
  R2007 이전으로 쓴 파일을 다시 읽으면 문자 내용이 `\U+XXXX` 표기로 돌아온다.
- 제어 문자(0x00~0x1F)는 AutoCAD처럼 캐럿 표기(`^J`, `^I` …)로, 글자 ^는 `^ `로 쓴다. DWG의 MTEXT 줄바꿈(LF)은 `^J`가 된다.
  리더가 문자열 값의 캐럿 표기를 풀어(`records.ts` decodeCaret) 모델에는 DWG와 같은 글자로 둔다(같은 도면의 AutoCAD DWG·DXF 짝으로 확인).
- 2D 폴리선 정점의 Z(30)는 모델 값 그대로 쓴다(고도로 덮지 않는다).
- MTEXT 본문은 250자 조각(3 … 3, 마지막 1)으로 나눈다. R2007 이전은 비ASCII 문자를 7바이트(`\U+XXXX`)로 세고,
  서로게이트 쌍은 자르지 않는다.

## 객체(ENTITIES·BLOCKS)

모든 버전 공통: 0 종류, 5 핸들, (R2000+) 102 확장 사전·반응자, 330 소유 블록 레코드, 100 AcDbEntity, 67(종이 공간),
8 도면층, 6 선종류(ByLayer 아니면), 62 ACI, (R2004+) 420 트루컬러·430 색 이름·440 투명도, (R2000+) 370 선가중치
(허용 값으로 맞춤, `entity.lineweight_fixed`)·48 선종류 축척·60 숨김·390 플롯 스타일, 그다음 하위 클래스 자료와
확장 자료(등록된 APPID만, 하이퍼링크는 PE_URL로). R12는 하위 클래스 표지·소유자·R2000+ 코드를 쓰지 않는다.
옛 판 DWG의 ACAD 왕복 묶음 RTLwPs·RTTcAl은 어느 판이든 쓰지 않는다(139차 — 읽을 때 제 칸으로 옮겼고, AutoCAD가 쓴 DXF R12~R2018에 없다. `io/dwg/xdata.ts`).
재질 핸들 묶음 RTMaterial은 가리키는 객체를 쓰지 않으면 뺀다 — DWG에서 읽은 MATERIAL은 쓰지 않으므로 DWG 원본에서는 늘 빠진다(141차, AutoCAD가 쓴 DXF에 0/133쌍).
MTEXT의 여러 줄 문자 저장 묶음(MTEXTBEGIN·ACAD_MTEXT_BBRT)은 R2000 DXF에만 AutoCAD처럼 모든 MTEXT에 두고(없으면 제 칸 줄 간격으로 만들고, 표본 꼴 배경에 BBRT —
색상표 배경은 이름 없이 같은 RGB로(152차), 모델 배경과 다른 BBRT는 뺀다), 다른 판에서는 꼴이 맞는 묶음을 뺀다(140차 — AutoCAD가 쓴 DXF는 R2000 판에만 있다. `io/dwg/xdata.ts`).
배경의 BBRT는 트루컬러뿐 아니라 ACI 색·도면 창 색(91 = 3)도 만든다(716차).
MTEXT의 문자 틀(90의 16)은 R2018부터의 칸이라 그 전 판은 MTEXT 바로 뒤의 닫힌 LWPOLYLINE과 ACAD 확장 자료 `ACAD_MTEXT_TEXT_BORDERS_BEGIN`…`END`(1070 80·16, 46·1040 배율, 81·1, 5·1005 핸들)로
쓰고, 90의 16은 R2013에만 함께 둔다(716차 — `io/mtextframe.ts`, 여러 단 문자는 이어지지 않은 폴리선 + `mtext.frame_as_polyline`). 읽을 때 한 객체로 합친다. R2004·R2000의 정한 높이(46)는
`ACAD_MTEXT_DEFINED_HEIGHT` 묶음으로 남는다.
R2004+ MTEXT 배경 색은 63·421·431(색상표 이름 — DXF 참조서 430~439)로 쓰고 리더도 431을 읽는다(152차 — 전에는 읽지 않아 다시 열면 이름이 빠졌다).

| 객체 | 쓰는 방식 |
| --- | --- |
| LINE·POINT·CIRCLE·ARC·ELLIPSE·XLINE·RAY | 그대로. ELLIPSE 비율이 1보다 크면 축을 바꿔 1 이하로 |
| LWPOLYLINE | 90·70(닫힘·PLINEGEN)·43(일정 폭)·38·정점(10·20·40·41·42) |
| POLYLINE | 2D·3D·폴리곤 메시·폴리페이스 메시 → POLYLINE + VERTEX(필수 플래그 32·64·128·192 붙임) + SEQEND |
| SPLINE·HELIX | 매듭 수가 맞지 않으면 고른 매듭으로 다시 만든다(`spline.knots_fixed`). HELIX는 R2007+ |
| TEXT | 정렬(72·73)이 있으면 11을 늘 쓴다(없으면 삽입점). 73은 두 번째 AcDbText 뒤 |
| ATTRIB·ATTDEF | R2010+ 버전 280, 잠금 280(R2007+), 74 세로 정렬. 여러 줄 속성(R2018)은 101 Embedded Object MTEXT(717차: 44 뒤에 배경 채우기·틀 90·63·421·431·45·441 — ezdxf attrib.py EmbeddedMText, MTEXT와 한 곳 `mtextBackgroundTags`). 그 전 버전은 AutoCAD처럼 한 줄 속성(글 = MTEXT 평문)과 확장 사전의 ACAD_MLATT·ACAD_XREC_ROUNDTRIP XRECORD(R2000+, `io/mlattr-write.ts` — DWG 쓰기도 같다. 717차: 기록에도 R2018 꼴의 배경 채우기·틀). R12는 한 줄 속성만 남아 저장 전에 알린다 |
| MTEXT | 250자 조각, 46 정의 높이(R2007+, 값이 있을 때), 배경(R2004+), 단(R2018 101 Embedded Object — R2000~R2013 꼴 단 묶음은 첫 단 자리의 한 객체로 합친다. R2013 이하는 단 정보를 ACAD 확장 자료로, 단이 둘 이상이면 단 객체로 나눈다 — `io/mtextcols.ts`. 나눌 근거가 없는 꼴은 `mtext.columns_dropped`) |
| INSERT·MINSERT | 66·ATTRIB들·SEQEND. 행·열이 있으면 AcDbMInsertBlock |
| DIMENSION | 종류별 하위 클래스(회전·정렬·2선 각도·지름·반지름·3점 각도·세로좌표), ARC_DIMENSION(AcDbArcDimension, 70 종류 값은 모든 버전에서 5 — AutoCAD 2026이 쓴 R2018 DXF로 확인, 다른 프로그램이 쓴 8은 읽을 때 5로), LARGE_RADIAL_DIMENSION(70 종류 값 9, 모델은 & 7로 가리는 4). 재지정(`overrides`)은 ACAD DSTYLE 확장 자료로(원래 확장 자료와 같으면 원래 순서 그대로). 실제 측정값 42가 없으면(R2000 전 파일에서 읽음) 정의점으로 잰 값(138차 — DWG 쓰기와 같은 `dimMeasurementOf`, AutoCAD R2000+ DXF는 늘 적는다), 잴 수 없으면 뺀다. 길이 치수의 42는 잰 값 × 치수 문자의 DIMLFAC 몫이다(145차 — AutoCAD가 적는 값, 실제 도면의 DIMLFAC ≠ 1 치수 278개 모두) |
| LEADER | 76 정점 수·10 정점, 340 주석, 210~213 |
| MULTILEADER | CONTEXT_DATA{ … LEADER{ … LEADER_LINE{ … } } } 전체, 문자·블록 내용, 블록 속성(330·177·44·302). 모델에 없는 값은 `props`(읽을 때 남긴 값)나 AutoCAD 기본값 |
| HATCH·MPOLYGON | 폴리선·모서리 경계(선·호·타원·스플라인), 연관 객체(330), 무늬 선, 씨앗 점, 그라데이션(R2004+ — 색마다 463, 63은 색 번호 색에만, 421 RGB는 늘(720차, ezdxf gradient.py) — 읽기는 63과 421이 같은 색이면 색 번호 색). 모델의 호·타원 모서리 각도는 반시계로 정규화되어 있으므로 시계 방향(73 = 0) 모서리는 파일 규칙(보각, 시작·끝 바꿈)으로 되돌린다 |
| SOLID·TRACE·3DFACE | 그대로(3DFACE 70 숨긴 모서리) |
| IMAGE·WIPEOUT | IMAGEDEF·IMAGEDEF_REACTOR 연결, 경계가 없으면 이미지 사각형 |
| VIEWPORT | R2000+ 전체 자료, 동결 도면층 이름 → 341 핸들. R2004+ 음영 플롯 방식 170은 읽은 1~3, 없거나 참조서 범위 밖이면 0(228차, `core/finalize.ts` `viewportShadePlotOf` — DWG BS도 같음). R12~R14에서 읽은 ACAD MVIEW 묶음은 R2000+에서 뺀다(141차 — AutoCAD가 쓴 R2000+ DXF에 0/78쌍). 그 묶음이 있고 0x8000이 없는 뷰포트의 90은 빠른 확대 128을 빼고 0x8000을 더한다(143차, `io/mview.ts` `viewportFlagsR2000` — AutoCAD 판 표본, 원본에 없는 격자 비트는 더하지 않음). R12는 ACAD MVIEW 확장 자료(142차, `io/mview.ts`): 읽은 묶음이 있으면 다시 읽은 값이 모델과 다른 칸만 모델 값으로 고치고(바꾸지 않은 뷰포트는 묶음 그대로, 꼴이 다른 묶음도 그대로), 없으면 모델로 만든다 — 플래그 칸(보기 모드·UCS 아이콘·스냅·격자·스냅 방식·등각 쌍·숨은선 출력)은 90 플래그에서, 빠른 확대는 늘 1(AutoCAD R12 판 표본) |
| MLINE | 스타일 핸들(없으면 Standard), 정점마다 요소 매개변수 |
| TOLERANCE·SHAPE | 그대로. SHAPE 이름을 모르면(DWG는 번호만 있다) AutoCAD처럼 2 대신 쉐이프 번호를 70에 쓴다(R12는 자리가 없어 `entity.shape_dropped`) |
| ACAD_TABLE | 블록 참조 부분은 모델에서. 표 자료는 같은 형식 계열(R2004까지 / R2007+)의 원본 태그가 있으면 그대로(342 표 스타일·343 블록 레코드는 다시 정함), 없으면 셀 배치(`io/tablecells.ts`)로 만든다: 병합(173 덮인 셀, 175·176 기준 셀의 열·행), 셀 재지정(R2007+ 91 / 그 전 177 플래그, 170 정렬, 63 배경색 + 283 0, 64 문자 색, 7 문자 스타일, 140 높이). 앱 표는 OPENCAD_TABLE + 표 스타일(행 종류)에서, AutoCAD 표는 원본 태그에서 온다. `table.synthesized`는 앱 표가 아닐 때만(다른 형식 계열로 옮겨 테두리 재지정이 빠지거나 셀 서식을 모를 때). DWG에서 읽은 표의 원본 태그도 DWG 리더가 같은 배치(`100 AcDbTable`부터)로 만들어 하위 클래스 표지 둘(AcDbBlockReference·AcDbTable)이 한 번씩 나간다(238차 확인) |
| MESH | AcDbSubDMesh(R2010+) |
| PDF·DWF·DGN UNDERLAY | 정의 객체가 있고 버전이 지원할 때(PDF R2010+, DWF·DGN R2007+) |
| ACIS(REGION·3DSOLID·BODY·…SURFACE) | 같은 계열(R2010까지 SAT 문자 / R2013+ SAB) 원본 태그가 있으면 그대로. DWG 본문에서 읽은 REGION·3DSOLID·BODY의 SAT 글(판 4.0 이상)은 R2000~R2010 DXF에 `100 AcDbModelerGeometry`·70 1·줄마다 1(255자 넘으면 3)로 쓰고, 3DSOLID는 R2007+에서 `100 AcDb3dSolid`·350 0을 붙인다(`io/acis.ts` satDxfTags — R2000·R2004에 없는 것은 AutoCAD 표본 꼴). 그 밖에는 와이어가 있으면 3D 폴리선(`entity.acis_as_wires`), 아니면 뺀다(`entity.acis_dropped`). ACIS 자료를 새로 만들지 않으므로 AutoCAD가 읽지 못하는 빈 ACIS 객체는 쓰지 않는다 |
| OLE2FRAME·OLEFRAME | DXF에서 읽은 원본 태그(OLE 자료 310 포함)는 R2000+에 그대로(모서리 10·11은 지금 자리로). DWG(R2000+)에서 읽은 OLE2FRAME은 그 자료로 `100 AcDbOle2Frame`·70·3·10·11·71·72·73·90·310·1을 만든다(73차). 둘 다 없으면 뺀다(`entity.ole_dropped`) |
| 모르는 객체·프록시 | 원본 태그(+ 프록시 그림 92/160·310)가 있으면 그대로, 없으면 뺀다 |

## 버전 변환(wconvert.ts)

| 대상 | 바꾸는 것 |
| --- | --- |
| R2007 미만 | MULTILEADER → 3D 폴리선(지시선)·선(걸이)·MTEXT·INSERT로 분해(`entity.mleader_exploded`). HELIX → SPLINE. DWFUNDERLAY·DGNUNDERLAY와 그 정의 빠짐(정의 빠짐도 판별 손실이 센다 — 726차) |
| R2004 미만 | ACAD_TABLE·ARC_DIMENSION·LARGE_RADIAL_DIMENSION → 그림 블록의 INSERT(블록이 없으면 먼저 지어 쓰고 — 치수 731차·표 732차 — 지을 수 없으면 뺀다). 트루컬러·투명도·그라데이션·MTEXT 배경은 쓰지 않는다(R2000은 표본 꼴 MTEXT 배경을 ACAD_MTEXT_BBRT 확장 자료로 — 140차) |
| R2010 미만 | MESH → 폴리페이스 POLYLINE(면이 4점보다 많으면 부채꼴 삼각형 — `io/mlexplode.ts` `meshPolyface`). PDFUNDERLAY·PDFDEFINITION 빠짐 |
| (DWG 쓰기) | R2004·R2000 DWG도 위 나선·메시·밑그림·호 길이/꺾기 반지름 치수를 같은 꼴로 쓴다(726차 — `io/dwg/writer/context.ts` `olderForm`, 같은 판 원본 본문은 그대로). 다중 지시선·표는 725차 |
| (같은 판 원본) | 위 종류(다중 지시선·표·나선·메시·밑그림·호 길이/꺾기 반지름 치수)를 그 판보다 옛 판 DXF에서 읽으면 리더가 원본 태그와 프록시 그림(92·310)을 남긴다(`rawkeep.ts`). 같은 판 DXF로 고치지 않고(지문 — 공통 칸·핸들 포함) 쓰면 바꾸지 않고 그대로 쓰고, 그 스타일·정의도 둔다(727차 — DWG의 같은 판 원본 본문처럼) |
| R2018 미만 | MTEXT 단은 단 객체·확장 자료로(`io/mtextcols.ts` — 나눌 근거가 없는 꼴은 단 정보 빠짐), 여러 줄 속성은 한 줄 속성 + ACAD_MLATT 기록으로(`io/mlattr-write.ts`) |
| R12 | LWPOLYLINE → POLYLINE, ELLIPSE·SPLINE → 2D/3D 폴리선 근사, MTEXT → 줄마다 TEXT, LEADER → 3D 폴리선, 위 변환 모두. XLINE·RAY·HATCH·MPOLYGON·TOLERANCE·MLINE·IMAGE·WIPEOUT 등은 뺀다(`r12.unsupported`). 배치는 하나(*Paper_Space)만, 블록 이름 $MODEL_SPACE·$PAPER_SPACE, 선종류 표에 ByBlock·ByLayer 없음, 하위 클래스 표지·소유자·OBJECTS·CLASSES·BLOCK_RECORD 없음, 확장 자료 1071 → 1070/1040(앱의 필드 기록 `OPENCAD_FIELD`는 조각 수를 1070으로도 읽는다 — 719차) |

옛 판에 칸이 없는 값은 쓰기 앞에서 `io/verloss.ts`가 맡는다(716차 — DWG 쓰기와 한 곳): `oldVersionForWrite`가 남기는 꼴로 바꾼 문서를 만들고, `versionLosses`가 꼴이 없어 빠지는 값을
종류마다 세어 `version.values_dropped`·`version.dimvars_dropped`·`version.header_dropped`·`version.objects_dropped` 경고로 돌려준다(기본값은 세지 않는다). 새 칸을 빼게 되면
`tests/robust/savekeep715.test.ts`의 「조용히 잃는 칸이 없다」가 잡는다.

바꾼 첫 객체는 원래 핸들을 이어받는다(그룹·정렬 표가 계속 가리키게). `WriteContext.converted`에 문서 객체 → 쓴 객체들을 남긴다.

## 표·객체(OBJECTS)

- DIMSTYLE: 변수 이름 → 그룹 코드(`core/dimvars.ts`), 버전에 없는 코드는 뺀다. 340(DIMTXSTY)·341~344(블록)·345~347(선종류)은
  이름을 핸들로 바꾼다(없으면 그 변수만 빼고 `dimstyle.ref_missing`). R12는 5·6·7 블록 이름.
  R2004·R2000은 R2007 변수 여덟을 `ACAD_DSTYLE_…` 확장 자료로(기본값이면 두지 않는다 — `core/dimvars.ts` DIM_OLD_XDATA, `io/recxdata.ts`, 716차).
  치수·지시선·공차의 재지정(DSTYLE)도 같은 판 문턱(`core/dimvars.ts` `dimCodeMinVersion`): R2004·R2000의 R2007 변수 여덟은 치수에 같은 묶음으로, R12의 화살 블록은 이름(5~7)으로,
  나머지는 빼고 저장 경고로 알린다(`io/recxdata.ts` `oldDimOverrides`, 718차).
- BLOCK_RECORD: R2004·R2000은 단위(70)를 ACAD 「DesignCenter Data」 확장 자료로(716차). 분해 허용·같은 축척(280·281)은 꼴을 몰라 알림.
- LAYER: 꺼짐은 음수 색, 동결·잠금 70, 플롯 290, 선가중치 370, 플롯 스타일 390(없으면 Normal), 투명도·설명은
  모델 값이 바뀌었을 때만 AcCmTransparency·AcAecLayerStandard 확장 자료를 다시 만든다(`io/recxdata.ts` — DWG 쓰기와 한 곳, 715차).
- STYLE: 트루타입 글꼴 이름·플래그는 ACAD 확장 자료(1000·1071 — `io/recxdata.ts`). SHX로 바꾼 스타일은 옛 이름·플래그를 뺀다(715차).
- VIEW: R2000+ 렌더 모드 281은 읽은 1~6, 없거나 참조서 범위(0~6) 밖이면 0(232차, `core/finalize.ts` `viewRenderModeOf` — DWG RC도 같음).
  보기 모드 71·렌즈 42·앞뒤 자르기 43·44는 한 묶음(233차, `viewProjectionOf` — 71은 0~31 정수, 42는 양수 유한, 43·44는 유한, 칸마다 아니면 0·50·0·0, R12도 같은 코드).
  DWG 보기 모드는 비트 1·2·4·16만 자리가 있어 71의 8(UCS 따라감)은 DWG로 쓰면 빠진다(전에도 0으로 써 잃음). 72·73은 상수.
  이 앱 화면(VIEW 복원·플롯 뷰 범위)은 원근·자르기를 쓰지 않는다 — 저장에서만 지킨다.
- UCS: R2000+ 고도 146은 읽은 유한한 값, 없거나 유한하지 않으면 0(235차, `core/finalize.ts` `ucsElevationOf` — DWG는 Y 축 바로 뒤 BD, 같은 함수).
  79는 참조서대로 늘 0, 346(기준 UCS)·71/13(직교 원점 묶음)은 쓰지 않는다(DWG 뒤 BS 둘·핸들 둘도 0). 이 앱 UCS 복원·현재 고도는 146을 쓰지 않는다 — 저장에서만 지킨다.
- BLOCK_RECORD: 340 배치, R2007+ 70 단위·280 분해 가능·281 축척 가능.
- 객체: DICTIONARY·ACDBDICTIONARYWDFLT·LAYOUT(+AcDbPlotSettings)·PLOTSETTINGS·MLINESTYLE·MLEADERSTYLE(원본 태그 또는 모델 값)·
  TABLESTYLE(원본 태그, 배치(R2004 / R2007 / R2010+)가 대상 버전과 다르면 값(`io/tablestyle.ts`)으로 다시 만든다. 없으면 Standard)·
  FIELD(원본 태그, R2007 전후로 값 배치가 바뀌면 모델 값 `field`로 다시 만든다(`io/fields.ts`), R2004부터)·SCALE·IMAGEDEF(+REACTOR)·PDF/DWF/DGNDEFINITION·SORTENTSTABLE·
  GROUP·XRECORD(280 복제 플래그 + 자료)·SPATIAL_FILTER·ACDBPLACEHOLDER, 그 밖의 종류는 읽을 때 남긴 원본 태그(`GenericObject.raw`).
  원본 태그가 없는 종류(DWG 리더가 해석하지 않은 VISUALSTYLE·MATERIAL 등)는 뺀다(`object.no_data`).
  DWG에서 읽은 DICTIONARYVAR는 DWG 리더가 푼 원본 태그(100 DictionaryVariables·280·1 — 표지는 237차부터, DXF에서 읽은 것과 같은 꼴)를 쓴다.
  DWG의 DBCOLOR(색상표 색)는 원본 태그 없이 색(62·420·430)으로 쓴다(R2004+).
- 버전에 없는 객체 종류(MLEADERSTYLE·VISUALSTYLE … R2007+, TABLESTYLE R2004+ 등)는 그 버전에서 뺀다. SCALE과 주석 축척
  컨텍스트 데이터(ACDB_…CONTEXTDATA_CLASS 14종)는 R2000부터 쓴다(AutoCAD도 R2000 DXF에 SCALE을, SAVEFIDELITY 0이면 레코드를 쓴다).
  레코드의 클래스 판(`AcDbObjectContextData` 70)은 저장 버전 값(AC1024 이상 4, 그 전 3)으로, 다중 지시선 레코드의 R2010+ 태그
  (271·272·273, 지시선 선 재지정)는 R2007 이하에서 뺀다(`io/annoscale.ts`).
- 이 버전에 맞게 다른 종류로 바꾸거나 나눈 도형(위 표)이 확장 사전을 잃으면 그 확장 사전과 그 아래 객체(주석 축척 레코드 등)도 쓰지 않는다.
- 주석 치수(AutoCAD 레코드를 가진 치수)의 DSTYLE DIMSCALE(40)은 AutoCAD 값으로 쓴다: 치수 스타일이 주석이면 재지정 없음, 아니면 0.
  읽을 때(`readCadFile`)는 보이는 축척의 배율을 재지정으로 넣어 이 앱이 다시 그릴 때 그 크기가 되게 한다.
- 원본 태그에 구조를 깨는 값(0번 코드, 8비트 정수 280~289가 범위 밖 등)이 있는 XRECORD·모르는 객체는 통째로 뺀다
  (`object.corrupt_dropped`). DWG 리더가 일부 XRECORD 자료를 잘못 풀어 이런 값이 생긴다(아래 알려진 문제).

## 모델이 해석하지 않은 구역

THUMBNAILIMAGE·ACDSDATA 등은 리더가 원본 태그(`doc.rawSections`)로 남기고 쓰기가 그대로 쓴다.
ACDSDATA는 원본과 대상이 모두 R2013+일 때만, THUMBNAILIMAGE는 R2000+일 때만 쓴다. R12에는 쓰지 않는다.
ACDSDATA의 ACIS 형상 레코드(`320` 핸들 + `2 ASM_Data`)는 ACIS 객체로 쓰는 도형 것만 남긴다(지운 솔리드·와이어로 바꾼 솔리드의 레코드는 뺀다).

## 리더 보강(왕복용)

- 모르는 객체·ACAD_TABLE·ACIS 객체의 AcDbEntity 다음 원본 태그(`raw`, `rawVersion`), 모르는 OBJECTS 객체의 원본 태그.
- 표 머리(TABLE)의 핸들·확장 사전·반응자·확장 자료(`doc.tableHeads`), 헤더 변수의 원래 그룹 코드(`doc.headerCodes`).
- THUMBNAILIMAGE(구역 이름 뒤 태그가 SECTION 레코드 안에 있다)·ACDSDATA·모르는 구역(`doc.rawSections`).
- MULTILEADER의 모델에 없는 값(`props`), IMAGE의 IMAGEDEF_REACTOR(`imageDefReactor`), XRECORD의 280 복제 플래그,
  ATTDEF·ATTRIB 잠금(R2010+의 두 번째 280), 표 셀 문자(171마다, R2007+ 302 / 그 전 2·3 + 1), IMAGE·WIPEOUT의 340 = 0은 없음으로,
  HELIX의 12(축)를 시작 접선으로 읽지 않음.

## 새 도면(src/core/newdoc.ts)

AutoCAD 기본 서식과 같은 뼈대: 도면층 0, 선종류 ByBlock·ByLayer·Continuous, 문자 스타일 Standard(arial.ttf, Arial),
치수 스타일(미터: ISO-25 현재 + Standard, 인치: Standard), 다중선·다중 지시선·표 스타일 Standard, 축척 목록,
플롯 스타일 이름 사전(Normal), Model + Layout1(미터: ISO A3 420 × 297 mm, 인치: ANSI A 11 × 8.5 in, none_device),
*Active 뷰포트, 헤더(acad.dwt 기본값 + 미터 차이값, `$INSUNITS` 4/1, `$MEASUREMENT` 1/0, `$TEXTSIZE` 2.5/0.2 …).
모든 항목에 핸들·소유자가 있고 `$HANDSEED`가 다음 핸들이다(편집 세션의 `newHandle()`이 이어서 쓴다). finalizeDocument를 거친다.

## 검증(tests/dxf/writer*.test.ts)

- `writer.unit.test.ts`(도면 없이): 모든 버전 ASCII·이진, 문서 불변, `\U+`·코드 페이지, 핸들, MTEXT 조각, TEXT 정렬,
  해치 시계 방향 호, 치수 스타일·뷰포트 핸들, DSTYLE, R12, 버전 변환, ACIS·OLE, 잘못된 XRECORD, 원본 구역, entityTags.
- `writer.roundtrip.test.ts`: 모든 DXF 비교 도면 × AC1015…AC1032(+ AC1015·AC1032 이진).
  `summarize(readDxf(writeDxf(doc)))` = 쓰기가 정한 문서(WriteContext가 바꾼 객체)의 요약, 그리고 구조 검사
  (핸들 겹침 없음, 가리키는 핸들이 모두 있음, `$HANDSEED` > 최대 핸들, 구역·블록·표 짝, R2007 이전 ASCII).
- `writer.ezdxf.test.ts`: 모든 DXF 비교 도면 × AC1009…AC1032(+ 이진): ezdxf가 읽고 audit 오류 없음, 고친 항목 없음
  (아래 허용 항목 제외), ezdxf 요약 = 우리 요약.
- `writer.dwg.test.ts`: DWG 비교 도면(samples·all-samples·templates) → AC1032·AC1015·원본 버전: 왕복 요약·구조·ezdxf.
- `writer.newdoc.test.ts`: 새 도면(미터·인치, 빈 도면·표본 객체를 넣은 도면) × AC1009…AC1032: 왕복·구조·ezdxf(고친 항목 없음).
- `dxfsave126.test.ts`: 앞 0·겹친·핸들 없는 도형·폴리선, 2^53을 넘는 핸들, 16진 16자 `$HANDSEED` 문서의 바이트·경고가 125차 판과 같은지(네 판 × ASCII·이진),
  새 핸들·핸들 정하기를 125차 길(문자열 `Set`·`BigInt`)과 무작위로 견줌(2^52 경계, 16자 씨앗 포함).

왕복 비교에서 맞추는 의도된 차이(`writer.helpers.ts`): R2004 이전 트루컬러 없음, 정렬된 TEXT의 11, R2007 이전 `\U+`,
`$DWGCODEPAGE`·`$INSUNITS`를 늘 씀. ezdxf 비교에서 맞추는 표기 차이: `\U+`(ezdxf는 문자열만,
우리 리더는 이름만 푼다), 캐럿 표기(ezdxf는 그대로 두고 우리 리더는 푼다), ezdxf가 읽을 때 만드는 Defpoints 도면층.

ezdxf가 고치지만 문제가 아닌 것: 사전(DICTIONARY)에 붙은 확장 사전(AutoCAD에서는 올바른 구조)을 ezdxf는 지우고 그 안의
XRECORD를 "소유자 없음"으로 지운다. 원본 DXF를 읽을 때도 똑같이 고친다.

ezdxf 결과는 파일 내용 해시로 `.runtime/dxfw-cache`에 캐시하고, 쓴 파일은 `.runtime/dxfw-test`에 둔다.

## 알려진 한계

- ACIS 자료를 새로 만들지 않는다(다른 계열 버전으로 쓰거나, SAT 글을 옮기지 못하는 DWG ACIS 객체 — SURFACE 계열·R13·R14의 판 1.x·R2013+ DWG — 는 와이어로 쓰거나 빠진다).
  OLE 자료도 읽은 것만 옮긴다(새로 만들지 않음).
- ACAD_TABLE을 다른 형식 계열로 쓰면 셀 테두리 재지정·표 수준 재지정(93~96)·블록 셀이 빠진다(병합·정렬·문자 높이·색·채우기는
  남는다, 그림 블록은 그대로라 보이는 모양은 같다). 앱 표는 잃는 것이 없다.
- 표 항목의 모델에 없는 값(LAYER 347 재질·348 시각 스타일, VPORT 348, BLOCK_RECORD 310 미리 보기 그림 등)은 쓰지 않는다
  (AutoCAD가 기본값으로 다시 만든다).
- 원본 태그로 쓰는 객체(모르는 객체·XRECORD·TABLESTYLE 등)는 읽은 버전의 태그 그대로다. 버전을 낮춰 쓸 때 그 객체의
  버전별 차이는 고치지 않는다.
- 여러 단 MTEXT(90차): R2000~R2013 꼴(단마다 MTEXT, 첫 단의 ACAD 확장 자료)은 같은 꼴 버전으로 쓰면 그대로, R2018로 쓰면 첫 단 자리의
  한 객체(이어 붙인 글, 단 자료)로 합친다. R2018 꼴(`columns`)을 R2013 이하로 쓰면 단 정보를 확장 자료로 옮기고, 단이 둘 이상이면 문단 끝·단 나누기에서
  단 객체로 나눈다(새 핸들, 첫 단이 가리킨다). AutoCAD가 같은 도면을 R2018·R2007로 쓴 짝 24개 객체와 값·글이 같다. 흐름 거꾸로·왼쪽 위가 아닌
  부착점은 근거가 없어 단 정보를 빼고 한 MTEXT로 쓴다.
- DWG에서 읽은 문서: DWG 리더가 해석하지 않은 객체(VISUALSTYLE·MATERIAL 등)는 원본 태그가 없어 빠진다(DICTIONARYVAR는 표지 100·280·1로 풀어 쓴다 — 표지는 237차부터).
  DWG 리더가 XRECORD의 8비트 값(280~289)을 16비트로 읽어 자료가 어긋나는 경우가 있고(예: sample_AC1018.dwg의
  AcDb_Thumbnail_Schema), 그런 XRECORD는 빠진다.
- 대상 버전이 R2004 이전일 때 MULTILEADER 분해는 화살촉을 그리지 않는다(지시선·걸이·문자·블록만). DWG 쓰기도 R2004·R2000에서 같은 함수(`io/mlexplode.ts` `explodeMLeaderWith`)로 나눈다(725차).
  문자 스타일·블록 내용의 이름은 문서에서 푼다(`mleaderNames` — 725차 전에는 표·블록을 정하기 전에 쓰기의 표로 풀어 늘 Standard·블록 참조 없음).
- R12의 곡선 근사는 크기의 1/1000 허용 오차다.
