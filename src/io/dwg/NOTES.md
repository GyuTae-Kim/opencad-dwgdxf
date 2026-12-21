# DWG 리더·쓰기 메모

ODA 공개 사양(Open Design Specification for .dwg files 5.4.1)만 보고 만든 독자 구현이다.
사양과 실제 파일이 다른 곳은 표본(AutoCAD가 저장한 예제 도면)으로 확인해 코드 주석에 남겼다.

## 구성

| 파일 | 내용 |
| --- | --- |
| `bitstream.ts` | 비트 단위 읽기(B·BB·3B·BS·BL·BLL·BD·DD·RC·RS·RL·RD·MC·MS·H·T·TU·TV·CMC·ENC·BE·BT·OT) |
| `crc.ts` | CRC8(16비트 표 — 127차부터 8바이트씩 셈하는 표 여덟 개, 바이트씩과 같은 값)·CRC32·R2004 페이지 체크섬 |
| `lz77.ts`, `lz77r21.ts` | R2004 압축, R2007 압축 풀기(R2004 풀기는 127차부터 닫힘 없이, 짧은 글자 줄은 바이트씩·겹치지 않는 긴 되풀이는 `copyWithin`) |
| `container/r2000.ts` | R13~R2000 파일 머리·섹션 위치 |
| `container/r2004.ts` | R2004·R2010·R2013·R2018: 0x6C 헤더 XOR, 페이지 지도, 섹션 지도, 페이지 머리 마스크 |
| `container/r2007.ts` | R2007: Reed–Solomon 블록 풀기(끼워 짠 바이트만 꺼내고 오류 정정은 하지 않음), 페이지·섹션 지도 |
| `header.ts`, `classes.ts`, `handles.ts` | 헤더 변수, 클래스, 객체 지도(127차부터 `HandleMap` — `src/core/handlemap.ts`, 조밀한 핸들은 자리 표) |
| `streams.ts` | R2007+ 문자열 흐름 위치 |
| `objects/reader.ts` | 객체 머리·공통 자료·공통 핸들·EED |
| `objects/tables.ts`, `objects/nonentities.ts`, `objects/entities.ts` | 객체별 해석 |
| `objects/table.ts` | ACAD_TABLE 셀(옛 읽기, `tablecodec.ts`로 풀지 못할 때만) |
| `tablecodec.ts` | 표·테이블 스타일 본문 배치(읽기·쓰기가 같은 배치 함수): R2010+ 표 내용·셀 스타일·값, 옛 셀·표 재지정, 두 스타일 배치 |
| `tablemodel.ts` | 표 본문 ↔ 셀 배치(`io/tablecells.ts`), 스타일 본문 ↔ 스타일 값(`io/tablestyle.ts`) |
| `objects/tableraw.ts` | 표·테이블 스타일 → DXF와 같은 원본 태그(`raw`) |
| `objects/field.ts`, `objects/rawtags.ts` | FIELD·FIELDLIST, 그리고 DXF 원본 태그로 푸는 객체(DIMASSOC, 주석 축척 자료, 동적 블록 객체) |
| `dyncodec.ts` | 동적 블록 객체 본문 ↔ DXF 원본 태그(읽기·쓰기, 아래 "동적 블록 객체") |
| `ctxcodec.ts` | 주석 축척 컨텍스트 데이터 14종 본문 ↔ DXF 원본 태그(읽기·쓰기, 아래 "주석 축척 컨텍스트 데이터") |
| `build.ts` | 문서 조립(표 → 도형 → 블록 순서·속성·정점·배치·헤더 이름 풀기). 종류·읽은 도형은 `HandleMap`, 넣은 도형은 `HandleSet`(127차) |
| `rawbody.ts` | 모델이 일부만 담는 객체의 원본 본문 보관(`dwgRaw`)과 지문(127차부터 바꾸개가 바꿀 값이 없으면 바꾸개 없이 같은 글로 셈) |
| `r12.ts` | R12(AC1009)·R10(AC1006)·R9(AC1004)·R2.6(AC1003)·R2.10(AC2.10) 읽기: 바이트 단위 고정 배치(머리 변수·표·객체·블록 구역)를 R12 DXF 태그로 바꾼다. 객체 태그는 4,096개씩 묶어 DXF 리더에 넘기고, 읽은 자리는 파일 길이 비트 표에 둔다(127차) |
| `writer/*` | DWG 쓰기(아래 "쓰기" 절) |

## 버전별 상태

| 버전 | 표본 | 상태 |
| --- | --- | --- |
| AC1012 (R13) | 없음 | R14와 같은 경로로 읽는다(검증 못 함) |
| AC1014 (R14) | sample_AC1014 | 기준과 일치(알려진 기준 차이 제외) |
| AC1015 (R2000) | sample_AC1015 | 일치 |
| AC1018 (R2004) | sample_AC1018 | 일치 |
| AC1021 (R2007) | sample_AC1021, 예제 5종 | 일치 |
| AC1024 (R2010) | sample_AC1024 | 일치 |
| AC1027 (R2013) | sample_AC1027 | 일치 |
| AC1032 (R2018) | sample_AC1032, 예제·서식 20종 | 일치 |
| AC1009 (R11·R12) | AutoCAD R11 짝(DWG·DXF) 2개, 공개 도면 39개 | `r12.ts`: R12 DXF 태그로 바꿔 DXF 리더로 읽는다. 짝 DXF와 셰이프 이름만 다르다(이름은 셰이프 파일에 있다) |
| AC1006 (R10) | 형식 설명 저장소의 AutoCAD R10 객체별 표본 32개, LibreDWG 시험 도면 2개 | `r12.ts`: R12와 같은 길(아래 "R10"). R11 2D 짝과 같은 도면 13개 중 12개가 X·Y·크기·각도·문자·블록까지 같다(셰이프 이름만 다름) |
| AC1004 (R9) | LibreDWG 시험 도면(짝 DXF·그리기 스크립트 포함), 형식 설명 저장소의 빈 도면 | `r12.ts`: R10과 같은 길(아래 "R9"). 짝 DXF와 객체 27개(모형 16·블록 2·치수 블록 9) 중 셰이프 이름만 다르다 |
| AC1003 (R2.6) | LibreDWG 시험 도면 2개(짝 DXF·그리기 스크립트 포함) | `r12.ts`: R9와 같은 길(아래 "R2.6"). 짝 DXF와 객체 79개 중 셰이프 이름만 다르다 |
| AC2.10 (R2.10) | LibreDWG 시험 도면 2개(짝 DXF·그리기 스크립트 포함) | `r12.ts`: R2.6과 같은 길(아래 "R2.10"). 짝 DXF와 모두 같다(셰이프 이름만 다름). REPEAT…ENDREP은 배열 블록 참조로 접는다 |
| R2.5(AC1002)·R1.x | 형식 설명뿐(R2.5), LibreDWG R1.4 시험 도면 1개 | `dwg.unsupported_version`(84차부터 `AC1.40` 꼴도 DWG로 알아본다) |

시험:
- `tests/dwg/oracle.test.ts`: 요약 비교(엔진 → DXF → ezdxf). 34개 표본 모두 일치.
- `tests/dwg/deep.test.ts`: 객체 필드 단위 비교(같은 DXF를 DXF 리더로 읽은 것). 34개 모두 일치(제외 필드는 파일 머리말에 근거).
- `tests/dwg/bitstream.test.ts`: 사양 2장의 예(BS·BL·MC·MS·핸들), 압축·CRC.
- `tests/dwg/robust.test.ts`: 빈 파일·다른 형식·AC1009·잘린 파일·바이트 뒤섞기·진행률·도형 수 제한.
- 개발 중에는 AutoCAD가 저장한 `samples-dxf`와도 요약·객체·표·헤더를 맞춰 보았다(`.runtime/dbg/cmp3.ts`, `deep3.ts`, `deep4.ts`).
  기준(엔진)과 AutoCAD DXF가 다를 때는 AutoCAD 쪽을 따랐다.

속도: 1 MB 표본 하나를 처음 읽을 때 30~60 ms, 예열 뒤 11~21 ms(Node 23, M 계열 Mac).

## 사양과 다른 점(표본으로 확인)

- 객체 지도: 구역(최대 2032바이트)마다 핸들·위치 기준을 0으로 되돌린다.
- 헤더 `$MENU`는 R2004 이후에도 있다. R2013+ `REQUIREDVERSIONS`(BLL)의 길이 필드는 3B가 아니라 고정 3비트다.
- 클래스(R2004+): 만든 DWG 버전·유지보수 버전은 BS가 아니라 BL이다.
- R2010+ 객체 크기(MS)는 핸들 흐름 크기(MC) 뒤부터 센다.
- R2007+ 표 레코드에는 외부 참조 번호(BS)가 없다(AutoCAD는 64 비트를 늘 1로 쓴다. 다른 리더는 이 비트가 0이면 번호를 읽는다).
- R13·R14 LAYER의 "켜짐" 비트는 실제로 꺼짐(1 = 꺼짐)이다.
- STYLE: 첫 비트가 쉐이프 파일(70 비트 1), 둘째가 세로 쓰기(비트 4)다.
- ENC 색 0x4000(DBCOLOR 참조)이면 RGB BL이 자료에 없다.
- INSERT·ACAD_TABLE의 소유 객체 수(R2004+)는 속성이 있을 때만 있다.
- MULTILEADER의 화살촉 목록은 R2007까지만 있다. MLEADERSTYLE의 새 형식 필드는 R2010+ 또는 ACAD_MLEADERVER 확장 자료가 있을 때만.
- LEADER: R2010+에는 글 상자 높이·폭이 없다(주석 MTEXT의 실제 범위로 채운다). 걸이선 점은 저장되지 않아
  AutoCAD처럼 마지막 선분이 15°보다 기울면 화살촉 크기만큼 수평선을 덧붙인다.
- R2013+ SPLINE: 맞춤점 방식이면 맞춤 자료가 온다. DXF 70은 AutoCAD가 같은 도면을 DXF로 쓴 값과 같게: 첫 값 1인 맞춤점 스플라인만
  1024 + 매듭 매개변수 비트(32 현 길이·64 제곱근·128 균일), 닫힘(플래그 4)은 1(`splineflags.ts`). 평면 비트 8은 점으로 정한다(DWG에 없음).
  R2000~R2010의 맞춤 자료(종류 2)는 현 길이 맞춤점 방식(1024 + 32 — AutoCAD가 그 DWG를 DXF로 쓴 값).
- 맞춤 자료만 온 스플라인(열린 곡선, 맞춤 공차 0)은 AutoCAD가 DXF에 함께 적는 조정점·매듭을 채운다(`fitSplineAcad`, src/geom/curves.ts):
  3차, 조정점 = 맞춤점 + 2, 매듭 = 정규화하지 않은 맞춤점 매개변수(현 길이·제곱근·1씩) 양끝 4겹, 끝 접선이 있으면 그 벡터가 그 끝의 1차 도함수,
  없으면 2차 도함수 0. AutoCAD가 같은 도면을 쓴 DWG·DXF 짝 22개(현 길이·균일, 맞춤점 2·4개, 접선 있음·없음)에서 조정점이 1e-12 안으로 같다.
  닫힌 곡선·근사 공차는 계산을 몰라 비워 둔다(그릴 때 맞춤점 보간).
- 2D 폴리선 정점의 Z는 파일 값 그대로 둔다(고도로 바꾸지 않는다 — AutoCAD DXF도 그대로 적고, 그릴 때는 고도를 쓴다).
- R2018 여러 줄 속성: 끼워 넣은 MTEXT의 공통 자료가 entmode부터 오고, 핸들은 문자 스타일 다음에 이어진다.
  그 전 판(R2000~R2013, R14 표본도)은 한 줄 속성 + 확장 사전의 ACAD_MLATT·ACAD_XREC_ROUNDTRIP XRECORD다(DXF와 같은 꼴 — `io/mlattr.ts`, 쓰기 `io/mlattr-write.ts`).
  XRECORD의 점(10)은 DWG에서 3RD 한 칸이다.
- R2007 섹션 지도의 이름 길이는 끝 0을 포함한 바이트 수다. R2007 압축의 첫 명령은 소비한 뒤 2바이트를 건너뛴다.
- PDFUNDERLAY 등: 돌출 방향, 삽입점, 회전, 축척 순서(사양에 없음).
- 표 객체의 색(TC)은 모든 버전에서 R2004+ CMC 배치다. R2007+ 값 종류 4(문자열)는 자료 흐름의 BL 바이트 수 + UTF-16LE(끝 0 포함).
- R2007 옛 표 셀에는 문자 TV가 없다(문자는 셀 끝의 값에 있다). 재지정 플래그 0x40000에는 자료가 따르지 않는다.
- R2010+ TABLESTYLE의 셀 스타일 목록은 항목마다 BL 하나(키, ID와 같은 값)가 셀 스타일 앞에 있다. 테두리 모서리 플래그는
  1 위·2 가로 안쪽·4 아래·8 왼쪽·0x10 세로 안쪽·0x20 오른쪽, 셀 스타일 클래스는 1 레이블·2 데이터.
- DIMASSOC(사양에 없음): H 330 치수, BL 90, B 70, RC 71, 점 참조마다 TV 1 클래스, RC 72, BL 경로 수 + H 331…, BS 73, BL 91,
  BL 교차 경로 수 + H 332…, BD 40, 3BD 10, B 75(DXF는 40·10 다음에 332가 온다).
- 주석 축척 컨텍스트 데이터(AcDbObjectContextData): 판(BS 70) 다음 비트 하나가 DXF 290이고 사양의 "확장 사전 파일 있음" 비트는
  없다. 판은 AC1024 이상 4, AC1021 파일 3(표본). 종류별 배치는 아래 "주석 축척 컨텍스트 데이터".
- 동적 블록 객체(사양에 없음): 아래 "동적 블록 객체" 절.
- 익명 블록 이름은 접두("*D")만 저장되고 블록 제어 목록 순번을 붙인다. R2007 이전으로 저장한 동적 블록은
  익명 *U 블록 + AcDbDynamicBlockTrueName 확장 자료이므로 본래 이름으로 되돌린다(이름이 접두 "*U"뿐일 때만.
  "*U17"처럼 번호까지 저장된 이름은 다른 프로그램이 쓴 것으로 보고 그대로 둔다 — 엔진도 그렇게 읽는다).

## 모델 규칙 적용

- 해치 호·타원 경계는 반시계 순서 각도로 바꾼다(시계 방향은 start = 2π − end, end = 2π − start).
- 문자열은 R2007 이전 코드 페이지(`core/codepage.ts`), R2007+ UTF-16. 문자 내용의 `\U+XXXX`와 MTEXT 서식은 그대로 둔다.
  이름(표 레코드·배치·다중선 스타일·속성 태그)의 `\U+XXXX`·`\M+…`는 DXF 리더처럼 풀어 둔다(쓰기가 코드 페이지 밖 글자를 다시 감춘다).
  724차부터 머리말 글 변수, 도형이 아닌 객체의 모든 글(사전 항목 이름·그룹 설명·도면 변수 사전 값·XRECORD·설명·페이지 설정 이름 …), 확장 자료 글(도형의 것도)도
  푼다(`bitstream.ts` `plain` — 객체 읽기 `begin`이 객체마다 정한다). 도형의 글(문자 내용)은 DXF 리더처럼 그대로 둔다(렌더러가 푼다).
- TEXT·ATTRIB·ATTDEF 문자 자료 플래그 0x02는 "맞춤점이 기본값 (0, 0)"이다(AutoCAD가 같은 도면을 쓴 DXF의 11이 (0, 0)). 쓰기는
  맞춤점이 (0, 0)일 때만 0x02를 쓰고, 왼쪽 맞춤이 아닌데 맞춤점이 없으면 삽입점을 맞춤점으로 쓴다(그리기가 삽입점을 쓰는 것과 같게).
- 2D 폴리선 정점 Z는 폴리선 고도로 채운다. 폴리페이스 면 번호는 끝의 0을 뺀다(DXF와 같게).
- 배치 블록 도형(속성 포함)은 `paperSpace = true`. VIEWPORT `id`는 배치마다 1부터, `status`도 같은 값.
- R13·R14 VIEWPORT 보기 정보는 ACAD "MVIEW" 확장 자료에서 읽는다(`io/mview.ts`, R12 DXF·R12 DWG와 같은 해석). 쓸 때(R2000+)는 제 칸에 쓰고 묶음은 뺀다(141차, 아래 쓰기 규칙).
- R12(`r12.ts`)가 형식 설명(`dwg_ac1009.ksy`)과 다른 곳(실제 파일로 확인): 정점도 추가 플래그가 색·고도보다 먼저다.
  구역 크기와 블록 주소는 맨 위 두 비트만 표시(0x40)이고 나머지가 값이다(16MB가 넘는 블록 구역이 있다). 헤더 변수 위치는 설명의 순서대로 세면 맞고
  주석의 오프셋 몇 개가 틀렸다. 익명 블록 이름은 표 이름 + 표 번호(AutoCAD DXF와 같다), 치수 문자 공백 한 칸은 빈 글이다.
- R10(`r12.ts`, 82차 — 공개 형식 설명 `dwg_ac1006.ksy`(CC0)와 AutoCAD R10 표본으로 확인): 머리 변수와 표 자리는 R12와 같고 R12가 뒤에 더한 변수만 없다
  (R12 리더가 읽는 변수 91개의 위치가 같고 12개는 R10 머리 밖). 머리 끝에 CRC·구분자가 없어 객체 구역이 머리 바로 뒤에 온다. 표 레코드에는 이름 뒤 used(2)와 끝 CRC가 없다(블록 시작 주소는 이름 바로 뒤 +33).
  객체에는 추가 플래그·확장 자료·뷰포트 번호·끝 CRC가 없고, 선종류 번호가 1바이트, 고도가 두께보다 먼저다(선·점·3D 면은 고도 칸 없이 Z를 빼는 비트).
  본문 없는 POLYLINE·ENDBLK는 8바이트다. 종류 21은 Z가 늘 있는 3D 선, 치수의 호 정의점은 3D 점, 지시선 길이는 수 하나다.
- R9(`r12.ts`, 83차 — 공개 형식 설명 `dwg_ac1004.ksy`(CC0)와 LibreDWG 시험 도면·짝 DXF로 확인): R10과 같고, 머리가 0x3ef에서 끝나며(객체 구역이 바로 뒤,
  코드 페이지·UCS·뷰포트 표 없음) 0x76은 PLINEGEN이 아닌 객체 수, 0x156은 뜻 모를 칸이다(R12 리더가 읽는 나머지 변수 75개는 같은 자리). 핸들이 없다.
  선·점은 2D이고 고도 칸이 있다(고도가 Z). 3D 선·3D 면은 점마다 Z가 있는지 플래그 2(0x01~0x08)로 알리고(없으면 고도) 3D 면에는 모서리 숨김 칸이 없다.
  치수의 점은 모두 2D이고 복제 점·지시선 칸이 없다. 돌출 방향 칸이 없다. 블록 객체는 도면 좌표 그대로이고 블록 기준점이 그 자리다(R10판은 기준점 0).
- R2.6(`r12.ts`, 84차 — `dwg_ac1003.ksy`(CC0)와 LibreDWG 시험 도면·짝 DXF로 확인): 객체·표 배치가 R9와 같다(형식 설명은 도면층 번호를 1바이트 + 플래그 1바이트로 나누지만 R9의 2바이트 도면층과 같은 자리).
  머리 변수 자리도 R9와 같고(같은 두 예외), 변수 수(0x11)가 122이면 DIMALTF·DIMLFAC까지 0x3d5, 아니면 0x3c5에서 끝난다. 추가 구역이 없다(0x24는 블록 구역 끝, 0x28은 모를 칸).
- R2.10(`r12.ts`, 85차 — `dwg_ac2_10.ksy`(CC0)와 LibreDWG 시험 도면·짝 DXF로 확인): 머리·표·객체 배치가 R2.6과 같고 머리 변수가 BLIPMODE(0x2e3) 뒤 0x2e5에서 끝난다
  (0x251~0x2e1은 R2.6에도 있는 모를 칸). 종류 5 REPEAT(본문 없음)·6 ENDREP(s2 열 수, s2 행 수, f8 열 간격, f8 행 간격)은 DXF 태그 REPEAT·ENDREP(70·71·40·41)로 내고,
  DXF 리더(`io/dxf/repeat.ts`)가 사이 객체를 익명 블록에 넣어 배열 블록 참조로 접는다. 행이 Y 방향인 근거는 표본 도면의 $EXTMAX(Y 8 — 점 (1,7)이 2행)다.
- JUMP(18): 머리 바로 뒤 4바이트 주소(맨 위 바이트 0x80 = 추가 구역 안 위치, 0 = 파일 안 위치). R10 표본은 객체 구역의 JUMP가 추가 구역의
  폴리선 머리로 가고, 거기서 JUMP로 객체 구역의 정점으로 돌아온다. 따라가 읽고, 구역 끝에 닿으면 JUMP 다음으로 돌아온다(0x40 블록 구역은 표본 없음).
- 트루컬러의 ACI: AutoCAD 팔레트(명도 255·204·153·127·76)로 가장 가까운 색. 색상표 색은 DBCOLOR의 RGB·이름.
  해치 그라데이션 색은 색마다 저장된 ACI(BS)를 쓴다.
- 하이퍼링크(PE_URL), 도면층 설명(AcAecLayerStandard), 도면층 투명도(AcCmTransparency), 문자 스타일 글꼴(ACAD 1000·1071)은 확장 자료에서 꺼낸다.
  도면층·문자 스타일 것은 쓸 때 모델 칸과 견주어 다르면 다시 만든다(715차 — `io/recxdata.ts`, DXF와 한 곳. 전에는 DWG 쓰기가 옛 확장 자료를 그대로 썼다).
- 옛 판 도형의 AutoCAD 왕복 확장 자료(137차 — 같은 도면을 AutoCAD가 여러 판으로 쓴 표본으로 확인, `xdata.ts`): R13·R14 ACAD "RTLwPs" 1070 = 0x80 | 선가중치 번호,
  R2000 이하 "RTTcAl" 1070 = R2004+ ENC 낱말(플래그·색 번호), 1071 = 0xC2RRGGBB, 다음 1000 = 색상표 이름 또는 `$$NoName$$`. 선가중치·트루컬러를 여기서 읽고
  자료는 그대로 둔다. "RTMaterial"(1005 재질 핸들)과 RTTcAl의 투명도 플래그(값 없음)는 쓰지 않는다. R2000·R2004+로 쓸 때의 정리는 아래 쓰기 규칙(138·139·141차).
- 옛 판 MTEXT의 여러 줄 문자 저장 묶음(140차, `xdata.ts` `applyMTextSaveXData`): ACAD "MTEXTBEGIN" (1070 73, 1070 줄 간격 방식)(1070 44, 1040 배수)(1070 74, 1070 0) "MTEXTEND" —
  AutoCAD는 R14·R2000 DWG와 R2000 DXF의 모든 MTEXT에 두고(실제 도면 R2000 DWG 65/65·DXF 64/64, 값은 제 칸과 같다) 줄 간격 칸이 없는 R14 이하에서는 이것이 그 값이다.
  "ACAD_MTEXT_BBRT" (1071 91 배경 플래그)(1040 46 배율)(1071 64 0xC2RRGGBB)(1000 65·66 이름)(1071 442 0) "ACAD_MTEXT_BERT" — 배경 칸이 없는 R2000 이하의 배경 채우기
  (표본 MTEXT 2개 — AutoCAD R2004+ 판은 플래그 1·배율 1.25·같은 RGB). 꼴이 맞을 때만 R14 이하 DWG의 줄 간격, R2000 이하 DWG·DXF의 배경으로 읽고 자료는 그대로 둔다.
- R2018 MTEXT 단 높이의 음수 값은 AutoCAD DXF처럼 0으로 둔다. 평면 스플라인은 법선과 70 비트 8을 둔다.
- VIEW의 종이 공간 비트(DXF 70 비트 1)는 VPORT와 같은 머리(렌즈·앞뒤 자르기·보기 모드·R2000+ 렌더 모드·R2007+ 조명 칸) 뒤의 B다 — 쓰기와 같은 배치로 읽어 `flags`에 둔다
  (153차 — 전에는 비틀림 뒤를 읽지 않아 종이 공간 뷰가 모형 뷰가 됐다. 본문이 짧으면 전처럼 둔다).
- 비도형 객체의 확장 자료(`xdata`), LAYOUT의 확장 사전·반응자, 표 제어 객체(`tableHeads`: 핸들·확장 사전·반응자·확장 자료)를 담는다.
- MULTILEADER에서 모델에 자리가 없는 값은 DXF 그룹 코드로 `props`(본체·문맥·문맥 텍스트)에 둔다. 도형 재질 핸들은 `material`.
- 원본 본문(`dwgRaw`)은 CRC가 맞는 객체만 남긴다(망가진 파일에서 엉뚱한 크기의 복사를 막는다).

## 객체별 상태

도형: LINE, POINT, CIRCLE, ARC, ELLIPSE, LWPOLYLINE, POLYLINE(2D·3D·메시·폴리페이스, 정점은 `vertices`), SPLINE,
HELIX(SPLINE + `helix`), XLINE, RAY, TEXT, ATTRIB, ATTDEF(R2018 여러 줄 포함), MTEXT(R2018 단 포함), INSERT, MINSERT,
DIMENSION 7종 + ARC_DIMENSION + LARGE_RADIAL_DIMENSION(`overrides` = ACAD DSTYLE), LEADER, MULTILEADER(문맥 자료 전체),
HATCH(다각형·선·호·타원·스플라인 경계, 무늬 선, 그라데이션), SOLID, TRACE, 3DFACE, IMAGE, WIPEOUT, VIEWPORT(동결 도면층),
MLINE, TOLERANCE, SHAPE, ACAD_TABLE(블록·삽입·R2007까지 행·열 크기), OLE2FRAME(R2000+ 자료·위치 — `src/io/oledata.ts`)·OLEFRAME(위치 없음), MESH,
PDF/DWF/DGN UNDERLAY, REGION·3DSOLID·BODY·SURFACE 계열(`AcisEntity`, ACIS 자료는 건너뜀), 프록시·모르는 클래스(`UnknownEntity`, 프록시 그림 바이트).

비도형: 표 제어 객체, LAYER, LTYPE(문자·쉐이프 요소), STYLE, DIMSTYLE(변수 이름·블록/스타일/선종류 이름), VPORT, VIEW, UCS,
APPID, BLOCK_HEADER, VPENT_HEADER, DICTIONARY, ACDBDICTIONARYWDFLT, LAYOUT, PLOTSETTINGS, MLINESTYLE, IMAGEDEF,
PDF/DWF/DGNDEFINITION, SORTENTSTABLE, GROUP, XRECORD(자료 태그), SPATIAL_FILTER, MLEADERSTYLE, SCALE, DBCOLOR, 그 밖은 `GenericObject`.

DXF와 같은 원본 태그(`GenericObject.raw`, ACAD_TABLE은 `TableEntity.raw` + `rawVersion`)로 푸는 객체 — 다른 모듈이 DXF에서 읽은
도면과 같은 길로 쓴다. 표본의 같은 도면 AutoCAD DXF와 태그가 같다(`tests/dwg/rawtags.test.ts`, `tests/dwg/table.test.ts`):
- ACAD_TABLE(모든 버전): AcDbTable 태그(행·열 크기, 셀마다 173 병합 표시·175/176 병합 열·행·재지정 플래그·170·63·64·283·7·140·문자).
  R2010+ 셀 재지정은 내용 형식 → 셀 스타일 → 행 → 열 순으로 고른다(AutoCAD DXF가 셀에 쓰는 값과 같다).
- TABLESTYLE(모든 버전): AcDbTableStyle 태그(R2010+ 셀 스타일 _DATA·_TITLE·_HEADER → 옛 행 스타일 셋).
- FIELD·FIELDLIST(사양 20.4.76·77): `field`(모델 값)도 채운다. 객체의 필드 코드는 `io/fields.ts`의 `fieldCodesOf(doc, entity)`.
- DIMASSOC(사양에 없음, 표본 R14~R2018로 배치를 정함), 주석 축척 컨텍스트 데이터 14종(사양 20.4.89·71·86 + 표본 + 기능 명세, `ctxcodec.ts`).
- 동적 블록 객체 31종(사양에 없음, 표본 R2000~R2018과 공개 짝 도면 R2018로 배치를 정함, `tests/dwg/dynblock.test.ts`): 아래 "동적 블록 객체" 절.
- 주석 축척의 AcDbContextDataManager·ACDB_ANNOTATIONSCALES는 보통 사전(DICTIONARY)이라 원래부터 `entries`로 읽힌다.

## 알려진 빈틈

- AC1012(R13) 표본이 없어 검증하지 못했다.
- ACAD_TABLE: 본문 전체를 푼다(표본 표·스타일 71개가 같은 비트로 다시 써진다). 원본 태그에 담지 못하는 것: 셀 테두리 재지정,
  표 수준 재지정(옛 구조의 93~96), 블록·필드 셀 내용, 사용자 셀 스타일, 한 셀의 여러 내용. 풀지 못한 표는 옛 읽기로 행·열·문자만.
- (옛 기록) 셀 문자는 일부만(R2007까지 옛 구조의 재지정 플래그 0x40000 등
  모르는 비트를 만나면 셀 문자를 버린다). 그림은 익명 *T 블록으로 그린다.
- MPOLYGON은 사양에 없어 `UnknownEntity`로 둔다(프록시 그림이 있으면 그것으로 그린다).
- SHAPE 이름은 SHX 파일이 있어야 알 수 있어 번호(`shapeNumber`)와 스타일 핸들만 담는다.
- OLE2FRAME(R2000+): flags BS, mode BS(DXF 72), 길이 BL, 자료(DXF 310과 같은 바이트), 끝 RC(DXF 73). 위치는 자료 머리(2바이트 뒤 네 모서리)에서 읽고,
  DXF·다른 판 DWG로 쓸 때 자료로 다시 만든다(옮겼으면 머리의 모서리도). R2000 이전 OLE2FRAME과 OLEFRAME은 표본이 없어 위치를 읽지 않는다(73차, AutoCAD가 쓴 DWG·DXF 짝 TS1).
- R2007 Reed–Solomon 오류 정정은 하지 않는다(손상된 페이지는 경고 후 건너뜀).
- 암호가 걸린 파일(보안 플래그 1, 암호화 섹션)은 `dwg.encrypted`.
- AcDb:SummaryInfo(R2004+)는 모두 읽어 DXF처럼 이름 있는 객체 사전의 `DWGPROPS` XRECORD로 옮기고(내용이 있을 때만, 새 핸들 = `$HANDSEED`),
  `$LASTSAVEDBY`도 둔다. 쓸 때는 그 XRECORD(없으면 머리말의 예전 자리)로 구역을 만든다 — `../dwgprops.ts`. 미리보기 그림은 읽지 않는다.
- `$ACADMAINTVER`는 파일 머리 값이 AutoCAD DXF 값과 맞지 않아 두지 않는다. `$TDUCREATE`·`$TDUUPDATE`는 DWG 헤더에 없다.
- 스플라인의 맞춤점만 있는 경우(맞춤 방식) 조정점을 계산하지 않는다(DXF 리더와 같은 모양으로 맞춤점·접선만 담는다).

## 기준(엔진 → DXF → ezdxf) 쪽 차이 — `tests/dwg/normalize.ts`

기준이 AutoCAD가 저장한 DXF와도 다른 항목만 비교에서 맞춘다: R14 기준 버전 표기, ezdxf가 넣는 기본 항목(Defpoints,
Standard 치수 스타일, R14 화살촉 블록), R2004+ ACIS 도형 누락, MESH를 프록시로 표기, R2013+ SPLINE 플래그,
트루컬러 도면층 ACI(근사 팔레트), 색상표 색의 RGB 누락, `\U+XXXX`·캐럿 표기(ezdxf는 `^J`를 그대로 두고 우리 리더는 푼다).
객체 단위 비교(`tests/dwg/deep.test.ts`)는 그 밖에 R2018 MTEXT 단 높이(기준은 DWG의 음수 값, AutoCAD DXF는 0), R2004 MTEXT 배경
(기준이 잃음), LEADER 걸이선·211~213, MULTILEADER 배경·지시선 색, 그라데이션 ACI, SHAPE 이름, PDFUNDERLAY 플래그를 비교하지 않는다.

## 쓰기(`writer/`)

`writeDwg(doc, { version?, onProgress?, raw? }) → { data, warnings }`(`src/io/dwg/index.ts`에서 내보낸다).
쓰는 버전: AC1015(R2000)·AC1018(R2004)·AC1024(R2010)·AC1027(R2013)·AC1032(R2018, 기본). AC1021을 달라고 하면 AC1018,
AC1012·AC1014는 AC1015로 쓰고 `dwg.write_version` 경고를 남긴다(R2007 컨테이너의 Reed–Solomon·R21 압축은 쓰지 않는다).

| 파일 | 내용 |
| --- | --- |
| `bitwriter.ts` | 비트 단위 쓰기(읽기의 짝, 값마다 가장 짧은 형식) |
| `codepage.ts` | R2007 이전 코드 페이지 문자열(TextDecoder로 만든 역표, 없는 글자는 `\U+XXXX`) |
| `lz77enc.ts` | R2004 압축(3바이트 해시 탐욕 방식, 먼 거리 명령은 쓰지 않음). 쪽마다 불리므로 해시 표·출력 버퍼는 모듈에 하나 두고 다시 쓴다(125차, 바이트는 그대로) |
| `context.ts` | 쓰기 계획: 핸들 정하기, 필수 항목 만들기, 쓸 객체(live), 원본 본문 사용 여부. 쓴 핸들·쓸 객체는 비트 표 핸들 모음(`src/core/handleset.ts` `HandleSet`, 126차) |
| `objwriter.ts` | 객체 틀: 종류·핸들·EED·공통 자료·공통 핸들, 크기(MS·RL/UMC)·문자열 흐름·CRC |
| `tables.ts`, `entities.ts`, `objects.ts` | 표 레코드·블록 레코드, 도형, 비도형 객체 |
| `header.ts`, `classes.ts` | AcDb:Header(헤더 변수, 이름 → 핸들), AcDb:Classes |
| `container.ts` | 쓴 객체 모음(`ObjectStore` — 넣은 차례 두 배열, 끝에 핸들 순·같은 핸들은 마지막 것), 객체 지도, 보조 헤더, R2000 파일, R2004+ 섹션·페이지(압축, 섹션 지도, 페이지 지도, XOR 머리) |

만드는 것(모델에 없으면): 표 제어 객체(DXF 표 머리 핸들을 이어 씀), 선종류 ByLayer·ByBlock·Continuous, 도면층 0,
도형이 가리키는데 표에 없는 도면층, 문자 스타일 Standard, 치수 스타일(하나도 없을 때), APPID ACAD와 확장 자료의 앱 이름,
*Active 뷰포트, *Model_Space·*Paper_Space 블록과 BLOCK·ENDBLK, 배치(블록마다), 정점·속성 뒤 SEQEND, 루트 사전과
ACAD_GROUP·ACAD_LAYOUT·ACAD_PLOTSETTINGS·ACAD_MLINESTYLE(Standard)·ACAD_PLOTSTYLENAME(Normal 자리 표시자)·
ACAD_MATERIAL·ACAD_COLOR(R2004+)·ACAD_VISUALSTYLE(R2007+), 색상표 색의 DBCOLOR, 클래스 목록(문서 순서를 지킨다).
핸들은 문서 값을 그대로 쓰고 없거나 겹치는 것만 가장 큰 핸들 뒤에서 준다. 쓰지 않는 객체를 가리키는 핸들은 0으로 쓴다.

원본 본문(`dwgRaw`): 읽을 때 CRC가 맞는 객체 중 모델이 일부만 담는 것(모르는 클래스·프록시, ACIS 도형, OLE, ACAD_TABLE,
MULTILEADER, MESH, MLEADERSTYLE, 해석하지 않는 비도형 객체)은 공통 자료 뒤의 자료·문자열·핸들 비트와 프록시 그림을 남긴다.
쓰는 버전이 원본과 같고, 핸들이 같고, 모델 값의 지문이 같으면 공통 자료만 모델에서 다시 쓰고 본문은 그대로 붙인다.
아니면 모델 값으로 쓸 수 있는 것은 쓰고(MULTILEADER·MESH·MLEADERSTYLE·DICTIONARYVAR·DBCOLOR·자리 표시자 등),
ACAD_TABLE·TABLESTYLE·FIELD·FIELDLIST·DIMASSOC·주석 축척 자료 14종(`ctxcodec.ts`)·동적 블록 객체 31종(`dyncodec.ts`)은 모델 값(원본 태그)으로 쓰고,
나머지(ACIS, 프록시, 그 밖의 동적 블록 객체, VISUALSTYLE·MATERIAL 등)는
빼고 경고(`dwg.write_entity_dropped`, `dwg.write_object_dropped`, `dwg.write_table_as_insert`)를 남긴다.
자료가 하나도 없는 객체는 경고 없이 뺀다. TABLECONTENT·TABLEGEOMETRY·CELLSTYLEMAP(DXF·옛 버전의 표 왕복 보조 자료)은
원본 본문이 없으면 조용히 뺀다(표·스타일을 모델 값으로 쓰면 필요 없다).

표 쓰기(`writer/entities.ts` `table`): INSERT 자료(속성 없음) + R2010+ 새 배치(표 내용: 열·행·셀·내용 값·셀 스타일 재지정·병합 범위,
행 셀 스타일 ID 1 제목·2 머리글·3 데이터) 또는 R2000·R2004 옛 배치(셀마다 병합·재지정). 셀 배치는 `io/tablecells.ts`
(앱 표 = OPENCAD_TABLE + 표 스타일, AutoCAD 표 = 원본 태그). 행·열이 없는 표만 블록 참조(`dwg.write_table_as_insert`).
그 판보다 새 종류(725차 — DXF 쓰기와 같게): R2004·R2000에는 다중 지시선을 3D 폴리선·선·MTEXT·INSERT로 나누고(`io/mlexplode.ts` `explodeMLeaderWith` — DXF 쓰기와 같은 함수, `entity.mleader_exploded`)
R2000에는 표를 표 그림 블록의 블록 참조로(`entity.table_as_insert`), 그 판에 없는 다중 지시선 스타일(R2007부터)·테이블 스타일(R2004부터)과 나눈 다중 지시선의 확장 사전은 뺀다.
이 쓰기는 프록시 그림을 만들지 않아 그대로 쓰면 옛 AutoCAD·다른 프로그램에서 보이지 않는다(리드 결정 — CHANGELOG 725차). 같은 판 원본 본문이 그대로인 다중 지시선·표는
그 바이트(그림 포함)를 그대로 쓰고 그 스타일도 둔다(`writer/context.ts` `keepOld`).
726차 — 같은 결정으로 나선(R2007부터)은 나선 칸을 뺀 스플라인, 메시(R2010부터)는 폴리페이스 메시(`io/mlexplode.ts` `meshPolyface`), PDF 밑그림(R2010부터)·DWF·DGN 밑그림(R2007부터)과
그 정의는 뺌(`entity.underlay_dropped`), 호 길이·꺾기 반지름 치수(R2004부터)는 치수 그림 블록(*D)의 블록 참조(`blockInsert`, `entity.dimension_as_insert`)로 쓴다 — DXF 쓰기와 같은 꼴·같은 경고
(`writer/context.ts` `olderForm`·`kindSince`). 바꾸거나 뺀 메시·밑그림·치수의 확장 사전은 쓰지 않고, 같은 판 원본 본문이 그대로면 그대로(밑그림 정의도 둔다).
테이블 스타일(`writer/objects.ts`): 원본 태그의 값(없으면 Standard 기본값)으로 R2010+는 셀 스타일 넷(Table·_TITLE·_HEADER·_DATA,
AutoCAD 서식과 같은 배치), 그 전은 옛 배치. 표가 있으면 ACAD_TABLESTYLE 사전과 Standard를 만든다.

읽기 정규화를 되돌려 쓰는 것: 지시선 걸이선 점 빼기, 이미지 다각형 경계의 닫는 점 빼기, 폴리페이스 면 번호 4개로 채우기,
해치 호·타원 각도(시계 방향), MTEXT 방향(회전에서), R2010+ 지시선 글 상자 → 주석 MTEXT 범위, 도면층 투명도·문자 스타일 글꼴
→ 확장 자료, R2013+ 스플라인 첫 값·플래그·매듭 매개변수(DXF 70의 1024·32·64·128·1에서), 블록 이름은 번호까지 그대로(*D12, *Paper_Space0).
R2007 이전으로 쓸 때 도면 코드 페이지로 못 쓰는 글자가 있으면(쓰는 모든 문자열을 본다 — 723차: 도면 변수 사전 값·사전 항목 이름·확장 자료·설명도) 더 맞는 코드 페이지(한·일·중·대만·키릴 …)를 고르고
`dwg.write_codepage` 경고를 남긴다. 그래도 못 쓰는 글자는 `\U+XXXX`(724차부터 리더가 이름 밖의 글도 푼다).
머리말은 그 판에 쓰는 변수만 본다(724차 — R2000에 없는 $PROJECTNAME의 한글로 코드 페이지를 바꾸지 않는다).

### 표본으로 확인한 쓰기 규칙(사양과 다르거나 사양에 없음)

- R2007+ 도형 공통 자료: 선종류 BB 다음이 재질 BB, 그다음이 플롯 스타일 BB다(사양 표와 순서가 다름. 리더도 고쳤다:
  예전에는 재질 핸들을 플롯 스타일로 읽었다). 재질 핸들은 모델 `material`에 둔다.
- 표 레코드의 64 비트: AutoCAD는 늘 1을 쓴다. R2007+에서 0이면 다른 리더가 외부 참조 번호(BS)를 더 읽는다.
- DIMSTYLE_CONTROL(R2000+)은 항목 수 뒤에 추가 핸들 수(RC)와 그만큼의 핸들이 더 있다.
- LAYOUT의 뷰포트 수(R2004+)는 RL이 아니라 BL이다. PLOTSETTINGS(R2004+)도 플롯 뷰·(R2007+)시각 스타일 핸들이 있다.
- VIEW: AutoCAD처럼 연결된 UCS(세계 좌표계)를 두고 UCS 핸들 둘을 쓴다.
- MLEADERSTYLE(R2013+)은 끝에 비트 하나가 더 있다. MESH는 주름 값 뒤에 개수(BL) 하나가 더 있다.
- 선종류 ByLayer·ByBlock·Continuous는 R2000+ 표기로 쓴다(R14·R12에서 온 대문자 이름). 이름 없는 STYLE은 쉐이프 파일로 쓴다.
- MULTILEADER 선마다의 재지정 값은 기본값(선종류 0, 화살촉 0)으로 쓴다. 문맥 텍스트의 291·292 순서는 배경색 켜짐, 배경 채우기.
- R2013+ SPLINE(AutoCAD DWG·DXF 짝 170여 개로 확인): 조정점 자료는 첫 값 1·플래그 0(닫힘 4)·매듭 매개변수 15, 맞춤점 자료는 플래그 9(맞춤점 방식 1 + 8)·
  매듭 매개변수 0 현 길이·1 제곱근·2 균일, 첫 값은 DXF 70에 1024가 있으면 1(AutoCAD DXF가 조정점도 함께 적는 것) 아니면 2.
- DWG는 맞춤점 자료와 조정점 자료 중 하나만 담는다(`dwgSplinePlan`, splineflags.ts). 맞춤점과 조정점을 함께 가진 스플라인은 맞춤점에서
  AutoCAD 방식으로 다시 구한 조정점·매듭이 지금 것과 같을 때(1e-8) 맞춤점 자료로 쓴다(AutoCAD처럼 — 다시 열면 같은 곡선). 다르면(조정점을 따로 고침,
  닫힌 곡선, 근사 공차) 조정점 자료로 쓰고 `dwg.write_spline_fit_dropped`로 알린다. 조정점만 남은 1024 스플라인(AutoCAD가 균일 매듭 맞춤점
  스플라인을 DXF로 쓸 때 맞춤점을 뺀다)은 안쪽 매듭의 곡선 위 점과 끝 도함수로 맞춤점 자료를 되살린다(같은 도면을 AutoCAD가 쓴 DWG의 맞춤 자료와 같다).
  R2000~R2010은 현 길이만 맞춤점 자료로, 제곱근·균일은 조정점 자료로 쓴다(AutoCAD가 같은 도면을 R2000 DWG로 쓴 것과 같다).
- EED 문자열(R2007 이전)의 코드 페이지 2바이트는 높은 바이트가 앞이다.
- R2000 도형의 트루컬러·색상표 색은 ACAD 확장 자료 "RTTcAl"로 남긴다(138차, `xdata.ts` `roundTripXDataForR2000` — AutoCAD가 같은 도면을 R2004·R2000으로 쓴 짝 22객체):
  1070 = 0x8000 | 색상표 0x4000 | 투명도가 ByLayer가 아니면 0x2000 | 공통 자료에 쓰는 ACI, 1071 = 0xC2RRGGBB, 1000 = 색상표 이름 또는 `$$NoName$$`.
  ACI 색 도형·PDF 언더레이에는 없다. ACAD 자료가 있으면 그 끝(DSTYLE·HATCH 뒤, RTLwPs 뒤)에, MTEXTBEGIN·ACAD_MTEXT_… 묶음 앞에 둔다. ACAD 자료가 없으면 다른 앱 뒤에 더한다.
  이미 있는 RTTcAl은 다시 읽어 같은 색이면 두고(모델에 트루컬러가 없어도 색 번호가 같으면 — 151차부터 읽을 때 RTTcAl을 옮기지 않는 원본(DXF·R2004+ DWG·새 도면)만),
  다르면 그 자리에 새로, 색 번호가 맞지 않으면 지운다. R13~R2000 DWG에서 읽은 문서(`roundTripColorApplied`)는 읽을 때 그 묶음을 트루컬러로 옮겼으므로 트루컬러가 없는 도형에 남은
  묶음은 앱에서 그 번호의 ACI로 바꾼 낡은 자료라 지운다(151차 — 전에는 다시 열면 바꾸기 전 트루컬러가 돌아왔다).
  제 칸 선가중치와 같은 RTLwPs는 뺀다(R2000 판에 없다). 정점·SEQEND·BLOCK·ENDBLK에는 붙이지 않는다(표본 없음 — 이 앱은 폴리선 색만 읽는다).
- R2004+ 도형에는 꼴이 맞는 RTLwPs·RTTcAl 묶음을 남기지 않는다(139차, `xdata.ts` `withoutRoundTripXData` — DXF 쓰기도 모든 판에서 같다). AutoCAD가 같은 도면을
  여러 판으로 쓴 표본 세 무리에서 R2004+ DWG에 RTLwPs 0/980쌍·RTTcAl 0/220쌍. 묶음만 있던 ACAD 자료는 통째로 빼고 나머지 ACAD 묶음은 차례 그대로 둔다.
  RTMaterial은 R2004에 남기고(AutoCAD도 남긴다) R2007+에서는 아래 141차 규칙.
- R2007+ 도형에는 출력에 쓰지 않는 객체를 가리키는 RTMaterial을 남기지 않는다(141차, `withoutRoundTripXData(…, written)` — `ctx.ref`가 0인 핸들).
  AutoCAD는 R2007+에서 재질 칸으로 옮기고(같은 도면을 여러 판으로 쓴 표본 두 무리에서 R2007+ DWG에 0/57쌍), 이 앱은 MATERIAL을 다른 판으로 옮기지 않아 그 핸들은 늘 끊긴다.
  R2000·R2004에는 AutoCAD처럼 남긴다(26/26쌍 — 다른 판이면 가리키는 MATERIAL은 빠진다). 가리키는 객체를 쓰면 그대로 둔다.
- VIEWPORT의 MVIEW 묶음은 모든 판(R2000+)에서 뺀다(141차, `io/mview.ts` `withoutMviewXData` — 보기 정보는 제 칸에 쓰고, AutoCAD R2000+ DWG에 0/65쌍).
  안쪽 동결 도면층 중괄호까지 빼고, 묶음만 있던 ACAD 자료는 통째로, 중괄호가 맞지 않으면 그대로 둔다.
  그 묶음이 있고(옛 판에서 읽음) 0x8000이 없는 뷰포트의 상태 플래그는 빠른 확대 128을 빼고 0x8000을 더해 쓴다(143차, `viewportFlagsR2000` — AutoCAD가 같은 도면을
  R2000+로 쓴 표본 짝과 같다. 한 무리에서 AutoCAD가 더 켜는 격자 비트 0x40000·0x80000은 원본에 없는 값이라 더하지 않는다).
- MTEXT의 여러 줄 문자 저장 묶음(140차, `xdata.ts`): R2004+에는 꼴이 맞고 모델에 없는 값이 없는 MTEXTBEGIN·BBRT를 남기지 않는다(`withoutRoundTripXData(…, true)` —
  AutoCAD R2004+ DWG에 0/520쌍. 74 ≠ 0, 이름 65·66, 442 ≠ 0이면 남긴다). R2000에는 AutoCAD처럼 모든 MTEXT에 둔다(`mtextSaveXDataForR2000`): MTEXTBEGIN이 없으면 제 칸
  줄 간격으로 만들고(BBRT·ACAD_MTEXT_DEFINED_HEIGHT 앞, 없으면 ACAD 자료 끝 — 단 정보·RT 묶음 뒤, ACAD 자료가 없으면 다른 앱 뒤), 표준 꼴인데 제 칸과 다르면 고친다.
  모델 배경과 다른 BBRT는 빼고(다시 열면 지운 배경이 살아나지 않게), 표본 꼴 배경(배경 색 1·트루컬러·이름 없음)에 BBRT가 없으면 MTEXTBEGIN 바로 뒤에 만든다.
  색상표 배경도 같은 RGB의 표본 꼴로 만들고(152차 — CMC RGB 낱말이 같은 0xC2RRGGBB, 65·66은 실물이 없어 빈칸이라 색상표 이름만 빠진다) 견줄 때 이름은 보지 않는다.
  도면 창 색(91 = 3, 64는 저장된 색)·ACI 배경(0xC3 | 번호)도 같은 꼴로 만든다(716차 — 전에는 실물이 없어 만들지 않아 R2000에서 배경을 잃었다).
- MTEXT의 문자 틀(배경 플래그 0x10)은 R2018부터다: 그 전 판은 닫힌 LWPOLYLINE과 ACAD_MTEXT_TEXT_BORDERS 묶음으로 쓰고 읽을 때 합친다(716차 — `io/mtextframe.ts`, DXF와 한 곳).
- R2004·R2000의 DIMSTYLE R2007 변수(`ACAD_DSTYLE_…`)·블록 단위(「DesignCenter Data」)·MTEXT 정한 높이는 확장 자료로 쓰고 읽을 때 칸으로 옮긴다, 꼴이 없는 값은 종류와 개수로 알린다
  (716차 — `io/recxdata.ts`·`io/verloss.ts`, DXF와 한 곳).
  (718차: 치수·지시선·공차 재지정의 R2007 변수도 치수에 같은 묶음으로 쓰고 읽을 때 재지정으로 — DSTYLE에는 그 판의 변수만, `io/recxdata.ts` `oldDimOverrides`)
- XRECORD 280~289는 8비트(리더도 고쳤다), 1004는 길이(RC) + 바이트. DXF에서 읽은 점(10·20·30)은 X 코드 하나로 합친다.
- 해치 그라데이션은 색 두 개를 늘 쓴다. 트루컬러의 ACI 칸은 가장 가까운 색, 표 레코드 CMC의 ACI 칸은 0(AutoCAD와 같다).
- R2004+ 파일 머리 0xEC~0x100은 같은 수열의 0xEC번째부터다(XOR에 쓰는 0x6C바이트 뒤가 아님).
- 압축: 먼 거리 명령(0x10~0x1F)은 쓰지 않는다(사양이 거리 기준을 분명히 하지 않고 다른 리더가 다르게 읽었다).
  읽기는 아래 세 비트를 길이(0이면 긴 길이 + 9), 비트 3을 거리 +0x4000으로 푼다. 거리가 0x7FFF를 넘는 0x18~0x1F는 32KiB보다 큰
  페이지 지도·섹션 지도에만 나온다(공개된 107MB R2013 지도. AutoCAD가 쓴 데이터 페이지 663개 파일에는 0x10~0x1F가 없었다).
- R2000 파일: 위치 기록 6개(0 헤더, 1 클래스, 2 객체 지도, 3 없음, 4 MEASUREMENT, 5 보조 헤더), 보조 헤더 0x61, 빈 그림,
  객체 영역 앞 RL 0x0DCA. 둘째 파일 머리(사양 26장)는 쓰지 않는다.
- R2004+ 섹션: SummaryInfo·Preview(비압축), RevHistory·AcDbObjects(RL 0x0DCA로 시작)·ObjFreeSpace·Template·Handles·
  Classes·AuxHeader·Header(압축). AppInfo·FileDepList·Security·VBA는 쓰지 않는다. 0만 있는 페이지는 파일 합 512KiB(`ZERO_PAGE_SKIP`)까지 쓰지 않고, 넘는 페이지는 쓴다.

### 시험

- `tests/dwg/lz77enc125.test.ts`: 압축기가 124차 구현(시험 안에 옮겨 둠)과 같은 바이트를 내는지(짧은·긴 입력, 거리 경계, 첫 묶음 규칙, 잇단 호출).
  `tests/dwg/dwgsave125.test.ts`: `ObjectStore`가 `Map` 길과 같은지, `objectMapOf`, 쓰다 실패한 도형(먼저 넣은 머리·정점 포함)이 판마다 빠지는지.
  `tests/dwg/dwgsave126.test.ts`: `HandleSet`이 `Set`과 같은지, 조밀·성긴 핸들의 `ObjectStore`, `parseHandle`·`DD`가 예전 길과 같은지,
  폴리선 문서 다섯 판의 바이트가 125차 판과 같은지(sha256 앞 16자 — 정점·SEQEND 공통 자료를 폴리선마다 한 번 구한 뒤), 비트 표를 넘는 핸들의 HANDSEED.
  `tests/dwg/dwgread127.test.ts`(읽기): `crc8`이 바이트씩 셈과, R2004 풀기가 126차 길(시험 안에 옮김)과 같은지(압축기 출력·남의 버퍼·망가진 자료의 오류까지),
  지문이 126차 바꾸개 길과 같은지(특이 값·무작위), `HandleMap`이 `Map`과 같은지(조밀·성긴·아주 큰 핸들, 표 밖에 둔 열쇠).
- `tests/dwg/writer.test.ts`: 비트 쓰기↔읽기(모든 버전), LZ77 압축↔풀기, 객체 지도, 버전 대응·진행률, 새 도면(미터·인치)·
  여러 도형 도면 × 5버전, 원본 본문 사용 조건, 표본 DWG 34개 × 5버전, DXF 원본 53개(표본 DXF 7, 생성 11, 엔진 DXF 34, 앱 예제 1) × 5버전.
  요약(`summarizeDocument`) + 객체 단위 비교(`tests/dwg/writer-compare.ts`, 알려진 손실은 머리말에 근거).
- `tests/dwg/writer-oracle.test.ts`: 위 원본을 쓴 파일(표본 DWG × 5, DXF × 3, 새 도면·여러 도형 × 5)을 엔진 `read_dwg`가
  오류·버린 객체 없이 읽고, 엔진 DXF의 ezdxf 요약이 우리 리더의 요약과 같은지(`normalize.ts`). 결과는 쓴 파일 SHA-1로
  `.runtime/dwg-writer/`에 캐시한다.
- 개발 도구(`.runtime/dwgw/`): `objdiff2.ts`(같은 버전 원본↔쓴 파일을 객체마다 EED·공통·본문·문자열·핸들 구역별 비트 비교),
  `native.ts`(원본 본문 없이 모델 값으로만 쓰기, `raw: false`), 필드별 해석기(`mls.ts`, `ml.ts`, `vp.ts`, `ps.ts` 등).
  모델 값으로 쓴 표본 객체 대부분이 AutoCAD 원본과 비트 단위로 같다(다른 것은 모델에 없는 값: 치수 플래그 8, 범위 등).

### 쓰기의 알려진 빈틈

- R2007(AC1021) 컨테이너는 쓰지 않는다(AC1018로 쓴다).
- ACIS(REGION·3DSOLID·BODY·SURFACE), 프록시, OLE, 연관 객체, 아래 31종이 아닌 동적 블록 객체(구속 매개변수·블록 속성 표 등)와
  확인하지 못한 자료가 든 동적 블록 객체(값 목록이 있는 XY·극좌표 매개변수, 점이 묶인 극좌표 신축)는 같은 버전일 때만 남는다.
  동적 블록 정의는 평가 그래프의 노드를 하나라도 쓰지 못하면 그래프와 노드를 함께 빼서 보통 블록이 된다(`dwg.write_object_dropped`). R2013+ 자료 저장소
  (AcDb:AcDsPrototype_1b)는 같은 버전일 때 원본 바이트를 그대로 쓴다(새로 만들지 않으므로 지운 솔리드의 레코드도 남는다 — AutoCAD는 핸들이 없는 레코드를 쓰지 않는다고 보고 두었다).
  ACIS 객체를 다른 버전으로 쓸 때: R2000이면 SAT(판 7 이하 — DWG R2000 본문이나 DXF R2000~R2010 원본 태그)를 AutoCAD R2000 파일과 같은 배치로 쓴다
  (비었음 0, 모름 1, 판 1, 4096바이트 덩이, 와이어프레임 표지·등각선 4, 실루엣 0, 비었음 1 — AutoCAD 표본의 본문을 끝까지 읽어 맞췄다).
  R2004+는 SAB(R2004~R2010 본문 판 2, R2013+ 자료 저장소)라 SAT↔SAB 변환 없이는 쓸 수 없어 모서리 선을 3D 폴리선으로 쓴다(`entity.acis_as_wires`).
- 없는 블록을 가리키는 블록 참조는 빈 블록 정의를 만들어 잇는다(`block.missing`, DXF 쓰기와 같다). 그림 블록이 없는 치수(이름 없음·없는 블록)는 화면과 같은 생성기로
  블록을 지어 쓴다(731차 `../dimblock.ts` — 지을 수 없으면 빈 블록 정의 + `block.missing`). 732차: 비어 있는 블록을 가리키는 치수도(그 치수 하나만 가리키는 익명 블록은 채우고,
  다른 객체도 가리키면 새 `*Dn`), 그림 블록이 없거나 비어 있는 표(ACAD_TABLE)도 셀 자료로 표 만들기와 같은 그림을 지어 쓴다(새 이름은 `*Tn` — 행·열이 없으면 전처럼).
- 이름만 있는 SHAPE(DXF에서 읽음)는 불러온 SHX(쓰기가 받은 문자 엔진)에서 이름으로 번호를 찾아 그 쉐이프 파일 스타일로 쓰고, 못 찾으면 빼고 알린다(731차 `entity.shape_dropped`).
- ACAD_TABLE을 다른 버전으로 쓰면 셀 테두리 재지정·블록/필드 셀·사용자 셀 스타일이 빠진다(병합·정렬·문자 높이·색·채우기는 남는다).
  VISUALSTYLE·MATERIAL은 다른 버전이면 빠진다. FIELD는 R2004+만 쓴다(값 배치는 사양대로이고 AutoCAD 표본이 없어 우리 쓰기와의 왕복으로만 확인).
- 모델에 없는 값은 기본값으로 쓴다: MTEXT 실제 범위, 치수 플래그 8·화살표 뒤집기, LAYOUT 뷰포트 목록, VPORT 격자 표시 등.
- 미리 보기 그림·AppInfo·파일 의존 목록은 쓰지 않는다. BLOCK·ENDBLK 도형의 확장 자료는 모델에 없어 빠진다.
- MPOLYGON은 HATCH로 쓴다. SHAPE 이름만 있는 경우(DXF) 쉐이프 번호를 모른다(SHX 파일이 있어야 안다).

## 리드에게 요청·보고

- `src/core/color.ts` `ACI_RGB`: 10~249 명도 단계가 [255, 165, 127, 76, 38]인데 AutoCAD 팔레트는 [255, 204, 153, 127, 76]이다
  (예: RGB 9B42EC → AutoCAD DXF는 193, 지금 표의 `nearestAci`는 181). DWG 리더는 자체 표(`color.ts`)를 쓴다.
- 모델 요청(선택): `LeaderEntity`에 걸이선 길이가 따로 없어 걸이선 점을 정점에 넣었다(AutoCAD DXF와 같은 모양).
- DXF 리더에서 본 차이(참고): ATTRIB·ATTDEF의 `generation`에 AcDbAttribute의 71(속성 종류)이 들어간다.
  MULTILEADER 문맥의 `backgroundFill`(291)·`backgroundColor`(91)가 지시선 쪽 291과 섞인다.
- `scripts/oracle/ezdxf_dump.py`는 처음에 3DFACE의 extrusion에서 멈췄다(지금은 고쳐진 것으로 보임).

## 동적 블록 객체(`dyncodec.ts`)

사양에 없는 객체라 DIMASSOC처럼 AutoCAD가 같은 도면을 DWG와 DXF로 저장한 짝을 같은 핸들끼리 맞춰 배치를 정했다.
- ACadSharp `sample_AC1015`~`AC1032`(my-dynamic-block, 참조 ABA = *U18): 그래프·가시성·선형·축척·그립·위치 식·지움 막기·표현 자료.
  판마다 16~18개, 6판 모두 DWG에서 푼 태그가 AutoCAD DXF 태그와 같다(R2004 이전 DXF에는 입체 이력 그래프 둘이 없다).
- 공개 짝 도면(R2018, 확인용으로만 내려받아 쓰고 저장소에는 넣지 않았다): ACadSharp `samples/dynamic-blocks`의
  BLOCK{ALIGNMENT,BASEPOINT,FLIP,LINEAR,LOOKUP,POINT,POLAR,ROTATION,VISIBILITY,XY}PARAMETER.dwg·.dxf(극좌표 짝만 핸들이 달라
  그래프 순서로 맞췄다), LukaStuurman/Techbase-autocad-plugin `validation/RT/RT blocks.dwg·.dxf`(독립 기준점 회전 동작 6개).
  DXF만 있는 공개 도면(EZstruct `drawings/template.dxf`, dxf-file-read `architectural_example-imperial.dxf`)으로 신축 동작의 노드 목록
  코드와 구속 매개변수 배치를 보았다.
- 공개 짝 도면 LibreDWG `test/test-data/2018/Dynblocks.dwg·.dxf`(AutoCAD R2018, 동적 블록 6개): 대리 노드
  (ACDB_DYNAMICBLOCKPROXYNODE)의 배치를 정했고, 102개 객체 모두 DWG에서 푼 태그가 DXF 태그와 같다.
- 그다음 위 도면과 AutoCAD 예제 도면 14개(`all-samples`, R2007·R2018, DWG만)의 동적 블록 객체 1,954개 가운데 1,948개가 남는
  비트 없이 읽히고, 다시 쓴 자료·문자열·핸들 비트가 원본과 같다(남은 6개는 아래 "풀지 않는 경우").

버전: 처음 9종은 R2000~R2018 표본이 모두 같은 배치다(블록 요소 판과 문자열 인코딩만 다르다). 나머지 21종은 R2007(예제 도면)과
R2018(예제·공개 도면)만 보았고, R2000·R2004·R2010·R2013도 같은 배치로 쓴다(엔진 블랙박스가 그 파일을 오류 없이 연다).

DWG 자료 형식(공통 자료 다음, 핸들은 핸들 흐름). DXF와 순서가 다른 곳이 많다:
- AcDbEvalExpr: BL −1(DXF에 없음, 늘 −1), BL 98, BL 99, BS 70 값 종류(−9999 = 값 없음, 40 = BD 값, 70 = BS 값), BL 90 노드 번호.
  DXF는 90, 98, 99 다음 값이 있을 때만 1(빈 문자열)·70 값 종류·값(40이면 140, 70이면 70). DXF는 1.797…e+307을 1.797693134862314E+99로 쓴다.
- AcDbBlockElement: TV 300, BL 98, BL 99, BL 1071. 98·99는 형식을 따른다: AutoCAD 2018은 R2004 이전 DWG·DXF에 25/104,
  R2007 이후에 33/329를 쓴다(예제 도면의 R2007 파일은 27/25). 다른 형식 계열로 쓸 때는 그 계열의 AutoCAD 값으로 바꾼다.
- AcDbBlockParameter: B 280, B 281.
- AcDbBlock1PtParameter: 3BD 1010, 연결 목록 둘(BL 개수 + (BL 노드, TV 속성)…), BL 93. DXF는 1010, 93, 170 + (91, 301)…, 171 + (92, 302)….
- AcDbBlock2PtParameter: 3BD 1010, 3BD 1011, 연결 목록 넷(DXF 171+92/301 … 174+95/304), BL 그립 노드 넷(DXF 170 = 4 + 91…),
  BS 177. DXF는 170·91…이 연결 목록보다 앞이다.
- 값 집합: BL 종류(96·97), BD 최소, BD 최대, BD 증분, BS 개수 + BD 값…. 목록의 DXF 코드는 선형·회전(175 + 144…)만 확인했다.
- 매개변수(DWG 순서, [ ]는 DXF에만 있는 빈 문자열):
  - AcDbBlockLinearParameter: TV 305, TV 306, BD 140, [307], 값 집합(96, 141, 142, 143, 175 + 144…).
  - AcDbBlockVisibilityParameter: B 281, TV 301, TV 302, B 91, BL 93 + H 331…(소프트 포인터), BL 92 상태 수, 상태마다 TV 303,
    BL 94 + H 332…, BL 95 + H 333….
  - AcDbBlockFlipParameter: TV 305 레이블, TV 306 설명, TV 307 기준 상태, TV 308 뒤집힌 상태, 3BD 1012, BL 96 + TV 309.
    DXF 순서는 305~308, 1012, 309, 96.
  - AcDbBlockRotationParameter: TV 305, TV 306, 3BD 1011 기준 각도 점, BD 140, [307], 값 집합(96, 141~143, 175 + 144…).
  - AcDbBlockXYParameter: TV 305 Y 레이블, TV 306 X 레이블, TV 307 Y 설명, TV 308 X 설명(예제 도면의 "높이"·"폭"), BD 141, BD 140,
    [309], 값 집합 Y(97, 146, 147, 148, 176), [410], 값 집합 X(96, 142, 143, 144, 175). AutoCAD는 Y를 먼저 쓴다.
  - AcDbBlockPolarParameter: TV 305 거리 레이블, TV 306 거리 설명, TV 307 각도 레이블, TV 308 각도 설명, BD 140, [309],
    값 집합 거리(96, 141~143, 175), [410], 값 집합 각도(97, 145~147, 176).
  - AcDbBlockPointParameter: TV 303, TV 304, 3BD 1011. AcDbBlockLookUpParameter: TV 303, TV 304, BL 94 조회 동작 노드.
  - AcDbBlockBasepointParameter: 3BD 1011, 3BD 1012. AcDbBlockAlignmentParameter: B 280.
- AcDbBlockGrip: BL 91, BL 92, 3BD 1010, B 280, BL 93. 그다음 AcDbBlockLinearGrip·AcDbBlockAlignmentGrip은 3BD(DXF 140·141·142),
  AcDbBlockFlipGrip은 BL 93, 3BD(DXF 순서 140~142, 93), 가시성·회전·XY·극좌표·조회(AcDbBlockLookUpGrip) 그립은 자료가 없다.
- BLOCKGRIPLOCATIONCOMPONENT: AcDbEvalExpr + AcDbBlockGripExpr BL 91, TV 300.
- AcDbBlockAction: 3BD 1010, BL 71 + H 330…(소프트 포인터), BL 70 + BL 91…. DXF 순서는 70·91…, 71·330…, 1010.
- AcDbBlockActionWithBasePt: 3BD 1011, BL 92 + TV 301, BL 93 + TV 302, B 280, 3BD 1012. DXF 순서는 92, 93, 301, 302, 1011, 280, 1012.
  첫 3BD가 1011(독립 기준점의 오프셋)인 것은 RT blocks 짝의 회전 동작 6개로 확인했다(둘째 3BD는 본 표본 모두 0).
- 동작(DWG 순서):
  - AcDbBlockScaleAction: (BL 94, TV 303), (BL 95, TV 304), (BL 96, TV 305), RC(DXF에 없음, 표본은 모두 0 — 0이 아니면 풀지 않는다).
    DXF 순서는 94, 95, 96, 303, 304, 305. AcDbBlockRotationAction: BL 94, TV 303.
  - AcDbBlockMoveAction: (BL 92, TV 301), (BL 93, TV 302), BD 140 배율, BD 141 각도, RC 280 XY 종류.
  - AcDbBlockStretchAction: (BL 92, TV 301), (BL 93, TV 302), BL 72 + RD2 틀 점(DXF 1011·1021)…, BL 73 + (H 331, BL 74 + BL 94…)…,
    BL 75 + (BL 95 노드, BL 76 + BL 94…)…, BD 140, BD 141, RC 280. 노드 목록이 있는 예제 도면 신축 동작 63개로 DWG 배치를,
    architectural_example DXF로 코드를 확인했다.
  - AcDbBlockFlipAction: (BL, TV) ×4 — DXF는 92~95, 그다음 301~304. AcDbBlockArrayAction: 같은 연결 넷 + BD 140 행 간격(Y),
    BD 141 열 간격(X, 선형·극좌표는 매개변수 방향). 뜻은 공개 도면의 AutoCAD 표현 블록으로 확인했다(아래 "배열 표현").
  - ACDB_DYNAMICBLOCKPROXYNODE(구속 기반 정의의 대리 노드): 평가식뿐(BL −1, BL 98, BL 99, BS −9999, BL 90 = 82비트). DXF는 90·98·99.
    클래스 목록 값 1153, 28/2(Dynblocks·testDrawing).
  - AcDbBlockLookupAction: BL 92 행 수, BL 93 열 수, TV 칸(행 우선, DXF 302)…, 열마다 BL 94 노드, BL 95 값 종류, BL 96, B 282,
    TV 305, B 281, TV 304; 끝에 B 280. DXF는 93 다음에 301, 열 기록 앞마다 303(빈 문자열)을 둔다.
  - AcDbBlockPolarStretchAction: (BL, TV) ×6(DXF 92+301 … 97+306, 섞어서), BL 73 + RD2 틀 점(1011·1021)…, BL 72 + (H, BL n + BL…)…,
    BL 74 + H 332…, BL 75 + (BL 76, BL 78 + …)…, BD 141, BD 140, BS 77.
- ACAD_EVALUATION_GRAPH: BL 96, BL 97, BL 노드 수, 노드마다 BL 91, BL 93, BL 95, H 360(하드 소유), BL 92 ×4,
  BL 간선 수, 간선마다 BL 92, BL 93, BL 94, BL 91 ×2, BL 92 ×5. DXF에는 개수가 없다.
- ACDB_BLOCKREPRESENTATION_DATA: BS 70, H 340(하드 포인터, 정의 블록 레코드).
- ACDB_DYNAMICBLOCKPURGEPREVENTER_VERSION: BS 70, H(하드 포인터, 블록 레코드). 이 핸들은 DXF에 없다: 표본·예제 90개는 소유 사전
  (블록 레코드의 확장 사전)의 소유자와 같아서 쓸 때 그 값으로 채운다(공개 짝 하나는 0이었다 — 그래도 블록 레코드를 쓴다).
- 클래스 목록 값(만든 버전·유지보수): 대부분 25/55, 위치 식 25/20, 지움 막기 25/61, 표현 자료 25/58(`writer/classes.ts`).
  DXF 서브클래스 표지는 대소문자를 가리지 않고 받는다(DWG에는 표지가 없다).

DWG 리더는 XRECORD 점을 "x,y,z" 태그 하나로 담는다. 동적 블록 모듈의 캐시 해석(`edit/dynblock/reference.ts` `splitRecord`)은
이를 DXF처럼 10·20·30으로 풀어 읽는다(쓰기는 둘 다 받는다).

### 풀지 않는 경우(같은 버전일 때만 원본 비트 보존)

DXF 짝이 없어 DXF 코드를 확인하지 못한 자료가 든 객체는 풀지 않는다(DWG 배치는 위와 같이 확인했다):
- XY·극좌표 매개변수의 값 목록(개수가 0이 아닐 때). 예제 도면의 구조 블록 XY 매개변수 4개가 여기에 걸린다. 선형과 같은 꼴(증분 코드 + 1:
  XY X 145, Y 149, 극좌표 거리 144, 각도 148)로 짐작되지만 쓰지 않는다(DXF 리더 쪽 정의 해석은 이 짐작 코드로 읽는다).
  720차: LibreDWG `src/dwg2.spec` `AcDbBlockParamValueSet_fields`의 목록 코드는 최소 코드 + 3 — XY는 Y 149·X 145로 짐작과 같다. 다만 LibreDWG는
  `BLOCKXYPARAMETER`의 DWG 안 차례를 X 값 집합 먼저(DXF는 Y 먼저)로 적어 이 코덱(Y 먼저)과 다르다. 값이 다른 두 값 집합의 DWG·DXF 짝으로 가르기 전에는 쓰지 않는다.
- 극좌표 신축의 BL 72 목록(점이 묶인 객체, 공개 짝 도면의 두 동작)과 BL 78이 0이 아닌 노드 기록.
- 그 밖에 표본에 없던 값 종류의 평가식, 0이 아닌 축척 동작 끝 바이트.
- 구속 매개변수(BLOCK…CONSTRAINTPARAMETER)와 BLOCKPARAMDEPENDENCYBODY는 DXF 실물(architectural_example-imperial의 창 블록)만
  있고 DWG 짝이 없다. 블록 속성 표(BLOCKPROPERTIESTABLE·BLOCKPROPERTIESTABLEGRIP)와 사용자 매개변수(BLOCKUSERPARAMETER)는 DWG 실물
  (avbrakel/AutoCAD-UpdateBlockPropertyTable-Arx `testDrawing.dwg`·`testDrawingA.dwg`, R2010·R2013)만 있고 DXF 짝이 없다.
  같은 버전이면 원본 비트로 남고, 다른 버전이면 그래프를 뺀다.
- 값 목록이 있는 XY·극좌표 매개변수, 점이 묶인 극좌표 신축은 이번에 찾은 공개 도면(아래)에도 DXF 짝이 없었다.

### 배열 표현(평가 규칙, `edit/dynblock/evaluate.ts`)

공개 도면의 AutoCAD 표현 블록(*U)과 같은 규칙(ACadSharp BLOCKXYPARAMETER 짝, LetsBIMtogether/CADbaseDrawingTemplate
`AG-TEMPLATE-v1-0.dwg`의 선형 배열 블록 넷·표현 50여 개, EZstruct 시험 DXF의 극좌표 배열)로 평가하면 표현 블록과 같은 형상이 된다:
- 개수 = floor(|거리| / 간격)(1 이상). XY는 열 = floor(|X 거리| / 141), 행 = floor(|Y 거리| / 140), 사본은 끝점 쪽(거리 부호)으로.
  선형·극좌표는 141 간격으로 첫 점 → 둘째 점 방향.
- 사본은 원본 뒤에 배열 동작 차례로, XY는 행 바깥·열 안쪽 차례. 사본의 ETag 색인은 원본의 색인(표현 블록에 같은 색인이 여럿),
  1005는 제 핸들, 보이지 않음은 원본을 따른다.
- 매개변수 기준점이 움직이면 선택 객체가 같이 움직인다(XY 표본의 원).
- 정의 블록의 XDATA AcDbBlockArrayActionBEDITTag 객체는 블록 편집기의 미리보기 사본으로, 표현 블록에는 들어가지 않는다.
- 참조 캐시에는 배열 동작 레코드가 없다(XY 표본).

## 주석 축척 컨텍스트 데이터(`ctxcodec.ts`)

객체의 확장 사전 → `AcDbContextDataManager` → `ACDB_ANNOTATIONSCALES` → `*A1`… 사전 항목(보통 DICTIONARY라 원래부터 읽힌다)이
가리키는 축척 표현 레코드. 공통: BS 70 클래스 판, B 290 기본, 핸들 흐름 첫 자리 H 340 SCALE(하드 포인터). DXF는
`100 AcDbObjectContextData`·70·290·`100 AcDbAnnotScaleObjectContextData`·340 다음 종류별 태그.

| 클래스 | DWG(공통 다음) | DXF 태그 | 확인 |
| --- | --- | --- | --- |
| TEXT | BS 70, BD 50(라디안), 2RD 10, 2RD 11 | 70, 50(도), 10·20, 11·21 | 표본 6개(R2010~R2018) 비트·AutoCAD DXF 태그 같음 |
| MTEXTATTRIBUTE | TEXT + B 290 여러 줄. 1이면 포함 객체: BL 반응자 0, (R2004+) B 확장 사전 없음, (R2013+) B 0, H 소유자, (R2000 또는 확장 사전이 있으면) H 확장 사전, MTEXT 레코드(BS 판, B 기본, H 축척, MTEXT 필드) | TEXT + 290, 여러 줄이면 `101 Embedded Object`·70·290·340·MTEXT 필드(표지 없이 — 짐작) | 한 줄: 예제 도면 118개(R2007·R2018)·공개 DXF 252개. 여러 줄: 실물 없음(기능 명세 6.1), 왕복 |
| BLKREF | BD 50, 3BD 10, BD 41·42·43 | 50(도), 10·20·30, 41·42·43 | 예제 도면 52개 비트 같음 |
| MTEXT | BL 70, 3BD 10, 3BD 11, BD 40~43, BL 71(열이면 BL 72, BD 44·45, B 73·74, 동적 열(2)이고 자동 높이가 아니면 열마다 BD 46) | 같은 순서 | 공개 도면 DWG 4개(R2018, 하나는 DXF 짝)의 비트·태그 같음, 공개 DXF 161개 왕복. AutoCAD는 정의 높이가 없는 MTEXT에 71 = 2·72 = 1·73 = 0과 46 하나를 쓴다 |
| ALDIM·ANGDIM·RADIM·DMDIM·ORDDIM·RADIMLRG | 2RD 10 문자 위치, B 294, BD 140, H 2 블록(하드 포인터), B 293·298·291·70·292·71, RC 280, B 295(15비트), B 296·297, 3BD 점(11 / 11·12 / 11·12·13) | `100 AcDbDimensionObjectContextData`, 2 블록 이름, 293, 10·20, 294, 140, 298·291·70·292·71·280·295, 296·297, `100 종류 표지`, 점 | 공개 도면 DWG·DXF 짝 2개(R2013, ALDIM 52·DMDIM 2)의 태그·비트 같음, 공개 DWG(R2018) ALDIM·ANGDIM·DMDIM 4개 비트 같음. 71 = 1·280 = 16 레코드 26개로 71·280의 자리를 정했다(앞 다섯 비트는 실물이 모두 0이라 DXF 순서). RADIM·ORDDIM·RADIMLRG는 실물 없음. 2는 읽은 뒤 build.ts가 블록 이름으로 바꾼다 |
| HATCHSCALE | BL 78, 선마다 BD 53·43·44·45·46, BS 79, BD 49…; BD 40, 3BD 10, BL 90, 루프마다 BL 90·B 290. 290 = 0이면 그 루프의 경계가 해치 본문 경계 경로 꼴로 따른다(원본 객체 수 없이): 폴리선(90의 비트 2)은 B 볼록·B 닫힘·BL 수·2RD(볼록이면 BD)…, 모서리는 BL 수·RC 종류와 종류별 자료(스플라인 맞춤점은 R2010+) | `100 AcDbHatchObjectContextData` + 같은 순서(53은 도). 루프 경계는 HATCH 경계 경로 그룹 코드 차례: 폴리선 72·73·93·10/20·42, 모서리 93·72와 선 10/20·11/21, 호 10/20·40·50·51(도)·73, 타원호 10/20·11/21·40·50·51·73, 스플라인 94·73·74·95·96·40…·10/20(·42)…·97·11/21…·12/22·13/23 | 공개 도면 DWG(R2018) 3개 비트 같음. 루프 경계: 공개 도면 DWG(R2018) 20개의 레코드 67개(폴리선 루프 80, 선 모서리 루프 35)가 끝 비트까지 맞고 다시 쓴 자료 비트가 같다(도 ↔ 라디안 반올림 뺌), 점은 해치 본문의 같은 루프와 같다(시작 꼭짓점만 다른 것 2). 호·타원호·스플라인 루프와 DXF 태그는 실물 없음(HATCH 꼴로 짐작) |
| HATCHVIEW | HATCHSCALE + H 330 뷰포트(소프트), 3BD 10, BD 51, B 290 | + `100 AcDbHatchViewContextData` | 공개 도면 DWG(R2018) 3개 비트 같음: 관리자 사전의 `ACDB_ANNOTATIONSCALE_VIEW_COLLECTION`(`ACDB_ANNOTATIONSCALES` 앞)에 축척 레코드마다 하나, 축척·기본·패턴 선·루프는 축척 레코드와 같고 40 = 1, 10 = 0 벡터, 330 = 0, 시선 (0, 0, 1), 51 = 0, 290 = 0. 편집은 이 꼴로 다시 만든다(`edit/annoscale/context.ts` `syncHatchViewsOps`). 122차에 실제 DWG 전체로 다시 셌다: 뷰 레코드가 있는 주석 해치 67개 중 59개는 뷰가 축척 레코드보다 많고, 같은 축척의 축척 레코드가 있는 뷰 239개는 40 = 1·10 = 0 벡터·51 = 0·끝 290 = 0이 모두 같지만 330은 뷰포트 핸들 141·0 98이다. 뷰 루프 1,230개는 모두 290 = 1(축척 레코드가 경계를 적은 루프 167개도) — 만드는 뷰도 경계 없이 290 = 1. 뷰포트를 가리키는 뷰 가운데 그 뷰포트 주석 축척과 축척이 같은 120개 중 116개의 패턴 선이 같은 축척 레코드 선과 같다 |
| MLEADER | 다중 지시선 컨텍스트 자료(사양 20.4.86): 지시선 루트 → 내용 → 기준 평면 → (R2010+) BS 273·272 | MULTILEADER의 `CONTEXT_DATA{` 안 태그와 같은 순서(내용 → 지시선 → 272·273), 재지정 없는 지시선 선은 91 뒤 특성 없음 | MULTILEADER 본문의 같은 자료로 확인: 표본 R2004~R2018 각 15개가 AutoCAD DXF 태그와 같고 다시 쓴 비트도 같다(R2000은 CMC가 ACI만이라 트루컬러 배경색이 다르다) |
| LEADER | BL 70, 3BD 10…, 3BD 11, B 290, 3BD 12·13 | 같은 순서 | 공개 도면 DWG·DXF 짝 2개(R2010·R2018)와 DWG 2개의 태그·비트 같음(290 = 0, 13이 0이 아닌 것도 있다) |

- 사양과 다른 점: MLeaderAnnotContext의 "문자가 없으면 B 296"은 문자가 있을 때도 B 하나(늘 0)가 있다 — 문자 다음에 B 296을 읽으면
  표본 비트와 맞는다. R2010+ 지시선 선의 재지정 특성은 재지정이 없어도 늘 있다(BS 1, CMC ByBlock, H 0, BL −2, BD 0, H 0, BL 0).
- 클래스 목록 값: 모두 `ObjectDBX Classes`, 프록시 플래그 1153, 만든 버전 27/0(표본의 TEXT·BLKREF·MTEXTATTRIBUTE·ALDIM).
  공개 도면의 ALDIM·ANGDIM·DMDIM·HATCHSCALE·HATCHVIEW·MTEXT 클래스도 `ObjectDBX Classes`·1153.
- 공개 도면에서 본 15번째 종류 `ACDB_FCFOBJECTCONTEXTDATA_CLASS`(공차, DWG 1개·DXF 짝 없음)는 풀지 않는다(원본 비트만).
- 실물 대조 도구(개발 중, 저장소 밖 `.runtime/annoreal/`): 공개 도면 DWG의 레코드를 풀어 같은 도면 DXF의 태그와 맞추고, 다시 쓴
  비트를 원본 본문 비트와 맞춘다(R2010+ 핸들 흐름 끝의 바이트 맞춤 비트는 빼고). 82개 모두 같다.
- 쓰기: R2000부터 쓴다(AutoCAD SAVEFIDELITY 0과 같다). 판은 저장 버전 값. R2018 주석 MTEXT(이 파일에 쓰는 MTEXT 레코드가 있는 것)는
  "주석 아님" 비트 0, 인라인 기록 없음. 주석 치수의 DSTYLE 40은 AutoCAD 값(주석 스타일이면 없음, 아니면 0, `io/annoscale.ts`).
- 코드 페이지 고르기(R2007 이전)에 다중 지시선 문자(객체와 레코드의 304)도 넣는다.
