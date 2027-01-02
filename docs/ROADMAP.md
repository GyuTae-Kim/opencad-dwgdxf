# 로드맵

목표는 서버와 해석 엔진이 있어야 하던 웹 2D CAD의 일을 브라우저 안에서 모두 하는 것입니다.
서버가 하던 파일 해석·편집 계산·저장은 웹 워커가 맡습니다.

## 1단계: 보기와 측정 (완료)

- [x] DXF R12~R2018 리더(ASCII·이진, CP949·UTF-8)
- [x] DWG R13~R2018 리더(ODA 공개 명세로 새로 작성), R12 리더(공개 형식 설명으로 새로 작성, 49차)
- [x] WebGL2 렌더러: 공간 격자 묶음, 그리기 순서 깊이, 선가중치, 투명도, 글리프 인스턴스
- [x] 블록 펼치기(도면층 0·ByBlock 상속, MINSERT, 중첩 16단계), 선종류(복합 선종류 문자), 해치(무늬·단색·그라데이션)
- [x] 문자: 단선 글꼴(SHX 대신), Noto Sans KR 조각 받기, TEXT 정렬, MTEXT 서식·줄바꿈·쌓기·열
- [x] 치수(치수 블록, 블록 없는 치수는 정의점으로), 지시선, 다중 지시선, 여러 줄, 표, 가리기
- [x] 모형·배치 탭, 뷰포트(축척·비틀기·뷰포트별 동결)
- [x] AutoCAD형 화면: 리본, 파일 탭, 명령행(별칭·키워드·점 입력), 상태 막대, 바로가기 메뉴
- [x] 선택(클릭·윈도우·걸침), 특성 팔레트, 도면층 팔레트, 치수 목록, 문자 찾기
- [x] 측정: DIST, MEASUREGEOM(빠른 측정·거리·반지름·각도·면적·부피), AREA, 방 면적표(ROOMAREAS — 걸레받이와 벽면적은 787차), 면적 산출 근거(AREABASIS — 798차), 도면층 물량표(LAYERQTY), ID, LIST, 객체 스냅, 직교
- [x] 내보내기: PNG, SVG, PDF

## 2단계: 편집과 저장 (완료)

- [x] 그리기: LINE, PLINE, CIRCLE, ARC, RECTANG, POLYGON, ELLIPSE, SPLINE, POINT, XLINE, RAY, DONUT, TEXT, MTEXT
- [x] 수정: MOVE, COPY, ROTATE, SCALE, MIRROR, OFFSET, TRIM, EXTEND, FILLET, CHAMFER, BREAK, JOIN, EXPLODE, ERASE, STRETCH, LENGTHEN, ARRAY
- [x] 그립 편집, 명령 취소·복구(U, REDO), 특성 팔레트에서 값 바꾸기, MATCHPROP, 클립보드(Ctrl+C·X·V)
- [x] DXF 저장(R12~R2018, ASCII·이진, 모델이 해석하지 않는 자료는 원본 태그로), 새 도면(acadiso·acad)
- [x] 극좌표 추적, 객체 스냅 추적
- [x] 동적 입력(F12, 커서 옆 프롬프트·거리·입력 중인 값)
- [x] 수정 보강: ALIGN, BLEND, COPYM, EXTRIM, OVERKILL, REVERSE, DIVIDE, MEASURE, PEDIT, SPLINEDIT, BOUNDARY, REVCLOUD, WIPEOUT, SCALETEXT, JUSTIFYTEXT
- [x] 블록·그룹·선택: BATTMAN, ATTSYNC, BCOUNT, BURST, BLOCKREPLACE, MINSERT, WBLOCK, GROUP·UNGROUP(PICKSTYLE 그룹 선택), SELECT, QSELECT, SELECTSIMILAR, FILTER
- [x] 유틸리티: OOPS, RENAME, AUDIT, STATUS, QUICKCALC·CAL, LIMITS(한계 밖 점 거부), MULTIPLE, REDRAW

## 3단계: 주석·블록·출력

- [x] 치수 작성(DIMLINEAR·DIMALIGNED·DIMANGULAR·DIMRADIUS·DIMDIAMETER·DIMORDINATE·DIMARC) — 치수 스타일대로 치수 블록 생성
- [x] 해치 작성(무늬 66개, 경계 찾기, 섬, 틈 허용, 연관 해치)
- [x] 다중 지시선 작성(MLEADER)
- [x] 블록 삽입·정의, 속성 편집, 블록 편집기(BEDIT)
- [x] 페이지 설정, 배치 만들기·복사·이름 바꾸기·삭제, 흑백·회색조 플롯, 여러 배치를 한 PDF로
- [x] 치수 연속·기준선(DIMCONTINUE·DIMBASELINE)
- [x] 플롯 스타일 표(CTB) 파일 읽기(색·회색조·스크린·선가중치)
- [x] 플롯 미리보기(PREVIEW, 플롯 대화상자의 미리보기)
- [x] 치수 스타일 관리자(DIMSTYLE: 선·기호·문자·맞춤·단위·공차, 고치면 그 스타일의 치수를 다시 만듦)
- [x] 이름 있는 플롯 스타일 표(STB): 객체·도면층의 플롯 스타일 이름으로 펜을 고름
- [x] 치수·지시선 편집: DIMEDIT, DIMTEDIT, DIMSPACE, DIMBREAK, DIMJOGLINE, DIMJOGGED, DIMOVERRIDE, QDIM, QLEADER, MLEADEREDIT·ALIGN·COLLECT·STYLE
- [x] 기하 공차(TOLERANCE, 프레임·GDT 기호를 선으로), 중심 표식·중심선(CENTERMARK·CENTERLINE)
- [x] 표(TABLE·TABLEDIT·TABLECELL·TABLESTYLE), 필드(FIELD·UPDATEFIELD), 여러 줄(MLINE·MLSTYLE·MLEDIT)

## 3.5단계: 배치·뷰·제도 보조

- [x] 배치 뷰포트: MVIEW(구석·맞춤·켜기/끄기·잠금·객체·폴리곤·2/3/4), VPCLIP, VPLAYER, LAYVPI, CHSPACE
- [x] 뷰포트 안 모형 공간(MSPACE·PSPACE, 두 번 눌러 들어가고 나오기, 뷰포트 안 확대·이동이 뷰포트 뷰를 바꿈)
- [x] 명명된 뷰(VIEW 뷰 관리자, -VIEW)
- [x] 사용자 좌표계(UCS·UCSICON·UCSMAN, 2D 범위의 원점·회전)
- [x] 격자(F7)·스냅(F9), 제도 설정(DSETTINGS), 객체 스냅 설정(OSNAP·-OSNAP)(PDF 밑그림의 스냅은 765차)
- [x] 객체 격리·숨기기(ISOLATEOBJECTS·HIDEOBJECTS·UNISOLATEOBJECTS)
- [x] 도면층 도구(LAYLCK·LAYULK·LAYMCUR·LAYMCH·LAYCUR·LAYDEL·LAYMRG)
- [x] 특성 변경(CHPROP·CHANGE·COLOR·DDPTYPE·ATTDISP), 2D 솔리드(SOLID), TIME
- [x] 모형 타일 뷰포트(VPORTS·-VPORTS: 나누기·결합·이름 있는 구성, 저장하면 같은 타일로 열림)
- [x] 선택 순환(SELECTIONCYCLING), 밝은 화면 테마(COLORTHEME)
- [x] 뷰포트 최대화(VPMAX·VPMIN, 최대화 중 편집·Ctrl+R), 뷰포트 동기화(VPSYNC), 뷰포트 축척(VPSCALE)
- [x] 채우기(FILL)·빠른 문자(QTEXT)·끌기 모드(DRAGMODE), 등각투영 제도(ISODRAFT·ISOPLANE, F5, 등각원)
- [x] 도면층 상태(LAYERSTATE·-LAYERSTATE, ACAD_LAYERSTATES·.las 읽기·쓰기), 도면층 이전(LAYERP), SETBYLAYER

## 4단계: 저장 형식과 참조

- [x] DWG 저장(R2000·R2004·R2010·R2013·R2018, 같은 버전이면 해석하지 않은 객체도 그대로)
- [x] 래스터 이미지: 외부 참조 창(XR)에서 고른 로컬 파일로 연결(화면·PDF·SVG, 자르기·밝기·대비·흐리기)
- [x] 외부 참조(DWG·DXF): 고른 로컬 파일을 별도 문서로 열어 인스턴스 변환·XCLIP대로 그림(화면·뷰포트·출력, 저장 파일에는 섞지 않음)
- [x] PDF 언더레이: 고른 PDF의 페이지를 pdf.js로 그려 붙임(자르기·반전, 단색, 흐리기, 배경 맞춤, 화면·PDF·SVG)
- [x] 중첩 외부 참조(덮어씌우기 제외, 순환 차단), 외부 참조 도면층 재지정(`참조|도면층`, VISRETAIN, 뷰포트 동결)(선종류와 ByBlock은 763차)
- [x] 연관 치수(DIMASSOC·DIMREASSOCIATE·DIMDISASSOCIATE·DIMREGEN), 검사 치수(DIMINSPECT)
- [x] 파라메트릭 기하·치수 구속(GEOMCONSTRAINT·DIMCONSTRAINT·AUTOCONSTRAIN·PARAMETERS, 이 앱의 구속 기록으로 저장)
- [x] 동적 블록 참조 편집(DYNPROPS·RESETBLOCK·동적 그립), DWG의 동적 블록 객체 9종 해독·쓰기
- [x] 동적 블록: DWG의 뒤집기·XY·회전·조회·점·기준점·정렬·극좌표 매개변수와 이동·신축·회전·뒤집기·배열·조회·극좌표 신축 동작(30종) 읽기·쓰기, 점·극좌표 편집
- [x] 동적 블록: 배열 동작 평가(AutoCAD 표현 블록과 같은 사본), 정렬 매개변수 그립, 구속 기반 정의 평가(구속 매개변수 값 바꾸기), 대리 노드 DWG 읽기·쓰기
- [ ] 동적 블록: XY·극좌표 값 목록과 극좌표 신축 점 묶음의 DXF 코드, 블록 속성 표·사용자 매개변수(DXF 짝 필요), 구속 매개변수의 DWG 배치
- [x] AutoCAD 파라메트릭 구속(ACAD_ASSOCNETWORK) 읽기·편집(DXF·DWG R2000~R2018): 기하 구속 11종, 거리·반지름·지름 치수 구속, 변수·사용자 매개변수, 고치면 원본 망을 같은 형식으로 갱신
- [x] 이 앱에서 만든 구속을 AutoCAD 2D 구속 그룹으로 저장(일치·평행·직교·동일선상·접선·동심·같은 길이·같은 반지름·수평·수직·고정, 거리·반지름·지름), 같은 반지름 구속 읽기·편집
- [ ] AutoCAD 구속: 각도·대칭·부드러움·타원·스플라인 구속(실물 없음), 다른 매개변수를 쓰는 식의 변수(DXF 배치 미확인)
- [x] 주석 축척(CANNOSCALE·SCALELISTEDIT·OBJECTSCALE·ANNOALLVISIBLE·ANNOAUTOSCALE, 뷰포트마다 주석 축척으로 그림)
- [x] 주석 축척: 치수·해치·다중 지시선의 AutoCAD 축척 레코드 읽기·쓰기(DXF·DWG R2000~R2018), DWG의 MTEXT·블록 참조·속성 레코드
- [x] 주석 축척: 공개 AutoCAD 도면(DWG·DXF 짝)으로 치수·MTEXT·해치·HATCHVIEW·LEADER 레코드 배치 확인, 치수 15비트·MTEXT 열 높이 읽기·쓰기, 해치 뷰포트별 표현(HATCHVIEW) 만들기
- [x] 주석 축척: 해치 레코드 루프의 경계(290 = 0 — 해치 본문 경계 경로 꼴) 읽기·쓰기, 만드는 해치 레코드의 루프 종류를 경로 플래그 그대로, 만드는 HATCHVIEW 루프는 경계 없이(122차 — 실제 DWG 20개의 레코드 67개 비트 같음)
- [ ] 주석 축척: 치수 레코드 값(71·280 등)의 뜻, 여러 줄 속성·다중 지시선·반지름·세로좌표 치수 레코드 실물, 공차(FCF) 레코드, AutoCAD에서 열어 확인
  (123차에 잰 치수 레코드 5,951개의 (71, 280): (1, 31) 3,389·(0, 0) 2,318·(1, 16) 230·(0, 16) 9·(1, 17)·(0, 1)·(0, 31) 몇 개 — 280은 비트 묶음으로 보이지만 뜻을 가를 근거가 없어 새 레코드는 그대로 0)
  (해치 루프 경계는 122차에 DWG만 실물로 맞췄다: DXF 태그는 짝이 없어 HATCH 경계 경로 그룹 코드 차례로 두었고, 호·타원호·스플라인 루프는 실물이 없다(폴리선 80·선 모서리 35만 봤다).
  290 = 0 루프 플래그는 모두 512 비트가 있지만 512 비트 루프에도 290 = 1이 있어 AutoCAD가 언제 경계를 적는지는 모른다 — 적은 점은 모두 해치 본문 루프와 같았다.
  해치 레코드의 패턴 선이 기본 레코드와 같은 것(축척 배율 비와 맞지 않는 것)이 새로 읽은 비기본 레코드 36개 중 34개, 전부터 읽던 48개 중 12개다. 이 앱은 레코드 선을 그대로 그린다 —
  AutoCAD 뷰 레코드(HATCHVIEW)도 그 뷰포트 축척과 같은 것 120개 중 116개가 같은 축척 레코드 선이지만, AutoCAD가 그 축척으로 볼 때 다시 계산하는지는 AutoCAD에서 열어 봐야 안다.
  HATCHVIEW 모음: 실물은 뷰가 축척 레코드보다 많은 해치가 67개 중 59개, 뷰 239개 중 141개가 뷰포트 핸들(330)을 가리키는데, 이 앱은 편집 뒤 축척 레코드마다 하나(330 = 0)로 다시 만든다)
- [x] 도면 비교(COMPARE: 색·구름형 리비전·가져오기·스냅샷 내보내기) — 시작점·방향, 끄거나 동결한 도면층, 같은 이름의 다른 블록은 762차, 바뀐 것 목록(COMPARELIST)은 785차, 도면에 넣는 표와 번호는 786차, 화면의 번호와 앞 도면만 보기는 788차, 번호를 눌러 그 줄로 가기는 789차, 여러 도면을 한꺼번에(COMPARESET)는 791차, 배치의 구름과 한 모형에 든 도면마다는 797차, 글과 자리가 함께 바뀐 문자를 한 줄로는 795차
- [x] 외부 참조 비교(XCOMPARE: 다시 불러온 외부 참조의 이전·지금 버전, 모형 공간 최상위 참조) — 바뀐 것 목록 · 표 · 번호는 786차, 참조 안의 것을 가리지 않는 번호는 788차
- [x] 참조 제자리 편집(REFEDIT·REFSET·REFCLOSE), 전자 전송(ETRANSMIT)
- [x] 도면층 탐색·복사·변환(LAYWALK·COPYTOLAYER·LAYTRANS), CAD 표준(STANDARDS·CHECKSTANDARDS), 디자인센터(ADCENTER)
- [x] CAD 표준 연결을 AutoCAD 형식(AcStStandard)으로 저장, LAYTRANS 매핑 불러오기·저장(DWS의 ACLAYTRANS)
- [x] 문자 도구(TXT2MTXT·TEXTALIGN·ATTIPEDIT), 원호 정렬 문자(ARCTEXT, 새로 만든 것은 이 앱 기록 블록으로 저장)
- [x] 스마트 치수(DIM), 옛 지시선(LEADER), 경로 배열(ARRAYPATH, 비연관), -LAYER·-WBLOCK
- [x] 연관 배열(ARRAYRECT·ARRAYPOLAR·ARRAYPATH 연관, ARRAYEDIT·ARRAYCLOSE, 배열 그립·특성, AutoCAD DXF 배열 읽기·편집)
- [x] 연관 배열: 새 배열을 AutoCAD 연관 객체로 쓰기(직사각형·원형·선 경로), DWG 안 AutoCAD 배열·구속의 연관 객체 해독·쓰기
- [x] 연관 배열: 곡선 경로(호·원·폴리선·스플라인) 배열의 AutoCAD 곡선 캐시 읽기·쓰기(DXF·DWG)
- [ ] 연관 배열: 타원 경로, 지운 항목 플래그(실물 없음)
- [x] Express Tools: TCASE·TCOUNT·TORIENT·TEXTFIT·TEXTMASK·TCIRCLE·TXTEXP·SSX·GETSEL·XLIST·XDLIST·NCOPY·GATTE·BREAKLINE·MPEDIT·EXOFFSET·FLATTEN·CDORDER·MKLTYPE·SHOWURLS·REDIR
- [x] 스크립트(SCRIPT·RSCRIPT·RESUME·DELAY, .scr 끌어 놓기)와 명령행 버전 명령(-INSERT·-ATTEDIT·-ARRAY·-HATCH·-BOUNDARY·-PURGE·-STYLE·-LINETYPE·-DIMSTYLE·-UNITS·-OVERKILL·-XREF·-IMAGE·-PLOT), PSETUPIN
- [x] 도면층 필터(특성 필터·그룹 필터, 필터 반전, FILTERS — 이 앱 기록으로 저장하고 AutoCAD의 ACLYDICTIONARY는 보존)
- [x] 도면층 필터를 AutoCAD 형식(ACLYDICTIONARY: AcLyLayerFilter 식·AcLyLayerGroup 핸들, 중첩)으로 읽고 쓰기, 바꿀 수 없는 식은 읽기 전용으로 보존
- [ ] 도면층 필터: 투명도·플롯 스타일·설명·트루컬러 열 이름과 중첩 필터 실물 확인, 지금 고른 필터(290·`<All`) 연동
- [x] AutoLISP 부분 집합(명령행·스크립트 평가, defun c:, command, get*, entget·entmod·entmake, ssget 필터, APPLOAD·.lsp 끌어 놓기)
- [x] 스크립트·AutoLISP: 객체 선택 방식 WP·CP·F, LAYOUT 템플릿(T)·다른 이름으로 저장(SA), 확장 데이터·사전·XRECORD 함수, nentsel·textbox·osnap·grdraw, 이번 세션에 연 파일 읽기
- [x] 좁은 화면·휴대폰·태블릿 배치(겹쳐 펼치는 리본, 아래쪽 팔레트 시트, 상태 막대 넘침 메뉴, 소프트 키보드)
- [x] 블록·참조 명령: ATTOUT·ATTIN·ATTEXT·ATTREDEF, XATTACH·IMAGEATTACH·PDFATTACH·XBIND·XOPEN·BLOCKTOXREF, UNDEFINE·REDEFINE·BASE·TINSERT·PASTESPEC, BLOCKSPALETTE, DIMEX·DIMIM
- [x] 편집·표시 명령: HATCHGENERATEBOUNDARY·HATCHSETBOUNDARY·HATCHSETORIGIN, IMAGEADJUST·IMAGEQUALITY·TRANSPARENCY·PDFADJUST·PDFLAYERS, DIMCENTER, TABLEEXPORT·MATCHCELL, QUICKPROPERTIES, DBLIST, GROUPEDIT, STRETCH의 걸침 폴리곤
- [x] 파일·출력 명령: CLOSEALL·SAVEALL·REVERT, PLOTSTAMP, PLOTSTYLE·CONVERTCTB·CONVERTPSTYLES, MVSETUP·LAYOUTWIZARD, WMFOUT, IMPORT
- [ ] 표 셀 블록(TINSERT를 셀에 담기), AutoCAD Express .dim 실물 형식, PDF 언더레이 대비 표시, IMAGEQUALITY·VIEWRES 화면 반영
- [ ] 스크립트·AutoLISP: (redraw 이름 모드) 강조, MINSERT 칸별 nentsel, 실제 휴대폰 기기 확인
- [x] 등각 설정(SNAPSTYL·SNAPISOPAIR)을 VPORT에 저장, 명령 시작 경합 수정과 앱 확장 지점(src/app/hooks.ts)
- [x] 표를 AutoCAD 표로 남기기: DXF의 셀 병합·셀 정렬·셀 서식, DWG의 ACAD_TABLE·TABLESTYLE 쓰기(R2000~R2018)
- [x] 필드 회색 배경 표시(FIELDDISPLAY)
- [x] AutoCAD FIELD 객체 읽기·쓰기(DXF·DWG)
- [x] PDF 가져오기(PDFIMPORT: 벡터 형상·솔리드 채우기·트루타입 문자) — 원·호 되살리기, 자르기, PDF 도면층, 선종류, 글의 높이·폭은 761차
- [x] 나선(HELIX: 기준·상단 반지름, 회전 수, 비틀기), 스케치(SKETCH), 그라데이션(GRADIENT), 블록 개수(COUNT)
- [x] 이미지·PDF 자르기(IMAGECLIP·PDFCLIP·CLIP), 블록으로·원래 좌표에 붙여넣기, EXPORT·JPGOUT·BMPOUT
- [x] 해치 편집(HATCHEDIT), 블록 자르기(XCLIP), 하이퍼링크(HYPERLINK), 데이터 추출(DATAEXTRACTION, 표·CSV)
- [x] 자동 저장과 도면 복구(SAVETIME·DRAWINGRECOVERY·RECOVER, 이 브라우저에만)
- [x] 배치를 모형으로 내보내기(EXPORTLAYOUT)

## 5단계: AutoCAD처럼 편집하기 (2026-10-16)

저장소 이름을 `2dcad-viewer`에서 `opencad-dwgdxf`로 바꾸고, 보기 전용 뷰어가 아니라 편집기로 쓰도록 손으로 고치는 흐름을 채웠습니다.
서버 기반 웹 2D CAD의 기능 목록과 영역별로 맞대어 빠진 것을 찾았습니다.

- [x] 시작 화면의 새 도면(mm·인치), 소개·제목·공유 이미지를 편집기 기준으로
- [x] 직접 조작: 선택한 객체 끌어 옮기기·복사, 올가미 선택, 창·올가미 미리 강조, 오른쪽 클릭 Enter·상황별 메뉴(SHORTCUTMENU), 두 번 눌러 고치기
- [x] 동적 입력(상대 좌표 기본, 거리·각도 칸 Tab 잠금), 객체 스냅 재지정 입력(END…·FROM·M2P·TT·점 필터), 접점·연장선·평행·가상 교차점·기하학적 중심 스냅, 기본 OSMODE 4133
- [x] Shift 임시 직교, Ctrl 제도 키, 객체 선택 옵션 G·M·AU·SI·U
- [x] 다기능 그립(폴리선 정점·호/선 변환, 길이 조정·반지름, 스플라인 맞춤점, 치수 문자·연속·기준선), 그립 편집 모드·Ctrl 복사·여러 핫 그립·동적 치수
- [x] RECTANG·CIRCLE Ttr·PLINE 호·XLINE·ELLIPSE 호·SPLINE 옵션, 명령행 ARRAYRECT·ARRAYPOLAR, UNDO 옵션, LENGTHEN 동적, PEDIT 정점 편집, TRIM·EXTEND 걸치기·울타리·Shift 전환, MOCORO, REVCLOUD 수정, 3DPOLY·3DFACE·TRACE, 고도·두께
- [x] 여러 줄 문자 제자리 편집기(서식·스택·목록·열·필드), TEXT 도면 위 입력, TEXTEDIT 확장(다중 지시선·공차·지시선 주석·치수 문자), 찾기 및 대치
- [x] 특성 팔레트의 치수·다중 지시선·공차·표 셀 편집, 한 창짜리 DIMSTYLE 관리자, STYLE 대화상자, MLEADER 옵션, 지시선 연관, FIELDEVAL
- [x] BLOCK 재정의·-BLOCK, ATTDEF·INSERT·EATTEDIT 보강, 다른 도면 붙여넣기의 익명 블록 충돌 수정, ADDSELECTED
- [x] 시스템 변수 바로 입력·SYSVDLG·ALIASEDIT·OPTIONS(화면에 바로 반영)·DWGPROPS(DWG 요약 정보 왕복), PAGESETUP 관리자, PLOT 배치에 적용·브라우저 인쇄
- [x] 스냅 표식 위 Tab 순환(겹친 스냅 점), LINE의 지연된 접점(점에서 원에 그은 접선, 두 원의 공통 접선)
- [x] 지연된 접점을 PLINE 시작점·XLINE 첫 점·CIRCLE 3P로, Ttr·TTT는 접점 스냅 점 요청, 폴리선 호 구간의 접점 스냅
- [x] AUTOSNAP 비트를 AutoCAD 도움말대로(2 AutoSnap 툴팁, 4 마그넷 — 전에는 둘을 바꿔 읽어 AutoCAD 값을 주면 다른 칸이 꺼졌다)
- [x] AUTOSNAP 마그넷(4 — 잡은 스냅점에 십자선을 붙인다)과 추적 비트(8·16 — F10·F11·상태 막대·DSETTINGS·OPTIONS·AUTOSNAP 값이 한 상태, 이 브라우저에 저장),
  OPTIONS의 AutoTrack 툴팁 표시(32), SETVAR로 머리말에 없는 이 브라우저·세션 변수 바꾸기(2026-10-28)
- [x] 오른쪽 버튼 끌어 놓기 메뉴(고른 객체를 오른쪽 버튼으로 끌어 놓은 자리에 여기로 이동·여기로 복사·블록으로 붙여넣기·취소 — 도움말 "About Copying Objects",
  각각 명령 취소 한 단계, Esc, 손가락은 길게 누르기가 정밀 조준이라 없음)(2026-10-29)
- [ ] 오른쪽 버튼으로 다른 도면·다른 앱으로 끌어 놓기(도움말 "About Copying Objects"는 열린 도면 사이와 다른 앱으로도 끌 수 있다고 적는다 — 이 앱은 한 화면에 도면 하나라 하지 않았다)
- [x] POLARMODE를 AutoCAD 뜻(1 마지막 선분 기준 각도, 2 객체 스냅 추적에 극좌표 각도, 4 추가 각도, 8 Shift로 획득)으로, 켜기·끄기는 AUTOSNAP 8만,
  POLARANG(증분 각도 — 목록 밖 각도도)·POLARADDANG(추가 각도)을 이 브라우저에 저장하고 제도 설정·OPTIONS·상태 막대에서 고르기, LINE 명령 취소(U) 뒤 시작점(2026-10-28)
- [ ] 지연된 접점이 첫 점일 때의 극좌표 추적 기준점(도움말에 없어 지금은 찍은 자리)
- [x] 제도 설정 추가 각도 목록의 새로 만들기·삭제 단추(10개까지, 같은 방향 거르기, 0~360 밖은 같은 방향으로 넣고 알림, 키보드·화면 읽기),
  POLARANG·POLARADDANG을 도면의 각도 단위(AUNITS·AUPREC)로 보이고 받기(저장값은 도, 명령행은 도에 단위 표시도)(2026-10-28)
- [ ] 상대 극좌표(POLARMODE 1)의 "고른 객체": 지금은 LINE·PLINE이 마지막으로 그린 선분만 기준으로 삼는다. 기준점을 기존 선의 끝점에 스냅했을 때 그 선을 기준으로 삼는지는
  공개 도움말(POLARMODE "selected objects", 제도 설정 "last segment drawn", 극좌표 각도 설정 절차 "last object you created")에 자세히 없어 하지 않았다
- [ ] 상대 극좌표일 때 동적 입력 각도 칸(지금은 절대 극좌표와 같은 도면 단위의 0 방향 기준). 제도 설정 동적 입력 탭·치수 입력 설정 도움말에는 그리는 중의 각도 기준이 없다
- [x] 극좌표 추적의 0 방향·방향을 ANGBASE·ANGDIR로(증분 각도의 배수·추가 각도·POLARMODE 2의 객체 스냅 추적), 추적 툴팁 각도를 AUNITS·AUPREC로,
  동적 입력 각도 칸과 명령행 극좌표(d<a·@d<a·원통·구)도 같은 기준(도움말 "About Polar Tracking and PolarSnap", "About Entering 2D Polar Coordinates")(2026-10-29)
- [x] ROTATE의 회전 각도 숫자는 ANGDIR 쪽으로(도움말 "About Rotating Objects"), 참조의 참조 각도·새 각도 숫자는 절대 각도(UCS X축 + ANGBASE에서 ANGDIR 쪽),
  DIST·MEASUREGEOM 거리의 X·Y 증분과 XY 평면 각도를 현재 UCS에서 재고 각도를 0 방향·방향으로(도움말 DIST, "Direction Control", "Advanced Setup")(2026-10-29)
- [ ] 그 밖의 각도 입력과 표시에 ANGBASE·ANGDIR — 명령별 도움말에 각도 기준이 없어 그대로 둔 것: 그립 회전·MOCORO 회전 각도, TEXT·MTEXT 회전 각도,
  INSERT·블록 회전 각도, LIST·특성 팔레트의 선 각도·호 시작/끝 각도, 그 밖의 getangle 밖 각도 프롬프트. ROTATE에서 점으로 준 회전 각도가 ANGBASE에서 재는지도 도움말에 없다
  (18차에 TEXT·LIST 도움말을 다시 찾아보았으나 각도 기준을 적은 곳이 없었다. 19차에 LIST의 위치는 도움말대로 현재 UCS로 바꿨다 — 델타·각도는 그대로).
  각도 숫자 입력이 AUNITS(그라드·라디안·방위)를 따르는지(지금 ROTATE는 도). SETVAR·명령행에서 방위(N 80d E)로 준 POLARADDANG은 아직 동쪽 0·반시계 기준으로 읽는다(제도 설정은 도면 기준)
- [x] 타원·타원호·스플라인의 접점 스냅(기준점에서 그은 접점, LINE·XLINE·PLINE·CIRCLE 3P·Ttr·TTT의 지연된 접점), 가상 교차점을 객체의 정확한 형상으로(호 → 원, 타원호 → 타원, 블록 안 객체)
- [x] CIRCLE Ttr·TTT·3P에서 원이 곡선에 한 점으로만 닿는 경계(이중근), 점에서 스플라인에 그은 접선의 표본 한 칸 안 두 접점
- [x] Ctrl 순환 다기능 그립(GRIPMULTIFUNCTIONAL — 초기값 3, 1 Ctrl 순환, 2 커서를 올리면 뜨는 메뉴), 회전·축척 그립의 참조(R)
- [x] 치수 화살표 반전 값 읽고 쓰기(130차, Autodesk "To Flip the Direction of an Arrowhead"): R2007+ DWG의 비트와 DXF 74·75를 읽고 저장에 옮긴다
  (전에는 버리고 0으로 써서 AutoCAD가 다시 그리면 반전이 풀렸다 — 실제 도면 3개의 치수 3개)
- [x] 치수 화살표 반전 그림과 명령(131차): 이 앱이 회전 선형 치수의 그림 블록을 다시 만들 때 닫고 채운 화살촉의 반전을 그린다. 도움말에는 그림 규칙이 없어
  AutoCAD가 그린 반전 블록이 든 실제 도면 3개의 치수 3개(바깥 화살촉 하나·둘을 안으로, 안쪽 둘을 밖으로)에서 읽었다 — 반전하지 않은 그림은 그대로, 반전한 화살촉마다
  몸통을 반대로, 몸통 밑동 너머 화살촉 길이 선, 발에서 원래 화살촉 자리만큼 선. 화살표 반전 `AIDIMFLIPARROW`(고른 점에 가까운 화살표, 바로 가기 메뉴,
  치수선 끝 그립 메뉴), 명령 취소, R2007+ DWG·DXF 저장
- [x] 정렬 치수의 화살표 반전 그림과 명령(150차): 반전 실물은 회전 치수뿐이지만(실제 도면 840개의 반전 치수 3개) 반전 깃발은 치수 공통 자료이고(130차),
  132차 맞춤 규칙이 정렬 치수에도 그대로 맞아(블록 같음 정렬 125 → 134) AutoCAD가 두 종류를 같은 배치로 그린다고 보고, 131차 꼴(치수선 좌표)을 정렬 치수의 닫고 채운 화살촉에도 그린다.
  화살표 반전 명령·바로 가기 메뉴·그립 메뉴도 정렬 치수를 받는다. 정렬 치수와 같은 방향 회전 치수의 그림이 반전까지 같음을 시험으로 지킨다. 실제 도면에 반전한 정렬 치수가 없어 앞 차수 결과에서 바뀌는 치수는 없다
- [x] 선형 치수 블록 화살촉의 화살표 반전 그림과 명령(534차): 반전 실물은 닫고 채운 화살촉뿐이지만 반전 명령은 선형 치수의 어느 화살촉에도 있고(AutoCAD 명령이 만드는 값),
  화살촉은 끝점에 방향으로 놓는 블록이라 131차 꼴(치수선 좌표와 화살촉 길이·자르는 길이)을 치수선을 화살촉 길이만큼 자르는 블록 화살촉(`_ClosedBlank`·`_Closed`·`_Open` 꼴·
  `_Dot`·`_Box`·`_Datum`·`_Origin` 꼴과 사용자 블록)에도 그린다 — 블록은 같은 끝점에서 반대 방향, 선은 닫고 채운 화살촉의 반전 그림과 같다(블록 13종 × 치수 셋 × 깃발 셋
  117경우가 반전 없음과 같던 것 → 0). 반전 명령·바로 가기 메뉴·그립 메뉴도 받고, 못 할 때 알림은 「…화살촉만 반전할 수 있습니다(눈금·작은 점 꼴은 빼고).」
- [ ] 치수 화살표 반전의 남은 일: 각도·반지름·지름·세로좌표·호 길이·꺾기 반지름 치수와 치수선을 자르지 않는 눈금·작은 점 화살촉(DIMTSZ·`_ArchTick`·`_Oblique`·
  `_Integral`·`_DotSmall`·`_Small`)의 반전 그림(AutoCAD 반전 블록 실물이 없어 반전 없이 그리고, 반전 명령은 알리고 그대로 둔다 — 호·지시선 꼴이라 선형 규칙을 옮길 근거가 없고,
  눈금·작은 점은 밑동·자르던 자리가 없다. 반지름 치수는 깃발 74·75 가운데 어느 것이 그 화살촉인지도 모른다 — 534차). 그립 메뉴는 둘째 화살표만(이 앱에는 첫 치수선 끝 그립이 없다).
  R2004 이하로 저장하면 깃발을 담을 자리가 없다
- [x] 선형 치수의 맞춤 판단(화살촉 안쪽·바깥, 132차): 실제 도면 840개의 AutoCAD 치수 블록과 견주어 가른 규칙 — 화살촉만 안에 둘 때도 화살촉 두 개 + 2·DIMGAP
  (DIMGAP 도움말의 치수선 조각 최소 길이, 경계 (보조선 사이 − 2·DIMASZ)/DIMGAP 1.998 바깥·2.18 안), 제자리 문자가 치수선 위·아래(DIMTAD≠0)면 문자와 화살촉이 저마다 들어가면 둘 다 안,
  옮긴 문자(사용자 위치 + DIMTMOVE 1, DIMTMOVE 2 + DIMATFIT 3이 아닌 것)는 문자 폭을 세지 않고 DIMATFIT 0·1에서 문자 중간점이 보조선 밖이면 화살촉도 밖.
  화살촉 둘이 보이는 선형 치수 6,246개의 배치 차이 916 → 129개(같던 것이 달라진 치수 0), 블록 비교가 같은 치수 1,003 → 1,096개.
  131차에 잰 반전 치수 도면 3개의 반전 없는 선형 치수 100개 가운데 다른 것 12 → 1개
- [x] 문자 없는 선형 치수의 화살촉 맞춤(143차): 숨긴 문자(' ') 치수는 둘 다 들어감을 문자 자리 0 + 화살촉 둘로 세어 위 규칙의 2·DIMGAP이 빠졌다. 실제 도면의
  문자 없는 선형 치수 132개에서 AutoCAD는 (보조선 사이 − 2·DIMASZ)/DIMGAP이 1.981 이하면 모두 바깥(22개), 2.143 이상이면 모두 안쪽(59개)으로 문자 있는 치수의 경계와 같다 —
  배치 차이 129 → 119개, 블록 비교가 같은 치수 1,379 → 1,389개(바뀐 10개 모두 같아짐, 같던 것이 달라진 치수 0). 눈금 화살촉의 문자 없는 치수는 실물이 없어 같은 셈을 따른다
- [x] 건축 단위 치수의 분수 앞 정수 인치 0(144차): 0 피트를 생략해 피트를 보이지 않으면 1인치 미만 분수를 분수만 쓴다(`0 3/4"` → `3/4"`), 피트를 보이면 `4'-0 3/4"`처럼 남긴다.
  실제 도면의 건축 단위 치수 5,279개에서 AutoCAD가 피트 없이 "0 분수"를 쓴 블록은 0개, 피트 뒤 "-0 분수"는 33개(Autodesk 치수 스타일 관리자 1차 단위 탭의 0 피트 예
  `0'-6 1/2"` → `6 1/2"`). 블록 비교가 같은 치수 1,389 → 1,440개(바뀐 324개 모두 문자 다름이 풀림, 같던 것이 달라진 치수 0)
- [ ] 치수 문자의 남은 차이(144차에 잼 — 블록 비교에서 문자 내용이 다른 치수 79개): 공개 표본 두 무리의 R13·R14 파일 5개에서 소수점 쉼표 37개(R14에는 DIMDSEP 칸이 없고
  파일 어디에도 쉼표 근거가 없다 — 145차: 단위도 옛 DIMUNIT 8 "Windows 바탕화면"이 아닌 소수), 호 길이 기호 14개(아래 항목), 저장 블록이 스타일과 맞지 않는 것 15개(같은 치수가 든 도면 8개의 소수 스타일 ↔ AutoCAD 블록 건축 꼴,
  측정값이 다른 분수 5개, DIMZIN 0인데 `1'-0"` 2개). 한 도면에서만 본 것: 주 단위가 건축이고 DIMDSEP이 쉼표일 때 AutoCAD 대체 단위 소수점은 마침표(4개),
  DIMALT가 꺼져 있으면 DIMPOST의 `\X`를 쓰지 않음(8개 — 같은 도면 DXF·DWG), 각도 치수 문자에 DIMPOST 접미(`60°'` — 사용자 문자 `<>` 하나). 표본이 한 도면이라 규칙을 세우지 않았다.
  (751차 덧말: 각도 치수의 DIMPOST는 `<>`가 든 글이면 붙임 — DIMPOST 도움말과 이 블록이 같음)
  148차: 쉼표 DIMDSEP 치수는 소수 주 단위에서 AutoCAD 블록도 쉼표로 이미 같고, 공학·과학 주 단위 + 쉼표 실물은 없어 대체 단위 마침표 갈래도 그대로
- [ ] 선형 치수 맞춤의 남은 배치 차이(132차에 잼, 129개 — 143차에 문자 없는 10개를 고쳐 119개): 이 앱의 문자 폭 짐작을 ±30% 바꾸면 맞는 57개(글꼴 없이 가를 수 없음), 그 밖 62개 —
  사용자 위치 DIMTMOVE 0·DIMATFIT 1에서 AutoCAD가 안쪽인 45개(치수선 위 문자 규칙을 넣으면 15개가 더 맞지만 같던 12개가 달라진다. 사용자 위치 DIMTMOVE 0·DIMTAD≠0
  치수 645개 가운데 227개는 AutoCAD가 문자를 치수선 위가 아니라 치수선에 놓았다 — 언제 그러는지 모른다), DIMTMOVE 2 + DIMATFIT 3(지금 셈인 문자 폭과 폭 0이 맞는 치수가 섞임).
  다른 종류는 실물이 적어 맞춤 규칙을 세우지 않았다 — 화살촉(SOLID) 위치·개수가 AutoCAD 블록과 다른 치수(133차에 잼): 두 선 각도 5/111, 세 점 각도 2/20, 반지름 2/40,
  지름 3/21, 호 길이 6/14
- [x] DIMTMOVE 1(지시선) 치수의 문자 자리와 지시선(133차): 치수선 가운데에서 시작하는 선만 지시선으로 세면 문자가 있는 사용자 위치 DIMTMOVE 1 선형 치수 3,494개
  (기울인 보조선 빼고) 가운데 AutoCAD 지시선은 35개(132차의 94개에는 기울인 보조선·꺾은 치수선이 섞였다). 문자가 치수선과 나란하면 문자 중간점이 문자 밑 자리이고
  (문자 가운데 = 중간점 + DIMTAD 쪽 DIMGAP + 높이/2), 중간점이 치수선에서 DIMGAP + 1.1 × 문자 높이 밖일 때만 치수선 가운데에서 (중간점 − DIMGAP)까지 지시선과
  문자 폭 + 2·DIMGAP 밑줄을 긋고 문자를 치수선 가운데의 반대쪽으로 뻗는다(지시선 없는 2,787개·지시선 31개 모두 맞음, 한 줄 문자의 경계 1.595~1.695 DIMASZ).
  블록 비교가 같은 치수 1,096 → 1,379개, 같던 것이 달라진 치수 0
- [ ] DIMTMOVE 1의 남은 일(133차에 잼): 문자가 치수선과 나란하지 않은 85개(문자 회전·DIMTOH 수평 — 회전 문자는 문자를 중간점 옆으로 비켜 놓는 등 꼴을 아직 못 가름),
  DIMTAD 1인데 지시선 없이 문자 가운데를 중간점에 둔 블록 254개(도면 87개, 79개는 같은 도면에 위 꼴과 섞여 가를 값이 없다), 경계의 1.1(자료가 정하는 범위 1.044~1.154 —
  표준 한 줄 문자 몇 개로만 정해짐), 지시선 31개의 문자 폭과 지시선 없는 문자의 높이(글꼴 몫 — 한 줄 문자 가운데의 치수선 거리 1.174 대 이 앱 1.099 DIMASZ 단위 등),
  반지름·두 선 각도 치수의 사용자 위치 DIMTMOVE 1 문자(블록 비교가 반지름 12개 모두, 두 선 각도 21개 가운데 13개 다름 — 실물이 적어 견주지 않음 — 148·149차에 갈래 일부를 고침)
- [ ] 치수 끊기(DIMBREAK)의 AutoCAD 기록(134차에 잼): 실제 도면에서 확장 사전에 ACAD_BREAKDATA가 있는 치수 204개(회전 189·정렬 11·두 선 각도 4, BREAKDATA 객체 417개·도면 117개)
  가운데 블록 비교가 같은 것은 7개(선 개수 다름 175). 이 앱은 자기 기록(OPENCAD_DIMBREAK)만 읽어 이 치수를 다시 만들면 끊긴 틈이 사라진다. AutoCAD 기록은 DWG 비트로만 있고
  (표본 DXF에는 없음 — 핸들은 치수와 끊는 객체들) 그리기 규칙(끊기 크기 — DIMSCALE 24·16인 두 도면의 두 선 각도 치수 틈이 모두 0.893)도 맞춰야 한다.
  135차: 실제 DXF 96개 어디에도 BREAKDATA가 없어 DXF 짝으로 비트를 대조할 수 없었다(새 표본 없이는 그대로)
- [ ] 호 길이 치수의 호 기호(134차에 잼): AutoCAD는 기호를 문자에 넣지 않고 반지름 0.373 × DIMTXT인 반원 ARC로 그린다(이 앱은 문자 앞 ∩).
  실물이 한 표본 도면의 같은 치수(판 14개)뿐이라 자리 규칙을 세우지 않았다
- [x] 각도 치수의 옮긴 문자가 치수 호를 끊기(148차): 사용자 위치 DIMTMOVE 1 문자가 치수 호 위에 놓이면 AutoCAD는 보조선 사이 호를 문자 상자(문자 폭 + 2·DIMGAP)에서
  끊는다 — 실제 도면의 그런 두 선·세 점 각도 치수 7개(도면 7개) 모두. 이제 옮긴 문자가 그 자리 접선과 나란하면 끊는다(바깥 꼬리 호는 그대로 — 여러 줄 문자가 꼬리에 걸친
  실물 1개에서 AutoCAD도 그대로). 기준 판 자료 위 흉내로 바뀐 7개 모두 호 개수가 AutoCAD와 같아지고 같던 것이 달라진 치수 0(새 판은 표본이 없어 실제 도면으로 다시 돌리지 못함)
- [ ] 각도 치수 옮긴 문자의 남은 일(148차에 잼 — 사용자 위치 DIMTMOVE 1 두 선·세 점 각도 치수 22개): MTEXT 자리(삽입점·방향)가 AutoCAD와 다른 것 8개(도면 7),
  DIMTMOVE 1 지시선(호 가운데 → 꺾는 점 → 문자, 실물 1개), 화살촉이 바깥이고 DIMTOFL 0인데 문자를 멀리 옮긴 치수에서 AutoCAD가 보조선 사이 호를 긋는 것(실물 1개),
  세 점 각도 치수의 짧은 보조선(실물 1개). 바뀐 7개의 틈 끝 차이는 문자 폭 짐작(긴 문자 0.519 DIMASZ)과 블록 문자 높이(DIMTXT와 다른 것 1개). DIMTMOVE 2·회전한 문자·호 길이 치수는
  호에 걸친 실물이 없다. 반지름 치수의 사용자 위치 DIMTMOVE 1 문자 12개(도면 6)는 149차에 갈라 MTEXT 자리를 고쳤다(아래)
- [x] 반지름 치수의 옮긴 문자가 지시선 위일 때의 자리(149차): 사용자 위치 DIMTMOVE 1 문자의 중간점이 지시선 위면 AutoCAD는 133차 선형 치수처럼 중간점을 문자 밑 자리로 보고
  문자를 DIMTAD 쪽으로 DIMGAP + 높이/2 비켜 놓는다 — 실제 도면의 그런 반지름 치수 12개(도면 6개, 모두 DIMTAD 1·문자 정렬, 원 안 11·밖 1)에서 선 방향 자리 12/12가 중간점,
  선에서 1.095~1.357 DIMASZ(이 앱 셈 1.090~1.448). 이 앱은 문자 가운데를 중간점에 두어 지시선이 문자 한가운데를 지났다. 148차 기준 판 자료 위 흉내로 MTEXT 거리
  1.095~1.357 → 0.000~0.091 DIMASZ, 같던 것이 달라진 치수 0(새 판은 표본이 없어 실제 도면으로 다시 돌리지 못함). 지시선은 둘 다 문자 먼 끝 + DIMGAP까지라 그대로
- [ ] 반지름·지름 옮긴 문자의 남은 일(149차에 잼): 위 12개의 지시선 끝 차이 0.033~0.811 DIMASZ는 문자 폭 짐작(AutoCAD 폭 ÷ 이 앱 폭 0.98~1.41)이고 남은 문자 자리 차이
  (최대 0.091)는 문자 높이(글꼴 몫)라 블록 비교는 여전히 다르다. 지름 치수의 사용자 위치 DIMTMOVE 1(실물 0개)·DIMTMOVE 2(1개), 지시선에서 떨어진 중간점, 수평 문자는
  실물이 없어 전처럼 중간점을 문자 가운데로 둔다. 사용자 위치 DIMTMOVE 0 반지름 3개(한 표본 무리의 판들 — AutoCAD는 꺾은 선)와 사용자 위치가 아닌 DIMTMOVE 1 반지름 5개
  (도면 4 — 이 앱이 셈한 문자 자리가 0.095~0.707 DIMASZ 다름)는 그대로
- [x] PLINE 호 Ctrl 방향 전환
- [x] 3DPOLY·3DFACE의 Z 입력(x,y,z·@ 상대·원통·구 좌표, 동적 입력, 점 필터, 객체 점에 붙인 스냅의 Z — OSNAPZ 0)
- [x] SPLINE 매듭 방식 보존(맞춤 방식은 DXF 70에 1024 + 매듭 비트, AutoCAD와 같은 보간)
- [ ] SPLINE 공차 근사, ARRAYPOLAR 회전축
- [x] LINE에 준 Z로 3D 선(@ 상대 좌표는 앞 점의 Z, Z축 방향 선, 닫기·명령 취소), CIRCLE 중심점에 준 Z로 원의 고도(도움말 ELEV — X·Y만 준 점이 고도)(2026-10-29)
- [x] LINE·CIRCLE 중심의 객체 스냅 Z(OSNAPZ 0 — 정의점·근처점·수직·접점은 객체 위 높이, 교차점은 3D에서도 만날 때만, 지연된 접점은 곡선 위),
  OSNAPZ 세션 변수(1이면 LINE·CIRCLE·3DPOLY·3DFACE의 스냅 점이 고도)와 OPTIONS 제도 탭의 "Z 값을 현재 고도로 대체"(도움말 OSNAPZ, "About Using Object Snaps in 3D")(2026-10-29)
- [ ] 다른 2D 명령(PLINE·ARC·ELLIPSE·RECTANG 등)에 준 Z와 스냅 점의 Z: PLINE·ARC 도움말과 ELEV 도움말에 2D 객체의 고도를 어느 점의 Z로 정하는지 없다.
  CIRCLE 3P·2P·Ttr·TTT의 Z. 평면도에서만 겹친 교차점(도움말은 3D에서 만나지 않는 두 객체의 보이는 교차점을 가상 교차점이라 한다 — 교차점 스냅이 그런 점에 잡히는지는 없어 그대로),
  가상 교차점·연장선·평행 스냅의 Z, 블록 참조 안 객체 위 근처점·교차점의 Z. UCS 원점의 Z, UCS를 WCS로 바꿀 때 고도를 0으로(도움말 ELEV)
- [x] DIST·MEASUREGEOM 거리의 3D(좌표의 Z·스냅 점의 Z·Z를 생략하면 고도, 3D 거리·Z 증분·XY 평면으로부터의 각도, 도면 공간은 2D — 도움말 DIST),
  ID의 UCS 좌표와 Z(도움말 ID), 상태 막대 좌표의 Z(스냅 점의 Z, 없으면 고도 — 도움말 상태 막대·COORDS)(2026-10-29)
- [x] LIST의 위치를 현재 UCS의 X·Y·Z로(OCS 점은 돌출 방향 반영), BYLAYER가 아닌 색상·선종류·선가중치·투명도, 0이 아닌 두께, Z축과 다른 돌출 방향(도움말 LIST)(2026-10-29)
- [x] DIST·MEASUREGEOM 거리의 다중 점(<다중 점>·M, 누적 거리와 툴팁, 호·길이·명령 취소·닫기 — 도움말 DIST·MEASUREGEOM)과 투명 사용('DIST — 도움말 DIST),
  상태 막대 좌표 COORDS 0(점을 지정할 때만)·2(상대 극좌표, Z는 절대)와 좌표 표시 누르기·Ctrl+I(도움말 COORDS, "상태 막대의 좌표 표시 바꾸기")(2026-10-29)
- [ ] LIST의 델타 X·Y와 각도, 특성 팔레트·DBLIST·휴대폰 정보 카드의 좌표를 UCS로: LIST·특성 팔레트·PROPERTIES·DBLIST 도움말에 증분·각도나 팔레트 좌표의 기준이 없어 그대로(저장된 좌표).
  특성 팔레트에서 고친 좌표도 그대로 WCS로 쓴다
  (752차 덧말: BricsCAD V9의 LIST 쪽을 읽음 — 예에 각도만 「Angle in UCS XY plane」. 델타의 말은 없어 그대로)
- [ ] COORDS 3(지리 좌표 — 지리 위치가 있는 도면만), 상태 막대 사용자화 메뉴로 좌표 표시 켜고 끄기(도움말: 사용자화 단추의 "좌표"), COORDS 2의 기준점이 없는 첫 점과
  Ctrl+I로 돌리는 차례(도움말에 없어 첫 점은 절대 좌표, 차례는 0 → 1 → 2), 다중 점의 호 구간 높이(도움말에 없어 앞 점 높이의 평면 호)
- [x] 도면 공간 DIST의 투영 거리: 뷰포트에 보이는 모형 객체에 스냅하고(도움말 "To Set Dimension Scale for Creating Dimensions in a Layout"),
  두 점이 모두 같은 뷰포트 하나의 모형 스냅이면 화면과 나란한 평면에 투영한 모형 공간 거리(도움말 DIST). 다중 점은 모든 점이 그럴 때, 'DIST도 같다(2026-10-29)
- [ ] 도면 공간 DIST의 남은 조건: 한 점만 모형 스냅, 두 점의 뷰포트가 다름, 뷰포트가 겹친 자리, 다중 점에 길이·반지름을 친 구간이 낌(도움말에 없어 도면 공간 2D),
  투영할 때 증분·각도의 기준(도움말에 거리만 있어 화면 방향으로 정함). XY 평면으로부터의 각도가 아래로 기울 때
  음수 대신 270~360으로 보이는지는 도움말에 없다
- [x] 도면 공간 MEASUREGEOM 거리의 투영(774차: DIST와 같게 함 — 도움말의 근거는 그대로 약하지만 같은 두 점의 답이 두 명령에서 축척만큼 달랐다): 도움말 MEASUREGEOM에는 도면 공간의 투영 이야기가 없고 "AREA·DIST·MASSPROP과 같은 계산을 많이 한다"는 한 문장뿐이라
  773차까지는 도면 공간 객체에만 스냅하고 도면 공간 거리(23차에 DIST와 같은 투영을 붙였다가 리뷰 뒤 되돌림 — 더 분명한 근거가 나오면)
- [x] MEASUREGEOM 반지름·각도·면적과 휴대폰 보기 모드의 반지름·각도·면적 단추로 뷰포트 안 모형 객체 재기(774차, 모형의 값. 도움말에 도면 공간의 모형 객체 이야기가 없어 치수 명령의 고르기를 따름)
- [x] 뷰포트 안 모형 공간(MSPACE)의 ZOOM: 윈도우·범위·전체·객체·VIEW 복원이 창을 뷰포트 가운데·크기에 맞추고(이전에는 화면 가운데라 뷰포트 밖으로 밀렸다),
  nX는 뷰포트 가운데를 두고, nXP는 뷰포트 축척, 중심(C) 새로, 이전(P)은 뷰포트마다 10개, PAN 두 점은 축척 그대로. 화면표시가 잠긴 뷰포트는 배치 전체를 확대하고 nXP는 거절
  (도움말 ZOOM, "About Scaling Views in Layout Viewports", "To Lock the Scale of a Layout Viewport")(2026-10-30)
- [x] ZOOM 접미사 없는 숫자: 도면 한계에 대한 배율(도움말 ZOOM 축척 — 2면 한계로 줌했을 때 크기의 두 배), 뷰 가운데 그대로.
  모형 공간·뷰포트 안은 모형 한계, 도면 공간은 그 배치의 한계, 잠긴 뷰포트는 배치 전체를 그 배율로(2026-10-30)
- [x] ZOOM 전체(A): 객체 범위와 도면 한계(LIMITS)를 함께 담게(도움말 ZOOM 전체 — 보이는 객체와 격자 한계 같은 시각 보조, 범위와 한계 가운데 큰 쪽).
  모형 공간·뷰포트 안은 모형 한계, 도면 공간은 그 배치의 한계, 잠긴 뷰포트는 범위 줌과 같다(2026-10-30)
- [x] 다른 명령 안의 투명 ZOOM('ZOOM·점 프롬프트에 친 ZOOM)에서 전체(A)는 알리고 하지 않는다(도움말 ZOOM 전체 — 늘 재생성하므로 투명하게 쓸 수 없다).
  다른 옵션은 그대로 투명하게, 투명 명령이 끝나면 커서 옆 안내도 바깥 명령의 것으로(2026-10-30)
- [ ] ZOOM의 남은 옵션: 동적(D — 지금 도움말은 "뷰 상자로 이동·확대, 눌러 크기를 바꾸고 다시 눌러 정하고, 끌어 옮기고 Enter"까지만 말하고 상자를 고르는 동안
  무엇을 보이는지·크기를 어떻게 바꾸는지는 없어 상자 꼴을 그대로 재현할 근거가 모자라다), 뷰포트 밖에서 nXP의 뜻(도움말에 없어 nX처럼),
  ZOOM·PAN·VIEW 중이나 VPOINT·DVIEW 중의 투명 ZOOM을 막는 것(Mac판 도움말 ZOOM의 한 문장뿐 — 지금은 된다)
- [x] 도면 공간 선형·정렬 치수의 뷰포트 안 모형 스냅: 두 원점이 같은 뷰포트 하나의 모형 스냅이면 DIMLFAC 재지정(−|지금 DIMLFAC| ÷ 뷰포트 축척)으로 모형 공간 값
  (도움말 "To Set Dimension Scale for Creating Dimensions in a Layout", "About Setting the Scale for Dimensions", DIMLFAC)(2026-10-30)
- [x] 도면 공간의 다른 치수: 반지름·지름·호 길이·각도 치수와 선형·정렬 `<객체 선택>`이 단일 뷰포트에 보이는 모형 객체를 고르고, 각도 정점·끝점·세로좌표 피쳐·호 길이 부분 점이
  뷰포트 안 모형 객체에 스냅한다. 길이 값은 뷰포트 축척 재지정, 각도는 그대로(도움말 "To Set Dimension Scale…"의 객체를 바로 고르기, DIMLFAC — 좌표·반지름·지름 포함,
  각도에는 효과 없음). 모형 공간 치수의 음수 DIMLFAC는 1(도움말 DIMLFAC, .NET 안내서)(2026-10-30)
- [x] 도면 공간의 DIM(스마트 치수)·꺾기 반지름: 마우스 아래 객체·객체 고르기가 단일 뷰포트에 보이는 모형 객체, DIM의 두 점·세로좌표·각도(A) 점은 뷰포트 안 모형 스냅,
  길이 값은 뷰포트 축척 재지정, 각도는 그대로. 연속·기준선(DIMCONTINUE·DIMBASELINE·DIM의 C·B)의 두 번째 원점도 모형 스냅(값은 그대로)(2026-10-30)
- [ ] 도면 공간 치수의 남은 일: 공간을 넘는 연관(DIMASSOC 객체의 공간 넘김 플래그와 모형 객체·뷰포트 경로를 DXF·DWG에 어떻게 적는지 근거가 모자라 지금은 비연관 —
  모형 객체를 고치거나 뷰포트 축척을 바꾸면 따라가지 않는다), 연속·기준선이 앞 치수(모형 스냅 치수)의 뷰포트 축척 재지정을 잇는지와 앞 치수와 다른 뷰포트일 때
  (도움말 DIMCONTINUE·DIMCONTINUEMODE는 치수 스타일·도면층만 잇는다고 한다 — 지금은 도면 공간 값), QDIM의 뷰포트 안 모형 객체(도움말에 없고 선택 세트를 쓴다). (770차 덧말: 파일에 이어져 있던 치수는 모형 객체와 뷰포트를 따라가게 고침. 새로 잇는 것만 남음) (771차 덧말: 새로 잇는 것과 연속·기준선의 값도 풀림. QDIM만 남음)
- [x] 도면 공간 세로좌표의 데이텀: DIMORDINATE·DIM 세로좌표·연속·기준선·QDIM 세로좌표가 지금 공간의 UCS 원점(도면 공간은 $PUCSORG — 전에는 어느 공간에서나
  모형 UCS 원점 $UCSORG)에서 잰다. 도면 공간 UCS 원점을 모형 데이텀의 종이 자리에 두면 뷰포트 안 모형 객체의 세로좌표가 모형 값(도움말 "About the Types of Dimensions",
  "About Creating Ordinate Dimensions", UCS, UCSORG)(2026-10-30)
- [x] 회전한 UCS에서 새로 만드는 세로좌표 치수(DIMORDINATE·DIM 세로좌표·연속·기준선)의 X·Y 값, X·Y 데이텀 자동 고르기, 지시선 축을 그 UCS 방향으로,
  DXF·DWG 치수 수평 방향(51)에 −UCS 각도(도움말 "About Creating Ordinate Dimensions", DIMORDINATE, DXF 참조 공통 치수 그룹 코드 51 — 표본 도면의 치수 10,331개에는
  51이 있는 것이 없어 ezdxf 다시 그리기와 맞췄다). 돌지 않은 UCS·이미 있는 치수는 그대로, STRETCH·DIM 정렬(G)도 51 축(2026-10-30)
- [x] 회전한 UCS에서 새로 만드는 선형 치수(DIMLINEAR 자동·H·V·R, DIM의 선형, DIMHORIZONTAL·DIMVERTICAL)의 수평·수직을 그 UCS 축으로:
  치수선 각도(50)에 UCS 각도(수직은 +90°, 회전 R은 UCS X축에서 잰 각도를 더해), 수평 방향(51)에 −UCS 각도(도움말 "About the Types of Dimensions" 회전한 보기,
  "About the User Coordinate System", DXF 참조 공통 치수 그룹 코드 51·선형 치수 50, ObjectARX 참조 AcDbRotatedDimension — 표본 선형 치수 5,484개에 51이 없어
  ezdxf가 UCS에서 만든 18개와 50·화살촉·보조선·문자 방향을 맞췄다). 선형 연속·기준선은 기준 치수의 50·51을 잇는다. 돌지 않은 UCS·이미 있는 치수는 그대로(2026-10-30)
- [ ] 세로좌표·선형의 남은 일: QDIM(선형·세로좌표 모두 WCS 축 — 도움말 QDIM에 UCS 이야기가 없다), 정렬·각도·반지름·지름 치수의 51(DIMTIH 수평 문자가 아직 WCS —
  DXF 참조의 51 설명은 선형 치수만 말한다), DIMLINEAR 회전(R)·문자 각도(A)의 ANGBASE·ANGDIR, AutoCAD가 회전한 UCS에서 쓴 선형·세로좌표 실물 짝으로
  51·치수 블록 확인, 도면 공간 UCS 원점을 고를 때 뷰포트 안 모형 객체에 스냅하는 것(UCS 명령 — 도움말의 도면 공간 모형 스냅은 치수 이야기뿐)
- [x] 도면 위 측정 결과 글·커서 툴팁이 화면 가장자리에서 잘리거나 명령행·휴대폰 측정 띠·시트에 가리면 비킨다(겹치지 않으면 예전 자리)(2026-10-30)
- [x] 정밀 조준 십자선이 측정 띠·명령행·시트 밑에 숨지 않게: 판에서 조준창 + 표식기 반지름 + 2(기본 18화소) 안이면 가장 가까운 변 바깥으로 비켜,
  조준창 안에서 잡힌 스냅 표식도 판 밖에 보인다(SketchUp 앱 25차 십자선 비키기와 같은 규칙 — 판 밑은 겨눌 수 없는 벽). 떼면 비킨 자리(2026-10-30)
- [x] 표 셀 제자리 편집: 셀 안을 두 번 누르기(빈 셀 안도)·TABLEDIT·TEXTEDIT로 그 셀 문자 자리(표 그림의 셀 MTEXT와 같은 부착점·폭·높이·방향)에 문자 편집기,
  Tab·Shift+Tab 다음·이전 셀, 같은 표의 다른 셀을 누르면 그 셀, 고친 셀은 바로 반영(행 높이 맞춤)하고 한 번의 편집은 명령 취소 한 단계, "모든 셀"은 표 전체 대화상자
  (도움말 "About Adding Text and Blocks to Tables" — 셀을 두 번 눌러 고치고 Tab으로 다음 셀, 셀 안 화살표는 커서, 줄이 늘면 행이 높아진다. TABLEDIT)(2026-10-30)
- [x] 표 셀 고르기: 명령 없이 셀 안을 누르면 그 셀(격자선 가까이는 표 객체), Shift+누르기로 범위(병합 셀까지 넓힘), 화살표·Tab·Shift+Tab으로 옮기기,
  Esc로 풀기, 고른 셀에서 글자를 치면 그 글자로 내용을 바꾸며 제자리 편집기. 실선 테두리 강조, 고르기는 도면·명령 취소 목록을 바꾸지 않는다
  (도움말 "About Modifying Tables", "About Adding Text and Blocks to Tables", "To Change the Appearance of Cell Borders")(2026-10-31)
- [x] TABLE로 표를 놓으면 첫 셀 제자리 편집기(도움말 "About Adding Text and Blocks to Tables" — 표를 만들면 첫 셀이 강조되어 바로 입력한다), 표 넣기와 입력은 명령 취소 한 단계(2026-10-31)
- [x] 휴대폰(폭 480px 이하) 셀 편집기: 셀 글자가 편집기 최소 글자(12px)보다 작게 보이면 그 크기까지 확대해 편집 상자 = 셀 문자 폭, 도구 모음은 도면 영역 위 끝,
  편집 셀·위 행·양옆 셀이 그 아래 보이게 옮기고 끝나면 예전 보기(편집 중 사용자가 보기를 바꿨으면 그대로). 넓은 화면은 그대로(2026-10-31)
- [x] 고른 셀의 바로 가기 메뉴(오른쪽 클릭, 안드로이드 길게 누르기): 위·아래에 행 삽입(화면 위·아래 — 위로 쌓는 표는 번호가 반대), 행 삭제, 왼쪽·오른쪽에 열 삽입,
  열 삭제, 셀 병합(모두·행별·열별), 셀 병합 해제. TABLECELL과 같은 계산, 명령 취소 한 단계, 끝나면 같은 셀(밀린 자리·지운 자리·병합 범위)
  (도움말 "About Modifying Tables" — 셀을 고르고 오른쪽 누르기로 열·행 넣기·지우기와 이웃 셀 합치기, "To Add Rows or Columns to a Table" — 행 ▸ 위에·아래에,
  열 ▸ 왼쪽에·오른쪽에, "Table Cell Ribbon Contextual Tab" — 행·열 삭제, 셀 병합 모두·행별·열별, 병합 해제)(2026-10-31)
- [x] 셀 그립: 고른 범위의 네 변 가운데, 끌면(누르고 놓을 점을 눌러도) 그 변 쪽 열 폭·행 높이만, 맞은편 변은 그대로(왼쪽·삽입점 쪽 변이면 표 삽입점이 옮겨진다).
  행은 문자보다 낮게 줄지 않고, 그립 변은 누른 자리에서 옮긴 만큼 간다(GRIPEDIT ** 신축 **, 명령 취소 한 단계). 그립은 격자선 가까이·표 밖·고른 범위 안 변 가까이에서 잡히고
  이웃 셀 안은 예전처럼 셀 누르기(도움말 "About Modifying Tables" — 셀을 고르면 테두리 가운데에 그립, 끌면 그 셀과 열·행이 커지거나 작아진다,
  "To Resize Rows or Columns in a Table" — 셀을 고르고 그립을 끌어 그 행·열 전체 크기)(2026-10-31)
- [x] 휴대폰 셀 편집기 도구 모음을 한 줄로(굵게·기울임꼴, 명령 취소·복구, 모든 셀, 확인·취소, 도구 더 보기 — 나머지는 더 보기를 누르면 그 아래 줄. 375px 142px → 42px).
  톡으로 연 편집기의 초점이 body로 빠지던 것(375px 헤드리스)을 상자로 되돌린다. 안드로이드 길게 누르기 메뉴는 손가락을 떼도 닫히지 않는다(2026-10-31)
- [x] 입력기(한글 등)의 첫 조합 키(Process·229)를 고른 셀에서 받으면 셀 편집기를 빈 내용으로 열고 초점을 옮겨 조합을 편집기에서 잇는다(헤드리스 Chrome의
  입력기 흉내로 확인 — 운영체제 입력기 실기기 확인은 남은 일)(2026-10-31)
- [x] 끌어서 여러 셀 고르기: 셀 안에서 마우스·펜으로 누른 채 끌면 창·올가미 대신 누른 셀에서 지금 셀까지의 사각 범위(병합 셀을 덮게, 표 밖이면 그쪽 끝 행·열,
  Shift면 지금 기준 셀에서). 격자선·표 밖·표 위 객체·셀 그립에서 시작한 끌기와 손가락 한 개 끌기(화면 이동)는 그대로
  (도움말 "About Modifying Tables" — 여러 셀은 셀 위를 누르고 끌어 고른다)(2026-10-31)
- [x] 셀 메뉴의 정렬 ▸ 아홉 가지(고른 범위의 셀 정렬 재지정, 지금 정렬에 ✓, DXF·DWG 셀 재지정으로 저장). 표를 고른 메뉴의 열 폭 같게·행 높이 같게(표의 폭·높이를 나눠)
  (도움말 "Table Cell Ribbon Contextual Tab"의 정렬, "To Resize Rows or Columns in a Table" — 표를 고르고 오른쪽 누르기 → 열·행 크기 같게, "Table Visor")(2026-10-31)
- [x] 휴대폰 셀 그립: 손가락의 위·아래 그립은 고른 범위 안 가운데 선까지(375px 5열 표의 8px 행에서 4.5px → 6.5px, 이웃 셀·먼 격자선은 그대로)(2026-10-31)
- [x] 셀마다의 배경 채우기: 표 자료·확장 자료(OPENCAD_TABLE 맨 끝 fill 묶음)·표 그림(격자선·문자 아래 SOLID), AutoCAD 표의 셀 재지정 63·283 읽기와
  DXF·DWG 쓰기(셀에서 재지정한 채우지 않음은 DXF 플래그 2와 283 1), AutoCAD 표를 고쳐도 셀 채우기가 남는다. 셀 메뉴의 배경 채우기 ▸(없음·일곱 색·색 선택...),
  MATCHCELL이 채우기도 옮긴다(도움말 "Table Cell Ribbon Contextual Tab"의 Table Cell Background Color, DXF 참조 TABLE 셀 재지정 63·283)(2026-10-31)
- [x] 고른 셀의 특성 팔레트: 표 셀 — 행 높이·열 폭·정렬·배경 채우기, 여러 셀이면 고른 범위 모두에 적용하고 값이 다르면 *여러 개*, 바꿀 때마다 명령 취소 한 단계
  (도움말 "To Change the Properties of Cells in a Table", "About Table Styles"의 셀·내용 묶음)(2026-10-31)
- [x] 셀마다의 문자 높이·문자 색: 표 자료·확장 자료(fill 뒤 theight·tcolor 묶음)·표 그림·행 높이 맞춤·셀 편집기, AutoCAD 표의 셀 재지정 140·64 읽기와
  DXF·DWG 쓰기, AutoCAD 표를 고쳐도 남는다. 고른 셀의 특성 팔레트 "내용" 묶음(문자 높이·문자 색상), MATCHCELL이 문자 높이·색도 옮긴다
  (DXF 참조 TABLE 셀 재지정 140·64, 도움말 "About Table Styles"의 셀·내용 묶음, ActiveX Table의 SetCellTextHeight·SetCellContentColor, MATCHCELL 도움말)(2026-11-01)
- [x] 셀 재지정 지우기: 셀 메뉴 "특성 재지정 제거"(고른 범위), 표를 고른 메뉴 "모든 특성 재지정 제거"(표 전체) — 정렬·배경 채우기·문자 스타일·문자 높이·문자 색,
  확장 자료를 지운 앱 표(모든 셀이 셀 스타일과 같은 재지정)도 정리된다(도움말 "To Change the Properties of Cells in a Table"의 Remove Property Overrides,
  "About Table Styles"(Mac)의 Remove All Property Overrides, ActiveX Table의 RemoveAllOverrides·ClearTableStyleOverrides)(2026-11-01)
- [x] 셀마다의 문자 스타일: 표 자료·확장 자료(tcolor 뒤 tstyle 묶음)·표 그림·행 높이 맞춤·셀 편집기, AutoCAD 표의 셀 재지정 7 읽기와 DXF·DWG 쓰기, MATCHCELL,
  특성 팔레트 내용 묶음의 문자 스타일. 스타일 참조: 소거가 셀 재지정·AutoCAD 표 원본 태그·테이블 스타일의 문자 스타일을 쓰이는 것으로 세고, 이름 바꾸기가 셀·원본 태그·테이블 스타일을
  따라 바꾸며, 다른 도면으로 복사할 때 셀이 가리키는 문자 스타일도 온다(없으면 Standard). 없는 스타일을 가리키는 셀은 셀 스타일로
  (DXF 참조 TABLE 셀 재지정 7, ActiveX Table의 SetCellTextStyle, 도움말 "About Table Styles"의 문자 특성)(2026-11-01)
- [ ] 셀 테두리 재지정(설계만 — 넣지 않았다):
  - 근거: 도움말 "Cell Border Properties Dialog Box"(선가중치·선종류·색, 이중선·간격, 모든·바깥·안쪽·없음과 위·아래·왼쪽·오른쪽·안쪽 가로·안쪽 세로 테두리에 적용,
    셀을 오른쪽 누르기 → Borders... 또는 특성 팔레트의 테두리 선가중치·색 값의 [...], ByBlock이면 표 스타일을 따른다), "Table Cell Ribbon Contextual Tab"의 Cell Borders,
    "About Table Styles"(Mac)의 셀 묶음 테두리. ActiveX Table의 SetCellGridColor·SetCellGridLineWeight·SetCellGridVisibility
  - 저장: DXF 셀 재지정 69·65·66·68(위·오른쪽·아래·왼쪽 테두리 색), 279·275·276·278(선가중치), 289·285·286·288(표시). 재지정 플래그 비트는 이 저장소의 DWG 표 코덱이
    쓰는 공개 DWG 명세 값(색 0x40·0x80·0x100·0x200, 선가중치 0x400·0x800·0x1000·0x2000, 표시 0x4000·0x8000·0x10000·0x20000 — 위·오른쪽·아래·왼쪽)으로,
    DXF 참조에는 비트가 없다. R2010+ DWG는 셀 스타일의 테두리 묶음(가장자리 비트·재지정 비트)이다. 확장 자료는 tstyle 뒤에 셀·변마다 값 묶음
  - 그림: 지금 격자선은 경계마다 행 종류의 테두리 색 하나로 이어 그린다. 셀마다 변을 나눠 이웃 셀이 함께 쓰는 변(DXF 178 가상 가장자리 — 한쪽이 진짜, 다른 쪽이 가리킨다)에서
    어느 셀의 값을 쓰는지 정해야 하는데, 도움말·참조에 그 규칙이 없어 AutoCAD가 쓴 표본(테두리를 바꾼 표)으로 확인해야 한다(지금 남은 표본에는 표가 없다). 선종류·이중선은 그 뒤
  - 화면: 셀 메뉴 "테두리..." 대화상자(적용 범위 단추 열 — 모든·바깥·안쪽·없음·위·아래·왼쪽·오른쪽·안쪽 가로·안쪽 세로, 색·선가중치), 특성 팔레트 셀 묶음의 테두리 색·선가중치
- [x] 셀 잠금: 셀 메뉴 잠금 ▸(잠금 해제·내용 잠금·서식 잠금·내용과 서식 잠금), 표 자료·확장 자료(tstyle 뒤 lock 묶음)·DWG R2010+ 셀 상태(1 내용·4 서식) 읽기와 쓰기.
  내용 잠금은 바로 입력·셀 편집기·전체 셀 대화상자·특성 팔레트 셀 문자·찾기 바꾸기를, 서식 잠금은 정렬·채우기·문자 스타일·높이·색·특성 재지정 제거·MATCHCELL 대상·행의 셀 스타일을
  막고 알린다(도움말 "Table Cell Ribbon Contextual Tab"의 Cell Locking, "To Unlock Data Extraction Table Cells for Editing", "About Linking a Table to External Data",
  ActiveX SetCellState·AcCellState)(2026-11-01)
- [ ] 표 셀의 남은 일: Shift+화살표로 넓히기(도움말에서 찾지 못했다), 마지막 셀에서 Tab이면 새 행(Autodesk 도움말에서 찾지 못했다 — 사용자 게시판 글뿐),
  Delete로 셀 내용 지우기·셀 메뉴의 내용 모두 지우기(리본·바로 가기 메뉴 도움말에 없다), 셀 스타일 재지정(셀마다 다른 셀 스타일 — 도움말 "Table Cell Ribbon Contextual Tab"의
  Table Cell Styles는 있지만 DXF 참조에 셀마다의 셀 스타일 코드가 없고, 표 자료·그림이 행 종류마다의 테두리로 그린다), 셀 데이터 형식(리본의 Data Format — DXF 참조는 값 묶음 코드의
  뜻을 적지 않는다), 특성 팔레트의 특성 재지정 제거·셀 잠금(도움말은 바로 가기 메뉴·리본만 적는다), 잠금을 DXF로 AutoCAD에 넘기기(DXF 참조에 코드가 없다),
  잠긴 셀이 든 행·열 넣기·지우기·병합을 막을지(도움말에 없다), AutoCAD DWG에서 읽은 표의 셀 "채우지 않음" 재지정을 원본 태그로 옮기기,
  표가 든 실제 도면으로 셀 채우기·문자 스타일·높이·색·잠금 확인, 셀 메뉴의 셀 스타일·테두리·블록·필드 삽입(750차 덧말: 수식과 식의 데이터 형식은 넣음),
  고른 셀 범위만 열 폭·행 높이 같게(도움말은 표를 고른 메뉴뿐), Ctrl+Y로 셀 메뉴 동작 되풀이(앱은 Ctrl+Y가 명령 복구),
  손가락으로 끌어 여러 셀 고르기(한 손가락 끌기는 화면 이동), 휴대폰에서 아주 작게 보이는 셀(8px 행)의 위·아래 그립은 넓혀도 6.5px라 확대해서 쓰는 편이 낫다,
  한글 입력기 실기기 확인, 자동 쌓기·철자 검사·배경 마스크, QDIM·DIMJOGGED 머리말 재지정
- [ ] VIEW에 UCS 저장, 사용자 특성 10개 넘게, 배치 플롯 범위·윈도우, 브라우저마다 다른 contenteditable·시간에 민감한 오른쪽 클릭 실기기 확인

## 6단계: AutoCAD와 맞대어 찾은 빈틈 (2026-10-21)

AutoCAD 2D 제도 기능과 하나씩 맞대어 본 결과(틀린 도면·자료 손실을 먼저)를 고칩니다.

- [x] 외부 참조 블록 레코드: R2004+ DWG의 외부 참조·덧씌우기 블록에는 소유 객체 수가 없다(읽으면 외부 참조가 사라지고, 쓰면 AutoCAD와 배치가 달랐다)
- [x] 그리기 순서 표(ACAD_SORTENTS)가 있는 도면의 DRAWORDER·TEXTTOFRONT·HATCHTOBACK·CDORDER와 경계 뒤 해치(표를 같은 편집 단계에서 고친다)
- [x] 저장 전 확인(빠지거나 바뀌는 객체 목록), R2013+ 자료 저장소(AcDsPrototype_1b) 같은 버전 보존, 원본 자료가 없는 사용자 객체를 그 그림으로 쓰기
- [x] DXF OLE2FRAME 원본 자료 보존(옮긴 모서리 반영). DWG(R2000+) OLE2FRAME의 자료·위치 읽기(자료 머리의 네 모서리)와 DXF·다른 판 DWG로 쓰기(73차 — 같은 도면의 AutoCAD DWG·DXF 짝으로 확인)
- [ ] DXF에서 읽은 OLE2FRAME을 DWG로 쓰기: DWG의 flags BS가 DXF 70·71 가운데 어느 것인지 표본(모두 2)으로 가를 수 없다. R2000 이전 DWG OLE2FRAME·OLEFRAME 위치
- [x] 호 길이 치수의 지시선 깃발(134차): DXF 71(지시선 있음)이 0이면 16·17이 있어도 지시선이 없다(AutoCAD는 지시선이 없어도 16·17에 두 보조선 끝을 적는다 —
  같은 도면의 AutoCAD DWG·DXF 짝 여섯 판). 전에는 다시 만들 때 지시선을 더 그리고 저장하면 지시선 있음으로 썼다
- [x] DWG에서 읽은 확장 자료 1003(도면층 — DWG는 핸들, DXF는 이름)을 DXF에 도면층 이름으로 쓰기(134차, 짝 여섯 판). 전에는 핸들 16진을 이름 자리에 썼다
- [x] DWG 도형 선가중치 번호 28(번호 표에 없음)을 ByLayer로 읽기(135차): 같은 도면의 AutoCAD DXF에 370이 없다(짝 두 도면 도형 31개). 전에는 기본값으로 읽었다.
  실제 DWG 742개 중 474개 도면에 332,605개(대부분 옛 해치 블록 *X의 선). 도면층 표의 번호 28은 근거가 없어 그대로
- [x] DWG 공차 주석(creation 1) 지시선의 걸이선(135차, 짝 R2010 한 판 — 글 주석과 같은 15°·DIMASZ 규칙). 블록 주석(creation 2)은 실물이 없다
- [x] 다중 지시선 원시 트루컬러(0xC2)의 ACI를 가장 가까운 색으로(135차 — DWG 리더·AutoCAD R2000 DWG와 같게). 전에는 256이라 검은 트루컬러를 도면층 색으로 그렸다
- [x] R13·R14 DWG 치수의 실제 측정값(136차): R2000 전 DWG에는 칸이 없어(같은 도면의 AutoCAD R13·R14 DXF에도 42가 없다) 0이 아니라 없음(NaN)으로 읽는다.
  측정값이 없으면 특성 창·정보 카드·치수 문자 편집·AutoLISP 42·R2000+ DWG 저장이 정의점으로 잰 값을 쓴다(셈 하나 — 실제 도면의 AutoCAD 저장 값과 견줌:
  두 선 각도는 교점에서 호 자리가 든 부채꼴 89/89, 세 점 각도 10/10, 세로좌표 34/34 등, 같은 도면 R13·R14 ↔ R2000+ 짝의 치수 49/49). 전에는 측정값·표시 문자가 0이었다
- [x] 옛 판 DWG의 AutoCAD 왕복 확장 자료(137차): AutoCAD는 그 판에 칸이 없는 도형 속성을 ACAD 확장 자료의 "RT…" 묶음으로 남긴다(새 판 DWG에는 제 칸에, AutoCAD DXF에는 없다).
  R13·R14의 선가중치 "RTLwPs"(1070 = 0x80 | 선가중치 번호)와 R2000 이하의 트루컬러·색상표 이름 "RTTcAl"(1070 = R2004+ 도형 색 낱말, 1071 = 0xC2RRGGBB, 이름 또는 `$$NoName$$`)을 읽는다.
  같은 도면을 AutoCAD가 여러 판으로 쓴 공개 표본 세 무리에서 새 판 값과 선가중치 1,176/1,176·색 220/220 같음. 전에는 ByLayer 선가중치·ACI 색으로 읽었다
- [x] R2000 DWG로 쓸 때 트루컬러·색상표 색을 RTTcAl로 남기기(138차): 1070 = 0x8000 | 색상표 0x4000 | 투명도가 ByLayer가 아니면 0x2000 | ACI, 1071 = 0xC2RRGGBB,
  1000 = 색상표 이름 또는 `$$NoName$$`. 트루컬러 도형만(PDF 언더레이 무리 빼고), ACAD 자료 끝·여러 줄 문자 묶음 앞, ACAD 자료가 없으면 다른 앱 뒤. 같은 색인 묶음은 그대로,
  색을 바꾼 도형은 새로, 낡은 묶음은 지우고, 제 칸과 같은 RTLwPs는 뺀다. AutoCAD가 같은 도면을 여러 판으로 쓴 표본 7판 → R2000: AutoCAD R2000 판과 묶음 같음 36 → 154/154.
  전에는 ACI만 남아 다시 열면 트루컬러를 잃었다(실제 도면 24개의 트루컬러 도형 104,258개)
- [x] 새 판(R2004+ DWG·DXF)으로 쓸 때 옛 판 왕복 묶음 RTLwPs·RTTcAl 빼기(139차): AutoCAD가 같은 도면을 여러 판으로 쓴 표본 세 무리에서 AutoCAD는 R2004+ DWG와
  DXF(R12~R2018)에 이 묶음을 남기지 않는다(RTLwPs 0/2,582쌍·RTTcAl 0/528쌍 — 묶음만 있던 도형은 ACAD 자료째 없음). 꼴이 맞는 묶음만 빼고 나머지 ACAD 자료는 그대로 —
  표본 옛 판 5개를 R2004+ DWG·DXF로 쓴 RT 객체의 확장 자료가 AutoCAD 판과 같음 4 → 2,491/2,547. 전에는 그대로 옮겨 써서 제 칸 값과 겹쳤고 R12 DXF에서는 RTTcAl이 1040으로 망가졌다
- [x] 옛 판 MTEXT의 여러 줄 문자 저장 묶음(140차): AutoCAD는 R14·R2000 DWG와 R2000 DXF의 모든 MTEXT에 MTEXTBEGIN(73 줄 간격 방식·44 배수·74 0 — 값은 제 칸과 같다)을,
  배경이 있으면 ACAD_MTEXT_BBRT(91 플래그·46 배율·64 0xC2RRGGBB)를 두고, R13 DWG·R12~R14 DXF·R2004+ DWG·DXF에는 쓰지 않는다. 이것으로 R14 이하 DWG의 줄 간격과
  R2000 이하 DWG·DXF의 배경을 읽고(표본 옛 판 MTEXT ↔ AutoCAD R2004+ 판 같은 핸들 줄 간격·배경 같음 676 → 704/704), R2004+ DWG·R2000이 아닌 DXF에는 꼴이 맞는 묶음을 빼고,
  R2000 DWG·DXF에는 모든 MTEXT에 MTEXTBEGIN을, 표본 꼴 배경(배경 색·트루컬러·이름 없음)에 BBRT를 둔다. 표본 원본(R13~R2018)을 쓴 MTEXT가 AutoCAD 같은 판과 확장 자료
  같음 DWG 498 → 1,256/1,258·DXF 734 → 1,650/1,650. 전에는 R14 줄 간격을 1로, 옛 판 배경을 없음으로 읽었고 묶음을 새 판에도 옮겨 쓰고 R13·새 판에서 온 MTEXT의 R2000 출력에는 없었다
- [x] 새 판으로 쓸 때 끊긴 재질 핸들과 옛 판 뷰포트의 보기 정보 묶음 빼기(141차): AutoCAD는 R2004 이하 DWG 도형의 재질 "RTMaterial"(1005)을 R2000·R2004 DWG에만 남기고
  (26쌍) R2007+ DWG(57쌍 — 재질 칸으로)·DXF(133쌍)에는 쓰지 않으며, R12~R14 VIEWPORT의 보기 정보 "MVIEW"를 R2000+ DWG(65쌍)·DXF(78쌍)에 쓰지 않는다(같은 도면을 여러 판으로
  쓴 표본 두 무리). 이 앱은 MATERIAL 객체를 같은 판으로 쓸 때만 옮겨 R2007+ DWG·DXF 출력의 RTMaterial이 가리킬 객체가 없었고, MVIEW는 읽을 때 제 칸으로 옮기면서도
  R2000+ 출력에 옮겨 썼다. 이제 쓰지 않는 객체를 가리키는 RTMaterial(R2007+ DWG·DXF)과 MVIEW(R2000+ DWG·DXF)를 뺀다 — 표본 원본을 쓴 확장 자료가 AutoCAD 같은 판과 같음
  RTMaterial R2007+ DWG 0 → 57/57·DXF 0 → 129/133(남은 4는 R12 DXF의 재질 매퍼 묶음), MVIEW R2000+ DWG 0 → 65/65·DXF 0 → 78/78. R2000·R2004 DWG의 RTMaterial과 R12 DXF의 MVIEW는 그대로
- [x] R12 DXF로 쓰는 뷰포트의 보기 정보 묶음 MVIEW(142차): 읽은 묶음이 있으면 그대로 써서 앱에서 바꾼 보기(중심·높이·플래그·동결 도면층)를 R12 출력에서 잃었고,
  묶음이 없는 뷰포트(R2000+에서 읽거나 앱에서 만든 것)는 플래그 칸을 고정 값(UCS 아이콘 1·격자 0 등)으로 썼다. AutoCAD가 같은 도면을 R12 DXF로 쓴 표본 두 무리에서
  UCS 아이콘(3)·격자(1)는 모델 90 플래그를 따르고 빠른 확대는 모델과 무관하게 늘 1이다. 이제 모델로 만드는 묶음은 플래그 칸을 90 플래그에서(읽기의 거꾸로, 빠른 확대만 1),
  읽은 묶음은 다시 읽은 값이 모델과 다른 칸만 고친다 — R2000+ 원본 → R12 뷰포트 MVIEW가 AutoCAD R12 판과 같음 24 → 36/36, 옛 판 원본 4/6 그대로,
  바꾼 보기가 R12 출력에 남음 0 → 9/9(실제 도면 0 → 12/12), 묶음 있는 실제 도면 9개의 R12 출력 바이트 그대로
- [x] 옛 판 뷰포트를 R2000+ DWG·DXF로 쓸 때의 90 플래그(143차): MVIEW 묶음에서 읽은 R12~R14 뷰포트는 0x8000(DXF 참조서 "늘 켬")이 없고 빠른 확대 128이 켜져 있을 수 있는데
  그대로 썼다. AutoCAD는 같은 도면을 R2000+로 쓸 때 128을 빼고 0x8000을 더한다 — 이제 묶음이 있고 0x8000이 없는 뷰포트만 그렇게 쓴다(모델 값·R12 DXF의 MVIEW·R2000+에서 읽은
  뷰포트는 그대로). 표본 옛 판 원본 7개 → R2000+ 뷰포트 90 플래그가 AutoCAD 판과 같음 LibreDWG 예제 0 → 77/77, ACadSharp는 격자 비트를 빼면 0 → 88/88.
  실제 도면 R2000+ 출력에서 바뀐 것은 옛 판 뷰포트 20개(도면 9개)뿐이다(나머지 529도면의 DWG R2018 출력 바이트 그대로)
- [x] R2000 DWG로 쓸 때 앱에서 색을 바꾼 도형의 낡은 RTTcAl 빼기(151차): 모델에 트루컬러가 없어도 색 번호가 같은 RTTcAl은 두어서, R2000 DWG에서 연 트루컬러 도형을
  그 번호의 ACI로 바꿔 R2000으로 저장하면 다시 열 때(이 앱·AutoCAD 모두) 바꾸기 전 트루컬러가 돌아왔다. R13~R2000 DWG는 읽을 때 꼴·번호가 맞는 RTTcAl을 늘 트루컬러로
  옮기므로(137차) 그런 문서에서 트루컬러가 없는 도형에 남은 묶음은 편집으로 낡은 자료다 — 이제 뺀다(AutoCAD R2000 판의 ACI 색 도형처럼, 138차 짝). 읽을 때 옮기지 않는
  원본(DXF·R2004+ DWG·새 도면)은 그대로 둔다. 편집하지 않은 문서는 바뀌지 않아 앞 차수 대조에서 달라지는 것이 없다
- [x] DXF MTEXT 배경의 색상표 색 이름(152차): 쓰기는 R2004+에서 63·421·431(DXF 참조서 MTEXT 430~439 — 색 이름)로 쓰는데 리더가 431을 읽지 않아 DXF로 저장하고
  다시 열면 이름이 빠지고 그 문서의 DWG 출력이 트루컬러였다 — 이제 읽는다. 그러면 R2000 BBRT(이름 있는 배경은 만들지 않음)가 빠져 DXF 원본 색상표 배경이 R2000에서
  사라지므로, 색상표 배경도 같은 RGB의 표본 꼴 BBRT(65·66 빈칸 — 이름만 빠짐)로 두고 견줄 때 이름은 보지 않는다(DWG 원본은 전에는 R2000에서 배경째 잃었다)
- [x] 명명된 뷰의 종이 공간 플래그(153차): 배치에서 저장한 뷰(DXF 참조서 VIEW 70 비트 1 "paper space view")를 DXF는 70, DWG는 VIEW 본문의 종이 공간 비트로 쓰는데
  DXF 리더가 R2000+ 꼴의 70(하위 클래스 표지 뒤)을, DWG 리더가 비틀림 뒤를 읽지 않아 다시 열면 모형 뷰였다(복원이 모형 공간으로 감) — 이제 읽는다
  (DWG는 VPORT와 같은 머리 뒤의 B — 쓰기와 같은 배치)
- [x] 표 레코드의 외부 참조 의존 플래그(154차): LTYPE·APPID·UCS·VPORT·DIMSTYLE의 70(DXF 참조서 — 하위 클래스 표지·이름 바로 뒤의 표준 플래그 16·32·64)을
  R2000+ DXF에서 읽지 않아(표 레코드 공통 풀기는 하위 클래스 표지 앞의 70만 담는다) XATTACH가 만든 의존 선종류·치수 스타일이 DXF로 저장하고 다시 열면 0이 되고
  그 문서의 DXF·DWG 출력에서 의존 비트가 빠졌다 — 이제 표 고유 하위 클래스의 첫 태그가 70이면 플래그로 읽는다(DIMSTYLE의 R2007+ 둘째 70은 69 다음이라 빠진다)
- [x] MPOLYGON의 70·71(155차): DXF 참조서 HATCH 그룹 코드는 MPOLYGON의 70을 판, 71을 채우기 플래그로 적고 DXF 쓰기도 그렇게 쓰는데, 리더가 HATCH 뜻(70 채우기, 71 연관)으로 읽어
  70 = 1인 MPOLYGON이 모두 채우기가 됐다 — 무늬 MPOLYGON을 DXF로 다시 저장하면 무늬가 빠지고 DWG에는 채우기 해치로 갔다. 이제 71을 채우기로 읽는다(연관은 거짓)
- [x] MESH의 세분 단계 91(156차): DXF 참조서 MESH 그룹 코드는 91을 72 다음의 세분 단계로, 모서리 주름 값(140) 뒤 재지정 묶음에서 다시 하위 객체 표지로 적는다.
  DXF 리더가 91마다 세분 단계를 덮어 써 하위 객체를 재지정한 MESH는 표지 값이 세분 단계가 됐고 저장하면 그 값을 썼다 — 이제 첫 91만 읽는다(DWG 리더처럼 맨 앞 값)
- [x] DWG에서 연 다중 지시선 스타일의 모델 밖 칸(157차): DXF 참조서 MLEADERSTYLE의 296(주석)·143(끊기 간격)·174·178(문자 부착)·46·47·49·140 등을 DXF 리더는 원본 태그로 지니고
  DWG 쓰기는 그 태그에서 읽어 쓰는데, DWG 리더는 읽고 버려 DWG에서 연 스타일이 DXF·다른 판 DWG로 저장하면 기본값이 되고 앱에서도 주석 스타일·끊기 간격을 못 봤다 —
  이제 DWG 리더가 DXF 쓰기와 같은 차례의 원본 태그로 둔다(DWG 쓰기의 끊기 간격 기본값도 DXF 쓰기처럼 $MEASUREMENT를 따름)
- [ ] 157차에 보고 두 것(실물 표본 없이는 근거가 서지 않는 항목):
  MLEADERSTYLE 94(블록 색)·340(지시선 선종류)는 DWG 쓰기가 원본 태그를 보지 않고 늘 ByBlock으로 써 DXF → DWG에서 빠진다(이 앱이 만드는 스타일은 둘 다 ByBlock — ByBlock이 아닌 실물 값이 필요).
  MLEADERSTYLE 3은 참조서가 "Mleader Style Description"인데 두 리더·두 쓰기 모두 스타일 이름으로 다룬다(AutoCAD가 이름을 사전 열쇠에만 두는지 실물 필요).
  폴리페이스 면 기록의 끝 0을 DXF 리더는 모두, DWG 리더는 셋까지만 다듬어 두 형식 모델이 다르다(DWG 출력은 같고 DXF 출력에 73 0이 붙는다 — AutoCAD가 어느 꼴을 쓰는지 근거 없음).
  플롯 설정의 셰이드 플롯(76~78)·표준 축척 계수(147)·용지 이미지 원점(148·149)은 모델에 칸이 없어 두 리더가 읽지 않고 두 쓰기가 상수로 쓴다
  (셰이드 플롯 76~78은 221차가 고침 — 아래 221차 항목. 147·148·149는 「221차에 보고 두 것」)
- [x] 플롯 설정의 음영 플롯 76~78(221차, Autodesk DXF 참조서 PLOTSETTINGS — 배치 LAYOUT도 같은 AcDbPlotSettings: 76 방식 0 화면표시대로·1 와이어프레임·2 숨김·3 렌더,
  77 해상도 수준 0 초안·1 미리 보기·2 보통·3 프레젠테이션·4 최대·5 사용자, 78 사용자 DPI 100~32767 — 해상도 수준 5일 때만): 모델에 칸이 없어 DXF 리더는 읽지 않고
  DWG(R2004+) 리더는 BS 셋을 읽고 버렸으며 두 쓰기가 0·2·300 상수로 써서, 숨김·사용자 DPI로 둔 배치·이름 있는 페이지 설정이 다시 저장하면 화면표시대로·보통이 됐다 —
  이제 플롯 설정에 그 칸을 두고(DXF는 AcDbPlotSettings 표지가 있을 때만 — AcDbLayout 76은 UCS 직교 유형) 두 쓰기가 참조서 범위 안의 정수를 쓴다(`core/finalize.ts` shadePlotOf).
  범위 밖(76의 4·5 — 비주얼 스타일·렌더 사전 설정은 333 핸들과 함께여야 뜻이 섬)·값 없는 문서·R2000 출력은 전과 같은 0·2·300·바이트. 표는 CHANGELOG 221차 절
- [x] DWG에서 연 꺾기 반지름 치수의 꺾기 각도(158차): ObjectARX AcDbRadialDimensionLarge의 실수는 꺾기 각도(jogAngle) 하나이고 DXF에서는 40이다(AutoCAD 꼴 견본 0.785).
  DXF 리더는 40을 모델로 읽고 DXF·DWG 쓰기는 40과 DWG 본문의 중심·현 점 다음 BD로 쓰는데, DWG 리더는 그 BD를 읽고 버려 DWG에서 연 치수를 DXF·다른 판 DWG로 저장하면 0이 됐다 —
  이제 DWG 리더가 그 BD를 모델로 읽는다
- [ ] 158차에 보고 두 것(실물 표본 없이는 근거가 서지 않는 항목):
  이 앱이 만드는 꺾기 반지름 치수(DIMJOGGED·DIM)는 꺾기 각도 칸(DXF 40·DWG BD)에 0을 쓰고, 치수 블록을 다시 만들 때는 치수마다의 꺾기 각도가 아니라 DIMJOGANG을 쓴다
  (만들 때 DIMJOGANG을 넣으면 새 도면의 출력이 바뀌므로 AutoCAD가 0을 어떻게 다루는지 실물로 본 뒤 고친다).
  LEADER 75(걸이선)는 DXF 리더가 읽고 DXF 쓰기가 쓰지만 DWG 쓰기는 걸이선 점을 빼고 74(걸이선 방향)만 쓰고 DWG 리더는 늘 거짓으로 둔다(DWG 본문 끝 BS·B·B가 무엇인지 공개 HTML 근거 없음).
  VIEWPORT 61·74·79·146·170·292·282·141·142·63, HATCH 그라데이션 451·463, MULTILEADER 지시선 선 재지정(170·340·171·40·341·93)은 모델에 칸이 없어 두 리더가 읽지 않고 두 쓰기가 상수로 쓴다
  (VIEWPORT 170은 228차가 고침 — 아래 6단계 228차 항목. 나머지 VIEWPORT 칸은 「228차에 보고 두 것」)
- [x] DWG에서 연 IMAGE의 반응자(159차): DXF 참조서 IMAGE 360 "Hard reference to imagedef_reactor object"·IMAGEDEF_REACTOR 330 "Object ID for associated image object".
  DXF 리더는 360을 읽고 DWG 쓰기는 IMAGE 핸들 흐름에 반응자를 쓰는데 DWG 리더가 비워 두어, DWG에서 연 이미지를 DWG로 저장하면 반응자 참조가 0이 되고
  DXF로 저장하면 원본 반응자를 버리고 새 핸들로 다시 만들었다 — 이제 소유자가 IMAGE인 IMAGEDEF_REACTOR로 잇는다(IMAGE 핸들 흐름의 둘째 핸들은 여전히 읽지 않는다)
- [x] 복사한 이미지의 반응자(159차): 새 핸들을 받는 복사 경로(`freshEntity`·`prepareNew`·블록 정의 유지·배치 복사·연관 배열·동적 블록 표현 블록·다른 도면에서 가져오기)가
  IMAGE의 반응자 핸들을 지우지 않아 복사본도 원본 반응자를 가리켰다(DWG 쓰기는 두 IMAGE가 한 반응자를, DXF 쓰기는 핸들 겹침 경고) — 이제 복사본은 반응자 없이 간다
- [ ] 159차에 보고 두 것(실물 표본 없이는 근거가 서지 않는 항목):
  DWG 쓰기는 반응자 없는 IMAGE(복사본 등)에 반응자를 만들지 않고 0을 쓴다(DXF 쓰기는 새로 만든다 — DWG에서도 만들려면 AutoCAD가 그 DWG를 받아들이는지 실물로 봐야 한다).
  MLINE 71의 4·8(마구리 생략)은 DWG의 열림·닫힘 칸(BS)에 그대로 쓰고 읽는다(그 비트의 DWG 자리에 공개 HTML 근거 없음).
  SHAPE는 DWG가 번호·스타일, DXF가 이름(2)을 지녀 DXF에서 이름만 읽은 쉐이프는 DWG에 번호 0으로 간다(이름 ↔ 번호는 SHX 파일이 있어야 바꾼다).
  도형 재질(347)은 DXF 리더가 버리고 DXF 쓰기가 쓰지 않는다(MATERIAL 객체를 다른 판으로 옮기는 일이 먼저 — 아래 왕복 확장 자료 항목의 RTMaterial)
- [x] 복사한 지시선의 주석(160차): Autodesk "About Leader Associativity"(ActiveX)·"Leader Associativity"(.NET) — 지시선과 주석을 한 번에 함께 복사하면 새 복사본도 연관,
  따로 복사하면 연관이 아니다. 새 핸들을 받는 복사가 지시선의 주석 핸들(340)을 그대로 두어 복사본 지시선이 원본 주석을 가리켰다(함께 복사해도 복사본 주석을 옮기면
  따라가지 않고, 문자 편집이 원본 주석을 열었다) — 이제 편집 명령 확정에서 같은 변환으로 만든 복사본끼리 잇고, 주석 없이 복사한 지시선은 연결을 뗀다
  (157~159차가 보지 않은 GROUP·SORTENTSTABLE·SPATIAL_FILTER·LAYOUT·INSERT·호 길이 치수·AcDbAttribute·PDF 언더레이의 쓰기·읽기 짝은 맞았다)
- [ ] 160차에 보고 두 것(실물 표본·공개 근거 없이는 정하지 못한 항목. 768차 덧말: 해치의 사본은 연관 치수의 도움말과 같은 규칙으로 정해 풀림):
  연관 해치를 복사하면 복사본도 원본 경계 핸들(330)과 연관 표시(71)를 지닌다(원본 경계의 반응자에는 없어 경계를 고쳐도 따라가지 않는다) — 다른 도면으로 옮기는
  정의 복사는 경계를 모두 함께 복사했을 때만 새 핸들로 잇고 아니면 비연관으로 두지만, AutoCAD가 COPY에서 해치 연관을 어떻게 다루는지 공개 도움말을 찾지 못했다.
  지시선만 복사하면 AutoCAD는 걸이선도 없앤다(같은 도움말 — 정점을 어떻게 바꾸는지 근거가 없고 값을 잃는 변경이라 두었다).
  편집 명령 확정을 거치지 않는 복사의 지시선 주석은 161차에 블록 정의로 복사하는 세 경로를 고쳤고, 나머지는 아래 161차 항목으로 옮겼다
- [x] 블록 정의로 복사한 지시선의 주석(161차): 같은 도움말 — 블록으로 붙여넣기(PASTEBLOCK·끌어 놓기)·BLOCK의 유지·연관 배열의 원본 블록(만들기·원본 편집·대체)은
  편집 명령 확정을 거치지 않아 복사본 지시선이 원본 주석(연관 배열을 만들면 지운 객체)을 가리켰다 — 이제 새 핸들을 다 준 뒤 160차 `edit/util/leadercopy.ts`로
  함께 복사한 복사본끼리 잇고, 지시선만이면 연결을 뗀다
- [x] 161차에 보고 두 것(이번에 고르지 않은 복사 경로 — 배치 복사·연관 배열의 고유화 복제 블록·동적 블록 표현 블록·정의 복사와 다른 도면에서 붙여넣기):
  정의 복사와 다른 도면에서 붙여넣기는 162차에 고쳤고, 남은 경로는 아래 162차 항목으로 옮겼다
- [x] 다른 도면에서 붙여 넣거나 가져온 지시선의 주석(162차): 같은 도움말 — 정의 복사(디자인센터의 블록·배치, 파일을 블록으로 넣기, 배치 가져오기)는
  지시선 340을 새 핸들로 이으면서 모든 반응자를 지워 복사본 주석의 반응자가 비었고(가져온 배치의 주석을 옮겨도 지시선이 따라가지 않음),
  다른 도면에서 붙여 넣으면(PASTECLIP·PASTEORIG·PASTEBLOCK) 같은 까닭으로 함께 붙여 넣어도 주석 연결이 떼어졌다 — 이제 정의 복사는 relink 뒤
  복사본 주석의 반응자에 지시선을 넣고, 다른 도면 붙여넣기는 함께 넣는 주석의 반응자를 남겨 붙여넣기 명령이 160차 흐름으로 잇는다
- [ ] 162차에 보고 두 것(실물 표본·공개 근거 없이는 정하지 못한 경로):
  동적 블록 표현 블록은 반응자를 새 핸들로 옮기면서 지시선 340만 정의 블록의 주석으로 둔다. 원본 항목은 같은 표(map)로 340만 옮기면 되지만,
  배열 동작의 사본은 사본끼리 짝을 지을 근거(AutoCAD가 동적 블록 배열 사본의 지시선 연관을 어떻게 두는지)가 없고, 표현 블록 안 지시선은 사용자가 직접 옮기지 않아
  보이는 동작이 없다(저장의 340만 다르다).
  배치 복사(`createLayoutOps`)와 연관 배열의 고유화 복제 블록(공유 배열 블록의 다른 참조용)은 새 핸들을 고리 안에서 바로 주어 "다 받은 뒤" 자리가 없다
  (배치 복사는 여러 단 MTEXT의 새 단 잇기도 없다) — 같은 규칙을 넣으려면 그 자리를 먼저 만든다
- [ ] MPOLYGON의 남은 일(155차에 봄): 63(참조서 "pattern fill color as the ACI")을 참조서 표는 70과 71 사이에 적는데 이 앱 쓰기는 무늬 선 뒤(R2004+, 색이 없으면 256)에 써
  리더(머리만 읽음)가 이 앱이 쓴 63을 되읽지 못한다 — 무늬 뒤 63도 읽으면 쓰기가 채운 256이 채우기 색이 되어 채우기 아닌 MPOLYGON에 면이 생기므로 AutoCAD 실물의 차례가 있어야 고친다.
  장면은 채우기 아닌 MPOLYGON을 테두리(+ 63이 있으면 그 색 면)로 그리고 무늬 선은 그리지 않는다(63이 면 색인지 무늬 색인지 실물 없이 못 가름).
  DWG 리더는 IMAGE·WIPEOUT의 둘째 핸들(IMAGEDEF_REACTOR — 이 앱 DWG 쓰기는 정의 다음에 씀)을 읽지 않는다(DWG 배치의 공개 HTML 근거가 없다 —
  159차부터 반응자 객체의 소유자로 IMAGE의 반응자를 잇는다)
- [ ] 156차에 보고 두 것(실물 표본 없이는 근거가 서지 않는 항목):
  MESH 재지정 묶음(하위 객체 표지·특성 종류 뒤의 값)은 모델에 칸이 없어 리더가 읽지 않고, 모델 값으로 쓸 때는 재지정 없이(DXF 90 0·DWG BL 0) 쓴다
  (같은 판 DWG의 원본 본문만 그대로 남음) — 참조서와 ezdxf 문서 모두 특성 값의 차례를 적지 않아
  AutoCAD 실물이 있어야 옮길 수 있다. XRECORD 자료 안의 100(참조서 "1-369 (except 5 and 105)" — 자료로 쓸 수 있다)은 DXF 리더가 하위 클래스 표지로 보고 버리고
  DWG 리더·DXF 쓰기·DWG 쓰기는 자료로 다룬다 — AutoCAD가 자료에 100을 두는 객체를 앞 차수 결과에서 본 적이 없어 두었다. (DWG 꺾기 반지름 치수의 정의점 둘 다음 BD는 158차에 고침)
- [ ] 표 레코드 70의 남은 일(153·154차에 봄): DXF 참조서 그룹 코드 표에 없어 근거가 모자란 것 — DIMSTYLE 69·70(DIMTFILL·DIMTFILLCLR — 이 앱과 ezdxf 견본은 R2007+에서
  69 다음 70으로 쓰고 리더는 69만 읽는다), MLINESTYLE 채우기·요소의 420 트루컬러(리더는 읽고 쓰기는 62만 — DWG는 CMC로 트루컬러·색상표 이름을 읽고 써서
  DWG → DXF에서 ACI만 남는다). VPORT 참조서가 언 도면층(331·441) 뒤에 적은 둘째 70("Bit flags and perspective mode")은 이 앱 쓰기·견본에 없어 읽지 않는다.
  DWG 표 레코드 공통 머리에는 의존 비트(16)만 있어 DWG에서 연 의존 레코드의 DXF 출력은 16이다(참조서의 해결됨 32를 DWG에서 무엇으로 정하는지 근거가 없다).
  AutoCAD가 같은 도면을 쓴 DXF 실물이 있어야 쓸 수 있다
- [ ] 왕복 확장 자료의 남은 일(137~143차에 잼): RTTcAl의 투명도 플래그 0x2000(값 항목이 없다 — 표본 14객체는 새 판에서 모두 ByBlock이라 값 투명도를 어떻게 남기는지 모름).
  RTMaterial(R2004 이하의 재질 핸들 1005 — 실제 DWG 16개 도면 524객체, 2D 그림에 쓰이지 않음): AutoCAD는 R2007+ DWG에서 재질 칸으로 옮기는데
  (같은 핸들 6객체 중 5 — 남은 POINT 하나는 재질이 없어진다. 가리키는 MATERIAL의 이름을 이 앱이 읽지 않아 못 가름), 이 앱은 MATERIAL 객체를 같은 판으로 쓸 때만 옮겨
  다른 판 출력에는 가리킬 재질이 없다 — 141차부터 R2007+ DWG·DXF에서는 묶음을 빼고, 다른 판 R2000·R2004 DWG에는 AutoCAD처럼 남기지만 핸들이 끊긴다.
  재질을 지키려면 MATERIAL 객체를 다른 판으로 옮기는 일부터 해야 한다. 도면층 표 레코드에는 RT 묶음이 없었다. R2000으로 쓸 때 모델에 트루컬러가 없어도 색 번호가 ACI와 같은 RTTcAl은
  읽을 때 그 묶음을 옮기지 않는 원본(DXF·R2004+ DWG·새 도면 — 예전 판 이 앱이 옮겨 쓴 자료를 살리려고)에서만 둔다(151차) — 그런 원본에서 트루컬러를 그 ACI로 바꾼 도형은
  아직 다시 열면 트루컬러가 돌아온다(옮겨진 자료인지 편집으로 낡은 자료인지 가를 기록이 없다).
  여러 줄 문자 저장 묶음(140차)의 남은 것: R2000으로 쓸 때 도면 창 색(플래그 2)·ACI 배경의 BBRT는 AutoCAD 실물이 없어 만들지 않고(R2000 출력에서 배경을 잃는다 —
  151차: 읽기는 원시 색 방식 바이트로 ACI(0xC3)도 읽지만 AutoCAD가 그런 배경에 쓰는 91 플래그·64 값·65·66 이름을 본 적이 없어 그대로), 색상표 배경은 같은 RGB로 두지만
  이름(65·66에 적는 꼴을 모름)은 빠진다(152차) (716차 덧말: 도면 창 색·ACI 배경은 풀림 — 91은 3·1, 64는 저장된 색·0xC3 꼴),
  MTEXTBEGIN 74가 0이 아닌 묶음·이름 65·66이 있는 BBRT는 뜻을 몰라 새 판에도 남긴다(실제 도면 841개에는 없다). 표본 원본을 쓴 MTEXT 가운데 AutoCAD 판과 확장 자료가
  다른 것은 DXF 원본 → R2000 DWG의 트루컬러 MTEXT 2개뿐이다(DXF R2000에 트루컬러가 없어 RTTcAl을 만들 수 없다).
  뷰포트 MVIEW의 남은 것(142차): R13 원본의 빠른 확대 0은 AutoCAD R12 판이 1이지만 바꾸지 않은 뷰포트의 R12 출력을 그대로 두려고 읽은 값대로 쓴다(표본 2쌍).
  모델로 만드는 묶음의 보기 모드·스냅·스냅 방식·등각 쌍·숨은선 출력(AutoCAD 표본은 모두 0)과 UCS 아이콘 0·2(표본은 1·3뿐)는 읽기의 거꾸로와 DXF 참조서 90 플래그 뜻으로 쓴다
  (실제 도면 R12 출력에서 바뀐 뷰포트 653개 가운데 UCS 아이콘 1 → 3이 581개). 옛 판 뷰포트를 R2000+로 쓸 때 AutoCAD가 ACadSharp 무리에서만 더 켜는 격자 비트
  0x40000·0x80000(원본에 없는 값 — AutoCAD 설정으로 봄)은 따라 하지 않는다(143차).
  R14 꼴 DSTYLE(블록 이름 5·6·7 → AutoCAD 새 판은 341·343·344 핸들, DIMUNIT 270·각도 치수의 271은 빠짐 — 표본 객체 6개)은 그대로 쓴다
- [ ] 머리말 각도 변수의 단위(152차에 봄): R12 DWG 리더는 `$ANGBASE`·`$SNAPANG`을 파일의 라디안에서 도로 바꿔 머리말에 두는데, R13+ DWG 리더(BD 그대로)·DXF 리더(값 그대로)와
  UNITS·ROTATE·극좌표 등 앱은 머리말 `$ANGBASE`를 라디안으로 다루고(`-ARRAY`의 `$SNAPANG`도) DXF 쓰기도 그대로 쓴다 — 같은 도면을 R12 DWG와 다른 판으로 열면 값이 다르다.
  DXF 참조서 HEADER에는 "Angle 0 direction"뿐이라 DXF `$ANGBASE`의 단위가 없고 저장소 안 DXF·앞 차수 결과의 값은 모두 0이어서 어느 쪽을 고칠지 가를 수 없다
  (0이 아닌 ANGBASE·SNAPANG를 AutoCAD가 R12 DWG와 DXF로 쓴 짝 필요). 스냅 회전 각도(VPORT 50)는 모델에 칸이 없어 DIVIDE·MEASURE의 원 시작점(Autodesk MEASURE 도움말 —
  중심에서 지금 스냅 회전 각도 방향)도 늘 0°다
  (749차 덧말: DXF 참조서의 그룹 코드 표가 50~58을 「output in degrees to DXF files」라고 적음(읽음) — 스냅 회전 각도는 이대로 VPORT 50·DWG VPORT를 읽고 쓰며 DIVIDE·MEASURE·`-ARRAY`가 씀.
  `$ANGBASE`는 앱 여러 곳이 라디안으로 다뤄 이번에는 손대지 않음 — 다음 후보)
  (750차 덧말: **풀림** — 같은 표의 문장이 「output in degrees to DXF files and radians through AutoLISP and ObjectARX applications」이라 DXF 읽기·쓰기에서만 도 ↔ 라디안으로 바꾸고 문서·DWG(R13+)는 라디안 그대로.
  R12 DWG는 도로 바꿔 둔 값을 같은 DXF 읽기가 라디안으로 되돌려 다른 판과 같아짐. 0이 아닌 AutoCAD 표본으로 확인한 것은 아님)
- [ ] 같은 도면의 AutoCAD DWG·DXF 짝 49쌍을 이 앱으로 읽어 같은 핸들 객체 51,562개를 견준 남은 차이(134차에 잼, 135차에 갈라 다른 칸이 있는 객체 874 → 837개, 136·137차 821개 —
  대부분 형식 차이: MTEXT 방향 벡터는 DWG에만 355, 맞춤점 스플라인의 조정점은 DXF에만 8, 치수 블록 이름 34, DXF에 없는 확장 자료 등 — 그 가운데 선 124·MTEXT 17·원 9 등은
  옛 판 DWG의 AutoCAD 왕복 자료 "RT…"이고, 137차부터 그 객체들의 선가중치·트루컬러도 칸이 없는 같은 판 DXF와 다르다). 135차에 가른 것(고치지 않음):
  - 다중 지시선 선마다 색(50): DWG(R2010+)는 ByBlock이고 선마다 재지정 플래그가 0이라 쓰이지 않는 값, AutoCAD DXF는 92를 빼거나(13쌍) ByBlock으로 쓴다(1쌍) — 뜻 같음
  - R13·R14 문자 스타일 이름 대소문자(51): DXF 도형에 7이 없으면(DXF 참조서 기본 STANDARD) 이 앱은 'Standard', DWG는 표 이름 'STANDARD' — 기호 표 이름은 대소문자를 가리지 않아 같은 레코드
  - 지시선 갈고리 방향(1): 주석·걸이선이 없는 지시선이라 뜻 없음(AutoCAD DXF는 73~75를 쓰지 않음). 공차 지시선의 글 상자 크기 40·41(1)은 공차 틀 크기를 계산하지 않아 남음
  - 치수 문자 " " ↔ ""(2): DWG ' '(문자 숨김)이 AutoCAD 치수 블록(문자 없음)과 맞다. 그 DXF 파일에는 줄 끝 공백이 하나도 없어 공개 저장소에서 지워진 것으로 본다
- [ ] 스플라인 확장 자료 ACAD_SPLINE_DATA(135차에 잼): R2000~R2010 DWG의 맞춤점 방식 스플라인을 AutoCAD는 조정점 스플라인 + 1070 쌍(100·101·102)으로 낮춰 쓰고,
  같은 도면의 AutoCAD DXF에는 70 = 1160(맞춤점 방식·균일 매듭)으로 되살려 쓴다(짝 네 판, 확장 자료 없음). 102 = 매듭 매개변수(2 균일)로 보이나 100·101은 한 표본(모두 0)뿐이라
  뜻을 못 정해 DWG 리더는 깃발 8과 확장 자료를 그대로 둔다. 136차: 실제 도면 838개(DWG 742·DXF 96)에서 이 확장 자료는 그 한 객체(R14~R2010 다섯 판)뿐이고,
  조정점 4개(한 구간)라 매듭 매개변수 0·1·2가 모두 같은 곡선이어서 곡선으로도 102를 가를 수 없었다. 균일 매듭 맞춤점 스플라인도 이 표본뿐
- [x] 늘이기·그립이 다시 재는 각도 치수 측정값(137차): 편집 커널(edit/geom/stretch.ts)이 두 선·세 점 각도를 136차 셈(dimmeasure.ts)으로 잰다.
  전에는 두 선 각도를 두 방향 사이 각으로 다시 재서 실제 도면의 AutoCAD 값과 DWG 53/89·DXF 8/14만 같았다(이제 89/89·14/14 — 앱 명령은 치수 생성기 값으로 덮어 생성기가 못 다루는 치수만 보였다)
- [x] 측정값이 없는 치수의 R2000+ DXF 42(138차): DWG 쓰기(136차)와 같은 셈으로 정의점에서 잰 값을 쓴다(잴 수 없으면 뺀다). 전에는 42를 뺐다 — AutoCAD는 R2000+ DXF에
  늘 적고, 같은 도면을 AutoCAD가 R13·R14와 R2000~R2018 DXF로 쓴 짝에서 이 앱 출력 42가 AutoCAD 42와 444/444 같다
- [x] 치수 실제 측정값(42)의 DIMLFAC(145차): 136차에 낡은 값으로 본 회전·정렬 치수의 저장 값은 DIMLFAC를 곱한 값이었다 — 실제 도면에서 DIMLFAC가 1이 아닌 치수
  278개(도면 9개, DIMLFAC 19가지, DWG·DXF) 모두 AutoCAD 42 = 정의점으로 잰 값 × DIMLFAC(모형 공간 양수 270개)·× |DIMLFAC|(도면 공간 음수 8개)이고 잰 값 그대로인 것은 0개.
  이제 42를 치수 문자의 DIMLFAC 몫(각도 1, 음수는 도면 공간에서만 — 도움말 DIMLFAC)을 곱한 값으로 다룬다: 치수 생성기·42가 없는 옛 판 치수의 셈·DWG·DXF 저장·편집 커널이
  그 값을 쓰고, 특성·정보 카드·치수 목록·문자 편집·명령행 안내는 다시 곱하지 않는다(전에는 블록 문자 `4'`인 치수를 `3'-6"`로 보였다).
  R2000+ DWG의 정의점 셈 ↔ AutoCAD 42: 회전 5,793 → 6,052/6,065, 정렬 488 → 503/503(다른 프로그램이 쓴 −1 빼고)
- [ ] 치수 측정값의 남은 관찰(136차에 잼, 145차에 다시 잼): R2000+ DWG 회전 치수 13개(매개변수 구속 치수 — 사용자 문자 `이름=식`)와 지름 1개는 AutoCAD 42가 정의점과
  맞지 않고, 블록 정의 안 치수 60개는 다른 프로그램이 쓴 −1이다. 반지름·지름·세로좌표·호 길이 치수의 DIMLFAC 몫은 실물이 없어 도움말과 치수 문자 셈을 따른다.
  이전 판의 이 앱이 저장한 DIMLFAC ≠ 1 치수(42가 곱하기 전 값)는 그 치수를 다시 만들 때까지 곱하기 전 값을 보인다
- [x] 치수 표시 문자를 블록이 그리는 문자로(146차): 특성 "표시 문자"·정보 카드·치수 목록은 도면 단위 표시 꼴로 만들어 DIMZIN 0 생략·도분초·공차·대체 단위가 블록 문자와
  달랐다(블록 `4'`·`11"`·`10°` ↔ 표시 `4'-0"`·`0'-11"`·`10d`). 이제 측정값을 보이는 치수는 블록의 MTEXT(하나일 때 — 이 앱이 화면에 그리는 것)를, 블록 문자가 없으면
  치수 생성기 셈을 보이고 쌓은 분수는 숫자 뒤에 빈칸을 둔다. 실제 도면에서 사용자 문자 없는 치수의 표시 = AutoCAD 블록 MTEXT 1,264 → 3,114/3,128(DIMLFAC 1·≠ 1 합),
  `<>` 사용자 문자 38 → 144/144, 같던 것이 달라진 치수 0. 생성기 셈만 쓰면 블록 정의 안의 낡은 블록 2개(DIMZIN 0인데 `1'-0"`)가 달라져 그려진 문자를 읽는다
- [ ] 치수 표시의 남은 일(146차에 잼): 주 단위와 대체 단위를 MTEXT 둘로 쓴 블록(치수 14개, 한 도면)과 R12 TEXT 블록(19개 가운데 6개 — 옛 글꼴 기호 `%%nnn`·`?` 5개,
  측정값이 다른 분수 1개)은 생성기 셈으로 보여 블록과 다르다. 측정값 숫자 문자(formatted — 치수 목록의 재지정 값 판정과 편집 커널의 블록 숫자 바꾸기가 읽음)는 도면 단위 꼴 그대로다 —
  생성기 셈으로 바꾸면 재지정 판정이 건축·공학 단위 치수 391개에서 바뀐다(숫자 읽기가 `[^\d.-]`를 지워 분수·피트를 못 읽음: `0'-1/4"` → 0, `1/4"` → 14)
  150차: 사용자 문자의 `\X`(DXF 참조서 MTEXT 서식 — 치수선에서 문단 나눔)도 AutoCAD는 제자리 문자면 MTEXT 둘로 쓴다(148차 결과의 회전 치수 4개·도면 2 — 이 앱은 하나,
  사용자 위치 DIMTMOVE 2 1개는 둘 다 하나로 같음). 그 결과에 선형 치수의 MTEXT 자리가 없어 위·아래 자리 규칙을 세우지 못했다(실물 표본 필요)
- [x] 편집 커널의 치수 블록 숫자 바꾸기(147차 — edit/geom/xannot `updateDimNumber`, 앱에서는 치수 생성기가 못 다룬 치수에만 남는 근사 그림): 숫자 정규식이 건축 단위의 피트만 바꿔
  (`2'-2"` → 2배 축척 `4'-2"`, 분수 그대로) 블록이 새 측정값과 달랐다. 이제 블록 문자에서 치수 생성기의 측정 문자(피트·인치·쌓은 분수째)를 찾아 새 측정값의 그 문자로 바꾸고,
  숫자 찾기는 MTEXT 서식 코드 밖에서만, 같은 값 숫자 찾기는 측정값에 DIMLFAC를 다시 곱하지 않는다(145차 뒤 두 번 곱함). 실제 도면 치수의 바뀐 블록 = 새 생성기 문자:
  2배 축척 1,309 → 2,828/2,828, 늘이기 471 → 2,600/2,600, 같던 것이 달라진 치수 0. 서식 코드·DIMLFAC 고침은 이 표본에서 닿지 않아 시험으로만 보인다
- [ ] 편집 커널 숫자 바꾸기의 남은 일(147차에 잼): 블록 문자가 생성기 문자와 다른 치수(2배 축척 395·늘이기 355 — 대부분 건축 단위)는 전과 같은 숫자 찾기로 바뀌어,
  바뀐 블록이 맞는지 가를 기준(AutoCAD가 같은 편집으로 다시 쓴 블록)이 없다
- [x] 블록 내용 다중 지시선의 속성 값(풍선 번호) 그리기와 MLEADER에서 값 묻기
- [x] ELLIPSE 다른 축이 더 길 때 축 바꾸기, POLYGON 반지름 입력 시 아래 변 수평, OFFSET 지우기가 잠긴 도면층 원본을 지우던 문제
- [x] AREA·MEASUREGEOM 면적: 호·타원호(현으로 닫음)·닫힌 스플라인, 면적 추가(A)·빼기(S)
- [x] 플롯 축척을 AutoCAD 의미(용지 단위 = 도면 단위)와 용지 단위(mm·인치)로, 실제 축척 안내. 윈도우·범위 플롯 영역 밖 자르기, 배치 플롯이 대화상자 설정(용지·축척·대상·간격띄우기)을 따름, 도면 공간 먼저/나중, 선가중치 축척, 투명도 플롯
- [x] PDF: 투명도(ExtGState), 도면층(OCG), 검색·복사되는 숨은 문자(Type3·ToUnicode), 같은 스타일 채우기 한 경로, 자르기 경계에 걸친 글자, 한글 제목
- [x] 아주 촘촘한 해치(무늬 선 20만 넘음): 경계와 성긴 무늬로 그리고 확대하면 보이는 영역을 원래 간격으로(세부 장면). 만들기 상한은 AutoCAD HPMAXLINES(100만)
- [x] GDT 글꼴 기호(gdt.shx 없이), 세로 문자 스타일
- [x] 영역·3D 솔리드·바디(REGION·3DSOLID·BODY)의 모서리 선: SAT(판 1.06·4·7)·SAB(DWG 본문, R2013+ 자료 저장소, DXF ACDSDATA)에서 직선·원호·타원호·스플라인 모서리를 뽑아 그린다. DWG에서 읽은 SAT는 R2000~R2010 DXF에 ACIS 객체로 남긴다
- [x] MASSPROP(영역·닫힌 객체의 면적·둘레·도심·관성 모멘트·주 모멘트, .mpr 파일), 영역의 AREA. REGION·UNION·SUBTRACT·INTERSECT는 대신 쓸 명령을 알린다
- [ ] 영역 만들기·불리언(REGION·UNION·SUBTRACT·INTERSECT): ACIS 형상을 새로 써야 해서 AutoCAD로 열어 확인할 수 없는 지금은 하지 않는다
- [x] 치수 블록이 없는 치수: 치수 생성기로 치수 스타일(DIMLUNIT·DIMZIN·DIMPOST·공차·화살촉)대로 다시 만들어 그린다(파일에는 넣지 않는다)
- [x] 여러 줄 문자 문단: 탭 정지 여러 개와 가운데·오른쪽 탭, 줄 간격(배수·정확히), 문단 앞·뒤 간격, 양쪽 정렬, 단 높이가 없는 열의 단 나누기
- [x] 뷰포트별 도면층 재지정(VP 색·VP 선가중치·VP 투명도)을 화면·플롯·PDF에서 그 뷰포트에만
- [ ] VP 선종류 재지정, 최대화한 뷰포트(VPMAX)의 재지정 — 장면을 뷰포트마다 다시 만들어야 한다
- [ ] txt·isocp 등 SHX와 글자 폭이 같은 대체 글꼴, Calibri·Cambria 등과 폭이 같은 TTF(Carlito·Caladea) 동봉 — 재배포할 수 있는 글꼴 파일을 받아 와야 한다(SHXFONTS로 이 컴퓨터의 SHX를 쓰면 원래 폭)
- [ ] DWG R2007(AC1021) 쓰기: R2007 컨테이너는 리드-솔로몬 부호화·별도 문자열 흐름이 필요하고 AutoCAD로 열어 확인할 수 없어 아직 R2004로 쓴다(저장 전 확인이 빠지는 것을 알린다)
- [x] 다른 버전 DWG로 저장할 때 영역·3D 솔리드·바디: R2000에는 SAT(판 7 이하) 자료로 ACIS 객체를 쓰고, 그 밖의 버전은 빼지 않고 모서리 선을 3D 폴리선으로 남긴다(DXF 쓰기와 같게). DXF R2013+ ACDSDATA에는 지운 솔리드의 형상 레코드를 쓰지 않는다
- [ ] ACIS를 SAT↔SAB로 바꿔 R2004+ DWG·R2013+ DXF에 ACIS 객체로 쓰기, R2013+ DWG 자료 저장소(AcDsPrototype_1b)를 새로 만들기(같은 버전 DWG에서 지운 솔리드의 레코드 정리 포함) — 저장소의 색인·스키마·검색 구역을 새로 써야 하는데 AutoCAD로 열어 확인할 수 없다. OLE 내용(WMF·EMF 미리 보기) 그리기는 실물 표본이 없다
- [x] 휴대폰 보기 모드: 측정 띠의 객체 스냅 칩(끝점·중간점·중심·교차점·수직 발·근처점, 따로 기억), 더 보기(점 좌표 ID·문자 찾기·참조 파일 고르기), 빠진 외부 참조·이미지·PDF·SHX 글꼴 안내 카드
- [x] ARC 11가지 방법(이어 그리기, 시작·끝·방향, 시작·중심·각도·길이 등, Ctrl 방향 전환)과 리본 호 메뉴, CIRCLE 접선·접선·접선(리본)과 리본 인자, FILLET·CHAMFER Shift 구석
- [x] PEDIT 다중 결합 퍼지 거리·결합 유형(연장·추가·모두), JOIN 닫기(호 → 원, 타원형 호 → 타원), 문자를 TRIM·EXTEND 모서리로, 폴리선과 선·호 모깎기 결합
- [x] TRIM으로 해치 자르기(고른 칸을 빼고 섬 유지, 연관 끊음), 한 바퀴 원 경계의 경계 객체(볼록도 무한대) 수정
- [ ] TRIM·EXTEND로 다중선·치수 고치기 — AutoCAD의 요소별 끝(요소 매개변수)·정의점 이동 규칙을 AutoCAD로 확인하지 못했다. 지금은 MLEDIT·정의점 그립을 안내한다
- [x] PURGE: 다중 지시선·테이블·다중선 스타일, 빈 그룹, 등록된 응용프로그램, 0 길이 형상·빈 문자 객체(대화상자·-PURGE). MATCHPROP 설정(S) 대화상자
- [ ] PURGE 재료·플롯 스타일·형태·비주얼 스타일·고립된 데이터 — 이 앱이 만들거나 고치지 않는 자료라 알리기만 한다
- [x] DIMANGULAR 사분점(Q), DIMARC 지시선(L), 각도 치수 연속·기준선, 하위 치수 스타일(이름$0·$2·$3·$4·$6·$7: 그리기·만들기·스타일 관리자)
- [x] 용지: ISO B0~B5, JIS B4·B5, ARCH A~E1, 사용자 크기(mm). PUBLISH가 열린 도면들의 배치·모형을 한 PDF로
- [ ] PUBLISH 시트 목록 저장·불러오기(DSD)와 DWF·DWFx 출력 — DWF는 범위 밖, DSD는 열린 도면만 다루는 지금은 필요가 적다
- [ ] 동적 블록 작성(BPARAMETER·BACTION·BVSTATE·BVHIDE·BVSHOW·BTESTBLOCK 등): AutoCAD 평가 그래프(노드·연결·객체 표지·참조 표현)를 새로 써야 하는데 이 앱이 만든 그래프를 AutoCAD가 받아들이는지 확인할 수 없어 안내만 한다. 기존 동적 블록의 값 편집과 BEDIT 형상 편집은 된다
- [x] 보기 링크(VIEWLINK, `#view=`): 지금 화면의 가운데·배율·배치 탭을 주소로 공유하고, 그 주소로 열면 같은 범위를 맞춘다(파일은 담지 않는다 — STEP 앱과 같은 방식)
- [x] SCALETEXT의 주석 문자(118차, Autodesk SCALETEXT 도움말): 새 모형 높이는 주석이 아닌 객체에만, 도면 높이(P)는 주석 객체에만(용지 높이 × 보이는 축척 배율), 객체 일치는 같은 꼴에만 —
  예전에는 모든 문자에 같은 모형 높이를 주어 1:50 주석 문자에 도면 높이 2.5를 주면 125가 아니라 2.5가 됐다(실제 도면 315개에 주석 문자 9,498개, 축척 배율이 1이 아닌 것 3,345개).
  주석 속성 정의(ATTDEF)도 119차부터 자기 표지·축척 레코드로 주석 객체로 다룬다
- [x] 주석 속성(119차, Autodesk 도움말 — 속성 정의는 블록과 따로 주석일 수 있고 주석이 아닌 블록에서는 속성 문자가 용지 높이로 보인다): 블록을 넣거나 속성을 동기화할 때
  새 속성이 속성 정의의 확장 사전·반응자(필드·주석 축척 레코드)를 함께 가리키던 것을 끊고(동기화로 지킨 속성은 자기 사전), 주석이 아닌 블록의 주석 속성 정의는
  높이 = 용지 높이 × 그 공간의 주석 축척 × |Y 축척|과 그 축척의 레코드를 준다(편집 고리 — 복사본 포함, 블록 참조 편집은 레코드가 따라감). 실제 도면 70개에 확장 사전이 있는 속성 정의 348개,
  30개에 주석이 아닌 블록의 주석 속성 정의 83개, AutoCAD가 쓴 그런 블록 참조의 주석 속성 60개(편집된 1개를 뺀 59개의 높이가 같은 식)
- [ ] 주석이 아닌 블록 참조의 주석 속성을 다른 축척 뷰포트에서 그 축척 표현으로 그리기(지금은 객체 데이터 그대로 — 실제 도면 60개 모두 레코드가 하나라 ANNOALLVISIBLE 0에서 숨기는 것만 다르다)
- [x] ANNOUPDATE가 주석으로 바꾸는 문자의 크기(119차, Autodesk ANNOUPDATE 도움말): 스타일 고정 용지 높이가 있으면 그 높이 × 축척 배율, 0이면 크기 그대로 —
  예전에는 늘 지금 크기를 용지 크기로 보아 축척 배율만큼 키웠다(실제 도면 45개에 스타일은 주석인데 객체는 주석이 아닌 문자 326개, 그중 스타일 높이 0이 325개)
- [x] MATCHPROP의 주석 특성(120차, Autodesk 특성 설정 대화 상자: 문자·치수·다중 지시선은 스타일과 주석 특성을 옮긴다): 원본과 대상의 주석 여부가 다르면 대상을 그 공간 축척의 주석 객체로
  (문자는 ANNOUPDATE와 같은 크기, 치수는 DIMSCALE = 축척 배율, 다중 지시선은 전체 축척 = 축척 배율) 또는 용지 크기의 주석 아닌 객체로 바꾼다. 한 공간에 섞인 실제 도면은 문자 174개·치수 4개·다중 지시선 1개
- [x] MATCHPROP 해치 칸의 주석 특성(121차, 도움말은 해치 특성과 함께 주석 특성을 옮긴다고 적는다): 주석 여부가 다르면 대상을 그 공간 축척 하나의 주석 해치(무늬 선 = 원본 용지 무늬 × 축척 배율)
  또는 레코드·뷰포트별 모음을 지운 주석 아닌 해치로. 한 공간에 섞인 실제 도면 9개(주석 9·주석 아님 81), 그중 원본이 공간 축척과 다른 축척을 보이는 2개는 전에 선 간격도 틀렸다
- [ ] MATCHPROP 주석 객체끼리의 크기(121차에 잼): 원본과 대상이 모두 주석이면 matchProps가 모형 크기(문자 높이·해치 선)를 그대로 옮겨, 두 객체가 보이는 축척이 다르면 대상의 용지 크기가 그 비만큼 틀린다.
  실제 도면 101개에 주석 문자끼리 보이는 축척(연 도면 맞추기 뒤)이 다른 공간이 있다. 도움말에 주석끼리의 크기·축척 목록 규칙이 없어 그대로 둔다
- [x] MATCHPROP 폴리선 칸(164차, Autodesk 특성 설정 대화 상자: 폴리선은 폭과 선종류 생성을 옮기고, 원본이 폭이 바뀌는 폴리선이면 폭은 옮기지 않으며, 맞춤·고도는 옮기지 않는다):
  원본의 전역 폭 칸(폭이 바뀌는 폴리선은 0)을 대상 정점 폭에 덮어 대상의 폭을 지우던 것과 선종류 생성을 옮기지 않던 것 — 이제 선종류 생성을 옮기고,
  원본의 그리는 세그먼트 폭이 모두 같을 때만 그 폭을 옮긴다(폭이 바뀌면 대상 폭 그대로)
- [ ] 164차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): POLYLINE 2D(무거운 폴리선)가 낀 MATCHPROP 폴리선 칸(지금은 경량 폴리선끼리만 옮긴다).
  ~~MATCHPROP 선종류·선종류 축척·두께를 모든 객체에 옮김~~ — 502차가 함(아래 줄). FILLET·CHAMFER는 도움말상 두 객체가 같은 도면층이면 그 도면층, 아니면 현재 도면층에 호·선을 만드는데
  이 앱은 첫 객체 특성을 잇는다 — 현재 도면층으로 둘 때 첫 객체의 객체별 색·선종류·선가중치를 어떻게 두는지 도움말에 없어 실물이 필요하다.
  정점 폭이 모두 같고 전역 폭 칸이 0인 폴리선을 AutoCAD가 MATCHPROP에서 "폭이 바뀌는" 폴리선으로 보는지(164차는 보이는 폭이 하나인 것을 기준으로 옮긴다)
- [x] MATCHPROP 공통 특성의 대상 종류(502차, Autodesk 특성 설정 대화 상자 <https://help.autodesk.com/cloudhelp/2022/ENU/AutoCAD-Core/files/GUID-E228268B-F773-4911-9E61-588155B1B2C9.htm>:
  선종류·선종류 축척은 속성·해치·여러 줄 문자·점·뷰포트를 뺀 모든 객체, 두께는 호·속성·원·선·점·2D 폴리선·영역·문자에만): 대상 종류와 관계없이 원본 값으로 덮어
  뷰포트 테두리 선종류까지 바꾸던 것 — 이제 받지 않는 대상은 그 특성을 그대로 둔다(`app/editcmds.ts` `takesProp`, 시험 `tests/robust/matchprop502.test.ts`)
- [ ] 502차에 보고 둔 것 — (1) 도움말의 「attributes」를 속성과 속성 정의 둘로 읽었다(두께 목록의 속성은 따로 고를 수 있는 속성 정의여야 뜻이 있음) — 속성 정의에 선종류가 옮겨지지 않는지는
  실기 확인 거리. (2) 도움말이 이름을 대지 않은 객체(MPOLYGON·OLE 틀·언더레이 등)는 선종류를 그대로 받는다. (3) ~~같은 도움말의 문자(Text) 칸은 「한 줄·여러 줄 문자 객체에만」인데
  이 앱은 속성·속성 정의에도 문자 스타일·높이를 옮긴다(`matchProps`의 `textual`)~~ — 503차가 함(아래 줄)
- [x] MATCHPROP 문자 칸의 대상 종류(503차, Autodesk 특성 설정 대화 상자 <https://help.autodesk.com/cloudhelp/2022/ENU/AutoCAD-Core/files/GUID-E228268B-F773-4911-9E61-588155B1B2C9.htm>:
  문자 칸은 「Available only for single-line and multiline text objects」): 속성·속성 정의도 문자로 쳐서 문자 원본으로 고른 속성의 문자 스타일(같은 종류끼리는 높이·폭 비율·기울기까지)을
  덮고 속성 원본이 문자 스타일을 바꾸던 것 — 이제 문자·여러 줄 문자끼리만(주석 특성 길 `app/annoscale-match.ts`와 같은 짝 — `app/editcmds.ts`, 시험 `tests/robust/matchprop503.test.ts`)
- [ ] 503차에 보고 둔 것 — (1) 다음 후보: 같은 도움말의 치수(Dimension) 칸은 「dimension, leader, and tolerance objects」인데 이 앱은 치수끼리만 치수 스타일·재지정을 옮긴다
  (지시선·공차에도 `dimStyle` 칸이 있음 — 지시선·공차 그림을 새 스타일로 다시 짓는 길과 재지정 확장 자료를 함께 봐야 함). (2) 문자 칸의 높이는 도움말이 적지 않는다(「text style and annotative
  properties」) — 120차가 같은 종류 문자끼리 높이·폭 비율·기울기를 옮기기로 둔 것 그대로(바꿀지는 실기 확인 거리)
- [x] SCALELISTEDIT 「축척 편집」 상자의 단위 칸(504차, 다른 앱에서 온 꼴 — 고정 소수 자리 반올림): 용지·도면 단위 칸을 소수 넷째 자리로 반올림한 글로 채워
  기본 영국식 1/128"·1/64"·1/32"·3/32" = 1'-0"(용지 0.0078125·0.015625·0.03125·0.09375)을 이름만 바꾸거나 그냥 확인해도 0.0078·0.0156·0.0313·0.0938로 저장하던 것
  (1/128"은 1:1536 → 1:1538.46) — 이제 칸에 값 그대로(`app/annoscale-ui.ts` `scaleForm`, 시험 `tests/annoscale/scaleedit504.test.ts`)
- [ ] 504차에 보고 둔 것 — (1) 다음 후보: 같은 `fmtNum`(소수 넷째 자리)으로 짓는 축척 비 글(목록 아래 「… 용지 단위 = … 도면 단위」·백분율·-SCALELISTEDIT ? 목록)은
  0.00005 밑 용지 단위를 「0」으로 보인다(표시만 — 값은 그대로). (2) 명령행 물음 기본값의 반올림(CHANGE 회전 각도 `<…toFixed(0)>`·여러 줄 쪽 `toFixed(2)`)은 이번 범위(대화 상자·정보 칸) 밖
- [x] 여러 줄 문자 편집기 「열 설정」 상자의 높이·열 폭·거터 칸(505차, 504차 꼴): 세 칸을 소수 넷째 자리로 반올림한 글로 채우고 확인 때 다시 읽어 저장해
  인치 도면 열 폭 2.03125·거터 0.1171875·열 높이 1.53125가 손대지 않아도 2.0313·0.1172·1.5313으로(미터 도면 거터 0.003125 → 0.0031) — 이제 저장된 열 값은 칸에 그대로
  (`app/textedit/editor.ts` `setColumns`, 시험 `tests/annotedit/mtextcols505.test.ts`)
- [ ] 505차에 보고 둔 것 — (1) 다음 후보: 새 정적·동적 열의 거터 기본값 `+(문자 높이 × 1.25).toFixed(4)`(새로 만드는 값 — 3/32 문자의 거터 0.1171875가 0.1172)와
  열 설정 상자의 열 높이 기본값(열이 없을 때 잰 높이 반올림). (2) 여섯째 자리 반올림으로 채우는 칸(해치 각도·문자 스타일 높이·폭 비율·기울기·블록 삽입·치수 스타일 각도)은
  손대지 않고 확인하면 5e-7 밑으로 바뀔 수 있다(보이는 값·그림 같음 — 고를지는 다음 차수)
- [x] 방향 각의 한 바퀴 「360」 글(507차, 다른 앱에서 온 꼴 — SKP 401차): 특성 칸·LIST·정보 카드의 회전·호 시작/끝 각도·선 각도·광선 방향·해치 패턴 각과
  상태 막대 극좌표·DIST 각도를 표시 자리(AUNITS·AUPREC)로 반올림해 AUPREC 0의 359.7°가 「360°」(그라드 「400.0g」·라디안 「6.28r」), 커서 풍선·동적 입력 각 칸이
  359.96°를 「360.0°」로 보이던 것 — 이제 0 방향과 같은 글(`core/units.ts` `foldFullTurn`·`dirDegText`, 시험 `tests/app/fullturn507.test.ts`).
  덤: 도분초 AUPREC 0 음수의 붙임표 둘(−30° 「--30d」)
- [ ] 507차에 보고 둔 것 — (1) 같은 꼴 다음 후보: 그립 메뉴 각도 글(`app/gripmenu.ts` `formatAngle(th, …)`)·동적 블록 회전 매개변수 값(`app/dynblock.ts`)이 방향인지 세기,
  측량 단위(AUNITS 4) 359.99°가 「S 90d E」(코드로 셈 — 「E」여야 — 508차가 고침). (2) (다) 꼴 후보: 좌표 한도 밖 `$LIMMIN`·`$LIMMAX`가 ZOOM 전체·한계에 경고 없이 드는지.
  (3) 크기인 각(호 사이 각도·배열 채울 각도·측정 각)은 360이 맞는 값이라 그대로
- [x] 측량 단위 방위의 「90d」 글(508차, AutoCAD 도움말 「Drawing Units Dialog Box」 측량 단위 꼴 — 방위 각은 늘 90도 아래, 정확한 동서남북이면 그 글자 하나):
  AUNITS 4 방위가 표시 자리(AUPREC)에서 90도로 반올림되면 AUPREC 0의 359.7°가 「S 90d E」·0.3°가 「N 90d E」·179.7°가 「N 90d W」로 보이던 것 —
  이제 정확한 동·서쪽과 같은 「E」·「W」(`core/units.ts` `rawAngle` — 특성 칸·LIST·상태 막대·angtos가 함께 씀, 시험 `tests/core/bearing508.test.ts`)
- [ ] 508차에 보고 둔 것 — (1) 그립 메뉴 길이 동적 치수 각도(`app/gripmenu.ts` `formatAngle(th, …)` — th는 0 ≤ th < 2π 방향)가 AUPREC 0의 359.7°에서 「360°」(507 꼴 덤).
  (2) 0도로 반올림되는 방위(89.7° 「N 0d E」 — 되읽으면 「N」)는 도움말 꼴(90도 아래)을 어기지 않아 그대로 둠 — AutoCAD가 그 자리에서 글자 하나로 접는지는 실물 확인 거리.
  (3) 동적 블록 회전 매개변수 값이 방향인지 크기인지, 좌표 한도 밖 `$LIMMIN`·`$LIMMAX`(ZOOM·LIMITS·STATUS·플롯 넷 길)는 그대로 다음 후보
- [x] 그립 메뉴 동적 치수의 선 각도 「360°」(509차, 508차 줄 (1)): 선 끝 그립을 끌 때의 각도 글(기준선 +X에서 잰 선의 방향)을 접지 않아 AUPREC 0의 359.7°가
  「360°」로 보이던 것 — 이제 0 방향과 같은 글(`app/gripmenu.ts` `gripDimGeom` → 507차 `foldFullTurn`, 시험 `tests/grips/gripangle509.test.ts`)
- [x] DXF 점 좌표 칸을 읽지 못한 객체의 읽기 경고(510차, 509차 줄 (2)): 객체 자신의 점 좌표 칸(그룹 코드 10~39) 글이 수가 아니면(「abc」·「1e999」·빈 값)
  `num()`이 말없이 0으로 읽어 원점 쪽으로 그려지던 것 — 이제 종류별로 세어 경고 `entity.bad_coord`(파일 정보 「참고」·명령행 「참고: …」). 좌표는 그대로 0
  (`io/dxf/entities.ts` `splitCommon`·`parseEntity` → `io/dxf/reader.ts`, 시험 `tests/dxf/badcoord510.test.ts`)
- [x] DXF 크기·각도 칸을 읽지 못한 객체의 읽기 경고(511차, 510차 줄 (2)): 객체 자신의 크기·각도 칸(그룹 코드 40~59 — 반지름·글자 높이·축척·각도·볼록) 글이 수가 아니면
  `num()`이 말없이 0으로 읽어 0 반지름 원 등으로 그려지던 것 — 이제 종류별로 세어 경고 `entity.bad_size`(510차 좌표 경고와 따로). 값은 그대로 0
  (`io/dxf/entities.ts` `splitCommon` 510차 검사를 `c < 60`으로 넓혀 갈래 → `io/dxf/reader.ts`, 시험 `tests/dxf/badsize511.test.ts`)
- [x] DXF 정수 칸을 읽지 못한 객체의 읽기 경고(512차, 511차 줄 (2)): 객체 자신의 정수 칸(그룹 코드 60~79·90~99 — 플래그·정렬·개수) 글이 정수가 아니면
  `int()`가 말없이 0으로 읽어 닫힌 폴리선이 열린 선(닫는 변 빠짐)·가운데 맞춘 글자가 왼쪽 맞춤으로 그려지던 것 — 이제 종류별로 세어 경고 `entity.bad_int`(510·511차 경고와 따로). 값은 그대로 0
  (`io/dxf/entities.ts` `splitCommon` 검사를 `c < 100`으로 넓히고 도우미 `intText`(첫·끝 글자 비교, 어긋날 때만 parseInt) → `io/dxf/reader.ts`, 시험 `tests/dxf/badint512.test.ts`)
- [x] 점이 둘보다 적은 블록 자르기(XCLIP) 경계의 읽기 경고(513차, 512차 줄의 고리 거르개): 자르기를 켠 경계의 점이 하나·없으면 그리기(`render/build.ts` `xclipPolygon` `pts.length < 3`)가
  자르기를 버려 잘려야 할 블록이 통째로 보이던 것 — 이제 DXF·DWG 읽기에서 세어 경고 `xclip.short_boundary`. 그림은 그대로 블록 전체
  (새 `io/xclipcheck.ts` `warnShortClips` → `io/dxf/reader.ts`·`io/dwg/build.ts`, 시험 `tests/dxf/xclipthin513.test.ts`). 점 목록을 `.filter(Boolean)`으로 거르는 꼴(STEP 400차)은 513차 셈 0
- [x] 값이 유한하지 않은 블록 자르기(XCLIP) 경계의 읽기 경고(514차, 513차 남은 갈래): 자르기를 켠 경계의 점·원점·법선·두 변환 행렬 가운데 NaN·무한(DWG·이진 DXF 날값)이 있으면
  그리기(`xclipPolygon` `poly.every(Number.isFinite)`)가 자르기를 버려 블록이 통째로 보이던 것 — 이제 같은 코드 `xclip.short_boundary`의 다른 글로 셈(점 둘 미만으로 이미 센 것은 빼고). 그림은 그대로
  (`io/xclipcheck.ts` `finiteClip`, 시험 `tests/dxf/xclipnan514.test.ts`). 해치 경계 고리 `length >= 6` 거르개(`render/hatch.ts`)는 넓이 0 고리만 빼 그림이 같아 셈 0
- [x] 뷰포트 자르기 경계를 그리기가 쓰지 못하는 것의 읽기 경고(515차, 514차 남은 「뷰포트 자르기 고리」): VIEWPORT 340이 가리키는 객체가 없거나 윤곽 종류(LWPOLYLINE·POLYLINE·CIRCLE·ELLIPSE·SPLINE)가
  아니거나 꼭짓점 둘 미만 폴리선이면 그리기(`app/scene.ts` `viewportXf`·`outlineOf`)가 자르기를 버려 사각형 뷰포트 전체(경계 밖 모형까지)가 보이던 것 — 이제 DXF·DWG 읽기에서 세어
  경고 `viewport.clip_boundary`. 그림은 그대로(`io/xclipcheck.ts` `lostViewportClips` — 516차부터 `lostClips`, 시험 `tests/dxf/vpclip515.test.ts`). `render/displaylist.ts` `poly.length < 6`은 닿는 길 0
- [x] 점이 모자란 언더레이 자르기 경계의 읽기 경고(516차, 515차가 바로잡은 다음 후보): 자르기를 켠(280 비트 1) PDF·DWF·DGN 언더레이의 경계 점이 하나이거나 점 셋의 끝 점이 첫 점이면
  그리기(`render/build.ts` `underlay` `clip.length < 6`)가 자르기를 버려 PDF 페이지 전체가 보이던 것 — 이제 DXF·DWG 읽기에서 세어 경고 `underlay.clip_boundary`. 그림은 그대로
  (`io/xclipcheck.ts` `lostClips`·`shortUnderlayClip` — 515차 블록 객체 훑기 안, 시험 `tests/dxf/ulclip516.test.ts`). 참조 핸들 객체를 못 찾으면 null로 버리는 꼴(515차 다른 앱 후보)은 그리기 자리 0
- [x] 점이 하나뿐인 래스터 이미지 자르기 경계의 읽기 경고(518차, 516차 남은 일): 자르기를 켠(280 = 1) IMAGE의 경계 점이 하나면 그리기(`render/build.ts` `image` `bnd.length < 2`)가
  자르기를 버려 이미지 전체가 보이던 것 — 이제 DXF·DWG 읽기에서 세어 경고 `image.clip_boundary`. 그림은 그대로(`io/xclipcheck.ts` `lostClips` — 같은 블록 객체 훑기 안, 새 훑기 0,
  시험 `tests/dxf/imgclip518.test.ts`). 닫힌 점 셋은 그리기가 넓이 0 경계로 잘라(이미지 0) 버리는 길이 아니고, `length < 6`으로 버리는 다른 그리기 자리는 0(grep 셋 — 바이트 길이·면적 고리·516차)
- [x] 값이 유한하지 않은 래스터 이미지·언더레이 자르기 경계(519차, 518차 남은 일): 그리기(`render/build.ts` `image`·`underlay`)에 거르개가 없어 테두리의 NaN 선분 탓에 이미지·언더레이가
  통째로 빠지고 일반 경고 `entity.failed`뿐이었다(`$PDFFRAME` 0이면 경고 없이 사라지거나 꼭짓점이 유한하지 않은 그림) — 이제 그리기가 자르기를 버려 전체를 그리고(WIPEOUT은 그대로), DWG·DXF
  읽기에서 세어 경고 `image.clip_boundary`·`underlay.clip_boundary`의 다른 글(`io/xclipcheck.ts` `lostClips` — 같은 블록 객체 훑기 안, 새 훑기 0, 시험 `tests/dxf/imgnan519.test.ts`)
- [x] 경계 값이 유한하지 않은 해치(520차, 519차 남은 일): 그리기(`render/build.ts` `hatch`)의 삼각분할·무늬 자르기가 NaN·무한 점을 말없이 버려 단색·무늬 해치가 경고 없이
  사라지거나 구멍이 메워진(바깥 고리가 깨지면 구멍 자리만 칠한) 다른 모양이 됐다 — 이제 다른 객체처럼(497차) 해치째 빼고 `entity.failed`(새 훑기 0, 시험 `tests/hatch/fillnan520.test.ts`)
- [x] 점 값이 유한하지 않은 프록시 그림 채움(521차, 520차 남은 일): 그리기(`render/build.ts` `proxy`)가 채운 다각형(형 7)·셸 면(형 9)을 선 없이 삼각분할만 해 NaN·무한 점을
  말없이 버려 경고 없이 사라지거나(섞인 프록시는 반쪽만) 그려졌다 — 이제 채우지 않는 프록시 다각형처럼(497차) 프록시째 빼고 `entity.failed`(새 훑기 0, 시험 `tests/render/proxynan521.test.ts`)
- [x] 반지름·축비가 규격 밖인 원·호·타원(522차, 새 갈래 — STEP 408·410차 꼴): 그리기(`render/build.ts` `entity`)가 반지름 0·음수인 호를 중심 건너편의 곧은 현으로, 원을 점으로,
  축비 음수인 조각 타원을 단축 건너편에·축비 0을 곧은 선으로·주축 0을 점으로 경고 없이 그렸다 — 이제 그리지 않고 `entity.failed`(496차 뷰포트 꼴, 축비 1 초과는 그대로, 새 훑기 0,
  시험 `tests/render/curvesize522.test.ts`). 남은 갈래: SPLINE 차수 0·매듭 모자람, 문자 높이 0·음수(음수면 뒤집힌 글일 수), 해치 경계 호 변의 반지름 0·음수(`render/hatch.ts` 경계 고리 길),
  남은 earcut 직접 부름(`grep -rn -e 'earcut(' -e 'triangulate' --include='*.ts' src | grep -v isFinite`) — 무엇이 그려지는지 시험으로 먼저.
- [x] 차수가 0·음수이거나 조정점이 모자란 스플라인(523차, 522차 남은 갈래): 그리기(`render/build.ts` `spline` → `geom/curves.ts` `nurbsPoints`)가 차수를 1로 올려 조정점 꺾은선(곧은 선)으로,
  조정점 하나를 점으로, 조정점·맞춤점이 모자라면 아무것도 없이 경고 없이 그렸다 — 이제 그리지 않고 `entity.failed`(522차 꼴, 새 훑기 0, 시험 `tests/render/splinesize523.test.ts`).
  문자 높이 0·음수·너비 비율 0·음수는 `text/layout.ts`가 이미 거름(뒤집힌 글 아님). 남은 갈래: 매듭 수가 맞지 않는 스플라인을 고른 매듭으로 말없이 그림(알리려면 새 원문 — 쓰기는 `spline.knots_fixed`),
  해치 경계 스플라인 변의 차수 0(`render/hatch.ts` 경계 고리 길), SHAPE 너비 비율 음수(`build.ts` `widthFactor || 1`), 해치 경계 호 변의 반지름 0·음수, 남은 earcut 직접 부름(`render/hatch.ts` 하나).
- [x] 경계 변 값이 규격 밖인 해치(524차, 523차 남은 갈래): 경계 고리 만들기(`render/hatch.ts` `pathLoop`)가 호 변 반지름 음수를 중심 건너편에, 타원 변 축비 음수를 장축 건너편 반쪽으로,
  스플라인 변 차수 0·음수를 조정점 꺾은선으로·조정점 하나를 점으로 만들어 다른 모양으로 칠하거나, 반지름 0·축비 0·주축 0·조정점 없는 변은 넓이 0 고리로 경고 없이 사라지게 했다 —
  이제 그 변(`badHatchEdge` — 객체 쪽 522·523차와 같은 판정)이 든 해치는 그리지 않고 `entity.failed`(섬 경로 하나만 깨져도 해치째, 새 훑기 0, 시험 `tests/render/hatchedge524.test.ts`).
  남은 갈래: SHAPE 너비 비율 음수(`build.ts` `widthFactor || 1` — SHX 글꼴 시험 필요), 남은 earcut 직접 부름(`render/hatch.ts` 하나), 해치 밖 B 스플라인 차수 0·음수(MLEADER·프록시 안 —
  `grep -rn 'nurbsPoints(' --include='*.ts' src | grep -v -e build.ts -e hatch.ts`), 매듭 수가 맞지 않는 스플라인 변(결정 거리 — 고른 매듭으로 그림).
- [x] 너비 비율 음수·크기 0·음수인 SHAPE(525차, 524차 남은 갈래): 그리기(`render/build.ts` SHAPE → `emitShape`)가 너비 비율 음수를 좌우로 뒤집은 도형으로,
  크기 0을 넣는 점 하나로, 크기 음수를 넣는 점 건너편 180° 도형으로 경고 없이 그렸다 — 이제 크기 0·음수는 그리지 않고
  `entity.failed`(522차 꼴, 새 훑기 0, 시험 `tests/render/shapesize525.test.ts`). 너비 비율 음수는 리드 판단으로 옛 동작(좌우로 뒤집어 그림 — 대칭 복사한 SHAPE가 음수 너비로 저장될 수 있어 규격 밖이라고 단정 못 함, 1로 그릴지는 사용자 결정 거리). LEADER·MLEADER 곡선 지시선은 차수를 꼭짓점으로 만들어 이 꼴 밖(코드 읽기 — 시험 안 함).
  남은 갈래: 프록시 그림 안 B 스플라인 차수 0·음수, R12 저장이 보기에서 빠진 차수 0 스플라인·축비 0·음수 타원을 꺾은선으로 쓰는 것(`io/dxf/wconvert.ts` — 뺄지 둘지 판단 섞임),
  조회·스냅이 차수 0 스플라인을 조정점 꺾은선으로 셈(`app/inquiry.ts`·`app/snap.ts`·`app/snapz.ts`), 남은 earcut 직접 부름(`render/hatch.ts` 하나).
- [x] 그리지 않는 차수 0·음수 스플라인의 편집 길(526차, 525차 남은 갈래): 경로(`edit/geom/path.ts` `splineNurbs` → `entityPath`)·끝점 스냅(`app/snap.ts`)·조회 길이(`app/inquiry.ts`)가
  523차부터 그리지 않는 스플라인을 차수 1로 올린 조정점 꺾은선으로 세어 화면에 없는 곡선에 끝점·근처점·교차점이 잡히고(블록 참조를 잡으면 안의 깨진 스플라인 끝점까지) LIST·특성 길이가 꺾은선 길이였다 —
  이제 그리기와 같은 판정으로 곡선이 없는 것(경로 없음·스냅 없음·길이 0, 시험 `tests/direct/splinedeg526.test.ts`). 차수 0·음수는 어떤 명령도 만들지 않는 값(SPLINE 차수 1~10 — 대칭 복사·축척·회전은 차수를 바꾸지 않음).
  `app/snapz.ts` 높이는 경로 스냅이 찾은 점에서만 불려 닿지 않음(코드 읽기 — 시험 안 함). 프록시 그림 풀기에는 B 스플라인 꼴이 없음(코드 읽기). 남은 갈래: 조회·스냅의 반지름 0·음수 원·호,
  뷰포트 자르기 경계가 차수 0 스플라인일 때 조정점 다각형으로 자름(`app/scene.ts` `outlineOf` — 경계 없이 보일지 판단 섞임), R12 저장의 SPLINE·ELLIPSE → POLYLINE(`io/dxf/wconvert.ts` — 판단 섞임), 남은 earcut 직접 부름(`render/hatch.ts` 하나).
- [x] 그리지 않는 반지름 0·음수 원·호, 축비 0·음수·주축 0 타원의 편집 길(527차, 526차 남은 갈래): 정의 스냅(`app/snap.ts` `entitySnaps`)·경로(`edit/geom/path.ts` `entityPath`)·조회 길이(`app/inquiry.ts` `entityLength`)가
  522차부터 그리지 않는 원·호·타원의 중심·사분점·중심 건너편 호 끝점을 잡고(블록 참조를 잡으면 안의 깨진 것까지 — 스냅 19 → 4), 경로 편집이 없는 곡선을 세고, 길이 합에 음수 둘레(−12.566)를 더했다 —
  이제 그리기와 같은 판정으로 곡선이 없는 것(경로 없음·스냅 없음·길이 0, 시험 `tests/direct/curvesize527.test.ts`). 어떤 명령도 만들지 않는 값(CIRCLE·ARC 양수 반지름, ELLIPSE 0 < 비율 ≤ 1, SCALE 양수 배율, MIRROR·ROTATE는 부호를 바꾸지 않음).
  SHAPE는 스냅 갈래가 없음(코드 읽기 — 시험 안 함). 남은 갈래: 특성 칸이 반지름·축비 저장 값과 그 값으로 센 둘레·면적을 그대로 보임(`app/inquiry.ts` `entityProperties` — 파일 값을 보일지 판단 섞임),
  뷰포트 자르기 경계(`app/scene.ts` `outlineOf` — 판단 섞임), R12 저장의 SPLINE·ELLIPSE → POLYLINE(판단 섞임), 남은 earcut 직접 부름(`render/hatch.ts` 하나).
- [x] 시작 매듭이 차수 + 1번을 넘게 겹친 스플라인(546차, STEP 432·433차에서 온 꼴 — 리드가 정함): 그리기·해치·조회·스냅이 함께 쓰는 `geom/curves.ts` `findSpan`이 u = U[p]에서
  길이 0인 구간을 돌려줘, 곡선 위에 없는 첫 조정점(기저 함수가 받치는 구간의 길이가 0)부터 곡선 시작까지 곧은 선을 그렸다(고치기 전 셈: 3차 시작 배수 5·6, 양 끝 배수 5, 2차 시작 배수 4 —
  넷 모두) — 이제 길이 있는 첫 구간(편집 길 `edit/geom/nurbs.ts` `findSpan`과 같은 꼴, 시험 `tests/app/splineknot546.test.ts`). 끝 배수 p + 2는 고치기 전에도 맞았다(가드).
  정의대로 셈이라 「규격 밖」 판정이 아니다(AutoCAD가 그 꼴을 만들든 말든 같은 곡선 — ISO 10303-42·Open CASCADE는 끝 배수 p + 1까지만 받고, DXF Reference SPLINE 40은 배수를 적지 않음).
- [ ] 546차 결정 거리 — 안 매듭이 차수 + 1번 넘게 겹치고 양쪽 조정점이 다른 스플라인(끊긴 곡선)을 두 토막을 잇는 곧은 선으로 그림(NaN 없음, 기여 0인 가운데 조정점은 그리지 않음 — 시험으로 봄).
  AutoCAD 결합(JOIN)이 겹친 조정점 둘과 배수 p + 1을 남기는지, 그 뒤 조정점 옮김으로 끊긴 꼴이 생기는지 몰라 옛 동작 그대로. 토막을 나눠 그릴지(그리기가 꺾은선 여럿을 받아야 함)·
  `entity.failed`로 뺄지 정하면. 겹친 조정점 꼴(이어진 곡선)은 지금도 바르게 그림(가드). 남은 셈(해치 경계 찾기·`edit/geom/nurbs.ts`의 다른 `u <= U[p] → p` 자리)은 547차가 봄.
- [x] 시작 매듭이 차수 + 1번을 넘게 겹친 스플라인의 해치 경계(547차, 546차 남은 셈 — 리드가 정함): 해치 경계 찾기(`edit/hatch/curves.ts`)는 546차가 고친 함수가 아니라 자기 사본
  `findSpan`을 써서 곡선 위에 없는 첫 조정점을 해치 곡선의 첫 표본으로 셌다(고치기 전 셈: 3차 시작 배수 5·6 아치 + 밑변·닫힌 3차 시작 배수 5 — 안쪽 점 경계 못 찾음 셋,
  닫힌 것은 닫힘 판정도 거짓; 2차 시작 배수 4는 첫 표본만 어긋남). 이제 사본을 지우고 `geom/curves.ts` `findSpan`을 함께 씀(시험 `tests/app/hatchspline547.test.ts`).
  보간 `edit/geom/nurbs.ts` `spanOf`는 매듭을 스스로 지어(앞 p + 1개) 셈 0 — 그대로(가드: 첫 맞춤점 넷이 겹쳐도 NaN 0). 해치 매듭 넣기(`splineSub`)는 고치기 전·뒤 같음(가드).
- [x] 높이 0·음수 문자의 편집 길(548차, 523차 「`text/layout.ts`가 이미 거름」의 남은 쪽 — 작업자가 고름): 그리기는 스타일 고정 높이 → 마지막 높이(STYLE 42) → 2.5로 그리는데
  MTEXT 높이 재기(`textHeightOf` — SCALETEXT·TCIRCLE·TEXTMASK)·TXT2MTXT의 MTEXT 줄·편집 모서리 거르기 상자(`edgeBox`, TEXT도)는 늘 2.5로 세고, MTEXT 축척(`xformMText`)은 높이 0·음수면
  높이를 그대로 둬 폭만 커졌다(고치기 전 셈 7: 높이 재기 2 · 축척 1 · 거르기 상자 3 · TXT2MTXT 1; TEXT 축척은 이미 맞음 — 가드). 이제 그 차례를 `drawnTextHeight`로 모아 함께 씀
  (시험 `tests/app/textheight548.test.ts`). 규격 밖 근거: DXF Reference TEXT 40 「Text height」·대칭은 71 비트, 높이 물음·SCALE 배율은 양수만. 남은 갈래: 제자리 글 편집의 처음 높이
  (`app/textedit/editor.ts` `init.height > 0 ? … : 2.5` — 높이 0·음수 MTEXT를 고쳐 쓰면 2.5로 적힐 수 있음, UI 길이라 시험으로 먼저).
- [x] 제자리 글 편집의 처음 높이(549차, 548차 남은 갈래 — 리드가 정함): 높이 0·음수 TEXT·MTEXT를 TEXTEDIT·두 번 누르기로 열면 편집기가 2.5로 열려(편집 상자 글자·
  「문자 높이」 칸이 그린 글과 다름) MTEXT는 글만 고쳐도 높이 2.5가 저장되어 그린 글이 줄었다(진짜 App, 마지막 높이 7 — 고치기 전 셈 6: 열림 4 · MTEXT 고친 뒤 2).
  이제 생성자가 `drawnTextHeight`로 연다(시험 `tests/app/editheight549.test.ts`). 548차가 둔 사본 셋(`textFrame`·`xformText`·`express/textfit.ts`)은 같은 값 — 셈만.
  도면 비교 정보 삽입(`compare.ts`)·원호 정렬 문자(`arctext.ts`)의 2.5는 새 객체 기본값이라 뺌. 남은 갈래: 치수·다중 지시선 문자 편집의 0 이하 높이(같은 생성자 — 시험 안 함).
- [x] 치수·다중 지시선 문자 제자리 편집의 0 이하 높이(551차, 549차 남은 갈래 — 리드가 정함): 진짜 App(마지막 높이 7)에서 DIMTXT −2·0 치수와 문자 스타일 핸들 있는
  다중 지시선 문자 높이 −2·0은 편집기 높이·고친 뒤 그린 높이가 그린 높이 7과 같았다(셈 0 — 가드). 문자 스타일 핸들이 없는 다중 지시선만 그리기(스타일 없이 2.5)와
  편집기(이름 'Standard'로 7)가 달라 글만 고쳐도 7이 저장되어 그린 글이 커졌다(고치기 전 셈 4: 열림 2 · 고친 뒤 2). 이제 `mleaderInit`이 그리기와 같은 차례(문자 →
  객체 핸들)로 찾은 스타일로 대신 높이를 센다(시험 `tests/app/annoheight551.test.ts`). AutoCAD 도움말은 DIMTXT·다중 지시선 문자 높이 범위를 적지 않음 — 그리기는
  그대로라 결정 거리 아님. 인치 도면(마지막 높이 0.2) 높이 0 TEXT는 0.2로 열림 — 셈만. 남은 갈래: 핸들은 있는데 문자 스타일 표에 없는 다중 지시선은 편집기
  글꼴이 'Standard'(`styleNameOf` — 그리기는 객체 핸들 스타일)라 글꼴이 다를 수 있음(높이는 이번에 맞춤 — 시험 안 함).
- [x] 핸들은 있는데 문자 스타일 표에 없는 다중 지시선의 제자리 편집 스타일(552차, 551차 남은 갈래 — 작업자가 고름: 열린 줄 앞 창에 결정 표시 없는 틀린 줄이 없어 지시문 (나)):
  진짜 App(Standard arial.ttf · NOTE times.ttf 폭 0.8)에서 문자 핸들이 표에 없고 객체 핸들이 NOTE면 그리기는 NOTE인데 편집기는 'Standard'(상자 글꼴 arial)로 열리고,
  글만 고쳐도 Standard 핸들이 저장되어 그린 글꼴·폭이 바뀌었다. 두 핸들 모두 표에 없으면(스타일 없이 그림) 글만 고쳐도 Standard로 바뀌었다(고치기 전 셈 4: 열림 1 ·
  고친 뒤 3). 이제 `mleaderTextStyle`(그리기와 같은 문자 → 객체 핸들 차례)로 이름·높이를 정하고, 그린 스타일이 없을 때 편집기 스타일을 그대로 두면 핸들을 바꾸지 않는다
  (시험 `tests/app/mlstyle552.test.ts`, 부르는 곳 0이 된 `styleNameOf`는 지움). 표에 없는 핸들은 AutoCAD 명령이 만들지 않음(쓰는 스타일은 PURGE가 안 지움) — 그리기는
  그대로라 결정 거리 아님. 남은 셈 밖: 두 핸들 모두 표에 없을 때 편집기는 「스타일 없음」을 고를 수 없어 'Standard'로 엶(상자 글꼴만 다름 — 저장은 그대로 둠).
- [x] 블록 내용 핸들이 블록 표에 없는 다중 지시선의 지시선 추가·수집(553차, 552차 꼴 — 리드가 정함): 진짜 App(블록 B 폭 10 · R 폭 16)에서 내용 핸들(341)이 표에 없고
  객체 핸들(344)이 B면 그리기·분해는 B인데, MLEADEREDIT 지시선 추가는 내용 폭 0으로 새 지시선을 블록 안쪽 끝(x 2 — 그린 끝 + 2는 12)에 붙이고 MLEADERCOLLECT는
  「블록 정의를 찾을 수 없는」으로 그쳤다. 내용 핸들이 블록 레코드 표 핸들뿐인 블록(정의의 레코드 핸들과 다름)도 같았다(고치기 전 셈 4: 추가 2 · 수집 2). 이제 그리기와
  같은 지도(정의 레코드 핸들 → 레코드 표 핸들)·차례(내용 → 객체 가운데 표에 있는 첫 블록)의 `mleaderBlock`을 쓴다(시험 `tests/app/mlblock553.test.ts`). 대조·내용
  없음 · 객체 B·두 핸들 모두 표에 없음은 고치기 전에도 그린 블록과 같았다(가드). 그리기는 그대로라 결정 거리 아님. 리드 grep의 나머지 `?? ` 줄(`dimcmds`·`blockdefine`·
  `modify`·`filecmds-export` — 새 핸들 만들기 대체, `propedit`·`pastedeps` — 블록 찾기 아님, `mlinecmds` — 이미 둘 다 찾음)은 해당 없음. 552차 남은 셈 밖(두 문자
  핸들 모두 표에 없을 때 'Standard'로 엶)은 mlstyle552의 두 꼴이 이미 셈 — 「스타일 없음」 고르기는 더하지 않음.
- [x] 다중 지시선 스타일의 블록 핸들이 블록 레코드 표 핸들뿐인 블록일 때 새 MLEADER의 블록(554차, 553차 꼴 둘째 — 리드가 정함): 진짜 App(블록 B · 블록 R — 정의
  레코드 핸들 R2 · 표 핸들 R9)에서 현재 스타일(내용 유형 블록)의 블록 핸들이 R9면 그리기·분해는 R인데, MLEADER 처음 설정(`mleaderSession`)은 블록 정의의 레코드 핸들로만
  찾아 블록 이름을 비웠고(이어서 내용 없는 다중 지시선), 다른 블록 Q의 정의 레코드 핸들도 R9면 Q를 골랐다(고치기 전 셈 2/5). 이제 553차 지도를 옮긴 `recordBlockMap`
  (`app/annotate.ts` — 그리기와 같은 차례, `mleaderBlock`도 씀)으로 찾는다(시험 `tests/app/mlstyleblock554.test.ts`). 대조(B2·R2)·어느 표에도 없는 핸들은 고치기 전에도 그린
  블록과 같았다(가드). 그리기는 그대로라 결정 거리 아님. 리드 grep의 `edit/dim/vars.ts:21`(이미 둘 다 찾음)·`edit/dynblock/definition.ts:597`(캐시 확인 — 찾기 아님)·소유자
  쓰기·새 핸들 대체는 해당 없음. 553차 생략한 확인(분해 = 그리기 차례)은 코드 줄로 셈 — 정의 없는 표 레코드와 다른 정의의 레코드 핸들이 겹칠 때만 갈림(그대로 둠).
- [x] 소거가 다중 지시선이 그리는 블록을 지우던 것(555차, 554차 반대 방향 꼴 — 리드가 정함): 진짜 App(블록 B · 블록 R — 정의 레코드 핸들 R2 · 표 핸들 R9)에서 소거 대화상자·
  명령행 소거(`app/editcmds.ts` `purgeable`)는 다중 지시선 갈래가 없는 이름 필드만 봐 내용·화살촉 블록을 어떤 핸들이든(B2 대조·R9·R2·겹침) 지웠고, 블록 대치의 「참조되지 않은
  블록 소거」(`edit/util/blockutil.ts` `blockNamedElsewhere`)는 표 핸들과만 견줘 정의 레코드 핸들로 그리는 블록을 지웠다. 다중 지시선 스타일의 블록·화살촉 핸들도 어느 쪽도
  보지 않았다(고치기 전 셈 10/11 — 가드 1만 통과). 이제 지도 `recordBlockMap`을 `core/model.ts`로 옮겨(edit → app 가져오기를 피함 — 554차 두 자리도 씀) 같은 곳의
  `mleaderBlockRefs`로 두 판단이 모두 그 블록을 쓰이는 것으로 본다(시험 `tests/app/mlpurge555.test.ts`). 소거를 그만두는 쪽만 바뀌어 결정 거리 아님.
- [x] WBLOCK으로 써낸 도면이 다중 지시선이 그리는 블록을 빼던 것(556차, 555차 다음 후보 ① — 리드가 정함): 진짜 App(블록 B · 블록 R — 정의 레코드 핸들 R2 · 표 핸들 R9)에서
  명령행 블록 쓰기(-WBLOCK 전체 도면)의 쓰이지 않는 블록 빼기(`edit/util/wblock.ts` `purgeUnused`)는 지도가 블록 정의의 레코드 핸들뿐이라, 다중 지시선 내용·화살촉 블록 핸들과
  다중 지시선 스타일의 블록·화살촉 핸들이 표 핸들 R9이면 R을 뺐고, 다른 블록 Q의 정의 레코드 핸들도 R9면 R 대신 Q를 남겼다(고치기 전 셈 5/10 — 대조·가드 5 통과). 이제 555차
  `recordBlockMap`으로 지도를 짓는다(열쇠 정규화는 옛대로 — 읽기 길이 핸들을 정규화해 담음; 시험 `tests/app/mlwblock556.test.ts`). 블록을 남기는 쪽만 바뀌어 결정 거리 아님.
- [x] 다음 후보(556차가 코드로 본 같은 꼴, 시험 셈 안 함): `app/modify.ts:254~258` 대칭·기울임으로 새로 만든 표 그림 블록(*T)이 옛 이름을 물려받을지 보는 「다른 객체가 씀」이
  블록 레코드 표 핸들뿐 — 정의 레코드 핸들로 옛 블록을 가리키는 다중 지시선을 놓침(코드로 본 셈 1꼴 — 다중 지시선 내용·화살촉이 익명 표 블록을 가리키는 드문 꼴). 먼저 진짜 App
  시험으로 센다.
  (578차가 고침 — 진짜 App MIRROR(원본 지우기)에서 내용 블록 핸들이 정의의 레코드 핸들인 다중 지시선은 대칭 뒤 그린 블록 `*T1` → 없음(내용이 사라짐), 화살촉·다중 지시선 스타일
  (정의의 레코드 핸들·표 핸들 둘 다 — 스타일은 보지 않았음)도 옛 이름을 물려받음(고치기 전 4/8 실패). 이제 `app/modify.ts` `inheritTableBlocks`가 555차 `mleaderBlockRefs`로
  판단(시험 `tests/app/tablemirrorml578.test.ts` — 가드 셋·명령 취소는 고치기 전에도 같음). 남은 꼴 `edit/util/blockutil.ts:268`은 그 줄의 `blockNamedElsewhere`가 이미
  `mleaderBlockRefs`를 씀 — 555차가 고친 자리(그 파일 다른 다중 지시선 비교 0, 578차 grep).)
- [x] 다중 지시선 분해가 정의 없는 블록 레코드를 가리키는 내용·화살촉 블록을 그림과 다르게 만들던 것(579차, 578차 꼴 넓힘 — 블록 핸들을 공용 도우미 없이 손으로
  푸는 자리 grep): `edit/geom/explode.ts` `explodeMLeader`는 지도를 손으로 지어 표 핸들을 정의 없는 레코드도 이름으로 풀었다 — 진짜 App EXPLODE에서 내용 341이 정의
  없는 레코드면 없는 블록을 가리키는 블록 참조를 만들고 344로 넘어가지 않았고, 화살촉이면 레코드 이름의 내장 화살촉(`_DOT` — SOLID 23)을 만들었다(그리기는 344의
  블록·기본 화살촉; 고치기 전 3/8 실패 — 가드 다섯은 같음). 이제 `recordBlockMap`으로 찾는다(시험 `tests/app/mlexplode579.test.ts`). 정의 없는 레코드는 앱 명령이
  만들지 않고 AutoCAD 블록 레코드는 늘 BLOCK을 가져 읽은 파일로만 든다 — 그리기가 이미 하는 판단에 분해를 맞춘 것이라 결정 거리 아님. 다중 지시선 블록 핸들을
  푸는 다른 앱 자리(`render/build.ts:250~259` 그리기·`app/annot2-leader.ts:112`·`app/annotate.ts:61`·`edit/util/wblock.ts:191`)는 같은 지도(그리기는 같은 줄을 따로
  지음 — 뜻 같음, 고칠 것 0), 나머지는 읽기·쓰기·복제의 핸들 옮김뿐(579차 grep).
- [x] 옛 지시선(LEADER) 분해의 화살촉이 그리기와 다르던 것(580차, 578·579차 꼴 넓힘 — 그리기가 쓰는 판단·블록 지도 대신 그 자리에서 따로 푸는 자리): `edit/geom/explode.ts`
  `explodeLeader`는 `DIMLDRBLK || DIMBLK`로 골라 DIMLDRBLK가 빈 건축 눈금·점·사용자 블록 DIMBLK 스타일에서 그 화살촉을 만들었고(그리기 `render/build.ts` `leader`는
  닫고 채운 화살촉), 지시선 하위 스타일(이름$7)을 보지 않았고, DIMASZ 0을 2.5로, 재지정 DIMLDRBLK 핸들(341)을 이름으로만 찾았다(그리기 `arrowAt`은 16진이면 블록
  지도). 고치기 전 7/10 실패(가드 셋은 같음) — 이제 그리기와 같은 판단·공용 `recordBlockMap`(시험 `tests/app/leaderexplode580.test.ts`). 치수(DIMENSION)는
  블록 없는 치수도 그리기가 편집과 같은 생성기(`generateDimensionGeometry` — `edit/dim/vars.ts`)로 그려 갈림 0, WBLOCK 지도(`edit/util/wblock.ts:191`)는 이미
  `recordBlockMap`(580차 grep).
- [x] 옛 지시선 분해의 남은 둘(581차 — 580차 다음 후보 ①②, 리드가 정함): ① 지시선 스타일이 표에 없으면 그리기는 STANDARD 스타일로(`render/build.ts:1996`)
  분해는 머리말 값만(`app/inquiry.ts:239` — LIST 등과 함께 쓰는 길이라 그대로 두고 분해 자리에서 그리기와 같은 차례 — STANDARD 자체, `STANDARD$7` 아님) ·
  ② 첫 선분 길이 0 지시선의 화살촉(그리기는 뺌 `build.ts:2199`, 분해는 방향 0으로 만듦 — 이제 같은 문턱 `seg > asz * 2 || seg > 1e-9`). 고치기 전 3/7 실패
  (가드 넷 — 표에 있는 스타일·부모 없이 하위 스타일만·STANDARD도 없음·첫 선분 1e-6은 같음), 시험 `tests/app/leaderexplode581.test.ts`.
- [ ] 다음 후보(580차 셈 ③ — 581차 셈, 고치지 않음): 블록 핸들을 레코드 표 이름 먼저 푸는 `edit/dim/vars.ts:20~21` `byHandle`(치수 재지정 — 블록 없는 치수도
  그리기가 편집 생성기 `generateDimensionGeometry`(`build.ts:2030`) → `rawDimVars` → `byHandle`로 그려 그리기·편집 갈림 0; 공용 `recordBlockMap`과 다른 것은
  정의 없는 레코드 이름을 내는 손상 파일 꼴뿐 — AutoCAD와 같은지 근거 없음)·`edit/assocarray/record.ts:28~33` `blockNameOfRecord`(연관 배열 원본이 정의 없는
  레코드면 고아 이름이 참이라 `edit/assocarray/read.ts:170·183·194`의 `|| commonBlock(refs)`로 넘어가지 않아 연관 배열로 알아보지 못함 — 읽은 손상 파일로만
  드는 꼴, 579차 꼴). 스플라인 지시선 첫 화살촉 방향 조각은 582차가 고침(아래 [x] 줄).
- [x] 스플라인 옛 지시선 분해의 첫 화살촉 방향(582차 — 581차 다음 후보 조각, 리드가 정함): 그리기는 맞춤 곡선 첫 표본 현(`render/build.ts:2177~2195`),
  분해(`edit/geom/explode.ts` `explodeLeader`)는 첫 두 맞춤점의 현이라 첫 구간이 굽으면 분해 뒤 화살촉이 그림과 다른 쪽(맞춤점 셋 약 18도·넷 약 28도).
  이제 분해가 곡선을 한 번 지어 SPLINE과 화살촉에 함께 쓰고 방향은 둘째 조정점 쪽(시작 접선 — 그리기 첫 현이 표본이 잘수록 다가가는 방향, 표본 한 칸
  각 안). 고치기 전 4/9 실패(가드 다섯 — 굵은 표본 둘·곧은 지시선·맞춤점 둘·첫 두 맞춤점 같음은 같음; 셈으로 넣은 3D z만 오르는 첫 현도 같은 고침으로
  같아짐), 시험 `tests/app/splineleader582.test.ts`.
- [x] 표에 없는 치수 스타일의 공차 분해·대칭 글 높이(585차 — 582차 다음 후보, 리드가 정함): 그리기(`render/build.ts:1322` TOLERANCE → `dimVars` 1996줄 —
  그 이름 ?? STANDARD, 공차는 셋째 인자가 없어 하위 스타일을 보지 않음)와 달리 분해(`edit/geom/explode.ts` `explodeTolerance`)·대칭의 읽을 수 있게 두기
  (`edit/geom/xtext.ts` `xformTolerance` — 공차 글 풀기 거울 꼴, XTEXT 명령은 없음)는 `app/inquiry.ts` `dimVars`(머리말 값)라 분해한 MTEXT 높이·틀 선과
  대칭한 공차의 자리가 그림과 달랐다. 이제 둘 다 새 `app/inquiry.ts` `drawnDimVars`(그리기와 같은 차례 — 581차 `explodeLeader` 자리 차례도 이것으로, 동작 같음)를
  쓴다. 고치기 전 3/7 실패(분해 높이 1 → 4 둘·대칭 삽입점 x −24.666667 → −38.666667; 가드 넷 — 표에 있는 스타일·부모와 하위가 다 있음·STANDARD도 없음의
  분해·대칭은 같음), 시험 `tests/app/tolstyle585.test.ts`. 다중 지시선 스플라인 첫 화살촉 조각은 583차가 고침(아래 [x] 줄). 새로 만드는 명령(현재 스타일)·
  치수 생성기 길(`rawDimVars` — 그리기도 같은 생성기)은 갈림 아님.
- [ ] 다음 후보(585차 (나) 셈, 고치지 않음): `app/inquiry` `dimVars`(머리말 값만)를 가져다 쓰는 파일은 고치기 전 둘(`explode.ts:36`·`xtext.ts:9`)뿐이고
  이제 0(둘 다 `drawnDimVars`). 같은 파일 안 `dimDisplayText`(LIST `inquiry.ts:566`·특성 팔레트 `ui/palettes.ts:905`·`edit/geom/xannot.ts:153~154`)는 치수
  글 — 블록 없는 치수 그리기도 생성기 `rawDimVars`(`edit/dim/vars.ts:133` — 하위 스타일 ?? 그 이름, STANDARD 물러남 없음)라 같은 차례. 다른 점은 빈 스타일
  이름뿐(`rawDimVars`는 `|| 'Standard'`, `inquiry.ts:239`는 빈 이름 그대로 찾아 머리말 값) — 읽기가 빈 이름을 남기는지·사용자에게 보이는지 모름(셈만).
- [x] 공차 분해의 틀·여백·글 자리(586차 — 585차 셈, 리드가 정함): 그리기(`render/build.ts:1318~1343` → `edit/annot/tolerance.ts:315` `toleranceLayout` —
  여백 DIMGAP × DIMSCALE, 칸마다 틀·GDT 기호 선·칸마다 글)와 달리 분해(`edit/geom/explode.ts` `explodeTolerance`)는 글 전체를 두른 상자 하나(여백 글 높이
  × 0.5 — DIMGAP 안 봄)와 MTEXT 하나라, DIMGAP = 글 높이 × 0.5인 대조까지 틀·글 자리·기호가 그림과 달랐다(한 줄 공차 LINE 4 / 그림 선분 38). 이제 분해도
  같은 도우미를 같은 값으로 불러 획마다 LINE·글마다 MTEXT. 고치기 전 4/4 실패(DIMGAP 0.625·1.25·여러 줄·음수와 0), 시험 `tests/app/tolgap586.test.ts`,
  옛 값 시험 `tests/edit/explode.test.ts` LINE 수 4 → 34.
- [ ] 다음 후보(586차 (나) 셈, 고치지 않음): `dimStyles.get(tableKey(` 30줄 가운데 그림 값과 갈릴 수 있는 자리는 TOLERANCE 명령 미리보기 하나 —
  `app/annot2-misc.ts:208~220` `toleranceEntities`는 생성기 `dimVars`(`edit/dim/vars.ts:283` — 하위 ?? 그 이름, STANDARD 물러남 없음, DIMTXT 기본 0.18, 글 스타일
  고정 높이가 있으면 그것)로 글 높이·여백을 골라, $DIMSTYLE이 표에 없거나 DIMTXSTY가 고정 높이면 끌기 미리보기 틀이 놓인 뒤 그림(그 이름 ?? STANDARD·기본 2.5·
  고정 높이 안 봄)과 다를 수 있다(시험 안 함; 고정 높이 쪽은 어느 것이 AutoCAD와 같은지 판단이 섞임). 나머지(이름 맞춤·-DIMSTYLE 알림·관리자 상자·쓰기·
  생성기·주석 여부)는 그림 값 갈림 아님.
- [x] 여러 줄(MLINE) 분해의 끊기·마구리·연결부·스타일(587차 — 작업자가 고름, 578~586차 꼴): 그리기(`render/build.ts:2667~2693` — 스타일은 핸들 먼저
  2669, 그림은 `edit/mline/draw.ts` `mlineDrawing`)와 달리 분해(`edit/geom/explode.ts` `explodeMLine`)는 요소 첫 매개변수만 이은 선과 요소 번호 첫·끝 사각
  마구리만 내고(끊기·객체 플래그 4·8·호 마구리·연결부 무시) 스타일은 핸들이나 이름이 맞는 마지막 객체라, MLEDIT로 끊은 틈이 분해 뒤 이어지고 호 마구리·
  연결부가 사라졌다. 이제 같은 차례·같은 도우미(반원 마구리는 ARC, 자연 +Z가 아니면 그 OCS 평면에서). 고치기 전 5/7 실패(대조 둘 — 끊기 없는 꼴·세운
  평면 3D 점 — 같음), 시험 `tests/app/mlineexplode587.test.ts`.
- [ ] 다음 후보(587차 후보 표, 셈 안 함 — 고치지 않음): 해치 분해(`edit/geom/explode.ts:134` `explodeHatch(e)` — 문서를 받지 않음)가 그리기
  (`render/build.ts:1268` `this.hatch(e, ctx)`)가 쓰는 도면 값을 못 쓰는지 · MTEXT 분해(`explode.ts:132`, `edit/geom/xtext.ts` `metrics`)의 줄 간격·감싸기가
  그리기 `mtext`와 같은지 · 블록 없는 치수 분해(`explode.ts:109`)가 그리기 `dimension`과 같은지 · 기운 다중선(돌출 방향 +Z 아님)의 호 마구리(분해는 그 평면의
  참 호, 그리기는 평면도 반원 — 그리기 쪽 근사). 뺀 것: 원호 정렬 문자(그리기는 고치지 않은 원본이면 프록시 그림 — 분해를 프록시로 할지는 판단 거리)·폴리선
  폭(AutoCAD EXPLODE도 폭을 버림)·REGION·3DSOLID·BODY·MESH.
  608차 셈(진짜 EXPLODE — 분해 전·뒤 장면 견줌): 해치·MTEXT 줄 간격·감싸기는 0(같음 — 가드), 블록 없는 치수는 고침(아래 608차 줄). 기운 다중선 호
  마구리는 셈 안 함(그리기 쪽 근사 — 고치려면 그리기를 바꿔야 함).
- [x] MTEXT 분해의 줄 나눔·줄 자리·글·높이(588차 — 작업자가 고름, 587차 다음 후보 조각): 그리기(`render/build.ts:1752~1770` → `text/layout.ts`
  `layoutMText` — 높이 `drawnTextHeight`, `parseMText`, 빈칸 또는 한글·한자 뒤에서 끊는 줄 나누기, 문단 정렬·들여쓰기·줄 간격·단)와 달리 분해
  (`edit/geom/explode.ts` `mtextToTexts`)는 서식을 지운 글(`app/inquiry.ts` `plainText`)을 빈칸에서만 나누고 부착점 열로 자리를 따로 지어, 폭 있는 한글
  여러 줄이 한 줄로·문단 가운데 정렬(`\pxqc;`)이 왼쪽으로·`\~` 빈칸이 사라지고·높이 0은 2.5였다. 이제 `layoutMText`의 선택 칸 `textLines`(그리기 길은
  주지 않음)로 받은 줄마다 TEXT. 고치기 전 4/6 실패(대조 둘 — 서식 없는 두 문단·가운데 부착 세 문단 — 같음), 시험 `tests/app/mtextexplode588.test.ts`.
- [ ] 다음 후보(588차 셈 — 고치지 않음): MTEXT 분해의 줄 안 서식 조각(`\H` 높이·`\f` 글꼴·`\C` 색 — AutoCAD EXPLODE는 서식 조각마다 TEXT, 지금은 줄마다
  TEXT 하나·기본 높이; 높이·색·폭 비율·기울기·세로 정렬은 589차가 고침 — 아래 [x] 줄, 글꼴·쌓기는 아래 589차 다음 후보 줄)·양쪽 정렬(4) 줄의 빈칸 늘림·
  R2000~R2013 꼴 확장 자료 단(그리기 `columnWrapWidth`는 Builder 안)·쌓기 글 꼴(위/아래 글로). 해치
  분해는 보통 HATCH가 그리기와 같은 도우미(`render/hatch.ts:127` `hatchLoops` = `islandLoops(hatchRings)`)라 갈림 없음 — 단색 아닌 MPOLYGON만 그리기는
  경계선(+ 채움 색)·무늬 없음(`render/build.ts:2362~2374`), 분해는 무늬 선만이라 갈리는데 무엇을 내야 하는지(AutoCAD Map 분해 결과) 근거가 없어 판단 거리.
  블록 없는 치수 분해(`edit/geom/explode.ts` DIMENSION 갈래)는 틀린 그림이 아니라 「분해할 수 없음」 알림(기능 빈틈).
- [x] MTEXT 분해의 줄 안 서식 조각 — 높이·폭 비율·기울기·색·세로 정렬(589차 — 588차 다음 후보 조각, 리드가 정함): 그리기(`text/layout.ts` `layoutMText` —
  `glyphItem` 높이 h × `\H` 배율·폭 × `\W`, `emitItem` 기울기 스타일 + `\Q`·글리프 색 `\C`·`\c`(BYBLOCK은 그 객체 색 — `render/build.ts` `colorSpec`),
  `\A`는 줄 높이 안 기준선)와 달리 588차 분해(`edit/geom/explode.ts` `mtextToTexts`)는 줄마다 TEXT 하나(스타일 서식·MTEXT 색)였다. 이제 `textLines` 줄마다
  `runs`(서식이 바뀌는 자리에서 나눈 조각)를 받아 조각마다 그 서식의 TEXT(조각 하나인 줄은 588차 그대로). 고치기 전 6/8 실패(대조 둘 — 서식 없는 줄·
  단선 엔진의 `\f` 글꼴 조각 — 같음), 시험 `tests/app/mtextruns589.test.ts`.
- [ ] 다음 후보(589차 셈 — 고치지 않음): MTEXT 분해의 글꼴 조각(`\f`·`\F` — TEXT는 문자 스타일 글꼴만이라 조각마다 새 문자 스타일을 만들어야 함; 단선
  엔진 시험에선 갈림 0, 실제 윤곽 글꼴에서만 — 실기)·굵게/기울임·자간(`\T` — TEXT 칸 없음)·밑줄/윗줄/취소선(`%%u` 꼴로 바꿀지 — 590차 셈은 아래 590차
  다음 후보 줄). 글꼴 조각·굵게/기울임·자간 — **결정(12-10 — 그대로: AutoCAD 원칙 — 문장 없음; 671차 — 아래 591차 다음 후보 줄 끝 덧말)**. 쌓기 글(`\S` — 590차가 고침, 아래 [x] 줄): 그리기
  (`text/layout.ts` 쌓기 항목 — 위·아래 글 0.7배 높이, `/`는 위·아래와 가로 분수선, `#`은 옆으로·사선, `^`은 선 없음)와 달리 분해는 `위/아래` 한 줄 글
  (제 높이·분수선 대신 `/` 글자, `^`도 `/`)이라 그림과 다르고 같은 조각에서 쌓기 뒤 글자가 쌓기 폭과 글 폭의 차만큼 밀림 — 쌓기 항목을 제 조각으로
  떼어 위·아래 TEXT(0.7배)와 LINE(분수선·사선)으로.
- [x] MTEXT 분해의 쌓기 글(`\S` 분수선 `/`·사선 `#`·공차 꼴 `^`)(590차 — 589차 다음 후보 조각, 리드가 정함): 그리기(`text/layout.ts` `layoutMText` 쌓기
  항목 — 위·아래 글리프 0.7배, `/`·`^`는 위 글을 항목 폭 가운데 기준선 + 0.55h·아래 글을 기준선 − 0.4h에, `/`만 분수선 기준선 + 0.42h, `#`은 위 글·사선·
  아래 글을 옆으로)와 달리 589차 분해(`edit/geom/explode.ts` `mtextToTexts`)는 `위/아래` 한 TEXT(제 높이·`/` 글자·선 없음)라 같은 조각의 뒤 글자도 밀렸다.
  이제 `textLines` 줄의 `runs`에 쌓기를 위·아래 두 조각(그리기 자리·서식 높이 × 0.7)으로, 새 `lines` 칸에 선(그리기와 같은 값)을 넣어 분해가 TEXT 둘과
  LINE(색은 조각 색 — BYBLOCK이면 MTEXT 색)으로 짓는다(그리기 길 셈은 글자 그대로). 고치기 전 5/6 실패(대조 — 쌓기 없는 줄 — 같음), 시험
  `tests/app/mtextstack590.test.ts`.
- [x] 다음 후보(590차 셈 — 591차가 고침): MTEXT 분해의 밑줄 `\L`·윗줄 `\O`·취소선 `\K` — 그리기(`text/layout.ts` 줄 고리 끝 `deco` — 조각 자리 x0..x1에
  밑줄 기준선 − 0.2h·윗줄 기준선 + 줄 높이 × 1.2·취소선 기준선 + 줄 높이 × 0.5, 조각 색)는 선으로 긋는데 분해는 선 칸이 없어 분해 뒤 선이 사라짐. 590차
  `textLines` `lines` 칸에 같은 선을 넣으면 쌓기 선처럼 LINE으로 낼 수 있는 꼴(TEXT 제어 코드 `%%u`·`%%o`에는 취소선이 없음).
  591차(리드가 정함): 장식 고리가 그리기 선을 같은 값·차례로 긋고 `textLines`를 달라고 했을 때만 줄 `lines`에도 사본을 넣어 분해가 그림과 같은 끝점·색의
  LINE으로(항목마다 하나 — 그림과 같음). 줄 끝 빈칸·빈칸만인 줄은 그림도 선이 없어 분해도 0. 고치기 전 8/9 실패(분해 쪽 일곱 + 빈칸만인 줄은 그림도 0이라
  가드로 바꿈; 대조·줄 끝 빈칸 같음), 시험 `tests/app/mtextdeco591.test.ts`.
- [ ] 다음 후보(591차 셈 — 고치지 않음): MTEXT 분해 갈래(588~591)에서 아직 그림과 다른 것 — ① 확장 자료 단(R2000~R2013 꼴 여러 단 문자): 그리기
  (`render/build.ts` `mtext`)는 `columnWrapWidth`(단 폭)로 줄을 나누는데 분해(`edit/geom/explode.ts` `mtextToTexts`)는 `e.width`(전체 폭)를 배치에 줘 줄
  나눔이 그림과 다를 수 있음 — 같은 도우미로 맞추는 꼴(**592차가 고침 — 아래 [x] 줄**) ② 양쪽 정렬(4)의 빈칸 늘림(`text/layout.ts` `spaceExtra`): 조각 폭엔
  들지만 TEXT 글은 빈칸 하나라 분해 뒤 낱말 자리가 당겨짐 — 늘린 빈칸 자리에서 조각을 나누는 꼴(592차 셈 — 사용자 결정 거리, 아래 줄) ③ 자간 `\T`(글리프 폭 × tracking —
  TEXT 칸 없음; 글자마다 TEXT로 나눌지 판단 — 결정 거리) ④ 배경 채움(`backgroundFlags` 1·2)·⑤ 테두리(16): 그리기 배치는 `background` 상자·`frame`을 내는데
  분해는 배치에 그 칸을 주지 않아 버림 — 무엇으로 낼지(WIPEOUT·SOLID·LINE)와 AutoCAD EXPLODE가 남기는지 모름(결정 거리). 글꼴 조각은 589차부터 결정 거리.
  — **결정(12-10 — 그대로, 671차 적음 — 앱 코드 0)**: AutoCAD EXPLODE 도움말 Multiline Text 「Explodes into text objects.」(같은 쪽 2D Polyline
  「Discards any associated width or tangent information.」 — 분해 결과 객체가 못 담는 특성은 그림이 바뀌어도 버림). ④ 배경 채움은 AutoCAD도 잃음(「A background
  mask can only be applied to multiline text objects」), ②·③·⑤·글꼴 조각은 AutoCAD 원칙 — 문장 없음(TEXT는 늘린 빈칸·자간·테두리(MTEXT 특성 「Text Frame」)·
  조각 글꼴을 못 담음 — 낱말·글자마다 나누거나 WIPEOUT·선·새 문자 스타일을 만든다는 문장 없음). 지금 분해는 줄·서식 조각마다 TEXT만이라 같음 — 가드
  `tests/app/mtextexplodeloss671.test.ts`.
- [x] 확장 자료 단 MTEXT 분해의 줄 나눔 폭(592차 — 591차 다음 후보 ①, 리드가 정함): 그리기(`render/build.ts` `mtext` — `columnWrapWidth`: 첫 단은 제
  단 정보의 단 폭, 다른 단은 첫 단의 단 폭(`memberColumnWidths`))는 단 폭으로 줄을 나누는데 분해(`edit/geom/explode.ts` `mtextToTexts`)는 41(AutoCAD가
  다른 단에 쓰는 전체 폭)로 나눠 긴 글의 줄 나눔·줄 자리가 그림과 달랐다. 이제 분해도 같은 도우미·같은 차례(`columnWrapWidth(…) ?? 41`)로 폭을 준다.
  고치기 전 3/6 실패(3단 묶음·수동 높이 2단·단 정보만 단 수 2; 대조 — 단 없음·R2018 `columns` 칸 — 와 가드 단 수 1은 같음), 시험 `tests/app/mtextcolwrap592.test.ts`.
- [ ] 다음 후보(592차 셈 — 고치지 않음, **사용자 결정**): MTEXT 분해의 양쪽 정렬(4) 빈칸 늘림 — TEXT 맞춤(맞춤·정렬)은 글자 폭을 늘려 그림(빈칸만
  늘림)과 달라 TEXT 한 줄로는 못 나타냄. 배치 엔진 조각 고리(`text/layout.ts` 조각 열쇠 둘레)에서 늘린 빈칸 뒤 조각을 끊으면 낱말마다 왼쪽 맞춤 TEXT로
  그림과 같아지나, 양쪽 정렬 줄마다 TEXT 수가 1 → 빈칸 수 + 1로 늘고(편집하면 낱말이 따로 움직임) AutoCAD EXPLODE가 어떻게 내는지 근거가 없음 —
  그림 맞춤과 줄 하나 TEXT 편집성 사이 판단(결정 거리). — **결정(12-10 — 그대로: AutoCAD 원칙 — 문장 없음 — 줄마다 TEXT 하나, 늘린 빈칸은 버림;
  671차 — 위 591차 다음 후보 줄 끝 덧말)**.
- [x] 배율 있는 블록 참조 분해·MTEXT 축척의 글 안 절대 높이(594차 — 작업자가 고름, 578~592차 꼴을 다른 편집 명령으로): 그리기는 블록 내용을 참조
  행렬로 그려 `\H5;`(x 없는 절대 높이 — `text/mtext.ts`) 조각도 함께 커지는데, 분해(`explodeInsert` → `mapBlockContents` → `transformEntity` →
  `edit/geom/xtext.ts` `xformMText`)는 높이·폭·단만 바꾸고 글은 그대로라 분해 뒤 그 조각이 옛 높이로 남았다. 이제 `xformMText`가 높이 배율(≠ 1)로
  글 안 절대 높이 코드만 바꿈(상대 `x`·이스케이프·다른 코드 그대로). 같은 함수의 SCALE·배열·정렬 축척도 그림 축척과 같아짐. 고치기 전 4/7 실패(대조 둘 —
  코드 없음·상대 `\H2x;` — 와 가드 이스케이프 `\\H5;`는 같음), 시험 `tests/app/mtextheight594.test.ts`. 후보 표에서 코드 셈 0: 다중선 대칭·축척,
  해치 그라데이션 각, 옛 지시선 걸이선. 판단 섞임으로 뺌: 블록 없는 치수·생성 화살촉 크기(889줄 근처), 글 대칭(MIRRTEXT), 해치 무늬 대칭(MIRRHATCH),
  선 종류 축척(SCALE이 LTSCALE을 바꾸지 않음), 뷰포트 회전.
- [x] 다음 후보(594차 셈 — 595차에 고침, 리드가 정함): 다중 지시선(MLEADER) 글 내용의 글 안 절대 높이 — `edit/geom/xannot.ts` `xformMLeader`는 글 높이(`textHeight`)만
  × s하고 글(`text.text`)의 `\H5;`는 그대로라 축척·블록 분해 뒤 그 조각이 그림과 달랐다(배율 2 블록 분해 A 자리 y 23 ↔ 그림 18). 이제 594차
  `scaleInlineHeights`(`xtext.ts` — 내보내기만 더함)로 문맥 글 높이와 같은 배율 s를 글 안 절대 높이에도(배율 1·회전·상대 `\H2x;` 그대로). 고치기 전 3/7 실패
  (대조 넷 — 코드 없음·배율 1·상대·회전만 — 는 같음), 시험 `tests/app/mlheight595.test.ts`. 위험 한 줄: AutoCAD SCALE이 글 안 `\H`를 바꾸는지 공식 설명서
  근거 없음(594차 — 분해와 같은 변환 꼴로 맞춤, 추론).
- [x] 표 칸 글(`ACAD_TABLE` 칸 MTEXT)의 글 안 절대 높이 — 셈만(595차 (나), 코드로): 그리기(`render/build.ts` 1346~1353)는 표 블록 내용을 표 배율 든 참조
  행렬로 그리고, 분해(`edit/geom/explode.ts` 121~129)·대칭 갈래(`xannot.ts` `xformTable` 435)는 블록 내용을 594차 `xformMText` 길로, 축척·회전(409~414)은
  표 배율만 바꿔 그리기가 함께 키우므로 이미 같다 — 고칠 것 없음. 남은 MTEXT 꼴 글: 치수 문자 재정의(`DIMENSION` 글)의 `\H`를 축척하면 — AutoCAD 연관
  치수는 글 높이를 스타일 값으로 다시 짓는 판단이 섞임(결정 거리, 셈 안 함).
- [x] 늘이기(STRETCH) 해치 경계의 원호 조각(596차 — 작업자가 고름, 594차 꼴을 아직 안 본 편집 명령으로): 원호 객체(`edit/geom/stretch.ts` ARC 갈래)는 안의
  끝점을 옮기고 현의 높이를 지키는데 해치(`stretchHatch`)는 원호 조각을 중심이 안일 때만 옮겨, 끝점만 든 창에서 채움이 경계에서 떨어졌다(얕은 원호 해치 원호
  중심 x −20 ↔ 경계 원호 −15). 이제 잡는 점을 두 끝으로, 늘이기를 원호 객체 규칙으로(한 바퀴 원은 중심, 타원은 그대로). 고치기 전 2/4 실패(대조 둘 —
  중심도 창 안인 반원·한 바퀴 원 섬 — 는 같음), 시험 `tests/app/hatcharcstretch596.test.ts`. 후보 표에서 코드 셈 0: 치수 늘이기의 기본 자리 글·간격 띄우기·
  자르기의 −Z 원호·블록 참조 속성. 위험 한 줄: 기운 돌출 해치는 해치 평면(OCS)에서 셈(원호 객체는 평면도 원호로 다시 지음).
- [ ] 다음 후보(596차 셈, 고치지 않음): ① 늘이기 다중 지시선(`stretch.ts` MULTILEADER 갈래) — 글 기준점만 창 안이면 글은 옮고 걸이선 끝(`lastLeaderPoint`)은
  제자리라 걸이선이 글에서 떨어짐. AutoCAD가 이때 걸이선을 글에 붙여 옮기는지 근거 없음(그립 끌기와 다름) → 판단 섞임, 결정 거리. ② 연관 해치를 경계와 함께
  늘이면 해치가 제 규칙으로 늘고 연관이 끊김(`stretchHatch` 연관 거짓, `app/modify.ts` 연관 다시 짓기는 같은 편집에서 바뀐 해치를 건너뜀) — AutoCAD는
  경계와 함께 늘인 연관 해치를 연관으로 두는지 공식 근거를 찾아야 함(결정 거리. 769차 덧말: 근거는 찾지 못했고, 늘어난 해치가 경계에 맞으면 연관을 지키기로 정함). ③ 해치 타원 조각은 중심 규칙 그대로(타원 객체도 중심 — 같음, 셈 안 함).
- [x] 늘이기(STRETCH) 해치 경계의 스플라인 조각(597차 — 작업자가 고름, 596차 꼴 넓힘): 스플라인 객체(`edit/geom/stretch.ts` `stretchSpline`)는 맞춤점이
  창 안이면 맞춤점을 옮기고 조정점을 다시 구하고(아니면 안의 조정점을 옮기고 맞춤 자료를 버림, 잡는 점 = 조정점 + 맞춤점), 해치(`stretchHatch`)는 조정점·
  맞춤점을 따로 옮기고 잡는 점은 맞춤점뿐이라, 그리기(둘 다 조정점으로 그림)에서 채움이 경계에서 떨어졌다(뽑은 점 119 ↔ 경계 141, 조정점만 든 창은
  해치 그대로). 이제 해치 스플라인 조각도 스플라인 객체 규칙으로(`stretchSplineEdge`). 고치기 전 3/4 실패(대조 — 조정점만 가진 스플라인 — 는 같음),
  시험 `tests/app/hatchsplinestretch597.test.ts`. 위험 한 줄: 해치 조각에 매듭 매개변수 비트가 없어 기본(현 길이)으로 다시 구함.
- [ ] 다음 후보(597차 후보 표, 셈 안 함 — 고치지 않음): ① 해치 폴리선 경로의 볼록 조각을 LWPOLYLINE 갈래(볼록도)와 같은 규칙으로 늘이는지 견줌. ② REGION·
  3DSOLID·BODY 늘이기(`stretch.ts` REGION 갈래) ↔ 같은 선택의 선·원호 — AutoCAD가 영역을 늘이는지 근거 먼저(판단 섞이면 결정 거리). ③ 자르기·연장·끊기
  뒤 연관 해치 다시 짓기(`app/modify.ts`)를 이 명령들이 부르는지. ④ 늘이기 다중선(`stretchMLine`) 마구리·이음 방향. ⑤ 해치 스플라인 조각을 다시 구할 때
  경계 스플라인의 70 매듭 매개변수 비트를 출처 객체에서 읽을지(연관 아닌 해치는 출처가 없음 — 판단 섞임, 결정 거리 쪽).
  598차 셈: ①③④는 코드로 0(아래 598차 줄) — ②·⑤만 남음.
- [x] 늘이기(STRETCH) 해치 폴리선 경로의 원호 출처 볼록 조각(598차 — 작업자가 고름, 597차 꼴 넓힘): 점 찍어 지은 해치(`edit/hatch/boundary.ts`
  `loopToPath`)는 선·원호 경계를 폴리선 경로(원호 = 볼록 조각)로 짓는데, 늘이기는 원호 객체를 현의 높이를 지켜 늘이고(`edit/geom/stretch.ts` ARC 갈래)
  해치 폴리선 경로는 볼록도를 그대로 둬(`stretchHatch`), 모깎기 모서리 경계를 한쪽만 늘이면 해치 모서리 호가 경계 원호와 갈렸다(호 중심 x 10.5 ↔ 8.4735).
  이제 두 끝이 경로 출처 원호 객체의 두 끝과 같은 볼록 조각은 원호 규칙(b' = b·c/c' — `sourceArcEnds`). 고치기 전 2/5 실패(대조 — 통째 이동·LWPOLYLINE
  출처·출처 없는 해치 — 는 같음), 시험 `tests/app/hatchbulgestretch598.test.ts`. 597차 다음 후보 ①(폴리선 경로 ↔ LWPOLYLINE — 둘 다 볼록도 그대로, 새 시험
  대조로 확인)·③(TRIM·EXTEND·BREAK 모두 `commitResults` → 연관 해치 다시 짓기)·④(`recomputeMLine`이 모든 꼭짓점 방향·마이터를 다시 구함)는 코드 셈 0.
- [ ] 다음 후보(598차 후보 표, 셈 안 함 — 고치지 않음): ① 원(CIRCLE)에서 지은 폴리선 경로(반원 볼록 조각 둘) — 원 객체는 중심(`keyPoints`)으로만 옮기는데
  해치 잡는 점은 둘레 꼭짓점이라, 창이 둘레 꼭짓점만 담으면 원은 그대로·해치는 일그러질 수 있음(599차가 고침). ② 180°를 넘어 볼록 조각 여럿으로 나뉜 원호(`loopToPath`
  440~447 — 두 끝 맞춤에 안 걸림)·경계 교차로 원호 일부만 쓴 조각. ③ 반대 꼴 — 폴리선에서 온 모서리 경로(`edgeData`)의 원호 모서리가 596차 원호 규칙(현의
  높이)을 받는지(폴리선 객체는 볼록도 그대로)(600차가 고침).
  599차 셈: ①은 고침(아래 599차 줄). ③은 코드로 1 — `stretchHatch` 모서리 경로 원호 갈래(`stretchArcEdge`)는 출처를 보지 않음(시험 안 함). ②는 셈 안 함.
- [x] 늘이기(STRETCH) 해치 폴리선 경로의 원 출처 한 바퀴(599차 — 작업자가 고름, 598차 다음 후보 ①): 점 찍어 지은 해치(`edit/hatch/boundary.ts`
  `loopToPath`)는 원 한 바퀴를 반원 볼록 조각 둘(꼭짓점은 둘레 위)로 짓는데, 늘이기는 원 객체를 중심이 창 안일 때만 통째 옮기고(`keyPoints` CIRCLE 갈래)
  해치 폴리선 경로는 창 안 꼭짓점만 옮겨, 창이 둘레 꼭짓점만 담으면 원은 그대로인데 해치 반원 하나가 끌려 원 밖으로 나왔다(호 중심 x 1.5 ↔ 원 0;
  꼭짓점 + 중심이면 1.5 ↔ 3). 이제 모든 조각이 볼록 조각이고 꼭짓점·조각 가운데 점이 모두 출처 원 위인 닫힌 경로는 원 규칙(`sourceCircleCenter` —
  중심이 창 안일 때만 통째). 고치기 전 2/7 실패(대조 — 자리 확인·통째·중심만·LWPOLYLINE 출처·출처 없는 해치 — 는 같음), 시험 `tests/app/hatchcirclestretch599.test.ts`.
- [ ] 다음 후보(599차, 셈 안 함 — 고치지 않음): ① 598차 다음 후보 ③(폴리선 출처 모서리 경로의 원호 모서리 — 코드 셈 1, 시험으로 세기 차례)(600차가 고침)·②(180° 넘는 원호
  여럿 조각·원호 일부 조각 — 일부 조각은 무엇이 맞는지 근거 약함, 판단 섞이면 결정 거리 쪽). ② 원 출처 경로만 든 해치를 창이 둘레 꼭짓점만 담으면 그림은
  그대로지만 해치가 늘인 것으로 쳐져 연관이 끊김(전과 같음 — 바뀐 것이 없으면 해치를 그대로 둘지는 판단 섞임, 결정 거리 쪽). ③ 걸침 다각형(CP)이 오목해
  두 꼭짓점은 담고 중심은 안 담으면 해치는 통째 이동(`transformEntity`)·원은 그대로 — 잡는 점에 원 중심을 넣어야 함(`hatchPoints`는 문서를 받지 않음)(601차가 고침).
  600차 셈: ①의 앞 조각은 고침(아래 600차 줄). ③은 코드 셈 1(599차 셈 그대로 — 시험 안 함, 한 차수 한 갈림이라 남김). ①의 뒷 조각·②는 판단 섞임으로 뺌.
- [x] 늘이기(STRETCH) 해치 모서리 경로의 폴리선 출처 원호 모서리(600차 — 작업자가 고름, 599차 다음 후보 ①의 앞 조각): 점 찍어 지은 해치는 고리에
  스플라인·타원이 있으면 모서리 경로로 짓고 폴리선(LWPOLYLINE·2D POLYLINE) 볼록 조각을 원호 모서리(출처에 폴리선 핸들 — `edit/hatch/curves.ts`
  `bulgeVerts`)로 넣는데, 늘이기는 폴리선 객체를 창 안 꼭짓점만 옮기고 볼록도를 그대로 두고 해치 원호 모서리는 596차 원호 규칙(현의 높이)으로 늘여,
  볼록 조각 한 끝만 담은 창에서 경계 폴리선 호와 해치 호가 갈렸다(호 중심 x 0 ↔ 4.375 · 7.4771 ↔ 7.75). 이제 두 끝·|볼록도|가 출처 폴리선 볼록 조각과
  같고 출처 원호 객체 두 끝과는 안 맞는 원호 모서리는 볼록도 그대로(`stretch.ts` `sourcePolyArcs`·`stretchArcEdge` `keepBulge`). 고치기 전 3/7 실패
  (대조 — 자리 확인·ARC 출처·통째·출처 없는 모서리 경로 — 는 같음), 시험 `tests/app/hatchpolyarcstretch600.test.ts`.
- [ ] 다음 후보(600차, 셈 안 함 — 고치지 않음): ① 599차 다음 후보 ③(오목한 걸침 다각형 — 원 출처 해치는 통째 이동·원은 그대로, 코드 셈 1·시험으로 세기
  차례)(601차가 고침). ② 해치 그립 늘이기(그립 편집이 늘이기 도우미를 쓰는지 — 596~600차 출처 규칙이 그립에서도 같은지, 셈 안 함).
  601차 셈: ①은 고침(아래 601차 줄). ②는 셈 안 함(그대로 남김 — 아래 601차 다음 후보 줄).
- [x] 늘이기(STRETCH) 오목한 걸침 폴리곤과 원 출처 해치 경로의 잡는 점(601차 — 작업자가 고름, 600차 다음 후보 ①): 점 찍어 지은 해치는 원 한 바퀴를
  반원 볼록 조각 둘의 폴리선 경로(꼭짓점 둘은 지름 양 끝)로 짓는데, 늘이기의 잡는 점(`keyPoints` → `hatchPoints`)은 그 둘레 꼭짓점 둘이고 원 객체는
  중심 하나라, 꼭짓점 둘은 담고 중심은 안 담은 오목한 CP에서 원은 그대로인데 해치만 통째 옮았다(해치 호 중심 (3,0) ↔ 원 (0,0); 사각 안 원 구멍 섬도 같음).
  이제 `hatchPoints`가 문서를 받아 출처 원 한 바퀴 경로(599차 `sourceCircleCenter`)는 중심 하나를 잡는 점으로(`stretchOne` → `keyPoints(e, doc)`).
  고치기 전 2/7 실패(대조 — 자리 확인·중심까지 담은 CP·꼭짓점 하나만·LWPOLYLINE 고리 출처·출처 없는 해치 — 는 같음), 시험 `tests/app/hatchcirclecpoly601.test.ts`.
- [ ] 다음 후보(601차, 셈 안 함 — 고치지 않음): ① 600차 다음 후보 ② 해치 그립 끌기(`app/modify.ts` 그립 신축이 고른 객체마다 `edit/geom/grips.ts`
  `gripMove`·`gripops.ts` `gripMoveMany`를 부름 — 해치 갈래가 늘이기 도우미·596~601차 출처 규칙을 쓰는지 코드로 먼저; AutoCAD 해치 그립 근거가 없으면
  경계 객체와 해치 그림이 어긋나는지만 세고 고칠지는 결정 거리 쪽).
  602차 셈: ②는 진짜 그립 편집으로 셈 — 고치지 않음(판단 섞임, 아래 602차 결정 거리 줄). ①은 600차 줄 ①이 601차에 고쳐지고 ②가 이 ②라 남은 것 없음.
- [ ] 결정 거리(602차 — 작업자가 고름, 601차 다음 후보 ②, 고치지 않음): 해치 그립 끌기. 연관 해치는 중심 그립만 내고(`edit/geom/grips.ts` `hatchGrips`)
  경계 객체를 끌면 다시 지어(`app/modify.ts` 연관 해치 `rebuildAssociative`) 따라가지만, 연관 아닌 해치(출처 없음 — 596~601차 출처 규칙을 쓸 근거가 없음)의
  꼭짓점 그립(`hatchGrip`)은 그 꼭짓점만 옮기고 볼록도를 그대로 둬, 같은 그립을 함께 끈 경계 객체와 그림이 갈린다. 진짜 GRIPEDIT 셈(고치기 전 — 다름 5 · 같음 3):
  (A) 원 + 원 꼴 해치, 지름 끝 (5,0) → (8,0): 원 중심 (0,0)·반지름 8 ↔ 해치 호 중심 (1.5,0)·반지름 6.5. (C) 선 셋 + 원호 ARC + 점 찍기 해치, 원호 끝
  (10,10) → (11,12): 원호(세 점 호) 중심 x 3 ↔ 해치 볼록 조각 중심 x 6. (E) 닫힌 LWPOLYLINE + 모서리 경로 해치(파일에서 읽은 꼴 — 선·원호·선·선), 원호 끝 =
  다음 선 시작 그립: 선 시작만 옮고 원호 끝은 그대로라 해치 고리가 끊김. (F) 선 끝 = 원호 시작 (10,0): 모서리 경로는 선 시작점만 그립이라 해치 그대로.
  (G) LWPOLYLINE 조각(중간) 그립: 해치에 조각 그립이 없어 그대로. 같음: 연관 해치(다시 짓기로 원을 따라감)·LWPOLYLINE과 폴리선 경로 해치(둘 다 볼록도
  그대로)·자리 확인(그립 목록). 근거: Autodesk 도움말 「To Reshape a Hatch Object」 — 연관 해치는 제어 그립 하나, 연관 아닌 해치는 경계 꼭짓점·조각
  그립(늘이기·꼭짓점 더하기·빼기·선 ↔ 호); 꼭짓점을 옮길 때 이웃 호를 어떻게 바꾸는지는 적혀 있지 않다. 정할 것: ① 이웃 호 규칙(볼록도 그대로 —
  지금 폴리선 경로·LWPOLYLINE 꼴 / 세 점 호 — 원호 객체 그립 꼴 / 현 높이 — 원호 STRETCH 꼴) ② 모서리 경로의 원호·타원·스플라인 끝 꼭짓점과 조각(중간)
  그립을 더할지(그립 id `p{k}.{i}` 차례가 바뀜). 추천: E(고리 끊김)가 가장 분명 — 같은 `hatchGrip`의 폴리선 경로 규칙(볼록도 그대로)을 모서리 경로 원호
  모서리에도 쓰면 LWPOLYLINE과 같아진다. 셈 시험은 어긋남을 굳히지 않게 커밋하지 않았다.
  **결정(12-10 — 그대로: AutoCAD도 연관 해치는 제어 그립 하나·경계는 경계 객체로)** — Autodesk 해치 공통 옵션 도움말 「When you select an associative
  hatch, a single, circular grip called the control grip is displayed.」·경계는 「can be modified only by changing its associated boundary objects」,
  비연관 해치는 「you modify the boundaries of the hatch object itself」(670차 확인). ①은 문장 없음 — 603차가 E를 LWPOLYLINE과 같은 볼록도 그대로로
  풀어 그대로. ②는 다름: AutoCAD 비연관 해치는 조각 그립(「a linear segment grip has an option to convert the segment to an arc, or to add a vertex」)이
  있고 앱 해치는 조각 그립 0(`hatchGrips`는 꼭짓점만 — LWPOLYLINE은 `m{i}`·`segmentGrip`) — 그립 id·다기능 메뉴가 바뀌는 큰 일이라 670차 줄 다음 후보.
  603차에 E만 고침(리드가 정함 — 볼록도 그대로): `hatchGrip` 모서리 경로 갈래가 앞 원호 모서리의 나아가는 끝이 끄는 꼭짓점이면 그 끝도 옮기고
  볼록도 그대로 다시 지음(`stretch.ts` `stretchArcEdge` keepBulge). 고치기 전 2/6 실패(반시계·시계), 시험 `tests/app/hatchgripedge603.test.ts`.
  앞 모서리가 타원·스플라인이면 고치지 않음(코드 셈 1 — 끝이 따라오지 않음). A·C·F·G는 그대로 결정 거리.
- [ ] 다음 후보(602차, 셈 안 함 — 고치지 않음): ① 위 결정 거리를 정하면 그 꼴로 `hatchGrip` 고침(E부터) ② 같은 다기능 그립의 이동·회전·축척·대칭
  모드(`app/modify.ts` 그립 모드 키워드)가 함께 고른 해치와 경계 객체를 같은 변환으로 옮기는지(605차가 고침).
  605차에 ② 셈·고침(작업자가 고름): 그립 모드는 명령과 같은 `transformAll`·`commitResults(…, { transform })`이라 객체 종류마다 갈리는 자리 0(이동·축척 참조·
  대칭·기준점 B·복사 C·점 회전 대조 — 선·원·원호 그림 같음). 갈린 것은 회전 모드 숫자 각도 풀이(세계 X축 도 그대로 ↔ ROTATE `askAngle` 도면 단위) —
  ROTATE와 같은 셈으로 고침(고치기 전 3/10 실패 — ANGDIR 1 회전 각도·ANGBASE 90 참조 각도·ANGDIR 1 새 각도), 시험 `tests/app/griprotate605.test.ts`.
- [ ] 결정 거리(605차): 구속이 있는 도면에서 그립 대칭·복사(`'GRIP'` — `app/constraints-hook.ts` `MAINTAIN_LABELS`에 있음 → 구속 지킴)와
  MIRROR·COPY(표에 없음 → 구속 풂)가 다르게 다룬다(코드 셈 1 — 시험 안 함). 대칭·복사에서 구속을 지킬지 풀지 AutoCAD 근거가 없어 고르지 않음.
- [x] 다음 후보(605차, 셈 안 함 — 고치지 않음): ① 그립 이동·대칭 모드의 숫자(직접 거리 입력) — GRIPEDIT은 신축·회전·축척 숫자만 받고 이동·대칭 숫자는
  버림(코드 셈 — `app/modify.ts` 회전 모드 숫자 갈래 둘레) ② 그립 축척 참조(R)의 새 길이에 SCALE의 「점(P)」(두 점 거리) 키워드가 없음(코드 셈).
  606차에 셈(작업자가 고름 — ROADMAP 맞추기): ①은 셈 0 — 이동·대칭 물음은 `preferNumber` 거짓이라 앱(`app/app.ts` `parsePoint`)이 숫자를 핫 그립에서
  커서 쪽 직접 거리 점으로 바꿔 점 갈래로 넘긴다(605차 셈은 글 갈래만 봄). 고치기 전 코드로 그립 이동 숫자 ↔ MOVE·그립 대칭 숫자 ↔ MIRROR와 둘레
  (기준점 B 뒤 숫자 ↔ MOVE·복사 C 뒤 숫자 ↔ COPY·복사 둘 뒤 U ↔ COPY U)가 모두 같은 그림 — 가드 `tests/app/gripdist606.test.ts`(6/6). 근거: 도움말
  "Direct Distance Entry"(점 물음 어디서나)·"Just Grip It!"(그립 점은 좌표 입력도). ②는 아래 결정 거리(606차)로.
- [ ] 결정 거리(606차): 그립 축척·회전 모드 참조(R) 뒤 새 길이·새 각도에 SCALE·ROTATE의 「점(P)」(두 점) 키워드가 없음 — 그립 쪽은 P를 치면 숫자가 아닌
  글이라 말없이 다시 묻는다(코드 셈 — `app/modify.ts` GRIPEDIT 글 갈래, 시험 안 함). Autodesk 도움말은 SCALE·ROTATE 명령의 「점」만 말하고 그립 모드
  참조에 「점」이 있다는 근거를 찾지 못해 더하지 않음.
- [x] 다음 후보(606차, 셈 안 함 — 고치지 않음): ① 그립 축척 모드 숫자 0·음수는 말없이 다시 묻는데 SCALE은 알림을 내는지(코드 셈 — `askPositive` 둘레)
  ② 그립 모드 물음을 동적 입력(DYN 켬 — `dynRelative`·`dyn.resolve`)으로 칠 때 숫자·좌표가 같은 명령과 같은지(606차 가드는 DYN 끔으로만 봄).
  607차에 셈(작업자가 고름): ②는 셈 0 — 그립과 같은 명령이 같은 `app/app.ts` 입력 갈래(잠근 칸 → 수 → `dynRelative`)를 지나고 물음 기준점만 다르다(그립 = 핫 그립).
  고치기 전 코드로 DYN 켬 그립 이동·회전·축척·대칭 좌표 글·이동·회전·축척 숫자·이동 잠근 칸 ↔ MOVE·ROTATE·SCALE·MIRROR, 신축 DYN 상대 ↔ DYN 끔 절대가 모두
  같은 그림(회전·축척 물음은 수를 먼저 받아 DYN 칸 없음 — 두 길 모두). ①은 셈 2(알림만 — 그림 같음): 그립 축척 0·음수·기준점 위 점에 SCALE과 같은
  「0보다 큰 값을 입력하십시오.」를 내고 다시 묻게 고침(고치기 전 2/12 실패), 시험 `tests/app/gripdyn607.test.ts`.
- [ ] 다음 후보(607차, 셈 안 함 — 고치지 않음): 그립 모드의 다른 잘못된 입력도 같은 명령과 알림이 갈림(그림 같음 — 코드 셈) — ① 그립 회전 모드에서
  수를 먼저 받는 갈래로 온 글을 각도로 못 읽으면(`angNum` null) 말없이 다시 묻는데 ROTATE(`askAngle`)는 「각도(도)를 입력하거나 점을 지정하십시오.」 ② 그립 대칭 모드 둘째 점이 핫 그립과 같으면
  말없이 다시 묻는데 MIRROR는 「두 점이 같습니다.」 뒤 명령 끝(흐름도 갈림 — 끝낼지 다시 물을지 근거 먼저).
- [x] 치수 블록이 없는 치수의 분해(608차 — 작업자가 고름, 587차 다음 후보 줄): 그리기(`render/build.ts` `dimension`)는 블록이 없거나 비면 치수를 만들 때와
  같은 생성기(`edit/dim/generate.ts` `generateDimensionGeometry`)로 지어 그리는데, 분해(`edit/geom/explode.ts` DIMENSION 갈래)는 「분해할 수 없음」이었다.
  이제 같은 생성기로 지은 객체를 블록 갈래와 같은 `mapBlockContents`로 내고(옮김은 그리기처럼 OCS·글 고도만), 도면에 없는 기본 화살촉 블록은 결과 블록으로.
  고치기 전 3/10 실패(가드 일곱 — 해치 넷·MTEXT 줄 간격 둘·블록 있는 치수 — 는 같음), 시험 `tests/app/explodedraw608.test.ts`.
- [ ] 다음 후보(608차, 셈 안 함 — 고치지 않음): ① 블록 없는 치수 분해의 정의점 POINT는 도면에 없는 정의점 도면층(Defpoints)을 가리킬 수 있음 — 치수 명령
  (`app/dimcmds.ts` `dimensionBlockOps`)은 도면층을 만들지만 편집 결과(`EditResult`)에 도면층 칸이 없음(코드 셈). ② 해치 분해 선이 객체 선 종류를 물려받아
  (`lineFrom`) 점선 도면층이면 분해 뒤 대시가 생길 수 있음 — 그리기는 무늬 선에 선 종류를 쓰지 않음(코드 셈, 시험 안 함; AutoCAD가 분해한 무늬 선에 어떤
  선 종류를 주는지 근거 먼저 — 없으면 결정 거리).
  609차에 ①만 고침(작업자가 고름 — 아래 [x] 줄). ②는 AutoCAD 공식 근거(분해한 무늬 선의 선 종류)를 찾지 못해 결정 거리로 둠(셈하지 않음).
- [x] 블록 없는 치수 분해의 정의점 도면층(609차 — 작업자가 고름, 608차 다음 후보 ①): 분해가 생성기의 정의점 POINT를 정의점 도면층(Defpoints)에 놓으면서
  그 도면층을 만들지 않아, Defpoints 없는 도면에서 분해 뒤 객체가 도면층 표에 없는 이름을 가리켰다(DXF 다시 읽기도 그대로, DWG는 쓰기가 만든 도면층이
  「플롯 = 예」). 이제 치수 명령의 도면층 만들기를 `app/dimcmds.ts` `defpointsLayerOps`로 함께 쓰고, 분해 결과의 선택 칸 `EditResult.defpointsLayer`를
  편집 적용(`app/modify.ts` `planResults`)이 받아 더하기보다 먼저 도면층 작업을 넣는다. 고치기 전 3/7 실패(되돌리기 가드·Defpoints 있는 도면·블록 있는
  치수·치수 명령 길은 같음), 시험 `tests/app/defpoints609.test.ts`.
- [x] 다음 후보(609차, 셈 안 함 — 고치지 않음): 주석 축척 편집이 치수를 다시 지을 때(`edit/annoscale/edit.ts` `regenerateDimension`)도 생성기 결과의
  화살촉 블록만 작업으로 만들고 정의점 도면층(`defpointsLayer`)은 만들지 않음 — 블록 없는 주석 치수가 Defpoints 없는 도면에 있을 때 같은 꼴일 수 있음
  (코드 셈, 시험 안 함; 편집 층 `env.alloc` 길이라 앱 도우미를 그대로 못 씀).
  610차가 고침(작업자가 고름 — 아래 [x] 줄).
- [x] 주석 축척 편집이 다시 지은 치수 그림의 정의점 도면층(610차 — 작업자가 고름, 609차 다음 후보): `-OBJECTSCALE`·`AIOBJECTSCALEADD`로 축척을 더하면
  새 `*D` 그림의 정의점 POINT가 Defpoints 없는 도면에서 도면층 표에 없는 이름을 가리켰다(DXF 다시 읽기도 그대로, DWG는 쓰기가 만든 도면층이 「플롯 = 예」).
  이제 도면층 꼴을 `edit/dim/generate.ts` `defpointsLayerDef` 한 곳에 두고 치수 명령·분해(`app/dimcmds.ts` `defpointsLayerOps`)와 `regenerateDimension`이
  함께 쓴다(같은 편집 작업에 있으면 건너뜀). 생성기 결과를 쓰는 다른 길(주석 표현·치수 만들기 도우미·미리보기)은 도면에 넣지 않아 셈 밖.
  고치기 전 4/7 실패(되돌리기 가드·Defpoints 있는 도면·도면에 없는 `_DOT` 화살촉 블록은 같음), 시험 `tests/app/annodefpoints610.test.ts`.
- [x] 다음 후보(610차, 셈 안 함 — 고치지 않음): 주석 스타일 치수를 만들 때의 확정 고리(`app/annoscale-core.ts` `makeAnnotative(…, { creating: true })`)는
  명령이 만든 작업(`dimensionBlockOps`)과 다른 배열이라 같은 편집에 화살촉 블록·정의점 도면층 작업이 둘 생길 수 있음 — 도면층은 세션이 같은 열쇠를
  다시 써(`edit/session.ts` `layer` 작업) 표·저장 결과는 같을 것, 화살촉 블록은 먼저 만든 정의의 핸들이 남는지 셈 거리(코드 셈, 시험 안 함).
  611차가 고침(작업자가 고름 — 아래 [x] 줄; 도면층은 결과가 같아 가드만).
- [x] 주석 치수 스타일 치수·MATCHPROP의 화살촉 블록 작업 겹침(611차 — 작업자가 고름, 610차 다음 후보): 진짜 DIMLINEAR(주석 치수 스타일·도면에 없는
  `_DOT`)의 확정 고리와 MATCHPROP(주석 치수 → 보통 치수 둘)이 `regenerateDimension`에서 명령·앞 대상이 만든 화살촉 블록 작업을 또 만들어, 앞 정의
  객체의 핸들이 객체 색인에 남았다(도면 속성 「객체 수」 14 ↔ 저장 뒤 다시 읽기 12, 다시 실행 뒤에도). 이제 같은 편집의 블록 이름 모음(`env.taken`)을
  화살촉 블록에도 보고 만든 열쇠를 적는다. 정의점 도면층 작업 겹침은 세션이 같은 열쇠를 덮어 결과가 같아 가드만. 고치기 전 6/9 실패(Defpoints
  가드·주석 아닌 스타일·화살촉 블록이 이미 있는 둘째 치수는 같음), 시험 `tests/app/annodimhook611.test.ts`.
- [ ] 다음 후보(611차, 셈 안 함 — 고치지 않음): 다른 도면에서 붙여넣기(PASTECLIP)·파일 넣기(INSERT)가 들여온 객체가 대상 도면 표에 없는 선 종류·
  문자 스타일·치수 스타일 이름을 가리키는지(편집 뒤 도면 표에 없는 이름 꼴 — 진짜 명령으로 셈 거리)(612차가 셈·고침 — 붙여넣기·디자인센터·블록 팔레트는
  이미 같고 도면 비교 가져오기만 갈림, 아래 [x] 줄). 그리고 확정 고리의 `env.taken`은 명령 편집의
  blockDef 열쇠를 지우기 작업까지 담음 — 같은 편집이 화살촉 블록을 지우며 주석 치수를 새로 만드는 명령은 아직 없음(코드 셈).
- [x] 도면 비교 객체 가져오기의 정의 들여오기(612차 — 작업자가 고름, 611차 다음 후보): 붙여넣기(PASTECLIP·PASTEORIG·PASTEBLOCK)와 디자인센터·블록
  팔레트 끌어 놓기는 정의 복사기(`DefinitionCopier`)로 들여오는데, COMPAREIMPORT만 `edit/compare/transfer.ts` `planImport`로 도면층·선 종류·문자/치수
  스타일·블록만 들여와 가져온 다중 지시선(스타일·문자 스타일 핸들)·여러 줄(스타일 이름)·새 치수 스타일(DIMTXSTY)이 이 도면 표에 없는 것을 가리켰고,
  DXF 저장 뒤 다중 지시선·여러 줄 스타일이 Standard가 됐다. 이제 COMPAREIMPORT도 `importDependencies`(붙여넣기와 같은 길). 고치기 전 8/13 실패
  (치수 DXF 다시 읽기·도면층·선 종류 LINE·붙여넣기 셋은 같음), 시험 `tests/app/compareimport612.test.ts`.
- [ ] 다음 후보(612차, 셈 안 함 — 고치지 않음): 비교 스냅샷 내보내기(COMPAREEXPORT — `edit/compare/transfer.ts` `buildSnapshot`)도 비교 도면에만 있는
  객체를 같은 `planImport`로 스냅샷 도면에 넣어, 다중 지시선·여러 줄 스타일·치수 스타일의 문자 스타일이 스냅샷 도면 표에 없을 수 있음(코드 셈 —
  편집 세션 없이 문서에 바로 넣는 길이라 정의 복사기 작업을 문서에 적용하는 길이 필요; 진짜 COMPAREEXPORT로 셈 거리)(613차가 셈·고침 — 아래 [x] 줄).
- [x] 도면 비교 스냅샷 내보내기의 정의 넣기(613차 — 작업자가 고름, 612차 다음 후보): COMPAREEXPORT(`buildSnapshot`)가 `planImport`로 정의를 넣어
  스냅샷의 다중 지시선(스타일·문자 스타일 핸들)·여러 줄(스타일 이름)·새 치수 스타일(DIMTXSTY)이 스냅샷 도면 표에 없는 것을 가리켰고, DXF 저장 뒤
  다중 지시선·여러 줄 스타일이 Standard가 됐다. 이제 붙여넣기 정의 가져오기의 문서 단위 몸 `copyDependencies`(`app/pastedeps.ts`)를 `applyOps`로
  문서에 바로 넣고, 쓰는 곳이 없어진 `planImport`·`applyPlan`은 지움. WBLOCK(객체·블록)은 원본 사본에서 빼는 길이라 같음(대조). 고치기 전 5/13 실패
  (치수 DXF 다시 읽기·LINE·WBLOCK 셋·COMPAREIMPORT 셋은 같음), 시험 `tests/app/compareexport613.test.ts`.
- [ ] 다음 후보(613차, 셈 안 함 — 고치지 않음): 파일을 블록으로 들여오기(`app/filecmds-export.ts` — 정의 복사기 `entities`·`finish`만, 붙여넣기의
  여러 줄 스타일 복사기(`app/pastedeps.ts` `MLineStyleCopier`)는 부르지 않음)가 들여온 여러 줄의 스타일 이름을 이 도면 표에 없는 것으로 남기는지
  (코드 셈 — 진짜 명령으로 셈 거리)(615차가 셈·고침 — 아래 [x] 줄).
- [x] 들여온 여러 줄의 여러 줄 스타일(615차 — 작업자가 고름, 613차 다음 후보): 정의 복사기(`edit/layertools/clone.ts` `DefinitionCopier`) MLINE 갈래는
  이 도면에 같은 이름 스타일이 없으면 이 도면 STANDARD로 바꿔(표에 없는 이름은 아님 — 요소 수·간격이 바뀐 그림), 붙여넣기 맨 위 여러 줄만 따로
  원본 스타일을 들여왔다. IMPORT(파일 → 블록)·COPYCLIP → PASTECLIP한 블록 참조의 블록 안·LAYOUT 템플릿(T) 배치 안·IMPORT DXF 다시 읽기가
  원본 WALL615/3 → Standard/2. 이제 `MLineStyleCopier` 셈을 정의 복사기 `mlineStyle`로 옮겨 MLINE 갈래가 먼저 쓰고(같은 이름이면 이 도면 것),
  붙여넣기의 따로 고리는 지움(같은 셈 한 곳). 고치기 전 4/7 실패(맨 위 붙여넣기·같은 이름 대상 것·명령 취소 한 번은 같음), 시험 `tests/app/mlinestyleimport615.test.ts`.
- [ ] 다음 후보(615차, 셈 안 함 — 고치지 않음): 디자인센터 블록 삽입·정의 더하기(ADCENTER — `app/designcenter.ts` `cp.block`·`cp.copy('block')`)는
  615차와 같은 정의 복사기 `block` 길이라 함께 고쳐졌지만 진짜 명령으로 세지 않음(디자인센터 DOM 시험 틀이 큼 — `tests/app/dcvalues562.test.ts` 틀로
  여러 줄 든 블록을 다른 도면에서 넣어 가드로 굳힐 거리). 원본 표에도 없는 여러 줄 스타일(읽은 파일 결함 꼴)의 옛 물러남(이 도면 같은 이름 → STANDARD)은
  AutoCAD가 만들 수 있는 값인지 근거 없음 — 그대로 둠.
- [x] 외부 참조 결합이 다중 지시선·여러 줄을 빼던 것(616차 — 작업자가 고름, 612~615차 꼴): -XREF 결합(B)·전송의 결합 사본(`edit/refedit/bind.ts` `bindXrefOps`)은
  참조 편집의 가져오기(`edit/refedit/names.ts` `createImporter` — `canCrossDocs` 밖 객체는 null)를 써서 맨 위 다중 지시선·여러 줄(「옮기지 못한 객체 N개」)과
  블록 안 다중 지시선(말없이)을 결합 블록에서 뺐다(AutoCAD BINDTYPE·Bind 도움말: 결합은 외부 참조의 객체를 블록 참조로 바꾸고 이름 있는 정의를 `블록이름$n$이름`으로 더함).
  이제 정의 복사기에 표 기록 이름 규칙 칸(`naming` — `rename`·`layerFrom`, 없으면 동작 그대로)을 얹고 결합이 정의 복사기를 씀(같은 셈 한 곳 — 참조 편집·XBIND는 그대로).
  고치기 전 6/9 실패(명령 취소 한 번·견줌 LINE·치수의 `X616$0$` 이름은 같음), 시험 `tests/app/xrefbind616.test.ts`.
- [ ] 결정 거리(616차): 결합할 때 다중 지시선·테이블·여러 줄 스타일(사전 항목)의 이름 규칙 — 도움말은 표 기록 꼴(도면층·치수/문자 스타일·블록·뷰 「등」)만 적어,
  이번엔 붙여넣기·INSERT처럼 이름 그대로(같은 이름이면 이 도면 것). `XREF$0$이름`으로 바꿀지는 AutoCAD 표본이 있어야 정함.
- [ ] 다음 후보(616차, 셈 안 함 — 고치지 않음): XBIND·-XBIND로 블록을 결합할 때(`edit/blkcmds/xref.ts` `xbindOps` — 같은 `createImporter`) 블록 안 다중 지시선·
  여러 줄·테이블이 말없이 빠지는지(코드 셈 — 진짜 -XBIND로 셀 거리; 고치면 같은 `naming` 칸으로 정의 복사기)(617차가 블록 안 다중 지시선·여러 줄을 고침 — 아래 줄). 테이블 든 외부 참조 결합은 TABLE 시험 틀이 커서
  셈 밖(같은 정의 복사기 `ACAD_TABLE` 갈래). 전송 결합 알림 「(다중 지시선·이미지·표 등)」은 이제 이미지·언더레이·중첩 참조만 남지만 글(사전 열쇠)은 그대로 둠.
- [x] XBIND 블록 결합이 블록 안 다중 지시선·여러 줄을 빼던 것(617차 — 작업자가 고름, 616차 다음 후보): XBIND·-XBIND(`edit/blkcmds/xref.ts` `xbindOps`)는
  참조 편집의 가져오기(`createImporter`)를 써서 블록을 결합하면 블록 안 다중 지시선·여러 줄(`canCrossDocs` 밖)을 말없이 뺐다(빈 결합 블록에 「결합됨: 블록 1개」).
  이제 616차 -XREF 결합과 같은 정의 복사기(`naming` — `rename` = `bindMapper`, `layerFrom` = 이 도면의 `XREF|도면층` 상태)로 블록·도면층·선종류·문자 스타일·치수 스타일을
  옮김(같은 셈 한 곳 — 결합한 `XREF|이름` 기록 지우기·그 이름을 쓰는 객체 바꾸기는 그대로). 고치기 전 4/9 실패(명령 취소 한 번·견줌 넷 — 블록 안 LINE·블록 안 치수·
  -XBIND 도면층·-XBIND 치수 스타일의 `X617$0$` 이름은 같음), 시험 `tests/app/xbindblock617.test.ts`.
- [ ] 다음 후보(617차, 셈만 — 고치지 않음): `createImporter`를 쓰는 남은 길. ① 참조 편집 열기(외부 참조 — `app/refedit.ts:512` → `edit/refedit/workset.ts:135`)는
  옮길 수 없는 맨 위 객체를 「N개 객체는 작업 세트로 가져올 수 없어 참조에 그대로 둡니다」로 알리고 참조에 둠(말없이 아님). 다만 작업 세트로 가져온 블록 참조의 블록 정의
  (`createImporter` `createBlock`) 안 다중 지시선·여러 줄은 말없이 빠짐(코드 셈) — 참조 편집 저장(`:621` 되쓰기 `createImporter`·`planSave`)이 그 블록을 외부 참조 도면에
  되쓰면 일 잃음일 수 있음(큰 거리 — 진짜 REFEDIT 열기·저장으로 셀 거리)(618차가 ①을 고침 — 아래 줄). ② NCOPY(`app/express-select.ts:297`)는 외부 참조 안 다중 지시선 등을 「이 외부 참조 객체는
  이 도면으로 옮길 수 없습니다」로 거절(말없이 아님 — 복사할지는 AutoCAD 근거를 먼저). 테이블 든 블록 XBIND는 TABLE 시험 틀이 커서 셈 밖(같은 정의 복사기 `ACAD_TABLE` 갈래).
- [x] 참조 편집(외부 참조) 작업 세트 블록 참조의 블록 안 다중 지시선·여러 줄(618차 — 작업자가 고름, 617차 다음 후보 ①): 열기(`app/refedit.ts` `openSession`)는
  `createImporter`로 그 블록 정의를 옮기며 블록 안 다중 지시선·여러 줄(`canCrossDocs` 밖)을 말없이 뺐고, 저장 되쓰기(`saveSession`)는 이름 있는 블록이면 참조 도면 것이
  이겨 괜찮았지만 이름 없는 블록(*U)은 참조 도면에 빠진 채 새로 만들어 일을 잃었다. 이제 `createImporter`의 `copyDefinitions` 칸(열기·저장만 켬)이 이름 맞추기·정의 만들기를
  616·617차 정의 복사기(`naming` — 같은 이름 규칙, `layerFrom` 그대로)에 맡김(맨 위 객체 규칙·`origin`·NCOPY는 그대로). 고치기 전 5/9 실패(열기 셋·이름 없는 블록 저장 둘 —
  이름 있는 블록 저장·블록 안 LINE·맨 위 다중 지시선 알림은 같음), 시험 `tests/app/refeditblock618.test.ts`.
- [ ] 다음 후보(618차, 셈만 — 고치지 않음): ① 맨 위 다중 지시선·여러 줄은 여전히 「작업 세트로 가져올 수 없어 참조에 그대로 둡니다」(`edit/refedit/workset.ts`
  `canCrossDocs`) — 가져오려면 객체 규칙(해치 연관·지시선 주석·확장 자료 거르기)도 정의 복사기와 맞춰야 해 큰 거리, AutoCAD가 작업 세트로 가져오는지 근거 먼저.
  ② 되쓰기는 이름 없는 블록을 늘 새로 만들어(정의 복사기 `block`의 익명 갈래) 참조 도면에 쓰지 않는 원래 *U 블록이 남음(코드 셈 — 내용은 같음)(619차가 고침 — 아래 줄). ③ 참조 편집을 닫으면
  이름 없는 블록만 지우고(`dropBlocksOps` — `createdBlocks`의 `*` 이름) 고유 이름 블록 `XREF$0$이름`은 현재 도면에 남음(코드 셈 — AutoCAD 동작 근거 먼저).
  ④ 617차 다음 후보 ②(NCOPY 거절)·블록 안 테이블은 그대로.
- [x] 참조 편집(외부 참조) 저장이 남기는 쓰지 않는 이름 없는 블록(619차 — 작업자가 고름, 618차 다음 후보 ②): 되쓰기가 이름 없는 블록을 늘 새 사본으로 만들어 원래 *U가
  외부 참조 도면에 저장마다 쌓였고(진짜 XATTACH → REFEDIT → MOVE → REFCLOSE 저장 세 번: 1·2·3, 중첩 이름 없는 블록 두 번: 2·4), 닫은 현재 도면에도 정의 복사기가 만든
  중첩 사본이 남았다(1·2). 이제 `edit/refedit/workset.ts` `dropUnusedBlocksOps`(지운 블록 안에서만 쓰이던 이름 없는 블록까지)로 외부 참조 도면·현재 도면 모두 0 —
  다른 참조가 쓰는 *U·이름 있는 블록은 그대로(견줌), 시험 `tests/app/refeditanon619.test.ts`. 근거: AutoCAD는 쓰지 않는 이름 없는 블록을 도면을 열 때 지움(「About Anonymous Blocks」).
- [ ] 다음 후보(619차, 셈만 — 고치지 않음): ① 618차 다음 후보 ①(맨 위 다중 지시선·여러 줄을 작업 세트로 — 큰 거리)·③(닫은 뒤 고유 이름 블록 — AutoCAD 근거 먼저)·④는 그대로.
  ② 작업 세트에서 지운 이름 없는 블록 참조의 원래 *U는 저장 뒤에도 외부 참조 도면에 남음(코드 셈 — 보통 ERASE와 같은 꼴이고 AutoCAD는 다음 열기에 지움; 저장이 지울지는 판단 섞임).
- [x] DWG 저장의 그룹 구성원 반응자(620차 — 작업자가 고름, 새 갈래: 진짜 명령 → 저장 → 다시 읽기 왕복): GROUP으로 묶은 객체를 DWG로 저장하면 구성원 객체의 영구 반응자에
  그룹이 빠졌다(DXF 쓰기는 157~159차 실물 짝대로 씀 — DWG(AC1032·AC1015) 다시 읽기 [] · 그룹 둘 [] · DWG 두 번 저장 []). 이제 공용 `io/groupreactors.ts`
  `groupReactorMap`을 DXF·DWG 쓰기가 함께 쓰고 DWG `WCtx.groupReactors`가 맨 위 도형에 더함(겹침 없음) — [그룹] · [첫 그룹, 둘째 그룹], 시험 `tests/app/roundtrip620.test.ts`.
- [ ] 다음 후보·결정 거리(620차, 셈만 — 고치지 않음): ① 결정 거리 — 맞춤 SPLINE(닫기·근사 공차 > 0)을 DWG로 저장하면 조정점 자료로 쓰여 맞춤점·공차·매듭 매개변수(70의 1024·64)가
  빠짐(진짜 SPLINE 셈: 닫기·제곱근+공차 0.5 둘 — 저장 알림 있음, `io/dwg/splineflags.ts` `dwgSplinePlan`·`fitShapeOk`; DWG는 맞춤점·조정점 가운데 하나만 담고 그 꼴의
  AutoCAD 조정점 계산을 몰라 맞춤점으로 쓰면 AutoCAD 그림이 바뀔 수 있음 — 계산 근거가 있어야 고름). ② 셈 0(같음): DRAWORDER 맨 앞으로·RECTANG 안 -HATCH(내부 점)·
  DIMLINEAR+DIMOVERRIDE·맞춤 SPLINE 기본·접촉부·CV의 DXF·DWG 왕복. ③ 아직 안 센 왕복: 해치 그라데이션(GRADIENT — 대화 상자 길)·주석 축척 표현·연관 치수(객체 스냅 길)·
  이름·설명 있는 그룹(명령행 객체 고르기 길)·DXF·DWG 견줌 시험(`tests/dwg/writer-compare.ts`)이 건너뛰는 반응자·확장 사전 칸. (③은 621차가 셈 — 그라데이션 DXF 고침, 나머지 셈 0)
- [x] DXF 저장의 ACI 그라데이션 색(621차 — 작업자가 고름, 620차 다음 후보 ③): DXF 쓰기(`io/dxf/wentities.ts` `writeGradient`)가 ACI만 있는 그라데이션 색의
  421(트루컬러 값)을 0으로 써, GRADIENT 기본(ACI 5·2)을 DXF(AC1032·AC1018)로 저장하고 다시 열면 검정 → 검정으로 그렸다(DWG는 CMC로 ACI 그대로 — 같음). 이제 421에
  그 ACI의 RGB(그리기 `colorRgb`와 같은 `core/color.ts` `ACI_RGB`) — 파랑 → 노랑, 트루컬러(rgb 0 포함)는 그대로. 고치기 전 4/13 실패, 시험 `tests/app/roundtrip621.test.ts`
  (넓힌 칸 가드 여섯 — 연관 해치·연관 치수·지시선 주석·주석 축척·-HYPERLINK·이름·설명 그룹의 반응자·확장 사전·확장 자료가 DXF·DWG 같음).
- [ ] 다음 후보(621차, 셈 못 함 — 고치지 않음): ① 필드(FIELD — 대화 상자 길, 확장 사전 ACAD_FIELD)의 DXF·DWG 왕복. ② 명령행 트루 컬러 — 명령 흐름 틀
  (`tests/cmds2/harness.ts`)에서 -HATCH 그라데이션 「빨강, 초록, 파랑:」에 친 `255,0,0`이 점으로 읽혀 `askWord`(`app/dashcmds-ask.ts`)가 `255,0`으로 돌려 다시 묻는다 —
  진짜 앱 명령행(COLOR는 `tests/app/truecolor542.test.ts`가 통과)에서도 같은지 먼저 셈. ③ 동적 블록 참조 — 이 앱에 만드는 명령이 없어 셈 밖(파일에서 읽은 것만).
  (②는 622차가 셈 — 진짜 앱에서도 같아 고침)
- [x] 명령행 색 물음의 트루컬러 「255,0,0」(622차 — 작업자가 고름, 621차 다음 후보 ②·542차 CHPROP 줄): 541차는 COLOR 트루컬러(T) 뒤 물음만 글 입력(rawText)으로
  고쳤다. 진짜 App 입력 길로 세니 CHPROP·CHANGE 특성(P) 색(키워드 T·CO 없음 — 「T」 오류 글, 바로 친 R,G,B는 점 → 기본값 BYLAYER로 덮음)·-LAYER 색 T·-HATCH
  색상(CO) T(`askColor` — 점 → 「255,0」 오류 글)·-LAYERSTATE 편집 색 T(점이면 말없이 같은 물음)가 틀렸다. 이제 빨강,초록,파랑 물음은 `app/dashcmds-ask.ts` `askRgb`
  한 곳(COLOR·-LAYER·-LAYERSTATE·색 묻기가 함께 씀), CHPROP 색은 T → 빨강,초록,파랑(Autodesk CHPROP 도움말 색상 「Truecolor」)·CO → 색 묻기 안내·바로 친 R,G,B는
  글 그대로. 고치기 전 6/11 실패, 시험 `tests/app/colorinput622.test.ts`(가드 — 번호·Enter·COLOR T, 도면층 상태 `rgb ?? 0` 두 자리(`render/styles.ts`·`app/edits.ts`)는
  그리기가 `hasRgb`를 먼저 봐 ACI 색 — 셈 0).
- [ ] 다음 후보(622차, 셈 못 함 — 고치지 않음): ① 색 묻기(`askColor` 첫 물음 — `askWord`가 점을 「x,y」로)·COLOR 첫 물음에 바로 친 R,G,B — 코드 셈으로 오류 글·
  말없이 끝(541차가 COLOR에서 뺀 꼴과 같음 — 받을지는 AutoCAD 근거 먼저). ② CHPROP·CHANGE 특성(P)의 다른 물음(도면층·선종류 이름·축척 등)에 친 좌표 꼴 글은
  여전히 점으로 읽힘(코드 셈 — 선종류는 점이면 기본값 ByLayer). ③ 필드(FIELD) 왕복 — 대화 상자 말고 만드는 명령 길을 아직 찾지 않음.
  (③·②는 623차가 셈 — ③은 같음(가드), ②는 도면층·선종류·선가중치·투명도를 고침, 두께는 결정 거리)
- [x] CHPROP·CHANGE 특성(P)의 이름·값 물음에 친 「1,2」(623차 — 작업자가 고름, 622차 다음 후보 ③·②): ③ 진짜 FIELD(대화 상자를 DOM으로 → 새 여러 줄 문자·문자에
  추가(A))의 파일 이름·객체 특성(선 길이) 필드를 DXF·DWG(AC1015·AC1032)로 저장하고 다시 읽으니 내용·템플릿(OPENCAD_FIELD)·가리키는 객체·다시 계산한 값이 같음 —
  셈 0, 가드. ② `app/propcmds.ts` `changeProps`의 `ask`가 친 「1,2」를 점 → Enter(null)로 읽어 선종류 ByLayer·선가중치·투명도 BYLAYER로 객체를 말없이 덮고,
  도면층은 알림에 빈 이름 — 이제 `ask` 기본이 글 그대로(rawText, 622차 색 물음 꼴), 없는 이름·값은 친 글을 담은 알림만. 이름 쉼표 근거(EXTNAMES 도움말)는 없음 —
  고침은 근거와 무관. 고치기 전 5/10 실패, 시험 `tests/app/fieldchprop623.test.ts`(가드 — 선종류 축척 「1,2」·정상 이름·값·Enter·FIELD 왕복 셋).
- [ ] 결정 거리(623차): CHPROP·CHANGE 특성(P) 두께(수 「지정」 물음)에 친 「1,2」는 점 → 두께 0으로 덮음(고치기 전 시험 셈 — 고친 뒤도 옛 꼴 코드 그대로).
  AutoCAD가 이 물음에서 두 점 거리를 받는지 공식 근거가 없어 고르지 않음.
- [ ] 다음 후보(623차, 셈 못 함 — 고치지 않음): ① 622차 ①(색 묻기·COLOR 첫 물음의 R,G,B — AutoCAD 근거 먼저) 그대로. ② 같은 꼴(이름 물음에 `allowText`만 주고
  rawText 없이 받는 `ctx.getPoint` — 친 좌표 꼴 글이 점이 되어 Enter·기본값과 같아지는 자리)이 다른 명령에 있는지 — `grep -rn "allowText: true" src/app`로 rawText 없는
  이름 물음을 모아 진짜 명령으로 셈. ③ AutoCAD FIELD 객체(확장 사전 ACAD_FIELD) — 이 앱은 확장 자료로만 보관해 다른 프로그램에서는 일반 문자(`edit/field/store.ts`
  머리 주석의 한계 — 큰 거리).
  (②는 625차가 후보 표로 추리고 `askLine` 한 묶음을 셈·고침 — 나머지는 625차 다음 후보)
- [x] 대시 명령 글 입력 `askLine`의 좌표 꼴 글(625차 — 작업자가 고름, 623차 다음 후보 ②): `app/dashcmds-ask.ts` `askLine`(-INSERT·INSERT 명령행 속성 값·
  -ATTEDIT 바꿀 글·새 글·새 속성 값·-PLOT 파일 이름·-XREF·-IMAGE 새 경로)이 친 글을 점으로 읽고 「x,y」 글로 되돌려 -INSERT 속성 값 「1,250.00」 → `1,250`·
  「3,4,5」 → `3,4`·「10<45」 → 극좌표 x,y·「@1,2」 → `11,22`, -ATTEDIT 전역 새 문자열 「1,250.00」 → `1,250` — 이제 rawText(538차 `askString` 꼴, 클릭 점은
  그대로). 고치기 전 5/9 실패, 시험 `tests/app/askline625.test.ts`(가드 — 「ABC」·Enter·「1,2」·클릭).
- [ ] 다음 후보(625차, 셈 못 함 — 고치지 않음): ① 같은 파일 `askWord`(점이면 「x,y」 글로 되돌림 — 538차 꼴)는 이름 물음(-LAYER는 따로 `layercmd.ts`·
  `layerstate-cmd.ts` 안 같은 이름 도우미, -INSERT 블록 이름·-STYLE·-LINETYPE·-DIMSTYLE·-PLOT 이름 등)과 좌표 물음(`dashcmds-plot.ts` 창 구석·간격띄우기 x,y)이
  섞여 도우미 통째로 rawText를 줄 수 없음 — 이름 물음만 깃발을 넘기는 꼴이면 작음(코드 셈). ② 625차 후보 표 3~7(rawText 없는 이름·글 물음 — 도면층 이름
  `vpcmds.ts`·`laytools.ts`·`filecmds-layout.ts`, 블록 이름 `annotate.ts`·`modify2.ts`, 뷰·UCS·배치·도면층 상태·여러 줄 스타일·표 스타일 이름, 하이퍼링크·
  검사 레이블·속성 이름, LISP 파일·무늬·그룹 이름)은 진짜 명령으로 아직 세지 않음(`.runtime/r625/progress.md` 표). ③ INSERT 명령행 속성 값(`blockinsert.ts`
  `attributeValues` — 같은 `askLine`이라 함께 고쳐짐)은 대화 상자 길이라 따로 시험으로 세지 않음.
  (①은 626차가 부름이 모두 이름·글인 `dashcmds-tables.ts` 한 묶음을 셈·고침 — 나머지는 626차 다음 후보)
- [x] 대시 명령 이름 물음 `askNameWord`(626차 — 작업자가 고름, 625차 다음 후보 ①): `app/dashcmds-ask.ts` `askWord`에 넷째 칸 `raw`(rawText)를 두고 이름
  물음용 `askNameWord`를 내보내 `dashcmds-tables.ts` 부름 12곳(PURGE·-STYLE·-LINETYPE·-DIMSTYLE 이름·나열·글꼴·파일)이 씀 — -PURGE 이름 「100,200,300」 →
  `100,200`(300 남음)·「01,02」 → `1,2`(고르지 않은 1·2를 지움)·「1.50,2.50」 → `1.5,2.5`(못 지움)이던 것. 좌표 물음(-PLOT 창 구석·간격띄우기)은 그대로.
  고치기 전 3/6 실패, 시험 `tests/app/askword626.test.ts`(가드 — 「A,B」·「1,2」·Enter).
- [ ] 다음 후보(626차, 셈 못 함 — 고치지 않음): ① 섞인 파일의 이름 물음에 `askNameWord` — `dashcmds-insert.ts`(-INSERT 블록 이름·나열·-ATTEDIT 사양 셋·
  새 문자 스타일·도면층 — 488줄은 색 도우미 안이라 뺌), `dashcmds-hatch.ts`(무늬 이름·나열·도면층·그라데이션 무늬 — 색·투명도 뺌), `dashcmds-plot.ts`
  (배치·장치·페이지 설정·용지·뷰·플롯 스타일·가져올 페이지 설정 — 창 구석·간격띄우기·축척 뺌): 부름마다 바꿈(코드 셈). ② 부름이 모두 이름인 다른 파일
  `blockdefine.ts`·`blkcmds-misc.ts`·`dashcmds-misc.ts`·`blkcmds-xref.ts:522`(종속 이름 — 364 페이지 번호 뺌)는 `dashcmds-tables.ts`와 같은 꼴(코드 셈).
  ③ -LAYERSTATE 로컬 `askWord`(`layerstate-cmd.ts:88` — 점이면 말없이 다시 물어 친 글을 버림)와 -LAYER 로컬 도우미(`layercmd.ts:46`)는 진짜 명령으로 아직
  세지 않음. ④ 625차 표 3~7은 그대로. -PLOT 좌표 물음은 상세 흐름이 길어 진짜 명령 대조를 하지 않음.
  (③은 627차가 셈·고침 — ①②④는 627차 다음 후보)
  (①의 `dashcmds-insert.ts`는 630차가 셈·고침 — ①의 `dashcmds-hatch.ts`·`dashcmds-plot.ts`는 630차 다음 후보)
  (①의 `dashcmds-hatch.ts`·`dashcmds-plot.ts`는 631차가 셈·고침 — ①은 모두 끝남, 나열 198은 셈 0)
  (④ 가운데 도면층 이름 `vpcmds.ts`(VPLAYER)는 632차가 셈·고침 — ④ 나머지는 632차 다음 후보)
- [x] -LAYER·-LAYERSTATE 이름 물음의 좌표 꼴 글(627차 — 작업자가 고름, 626차 다음 후보 ③): 두 명령의 로컬 도우미(`app/layercmd.ts` `askWord`,
  `app/layerstate-cmd.ts` `askWord`·`askName`)에 rawText 한 칸씩 — -LAYER 새로 만들기 「01,02」 → 1·2를 만듦·「100,200,300」 → 300 빠짐·「1.50,2.50」 →
  1.5·2.5·「10<45」 → 극좌표 점 글 이름 도면층, 끄기 「01,02」 → 고르지 않은 1·2를 끔, -LAYERSTATE 편집 이름 목록은 말없이 다시 물어 버림·상태 이름은
  Enter가 되어 쓸 수 없는 이름 알림 없이 넘어가던 것. 공용 `askWord`는 따옴표를 벗겨 따옴표 이름 목록을 다르게 읽어 바꿔 끼우지 않음. 색 「255,0,0」은
  전처럼 거절(622차 결정 거리 그대로). 고치기 전 9/13 실패, 시험 `tests/app/layername627.test.ts`(가드 — 「A,B」·「1,2」·수 글·색·보통 상태 이름).
- [ ] 다음 후보(627차, 셈 못 함 — 고치지 않음): ① 626차 다음 후보 ② — 부름이 모두 이름인 다른 파일 `dashcmds-misc.ts`(-XREF·-IMAGE 이름 목록 177·191·
  316·323 — 「01,02」면 고르지 않은 참조를 떼거나 나열할 수 있음, 88은 특성 키워드 목록)·`blockdefine.ts`(-BLOCK 462·465)·`blkcmds-misc.ts`(64·203·502)·
  `blkcmds-xref.ts:522`(-XBIND 종속 이름)는 부름마다 `askNameWord`(코드 셈). ② 새로 본 로컬 도우미 `editcmds2-query.ts` `askWordLine`(그룹·UCS 이름 —
  65·270·335, 코드 안 읽음). ③ 626차 다음 후보 ①(섞인 파일)·④(625차 표 3~7)는 그대로. -LAYERSTATE 옵션 물음(`layerstate-cmd.ts` 키워드 물음 둘)은 이름
  물음이 아니라 그대로 둠.
  (①의 `dashcmds-misc.ts`는 628차가 셈·고침 — ①의 나머지·②·③은 628차 다음 후보)
- [x] -XREF·-IMAGE 이름 물음의 좌표 꼴 글(628차 — 작업자가 고름, 627차 다음 후보 ①의 `app/dashcmds-misc.ts`): 나열(?)·결합·분리·경로·언로드·다시 로드
  이름 물음 넷(177·191·316·323)을 626차 `askNameWord`로 — -XREF 분리 「01,02」 → 고르지 않은 참조 1·2를 뗌·「100,200,300」 → 300 남음·「1.50,2.50」 →
  하나도 못 뗌·나열 「01,02」 → 1·2 나열, -IMAGE 분리 「01,02」 → 고르지 않은 정의 1·2를 뗌·나열 「100,200,300」 → 300 빠지던 것. 88줄 특성 키워드 목록은
  그대로. 고치기 전 6/11 실패, 시험 `tests/app/xrefname628.test.ts`(가드 — 분리 「A,B」·「1,2」·「"01"」·Enter·-IMAGE 「A」).
- [ ] 다음 후보(628차, 셈 못 함 — 고치지 않음): ① -BLOCK 나열(`blockdefine.ts:465` — 「01,02」면 1·2를 나열할 수 있음, 등록에 `AttribMaker`가 필요해 이번 묶음
  밖)·`blkcmds-misc.ts`(64 명령 이름·203 블록 이름·502 치수 스타일 내보내기 이름 목록 — 부르는 명령 셋)는 부름마다 `askNameWord`(코드 셈). -BLOCK 이름
  (`blockdefine.ts:462`)은 쉼표·`<` 든 이름이 점으로 읽히든 아니든 같은 「쓸 수 없는 문자」 알림(`BAD_BLOCK_NAME`)·「1.50」은 수 글 그대로라 셈 0으로 봄(코드
  셈). `blkcmds-xref.ts:522`(-XBIND 종속 이름)는 `참조|이름` 꼴이라 「|」 든 글이 점으로 읽히지 않을 것(코드 셈 — 진짜 명령으로 세지 않음). ② 로컬 도우미
  `editcmds2-query.ts` `askWordLine`(그룹·UCS 이름 65·270·335 — `getPoint({ allowText })`만이라 점이면 '' → 말없이 끝낼 수 있음, 코드 셈). ③ 626차 다음
  후보 ①(섞인 파일)·④(625차 표 3~7)는 그대로.
  (②와 ①의 `blkcmds-misc.ts:502`(DIMEX)는 629차가 셈·고침 — ①의 나머지·③은 629차 다음 후보)
- [x] GROUPEDIT·PLAN 이름 물음·DIMEX 이름 목록의 좌표 꼴 글(629차 — 작업자가 고름, 628차 다음 후보 ②·① 조각): 그룹·UCS 이름 로컬 도우미
  `app/editcmds2-query.ts` `askWordLine`에 `rawText`(클릭·Enter는 전처럼 '') — GROUPEDIT 이름 바꾸기 「01,02」·「10<45」·「@1,2」·그룹 고르기 이름(N)
  「01,02」·PLAN UCS(U) 「01,02」가 쓸 수 없는·없는 이름 알림 없이 말없이 끝나던 것. `app/blkcmds-misc.ts` DIMEX(명령행 모드) 이름 목록을 `askNameWord`로 —
  「01,02」 → 고르지 않은 치수 스타일 1·2를 내보냄·「100,200,300」 → 300을 뺌. 고치기 전 5/12(`askWordLine`)·2/15(DIMEX) 실패, 시험
  `tests/app/groupname629.test.ts`(가드 — 보통 이름·수 글 「1.50」·「A,B」·Enter·「?」 목록·DIMEX Enter).
- [ ] 다음 후보(629차, 셈 못 함 — 고치지 않음): ① `blkcmds-misc.ts:203`(TINSERT 블록 이름 — 명령행 모드, 블록 이름에 쉼표·`<`를 못 써 알림 글의 이름만 갈림,
  표 객체가 있어야 셈)·-BLOCK 나열(`blockdefine.ts:465` — 「01,02」면 1·2를 나열할 수 있음, 등록에 `AttribMaker`)·`blkcmds-xref.ts:522`(-XBIND 종속 이름 —
  `참조|이름` 꼴, 코드 셈). `blkcmds-misc.ts:64`(UNDEFINE·REDEFINE 명령 이름)는 알림에 이름이 없고 명령 이름에 쉼표·`<`가 없어 코드 셈 0으로 봄.
  ② 626차 다음 후보 ①(섞인 파일)·④(625차 표 3~7)는 그대로.
  (②의 626차 ① 가운데 `dashcmds-insert.ts`는 630차가 셈·고침 — ①·② 나머지는 630차 다음 후보)
- [x] -INSERT·-ATTEDIT 이름 물음의 좌표 꼴 글(630차 — 작업자가 고름, 626차 다음 후보 ①의 `app/dashcmds-insert.ts`): 이름 물음 일곱(-INSERT 블록 이름·
  나열 85·92, -ATTEDIT 블록·태그·값 사양 290~292, 새 문자 스타일 431·새 도면층 445)을 626차 `askNameWord`로 — -ATTEDIT 값 사양 「01,02」 → 고르지 않은
  1·2를 바꿈·「100,200,300」 → 300 뺌·「1.50,2.50」 → 고르지 않은 1.5·2.5를 바꿈·「10<45」 → 0개, 블록·태그 사양 「01,02」 → 블록 1·태그 1을 바꿈,
  -INSERT 나열 「01,02」 → 1·2 나열, 이름·스타일·도면층은 다른 이름을 알리던 것. 488줄 색 도우미(`askColor`)는 그대로. 고치기 전 10/15 실패, 시험
  `tests/app/insertname630.test.ts`(가드 — 값 사양 「1,2」·Enter·수 글 「1.50」·클릭·새 색상 「1」).
- [ ] 다음 후보(630차, 셈 못 함 — 고치지 않음): ① 626차 다음 후보 ①의 나머지 섞인 파일 둘 — `dashcmds-hatch.ts`(-HATCH 무늬 이름 190·나열 198·도면층 408·
  그라데이션 무늬 642 — 색 381·397·402·658·투명도 423 뺌)·`dashcmds-plot.ts`(-PLOT 배치 92·장치 134·페이지 설정 152·용지 183·뷰 246·292·플롯 스타일 341·
  가져올 페이지 설정 489 — 창 구석 259·260·305·306·축척 318·간격띄우기 329 뺌): 부름마다 `askNameWord`(코드 셈 — 진짜 명령으로 아직 세지 않음).
  ② 629차 다음 후보 ①(TINSERT·-BLOCK 나열·-XBIND)·626차 ④(625차 표 3~7)는 그대로.
  (①은 631차가 셈·고침 — ②는 631차 다음 후보)
- [x] -HATCH·-PLOT·-PSETUPIN 이름 물음의 좌표 꼴 글(631차 — 작업자가 고름, 630차 다음 후보 ①): `app/dashcmds-hatch.ts` 무늬 이름 190·도면층 408·
  그라데이션 무늬 642, `app/dashcmds-plot.ts` 배치 92·장치 134·페이지 설정 152·용지 183·뷰 246·292·플롯 스타일 341·가져올 페이지 설정 489를 626차
  `askNameWord`로 — -PSETUPIN 사양 「01,02」 → 고르지 않은 페이지 설정 1·2를 가져옴, 나머지는 「01,02」·「10<45」·「1.50,2.50」·「100,200,300」을 다른
  이름으로 찾아 다른 이름을 알리던 것. 무늬 나열(?) 198은 맞는 무늬 이름이 없어 셈 0(그대로), 좌표·색·수 물음(창 구석·간격띄우기·축척·색·투명도)은
  그대로. 고치기 전 12/16 실패, 시험 `tests/app/hatchplotname631.test.ts`(가드 — 무늬 「ANSI31,O」·나열 「01,02」·윈도우 구석 「10<45」·간격띄우기 「1,2」).
- [ ] 다음 후보(631차, 셈 못 함 — 고치지 않음): ① 629차 다음 후보 ①(TINSERT 블록 이름·-BLOCK 나열·-XBIND 종속 이름 — 코드 셈)·626차 ④(625차 표 3~7)는
  그대로. 626차 다음 후보 ①(섞인 파일 셋)은 630·631차로 모두 끝남. -PLOT 상세 흐름은 631차 시험의 흐름 도우미(물음 앞머리로 답)로 진짜 명령 대조를 함 —
  배치 공간 바꾸기는 시험 틀(가짜 엔진)에서 흉내 냄.
  (626차 ④ 가운데 도면층 이름 `vpcmds.ts`(VPLAYER)는 632차가 셈·고침 — ①과 ④ 나머지는 632차 다음 후보)
- [x] VPLAYER 도면층 이름 목록의 좌표 꼴 글(632차 — 작업자가 고름, 626차 다음 후보 ④ = 625차 표 3의 `app/vpcmds.ts`): 동결·동결 해제·재설정
  (「… 도면층 이름 입력 또는 <객체를 선택하여 도면층 선택>」)·새 동결·뷰포트 기본 가시성의 이름 물음 셋(252·268·286)에 `rawText` — 쉼표 목록
  「01,02」·「1.50,2.50」·「100,200,300」을 점으로 읽어 동결·동결 해제·재설정은 친 목록을 버리고 「객체 선택:」으로 넘어갔고(고른 객체의 도면층이 대상),
  새 동결·기본 가시성은 말없이 옵션을 다시 물어 목록을 버리던 것. 클릭(점)은 전처럼 객체 고르기·다시 묻기라 `askNameWord`(점 → 「x,y」 이름)는 쓰지 않음.
  고치기 전 7/10 실패, 시험 `tests/app/vplayername632.test.ts`(가드 — 동결 「A,B」·「0」·새 동결 「A,B」).
- [ ] 다음 후보(632차, 셈 못 함 — 고치지 않음): ① 625차 표 3~7의 나머지 — 블록 이름(`annotate.ts:277`·`modify2.ts:416` — 블록 이름에 쉼표·`<`를 못 써
  알림 글만 갈릴 것, 코드 셈)·뷰·UCS·배치·여러 줄 스타일·표 스타일 이름(`viewcmds.ts:100`·`ucs.ts:245`·`layoutcmds.ts:195·242·259·274`·`mlinecmds.ts:518`·
  `tablecmds.ts:1274` — 「1.50」 같은 수 꼴 이름은 점이 아니라 글, 쉼표 든 이름은 쓸 수 없는 이름)·글·속성(`hyperlink.ts:146` 하이퍼링크·설명,
  `diminspect.ts:104` 검사 레이블, `textedit/commands.ts:80`, `express-select.ts:453` — 클릭이 속성 고르기라 고친다면 rawText 꼴)·파일·무늬·그룹 이름
  (`lisp.ts:361`·`hatchedit.ts:213`·`app.ts:1054`)은 진짜 명령으로 아직 세지 않음. ② 이름 하나만 받는 도면층 물음 `laytools.ts:21`(도면층 고르기 이름(N))·
  `filecmds-layout.ts:497`(MVSETUP 제목 블록 도면층)은 좌표 꼴 글이 도면층 이름이 될 수 없어(쉼표·`<`) 알림 글만 갈림 — 코드 셈 0으로 봄. ③ 629차 다음
  후보 ①(TINSERT·-BLOCK 나열·-XBIND)은 그대로.
  (① 가운데 글·속성 — `hyperlink.ts:146`·`diminspect.ts:104`는 633차가 셈·고침, `textedit/commands.ts:80`·`express-select.ts:453`은 633차가 셈만 — 아래 633차 줄)
- [x] -HYPERLINK·-DIMINSPECT·TEXT 명령행 글 값의 좌표 꼴 글(633차 — 작업자가 고름, 632차 다음 후보 ①의 글·속성): -HYPERLINK 주소·명명된 위치·설명
  (`app/hyperlink.ts` 글 도우미)·-DIMINSPECT 레이블·검사율(`app/diminspect.ts`)·TEXT 명령행·스크립트 문자(`app/textedit/commands.ts` 「문자 입력(빈 줄에서
  Enter로 끝)」 — `:80` 옆에서 찾음)에 `rawText` — 친 「1,250.00」·「3,4,5」·「10<45」·「@1,2」·「01,02」를 점으로 읽어 -HYPERLINK는 명령이 말없이 끝나
  하이퍼링크를 넣지 않았고(앞서 친 주소까지 버림), -DIMINSPECT는 레이블 없음·검사율 100%가 됐고, TEXT는 그 글을 넣지 않고 다음 글 자리를 그 점으로 옮기던 것.
  클릭(점)은 전처럼. 고치기 전 18/21 실패, 시험 `tests/app/textvalue633.test.ts`(가드 — 설명 「A,B」·레이블 「1」·TEXT 「A,B」 두 줄).
  셈만: 문자 스타일 이름(`textedit/commands.ts:80`)은 좌표 꼴 글이 스타일 이름이 될 수 없어(쉼표·`<`) 알림 글만 갈림 — 고치지 않음.
- [ ] 결정 거리(633차 — 사용자 결정): GATTE 「속성 선택 또는 속성 이름 입력」(`express-select.ts:453`)에 친 좌표 꼴 글은 점(그 자리 속성 고르기)으로 읽힘 —
  클릭이 속성 고르기라 친 「1,2」를 태그 이름으로 볼지 고르는 점으로 볼지 근거가 없어(고르기 물음은 친 좌표를 고르는 점으로 받는 꼴) 그대로 둠.
  (710차 덧말: **풀림 — 같음(710차 — 근거 Autodesk 「GATTE (Express Tool)」 「specify an attribute by selecting it or entering its tag name」·
  「About Arbitrary Keyboard Input (AutoLISP)」 「control bits and keywords are honored first」 — 점과 글을 함께 받는 물음은 점 풀이가 먼저)**:
  친 좌표 꼴 글은 점, 그 밖 글은 태그 이름 그대로 — 진짜 App 가드, 위 710차 줄)
- [ ] 다음 후보(633차, 셈 못 함 — 고치지 않음): ① 632차 다음 후보 ①의 나머지(블록·뷰·UCS·배치·여러 줄 스타일·표 스타일·파일·무늬·그룹 이름 — 알림 글만
  갈릴 것)·③은 그대로. ② 633차의 TEXT 문자처럼 625차 표 밖에 남은 글 값 물음이 있을 수 있음 — `grep -rn "allowText: true" src --include='*.ts'`에서 rawText
  없는 줄 가운데 문자·속성 값·설명을 받는 물음을 다시 모아 진짜 명령으로 셈(633차는 코드 셈도 하지 않음).
  (711차 덧말: ② 109줄을 물음 글로 다시 가름(코드 읽기) — 글 값을 받는 것으로 본 변수 값 물음 셋(SETVAR·변수 이름 입력·DIMOVERRIDE)과 글 물음 도우미 `askText` **고침**.
  나머지는 수·각도·거리·옵션 물음, 이름 물음(①), 점이 뜻 있는 물음으로 봄 — 명령마다 세지는 않음)
- [x] -VIEW 삭제(D) 이름 여럿의 명령 취소 한 단계(634차 — 작업자가 고름, 새 갈래: 명령 → U → REDO가 도면을 명령 전·뒤와 같게 되돌리는지):
  「V1,V2」를 치면 `app/viewcmds.ts` `remove`가 이름마다 묶음 번호 없이 따로 확정해 U가 V2만 되돌리고 V1은 지운 채였다 — 이제 명령의 `ctx.group`으로 확정.
  시험 `tests/app/undoredo634.test.ts`(진짜 App 27꼴 — 표 여덟·뷰포트·블록 정의와 객체 차례·사전·객체·머리말·배치·표 머리·객체 색인을 견줌): 고치기 전 4/27 실패
  (-VIEW 1 고침·-LAYER 3 결정 거리), 가드 23꼴(-LAYER 옵션 하나·-STYLE·-LINETYPE·-DIMSTYLE·-PURGE·DIMLINEAR 세 꼴·EXPLODE·PASTECLIP 두 꼴·GROUP·LAYOUT N·R·
  -VIEW S·UCS 이름 저장·MLINE·ERASE·DRAWORDER·-LAYERSTATE)은 U·REDO 뒤 0칸.
- [ ] 결정 거리(634차 — 사용자 결정): -LAYER 한 명령 안에서 옵션을 둘 이상 쓰면(새로(N) 뒤 색(C)·현재(S)·이름바꾸기(R) 등) U가 마지막 옵션만 되돌려 새로 만든
  도면층이 남는다 — `app/layercmd.ts` 주석 「한 옵션 = 명령 취소 한 단계」로 정한 꼴이고 AutoCAD 도움말(U·UNDO)이 명령 안 옵션의 명령 취소 단위를 따로 적지 않아 둠.
  명령 전체를 한 단계로 하려면 `layercmd.ts` 확정 넷(77·88·170·213)과 `app/layers.ts` `setCurrentLayer`·`renameLayer`에 묶음 번호 칸(시험의 `undoLeft` 기대도 함께).
  (709차 덧말: **풀림 — 고침(709차 — 12-11 「근거는 찾아서 해결」·707차 원칙 「명령 하나 = U 한 단계」·「U (Command)」 명령 안의 일은 그 명령과 함께 되돌림)**:
  적힌 꼴 그대로 `ctx.group` — `undoLeft` 기대 셋은 가드로, 위 709차 줄)
- [ ] 다음 후보(634차, 셈 못 함 — 고치지 않음): ① 같은 셈 틀로 아직 안 센 명령 — -RENAME(이름 종류 목록이 다른 파일)·-OBJECTSCALE·MLEADER(글 편집기 길)·
  MATCHPROP(고르기 흐름)·LAYOUT 삭제(D)·복사(C)(시험의 가짜 엔진이 `setSpace`에서 던져 셈 못 함)·TABLE·-INSERT·BHATCH. ② 묶음 번호 없이 확정하는 명령행 길이
  더 있는지 — `grep -rn "session.commit(" src/app --include='*.ts' | grep -v group`(66줄 — 대화 상자 단추가 대부분)에서 한 명령 안에서 두 번 이상 부를 수 있는 자리를 골라 셈.
  (710차 덧말: ① **풀림 — 같음** — -RENAME(636차 가드)·-OBJECTSCALE·MLEADER·TABLE·-INSERT(707차 가드)·MATCHPROP·BHATCH(637차 가드 — -HATCH 객체 선택),
  남은 LAYOUT 삭제(D)·복사(C)는 710차 진짜 App 가드(U 한 번 = 명령 전 — 지금 틀은 setSpace에서 던지지 않음) · ② 636차(LAYOFF 등)·708차(대화 상자 전수 셈)·
  709차(-LAYER)가 풂 — 위 710차 줄)
- [x] LAYOFF·LAYFRZ·LAYLCK·LAYULK 도면층 여럿의 명령 취소 한 단계(636차 — 작업자가 고름, 634차 다음 후보 ②): 네 명령이 `for (;;)` 고리에서 고를 때마다
  `app/layers.ts` `patchLayers`로 묶음 번호 없이 확정해 U가 마지막 도면층만 되돌렸다 — 이제 `patchLayers`·`commands.ts` `setLayer`의 선택 칸 `group`에 `ctx.group`.
  시험 `tests/app/undogroup636.test.ts`(진짜 App, 634차 셈 틀 7꼴): 고치기 전 4/7 실패(네 명령 도면층 둘), 가드 3(고르기 하나 둘·-RENAME 도면층).
  셈해 뺀 것: UCS 관리자 삭제·LINETYPE 대화 상자·FIELD 문자에 추가(A)(한 번 확정), -RENAME·-OBJECTSCALE·MATCHPROP(코드 셈 — 이미 `ctx.group`; 시험은 -RENAME만).
- [ ] 다음 후보(636차, 셈 못 함 — 고치지 않음): ① 치수 스타일 관리자 「수정」(`app/dimstyle.ts` `commitStyle` 817·821)이 하위 스타일이면 스타일 확정 뒤 부모 스타일 치수
  다시 짓기를 묶음 번호 없이 따로 확정 — U 한 번이 다시 짓기만 되돌려 스타일 표는 바뀐 채(코드 셈, 대화 상자 단추 시험 틀이 필요). ② MVSETUP 옵션 도면층(L)
  (`app/filecmds-layout.ts:502` `createLayer` — 묶음 번호 없음)이 만든 도면층이 뒤 제목 블록 단계와 다른 명령 취소 항목인지(코드 셈)(637차가 고침). ③ 634차 ①의 남은 명령 — MATCHPROP·
  -OBJECTSCALE(주석 객체 준비)·-INSERT·BHATCH·TABLE·MLEADER를 같은 셈 틀로(객체 고르기는 앱 객체 요청에 핸들로 답하는 636차 꼴).
  (706차 덧말: ① **고침(706차 — 근거 「U (Command)」 「Reverses the most recent operation.」; `commitStyle` 두 확정을 한 묶음, 맨 위 스타일도 같음)** — 706차 줄)
  (707차 덧말: ③의 남은 명령 -OBJECTSCALE·-INSERT·TABLE·MLEADER **풀림 — 같음(707차 — 진짜 App 가드)**(MATCHPROP·-HATCH 객체 선택은 637차 가드) — 707차 줄)
- [x] MVSETUP 옵션 도면층(L)으로 만든 도면층의 명령 취소 한 단계(637차 — 작업자가 고름, 636차 다음 후보 ②): 없는 이름이면 `app/layers.ts` `createLayer`가
  묶음 번호 없이 따로 확정해, 같은 명령에서 뒤에 작성(C)·제목 블록(T)으로 확정하면 U 한 번이 새 도면층을 남겼다 — 이제 `createLayer`의 선택 칸 `group`에 `ctx.group`(도면층 팔레트는 그대로).
  시험 `tests/app/undoredo637.test.ts`(진짜 App, 634차 셈 틀 6꼴): 고치기 전 2/6 실패(작성·제목 블록), 가드 4(도면층(L)만·있는 도면층 뒤 작성·-HATCH 객체 선택(S)·
  MATCHPROP 대상 고르기 두 번). 코드 셈만(시험 밖): -OBJECTSCALE·-INSERT·HATCH/BHATCH·TABLE·MLEADER(모두 `ctx.group`으로 확정).
- [ ] 다음 후보(637차, 셈 못 함 — 고치지 않음): ① 636차 ①(치수 스타일 관리자 「수정」 확정 둘 — 대화 상자 단추 시험 틀)과 ③의 남은 명령(-OBJECTSCALE 주석 객체 둘·
  -INSERT 속성·TABLE·MLEADER 글 편집기 길)을 진짜 App으로 셈. ② MVSETUP 옵션 값(`filecmds-layout.ts` 모듈 값 `mv` — 도면층·한계·단위·원점)은 문서를 바꿔도 남아,
  앞 도면에서 고른 도면층 이름으로 다른 도면에 제목 블록(T)을 넣으면 그 도면에 없는 도면층을 가리킬 수 있음(코드 셈 — `titleBlockInsert`가 도면층을 만드는지 먼저 봄)(638차가 고침).
  (706차 덧말: ①의 치수 스타일 관리자 「수정」 **고침(706차 — U 한 단계)**; ③의 남은 명령(-OBJECTSCALE·-INSERT·TABLE·MLEADER)은 남음 — 706차 줄 다음 후보 ⓑ)
  (707차 덧말: ①의 남은 명령 넷 **풀림 — 같음(707차 — 진짜 App: U 한 번에 명령 전체·REDO 모두 다시; 가드)**; 관리자 한 번 전체도 U 한 단계로 **고침(707차)** — 707차 줄)
- [x] MVSETUP 옵션 값·제목 블록 영역을 문서마다(638차 — 작업자가 고름, 새 갈래 「문서를 바꿔도 남는 모듈 상태」, 637차 다음 후보 ②): `app/filecmds-layout.ts`의 모듈 값
  `mv`(도면층·한계·단위·원점)와 `titleAreas`(배치 키 → 작성(C) 기본 영역 — 배치 키 `*Paper_Space`는 도면마다 같은 이름)가 도면 A의 값을 도면 B에 줬다 — B 제목 블록이
  B 표에 없는 도면층에 들어가고(`titleBlockInsert`는 도면층을 만들지 않음) A 원점에 놓이고, B 작성(C) Enter가 A 제목 블록 영역에 뷰포트를 만들었다.
  이제 문서별 명령 기억 자리 `app/modify2-util.ts` `memOf`의 `mvOf(st)` 하나(근거: MVSETUP은 AutoLISP 루틴, AutoLISP 변수는 도면마다 제 이름 공간 — Autodesk
  「About Namespaces (AutoLISP)」). 시험 `tests/app/mvsetupdocs638.test.ts`(진짜 App, 문서 둘): 고치기 전 4/5 실패, 가드 1(같은 문서 안 기억).
  셈해 뺀 것(코드 셈 — `src/app` 모듈 변수): 문서 키로 이미 나눈 WeakMap·Map<DocState>(-INSERT 마지막 블록·QLEADER 설정·편집 모드 등 키가 문서), 세션 설정(TCASE·TCOUNT·
  TEXTMASK·TCIRCLE·HELIX·LAYTRANS·PDF 가져오기 옵션·그라데이션 설정·COPYCLIP 클립보드 — 문서 사이 붙여넣기가 뜻), 파일 경로 키 캐시(외부 참조·그림 `app/refs.ts`).
- [ ] 다음 후보(638차, 셈 못 함 — 고치지 않음): ① PDF 참조 도면층 켬끔 `app/editcmds2-image.ts:50` `hiddenLayers`가 PDF 원본 키(파일)로 모듈 Map이라 도면 A에서
  끈 PDF 도면층이 같은 PDF를 붙인 도면 B에도 꺼져 보일 수 있음(코드 셈 — AutoCAD는 참조 객체마다 둠인지 근거 먼저). ② FIELDEVAL `app/fieldcmds.ts:62` `evalBits`가
  모듈 값 — AutoCAD 도움말의 저장 위치(도면·레지스트리)를 먼저 보고 도면이면 문서마다(판단 섞이면 결정 거리)(639차가 고침). ③ 블록 팔레트 최근 항목 `app/blkcmds-palette.ts:60`
  `recent`가 문서 없이 블록 이름만 쥐는지(다른 도면에서 고르면 그 도면에 없는 블록 — 코드 셈).
  (702차 덧말: ① **풀림(702차 — 근거 Underlay Layers 「Reference Name」·특성 「Layer Display Override」 — 참조마다 `layerOff`, U 한 단계)** · ③ 남음)
  (703차 덧말: ③ **풀림(703차 — 같음; 근거 Autodesk 「Blocks Palette」 Recent 「These blocks can come from various drawings.」 — 항목이 원본 도면을 쥐고
  다른 도면에서 넣으면 원본 정의를 들여옴(ADCADD 길), 진짜 App 가드 `tests/app/openitems703.test.ts`)**)
- [x] FIELDEVAL을 도면마다 — 도면 변수 사전에(639차 — 작업자가 고름, 638차 다음 후보 ②): `app/fieldcmds.ts`의 모듈 값 `evalBits`·브라우저 설정이 도면 A의 값을
  도면 B의 재생성·저장·플롯 필드 갱신과 물음 기본값에 줬고 파일에 남지 않았다. 근거: AutoCAD 도움말 FIELDEVAL 「Saved in: Drawing」(처음 값 31), DXF 참조 DICTIONARYVAR 절의
  변수 목록에 FIELDEVAL. 이제 AcDbVariableDictionary의 DICTIONARYVAR(CANNOSCALE 길 `edit/annoscale/vars.ts`)로 읽고 쓰며 명령은 DIMASSOC 꼴(같은 값이면 확정 없음).
  시험 `tests/app/fieldevaldocs639.test.ts`(진짜 App, 문서 둘 + DXF·DWG 다시 읽기): 고치기 전 4/5 실패, 가드 1(같은 도면 안 값). 앞 판의 브라우저 값은 이제 읽지 않음.
- [ ] 다음 후보(639차, 셈 못 함 — 고치지 않음): ① 638차 다음 후보 ①(PDF 참조 도면층 켬끔 `hiddenLayers` — ULAYERS 근거 먼저)·③(블록 팔레트 `recent` — 항목이 원본
  `doc`을 쥐어 코드 셈 0 유력, 넣는 줄 확인 뒤 가드). ② 날짜(Date) 필드: AutoCAD는 Date 필드를 FIELDEVAL로 고치지 않고 UPDATEFIELD로만 고친다(FIELDEVAL 도움말) —
  이 앱의 `updateFieldsOn`(재생성·저장·플롯)이 Date 필드를 고치는지 진짜 App으로 셈(코드 셈 못 함).
  (702차 덧말: ① **풀림(702차 — 참조마다, 638차 줄)** · ② **풀림(702차 — 근거 FIELDEVAL 도움말 Note; 자동 갱신이 Date를 고치고 있었음 — 진짜 App 3 틀림,
  이제 UPDATEFIELD만)** · ③ 남음)
  (703차 덧말: ③ **풀림(703차 — 같음, 638차 줄; 블록 팔레트 최근 항목은 원본 도면을 쥠 — 진짜 App 가드)**)
- [x] DIMLAYER를 도면마다 — 도면 변수 사전에(640차 — 작업자가 고름, 639차 꼴 넓힘 「도면 저장 변수를 브라우저 설정에 두는 자리」): `opencad.` 브라우저 설정 키 38개를
  AutoCAD 변수와 짝지어 도움말 「Saved in」을 보니 Drawing은 DIMLAYER와 도면 비교 변수 10뿐(PICKSTYLE·TRANSPARENCYDISPLAY·ARRAYASSOCIATIVITY·QPMODE·ANNOAUTOSCALE·
  SETBYLAYERMODE·FIELDDISPLAY·OFFSETGAPTYPE·XFADECTL 등은 Registry — 셈 0). `app/dimsmart.ts` DIM 도면층(L)이 도면 A의 값을 도면 B의 새 치수·물음 기본값에 줬고 파일에 남지 않았다.
  근거: DIMLAYER 도움말 「Saved in: Drawing · Initial value: use current」, DXF 머리말 자리 없음 → DICTIONARYVAR(639차 길 `edit/annoscale/vars.ts`). 사전 없는 도면(R12 DXF)은
  그 도면에만 기억. 시험 `tests/app/dimlayerdocs640.test.ts`(진짜 App, 문서 둘 + DXF·DWG 다시 읽기): 고치기 전 6/7 실패, 가드 2(같은 도면 안 값·R12 도면). DIM 안 U가 도면층(L)도 한 단계로 되돌림.
- [ ] 다음 후보(640차, 셈 못 함 — 고치지 않음): ① 도면 비교 변수 10(COMPAREHATCH·COMPARETEXT·COMPARETOLERANCE·COMPAREFRONT·COMPARESHOW1·COMPARESHOW2·
  COMPARESHOWCOMMON·COMPARESHOWRC·COMPARERCSHAPE·COMPARERCMARGIN — 도움말 「Saved in: Drawing」)이 `app/compare-vars.ts` 앞 조각 `opencad.compare.` 한 저장소에
  레지스트리 변수 6(COMPARECOLOR1·COMPARECOLOR2·COMPARECOLORCOMMON·COMPAREPROPS·XCOMPAREENABLE·XCOMPARECOLORMODE — 셈 0)과 함께 브라우저 설정 — 도면 A에서 바꾼 값이
  도면 B의 비교에 쓰이는지 진짜 App 두 문서로 셈(「도면 없어도 되는 투명 명령」 길 — 도면이 없을 때 값을 먼저 정함)(641차가 고침). ② HIDEXREFSCALES(`app/annoscale-core.ts:56`)는
  공식 도움말 쪽이 없어 근거 없음(셈 밖 — 근거가 나오면).
  (702차 덧말: ② **결정(12-11 — 원칙: 저장 위치 근거가 없는 변수는 옮기지 않음 — 이 브라우저 설정 그대로; 검색 둘·읽기 둘에 「Saved in」 없음, 값 뜻
  1 = 숨김은 Autodesk 포럼 요지와 같음 — 가드 `tests/app/openitems702.test.ts`)**)
- [x] 도면 비교의 도면 변수 10을 도면마다 — 도면 변수 사전에(641차 — 작업자가 고름, 640차 다음 후보 ①): `app/compare-vars.ts`가 「Saved in: Drawing」 10(COMPAREHATCH·
  COMPARETEXT·COMPARETOLERANCE·COMPAREFRONT·COMPARESHOW1·COMPARESHOW2·COMPARESHOWCOMMON·COMPARESHOWRC·COMPARERCSHAPE·COMPARERCMARGIN)을 레지스트리 6과 한 브라우저 저장소에
  두어, 도면 A에서 바꾼 값이 도면 B의 비교·물음 기본값에 쓰이고, A 비교 중 B에서 바꾸면 A 비교 설정이 바뀌고, 파일에 남지 않았다. 도면 변수만 DICTIONARYVAR로(새 도우미
  `app/docvars.ts` `docVar`·`setDocVar` — 640차 DIMLAYER도 이 도우미로, 사전 없는 도면은 그 도면 기억), 레지스트리 6은 그대로. 변수 명령·-COMPARE 설정은 활성 도면,
  비교 세션·외부 참조 비교·설정 창은 비교하는 도면, 알림은 그 도면 쪽에만. 도면 변수 명령은 도면이 있어야 함(639차 FIELDEVAL 꼴). 시험 `tests/app/comparevars641.test.ts`
  (진짜 App, 문서 셋 + DXF·DWG 다시 읽기, 진짜 비교 셈): 고치기 전 8/10 실패, 가드 2(같은 도면 안 값·레지스트리 COMPARECOLOR1). 옛 기대 둘(storage369·numfield489) 고침.
- [ ] 다음 후보(641차, 코드 셈 — 고치지 않음): 639차 FIELDEVAL(`app/fieldcmds.ts` `setFieldEval`)은 이름 있는 객체 사전이 없는 도면(R12 DXF)에서 `dictVarOps`가 빈 배열이라
  바꿔도 먹지 않을 수 있음 — 641차 도우미 `setDocVar`로 맞추면 작음(진짜 App으로 먼저 셈)(642차가 고침). 도면 변수를 바꾸면 비교 중 편집 따라가기가 한 번 더 비교할 수 있음(코드 셈 — 알림 글
  「다시 비교했습니다」가 한 줄 더 나오는지 진짜 App으로 셈)(701차가 고침 — 다시 비교하지 않는 표시 설정만 다시 비교·알림 한 번이 더 났음; 다시 비교할 설정 넷은 한 번 그대로).
- [x] 사전 없는 옛 도면(R12)의 FIELDEVAL(642차 — 작업자가 고름, 641차 다음 후보): `fieldEval`·`setFieldEval`이 사전만 읽고 써서 R12 DXF 도면에서 FIELDEVAL 0을 쳐도
  재생성이 필드를 고치고 물음 기본값이 늘 `<31>`이었다 — 641차 `docVar`·`setDocVar`로(같은 셈 한 곳, 사전 없는 도면은 그 도면 기억). 시험 `tests/app/docvars642.test.ts`
  (진짜 App, 문서 셋): 고치기 전 2/7 실패. 같이 센 거리 — 도면 비교 설정의 도면 변수 여럿 한 단계(634·636차 꼴)는 셈 0(-COMPARE 설정(S)은 명령 하나에 변수 하나,
  비교 설정 창은 칸마다 바로 바꿈 — `setCompareVars` 열쇠 여럿 부름 0): 가드 둘(U·REDO 도면 칸 견줌·설정 명령 둘 뒤 U).
- [ ] 결정 거리(642차, 셈만 — 판단 섞임): 사전 없는 도면(R12 DXF)의 도면 변수 바꿈(FIELDEVAL·도면 비교 변수·DIMLAYER — `app/docvars.ts` 기억 갈래)은 확정 작업이 없어 U가
  그 바꿈 대신 앞 명령을 되돌린다(진짜 App 셈 — 필드 넣기 → FIELDEVAL 5 → U 한 번이 필드 넣기를 되돌림). 파일에 자리가 없는 값을 되돌리기에 넣는 작업 종류를 새로 둘지 판단.
  **풀림(701차 — 근거 AutoCAD 「UNDO (Command)」(되돌리지 않는 것 목록에 도면 변수 바꿈 없음); 새 작업 종류 `docVar`로 둠 — 진짜 App 3 가운데 3 틀림)**
- [x] 잠긴 도면층의 객체를 바꾸던 편집 명령(643차 — 작업자가 고름, 새 갈래): CHPROP·CHANGE(특성(P)·변경점)·LAYMCH·LAYCUR가 고른 객체를 잠금으로 거르지 않아
  잠긴 도면층 선의 색·도면층·끝점을 말없이 바꿨다(AutoCAD는 잠긴 도면층 객체를 편집 명령에서 빼고 바꾸지 않음) — 다른 편집 명령(MOVE 등 29곳)과 같은
  `unlockedOnly(app, await ctx.getSelection(…))`로(뺀 수 알림, 같은 셈 한 곳 `app/layers.ts`). 시험 `tests/app/lockedit643.test.ts`(진짜 App 12개): 고치기 전 5/12 실패,
  대조 MOVE·잠기지 않은 도면층 가드 여섯. 이미 다른 꼴로 거르는 길(코드 셈): 특성 팔레트(`propedit.ts` `lockedLayers`)·FIND 바꾸기·표 칸·MLEDIT·-OBJECTSCALE·구속·UPDATEFIELD.
- [ ] 다음 후보(643차, 코드 셈 — 진짜 명령 셈 전): `getSelection`을 쓰면서 잠금 거르기 낱말이 없는 편집 파일 — `app/annoscale.ts`(5곳 — `annoscale-core.ts` 잠금 줄과
  어디서 이어지는지 먼저)(644차가 고침)·`dashcmds-hatch.ts`(4곳)·`hatchcmd.ts`(해치 편집)·`textedit/dom.ts`·`textedit/editor.ts`(글 편집)·`util2-select.ts`·`refedit.ts`(작업 세트)·
  `editcmds2-query.ts`(그룹)·`filecmds-layout.ts`; 그립 끌기·Delete 키·문맥 메뉴 길(`app.ts`·`ui/shell.ts`)도 진짜 App으로 셈(644차 셈 — 이미 거름). 객체를 바꾸지 않는 것(조회·고르기·내보내기·보기)은 셈 밖.
- [x] 잠긴 도면층의 주석 객체를 바꾸던 주석 축척 명령(644차 — 작업자가 고름, 643차 다음 후보): -OBJECTSCALE(추가·삭제)·OBJECTSCALE·AIOBJECTSCALEADD·
  AIOBJECTSCALEREMOVE·ANNORESET·ANNOUPDATE(`app/annoscale.ts`)가 고른 객체를 잠금으로 거르지 않아 잠긴 도면층 주석 문자의 축척 표현·위치·주석 표지를 말없이 바꿨다
  (643차 줄의 「-OBJECTSCALE은 이미 거름」은 코드 셈이 틀렸다 — 진짜 App 셈으로 바뀜). 다섯 명령이 함께 쓰는 `annotativeOf`가 `unlockedOnly`를 한 번 거치고(같은 셈 한 곳),
  ANNOUPDATE만 고르기 뒤 같은 `unlockedOnly`. 시험 `tests/app/lockanno644.test.ts`(진짜 App 16개): 고치기 전 6/16 실패, 대조(Delete 키 → ERASE·GRIPEDIT 신축 —
  이미 거름)·잠기지 않은 도면층 가드 여덟. 그립 끌기는 보통 그립(`modify.ts` 핫 그립·고른 객체)·배열(`assocarray-grips.ts`)·동적 블록(`dynblock.ts`)·표 셀(`tablecell.ts`)·
  여러 단 문자(`mtextcols-grips.ts`)·다기능 그립 메뉴(`gripmenu.ts`) 모두 이미 거르고(코드 셈 — 보통 그립은 진짜 App 셈), 문맥 메뉴(`ctxmenu.ts`)는 명령을 부를 뿐이다.
- [ ] 다음 후보(644차, 코드 셈 — 진짜 명령 셈 전): 643차 줄의 남은 파일 — 해치 편집(`hatchcmd.ts:304`·`dashcmds-hatch.ts` 242·263·303·576 — 경계 고르기면
  객체를 바꾸지 않아 셈 밖일 수 있음)·글 편집(`textedit/`)(646차 셈 — 이미 거름)·그룹(`editcmds2-query.ts` 122·150 — 그룹 구성원은 객체를 안 바꿀 수 있어 근거 먼저)·참조 편집 작업 세트
  (`refedit.ts` 545·774·793)·`util2-select.ts`(288·465)(646차 셈 — SELECT·FILTER 고르기만, 셈 밖)·`filecmds-layout.ts`(304·469 — CHSPACE 꼴이면 객체를 옮김)(304는 646차가 고침 — MVSETUP 객체 삭제, 469는 646차 결정 거리).
- [x] 잠긴 도면층의 객체를 옮기거나 지우던 CHSPACE·MVSETUP 객체 삭제(646차 — 작업자가 고름, 644차 다음 후보): CHSPACE(`app/vpcmds.ts`)와 MVSETUP 객체 삭제(D — 작성(C)·
  제목 블록(T) 옵션, `app/filecmds-layout.ts` `delObjects`)가 고른 객체를 잠금으로 거르지 않아 잠긴 도면층의 객체를 다른 공간으로 옮기거나(지우고 새 핸들로 더함) 말없이 지웠다
  (AutoCAD는 잠긴 도면층 객체를 수정·지우기에서 뺌 — MVSETUP은 ERASE로 지움) — 두 고르기 뒤에 643차와 같은 `unlockedOnly`(새 도우미 0). 시험 `tests/app/lockedit646.test.ts`(진짜 App 14개):
  고치기 전 3/14 실패, 대조(글 편집 — TEXTEDIT 인자 핸들·고르기·SCALETEXT·JUSTIFYTEXT, 이미 거름)·잠기지 않은 도면층 가드 일곱. 글 편집은 `editText` → `editEntityText`·
  블록 속성 `enhancedAttributeEditor`·`selectEditable`·TXT2MTXT·ATTIPEDIT가 모두 이미 거른다(코드·진짜 App 셈).
- [ ] 다음 후보·결정 거리(646차, 코드 셈 — 진짜 명령 셈 전): ① 643·644·646차가 본 파일 밖에서 `ctx.getSelection`·`getEntity` 뒤 잠금 거르기(`unlockedOnly`·`lockedLayer`) 없이
  객체를 바꾸는 명령을 grep으로 한 번 더 모아 진짜 명령으로 셈(그리기 순서 TEXTTOFRONT(`editcmds.ts`)는 AutoCAD가 잠긴 도면층 객체의 그리기 순서를 바꾸는지 근거 먼저)
  (647차 셈 — 잠금 낱말 없는 `src/app` 15파일 가운데 바꾸면서 거르지 않는 길은 PLOTSTYLE 하나, 647차가 고침; TEXTTOFRONT는 그대로).
  ② 결정 거리: MVSETUP 뷰포트 축척(S)(`filecmds-layout.ts` `scaleStep` — 잠긴 도면층 뷰포트의 보기 축척을 AutoCAD가 빼는지 근거 없음)·해치 경계 고르기·REFSET·그룹 구성원
  (객체를 바꾸지 않을 수 있음 — 근거 먼저).
- [x] 잠긴 도면층의 객체를 바꾸던 PLOTSTYLE(647차 — 작업자가 고름, 646차 다음 후보 ①): 고르기(`getSelection(`) 뒤 잠금 낱말이 없는 `src/app` 15파일(다른 세션 몫 `openurl.ts` 뺌)을
  「객체를 바꾸는가·도우미로 이미 거르는가」로 갈라, PLOTSTYLE(`app/filecmds-plot.ts`)만 고른 객체의 플롯 스타일을 잠금으로 거르지 않고 바꿨다(AutoCAD는 잠긴 도면층 객체를
  수정에서 뺌 — 643차 CHPROP 꼴) — 고르기 뒤 같은 `unlockedOnly`(새 도우미 0). 시험 `tests/app/lockplot647.test.ts`(진짜 App 5개): 고치기 전 2/5 실패(잠김·섞어 고름),
  대조 SETBYLAYER(이미 거름)·잠기지 않은 도면층 가드 둘. 나머지 14파일은 고르기만·셈·새 객체·DOM 글 고르기·보기 상태이거나 이미 거름(QUICKPROPERTIES → `propedit.ts` `applyField`)·
  646차 결정 거리(해치 경계·그룹 구성원·REFSET).
- [ ] 다음 후보·결정 거리(647차, 코드 셈 — 진짜 명령 셈 전): ① 잠금 낱말이 있는 `src/app` 파일 안에서도 명령마다 고르기 뒤 거르는지(낱말이 파일 어딘가에 있을 뿐
  모든 명령이 거르는 것은 아님 — 명령별 셈 전)(648차 셈 — 잠금 낱말이 있는 47파일 안에서 객체를 바꾸면서 거르지 않는 길은 뷰포트 특성 길뿐, 648차 결정 거리 ③으로).
  ② AUTOCONSTRAIN·기하 구속(`constraints.ts` — `unlockedOnly` 대신 `lockedInStore`로 잠긴 도면층 객체를 고정으로 다룸)이
  AutoCAD와 같은지 근거 먼저. ③ 결정 거리: CONVERTPSTYLES(고르기 없는 도면 전체 변환 — 잠긴 도면층 객체의 플롯 스타일도 바꿈; AutoCAD가 빼는지 근거 없음).
- [x] 이전(P)·마지막(L) 고르기가 다른 도면의 핸들로 이 도면 객체를 고르던 것(648차 — 작업자가 고름, 648차 지시문 (ㄴ) STEP 469·470차 꼴): 객체 선택 물음의 이전·마지막
  핸들 목록(`lastSelection`·`lastCreated`)이 App 하나에 있어 문서를 바꿔도 남고 지금 도면의 객체 색인으로만 걸러, 도면 A의 핸들 글이 도면 B의 같은 핸들 객체(다른 객체)를
  골랐다(핸들은 도면마다 따로 매김). 이제 문서마다 고르기 단서(`app/app.ts` `pickMemoOf` — 두 이름은 지금 도면의 단서를 읽고 쓰는 접근자)·확정 고리는 그 문서의 단서에
  (`app/edits.ts`). 시험 `tests/app/pickdocs648.test.ts`(진짜 App 3개): 고치기 전 2/3 실패(B의 「P」·「L」이 B의 다른 선을 지움), 같은 도면 대조는 같음.
- [ ] 다음 후보·결정 거리(648차, 코드 셈 — 진짜 명령 셈 전): ① 마지막 점(`App.lastPoint` — LASTPOINT)도 App 하나라 문서를 바꾸면 `@` 상대 좌표·LINE Enter 이어 그리기·
  lisp `LASTPOINT`가 앞 도면의 점을 씀 — AutoCAD LASTPOINT(저장 위치 「Not-saved」)가 도면마다인지 근거 먼저(근거 없으면 결정 거리)(649차 — 도움말은 「Not-saved」뿐이고
  도면마다인지 근거 없음 → 649차 결정 거리 ①로). ② 이전(P)을 공간(모형·배치)을
  바꾼 뒤에도 받는지 — AutoCAD SELECT 이전(P)의 공간 규칙 근거 먼저(지금은 같은 도면의 모든 공간 객체를 받음)(649차가 고침 — 마지막(L)도 함께). ③ 결정 거리: MVIEW 켜기·끄기·뷰 잠금과 `pickVps` 선택(S)이
  잠긴 도면층 뷰포트의 특성을 바꿈(646차 「MVSETUP 뷰포트 축척 S」와 같은 꼴 — AutoCAD가 빼는지 근거 없음).
- [x] 공간을 바꾼 뒤 이전(P)·마지막(L) 고르기가 다른 공간의 객체를 고르던 것(649차 — 작업자가 고름, 648차 다음 후보 ②): 객체 선택 물음의 이전·마지막이 고르기 단서를
  도면의 객체 색인으로만 걸러, 모형에서 고르거나 만든 객체가 배치에서도 골라졌다(배치에서 ERASE 「P」가 보이지 않는 모형 선을, 「L」이 종이 공간의 마지막 선 대신 모형 선을
  지움). AutoCAD SELECT: 이전 선택 세트는 공간을 바꾸면 무시, 마지막은 지금 공간에서 가장 최근에 만든 보이는 객체. 이제 P·L 한 갈래가 같은 거르기(`app/app.ts`
  `requestSelection` — 객체 주인 블록(`session.ownerOf`)이 지금 공간 `st.space`). 시험 `tests/app/pickspace649.test.ts`(진짜 App 4개): 고치기 전 2/4 실패, 고른·만든
  공간으로 돌아온 P·L 대조는 같음. 먼저 App의 `last…` 필드 여덟을 갈라 도면 내용을 쥐는 것은 `lastPoint` 하나 — 근거 없어 결정 거리(아래 ①).
- [ ] 다음 후보·결정 거리(649차): ① 결정 거리: 마지막 점(`App.lastPoint`)·다시 부르기(`App.lastCommand`)를 도면마다 둘지 — AutoCAD LASTPOINT 도움말은 「Saved in:
  Not-saved」(「the last point specified, expressed as UCS coordinates for the current space」)뿐이고 다시 부르기 도움말도 열린 도면마다인지 적지 않음(근거 없음).
  ② 마지막(L)의 끈·동결 도면층 규칙(같은 SELECT 도움말 — 지금은 안 봄; 코드 셈, 진짜 App 셈 전)(650차가 고침). ③ lisp `(ssget "P")`(`app/lisp-host.ts`)·주석 축척 고르기 모음
  (`app/annoscale-core.ts`)이 이전 선택을 공간과 상관없이 받음(코드 셈 — 진짜 App 셈 전).
- [x] 마지막(L) 고르기가 끈·동결 도면층의 객체를 고르던 것(650차 — 작업자가 고름, 649차 다음 후보 ②): L이 고르기 단서를 지금 공간으로만 걸러, 마지막으로 만든 객체가
  꺼지거나 동결된 도면층에 있으면 보이지 않는 그 객체를 ERASE 「L」이 말없이 지웠다. AutoCAD SELECT: 「Last: Selects the most recently created visible object. … its
  layer must not be set to frozen or off.」(잠금은 보임). 이제 `app/app.ts` `requestSelection`의 ALL 도면층 거르기를 지역 함수 `shown` 하나로 올려 ALL·L이 같이 씀
  (이전(P)은 그대로). 시험 `tests/app/picklast650.test.ts`(진짜 App 4개): 끔·동결 고치기 전 2/4 실패, 잠금 SELECT 「L」·켬 ERASE 「L」 대조는 같음.
- [ ] 다음 후보·결정 거리(650차): ① 649차 다음 후보 ③(lisp `(ssget "P")`·lisp 마지막 객체·주석 축척 고르기 모음 — 공간 규칙) 그대로 — AutoLISP `ssget`·`entlast` 도움말이
  공간·보임을 어떻게 다루는지 근거 먼저(함수마다 다를 수 있음 — 코드 셈, 진짜 App 셈 전). ② 결정 거리: 같은 SELECT 도움말의 ALL(「except those objects on frozen or on
  locked layers」 — 끈 도면층 객체는 고르고 잠긴 도면층 객체는 뺌)이 이 앱 ALL(끔·동결 뺌·잠금 받음)과 다름 — 맞추면 ERASE ALL이 끈 도면층 객체를 지우게 되어
  판단 섞임(바꾸면 그때 `shown`을 ALL·L로 나눔). ③ 뷰포트마다 동결(VP 동결)한 도면층의 L은 안 봄(도면층 표의 끔·동결만 — 코드 셈). (651차가 ①의 lisp
  `(ssget "P")`·`(ssget "L")`을 고침 — `entlast`는 도움말대로 그대로, 주석 축척 고르기 모음은 남음)
- [x] 리스프 ssget 「P」·「L」이 다른 공간·보이지 않는 객체를 받던 것(651차 — 작업자가 고름, 650차 다음 후보 ①): AutoLISP `ssget` L 「Last visible object added
  to the database.」·공통 「… ssget filters out objects from the space not currently in effect」, `entlast` 「need not be on the screen or on a thawed layer」.
  649·650차 셈을 `app/docstate.ts` `DocState.inSpace`·`shown` 한 곳으로 올려 객체 선택 P·L·ALL과 리스프(`lisp-host` `previous`·`visible` → `hostfns` ssget
  「L」 = `entlast(d, keep)`)가 같이 씀. 시험 `tests/app/lispssget651.test.ts`(진짜 App + 리스프 6개): 고치기 전 4/6 실패, entlast·같은 공간 P 대조는 같음.
- [ ] 다음 후보·결정 거리(651차): ① 주석 축척 고르기 모음(`app/annoscale-core.ts` `pool` — 이전 선택 + 지금 고름)이 공간을 거르지 않음(코드 셈 — 진짜 App
  셈 전; `DocState.inSpace`를 함께 쓰는 꼴). ② `(ssget "A")`는 `allMain`(모든 공간의 맨 위 객체)을 받음 — 도움말 「All objects are selected.」 + 공통 「지금 공간이
  아닌 객체를 거름」 글로는 지금 공간만이 맞을 수 있으나 「X」(「all entities in the database」)와 갈리는 뜻을 더 봐야 함(코드 셈 — 근거 먼저). ③ 650차 ③(VP
  동결 도면층의 L) 그대로 — SELECT 「frozen」이 뷰포트 동결을 뜻하는지 근거 먼저. 650차 결정 거리(ALL 끔·잠금 규칙)는 그대로.
  (652차 셈: ①은 `findCopySource`가 후보마다 `ownerOf(…) === tableKey(block)`(복사본과 같은 공간 블록)을 이미 봐 다른 공간 객체는 원본이 못 됨 — 코드 셈,
  거르지 않음은 틀린 셈. ②는 같은 Remarks 줄이 「세트는 두 공간을 담을 수 있고 쓸 때 거른다」라 A 결과 자체보다 쓰는 자리가 먼저 — 652차가 고침)
- [x] 리스프 `command`가 다른 공간의 객체를 명령 선택에 넣던 것(652차 — 작업자가 고름, 651차 다음 후보 ② 셈에서 나옴): `app/lisp-host.ts` 객체 선택 갈래가
  핸들이 도면에 있는지만 봐 배치에서 `(command "ERASE" (ssget "X") "")`가 모형 객체도 지움. `ssget` Remarks 「… when the selection set is used in an operation,
  ssget filters out objects from the space not currently in effect」대로 그 한 곳이 `DocState.inSpace`를 씀(「X」·「A」 결과는 그대로). 시험
  `tests/app/lispcmdspace652.test.ts`(진짜 App + 리스프 + ERASE 5개): 고치기 전 4/5 실패, 지금 공간 객체 이름 대조는 같음.
- [ ] 다음 후보·결정 거리(652차): ① 리스프가 「객체 하나」 물음(`lisp-host` `req.kind === 'entity'` 갈래 — FILLET·DIMEDIT 등 객체 하나를 묻는 명령)에 다른
  공간 객체 이름을 넣으면 그대로 받음(코드 셈 — 진짜 App 셈 전; AutoCAD가 이때 무엇을 내는지 근거 먼저). ② `(ssget "A")`를 지금 공간만으로 — 650차 ALL 규칙
  결정 거리와 엮임(그대로). ③ 651차 ③(VP 동결 도면층의 L) 그대로 — 근거 먼저.
  (653차 셈: ①은 Autodesk 도움말(`ssget` Remarks·「About Selecting Objects and Selection Sets」 — 읽기만)이 선택 세트를 명령에 쓸 때만 말하고 객체 이름
  하나를 「객체 하나」 물음에 넘길 때의 공간 규칙은 적지 않음 — 근거 없어 653차 결정 거리 ①로)
- [x] 그립 복사한 주석 객체가 이전 선택의 다른 객체 축척을 받던 것(653차 — 작업자가 고름, 651차 다음 후보 ① 셈에서 나옴): 복사본의 원본 찾기
  (`app/annoscale-core.ts` `findCopySource`)의 고르기 모음이 이전 선택을 지금 고른 것보다 앞에 둬, 이전 선택을 갈음하지 않는 그립 복사(GRIPEDIT 복사(C))가
  복사하지 않은 같은 내용 다른 주석 문자를 원본으로 삼아 복사본의 축척 표현이 그 문자의 것이 됐다. 이제 지금 고른 것이 먼저(한 줄 — COPY 등 물음 명령은
  같음). 다른 공간 객체는 이미 원본이 못 됨(복사본과 같은 공간 블록만 — 651차 ①의 「공간을 거르지 않음」은 진짜 App 셈으로도 틀린 셈, 가드). 시험
  `tests/app/annocopyspace653.test.ts`(진짜 App 5개): 고치기 전 1/5 실패(같은 공간 이전 선택), 다른 공간 두 방향·이전 선택 없음·COPY 대조는 같음.
- [ ] 다음 후보·결정 거리(653차): ① 결정 거리: 리스프 「객체 하나」 물음(`lisp-host` `entity` 갈래)에 다른 공간 객체 이름 — AutoCAD가 이때 무엇을 내는지
  도움말 근거 없음(652차 ①). ② 한 번에 그립(또는 COPY)으로 복사한 같은 내용·다른 축척 주석 객체 여럿은 복사본마다 모음의 첫 원본 축척을 받음(코드 셈 —
  진짜 App 셈 전; 복사 작업이 원본 핸들을 들고 오게 해야 풀려 큼)(655차가 고침 — 짝 표 없이 쓴 수 고르기). ③ 650·651·652차 ③(VP 동결 도면층의 L) 그대로 — 근거 먼저. ④ `(ssget "A")`는
  650차 ALL 규칙 결정 거리와 엮임 그대로.
- [x] 같은 내용·다른 축척 주석 객체 여럿을 한 번에 복사하면 복사본마다 첫 원본의 축척을 받던 것(655차 — 작업자가 고름, 653차 다음 후보 ②): 복사본의 원본 찾기
  (`app/annoscale-core.ts` `findCopySource`)가 모음에서 종류·글·스타일·높이가 같은 첫 객체만 돌려줘, 함께 복사한 다른 원본의 복사본도 첫 원본 축척을 받았다
  (COPY A·B → B 복사본 1:2 빠짐, B·A → A 복사본에 1:2 붙음, 그립 복사도 같음). 복사본 ↔ 원본 짝 표는 없어(`app/modify.ts` `prepareNew`가 원본 사전을 지움)
  한 확정 안에서 원본마다 쓴 수를 세어 가장 적게 쓴 것(같으면 모음 차례)을 고름 — COPY·그립 복사·클래식 배열은 원본 차례로 복사본을 내 제 짝을 받고, 원본 하나의
  복사본 여럿은 전과 같음. 시험 `tests/app/annocopymulti655.test.ts`(진짜 App 6개): 고치기 전 3/5 실패, 대조 둘(하나만 COPY)은 같음, (ㅂ) -ARRAY 가드는 고친 뒤만.
- [ ] 다음 후보·결정 거리(655차): ① 원본 여럿의 복사본이 원본마다 몰려 오는 차례(A1·A2·B1·B2)를 내는 복사 길이 생기면 쓴 수 고르기가 엇갈림(코드 셈 — 이 앱
  COPY·그립 복사·클래식 배열은 엇갈린 차례, 연관 배열은 배열 블록 안이라 고리 밖; 다른 복사 길(대칭 복사·회전 복사(C)·붙여넣기)의 차례는 진짜 App 셈 전) — 복사
  작업이 원본 핸들을 들고 오게 하면 풀림(큼)(656차가 셈 — 대칭·회전 복사·축척 복사·같은 도면 붙여넣기·원형 배열 모두 원본 차례, 엇갈림 0 — 가드). ② 653차 ①·③·④ 그대로(결정 거리·근거 먼저).
- [x] 주석 문자를 축척 복사(SCALE 복사(C)·그립 축척의 복사)하면 복사본이 지금 공간 축척 하나만 받던 것(656차 — 작업자가 고름, 655차 다음 후보 ①의 복사 길을
  셈): 복사본 높이가 원본 × 배율이라 `findCopySource`의 높이 견줌에서 원본을 놓침(원본 하나여도 — B 1:1·1:2의 복사본이 1:1만). 복사 없는 SCALE은 편집을 따라가
  축척 목록을 지킴(대조). 이제 높이까지 같은 원본이 모음에 없을 때만 문자(TEXT·MTEXT)를 글·스타일로 한 번 더 찾음(655차 쓴 수·모음 차례 그대로, 레코드는 닮음
  변환이 높이 비로 키움). 시험 `tests/app/annocopypaths656.test.ts`(진짜 App 9개): 고치기 전 3/8 실패(축척 복사 셋), 대칭·회전 복사·붙여넣기·원형 배열은 같음(가드),
  (ㅈ) 축척 복사본 레코드 = 복사 없이 축척한 원본 레코드는 고친 뒤 더함.
- [ ] 다음 후보·결정 거리(656차): ① 주석 블록 참조(INSERT)의 축척 복사도 같은 꼴(블록·|축척 x| 견줌에서 원본을 놓칠 것 — 코드 셈, 진짜 App 셈 전) — 새로 넣은
  주석 블록 참조도 같은 길(`blockAnnotative`)로 와서 축척을 빼고 찾으면 모음의 다른 축척 참조를 원본으로 삼을 수 있어, 복사와 새로 넣기를 가를 단서(복사 작업의
  원본 핸들 등)가 먼저. ② 축척 복사본 높이가 다른 같은 글 원본의 높이와 우연히 같으면(A 2.5 ×2 = C 5) 첫 찾기가 C를 고름(전에도 같음 — 코드 셈). ③ 다른 도면에서
  붙여넣은 주석 객체의 축척 — 모음이 그 도면 것이라 지금 공간 축척 하나(근거 먼저 — AutoCAD가 원본 도면 축척을 들여오는지 공식 도움말 없음, 결정 거리).
  ④ 653차 ①·③·④ 그대로.
  (657차 셈: ①은 진짜 App으로 틀림 — 축척 복사 셋 꼴에서 B 복사본이 1:2를 잃고, 거꾸로 B를 이전 선택·지금 고름에 둔 채 -INSERT 배율 1로 새로 넣은 참조가 B의
  축척 목록(2)을 받음. 가를 단서가 없어 고치지 않고 결정 거리 ⑪로. ②는 같은 짝 단서가 있어야 — 결정 거리 ⑫로.)
- [x] 변환 쪽 「목록 비우기」 뒤 넣은 파일의 알림 글·써 보기 주소로 연 예제의 보기 링크에 남던 `cmd`(665차 — 리드가 정함, ① STEP 487차에서 온 꼴·② 663차
  다음 후보 ⓐ): ① DWG 버전 변환·PDF 변환 쪽의 비우기는 돌던 일을 멈추지 않아(`convert/queue.ts` `clear` — 차례 번호만) 빈 목록에 넣은 파일을
  「더 넣었습니다」로 알리던 것을 `convert/tool.ts` `addFiles`(`!first && queue.busy`)로 고침 — 고치기 전 진짜 쪽 모듈 12 가운데 4 틀림
  (`tests/convert/clearadd665.test.ts`). ② `?sample&cmd=LINE`로 연 예제(또는 `?open=A&cmd=`로 받은 A) 그대로 복사한 보기 링크가 `cmd`를 담아 받는
  사람의 앱이 그 명령을 시작하던 것을 `app/viewlink-app.ts` `viewBase`(`cmd`는 늘 뺌)로 고침 — 고치기 전 진짜 App 7 가운데 4 틀림
  (`tests/app/viewcmd665.test.ts`). 주소 줄·받기 규칙은 그대로. 바뀐 동작은 CHANGELOG 665차 절.
  다음 후보(665차 셈 — 코드만): ⓐ 변환 쪽 비우기·다시 처리는 돌던 엔진 일을 멈추지 않아 새 목록 첫 파일이 앞 파일 변환이 끝날 때까지 「기다리는 중」
  (큰 도면이면 오래 — 엔진 워커에 일 하나를 멈추는 길이 있는지 먼저; STEP은 해석 취소가 있음 — **풀림(674차 — 워커 끄기, 아래 674차 줄)**) ⓑ 비운 뒤 늦게 끝난 앞 파일은 방문 통계 열기
  (`beginOpen`)를 성공·실패 없이 남김(`convert/queue.ts` `run` — 차례가 바뀌면 `end`를 부르지 않음).
- [x] 다른 도면에서 붙여넣은 주석 객체가 받는 도면 지금 공간 축척 하나만 받던 것(666차 — 리드가 정함, 657차 결정 거리 ⑩ · 사용자 결정 12-10): 클립보드
  (COPYCLIP·CUTCLIP·COPYBASE)가 객체마다 원본 도면의 축척 표현을 들고 오고(`app/annoscale-core.ts` `clipScalesOf`), 다른 도면의 PASTECLIP·PASTEORIG는
  `pasteWithScales`로 원본 짝을 찾아(`findCopySource`와 같은 `sameContent`·`leastUsed`) 원본 지금 표현 이름으로 첫 레코드, 받는 도면 목록에 없는 축척은
  `withList` 리스트 편집 한 번으로 더함(같은 이름이면 받는 도면 것), 남은 표현 `addScales`·받는 도면 공간 축척 `switchScale` — 한 명령 취소 단계.
  고치기 전 진짜 App 두 도면 8 가운데 6 틀림(`tests/app/annopastedoc666.test.ts`). 바뀐 동작은 CHANGELOG 666차 절.
  다음 후보(666차 셈 — 코드만): ⓐ 더한 표현의 자리는 지금 표현에서 시작(원본 도면에서 축척마다 따로 옮긴 문자 자리·치수 문자 자리는 들고 오지 않음 —
  레코드를 받는 도면 축척 핸들로 바꿔 옮기는 길이 필요) ⓑ 다른 도면 붙여넣기에서도 확정 고리가 받는 도면 고르기 모음(`findCopySource`)을 먼저 봐, 받는
  도면 이전 선택에 같은 내용 주석 객체가 있으면 그 축척을 받음(클립보드 짝을 먼저 볼지) **풀림(684차 — 클립보드 짝이 먼저: 진짜 App 7 가운데 4 틀림, 아래 684차 줄)** ⓒ PASTEBLOCK(블록으로 붙여넣기)·비교 쪽 가져오기(`app/compare.ts`)의
  주석 객체는 `pasteWithScales`를 지나지 않음(셈 전 — **비교 가져오기는 풀림(668차)**; PASTEBLOCK은 블록 정의 안 길이라 668차 다음 후보로) ⓓ 주석 블록 참조(INSERT)를 다른 도면에 붙이면 이제 원본 표현 크기 그대로(전에는 받는 도면 축척으로
  다시 키움 — 진짜 App 셈 전, ⑪⑫와 함께 볼 것).
- [x] 주석 객체 복사본의 원본 짝(667차 — 리드가 정함, 657차 결정 거리 ⑪⑫ · 사용자 결정 12-10): 복사 길 `copyEntity`(`edit/geom/query.ts`)가 복사본 → 원본
  객체 짝을 `WeakMap`에 적고(`copySourceOf`), 주석 축척 확정 고리 `findCopySource`(`app/annoscale-core.ts`)가 짝 원본이 이 도면 색인의 그 객체 그대로면 그것만
  씀 — 주석 블록 참조 축척 복사(SCALE C·그립)가 1:2를 잃던 것·축척 복사한 문자가 높이가 우연히 같은 다른 원본을 고르던 것을 고침. 짝 없는 블록 참조는 새
  참조라 고르기 모음에서 찾지 않음(-INSERT가 이전·지금 선택의 같은 블록·배율 참조 축척 목록을 받던 것을 고침). 고치기 전 진짜 App 8 가운데 6 틀림
  (`tests/app/annocopypair667.test.ts`). 리드 단서(`prepareNew`의 원본 핸들)는 `freshEntity`가 핸들을 먼저 비워 쓰지 않음. 바뀐 동작은 CHANGELOG 667차 절.
  다음 후보(667차 셈 — 코드만): ⓐ 같은 도면 붙여넣기(PASTECLIP)는 짝이 클립보드 사본이라 여전히 고르기 모음으로 찾음 — COPYCLIP 뒤 이전 선택이 바뀌면 다른
  같은 블록·배율 참조의 축척을 받을 수 있고, CUTCLIP 뒤 같은 도면 붙여넣기는 원본이 없어 지금 축척 하나(666차 클립보드 축척 표현을 같은 도면에도 쓸지 —
  **CUTCLIP·지운 원본 조각은 풀림(668차)**; 원본이 남았는데 이전 선택이 바뀐 앞 조각은 **풀림(683차 — 같은 도면 붙여넣기 짝은 색인 원본, 아래 683차 줄)**)
  ⓑ 분해(EXPLODE·-INSERT `*이름`)로 나온 안쪽 주석 블록 참조는 짝이 없어 이제 지금 축척(전에는 모음에서 찾음 — 정의 안 참조의 축척 표현을 들고 올지 근거 먼저)
  ⓒ 리스프 `entmake`로 확장 사전 없이 만든 주석 블록 참조는 새 참조로 봄(`(command "COPY" …)`은 `copyEntity`를 지나 짝이 맞음 — 셈 전).
  **(풀림(701차 — 같음, 685차 ⑥ 덧말))**
- [x] 같은 도면에서 잘라 낸·지운 원본의 주석 객체를 붙이거나 비교 도면에서 가져오면 지금 축척 하나만 받던 것(668차 — 리드가 정함, 666차 ⓒ·667차 ⓐ):
  `pasteWithScales`(`app/annoscale-core.ts`)가 같은 도면이어도 원본이 색인에 없으면 클립보드 축척 표현을 쓰고, `pasteSource`는 붙여넣기 짝(클립보드 사본)의
  표현만 씀(내용이 같은 다른 클립보드 객체 표현을 받지 않게). COMPAREIMPORT(`app/compare.ts`)도 같은 감싸기. 고치기 전 진짜 App 9 가운데 6 틀림
  (`tests/app/annopastesame668.test.ts`). 바뀐 동작은 CHANGELOG 668차 절.
  다음 후보(668차 셈): ⓐ PASTEBLOCK(블록으로 붙여넣기·오른쪽 버튼 끌어 놓기의 블록으로 붙여넣기 — `app/modify.ts` `pasteAsBlock`)은 사본을 블록 정의 안에
  넣으며 `prepareNew`가 확장 사전을 지우고 확정 고리는 배치 블록만 봐, 블록 안 주석 문자가 축척 표현을 모두 잃음(진짜 App 셈: 확장 사전 없음·표현 0 —
  AutoCAD가 블록 안 주석 객체 표현을 들고 가는지 근거 먼저; BLOCK 명령 길과 함께 볼 것) ⓑ 같은 도면에서 원본이 남았는데 이전 선택이 바뀌면 여전히 고르기
  모음에서 못 찾아 지금 축척 하나(667차 ⓐ 앞 조각 — 짝이 클립보드 사본이라; 원본 핸들로 색인 객체를 짝으로 볼지 — 코드만).
  — **풀림(683차 — AutoCAD처럼: `pasteWithScales`가 같은 도면 원본 그대로인 짝을 색인 원본으로 적음, 아래 683차 줄)**
- [x] 566~577차 옛 결정 거리 셋을 AutoCAD 쪽으로(669차 — 리드가 정함, 사용자 결정 12-10 「오토캐드와 같은 방향으로」): ① CDORDER 순서 옮기기 단축키는
  결정(그대로 — AutoCAD도 단추만) ② 디자인센터 치수 스타일 설명의 빈 DIMTXT·DIMASZ 「-」를 관리자와 같은 `styleVars` 값으로(`app/designcenter.ts`)
  ③ -STYLE ? 목록 높이·높이 물음 기본값을 `formatLength`(LUNITS·LUPREC — `app/dashcmds-tables.ts`)로. 고치기 전 진짜 App 어긴 것 ② 4·③ 4
  (`tests/app/acadvalues669.test.ts`). 바뀐 동작은 CHANGELOG 669차 절.
  결정 거리(669차 — 리드): 치수 스타일에 없는 변수의 기본값을 MEASUREMENT로 가를지(DIMTXT·DIMASZ 도움말 처음 값 0.18 imperial / 2.5 metric) —
  지금은 관리자·편집 커널(`edit/dim/vars.ts`)·DWG 저장(`io/dwg/writer/tables.ts`)·조회가 영국식 기본값 표 하나, 그리기(`render/build.ts` `dimVars`)는
  기본값 → 머리말 $DIM → 스타일 꼴이라, 가르면 화면만이 아니라 그림·저장이 바뀐다(원칙 부딪침 — 고치지 않음).
  **결정(12-10 — 그대로: 빈 치수 변수는 서식 파일이 아닌 처음 값)** — 미터식 2.5는 새 도면 서식 파일(acadiso.dwt)이 정하는 처음 값이지 빈 변수를
  채우는 값이 아니고(MEASUREMENT 도움말은 해치·선종류 파일 고르기를 말함), 관리자·편집 커널·저장·그리기가 모두 0.18(`DIM_VAR_DEFAULTS`) 하나를 쓴다
  (670차 적음 — 앱 코드 0).
  다음 후보(669차 셈 — 코드만): ⓐ -STYLE 높이 물음 입력이 `Number(r.text)`라 건축·공학 단위 글(`0'-3"`)을 못 읽음(TEXT 높이 물음 `parseFloat`도 같은 갈래)
  — **풀림(670차 — AutoCAD처럼 두 물음을 `parseLength` 한 곳으로)**
  ⓑ 위 그리기 길과 편집 커널이 빈 치수 변수를 다르게 품(머리말 $DIM을 볼지).
  — **풀림(675차 — AutoCAD처럼 채우기 한 곳 `filledDimVars`: 스타일 빈 칸은 처음 값, 머리말은 스타일이 없을 때만; 아래 675차 줄)**
- [x] 문자 높이 물음이 피트-인치·분수 길이 꼴 입력을 못 읽던 것(670차 — 리드가 정함, 669차 ⓐ): -STYLE 높이 물음(`app/dashcmds-tables.ts` `Number`)과
  TEXT 높이 물음(`app/textedit/commands.ts` `askLength` `parseFloat`)을 다른 길이 물음(383차)과 같은 `parseLength` 한 곳으로. 고치기 전 진짜 App 어긴 것 6
  (-STYLE 건축 `0'-3"`·`3"`·`1/2` 거절, TEXT 건축 `0'-3"` 거절·`1'` → 1·`1/2` → 1 — `tests/app/heightinput670.test.ts`). 근거: AutoLISP getdist 「The user
  can also specify a distance by entering a number in the AutoCAD current distance units format.」 바뀐 동작은 CHANGELOG 670차 절.
  같은 차수 적기(앱 코드 0): 669차 결정 거리(빈 DIMTXT·DIMASZ) → 결정(12-10 — 그대로)·602차 결정 거리(해치 그립) → 결정(12-10 — 그대로).
  결정 거리(670차): 십진 도면(LUNITS 2)에서 피트-인치 입력(`0'-3"`)을 받을지 — Autodesk 지원 글 요지는 십진 도면이면 받지 않음; 앱은 383차부터 모든 길이
  물음이 `parseLength`로 단위와 상관없이 받음(두 높이 물음도 이제 같음) — 바꾸면 모든 길이 물음이 바뀌어 리드 몫.
  — **결정(12-10 — 그대로: 모호하지 않은 입력은 받음)**(671차 적음 — 앱 코드 0).
  다음 후보(670차 셈 — 코드만): ⓐ 비연관 해치의 조각 그립(AutoCAD 「linear segment grip」 — 호로 바꾸기·꼭짓점 더하기)이 없음(`edit/geom/grips.ts`
  `hatchGrips`는 꼭짓점만 — 폴리선 경로는 LWPOLYLINE `segmentGrip`을 다시 쓸 수 있음; 모서리 경로 원호·타원·스플라인 끝은 그립도 없음).
- [x] 옛 결정 거리 적기 — MTEXT 분해가 TEXT로 못 담는 꼴 다섯·십진 도면 피트-인치 입력(671차 — 리드가 정함, 사용자 결정 12-10 「오토캐드와 같은
  방향으로」 — 앱 코드 0): 588~592차 결정 거리(양쪽 정렬 빈칸 늘림·자간 `\T`·배경 채움 `backgroundFlags` 1·2·테두리 16·글꼴 조각 `\f`)를 AutoCAD
  EXPLODE 도움말 「Explodes into text objects.」와 같은 쪽 2D Polyline 「Discards any associated width or tangent information.」로 닫음 — 결정(12-10 —
  그대로: 분해 결과는 줄·서식 조각마다 TEXT만, 못 담는 꼴은 버림; 배경 채움은 「A background mask can only be applied to multiline text objects」 —
  AutoCAD도 잃음, 나머지 넷은 AutoCAD 원칙 — 문장 없음). 지금 동작을 진짜 App 가드로 굳힘(`tests/app/mtextexplodeloss671.test.ts` 8개 — 고치기 전 셈 0).
  670차 결정 거리(십진 도면 피트-인치 입력) → 결정(12-10 — 그대로: 모호하지 않은 입력은 받음). 앱 안에서 갈리는 점(리드 몫 — 고치지 않음): 591차
  밑줄·윗줄·취소선은 분해가 LINE으로 남기고 테두리는 버림.
  다음 후보(671차 셈 — 시험으로 봄, 분해 아님 — 그리기): 테두리만 켠 MTEXT(`backgroundFlags` 16, 채움 1·2 없음)는 그림에 테두리가 없음 — `render/build.ts`
  `mtext`의 테두리 긋기(`lay.frame`)가 배경 상자 갈래(`if (lay.background)`) 안에 있고 `text/layout.ts` 상자 셈도 `p.background`일 때만; AutoCAD는
  「To add a frame to the text object, set Text Frame to Yes.」 — 배경 마스크와 따로 켜는 특성. — **풀림(672차 — 아래 672차 줄)**.
- [x] 테두리만 켠 MTEXT(`backgroundFlags` 16, 채움 1·2 없음)에 그림 테두리가 없던 것(672차 — 리드가 정함, 671차 다음 후보): `render/build.ts` `mtext`가
  상자를 채움 또는 테두리일 때 요청하고(`backgroundFlags & 19`) 채움 삼각형만 채움 깃발(`& 3`) 안으로 — 배치(`text/layout.ts`) 상자 셈은 한 곳 그대로,
  여백은 객체 배율(`backgroundScale` — Border Offset Factor, 테두리만일 때 문장 없음 → AutoCAD 원칙: 마스크를 켜고 꺼도 테두리 자리 그대로).
  채움+테두리(17·18)·채움만(1·2)·0은 그대로(가드). 화면·휴대폰 보기·PDF 내보내기는 같은 장면(`SceneBuilder` — 테두리 긋는 자리 하나)이라 함께 풀림.
  고치기 전 진짜 App 장면 9 가운데 3 틀림(`tests/app/mtextframe672.test.ts`). 바뀐 동작은 CHANGELOG 672차 절. 다음 후보(코드만): 없음 — 671차
  「밑줄 LINE ↔ 테두리 버림」 갈림(분해 쪽)은 리드 판단 그대로.
- [x] 변환 쪽 「목록 비우기」·다시 처리가 돌던 엔진 변환을 멈추지 않아 새 파일이 앞 파일 끝을 기다리던 것·「링크 복사」 인자 가드(674차 — 리드가 정함,
  665차 다음 후보 ⓐ·663차 다음 후보 ⓑ): ① 엔진 워커는 메시지를 하나씩 끝까지 처리해 일 하나만 멈출 길이 없어 `app/engine.ts` `EngineClient.cancel`(기다리는
  요청이 있을 때만 워커를 끄고 그 요청을 옛 「멈췄습니다」 오류로 끝냄 — 다음 요청이 새 워커)을 `convert/tool.ts` `ToolSpec.abort`로 비우기·다시 처리 뒤 부름
  (버전 변환은 엔진 `cancel`, PDF는 `PdfMaker.cancel` — 워커를 껐으면 보관한 SHX 글꼴 다시 넣기, `lazyWork`가 넘김). 고치기 전 9 가운데 9 틀림
  (`tests/convert/clearabort674.test.ts`). ② 「링크 복사」(`copyOpenLink`)는 지금 도면의 `?open=`만 담음 — 셈 0, 가드(`tests/app/openlinkargs674.test.ts`).
  바뀐 동작은 CHANGELOG 674차 절. 다음 후보(674차 셈 — 코드만): ⓐ PDF 쪽 첫 파일이 PDF 만들기 조각 받기(`lazyWork` load)·보관 글꼴 읽기(`restoreFonts`)
  단계(엔진 요청 전)에 있을 때 비우면 끊기가 닿지 않아 그 뒤 열기가 그대로 돎 — **풀림(679차 — 끊은 횟수로 앞 단계 뒤 열기를 보내지 않음, 아래 679차 줄)** ⓑ 665차 ⓑ(비운 뒤 늦은 앞 파일의 방문 통계 열기 남김)는 그대로.
- [x] 치수 스타일에 없는 치수 변수를 그리기·분해는 머리말 값, 편집 커널·관리자·DWG 저장은 처음 값으로 달리 채우던 것(675차 — 리드가 정함, 669차 다음 후보 ⓑ):
  그리기(`render/build.ts` `dimVars` — 공차·옛 지시선·간단한 치수 그림)와 조회(`app/inquiry.ts` `dimVars` — 공차·지시선 분해·대칭, 표시 숫자)가 스타일 앞에
  머리말 `$DIM…`을 깔아, 스타일에 DIMTXT가 없고 머리말이 2.5인 도면의 공차 글이 2.5(치수 글·관리자 0.18)였다가 DWG 저장 뒤 0.18로 바뀌던 것을 채우기 한 곳
  `filledDimVars`(`edit/dim/vars.ts` — 기본값 + 스타일, 머리말은 스타일이 없을 때만 — AutoCAD 「About Overriding a Dimension Style」: 머리말 치수 변수가 스타일과
  다르면 재지정)로. 고치기 전 진짜 App 다섯 자리 가운데 2 틀림(`tests/app/dimfill675.test.ts`). 옛 기대 하나(`tests/app/tolstyle585.test.ts` 견줌 스타일에 DIMGAP).
  바뀐 동작은 CHANGELOG 675차 절. 다음 후보(675차 셈 — 코드만): ⓐ 그리기 `dimVars`는 표에 없는 스타일이면 STANDARD, 편집 커널 `rawDimVars`는 머리말로 물러남
  (스타일 이름이 표에 없는 치수 — 고르는 차례가 둘) — **풀림(676차)** ⓑ 그리기 `dimVars`는 R14 이전 스타일의 DIMUNIT·DIMFIT 옮기기와 스타일 확장 자료(DIMLTYPE 등)를 보지 않음
  (편집 커널 `styleVars`만 봄) — **풀림(676차)**.
- [x] 표에 없는 치수 스타일 이름의 고르는 차례와 R14 이전 스타일 옛 변수·스타일 확장 자료가 그리기·편집 커널·조회에서 갈리던 것(676차 — 리드가 정함, 675차 다음 후보 ⓐ·ⓑ):
  ⓐ 고르기 한 곳 `dimStyleOf`(`edit/dim/vars.ts` — 하위 스타일 ?? 그 이름(빈 이름 Standard) ?? STANDARD)를 그리기(`render/build.ts` `dimVars`)·편집 커널
  (`rawDimVars`·측정 몫 `rawLfac`)·조회(`app/inquiry.ts` `dimVars` — `drawnDimVars`는 그 이름만)가 씀 — 전에는 편집 커널·조회가 머리말로 물러나 같은 이름의
  공차(STANDARD)와 치수(머리말 글 높이·자릿수)가 달랐다. AutoCAD 원칙 — 문장 없음(처음 치수 스타일 STANDARD·이 앱 AUDIT도 STANDARD), 리드 판단대로
  그림을 바꾸지 않는 STANDARD 쪽. 고치기 전 진짜 App 15자리 가운데 4 틀림(`tests/app/dimstylename676.test.ts`). 옛 기대 둘(`tests/dim/dimvars-cache.test.ts`·
  `tests/dim/dimlfac145.test.ts`). ⓑ 스타일에서 오는 값 한 곳 `dimStyleVars`(옛 `styleVars` — 이름만 내보냄)를 그리기·조회도 씀 — 전에는 R14 스타일 치수의
  조회 숫자가 십진(블록은 건축 단위). 고치기 전 16자리 가운데 6 틀림(`tests/app/dimstyleold676.test.ts`), 그림 셈 0(그리기는 옮기는 변수를 읽지 않음).
  바뀐 동작은 CHANGELOG 676차 절. 다음 후보(676차 셈 — 코드만): ⓐ 스타일 확장 자료 목록(`edit/dim/extras.ts` 209줄 꼴)·DWG 저장 스타일 핸들(`io/dwg/build.ts`
  664줄 꼴)·-DIMSTYLE 목록(`app/dashcmds-tables.ts` 462줄 꼴)은 아직 그 이름만 봄(표에 없는 이름이면 STANDARD로 물러나지 않음) — **풀림(677차)**(확장 자료·
  -DIMSTYLE; DWG 자리는 읽기였고 앱 저장 길 셈 0 — 가드) ⓑ 조회 `dimVars`는 객체 재지정의
  핸들 코드(340~347)·옛 DIMUNIT 재지정(270)·객체 확장 자료를 편집 커널처럼 풀지 않음 — **풀림(677차)**.
- [x] 남은 치수 스타일 고르기 자리와 조회의 객체 재지정 풀기(677차 — 리드가 정함, 676차 다음 후보 ⓐ·ⓑ): ⓐ 스타일 확장 자료(`edit/dim/extras.ts`
  `styleXNumber` — 꺾기 높이 DIMJAG·끊기 크기 DIMBREAK)와 -DIMSTYLE <치수 선택>(`app/dashcmds-tables.ts` `pickStyle`)이 `dimStyleOf(doc, { dimStyle })`
  (부모 이름 ?? STANDARD — 하위 스타일은 전처럼 안 봄). 고치기 전 6자리 가운데 2·9자리 가운데 3 틀림(`tests/app/dimstylepick677.test.ts`). DWG 걸이선
  자리(`io/dwg/build.ts` 664줄 꼴)는 저장이 아니라 DWG 읽기 — 앱 쓰기가 표에 없는 이름을 STANDARD 핸들로 적어 다시 읽은 셈 0(AC1015·AC1032 가드).
  ⓑ 조회 `dimVars`가 편집 커널 `rawDimVars` 한 곳을 부름 — 고치기 전 25자리 가운데 5 틀림(`tests/app/dimoverride677.test.ts` — 옛 DIMUNIT 270 조회
  숫자 `10.1235` ↔ 블록 `0'-10 1/8"`·340·345 핸들·객체 확장 자료 DIMLTYPE). 바뀐 동작은 CHANGELOG 677차 절. 다음 후보(677차 셈 — 코드만):
  ⓐ DWG 읽기 걸이선 길이(`io/dwg/build.ts` 664줄 꼴)는 풀리지 않는 스타일 핸들(빈 이름 — 다른 프로그램 DWG)이면 DIMASZ 0.18·DIMSCALE 1이고
  그림은 STANDARD — 앱 저장으로는 못 만들어 진짜 App 셈 길 없음(표본 DWG 필요) ⓑ 같은 자리가 지시선 하위 스타일($7)의 DIMASZ를 보지 않음(그림
  `render/build.ts` 지시선은 `subtype: 'LEADER'`로 하위 스타일) — 바꿀지는 판단 거리 ⓒ 블록 없는 치수의 간단 그리기(`render/build.ts`
  `simpleDimension` — 생성기가 실패할 때만)와 그리기 `dimVars`(공차·옛 지시선)는 아직 재지정 날 값(340 DIMTXSTY 핸들이면 글 스타일을 못 찾음)
  — **풀림(678차)**.
- [x] 그리기 치수 변수의 객체 재지정 풀기(678차 — 리드가 정함, 677차 다음 후보 ⓒ): 그리기 `render/build.ts` `dimVars`(간단 그리기·옛 지시선·
  공차)가 편집 커널 `rawDimVars` 한 곳을 부름(스타일이 없을 때 머리말을 훑는 준비 일 셈은 그대로). 고치기 전 진짜 App 7자리 가운데 2 틀림
  (`tests/app/dimdraw678.test.ts` — 340 DIMTXSTY 핸들 재지정의 간단 그리기 글이 글 스타일 없음; 342·341 화살 핸들·270·객체 확장 자료 DIMLTYPE은
  셈 0). 장면 짓기(간단 그리기 치수 2천·옛 지시선 2천) 41.7 → 45.9 ms(1.1배 — 캐시 길 없이). 바뀐 동작은 CHANGELOG 678차 절. 다음 후보(678차 셈
  — 코드만): ⓐ 공차(`TOLERANCE`)는 모델에 재지정 칸이 없고 DXF·DWG 읽기(`parseDimOverrides` — `io/dxf/entities.ts`·`io/dwg/build.ts`)가
  DIMENSION·LEADER의 DSTYLE 재지정만 풀어, 공차 객체의 치수 변수 재지정(있다면)은 읽을 때 버려짐 — AutoCAD가 공차에 DSTYLE 재지정을 쓰는지
  근거·표본 필요 ⓑ 간단 그리기의 치수 화살은 부모 객체 없이 `arrowAt`을 불러 DIMBLK 블록 화살을 그리지 않고 기본 화살, 숫자는 DIMLUNIT을
  보지 않음(생성기가 실패하는 꼴에서만 — 판단 거리).
- [x] PDF 변환 쪽 엔진 요청 전 단계의 비우기·다시 처리·뷰포트 객체 찾기 셈(679차 — 리드가 정함, 674차 다음 후보 ⓐ·662차 다음 후보 ⓑ):
  ① PDF 만들기 모듈 받기(`convert/pdf-page.ts` `lazyWork`)·보관 SHX 글꼴 읽기(`convert/pdf-make.ts` `PdfMaker.restoreFonts`) 중에 비우거나
  다시 처리하면 끊을 엔진 요청이 없어 그 단계 뒤 버려진 차례의 열기를 보내고 새 파일이 그 끝을 기다리던 것을, 둘 다 끊은 횟수를 세어
  앞 단계 뒤 열기를 보내지 않게 고침(새 원문 0). 고치기 전 9 가운데 6 틀림(`tests/convert/prestagecancel679.test.ts` — 버전 변환 쪽
  바이트 읽기는 차례가 이미 거름, 셈 0 가드). ② `app/view.ts` `msInfo`는 핸들 색인(`entityIndex`)으로, `DocState.msViewportEntity`는 배치
  블록 객체 목록(`tableKey`)으로 뷰포트를 찾음 — 핸들은 들어갈 때 그 객체 핸들 그대로·색인 열쇠도 같은 핸들(대문자 16진)·`msInfo`는 배치
  이름을 안 써 대소문자로 갈리는 꼴 0, 앱 코드 0. 바뀐 동작은 CHANGELOG 679차 절. 다음 후보(679차 셈 — 코드만): ⓐ `msInfo`·
  `msViewportEntity` 같은 셈 두 곳(동작 같음 — 모을지는 리드 판단) ⓑ 한 핸들을 두 객체가 나눠 쓴 파일이면 색인은 뒤 블록 객체가 이겨
  `msInfo`가 뷰포트를 못 찾을 수 있음(AutoCAD 명령이 만들지 않는 값 — 규격 밖, 표본 없음).
- [x] 배치 뷰포트 안 객체 선택 「ALL」·리스프 `(ssget "A")`의 뷰포트 동결 도면층(681차 — 리드가 정함, 662차 다음 후보 ⓐ): MSPACE에서 ALL
  (`allPick`)·ssget 「A」(`thawed`)가 도면층 표 동결만 봐 그 뷰포트에 VPLAYER로 동결한 도면층의 모형 객체까지 고르던 것(ERASE 「ALL」이 보이지
  않는 선을 지움)을 `app/docstate.ts` `vpFrozen`(뷰포트 찾기는 `msViewportEntity` 한 곳, 모형 공간 객체만 — `shown`·`thawed`가 같이 씀)으로
  고침. 근거: SELECT 「All … except those objects on frozen or on locked layers.」 + VPLAYER Freeze 「Objects on frozen layers are not displayed,
  regenerated, or plotted.」(VP 동결도 같은 낱말·그 뷰포트에서 같은 결과 — 선택 문장은 도움말에 없음, 662차 원칙과 같은 쪽). 고치기 전 진짜 App
  8 가운데 3 틀림(`tests/app/vpfrozenall681.test.ts` — 동결 안 한 뷰포트·모형 탭·종이 공간·MSPACE 중 종이 객체·도면층 표 동결은 가드).
  바뀐 동작은 CHANGELOG 681차 절. 다음 후보(681차 셈 — 코드만): ⓐ 658차 다음 후보 ⓐ(QSELECT·SELECTSIMILAR·FILTER 등 「모두」 꼴)가 MSPACE
  VP 동결을 어떻게 보는지도 그 셈 때 함께(이번엔 셈 안 함) — **풀림(682차 — QSELECT 전체 도면·SELECTSIMILAR·SELECTALL이 `allPick` 한 곳)**.
- [x] QSELECT 「전체 도면」·SELECTSIMILAR·SELECTALL(Ctrl+A)의 도면층 규칙(682차 — 리드가 정함, 658차 다음 후보 ⓐ·681차 다음 후보 ⓐ): 세 「모두」 꼴
  고르기가 끈 도면층 객체를 빼고 잠긴 도면층 객체를 받으며 MSPACE VP 동결을 안 보던 것(QSELECT·SELECTSIMILAR는 `app/util2-ui.ts` `spaceHandles`,
  SELECTALL은 `app/commands.ts`)을 객체 선택 「ALL」과 같은 셈 한 곳(`DocState.allPick`)으로 고침. 근거: 세 도움말에 도면층 상태 문장 없음 —
  AutoCAD 원칙(같은 「모두」 꼴 = SELECT 「All … except those objects on frozen or on locked layers.」). FILTER(「적용」 뒤 객체 선택 물음 —
  「The current filter is used on the objects you select.」)·리스프 `(ssget "X")`(「Entire database.」)는 그대로, `-LAYER` 도면층 객체 고르기 꼴은
  없음(셈 0). 고치기 전 진짜 App 11 가운데 6 틀림(`tests/app/allforms682.test.ts` — FILTER·ssget X·QSELECT 현재 선택·동결 안 한 뷰포트는 가드).
  바뀐 동작은 CHANGELOG 682차 절. 다음 후보(682차 셈 — 코드만): ⓐ SELECTALL은 장면 객체를, QSELECT·SELECTSIMILAR는 문서 블록 객체를 훑고
  숨긴 객체(HIDEOBJECTS)는 QSELECT·SELECTSIMILAR가 `hiddenObjects`로 직접 빼고 SELECTALL·객체 선택 「ALL」(장면 + 편집 겹)은 장면(엔진
  `hide`)에 맡김 — 범위 셈이 셋(도면층 규칙은 한 곳) — 모을지는 셈 뒤 리드 판단 ⓑ SELECTSIMILAR 도움말은 「current drawing」(지금 공간이라 적지 않음) — 이 앱은 지금 공간만
  (공간 규칙은 이번에 바꾸지 않음 — AutoCAD 동작 근거 먼저). — **ⓐ 풀림(695차 — `DocState.allRange` 한 곳) · ⓑ 결정(12-11 — 원칙: 지금 공간 —
  682차 그대로)**
- [x] 같은 도면에 붙여 넣은 주석 객체가 이전 선택이 바뀌면 원본의 축척 표현을 놓치던 것(683차 — 작업자가 고름, 668차 다음 후보 ⓑ = 667차 다음 후보
  ⓐ 앞 조각): 같은 도면 붙여넣기 짝(클립보드 사본)을 확정 고리 `findCopySource`가 고르기 모음(지금 고름 + 이전 선택)에서 내용으로만 찾아,
  COPYCLIP 뒤 다른 객체를 고르면 지금 축척 하나만 받거나 내용이 같은 다른 주석 객체의 표현을 받던 것을 `pasteWithScales`가 같은 도면·원본
  그대로인 짝을 색인 원본으로 적어(`pasting.live`) 그 원본을 짝으로 보게 고침(COPY 길과 같은 갈래). 고치기 전 진짜 App 8 가운데 3 틀림
  (`tests/app/pastepair683.test.ts` — 이전 선택 그대로·CUTCLIP·다른 도면·주석 아닌 문자·명령 취소는 가드). 후보 고르기: 661~682차 남은 다음 후보
  가운데 판단·근거·표본·큰 것(661 ⓑ·662 ⓑ·666 ⓐⓓ·667 ⓑⓒ·668 ⓐ·670 ⓐ·677 ⓐⓑ·678 ⓐⓑ·679 ⓐⓑ·682 ⓐⓑ)과 통계(665 ⓑ)는 뺌.
  바뀐 동작은 CHANGELOG 683차 절. 다음 후보(683차 셈 — 코드만): ⓐ 666차 ⓑ(다른 도면 붙여넣기에서 확정 고리가 받는 도면 고르기 모음을
  클립보드 짝보다 먼저 봄 — 같은 자리, 이번엔 셈 안 함 — **풀림(684차)**) ⓑ 같은 도면에서 원본이 그대로면 붙일 때의 원본 표현을 옮김 — COPYCLIP 뒤 원본 축척을
  바꾸면 클립보드에 담은 때의 표현과 다름(AutoCAD 클립보드는 담은 때 그대로일 것 — 근거·셈 전) ⓒ 661차 ⓐ(최근 입력·최근 명령 도면마다 —
  INPUTHISTORYMODE 근거 먼저).
- [x] 클립보드 표현으로 붙인 주석 객체가 받는 도면 이전 선택의 같은 내용 객체 표현을 받던 것(684차 — 작업자가 고름, 666차 다음 후보 ⓑ = 683차
  다음 후보 ⓐ): 다른 도면 붙여넣기(666차)와 같은 도면에서 잘라 낸·지운 원본의 붙여넣기(668차)도 확정 고리 `findCopySource`가 받는 도면 고르기
  모음(지금 고름 + 이전 선택)을 클립보드 짝보다 먼저 봐, 이전 선택에 같은 내용 주석 객체가 있으면 그 표현을 받던 것을 짝이 클립보드 표현을 가진
  붙여넣기 사본(`pasting.scaleOf`)이면 고르기 모음을 보지 않게 고침(확정 고리가 `pasteSource`로 받음). 고치기 전 진짜 App 7 가운데 4 틀림
  (`tests/app/pastedocsel684.test.ts` — 이전 선택에 같은 글 없음·주석 아닌 문자·명령 취소는 가드). 후보 고르기: 683차 후보 표의 남은 넷 가운데
  683 ⓑ·661 ⓐ(근거 먼저)·660 ⓐ(판단 섞임)는 셈하지 않음. 바뀐 동작은 CHANGELOG 684차 절.
  다음 후보(684차 셈 — 코드만): ⓐ 683차 ⓑ(COPYCLIP 뒤 원본 축척을 바꾼 꼴 — AutoCAD 클립보드가 담은 때 그대로인지 근거 먼저) ⓑ 661차 ⓐ(최근 입력·
  최근 명령 도면마다 — INPUTHISTORYMODE 근거 먼저) ⓒ 660차 ⓐ(LAYVPI·도면층 특성 관리자 VP 동결 칸의 잠긴 뷰포트 — 잠금을 뷰포트 도면층으로 볼지
  대상 도면층으로 볼지 판단 섞임) ⓓ 주석 블록 참조(INSERT)를 다른 도면에 붙일 때 받는 도면 이전 선택에 같은 블록·배율 참조가 있는 꼴(같은 고침을
  지나나 진짜 App 셈 전 — 블록 정의 옮김과 함께 볼 것).
- [ ] DWG 후보 바닥·사용자 결정 거리 모음(685차 — 작업자가 고름, 후보 고르기 셋째 — 684차 다음 후보 ⓓ·ⓐ·ⓑ): 앱 코드 0. ⓓ 주석 블록 참조(INSERT)를
  다른 도면에 붙일 때 받는 도면 이전 선택에 같은 블록·배율 참조가 있는 꼴을 진짜 App으로 셈 — 7 가운데 0 틀림(`tests/app/pasteinsertdoc685.test.ts` —
  붙인 참조는 받는 도면의 같은 이름 블록 정의를 쓰고, 짝이 클립보드 표현을 가진 사본이라 684차 `findCopySource` 거르기를 지나 클립보드 표현 1:1·1:2;
  받는 도면 참조가 1:2만·받는 도면에 블록 없음(정의를 옮기고 옮긴 정의도 주석)·같은 도면 CUTCLIP·지운 원본·원본 그대로(683차)·명령 취소도 같음) — 가드로 굳힘.
  ⓐ 683차 ⓑ: COPYCLIP·CUTCLIP·「Accessing Data from the Clipboard」 도움말에 클립보드가 담은 때 그대로인지 문장 없음. 고치려면 683차 `live`(같은 도면
  원본이 그대로면 색인 원본 레코드를 옮김 — 축척마다 자리까지)와 부딪치고 클립보드가 레코드 사본을 들어야 해 큼 — 고치지 않음(아래 ⑮).
  ⓑ 661차 ⓐ: INPUTHISTORYMODE 「History of recent input for all commands in the current session」(Saved in: Registry) — 도면마다라는 문장이 없고
  「current session」은 지금 동작(`App.recentInputs`·`recentCommands` 앱 하나)과 같음 — 고칠 것 없음(비트 2 「for the current command」 목록은 새 기능 꼴).
  661~685차 남은 판단·근거·표본·큰 것(줄 · 요약 · 정해야 할 것 · 풀리는 근거):
  ① 660차 ⓐⓑⓒ — LAYVPI·도면층 특성 관리자 VP 동결 칸의 잠긴 뷰포트·치수 구속의 잠긴 선(진짜 App 셈 길 없음 — 과도 구속 대화 상자 길)·구속 고리
  `lockedInStore` 같은 셈 두 곳 · 잠금을 뷰포트 도면층으로 볼지 대상 도면층으로 볼지·모을지 · LAYVPI 잠금 문장(없으면 리드 판단).
  — **풀림(690차 — 근거: LAYVPI 도움말 「This command automates the process of using VP Freeze in the Layer Properties Manager.」(잠금 문장 없음 —
  660차 원칙)·포럼 「if pspace vport is on a locked layer, then you cannot display lock the vport」(잠금은 뷰포트 자신의 도면층); LAYVPI·관리자 VP 동결
  메뉴는 잠긴 도면층 뷰포트를 빼고, 치수 구속은 가드 + `lockedInStore` 한 곳으로 모음; 진짜 App 13 가운데 3 틀림 `tests/app/lockvpi690.test.ts`)**
  ② 661차 ⓑ — 도면이 하나도 없을 때 다시 부르기는 옛 동작(마지막으로 쓴 값) · 그대로 둘지 · AutoCAD 도면 없는 상태 문장.
  — **풀림(695차 — 근거: 「About Working in a Zero Document State (VBA)」 「AutoCAD does not have a command line in a zero document state.」;
  도면 0이면 다시 부를 명령·마지막 점 없음(`recall` = `pickMemoOf(active)` 한 곳), 진짜 App 5 가운데 3 틀림 `tests/app/nodocrecall695.test.ts`)**
  ③ 666차 ⓐ — 다른 도면 붙여넣기에서 더한 축척 표현의 자리가 지금 표현에서 시작(축척마다 옮긴 문자·치수 문자 자리를 들고 오지 않음) · 들고 올지(레코드를
  받는 도면 축척 핸들로 바꿔 옮기는 길 — 큼) · 붙여넣기가 축척마다 자리를 지킨다는 AutoCAD 문장 또는 표본. — **풀림(687차 — 근거: ANNORESET
  「The location of each scale representation of an annotative object can be adjusted using grips.」·「About Using the Clipboard」 「It retains all
  relevant object information」; 문자 TEXT·MTEXT는 클립보드가 복사한 때 레코드를 들고 와 받는 도면 축척 핸들로 바꿔 옮김, 진짜 App 9 가운데
  6 틀림 `tests/app/clipreps687.test.ts`; 블록 참조·치수·해치·다중 지시선은 687차 다음 후보)**
  ④ 666차 ⓓ — 주석 블록 참조를 다른 도면에 붙이면 원본 지금 표현 크기 그대로(전에는 받는 도면 축척으로 다시 키움 — 진짜 App 셈 전) · 받는 도면 축척 표현
  크기로 맞출지 · 붙여넣은 주석 블록 참조 크기 문장. — **풀림(686차 — 근거: 「About Scaling Annotation」 「Annotative objects are scaled according to
  the current annotation scale if they have a corresponding scale representation.」·「If they do not, … the annotation scale in which they were created.」;
  진짜 App 6 가운데 0 틀림 — 받는 도면 지금 축척 표현이 있으면 그 크기·없으면 원본 표현, 가드 `tests/app/pasteinsertsize686.test.ts`)**
  ⑤ 667차 ⓑ — 분해(EXPLODE·-INSERT `*이름`)로 나온 안쪽 주석 블록 참조는 짝이 없어 지금 축척 · 정의 안 참조의 축척 표현을 들고 올지 · EXPLODE 주석 객체 문장.
  — **풀림(688차 — 근거: EXPLODE 도움말 「If a block contains a polyline or a nested block, exploding the block exposes the polyline or nested block
  object」 — 안쪽 객체는 그대로 드러남; 바깥이 주석이면 「Other scale representations are removed.」; 분해 짝(`explodedFrom`) → 확정 고리가 정의 안
  레코드를 닮음 변환으로 옮김, 안쪽 주석 문자도 함께, 진짜 App 7 가운데 4 틀림 `tests/app/explodenested688.test.ts`)**
  ⑥ 667차 ⓒ — 리스프 `entmake`로 확장 사전 없이 만든 주석 블록 참조는 새 참조(지금 축척 — 셈 전) · 그대로 둘지 · entmake 주석 객체 문장.
  — **풀림(701차 — 같음; 근거 「Create Annotative Blocks and Attributes」 — 주석 블록 참조는 넣을 때 지금 주석 축척; 진짜 App 4 가운데 0 틀림 — 가드
  `tests/app/openitems701.test.ts` A)**
  ⑦ 668차 ⓐ — PASTEBLOCK(블록으로 붙여넣기)이 블록 안 주석 문자의 축척 표현을 모두 잃음(진짜 App 셈 — 표현 0) · 블록 정의 안에도 들고 갈지(BLOCK 명령
  길과 함께) · 블록 안 주석 객체 표현을 지킨다는 AutoCAD 문장. — **풀림(686차 — 근거: 「Create Annotative Blocks and Attributes」 「Nonannotative
  blocks can contain annotative objects」·PASTEBLOCK 「Pastes objects from the Clipboard … as a block」; PASTEBLOCK·끌어 놓기 고침, BLOCK 남김 꼴은
  686차 다음 후보)**
  ⑧ 670차 ⓐ — 비연관 해치의 조각 그립(호로 바꾸기·꼭짓점 더하기) 없음 · 넣을지(새 기능 — 큼) · 사용자 요청.
  — **풀림 진행(697차 — 꼭짓점 그립; 698차 — 호·선 바꾸기): 근거 「To Reshape a Hatch or Fill」 「When you select a non-associative hatch,
  multi-functional grips are displayed on the hatch.」 — AutoCAD 쪽으로 넣음. 697차는 꼭짓점 그립 메뉴(신축·정점 추가·정점 제거 — 폴리선 꼭짓점
  그립과 같은 셈 `polyGrip` 한 곳, 폴리선 경로·선 모서리만인 경로), 진짜 App 11 가운데 8 틀림 `tests/app/hatchvertex697.test.ts`; 변 가운데
  그립(정점 추가·호로·선으로 바꾸기)과 곡선 모서리가 섞인 경로는 698차**
  — **풀림 진행(698차 — 변 가운데 그립 `m{k}.{i}`(신축·정점 추가·호로/선으로 변환 — 「a linear segment grip has an option to convert the segment
  to an arc, or to add a vertex.」), 면을 잃는 편집은 결정(12-11 — 원칙: 고리가 면을 잃는 편집은 거절하고 알림 — 폴리선 닫힌 꼴 규칙과 같음);
  진짜 App 19 가운데 17 틀림 `tests/app/hatchedge698.test.ts`; 곡선 모서리가 섞인 모서리 경로는 699차)**
  — **풀림 진행(699차 — 원호 모서리가 섞인 이어진 모서리 경로도 같은 그립(`hatchLoopVerts` 한 곳 — 원호 = 폴리선 호 변), 진짜 App 9 가운데 7 틀림
  `tests/app/hatcharc699.test.ts`; 타원·스플라인 모서리는 결정(12-11 — 원칙: 그 모서리는 끝점 꼭짓점 그립만 — 모양을 바꾸는 변 그립 0) — 700차)**
  — **풀림(697~700차 — 700차: 타원·스플라인이 섞인 이어진 경로도 모서리마다 끝점 꼭짓점 그립(변 그립·메뉴 0 — 결정대로), 끌면 두 모서리의 그 끝만
  (스플라인 = 끝 조정점·맞춤점, 타원 = 닮음); 진짜 App 6 가운데 6 틀림 `tests/app/hatchcurve700.test.ts`. 끊긴 경로·한 바퀴 모서리는 그대로(끌기만))**
  ⑨ 677차 ⓐ — DWG 읽기 걸이선 길이가 풀리지 않는 스타일 핸들(다른 프로그램 DWG)이면 DIMASZ 0.18·DIMSCALE 1 · 그대로 둘지 · 그런 표본 DWG.
  — **결정(12-11 — 원칙: 풀리지 않는 스타일은 675·676차 한 곳(`dimStyleOf` → `filledDimVars`: Standard → STANDARD → 머리말 `$DIM…` → 처음 값) — 같은
  셈 두 곳 0; DXF 참조 LEADER 코드 3 「Dimension style name」뿐·못 찾을 때 문장 없음) — 693차에서 고침(앱 쓰기로 핸들을 틀리게 쓴 DWG — 진짜 App 8 가운데 4 틀림)**
  ⑩ 677차 ⓑ — 같은 자리가 지시선 하위 스타일($7)의 DIMASZ를 보지 않음(그림은 봄) · 맞출지 · 리드 판단.
  — **풀림(693차 — 근거: ObjectARX 「Dimension Style Families」 — `$7`은 지시선 하위 스타일, 「The parent dimStyle is used unless a child exists」;
  걸이선도 그림과 같은 하위 스타일 고르기 — 진짜 App 6 가운데 2 틀림)**
  ⑪ 678차 ⓐ — 공차(TOLERANCE)의 DSTYLE 재지정은 읽을 때 버려짐 · 모델에 재지정 칸을 둘지 · 공차에 DSTYLE 재지정을 쓴다는 AutoCAD 문장·표본.
  — **풀림(694차 — 근거: AutoCAD DXF 참조 「Dimension Style Overrides」 「Dimension style overrides can be applied to dimension, leader, and
  tolerance entities.」; 모델 칸 `ToleranceEntity.overrides`, 읽기 둘이 풂, 그림·분해·대칭이 `rawDimVars` 한 곳 — 진짜 App 36 가운데 18 틀림)**
  ⑫ 678차 ⓑ — 블록 없는 치수의 간단 그리기(생성기가 실패할 때만)는 DIMBLK 블록 화살·DIMLUNIT을 안 봄 · 맞출지 · 리드 판단.
  — **결정(12-11 — 원칙: 간단 그리기도 정상 그리기와 같은 치수 변수 한 곳 — 676~678차; AutoCAD 문장 없음) → 풀림(694차 — 숫자는
  `storedDimensionText`, 화살 이름은 `dimArrowNames`(DIMSAH 포함)를 부모 객체째 — 진짜 App(생성기 모의) 5 가운데 4 틀림)**
  ⑬ 679차 ⓐⓑ(= 662차 ⓑ) — `msInfo`·`DocState.msViewportEntity` 뷰포트 찾기 같은 셈 두 곳(동작 같음)·한 핸들을 두 객체가 나눈 파일 · 모을지 ·
  리드 판단·규격 밖 표본.
  — **결정(12-11 — 원칙: 같은 셈은 한 곳) → 풀림(695차 — `msInfo`가 `msViewportEntity`를 씀; 앱 쓰기 DXF의 핸들 줄을 고친 깨진 파일 진짜 App
  3 가운데 1 틀림 — 같은 배치의 다른 뷰포트가 핸들을 나누면 카메라만 그 뷰포트 `tests/app/msvpfind695.test.ts`)**
  ⑭ 682차 ⓐⓑ — 「모두」 꼴 범위 셈 셋(SELECTALL 장면·QSELECT·SELECTSIMILAR 문서 블록, 숨긴 객체 빼기도 둘)·SELECTSIMILAR는 지금 공간만 · 모을지·공간 규칙 ·
  리드 판단·SELECTSIMILAR 「current drawing」이 모든 공간인지 문장.
  — **결정(12-11 — 원칙: 지금 공간 — 682차 그대로; SELECTSIMILAR 도움말 「All objects in the current drawing that have the same properties …」은
  공간을 적지 않음) · 결정(12-11 — 원칙: 같은 셈은 한 곳) → 풀림(695차 — 범위 셋을 `DocState.allRange` 한 곳으로, 진짜 App 13칸 가운데 8 틀림
  `tests/app/allrange695.test.ts`)**
  ⑮ 683차 ⓑ(= 위 ⓐ) — COPYCLIP 뒤 원본 축척을 바꾸면 같은 도면 붙여넣기가 붙일 때의 원본 표현을 옮김 · 담은 때 표현을 지킬지(클립보드에 레코드 사본 — 큼) ·
  클립보드가 담은 때 그대로라는 AutoCAD 문장. — **풀림(687차 — 근거: 「About Using the Clipboard」 「Cutting deletes selected objects from the
  drawing and stores them on the Clipboard.」 — 클립보드는 복사한 때 객체를 담아 둠(낱 문장 없음 — 원칙); 문자는 같은 도면이어도 복사한 때 레코드를
  씀(③과 한 셈 `fromClip`) — COPYCLIP 뒤 ANNORESET·-OBJECTSCALE이 사본에 따라오지 않음; 블록 참조·치수 등은 687차 다음 후보)**
  665차 ⓑ(비운 뒤 늦은 앞 파일의 방문 통계)는 통계 쪽이라 뺌. 671차 「밑줄 LINE ↔ 테두리 버림」은 리드 판단 그대로(672차 줄).
  (701차 덧말: ①~⑮ 모두 풀림·결정 덧말 — ⑥은 701차 「풀림 — 같음」, 이 모음 머리는 닫힌 셈)
- [x] 여러 층과 바닥판의 IFC(IFCEXPORT), 앞 차수가 넘긴 자 넷(835차 — 리드가 정함):
  새 명령은 없음(`IFCEXPORT VOID` · `IFCEXPORT HOLE`은 판의 단추가 부름: 뚫거나 막을 방 찍기와 구멍 두르기). 한 층은 `src/app/bim.ts`(`BimSet`), 층을 쌓는 것은 `src/app/bimhouse.ts`(`House`: 층마다 도면의 이름과 설정을 연 도면의 기록에 함께 두고, 낮은 층부터 모아 냄). 바닥판의 둘레와 구멍은 `src/edit/bim/slab.ts`(`platesOf`: 고리들을 한 평면에 놓고 선이 나눈 면마다 바닥인지 물어 가장자리를 다시 이음. `outlinesOf`: 도면층의 선이 겹겹이면 바닥 · 구멍 · 바닥), 층끼리 견주기는 `src/edit/bim/stack.ts`(`betweenOf` · `axesApart`). 이름이 말하는 바닥은 `bim.ts`의 `floorWord`.
  같은 평면을 여러 층에 쓰면 벽은 한 번만 읽음(`BimSet.load`의 `seen`). 한 층만 낼 때의 글은 834차와 바이트까지 같음(`r835/same`).
  고친 셈: 세로에 가까운 긴 선이 찾는 칸의 경계 곁에 놓이면 옆 칸에서 0.5 mm 못 미쳐 끝난 선과 만나지 못하던 것(`hatch/graph.ts`의 `SegGrid.insert` — 해치의 경계 · 방의 넓이 · 벽 읽기가 모두 씀), 나눠 그린 마구리의 첫 토막만 벽 끝으로 보던 것(`plandim/walls.ts`의 `capsAt`), 두 치수나 두 선이 함께 늘어 하나의 새 값이 다른 것의 옛 값과 같을 때 옮겨진 것으로 보던 것(`compare/changes.ts`의 `stays`), 성한 이웃이 둘뿐이거나 비탈에 점이 몇 개뿐인 땅의 귀를 튀는 점으로 보던 것(`ground/build.ts`의 `off` · `along`), 중정 안의 건물에 적은 이름을 중정의 이름으로 읽던 것(`planrooms.ts`의 `nameIn`), 글의 끝이 옆 기초에 닿은 부호를 모른다고 하던 것(`frame/plan.ts`).
  답은 지은 표에서 냄(`r835/stack`: 두 ~ 네 층을 지은 글을 파이썬이 따로 풀어 칸마다 벽과 바닥이 찼는지와 층마다의 부피를 견줌, `r835/hand`: 손셈, `r835/files`: 쓰고 다시 읽기). 되풀이는 `tests/bim835.test.ts` · `tests/app/bim835.test.ts`와, 고친 셈마다 `tests/wallqty816.test.ts` · `tests/ground805.test.ts` · `tests/compare/changes785.test.ts` · `tests/slab817.test.ts`가 막음.
  남은 것(다음 후보): 지붕(834차의 물매 면을 입체로) · 보 · 계단, 벽이 없는 발코니의 바닥판을 벽의 바깥에 잇기, 층마다 다른 바닥판 두께의 자리(화장실의 낮춘 바닥), 굽은 벽과 켜마다의 벽, 전기 기구 · 배관 · 철근 · 지반을 두 판에서 견주기, 처마 높이가 변마다 다른 지붕의 마루와 추녀, 구역마다 따로 시킬 때의 장수.
- [x] 평면에서 IFC 만들기(IFCEXPORT), 보 · 기둥 · 기초 · 슬래브 · 지붕의 두 판 견주기, 두 판의 원점 어림(834차 — 리드가 정함):
  새 명령 `IFCEXPORT`(`IFCEXPORT AREA` · `IFCEXPORT BASE`는 판의 단추가 부름). 글을 쓰고 읽는 것은 `src/edit/bim/step.ts`(ISO 10303-21), 세울 것의 꼴은 `model.ts`, IFC4로 적기는 `build.ts`, 지은 글을 다시 읽어 견주기는 `check.ts`(지을 때의 셈을 부르지 않음), 늘 같은 이름표는 `guid.ts`. 평면에서 모으는 것은 `src/app/bim.ts`(`BimSet`: 벽 물량의 `Span`과 전개도의 방 · 높이를 부름), 판은 `src/app/bim-ui.ts`. 명세의 쪽 이름은 README와 CHANGELOG에 적음.
  벽의 토막에 줄의 방향과 두 면의 자리(`Span.e` · `lo` · `hi`)를, 벽 물량에 읽은 선들(`WallQty.ink`)을 더함: 벽마다의 객체를 찾아 이름표를 지음.
  두 판 견주기는 `COMPARED`에 `frame` · `slab` · `roof`를 더하고 자리마다 정한 것(`SPOTS`)과 설정의 이름(`NAMES`)을 정함. 원점은 같은 이름의 축과 구역(`BillDiff.byName`)이 먼저이고, 꼴로 어림한 것은 `overlay.ts`의 `trustOf`가 믿을 만하다고 할 때만 권함. 아니면 `BILLQTY DP`로 두 도면에서 한 점씩 찍음.
  고친 셈: 두 토막으로 나눠 그린 마구리(`plandim/walls.ts`의 `spliced`), 낮아지는 쪽을 끝없이 더하고 버리던 것(`roof/calc.ts`의 `wider`), 도면명의 칸 아래에 큰 글자로 적은 「설계」 · 「SCALE」(`batch/drawntitle.ts`), 거의 나란한 줄을 벽의 끝으로 보던 것(`wallqty/read.ts`의 `ray`), 창의 위아래 타일 두 조각을 폭 0인 목으로 잇던 것(`tile/cut.ts`의 `unpinched`), 끝이 일부만 막힌 줄기초의 정착(`slab/calc.ts`의 `tip`).
  답은 지은 표에서 냄(`r834/ifc`: 지은 글을 파이썬이 따로 풀어 벽이 찬 점과 뚫린 데와 방과 기둥을 견줌. `rough`는 끝마다 0.45 mm까지 어긋나고 나뉜 것, `r834/files`: 쓰고 다시 읽기, `r834/more`: 부재마다의 식). 되풀이는 `tests/bim834.test.ts` · `tests/app/bim834.test.ts` · `tests/billdiff834.test.ts` · `tests/billdiff833.test.ts` · `tests/drawntitle796.test.ts`가 막음.
  남은 것(다음 후보. 바닥판과 여러 층은 835차): 바닥판(구멍까지)과 여러 층을 한 파일로(`BimModel.storeys`는 이미 여럿을 받고 `r834/ifc`가 층 둘을 견줌), 지붕 · 보 · 계단 · 굽은 벽, 켜마다의 벽과 재료, 전기 기구 · 배관 · 철근 · 지반을 두 판에서 견주기, 처마 높이가 변마다 다른 지붕의 마루와 추녀, 구역마다 따로 시킬 때의 장수.
- [x] 두 판의 물량 견주기(BILLQTY), 보 · 기둥 · 기초 · 슬래브 · 지붕의 물량도 구역마다, 앞 차수의 자가 찾은 넷(833차 — 리드가 정함):
  견주기는 `BILLQTY`의 칸이고 새 명령은 없음(`BILLQTY DT` · `BILLQTY DG`는 판의 단추가 부름: 표와 그림 넣기). 자리로 겹치는 셈은 `src/edit/bill/overlay.ts`(`overlay`: 벽은 두 면이 모두 맞는 구간, 선은 나란히 겹친 구간, 면은 둘레를 맞춘 뒤 겹친 넓이, 점은 가까운 것끼리 하나씩. `shiftOf`: 원점이 얼마나 다른지), 품목의 줄과 금액은 `src/edit/bill/delta.ts`(`deltaOf`: 앞 + 늘 − 준 = 지금을 정수로, 물량의 차이는 앞의 단가로), 두 도면을 한 설정으로 세는 것은 `src/app/billdiff.ts`(도면인 척하는 것에 설정을 빌려 주어 `bill.ts`의 `partsOf`를 그대로 부름: 도면과 이 브라우저의 기록은 그대로), 판은 `src/app/billdiff-ui.ts`. 읽지 못한 데는 제 판에 있던 선이 다른 판에도 60 ~ 70 % 넘게 그대로인데 그 기능이 읽은 것이 없는 곳(`unread`).
  물량마다의 자리는 832차의 `Take.on`이고, 둘레를 따라 드는 것에는 토막마다의 양(`bars`)을 더함: 문과 창이 난 데를 고르게 나누면 칸막이 하나에 늘고 준 것이 몇 m²씩 부풀었음. 보와 기둥과 슬래브 하나마다의 콘크리트와 거푸집은 `frame/calc.ts`의 `own`과 `slab.ts`의 `Item`.
  고친 셈: 중심이 몇 mm 비킨 두 호의 만나는 데(`hatch/graph.ts`의 `circleCircle`), 두께보다 짧은 벽 토막의 마구리(`plandim/walls.ts`의 `End.at`), 한 줄에만 놓인 등의 사이(`light/lay.ts`), 긴 선이 촉의 곁을 지나는 화살표(`roof/arrow.ts`의 `touches`).
  답은 지은 표에서 냄(`r833/diff`: 두 판의 모든 선에서 끊은 바둑판의 칸과 변마다 어느 품목인지 견줌, `r833/ov` · `r833/hand`: 손셈). 되풀이는 `tests/billdiff833.test.ts` · `tests/app/billdiff833.test.ts` · `tests/handed833.test.ts`가 막음.
  남은 것(다음 후보. 보 · 기둥 · 기초 · 슬래브 · 지붕은 834차): 전기 기구 · 배관 · 철근 · 지반을 견주기(자리는 이미 있음: 설정의 이름과 읽지 못한 데를 가리는 법이 남음), 여러 도면을 모은 내역서끼리 견주기, 돌린 도면을 맞추기, 구역마다 따로 시킬 때의 장수, 처마 높이가 변마다 다른 지붕의 마루와 추녀.
- [x] 물량을 구역마다 나누기(BILLQTY), 철골을 정척에서 자르는 가락 수(STEELQTY), 앞 차수의 자가 찾은 일곱(832차 — 리드가 정함):
  구역은 `BILLQTY`의 칸이고 새 명령은 없음(`BILLQTY PICK` · `BILLQTY ZONE`은 판의 단추가 부름). 나누는 셈은 `src/edit/zone/cut.ts`(`Splitter`: 물량의 둘레와 구역의 둘레가 만나는 x마다 세로로 끊어 사다리꼴마다 어느 구역인지 정함, `apportion`: 정수를 몫대로 나눠 더하면 꼭 온 값), 나눈 내역서는 `src/edit/bill/zones.ts`(`zoneBill`), 둘레와 이름을 도면에서 읽는 것은 `src/app/zones.ts`. 물량마다 놓인 자리는 `bill.ts`의 `Take.on`이 줌: 없는 물량은 「구역으로 나누지 않음」. 엑셀의 시트 여럿은 `util/xlsx.ts`의 `writeBook`.
  정척은 `src/edit/steel/stock.ts`(`stockOf`: 꼭 맞는 데에 넣은 어림 → 한 가락 적게 드는지 뒤짐). 적어도 드는 수는 타일 나누기의 `lineLeast`를 부름. 철근의 정척 셈(`rebar/calc.ts`의 `packOf`)은 톱날의 폭을 세지 않고 더 적게 드는지 뒤지지 않아 따로 둠.
  고친 셈: 귀에 남은 짧은 벽의 두 쪽이 모두 트인 방(`plandim/walls.ts`의 `onSide` · `again`), 겹쳐 그은 줄을 창의 두 줄로 보던 것(`drawnIn`), 벽의 면이 기둥의 옆면과 한 줄일 때의 트인 데(`wallqty/read.ts`의 `reach`), 가지가 겹친 나무 기호(`symbol/find.ts`의 `extras`), 거꾸로 찍은 주차 방향(`parking/fill.ts`), 그림이 바뀌었는지(`figblock.ts`의 `sameInk`), 근거 그림의 번호 자리(`basis/figure.ts`). 내역서의 판을 도면에 맞추는 일이 818차부터 불리지 않던 것(`view.ts`의 `drawn`).
  답은 지은 표에서 냄(`r832/zone`: 볼록한 조각을 구역의 볼록한 조각으로 자른 넓이, `r832/hand`: 배관 · 기구 · 경계석 · 타일 · 천장의 손셈, `r832/stock`: 토막을 묶는 모든 법을 대어 본 가장 적은 수), 쓰고 다시 읽기는 `r832/files`. 되풀이는 `tests/zones832.test.ts` · `tests/app/zones832.test.ts` · `tests/handed832.test.ts` · `tests/steel831.test.ts` · `tests/app/steel831.test.ts`가 막음.
  남은 것(다음 후보. 보 · 기둥 · 기초 · 슬래브 · 지붕은 833차): 배근도의 철근과 지반의 물량을 구역으로 나누기, 구역마다 따로 시킬 때의 장수(자른 조각을 구역 안에서만 다시 씀), 공사 단계마다 나누기, 포장과 벽의 읽기에서 구역의 둘레를 저절로 빼기, 처마 높이가 변마다 다른 지붕의 마루와 추녀, 반 넘게 겹친 나무 기호.
- [x] 철골 물량(STEELQTY), 천장의 틀 · 행거 볼트 · 몰딩의 가락 수, 앞 차수의 자가 찾은 일곱(831차 — 리드가 정함):
  새 명령 `STEELQTY`. 셈은 `src/edit/steel/`: 규격의 이름과 단면적 · 무게 · 둘레 `section.ts`, 글과 일람표 `words.ts`, 선을 부재로 `plan.ts`(`strips` → `uncapped` · `folded`: 두 줄을 하나로 → `broken`: 기둥과 맞댄 데에서 끊기 → 받치는 데까지), 기둥의 단면 `shapes.ts`, 넣은 값과 표지 `mark.ts`. 차례는 `src/app/steel.ts`, 판과 그림은 `steel-ui.ts`, 내역서는 `bill.ts`의 `steel`(공종 「철골공사」). 층과 일람표의 층은 보 · 기둥 물량의 것을 함께 씀.
  천장의 틀은 `src/edit/ceil/bars.ts`(`framingOf`: 줄과 볼트의 자리, `sticksOf`: 가락 수, `moldRuns`: 몰딩의 토막). 값은 천장재에 함께 적음.
  고친 셈: 면 나눔(`hatch/graph.ts`의 `leaveAngle`: 몇 mm짜리 토막의 나가는 쪽), 벽 읽기(`plandim/walls.ts`의 `cornersAt`, `wallqty/read.ts`의 `lonersOf`), 지붕의 둘레(`roof/draft.ts`의 `swept`), 덮는 범위의 가장 먼 점(`cover/calc.ts`의 `farthest`), 주차의 방향 견주기(`parking/fill.ts`), 한 방으로 이어져 잃은 이름(`coat.ts`의 `straysIn`).
  답은 지은 표에서 냄(`r831/steel`: 받치는 것의 심과 겉 사이의 거리와 꼭짓점으로 그려 잰 단면, 어긋나게 그린 것은 `rough`. `r831/bars`: 줄과 볼트를 방의 둘레에서 하나씩 놓아 봄), 쓰고 다시 읽기는 `r831/files`. 되풀이는 `tests/steel831.test.ts` · `tests/app/steel831.test.ts` · `tests/ceil830.test.ts` · `tests/roof827.test.ts` · `tests/elev819.test.ts` · `tests/cover824.test.ts` · `tests/parking810.test.ts`가 막음.
  남은 것(다음 후보. 정척에서 자르는 가락 수와 아래의 자 넷은 832차): 철골을 여러 도면에서 모으기, 부호도 일람표도 없는 두 줄(폭을 몰라 부호 없는 부재 둘로 말함), 처마 높이가 변마다 다른 지붕의 마루와 추녀, 단이 진 천장과 커튼 박스, ㄷ자 방의 목을 이루는 벽 끝과 구석 쪽 벽 끝 사이의 트인 데(`r819/elev` 831055), 종단도의 맨홀을 옮긴 뒤 선 0.07 mm(`r812/net` 534857), 넓이의 근거 그림에서 치수의 글에 닿는 조각의 번호(`r821/fig` 540993), 크게 그린 나무 곁을 스친 벽(`r808/plans` 90049).
- [x] 천장 나누기(CEILLAYOUT), 벽 읽기에서 벽과 방을 잃던 꼴들, 독립기초 사이의 짧은 줄기초, 크게 그린 기호를 꿰뚫는 배선(830차 — 리드가 정함):
  새 명령 `CEILLAYOUT`. 판을 자르는 셈은 타일 나누기(`src/edit/tile/cut.ts` · `lay.ts` · `reuse.ts`)를 부르고, 새로 지은 셈은 `src/edit/ceil/calc.ts`(`fitOf`: 기구의 제자리와 끊는 틀 → `heldBy`: 기구가 통째로 차지한 칸 → `moldOf`: 몰딩 → `levelled` · `trued`: 조금 비틀린 벽을 펴기), 넣은 값과 표지는 `mark.ts`. 차례는 `src/app/ceil.ts`(방은 829차의 `Plan`, 기구는 `devices.ts`), 판과 그림은 `ceil-ui.ts`, 내역서는 `bill.ts`의 `ceil`.
  면마다 블록 하나로 긋고 지문으로 견주는 것을 `tile.ts`에서 `src/app/facedraw.ts`로 옮겨 타일과 천장이 함께 씀. 자르는 셈에 어긋난 것으로 보지 않는 폭(`slack`)을 줄 수 있게 함: 타일은 0.5 mm 그대로, 천장은 2 mm.
  벽 읽기(`plandim/walls.ts`): 겹쳐 그은 두 선을 한 줄로(`aligned`), 두꺼운 벽의 창의 마구리(`isReveal`), 제 문짝이 있는 호만 문(`leafOf`), 구석에서 두 벽을 합친 벽 끝(`fit`). `wallqty/read.ts`: 문짝의 끝이 닿은 짧은 벽(`strikes`), 비스듬한 기둥까지의 트인 데(`reach`).
  답은 지은 표에서 칸마다 잘라 잰 넓이와 모든 자리를 대어 본 제자리(`r830/ceil`, 어긋나게 그린 것은 `rough`), 쓰고 다시 읽기는 `r830/files`, 벽은 829차의 자에서 빼 두었던 것을 넣고 구석에 붙인 것(`tight`)을 더함(`r829/coat`). 되풀이는 `tests/ceil830.test.ts` · `tests/app/ceil830.test.ts` · `tests/slab817.test.ts` · `tests/symbolcount808.test.ts`가 막음.
  남은 것(다음 후보. 틀과 행거 볼트와 몰딩의 가락 수는 831차): 단이 진 천장과 커튼 박스, 천장 나누기를 여러 도면에서 모으기, 처마 높이가 변마다 다른 지붕의 마루와 추녀, 욕조와 샤워 쪽 벽만 저절로 높이기, 건물의 바깥쪽 면의 방수와 단열.
- [x] 방수 · 단열 · 미장의 물량(COATQTY), 속성의 번호 이어 매기기(ATTNUMBER와 COVERAGE), 둥근 기둥을 둘로 세거나 잃던 것(829차 — 리드가 정함):
  새 명령 `COATQTY`. 셈은 `src/edit/coat/calc.ts`(`facesOf`: 벽 물량이 읽은 방의 둘레를 창의 자리에서 나눈 토막들, 꺾인 각, 바닥의 넓이 → `walled`: 전개도의 몇째 벽인지 → `sided`: 벽의 뒤 650 mm 안에서 처음 만나는 면으로 바깥과 안을 가림 → `coatRoom`: 토막마다 발린 높이의 구간들에서 넓이와 구석의 길이 → `sumOf`), 넣은 값과 표지는 `mark.ts`. 읽기는 `src/app/coat.ts`의 `Plan`(전개도의 `Elevs`를 제 값으로), 판과 그림은 `coat-ui.ts`, 내역서는 `bill.ts`의 `coat`와 공종 `방수 · 단열 · 미장공사`.
  벽 읽기(`wallqty/read.ts`)의 답에 `voids`(방으로 읽지 않은 빈 데)와 `hull`(바깥에 닿은 겉)을 더함. 둥근 기둥 속에 긋던 「벽 끝」의 줄을 빼고, 기둥의 선(`POST`)은 문짝으로 보지 않음(`plandim/walls.ts`).
  번호는 `src/edit/blkcmds/attseq.ts` 하나: `usedIn`(태그와 앞뒤의 글자가 같은 벌마다 쓰인 번호), `nextOf` · `runFrom` · `planNumbers`. 창은 `src/app/attseq.ts`, 더한 기호는 `covermore.ts`의 `numberNew`.
  답은 벽을 자리와 높이의 칸으로 쪼개 칸마다 발렸는지 물어 냄(`r829/coat`, 어긋나게 그린 것은 `rough`), 둥근 기둥은 `r829/round`, 쓰고 다시 읽기는 `r829/files`. 되풀이는 `tests/coat829.test.ts` · `tests/app/coat829.test.ts` · `tests/attseq829.test.ts` · `tests/app/attseq829.test.ts` · `tests/more826.test.ts`가 막음.
  남은 것(다음 후보. 두꺼운 벽의 끊기지 않은 창과 한쪽 변이 독립기초의 옆뿐인 줄기초는 830차): 욕조와 샤워의 그림을 읽어 그쪽 벽만 저절로 높이기(지금은 사람이 벽을 고름), 건물의 바깥쪽 면에 바르는 것(지하 외벽의 바깥방수 · 외단열), 여러 도면에서 모으기, 처마 높이가 변마다 다른 지붕의 마루와 추녀.
- [x] 포장 · 경계석 물량(PAVEQTY), 둘레만 그린 지붕의 마루와 추녀, 독립기초에 맞닿은 줄기초(828차 — 리드가 정함):
  새 명령 `PAVEQTY`. 면과 토막은 `src/edit/pave/net.ts`(`netOf`: 호와 타원을 펴지 않고 그래프에 넣고, 넓이는 현의 신발끈 + 활꼴의 식(`bulgeOf`)으로 냄. `wallqty/faces.ts`의 `facesOf`에 그 고리들을 줌), 자재 읽기는 `read.ts`(`readAreas`), 셈은 `calc.ts`(`paveOf`: 좁은 띠와 안에 든 도형을 가림 → 면마다의 자재 → 짝마다의 토막 → `chainsOf`로 잇고 `measure`로 굽은 데와 귀와 가운데 줄의 길이), 넣은 값과 표지는 `mark.ts`. 도면에서 읽고 표로 내는 것은 `src/app/pave.ts`, 판과 그림은 `pave-ui.ts`, 내역서는 `bill.ts`의 `pave`와 공종 `포장공사`.
  두 줄로 그린 경계석은 `bandBits`: 띠의 겉선을 따라가며 토막마다 마주 본 줄을 찾고, 짧은 끝에서 줄을 나눈 뒤 마주 본 두 줄 가운데 차례가 앞인 것만 남김. 마주 본 줄이 없는 데(바깥쪽 귀, 갈림길의 입)는 앞뒤의 짝이 반씩 나눔. 가운데 줄의 길이는 여기서 미리 셈함(`heart`): 갈림길에서는 이웃한 변이 다른 줄의 것이라 이은 뒤에는 모름.
  `planink.ts`의 호와 해치에 펴지 않은 조각(`pc` · `pcs`)과 해치의 배율과 색(`look`)을 더함. 물었을 때만(`more`) 실림.
  둘레만 그린 지붕은 `src/edit/roof/draft.ts`의 `foldsOf` 하나: 처마를 안으로 밀며 사건마다 고리를 다시 잇는 셈. 박공은 제자리에 선 변임. 변마다 정한 물매와 박공은 `readRoof`의 `rims`로도 들어가 그린 뒤의 지붕에서도 쓰임.
  기초는 `frame/plan.ts`의 `follow`(폭이 줄기초와 같은 기둥의 변 — `coreIn`)와 `endOf`(귀의 두 쪽에서 잼), 줄기초의 귀(독립기초를 지나 이어지는 것), `slab/calc.ts`의 `atEnd`(끝의 일부만 막은 기초).
  답은 지은 식에서 냄(`r828/yard` · `bend` · `hand`: 포장, `skel` · `draft`: 지붕, `files`: 쓰고 다시 읽기, `r817/bases … touch`: 맞닿은 기초). 되풀이는 `tests/pave828.test.ts` · `tests/app/pave828.test.ts` · `tests/roof827.test.ts` · `tests/app/roof827.test.ts` · `tests/slab817.test.ts`가 막음.
  남은 것(다음 후보. 더한 기호의 속성 번호는 829차): 처마 높이가 변마다 다른 지붕의 마루와 추녀, 낮춘 경계석과 높이가 바뀌는 데, 범례에서 해치의 이름 읽기, 포장과 지붕 물량을 여러 도면에서 모으기, 블록의 놓는 꼴에 따른 자른 장.
- [x] 지붕 물량(ROOFQTY), 카메라의 더할 자리, 비교하지 않은 부호의 나머지(827차 — 리드가 정함):
  새 명령 `ROOFQTY`. 면과 선의 셈은 `src/edit/roof/calc.ts`(`readRoof` 하나: 겹친 선을 하나로(`single`) → 면 나누기(`split`) → 물매와 쪽 → 높이 → 이름과 길이. 장수는 `stuffCount`), 물매의 글은 `words.ts`(`pitchOf`), 화살표는 `arrow.ts`(`arrowsIn`), 넣은 값과 표지는 `mark.ts`. 도면에서 읽고 표로 내는 것은 `src/app/roof.ts`, 판과 그림은 `roof-ui.ts`, 내역서는 `bill.ts`의 `roof`와 공종 `지붕공사`.
  낮아지는 쪽은 바깥 변마다의 쪽을 놓고, 이웃한 면과 선을 따라 높이가 맞는지(`meet`: 꺾여 만남 2, 한 평면이나 합각 1, 어긋남 0)로 줄여 하나가 남을 때만 정함. 새 꼴의 지붕이 모른다고 나오면 여기부터 볼 것. 높이는 처마에서 시작해 마루 · 추녀 · 골 → 꺾인 선 → 한 평면의 차례로 퍼짐: 한쪽으로 흐르는 선에는 단이 있을 수 있음.
  화살표의 칠한 세모(SOLID)는 `planink.ts`가 모으지 않아 `roof.ts`의 `solidsIn`이 따로 봄.
  답은 세운 평면의 식에서 냄(`r827/roof`: 온전한 지붕 열 가지 남짓, `r827/roofbad`: 잘못 그리거나 덜 적은 것과 드문 꼴 열다섯, `r827/files`: DWG와 DXF로 쓰고 다시 읽기). 되풀이는 `tests/roof827.test.ts` · `tests/app/roof827.test.ts`가 막음.
  카메라의 더할 자리는 `src/edit/cover/aims.ts`(`findAims`)와 `src/app/coveraim.ts`(`planAims` · `aimNew`). 살필 때는 `gaze(…, rough)`로 어림하고, 고른 것만 온전히 본 뒤 `sightOf`로 방을 처음부터 다시 잼. 자는 `r827/aims`, 시험은 `tests/see825.test.ts` 끝의 셋. `putAdd`는 넣은 것마다의 핸들과 쪽을 돌려줌.
  꼭 경계에 놓인 값이 소수의 끝자리에 따라 갈리던 것 둘을 정함: 타일의 0.5 mm는 어긋난 것(`tile/cut.ts`의 `CRUMB`), 구적도에서 끝자리의 꼭 반이 겹친 것은 겹친 것(`basis/relate.ts`). 새로 허용을 둘 때도 꼭 그 값이 어느 쪽인지 정하고 그만큼 비켜 둘 것.
  남은 것(다음 후보. 둘레만 그린 지붕의 마루와 추녀는 828차, 더한 기호의 속성 번호는 829차): 둥근 지붕과 비틀린 면, 지붕 물량을 여러 도면에서 모으기, 카메라마다의 표, 높이가 다른 가림(낮은 칸막이).
- [x] 빠진 데에 더할 자리, 같은 밝기의 선, 보드의 장수와 그려진 계단의 단(826차 — 리드가 정함):
  `COVERAGE`의 상자 `add`. 놓을 수 있는 자리는 `src/edit/cover/seats.ts`(`Seats` — 네 가지 놓을 데를 `list` · `snap` · `bar`로 답함. 더하려면 줄이나 점을 내는 법만 더하면 됨), 고르기와 줄이기와 다시 재기와 적어도 드는 수는 `more.ts`(`findMore` — 한 걸음마다 수를 내는 제너레이터), 방을 묶고 도면에 넣는 것은 `src/app/covermore.ts`(`planAdd` · `putAdd`), 넣은 값은 `mark.ts`의 `AddSet`.
  답은 늘 `calc.ts`의 `coverOf`로 처음부터 다시 잼: 점(`Want`)은 고르는 데만 씀. 먼 벽과 먼 기호도 `Want`이고, 그 한계까지가 꼭 덮는 거리가 되게 맞춰(`scaled`) 같은 고르기가 함께 지킴. 카메라를 더하려면 `Spot`에 쪽을 더하고 `gauge`를 `sight.ts`의 것으로 바꾸면 됨.
  답은 파이썬이 냄(`r826/more.ts`와 `more.py`: 평면을 짓는 데는 `r824/plan.ts`와 같음. `min`을 주면 방마다 온갖 자리를 대어 본 가장 적은 수와 견줌), 굽은 벽은 `r826/round`. 되풀이는 `tests/more826.test.ts` · `tests/app/more826.test.ts`가 막음.
  같은 밝기의 선은 `src/edit/light/iso.ts`(`isoOf`)와 `light.ts`의 `drawIso` · `isoLate`. 자는 `r826/iso`, 시험은 `tests/iso826.test.ts`. 선 위에 값을 적는 자리는 등고선의 것을 `src/app/linelabel.ts`로 떼어 함께 씀.
  못 덮는다고 말하기 전에는 `hunt`가 놓을 수 있는 데의 둘레(`Seats`의 `rim`)와 그늘의 줄이 만나는 점들을 대어 봄: 칸을 훑으면 폭이 몇 cm뿐인 데를 놓침. `r826/more`에 `tight`를 주면 그런 도면이 많이 나옴.
  기둥인지 벽인지를 가로세로로 가르는 것은 `wallqty/read.ts`의 `stocky` 하나(1.5배까지, 1 mm를 둠). 새로 가를 데가 생기면 이것을 부를 것.
  보드와 스터드의 셈은 벽을 읽을 때와 같은 3 mm(`SAME`)를 씀. 참 너머의 자른 선을 찾는 거리(`stair/find.ts`의 `tornBeyond`)는 `joined`의 거리와 같아야 함.
  남은 것(다음 후보. 카메라의 더할 자리와 지붕 평면은 827차): 격자의 시작점을 도면에서 고르기, 놓인 기호의 줄에 맞추기, 다른 기구와 보를 피하기, 속성의 번호를 이어 매기기, 방마다 다른 거리, 여러 층을 한 표로.
- [x] 카메라에 보이는 데, 맞닿은 기초 · 조금 기운 벽 · 굽은 벽의 읽기(825차 — 리드가 정함):
  `COVERAGE`의 재는 법 `see`. 눈의 꼴(부채꼴이나 화면의 네 변)과 겹쳐 세기는 `src/edit/cover/sight.ts`(`gaze` · `sightOf` · `alongLine` · `frustum`), 보는 쪽과 문 · 선은 `src/app/coversee.ts`(`lookOf` · `aim` · `watch`), 값은 `mark.ts`의 `See`. 보는 쪽을 읽는 축은 `Device.axes`이고, 믿지 못하면 `Device.turned`(동적 블록 안의 돌림 = `edit/dynblock/turned.ts`, 돌려도 같은 기호 = `edit/symbol/find.ts`의 `sameTurned`)임. 문의 방 쪽 줄은 `Way.sides`.
  답은 파이썬이 냄(`r825/see.ts`와 `see.py`. 평면은 `r824/plan.ts`에서 `mksee.py`로 지음: 평면을 짓는 데를 고치면 다시 지음). 되풀이는 `tests/see825.test.ts` · `tests/app/see825.test.ts`가 막음.
  벽의 방향을 묶는 것은 `plandim/walls.ts`의 `coursesOf`(한 칸에 방향이 둘일 수 있음)와 창의 줄의 `level`. 굽은 벽의 잘기는 `plandim/rounds.ts`의 `finer`와 `lightrooms.ts`의 `bentTo`: 바꾸면 `r825/curve`를 돌림. 줄기초의 끝은 `frame/plan.ts`의 `trimTails`, 맞닿은 옆의 거푸집은 `slab/calc.ts`의 `beside`: 바꾸면 `r817/bases`를 돌림.
  남은 것(다음 후보. 더할 자리와 같은 밝기의 선은 826차, 카메라의 더할 자리는 827차): 카메라마다의 표, 높이가 다른 가림(낮은 칸막이), 방마다 다른 거리, 여러 층을 한 표로.
- [x] 덮는 범위와 빠진 데, 옆문의 문짝이 메운 자리(824차 — 리드가 정함):
  새 명령 `COVERAGE`. 방과 문 자리를 칸으로 나누고 한 점에서 보이는 데와 걸어가는 가장 짧은 길을 내는 것은 `src/edit/cover/space.ts`(`spaceOf` · `look` · `sourcesOf`), 빠진 데의 면과 가장 먼 점은 `calc.ts`(`coverOf`), 넣은 값과 표지는 `mark.ts`. 차례와 도면에 넣기는 `src/app/cover.ts`, 판은 `cover-ui.ts`, CSV와 엑셀은 `coverfile.ts`.
  세 재는 법이 한 셈임: 걸어가는 거리는 벽의 귀마다 거기까지 걸은 만큼 줄어든 동그라미를 더하는 것이고, 벽을 넘기는 반경은 보이는 데를 보지 않는 것임. 보이는 데(쪽 · 각 · 거리)를 더하려면 `look`에 주는 처음의 각을 좁히면 됨.
  방은 `lightrooms.ts`를 조도 계산과 함께 씀: 문 자리는 `RoomsRead.ways`, 놓인 것을 방마다 나누는 것은 `seatIn`. 바꾸면 `r823/rooms`와 `r824/plan`을 함께 돌림. 답은 파이썬이 냄(`r824/plan.py` — 벽의 덩이와 선분, 귀를 이은 그물, 50 mm 칸을 이어 간 거리). 되풀이는 `tests/cover824.test.ts` · `tests/app/cover824.test.ts`가 막음.
  문짝 하나는 한 문의 것: `plandim/walls.ts`의 `borrowed`가 다른 문의 문짝뿐인 자리에 `vague`와 `lent`를 달고, 벽 물량과 전개도가 따로 말함(`LENT`). `r821/bare`는 그 꼴에서 앱이 모른다고 말하는지를 견줌.
  남은 것(다음 후보. 보이는 데와 굽은 벽의 방의 넓이는 825차, 더할 자리와 같은 밝기의 선은 826차): 방마다 다른 거리, 여러 층을 한 표로.
- [x] 조도 계산, 블록 속에 든 기구, 하위 분전반의 부하(823차 — 리드가 정함):
  새 명령 `ROOMLIGHT`. 광속법과 점마다의 밝기와 가림은 `src/edit/light/calc.ts`, 배광 파일은 `ies.ts`(근거와 정한 것이 머리글에), 늘어놓기는 `lay.ts`, 넣은 값과 표지는 `mark.ts`. 방을 받는 데는 `src/app/lightrooms.ts`(고른 둘레 · 방 면적표 · `WallQty`. 방 안에 홀로 선 기둥은 `edit/wallqty/read.ts`의 `standIn`과 `WallRead.isles`: `lonersOf`를 바꾸면 `r823/rooms`도 돌림), 차례와 도면에 넣기는 `light.ts`, 판은 `light-ui.ts`, CSV와 엑셀의 식은 `lightfile.ts`, 읽은 배광은 `iesstore.ts`(이 브라우저에).
  기구를 읽는 것은 `src/app/devices.ts`(`devicesIn`)로 옮겨 전기 회로와 함께 씀: 바꾸면 `r822/plan` · `r823/feeds` · `r823/rooms`를 함께 돌림. 작은 블록의 속은 `nest`에 따로 나오고, 어느 것을 열지는 부르는 쪽이 `openUp`에 줌. 회로의 `readNet`은 속을 연 블록을 `holds`로 받음.
  하위 분전반: `edit/circuit/calc.ts`의 `treeOf`(간선과 분전반을 마디로 본 나무 · 고리 · 맨 위)와 `phasesUp`. 분전반마다의 상과 전압은 `CircuitCfg.feeds`, 맨 위는 `tops`.
  답은 파이썬이 냄: `r823/rooms`(`rooms.py`)와 `r823/lay`(`lay.py`). 되풀이는 `tests/light823.test.ts` · `tests/app/light823.test.ts` · `tests/circuit822.test.ts`가 막음.
  남은 것(다음 후보. 같은 밝기의 선은 826차): 깊이마다 다른 말뚝의 배근, 기운 등과 큰 기구를 나눠 셈하기, EULUMDAT, 나뉜 대로의 전압 강하, 도면에 이미 적힌 회로 번호와 분전반을 가리키는 화살표 읽기, 줄마다 다른 타일, 가구와 위생기구를 전개도에, 기운 천장, 헌치와 단이 진 기초와 슬래브, 계단의 콘크리트, 닫힌 파일을 내역서에 바로 더하기.
- [x] 전기 회로와 분전반 부하표, 구석을 도는 타일, 대지의 둘레에서 넓이 받기(822차 — 리드가 정함):
  새 명령 `CIRCUITS`. 선을 길로 읽는 것은 `RUNQTY`의 `src/edit/runs/net.ts`(`readRuns`), 여기서는 그 선이 어느 기구에 닿는지로 묶음(`src/edit/circuit/net.ts`의 `readNet`: 끝 · 꺾인 데 · 지나가는 선 · 점 · 건너뛴 틈의 규칙이 머리글에). 부하 · 전류 · 상 · 전압 강하 · 번호 · 방마다 나누기는 `calc.ts`, 넣은 값과 글의 표지는 `mark.ts`, 차례와 도면에 넣기는 `src/app/circuit.ts`, 판은 `circuit-ui.ts`, CSV와 엑셀의 식은 `circuitfile.ts`.
  기구의 이름표는 핸들의 길(블록)이나 이룬 핸들의 첫째(기호 세기의 기호)임: 옮겨도 같음. 앱이 넣은 번호와 화살표는 `isCircuitMark`(`edit/elev/name.ts`)로 배선 · 방의 이름 · 도면 확인에서 뺌. 닿는 규칙을 바꾸면 `r822/plan`과 `r822/files`를, `readRuns`를 바꾸면 거기에 `r804/runs`를 함께 돌림.
  타일: `TileCfg.wrap`, 다음 벽의 칸은 `edit/tile/lay.ts`의 `turnLay`(이어진 벽의 시작은 「찍은 점」의 꼴로 적힘), 한 장을 둘로 자른 칸은 `turned`. 자는 `r822/wrap`. 대지: `Site.of`에 둘레의 핸들, 셈은 `src/app/basis.ts`의 `landOf`.
  되풀이는 `tests/circuit822.test.ts` · `tests/app/circuit822.test.ts` · `tests/tile820.test.ts` · `tests/app/areabasis798.test.ts`가 막음.
  남은 것(다음 후보. 분전반마다 다른 전압과 상, 하위 분전반은 823차): 깊이마다 다른 말뚝의 배근, 삼상 삼선 · 나뉜 대로의 전압 강하, 도면에 이미 적힌 회로 번호와 분전반을 가리키는 화살표 읽기, 줄마다 다른 타일, 가구와 위생기구를 전개도에, 기운 천장, 헌치와 단이 진 기초와 슬래브, 계단의 콘크리트, 닫힌 파일을 내역서에 바로 더하기.
- [x] 구적도의 겹친 도형과 붙은 샤프트, 세모만 · 사다리꼴 · 엑셀의 식 · 대지의 비율, 말뚝의 철근, 귀에 붙은 문과 벽 물량(821차 — 리드가 정함):
  구적도는 798차의 면적 산출 근거(`AREABASIS`)임. 도형끼리의 사이는 `src/edit/basis/relate.ts`(`relate`: 겹친 넓이로 가름, `crossesItself`: 나눈 면마다 돈 수, `slits`: 조금 벌어진 이웃), 나누는 법은 `split.ts`의 `Shapes`(`trap` · `tri`. `parts`의 답은 798차와 같아야 함 — 자 `r798/split` · `split2`), 엑셀의 칸은 `sums.ts`의 `basisCells`, 비율은 `ratesOf`. 조각의 갈래를 더하면 `partSize` · `lineOf` · `figureOf` · `wallGaps` · `KIND`를 함께 고침.
  표지에 고른 도형의 핸들을 적음(`basis.ts`의 `Mark.of`. 도면층으로 골랐으면 「*이름」): `lateShapes`가 인쇄하기 전에 견줌.
  말뚝의 배근은 `slab/words.ts`의 `cageIn`, 셈은 `slab/calc.ts`의 `pileBars`. 벽의 귀는 `plandim/walls.ts`: 문짝과 벽의 면을 가르는 `drawn`, 귀를 벽 끝으로 보지 않는 `isCorner`, 두 방향으로 볼 수 있는 네모에서 남길 것(`sure`). 이것을 바꾸면 `r802/dims` · `r816/walls` · `r819/elev` · `r821/bare`를 모두 돌림.
  되풀이는 `tests/basis798.test.ts` · `tests/app/areabasis798.test.ts` · `tests/slab817.test.ts` · `tests/wallqty816.test.ts` · `tests/elev819.test.ts`가 막음.
  남은 것(다음 후보. 구석을 도는 타일과 대지의 둘레는 822차): 줄마다 다른 타일, 깊이마다 다른 말뚝의 배근, 가구와 위생기구를 전개도에, 기운 천장, 헌치와 단이 진 기초와 슬래브, 계단의 콘크리트, 닫힌 파일을 내역서에 바로 더하기.
- [x] 타일 나누기(TILELAYOUT), 옮긴 평면을 따라가는 전개도, 굽은 벽의 폭과 창(820차 — 리드가 정함):
  면을 칸으로 자르기는 `src/edit/tile/cut.ts`(`layOut`: 줄마다 자르고, 테두리에 걸린 칸만 조각으로. 안쪽은 수만 셈. `jointsOf`가 줄눈의 줄), 시작하는 법과 꼴과 좁은 조각은 `lay.ts`(`gridOf` · `layFace` · `betterShift`), 다시 쓰기는 `reuse.ts`(`reuseOf`: 넣어 본 수와 적어도 드는 수), 면 짓기와 지문은 `faces.ts`(`wallFace` · `floorFace` · `inset` · `printOf`), 표지는 `mark.ts`(`OPENCAD_TILE`). 차례는 `src/app/tile.ts`(`Tiles`), 판은 `tile-ui.ts`.
  벽의 면은 넣은 전개도의 표지에서 옴: 전개도의 `WallSpec`에 값을 더하면 `edit/elev/mark.ts`의 싸기와 풀기를 함께 고쳐야 함(모서리 줄의 깊이 `d`가 그렇게 들어감). 앱이 넣은 것을 평면으로 읽지 않는 표는 `edit/elev/name.ts`의 `isAside` · `isTileMark`.
  옮긴 평면은 `src/edit/elev/follow.ts`(`follow`): 꼴이 같은 방, 이름, 방향 표시, 함께 옮겨진 만큼의 표를 모아 정하고 모르면 `ask`. 자리로 적은 값(방만의 높이 · 개구부의 높이 · 정한 문과 창)은 넣은 때의 자리로 간직하고 `Elevs.now`로 옮겨서 봄.
  굽은 벽의 토막마다 휜 길이의 배율과 개구부의 차례는 `plandim/walls.ts`의 `Bow` · `lids`. 이것을 바꾸면 평면 치수 · 벽 물량 · 전개도의 자(`r802/dims` · `r816/walls` · `r819/elev` · `r820/bent`)를 모두 돌림.
  되풀이는 `tests/tile820.test.ts` · `tests/app/tile820.test.ts` · `tests/elev819.test.ts` · `tests/bill818.test.ts`가 막음.
  남은 것(다음 후보. 말뚝의 철근은 821차): 구석을 돌아 이어지는 타일과 줄마다 다른 타일, 가구와 위생기구를 전개도에, 기운 천장, 헌치와 단이 진 기초와 슬래브, 계단의 콘크리트, 닫힌 파일을 내역서에 바로 더하기.
- [x] 방의 전개도(ROOMELEV), 둥근 기초와 말뚝의 물량, 기둥 사이의 보를 창으로 세던 벽 물량(819차 — 리드가 정함):
  벽을 바라본 것으로 나누기는 `src/edit/elev/walls.ts`(`wallsIn`: 둘레를 시계 방향으로 돌면 왼쪽에서 오른쪽. 얕게 꺾였다가 같은 쪽을 보는 것은 한 벽), 그림은 `draw.ts`(`drawElev` · `drawSigns`), 도면에 적는 값과 견주기는 `mark.ts`(`OPENCAD_ELEV`, `sameSpec`), 앱이 넣은 것인지는 `name.ts`(`isElevMark`. 도면을 평면으로 읽는 새 셈을 만들면 `inkOf`를 쓰거나 이것으로 빼야 함). 차례는 `src/app/elev.ts`(`Elevs`), 판은 `elev-ui.ts`.
  방의 둘레와 개구부는 `src/edit/wallqty/read.ts`의 `WallRead.rooms`: 벽 물량이 나눈 면에서 그대로 받으므로 벽 물량의 규칙을 바꾸면 전개도도 함께 바뀜. 개구부를 막는 법(`plandim/walls.ts`의 `readPlan`, `trueGaps`)을 바꾸면 평면 치수 · 벽 물량 · 전개도의 자(`r802/dims` · `r816/walls` · `r819/elev`)를 모두 돌림.
  블록 하나로 넣는 그림이 함께 쓰는 것은 `src/app/drawnblock.ts`(계단에서 떼어 냄). 말뚝은 `src/edit/slab/piles.ts`(`readPiles`)와 `slab/words.ts`의 `pileIn` · `roundIn`.
  되풀이는 `tests/elev819.test.ts` · `tests/app/elev819.test.ts` · `tests/slab817.test.ts` · `tests/wallqty816.test.ts`가 막음.
  남은 것(다음 후보. 전개도의 벽에 타일 나누기와 굽은 벽의 폭은 820차): 가구와 위생기구를 전개도에, 기운 천장, 말뚝의 철근, 헌치와 단이 진 기초와 슬래브, 계단의 콘크리트, 닫힌 파일을 내역서에 바로 더하기.
- [x] 물량 내역서(BILLQTY), 보의 거푸집에 칸마다의 슬래브 두께, 모르는 문과 창을 창호표의 부호로, 기둥 사이를 벽으로 세던 것, 온 동그라미의 주차 구획이 기둥에 걸리던 것(818차 — 리드가 정함):
  셈은 `src/edit/bill/`: 품목으로 모으기 · 할증 · 단가 · 끝수는 `calc.ts`(`billOf`: 수량과 돈은 BigInt로만, `priceFor`, `changesOf`), 단가표 읽기는 `prices.ts`(`readPrices` · `moneyOf`), 표에 적는 값은 `mark.ts`(`OPENCAD_BILL`. 객체 하나의 확장 자료 한도를 넘지 않게 `tableMark`가 줄임). 기능마다의 줄을 받는 것은 `src/app/bill.ts`(`partsOf`: 기능 하나에 토막 하나. 새 물량 기능을 더하면 여기와 `SOURCES`에 더하고, 열어야만 아는 기능이면 `asked`에도: 세지 않은 것을 없는 것으로 보면 넣은 표를 맞출 때 지움), 판은 `bill-ui.ts`. 엑셀의 식은 `BillQty.cells`와 `util/xlsx.ts`의 `XCell`.
  칸마다의 두께는 `src/edit/slab/tops.ts`(`topsOf`: 보의 옆과 기둥의 변에 닿은 칸의 변)와 `frame/calc.ts`의 `beamUnder` · `columnForm`. `frame.ts`와 `slab.ts`는 서로를 부르므로 `slabSource`로만 잇고, 셈하는 동안(`busy`)에는 다시 읽지 않음: 둘의 `late`를 바꾸면 끝없이 서로 부르지 않는지 봄.
  되풀이는 `tests/bill818.test.ts` · `tests/app/bill818.test.ts` · `tests/bays818.test.ts` · `tests/app/roomfinish787.test.ts`가 막음.
  남은 것(다음 후보. 둥근 기초와 말뚝, 보의 두 줄은 819차): 닫힌 파일을 내역서에 바로 더하기, 헌치와 단이 진 슬래브, 계단의 콘크리트, 그려져 있던 돌음계단의 단 세기.
- [x] 기초 · 슬래브 물량(SLABQTY), 문과 창의 높이를 창호표에서 읽기, 따라간 치수의 글이 옆의 글에 붙던 것(817차 — 리드가 정함):
  셈은 `src/edit/slab/`: 글은 `words.ts`, 일람표는 `schedule.ts`(`readBases`: 표의 칸은 `frame/schedule.ts`의 `tablesOf`와 함께 씀), 슬래브의 칸과 온통기초는 `cells.ts`(`readCells`: 선이 나눈 면은 `wallqty/faces.ts`의 `facesOf`, X는 `crossesOf`), 물량은 `calc.ts`(`padAmounts` · `stripAmounts` · `cellAmount` · `barsOf` · `footprint`), 표에 적는 값은 `mark.ts`(`OPENCAD_SLAB`, `cfgmark.ts`를 벽 물량과 함께 씀).
  독립기초와 줄기초는 `frame/plan.ts`의 `readPlan`을 `foot`으로 불러 기둥과 보처럼 읽음(ㄱ자 귀는 그때만). `readPlan`을 바꾸면 보 · 기둥 물량과 기초를 함께 봄. 도면에서 읽고 표로 내는 것은 `src/app/slab.ts`(`SlabQty`), 판은 `slab-ui.ts`, 여러 도면은 `slabset.ts` · `slabset-ui.ts`.
  창호표는 `src/edit/finish/openings.ts`(`sizesIn` · `heightsAt`)와 `src/app/openread.ts`. 표와 부호는 여러 도면 점검의 `check/crossread.ts`가 읽은 것임: `readCross`를 바꾸면 벽 물량과 마감 물량도 봄.
  되풀이는 `tests/slab817.test.ts` · `tests/app/slab817.test.ts` · `tests/openings817.test.ts` · `tests/plandim802.test.ts`가 막음.
  남은 것(다음 후보): 그려져 있던 돌음계단의 단 세기, 한 바퀴를 넘는 나선의 자른 선, 세 구간이 도는 계단, 헌치와 단이 진 슬래브, 둥근 기초와 말뚝, 계단의 콘크리트, 기둥의 보조 띠철근, 층마다의 보 · 기둥을 한 표로, 선이 없는 일람표, 굽은 벽과 해치로만 그린 벽, 문과 창 위아래에 대는 뼈대, 실제 도면으로 견주기.
- [x] 벽 물량(WALLQTY), 마감재마다 더하기, 맞은편 줄이 통째로 가로줄인 주차 구획, 벽 읽기가 놓치던 벽의 면과 개구부, 옆으로 나눈 일람표의 토막(816차 — 리드가 정함):
  셈은 `src/edit/wallqty/`: 읽기는 `read.ts`(`readWalls`: 벽의 선 · 문과 창 · 벽 끝은 `plandim/walls.ts`의 `readPlan`이 읽은 것을 쓰고, `trueGaps`가 개구부가 아닌 것을 뺌. `colour`가 면마다 벽의 속인지 정하고, 띠(`Band`)를 찾아 늘이고, 겹친 데의 임자를 정한 뒤 `cutAway`로 뺌. 모두 mm), 볼록한 다각형은 `poly.ts`, 물량은 `calc.ts`(`amountOf` · `groupsOf`), 표에 적는 값은 `mark.ts`(`OPENCAD_WALL`, JSON을 나눠 적음).
  도면에서 읽고 표로 내는 것은 `src/app/wallqty.ts`(`WallQty`), 판은 `wallqty-ui.ts`, 여러 도면은 `wallset.ts` · `wallset-ui.ts`. 마감표 읽기와 더하기는 `src/edit/finish/schedule.ts`(표의 칸은 `frame/schedule.ts`의 `tablesOf`와 함께 씀), 창은 `src/app/roomstuff-ui.ts`.
  `readPlan`을 바꾸면 평면 치수와 벽 물량을 함께 봄. 사람이 정한 문과 창은 자리(도면 좌표)로 적어 20 mm 안에서 찾고, 종류는 두께를 3 mm 안에서 견줌: 반올림한 열쇠를 쓰지 않음.
  되풀이는 `tests/wallqty816.test.ts` · `tests/app/wallqty816.test.ts` · `tests/finish816.test.ts` · `tests/plandim802.test.ts` · `tests/parking811.test.ts` · `tests/crosscheck809.test.ts`가 막음.
  남은 것(817차 덧말: 창호표의 높이와 슬래브 · 기초의 물량은 풀림): 굽은 벽과 해치로만 그린 벽의 물량, 창호표에서 문과 창의 높이를 읽어 자리마다 넣기, 문과 창 위아래에 대는 뼈대, 슬래브 · 기초의 물량, 기둥의 보조 띠철근, 선이 없는 일람표, 층마다의 구조 평면을 한 표로, 헌치, 그려져 있던 돌음계단의 단 세기, 한 바퀴를 넘는 나선의 자른 선, 세 구간이 도는 계단, 멈춤선과 세로줄로 채운 칸이 섞인 주차 줄, 실제 도면으로 견주기.
- [x] 보 · 기둥 물량(FRAMEQTY), 맞은편 칸의 빗금까지 늘어나던 주차 구획, 땅의 귀와 옹벽 아래와 둑의 비탈에서 튀는 점, 한 줄에 놓였지만 떨어진 선(815차 — 리드가 정함):
  셈은 `src/edit/frame/`: 글은 `words.ts`(`markCell` · `planMark` · `sizeOf` · `barsOf` · `tieOf` · `floorsOf`, 머리글의 뜻은 `roleOf` · `partOf`), 일람표는 `schedule.ts`(`readSchedules` — 칸의 왼쪽과 위의 머리글에서 뜻을 앎), 평면은 `plan.ts`(`readPlan`: `pairAt`이 부호의 두 줄을, `endOf`가 받치는 데까지를, `slab`이 슬래브가 있는 칸을 정함. 모두 mm), 물량은 `calc.ts`(`rowsOf` · `beamForm` · `columnForm` · `beamBars` · `columnBars`), 표에 적는 값은 `mark.ts`(`OPENCAD_FRAME`. 새 값은 실수 목록의 끝에).
  도면에서 읽고 표로 내는 것은 `src/app/frame.ts`(`FrameQty`), 판은 `frame-ui.ts`. 넣은 물량표도 부호와 단면이 있는 표라 일람표로 읽지 않게 뺌. 표의 같은 칸을 묶을 때 반올림한 열쇠를 쓰지 않고 허용 안에서 견줌(`Rects`). 두 선분이 만나는지는 `runs/plane.ts`의 `meets` 하나로 배관 · 관로 · 철근과 함께 씀.
  되풀이는 `tests/frame815.test.ts` · `tests/app/frame815.test.ts` · `tests/parking811.test.ts` · `tests/ground805.test.ts`가 막음.
  남은 것(816차 덧말: 벽의 물량은 풀림): 벽 · 슬래브 · 기초의 물량, 기둥의 보조 띠철근, 선이 없는 일람표, 층마다의 평면을 한 표로, 헌치, 그려져 있던 돌음계단의 단 세기, 한 바퀴를 넘는 나선의 자른 선, 세 구간이 도는 계단, 원형과 부채꼴로 놓이는 철근, 단면의 점으로 그린 철근, 이을 관의 바닥에 맞춰 거꾸로 셈하기, 여러 도면의 관로 구간 표를 하나로, 실제 도면으로 견주기.
- [x] 돌음계단과 나선(STAIR), 번갈아 놓이는 두 지름과 치수에 적힌 배근 · 여러 도면의 철근 일람표(REBAR), 지우기만 한 표의 셀, 가장자리의 튀는 점(814차 — 리드가 정함):
  돌음계단의 평면 셈은 `src/edit/stair/wind.ts`(`Wind`: 단의 선 `rule` · 가장자리 `side` · 안쪽에서 떨어진 줄 `line` · 걷는 화살 `arrow`), 그림은 `windplan.ts`(`planWound`). 단면 · 표 · 머리 위는 재는 줄을 따라 편 곧은 계단 하나로 셈해 811차의 것을 그대로 씀(`Stair.wind`가 있으면 돌음계단이고 `runs`는 편 구간 하나임). 한 바퀴를 넘는 나선의 머리 위는 `spiralHead`, 자리에 드는 꼴은 `woundIn`(모두 `shape.ts`). 도면에 적는 값은 `mark.ts`의 다섯째 글 하나(`wind=3;walk=300;…`): 실수의 뒤에는 층마다의 층고가 이어져 더 끼울 수 없음.
  번갈아 놓이는 것은 `readBar(글, 몇째)`와 `Values.of` · `turn` · `full`, 한 글을 나눠 쓰는 철근들은 `Rebar.mates` · `pairUp`. 치수에 붙은 글의 철근은 `findBars`가 다른 글을 다 읽은 뒤에 찾음. 여러 도면은 `src/app/rebarset.ts`(`BarSet`)와 `rebarset-ui.ts`, 지름마다의 합계는 `sumLines`(`rebar.ts`) 하나로.
  되풀이는 `tests/stair814.test.ts` · `tests/rebar814.test.ts` · `tests/app/stair811.test.ts` · `tests/batch790.test.ts` · `tests/ground805.test.ts`가 막음.
  남은 것(815차 덧말: 보 일람표에서 배근 읽기는 풀림): 보 일람표에서 배근 읽기, 세 구간이 도는 계단, 그려져 있던 돌음계단의 단 세기, 나선의 도착하는 참, 벽과 나란히 자른 단면, 원형과 부채꼴로 놓이는 철근, 단면의 점으로 그린 철근, 이을 관의 바닥에 맞춰 거꾸로 셈하기, 여러 도면의 관로 구간 표를 하나로, 줄마다 간격을 달리해 더 놓기, 모양이 다른 블록을 놓을 자리를 사람이 고르기, 가림막에 가린 기호, 계획면을 여럿으로 · 기운 바닥의 비탈, 지리 좌표계의 변환, 실제 도면으로 견주기.
- [x] 철근 일람표(REBAR), 글꼴에 없는 한자를 기기의 글꼴로, 가운데가 메워지던 한자, 긴 관로에 간격마다 맨홀(813차 — 리드가 정함):
  셈은 `src/edit/rebar/`: 배근의 글은 `words.ts`(`readBar` · `rewrite`), 개수와 이음과 정척은 `calc.ts`(`countOf` · `piecesOf` · `packOf` · `joinRanges`), 한 가닥의 모양은 `shape.ts`(`shapeOf` · `sameShape` · `figureOf`), 글이 가리키는 철근과 범위 찾기는 `find.ts`(`findBars` — 하나로 정해지지 않으면 고르지 않음), 일람표의 그림은 `sheet.ts`(`sheetFig`), 도면에 적는 값은 `mark.ts`(`OPENCAD_REBAR`. 새 값은 목록의 끝에). 모두 mm로 셈함.
  도면에서 읽고 셈하는 것은 `src/app/rebar.ts`(`Rebar`: `load` · `finish` · `rows` · `sums` · `read`), 번호와 일람표를 그리고 맞추는 것은 `rebar-draw.ts`(`RebarDraw`: `plan`이 모두 지어 견주고 `apply`가 한 번에 넣음), 판은 `rebar-ui.ts`. 값은 번호 글에 적고, 사람의 선과 글에는 어느 번호의 무엇인지만 적음. 길이와 범위는 그 선에서, 지름과 간격은 그 글에서 늘 다시 읽음. 블록 안의 그림을 짓고 사람이 고쳤는지 아는 것은 `figblock.ts`를 관로의 종단도와 함께 씀. 앱이 넣은 번호와 일람표는 지반과 배관 수량이 읽지 않게 뺌.
  기기의 글꼴을 본뜨는 것은 `src/text/devicefont.ts`(`DeviceFont` · `traceRaster` · `scriptOf`), 실은 글꼴에 없는지 아는 것은 `OutlineLibrary`(`cjkFaceOf` · `box`), 네모로 그린 글자는 `TextEngine.boxed`에서 장면의 알림(`font.missing`)으로 감. 구멍을 어느 윤곽에 붙이는지는 `triangulateContours`. 간격마다 맨홀은 `SewerDraw.divide`.
  되풀이는 `tests/rebar813.test.ts` · `tests/app/rebar813.test.ts` · `tests/text/devicefont813.test.ts` · `tests/sewer812.test.ts`가 막음.
  남은 것(814차 덧말: 돌음계단의 평면 · 번갈아 놓이는 두 지름 · 여러 도면의 일람표는 풀림): 돌음계단의 평면과 세 구간이 도는 계단, 번갈아 놓이는 두 지름의 철근, 원형과 부채꼴로 놓이는 철근, 보 일람표에서 읽기, 단면의 점으로 그린 철근, 여러 도면의 일람표를 하나로, 이을 관의 바닥에 맞춰 거꾸로 셈하기, 여러 도면의 관로 구간 표를 하나로, 줄마다 간격을 달리해 더 놓기, 모양이 다른 블록을 놓을 자리를 사람이 고르기, 가림막에 가린 기호, 계획면을 여럿으로 · 기운 바닥의 비탈, 지리 좌표계의 변환, 실제 도면으로 견주기.
- [x] 관로 종단도(SEWER), 원을 따라 가장 많이 놓는 주차 구획, 층마다 층고가 다른 계단실의 단면, 앞 구간만 센 계단을 모른다고 하기(812차 — 리드가 정함):
  셈은 `src/edit/sewer/`: 맨홀과 구간과 흐르는 쪽은 `net.ts`(`netOf` · `flowOf` · `crossings`), 관 바닥과 흙덮기와 파는 흙은 `levels.ts`(`levelsOf` · `passes`), 종단도의 그림은 `chart.ts`(`chartOf`), 적힌 글은 `words.ts`(`readSpan` · `readLevels`), 도면에 적는 값은 `mark.ts`(`OPENCAD_SEWER`. 새 값은 목록의 끝에). 모두 m로 셈하고 관의 지름과 두께만 mm임.
  도면에서 읽고 어느 맨홀인지 알아보는 것은 `src/app/sewer.ts`(`Sewer`: `assemble` · `finish` · `written`), 도면에 그리고 맞추는 것은 `sewer-draw.ts`(`SewerDraw`: `plan`이 바꿀 것을 모두 지어 견주고 `apply` · `move` · `outlet`이 한 번에 넣음. 바꿀 것이 없으면 도면과 맞는 것임), 판은 `sewer-ui.ts`. 관로의 자리는 도면의 선이고 값은 맨홀의 동그라미에 적힌 것이 정본임. 앱이 넣은 것은 지반(`terrain-read.ts`)과 배관 수량(`runqty.ts`)이 읽지 않게 뺌.
  계단의 층마다의 층고는 `StairSpec.rises`와 `tiersOf`(`edit/stair/shape.ts`). 굽은 줄에 걸리는 자리는 `shutBy`(`edit/parking/bend.ts`)가 식으로 냄.
  되풀이는 `tests/sewer812.test.ts` · `tests/app/sewer812.test.ts` · `tests/stair811.test.ts` · `tests/parking811.test.ts`가 막음.
  남은 것(813차 덧말: 간격마다 맨홀은 풀림): 돌음계단과 세 구간이 도는 계단, 긴 곧은 관에 넣은 간격마다 맨홀 넣기, 이을 관의 바닥에 맞춰 거꾸로 셈하기, 여러 도면의 관로 구간 표를 하나로, 줄마다 간격을 달리해 더 놓기, 모양이 다른 블록을 놓을 자리를 사람이 고르기, 가림막에 가린 기호, 참조 비교와 블록의 정의 안에서 그리기 차례만 바뀐 것, 굽은 벽의 끝을 벽의 가운데나 축으로 재기, 계획면을 여럿으로 · 기운 바닥의 비탈, 굽은 중심선의 평균 단면법 보정, 수량표를 다른 컴퓨터에서도 알아보기, 지리 좌표계의 변환, 실제 도면으로 견주기.
- [x] 계단 그리기와 세기(STAIR), 굽은 선을 따라 놓는 주차 구획, 여러 도면의 주차 대수, 워커 둘이 나눠 읽는 여러 도면 점검(811차 — 리드가 정함):
  셈은 `src/edit/stair/`: 단과 구간과 참의 자리, 옆에서 본 윗면과 아랫면, 머리 위, 자리에 드는 꼴은 `shape.ts`(`stairOf` · `laneOf` · `headroom` · `fitsIn`), 그림은 `plan.ts`(`planOf`)와 `section.ts`(`sectionOf` — 둘 다 `Picture`를 냄), 그려진 계단은 `find.ts`(`findStairs`), 블록에 적는 값은 `mark.ts`(`OPENCAD_STAIR`. 새 값은 목록의 끝에). 모두 mm로 셈함.
  도면에 넣고 함께 고치는 것은 `src/app/stairs.ts`(`Stairs`: `put` · `change` · `texts`), 판은 `stairs-ui.ts`(꼴은 `runqty-ui.ts`의 `RUN_STYLE`). 화면의 그림은 `view.overlay.stairs`. 넣은 계단의 값은 도면에 적힌 것이 정본임: 칸을 고치면 명령으로 바꿈. 평면의 규칙을 바꾸면 `find.ts`가 도로 읽는지 함께 볼 것.
  굽은 줄은 `src/edit/parking/bend.ts`(`alongArc` · `seated` · `rowFrom`), 여러 도면을 읽는 차례는 `src/app/manyfiles.ts`(`ManyFiles` — 배관 · 기호 · 주차가 이어받음)와 칸 `manyfiles-ui.ts`, 주차의 표는 `parkset.ts`. 점검의 둘째 워커는 `CheckSet`의 마지막 인자이고 `each`의 `pair`로 읽을 때만 씀.
  되풀이는 `tests/stair811.test.ts` · `tests/app/stair811.test.ts` · `tests/parking811.test.ts` · `tests/checkset793.test.ts`가 막음.
  남은 것(812차 덧말: 층마다 층고가 다른 계단실 · 굽은 줄의 시작은 풀림): 돌음계단과 세 구간이 도는 계단, 층마다 층고가 다른 계단실의 단면, 굽은 줄의 시작을 옮겨 가장 많이 놓기, 줄마다 간격을 달리해 더 놓기, 모양이 다른 블록을 놓을 자리를 사람이 고르기, 가림막에 가린 기호, 참조 비교와 블록의 정의 안에서 그리기 차례만 바뀐 것, 굽은 벽의 끝을 벽의 가운데나 축으로 재기, 계획면을 여럿으로 · 기운 바닥의 비탈, 굽은 중심선의 평균 단면법 보정, 수량표를 다른 컴퓨터에서도 알아보기, 지리 좌표계의 변환, 실제 도면으로 견주기.
- [x] 주차 구획 넣기와 세기(PARKING), 이어진 치수의 합, 선이 없는 표와 다중 삽입의 부호, 글만 다른 기호를 속성으로, 배관 수량이 빠뜨리던 도면층(810차 — 리드가 정함):
  셈은 `src/edit/parking/`: 구획의 꼴과 한 줄에 앉히기는 `row.ts`(`shapeOf` · `pack` · `hitSpan`), 선을 따라 놓기와 자리 채우기는 `fill.ts`(`alongLine` · `fillArea`. 옮겨 볼 시작은 `Plate.starts`, 벽에 붙이기는 `settled`), 그려진 구획은 `find.ts`(`findStalls`), 차로 · 기둥 사이 · 도는 길은 `check.ts`(`Lot` · `driveAlong`), 블록에 적는 줄의 자료는 `mark.ts`(`OPENCAD_PARKING`). 모두 mm로 셈하고, 큰 좌표는 `Parking`이 가까운 원점으로 옮겨 줌.
  고르고 놓고 번호를 매기고 모으기는 `src/app/parking.ts`(`Parking`: `along` · `fill` · `commit` · `renumber` · `relay`), 판은 `parking-ui.ts`(꼴은 `runqty-ui.ts`의 `RUN_STYLE`). 화면의 그림은 `view.overlay.parking`. 놓는 규칙을 바꾸면 `fill.ts`의 두 길(선을 따라 · 자리에)과 `relay`가 같은 답을 내는지 함께 볼 것.
  이어진 치수는 `src/edit/check/dimchain.ts`(`chainSums`), 선이 없는 표는 `opentable.ts`(`openTable`), 다중 삽입은 `src/edit/nested.ts`의 `cellsOf`. 고르지 않은 도면층은 `net.ts`의 `sizedLayers`(`on` · `doubt`). 글을 속성으로는 `symbolblock.ts`의 `toBlocks` 마지막 인자, 획인지 지나는 선인지는 `find.ts`의 `tips` · `leaves`.
  되풀이는 `tests/parking810.test.ts` · `tests/app/parking810.test.ts` · `tests/checkset793.test.ts` · `tests/crosscheck809.test.ts` · `tests/symbolrooms809.test.ts` · `tests/runqty804.test.ts` · `tests/ground805.test.ts`가 막음.
  남은 것(811차 덧말: 굽은 선 · 여러 도면의 주차 대수 · 계단의 평면 · 점검의 빠르기는 풀림): 굽은 선을 따라 놓는 구획, 줄마다 간격을 달리해 더 놓기, 여러 도면의 주차 대수를 한 표로, 계단의 평면, 큰 묶음에서 점검의 빠르기, 모양이 다른 블록을 놓을 자리를 사람이 고르기, 가림막에 가린 기호, 참조 비교와 블록의 정의 안에서 그리기 차례만 바뀐 것, 굽은 벽의 끝을 벽의 가운데나 축으로 재기, 계획면을 여럿으로 · 기운 바닥의 비탈, 굽은 중심선의 평균 단면법 보정, 수량표를 다른 컴퓨터에서도 알아보기, 지리 좌표계의 변환, 실제 도면으로 견주기.
- [x] 도면끼리 맞는지 보기(CHECKSET — 부호와 일람표 · 참조 기호와 상세 · 도면 목록과 표제란), 방 면적표 없이 방마다 세기, 있는 블록으로 바꾸기, 타원으로 그린 벽, 띄어쓰기만 다른 용어집(809차 — 리드가 정함):
  읽기는 워커의 점검 자료에 함께 듦(`facts.ts`의 `cross`): `src/edit/check/crossread.ts`(`readCross` — 글과 선은 표제란 읽기의 `SheetInk` · `Plane`을 함께 씀. 꼴은 `ringsIn`, 낱낱의 선으로 풀린 다각형은 `sidesOf`와 `looseRing`, 표는 `tablesIn`), 말과 견주는 꼴은 `crosswords.ts`(`headRole` · `markKey` · `marksIn` · `countIn` · `callsIn`).
  견주기는 `src/app/crosscheck.ts`(`crossCheck` — 고른 것은 `CrossPick`, 짐작해 보일 것은 `CrossView`): 고르기를 바꾸면 다시 읽지 않고 이것만 다시 함. 갈래는 `checkset.ts`의 `tag` · `call` · `lone` · `index` · `vague`, 말은 `CROSS_SAYS` · `CROSS_NOTES`, 고르는 칸은 `checkcross-ui.ts`. 고치기는 `FixJob.cells`(글 자리와 새 글).
  새 머리글의 말은 `crosswords.ts`의 `HEADS`에. 뜻이 넓은 말(번호)은 `no`로 두어 개수의 열이 있을 때만 부호로 봄. 「없다」고 말하는 규칙을 넓힐 때는 `.runtime`의 무작위 묶음에서 헛것이 0인지 먼저 볼 것.
  방을 짐작하는 것은 `src/app/planrooms.ts`(평면 치수의 `guessWalls` · `readPlan`), 잘게 나눈 동그라미는 `src/edit/symbol/chords.ts`(`chordRuns`), 있는 블록은 `symbolblock.ts`의 `fitBlock` · `seatOf`. 타원 벽의 개구부는 `src/edit/plandim/rounds.ts`의 `ovalLids`, 방 면적에서는 `src/edit/hatch/openings.ts`의 `sameRound`. 용어집은 `WordSet.fill`의 `loose`.
  되풀이는 `tests/crosscheck809.test.ts` · `tests/app/crosscheck809.test.ts`(묶음을 짓는 도우미 `tests/crosssheet.ts`) · `tests/symbolrooms809.test.ts` · `tests/wordset800.test.ts`가 막음.
  남은 것(810차 덧말: 치수의 합 · 선이 없는 표 · 다중 삽입 · 글을 속성으로는 풀림): 이어진 치수의 합과 전체 치수가 다른 데, 선이 없는 표, 다중 삽입 안의 부호, 글만 다른 기호를 속성으로 바꾸기, 가림막에 가린 기호, 참조 비교와 블록의 정의 안에서 그리기 차례만 바뀐 것, 굽은 벽의 끝을 벽의 가운데나 축으로 재기, 계획면을 여럿으로 · 기운 바닥의 비탈, 굽은 중심선의 평균 단면법 보정, 수량표를 다른 컴퓨터에서도 알아보기, 지리 좌표계의 변환, 실제 도면으로 견주기.
- [x] 블록이 아닌 기호 세기(SYMBOLCOUNT), 개정 구름을 두를 자리의 그림, 그리기 차례만 바뀐 것, 굽은 벽의 치수를 벽에 잇기, 꺾인 땅의 튀는 점(808차 — 리드가 정함):
  셈은 `src/edit/symbol/`: 도면의 조각과 자리로 찾는 칸은 `ink.ts`(`Mark` · `Grid` — 긴 선은 지나는 칸에만), 찾기는 `find.ts`(`symbolOf` → `finderIn` → `findSymbols`. 자세 하나를 보는 것은 `Judge.look`, 기호 안의 다른 것은 `extras`, 까닭은 `WHYS`). 덮였는지는 점으로 봄: 나뉜 선과 이은 선을 가르지 않으려는 것임.
  고르고 간직하고 방마다 모으기는 `src/app/symbolcount.ts`(`SymbolCount`), 판은 `symbolcount-ui.ts`(꼴은 `runqty-ui.ts`의 `RUN_STYLE`), 여러 도면은 `symbolset.ts`, 블록으로 바꾸기는 `symbolblock.ts`(`toBlocks` · 꼭 겹치는지는 `fits`). 화면의 그림은 `view.overlay.symbols`.
  그리는 차례는 `src/edit/compare/order.ts`(`orderChanges`): `compareSpaces`의 마지막 인자가 참일 때만. 쓴 파일을 확인하는 셈(`check.ts` · `packcheck.ts`)은 보지 않음. 두를 자리의 그림은 `src/edit/revise/picture.ts`와 `src/app/revisepic.ts`, 묻는 것은 워커 `revise`의 `see`.
  굽은 벽의 이을 자리는 `RoundDraft.spots`, 따라간 것과 사람이 고친 것을 가르는 셈은 `mark.ts`의 `wentRound`. 튀는 점은 `build.ts`의 `lone`과 `leap`. 소스의 주석을 지우는 감사는 `tests/srctext.ts`의 `withoutComments`를 쓸 것.
  되풀이는 `tests/symbolcount808.test.ts` · `tests/app/symbolcount808.test.ts` · `tests/revise806.test.ts` · `tests/app/reviseset806.test.ts` · `tests/plandim802.test.ts` · `tests/ground805.test.ts`가 막음.
  남은 것(809차 덧말: 있는 블록 · 방마다 · 다각형으로 풀린 동그라미 · 타원 벽 · 띄어쓰기만 다른 원문은 풀림): AutoCAD의 BSEARCH처럼 있는 블록으로 바꾸기와 글만 다른 것을 속성으로, 방 면적표를 열지 않고 방마다 세기, 다각형으로 풀린 동그라미, 가림막에 가린 기호, 참조 비교와 블록의 정의 안에서 그리기 차례만 바뀐 것, 타원으로 그린 벽 · 끝을 벽의 가운데나 축으로 재기, 용어집에서 띄어쓰기만 다른 원문 채우기, 계획면을 여럿으로 · 기운 바닥의 비탈, 굽은 중심선의 평균 단면법 보정, 수량표를 다른 컴퓨터에서도 알아보기, 지리 좌표계의 변환, 실제 도면으로 견주기.
- [x] 도면의 글을 표로 내어 고치기에서 빠졌던 것(WORDSET), 굽은 벽의 치수(PLANDIM), 창을 옮긴 뒤의 평면 치수, 능선의 튀는 점, 방 면적표의 층과 용도, 주석 객체에 축척을 더하며 배치 만들기, 긴 글의 정규식(807차 — 리드가 정함):
  글을 표로 내고 되돌려 넣기는 800 · 801차의 두 말 도면이 이미 하던 것이라 새 창을 만들지 않음. 스프레드시트가 바꾼 꼴은 `src/app/titleset.ts`의 `reshaped`(표제란 고치기와 함께 씀), 날짜가 된 옮긴 글은 `wordset.ts`의 `DATED`, 수만 다른 글은 `src/edit/batch/numfill.ts`(`numberFill`), 표기가 갈린 글은 `marks.ts`의 `looseKey`와 `WordSet.variants` · `unify`, 용어집 파일은 `wordbooks.ts`의 `bookPairs`. 치수 글의 자리는 `wordput.ts`의 `dimSpot`.
  굽은 벽을 읽기는 `src/edit/plandim/rounds.ts`(`curvedWalls` → 개구부를 막는 `roundLids` → 방을 찾은 뒤 `roundsOf`), 치수를 만들고 견주기는 `src/app/planround.ts`(`roundDims`). 곧은 치수의 `drafts`와 따로 `PlanView.rounds`에 둠.
  튀는 점의 가리기는 `src/edit/ground/build.ts`의 `shaped`: 소수점을 빠뜨린 정수에는 쓰지 않음. 근거의 층과 용도는 `BASIS_KEEP`으로 `Rooms.withUse`가 읽음. 주석 축척은 `LayoutJob.annotate`.
  되풀이는 `tests/wordset800.test.ts` · `tests/titleset792.test.ts` · `tests/plandim802.test.ts` · `tests/ground805.test.ts` · `tests/layoutset801.test.ts` · `tests/app/rooms777.test.ts` · `tests/app/areabasis798.test.ts`가 막음.
  남은 것(808차 덧말: 두를 자리의 그림 · 그리기 차례 · 벽에 잇기 · 꺾인 땅의 가장자리는 풀림): 개정 구름을 두를 자리를 그림으로 미리 보기, 그리기 차례만 바뀐 것을 비교와 개정 표시에서 말하기, 굽은 벽의 치수를 벽에 잇기 · 타원으로 그린 벽 · 끝을 벽의 가운데나 축으로 재기, 용어집에서 띄어쓰기만 다른 원문 채우기, 꺾인 땅의 가장자리에서 놓치는 튀는 점, 계획면을 여럿으로 · 기운 바닥의 비탈, 굽은 중심선의 평균 단면법 보정, 수량표를 다른 컴퓨터에서도 알아보기, 지리 좌표계의 변환, 실제 도면으로 견주기.
- [x] 앞 판과 달라진 자리에 구름과 번호를 달고 개정 표에 줄 넣기(REVISIONSET), 여러 도면의 배관을 한 표로, 깎고 쌓는 자리의 테두리, 창과 창 사이의 벽을 마주 보는 문 자리(806차 — 리드가 정함):
  셈은 `src/edit/revise/`: 두를 자리는 `regions.ts`(`Regions` — 비교의 줄마다 자리를 답하거나 뺀 까닭을 답함), 묶기와 구름과 번호의 자리는 `clouds.ts`, 번호와 날짜의 꼴은 `number.ts`, 표를 찾기는 `revtable.ts`(`findRevTables` — 네 꼴), 줄을 쓰기는 `revrow.ts`(`writeRow`), 차례는 `revise.ts`(`revise`), 표지는 `mark.ts`. 비교는 `compareSpaces`를 함께 씀.
  넣은 표지(`OPENCAD_REVISION`)로 다시 돌릴 때 앞서 넣은 것을 찾음. 표제란을 읽는 자리에서는 `isTag`인 블록을 뺄 것: 개정 블록의 속성이 표제란의 개정 칸으로 읽힘.
  쓴 파일의 확인은 `check.ts`의 `checkEdited`에 한 고침들(`{ ops }`)을 넘겨 처음 도면에 다시 해 보고 견줌. R12의 POLYLINE과 LWPOLYLINE, R2000의 표 그림은 같은 것으로 셈.
  차례와 글은 `src/app/reviseset.ts`(`ReviseSet` · `tellOf`), 창은 `reviseset-ui.ts`. 짝은 여러 도면 비교의 `CompareSet`을 그대로 씀.
  여러 도면의 배관은 `src/app/runset.ts`(`RunSet`)와 `runset-ui.ts`, 셀 도면층의 지시선은 `net.ts`의 `unled`, 테두리는 `src/edit/ground/rims.ts`(`rimsOf`)와 `Terrain.zones`. 평면 치수의 문 자리는 `walls.ts`.
  되풀이는 `tests/revise806.test.ts` · `tests/app/reviseset806.test.ts` · `tests/runqty804.test.ts` · `tests/ground805.test.ts` · `tests/app/terrain805.test.ts` · `tests/plandim802.test.ts` · `tests/text/text.test.ts`가 막음.
  남은 것(다음 후보): 그리기 차례만 바뀐 것을 비교와 개정 표시에서 말하기, 구름을 두를 자리를 그림으로 미리 보기, 글을 읽는 정규식 가운데 길이의 제곱으로 느는 것(`fileguard.ts` · `scales.ts` · `titlewords.ts` 등)(807차 덧말: 도면의 글이 닿는 것은 풀림. 굽은 벽 · 근거의 용도와 층 · 주석 객체도 풀림), 계획면을 여럿으로 · 기운 바닥의 비탈, 굽은 중심선의 평균 단면법 보정, 수량표를 다른 컴퓨터에서도 알아보기, 굽은 벽의 치수, 근거의 용도와 층을 방 면적표의 표에도, 주석 객체에 축척을 더하며 배치 만들기, 지리 좌표계의 변환, 실제 도면으로 견주기.
- [x] 분수로 적은 길이 읽기, 측량한 점에서 지반 · 등고선 · 단면 · 토공량(TERRAIN), 지시선으로 끌어낸 굵기와 색으로 계통 나누기(805차 — 리드가 정함):
  길이의 분수는 `src/core/units.ts`(`parseLength`) 한 자리임. 정수와 분수 사이에 빈칸이나 `-`가 있을 때만 함께 읽음. 수를 읽는 정규식은 `\d+(?:\.\d*)?` 꼴로 적을 것: `\d+\.?\d*`는 긴 글에서 길이의 제곱으로 느려짐.
  지반의 셈은 `src/edit/ground/`: 삼각망은 `tin.ts`(`Mesh` — 자리를 2^26칸에 맞춰 방향을 꼭 맞게 셈함, `force`가 꺾이는 선을 넣음), 점과 선에서 짓기는 `build.ts`(`buildGround` — 한자리 · 만나는 선 · 튀는 점 · 벗기기), 두 면을 겹치는 셈은 `soup.ts`(`overlay` · `cutFill`), 비탈은 `pit.ts`(`aprons` · `reached`), 등고선은 `contour.ts`(`contours` · `smoothed`), 단면은 `section.ts`, 높이 글의 짝은 `heights.ts`, 표지는 `mark.ts`. 길이는 모두 m이고 첫 점의 둘레로 옮김.
  볼록한 조각을 자르는 것은 `keep` 하나로만 할 것: 거의 겹친 귀를 하나로 하지 않으면 그 변의 방향이 잡음이 되어 조각이 사라짐.
  차례는 `src/app/terrain.ts`(`Terrain`), 도면 읽기는 `terrain-read.ts`, 도면에 넣는 그림은 `terrain-draw.ts`, 파일과 표와 다시 맞추기는 `terrain-put.ts`, 판은 `terrain-ui.ts`. 넣는 것을 더하면 `sumOf`(지문) · `placed` · `NAMES`에 함께 넣을 것.
  배관의 지시선은 `src/edit/runs/lead.ts`(`leadFinder`)와 `planink.ts`(`inkOf`의 `more`), 두 배일 수 있는 두 줄은 `net.ts`의 `bare` · `twins`. 색과 선종류는 `snap-app.ts`의 `lookOf`.
  되풀이는 `tests/ground805.test.ts` · `tests/app/terrain805.test.ts` · `tests/runqty804.test.ts` · `tests/core/units.test.ts`가 막음.
  남은 것(다음 후보): 여러 도면의 배관을 한 표로, 깎고 쌓는 자리의 테두리를 도면에 넣기(806차 덧말: 이 둘은 풀림), 계획면을 여럿으로 · 기운 바닥의 비탈, 굽은 중심선의 평균 단면법 보정, 수량표를 다른 컴퓨터에서도 알아보기, 굽은 벽의 치수, 근거의 용도와 층을 방 면적표의 표에도, 주석 객체에 축척을 더하며 배치 만들기, 지리 좌표계의 변환, 실제 도면으로 견주기.
- [x] 이어진 선에서 배관 · 배선의 길이와 이음쇠 · 기호를 세기(RUNQTY)와, 도면과 달라진 표를 인쇄하기 전에 말하기 · 경계의 차례와 방위 · 글과 배율이 모두 틀린 배치 치수(804차 — 리드가 정함):
  셈은 `src/edit/runs/`: 굵기의 글은 `sizes.ts`(`readSize`), 선을 길로 읽기는 `net.ts`(`readRuns`: 겹침 `unite` → 두 줄 `fold` → 반원 `unjump` → 갈래 `split` → 마디 → 틈 → 글 → 따라가기 → 이음쇠), 셀 도면층의 짐작은 `guessSystems`, 그린 기호는 `alike.ts`(`findAlike`). 범례는 `src/edit/legend.ts`로 떼어 여러 도면 수량과 함께 씀.
  차례와 구역 · 수직 · 앞의 값은 `src/app/runqty.ts`(`RunQty`), 판과 화면의 그림은 `runqty-ui.ts`. 도면에서 모으기는 평면 치수와 같은 `planink.ts`(`inkOf`)임. 이음쇠를 더하면 `FitKind` · `FITS` · `TABLE_WORDS`에 함께 넣을 것.
  인쇄하기 전의 물음은 `src/app/drawnlate.ts`(`askLate` · `tellLate`). 셈해 넣는 것을 새로 만들면 도면의 표지로 알 수 있는 것은 `lateThings`에, 이 창의 목록만 아는 것은 `lateLists`에 넣을 것. 점 번호와 좌표표를 도면만 보고 읽는 몫은 `pointbook.ts`(`PointBook` · `latePoints`)로 떼어 판 · 인쇄 · 점검이 함께 씀. 표의 표지에는 적은 법이 들어 있어, 표를 맞출 때 표지도 함께 고쳐야 함(`markOf`).
  글과 배율이 모두 틀린 배치 치수는 `facts.ts`의 `bothWrong`이 찾고 `fixChecks`가 배율을 먼저 맞춤.
  되풀이는 `tests/runqty804.test.ts` · `tests/app/runqty804.test.ts` · `tests/pointset803.test.ts` · `tests/app/pointset803.test.ts` · `tests/checkfix799.test.ts`가 막음.
  남은 것(다음 후보): 계통을 색이나 선종류로도 나누기, 지시선으로 끌어낸 굵기(805차 덧말: 이 둘은 풀림), 여러 도면의 배관을 한 표로(806차에 풀림), 수량표를 다른 컴퓨터에서도 알아보기, 굽은 벽의 치수, 근거의 용도와 층을 방 면적표의 표에도, 주석 객체에 축척을 더하며 배치 만들기, 지리 좌표계의 변환, 실제 도면으로 견주기.
- [x] 점 번호와 좌표표(POINTSET)와, 배치 치수의 배율을 점검에서 맞추기 · 평면 치수의 글을 다시 놓기(803차 — 리드가 정함):
  셈은 `src/edit/points/`: 좌표의 틀 · 반올림 · 방위각은 `frame.ts`(`told` · `fixed` · `azimuth`), 차례와 번호는 `names.ts`, 변과 넓이는 `border.ts`(`borderOf`), 파일과 짝짓기는 `files.ts`(`readRows` · `matched` · `twistOf`), 글의 자리는 `place.ts`, 표지는 `mark.ts`. 객체의 점은 `src/app/pointgather.ts`(`gather` — 객체 스냅의 `defPoints`를 함께 씀).
  차례는 `src/app/pointset.ts`(`PointSet`), 판과 화면의 그림은 `pointset-ui.ts`. 번호는 `LEADER`에 이은 `MTEXT`이고 표지는 문자에 있음: 다중 지시선은 R2004까지의 파일에서 나뉘어 표지를 잃음. 점을 따라가는 셈은 `follow` · `shifted`: 귀의 수가 달라진 폴리선에서는 차례(`src`의 `#` 뒤)를 믿지 않음.
  좌표를 글로 적는 길은 `fixed` 하나뿐임(표 · 파일 · 화면 · 견줌). 표를 더하면 `texts`의 열쇠와 `words`의 낱말에 함께 넣을 것.
  배치 치수의 배율은 `src/edit/check/paperdims.ts`(`paperGaps`)를 읽기와 고치기가 함께 씀. 점 아래에 모형이 있는지는 `viewed.ts`의 `touches`. 점검의 고칠 것을 더하면 `FixJob` · `planned.ts`의 `recordGaps` · `batch/check.ts`에도 넣을 것.
  평면 치수의 글은 `plandim.ts`의 `refit`: 넣을 때와 길이가 다르거나 글이 걸리는 이은 치수만 `spreadTexts`에 새 것처럼 넣음.
  되풀이는 `tests/pointset803.test.ts` · `tests/app/pointset803.test.ts` · `tests/checkfix799.test.ts` · `tests/plandim802.test.ts`가 막음.
  남은 것(다음 후보): 경계의 첫 귀와 도는 방향 고르기, 방위(N 45° E) 꼴의 각, 잰 좌표를 점으로 도면에 넣기, 지리 좌표계의 변환, 글이 틀리고 배율도 맞지 않는 배치 치수를 한 번에 고치기(804차 덧말: 지리 좌표계의 변환만 남고 앞의 넷은 풀림), 굽은 벽의 치수, 근거의 용도와 층을 방 면적표의 표에도, 주석 객체에 축척을 더하며 배치 만들기, 실제 도면으로 견주기.
- [x] 평면에 치수 한꺼번에 넣기(PLANDIM)와, 배치의 자리를 축선으로 고르기 · 참조에 있는 틀을 표제란 고치기와 PDF에서 읽기(802차 — 리드가 정함):
  도면에서 모으기는 `src/app/planink.ts`(`inkOf`), 셈은 `src/edit/plandim/`: 축선은 `axes.ts`(`axesOf` · `axisPlans` · `axisRegion`), 벽 · 개구부 · 둘레 · 방은 `walls.ts`(`readPlan`), 줄과 방의 재는 점은 `rows.ts`(`PlanRows` · `roomRows`), 글의 자리는 `texts.ts`, 넣은 치수의 표지는 `mark.ts`.
  차례는 `src/app/plandim.ts`(`PlanDims`), 판과 화면의 그림은 `plandim-ui.ts`. 새 치수를 먼저 커밋하고 연관은 둘째 커밋에서 이음(같은 묶음): 한 번에 넣으면 주석 치수로 알아보지 못함. 있는 치수의 글은 지금 있는 자리로 보고 새 글만 피해 놓음(`laidText`).
  읽지 못하는 것을 더하면 `Doubt`의 까닭과 판의 `WHY`에 함께 넣을 것. 모형의 범위는 동그라미를 꺾은선으로 편 것이라 맨 끝의 이름표를 끝점으로 보면 빠짐: 가운데로 봄.
  PDF에 참조를 그리는 길은 `batchrun.ts`의 `bound`(묶은 사본)이고, 표제란은 `throughrefs.ts`의 `SeeThrough`를 함께 씀.
  되풀이는 `tests/plandim802.test.ts` · `tests/app/plandim802.test.ts` · `tests/app/layoutset801.test.ts` · `tests/through800.test.ts`가 막음.
  남은 것(다음 후보): 굽은 벽을 재기(반지름 · 각도), 층고와 단면의 치수, 이은 치수가 따라가 좁아진 구간의 글을 다시 놓기, 주석 객체에 축척을 더하며 배치 만들기, 배치의 치수를 `DIMLFAC`로 맞추기, 근거의 용도와 층을 방 면적표의 표에도, 실제 도면으로 견주기. (803차 덧말: 좁아진 구간의 글과 배치의 `DIMLFAC`는 풀림)
- [x] 배치 한꺼번에 만들기(LAYOUTSET)와, 두 말 도면을 자리마다 나누기 · 열린 도면에 적기(801차 — 리드가 정함):
  셈은 `src/edit/layoutset/`: 자리의 네모와 뷰포트의 뷰는 `regions.ts`(`shapeOf` · `showing` · `fitting`), 틀과 글의 꼴은 `frame.ts`(`readFrame` · `fillWords`), 볼 것과 만들기는 `make.ts`(`Scout` · `makeLayouts`), 배치를 베끼고 지우는 작업은 `copy.ts`(`LAYOUT` 명령과 함께 씀).
  뷰포트에 딸린 자료(도면층 재지정 · 필드)는 편집 확정 고리(`src/app/carry.ts`)가 옮기므로, 베끼는 것을 더하면 `cloneForLayout`에 넣을 것. 글을 쓰는 길은 `editDrawing`이고 달라진 글자만 고침(`changeOf`).
  차례는 `src/app/layoutset.ts`(`LayoutPlan`), 창은 `layoutset-ui.ts`, 고르기는 `layoutset-pick.ts`, 기억한 틀은 `layoutframes.ts`. 창의 줄은 한 번만 짓고 값만 다시 적음: 다시 지으면 Tab으로 옮겨 갈 칸이 사라짐.
  두 말 도면은 `wordset.ts`의 `split` · `ways` · `partText`(나눈 자리)와 `put`(열린 도면). 자리마다의 글은 `WordJob.spots`로 넘김. 열린 도면을 넣는 길은 `src/app/livefile.ts`로 점검 창과 함께 씀.
  되풀이는 `tests/layoutset801.test.ts` · `tests/app/layoutset801.test.ts` · `tests/wordset800.test.ts` · `tests/app/wordset800.test.ts`가 막음.
  남은 것(다음 후보): 축선으로 자리 고르기, 주석 객체에 축척을 더하며 만들기, 치수의 글이 이웃과 겹치는지 말하기, 표제란 고치기와 여러 도면 바꾸기의 PDF에서 참조에 있는 틀, 배치의 치수를 `DIMLFAC`로 맞추기, 근거의 용도와 층을 방 면적표의 표에도, 실제 도면으로 견주기. (802차 덧말: 축선으로 자리 고르기와 참조에 있는 틀은 풀림)
- [x] 두 말 도면(WORDSET)과, 틀이 외부 참조에 있는 표제란(800차 — 리드가 정함):
  서식을 표시로 바꾸고 되돌리는 것은 `src/edit/batch/marks.ts`(`markUp` · `buildWords` · `brokenMarks`), 뽑기와 넣기와 자리 재기는 `wordput.ts`(`readWords` · `putWords`), 글꼴에 없는 글자는 `letters.ts`, 할 일과 결과의 꼴은 `words.ts`. 글을 쓰는 길은 찾아 바꾸기의 `editDrawing`이고, 서식까지 든 글은 `CellEdit.raw`로 넣음.
  낸 파일의 확인은 `check.ts`의 `checkEdited`가 `plannedWords`의 도면(처음 도면에 한 것만 적어 넣음)과 견줌. 넣는 것을 더하면 `WordDid`와 `plannedWords`에도 더할 것. 자리를 재는 네모는 `titleplane.ts`의 `Word.of` · `m`으로 블록 안의 글까지 잼.
  차례와 표 들이기는 `src/app/wordset.ts`, 창은 `wordset-ui.ts`, 용어집은 `wordbooks.ts`, 엑셀은 `src/edit/util/xlsx.ts`(의존성 없음).
  외부 참조의 틀은 `src/edit/batch/through.ts`: 워커가 `veiled`(풀어 보아야 하는 참조)를 답하면 앱의 `src/app/throughrefs.ts`가 넣은 파일에서 찾아 `titles`를 다시 묻고, 비교는 `DrawingDiff.behind`로 같은 일을 함. 도면끼리 부르는 것을 찾는 셈(`findFile` · `chainOf`)은 보낼 묶음과 함께 씀.
  되풀이는 `tests/wordset800.test.ts` · `tests/app/wordset800.test.ts` · `tests/through800.test.ts`가 막음.
  남은 것(다음 후보): 같은 원문을 자리마다 다르게 옮기기, 열린 도면에 바로 넣기, 치수의 글이 이웃과 겹치는지 말하기, 표제란 고치기와 여러 도면 바꾸기의 PDF에서 참조에 있는 틀, 배치의 치수를 `DIMLFAC`로 맞추기, 근거의 용도와 층을 방 면적표의 표에도, 실제 도면으로 견주기. (801차 덧말: 자리마다 다르게 옮기기와 열린 도면에 넣기는 풀림)
- [x] 점검에서 찾은 것을 한꺼번에 고치기(CHECKSET, 799차 — 리드가 정함):
  할 일 · 결과 · 고치지 않는 까닭의 꼴은 `src/edit/check/looks.ts`(`FixJob` · `FixLine` · `Hold`). 고칠 수 있는지는 읽을 때 `remedy.ts`(치수 `dimRemedy` · 빈 것 `unusedOf` · 주석 축척 `annoGaps`)와 `doubles.ts`(겹친 것 `twinGroups` · `dropPlan`)가 정하고, 고치기는 `fix.ts`의 `fixChecks`가 같은 셈으로 다시 보고 함. 글에서 값의 자리는 `dimtext.ts`의 `valueSpan`.
  고친 파일의 확인은 `batch/check.ts`의 `checkEdited`가 `planned.ts`의 도면(처음 도면에 한 것만 적어 넣음)과 견줌. 고치는 것을 더하면 `planned`와 `recordGaps`에도 더할 것: `fix.ts`의 셈을 부르면 둘이 같이 틀림.
  화면 쪽은 `src/app/checkfix.ts`(`remedyOf` · `jobOf` · 표), 차례는 `checkset.ts`의 `fix` · `keep`, 창은 `checkset-ui.ts`, PDF는 `checkfixpdf.ts`. 열린 도면은 `BatchFile.live`로 넣음. 찾은 것의 표시(`Finding.mark`)는 고른 것과 그대로 두기의 열쇠라, 표시에 드는 값을 바꾸면 이 브라우저에 남은 것이 모두 풀림.
  낼 수 없는 까닭의 글은 `refusal.ts`(표제란 고치기 · 보낼 묶음과 함께 씀). 수량 규칙은 `qtyset.ts`의 `setup` · `use`, 나눈 파일의 그룹은 `sheetcut.ts`의 `regroup` · `groupGap`.
  되풀이는 `tests/checkfix799.test.ts` · `tests/app/checkfix799.test.ts` · `tests/qtyset794.test.ts` · `tests/modelsheets797.test.ts` · `tests/annoscale/roundtrip.test.ts`가 막음.
  남은 것(다음 후보): 여러 도면을 다루는 창에서 외부 참조에 있는 틀, 근거의 용도와 층을 방 면적표의 표에도, 베껴 넣은 배경, 배치의 치수를 `DIMLFAC`로 맞추기, 주석 객체에 축척을 더하며 맞추기, 실제 도면으로 견주기. (800차 덧말: 외부 참조에 있는 틀은 풀림)
- [x] 면적 산출 근거(AREABASIS)와, 모형에 든 도면의 테두리 집기 · 도면마다 용지(798차 — 리드가 정함):
  나누기는 `src/edit/basis/split.ts`의 `splitRegion`(고리 → 현과 활꼴 → `solve`가 앞을 몇 갈래 보며 가름), 적는 수와 표는 `sums.ts`의 `basisOf` · `basisSheet` · `basisCsv`(정수로만 셈함), 번호와 치수의 자리는 `figure.ts`의 `figureOf`. 도면 · 창 · PDF가 이 셋을 함께 씀.
  목록과 도면에 넣기는 `src/app/basis.ts`의 `AreaBasis`, 창은 `basis-ui.ts`, PDF는 `basispdf.ts`(종이의 그림은 `papertable.ts`의 `picture`). 넣은 것의 표지는 `basis/mark.ts`: 방을 재는 셈(`quickmeasure.ts`의 `skip`)과 이름 읽기가 이것을 뺌. 방의 모양이 같은지는 `basis.ts`의 `shapeOf`.
  파일마다 이 브라우저에 간직하는 작은 기록은 `src/app/filekeep.ts`. 집은 테두리와 고른 용지는 `sheetpick.ts`, 같은 틀 찾기는 `modelsheets.ts`의 `likeFrames`, 용지와 축척에 놓기는 `sheetpaper.ts`의 `fitted`, 나눈 파일의 페이지 설정은 `sheetcut.ts`의 `plotOf`.
  벽을 따라가는 고리를 새로 쓸 때는 원을 볼 것: 접선으로 이어져 제자리로 돌아옴(`openings.ts`의 `whole`이 그래서 끝나지 않았음). 되풀이는 `tests/basis798.test.ts` · `tests/app/areabasis798.test.ts` · `tests/sheetpick798.test.ts` · `tests/app/modelsheets797.test.ts`가 막음.
  남은 것(다음 후보): 나눈 파일에 그룹을 옮기기, 여러 도면을 다루는 창에서 외부 참조에 있는 틀, 수량 규칙 저장, 근거의 용도와 층을 방 면적표의 표에도, 실제 근거도와 견주기. (799차 덧말: 그룹과 수량 규칙은 풀림)
- [x] 한 모형에 든 도면들을 테두리마다 한 장으로(MODELSHEETS, 797차 — 리드가 정함):
  테두리와 용지를 찾는 것은 `src/edit/batch/modelsheets.ts`의 `findSheets`(네모를 찾는 셈은 `titleplane.ts`의 `Plane.frames` · `divided` · `snapped`), 도면마다 드는 것을 가리고 나누고 배치를 만드는 것은 `sheetcut.ts`의 `piecesOf` · `cutSheet` · `addSheetLayouts`, 다시 읽어 견주기는 `checkCut`(객체는 `packcheck.ts`, 그림은 `inkIn`) · `checkLayouts`. 차례는 `sheetwork.ts`의 `SheetWork`가 묶고 워커가 도면마다 하나를 쥠: 도면을 고치면 버리고 `stale`로 답함.
  창은 `src/app/modelsheets-ui.ts`, 쪽은 `plotpages.ts`의 `sheetPages`와 `export.ts`의 `framePage`, 용지에 맞추는 셈은 `sheetpaper.ts`의 `onPaper`. 여러 도면의 PDF는 출력 범위 `sheets`(`convert/pdf-make.ts`).
  테두리로 볼 까닭을 더할 때는 `Picker.score`에. 용지에 맞는지의 어긋남(`EXACT`)을 넓히지 말 것: 묶음 상자가 어쩌다 어느 용지의 어느 축척과 맞음(이번에 그랬음).
  표제란의 줄에는 몇째 테두리인지(`TitleRow.sheet`)가 있고 `titles.ts`의 `guessTitles`와 `checkset.ts`의 `guessed`가 봄. 태그의 말은 `titletags.ts`.
  여러 도면 비교에서 테두리마다 견주기는 `compare/diff.ts`의 `compareSheets` · `pairSheets`, 배치를 연 비교는 `compare-session.ts`의 `space`와 `view.ts`의 `paperLook`, 뷰포트의 바뀜은 `compare/viewdiff.ts`. 되풀이는 `tests/modelsheets797.test.ts` · `tests/app/modelsheets797.test.ts` · `tests/app/comparelist785.test.ts` · `tests/app/compareset791.test.ts`가 막음.
  남은 것(다음 후보): 네모로 직접 집어 테두리를 더하기, 도면마다 용지를 따로 고르기, 나눈 파일에 그룹을 옮기기, 여러 도면을 다루는 창에서 외부 참조에 있는 틀, 세는 규칙을 저장해 다시 쓰기, 베껴 넣은 배경, 실제 도면으로 견주기. (798차 덧말: 네모로 집기와 도면마다 용지는 풀림)
- [x] 글로 적은 표제란 읽기(796차 — 리드가 정함):
  칸의 이름을 알아보는 말은 `src/edit/batch/titlewords.ts`, 글과 선을 모으고 칸 · 옆 칸 · 테두리를 찾는 것은 `titleplane.ts`, 값을 고르고 도면마다 나누는 것은 `drawntitle.ts`의 `Reader` · `split` · `rowOf`. `titles.ts`의 `readTitles`가 속성으로 읽은 줄 뒤에 붙이므로, 표제란을 읽는 창은 모두 함께 씀.
  줄의 블록 이름은 `job.ts`의 `DRAWN`이고 칸에는 뜻(`role`)이 있음. 도면마다 이름의 말이 달라도 같은 칸으로 보는 것은 `checkset.ts`의 `cellFor`. 글이 여럿인 칸의 자리는 `job.ts`의 `expandCell`이 풂.
  사람이 찍은 자리표는 `src/app/titlemaps.ts`(이 브라우저와 파일), 찍는 창은 `titlepick-ui.ts`, 도면에 맞는지 보고 읽는 것은 `drawntitle.ts`의 `mapped`. 엔진이 요청마다 함께 보냄(`engine.ts`의 `mapsNow`).
  새 말을 더할 때는 `titlewords.ts`의 `LABELS`에. 뜻이 넓은 말(번호 · 명칭)은 `list`에 두어 값으로 넣지 않게만 할 것. 되풀이는 `tests/drawntitle796.test.ts` · `tests/drawnset796.test.ts` · `tests/app/titlepick796.test.ts`가 막음.
  남은 것(다음 후보): 모형 하나에 든 도면들을 테두리마다 한 쪽씩 인쇄하기, 비교에서 도면 번호로 짝짓기, 이름과 틀이 외부 참조에 있는 표제란, 실제 도면으로 견주기, 배치에서 바뀐 것을 구름으로, 세는 규칙을 저장해 다시 쓰기, 틀이 선으로 된 범례, 베껴 넣은 배경. (797차 덧말: 테두리마다 인쇄 · 도면 번호로 짝짓기 · 배치의 구름은 풀림. 축척이 섞인 모형에서 표제란 하나를 놓치던 것도 고침 — 칸을 기억하는 열쇠에 글자 높이를 넣음)
- [x] 도면을 바깥에 보낼 묶음 만들기(SENDSET, 795차 — 리드가 정함):
  도면 하나에서 드는 것을 읽고(`readNeeds`) 결합 · 지우기 · 경로 바꾸기를 하는 것은 `src/edit/batch/pack.ts`(워커의 `needs` · `pack`), 다시 읽어 견주기는 `packcheck.ts`. 결합하는 셈(`refedit/bind.ts`)을 쓰지 않고, 참조가 놓인 법은 처음 도면과, 묶어 만든 블록의 속은 참조 파일의 모형과 견줌.
  어느 파일이 어느 참조인지 · 새 이름 · 겹침 · 새 경로 · 목록은 `src/app/sendset.ts`의 `plan` · `job` · `sheet`: 고르기를 바꾸면 다시 읽지 않고 이것만 다시 함. 창은 `sendset-ui.ts`, PDF에 그릴 그림을 빌려주는 것은 `sendpdf.ts`.
  소거할 표 항목을 고르는 셈은 `src/edit/purge.ts`의 `purgeableTables`로 옮겨 PURGE와 함께 씀. 객체가 표 항목을 새 길로 가리키게 되면 여기의 `visit`에 더할 것.
  저장이 새 종류의 손실을 알리게 되면 `packcheck.ts`의 `fallen`에 더할 것: 없으면 그 도면을 「달라짐」으로 보고 내지 않음. 되풀이는 `tests/sendset795.test.ts` · `tests/app/sendset795.test.ts`가 막음.
  남은 것(다음 후보): 글로 적은 표제란 읽기, 보낼 설정을 저장해 다시 쓰기, 세는 규칙을 저장해 다시 쓰기, 틀이 선으로 된 범례, 배치에서 바뀐 것을 구름으로 · 해치와 특성까지 비교할지 고르기(791차에서 넘어옴). (796차 덧말: 글로 적은 표제란 · 보낼 설정 · 해치와 특성은 풀림. 여러 도면 비교의 `CompareSet.run`이 `DiffWhat`을 받음)
- [x] 여러 도면에서 수량을 한 표로 세기(QTYSET)와 도면 목록표(SHEETLIST)(794차 — 리드가 정함):
  도면 하나에서 읽기는 `src/edit/takeoff.ts`(워커의 `takeoff`): 블록 · 길이 · 넓이 · 문자를 놓인 자리의 갈래(`Slot`)마다 나눠 적음. 길이와 넓이의 셈은 도면층 물량표의 `quantity.ts`를 함께 씀.
  묶기는 `src/app/qtyset.ts`의 `gather`: 규칙을 바꾸면 다시 읽지 않고 이것만 다시 함. 참조를 어느 도면에서 셀지는 `layOut`, 넣지 않을 까닭은 `why`. 칸을 눌러 찾는 길(`sought` · `findTakeoff`)도 같은 `why`를 부르므로 센 것과 고르는 것이 어긋나지 않음.
  목록표는 `src/app/sheetlist.ts`(표제란 짐작은 793차의 `guessed`), 창은 `qtyset-ui.ts`.
  갈래를 더하면 `Slot` · `RULES` · `why`에 함께 더할 것. 되풀이는 `tests/qtyset794.test.ts` · `tests/app/qtyset794.test.ts`가 막음.
  남은 것(다음 후보): 참조로 걸지 않고 배경을 베껴 넣은 도면에서 같은 것을 두 번 세는지 알리기, 틀이 선으로 된 범례, 동적 블록의 크기와 상태마다 나누기, 세는 규칙을 저장해 다시 쓰기, 글로 적은 표제란 읽기, 배치에서 바뀐 것을 구름으로 · 해치와 특성까지 비교할지 고르기 · 글과 자리가 함께 바뀐 문자를 한 줄로(791차에서 넘어옴).
- [x] 여러 도면을 내보내기 전에 한꺼번에 점검하기(CHECKSET, 793차 — 리드가 정함):
  도면 하나에서 읽기는 `src/edit/check/facts.ts`(워커의 `check`), 손으로 적은 치수의 글은 `dimtext.ts`의 `judge`(글과 수만 봄), 뷰포트가 비었는지는 `viewed.ts`, 그림은 `sheet.ts`(구름과 번호를 놓는 셈은 791차의 `compare/diffsheet.ts`에서 나눈 `markSheet`).
  다른 도면과 견주어야 아는 것(번호 · 빈 칸 · 다른 값 · 축척 · 참조 · 글꼴 · 표준)은 `src/app/checkset.ts`의 `gather`: 갈래나 칸을 바꾸면 다시 읽지 않고 이것만 다시 함. 창은 `checkset-ui.ts`, PDF는 `checksetpdf.ts`(비교 PDF와 함께 쓰는 것은 `setpdf.ts`). 용지와 뷰포트의 셈은 `paperinfo.ts`로 나눠 화면과 워커가 함께 씀.
  `judge`를 고치면 견줄 값의 첫째(실제 값)와 나머지(맞는 것으로 봐 줄 값)를 섞지 말 것: 범위와 이상 · 이하를 나머지 값으로 보면 틀린 글을 맞다고 함(이번에 그랬음).
  되풀이는 `tests/checkset793.test.ts` · `tests/app/checkset793.test.ts`가 막음.
  남은 것(다음 후보): 글로 적은 표제란 읽기, 배치에서 바뀐 것을 구름으로 · 해치와 특성까지 비교할지 고르기 · 글과 자리가 함께 바뀐 문자를 한 줄로(791차에서 넘어옴). (796차 덧말: 글로 적은 표제란은 풀림) (794차 덧말: 끈 갈래와 표준 도면층을 이 브라우저에 두고 파일로 주고받음 — `CheckSet.setup` · `use`)
- [x] 저장하면 뷰포트의 기본 조명 · 배치의 UCS 직교 유형 · 도면층의 재질이 바뀌던 것(793차 — 리드가 찾음): 읽은 값을 `core/model.ts`의 `lighting` · `ucsOrtho` · `material`에 두고 그대로 적음. 되풀이는 `tests/dwg/keep793.test.ts`가 막음.
  남은 것: 재질 객체는 DXF와 DWG 사이를 옮기지 않음. (794차 덧말: 뷰포트의 주 격자 간격(61) · UCS 직교 유형(79) · 고도(146)도 읽은 대로 적음. 모형 탭의 VPORT 표는 61만 — UCS의 축(110 ~ 112)을 표준 좌표계로 쓰므로 79 · 146만 옮기면 서로 어긋남)
- [x] 여러 도면의 표제란을 한 표에서 고치기(TITLESET, 792차 — 리드가 정함):
  읽기는 `src/edit/batch/titles.ts`(표제란 짐작은 `guessTitles`), 넣기는 790차의 `apply.ts`에 칸마다의 값(`cells`)과 고른 자리(`only`)를 더한 것, 다시 읽어 확인하기는 `check.ts`(791차의 `compareSpaces`). 글 자리는 `job.ts`의 `placeKey`(핸들과 몇째 속성인지)로 가리킴. 모두 워커의 `titles` · `batch`(`sure`)에서 돎.
  표 · CSV · 차례는 `src/app/titleset.ts`, 창은 `titleset-ui.ts`. 글이 바뀌면 다시 짓는 객체를 더하면 `check.ts`의 `rebuilt`에도 더할 것: 빠지면 멀쩡한 도면을 내지 않음(이번에 치수와 표가 그랬음).
  필드가 정하는 글인지는 `textslots.ts`의 `fielded` 한 곳(이 앱의 기록과 AutoCAD의 `ACAD_FIELD`).
  되풀이는 `tests/titleset792.test.ts` · `tests/app/titleset792.test.ts`가 막음.
  남은 것(다음 후보): 실제 도면에서 내지 않는 것이 얼마나 되는지 세기, 확인이 도면 변수와 페이지 설정까지 보기, 고친 규칙과 표를 저장해 다시 쓰기.
- [x] 도면 여러 장을 앞 판과 한꺼번에 비교하기(COMPARESET, 791차 — 리드가 정함):
  짝 짓기는 `src/edit/compare/pairs.ts`(판 표시를 떼는 `stem`은 `src/edit/util/filestem.ts`로 옮겨 방 면적표와 함께 씀), 도면 한 짝의 셈은 `src/edit/compare/diff.ts`(모형은 `match.ts`와 `changes.ts` 그대로, 배치는 종이를 모형 자리에 놓고 같은 셈, 뷰포트는 따로), 종이에 놓을 그림은 `diffsheet.ts`, 글로 된 표를 쪽에 나눠 놓기는 `src/edit/util/papertable.ts`. 모두 워커의 `diff` · `paper`에서 돎.
  차례와 표는 `src/app/compareset.ts`, 창은 `compareset-ui.ts`, PDF는 `comparesetpdf.ts`(쪽을 하나씩 적는 `PdfWriter`는 `export.ts`). 줄로 묶기는 `src/edit/compare/rows.ts`, 글로 적기는 `src/app/changewords.ts`: 바뀐 것 목록과 함께 쓰므로 하나를 고치면 목록 · 도면에 넣는 표 · CSV · PDF가 함께 바뀜.
  통째로 옮겨진 도면은 `diff.ts`의 `mainBunch`(가장 큰 묶음) → `fitted`(모든 짝에서 옮김을 꼭 맞춤) → `settled`(앞 도면을 옮겨 놓고 나머지를 다시 견줌). 고치면 옮긴 만큼이 똑같은 것의 사이 거리인 도면과, 하나가 제자리에 남은 도면, 측량 좌표를 꼭 함께 볼 것.
  자를 지을 때 새 도면의 배치에는 뷰포트가 없음: 넣지 않으면 뷰포트의 고침이 한 번도 일어나지 않음(이번에 그랬음).
  되풀이는 `tests/compare/diff791.test.ts` · `tests/app/compareset791.test.ts` · `tests/app/comparelist785.test.ts` · `tests/batch790.test.ts`가 막음.
  남은 것(다음 후보): 해치와 특성까지 견주기를 창에서 고르기, 바뀐 곳을 크게 보인 쪽, 배치에서 바뀐 것을 열어 견주기, 확실하지 않은 방에서 문과 창을 손으로 짚어 넣기, 여러 도면 바꾸기의 규칙 저장, 반전한 자르기로 자른 참조 안의 구성선, 블록 안 교차점 · 근처점의 Z.
- [x] 여러 도면 바꾸기(DWGCONVERT)와, 좁은 틈에서도 틀리던 방(790차 — 리드가 정함):
  도면 하나를 바꾸는 셈은 `src/edit/batch/apply.ts`(화면과 앱을 모름. 워커가 읽은 문서에 바로 함), 할 일과 결과의 꼴은 `src/edit/batch/job.ts`, 워커의 길은 `batch`(보기 · 바꾸기)와 `open`의 `edits`(PDF), 차례와 결과 묶기는 `src/app/batchrun.ts`, 창은 `src/app/batch-ui.ts`. 도면 하나의 결과는 보기와 바꾸기가 같은 함수에서 나옴.
  문자가 든 자리를 새로 알게 되면(다중 지시선이 품은 블록의 속성 따위) `src/edit/annot/textslots.ts`에만 더할 것: FIND와 여러 도면 바꾸기가 함께 씀.
  바꾸는 규칙을 고치면 문자를 표에서 알고 짓는 도면을 여러 버전으로 써서, 낸 파일의 문자 · 글자마다의 서식 · 치수와 표의 그림 · 바꾸지 않은 객체를 함께 볼 것. 답은 앱의 찾기와 따로 셈할 것.
  방의 막는 셈은 `openings.ts`의 `doorsIn`(지나칠 문짝과 호), `placed`(벽에 붙여 놓은 가구), 얇은 네모(`flat`)와 `jambs.ts`의 `ajar`(호 없이 옆벽과 나란히 열린 문짝). 고치면 끝이 1 ~ 2 mm 어긋난 도면을 꼭 함께 볼 것: 이번에 세 규칙 모두 거기서 맞던 방을 잃어 조건을 좁혔음.
  되풀이는 `tests/batch790.test.ts` · `tests/app/batchui790.test.ts` · `tests/annotedit/app.test.ts` · `tests/openings778.test.ts` · `tests/jambs780.test.ts`가 막음.
  남은 것(다음 후보): 확실하지 않은 방에서 문과 창을 손으로 짚어 넣기, 반전한 자르기로 자른 참조 안의 구성선, 블록 안 교차점 · 근처점의 Z, 자르기한 참조의 잘려 나간 데서 바뀐 것을 목록이 말해 주기, 여러 도면 바꾸기에 다중 지시선 블록의 속성 · 외부 참조 묶기 · 소거 · 규칙 저장.
- [x] 막을 틈을 넓게 넣어도 방을 가로질러 막지 않게, 숨은 번호의 수를 말하고 화면의 번호를 눌러 목록의 줄로(789차 — 리드가 정함. 788차의 남은 것):
  막는 셈은 `src/edit/hatch/openings.ts`. 한도가 둘임: `limit`은 사용자가 넣은 틈, `near`(1.3 m)는 어림해 막는 길이. 벽 두께 · 문틀 · 문짝을 가르는 자는 모두 `near`에서 나옴. `near`보다 긴 자리는 `farther`가 벽 끝의 갈래(`Sort`: 벽 · 토막 · 벽에서 나온 네모 · 문짝)를 보고 막음.
  규칙을 바꾸면 넓이를 볼 것: 방의 네모를 표에서 알고, 방 안의 점이 모두 들고 벽 밖의 점이 하나도 들지 않는지. 틈 1 · 1.3 · 2.5 · 4 m, 넓은 트인 데, 가구, 마주 본 기둥, 만나는 벽의 면을 끊지 않은 도면, 마구리 없는 도면, 벽을 나눠 그은 도면, 끝이 1 ~ 2 mm 어긋난 도면을 함께. 좁은 틈에서 맞던 방이 넓은 틈에서 틀리면 안 됨.
  화면의 번호를 누르는 것은 `view.overlay.hit`에 걸림(명령이 없을 때만 앱이 물음). 덧그림이 비킬 것은 `QuickPaint.covers`(떠 있는 판)와 `avoid`(판과 십자선)가 따로임: 누를 수 있는 것은 십자선을 비키면 안 됨(커서를 대면 달아남).
  되풀이는 `tests/openings778.test.ts` · `tests/app/comparelist786.test.ts`가 막음.
  남은 것(다음 후보): 호 없이 옆벽과 나란히 열린 문짝을 벽 끝으로 보아 넓이가 좁은 것(780차의 `jambs.ts`. 이번 견줌에서 남은 틀림의 큰 몫. 790차에 풀림), 좁은 틈(1.3 m까지)에서 가구의 귀와 옆의 문짝 · 벽을 잇는 것(790차에 풀림), 확실하지 않은 방에서 문과 창을 손으로 짚어 넣기, 자르기한 참조의 잘려 나간 데서 바뀐 것을 목록이 말해 주기, 반전한 자르기로 자른 참조 안의 구성선, 블록 안 교차점 · 근처점의 Z.
- [x] 비교의 번호가 바뀐 것을 가리지 않게, 방을 가로지른 막은 선은 확실하지 않다고(788차 — 리드가 정함. 786 · 787차의 남은 것):
  번호의 자리는 둘임. 화면에 띄우는 것은 `src/edit/compare/callouts.ts`(픽셀. 보기가 바뀔 때마다 다시 놓고 묶음), 도면에 넣는 것은 `src/edit/compare/tags.ts`(도면 단위. 한 번 놓음). 비킬 것은 둘 다 `figures.ts`의 꺾은선과 상자로 봄. 그리는 것은 `src/app/comparenumbers.ts`이고 `view.overlay.changes`에 걸림(도면을 바꾸면 덧그림이 새것이 되므로 판이 다시 걺).
  놓는 규칙을 바꾸면 무작위 참조에서 번호의 상자가 바뀐 선과 겹치지 않는지, 지시선의 끝이 제 선에 닿는지, 보이는 것이 모두 번호나 「비켜섬」에 드는지 여러 확대에서 볼 것.
  막은 선은 `doorways.ts`의 `onWallLine`이 다시 봄. 규칙을 바꾸면 틈 1.3 · 2.5 · 4 m와 넓은 트인 데까지 넣어, 전에 맞던 방이 그대로인지와 말없이 다른 방이 0인지를 함께 볼 것.
  되풀이는 `tests/compare/callouts788.test.ts` · `tests/app/comparelist786.test.ts` · `tests/app/roomfinish787.test.ts`가 막음.
  남은 것(다음 후보): 방을 가로질러 막지 않게 막는 자리부터 고치기(778차의 규칙. 789차에 풀림), 확실하지 않은 방에서 문과 창을 손으로 짚어 넣기, 화면의 번호를 눌러 목록의 줄로 가기(789차에 풀림), 자르기한 참조의 잘려 나간 데서 바뀐 것을 목록이 말해 주기, 반전한 자르기로 자른 참조 안의 구성선, 블록 안 교차점 · 근처점의 Z.
- [x] 방 면적표에 방마다의 걸레받이 길이와 벽면적(787차 — 리드가 정함):
  문과 창을 찾는 셈은 `src/edit/hatch/doorways.ts`(화면과 앱을 모름. 닫힌 자리의 고리와 그 곁에 보이는 조각을 받아 문 · 트인 데 · 창 · 모르는 자리를 답함), 물량의 셈과 높이는 `src/app/roomfinish.ts`, 화면은 `src/app/roomfin-ui.ts`. 켠 목록에서만 셈함.
  규칙을 바꾸면 방 · 문 · 창을 표에서 알고 짓는 평면도로 「확실하다고 하고 다른 방」이 생기지 않는지 볼 것. 폭만이 아니라 자리로 견줄 것(폭만 보면 다른 자리를 모른다고 한 것이 맞은 것으로 셈됨). 기둥과 가구를 놓은 평면도 함께 볼 것: 문과 창만 있는 평면에서는 가구 곁의 벽을 들어간 자리로 보는 것이 드러나지 않음.
  답하는 것은 셋임: 폭을 아는 것, 가르지 못한 자리(`unsure`. 사용자가 정할 수 있음), 둘레가 벽이 아닌 데를 지난 방(`odd`. 폭과 걸레받이를 믿을 수 없어 방에 붙임). 새 꼴을 만나면 이 가운데 어디인지부터 정할 것.
  남은 것(다음 후보): 확실하지 않은 방에서 문과 창을 손으로 짚어 넣기, 명령이 끝난 뒤에도 도면의 붉은 점선을 누를 수 있게, 호 없이 옆벽과 나란히 열린 문짝을 벽 끝으로 보아 그 사이가 방에서 빠지는 것(780차부터. 지금은 그 방에 확실하지 않다고 적음), 벽에 붙은 가구가 창이나 문을 일부 가린 방, 외부 참조 비교의 번호가 참조 안의 것을 가리는 것(788차에 풀림), 반전한 자르기로 자른 참조 안의 구성선, 블록 안 교차점 · 근처점의 Z, 자르기한 참조의 잘려 나간 데서 바뀐 것을 목록이 말해 주기.
- [x] 바뀐 것 목록을 외부 참조 비교까지 넓히고 도면에 표와 번호로 남기기(786차 — 리드가 정함. 785차의 남은 것):
  목록은 두 비교가 함께 쓰는 꼴 `ListedCompare`(`src/app/compare-session.ts`)만 봄. 새 비교를 더하면 이것을 채우고 `compare.ts`의 `otherLists`에 넣을 것. 값은 견준 도면의 좌표와 단위, 자리는 화면 도면의 좌표(`ownBox`와 `placesOf`)임.
  넣은 표 · 번호 · 구름의 표지는 `src/edit/compare/marks.ts`의 확장 자료이고, `isCompared`가 맨 위 객체에서만 뺌. 범위(`plainBounds`)에서도 빼야 함: 표를 도면 옆에 놓으면 여백이 커져 구름이 다르게 묶이고 번호가 어긋남.
  줄의 번호(`CompareList.no`)는 거르기 전의 줄에 매김. 표에 적는 글은 놓인 차례에 기대지 않게 지을 것(묶음의 종류는 `TYPE_NAMES`의 차례): 글이 달라지면 넣은 표가 다르다고 함.
  번호의 자리는 `src/edit/compare/tags.ts`(화면과 앱을 모름). 곁에 놓지 못하면 줄을 이음. 남의 것 곁에 놓인 번호는 틀린 짝으로 읽힘.
  되풀이는 `tests/app/comparelist786.test.ts` · `tests/compare/tags786.test.ts`가 막음.
  남은 것(다음 후보): 세 쪽이 벽에 가까운 가구와 닫히지 않은 줄로 그린 가구, 반전한 자르기로 자른 참조 안의 구성선, 블록 안 교차점 · 근처점의 Z, 참조 안의 객체를 가리지 않게 번호 놓기(788차에 풀림), 자르기한 참조의 잘려 나간 바뀐 것, 배치에 부착한 참조의 비교.
- [x] 도면 비교의 바뀐 것 목록(785차 — 리드가 정함): 새 명령 `COMPARELIST`와 비교 막대의 「목록」.
  짝짓기는 `src/edit/compare/changes.ts`(화면과 앱을 모름), 두 객체 사이에 무엇이 바뀌었는지는 `relate.ts`, 핸들을 믿을 수 있는지는 `lineage.ts`. 글과 CSV는 `src/app/comparelist.ts`, 판은 `comparelist-panel.ts`.
  옮겨졌다는 말은 `transformEntity`로 옮겨 놓고 `COMPARE`의 서명으로 같을 때만 함. 새 종류를 더하면 `frameOf`(대표점 · 방향 · 점)와, 자리와 상관없는 칸이 있으면 `FIELDS`에 넣을 것. 쓰지 않는 점을 파일이 적지 않는 종류는 `tidy`에서 뺄 것(치수가 그랬음).
  짝을 정하는 차례를 바꾸면 틀린 짝이 생기기 쉬움: 핸들 → 뚜렷한 꼴 → 그 꼴이 말한 옮김 → 흔한 꼴끼리 말한 옮김 → 제자리. 번호가 밀린 것은 `weed`가 품.
  핸들이 없는 파일은 읽을 때 `CadDocument.handlesMade`를 켬.
  되풀이는 `tests/compare/changes785.test.ts`(견줌 도면은 `tests/compare/changeplan.ts`) · `tests/app/comparelist785.test.ts`가 막음.
  남은 것(다음 후보): 목록을 도면에 표로 넣기와 외부 참조 비교의 목록(786차에 풀림), 번호가 새로 매겨진 파일에서 멀리 옮긴 선, 세 쪽이 벽에 가까운 가구와 닫히지 않은 가구, 반전한 자르기로 자른 참조 안의 구성선, 블록 안 교차점·근처점의 Z, 자르기로 보이는 만큼만 세기, 일부만 겹친 해치 · 여러 줄, 목록을 다른 기기로 옮기기.
- [x] 도면층 물량표에서 일부만 겹친 선 찾기와 도면에 표로 넣기, 벽 곁의 가구를 벽의 면으로 보던 방 넓이, 새로 쓴 글자의 글꼴 조각 받기(784차 — 리드가 정함. 마지막 것은 보다가 찾음):
  겹친 것은 `src/edit/overlaps.ts`가 찾음(화면과 앱을 모름). `twins.ts`가 꼭 같은 것을 뺀 나머지의 토막(`Trace`의 곧은 마디와 `rings`)을 도면층마다 모아, 방향이 가까운 것끼리만 견줌. 새 종류를 더하려면 `traceOf`가 곧은 마디나 `ring`을 적게 할 것. 나무에서는 끝마다 더 긴 것 하나만 찾아 이으므로, 길이가 같을 때의 차례(`rankOf`)를 없애면 묶음이 끊김.
  이웃한 닫힌 도형이 맞댄 변은 봐줌: 안쪽이 어느 쪽인지는 `src/edit/inner.ts`가 묶음에 든 도형만 보고, 겹은 `overlaps.ts` `Cover`가 셈. 닫힌 새 종류를 더하려면 `mayEnclose`와 `laid`를 함께 고칠 것.
  표를 넣고 맞추는 길은 `src/app/sheettable.ts`(방 면적표와 함께 씀). 새 판이 표를 넣으려면 글의 줄들과 글자 높이만 주면 됨.
  가구는 `src/edit/hatch/jambs.ts` `furniture`(지나가는 줄)와 `corner`(끝)가 가림. 도형을 다 받지 못했으면 `Jamb.part`가 켜지고 `quickmeasure.ts` `shut`이 더 넓게 봄.
  새 글자의 조각은 `edits.ts` `newFonts`(덧그림)와 워커의 `newFonts`(다시 그린 장면)가 저마다 받음. 글자를 담는 새 종류를 더하면 `text/collect.ts`에 넣을 것.
  되풀이는 `tests/edit/overlaps784.test.ts` · `tests/edit/adjoin784.test.ts`(견줌 도면은 `tests/edit/partplan.ts` · `tileplan.ts`, 손셈은 `tally.ts`) · `tests/app/layerqty784.test.ts` · `tests/app/newfonts784.test.ts` · `tests/jambs780.test.ts`가 막음.
  남은 것(다음 후보): 자르기로 보이는 만큼만 세기, 일부만 겹친 해치 · 여러 줄, 세 쪽이 벽에 가까운 가구와 닫히지 않은 가구, 반전한 자르기로 자른 참조 안의 구성선, 블록 안 교차점·근처점의 Z, 800 mm보다 두꺼운 벽과 옆벽의 면이 뚫린 T자, 숨은 곡선에 바짝 붙은 글자 획의 근처점, 목록을 다른 기기로 옮기기.
- [x] 도면층마다의 물량(선 길이 · 해치 넓이 · 블록 개수), 한 층만 거울로 뒤집힌 판이라고 말하기(783차 — 리드가 정함):
  `LAYERQTY`. 셈은 `src/edit/quantity.ts`(화면과 앱을 모름), 범위 · 다시 세기 · 글 · CSV는 `src/app/layerqty.ts`, 판은 `src/app/layerqty-panel.ts`(모두 늦게 받는 조각). 블록은 정의마다 늘어난 정도(변환의 3 × 3 부분 C의 CᵀC)마다 한 번 셈하고, 도면층 0과 ByBlock은 비워 두었다가 놓을 때 채움. 새 특성으로 가르려면 `Part`의 열쇠와 `dress`를 함께 고칠 것.
  겹친 것은 `src/edit/twins.ts`가 찾음: 점들의 가운데와 퍼진 정도로 짝을 고르고 점 사이의 거리로 정함. 새 종류를 더하려면 `traceOf`에 그 점들을 적을 것. 외부 참조는 `XrefPicks.whole`이 놓인 자리와 도면층의 모습을 줌. 숨긴 객체와 이은 참조가 바뀐 것은 `DocState.hiddenVersion`과 `refs.ts` `xrefStamp`로 앎(둘 다 `app.edited`를 부름).
  판이 가리지 않은 자리에 보이는 셈은 방 면적표와 함께 쓰려고 `src/app/freerect.ts`로 옮김.
  거울에 비친 층은 `roomparts.ts` `mirroredOf`가 찾고 `Past.mirror`에 둠(간직하지 않음). 따라가지는 않음.
  되풀이는 `tests/edit/quantity783.test.ts`(견줌 도면과 답은 `tests/edit/qtyplan.ts`) · `tests/app/layerqty783.test.ts` · `tests/app/roomparts782.test.ts`가 막음.
  남은 것(다음 후보): 물량표를 도면에 표로 넣기(784차에 함), 자르기로 보이는 만큼만 세기, 일부만 겹친 선(784차에 함), 반전한 자르기로 자른 참조 안의 구성선, 블록 안 교차점·근처점의 Z, 800 mm보다 두꺼운 벽과 옆벽의 면이 뚫린 T자, 숨은 곡선에 바짝 붙은 글자 획의 근처점, 목록을 다른 기기로 옮기기.
- [x] 도면 틀은 그대로이고 평면만 돌거나 옮겨진 새 판 · 한 층만 움직인 새 판 · 이름 없이 비스듬히 돈 판을 간직한 방 목록이 따라가기, 비교에서 돌출 −Z의 무늬 해치(782차 — 리드가 정함):
  함께 움직인 방들을 묶는 셈은 `src/app/roomparts.ts`(화면과 앱을 모름). 이름 글의 자리와 벽의 양옆을 재어 앞 방과 크기 · 이름이 같은 자리를 모으고, 자리 둘과 방 둘로 각과 옮김을 꼭 맞춤. 부르는 곳은 `src/app/roomrecall.ts`의 둘: 한 움직임으로 방의 절반이 설명되지 않을 때(`settle` → `split`)와, 맞춘 자리에서 다시 잰 뒤에도 없는 방들이 모여 있을 때(`bring` → `strays`).
  묶음마다의 옮김은 `Past.parts`에 간직하고 `roomkeep.ts` `shiftOf`가 줄마다 돌려줌(첫 묶음은 `Past.to`). 새로 견주는 셈은 `past.to`를 바로 쓰지 말 것.
  기울인 판의 여유는 `Shift.e`(좌표의 눈금)이고 `roompast.ts` `sameSize`가 넓이 · 둘레에 맞춰 씀. 90°의 배수에는 싣지 않음.
  비교의 무늬 해치는 `src/edit/compare/hatchrows.ts`가 줄을 도면의 자리로 옮겨 견줌. 한쪽만 아래로 적은 것일 때만 돎.
  되풀이는 `tests/app/roomparts782.test.ts`·`tests/app/roomturn781.test.ts`·`tests/app/roompast779.test.ts`·`tests/compare/turned776.test.ts`가 막음(앞 목록 시험의 도구는 `tests/app/roomdesk.ts`).
  남은 것(다음 후보): 한 층만 거울로 뒤집힌 판에서 그렇다고 말하기(783차에 함), 반전한 자르기로 자른 참조 안의 구성선, 블록 안 교차점·근처점의 Z, 800 mm보다 두꺼운 벽과 옆벽의 면이 뚫린 T자, 숨은 곡선에 바짝 붙은 글자 획의 근처점, 목록을 다른 기기로 옮기기.
- [x] 통째로 돌아간 새 판을 간직한 방 목록이 따라가기, 긴 물음이 눕힌 휴대폰의 도면을 덮던 것, 번역된 뒤 길어진 기록 줄의 끝(781차 — 리드가 정함):
  몇 도 돌았는지 찾는 셈은 `src/app/roomturn.ts`(화면과 앱을 모름). 이름 글 쌍과 도면 범위로 어림하고, 크기가 같은 방 둘의 가운데로 꼭 맞춤. 부르는 곳은 `src/app/roomrecall.ts` `settle`이고 돌리지 않은 자리에서 방의 절반이 맞지 않을 때만 돎. 각은 `Shift.r`(도, 반시계가 +)이고 돌리지 않았으면 적지 않음.
  돌린 방의 네모는 앞 네모를 돌린 것과 다르므로 `roompast.ts` `facing`이 지금 방을 앞 도면의 축으로 돌려 놓고 견줌(`NowRoom.turned`).
  낮은 화면의 물음은 `src/styles.css`(입력 칸을 기록의 오른쪽으로, 화면 글꼴로), 기록의 끝 줄은 `src/app/commandline.ts` `follow`가 번역 다음에 한 번 더 굴림.
  되풀이는 `tests/app/roomturn781.test.ts`·`tests/app/roompast779.test.ts`·`tests/ui/cmdlow779.test.ts`가 막음.
  남은 것(다음 후보): 이름 글이 없고 비스듬히 돌았거나 도면 틀은 그대로인 채 평면만 돈 판(782차에 함), 비교에서 돌출 −Z의 무늬 해치(782차에 고침), 반전한 자르기로 자른 참조 안의 구성선, 블록 안 교차점·근처점의 Z, 800 mm보다 두꺼운 벽과 옆벽의 면이 뚫린 T자, 숨은 곡선에 바짝 붙은 글자 획의 근처점, 목록을 다른 기기로 옮기기.
- [x] 마구리 없이 끝난 두 줄 벽의 벽 속이 방 면적표의 방에 붙던 것(780차 — 리드가 정함):
  벽 끝을 찾는 셈은 `src/edit/hatch/jambs.ts`(화면과 앱을 모름. 꼭짓점과 곧은 길은 `openings.ts`와 함께 `threadsOf`를 씀). 벽이라는 표시가 있으면 `sure`, 아니면 모르는 끝. 막고 다시 찾는 길은 `src/app/quickmeasure.ts` `walled`이고 `scope.jambs`를 넘길 때만 돎(방 면적표만 — 해치와 빠른 측정은 그은 선만 봄).
  고르기는 `roomrule.ts`의 `ends`(확실한 곳만·모두·막지 않기, `old`는 779차까지 간직한 목록). 막지 않고 잰 값(`Region.bare`)을 함께 두어, 도면은 그대로인데 재는 법이 달라진 방을 `rule`(「재는 법이 달라짐」)로 가름.
  되풀이는 `tests/jambs780.test.ts`·`tests/app/roomjambs780.test.ts`가 막음.
  남은 것(다음 후보): 돌린 도면을 간직한 목록이 따라가기(781차에 함), 800 mm보다 두꺼운 벽과 옆벽의 면이 뚫린 T자, 비교에서 돌출 −Z의 무늬 해치(782차에 고침), 번역 화면의 좁은 폭에서 마지막 기록 줄의 끝이 숨는 것(781차에 고침), 반전한 자르기로 자른 참조 안의 구성선, 블록 안 교차점·근처점의 Z, 숨은 곡선에 바짝 붙은 글자 획의 근처점, 목록을 다른 기기로 옮기기.
- [x] 잰 방 목록을 간직하고 도면의 새 판에서 다시 재어 견주기, 눕힌 휴대폰의 명령행(779차 — 리드가 정함):
  도면 파일이 아니라 이 브라우저에 둠(`src/app/roomkeep.ts` — 새 판은 남이 만든 파일이라 앞 파일에 적은 것이 따라오지 않음). 판정과 견준 CSV의 셈은 `src/app/roompast.ts`(화면과 앱을 모름), 어느 목록을 어디에서 잴지는 `src/app/roomrecall.ts`. 이름과 내용이 모두 맞을 때만 바로 쓰고 하나만 맞으면 물음.
  낮은 화면의 명령행은 `src/styles.css`의 `max-height: 479.98px` 덩이와 `src/app/commandline.ts`(기록 펴기, 돌린 뒤 마지막 줄). 방 면적표 판을 비키는 규칙은 `src/app/roompanel.ts`.
  되풀이는 `tests/app/roomkeep779.test.ts`·`tests/app/roompast779.test.ts`·`tests/ui/cmdlow779.test.ts`가 막음.
  남은 것(다음 후보): 비교에서 돌출 −Z의 무늬 해치(782차에 고침), 반전한 자르기로 자른 참조 안의 구성선, 블록 안 교차점·근처점의 Z, 마구리 없는 두 줄 벽의 벽 속이 방에 붙는 것(780차에 고침), 숨은 곡선에 바짝 붙은 글자 획의 근처점, 돌린 도면을 따라가기(781차에 함), 목록을 다른 기기로 옮기기, 번역 화면의 좁은 폭에서 번역된 뒤 길어진 마지막 기록 줄의 끝이 숨는 것(`commandline.ts` `print`가 번역 전 길이로 굴림 — 781차에 고침).
- [x] 방 면적표의 벽 고르기와 열린 자리 막기, 테두리 안의 방 이름, 표 셀의 중괄호(778차 — 리드가 정함):
  고르기의 셈은 `src/app/roomrule.ts`(벽으로 볼 도면층·끊긴 선·안쪽 도형·막을 틈), 설정 칸은 `src/app/roomset.ts`. 벽 거르기는 스냅이 조각을 모으는 자리(`src/app/snap-app.ts` `WallTest`)에서 하고, 도면층은 이 도면의 이름으로 봄(외부 참조는 `refs.ts` `named`).
  열린 자리는 `src/edit/hatch/openings.ts`가 벽 끝을 찾아 곧게 늘여 막음(해치의 간격 공차와 다른 길). 닫힌 자리를 찾는 셈은 `boundary.ts` `regionAmong`과 `graph.ts` `arrange`를 함께 씀. 고르기를 건드리지 않으면 777차와 같은 길임.
  빠른 측정과 넓이가 다르면 `quickcmd.ts` `insideNotes`가 까닭을 덧붙임. 표 셀에 넣는 글은 `src/app/tablefit.ts` `cellText` 한 곳(방 면적표·개수 표·데이터 추출).
  되풀이는 `tests/openings778.test.ts`·`tests/app/roomrule778.test.ts`·`tests/app/tabletext778.test.ts`가 막음.
  남은 것(다음 후보): 목록과 고르기를 파일에 남기기(779차 — 이 브라우저에 남김), 마구리 없는 두 줄 벽의 벽 속이 방에 붙는 것(780차에 고침), 비교에서 돌출 −Z의 무늬 해치, 낮은 화면의 편집 화면에서 명령 창이 도면 아래쪽을 덮는 것(779차에 줄임), 반전한 자르기로 자른 참조 안의 구성선, 숨은 곡선에 바짝 붙은 글자 획의 근처점, 블록 안 교차점·근처점의 Z.
- [x] 방마다의 면적표, 빠른 측정의 자른 참조와 뷰포트, 비교의 돌출 −Z 블록 참조(777차 — 리드가 정함):
  `ROOMAREAS`. 이름·단위·합계의 셈은 `src/app/rooms.ts`(화면과 앱을 모름), 목록·다시 재기·표와 글자 넣기는 `src/app/roomcmd.ts`, 판과 그림은 `src/app/roompanel.ts`, 방 안의 글자는 `src/app/roomtext.ts`(모두 늦게 받는 조각). 닫힌 자리는 빠른 측정의 `region`을 그대로 씀.
  다시 재기는 편집·되돌리기(`app.edited`)와 덧그림(`stale`)이 부르고, 오래 걸리면 화면에 틈을 줌. 비교는 블록 참조를 위로 돌려 서명하고(`edit/compare/signature.ts`), 평평한 블록이면 Z 배율의 부호를 보지 않음(`match.ts` `flat`).
  되풀이는 `tests/app/rooms777.test.ts`·`tests/app/roomareas777.test.ts`·`tests/app/roompanel777.test.ts`·`tests/compare/turned777.test.ts`가 막음. 명령 사전(`site/commands/commands.json`)은 다음에 다시 뽑을 때 들어감.
  남은 것(다음 후보): 비교에서 돌출 −Z의 무늬 해치(무늬 정의 줄을 견주어야 함), 낮은 화면의 편집 화면에서 명령 창이 도면 아래쪽을 덮는 것, 반전한 자르기로 자른 참조 안의 구성선, 숨은 곡선에 바짝 붙은 글자 획의 근처점, 블록 안 교차점·근처점의 Z, 문의 열린 자리를 어림해 막기, 표 셀의 이름에 든 중괄호(데이터 추출·개수 표).
- [x] 커서만 올려도 재는 빠른 측정, 큰 블록과 뷰포트 너머에 남은 것(776차 — 리드가 정함):
  MEASUREGEOM 빠른 측정(Q)·모드(M)와 `MEASUREMODE`. 셈은 `src/app/quickmeasure.ts`(맨 위·블록·외부 참조·뷰포트 너머를 객체 스냅의 한 길로 모으고, 커서에서 뻗는 띠를 가까운 데서부터 넓혀 처음 만난 데서 멈춤), 명령과 그림은 `src/app/quickcmd.ts`(늦게 받는 조각).
  둘러싼 자리는 해치의 경계 찾기(`edit/hatch/boundary.ts` `regionAmong`)를 정확한 곡선으로 씀. 마지막에 쓴 옵션은 첫 물음의 기본값(바로 들어가면 그 물음이 받지 않는 옵션과 첫 점을 칠 수 없음).
  큰 강조는 같은 화면에서 두 번째부터 떠 둔 그림을 얹고(`view.ts` `drawLit`), 도면층을 끈 블록 참조는 뷰포트 너머로도 골라짐(`vpsnap.ts` `visibleIn`). 손가락으로 찍는 면적과 다중 점의 모양이 보임(`PointOptions.drawn`).
  비교는 돌출 (0, 0, −1)의 글자·솔리드·꽉 찬 해치를 위로 돌려 서명함(`edit/compare/signature.ts` `turnsUp`).
  되풀이는 `tests/app/quickmeasure776.test.ts`·`tests/app/quickrooms776.test.ts`(무작위 방)·`tests/app/litlayer776.test.ts`·`tests/app/measure776.test.ts`·`tests/compare/turned776.test.ts`가 막음.
  남은 것(다음 후보): 비교에서 돌출 −Z의 블록 참조와 무늬 해치(무늬 정의 줄을 견주어야 함), 3D 솔리드의 부피, 낮은 화면(844×390)에서 명령 창이 배치 아래쪽을 덮는 것, 반전한 자르기로 자른 참조 안의 구성선, 숨은 곡선에 바짝 붙은 글자 획의 근처점.
- [x] 큰 블록 위의 고르기를 가볍게, 재는 명령의 나머지(775차 — 리드가 정함):
  커서가 큰 블록 위에 있을 때 고르기·커서 강조·재는 고르기가 블록의 선분을 모두 훑던 것 → 형상의 배열마다 773차의 상자 나무를 한 번 지어(`src/app/neargeom.ts`) 커서 둘레만 원래 차례대로 봄. 답은 전과 같음(무작위 198,400개).
  숨긴 자르기 테두리(`XCLIPFRAME` 0)의 고르기는 맨 위와 블록 안을 한 함수로(`src/app/clipframes.ts`). 배치의 덧그림(강조·미리보기·십자선·측정 글)은 흰 종이 위와 둘레의 색을 나눔(`view.ts` `paintOverlay`).
  면적의 구석점에 호·길이·명령 취소·합계(`distmulti.ts` `shape`), MEASUREGEOM 부피, 기운 평면의 MASSPROP(`edit/geom/tiltmass.ts`).
  되풀이는 `tests/app/nearpick775.test.ts`(걸음 수와 답)·`tests/app/papertint775.test.ts`·`tests/app/measure775.test.ts`가 막음.
  남은 것(다음 후보 — 776차가 빠른 측정·모드와 큰 강조를 함): MEASUREGEOM의 빠른 측정(커서 둘레의 거리·각도를 따라 보이고, 닫힌 곳을 누르면 넓이)과 모드(`MEASUREMODE` — 새 시스템 변수), 큰 블록에 커서를 올린 동안 강조 그림을 덧그림마다 다시 긋는 것(그림은 블록의 선분 수에 비례), 3D 솔리드의 부피, 774차 줄의 나머지.
- [x] 어디에 든 형상이든 같은 값을 말하는 재는 명령(774차 — 리드가 정함):
  MEASUREGEOM·AREA·MEASUREANGLE이 맨 위의 객체만 재어, 블록·외부 참조 안의 원이나 배치의 뷰포트로 본 모형 객체는 「잴 수 없다」고만 했음. 형상 8가지 × 든 곳 10가지의 넓이·둘레·반지름·각도를 손셈과 견주어 맞춤.
  안쪽 객체는 객체 스냅과 같은 길(`snap-inner.ts`)로 찾고, 해치·영역은 `app/measurepick.ts`가 찾음. 값은 `edit/geom/placed.ts` 한 곳에서 셈하고 필드와 특성 창도 이것을 씀.
  뷰포트에서만 동결한 도면층은 블록·외부 참조 안에서도 그 뷰포트 너머의 재기·스냅·고르기·강조에 나오지 않음(`Picker.through` — 동결한 목록마다 하나. 리드 검토). MSPACE의 외부 참조도 같음.
  맨 위에서 틀리던 것: 기운 평면의 넓이(AREA·MASSPROP·필드)와 길이(필드)가 위에서 눌린 값, 구성선의 길이 필드 1, 급히 꺾이는 스플라인의 길이와 점이 많은 스플라인의 넓이, 잴 수 없던 측량 좌표의 작은 영역. 바뀐 것은 CHANGELOG 774차 절.
  남은 것(다음 후보 — 775차가 부피, 구석점 뒤 옵션, 기운 평면의 MASSPROP, 큰 블록의 고르기, 배치의 흰 강조, `XCLIPFRAME` 0의 안쪽 테두리를, 776차가 빠른 측정·모드, 끈 블록 참조, 비교의 돌출 −Z를 고침): MEASUREGEOM의 빠른 측정·모드, 도면층을 끈 블록 참조가 뷰포트 너머로는 골라지지 않는 것(`vpsnap.ts` `visibleIn` — 모형에서는 안쪽에 보이는 것이 있으면 골라짐), 비교에서 해치·솔리드·글자의 돌출 −Z, 낮은 화면(844×390)에서 명령 창이 배치 아래쪽을 덮는 것, 반전한 자르기로 자른 참조 안의 구성선, 숨은 곡선에 바짝 붙은 글자 획의 근처점.
- [x] 블록 안의 객체 수와 상관없는 객체 스냅(773차 — 리드가 정함):
  객체가 400개를 넘는 블록(겹친 것·다중 삽입·외부 참조 안·PDF 밑그림이 든 것·뷰포트 너머)에서 삽입점만 잡히던 것 → 블록마다 상자 나무를 한 번 지어 커서 둘레만 봄(`src/app/snap-block.ts`). 한도의 값은 그대로.
  잘린 곡선 끝의 근처점, 폴리선 호 구간의 테두리로 잡는 중심, 겹쳐 그린 곡선의 가짜 교차점도 고침.
  되풀이는 `tests/app/bigblock773.test.ts`(큰 블록의 답 = 먼 객체를 뺀 블록의 답, 걸음 수)·`tests/dim/nestlink772.test.ts`·`tests/app/xrefvalue760.test.ts`가 막음.
  결정(12-24): 뷰포트 너머의 연장·평행 획득과 배치의 QDIM은 도움말에 근거가 없어 하지 않음(도움말은 도면 공간의 객체 스냅 추적만 말하고, 이것은 이미 됨).
  남은 것(다음 후보): `XCLIPFRAME` 0에서 안쪽 참조에 걸린 자르기 테두리의 고르기(그림의 상자 안에서만 골라짐), 비교에서 해치·솔리드·글자의 돌출 −Z, 큰 블록 위에서 고르기가 블록의 선분을 모두 훑는 것(전부터), 블록 안 교차점·근처점의 Z, 외부 참조 도면에 저장하는 참조 편집의 새 치수 연관, 낮은 화면(844×390)에서 명령 창이 배치 아래쪽을 덮는 것, 반전한 자르기로 자른 참조 안의 구성선.
- [x] 형상이 어디에 들어 있든 같은 객체 스냅(772차 — 리드가 정함):
  블록 참조(겹친 것·다중 삽입의 모든 칸·외부 참조·뷰포트 너머) 안의 원·호·타원의 테두리로 잡는 중심, 닫힌 폴리선의 기하학적 중심, 접점과 지연된 접점, 연장의 획득점. 맨 위에서도 틀리던
  볼록 구간의 넓이 중심, 돌출이 있는 타원의 중심, 기운 호의 연장, 타원·스플라인의 수직 발. 배치에서 뷰포트 너머를 고르는 CENTERMARK·CENTERLINE·DIMCENTER, `XCLIPFRAME` 0인 테두리가 그림 상자 밖일 때 고르기.
  외부 참조 안의 형상에는 치수를 잇지 않기로 함(참조가 바뀐 뒤 따라갈 길이 없음 — 771차 그대로).
  남은 것(다음 후보): 배치의 QDIM, 뷰포트 너머의 연장·평행 획득, 객체 400개를 넘는 블록의 점 스냅(지금은 삽입점만), 폴리선 호 구간의 테두리로 잡는 중심(맨 위도 안 됨), 블록 안 교차점·근처점의 Z, 외부 참조 도면에 저장하는 참조 편집의 새 치수 연관, 비교에서 해치·솔리드·글자의 돌출 −Z, 낮은 화면(844×390)에서 명령 창이 배치 아래쪽을 덮는 것, 반전한 자르기로 자른 참조 안의 구성선, 붙여넣기·디자인센터의 이미지와 밑그림, 중첩 객체 고르기와 참조 편집에서 다중 삽입의 둘째 칸. (773차 덧말: 큰 블록의 점 스냅과 폴리선 호 구간의 중심은 풀림. QDIM과 연장·평행 획득은 근거가 없어 하지 않기로 함)
- [x] 배치에서 모형 객체에, 모형과 배치에서 블록 참조 안의 형상에 새로 잇기(771차 — 리드가 정함):
  배치에서 뷰포트 너머의 모형 객체를 잡아 그린 치수가 그리는 때만 맞고 이어지지 않던 것(선형·정렬·각도·반지름·지름·꺾기·호 길이·세로좌표·연속·기준선·DIM), DIMREASSOCIATE가 배치에서 모형 객체를 받지 않던 것, 블록 참조 안의 점에 스냅해도 이어지지 않던 것, 같은 자리에 치수를 하나 더 그리면 앞 치수의 점이 잡혀 이어지지 않던 것, ZOOM의 분수 축척(`1/50XP`)과 중심(C)의 피트-인치 높이 → **고침**.
  되풀이는 `tests/dim/newlink771.test.ts`(치수 종류와 잡은 점마다 그리고, 고치고, DXF·DWG로 다시 열어 한 번 더 고침)·`tests/viewtools/zoomcmd.test.ts`가 막음.
  결정(12-24): 재는 점이 모두 한 뷰포트의 모형 객체에 있을 때만 잇고 섞으면 종이의 길이로 잼, 겹친 뷰포트에서는 스냅이 고른 뷰포트에 이음, 입체 뷰·외부 참조 안·다중 삽입의 첫 칸이 아닌 칸·속성에는 잇지 않음, 블록 정의 안의 객체에는 반응자를 달지 않고 정의를 고칠 때 기록을 훑음, 세로좌표의 데이텀은 잇지 않음.
  남은 것(다음 후보): 배치의 QDIM과 중심 표식(CENTERMARK·CENTERLINE)이 뷰포트 너머를 고르기, 외부 참조 안의 형상에 잇기(도움말은 된다고 하나 참조가 바뀐 뒤 따라갈 길이 없음), 외부 참조 도면에 저장하는 참조 편집의 새 치수 연관, `XCLIPFRAME` 0인 테두리가 그림 상자 밖일 때, 비교에서 해치·솔리드·글자의 돌출 −Z, 반전한 자르기로 자른 참조 안의 구성선, 붙여넣기·디자인센터의 이미지와 밑그림, 중첩 객체 고르기와 참조 편집에서 다중 삽입의 둘째 칸. (772차 덧말: 중심 표식과 `XCLIPFRAME` 0인 테두리는 풀림. 외부 참조는 잇지 않기로 함)
- [x] 배치에서 모형 객체를 잰 치수, OOPS로 되살린 연관, 외부 참조 비교의 선종류(770차 — 리드가 정함):
  모형 형상이나 뷰포트(옮기기·돌리기·틀·축척·이동·비틀기)를 고쳐도 배치의 치수가 옛 자리와 옛 값으로 남거나 연관이 말없이 끊기던 것, 뷰포트와 함께 복사하거나 배치를 복사한 치수의 연관, 모형 객체를 블록으로 바꾸거나 배치를 지운 뒤 남던 연관과 반응자, 휠로 옮긴 뷰의 DIMREGEN, OOPS로 되살린 치수·형상·뷰포트의 연관, XCOMPARE가 이 도면이 준 선종류를 쓰지 않던 것 → **고침**.
  되풀이는 `tests/app/viewdim770.test.ts`(편집하고 DXF·DWG로 다시 열어 한 번 더 고침)·`tests/app/oopsdim770.test.ts`·`tests/app/xrefdress763.test.ts`가 막음.
  결정(12-23): 휠·끌기·손가락으로 바꾼 뷰만 DIMREGEN 때 맞추고 나머지는 저절로, 뷰가 바뀌면 치수선까지의 종이 거리를 지키며 통째로 옮김, 입체·원근 뷰는 형상을 고쳐도 옮기지 않음(모든 뷰포트를 평면도로 그림), OOPS는 정의점이 형상의 점에 맞을 때만 이음.
  남은 것(다음 후보): 배치에서 그릴 때와 DIMREASSOCIATE로 모형 객체에 새로 잇기(기록의 실물 근거 없음), ZOOM 축척을 분수(`1/50XP`)로 적으면 받지 않는 것(전부터), 블록 참조 안의 형상에 새 연관 만들기, 외부 참조 도면에 저장하는 참조 편집의 새 치수 연관, `XCLIPFRAME` 0인 테두리가 그림 상자 밖일 때, 비교에서 해치·솔리드·글자의 돌출 −Z, 반전한 자르기로 자른 참조 안의 구성선, 붙여넣기·디자인센터의 이미지와 밑그림, 중첩 객체 고르기와 참조 편집에서 다중 삽입의 둘째 칸. (771차 덧말: 새로 잇기, 블록 참조 안, ZOOM의 분수는 풀림) (772차 덧말: `XCLIPFRAME` 0인 테두리도 풀림)
- [x] 제자리에서 고친 뒤의 연관, 블록 참조 안의 형상을 잰 치수(769차 — 리드가 정함):
  경계를 지우거나 분해하거나 결합한 뒤 해치가 없는 객체를 가리키던 것, 해치만 지우거나 옮길 때 남던 연관과 반응자, 경계와 함께 늘인 해치의 연관, 특성 판에서 고친 경계, OOPS와 CHSPACE 뒤의 짝, 제자리에서 대칭한 호 길이 치수의 두 끝 차례, 원 위의 점을 잰 치수의 옛 각도, 꼭짓점의 차례나 수가 바뀐 폴리선, 측량 좌표에서 조금 옮긴 것, 블록 참조 안의 형상을 잰 치수가 참조를 따라가지 않던 것과 그 사본 → **고침**.
  되풀이는 `tests/app/assocplace769.test.ts`(편집하고 DXF·DWG로 다시 열어 한 번 더 고침)가 막음.
  결정(12-23): 경계가 하나라도 없으면 해치의 연관을 떼고 그림은 둠, 해치만 옮기면 뗌, 꼭짓점의 차례나 수가 바뀌면 치수는 재던 자리에 남음, 경계와 함께 늘인 해치는 연관을 지킴, 블록 정의 안의 객체에는 새 반응자를 달지 않음.
  남은 것(다음 후보): 블록 참조 안의 형상에 새 연관 만들기, OOPS로 되살린 치수의 연관(전부터), 외부 참조 도면에 저장하는 참조 편집의 새 치수 연관, 배치에서 모형 객체를 잰 치수, `XCLIPFRAME` 0인 테두리가 그림 상자 밖일 때, 비교에서 해치·솔리드·글자의 돌출 −Z, 외부 참조 비교의 선종류, 반전한 자르기로 자른 참조 안의 구성선, 붙여넣기·디자인센터의 이미지와 밑그림, 중첩 객체 고르기와 참조 편집에서 다중 삽입의 둘째 칸. (770차 덧말: OOPS로 되살린 치수의 연관, 배치에서 모형 객체를 잰 치수, 외부 참조 비교의 선종류는 풀림) (772차 덧말: `XCLIPFRAME` 0인 테두리도 풀림)
- [x] 연관 해치와 연관 치수의 사본, 구성선이 남긴 것 둘(768차 — 리드가 정함):
  복사·대칭·배열·그립·붙여넣기·다른 도면·블록 만들기와 분해·배치 복사·결합·WBLOCK·참조 편집에서 사본 해치가 원본의 경계를 가리키고 사본 치수의 연관이 사라지던 것, 블록 변환에서 두고 간 경계를 블록 안의 해치가 가리키던 것, 참조 편집이 남기던 주인 없는 사전, 구성선만 골라 객체로 확대할 때 말이 없던 것, 블록 미리보기와 참조 편집 대화상자·표 셀 그림에 구성선이 없던 것 → **고침**.
  되풀이는 `tests/app/assoccopy768.test.ts`(길 스물둘)·`tests/app/assocblock768.test.ts`·`tests/edit/assoccopy768.test.ts`(무작위)·`tests/app/endlessview768.test.ts`가 막음.
  결정(12-23): 해치는 경계가 하나라도 빠지면 연관을 떼고, 치수는 함께 복사한 점만 이음(해치 규칙은 도움말에 없어 정함).
  남은 것(다음 후보): 경계만 지우거나 잘라 낸 뒤 해치가 없는 객체를 가리키는 것과 해치만 지울 때 경계에 남는 반응자(전부터), 제자리에서 대칭한 호 길이 치수의 두 끝 차례(사본만 맞춤), 외부 참조 도면에 저장하는 참조 편집의 새 치수 연관, 블록 참조 안의 형상을 잰 치수의 사본, `XCLIPFRAME` 0인 테두리가 그림 상자 밖일 때, 비교에서 해치·솔리드·글자의 돌출 −Z, 외부 참조 비교의 선종류, 반전한 자르기로 자른 참조 안의 구성선, 붙여넣기·디자인센터의 이미지와 밑그림, 중첩 객체 고르기와 참조 편집에서 다중 삽입의 둘째 칸. (769차 덧말: 경계만 지우거나 자른 뒤의 해치, 해치만 지울 때의 반응자, 제자리에서 대칭한 호 길이 치수, 블록 참조 안의 형상을 잰 치수의 사본은 풀림)
- [x] 구성선과 광선, 외부 파일을 잇는 차례, 참조 편집 중에 바꾼 자르기(767차 — 리드가 정함):
  구성선(XLINE)과 광선(RAY)의 누르기·걸침·울타리·모두 고르기, 스냅(교차점·근처점·수직·평행, 구성선의 중간점, 광선의 끝점과 연장선), 지우기·자르기·연장·간격띄우기·모깎기 같은 편집 명령, 강조, 크게 확대한 화면, PDF·SVG·WMF·인쇄(모형·배치·뷰포트·블록·외부 참조·다중 삽입), 뷰포트에서 동결한 도면층의 객체가 눌러 골라지던 것, 참조보다 나중에 이은 이미지와 PDF, 이은 참조가 쓰는 파일의 목록, 참조 편집 중에 걸거나 바꾸거나 지운 자르기의 저장 → **고침**. 범위 보기가 구성선을 세지 않는 것 → **맞음**.
  되풀이는 `tests/app/endless767.test.ts`·`tests/app/endlessrandom767.test.ts`(따로 셈한 답과 견줌)·`tests/app/reforder767.test.ts`(이은 차례 30가지)·`tests/app/refeditclip767.test.ts`가 막음.
  결정(12-23): 보이는 구성선이 든 블록과 참조는 창에 들지 않음, 광선은 어디를 골라 늘여도 시작점이 뒤로, 참조가 「중첩」으로 부착한 참조는 목록에 넣지 않음.
  남은 것(다음 후보): 구성선뿐인 것의 ZOOM 객체와 블록 미리보기, 반전한 자르기로 자른 참조 안의 구성선, 연관 해치와 치수의 사본, `XCLIPFRAME` 0인 테두리가 그림 상자 밖일 때, 비교에서 해치·솔리드·글자의 돌출 −Z, 외부 참조 비교의 선종류, 붙여넣기·디자인센터의 이미지와 밑그림, 중첩 객체 고르기와 참조 편집에서 다중 삽입의 둘째 칸. (768차 덧말: 구성선뿐인 것의 ZOOM 객체와 블록 미리보기, 연관 해치와 치수의 사본은 풀림) (772차 덧말: `XCLIPFRAME` 0인 테두리도 풀림)
- [x] 화면에 보이는 것과 고르기 · 스냅, 결합과 비교에서 남긴 것(766차 — 리드가 정함):
  이은 이미지의 보이지 않는 대각선, 테두리 변수 0으로 숨긴 테두리(스냅은 없고 눌러 고를 수 있음), 다중 삽입(MINSERT)의 둘째 칸부터 스냅, 기운 참조가 겹친 자르기의 경계, 보이지 않는 속성의 삽입점, 결합할 때 사라지던 이미지와 PDF·DWF·DGN 밑그림(상대 경로는 참조 파일의 폴더에서 풂), 비교의 돌출 −Z 폴리선과 기준점이 다른 무한선, 배치 내보내기의 앞뒤 → **고침**. DWF·DGN 밑그림의 경계와 자른 뷰포트의 틀 → **맞음**.
  되풀이는 `tests/render/minsert766.test.ts`·`tests/render/frames766.test.ts`·`tests/app/frames766.test.ts`·`tests/refedit/bindfiles766.test.ts`·`tests/app/transmitbind766.test.ts`·`tests/compare/turned766.test.ts`·`tests/render/exportorder766.test.ts`가 막음.
  결정(12-23): 숨긴 테두리는 고를 수 있고 스냅은 걸지 않음(FRAMESELECTION의 처음 값. 765차의 「PDFFRAME 0은 고르지 않음」을 바꿈), 결합한 정의는 같은 파일이면 함께 쓰고 이름이 겹치면 뒤에 ` (2)`.
  남은 것(다음 후보): 구성선·반직선은 눌러 고르기도 스냅도 되지 않음(전부터), 외부 참조보다 나중에 이은 이미지가 참조 안에서 대각선으로 남음(전부터. 휴대폰은 늘), 외부 참조 비교의 선종류, 연관 해치와 치수의 사본, 참조 편집 중에 건 자르기의 저장, 붙여넣기·디자인센터의 이미지와 밑그림, 비교에서 해치·글자의 돌출 −Z, 중첩 객체 고르기와 참조 편집에서 다중 삽입의 둘째 칸. (767차 덧말: 구성선·반직선의 고르기와 스냅, 나중에 이은 이미지, 참조 편집 중에 건 자르기의 저장은 풀림)
- [x] PDF 밑그림의 객체 스냅(PDFOSNAP · UOSNAP, 765차 — 리드가 정함):
  부착한 PDF의 선·원·호·곡선에 스냅(배율·회전·거울·자르기·끈 PDF 도면층·블록·외부 참조·뷰포트를 따름, 쪽은 워커에서 한 번만 읽음), 반전한 자르기가 그림의 변을 넘으면 밑그림과 이미지가 사라지던 것, 자르지 않은 밑그림의 테두리 고르기, 숨긴 자르기 경계의 스냅 → **고침**.
  되풀이는 `tests/render/pdfsnap765.test.ts`·`tests/app/pdfsnap765.test.ts`·`tests/render/underlay.test.ts`가 막음.
  결정(12-23): 그은 선만 대상, 잡은 점은 밑그림과 이어지지 않음, PDFOSNAP을 어긋나게 바꾸면 UOSNAP이 2, DWFOSNAP·DGNOSNAP은 두지 않음(그 밑그림은 내용을 그리지 못함).
  남은 것(다음 후보): 이은 이미지의 보이지 않는 대각선에 걸리는 스냅과 고르기, MINSERT 칸 속 밑그림, 결합할 때 이미지·밑그림, 비교의 무한선과 돌출 −Z의 폴리선, 외부 참조 비교의 선종류, 764차가 남긴 것(연관 해치와 치수의 사본, 참조 편집 중에 건 자르기, EXPORTLAYOUT의 그리기 순서 표). (766차 덧말: 외부 참조 비교의 선종류, 연관 해치와 치수의 사본, 참조 편집 중에 건 자르기를 뺀 나머지는 풀림. 「숨긴 자르기 경계는 고르지 않음」은 뒤집음) (767차 덧말: 참조 편집 중에 건 자르기는 풀림)
- [x] 복사하면 사라지는 것(764차 — 리드가 정함):
  복사·대칭·배열·붙여넣기·블록 만들기·분해·배치 복사·공간 변경·중첩 객체 복사·참조 편집에서 사라지던 자르기, 동적 블록의 값, 그리는 차례(그리기 순서 표가 있는 블록도), 뷰포트의 도면층 재지정, AutoCAD 필드, 다른 앱의 XRECORD, 그룹 → **고침**. BLOCK으로 바꾸기·WBLOCK의 자르기, 주석 축척, 앱 필드와 XDATA → **맞음**.
  되풀이는 `tests/app/copykeep764.test.ts`(길마다 그림을 견줌)·`tests/app/copycarry764.test.ts`가 막음.
  결정(12-23): 사본은 원본을 그리는 차례로 넣음, 통째로 복사한 그룹만 새 그룹, 다른 도면으로는 자르기만, 모르는 종류가 섞인 사전 항목은 옮기지 않음. 688차의 「사본은 필드를 버림」을 바꿈.
  남은 것(다음 후보): 연관 해치와 치수를 사본끼리 잇기, 다른 도면으로 필드와 동적 블록의 값, 참조 편집 중에 건 자르기의 저장, EXPORTLAYOUT의 그리기 순서 표, 763차가 남긴 것(결합할 때 이미지·밑그림, 비교의 무한선과 돌출 −Z의 폴리선, 외부 참조 비교의 선종류, PDF 밑그림 스냅). (765차 덧말: PDF 밑그림 스냅은 풀림) (766차 덧말: EXPORTLAYOUT의 그리기 순서 표, 결합할 때 이미지·밑그림, 비교의 무한선과 돌출 −Z의 폴리선은 풀림)
- [x] 외부 참조의 나머지, 비교에서 남긴 것, PDF의 선 무늬(763차 — 리드가 정함):
  `참조|도면층`의 선종류 재지정과 VISRETAIN, 참조 안의 ByBlock과 도면층 0, 겹친 참조의 도면층, XCLIP의 반전 자르기, 겹친 참조의 결합과 BINDTYPE, 결합·들여오기에서 사라지던 자르기, 보통 블록의 ByBlock 투명도, 돌출 −Z의 원·호와 타원·무한선의 부호, 배치를 비교하지 않는다는 알림, 선만으로 된 PDF 무늬 타일 → **고침**.
  되풀이는 `tests/app/xrefdress763.test.ts`·`tests/compare/truth762.test.ts`·`tests/render/pdfvalue761.test.ts`가 막음.
  결정(12-23): 반전한 자르기는 필터에 도려낸 다각형으로 적음, BINDTYPE은 이 세션에서만, 스냅샷은 펼친 꼴 그대로(도움말은 블록이 둘이라고만 함).
  남은 것(다음 후보): 앞뒤 자르기, 같은 도면 안 COPY의 자르기, 외부 참조 비교의 선종류 재지정, 결합할 때 이미지·밑그림, 스냅샷의 블록 묶기, PDF의 이미지 부착·밑그림 스냅·점선이 든 무늬 타일. (764차 덧말: 같은 도면 안 COPY의 자르기는 풀림) (766차 덧말: 결합할 때 이미지·밑그림은 풀림)
- [x] 도면 비교가 같음과 다름을 옳게 가르는지, 부착한 참조의 선종류 축척(762차 — 리드가 정함):
  폴리선의 시작점·방향·폭의 표기, 해치 경계의 시작점과 차례, 거의 수직인 선, 맞춤점 스플라인, R12의 옛 폴리선, 치수 글 `<>`, 판을 옮긴 다중 지시선, 끄거나 동결한 도면층, 외부 참조의 경로, ByLayer 특성, 변경 세트의 차례, 같은 이름의 다른 블록(가져오기·스냅샷), 구성선의 「모두」 가져오기, 참조의 LTSCALE·PSLTSCALE → **고침**. 핸들, 객체 차례, 무명 블록, 다시 셈한 치수 블록, 허용 오차의 안팎, 중복, 뒤집기, Z → **맞음**.
  되풀이는 `tests/compare/truth762.test.ts`·`tests/app/compare762.test.ts`·`tests/app/xreflt762.test.ts`가 막음.
  결정(12-23): 넘기는 차례는 위 줄부터 왼쪽에서 오른쪽, 현재 도면에 없는 도면층은 비교 도면의 상태, 돌출 −Z의 원·호와 무한선의 방향은 「다름」 그대로, 스냅샷은 펼친 꼴 그대로.
  남은 것(다음 후보): 참조의 `참조|도면층` 선종류·ByBlock 색·자르기 반전과 앞뒤 자르기·겹친 참조의 결합·BINDTYPE 1, PDF의 이미지 부착·무늬 타일·밑그림 스냅, 761차가 남긴 것(762차 절). (763차 덧말: 앞뒤 자르기·PDF 이미지 부착·밑그림 스냅만 남고 나머지는 풀림. 돌출 −Z의 원·호와 무한선의 방향은 「같음」으로 바꿈)
- [x] PDFIMPORT의 값, 블록과 참조 안쪽의 스냅·고르기를 손셈과 견주기(761차 — 리드가 정함):
  쪽의 회전·상자·`/UserUnit`, 원·호·타원 되살리기, 선과 호의 결합, 자르기 경로, 채움 규칙과 구멍, 점선, 선 폭, 글의 높이·폭·간격, 글자 코드를 모르는 글, PDF 도면층, 돌린 UCS와 고도, 끄거나 동결한 도면층의 객체와 숨긴 객체의 스냅·고르기(블록 안과 맨 위 모두), 잘린 선의 근처점·수직·교차점, 신축 틀에 한 끝만 든 호 → **고침**. 겹친 `cm`, 볼록도 폴리선의 신축 → **맞음**.
  되풀이는 `tests/render/pdfvalue761.test.ts`·`tests/app/pdfimport761.test.ts`·`tests/app/xrefvalue760.test.ts`·`tests/dynblock/dynvalue759.test.ts`가 막음.
  결정(12-23): 선가중치는 종이의 굵기 그대로, 원으로 되살리는 허용 거리는 0.02포인트, 원이 아닌 곡선은 스플라인, 끈·동결 도면층의 객체는 누르기·창·스냅에서 뺌(「ALL」·QSELECT는 그대로).
  남은 것(다음 후보): PDF의 이미지 부착·SHX 글 인식·무늬 채우기, 760차가 남긴 참조 쪽(LTSCALE, 선종류, ByBlock 색, 자르기 반전·앞뒤 자르기, 결합), 블록 안 객체의 접점 스냅, MINSERT의 다른 칸, 닫힌 맞춤점 스플라인, PLINECONVERTMODE·맞춤 공차, 축이 Z가 아닌 나선(761차 절). (766차 덧말: MINSERT의 다른 칸은 풀림)
- [x] 외부 참조와 밑바탕, 주석 축척의 값을 손셈과 견주기(760차 — 리드가 정함):
  참조의 고르기·스냅·범위, 도면층 0의 색과 삽입 도면층의 끔, 순환 참조, 돌린 UCS의 직사각형 경계, −Z로 비친 참조와 밑바탕의 경계, 겹친 경계와 다각형 뷰포트, 오목·반전 경계에 걸친 채움과 이미지, 참조의 XCLIPFRAME 틀, 잘려서 숨은 끝점의 스냅, 돌린 이미지를 자를 때 미리 보는 네모 → **고침**. 부착의 단위·기준점·측량 좌표, 결합 앞뒤의 자리, 참조 편집이 파일에 넣는 좌표, 이미지의 자리, 주석 객체의 종이 위 크기 → **맞음**.
  되풀이는 `tests/app/xrefvalue760.test.ts`·`tests/render/clip.test.ts`·`tests/render/imageclip.test.ts`·`tests/refedit/xref.test.ts`가 막음.
  결정(12-23): 삽입 도면층을 끄면 블록처럼 도면층 0의 객체만 숨음, 순환은 이름이 같고 지문이 다르다고 알려지지 않은 때, 조각 50,000이 넘는 참조의 강조는 윤곽으로. −Z 참조의 경계는 블록 변환의 역으로 셈함(AutoCAD가 저장한 −Z 표본과는 견주지 못함).
  남은 것(다음 후보): 759차가 남긴 곡선 넷, 겹친 참조와 이미지의 결합·BINDTYPE, 참조 도면의 LTSCALE, `참조|도면층`의 선종류 재지정, 참조 안의 ByBlock 색, 참조 자르기의 반전·앞뒤 자르기, WMF의 꼴 있는 경계, 부착 축척을 환산값에 곱할지(760차 절).
- [x] 곡선 명령과 동적 블록의 값을 손셈과 견주기, 758차가 남긴 것(759차 — 리드가 정함):
  맞춤 폴리선의 폭·접선·측량 좌표, 음수 SPLINESEGS, 닫힌 스플라인의 매듭 방식, 축척한 끝 접선, 순서 올리기의 매끈함, JOIN의 닿음 거리와 타원 호, HELIX의 회전 높이, 두 번째로 바꾸는 동적 블록의 신축 틀, 뒤집은 뒤의 각도 간격띄우기, 각도의 값 세트, 같은 태그의 속성, 거꾸로 놓은 배치의 게시, EATTEDIT의 정렬·맞춤, 옛 판의 `\U+` 속성 → **고침**. 90° 용지의 여백 → **맞음**(PLOTROTMODE 도움말).
  되풀이는 `tests/edit2/curvevalue759.test.ts`·`tests/dynblock/dynvalue759.test.ts`·`tests/app/attvalue759.test.ts`·`tests/render/plotvalue758.test.ts`가 막음.
  결정(12-23): 각도의 값 세트는 한 바퀴 차이를 같은 각으로, 닿음 거리는 도형 크기의 10억분의 1, 뒤집기에 함께 고른 동작만 각도 간격띄우기를 뒤집음.
  남은 것(다음 후보): 틀에 한 끝만 든 호의 신축, 닫힌 스플라인의 닫힘점 접선, PLINECONVERTMODE, 맞춤 공차, 축이 Z가 아닌 나선, 「Fill Patterns.ctb」·회전 매개변수의 기준 각도·끝 접선의 크기의 근거(759차 절).
- [x] 플롯과 PDF의 값, 블록과 속성의 남은 값을 손셈과 견주기, 757차가 남긴 것(758차 — 리드가 정함):
  모형 플롯의 여백·간격, 배치의 플롯 축척·간격·플롯 영역, CTB의 굵기 번호·농도·회색조, 큰 모형을 크게 뽑은 PDF의 곡선, 페이지 설정보다 앞 플롯이 이기던 미리보기, MINSERT의 단위·축척, 여러 줄 속성과 같은 태그의 ATTSYNC, EATTEDIT의 반올림, 깊이 확대하면 사라지던 외부 참조와 그 곡선 → **고침**. MSLTSCALE → **넣음**.
  되풀이는 `tests/render/plotvalue758.test.ts`·`tests/app/blockvalue758.test.ts`·`tests/app/xrefdetail758.test.ts`가 막음.
  결정(12-23): 배치 축척이 1:1이 아니면 화면의 용지도 커짐, PDF의 곡선은 종이에서 0.03 mm 넘게 벗어날 때만 0.01 mm까지, 앞 플롯의 값은 같은 탭에서 페이지 설정이 그대로일 때만.
  남은 것(다음 후보): 트루컬러 객체와 CTB(사용자 결정), 게시에서 거꾸로 놓은 배치, 「Fill Patterns.ctb」, EATTEDIT의 정렬·맞춤, R12의 `\U+` 글, 원형 배열의 사이각 뒤 항목 수·TOLERANCE 칸의 크기·특성 창 해치 각도의 기준(758차 절).
  (759차 덧말: 거꾸로 놓은 배치·EATTEDIT의 정렬과 맞춤·`\U+` 속성은 풀림)
- [x] 확대했을 때의 곡선과 블록 분해의 자리를 손셈과 견주기, 756차가 남긴 것(757차 — 리드가 정함):
  큰 도면의 작은 원, 조각 수의 상한, 먼 원점의 float32 반올림, 배치의 뷰포트와 종이 공간, 가로세로 축척이 다른 블록 속 곡선, 폭 있는 호의 대시 끝, 기울어지는 속 블록의 EXPLODE, 가로 휴대폰의 「찾지 못한 참조 파일」 카드 → **고침**.
  되풀이는 `tests/app/detail757.test.ts`·`tests/app/explodeskew757.test.ts`가 막음.
  결정(12-23): 돌린 속 블록은 분해할 수 없는 객체로 보고 `*E` 익명 블록에 모음, 0.6픽셀 아래의 다시 나누기는 객체 4,000개까지.
  남은 것(다음 후보): 큰 모형을 큰 축척으로 뽑는 PDF의 곡선, 외부 참조의 곡선, ATTSYNC·EATTEDIT·WBLOCK 단위·REFEDIT와 플롯·PDF의 값(757차 절).
  (758차 덧말: 모두 풀림)
- [x] 배열·여러 줄·도넛·폴리선 편집과 치수를 잇고 다듬는 명령의 값을 손셈과 견주기, 755차가 남긴 것(756차 — 리드가 정함):
  크게 확대했을 때의 곡선 스냅, 두 연장의 교점, 평행 스냅과 원, 첫 축이 단축인 타원 호, OVERKILL의 돌아간 선·반대 타원·뒤집힌 스플라인, 줄 간격 상수, 편집기의 중간(M), 여러 줄의 구석 접합과 틈, 도넛의 이음매와 뒤바뀐 지름, 기준선·연속 치수의 명령 취소, 돌린 UCS의 QDIM, 이어진 치수의 DIMSPACE → **고침**.
  되풀이는 `tests/app/dimchain756.test.ts`·`tests/direct/snapzoom756.test.ts`·`tests/edit2/values756.test.ts`·`tests/annotedit/middle756.test.ts`가 막음.
  결정(12-23): 이어진 치수는 한 줄로 둠, 여러 줄의 구석은 바깥·안쪽 선끼리 만남, 접합은 앞서 낸 틈을 남김, 도넛의 두 지름은 바꿔 봄, 곡선에서는 평행 방향을 얻지 않음.
  남은 것(다음 후보): 확대해도 곡선을 다시 나누지 않아 작은 원이 각져 보임, 폭 있는 호의 대시 끝, QDIM 다중의 홀수 점, 원형 배열의 사이각 뒤 항목 수(756차 절).
  (757차 덧말: 곡선과 대시 끝은 풀림. 폭 있는 호와 선의 꺾인 모서리는 맞대지 않는 것이 맞음)
- [x] 문자·객체 스냅·곡선의 값을 손셈과 견주기, 754차가 남긴 것(755차 — 리드가 정함):
  비스듬히 돌린 뷰포트의 다각형 자르기, 뷰포트와 경계의 짝(고르기·복사·지우기·배치 가져오기·VPCLIP), 곡선의 교차점·직교·근처점 스냅, 쌓은 글의 크기와 자리, 줄 끝 빈칸, 탭의 배수 자리, 거꾸로·대칭한 정렬·맞춤 문자, 내림 글자가 있는 중간(M) → **고침**.
  되풀이는 `tests/app/vpclip755.test.ts`·`tests/direct/snapvalue755.test.ts`·`tests/text/textvalue755.test.ts`·`tests/render/plotvalue753.test.ts`가 막음.
  결정(12-23): 돌아간 네모는 경계 다각형으로 두고 뷰포트와 짝으로 고름, 경계만 고치면 그림은 제자리, 쌓은 글의 높이는 줄 높이에 들지 않음, 선종류 글의 `U=`는 하지 않음(DXF에 칸이 없음), -ARRAY의 채울 각도는 프롬프트의 부호대로.
  남은 것(다음 후보): 첫 축이 단축인 타원 호의 각도 기준, 평행 스냅과 원, OVERKILL의 돌아간 선·반대 타원·뒤집힌 스플라인, 줄 간격 상수, 연장 교차·추적 스냅의 값(755차 절).
  (756차 덧말: 모두 풀림. 추적 스냅은 재어 보니 맞음)
- [x] 선종류·폴리선·블록·단위의 값을 손셈과 견주기, 753차가 남긴 것(754차 — 리드가 정함):
  선 끝의 틈과 원의 이음매, 글자 든 선종류의 자리, 폭 있는 폴리선의 모서리·무늬, 스플라인의 끝 폭, 단위가 다른 도면 사이의 붙여넣기, 측량 단위의 비율, 축척이 다른 블록의 속성 폭, 뷰포트의 회전·늘이기·자르기, 돌린 UCS의 지시선·공차, 친 각도의 ANGBASE·ANGDIR, ANGBASE의 단위, BURST의 연관 배열 → **고침**.
  되풀이는 `tests/render/linetype754.test.ts`·`tests/app/anglebase754.test.ts`·`blockvalue754.test.ts`·`tests/edit/vptwist754.test.ts`·`tests/render/plotvalue753.test.ts`가 막음.
  결정(12-23): 원은 주기 수를 반올림해 딱 맞춤, 아주 뾰족한 모서리는 맞대지 않음, 방위는 절대 방향, PASTEORIG의 배율은 원점에서, 거울상 블록의 속성은 그대로.
  남은 것(다음 후보): 비스듬히 돌린 뷰포트의 다각형 자르기, 선종류 글의 `U=`, 점으로 시작하는 무늬의 끝, ANGDIR 1의 사이각·채울 각도, 특성 창 해치 각도의 기준, MIRRTEXT 0의 자리(754차 절).
  (755차 덧말: 다각형 자르기는 풀림, `U=`와 채울 각도는 결정. 근거를 찾지 못해 남은 것은 점으로 시작하는 무늬의 끝, ARC의 사이각, 해치 각도의 기준, MIRRTEXT 0의 자리)
- [x] 돌린 UCS의 그리기·배열·블록·표, 편집 명령(ARRAY·MIRROR·ALIGN·EXPLODE·JOIN·BREAK·TRIM·EXTEND)과 인쇄·배치의 값을 손셈과 견주기, 752차가 남긴 것(753차 — 리드가 정함):
  돌린 UCS에서 WCS 축에 놓이던 RECTANG·POLYGON·XLINE·TEXT·MTEXT·INSERT·TABLE·배열·부착의 방향, 걸친 해치 고리의 그림, 정수로만 보이던 각도 기본값, HATCHEDIT의 각도 기준, 연관 배열의 EXPLODE, 비틀린 뷰포트의 도는 방향, 범위 플롯의 가장자리 선 → **고침**.
  되풀이는 `tests/app/ucsdraw753.test.ts`·`angletext753.test.ts`·`tests/hatch/cross753.test.ts`·`tests/render/plotvalue753.test.ts`·`tests/drawmod/array.test.ts`가 막음.
  결정(12-23): 친 각도는 UCS의 X축에서·찍은 각도는 그 방향 그대로, 값을 가리는 각도는 자릿수를 늘려 보임, 뷰포트 비틀림은 시계 반대 방향(근거가 포럼 예제의 요지뿐 — 비틀린 뷰포트가 든 AutoCAD 도면으로 확인할 것).
  남은 것(다음 후보): 돌린 UCS의 MLEADER·LEADER, 친 각도에 ANGBASE·ANGDIR, 특성 창 해치 각도의 기준, MIRRTEXT 0에서 가로축으로 대칭한 문자의 자리, BURST의 연관 배열(753차 절).
  (754차 덧말: 해치 각도의 기준과 MIRRTEXT 0의 자리만 남고 나머지는 풀림)
- [x] 편집 명령(OFFSET·FILLET·CHAMFER·LENGTHEN·SCALE/ROTATE 참조·STRETCH)과 해치(넓이·간격·각도·원점·연관)의 값을 손셈과 견주기, 751차가 남긴 것(752차 — 리드가 정함):
  폭이 좁은 목과 작은 모따기·사라진 호가 있는 OFFSET, 폴리선 한 꼭짓점의 FILLET·CHAMFER 차례, 걸친 해치 고리의 넓이, 돌린 UCS의 무늬 각도·원점, HATCHEDIT의 원점, 사용자 정의 무늬의 ADDSELECTED → **고침**.
  R12·R2000 표에 스타일 싣기, R2004 DXF 표의 확장 자료 한도, 고른 표의 옛 글 강조 → **고침**. 치수 스타일 창의 칸 일곱 → **넣음**. 되풀이는 `tests/app/edit752.test.ts`·`hatch752.test.ts`·`dimfields752.test.ts`·`blockpick752.test.ts`·`tests/table2/oldtable752.test.ts`가 막음.
  결정(12-22): 걸친 고리의 넓이 규칙, 이름이 같고 값이 다른 표 스타일은 「이름_2」, 한도를 넘을 때 빼는 차례, LIST의 델타·각도는 근거가 모자라 그대로.
  남은 것(다음 후보): 돌린 UCS의 RECTANG(WCS 축에 나란함), 각도 기본값의 정수 표시, 걸친 고리의 그림과 넓이의 차이, HATCHEDIT·특성 창 각도의 기준, 셀 자동 채우기 그립(752차 절).
  (753차 덧말: 자동 채우기 그립과 특성 창의 해치 각도만 남고 나머지는 풀림)
- [x] 치수의 값(반올림·0 자르기·배율·대체 단위·공차·한계·앞뒤 글)과 조회 명령의 값(AREA·MASSPROP·DIST·ID·LIST)을 손셈과 견주기, 750차가 남긴 것(751차 — 리드가 정함):
  R12·R2000 DXF의 표가 다시 열면 고칠 수 없던 것과 글이 긴 표가 빈 표로 열리던 것, 건축·분수 단위의 한계·편차 치수가 깨지던 것, 글 재지정의 `[]`, 각도 치수의 DIMPOST, DIMTOL ↔ DIMLIM, 쌓은 글 안의 `/`, 걸친 두 객체를 구멍으로 빼던 MASSPROP,
  아이폰에서 길게 눌러 바로 가기 메뉴 열기, R12로 쓴 여러 줄 문자의 가운데·아래 맞춤 자리 → **고침**. 되풀이는 `tests/dim/dimval751.test.ts`·`tests/app/dimpair751.test.ts`·`tests/table2/oldtable751.test.ts`·`tests/direct/longpress29.test.ts`·`tests/edit/massprop.test.ts`가 막음.
  결정(12-22): 한계·편차 안의 분수는 쌓지 않고 풀어 씀, 대체 단위를 켠 치수의 `<> []`는 `<>`가 주 단위만, `<>` 없는 DIMPOST는 각도에 붙이지 않음, 통째로 품은 것만 구멍.
  남은 것(다음 후보): 셀 자동 채우기 그립(구석 그립의 자리와 채우는 규칙), LIST의 델타·각도가 돌린 UCS를 따를지, 치수 스타일 창에 없는 칸(DIMTZIN·DIMALTU·DIMALTZ·DIMALTTD·DIMALTRND·DIMFRAC), 고른 표의 셀을 고친 뒤 옛 글 강조가 1초쯤 남는 것(751차 절).
  (752차 덧말: 치수 스타일 창의 칸과 옛 글 강조는 풀림, LIST는 근거가 모자라 그대로)
- [x] 표 셀 수식과 749차가 남긴 작은 것(750차 — 리드가 정함):
  `=A1+B2`·`=Sum(…)`·`Average`·`Count`를 셈하고, 고치면 다시 셈하고, 복사·행과 열 넣기와 지우기에 식이 따라가고, DXF·DWG 저장(값은 글, 식은 확장 자료)과 다시 열기, AutoCAD 셀 필드(`\AcExpr`) 지키기 → **넣음**.
  COUNT 창의 줄을 키보드로, 데이터 추출을 모형과 모든 배치까지, 머리말 $ANGBASE의 DXF 단위 → **고침**. 되풀이는 `tests/table2/formula750.test.ts`·`tests/app/counttable750.test.ts`가 막음.
  결정(12-22): 도움말에 없는 오류(0으로 나누기·순환·표 밖)는 `####`, AutoCAD FIELD로는 쓰지 않음(표본이 없어 읽히지 않는 파일을 만들 위험).
  남은 것(다음 후보): 식을 AutoCAD 필드로 저장(AutoCAD가 쓴 수식 표 표본 필요), 다른 표의 셀 가리키기, 자동 채우기 그립, 숫자를 바로 친 셀의 데이터 형식, 명령행 ANGBASE가 라디안을 받는 것(750차 절).
- [x] 셈해서 글로 내는 값 견주기(필드·블록 개수·데이터 추출을 단위마다)와 748차가 남긴 것, 그 화면을 휴대폰과 키보드로(749차 — 리드가 정함; 고치기 전에 재고 셈):
  필드가 건축·공학·분수·도/분/초를 따르지 않던 것, DWGPROPS의 제목이 「----」이던 것, AutoCAD가 만든 필드를 UPDATEFIELD가 찾지 못하던 것, BCOUNT는 중첩을 세고 COUNT는 세지 않던 것(도움말과 거꾸로), 배열로 놓은 블록이 COUNT에서 0개·추출에서 `*U5`이던 것,
  추출 표·개수 표의 글이 옆 칸을 덮던 것, 휴대폰에서 필드의 객체를 고르면 다른 필드로 바뀌던 것, 원을 나누는 첫 점과 스냅 회전 각도의 저장, LIST의 델타 Z → **고침**. 되풀이는 `tests/app/fields749.test.ts`가 막음.
  결정(12-22): AutoCAD가 만든 필드는 UPDATEFIELD로 고른 때만 셈하고, 셈하지 못하는 필드·손으로 고친 글은 덮지 않음. 면적 필드는 늘 소수.
  남은 것(다음 후보): **표 셀의 수식(기능 자체가 없음 — 가장 큼)**, COUNT 창의 줄이 키보드로 닿지 않음, 데이터 추출의 배치·외부 참조, 머리말 $ANGBASE의 단위(749차 절).
  (750차 덧말: 표 셀 수식·COUNT 창·데이터 추출의 배치·$ANGBASE는 풀림. 데이터 추출의 외부 참조 안은 그대로 남음.)
- [x] 편집 명령의 결과 값 견주기(손으로 답을 아는 작은 도면 — 돌출 방향 −Z와 건축·공학 단위까지)와 747차 다음 후보(748차 — 리드가 정함; 고치기 전에 재고 셈):
  DIVIDE가 닫힌 객체의 시작점을 빠뜨리던 것(원 4등분이 세 점), 기운 선·3D 폴리선의 DIVIDE·MEASURE·LENGTHEN이 비친 길이로 재고 점을 시작점의 높이에 놓던 것, 3D 폴리선의 수직 세그먼트가 LENGTHEN·BREAK·TRIM·EXTEND에서 사라지던 것, 3D 폴리선 AREA의 둘레,
  열린 폴리선·닫힌 평면 스플라인의 면적 줄, MASSPROP 원·호의 끝자리, MEASUREANGLE의 폴리선 변, LENGTHEN 사이각의 단위, 좌표·직접 거리·배열 간격의 피트-인치, 미리 채운 첫 칸을 고르지 않던 상자 → **고침**. 되풀이는 `tests/app/edit748.test.ts`가 막음.
  결정(12-22): 닫힌 객체의 DIVIDE는 나눈 수만큼 점을 놓음(도움말은 열림·닫힘을 가르지 않음), −Z 호의 시작·끝 각도는 객체 좌표계의 값 그대로(ObjectARX 안내서 — 각도는 ECS로만 뜻이 있음).
  남은 것(다음 후보): 건축 단위에서 SCALE 비율의 기본값이 길이 꼴, 빈칸이 든 피트-인치 좌표, LIST 3D 선의 델타 Z(748차 절).
  (749차 덧말: 델타 Z는 고침. 빈칸이 든 피트-인치는 AutoCAD도 빈칸이 입력을 끝내므로 README에 적고 그대로 둠. SCALE의 기본값은 근거를 다시 찾지 못해 그대로.)
- [x] 화면에 적힌 값 견주기(답을 아는 작은 도면 — 특성·LIST·AREA·필드·합계, mm와 인치, DXF·DWG 저장 왕복)와 746차 다음 후보 셋(747차 — 리드가 정함; 고치기 전에 재고 셈):
  해치 면적이 무늬 축척을 따라 바뀌던 것(8743.3629가 8743.4049·8745.3806), 가는 타원 둘레·닫힌 3D 폴리선 길이·스플라인 길이·길이와 면적 필드가 AREA와 다르던 것, 길이 합계에서 타원·3D 폴리선이 빠지던 것, 돌출 방향이 −Z인 원·호·블록·문자의 X가 반대 부호이던 것, 공학 단위 0'-12.0000",
  대화 상자의 칸에서 누른 Esc가 상자를 닫지 않던 것(398차 시험은 그때의 동작을 못 박은 것 — APG 대화 상자 꼴에 칸의 예외 없음), 도면층 상태 관리자의 첫 초점, 세로 휴대폰의 편집 화면이 도면 양옆이 잘린 채 열리던 것, 명령행 옵션 낱말의 누르는 높이 → **고침**. 되풀이는 `tests/app/measure747.test.ts`가 막음.
  결정(12-22): 칸에 든 뒤 친 글이 있으면 첫 Esc는 글을 둔 채 칸에서만 나옴, −Z 객체의 자리 값은 화면 좌표(특성 팔레트의 공개 근거는 못 찾음), 폭 480px 이하 세로 화면만 저장된 보기 대신 전체 보기.
  남은 것(다음 후보): 블록 정의의 이름 칸이 「블록1」을 고르지 않은 채 열림, −Z 호의 시작·끝 각도, 열린 폴리선 면적이 특성·LIST에 없음, 3D 폴리선 AREA의 둘레, MEASUREANGLE의 폴리선 변(747차 절). (748차 덧말: −Z 호의 각도는 근거를 찾아 그대로 두기로 정함, 나머지는 고침)
- [x] 휴대폰 편집 화면에서 명령을 끝낼 단추와 745차 다음 후보(746차 — 리드가 정함; 고치기 전에 눌러 보고 셈):
  「객체 선택:」을 끝내거나 기본값을 받거나 그만둘 길이 화면에 없던 것 → 명령행에 「완료」(고르기)·Enter·✕(손가락 기기에서 물음이 있을 때만), LAYCUR·LAYMCH·CHPROP·CHANGE 뒤에 고른 것이 남던 것, 예제를 DWG로 저장하면 「쓸 수 없는 객체 28개」라고만 나오던 알림(비주얼 스타일 25·재료 3 — 그림은 그대로임을 적음),
  배치의 맞춤 보기에서 표제란이 명령행 밑에 깔리던 것, 플롯 창 고르기 칸 셋의 브라우저 기본 모양, 꺼진 단추와 칸이 켜진 것처럼 보이던 것 → **고침**. 휴대폰에서 이동·복사·지우기·플롯(PDF)·저장이 끝까지 됨. 되풀이는 `tests/app/touchkeys746.test.ts`가 막음.
  결정(12-22): 고른 것 풀기는 이미 푸는 같은 갈래의 넷만(근거 없는 RESETBLOCK·OBJECTSCALE 등은 둠), 비주얼 스타일·재료는 DWG에 새로 쓰지 않음(맞는지 견줄 자료 없음), 명령행 자리를 빼는 맞춤 보기는 배치만(모형은 AutoCAD처럼 보기 전체).
  남은 것(다음 후보): **대화 상자의 입력 칸·고르기 칸에 초점이 있으면 Esc가 상자를 닫지 않음**(가장 큼), 세로 휴대폰의 편집 화면이 도면 왼쪽이 잘린 채 열림, 휴대폰 명령행 옵션 낱말의 누르는 높이 17px(746차 절). (747차 덧말: 셋 모두 고침)
- [x] 늘 하는 길 눌러 보기(예제 열기 ~ 저장하고 다시 열기, 한국어 1280·390px)와 744차 다음 후보 셋(745차 — 리드가 정함; 고치기 전에 눌러 보고 셈):
  빈 명령행·고르기 칸에 초점이 있으면 Ctrl/⌘+Z·Y·A·C·X가 듣지 않던 것(420차 (3) — 결정: 비었으면 도면의 키, 친 글이 있으면 그 글의 키; Ctrl+V는 글 붙여넣기 그대로), 휴대폰 편집 화면에 되돌리기 단추가 없던 것, 복사 뒤 고른 것이 남아 다음 명령이 묻지 않고 그 객체를 고치던 것,
  고친 객체의 옛 강조, 예제 도면의 현재 치수 스타일(17.5를 1750으로 적음)·A3 배치의 잘린 치수, 「0」+Enter가 CMDDIA를 실행하던 것 → **고침**.
  휴대폰 입력 칸 글자: 다섯 언어 390px의 칸 1,140 가운데 1,125가 16px 미만 → 0, 넘침 15 → 9(남은 것은 도면층 표 옆 굴림·긴 블록 이름). 표 스타일 수정의 칸 잘림 없앰, 죽은 함수 넷 뺌. 되풀이는 `tests/app/leftover745.test.ts`가 막음.
  남은 것(다음 후보): **휴대폰 편집 화면에서 「객체 선택:」을 끝낼 단추가 없음**(가장 큼), 끝난 뒤 고른 것이 남는 다른 명령, DWG 저장의 「쓸 수 없는 객체 28개」(시각 스타일·재질), 플롯 창 고르기 칸 모양 등(745차 절). (746차 덧말: 앞의 넷 모두 고침 — 고른 것이 남는 명령은 근거가 선 넷만)
- [x] 대화 상자의 잘린 고르기 칸·겹친 글, 휴대폰에서 화면 밖이던 치수·문자 스타일 상자의 단추, 일본어 휴대폰 제목 막대, 743차가 남긴 낱말 둘(744차 — 리드가 정함: 743차 다음 후보; 고치기 전에 화면으로 셈):
  다섯 언어 × 1280·390px에서 대화 상자와 팔레트 서른(탭·하위 상자까지 쉰넷)을 열어 넘침·잘림·겹침·끊긴 낱말을 세니 53·114 → **고침**(9·14). 한국어에서도: 휴대폰 치수 스타일 관리자·수정과 문자 스타일이 180~194px 넘쳐 「수정...」 단추와 미리보기가 화면 밖,
  블록 정의·블록 쓰기·옵션의 고른 글 잘림. 고르기 칸은 넘칠 때만 글만큼 넓어지거나 아랫줄로(`field-sizing` — 모르는 브라우저는 전과 같음), 열을 나눈 상자는 좁은 창에서 쌓음(`.dlg-cols`). 한국어 모양은 요소 자리로 견주어 잘리던 상자(1280px 넷·390px 여섯)만 달라짐.
  낱말(Autodesk 도움말 언어판 — 읽음): 일본어 연관 배열 自動調整配列(ARRAYRECT 「自動調整(AS)」), 독일어 치수 스타일 「Abstand von Ursprung」·「Abstand von Bem.-Linie」. 결정(12-22 — 원칙: AutoCAD 동작이 기준).
  화면 글을 만드는 죽은 코드 여섯은 모두 시험이 써서 두었음(글 찾기 — 744차 절). 되풀이는 `tests/ui/dialogfit744.test.ts`가 막음.
  남은 것(다음 후보): 휴대폰 대화 상자 입력 칸 글자가 16px 규칙이 덮여 12px(아이폰이 누를 때 화면을 확대), 휴대폰 표 스타일 수정의 표 안 고르기 칸 잘림(4~38px), 시험도 쓰지 않는 죽은 함수 넷(화면 글 없음).
  (745차 덧말: 셋 모두 고침 — 745차 줄)
- [x] 다른 언어 화면의 리본 넘침·긴 낱말, 여는 진행 글, 사전에 든 셰이더 원문, 742차가 남긴 낱말 다섯(743차 — 리드가 정함: 742차 다음 후보; 고치기 전에 화면으로 셈):
  빌드한 앱을 다섯 언어 × 1440·1280·390px로 열어 리본 모든 탭·도면층 창·특성 창·플롯 창의 넘침·잘림·겹침을 스크립트로 세니 58·57·33 → **고침**(0·0·2 — 남은 둘은 일본어 390px 제목 막대의 「DWG·DXF」·「←ポートフォリオ」 줄임). 742차가 새로 만든 것은 폭마다 하나(독일어 「Multi-Führungslinie」), 나머지는 전부터.
  가장 큰 까닭: 리본 접기가 번역 전 한국어 폭으로 셈돼(번역층은 그린 뒤에 돎) 1440px에서 영어 넷·독일어 다섯·일본어 네 탭이 11~493px 넘침 — `localizeNow`로 먼저 옮기고 재며, 언어를 바꾸면 다시 접음. 큰 단추(56px 고정)는 가장 긴 낱말만큼 넓어짐.
  여는 진행 글 다섯(「화면 그리는 중…」 등)은 앱이 「…」를 붙여 사전에 열쇠가 없어 네 언어 모두 한국어였음 → 한 글로.
  사전: 셰이더 원문 셋(#15 첫 사전에 섞여 듦 — 모으는 도구는 없어 시험으로 막음)과 만들 수 없는 열쇠 76을 뺌(9,896 → 9,817). 낱말: 중국어 도면 图形(图纸는 용지·시트만; 소개·도구 쪽은 图纸 그대로)·「{n}개」 양사, 일본어 円形状配列·色, 독일어 Versatz·Plotabstand
  (Autodesk 도움말 언어판 — 읽음, Plotabstand는 검색 요지). 결정(12-22 — 원칙: AutoCAD 동작이 기준, 한 물건은 한 이름).
  남은 것(다음 후보): 일본어 390px 제목 막대의 줄임 둘(고리 80px 한도 — 낱말이나 배치를 정할 일), 일본어 「연관 배열」 連想配列, 독일어 치수 스타일 칸 「원점에서·치수선에서 간격띄우기」, 다른 대화 상자의 넘침(세지 않음).
  (744차 덧말: 넷 모두 고침 — 744차 줄)
- [x] 네 언어 화면의 CAD 낱말을 그 언어판 AutoCAD 낱말로(742차 — 리드가 정함: 741차 다음 후보 「참조」·「머리글」·「Layers」에서 네 사전 핵심 낱말 훑기로; 고치기 전에 셈):
  낱말 표 40줄의 규칙으로 세니 어긴 열쇠가 중국어 619·일본어 303·독일어 140·영어 91(사전마다 9,894열쇠; 고친 뒤 0) → **고침**(값 zh-CN 697·ja 315·de 190·en 126줄). 중국어 참조 参考·引用 → 参照, 표 머리글 页眉 → 表头, 특성 属性 → 特性, 문자 文本 → 文字; 일본어 플롯 プロット → 印刷, 구름형 리비전 → 雲マーク,
  기준점 → 基点; 독일어 Multileader → Multi-Führungslinie, Verweis → Referenz; 영어 속성 property → attribute, line weight·line type → lineweight·linetype.
  한 낱말 열쇠를 다른 뜻의 자리가 함께 쓰던 둘(`축척` 비율 ↔ SCALE 명령, `도면층` 칸·열 ↔ 리본 패널 이름)은 U+2060으로 가름(116차 방법).
  결정(12-22 — 원칙: AutoCAD 동작이 기준, 한 물건은 한 이름): 원문 낱말 하나는 그 언어판 AutoCAD 낱말 하나로(언어판 도움말 쪽 — 읽음), 근거가 없으면 같은 사전 다수 꼴로. 되풀이는 `tests/i18n-unify308.test.ts`의 낱말 표가 막음.
  남은 것(다음 후보): 사전에 든 셰이더 원문 열쇠; 공식 낱말을 읽지 못해 둔 일본어 원형 배열·색상, 독일어 간격띄우기, 중국어 「도면」 图纸/图形. ROADMAP의 다른 거리는 사전 일이 커서(언어를 겹쳐 1,328줄) 더하지 않음.
  (743차 덧말: 셰이더 원문과 낱말 다섯 모두 고침, 화면으로도 셈 — 743차 줄)
- [x] 다른 언어 화면에서도 한국어로 나가던 앱 글(내려받는 기록·보고 파일, 도면에 넣는 표, 플롯 스탬프, pre·svg 칸) · 「미리보기 없음」 글꼴(741차 — 리드가 정함: 740차 다음 후보 둘; 고치기 전에 셈):
  진짜 시작 길로 명령을 끝까지 돌려 세니 열두 자리(전송 보고서 `.txt`와 「보고서 보기」 `pre`, LAYTRANS `.log`, MASSPROP `.mpr`, DATAEXTRACTION CSV·표, COUNTTABLE 표, 플롯 스탬프의 「모형」·「용지에 맞춤」, XDLIST·TABLESTYLE·MLSTYLE `pre`,
  TABLESTYLE 미리보기 `svg`)가 영어·독일어·일본어·중국어 화면 모두에서 한국어(48 가운데 48) → **고침**(edit 층은 채움 함수 `Fill`을 받고 앱이 `uiFill`을 넘김 — 사전에 이미 있던 틀, 새 열쇠 둘; 한국어 화면은 글자까지 같음).
  결정(12-22 — 480차 (3)을 닫음. 원칙: 앱이 짓는 글은 제품 언어 = 화면 언어로 — AutoCAD 독일어판 도움말도 추출 열을 독일어로 부름(읽음); 도면·파일·도면층 이름·메모·날짜 꼴은 그대로).
  도면·출력에 **그려지는** 글은 도면 글꼴에 있는 글자로 된 낱말만 화면 언어로, 아니면 영어로(`app/drawntext.ts` — 없는 글자는 「?」로 그려짐). 「미리보기 없음」 둘(블록 미리보기 11px·참조 편집 12px)은 `canvasUiFont`로(세 언어 6 틀림),
  문자 스타일 견본의 `sans-serif`는 도면 글꼴 배치가 안 될 때만의 대비라 결함 아님. 처음 보이게 된 값의 오역 58곳 고침.
  고치기 전 두 시험 파일 98 가운데 63 틀림, 고친 뒤 98 통과. 기대를 바꾼 시험은 CHANGELOG 741차 절.
  남은 것(다음 후보): 도면 글꼴에 없는 한자(GB2312 1급 1,315/3,755자·JIS 1수준 289/2,965자)가 「?」로 그려짐 — 글꼴 조각을 더할지 리드 결정(813차 덧말: 풀림 — 기기의 글꼴을 본떠 그림); 중국어 사전의 「참조」 → 「参考」 60곳; 「머리글」 → 「页眉」.
  (742차 덧말: 중국어 둘은 고침 — 742차 줄; 글꼴 조각은 사용자에게 묻는 중)
- [x] 덧그림 캔버스 글의 글꼴·크기 · 「전체 화면」 단추의 눌림(740차 — 리드가 정함: SKP 536차가 찾은 꼴 — 캔버스 2D `font`에 CSS 변수, 남는 시간에 738차 다음 후보 첫째; 고치기 전에 셈):
  덧그림 캔버스의 세 자리가 `font`에 「크기px var(--font, sans-serif)」를 넣었는데, 캔버스는 CSS 전용 꼴이 든 값을 통째로 버려(HTML 표준 canvas `font` 설정 — 읽음; 앱 내장 브라우저 Chrome 156에서도 앞 값 그대로)
  UCS 아이콘 X·Y는 앱 UI 글꼴이 아닌 10px sans-serif, 블록 편집기 「기준점」은 11px 대신 10px, 구속 글은 문자 높이를 따른 10~16px 대신 늘 10px(바탕 칸·자물쇠는 제 크기)로 그려졌다
  (진짜 `CadView` 덧그림에 넣은 값 그대로를 견줘 한국어·일본어·중국어 화면 각 셋 9 + 소스 가드 1 틀림) → **고침**(`app/view.ts canvasUiFont(px)` — CSS 변수 `--font`의 실제 값을 읽어 「크기px 목록」, 화면 언어가 바뀔 때만 다시 읽음).
  `src` 전체 캔버스 `font`·색 값에 다른 CSS 전용 꼴은 없음. 「전체 화면」(FULLSCREEN — 켜고 끄는 명령)은 제목 막대·리본 단추에 켜짐 표시·`aria-pressed`가 없고 `fullscreenchange`를 듣지 않아(진짜 시작 길 — 어긴 것 14)
  → **고침**(`app/ui/shell.ts` — 전체 화면이면 두 단추 켜짐, `fullscreenchange` 하나). 결정(12-21 — 원칙: 켜고 끄는 단추는 지금 상태를 보이고 화면 읽기에도 — 738차와 같음).
  고치기 전 세 시험 파일 35 가운데 15 틀림, 고친 뒤 35 통과. 기대를 바꾼 시험: listeners364 다) document 듣기 달기 5 → 6(앱 한 번 다는 `fullscreenchange`). 바뀐 것은 CHANGELOG 740차 절.
  남은 것(다음 후보 — 코드로 봄, 세지 않음): 블록·참조 편집 미리보기 「미리보기 없음」·문자 스타일 견본은 날 `sans-serif`(다른 언어 화면도 기본 산세리프), 내려받는 기록·보고 파일의 글(739차 첫째).
  (741차 덧말: 둘 다 고침 — 741차 줄; 문자 스타일 견본의 `sans-serif`는 도면 글꼴 배치가 안 될 때만의 대비라 결함 아님)
- [x] 다른 언어 화면에서 번역층이 옮기지 않는 칸의 한국어(739차 — 리드가 정함: IFC 15차 꼴 훑기, 738차 다음 후보 둘째; 고치기 전에 셈):
  327차 「한글 0」 걸음을 영어·독일어로 다시 지나며 번역층이 닿지 않는 칸(SKIP 안 글·`data-*`·입력 칸 값·캔버스 글·내려받기 이름·클립보드)을 세고, 걸음 밖 상자는 진짜 시작 길로 열어 세니 영어·독일어 각 25자리
  (문자 스타일 대화 상자의 앱 글꼴 이름 9·미리보기 견본 「가나다」 1·새 스타일·페이지 설정·도면층 상태·뷰·블록·데이터 추출 표 제목 기본값 9·치수 스타일 비교와 도면 비교 정보의 클립보드·삽입 글 3·
  PUBLISH·DATAEXTRACTION 내려받기 이름 3) + 소스로만 본 5(PLOT 「-배치」·LAYTRANS 「-도면층 매핑.dws」·PASTESPEC 그림 파일 이름 둘·치수 스타일 재지정 이름), 일본어·중국어도 글꼴 이름 9 →
  **고침**(`uiText`·새 `uiFill` — 사전에 이미 있던 틀, 새 틀은 「{0}-게시.pdf」 하나; 한국어 화면은 그대로). 가름: `data-*` 291(화면에 안 나오는 내부 열쇠)·글꼴 `option value` 12(값)·언어 메뉴 「한국어」·
  도면 글·파일 이름·명령 이름은 옮기지 않는 것이 맞음. 근거: 문자 스타일 대화 상자 도움말(읽음 — 미리보기는 견본 글), 견본 「AaBb123」은 검색 요지.
  결정(12-21 — 원칙: 앱이 짓는 이름·견본은 화면 언어 사전으로): 다른 언어 견본 「AaBb123」, 새 뷰·블록·페이지 설정 기본 이름은 사전 낱말 + 번호(331차가 지운 「한글 낱말 + {0}」 틀을 다시 두지 않음 —
  그래서 페이지 설정은 AutoCAD 영어판 「Setup1」이 아닌 「Settings1」). 고치기 전 여섯 시험 파일 16 가운데 8 틀림, 고친 뒤 16 통과. 기대를 바꾼 시험 없음. 바뀐 것은 CHANGELOG 739차 절.
  남은 것(다음 후보 — 코드로 봄, 세지 않음): 내려받는 기록·보고 파일의 글(LAYTRANS 변환 로그·ETRANSMIT 보고서 — 480차 결정 거리), 「전체 화면」 단추의 켜짐 표시(738차 첫째).
  (740차 덧말: 「전체 화면」은 고침 — 740차 줄, 첫째는 남음)
  (741차 덧말: 첫째도 고침 — 741차 줄)
- [x] 리본 「배경색」 눌림 · 상태 막대 주석 축척 토글의 눌림 · 도면 비교 「⚙ 설정」의 열림(738차 — 리드가 정함: 737차 다음 후보 둘과 같은 꼴을 다른 토글에서도; 고치기 전에 셈):
  진짜 시작 길로 세니 저장한 흰 배경으로 시작해도 상태 막대 「배경색」은 눌린 채였다(시작 길 끝 `activate(null)`이 `refreshStatus` — 결함 아님). 리본 「배경색」은 같은 명령인데 흰 배경이어도
  켜짐 표시·`aria-pressed`가 없었고, 상태 막대 「주석 객체 표시」·「주석 축척 변경 시 축척 추가」는 켜짐 표시만 있고 `aria-pressed` null, 도면 비교 막대 「⚙ 설정」은 설정 창을 열어도
  켜짐 표시만 있고 `aria-expanded` null이었다 → **고침**(`app/ui/shell.ts refreshRibbonState` 리본 「배경색」 = 흰 배경일 때 on·`aria-pressed`; `app/annoscale-status.ts` 두 토글 `aria-pressed`;
  `app/compare-ui.ts` 「⚙ 설정」 `aria-expanded`). 다른 상태 막대 토글·휴대폰 칩·대화 상자 탭·색 격자는 이미 상태를 알림, FILL·QTEXT·ISODRAFT·PICKSTYLE은 값을 묻는 명령.
  근거: 405·737차 `aria-pressed`, 263·570차 `aria-expanded`(WCAG 4.1.2 — 새로 읽지 않음). 결정(12-21 — 원칙: 같은 명령의 단추는 어디서든 같은 상태 표시): 리본 「배경색」은 상태 막대와 같이 흰 배경 = 켜짐.
  고치기 전 세 시험 파일 22 가운데 3 틀림(어긴 것 12), 고친 뒤 22 통과. 기대를 바꾼 시험 없음. 바뀐 것은 CHANGELOG 738차 절.
  남은 것(다음 후보 — 코드로 봄, 세지 않음): 「전체 화면」 단추는 전체 화면 중에도 켜짐 표시가 없음, 다른 언어 화면에 남는 한국어.
  (739차 덧말: 둘째는 고침 — 739차 줄(영어·독일어 각 25자리 + 소스 5자리 → 0), 첫째는 남음)
  (740차 덧말: 첫째도 고침 — 740차 줄(전체 화면 중 두 단추 켜짐·`aria-pressed`))
- [x] MASSPROP·REGION 질량 특성의 측량 좌표 · MASSPROP의 UCS · 리본 「선가중치」 눌림(737차 — 리드가 정함: 736차 다음 후보, 이번 주 IFC 10~12차 결함 꼴; 고치기 전에 셈):
  UTM 좌표 (312345.678, 4123456.789)의 12.34 × 5.67 사각형을 MASSPROP으로 재니 면적 「69.9680」(맞는 값 69.9678)·도심 Y 「4123455.3499」(맞는 값 4123459.6240 — 4.27 어긋남)·주 모멘트 I 「225.7765」(실제 값 −225.78,
  맞는 값 187.4490)·J 「6.2002E+08」(맞는 값 887.8657)·방향 [0.0755 0.9971]이었다(REGION ACIS 원은 I −1,429,341, TM 좌표 사각형도 같은 꼴) — 절대 좌표 그린 정리 적분과 10¹⁵끼리 뺀 도심 기준 값.
  셈 중에 MASSPROP이 UCS를 보지 않음(UCS를 옮겨도 WCS 값 — AutoCAD 도움말: 지금 UCS 기준)과 돌린 UCS에서 축에 나란한 모양의 방향이 「[-1.0000 -0.0001]」·「[-0.0000 -1.0000]」(고유 벡터를 작은 두 수의 비로 냄)도 찾음.
  둘째 후보는 상태 막대 토글(앱 전체 값·도면을 바꿀 때 다시 맞춤)·휴대폰 칩·WebGL2 실패(편집기 전체 안내)는 결함 아님, 리본 「선가중치」만 켜짐 표시에 `aria-pressed`가 없었다 → **고침**
  (`edit/geom/massprop.ts` — 고리 기준점에서 적분·첫 고리 기준점으로 옮겨 더함·도심 기준 값 먼저·원점 기준 값은 평행축 정리·고유 벡터는 대각 차가 큰 식·부호는 큰 성분 +;
  `app/commands.ts massGroups(ents, ucs)` — 고리·REGION 곡선을 UCS 좌표로, MASSPROP은 `currentUcs`, 방향 성분 `zeroish`; `app/ui/shell.ts refreshRibbonState` 리본 「선가중치」 `aria-pressed`).
  근거: AutoCAD 도움말 MASSPROP(읽음 — UCS XY 평면의 영역은 경계 상자·도심이 그 평면의 2D 값, 주 모멘트는 도심 기준; 「지금 UCS 기준」·UCS 축 둘레 관성 모멘트는 검색 요지), 405차 상태 막대 aria-pressed(WCAG 4.1.2).
  결정(12-21 — 원칙: 같은 모양은 어디에 두어도 같은 보고 글): 주 방향 부호는 큰 성분이 +(AutoCAD 부호 규칙은 찾지 못함). 고치기 전 세 시험 파일 36 가운데 6 틀림, 고친 뒤 36 통과. 기대를 바꾼 시험 없음.
  바뀐 것은 CHANGELOG 737차 절. 남은 것(다음 후보 — 코드로 봄, 세지 않음): 저장한 흰 배경으로 시작하면 시작 화면 상태 막대 「배경색」이 눌리지 않은 채, 리본 「배경색」에 켜짐 표시 없음.
  (738차 덧말: 첫째는 결함 아님 — 시작 길 끝 `activate(null)`이 상태 막대를 다시 맞춤(진짜 시작 길로 셈), 둘째는 고침 — 738차 줄)
- [x] 측량 좌표의 넓이 · 735차 다음 후보 셋(블록 기준점·편집 결과의 길이 0 형식 배열·해치 무늬 선의 빈 대시)(736차 — 리드가 정함, 고치기 전에 셈):
  734차 다음 후보 ⓐ(큰 좌표·넓이를 실제 App으로 견주는 가드)를 세우니 측량 좌표 「1234567.8910」은 특성 팔레트 칸·LIST·ID·상태 막대 모두 같았으나, UTM 좌표 (312345.678, 4123456.789)의
  12.34 × 5.67 사각형 넓이가 특성 팔레트·정보 카드·LIST·AREA(명령행·카드·도면 표시) 여섯 자리 모두 「69.9680」(원점의 같은 사각형은 「69.9678」) — 넓이 셈이 절대 좌표를 그대로 곱해
  곱(10¹²)의 끝자리 오차가 넷째 자리까지 왔다(넓이 필드·해치 넓이도). 힙은 블록마다 기준점 (0, 0, 0) 제 점, 실선 무늬 선마다 빈 대시, 깊은 사본(특성 고치기·복사)마다 길이 0 `Float64Array`(200B),
  옮기기 결과마다 빈 무늬 선·씨앗점·대시·`attribs`·매듭 새 배열 → **고침**(`app/inquiry.ts polyArea·ringArea`, `edit/geom/curve.ts pathSignedArea`, `edit/field/evaluate.ts` — 첫 점을 원점으로 옮겨 곱함;
  `core/clone.ts` 길이 0 `Float64Array` → `EMPTY_F64`, DXF·DWG 리더의 블록 기준점 `SHARED_ORIGIN`·빈 대시 `shareEmpty`, 옮기기 결과 `shareEmpty`, `new Float64Array(0)` 편집 14곳·리더 4곳 → `EMPTY_F64`).
  조정점 스플라인 깊은 사본 937 → 737B·DXF 맞춤점 스플라인 784 → 585B, 해치 읽기 916 → 903B·옮기기 794 → 730B, 블록 참조 옮기기 534 → 510B, 블록 하나 2,127 → 2,032B(DWG 1,980 → 1,884B).
  네 합성 파일의 다시 쓴 DXF·DWG와 장면 지문이 전과 같다. 근거: 735차 결정(편집은 늘 사본을 고친다 — 제자리 고침 `grep`), 96차·SKP 530차, 2026-11-02 사용자 원칙.
  결정(12-21 — 원칙: 넓이는 옮겨도 같다 — 같은 모양을 원점에서 잰 값이 맞는 값; AutoCAD 셈은 찾지 않음). 고치기 전 네 시험 파일 35 가운데 7 틀림, 고친 뒤 35 통과. 기대를 바꾼 시험 없음.
  바뀐 것은 CHANGELOG 736차 절. 남은 것(다음 후보): MASSPROP·REGION 넓이(관성 모멘트가 원점 기준 — 그대로), 깊은 사본·옮기기 결과의 `{ aci }` 색·축척 (1, 1, 1), 무늬 선 기준점 (0, 0).
  (737차 덧말: MASSPROP·REGION 질량 특성의 측량 좌표 고침 — 고리 기준점 적분과 평행축 정리, 737차 줄)
- [x] 큰 도면의 문서 힙 — 객체마다 새로 만들던 같은 값·빈 목록을 함께 쓰는 얼린 값 하나로(735차 — 리드가 정함, SKP 530차 꼴, 고치기 전에 셈):
  합성 도면 종류별 3만 개를 재니(Node 힙) 색 번호 색(ByLayer만 함께 썼다)·스플라인 법선 Z축·DWG 지시선 가로 방향·오프셋이 객체마다 제 객체였고, 속성 없는 블록 참조·단색 해치·씨앗점 없는 해치·
  매듭 없는 스플라인이 객체마다 빈 배열, 조정점 스플라인의 맞춤점(DXF 맞춤점 스플라인의 조정점)이 객체마다 길이 0 `Float64Array`(Node 200B)였다. 메인으로 보낼 때도 얼린 배열·형식 배열은 객체마다 새로 되살렸다 → **고침**
  (`core/model.ts` 색 번호 색 표·`SHARED_EMPTY_LIST`·`SHARED_ORIGIN`·`shareZAxis`, `core/f64pool.ts` `EMPTY_F64`, DXF·DWG 리더, `worker/codec.ts` `T_SHARED`).
  조정점 스플라인 하나 923 → 623B(메인 960 → 661B), DWG 지시선 702 → 414B, 해치 967 → 916B, 블록 참조 805 → 782B; 정점 섞음 30만 개 도면 워커 문서 171 → 162MiB·메인 180 → 171MiB(기본 섞음 50만 개는 −2%).
  네 합성 파일의 다시 쓴 DXF·DWG와 장면 지문이 전과 같다. 근거: SKP 530차(함께 쓰는 빈 배열), 96차(얼린 공유 점), 2026-11-02 사용자 원칙(같은 기기에서 더 큰 도면).
  결정(12-21 — 원칙: 편집은 늘 사본을 고친다): 함께 쓰는 값은 얼려 고치려 하면 오류, 메인은 한 묶음 안에서 얼리지 않은 사본 하나를 함께 씀, -0·트루컬러·색상표 이름은 제 값.
  고치기 전 두 시험 파일 25 가운데 6 틀림, 고친 뒤 25 통과. 기대를 바꾼 시험 하나(`unused456` 표의 `Z_AXIS` — 이제 씀). 바뀐 것과 734차 다음 후보 ⓑ 셈(꺾기 반지름 0만 그림 0 — 고치지 않음)은 CHANGELOG 735차 절.
  남은 것(다음 후보): 블록 기준점 (0, 0, 0)(블록 하나 Node 2.2KB)·편집 결과의 길이 0 형식 배열(`new Float64Array(0)` 11곳)·해치 무늬 선의 빈 `dashes`.
  (736차 덧말: 남은 셋 모두 고침 — 블록 하나 2,127 → 2,032B, 깊은 사본의 길이 0 형식 배열도 `EMPTY_F64`, 실선 무늬 선의 빈 대시 공유. 736차 줄)
- [x] 733차 다음 후보 ⓐ·ⓑ·ⓒ와 이번 주 다른 앱에서 고친 결함 꼴 하나(같은 값이 자리마다 다른 수 꼴)를 셈(734차 — 리드가 정함, 고치기 전에 셈):
  ⓑ 그림을 지을 수 없어 정의점으로 간단히 그린 치수(종류 7 — 이름 없음·없는 블록·비어 있는 블록)를 저장하면 빈 그림 블록인데 저장 전 확인에 줄이 없던 것(진짜 App QSAVE가 묻지 않고 내려받음, 저장 뒤 「참고: 없는 블록…」만),
  ⓒ `?open=`·「주소로 열기」로 받는 100MB 넘는 도면에만 파일 고르기·공유 받기의 큰 파일 알림이 없던 것, ⓐ 버전 변환 쪽에 편집기에서 불러 둔 SHX로 DXF 쉐이프 번호를 찾는다는 안내가 없던 것 → **고침**
  (ⓑ `io/dimblock.ts` — 세어 새 경고 `entity.dimension_unbuilt`(「바뀜」 — `app/saveloss.ts`), 빈 블록 정의를 쓰기 앞에서 만들어 `block.missing`으로 다시 알리지 않음, 쓰기 결과는 그대로;
  ⓒ `app/ui/shell.ts` `openUrl` — Content-Length가 100MB를 넘으면 받기 전에, gzip처럼 받은 뒤에야 알면 열기 전에 `bigFileNote`; ⓐ `dwg-version-converter/index.html` 한 문단, 사전 넷).
  수 꼴: 특성 팔레트 길이 칸·LIST·상태 막대·측정이 모두 `formatLength` 한 곳(코드로 봄 — 실제 App으로 견주지는 않음, 다음 후보).
  근거: 저장 전 확인 규칙(728~731차 — 쓰기가 실제로 바꾸는 것은 모두 묻는다), ezdxf 「Tutorial for Linear Dimensions」(AutoCAD는 치수 블록의 그림만 보인다 — 732차에 읽음), 733차 결정(같은 파일은 여는 길마다 같은 결과).
  결정(12-21 — 원칙: 저장 전 확인은 쓰기가 실제로 바꾸는 것을 모두 묻는다 · 같은 일은 한 번 알린다): 지을 수 없는 치수의 쓰기는 731차대로 빈 블록, 알림만 저장 전 확인 「바뀜」으로.
  고치기 전 `savekeep715`·`save-confirm`·`openurl` 596 가운데 26 틀림, 고친 뒤 596 통과. 기대를 바꾼 시험 하나(731차 ② 가드 — `block.missing` → 새 코드). 바뀐 동작은 CHANGELOG 734차 절.
  (735차 덧말: 위험 첫 줄의 호 길이·꺾기 반지름 치수를 셈 — 호 길이는 퇴화 입력에서도 그림이 있고, 꺾기 반지름은 반지름 0일 때만 그림 0이라 R2000 「바뀜」 두 줄에 함께 센다 — 둘 다 사실이라 둠)
- [x] 732차 다음 후보 ⓐ·ⓑ·ⓒ와 이번 주 다른 앱에서 고친 결함 꼴 셋(여는 길의 크기 거절·공유 받기 여러 파일·멈춘 해석 워커의 알림)을 셈(733차 — 리드가 정함, 고치기 전에 셈):
  홈 화면 앱 공유 받기만 60MB보다 큰 도면을 담지 않고 「공유한 파일이 60MB보다 커서 받지 못했습니다. 파일 열기로 여십시오.」라 하던 것(다른 여는 길은 크기로 막지 않음),
  블록 없는 치수 가운데 생성기가 그리지 못해 정의점으로 간단히 그린 것(종류 7)에도 「(저장하면 이 그림으로 블록을 지어 넣습니다)」라 하던 것(쓰기는 빈 블록), 셀 자료로 지어 그린 표에 그리기 알림이 없던 것 → **고침**
  (`tools/sw-template.js` — 60MB 넘는 것은 받은 파일(Blob) 그대로 담고 한 파일 실패에도 나머지는 담음; `app/recent.ts` 갈래 `file`·`app/ui/shell.ts` `readRecent` — 파일 고르기처럼 큰 파일 알림·메모리 알림, 읽은 뒤 기록 지움;
  `render/build.ts` — 알림을 지은 뒤에 고름, 새 `dimension.simple`·`table.generated` 사전 넷). 여러 파일 공유(421차부터 모두 엶)·멈춘 워커 알림(「도면을 읽던 작업이 멈췄습니다」 + 메모리 안내)은 결함 아님.
  근거: 2026-11-02 사용자 원칙(크기로 거절하지 않고 못 잡으면 메모리 부족으로 알림 — SKP 527·STEP 530차도 공유 받기의 크기 거절을 걷음), MDN 「The structured clone algorithm」(`Blob`·`File`을 복제할 수 있다) 읽음.
  결정(12-21 — 원칙: 크기로 거절하지 않는다 · 같은 파일은 여는 길마다 같은 결과): 최근 문서는 그대로 60MB까지만 남긴다(공유 받은 큰 파일은 연 뒤 지움); 지을 수 없는 치수의 쓰기는 731차대로 빈 블록.
  고치기 전 `sw`·`standalone421`·`savekeep715`·`i18n-readwarn316`·`build-repro446` 570 가운데 10 틀림, 고친 뒤 570 통과. 기대를 바꾼 시험 다섯(60MB 거절 둘·알림 표·허용 줄·기다림 줄 표). 바뀐 동작은 CHANGELOG 733차 절.
  (734차 덧말: 다음 후보 ⓐ 버전 변환 쪽 SHX 안내·ⓑ 지을 수 없는 치수의 저장 전 확인·ⓒ 주소로 받는 큰 파일 알림 모두 고침 — 734차 줄)
- [x] 731차 다음 후보 ⓐ·ⓑ와 731차가 코드로 본 버전 변환의 SHX를 셈(732차 — 리드가 정함, 고치기 전에 셈): ⓐ DWG 버전 변환이 엔진에 SHX를 넣지 않아(PDF 변환은 보관 SHX를 넣는다) 편집기에서 SHX를 불러 두었어도
  이름만 있는 쉐이프를 DWG로 바꾸면 늘 빠지던 것, ⓑ 블록은 있으나 비어 있는 치수를 화면은 치수 스타일대로 지어 그리는데 쓰기는 열한 판 모두 빈 블록 그대로 쓰던 것(AutoCAD에서 보이지 않음)과
  그리기 알림 「(저장한 파일에는 블록을 넣지 않습니다)」가 731차부터 틀린 글이던 것, ⓒ 그림 블록이 없거나 비어 있는 표를 셀 자료가 있어도 화면이 그리지 않고 이름 없는 표는 저장에서 빼던 것 → **고침**
  (ⓐ `convert/fonts.ts` `StoredShx` — PDF 변환과 같은 한 곳, `convert/queue.ts` `ConvertQueue`가 처음 파일 앞에 넣고 워커를 끄면 다시; ⓑ `io/dimblock.ts` — 그 치수만 가리키는 빈 익명 블록은 채우고
  다른 객체도 가리키면 새 *Dn, 알림 글 「(저장하면 이 그림으로 블록을 지어 넣습니다)」 사전 넷; ⓒ `edit/table/build.ts` `tablePicture` — 표 만들기와 같은 그림을 `render/build.ts`와 `io/dimblock.ts`(새 이름 *Tn)가 같이 씀).
  근거: ezdxf 「Tutorial for Linear Dimensions」(AutoCAD는 치수선 모양이 든 익명 블록이 있어야 보인다) 읽음, DXF 참조 「TABLE」(2 블록 이름 *T — 730차에 읽음).
  결정(12-21 — 원칙: 끝까지 볼 길이 있어야 한다 · 같은 도형은 화면·저장 길마다 같게 · 731차 치수 규칙과 한 곳): 행·열이 없는 표는 지을 수 없어 730차대로 빼고 묻는다; 지어 그린 표의 그리기 알림은 다음 후보.
  고치기 전 `savekeep715`·`convert/worker`·`clearabort674`·`prestagecancel679`·`i18n-readwarn316` 551 가운데 49 틀림, 고친 뒤 551 통과. 행·열이 있는 표본 「그림 블록 없는 표」를 행·열 없는 표로 바꾼 시험 셋(728·729·730차 표). 바뀐 동작은 CHANGELOG 732차 절.
  (733차 덧말: 다음 후보 ⓐ 지어 그린 표의 그리기 알림·ⓑ 간단히 그린 치수에도 나오던 「저장하면 … 지어 넣습니다」는 고침 — 733차 줄; ⓒ 버전 변환 쪽 SHX 안내는 남음)
- [x] 730차 다음 후보 ⓐ·ⓑ·ⓒ·ⓓ를 셈(731차 — 리드가 정함, 고치기 전에 셈): ⓐ 이름만 있는 쉐이프(DXF에서 읽음)를 DWG 세 판 모두 번호 0으로 써 이름을 잃고(SHX를 불러와 둬도) 저장 전 확인에 줄이 없던 것,
  ⓑ 그림 블록 이름이 없는 치수를 DXF는 *D1 빈 블록으로, DWG는 블록 이름 빈칸(블록 핸들 0)으로 쓰던 것(화면은 치수 스타일대로 지어 그림), ⓓ 비 1 초과·1E-6 미만 타원을 DXF는 축을 바꾸거나 1E-6으로 쓰는데 DWG는 읽은 비 그대로 쓰던 것 → **고침**
  (ⓐ `io/dwg/writer/context.ts` `planEntity`·`shapeByName` — 불러온 SHX에서 찾은 번호·그 쉐이프 파일 스타일로, 못 찾으면 빼고 새 줄 「쉐이프 파일(SHX)에서 쉐이프 번호를 찾지 못해 SHAPE를 쓰지 않았습니다.」 사전 넷;
  ⓑ `io/dimblock.ts` `dimBlocksForWrite` — 두 쓰기가 화면과 같은 생성기로 *Dn 블록·없는 화살촉 블록·정의점 도면층을 지음, 없는 블록 이름이면 그 이름으로; ⓓ `io/mlexplode.ts` `ellipseForWrite` — DXF 규칙을 한 곳으로, 비 1 초과 온 타원은 0~2π).
  ⓒ 그림 블록 이름이 없는 표는 화면도 그리지 않아 730차 결정(빼고 묻는다) 그대로 — 다음 후보.
  근거: FME 「AutoCAD DWG/DXF Writer — Shapes」(DWG로 쓸 때 쉐이프 파일에서 번호를 찾는다)·ezdxf 「DIMENSION」(AutoCAD는 치수 그림 블록이 없으면 DXF를 열지 않는다) 읽음, ObjectARX 「AcDbEllipse」(radiusRatio 1E-6~1.0, 730차).
  결정(12-21 — 원칙: DWG는 AutoCAD 동작이 기준 · 같은 도형은 저장 길마다 같게): 1E-6 아래 비는 빼지 않고 1E-6으로(보이는 모양이 같다 — DXF가 처음부터 그렇게 썼다).
  고치기 전 `savekeep715.test.ts`·`save-confirm.test.ts` 488 가운데 64 틀림, 고친 뒤 488 통과. 블록 이름 없는 표본 치수에 블록이 생겨 기대를 바꾼 시험 넷(R2000의 블록 없는 호 치수는 이제 빠지지 않고 블록 참조로). 바뀐 동작은 CHANGELOG 731차 절.
  (732차 덧말: ⓒ 그림 블록 이름이 없는 표는 셀 자료로 표 만들기와 같은 그림을 지어 화면에 그리고 저장함 — 732차 줄; 비어 있는 치수 블록·버전 변환의 SHX도 732차에 고침)
- [x] 729차 다음 후보 ⓐ·ⓑ·ⓒ를 셈(730차 — 리드가 정함, 같은 도형을 저장 길마다 다르게 다루는 어긋남, 고치기 전에 셈): DXF 쓰기는 모양이 잘못된 객체(축·비 0 타원, 차수 0·점 없는 스플라인,
  점 하나 지시선, 빈 메시)·이름도 번호도 모르는 쉐이프·정의 없는 이미지·밑그림을 「…쓰지 않았습니다」로 빼는데 DWG 쓰기는 다섯 판 모두 그대로(정의 핸들 0·쉐이프 번호 0 — 차수 0 스플라인은 이 앱도 다시 읽지 못함) 묻지 않고 쓰던 것,
  그림 블록 이름이 없는 표를 R2000 DWG는 「삽입으로 썼습니다」와 「뺐습니다」 두 줄로, R2004 뒤 DWG는 일반 줄로 빼고 DXF R2004 뒤는 블록 핸들 0으로 쓰던 것 → **고침**
  (`io/mlexplode.ts` `unwritable` — 두 쓰기가 함께 쓰는 판단 한 곳, `io/dwg/writer/context.ts` `planEntity`·`io/dxf/wconvert.ts` `convertOnce`가 부름; 같은 경고·같은 저장 전 확인 줄 하나, 표 R2004 뒤 새 글 사전 넷).
  근거: Autodesk 「About Detaching Raster Images」(이미지를 떼면 모든 인스턴스를 지움)·ObjectARX 「AcDbEllipse」(radiusRatio 1E-6~1.0)·DXF 참조 「TABLE」(2 블록 이름·343 블록 레코드 하드 포인터) 읽음.
  결정(12-21 — 원칙: 같은 도형은 저장 길마다 같게 · DWG는 AutoCAD 동작이 기준): 위 종류는 모든 판·형식에서 빼고 묻는다(그림 블록 이름이 없는 표의 그림을 셀로 짓는 것은 다음 후보).
  고치기 전 `savekeep715.test.ts`·`save-confirm.test.ts` 401 가운데 65 틀림, 고친 뒤 401 통과. 바뀐 동작은 CHANGELOG 730차 절.
  (731차 덧말: 다음 후보 ⓐ 이름만 있는 쉐이프·ⓑ 그림 블록 이름이 없는 치수·ⓓ 범위 밖 비의 타원 **고침** — 731차 줄; ⓒ 표는 화면도 그리지 않아 그대로)
  (732차 덧말: 그림 블록 이름이 없는 표는 셀 자료로 그림을 지어 화면에 그리고 저장함 — 빼는 것은 행·열이 없는 표만, 732차 줄)
- [x] 728차 다음 후보 ⓐ·ⓑ·ⓒ를 셈(729차 — 리드가 정함, 고치기 전에 셈): ① DWG 쓰기가 판별 손실을 쓰기 전에 세어, 계획이 통째로 빼는 그림·와이어 없는 ACIS·그림 없는 모르는 객체·그림 블록 없는 표의
  투명도를 R2000에서 「객체는 남습니다」에 한 번 더 세던 것(여섯 종류) → **고침**(`io/dwg/writer/context.ts` `gone()` — 계획·도형 쓰기 뒤 통째로 쓰지 않은 문서 객체를 `io/verloss.ts`에 넘김, DXF 728차와 같은 한 곳).
  ② 728차가 본 「R2000 DWG에서 정의 없는 이미지가 다시 읽으면 없음」은 그 표본의 칸 이름이 모델과 달라 DWG 쓰기가 쓰다 실패한 것 — 바른 칸이면 DWG는 모든 판에서 그대로 쓰고 다시 읽어도 남는다.
  드러난 것: 쓰다 실패해 뺀 도형(`dwg.write_entity_failed`)이 모든 DWG 판에서 저장 전 확인에 없고 저장 뒤 「참고:」로만 적히던 것 → **고침**(`app/saveloss.ts`).
  ③ 놓을 수 없는 원호 정렬 문자를 뺄 때(`arctext.dropped`) DWG·DXF 모든 판에서 묻지 않고 「참고:」로만 적고, R2000·R12는 그 값을 「객체는 남습니다」로 묻던 것 → **고침**(`app/saveloss.ts`, `io/arctext.ts` `gone`).
  근거: 코드로 보고 셈(728차 결정 「같은 셈은 한 곳」·717차 「확인받은 것은 저장 뒤 다시 적지 않는다」 그대로 — 새 판단 없음).
  고치기 전 `savekeep715.test.ts`·`save-confirm.test.ts` 238 가운데 23 틀림, 고친 뒤 238 통과. 바뀐 동작은 CHANGELOG 729차 절.
  (730차 덧말: 다음 후보 ⓐ 정의 없는 이미지·ⓑ 축 0 타원·이름도 번호도 모르는 쉐이프·ⓒ 그림 블록 이름이 없는 표 **고침** — DWG도 DXF처럼 빼고 같은 줄 하나로 묻는다; ②의 「바른 칸이면 DWG는 그대로 쓴다」는 정의가 있는 이미지만 — 730차 줄)
- [x] 727차 다음 후보 ⓑ와 저장하는 여러 길을 셈(728차 — 리드가 정함, 고치기 전에 셈): ① 저장 전 확인의 R12 「통째로 빼는 종류」가 쓰기 경고를 손으로 옮긴 표라, 그림·와이어 없는 ACIS·모르는 객체,
  이름 모르는 쉐이프, 모양이 잘못된 객체, 그림 블록 없는 표, (R2000) 정의 없는 이미지, R12에서 뺀 둘째 배치 객체의 값을 「객체는 남습니다」에 한 번 더 세던 것(R12·R2000 DXF 열일곱 경우) → **고침**
  (`io/dxf/wcontext.ts` `gone` — DXF 쓰기가 실제로 뺀 것을 `io/verloss.ts`에 넘기고 `R12_DROPPED` 지움; 빠지는데 확인에 안 뜨는 종류는 없음 — 코드로 봄).
  ② 스크립트·FILEDIA 0의 SAVEAS가 대화상자를 띄워 스크립트가 멈추고 뒤 줄을 명령으로 읽던 것 → **고침**(`app/save.ts` `saveAsCommandLine` — 현재 형식 줄·형식·DXF 버전(이진 B)·이름, 쓰기·확인은 상자와 같은 길).
  ③ 자동 저장본이 연 파일 형식(다른 이름으로 저장한 뒤에도 — R12 DXF를 DWG 2018로 저장해도 R12 DXF라 구성선·해치가 빠짐)·텍스트·옛 *Active 뷰로 쓰여 QSAVE와 바이트가 다르던 것 → **고침**(`app/autosave.ts` — `quickSaveTarget`·이진·뷰 맞추기).
  근거: Autodesk 「SAVEAS Command Prompts」(AutoCAD LT 2018) 읽음, 프롬프트 글·차례와 .sv$ 꼴은 검색 요지. 결정 둘(2026-12-17 — 원칙: 쓰기에 없는 칸은 묻지 않는다 · 자동 저장본은 QSAVE와 같은 바이트).
  고치기 전 `savekeep715.test.ts`·`save-confirm.test.ts` 206 가운데 21 틀림, 고친 뒤 206 통과. 바뀐 동작은 CHANGELOG 728차 절.
  (729차 덧말: 다음 후보 ⓐ DWG 값 셈 **고침** — 도형을 쓴 뒤 쓰기가 실제로 뺀 것으로; ⓑ 정의 없는 이미지는 표본 칸 이름 탓(쓰다 실패) — 쓰다 실패한 도형을 저장 전 확인에 **고침**; ⓒ 원호 정렬 문자 뺌 **고침** — 729차 줄)
- [x] 725차 다음 후보 ⓒ·726차 다음 후보 ⓐ를 셈(727차 — 리드가 정함, 고치기 전에 셈): ① AutoCAD가 쓴 R2004·R2000 DXF를 같은 판 DXF로 고치지 않고 저장해도 다중 지시선을 나누고 나선·메시·밑그림·
  (R2000) 호 길이/꺾기 반지름 치수·표를 바꾸거나 빼며 프록시 그림을 버리고 물었던 것(DXF 리더가 모델로 읽는 그 종류의 원본 태그를 남기지 않았다 — 코드로 봄) → **고침**(`io/dxf/rawkeep.ts` — 그 판보다 새 종류만
  원본 태그와 그림(92·310)을 남기고, 같은 판·고치지 않았으면(지문 — 모델 값 + 공통 칸·핸들) 그대로 쓰며 그 스타일·정의도 둠, 저장 전 확인에 묻지 않음 — DWG 725·726차의 같은 판 원본 본문과 같은 판단).
  ② 저장 전 확인이 통째로 빼는 도형(R2000의 밑그림, R12에 없는 종류)의 트루컬러·투명도·선가중치·선종류 축척을 「객체는 남습니다」 값 줄에 한 번 더 세던 것 → **고침**(`io/verloss.ts` `dropsWhole`).
  ③ 725차 ⓓ(R2004 표가 AutoCAD 2004에서 보이는지): 표를 콕 집은 글을 찾지 못함(검색 둘·읽기 하나) — 결정(2026-12-17 — 원칙: 그 형식을 쓰는 판 가운데 그 종류를 아는 판(AutoCAD 2005·2006)에서 그대로 보이면 바꾸지 않는다).
  근거: DXF 참조서 「Common Group Codes for Entities」(92·310 프록시 그림)·ezdxf 「MultiLeader」(필요 판 R2000)·「About Working with Drawings in Earlier Versions」(AutoCAD 2016) 읽음. 판단은 725차 결정 그대로.
  고치기 전 `savekeep715.test.ts`·`save-confirm.test.ts` 182 가운데 11 틀림, 고친 뒤 182 통과. 바뀐 동작은 CHANGELOG 727차 절.
  (728차 덧말: 다음 후보 ⓑ(손으로 옮긴 R12 「통째로 빼는 종류」 표) **고침** — DXF 쓰기가 실제로 뺀 것으로 셈 — 728차 줄)
- [x] 725차 다음 후보 ⓐ를 셈(726차 — 리드가 정함, 725차 결정으로 나머지 넷을 맞춤, 고치기 전에 판마다 셈): DWG 쓰기가 R2004·R2000 DWG에 나선·메시·PDF/DWF/DGN 밑그림과 정의를, R2000 DWG에 호 길이·꺾기 반지름 치수를
  그대로 써서(프록시 그림 없이 — 옛 AutoCAD·다른 프로그램에서 보이지 않음) DXF(스플라인·폴리페이스 메시·뺌·치수 그림 블록 참조)와 다르던 것 → **고침**(`io/dwg/writer/context.ts` `olderForm` — DXF와 같은 꼴·같은 경고,
  같은 판 원본 본문은 그대로; `io/mlexplode.ts` `meshPolyface`·`blockInsert` 공용; `io/verloss.ts` 나선·밑그림 정의 셈을 DWG에도). 같은 셈에서 DXF 2004·2000이 DWF·DGN 정의를 조용히 빼던 것 → 저장 전 확인에 셈.
  근거: Autodesk 「About Helixes」·「About Creating Meshes」(+ AutoCAD 2010 안내서 사본)·「About Publishing, Saving, and ETransmitting Drawings Containing Underlays」·「About Converting to Previous Drawing File Formats」 읽음,
  나선 R2007·치수 R2004 형식부터는 검색 요지. 판단은 725차 결정(2026-12-17 — 리드 검토, 원칙: 프록시 그림을 쓸 수 없으면 옛 판에서 보이는 꼴을 지킨다).
  고치기 전 `savekeep715.test.ts`·`save-confirm.test.ts` 170 가운데 9 틀림, 고친 뒤 170 통과(R2000 DWG 호 길이 치수·R2004 DWG PDF 밑그림을 보던 시험 넷은 기대를 바꿈). 바뀐 동작은 CHANGELOG 726차 절.
  (727차 덧말: 다음 후보 ⓐ(빼는 밑그림의 트루컬러를 「값」으로도 셈) **고침** — 통째로 빼는 도형의 값은 세지 않음; DXF도 같은 판 원본 태그는 그대로 — 727차 줄)
- [x] 724차 다음 후보 ⓐ를 셈(725차 — 리드가 정함, 같은 길로 「그 판에 없는 종류」를 판마다 훑음, 고치기 전에 셈): DWG 쓰기가 R2004·R2000 DWG에 다중 지시선·그 스타일과 R2000 DWG에 표·테이블 스타일을
  그대로 써서(프록시 그림 없이 — 옛 AutoCAD·다른 프로그램에서 사라짐) R2004·R2000 DXF(나누고 블록 참조로)와 다르던 것 → **고침**(`io/dwg/writer/context.ts` — DXF와 같은 분해·블록 참조·스타일 빼기,
  같은 판 원본 본문은 그대로; `io/verloss.ts`). 같은 셈에서 DXF로 나눈 다중 지시선이 블록 내용·문자 스타일을 잃던 것 → **고침**(`io/mlexplode.ts` `mleaderNames` — 두 쓰기가 함께 쓰는 분해 함수).
  근거: Autodesk 「About Working with Drawings in Earlier Versions」·cad nauseam 「Dealing with blacked-out leader plots in older AutoCAD」·ACadSharp 표본 `save_samples.lsp` 읽음 — AutoCAD는 그림과 함께 그대로 쓴다.
  결정(2026-12-17 — 리드 검토, 원칙: 프록시 그림을 쓸 수 없으면 옛 판에서 보이는 꼴을 지킨다 — 보이는 결과가 AutoCAD SAVEAS에 가깝다). 처음 안(DXF를 그대로 쓰기로)은 이 원칙으로 버림.
  고치기 전 `savekeep715.test.ts`·`save-confirm.test.ts`·`dwgsave126.test.ts` 등 일곱 파일 242 가운데 13 틀림, 고친 뒤 242 통과(R2000 DWG 표를 보던 시험은 R2004로). 바뀐 동작은 CHANGELOG 725차 절.
  같은 길로 셈만 한 것(나선·메시·PDF 언더레이·호 길이/꺾기 반지름 치수 — DWG·DXF가 아직 다름)과 프록시 그림은 CHANGELOG 725차 「다음 후보」.
  (726차 덧말: 셈만 한 넷 **고침** — DWG도 DXF처럼 스플라인·폴리페이스 메시·뺌·치수 그림 블록 참조, DWF·DGN 밑그림도 — 726차 줄)
  (727차 덧말: 다음 후보 ⓒ(같은 판 DXF의 다중 지시선) **고침** — DXF도 같은 판·고치지 않은 원본 태그와 프록시 그림을 그대로; ⓓ(R2004 표)는 근거를 찾지 못해 결정으로 둠 — 727차 줄)
- [x] 723차 다음 후보 셋을 셈(724차 — 리드가 정함, 고치기 전에 셈): ① R2004·R2000 DWG 리더가 이름 밖의 글(도면 변수 사전 값·사전 항목 이름·그룹·확장 자료·설명·페이지 설정 이름·머리말 글 변수 …)의
  `\U+XXXX`를 풀지 않아, 한 코드 페이지에 다 들지 않는 글(한글+태국 글자)이나 다른 프로그램이 `\U+`로 쓴 파일이 그 글 그대로 보이던 것 → **고침**(`io/dwg/bitstream.ts` `plain` — 머리말·도형이 아닌 객체의 글과
  확장 자료 글을 DXF 리더처럼 푼다, 도형의 문자 내용은 그대로; LibreDWG 매뉴얼 「strings」·Autodesk 「About Working with Drawings in Earlier Versions」 읽음, 결정(2026-12-17 — 원칙: DWG는 AutoCAD 동작이 기준)).
  ② R2000 DWG로 저장할 때 그 판 머리말에 없는 $PROJECTNAME의 한글로 ANSI_949를 고르고 알리던 것 → **고침**(`io/dwg/writer/context.ts` `chooseCodepage` — 그 판에 쓰는 머리말 변수만).
  ③ 새 도면을 R2004·R2000 DXF로 저장하면 「참고: 쓰지 않는 객체를 가리키는 사전 항목을 뺐습니다.」(ACAD_MLEADERSTYLE·ACAD_TABLESTYLE의 Standard)가 나오던 것 → **고침**
  (`io/dxf/wcontext.ts` — 그 판에 없는 종류의 객체를 가리키는 항목은 조용히 빼고, `io/verloss.ts`가 Standard 아닌 표 스타일을 R2000 DXF의 「이 형식·버전에 없는 객체」로 센다).
  고치기 전 `savekeep715.test.ts`·`save-confirm.test.ts` 147 가운데 10 틀림, 고친 뒤 147 통과. 바뀐 동작은 CHANGELOG 724차 절. 다음 후보(724차): 아래 CHANGELOG 724차 「다음 후보」.
  (725차 덧말: 다음 후보 ⓐ **고침** — DWG도 R2004·R2000에서 다중 지시선을 나누고 R2000에서 표를 블록 참조로 쓰며 그 스타일을 DXF처럼 뺀다; ③의 표 스타일 셈은 DWG R2000에도 — 725차 줄)
- [x] 722차 다음 후보 둘을 셈(723차 — 리드가 정함, 같은 꼴의 다른 글도 함께, 고치기 전에 셈): ① R2004·R2000 DWG로 저장할 때 코드 페이지 고르기가 이름·글·일부 원본 태그만 보아,
  한글이 도면 변수 사전 값·그룹 이름과 설명·사전 항목 이름·확장 자료(하이퍼링크)·선종류와 블록 설명·머리말 글 변수·치수 접미사·페이지 설정 이름에만 있으면 `\U+XXXX`로 쓰고 다시 열어도 그 글 그대로이던 것
  → **고침**(`io/dwg/writer/context.ts` `chooseCodepage` — 쓰는 모든 문자열을 보고 앞 40만 자 한도를 뺌; Autodesk 「DWGCODEPAGE」·ezdxf 「DXF File Encoding」 읽음,
  결정(2026-12-17 — 원칙: DWG는 AutoCAD 동작이 기준 — AutoCAD는 한 코드 페이지로 모든 문자열을 쓴다)). ② 이름 있는 객체 사전이 없는 도면(R12 DXF로 연 것)에서 바꾼 도면 변수(`memoVars`)가
  어느 판으로 저장해도 쓰이지 않고 저장 전 확인에도 없던 것 → **고침**(`io/verloss.ts` `memoVarsForWrite` — R13 뒤 판은 도면 변수 사전으로, R12는 「이 형식·버전에 없는 도면 변수」에 이름으로).
  고치기 전 `savekeep715.test.ts`·`openitems701.test.ts` 128 가운데 14 틀림, 고친 뒤 128 통과. 바뀐 동작은 CHANGELOG 723차 절. 다음 후보(723차): 아래 CHANGELOG 723차 「다음 후보」.
  (724차 덧말: 723차 다음 후보 ⓐⓑⓒ 모두 **고침** — 724차 줄)
- [x] 721차 다음 후보 셋을 셈(722차 — 리드가 정함, 같은 꼴의 다른 길도 함께, 고치기 전에 셈): ① AutoLISP `entdel`이 잠긴 도면층의 객체를 지우고 되살리던 것(ERASE·MOVE·COPY·`(command "_.ERASE" …)`는 뺌)
  → **고침**(`edit/lisp/entity.ts` — 결정(2026-12-17 — 원칙: 잠긴 도면층의 객체는 바꿀 수 없다, 721차 entmod와 같음): Autodesk 「entdel (AutoLISP)」 읽음 — 잠긴 도면층 문장 없음). ② R12 DXF로 저장할 때
  도면 변수 사전의 DIMLAYER·FIELDEVAL·도면 비교 변수가 빠지는데 저장 전 확인에 나오지 않던 것 → **고침**(`io/verloss.ts` `lostDocVar` — 처음 값이 아니면 「이 형식·버전에 없는 도면 변수」에 이름으로).
  ③ STYLE 대화상자가 외부 참조 문자 스타일을 고치고·지우고·이름을 바꾸고, 그것을 바탕으로 새로 만든 스타일에 외부 참조 표지가 남아 현재로 설정되지 않던 것, 치수 스타일 관리자가 외부 참조 치수 스타일을
  고치고·지우던 것 → **고침**(`edit/util/xrefname.ts` `xrefEditError`·`app/textedit/styledlg.ts`·`app/dimstyle.ts` — Autodesk 「Dimension Style Manager」 읽음, 문자 스타일은 결정(2026-12-17 — 원칙: DWG는 AutoCAD 동작이 기준)).
  고치기 전 `savekeep715.test.ts` 둘 156 가운데 9 틀림, 고친 뒤 156 통과. 바뀐 동작은 CHANGELOG 722차 절. 다음 후보(722차): ⓐ R2004·R2000 DWG의 도면 변수 사전 글이 코드 페이지 고르기에 들지 않아
  `\U+XXXX`로 쓰이고 다시 열면 그대로(시험으로 봄 — 없는 한글 도면층 이름의 DIMLAYER) ⓑ 이름 있는 객체 사전이 없는 도면의 도면 변수(`memoVars`)가 다른 판 저장에서 쓰이지도 알리지도 않음(코드로 봄).
  (723차 덧말: ⓐⓑ 모두 **고침** — 723차 줄)
- [x] R12 저장의 빠지는 기록 알림 · 같은 값을 바꾸는 길마다 같은 검사(721차 — 리드가 정함, 720차 다음 후보 ⓑ + 두 길 견주기, 고치기 전에 셈): ① R12 DXF로 저장할 때 뷰포트 주석 축척·도면 특성·도면층 상태·
  도면층 필터·CAD 표준 연결·뷰포트 재지정·이 앱의 구속·사용자 축척·현재 주석 축척이 빠지는데 저장 전 확인에 나오지 않던 것(XRECORD·SCALE은 조용히 넘기는 종류, 변수 사전은 세지도 않음) → **고침**
  (`io/verloss.ts` `r12Record` — 사전 항목 이름으로 가려 「자리가 없는 값」에 종류와 개수, 그룹·페이지 설정은 전부터 보임). ② AutoLISP `entmod`가 잠긴 도면층의 객체(와 잠긴 도면층 블록 참조의 속성)를 바꾸던 것
  (CHPROP·CHANGE·LAYMCH·특성 팔레트·-ATTEDIT는 뺌) → **고침**(`edit/lisp/entity.ts` — 결정(2026-12-17 — 원칙: 잠긴 도면층의 객체는 바꿀 수 없다, 실패한 entmod는 nil), Autodesk 「About Determining Whether an Object
  Is Available for Updating (AutoLISP)」 읽음). ③ 외부 참조에 종속된 선종류·문자 스타일·치수 스타일을 CHPROP·CHANGE·특성 팔레트·리본·entmod·entmake·-LINETYPE·-DIMSTYLE·SETVAR·AutoLISP setvar·대화상자 「현재로 설정」이
  모두 받던 것(715차는 도면층만 거절) → **고침**(`edit/util/xrefname.ts` — Autodesk 「About Name Conflicts in External References」 읽음). 고치기 전 `savekeep715.test.ts` 둘 132 가운데 21 틀림, 고친 뒤 132 통과.
  바뀐 동작은 CHANGELOG 721차 절. 다음 후보(721차): ⓐ AutoLISP `entdel`이 잠긴 도면층의 객체를 지움(코드로 봄) ⓑ R12 저장의 CANNOSCALE 밖 도면 변수 사전(DIMLAYER·FIELDEVAL 등) 빠짐 알림
  ⓒ 스타일 대화상자에서 외부 참조 스타일 고치기.
  (722차 덧말: ⓐⓑⓒ 모두 **고침** — 722차 줄)
- [x] 719차 다음 후보 넷을 셈(720차 — 리드가 정함, 고치기 전에 셈): ③ DXF 2018·2013·2007·2004로 저장하고 다시 열면 그라데이션의 색 번호 색이 그 RGB의 트루컬러로 돌아오던 것(DWG로 옮기면 트루컬러로 감)
  → **고침**(`io/dxf/entities.ts` `hatch`·`wentities.ts` `writeGradient` — 결정(2026-12-17 — 원칙: DXF 왕복도 DWG의 색(CMC)과 같은 뜻): 63이 있고 421이 그 RGB면 색 번호 색, 쓰기는 색 번호 색에만 63(ezdxf `gradient.py`),
  LibreDWG `dwg.spec`·AutoCAD DXF 참조서 HATCH 읽음 — 참조서에 꼴 없음). ② R12로 저장할 때 여러 줄 문자의 필드가 일반 문자가 되는 것을 저장 전 확인이 「바뀜」으로만 보이던 것 → **고침**(「필드(일반 문자로) n」,
  `io/verloss.ts`). ① 뷰포트 주석 축척·축척은 열 판 왕복에서 그대로라 고치지 않음(R12만 기록이 빠지고 알림 없음). ④ 값 목록이 있는 XY 매개변수의 DWG 쓰기는 LibreDWG `dwg2.spec`으로 목록 코드(Y 149·X 145)를
  확인했으나 DWG 안 두 값 집합의 차례(LibreDWG X 먼저, 이 코덱 Y 먼저)를 가를 실물이 없어 쓰지 않음. 고치기 전 `savekeep715.test.ts` 66 가운데 18 틀림, 고친 뒤 66 통과. 바뀐 동작은 CHANGELOG 720차 절.
  다음 후보(720차): ⓐ XY 매개변수 값 집합의 DWG 안 차례(표본으로 가르면 ④도 풀림) ⓑ R12 저장의 뷰포트 주석 축척 기록 빠짐 알림.
  (721차 덧말: ⓑ **고침** — 도면 특성·도면층 상태 등 같은 꼴로 빠지던 기록과 함께, 721차 줄)
- [x] 왕복 틀을 표·테이블 스타일·필드·동적 블록으로 넓힘(719차 — 리드가 정함, 715~718차 왕복 틀이 넣지 않은 개체로 넓혀 셈): 앱이 읽어 보이는 값(표 정의·스타일 `tableFromEntity`, 필드 템플릿,
  동적 특성 행 `dynProperties`)을 DWG 다섯 판·DXF 여섯 판으로 견줌(`tests/robust/savekeep.ts` `tableFieldDocument`·`dynamicDocument`, `savekeep715.test.ts` KNOWN719). ① R2004·R2000 DXF를 다시 열면
  동적 블록의 매개변수 이름·가시성 상태가 `\U+D3ED`처럼 보이고 이름으로 바꾸지 못하며, 테이블 스타일의 설명·문자 스타일이 `\U+…`라 도면의 문자 스타일과 맞지 않던 것(DWG로 옮기면 Standard,
  확장 자료 없는 표의 셀 문자 스타일 재지정은 빠짐) → **고침**(`io/dxf/objects.ts`·`entities.ts` — 원본 태그 글도 푼다). ② R12 DXF로 저장한 한 줄 문자의 필드가 일반 문자가 되던 것(조각 수 1071 → 1070을
  읽지 못함, 저장 전 확인에도 없음) → **고침**(`edit/field/store.ts`). 두 색 그라데이션·섬 감지 무시·여러 줄 닫힘·마지막 뷰포트도 715차 도면에 더함(조용히 잃는 칸 0). 고치기 전 38 가운데 6 틀림
  (DXF 2004 15칸·2000 13칸·R12 1칸 + ② 셋). 바뀐 동작은 CHANGELOG 719차 절. 다음 후보(719차): ⓐ DXF 그라데이션 색 번호가 트루컬러로 돌아옴(그리는 색은 같음 — ezdxf `gradient.py` 읽음, AutoCAD 꼴 모름)
  ⓑ 값 목록이 있는 XY 매개변수의 DWG 쓰기(알림 있음) ⓒ DWG 2004 이하 동적 블록 원본 태그의 `\U+XXXX`(표본 없음) ⓓ 쓰이지 않는 뷰포트 칸 `annotationScale`·`customScale`.
  (720차 덧말: ⓐ **고침**, ⓓ 셈 — 주석 축척은 뷰포트 확장 사전·축척은 뷰 높이로 열 판 왕복에서 그대로라 잃는 값 없음, ⓑ 목록 코드만 확인 — 720차 줄)
- [x] 옛 버전으로 저장할 때 치수 재지정의 새 변수(718차 — 리드가 정함, 717차 다음 후보 ⓐ와 716차 「옛 버전 저장의 남은 일」, 고치기 전에 셈): 치수·지시선·공차의 재지정(DSTYLE)에 그 판에
  없는 변수 코드(R2004·R2000의 49·50·69·70·90·290·294·345~347, R12의 R13 뒤 코드)를 그대로 쓰던 것 → **고침**(`io/recxdata.ts` `oldDimOverrides` — 결정(2026-12-17 — 원칙: 재지정도
  치수 스타일 표와 같은 판 문턱 `core/dimvars.ts` `dimCodeMinVersion`을 따른다), ezdxf `set_acad_dstyle`·ObjectARX 「Dimension Style Overrides」 읽음). R2000·R2004의 R2007 변수 여덟은
  치수 스타일과 같은 `ACAD_DSTYLE_…` 묶음으로 치수에 두고 읽을 때 재지정으로 되돌림, R12의 화살 블록은 이름(5~7), 꼴이 없는 값(문자 채우기 색·문자 방향 …)은 저장 전 확인에
  「치수 재지정 변수」로 셈(`io/verloss.ts`). 717차 후보 ①(문자 채우기 색·블록 분해 금지·속성 자리 잠금·치수 화살표 뒤집기)은 왕복 틀을 넓혀 셈 — 11판 모두 조용히 잃는 칸 0이라 고치지 않음.
  고치기 전 51 가운데 8 틀림(`tests/robust/oldver716.test.ts`·`savekeep715.test.ts`). 바뀐 동작은 CHANGELOG 718차 절. 다음 후보(718차): ⓐ DIMTFILLCLR의 옛 판 꼴 ⓑ AutoCAD가 쓴 옛 판 파일의
  재지정 치수 확장 자료와 이 앱의 묶음 꼴 견주기(표본 없음).
- [x] 여러 줄 속성의 배경 채우기·틀 저장 · 확인받은 손실을 저장 뒤에 되풀이하지 않음(717차 — 리드가 정함, 716차 다음 후보 ⓐ~ⓒ와 옛 판 꼴, 고치기 전에 셈): ① 여러 줄 속성(정의)의 배경 채우기·틀이
  DWG 2018에만 남고 DXF 2018과 DWG·DXF 2013~2000에서 알림 없이 사라지던 것 → **고침**(`io/mlattr-write.ts` `mtextBackgroundTags` — MTEXT 객체·끼운 MTEXT·ACAD_MLATT 기록이 함께 씀,
  ezdxf attrib.py EmbeddedMText 읽음), R12에서 한 줄 속성이 되는 것은 저장 전 확인에 셈(`io/verloss.ts`). ② 저장 전 확인에서 확인받은 손실을 저장 뒤 「참고:」로 되풀이하던 것(명령행 모드·스크립트는 두 번)
  → **고침**(`app/save.ts` — 결정(2026-12-17 — 원칙: 확인받은 것은 다시 적지 않는다)). 왕복 틀에 여러 줄 속성을 더해 조용히 잃던 칸 58 → 0. 고치기 전 87칸 가운데 50칸 틀림
  (`tests/dwg/mlattr124.test.ts`·`tests/robust/savekeep715.test.ts`·`tests/app/save-confirm.test.ts`). 바뀐 동작은 CHANGELOG 717차 절. 716차 ⓐ(치수 재지정의 R2007 변수)는 근거를 찾지 못해 남김 —
  ezdxf는 옛 판 DSTYLE에 새 변수를 쓰지 않고 넘긴다(`set_acad_dstyle` 읽음), AutoCAD의 꼴은 모름. 다음 후보(717차): ⓐ 그 꼴 ⓑ DXF 2018 리더가 끼운 MTEXT에 속성의 소유자·확장 자료를 주는 것(보이는 결함 없음). (718차 덧말: ⓐ 결정으로 풀림 — 718차 줄)
- [x] 옛 버전으로 저장해도 남는 값 · 빠지는 값은 종류와 개수로 · 플롯 진행 덮개(716차 — 리드가 정함, 715차 다음 후보 ⓐ~ⓓ): ① 여러 줄 문자의 틀이 DWG 2013 이하·DXF 2000에서 사라지던 것(DXF 2013~2004는 폴리선 없이 비트만) → **고침**
  (`io/mtextframe.ts` — 닫힌 LWPOLYLINE + `ACAD_MTEXT_TEXT_BORDERS` 확장 자료, 읽을 때 한 객체로; 여러 단 문자는 이어지지 않은 폴리선과 알림, R12는 폴리선), 배경·틀 여백이 AutoCAD의 반이던 것 → **고침**
  (`text/layout.ts` — (배율 − 1) × 높이), R2000의 도면 창 색·ACI 배경 → **고침**(`io/dwg/xdata.ts` BBRT). ② R2007 치수 변수 여덟·블록 단위·정한 높이의 R2004·R2000 저장 → **고침**
  (`core/dimvars.ts` DIM_OLD_XDATA, `io/recxdata.ts` — 읽을 때 칸으로). ③ 꼴이 없는 값은 저장 전 확인에 종류와 개수로(`io/verloss.ts` `versionLosses`, `app/saveloss.ts`) — 715차 틀의 KNOWN 표에 알리는 경고를 적어
  칸마다 견줌: 조용히 잃던 칸 1,019 → 0. ④ PLOT·-PLOT·PUBLISH·PREVIEW의 진행 덮개(`app/plot.ts` `withPlotProgress` — 쪽을 세어 채움, Esc면 남은 쪽을 만들지 않음) → **고침**.
  고치기 전 시험 99칸 가운데 36칸 틀림(`tests/robust/oldver716.test.ts`·`savekeep715.test.ts`·`tests/app/progress461.test.ts`·`save-confirm.test.ts`). 바뀐 동작은 CHANGELOG 716차 절. 다음 후보(716차): ⓐ 치수 재지정의 R2007 변수의 옛 판 꼴 ⓑ 여러 줄 속성의 배경·틀 ⓒ 저장 뒤 「참고:」 줄의 되풀이. (717차 덧말: ⓑ·ⓒ 풀림, ⓐ는 근거를 찾지 못해 남김 — 717차 줄)
- [ ] 옛 버전 저장의 남은 일(716차 — 꼴을 확인하지 못해 알림으로 남긴 것): 문자 채우기 색(DIMTFILLCLR — 확장 자료 앱 이름을 모름), 블록 분해 금지·같은 축척·속성 자리 잠금·치수 화살표 뒤집기의 R2004 이하 꼴, 여러 단
  문자의 틀이 R2013 이하에서 단마다 남는 꼴. 실제 AutoCAD로 열어 보지 못한 것: 틀·치수 변수·블록 단위의 쓴 파일 모두(꼴은 공개 문서·공개 도면의 글과 견줌)
  (717차 덧말: 치수·지시선 재지정의 R2007 변수도 옛 판 꼴을 모름 — 이 앱은 DSTYLE에 새 코드를 그대로 쓰고, ezdxf는 쓰지 않고 넘긴다. 여러 줄 속성의 배경·틀은 풀림)
  (718차 덧말: 재지정의 새 변수는 결정으로 풀림 — 그 판의 DSTYLE에는 그 판의 변수만, R2000·R2004의 R2007 변수는 치수에 같은 묶음으로. 문자 채우기 색·분해 금지·자리 잠금·화살 뒤집기는
  왕복 틀을 넓혀도 조용히 잃는 칸 0 — 꼴은 여전히 모름)
- [x] 쓰고 다시 읽어도 같은 도면 · 외부 참조 도면층(715차 — 리드가 정함, 714차 다음 후보 ⓑ + 저장 결함 찾기): 모델 칸마다 기본이 아닌 값을 넣은 합성 도면을 DWG 다섯 판·DXF 여섯 판으로 쓰고 다시
  읽어 칸마다 견주는 시험 틀(`tests/robust/savekeep.ts`·`savekeep715.test.ts` — 뺀 칸은 까닭 표). ① 바꾼 트루타입 글꼴·도면층 투명도·설명이 DWG에서 옛 값으로 돌아오고(SHX로 바꾼 글꼴은 DXF도)
  설명은 쓰지 않던 것 → **고침**(`io/recxdata.ts` — 두 리더·두 쓰기가 함께 씀). ② R2004 이하 DXF의 머리말·설명·사전 이름이 `\U+XXXX` 글자로 남아 현재 도면층·스타일이 맞지 않던 것 → **고침**
  (`io/dxf/tagutil.ts` `plain` — 719차 덧말: 동적 블록·테이블 스타일·표의 원본 태그 글도 풀림). ③ 2D 폴리선의 폭 0이 DXF에서 기본 폭이 되고 DWG 2013 이하 여러 줄 스타일의 ByBlock 선종류가 ByLayer로 읽히던 것 → **고침**. ④ 외부 참조 도면층은 현재·객체
  도면층으로 고를 수 없음(`app/layers.ts` `xrefLayerError` — Autodesk 「About Name Conflicts in External References」) → **고침**. 고치기 전 43칸 가운데 37칸 틀림
  (`tests/app/savekeep715.test.ts`·`tests/robust/savekeep715.test.ts`). 바뀐 동작은 CHANGELOG 715차 절. 다음 후보(715차): ⓐ 문자 틀의 R2013 이하 저장 ⓑ R2007 치수 변수의 R2004·R2000 저장
  ⓒ 블록 단위의 R2004·R2000 저장 ⓓ 묶음 인쇄·PLOT의 진행 덮개. (넷 모두 716차가 함)
  (721차 덧말: ④의 거절을 외부 참조 선종류·문자 스타일·치수 스타일로 넓힘 — 같은 Autodesk 글, 721차 줄)
- [x] 저장 왕복의 남은 일(715차에 셈 — `tests/robust/savekeep715.test.ts` KNOWN 표): 여러 줄 문자의 문자 틀(R2018 전 판 — AutoCAD는 LWPOLYLINE + `ACAD_MTEXT_TEXT_BORDERS` 확장 자료,
  ezdxf 「MTEXT Internals」 읽음), R2007 치수 변수의 R2004·R2000 저장(`ACAD_DSTYLE_…` 확장 자료 — 리더는 읽음), 블록 단위·분해 허용의 R2004·R2000 저장. 셋 모두 알림 없이 빠진다 — **풀림(716차 — 위 716차 줄: 틀·치수 변수·블록 단위는 남기고, 분해 허용은 알림)**
- [x] 얼마나 걸릴지 모르는 동안은 움직이는 막대 · 여러 줄 축척 · 고르기만 한 화살촉 · 투명도 값(714차 — 리드가 정함, 713차 다음 후보 ⓐ~ⓒ + 같은 값을 넣는 길 찾기): ① 크기 모르는 받기 3%·
  저장과 비교 50%·글꼴 받기 62%·배치 그리기 50%처럼 지어낸 폭에 서 있던 막대 → **고침**(`setBusy` 몫 −1 = 조각이 오가는 모름 꼴, 열기 몫은 `engine.ts` `openShare` 한 곳, 변환 쪽은 값 없는
  `<progress>` — 어느 일이 값을 아는지 표는 CHANGELOG). ② CMLSCALE 0·음수를 세 길이 모두 받음(Autodesk 「CMLSCALE (System Variable)」), 치수를 그리기 전에 고르기만 한 기본 화살촉이 저장 때
  사라지던 것 → **고침**(`missingArrowBlocks` — DWG·DXF 쓰기), DIMIM의 그림 없는 화살촉 블록 → **고침**. ③ 투명도: CHPROP BYBLOCK이 객체를 감추고 -HATCH가 %를 불투명도로 넣고 AutoLISP
  ByBlock이 ByLayer가 되던 것 → **고침**(특성 팔레트·-LAYER와 같은 값·검사; Autodesk 「CHPROP (Command)」). 고치기 전 26칸 가운데 16칸 틀림(`tests/app/samevalue714.test.ts`), 막대 다섯 칸
  모두 틀림(`tests/app/progress461.test.ts`). 바뀐 동작은 CHANGELOG 714차 절. 다음 후보(714차): ⓐ 묶음 인쇄·PLOT의 진행 덮개 ⓑ 외부 참조 도면층을 현재·객체 도면층으로 고르는 것 ⓒ 713차 ⓓ. (ⓑ는 715차가 함)
- [x] 저장할 때의 탭으로 저장·열기 · 같은 값은 같은 검사(713차 — 리드가 정함, 712차 다음 후보 ⓐ + 711·712차 꼴 찾기): ① 저장이 파일에서 읽은 `$TILEMODE`·활성 배치(`*Paper_Space`)를 그대로
  쓰고 열기는 늘 모형 탭이던 것 → **고침**(`io/savedtab.ts` `withSavedTab`·`DocState.savedTab`·`App.openSavedTab` — DWG·DXF·R12, 자동 저장·공유용 HTML·전송·WBLOCK 전체, 템플릿·XOPEN까지).
  그림 없는 배치로 저장된 도면은 모형 탭으로 — 결정(2026-12-16 — 원칙: 연 도면이 빈 화면으로 보이지 않게). 보기 링크의 탭이 이긴다. ② 한 길만 검사하던 셋 → **고침**: 변수 길의 동결된
  CLAYER·없는 CMLSTYLE·치수 이름, 치수 변수의 수 범위(DIMOVERRIDE와 한 셈; 음수 DIMGAP은 거꾸로 DIMOVERRIDE가 받게), AutoLISP entmod·entmake(문자 스타일·높이·선종류 축척·선가중치·도면층 이름·
  현재 도면층 동결). 근거 Autodesk 지원 글·AutoLISP 안내서·「Make a Layer Current」(검색 요지), ezdxf 「Layout Management Structures」. 고치기 전 36칸 가운데 31칸 틀림
  (`tests/app/savedtab713.test.ts`). 바뀐 동작은 CHANGELOG 713차 절. 다음 후보(713차): ⓐ 멈춘 진행 막대(모름 막대 — STEP 510·NC 519·SKP 504차 꼴) ⓑ CMLSCALE 음수 ⓒ 머리말 DIMBLK의 도면에 없는
  기본 화살촉 ⓓ 배치 탭 도면의 여는 중 미리 보기. (ⓐ~ⓒ는 714차가 함)
- [x] AutoLISP setvar도 같은 검사 · TILEMODE·CTAB은 보이는 탭(712차 — 리드가 정함, 711차와 같은 꼴): `(setvar "LTSCALE" 0)`·읽기 전용 HANDSEED가 머리말에 들어가던 것 → **고침**
  (`app/lisp-host.ts`가 `setSysvarText`를 지남). TILEMODE는 저장 값·MODEL 별칭이라 getvar가 탭을 따르지 않고 0으로 바꿀 수 없던 것, CTAB이 읽기 전용이던 것 → **고침**(`setSpaceVar` — 탭이
  바뀔 때까지 기다림, `DocState.lastLayout`). 근거 Autodesk 「TILEMODE (System Variable)」·「CTAB (System Variable)」. 고치기 전 진짜 App 13칸 가운데 10칸 틀림
  (`tests/app/tilemode712.test.ts`). 바뀐 동작은 CHANGELOG 712차 절. 다음 후보(712차): ⓐ 저장·열기의 $TILEMODE(지금 탭으로 쓰고 그 탭으로 여는지 — 셈 안 함 — 713차가 함) ⓑ 711차 다음 후보 그대로.
- [x] SETVAR도 변수 이름 입력과 같은 검사를 거침(711차 — 리드가 정함, 633차 다음 후보 ②의 글 값 물음을 모으다 찾음): SETVAR만 도면 머리말에 바로 써 읽기 전용
  변수(ACADVER·HANDSEED)가 바뀌고 없는 도면층·LTSCALE 0·LUNITS 99가 들어가 저장한 도면에 남던 것, 점 변수를 바꿀 수 없던 것 → **고침**(`app/tables.ts` → `promptSysvar`;
  근거 Autodesk 「SETVAR (Command)」). 글 변수·DIMOVERRIDE 새 값·`askText`(그룹 설명 등)의 좌표 꼴 글은 친 그대로(`rawText`). 고치기 전 진짜 App 21칸 가운데 16칸 틀림(`tests/app/setvar711.test.ts`).
  바뀐 동작은 CHANGELOG 711차 절. 다음 후보(711차): 633차 다음 후보 ① · 700차 셈 「남음」 다음 열린 항목.
- [x] 도면층 팔레트의 필터 작업도 U 한 단계 · LAYOUT 복사·삭제와 GATTE 좌표 꼴 글 가드(710차 — 리드가 정함, 709차 다음 후보 ⓐ + 700차 셈 다음 열린 항목 둘):
  ① ⓐ 필터 작업 → **고침** — 필터 메뉴 가시성·잠금·뷰포트 동결, 그룹 필터에 추가·제거(끌어 놓기·행 메뉴), 이름 바꾸기·삭제·변환·도면층 선택, 필터 상자 확인은
  도면 바꿈(도면층·LAYER 표 확장 사전)이라 709차 근거(UNDOCTL 32·UNDO 조정 Layer — 인용만)대로 팔레트 도면층 작업과 같은 단위(`app/layerfilter-ui.ts` 열 곳이
  `layerDialogStep`을 지남 — 그 함수는 run의 값을 돌려줌; `app/layerfilter-core.ts` `applyFilterAction` 묶음 번호 칸). 필터 고르기·반전·트리 접기는 보기 상태
  (명령 취소 대상 아님 — 가드). ② ⓑ 700차 셈 다음 열린 항목 둘 → **풀림 — 같음**: 634차 다음 후보 ①의 남은 LAYOUT 복사(C)·삭제(D)(U 한 단계 — 진짜 App)·
  633차 결정 거리 GATTE 좌표 꼴 글(점 — Autodesk 「GATTE (Express Tool)」·「About Arbitrary Keyboard Input」 「control bits and keywords are honored first」).
  고치기 전 진짜 App 본 3 가운데 3 틀림, 가드 6 같음(`tests/app/filterundo710.test.ts`). 새 원문 0. 바뀐 동작은 CHANGELOG 710차 절.
  다음 후보(710차): ⓐ 633차 다음 후보 ①②(632차 ①의 남은 이름 물음·`allowText: true` 줄 다시 모으기 — 여러 명령 셈 — ②는 711차가 함) ⓑ 700차 셈 「남음」 그다음 열린 항목.
- [x] 도면층 팔레트의 잇따른 작업과 -LAYER 한 번은 U 한 단계(709차 — 리드가 정함, 708차 다음 후보 ⓐⓑ): ① ⓐ 도면층 팔레트 → **고침** — 근거 Autodesk
  「UNDOCTL (System Variable)」 32 「Layer property operations are grouped as a single action」(처음 값 53 — 켜짐)·「UNDO (Command)」 조정 Layer(같은 줄 결합이
  「잇따른」 꼴 — 근거 — 원칙 12-11): 잇따른 팔레트 도면층 작업을 한 묶음으로(`app/layers.ts` `layerDialogStep` — 사이에 명령·보기 모드 바뀜이면 새 단계,
  UNDO 조정 도면층(L) 「아니오」면 하나씩 — 그 설정이 이제 쓰임 `app/undocmd.ts` `combineLayerOps`) ② ⓑ -LAYER → **고침** — 707차 원칙: 명령 안 모든 확정에
  `ctx.group`(`app/layercmd.ts`·`setCurrentLayer`·`renameLayer`·`deleteLayer` 묶음 번호 칸; 634차 결정 거리 풂). 고치기 전 진짜 App(진짜 도면층 팔레트) 본 4 가운데
  4 틀림, 가드 4 같음(`tests/app/layerundo709.test.ts`). 옛 기대 셋 새 꼴(cmds2/layercmd·layer-on203·undoredo634). 새 원문 0. 바뀐 동작은 CHANGELOG 709차 절.
  ①②가 차수를 써 700차 전수 셈 「남음」의 다음 열린 항목은 710차로(지시문).
  다음 후보(709차): ⓐ 도면층 팔레트의 도면층 필터 작업(새 필터·그룹 필터에 끌어 넣기 — `app/layerfilter-ui.ts`, 합치기 밖 — 셈 전) ⓑ 700차 셈 「남음」 다음 열린 항목.
  (710차 덧말: ⓐ **고침(710차 — 필터 작업도 `layerDialogStep`, 보기 상태는 가드)** · ⓑ 634차 다음 후보 ①·633차 결정 거리 **풀림 — 같음(710차)** — 위 710차 줄)
- [x] 표·여러 줄·문자 스타일 대화 상자와 UCS 관리자 한 번은 U 한 단계 · 스타일 대화 상자 전수 셈(708차 — 리드가 정함, 707차 다음 후보 ⓐ + 전수 셈):
  ① ⓐ TABLESTYLE → **고침** — 근거 707차와 같음(「UNDO (Command)」 「Reverses the effect of commands.」 — 원칙 12-11: 명령 하나 = U 한 단계): 상자 안 모든 확정을
  그 명령 묶음 하나로(`app/tablecmds.ts` `ctx.group`) ② 전수 셈(`session.commit` 줄에 묶음 없음 55줄 → 대화 상자 명령 가름) → 같은 꼴 셋 **고침** — MLSTYLE
  (`app/mlinecmds.ts`)·STYLE(`app/textedit/styledlg.ts` `textStyleDialog(app, group?)`·`app/tables.ts`)·UCSMAN(`app/ucs.ts` — 삭제 `group`·현재로 `applyUcs(…, ctx)`);
  **풀림 — 같음**: MLEADERSTYLE(진짜 App 가드)·LAYERSTATE·VIEW(이미 `ctx.group`)·LINETYPE·PURGE·UNITS·DDPTYPE(확인 한 번에 확정 하나).
  고치기 전 진짜 App — 상자 한 번(단추 둘) 4 가운데 4 틀림, 가드 둘(MLEADERSTYLE·TABLESTYLE 두 번) 같음(`tests/app/stylemgr708.test.ts`). 새 원문 0. 바뀐 동작은 CHANGELOG 708차 절.
  ①②가 차수를 써 700차 전수 셈 「남음」의 다음 열린 항목은 709차로(지시문).
  다음 후보(708차): ⓐ 도면층 팔레트(모드 없는 창 — 명령 밖 확정 `layers.ts` `setCurrentLayer`·`deleteLayer`·`renameLayer`; AutoCAD UNDO 조정 「Layer」(도면층 대화 상자
  작업 합치기 — 켜고 끄는 설정) 판단 섞임) ⓑ -LAYER(명령행 — `layercmd.ts` 옵션마다 확정, 명령 하나 = 한 단계 원칙으로 셀지) ⓒ 700차 셈 「남음」 다음 열린 항목.
  (709차 덧말: ⓐ **고침(709차 — UNDOCTL 32 처음 켜짐 근거, 잇따른 팔레트 작업 한 단계)** · ⓑ **고침(709차 — `ctx.group`)** · ⓒ 710차로 — 위 709차 줄)
- [x] 치수 스타일 관리자 한 번은 U 한 단계 · 637차 남은 명령 U 한 단계 가드(707차 — 리드가 정함, 706차 다음 후보 ⓐⓑ): ① ⓐ → **고침** — 근거 「UNDO (Command)」
  「Reverses the effect of commands.」·조정(C) Layer 「Controls whether the layer dialog operations are combined as a single undo operation.」·「Dimension Style
  Manager」(새로 만들기·현재로·수정·재지정·비교 모두 DIMSTYLE 하나 안) — 근거 — 원칙(12-11): 관리자 한 번 안의 모든 확정을 그 명령 묶음 하나로(`app/dimstyle.ts`
  `ctx.group`; 706차 단추마다 `app.nextGroup()` 뺌 — SCALELISTEDIT·OBJECTSCALE 대화 상자와 같은 꼴) ② ⓑ(= 637차 다음 후보 ①·636차 ③의 남은 넷) → **풀림 — 같음** —
  -OBJECTSCALE(주석 문자 둘)·-INSERT(속성 값 물음)·TABLE(셀 둘)·MLEADER(편집기)는 명령 → U 한 번이면 도면 칸 차이 0, REDO면 차이 0(가드).
  고치기 전 진짜 App — 관리자 1 가운데 1 틀림, 대조(관리자 둘) 하나·남은 명령 넷 같음(`tests/app/openitems707.test.ts`). 새 원문 0. 바뀐 동작은 CHANGELOG 707차 절.
  ②가 넷을 다 써 700차 전수 셈 「남음」의 다음 열린 항목은 708차로(지시문).
  다음 후보(707차): ⓐ 표 스타일(TABLESTYLE) 대화 상자도 단추마다 묶음 없이 확정(`app/tablecmds.ts` — 코드 셈만; 같은 원칙으로 셀지) ⓑ 700차 셈 「남음」 다음 열린 항목.
  (708차 덧말: ⓐ **고침(708차 — 진짜 App 4 가운데 4 틀림 → TABLESTYLE·MLSTYLE·STYLE·UCSMAN 모두 `ctx.group` 하나)** · ⓑ 709차로 — 위 708차 줄)
- [x] 단추 든 알림 수 한도 · PDFCLIP·CLIP 미리 고른 언더레이 · 치수 스타일 「수정」 U 한 단계(706차 — 리드가 정함, 705차 다음 후보 ⓐⓑ + 700차 전수 셈
  「남음」의 다음 열린 항목 637차 다음 후보 ①): ① 705차 ⓐ → **고침** — 근거 STEP `pushToast` 꼴·WCAG 2.2.1(705차): 단추 든 알림도 같은 수 한도(셋·낮은 화면 둘)를
  저희끼리, 넘으면 새 알림·초점 든 알림은 두고 가장 오래된 안내(되돌리기)부터; 떼기 한 길 `app/ui/dom.ts` `dropToast`(단추·✕·한도)가 닫힘 시계까지 거둬
  지운 사본을 놓음(전에는 떼어도 24시간 시계가 사본을 쥠) ② 705차 ⓑ → **고침** — 근거 「To Clip a PDF Underlay」(언더레이를 고르고 Clip PDF → 곧 경계 옵션):
  PDFCLIP·IMAGECLIP은 미리 고른 그 종류 하나, CLIP은 미리 고른 자를 수 있는 객체 하나면 그것(`app/imageclip.ts` — CLIP·IMAGECLIP은 근거 — 원칙(12-11))
  ③ 637차 다음 후보 ①(= 636차 ①) 치수 스타일 관리자 「수정」 → **고침** — 근거 「U (Command)」 「Reverses the most recent operation.」: 스타일 확정과 그 스타일
  치수 다시 짓기를 한 묶음(`app/dimstyle.ts` `commitStyle` — `app.nextGroup()`; 맨 위 스타일도 그 스타일 치수가 있으면 둘째 확정이었음).
  고치기 전 진짜 App — 알림 5 가운데 5·자르기 3 가운데 3·치수 스타일 1 가운데 1 틀림, 대조 일곱 같음(`tests/app/toastlimit706.test.ts`·`tests/app/openitems706.test.ts`).
  새 원문 0. 바뀐 동작은 CHANGELOG 706차 절.
  다음 후보(706차): ⓐ 치수 스타일 관리자 한 번(여러 단추)을 U 한 단계로 할지(지금 단추마다 한 단계 — AutoCAD DIMSTYLE은 명령 하나; 근거 먼저) ⓑ 637차 ①의 남은
  명령(-OBJECTSCALE 주석 객체 둘·-INSERT 속성·TABLE·MLEADER 글 편집기 길)을 진짜 App으로.
  (707차 덧말: ⓐ **고침(707차 — 근거 「UNDO (Command)」 「Reverses the effect of commands.」·Layer 대화 상자 합치기; 관리자 한 번 = `ctx.group` 하나)** ·
  ⓑ **풀림 — 같음(707차 — 넷 모두 U 한 번에 명령 전체, REDO 모두 다시; 가드)** — 위 707차 줄)
- [x] 최근 문서 「되돌리기」 알림 24시간 · PDFLAYERS로 모두 켠 PDF 도면층이 그림에 나옴 · 언더레이 명령 잠금 거르기(가드)(705차 — 리드가 정함, 앱 공통 리드 결정
  12-11 하나 + 702차 다음 후보 ⓑ + 703차 다음 후보 ⓑ): ① 되돌리기 알림 → **풀림** — 근거 WCAG 2.2 Understanding 2.2.1(A — 같은 일을 할 다른 길이 없는 알림은
  끄기·고치기·늘이기 또는 「20 Hour Exception」): 지운 최근 문서를 되살리는 길은 그 알림 하나(`recent.restore`는 offerUndo에서만)라 10초 → 24시간(`app/ui/dom.ts`
  `RECENT_UNDO_MS` — STEP 503차와 같은 상수 이름·값, ✕·되돌리기로 닫힘·올림·초점·숨은 탭 멈춤은 그대로)
  ② 702차 ⓑ → **풀림** — 근거 「Underlay Layers Dialog Box」(「When a layer is on it is visible and available for plotting.」)·「About Controlling the Display of
  Layers in an Underlay」(처음은 보이는 도면층만 켬 — 지금과 같음): 끈 도면층이 없는 재지정을 PDF 기본 표시로 그리던 것 → 보임 설정으로(`app/pdfraster.ts` `rasterPage`)
  ③ 703차 ⓑ → **풀림 — 같음** — 근거 703차 「About Locking the Objects on a Layer」: PDFADJUST(`selectOf`)·PDFCLIP·CLIP(`clipCommand`)이 이미 `unlockedOnly`로 거름(가드).
  고치기 전 진짜 App — 되돌리기 2 가운데 2·PDF 도면층 1 가운데 1 틀림, 대조 둘·잠금 가드 여섯 같음(`tests/app/recentundo705.test.ts`·`tests/app/pdfunderlay705.test.ts`).
  새 원문 0. 바뀐 동작은 CHANGELOG 705차 절.
  다음 후보(705차): ⓐ 단추 든 알림은 수 한도가 없어 24시간 되돌리기 알림이 ✕·되돌리기 전까지 쌓이고 저마다 지운 사본을 쥠(STEP 「알림 칸 한도」 꼴로 맞출지 —
  그 앱 셈 먼저) ⓑ PDFCLIP·CLIP이 미리 고른 언더레이를 쓰지 않고 객체 하나를 다시 물음(AutoCAD 근거 먼저).
  (706차 덧말: ⓐ **고침(706차 — 단추 든 알림 수 한도·`dropToast`가 시계까지 거둬 사본을 놓음)** · ⓑ **고침(706차 — 근거 「To Clip a PDF Underlay」; 미리 고른 하나를 씀)** — 위 706차 줄)
- [x] 잠긴 도면층의 PDF 언더레이는 PDFLAYERS가 고치지 않음 · PDF 도면층 재지정은 파일에 쓰지 않음(결정) · 블록 팔레트 최근 항목(가드)(703차 — 리드가 정함,
  702차 다음 후보 ⓐⓒⓓ): ① 702차 ⓐ → **풀림** — 근거 「About Locking the Objects on a Layer」(잠긴 도면층 객체는 잠금을 풀 때까지 바꿀 수 없음) + 702차
  「Layer Display Override」(재지정은 그 언더레이 객체의 특성): PDFLAYERS는 잠긴 도면층 언더레이를 미리 고름·물음 둘 다에서 빼고 「잠긴 도면층의 객체 1개는
  뺐습니다.」 뒤 다시 물음(`app/editcmds2-image.ts` — 643·644차 `unlockedOnly` 한 곳, 새 원문 0). 전에는 상자를 띄워 재지정을 바꿈
  ② 702차 ⓒ → **결정(12-11 — 원칙: 저장 위치 근거가 없는 값은 파일에 짓지 않음 — 640차 HIDEXREFSCALES와 같음)** — 「UNDERLAY (DXF)」 그룹 코드 표에
  도면층 켬끔 자리가 없고 ObjectARX 참조 쪽에도 저장 자리 문장 없음(가드: DXF 언더레이 태그·DWG 다시 읽은 언더레이가 재지정 있든 없든 같음)
  ③ 639·638차 ③ → **풀림 — 같음** — 근거 「Blocks Palette」 Recent(여러 도면의 블록): 최근 항목이 원본 도면을 쥐고 다른 도면에서 넣으면 원본 정의를 들여옴.
  고치기 전 진짜 App 7 가운데 2 틀림(`tests/app/openitems703.test.ts`). 바뀐 동작은 CHANGELOG 703차 절.
  다음 후보(703차): ⓐ 702차 ⓑ(PDF 기본에서 숨은 도면층을 모두 켠 재지정은 기본 표시로 그림) ⓑ 다른 언더레이 명령(PDFADJUST·PDFCLIP 꼴 — 이미 `selectOf`가
  잠금을 거르는지 셈 — 이번엔 PDFLAYERS만 셈).
  (705차 덧말: ⓐ **풀림(705차 — 근거 「Underlay Layers Dialog Box」 「When a layer is on it is visible and available for plotting.」; 모두 켠 재지정은 보임 설정으로 그림)** ·
  ⓑ **풀림 — 같음(705차 — PDFADJUST `selectOf`·PDFCLIP·CLIP `clipCommand`가 이미 `unlockedOnly`; 진짜 App 가드)** — 위 705차 줄)
- [x] 날짜 필드는 UPDATEFIELD만 · PDF 언더레이 도면층 켬끔은 참조마다 · HIDEXREFSCALES 결정(702차 — 리드가 정함, 701차 다음 후보 ⓑ 셋):
  ① 639차 ② → **풀림** — 근거 AutoCAD 「FIELDEVAL (System Variable)」 Note(Date 필드는 UPDATEFIELD로 고치고 FIELDEVAL 자동 갱신으로는 고치지 않음):
  날짜 및 시간 갈래 `%<\AcVar Date …>%`는 저장·플롯·재생성 자동 갱신에서 지난 값 그대로(한 글의 다른 필드만 고침), UPDATEFIELD만 지금 날짜. 시스템 변수 갈래
  (소문자 `date`)는 그대로 자동(`edit/field/evaluate.ts` `isDateTimeField`·`heldDateValues` · `store.ts` `updateEntityFields` `auto`)
  ② 638·639차 ① → **풀림** — 근거 「Underlay Layers Dialog Box」 Reference Name·언더레이 특성 「Layer Display Override」(참조마다): PDFLAYERS가 끈
  도면층을 그 언더레이 객체 `layerOff`에 U 한 단계로, 그림 열쇠는 `pdfUnderlayKey` 끝 `!식별자`로 참조 묶음마다(`app/refs.ts` `renderPdfPages` 한 곳 —
  모듈 Map·`replacePdfRaster` 지움). 전에는 도면 A에서 끈 도면층이 도면 B·다른 참조·뒤에 연 도면에 번지고 U로 못 되돌림
  ③ 640차 ② → **결정(12-11 — 원칙: 저장 위치 근거가 없는 변수는 옮기지 않음 — 이 브라우저 설정 그대로)** — 도움말 「Saved in」을 검색 둘·읽기 둘로
  못 찾음, 값 뜻(1 = 외부 참조 축척 숨김)은 Autodesk 포럼 요지와 같음(가드). 고치기 전 진짜 App 12 가운데 8 틀림(`tests/app/openitems702.test.ts`).
  새 원문 0. 바뀐 동작은 CHANGELOG 702차 절.
  다음 후보(702차): ⓐ 잠긴 도면층의 PDF 언더레이도 PDFLAYERS가 객체를 고침(전에도 거르지 않음 — 643·644차 잠금 거르기와 맞출지 근거 먼저) ⓑ PDF 기본에서
  숨은 도면층을 모두 켠 재지정(빈 목록)은 `rasterPage`가 기본 표시로 그림 ⓒ `layerOff`는 DXF·DWG에 쓰지 않음(쓸 자리 근거 먼저) ⓓ 다음 열린 항목 —
  639·638차 ③(블록 팔레트 최근 항목).
  (703차 덧말: ⓐ **풀림(703차 — 근거 「About Locking the Objects on a Layer」 잠긴 도면층 객체는 바꿀 수 없음; 잠긴 도면층 언더레이는 고르기에서 빼고 알림)** ·
  ⓒ **결정(12-11 — 원칙: 저장 위치 근거가 없는 값은 파일에 짓지 않음 — 640차 HIDEXREFSCALES와 같음; 「UNDERLAY (DXF)」 그룹 코드에 자리 없음)** ·
  ⓓ **풀림(703차 — 같음)** · ⓑ 남음 — 위 703차 줄)
  (705차 덧말: ⓑ **풀림(705차 — 근거 「Underlay Layers Dialog Box」 켠 도면층은 보임; `rasterPage`가 빈 재지정도 보임 설정으로)** — 위 705차 줄)
- [x] 사전 없는 도면의 도면 변수 바꿈 명령 취소 · 비교 중 표시 설정 바꿈 · 리스프 entmake 주석 블록 참조(701차 — 리드가 정함, 700차 전수 셈 「남음」의
  열린 항목 가장 최근 차수 셋): ① 642차 결정 거리 → **풀림** — 근거 AutoCAD 「UNDO (Command)」(되돌리지 않는 것 = 열기·닫기·저장·정보 표시·그래픽 표시·
  재생성·내보내기 — 도면 변수 바꿈은 그 밖). R12 DXF처럼 이름 있는 객체 사전이 없는 도면의 FIELDEVAL·DIMLAYER·도면 비교 변수 바꿈이 U 한 단계
  (`core/model.ts` `memoVars` + `edit/session.ts` 작업 `docVar` + `app/docvars.ts` — 파일에는 여전히 쓰지 않음; 전에는 U가 앞 명령을 되돌림)
  ② 641차 둘째 → **고침** — 비교 중 표시 설정(COMPARESHOWRC 등)을 바꾸면 따라가기가 그 확정을 도면 바뀜으로 보아 다시 비교·「다시 비교했습니다」를
  내던 것: `app/compare-session.ts` `applySettings`가 바꾸기 전 결과가 새것이면 본 것으로(근거 COMPARE 따라가기 = 지금 도면의 바뀜 — 검색 요지·원칙)
  ③ 685차 ⑥(= 667차 ⓒ) → **풀림 — 같음** — 근거 「Create Annotative Blocks and Attributes」(주석 블록 참조는 넣을 때 지금 주석 축척): entmake 목록·
  entget 사본·고른 채·CANNOSCALE 1:2 뒤 모두 지금 축척 하나, 사본은 확장 사전을 나누지 않음(가드). 고치기 전 진짜 App 15 가운데 4 틀림
  (`tests/app/openitems701.test.ts`), 옛 기대 docvars642 ⑦은 새 동작으로. 새 원문 0. 바뀐 동작은 CHANGELOG 701차 절.
  덧말만(셋에 안 셈 — 이미 다른 차수가 풂): 무게표 「보고 둔 것」 664·673·680·689·696차(⑴ 다음 무게표 차수가 함 — 696차 것은 다음 무게표 몫, 「러너 수」는
  사용자 몫 ⑵ 506차 「그대로」) · 656·653·652·651·650·649·648·647·646·644·643차 열린 줄(657차 모음 ①~⑫로 옮겨 658~667차가 풂) · 685차 ⑮(687차가 풂).
  다음 후보(701차): ⓐ U로 되돌린 비교 설정 바뀜은 따라가기가 다시 비교로 받음(설정을 다시 읽음 — 표시 설정이면 쓸데없는 다시 비교 한 번) ⓑ 다음
  열린 항목 — 640차 ②(HIDEXREFSCALES 근거 없음)·639차 ②(Date 필드 UPDATEFIELD)·639·638차 ①(PDF 참조 도면층 켬끔)·③(블록 팔레트 최근 항목).
  (702차 덧말: ⓑ의 640차 ② 결정·639차 ② 풀림·639·638차 ① 풀림 — 위 702차 줄; ③ 남음)
- [x] 타원·스플라인 모서리가 섞인 해치 경계 꼭짓점 그립 · 보관 값의 모르는 칸 보존 · ROADMAP 남은 거리 전수 셈(700차 — 리드가 정함, 685차 결정 거리 ⑧
  마무리 = 699차 남은 것 ⓐ, 다른 앱 꼴 SKP 486·488·STEP 497·498·NC 504·505): ① 이어진 모서리 경로의 꼭짓점 그립이 모서리마다(타원·스플라인 시작점
  포함), 끌면 두 모서리의 그 끝만 — 스플라인은 끝 조정점·맞춤점(`stretchSplineEdge` 한 곳), 타원은 현에 맞춘 닮음(결정(12-11 — 원칙: 끝점 꼭짓점
  그립만)); `edit/geom/grips.ts` `hatchCurveJoints`·`moveEdgeEnd`. 전에는 앞 모서리가 타원·스플라인인 꼭짓점 끌기가 고리를 끊음 ② ALIASEDIT·PLOTSTAMP가
  보관 값의 모르는 칸을 지키고(근거 Protocol Buffers 「Unknown Fields」), 공용 `prefMerge`는 다시 쓸 수 없는 깊은 칸만 빼고 씀(전에는 RangeError로 저장
  예외) — `app/prefstore.ts` `unknownFields`·`withUnknown` 한 곳. 고치기 전 진짜 App ① 6/6 ② 5/5 틀림(`tests/app/hatchcurve700.test.ts`·
  `storeunknown700.test.ts`). 옛 기대 hatcharc699 대조 하나는 새 그립 차례. 새 원문 0. 바뀐 동작은 CHANGELOG 700차 절.
  ③ 남은 결정·판단 거리 전수 셈(셈만 — 「다음 후보」·「결정 거리」·「판단 거리」·「사용자 결정」·「근거 못 찾음」 줄 575): 이미 풀림·결정 덧말 있음 96줄
  (41묶음) · 사용자 몫(저장소 설정·꾸러미 판) 2줄(2묶음) · 남음 477줄(327묶음 — 열린 항목 222·마친 항목 안 다음 후보 97·하위 묶음 8). 「남음」은 701차부터
  (묶음 = 맨 앞 「- 」 항목·두 칸 들여쓴 ①~⑳·「  - 」). (701차 풂 — 열린 항목 가장 최근 차수 셋: 685차 ⑥·642차 결정 거리·641차 둘째, 아래 701차 줄)
  (702차 풂 — 639차 ②·638·639차 ① 풀림, 640차 ② 결정, 위 702차 줄)
  (703차 풂 — 639·638차 ③ 풀림 — 같음, 702차 다음 후보 ⓐ 풀림·ⓒ 결정, 위 703차 줄)
  (705차 풂 — 702차 다음 후보 ⓑ 풀림·703차 다음 후보 ⓐⓑ 풀림·443차 (2) 풀림, 위 705차 줄)
  (706차 풂 — 637차 다음 후보 ①(= 636차 ①)의 치수 스타일 관리자 「수정」 고침, 위 706차 줄)
  (707차 풂 — 637차 다음 후보 ①(= 636차 ③)의 남은 명령 넷 풀림 — 같음, 706차 다음 후보 ⓐ 고침, 위 707차 줄)
  (708차 풂 — 707차 다음 후보 ⓐ TABLESTYLE 고침 + 같은 꼴 MLSTYLE·STYLE·UCSMAN 고침, 다음 열린 항목은 709차로, 위 708차 줄)
  (709차 풂 — 708차 다음 후보 ⓐ 도면층 팔레트 고침·ⓑ -LAYER 고침(634차 결정 거리 풂), 다음 열린 항목은 710차로, 위 709차 줄)
  (710차 풂 — 709차 다음 후보 ⓐ 필터 작업 고침 · 다음 열린 항목 둘: 634차 다음 후보 ①(LAYOUT C·D)·633차 결정 거리(GATTE) 풀림 — 같음, 위 710차 줄)
  다음 후보(700차): ⓐ 아는 묶음 칸 안쪽에 숨은 깊은 모르는 칸(`prefMerge`가 안쪽 객체를 합친 칸)은 아직 던질 수 있음 ⓑ `ui/mobileview.ts` 보기 스냅
  목록이 모르는 스냅 이름(새 판 값)을 거름 — 칸이 아니라 값 ⓒ 끝이 조정점·맞춤점이 아닌(열린 매듭) 스플라인 모서리 경로는 그대로(끌기만).
- [x] 원호 모서리가 섞인 해치 경계 그립 · 장면 전 「모두」 고르기의 숨은 주석 객체·전체 용지 뷰포트(699차 — 리드가 정함, 685차 결정 거리 ⑧ 3부 =
  698차 ⓑ, 695차 다음 후보 ⓐⓑ): ① 선·원호 모서리만이고 이어진 모서리 경로의 꼭짓점(원호 시작점 포함)·변 가운데 그립과 메뉴(근거 「To Reshape a Hatch
  or Fill」 — 원호 = 폴리선 호 변; `edit/geom/grips.ts` `hatchLoopVerts`·`setHatchLoopVerts` 한 곳, 원호가 있던 경로는 모서리 경로로 다시 씀) ② 장면 전
  ALL·SELECTALL·QSELECT·SELECTSIMILAR가 주석 축척 밖 주석 객체를 뺌(결정(12-11 — 원칙: 보이지 않는 객체는 고르지 않음 — 695차 그대로)) ③ 장면 전
  배치의 전체 용지 뷰포트(id 1·상태 1)를 뺌(`core/model.ts` `isPaperView` — 그리기와 한 곳). 고치기 전 진짜 App ① 9 가운데 7 · ②③ 5 가운데 2(넷 꼴마다
  4/4) 틀림(`tests/app/hatcharc699.test.ts`·`allrange699.test.ts`). 옛 기대 hatchgripedge603 ⓪·hatchedge698·hatchvertex697 대조는 새 그립 차례. 새 원문 0.
  바뀐 동작은 CHANGELOG 699차 절.
  남은 것(700차): ⓐ 타원·스플라인 모서리가 섞인 경로 — 결정(12-11 — 원칙: 그 모서리는 끝점 꼭짓점 그립만 — 모양을 바꾸는 변 그립 0)대로 꼭짓점 그립을
  모서리마다(끝점을 옮기면 타원·스플라인 모서리는 어떻게 따라갈지 — 늘이기·끝점만 옮기기 셈부터) ⓑ 한 바퀴 원 모서리(볼록도로 못 나타냄)·끊긴 모서리 경로는
  그대로(끌기만) — 다른 프로그램 표본 꼴 셈 전.
  — **ⓐ 풀림(700차 — 모서리마다 끝점 꼭짓점 그립, 스플라인 = 끝 조정점·맞춤점·타원 = 닮음) · ⓑ 그대로(700차 대조 `tests/app/hatchcurve700.test.ts`)**
- [x] 비연관 해치 경계 변 가운데 그립(신축·정점 추가·호로/선으로 변환)·면을 잃는 편집 거절(698차 — 리드가 정함, 685차 결정 거리 ⑧ 2부 = 697차 ⓐⓒ):
  근거 Autodesk 「To Reshape a Hatch or Fill」 「a linear segment grip has an option to convert the segment to an arc, or to add a vertex.」·호 변 그립은
  호 늘이기·정점 추가·선으로(2010 이후 해치 그립 글). `edit/geom/grips.ts` `hatchLoopVerts`·`setHatchLoopVerts`(고리 꼭짓점 읽기·쓰기 한 곳 — 697차
  `hatchLoopData` 몸을 옮김)를 변 가운데 그립 `m{k}.{i}`(`hatchGrips`·`hatchGrip` — `segmentGrip`)와 `gripops` `polyGrip`(→ `m{i}`)·`polySegmentToArc`·
  `polySegmentToLine`이 쓰고, 메뉴는 `polyGripKind`(폴리선·해치 한 갈래). 선 모서리 경로가 호를 얻으면 같은 꼭짓점의 폴리선 경로. ⓒ AutoCAD 문장 없음 →
  결정(12-11 — 원칙: 고리가 면을 잃는 편집은 거절하고 알림 — 폴리선 닫힌 꼴 규칙과 같음): 정점 제거·선으로 변환 뒤 모두 직선·한 직선 위면 「경계의 넓이가
  0입니다.」. 고치기 전 진짜 App 19 가운데 17 틀림(`tests/app/hatchedge698.test.ts`). 새 원문 0. 바뀐 동작은 CHANGELOG 698차 절.
  남은 것(699차): ⓑ 원호·타원·스플라인 모서리가 섞인 모서리 경로의 꼭짓점·변 그립 메뉴(꼭짓점 그립 id가 선 모서리 시작점만이라 차례를 바꿔야 함 —
  옛 그립 id를 쓰는 시험 hatchgripedge603 ⓪과 함께; 원호 모서리는 볼록도로 볼 수 있으나 타원·스플라인 모서리는 정점 추가·선으로 변환 규칙을 정해야 함).
  — **풀림 진행(699차 — 원호까지, 그립 id 차례 = 모서리 차례·hatchgripedge603 ⓪ 새 꼴; 타원·스플라인은 결정(12-11 — 원칙: 끝점 꼭짓점 그립만) → 700차)**
- [x] 비연관 해치 경계 꼭짓점 그립에 정점 추가·정점 제거 메뉴(697차 — 리드가 정함, 사용자 지시 12-10·12-11 — 685차 결정 거리 ⑧ = 670차 ⓐ의 첫 묶음):
  근거 Autodesk 「To Reshape a Hatch or Fill」 「a grip menu displays several edit options based on the type of grip.」·꼭짓점 그립은 옮기기·Remove
  (2010 이후 해치 그립 글)·정점 추가는 그 꼭짓점 「down-stream」(Autodesk 포럼 상담역 답 — 검색 요지). `edit/geom/gripops.ts` `hatchLoopData`·`polyGrip`
  (해치 꼭짓점 그립 `p{k}.{i}` → 고리 k의 `v{i}`)를 `polyAddVertex`·`polyRemoveVertex`가 쓰고 `app/gripmenu.ts` `gripOptions` 해치 갈래가 폴리선과 같은
  항목(`addVertexOption`·`removeVertexOption`). 고치기 전 진짜 App 11 가운데 8 틀림(메뉴 null — `tests/app/hatchvertex697.test.ts`: 메뉴·정점 추가 면적
  100 → 110·정점 제거 100 → 50·명령 취소 한 번·DXF·DWG 저장 왕복, 대조 셋). 새 원문 0. 바뀐 동작은 CHANGELOG 697차 절.
  남은 것(698차 — 리드가 나눔): ⓐ 변 가운데 그립(정점 추가·호로 바꾸기·선으로 바꾸기 — 「a linear segment grip has an option to convert the segment
  to an arc, or to add a vertex」, 호 조각은 호 늘이기) ⓑ 원호·타원·스플라인 모서리가 섞인 모서리 경로의 꼭짓점 메뉴(지금은 끌기만 — 그립 id가 선
  모서리 시작점만이라 차례가 바뀜) ⓒ 꼭짓점 둘만 남은 직선 고리(면적 0 — 폴리선 규칙 그대로 남김; AutoCAD 해치 고리 최소 꼭짓점 문장 없음).
  — **풀림 진행(698차 — ⓐ 변 가운데 그립·ⓒ 면을 잃는 편집 거절; ⓑ는 699차)**
- [x] 도면 0의 다시 부르기 · MSPACE 뷰포트 찾기·「모두」 꼴 고르기 범위 한 곳 · 배포 액션 SHA 고정(695차 — 리드가 정함, 사용자 지시 12-11 —
  685차 결정 거리 ②·⑬·⑭와 STEP 494차 맞춤): ② 도면을 모두 닫으면 다시 부를 명령·마지막 점 없음(근거 「AutoCAD does not have a command line in a
  zero document state.」 — `App.recall` = `pickMemoOf(active)`) ⑬ 화면 카메라 `msInfo`가 `DocState.msViewportEntity` 한 곳(결정(12-11 — 원칙: 같은
  셈은 한 곳)) ⑭ 객체 선택 「ALL」·SELECTALL·QSELECT 「전체 도면」·SELECTSIMILAR 범위가 `DocState.allRange` 한 곳(장면 + 편집 겹 · 장면이 없으면
  문서 블록 · 숨긴 객체·보이지 않는 객체 뺌), SELECTSIMILAR 공간은 결정(12-11 — 원칙: 지금 공간 — 682차 그대로) ④ deploy.yml
  `peaceiris/actions-gh-pages`를 v4.1.0 커밋 SHA로(근거 GitHub 「Secure use reference」). 고치기 전 진짜 App ② 5 가운데 3·⑬ 3 가운데 1·⑭ 13칸
  가운데 8 틀림(`tests/app/nodocrecall695.test.ts`·`msvpfind695.test.ts`·`allrange695.test.ts`). 옛 기대 `viewerr270`은 수단만 바꿈,
  `workflow-node24-400`은 SHA 고정 가드를 더함. 바뀐 동작은 CHANGELOG 695차 절.
  다음 후보(695차 셈 — 코드만): ⓐ `allRange`는 장면을 따라 주석 축척 밖 객체(ANNOALLVISIBLE 0이라 그리지 않음)를 빼고, 장면이 없을 때(문서 블록)는
  받음 — AutoCAD ALL이 보이지 않는 주석 객체를 고르는지 근거 먼저 ⓑ 장면이 없을 때 배치의 전체 용지 뷰포트(id 1)를 문서 블록 범위가 받는지
  진짜 App 셈 전 ⓒ 최근 명령·최근 입력 목록은 도면 0이어도 앱 하나 그대로(685차 ⓑ — INPUTHISTORYMODE 「current session」).
  — **ⓐ 결정(12-11 — 원칙: 보이지 않는 객체는 고르지 않음 — 695차 그대로; ANNOALLVISIBLE 도움말은 고르기를 적지 않음) → 풀림(699차 — 장면 전 문서
  블록 길도 그리기와 같은 `annoDisplayFor(…).view`로 뺌, 넷 꼴 4/4 틀림) · ⓑ 풀림(699차 — 받았음(넷 꼴 4/4) → `isPaperView` 한 곳으로 뺌;
  `tests/app/allrange699.test.ts`)**
- [x] 공차의 지시선 하위 스타일($7)·DSTYLE 재지정, 블록 없는 치수 간단 그리기의 숫자 꼴·블록 화살(694차 — 리드가 정함, 사용자 지시 12-11 —
  693차 다음 후보 ⓐ·685차 결정 거리 ⑪·⑫): ⓪ 공차 그림·분해·대칭이 `$7` 하위 스타일(`childStyleSuffix` 한 곳 — 근거 ObjectARX 「Dimension Style
  Families」) ⑪ DXF·DWG 읽기가 공차 DSTYLE 재지정을 풀고(`ToleranceEntity.overrides`) 그림·분해·대칭이 `rawDimVars` 한 곳(근거 DXF 참조 「Dimension
  Style Overrides」) ⑫ 간단 그리기 숫자 `storedDimensionText`·화살 `dimArrowNames` 부모 객체째(결정(12-11 — 원칙: 같은 치수 변수 한 곳)). 고치기 전
  진짜 App ⓪ 9 가운데 3·⑪ 36 가운데 18·⑫ 5 가운데 4 틀림(`tests/app/tolchild694.test.ts`·`dimsimple694.test.ts`). 옛 기대 `dimsimple535` 배율 1 그림 글만
  새 꼴. 바뀐 동작은 CHANGELOG 694차 절.
  다음 후보(694차 셈 — 코드만): ⓐ DIMOVERRIDE(`app/annot2.ts`)는 DIMENSION·LEADER만 골라 공차 재지정은 바꾸거나 지울 수 없음 — AutoCAD DIMOVERRIDE가
  공차를 받는지 근거 먼저 ⓑ 새 공차를 만드는 자리(`annot2-leader.ts`·`leaderold.ts` 지시선 주석 공차·`annot2-misc.ts` TOLERANCE)의 너비·글 높이
  셈이 `$7` 없이 부모 스타일 — 하위 스타일이 있는 도면에서 지시선 왼쪽에 붙인 공차 자리가 그림 너비와 어긋날 것 ⓒ 간단 그리기 글 높이는
  DIMTXT×DIMSCALE — 생성기는 글 스타일 고정 높이를 먼저(`dimVars.txt`).
- [x] DWG 지시선 걸이선 길이를 그림과 같은 치수 스타일 고르기로(693차 — 리드가 정함, 사용자 지시 12-11 — 685차 결정 거리 ⑨·⑩): DWG 읽기
  (`io/dwg/build.ts`)가 덧붙이는 LEADER 걸이선 길이(화살촉 크기 DIMASZ×DIMSCALE — 135차)를 이름만으로 고른 스타일 대신 편집 커널·그림·조회와 같은
  `rawDimVars(…, subtype 'LEADER')`로 셈. ⑨ 풀리지 않는 스타일 핸들(다시 읽은 이름이 빈 글)이면 STANDARD 값(전에는 0.18·1 — 결정(12-11 — 원칙: 같은
  셈 한 곳)), ⑩ 지시선 하위 스타일(`$7`)이 있으면 그 값(전에는 부모 — 근거: ObjectARX 「Dimension Style Families」). 고치기 전 진짜 App(앱 쓰기로 만든
  DWG를 `openFile`로 엶 — 쓰기 문맥이 스타일 핸들을 0·없는 핸들로 씀) ⑨ 8 가운데 4·⑩ 6 가운데 2 틀림(`tests/app/leaderhook693.test.ts`). 옛 기대
  `leaderhook135`·`dimstylepick677`은 그대로. 바뀐 동작은 CHANGELOG 693차 절.
  다음 후보(693차 셈 — 코드만): ⓐ 같은 ObjectARX 문장이 `$7`을 공차(TOLERANCE)에도 쓴다고 함 — `childStyleSuffix`(`edit/dim/vars.ts`)는 `subtype
  'LEADER'`만 `7`이라 공차 그림·조회·편집이 `$7`을 보는지 진짜 App 셈 전 ⓑ 685차 결정 거리 ⑪~⑭ 남음(⑮는 687차에서 풀림).
  — **ⓐ 풀림(694차 — 공차 그림·분해·대칭이 `$7`, 진짜 App 9 가운데 3 틀림) · ⓑ ⑪·⑫ 풀림(694차), ⑬·⑭ 풀림(695차)**
- [x] 다른 도면을 고르면 주소 줄의 `?open=`·`?sample`을 지금 도면에 맞춤 · 그래픽 문맥을 끝내 못 되찾을 때 할 일 안내와 인쇄 줄(692차 — 리드가 정함,
  리드 결정 12-11 — 다른 앱과 판단 맞춤 둘): ① **12-10 결정 「다른 파일을 연 뒤에도 주소에 남은 `?open=` — 그대로(링크가 북마크)」를 고침(리드 결정 12-11 —
  SKP 483과 같은 꼴, 근거: MDN History `replaceState` — 주소는 지금 상태)**: `?open=A`·`?sample`로 연 뒤 B를 열거나 B 탭을 골라도 주소가 그대로라 새로 고침이
  A를 다시 열던 것을 `app/viewlink-app.ts` `syncFileArgs`(`App.activate` 끝 `onActivated` — 열기·탭·닫기 한 곳)로 고침: 663차 `viewBase`의 판정을
  `fileArgs` 한 곳으로 빼 함께 쓰고, 지금 도면을 가리키지 않는 인자만 빼며(다른 인자·해시 그대로) 그 인자가 가리키는 탭으로 돌아오면 되돌림. 링크 도면을
  보는 동안·같은 링크 다시 열기·열기 실패·연 도면 없음은 그대로. 받은 주소는 `openFile`·`addDocument`가 탭을 열기 전에 적음. 고치기 전 진짜 App 6 가운데
  3 틀림(`tests/app/openarg692.test.ts`). ② WebGL 규격 「Await a restorable drawing buffer」(기한 없음)·MDN beforeprint(SKP 480·481 꼴): DWG는 잃은
  동안 2D로 그리지 않아(가드 아님) 「그래픽을 다시 준비하는 중…」이 끝까지 남고 인쇄에 빈 도면 칸만 찍히던 것을 `app/view.ts`로 고침 — 10초 안에 못 되찾으면
  할 일 안내(새 원문 하나·사전 넷, 되찾으면 거둠·잃을 때마다 새 시계)·잃은 동안 도면 캔버스 앞 인쇄 줄(`p.gl-print-note` — 388차 인쇄 덩이만 보임, 새 원문 0).
  고치기 전 진짜 CadView 5 가운데 4 틀림(`tests/app/glstuck692.test.ts`). 옛 기대 `viewlinkbase663`·`viewcmd665`·`contextlost408`·`latecallbacks365`·
  `timing355`는 새 동작으로. 바뀐 동작은 CHANGELOG 692차 절.
  다음 후보(692차 셈 — 코드만): ⓐ 써 보기 `cmd`는 `?sample`을 뺀 뒤에도 주소에 남음(지시대로 「다른 인자 그대로」 — `?sample` 없이는 시작하지 않아
  해는 없음; 예제 탭으로 돌아오면 `?sample`이 되돌아와 새로 고침이 그 명령을 다시 시작 — 692차 전과 같음) ⓑ 언어 바꿈(`app/i18n.ts` 주소 바꿈)과 쥔 조각의
  차례(지금은 바꾼 주소에 되돌림 — 실기 확인 거리) ⓒ 할 일 안내의 「새로 고침」 단추(SKP 480은 글만 — 다른 앱과 함께 정할 거리).
- [x] 잠긴 도면층 객체는 구속 고르기에서 빼고 알림 · 도면층 상태 복원이 잠긴 도면층 뷰포트의 VP 동결을 바꾸지 않게(691차 — 리드가 정함, 리드 결정
  12-11 — 690차 줄 다음 후보 ⓐⓑ): 기하 구속(`app/constraints-pick.ts` `pickCurve`·`pickPoint`, GCSMOOTH 둘째 곡선)·자동 구속(`app/constraints.ts`
  `runAuto` — AUTOCONSTRAIN·GCCOINCIDENT 자동(A))·치수 구속이 잠긴 도면층 객체를 받아 구속을 더하던 것을 `unlockedOnly`(알림 「잠긴 도면층의 객체 n개는
  뺐습니다.」 — 새 원문 0)로 거름(근거 — 포럼 「Object is on a locked layer and cannot be constrained」). 도면층 상태 복원(`app/layerstate-core.ts`)이
  잠긴 도면층인 지금 뷰포트의 VP 동결 목록을 바꾸던 것을 같은 `unlockedOnly`로 고침(근거 없음 — 결정(12-11 — 원칙: 뷰포트 객체를 바꾸는 길이면 잠긴 도면층
  뷰포트는 뺌)). 잠그기 전에 건 구속을 다시 풀 때의 `lockedInStore`는 그대로. 고치기 전 진짜 App 18 가운데 9 틀림(`tests/app/lockconstrain691.test.ts`).
  옛 기대 `lockrest660`·`lockvpi690`은 새 동작으로. 바뀐 동작은 CHANGELOG 691차 절.
  다음 후보(691차 셈 — 코드만): ⓐ DELCONSTRAINT(`constraints.ts`)가 잠긴 도면층 객체에 걸린 구속도 지움 — 구속 지우기가 「수정」인지 AutoCAD 근거 먼저
  ⓑ 도면층 상태 복원의 잠금은 복원 전 뷰포트 도면층으로 봄 — 같은 복원이 그 도면층을 풀 때 VP 동결도 바꿀지(AutoCAD 차례 근거 먼저)
  ⓒ PARAMETERS 관리자에서 잠긴 객체에 걸린 치수 구속 값을 바꾸면 풀이가 잠긴 객체를 움직이지 않아 실패 알림 — AutoCAD 알림 꼴 근거가 있으면.
- [x] LAYVPI·도면층 관리자 VP 동결이 잠긴 도면층 뷰포트를 바꾸지 않게 · 구속 풀이의 잠긴 객체 셈 한 곳(690차 — 리드가 정함, 사용자 12-11 「근거는
  찾아서 해결하고 멈추지말고 계속 차수 진행해」 — 685차 결정 거리 ① = 660차 ⓐⓑⓒ): ⓐ LAYVPI(`app/vpcmds.ts`)가 다른 뷰포트 가운데 잠긴 도면층 뷰포트도
  동결하고, 도면층 특성 관리자 필터 문맥 메뉴 「뷰포트 — 동결·동결 해제」(`app/layerfilter-core.ts`)가 잠긴 도면층인 지금 뷰포트의 동결 목록을 바꾸던 것을
  VPLAYER와 같은 `changeableVps`·`unlockedOnly`로 고침(근거 — LAYVPI 도움말 「automates the process of using VP Freeze in the Layer Properties Manager」 +
  660차 원칙). ⓒ 잠금은 뷰포트 자신의 도면층(포럼 받아들여진 답) — 동결할 도면층의 잠금은 보지 않음(가드). ⓑ DIMCONSTRAINT 각도·선형 객체(과도 구속
  대화 상자 길)·ROTATE 뒤 다시 풀기는 잠긴 선을 움직이지 않음(가드) — 같은 셈 몸 두 곳(`constraints-pick`·`constraints-hook`)을 `constraints-hook`
  `lockedInStore(st, adding)` 한 곳으로 모음. 고치기 전 진짜 App 13 가운데 3 틀림(`tests/app/lockvpi690.test.ts`). 바뀐 동작은 CHANGELOG 690차 절.
  다음 후보(690차 셈 — 코드만): ⓐ 도면층 상태 복원(`app/layerstate-core.ts` — 현재 뷰포트 VP 동결을 복원할 때 그 뷰포트가 잠긴 도면층이어도 동결 목록을
  바꿈; 도면층 표 바꿈과 한 묶음이라 갈래 판단 섞임 — 근거 먼저) ⓑ **리드 판단 거리(새 근거)**: 잠긴 도면층 객체에 구속을 더하는 것 — Autodesk 포럼
  「Dimensioning off of a locked layer」에 AutoCAD 오류 「Object is on a locked layer and cannot be constrained」(검색 요지, 원문 403)가 여럿 적힘 — 12-10
  결정(그대로: 움직이지 않는 객체로 셈)과 부딪침; 거르면 GEOMCONSTRAINT·AUTOCONSTRAIN·DIMCONSTRAINT 고르기와 660차 시험이 함께 바뀜.
  — **ⓐ 결정(12-11 — 원칙: 뷰포트 객체를 바꾸는 길이면 잠긴 도면층 뷰포트는 뺌; Layer States Manager 「… are set to VP Freeze」·잠긴 뷰포트 문장
  없음) · ⓑ 풀림(691차 — 근거: 포럼 「Object is on a locked layer and cannot be constrained」, 리드 결정 12-11; 구속 고르기·자동 구속에서 잠긴 객체를
  빼고 알림, 진짜 App 18 가운데 9 틀림 `tests/app/lockconstrain691.test.ts`)**
- [x] 복사한 주석 객체의 필드 사전·분해로 드러난 안쪽 주석 객체의 축척 표현(688차 — 리드가 정함, 사용자 12-11 「근거는 찾아서 해결하고 멈추지말고
  계속 차수 진행해」 — 687차 위험 ⓑ·685차 결정 거리 ⑤): ⓪ 필드(ACAD_FIELD) 붙은 주석 문자 붙여넣기를 진짜 App으로 셈 — 687차 뒤 사본은 관리자만·원본
  필드 그대로(주석 아닌 문자와 같음 — 가드); 같은 셈에서 같은 도면 COPY가 필드 사전을 원본과 함께 쥐던 것을 고침(`edit/annoscale/edit.ts` `cloneChain`이
  관리자 밖 항목을 잇지 않음 — 9 가운데 1 틀림, `tests/app/annofieldpaste688.test.ts`). ⑤ EXPLODE·-INSERT `*이름`으로 드러난 안쪽 주석 블록 참조·주석
  문자가 블록 정의 안 그 객체의 축척 표현을 지키게 고침(`edit/geom/xannot.ts` `explodedFrom` → `app/annoscale-core.ts` `findCopySource` → 닮음 변환
  `cloneRecordsForCopy`; 바깥이 주석이면 짝을 지움). 근거 EXPLODE 도움말 「… exploding the block exposes the polyline or nested block object」·「Other scale
  representations are removed.」. 고치기 전 진짜 App 7 가운데 4 틀림(`tests/app/explodenested688.test.ts`). 바뀐 동작은 CHANGELOG 688차 절.
  다음 후보(688차 셈 — 코드만): ⓐ 복사·붙여넣기 사본은 이제 주석이든 아니든 ACAD_FIELD를 버림(표시 글·앱 필드 OPENCAD_FIELD만 따라감) — AutoCAD는
  사본에 제 필드를 줌(FIELD 사슬 복제·FIELDLIST 등록 — 큼, 읽은 도면의 필드를 앱 필드로 바꾸는 길이 없음) — **풀림(764차 — 같은 도면의 사본은 제 필드를 받음)** ⓑ 분해 짝의 닮음 변환은 바깥 참조
  배율 x만 봄(비균등 배율 바깥 블록 — COPY 길과 같은 셈, 진짜 App 셈 전) ⓒ BURST(값 남김 분해)도 같은 `mapBlockContents`를 지나 짝이 생김(셈 전).
- [x] 붙여넣은 주석 문자의 축척마다 자리·COPYCLIP 뒤 원본을 바꾼 꼴(687차 — 리드가 정함, 사용자 12-11 「근거는 찾아서 해결하고 멈추지말고
  계속 차수 진행해」 — 685차 결정 거리 ③·⑮): 복사할 때 문자(TEXT·MTEXT)의 축척 표현 레코드 사본을 클립보드에 담고(`edit/annoscale/edit.ts`
  `clipRecordsOf`·`app/annoscale-core.ts` `ClipScales.records`), PASTECLIP·PASTEORIG·PASTEBLOCK은 같은 도면·다른 도면·잘라 냄 모두 그 사본을 받는
  도면 축척 핸들로 바꿔 복사한 때 객체 → 사본만큼 옮겨 씀(`adoptClipRecords` — 확정 고리 `fromClip` 한 곳). 근거 ANNORESET 「The location of each
  scale representation … can be adjusted using grips.」·「About Using the Clipboard」 「It retains all relevant object information」·「… stores
  them on the Clipboard.」. 고치기 전 진짜 App 9 가운데 6 틀림(`tests/app/clipreps687.test.ts`). 바뀐 동작은 CHANGELOG 687차 절.
  다음 후보(687차 셈 — 코드만): ⓐ 주석 블록 참조(블록 참조 레코드·한 줄 속성 레코드)·치수·해치·다중 지시선은 그대로 — 다른 도면·잘라 냄이면 나머지
  표현이 지금 표현 자리(치수는 다시 그림)에서 시작하고, 같은 도면이면 붙일 때의 원본 레코드(683차 `live`)라 COPYCLIP 뒤 원본 변경이 따라옴(문자와
  같은 셈 `clipRecordsOf`를 넓히는 길 — 속성은 참조마다 사슬이 따로라 함께 셈) ⓑ 같은 도면 문자 사본은 이제 새 확장 사전에 주석 관리자만 넣음 —
  전에는 `cloneRecordsForCopy`가 관리자 밖 항목(필드 사전 등)을 원본과 같은 핸들로 가리켰음(다른 도면 붙여넣기·주석 아닌 문자 복사와 같아짐 —
  필드 붙은 주석 문자 복사를 진짜 App으로 셈 전). — **가드(688차 — 같음·나아짐: 필드 붙은 주석 문자 붙여넣기는 같은 도면·다른 도면·잘라 냄 모두
  사본 관리자만·원본 필드 그대로 = 주석 아닌 문자; 같은 셈에서 드러난 같은 도면 COPY의 필드 사전 공유는 `cloneChain` 고침,
  `tests/app/annofieldpaste688.test.ts`)**
- [x] 블록으로 붙여넣기한 블록 안 주석 객체의 축척 표현·다른 도면에 붙인 주석 블록 참조 크기(686차 — 리드가 정함, 사용자 12-11 「근거는 찾아서
  해결하고 멈추지말고 계속 차수 진행해」 — 685차 결정 거리 ⑦·④): ⑦ PASTEBLOCK·오른쪽 버튼 끌어 놓기 [블록으로 붙여넣기](`app/modify.ts`
  `pasteAsBlock`)를 `pasteWithScales`로 감싸고 확정 고리(`app/annoscale-core.ts` `annotateTransaction`)에 붙여넣는 중 새 블록 정의 갈래를 더해, 블록 안
  사본도 같은 도면 원본이 그대로면 그 레코드·아니면 클립보드 표현을 받게 고침(보이는 표현은 참조를 넣는 지금 공간 축척). 근거 「Nonannotative blocks can
  contain annotative objects」. 고치기 전 진짜 App 10 가운데 6 틀림(`tests/app/pasteblockanno686.test.ts`). ④ 「About Scaling Annotation」 두 문장대로
  지금 동작이 맞음 — 진짜 App 6 가운데 0 틀림, 가드(`tests/app/pasteinsertsize686.test.ts`). 바뀐 동작은 CHANGELOG 686차 절.
  다음 후보(686차 셈): ⓐ BLOCK 남김 꼴(`app/blockdefine.ts` `defineBlockOps` 남김 — 사본의 확장 사전을 지움)도 블록 안 주석 표현 0(진짜 App 셈 — 같은
  시험 (ㅊ)); 그 확정은 배치 블록 작업이 없어 확정 고리 문턱(`annotateTransaction` 첫 줄)을 넘지 못함 — 원본 레코드를 옮기는 길(`cloneRecordsForCopy`)을
  어디에 둘지 함께 ⓑ 블록 안 주석 객체는 붙일 때만 지금 축척 표현을 고르고, 뒤에 CANNOSCALE을 바꾸면 따라가지 않음(`setCannoscale`은 모형 공간 객체만 —
  블록 안 주석 객체 표시 규칙 셈 전).
- [x] 보기 링크가 지금 도면이 아닌 주소의 파일 인자를 담던 것(663차 — 리드가 정함, STEP 484·485차에서 온 꼴): `?open=A`·`?sample`로 연 뒤 다른 도면 B에서
  복사한 보기 링크가 `?open=A#view=…`라 받는 사람의 앱이 A에 B의 보기를 얹던 것을 `app/viewlink-app.ts` `viewBase`(`?open`은 `DocState.sourceUrl`과
  같을 때만, `?sample`·`cmd`는 예제일 때만 — 거르기는 `app/openurl.ts` `withoutQuery` 한 곳)로, 그때도 「파일은 담지 않으니」이던 알림을 링크가 파일
  인자를 담으면 「받는 사람이 누르면 이 앱에서 같은 파일을 열고 이 보기로 맞춥니다」로 고침. 주소 줄은 그대로(리드 결정 12-10 — **고침(692차 — 리드 결정
  12-11: 주소 줄도 같은 판정으로 지금 도면에 맞춤)**). 고치기 전 진짜 App 6 가운데
  3 틀림(`tests/app/viewlinkbase663.test.ts`). 바뀐 동작은 CHANGELOG 663차 절.
  다음 후보(663차 셈 — 코드만): ⓐ 예제 그대로 복사한 보기 링크는 써 보기 `cmd`도 담아 받는 사람의 앱이 그 명령을 시작함(`editor.ts` `?sample&cmd=` —
  보기 링크에 한 번 쓰는 인자를 둘지는 근거 먼저 — **풀림(665차 — 리드 처리 원칙: 남에게 주는 보기 링크는 지금 도면과 보기만, `cmd`는 늘 뺌)**) ⓑ 「링크 복사」(`app/openurl.ts` `copyOpenLink` — `openUrlLink(location.href, …)`, site-kit 규칙)가 주소 줄의
  다른 `?sample`·`cmd`를 함께 담는지 진짜 App으로 셈(담으면 site-kit 후보 — openurl.ts 받기 규칙은 바꾸지 않음) — **풀림(674차 — 셈 0: site-kit
  `openUrlLink`가 물음·조각을 비우고 지금 도면의 `?open=`만, 가드 `tests/app/openlinkargs674.test.ts`)**.
- [x] 뷰포트 동결 도면층의 마지막(L)·리스프 객체 하나 물음의 다른 공간 객체(662차 — 리드가 정함, 사용자 결정 12-10 「오토캐드와 같은 방향으로」 — 657차 결정
  거리 ⑦·⑨): 배치 뷰포트 안(MSPACE)에서 그 뷰포트에 VP 동결한 도면층 객체를 객체 선택 「L」·`(ssget "L")`이 고르던 것을 「보이는 객체」 셈 한 곳
  (`app/docstate.ts` `shown` — MSPACE 뷰포트 동결 목록도 봄; 뷰포트 객체 찾기는 `msViewportEntity` 한 곳, `currentViewport`도 씀)으로, 리스프 `command`가
  객체 하나 물음(FILLET 등)에 다른 공간 객체 이름을 넣으면 받던 것을 652차 `inSpace`(`app/lisp-host.ts`)로 고침. 고치기 전 진짜 App 7 가운데 3 틀림
  (`tests/app/vpfrozenlast662.test.ts`). entlast·모형 탭·종이 공간은 그대로. 바뀐 동작은 CHANGELOG 662차 절.
  다음 후보(662차 셈 — 코드만): ⓐ 객체 선택 「ALL」·`(ssget "A")`(`allPick`·`thawed`)는 MSPACE 뷰포트 동결을 안 봄 — SELECT 「All … except those
  objects on frozen … layers」의 frozen이 VP 동결도 뜻하는지 근거 먼저 **풀림(681차 — AutoCAD처럼; VPLAYER Freeze도 같은 낱말·그 뷰포트에서 같은 결과, `DocState.vpFrozen` 한 곳)** ⓑ `app/view.ts` `msZoom`·`msInfo`(CadView — MSPACE 뷰포트 변환)도 뷰포트 객체를
  찾는지 Read로 보고, 그렇다면 `DocState.msViewportEntity`로 모을지(같은 셈 두 곳 — 동작 같음). — 679차 셈(코드): `msInfo`는 핸들 색인으로
  따로 찾으나 핸들·배치 이름 대소문자로 갈리는 꼴 0(아래 679차 줄) — 모으지 않음, 같은 셈 두 곳은 다음 후보로 남김.
- [x] 마지막 점·다시 부를 직전 명령을 도면마다(661차 — 리드가 정함, 사용자 결정 12-10 「오토캐드와 같은 방향으로」 — 657차 결정 거리 ⑤): `App.lastPoint`·
  `lastCommand`가 앱 하나라 도면 B에서 `@` 상대 좌표·LINE Enter 이어 그리기·리스프 LASTPOINT·Enter 다시 부르기가 도면 A의 점·명령을 쓰던 것을 648차
  문서마다 기억(`app/app.ts` `pickMemoOf`)의 두 칸으로 고침(AutoCAD MDI — 도면마다 따로, LASTPOINT 「Saved in: Not-saved」). 고치기 전 진짜 App 9 가운데 8 틀림
  (`tests/app/lastdoc661.test.ts`). 새 도면은 앱의 「없음」 동작 그대로, 도면이 하나도 없을 때는 옛 동작(마지막으로 쓴 값 — 270차 시험). 공간(모형·배치)마다는
  나누지 않음(「current space」는 좌표 표현 뜻). 바뀐 동작은 CHANGELOG 661차 절. 660차 결정 거리(잠긴 객체에 구속 더하기)는 **결정(12-10 — 그대로)**을 적음.
  다음 후보(661차 셈 — 코드만): ⓐ 명령 중 친 최근 입력(`recentInputs` — 오른쪽 클릭 최근 입력)·최근 명령(`recentCommands`)이 앱 하나 — AutoCAD가 도면마다
  두는지 근거 먼저(INPUTHISTORYMODE 등) ⓑ 도면이 하나도 없을 때의 다시 부르기(옛 동작 그대로 둠) — AutoCAD 도면 없는 상태 근거가 있으면.
- [x] 잠긴 도면층의 남은 길(660차 — 리드가 정함, 사용자 결정 12-10 「오토캐드와 같은 방향으로」 — 659차 다음 후보 ⓐ~ⓓ): MVSETUP 뷰포트 축척(S)과
  VPLAYER 전체(A)·현재 제외(X)·현재(C)·새 동결(N)이 잠긴 도면층 뷰포트를 바꾸던 것을 659차 거르기 한 곳(`app/vpcmds.ts` `changeableVps` — MVSETUP은
  `pickViewports`)으로 고침(VPLAYER 도움말 잠금 문장 없음 — 원칙). 구속 명령(AUTOCONSTRAIN·뒤에 고른 GCPARALLEL 등)이 처음 구속하는 잠긴 도면층 객체를
  움직이던 것을 `lockedInStore(app, adding)`으로 고침. 고치기 전 진짜 App 15 가운데 7 틀림. 해치 경계 고르기·REFSET·GROUP은 가드. 바뀐 동작은 CHANGELOG 660차 절.
  결정 거리: 잠긴 도면층 객체에 구속을 더할지(기하 구속 도움말 잠금 문장 없음 — 참조만 함 ↔ 구속 더함 = 바꿈, 원칙끼리 부딪침 — 리드가 정함).
  **결정(12-10 — 그대로: 잠긴 객체 기하는 안 바뀜)**(구속을 더해도 `lockedInStore`가 잠긴 객체를 움직이지 않는 객체로 셈 — 잠금 원칙은 객체 기하·특성에 대한 것으로 봄; 661차가 적음)
  → **풀림(691차 — 근거: Autodesk 포럼 「Dimensioning off of a locked layer」의 AutoCAD 오류 「Object is on a locked layer and cannot be constrained」,
  리드 결정 12-11; 구속 고르기·자동 구속에서 잠긴 객체를 빼고 알림 — `tests/app/lockconstrain691.test.ts`)**
  다음 후보(660차 셈 — 코드만): ⓐ LAYVPI(`vpcmds.ts` — 다른 뷰포트에 `freezeOps`)·도면층 특성 관리자의 뷰포트 동결 칸이 잠긴 도면층 뷰포트 동결 목록을
  바꾸는지 진짜 App으로 ⓑ 치수 구속(DIMCONSTRAINT·DCLINEAR)의 잠긴 선 — 같은 고침을 지나나 진짜 App 셈 0(과도 구속 물음 대화 상자 길)
  ⓒ `constraints-hook.ts` `lockedInStore(st)`가 `constraints-pick.ts`와 같은 셈을 따로 둠(편집 따라가기 — 기록만 세는 것이 맞는지 함께).
- [x] 잠긴 도면층의 뷰포트·그리기 순서(659차 — 리드가 정함, 사용자 결정 12-10 「오토캐드와 같은 방향으로」 — 657차 결정 거리 ①~④): 도면층 잠금 도움말
  「When a layer is locked, none of the objects on that layer can be modified until you unlock the layer.」대로 바꾸는 길은 거름 — MVIEW 켜기·끄기·
  뷰 잠금과 VPLAYER 뷰포트 선택(S)(`app/vpcmds.ts` `pickViewports` 한 곳, VPLAYER ? 조회는 `inquiry`로 받음)·TEXTTOFRONT·HATCHTOBACK(`unlockedOnly`).
  고치기 전 진짜 App 14 가운데 5 틀림. 바뀐 동작은 CHANGELOG 659차 절. CONVERTPSTYLES는 그대로(원칙 부딪침) — **결정(12-10 — 그대로: 도면 단위 변환)**.
  다음 후보(659차 셈 — 코드만): ⓐ AUTOCONSTRAIN과 구속 명령 전체(한 객체 고르기 `pickCurve` 포함)가 잠긴 객체를 `lockedInStore`(움직이지 않는 객체)로
  받음 — 구속을 더하는 것이 「수정」인지 함께 ⓑ MVSETUP 축척(S)(`app/filecmds-layout.ts`)이 잠긴 도면층 뷰포트 축척을 바꾸는지 진짜 App으로
  ⓒ VPLAYER 전체(A)·현재(C)·현재 제외(X)·새 동결(N)은 객체 고르기가 아니라 잠긴 도면층 뷰포트도 바꿈 — AutoCAD 동작 근거 먼저
  ⓓ 해치 경계 고르기·REFSET·그룹 구성원(바꾸지 않는 길 — 받음) 가드. (660차가 처리 — ⓐ 잠긴 객체 움직임은 풀림·구속 더하기는 결정 거리, ⓑ·ⓒ 풀림, ⓓ 가드)
- [x] 객체 선택 「ALL」·리스프 `(ssget "A")` 도면층 규칙(658차 — 리드가 정함, 사용자 결정 12-10 「오토캐드와 같은 방향으로」 — 657차 결정 거리 ⑥·⑧):
  객체 선택 ALL은 AutoCAD SELECT 「All … except those objects on frozen or on locked layers.」대로 끈 도면층 객체는 고르고 동결·잠긴 도면층
  객체는 뺌(`DocState.allPick` — ALL 갈래의 장면·편집 겹 객체). ssget 「A」(「All objects are selected.」)는 「:L」(「Allows for the selection of
  unlocked layers only.」)이 따로 있고 「X」만 끔·동결까지 받으니 동결 도면층만 뺌(`DocState.thawed` — `allPick`도 이것을 씀; 리드 판단).
  고치기 전 진짜 App 4 가운데 4 틀림(ERASE 「ALL」이 끈 도면층 선을 남김·SELECT 「ALL」이 잠긴 도면층 선을 고름·`(command "ERASE" (ssget "A") "")`가
  동결한 도면층 선을 지움·`(ssget "A")` 4개 → 3개). 바뀐 동작은 CHANGELOG 658차 절. 마지막(L)은 `shown` 그대로.
  다음 후보(658차 셈 — 코드만): ⓐ 다른 고르기 길(QSELECT·SELECTSIMILAR·FILTER·-LAYER 등 「모두」 꼴)이 끈·동결·잠긴 도면층을 어떻게 다루는지 —
  각 도움말 근거 먼저 **풀림(682차 — QSELECT 전체 도면·SELECTSIMILAR·SELECTALL은 ALL 규칙 `allPick`, FILTER·`(ssget "X")`는 그대로, -LAYER 꼴 없음)** ⓑ 657차 결정 거리 ①~⑤·⑦·⑨~⑫는 decisions-1210 처리 표대로 659~661차.
- [ ] DWG 후보 바닥·사용자 결정 거리 모음(657차 — 작업자가 고름, 656차 다음 후보 ①·②): 앱 코드 0. 주석 블록 참조(INSERT)의 축척 복사를 진짜 App으로 셈
  (`tests/app/annoinsertcopy657.test.ts` 첫 꼴 8개 가운데 5 틀림 — SCALE 복사(C) 둘·그립 축척 복사·이전 선택/지금 고름 뒤 -INSERT 배율 1 둘). 주석 블록 참조는
  주석 표지가 블록 정의에만 있어 새 참조와 복사본을 `findCopySource`가 가를 수 없고(문자는 복사본이 표지를 들고 옴), 복사 길은 확장 사전을 떼며, 남은 단서는
  확정 이름뿐(새 참조를 만드는 자리 13곳) — 축척을 빼고 찾으면 새 참조 엇갈림이 모든 배율로 넓어져 고치지 않음(→ 667차에 풀림 — 복사 길 `copyEntity`가
  복사본 → 원본 객체 짝을 적고, 짝 없는 블록 참조는 새 참조로 봄; 틀린 꼴 다섯은 `tests/app/annocopypair667.test.ts`). 맞는 꼴 넷만 가드(COPY·복사 없는 SCALE·
  -INSERT 배율 2·고른 것 없는 -INSERT — 4 통과). 643~657차 결정 거리(줄 · 요약 · 정해야 할 것 · 풀리는 근거):
  ① 646차 — MVSETUP 뷰포트 축척(S)·해치 경계 고르기·REFSET·그룹 구성원이 잠긴 도면층 객체를 받음 · 빼야 하는지 · AutoCAD가 이 길에서 잠긴 도면층을 빼는 도움말.
  **해치 경계 고르기·REFSET·그룹 구성원은 그대로(659차 — 바꾸지 않는 길, AutoCAD 원칙) + 가드(660차 — `tests/app/lockrest660.test.ts`) · MVSETUP 축척(S)은 풀림(660차 — AutoCAD처럼, `pickViewports`)**
  ② 646·647차 — TEXTTOFRONT가 잠긴 도면층 문자·치수의 그리기 순서를 바꿈 · 그리기 순서도 「수정」인지 · DRAWORDER·TEXTTOFRONT 잠금 도움말. **풀림(659차 — AutoCAD처럼; HATCHTOBACK 함께)**
  ③ 647차 — CONVERTPSTYLES(도면 전체 변환)·AUTOCONSTRAIN(`lockedInStore`)이 잠긴 도면층 객체도 바꿈 · 뺄지 · 두 명령의 잠금 도움말.
  **CONVERTPSTYLES는 결정(12-10 — 그대로: 도면 단위 변환) · AUTOCONSTRAIN·구속 명령이 처음 구속하는 잠긴 객체를 움직이던 것은 풀림(660차 — `lockedInStore`가 더하는 구속까지 셈), 잠긴 객체에 구속을 더할지는 결정 거리(공식 문장 없음 — 원칙끼리 부딪침) → 결정(12-10 — 그대로: 잠긴 객체 기하는 안 바뀜) → 풀림(691차 — 포럼 근거로 AutoCAD처럼 거름)**
  ④ 648차 — MVIEW 켜기·끄기·뷰 잠금·`pickVps`(S)가 잠긴 도면층 뷰포트 특성을 바꿈 · 뺄지 · MVIEW 잠금 도면층 도움말. **풀림(659차 — AutoCAD처럼)**
  ⑤ 649차 — 마지막 점(`lastPoint`)·다시 부르기(`lastCommand`)를 도면마다 둘지 · App 하나 ↔ 문서마다 · LASTPOINT 「Not-saved」 밖의 MDI 동작 근거. **풀림(661차 — AutoCAD처럼; 도면마다 `pickMemoOf`)**
  ⑥ 650차 — ALL이 AutoCAD는 끈 도면층을 고르고 잠긴 도면층을 뺌(이 앱은 반대) · ALL 규칙 · SELECT ALL 도움말 글 뜻 확인. **풀림(658차 — AutoCAD처럼)**
  ⑦ 650~653차 — 뷰포트마다 동결(VP 동결)한 도면층의 마지막(L) · 빼야 하는지 · SELECT 「frozen」이 VP 동결도 뜻하는지. **풀림(662차 — AutoCAD처럼; 「보이는」 = 그 뷰포트에서 보이는 것, `DocState.shown`이 MSPACE 뷰포트 동결 목록도 봄 — ssget 「L」 함께)**
  ⑧ 652·653차 — 리스프 `(ssget "A")`를 지금 공간만으로 · ⑥과 함께 · ssget 「A」·「X」 공간 규칙 도움말. **풀림(658차 — AutoCAD처럼)**
  ⑨ 653차 — 리스프 「객체 하나」 물음(`lisp-host` `entity` 갈래)에 다른 공간 객체 이름 · 받을지 · AutoLISP가 그때 내는 것. **풀림(662차 — AutoCAD처럼; 652차 선택 세트와 같은 `inSpace`로 거르고 이미 있는 「객체가 없습니다」 — AutoCAD 원칙, 문장 없음)**
  ⑩ 656차 — 다른 도면에서 붙여넣은 주석 객체가 지금 공간 축척 하나만 받음 · 원본 도면 축척을 들여올지 · PASTECLIP 주석 축척 도움말.
  **풀림(666차 — AutoCAD처럼; 클립보드가 원본 도면 축척 표현을 들고 와 이름으로 맞춤, 받는 도면 목록에 없는 축척은 더함 — `pasteWithScales`)**
  ⑪ 657차 — 주석 블록 참조 축척 복사가 1:2를 잃고, 새로 넣은 참조가 이전·지금 선택의 같은 배율 참조 축척 목록을 받음 · 복사와 새로 넣기를 무엇으로 가를지
  (복사 길이 원본 핸들·확장 사전을 들고 오게 — 큼 / 확정 이름 목록 — 빠진 길 위험) · 사용자가 길을 고르면 풀림.
  **풀림(667차 — AutoCAD처럼; `copyEntity`가 복사본 → 원본 객체 짝을 적고 `findCopySource`가 그 짝을 먼저 — 축척 복사본도 제 원본 축척, 짝 없는 블록 참조는 새 참조라 지금 축척)**
  ⑫ 656·657차 — 축척 복사본 높이가 다른 같은 글 원본 높이와 우연히 같으면(2.5 ×2 = 5) 그 원본을 고름 · 짝 단서(변환·자리)를 둘지 · ⑪과 같은 길이면 함께 풀림.
  **풀림(667차 — AutoCAD처럼; ⑪과 같은 복사본 → 원본 짝 — 짝 원본이 있으면 내용·높이를 견주지 않음)**
- [x] 다중 지시선 스플라인 지시선 분해의 첫 화살촉 방향(583차 — 582차 다음 후보 조각, 리드가 정함): 그리기는 맞춤 곡선 첫 표본 현(`render/build.ts:2233~2249`),
  분해(`edit/geom/explode.ts` `explodeMLeader`)는 첫 두 점의 현이라 첫 구간이 굽으면 분해 뒤 화살촉이 그림과 다른 쪽(점 셋 약 18도·넷 약 28도).
  이제 582차 `explodeLeader`처럼 곡선을 한 번 지어 SPLINE과 화살촉에 함께 쓰고 방향은 둘째 조정점 쪽(시작 접선). 고치기 전 3/8 실패(가드 다섯 —
  굵은 표본 둘·곧은 다중 지시선·점 둘 스플라인·지시선 안 보임은 같음), 시험 `tests/app/mlsplinearrow583.test.ts`.
- [x] 아주 작은 배율(1e-7) 블록 참조 안의 세계 길이 절대 문턱(529차, SKP 428·429차에서 온 꼴): 같은 블록을 배율 1·1e-7로 넣어 견주니(SCALE·INSERT가 만드는 정상 배율)
  지시선 화살촉 판정(`render/build.ts` `leader` `seg > 1e-9`)만 세계 길이라 짧은 지시선의 화살촉이 말없이 빠졌다(삼각형 1 → 0) — 이제 블록 단위(`1e-9 × planarScale`)로 견줌.
  선·원·호·타원·볼록/너비 폴리선·SOLID·스플라인·대시 선·점·해치 넷 꼴은 고치기 전에도 같았다(가드, 시험 `tests/render/tinyscale529.test.ts`, 새 훑기 0).
  남은 갈래: 생성 화살촉 크기(DIMASZ × DIMSCALE)가 참조 배율을 따르지 않음 — 지시선(`leader`)·치수 블록 없는 치수(`simpleDimension` — 글 높이도)·MLEADER(`arrowSize * 1`),
  1e-12 문턱은 1e-7 배율에서 블록 단위 1e-5 아래 꼴만 닿음(코드 읽기 — 시험 안 함), 남은 earcut 직접 부름(`render/hatch.ts` 하나 — 넘치는 좌표, 판단 섞임).
- [x] 블록 참조 안 지시선의 생성 화살촉 크기(530차, 529차 남은 갈래의 한 길): `render/build.ts` `leader`가 화살촉을 변환 뒤 세계 좌표에서 DIMASZ × DIMSCALE 크기로 그려
  배율 0.5·2·1e-7·축마다 다른 배율로 넣은 블록 안 화살촉이 블록과 함께 줄지 않았다(1e-7에서 상자/배율 1800000, 배율 1은 10) — 이제 블록 좌표에서 만들어 참조 행렬을 곱함
  (AutoCAD는 블록 안 객체를 참조 변환째 그린다, 시험 `tests/render/leaderarrow530.test.ts`, 새 훑기 0). 대칭 복사·배율 1은 고치기 전에도 같았다(가드).
- [x] 블록 참조 안 다중 지시선(MLEADER) 화살촉(531차, 530차 남은 두 길의 하나): `render/build.ts` `mleader`가 화살촉을 세계 좌표 끝점·배율 없는 문맥 크기로 그려
  배율 0.5·2·1e-7·축마다 다른 배율·회전으로 넣은 블록 안 화살촉이 줄지 않고, 한쪽만 뻗은 블록 화살촉은 대칭 복사에서 뒤집히지 않았다 — 이제 블록 좌표에서 만들어 참조 행렬을 곱함
  (530차 지시선 길, 크기는 만들 때 주석 축척을 곱한 저장 값이라 두 번 곱하지 않음, 시험 `tests/render/mleaderarrow531.test.ts`, 새 훑기 0). 맨 위·배율 1·기본 화살촉 대칭은 고치기 전에도 같았다(가드).
- [x] 그리지 않을 객체에 그리기 알림이 함께 붙던 것(532차, NC 418차에서 온 꼴): `render/build.ts`가 「…로 그렸습니다」 알림(스플라인 차수·맞춤점, 선종류 대시, 블록 없는 치수,
  해치 채우기·무늬, OLE 틀)을 그리는 동안 세고 494·497차 판정(`dropIfBeyond`)이 그 뒤에 와서, ±1E300 밖이라 빼는 객체에도 알림이 `entity.failed`와 함께 세어졌다 —
  이제 그리기 알림은 따로 쌓았다가 객체가 표시 목록에 들어갈 때만 옮김(시험 `tests/robust/drawnote532.test.ts`, 새 훑기 0). 보통 좌표 객체·배율 1E300 참조 안 스플라인은 고치기 전에도 같았다(가드).
  남은 갈래: 메모리 부족으로 빠진 객체(`entity.memory_dropped`)·그리다 예외로 멈춘 객체의 그리기 알림(반쯤 그린 조각을 둘지와 함께 — 판단 거리; 533차 셈: 다른 빼는 판정 가운데
  예외만 1자리, `blockSpent`·`scene.piece_limit`은 객체를 빼지 않아 0 — 코드 읽기), MLEADER 내용 배율은 533차가 셈(아래).
- [x] 블록 참조 안 다중 지시선(MLEADER) 내용·연결선(533차, 531·532차가 미룬 셈): 연결선(도그레그 길이)·여러 줄 문자(글 높이·문자 틀 착지 간격)·블록 내용이
  배율 0.5·2·1e-7·축마다 다른 배율·회전·대칭 복사로 넣은 블록 안에서 상자 ÷ 배율·조각·글자 수가 배율 1과 같음 — 고치기 전에도 참조 변환째 그려 셈 0
  (가드, 시험 `tests/render/mleadercontent533.test.ts`, 앱 코드 바꿈 0).
- [x] 치수 블록 없는 치수의 간단한 그림(535차, 531차가 남긴 생성 화살촉 크기의 길): `render/build.ts` `simpleDimension`(생성기가 빈 결과·예외일 때만 닿음 — 자연 입력은
  종류 7(`dimension.unknown_type`)뿐, 한 점 회전 치수·반지름 0 치수는 생성기가 그림)이 정의점만 참조 행렬로 옮기고 화살촉(DIMASZ)·글 높이(DIMTXT)는 세계 크기, 회전 치수의 각·글 방향은 세계 각이라
  배율·축마다 다른 배율·대칭·회전으로 넣은 블록 안에서 블록과 함께 줄거나 돌지 않았다(고치기 전 셈: 종류 7 변환 다섯 가운데 4, 생성기를 빈 결과로 바꾼 여섯 꼴 × 변환 다섯 30 가운데 25) —
  이제 블록 좌표에서 셈하고 선·화살촉(`arrowAt` xf — 530차 길)·글에 참조 행렬을 곱함(시험 `tests/render/dimsimple535.test.ts`, 배율 1 최상위 그림은 고치기 전과 같음 — 대조).
- [ ] 생성 화살촉 크기 줄기의 그 밖: 배율 1e300 INSERT 뒤 넘침(SKP 431·432차 꼴) — 531차 셈: 짧은 선은 497 거르개가 `entity.failed`로 빼 상자·스냅에 비유한 수 0(놓인 좌표 1e300은 유한 — 그릴지는 판단 거리),
  1e-12 문턱 셈(529차 남은 일), 남은 earcut 직접 부름(`render/hatch.ts`).
- [ ] 512차에 보고 둔 것 — (1) 좌표 한도 밖 `$LIMMIN`·`$LIMMAX`: `commands.ts` `zoomLimitsOf`·`app.ts`·`util2-misc.ts`·`vpzoom.ts`·`plot.ts` 다섯 길이라 한 갈래(ZOOM 전체)만 고르기 — 한도 값을 정해야 해 결정 거리.
  (2) 못 읽는 수 칸의 남은 갈래: 객체의 다른 실수 칸(110~149·210~239 돌출 방향·460~469)·정수 칸 170~179·공통 칸(색 62·보이기 60·공간 67)·표(`tables.ts`)·객체 구역(`objects.ts`)·HEADER 점 변수(`reader.ts` `readHeader`)·이진 DXF의 NaN 실수.
  XCLIP 경계의 남은 갈래(514차): 값은 유한한데 곱이 넘치는(1E300 × 1E300) 경계·삽입 변환은 그리기에서만 드러나 읽기 경고로 세지 못함. 언더레이 경계의 남은 갈래(516차):
  경계가 없는 언더레이를 파일 없이 그릴 때 테두리 0(519차부터 값이 유한하지 않은 경계도 이 길). 이미지 경계의 남은 갈래(518차):
  닫힌 점 셋 IMAGE 경계(넓이 0 자르기 — 어느 그림이 맞는지 근거부터)·점 하나 WIPEOUT 경계(같은 그리기 길)·값이 유한하지 않은 WIPEOUT 경계(객체째 빠지고 `entity.failed` — 경계가 곧 모양이라
  사각형으로 바꿀지 결정 거리, 519차). 그리기가 점이 모자라면 건너뛰는 자리(520차 — 코드로 봄): `render/hatch.ts` 2327(주사선 교점 둘 미만)·`render/build.ts` 2149(MLEADER 지시선 꼭짓점 0)의
  `continue`는 그릴 것이 없는 자리라 빠지는 그림 0. 삼각분할로 거르지 않고 넘기는 자리(521차 — 코드로 셈): WIPEOUT(결정 거리) 말고는 0 — MLINE 채움은 선도 NaN이라 497차 길,
  SOLID·TRACE·3DFACE·두께 면·문자 배경 마스크는 표시 목록 `triangle`을 바로 불러 497차 길, 글자 윤곽 채움은 옮기기 전 윤곽을 나눔. 뷰포트 경계의 남은 갈래(515차):
  종류는 맞지만 윤곽이 점 셋 미만(원 반지름 0·스플라인 제어점 모자람 — 기하를 펴야 셈)·윤곽 종류가 아닌 경계(REGION 등)를 그리기에서 펴는 것.
  앞만 수인 글(「1.2.3」·「1,5」)을 parseFloat가 앞부분만 읽는 것은 쉼표 소수 파일의 지금 동작이 바뀌어 판단 거리. 못 읽는 좌표 객체를 그림에서 뺄지도 판단 거리(지금은 0으로 두고 알림).
  (3) OBJECTS 구역에서 핸들 없는 객체가 말없이 빠짐(`io/dxf/reader.ts` — 실제 파일 근거부터)
- [x] STRETCH로 하나씩 고른 객체(165차, Autodesk STRETCH 도움말: 걸침 창에 일부만 든 객체는 늘이고, 창 안에 다 든 객체나 하나씩 고른 객체는 늘이지 않고 옮긴다):
  찍어 고른 객체를 마지막 걸침 영역으로 늘이거나(영역에 정의점이 없으면 그대로) 찍기만 하면 신축을 거부하던 것 — 이제 찍어 고른 객체는 통째로 옮긴다
- [ ] 165차에 보고 두 것(고르지 않은 것과 실물 표본 없이는 근거가 서지 않는 것): MIRRTEXT 1의 MTEXT — MIRRTEXT 도움말·About Mirroring Objects는 MIRRTEXT가
  TEXT·ATTDEF·MTEXT로 만든 문자와 속성 정의·변하는 속성에 닿는다고 적는데, 이 앱은 MTEXT와 여러 줄 속성의 MTEXT를 MIRRTEXT 1에서도 읽을 수 있게 둔다
  (113차 시험 `mtextcols-mirror`가 지금 동작으로 고정, 기본값 0에서는 같다 — 다음 후보). 스플라인 맞춤 2D 폴리선의 STRETCH — 도움말은 "맞춤 정보를 바꾸지 않는다"고만 적어,
  틀 정점을 옮긴 뒤 맞춤 정점을 다시 구하는지 실물이 필요하다(지금은 틀 정점과 맞춤 정점을 따로 영역으로 판정). STRETCH에서 같은 객체를 걸침 창과 찍기로 겹쳐 고를 때
  처음 고른 방식을 따르는 것(선택 세트가 중복을 버린다는 판단)과 마지막이 아닌 걸침 창으로 고른 객체를 마지막 영역으로 늘이는 것(도움말에 없다)은 실물로 확인하지 않았다
- [x] 클래식 원형 배열을 돌리지 않을 때의 기준점(166차, Autodesk Array 대화 상자 도움말의 "객체 기본값으로 설정" 표 — 호·원·타원 중심, 선·폴리선·3D 폴리선·광선·스플라인 시작점,
  블록·여러 줄 문자·한 줄 문자 삽입점, 구성선 중간점 — 과 "여러 객체는 마지막으로 고른 객체의 기준점", -ARRAY 도움말 "선택 세트의 마지막 객체의 기준점을 모든 객체에"):
  -ARRAY·ARRAYCLASSIC(연관 아니오) 원형에서 항목을 돌리지 않으면 늘 선택 범위의 가운데를 원을 따라 옮겨 선·블록 참조·문자 항목의 자리가 달랐다 — 이제 마지막 객체의 기준점
- [ ] 166차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): 기본 기준점 표에 없는 종류(해치·치수·솔리드·점·속성 정의 등)와 영역("그립점" —
  어느 그립인지 없다)은 전처럼 선택 범위 가운데를 쓴다. 맞춘 한 줄 문자의 "삽입점"은 삽입점 스냅과 같은 맞춤점으로 두었다(-ARRAY 도움말 옛 판은 "문자 시작점"이라 적어 실물이 필요하다).
  새 ARRAYPOLAR(연관·비연관)에서 항목을 돌리지 않을 때의 기본 기준점은 ARRAYPOLAR 도움말에 규칙이 없어 그대로 둔다. 라이브러리 `arrayPolar`의 기본값(범위 중심)도 그대로다.
  MIRRTEXT 1의 MTEXT는 MTEXT에 거울상 플래그가 없어 AutoCAD가 무엇으로 나타내는지(돌출 방향 등) 실물 없이 못 정해 이번에도 고르지 않았다.
  BREAK의 −Z 원은 도움말의 "반시계"가 어느 좌표계인지 없어 고르지 않았다
- [x] CHANGE 변경점의 블록 참조와 속성(167차, Autodesk CHANGE 도움말: 블록은 위치나 회전을 바꾸고 새 위치를 주면 옮긴다 — 속성은 블록 참조에 딸려
  함께 옮기고 돈다, 속성 정의 대화 상자 "위치 잠금 — 블록 참조 안에서 속성의 위치를 잠근다"): 속성의 삽입점만 옮겨 맞춘 속성(맞춤점)·여러 줄 속성(MTEXT 삽입점)이
  제자리에 남고, 회전 각도를 바꿔도 속성이 돌지 않았으며, 찍은 점을 OCS 삽입점에 그대로 넣어 −Z 블록은 거울상 자리로 갔다 — 이제 블록이 움직인 만큼 속성도 옮기고 돌린다
- [ ] 167차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): CHANGE 변경점의 −Z 원은 찍은 점(WCS)과 OCS 중심으로 반지름을 재어 원이 그 점을 지나지 않고,
  −Z 한 줄 문자는 찍은 점을 OCS 삽입점에 그대로 넣어 거울상 자리로 간다(같은 함수의 다른 갈래 — 168차가 고침). CHANGE 도움말은 문자에 "새 문자 삽입점 지정"을 따로 묻는데
  이 앱은 변경점을 그대로 삽입점으로 쓰고 문자 스타일을 묻지 않으며, 맞춘 문자의 "삽입점"을 맞춤점이 아닌 첫 정렬점(10)으로 본다(블록의 새 위치를 따로 묻는지는 도움말이 적지 않는다 — 실물 필요).
  돌린 UCS에서 BLOCK을 만들 때 블록 정의를 UCS 기준으로 두는지는 공개 HTML 문장을 찾지 못했다(지금은 WCS). 특성 팔레트의 블록 위치·회전(`retransformInsert`)은
  여러 줄 속성의 MTEXT 삽입점(WCS)을 블록 OCS로 옮기고 방향을 지워, −Z 블록의 여러 줄 속성·방향 벡터만 있는 MTEXT에서 어긋날 수 있다(실물 없음 — 이번 CHANGE는 WCS로 옮긴다)
- [x] CHANGE 변경점의 −Z 한 줄 문자·속성 정의와 −Z 원(168차, Autodesk CHANGE 도움말: 문자는 새 문자 삽입점으로 옮기고 원은 반지름을 바꾼다,
  두께 0인 선 말고는 고른 객체가 현재 UCS와 평행해야 한다 — −Z 객체도 평행하다): 찍은 점(WCS 평면도)을 OCS 좌표에 그대로 넣어 −Z 문자·속성 정의(맞춤점 포함)는
  거울상 X 자리로 가고 −Z 원은 OCS 중심과 찍은 점 사이로 반지름을 재었다 — 이제 찍은 점을 객체 OCS로 옮겨 쓴다(+Z 객체는 전과 같은 값)
- [ ] 168차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): CHANGE 선의 직교 모드 — 도움말은 직교가 켜져 있으면 선을 X·Y축과 평행하게 바꾸고
  끝점을 지정 좌표로 옮기지 않는다고 적는데, 이 앱은 직교를 보지 않고 가까운 끝점을 찍은 점으로 옮긴다(어느 축·어느 좌표에 맞추는지, 길이를 지키는지 도움말에 없어 실물 필요).
  블록 밖 여러 줄 속성 정의는 CHANGE가 삽입점·맞춤점만 옮기고 그리기 기준인 MTEXT 삽입점을 그대로 둔다(AutoCAD가 CHANGE로 여러 줄 정의를 어떻게 묻고 옮기는지 도움말에 없음).
  −Z 문자의 새 회전 각도는 OCS 각도로 묻고 넣는다(167차 블록과 같음 — AutoCAD가 UCS 각도로 묻는지 실물 필요). 도움말상 현재 UCS와 평행하지 않은 기운 원·문자는
  AutoCAD가 바꾸지 않을 수 있는데 이 앱은 평면도 사상으로 바꾼다(돌출 방향이 XY 평면 안이면 그대로 — 안내 문구는 실물 필요).
  원의 새 반지름을 찍은 점까지의 거리로 두는 것은 이 앱의 규칙이다(지금 도움말 HTML은 "반지름을 바꾼다"만 적고, 옛 AutoCAD LT 도움말은 새 반지름 프롬프트를 적는다 —
  변경점 대신 Enter를 눌렀을 때 객체마다 묻는 흐름은 167차가 남긴 프롬프트 흐름과 함께 남는다)
- [x] TXT2MTXT의 −Z 문자(169차, Autodesk TXT2MTXT 도움말: 고른 문자 객체를 여러 줄 문자로 바꾼다 — DXF 참조서상 TEXT의 점은 OCS이고 MTEXT 삽입점은 OCS 목록에 없다,
  이 앱 모델·그리기도 MTEXT 삽입점은 WCS): −Z 한 줄 문자의 글자 틀 원점(OCS)을 그대로 여러 줄 문자 삽입점(WCS)에 넣어 결과가 X 거울상 자리로 가고,
  첫 줄이 −Z 여러 줄 문자면 돌출 방향을 버린 +Z 여러 줄 문자(180° 돈 글자)가 됐다 — 이제 줄을 WCS 평면도에서 재고 첫 줄의 돌출 방향·OCS 회전 각도를 잇는다(+Z 문자는 전과 같은 값)
- [ ] 169차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): TEXTALIGN 간격 설정(S)의 문자 범위(`textools/textalign.ts` `textCorners`)는
  −Z 한 줄 문자의 모서리를 OCS 좌표 그대로 써 간격이 틀린다(맞추는 점은 WCS로 옳다 — 같은 꼴의 다음 후보, 170차가 고침). 기운(돌출 방향이 Z축과 평행하지 않은) 한 줄 문자의 TXT2MTXT는
  전처럼 OCS 좌표 그대로다(평면도로 옮기면 높이를 잃는다 — AutoCAD가 기운 문자를 어떻게 바꾸는지 도움말에 없음). 서로 다른 평면(+Z·−Z)의 문자를 섞어 결합하면 첫 줄 평면의
  위 방향으로 줄을 세운다(도움말에 섞인 평면 규칙 없음). JUSTIFYTEXT 도움말(2021 HTML)은 한 줄 문자의 정렬(A)·맞춤(F)·왼쪽(L)이 여러 줄 문자의 맨 아래 왼쪽(BL)
  부착점과 같다고 적는데, 이 앱은 여러 줄 문자에 왼쪽을 맨 위 왼쪽(TL)으로 두고 정렬·맞춤은 바꾸지 않는다(`geom/textjust.ts` `MTEXT_ATTACH` — 다음 후보, 180차가 왼쪽·정렬·맞춤을 고침,
  가운데·오른쪽·중간의 여러 줄 문자 짝은 도움말에 없고 왼쪽을 바꾸면 지금 결과가 달라진다). JUSTIFYTEXT로 문자 자리를 지키는 계산(한 줄 문자 OCS 안, 여러 줄 문자 상자 차이),
  BLOCK의 유지·블록으로 변환·삭제, MIRROR의 속성 MIRRTEXT는 코드를 읽어 도움말과 어긋난 갈래를 찾지 못했다
- [x] TEXTALIGN 간격 설정의 −Z 문자 범위(170차, Autodesk TEXTALIGN 도움말: 간격 설정은 문자 객체의 범위 사이 간격을 정한다 — DXF 참조서상 TEXT의 점은 OCS,
  그리기·TRIM 모서리는 여러 줄 문자의 위 방향을 돌출 방향 × 글줄 방향으로 둔다): 문자 범위(`textools/textalign.ts` `textCorners`)가 −Z 한 줄 문자의 OCS 모서리를
  그대로(X 거울상 자리) 쓰고 −Z 여러 줄 문자의 상자를 삽입점 반대쪽에 두어, 맞추는 점(WCS)과 어긋나 간격이 틀렸다(같은 범위를 쓰는 ATTIPEDIT 속성 고르기,
  Express Tools 문자 상자의 −Z 여러 줄 문자도) — 이제 평면도에 보이는 글자 상자로 잰다(자연 +Z 문자는 전과 같은 값)
- [ ] 170차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): 문자 범위(`textCorners`)는 한 줄 문자의 기울기(oblique)와
  거꾸로·뒤집기 글자(생성 플래그 2·4)를 넣지 않는다(TRIM 모서리 `textOutline`은 넣는다 — 넣으면 지금 +Z 결과가 바뀌어 다음 후보, −Z도 같은 식으로 두었다 — 171차가 고침).
  Express Tools 문자 상자(`express/textbox.ts`)는 기운(돌출 방향이 Z축과 평행하지 않은) 한 줄 문자를 평면도로 옮길 때 고도 몫을 넣지 않는다
  (맞추는 점·`textOutline`은 넣는다 — 기운 문자를 어떻게 다루는지 도움말에 없어 실물 필요). TEXTALIGN 도움말은 "문자 객체"라고만 적어
  속성 정의·여러 줄 문자가 대상인지는 적지 않는다(이 앱은 한 줄·여러 줄 문자와 속성 정의를 줄 세운다 — 그대로)
- [x] 문자 범위의 거꾸로·뒤집기·기운 한 줄 문자(171차, DXF 참조서 TEXT 71 생성 플래그 2 = X 거울·4 = Y 거울, 51 기울기, Autodesk TEXTALIGN 도움말:
  간격 설정은 문자 객체 범위 사이 간격을 정한다 — 그리기·`textOutline`·맞추는 점은 같은 글자 틀에 거울과 기울기 밀기를 넣는다): 범위(`textCornersOcs`)가
  플래그·기울기를 넣지 않아 거꾸로 글자는 원점 반대쪽, 뒤집기 글자는 기준선 반대쪽에서 재고 기운 글자는 기울지 않은 직사각형이어서 TEXTALIGN 간격 설정이
  그린 글자와 어긋났다(거꾸로 "R"–"AAA" 간격 1 → 그린 글자 사이 −3.048, ATTIPEDIT 거꾸로 속성 고르기, Express 문자 상자의 거울 글자도) —
  이제 그린 글자 상자로 잰다(기운 글자는 평행사변형 꼭짓점 넷의 범위, 플래그·기울기 없는 문자는 전과 같은 값)
- [ ] 171차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): Express Tools 문자 상자(TCIRCLE·TEXTMASK·TORIENT·TCOUNT)는
  기운 글자에 전처럼 기울지 않은 직사각형을 쓴다(TCIRCLE은 직사각형으로 둘러싸 평행사변형으로 바꾸지 않았다 — 기운 글자를 다 감싸는 더 큰 직사각형으로 할지는
  도움말에 없어 실물 필요). 세로 문자 스타일(STYLE 70 비트 4, SHX)의 한 줄 문자는 그리기가 글자를 진행 방향으로 쌓는데 글자 틀(`textFrame` — 범위·TRIM 모서리·
  자리맞추기 점)은 가로 글자로 잰다(같은 앱 안에서 어긋남 — 자리맞추기 점까지 닿아 SCALETEXT·JUSTIFYTEXT·TEXTALIGN 결과가 바뀌는 다음 후보 — 172차가 범위·TRIM 모서리만 고침).
  트루타입 기울임꼴(글꼴 스타일 플래그)은 그리기만 더 밀고 범위·TRIM 모서리는 넣지 않는다(AutoCAD가 글꼴 기울임을 범위에 넣는지 실물 필요)
- [x] 세로 문자 스타일의 한 줄 문자 범위·TRIM 모서리(172차, Autodesk 문자 스타일 대화 상자 도움말: 세로는 글자를 세로로 줄지어 보이고 트루타입 글꼴에는 없다,
  DXF 참조서 STYLE 70 비트 4 — 그리기와 객체 범위는 글자를 바로 세워 진행 방향으로 쌓은 배치의 범위): 범위(`textCornersOcs`)·TRIM·EXTEND 모서리(`textOutline`)가
  가로 글자 틀로 재어 글줄 한쪽에 높이만큼 놓인 상자여서 TEXTALIGN 간격 설정·ATTIPEDIT 속성 고르기·Express 문자 상자·TRIM이 그린 글자와 어긋났다
  (높이 2·270° "ABC" — 범위 x 5~7, 그린 글자 x 3.952~6.048, 간격 1 → 그린 글자 사이 0.333) — 이제 그린 글자 상자(`verticalTextCorners`, 객체 범위와 같은 값)로 잰다
  (세로 스타일이 아닌 문자는 전과 같은 값, 쓰기 코드 그대로)
- [ ] 172차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): 세로 문자의 자리맞추기 점(TEXTALIGN 맞추는 점·SCALETEXT 기준점·JUSTIFYTEXT)은
  전처럼 가로 글자 틀로 잰다 — Autodesk TEXT 도움말은 맞춤(F)과 TL~BR을 가로 문자에만 쓴다고 적을 뿐 세로 문자의 가운데·오른쪽·중간·정렬 점이 어디인지 적지 않고,
  그리기는 자리맞추기와 상관없이 삽입점(10)에서 쌓는다(AutoCAD가 세로 문자의 10을 어떻게 셈하는지 실물 필요). 같은 도움말대로라면 세로 스타일에서는 맞춤·TL~BR을
  고를 수 없는데 이 앱의 TEXT·JUSTIFYTEXT는 막지 않는다(막으면 할 수 있던 일이 줄고, 이미 그렇게 저장된 문자를 어떻게 그리는지는 실물 필요).
  세로 문자 범위는 그리기의 범위처럼 글자 기울기 밀기와 하강을 넣지 않고, 실제 SHX 글자 폭 대신 편집 계산용 단선 글꼴 폭으로 잰다(가로 글자 틀과 같은 근사)
- [x] −Z 블록 참조의 속성 다시 만들기(173차, DXF 참조서: INSERT 10과 ATTRIB 10·11은 각자의 210 OCS 좌표, Autodesk ATTSYNC 도움말: 정의의 새·바뀐 속성으로 참조를 갱신하고
  기존 값은 바꾸지 않는다, 같은 앱 EXPLODE는 정의의 속성 정의를 평면 사상을 넣은 참조 변환으로 보인다): `edit/util/blockutil.ts` `buildAttribs`(ATTSYNC·BATTMAN 동기화·
  ATTREDEF·BLOCKREPLACE·동적 블록 되돌리기)가 삽입점·맞춤점을 참조 OCS로 셈하면서 속성 돌출 방향은 정의의 +Z를 두어, −Z 참조의 속성이 X 거울상 자리로 갔다
  (정의를 바꾸지 않은 ATTSYNC도 WCS (1,2) → (−1,2), 여러 줄 속성의 MTEXT 삽입점도) — 이제 속성을 참조의 돌출 방향에 두고 MTEXT 삽입점은 WCS로 옮긴다(자연 +Z 참조는 전과 같은 값)
- [ ] 173차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): 문자 도구 밖에서 OCS 좌표를 평면 사상 없이 쓰는 곳 —
  QDIM(`edit/annot/qdim.ts` `qdimGeometry` — −Z 원·호·폴리선·블록의 치수 점·반지름·지름 치수가 거울상 X 자리에 생기고 연관·편집(E)도 그 자리를 본다 — 177차가 고침),
  DIMCENTER(`app/editcmds2-dim.ts` — 중심 표식 선이 거울상 자리)·DIMRADIUS·DIMDIAMETER·DIMARC(`app/dimcmds.ts` `circleOf` — 객체 스냅의 같은 이름 함수는 사상한다 — 174차가 고침),
  고도가 0이 아닌 −Z 폴리선의 OVERKILL 겹친 호(`geom/overkill.ts` — 폴리선 호 세그먼트 Z에 OCS 고도를 써 그 위의 호를 지우지 않는다)와
  PEDIT 다중 결합 퍼지의 잇는 선 Z(`geom/fuzzjoin.ts` — 부호가 반대, 평면도에는 보이지 않는다 — 둘 다 178차가 고침). XCLIP의 −Z 참조 역변환은 "평면 안의 근사"로 적어 두었고
  공간 필터 자체의 법선이 있어 실물이 필요하다(760차가 고침 — 블록 변환의 역대로, AutoCAD 표본과는 견주지 못함). QSELECT 위치 X·Y는 OCS 값을 견준다(특성 팔레트가 무엇을 보이는지와 함께 실물 필요). (747차 덧말: 특성 칸과 QSELECT 모두 화면 좌표로 바꿈)
  블록 정의 안에 자연 +Z가 아닌 속성 정의가 있으면 속성 다시 만들기는 전처럼 그 OCS 값을 블록 좌표로 쓴다(AutoCAD 표본 필요). 편집 기하 커널(간격 띄우기·끊기·결합·
  모깎기·신축·그립·변환)·ALIGN·DIVIDE·MEASURE·치수 연관은 평면 사상을 거쳐 −Z에서 맞고, DIM은 −Z 객체를 받지 않는다(제한)
- [x] −Z 원·호의 반지름·지름·호 길이 치수와 중심 표식(174차, DXF 참조서: CIRCLE·ARC의 중심 10과 각도 50·51은 OCS, Autodesk DIMRADIUS·DIMDIAMETER·DIMARC·
  DIMCENTER 도움말: 고른 원·호에 치수·중심 표식을 만든다): 치수 명령의 `circleOf`(`app/dimcmds.ts`)와 DIMCENTER가 OCS 중심·각도를 평면도 자리로 그대로 써
  −Z 원·호의 치수·중심 표식이 X 거울상 자리에 생겼다(연관 참조는 진짜 원을 보아 지름 치수의 커서 쪽 점이 진짜 원 반대쪽으로 가고, 호 길이 치수는 연관 없음) —
  이제 편집 기하 커널과 같은 평면 사상으로 중심·평면 Z·호 각도(뒤집히면 시작·끝을 바꿈)를 옮긴다(자연 +Z와 기운 돌출 방향은 전과 같은 값)
- [ ] 174차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): DIMANGULAR의 호·원 갈래(`app/dimcmds.ts` — 호 끝점·중심을
  OCS 값 그대로 써 −Z 호·원의 각도 치수가 거울상 자리에 생긴다(코드 읽기), `circleOf`를 쓰지 않는 다른 함수라 두었다 — 175차가 고침)와 CENTERMARK(`app/annot2-misc.ts`
  `roundOf` — 연관 중심 표식도 같은 꼴, 코드 읽기 — 175차가 고침), QDIM(173차에 보고 둔 것 그대로). 돌출 방향이 Z축과 평행하지 않은 원·호(평면도에서 타원)의 반지름·지름·호 길이 치수와
  중심 표식은 전처럼 OCS 값을 쓴다(평면도에 투영한 타원에 원 치수를 어떻게 다는지 도움말에 없어 실물 필요)
- [x] −Z 원·호의 각도 치수와 CENTERMARK 중심 표식(175차, DXF 참조서: CIRCLE·ARC의 중심 10과 각도 50·51, LWPOLYLINE의 꼭짓점 10과 고도 38은 OCS,
  Autodesk DIMANGULAR 도움말: 호를 고르면 호의 중심이 꼭짓점·호의 끝점이 각도 끝점, 원을 고르면 고른 점이 첫 끝점·중심이 꼭짓점, CENTERMARK 도움말: 고른 원·호의 중심에
  중심 표식): DIMANGULAR의 호·원 갈래와 CENTERMARK(`roundOf`)가 OCS 중심·각도(폴리선 호 세그먼트는 OCS 꼭짓점)를 평면도 자리로 그대로 써 −Z 원·호의 각도 치수와
  중심 표식이 X 거울상 자리에 생겼다(각도 치수의 끝점·중심 연관은 붙지 않았고, 원 갈래는 고른 점만 진짜 원 위라 각도 값도 틀렸고, 중심 표식은 Z 부호도 반대) —
  이제 174차 `circleOf`(폴리선은 같은 평면 사상과 뒤집힌 평면의 볼록도 부호)로 옮긴다. 각도 치수는 연관이 붙어 호·원을 옮기면 따라간다(자연 +Z와 기운 돌출 방향은 전과 같은 값)
- [ ] 175차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): 치수 명령 <객체 선택>의 `originsFromEntity`(`app/dimcmds.ts` —
  DIMLINEAR·DIMALIGNED·DIMHORIZONTAL·DIMVERTICAL)는 호의 끝점과 폴리선 세그먼트를 OCS 값 그대로 써 −Z 호·폴리선의 치수보조선 원점이 거울상 자리에 생긴다(코드 읽기,
  같은 꼴 — 176차가 고침), CENTERLINE의 `straightOf`(`app/annot2-misc.ts`)도 −Z 폴리선 직선 세그먼트를 OCS 꼭짓점으로 쓴다(코드 읽기 — 176차가 고침). QDIM은 173차에 보고 둔 그대로.
  이 앱의 CENTERMARK는 익명 블록 참조 하나로 만들고 연관(원·호를 옮기면 따라가기)을 붙이지 않는다 — AutoCAD의 연관 중심 표식(CENTERREASSOCIATE·CENTERDISASSOCIATE)은 없다
- [x] −Z 호·폴리선의 선형 치수 <객체 선택> 원점과 CENTERLINE 중심선(176차, DXF 참조서: ARC의 중심 10과 각도 50·51, LWPOLYLINE의 꼭짓점 10과 고도 38은 OCS,
  LINE의 끝점은 WCS, Autodesk DIMLINEAR·DIMALIGNED 도움말 <객체 선택>: 고른 선·호의 끝점이 치수보조선 원점이고 폴리선은 고른 세그먼트, CENTERLINE 도움말: 고른 두 선·
  직선 폴리선 세그먼트의 중심선): `originsFromEntity`(DIMLINEAR·DIMALIGNED·DIMHORIZONTAL·DIMVERTICAL)와 CENTERLINE의 `straightOf`가 호 끝점·폴리선 꼭짓점의
  OCS 값을 평면도 자리로 그대로 써 −Z 호의 원점이 X 거울상 자리에 생기고(연관도 붙지 않았다), 폴리선은 고른 점과 OCS 세그먼트를 견줘 다른 세그먼트를 재기도 했고,
  중심선은 거울상 선 쪽으로 생겼다 — 이제 폴리선 평면도 꼭짓점 도우미 `lwPlanVertices`(175차 CENTERMARK 폴리선 갈래와 같은 식 — `roundOf`도 이것을 쓴다)와
  같은 평면 사상으로 호 끝점을 옮긴다. 원점이 연관되어 호·폴리선을 옮기면 따라간다(선과 자연 +Z·기운 돌출 방향은 전과 같은 값)
- [ ] 176차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): QDIM(`edit/annot/qdim.ts` `qdimGeometry` — 173차에 보고 둔 그대로, 177차가 고침).
  DIMLINEAR·DIMALIGNED <객체 선택>으로 원을 고르면 도움말은 지름 끝점을 원점으로 쓴다고(고른 점이 첫 원점, 고른 점에 가까운 사분점에 따라 수평·수직) 적지만
  이 앱은 원을 받지 않는다(없는 기능이라 이번 범위 밖 — 179차가 고침). CENTERLINE은 고른 선의 Z와 무관하게
  Z 0에 놓는다(+Z 선에서도 같다 — 도움말에 Z 규칙이 없어 그대로)
- [x] −Z 원·호·폴리선·블록 참조의 QDIM 치수 점과 반지름·지름 치수(177차, DXF 참조서: CIRCLE·ARC의 중심 10과 각도 50·51, LWPOLYLINE의 꼭짓점 10, 2D POLYLINE의 정점,
  INSERT의 삽입점 10은 OCS, LINE의 끝점과 POINT의 위치는 WCS, Autodesk QDIM 도움말: 고른 객체의 끝점·중심으로 연속·다중·기준선·세로좌표·반지름·지름 치수를 만든다):
  `qdimGeometry`가 OCS 값을 평면도 자리로 그대로 써 −Z 객체의 치수 점·원 중심이 X 거울상 자리에 생겼다(연속·다중·기준선은 방향 판정도 거울상 범위로 했고,
  연관은 붙지 않았고, 편집(E)은 거울상 자리를 보여 진짜 점을 지우지 못했다) — 이제 174~176차 평면도 사상 도우미(`ocsPlan`·`circleOf`·`lwPlanVertices` —
  `app/dimcmds.ts`에서 `edit/geom/ocs.ts`로 옮김, 같은 값)로 LWPOLYLINE(볼록도 세그먼트 원 포함)·2D POLYLINE·ARC·CIRCLE·INSERT를 옮긴다.
  치수가 연관되어 객체를 옮기면 따라간다(선·점·3D 폴리선과 자연 +Z·기운 돌출 방향은 전과 같은 값)
- [ ] 177차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): 고도가 0이 아닌 −Z 폴리선의 OVERKILL 겹친 호(`geom/overkill.ts`)와
  PEDIT 다중 결합 퍼지의 잇는 선 Z(`geom/fuzzjoin.ts`)는 173차에 보고 둔 그대로(그다음 후보 — 178차가 고침). QDIM은 2D POLYLINE의 볼록도 세그먼트를 반지름·지름 대상에 넣지 않고
  (LWPOLYLINE만 — +Z도 같아 전과 같음), 치수를 고른 객체의 고도와 무관하게 Z 0에 만든다(+Z도 같다 — 도움말에 Z 규칙이 없어 그대로).
  돌출 방향이 Z축과 평행하지 않은 객체(평면도에서 타원)는 174~176차처럼 OCS 값을 쓴다(실물 필요)
- [x] 고도가 0이 아닌 −Z 폴리선의 OVERKILL 겹친 호와 PEDIT 다중 결합 퍼지의 잇는 선 높이(178차, DXF 참조서: LWPOLYLINE의 고도 38과 2D POLYLINE의 고도는 OCS 값 —
  (0, 0, −1)이면 WCS Z = −고도, Autodesk OVERKILL 도움말: 겹친 선·호·폴리선을 지운다, PEDIT 2D 폴리선 도움말: 추가·모두는 가장 가까운 끝점 사이에 직선 세그먼트를 더해 잇는다):
  OVERKILL(`geom/overkill.ts` `arcOverlaps`)이 폴리선 호 세그먼트 높이만 OCS 고도로 견주어 고도 2인 −Z 폴리선(WCS Z −2)이 WCS Z +2의 호를 덮인 것으로 지우고
  (같은 자리 Z +2의 선은 선 갈래가 남긴다) 같은 −Z OCS·고도 2의 겹친 호는 남겼고, PEDIT 퍼지 결합(`geom/fuzzjoin.ts`)이 잇는 선을 LWPOLYLINE은 OCS 고도에(−Z면 부호 반대),
  2D POLYLINE은 Z 0에 두어 뒤이은 JOIN이 고도 2인 −Z 폴리선·고도 3인 2D POLYLINE의 결합 결과를 3D 폴리선(끝이 호면 스플라인)으로 만들었다 — 이제 둘 다 편집 기하 커널의
  WCS 높이(`planZ` — entityPath·선 갈래·JOIN과 같은 값)를 쓴다(+Z LWPOLYLINE·고도 0·3D 폴리선·기운 돌출 방향은 전과 같은 값)
- [ ] 178차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): 3D 폴리선의 퍼지 결합 잇는 선은 전처럼 Z 0이라 이은 끝 꼭짓점의 Z가 0이 된다
  (코드 읽기 — Autodesk PEDIT 3D 폴리선 도움말의 결합은 "닿아 있는" 곡선만 적고 퍼지 거리·결합 유형 규칙이 없다). 높이가 다른 폴리선을 이으면 JOIN은 3D 폴리선을 만들고
  2D 폴리선 꼭짓점을 Z 0에 둔다(코드 읽기, 이 차수에서 바꾸지 않음 — 잇는 선도 첫 폴리선 높이 그대로). Autodesk PEDIT 도움말은 2D 폴리선의 법선이 현재 UCS Z축과 같은 방향일 때
  편집할 수 있다고 적지만 이 앱의 PEDIT는 −Z 폴리선도 받는다(막으면 할 수 있던 일이 줄어 그대로). OVERKILL 겹친 호는 2D POLYLINE의 호 세그먼트를 덮는 쪽에 넣지 않는다
  (LWPOLYLINE만 — 선 갈래는 2D POLYLINE도 넣는다, +Z도 같아 전과 같음). 이로써 문자 도구 밖 OCS 좌표 표(173차)의 열린 칸은 XCLIP·QSELECT(실물 필요)만 남는다
- [x] DIMLINEAR·DIMALIGNED <객체 선택>으로 고른 원(179차, Autodesk DIMLINEAR 도움말: 원을 고르면 지름의 끝점이 치수보조선 원점이고 고른 점이 북·남 사분점에
  가까우면 수평 치수, 동·서 사분점에 가까우면 수직 치수, DIMALIGNED 도움말: 원을 고른 점이 첫 치수보조선 원점): 전에는 원을 받지 않아 알림만 하고 치수를 만들지
  않았다 — 이제 `circleOrigins`(`app/dimcmds.ts`)가 평면도 원(−Z 원은 `circleOf`, 뷰포트 안 모형 원은 종이 원)에서 선형은 가까운 사분점의 방향(UCS 축 — 27차)으로
  수평·수직과 그 축의 지름 끝을, 정렬은 고른 점을 원 위로 옮긴 점과 반대쪽 끝을 쓴다. 선형은 사분점(UCS가 돌면 원 위 점), 정렬은 원 위 점에 연관되어 원을 옮기거나
  키우면 따라간다(뷰포트 안 모형 원은 연관 없음 — 771차에 이어짐). 선·호·폴리선과 DIMHORIZONTAL·DIMVERTICAL은 전과 같다
- [ ] 179차에 보고 두 것(도움말이 적지 않아 정하지 않은 것): DIMLINEAR <객체 선택>으로 원을 고른 뒤 수평(H)·수직(V)·회전(R)을 고르면 원점을 그대로 두고 각도만
  바꾼다(고른 사분점이 정한 방향과 직각인 H·V를 고르면 값이 0, R은 지름보다 작아진다 — 도움말에 이 갈래가 없어 원점을 다시 세지 않는다). 선형의 원점 차례(−X·−Y 쪽 먼저)도
  도움말에 없어 정한 것이다. DIMHORIZONTAL·DIMVERTICAL(AutoCAD 도움말 밖 명령)은 원을 받지 않는다. 돌출 방향이 Z축과 평행하지 않은 원(평면도에서 타원)은
  <객체 선택>에서 받지 않는다(174~177차처럼 실물 필요). 원을 받지 않을 때의 알림은 「선, 호, 폴리선 세그먼트를 선택하십시오.」 그대로다(새 문구·사전 항목을 더하지 않음).
  그다음 후보였던 OCS 밖 ROADMAP 열린 항목은 첫 후보의 도움말 규칙이 서서 보지 않았다
- [x] JUSTIFYTEXT·SCALETEXT의 여러 줄 문자 왼쪽·정렬·맞춤(180차, Autodesk JUSTIFYTEXT·SCALETEXT 도움말: 한 줄 문자의 정렬(A)·맞춤(F)·왼쪽(L)은 여러 줄 문자의
  맨 아래 왼쪽(BL) 부착점과 같다): 전에는 여러 줄 문자의 왼쪽을 맨 위 왼쪽(TL)으로 보아 JUSTIFYTEXT 왼쪽이 부착점 1을 만들고 정렬·맞춤은 아무것도 하지 않았으며
  SCALETEXT 왼쪽은 맨 위 왼쪽 점을 두고 축척했다 — 이제 `MTEXT_JUST_ATTACH`(`geom/textjust.ts`)가 셋을 맨 아래 왼쪽(7)으로 둔다. 한 줄 문자·속성, 두 글자 옵션,
  기존(E), 중심·중간·오른쪽, TEXTALIGN의 맞추는 점은 전과 같다
- [ ] 180차에 보고 두 것(도움말이 적지 않거나 실물 표본 없이는 정하지 못한 것): 여러 줄 문자의 중심(C)·중간(M)·오른쪽(R)은 전처럼 맨 위 중심·중간 중심·맨 위 오른쪽이다
  (두 도움말은 왼쪽·정렬·맞춤의 짝만 적는다). TEXTALIGN의 맞추는 점은 같은 함수를 쓰지만 TEXTALIGN 도움말이 여러 줄 문자 짝을 적지 않아 왼쪽이 전처럼 맨 위 왼쪽이다
  (기준 문자가 왼쪽 한 줄 문자이고 여러 줄 문자를 줄 세울 때). JUSTIFYTEXT 도움말은 지시선 문자도 고를 수 있다고 적지만 이 앱의 JUSTIFYTEXT·SCALETEXT는
  한 줄·여러 줄 문자와 속성만 받는다(없는 기능이라 이번 범위 밖). 첫 후보 표에서 견주고 고르지 않은 것: FILLET·CHAMFER의 다른 도면층(현재 도면층 결과의 객체별 색·선종류는 실물 필요),
  MATCHPROP 선종류·선종류 축척·두께의 객체 범위(보이는 결과 거의 없음), MIRRTEXT 1의 MTEXT(거울상 저장을 실물 없이 못 정함), CHANGE 선의 직교(어느 축·길이를 도움말이 적지 않음),
  세로 문자의 맞춤·TL~BR(막으면 할 수 있던 일이 줄고 저장된 것의 그리기는 실물 필요)
- [x] TRIM·EXTEND 표준 모드의 절단 모서리(T)·경계 모서리(B)(181차, Autodesk TRIM·EXTEND 도움말: 표준 모드 옵션 목록에도 절단(경계) 모서리가 있고 설명은 빠른 작업과
  같은 글): 전에는 빠른 작업에서만 받아 표준 모드의 T·B는 잘못된 입력이었다 — 이제 표준 모드도 빠른 작업처럼 모서리를 새로 고른다(Enter = 모두). 빠른 작업, 표준 모드의
  다른 옵션·고르기 결과는 전과 같다
- [ ] 181차에 보고 두 것 — 도움말 옵션 빈칸 표(Autodesk 2026 도움말의 옵션 목록 ↔ 이 앱의 프롬프트 키워드). PLINE(호·반폭·길이·명령 취소·폭과 호의 각도·중심·방향·반지름·
  두 번째 점), RECTANG(모따기·고도·모깎기·두께·폭·영역·치수·회전), POLYGON(모서리·내접·외접), OFFSET(통과점·지우기·도면층·다중·명령 취소), ROTATE·SCALE(복사·참조·점),
  COPY(변위·모드·배열·맞춤), DIMCONTINUE(선택·명령 취소), DIMBREAK(다중·자동·수동·제거), DIMSPACE(자동)는 옵션을 모두 받는다. 남은 빈칸:
  DIMBASELINE은 키워드는 받지만 도움말(기준 치수를 직접 고르면 고른 점에 가까운 치수보조선이 원점)과 달리 직접 골라도 늘 첫 치수보조선을 쓴다(스마트 치수 DIM의 기준선(B)은
  `nearestOrigin`으로 가까운 쪽 — 둘째 치수보조선 가까이 고른 지금 입력의 결과가 바뀌고 각도 치수에서 둘째 변부터 어느 방향으로 잴지는 도움말이 적지 않아 다음 후보).
  FILLET·CHAMFER 폴리선(P)은 자르기 모드를 보지 않는다(도움말: 자르지 않기면 모깎기·모따기가 폴리선의 새 세그먼트가 되지 않는다 — 그때 따로 만드는 객체의 꼴은 적지 않아 실물 필요).
  ELLIPSE 호(A) 뒤의 「[중심(C)]」은 이 앱에 없지만 도움말 호 절에도 없다(중심 절은 온 타원만 — 근거 없음). TRIM·EXTEND 표준 T·B로 새로 고른 객체를 앞 모서리에 더할지 바꿀지는
  도움말이 적지 않아 이 앱의 빠른 작업 T·B와 같은 바꾸기로 두었다(실물 필요)
- [x] DIMRADIUS·DIMDIAMETER·DIMARC로 고른 폴리선 호 세그먼트(182차, Autodesk DIMRADIUS·DIMDIAMETER 도움말 「호 또는 원 선택」: 원, 호, 폴리선의 호 세그먼트를 지정한다,
  DIMARC 도움말: 호 또는 폴리선 호 세그먼트를 지정한다): 전에는 세 명령(`radial`)이 원·호만 받아 폴리선을 고르면 알림만 하고 끝났다(DIMARC는 프롬프트 글이 이미
  「호 또는 폴리선 호 세그먼트 선택:」) — 이제 `polyArcOf`(`app/dimcmds.ts`)가 고른 점에 가장 가까운 세그먼트(스마트 치수 DIM의 `smartTarget`)가 호면 그 평면도
  중심·반지름·범위(−Z 폴리선은 `lwPlanVertices`)로 치수를 만든다. 직선 세그먼트는 전과 같은 알림, 원·호는 전과 같다
- [ ] 182차에 보고 두 것 — 도움말 옵션 빈칸 표 둘째(181차 표에 없던 명령, Autodesk 2026 도움말). LINE(이어 그리기·닫기·명령 취소), CIRCLE(지름·3P·2P·Ttr, 리본 TTT),
  ARC(시작·중심·끝·각도·현의 길이·방향·반지름 짝과 이어 그리기), SPLINE(메서드·매듭·차수·객체·시작·끝 접촉부·공차·명령 취소·닫기), XLINE·RAY, DONUT, LENGTHEN(증분·퍼센트·
  합계·동적과 각도), BREAK(첫 번째 점), MOVE(변위), MIRROR(원본 지우기), ALIGN(축척), DIVIDE·MEASURE(블록·정렬), DIMORDINATE(X데이텀·Y데이텀·여러 줄 문자·문자·각도)는
  옵션을 모두 받는다. 남은 빈칸: DIMJOGGED(`app/annot2.ts`)도 도움말이 원·호·폴리선의 호 세그먼트를 적지만 원·호만 받는다(따로 쓴 함수이고 −Z 원·호의 중심도 OCS 값
  그대로라 OCS와 함께 볼 다음 후보 — 183차가 고침). DIMANGULAR 도움말은 호 선택에 폴리선 호 세그먼트, 선 선택에 두 선 또는 폴리선 세그먼트를 적지만 선·호·원만 받는다(두 객체의
  세그먼트 고르기·꼭짓점·연관 갈래가 넓어 다음 후보 — 184차가 고침). MLEADER 옵션의 도면층(2026 도움말 새 옵션 — 새 다중 지시선을 정한 도면층에, 「.」은 현재 도면층, MLEADERLAYER)은
  없다(새 시스템 변수·새 프롬프트 글이 필요). 이번에 넣은 폴리선 호 세그먼트 치수는 스마트 치수 DIM처럼 연관을 붙이지 않는다(정의점을 다시 맞추는 쪽은 폴리선
  세그먼트 표지를 읽지만 만들 때 쓰는 현 위 점 참조 `circlePointRef`가 원·호만 받는다 — 폴리선을 옮겨도 치수가 따라가지 않는다 — 호 길이 치수는 193차가 고침). DIMBASELINE의 직접 고른 기준은
  181차에 보고 둔 그대로다(셋 조건을 모두 넘는 후보가 있어 뒤로)
- [x] DIMJOGGED로 고른 폴리선 호 세그먼트와 −Z 원·호(183차, Autodesk DIMJOGGED 도움말 「호 또는 원 선택」: 원, 호, 폴리선의 호 세그먼트를 지정한다,
  DXF 참조서: CIRCLE·ARC의 중심 10은 OCS): 전에는 DIMJOGGED(`app/annot2.ts`)가 원·호만 받아 폴리선을 고르면 알림만 하고 끝났고, 원·호의 중심을 OCS 값 그대로 써
  −Z 원·호의 꺾기 반지름 치수가 X 거울상 자리에 생겼다(중심 연관도 붙지 않았고 고도가 있으면 Z 부호도 반대) — 이제 174차 `circleOf`(평면도 중심·평면 Z)와
  182차 `polyArcOf`(고른 점에 가장 가까운 호 세그먼트)를 쓴다. 자연 +Z·기운 돌출 방향의 원·호와 직선 세그먼트 알림은 전과 같다
- [ ] 183차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): DIMANGULAR의 폴리선 세그먼트(호 선택 — 폴리선 호 세그먼트,
  선 선택 — 폴리선 직선 세그먼트)는 182차에 보고 둔 그대로다(첫 후보가 서서 보지 않음 — 넓으면 호 갈래 하나부터 — 184차가 둘 다 고침). DIMJOGGED의 폴리선 호 세그먼트 치수도
  DIMRADIUS처럼 연관을 붙이지 않는다(폴리선을 옮겨도 따라가지 않음). 돌출 방향이 Z축과 평행하지 않은 원·호(평면도에서 타원)의 꺾기 반지름 치수는 174차처럼 OCS 값을 쓴다(실물 필요).
  스마트 치수 DIM의 꺾기(J)는 −Z 객체를 받지 않는 DIM의 제한 그대로다. MLEADER 도면층·DIMBASELINE의 직접 고른 기준은 182차에 보고 둔 그대로다
- [x] 181·182·183차에 보고 둔 것 — DIMBASELINE의 직접 고른 기준(500차, Autodesk DIMBASELINE 도움말
  <https://help.autodesk.com/cloudhelp/2027/ENU/AutoCAD-LT/files/GUID-19EA3161-D4A0-4280-9707-0A003C5B8A90.htm> — 기준 치수를 직접 고르면 고른 점에 가장 가까운
  치수보조선이 원점): 전에는 「기준 치수 선택」·선택(S)으로 골라도 늘 첫 치수보조선에서 쌓았다 — 이제 고른 선형·정렬 치수는 스마트 치수 DIM의 `nearestOrigin`과 같은 셈으로
  가까운 원점(`app/dimcmds.ts` `nearestExtOrigin`)에서 쌓고, 연관 점·치수선을 옮길 쪽도 그 원점을 따른다. tests/dim/dimbase500(고치기 전 3 가운데 2 실패)
- [x] 500차에 보고 둔 것 — 501차가 함. (1) 각도 치수를 기준으로 직접 고른 DIMBASELINE(Autodesk DIMBASELINE 도움말
  <https://help.autodesk.com/cloudhelp/2027/ENU/AutoCAD-LT/files/GUID-19EA3161-D4A0-4280-9707-0A003C5B8A90.htm> 「Second Extension Line Origin」 — 「기준 치수가 선형 또는
  각도이면」 뜨는 그 물음의 절에서, 기준 치수를 직접 고르면 고른 점에 가장 가까운 치수보조선이 원점): 전에는 둘째 변 가까이 골라도 첫 변에서 같은 방향으로 재어
  기준 치수를 품지 못한 큰 각(315° 등)이 생겼다 — 이제 고른 점에 가까운 변(`app/dimcmds.ts` `nearestAngularLeg` — 변의 점에서 치수 호까지 선분)에서 쌓고, 둘째 변이면
  첫 변 쪽(반대 방향)으로 재어 기준 치수를 품는다(세 점 치수의 연관 이어받기도 고른 변). (2) DIMCONTINUE의 직접 고른 치수는 그대로 둘째 치수보조선(각도면 둘째 변) —
  Autodesk DIMCONTINUE 도움말 <https://help.autodesk.com/cloudhelp/2027/ENU/AutoCAD-LT/files/GUID-27CF5248-EECB-4F5E-9A25-39ED399EA1EC.htm> 「Second Extension Line Origin」:
  기준이 선형·각도면 이어 붙일 치수의 둘째 치수보조선 원점이 다음 치수의 첫 원점이고, 고른 점에 가까운 쪽이라는 글이 없다(DIMBASELINE과 다름) — 고치지 않고 시험으로 고정.
  tests/dim/dimcont501(고치기 전 5 가운데 2 실패 — 각도 기준선 둘째 변 둘)
- [ ] 501차에 보고 둔 것 — 각도 기준선을 둘째 변에서 쌓을 때 잴 방향(첫 변 쪽)은 도움말이 글·그림으로 적지 않아 「기준선 = 같은 자리에서 잰 여러 치수」
  (About Creating Baseline and Continued Dimensions)와 같은 방향이면 연속 치수와 같아지는 것으로 정함 — 실물 AutoCAD로 확인할 거리(실기). 스마트 치수 DIM의
  기준선(B)·계속(C)은 각도 치수를 받지 않는다(선형·정렬·세로좌표만 — 그대로)
- [x] DIMANGULAR로 고른 폴리선 호 세그먼트·직선 세그먼트(184차, Autodesk DIMANGULAR 도움말 「호 선택」: 호 또는 폴리선 호 세그먼트의 점이 정의점,
  「선 선택」: 두 선 또는 폴리선 세그먼트로 각도를 정의): 전에는 LINE·ARC·CIRCLE만 받아 폴리선을 처음 고르면 「호, 원, 선을 선택하십시오.」, 둘째 선으로 고르면
  「선을 선택하십시오.」만 알렸다 — 이제 고른 점에 가장 가까운 세그먼트가 호면 182차 `polyArcOf`로 호 갈래(중심이 꼭짓점), 직선이면 새 `polyLineOf`(평면도 두 끝점)로
  선 갈래(같은 폴리선의 두 세그먼트·LINE과 섞기도)다. −Z 폴리선은 평면도 꼭짓점. LINE·ARC·CIRCLE·세 점은 전과 같다
- [ ] 184차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): DIMANGULAR의 폴리선 세그먼트 쪽은 182·183차처럼 연관을 붙이지 않는다
  (폴리선을 옮겨도 치수가 따라가지 않음 — LINE·ARC 쪽 연관만). 배치의 도면 공간에서 뷰포트 안 모형 폴리선을 고르는 갈래는 182차 DIMRADIUS와 같은 모형 점 갈래로
  코드 읽기만 했다(시험 없음). 코드 읽기로 본 의심(재현 안 함 — 다음 후보): 각도 치수 범위 `angularSpan`(`edit/dim/angular.ts`)의 두 선 갈래는 반대쪽 반직선을
  첫 두 반직선(대개 첫 선의 두 끝점)에서만 만들어, 둘째 선이 꼭짓점에 닿지 않고 꼭짓점이 그 선 밖에 있으면 둘째 선 연장 쪽 반직선이 없다 — 그 사분면에 치수 호를 두면
  도움말(호는 늘 180° 미만)과 달리 더 큰 범위를 잴 수 있다(LINE 두 개에도 같음 — 185차가 재현해 고침). MLEADER 도면층·DIMBASELINE의 직접 고른 기준은 182차에 보고 둔 그대로다
- [x] 두 선 각도 치수의 재는 범위(185차, Autodesk DIMANGULAR 도움말 「선 선택」: 두 선의 교점이 꼭짓점, 호는 늘 180° 미만, AutoCAD 2026 「About Creating Angular Dimensions」:
  기준선·연속 각도 치수는 180° 이하): `angularSpan`(`edit/dim/angular.ts`)이 반대쪽 반직선을 첫 두 반직선에서만 만들어, 꼭짓점이 둘째 선 밖이면 둘째 선 연장 쪽 두 사분면의
  범위를 180°로 잡았다(치수 그림의 값은 맞음) — 그 범위를 쓰는 DIMCONTINUE·DIMBASELINE이 엉뚱한 변에서 180°보다 큰 세 점 치수를 이었다. 이제 점 방향 모두의 반대 가운데
  없는 방향을 더한다. 네 반직선이 이미 있던 꼴(첫 선이 꼭짓점에 닿거나 둘째 선이 꼭짓점을 지남)은 같은 값, 읽은 파일의 그림은 이 함수를 쓰지 않아 그대로다
- [ ] 185차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): DIMCONTINUE·DIMBASELINE으로 각도 치수를 이을 때 고른 점이 이을 변에서 180°를 넘어도
  그대로 세 점 치수를 만든다(코드 읽기 — `app/dimcmds.ts` chain의 범위는 0°~360°, 재현 안 함). 도움말은 기준선·연속 각도 치수를 180° 이하로 묶고 더 크게는 그립으로 늘이라고
  적지만, 180°를 넘는 점을 고르면 AutoCAD가 거절하는지·180°로 자르는지·반대쪽으로 재는지는 적지 않아 실물이 있어야 정할 수 있다. 정의점이 없는 연장 변에서 이을 때의
  원점(치수 호 위 점)도 도움말 근거가 없어 전과 같은 규칙이다. MLEADER 도면층·DIMBASELINE의 직접 고른 기준은 182차에 보고 둔 그대로다
- [x] TEXT 시작점 프롬프트의 자리맞추기 옵션(186차, Autodesk TEXT 도움말 자리맞추기 절: 왼쪽·중심·오른쪽·정렬·중간·맞춤·TL~BR 열다섯 옵션을
  시작점 지정 프롬프트에서도 입력할 수 있다): 전에는 자리맞추기(J)·스타일(S)만 받아 MC 같은 입력은 잘못된 점이었다(따옴표 없는 R은 투명 REDRAW) —
  이제 `JUSTIFY_KEYWORDS`(`app/textedit/commands.ts`)로 바로 받아 자리맞추기(J) 다음과 같은 갈래로 간다. 프롬프트 글과 점·J·S·Enter는 전과 같고 'R은 그대로 REDRAW다
- [ ] 186차에 보고 두 것 — 도움말 옵션 빈칸 표 셋째(181·182차 표 밖 명령, Autodesk 2026 도움말). HATCH·GRADIENT(객체 선택·명령 취소·설정), -HATCH(특성·그리기 경계·
  경계 제거·고급·그리기 순서·원점·주석·해치 색상·도면층·투명도), MTEXT(높이·자리맞추기·선 간격두기·회전·스타일·폭·열), -BLOCK(주석), ARRAYRECT·ARRAYPOLAR·ARRAYPATH(편집 옵션 모두),
  MLINE(자리맞추기·축척·스타일), QLEADER·LEADER(설정·주석·형식), CENTERMARK·CENTERLINE(폴리선 세그먼트도), DIMLINEAR·DIMALIGNED, DIMCENTER(원·호), DIMEDIT·DIMTEDIT,
  -BOUNDARY(경계 세트·섬 검출·객체 유형), WIPEOUT(프레임·폴리선·폴리선 지우기), POINT, HELIX(지름·축 끝점·회전·회전 높이·비틀기), BLEND(연속성)는 옵션을 모두 받는다. 남은 빈칸:
  -INSERT 도움말은 삽입점 옵션에 분해(넣을 때 분해)·반복(취소할 때까지 되풀이)을 적지만 이 앱에는 없다(분해는 `*이름`과 INSERT 대화 상자, 반복은 대화 상자의 반복 배치에만 있다 —
  분해가 켜고 끄는 옵션인지와 뒤의 축척 프롬프트, 반복이 되풀이하는 프롬프트를 도움말이 적지 않아 실물 필요, 반복은 새 사전 항목도 필요). XYZ 아래의 구석(X·Y를 한꺼번에 정한 뒤 Z)도
  없다(새 프롬프트 글). REVCLOUD 도움말은 호 길이를 근삿값 하나로 적고(REVCLOUDAPPROXARCLEN) 직사각형·폴리곤 끝에 방향 반전을 묻는다고 적지만, 이 앱은 최소·최대 호 길이 둘이고
  직사각형·폴리곤은 묻지 않는다(새 시스템 변수가 필요하고 지금 입력 흐름이 바뀐다). DIMLINEAR 회전(R)의 각도를 점으로 찍으면 0이다(점으로 각도를 받는 규칙은 도움말 문장이 없다).
  명령행 BOUNDARY는 섬 검출만 묻는다(객체 유형·경계 세트는 -BOUNDARY에 있다). MLEADER 도면층·DIMBASELINE의 직접 고른 기준은 182차에 보고 둔 그대로다
- [x] MEASUREGEOM 반지름의 폴리선 호 세그먼트(187차, Autodesk MEASUREGEOM 도움말 반지름 옵션: 호, 원, 폴리선 호의 반지름과 지름을 잰다): 전에는 원·호만 받아
  폴리선은 「호나 원이 아닙니다.」만 알렸다 — 이제 182차 `polyArcOf`로 고른 점에 가장 가까운 세그먼트가 호면 그 반지름·지름(MEASURERADIUS·휴대폰 보기 반지름 단추도 같다).
  직선 세그먼트·POLYLINE 2D·원·호·키워드·프롬프트 글은 전과 같다(POLYLINE 2D는 188차가 고침, 곡선 맞춤한 것은 774차)
- [ ] 187차에 보고 두 것 — 도움말 옵션 빈칸 표 넷째(181·182·186차 표 밖 조회·도면층·정리·선택 명령, Autodesk 2026 도움말). AREA(객체·면적 추가·면적 빼기·종료),
  DIST(<다중 점>의 호·길이), DRAWORDER(객체 위로·아래로·맨 앞·맨 뒤), -PURGE(유형 모두·이름·각 이름 확인 — 재료·플롯 스타일·형태·비주얼 스타일·고립된 데이터는 알림만),
  BREAKATPOINT·ID·LIST(옵션 없음), TEXTEDIT(명령 취소·모드)는 옵션을 모두 받는다. 남은 빈칸: MEASUREGEOM 면적의 구석점 뒤 호·길이·명령 취소(도움말: 폴리선과 같은 옵션 —
  775차가 넣음), 체적(2D 객체는 높이 — 775차가 넣음)·빠른·모드(새 갈래 여럿, 모드는 새 시스템 변수). POLYLINE 2D의 호 세그먼트는 182차 `polyArcOf`처럼 반지름에서도 받지 않는다(188차가 고침).
  LAYOFF·LAYFRZ 도움말은 설정(뷰포트 — 뷰포트 동결·끄기/동결, 블록 선택 — 블록·객체·없음, 세션을 넘어 기억)과 명령 취소(앞 도면층 고르기 취소)를, LAYISO는 설정(끄기 —
  뷰포트 동결·끄기, 잠금 및 페이드 — LAYLOCKFADECTL)을 적지만 이 앱은 객체 고르기만 받는다(새 시스템 변수와 새 프롬프트 글이 필요). LAYMRG 도움말의 명령 취소(마지막 고른 도면층을
  목록에서 뺌), COPYTOLAYER 기준점의 변위(상대 거리·방향 좌표)도 없다(프롬프트 글이 바뀌어 새 사전 항목). TEXTTOFRONT는 문자·치수·지시선·모두를 묻지 않고 모두 옮긴다
  (묻게 하면 지금 바로 끝나는 흐름이 바뀐다). -OVERKILL은 연관성(연관 객체를 지우거나 바꾸지 않음)과 폴리선 최적화 아래 세그먼트 폭·폴리선 분할이 없고, OVERKILL 대화 상자와
  함께 쓰는 기억에서 폴리선 폭 무시·폴리선 분할 안 함·연관 객체 유지를 넘기지 않고 지운다(`app/dashcmds-misc.ts` — 코드 읽기, 재현 안 함. 넘기면 연관 객체 유지(대화 상자 기본 참)로
  지금 결과가 바뀌고 -OVERKILL의 기본값은 도움말에 없다). LAYDEL의 이름(N)은 잠긴 도면층을 막지 않는다(Delete Layers 대화 상자 도움말은 현재·0·잠긴·외부 참조 도면층을 지울 수 없다고
  적지만 객체 고르기 갈래는 적지 않고, 막으면 지금 결과가 바뀌며 새 알림 글이 필요). QSELECT·FILTER·LAYWALK·COUNT는 대화 상자·창, CHSPACE·BCOUNT는 찾지 않았다.
  MLEADER 도면층·DIMBASELINE의 직접 고른 기준은 182차에 보고 둔 그대로다
- [x] 2D POLYLINE(무거운 폴리선)의 폴리선 세그먼트(188차, Autodesk DIMRADIUS·DIMDIAMETER·DIMARC·DIMJOGGED·DIMANGULAR·MEASUREGEOM 도움말의 「폴리선 호 세그먼트」·
  DIMANGULAR 선 선택의 「폴리선 세그먼트」 — 폴리선 종류를 가르지 않음): 182~187차의 세그먼트 고르기 `polySegment`(`app/dimcmds.ts`)가 LWPOLYLINE만 받아 2D POLYLINE을 고르면
  호 세그먼트여도 알림만 했다 — 이제 새 `segmentShape`가 맞춤·스플라인 맞춤이 아닌 2D POLYLINE(다기능 그립과 같은 `isPlainPoly2d`)을 같은 OCS 꼭짓점·볼록도·닫힘·고도·돌출 방향의
  경량 꼴로 보고 같은 규칙(가장 가까운 세그먼트, 평면도 꼭짓점, 평면 Z)으로 고른다. 경량 폴리선은 같은 객체 그대로라 같은 값이고, 맞춤 꼴·3D 폴리선·메시·폴리면은 전과 같은 알림이다
- [ ] 188차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): 곡선 맞춤·스플라인 맞춤 2D POLYLINE(POLYLINE 70 비트 2·4, 맞춤이 만든 정점 70 비트 1·8·16)의
  세그먼트는 받지 않는다 — 맞춤이 만든 근사 세그먼트를 도움말의 「폴리선 호 세그먼트」로 보는지 도움말이 적지 않아 실물이 있어야 정할 수 있다(지금은 같은 알림). 같은 2D POLYLINE 빈칸이
  다른 함수에도 있다(코드 읽기 — 재현 안 함, 다음 후보): 스마트 치수 DIM의 `smartTarget`(`edit/dim/smart.ts` — 마우스를 올린 미리 보기와 치수 종류 추정까지 바뀜 — 190차가 고침),
  DIMLINEAR·DIMALIGNED <객체 선택>의 `originsFromEntity`(`app/dimcmds.ts` — 경량 폴리선만, 세그먼트 거리가 볼록도를 보지 않는 꼴도 따로 볼 것 — 189차가 고침). 폴리선 세그먼트 치수의 연관 없음,
  MLEADER 도면층·DIMBASELINE의 직접 고른 기준은 182차에 보고 둔 그대로다
- [x] DIMLINEAR·DIMALIGNED <객체 선택>의 폴리선(189차, Autodesk DIMLINEAR·DIMALIGNED 도움말 <객체 선택>: 폴리선처럼 분해할 수 있는 객체는 낱낱의 선·호 세그먼트만 재고,
  고른 선·호는 그 끝점이 치수보조선 원점 — 폴리선 종류를 가르지 않음): `originsFromEntity`(`app/dimcmds.ts`)가 호 세그먼트도 현까지 거리로 견줘 호의 불룩한 쪽을 고르면
  이웃 세그먼트의 끝점으로 쟀고, 2D POLYLINE은 알림만 했다 — 이제 182~188차 치수 명령과 같은 `polySegment`(호 세그먼트는 호 위 거리, −Z는 평면도 꼭짓점, 맞춤이 아닌
  2D POLYLINE도)로 고른 세그먼트의 두 꼭짓점을 꼭짓점 차례로 쓰고, 경량 폴리선과 같이 두 끝점에 연관한다(DIMHORIZONTAL·DIMVERTICAL도 같은 함수). 직선만 있는 폴리선·선·호·원은
  같은 값이고, `polySegment`가 받지 않는 경량 폴리선(돌출 방향이 기운 것·가장 가까운 세그먼트 길이가 0인 것)은 옛 갈래 그대로다
- [ ] 189차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): 폴리선 호 세그먼트의 원점 차례는 꼭짓점 차례다(시계 방향 호 세그먼트도 시작 꼭짓점이 첫 원점 —
  전과 같은 차례, 도움말은 차례를 적지 않음. 호 객체는 176차대로 OCS 시작 각도의 점이 먼저). 돌출 방향이 Z축과 평행하지 않은 경량 폴리선은 옛 갈래(OCS 꼭짓점을 고른 점과 견줌)이고
  같은 2D POLYLINE은 알림만 한다(174~177차처럼 평면도에서 타원이라 실물 필요). 가장 가까운 세그먼트로 길이 0(겹친 꼭짓점)이 골리면 경량 폴리선은 옛 갈래(현 거리로 다시 고름 —
  길이 0 치수가 될 수 있음), 2D POLYLINE은 알림이다(도움말 근거 없음 — 그대로 둠). 배치의 도면 공간에서 뷰포트 안 모형 폴리선을 고르는 갈래는 같은 원점을 종이 점으로 옮기는 코드를 읽기만 했다(시험 없음).
  스마트 치수 DIM `smartTarget`의 2D POLYLINE(188차가 남긴 것)은 첫 후보가 서서 보지 않았다 — 다음 후보다(190차가 고침)
- [x] 스마트 치수 DIM의 2D POLYLINE(190차, Autodesk DIM 도움말: 객체 위에 머무르면 맞는 치수 종류를 미리 보이고, 폴리선은 고른 세그먼트에 따라 선형 또는 반지름 —
  폴리선 종류를 가르지 않음): DIM의 치수 대상 `smartTarget`(`edit/dim/smart.ts`)이 경량 폴리선만 받아 2D POLYLINE 위에서는 미리 보기가 없고, 누르면 객체가 아니라
  첫 번째 치수보조선 원점으로 받았으며, 각도(A)는 알림만 했다 — 이제 `dimTarget`(`app/dimsmart.ts`)이 188차 `segmentShape`로 맞춤·스플라인 맞춤이 아닌 2D POLYLINE을
  경량 꼴로 넘겨 같은 모양의 경량 폴리선과 같은 미리 보기·치수·연관(직선 세그먼트 두 끝점, 호 세그먼트 없음)이 된다. 경량 폴리선·선·원·호·맞춤 꼴·3D 폴리선은 같은 값이다
- [ ] 190차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): 같은 2D POLYLINE 빈칸이 치수·스냅 쪽에 넷 더 있다(`grep -rn "'LWPOLYLINE'" src/app src/edit`
  가운데 치수·조회·스냅 명령 — 코드 읽기만, 재현·도움말 확인 안 함, 다음 후보): CENTERLINE의 `straightOf`(`app/annot2-misc.ts` — 2D POLYLINE이면 「선 또는 폴리선의 직선 세그먼트를
  선택하십시오.」 — 195차가 고침), CENTERMARK의 `roundOf`(같은 파일 — 「원 또는 호를 선택하십시오.」 — 195차가 고침), DIMREASSOCIATE 객체 선택(S)의 `objectEnds`(`app/dimassoc.ts` — 고르기 거르개가 LINE·ARC·LWPOLYLINE만이고
  호 세그먼트도 현까지 거리로 견줘 189차 ①과 같은 꼴 — 191차가 고침), 연장(EXT) 객체 스냅의 `extAnchorsOf`(`app/snap.ts` — 2D POLYLINE은 연장 기준이 없음 — 196차가 고침). 끝점·중간점·중심·기하학적 중심·접점 스냅,
  QDIM, LIST·길이는 2D POLYLINE 갈래가 있어 빈칸이 아니다. DIM은 돌출 방향이 +Z인 객체만 받는 제한(183차) 그대로라 −Z 2D POLYLINE도 −Z 경량 폴리선처럼 대상이 없다.
  배치의 도면 공간에서 뷰포트 안 모형 2D POLYLINE을 DIM으로 고르는 갈래는 같은 `dimTarget`을 모형 점으로 부르는 코드를 읽기만 했다(시험 없음).
  폴리선 세그먼트 치수의 연관 없음(호 세그먼트), MLEADER 도면층·DIMBASELINE의 직접 고른 기준은 182차에 보고 둔 그대로다
- [x] DIMREASSOCIATE 선형·정렬 치수의 객체 선택(S)(191차, Autodesk DIMREASSOCIATE 도움말: 첫 번째 치수보조선 원점 프롬프트에서 S를 넣고 형상 객체를 고른다 —
  받는 종류·점은 적지 않아 같은 옵션인 DIMLINEAR·DIMALIGNED <객체 선택>의 189차 규칙을 따른다): 이 옵션의 `objectEnds`(`app/dimassoc.ts`)가 176·189차 이전 `originsFromEntity`의
  옛 사본이라 경량 폴리선의 호 세그먼트도 현까지 거리로 견줘 호의 불룩한 쪽을 고르면 이웃 세그먼트에 연관했고, 2D POLYLINE은 다시 선택하게 했으며, −Z 호·경량 폴리선은
  OCS 값 그대로 X 거울상 자리로 옮겼다(그 끝은 연관도 없음) — 이제 `originsFromEntity`를 그대로 써 DIMLINEAR·DIMALIGNED와 같은 원점(호 위 거리·평면도 자리·맞춤이 아닌
  2D POLYLINE)에 끝점 참조로 연관한다. 선·자연 +Z 호·직선만 있는 경량 폴리선·돌출 방향이 기운 경량 폴리선은 같은 값이고, 맞춤·3D·돌출 방향이 기운 2D POLYLINE은 전처럼 다시 선택한다
- [ ] 191차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): DIMREASSOCIATE 도움말은 객체 선택(S)이 받는 객체 종류와 쓰는 점을 적지 않는다
  (2026 판 본문에는 종류별 프롬프트가 없고, 옛 판의 프롬프트 목록도 「형상 객체」라고만 적음) — 같은 옵션인 DIMLINEAR·DIMALIGNED <객체 선택>의 규칙을 따랐고, 원을 고르면
  전처럼 다시 선택한다(179차 <객체 선택>의 원 지름 끝점까지 넓힐지는 실물 확인 필요). 호 길이 치수의 재연관은 프롬프트가 「호 또는 폴리선 호 세그먼트 선택」인데 거르개는 ARC만이다
  (폴리선 호 세그먼트의 호 길이 치수는 182차부터 연관 없이 만든다 — 중심 참조 꼴부터 정해야 해 다음 후보 — 192차가 고침). 각도 치수 두 선 재연관은 LINE만(도움말 「선 선택」 그대로).
  CENTERLINE `straightOf`·CENTERMARK `roundOf`·연장(EXT) 객체 스냅의 2D POLYLINE(190차 표)은 첫 후보가 서서 보지 않았다 — 다음 후보다(앞 둘은 195차, 연장은 196차가 고침)
- [x] DIMREASSOCIATE 호 길이 치수의 폴리선 호 세그먼트(192차, 이 앱의 프롬프트 = AutoCAD 2026 한국어판 「호 또는 폴리선 호 세그먼트 선택 <다음>:」, Autodesk DIMARC 도움말:
  첫 프롬프트가 호 또는 폴리선 호 세그먼트, 연관 치수 도움말: 연관하지 않는 객체(해치·이미지·언더레이·다중선·2D 솔리드·두께 있는 객체)에 폴리선 없음): 고르기 거르개(`app/dimassoc.ts`)가
  ARC만 받아 폴리선을 고르면 다시 선택하게 했다(182차부터 연관 없이 만든 폴리선 호 길이 치수를 연관할 길이 없었다) — 이제 182차 `polyArcOf`(DIMARC 만들기와 같은 고르기,
  맞춤이 아닌 2D POLYLINE도, −Z는 평면도)로 고른 호 세그먼트의 반시계 시작·끝·중심으로 정의점을 옮기고 ARC와 같은 세 참조를 고른 세그먼트 번호 표지로 붙인다(새 `segmentSnapRef`
  — `snapRef`는 같은 자리 후보가 여럿이면 처음 세그먼트를 적어 도넛 꼴의 둘째 반원 중심이 첫째 표지가 된다). ARC·직선 세그먼트·원·맞춤 꼴·3D 폴리선은 전과 같다
- [ ] 192차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): DIMARC 만들기는 폴리선 호 세그먼트에 여전히 연관을 붙이지 않는다(182차 그대로 —
  이제 같은 세 참조 꼴이 서서 다음 후보, 붙이면 지금 연관 없는 결과가 바뀐다 — 193차가 고침). DIMRADIUS·DIMDIAMETER·DIMJOGGED의 폴리선 호 세그먼트 연관은 현 위 점 참조(`circlePointRef` — 원·호만)의
  폴리선 꼴이 없어 그대로다(폴리선의 근처점 매개변수는 세그먼트 번호 + 비율이라 반지름이 바뀔 때의 뜻을 따로 정해야 함). 코드 읽기로 본 의심(재현 안 함 — 「치수 −Z」 줄기라 이번에 보지 않음):
  DIMREASSOCIATE의 ARC 호 길이·각도 「호 또는 원 선택(S)」·반지름·지름 갈래가 원·호의 중심·각도를 OCS 값 그대로 써 −Z 원·호면 X 거울상 자리로 옮기고 일부 참조가 붙지 않는다
  (191차가 S 옵션에서 고친 꼴 — 194차가 재현해 고침). 부분(P) 호 길이 치수를 재연관하면 ARC·폴리선 모두 호 전체의 두 끝으로 옮기고 부분 표지는 남는다(전과 같은 규칙 — AutoCAD가 무엇을 하는지 도움말에 없어 실물 필요).
  AutoCAD가 폴리선 참조에 적는 GS 표지 값은 실물과 견주지 않았다(앱의 기존 꼴 — 세그먼트 번호 + 1). CENTERMARK `roundOf`·CENTERLINE `straightOf`·연장(EXT) 객체 스냅의
  2D POLYLINE(190차 표)은 첫 후보가 서서 보지 않았다 — 다음 후보다(도움말이 폴리선 세그먼트를 받는지 먼저 확인 — CENTERMARK·CENTERLINE은 195차, 연장은 196차가 고침)
- [x] DIMARC 만들기의 폴리선 호 세그먼트 연관(193차, Autodesk DIMASSOC 도움말: 2는 정의점 하나 이상이 형상 객체의 연관점에 묶여 그 점이 움직이면 치수의 위치·방향·값이 바뀐다,
  연관 치수 도움말: 받지 않는 객체(해치·이미지·언더레이·다중선·2D 솔리드)에 폴리선 없음, DIMARC 도움말: 호 또는 폴리선 호 세그먼트): DIMARC(`app/dimcmds.ts` `radial`)가
  ARC로 만들 때만 시작·끝 끝점과 중심 참조를 붙이고, 182차부터 받는 폴리선 호 세그먼트에는 DIMASSOC 2여도 붙이지 않아 폴리선을 옮기거나 꼭짓점을 바꿔도 치수가 남았다 —
  이제 고른 세그먼트(182차 `polyArcOf`의 번호, 맞춤이 아닌 2D POLYLINE도, −Z는 평면도)의 끝점 둘·중심에 ARC와 같은 세 참조를 192차 `segmentSnapRef` 표지로 붙인다
  (새 `segmentRef` — `app/dimassoc.ts`). 부분(P)의 안쪽 점은 ARC처럼 비우고, DIMASSOC 0·1과 뷰포트 안 모형 폴리선은 ARC와 같은 규칙이다. ARC로 만든 치수는 같은 값이다
- [ ] 193차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): DIMRADIUS·DIMDIAMETER·DIMJOGGED의 폴리선 호 세그먼트 연관은 그대로 없다 —
  중심 참조는 같은 `segmentSnapRef`로 붙일 수 있지만 현 위 점 참조(`circlePointRef` — 원·호의 각도 매개변수라 호 밖 점도 적음)의 폴리선 꼴이 없다. 폴리선의 근처점 매개변수는
  세그먼트 번호 + 비율이라 반지름·지름 치수의 현 위 점이 호 세그먼트 범위 밖이면 적을 수 없고(반대쪽 현 위 점인 지름 치수는 늘 범위 밖), 중심만 붙이면 ARC(두 참조)와 다른
  부분 연관이 된다. AutoCAD가 이 경우 무엇을 적는지는 도움말에 없어 실물이 있어야 정할 수 있다. 닿는 시험 파일도 넷(182·183·188 + 새 시험)이라 이번 셋 한도를 넘는다.
  배치의 도면 공간에서 뷰포트 안 모형 폴리선을 고른 DIMARC는 ARC와 같은 `!vx` 규칙으로 연관하지 않는다(코드 읽기만 — 시험 없음). DIMASSOC 0(분해된 치수)도 같은 갈래라
  코드 읽기만 했다. AutoCAD가 폴리선 참조에 적는 GS 표지 값은 192차처럼 실물과 견주지 않았다. 192차가 코드 읽기로 남긴 DIMREASSOCIATE −Z 원·호 의심은 첫 후보가 서서 보지 않았다 —
  다음 후보다(「치수 −Z」 줄기 — 194차가 고침)
- [x] DIMREASSOCIATE의 −Z 원·호(194차, DXF 참조서: CIRCLE·ARC의 중심 10과 각도 50·51은 OCS, Autodesk DIMREASSOCIATE 도움말: 고른 치수마다 그 종류에 맞는
  연관점 프롬프트(반지름·지름은 호 또는 원, 각도는 정점 또는 호·원 선택)로 고른 형상 객체에 다시 연관한다): 재연관(`app/dimassoc.ts` `reassociate`)의 호 길이(ARC)·각도
  「호 또는 원 선택(S)」·반지름·지름 갈래가 원·호의 중심·각도를 OCS 값 그대로 써, −Z 원·호를 고르면 정의점을 X 거울상 자리로 옮기고 그 점에는 연관을 붙이지 못했다
  (각도 S의 원은 고른 점만 연관) — 이제 174~176차 만들기와 같은 `circleOf`(평면도 중심·반지름·반시계 범위)를 쓴다. 각도 세 점 갈래는 점 스냅이라 이미 맞았고,
  자연 +Z와 돌출 방향이 기운 원·호는 같은 값이다. 꺾기 치수(DIMJOGGED)도 같은 반지름 갈래를 지나 함께 맞춰진다(코드 읽기 — 시험 없음)
- [ ] 194차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): 돌출 방향이 Z축과 평행하지 않은 원·호(평면도에서 타원)를 고른 재연관은
  174차 만들기처럼 OCS 값 그대로다(평면도 타원에 원 치수를 어떻게 다는지 도움말에 없어 실물 필요). 배치의 도면 공간에서 뷰포트 안 모형 원·호를 고르는 재연관 갈래는 없다
  (재연관의 객체 고르기는 뷰포트 고르기 옵션 없이 지금 공간 객체만 받는다 — 공간을 넘는 연관은 아직 만들지 않는 규칙 그대로, 코드 읽기. 771차 덧말: 배치에서 뷰포트 너머를 고르고 잇게 됨). 「그다음」 후보 CENTERMARK `roundOf`·CENTERLINE `straightOf`의
  2D POLYLINE(190차 표)은 첫 후보가 서서 보지 않았다 — 다음 후보다(도움말이 폴리선 세그먼트를 받는지 먼저 확인 — 195차가 고침). 부분(P) 호 길이 치수 재연관·GS 표지 값·
  DIMRADIUS·DIMDIAMETER·DIMJOGGED 폴리선 호 세그먼트 연관은 192·193차에 보고 둔 그대로(실물 필요)
- [x] CENTERMARK·CENTERLINE으로 고른 2D POLYLINE 세그먼트(195차, Autodesk 「Create Associative Center Marks and Centerlines」(Have You Tried 도움말, 2026 판에도 같은 글):
  폴리선의 호는 낱낱의 호 세그먼트로 보아 세그먼트마다 중심 표식을 두고 중심선은 폴리선을 낱낱의 선 세그먼트로 본다, CENTERLINE 도움말: 두 선 또는 직선 폴리선 세그먼트 —
  둘 다 폴리선 종류를 가르지 않음): CENTERMARK `roundOf`·CENTERLINE `straightOf`(`app/annot2-misc.ts`)가 경량 폴리선 세그먼트는 받았지만 2D POLYLINE을 고르면 호·직선 세그먼트여도
  「원 또는 호를 선택하십시오.」·「선 또는 폴리선의 직선 세그먼트를 선택하십시오.」만 알리고 다시 선택하게 했다 — 이제 188차 `segmentShape`로 맞춤·스플라인 맞춤이 아닌 2D POLYLINE을
  경량 꼴로 보아 같은 모양의 경량 폴리선과 같은 중심 표식·중심선(−Z는 평면도, 닫는 세그먼트도)을 만든다. 경량 폴리선·원·호·선·맞춤 꼴·3D 폴리선은 같은 값·같은 알림이다.
  194차가 코드 읽기만 한 DIMREASSOCIATE의 꺾기 반지름 치수(DIMJOGGED) −Z 원 재연관은 시험 한 건으로 194차 판단대로 맞는 것을 보았다(src 바꾸지 않음)
- [ ] 195차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): CENTERMARK 명령 참조 글(2026)은 「원 또는 호 선택」만 적는다 — 폴리선 호를 받는 근거는
  Have You Tried 도움말 글이다(경량 폴리선은 이 앱이 전부터 받았다). 두 명령의 경량 폴리선 세그먼트 고르기는 182~189차 치수 명령의 `polySegment`(고른 점에 가장 가까운 세그먼트, 호는 호 위 거리)와 다르다 —
  CENTERMARK는 호 세그먼트만 견줘 |고른 점–호 중심| − 반지름이 가장 작은 것(같은 원 위 다른 호 세그먼트나 고른 점에서 먼 호의 연장 원이 가까우면 그 세그먼트), CENTERLINE은
  호 세그먼트를 건너뛰고 가장 가까운 직선 세그먼트(호 세그먼트 위를 골라도 알림 없이 이웃 직선)를 쓴다(코드 읽기 — 도움말이 고르기 규칙을 적지 않고, 바꾸면 경량 폴리선의 지금 결과가 바뀌어 그대로).
  이 앱의 중심 표식·중심선은 원·호·선에도 연관을 붙이지 않는다(175차 한계 그대로 — 폴리선에도 붙이지 않음, AutoCAD의 연관 중심 표식·CENTERREASSOCIATE는 없음).
  돌출 방향이 Z축과 평행하지 않은 2D POLYLINE은 같은 모양의 경량 폴리선처럼 OCS 값이다(174~177차처럼 실물 필요). 「그다음」 후보 연장(EXT) 객체 스냅 `extAnchorsOf`의 2D POLYLINE(190차 표)은
  첫 후보가 서서 보지 않았다 — 다음 후보다(객체 스냅 「연장」 도움말이 폴리선을 받는지 먼저 확인 — 196차가 고침). 부분(P) 호 길이 치수 재연관·GS 표지 값·DIMRADIUS·DIMDIAMETER·DIMJOGGED 폴리선 호 세그먼트 연관은
  192~194차에 보고 둔 그대로(실물 필요)
- [x] 연장(EXT) 객체 스냅의 2D POLYLINE(196차, Autodesk 「Object Snap Tab (Drafting Settings Dialog Box)」 2026 판: 연장은 객체의 끝점 위를 지나가면 보이는 임시 연장선 또는
  연장 호 — 받는 객체 종류를 나열하지 않고 폴리선 종류를 가르지 않음): 획득점 `extAnchorsOf`(`app/snap.ts`)가 선·호·열린 경량 폴리선만 받아, 끝점 스냅은 같은데도 2D POLYLINE 끝에
  머물러도 + 표시·연장선 스냅·정렬선이 나오지 않았다 — 이제 188차 `segmentShape`로 맞춤·스플라인 맞춤이 아닌 2D POLYLINE을 경량 꼴로 보아 같은 모양의 경량 폴리선과 같은
  획득점(직선 끝은 바깥 방향, 호 끝은 그 원, −Z는 평면도)이 된다. `segmentShape`는 순환을 피해 `edit/geom/gripops.ts`로 옮겼다(dimcmds는 다시 내보냄 — 본문 같음).
  선·호·경량 폴리선은 같은 값이고 닫힌 폴리선·맞춤 꼴·3D 폴리선은 전처럼 획득점이 없다
- [ ] 196차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): 근거는 객체 스냅 탭 도움말 글이다(받는 종류를 나열하지 않음) — AutoCAD에서 2D POLYLINE 끝의
  연장 경로를 실물로 견주지는 않았다. 곡선 맞춤·스플라인 맞춤 2D POLYLINE과 3D 폴리선은 전처럼 획득점이 없다(맞춤 곡선 끝이나 3D 세그먼트 끝의 연장 경로를 도움말이 적지 않아
  실물 필요). 같은 도움말의 주(투시도에서는 호·타원 호의 연장선을 따라 추적할 수 없다)로 보아 AutoCAD는 타원 호에도 연장 경로를 두는 듯하지만 이 앱의 `extAnchorsOf`는
  타원 호·스플라인 끝을 받지 않는다 — 타원 호 연장 경로의 모양(타원 위인지)을 도움말이 적지 않아 다음 후보로 둔다(도움말 주와 코드 읽기만 — 재현 안 함).
  돌출 방향이 Z축과 평행하지 않은 2D POLYLINE은 경량 폴리선 갈래처럼 호 끝을 평면도 원으로 본다(평면도에서는 타원 — 경량 폴리선과 같은 한계, 코드 읽기, 실물 필요).
  배치의 도면 공간에서 뷰포트 안 모형 객체의 끝은 연장 획득점이 되지 않는다(획득은 지금 공간의 고르기만 봄 — 폴리선 종류와 상관없는 코드 읽기). 「그다음」 후보
  CENTERMARK·CENTERLINE의 경량 폴리선 세그먼트 고르기 규칙(195차에 보고 둔 것)은 첫 후보가 서서 보지 않았다. 연장선 스냅의 Z는 위 「다른 2D 명령에 준 Z와 스냅 점의 Z」 항목 그대로다
- [x] GRID 종횡비(A)의 가로·세로 값 뒤 x(197차, Autodesk GRID 도움말 종횡비 절: 어느 값이든 뒤에 x를 붙이면 그림 단위가 아니라 스냅 간격의 배수): 격자 간격(X)의 x는
  전부터 받았지만 종횡비 두 값은 숫자로만 읽어 「2x」를 치면 격자 간격이 그대로였다(격자 켜기만) — 이제 같은 읽기 `gridValue`(`app/drafting.ts`)로 가로는 스냅 X 간격,
  세로는 스냅 Y 간격의 배수다. 숫자·Enter·0·글·프롬프트 글과 격자 간격(X)의 nX(스냅 X 간격으로 가로·세로 같게)는 전과 같다
- [ ] 197차에 보고 두 것 — 도움말 옵션 빈칸 표 다섯째(181·182·186·187차 표 밖 보기·좌표계·배치·도면 설정 명령, Autodesk 2026 도움말). ZOOM(전체·중심·범위·이전·축척 n·nX·nXP·
  윈도우·객체), REGEN·REGENALL, PLAN(현재 UCS·UCS 이름과 ?·표준), LAYOUT(복사·삭제·신규·템플릿·이름 바꾸기·다른 이름으로 저장·설정·?), LIMITS(켜기·끄기), -UNITS, -OSNAP(모드 목록·없음·끄기),
  ISOPLANE(왼쪽·위·오른쪽), MVIEW·-VPORTS의 구석·켜기·끄기·맞춤·잠금·객체·2/3/4, -VPORTS 모형의 저장·복원·삭제·결합·단일·?·2/3/4는 옵션을 받는다(DDPTYPE·OSNAP·DSETTINGS·UNITS·VIEW는 대화 상자). 남은 빈칸:
  LAYOUT 복사는 이름을 주지 않으면 원래 이름 + 괄호 속 증가 번호라고 도움말이 적지만 이 앱은 늘 「(2)」라 이미 있으면 「이미 있습니다」로 끝난다(셋 조건을 넘음 — LAYOUTMOVE 사본의 번호 고리 꼴,
  다음 후보 — 198차가 고침). 같은 절의 새 탭 자리(원래 탭 앞)는 이 앱이 맨 뒤라 바꾸면 지금 결과가 바뀐다. UCS 뷰(V)는 도움말이 원점을 그대로 둔다고 적지만 이 앱은 표준(W)과 같은 갈래로 원점을 0,0으로 옮긴다
  (`app/ucs.ts` — 지금 결과가 바뀌어 옵션 빈칸이 아닌 정확성 후보, 화면을 돌리지 않는 앱이라 축은 표준과 같음 — 198차가 고침). UCS 이름 복원 프롬프트의 「[?]」는 이름 "?"를 찾다 「찾을 수 없습니다」를 알린다
  (도움말 복원 절에 ?가 있지만 목록 뒤 다시 묻는지·이름 무늬를 묻는지는 적지 않음 — PLAN UCS의 ?는 목록 뒤 다시 묻는다. 저장 프롬프트의 「[?]」는 도움말 저장 절에 없다).
  PAN(이 앱은 -PAN 꼴)의 둘째 점 Enter는 도움말상 첫 점을 변위로 쓰지만 이 앱은 취소다(지금 결과와 첫 프롬프트 글 「기준점 또는 변위」가 바뀜 — 새 사전 항목).
  ZOOM 동적(보기 상자 — 새 화면 도구), -VIEW 직교(3D)·설정(분류·도면층 스냅샷·UCS·비주얼 스타일), -VIEW 복원이 배치에서 모형 뷰면 뷰포트를 고르는 것(이 앱은 모형 탭으로 옮김 — 결과가 바뀜)과
  뷰와 함께 저장·복원하는 UCS, MVIEW 음영 플롯·새로 만들기·명명·복원(VPORTS 구성)·도면층(뷰포트 도면층 재지정 초기화)·폴리곤의 호·길이, -VPORTS 토글(앞 다중 구성 ↔ 하나, 없으면 넷)·모드,
  GRID 적응·한계·따르기, SNAP 레거시는 새 프롬프트 글·새 시스템 변수·새 화면이 필요하다. GRID 종횡비는 도움말상 등각 스냅에서 쓸 수 없지만 이 앱은 보인다(막으면 지금 결과가 바뀜 — SNAP은 숨김).
  ORTHO는 프롬프트 없이 켜기·끄기를 바꾸지만 2026 ORTHO 도움말 쪽은 명령행 프롬프트를 적지 않아 근거로 쓰지 않았다. UCSICON(선택 가능·특성, 전체 뒤 옵션)은 2026 Windows 쪽 글을 읽지 않았다.
  MLEADER 도면층·DIMBASELINE의 직접 고른 기준은 182차에 보고 둔 그대로다
- [x] UCS 뷰(V)의 원점(198차, Autodesk UCS 도움말 뷰 절: XY 평면을 보는 방향에 수직으로 맞추되 원점은 그대로, X·Y축은 화면의 가로·세로): `app/ucs.ts`가 뷰(V)를
  표준(W)·Enter와 같은 갈래로 받아 원점이 있는 UCS에서도 원점을 0,0으로 옮겼다 — 이제 지금 공간(모형 `$UCSORG`, 배치의 도면 공간 `$PUCSORG`) UCS의 원점을 그대로 두고
  X축 각도만 0이다(이 앱의 화면은 돌지 않아 화면의 가로·세로 = WCS X·Y). 원점이 0,0인 UCS의 V, W·Enter, 이전(P), 프롬프트 글은 같은 값이다
- [x] LAYOUT 복사(C)의 기본 이름(198차, Autodesk LAYOUT 도움말 복사 절: 이름을 주지 않으면 원래 이름 + 괄호 속 증가 번호): 기본 이름이 늘 「이름 (2)」라 같은 배치를
  두 번 복사하면 Enter에 「이미 있습니다」로 끝났다 — 이제 탭 메뉴 사본(LAYOUTMOVE)과 같은 `copyLayoutName`(`app/layoutcmds.ts`)으로 (2)부터 비어 있는 첫 번호다
  (대소문자 무관). 첫 복사·이름을 친 복사·겹친 이름 알림·새 탭 자리·LAYOUTMOVE 사본 이름은 같다
- [ ] 198차에 보고 두 것(고르지 않은 것과 실물 표본·공개 근거 없이는 정하지 못한 것): 이 앱의 UCS 옵션은 모두 원점 Z를 0으로 쓴다(원점 지정·Z·객체·이전·뷰 —
  도움말상 뷰와 Z 회전은 원점을 그대로 두므로 Z도 남아야 하지만 2D 범위라 그대로, 원점 Z가 0이 아닌 UCS를 담은 도면에서만 다름). 화면을 돌리는 기능(뷰 비틀기)이 생기면
  뷰(V)의 X축은 그 각도를 따라야 한다(지금은 모형 화면이 돌지 않고 비틀린 뷰포트는 모형 공간으로 들어갈 수 없어 늘 0 — 코드 읽기). 3D로 기운 UCS(X축에 Z 성분)는 전처럼
  XY 평면 회전만 본다. LAYOUT 복사의 새 탭 자리(도움말: 원래 탭 앞 — 이 앱은 맨 뒤, 바꾸면 모든 복사의 탭 순서가 바뀜)와 증가 번호의 시작 값(도움말이 적지 않아
  이 앱 규칙 (2) 그대로)은 실물이 있어야 정할 수 있다. UCS 이름 복원의 ?, PAN 둘째 점의 Enter, 새 프롬프트 글·시스템 변수가 필요한 옵션은 197차에 보고 둔 그대로다
- [x] SPLINEDIT로 고른 스플라인 맞춤 폴리선(199차, Autodesk SPLINEDIT 도움말 「스플라인 선택」: 스플라인 맞춤 폴리선을 고르면 고른 뒤 바로 끝내도 스플라인으로 바꾼다):
  `app/modify2-pedit.ts`의 고르기가 SPLINE만 받아 PEDIT 스플라인으로 만든 폴리선은 「스플라인이 아닙니다.」였다 — 이제 75가 5·6인 3D 폴리선과 돌출 방향 +Z인 2D 폴리선을
  SPLINE 객체(O)와 같은 `splineFromFitPolyline`(틀 정점 = 조정점, 2차·3차 균일 B 스플라인)으로 같은 그리기 차례 자리의 새 핸들 SPLINE으로 바꾸고 그것을 편집한다
  (명령 묶음 안 — 명령 전체는 U 한 번, SPLINEDIT 안의 명령 취소(U)는 변환을 되돌리지 않음). SPLINE·맞춤 아닌 폴리선·경량 폴리선은 같은 알림·같은 결과다
- [ ] 199차에 보고 두 것 — 도움말 옵션 빈칸 표 여섯째(181·182·186·187·197차 표 밖 블록·속성·외부 참조·첨부·편집 명령, Autodesk 2026 도움말 — ★는 HTML을 읽음:
  -ATTEDIT·SPLINEDIT·XCLIP·CLIP·-IMAGE·-WBLOCK, 나머지는 검색 요지). -BLOCK(주석 — 186차), -XREF(?·결합·분리·경로·언로드·다시 로드·중첩·부착 — 부착·중첩·언로드·다시 로드는 웹 판 한계 알림),
  CLIP(종류별로 보냄), -IMAGE(?·분리·경로·다시 로드·언로드·부착 — 부착은 알림), -IMAGEADJUST(대비·흐리기·밝기), ARRAYEDIT(186차 표의 편집 옵션)는 옵션을 받는다. 남은 빈칸:
  -ATTEDIT 높이(H)는 점을 받지 않는다(도움말: 점이면 그 점과 문자 시작점의 거리 — 지금 「숫자 값이 필요합니다.」, 셋 조건을 넘음 — 다음 후보, 201차가 고침 — 아래). 각도(A)도 점을 받지 않는다(도움말: 시작점에서 그 점 방향 —
  `askAngleDeg`에 기준이 없음, −Z 속성은 OCS 각도라 −Z 줄기와 함께 볼 것). 위치(P)는 정렬 속성도 한 점으로 삽입점·정렬점을 같은 변위로 옮긴다(도움말: 정렬 속성이면 새 기준선 두 끝 —
  지금 결과가 바뀌는 정확성 후보, 맞춤 속성도 같은지는 적지 않음). 속성 선택은 블록 참조 단위다(도움말은 속성을 고름 — 고르기 체계가 달라 실물 필요).
  XCLIP 폴리선 선택(S)은 닫힌 경량 폴리선만 받는다(도움말: 열린 폴리선도 되고 직선 세그먼트만, 자기 교차 없음 — 열린 것은 셋 조건을 넘음, 다음 후보, 201차가 고침 — 아래. 2D POLYLINE도 같은 알림 —
  맞춤 꼴을 어떻게 볼지 먼저 정할 것). 반전 자르기·자르기 깊이(3D)는 없다. IMAGECLIP·PDFCLIP 새 경계에는 폴리선 선택이 없다(프롬프트 글이 바뀌어 새 사전 항목).
  -WBLOCK은 모드(블록으로 변환·유지·삭제 — 새 키워드)가 없고 객체는 늘 지우며, 삽입 기준점의 Enter는 취소다(도움말: 기본값 0,0,0 — 지금 결과가 바뀜, 197차 PAN Enter 꼴).
  IMAGEATTACH의 명령행 꼴은 회전을 묻지 않는다(-IMAGE 부착 절: 삽입점·크기·축척·회전 — 넣으면 스크립트 입력 흐름이 바뀜). SPLINEDIT 맞춤 데이터 접선(T)은 닫힌 스플라인에 「닫힌 스플라인에는
  끝 접선이 없습니다.」다(도움말: 닫힌 스플라인은 닫는 점의 접선 지정 — 새 프롬프트 글). 폴리선으로 변환(P)은 늘 원본을 지운다(도움말: DELOBJ가 원본을 남길지 정함 — REVCLOUD는
  `$DELOBJ` 0이면 남김, DELOBJ 0 도면에서 결과가 바뀌는 정확성 후보). -HATCHEDIT는 연관 해제·스타일·특성만 받고 그리기 순서·경계 추가·경계 제거·경계 다시 만들기·연관·해치 분리·원점·주석·해치 색상·
  도면층·투명도와 특성의 그라데이션이 없다(첫 프롬프트 글이 바뀌어 새 사전, 경계 갈래는 큼). ATTDEF 대화 상자에 여러 줄·주석·경계 폭이 없고 -ATTDEF·-TABLE 명령이 없다(작지 않음).
  이번에 고친 SPLINEDIT 변환은 돌출 방향이 +Z가 아닌 2D 스플라인 맞춤 폴리선을 받지 않았다(200차가 재현해 SPLINE 객체(O)와 함께 고치고 막음을 걷음 — 아래).
  75가 5·6이 아닌 꼴(베지어 8 등)은 도움말이 적지 않아 그대로다.
  MLEADER 도면층·DIMBASELINE의 직접 고른 기준은 182차에 보고 둔 그대로다
- [x] SPLINE 객체(O)·SPLINEDIT의 −Z·기운 2D 스플라인 맞춤 폴리선(200차, DXF 참조서: 2D 폴리선 정점·고도는 OCS, SPLINE 조정점은 WCS — Autodesk SPLINE 「객체」·SPLINEDIT
  「스플라인 선택」: 같은 곡선의 스플라인으로 바꾼다): `splineFromFitPolyline`이 OCS 틀 정점을 WCS 조정점으로 그대로 써서 돌출 방향 (0, 0, −1) 폴리선이면 X 거울상 자리·고도 부호가
  반대인 곳에, (1, 0, 0)이면 XY 평면에 누운 스플라인이 생기고 원본은 지워졌다(진짜 명령 틀 시험으로 재현) — 이제 2D이고 돌출 방향이 +Z가 아니면 `ocsToWcs`로 옮겨 화면의 그 자리·평면에
  놓고, 조정점 WCS Z가 다르면 평면 비트 8을 지운다(3D 폴리선과 같은 규칙). SPLINEDIT는 199차의 「+Z만」 막음을 걷어 같은 변환으로 받는다. +Z 2D·3D 폴리선은 같은 값이다
- [ ] 200차에 보고 두 것(실물 표본·공개 근거 없이는 정하지 못한 것): −Z·기운 2D 폴리선에서 바꾼 평면 스플라인에는 법선(210)을 쓰지 않는다(이 앱의 스플라인 만들기가 모두
  법선을 두지 않음 — AutoCAD가 이런 스플라인에 어느 부호의 법선을 쓰는지는 실물이 있어야 정할 수 있음). 기운 평면 스플라인의 평면 비트 8은 3D 폴리선 갈래처럼 지운다(법선 없이 8만 두면
  XY 평면으로 읽힐 수 있어서 — 실물 결과와 견주지 않음). 199차 표의 -ATTEDIT 높이(H)의 점·XCLIP 폴리선 선택의 열린 폴리선은 다음 후보 그대로다(201차가 둘 다 고침 — 아래)
- [x] -ATTEDIT 높이(H)의 점(201차, Autodesk -ATTEDIT 도움말 「높이」: 점을 지정하면 높이는 그 점과 문자 시작점 사이의 거리): 하나씩 편집의 높이가 숫자만 받아 점을 「숫자 값이 필요합니다.」로
  거절했다 — 이제 `askReal`(`app/dashcmds-ask.ts`)의 선택 인자 기준점으로 점을 받아 기준점까지의 평면 거리를 높이로 쓴다(TEXT 높이와 같은 꼴, 같은 「값은 0보다 커야 합니다.」 검사).
  기준점은 DXF 참조서 ATTRIB 그룹 10(문자 시작점, OCS)을 `ocsToWcs`로 옮긴 자리라 맞춘 속성도 맞춤점이 아니라 시작점에서 재고, −Z 속성은 화면의 그 자리에서 잰다.
  숫자·Enter의 결과와 프롬프트 글은 같다(숫자는 거리 입력이 아니라 값)
- [x] XCLIP 폴리선 선택(S)의 열린 경량 폴리선(201차, Autodesk XCLIP 도움말 「폴리선 선택」: 폴리선은 열려 있어도 되고 직선 세그먼트로, 자기 교차 없이): 닫힌 것만 받아 열린 것은
  「닫힌 폴리선을 선택하십시오.」였다 — 이제 정점을 다각형(P) 옵션과 같은 꼴로 넘겨 마지막 점에서 첫 점으로 닫힌 경계로 자른다(자르기 경계는 늘 닫힌 다각형 — 점 둘은 직사각형).
  닫음 표시 없이 첫 점으로 돌아온 끝점은 빼고, 남은 점이 셋 아래면 전처럼 거절한다. 호 알림은 있는 세그먼트만 본다. 닫힌 폴리선은 같은 점·같은 알림이다
- [ ] 201차에 보고 두 것(실물 표본·공개 근거 없이는 정하지 못한 것): XCLIP 폴리선 선택은 자기 교차를 검사하지 않는다(도움말: 교차할 수 없음 — 닫힌 것·다각형(P)도 검사하지 않아
  넣으면 지금 받는 경계의 결과가 바뀜, 열린 폴리선을 닫는 변이 교차를 만들 때 AutoCAD가 거절하는지는 실물이 있어야 정할 수 있음). 호 세그먼트도 도움말은 받지 않는다고 적지만
  이 앱은 닫힌 것처럼 직선으로 잇고 알린다(지금 결과 그대로). 2D POLYLINE·−Z 경량 폴리선의 OCS 정점은 199차·173차에 보고 둔 그대로다.
  -ATTEDIT 높이의 점은 평면 거리로 잰다 — 돌출 방향이 Z축과 평행하지 않은 기운 속성은 시작점을 WCS로 옮긴 평면도 자리에서 재므로 3D 거리와 다를 수 있다(2D 범위, 실물 필요).
  각도(A)의 점·정렬 속성 위치(P)의 두 점은 199차에 보고 둔 그대로다
- [x] CHPROP·CHANGE 특성(P) 선종류(LT)의 로드되지 않은 표준 선종류(202차, Autodesk CHPROP 도움말 「선종류」·CHANGE 도움말 특성 절: 새 선종류가 로드되지 않았으면
  표준 선종류 라이브러리 파일에서 로드를 시도하고 실패하면 LINETYPE으로 로드): 공통 함수 `changeProps`(`app/propcmds.ts`)가 표준 이름도 「…먼저 로드하십시오.」만 알렸다 —
  이제 내장 표준 정의(`STANDARD_LINETYPES`)에 있으면 -LINETYPE 로드·CENTERMARK와 같은 `$MEASUREMENT` 꼴(1·없음 = ISO 쪽 mm, 0 = ANSI 쪽 인치)로 레코드를 만들어 고른 객체에 준다
  (명령 취소 한 단계). 표준 정의에 없는 이름·로드된 이름·ByLayer·ByBlock·Enter와 특성 프롬프트로 돌아가는 흐름은 전과 같다
- [ ] 202차에 보고 두 것 — 도움말 옵션 빈칸 표 일곱째(181·182·186·187·197·199차 표 밖 스타일·도면층·특성 명령의 명령행 꼴, Autodesk 2026 도움말 — HTML을 읽은 것:
  -LAYER·-LINETYPE·-STYLE·-DIMSTYLE·-RENAME·-LWEIGHT·CHPROP·CHANGE 특성 절, 나머지는 검색 요지). -COLOR(트루컬러), SETBYLAYER(설정·ByBlock을 ByLayer로·블록 포함), LTSCALE·CELTSCALE·PSLTSCALE,
  -DIMSTYLE(주석·저장·복원·상태·변수·적용·?)은 옵션을 받는다(색상표는 색상표 파일이 없는 웹 판 한계 — -LAYER도 같음). MLSTYLE·TABLESTYLE·MLEADERSTYLE은 도움말에도 명령행 꼴이 없고(대화 상자),
  -VISUALSTYLES는 3D라 범위 밖이다. 남은 빈칸: -LINETYPE 설정(S)은 로드되지 않은 선종류를 「로드(L) 옵션으로 먼저 로드하십시오.」로 거절하고 다시 묻는다(도움말: LIN 파일에서 정의를 찾고
  못 찾으면 알리고 명령 프롬프트로 — 찾은 것은 셋 조건을 넘지만 로드해 현재로 한다는 글이 없어 CHPROP보다 덜 분명, 다음 후보. 못 찾을 때 끝내기는 지금 결과가 바뀜).
  정확성 후보(지금 결과가 도움말과 틀림 — 고치면 결과가 바뀜): CHPROP·CHANGE 특성 선가중치(LW)는 표에 없는 값을 그대로 둔다(도움말: 정해진 값이 아니면 가장 가까운 정해진 값 —
  203차가 고침 — 아래. 「DXF 370은 27」은 203차가 바로잡음: DXF 쓰기는 370 앞에 `validLineweight`로 가장 가까운 값으로 바꾼다). -LAYER 만들기(M)·설정(S)은 꺼진 기존 도면층을 현재로만 하고 켜지 않으며,
  색상(C)은 − 없이 줘도 꺼진 도면층을 켜지 않는다(도움말: 켠다 — 203차가 고침). -LWEIGHT는 따로 없어 앞 -를 뗀 LWDISPLAY(별칭 LWEIGHT)로 선가중치 표시를 켜고 끈다(도움말: 새 객체의 기본 선가중치와 ? —
  새 프롬프트 글도 필요). -DIMSTYLE 복원(R)의 ~이름은 차이를 보인 뒤 명령을 끝낸다(도움말: 앞 프롬프트로 돌아감 — 220차가 고침, 아래). -STYLE의 ?는 나열 뒤 이름을 다시 묻고(도움말 요지: 나열 뒤 끝냄 —
  목록 끝인지 명령 끝인지 글로 가르기 어려움), 글꼴 이름의 공백은 Enter다(도움말: 이름의 일부 — 바꾸면 스크립트 결과가 바뀜). 새 프롬프트 글·사전·표지가 필요한 것: -LAYER 플롯 스타일
  (명명 플롯 스타일만)·외부 참조(재지정 되돌리기)·설명의 경고, -STYLE 주석 뒤 배치에 맞게 문자 방향 맞추기·~(글꼴 대화 상자), -RENAME의 다중 지시선 스타일·표 스타일·UCS·뷰·뷰포트
  (재료·플롯 스타일·상세/단면 뷰 스타일은 3D·모형 문서·플롯 스타일 표가 없음 — 이 앱의 배치(L)는 도움말 목록에 없는 덤), -DIMSTYLE 변수의 치수 선택이 재지정을 보이는 것,
  CHPROP의 재료·주석·플롯 스타일, MSLTSCALE(새 시스템 변수). 실물 표본 없이는 정하지 못한 것: 이번에 넣은 CHPROP 선종류 로드의 정의 꼴은 이 앱 규칙($MEASUREMENT)이고 무늬는
  이 프로젝트가 정한 내장 정의다(AutoCAD가 미터법 도면에서 CHPROP로 올리는 파일과 그 무늬 값은 견주지 않음). MLEADER 도면층·DIMBASELINE의 직접 고른 기준은 182차에 보고 둔 그대로다
  (758차 덧말: MSLTSCALE은 넣음)
- [x] CHPROP·CHANGE 특성(P) 선가중치(LW)의 표에 없는 값(203차, Autodesk CHPROP 도움말 「선가중치」: 정해진 값이 아니면 가장 가까운 정해진 값을 준다 — -LWEIGHT 도움말도 가장 가까운 유효 값):
  `changeProps`가 입력 × 100을 그대로 두어 0.29가 객체에 29로 남았고, 저장 때 DWG 쓰기 `lwIndex`는 아래 값 0.25, DXF 쓰기 `validLineweight`는 가장 가까운 값 0.30과 알림으로 바꿔
  형식마다 값이 달랐다 — 이제 0 이상 숫자는 -LAYER 선가중치와 같은 `nearestLineweight`(`edit/layercmd.ts` — 한가운데면 작은 쪽, 2.11 mm 넘으면 2.11)로 맞춘다.
  음수는 도움말에 말이 없어 받지 않고 같은 알림(객체 값 그대로). 표준 값·BYLAYER·BYBLOCK·DEFAULT·기본값·Enter는 전과 같다
- [x] -LAYER 만들기(M)·설정(S)·색상(C)이 꺼진 도면층을 켜기(203차, Autodesk -LAYER 도움말: 만들기는 있는데 꺼져 있으면 켜고, 설정은 꺼져 있으면 켜고 현재로,
  색상은 색을 주고 도면층을 켠다 — 앞에 −면 끈다): 만들기·설정은 현재 도면층만 바꾸고 색상은 색만 바꿨다 — 이제 꺼진(동결 아닌) 도면층은 켜기와 현재 도면층 바꾸기를
  명령 취소 한 단계로 하고, − 없는 색상은 도면층을 켠다. 켜진 도면층·새 도면층·− 색상·동결 도면층의 알림은 전과 같다
- [ ] 203차에 보고 두 것(실물 표본 없이는 근거가 서지 않는 것): CHPROP 선가중치의 음수(도움말에 말이 없어 받지 않음 — AutoCAD가 거절하는지 0으로 맞추는지는 실물 필요),
  두 표준 값 한가운데 값(0.275처럼 — 이 앱은 -LAYER와 같이 작은 쪽, AutoCAD의 쪽은 실물 필요), 선가중치 단위(-LWEIGHT 도움말: 도면 단위가 인치면 인치 — 이 앱은 LWUNITS가 없어
  mm로만 받음, 새 시스템 변수). -LAYER 만들기·설정에 꺼진 동결 도면층을 주면 전처럼 알림만 하고 켜지 않는다(도움말은 동결 도면층을 현재로 못 한다고만 적고 켜는지는 적지 않음).
  다음 후보(도움말과 어긋남 — 고치면 지금 결과가 바뀜): -LAYER 선가중치(LW)는 2.11 mm 넘는 값을 알림 뒤 다시 묻는다(도움말: 틀린 값은 가장 가까운 고정 값 —
  이 앱 프롬프트 글이 「(0.0mm - 2.11mm)」라 범위를 보이므로 그대로 둠 — 219차가 고침, 아래), 치수 스타일 대화 상자의 치수선·치수보조선 선가중치 칸은 표 밖 값을 그대로 받는다(× 100 —
  AutoCAD 대화 상자는 목록 고르기라 도움말 글로는 정하지 못함). -LWEIGHT·-LINETYPE 설정(S)은 202차에 보고 둔 그대로다
- [x] 새 객체의 선가중치 CELWEIGHT의 표에 없는 값(204차, Autodesk CELWEIGHT 도움말: −1·−2·−3 밖의 유효 값은 1/100 mm 표준 값 24개 — -LWEIGHT 도움말: 같은 설정에
  그 밖의 값을 넣으면 가장 가까운 유효 값): 변수 이름 입력·SETVAR·SYSVDLG(`setSysvarText`)가 −3~211 정수를 그대로 두어 29가 머리말에 남았고(저장 때 DWG 머리말 0.25·DXF 29,
  새 객체 DWG 0.25·DXF 0.30), AutoLISP `setvar`는 검사 없이 300·−5도 넣었다 — 이제 0 이상은 `nearestLineweight`로 맞추고 AutoLISP `setvar`도 같은 검사를 거친다
  (범위 밖은 SETVAR 문구로 거절). 표준 값·−1·−2·−3, 범위 밖·정수가 아닌 글의 SETVAR 알림은 전과 같다. 선가중치 입구 표는 CHANGELOG 204차 절
- [ ] 204차에 보고 두 것(실물 표본 없이는 근거가 서지 않는 것 — 선가중치 입구 표에서): 치수 스타일 대화 상자의 치수선·치수보조선 선가중치 칸은 mm × 100을 그대로 받는다
  (0.29 → 29, −5 → −5 — 스타일 값은 DWG·DXF 모두 그대로지만 그 스타일로 만든 치수 블록 선은 DWG 0.25·DXF 0.30으로 갈린다, 코드 읽기). DIMLWD·DIMLWE 도움말은 −3·−2·−1과
  「1/100 mm 정수」만, 선 탭 도움말은 값 목록 없이 변수 이름만 적어 가까운 값으로 맞출지 목록 고르기로 바꿀지 글로 정하지 못한다(변수 이름 DIMLWD·DIMLWE 입력도 정수를
  그대로 받음 — 두 형식 모두 그대로라 갈리지는 않음. DIMOVERRIDE는 이미 표 밖 값을 거절). AutoLISP `entmod`·`entmake` 370은 검사 없이 받는다(도형은 DWG 0.25·DXF 0.30,
  도면층은 DXF 도면층 370을 그대로 써서 DWG 0.25·DXF 29로 갈림 — entmod 도움말에 선가중치 규칙 없음, AutoCAD가 거절하는지는 실물 필요). AutoCAD SETVAR가 표 밖 CELWEIGHT를
  맞추는지 거절하는지(도움말은 -LWEIGHT만 가장 가까운 값 — 이 앱은 그 규칙을 따름), -LAYER의 2.11 mm 넘는 값(지금 거절 — 저장하지 않아 갈리지 않음)은 실물 필요.
  -LWEIGHT 명령(새 객체의 기본 선가중치·? 목록 — 새 프롬프트 글)은 202차에 보고 둔 그대로다
- [x] SOLID의 점 Z(205차, Autodesk ELEV 도움말: 현재 고도는 새 객체의 기본 Z로 X·Y만 준 점에 쓰이고, 두께는 2D 객체를 그 고도에서 돌출한다):
  `app/propcmds.ts` SOLID가 네 점의 Z를 늘 0으로 써서 두께(THICKNESS)는 받으면서 바닥은 0에 있었다 — 이제 LINE·PLINE·ARC·TRACE·3DFACE와 같은 `currentElevation`
  (모형 ELEVATION, 배치 PELEVATION)이다. 고도 0인 도면과 프롬프트 흐름(넷째 점 Enter = 삼각형, 셋째·넷째 이어 주기)은 같은 값이다
- [ ] 205차에 보고 두 것 — 도움말 옵션 빈칸 표 여덟째(181·182·186·187·197·199·202차 표 밖 주석 편집·문자 도구·그룹·그리기 보조·구속 명령, Autodesk 2026 도움말 HTML —
  DRAWORDER·TEXTTOFRONT(187차)·DIMEDIT·DIMTEDIT(186차)·DIMBREAK·DIMSPACE(181차)는 앞 표에 있어 뺌). MLEADEREDIT(지시선 추가 — 커서 쪽·제거), MLEADERCOLLECT(왼쪽 위 구석·수직·
  수평·줄 바꿈 폭·번호), SCALETEXT(기존·자리맞추기 기준점·모형 높이·용지 높이·객체 일치·축척 비율·참조), DIMJOGLINE(추가·제거·Enter), -MLEDIT·MLEDIT(열두 도구),
  GEOMCONSTRAINT(열두 유형과 GC 하위 옵션), TABLEDIT, DIMOVERRIDE(변수·재지정 지우기), AUTOCONSTRAIN(설정)·DELCONSTRAINT는 옵션을 받는다. 남은 빈칸:
  -GROUP은 따로 없어 앞 -를 뗀 GROUP(「객체 선택 또는 [이름(N)/설명(D)]」 — 2026 GROUP 꼴)으로 가므로 ?·정렬·추가·제거·분해·이름 바꾸기·선택 가능·만들기가 없다
  (추가·제거·이름 바꾸기·분해는 GROUPEDIT — 넣으면 지금 「-GROUP」 입력의 결과가 바뀌고 새 프롬프트 글이 여럿). TEXTALIGN은 첫 프롬프트의 정렬(왼쪽 기본·중심·오른쪽·TL~BR,
  TEXTALIGNMODE)이 없고 맞추는 점을 기준 문자의 자리맞추기로 정한다(도움말: TEXTALIGNMODE — 새 시스템 변수, 바꾸면 지금 결과가 바뀜). DIMCONSTRAINT의 형식 주석 구속과
  변환(연관 치수 → 구속)은 없다(새 구속 종류 — 큼). JUSTIFYTEXT의 지시선 문자는 180차에 보고 둔 그대로다(다중 지시선인지 옛 LEADER 주석 — 이미 MTEXT로 받음 — 인지
  글로 가르지 못함). REGION은 웹 판 한계 알림이다(ACIS 형상). 2026 도움말의 TRACE는 다른 기능(마크업 트레이스)이라 옛 폭 있는 선 TRACE는 견주지 않았다.
  정확성 후보(지금 결과가 도움말과 틀림 — 다음 후보): MLEADERALIGN 간격 지정(S)은 기준의 연결 점에서 간격 × 순번 자리에 연결 점을 둔다(`edit/annot/mleader.ts`
  `alignMleaders` — 도움말: 고른 다중 지시선 내용의 범위 사이 간격, TEXTALIGN 간격 설정은 이미 범위 사이. 내용 범위를 정렬 방향으로 잴지 상자로 잴지는 실물 필요, 문자 내용은
  문자 배치 계산이 새로 들고 기존 시험 annot.test.ts의 [60, 70] 기대도 바뀜). 실물 필요: DIMJOGLINE Enter 자리(도움말은 문자와 첫 치수보조선 사이 가운데 또는 치수선 가운데를
  문자 자리에 따라 고른다고만 적음 — 이 앱은 앞쪽, 문자가 없으면 1/4), SOLID에 Z를 준 점(PLINE·ARC처럼 받지 않고 고도 — 2D 객체의 평면을 어느 점의 Z로 정하는지 도움말에 없음 —
  위 「다른 2D 명령(PLINE·ARC·ELLIPSE·RECTANG 등)에 준 Z」 항목과 같은 빈칸). MLEADER 도면층·DIMBASELINE의 직접 고른 기준은 182차에 보고 둔 그대로다
- [x] TEXT·MTEXT·INSERT의 현재 고도(206차, Autodesk ELEV 도움말: 현재 고도는 새 객체의 기본 Z로 X·Y만 준 점에 쓰인다 — DXF 참조서: TEXT 10·11(OCS)·INSERT 10(OCS)·
  MTEXT 10은 고도 칸 없이 점의 Z): `app/textedit/commands.ts` TEXT(줄마다 삽입점·정렬점)·MTEXT(삽입점)와 `app/blockinsert.ts` INSERT(화면에서 찍은 삽입점 — 속성은 그 Z에서 옮김)가
  Z를 늘 0으로 썼다 — 이제 `currentElevation`(모형 ELEVATION, 배치 PELEVATION)이다. 고도 0인 도면과 프롬프트 흐름은 같은 값이다. 현재 고도 입구 표는 CHANGELOG 206차 절
- [x] -INSERT·MINSERT·ATTDEF의 현재 고도(207차, 같은 ELEV 도움말 — DXF 참조서: INSERT 10(OCS, MINSERT도 같은 개체)·ATTDEF 10·11(OCS)은 고도 칸 없이 점의 Z):
  `app/dashcmds-insert.ts` -INSERT 삽입점(속성·분해해 넣기도 그 자리에서), `app/util2-blocks.ts` MINSERT 삽입점, `app/blockinsert.ts` ATTDEF 화면상에 지정의 시작점·둘째 끝점이
  Z를 늘 0으로 썼다 — 이제 `currentElevation`이다. -INSERT 기준점(B)은 X·Y만 옮긴다(도움말이 기준점의 Z를 적지 않음 — 정의 기준점의 Z가 삽입점에 오는 것은 INSERT와 같다).
  ATTDEF 대화 상자의 X·Y·Z 칸, 고도 0인 도면, 프롬프트 흐름은 같은 값이다
- [ ] 207차에 보고 두 것: MINSERT 기준점(B) 옵션은 213차가 넣었다(아래 213차 항목).
  실물 표본 없이는 근거가 서지 않는 것: -INSERT 기준점(B)으로 찍은 점의 Z(도움말이 적지 않아 X·Y만 옮김 — 고도가 있는 도면에서 AutoCAD가 기준점에 고도를 대는지는 실물 필요)
- [x] TABLE·TOLERANCE·REVCLOUD의 현재 고도(208차, 같은 ELEV 도움말 — DXF 참조서: ACAD_TABLE 10(블록 참조 부분)·TOLERANCE 10(WCS)은 고도 칸 없이 점의 Z,
  LWPOLYLINE은 꼭짓점이 X·Y뿐이고 고도 38 하나): `app/tablecmds.ts` TABLE 삽입점(삽입점 지정·윈도우 지정), `app/annot2-misc.ts` TOLERANCE 삽입점,
  `app/modify2.ts` REVCLOUD 직사각형·폴리곤·프리핸드 구름의 폴리선 고도(`edit/geom/markup.ts` cloudPolyline — 고도 인자, 기본 0)가 늘 0이었다 — 이제 `currentElevation`이다.
  REVCLOUD 객체(O)·수정(M)과 미리보기, 고도 0인 도면, 프롬프트 흐름, 구름 꼭짓점의 X·Y·볼록은 같은 값이다
- [x] BREAKLINE·COUNT 표·DATAEXTRACTION 표·WIPEOUT의 현재 고도(209차, 같은 ELEV 도움말 — DXF 참조서: LWPOLYLINE은 꼭짓점이 X·Y뿐이고 고도 38 하나,
  ACAD_TABLE 10(블록 참조 부분)은 고도 칸 없이 점의 Z, WIPEOUT은 삽입점 10(WCS)·U 벡터 11·V 벡터 12이고 고도·돌출 칸이 없음): `app/express-draw.ts` Express BREAKLINE의
  폴리선 고도(`edit/express/breakline.ts` makeBreakline의 Z 인자 — 마지막 객체만, 미리보기 그대로), `app/count.ts` COUNT 「표 삽입」·COUNTTABLE과 `app/dataextract.ts` DATAEXTRACTION의
  표 삽입점, `app/modify2.ts` WIPEOUT 점 지정의 삽입점(makeWipeout의 Z 인자)이 늘 0이었다 — 이제 `currentElevation`이다. WIPEOUT 폴리선(P)은 이미 원본 폴리선의 Z를 따르는 그대로다.
  고도 0인 도면, 프롬프트 흐름, 끊기선 꼭짓점의 X·Y, 표 내용, 가리기의 U·V 벡터는 같은 값이다
- [x] XATTACH·IMAGEATTACH·PDFATTACH·FIELD의 현재 고도(210차, 같은 ELEV 도움말 — 외부 참조·이미지·PDF 언더레이 부착 대화 상자 도움말: 삽입점 「화면상에 지정」은
  명령행·화면에서 점, 끄면 X·Y·Z 칸(이미지 기본 삽입점 0,0,0) — DXF 참조서: INSERT 10(OCS)·IMAGE 10(WCS)·UNDERLAY 10(OCS, 고도 38 없음)·MTEXT 10은 고도 칸 없이 점의 Z):
  `app/blkcmds-xref.ts` XATTACH 외부 참조 삽입점, IMAGEATTACH 화면에서 찍은 이미지 삽입점(`commitImage`의 z 인자), PDFATTACH 언더레이 삽입점, `app/fieldcmds.ts` FIELD로
  새로 넣는 여러 줄 문자 삽입점이 늘 0이었다 — 이제 `currentElevation`이다. IMAGEATTACH 「삽입점 지정 <0,0>」의 Enter는 도움말의 기본 삽입점 0,0,0이라 그대로다.
  고도 0인 도면, 프롬프트 흐름, 축척·회전·이미지 U·V 벡터는 같은 값이다
- [ ] 210차에 보고 두 것 — 찍은 점이 붙여넣기 자리·기준점인 명령(현재 고도 규칙과 같은 꼴인지 먼저 볼 것 — 213차가 읽고 그대로 둠, 아래 213차 항목): PASTESPEC 그림 붙여넣기
  (`app/blkcmds-misc.ts` → IMAGEATTACH와 같은 `attachImageFile` — 라벨 PASTESPEC은 Z 0 그대로 둠), 블록으로 붙여넣기(`app/modify.ts` pasteAsBlock), 도면 비교 정보 표(`app/compare.ts`).
  실물 표본 없이는 근거가 서지 않는 것: IMAGEATTACH 명령행 꼴의 「삽입점 지정 <0,0>」 Enter를 AutoCAD가 고도에 놓는지(도움말은 대화 상자의 기본 삽입점 0,0,0만 적음 — Z 0 그대로)
- [x] LEADER·QLEADER·MLEADER의 현재 고도(211차, 같은 ELEV 도움말 — DXF 참조서: LEADER 10은 꼭짓점마다 X·Y·Z이고 고도 38 없음, MLeader 문맥 데이터의
  내용 기준 10·문자 위치 12·블록 내용 위치 15·평면 원점 110과 지시선 선 꼭짓점 10도 고도 칸 없는 3D 점): `app/leaderold.ts` LEADER와 `app/annot2-leader.ts`
  QLEADER의 꼭짓점(갈고리선 꼭짓점 포함)·여러 줄 문자·공차·블록 참조 삽입점, `app/annotate.ts` MLEADER(`makeMLeader` 내용의 z)의 문맥 데이터 점이 늘 0이었다 —
  이제 명령마다 한 번 읽은 `currentElevation`이다(평면 축·법선은 그대로라 고도 위 XY와 나란한 평면). 고도 0인 도면, 프롬프트 흐름, 점의 X·Y, 편집 명령은 같은 값이다.
  DXF·DWG 쓰기·읽기는 문맥 데이터와 꼭짓점의 Z를 그대로 쓰고 읽어(R2007 아래 다중 지시선 분해도 원래 Z) 쓰기 코드 후보는 없다
- [x] MLINE·SKETCH의 현재 고도(212차, 같은 ELEV 도움말 — DXF 참조서: MLINE 시작점 10(WCS)·정점 11은 고도 칸 없는 3D 점, SPLINE 조정점 10·맞춤점 11은 WCS 3D 점,
  LWPOLYLINE은 꼭짓점이 X·Y뿐이고 고도 38 하나, LINE 10·11은 3D 점): `app/mlinecmds.ts` MLINE(`edit/mline/geom.ts` mlineGeometry의 z — 첫 구간 추가·구간마다 고치는
  커밋·명령 취소(U)·닫기(C)가 한 값)과 `app/sketch.ts` SKETCH(`edit/sketch.ts` sketchEntities의 z — 선 끝점·폴리선 고도·스플라인 맞춤점과 조정점)가 늘 0이었다 —
  이제 명령마다 한 번 읽은 `currentElevation`이다. 고도 0인 도면, 프롬프트 흐름, 점의 X·Y, 여러 줄 방향·마이터·요소 매개변수, 편집 명령(MLEDIT 등)은 같은 값이다.
  DXF·DWG 쓰기·읽기는 그 Z를 그대로 쓰고 읽어 쓰기 코드 후보는 없다
- [ ] 211차에 보고 두 것 — MLINE·SKETCH는 212차가 고쳤다. 실물 표본 없이는 근거가 서지 않는 것: LEADER 주석 복사(C)는 원본을
  X·Y만 옮겨 원본 Z에 둔다(도움말이 복사본의 Z를 적지 않음 — 고도 0 도면에서도 이미 원본 Z라 그대로). DXF 참조서 LEADER 쪽은 꼭짓점 좌표계(WCS/OCS)를 적지 않는다
  (이 앱이 만드는 지시선은 법선이 0,0,1이라 둘이 같음 — 지시선 마디(LEADER{ 의 10) 쪽은 받지 않음)
- [ ] 206차에 보고 두 것 — 현재 고도 줄기는 212차로 닫는다. 고친 만들기 명령(205~212차): SOLID(205), TEXT·MTEXT·INSERT(206), -INSERT·MINSERT·ATTDEF(207),
  TABLE·TOLERANCE·REVCLOUD 직사각형·폴리곤·프리핸드(208), Express BREAKLINE·COUNT 표·DATAEXTRACTION 표·WIPEOUT 점(209), XATTACH·IMAGEATTACH·PDFATTACH·FIELD(210),
  LEADER·QLEADER·MLEADER(211), MLINE·SKETCH(212) — LINE·PLINE·CIRCLE·ARC·SPLINE 같은 그리기 명령은 그 전부터 썼다.
  실물·새 옵션이 필요해 남김: HELIX(바닥 중심 — 3D 객체, 이번에 보지 않음), 찍은 점이 붙여넣기 자리인 PASTESPEC 그림·블록으로 붙여넣기·도면 비교 정보 표
  (위 210차 항목 — 붙여넣기 자리 꼴), 치수 정의점(177차 판단 — 도움말에 Z 규칙 없음), 실물 필요: HATCH·GRADIENT·BOUNDARY의 해치 고도(`edit/hatch/create.ts` — 늘 0,
  경계 객체가 고도에 있을 때 경계 평면을 따를지는 다른 줄기), REVCLOUD 객체 모드(원본이 고도에 있어도 0 — 원본 평면을 따를지 도움말에 없음, WIPEOUT 폴리선(P)은 이미
  원본 Z), -INSERT 기준점(B)으로 찍은 점의 Z(위 207차 항목), IMAGEATTACH 명령행 「삽입점 지정 <0,0>」 Enter(위 210차 항목), LEADER 주석 복사(C)의 Z(위 211차 항목),
  새 옵션 MINSERT 기준점(B)은 213차가 넣었다. 입력이 Z를 준 점은 위 「다른 2D 명령에 준 Z」 항목과 같은 빈칸이다
- [x] MINSERT 기준점(B) 옵션(213차, Autodesk MINSERT 도움말: 삽입점 프롬프트에서 미리 정하는 옵션에 기준점·축척·X·Y·Z·회전 — 기준점은 블록을 지금 자리에
  잠시 두고 끌어 놓을 새 기준점을 고르게 하고 정의의 기준점은 그대로, -INSERT와 같은 글): `app/util2-blocks.ts` MINSERT가 「[축척(S)/회전(R)]」만 받아 B를
  「점이 올바르지 않습니다.」로 거절했다 — 이제 「삽입점 지정 또는 [기준점(B)/축척(S)/회전(R)]:」·「기준점 지정:」으로 받아 -INSERT 기준점(207차)과 같은
  `insertPointFor`(받은 점을 블록 정의 좌표로 보고 X·Y만, 삽입점 Z는 현재 고도)로 삽입점을 옮긴다. 새 프롬프트 글은 네 언어 사전에 더했다.
  B를 쓰지 않거나 기준점에서 Enter면 전과 같고, X·Y(거절 — 214차가 넣음)·Z(투명 ZOOM)도 전과 같다. 옵션 표는 CHANGELOG 213차 절
- [ ] 213차에 보고 두 것 — 줄기 밖 후보 셋 가운데 MINSERT 기준점(B)만 넣었다. 지금 결과가 바뀌어 넣지 않은 것: MINSERT Z 옵션(Z는 지금 투명 ZOOM으로 받는 글자 —
  -INSERT는 이미 Z 축척 키워드), 축척(S)·구석의 Z 축척(이 앱은 늘 1 — 도움말: 축척(S)의 Z는 준 값의 절댓값), XYZ(XYZ)(X·Z를 따로 묻지 않고 곧바로 Y 축척을 물음 —
  도움말: X·Y·Z 따로), MLEADERALIGN 간격 지정(S)(위 205차 항목 — 기존 시험 [60, 70]이 바뀜), 도면 비교 정보의 삽입(`app/compare.ts` — 찍은 X·Y에 여러 줄 문자를
  Z 0으로 넣음, MTEXT(206차)와 같은 꼴이지만 고도가 있는 도면의 결과가 바뀜). 다음 후보였던 MINSERT X·Y는 214차가 넣었다(아래 214차 항목).
  실물 표본 없이는 근거가 서지 않는 것: 기준점을 고를 때 블록을 잠시 두는 자리(도움말: 지금 자리 — 이 앱은 -INSERT처럼 받은 점을 블록 정의 좌표로 보고 잠시 놓인 블록을
  그리지 않음), MLEADERALIGN 내용 범위를 재는 방향, PASTESPEC 그림·블록으로 붙여넣기의 Z(PASTECLIP 도움말에 삽입점·Z 말이 없고 이 앱 PASTECLIP은 원본 Z를 지킴 —
  같은 꼴(X·Y만 찍은 삽입점)이 아님)
- [x] MINSERT X·Y 옵션(214차, Autodesk MINSERT 도움말: 삽입점 프롬프트에서 미리 정하는 옵션에 X·Y — 그 축의 축척만 정함, 다른 축의 값과 뒤 축척 프롬프트는
  적지 않음): `app/util2-blocks.ts` MINSERT가 「[기준점(B)/축척(S)/회전(R)]」만 받아 X·Y를 「점이 올바르지 않습니다.」로 거절했다 — 이제
  「삽입점 지정 또는 [기준점(B)/축척(S)/X/Y/회전(R)]:」·「X 축척 비율 지정 <1>:」·「Y 축척 비율 지정 <1>:」로 받는다. 빈칸은 -INSERT(`app/dashcmds-insert.ts`)의
  미리 준 축척 규칙 그대로: 축마다 마지막 값, X = X ?? Y ?? 1, Y = Y ?? X, Z = |X|, X·Y를 미리 주면 뒤 X·Y 축척을 묻지 않음(1을 줘도). 축척(S)은 전처럼 X·Y = 준 값·Z 1.
  X·Y를 쓰지 않은 입력(옵션 없음·S·S 1 뒤 다시 묻기·B·R)은 같은 값이다. 새 프롬프트 글은 네 언어 사전의 213차 줄을 바꿔 썼다. 옵션 표는 CHANGELOG 214차 절
- [ ] 214차에 보고 두 것 — 도움말 옵션 빈칸 표 아홉째(181·182·186·187·197·199·202·205차 표 밖 명령 묶음)는 MINSERT X·Y가 근거가 서서 이번에 보지 않았다(215차가 Express 도구로 만듦 — 아래).
  MINSERT에 남은 것(지금 결과가 바뀌어 그대로 — 위 213차 항목): Z 옵션(투명 ZOOM), 축척(S)·구석의 Z 축척 1(도움말 |S|), XYZ(XYZ)가 X·Z를 따로 묻지 않음, 축척(S)·회전(R)에
  1·0을 미리 주면 뒤 프롬프트를 다시 묻는 것(X·Y는 -INSERT처럼 다시 묻지 않음). 실물 표본 없이는 근거가 서지 않는 것: Y만 미리 주면 X도 Y가 되는 것(-INSERT와 같은 식 —
  도움말은 Y가 Y 축척만 정한다고 적어 AutoCAD가 X를 1로 두는지는 -INSERT와 함께 실물 필요)
- [x] TEXTMASK 가리기 유형 3D 면(3)(215차, Autodesk TEXTMASK 도움말: 가리기 유형 3dface는 모서리를 모두 숨긴 3D 면 — 숨기기로 플롯할 때 가리고 화면에서는 가려 보이지 않음):
  `app/express-text.ts`가 「가리기에 사용할 객체 유형 지정 [가리기(W)/3D 면(3)/솔리드(S)]」에서 3을 웹 판 알림(숨기기 표시가 필요)으로 거절하고 유형을 바꾸지 않았다 —
  이제 `edit/express/textmask.ts`가 가리기·솔리드와 같은 가리개 사각형(문자 상자 + 비율 × 높이, 문자 평면 Z)으로 3DFACE(70 = 15, 색 ByLayer — 도움말이 색을 적지 않음)를 만들고
  도면층·문자 뒤 그리기 순서·그룹·짝 기록(종류 3dface)은 다른 두 유형과 같다. 이 앱의 3DFACE 그리기는 숨긴 모서리를 그리지 않아 화면에는 보이지 않는다.
  가리기(W)·솔리드(S)·간격띄우기(O)·TEXTUNMASK는 같은 값이다. 사전 네 언어에 3D 면 줄 넷을 더하고 거절 글 줄을 지웠다. 표는 CHANGELOG 215차 절
- [ ] 215차에 보고 두 것 — 도움말 옵션 빈칸 표 아홉째(181·182·186·187·197·199·202·205차 표 밖 Express 도구 14개, Autodesk 2026 도움말 HTML — Express Tools Reference에서
  명령마다 한 쪽을 읽음). TCASE·-TCASE(대소문자 다섯), TCOUNT(X·Y·선택 순서, 시작,증분 — 음수 증분, 덮어쓰기·접두어·접미어·찾아서 바꾸기), TORIENT(새 절대 회전·가장 읽기 쉽게),
  TEXTFIT(시작점), MOCORO(이동·복사·회전·축척·기준점·명령 취소)는 옵션을 모두 받는다. FLATTEN은 2026 쪽에 프롬프트 목록이 없어 견주지 않았다. 남은 빈칸:
  TCIRCLE 일정한 슬롯·사각형에서 폭·높이·둘 다 가운데 고정할 것을 고르는 것(이 앱은 가장 큰 상자의 폭·높이 둘 다 — 넣으면 일정(C) 뒤 흐름이 바뀌고 프롬프트 글이 도움말에 없음).
  EXOFFSET 다중(도움말: 여러 번 간격띄우기, Shift를 누르고 면을 찍으면 다중으로 새 객체를 고름 — 무엇을 되풀이하는지 적지 않아 작지 않음, 지금 「점이 올바르지 않습니다.」).
  BREAKLINE 블록(B)의 사용자 기호 도면(Defpoints 도면층의 점 둘 — DWG 파일 읽기, 지금 웹 판 알림). MPEDIT 종료(X) 키워드(도움말 기본값 <종료> — 지금 X는 「점이 올바르지 않습니다.」,
  Enter가 이미 같은 일이라 덜 급함 — 다음 후보, 217차가 넣음 — 아래)와 늘 묻는 변환 프롬프트(이 앱은 선·호·스플라인이 있을 때만 — 늘 묻게 하면 흐름이 바뀜). COPYM 배열(A) 아래 동적 고르기·측정·분할과
  각도(이 앱은 곧바로 구석 둘 — 흐름이 바뀜). SSX 플래그(F)(엔티티 다음 플래그 켜고 끄기 — 무엇을 고르는지 실물 필요, 옛 POLYLINE의 66은 DXF 참조서가 쓰지 않는 칸으로 적음).
  GETSEL 원본 도면층·유형을 글로 치기(지금 「객체를 선택하거나 옵션을 입력하십시오.」 — 객체 프롬프트에 글 받기 갈래가 새로 듦). 정확성 후보(지금 결과가 도움말과 틀림 — 고치면
  DIMSCALE이 1이 아닌 도면의 결과가 바뀜): BREAKLINE 기호 크기에 DIMSCALE을 곱하지 않는다(도움말: 크기 0.5·DIMSCALE 48이면 24 — 216차가 고침, 아래). 실물 표본 없이는 근거가 서지 않는 것:
  이번에 넣은 3D 면 가리개의 색(ByLayer)과 Z(문자 평면) — AutoCAD가 만든 3D 면 가리개와 견주지 않음. 처음 후보에 적은 TIME·AUDIT·QDIM(조회·정리·치수)은 다음 표 후보(217차가 열째 표로 만듦 — 아래).
  MLEADER 도면층·DIMBASELINE의 직접 고른 기준은 182차에 보고 둔 그대로다
- [x] BREAKLINE 끊기 기호 크기 × DIMSCALE(216차, Autodesk BREAKLINE 도움말: 현재 DIMSCALE이 끊기선 요소의 최종 크기를 정함 — 기본 블록의 정의점 거리 1·크기 0.5·
  DIMSCALE 48이면 정의점 사이 24, 표준 치수 축척과 같은 동작): `app/express-draw.ts` BREAKLINE이 기호 길이를 크기 옵션 값 그대로 썼다 — 이제 머리말 $DIMSCALE이 0보다 크면
  기호 크기에 곱한다(0·음수·없음은 1 — 치수 그리기 `edit/dim/vars.ts` dimVars와 같음). 확장 거리·기호 자리·고도·크기 옵션에 남는 값·프롬프트 글은 그대로다.
  **바뀐 결과**: DIMSCALE이 1이 아닌 도면의 BREAKLINE 기호 크기(기호가 두 점 사이보다 길어지면 만들지 않고 까닭을 알림). 새 문서(DIMSCALE 1)는 같은 값이다. 표는 CHANGELOG 216차 절
- [ ] 216차에 보고 두 것 — BREAKLINE 확장 거리 × DIMSCALE(도움말은 「요소의 최종 크기」라고만 적고 숫자 예는 기호 정의점 거리뿐이라 확장을 곱하는지 글로 갈리지 않음 — 실물 필요),
  DIMSCALE 0일 때 모형 공간 뷰포트와 도면 공간 사이 축척(DIMSCALE 도움말 — 이 앱은 치수 그리기·REVCLOUD처럼 1, 배치의 뷰포트 안에서 모형 공간을 그릴 때만 다를 수 있음),
  주석 치수 스타일이 현재일 때(DIMSCALE 0 — CANNOSCALE을 쓸지 도움말에 없음). 이번에 보지 않은 후보: MPEDIT 종료(X)(215차 항목 — 다음 후보), 도움말 옵션 빈칸 표 열째
  (TIME·AUDIT·QDIM 등 조회·정리·치수 명령 — 앞 아홉 표와 겹치지 않게) — 217차가 둘 다 함(아래)
- [x] MPEDIT 종료(X) 옵션(217차, Autodesk MPEDIT 도움말(Express Tools): 옵션 프롬프트 끝에 종료(eXit), 기본값 <종료>): `app/modify2-pedit.ts` peditMulti(PEDIT 다중(M)과
  같은 함수)가 「옵션 입력 [닫기(C)/…/반전(R)/명령 취소(U)]:」에서 X를 「점이 올바르지 않습니다.」로 거절했다 — 이제 MPEDIT일 때만 목록 끝에 종료(X)·프롬프트 끝에 <종료>를 붙이고
  X면 Enter처럼 끝낸다. 새 프롬프트 글은 네 언어 사전에 통째 열쇠로 더했다. 다른 옵션·Enter·변환 프롬프트·PEDIT 다중(M)·PEDIT 하나는 같은 값이다. 표는 CHANGELOG 217차 절
- [ ] 217차에 보고 두 것 — 도움말 옵션 빈칸 표 열째(181·182·186·187·197·199·202·205·215차 표 밖 조회·정리·치수 명령 12개, Autodesk 2026 도움말 HTML — 명령마다 한 쪽).
  STATUS·DBLIST·DIMREGEN·DIMDISASSOCIATE(옵션 없음 — 잠긴 도면층·다른 공간 거르기와 수 알림도 같음), SETVAR(이름·?), MASSPROP(영역 고르기·파일에 쓰기 — 3D 솔리드는 2D 범위 밖),
  -SCALELISTEDIT(?·추가·삭제·재설정), QDIM(연속·다중·기준선·세로좌표·반지름·지름·데이텀 점·편집·설정)은 옵션을 모두 받는다. DIMRADIUS·DIMDIAMETER·DIMARC는 182차 목록에 있어,
  CAL·RECOVER·TOLERANCE는 견줄 명령행 옵션이 없어, -DIMINSPECT는 2026 쪽을 찾지 못해 뺐다. 남은 빈칸(모두 지금 결과가 바뀌거나 작지 않음):
  TIME은 시간을 보인 뒤 표시·켜기·끄기·재설정(사용자 경과 타이머)을 묻지 않고 바로 끝난다(넣으면 TIME 뒤 스크립트 입력이 그 프롬프트로 가고, 타이머 켬·끔 상태 — 새 시스템 변수 — 가
  필요. 다음 자동 저장까지 줄도 없음). DIM은 새 치수가 기존 치수와 겹칠 때 떨어뜨리기·나누기·바꾸기·없음을 묻지 않는다(겹칠 때 흐름이 바뀌고 겹침 판정이 새로 듦).
  DIMREASSOCIATE는 치수만 고르고 지시선 객체는 걸러 아무것도 하지 않는다(도움말: 연관되지 않은 치수 또는 지시선 — 지시선 연관점 프롬프트·연관 갈래가 새로 들어 작지 않음).
  AUDIT는 오류 객체를 이전 선택 세트에 넣지 않고 AUDITCTL(.adt 기록)이 없다(넣으면 AUDIT 뒤 이전(P) 고르기 결과가 바뀜, AUDITCTL은 새 시스템 변수).
  이번에 넣은 MPEDIT 종료(X)에 남은 것: 늘 묻는 변환 프롬프트(215차 항목 그대로 — 흐름이 바뀜), 도움말 목록에 없는 반전(R)·명령 취소(U)와 옵션 차례(이 앱 그대로).
  MLEADER 도면층·DIMBASELINE의 직접 고른 기준은 182차에 보고 둔 그대로다
- [x] -PLOT 간단 구성의 페이지 설정 이름 ?(218차, Autodesk -PLOT 도움말: 상세한 플롯 구성 아니오 뒤 페이지 설정 이름 자리에서 ?를 치면 이름 있는 페이지 설정 목록):
  `app/dashcmds-plot.ts`가 「페이지 설정 이름 입력 <…>:」에서 ?를 이름으로 찾다가 「페이지 설정 "?"을(를) 찾을 수 없습니다.」를 알리고 다시 물었다(스크립트는 이 알림에서 멈춤) —
  이제 「페이지 설정 이름 또는 [?] 입력 <…>:」이고 ?면 이름 있는 페이지 설정 이름을 한 줄씩(없으면 「이 도면에는 이름 있는 페이지 설정이 없습니다.」) 보인 뒤 다시 묻는다.
  이름 규칙(`validSetupName`)이 ?를 막아 실제 이름 입력은 같은 값이다. 이름·Enter·없는 이름 알림·상세 구성 경로도 같다. 새 글은 네 언어 사전에 더했다. 표는 CHANGELOG 218차 절
- [ ] 218차에 보고 두 것 — 도움말 옵션 빈칸 표 열한째(181·182·186·187·197·199·202·205·215·217차 표 밖 출력·파일·단위·도면 정보 명령 13개의 명령행 꼴, Autodesk 2026 도움말 —
  HTML을 읽은 것: -PLOT·-PSETUPIN·-ATTEXT·BASE·NEW 명령 프롬프트·OPEN 명령 프롬프트·SAVEAS, 나머지는 검색 요지). -PSETUPIN(파일 이름·?), -ATTEXT(CDF·SDF·DXF·객체·템플릿·파일 이름),
  BASE(기준점), CLOSE·CLOSEALL·REVERT(옵션 없음 — 저장·버리기 물음)는 옵션을 모두 받는다. LIMITS·-UNITS(197차)·-WBLOCK(199차)·-PURGE·-OVERKILL(187차)·RECOVER·AUDIT·STATUS·TIME(217차)은
  앞 표에 있어, -EXPORT·-SAVEAS·QUIT·-PLOTSTAMP·-PUBLISH·-ETRANSMIT는 이 앱 명령 목록에 없어 뺐다. 남은 빈칸:
  -PLOT 페이지 설정 저장 질문의 음영 플롯 품질(도움말: 저장 질문에 품질 설정이 붙고 초안·미리 보기·보통·프레젠테이션·최대·사용자(DPI) — 지금 「옵션 키워드가 필요합니다.」,
  넣어도 다른 입력은 그대로지만 품질 프롬프트·DPI가 새로 들고 품질 뒤 저장을 다시 묻는지 도움말에 없으며 2D 앱에 음영 뷰포트가 없어 작지 않음).
  -PLOT 파일에 쓰기 질문(예·아니오·파일 이름 — 이 앱은 늘 파일로 내려받아 곧바로 파일 이름을 묻는다. 넣으면 스크립트 흐름이 바뀜 — 웹 판 한계).
  NEW·OPEN·SAVEAS의 명령행 꼴(FILEDIA 0: 템플릿 이름 또는 .(없음)·열 도면 이름·~로 대화 상자, SAVEAS 형식 목록은 「SAVEAS 명령 프롬프트」 쪽 — 읽지 않음.
  이 앱은 FILEDIA 0에도 대화 상자·파일 고르기 창 — 넣으면 흐름이 바뀌고 경로로 파일을 열고 쓸 수 없어 웹 판 한계). WMFOUT·EXPORTLAYOUT 파일 이름(대화 상자 — 이 앱은
  이름을 묻지 않고 내려받기·새 탭, 웹 판 한계). PLOTSTAMP의 명령행 꼴 -PLOTSTAMP(켜기·끄기·필드·사용자 필드·로그 파일·위치·문자 특성·단위 — 새 명령이라 작지 않음).
  BASE는 친 점의 Z 대신 지금 Z를 둔다(옵션이 아닌 값 빈칸 — 위 「다른 2D 명령에 준 Z」 항목과 같음). 217차가 남긴 DIMREASSOCIATE 지시선은 이번에 고를 것이 있어 보지 않았다.
  실물 표본 없이는 근거가 서지 않는 것: AutoCAD -PLOT ? 목록이 지금 공간(모형·배치)의 페이지 설정만 보이는지(이 앱은 이름을 공간과 상관없이 받아 목록도 모두)
  (728차 덧말: SAVEAS의 명령행 꼴 **고침** — 스크립트·FILEDIA 0이면 형식·DXF 버전·이름을 명령행으로(쓰는 판만, 이름만 묻고 내려받기); NEW·OPEN은 그대로 — 728차 줄)
- [x] -LAYER 선가중치(LW)의 2.11 mm 넘는 값(219차, Autodesk AutoCAD LT 2026 -LAYER 도움말 「선가중치」: 맞지 않는 선가중치를 넣으면 가장 가까운 고정 선가중치 값 —
  범위·거절·다시 묻기 말은 없음): `app/layercmd.ts`가 「0.0mm에서 2.11mm 사이의 선가중치를 입력하십시오.」를 알리고 다시 물었다(표 안 값은 이미 가장 가까운 값) —
  이제 `parseLineweight(…, true)`로 203·204차와 같은 `nearestLineweight`(2.11 넘으면 2.11)에 맞춰 도면층 이름을 묻는다. **바뀐 결과**: 2.11 mm 넘는 숫자 입력
  (지금 도움말과 어긋나 거절되던 것뿐). 표 안 값·2.11·기본값·Enter, 숫자가 아닌 글·음수의 알림, -LAYERSTATE 선가중치는 전과 같다. 표는 CHANGELOG 219차 절
- [ ] 219차에 보고 두 것 — 「다음 후보」 모으기(`grep -n '다음 후보'` 32줄 가운데 고친 줄 24·가리키기만 하는 줄 1(179차)을 빼면 열린 항목 7, 이번에 하나를 고쳐 남은 것 6):
  MIRRTEXT 1의 MTEXT(165차 — 213차 지시에서 다시 보지 않는 것), 세로 문자의 자리맞추기 점(171·172차 — 실물 필요), DIMBASELINE의 직접 고른 기준(181·182차 —
  선형은 도움말이 분명하지만 둘째 치수보조선 가까이 고른 지금 결과가 바뀌고, 각도는 둘째 변부터 재는 방향을 적지 않아 실물 필요), 타원 호·스플라인 끝의 연장(EXT) 경로
  (196차 — 경로 모양을 적지 않아 실물 필요), -LINETYPE 설정(S)의 로드되지 않은 선종류(202차 — 찾은 정의를 로드해 현재로 한다는 글이 없고, 못 찾을 때 끝내기는 지금 결과가 바뀜),
  MLEADERALIGN 간격 지정(S)(205차 — 내용 범위를 재는 방향은 실물 필요, 기존 시험 [60, 70]이 바뀜). 함께 본 것: -LAYERSTATE 편집의 선가중치(같은 해석기·같은
  「(0.0mm - 2.11mm)」 프롬프트)도 2.11 mm 넘는 값을 알린 뒤 그 옵션을 끝낸다 — -LAYERSTATE 도움말을 읽지 않아 그대로 둠(다음 후보 — 220차가 도움말을 읽고 말이 없어 그대로, 아래).
  음수는 -LAYER 도움말이 따로 적지 않아 203차 CHPROP처럼 받지 않는다(실물 필요). MLEADER 도면층은 182차에 보고 둔 그대로다
- [x] -DIMSTYLE 복원(R)의 ~이름 뒤 앞 프롬프트(220차, Autodesk AutoCAD LT 2026 -DIMSTYLE 도움말 「복원」: ~ 뒤 스타일 이름이면 그 스타일과 현재 설정의 차이를 보이고,
  그 뒤 앞 프롬프트가 다시 나온다 — 명령이 끝나지 않음): `app/dashcmds-tables.ts`가 차이를 보인 뒤 명령을 끝내 스크립트의 다음 낱말이 새 명령으로 갔다(202차 표의 정확성 후보) —
  이제 「치수 스타일 이름 입력, [?] 또는 <치수 선택>:」을 다시 묻는다. **바뀐 결과**: 복원의 ~이름 뒤 입력(도움말과 어긋나 명령 끝으로 가던 것뿐).
  이름·?·Enter(치수 선택), 변수(V)의 ~이름(도움말이 그 뒤를 적지 않음)과 다른 옵션은 전과 같다. 새 글 없음. 표는 CHANGELOG 220차 절
- [ ] 220차에 보고 두 것 — 219차가 남긴 것: -LAYERSTATE 편집(E)의 선가중치는 고치지 않았다(2026 도움말에 -LAYERSTATE 쪽이 없고 — LAYERSTATE는 도면층 상태 관리자만,
  도면층 명령 목록에도 없음 — -LAYER 상태(State) 절의 편집은 「저장된 도면층 설정을 바꾸고 복원하면 그 설정을 쓴다」뿐이라 하위 프롬프트·선가중치 규칙·-LAYER 선가중치로 넘기는 글이 없음).
  219차 「다음 후보」 여섯(MIRRTEXT 1의 MTEXT·세로 문자 자리맞추기 점·DIMBASELINE 직접 고른 기준·타원 호·스플라인 끝 연장(EXT)·-LINETYPE 설정(S)의 로드 안 된 선종류·
  MLEADERALIGN 간격 지정)은 219차 판단 그대로(도움말이 분명하고 작은 것 없음). 202~204차 선가중치·선종류 입구 표에서 이번에 견준 남은 것: -DIMSTYLE 변수(V)의 ~이름
  (차이를 보인다는 말뿐 — 그 뒤 동작은 적지 않아 끝냄 그대로), -STYLE의 ? 뒤 끝냄·글꼴 이름 공백(202차 — 덜 분명·스크립트 결과가 넓게 바뀜), -LWEIGHT(새 프롬프트 글),
  DIMLWD·DIMLWE·치수 스타일 대화 상자 선가중치·entmod 370(204차 — 실물 필요). 같은 -DIMSTYLE 쪽에서 본 것: 차이 표의 열 차례 — 도움말 요지는 현재 설정을 첫 열로 적는 듯한데
  이 앱은 고른 스타일 먼저(변수(V) 머리줄 「변수 · 이름 · 현재 설정」)다. 화면 글만이고 원문 한 줄을 견주지 않아 그대로 둠(원문·실물 확인 필요)
- [ ] 221차에 보고 두 것 — 편집 명령·명령행 옵션 밖 후보 표(코덱·단위 표시 — 표는 CHANGELOG 221차 절)에서 음영 플롯 76~78만 고쳤다(위 6단계 221차 항목). 남은 것:
  플롯 설정 147(참조서: 75의 표준 축척 값을 나타내는 실수 — 쓰기가 142/143에서 셈해 페이지 설정 대화 상자가 축척을 바꾸면 따라간다. 읽은 값을 지키면 낡을 수 있어 그대로)과
  148·149(용지 이미지 원점 — 용지를 바꿀 때 다시 셈하는지 참조서에 없어 그대로, 실물 필요). 이번에 찾은 것: 플롯 설정 6(플롯 뷰 이름 — 참조서: 74 = 3이면 6이 플롯할 뷰)을
  두 쓰기가 늘 빈 글로 써서 뷰를 플롯하는 페이지 설정이 이름을 잃는다(157차 표는 6을 「씀」으로 봤다). DXF는 이름, R2000 DWG는 글(리더가 읽고 버림), R2004+ DWG는
  VIEW 레코드 핸들(핸들 흐름 — 리더는 읽고 버리고 쓰기는 0)이라 이름 ↔ 핸들 잇기가 새로 들어 작지 않다(다음 후보 — **229차가 고침, 아래 229차 항목**). 158차 VIEWPORT 칸 가운데 170(뷰포트 음영 플롯 —
  76과 같은 값 뜻, R2004+)은 같은 꼴이지만 도형이라 R13·R14 MVIEW·R12 경로와 장면 지문을 함께 봐야 한다(다음 후보 — **228차가 고침, 아래 228차 항목**). 머리말 $ANGBASE·$SNAPANG 단위(152차)는 그대로 실물 필요.
  ROADMAP 열린 항목이 아니라 고르지 않은 것(이번 지시는 열린 항목에서 고름 — 다음 후보, **222차가 고침 — 아래 222차 항목**): 단위 표시의 과학 지수와 측량 단위. `core/units.ts` formatLength(LUNITS 1)는
  `3.0500E+1`(이 앱 -UNITS 예 표·AutoCAD -UNITS 예는 `1.55E+01`, Autodesk rtos 예 `(rtos 17.5 1 4)` → `"1.7500E+01"` — 이 앱 LISP rtos·치수 DIMLUNIT 1·필드 %lu1은 이미 두 자리 지수)이고,
  formatAngle(AUNITS 4)은 AUPREC가 0이 아니면 십진 도(AUPREC 4면 `N 45.0000d E` — -UNITS 예 표 `N 45d0'0" E`, 이 앱 angtos 4·극좌표 툴팁은 이미 도분초)이고 정동쪽은
  `N 90d E`(angtos 4는 `E`)라 상태 막대·LIST·DIST·특성 글이 예와 다르다
- [x] 단위 표시의 과학 지수와 측량 단위(222차, Autodesk AutoCAD 2026 -UNITS 도움말 보고 형식 예 `1.55E+01`·`N 45d0'0" E`, UNITS 대화 상자 도움말: 측량 단위는
  N·S + 북·남에서 잰 90도 아래 각을 도/분/초로 + E·W, 정확한 동서남북이면 그 글자 하나): `core/units.ts` formatLength(LUNITS 1)는 지수를 부호와 두 자리 이상으로,
  formatAngle(AUNITS 4)은 각을 AUNITS 1과 같은 도/분/초(정밀도 0 도, 1·2 분, 3·4 초, 5 이상 초 소수)로, 정방위를 E·N·W·S 한 글자로 쓴다.
  AutoLISP rtos 1·angtos 4는 이 함수를 부른다(유한한 값은 결과 그대로). **바뀐 결과**: LUNITS 1·AUNITS 4 도면의 상태 막대·DIST·LIST·특성 팔레트·명령행 기본값 글뿐
  (저장 값·쓰기 코드 그대로, 다른 단위와 AUPREC 0의 정방위 밖 방위는 전과 같음). 표는 CHANGELOG 222차 절
- [x] 222차에 보고 두 것 — 보인 글을 다시 넣을 때: 명령행 좌표(`commandline.ts` NUM `e-?\d+`)는 `E+` 지수(`1.55E+01,2`)를 못 읽고, 특성 팔레트·동적 블록·연관 배열의
  각도 칸(core/units parseAngle)과 각도 프롬프트(askAngle — Number)는 측량 방위(`N 45d0'0" E`)를 못 읽는다(전 꼴도 못 읽어 이번 변경과 상관없음 — 지금 거절되는 입력을
  받는 고침이라 다음 후보, 방위는 도면 0 방향 기준 바꾸기가 함께 든다 — **223차가 고침, 0 방향을 바꾼 도면의 방위는 남김 — 아래 223차 항목**).
  **536차 확인**: 명령행 좌표·상대 좌표·상대 극좌표의 `E+`(`1.55E+01`·`1.55e+01`·`1.55E-01`·`1.55E01` × 셋)는 223차가 고쳐 있었다(가드 시험). 같은 수 꼴 `e-?\d+`가 남았던
  두 곳 — 수를 먼저 받는 물음(XLINE 각도·각도 프롬프트 등 — 값은 같고 명령 기록의 「물음 입력」 줄만 빠짐), 중심 표식 배수 글(`1.5E+00x`를 0으로) — 은 536차가 고침. 표는 CHANGELOG 536차 절
- [x] 536차에 보고 두 것 — NCOPY 변위(D)는 점으로 읽힌 입력을 글로 되돌린 뒤 `e-?\d+` 꼴로 다시 읽어, 1e21 이상 변위(JS 글 「1e+21」)는 0으로 복사된다(코드 읽기·끝 값 — 고치려면
  되돌리지 않고 점을 그대로 쓰는 편이 낫다). MOVE·COPY 변위의 같은 꼴(`modify.ts` parseVector)은 점 읽기가 먼저 받아 닿지 않음 — **537차가 고침**: 시험으로 1e21 이상 넷이 제자리
  (`3,2.5E+22`는 dy 2.5)·5e-11 밑이 제자리 복사임을 보고, D 길도 점을 그대로 쓰게 함(글 꼴은 `e[-+]?`). MOVE 변위는 가드 시험. 표는 CHANGELOG 537차 절
- [x] 537차 꼴의 다른 자리 — 글을 받는 물음(`express-util.ts` askString — Express 도구의 이름·속성 값·찾을 글·TCOUNT 「시작,증분」)도 친 글을 점으로 읽어 소수 10자리
  좌표 글로 되돌렸다 — **538차가 고침**: 시험으로 TCOUNT `1.00,1`이 소수 자리를 잃고(번호 1·2·3)·`1.5e-11,1`이 시작 0, GATTE `1,250.00`·`10<45`가 `1,250`·극좌표 값으로
  바뀜을 보고, 점 물음 깃발 `rawText`로 친 글은 친 그대로(클릭은 그대로 좌표 글). 표는 CHANGELOG 538차 절
- [x] 538차 꼴의 다른 자리 — 이름을 받는 물음(-VPORTS 구성 이름·ATTSYNC·MINSERT·LEADER·QLEADER 블록 이름·SCRIPT 파일 이름·LAYOUT 템플릿·배치 이름·비교할 도면 이름)도
  글도 받는 점 물음이라 좌표처럼 생긴 이름을 점으로 읽어 명령이 말없이 끝났다 — **540차가 고침**: 시험으로 -VPORTS 저장 `1,250.00`·ATTSYNC `@1,2`가 알림 없이 끝남을 보고
  (수만 `100`은 전에도 이름으로 읽힘), 열두 자리에 `rawText`. 표는 CHANGELOG 540차 절
- [x] 540차에 보고 둔 것 — 같은 꼴의 남은 글 물음(QLEADER 「주석 문자의 첫 번째 행·다음 행」, `allowText: true` 찾기의 41줄째부터) — **541차가 고침**: 시험으로 QLEADER 첫 행
  `1,250.00`이 지시선 없이 끝나고, DIMLINEAR·DIMJOGGED 치수 문자·CHANGE 새 문자가 친 글을 버리며, COLOR 트루컬러 `255,0,0`이 말없이 끝남을 보고, 글 물음 여섯 자리에 `rawText`.
  표는 CHANGELOG 541차 절
- [ ] 541차가 차례상 뒤로 둔 것(이 갈래의 남은 자리 — 고르려면 명령마다 따로): 하나짜리 이름 물음(그룹 `app.ts`·뷰 `viewcmds.ts`·UCS `ucs.ts`·배치 `layoutcmds.ts`·블록 `modify2.ts`·
  `annotate.ts`·여러 줄 스타일 `mlinecmds.ts`·LISP 파일 `lisp.ts`·변수 `tables.ts` — 쉼표 든 이름은 어차피 올바르지 않아 좋아지는 것은 알림 하나), 도면층 이름 목록(`vpcmds.ts` VPLAYER·
  `laytools.ts`·`filecmds-layout.ts` — `1,2`를 쉼표 목록으로 받는지 먼저), -WBLOCK 「기존 블록 이름」(`wblockcmd.ts`)·공용 물음(`editcmds2-query.ts`)은 코드를 읽지 않음.
  뺀 것: TEXT 줄 입력(클릭으로 새 자리 — 점도 받는 물음), 표현식·수 값 물음(점·수를 받음), COLOR 첫 물음에 R,G,B 바로 치기(도움말 근거 없음)
- [x] 541차가 새로 본 것 — COLOR 트루컬러가 「가장 가까운 색상표 색으로 저장됩니다」라 알리고 색 번호 7을 저장(`propcmds.ts` `parseColorInput` — `255,0,0` → 7) — **542차가 고침**:
  시험으로 `255,0,0`·`0,0,255`·`255,255,0`·`128,128,128`이 모두 7임을 보고, R,G,B의 색 번호 칸을 `nearestAci`로(1·5·2·8 — 알림과 저장소 관례대로). 표는 CHANGELOG 542차 절
- [x] 542차가 새로 본 것 — CHPROP·CHANGE 특성(P)의 「새 색상 [트루컬러(T)/색상표(CO)]」 물음(`propcmds.ts` changeProps `ask` — `rawText` 없음)이 친 `255,0,0`을 점으로 읽어
  객체 색을 기본값 BYLAYER로 바꿈(시험으로 봄). 그 물음은 트루컬러(T)·색상표(CO) 키워드도 받지 않음(코드 읽기 — 「T」는 오류 글). 541차가 뺀 COLOR 첫 물음 R,G,B 바로 치기와
  같은 꼴이지만 여기는 객체 색을 덮음 — 고르려면 T 키워드와 「빨강,초록,파랑 값 입력」 물음을 COLOR처럼 둘지·친 R,G,B를 글로 받을지 먼저
  — **622차가 고침**(둘 다 — T는 Autodesk CHPROP 도움말 색상 「Truecolor」대로 빨강,초록,파랑을 더 묻고, 친 R,G,B는 그 물음의 오류 글이 적은 대로 글 그대로). 표는 CHANGELOG 622차 절
- [x] 542차 꼴(R,G,B의 색 번호 칸이 늘 7)의 남은 자리 — GRADIENT 설정 색 1·2(`hatchcmd.ts`)·EATTEDIT 특성 탭 색상(`blockinsert.ts`)·특성 고르기 색 값
  (`edit/util/select.ts` — 크고 작음 비교·배경 가리기 색·SSX가 함께 씀)·프록시 그림 트루컬러 조각(`proxygeom.ts` — DWG·DXF로 쓸 때 객체로) — **543차가 고침**: 시험으로
  넷이 모두 7을 넣고 EATTEDIT는 바꾸지 않고 확인한 트루컬러 속성도 7로 바꿈을 보고, 색 번호 칸을 `nearestAci`로. 표는 CHANGELOG 543차 절
- [x] 트루컬러 갈래 닫기 — `nearestAci` 꼴 밖에서 트루컬러 값과 색 번호가 어긋나게 비교되는 자리: 유사 선택(SELECTSIMILAR) 색상 열쇠(`edit/util/select.ts` `similarKey`)가
  색 번호 칸까지 넣어 같은 트루컬러인데 62가 다른(543차 전 이 앱 = 7·다른 프로그램) 객체를 가름 — **544차가 고침**: 시험으로 DXF로 쓰고 읽은 255,0,0(62 7·1)·
  128,128,128(62 7·8)·0,0,255(62 7·5)가 모두 「1개를 찾음」임을 보고, 트루컬러는 트루컬러 값만 열쇠로. 표는 CHANGELOG 544차 절
- [x] 544차가 보지 않은 것 — 특성 창·빠른 특성의 여러 객체 색 판정(`app/propedit.ts` `commonValue` — 색 객체를 통째 JSON 글로 견줌)이 같은 트루컬러에 색 번호 칸만
  다른 객체를 「*여러 개*」로 봄 — **545차가 고침**: 시험으로 DXF로 쓰고 읽은 255,0,0(62 7·1)·128,128,128(62 7·8)과 진짜 특성 팔레트 색상 단추가 여러 개임을 보고,
  색상 칸의 트루컬러는 트루컬러 값(과 색상표 이름)만 견줌. 표는 CHANGELOG 545차 절.
  **트루컬러 갈래(541~545차) 닫음** — 친 R,G,B의 색 번호 칸(541차가 찾고 542 COLOR·543 GRADIENT·EATTEDIT·특성 고르기·프록시 그림을 `nearestAci`로)과 트루컬러 견줌(544 유사 선택·545 특성 창)이 모두 트루컬러 값 기준
- [ ] 544차가 판단 거리로 둔 것 — 도면층별(256)·블록별(0)에 rgb가 남은 객체를 그리기(`render/build.ts` colorSpec — 256+rgb는 트루컬러로)와 고르기(`select.ts`
  sameColor·colorText·유사 선택 열쇠 — 도면층별로)가 달리 봄, SSX `sameColor`는 그리기 쪽. 그런 객체가 어디서 생기는지(DXF 62 없이 420만 등)와 어느 쪽이 맞는지 먼저.
  545차 특성 창 판정(`commonValue`)도 이 자리는 옛 판정 그대로 — 어느 쪽으로 맞출지 정하면 함께
  그대로 둔 것: 십진 도(AUNITS 0) 표시의 `°`(-UNITS 예는 `45.0000` — 툴팁·LIST 등 이 앱 꼴이 넓게 바뀜),
  UNITMODE 1(입력 꼴 — 빈칸 없는 방위·피트-인치)은 읽고 쓰기만 하고 표시에 쓰지 않음, MASSPROP 관성 모멘트 등의 `toExponential(4)`(`1.2345e+6` — LUNITS와 상관없는
  MASSPROP 꼴이라 실물 필요), AUPREC로 반올림하면 90도가 되는 방위(`N 90d E` — 도움말에 없음, 실물 필요)
- [x] 보인 과학 지수·측량 방위를 다시 넣기(223차, Autodesk 도움말 "About Coordinate Entry": 좌표는 과학 표기, 각도는 측량 단위로도 넣는다 —
  "About Unit Format Conventions" 예 `@72'8"<n45d20'6"e`): 명령행 좌표(`commandline.ts`)는 지수 `E+`(`1.55E+01,2E+00`·`@1E+01<45`)를, 극좌표·원통·구 좌표의
  XY 각 자리는 측량 방위(`N45d0'0"E`·`N`)를 받는다(ANGBASE 0·ANGDIR 0 도면만). 특성 팔레트·동적 블록·연관 배열 각도 칸과 각도 프롬프트(annot2-common·express-util
  `askAngle`)는 방위를 AutoLISP `angtof`와 같은 규칙(`core/units` parseBearing — angtof도 이것을 부름, 결과 그대로)으로 받는다.
  **바뀐 기존 결과**: 글을 받는 점 프롬프트에서 `1E+01,2`·`10<N` 꼴은 글 대신 점(`10,2`·`1e1,2`와 같은 규칙). 표는 CHANGELOG 223차 절
- [ ] 223차에 보고 두 것 — 0 방향·방향(ANGBASE·ANGDIR)을 바꾼 도면에서 명령행 극좌표의 방위: 절대 방향(이 앱 상태 막대·DIST·극좌표 설정 추가 각도의 방위 표시가
  이 꼴)인지 방위 각을 도면 0 방향에서 잰 수처럼 읽는지 도움말에 없다(사용자 게시판에는 0 방향을 바꾼 도면에서 방위가 기대와 다르게 갔다는 글 — 실물 필요). 지금은 받지 않는다.
  같은 까닭으로 동적 입력 각도 칸의 방위도 받지 않는다. 직접 거리 `1E+01`(숫자 하나)은 점이 아니다 — POLYGON 반지름·ELLIPSE 다른 축처럼 글이면 다른 갈래
  (아래 변 수평·축 비율)로 가는 프롬프트에서 커서 방향 점으로 바뀌어 넣지 않았다(`1E1`은 이미 점이라 두 꼴이 다르게 간다 — 다음 후보).
  다른 각도 프롬프트(TEXT 회전·`draw.ts` getAngle·대시 명령 askAngleDeg·ROTATE — 수 읽기가 parseFloat·parseReal·도면 0 방향)의 방위와 극좌표 각 자리의 도/분/초·그라드·라디안,
  극좌표 거리의 피트-인치(도움말 예 `72'8"`) — **224차가 고침: 극좌표 각 자리의 도/분/초·그라드·라디안, 대시 명령·치수 문자 각도(A)의 방위·단위 글자 꼴, TEXT 회전의 방위.
  getAngle·ROTATE·parseFloat 프롬프트의 단위 글자 꼴과 거리의 피트-인치는 남김 — 아래 224차 항목**
- [x] 극좌표 각 자리와 각도 프롬프트의 도/분/초·그라드·라디안, 남은 각도 프롬프트의 방위(224차, Autodesk 도움말 "About Unit Format Conventions": 각도는 현재 단위와
  상관없이 다른 꼴로도 넣는다): 명령행 극좌표·원통·구 좌표의 각 자리(XY 각·구 좌표의 올려 본 각)는 `45d30'`·`45°`·`50g`·`0.7854r`을 받는다(`core/units` parseUnitAngle).
  방향 글자가 없는 수 각도라 수만 쓴 각과 같은 0 방향·방향에서 재므로 0 방향을 바꾼 도면에서도 받는다(극좌표 설정 추가 각도 parseAngleText와 같은 규칙).
  글을 받지 않는 점 프롬프트만이다(글을 받는 프롬프트는 전처럼 글 — CIRCLE 반지름 `10<45d30'` → 10 그대로). 대시 명령 askAngleDeg(-INSERT·-ATTEDIT 회전, -HATCH 각도,
  -UNITS 각도 0의 방향)와 치수 문자 각도(A — `dimcmds.ts` textOption)는 방위와 단위 글자 꼴을, annot2-common·express-util askAngle은 단위 글자 꼴을, TEXT·MTEXT 회전은
  방위를 더 받는다(모두 키워드가 없는 프롬프트, 수와 같은 동쪽 0·반시계). 기존 입력 결과는 그대로. 표는 CHANGELOG 224차 절
- [ ] 224차에 보고 두 것 — parseFloat로 각을 읽는 프롬프트(TEXT·MTEXT 회전, `draw.ts` getAngle — ARC 사이각·방향·ELLIPSE 회전·XLINE 각도, RECTANG 회전, ROTATE, PEDIT 접선 방향,
  LENGTHEN·CHAMFER 각도 등)는 `45d30'`을 45도, `50g`를 50도로 받는다(단위 글자를 버림 — 고치면 지금 받는 입력의 결과가 바뀌어 넣지 않았다). 그 가운데 방향 각 프롬프트
  (RECTANG 회전·PEDIT 접선 방향·ARC 방향)의 방위는 지금 받지 않아(오류 뒤 다시 묻거나 PEDIT처럼 조용히 그대로) 다음 후보, ROTATE는 크기 각(방위 뜻 없음)과 UCS·0 방향을 더하는 방향 각(223차와 같은 애매함)이라 남김.
  오류 없이 앞 값·0을 쓰는 각도 프롬프트(-HATCHEDIT 선·무늬 각도, CHANGE 문자·블록 새 회전 각도, MINSERT 블록 회전, 옛 LEADER 블록 회전, 치수선의 각도(R))와
  -STYLE 기울기(askReal), 글을 받는 점 프롬프트의 극좌표 단위 글자 꼴(`10<45d`는 글), 수만 쓴 각을 도면 AUNITS로 읽을지(지금은 늘 도 — 도움말 근거 필요), 극좌표 거리의 피트-인치
  — **225차가 고침: parseFloat로 각을 읽는 프롬프트의 단위 글자 꼴(아래 225차 항목). 나머지는 「225차에 보고 두 것」**
- [x] 각도 프롬프트가 단위 글자를 버리고 앞 수만 도로 읽던 것(225차, Autodesk 도움말 "About Unit Format Conventions": 각도는 현재 단위와 상관없이 도/분/초·그라드·라디안
  꼴로도 넣는다 — 그 단위로 읽어야 함): parseFloat로 각을 읽던 프롬프트 17곳(`draw.ts` getAngle — PLINE·DIST 호 모드·ELLIPSE 회전·호의 사이각·XLINE 참조 뒤 각도,
  RECTANG 회전, ARC 사이각·접선 방향, 타원형 호 시작·끝, XLINE 각도, TEXT·MTEXT 회전, ROTATE 회전·참조·새 각도, LENGTHEN 증분·전체 각도, CHAMFER 각도, 그립 회전·참조,
  PEDIT 접선)이 `core/units` parseAngleDegrees로 읽는다 — `45d30'` 45.5도, `50g` 45도, `0.7854r` 0.7854 라디안(전에는 45·50·0.7854도). 수만 쓴 각·못 읽는 꼴은 전처럼
  parseFloat, 0 방향·방향은 수와 같게, 키워드 글자(R·C·P·I)는 그대로. **바뀐 기존 결과**: 위 프롬프트의 단위 글자 꼴 각(고치기 전 값이 틀림). 표는 CHANGELOG 225차 절
- [ ] 225차에 보고 두 것 — parseFloat가 아닌 Number·식 계산으로 각을 읽는 프롬프트(-HATCHEDIT 선·무늬 각도, CHANGE 새 회전 각도, MINSERT 블록 회전, 옛 LEADER 블록 회전,
  치수선의 각도(R) — 오류 없이 앞 값·0을 쓰는 곳, DesignCenter 삽입 회전, ARRAY 항목 사이·채울 각도)와 -STYLE 기울기(askReal)의 단위 글자 꼴, 방향 각 프롬프트(RECTANG 회전·
  PEDIT 접선·ARC 방향·XLINE 각도·ROTATE 등)의 측량 방위(ROTATE는 크기 각과 UCS·0 방향을 더하는 방향 각이라 223차와 같은 애매함), 글을 받는 점 프롬프트의 극좌표 단위 글자 꼴,
  수만 쓴 각을 도면 AUNITS로 읽을지(지금은 늘 도 — 도움말 근거 필요), 극좌표 거리의 피트-인치
  — **226차가 고침: Number·식 계산으로 각을 읽는 프롬프트의 단위 글자 꼴(아래 226차 항목). 나머지는 「226차에 보고 두 것」**
- [x] Number·식으로 각을 읽던 프롬프트가 단위 글자 꼴에 조용히 앞 값·0을 쓰거나 오류 뒤 다시 묻던 것(226차, Autodesk 도움말 "About Unit Format Conventions"):
  -HATCHEDIT 사용자 정의 선 각도·무늬 각도, CHANGE 문자·블록 새 회전 각도, MINSERT 블록 회전 각도·회전(R), 옛 LEADER 주석 블록 회전, DIMLINEAR 회전(R), UCS Z,
  MOCORO 회전 모드, INSERT 대화 상자 회전 「화면상에 지정」, MLEADER 첫 번째·두 번째 각도 구속, DesignCenter 삽입 회전(R), ARRAYPOLAR·ARRAYEDIT 항목 사이·채울 각도
  (16 프롬프트)가 `core/units` numberAngleDegrees로 읽는다 — Number가 읽는 글은 그 값 그대로, NaN인 글만 단위 글자 꼴(`45d30'` 45.5도, `50g` 45도, `0.7854r`
  0.7854 라디안). ARRAY는 CAL 식이 먼저(식이 못 읽은 글만 단위 글자 꼴). 못 읽는 글(`45x` — parseFloat 대체가 아님)·수·키워드(MOCORO C 등·ARRAY EX)는 그대로.
  **바뀐 기존 결과**: 조용히 버리던 아홉 프롬프트의 단위 글자 꼴 각(앞 값·0 → 그 각). 표는 CHANGELOG 226차 절
- [ ] 226차에 보고 두 것 — askReal(수 정규식 + Number, 못 읽으면 「숫자 값이 필요합니다.」 뒤 다시)로 읽는 각도 프롬프트(-STYLE 기울기, -ARRAY 채울 각도·항목 사이 각도,
  XATTACH 회전, IMAGEATTACH·PDFATTACH 등 회전(R), TINSERT 회전)의 단위 글자 꼴, ARRAY 표현식(EX) 뒤 식 프롬프트의 단위 글자 꼴(식만 받음 — 그대로 둠),
  방향 각 프롬프트(RECTANG 회전·PEDIT 접선·ARC 방향·XLINE 각도·ROTATE 등)의 측량 방위(ROTATE는 223차와 같은 애매함), 글을 받는 점 프롬프트의 극좌표 단위 글자 꼴,
  수만 쓴 각을 도면 AUNITS로 읽을지(지금은 늘 도 — 도움말 근거 필요), 극좌표 거리의 피트-인치
  — **227차가 고침: askReal로 읽는 각도 프롬프트의 단위 글자 꼴(아래 227차 항목 — IMAGEATTACH 회전(R)은 없었음). 나머지는 각도 입력 꼴 줄기를 닫으며 「227차에 보고 두 것」으로 묶음**
- [x] askReal로 각을 읽던 프롬프트가 단위 글자 꼴을 거절하던 것(227차, Autodesk 도움말 "About Unit Format Conventions"): -STYLE 기울기 각도, -ARRAY 원형 채울 각도·
  항목 사이의 각도, XATTACH 삽입점 프롬프트의 회전(R)·명령행 판 삽입 뒤 회전, PDFATTACH 명령행 판 회전, TINSERT 명령행 판 회전(7 프롬프트)이 `app/dashcmds-ask.ts`
  parseRealAngle로 읽는다 — parseReal이 읽는 글은 그 값 그대로, 못 읽은 글만 단위 글자 꼴(`45d30'` 45.5도, `50g` 45도, `0.7854r` 0.7854 라디안). 식·16진·피트-인치·
  `45x`는 전처럼 「숫자 값이 필요합니다.」, -STYLE −85~85 검사는 도로 바꾼 값으로 그대로. 바뀌는 입력은 거절되던 단위 글자 꼴뿐(조용히 다른 값을 쓰던 갈래 없음).
  표는 CHANGELOG 227차 절
- [x] 각도 입력 꼴 줄기 닫음(223~227차, "About Coordinate Entry"·"About Unit Format Conventions"·"About Entering 2D Polar Coordinates"): 보인 꼴과 도움말이 적은 꼴을
  다시 넣게 — 명령행 좌표의 지수 `E+`와 극좌표·원통·구 좌표 각 자리의 측량 방위(223, ANGBASE 0·ANGDIR 0 도면)·도/분/초·그라드·라디안(224), 특성 팔레트·동적 블록·
  연관 배열 각도 칸의 방위(223), 각도 프롬프트의 방위(223·224 — 키워드 없는 동쪽 0·반시계 프롬프트)와 단위 글자 꼴(224 askAngleDeg 등, 225 parseFloat 17곳,
  226 Number·식 16 프롬프트, 227 askReal 7 프롬프트). 수만 쓴 각·못 읽는 글·키워드는 차수마다 그대로 두었다. 차수별 표는 CHANGELOG 223~227차 절
- [ ] 227차에 보고 두 것 — 각도 입력 꼴 줄기를 닫으며 실물(AutoCAD 결과)·도움말 근거가 더 있어야 정할 수 있는 것으로 묶음:
  (1) 방향 각 프롬프트(RECTANG 회전·PEDIT 접선·ARC 방향·XLINE 각도·ROTATE 참조 등)의 측량 방위 — ROTATE는 크기 각과 UCS·0 방향을 더하는 방향 각이 섞여 애매(223차),
  (2) 0 방향·방향(ANGBASE·ANGDIR)을 바꾼 도면의 방위(명령행 극좌표·동적 입력 각도 칸) — 절대 방향인지 도면 각처럼 읽는지 도움말에 없음,
  (3) 수만 쓴 각을 도면 AUNITS로 읽을지 — 명령행 각도 프롬프트는 늘 도, 동적 입력 각도 칸·특성 팔레트 각도 칸은 AUNITS(도움말 근거 필요),
  (4) 직접 거리 `1E+01`(숫자 하나) — 글을 받는 프롬프트에서 다른 갈래(POLYGON 아래 변 수평·ELLIPSE 축 비율)로 가 커서 방향 점으로 바꾸면 결과가 바뀜(`1E1`은 이미 점),
  (5) 극좌표 거리의 피트-인치(도움말 예 `72'8"` — 748차 고침: 직교 좌표·직접 거리도), (6) 동적 입력 칸 — 각도 칸의 방위와 상대 극좌표일 때의 각도 기준(위 「상대 극좌표일 때 동적 입력 각도 칸」 항목).
  그대로 둔 것(뜻이 달라 받지 않음): 글을 받는 점 프롬프트의 극좌표 단위 글자 꼴(`10<45d`는 글 — CIRCLE 반지름 parseFloat 10), ARRAY 표현식(EX) 뒤 식 프롬프트(식만 받음)
- [x] 배치 뷰포트의 음영 플롯 방식 170(228차, Autodesk DXF 참조서 VIEWPORT: 170 음영 플롯 방식 0 화면표시대로·1 와이어프레임·2 숨김·3 렌더, 333·348은 선택 핸들):
  모델에 칸이 없어 DXF 리더는 읽지 않고 DWG(R2004+) 리더는 UCS 직교 유형 다음 BS를 읽고 버렸으며 두 쓰기가 0 상수로 써서, 숨김·렌더로 플롯하게 둔 뷰포트가
  다시 저장하면 화면표시대로가 됐다 — 이제 두 리더가 1~3을 뷰포트에 두고(0·범위 밖은 칸 없음 — 0인 뷰포트의 모델은 그대로) 두 쓰기가 그 값을 쓴다
  (`core/finalize.ts` viewportShadePlotOf). 범위 밖(4·5 — 333·348 핸들과 함께여야 뜻이 섬)·값 없는 뷰포트·R2000·R12 출력은 전과 같은 0·바이트. 표는 CHANGELOG 228차 절
- [ ] 228차에 보고 두 것 — VIEWPORT 칸과 플롯 뷰 이름 후보 표(CHANGELOG 228차 절)에서 170만 고쳤다. 남은 것:
  333(셰이드 플롯)·348(비주얼 스타일)은 R2007+ DWG 핸들 흐름에 새 핸들을 이어야 해 작지 않다(170의 4·5도 이것과 함께).
  79(UCS 직교 유형 0~6)는 0이 아니면 346(기준 UCS 핸들 — 없으면 WORLD)과 함께 뜻이 서는데 쓰기가 346을 0으로 써서, 146(고도)은 79·345·346·110~112(UCS 묶음)와
  함께 보아야 해 다음 후보. 74(UCS 아이콘을 UCS 원점에)는 참조서가 「지금은 무시」라 고르지 않음. 61(주 격자선 빈도)은 참조서에 값 범위가 없어 다음 후보.
  292·282·141·142·63/421(조명)은 361(해)·348과 함께 볼 것이고, 63은 참조서가 「검정이 아닐 때만 씀」인데 두 쓰기가 늘 250·3355443을 써서 실물 필요.
  플롯 뷰 이름(PLOTSETTINGS 6 — 221차가 찾음): DXF 리더는 읽지 않고 두 쓰기가 '', R2000 DWG 글은 읽고 버리며 R2004+ DWG는 VIEW 레코드 핸들(리더 버림·쓰기 0)이다.
  DXF만 읽고 쓰면 작고 DWG에서는 지금처럼 잃어 새로 잃는 값은 없다(DXF → R2004+ DWG에서는 지금처럼 잃음) — 다음 후보
  (**플롯 뷰 이름은 229차가 DXF·DWG 모두 고침 — 아래 229차 항목. 146·61은 「229차에 보고 두 것」**)
- [x] 플롯 설정의 플롯 뷰 이름 6(229차, Autodesk DXF 참조서 PLOTSETTINGS — 배치 LAYOUT도 같은 AcDbPlotSettings: 6 플롯 뷰 이름, 74 = 3이면 6이 적은 뷰):
  모델에 칸이 없어 DXF 리더는 읽지 않고 DWG 리더는 R2000 글·R2004+ 배치 핸들을 읽고 버렸으며(PLOTSETTINGS 객체는 핸들을 읽지도 않음) 두 쓰기가 ''·핸들 0을 써서,
  뷰를 플롯하게 둔 배치·이름 있는 페이지 설정이 다시 저장하면 뷰 이름을 잃었다 — 이제 두 리더가 이름(R2004+ DWG는 VIEW 표로 핸들을 푼 레코드 이름)을 두고
  두 쓰기가 쓰는 VIEW 표에 그 이름이 있을 때만 그 레코드 이름(DXF 6·R2000 DWG 글)·핸들(R2004+ DWG)을 쓴다(`core/finalize.ts` plotViewOf).
  6은 창 구석처럼 74가 고르는 칸이라 74가 3이 아니어도 지킨다. VIEW 표에 없는 이름·지우거나 이름을 바꾼 뷰·이름 없는 새 도면은 전과 같은 ''·핸들 0·바이트. 표는 CHANGELOG 229차 절
- [ ] 229차에 보고 두 것 — 플롯 뷰 이름과 228차가 남긴 VIEWPORT 칸 후보 표(CHANGELOG 229차 절)에서 플롯 뷰 이름만 고쳤다. 남은 것:
  VIEWPORT 146(고도)은 79·345·346·110~112(UCS 묶음)와 함께 보아야 하고, 61(주 격자선 빈도)은 참조서에 값 범위가 없어 그대로(228차 판단 그대로).
  이번에 찾은 것: (1) VIEW 관리자의 이름 바꾸기는 뷰 연산만이라 플롯 설정의 뷰 이름이 따라가지 않는다 — AutoCAD DWG는 핸들 참조라 따라가는데 이 앱은 저장 때
  가리킬 것이 없어 빈 이름이 된다(값을 새로 잃지는 않음 — 고치려면 이름 바꾸기에 배치·페이지 설정 연산을 함께 넣어야 해 다음 후보).
  (2) 페이지 설정 대화 상자(`app/pagesetup-ui.ts`)에는 플롯 영역 「뷰」가 없어 읽은 74 = 3이 모형은 화면표시, 배치는 배치로 보이고, 확인하면 0·5로 바뀐다
  (뷰 이름 칸은 남음 — 새 대화 상자 선택지라 범위 밖, 다음 후보)
  (**(1)·(2)는 230차가 고침 — 아래 230차 항목. 146·61은 그대로**)
- [x] 페이지 설정 대화 상자의 플롯 영역 「뷰」(230차, Autodesk 페이지 설정 대화 상자 도움말 — 플롯 대상 배치/한계·범위·화면표시·뷰·윈도우,
  뷰는 VIEW로 저장한 이름 있는 뷰를 목록에서 고르고 저장된 뷰가 없으면 쓸 수 없음): 목록에 뷰가 없어 읽은 74 = 3이 화면표시·배치로 보이고
  다른 칸만 바꿔 적용해도 74가 0·5가 되던 것 — 이제 그 공간에 저장된 뷰(모형은 모형 뷰, 배치는 종이 공간 뷰)가 있거나 읽은 영역이 뷰일 때 「뷰」와
  뷰 이름 목록을 두고, 74 = 3 ↔ 뷰, 6 ↔ 뷰 이름으로 오간다(적용은 뷰일 때만 6을 바꿈). PLOT은 그 뷰 범위를 창으로 그리고(-PLOT 모형 뷰(V)와 같은 꼴),
  VIEW 관리자 이름 바꾸기가 그 뷰를 쓰는 배치·이름 있는 페이지 설정의 6을 같은 명령 취소 단계에서 따라간다. 74가 3이 아닌 도면·새 도면은 그대로. 표는 CHANGELOG 230차 절
- [ ] 230차에 보고 두 것 — 플롯 영역 「뷰」를 다루며 본 다른 갈래:
  (1) -PLOT 모형 뷰(V)는 뷰 중심만 써서(대상 점을 더하지 않음) 대상 점(VIEW 12)이 0이 아닌 뷰는 PLOT 대화 상자·VIEW 복원과 다른 영역을 그린다
  (이 앱이 만든 뷰는 대상이 0이라 같음 — 고치면 기존 -PLOT 결과가 바뀌어 따로). (2) -PLOT 배치 뷰(V)는 이름을 받고도 배치 전체를 플롯한다(**231차가 고침 — 아래 231차 항목**).
  (3) -PLOT·PREVIEW·PUBLISH는 배치·모형 페이지 설정의 플롯 영역(74)을 읽지 않는다(PUBLISH는 범위·화면표시·윈도우도 배치 그대로 — 뷰만의 일이 아님).
  (4) 뷰의 비틀림·평면이 아닌 보기 방향은 플롯 범위에서 무시한다(VIEW 복원과 같음). (5) 뷰를 지우면 플롯 설정의 6은 남고 저장 때 ''(229차 그대로 —
  AutoCAD가 뷰를 지울 때 그 뷰를 쓰는 페이지 설정을 어떻게 하는지는 실물 필요)
- [x] -PLOT 배치 뷰(V)(231차, Autodesk -PLOT 도움말 — 플롯 영역의 뷰는 모형·배치 모두 VIEW로 저장한 뷰를 플롯): 「뷰 이름 입력:」으로 받은 이름을 버리고
  「배치의 이름 있는 뷰는 쓰지 않고…」를 알린 뒤 배치 전체를 플롯하던 것 — 이제 PLOT 대화 상자의 플롯 영역 뷰(74 = 3)와 같은 `plotViewRect`(종이 공간 뷰만,
  중심 + 대상)로 그 범위를 창으로 플롯하고 다음 PLOT 처음 칸도 그 뷰다. 없는 이름·모형 뷰 이름·Enter는 전처럼 한 번만 묻고 배치 전체(이름은 「뷰 "…"을(를) 찾을 수 없습니다.」),
  쓰지 않게 된 옛 알림 열쇠는 네 언어 사전에서 뺌. 모형 뷰(V)·배치의 다른 영역·간단 구성은 그대로. 표는 CHANGELOG 231차 절
- [ ] 231차에 보고 두 것 — 230차 보고 (3) 가운데 -PLOT 쪽을 보고 함께 하지 않은 까닭:
  -PLOT 간단 구성(페이지 설정 이름)은 이름 있는 페이지 설정에서 용지·방향·플롯 스타일·장치만 쓰고 플롯 영역(74)·창 구석·축척·간격띄우기·중심을 모두 버리며,
  Enter(지금 배치·모형의 페이지 설정)는 앞 플롯 설정(lastSettings)이 앞선다. 74 = 3만 이으면 범위·한계·윈도우(1·2·4)는 버리는 어긋남이 생기고,
  모든 74를 이으면 74가 5·0이 아닌 이름 있는 설정의 기존 -PLOT 결과가 바뀐다(Enter 갈래는 앞 플롯과의 차례도 새로 정해야 함) — 작지 않아 따로.
  PREVIEW·PUBLISH 쪽은 230차 보고 그대로. 배치 V에서 없는 이름을 다시 묻지 않는 것(모형 V는 다시 물음)은 전과 같은 흐름으로 두었다(AutoCAD 동작은 도움말에 없음 — 실물 필요)
- [x] 명명된 뷰의 렌더 모드 281(232차, Autodesk DXF 참조서 VIEW 표 — 0 2D 최적화·1 와이어프레임·2 숨은선·3 평면 음영·4 고러드 음영·5 평면 음영 + 와이어프레임·
  6 고러드 음영 + 와이어프레임, SHADEMODE와 같은 값): 모델에 칸이 없어 DXF 리더는 읽지 않고 DWG 리더는 R2000+ RC(153차가 종이 공간 비트를 읽으려고 지나가는 자리)를
  읽고 버렸으며 두 쓰기가 0을 상수로 써서, 숨은선·음영으로 저장한 뷰를 다시 저장하면 2D 최적화가 됐다(VIEWPORT 도형의 281은 이미 읽고 씀) — 이제 두 리더가 1~6을
  뷰 레코드에 두고 두 쓰기가 그 값을 쓴다(`core/finalize.ts` viewRenderModeOf). 0·범위 밖·값 없는 뷰·새 도면·R12 DXF는 전과 같은 0·바이트. 표는 CHANGELOG 232차 절
- [ ] 232차에 보고 두 것 — 플롯 설정·VIEWPORT 밖 표·객체 후보 표(CHANGELOG 232차 절)에서 VIEW 281만 고쳤다. 남은 것:
  (1) VIEW 71(보기 모드 — 원근·앞뒤 자르기 비트)·42(렌즈 길이)·43·44(앞뒤 자르기 면)는 두 리더가 지나가며 버리고 두 쓰기가 0·50·0·0으로 쓰는데, 비트가 렌즈·자르기 면과
  함께여야 뜻이 서는 묶음이라 하나로 고르지 않았다(이 앱 VIEW 복원은 원근·자르기를 쓰지 않음 — 다음 후보, 71의 8(UCS 따라감)은 DWG VIEW에 자리 없음). **233차가 고침**(아래 233차 항목).
  (2) VIEW 72(뷰에 UCS)·110~112·79·146·345·346·73(카메라 플롯): DXF 쓰기는 72 0, DWG 쓰기는 B 1 + 세계 UCS(「AutoCAD처럼」)로 두 형식 출력이 어긋나고,
  DWG 리더는 종이 공간 비트에서 멈춘다 — UCS 묶음과 345·346 핸들 잇기가 들어 작지 않음.
  (3) VPORT 281·71·43·44·50·72~76·65·60·61·조명: 두 쓰기가 상수, 리더는 버림. 저장 직전 `app/vports.ts` currentActives가 *Active를 이 앱 화면(늘 2D)으로
  칸 목록에서 다시 만들어 읽은 값을 두어도 화면과 어긋나고, 50은 152차 $SNAPANG 단위(실물 필요)·75·76은 세션 변수 SNAPMODE·GRIDMODE와 엮인다.
  (4) UCS 146(고도)·79: DXF 리더는 읽지 않고 쓰기는 0, DWG 리더는 Y 축에서 멈춘다(그 자리를 지나지 않음 — 현재 고도 줄기와도 엮여 다음 후보).
  **235차가 고침**(146만 — 아래 235차 항목, 79·346·71/13은 「235차에 보고 두 것」).
  (5) LAYOUT 76(UCS 직교 유형 — DWG BS 읽고 버림, 두 쓰기 0)은 0이 아니면 346(기준 UCS 핸들 — 쓰기가 쓰지 않음)과 함께여야 해 228차 VIEWPORT 79 판단 그대로.
  (6) LAYER 347 재질은 새 핸들 잇기(쓰기 메모 알려진 한계 그대로). 이번에 본 앱 갈래: VIEW 관리자의 경계 업데이트는 지금 화면으로 새 레코드를 만들어
  방향·대상·비틀림과 함께 렌더 모드도 0이 된다(AutoCAD가 경계만 바꿀 때 다른 칸을 남기는지는 도움말을 받지 않아 그대로 — 전과 같은 결과)
- [x] 명명된 뷰의 보기 모드·렌즈·앞뒤 자르기 묶음 71·42·43·44(233차, Autodesk DXF 참조서 VIEW 표 — 42 렌즈 길이, 43·44 앞뒤 자르기 면, 71 VIEWMODE 비트
  1 원근·2 앞 자르기·4 뒤 자르기·8 UCS 따라감·16 앞 자르기 면이 눈에 있지 않음): 두 리더가 지나가며 버리고 두 쓰기가 0·50·0·0으로 써서 원근·자르기 뷰를 다시 저장하면
  그 설정을 잃었다 — 이제 모델 `ViewRecord.projection` 한 칸에 묶음으로 두고(거른 넷이 모두 기본이면 칸 없음) 두 쓰기가 그 값을 쓴다
  (`core/finalize.ts` viewProjectionOf — 71 0~31 정수·42 양수 유한·43·44 유한, 칸마다 아니면 0·50·0·0). DWG 보기 모드 비트는 1·2·4·16과 일대일(넷째 비트는 16의 반대)이고
  71의 8은 DWG VIEW에 자리가 없어 DWG로 쓰면 빠진다(전에도 잃음 — 새로 잃는 값 없음). 새 도면·기본값 뷰·범위 밖 값은 전과 같은 바이트.
  화면은 원근·자르기를 쓰지 않음(VIEW 복원·230차 플롯 뷰 범위 그대로 — 저장에서만 지킨다). 표는 CHANGELOG 233차 절
- [ ] 233차에 보고 두 것 — VIEW 71·42·43·44 묶음만 고쳤다. 남은 것:
  (1) 화면은 원근·자르기를 쓰지 않는다: VIEW 복원·플롯 뷰 범위가 원근 뷰를 평행 투영으로, 자르기 면 없이 보인다(이 앱 화면은 늘 2D — 3D 보기가 들어야 해 작지 않음).
  (2) 71의 8(UCS 따라감)은 DWG VIEW에 자리가 없어 DWG로 저장하면 빠진다(형식 한계 — DXF끼리는 남음).
  (3) VIEW 관리자의 새로 만들기·경계 업데이트는 지금 화면으로 새 레코드를 만들어 묶음도 기본이 된다(232차 렌더 모드와 같은 갈래 — 전과 같은 결과, AutoCAD가 경계만 바꿀 때
  다른 칸을 남기는지는 도움말을 받지 않아 그대로 — **234차가 도움말을 읽음: 범위가 적혀 있지 않아 그대로, 아래 「234차에 보고 두 것」**). (4) VPORT의 같은 칸(71·43·44 — 42는 이미 읽음)은 232차 보고 (3)(*Active를 화면으로 다시 만듦) 그대로.
  (5) R12 이하 DWG 리더(r12.ts)는 VIEW 표를 읽지 않는다(뷰 이름부터 없음 — 따로). 232차 보고 (2)·(4)·(5)·(6)은 그대로 남았다
- [ ] 234차에 보고 두 것 — VIEW 관리자가 기존 뷰를 고칠 때 읽은 칸을 버리는지(233차 보고 (3)). Autodesk View Manager 도움말은 도면층 업데이트를
  「고른 뷰에 저장한 도면층 정보를 지금 뷰포트의 도면층 표시에 맞춘다」로 범위를 분명히 적지만, 경계 편집은 「고른 뷰를 보이고 나머지를 옅게 그려 경계를 보인다」고만 적어
  무엇을 바꾸고 무엇을 남기는지(경계만인지, 카메라·렌즈·자르기·비주얼 스타일을 지키는지)·경계를 어떻게 받는지가 없다 — 코드는 고치지 않았다. 연산 표는 CHANGELOG 234차 절.
  (1) 경계 업데이트(B)는 지금 화면·지금 공간으로 새 레코드를 만들어(핸들만 옛것) 방향·대상·비틀림·렌더 모드(281)·보기 모드 묶음(71·42·43·44)·70의 1 밖 비트·
  확장 자료·확장 사전 핸들을 버린다(전과 같은 결과 — 지키려면 실물 또는 범위를 적은 근거 필요). (2) 모형 뷰를 배치에서 경계 업데이트하면 종이 공간 뷰가 된다
  (AutoCAD 동작은 도움말에 없음 — 실물 필요). (3) 이 앱은 경계를 창으로 받지 않고 지금 화면을 쓰며 단추 이름도 도움말의 「경계 편집」과 다르다
  (바꾸면 새 UI 글·동작 바뀜 — 따로). (4) 도면층 업데이트는 이 앱에 없다(뷰 레코드에 도면층 스냅숏 칸이 없음 — 새 기능).
  이름 바꾸기(230차)는 레코드를 옮겨 모든 칸이 남고, 새로 만들기·-VIEW 저장(같은 이름 덮어쓰기 포함)은 지금 화면으로 새 뷰를 만드는 것이 맞아 그대로
- [x] 이름 있는 UCS의 고도 146(235차, Autodesk DXF 참조서 UCS 표 — 146 고도, 79 늘 0): 모델에 칸이 없어 DXF 리더는 읽지 않고 DWG 리더는 Y 축에서 멈췄으며
  두 쓰기가 0을 상수로 써서, 고도를 둔 UCS를 다시 저장하면 고도를 잃었다 — 이제 두 리더가 유한하고 0이 아닌 고도를 `UcsRecord.elevation`에 두고 두 쓰기가 그 값을 쓴다
  (`core/finalize.ts` ucsElevationOf — 유한하지 않으면 0). DWG는 R2000+ Y 축 바로 뒤 BD(이 앱 쓰기가 BD·BS·BS를 쓰는 자리의 첫 칸 — VIEW 연결 UCS·VPORT·VIEWPORT 도형과 같은 꼴),
  본문이 짧으면 전처럼 0(try + 자료 흐름 넘음 검사). 새 도면·고도 없는 UCS·0·유한하지 않은 값·R12 DXF는 전과 같은 0·바이트.
  화면(UCS 복원·현재 고도)은 146을 쓰지 않음 — 저장에서만 지킨다. 표는 CHANGELOG 235차 절
- [ ] 235차에 보고 두 것 — UCS 146만 고쳤다. 남은 것:
  (1) 346(직교 UCS의 기준 UCS 핸들 — 79가 0이 아닐 때만)과 71·13(직교 유형마다 되풀이되는 직교 원점 묶음): 두 리더가 읽지 않고 두 쓰기가 쓰지 않는다(DWG는 핸들 0).
  새 핸들 잇기·되풀이 묶음이 들고 DWG 쪽 되풀이 묶음 자리는 이 앱 코드에 근거가 없어 작지 않음. 79는 참조서가 「늘 0」으로 적어 그대로(346 설명은 0이 아닌 79를 말해 참조서 안에서 어긋남).
  (2) DWG UCS 레코드의 고도 뒤 BS 둘과 R2000+ 핸들 둘(기준 UCS·이름 있는 UCS)은 뜻을 확인할 근거가 이 앱 쓰기뿐이라 읽지 않고 쓰기도 0 그대로.
  (3) UCS를 복원할 때 레코드의 고도를 쓸지(현재 고도 ELEVATION·화면) — 이 앱 UCS는 2D(원점 X·Y와 X 축 각도)만 다루고 현재 고도 줄기(205~212차)는 닫혀 따로.
  (4) UCS 저장(S)이 같은 이름을 덮어쓰면 새 레코드라 고도 칸이 없어진다(VIEW 저장과 같은 갈래 — 전과 같은 결과). LISP entget(UCS)은 10·11·12만 돌려준다(VIEW 281·묶음과 같이 그대로).
  (5) VIEW 연결 UCS의 146(232차 보고 (2))은 그대로 — DWG 리더가 종이 공간 비트에서 멈추고 DXF 쓰기 72 0과 DWG 쓰기 B 1이 어긋나는 묶음
- [ ] 236차에 보고 두 것 — 232차 후보 표를 OBJECTS 절 객체(LAYOUT 배치 칸·IMAGEDEF·IMAGEDEF_REACTOR·RASTERVARIABLES·WIPEOUTVARIABLES·SCALE·DICTIONARYVAR·SORTENTSTABLE)로 넓혔으나
  같은 꼴로 고칠 칸이 없어 코드는 고치지 않았다(표는 CHANGELOG 236차 절). 두 리더·두 쓰기가 짝이 맞거나, 참조서가 값을 정한 칸(IMAGEDEF 90 클래스 판 0·IMAGEDEF_REACTOR 90 클래스 판 2)이다.
  (1) SCALE 70: DXF 리더는 읽지 않고 쓰기는 0, DWG 리더는 BS를 읽고 버리고 쓰기는 0 — Autodesk DXF 참조서(2018) 목차에 SCALE 쪽이 없어 뜻·범위 근거가 없다(실물 필요).
  (2) LAYOUT 76·345·346과 DWG R2004+ 뷰포트 수·뷰포트 핸들 목록(리더는 BL을 읽고 버리고 쓰기는 0, 목록 없음): 새 핸들 잇기·되풀이 핸들이라 작지 않음(232차 보고 (5) 그대로).
  (3) DWG에서 연 DICTIONARYVAR를 DXF로 쓰면 참조서의 하위 클래스 표지(100 DictionaryVariables) 없이 280·1만 나간다(DWG 리더가 표지를 만들지 않음 — 값은 잃지 않음).
  고치면 DWG → DXF 결과가 한 줄 늘어 기존 결과가 바뀌므로 따로(AutoCAD가 표지 없는 것을 어떻게 받는지는 실물 필요). 쓰기 메모의 낡은 문구(「DWG 리더가 해석하지 않아 빠진다」)는 236차가 고침.
  **237차가 고침**(DWG 리더가 표지를 넣음 — 아래 237차 항목).
  (4) DIMASSOC 301·302(참조 도면 핸들 글)는 DWG 배치(표본으로 정한 자리)에 둘 곳이 없어 DXF → DWG에서 빠질 수 있다 — DWG 자리 근거 없음.
- [x] DWG에서 연 DICTIONARYVAR를 DXF로 쓸 때 하위 클래스 표지(237차, Autodesk DXF 참조서 DICTIONARYVAR — 330 소유 사전 뒤 100 DictionaryVariables, 280, 1):
  DWG 리더가 RC·TV를 280·1로만 풀어 DWG → DXF 출력에 표지가 빠졌다 — 이제 DWG 리더(`io/dwg/build.ts`)가 RASTERVARIABLES·WIPEOUTVARIABLES처럼 원본 태그 앞에 표지를 둔다.
  DWG 리더가 원본 태그로 풀어 DXF 쓰기가 그대로 내보내는 다른 객체(RASTERVARIABLES·WIPEOUTVARIABLES·FIELD·FIELDLIST·DIMASSOC·주석 축척 레코드·동적 블록·연관 망·TABLESTYLE·MLEADERSTYLE)는
  표지를 이미 넣어 DICTIONARYVAR 하나만 고쳤다(표는 CHANGELOG 237차 절). DXF에서 연 것은 그대로(표지 한 번), 값·DWG 출력·새 도면 바이트는 같다.
  바뀐 결과: DWG에서 연 도면을 DXF로 쓴 출력의 DICTIONARYVAR마다 100 줄 하나
- [ ] 237차에 보고 두 것 — (1) 표지 없이 저장된 DXF(236차 이하 이 앱이 DWG에서 바꾼 것·다른 프로그램)를 열어 다시 쓰면 표지 없는 원본 태그를 그대로 쓴다
  (DXF에서 연 것은 읽은 그대로 지키는 규칙 — DXF 쓰기에서 덧대면 DXF → DXF 결과가 바뀌어 따로, 실물 필요). 변수 값은 잃지 않는다.
  (2) 이번 표는 OBJECTS 절 객체만 보았다 — DWG 리더가 원본 태그로 푸는 도형(ACAD_TABLE 등)의 표지는 표 밖.
  **238차가 봄**(빠지는 도형 없음 — 아래 238차 항목).
  (3) AutoCAD가 표지 없는 DICTIONARYVAR를 어떻게 받는지는 그대로 실물 필요(이 앱 출력에는 이제 없음).
- [x] DWG에서 연 도형을 DXF로 쓸 때의 하위 클래스 표지 표(238차, Autodesk DXF 참조서 3DSOLID·OLE2FRAME 쪽과 208차가 읽은 ACAD_TABLE 쪽):
  DWG 리더가 도형에 만드는 태그 배열은 ACAD_TABLE 하나(100 AcDbTable부터 — 쓰기가 앞에 AcDbBlockReference)이고, DWG 자료로 쓰기가 만드는 OLE2FRAME(AcDbOle2Frame)·
  ACIS(AcDbModelerGeometry, 3DSOLID R2007+ AcDb3dSolid) 태그도 표지를 담는다. 나머지 도형은 출처와 상관없이 쓰기가 표지를 직접 쓴다 — 고칠 도형이 없어 코드는 그대로(표는 CHANGELOG 238차 절).
  쓰기 메모의 낡은 줄(OLE2FRAME 「모델에 OLE 자료가 없어 뺀다」, DWG ACIS 「빠진다」)은 지금 동작으로 고침
- [ ] 238차에 보고 두 것 — (1) REGION 참조서 쪽을 찾지 못했다(검색 두 번) — BODY·3DSOLID와 같은 AcDbModelerGeometry로 쓰지만 REGION 쪽 근거는 없음.
  (2) 3DSOLID의 AcDb3dSolid·350을 R2000·R2004 DXF에 쓰지 않는 것은 AutoCAD 표본 꼴이고 참조서는 판을 가르지 않는다 — 실물 필요.
  (3) DWG의 SURFACE 계열(SAT를 풀지 않음)·R13·R14 판 1.x·R2013+ ACIS는 DXF에 와이어로 쓰거나 빠진다(표지가 아니라 값 잃음 — 쓰기 메모 알려진 한계, 새 ACIS 쓰기가 들어 작지 않음).
  (4) DWG의 ACAD_PROXY_ENTITY·LIGHT 등 모르는 도형은 원본 태그가 없어 DXF에 프록시로 남지 않고 그림 도형으로 바뀌거나 빠진다(지금 길 그대로 — 프록시 자료를 DXF 태그로 옮기는 근거 없음).
- [x] 저장에서 잃는 값·하위 클래스 표지 줄기 닫음(232~238차): VIEW 281(232)·VIEW 71·42·43·44(233)·UCS 146(235)·DWG에서 연 DICTIONARYVAR 표지(237)를 고쳤고,
  234·236·238차는 표만 남겼다. 남은 칸은 위 232~238차 「보고 두 것」 항목 그대로 두고 다시 보지 않는다(실물·새 핸들 잇기·근거 없음)
- [x] 휴대폰 보기 면적 카드의 추가·빼기 모드(239차, Autodesk MEASUREGEOM 도움말 면적 — 정한 면적마다 면적과 둘레, 면적 추가는 총합을 이어 센다):
  명령행은 잴 때마다 「면적 = …, 둘레 = …」와 「총 면적 = …」 두 줄인데 결과 카드는 총 면적만 이름 「면적」으로 보여(보기 모드는 명령행을 숨김) 방금 잰 면적·둘레를 볼 수 없었다.
  이제 두 줄이 같은 측정 값을 달아 카드가 큰 값 총 면적, 보조 줄 면적·둘레를 보이고 끝의 총 면적도 이름 「총 면적」. 명령행 글·모드 없는 면적은 그대로.
  재기 단추와 데스크톱 명령의 견줌 표는 CHANGELOG 239차 절
- [ ] 239차에 보고 두 것 — (1) 거리 카드는 두 점의 Z가 다를 때 XY 평면으로부터의 각도를 보이지 않는다(ΔZ만 — 명령행에는 있음). MEASUREGEOM 도움말은 이 각도를 적지 않고
  휴대폰 보기는 주로 2D 도면이라 고르지 않음. **266차가 고침**(근거는 명령행과의 일관성 — 아래 266차 항목). (2) 건축·공학 단위(LUNITS 3·4)에서 거리·반지름 글의 피트-인치 뒤에 단위 꼬리(` in`)가 붙고, 면적은 소수로만 보인다
  (`core/units.ts` formatArea — 제곱 인치·제곱 피트 — 는 쓰는 곳이 없다). 데스크톱 명령행과 카드가 같아 둘 다의 일이고 AutoCAD 실물 글 꼴이 필요하다.
  **240차가 고침**(단위 꼬리 — 아래 240차 항목). 면적 꼴은 도움말 근거가 없어 「240차에 보고 두 것」.
  (3) 누른 객체의 정보 카드는 특성 팔레트와 같은 목록이라 타원 둘레가 라마누잔 근사(AREA는 수치 적분)이고 열린 폴리선·타원호·스플라인은 면적이 없다 — 재기 단추 밖, 데스크톱 특성 팔레트와 같다.
  (4) 카드의 단위(거리 mm·면적 mm²)는 명령행(AREA는 단위 없음)과 다르지만 카드 안에서 한 꼴이라 그대로. 뷰포트 안 모형 객체의 반지름·각도·면적 재기는 위 도면 공간 DIST 항목들 아래의 열린 항목 그대로
- [x] 건축·공학 단위(LUNITS 3·4) 도면의 재기 글에 피트-인치 뒤 단위 꼬리가 겹쳐 붙던 것(240차, Autodesk UNITS 도움말 — 두 꼴은 피트-인치로 보이고 도면 단위 하나를 1인치로 본다):
  DIST·MEASUREGEOM 거리·다중 점·반지름 명령행과 도면 위 결과 글·툴팁, LIST 길이 합계, 휴대폰 보기 결과 카드(거리·누적 거리·반지름·지름·둘레)가 `4'-2" in`처럼 적던 것을 `4'-2"`로.
  상태 막대 좌표·LIST 객체 줄·DIST 증분 줄은 이미 꼬리 없이 썼다. 카드 면적 큰 값(소수)의 제곱 단위와 다른 단위 도면은 그대로(표는 CHANGELOG 240차 절)
- [ ] 240차에 보고 두 것 — (1) 건축·공학 단위의 면적 꼴: AREA·UNITS 도움말이 면적을 제곱 인치·제곱 피트로 적는지 말하지 않아 명령행·카드 면적은 소수 그대로,
  `core/units.ts` formatArea(쓰는 곳 없음, 「제곱 in」 같은 한국어 고정 글이라 쓰려면 네 언어 사전도 든다)도 그대로 — AutoCAD 실물 글 꼴 필요.
  (2) 두 단위에서 INSUNITS가 인치가 아니면(예: 피트) 카드 면적의 ` ft²`가 도움말의 「도면 단위 하나 = 1인치」와 어긋날 수 있다 — (1)과 함께 실물 필요.
  (3) 건축 단위 길이 글은 인치 정수부가 0이면 쓰지 않는다(12.5 → `1'-1/2"` — 도움말 예 15.5 = `1'-3 1/2"`는 이 경우를 적지 않음). 모든 길이 글에 닿는 formatLength 꼴이라 재기 밖 — 근거 없이 바꾸지 않음
- [x] 휴대폰 보기 정보 카드의 값이 다른 언어 화면에서도 한국어로 남던 것(241차, 104차 규칙 — 화면 번역층은 도면에서 온 글만 지킨다):
  카드가 값 칸을 모두 번역층에서 빼 치수 종류(선형(수평)·정렬 등)가 영어·독일어·일본어·중국어 화면에서도 한국어였다. 이제 특성 팔레트와 같이 도면 글 줄(표시 문자·블록 이름·문자 내용)만 지키고
  앱 낱말 값은 화면 언어로. 재기 밖 갈래(정보 카드·도면층 시트·배치 탭·전체 보기·보기 링크)와 데스크톱의 견줌 표는 CHANGELOG 241차 절
- [ ] 241차에 보고 두 것 — (1) 치수의 정보 카드·특성 팔레트 제목이 「Dimension (선형(수평))」처럼 괄호 안은 한국어다(틀 「치수 ({0})」의 자리 글은 번역층이 옮기지 않는 규칙) — 데스크톱과 같아 고르지 않음.
  (2) 휴대폰 전체 보기 단추와 리본 범위 단추(ZOOMEXTENTS)는 편집 직후 미뤄 둔 다시 그리기를 기다리지 않는다(ZOOM 범위(E)·가운데 버튼 두 번 누르기는 기다림) — 휴대폰만의 다름이 아니고 보기 모드에서는 편집이 드물다.
  (3) 보기 링크의 배치가 도면에 없으면 휴대폰 보기는 알린 뒤 처음 볼 때 전체 맞추기를 건너뛰어 저장된(데스크톱 비율) 화면이 남는다(데스크톱은 링크 없이 연 화면과 같다) — 주소·그리기 틀을 엮는 시험이 들어 이번 차수 밖. **242차가 고침**(아래 242차 항목).
  (4) 보기 모드의 처음 전체 맞추기는 「이전 화면」에 저장된 화면을 하나 남긴다(데스크톱 첫 화면은 남기지 않음) — 보기 모드에는 ZOOM 이전이 없어 작음.
  (5) 휴대폰 도면층 시트는 동결 칸을 숨겨 동결된 도면층이 켜짐으로 보여도 안 보일 수 있다(「동결 해제」 단추) — README 「켜고 끄기만」 설계대로
- [x] 보기 링크의 배치가 도면에 없으면 휴대폰 보기가 파일에 저장된(데스크톱 비율) 화면에 머물던 것(242차, 데스크톱 규칙 — 적용하지 못한 링크는 링크 없이 연 것과 같음,
  README 휴대폰 보기 절 — 처음 열 때 도면 전체): 링크를 적용하지 못하면(배치가 없음, 적용 전에 다른 도면으로 바뀜) 휴대폰 보기는 처음 볼 때 도면 전체를 맞춘다
  (보기 모드면 곧, 편집 화면이면 들어갈 때). 적용한 링크·링크 없는 열기·데스크톱은 그대로(표는 CHANGELOG 242차 절)
- [ ] 242차에 보고 두 것 — (1) 241차 보고 (1)의 치수 제목 「치수 ({0})」 괄호 안 한국어는 작지 않다: 틀의 잡은 값을 그대로 끼우는 것은 공용 번역기(opencad-site-kit) 규칙이고,
  낱말별 열쇠로 바꾸면 typeName을 쓰는 곳(특성 팔레트·정보 카드 제목, 빠른 특성 종류 목록, LIST·DBLIST 명령행)과 네 사전에 치수 종류 열두 가지씩이 든다 — 데스크톱·휴대폰을 함께 맞추는 따로의 차수.
  (**304차가 고침**: 치수 종류 열둘의 통째 열쇠 「치수 (선형(수평))」 등과 개수 붙은 꼴 「치수 (선형(수평)) ({0})」을 네 사전에 — 번역층 규칙은 그대로)
  (2) 241차 보고 (2)·(4)·(5)는 그대로(휴대폰만의 다름 아님·작음·설계대로)
- [x] 모형 타일 뷰포트에서 손가락 조작이 손가락 밑이 아닌 활성 타일을 옮기고 누르던 것(243차, 앱 데스크톱 규칙 — 휠은 커서 아래 타일을, 누르기는 누른 타일을 활성으로):
  다른 타일을 누른 손가락은 그 타일을 활성으로만(톡·길게 누르기는 누르기가 아님, 끌면 그 타일을 옮김), 두 손가락 확대는 가운데 아래 타일을 활성으로, 타일 고르기 중 톡은 그 번호.
  손가락 조작과 데스크톱 마우스 조작의 견줌 표는 CHANGELOG 243차 절
- [ ] 243차에 보고 두 것 — (1) 세 손가락에서 확대 짝의 한 손가락을 떼면(3 → 2) 확대 상태를 다시 잡지 않아 남은 다른 짝으로 셈해 화면이 튄다 — 데스크톱에 맞는 조작이 없고
  세 손가락은 운영체제 몸짓(세 손가락 편집·화면 캡처)과 겹쳐 실제 기기 확인이 필요하다. **244차가 고침**(아래 244차 항목 — 손가락 수가 바뀐 순간 화면이 그대로인 것은 셈의 일).
  (2) 두 손가락 → 한 손가락이면 남은 손가락은 화면을 옮기지 않는다(튀지 않음 — 그대로).
  (3) 두 번 톡은 왼쪽 두 번 누르기와 같은 길이고 가운데 버튼 두 번 누르기(범위)에 맞는 손가락 몸짓은 없다 — 휴대폰 전체 보기 단추가 있어 새 몸짓은 새 기능. (4) 확대 단계는 손가락 거리 비(기기 감각)
- [x] 세 손가락에서 확대 짝의 한 손가락을 떼면(3 → 2) 화면이 튀던 것(244차, 243차 보고 (1) — 손가락 수가 바뀐 순간 화면은 그대로여야 한다):
  짝(먼저 닿은 두 손가락)의 하나를 떼거나 취소해 두 손가락 이상이 남으면 남은 두 손가락·지금 화면에서 확대 기준을 다시 잡는다(이어 벌리면 그 둘의 가운데가 중심).
  셋째를 더하는 것(짝 그대로)·짝 밖 손가락을 떼는 것·1 → 2·2 → 1은 그대로. 손가락 수 차례 표는 CHANGELOG 244차 절
- [ ] 244차에 보고 두 것 — (1) 운영체제가 세 손가락 몸짓을 가로채는 기기에서는 사건이 오지 않아 이 고침이 닿지 않는다(해롭지 않음) — 실제 휴대폰 기기 확인 없음.
  (2) 셋째 손가락의 움직임은 확대·이동 셈에 쓰지 않는다(먼저 닿은 두 손가락만) — 세 손가락 몸짓은 새 기능. (3) 243차 보고 (2)~(4)는 그대로
- [x] 휴대폰 보기에서 그룹에 든 객체나 여러 단 문자의 한 단을 누르면 묶음 전체를 골라 정보 카드가 뜨지 않던 것(245차, README 휴대폰 보기 절 「객체를 누르면 그 하나만 고르고」·시작 화면 안내):
  보기 모드의 누르기는 고르기 넓히기(PICKSTYLE 그룹·단마다 저장된 여러 단 문자 묶음) 없이 누른 그 하나. 편집 화면은 그대로. README 약속과 코드의 대조 표는 CHANGELOG 245차 절
- [ ] 245차에 보고 두 것 — (1) README 보기 단추 이름 줄은 마지막 단계의 10px 글자를 적지 않는다(코드는 10.5px 다음 10px·최소 폭 40px) — 틀린 약속은 아님.
  (2) 도움말(F1) 조작 표 「터치」에 길게 누르기(정밀 조준)가 없다. **246차가 고침**. (3) 보기 모드 도면층 시트 아래 안내 글이 데스크톱 글(행·이름 두 번 누르기, 오른쪽 클릭)이고
  행을 길게 누르면(안드로이드) 이름 바꾸기·지우기 메뉴가 뜬다 — README 약속(보이는 칸·단추) 밖, 시트를 보기 전용으로 할지는 따로의 차수. **246차가 고침**(아래 246차 항목).
  (4) 처음 고른 모드는 회전·창 크기 바뀜에 다시 고르지 않는다(README는 「엽니다」 — 바꾸면 재는 중 화면이 바뀌는 결과 바뀜)
- [x] 휴대폰 보기 모드 도면층 시트가 행 길게 누르기 메뉴·이름 고치기·현재 도면층 바꾸기·색 고르기를 열고 데스크톱 안내를 보이던 것(246차, 245차 보고 (2)·(3) — 보기 모드는 메뉴·두 번 눌러 고치기를 열지 않는다):
  보기 모드 시트는 켜고 끄기만(켜기 단추·모두 켜기·동결 해제·찾기는 그대로), 안내는 「도면층 켜고 끄기」, 시트를 연 채 모드를 바꾸면 다시 그림. 편집 화면 팔레트는 그대로.
  도움말(F1) 조작 표 「터치」에 「길게 누르기 = 정밀 조준」. 조작마다의 표는 CHANGELOG 246차 절
- [ ] 246차에 보고 두 것 — (1) 보기 모드 시트 머리의 탭(특성·찾기)으로 특성 팔레트에 가면 값을 고칠 수 있다 — 도면층 시트 밖이고, 특성 탭을 숨길지 읽기 전용으로 할지는 따로의 차수.
  **247차가 고침**(읽기 전용 — 아래 247차 항목).
  (2) 메뉴의 「이 도면층만 켜기」는 켜고 끄기의 한 갈래지만 보기 모드에서 메뉴와 함께 없어진다 — 보기 모드에 단추로 둘지는 새 기능.
  (3) 보기 모드에도 남긴 「동결 해제」(숨긴 동결 칸)·필터 반전은 그대로(앞 차수가 남긴 것). (4) 245차 보고 (1)·(4)는 그대로
- [x] 휴대폰 보기 모드에서 특성 시트·문자 찾기·배치 탭·키보드로 도면을 고칠 수 있던 것(247차, 246차 보고 (1) — 보기 모드는 보기·치수 확인):
  특성 탭은 읽기 전용(값은 보이고 글 칸 읽기 전용·고르기·단추 막음, 칸으로 온 고치기 사건도 처리기에 닿지 않음), 문자 찾기는 대치 없이 찾기만,
  배치 탭 길게 누르기는 메뉴를 열지 않고, 키보드 Delete·Backspace·Ctrl+X·Ctrl+V는 지우거나 붙여넣지 않는다. 편집 화면은 그대로. 길마다의 표는 CHANGELOG 247차 절
- [ ] 247차에 보고 두 것 — (1) 키보드 Ctrl+Z·Ctrl+Y(명령 취소·다시 실행)는 보기 모드에서도 편집 화면의 고침까지 되돌린다 — 보기 모드의 도면층 켜고 끄기도
  명령 취소 한 단계라 막으면 그것도 못 되돌려 판단이 든다. **251차가 고침**(보기 모드에서 한 단계만 되돌리고 다시 함 — 아래 251차 항목). (2) Enter·Space(명령 없음)의 직전 명령 반복이 편집 화면에서 쓴 명령(선 그리기·지우기 등)을
  보기 모드 측정 띠로 다시 돌린다 — 재기 명령 반복은 살려야 해 명령 갈래 목록이 든다(한 줄 아님). **248차가 고침**(보기 모드가 여는 명령만 반복 — 아래 248차 항목). (3) Ctrl+Shift+L(LAYERSTATE)·Ctrl+2(ADCENTER)·Ctrl+K(HYPERLINK)는
  보기 모드에서도 열린다. **250차가 고침**(보기 모드는 아무것도 하지 않음). (4) .scr·.lsp·.mnl 끌어 놓기가 보기 모드에서도 스크립트·AutoLISP를 돌린다 — 막으면 알림 글(네 언어)이 든다.
  **250차가 고침**(돌리지 않고 알림). (5) 응용프로그램 메뉴의 도면 특성…(DWGPROPS)은 보기 모드에서도 고칠 수 있다(읽기 전용 대화 상자가 맞으나 대화 상자 고침이 듦)·플롯 대화 상자는 페이지 설정을 배치에 남길 수 있다.
  **250차가 고침**(도면 특성은 읽기 전용, 플롯은 「배치에 적용」 없음 — 아래 250차 항목).
  (6) 보기 모드 특성 탭의 표 셀 「셀」 고르기 칸도 함께 막혀 기억한(처음) 셀 내용만 보인다. **248차가 고침**(보이는 값만 바꾸는 칸 표지). (7) 보기 모드에서 친 글자가 숨은 명령행 입력란에 쌓여 편집 화면으로 돌아오면 남는다.
  **251차가 고침**(보기 모드는 글자를 명령행으로 보내지 않음).
  (8) 곁에 찾은 것: Ctrl+Shift+C·Ctrl+Shift+V(COPYBASE·PASTEBLOCK)는 Ctrl 갈래가 Shift를 걸러 어느 화면에서도 닿지 않는다(코드 주석과 다름). **249차가 고침**(Ctrl+C·V와 같은 조건 — 아래 249차 항목)
- [x] 휴대폰 보기 모드의 표 「셀」 고르기가 막히고 Enter·Space가 편집 명령을 다시 돌리던 것(248차, 247차 보고 (6)·(2)):
  보이는 값만 바꾸는 칸(표지 `data-display-only` — 지금은 표 「셀」 고르기 하나)은 보기 모드 특성 탭에서도 열고(도면을 고치는 칸은 그대로 막힘),
  보기 모드의 Enter·Space·Ctrl+J·Ctrl+M은 보기 모드가 여는 명령(전체 보기·거리·반지름·각도·면적·점 좌표)만 반복한다. 편집 화면은 그대로. 칸·명령 표는 CHANGELOG 248차 절
- [ ] 248차에 보고 두 것 — (1) 곁에 찾은 것: 「반지름」(MEASURERADIUS)은 안에서 MEASUREGEOM 반지름으로 돌아 직전 명령이 MEASUREGEOM이 되므로,
  반지름을 잰 뒤 Enter는 거리 재기(MEASUREGEOM 기본)로 돈다 — 편집 화면도 같고, 측정 띠 「다시 재기」는 반지름을 기억해 맞다.
  (2) 247차 보고 (1)·(3)·(4)·(5)·(7)은 그대로(249차 이후), (8) Ctrl+Shift+C·V는 249차가 본다
- [x] 키 바로 가기 Ctrl+Shift+C·Ctrl+Shift+V가 어느 화면에서도 닿지 않던 것(249차, 247차 보고 (8)): Ctrl+Shift+C는 기준점을 사용하여 복사(COPYBASE —
  Ctrl+C처럼 고른 객체가 있을 때, 보기 모드도), Ctrl+Shift+V는 블록으로 붙여넣기(PASTEBLOCK — Ctrl+V처럼, 보기 모드는 아무것도). 글 칸은 그 칸의 키.
  F1 도움말 조작 표에 두 줄. Ctrl+C·X·V와 다른 Shift 조합은 그대로. 키 표는 CHANGELOG 249차 절
- [ ] 249차에 보고 두 것 — (1) 브라우저·운영체제가 먼저 쓰는 조합(일부 브라우저가 개발자 도구에 쓰는 Ctrl+Shift+C 등)은 페이지에 오지 않아 앱이 막을 수 없다 —
  README 키보드 절에 적음(브라우저마다 실제로 누른 확인은 없음). (2) Ctrl+C·Ctrl+Shift+C는 고른 객체가 없으면 앱이 아무것도 하지 않고 브라우저 기본 동작으로 넘긴다
  (명령 이름 COPYCLIP·COPYBASE는 객체를 묻는다) — 오른쪽 클릭 메뉴도 고른 객체가 없으면 두 항목을 막아 같은 규칙이라 그대로 둠.
  (3) 247차 보고 (1)·(3)·(4)·(5)·(7)과 248차 보고 (1)은 그대로(250차 이후)
- [x] 휴대폰 보기 모드에서 키보드·스크립트 파일·도면 특성·플롯 대화 상자로 도면을 고칠 수 있던 것(250차, 247차 보고 (3)·(4)·(5)):
  Ctrl+Shift+L(도면층 상태)·Ctrl+2(디자인센터)·Ctrl+K(하이퍼링크 넣기)는 보기 모드에서 아무것도 하지 않고, .scr·.lsp·.mnl은 돌리지 않고 알리며(도면 파일은 그대로 엶),
  도면 특성은 읽기 전용(닫기만), 플롯 대화 상자는 「배치에 적용(U)」을 두지 않는다(플롯은 그대로). 편집 화면은 그대로. 길마다의 표는 CHANGELOG 250차 절
- [ ] 250차에 보고 두 것 — (1) 곁에 찾은 것: F5·Ctrl+E(등각평면 돌리기)는 보기 모드에서도 지금 VPORT의 등각평면 짝(SNAPISOPAIR — 파일에 저장되는 제도 설정)을
  바꾸고 도면을 고친 것으로 표시한다(명령 취소 단계 없음) — 화면 보기에 가까운 제도 설정이라 막을지 판단이 든다. **251차가 고침**(보기 모드는 바꾸지 않음 — 아래 251차 항목).
  (2) 플롯·게시 전의 필드 다시 계산(FIELDEVAL 플롯 비트 — 기본 켜짐)은 보기 모드에서도 필드 값을 바꾼다 — 열기·저장·재생성과 같은 자동 계산이라 그대로 둠.
  (3) 247차 보고 (1)(Ctrl+Z·Y — 보기 모드의 도면층 켜고 끄기 되돌리기와 엮임)·(7)(숨은 명령행 글)과 248차 보고 (1)은 그대로(251차 이후). **251차가 247차 보고 (1)·(7)을 고침**
- [x] 휴대폰 보기 모드의 F5·Ctrl+E 등각평면·숨은 명령행 글·Ctrl+Z·Y가 도면을 고치던 것(251차, 250차 보고 (1)·247차 보고 (7)·(1)):
  F5·Ctrl+E는 보기 모드에서 등각평면(SNAPISOPAIR — 파일에 저장되는 제도 설정)을 바꾸지 않고(F5는 연 도면이 있으면 새로 고침만 막음), 다른 제도 보조 키
  (앱 메모리·이 브라우저 값 — 객체 스냅·직교·스냅은 재기에 쓰임)는 그대로. 보기 모드에서 친 글자는 숨은 명령행으로 보내지 않는다.
  Ctrl+Z·Ctrl+Y·Ctrl+Shift+Z는 보기 모드로 들어갈 때의 명령 취소·다시 실행 맨 위 위에 쌓인 단계(도면층 시트의 켜고 끄기 등)만 되돌리고 다시 한다. 편집 화면은 그대로. 키 표는 CHANGELOG 251차 절
- [ ] 251차에 보고 두 것 — (1) 보기 모드로 바꾸기 전에 편집 화면에서 친 명령행 글은 보기 모드 동안 숨은 채 남는다(보기 모드에서 쓰이지 않고 편집 화면으로 돌아오면 그 글 그대로 —
  사용자가 친 글이라 지우지 않음. 남아 있는 동안 보기 모드 재기의 스냅 표식 위 Tab 순환이 막히고, 커서가 있으면 동적 입력 글로 보인다).
  (2) 보기 모드의 F5는 도면이 열려 있으면 브라우저 새로 고침을 막는다(편집 화면과 같음 — 연 도면을 잃지 않게). 250차 Ctrl+K 꼴(기본 동작도 막지 않음)과 다른 까닭은 새로 고침이 연 도면을 버리기 때문.
  (3) 248차 보고 (1)·250차 보고 (2)는 그대로
- [x] 휴대폰 보기 모드에서 도면을 고치는 길 줄기 닫음(246~251차): 도면층 시트 메뉴·이름 고치기(246), 특성 시트·문자 찾기 대치·배치 탭 메뉴·Delete·Ctrl+X·V(247),
  Enter 반복(248), Ctrl+Shift+V(249), Ctrl+Shift+L·Ctrl+2·Ctrl+K·스크립트 파일·도면 특성·플롯 「배치에 적용」(250), F5·Ctrl+E·숨은 명령행 글·Ctrl+Z·Y(251)를 막았다.
  남은 것은 위 246~251차 「보고 두 것」 항목 그대로 두고 다시 보지 않는다
- [x] 휴대폰 보기 단추의 보이는 이름이 번역된 화면에서 접근 이름에 없던 것(252차, WCAG 2.2 2.5.3 — 음성 조작은 보이는 이름을 말해 누른다):
  보기 단추 줄의 aria-label이 제목 풍선 글이라 영어·중국어 「전체 보기」, 독일어 「전체 보기」·「치수」의 보이는 이름이 접근 이름에 없었다.
  데스크톱 리본 단추처럼 보이는 이름이 접근 이름이고 제목 풍선은 설명으로 둔다(aria-label은 이름 없는 더 보기만). 접근성 표는 CHANGELOG 252차 절
- [ ] 252차에 보고 두 것 — (1) 더 보기(⋯)에 aria-haspopup="menu"가 없다(데스크톱 상태 막대 「⋯」에는 있음 — 이름·역할은 있음). **253차가 고침**(열림 상태 aria-expanded도 — 아래 253차 항목).
  (2) 시트(팔레트) 탭은 role=tab뿐 aria-selected가 없다(리본 탭·치수 스타일 탭에는 있음 — 데스크톱 팔레트도 같은 코드). **253차가 고침**(데스크톱 팔레트 탭도 함께).
  (3) 시트는 열 때 초점을 옮기지 않고(찾기 탭만) 닫을 때 돌려주지 않으며 Esc로 닫히지 않는다 — 데스크톱 팔레트(Ctrl+1)와 같은 코드라 키 흐름이 바뀌어 작지 않음.
  **255차가 고침**(휴대폰 시트로 보이는 갈래 — 폭 760px 미만 — 만, 데스크톱 팔레트는 그대로 — 아래 255차 항목).
  (4) 측정 띠·정보 카드는 통째로 알림 영역(role=status)이고 비면 숨긴다 — 숨김에서 보일 때 읽는지·단추까지 읽는 차례는 실제 화면 읽기 프로그램 확인 필요.
  (5) 재기 단추의 「재는 중」 표시는 모양뿐이다(aria-pressed 없음 — 데스크톱 상태 막대 켜고 끄기도 같고, 재기 단추는 켜고 끄기가 아님). **254차가 고침**(스냅 칩 꼴 aria-pressed — 아래 254차 항목).
  (6) 정밀 조준(길게 누르기)·두 손가락 확대에 키보드·화면 읽기 대안이 없다(보기 모드는 좌표를 칠 곳이 없고 확대·축소 단추가 없음 — 새 기능, 2.1.1·2.5.1).
  (7) 손가락으로 연 더 보기 메뉴는 초점을 첫 항목으로 옮기지 않는다(키보드로 연 메뉴만) — 화면 읽기 프로그램이 메뉴로 가는지는 실제 기기 필요.
  **262차가 고침**(손가락·마우스로 연 메뉴도 첫 항목, 닫으면 연 단추 — 아래 262차 항목. 실제 기기 확인은 없음)
- [x] 휴대폰 보기의 더 보기가 메뉴·열림 상태를, 시트 탭이 고른 탭을 알리지 않던 것(253차, 252차 보고 (1)·(2), WCAG 2.2 4.1.2):
  더 보기는 데스크톱 상태 막대 「⋯」처럼 aria-haspopup="menu"를 두고 열림 상태(aria-expanded — 처음 false, 열면 true, 메뉴가 어떻게 닫히든 false)를 알린다.
  시트 탭은 리본 탭 꼴로 aria-selected·aria-controls를 두고 몸은 tabpanel(이름은 고른 탭) — 데스크톱 오른쪽 팔레트와 같은 코드라 데스크톱 팔레트 탭도 함께.
  보이는 화면·Tab 차례 그대로. 표는 CHANGELOG 253차 절
- [ ] 253차에 보고 두 것 — (1) 시트·데스크톱 팔레트 탭은 리본 탭과 달리 로빙 tabindex·왼쪽·오른쪽 화살표 옮기기가 없다(탭마다 Tab으로 지나감 — 넣으면 Tab 차례·키 동작이 바뀌는 새 동작).
  **258차가 고침**(리본 탭 꼴 — 아래 258차 항목).
  (2) 데스크톱 상태 막대 「⋯」은 aria-haspopup만 있고 열림 상태(aria-expanded)가 없다(다른 코드 — 이번 차수 밖). **254차가 고침**.
  (3) 252차 보고 (3)~(7)은 그대로
- [x] 휴대폰 보기 재기 단추가 재는 중을, 데스크톱 상태 막대 「⋯」이 열림 상태를 알리지 않던 것(254차, 252차 보고 (5)·253차 보고 (2), WCAG 2.2 4.1.2):
  재기 단추(거리·반지름·각도·면적)는 스냅 칩 꼴 aria-pressed(재는 동안 true, 결과·Esc·다른 재기로 끝나면 false — 보이는 눌림 표시와 같은 자리에서 맞춤),
  다른 보기 단추에는 두지 않는다. 데스크톱 「⋯」은 253차 휴대폰 더 보기 꼴 aria-expanded(처음 false, 열면 true, 메뉴가 어떻게 닫히든 false).
  보이는 화면·접근 이름·역할 그대로. 표는 CHANGELOG 254차 절
- [ ] 254차에 보고 두 것 — (1) 휴대폰 보기는 재는 중에 마지막 도면을 닫으면(도면을 닫으면 명령이 취소됨) 보기 단추 줄을 다시 그릴 때 도면이 없어 눌림 표시를 맞추기 전에 돌아간다 —
  꺼진(누를 수 없는) 재기 단추에 눌림 표시와 aria-pressed true가 함께 남을 수 있다(코드로 읽음, 실행 확인 없음 — 고치면 보이는 표시도 바뀜).
  (2) 재기 단추는 다시 누르면 끄지 않고 새로 잰다 — aria-pressed(켜고 끄기 단추)로 읽히는 뜻과 조금 다르다(실제 화면 읽기 프로그램으로 들어 봐야 정함).
  (3) 252차 보고 (3)·(4)·(6)·(7), 253차 보고 (1)은 그대로
- [x] 휴대폰 시트가 열고 닫을 때 초점을 옮기지 않고 Esc로 닫히지 않던 것(255차, 252차 보고 (3), WCAG 2.2 2.4.3·2.1.2, W3C APG 「Dialog (Modal)」 여닫기 초점):
  폭 760px 미만에서 아래쪽 시트로 보이는 팔레트(도면층·특성·치수·찾기 — 보기 모드·편집 화면의 좁은 화면 시트)만. 열면 초점을 고른 탭으로(찾기 탭은 찾을 글 칸),
  닫으면(닫기 단추·Esc·재기 단추) 초점이 시트 안이었으면 연 단추로 — 사라졌으면 도면(본문). Esc는 시트 안 글 칸 밖에서 시트를 닫고 진행 중인 재기는 그대로(한 번 더 누르면 취소).
  도면을 덮지 않는 비모달이라 role=dialog·aria-modal은 두지 않음. 데스크톱 오른쪽 팔레트(가로로 눕힌 휴대폰 포함)는 그대로. 표는 CHANGELOG 255차 절
- [ ] 255차에 보고 두 것 — (1) 시트를 다시 그리면(도면층 켜고 끄기·고른 것이 바뀜 등 — 탭·몸 단추를 새로 만듦) 그 단추의 초점이 본문으로 빠진다(특성 칸만 되돌림 — 데스크톱 팔레트도 같은 코드).
  빠진 뒤의 Esc는 시트 밖 Esc(앱 취소)라 시트를 닫지 않는다 — 단추마다 다시 찾을 표지가 없어 작지 않음. **256차가 고침**(데스크톱 팔레트도 — 아래 256차 항목).
  (2) 시트 안 글 칸의 Esc는 시트를 닫지 않는다(칸의 Esc가 먼저) — 보기 모드 특성 시트의 읽기 전용 칸은 칸의 Esc가 칸을 떠나 초점이 본문으로 빠지고, 도면층 찾기 칸은 Esc가 아무것도 하지 않는다.
  (3) 데스크톱 오른쪽 팔레트는 탭을 키보드로 누르면 탭을 다시 그려 초점이 본문으로 빠진다(이번 차수 밖 — 데스크톱 그대로). **256차가 고침**.
  (4) 바깥(도면) 누르기로 시트를 닫지 않는다 — 비모달 시트라 그대로(시트를 연 채 도면을 옮기고 누름).
  (5) 실제 휴대폰·화면 읽기 프로그램 확인 없음(프로그램으로 옮긴 초점을 VoiceOver·TalkBack이 따라가는지).
  (6) 252차 보고 (4)·(6)·(7), 253차 보고 (1), 254차 보고 (1)·(2)는 그대로
- [x] 팔레트·휴대폰 시트를 다시 그리면 초점이 본문으로 빠지던 것(256차, 255차 보고 (1)·(3), WCAG 2.2 2.4.3):
  다시 그리기 전에 초점이 탭 줄·몸 안이었으면 다시 그린 뒤 같은 열쇠의 요소로 돌려준다 — 특성 칸 data-field(지금처럼), 탭 id(253차), 도면층 행 data-layer + 켜기·동결·잠금 단추 data-act(새 표지),
  그 밖은 접근 이름(없으면 글). 없거나 받지 못하면 그 도면층 행의 첫 단추, 그다음 고른 탭. 도면층 찾기 칸은 커서 자리도 지킨다.
  데스크톱 팔레트·휴대폰 시트 모두(시트는 켜고 끈 뒤에도 Esc로 닫힘). 보이는 화면·이름·역할 그대로. 표는 CHANGELOG 256차 절
- [ ] 256차에 보고 두 것 — (1) 특성 칸에서 친 글은 Enter·칸 떠남(change)에 확정된다 — 확정 전에 다른 까닭(고른 것이 바뀜 등)으로 다시 그리면 칸이 도면 값으로 돌아가고 전체가 골라진다
  (지금 그대로 — 친 글을 옮겨 주거나 다시 그리기를 미루면 동작이 바뀜). **257차가 고침**(같은 대상이면 친 글·커서를 되돌림 — 아래 257차 항목).
  (2) 찾을 글 칸·표 셀 칸 등 특성 칸 꼴(data-field) 글 칸은 다시 그리면 커서 대신 전체를 고른다(Tab으로 옮긴 칸 꼴 그대로 — 글은 칠 때마다 남음). **257차가 고침**(같은 대상이면 커서를 지킴).
  (3) 도면층 이름을 바꾸면(Enter) 행 열쇠가 바뀌어 초점이 새 이름의 행이 아니라 고른 탭으로 간다. 지운 도면층·꺼진 단추도 고른 탭.
  (4) 열쇠가 접근 이름·글인 요소는 같은 이름이 둘 이상이면 첫 요소로 간다(지금 팔레트에서 겹치는 이름은 찾지 못함 — 코드로 읽음).
  (5) 실제 휴대폰·화면 읽기 프로그램 확인 없음(다시 그린 뒤 프로그램으로 돌려준 초점을 VoiceOver·TalkBack이 다시 읽는지).
  (6) 255차 보고 (2)·(4)·(5)·(6)은 그대로
- [x] 특성 칸에 치던 글(확정 전)이 팔레트를 다시 그리면 도면 값으로 돌아가던 것(257차, 256차 보고 (1)·(2)):
  그릴 때마다 대상(문서·탭·보기 모드·공간·고른 객체 집합·고른 표 셀)과 특성 칸마다 그린 값을 두고, 다시 그린 뒤 같은 대상의 같은 칸이면 친 글·커서·고른 범위를 되돌린다
  (치지 않은 칸은 새 도면 값이 같으면 커서만). 고른 것이 바뀌면(다른 객체) 지금처럼 도면 값·전체 고르기. Enter·칸 떠남 확정·Esc 그대로
  (되돌린 글은 change 없이 떠나면 change를 대신 보냄). 이름·역할·data 속성 그대로. 표는 CHANGELOG 257차 절
- [ ] 257차에 보고 두 것 — (1) Tab·다른 칸 누르기로 칸을 떠나며 확정하면 그 확정이 팔레트를 다시 그려, 브라우저가 옮겨 가려던 다음 칸(옛 요소)이 떼어진다 —
  초점이 다음 칸으로 가지 않을 수 있다(256차 전부터. 시험 환경 jsdom은 칸 떠남에 change를 보내지 않아 재현되지 않음 — 실제 브라우저 확인 필요).
  (2) 되돌린 글의 확정(change를 대신 보냄)과 브라우저가 스크립트로 넣은 값에 change를 보내는지는 실제 브라우저(Chromium·Firefox·Safari)·휴대폰 확인 없음.
  (3) 같은 대상인데 그 칸의 도면 값이 다른 일(명령 취소 등)로 바뀌어도 치던 글이 남는다(Esc가 새 도면 값으로) — 친 글을 앞세움.
  (4) 다시 그린 칸은 새 요소라 브라우저의 칸 안 되돌리기(Ctrl+Z) 기록을 잃는다.
  (5) 256차 보고 (3)~(6)은 그대로
- [x] 팔레트·휴대폰 시트 탭이 Tab 차례에 모두 들어가고 화살표로 옮길 수 없던 것(258차, 253차 보고 (1), W3C APG 탭 꼴):
  리본 탭 꼴로 고른 탭만 tabindex 0·나머지 -1(탭 줄은 Tab 한 자리), 왼쪽·오른쪽 화살표(끝에서 돌아감)·Home·End는 초점만 옮기고 Enter·Space로 고른다(수동 고르기).
  그 키는 앱 키 처리에 넘기지 않고, 고르면 다시 그려 Tab 차례·초점이 새 고른 탭으로(256차), 시트를 열면 고른 탭(255차). 데스크톱 팔레트·휴대폰 시트 모두.
  보이는 화면·이름·역할 그대로. 표는 CHANGELOG 258차 절
- [ ] 258차에 보고 두 것 — (1) 화살표·Home·End는 수정 키(Ctrl·Alt·⌘)를 가리지 않는다 — 탭에 초점이 있을 때 Alt+←(브라우저 뒤로) 같은 조합도 탭 옮기기가 먹는다(리본·도면 탭과 같음).
  **259차가 고침**(수정 키면 넘김 — 아래 259차 항목).
  (2) 같은 화살표 셈이 리본 탭·도면 탭·팔레트 탭 세 곳에 따로 있다 — 하나로 모으려면 첫 화면 조각(dom.ts)에 함수를 두어야 해 이번 차수 밖.
  **259차가 고침**(dom.ts는 첫 화면 조각이 아니라 editor 조각 — 세 곳이 `tabKeyTarget` 하나를 씀).
  (3) 다른 탭 목록(치수 스타일 대화 상자·관리 대화 상자 탭 묶음(OPTIONS·PAGESETUP 등)·디자인 센터·블록 팔레트·참조 편집)은 아직 탭마다 Tab으로 지나가고 화살표 옮기기가 없다(코드로 읽음 — 대화 상자마다 다른 코드).
  **260차가 고침**(다섯 목록 — 아래 260차 항목. 관리 대화 상자 탭 묶음은 OPTIONS·DWGPROPS·EATTEDIT, PAGESETUP은 탭이 없음. 배치 탭은 260차에 보고 두 것).
  (4) 실제 화면 읽기 프로그램 확인 없음(VoiceOver·TalkBack이 「탭 1/4」처럼 읽는지, 손가락 화면 읽기는 화살표 대신 쓸어 넘김).
  (5) 257차 보고 (1)~(5)는 그대로
- [x] 탭 화살표가 Alt+← 같은 수정 키 조합까지 가로채던 것과 세 벌 셈(259차, 258차 보고 (1)·(2), W3C APG 탭 꼴):
  리본 탭·도면 탭·팔레트·휴대폰 시트 탭이 `dom.ts` `tabKeyTarget` 하나로 셈한다 — Alt·Ctrl·Meta·Shift와 함께 누른 화살표·Home·End는 탭이 손대지 않고
  기본 동작도 막지 않아 브라우저·앱 단축키(Alt+← 뒤로 등)로 간다. 수정 키 없는 ←·→(끝에서 돌아감)·Home·End와 고르기 방식(리본·팔레트 수동, 도면 탭 지금 꼴)·도면 탭 Delete는 그대로.
  첫 화면 조각 그대로(dom.ts는 editor 조각). 표는 CHANGELOG 259차 절
- [ ] 259차에 보고 두 것 — (1) 도면 탭의 Delete(닫기)는 수정 키를 가리지 않는다(Shift+Delete·Ctrl+Delete도 탭을 닫음 — 화살표가 아니라 이번 차수 밖).
  **260차가 고침**(수정 키와 함께면 넘김 — 아래 260차 항목).
  (2) 표 셀을 하위 선택한 동안 탭에서 Shift+←·→를 누르면 이제 표 셀 키 처리가 받아 고른 셀을 옮긴다(다른 단추에 초점이 있을 때와 같은 앱 동작 — 실행 확인 없음, 코드로 읽음).
  (3) 258차 보고 (3)~(5)는 그대로
- [x] 대화 상자·패널 탭 목록이 탭마다 Tab 차례에 들고 화살표로 옮길 수 없던 것(260차, 258차 보고 (3)·259차 보고 (1), W3C APG 탭 꼴):
  관리 대화 상자 탭 묶음(OPTIONS·DWGPROPS·EATTEDIT)·치수 스타일 대화 상자·디자인센터·블록 팔레트·참조 편집 대화 상자가 리본 꼴로 고른 탭만 tabindex 0,
  ←·→(끝에서 돌아감)·Home·End는 `tabKeyTarget`으로 초점만 옮기고 Enter·Space로 고른다(수정 키 조합은 넘김). 치수 스타일은 고르면 다시 그린 줄의 새 고른 탭에 초점,
  디자인센터는 aria-selected를 새로, 참조 편집은 탭 역할(tab·aria-controls, 쪽 tabpanel — 253차 꼴)을 새로 달고, 두 곳의 탭 위 Enter는 탭 고르기만(패널 넣기·대화 상자 확인으로 안 감).
  도면 탭 Delete는 수정 키와 함께면 닫지 않고 넘긴다. 보이는 화면 그대로. 표는 CHANGELOG 260차 절
- [ ] 260차에 보고 두 것 — (1) 배치 탭(모형·배치)은 역할 없는 단추 줄이라 탭마다 Tab 차례에 들고 화살표가 없다 — 블록 편집기 중에는 같은 줄이 이름 글·동작 단추(블록 저장·닫기)라
  tablist가 아니고, 누르면 공간을 비동기로 바꾼 뒤 줄을 다시 그려 초점 돌려주기가 들며, 몸(도면 영역) 잇기도 함께라 작지 않다(도면 탭처럼 aria-current 꼴로 둘지도 정해야 함).
  **261차가 고침**(보통 상태의 줄만 탭 꼴 — 아래 261차 항목. 블록 편집기 중의 줄·몸 잇기는 261차에 보고 두 것).
  (2) 관리 대화 상자 탭 묶음·치수 스타일·디자인센터·블록 팔레트는 탭 ↔ 몸 잇기(aria-controls·tabpanel·aria-labelledby)가 없다(관리 묶음은 쪽 tabpanel만 있음 — 역할은 이미 있어 이번 차수는 키보드만).
  (3) 도면 탭은 탭 꼴이 아니다(여는 단추 aria-current + 닫기 단추 — 둘 다 Tab 차례, 화살표는 여는 단추 사이만).
  (4) 도면 탭에서 수정 키+Delete를 넘기면 앱의 Delete(고른 객체 지우기)가 받는다 — 다른 단추에 초점이 있을 때와 같은 앱 동작(앱 Delete는 수정 키를 가리지 않음).
  (5) 디자인센터·참조 편집에서 탭이 아닌 다른 단추(로드·닫기·설정 칸 등) 위 Enter는 지금처럼 패널 넣기·대화 상자 확인으로도 간다(이번 차수 밖).
  (6) 실제 화면 읽기 프로그램 확인 없음, 259차 보고 (2)·258차 보고 (4)·(5)는 그대로
- [x] 배치 탭(모형·배치)이 탭마다 Tab 차례에 들고 화살표로 옮길 수 없으며 누르면 초점이 빠지던 것(261차, 260차 보고 (1), W3C APG 탭 꼴):
  보통 상태(블록 편집기 밖)의 줄은 tablist·tab·aria-selected, 고른 탭만 tabindex 0, ←·→(끝에서 돌아감)·Home·End는 `tabKeyTarget`으로 초점만 옮기고
  Enter·Space로 고른다(누르기 = 지금처럼 공간 바꾸기 — 수동). 줄을 다시 그리면 초점이 배치 탭이었을 때 같은 배치의 탭(없으면 고른 탭)에 돌려준다(256차 꼴 열쇠 —
  비동기 공간 바꾸기가 끝나면 새 고른 탭). 길게 누르기·오른쪽 클릭 메뉴 그대로. 보이는 화면 그대로. 표는 CHANGELOG 261차 절
- [ ] 261차에 보고 두 것 — (1) 블록 편집기 중의 줄(이름 글·블록 저장·닫기 단추)은 그대로다 — 그 단추를 키보드로 눌러 블록 편집기를 끝내면 줄을 다시 그려 초점이 본문으로 빠지고,
  배치 탭에 초점이 있을 때 블록 편집기로 들어가도 마찬가지다(그 줄은 탭 목록이 아니라 열쇠가 없음).
  (2) 배치 탭 ↔ 몸 잇기(aria-controls·tabpanel)가 없다 — 도면 영역은 main 랜드마크이고(휴대폰 검사가 main 하나를 확인) 블록 편집기·뷰포트 갈래와 엮인다.
  (3) 배치 탭 줄 이름(aria-label)이 없다 — 리본·팔레트 탭 줄과 같음(달면 새 글이라 네 언어 사전).
  (4) 배치 탭 위에서 Ctrl+PageUp·PageDown(배치 돌리기 — 브라우저가 페이지에 넘겨 줄 때)은 탭이 넘겨 앱이 받는다 — 고른 탭은 바뀌고 초점은 누르던 탭에 남는다(같은 열쇠 돌려주기, 실행 확인 없음 — 코드로 읽음).
  (5) 실제 화면 읽기 프로그램 확인 없음, 260차 보고 (2)~(5)는 그대로
- [x] 탭 목록 키보드 줄기 닫음(258~261차): 팔레트·시트 탭(258), 리본·도면·팔레트 탭의 수정 키 넘기기와 `tabKeyTarget` 하나로 묶기(259), 대화 상자·패널 탭 목록(260),
  배치 탭(261)을 W3C APG 탭 꼴(고른 탭만 Tab 차례, 수정 키 없는 ←·→·Home·End)로 맞췄다. 남은 것은 위 258~261차 「보고 두 것」 항목 그대로 두고 다시 보지 않는다
- [x] 손가락·마우스로 연 메뉴가 초점을 메뉴 안으로 옮기지 않던 것(262차, 252차 보고 (7), W3C APG 메뉴 단추 꼴·WCAG 2.2 2.4.3):
  바로가기 메뉴(`ui/dom.ts` showMenu)는 키보드로 연 메뉴만 첫 항목에 초점을 두었다. 이제 누르기·오른쪽 클릭으로 연 메뉴도 첫 켜진 항목에 초점을 두고
  (보이는 표시는 :focus-visible 규칙대로 — 손가락·마우스로 열면 그려지지 않음), 메뉴 단추 여섯(휴대폰 더 보기·응용프로그램 메뉴 A·리본 펼침 단추·상태 막대 「⋯」·
  객체 스냅 「▾」·주석 축척)은 연 단추를 넘겨 Esc·Tab·항목 고르기로 닫으면 그 단추로 돌려준다(누른 단추가 초점을 받지 않는 Safari·iOS에서도). 커서를 올리면 뜨는
  다기능 그립 메뉴는 그대로(치던 자리의 초점을 빼앗지 않음). 메뉴가 열린 동안의 키는 메뉴가 받는다(키보드로 연 메뉴와 같음). 표는 CHANGELOG 262차 절
- [ ] 262차에 보고 두 것 — (1) 꺼진 항목뿐인 메뉴는 초점을 옮기지 않는다(메뉴 자체에 초점을 두려면 tabindex·초점 표시 CSS가 든다 — 상태 막대 「⋯」에 숨긴 단추가 모두 꺼졌을 때 정도).
  **263차가 고침**(메뉴 자체에 초점 — 초점 표시는 대화 상자처럼 브라우저 기본이라 CSS는 더하지 않음, 아래 263차 항목).
  (2) 메뉴 단추 여섯 가운데 휴대폰 더 보기·상태 막대 「⋯」만 aria-haspopup·aria-expanded가 있다 — 응용프로그램 메뉴 A·리본 펼침 단추·객체 스냅 「▾」·주석 축척 단추는
  메뉴를 연다고 알리지 않는다(253·254차 꼴로 달 수 있음). **263차가 고침**(아래 263차 항목).
  (3) 오른쪽 클릭으로 연 메뉴(단추·목록 행)는 연 곳을 넘기지 않아, 닫으면 열 때의 초점으로 돌아간다 — 누른 곳이 초점을 받지 않는 Safari·iOS에서는 그 앞 초점이나 본문.
  (4) 메뉴가 열린 동안 친 글자는 아무것도 하지 않는다 — APG 메뉴 꼴의 첫 글자로 항목 찾기가 없고, 명령행으로 보내지도 않는다(전에는 마우스로 연 메뉴의 글자가 명령행으로 감).
  **265차가 고침**(첫 글자로 다음 켜진 항목 — 명령행으로는 그대로 보내지 않음, 아래 265차 항목).
  (5) 하위 메뉴(「… ▸」 항목)는 같은 자리에 새 메뉴를 펼친다 — APG 하위 메뉴 꼴(→로 열고 ←로 닫음·aria-haspopup)이 아니다.
  (6) 실제 휴대폰·화면 읽기 프로그램 확인 없음, 252차 보고 (4)·(6)은 그대로
- [x] 메뉴 단추 넷이 메뉴를 연다고·열림 상태를 알리지 않고, 꺼진 항목뿐인 메뉴가 Esc로 닫히지 않던 것(263차, 262차 보고 (1)·(2), W3C APG 메뉴 단추 꼴·WCAG 2.2 4.1.2·2.1.1):
  응용프로그램 메뉴 A·리본 펼침 단추(펼침 메뉴가 있는 리본 단추만)·객체 스냅 「▾」·주석 축척 단추에 253·254차 꼴로 aria-haspopup="menu"·aria-expanded
  (처음 false, 열면 true, 어떻게 닫히든 onClose로 false — 객체 스냅 단추 오른쪽 클릭으로 연 같은 메뉴는 「▾」를 바꾸지 않음). 켜진 항목이 없는 메뉴는 메뉴 자체(tabindex -1)에
  초점을 두어 Esc·Tab으로 닫고 연 곳으로 돌아간다(전에는 초점이 밖에 남아 Esc가 메뉴에 닿지 않았다 — 외부 참조 창의 찾지 못한 참조 행 메뉴는 Esc가 대화 상자만 닫음).
  보이는 화면 그대로. 표는 CHANGELOG 263차 절
- [ ] 263차에 보고 두 것 — (1) 접힌 리본 패널 단추는 aria-haspopup="true"(메뉴 뜻)인데 여는 팝업은 대화 상자 역할이고 aria-expanded가 없다 — 메뉴가 아니라 showMenu를 쓰지 않고,
  닫는 길(바깥 누르기·다른 접힌 패널이 앞 팝업을 지움·리본 다시 그리기)이 한곳으로 모이지 않아 작지 않다(haspopup 값을 dialog로 둘지도 함께). — **282차가 고침**
  (2) 「⋯」 메뉴로 옮긴 「▾」·주석 축척 단추를 「⋯」에서 고르면 숨은 단추가 연 단추가 되어, 그 메뉴를 닫을 때 숨은(보이지 않는) 단추로 초점을 돌려주지 못하고 본문으로 빠진다
  (코드로 읽음 — 실행 확인 없음. 「⋯」으로 돌려줄지 정해야 함). **264차가 고침**(연 단추가 보이지 않으면 열기 전 초점 — 그 「⋯」으로, 아래 264차 항목).
  (3) 메뉴(role=menu)에 이름이 없다 — APG 메뉴 단추 꼴은 메뉴에 연 단추를 이름으로 잇는다(aria-labelledby). 오른쪽 클릭 메뉴는 이을 단추가 없어 새 글이 들 수 있다.
  **264차가 고침**(연 단추로 잇고, 연 단추가 없으면 하나뿐인 맨 앞 머리글 — 아래 264차 항목).
  (4) 메뉴 자체에 초점을 둘 때의 초점 표시는 브라우저 기본 테두리다(앱 색이 아님 — 대화 상자와 같음).
  (5) 실제 화면 읽기 프로그램 확인 없음, 262차 보고 (3)~(5)는 그대로
- [x] 메뉴에 이름이 없고, 「⋯」에서 연 숨은 단추의 메뉴를 닫으면 초점이 본문으로 빠지던 것(264차, 263차 보고 (3)·(2), W3C APG 메뉴 단추 꼴·WCAG 2.2 4.1.2·2.4.3):
  바로가기 메뉴(`ui/dom.ts` showMenu)는 연 단추가 있으면 그 단추로 aria-labelledby를 잇고(id가 없으면 새로), 연 단추가 없는 메뉴는 하나뿐인 맨 앞 머리글로 잇는다
  (객체 스냅·극좌표·등각투영 오른쪽 클릭·선택 순환 등 — 머리글이 없거나 여럿이면 이름 없음 그대로). 좁은 화면에서 상태 막대 「⋯」 메뉴로 옮긴 「▾」·주석 축척을
  「⋯」에서 열면 그 메뉴를 닫을 때(Esc·항목 고르기) 연 단추가 보이지 않으므로 열기 전 초점(「⋯」)으로 돌려준다. 보이는 화면 그대로. 표는 CHANGELOG 264차 절
- [ ] 264차에 보고 두 것 — (1) 연 단추가 없고 머리글도 없는(또는 여럿인) 메뉴(도면 영역·배치 탭·목록 행 오른쪽 클릭, 끌어 놓기, 다기능 그립 커서 메뉴, 도면층 필터 트리)는
  이름이 없다 — 이을 글이 없어 새 글(네 언어 사전)이 든다. 도면층 필터 메뉴의 여러 머리글은 APG 꼴이면 role=group·이름으로 묶을 자리다.
  (2) 「⋯」에서 연 하위 메뉴가 열린 동안 「⋯」의 aria-expanded는 false다(「⋯」 메뉴는 닫혔고 숨은 「▾」·주석 축척이 열림 상태를 가짐 — 화면 읽기 프로그램은 숨은 단추의 상태를 알 길이 없다).
  (3) 연 단추가 문서에서 빠지는 경우(접힌 리본 패널 팝업이 지워짐)는 돌려주지 않는다 — 263차 보고 (1)과 함께. — 282차가 봄: 그대로(282차 보고 (1)) — **283차가 고침**
  (4) 실제 화면 읽기 프로그램 확인 없음, 263차 보고 (1)·(4), 262차 보고 (3)~(5)는 그대로
- [x] 메뉴가 열린 동안 친 글자가 아무것도 하지 않던 것(265차, 262차 보고 (4), W3C APG 메뉴·메뉴 단추 꼴 키보드 표):
  바로가기 메뉴(`ui/dom.ts` showMenu)에서 글자 한 자를 치면 그 글자로 이름이 시작하는 다음 켜진 항목으로 초점을 옮긴다(같은 글자를 다시 치면 그다음, 끝에서 처음으로,
  없으면 그대로 — 고르지는 않음). 이름은 항목의 화면 글(번역된 글 — 아이콘·단축키 표시·맨 앞 켜짐 표시 「✓」는 뺌), 대소문자는 가리지 않고 한글은 음절 그대로.
  Ctrl·Alt·⌘와 함께 친 글자·입력기 조합 키·빈칸은 넘긴다. 보이는 화면 그대로. 표는 CHANGELOG 265차 절
- [ ] 265차에 보고 두 것 — (1) 한국어 화면에서 한글 항목은 음절 한 자로만 찾는다 — 입력기가 켜진 채 메뉴(편집 칸 아님)에서 키를 누르면 조합 키(`Process`)나
  자모·로마자가 오기 쉬워(운영체제·브라우저마다 다름 — 실제 기기 확인 없음) 한글 항목을 글자로 찾는 일은 드물다. 초성 찾기(「ㄷ」 → 「도면 …」)는 APG에 없는
  덧붙인 규칙이라 넣지 않았다. (2) 여러 글자를 빠르게 치는 문자열 찾기(500ms 안에 쌓기)는 하지 않는다 — 시간 상태와 같은 글자 거듭 규칙(APG 목록 상자 꼴)이 함께 든다.
  (3) 켜짐 표시를 글(「✓ 」)로 둔 항목은 menuitemcheckbox·aria-checked가 아니다 — 화면 읽기 프로그램은 「✓」를 글로 읽는다.
  (4) 실제 화면 읽기 프로그램 확인 없음, 264차 보고 (1)~(3), 263차 보고 (1)·(4), 262차 보고 (3)·(5)는 그대로
- [x] 휴대폰 보기 거리 카드가 높이가 다른 두 점에서 XY 평면으로부터의 각도를 보이지 않던 것(266차, 239차 보고 (1), 239차 원칙 — 카드는 데스크톱 명령행과 같은 값):
  DIST·MEASUREGEOM 거리 명령행 첫 줄은 늘 이 각도를 적는데 카드 보조 줄은 각도·ΔX·ΔY·ΔZ뿐이었다(보기 모드는 명령행을 숨김). 이제 ΔZ가 0이 아니면 「각도」 바로 뒤에
  명령행과 같은 글(같은 riseAngle — 측량 단위는 방위가 아니라 도/분/초)로 보인다. 같은 높이(2D 도면)의 카드·명령행 글·다중 점·배치는 그대로. 표는 CHANGELOG 266차 절
- [ ] 266차에 보고 두 것 — (1) 3D 카드에서 XY 평면 각도의 이름은 「각도」 그대로다(명령행은 「XY 평면에서의 각도」) — 바꾸면 2D 카드 글이 바뀌어 그대로 두었다.
  (2) 명령행은 같은 높이에서도 기운 각도·Z 증분을 0으로 적지만 카드는 0인 줄을 뺀다(18차 ΔZ 규칙을 따름 — ID 카드의 Z도 같은 꼴).
  (3) 독일어 등 이름이 긴 언어에서 보조 줄이 길어진다(「Winkel von XY-Ebene」 — 줄은 글처럼 넘어감). 좁은 화면에서 몇 줄이 되는지는 재지 않았다(실제 휴대폰 기기·헤드리스 확인 없음).
  (4) 239차 보고 (3)·(4)·240차 보고는 그대로
- [x] 휴대폰에서 셀을 두 번 톡 하면 두 번째 톡이 그립을 잡아 셀 편집기가 열리지 않던 것(267차 — README 휴대폰·태블릿 편집 화면 약속 대조, 245차 꼴):
  첫 톡이 셀을 고르면 손가락 위·아래 그립 띠(30차)가 셀 안을 덮는데, 두 번 누르기 판정이 마우스 값 4px라 4px 넘게 떨어진 두 번째 톡이 그립 편집을 시작했다.
  이제 손가락 톡은 손가락 톡 고르기 거리(PICKBOX × 3)를 쓰고, 그립을 누른 누르기는 앞 고르기 누르기와의 짝을 지운다. 마우스·펜·0.5초 규칙 그대로. 표는 CHANGELOG 267차 절
- [ ] 267차에 보고 두 것 — (1) 「길게 누르기가 정밀 조준」(README 오른쪽 끌기 줄·F1 「터치」 줄)은 명령 중·보기 모드만 맞다 — 편집 화면 명령 밖은 안드로이드 바로 가기 메뉴
  (29차 설계, README 보기 모드·셀 메뉴 줄과 같음)이고 iOS는 톡이다. 코드가 맞고 말이 넓다(F1 글을 고치면 사전 네 언어 새 글). — **276차가 고침**
  (2) 손가락 두 번 톡의 dblclick 객체 고르기는 PICKBOX × 1이다 — 톡(× 3)으로 고른 자리에서 조금 떨어진 두 번 톡은 문자 편집기·빠른 특성 등을 열지 않는다
  (dblclick 사건은 pointerType이 없어 앞 톡의 종류를 기억해야 한다 — README 「두 번 눌러 고치기」 줄, 휴대폰 약속 줄 밖). 표 셀은 셀 자리로 찾아 열린다. — **268차가 고침**
  (3) 편집 화면 겹침 리본(760px 미만) 단추로 연 시트를 닫으면 리본이 접혀 연 단추가 숨어 본문으로 간다(264차 「⋯」 꼴로 리본 탭에 돌려줄 수 있음 — 가짜 DOM은 CSS 숨김을 몰라 재현 안 됨).
  (4) 두 번째 톡이 15px와 브라우저가 dblclick으로 묶는 거리(운영체제가 정함) 사이면 여전히 그립 편집이다 — 실제 휴대폰 기기 확인 없음
- [x] 손가락으로 두 번 톡 하면 톡으로 고른 객체를 dblclick이 다시 잡지 못해 편집이 열리지 않던 것(268차, 267차 보고 (2)): 톡은 PICKBOX × 3, dblclick의 객체 고르기는
  손가락도 × 1이었다. 이제 누르기가 마지막 누르기의 종류(손가락인지)를 적고 두 번 누르기가 같은 거리로 고른다(같은 식을 한 함수로 — 누르기·표 셀 그립·두 번 누르기).
  편집 화면 배치 뷰포트 갈래(그 자리 배치 객체가 있으면 그 객체 편집)도 같은 거리, 보기 모드·마우스·펜은 그대로. 표는 CHANGELOG 268차 절
- [ ] 268차에 보고 두 것 — (1) 보기 모드에서 배치 뷰포트 안의 배치 객체 가까이(PICKBOX 안)를 두 번 톡 하면 뷰포트로 들어가지도 객체를 고치지도 않는다(보기 모드에는
  편집이 없는데 객체 확인이 들어가기를 막음 — 보기 모드에서 확인을 빼면 지금 결과가 바뀜). — **269차가 고침** (2) 마지막 누르기의 종류는 누르기(onClick)에서만 적는다 — 마우스 누르기가
  끌기로 끝난 뒤(5px 넘게 움직임) 오는 dblclick은 그 앞 누르기의 종류를 쓴다(한 기기에서 손가락과 마우스를 섞을 때만 — 실제 기기 확인 없음). — **269차가 고침**
  (3) 267차 보고 (1)·(3)·(4)는 그대로
- [x] 보기 모드에서 배치 뷰포트 안 배치 객체 가까이를 두 번 눌러도 뷰포트에 들어가지 않던 것(269차, 268차 보고 (1)·(2)): 배치 갈래의 객체 확인(그 자리 배치 객체를
  편집으로 넘김)이 보기 모드에도 돌아, 편집이 없는 보기 모드가 들어가지도 고치지도 않았다. 이제 보기 모드는 객체를 보지 않고 뷰포트 안이면 들어간다(잠긴 뷰포트도).
  편집 화면은 그대로. 마지막 누르기의 종류는 화면 누르기(마우스·펜)에서도 적는다(끌기로 끝난 누르기 뒤의 dblclick). 표는 CHANGELOG 269차 절
- [ ] 269차에 보고 두 것 — (1) 보기 모드에서 비틀린 뷰포트 안을 두 번 누르면 들어가지 못한다는 오류 글을 명령행에 적는데 보기 모드는 명령행이 숨어 있어 아무 일도
  없는 것처럼 보인다(빈 자리는 전부터 같음 — 알림 띠로 옮기면 새 글). — **270차가 고침**(실제로는 카드 결과 띠를 닫은 적이 없으면 결과 띠에 남았고, 닫은 뒤·도면이 없을 때 보이지 않았다)
  (2) 뷰포트 테두리 바로 바깥(사각형 밖, PICKBOX 안)을 두 번 누르면 보기 모드는 아무것도 않는다
  (편집 화면은 뷰포트 객체 편집 — 들어가기는 사각형 안만). (3) 손가락 누르기가 끌기(화면 이동)·다른 타일 고르기로 끝나면 누르기도 화면 누르기도 오지 않아 마지막 누르기
  종류는 그 앞 것 그대로다(그 뒤에 dblclick이 오는 꼴은 찾지 못함 — 실제 기기 확인 없음). (4) 268차 보고 (3)은 그대로
- [x] 보기 모드에서 명령 밖 오류가 숨은 명령행에만 적혀 보이지 않던 것(270차, 269차 보고 (1)): 보기 모드 카드는 명령 안팎을 가리지 않고 오류 줄을 결과 띠에 넣어,
  명령 밖 오류(비틀린 뷰포트에 들어가지 못함·도면 없이 직전 명령 반복·Ctrl+누르기 하이퍼링크·참조 파일 고르기 실패)는 결과 띠를 닫은 적이 없으면 결과처럼 남고,
  닫은 뒤·도면이 없을 때는 보이지 않았다. 이제 보기 모드의 명령 밖 오류는 카드에 넣지 않고 바로 읽히는 오류 알림(role="alert")으로 보인다(따로 알리는 열기 실패는 그 알림 하나).
  명령 안의 오류(측정 띠·결과 띠)와 편집 화면은 그대로. 표는 CHANGELOG 270차 절
- [ ] 270차에 보고 두 것 — (1) 측정 띠는 마지막 측정이 없으면 마지막 두 줄만 보여, 명령 안 오류 뒤에 결과 줄이 둘 넘게 오면 그 오류는 밀려 보이지 않는다(보기 모드 재기에서
  그런 꼴은 찾지 못함). (2) 참조 파일 고르기는 연결한 수만 세어, 모두 실패하면 실패 오류 알림과 함께 「연결할 수 있는 파일이 없습니다(DWG·DXF·이미지·PDF·SHX)」 알림도 뜬다
  (고를 수 있는 형식이었는데 열지 못한 것 — 글이 어긋남). — **272차가 고침** (3) 같은 명령 밖 오류를 거듭 내면 알림이 하나씩 쌓인다(9초 뒤 사라짐 — 같은 글을 하나로 묶지 않음). — **271차가 고침**
  (4) 269차 보고 (2)·(3)·(4)는 그대로
- [x] 같은 글의 알림이 거듭 쌓여 도면을 가리던 것(271차, 270차 보고 (3)): 알림(toast)은 부를 때마다 새로 붙어, 같은 오류를 거듭 내면(보기 모드에서 비틀린 뷰포트를
  거듭 두 번 누르기, 여러 스크립트를 한 번에 끌어 놓은 보기 모드 거절 등) 같은 글이 여럿 쌓였다. 이제 단추 없는 알림은 같은 종류·같은 글이 떠 있으면 그것을 지우고
  새로 붙여 하나만 남는다(시간은 마지막 알림부터, 화면 읽기 프로그램은 다시 읽음 — 번역된 화면에서도 부른 쪽 글로 찾음). 단추 있는 알림(새 판)·다른 글·다른 종류는 그대로 쌓인다.
  표는 CHANGELOG 271차 절
- [ ] 271차에 보고 두 것 — (1) 글이 다른 알림은 수 한도 없이 쌓인다(참조 파일 고르기에서 여러 파일이 실패하면 파일마다 다른 오류 줄, 큰 파일 여럿을 한 번에 열면 크기마다
  경고 — 모두 9초·8초 뒤 사라짐). — **280차가 고침** (2) 알림 영역(role="status" aria-live)과 오류 알림(role="alert")이 겹쳐, 화면 읽기 프로그램에 따라 새 오류 알림을 두 번 읽을 수 있다
  (전부터 같음 — 실제 화면 읽기 프로그램 확인 없음). (3) 270차 보고 (1)·(2)·(4)는 그대로
- [x] 휴대폰 보기 참조 파일 고르기가 열지 못한 파일에도 「연결할 수 있는 파일이 없습니다」를 띄우던 것(272차, 270차 보고 (2)): 이은 수만 세어, 고를 수 있는 형식인데
  열지 못하면(깨진 DWG) 실패 오류 알림과 함께 형식 안내가 떴고, 도면이 쓰지 않는 파일만 골라도 「연결했습니다」, 깨진 이미지·PDF·SHX는 아무 줄도 없었다. 이제 경우마다 알림 하나 —
  형식 없음은 그대로, 열린 도면이 찾는 이름이 없으면 「이 도면이 찾는 이름의 파일이 없습니다」(참조 관리자의 글 — 파일은 이어 둔다), 일부만 이으면 열지 못한 수를 함께,
  모두 열지 못하면 파일마다 오류 알림만(이미지·PDF·SHX 실패도 기존 오류 글로). 참조 관리자에서 대문자 이름의 깨진 PDF를 이은 것으로 세던 것도 바로잡음. 표는 CHANGELOG 272차 절
- [ ] 272차에 보고 두 것 — (1) 이 브라우저가 풀지 못하는 그림 형식(TIFF·JP2·ECW·MrSID)만 고르면 형식 없음 글 「연결할 수 있는 파일이 없습니다(…이미지…)」이 뜨고 어느 형식인지
  알리지 않는다(데스크톱 참조 관리자는 PNG·JPEG·GIF·BMP·WebP만이라는 참고 줄). — **273차가 고침** (2) 16 MB 넘는 SHX 파일은 읽지 않고 빠져 형식이 맞지 않은 것으로 센다. — **273차가 고침** (3) 일부만 실패한 SHX는
  실패 수에만 들고 파일마다의 오류 줄이 없다(파일마다의 SHX 글이 사전에 없음). (4) 이 고르기는 지금처럼 도면이 쓰지 않는 파일도 모두 이어 두고 「연결했습니다」 수에 넣는다
  (데스크톱 참조 관리자는 찾는 이름만 잇는다 — 다른 도면에 쓸 SHX 글꼴을 보관하는 길이기도 함). (5) 재기 명령이 도는 중에 고르면 오류 줄은 알림이 아니라 측정 띠에 들어간다
  (270차는 명령 밖 오류만 알림 — 실제 기기 확인 없음). (6) 271차 보고 (1)·(2)는 그대로(이번에 오류 줄이 이미지·PDF·SHX에도 생겨 여러 파일이 실패하면 알림이 더 쌓일 수 있다)
- [x] 휴대폰 보기 참조 파일 고르기가 풀지 못하는 그림 형식을 알리지 않던 것(273차, 272차 보고 (1)·(2)): TIFF·JP2·ECW·MrSID만 고르면 「연결할 수 있는 파일이 없습니다(…이미지…)」가
  뜨고, 다른 파일과 섞이면 말없이 빠졌다. 이제 데스크톱 참조 관리자와 같은 참고 글(PNG·JPEG·GIF·BMP·WebP만 — 넷까지)을 명령행 보통 줄과 경고 알림으로 —
  그 형식만이면 형식 없음 글 대신, 섞이면 요약·오류 알림과 따로(풀어 보다 실패한 그림의 오류 알림과 겹치지 않음). 16 MB 넘는 SHX도 형식 없음 글 대신 SHX 실패
  (「SHX 글꼴로 읽을 수 있는 파일이 없습니다」 — 섞이면 열지 못한 수에). 표는 CHANGELOG 273차 절
- [ ] 273차에 보고 두 것 — (1) 16 MB 넘는 SHX의 실패 글은 크기 까닭(16 MB·합 256 MB 한도)을 말하지 않는다. 데스크톱 SHXFONTS는 같은 파일만 고르면 아무 줄도 없다
  (읽은 SHX가 없으면 그냥 돌아감) — 둘 다 크기 글이 새로 필요. (2) 데스크톱 참조 관리자는 풀어 보다 실패한 PNG 같은 그림(깨진 파일)도 「이 브라우저가 읽을 수 없는
  이미지 형식」 참고 줄에 넣는다(형식이 아니라 파일이 깨진 것 — 휴대폰 보기는 272차부터 「이미지를 연결하지 못했습니다」로 나눔). — **274차가 고침** (3) 풀지 못하는 형식은 확장자 목록
  (tif·tiff·jp2·ecw·mrsid·sid)으로만 알아, 그 밖의 그림 형식(HEIC 등)은 지금처럼 형식 없음 글이다. (4) 참고 알림은 다른 경고처럼 4.2초라 파일 이름이 넷이면 휴대폰에서
  다 읽기 전에 사라질 수 있다(명령행 기록에는 남음 — 실제 휴대폰 기기 확인 없음). (5) 272차 보고 (3)~(6)은 그대로
- [x] 데스크톱 참조 관리자가 깨진 그림 파일을 「읽을 수 없는 이미지 형식」으로 알리던 것(274차, 273차 보고 (2)): 그림 연결 함수가 풀어 보지 않은 형식(TIFF 등)과
  풀어 보다 실패한 받는 형식 파일(깨진 PNG 등)을 한 목록으로 돌려줘, 참조 관리자가 깨진 PNG에도 「PNG·JPEG·GIF·BMP·WebP만」 참고 줄을 적었다. 이제 연결 함수가 뒤쪽을
  따로(failed) 돌려주고, 참조 관리자는 그 파일마다 휴대폰 보기·IMAGEATTACH와 같은 오류 줄 「{이름}: 이미지를 연결하지 못했습니다.」(새 글 없음). TIFF 등의 참고 줄은 그대로,
  휴대폰 보기는 돌려받은 꼴로 가름(동작 같음). 표는 CHANGELOG 274차 절
- [ ] 274차에 보고 두 것 — (1) IMAGEATTACH·PASTESPEC은 잇기 전에 그림을 한 번 풀어 보고, 실패하면 받는 확장자(깨진 PNG)여도 「{이름}: 이 브라우저가 읽을 수 없는 이미지
  형식입니다(…)」 오류 줄을 적는다(같은 어긋남 — 고르기 창은 PNG·JPEG·GIF·BMP·WebP만 보여 대개 깨진 파일). — **275차가 고침** (2) 참조 관리자는 고른 파일이 도면이 찾는 이름인데 모두 열지
  못하면(깨진 그림만·깨진 DWG만·잠긴 PDF만·TIFF만) 요약 줄이 「이 도면이 찾는 이름의 파일이 없습니다.」(오류)다 — 이름은 찾았다(휴대폰 보기는 272차부터 모두 실패면 오류만;
  고치면 외부 참조·PDF 길의 기존 결과도 바뀜). (3) 273차 보고 (1)·(3)~(5)는 그대로
- [x] IMAGEATTACH·PASTESPEC이 깨진 그림 파일을 「읽을 수 없는 이미지 형식」으로 알리던 것(275차, 274차 보고 (1)): 두 명령이 함께 쓰는 그림 부착 함수는 잇기 전에
  그림을 풀어 보고, 실패하면 이름을 보지 않고 「PNG·JPEG·GIF·BMP·WebP만」 형식 글을 적었다. 이제 이름이 받는 형식(그림 연결 함수와 같은 기준)이면 참조 관리자·휴대폰 보기와
  같은 「{이름}: 이미지를 연결하지 못했습니다.」(새 글 없음), 받지 않는 형식(TIFF·SVG 등)은 그대로. PASTESPEC은 이름 확장자를 클립보드 형식에서 지어 이름으로 가른 것이
  형식으로 가른 것과 같다. 표는 CHANGELOG 275차 절
- [ ] 275차에 보고 두 것 — (1) 브라우저가 풀 수는 있지만 받는 형식 목록 밖인 그림(AVIF·HEIC 등 — 브라우저마다 다름)은 IMAGEATTACH에서 풀기가 되고 그림 연결 함수가
  이름으로 건너뛰어 「{이름}: 이미지를 연결하지 못했습니다.」가 된다(형식 문제인데 연결 실패 글 — 받는 형식 목록을 넓힐지·형식 글로 돌릴지 정해야 함, 실물 필요).
  (2) PASTESPEC은 클립보드 형식의 뒤쪽을 그대로 확장자로 써 `image/svg+xml`이면 `….svg+xml` 이름이 된다(형식 글에 그 이름이 뜸 — 비동기 클립보드가 주는 형식은 브라우저마다 다름).
  (3) PASTESPEC 「복사한 객체를 PNG 그림으로」 길은 시험 환경에 캔버스가 없어 시험하지 않았다(같은 함수·늘 `.png`라 같은 갈래). (4) 274차 보고 (2)·(3)은 그대로
- [x] 「길게 누르기 = 정밀 조준」 안내가 편집 화면 명령 밖 동작과 다르던 것(276차, 267차 보고 (1)): 코드는 보기 모드이거나 명령이 점·객체를 물을 때만 조준하고,
  편집 화면 명령 밖은 안드로이드가 보내는 메뉴 사건으로 바로 가기 메뉴(그립·표 셀이면 그 메뉴), iOS는 톡이다. 동작은 그대로 두고 도움말(F1) 「터치」 줄을
  「길게 누르기 = 정밀 조준(보기 모드와 명령이 점·객체를 물을 때 — 그 밖에는 안드로이드 바로 가기 메뉴)」로(사전 네 언어), README 오른쪽 버튼 끌어 놓기 줄을 같은 말로 고쳤다.
  시작 화면 보기 모드 소개·README 보기 모드·셀 메뉴·타일 줄은 맞아 그대로. 표는 CHANGELOG 276차 절
- [ ] 276차에 보고 두 것 — (1) 코드 주석 두 곳(`app.ts` 오른쪽 버튼 누르기, `view.ts` 오른쪽 버튼 끌기)이 「손가락의 길게 누르기는 정밀 조준」이라 적는다(보이는 글이 아니고
  이번 차수는 코드를 그대로 둠). (2) README 휴대폰 보기 절 정밀 조준 줄은 「측정 중이거나 보기 모드에서」라 편집 화면의 다른 점·객체 요청을 적지 않는다(틀린 말은 아님).
  (3) 도움말 같은 표 「오른쪽 클릭」 줄의 번역이 뜻에서 벗어났다 — 중국어는 「Enter·Option·스냅 재지정 키를 누를 때」로, 영어는 「Option」·「Snap reassignment」로 옮겼다
  (명령 중에는 Enter·옵션 메뉴·객체 스냅 재지정이라는 뜻 — 열쇠는 그대로 두고 번역만 고치면 됨). — **277차가 고침**(표 전체를 대조) (4) 타일 뷰포트에서 활성이 아닌 타일을 누른 손가락은 조준하지 않아,
  편집 화면 명령 중에도 안드로이드 길게 누르기가 명령 모드 메뉴가 된다(README 타일 줄은 「정밀 조준 아님」만). (5) 안드로이드의 길게 누르기 메뉴 사건이 조준 시간(0.35초)보다
  먼저 오는 기기 설정이면 명령 중에도 메뉴가 뜬다 — 실제 휴대폰 기기 확인 없음. (6) 267차 보고 (3)·(4)는 그대로
- [x] 도움말(F1) 조작 표의 두 번 클릭 줄과 뜻에서 벗어난 번역(277차, 276차 보고 (3)): 표 21줄의 원문을 코드와, 네 언어 번역을 원문 뜻과 대조했다.
  원문은 「객체 두 번 클릭 = 특성 보기」만 틀려(두 번 누르기는 종류마다 문자 편집기·표 셀 편집·빠른 특성·PEDIT·블록 편집기 등을 엶) 「객체 종류에 맞는 편집(… — 그 밖에는 특성 팔레트)」로.
  번역은 뜻이 바뀌거나 빠진 15곳(중국어 가운데 버튼 居中按钮·오른쪽 클릭 「…키를 누를 때」·Esc 되돌리기·대칭 翻转·직교 正交投影·기준점 参考点, 영어·독일어 그립 「Enter로 가기」·
  스냅 재할당, 독일어 윈도우·걸침 동사구·플롯 Zeichnen, 일본어 Esc 되돌리기·새 도면 빠짐)을 같은 사전의 용어로. 동작은 그대로. 표는 CHANGELOG 277차 절
- [ ] 277차에 보고 두 것 — (1) 표 「오른쪽 클릭」 줄 원문 「바로가기 메뉴」는 붙여 쓴다(소스·README 다른 곳은 「바로 가기 메뉴」 — 뜻이 아니라 표기라 그대로; 고치면 네 사전 열쇠도 바뀜).
  (2) Esc 줄 원문 「명령 취소」는 이 앱 낱말(= U — 같은 표 Ctrl+Z 줄, 명령행 「명령 취소(U)」)과 같아 일본어·중국어가 되돌리기로 옮겼었다 — `tests/i18n-prompts.test.ts`가
  진짜 취소 예외로 지키는 원문이라 그대로 두고 번역만 고침. (3) 표 밖 사전에 같은 꼴 잘못이 남았다: 「걸침 올가미」(올가미로 끄는 중 프롬프트) en Hanging noose·de Hängeschlinge·
  ja 吊りなげなわ·zh 悬挑套索, 「걸침」 en Overlap/Engagement, 「빠른 특성」 en Fast Characteristics, 「특성 팔레트 (Ctrl+1)」 de Attributpalette, 「표」 de Table,
  「직교」·「직교 (F8)」 등 zh 正交投影 다섯 곳, 「가운데 버튼으로 끌거나, 두 점을 찍어 이동합니다.」 zh 居中按钮, 도움말 「조작」 머리 en Operation.
  — **278차가 고침**(용어 묶음 20개를 사전 전체에서 대조 — en·de·zh 걸침·걸침 올가미, en 빠른 특성, de 특성 팔레트, zh 직교 다섯 곳 등 74곳; ja 吊り·de Table·zh 居中按钮·en Operation은 278차에 보고 두 것) (4) Ctrl+N·Ctrl+Tab은 브라우저가
  먼저 잡아 앱에 오지 않을 수 있다(`keys.ts` 주석 — 표는 코드대로 둠, 실물 필요). (5) F7(격자)·F9(스냅)·Ctrl+G 등 다른 키는 표에 없다. 원어민 검토 없음
- [x] 사전에서 뜻이 틀린 핵심 CAD 용어 번역(278차, 277차 보고 (3)): 걸침·올가미·윈도우·빠른 특성·직교·극좌표 추적·객체 스냅·재지정·그립·신축·대칭·축척·도면층·블록·치수·배치·뷰포트·
  특성 팔레트·명령행·바로 가기 메뉴가 든 열쇠를 네 사전에서 모아 언어마다 다수 번역과 소수 번역을 셌고, 낱말 뜻이 CAD 뜻과 다른 소수 번역만 다수 번역으로 고쳤다
  (영어 11·일본어 3·중국어 30·독일어 30 — 중국어 그립 控制点(조정점과 겹침) → 夹点 11곳, 독일어 치수 Abmessung → Bemaßung 13곳 등). 뜻이 맞는 다른 말투는 그대로. 표는 CHANGELOG 278차 절
- [ ] 278차에 보고 두 것 — (1) 일본어 「걸침」은 다수 번역이 吊り(매달림 4곳 — 「걸침」·「걸침 올가미」·「걸침 윈도우(C)…」·「걸침 폴리곤」)이고 交差는 3곳·掛け 1곳이라
  다수 규칙으로는 고치지 않았다(交差가 맞아 보임 — 원어민 검토 필요). (2) 「대칭으로 플롯」·「대칭으로 플롯(-)」은 코드가 거꾸로 플롯(`pagesetup-ui.ts` upsideDown)인데
  네 언어 모두 대칭(symmetrically·対称·对称·symmetrisch)으로 옮겼다 — 다수가 틀려 고치지 않음. (3) 30곳 한도로 자른 것: zh 「대칭 (MI)」 对称(镜像), zh 「가운데 버튼으로 끌거나…」 居中按钮,
  de 「대칭 (MI)」 Symmetrie(Spiegeln), de 「치수 {0} = {1}」 Abmessung(소스에서 쓰는 곳을 찾지 못함). (4) 용어 묶음 밖에서 본 것: zh 「<종료>」 <出口>(출구)·「채우기」 填写(서식 채우기)·
  「객체 스냅 조준창 크기」 十字线·「다시 지정하십시오」 重新分配, ja 「두 점을 찍어」 撮って(사진 찍기), de 「플롯 영역 입력」 öffnen(열기)·「울타리 올가미」 Fence Lasso·「표」 Table(영어 그대로)·
  「재지정 값 불일치」 어순, en·de 도움말 「조작」 Operation·Operationen. 원어민 검토 없음
  — **279차가 고침**((1) ja 걸침 吊り·掛け → 交差, 같은 묶음의 zh 重叠·de Überlappung(이 사전의 겹침) → 窗交·Kreuzung, (2) 「대칭으로 플롯」 네 언어 → 위아래 뒤집어 플롯, (3) 넷 모두; (4)는 279차에 보고 두 것)
  — **284차가 고침**((4) zh <出口>·填写·十字线·重新分配, ja 撮って, de öffnen·Fence Lasso·Table·어순; en·de 「조작」은 사전 안 근거가 없어 284차에 보고 두 것)
- [x] 다수 번역 자체가 틀린 걸침·「대칭으로 플롯」 번역(279차, 278차 보고 (1)~(3)): 걸침(crossing — `pick.ts` 경계에 걸치기만 해도 고름)을 ja 交差(사전 안 3곳)·zh 窗交·de Kreuzung으로,
  페이지 설정 「대칭으로 플롯(-)」(코드 upsideDown — 쪽을 180° 돌림)을 -PLOT 「위 아래를 뒤집어 플롯?」의 낱말로, zh·de 「대칭 (MI)」·zh 居中按钮·de 「치수 {0} = {1}」을 같은 사전의 낱말로
  (영어 2·일본어 7·중국어 12·독일어 5). 원문·코드는 그대로. 표는 CHANGELOG 279차 절
- [ ] 279차에 보고 두 것 — (1) 중국어 윈도우 폴리곤(WP)·걸침 폴리곤(CP)은 사전 안 짝(窗口多边形 ↔ 窗交多边形)을 따랐다 — AutoCAD 중국어판 낱말과 다를 수 있으나 저장소 안 근거가 없어 그대로.
  (2) 한국어 원문 「대칭으로 플롯」은 이 앱 UI 낱말이라 그대로(뜻은 위아래 뒤집기). (3) 일본어 걸침 交差와 교차(intersect) 交差가 같은 낱말이다(사전 안 걸침 번역을 따름).
  (4) 본 것(범위 밖): zh 선택 프롬프트 「최종(L)」 端点(끝점), zh 「위 아래를 뒤집어 플롯?」 倒置绘制(플롯을 그리기로 — 사전 다수는 打印), zh 리본 「복사 (CO)」 复印(복사기 복사),
  ja 「두 점을 찍어」 撮って(사진 찍기), 278차 (4)의 나머지(zh <出口>·填写·十字线·重新分配, de öffnen·Fence Lasso·Table·어순, en·de Operation). 원어민 검토 없음
  — **284차가 고침**((4) zh 최종(L) 端点·倒置绘制·复印 — 같은 열쇠의 de Ende (L)과 소스에 있는 zh 플롯 绘制 일곱·복사 复印 다섯을 함께; (1)~(3)은 그대로)
- [x] 글이 다른 알림이 수 한도 없이 쌓여 휴대폰 화면을 가리던 것(280차, 271차 보고 (1)): 알림 영역은 최대 높이 없이 아래로 쌓여, 참조 파일 고르기·여러 파일 열기에서
  파일마다 다른 오류 알림이 한도 없이 쌓였다(두 줄 알림 다섯이면 작은 세로 화면의 보기 모드 카드를 덮음). 이제 단추 없는 알림은 셋까지(높이 480px 아래 — 가로로 눕힌 휴대폰은 둘),
  넘으면 가장 오래된 것부터 빠진다(새 알림은 남아 읽힘). 단추 있는 알림(새 판)은 지우지도 세지도 않고, 271차 같은 글 묶기·알림마다 시간은 그대로. 빠질 수 있는
  보기 모드 명령 밖 오류·열기 실패는 명령행 기록에 남는다. 표는 CHANGELOG 280차 절
- [ ] 280차에 보고 두 것 — (1) 예제 도면 받기 실패·주소(`?open=`) 파일 받기 실패 오류 알림은 명령행에 남지 않는다(한 번에 하나라 한도에 밀릴 일은 드묾 — 시작 때 다른 알림과 겹치면 빠질 수 있음).
  (2) 같은 틱에 여러 알림이 붙고 오래된 것이 곧 빠지면 화면 읽기 프로그램이 빠진 알림을 읽지 못할 수 있다(명령행 기록에는 남음 — 실제 화면 읽기 프로그램 확인 없음).
  (3) 한도는 알림을 띄울 때만 센다 — 화면을 돌려 낮은 화면이 되어도 떠 있는 셋은 사라질 때(4~9초)까지 남는다. (4) 알림 영역 위치(위 76px 고정)는 보기 모드에서
  보기 막대 아래 끝과 겹칠 수 있다(제목 막대 34px + 보기 막대 약 51px — CSS에서 셈, 재지 않음). (5) 271차 보고 (2)·(3)은 그대로. 실제 휴대폰 기기 확인 없음
  — **281차가 고침**((1); (2)~(5)는 그대로)
- [x] 예제 도면·주소(`?open=`) 파일 받기 실패가 명령행 기록에 남지 않던 것(281차, 280차 보고 (1)): 두 받기 실패는 오류 알림만 띄워, 280차 수 한도에 밀리거나 4.2·7초 뒤
  사라지면 남는 것이 없었다. 이제 알림과 같은 글을 명령행 오류 줄로도 남긴다(알림 글·시간은 그대로). 보기 모드의 명령 밖 오류 알림(270차)은 열기 실패처럼 겹쳐 띄우지 않는다.
  시작 화면은 지금 알림 그대로 + 기록(할 일 안내가 없는 글이라 시작 화면 안내 상자는 쓰지 않음). `?open=` 받기는 편집기 시작 함수에서 `Shell.openUrl`로 옮겼다(동작 그대로). 표는 CHANGELOG 281차 절
- [ ] 281차에 보고 두 것 — (1) 시작 화면은 명령행을 덮어(z-index 6 대 4) 받기 실패 기록은 도면을 열거나 새로 그린 뒤에 보인다(열기 실패 기록과 같음 — 열기 실패는 시작 화면 안내 상자가 있다).
  받기 실패에도 안내 상자를 쓰려면 할 일 글(예: 인터넷 연결·주소 확인)이 새로 들어야 한다(네 언어). (2) 네트워크 오류의 까닭은 브라우저가 준 글 그대로다(언어마다 다름 — 사전에 없어 옮기지 않음, 전과 같음).
  (3) 280차 보고 (2)~(5)는 그대로. 실제 네트워크 실패 확인 없음
- [x] 접힌 리본 패널 단추의 팝업이 열림 상태를 알리지 않고 Esc·다시 누르기로 닫히지 않던 것(282차, 263차 보고 (1), W3C APG 공개 단추 꼴·WCAG 2.2 4.1.2·2.4.3·2.1.1):
  단추는 aria-haspopup="dialog"·aria-expanded(처음 false, 열면 true). 열면 초점이 팝업의 첫 켜진 컨트롤로 가고(손가락·마우스로 열어도), 팝업 안 Esc(앱 취소로 넘기지 않음)·
  열린 팝업의 단추 다시 누르기(토글)·팝업 안 리본 단추(그 click이 명령을 돌린 뒤 — 전에는 누르기에서 지워 click이 단추에 닿지 않을 수 있었음)는 닫고 연 단추로 돌려준다.
  다른 접힌 패널 열기·바깥 누르기는 닫되 돌려주지 않고, 리본을 다시 그리면 닫고 같은 패널의 새 단추(없으면 고른 리본 탭)로. 닫기는 한 함수(바깥 누르기 지켜보기도 함께 풂).
  보이는 화면 그대로. 표는 CHANGELOG 282차 절
- [ ] 282차에 보고 두 것 — (1) 팝업 안 리본 펼침 단추(원·호·측정 등)로 연 메뉴는 팝업이 닫힌 뒤라 연 단추가 문서에 없어, 그 메뉴를 닫으면 초점이 본문으로 간다(264차 보고 (3) 그대로 —
  메뉴를 닫을 때 접힌 패널 단추로 돌려주려면 메뉴 쪽 대신 돌려줄 곳이 든다). (2) 특성 팝업의 색 단추가 연 색 고르기 상자 안을 누르면 팝업이 닫힌다(바깥 누르기 — 겹침 리본은
  대화 상자·색 고르기를 건너뜀. 전과 같음). (3) 팝업은 문서 끝(body)에 붙어 Tab 차례가 연 단추 바로 뒤가 아니다 — Tab으로 팝업 밖에 나가면 닫히지 않는다(비모달, 전과 같음).
  (4) 실제 화면 읽기 프로그램·실제 브라우저의 팝업 안 단추 누르기 확인 없음. 264차 보고 (1)·(2)·(4), 263차 보고 (4)는 그대로
  — **283차가 고침**((1)·(3); (2)·(4)는 그대로)
- [x] 접힌 리본 패널 팝업의 Tab 차례가 연 단추 뒤로 이어지지 않던 것(283차, 282차 보고 (3)·(1), WCAG 2.2 2.4.3 — HTML popover 연 단추 꼴):
  팝업은 본문 끝에 붙어, 끝에서 Tab이면 문서 밖으로, 처음에서 Shift+Tab이면 본문에서 팝업 바로 앞 요소(상태 막대 끝 등)로 갔다. 이제 끝 컨트롤(켜진 것이 없으면 팝업 자체)에서
  Tab이면 닫고 연 단추 다음 요소로(연 단추 뒤가 문서 끝이면 연 단추로 두고 기본 동작은 막지 않음), 첫 컨트롤에서 Shift+Tab이면 닫고 연 단추로. 가운데·수정 키(Ctrl+Tab 다음 도면)는 그대로.
  팝업 안 펼침 단추(측정 ▾ 등)로 연 메뉴를 닫으면 접힌 패널 단추로 돌려준다(`moveMenuOpener` — 전에는 본문). 팝업을 문서에서 연 단추 뒤로 옮기는 꼴은 가짜 DOM 시험이 서지 않고
  리본 스크롤 상자 안 초점 스크롤에 실제 브라우저 확인이 들어 고르지 않았다. 보이는 화면 그대로. 표는 CHANGELOG 283차 절
- [ ] 283차에 보고 두 것 — (1) 팝업 안 펼침 단추로 연 메뉴의 이름(aria-labelledby = 팝업 안 그 단추)은 팝업이 닫히면 가리키는 요소가 문서에 없어 이름을 잃는다(282차부터 같음 —
  이을 글을 메뉴에 옮기거나 접힌 패널 단추로 다시 잇는 일이 든다). (2) 팝업이 열린 채 Tab이 아닌 길로 초점이 밖에 나가면(명령이 명령행으로 옮김 등) 닫지 않는다(바깥 누르기·Tab 가장자리·Esc만 닫음).
  (3) 「연 단추 다음 요소」는 앱이 셈한다 — 양수 tabindex·그림자 DOM·브라우저가 스스로 초점을 주는 스크롤 상자는 셈하지 않는다(이 앱에는 양수 tabindex가 없음).
  (4) 실제 화면 읽기 프로그램·실제 키보드 확인 없음. 282차 보고 (2)·(4)는 그대로
- [x] 용어 묶음 밖에서 본 오역(284차, 278차 보고 (4)·279차 보고 (4)): 열쇠마다 그 글이 보이는 자리의 코드 뜻과 같은 사전이 같은 원문 낱말·옵션을 옮긴 꼴을 근거로,
  중국어 <종료> 出口(출구) → 退出·채우기 填写(서식 채워 넣기)·泵(펌프) → 填充·APERTURE 설명 十字线(십자선) → 靶框·「다시 지정하십시오」 重新分配 → 重新指定·
  선택 프롬프트 최종(L) 端点(끝점) → 最后一个·플롯 绘制(그리기) → 打印(소스에 있는 일곱)·복사 复印(복사기) → 复制, 일본어 PAN 안내 撮って(사진 찍기) → 指定して,
  독일어 「…입력 [」 öffnen(열기) → eingeben(같은 프롬프트 앞 조각)·울타리 Fence → Zaun·표 Table → Tabelle·「재지정 값 불일치」 어순·최종(L) Ende → Zuletzt,
  영어·독일어 APERTURE 설명 sight window·Sichtfenster → 「조준창 크기」의 Aperture·Zielfenster(영어 1·일본어 1·중국어 22·독일어 11). 원문·코드는 그대로. 표는 CHANGELOG 284차 절
- [ ] 284차에 보고 두 것 — (1) 영어·독일어 F1 도움말 표 머리 「조작」(마우스·키·손가락 조작) Operation·Operationen은 사전에 조작을 Controls·Bedienung으로 옮긴 곳이 없어
  그대로(영어 Operation은 동작·작업에도 쓰임). (2) 소스에서 쓰지 않는 중국어 플롯 열쇠 넷은 绘制 그대로(「위 아래를 뒤집은 플롯은 …」의 뒤 문장 请尝试倒置绘制는 뜻도 뒤집힘 —
  쓰는 곳이 생기면 함께). (3) 일본어 「조준창 크기」·「(Z)」 ピックボックス(PICKBOX 낱말)와 「객체 스냅 조준창 크기(픽셀)」 照準ウィンドウ — 사전 안에 맞는 번역이 없다.
  (4) 본 것(범위 밖): 중국어 경로 배열 편집 프롬프트의 기준점(B) 轴(축 — **285차가 고침**)·「지시선 형식 옵션 입력 [」 前导线(전체 열쇠는 引线)·선택 프롬프트 울타리(F) 围栏,
  영어·독일어 PAN 안내 「두 점을 찍어 이동」 tap on two points·um sie zu verschieben(점을 옮기는 것으로 읽힘), 독일어 「새 색상 입력 [트루 컬러(T)/색상표(CO)]」 Color Table(영어),
  영어 「울타리 올가미」 Fence Lasso(짝은 Window lasso 꼴). 원어민 검토 없음
- [x] ARRAY 명령 묶음의 프롬프트·옵션 번역 대조(285차, 277차 F1 표 대조의 꼴): ARRAYRECT·ARRAYPOLAR·ARRAYPATH·ARRAYEDIT·ARRAYCLOSE·-ARRAY·배열 그립·특성 팔레트 배열 칸의
  보이는 글(따옴표 글 162 + 명령행 조각·옵션·그립 프롬프트 113 열쇠)을 코드 뜻과 견줘, 같은 사전의 같은 키워드·같은 프롬프트 앞 조각·짝 열쇠를 근거로 고쳤다 —
  전체 경로 채우기 일본어 フルパスを入力(파일 경로 입력)·독일어 pumpen(펌프질) → 통째 프롬프트·옵션의 낱말, 전체(T)(합계) 중국어 全部·독일어 Alle → 「합계(T)」 总计·Gesamt,
  항목 정렬 물음 네 언어 차례 정렬(sort 등) → 맞춤(align 등), 레벨(Z 층) 중국어 级别·독일어 Pegel·「-Ebene」 → 层级·Ebene, 행 고도 증분 표 행 높이 낱말 → 앞 조각의 고도,
  중국어 항목 物品(물건)·소스 源代码·배열 布局·기록 录制·경로 배열 排列路径 등, 영어 「경로」 Path/Route·배열 N개로 읽히던 줄, 일본어 키 점 基準点,
  일본어·독일어 「유형 = … 연관 = …」 한 낱말로 붙은 줄, 독일어 영어로 남은 Expression·Total과 「이미」 Dies ist(영어 5·일본어 9·중국어 27·독일어 24). 원문·코드는 그대로. 표는 CHANGELOG 285차 절
- [ ] 285차에 보고 두 것 — (1) **빠진 번역**: 사전에 열쇠가 없어 네 언어 모두 한국어로 보인다 — ARRAYRECT·ARRAYPOLAR·ARRAYEDIT 키워드 조각 11
  (개수(COU)·간격두기(S)·열(COL)·사이각(A)·채울 각도(F)·행(ROW)·항목 회전(ROT)·소스(S)·대체(REP)·사이 각도(A)·재설정(RES) — 명령행 키워드·바로 가기 메뉴·휴대폰 단추),
  배열 그립 프롬프트 조각 10(「열 간격 지정 또는 [」 등)·그립 머리 「** {0} **」, 예/아니오 물음 조각 5(「연관 배열 작성 [」 등). 틀 자리에 끼우는 앱 낱말(항목 자리 「열 1, 행 2」·
  배열 유형 「직사각형」·그립 라벨·예/아니오 물음 본문·「 항목은 돌리지 않았습니다.」·「그립을 선택하여 … [{0}]」의 옵션 목록)도 번역기가 틀의 잡은 값을 옮기지 않아 한국어로 남는다
  (242차 「치수 ({0})」와 같은 꼴 — 새 열쇠·번역층 규칙이 든다) — **286차가 고침**(키워드·그립·예/아니오 조각과 통째, 그립 라벨·물음 본문·옵션 목록은 통째 열쇠로 — 결과 줄의 항목 자리·배열 유형·
  「 항목은 돌리지 않았습니다.」는 「286차에 보고 두 것」 — 339차가 고침; **474차가 진짜 앱으로 확인** — 영어·독일어 한글 0, 남던 간격두기 행 거리 물음 하나는 474차가 고침). (2) 「사이각」(원형 배열 A = 항목 사이의 각도 ↔ 타원 호 사이각(I) `draw.ts` 1332)·「사이 각도」(ARRAYEDIT A ↔ LIST·
  휴대폰 정보 카드의 호 사이 각도)는 한국어 열쇠 하나를 다른 뜻에 같이 써, 영어 Included angle 등이 호 쪽에만 맞는다(원문 키워드 이름을 가르는 코드 변경이 든다).
  (3) ARRAYPATH 접선 방향 「일반(N)」(코드: 접선 벡터를 지우고 기본 방향으로) — 영어 Normal, 중국어 통째 法线(법선)·옵션 常规, 일본어 一般·標準, 독일어 Allgemein으로 갈려
  Normal이 법선인지 기본인지 사전 안 근거로 가를 수 없다. (4) 일본어 「채울 각도」 塗りつぶし角度(칠하기 각도) 일곱 ↔ 充填角度 하나 — 원어민 검토 없이 두었다.
  (5) T 키워드 이름 「전체」는 ZOOM 전체(A) 등과 같은 열쇠라 이름 열쇠는 All 그대로(지금 직접 보이지 않음 — 옵션 「전체(T)」는 고침).
  (6) 일반 틀 「{0} 지정 또는 [」 영어 {0} Specify or [·중국어 {0} 指定 或[ 어순(그립 프롬프트 조각이 이 틀에 걸린다). (7) 범위 밖에서 본 것: 중국어 「기록 복사」·「기록 지우기」 录制(녹화),
  독일어 「이미 …」를 Dies ist로 옮긴 셋(그룹 필터·외부 참조·페이지 설정)·「합계(T)」 Total(T)(영어)·「이동점」 Bewegungspunkt festlegen, 중국어 「이동점 지정 또는 [종료(X)]:」 대괄호 빠짐,
  리본 「배열 원본 편집 저장」 영어 Edit array original Save(어순). 원어민 검토 없음
- [x] ARRAY 묶음의 빠진 번역(286차, 285차 보고 (1)): 사전에 열쇠가 없어 네 언어 모두 한국어로 보이던 ARRAYRECT·ARRAYPOLAR·ARRAYEDIT 옵션 11(개수(COU)·간격두기(S)·열(COL)·
  사이각(A)·채울 각도(F)·행(ROW)·항목 회전(ROT)·소스(S)·대체(REP)·사이 각도(A)·재설정(RES)), 배열 그립 앞 조각 8·통째 10·머리 「** 라벨 **」 9, 예/아니오 물음 앞 조각 5·통째 5,
  편집 고리·ARRAYEDIT 통째 5, 옵션이 아닌 기본값 뒤 조각 「] <중심>:」·「] <경로 곡선의 끝>:」 — 번역층이 찾는 꼴(명령행 마디·옵션 「이름(글자)」·통째)대로 네 사전에 55씩(8420 → 8475).
  낱말은 같은 사전에서(개수 Count·Anzahl, 항목 회전 Rotate items·Elemente drehen, 사이각(A)은 「항목 사이의 각도」, 그립 라벨은 특성 팔레트 칸). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 286차 절
- [ ] 286차에 보고 두 것 — (1) 명령행 결과 줄에 틀로 끼우는 앱 낱말은 그대로 한국어다: 항목 자리 「열 {0}, 행 {1}{2}」·「항목 {0}, 행 {1}{2}」·「, 레벨 {0}」(「배열 편집 상태입니다({0}). …」·
  「배열 항목({0})을 골랐습니다. …」), 배열 유형(「항목 {0}개의 연관 배열({1})을 만들었습니다.」·특성 팔레트 「배열({0})」), 「항목 {0}개(새 객체 {1}개)를 만들었습니다.{2}」의
  「 항목은 돌리지 않았습니다.」 — 수가 끼어 통째 열쇠로 못 풀고, 잡은 값을 옮기는 길은 `data-i18n-ui-copy`(uiParameters)뿐이라 print 표시·낱말별 열쇠의 코드 변경이 든다.
  (**339차가 고침** — 끼우는 낱말을 uiText로 화면 언어로, 항목 이름표의 레벨 조각은 따로; **474차가 진짜 앱으로 확인** — 영어·독일어 결과 줄 한글 0) (2) ARRAYEDIT 첫 줄 「유형 = {0}  연관 = 예」는 빈칸을 하나로 줄이면 더 긴 틀 「유형 = 직사각형·원형·경로 연관 = {0}」에 먼저 걸려 끝의 「예」가 한국어로 남는다(코드로 읽음 — 시험 없음;
  통째 열쇠 셋이면 풀림 — **339차가 고침**(「예」를 uiText로), 474차 확인). (3) 새 통째는 기존 틀의 번역을 따라 독일어 「Griff zum Bearbeiten der Reihe wählen」(배열 = Reihe)·중국어 「选择一个夹点进行编辑」(배열 낱말 없음)로,
  명령행 앞 조각(「… der Anordnung auswählen oder [」·「选择夹点以编辑排列或[」)·영어 앞 조각 「… to Edit the array」(대문자)와 말투가 다르다 — 틀과 조각을 함께 맞추는 일.
  (4) 285차 보고 (2)~(7)은 그대로(옵션 「사이각(A)」·「사이 각도(A)」는 이번에 항목 사이의 각도로 — 이름 열쇠는 그대로). 원어민 검토 없음
- [x] 치수(DIM) 명령 묶음의 번역 대조와 빠진 번역(287차, 285·286차 ARRAY 꼴): DIM 스마트 치수·DIMLINEAR~DIMORDINATE·DIMSTYLE 대화 상자·DIMASSOC 계열·DIMINSPECT·
  DIMEDIT·DIMTEDIT·DIMSPACE·DIMBREAK·DIMJOGLINE·DIMJOGGED·DIMOVERRIDE·치수 그립 메뉴·리본 치수 단추의 보이는 글. (가) 오역을 같은 사전 안의 맞는 번역으로(영어 28·일본어 15·
  중국어 28·독일어 30곳 — 꺾기를 끊기·굽힘·쉼·곡선으로, 끊기를 전화 끊기·치수 기입·분할로, 홈(H)을 도랑·원점·시작점·Pos1로, 기준 치수를 표준 치수로, 독일어 첫 치수보조선을 치수선으로,
  세로좌표를 수직 좌표로, 중국어 다중(M)을 폴리선으로, 치수 스타일 단위·화살촉 분수 Fountain·Brunnen·닫고 채움 关闭填充 등). (나) 네 언어 모두 한국어로 보이던 29 열쇠
  (옵션 목록을 코드로 짜는 DIMLINEAR·DIMALIGNED·스마트 치수 통째 16·앞 조각 5·옵션 꺾기(J)·문자 각도(N)·호 길이(L)·뒤 조각 <다음>·<추가(A)>·<"현재 사용">·
  결과 줄 「새 치수의 도면층 = 현재 사용」·스타일 목록 줄 「{0} (현재)」 — 8475 → 8504). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 287차 절
- [ ] 287차에 보고 두 것 — (1) 독일어 한도(30곳) 밖: 「다시 연관」 Neu bezogen·「치수의 연관 끊기 (DDA)」 Trennbemaßungen·「분산 유형 입력 [」 Streuungstyp·
  「평행 치수 간격 맞추기」 ausrichten·「닫고 채움」 Schließen und füllen·「기울기」 Steigung·「호 길이」 Bogen Länge·「정렬 치수 (DAL)」 동사꼴·「나란하지 않은·나란한 …」 nebeneinander·
  「정렬할 치수 선택:」 ausrichtende·「위 값」 Höchstwert·「고정 길이 치수보조선」 Verlängerungsleitung·치수 스타일 대화 상자 「치수보조선 …」 10곳의 Bemaßungslinie(치수선)·
  「건축 눈금」 Maßstab·「눈금 크기」 Häkchen·「닫힌 공백」 geschlossener Raum·「적분」 Integriert·「문자와 화살표 모두」 Buchstaben·「두 번째 치수보조선 원점 지정 또는 {0} <선택>:」 <select>·
  「피쳐 위치 지정…」 platzieren. (2) 화살촉 「열기」(OPEN)는 파일 열기 단추와 같은 열쇠라 일본어 開く·중국어 打开·독일어 Öffnen(동사)을 고치지 않았다 — 낱말별 열쇠(코드 변경)가 든다
  (「열린 30도」 打开·öffnen도 같은 결). (3) 같은 사전 근거 없음: 일본어 「그라디안」 グラデーション(グラジアン 없음)·영어 「적분」 Integration·네 언어 「앞의 치수 문자」(호 길이 기호를
  문자 앞에)·중국어 「건축 눈금」 施工比例·「눈금 너머로 연장」·「눈금 크기」 网格·「공백 점」 空格点, 영어·독일어 「기울기를 적용할 수 없는 치수…(치수선과 나란한 각은 안 됩니다)」의
  「각」을 각도 치수로 읽은 것. (4) 범위 밖: -DIMSTYLE·QDIM·DIMLIST 팔레트·DIMEX/DIMIM의 번역 대조(빠진 통째 없음만 확인). (5) 동의어 — 둠: 일본어 「현재 사용(.)」 現在使用,
  중국어·일본어 「객체 선택 또는 [연관해제됨(D)]:」 未关联·関連付け解除(옵션은 非关联·関連解除済み), 일본어 정렬 치수 平行寸法 대 整列寸法, 독일어 「계속(C)」 Weiter. 원어민 검토 없음
- [x] 음수를 받는 숫자 칸의 휴대폰 소수 자판(288차, STEP 123차·NC 119차 꼴): `inputmode="decimal"` 소수 자판은 음수 기호를 약속하지 않아 휴대폰·태블릿에서
  음수를 쳐야 하는 칸 43곳 — 관리 대화 상자 19(플롯 간격띄우기·BLOCK 기준점·INSERT 삽입점·축척·각도·ATTDEF 삽입점·회전·EATTEDIT 회전·기울기 각도·선가중치),
  양식 대화 상자 14(부착·가져오기 회전·ARRAYCLASSIC 간격·각도·해치 각도·PLOTSTAMP 간격띄우기), 치수 스타일 6(선가중치 둘·DIMCEN·DIMLFAC·DIMTP·DIMTM),
  문자 편집기·STYLE 기울기 각도·ARCTEXT 문자 간격·호에서 간격띄우기 — 에서 inputmode를 뺐다(type="text" 그대로 — 일반 글 자판). 0보다 큰 값만 받는 칸은 소수 자판 그대로.
  값·검사 그대로. 표는 CHANGELOG 288차 절
- [x] 288차에 보고 둔 것 (1)의 앞 몫 — 음수 DIMGAP 문자 둘레 상자: 498차가 다시 짓는 치수에 상자를 그림(간격은 절댓값, 상자는 문자 상자 + 간격 둘레 선 넷·치수선 특성 —
  Autodesk 도움말 DIMGAP「음수면 치수 문자 둘레에 상자」·문자 탭 「Draw Frame Around Text」, `tests/dim/dimframe498.test.ts`). 고치기 전 셈: 상자 갈래 0·음수 간격이 치수선 끊김에 그대로.
- [ ] 498차에 보고 둔 것 — (가) 치수 스타일 상자에 「문자 주위에 프레임 그리기」 체크 칸이 없다(지금은 DIMGAP 칸에 음수를 쳐야 함 — 칸을 더하면 새 원문·사전 넷).
  (나) 공차(TOLERANCE) 틀은 `render/build.ts`가 날 DIMGAP을 따로 읽는다 — 499차가 셈: 칸 여백은 `edit/annot/tolerance.ts` `max(gap, 0.25 × 문자 높이)`라
  음수가 되지 않는다(이 줄의 옛 글 「여백이 음수」는 틀림). 음수 DIMGAP이면 여백 0.25h — 미터 기본은 절댓값과 같고 인치 기본은 0.045 대 0.09. 공차 틀의 음수 DIMGAP 동작은
  공개 근거를 찾은 뒤. (다) 상자 선 특성(지금 치수선 색·선가중치)은 도움말에 없어 앱 판단.
- [x] 288차에 보고 두 것 (2) — 치수 스타일 각도 정밀도(DIMADEC) 칸이 친 −1(DIMDEC 따름)을 0으로 자르던 것: 499차가 정수 칸에 아래 한도를 두고 그 칸만 −1까지
  받음(음수를 받는 칸이라 소수 자판도 뺌 — Autodesk 도움말 DIMADEC 「−1~8, −1이면 DIMDEC」, `tests/direct/dimadec499.test.ts`). 다른 정수 칸은 0 아래 그대로.
- [ ] 499차에 보고 둔 것 — 치수 스타일 정수 칸에는 윗 한도가 없다(각도 정밀도 9 이상도 그대로 씀 — 재정의 범위 표 `edit/annot/override.ts`는 [−1, 8]).
  칸마다 한도를 그 표에서 받을지는 다른 정수 칸(DIMZIN 비트 값 등) 뜻을 함께 봐야 하는 일.
- [ ] 288차에 보고 두 것(남은 몫) — (1) DIMEXO(음수 뜻의 근거가 저장소에 없음)·DIMGAP은
  소수 자판 그대로 — DIMGAP 음수를 휴대폰 자판으로 칠 길은 실기 확인 거리(498차가 상자를 그리게 됨). (2) 499차가 함(위 줄).
  (3) 실제 휴대폰·태블릿 자판 확인 없음 — 일반 글 자판은 숫자를 치려면 숫자 줄로 바꿔야 할 수 있다(음수를 받는 대가). (4) 명령행·동적 입력·특성 팔레트는 inputmode가 없어
  처음부터 일반 글 자판이다 — 숫자를 받는 특성 칸에 소수·숫자 자판을 둘지는 음수 여부를 칸마다 정해야 하는 다른 일
- [x] 키보드로 누른 단추가 그 누름으로 막히거나 숨을 때 초점이 문서로 빠지는 것(289차, NC 120차 꼴 — WCAG 2.4.3): `ui/dom.ts` `refocusStuck`로 모아
  시작 화면 「모두 지우기」·마지막 줄 ✕ → 「아직 연 문서가 없습니다」 줄, 배치 마법사 「< 뒤로」(첫 쪽) → 「다음 >」, 도면층 상태 관리자 「삭제」 → 「새로 만들기」,
  도면 축척 편집 「위로·아래로 이동」(끝) → 반대쪽 단추·「삭제」(지울 수 없는 축척이 골라짐) → 목록, 주석 객체 축척 「삭제」 → 목록. 막히지 않으면 그대로. 표는 CHANGELOG 289차 절
- [ ] 289차에 보고 두 것 — (1) 상태 막대 뷰포트 축척 동기화 단추는 맞추면 숨어 초점이 문서로 빠진다(축척이 어긋난 뷰포트에서만 보이는 드문 길 — 옮길 자리는 옆 주석 축척 단추).
  (2) 휴대폰 보기 카드 ✕(결과·정보·참조 파일 안내)는 카드를 숨겨 빠진다 — 연 재기 단추 등 카드 종류마다 옮길 자리가 달라 한 꼴로 정하지 못함(NC도 띠 ✕는 남김).
  (3) 시작 화면 열기 실패 안내 ✕와 단추 있는 알림(실행·닫기)은 그것을 연 단추가 없다(실패 뒤·스스로 뜨는 알림) — 옮길 자리의 근거가 없다.
  (4) 리본 「닫기」 등으로 마지막 도면을 닫으면 도면이 있어야 하는 리본 단추가 모두 막힌다 — 시작 화면으로 바뀌는 흐름 전체라 작지 않음. (5) 참조 편집 띠의 저장·버리기는 띠를 숨긴다(명령으로 연 띠).
  (6) 실제 화면 읽기 프로그램·실제 키보드 확인 없음(jsdom 시험 — 초점 자리만, jsdom은 막힘·숨김에 focus fixup을 하지 않아 막힌 단추에 남은 초점으로 실패를 본다)
- [x] 도면층 명령 묶음의 번역 대조와 빠진 번역(290차, 285~287차 꼴): LAYER 팔레트·휴대폰 시트·-LAYER·도면층 필터·도면층 상태 관리자·-LAYERSTATE·LAYOFF~LAYUNISO·LAYERP·
  SETBYLAYER·LAYMCH·LAYDEL·LAYMRG·COPYTOLAYER·LAYWALK·LAYTRANS·리본 도면층 패널의 보이는 글. (가) 오역을 같은 사전 안의 맞는 번역으로(영어 30·일본어 13·중국어 30·독일어 30곳 —
  소거를 Clear·橡皮擦·Klar로, 대치를 Daechi로, 로드(L)를 Rod·Stab으로, 검사(N)를 Prosecutor·Staatsanwalt로, 격리 해제를 quarantine·Quarantäne로, VP를 副总裁·虚拟投影으로,
  매핑을 地图로, 공간을 スペース·Leerzeichen으로, 식을 方程式·Gleichung으로, 특성을 attribute·属性·Attribut로, LAYERP를 Layer transfer로, 중국어 선종류를 行类型으로 옮긴 것 등).
  (나) 네 언어 모두 한국어로 보이던 50 열쇠(-LAYER 옵션 8과 첫 프롬프트, -LAYERSTATE 편집·복원 특성 옵션 7·<종료>·통째 둘, 도면층 상태 이름 프롬프트 앞 조각·뒤 조각·통째 11,
  -LAYER 이름 리스트 7, 그룹 필터 추가·대치 줄, LAYDEL·LAYMRG 고른 도면층 꼬리, 꼬리 글이 한국어로 남던 LAYWALK·상태 편집·LAYTRANS·SETBYLAYER 줄 8 — 8504 → 8554).
  원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 290차 절
- [ ] 290차에 보고 두 것 — (1) -LAYERSTATE 편집(E)의 이름 리스트 프롬프트 `${label}할 도면층의 이름 리스트 입력:`(켜기할·끄기할·동결할·…·상태에서 제거할)·
  `색상·선종류·선가중치·투명도 … 에 대한 도면층의 이름 리스트 입력:` 등 12꼴은 틀 「{0} 도면층의 이름 리스트 입력:」이 앱 낱말을 잡아 네 언어 모두 한국어 — (나) 한도 밖.
  (2) 틀이 앱 낱말을 잡는 줄(286차 보고 (1) 꼴): -LAYER 색 이름(1~7 「빨간색」 등 `layerColorText`)·선가중치 「기본값」이 든 이름 리스트 프롬프트, -LAYER ? 목록의 머리 줄·상태 글(켜기·동결·잠금),
  LAYWALK 「소거할 수 있는 도면층이 없습니다.{0}」의 까닭 글, 필터 정의 칸 이름 「{0} 조건」(aria — 열 이름).
  (3) 공유 열쇠라 고치지 않음: 「닫기(C)」(도면층 상태 관리자 닫기 단추 ↔ PLINE 등 닫기 — 중국어 闭合), 「이전」(리본 LAYERP ↔ UCS — 독일어 Vorheriges Koordinatensystem),
  「설정(S)」(-LAYER 설정 = Set ↔ Settings), 「켜기」 영어 Enable — 낱말별 열쇠(코드 변경)가 든다.
  (4) 다수 번역이 맞지 않아 보임: 독일어 「특성 필터」 Attributfilter(다수 — Eigenschaftenfilter가 맞아 보임 — **291차가 고침**, 7곳), 영어·독일어 -LAYER 조정(Reconcile — 영어 「조정되지 않은」 unreconciled 1곳 대 Adjust 다수,
  새 옵션 조정(E)도 다수 Adjust·Anpassen을 따름), 중국어 「도면층 탐색」 图层搜索(LAYWALK — 같은 사전 근거 없음), 중국어 필터 滤镜(사진 필터) 7곳(필터 반전·삭제·이름·미리보기 등 — 한도 밖 — **291차가 고침**, 过滤器 10곳),
  중국어 「도면층 창(기존)」 已打开(근거 낱말 없음).
  (5) 한도 밖 오역(**291차가 모두 고침** — CHANGELOG 291차 절): 영어 PURGE 쪽 「끝나면 참조되지 않는 블록 정의 소거」 Clear·「블록 {0}을(를) 소거했습니다.」 cleared·「소거할 이름 입력」·「소거할 항목이 없습니다.」 erase,
  영어·독일어 「대치(S)」 Daechi(묶음 밖), 독일어 「격리 끝」 Quarantäne(객체 격리)·「모든 도면층 동결 해제」 tauen·「…동결을 풀었습니다」 getaut·리본 「도면층 목록에서 켜기·동결…」 Frieren·
  COPYTOLAYER 「지정된 기준점 …」 Exit·「도면층 상태 {0}개를 가져왔습니다」 Abgerufene·SETBYLAYER Attribut 둘·「이 웹 버전은 뷰포트 재지정…」 Attribute·「필터 "{0}"과(와) …」 어순,
  중국어 「색상 종속 플롯 스타일 도면에서는 …」(색상 종속 플롯 스타일이 복원되지 않는다로 읽힘)·LAYWALK 안내의 오른쪽 클릭 「선택 유지」·「변환 시작에서 …」 하나 이상·「색상표 색은 …」 真实颜色,
  독일어 LAYWALK 꼬리 없는 상태 줄 「Anzeige von … von … Layern」(꼬리 있는 꼴은 이번에 Zeigt … an).
  (6) 동의어 — 둠: 영어 Unfreeze(Thaw), 일본어 分離·隔離 섞임, 일본어 투명도(TR) 透過性, 중국어 켜기 启用·开启, 일본어 리본 凍結, 독일어 VonLayer. 원어민 검토 없음
- [x] 소거·블록 대치·객체 격리 묶음의 번역 대조와 빠진 번역(291차, 290차 꼴 — 290차 보고 (5)와 (4)의 독일어 특성 필터·중국어 필터): PURGE 대화 상자·-PURGE·리본, BLOCKREPLACE·FILTER 대치(S)·
  BLOCKTOXREF의 소거 자리, ISOLATEOBJECTS·HIDEOBJECTS·UNISOLATEOBJECTS, LAYTHW·COPYTOLAYER·SETBYLAYER·도면층 상태·LAYWALK·LAYTRANS·필터 줄의 보이는 글.
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 16·일본어 15·중국어 30·독일어 30곳 — 소거를 Clear·erase·橡皮擦·Löschen으로, 일본어 소거 제목·프롬프트를 ERASE 이름 削除로(→ 名前削除),
  고립된 데이터를 격리로, 다중선 스타일을 多行·多段线·Mehrzeilig로, 대치(S)를 Daechi로, 격리를 quarantine·Quarantäne로, 블록을 가리키는 참조를 블록 안의 참조로, 독일어 tauen·Frieren·Exit·
  Abgerufene·Attribut·Attributfilter, 중국어 滤镜·一个(둘 이상)·参考号·模块로 옮긴 것 등).
  (나) 네 언어 모두 한국어로 보이던 59 열쇠(-PURGE 확인 물음 2, 명사 10마다 확인 앞 조각·통째·삭제하는 중·삭제되었습니다·참조되지 않은 …이(가) 없습니다 50, BLOCKREPLACE 결과 꼬리 2,
  BLOCKTOXREF 소거 물음 2·결과 꼬리 3 — 8554 → 8613). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 291차 절
- [ ] 291차에 보고 두 것 — (1) -PURGE 커서 옆 문구(동적 입력 — 프롬프트의 「[」 앞)는 틀 「{0} "{1}"을(를) 소거하시겠습니까?」가 명사(블록 등)를 잡아 네 언어 모두 한국어 명사가 남는다
  (명사 10꼴 — (나) 한도 밖; 명령행·기록 줄·휴대폰 카드는 이번에 옮김).
  (2) 틀이 앱 글을 잡는 줄: LAYWALK 「소거할 수 있는 도면층이 없습니다.{0}」의 까닭 꼬리 5꼴(까닭 열쇠의 중국어 擦除(지우기)·「객체가 있는 도면층은 …」 깨진 문장(包含无法擦除对象的图层)·
  「외부 참조 종속 …」 无法删除外部参照图层·독일어 gelöscht는 지금 보이지 않아 그때 함께), SETBYLAYER 「현재 활성 설정: {0}」의 설정 목록(기본 조합만 통째 열쇠).
  (3) BLOCKTOXREF 「외부 참조를 중첩으로 부착하시겠습니까? [」 앞 조각·통째는 열쇠가 없다 — 중첩(overlay)을 중국어 嵌套·독일어 verschachtelt(nested)로 옮긴 물음 열쇠와 공유 열쇠 「중첩」(영어 Overlap·
  중국어 嵌套·독일어 Verschachtelt — 중첩된(nested) 객체와 섞임)·-XREF 통째 중국어 嵌套(O)라 같은 사전에 overlay 근거가 서지 않음
  (**292차가 고침**: 앞 조각·통째 열쇠를 더하고, 「중첩」이 소스에서 모두 overlay 뜻임을 확인해 영어 Overlay·일본어 オーバーレイ로 — 중국어·독일어 overlay 근거는 여전히 없어 「292차에 보고 두 것」).
  (4) 다수·근거가 갈려 두는 것: 독일어 소거 프롬프트·물음·「…소거할 수 없습니다」의 löschen 약 14곳(이번에는 소거(명령행)만 — 290차의 Bereinigen 쪽으로 맞출지, -PURGE 확인 물음 「auf Löschung überprüfen」 포함 — **292차가 고침**, 291차 새 물음 열쇠 넷과 함께 18곳 bereinigen),
  일본어 「…소거할 수 없습니다」·「도면층 {0}개를 소거했습니다」 消去·削除(제목·프롬프트만 名前削除로)와 「소거(P)」(SPLINEDIT 맞춤 데이터 소거와 공유 — 削除(P) 그대로), 중국어 소거 移除·删除 섞임,
  중국어 「도면층 상태 {0}개를 가져왔습니다: {1}」 已导入的图层状态：{0} {1}(수가 목록 앞에), BLOCKTOXREF 기본 줄 중국어 「块参照 {0} 已替换…」(수를 이름으로 — 새 꼬리 열쇠는 바른 꼴),
  중국어 「0 길이 형상(Z)」 形状(형태(SH)와 같은 낱말), 「0 길이 형상 {0}개가 삭제되었습니다.」 영어 0 length features {0}·독일어 Längenmerkmale(수가 이름처럼), 독일어 「동결해제할 도면층의 이름 리스트 입력」 getaut,
  독일어 「다음으로 대치」 ersetzen(동사만), 독일어 「고른 객체만 보이기(UNISOLATEOBJECTS로 끝)」 endet mit.
  (5) 묶음 밖에서 본 것: 중국어 「동기화하려면 뷰포트가 둘 이상 있어야 합니다.」 一个(VPSYNC), 독일어 「요소가 없는 다중선 스타일에 요소 하나를 넣었습니다.」 Polylinienstil·명령문(MLSTYLE).
  (6) 동의어 — 둠: 결과 줄의 delete·削除·删除·gelöscht(AutoCAD 결과 줄 말투), 일본어 격리 끝 隔離終了, 영어 객체 격리 끝 End of object isolation, 독일어 Plot Stil (P) 띄어쓰기, 영어 Zero-length entity (Z). 원어민 검토 없음
- [x] 블록·속성·외부 참조 묶음의 번역 대조와 빠진 번역(292차, 290·291차 꼴 — 291차 보고 (3)·(4)): BLOCK·INSERT·ATTDEF·-ATTEDIT·EATTEDIT·BATTMAN·ATTSYNC·ATTREDEF·ATTIN·ATTOUT·BURST·BCOUNT·
  WBLOCK·동적 블록·XATTACH·IMAGEATTACH·PDFATTACH·XBIND·-XBIND·-XREF·외부 참조 팔레트의 보이는 글. (가) 오역을 같은 사전 안의 맞는 번역으로(영어 30·일본어 22·중국어 30·독일어 30곳 —
  속성을 property·Eigenschaft·プロパティ로, 중첩(overlay)을 Overlap·ネスト·重ね合わせ로, 결합(bind)을 Combine·結合·合并으로, 분해를 Disintegration·拆卸로, 독일어 소거를 löschen으로,
  중국어 참조를 参考文献·고른 객체를 相等对象·다중 삽입을 多行插入·종류를 输入로, 일본어 외부 참조를 リファレンス·PDF 참고를 ノート로 옮긴 것 등).
  (나) 네 언어 모두 한국어로 보이던 51 열쇠(예/아니오 물음 여섯의 앞 조각·통째 12, -WBLOCK 뒤 조각, XATTACH 부착·중첩 줄 2, XBIND·-XBIND 기호 종류 줄 21, 부착 상자·결과 줄 꼬리 10,
  BCOUNT 2, -XREF 결합 꼬리 3 — 8613 → 8664). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 292차 절
- [ ] 292차에 보고 두 것 — (1) 한도 밖 오역: 영어 기준점 Reference point 11곳(BLOCK 대화 상자 기준점·X·Y·Z·화면상에 지정, 「삽입 기준점 지정 또는 [주석(A)]:」·「새 블록의 삽입 기준점 지정:」 insertion reference point,
  WBLOCK 안내 — 277차 시험이 중국어 基点을 근거로 둠 — **293차가 고침**, 「기준점 지정:」·SCALETEXT 앞 조각과 함께 13곳)과 독일어 Referenzpunkt·중국어 参考点 4곳(**293차가 중국어 6곳 고침** — 독일어는 「293차에 보고 두 것」),
  영어 분해 disassembled·Decomposition 5곳(**293차가 고침** — 리본 「분해 (X)」 포함), 영어 「블록 {0}의 참조 {1}개를 동기화했습니다.」·「ATTSYNC 완료: …」
  references in block(블록 안 — 291차가 BLOCKREPLACE에서 고친 꼴), 영어 「동적 블록 특성」 characteristics, 영어 ATTOUT 「Block {0} attributes … as ATTIN」(수를 이름으로), 영어 「외부 파일 {0}개를 연결했습니다.」 attached(연결 = link),
  영어·중국어·독일어 「동작」(BLOCK 대화 상자 Behavior 묶음) Operation·运动·Betrieb(**293차가 고침**), 독일어 속성 Eigenschaft 나머지 약 15곳(가져오기·내보내기·추출·결과 줄 등 — **293차가 14곳 고침**),
  독일어 결합 kombinieren(XBIND 제목·-XREF 통째·결합(B) — **293차가 고침**),
  독일어 「찾은 위치: … {1} jetzt leer」(BATTMAN), 「태그 {0}이(가) 이미 있습니다.」 {0} Tags(수처럼), 「참고: 블록에 없는 태그 열 …」 Beschriftungen, 「핸들 …」 Griff(그립), 「외부 참조 부착」 werden verknüpft,
  중국어 「블록 "{0}"을(를) 다시 정의했습니다 …」 参考 {2}, PDF 「侧面 {1}」·「附有」, -XREF 결합 틀(꼬리 없는 줄 — 중국어 合并为对象·독일어 kombiniert)(**293차가 중국어 셋 고침** — 독일어 틀은 그대로).
  (2) 근거가 서지 않음: 중국어·독일어 중첩(overlay) — 같은 사전의 「중첩」 번역이 모두 嵌套·verschachtelt(nested)뿐이라 새 열쇠도 그 낱말을 따름(291차와 같음). 독일어 -XREF 분리 Trennen 등 detach 낱말.
  (3) 코드 변경이 드는 것: XBIND 「결합됨: {0}.」·외부 참조 팔레트 「참고: {0}의 파일을 찾지 못했습니다 …」의 쉼표 목록(종류 낱말이 섞여 열쇠로 못 덮음), BCOUNT 머리 줄(점 수가 바뀌는 「블록……개수 (…, 중첩 포함)」),
  -INSERT·INSERT 「단위: {0}   변환: {1}」·「블록 단위: {0} · 비율: {1}」의 단위 이름(INSUNITS 20여 개), 외부 참조 팔레트 이름 칸 「파일 (3쪽)」.
  (4) 동의어 — 둠: 중국어 外部参考 24곳(外部参照 129 — 뜻은 통함), 중국어 축척 缩放·比例 섞임, 결과 줄의 일본어 削除·독일어 gelöscht(소거 결과 — 291차와 같음). 원어민 검토 없음
  (742차 덧말: 중국어 축척은 비율 比例·크기 바꾸기 缩放로 가름 — 742차 줄)
- [x] 292차 한도 밖 오역과 문자 묶음의 번역 대조·빠진 번역(293차, 290~292차 꼴 — 292차 보고 (1)): TEXT·DTEXT·MTEXT·문자 편집기·STYLE 대화 상자·-STYLE·TEXTEDIT(DDEDIT)·FIND·
  SCALETEXT·JUSTIFYTEXT·TXT2MTXT·리본 문자 패널의 보이는 글(SPELL은 이 앱에 명령 없음). (가) 오역을 같은 사전 안의 맞는 번역으로(영어 30·일본어 5·중국어 26·독일어 30곳 —
  기준점 Reference point·参考点 → Base point·基点, 분해 Disintegration·disassembled → Explode, BLOCK 「동작」 Operation·运动·Betrieb → Behavior·行为·Verhalten, 독일어 속성 Eigenschaft → Attribut·
  결합 kombinieren → binden, 기호 깨짐, 반대로 Conversely·逆に, 보통 Average, 대소문자 일치 Streichholzschachtel, 자간 Kerspace, 중국어 중간 중심 中点·기울기 각도 坡度角·단일 单行(S) 등).
  (나) 네 언어 모두 한국어로 보이던 39 열쇠(자리맞추기 옵션 11과 옵션 프롬프트 통째 4, TEXT·MTEXT 머리 줄 2, 「폭 지정:」·「새 길이 지정:」, -STYLE 높이 4·예/아니오 물음 8·? 목록 8 — 8664 → 8703).
  원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 293차 절
- [ ] 293차에 보고 두 것 — (1) 한도 밖 오역: 영어 기준점 Reference point 나머지 12곳(MOVE·COPY 「기준점 지정 또는 [변위(D)…]」 둘, ARRAY 「… [키 점(K)] <…>:」 둘·「대체 객체의 기준점 선택 …」,
  「기준점을 두고 복사」, BASE 셋, 「삽입 기준점은」, COPYTOLAYER 「지정된 기준점 …」, 디자인 센터 줄 — **294차가 고침**), 독일어 Referenzpunkt 17곳(291차 시험이 「지정된 기준점 또는 [종료(X)] <종료>:」 Referenzpunkt를 고정 — 고치면 그 시험도
  — **294차가 고침**, Einfügereferenzpunkt 등과 함께 23곳·291차 시험 기대도 Basispunkt로),
  중국어 参考点 나머지 8곳(MOVE·ARRAY·COPYTOLAYER 등 — **294차가 고침**, 지금 사전에 남아 있던 6곳), 영어 분해 나머지(「분해(속성 유지)」·「속성 남기고 분해」·「속성을 문자로 남기고 분해 (BURST)」·「{0}개를 분해해 …」·TXTEXP 둘),
  독일어 속성 Eigenschaft 나머지 약 30곳(전역 속성 편집·속성 표시·편집할 속성 선택 등), 독일어 결합 kombinieren 나머지 약 10곳(XBIND 상자 안내·결과 줄 — 제목·옵션만 binden)
  (독일어 속성·결합은 294차도 독일어 한도(기준점 23 + 해치 7) 밖 — 「294차에 보고 두 것」),
  독일어 「태그·프롬프트·기본값 편집」 쪼개짐·「맨 위 중심 TC」 Top Center(영어)·「모드」 -Modus·「여러 줄 문자 내용이 있는 다중 지시선이 아닙니다.」 mehrzeiliger Text,
  「명령 복구」 Command Recovery·Befehlswiederherstellung, 「높이는 0 이상이어야 합니다.」 영어·독일어 greater than 0(0도 받음), 독일어 「축척 비율 지정 또는 [참조(R)]」 Maßstabsverhältnis·「단일 행」 einreihig.
  (2) 공유 열쇠라 하지 않음: 「다중」(복사·선택 Multiple ↔ QDIM 다중 Staggered — 중국어 多行은 둘 다 틀림), 「열」(표 열 ↔ MTEXT 단), 「주석」(Annotation ↔ Annotative).
  (3) 쓰이지 않게 된 틀: 「{0} 또는 [주석(A)] <{1}>:」(Comment·コメント·Kommentar — 새 통째 둘이 덮음), 「높이: {0} … 생성: {3}」(Create·创建·Erstellen — 새 열쇠 여덟이 덮음)
  (**294차가 지움** — check:i18n·사전 시험은 쓰지 않는 열쇠를 보지 않고, 소스에서 이 꼴을 내는 줄은 새 통째가 모두 덮음). 중국어 「효과」 特效(특수 효과)는 근거 낱말이 없어 둠(새 목록 열쇠는 效果).
  (4) 화면에 보이지 않아 두는 것: 글꼴 이름(굴림 Roll·바탕 Background 등 — 고르기 항목이 translate="no"이거나 값 = 글), 「AaBb123 가나다」(캔버스에 직접), 「pf-셀」(data-field).
  (5) 동의어 — 둠: 영어 폭 비율 Width Ratio·기울기 각도 Tilt angle(사전에 Width factor·Oblique angle 근거 없음), 일본어 정렬(A) 位置合わせ.
  (6) 보지 않은 것: 커서 옆 문구(동적 입력 — 「[」 앞)와 기본값 없는 프롬프트에 친 입력을 붙인 기록 줄(292차 꼴). 원어민 검토 없음
- [x] 293차 한도 밖 기준점 오역과 해치 묶음의 번역 대조·빠진 번역(294차, 290~293차 꼴 — 293차 보고 (1)·(3)): HATCH·GRADIENT(해치 설정·그라데이션 설정 대화 상자, 현재 설정·결과 줄)·
  -HATCH·-BOUNDARY·BOUNDARY·HATCHEDIT·-HATCHEDIT·HATCHGENERATEBOUNDARY·HATCHSETBOUNDARY·HATCHSETORIGIN·HATCHTOBACK·무늬 설명·리본 해치 단추의 보이는 글.
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 30·일본어 11·중국어 30·독일어 30곳 — 기준점 Reference point·Referenzpunkt·参考点 → Base point·Basispunkt·基点,
  「경계를 유지하시겠습니까?」 remain alert·wachsam bleiben(경계심), 영어 경계 border·「Internal Specify a point」, 영역(REGION) Area·面积, 중국어 해치 孵化·이중 双精度浮点数·세 방향 격자 三维网格,
  현재 사용 Currently in use·当前用途, 일본어 ㄱ형강 ㄱヒョンガン·가운데 の真ん中, 독일어 맨 뒤로(B) Zurück·해치 맨 뒤로 Zurück zur Schraffur 등).
  (나) 네 언어 모두 한국어로 보이던 48 열쇠(-HATCH 예/아니오 물음 여덟의 앞 조각·통째 16, 기본값 뒤 조각 「] <현재 사용>:」·「] <없음>:」, HATCH 현재 설정 줄 12, 결과 줄 4, ISO 무늬 설명 14)와
  새 통째가 덮어 쓰이지 않게 된 틀 넷을 지움(8703 → 8747). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 294차 절
- [ ] 294차에 보고 두 것 — (1) 한도 밖 오역: 독일어 속성 Eigenschaft 약 30곳(**295차가 17곳 고침** — 나머지 17곳은 「295차에 보고 두 것」)·결합 kombinieren(bind) 약 12곳(293차 출발점 — **295차가 13곳 고침**), 독일어 경계 Grenze·Rand 나머지(경계 뒤·앞·제거·그리기 경계·그리기 경계(W) Zeichnungsgrenzen·
  새 경계·그리기 순서 통째 Hinter dem Rand·-BOUNDARY 옵션 통째·영역(R) Fläche 등), 독일어 「선 간격 지정」 Zeilenabstand(문자 줄 간격)·「연관(A)」 Assoziieren·연관 Zuordnung 넷·「현재 사용」 Aktuelle Verwendung·「주석(AN)」 Anmerkung,
  영어 「경계 세트」 border set·「내부 점 선택 …」 통째 Set(T)(설정 Settings)·「일반(홀짝)」 General(**295차가 고침** — 경계 모서리·XCLIP·IMAGECLIP 자르기 경계의 border도)·「경계(명령행)」 소문자·「간격(사용자 정의)」 Interval·「십자 표시」 Crosshair·「반전 곡선」 Inversion curve,
  중국어 「맨 앞으로」·「맨 앞으로(F)」·「맨 뒤로(B)」 正面·背面(면 — DRAWORDER 통째와 함께 바꿔야 해 한도 밖 — **295차가 DRAWORDER 통째와 함께 前置·置于底层로 고침**), 「경계 {0}개를 제거했습니다.」·「해치가 아닌 객체 {0}개는 뺐습니다.」 어순.
  (2) 근거가 서지 않음: 영어 「색조」 Hue(tint — 같은 사전에 근거 낱말 없음), 「색상표(CO)」 Color Chart·Color palette·Color Book 섞임(공유 열쇠 — 쓰는 곳이 모두 색상표(color book) 옵션이라 **295차가 영어·일본어·중국어를 Color Book·カラーブック·配色系统로 맞춤**, 독일어는 「295차에 보고 두 것」).
  (3) 코드 변경이 드는 것: -HATCH ? 목록 「이름 - 설명」(하이픈이라 조각으로 나뉘지 않아 무늬 설명 68개가 네 언어 모두 한국어), GRADIENT 현재 설정 줄(그라데이션 이름 9 × 색조·가운데·연관 — 틀이 앱 낱말을 잡음).
  (4) 쓰이지 않는 낱말 열쇠(화면에 나오지 않아 두는 것): ISO 무늬 제목 열둘(「대시 이점선」 Dash Lee Jeom-seon 등 오역 포함 — 이번 ISO 통째 열쇠가 덮음), 「, 연관」(틀이 잡던 글 — 중국어 协会·독일어 Verein).
  (5) 동의어 — 둠: 일본어 연관 関連付け(AutoCAD 일본어판 自動調整), 중국어 섬 岛屿(孤岛), 영어 「섬 검출 여부」·「연관 여부」 말투. 원어민 검토 없음
- [x] 294차 한도 밖 오역과 선종류·선가중치·색·그리기 순서 묶음의 번역 대조·빠진 번역(295차, 290~294차 꼴 — 294차 보고 (1)·(2)): LINETYPE 선종류 관리자·-LINETYPE·LTSCALE·CELTSCALE·
  PSLTSCALE·LWDISPLAY(LWEIGHT)·COLOR·CHPROP 색·선종류·선가중치·DRAWORDER·TEXTTOFRONT·HATCHTOBACK·색 고르기·CDORDER·MKLTYPE·STATUS 현재 색상·선종류·선가중치 줄·리본 고르기의 보이는 글.
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 21·일본어 8·중국어 30·독일어 30곳 — DRAWORDER 통째 Object up·上へ·对象顶部·正面·背面, 중국어 맨 앞으로·맨 뒤로 正面·背面 → 前置·置于底层,
  색상표(color book) Color Chart·カラーパレット·调色板 → Color Book·カラーブック·配色系统, 중국어 선종류 行类型·线条类型 → 线型, MKLTYPE uniform shape·均等な形状, 영어 경계 border·Set(T)·General,
  독일어 결합 kombinieren → binden 13곳·속성 Eigenschaft → Attribut 17곳 등). (나) 네 언어 모두 한국어로 보이던 21 열쇠(-LINETYPE·MKLTYPE 예/아니오 물음의 앞 조각·통째 4,
  결과 줄 4, ? 목록 「(로드됨)」 1, STATUS 현재 색상·선종류·선가중치 줄 12)와 새 통째가 덮어 쓰이지 않게 된 틀 둘을 지움(8747 → 8766). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 295차 절
- [ ] 295차에 보고 두 것 — (1) 한도 밖 오역(독일어 — 출발점 결합 13 + 속성 17로 한도가 참): 속성 Eigenschaft 나머지 17곳(분해(속성 유지)·속성 남기고 분해·「INSERT의 속성 값 입력을 대화상자로」·
  「블록을 넣을 때 속성 값 묻기」·「블록만 표시(이름·속성)」·「, 속성 {0}개」·「속성 정의를 바꿨습니다. …」·「편집을 위한 속성 정의 표시」 둘레 작업 세트 줄·「속성 표시(0 끄기 …)」 등 — **296차가 14곳 고침**,
  「, 속성 {0}개」는 디자인 센터 줄의 틀이 통째로 잡아 쓰이지 않는 열쇠), 경계 Grenze·Rand 나머지
  (경계 뒤·앞·제거·그리기 경계(W) Zeichnungsgrenzen·새 경계·그리기 순서 통째 Hinter dem Rand·-BOUNDARY 옵션 통째·경계 객체 유형 Fläche·경계 수 Grenznummer 등), 이 묶음의 독일어 오역(객체 위로 Up-Objekt·
  객체 아래로 Objekt unten·해치 맨 뒤로 결과 ans Ende(**296차가 고침**)·다른 객체의 맨 뒤로 Rückseite·고른 객체를 놓을 자리·MKLTYPE einheitlicher Form·트루 컬러 Echte Farbe·새 객체의 선종류 축척 skalieren(동사)·
  색상표 Farbpalette·Farbtabelle·Farbkarte·Color Table — 같은 사전의 「색상표(색상 책)」 Farbbuch 근거 — **296차가 13곳 고침**), 294차 나머지(독일어 선 간격 Zeilenabstand·연관(A) Assoziieren·현재 사용·주석(AN) Anmerkung,
  영어 경계(명령행) 소문자·Interval·Crosshair·Inversion curve, 중국어 경계 제거 어순 — **296차가 영어 넷·중국어 어순을 고침**), 중국어 선종류 行类型·线条类型 나머지 다섯(특성 재지정 「선종류 {0}을(를) 찾을 수 없습니다. 먼저 로드하십시오.」·
  RENAME 「선종류 {0}의 이름은 바꿀 수 없습니다.」·DWG 쓰기 경고·MLSTYLE 설명 줄·도면층 필터 도움말 — 중국어 한도 밖 — **296차가 넷 고침**, 도면층 필터 도움말 조각은 통째 열쇠가 있어 쓰이지 않음), 중국어 「로드된 선종류 이름 입력(또는 [?]) <Continuous>:」의 선종류 이름 Continuous 连续,
  영어 「로드된 선종류 이름 입력 또는 [」 Enter name of linetype to load(로드된 — loaded)(**296차가 고침** — Continuous는 넷 모두).
  (2) 공유 열쇠라 하지 않음: 「작성」(-LINETYPE 작성(C) 이름표 ↔ 도면 특성 작성자 Author), 「설정」(-LINETYPE 설정 Set ↔ Settings), 「만들었습니다」(made·gemacht), 「결합」 이름표(NCOPY bind ↔ VPORTS join).
  (3) 코드 변경이 드는 것: CDORDER 결과 줄 「객체 {0}개를 색상 순서({1})로 맨 앞에·맨 뒤에 놓았습니다.」(색 이름 빨강 (1)·색상 30·트루컬러 …이 틀에 잡혀 열쇠로 다 덮지 못함),
  STATUS 나머지 줄(현재 공간·삽입 기준점은·현재 고도·채우기 켜기·끄기·객체 스냅 모드 등 — 대부분 한국어, 틀이 앱 낱말을 잡음).
  (4) 동의어 — 둠: 영어 Line weight·Lineweight 섞임, 일본어 맨 앞으로 一番前へ, 중국어 객체 위로·아래로 对象向上·向下, 중국어 「빨강,초록,파랑 값 입력:」 어순, 「바꿀 것이 없습니다.」 无需替换(DRAWORDER·CDORDER·LAYTRANS).
  (5) 보지 않은 것: 기본값 없는 프롬프트에 친 입력을 붙인 기록 줄(-LINETYPE 옵션·CHPROP 특성·RGB 입력 — 292차 꼴). 원어민 검토 없음
- [x] 295차 한도 밖 오역과 제도 설정·객체 스냅·격자·스냅·극좌표·동적 입력 묶음의 번역 대조·빠진 번역(296차, 290~295차 꼴 — 295차 보고 (1)): GRID·SNAP·DSETTINGS(스냅 및 그리드·극좌표 추적·객체 스냅)·
  OSNAP·-OSNAP·객체 스냅 재지정 메뉴·상태 막대 제도 단추(객체 스냅·격자·스냅·직교·등각·극좌표·추적·동적 입력)와 객체 스냅·증분 각도·등각평면 메뉴·극좌표·객체 스냅 추적 툴팁·OPTIONS 제도 탭·
  제도 변수 설명·휴대폰 스냅 칩·ISODRAFT·ISOPLANE·등각원의 보이는 글(이 앱 DSETTINGS에 동적 입력 탭은 없음).
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 12·일본어 6·중국어 21·독일어 30곳 — 독일어 속성 Eigenschaft·Immobilienverwaltung → Attribut 14, 색상표 → Farbbuch 13, 객체 위로·아래로·해치 맨 뒤로 결과,
  영어 「⋯」 단추 이름 끝 Select·등각 제도 Conformal system·Interval·Crosshair·Inversion curve·to load·소문자 endpoint·node, 일본어 교차점 交差点·<간격띄우기> ギャップオフ·조준창 ピックボックス,
  중국어 간격 偏移量·등각 图标·虚拟交集·四分之一点·ISODRAFT 等距·선종류 行类型·Continuous 连续·결과 줄 어순 등). (나) 네 언어 모두 한국어로 보이던 36 열쇠(상태 막대 객체 스냅 메뉴의 켠 항목 「✓ 끝점」 등 14,
  등각평면 메뉴 3, 객체 스냅 추적 툴팁 15, SNAP 통째 줄의 종횡비 1, -OSNAP <없음> 1, OPTIONS 검사 글 2)와 새 열쇠가 덮어 쓰이지 않게 된 틀 「{0}등각평면 {1}」을 지움(ISODRAFT 명령행 기본값도 함께 풀림 — 8766 → 8801).
  원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 296차 절
- [ ] 296차에 보고 두 것 — (1) 한도 밖 오역(독일어 — 출발점 30으로 한도가 참): 경계 Grenze·Rand 나머지(295차 보고 (1)의 목록), 다른 객체의 맨 뒤로 Rückseite·뒤(B) Rückseite·MKLTYPE einheitlicher Form·
  새 객체의 선종류 축척 skalieren·트루 컬러 Echte Farbe·고른 객체를 놓을 자리(깨진 문장), 294차 나머지(Zeilenabstand·Assoziieren·Aktuelle Verwendung·Anmerkung), 이 묶음의 독일어 오역(스냅 및 그리드 Schnappschüsse·
  등각투영 스냅 Schnappschuss·스냅 Y 간격 einrasten·스냅 켜기·스냅 유형·스냅 모드 Snap(같은 사전 Fang)·증분 각도 Inkrementell Winkel·간격 Intervall·교차점·가상 교차점 Kreuzung(「객체 스냅: 교차점」 Schnittpunkt)·
  중심 Mittelpunkt(중간점과 같은 낱말 — 「객체 스냅: 중심」 Zentrum)·삽입 einfügen·기준점: Bezugspunkt·중간점의 첫·두 번째 점 Mittelpunkt·등각 제도 Konformes System·등각투영 제도 Projektionssystem·제도 탭 Zeichnung).
  (**297차가 고침**: 교차점·가상 교차점 Kreuzung → Schnittpunkt·중심 Mittelpunkt → Zentrum(✓·추적 툴팁 열쇠 함께)·스냅 및 그리드·등각투영 스냅 Schnappschuss → Fang·등각 제도·등각투영 제도·<등각투영 제도 끄기> → Isometrisches Zeichnen·
  기준점: Bezugspunkt → Basispunkt — 나머지는 독일어 한도로 「297차에 보고 두 것」)
  (2) 공유 열쇠라 하지 않음: 「수직」(스냅 수직 perpendicular ↔ 세로 vertical — 상태 막대 객체 스냅 메뉴·툴팁이 네 언어 모두 Vertical 꼴로 보임, 휴대폰 칩은 「수직 발」로 따로 씀 — 스냅 이름을 다른 열쇠로 가르는 코드 변경 —
  297차가 코드로 다시 가름: 「수직」 글 열아홉 자리 가운데 스냅 둘·세로 열일곱이라 그대로 「297차에 보고 두 것」),
  「직교」(ORTHO·ISODRAFT 직교 ↔ GCPERPENDICULAR 직교 구속), 「시작점」(FROM ↔ 시작점), 「대상:」. 새 「✓ 이름」·툴팁 열쇠는 이름 열쇠의 번역을 그대로 따라(켜고 끌 때 이름이 바뀌지 않게) 이름 열쇠를 고치면 함께 고친다(296차 시험이 같음을 봄).
  (3) 시험이 고정한 것: 일본어 「주(M)」 主軸(M)(GRID 주 격자선 — 118차 `tests/i18n-defaults118.test.ts`가 主軸(M)을 고정, 같은 사전 「주 격자선」 主グリッド線 근거).
  (4) 코드 변경이 드는 것: 두 정렬선이 만날 때의 추적 툴팁 「끝점: < 0°, 극좌표: < 90°」(이름 조합 — 쉼표로 이어 열쇠로 다 덮지 못함, 앞 이름만 옮겨짐), 「극좌표: {0} < {1}°」·새 툴팁 열쇠는 각도 단위가 도가 아니면(°가 없으면)
  앞 열쇠가 맞지 않음, 디자인 센터 「…객체 {1}개, 속성 {2}개 · 기준점 …」(틀이 「, 속성 N개」를 잡음), OPTIONS 나머지 검사 글(저장 간격·십자선·확인란·그립·길게 누르기 — 칸 이름을 틀이 잡음).
  (5) 근거가 서지 않음: 영어 연장선 Extension line(같은 사전에서 치수보조선과 같은 낱말 — Extension 근거 없음), 일본어 확인란 크기 チェックボックス(PICKBOX — 선택 탭, 이 묶음 밖).
  (6) 동의어 — 둠: 영어 접점 Point of tangency·가상 교차점 Virtual intersection·Polar coordinate tracking, 일본어 끝점 終点·格子/グリッド·トレース/トラッキング, 중국어 极坐标/极轴·中心/圆心·瞄准窗口/靶框.
  (7) 보지 않은 것: FROM 「<간격띄우기>:」에 친 입력을 붙인 기록 줄(292차 꼴). 원어민 검토 없음
- [x] 296차 한도 밖 오역과 수정(편집) 명령 묶음의 번역 대조·빠진 번역(297차, 290~296차 꼴 — 296차 보고 (1)·(2)): MOVE·COPY·ROTATE·SCALE·MIRROR·OFFSET·OFFSETGAPTYPE·TRIM·EXTEND·BREAK·BREAKATPOINT·
  LENGTHEN·EXPLODE·FILLET·CHAMFER·JOIN·STRETCH·ALIGN·BLEND·COPYM·EXTRIM의 프롬프트·옵션·현재 설정 줄·결과 글과 편집 커널 결과 글.
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 10·일본어 8·중국어 15·독일어 30곳 — 독일어 교차점 Kreuzung·중심 Mittelpunkt·스냅 Schnappschuss·등각 제도 Konformes System·기준점: Bezugspunkt(출발점),
  모깎기 Filet·끊기점 Haltepunkt·간격띄우기 verschoben·원본(S) Ursprung·모따기 거리 Fasenlänge, TRIM·EXTEND 옵션 걸치기 Putting on·着る·悬挑·Anziehen·프로젝트 Projects·项目,
  분해 disassembled·拆卸·模块, EXTRIM 자르기 clip·切り取る·裁剪, 중국어 연장 扩展, ALIGN 근원점 origin·基点·起点 등). (나) 네 언어 모두 한국어로 보이던 60 열쇠(TRIM·EXTEND 프롬프트의 앞 글·옵션·통째,
  예/아니오 물음 셋, OFFSET 통과점·면의 점, 연장 모드, CHAMFER 첫 선, ALIGN 근원점·대상점, COPYM 간격 거리, COPY·ROTATE·OFFSET·FILLET·CHAMFER·BLEND 현재 설정 줄, LENGTHEN 사이각, STRETCH 중복, 블록 펼침 몫 안내)와
  새 열쇠가 덮어 쓰이지 않게 된 틀 11을 지움(8801 → 8850). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 297차 절
- [ ] 297차에 보고 두 것 — (1) 한도 밖 오역(독일어 — 출발점 15 + 묶음 15로 한도가 참): 이 묶음의 독일어 「이 객체는 끊을 수 없습니다.」 geteilt(→ Trennpunkt·Unterbrechen 근거)·「이 객체는 자를 수 없습니다.」 geschnitten·
  「자를 객체가 없습니다.」 Zuschneiden(→ Stutzen), 연장(E)·연장 안 함(N) Erweitern·암시적 모서리 연장 모드 앞 조각·통째 Rand·Erweiterung·aktivieren과 기본값 <Dehnen>(→ 「연장」 Verlängern·「모서리」 Kante), 「모드」 -Modus(하이픈 — 「모드(O)」 Modus),
  JOIN 결과 kombiniert·zusammengefasst(→ 「결합」 Verbinden), 296차 (1) 나머지(스냅 Y 간격 einrasten·스냅 켜기 (F9)·스냅 유형·스냅 모드 Snap(같은 사전 Fang)·증분 각도 Inkrementell Winkel·간격 Intervall, 경계 Grenze·Rand 나머지,
  Rückseite·MKLTYPE einheitlicher Form·skalieren·Echte Farbe·고른 객체를 놓을 자리, 294차 나머지 Zeilenabstand·Assoziieren·Aktuelle Verwendung·Anmerkung).
  (**298차가 고침**: 끊기·자르기 결과 셋(unterbrochen·gestutzt·Stutzen), 연장(E)·연장 안 함(N)·암시적 모서리 연장 모드 앞 조각·통째·「] <연장>:」(Verlängern·Kantenverlängerungsmodus eingeben), 「모드」 Modus,
  JOIN 결과 셋 verbunden, 스냅 Y 간격 Fang-Y-Abstand·증분 각도 Inkrementwinkel·경계 세트 Umgrenzungssatz — 나머지는 독일어 한도로 「298차에 보고 두 것」)
  (2) 코드 변경이 드는 것: 「수직」(297차가 코드로 가름 — 「수직」 글 열아홉 자리 가운데 snap.ts per·osnap-override.ts PER 둘만 직교(perpendicular), 구속·치수·뷰포트 배열·문자 스타일 등 열일곱은 세로(vertical).
  「✓ 수직」·「수직: {0} < {1}」은 스냅에만 쓰이지만 꺼진 메뉴 항목·AutoSnap 이름·재지정 메뉴는 「수직」 열쇠라 둘만 바꾸면 켜고 끌 때 이름이 바뀜 — 스냅 이름 원문을 가르는 소스 변경(예: UI 용어 「수직점」)이 필요),
  296차 (4)의 두 정렬선 툴팁·도 아닌 각도 단위 툴팁·디자인 센터 「, 속성 N개」·OPTIONS 나머지 검사 글.
  (3) 열쇠 한도 밖(빠진 번역): TRIM·EXTEND 현재 설정 줄 「현재 설정: 투영={0}, 모서리={1}, 모드={2}」(틀이 투영 UCS·없음·뷰, 모서리 없음·연장, 모드 빠른 작업·표준을 잡아 한국어 — 통째 열쇠 12개가 듦). (**298차가 고침** — 통째 열쇠 12개, 틀 지움)
  (4) 시험이 고정한 것: 일본어 「주(M)」 主軸(M)(296차 보고 (3) 그대로). (**298차가 고침** — 「주」 主·「주 격자선」 主グリッド線 근거로 主(M), 118차 시험 기대도 함께)
  (5) 동의어 — 둠: 영어 빠른 작업 Quick operation/Quick Action·JOIN 결과 combined, 일본어 끊기점 ブレーク点/切断点/破断点 섞임·곡선 혼합 曲線ミックス, 중국어 통과점 穿透点·지우기(E) 清除·「다중」 多行(292차 보고 공유 열쇠),
  독일어 합계 Total/Gesamt·「뷰」 Anzeigen(뷰 탭 공유)·사이각 Inklusive Winkel(새 LENGTHEN 줄도 같은 낱말을 따름).
  (6) 보지 않은 것: 기본값 없는 프롬프트(TRIM·FILLET 첫 객체 등)에 친 입력을 붙인 기록 줄(292차 꼴), GRIPEDIT·클립보드 명령(COPYCLIP·PASTECLIP — 이 묶음 밖). 원어민 검토 없음
- [x] 297차가 남긴 것과 그리기 명령 묶음의 번역 대조·빠진 번역(298차, 290~297차 꼴 — 297차 보고 (1)·(3)·(4)): LINE·PLINE·CIRCLE·ARC·RECTANG·POLYGON·ELLIPSE·SPLINE·POINT·XLINE·RAY·DONUT·
  DIVIDE·MEASURE·BOUNDARY·REVCLOUD·WIPEOUT·SKETCH·HELIX·3DPOLY·3DFACE·TRACE의 프롬프트·옵션·현재 설정 줄·결과 글.
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 16·일본어 8·중국어 30·독일어 30곳 — 독일어 297차 출발점 15, 반폭 Half width Receive·Erhalten Sie, 차수 Order·差分·排序·Reihenfolge,
  SPLINE 접촉부(접선) contact·接触·Kontakt beenden, 중국어 3점 3分·두께 粗细·타원 사이각(I) 角度·구름형 리비전 云端·도넛 甜甜圈·트레이스 폭 描边, 영어 고도 Altitude·나선 Spiral, 일본어 주(M) 主軸 등).
  (나) 네 언어 모두 한국어로 보이던 58 열쇠(TRIM·EXTEND 현재 설정 줄 12, PLINE 호 반지름·현 길이, SPLINE 접촉부 조각·다음 점 통째·현재 설정, DIVIDE 정렬 물음·세그먼트·결과, BOUNDARY 섬 검출,
  REVCLOUD 첫 프롬프트·현재 설정·방향 반전, WIPEOUT 폴리선 지우기, SKETCH 현재 설정·기록 결과, HELIX 기준·상단 반지름, 3DFACE 넷째 점 뒤 글)와 새 열쇠가 덮어 쓰이지 않게 된 틀 9를 지움(8850 → 8899).
  원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 298차 절
- [ ] 298차에 보고 두 것 — (1) 한도 밖 오역(독일어 — 출발점 15 + 묶음 15로 한도가 참, 중국어 30으로 참): 독일어 스냅 모드·스냅 유형·스냅 켜기 (F9)·<스냅 {0}>·스냅 해상도는 Snap(→ 「스냅 X 간격」 Fang),
  「결합할 수 있는 객체가 없습니다.」 kombiniert(→ verbunden), 경계 Rand 나머지(경계 제거·그리기 경계·경계 뒤·경계 앞·새 경계의 시작점·경계의 폭과 높이), PEDIT 결합 유형 통째 넷 Dehnen(연장(E) 조각은 이제 Verlängern — 기록 줄만 Dehnen),
  구름형 리비전 Cloud-Revision·「…완료했습니다」(→ Revisionswolke), 첫 번째 구석점 지정 Erste Ecke festlegen Punkt(깨짐), 기준 중심점 Referenzmittelpunkt(→ 기준 반지름 Basis), 이등분 Bisektion·이등분(B) Teilung(→ 프롬프트 Halbierung),
  원에 외접 Umkreist, 매듭 [현(C)…] Akkord(→ 「현」 Sehne), 증분 Inkrementell(→ 「증분(I)」 Inkrement), 도넛의 중심 <Ende>, PDMODE 안내(「PDMODE를 SETVAR로」 — 뜻이 거꾸로), 296·294차 나머지(Rückseite·MKLTYPE·skalieren·Echte Farbe 등);
  중국어 호의 사이각 지정 弧角, 삽입할 블록 模块(→ 块), 이등분 二分法(→ 二等分), 회전 수 줄 扭转次数, 매듭 [C 弦(C), 첫 번째 구석점 지정 角点点, PDMODE 안내(뜻이 거꾸로); 영어 광선 Rays.
  (**299차가 고침**: 독일어 스냅 다섯 Fang, 결합할 객체 없음 verbunden, 경계 Rand·Grenze 아홉(경계 뒤·앞·제거·그리기 경계·그리기 경계(W)·새 경계의 시작점·경계의 폭과 높이·그리기 순서 통째·-HATCH 첫 줄 통째 — 같은 프롬프트 조각의 Begrenzung),
  PEDIT 결합 유형 통째 넷 Verlängern, 구름형 리비전·완료 Revisionswolke, PDMODE 안내, 첫 번째 구석점 지정; 중국어 일곱 모두(이등분은 「이등분(B)」 二分 근거로 二分, 매듭은 「현(C)」 弦线(C)); 영어 광선 Ray —
  독일어 나머지(기준 중심점·이등분 둘·원에 외접·매듭 Akkord·증분·도넛 <Ende>·구름형 리비전 쉐이프 등)는 독일어 한도로 「299차에 보고 두 것」)
  (2) 공유 열쇠라 하지 않음: 「사이각」(타원 사이각(I) included angle ↔ ARRAY 원형 사이각(A) 항목 사이 각도 — 286차 시험이 가름; 중국어 키워드 이름 角度는 그대로), 「영역」(RECTANG 영역(A) 넓이 ↔ REGION 객체),
  「치수」(RECTANG 치수(D) 크기 ↔ 치수 객체), 「회전」·「일반」·「수정」·「켜기」·「끝」.
  (3) 코드 변경이 드는 것: RECTANG 「현재 직사각형 모드: {0}」(모따기·고도·모깎기·두께·폭 조각을 빈칸 둘로 이어 틀이 통째로 잡음 — 조각 열쇠는 있으나 쓰이지 않고 조합이 서른하나), 297차 (2)의 「수직」·두 정렬선 툴팁 등.
  (4) 보지 않은 것: 기본값 없는 프롬프트에 친 입력을 붙인 기록 줄·ARC 리본 순서 글(「호의 시작점 또는 [중심(C)] 지정: C」 — 292차 꼴), 등각원(viewtools-iso — 296차 묶음). 원어민 검토 없음
- [x] 298차가 남긴 것과 조회·측정 명령 묶음의 번역 대조·빠진 번역(299차, 290~298차 꼴 — 298차 보고 (1)): DIST·MEASUREGEOM·AREA·MEASUREANGLE·MEASURERADIUS·MASSPROP·ID·LIST·TIME·DBLIST·CAL·QUICKCALC의
  프롬프트·옵션·결과 줄·오류와 휴대폰 보기 결과 카드·리본 측정 단추.
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 5·일본어 9·중국어 20·독일어 30곳 — 298차 출발점 독일어 23·중국어 7·영어 1, 묶음의 나누는 값 分割线·Wert teilen, 거듭제곱 繰り返し二乗·Leistung,
  TIME 작성 Created by·撰写人·Erstellt von, MEASUREGEOM 종료(X) 端点·终点·Ende, 독일어 면적 Bereich, 일본어 ドット·フォント·補償·エンドポイント, 중국어 角度测量单位·表达方式·清除录制 등).
  (나) 네 언어 모두 한국어로 보이던 42 열쇠(MEASUREGEOM 다중 점(M), AREA 면적 추가·빼기 조각과 더하기·빼기 모드 앞 글, DBLIST 빈 도면, QuickCalc 변수 없음, CAL 오류 줄 스물다섯,
  앱 낱말을 끼운 계산식 오류 다섯과 그 CAL 줄)를 더함(8899 → 8941, 지운 틀 없음). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 299차 절
- [ ] 299차에 보고 두 것 — (1) 한도 밖 오역(독일어 — 출발점 23 + 묶음 7로 한도가 참): 기준 중심점 Referenzmittelpunkt(→ 「기준 반지름 지정」 Basis), 이등분 Bisektion·이등분(B) Teilung,
  원에 외접 Umkreist(→ 「원에 내접」 einbeschrieben 꼴), 매듭 매개변수화 통째 Akkord·einheitlich(→ 「현」 Sehne), 증분 Inkrementell(→ 「증분(I)」 Inkrement), 도넛의 중심 <Ende>(→ 「종료」 Beenden),
  「다음 점 지정:」·「각도의 첫 번째 끝점 지정:」 3인칭 Gibt … an(→ 「다음 점 지정 또는 [」 Nächsten Punkt angeben), 「호 또는 원 선택 [거리(D)/…/종료(X)]:」 통째 Ende (X), 「"{0}"이(가) 올바르지 않은 자리에 있습니다.」 Speicherort(저장 위치 — CAL 줄에도 이어짐),
  구름형 리비전 나머지(구름형 리비전 쉐이프 Cloud-Revisionsform·구름형 수정 기호·비교-구름형 리비전·「구름형 리비전(R)」 Wolkenart Revision), 296·294차 나머지(Rückseite·MKLTYPE·skalieren·Echte Farbe 등).
  (**300차가 고침**: 기준 중심점 Basismittelpunkt, 이등분 둘 Halbierung(XLINE 프롬프트 조각), 원에 외접 Umschrieben in einem Kreis, 매듭 통째 Sehne·Gleichmäßig, 증분·LENGTHEN 통째 Inkrement,
  도넛 <Beenden>, 다음 점·각도의 첫 번째 끝점 명령꼴 angeben(두 번째 끝점은 이미 「Geben Sie … an」이라 동의어 — 둠), 호 또는 원 선택 Beenden (X), 자리 오류와 CAL 줄 Position, 구름형 리비전 나머지 넷 Revisionswolke —
  296·294차 나머지는 독일어 한도로 「300차에 보고 두 것」)
  (2) 근거가 서지 않음: 일본어 외적(&) 外側(바깥 — 外積 근거가 같은 사전에 없음; 「외적(&)에는 점이 필요합니다.」 CAL·QuickCalc 오류 줄도 그래서 열쇠를 더하지 않음).
  (3) 공유 열쇠라 하지 않음: 「영역」(REGION 객체 ↔ RECTANG 영역(A) 넓이 — 중국어 区域·面域 섞임), 「기록」(영어 Record — QuickCalc 기록과 다른 기록), 298차의 「사이각」·「치수」.
  (4) 코드 변경이 드는 것: LIST·DBLIST 객체 줄 「{0}  도면층: "{1}"  공간: {2}  핸들 = {3}」(틀이 객체 이름·모형/도면 공간을 잡음), TIME 현재 시간·작성·업데이트(`toLocaleString('ko-KR')` 날짜)와
  총 편집 시간·경과 타이머(「0일 01:02:03」 — 틀이 잡음), CAL 스냅 점 고르기 「>> {0} 선택:」(스냅 이름 열하나 — 「수직」 공유 이름 문제와 함께), 298차 (3)의 RECTANG 현재 직사각형 모드 줄.
  (5) 동의어 — 둠: 중국어 질량 특성 面域/质量特性·회전 반경 旋转半径, 일본어 합집합·차집합·교집합 和·差·交差, 독일어 거리 Abstand/Entfernung·관성 곱 Deviationsmoment, 영어 「각도 = {0}」 소문자 angle·모형 공간 소문자,
  CAL 새 줄이 이어받은 기존 오류 글 말투(영어 「{0} Function requires…」 등).
  (6) 보지 않은 것: 기본값 없는 프롬프트(「두 번째 점 지정 또는 [다중 점(M)]:」·「>> 표현식:」 등)에 친 입력을 붙인 기록 줄(292차 꼴), LIST 특성 줄의 특성 이름(290차 특성 묶음). 원어민 검토 없음
- [x] 299차가 남긴 것과 지시선·표·공차·필드 주석 묶음의 번역 대조·빠진 번역(300차, 290~299차 꼴 — 299차 보고 (1)): LEADER·QLEADER(지시선 설정)·MLEADER·MLEADEREDIT·MLEADERALIGN·MLEADERCOLLECT·
  MLEADERSTYLE(관리자·편집)·TABLE·TABLEDIT·TABLECELL(셀 메뉴·셀 특성)·TABLESTYLE·CTABLESTYLE·TINSERT·TABLEEXPORT·MATCHCELL·TOLERANCE(기하학적 공차 대화 상자)·FIELD·UPDATEFIELD의 프롬프트·옵션·대화 상자 이름표·결과 줄·오류.
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 18·일본어 8·중국어 30·독일어 29곳 — 299차 출발점 독일어 17, 중국어 다중 지시선 多行引线·前导线·引线连接器·第一个角点·换行符·排序·周长符文·面部轮廓,
  독일어 Schneller Anführer·Füllzeichen·Sortierung·Mehrfachleiter·「[ [」 겹침, 영어 30 degree heat·Minimum ingredients·connector·(currently), 일본어 輪郭図·改行 등).
  (나) 네 언어 모두 한국어로 보이던 60 열쇠(MLEADER 순서 옵션·앞 글·통째와 각도 구속 입력, TABLECELL 옵션 열셋·행 높이·열 폭 입력, 표 결과 줄 스물하나, FIELD 자리맞추기 옵션 여덟, MLEADERSTYLE 설명 줄 여섯)를
  더함(8941 → 9001, 지운 틀 없음). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 300차 절
- [ ] 300차에 보고 두 것 — (1) 한도 밖 오역(독일어 — 출발점 17 + 묶음 12로 한도가 참, 중국어 30으로 참): 독일어 296·294차 나머지(트루 컬러 Echte Farbe·Echtfarben 다섯(→ 프롬프트 조각 True Color),
  새 객체의 선종류 축척 skalieren(동사 — 「새 선종류 축척 지정」 Linientypmaßstab), MKLTYPE einheitlicher Form(고른 — ausgewählt), 고른 객체를 놓을 자리(깨진 문장), 다른 객체의 맨 뒤로 Rückseite, 294차 Zeilenabstand·Assoziieren·
  Aktuelle Verwendung·Anmerkung), 3인칭 Gibt … an 나머지(모서리의 첫 번째 끝점·다각형의 중심·등각원의 지름·도넛 지름·세그먼트 폭·문자 기준선 끝점 등), 구름형 수정 기호 (REVCLOUD) 툴팁 Revisionswolkensymbol,
  묶음의 Ⓛ 최소 재료 Mindestzutaten(→ 「Ⓜ 최대 재료」 Maximales Material), 데이텀 Datum(날짜 — 「데이텀 삼각형」 Bezugsdreieck), 30도 열기 Hitze, 끊기 크기 Pausengröße, 첫 번째 행 셀 스타일 어순, 블록 정의 Multileitung,
  위치도 Positionsansicht, 연결선 Verbindung·Anschluss(→ 「지시선 연결선 위치 지정」 Führungslinien-Anbindung — 새 MLEADERSTYLE 설명 줄도 틀의 Anschluss를 따름), 「줄바꿈(W)」 Linie Trennen;
  중국어 통째 기록 줄(옵션 지정 前导符·옵션 입력 引线连接器·분산 <使用间距(Use)>·배치 多行引线·줄바꿈 폭 换行符), 새 스타일 이름 款式, Enter 아래 셀 输入, 테이블 셀 선택 또는 <끝>(꺾쇠 빠짐), 데이텀 식별자 数据,
  작성 날짜 撰写(→ 「만든 날짜」 创建日期), Ⓜ/Ⓛ 재료 素材, 30도 열기 高温, 연결선 자동 포함·거리·간격 连接, 마지막 저장자 时间, 필드 찾음·업데이트 어순, 대소문자 案例, 대칭도·위치도·경사도·직각도 「…度」 빠짐.
  (**301차가 고침**: 중국어 통째 기록 줄 다섯 — 引线·引线基线·<使用当前间距>·多重引线·环绕宽度; 독일어 296·294차 나머지 가운데 트루 컬러 다섯 True Color·현재 사용 둘 Aktuellen verwenden·
  MKLTYPE ausgewählter Form, 294차 연관(A) Assoziativ, UNDO 뒤(B) Zurück; (4)의 표 스타일 편집기 오류 열둘은 새 열쇠로 — 나머지는 「301차에 보고 두 것」)
  (2) 공유 열쇠라 하지 않음: 「평면도」(GD&T 평면도 ↔ 평면도 뷰), 「계속」(대화 상자 단추 ↔ DIM 스마트 계속(C) 연속 치수), 「열기」(화살촉 ↔ 파일 열기 — 287차와 같음),
  「머리글」(중국어 页眉, 「머리글(H)」 标题가 「제목(T)」 标题와 같음 — 같은 사전에 表头 근거 없음).
  (742차 덧말: 「머리글」은 AutoCAD 중국어판 도움말의 表头로 고침 — 742차 줄)
  (3) 근거가 서지 않음: 영어 GD&T 면의 윤곽도 Contour drawing of the face·선의 윤곽도·경사도 Slope(같은 사전에 profile·angularity 낱말 없음), FIELD 날짜 형식 「yyyy년 M월 d일」(형식 그림 — 화면 글은 날짜와 형식을 이어 붙여 이 열쇠가 통째로 쓰이지 않음).
  (4) 열쇠 한도 밖(빠진 번역): TABLECELL 기록 줄(통째 「셀 {0} 옵션 입력 […] <문자 편집>:」), TABLESTYLE 목록 「⁨이름⁩ (사용 중)」, 표 스타일 편집기 오류 열둘(「제목 문자 높이는 0보다 커야 합니다.」 등 — 틀이 제목·머리글·데이터를 잡음)과
  「표 방향: 아래로·위로, 여백 …」 둘, FIELD 자리맞추기 기록 줄(기본값 「<왼쪽 위(TL)>」), MLEADER 통째 넷째(블록의 삽입점 지정 … — 내용 먼저 + 블록 내용).
  (5) 코드 변경이 드는 것: 표 스타일 요약 줄(행 종류·글꼴·높이·정렬·「채우기」 조합), 표 스타일 편집기·공차 대화 상자 접근 이름(「제목 정렬」·「1행 공차 1 지름」 — 틀이 행 종류·「공차 1」을 잡음, 화면에 안 보임),
  명령행 뒤 글 「]:」(번역층이 통째 열쇠 번역의 끝을 따라 독일어 「정렬 입력 […]」 뒤가 「] ein:」, 일본어 「] を入力:」로 보임).
  (6) 동의어 — 둠: 121차 독일어 LEADER 주석⁠ Maßtext(AutoCAD 독일어 LEADER 낱말), 독일어 「Geben Sie … an」 존댓말 명령꼴, 영어 소문자 data·text height·path only, 중국어 图块, 독일어 Mehrfache Führungslinie.
  (7) 보지 않은 것: 기본값 없는 프롬프트에 친 입력을 붙인 기록 줄(292차 꼴), 필드 값(날짜·요일 — 도면 글). 원어민 검토 없음
- [x] 300차가 남긴 것과 배치·출력(레이아웃·플롯) 묶음의 번역 대조·빠진 번역(301차, 290~300차 꼴 — 300차 보고 (1)·(4)): LAYOUT·배치 탭 메뉴·LAYOUTWIZARD·MVSETUP·PAGESETUP(페이지 설정 관리자·대화 상자)·
  PLOT·PREVIEW·PUBLISH·-PLOT·PSETUPIN·VPORTS·MVIEW·MSPACE·PSPACE·CHSPACE·VPLAYER·VPCLIP·PLOTSTAMP·PLOTSTYLE·CONVERTCTB·EXPORTLAYOUT·VPSCALE의 프롬프트·옵션·대화 상자 이름표·결과 줄·오류.
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 16·일본어 20·중국어 30·독일어 30곳 — PLOT 부수 「매수」 Buy·ノット数·采购·Kaufen, VPORTS 셋·넷 セット·设置·Net·网络·Netz,
  독일어 Handlungsstruktur·Grundstücksmitte·Zum Modellieren des Raums·Leerzeichen ändern·Neue Fixierung, 중국어 平面图·剧情预览·论文·装表·修剪·缩放, 용지 방향 Vertical·垂直 → Portrait·纵向, 한계 Limitations·制限·局限,
  300차 출발점 중국어 MLEADER 통째 다섯·독일어 Echte Farbe·Aktuelle Verwendung·Rückseite·Assoziieren·einheitlicher Form 등).
  (나) 네 언어 모두 한국어로 보이던 56 열쇠(-PLOT 예/아니오 물음 앞 조각 아홉, MVSETUP·-PLOT·VPLAYER 명령행 조각 일곱, 페이지 설정 관리자 열, MVSETUP·VPLAYER·CHSPACE·MVIEW 결과 줄 여섯,
  LAYOUTWIZARD 아홉, PSETUPIN·PLOTSTAMP 셋, 300차가 남긴 표 스타일 편집기 오류 열둘)를 더함(9001 → 9057, 지운 틀 없음). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 301차 절
- [ ] 301차에 보고 두 것 — (1) 한도 밖 오역(중국어·독일어 — 30으로 한도가 참): 독일어 다른 객체의 맨 뒤로 Rückseite·새 객체의 선종류 축척 skalieren(동사)·선 간격 지정 Zeilenabstand·VPORTS 구성 입력 [ Konstruktionseingabe(구성 — Konfiguration)·
  뷰 이름 Name anzeigen(「뷰」 자체가 Anzeigen — 보이다)·도면 한계가 없어 … eingezeichnet·한 줄로 플롯 스탬프 darstellen.·타일 뷰포트 Kachelansicht·VPORTS Viewport-… 다섯(→ Ansichtsfenster)·자를 뷰포트 선택 Ansichtsbereich·
  「Gibt … an」 3인칭 나머지·300차 묶음 독일어 나머지(Mindestzutaten·Datum·Hitze·Pausengröße·Multileitung·Positionsansicht·Verbindung·Linie Trennen 등); 중국어 VPORTS 구성 입력 통째 둘 构造·MVSETUP 통째 视口缩放(S)·
  한계(L)·한계(LI)·限值(LI)(→ 界限)·뷰포트 축척 보기·「용지 {0} × {1}을(를) 축척 {2}(으)로 … 한계를 맞췄습니다.」 어순·종이 공간으로 纸张空间(→ 图纸空间)·300차 중국어 나머지(款式·输入·<끝> 꺾쇠·数据·撰写·素材·高温·连接 등);
  일본어·중국어 UNDO 뒤(B) 背面(뒷면 — 독일어는 UNDO 통째 Zurück 근거로 고침, 일본어·중국어 통째도 背面이라 같은 사전 근거 없음).
  (**302차가 고침**: 독일어 Rückseite·skalieren·뷰 이름 Name anzeigen·타일 뷰포트 Kachelansicht 둘·「Gibt … an」 3인칭 나머지 열셋; 중국어 VPORTS 구성 입력 통째 둘·MVSETUP 통째 视口缩放(S)·限值(LI)·
  한계(L)·한계(LI)·뷰포트 축척 보기(·동기화·비율)·용지 … 한계를 맞췄습니다 어순·종이 공간으로(·종이 공간), 300차 나머지 가운데 款式·案例 — 나머지는 「302차에 보고 두 것」)
  (2) 공유 열쇠라 하지 않음: 「가로」·「세로」(용지 방향 가로·세로 ↔ PLOTSTAMP 글 방향 가로·세로 — `filecmds-stamp.ts` 162~163줄), 「범위」(플롯·ZOOM 범위 extents ↔ AutoLISP 「범위」 오류 range — `edit/lisp/text.ts`), 300차의 「평면도」·「계속」·「열기」·「머리글」.
  (3) 근거가 서지 않음: 「밀」(단위 mil — 영어 Wheat·독일어 Weizen(밀 곡식)·중국어 毫米(밀리미터): 같은 사전에 mil 낱말이 없음, 일본어 ミル만 맞음).
  (4) 열쇠 한도 밖(빠진 번역): -PLOT 예/아니오 기록 줄 아홉(통째 「물음 [예(Y)/아니오(N)] <{0}>:」), 플롯 축척 기록 줄(열쇠에 U+2060 둘), 페이지 설정 관리자 설명 줄 「장치: … · 용지: … (…, 가로) · 플롯 스타일: …」(없음·방향 조합 여덟),
  LAYOUTWIZARD 「뷰포트: …, 축척 …」(뷰포트 종류 넷 × 맞춤 × 위치 고르기), PLOTSTYLE 안내 「원래 값: … · 활성 플롯 스타일 테이블: …」(조합 다섯).
  (**302차가 고침**: -PLOT 예/아니오 기록 줄 아홉 — 통째 열쇠 「물음 [예(Y)/아니오(N)] <{0}>:」. 나머지 넷은 「302차에 보고 두 것」)
  (5) 코드 변경이 드는 것: 300차 (5)의 표 스타일 요약 줄·명령행 뒤 글 「]:」 그대로.
  (6) 동의어 — 둠: 일본어 도면 공간 図面空間(ペーパー空間과 반반)·印刷スタイル/プロットスタイル, 영어 「화면 표시」 Screen display, 독일어 Skalierung/Maßstab·「주석(AN)」 Anmerkung(독일어 사전이 주석을 두루 Anmerkung으로 씀). 원어민 검토 없음
  (742차 덧말: 일본어 도면 공간은 ペーパー空間, 플롯 스타일은 印刷スタイル로 맞춤 — 742차 줄)
- [x] 301차가 남긴 것과 뷰·좌표계(화면 보기) 묶음의 번역 대조·빠진 번역(302차, 290~301차 꼴 — 301차 보고 (1)·(4)): ZOOM·ZOOMEXTENTS·ZOOMPREVIOUS·ZOOMIN·ZOOMOUT·PAN·REGEN·REDRAW·VIEWRES·PLAN·
  UCS·UCSICON·UCSMAN·VIEW(뷰 관리자)·-VIEW·VIEWLINK·뷰 탭 탐색·뷰·좌표 패널·줌 바로 가기 메뉴·ISODRAFT 등각원의 프롬프트·옵션·대화 상자 이름표·결과 줄·오류(NAVBAR·DVIEW·VPOINT·VIEWBASE는 이 앱에 없음).
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 10·일본어 5·중국어 30·독일어 30곳 — 확대·축소 ZOOMIN·ZOOMOUT(중국어·독일어 축소가 放大·Vergrößern 「확대」), 초점이동 PAN Focus shift·フォーカス移動·平移焦点·Fokus schwenken,
  ZOOM 제목 Zoom/Pan·범위 줌 Range Zoom, 재생성 再生·Regeneriert sich, UCS 관리자 Administrator·管理员, 독일어 뷰 Anzeigen → Ansicht·이전 Vorheriges Koordinatensystem, 중국어 이전(P) 上一页·열린 도면이 없습니다 无法打开,
  301차 출발점 중국어 VPORTS 줄기·독일어 「Gibt … an」 열셋·Rückseite·Kachelansicht 등). 공유 열쇠 「이전」·「확대」·「축소」·「초점이동」·「뷰」·「구성」은 쓰는 곳을 코드로 갈라 모두 같은 뜻임을 확인하고 고침.
  (나) 네 언어 모두 한국어로 보이던 20 열쇠(-PLOT·VIEWRES 예/아니오 통째와 VIEWRES 앞 조각, ZOOM 뒤 조각 「] <실시간>:」, PLAN 「모형·배치 재생성 중.」, UCS 현재 이름 둘, -VIEW 목록 둘, 뷰 관리자 현재 뷰 둘)를
  더함(9057 → 9077, 지운 틀 없음). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 302차 절
- [ ] 302차에 보고 두 것 — (1) 한도 밖 오역(중국어·독일어 — 30으로 한도가 참): 독일어 묶음 나머지(화면 그리는 중 Zeichenbildschirm·글꼴 받는 중 Empfangsschriftart·뷰 재정의 물음 ändern(→ ersetzen)·휠 안내 「… ziehen Zum」 대문자·
  뷰 이름에 쓸 수 없는 문자 unbrauchbare), 독일어 301차 나머지(VPORTS 구성 입력 [ Konstruktionseingabe·도면 한계가 없어 … eingezeichnet·한 줄로 플롯 스탬프 darstellen.·자를 뷰포트 선택·자를 수 있는 객체 Ansichtsbereich·
  VPORTS Viewport-… 다섯·선 간격 Zeilenabstand·대소문자 Fall·300차 묶음 Mindestzutaten·Datum·Hitze·Pausengröße·Multileitung·Positionsansicht·Verbindung·Linie Trennen); 중국어 화면 그리는 중 绘图屏幕·
  300차 나머지(데이텀 식별자 둘 数据·작성 날짜 撰写·테이블 셀 <끝> 꺾쇠·Enter 아래 셀 输入·연결선 넷 连接·대칭도 등 「…度」 빠짐·필드 어순·UCS 객체(OB) 物体); 일본어·중국어 UNDO 뒤(B) 背面(근거 없음 — 301차와 같음).
  (**303차가 고침**: 독일어 묶음 나머지 다섯 모두와 301차 나머지 가운데 VPORTS 구성 입력 [·한계 없음 eingezeichnet·한 줄 플롯 스탬프·자를 뷰포트 둘 Ansichtsbereich·
  VPORTS Viewport-… 다섯·대소문자 셋 Fall·Ⓛ Mindestzutaten·데이텀 1~3·데이텀 식별자 둘 Datum·끊기 크기 Pausengröße·다중 지시선 Multileitung; 중국어 화면 그리는 중 绘图屏幕·
  300차 나머지 가운데 데이텀 식별자 둘·작성 날짜·<끝> 꺾쇠·Enter 아래 셀·연결선 넷·대칭도·위치도·경사도 「…度」·필드 어순 둘·UCS 객체(OB) — 나머지는 「303차에 보고 두 것」)
  (2) 공유 열쇠라 하지 않음: 「표준」(UCS·PLAN·UCSMAN의 WCS ↔ TRIM·EXTEND 모드 표준 ↔ 제도 설정), 「범위」(ZOOM·플롯 extents ↔ AutoLISP range), 「평면도」(PLAN ↔ GD&T), 「가로·세로」(용지 방향 ↔ PLOTSTAMP 글 방향), 300차의 「계속」·「열기」·「머리글」.
  (3) 근거가 서지 않음: UCS 「표준(W)」·「*표준*」(WCS — 같은 사전에 World·ワールド·世界·Welt 좌표계 낱말이 없음; 「3D 월드 공간」은 다른 원문 낱말), 중국어·독일어 「30도 열기」(화살촉 「열기」가 파일 열기와 공유 — 근거 낱말 없음),
  중국어 Ⓜ/Ⓛ 재료 素材·마지막 저장자 时间(같은 사전에 실체·저장자 낱말 없음), 「밀」(301차와 같음). 소스에 보이는 자리가 없음: 「뷰{0}」(새 뷰 이름 칸의 값 — 입력 칸 값은 번역층이 옮기지 않음).
  (4) 열쇠 한도 밖·보지 않은 것: 301차 (4)의 플롯 축척 기록 줄·페이지 설정 관리자 설명 줄·LAYOUTWIZARD 뷰포트 줄·PLOTSTYLE 안내 줄, 기본값 없는 프롬프트에 친 입력을 붙인 기록 줄(292차 꼴 — 「UCS 이름 입력 또는 [?]: ?」·「저장할 뷰 이름 입력: V1」 등).
  (5) 코드 변경이 드는 것: 300차 (5)의 표 스타일 요약 줄·명령행 뒤 글 「]:」 그대로.
  (6) 동의어 — 둠: 영어 「재생성」 Regeneration·「빠른 줌을 원하십니까?」 Want a quick zoom?(같은 사전의 「Want a …?」 꼴), 일본어 뷰 관리자 ビュー管理, 독일어 ZOOM 범위(E) Bereich, 중국어 「축척」 缩放(SCALE 이름)·팔레트 调色板(사전 전체가 같은 낱말). 원어민 검토 없음
- [x] 리드 결정(독일어 초점이동 PAN = Pan)과 302차가 남긴 것, 파일·저장·도면 정리 묶음의 번역 대조·빠진 번역(303차, 290~302차 꼴 — 302차 보고 (1)): 302차가 독일어 PAN을 Verschieben으로
  고쳐 이동(MOVE)과 이름이 같아진 것을 AutoCAD 독일어판 낱말 Pan으로(초점이동·UNDO 결합 물음·도면층 탐색 안내·MVSETUP 「초점 이동할 점 지정:」 — MOVE는 그대로). 그 뒤 OPEN·CLOSE·SAVEAS(SAVE·DXFOUT)·
  QSAVE·NEW(QNEW)·CLOSEALL·QQUIT·SAVEALL·REVERT·EXPORT·IMPORT·WMFOUT·PNGOUT·SVGOUT·PDFIMPORT·DRAWINGRECOVERY·SAVETIME·RECOVER·AUDIT·UNITS·-UNITS·DWGPROPS·ETRANSMIT(대화 상자·보고서)·RENAME·-RENAME·
  응용프로그램 메뉴·닫기 물음·열기 오류 안내의 프롬프트·옵션·대화 상자 이름표·결과 줄·오류(PURGE·-PURGE는 291차가 봄, DXFIN·QUIT·EXIT·-ETRANSMIT는 이 앱에 없음).
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 18·일본어 15·중국어 30·독일어 30곳 — 감사 AUDIT Thanks·ありがとう·谢谢, DWGPROPS 제목 「{0} 특성」 Trait·特点, -UNITS 목록 건축 Construction·構造·结构·
  분수 噴水·방향 남 M·上午·서 SEO, ETRANSMIT 转账(송금)·일본어 結合(bind) → バインド, 영어 PDF 쪽 Strip·RECOVER Examine 명령꼴, 302차 출발점 독일어 Zeichenbildschirm·Viewport-·Fall·Datum 등·중국어 数据·连接·「…度」 등).
  (나) 네 언어 모두 한국어로 보이던 36 열쇠(저장 확인·-UNITS 예/아니오 앞 조각과 통째, -RENAME 종류별 이전·새 이름 아홉, 배치 이름 바꾸기 결과·오류, 저장 결과 줄 일곱, IMPORT·WMFOUT·QQUIT 결과 줄,
  ETRANSMIT 요약 줄 둘·보고서 설정 줄 여덟, PDFIMPORT 축척 이름표)를 더함(9077 → 9113, 지운 틀 없음). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 303차 절
- [ ] 303차에 보고 두 것 — (1) 한도 밖 오역(중국어·독일어 — 30으로 한도가 참): 독일어 묶음 전부(감사 Danke·「{0} 특성」 Merkmal·-UNITS 1. 과학 Naturwissenschaften·4. 건축 Konstruktion·5. 분수 Fraktion·
  측량 단위 Maßeinheit(→ 「미국 측량 피트」 Vermessung)·방향 남 「M 6 Uhr」·서 West 빠짐·「"{0}"을(를) 넣지 못했습니다」 Eingabe·「지금 화면을 {0}로 저장했습니다」 Speichere(1인칭)·저장 안 함 Nicht gespeichert·
  전송 파일 작성 wird erstellt·추가·고치기 Reparieren·주제(S) Thema(→ 「주제」 Betreff)·하이퍼링크 기준 Referenz·옵션 「파일 저장」 wird gespeichert·예제 도면 열기 wird geöffnet·기존 파일 형식 유지 「… Stand」·
  「= 를 쓸 수 없습니다」 「… Namen.」 남은 조각·RECOVER Untersuchen Sie(명령꼴)·ETRANSMIT Join-Block·Fasst … zusammen·대소문자 전환 Schaltergehäuse(스위치 상자)·이전 {0} 이름 입력 Vorherige(틀 — 이제 종류별 열쇠가 덮음)),
  독일어 302차 나머지(줄바꿈(W) Linie Trennen(→ 「줄바꿈」 Zeilenumbruch)·위치도 Positionsansicht·연결선 넷 Verbindung(→ Anbindung)·해치 「선 간격 지정」 Zeilenabstand(글줄 간격)·X데이텀·「{0}행 데이텀」 Datum·
  뷰포트 동기화·뷰포트 뷰 잠금·활성 모형 공간 뷰포트 Viewport-); 중국어 결합(bind) 组合·合并·连接 다섯(→ 「결합(B)」 绑定)·작성자(A) 撰写人·하이퍼링크 기준(H) 超链接引用·옵션 「파일 저장」 正在保存文件·
  초점 이동할 점 焦点移动(→ 平移)·헤더 감사 「…错误。」·WMFOUT 결과 틀 「另存为 {1} 个对象」(화면·배치 용지 통째 열쇠는 더함)·자동 저장본 안내 保持…功能.
  (**304차가 고침**: 독일어 감사 Danke·「{0} 특성」 Merkmal·-UNITS 1. 과학·4. 건축·5. 분수·측량 단위 둘·방향 남·서·「"{0}"을(를) 넣지 못했습니다」 Eingabe·「지금 화면을 {0}로 저장했습니다」 Speichere·
  저장 안 함·대소문자 전환 Schaltergehäuse·줄바꿈(W) Linie Trennen·위치도 Positionsansicht·X데이텀·「{0}행 데이텀」 둘 Datum; 중국어 결합(bind) 아홉(ETRANSMIT 요약·설정 상자·보고서 줄 둘·메모·안내 — 영어 combined 셋·일본어 結合 넷도)·
  옵션 「파일 저장」·초점 이동할 점·헤더 감사·자동 저장본 안내 — 나머지는 「304차에 보고 두 것」. 중국어 작성자(A) 撰写人은 作者로 바꾸면 통계 「작성」과 같은 이름이 되어 둠(撰写人도 author 뜻), WMFOUT 틀은 통째 열쇠가 덮어 화면에 쓰이지 않음)
  (2) 공유 열쇠라 하지 않음: 「작성」(DWGPROPS 통계 created ↔ 표제란 DRAWN ↔ MVSETUP·-LINETYPE 키워드 작성(C) create — 네 언어 Author·作成者·作者·Autor), 「수정」(DWGPROPS modified ↔ 리본 수정 패널),
  「주석」(DWGPROPS 주석 칸 comments ↔ 주석 annotation), 302차의 「표준」·「범위」·「평면도」·「가로·세로」·「계속」·「열기」·「머리글」.
  (3) 근거가 서지 않음: 그라디안 일본어 グラデーション·중국어 Gradian·「3. 그라디안」 梯度(같은 사전에 gradian 낱말이 영어 Gradian뿐), 영어 DWGPROPS 「주석(C)」 Annotative(같은 사전에 Comments 낱말 없음),
  일본어 주제(S) トピック(件名 낱말 없음), 중국어 직각도 直角(垂直度 근거 없음)·마지막 저장자 时间, 302차의 UCS 「표준」·「밀」·30도 열기.
  (4) 열쇠 한도 밖·보지 않은 것: ETRANSMIT 보고서 파일 줄(「a.dwg    외부 참조 — "…"에 저장된 경로 "…"」 — 종류 이름 꼴의 일반 틀을 더하면 다른 화면이 바뀔 수 있음)·요약 줄의 「, 찾을 수 없음 N」·「, 결합 N」 조합·
  형식을 바꾼 메모 「모든 도면을 … 도면(*.dwg) 형식으로 바꿔 넣었습니다」, CMDDIA 0 저장 손실 줄 열(「… 도면 (*.dwg)(으)로 저장하면 …」·「원래 형식(…)으로 저장하면 남습니다」), IMPORT 꼬리 「옮길 수 없는 객체(… N개)」,
  RENAME 「{0} → {1}: 바꿀 수 없습니다.」, AUDIT 줄 「… 수정 안 함」, VPORTS 「저장할·복원할·삭제할 뷰포트 구성의 이름 입력 또는 [?]:」(틀이 한국어 동사를 잡음), TCASE 기본값 「<문장 대소문자>」(옵션 이름이 아님),
  기본값 없는 프롬프트의 기록 줄(292차 꼴 — -RENAME 「이름을 바꿀 객체 유형 입력 […]: LA」).
  (5) 코드 변경이 드는 것: IMPORT 결과 줄 「… 블록 "{2}"을(를) 재정의습니다.」(한국어 원문이 깨짐 — 원문을 「재정의했습니다」로 고친 뒤 열쇠), ETRANSMIT 보고서 .txt 파일은 번역층 밖(한국어 그대로), 300차 (5) 그대로.
  (6) 동의어 — 둠: 일본어 図面修復管理·중국어 恢复图纸管理器(도면 복구 관리자), 독일어 「Gespeichert {0} im Format …」 어순(틀 말투를 따름), 영어 「5. Fraction」(「분수」 Fractional), 일본어 「…を差し引いた」. 원어민 검토 없음
- [x] 303차가 남긴 것과 특성·선택(특성 팔레트·빠른 선택) 묶음의 번역 대조·빠진 번역(304차, 290~303차 꼴 — 303차 보고 (1)): 특성 팔레트(제목·일반·형상·문자·치수·속성·정보 묶음과 칸)·QUICKPROPERTIES·QPMODE·
  빠른 특성 창·GROUPEDIT·MATCHPROP(특성 설정 대화 상자)·GROUP·UNGROUP·PICKSTYLE·SELECT·QSELECT(신속 선택)·SELECTSIMILAR·FILTER·선택 방식·SELECTIONCYCLING·객체 선택 프롬프트·옵션 › 선택 탭·SSX·GETSEL의
  프롬프트·옵션·대화 상자 이름표·값 목록·결과 줄·오류(LIST는 299차가 봄).
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 29·일본어 15·중국어 30·독일어 30곳 — 종류 이름 메시 Messi·여러 줄(MLINE) 多行文本(MTEXT와 같은 이름)·Mehrzeilig, GROUP 수락 「Accept Enter the number」,
  옵션 › 선택 「확인란 크기」(PICKBOX) Checkbox·复选框·Kontrollkästchen → 「선택 상자 크기(픽셀)」의 낱말, 핸들 控制柄·Griff, 끝 X·델타 X의 X 빠짐, 중국어 고른 객체 相等对象, ETRANSMIT 결합(bind) 셋 언어,
  303차 남은 독일어 Danke·Merkmal·-UNITS 목록·Schaltergehäuse·Datum 등·중국어 正在保存文件·焦点移动 등). 독일어는 303차 남은 것만으로 30을 넘어(37) 278차 규칙대로 뜻이 가장 크게 어긋난 30을 고름.
  (나) 네 언어 모두 한국어로 보이던 60 열쇠(GROUP 목록 「, 선택 불가」·이름 없는 그룹 목록·분해·수락 물음, PICKSTYLE 결과, 특성 팔레트·빠른 특성의 치수 제목 열둘과 개수 붙은 꼴 열둘 — 241·242차 보고 (1),
  같은 종류 여럿의 「종류 (개수)」 스물여덟)를 더함(9113 → 9173, 지운 틀 없음). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 304차 절
- [ ] 304차에 보고 두 것 — (1) 한도 밖 오역(독일어 — 30으로 한도가 참, 중국어 묶음 나머지): 독일어 303차 남은 것(주제(S) Thema(→ 「주제」 Betreff)·「= 를 쓸 수 없습니다」 남은 조각 「Namen.」·
  기존 파일 형식 유지 「… Stand」·RECOVER 「Untersuchen Sie」(명령꼴)·하이퍼링크 기준 셋 Referenz·ETRANSMIT Join-Block·결합한 외부 참조 kombiniert 둘·Fasst … zusammen·연결선 넷 Verbindung·전송 파일 작성·
  옵션 「파일 저장」·예제 도면 열기 「wird …」·해치 「선 간격 지정」 Zeilenabstand·뷰포트 동기화·뷰포트 뷰 잠금·활성 모형 공간 뷰포트 Viewport-), 독일어 묶음(원본 객체 Originalobjekt(→ 「고른 특성만 원본에서…」 Quellobjekt)·
  QPMODE 2 안내 nennen·선택 모드 「Modus auswählen」·선택 미리보기 Vorschauauswahl·선택 설정·그립 설정 (Optionen › Auswählen)·다중지시선 Multi-Führungslinie·되돌릴 선택 Option·경계 수 Grenznummer·
  「{0}개를 선택했습니다…」 previous (P)·「< 보다 작음」 weniger als·세로좌표(X)·(Y) Vertikale Koordinate(→ 「세로좌표(O)」 Ordinate)); 중국어 묶음(그룹 이미 있음 群组·이름 없는 그룹 작성 따옴표·모양 「形状。」·
  「명령이 활성화되어 있을 때(S)」 자리·원본 객체 原始(→ 源对象)·경계 수 数量边界·끝 X·Y·Z 「X 轴结束」·끝 각도 角度结束·필터링된 선택 종료 已关闭·확장 데이터 보기 扩展名·등록된 응용 프로그램 申请·外部参考·
  블록 참조 参考·여러 줄 (ML) 多行文本), 일본어 「다음 핸들」 次のグリップ, 영어·일본어 NCOPY 「중첩 복사」 Copy Overlap·重ね合わせ, 중국어 「같은 핸들」·「새 핸들」 控制柄.
  (**305차가 고침**: 독일어 주제(S) Thema·하이퍼링크 기준 셋 Referenz·Join-Block·결합한 외부 참조 둘 kombiniert·Fasst … zusammen·연결선 넷 Verbindung·전송 파일 작성·옵션 「파일 저장」·예제 도면 열기 「wird …」·
  뷰포트 뷰 잠금 둘·원본 객체 선택 Originalobjekt·선택 모드·선택 설정·그립 설정·되돌릴 선택·경계 수 Grenznummer·previous (P)·< weniger als·RECOVER Untersuchen Sie; 중국어 원본 객체 原始·경계 수·끝 X·Y·Z·끝 각도(통째 프롬프트도)·
  확장 데이터(보기) 扩展名·등록된 응용 프로그램 申请 둘·여러 줄 (ML)·같은 핸들 控制柄·모양 「形状。」·(S) 자리·필터링된 선택 종료; 일본어 다음 핸들; 영어·일본어 NCOPY 중첩 복사 — 나머지는 「305차에 보고 두 것」.
  독일어 세로좌표(X)·(Y)는 304차 치수 제목 넷이 그 낱말로 만든 꼴이라 함께 바꾸면 한도를 넘어 둠. (4)의 「종류 (개수)」 나머지 아홉도 305차가 더함 — 「표 (3)」은 기존 틀 「표 {0}{1}」이 이미 옮김)
  (2) 공유 열쇠라 하지 않음: 「사이 각도」(호 사이각 ↔ 배열 항목 사이 각도 — 중국어 角度·독일어 Winkel zwischen), 「작성」·「작성자」(중국어 — 作者로 맞추면 통계 「작성」과 같은 이름), 303차의 「수정」·「주석」, 302차의 「표준」·「범위」 등.
  (3) 근거가 서지 않음: 일본어·독일어 선종류 생성(PLINEGEN — 같은 사전 PEDIT도 作成·erstellen), 중국어 단축 반지름 小径·델타 X 德尔塔, 「표현 블록」(네 언어 Annotation·ラベル·表达式·Ausdruck — 같은 사전에 맞는 낱말 없음),
  303차의 그라디안·「주석(C)」·주제(S) トピック·직각도 直角·마지막 저장자.
  (4) 열쇠 한도 밖·보지 않은 것: FILTER 목록 줄(「객체 = 선」·「선종류 축척 > 1」 — 종류 이름·특성 이름이 틀 자리, 특성 열아홉 × 연산자 조합), 종류 + 개수 나머지 일곱(트레이스·모양·메시·본체·OLE 객체·PDF/DWF/DGN 언더레이),
  「선택 미리보기(1 명령 중, 2 명령 없을 때)」 SELECTIONPREVIEW 설명(네 언어 뜻이 깨짐 — 시스템 변수 설명, 묶음 밖), 기본값 없는 프롬프트의 기록 줄(292차 꼴 — 「그룹 이름 입력 또는 [?]: A1」 등), 303차 (4) 그대로.
  (5) 코드 변경이 드는 것: 303차 (5) 그대로.
  (6) 동의어 — 둠: 중국어 群组(组)·撰写人(作者), 일본어 クローズ（閉じる）(닫힘), 독일어 「Schließen Sie die Schnelleigenschaften」(빠른 특성 닫기 — 명령꼴), 독일어 「수락(A)」 Übernehmen ↔ 통째 물음의 Akzeptieren. 원어민 검토 없음
- [x] 304차가 남긴 것과 옵션 대화 상자·상태 막대 묶음의 번역 대조·빠진 번역(305차, 290~304차 꼴 — 304차 보고 (1)·(4)): 옵션(열기 및 저장·화면표시·선택·제도·사용자 기본 설정 탭과 정수 검사 오류)·
  상태 막대(켜고 끄기 단추 풍선·등각투영 메뉴·VPMAX 풍선·공간·단위·선택 수)·주석 축척 항목·켬/끔 알림·대화 상자 공통의 이름표·값·풍선·오류(304차 선택 탭 PICKBOX 줄과 295·296차 열쇠는 건너뜀).
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 5·일본어 5·중국어 30·독일어 28곳 — 상태 막대 ORTHO Orthogonal·선택 수 명령꼴 Select {0}·Wählen Sie {0}, 오른쪽 클릭 기본 모드 Basic·基本,
  중국어 주석 축척 标注(치수) 일곱·조준창 瞄准窗口·열기 및 저장 并·숫자 号码, 시작 화면 새로 그리기 再描画(= 다시 그리기)·绘制新图层, NCOPY Overlap·重ね合わせ, 연결선 Connecting line·Verbindung,
  304차 남은 독일어 Thema·Referenz·Join-Block·kombiniert·진행 꼴 단추 이름·Grenznummer 등·중국어 原始·扩展名·申请·控制柄 등·일본어 次のグリップ). 독일어는 304차 남은 것만으로 30을 넘어 278차 규칙대로 고름.
  (나) 네 언어 모두 한국어로 보이던 18 열쇠(옵션 정수 오류 다섯, 잠긴 뷰포트의 주석 축척 풍선, 최대화 중 VPMAX 풍선 셋, 같은 종류 여럿 제목 아홉 — 304차 보고 (4))를 더함(9173 → 9191, 지운 틀 없음).
  원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 305차 절
- [ ] 305차에 보고 두 것 — (1) 한도 밖 오역(독일어 — 30으로 한도가 참): 독일어 304차 남은 것(세로좌표(X)·(Y) Vertikale Koordinate(→ 「세로좌표(O)」 Ordinate — 304차가 더한 치수 제목 「치수 (세로좌표(X))」·「… ({0})」 넷이
  그 낱말로 만든 꼴이라 여섯 열쇠를 함께, i18n-select304 시험이 그 꼴을 봄)·기존 파일 형식 유지 「… Stand」·「= 를 쓸 수 없습니다」 「Namen.」·QPMODE 2 안내 nennen·선택 미리보기 Vorschauauswahl·
  뷰포트 동기화·활성 모형 공간 뷰포트 Viewport-·고정 연결선 거리 Verbindungsabstand·다중지시선 Multi-Führungslinie(같은 사전 「다중 지시선」 Multileader — **742차가 Multi-Führungslinie로 맞춤**)), 독일어 묶음(시작 화면 새로 그리기 Neu zeichnen = REDRAW 「다시 그리기」·
  기본 모드 Basismodus(→ 「기본값」 Standard)·주석 축척 풍선 Anmerkung ↔ 「주석 축척」 Beschriftungsmaßstab(뷰포트 주석 축척·주석 객체 표시 — 305차 잠긴 뷰포트 열쇠도 지금 낱말을 따름)·「DWG R2.6~R2018 열기, R2000~R2018 저장」 Öffnen Sie(명령꼴)),
  중국어 기본 모드 基本模式(→ 「기본값」 默认)·주석 축척 실패 줄 둘 标注比例尺(「주석 축척 자체 기록 바꾸기 실패」·「주석 축척 처리 실패」)·이름 없는 그룹 작성 따옴표·새 핸들·새 핸들 없음 控制柄(쓰는 곳 미확인).
  (**306차가 고침**: 독일어 세로좌표(X)·(Y)와 304차 치수 제목 넷(「세로좌표」 홀로도 — 영어도 Vertical coordinate였음), 독일어 기본 모드 Basismodus; 중국어 기본 모드 基本模式·주석 축척 실패 줄(셋 — 「주석 축척 맞추기 실패」도)·
  새 핸들·새 핸들 없음(audit·annoscale-core에서 씀)과 「핸들 {0}{1}에 해당하는 블록 참조…」 控制柄, 확장 간격띄우기·확장 자료 크기 扩展名, 「{0} 적용」 申请 — 나머지는 「306차에 보고 두 것」.
  305차 (4)의 「종류 (개수)」는 305차가 아홉을 더해 남은 것 없음(속성·표는 기존 틀이 옮김))
  (2) 공유 열쇠라 하지 않음: 「원본 객체」 홀로·「원본 객체(S)」(MATCHPROP ↔ ARRAY 원본), 「{0}직교(끄기)」(등각투영 메뉴 — ISODRAFT 「직교(O)」 Orthogonal을 따름), 304차의 「사이 각도」·「작성(자)」.
  (3) 근거가 서지 않음: 독일어 제도·제도 설정 Zeichnung(같은 사전에 Entwurf 낱말 없음)·해치 「선 간격 지정」 Zeilenabstand, 중국어 특성 팔레트 属性面板(같은 사전 「특성」도 属性)·시간에 민감한 오른쪽 클릭 限时·언더레이 底衬·底图·底垫 섞임,
  일본어 「격자」 홀로 格子(쓰는 곳 미확인), 「비율 축척 백분율」(같은 사전에 Percentages 낱말 없음), 304차 (3) 그대로.
  (4) 열쇠 한도 밖·보지 않은 것: FILTER 목록 줄(「객체 = 선」·「선종류 축척 > 1」 — 특성 열아홉 × 연산자·객체 = 종류 마흔 × 둘: 열쇠 100 넘음), 양식 오류 「{이름표}: 숫자를 입력하십시오.」(`ui/dom.ts` — 양식마다 이름표가 틀 자리),
  도면 정보 형식 줄 「DXF AC1015 이진」(틀 {2}에 「 이진」), 기본값 없는 프롬프트의 기록 줄(292차 꼴), 304차 (4)의 SELECTIONPREVIEW 설명.
  (5) 코드 변경이 드는 것: 303차 (5) 그대로.
  (6) 동의어 — 둠: 독일어 「Lange Druckzeit」(길게 누르는 시간)·「Lesezeit」(읽기 시간), 영어 「Ratio Scale Percentage」·「Supported Scope」. 원어민 검토 없음
- [x] 305차가 남긴 것과 리본(탭·패널·단추 이름·풍선) 묶음의 번역 대조·빠진 번역(306차, 290~305차 꼴 — 305차 보고 (1)·(4)): 리본 정의(`app/ui/shell.ts` RIBBON — 탭 아홉·패널 35 제목·단추 이름·풍선·펼침 메뉴 항목)와
  리본 UI(리본 펼치기·접힌 패널 팝업·고르기 상자·도면 탭)의 보이는 글(앞 차수가 본 글은 건너뜀 — 열쇠 379를 네 언어 대조).
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 24·일본어 8·중국어 30·독일어 30곳 — 부착 Attachment·付·Anhang, 분해 Decomposition·拆卸·Zerfall, 속성 properties, 구속 Restraint·Rückhaltestange,
  고정 已修复·Behoben, 정렬 (AL) 排序·Sortieren, 다중선 Mehrzeilig, 참조 参考文献, REFEDIT 反射, 비교 닫기 紧密比较·Genauer Vergleich, RSCRIPT 重写·neu schreiben, 옛 지시선 领导层文件夹, 「{0} 닫기」·「{0} 패널 펼치기」 영어 어순,
  305차 남은 독일어 세로좌표 일곱·중국어 扩展名·申请·控制柄·基本模式·标注比例尺). 중국어·독일어는 30에서 한도가 참.
  (나) 네 언어 모두 한국어로 보이던 리본 펼침 메뉴 끝 항목 「단추 이름 (명령)」 8 열쇠를 더함(9191 → 9199, 지운 틀 없음). 접힌 패널 단추는 ui-copy 번역층이 패널 이름까지 옮겨 빠진 번역이 아님.
  원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 306차 절
- [ ] 306차에 보고 두 것 — (1) 한도 밖 오역(중국어·독일어 — 30으로 한도가 참): 중국어 外部参考(→ 外部参照 다수 — 「{0} (외부 참조)」·「"{0}" 외부 참조: {1}」 등 13)·참조 수 {0}·참조 이름 경로 参考文献(→ 「참조 이름」 参照名称)·
  「분해할 문자…」 拆卸(→ 分解)·도넛 (DO) 甜甜圈(→ 「도넛」 圆环)·「그리기 경계의 호…」 拱形(→ 圆弧)·외부 참조 비교 「正在比较」(진행 꼴)·DWG 부착 图纸附件·PDF 부착 附上·구름형 리비전 켜기·표시 云端(클라우드)·「구름형 리비전(R)」 云类型·
  「비교-구름형 리비전」 云版本(→ 「구름형 리비전」 云状修订)·행·열로 배열한 블록 참조 「引用…」·「{0} 닫기」 「{0} 关闭」·「{0} 패널 펼치기」 「{0} 展开面板」 어순·이름 없는 그룹 작성 따옴표;
  독일어 「{0} 닫기」 「{0} Schließen」·「{0} 패널 펼치기」 어순·DDA Trennbemaßungen(→ 「연관 해제」 Zuordnung aufheben)·XB integrieren(→ 「결합(B)」 Binden)·비교 결과를 새 도면으로 「… vergleichen」·외부 참조 비교 끝내기 beendet·
  정렬 치수 (DAL) 「Bemaßung (DAL) ausrichten」·305차 (1)의 독일어 남은 것 그대로(… Stand·Namen.·nennen·Vorschauauswahl·뷰포트 동기화·Viewport-·Verbindungsabstand·Multi-Führungslinie·새로 그리기 Neu zeichnen·주석 축척 풍선 Anmerkung·Öffnen Sie).
  (**307차가 고침**: 중국어 외부 참조 비교 正在比较·DWG 부착·PDF 부착·구름형 리비전 넷 云端·云类型·云版本·행·열로 배열한 블록 참조 引用·「{0} 닫기」·「{0} 패널 펼치기」 어순·이름 없는 그룹 따옴표·참조 수·참조 이름 경로 参考文献·
  「분해할 문자…」 拆卸·도넛 (DO) 甜甜圈·「그리기 경계의 호…」 拱形; 독일어 「{0} 닫기」·「{0} 패널 펼치기」·DDA·XB·비교 결과를 새 도면으로·정렬 치수 (DAL)와 305차 남은 것 가운데 Namen.·nennen·Vorschauauswahl·Viewport-·Verbindungsabstand·새로 그리기 Neu zeichnen —
  나머지(중국어 外部参考 22 열쇠, 독일어 외부 참조 비교 끝내기 beendet·… Stand·다중 지시선·Anmerkung·Öffnen Sie)는 「307차에 보고 두 것」)
  (2) 공유 열쇠라 하지 않음: 「동일」(구속 EQUAL ↔ 도면층 상태 표 머리 ↔ DIM 옵션 — 영어 Same·독일어 Das Gleiche), 「일치」(구속 COINCIDENT ↔ 치수 검사 표 머리 — 중국어 匹配·독일어 Übereinstimmung),
  「홈」(리본 탭 ↔ 문자 정렬 옵션 — 중국어 首页·독일어 Startseite), 「개수」(COUNT·추출·배열 등 아홉 곳), 독일어 「정리」 패널 Organisieren(Bereinigen이면 같은 패널 「소거」 Bereinigen과 같은 이름 — 다른 낱말 근거 없음), 305차 (2) 그대로.
  (3) 근거가 서지 않음: 「관리」 탭 영어·독일어 Management(같은 사전에 Manage 낱말 없음), 일본어 「그리기」 패널 描画, 「김규태 포트폴리오로 돌아가기」 세 언어 어순(이름 꼴), 중국어 「해치 (H)」 填充(= 「채우기」 FILL — 같은 사전 다수가 填充), 305차 (3) 그대로.
  (4) 열쇠 한도 밖·보지 않은 것: 305차 (4) 그대로.
  (5) 코드 변경이 드는 것: 303차 (5) 그대로.
  (6) 동의어 — 둠: 독일어 「여러 줄로(변환)」 Mehrzeilig(여러 줄 문자 뜻으로 맞음)·중국어 多行, 독일어 「배열」 Anordnung ↔ 「배열 (AR)」 Array 섞임. 원어민 검토 없음
- [x] 306차가 남긴 것과 파라메트릭 구속 묶음의 번역 대조·빠진 번역(307차, 290~306차 꼴 — 306차 보고 (1)): GEOMCONSTRAINT·기하 구속 12종·AUTOCONSTRAIN 설정·DIMCONSTRAINT·치수 구속 7종·DELCONSTRAINT·CONSTRAINTBAR·DCDISPLAY·
  PARAMETERS 매개변수 관리자·AutoCAD 구속 안내(`app/constraints*.ts`·`edit/constraint/*`)의 보이는 글(앞 차수가 본 글은 건너뜀 — 열쇠 140을 네 언어 대조).
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 5·일본어 6·중국어 30·독일어 30곳 — 구속 Restraint·Zurückhaltung·Randbedingungen·Fixierungspunkt, 일치 구속 匹配·Übereinstimmung, 첫 번째(객체) 箭头·Knoten,
  식 Formel·Gleichungen·除号 (^), 대칭 선 鏡像線, 필요합니다 绘制·添加, 「{0}개」 어순, 306차 남은 중국어 16·독일어 15). 중국어·독일어는 30에서 한도가 참.
  (나) 네 언어 모두 한국어로 보이던(또는 명령 제목이 공유 낱말을 끼우던) 51 열쇠 — GEOMCONSTRAINT 옵션 여덟·통째, 자동 구속 설정 칸 아홉, 명령 제목 열둘, 매개변수 관리자 유형 칸 여섯·오류 줄 열하나,
  AutoCAD 구속 안내 넷 — 를 더함(9199 → 9250, 지운 틀 없음). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 307차 절
- [ ] 307차에 보고 두 것 — (1) 한도 밖 오역(중국어·독일어 — 30으로 한도가 참): 중국어 外部参考(→ 外部参照 다수 140 — 「{0} (외부 참조)」·「"{0}" 외부 참조: {1}」·「외부 참조(X)」 등 22 열쇠, 한 낱말 묶음이라 한꺼번에 — **308차가 고침**: 리드 결정으로 22 열쇠 모두 外部参照)·
  구속 묶음 나머지(「구속 그룹 {0}개는 읽지 못해…」 「{0} 无法读取」 어순·「옮기지 못한 구속 {0}개…」 어순·이름 겹칩니다 重叠·식이 올바르지 않습니다 公式·같은 종류의 객체 목록 깨짐·「점과 점 또는 점과 객체…」 输入·物体·
  「옵션으로 치수 구속조건을 만드십시오」 您可以选择·「원본 그대로 저장됩니다」 已(때)·폼 表单·形状(→ 「구속조건 폼」 形式)·치수선 위치 지정 放置);
  독일어 외부 참조 비교 끝내기 beendet·「DWG R2.6~R2018 열기…」 셋 Öffnen Sie(명령꼴)·다중 지시선 Multi-Führungslinie 무리(→ 「다중 지시선」 Multileader)·주석 축척 Anmerkung 무리(→ Beschriftungsmaßstab)·
  「옮기지 못한 구속」 Unveränderte·「옵션으로」 optional·305차 (1)의 「… Stand」.
  (2) 공유 열쇠라 하지 않음: 「일치」·「동일」(홀로 — 306차 (2) 그대로), 「정렬」(홀로 — 매개변수 관리자 유형 칸 ↔ 문자 정렬 등), 「수직(V)」(일본어·중국어 垂直 — AutoCAD 일본어·중국어판은 직교 구속이 垂直·수직 구속이 鉛直·竖直라
  307차 「직교(P)」는 直交·正交로 둠).
  (3) 근거가 서지 않음: 독일어 과도하게 구속 Überbeanspruchung(같은 사전에 überbestimmt 꼴 낱말 없음), 영어·독일어 「{0} 적용」 applied·angewendet(설정 칸의 상태꼴 — 동의어로 둠), 306차 (3) 그대로.
  (4) 열쇠 한도 밖·보지 않은 것: AutoCAD 구속 안내의 여러 문장 이은 줄(`store.ts`가 문장 셋까지 ' '로 이어 한 줄 — 조합 열쇠가 열을 넘음)과 「옮기지 못한…」·「구속 그룹 {0}개는 읽지 못해…」 홀로 줄(지금 번역이 어순·뜻이 틀려 틀에 옮기지 않음),
  매개변수 식의 계산기 오류(「식이 올바르지 않습니다: {0}」의 {0} — CAL 묶음), 305차 (4) 그대로.
  (5) 코드 변경이 드는 것: 303차 (5) 그대로.
  (6) 동의어 — 둠: 독일어 구속 Einschränkung·Beschränkung·Abhängigkeit(AutoCAD 독일어판 낱말)·Constraint 섞임, 일본어 「정렬」 치수 平行(AutoCAD 일본어판 평행 치수). 원어민 검토 없음
  (**308차가 고침**: 독일어 구속의 Einschränkung·Constraint를 리드 결정으로 Abhängigkeit로 — Beschränkung 무리는 「308차에 보고 두 것」)
- [x] 한 사전 안에서 갈린 CAD 낱말 통일(308차, 리드 결정 둘 — WCAG 3.2.4 같은 것을 같은 이름으로): 독일어 — 원문에 「구속」이 든 열쇠의 Einschränkung(49 열쇠 51곳)·Constraint(2 열쇠 3곳)를
  AutoCAD 독일어판 낱말 Abhängigkeit로(같은 사전 40곳 근거, 구속 막대는 안내 글의 Abhängigkeitsleiste로) 51 열쇠, 중국어 — 원문에 「외부 참조」가 든 열쇠의 外部参考 22곳을 外部参照로(같은 사전 153곳 근거) 22 열쇠.
  원문에 구속이 없는 Einschränkung·QLEADER 지시선 각도 구속 「0 = 구속 없음」·「참조」 단독 参考는 그대로. 열쇠 수 그대로(9250). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 308차 절
  (742차 덧말: 「참조」 단독도 参照로 — 742차 줄, 그 시험에 핵심 낱말 표를 더함)
- [ ] 308차에 보고 두 것 — (1) 독일어 구속의 셋째 갈래 Beschränkung 17 열쇠(리드 결정이 이름을 대지 않아 두었음 — 같은 규칙으로 할지 리드 결정 필요): 치수 구속 무리 Bemaßungsbeschränkung(치수 구속조건·선형·수평·수직·정렬·각도 치수 구속·
  만들지 않음·과도하게 구속·「치수 구속·사용자 매개변수 (PAR)」)·「동적 치수 구속 표시·숨기기」 Maßbeschränkungen·각도 구속점 둘 Winkelbeschränkungspunkt·「스플라인 위의 점 구속조건…」 Punktbeschränkungen·「참조 구속조건 만들기」 Referenzbeschränkung,
  QLEADER 지시선 각도 구속 입력 셋 Winkelbeschränkung(300차 시험이 고정)과 같은 흐름의 「0 = 구속 없음」 keine Einschränkungen(파라메트릭 구속이 아니라 세그먼트 각 제한 — 같은 흐름을 한 낱말로 함께).
  그래서 독일어 치수 구속 이름이 아직 「Abhängigkeit der Radiusbemaßung」·「Lineare Bemaßungsabhängigkeiten」 ↔ 「Horizontale Bemaßungsbeschränkung」으로 갈린다.
  (2) 통일만 한 차수라 307차 보고 (1)~(5)의 나머지 오역(중국어 구속 묶음 나머지, 독일어 Überbeanspruchung·optional·Unveränderte·다중 지시선·주석 축척 무리 등)은 그대로. 원어민 검토 없음
  (**309차가 고침**: (1)의 파라메트릭 구속 14 열쇠를 리드 결정으로 Abhängigkeit로 — 동적 치수 구속도 Bemaßungsabhängigkeiten. QLEADER 지시선 각도 구속 셋과 「0 = 구속 없음」은 리드 결정대로 그대로)
- [x] 독일어 파라메트릭 구속 통일과 이미지·PDF 언더레이·도면 비교·계산기 묶음의 번역 대조·빠진 번역(309차, 290~308차 꼴 — 308차 보고 (1)): 리드 결정으로 독일어 Beschränkung 가운데
  파라메트릭 구속 14 열쇠(치수 구속 무리·각도 구속점·점 구속·참조 구속)를 Abhängigkeit로(QLEADER 각도 구속 셋·LIMITS 한계는 그대로).
  IMAGECLIP·IMAGEADJUST·IMAGEQUALITY·TRANSPARENCY·PDFADJUST·PDFLAYERS·IMAGEFRAME·COMPARE·-COMPARE·XCOMPARE·QUICKCALC 대화 상자의 보이는 글(앞 차수가 본 글은 건너뜀)을 네 언어 대조.
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 15·독일어 28·일본어 18·중국어 30 — 흐리기 fade의 Blur·Weichzeichnen·ぼかし·模糊, 대비 comparison, 단색 Solid·实心, 높음 Height,
  CLIP 切り取る·Ausschneiden·修剪, 비교의 핸들 Griff·手柄·맞추기 fit·拟合·저장한 사람 Speichern bis, 외부 참조 비교 요약의 뜻이 거꾸로 된 「없음」 등). 중국어는 30에서 한도가 참.
  (나) 네 언어 모두 한국어로 보이던 25 열쇠 — -COMPARE 설정 조각·옵션·통째 열둘, PDFADJUST 단색 물음 둘, 반전 자르기 켜짐·꺼짐, -IMAGEADJUST 밝기·흐리기 값, 같은 계보 꼬리 둘,
  비교 요약·다시 비교 넷, PDFLAYERS 제목 — 를 더함(9250 → 9275, 지운 틀 없음). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 309차 절
- [ ] 309차에 보고 두 것 — (1) 근거가 서지 않음: 중국어 「저장한 사람」 保存(같은 사전에 保存者 꼴 낱말 없음 — 「작성자」 撰写人), 일본어 COMPARE 결과 「맞추기」 フィット(같은 사전에 照合·マッチ 없음),
  「({0}쪽)」 네 언어 side·Seite·側·侧(쓰이는 곳을 찾지 못함 — PDFLAYERS 제목은 새 열쇠로 옮김), 중국어 「같은 계보」 血统(같은 사전에 다른 낱말 없음).
  (2) 앞 차수가 대조한 열쇠라 건너뜀: 일본어 「구름형 리비전(R)」 雲マーク(R)·영어 「구름형 리비전 쉐이프」 Cloud revision shape(299차), 독일어 「비교 필터」 Filter vergleichen(291차),
  「외부 참조 비교 끝내기」 독일어 beendet·중국어 结束(307차 보고), 독일어 「삼각 함수는 도 단위…」 Gradeinheiten umgewandelt·2 Fuß(299차).
  (3) 묶음 밖: 독일어 LIMITS 「도면 공간 한계 재설정:」 Papierplatzbeschränkungen(한계 limits — 「모형 공간 한계」 Modellraumgrenzen), REFEDIT 「참조 편집 흐림 정도」 독일어 Weichzeichnen·중국어 模糊(fade),
  중국어 「DWG 비교」 工程图比较, 일본어 TRIM 「자를 객체 선택 또는 …」 切り取る, 독일어 비교 도구 막대 「구름형 리비전 켜기」 명령꼴(Aktivieren Sie …).
  (4) 공유 열쇠: 「닫기(C)」 중국어 闭合(PLINE 닫기와 같은 열쇠 — -COMPARE 통째는 关闭), 「기록」 영어 Record(QuickCalc 기록 ↔ 다른 기록). (5) 코드 변경: CAL 스냅 고르기 「>> {0} 선택:」(299차 보고 그대로).
  (6) 307차 보고 (1)~(5)·308차 보고 (2)의 나머지 그대로. 원어민 검토 없음
  (**310차가 고침**: (3) 다섯 — 독일어 Papierbereichsgrenzen·Abblenden·Revisionswolke aktivieren, 중국어 淡入度·DWG 比较, 일본어 TRIM 앞 글 トリム(같은 무리의 TRIM·EXTEND 앞 글 네 언어도). (1)·(2)·(4)·(5)·(6)은 그대로)
- [x] 309차가 남긴 묶음 밖 오역과 동적 블록(블록 편집기)·그룹 묶음의 번역 대조·빠진 번역(310차, 290~309차 꼴 — 309차 보고 (3)): BEDIT·BSAVE·BCLOSE·블록 저작 안내·동적 블록 그립·
  특성 팔레트 「사용자화」 묶음·-DYNPROPS·DYNPROPS·RESETBLOCK·GROUP·UNGROUP·PICKSTYLE·GROUPEDIT·리본 블록·그룹 단추의 보이는 글(앞 차수 표에 있는 열쇠는 건너뜀)을 네 언어 대조.
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 11·독일어 22·일본어 10·중국어 13 — 정렬 그립 Sort·ソート·排序 → Align·整列·对齐, 매개변수의 동작 behavior·行为 → action·动作,
  고칠 repaired·fixed·behoben·修复 → edited·changed·geändert·修改, 상태 Staat → Status, 조회 Suchwert·検索値·查找值 → Nachschlage-·ルックアップ·查寻, 반전 倒置 → 反转,
  BEDIT 안내 참조 바뀜 replace·替换 → update·更新, RESETBLOCK 풍선 Define → Reset, BSAVE 풍선·BCLOSE 물음 제목 등).
  (나) 네 언어 모두 한국어로 보이던 6 열쇠 — 동적 블록 특성 값 오류 줄 넷, GROUPEDIT 이름 없는 그룹 추가·제거 줄 둘 — 를 더함(9275 → 9281, 지운 틀 없음). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 310차 절
- [ ] 310차에 보고 두 것 — (1) 공유 열쇠라 하지 않음: 특성 팔레트 동적 블록 묶음 머리 「사용자화」(AutoCAD Custom — 상태 막대 「사용자화」 customization과 같은 열쇠),
  조회 매개변수의 「사용자」(LOOKUP_CUSTOM — Custom ↔ 다른 화면의 「사용자」 user).
  (2) 코드 변경이 드는 것: -DYNPROPS 값 줄의 앱 낱말(`ft(show(...))`가 예·아니오·(없음)·반전됨을 도면 글로 지켜 한국어로 남음), 「읽을 수 없는 자료({0})」의 자리 글 「(없는 노드)」·「구속 매개변수 …」,
  극좌표 매개변수의 각도 이름표 「{이름} 각도」(정의 모형이 만든 이름표를 통째 ft로 지킴), STATUS 「(블록 편집기: {0})」.
  (3) 앞 차수 대조 열쇠라 건너뜀: 중국어 RESETBLOCK 결과 「블록 {0}개를 재설정했습니다.」 重置块 {0}(292차 — 수가 블록 이름처럼 읽힘), 중국어 선택 옵션 「그룹(G)」 分组(304차 — 다른 곳은 组).
  (4) 동의어 — 둠: 영어 EXTEND 앞 글 「Select object to extend, or hold Shift to trim」(앞 조각과 말투만 다름), 일본어 PICKSTYLE 「그룹 선택 켜기」 有効化 ↔ 「끄기」 オフ, 일본어 GROUP 첫 프롬프트의 전각 괄호.
  (5) 309차 보고 (1)·(2)·(4)·(5)·(6) 그대로. 원어민 검토 없음
  (**311차가 고침**: (3)의 중국어 RESETBLOCK 결과 줄 重置块 {0} → 已重置 {0} 个块(같은 사전 「블록 {0}개가 삭제되었습니다.」 꼴). (1)·(2)·(3)의 「그룹(G)」·(4)·(5)는 그대로)
- [x] 310차가 남긴 RESETBLOCK 중국어와 스크립트·명령 별칭·디자인센터 묶음의 번역 대조·빠진 번역(311차, 290~310차 꼴 — 310차 보고 (3)): SCRIPT·RSCRIPT·RESUME·DELAY·스크립트 변수,
  스크립트 실행기 멈춤·오류 줄, ALIASEDIT, ADCENTER·ADCCLOSE·ADCADD 디자인센터 패널·메뉴·설명·가져오기 결과의 보이는 글(앞 차수 표에 있는 열쇠는 건너뜀 — SCRIPTCALL과 단축키 편집 화면은 이 앱에 없음)을 네 언어 대조.
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 10·독일어 12·일본어 2·중국어 13 — 스크립트 오류 멈춤 줄 줄 번호 자리 line {2} {1} → line {1}{2}·중국어 뜻 깨짐, RESUME·RSCRIPT 안내,
  ALIASEDIT 구분 分离件 → 类别, 디자인센터 닫기 闭合 → 关闭, 도면과 종류 键入 → 类型, ADCADD 안내 디자인센터에 넣음 → 디자인센터에서 넣음, 함께 가져온 정의 Zusammengeführte·汇总 → importierte·导入,
  용지 Dokument·论文 → Papier·纸张, Ctrl·Shift Strg+Umschalt·Ctrl+Shift → oder·或, 선택 상태 줄 Select {0} → {0} selected, 설명 줄 객체 수·데이터 문자 등).
  (나) 디자인센터가 종류 이름표를 틀에 끼워 네 언어 모두 한국어로 남던 49 열쇠 — 메뉴 「도면층 추가(A)」 등 일곱, 빈 목록 여덟, 설명 「— 블록 {1}개」 여덟, 가져오기 결과 추가·중복·가져올 수 없음 스물셋,
  속성 있는 블록·용지 이름 없는 배치·문자 스타일 설명 셋 — 을 더함(9281 → 9330, 지운 틀 없음). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 311차 절
- [ ] 311차에 보고 두 것 — (1) 코드 변경이 드는 것: 스크립트 오류 멈춤 줄 「… {1}번째 줄{2}에서 멈췄습니다: {3}」의 까닭 {3}(오류 글을 틀이 잡아 한국어로 남음),
  「함께 가져온 정의: {0}」의 목록(`도면층 2개, 선종류 1개` — 틀이 잡음), 「(블록 안의) 옮길 수 없는 객체({0})는 뺐습니다」의 목록(`LINE 2개`).
  (2) 같은 무리를 한 번에 맞출 것(묶음 밖이 섞임): 「옮길 수 없는 객체」 무리 여섯 열쇠(결합·WBLOCK·디자인센터 — moved·verschiebbar·移動·移动과 WBLOCK의 copied·übernommen·移せない·复制가 섞임,
  영어 「Left out {0} objects in the block that cannot be moved.」는 목록을 수로 읽음), 중국어 주석 축척 「추가할 축척(Ctrl·Shift로 여러 개)」 缩放（按住 Ctrl/Shift 键可缩放）(뜻 깨짐).
  (3) 공유 열쇠라 하지 않음: ALIASEDIT 구분 칸 값 「기본」(내장 별칭 — 영어 Basic·독일어 Grundlegend, 다른 화면의 「기본」과 같은 열쇠), 「사용자」(310차 보고와 같음).
  (4) 동의어 — 둠: 독일어 「블록 삽입(I)...」 Block (I) einfügen...(고를 글자 자리), 일본어 「함께 가져온 정의」 インポートされた定義, 영어 「멈춘 스크립트 이어서」 Continuing …, 중국어 「{0}에 객체가 없습니다.」 {0} 中,
  영어 「별칭이 하나도 없습니다. 기본값 복원을 누르십시오.」 Restore Defaults(단추 글 Restore defaults와 대소문자만 다름). (5) 310차 보고 (1)·(2)·(4)·(5) 그대로. 원어민 검토 없음
  (**312차가 고침**: (2)의 「옮길 수 없는 객체」 무리 — 쓰는 곳이 모두 다른 도면·파일로 복사라 다섯 열쇠를 WBLOCK 열쇠 낱말 could not be copied·nicht übernommen werden konnten·移せない·无法复制로, 영어·독일어 「블록 안의 …」 목록 자리도 —
  와 중국어 「추가할 축척」 缩放 → 要添加的比例（按住 Ctrl 或 Shift 键可多选）. (1)·(3)·(4)·(5)는 그대로)
- [x] 311차가 남긴 「옮길 수 없는 객체」·중국어 「추가할 축척」과 주석 축척·축척 목록 묶음의 번역 대조·빠진 번역(312차, 290~311차 꼴 — 311차 보고 (2)): CANNOSCALE·SCALELISTEDIT·-SCALELISTEDIT·OBJECTSCALE·-OBJECTSCALE·
  ANNORESET·ANNOUPDATE·ANNOALLVISIBLE·ANNOAUTOSCALE·HIDEXREFSCALES, 축척 목록·객체 축척 대화 상자, 축척 목록 검사 오류, 상태 막대 주석 축척 목록 메뉴, 특성 팔레트 주석 묶음의 보이는 글을 네 언어 대조
  (SELECTSIMILAR에는 주석 축척 갈래가 없음, 305차 상태 막대 켜고 끄기 단추·306차 리본 패널은 건너뜀).
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 8·독일어 30·일본어 8·중국어 27 — 축척 목록 메뉴 「사용자...」 User → Custom(「사용자 정의」), 뷰포트 잠김 scaled·skaliert·缩放 → 축척 바꾸기,
  축척 수 한도·이름 겹침 überschneidet·重叠 → 중복, 독일어 축척 Skalierung·Skala → Maßstab·Maßstabsliste, 305·307차 보고의 독일어 주석 축척 Anmerkung 무리 가운데 묶음 열쇠 → Beschriftungsmaßstab,
  독일어 현재 주석 축척 값(현재 주석 축척과 같은 이름이던 것)·용지 단위 1·Zeicheneinheit·깨진 동기화 풍선, 일본어 재정의 オーバーライド → 再定義, 중국어 标注 → 注释·「{0} 已…」 → 「已… {0} 个…」·缩放 → 比例·图块 → 块·图纸 → 图形).
  (나) 네 언어 모두 한국어로 보이던 13 열쇠 — -SCALELISTEDIT 삭제 막힘 둘·재설정·재정의 물음 앞 조각과 기록 줄 넷, -OBJECTSCALE 「추가할·삭제할 명명된 축척」 앞 조각과 기록 줄 여섯, 특성 팔레트 「*여러 개* …」 —
  을 더함(9330 → 9343, 지운 틀 없음 — 쓰이지 않게 된 틀 둘은 둠). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 312차 절
- [ ] 312차에 보고 두 것 — (1) 독일어 한도 밖(30으로 한도가 참): 주석 객체 Anmerkungsobjekt 무리(→ 같은 사전 Beschriftungsobjekt — 「주석 객체 선택:」·「주석 객체 선택 또는 [」·삭제 막힘 둘·「선택한 주석 객체 {0}개」·
  「주석 객체 표시」와 그 풍선 — 풍선은 「현재 주석 축척」 Skalierung도), 리본 풍선 「고른 주석 객체에 현재 주석 축척 추가·…삭제」 Anmerkungsmaßstab·Anmerkungsskala, ANNOAUTOSCALE 풍선의 앞머리 Skalierung(305차 단추 — 제목 열쇠는 Maßstab으로 고침),
  「뷰포트 축척 동기화」 Ansichtsfensterskala, 「외부 참조 축척 숨기기」 Externe Referenzskala, -SCALELISTEDIT 통째 기록 줄 「Option Eingabe […Hinzufügen(A)…]」(조각은 Option eingeben[·Hinzufügen (A)), 「위로 이동(U)」 Nach oben (U) verschieben(고를 글자 자리).
  (2) 동의어 — 둠: 일본어 注釈スケール·縮尺·スケール(尺度와 같은 뜻)·注釈オブジェクト ↔ 異尺度対応オブジェクト·レイアウト空間 ↔ ペーパー空間, 중국어 注释对象 ↔ 注释性对象, 영어 「{0}비율 축척 백분율」 Ratio Scale Percentage.
  (3) 묶음 밖: 독일어 HATCH 「주석 해치는 이 명령행 버전에서 …」·DIMSTYLE 「주석(축척은 주석 축척을 따름)」 Beschriftungsskalierung, 일본어 「주석 객체 선택 또는 [」 注記(→ 注釈).
  (4) 311차 보고 (1)·(3)·(4)·(5) 그대로. 원어민 검토 없음
  (**313차가 고침**: (1)의 주석 객체 무리·리본 풍선 둘·ANNOAUTOSCALE 풍선 앞머리·「뷰포트 축척 동기화」·「외부 참조 축척 숨기기」와 (3)의 DIMSTYLE 「주석(축척은 주석 축척을 따름)」 — 리드 결정 독일어 주석 Beschriftung·도면 축척 Maßstab 통일로.
  (3)의 HATCH 「주석 해치는 …」 Beschriftungsskalierung은 주석 특성 켜기 뜻이라 그대로(313차 보고 두 것). (1)의 -SCALELISTEDIT 통째 기록 줄·「위로 이동(U)」, (2), (3)의 일본어 注記, (4)는 그대로)
- [x] 한 사전 안에서 갈린 CAD 낱말 통일 — 독일어 주석·도면 축척(313차, 리드 결정 둘 — WCAG 3.2.4, 308차 꼴): 원문에 「주석」이 든 열쇠의 Anmerkung 16 열쇠 가운데 15를 AutoCAD 독일어판 Beschriftung으로
  (공유 열쇠 「주석」은 FIELD·DWGPROPS 설명 Comments 칸도 써 그대로), 원문에 「축척」이 든 열쇠의 Skal… 99 열쇠 가운데 도면·주석·뷰포트·플롯 축척(비율 이름) 뜻 15를 Maßstab으로
  (축척 비율·크기 바꾸기·블록 삽입·선종류·해치 축척 등 84는 그대로). 바꾼 열쇠 27(셋은 둘 다), 열쇠 수 그대로(9343). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 313차 절
- [ ] 313차에 보고 두 것 — (1) 자신 없어 그대로 둔 것: HATCH 「주석 해치는 …(주석 축척은 특성 팔레트에서 켜십시오).」 Beschriftungsskalierung(비율 이름이 아니라 주석 특성 켜기 — 영어 annotative property; 특성 이름 「Beschriftung」 꼴로 다시 옮길지는 원어민 검토 필요).
  (2) 통일 밖 독일어(이번 차수는 통일만): 「치수 전체 축척」 Bemaßungsskalierung auf Maximum(전체를 최대로 읽음), 「블록 {0}을(를) 셀에 맞춰 넣었습니다(축척 {1})…」 Skala {1}(블록 축척 비율),
  「주석 객체 선택 또는 [」 조각 단수 Beschriftungsobjekt ↔ 통째 복수 Beschriftungsobjekte, 리본 「…현재 주석 축척 삭제」 단수 ausgewähltem Beschriftungsobjekt ↔ 추가 풍선 복수.
  (3) 코드 변경이 드는 것: 공유 열쇠 「주석」 Anmerkungen — 주석 특성 자리(특성 팔레트 묶음 머리·DIMSTYLE·문자 스타일 확인란)만 Beschriftung으로 하려면 119·121차 U+2060 꼴로 열쇠를 갈라야 함.
  (4) 쓰이지 않는 틀 둘 「{0}할 명명된 축척 입력 또는 [」·「… [?] <{1}>:」(312차가 「추가할·삭제할」 열쇠를 넣어 화면에 닿지 않음 — Skal 값 그대로, 지울지는 리드 판단). (5) 312차 보고 남은 것 그대로. 원어민 검토 없음
- [x] 3D 객체·두께·고도·영역 묶음의 번역 대조·빠진 번역(314차, 290~313차 꼴): 3D 객체 종류 이름(2D 솔리드·3D 면·메시·영역·3D 솔리드·본체·폴리선 종류)·특성 칸 두께·고도·돌출 방향, ELEV·ELEVATION·THICKNESS, FILTER·무시할 특성 두께 옵션, FLATTEN, SSX 돌출 방향,
  ACIS·영역 안내, DXF·DWG 쓰기 ACIS 경고, -PLOT 음영 플롯 설정의 보이는 글을 네 언어 대조(앞 차수 표 열쇠는 건너뜀 — 313차 보고 두 것에는 이 묶음에 드는 줄이 없음).
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 6·독일어 8·일본어 4·중국어 14 — 3D 솔리드 3D-Körper·3D立体 → 3D-Volumenkörper·三维实体, 본체 本体·实体 → ボディ·体, 폴리페이스 메시 多边形网格 → 多面体网格,
  ACIS 영역 area·Fläche·区域 → region·Region·面域, FLATTEN 안내 명령꼴·Glätten·请 → 앱이 평면화·결과 高度 → 标高, 영어 Altitude → Elevation, 중국어 粗细·线粗 → 厚度·挤出 → 拉伸, -PLOT 숨김(H) → Verdeckt·隠線処理·消隐과 통째 기록 줄 = 조각 꼴).
  (나) 네 언어 모두 한국어로 보이던 DWG 저장 경고 「ACIS 자료를 이 버전으로 쓸 수 없어 …」 1 열쇠를 더함(9343 → 9344, 지운 틀 없음). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 314차 절
- [ ] 314차에 보고 두 것 — (1) 리드 결정 후보: 독일어 「고도」 Höhe가 「높이」 Höhe와 같은 이름(고도·고도(E)·고도={0}·새 객체의 고도·새 기본 고도 지정·직사각형의 고도 지정·현재 고도:·FLATTEN 리본 풍선·결과 줄, RECTANG 통째 Erhöhung(E))
  — 같은 사전 Erhebung(OSNAPZ 「Z 값을 현재 고도로 대체」 둘)·AutoCAD 독일어판 낱말. RECTANG·ARRAY 열쇠는 298·285차 대조라 한 규칙(308·313차 꼴)으로 통일할 일. 일본어 高度·標高, 중국어 高程·标高 섞임(동의어 — 통일하면 함께).
  (**315차가 고침**: (1) 전부 — 리드 결정으로 독일어 Erhebung·일본어 高度·중국어 标高 통일, 285차 행 고도 증분 셋 포함. (2)~(6)은 그대로)
  (2) 공유 열쇠라 하지 않음: 「영역」(REGION 제목·LIST 종류 ↔ RECTANG 「영역」 넓이 라벨 — 독일어 Bereich·중국어 区域)과 「영역 ({0})」(304차 시험이 「영역」 + ({0})으로 묶음 — 열쇠를 갈라야 함), 「솔리드」(해치 SOLID·TEXTMASK — 독일어 Volltonfarbe), 「숨김」.
  (3) 앞 차수 표 열쇠라 건너뜀: 일본어 「영역(REGION)은 이 웹 버전에서 만들 수 없습니다. 폴리선으로 만듭니다.」 ポリラインで作成してください(앱이 만드는데 사용자에게 시키는 꼴 — 294차 표), 독일어 -BOUNDARY 「영역(R)」 Fläche(294차 보고), 중국어 PEDIT 「이 폴리선(메시·폴리페이스)」 多边形面.
  (4) 근거가 서지 않음: XLIST 「3D 월드 공간 …」 독일어 Weltraum(302차 보고 그대로), 독일어 MATCHPROP 「현재 활성 설정」 두께 Objekthöhe(AutoCAD 독일어판 낱말일 수 있음), 독일어 TEXTMASK 솔리드 Vollflächig, 일본어 영역 領域·リージョン 섞임, 독일어 「3D 점」 3D-Punkte(복수).
  (5) 묶음 밖: 「경계 고리가 너무 많이 겹쳐 든 채우기 해치는 채우지 않고 경계만 그렸습니다.」(`app/docstate.ts` — 열쇠 없음, 해치), DBLIST 「객체 0개 — 도면이 비어 있습니다.」(틀 꼬리 — 코드), 일본어 COMPARE 「비교할 특성(… 16 선가중치 …)」 線種太さ.
  (6) 313차 보고 남은 것 그대로. 원어민 검토 없음
- [x] 한 사전 안에서 갈린 CAD 낱말 통일 — 세 언어의 「고도」(315차, 리드 결정 — WCAG 3.2.4, 308·313차 꼴): 원문에 「고도」가 든 열쇠 16(모두 CAD 고도 — 특성 팔레트·LIST·ELEV·ELEVATION·OSNAPZ·RECTANG·FLATTEN·STATUS·배열 행 고도 증분)의
  독일어 Höhe 11·Standardhöhe·Erhöhung을 AutoCAD 독일어판 Erhebung으로(13 — 같은 사전 OSNAPZ 셋, 「높이」 Höhe와 갈림 — 「고도」·「고도(E)」·「고도={0}」은 「높이」 셋과 값이 똑같았다), 일본어 標高 → 高度(7), 중국어 高程 → 标高(9).
  열쇠 수 그대로(9344). 원문·코드·번역층 규칙은 그대로. 285차 시험의 행 고도 증분 기대를 함께 고침. 표는 CHANGELOG 315차 절
- [ ] 315차에 보고 두 것 — (1) 앞부터 있던 거꾸로 찾기 겹침: 일본어 「고도」 高度·「고도(E)」 高度(E)가 중국어 「높이」 高度·「높이(E)」 高度(E)와 같은 글이라, 언어를 가리지 않는 `sourceMessage`가 「높이」로 돌아간다
  (두 값 모두 제 사전 낱말로는 맞음 — 언어별 거꾸로 찾기나 열쇠 가르기는 코드 변경).
  (2) 통일 밖 오역(이번 차수는 통일만): 중국어 ARRAY 「시작 레벨과 끝 레벨 사이의 전체 거리 지정 또는 [」·통째 起始标高·结束标高(레벨 — 285차 규칙상 层级, 이제 행 고도 증분 标高와 같은 낱말),
  중국어 「레벨 사이의 거리 지정 또는 [전체(T)/표현식(E)] <{0}>:」 楼层(앞 조각은 层级).
  (3) 짝 꼴이 다른 것: 중국어 「새 객체의 고도」 新的对象… ↔ 「새 객체의 두께」 新建对象…(314차), 독일어 ELEV 「Neue Standarderhebung angeben」 ↔ 「Geben Sie die neue Standarddicke an」.
  (4) 314차 보고 (2)~(6) 그대로. 원어민 검토 없음
  (**316차가 고침**: (2) 중국어 ARRAY 레벨 — 시작·끝 레벨 앞 조각·통째 标高, 레벨 거리·레벨 수 통째·레벨 결과 줄 楼层, 그립 프롬프트 层 (L)을 层级로(통째는 앞 조각 꼴),
  (3) 중국어 「새 객체의 고도」 新建对象…·독일어 ELEV 「새 기본 두께 지정」 Neue Standarddicke angeben으로 짝 꼴을 맞춤. (1)·(4)는 그대로)
- [x] 315차가 남긴 중국어 ARRAY 레벨·짝 꼴과 도면 감사·복구·파일 읽기 경고 묶음의 번역 대조·빠진 번역(316차, 290~315차 꼴 — 315차 보고 (2)·(3)): 도면을 열 때 명령행 「참고: {경고}{ (개수)}」 줄과
  그 경고 글(그리기 warningText·DXF·DWG·R12 리더·확장자·글꼴), SHX 글꼴 안내·SHXFONTS 목록·제목의 보이는 글을 네 언어 대조(AUDIT·RECOVER·열기 오류는 303차가 봄, 프록시는 저장 쪽 경고뿐).
  (가) 오역을 같은 사전 안의 맞는 번역으로(중국어 21·독일어 13·영어 6·일본어 1 — 출발점, 도형 shapes·形状·Formen → entities·图形·grafische Objekte, 중국어 섹션 部分 → 节, 「section page {0}」 꼴 → 「a page of section {0}」,
  뜻이 깨진 자기 참조 블록·객체 수·객체 위치 줄, 중국어 物体 → 对象·几何文件 → 形状文件·실선 낱말 实线字体 → 单线字体, SHXFONTS 목록 그림 图片·Bild → 绘制·gezeichnet, 독일어 제목 명령꼴).
  (나) 네 언어 모두 한국어로 보이던 열 때 「참고:」 경고 줄 45 열쇠(그리기 17·리더 8·DWG 구조 20 — 틀 「참고: {0}」이 경고 글을 잡아 옮기지 않던 것)를 더함(9344 → 9389, 지운 틀 없음). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 316차 절
- [ ] 316차에 보고 두 것 — (1) 열쇠 한도 밖(코드 변경이 더 작음): AUDIT 줄 「  {대상}  {글}  → {고침}」·「… 수정 안 함」(303차 보고 (4) — 20 종류 × 둘 = 40 열쇠, 글·고침을 따로 옮기면 열쇠가 들지 않음),
  도면 정보 대화 상자 경고 목록 「· {경고} ({개수})」(같은 45 경고 — 「· {0}」 틀이 잡은 앱 글을 옮기는 꼴이면 열쇠가 들지 않음), 저장·WBLOCK 경고 줄 「참고: {경고} ({개수})」(쓰기 경고 — 이번 묶음 밖, 같은 꼴).
  (2) 근거가 서지 않음: 독일어 「참고: SHX 글꼴 … 단선 글꼴」 Schriftart mit durchgezogenen Linien(「실선」 Durchgezogene Linie와 같은 낱말 — 단선(한 획) 글꼴 독일어 낱말이 사전에 없음),
  저장 경고의 영어 「쓸 수 없는 도형」 shape(s)·중국어 形状·독일어 Form(쓰기 쪽 — 묶음 밖, (가)와 같은 근거로 맞출 수 있음).
  (3) 동의어 — 둠: 중국어 도면 图纸(「도면 정보」·「도면 코드 페이지」 — 이웃 열쇠 다수 图纸, 114차 규칙은 绘图만 금지), 「참고: "{0}"은(는) CP949…」 参考：(다른 참고 줄 注意：), 영어 「글꼴을 받지 못해 … 그립니다」 was not received,
  (743차 덧말: 앱 화면의 중국어 도면은 图形으로 맞춤 — 743차 줄)
  중국어 「{0} 섹션 페이지 헤더」 页眉(문서 머리글 낱말 — 「머리글」과 같음).
  (4) 공유 열쇠(303차 대조 — 바꾸지 않음): 「복구」(RECOVER) 중국어 恢复 ↔ 「명령 복구」(REDO) 恢复命令, 독일어 Wiederherstellung ↔ 「복원」 Wiederherstellen.
  (5) 315차 보고 (1)·(4) 그대로. 원어민 검토 없음
  (**317차가 고침**: (1) 셋 모두 — 줄을 만드는 자리에서 끼울 글을 먼저 화면 언어로 옮김(MATCHPROP 꼴). 열쇠는 언어마다 5(대상 틀 「{0}(핸들 없음)」·맨 글 넷)와
  「{0}(으)로 설정」 값 고침 셋. (2)~(5)는 그대로)
- [x] 틀이 잡은 경고 글을 화면 언어로(317차 — 316차 보고 (1), 코드 차수): AUDIT 줄 「  {대상}  {글}  → {고침}」·「… 수정 안 함」(`app/util2-misc.ts` — 틀 열쇠조차 없음),
  도면 정보 대화 상자 「· {경고} ({개수})」(`app/ui/shell.ts`), 저장·WBLOCK 「참고: {경고} ({개수})」(`app/save.ts`·`app/wblockcmd.ts`·`app/util2-blocks.ts`)가 네 언어 모두 한국어로 남던 것.
  번역층은 틀이 잡은 값을 옮기지 않고(data-i18n-ui-copy 자리만) 명령행 기록 줄에는 그 표시가 없다 — 끼울 글을 먼저 화면 언어로 옮긴다(MATCHPROP 「현재 활성 설정: {0}」 uiText 꼴,
  AUDIT 글은 자리 글까지 옮기고 도면 이름은 지킴). 한국어 화면은 그대로, 열 때 「참고:」 줄은 316차 통째 열쇠 그대로(새 길과 같은 글). 표는 CHANGELOG 317차 절
- [ ] 317차에 보고 두 것 — (1) 언어를 바꾸면 이미 찍힌 감사·저장 경고 줄은 찍을 때 언어로 남는다(먼저 옮겨 끼운 글은 원문으로 되찾지 못함 — MATCHPROP 줄과 같음.
  줄을 조각 마디로 나누려면 CommandLine.print·휴대폰 카드를 바꿔야 함). (2) 핸들 낱말 갈림(번역 차수 몫): 중국어 「핸들 없음」·「핸들이 없습니다」 手柄 ↔ 「같은 핸들」·「새 핸들」 句柄,
  독일어 Griff ↔ Handle — 317차 대상 틀은 같은 사전 「핸들 없음」 값을 그대로 씀. (3) 이제 보이는 글: 쓰기 경고의 「쓸 수 없는 도형」 shape(s)·形状·Form(316차 보고 (2)),
  AUDIT 대상 영어 「layer {0}」·「block {0}」 소문자(공유 열쇠 — 쓰는 곳을 보고 갈라야 함). (4) 316차 보고 (2) 독일어 단선 글꼴·(3)~(5) 그대로. 원어민 검토 없음
  (**318차가 고침**: (2) 중국어 手柄 → 句柄·독일어 Griff → Handle(객체 핸들 열쇠 — 중국어 5·독일어 9, 그립 열쇠는 그대로), (3) 쓰기 경고 「쓸 수 없는 도형」 둘을 entity·图形·grafisches Objekt로,
  감사 대상 「도면층 {0}」·「블록 {0}」 영어 Layer·Block(쓰는 곳은 감사 대상뿐 — 갈라야 할 공유가 아님). (1)·(4)는 그대로)
- [x] 317차가 남긴 핸들 낱말·쓰기 경고 도형·감사 대상 첫 글자와 단위·좌표 표시·각도 형식 묶음의 번역 대조(318차, 290~317차 꼴 — 317차 보고 (2)·(3)): UNITS·-UNITS(303·304차 대조)의 나머지,
  MVSETUP 단위 유형, 상태 막대 좌표 표시·F10 극좌표 알림, 거리·각도 입력 오류 줄의 보이는 글을 네 언어 대조.
  (가) 오역을 같은 사전 안의 맞는 번역으로(중국어 13·독일어 20·영어 5·일본어 2 — 출발점, MVSETUP 조각 構築·建筑物·小数点·Gebäude·Science·Engineering과 중국어 통째 工程计数法·앞 조각 꼴,
  -UNITS 목록 독일어 숫자 꼴 15,50 → 15.50·일본어 測定 → 測量·중국어 십진 도수, UNITS 중국어 测量单元 → 测量单位·독일어 「삽입 축척 단위」 명령꼴, 중국어 각도 입력 오류 多个点).
  (나) 빠진 번역 없음(묶음 파일 글을 사전 열쇠와 맞댐 — 9394 그대로). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 318차 절
- [ ] 318차에 보고 두 것 — (1) 근거가 서지 않음: 그라디안 일본어 グラデーション·중국어 梯度·Gradian(303차 보고 그대로 — 같은 사전에 gradian 낱말이 영어 Gradian뿐), 「건축 눈금」(287차 보고),
  독일어 MVSETUP 목록 「2: 표준 공학」 Standardtechnik(Ingenieurwesen 꼴 합성어 근거 없음). (2) 동의어 — 둠: 일본어 「2. 십진 15.50」 10進(「십진」 十進), 중국어 극좌표 추적 追踪 ↔ 跟踪,
  영어 「삽입 축척 단위」 Insert scale unit·「1. 십진 도수」 Decimal degree(단수), 중국어 「점이 올바르지 않습니다」 点的位置不正确. (3) 317차 보고 (1)·(4) 그대로. 원어민 검토 없음
  (319차: (1)·(2)는 다시 보지 않음)
- [x] 아직 대조하지 않은 묶음 하나 — 클립보드·붙여넣기 묶음의 번역 대조와 빠진 번역(319차, 290~318차 꼴 — 277~318차 제목이 다룬 묶음 밖에서 원문이 가장 많은 묶음:
  클립보드 57·시작 화면·ABOUT 약 43·공통 질문 묶음 밖 약 15·시각 스타일 6·작업 공간 3): COPYCLIP·CUTCLIP·COPYBASE·PASTECLIP·PASTEORIG·PASTEBLOCK·PASTESPEC, 오른쪽 클릭 「클립보드」·명령행 메뉴·끌어 놓기 메뉴의 보이는 글을 네 언어 대조.
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 5·일본어 3·중국어 4·독일어 8 — 「기록 복사」 Record·录制 → 명령 기록 낱말, PASTESPEC 「다음으로」 Next Replace with·次へ → 「붙여넣을 형식」 낱말,
  독일어 「붙여넣을 형식」 명령꼴, 중국어 PASTEBLOCK 개수 따옴표, 그림 옵션 「PNG로 복사됨」, 독일어 시스템 클립보드·빈 클립보드 뜻 거꾸로, 영어·일본어 여러 줄 문자, 영어 원본 Source·안내 조각 마침표).
  (나) 빠진 번역 언어마다 14(PASTESPEC 명령행 옵션 마디 원래 객체(O)·그림(P), 통째 물음 7, 상자 안내 통째 3, 빈 클립보드 줄 통째 2 — 9394 → 9408). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 319차 절
- [ ] 319차에 보고 두 것 — (1) 근거가 서지 않음: 「선택하여 붙여넣기」(PASTESPEC 이름) 영어 Select and paste·일본어 選択して貼り付け·독일어 Auswählen und einfügen
  (AutoCAD 각 판 이름 Paste Special·形式を選択して貼り付け·Inhalte einfügen이 같은 사전에 없음 — 중국어 选择性粘贴는 맞음). (2) 공유 열쇠 — 둠: 「확인」 영어 Confirm(모든 대화 상자 확인 단추),
  「블록」 영어 소문자 block(여러 화면), 「그림」 독일어 Bild(이미지와 같은 낱말 — 쓰는 곳이 여럿, PASTESPEC 옵션 마디는 새 열쇠 Abbildung). (3) 동의어 — 둠: 중국어 「블록(블록으로 붙여넣기)」 图块 ↔ 「블록으로 붙여넣기」 块,
  COPYBASE 이름 「기준점을 두고 복사」 ↔ 메뉴 「기준점을 사용하여 복사」 말투, 일본어 원본 元:. (4) 남은 후보 묶음: 시작 화면·ABOUT·앱 메뉴(약 43), 공통 질문 대화 상자(앞 차수 묶음 밖 약 15). 원어민 검토 없음
  (320차: (4)를 봄 — (1)~(3)은 다시 보지 않음)
- [x] 시작 화면·ABOUT·앱 메뉴 묶음과 공통 질문 일부의 번역 대조와 빠진 번역(320차, 290~319차 꼴 — 319차 보고 (4)): 응용프로그램 메뉴·빠른 도구·제목 막대, 시작 화면 카드·최근 문서·예제·?open=,
  OpenCAD 정보 문단, 도움말 상자 머리(277차 표 밖), COLORTHEME·새 판 알림, 앱 메뉴 「도면 정보」 상자, 방문 통계 설정, 공통 질문 앞 차수 묶음 밖 열셋의 보이는 글을 네 언어 대조.
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 2·일본어 3·중국어 4·독일어 5 — 포트폴리오 단추 어순, COLORTHEME 0/1 비교급, 일본어 ABOUT 글꼴 Noto Sans JP → KR·빠른 도구 키 이름 꼴·「계속하시겠습니까?」 전각 괄호,
  중국어 도면 복구 관리자 두 이름 → 图纸恢复管理器·「플롯 스타일 변환」 切换 → 转换, 독일어 예제 도면 안내 뜻 바뀜·지원 범위 명령꼴·끌어 놓는 칸 hierher … dort).
  (나) 빠진 번역 언어마다 2(도면 정보 「형식」 줄 틀 「DXF {0} 이진」, ?open= https 거절 알림 통째 — 9408 → 9410). 원문·코드·번역층 규칙은 그대로. 표는 CHANGELOG 320차 절
- [ ] 320차에 보고 두 것 — (1) 근거가 서지 않음: 영어 「옵션…」(앱 메뉴) Option…(같은 사전에 Options로 옮긴 곳이 없음 — 「옵션」 낱말 열쇠도 Option), 독일어 도움말 「점 입력」 Eingabe Punkt(Punkteingabe 근거 없음),
  영어 「처음이라면」 If it is the first time·「지원 범위」 Supported Scope 등 말투. (2) 공유 열쇠 — 둠: 「파일」 영어 Files·독일어 Dateien(도면 정보 상자는 파일 하나 — 여러 화면이 함께 씀).
  (3) 동의어 — 둠: 독일어 「SVG로 내보내기」 Export nach SVG ↔ 「PNG로 내보내기」 Als PNG exportieren, 중국어 「전체 보기」 适合窗口, 중국어 「예제 도면으로 기능을…」 끝 마침표 없음.
  (4) 키 이름 — 둠: 독일어 빠른 도구 Strg+N·O·S·P ↔ Ctrl+Z·Y(독일어 판 키 이름 Strg를 옮긴 것으로 볼지 규칙이 갈림 — 키 이름은 옮기지 않음(311차)과 맞춰 한 번에 볼 일).
  (5) 화면에 쓰이지 않는 통째 HTML 열쇠 둘(ABOUT·시작 화면 바닥 글 — dom.ts가 innerHTML로 넣어 문단 열쇠로 보임): 일본어 ABOUT 통째는 둘째 문단 한 문장이 빠지고 글꼴이 JP, 중국어·독일어 바닥 글 통째는 「CAD 파일」·뜻 거꾸로 —
  쓰이지 않는 열쇠라 고치지 않음(열쇠를 지울지는 check:i18n·정적 소개 글이 쓰는지 dist로 확인 뒤). (6) 시작 화면 안내 #viewer-guide(정적 HTML·크롤러 글)·사이트 소개 쪽은 이 차수 밖. 원어민 검토 없음
  (321차: (5)·(6)을 봄 — (5)는 다시 확인해도 쓰이지 않음(지우지 않음), (1)~(4)는 다시 보지 않음)
- [x] 정적 안내(index.html #viewer-guide)·정적 소개의 번역 대조와 빌드 없이 도는 정적 번역 시험(321차, 290~320차 꼴 — 320차 보고 (5)·(6)): `<main>`의 한글 글 마디 36·속성 3(빈칸을 모은 글 — 공용 번역기
  localizeHtml이 글 마디마다 옮기고 앱 i18n.ts가 다시 옮김, `<a>`로 나뉜 문단은 조각마다 열쇠)을 네 언어 대조. (나) 빠진 번역 0(모두 열쇠 있음).
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 5·일본어 3·중국어 6·독일어 7 값 — 수정 기능 목록 자르기·모깎기 낱말(cutting·倒角·Schneiden), 독일어 지원 목록 둘 명령꼴, 소개 끝 문단이 가리키는 단추 이름(영어·중국어),
  일본어 안내 쪽 이름 開くと, 「누가 만들고 관리하나요?」 답 조각 넷(영어 자리 글 [Author/Creator]·독일어 「개발자가 프로젝트」·중국어 어순·일본어 「～」 — GitHub 이슈는 열기 오류 안내의 낱말)).
  320차 통째 HTML 열쇠 둘은 쓰이지 않음(innerHTML — 빈칸을 모은 index.html 글에 0번). 재발 막기 `tests/i18n-static321.test.ts`(빌드 없이 정적 쪽 main 한글·열쇠 확인). 표는 CHANGELOG 321차 절
- [ ] 321차에 보고 두 것 — (1) 동의어·말투 — 둠: 중국어 안내 제목 「DWG·DXF 도면을 확인하고 수정하는 무료 캐드」 免费CAD检查和修改…(的 없는 말투), 중국어 소개 图纸 ↔ 단추 图形 섞임,
  (743차 덧말: 앱 화면은 图形, 소개·도구·위챗·명령 사전 쪽은 图纸로 가름 — 743차 줄)
  독일어 「(ASCII/Binär)」 ↔ 「(ASCII/binär)」 대소문자, 독일어 「Registrierung einer Mitgliedschaft」, 영어 안내 쪽 이름 「Checking DWG·DXF file opening and display problems」·지원 목록 「create new drawing」(관사).
  (2) 묶음 밖: 홈 화면 이름(apple-mobile-web-app-title) 「OpenCAD 도면」 영어·독일어 OpenCAD DWG — 앱 정보 짧은 이름과 같아야 하는 설치 글이라 앱 정보와 함께 볼 일, noscript 글은 main 밖(네 사전에 있음).
  (3) 320차 (5)의 통째 HTML 열쇠 둘은 쓰이지 않음 — 지울지는 다른 차수(지우면 네 사전 열쇠 맞춤과 src 글을 모으는 시험이 보는지 먼저). 원어민 검토 없음
- [x] 도움말(F1) 대화 상자의 명령 표 — 명령 제목의 번역 대조(322차, 290~321차 꼴): 머리 글(320차)·조작 표(277차) 밖의 명령 표(이름·별칭 옆 제목 칸 — data-i18n-ui-copy, 통째 열쇠가 없으면 「: 」 조각마다 틀까지)와
  단축키 목록을 만드는 곳(앱 메뉴·제목 막대 F1 — 320차 글, 기능 키·Ctrl 키 처리 — 글 없음)을 대조. (나) 빠진 번역 0(소스의 name·title 짝 494와 실행 중 제목 — 내보내기·시스템 변수·AutoLISP 명령·구속조건·비교 변수·동적 블록 작성 — 모두 열쇠·틀 있음).
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 4·일본어 5·중국어 8·독일어 11 값 — 영어 시스템 변수 틀 복수·-LAYER 소문자·끝 마침표, AutoLISP 「함수라고 불러라」(네 언어)·일본어 C：·（c：） 전각,
  플롯 스타일 모드 변환 切り替え·切换, 중국어 MLINE 多行·QTEXT 输入·XCLIP 修剪, 독일어 XATTACH 알림 문장·DIMDISASSOCIATE·UNDEFINE·MVSETUP·FILLMODE·-MLEDIT·-BOUNDARY·끝 마침표). 재발 막기 `tests/i18n-help322.test.ts`(명령 제목 빠진 번역 지킴). 표는 CHANGELOG 322차 절
- [ ] 322차에 보고 두 것 — (1) 동의어·말투 — 둠(앞 차수 꼴): 독일어 명령꼴 제목(「Konvertieren Sie den Block …」·「Schließen Sie das Layerfenster」·「Laden Sie die AutoLISP-Datei」·「Ändern Sie die Groß-/Kleinschreibung」·
  「Erstellen Sie einen Auswahlsatz …」·CONVERTCTB·도면 복구 관리자 닫기 — 304차가 「Schließen Sie die Schnelleigenschaften」을 둔 꼴), 영어 동명사 제목(Attaching PDF underlays·Creating a viewport·Creating linetypes·Flattening — 311차 Continuing 꼴),
  영어 「PNG로 내보내기」 Export as PNG ↔ 틀 Export to {0}(JPEG·BMP). (2) 뜻이 갈리는 공유 열쇠 — 하지 않음: 「복구」(REDO 제목·RECOVER 둘 다 — 영어 Recovery·독일어 Wiederherstellung), 「회전」(ROTATE 제목 ↔ 특성 칸 — 독일어 Drehung)·「축척」,
  「개수」(COUNT ↔ ARRAY 옵션 — 영어 Number). (3) 앞 차수가 대조한 열쇠(그 차수 시험·문서에 있음 — 다시 보지 않음): 「명령 복구」 영어 Command Recovery·독일어 Befehlswiederherstellung(293차), 「단일 행 문자」·「격자」·「블록 대치」 영어 소문자 시작(306·296·291차),
  「속성 표시」 영어 Show properties(295·296차), 「원형 배열」 중국어 圆形排列(286차), 「도면층 창(기존)」 중국어 已打开(290차 근거 없음), 「명령(명령행에 입력)」 영어 소문자 command(320차 묶음), 비교 변수 제목의 중국어·독일어 뜻 깨짐(COMPAREFRONT 등 — 309차 묶음). 원어민 검토 없음
- [x] 공통 질문(예/아니오·덮어쓰기·재정의·변경 내용 버리기) 묶음의 번역 대조와 빠진 번역(323차, 290~322차 꼴 — 320차가 본 13 밖): 작업 공간(WORKSPACE)은 화면 원문 0, 시각 스타일(VSCURRENT·SHADEMODE)은 명령 없음(「비주얼 스타일」은 301·291·314차 묶음뿐).
  (나) 빠진 번역 언어마다 32(9410 → 9442 — 도우미 askYN·askYesNo·yesNo·yn이 묻는 SETBYLAYER·-DIMSTYLE·DIMIM·TINSERT·-OVERKILL·GATTE·-LAYERSTATE·UNDO·FLATTEN·EXOFFSET·-PSETUPIN 물음 16의 입력 줄 앞 조각 「물음 [」과 통째 「… <{n}>:」 — 291차 꼴).
  (가) 오역을 같은 사전 안의 맞는 번역으로(영어 7·일본어 4·중국어 11·독일어 14 값 — REVERT·XCLIP 앞 조각과 통째를 같은 문장으로, DIMIM 칸 Overrides·Überschreibt, 파일 삽입 재정의 图块“{1}”·es, 도면층 상태 가져오기 检索,
  참조 편집 띠 풍선 REFCLOSE Save·Stornierung, SETBYLAYER 블록 포함, 치수 스타일 재지정 Format, 이미 정의된 외부 참조·이미지 알림 명령꼴, OVERKILL 칸 3인칭·零件, GATTE bewältigen, 페이지 설정 재정의 上書き). 재발 막기 `tests/i18n-ask323.test.ts`. 표는 CHANGELOG 323차 절
- [ ] 323차에 보고 두 것 — (1) 뜻이 갈리는 공유 열쇠 — 하지 않음: 「확인」 영어 Confirm(319차 보고 그대로), 「계속」 영어 continued·독일어 Fortsetzung(명사 — 301차 공유 열쇠, 다중 지시선 상자 단추에도 씀),
  「취소(D)」 일본어 キャンセル·독일어 Abbrechen(REFCLOSE·ARRAYCLOSE의 버리기 뜻이나 320차가 배열 편집 저장 물음을 맞음으로 봄 — 두 물음 통째와 함께 볼 일), 「블록 재정의」 단추 영어 Block redefinition·독일어 Neudefinition(명사 — BLOCK 재정의 상자와 함께 씀).
  (2) 앞 차수 묶음 안의 어긋남(다시 보지 않음 — 적어만 둠): IMAGECLIP 「이전 경계를 삭제하시겠습니까?」 앞 조각과 통째가 다른 문장(네 언어 — 309차 묶음), REFCLOSE 「참조에 대한 변경 사항 [」 앞 조각과 통째가 다름(중국어 更改参考 동사 꼴 — 308차 「참조」 갈래),
  선종류 다시 정의 독일어 「Möchten Sie es」(Linientyp은 남성 — 295차 시험이 지킴), AUDIT 「검출된 오류를 수정하시겠습니까?」 일본어 통째 전각（Y）·：(316차 묶음), OVERKILL 「부분 겹침 결합」 중국어 零件·「부분 겹침 결합(T)」 독일어 어순.
  (342차 확인: 324차가 짝을 맞춘 뒤에도 앞 조각 짝 셋 — IMAGECLIP·REFCLOSE 영어, AUDIT 독일어 — 은 `tests/i18n-pair324.test.ts` PENDING에 남고, AUDIT 일본어 통째의 전각 （Y）·：와 OVERKILL 零件·독일어 어순은 그대로)
  (3) 동의어·말투 — 둠: 영어 「Shall we redefine it with the contents of {1}?」, 독일어 「Sind Sie sicher, dass Sie … löschen möchten?」(도면층 상태·문자 스타일 삭제 물음), 「· 저장하지 않은 변경 있음」 영어·독일어 문장 꼴.
  (4) 시각 스타일 열쇠 「개념 모델」·「음영+윤곽」은 src에 없음(쓰이지 않음 — 지우지 않음). 원어민 검토 없음
- [x] 명령행 물음의 앞 조각(입력 줄 「물음 [」)과 통째(기록 줄 「물음 [고를 것] <기본>:」)를 같은 문장으로 — 사전 전체 짝 대조(324차, 323차 REVERT·XCLIP 꼴): 짝 언어마다 390, 고치기 전 어긋남 영어 106·일본어 145·중국어 95·독일어 171.
  언어마다 40곳 이하로 고침(값 영어 30·일본어 31·중국어 32·독일어 38 — 맞춰진 짝 32·43·35·41): 앞 조각 낱말 차례(「{0} Specify or」·「{0} 输入」·「(Abstandstyp) Eingabe」), 잘리거나 명사꼴·3인칭인 통째(「Select object or」·「尺寸线位置或」·「Configuration input」·「Legt … fest」),
  독일어 동사가 고를 것 뒤로 간 통째 12, 같은 사전 낱말(印刷範囲·アイソメトリック平面·ネスト·Titelblock·angeben·阵列·填充·参考), 대소문자·전각 ？만 다른 짝, 323차 보고 (2)의 IMAGECLIP·REFCLOSE·AUDIT 짝. 열쇠는 더하지 않음(9442).
  재발 막기 `tests/i18n-pair324.test.ts`(사전만 읽음 — 어긋난 짝 = 「아직 둔 것」 목록, 새로 어긋나거나 고쳐서 줄면 실패, 진짜 번역층 입력 줄·기록 줄 대조). 표는 CHANGELOG 324차 절
- [ ] 324차에 보고 두 것 — (1) 아직 어긋난 짝 366(앞 조각 161 — 목록은 `tests/i18n-pair324.test.ts` PENDING, 언어마다 영어 74·일본어 102·중국어 60·독일어 130): 한도(언어마다 40) 밖으로 차례대로 이어 갈 몫.
  (325차가 「옵션 입력 [」 통째 26과 자주 쓰는 명령의 짝을 고침 — 아래 325차 줄.) 가운데 한 번에 맞출 묶음 「옵션 입력 [」 통째 26(영어 「Enter an option」 7, 일본어 「オプション入力」 앞 조각 ↔ 「オプションを入力」 통째 19, 중국어 「选项输入」 10, 독일어 「Option」·「Optionseingabe」·「Optionen eingeben」 20 — 앞 조각을 바꿀지 통째를 바꿀지 언어마다 셈이 갈림).
  (2) 말투만 다른 짝(영어 관사 the·a·단복수, 일본어 「、または」 ↔ 「 または」·「を入力」 ↔ 「の入力」, 중국어 「或使用 [」·「请输入」) — 같은 문장으로 맞출지는 언어마다 꼴을 정한 뒤.
  (3) 근거가 갈리는 낱말 — 하지 않음: 일본어 연관 치수 関連 4·連想 2(AutoCAD 自動調整寸法은 사전에 0), 독일어 「제목 블록을 넣을 도면층」 Schriftfeld 둘 다(통째도 Schriftfeldblock), 중국어 해치 이중 双重·双向.
  (4) 323차 보고 (2)의 선종류 다시 정의 독일어 es·OVERKILL 「부분 겹침 결합」은 앞 조각·통째 짝 꼴이 아님(이번 대조 밖 — 그대로). 원어민 검토 없음
- [x] 명령행 물음 짝 맞추기 둘째(325차, 324차 보고 (1)): 「옵션 입력 [」 통째 26 갈래를 언어마다 같은 사전 다수 꼴로(영어 「Enter option [」·일본어 「オプションを入力 [」·중국어 「输入选项 [」·독일어 「Option eingeben [」 —
  독일어 「Option […] auswählen <」 꼴 포함), 자주 쓰는 명령(치수·해치·간격띄우기·COPY·ROTATE·TRIM/EXTEND·-LAYER·문자)의 짝을 같은 사전 낱말·앞 조각 꼴로(第二个·指定角的顶点·标记·markieren·Verteilen·angeben·フィレット(F)·Punkt auswählen (P)·読み込まれた·已加载的·材质·Zeilenabstand, 선종류 이름 Continuous는 옮기지 않음).
  값 영어 20·일본어 23·중국어 20·독일어 40(열쇠 9442 그대로). 어긋난 짝 366 → 261(앞 조각 161 → 141 — `tests/i18n-pair324.test.ts` 목록 줄임과 325차 기대). 표는 CHANGELOG 325차 절
- [ ] 325차에 보고 두 것 — (1) 아직 어긋난 짝 261(앞 조각 141 — `tests/i18n-pair324.test.ts` PENDING, 영어 57·일본어 70·중국어 41·독일어 93): 한도(언어마다 40) 밖으로 이어 갈 몫(배열 ARRAY·지시선·뷰포트·제목 블록 묶음 등).
  (2) 「옵션 입력 [」 기본값 없는 꼴(통째 짝 셈 밖 — 같은 앞 조각): 영어 「Enter an option [정렬…]」 1, 중국어 「选项输入」 3, 독일어 「Option […] auswählen:」·「Optionen eingeben」 8. 일본어 둘은 325차가 앞 조각과 함께 맞춤(290·293차 시험이 앞 조각 + 옵션으로 봄).
  (3) 독일어 같은 앞 조각의 기본값 없는 꼴·꼬리: 두 번째 치수보조선 [명령 취소(U)]: Verlängerungslinie, 치수선의 위치 [{0}]:·[M/T]: platzieren(고치기 전 festlegen 셋 : platzieren 셋 — 325차는 통째만 앞 조각 꼴로), 첫 번째 점 [보이지 않음(I)]:, 로드된 선종류 [?]·「로드된 선종류 이름 입력」 Zeilentyp(선종류는 Linientyp), 「로드된 선종류: Continuous」 Kontinuierlich(선종류 이름을 옮김).
  (4) 뜻을 고치거나 근거가 둘인 짝(한도 밖 — 다음): 독일어 「도면층 이름을 지정할 객체 선택」 앞 조각 dem ein Layername zugewiesen werden soll(객체의 도면층을 쓰는 뜻 — 통째 둘과 함께 3값), 그라데이션 패턴 이름(앞 조각 명사꼴 Eingabe des …·통째 동사 뒤),
  경계 세트 Begrenzungsgruppe·Grenzsatz(같은 사전 옵션 Umgrenzungssatz), 이중 해치 Soll … ↔ Möchten Sie …(같은 사전 Möchten 62·Soll 20), 플롯 기본 설정 Ploteinstellung 꼴, 영어 「이 플롯 기본 설정에 대한」 plot preset ↔ 물음 preference.
  (5) 말투만 다른 짝(관사·단복수·「、または」·「の」·「或使用」·「的」)과 근거가 갈리는 낱말(関連·連想, Schriftfeld, 双重·双向, Maßstab·Skalierung)은 324차 판단 그대로. 원어민 검토 없음
  (326차가 (2)·(3)·(4)를 고침 — 독일어 「로드된 선종류」 짝 밖 Zeilentyp·Kontinuierlich 넷은 아래 326차 줄. (1)은 261 → 168.)
- [x] 명령행 물음 짝 셋째(326차, 325차 보고 (1)~(4)): 뜻이 틀린 짝 먼저(독일어 DIM 도면층(L) 「도면층 이름을 지정할 객체」 — 고른 객체의 도면층을 쓰는데 「도면층 이름을 줄 객체」로 옮겨져 있었음,
  그라데이션 패턴 이름 Farbverlaufsmusternamen eingeben, 경계 세트 Umgrenzungssatz, 이중 해치 Möchten Sie, 플롯 기본 설정 영어 preference·독일어 Ploteinstellung), 「옵션 입력 [」 기본값 없는 꼴(영어 1·중국어 3·독일어 8)과 같은 앞 조각의 기본값 없는 꼴·꼬리,
  남은 짝은 앞 조각으로 시작하는 열쇠 갈래째 앞 조각과 같은 문장으로(영어 UNDO·REDIR·ISODRAFT·MVSETUP·LIMITS 등, 일본어 명사꼴과 らせん·番目の点·コーナー·測定, 중국어 项目·组·多重引线·撤销·界限, 독일어 고를 것 뒤 동사 꼬리).
  값 영어 22·일본어 39·중국어 31·독일어 39(열쇠 9442 그대로). 어긋난 짝 261 → 168(앞 조각 141 → 120 — `tests/i18n-pair324.test.ts` 목록 줄임과 326차 기대). 표는 CHANGELOG 326차 절
- [ ] 326차에 보고 두 것 — (1) 아직 어긋난 짝 168(앞 조각 120 — `tests/i18n-pair324.test.ts` PENDING, 영어 39·일본어 34·중국어 19·독일어 76): 독일어가 가장 많다(배열 그립 「Anordnung」·「Reihe」·「Array」 4, 자르기·축척 비율·용지·지시선 묶음 등 — 동사가 고를 것 뒤로 간 통째와 낱말 갈림), 한도(언어마다 40) 밖으로 이어 갈 몫.
  (2) 뜻 — 같은 사전 근거 없음: 중국어 「도면층 이름을 지정할 객체」 选择要分配图层名称的对象(도면층 이름을 줄 객체 — 독일어와 같은 뜻 거꾸로, 앞 조각·통째 셋이 같은 문장이라 짝 셈 밖), 일본어 플롯 기본 설정 「プロットの基本設定」 ↔ 「このプロット設定」(낱말 갈림).
  (3) 짝 밖(선종류 이름·낱말): 독일어 Zeilentyp 둘(「선종류 문자열 영역이 넘쳐 …」·「외부 참조 선종류는 이름을 바꿀 수 없습니다.」 — Linientyp가 같은 사전 122), Kontinuierlich 둘(「Continuous로 설정」·「선종류를 찾을 수 없어 Continuous로 두었습니다」 — 선종류 이름은 옮기지 않음).
  (4) 한도로 뺀 일본어 갈래: 「객체 선택 또는 [」(명사꼴 「オブジェクト選択または」 등 5값)·「추출 유형 입력 또는 객체 선택 사용 [」(2)·「축척에 대한 기준점 옵션 입력 [」(1). 말투만 다른 짝과 근거가 갈리는 낱말은 324·325차 판단 그대로. 원어민 검토 없음
- [x] 번역층의 첫 언어 알림 차례와 다섯 언어 화면 「한글 0」 재발 막기(327차, 다른 OpenCAD 앱 꼴): 첫 `languagechange` 알림을 화면 보기 시작 뒤로(받는 쪽이 같은 차례에 동기로 그린 앱 글도 옮김 — 이 앱의 받는 쪽 셋은 미뤄 그려 지금 남던 글은 없었음).
  `tests/i18n-screens327.test.ts`가 진짜 시작 길로 처음 화면·명령행·도면층/특성 창·정보 카드·상태 막대·도움말(F1)을 합성 DXF 둘로 그려 네 언어 한글 0을 본다. 그 시험이 찾은 23줄 가운데 LIST 결과 줄 18(틀이 잡는 앱 낱말을 먼저 화면 언어로, 사전 「델타」)과
  도면층 창 상태 단추 접근 이름 3(사전 틀 「{0} 켜짐」 등 여섯 — 반대쪽 꺼짐·동결·잠김 포함)을 고침. 사전 네 언어 열쇠 9442 → 9449. 표는 CHANGELOG 327차 절
- [ ] 327차에 보고 두 것 — (1) 시험 안 「아직 둔 것」 2(네 언어): 도면층 창 색 견본 제목 「색: {0}」(palettes.ts)의 색 이름(흰색 — colorText 앱 낱말), 도면층 필터 상태 줄 「{0}: n개 도면층 중 m개 표시」(layerfilter-core.ts)의 기본 필터 이름 「모두」(사용자 필터 이름 — 도면 글과 같은 자리) — 둘 다 틀이 잡은 앱 낱말이라 코드 몫. **328차가 고침**.
  (2) LIST처럼 줄을 찍을 때 먼저 옮기는 꼴(317차 AUDIT·327차 LIST)은 찍은 뒤 언어를 바꾸면 그 줄이 찍을 때의 언어로 남는다(한국어로 돌아가도) — 번역층이 틀의 잡은 값도 옮기는 길이 생기면 함께 볼 몫.
  **339·341차 판단으로 닫음**(이미 찍힌 기록 줄은 찍은 때의 글 그대로 — AutoCAD처럼, `tests/i18n-relabel341.test.ts` 머리 주석 — 342차 확인)
  (3) 시험이 그리지 않은 화면(대화 상자 — 옵션·도면층 관리자·플롯·문자 편집기, 리본 펼친 팝업, 바로 가기 메뉴, 배치 공간 탭)은 같은 훑기로 넓힐 다음 후보. **328차가 플롯·문자 스타일·치수 스타일·페이지 설정·리본 펼친 메뉴·바로 가기 메뉴·배치 공간을 넓힘**(나머지는 328차에 보고 두 것)
- [x] 「한글 0」 시험의 아직 둔 것 둘과 그리지 않던 화면 넷(328차): 도면층 창 색 견본 제목의 색 이름·필터 상태 줄의 기본 필터 이름과 「(반전)」을 틀에 넣기 전에 화면 언어로(도면 글 — 색책 이름·사용자 필터·외부 참조 이름은 그대로).
  `tests/i18n-screens327.test.ts`에 배치 공간(배치 탭·MVIEW 맞춤 뷰포트의 특성 창·LIST·배치 탭 메뉴)·바로 가기 메뉴(기본·편집·명령 모드)·리본 펼친 메뉴·대화 상자(문자 스타일·치수 스타일·페이지 설정 관리자·플롯)를 더하고, 찾은 둘(명령 모드 메뉴 「객체 스냅 재지정 ▸」·페이지 설정 설명 줄의 「없음」·방향)을 고침.
  `tests/i18n-keys328.test.ts`: 사전 열쇠는 한글이나 `{n}` 틀을 품는다(공용 규칙 9번). 사전 네 언어 열쇠 9449 → 9451. 표는 CHANGELOG 328차 절
- [ ] 328차에 보고 두 것 — (1) 아직 그리지 않은 화면: 옵션 대화 상자, 문자 편집기(MTEXT), 도면층 상태 관리자, 치수 스타일 「수정…」 하위 대화 상자의 탭들, 접힌 리본 패널 팝업(jsdom은 폭이 0이라 접히지 않음 — 내용은 리본 패널과 같은 몸), 알림(toast — 시험이 가짜로 둠). **329차가 알림 밖 다섯을 넓힘**(알림은 329차에 보고 두 것).
  (2) 사전 「가로」·「세로」는 Horizontal·Vertical 뜻 하나뿐이라 용지 방향을 틀 자리로 넘기는 다른 글이 있으면 같은 꼴로 남는다(328차는 페이지 설정 설명 줄만 방향을 품은 틀로) — 쓰는 곳을 코드로 가른 뒤 볼 몫(301차 공유 열쇠 보고와 같음). **329차가 쓰는 곳을 가르고 배치 마법사 라디오를 고침**
- [x] 「한글 0」 시험이 그리지 않던 화면 다섯과 「가로·세로」 뜻 갈림(329차): `tests/i18n-screens327.test.ts`에 접힌 리본 패널 팝업(리본 넘침·패널 폭·여백 흉내)·옵션 대화 상자·도면층 상태 관리자·치수 스타일 「수정…」(7탭)·문자 편집기(MTEXT)를 더하고,
  찾은 다섯 줄을 고침 — 접힌 패널 단추 「뷰·좌표 ▾」(제목과 「 ▾」를 다른 글 마디로), MTEXT 둘째 구석 기록 줄(기록 줄 틀), 편집기 글꼴 고르기의 앱 글꼴 이름(이름표를 먼저 옮기고 도면 글 지킴의 고르기 항목 규칙은 보이는 글도 값과 같을 때만).
  글꼴 이름 사전 값 오역(굴림 Roll·바탕 Background·궁서 Palace 등)을 Windows 글꼴 이름으로. 「가로」·「세로」를 쓰는 곳을 뜻(수평·수직 / 용지 방향 / 세로좌표)으로 갈라 배치 마법사 「방향」 라디오만 원문 「세로 방향」·「가로 방향」으로 나눔.
  `tests/i18n-orient329.test.ts`(사전만). 사전 네 언어 열쇠 9451 → 9454. 표는 CHANGELOG 329차 절
- [ ] 329차에 보고 두 것 — (1) 명령행 기록 줄(프롬프트 + 친 입력, app.ts 한 글 마디)은 「물음: {0}」 꼴 틀이 있어야 옮겨진다. 옵션 목록이 「…]:」로 끝나는 기본값 없는 물음 열쇠 207(영어 사전) 가운데 그 기록 줄 틀이 있는 것은 329차의 MTEXT 하나뿐이라,
  나머지는 친 입력이 붙으면 네 언어에서 한국어로 남을 것으로 본다(MTEXT 한 줄로 확인 — fileguard.ts translateTail은 「<기본값>:」 꼬리만 프롬프트 통째 열쇠로 옮긴다). 틀을 207개 더하기보다 translateTail이 「]:」 꼬리 + 친 입력도 같은 길로 옮기게 하는 코드 몫. **330차가 고침**(쌍점 + 빈칸에서 나눠 물음만 옮김 — MTEXT 틀은 둠).
  (2) 휴대폰 보기 모드 물음 카드 칩(mobileview.ts — 옵션 이름 홀로)에서 -PLOT 용지 방향 「세로」·「가로」가 수평·수직 낱말로 보일 수 있다 — 보기 모드는 명령행을 숨겨 -PLOT에 닿는 길을 찾지 못함.
  **342차 확인**: 카드 칩은 물음 옵션 조각(「세로(P)」·「가로(L)」 — 사전 Portrait·Landscape 꼴) 그대로이고 기본값 「세로」는 같은 이름 칩을 주 단추로 삼아 따로 그리지 않는다(mobileview.ts promptParts) — 수평·수직 낱말이 칩에 오지 않음.
  (3) 세로좌표(ordinate) 열쇠의 zh 垂直坐标·DIM 물음 垂直(O)·de Vertikale Koordinaten(O)은 「수직」 뜻 낱말 — 열쇠가 갈라져 있어 값 대조 차수 몫. **331차가 고침**(같은 사전의 세로좌표(O) 낱말).
  (4) 편집기 글꼴 이름: 편집기가 열린 채 화면 언어를 한국어로 바꿨다가 다른 언어로 돌아가면 앱 글꼴 이름이 한국어로 남는다(그때 보이는 글 = 값 = 원문이라 도면 글로 봄) — 드문 길.
  (5) 알림(toast)은 「한글 0」 시험이 가짜로 둔다. 틀 「뷰{0}」(en View{0}·de Anzeigen{0})처럼 앞 낱말 하나 + {0} 틀은 다른 「뷰…」 글도 먼저 잡을 수 있어 쓰는 곳을 볼 몫. **331차가 틀 쪽을 고침**(넷 가운데 쓰는 곳 없는 셋을 지움 — 알림은 그대로 남음).
- [x] 명령행 기록 줄(물음 + 친 입력)의 한국어(330차): 도면 글 지킴(fileguard.ts translateTail)이 기본값 꼬리 없는 줄을 쌍점 + 빈칸 자리(뒤에서부터)에서 나눠, 앞이 물음 통째 열쇠로 한국어 없이 옮겨지면
  그 번역 + 친 입력 그대로(쌍점 붙은 열쇠가 없으면 쌍점 앞까지 + 원문 쌍점). 친 입력은 사전 낱말이어도 옮기지 않는다(명령행이 받는 글 그대로 — 옵션은 글자·한국어 원문 이름만 받음).
  `tests/i18n-asked330.test.ts`(사전만 — 「…]:」 물음 197 × 네 언어), `tests/i18n-screens327.test.ts`에 LINE·RECTANG 기록 줄 걸음. 새 사전 열쇠 없음(9454). 표는 CHANGELOG 330차 절
- [ ] 330차에 보고 두 것 — (1) 틀 열쇠 꼴 「…]:」 물음(「{0} 지정 또는 […]:」 등 10)은 앞 글을 틀이 잡아 옮기지 않으므로(공용 번역기 — 잡은 값 그대로), 앞 글이 앱 낱말이면 기록 줄에서도 그 낱말이 한국어로 남을 수 있다 — 쓰는 곳을 볼 몫. **331차가 고침**(통째 열쇠 없는 넷을 물음 줄처럼 조각마다 — 물음 줄도 한국어인 둘은 331차에 보고 두 것).
  (2) 쌍점 붙은 열쇠가 없는 물음은 원문 쌍점(:)을 붙인다 — 일본어·중국어 사전 꼴은 전각 「：」(117차 기본값 꼬리 길도 원문 꼬리를 붙이는 같은 꼴). **331차가 고침**(사전 셈으로 전각이 다수인 중국어만 「：」 — 일본어는 반각이 다수).
  (3) 글을 받는 물음(allowText)에 점으로 읽히지 않는 글·수를 치면 기록 줄을 찍지 않는다(app.ts onInput — 번역이 아니라 기록 몫, 이번 차수 밖).
- [x] 330·329차가 보고 둔 다국어 꼴 넷(331차): 기본값 없는 물음의 기록 줄에 붙이는 쌍점을 화면 언어 사전의 물음 꼴로(fileguard.ts — 코드 안 표, 중국어 「：」),
  틀 열쇠 꼴 「…]:」 물음 10을 채우는 실제 물음 35 가운데 통째 열쇠가 없어 틀이 앞 낱말·옵션 목록을 그대로 끼우던 넷(간격띄우기 면의 점 둘·-RENAME·표 셀 정렬)을 물음 줄처럼 조각마다 옮김.
  세로좌표 zh 垂直坐标·QDIM 垂直(O)·de Vertikale Koordinaten (O)를 같은 사전의 세로좌표(O) 낱말로, 간격띄우기 「양쪽(B)」 zh 仅显示·de Nur를 같은 물음 틀의 两者·Beide로.
  「한글 낱말 + {0}」 틀 넷 가운데 쓰는 곳 없는 「뷰{0}」·「블록{0}」·「설정{0}」을 지우고(기본 이름 꼴 — 입력 칸 값) REDIR 줄이 쓰는 「스타일{0}」 값의 빈칸을 고침.
  `tests/i18n-ask331.test.ts`(사전과 번역층만). 사전 네 언어 열쇠 9454 → 9451. 표는 CHANGELOG 331차 절
- [ ] 331차에 보고 두 것 — (1) -VPORTS 저장·복원·삭제할 이름 물음(vports.ts `${verb} 뷰포트 구성의 이름 입력 또는 [?]:`)은 앞 조각 열쇠가 없어 앞 조각 틀이 「저장할」 등을 그대로 끼워 물음 줄·기록 줄 모두 한국어가 남는다 —
  물음 셋을 통째 원문(「저장할 뷰포트 구성의 이름 입력 또는 [?]:」 꼴)으로 쓰고 열쇠를 더할지(새 열쇠), 앞 낱말을 옮겨 끼울지 정할 몫. **333차가 고침**(앞 조각 셋을 네 사전에 — 기록 줄은 331차 조각 길).
  (2) PEDIT 폴리선 옵션 물음(modify2-pedit.ts 252 「옵션 입력 [${…}]:」)의 옵션 낱말 열기(O)·정점 편집(E)·스플라인 곡선(S)·비곡선화(D)·반전(R)·선종류생성(L)은 사전에 열쇠가 없어 물음 줄 단추부터 한국어 — 빠진 번역(값 차수) 몫. **333차가 고침**(같은 사전 다중 PEDIT 물음 값 근거).
  (3) REDIR 목록·결과 줄의 「외부 참조 ⁨이름⁩: ⁨경로⁩」·「이미지 …」는 틀이 없어 네 언어에서 한국어로 남는다(스타일 줄만 「스타일{0}」이 옮김) — 「{0} {1}: {2}」 꼴 틀이 아니라 종류별 틀을 더할 몫.
  **339차가 고침**(종류 이름을 화면 언어로 끼움 — express-draw.ts 목록·결과 줄, 342차 확인)
  (4) zh 「세로좌표」(坐标)는 「좌표」(坐标) 값과 같아진다(일본어 사전도 같은 꼴 座標) — 거꾸로 찾기가 이 낱말로 원문을 되찾는 자리가 생기면 볼 몫.
  (5) 중국어 기록 줄은 전각 「：」 뒤에도 친 입력 앞 빈칸을 둔다(330차 통째 열쇠 길과 같음 — MTEXT 기록 줄 틀은 「：{0}」 빈칸 없음).
- [x] 「한글 0」 시험 한 파일이 시험 조각 바닥을 정하던 것(332차 — CI 13차): `tests/i18n-screens327.test.ts`(CI 93.6초 — #380)를 언어마다
  `tests/i18n-screens327-{ko,en,ja,zh-CN,de}.test.ts`로 나누고 그리는 길·흉내·걸음·「아직 둔 것」은 도움 모듈 `tests/i18n-screens327-shared.ts`로(시험 이름 셋 그대로, it 3 → 11 모두 통과).
  로컬 44.6초 한 파일 → 7.1~8.9초 다섯. 무게표에서 옛 파일을 빼고 새 다섯을 로컬 × 1.5로. 표는 CHANGELOG 332차 절
- [x] 331차가 보고 둔 물음 둘과 시험의 횟수 기다림(333차 — CI 14차 몫): -VPORTS 저장·복원·삭제할 이름 물음의 앞 조각 셋(같은 사전의 UCS 복원 물음 꼴 + 「뷰포트 구성」 + VPORTS 옵션 낱말),
  PEDIT 옵션 낱말 여섯(같은 사전 다중 PEDIT 물음 값 — 옵션 글자는 그대로)을 네 사전에 더해 물음 줄·기록 줄을 네 언어 한글 0으로(한국어 화면 그대로, 사전 9451 → 9460, `tests/i18n-ask333.test.ts` — 진짜 명령행 물음 줄,
  `tests/i18n-ask331.test.ts`의 「아직 둔 것」 일곱을 뺌). 횟수 기다림 일곱 줄(i18n-filetext·selmethod 다섯·startup)을 조건 + 마감 3초로. 표는 CHANGELOG 333차 절
- [ ] 333차에 보고 두 것 — (1) `tests/polish/real-app.ts` settle의 마이크로태스크 20번 둘은 공용 규칙 13번 꼴로 바꾸지 않았다: 줄 비우기(setImmediate)로 바꾼 판이 묶어 돌린 시험에서
  `tests/direct/viewlink242.test.ts`(settle 한 번 뒤 그리기 틀 한 번만 돈 상태를 봄)를 깨뜨림(따로는 통과 — 고리를 넘길 때의 단계에 따라 둘째 틀이 settle 안에서 돎). 마이크로태스크 차례는 부하와 무관 — 함수 주석에 까닭.
  (2) 물음 줄 끝 조각 「]:」은 번역층이 ja 「] を入力:」·de 「] ein:」·zh 「]：」로 옮기는데 기록 줄(331차 조각 길)은 「]」 + 그 언어 쌍점이라 「]」 뒤 꼬리가 두 줄에서 갈린다(ja는 앞 조각 「…を入力 [」와 겹쳐 「を入力」 둘).
  **334차가 고침**(끝 마디를 그 언어 다수 꼴로 정함 — 거꾸로 찾기가 en 「] 입력:」을 되찾던 것, 한국어 「] 입력:」 포함. 휴대폰 카드 물음도 같은 조각 길).
  (3) PEDIT 옵션 단추 칩의 이름(홀로 쓴 낱말 열쇠)은 물음 옵션 값과 다르다 — en 비곡선화 Decurved·반전 Reversal, zh 비곡선화 非曲面(「곡면 아님」 뜻) — 값 차수 몫.
  **334차가 고침**(칩은 물음 옵션 조각 그대로라 이미 같은 열쇠 — 칩에 보이지 않는 이름 열쇠 가운데 PEDIT만 쓰는 비곡선화·선종류생성을 옵션 값으로, 공유 열쇠 반전 등은 그대로).
  (4) 틀 「{0} 뷰포트 구성의 이름 입력 또는 [」·「{0} 뷰포트 구성의 이름 입력 또는 [?]:」은 채우는 곳이 셋뿐이라 앞 조각 열쇠 뒤로 결과가 쓰이지 않는다 — 지울지(11번 확인, ask331의 틀 열 개 셈).
  **334차가 고침**(네 사전에서 지움 — 9460 → 9458).
  (5) `tests/script/selmethod.test.ts`의 한 번 기다림(`await Promise.resolve()` 하나 — 139·141·145·146줄)은 이번 목록 밖.
  (342차: 마이크로태스크만 비우는 기다림이라 (1)과 같은 꼴 — 공용 규칙 13번 예외로 바꾸지 않음으로 닫음)
- [x] 333차가 보고 둔 다국어 꼴 셋(334차): 물음 줄 끝 마디 「]:」을 그 언어 사전 다수 꼴(기본값 없는 「…[…]:」 물음 값 — en·ja·de 「]:」, zh 「]：」, 한국어 원문)로 정해
  거꾸로 찾기가 「] 입력:」을 되찾던 것(ja 「] を入力:」·de 「] ein:」·한국어 「] 입력:」)을 막고, 기록 줄 조각 길은 「]」 뒤 마디를 물음 줄처럼, 휴대폰 카드 물음(통째 열쇠 없는 11)은 끝 쌍점에서도 나눠 같은 문장으로.
  PEDIT 칩은 물음 옵션 조각 그대로(같은 열쇠) — 칩에 보이지 않는 이름 열쇠 비곡선화·선종류생성을 옵션 값으로(zh 非曲面 오역 포함). 쓰이지 않는 -VPORTS 틀 둘을 지움(사전 9460 → 9458).
  `tests/i18n-tail334.test.ts`(진짜 명령행 물음 줄·기록 줄·휴대폰 카드 물음, 다섯 언어). 표는 CHANGELOG 334차 절
- [ ] 334차에 보고 두 것 — (1) 통째 열쇠가 있는 「…]:」 물음은 기록 줄이 통째 값을, 물음 줄이 조각(끝 마디 다수 꼴)을 쓴다 — 통째 값의 끝이 다수 꼴과 다른 것(de 「… [?] ein:」 꼴 37·ja 「]：」 9·zh 「]:」 44, 지운 틀 뺀 셈)은
  두 줄 꼬리가 갈린다(이번 차수 전에도 갈림 — en 사전이 등록되면 de 물음 줄이 「] ein:」이라 나머지 169와 갈렸다). 값을 그 사전 다수 꼴로 맞출지(값 차수 — 324차 짝 꼴) 정할 몫.
  **335차가 고침**(일본어 아홉 — 값 끝을 다수 꼴 「]:」로. 중국어 「]:」 44·독일어 「… [?] ein:」 37은 30곳이 넘어 「335차에 보고 두 것」).
  (2) 홀로 쓴 이름 열쇠 가운데 반전(en Reversal·de Umkehrung — REVERSE 명령 이름·문자 스타일 표준 검사 깃발과 함께 씀)·닫기(zh 关闭 — 창 닫기)·결합(de Verbinden)·스플라인(zh 样条曲线)·명령 취소(ja コマンドの取り消し)는
  PEDIT 옵션 값과 다르나 다른 명령·화면과 함께 쓰는 열쇠라 그대로 — 칩에는 보이지 않는다(한국어 이름 견주기만).
  (3) 한글 없는 글 마디는 번역층이 거꾸로 찾기를 거친다 — 값이 기호뿐인 열쇠(en 「] 지정:」·「] 입력:」 → 「]:」)는 그 글을 다른 열쇠로 되돌리는 표적이 된다. 이번에는 물음 줄 끝 마디 「]:」만 막았다.
  **335차가 고침**(글자 없고 도면 글 표시 없는 마디는 어느 요소·속성에서나 원문 그대로 — 도면 글 지킴 고리 한 줄).
- [x] 334차가 보고 둔 다국어 꼴 둘(335차): 글자(모든 문자 체계) 없는 글 마디는 거꾸로 찾기를 거치지 않고 원문 그대로(사전의 글자 없는 값 — en 9·ja 1·zh 7·de 6, 「]:」·「]：」 밖은 틀 값 —
  과 같은 마디가 「] 입력:」·「{0}할」 꼴 다른 열쇠의 번역으로 바뀌던 것, 한국어 화면의 「] 입력:」 포함). 일본어 통째 물음 값 아홉의 끝 「]：」을 다수 꼴 「]:」로(물음 줄·기록 줄·휴대폰 카드 같은 꼬리).
  `tests/i18n-symbol335.test.ts`(값 목록 고정·다섯 언어 네 자리·진짜 명령행). 표는 CHANGELOG 335차 절
- [ ] 335차에 보고 두 것 — (1) 통째 「…]:」 물음 값의 끝 꼴이 다수와 다른 것: 중국어 「]:」 44(다수 「]：」 158), 독일어 「… oder [?] ein:」 37(다수 「]:」 169 — 동사가 끝에 오는 문장이라
  문장을 다시 써야 함) — 30곳이 넘어 언어 하나(일본어)만 고쳤다. 기록 줄·휴대폰 카드(통째 값)와 물음 줄(조각) 꼬리가 갈린다.
  **336차가 고침**(중국어 44 — 값 끝 한 글자를 다수 꼴 「]：」로. 독일어 37과 옵션 괄호 없는 중국어 값 4는 「336차에 보고 두 것」).
  (2) 335차에 끝을 맞춘 일본어 아홉 가운데 일곱은 옵션 괄호가 전각 「（B）」(같은 사전 「…]:」 값 반각 183 · 전각 7) — 기록 줄 옵션 괄호가 물음 줄 단추(반각)와 갈린다.
  **336차가 고침**(일곱의 옵션 괄호를 반각으로 — 옵션 밖 「（0）」은 그대로).
  (3) 글자가 라틴 한두 자뿐인 값(On·No·AM 꼴 — en 14·zh 2·de 12)은 거꾸로 찾기를 막지 않았다(언어 쪽 HTML의 옮긴 글을 원문으로 되돌리는 길 — 원문 쪽 라틴 글과 가를 수 없음).
  (4) 규칙은 도면 글 지킴 고리(편집기 조각)에 있어 편집기를 열기 전 처음 화면에는 걸리지 않는다 — 지금 그 화면에 글자 없는 사전 값과 같은 마디는 없다(시험이 값 목록을 고정 — 새 값이 생기면 실패).
- [x] 335차가 보고 둔 통째 물음 꼴 둘(336차): 중국어 기본값 없는 「…[…]:」 물음 값 44의 끝 「]:」을 다수 꼴 「]：」로(이번 차수만 한 언어 44곳 — 값 끝 한 글자),
  일본어 일곱의 전각 옵션 괄호를 같은 사전 다수 꼴 반각으로 — 물음 줄·기록 줄·휴대폰 카드가 같은 꼬리·같은 괄호. 끝 꼴은 언어마다 하나(어긋나는 것은 아직 둔 것 목록과 같아야 함)라는
  시험을 `tests/i18n-symbol335.test.ts`에 더함. 표는 CHANGELOG 336차 절
- [ ] 336차에 보고 두 것 — (1) 독일어 「… oder [?] ein:」 꼴 37(동사가 끝에 오는 문장 — 문장을 다시 써야 함, 다음 차수 몫)과 중국어 옵션 괄호 없는 값 4(「指定起点角度或使用参数 (P)：」·
  「指定起始参数或角度(A):」·「多行选择或撤销 (U)：」·「指定移动点或退出 (X):」 — 물음 줄 조각 꼴 「… [옵션]：」로 문장을 다시 써야 함)은 시험 「아직 둔 것」 목록으로 고정했다.
  (2) 일본어 「객체 선택 또는 [연관해제됨(D)]:」 통째 값의 옵션 낱말 関連付け解除가 옵션 조각 값 関連解除済み(D)와 갈린다(이번은 괄호만).
  (3) 중국어 물음 줄 「단 높이 지정 또는 [종료(X)]:」이 「指定 단 높이 或 [退出(X)]：」로 보인다(앞 조각이 「{0} 지정 또는 [」 틀로 잡혀 한국어가 남는 것으로 보임 — 시험 중에 봄, 같은 꼴의 다른 물음은 셀 몫).
  또 물음 줄(조각)과 기록 줄(통째)의 문장 꼴이 다른 짝(「放置尺寸线或」 ↔ 「指定尺寸线位置或」, 「锁定视口」 ↔ 「锁定视图」, 「多 (M)」 ↔ 「多个(M)」 등)은 324차 짝 몫으로 남는다.
  **337차가 고침**(앞 조각 「단 높이 지정 또는 [」·「단 폭 …」·「단 간격 …」은 통째 열쇠가 없어 틀 「{0} 지정 또는 [」가 잡았다 — 네 언어 모두. 전수로 이 셋뿐. 짝 몫은 그대로).
- [x] 336차가 보고 둔 물음 줄 앞 조각(337차): 여러 단 MTEXT 묶음 그립 물음 셋의 앞 조각이 통째 열쇠 없이 틀 「{0} 지정 또는 [」에 잡혀 {0} 자리에 한국어가 남던 것(네 언어 물음 줄 —
  기록 줄·휴대폰 카드는 통째 열쇠라 옮겨짐)을, 같은 사전의 통째 값에서 「[」까지를 앞 조각 열쇠로 더해 고쳤다(9458 → 9461 — 틀은 원문 조각과 같은 문장 꼴이라 그대로).
  물음 열쇠 앞 조각 413 가운데 통째 열쇠가 빠진 것은 이 셋뿐(311은 빠지면 틀이 잡음). `tests/i18n-front337.test.ts`(진짜 명령행 다섯 언어·앞 조각마다 네 언어 한글 0과 통째 열쇠). 표는 CHANGELOG 337차 절
- [ ] 337차에 보고 두 것 — (1) 시험은 사전의 물음 열쇠에서 앞 조각을 모은다 — 통째 물음 열쇠가 사전에 없는 명령 물음(코드가 낱말을 끼워 만드는 `${…} 지정 또는 [` 꼴 등)의 앞 조각은 그 밖이다(331차 표의 틀 채움 물음 꼴).
  (2) 독일어 물음 줄 옵션 조각 「Beenden (X)」(종료(X) 값)과 통째 값의 「[Beenden(X)]」 빈칸이 갈린다(단 폭·단 간격·단 높이 — 324차 짝 몫, 이번은 앞 문장만 맞춤).
  (3) 독일어 앞 조각 「단 간격 지정 또는 [」·「열 간격 지정 또는 [」 값이 같다(Spaltenabstand — 통째 값부터 같은 낱말, 다른 객체의 그립이라 한 화면에 함께 나오지 않음).
  **338차가 고침**((1) — 소스의 템플릿 물음 꼴 140을 끼우는 값으로 채워 본 전수: 한국어가 남던 것은 PEDIT 점 걷기 앞 조각 둘·꼬리 있는 물음의 기록 줄 일곱·TCASE 기본값 하나).
- [x] 337차가 보고 둔 코드가 낱말을 끼워 만드는 물음(338차): 소스(한 줄 템플릿 · 한글 · `${` · 옵션 목록)의 물음 꼴 140(앞 조각에 끼움 24·옵션 목록 3·꼬리에만 113)을
  끼우는 값(삼항 문자열·부르는 곳의 물음·const·상수 표·도면 글 자리)으로 채운 물음 378 — PEDIT 스플라인 점 걷기 둘은 앞 조각 열쇠가 없어 물음 줄부터 틀 {0}에 한국어(앞 조각 열쇠 둘 × 네 사전, 9461 → 9463),
  플롯 축척 셋·옵션을 끼운 뷰포트 물음 둘·도면 글 이름을 끼운 축척 재정의 물음은 물음 줄만 옮겨지고 기록 줄·휴대폰 카드가 통째 틀에 잡혀 한국어(기본값 꼬리가 있는 물음도 물음 줄과 같은 조각 번역을 견줌 —
  도면 글 표시가 조각마다 닫히면 나눔), TCASE 기본값 「문장 대소문자」는 옵션 이름과 달라 한국어(앱 낱말이라 화면 언어로 끼움). `tests/i18n-front337.test.ts`(338차 절 — 소스 꼴 전수·진짜 명령행 여섯). 표는 CHANGELOG 338차 절
- [ ] 338차에 보고 두 것 — (1) 물음이 아닌 결과·알림 줄(ctx.print)도 앱 낱말을 끼운다(「객체 {n}개를 ${CASE_LABEL}(으)로 바꿨습니다.」·「참조되지 않은 ${noun}이(가) 없습니다.」 꼴) — 틀 {0}이 끼운 낱말을 옮기지 않으면 한국어가 남는다(이번 시험은 옵션 목록이 있는 물음만 봄).
  (2) uiText로 끼운 낱말은 물음을 만든 때의 언어다 — 물음이 떠 있는 동안 언어를 바꾸면 다음 물음까지 앞 언어로 남는다(TCASE 기본값 — 328차 꼴과 같음).
  (3) 시험이 꼬리(기본값 꺾쇠·「]」 뒤)의 식 가운데 상수 표가 아닌 것(fmt(…)·`modeLabel[…] ?? …`·지역 배열)은 수 「1」로 채운다 — 그런 자리에 앱 낱말이 오면 보지 못한다. 여러 줄에 걸친 템플릿·한 줄 밖에서 이어 붙인 물음도 스캐너 밖.
  **339차가 고침**((1) — 결과·알림 줄 꼴 763을 채운 줄 1149 가운데 한국어가 남던 129를 0으로, 둔 것 12는 「339차에 보고 두 것」). (2)는 표로만 보고 남김(339차에 보고 둠).
  (2)는 **341차가 고침**(물음 다시 만들기 — PointOptions.relabel). (3)은 반쯤(342차 확인: 340차 표 찾기가 꼬리 자리에도 쓰여 `names[mode]` 꼴은 대표 값으로 채우나, fmt(…)·지역 배열 식은 여전히 수 「1」이고 여러 줄·한 줄 밖 물음은 스캐너 밖)
- [x] 338차가 보고 둔 코드가 낱말을 끼워 만드는 결과·알림 줄(339차): 소스(src/app 한 줄 템플릿 · 한글 · `${` · print·say·toast·warn에 넘김, 옵션 목록 꼴 뺌)의 결과·알림 줄 꼴 763을
  끼우는 값(338차 규칙 + `.padEnd(…)` 안의 식·「??」「||」 두 쪽·한글을 돌려주는 함수 값 표)으로 채운 줄 1149 — 명령행 틀이 {n} 자리를 옮기지 않아 끼운 앱 낱말(설정 값·예/아니오·객체 종류·공간·모드·모양 이름)과
  덧붙인 문장 조각이 네 언어에서 한국어로 남던 129를, 그 자리를 화면 언어로 끼워(uiText — src/app 29파일) 고쳤다. 이은 낱말 목록을 돌려주는 함수 셋(REDIRMODE·복원 특성·SETBYLAYER 활성 설정)은 낱말마다 옮기는 함수를 받고,
  배열 항목 이름표는 틀 끝 자리의 레벨 조각을 따로 옮긴다. 사전 바꿈 없음. `tests/i18n-front337.test.ts`(339차 절 — 소스 꼴 전수·진짜 명령행 여섯). 표는 CHANGELOG 339차 절
- [ ] 339차에 보고 두 것 — (1) 틀·조각 열쇠가 없거나 동사 조각·종류 목록을 끼우는 결과 줄 열둘(front337 PENDING339): blkcmds-xref 블록 이름이라 외부 참조 이름을 바꾸는 안내 둘 · cadstandards 표준 검사 요약 ·
  dashcmds-tables 소거 미지원·-STYLE 「재정의했습니다/저장했습니다」 · editcmds2-query 「 — 도면이 비어 있습니다」 · express-draw 내려받음·평면화 「건너뜀: 」 · filecmds-export 모형 객체 · designcenter 셋(종류 목록의 「개」·함께 가져온 정의·뺀 것).
  (2) 338차 (2) 그대로 — 언어를 바꿀 때 떠 있는 물음을 다시 그리지 않는다(명령행은 `languagechange`를 듣지 않고, 다시 그려도 uiText로 끼운 낱말은 물음을 만든 때의 언어라 거꾸로 찾기가 원문을 찾지 못함 —
  물음 함수를 다시 부르거나 끼운 낱말에 원문을 다는 길이 필요해 작지 않음).
  (3) 스캐너는 소문자 이름 상수 표·멤버 값(`names[mode]` — 그립 모드 「신축/이동/…」, DBLIST 특성 이름 `row.k`)을 수로 채운다 — 그런 자리의 한국어는 보지 못한다.
  (4) 「(주석)」의 영어 값이 「(Note)」다(이 자리는 주석(annotative) 뜻 — 다른 쓰는 곳과 함께 값을 고쳐야 함).
  **340차가 고침**((1)(3)(4) — 열둘을 모두 풀고, 스캐너가 소문자 표·표 찾기·멤버 값을 따라가 한국어가 남던 줄 101을 더 찾아 0으로, 「(주석)」 네 값을 annotative 낱말로). (2)는 그대로 둠(340차에 보고 둠). (2)는 **341차가 고침**(342차 확인).
- [x] 339차가 보고 둔 결과 줄 열둘·스캐너가 수로 채우던 이름 표·「(주석)」(340차): 열둘 가운데 다섯은 열쇠가 이미 있었다(외부 참조 이름 안내 둘·.lin 내려받음은 도면 글 가둠을 사전 틀과 같게,
  -PURGE 미지원·빈 도면 DBLIST는 시험 대표 값 바로잡음·통째 문장), 일곱은 끼운 문장·종류 목록을 화면 언어로(종류 목록은 낱말을 옮긴 뒤 「{0} {1}개」 틀) 또는 동사 조각을 통째 문장 둘로(-DIMSTYLE·IMPORT — 한국어 「재정의습니다」도 바로잡음).
  스캐너 확장(소문자 표 `names[mode]`·`TABLE.find(…)?.특성`·한글을 넣는 멤버 값·한글 없는 템플릿에 앱 낱말을 끼우는 줄)으로 DBLIST 특성 값·저장 형식 이름·MLEDIT 도구 이름·다기능 그립 머리·그립 모드 「(다중)」(339차가 통째 열쇠를 잃게 한 것)을 고침.
  사전 새 열쇠 여섯 × 네 사전(9463 → 9469). 「(주석)」 = Annotative·異尺度対応·注释性·Beschriftung. `tests/i18n-front337.test.ts`(340차 — 스캐너 확장·「(주석)」 절). 표는 CHANGELOG 340차 절
- [ ] 340차에 보고 두 것 — (1) 339차 (2) 그대로 — 언어를 바꿀 때 떠 있는 물음을 다시 그리지 않는다.
  (2) 이제 쓰는 곳이 없어 보이는 열쇠: 「{0}의 모형 객체 {1}개로 블록 "{2}"을(를) {3}습니다.{4}」·「치수 스타일 "{0}"을(를) {1}. 현재 치수 스타일입니다.」(동사 조각 틀)·저장 형식마다의 「{0}을(를) <형식 이름> 형식으로 저장했습니다(…)」 틀(형식 이름을 먼저 옮기게 됨) — 지울지는 11번 확인(두 걸음 조립·HTML) 뒤에.
  (3) 오류 글 멤버(`e.message`·`sys.error` 등 41)는 339차 규칙대로 수로 채운다 — 앱이 던지는 한국어 오류 글이 끼면 한국어로 남을 수 있다.
  (4) 저장 손실 확인 대화 상자(save.ts confirmSaveLosses의 ask)는 형식 이름을 한국어 그대로 넘긴다(화면 번역층 몫 — 이번은 명령행 줄만). 스캐너는 여전히 한 줄 템플릿만 본다(여러 줄로 나눈 print는 밖).
  **341차가 고침**((1) 떠 있는 물음 다시 그리기 · (2) 열쇠 여덟 지움 · (3) 특성 팔레트 입력 오류 줄 — 나머지 오류 글 멤버는 까닭과 함께 둠 · (4) 다섯 언어로 그려 고칠 것 없음을 확인). (4)의 스캐너가 한 줄 템플릿만 보는 몫은 남음(342차 확인).
- [x] 340차가 보고 둔 떠 있는 물음·쓰는 곳 없는 열쇠·오류 글 멤버·저장 손실 창(341차): 언어를 바꾸면 번역층은 글 마디의 원문으로 다시 옮겨 한국어 원문만으로 된 물음(옵션 목록·도면 글)은 이미 다시 그려졌고,
  코드가 화면 언어로 끼운 낱말이 든 물음(TCASE 기본값)만 앞 언어로 남았다 — 점 물음에 다시 만드는 함수(PointOptions.relabel)를 두고 App.relabelPrompt가 languagechange에서 물음 줄·휴대폰 카드·커서 옆 안내를 다시 그린다(기록 줄은 찍은 때 그대로).
  쓰는 곳이 0이 된 열쇠 여덟(동사 조각 틀 둘·형식마다 저장 틀 여섯) × 네 사전을 지우고, 오류 글 멤버 42자리 가운데 특성 팔레트 입력 오류 줄(틀 {0} 자리 칸 이름이 한국어 — 앱 낱말)만 고침(틀 열쇠 둘 × 네 사전, 9469 → 9463).
  열지 못한 까닭·동적 블록 입력 오류·저장 손실 창은 네 언어 한글 0, 잡은 오류 글 33자리는 339차 규칙대로 둠. `tests/i18n-relabel341.test.ts`. 표는 CHANGELOG 341차 절
- [ ] 341차에 보고 두 것 — (1) TCASE 옵션 낱말이 휴대폰 카드(통째 물음 값)와 물음 줄(옵션 조각 값)에서 갈린다(en 「Case switch (G)」·「Toggle case (G)」, ja 「反転(G)」·「大文字/小文字の切り替え(G)」, de 「wechseln」·「umschalten」 — 324차 짝 몫).
  (2) 동적 블록 대화 상자의 확인 글(form validate 「이름: 문장」)과 다른 대화 상자의 같은 꼴은 보지 않았다. (3) getEntity·getSelection 물음에는 relabel이 없다 — 앱 낱말을 끼우게 되면 같은 꼴로 더한다(시험이 막는다).
  **342차가 고침**((1) 네 사전에서 TCASE 옵션 낱말을 한 낱말로 · (2) 대화 상자 확인 글 「이름: 문장」 열 자리를 다섯 언어로 그려 이름표가 앱 낱말인 셋을 화면 언어로 — (3)은 그대로).
- [x] ROADMAP 「보고 두 것」 감사와 341차가 보고 둔 둘(342차): 320~341차 「보고 두 것」 21절 79줄을 지금 코드·시험·사전(grep·jq)으로 다시 가름 — 풀림 34·반쯤 10·남음 35.
  뒤 차수가 풀었거나 판단으로 닫혔는데 줄이 그대로였던 열하나(323 (2)·327 (2)·329 (2)·331 (3)·333 (5)·338 (2)(3)·339 (2)·340 (4)·341 (1)(2))에 풀림·남은 부분을 적음(측정 메모·판단 기록 글은 그대로, 320차 앞 159절은 범위 밖).
  TCASE 옵션 낱말: 휴대폰 카드·기록 줄(통째 값)과 물음 줄 단추(옵션 조각 값)·모드 이름표 「대소문자 전환」을 같은 낱말로(영어 Toggle case, 일본어 切り替え·文頭, 중국어 빈칸, 독일어 Kleinbuchstaben·Großbuchstaben·umschalten — 값 7, 열쇠 9463 그대로).
  대화 상자 확인 글 「이름: 문장」 열 자리를 다섯 언어로 그려, 칸 이름표·까닭 글(앱 낱말)을 틀 {0}에 한국어로 끼우던 셋 — 폼 숫자 칸(이름표 50)·ARCTEXT 칸 여섯·이름 바꾸기 까닭 글 — 을 화면 언어로 끼워 네 언어 228줄 → 0(도면 글 이름은 그대로).
  `tests/i18n-relabel341.test.ts`(342차 절). 표는 CHANGELOG 342차 절
- [ ] 342차에 보고 두 것 — (1) 감사에서 남은 것 가운데 코드 몫: 글을 받는 물음(allowText)의 기록 줄(330차 (3)), 중국어 기록 줄 「： 」 뒤 빈칸(331차 (5)), getEntity·getSelection relabel(341차 (3)), 시험 스캐너의 fmt(…)·지역 배열·여러 줄 물음(338차 (3)·340차 (4)).
  (2) 값 몫(324차 짝 꼴): 「객체 선택 또는 [연관해제됨(D)]:」 통째 옵션이 조각과 갈림 — 일본어 関連付け解除 ↔ 関連解除済み(D)(336차 (2)), 중국어 「未关联 (D)」 ↔ 「非关联(D)」(342차에 봄).
  (3) 고친 대화 상자 확인 글 셋은 화면 언어 글을 끼우므로, 확인 글이 떠 있는 채 언어를 바꾸면 다음 「확인」까지 앞 언어 이름이 남는다 — 대화 상자의 뒤 막이 화면을 덮어 열린 동안 언어 메뉴를 누를 수 없어 드묾(341차 특성 팔레트 줄과 같은 꼴).
  (4) 일본어 「문장(S)」 文頭는 같은 사전 「첫 글자만 대문자」 先頭文字のみ大文字 근거. 원어민 검토 없음
  **343차가 고침**((1)의 중국어 기록 줄 「： 」 뒤 빈칸·스캐너 여러 줄 물음 · (2)). (1)의 allowText 기록 줄·getEntity·getSelection relabel·스캐너 fmt(…)·지역 배열, (3)(4)는 남음.
- [x] 342차가 보고 둔 여러 줄 꼴·옵션 낱말·전각 쌍점 뒤 빈칸(343차): 소스 스캐너가 파일 글 전체를 훑어 줄바꿈이 든 템플릿·339차 줄 규칙 밖 줄의 print 인자 템플릿·「'…' + 식」 이음까지 뽑는다 —
  여러 줄 꼴 12(물음 1·결과 줄 4·자리 밖 7), 채운 17줄 가운데 한글이 남던 11줄(HATCH 그라데이션 현재 설정의 종류 이름표·색조·예/아니오, -IMAGE 로드 줄의 덧붙인 문장)을 화면 언어로 끼워 0.
  「연관해제됨(D)」·「연관 해제(DI)」 조각을 통째 값 낱말로(일본어 関連付け解除, 중국어 未关联·取消关联 — 같은 사전 어간), 중국어 값의 「： 」 일곱과 기록 줄(옮긴 물음 + 친 입력)의 전각 쌍점 뒤 빈칸을
  같은 사전 다수 꼴(빈칸 없음)로. 사전 값 12, 열쇠 9463 그대로. `tests/i18n-front337.test.ts`·`tests/i18n-ask331.test.ts`(343차 절). 표는 CHANGELOG 343차 절
- [ ] 343차에 보고 두 것 — (1) 스캐너 밖: 글을 변수·돌려받은 값에 담았다 찍는 자리(「한 줄 밖」 — 자리 밖 7 가운데 모깎기·모따기 결과 글 이음은 동사마다 통째 열쇠가 사전에 있으나 시험이 그려 보지 않음), print·say·toast·warn 밖의 출력.
  (2) 「연관 해제(DI)」 영어 통째 「Disassociate(DI)」(빈칸 없음) ↔ 조각 「Disassociate (DI)」, 독일어 통째 「Zuordnung aufheben (DI)」 ↔ 조각 「Aufheben der Assoziation (DI)」,
  독일어 「연관해제됨」 Nicht zugeordnet ↔ 옵션 Nicht assoziiert (D)(324차 짝 몫 — 같은 사전 근거가 갈려 이번에 고치지 않음).
  (3) 영어 틀 「정렬 입력 [{0}]:」 값 「Sort input [{0}]:」(정렬 = 맞춤 — 앞 조각 값은 「Enter alignment [」). 물음 줄·기록 줄은 조각으로 옮겨 이 틀이 쓰이지 않으나 낱말이 틀림.
  (4) 기록 줄의 전각 쌍점 뒤 빈칸을 뗀 것은 바뀐 동작(중국어 화면·「：」로 끝나는 일본어 물음) — 원어민 검토 없음
  **344차가 고침**((2)(3) — 영어 옵션 「(X)」 앞 빈칸은 같은 사전 다수 꼴이 조각·통째 모두 빈칸이라 근거가 갈리지 않음). (1)(4)는 남음.
- [x] 화면 글에 넣는 수 꼴과 343차가 보고 둔 값 몫(344차): 수를 화면 글로 만드는 길을 전수로 — CAD 단위 값(단위 꼴 도우미를 쓰는 106줄·toFixed 134줄)은 이미 화면 언어와 상관없이
  「.」 소수점·묶음 없음(명령행 입력과 같은 꼴 — 근거 주석 core/units.ts). 셈 수는 「…${n}개」 템플릿 357이 묶음 없는 꼴인데 18자리(16줄 — 배열 결과·최대 항목 오류, 상태 막대 선택 수,
  특성 팔레트 제목·종류별 수·배열의 지운·대체한 항목, DWGPROPS 크기·객체 수, 도면 통계 표, 파일 연 줄의 객체 수, LISP 반복 한도)가 브라우저 지역 꼴(toLocaleString() — 화면 언어가 아니라
  브라우저 설정을 따라 독일어 브라우저면 「1.234」)·쉼표 고정(ko-KR)으로 갈려 다수 꼴(묶음 없음)로. -HATCHEDIT 통째 물음의 옵션·기본값 = 옵션 조각·이름표 값(영어 빈칸 꼴, 독일어
  Zuordnung aufheben·Eigenschaften, 중국어 属性(P)), 칩 이름표 = 옵션 낱말(영어 「연관 해제」 Disassociate, 독일어 「연관해제됨」 Nicht assoziiert), TABLEDIT 정렬 틀 네 언어 = 앞 조각
  「정렬 입력 [」. 사전 값 11, 열쇠 9463 그대로. `tests/i18n-numfmt344.test.ts`·`tests/i18n-ask331.test.ts`(344차 절). 표는 CHANGELOG 344차 절
- [ ] 344차에 보고 두 것 — (1) 날짜·시각 꼴: ko-KR 고정 넷(DWGPROPS 날짜 julianText·날짜 특성·TIME 현재 시간·도면 비교 율리우스일 — 다섯 언어에 「오후」 같은 한국어 꼴)과
  화면 언어 꼴인 최근 파일 목록(recent.ts Intl.DateTimeFormat)이 갈림 — 수 꼴 밖이라 이번에 고치지 않음.
  (2) 343차 (1) 코드 몫(스캐너 밖 「한 줄 밖」 자리·print·say·toast·warn 밖 출력)과 342차 allowText 기록 줄·getEntity·getSelection relabel·지역 배열 — 그대로.
  (3) 셈 소수(파일 크기 「1.5 KB」·ms·%)의 소수점은 「.」 고정(이번 기준은 천 단위만) — 독일어 화면 「1,5 KB」 꼴로 할지는 정하지 않음.
  (4) 일본어 칩 이름표 「연관 해제」 関連付けの解除·「연관해제됨」 関連付け解除済み는 옵션 낱말과 조사·済み만 다름(같은 어간 — 둠). 「해치 옵션 입력 [」 앞 조각 ↔ 통째 앞부분(영어 option(s)·일본어 のオプション)은
  pair324 PENDING 몫. 영어 옵션 조각의 붙임 꼴 「…(X)」 37(다수는 빈칸 789/831)은 그대로. 원어민 검토 없음
  **345차가 풀었다**((1) — 날짜 지역 꼴은 datetext.ts 한 곳·화면 언어 꼴, (3) — 셈 소수 3줄·CAD 값 모두 「.」이라 갈리는 창 없음: 그대로 두기로 정함). (2)(4)는 남음.
  **348차가 (3)을 다시 정했다**(셈 소수의 소수점은 화면 언어 꼴 — 독일어 「1,5 KB」, `src/app/datetext.ts` decimalText. CAD 단위 값은 「.」 그대로).
- [x] 날짜·시각 글을 화면 언어 꼴로(345차): 날짜·시각을 화면 글에 찍는 자리 9 가운데 한국어 고정이던 넷(도면 비교 정보 「마지막 수정」·DWGPROPS 통계 「작성」「수정」·TIME 「작성」「마지막 업데이트」·
  TIME 「현재 시간」 — 다섯 언어 화면에 「오후」)을 화면 언어 꼴(html lang)로, 최근 문서 목록이 쓰던 길을 `src/app/datetext.ts` 한 곳으로 꺼냄. 숫자 꼴 셋(자동 저장 시각·ETRANSMIT 보고서·인쇄 머리)은 둠.
  총 편집 시간 「N일 hh:mm:ss」 틀의 영어·독일어 값 「Day N」·「Tag N」(날째)을 같은 사전 「{0}일」 꼴 「N days」·「N Tage」로. 셈 소수는 「.」 그대로(근거 — CHANGELOG 345차 절).
  사전 값 2, 열쇠 9463 그대로. `tests/i18n-datefmt345.test.ts`·`tests/i18n-numfmt344.test.ts`
- [ ] 345차에 보고 두 것 — (1) DWGPROPS 통계 이름표 「작성」·「수정」의 값이 Author·Edit(作成者·作者·Autor) — 만든 날·고친 날 뜻이 아님. 「작성」은 옵션 「작성(C)」 자리·표제란 DRAWN과,
  「수정」은 리본 탭·옵션과 함께 쓰는 공유 열쇠라 값만 바꾸면 다른 자리가 틀림(원문을 바꾸지 않는 차수라 둠).
  (2) 율리우스일 시간대가 갈림: 도면 비교는 UTC 그대로(저장한 곳의 현지 시각), DWGPROPS·TIME은 현지 시간대를 더해 보임(한국 시간이면 9시간 뒤) — 값 몫.
  (3) TIME 기록 줄은 찍은 때의 화면 언어 꼴 그대로(339차 판단 — 언어를 바꾼 뒤 앞 기록의 날짜는 앞 언어 꼴). (4) 344차 (2)(4) 그대로. 원어민 검토 없음
  **346차가 풀었다**((1) — 이름표를 같은 변수의 다른 화면 이름표 「작성 날짜」·「마지막 수정」으로 가름, (2) — 현지 시각 변수는 세 화면 모두 그대로). (3)(4)는 남음.
- [x] 도면 머리말 율리우스일의 시간대(346차): TDCREATE·TDUPDATE(저장한 곳의 현지 시각)를 DWGPROPS 통계·TIME은 보는 사람의 시간대를 또 더해 보였다(한국 시간이면 9시간 뒤 —
  도면 비교 정보만 그대로). `src/app/datetext.ts` drawingTimeText 한 길로 — 현지 시각 변수는 칸 그대로, TDUCREATE·TDUUPDATE(UTC)는 보는 사람의 현지 시각으로(같은 도면의 두 값이 같은 때).
  ms로 반올림(율리우스일 끝자리 오차로 10:00:00이 9:59:59로 보이지 않게). DWGPROPS 통계 이름표 「작성」「수정」(공유 열쇠 — Author·Edit)을 「작성 날짜」(FIELD)·「마지막 수정」(도면 비교)으로.
  도면에 쓰는 값·사전 그대로(열쇠 9463). `tests/i18n-julian346.test.ts`(시간대 셋)·`tests/i18n-datefmt345.test.ts`. 표는 CHANGELOG 346차 절
- [x] 새 도면·저장의 만든·고친 때(346차 — 같은 차수 둘째 고침): 새 도면·템플릿 새 도면·DWG/DXF 작성기 빈 값이 현지 시각 변수 TDCREATE·TDUPDATE에도 UTC 율리우스일을 써,
  위 고침 뒤 이 앱에서 만든 도면의 만든 때가 UTC 벽시계(한국 시간이면 9시간 앞)로 보였다. `src/core/julian.ts` 한 곳 — 현지 변수는 그 순간의 현지 벽시계(여름 시간 포함), UTC 변수는 UTC.
  FIELD CreateDate·SaveDate는 이미 칸 그대로(같은 뜻). `tests/i18n-julian346.test.ts` (라)
- [ ] 346차에 보고 두 것 — (1) DXF 작성기는 UTC 변수(TDUCREATE·TDUUPDATE)가 없고 현지 변수만 있으면(DWG에서 읽은 도면 등) 그 현지 값을 옮겨 쓴다 — 저장한 곳의 시간대를 몰라 둠.
  (2) LISP DATE(app/lisp-host.ts)는 UTC 율리우스일(AutoCAD는 현지 — 같은 곳의 CDATE는 현지 꼴) — LISP 값이라 둠. (3) edit/field/format.ts julianToDate는 부르는 곳이 없다(FIELD는 julianToLocal — 맞음).
  (4) 345차 (3)·344차 (2)(4) 그대로. 원어민 검토 없음
  **347차가 풀었다**((2) — DATE가 core/julian.ts julianLocal(명령줄 보기·SETVAR 목록·SYSVDLG도 같은 함수), (3) — 지움). (1)(4)는 남음.
- [x] 시스템 변수 DATE의 시간대(347차): LISP `(getvar "DATE")`·명령줄 시스템 변수 보기·SETVAR 목록·SYSVDLG(같은 getSysVar)의 DATE가 UTC 율리우스일이라 같은 순간의 CDATE(현지)와 한국 시간에서 9시간 갈렸다.
  AutoCAD DATE·CDATE는 그 컴퓨터의 현지 시계 — `src/core/julian.ts` julianLocal로(지금을 율리우스일로 바꾸는 자리는 이제 julian.ts 하나). 지금 때를 내는 자리 14를 전수로 보고 나머지는 맞음·둠(표는 CHANGELOG 347차 절).
  부르는 곳이 없던 `src/edit/field/format.ts` julianToDate(UTC 순간으로 읽는 꼴)를 지움. `tests/i18n-julian346.test.ts` (마)(시간대 셋 — DATE·CDATE가 같은 벽시계, TDUCREATE와 시간대 차이만큼)
- [ ] 347차에 보고 두 것 — (1) 도면층 변환 로그 「날짜:」만 UTC ISO 꼴(끝에 Z — UTC라고 밝힘)이고 다른 기록 글(플롯 스탬프·전송 보고서·복구 목록·표제란 DATE)은 현지 꼴 — 로그 꼴이라 둠.
  (2) 346차 (1)(DXF 작성기가 UTC 변수 없이 현지 값만 있으면 옮겨 씀)·345차 (3)·344차 (2)(4)·343·342차 코드 몫 그대로. 원어민 검토 없음
  **348차가 풀었다**((1) — 로그는 사람이 읽는 내려받는 글 파일이라 플롯 스탬프와 같은 현지 꼴 stampDate로). (2)는 남음.
- [x] 셈 소수의 소수점을 화면 언어 꼴로(348차): 파일 크기(formatBytes — 큰 파일 알림·ETRANSMIT 결과 줄·탭 풀이 글·시작 화면 최근 문서·도면 정보·열기 중단 알림)와
  WMFOUT 결과 줄의 「N.N KB」가 다섯 언어 모두 「.」였다 — 독일어 화면 「1,5 KB」(나머지 넷 「1.5 KB」), 묶음 없음(344차 그대로). `src/app/datetext.ts` decimalText(화면 언어 = html lang).
  정수 KB·ms·%는 소수점이 없어 둠, CAD 단위 값·명령줄 입력·LISP·파일 값은 「.」 그대로. 사전 그대로(열쇠 9463). `tests/i18n-numfmt344.test.ts`(348차 절). 표는 CHANGELOG 348차 절
- [x] 도면층 변환 로그 날짜(348차 — 같은 차수 둘째 고침): LAYTRANS 로그 「날짜:」만 UTC ISO 꼴(끝에 Z)이었다 — 다른 기록 글과 같은 현지 꼴
  「YYYY-MM-DD hh:mm:ss」(플롯 스탬프 stampDate). `tests/i18n-julian346.test.ts` (바)(시간대 셋)
- [ ] 348차에 보고 두 것 — (1) 상태 막대 주석 축척 백분율(percentText — 「33.3333%」)은 셈과 CAD 축척(축척 목록·「1:50」)의 경계라 「.」 그대로.
  (2) 파일 크기 글은 만든 때의 화면 언어 꼴 — 명령행 기록 줄(ETRANSMIT·WMFOUT 결과)은 찍은 때 글 그대로(339차 판단), 탭 풀이 글·도면 정보 칸은 다시 그릴 때 새 꼴(언어 바꿈 뒤 다시 그리는지는 따로 보지 않음).
  (3) 347차 (2)(346차 (1)·345차 (3)·344차 (2)(4)·343·342차 코드 몫) 그대로. 원어민 검토 없음
  **349차가 풀었다**((2) — 떠 있는 채 언어를 바꿀 수 있는 칸 가운데 앞 언어 꼴이 남던 넷(탭 풀이 글·시작 화면 열기 안내 이름 줄·큰 파일·열기 중단 알림)을 다시 그림, 도면 정보는 대화 상자라 열린 동안 바꿀 수 없음). (1)(3)은 남음.
- [x] 수 꼴·날짜 꼴이 든 칸을 언어를 바꿀 때 다시 그리기(349차): 화면 언어 꼴 수·날짜를 넣는 칸 14를 「떠 있는 채 언어를 바꿀 수 있나 · 바꾸면 다시 그리나」로 가름 —
  번역층은 원문으로 다시 옮기지만 틀 {0}에 넣은 수는 넣은 때 꼴이라, 다시 그리지 않던 파일 탭 풀이 글·시작 화면 열기 안내 상자 이름 줄(번역하지 않는 칸)·큰 파일 알림·
  도면을 보는 중의 열기 중단 알림이 앞 언어 꼴(「1.5 KB」 ↔ 「1,5 KB」)로 남았다. `src/app/ui/shell.ts` Shell.relang(languagechange)이 최근 문서 목록과 함께 다시 그리고,
  알림은 `src/app/ui/dom.ts` toast 글 함수·relangToasts. 대화 상자(도면 정보·DWGPROPS·도면 비교 정보·342차 확인 글)는 뒤 막이 언어 메뉴를 덮어 둠, 명령행 기록 줄은 찍은 때 그대로.
  사전 그대로(열쇠 9463). `tests/i18n-relang349.test.ts`. 표는 CHANGELOG 349차 절
- [ ] 349차에 보고 두 것 — (1) 상태 막대 주석 축척 백분율(percentText)은 348차 (1) 그대로(CAD 축척 값 꼴 판단이 먼저).
  (2) 대화 상자 안 수·날짜 칸(도면 정보 「파일」·DWGPROPS 날짜·도면 비교 정보 「마지막 수정」)과 342차 (3) 확인 글은 열린 동안 언어를 바꿀 수 없어 다시 그리지 않는다 —
  뒤 막 없는 창(떠 있는 팔레트 꼴)으로 바꾸면 다시 볼 것. (3) 떠 있는 알림 가운데 화면 언어 낱말(uiText)을 끼운 글은 이번 셈(수·날짜) 밖 — 같은 꼴로 앞 언어 낱말이 남는지는 따로 보지 않음.
  (4) 347차 (2)(346차 (1)·345차 (3)·344차 (2)(4)·343·342차 코드 몫) 그대로. 원어민 검토 없음
- [x] 글 간격을 넓혀도 명령행 물음 줄·선종류 설명·추가 각도 목록이 잘리지 않게(350차, WCAG 2.2 1.4.12): `src/styles.css`에서 글을 자를 수 있는 규칙
  (말줄임·고정 높이 + 넘침 숨김·px 줄 높이 — 선택자 15)을 넓히면 어떻게 되나·온 글을 얻는 다른 길로 가름 — 잘리고 다른 길도 없던 셋(`.cmd-prompt` 데스크톱 물음 줄 — 뒤 옵션 낱말을
  읽을 수도 누를 수도 없었다, `.lt-row span` 선종류 설명, `.polar-add-item` 추가 각도 목록)이 말줄임 대신 줄을 바꾼다(`overflow-wrap: anywhere`, 각도 목록 줄 높이 18px → 같은 값 1.5).
  title·다른 칸이 온 글을 가진 말줄임 여섯·높이 안에 드는 탭 줄·상태 막대·글 없는 규칙은 둠. 화면 코드·사전 그대로. `tests/ui/textspacing350.test.ts`(표 밖 새 규칙이면 실패). 표는 CHANGELOG 350차 절
- [ ] 350차에 보고 두 것 — (1) 실제 화면에서 간격을 넓혀 본 배치는 하지 않음(jsdom은 배치를 하지 않음) — 높이·폭 셈은 어림(한 줄 1.5배, 고정폭 글자 0.6em + 0.12em, 입력 칸 기본 글자 13.33px).
  (2) 다른 길이 title뿐인 칸(파일 탭·도면층 이름·접힌 리본 패널·「← 포트폴리오」)은 손가락 기기에서 title을 볼 수 없다 — 손가락 기기의 온 글 길은 따로 보지 않음(제목 막대 앱 이름은 문서 제목).
  (3) 휴대폰 보기 단추(`.vb-btn` 44px — 아이콘 height 100%가 줄어드는 꼴)와 고정 폭 리본 큰 단추(`.rbtn-lg` 56/50px — 긴 낱말이 넘치면 넘침 숨김 없이 이웃과 겹침)는 배치 셈을 하지 못함 — 둘 다 단추 title·접근 이름이 있음.
  (743차 덧말: 리본 큰 단추는 고침 — 743차 줄)
  (4) 쓰는 곳 0 규칙 둘(`.layer-combo`·`.titlebar .brand`)은 지우지 않음(지우면 시험 표도 함께). (5) 349차 보고 둔 것 (1)~(4) 그대로. 원어민 검토 없음
- [x] 커서를 올려 연 다기능 그립 메뉴를 Esc로 닫게(351차, WCAG 2.2 1.4.13): 앱이 포인터 올림·초점으로 띄우는 내용(11 — 사건 이름 `pointermove` 14곳·메뉴 항목 올림 고리·
  커서를 올려 여는 메뉴·App 머묾 타이머·`:hover`·`:focus` 규칙으로 모음)을 (1) 닫기·(2) 올리기·(3) 남음으로 가름 — 다기능 그립 메뉴(GRIPMULTIFUNCTIONAL 비트 2)는 치던 자리의 초점을
  빼앗지 않아(262차) 메뉴의 키 처리가 Esc를 받지 못했고, Esc가 앱의 선택 해제로 가 그립은 사라지고 메뉴는 옛 그립 항목으로 남았다. 초점 없이 뜬 동안 `src/app/ui/dom.ts` showMenu가
  창 capture 단계에서 Esc를 먼저 받아 메뉴만 닫는다(다음 Esc가 선택을 푼다 — 초점을 옮긴 메뉴·대화 상자의 Esc와 같은 차례). 커서 옆 글(동적 입력·스냅 이름·추적 풀이)은 포인터를 따라
  움직이고 F12·F3·F10·F11로 숨길 수 있어 둠, 강조·미리 보기는 가리지 않거나 명령의 끌기 미리보기라 둠. 사전 그대로. `tests/ui/hovercontent351.test.ts`(표 밖 새 자리면 실패)·
  `tests/settings/app.test.ts` 351차 절. 표는 CHANGELOG 351차 절
- [ ] 351차에 보고 두 것 — (1) 실제 마우스·화면 읽기 프로그램으로 본 확인은 하지 않음(jsdom 사건 — :focus-visible 판별은 시험이 고정). (2) 명령행 입력 칸에 초점이 있으면(글 입력 칸은 브라우저에서
  늘 :focus-visible) 커서를 올려 연 메뉴가 초점을 받는다 — 262차 「치던 자리의 초점을 빼앗지 않음」과 다를 수 있어 실제 브라우저로 볼 것(그 길의 Esc는 메뉴가 닫고 명령행으로 돌려줌).
  (3) 선택 순환 메뉴의 후보 강조는 마우스 올림에만 뜬다 — 화살표로 옮긴 초점에는 강조가 없음(1.4.13 밖 — 키보드 같음은 따로). (4) 알림(toast)은 시간으로 사라진다 — 올림·초점으로
  띄우지 않아 1.4.13 밖(2.2.1 몫 — 오류 알림은 명령행 기록에도 남음) → 355차가 2.2.1로 풀었다(올림·초점 동안 시간 멈춤·떠나면 다시, 단추 든 알림은 시간 닫힘 없음).
  (5) title뿐인 칸 넷(350차 (2))·350차 보고 둔 것 (1)~(5) 그대로. 원어민 검토 없음
- [x] 초점을 받은 칸이 시작 화면·알림·붙박이 머리 줄에 통째로 가리지 않게(352차, WCAG 2.2 2.4.11): `src/styles.css`의 떠 있는 칸(선택자 24)과 `.ts` 안 CSS의 떠 있는 칸(10꼴)을
  덮는 자리·밑 초점 칸·굴려 보이는지로 가름 — 통째로 가리던 여섯(시작 화면이 명령행 입력 칸·휴대폰 시트를, 알림 줄이 리본 오른쪽 단추·휴대폰 파일 탭을, 높게 끈 시트가 위로 밀린 명령행을,
  시트 위 측정 띠가 시트 머리를, 붙박이 머리 줄이 도면층 필터 정의 표 22px 칸·관리자 목록 고른 줄을)을 세 길로 고침: 초점이 든 명령행·팔레트 z 7, 붙박이 머리 줄 표의 줄·초점 칸
  `scroll-margin-top: 32px`, 알림 줄 비키기(`src/app/ui/dom.ts` dodgeToasts — 덮으면 `.toast-wrap.low`). 사용자가 연 내용(겹침 리본·메뉴·대화 상자·디자인센터 등)은 닫을 수 있어 예외,
  진행 막은 반투명·진행 동안만이라 일부, 도면 캔버스는 Tab 자리가 아니라 셈 밖. 사전 그대로. `tests/ui/focusobscured352.test.ts`(표 밖 새 떠 있는 칸이면 실패)·
  `tests/ui/hovercontent351.test.ts` 초점 사건 표. 표는 CHANGELOG 352차 절
- [ ] 352차에 보고 두 것 — (1) 실제 키보드·화면 배치로 본 확인은 하지 않음(jsdom은 배치를 하지 않음 — 쌓임 차례·scroll-margin은 규칙 셈, 알림 비키기는 가짜 상자 크기). 브라우저가 초점 굴림에
  scroll-margin을 셈하는지도 실기로 볼 것. (2) 진행 막 가운데 상자가 열기 진행 동안 휴대폰 시트 머리를 거의 덮을 수 있음(일부로 둠). (3) 블록 팔레트 창은 초점을 옮기지 않고 닫는 키가 없음
  (닫기 단추·창 안 Esc·BLOCKSPALETTECLOSE — 디자인센터는 Ctrl+2). (4) 빠른 특성 창(QPMODE 1·2)은 좁은 도면 칸에서 명령행 입력 칸을 통째로 덮을 수 있음(고른 객체 옆에 뜸 — Esc 선택 해제로
  닫혀 예외로 둠). (5) 겹침 리본은 Tab으로 리본 밖에 나가도 열린 채(Esc 한 번 — 예외). (6) 351차 보고 둔 것 (1)~(5) 그대로. 원어민 검토 없음
- [x] 보이는 단추·확인 칸 글이 접근 이름에 없던 칸을 다섯 언어 모두 보이는 글로 부를 수 있게(353차, WCAG 2.2 2.5.3): `src`의 'aria-label' 자리(216줄·42파일)와 앱 틀을 다섯 언어로
  가름 — 어긋나던 열(문자 편집기 「확인」·덧붙인 「속성 정의...」·시작 화면 끌어 놓기 칸·외부 참조 비교 확인 칸·전송 확인 칸 둘·치수 스타일 맞춤 「주석」 확인 칸·CAD 표준 종류 확인 칸은
  다섯 언어 모두, 도면 비교 띠 「가져오기」는 ja·zh-CN, 참조 편집 띠 「변경 사항 저장」은 ja, 참조 편집 설정 「고유한 도면층, 스타일 및 블록 이름 작성(C)」은 ja·zh-CN)을 고침: 문자 편집기·도면 비교 띠
  단추 도움 함수는 낱말이 보이는 단추에 aria-label을 달지 않음(252차 꼴 — 풀이는 title), 참조 편집 띠는 모두 보이는 글, 끌어 놓기 칸 aria-label 뗌, 확인 칸 넷은 보이는 글과 같은 원문·식,
  ja·zh-CN 사전 값 둘. 새 원문 0. `tests/ui/labelinname353.test.ts`(앱 틀 다섯 언어 DOM·확인 칸 짝 소스 글·'aria-label' 자리 수 — 표 밖 새 자리면 실패)·`tests/table2/phonebar29.test.ts` 찾는 꼴.
  표는 CHANGELOG 353차 절
- [ ] 353차에 보고 두 것 — (1) 실제 음성 조작(음성 제어·Dragon)·화면 읽기 프로그램으로 본 확인은 하지 않음(이름 셈은 시험의 간이 셈 — aria-labelledby·aria-label·감싼 label·글·title 차례,
  CSS로 숨긴 글(휴대폰·데스크톱 갈래 안내)은 jsdom에서 함께 셈). (2) 값을 보이는 고르기 단추(상태 막대 주석 축척 「1:1」·리본 색·특성 창 색·주석 축척)는 이름이 줄 이름표·뜻이고 보이는 값을 담지 않음 —
  고르기 상자 꼴로 셈 밖에 둠(값을 이름에 넣으려면 값 바뀜마다 이름·번역 틀). (3) 표 머리 칸이 이름표인 입력 칸(도면층 필터 정의·공차·다중선 마구리·도면층 상태 표)은 이름에 행·열 머리를 담는 틀 —
  다섯 언어 틀 번역은 보지 않음. (4) 쓰는 곳이 0이 된 열쇠 둘(「호스트 객체 회색」·「도면 파일 열기」 — 320차 시험이 번역을 봄)은 사전에 둠. (5) 끌어 놓기 칸은 이름에 안쪽 「파일 열기」 단추 글이 함께
  들어 음성으로 「파일 열기」를 부르면 두 칸이 맞음(안쪽 단추가 진짜 단추 — 겹친 누를 칸은 그대로). (6) 352차 보고 둔 것 (1)~(6) 그대로. 원어민 검토 없음
- [x] 받을 수 없는 값을 넣은 칸에 오류 글을 잇고 치수 스타일 숫자 칸은 색만이 아니라 글로 알리기(354차, WCAG 3.3.1·3.3.3): `src`에서 값을 받는 칸을 만드는 자리 52곳(31파일)과
  도우미가 만드는 칸을 갈랐더니 aria-invalid·aria-describedby가 하나도 없어 오류 글이 틀린 칸에 이어진 곳이 없었고, 치수 스타일 대화 상자 숫자 칸은 숫자가 아니면 빨간 테두리만(색만) 바뀌었음.
  고침: 입력 대화 상자 도우미(ui/dom.ts form — 부르는 곳 69)는 숫자 칸 오류와 값 칸 하나뿐인 상자의 확인 글을 그 칸의 aria-invalid·aria-describedby로 잇고 초점을 그 칸으로,
  치수 스타일 7탭 숫자 칸은 칸 줄 아래 오류 글(role=alert, 있는 틀 「{0}: 숫자를 입력하십시오.」)을 잇고 맞는 값이면 뗌. 새 원문 0.
  `tests/ui/errorid354.test.ts`(한국어·영어·독일어 화면 실제 사건 — 값 칸 자리 수 표 밖 새 자리면 실패). 표는 CHANGELOG 354차 절
- [ ] 354차에 보고 두 것 — (1) 실제 화면 읽기 프로그램으로 본 확인은 하지 않음(aria 속성·role=alert 셈만). (2) 값 칸이 여럿인 입력 대화 상자의 확인 글(validate 43곳 가운데 여러 칸 상자)은
  어느 칸인지 돌려주지 않아 칸에 잇지 않음 — 칸 열쇠를 돌려주는 꼴은 부르는 곳마다; 빠진 제안 둘(단 설정 「값이 올바르지 않습니다.」 — 이름·범위 없음, PDF 가져오기 「쪽 번호와 축척을 확인하십시오.」 —
  범위 없음, 새 원문이 들어 다섯 언어 값). (3) 관리 대화 상자(mgr-ui resultDialog — 삽입·속성 정의·블록 정의·페이지 설정·플롯·옵션)의 fail 문구는 칸이 없어 잇지 않음, 문자 특성 편집
  오류 글은 role=alert가 없음. (4) 도우미 밖 오류 글 상자(문자 스타일·원호 정렬 문자·다중선 스타일·표 스타일·매개변수 관리자·도면층 필터 이름·도면층으로 복사·배치 마법사)는 글은 있으나 칸에 잇지 않음.
  (5) 특성 팔레트·빠른 특성·표 셀·동적 블록·연관 배열 팔레트 칸과 여러 줄 문자 도구 모음 수 칸은 오류를 명령행 기록 줄에만 쓰고 칸을 되돌림 — 기록은 알림 영역이 아니라 화면 읽기 프로그램에
  바로 알려지지 않음(빠른 특성·표 셀 줄은 칸 이름도 없음). 조용히 되돌리는 칸(문자 높이·색인 번호·도면 비교 허용 오차·도면층 상태 투명도)도 같음 — 명령행 알림 길(4.1.3)과 함께
  → 356차가 명령행 기록을 알림 영역(role=log)으로 해 오류 줄은 읽힘(칸을 되돌린 것·조용히 되돌리는 칸·칸 이름 없는 줄은 그대로).
  (6) 치수 스타일 정수 음수·색 0~256 밖은 조용히 맞추고 칸에는 친 글이 남음, 빈칸은 0으로 받음. (7) 명령행 입력은 AutoCAD 꼴 기록 줄(「점이 올바르지 않습니다. 예: 100,50  @20,0  @30<45」 등 —
  예 꼴·옵션 목록으로 제안)을 지킴, 기록 줄을 입력 칸에 잇지 않음(물음·결과도 알림 영역이 아님). (8) 353차 보고 둔 것 (1)~(6) 그대로. 원어민 검토 없음
- [x] 떠 있는 알림은 올리거나 초점이 든 동안 시간으로 닫지 않고 단추 든 알림은 누를 때까지 두기(355차, WCAG 2.2 2.2.1 — 351차 보고 둔 것 (4)): `src`의 시간 미룸(`setTimeout` 49·
  `setInterval` 6)을 갈랐더니 내용을 시간으로 닫는 자리는 알림 줄(`src/app/ui/dom.ts` toast — 부르는 곳 31)과 DIST 여러 점 결과 표시(6초 — 같은 글이 명령행 결과 줄에 남음) 둘뿐.
  알림은 올림·초점 동안 멈추지 않았고, 부르는 곳 가운데 경고·오류 19곳은 같은 글이 다른 자리에 남지 않음(보기 모드 명령 밖 오류는 명령행이 숨음). 고침: 시간 닫힘을 도우미 한 곳(closeAfter)으로 —
  포인터가 알림 위·초점이 알림 안에 든 동안 멈추고 둘 다 떠나면 처음 시간을 다시, 단추 든 알림은 시간으로 닫지 않음. 새 원문 0·CSS 0.
  `tests/ui/timing355.test.ts`(가짜 시계 — 시간 미룸·알림 부르는 곳 수 표 밖 새 자리면 실패)·`tests/ui/hovercontent351.test.ts` 사건 이름 셈. 표는 CHANGELOG 355차 절
- [ ] 355차에 보고 두 것 — (1) 실제 마우스·화면 읽기 프로그램으로 본 확인은 하지 않음(jsdom 사건·가짜 시계). (2) 단추 없는 알림은 ✕·Esc가 없음 — Esc는 명령 취소(AutoCAD 꼴)·메뉴 닫기와 겹치고
  ✕를 더하면 알림 꼴이 바뀜(기준 (2)는 멈춤으로 통과). (3) 단추 없는 알림은 초점을 받을 칸이 없어 키보드만 쓰는 사람은 멈출 수 없음(화면 읽기 프로그램은 알림 칸 role=status·role=alert로
  바로 읽음) — 지난 알림 기록이나 Esc 차례를 정하면 함께. (4) 포인터가 멈춘 자리에 새 알림이 뜨면 포인터를 움직이기 전에는 멈춤이 걸리지 않음(브라우저가 올림 사건을 보내는 때). (5) 354차 보고 둔 것
  (1)~(8) 그대로(팔레트 계열 오류 글은 4.1.3 차수 몫). 원어민 검토 없음
- [x] 명령행 기록 줄을 화면 읽기 프로그램이 읽는 알림 영역으로 두고, 같은 소식을 띄운 알림은 거듭 읽지 않기(356차, WCAG 2.2 4.1.3 — 354차 보고 둔 것 (5)·(7)): `src`의 명령 문맥 출력
  1,703줄이 모두 모이는 명령행 기록(`src/app/commandline.ts` CommandLine.print)에 role·aria-live가 없어 결과·오류·찾은 수·열기 요약·켜고 끄기·팔레트 칸 오류·명령행 입력 오류 줄이 바로 읽히지 않았음.
  고침: 기록 칸 role="log"·aria-live="polite"(새 줄만 읽힘). 그러면 기록 줄 바로 뒤 같은 소식을 알림 줄로도 띄우는 8곳(열기·받기 실패·LISP 알림·외부 참조 바뀜·참조 편집 내려받음·
  외부 파일·SHX 글꼴 연결·휴대폰 보기 파일 연결 참고 글)이 거듭 읽혀, 그 틱의 첫 단추 없는 알림은 기록이 읽히는 상태면 화면에만(aria-hidden — `src/app/ui/dom.ts` noteLogged). 보기 모드처럼
  명령행이 숨으면·단추 든 알림·다음 틱은 그대로 읽힘. 새 원문 0·CSS 0. `tests/ui/status356.test.ts`(명령행 Enter·열기·받기 실패 진짜 함수 — 알림 영역 칸·상태 막대 글 칸·기록 뒤 알림 짝 표 밖 새 자리면 실패).
  표는 CHANGELOG 356차 절. 354차 (5)의 팔레트 계열 오류 줄과 (7)의 결과 줄은 풀림(칸을 되돌린 것·칸 이름 없는 줄은 그대로)
- [ ] 356차에 보고 두 것 — (1) 실제 화면 읽기 프로그램으로 본 확인은 하지 않음(jsdom — role·aria 속성과 알림 영역 안 줄 셈). (2) 대화 상자 안 오류 글 role 없음 9곳(`src/app/util2-blocks.ts` 하나·`util2-select.ts` 둘·
  `util2-misc.ts` 둘·명령 별칭 편집·DWGPROPS·시스템 변수·향상된 속성 편집기의 문자 특성) — 사용자가 연 대화 상자의 본문이라 셈 밖이되 다른 대화 상자 14곳은 role=alert. (3) 상태 막대 선택 수 「선택 n개」 — 명령 중 고르기는 기록 줄
  「n개를 찾음」으로 읽히고, 알림 칸으로 하면 거듭. (4) 진행 막(「… 여는 중…」 등 22곳)은 숨김을 켜고 끄는 칸이라 읽히지 않음 — 일의 끝은 기록 줄로 읽힘. (5) 명령행 물음은 입력 칸 이름표 몫(입력 칸 이름
  「명령 입력」 고정 — 4.1.2·1.3.1), 답한 줄은 기록으로 읽힘. (6) 팔레트 안 수 글(블록 팔레트 「블록 n개」·디자인센터 선택 글·도면 비교 「n / m」)은 role 없음 — 거르개 입력마다 바뀜. (7) 좁은 화면에서
  키보드가 올라와 시트에서 입력 중이면 명령행이 visibility:hidden이라 그동안의 기록 줄(팔레트 칸 오류)이 읽히지 않음. (8) 시작 화면 열기 실패는 안내 상자(role=alert)와 기록 줄 둘이 같은 소식.
  (9) 같은 틱 판정은 마이크로태스크 하나 — 기록 줄을 붙이기 전에 줄 서 있던 약속의 뒤 일이 그 틱에 알림을 띄우면 그 알림도 화면에만이 될 수 있음(지금 부르는 곳 31에는 없음). (10) 355차·354차 보고 둔 것
  (팔레트 계열 말고) 그대로. 원어민 검토 없음
- [x] 명령행 물음 키워드·명령 권하기와 대화 상자 바깥 누르기를 누르는 순간이 아니라 click에서 하기(357차, WCAG 2.2 2.5.2): `src`의 누름 사건 자리 29(17파일 — pointerdown·mousedown,
  touchstart 0)를 ① click·pointerup ② 밖으로 빼면 취소 ③ 되돌림 ④ 끌기 시작으로 가름 — 셈 밖 12·① 1·③ 8·④ 4·도면 캔버스 1(점 찍기·고르기는 뗄 때)·실패 3.
  고침: 명령행 물음 줄 키워드·명령 권하기 목록(`src/app/commandline.ts`)은 mousedown에서 옵션·명령을 돌렸음 — 누르기는 입력란 초점만 지키고 실행은 click. 대화 상자 막 누르기
  (`src/app/ui/dom.ts` dialog)는 pointerdown에서 닫아 넣던 값·답을 버렸음(form·ask는 null, 손가락 톡은 막이 빠진 뒤 click이 밑 칸을 누름) — 막에서 누르고 뗀 click에서 닫음. 새 원문 0·CSS 0.
  `tests/ui/pointercancel357.test.ts`(실제 사건 — 누름 사건 자리 표 밖 새 자리면 실패). 표는 CHANGELOG 357차 절
- [ ] 357차에 보고 두 것 — (1) 실제 터치 기기·마우스로 본 확인은 하지 않음(jsdom 사건 — 손가락 톡의 click이 어느 칸에 가는지는 브라우저 몫). (2) 메뉴·겹침 리본·접힌 패널 팝업의 바깥 누르기는
  누를 때 닫음(닫기만 — 다시 열면 됨), 글 편집기 바깥 누르기는 누를 때 확인(넣은 문자는 U로 무름 — AutoCAD 제자리 편집기 꼴)이라 ③으로 둠. (3) 목록 고르기 넷(디자인센터 내용 칸·도면층 상태
  관리자·도면층 도구 목록·LAYTRANS 매핑 표)은 mousedown에서 고름(고르기만 — 다시 누르면 바뀜, 운영 체제 목록 꼴). (4) 마우스로 -VPORTS 결합 타일을 고르면 누를 때 받음(손가락은 뗄 때 — 243차;
  결합은 명령 되돌리기 기록이라 U로 무름). (5) 오른쪽 누르기 메뉴(contextmenu — macOS는 누를 때 생김)는 grep 꼴 밖 — 메뉴만 열고 항목은 click. (6) 356차·355차·354차 보고 둔 것 그대로.
  원어민 검토 없음
- [x] 표 셀을 고른 동안 표 끝의 Tab·Shift+Tab은 받지 않아 키보드 초점이 표 밖으로 나오게 하기(358차, WCAG 2.2 2.1.2): `src`의 Tab 처리 12줄(6파일 — 자리 10)·초점을 잃을 때
  듣는 자리 7·모달 초점 가두기 1을 나오는 길(Tab·Shift+Tab·Esc)로 가름 — 통과 8·셈 밖 1·실패 1, blur·focusout 7 모두 초점을 도로 가져오지 않음(글 편집기만 연 뒤 0.8초 안·옮겨 간 곳 없을 때).
  고침: 표 셀 고르기(`src/app/tablecell.ts`)는 셀을 고른 동안 표 끝(마지막 셀 Tab·첫 셀 Shift+Tab)에서도 키를 받아 Tab·Shift+Tab으로 어디로도 못 갔음(나오는 길은 화면에 알리지 않은 Esc뿐)
  — 표 끝이면 받지 않음(초점은 브라우저 차례, 고른 셀은 그대로). 새 원문 0·CSS 0. `tests/ui/keyboardtrap358.test.ts`(실제 키 사건 — Tab 처리·blur·focusout·모달 자리 표 밖 새 자리면 실패).
  표는 CHANGELOG 358차 절
- [ ] 358차에 보고 두 것 — (1) 실제 키보드·화면 읽기 프로그램으로 본 확인은 하지 않음(jsdom 키 사건 — 기본 동작을 막았는지와 초점 셈, 브라우저의 Tab 옮기기는 브라우저 몫). (2) 글 편집기
  (여러 줄·단일 행 문자)는 Tab·Shift+Tab을 탭 문자·셀 옮기기에 써 상자에서 도구 모음으로 키보드로 갈 수 없고, 나오는 Esc는 고친 글을 버림 — 남기며 나오는 Ctrl(⌘)+Enter는 「확인」 단추
  풀이 글(올림)과 오른쪽 메뉴 「문자 편집기 닫기」에만(안내 글을 화면에 더하려면 새 원문). (3) 대화 상자 안 값 칸 가운데 keydown을 통째로 멈추는 칸(`src/app/ui/dom.ts` form·표 셀 편집 대화 상자·
  치수 스타일 등)에서는 Esc가 상자까지 가지 않아 닫히지 않음 — Tab은 막지 않아 함정은 아님. (4) 357차·356차·355차·354차 보고 둔 것 그대로. 원어민 검토 없음
- [x] 밝은 테마 시작 화면·옅은 경고 글과 올린·고른 줄 흐린 글의 색 대비를 기준 위로(359차, WCAG 2.2 1.4.3·1.4.11 — 이 앱에서 처음, 두 테마): `src/styles.css` 두 테마 토큰과
  창마다 붙이는 CSS·인라인 색에서 함께 쓰는 짝 209(글 154·글 아닌 것 43·보고 둠 12)를 잼 — 기준 밑 어두운 31·밝은 60(글 52·글 아닌 것 8) → 0.
  고침: 밝은 테마 시작 화면·카드 바탕(도면 영역 색을 써 글 1.0~2.2:1), 리본 켬 단추 글·경고·오류 글·블록 편집기 닫기·ACI 고름 윤곽·도면 비교 막대, 강조색(#1f6fd1 → #1d6bcc),
  두 테마 올린·고른 줄 흐린 글(줄 글 색으로 — 리드 어림 `--text-faint` on `--bg-hover` 3.00, 15곳), 흰 글 on 강조색 → `--bg-active`, 어두운 `--danger`(#ff6b6b → #ff6e6e) 등.
  새 토큰·새 원문 0. `tests/ui/contrast359.test.ts`(짝마다 선택자·속성으로 대비 셈 — 기준 밑·토큰이 없어지면 실패, 직접 색 값·.ts 글 색 갈래 표). 표는 CHANGELOG 359차 절
- [ ] 359차에 보고 두 것 — (1) 켬·고름을 바탕 틴트만으로 보이는 칸(리본 켬 단추·표 고른 줄·현재 줄·파일 탭·팔레트 탭·도면 비교 막대 켬 단추·도면층 필터 막대 켬 아이콘 — 1.03~1.28:1)과
  입력 칸 테두리(`--border-soft` — 대화 상자 값 칸·찾기·리본 고르기·색 값 칸 1.24~1.51:1)는 3:1 밑 — 테두리·띠 같은 표시 꼴을 새로 하거나 구분선과 나눈 토큰이 필요(보통 화면이 바뀜·이번 차수 새 토큰 0).
  (2) 쓸 수 없는 칸은 흐림(색)으로만 보임(1.4.1). (3) 어두운 테마 상태 막대·보기 막대 켬 아이콘(--accent on 틴트)은 3.02로 기준에 바짝, 명령행 초점 테두리의 바깥 쪽(밝은 테마 — 어두운 도면)은 약 2.9
  (안쪽 판정). (4) 실제 화면·색 측정기로 본 확인은 하지 않음(CSS 셈 — 글꼴 굵기·앤티에일리어싱 밖). (5) 358차·357차·356차·355차·354차 보고 둔 것 그대로. 원어민 검토 없음
- [x] 명령행 물음 글을 입력 칸에 잇고, 보이는 이름표가 div 안 글이라 이름이 없던 대화 상자 칸 아홉을 그 글로 잇기(360차, WCAG 2.2 3.3.2 — 이 앱에서 처음): `src`의 칸 만드는 줄 170(52파일)·
  자리 글 24줄을 모아 도우미 길(`form()` 부르는 곳 76·관리자 창 `row()`·팔레트 특성 줄·대화 상자 지역 줄)은 묶어 통과, 도우미 밖·자리 글·aria-label만 칸은 자리마다 판정.
  고침: 명령행 입력 칸 `aria-describedby` → 물음 글(이름 「명령 입력」 그대로), 선종류 관리자 3·이름 바꾸기 기존 이름 1·신속 선택 5칸 줄 `div` → `label`(보이는 글이 이름 — 배치 그대로).
  새 원문 0. `tests/ui/labels360.test.ts`(진짜 명령행·대화 상자의 이름·설명, 칸 만드는 자리·자리 글 자리 표 — 표 밖 새 자리면 실패). 표는 CHANGELOG 360차 절
- [ ] 360차에 보고 두 것 — (1) 자리 글(placeholder)만 있는 칸 열: 별칭 편집·시스템 변수 창 검색, 블록 팔레트 이름 필터, 도면층 팔레트 찾기, 찾기 및 대치의 찾을 문자·대치할 문자,
  QuickCalc 식·변수 이름, 객체 선택 필터 값 — 보이는 이름표를 더하면 칸 배치가 바뀜(새 이름표 글). (2) 빈 명령행은 자리 글 「명령 입력」만(물음 「명령:」을 늘 두면 줄 모양이 바뀜 — AutoCAD도 빈 명령행에 자리 글).
  (3) 값 칸마다 이름표가 없는 줄: 객체 선택 필터의 종류·연산자·값, QuickCalc 단위 변환 수·두 단위(묶음 제목만), 도면층 특성 팔레트 치수 탭 거르기 고르기는 이름도 없음(값 글만 — 4.1.2 몫),
  글 편집기 도구 모음의 스타일·글꼴 고르기(값과 풀이 글만), 여러 줄·테이블 스타일 관리자 목록(「스타일:」 머리 없음). (4) 넣기 전에 범위 안내가 없는 칸: 도면 비교 허용 오차(0~14)·
  도면층 상태 투명도(0~90)·문자 스타일 폭 비율(0.01~100)·기울기 각도(−85~85)·색 고르기 색인 번호(1~255)·표 셀 행 높이·열 폭(> 0) — 넘으면 되돌리거나 넣은 뒤 오류 글(354차),
  form() 칸별 범위는 칸마다 대조하지 않음. (5) 꼭 넣어야 하는 칸을 미리 보이는 꼴은 이 앱에 없음(이름 칸은 비우면 확인 때 오류 글). (6) 실제 화면 읽기 프로그램으로 본 확인은 하지 않음(jsdom 이름 어림).
  (7) 359차·358차·357차·356차·355차·354차 보고 둔 것 그대로. 원어민 검토 없음
- [x] 창 제목 꼬리를 사이트 이름으로 맞춰 다른 언어 화면에서 한국어 파일 이름이 바뀌지 않게, 탭을 바꾸면 탭 글과 같은 저장 이름으로(361차, WCAG 2.2 2.4.2·3.1.1·3.1.2 — 이 앱에서 처음):
  제목 자리 7·html lang 자리 5·다른 언어 부분 8갈래를 열기·탭 바꿈·저장·닫기·언어 바꿈 앞뒤로 판정. 닫은 뒤 제목(og:title — 번역층이 언어마다 다시 씀)·html lang·언어 메뉴 lang은 통과.
  고침: 문서 제목 꼬리 「OpenCAD DWG·DXF」가 사이트 이름과 달라 번역층이 제목 통째를 옮겨 「도면층 정리.dwg」가 영어 화면에서 「Layer 정리.dwg」(틀 「도면층 {0}」)로 바뀌던 것 —
  `filetext.ts` `docTitle()`(꼬리 = 사이트 이름 「OpenCAD DWG·DXF 캐드」, 이미 있는 열쇠)로 앞 파일 이름은 그대로·꼬리만 그 언어 값, `activate`는 탭 글과 같은 `saveName`(옛 `name`).
  번역층 제목 고리(`i18n.ts`)는 되찾은 원문(`titleSource`)을 옮겨 씀 — 한글 없는 다른 언어 제목 값이 들면 지금 글을 다시 써 끝없이 돌던 것(STEP 249차 꼴, 이 앱의 지금 길에서는 생기지 않음).
  새 원문 0. `tests/ui/title361.test.ts`(진짜 번역층·activate로 다섯 언어 제목·html lang·언어 메뉴 lang, /en/에서 연 뒤 제목 바뀜 차례 셋 이하, 제목 쓰는 줄 수·꼬리 소스 셈). 표는 CHANGELOG 361차 절
- [ ] 361차에 보고 두 것 — (1) 정적 쪽 언어 고르기 줄 이름 aria-label 「Language」가 다섯 쪽 모두 영어·lang 없음(공용 사이트 도구 `opencad-site-kit` localization-plugin — 앱 안에서는 시작 안내가
  편집기로 바뀌며 사라짐). (2) 번역층 제목 고리는 사이트 이름 꼬리가 아닌 제목을 통째로 옮긴다(도면 글 지킴 없음) — 지금 앱이 쓰는 제목은 문서 제목과 og:title 값뿐이라 닿지 않음.
  (3) 문서 탭 닫기 단추 이름은 처음 이름(`name`)으로 「… 닫기」 — 탭 글(저장 이름)과 다름(다른 이름으로 저장한 도면만, 2.5.3 몫 — 363차가 고침: 탭 글과 같은 `saveName`). (4) 실제 화면 읽기 프로그램으로 본 확인은 하지 않음.
  (5) 360차·359차·358차·357차·356차·355차·354차 보고 둔 것 그대로. 원어민 검토 없음
- [x] 도면층 필터 대화 상자 안내가 옮길·놓을 목록을 「왼쪽」·「오른쪽 목록」 자리로만 부르던 것을 그 목록의 보이는 이름과 함께(362차, WCAG 2.2 1.3.3·1.3.2 — 이 앱에서 처음):
  (가) 자리·방향·색·모양 낱말이 든 화면 원문 142(사전 열쇠)를 갈래로 — 명령 물음·옵션 43·정렬 이름 44·도면 안 자리 21·마우스 단추 12·도면 색 8·등각평면 7·그 밖 셈 밖 3, 이름 함께 통과 2, 실패 2.
  그 밖 낱말 173은 손으로(실패 0). (나) 차례를 바꿀 수 있는 CSS 규칙 45(order·*-reverse·grid-area 0) — 앱 틀 행 번호는 DOM 차례 그대로, 떠 있는 칸은 같은 자리이거나 열면 초점이 그 안으로 가는 팝업·창 — 통과 33·셈 밖 12·실패 0.
  고침: 도면층 필터 삭제 「남길 필터를 왼쪽 "유지할 필터" 목록으로 옮긴 뒤 …」, 그룹 필터 「도면층을 끌어 오른쪽 "그룹 필터의 도면층" 목록에 놓거나 …」(원문 둘·다섯 언어, 따옴표 안 이름은 언어마다 그 화면 글 그대로).
  `tests/ui/sensory362.test.ts`(낱말 든 사전 열쇠 갈래·수, 고친 둘의 다섯 언어 이름, styles.css·index.html·.ts 창 CSS 차례 규칙 표 — 표 밖 새 원문·규칙이면 실패, 앱 틀 행 번호). 표는 CHANGELOG 362차 절
- [ ] 362차에 보고 두 것 — (1) 낮은 화면(높이 480px 밑) 휴대폰 결과 카드는 동작 단추가 닫기 단추보다 앞에 보이나 DOM·Tab은 닫기가 먼저(뜻은 같아 1.3.2 통과 — 2.4.3 초점 차례 몫 — 363차에 다시 봄: 보통 화면 차례와 달라 둠, 363차에 보고 두 것).
  (2) 도면층 필터 삭제 안내의 둘째 문장 「그 필터는 위쪽으로 옮겨 남깁니다」(나무 단계 위로)는 영어·일본어·중국어 값이 「맨 위로」로 읽힘 — 번역 다듬기 몫(363차가 고침 — 독일어 값도). (3) 셈 꼴은 리드 낱말 열넷만 시험이 지킴(그 밖 낱말 173은 이번 손 판정).
  (4) 실제 화면 읽기 프로그램으로 본 확인은 하지 않음. (5) 361차·360차·359차·358차·357차·356차·355차·354차 보고 둔 것 그대로. 원어민 검토 없음
- [x] 문서 탭 닫기 단추 이름을 탭 글과 같은 저장 이름으로, 도면층 필터 삭제 안내의 「위쪽으로」 번역을 부모 쪽 단계 뜻으로(363차 — 361·362차가 남긴 작은 것, WCAG 2.2 2.5.3·4.1.2):
  탭 닫기 단추 이름 「{0} 닫기」의 이름이 처음 이름(`name`)이라 다른 이름으로 저장한 도면·복구본은 보이는 탭 글(`saveName`)과 달랐음 → 탭 글과 같은 `saveName`.
  필터 삭제 안내 둘째 문장(앱은 남길 필터를 가장 가까운 남는 부모 아래로, 없으면 맨 위 단계로 옮김 — `deleteLayerFilters`)의 영어·일본어·중국어·독일어 값이 「맨 위로」로 읽히던 것을
  「남는 가장 가까운 부모 단계로 올려」 뜻으로(부모 낱말은 사전의 부모 필터 오류 글과 같게, 중국어는 사용자에게 시키던 꼴도). 새 원문·새 열쇠 0.
  `tests/ui/leftover363.test.ts`(탭 줄을 그려 닫기 단추 이름 = 탭 글의 이름, 네 언어 값의 「맨 위」 낱말 0·부모 낱말). 표는 CHANGELOG 363차 절
- [ ] 363차에 보고 두 것 — (1) 낮은 화면(높이 480px 밑) 휴대폰 결과 카드 Tab 차례: 보통 화면은 「결과 글 · 닫기 / 동작 줄」(DOM 차례와 같음), 낮은 화면은 「결과 글 · 동작 · 닫기」 한 줄이라
  DOM을 낮은 화면에 맞추면 보통 화면 차례가 어긋나고, 낮은 화면 CSS를 DOM에 맞추면 ✕가 오른쪽 끝에서 비켜남 — 매체마다 다시 그리는 길은 설계 결정(2.4.3).
  (2) 실제 화면 읽기 프로그램·실제 휴대폰으로 본 확인은 하지 않음. (3) 362차 (3)(5)·361차 (1)(2)(4)(5)·360차~354차 보고 둔 것 그대로. 원어민 검토 없음
- [x] 바로 가기 메뉴를 닫을 때마다 창에 남던 바깥 누르기 듣개를 메뉴가 어떻게 닫히든 함께 떼기(364차 — 도면·명령·상자·메뉴마다 쌓이는 듣기·관찰자·시계 감사, STEP 252차와 같은 주제·이 앱에서 처음):
  다는 자리(window 달기 33·document 4·떼기 19·MutationObserver 31·disconnect() 31(낱 셈)·ResizeObserver 2·setInterval 6·clearInterval 5·matchMedia 1·AbortController 5)를 길마다 가름 —
  앱 한 번(생성자·startEditor 등록·한 번 깃발)·도면 열기·닫기 0·명령·상자·팔레트·비교 세션은 모두 끝날 때 뗌. 짝 모자람 둘(i18n 관찰자 둘은 dispose 한 줄·자동 저장 시계는 앱 한 번)은 통과.
  쌓이던 것 하나: `showMenu`의 바깥 누르기 듣개(창 capture)는 바깥을 눌러 닫을 때만 스스로 떼어 항목 고르기·Esc·Tab·closeMenu()·다른 메뉴 열기로 닫은 메뉴마다 하나씩 남음 →
  closeMenu가 Esc 듣개(351차)와 함께 떼고, 다음 틱에 달 때 그사이 닫힌 메뉴면 달지 않음. 새 원문 0.
  `tests/ui/listeners364.test.ts`(메뉴 닫는 길 여섯·초점 없는 메뉴 다섯 번씩, 진짜 시작 길에서 견본 도면 열기 — 명령·상자·팔레트·메뉴 — 닫기 다섯 번의 살아 있는 듣기·관찰자·시계 수, 꼴별 파일 셈). 표는 CHANGELOG 364차 절
- [ ] 364차에 보고 두 것 — (1) 입력 요청마다 명령의 AbortSignal에 다는 abort(once) 듣개는 그 명령이 끝날 때까지 남음(한 명령 안에서 요청 수만큼 — 명령과 함께 버려져 쌓이지 않음, 요청이 풀릴 때 떼려면 요청 길 셋을 함께 바꿈).
  (2) 인쇄 afterprint(once)는 afterprint를 주지 않는 옛 브라우저면 60초 대체 정리 뒤에도 다음 인쇄까지 남음. (3) 실제 브라우저 메모리 측정(큰 도면 여러 번 열고 닫기)은 하지 않음 — 부하로 생략.
  (4) 363차 (1)·362차 (3)(5)·361차 (1)(2)(4)(5)·360차~354차 보고 둔 것 그대로
- [x] 뷰포트 안 확대·이동 뒤 0.5초 안에 도면을 닫으면 닫은 도면에 ZOOM을 확정하던 것 막기(365차 — 끝난 뒤 늦게 도는 콜백 감사, 364차 쌓이는 듣기의 짝):
  setTimeout 49·clearTimeout 26·requestAnimationFrame 12·cancelAnimationFrame 2 — 짝 없는 44(셈 밖 5·살아 있음 보기 14·해 없음 20·둠 5)와 짝 있는 17(거둠 7·살아 있음 보기 2·해 없음 6·셈 밖 1·고침 1),
  약속 뒤 길 10(도면 열기·참조·SHX 글꼴·대화 상자 안 async 처리기 19곳 — 건드리던 것 0). 건드리던 것 하나: MSPACE 뷰 미룸(`onViewportView` → `flushViewportView`)을 거두는 자리에 도면 닫기가 없어
  0.5초 안에 닫은 도면의 편집 세션에 확정 → 확정 앞에서 그 도면이 열려 있는지 봄(탭만 바꾼 것은 원래 도면에 확정 — 그대로). 새 원문 0.
  `tests/ui/latecallbacks365.test.ts`(닫기·대조·탭 바꿈 셋, setTimeout·rAF 자리 줄 글과 판정·clearTimeout·cancelAnimationFrame 파일 셈). 표는 CHANGELOG 365차 절
- [ ] 365차에 보고 두 것 — (1) 블록 팔레트에 끌어 놓은 자리 넣기(blkcmds-palette.ts feed)는 삽입점 물음을 25ms씩 1초까지 기다려 지금 점 물음에 넣음: ADCADD 물음이 곧바로 떠 첫 번에 넣지만,
  되풀이를 그 ADCADD가 끝날 때 거두면 다른 명령 물음에 넣을 길이 아예 없어짐(366차가 고침: ADCADD가 끝나는 자리에서 멈춤 깃발). (2) 도면 비교·외부 참조 비교 시작·스냅샷(30ms 뒤)은 그사이 Esc로 명령을 취소해도 비교를 설치·스냅샷을 엶(명령 안 await 갈래 — 바쁨 막 동안 — 366차가 고침: 틈 뒤 명령의 취소 신호를 봄).
  (3) 배치 그리기(`ensureScene` — engine.build 뒤 addScene)는 그사이 도면이 닫혔는지 보지 않음(바쁨 막이 조작을 막아 지금은 길 없음 — 길이 생기면 `edits.rebuild` 꼴 한 줄).
  (4) LAYWALK·FIELD는 상자를 숨기고 도면에서 고르는 동안 탭을 바꾸거나 닫으면 고르기만 취소되고 상자가 다시 보임 — 닫은 도면의 상자가 남는 것은 상자 수명 설계(LAYWALK는 모델리스로 열린 동안 늘 그러함 — 366차가 고르기 길을 고침: 그 도면이 닫혔으면 상자를 닫음, 고르지 않을 때 닫아도 남는 모델리스 상자는 366차에 보고 두 것).
  (5) 실제 브라우저로 본 확인은 하지 않음 — 부하로 생략. (6) 364차 (1)(2)·363차 (1)·362차 (3)(5)·361차 (1)(2)(4)(5)·360차~354차 보고 둔 것 그대로
- [x] 비교 시작 30ms 틈·LAYWALK·FIELD 숨긴 상자 고르기·블록 팔레트 놓은 자리 넣기 — 끝난 명령·닫은 도면에 늦게 남던 것 막기(366차 — 365차 보고 둔 (1)·(2)·(4)):
  App.run이 명령 문맥에 취소 신호(`CommandContext.signal` — 그 명령의 AbortController)를 주고, 도면 비교·비교 스냅샷·외부 참조 비교는 바쁨 막 틈(30ms) 뒤에 그 신호를 봐
  Esc·탭 바꿈·도면 닫기로 끝난 명령이 비교를 설치(닫은 도면에도)·스냅샷을 열지 않음(만든 세션은 닫음). LAYWALK·FIELD 「객체 선택」은 고르기 뒤 그 도면이 닫혔으면 상자를 다시 보이지 않고 닫음
  (탭만 바꾸면 그대로 다시 보임). 블록 팔레트 놓은 자리 넣기는 그 ADCADD가 끝나면 그만둠. 365차 늦은 콜백 표의 둠 5 → 1·살아 있음 16 → 20(줄 글 그대로). 새 원문 0.
  `tests/ui/latecallbacks366.test.ts`(비교 셋·스냅샷·신호·XCOMPARE 줄 차례·LAYWALK·FIELD 닫기와 탭 바꿈 대조·팔레트 놓기 대조와 Esc 뒤 다른 물음). 표는 CHANGELOG 366차 절
- [ ] 366차에 보고 두 것 — (1) LAYWALK는 고르지 않을 때(상자가 보일 때) 그 도면을 닫아도 모델리스 상자가 남음(명령이 끝나는 길이 상자 닫기뿐 — 도면 닫기를 듣는 길을 새로 만들어야 함, `App.onClosed`는 자동 저장본이 쓰는 한 자리).
  (2) 비교 스냅샷은 엔진 adopt(문서 넘기기) 뒤에 취소해도 스냅샷 도면을 엶(받은 문서를 엔진에서 닫는 길이 따로라 이번에 손대지 않음). (3) 365차 (3) 배치 그리기 중 닫힘·투명 계산기 답 넣기(0ms) 그대로.
  (4) 실제 브라우저로 본 확인은 하지 않음 — 부하로 생략. (5) 364차 (1)(2)·363차 (1)·362차 (3)(5)·361차 (1)(2)(4)(5)·360차~354차 보고 둔 것 그대로
- [x] 워커와 주고받는 메시지를 풀지 못하거나 보내기가 던지면 요청이 끝나지 않던 것 — 여는 중 상자가 남지 않게(367차 — 워커 오류 길 감사, STEP 254·SKP 256·NC 240차와 같은 주제):
  처리 길 22(워커 갈래 11·메인 11) 가운데 응답 없이 남던 둘(워커 쪽·메인 쪽 messageerror — 받는 자리 0)과 보내기가 던지면 기다림에 남던 것 하나를 고침.
  워커 `self.onmessageerror`는 id 0 오류(code `worker`)를 보내고 메인은 그것과 자기 `worker.onmessageerror`를 워커 오류와 같은 길로 받아 기다리던 요청을 모두 끝냄(워커는 그대로),
  open·adopt·save·build는 한 자리(`request`)에서 보내기가 던지면 기다림에서 빼고 그 오류로 끝냄. 알림은 이미 있는 원문(새 원문 0).
  `tests/app/workererror367.test.ts`(워커 처리기 직접·가짜 Worker·진짜 App 열기 — 여는 중 상자 닫힘·늦은 응답 버림·onerror와 응답 없음 대조). 표는 CHANGELOG 367차 절
- [ ] 367차에 보고 두 것 — (1) 열기·받기(open·adopt)가 장면 뒤에 실패하거나 메인이 그 요청을 먼저 끝낸 뒤(messageerror·onerror) 늦게 끝난 열기는 워커 쪽 문서 목록에 그 문서가 남음(메모리 — 메인이 docId를 몰라 닫지 못함; 워커 catch에서 그 docId를 지우거나 메인이 버린 늦은 document의 docId로 close를 보내는 길 — 368차가 고침: 둘 다).
  (2) 응답 없음(워커가 끝없이 돎·소리 없이 멈춤)은 시간 한도가 없어 여는 중 상자가 남음 — 큰 도면은 몇 분 걸려 한도가 정상 열기를 끊음(취소 단추·한도는 설계 결정). (3) 응답 없는 보내기(hide·images·shx·edit·replace·closeDoc)가 던지면 부른 자리로 동기 예외(기다리는 요청은 없음 — 368차가 고침: replace 뺀 다섯, 편집은 onEditFailed로).
  (4) 실제 브라우저 워커로 본 확인(messageerror를 실제로 일으키기)은 하지 않음 — 부하로 생략. (5) 366차 (1)~(3)·365차 (3)·364차 (1)(2)·363차 (1)·362차 (3)(5)·361차 (1)(2)(4)(5)·360차~354차 보고 둔 것 그대로
- [x] 열기·받기가 실패하거나 먼저 끝낸 뒤 워커에 남던 도면 문서 닫기·응답 없는 보내기가 던져 편집 커밋·도면 닫기가 반쯤 멈추던 것(368차 — 367차 보고 둔 (1)·(3)):
  워커 열기·받기는 만든 문서 번호를 쥐고 실패하면 catch에서 목록에서 지움. 메인은 먼저 끝낸 열기의 늦은 문서와 장면·문서를 받은 뒤 끝낸 요청(한 자리 `fail`)의 번호로 이미 있는 닫기를 보냄
  (늦은 장면은 그리기도 보내 닫지 않음 — 열린 다른 도면은 그대로). 응답 없는 보내기(hide·images·shx·close·edit)는 한 자리(`send`)에서 던짐을 잡고, 편집은 그 커밋이 끝난 뒤 이미 있는 편집 실패 길(onEditFailed)로 다시 맞춤.
  replace는 그대로 던짐(부른 자리가 「다시 맞췄습니다」를 건너뛰게). 새 원문 0. `tests/app/workerleak368.test.ts`(워커 처리기 직접·가짜 Worker 보낸 것 목록·보내기 던짐과 replace 대조). 표는 CHANGELOG 368차 절
- [ ] 368차에 보고 두 것 — (1) replace까지 던지는 이중 실패(메인 문서 자체를 복제할 수 없을 때)는 다시 맞출 길이 없어 워커 문서가 옛것으로 남고 워커는 어긋남을 모름(저장이 옛 문서를 쓸 수 있음 — 메인 쪽 어긋남 표시·저장 거절은 설계 결정).
  (2) App.openFile은 열기 결과를 받은 뒤 탭 만들기(addDocument)가 던지면 그 번호를 닫지 않음(메인 앱 쪽 다른 길 — 이번에 손대지 않음). (3) 실제 브라우저 워커로 본 확인(DataCloneError·messageerror를 실제로 일으키기)은 하지 않음 — 부하로 생략.
  (4) 367차 (2)·366차 (1)~(3)·365차 (3)·364차 (1)(2)·363차 (1)·362차 (3)(5)·361차 (1)(2)(4)(5)·360차~354차 보고 둔 것 그대로
- [x] 브라우저 저장소가 막히거나(사생활 보호 창·저장소 끔·iframe) 가득 차거나 깨져도 바꾼 설정을 그 창에서 듣고, 자동 저장이 실패해 도면을 잃지 않게(369차 — 저장소 실패 견딤 감사, STEP 256차와 같은 주제):
  공용 보관 값 `src/app/prefstore.ts`(mgr-ui prefGet/prefSet을 옮김 — 편집기 조각만) — 쓰기에 실패하면 이 창 기억, 읽기는 이 창 기억 먼저(가득 찬 저장소의 옛 값이 바꾼 값을 가리던 것 — 이 브라우저 시스템 변수·OPTIONS·비교 변수·OFFSETGAPTYPE).
  SAVETIME(0으로 꺼도 10분마다 자동 저장하던 것)·HYPERLINKOPTIONS·XFADECTL·REFEDIT·ETRANSMIT·TXT2MTXT 설정·NEW 템플릿·휴대폰 보기 스냅은 공용으로, COLORTHEME은 첫 화면 조각이라 이 창 값 한 변수(테마 단추가 밝게에서 돌아오지 못하던 것 — OPTIONS도 같은 길).
  util2-ui loadPref는 꼴이 기본값과 다른 저장값을 기본값으로(MATCHPROP 설정이 new Set(5)로 던지던 것 등). 자동 저장은 남기지 못하면 다음 차례에 다시, 새 판으로 바꾸기는 자동 저장본이 모자라면 새로 고치지 않음, 복구 목록은 다른 꼴 항목을 거름, 최근 문서 열기 onblocked는 거부.
  새 원문 0. `tests/app/storage369.test.ts`(가짜 저장소 게터 — 막힘·가득 참·깨짐, 실제 App 명령, IndexedDB 실패 갈래, 저장소에 직접 닿는 자리 셈). 표는 CHANGELOG 369차 절
- [ ] 369차에 보고 두 것 — (1) AUTOSAVENOW는 자동 저장이 실패해도(저장소 가득 참·막힘) 「자동 저장할 바뀐 도면이 없습니다.」라고 알림, 새 판으로 바꾸기가 자동 저장본이 모자라 새로 고치지 않을 때도 까닭 글 없이 「새 버전이 있습니다」만 다시 뜸(실패 알림 원문이 없음 — 새 원문 다섯 언어 — 370차가 고침: 새 원문 하나로 두 자리).
  (2) 저장값 안쪽 칸 꼴(QUICKCALC 기록의 history·vars, CTB 펜 칸, REFEDIT·ETRANSMIT·TXT2MTXT 설정 칸)은 보지 않음(겉 꼴만 거름). (3) autosave·fontstore 열기가 onblocked 뒤 늦게 성공하면 그 연결이 닫히지 않고 남음(판 1이라 다른 열기를 막지 않음), recent.ts는 transaction이 던지면 연결을 닫지 않음.
  (4) 실제 브라우저 사생활 보호 창·실제 저장 한도(휴대폰)로 본 확인은 하지 않음 — 부하로 생략. (5) 368차 (1)~(3)·367차 (2)·366차 (1)~(3)·365차 (3)·364차 (1)(2)·363차 (1)·362차 (3)(5)·361차 (1)(2)(4)(5)·360차~354차 보고 둔 것 그대로
- [x] 저장 창·클립보드·전체 화면·캔버스가 거절하거나 실패해도 까닭을 알리고 명령이 끝나게, 자동 저장 실패를 「없습니다」로 알리지 않게(370차 — 내보내기·복사·저장 실패 견딤 감사, STEP 257·SKP 259차와 같은 주제):
  SAVEAS 저장 창은 사용자가 닫은 것(AbortError)만 취소, 창을 띄울 수 없으면(iframe SecurityError·NotAllowedError) 이미 있는 「파일에 쓰지 못해 내려받기로 저장합니다: {0}」로 내려받기(전에는 늘 「저장을 취소했습니다.」).
  PNGOUT·JPGOUT·BMPOUT은 캔버스가 그림을 내주지 않으면 「그림을 만들지 못했습니다」, PREVIEW 미리보기 그림 주소는 그림을 읽으면 거둠(Esc·닫기로 닫아도), PLOT 브라우저 인쇄는 그림을 못 읽어도 끝남(만들다 던지면 만든 주소를 거둠).
  치수 스타일 비교·글 편집기 메뉴의 복사·잘라내기·붙여넣기는 클립보드가 없거나 거절하면 이미 있는 원문으로 알림(잘라내기는 지우지 않음, 읽기 함수가 없어도 던지지 않음). FULLSCREEN 나가기 거절은 잡고 들어가기가 없으면 알림.
  도면 복구 관리자 「내려받기」는 주소를 못 만들어도 단추 밖으로 던지지 않고 「저장하지 못했습니다: {0}」. AUTOSAVENOW·새 판 바꾸기는 자동 저장본을 남기지 못하면 새 원문 하나(다섯 언어)로 알림.
  `tests/app/exportfail370.test.ts`(진짜 시작 길 — 저장 창·클립보드·전체 화면·캔버스·주소·IndexedDB 가짜, 26). 표는 CHANGELOG 370차 절
- [ ] 370차에 보고 두 것 — (1) 전송 보고서 「다른 이름으로 저장…」·도면층 상태 「내보내기」 단추도 내려받기 주소를 못 만들면 단추 처리기 밖으로 던짐(수 KB 글이라 메모리 실패가 닿지 않아 둠).
  (2) 글 편집기 「잘라내기」는 클립보드가 거절하면 알리기만 하고 지운 글은 되돌리기(Ctrl+Z)로 — 쓰기가 끝난 뒤 지우게 하면 편집 차례가 비동기로 바뀜(설계 결정). (3) AUTOSAVENOW가 30초 자동 저장 차례와 겹치면(그 차례가 아직 쓰는 중) 실패로 알릴 수 있음(드묾).
  (4) 실제 브라우저 저장 창·클립보드 권한·캔버스 한도(휴대폰)로 본 확인은 하지 않음 — 부하로 생략. (5) 369차 (2)~(4)·368차 (1)~(3)·367차 (2)·366차 (1)~(3)·365차 (3)·364차 (1)(2)·363차 (1)·362차 (3)(5)·361차 (1)(2)(4)(5)·360차~354차 보고 둔 것 그대로
- [x] 보기 링크의 가운데·크기가 쓸 수 없이 크거나 링크가 앱이 만들 수 없이 길면 버리고, ?open= 주소 끝 이름이 끊긴 퍼센트 꼴이어도 받은 도면을 열게(371차 — 주소로 받는 값 견딤 감사, STEP 258·NC 243·SKP 260차와 같은 주제):
  보기 링크(#view=)는 시작할 때·hashchange 모두 가운데·크기를 |값| < 1e20(앱의 「범위 없음」 표지 $EXTMIN 1e20)만 받음 — 전에는 c:1e308이 화면 가운데 (x0+x1)/2를 Infinity로 넘겨 그리기 영역이 비고, s:1e308은 배율 한도에 묶여 도면이 점 하나.
  view 값이 4096자를 넘으면(앱이 만드는 값은 길어야 2.4천 자) 다 풀지 않고 버림. ?open= 주소 끝 이름은 못 풀면 주소 글 그대로의 이름으로 연다(전에는 받은 도면을 「파일을 받지 못했습니다: URI malformed」로 버림).
  그 밖(받기 전에 거르는 javascript:·data:·file:, 잘못된 주소·CORS·404 받기 실패 알림, 없는 배치 알림 하나, 남의 글은 글 마디, 한 번 쓰는 ?recent=·?share-error= 지움, 모르는 언어 마디는 한국어)은 통과. 새 원문 0.
  `tests/app/urlinput371.test.ts`(진짜 시작 길을 그 주소로 — 시작 보기 링크·hashchange·?open=·공유 받기 인자·언어 마디, 34). 표는 CHANGELOG 371차 절
- [ ] 371차에 보고 두 것 — (1) site-kit withoutLaunchQuery는 날 인자 조각으로 걸러, 퍼센트 부호화한 열쇠(`?%72ecent=`)는 URLSearchParams가 recent로 읽어 쓰는데 주소에서 지우지 않음(다시 읽으면 또 씀 — site-kit 몫).
  (2) 배치 탭으로 바꾸는 보기 링크가 그 배치 그리기(engine.build)에 실패하면 applyViewLink 거부를 hashchange·첫 적용의 `void`가 받지 않음 — 탭 누르기(shell)·탭 넘기기(app)도 같은 `void app.setSpace` 꼴이라 엔진 실패 길 전체의 일(주소 값 탓 아님 — 372차가 고침: 명령 밖 다섯 자리를 trySetSpace로).
  (3) 실제 브라우저 주소 막대·실제 다른 출처 받기(CORS)로 본 확인은 하지 않음 — 부하로 생략. (4) 370차 (1)~(4)·369차 (2)~(4)·368차 (1)~(3)·367차 (2)·366차 (1)~(3)·365차 (3)·364차 (1)(2)·363차 (1)·362차 (3)(5)·361차 (1)(2)(4)(5)·360차~354차 보고 둔 것 그대로
- [x] 배치 그리기에 실패한 공간 바꾸기를 알리고 늦게 끝난 앞 바꾸기가 새 공간을 덮지 않게, 예제·최근 문서·필드 대화 상자를 두 번 눌러도 하나만(372차 — 연타·재진입 견딤 감사, NC 244·STEP 259·SKP 261차와 같은 주제):
  공간 바꾸기(setSpace)는 차례 번호로, 그리는 사이 또 바꾸거나 다른 도면을 고르면 늦게 끝난 앞 바꾸기와 그 실패를 버림 — 전에는 탭 A를 그리는 사이 누른 탭 B·지금 공간 탭을 A가 덮고, 다른 도면을 고른 뒤 끝나면 화면만 앞 도면.
  명령 밖 공간 바꾸기 다섯 자리(배치 탭 누르기·Ctrl+PgUp/PgDn·탭 오른쪽 메뉴·보기 링크·Ctrl+클릭 하이퍼링크 — 371차 (2)는 셋으로 셈)는 그리기 실패를 trySetSpace가 받아 「오류: {0}」, 탭 메뉴는 그 배치로 바꾸지 못하면 명령을 돌리지 않음.
  예제 도면 열기·최근 문서 한 줄은 받는·읽는 동안 또 누르면 그 열기를 함께 기다림(전에는 탭 둘), 글 편집기 필드 넣기·필드 편집·스택 특성은 편집기 대화 상자가 열렸거나 여는 중이면 열지 않음(전에는 둘).
  그 밖(최근 목록·비교 쪽 장면 차례 번호, 스크립트 고리·비교 다시 계산·AutoLISP·빠진 참조 바쁨 깃발, 리본·블록 팔레트·스냅 재지정 명령 체계, 고르기 창 모달, 같은 탭 두 번·전체 보기·글꼴 멱등, 파일 놓기)은 통과. 새 원문 0.
  `tests/app/reentry372.test.ts`(진짜 시작 길 — 가짜 엔진의 공간 그리기를 붙잡아 끝내거나 실패시킴, 18). 표는 CHANGELOG 372차 절
- [ ] 372차에 보고 두 것 — (1) 여러 열기를 겹치면(예제를 여는 사이 파일 놓기 등) 먼저 끝난 열기의 finally가 바쁨 막과 뒤 열기의 미리 보기를 먼저 지움(결과는 같음 — 뒤 열기의 다음 진행에 막이 다시 뜨고 도면은 바르게 열림 — 373차가 고침: 미리 보기는 자기 것만 떼고 막·시작 화면은 마지막 열기가 끝날 때).
  (2) 외부 참조 비교 다시 계산의 30ms 미룸 사이에 참조 다시 로드가 끝나면 「다시 비교했습니다」 글만 옛 셈(겹친 다시 계산은 바쁨 깃발로 버리고 셈은 지금 설정으로). (3) 공간 장면을 그리는 사이 그 도면을 닫으면 ensureScene이 늦게 온 장면을 닫은 도면에 더함(늦은 콜백 — 그 도면의 GPU 버퍼가 남을 수 있음 — 373차가 고침: 닫혔으면 장면을 만들지 않고 「취소」로).
  (4) 필드 넣기·필드 편집이 필드 모듈을 받지 못하면(오프라인 첫 쓰기) `void`가 받지 않음(재진입 탓 아님 — 나눠 받기 실패 길 — 373차가 고침: 「오류: {0}」 줄로 알리고 글 상자로). (5) 명령 안에서 공간을 바꾸는 사이(-PLOT·LAYOUT 등) 탭을 누르면 이제 명령은 사용자가 고른 공간에서 이어 감(전에는 명령의 공간이 늦게 이김 — 둘 다 드묾).
  (6) 실제 브라우저·실제 손가락 연타로 본 확인은 하지 않음 — 부하로 생략. (7) 371차 (1)(3)·370차 (1)~(4)·369차 (2)~(4)·368차 (1)~(3)·367차 (2)·366차 (1)~(3)·365차 (3)·364차 (1)(2)·363차 (1)·362차 (3)(5)·361차 (1)(2)(4)(5)·360차~354차 보고 둔 것 그대로
- [x] 공간을 그리는 사이 닫은 도면에 장면을 더하지 않게, 필드 모듈을 받지 못해도 알리고 글 편집으로 돌아가게, 겹친 열기에서 먼저 끝난 열기가 뒤 열기의 막·미리 보기를 걷지 않게(373차 — 372차 보고 둔 (3)·(4)·(1)):
  공간 장면 그리기(ensureScene)는 그 도면이 아직 열려 있을 때만 장면(GPU 버퍼)을 만들고, 그리는 사이 닫혔으면 「취소」로 끝냄(기다리던 BEDIT·PLOT·MVIEW 등은 「*취소*」, 탭 누르기는 차례 번호로 조용히) — 전에는 닫은 도면에 새 장면이 남고 명령은 닫은 도면으로 이어 감.
  글 편집기 필드 넣기·필드 편집은 필드 모듈(나눠 받는 조각)을 받지 못하면 명령 밖 실패와 같은 「오류: {0}」 줄로 알리고 글 상자·고른 자리로 돌아감 — 전에는 잡히지 않은 거부.
  도면 열기는 여는 중 셈과 미리 보기의 주인으로, 먼저 끝난 열기는 자기 미리 보기만 떼고 바쁨 막·시작 화면은 마지막 열기가 끝날 때 걷음. 새 원문 0.
  `tests/app/reentry372.test.ts`에 다섯(필드 모듈 받기 실패 둘·그리는 사이 닫기 둘·열기 둘 겹침 — 가짜 엔진의 열기·그리기를 붙잡음). 표는 CHANGELOG 373차 절
- [ ] 373차에 보고 두 것 — (1) 공간 그리기(ensureScene)의 바쁨 막 걷기(`setBusy(null)`)도 주인을 보지 않아, 배치를 그리는 사이 도면을 열면 여는 중 막을 걷음(같은 꼴 — 여는 쪽 다음 진행에 다시 뜸, 결과 같음).
  (2) app.ts 명령 밖 `void import(…).then` 넷(두 번 누르기의 표 셀·표·문자 편집, 상태 막대 고르기 방식)도 조각을 받지 못하면 잡히지 않은 거부(필드와 같은 길 — 이번 셋 밖 — 374차가 고침: 「오류: {0}」 줄로. 넷째는 상태 막대가 아니라 Ctrl+H).
  (3) 실제 브라우저(오프라인 첫 쓰기·실제 GPU 버퍼)로 본 확인은 하지 않음 — 부하로 생략. (4) 372차 (2)(5)(6)·371차 (1)(3)·370차 (1)~(4)·369차 (2)~(4)·368차 (1)~(3)·367차 (2)·366차 (1)~(3)·365차 (3)·364차 (1)(2)·363차 (1)·362차 (3)(5)·361차 (1)(2)(4)(5)·360차~354차 보고 둔 것 그대로
- [x] 뷰포트를 최대화한 채 닫은 도면을 다음 VPMAX·VPMIN까지 쥐지 않게, 두 번 누르기(표 빈 셀·표·속성 블록)·Ctrl+H가 나눠 받는 조각을 받지 못해도 알리게(374차 — 닫은 도면 메모리 남음 감사·373차 보고 둔 (2)):
  탭을 닫은 뒤(새 도면을 열어 탭이 오가도) 닫은 도면이 앱에서 닿는 자리에 남는지 — 실제 앱에서 App과 내보낸 지금 비교·외부 참조 비교·글 편집기에서 닿는 것을 따라가는 걸음(넓이 우선, 한도 20만 — 6,034객체)과 GPU 버퍼 놓기 셈으로,
  걸음이 못 따라가는 모듈 안 변수는 코드로. App 필드·Shell·팔레트·편집 관리·비교 세션 길·GPU 버퍼는 이미 비우거나 WeakMap·차례로 버림(닿은 길 0·놓지 않은 버퍼 0).
  남던 것은 뷰포트 최대화 상태(viewtools-vpmax `maxed` — 지우는 곳이 다음 VPMAX·VPMIN뿐) 하나 — 처음 최대화할 때 도면 닫기 고리를 감싸 닫으면 놓음. 명령 밖 `void import(…).then` 넷은 명령 밖 실패 줄 「오류: {0}」(새 원문 0).
  `tests/app/closeleak374.test.ts`(진짜 시작 길·가짜 엔진·GPU 버퍼를 세는 그리기 틀, 6). 표는 CHANGELOG 374차 절
- [ ] 374차에 보고 두 것 — (1) 클립보드(COPYCLIP — 다른 도면에 붙일 때 원본 정의를 읽음)·블록 팔레트 「최근 사용」(30개 — 닫은 도면의 블록도 다시 넣음)은 원본 문서 전체를 쥔다(설계 — 닫아도 쓰는 기능; 놓으려면 필요한 정의만 떼어 쥐는 꼴로).
  (2) 참조 파일 캐시(refs `xrefFiles` — 이름 → 읽은 문서)는 그 참조를 쓰던 도면을 닫아도 남음(열린 도면끼리 함께 씀 — 쓰는 도면 셈이 필요). (3) 닫힌 함수(고리 사슬)는 걸음이 못 봄: 비교 중에 처음 VPMAX를 하면 최대화 모형 스타일 고리가 비교 세션의 고리를 앞 고리로 쥐어 그 세션(두 도면)이 남을 수 있음(드묾 — 고리 사슬은 빼지 않는 설계).
  (4) 실제 브라우저 메모리 재기(힙 스냅숏·GPU 메모리)는 하지 않음 — 부하로 생략. (5) 373차 (1)·372차 (2)(5)(6)·371차 (1)(3)·370차 (1)~(4)·369차 (2)~(4)·368차 (1)~(3)·367차 (2)·366차 (1)~(3)·365차 (3)·364차 (1)(2)·363차 (1)·362차 (3)(5)·361차 (1)(2)(4)(5)·360차~354차 보고 둔 것 그대로
- [x] 열린 메뉴·끌어 옮긴 블록 팔레트·디자인센터가 휴대폰을 돌리거나 창이 줄거나 소프트 키보드가 올라와도 창 밖에 남지 않게, 저장한 팔레트 폭이 좁아진 창에서 그리기 영역을 덮지 않게(375차 — 화면 크기 바뀜 견딤 감사):
  크기에 기대는 자리(`resize`·`ResizeObserver`·`visualViewport`·`matchMedia` 10자리, 창 폭·높이를 읽는 22줄)를 코드로 읽고 실제 앱(가짜 창 크기·visualViewport·ResizeObserver·그리기 틀)에서 돌려 봄.
  어긴 것 셋 — 바로 가기 메뉴(연 때 자리에 남음 → 처음 메뉴를 열 때 단 창·visualViewport 듣개 하나씩이 열린 메뉴를 보이는 영역 안으로), 떠 있는 블록 팔레트·디자인센터(끌어 옮긴 자리 → 처음 열 때 단 창 듣개가 끌기와 같은 한계로),
  오른쪽 팔레트 폭(저장한 900px이 800px 창에서도 → 그리기 영역에 240을 남기게 줄여 보임, 넓어지면 저장한 폭). 자판 CSS 변수·상태 막대 맞춤·캔버스·겹침 리본·글 편집기·동적 입력·명령 진행은 통과(새 원문 0).
  `tests/app/resize375.test.ts`(진짜 시작 길·가짜 엔진, 12). 표는 CHANGELOG 375차 절
- [ ] 375차에 보고 두 것 — (1) 글 편집기 도구 막대(textedit placeBar)는 창 높이로만 자르고 visualViewport를 보지 않는다(편집 칸은 브라우저가 초점 칸을 보이게 옮김 — 자판이 올라온 채 편집 칸이 아래 끝이면 막대가 자판 밑일 수 있음, 실기 필요).
  (2) 휴대폰 표 셀 편집의 보기 맞춤(tablecmds fitCellOnPhone)은 시작 때 한 번 — 편집하는 사이 돌리면 다시 맞추지 않음(편집기는 카메라를 따라감, 실기 필요). (3) 열린 메뉴는 지금 자리에서 넘친 만큼만 들여, 돌렸다 되돌려도 연 때 자리로 돌아가지 않음(보이는 것은 그대로 — 설계).
  (4) 실제 휴대폰 돌림·화면 자판·화면 나누기 확인은 하지 않음 — 부하로 생략. (5) 374차 (1)~(4)·373차 (1)·372차 (2)(5)(6)·371차 (1)(3)·370차 (1)~(4)·369차 (2)~(4)·368차 (1)~(3)·367차 (2)·366차 (1)~(3)·365차 (3)·364차 (1)(2)·363차 (1)·362차 (3)(5)·361차 (1)(2)(4)(5)·360차~354차 보고 둔 것 그대로
- [x] 내보낸 CSV(DATAEXTRACTION·TABLEEXPORT)에서 남이 만든 도면의 `=`·`+`·`-`·`@`·탭 머리 글이 수식으로 풀리지 않게, 글 편집기 글꼴 이름의 줄바꿈이 CSS를 깨지 않게, 도면층 이름 말풍선·다른 도면·PDF를 읽는 줄의 이름이 방향 바꿈 글자에 뒤집히지 않게(376차 — 파일에서 온 글 안전 감사):
  파일 글이 닿는 자리(HTML 넣기 5줄·DOM 도움 함수 html 칸 30·대화 상자 글 몸, 창 열기·내려받기, DXF·SVG·PDF·CSV·탭 글 내보내기, LISP·스크립트·필드·코덱 해석기, ft 없이 파일 이름을 잇는 줄)를 코드로 읽고 실제 앱(이름·글을 남이 만든 글로 바꾼 견본 도면)에서 돌려 봄.
  어긴 것 넷 꼴 — CSV 수식 머리(csvField·toCsv → 새 edit/util/csv.ts csvSafe가 수 꼴이 아닌 머리 칸 앞에 작은따옴표), 글꼴 CSS(cssFamily가 제어 문자도 뺌), 도면층 이름 칸 title·다른 도면/PDF 읽기 줄(ft).
  HTML로 풀리는 길·javascript: 창 열기·DXF 그룹 짝 깨기·SVG·PDF 글·해석기 저절로 돌기는 없음(새 원문 0). `tests/app/filetext376.test.ts`(진짜 시작 길·가짜 엔진, 11). 표는 CHANGELOG 376차 절
- [ ] 376차에 보고 두 것 — (1) ATTOUT 탭 글(blkcmds/attout.ts)은 값 머리를 막지 않는다 — AutoCAD ATTIN과 주고받는 꼴이라 값에 '를 붙이면 되읽을 때 값이 바뀜(호환이 앞섬 — 스프레드시트에서 열 때는 수식 머리가 풀릴 수 있음).
  (2) 치수 스타일 비교 「클립보드로 복사」(dimstyle.ts)의 탭 글도 머리를 막지 않는다(새로 찾음 — 같은 csvSafe 한 줄이 맞으나 실제 앱에서 수식 머리 변수 값을 만드는 시험이 커 다음 차수). (3) 리더가 표 이름(도면층 등)의 앞뒤 공백·제어 문자를 빼 읽는다(시험이 본 것 — 탭 머리·뒤 제어 문자가 빠짐, 읽기 정규화는 셈 밖).
  (4) 실제 브라우저·실제 남이 만든 DWG·AutoCAD에서 다시 연 DXF·스프레드시트에서 연 CSV는 확인하지 않음 — 부하로 생략. (5) 375차 (1)~(5)와 그 앞 차수 보고 둔 것 그대로
- [x] 한글 자판을 켠 채 누른 Ctrl+Z·Ctrl+A 같은 단축키가 라틴 자판과 같은 일을 하게, 입력기 조합을 끝내는 Enter·Space·Esc가 덜 된 글로 명령을 돌리거나 쓴 글을 지우지 않게, 한글 자리로 친 명령 이름·전각 숫자 좌표를 읽게(377차 — 입력기·자판 배치 키 견딤 감사):
  단축키를 읽는 자리 6·글 칸 키 듣개 30·명령 이름 찾기·수·좌표 읽기·input 사건 자리를 코드로 읽고 실제 앱(진짜 키 사건 — AZERTY·독일어·Dvorak·한글·키릴·かな·Process)에서 돌려 봄.
  어긴 것 다섯 꼴 — 단축키(ctrlAction은 늘 물리 키, 앱·그룹 고르기·도면층 도구 목록·글 편집기는 늘 적힌 글자 → 새 keys.ts shortcutKey: 적힌 글자 먼저, 라틴 밖 문자 글자·Process만 물리 키, 숫자 줄은 물리 키),
  그리기 영역의 입력기 첫 키(버려짐 → 명령행 초점), 글 칸 조합 중 키(창 앞 단계 거름 하나), 한글·전각 명령 이름(못 찾았을 때만 두벌식 → 라틴·NFKC로 한 번 더), 전각 수·좌표(commandline.ts halfwidthNumber — 수·좌표 글자뿐일 때만).
  폼 숫자 칸·특성 칸·LISP getreal(이미 있는 오류 글)·자동 완성 input은 통과(새 원문 0). `tests/app/ime377.test.ts`(진짜 시작 길·가짜 엔진, 14). 표는 CHANGELOG 377차 절
- [ ] 377차에 보고 두 것 — (1) 명령행에 친 한 음절이 명령 제목에 들면(두벌식 CO = 「채」) 자동 완성의 제목 찾기(한국어 제목으로 찾기 — 설계)가 Enter에 그 명령을 고른다(두벌식 바꾸기보다 먼저 — 바꾸면 제목 찾기가 바뀜).
  (2) 수를 먼저 받지 않는 글 프롬프트(allowText이고 preferNumber가 아님)의 전각 숫자는 글 그대로 명령에 간다(이름 글과 가리지 못함 — 점으로 읽히면 점). (3) 한글 자판으로 친 프롬프트 키워드(ㅊ = C 등)는 바꾸지 않는다(명령 이름만).
  (4) 실제 브라우저·실제 입력기(macOS·Windows 한글 입력기, Safari의 keyCode 229, 안드로이드 자판이 Enter를 229로 보내는지)는 확인하지 않음 — 부하로 생략. (5) 376차 (1)~(5)와 그 앞 차수 보고 둔 것 그대로
- [x] 시계를 뒤로 돌리면 자동 저장이 시계가 따라잡을 때까지 멈추지 않게, 방금 연 파일이 최근 문서에서 곧 지워지거나 맨 앞에 오지 않는 일과 앞날 기록이 내일 날짜로 보이는 일이 없게, 글 편집기에서 시계를 돌린 뒤 친 글자가 앞 되돌리기 묶음에 합쳐지지 않게(378차 — 탭 숨김·잠자기 뒤 시간 뜀 견딤 감사):
  rAF 12·performance.now 40·Date.now·new Date 42·setInterval 6줄에서 차이·간격·차례·예산을 재는 자리를 골라 코드로 읽고 실제 앱(진짜 시작 길·가짜 시계 setInterval·Date·performance)에서 돌려 봄.
  어긴 것 셋 — 자동 저장 간격(벽시계 차이가 음수면 멈춤 → 오래된 것으로), 글 편집기 되돌리기 묶음(벽시계 → 단조 시계), 최근 문서(시계를 뒤로 돌린 뒤 연 파일이 곧 지워지고 다시 연 파일이 맨 앞이 아님 → 이 창이 본 가장 늦은 때보다 앞서지 않게 적고, 앞날 때 글은 지금으로).
  두 번 누르기·Ctrl 한 번 누르기 등 짧은 간격 판정(단조 시계)·rAF(시각 인자 안 씀)·둘러보기 시계·시간 예산·총 편집 시간(쌓지 않음)은 통과(새 원문 0). `tests/app/timejump378.test.ts`(진짜 시작 길·가짜 엔진, 12). 표는 CHANGELOG 378차 절
- [ ] 378차에 보고 두 것 — (1) 총 편집 시간 $TDINDWG·경과 타이머 $TDUSRTIMER를 쌓지 않는다(파일 값 그대로 쓰고 읽음 — AutoCAD는 도면을 연 시간을 쌓고 TIME 켜기·끄기·다시가 있다; 기능 빈틈이라 이번 감사 밖).
  (2) 구속 풀기 마감(edit/constraint — 0.5~3초, performance.now)은 동기 계산 도중 기기가 잠들면 지나 덜 푼 결과일 수 있다(드묾 — 다시 하면 풀림). (3) 서비스 워커가 공유 받아 적는 최근 문서 때(tools/sw-template.js)는 지금 그대로라 시계를 뒤로 돌린 뒤 맨 앞이 아닐 수 있다(서비스 워커는 셈 밖 — 앱이 다음에 적을 때 바로잡음).
  (4) 실제 브라우저의 탭 숨김·잠자기(performance.now가 잠자는 동안 멈추는지)·시계 바꿈과 실제 AutoCAD의 편집 시간은 확인하지 않음 — 부하로 생략. (5) 377차 (1)~(5)와 그 앞 차수 보고 둔 것 그대로
- [x] 점 하나·길이 0인 도면의 처음 보기·ZOOM 범위가 배율 한도(1e12)로 가지 않게, 파일의 아주 큰·무한 호 각과 지도 좌표를 크게 확대한 격자·고르기에서 고리가 끝나게, 깨진 범위 글이 NaN·1e+21로 보이지 않게, 뒤집힌 한계에서 LIMCHECK가 모든 점을 막지 않게(379차 — 끝값 장면 견딤 감사):
  범위 자리(`extents|EXTMIN|EXTMAX|bbox|bounds` 37파일 100줄)·`while (` 48파일 90줄에서 범위 맞춤·격자·한계·값 글·각 고리를 골라 코드로 읽고 실제 앱(진짜 시작 길·가짜 엔진)·진짜 CadView 카메라·격자에서 돌려 봄.
  어긴 것 여덟 — 크기 0인 범위 맞춤(지금 배율 그대로 가운데만), 호 각 고리 8줄(edit/geom/math turnUp — 고리 없이 2π 나머지)·극 배열 그립·구속 변수 타원(2π 나머지 먼저), 지도 좌표 확대의 격자 선 번호·고르기 칸 번호(2^52 넘으면 긋지 않음·모든 상자),
  쓸 수 없는 한계(없는 한계로), 시스템 변수 글·길이 글의 NaN·Infinity·1e+21(AutoCAD 과학 꼴 1.0000E+21·「-」). 장면 범위·ZOOM 전체·격자 한도·스냅·플롯·그림 크기·보기 링크·그리기 원점(조각 원점·카메라 hi/lo)·지도 좌표 ID·DIST는 통과,
  선 종류 대시·해치 무늬·점 모양은 워커(코어) 한도(새 원문 0). `tests/app/extremes379.test.ts`(진짜 시작 길·가짜 엔진·진짜 CadView, 16). 표는 CHANGELOG 379차 절
- [ ] 379차에 보고 두 것 — (1) 빈 도면 표지 $EXTMIN 1e20은 자리 글 「100000000000000000000」 그대로(AutoCAD는 1.0000E+20 꼴 — 정확한 값이라 둠).
  (2) 공학·건축 단위(LUNITS 3·4 — 1.2e22 넘음)·분수 단위(5 — 1e21 넘음)의 깨진 좌표 글은 피트·정수 자리가 JS 꼴(1e+21)일 수 있다(십진만 고침 — 아주 드묾). (3) 선 종류 대시·해치 무늬·점 모양 크기 한도는 엔진 워커(코어) 몫 — 보고만.
  (4) 실제 브라우저·실제 지도 좌표 DWG·실제 AutoCAD는 확인하지 않음 — 부하로 생략. (5) 378차 (1)~(5)와 그 앞 차수 보고 둔 것 그대로
- [x] 같은 앱을 탭 둘로 열어도 다른 탭에서 바꾼 설정·명령 별칭·펜 표·보기 스냅이 이 탭의 옛 값으로 되돌아가지 않게, 살아 있는 다른 탭의 자동 저장본이 「복구할 도면」으로 보이거나 지워지지 않게(380차 — 여러 탭 견딤 감사):
  저장소 자리(`localStorage|sessionStorage|indexedDB|openDB|prefGet|prefSet` 27파일)를 모두 표에 넣고 실제 앱(진짜 시작 길·가짜 엔진)에서 이 탭이 일하는 사이 다른 탭이 쓴 것처럼 localStorage를 바꾸고 가짜 IndexedDB를 둘이 함께 써 봄.
  어긴 것 — 묶음 값을 옛 값 전체로 다시 쓰던 자리(util2-ui loadPref 창 기억·자동 구속·MATCHPROP·TXT2MTXT·전송·참조 편집 설정·ALIASEDIT·플롯 스탬프·펜 표·보기 스냅·OPTIONS — prefstore mergeChanged·prefMerge로 쓰기 직전 다시 읽어 바꾼 칸만),
  자동 저장 복구가 살아 있는 다른 탭의 것을 넣던 것(창마다 Web Locks 잠금 — 쥔 창의 것은 뺌). 자동 저장 열쇠·최근 문서 정리·지운 기록 열기·IndexedDB 연결(일마다 닫음)·값 하나 자리는 통과(새 원문 0).
  `tests/app/multitab380.test.ts`(진짜 시작 길·가짜 엔진·가짜 Web Locks, 19). 표는 CHANGELOG 380차 절
- [ ] 380차에 보고 두 것 — (1) 탭 복제는 sessionStorage를 복사해, 열기 도중 복제하면 새 탭이 「지난 열기가 끝나지 못함」을 한 번 잘못 알린다(드묾·해 없음).
  (2) 새 판이 IndexedDB 판을 올리면 옛 탭의 `indexedDB.open(DB, 1)`이 판 오류로 끝나 그 탭의 자동 저장·글꼴·최근 문서가 조용히 없는 것처럼 된다(지금은 판 1 고정이라 일어나지 않음 — 판을 올리는 차수가 함께 볼 것).
  (3) 다른 탭의 변경을 `storage` 사건으로 따라가지 않는다(어김 아님 — 이 탭은 다음에 읽을 때 저장소 값을 본다; 묶음 쓰기는 이제 합친다). (4) Web Locks가 없는 브라우저는 전처럼 살아 있는 다른 탭의 자동 저장본도 보인다.
  (5) 실제 브라우저 탭 둘·홈 화면 앱과 탭·서비스 워커 바뀜은 확인하지 않음 — 부하로 생략. (6) 379차 (1)~(5)와 그 앞 차수 보고 둔 것 그대로
- [x] 메모리가 모자라면 명령행·알림에 영어 원문(「오류: Array buffer allocation failed」)이 아니라 이미 있는 안내 글이 보이게, 첫 장면을 올리다 멈춘 새 도면의 워커 문서·먼저 놓은 옛 장면이 남지 않게, 망가진 파일의 음수 길이·깊은 중첩을 메모리 부족으로 알리지 않게(381차 — 메모리 부족 알림 견딤 감사):
  실패 글을 내는 자리·엔진 클라이언트 오류 길·장면을 올리는 자리·명령 실패 길·열기 오류 갈래(26단계)를 grep으로 골라 실제 앱(진짜 시작 길·가짜 엔진)·진짜 엔진 클라이언트(가짜 Worker)·진짜 장면 바꾸기(가짜 렌더러)에서 RangeError를 던져 봄.
  어긴 것 — 영어 원문(명령·명령 밖·저장·복구본 내려받기 → openerror.ts failureLine 안내 글 한 줄, 엔진 오류 응답 → code memory), 응답한 워커의 글 없는 멈춤을 「모듈을 불러오지 못함」으로(→ 「작업이 멈췄습니다」),
  첫 장면 실패 뒤 워커 문서(→ 그 번호로 닫음), 먼저 놓은 옛 장면이 목록에 남음(→ 빼고 그 공간은 빔 — 옛 장면을 먼저 놓는 차례는 그대로라 다시 짓기의 최고 메모리는 한 벌)·생성자의 올린 버퍼(→ 놓음)·다시 그리기의 잡히지 않은 거부(→ 알림),
  열기 갈래(Invalid array length·호출 쌓기 → 파일 탓, 글 길이·Map/Set 크기 → 메모리). 되돌리기 묶음은 applyOpsAtomic으로 통과(새 원문 0, 한도 값 그대로). `tests/app/lowmem381.test.ts`(26). 표는 CHANGELOG 381차 절
- [ ] 381차에 보고 두 것 — 한도 표(사용자 결정 거리 — 값은 바꾸지 않았다; 그리기 일 한도는 바꾸기 전에 사용자에게 묻는다). 한 줄씩: 값 · 넘으면 · 알림 · 기술/보호 · 합법 도면이 걸리나.
  (1) psltscale.ts MAX_VARIANTS 8 · 9번째 뷰포트 선종류 배율·주석 축척 변형 장면을 만들지 않고 기본 장면으로 그림 · 없음 · 보호(메모리 — 변형마다 모형 장면 한 벌) · 걸림(배치·뷰포트 축척이 아홉 가지 넘는 도면).
  (2) psltscale.ts MAX_ENTITIES 30만 · 변형을 아예 만들지 않음 · 없음 · 보호 · 걸림(30만 객체 넘는 지도·도시 계획 모형).
  (3) blockpreview.ts MAX_ENTITIES 2만 · 블록 미리 보기 없음(넣기는 됨) · 없음 · 보호(속도) · 걸림(아주 큰 블록 — 미리 보기만).
  (4) dashcmds-array.ts·assocarray MAX_ITEMS 10만 · 거절 · 있음(「항목이 너무 많습니다」) · 보호 · 드묾. (5) assocarray MAX_REMOVED 1500·MAX_REPLACED 400 · 거절 · 있음 · 보호 · 걸릴 수 있음(큰 연관 배열을 많이 지우거나 대체).
  (6) dynblock/evaluate.ts MAX_COPIES 2만 · 거절 · 있음(「배열 사본이 너무 많습니다.」) · 보호 · 드묾. (7) pdfraster.ts MAX_DPI 200 · 해상도를 줄여 그림 · 없음(덜 선명) · 보호(캔버스 한도 — 휴대폰) · 걸림(큰 PDF 언더레이를 크게 확대).
  (8) express-select.ts MAX_NEST 8·MAX_SCAN 6000 · 더 깊은 블록·6000번째 뒤 객체는 고르지 않음 · 없음 · 보호(속도) · 걸릴 수 있음(큰 블록 안 객체 고르기).
  (9) table/entity.ts MAX_TEXT 4000 · 표 확장 자료에 셀 글을 넣지 않음(표 객체 글은 그대로) · 없음 · 기술(AutoCAD 확장 자료 16KB) · 걸릴 수 있음(글이 많은 표 — 이 앱 표 편집 정보만).
  (10) core/f64pool.ts MAX 2^25·render/displaylist.ts MAX_CHUNK 2^20·wmf.ts MAX_POINTS 4000 · 자르지 않음(덩어리·묶음·레코드를 나눔) · 해당 없음 · 기술 · 걸리지 않음. (11) ui/shell.ts BIG_FILE_BYTES 100 MiB · 막지 않고 알림만 · 있음 · 알림 · 해당 없음.
  (12) 엔진 워커 그리기 한도(블록 펼침·조각 수·스플라인 차수·대시·해치 채우기) · 줄여 그림 · 있음(경고 글) · 보호 · 코어 몫 — 이름만.
  그 밖: (13) 틀 안 메모리 글 — 비교 열기·외부 참조 열기·배치 내보내기·PDF 그림 실패 줄(「{0}: 도면을 읽지 못했습니다({1}).」 등)은 안내 글이 틀 안에 들어가 다른 언어에서 그 부분만 한국어(이번은 영어 원문만 없앰).
  (14) 워커가 죽어 새로 띄우면 열려 있던 다른 탭 도면의 워커 문서는 새 워커에 없다(저장·배치 그리기가 「문서가 없습니다」 — 새 워커에 다시 넣는 길이 필요; 381차 전부터 같음).
  (15) DWG 읽기(io/dwg/index.ts)는 `Invalid string length`·Map 크기 넘침도 손상으로, 워커 그리기는 음수 길이·호출 쌓기도 메모리 떨굼 글로 — 워커(코어) 몫, 보고만.
  (16) 실제 큰 DWG·실제 메모리 부족 기기(휴대폰)는 확인하지 않음 — 부하로 생략. (17) 380차 (1)~(6)와 그 앞 차수 보고 둔 것 그대로
- [x] 파일을 끄는 동안 시작 화면 놓기 칸 강조가 자식 칸마다 깜박이거나 끌기가 끝난 뒤에도 남지 않게, 다른 페이지의 글·링크를 명령행·대화 상자 글 칸·글 편집기에 놓을 수 있게, 모달 상자가 열린 채 놓은 파일이 뒤에서 새 도면 탭을 열지 않게(382차 — 파일 끌어 놓기 견딤 감사):
  창 끌기 처리(ui/shell.ts)·놓은 파일 기억(sessionfiles.ts)·앱 안 끌기 둘(블록 팔레트·도면층 필터 MIME)을 끌기 그만둠·파일이 아닌 끌기·여러 파일·여는 중·명령 중·대화 상자가 열린 채 놓기로 나눠(경우 29줄)
  실제 앱(진짜 시작 길·가짜 엔진·가짜 끌기 사건)에서 보냄. 어긴 것 — 자식 칸 경계마다 강조 깜박(→ 마지막으로 들어간 칸)·떠남이 없는 끝에 강조가 남음(→ 끌기 뒤 첫 포인터 움직임)·파일이 아닌 끌기에도 강조(→ 파일만),
  글 칸에 놓은 바깥 글·링크를 창이 막음(→ 막지 않음 — 앱 끌기는 블록 팔레트에 앱 MIME을 더해 그대로 막음), 모달 상자가 열린 채 놓은 파일이 뒤에서 새 탭을 엶(→ 받지 않음).
  여러 파일·0바이트·안 여는 종류·폴더·여는 중·명령 중 놓기·앱 안 끌기 둘은 통과(새 원문 0). `tests/app/dragdrop382.test.ts`(15). 표는 CHANGELOG 382차 절
- [ ] 382차에 보고 두 것 — (1) 도면이 열린 뒤에는 놓을 수 있다는 표시가 없다(새 덮개는 만들지 않음 — 브라우저 커서가 복사 표시). (2) 폴더를 놓으면 「파일을 읽지 못했습니다」+위치 확인 안내(폴더 글은 따로 없음 — 새 원문 0).
  (3) 놓은 파일 기억(sessionfiles)은 폴더·0바이트·안 여는 종류도 이름으로 기억한다(폴더 이름은 확장자가 없어 외부 참조와 겹치지 않음 — 둠). (4) 시작 화면 놓기 칸(role=button)에 Space 키 누르기가 없다(Enter만 — 주제 밖).
  (5) 모달 상자가 열린 동안에는 파일 놓기를 받지 않는다(놓을 수 없음 표시만 — 상자를 닫고 다시 놓으면 열림). (6) 실제 브라우저 끌어 놓기(Safari·Firefox·Chrome)·실제 폴더 놓기는 확인하지 않음 — 부하로 생략.
  (7) 381차 (1)~(17)과 그 앞 차수 보고 둔 것 그대로
- [x] 명령행 거리·반지름이 「5'6」을 5로·면의 수 「1e3」을 1로 읽지 않게, 빈칸·붙여 넣은 줄을 사이에 둔 수를 한 수로 붙이지 않게, 반지름 무한 원·대화 상자 빈 칸 0·배열 개수 반올림을 받지 않게(383차 — 숫자 입력 견딤 감사):
  명령행 읽기 함수 모두·대화 상자 form 읽기(숫자 칸 76곳)와 자체 확인 꼴 대표·SETVAR 갈래·특성 칸 갈래 — 자리 29를 글 꼴 44로 견줌. 어긴 19 가운데 17 고침(읽기 함수에서 — 점 읽기 Number·빈칸 사이 수 거절,
  여러 줄 붙여넣기 줄바꿈 → 빈칸, parseLength·parseAngle 유한, numberAngleDegrees 유한 아니면 NaN, 거리·반지름·수 물음 parseLength, 정수 물음 정수 꼴만·배열 개수 반올림 대신 거절,
  form 숫자 칸 부호·소수·지수 꼴만, ARRAYCLASSIC·MTEXT 열 상자 정수, SETVAR 점 빈 칸 거절, CIRCLE 0·음수·못 읽는 글에 이미 있는 글). 새 원문 0. `tests/app/numinput383.test.ts`(17). 표는 CHANGELOG 383차 절.
  CI 시간: 시험 조각 무게표를 최근 세 실행(379~381차)의 파일별 가장 긴 시간으로 — 가장 무거운 조각 시험 시간 합 평균 107.5 → 97.8초(셈)
- [ ] 383차에 보고 두 것 — (1) 각도 물음(getAngle — TEXT 회전·ARC 각·ROTATE 등, core/units parseAngleDegrees)은 「45x」·「1e1d」·「4 5」의 앞 수를 읽는다(225차가 「전처럼 앞 수」로 고정 — 바꾸려면 225차 시험과 함께).
  (2) 명령 안 자체 읽기(`parseFloat(r.text)` 41줄·`Number(r.text)` 46줄 — helix 반지름 「5'6」이 5 등, 읽기 함수가 아니라 명령마다 따로)는 이번에 고치지 않음 — 읽기 함수(parseLength·parseReal)로 옮길 거리.
  (3) U+2212(수학 빼기)·U+2013(대시)·ZWSP가 든 수는 바꾸지 않고 거절한다(이미 있는 글 — 다른 문서에서 붙여 넣은 「−5」는 다시 쳐야 함; 바꿔 읽으면 더 편함). (4) SETVAR 실수·특성 수 칸·util2 askInt는 「0x10」을 16으로 받는다(값 그대로라 둠 — AutoCAD는 거절).
  (5) 여러 줄을 명령행에 붙여 넣으면 한 줄(빈칸)로 넣고 거절한다 — 줄마다 다음 물음에 넣는 AutoCAD 꼴(스크립트처럼)은 아님. (6) 길이 물음은 LUNITS와 상관없이 피트-인치·분수를 받는다(동적 입력·특성 칸과 같은 앱 꼴 — AutoCAD는 소수 단위에서 거절할 수 있음).
  (7) 실제 브라우저의 붙여넣기(Chrome·Firefox·Safari)·독일어 자판·type=number 칸은 확인하지 않음 — 부하로 생략. (8) 382차 (1)~(7)과 그 앞 차수 보고 둔 것 그대로
- [x] 키를 누르고 있어도 기능 키·Ctrl 켜고 끄기가 되풀이마다 뒤집히지 않게, 열기·저장·플롯·직전 명령을 거듭 돌리지 않게, 도면 탭 Delete가 도면을 차례로 닫지 않게, 메뉴·상자를 닫은 Esc·Enter가 뒤 명령으로 새지 않게(384차 — 키 자동 반복 견딤 감사):
  키 처리 78줄 가운데 창·명령행·앱 전역 키 35자리는 모두, 대화 상자·팔레트 키는 꼴마다 대표 둘과 글 편집기를 일의 꼴로 나눠 봄. 어긴 것 — 켜고 끄기 6(기능 키·Ctrl 단축키 셋 갈래·Ctrl+Shift+A·올가미 Space·글 편집기 B·I·U와 F 필드 상자),
  한 번만 11(F1·Ctrl+O·S·P·N 등·빈 명령행 Enter·Space·Ctrl+J의 직전 명령·메뉴·상자가 받은 Esc·Enter의 새어 나감·도면 탭 Delete·놓기 칸 Enter), 누르고 있음 2(Shift 직교·스페이스 끌기 — blur), 반복 맞음 0.
  고침은 onKey 한 곳(keys.ts onceKey 표·heldElsewhere)과 직전 명령의 held·처리기 넷의 되풀이 거름. 새 원문 0. `tests/app/keyrepeat384.test.ts`(17). 표는 CHANGELOG 384차 절
- [ ] 384차에 보고 두 것 — (1) 단추에 초점을 두고 Enter를 누르고 있으면 브라우저가 되풀이마다 그 단추를 누른다(리본 단추 등 — 앱 처리기가 아닌 기본 동작; 막으려면 창 앞 단계에서 단추 위 Enter 되풀이를 막을 거리).
  (2) 스페이스 끌기(view.ts spaceHeld)의 처음 Space는 그리기 영역의 Enter(직전 명령·물음)로도 간다 — 누르고 있는 동안의 되풀이는 물음에 들어간다(AutoCAD에는 스페이스 끌기가 없음 — 두 꼴이 겹침).
  (3) 대표 밖 상자·팔레트의 Enter 되풀이(디자인센터 넣기·블록 팔레트 등)는 보지 않음. (4) Ctrl+A·Ctrl+C를 누르고 있으면 같은 결과로 명령이 거듭 돌아 기록 줄만 늘어난다(멱등 — 둠).
  (5) 보기 모드 Ctrl+K(처음 누름은 앱이 받지 않고 브라우저로)도 되풀이는 기본 동작을 막는다(처음 누름이 초점을 브라우저로 옮겨 되풀이가 닿지 않음 — 해 없음).
  (6) 실제 자판 길게 누름(운영 체제마다 반복 지연·빠르기)·실제 브라우저는 확인하지 않음 — 부하로 생략. (7) 383차 (1)~(8)과 그 앞 차수 보고 둔 것 그대로
- [x] 강제 색 모드(Windows 대비 테마)에서도 켠 단추·고른 탭·고른 줄·흐린 줄이 보이게, outline을 지운 칸의 초점이 보이게, 색 견본·미리보기 캔버스 바탕·진척 채움·손잡이가 비지 않게(385차 — 고대비 감사):
  앱이 붙이는 상태 꼴(classList·삼항 클래스·aria-selected·aria-pressed)로 styles.css와 .ts 창 CSS를 모두 셈. 어긴 것 — 바탕·글·테두리 색·그림자로만 다른 켬·고름·흐림 규칙 64(styles.css 31·.ts 33),
  outline을 지우고 테두리 색으로만 그린 초점 13, 인라인 색 견본 5갈래(자리 11)·미리보기 캔버스 바탕·진척 채움·손잡이 둘. 통과 — 현재 도면층 ✓ 글·도면층 켬/동결/잠금 아이콘·ACI 고른 칸 윤곽·전역 초점 윤곽·오류 글·아이콘(currentColor).
  고침은 styles.css 끝 한 덩이 `@media (forced-colors: active)`(시스템 색만 — JS·원문 0). `tests/ui/forcedcolors385.test.ts`(9 — 고치기 전 어긴 선택자 86 → 0). 표는 CHANGELOG 385차 절
- [ ] 385차에 보고 두 것 — (1) 상태 막대 켜고 끄기 단추(격자·스냅·직교·극좌표·객체 스냅·추적·동적 입력·선 굵기 등 — ui/shell.ts refreshStatus)·리본 켬 단추는 켬을 `on` 클래스로만 알리고 aria-pressed가 없다(4.1.2 — 화면 읽기 프로그램에 상태가 가지 않음; 이번은 보이는 표시만).
  (2) 도면층 고른 줄 안 고르기 칸(선종류·선가중치)에 마우스를 올리거나 초점이 들면 그 칸 바탕(입력 칸 색)이 고름 글 색과 겹칠 수 있다(그동안 초점은 윤곽으로 보임).
  (3) 참조 편집 문제 참조(.bad)는 보통 화면에서도 흐린 색과 title만으로 문제를 알린다(1.4.1 — 글 표지를 더하려면 원문 거리). (4) 실제 Windows 대비 테마·브라우저 강제 색 흉내는 확인하지 않음 — 부하로 생략.
  (5) 384차 (1)~(7)과 그 앞 차수 보고 둔 것 그대로
- [x] 파일에서 온 아주 긴 이름(띄어쓰기 없는 255자 도면층·배치·블록 이름, 긴 파일 이름)이 배치 탭·알림·바쁨 상자·메뉴·대화 상자 제목·물음 글·입력 칸 이름을 창 밖으로 밀거나 겹치지 않게(386차 — 아주 긴 이름 견딤 감사):
  창·탭·상태 막대·명령행·팔레트·알림·최근 문서는 모두, 대화 상자는 꼴마다 대표 둘 — 30자리. 어긴 것 8자리(배치 탭·블록 편집기 줄 — 말줄임·title 없음, 알림 글·바쁨 상자·메뉴·대화 상자 제목·물음 글·입력 칸 이름 — 줄바꿈 꼴 없음).
  통과 — 도면 탭·도면층/블록 팔레트·디자인센터·창 목록(말줄임 + title), 명령행 기록·물음·특성 값·최근 문서(줄바꿈), 고르기 칸(폭 고정). 보이는 줄만 그리는 목록 0.
  고침은 styles.css(말줄임·`overflow-wrap: anywhere`)와 shell.ts title 둘(원문 0). `tests/ui/longname386.test.ts`(8 — 고치기 전 어긴 칸 6·실패 3 → 0). 표는 CHANGELOG 386차 절
- [x] 번역 화면 시험 다섯(i18n-screens327-{en,de,ja,zh-CN,ko}) 시간 줄이기(386차 — CI 절차): jsdom closest를 「자신부터 부모로 matches」로 바꾸는 시험 도움(`tests/fast-closest.ts`) — 로컬 합 39.7 → 22.6초, 단언 그대로
- [ ] 386차에 보고 두 것 — (1) `tests/robust/draw-limits.test.ts`(CI 가장 무거운 시험 파일)는 CPU의 75%가 시험이 재는 장면 짓기 한 번씩(기본 한도 블록 폭탄 4.8초·해치 폭탄 1.7초 등) — 단언·한도 값을 그대로 두고는 줄일 길이 없다(입력이나 한도를 바꾸려면 먼저 묻는다).
  (2) 손가락 화면은 title이 뜨지 않아 말줄임 이름(휴대폰 개체 카드 도면층·도면층 팔레트 이름 칸)의 전체를 화면 읽기 이름·특성 팔레트로만 본다.
  (3) 실제 320 px 브라우저·실제 긴 이름 DWG는 확인하지 않음 — 부하로 생략. (4) 385차 (1)~(5)와 그 앞 차수 보고 둔 것 그대로
- [x] 뒤로·앞으로 가기로 멈춰 두었다 되살린 쪽(bfcache — pagehide·pageshow persisted)에서 누르고 있음·최근 문서·뒤로 가기 키·떠나기 경고가 맞게(387차 — 쪽 되살림 견딤 감사):
  창·명령행·키 처리·상태 막대·덮개·저장소·주소는 모두, 메뉴·대화 상자·트리·표 셀은 대표 — 30자리. 어긴 것 5자리 — Shift 직교 잠시 켜기·Ctrl 한 번 누르기·스페이스 끌기가 창 blur에서만 풀림(가),
  도면층 필터 트리가 Alt·⌘+←·→를 막음(다), 되살린 시작 화면의 최근 문서·「n분 전」이 떠날 때 그대로(나), 떠나기 경고(beforeunload)가 늘 걸려 일부 브라우저가 쪽을 캐시에 넣지 않음(마).
  고침은 app.ts·view.ts(blur·pagehide 같은 처리기)·shell.ts(pageshow 하나)·layerfilter-ui.ts(수정 키)·session.ts·edits.ts·app.ts(고친 도면이 있는 동안만 떠나기 경고, 원문 0).
  `tests/app/bfcache387.test.ts`(7 — 고치기 전 실패 5·어긴 것 15 → 0). 표는 CHANGELOG 387차 절
- [x] `tests/robust/alloc-failure.test.ts` 시간 줄이기(387차 — CI 절차): 확인의 NaN 훑기 고리를 `includes(NaN)`가 참일 때만 돌린다(셈 같음) — 로컬 10.3 → 8.5~9.3초, 단언 그대로. large-arrays111은 재는 몫이 대부분이라 둠
- [ ] 387차에 보고 두 것 — (1) 포인터 몸짓(화면 이동·끌기·올가미·끌어 옮기기 유령·오른쪽 끌기)은 단추를 누른 채 다른 단추(마우스 옆 단추)로 뒤로 갈 때만 되살린 쪽에 남는다 — 돌아와 첫 누름·뗌이 바로잡는다(드묾; 고치려면 view·app 끌기 상태 셋을 함께 풀어야 한다).
  (2) 자동 저장의 살아 있음 잠금(380차 Web Locks)을 쥔 쪽은 일부 브라우저가 되살림 캐시에 넣지 않을 수 있다 — 380차 복구 물음 고침과 맞바꿈이라 둠.
  (3) `tests/robust/large-arrays111.test.ts`는 CPU의 대부분이 재는 코드(특성 바꾸기·편집 세션·연관 치수·정리)와 GC — 같은 큰 입력 두 번 짓기를 합쳐도 4% 안팎이라 둠.
  (4) 실제 브라우저 뒤로 가기·Firefox·Safari 되살림 캐시·Safari WebGL 문맥 잃음은 확인하지 않음 — 부하로 생략. (5) 386차 (1)~(4)와 그 앞 차수 보고 둔 것 그대로
- [x] 브라우저 메뉴(파일 → 인쇄)·휴대폰 공유 → 인쇄와 PLOT 브라우저 인쇄가 도면을 바르게 찍게(388차 — 브라우저 인쇄 견딤 감사):
  브라우저 인쇄 길 15·PLOT 인쇄 길 6 = 21자리. 어긴 것 — 명령행·팔레트 시트·진행 막·측정 띠·도면 칸 판·덧그림 캔버스·body 판·겹친 리본이 도면을 가림(가), 글 변수·밝은 글을 박은 칸이 흰 종이에 묻힘(나),
  도면 그림이 인쇄 상자 비로 늘어남·PLOT 여러 쪽이 첫 쪽에서 잘림(다), PLOT 다시 부름에 인쇄 영역·스타일이 둘·걷은 뒤 듣개·시계가 남음(라), 인쇄 미리보기 resize에 끌어 둔 떠 있는 판·메뉴 자리가 잘린 채 남음(마).
  고침은 styles.css 끝 `@media print` 한 덩이·plot.ts(앞 영역 걷기·html·body 풀기)·ui/dom.ts `printing()`과 메뉴·디자인센터·블록 팔레트 자리 지키기(원문 0).
  `tests/ui/print388.test.ts`(6 — 고치기 전 실패 5·어긴 것 86 → 0). 표는 CHANGELOG 388차 절
- [x] `tests/robust/hatch-fill.test.ts`·`tests/robust/decompress-limit.test.ts` 시간 줄이기(388차 — CI 절차): 기준 식의 고리 검사·기준 삼각형을 한 번만, 넓이 점 표본은 칸 격자로, 0 아닌 끝 바이트는 끝에서 도는 고리로(셈 같음) —
  같은 부하에서 번갈아 hatch-fill 9.0 → 7.6초·decompress-limit 7.8 → 7.3초, 단언 그대로
- [ ] 388차에 보고 두 것 — (1) 브라우저 인쇄에서 화면 행(제목·리본·탭·상태 막대)까지 찍을지·도면 그림의 어두운 바탕을 흰 종이로 바꿀지·쪽 나눔은 모양 결정이라 고르지 않았다(지금은 화면 행과 도면 그림 그대로, 한 쪽).
  (2) 휴대폰처럼 afterprint를 주지 않는 브라우저는 60초 뒤 PLOT 인쇄 영역을 걷는다 — 그보다 오래 인쇄 창을 열어 두면 빈 쪽이 될 수 있다(대체 길 그대로).
  (3) `tests/robust/decompress-limit.test.ts`는 CPU의 대부분이 재는 쓰기·읽기·압축(정점 300개 꺾은선 6만 개 4.9초 등)이라 단언·입력을 그대로 두고는 더 줄일 길이 없다.
  (4) 실제 브라우저 인쇄 미리보기·PDF 저장·휴대폰 인쇄는 확인하지 않음 — 부하로 생략. (5) 387차 (1)~(5)와 그 앞 차수 보고 둔 것 그대로
- [x] 브라우저 쪽 번역(Chrome·Edge 「이 페이지 번역」 — 글 마디를 font 두 겹으로 바꾸고 html lang을 바꿈)에서 앱이 바르게 돌게(389차 — 페이지 번역 견딤 감사):
  32자리. 어긴 것 — 번역층이 번역기 글을 거꾸로 찾아 되옮겨 끝없이 되부름(나), 도면층 창 이름 칸·선종류 항목·특성/리본 고르기 이름 항목·자동 완성 명령 이름을 번역기가 옮김(다),
  LAYERCLOSE·MULTIPLE이 번역된 화면 글로 고르지 못함(라), 날짜·셈 소수가 번역기 html lang을 따름(마). 쥔 글 마디만 고치는 곳(가)·창 제목 되부름은 없음.
  고침은 i18n.ts SKIP `font`·`screenLanguage`, datetext.ts, palettes.ts·shell.ts·commandline.ts translate="no", editcmds2-query.ts(탭 id)·util2-misc.ts(명령행 원문)(원문 0).
  `tests/ui/pagetranslate389.test.ts`(6 — 고치기 전 실패 4·어긴 것 123 → 0). 표는 CHANGELOG 389차 절
- [x] 휴대폰 로딩 비교(`.github/lighthouse-rounds.mjs`)가 여섯 번을 다 잰 뒤 남은 연결·시계를 약 4초 기다리던 것(389차 — CI 절차, SKP 280차 꼴): 끝에 `process.exit(0)` — 재는 번·설정·차례·예산 그대로
- [ ] 389차에 보고 두 것 — (1) 명령행 기록 줄·상태 막대 공간 글·알림은 앱 글과 도면 이름이 한 글 마디(틀 번역)라 번역기가 도면 이름도 옮긴다 — 나누면 앱 번역이 깨져 둠.
  (2) 메뉴 단축키(kbd)는 translate="no"가 없다 — 23종 가운데 앱 낱말 「휠 두 번」이 섞여 통째로 막을 수 없고, 라틴 단축키를 번역기가 옮기는지는 실제 번역기 확인이 필요.
  (3) 다시 그린 뒤 초점 되찾기 열쇠(palettes.ts focusKey)가 data-act·id 없는 단추는 접근 이름·글을 쓴다 — 앱 번역에서도 같은 꼴이라 따로.
  (4) 번역기가 title·aria-label 같은 속성도 옮기는지와 그때 번역층 되부름은 보지 않았다(흉내는 글 마디만). (5) 실제 Chrome·Edge·Safari 번역은 확인하지 않음 — 부하로 생략.
  (6) CI: 시험 조각 무게표를 최근 여섯 실행의 파일별 최댓값으로 새로 하면 하나 빼고 맞춘 가장 무거운 조각 시험 합 평균 97.5 → 93.6초(어림) — 조각이 거의 모든 파일을 옮겨(공용 규칙 18번 「옮긴 파일」 확인이 전체 시험이 됨) 리드 CI 차수로 남김.
  (7) 388차 (1)~(5)와 그 앞 차수 보고 둔 것 그대로
- [x] WCAG 2.2 새 기준 넷 — 3.3.7 중복 입력·3.2.6 일관된 도움말·1.3.4 화면 방향·2.5.7 끌기 동작(390차 — STEP 277·SKP 280·NC 265차와 같은 주제 + DWG만 2.5.7):
  47자리. 어긴 것 — 다시 열면 앞 값을 버림: PLOT 프린터/플로터·POLYGON 면의 수·DONUT 지름·ARRAYCLASSIC 상자·PDFIMPORT 상자(3.3.7), 끌어서만 되던 팔레트 크기·디자인센터·블록 팔레트 자리(2.5.7).
  3.2.6·1.3.4 어김 0. 고침은 plot.ts·draw.ts·modify.ts·pdfimport.ts(모듈 안 값 — 저장소에 쓰지 않음), ui/palettes.ts(손잡이 누르기 = 다음 크기)·designcenter.ts·blkcmds-palette.ts(머리 두 번 누르기 = 반대쪽)(원문 0).
  `tests/ui/wcag22new390.test.ts`(10 — 고치기 전 실패 6·어긴 것 24 → 0). 표는 CHANGELOG 390차 절
- [ ] 390차에 보고 두 것 — (1) POLYGON 내접·외접 `<I>`·ARRAYCLASSIC 유형 `<직사각형>`은 늘 처음 값이다 — 앞 값으로 하려면 「…<C>:」·「…<원형>:」 물음 글(새 원문)을 다섯 언어 사전에 더해야 한다.
  (2) 디자인센터·블록 팔레트의 끌지 않는 옮기기는 왼쪽·오른쪽 두 자리뿐이다(아무 자리에나 두기는 끌기만). 손잡이·머리 대안은 화면 글로 알리지 않는다(제목 풍선을 더하면 새 원문).
  (3) 실제 휴대폰 가로·실제 끌기 대안 손 확인은 하지 않음 — 부하로 생략.
  (4) CI: 389차 #445에서 휴대폰 로딩 비교 40초(전 44~53)·validate-mobile 71초(전 76~99) — 이제 PR 기다림은 시험 조각(64~102초)이 정한다. 무게표를 여섯 실행 최댓값으로 새로 하면 672파일 가운데 526이 조각을 옮기고
  옮기는 진짜 시작 길 시험 16 가운데 13(bfcache387·closeleak374·dragdrop382·exportfail370·extremes379·ime377·keyrepeat384·lowmem381·multitab380·reentry372·resize375·timejump378·urlinput371)이 파일 끝에 setTimeout을 비우지 않아(공용 규칙 18번)
  이번에는 바꾸지 않았다 — 그 13파일에 print388 꼴 시계 정리를 먼저 넣고 바꾸기(어림 −3.9초). 가짜 ui로 진짜 App을 세우는 makeApp 시험도 옮기는 것 가운데 81이 시계를 비우지 않는다.
  — **391차에 풂**: 파일마다가 아니라 공용 준비(`tests/setup.ts` → `tests/file-end-timers.ts`)가 모든 jsdom 파일의 시계를 파일 끝에 비우고, 그 위에서 무게표를 새로 했다.
  (5) 389차 (1)~(7)과 그 앞 차수 보고 둔 것 그대로
- [x] 입력 방식·화면 배율 바뀜 견딤(391차 — STEP 278·SKP 281·NC 266차와 같은 주제 + DWG만 화면 배율): 20자리. 어긴 것 — 파일 고르기 accept가 시작 때 값(가),
  보기 모드에서 손가락 기기가 아니게 되면 나가는 연필 단추가 사라지고 안내 글이 없는 단추를 가리킴(가·다), 배율만 바뀌면 도면 그리기 버퍼가 옛 배율(라),
  마우스·펜으로 끄는 동안 닿은 손가락이 끌기를 가로채고 손가락으로 옮기는 동안 마우스가 화면·조준을 튀게 함(나). 누름 칸(마) 어김 0.
  고침은 ui/mobileview.ts(onCoarseChange)·ui/shell.ts·styles.css·view.ts(watchDpr·pointerHeld·dropTouches)(원문 0). `tests/ui/inputswitch391.test.ts`(7 — 고치기 전 실패 6·어긴 것 20 → 0). 표는 CHANGELOG 391차 절
- [x] CI: 시험 파일 끝 시계 정리를 공용 준비에(391차 — 공용 규칙 19번, NC 266차 꼴): `tests/file-end-timers.ts`·재발 막기 `tests/file-end-timers391.test.ts`(5),
  그 위에서 무게표를 385~390차 여섯 실행 파일별 최댓값으로(고친 파일은 고친 차수부터) — 하나 빼고 맞춘 가장 무거운 조각 시험 합 평균 101.0 → 93.4초(어림)
- [ ] 391차에 보고 두 것 — (1) 처음 보기 모드는 시작 결정이라 쓰는 도중 손가락 기기가 되어도 저절로 보기 모드로 바뀌지 않는다(눈 단추로) — 저절로 바꾸면 작업 화면이 뒤집혀 둠.
  (2) 대화 상자가 열린 채 배율만 바뀌면 미리보기 캔버스(블록·참조 편집·글 스타일)는 다음 그리기까지 옛 배율이다(고르면 다시 그림 — 판정 없음).
  (3) 실제 2-in-1·펜·모니터 옮기기·브라우저 확대 확인은 하지 않음 — 부하로 생략. 새 무게표의 효과는 다음 PR CI에서 리드가 잰다(main 배포도 공용 파일 끝 정리 위에서 한 번 본다 — 19번).
  (4) 390차 (1)~(3)·(5)와 그 앞 차수 보고 둔 것 그대로
- [x] 확대 입력(브라우저 확대·휠·트랙패드·핀치) 견딤(392차 — NC 268·STEP 280·SKP 283차와 같은 주제 + DWG만 도면 캔버스 휠): 20자리. 어긴 것 — 휠 사건 하나의 배율 한도가 없어
  큰 delta 한 번에 도면이 점이 되거나 배율 끝에 붙어 되돌아오지 못함·Ctrl+쪽 단위 한 칸 20배(다·나), 도면 탭·상태 막대의 줄 단위 휠 한 칸 3px(나 꼴), 처음 화면의 Ctrl/⌘+0이 전체 화면(가),
  도면 칸 전체의 `touch-action: none`이 그 안 빠른 특성·비교·참조 편집 띠 위 벌리기를 막음(라). 고침은 settings.ts(wheelZoom 사건 하나 4배 안)·ui/layout.ts·app.ts·styles.css(원문 0).
  `tests/ui/zoominput392.test.ts`(6 — 고치기 전 실패 5·어긴 것 34 → 0). 표는 CHANGELOG 392차 절
- [x] CI: 391차 무게표 효과를 #447로 잼(392차) — 가장 긴 조각 97초(전 96·102·101), 최대-최소 32초(전 36·38·29). 임계 경로는 조각 넷과 validate-mobile(91초)이 6초 안 — 조각 수는 바꾸지 않음
- [ ] 392차에 보고 두 것 — (1) 캔버스 위 Ctrl 없는 세로 휠(트랙패드 두 손가락 끌기 포함)은 확대다 — 맥 AutoCAD 꼴 화면 이동은 기능 제안(Shift+휠·가로 휠은 아무것도 하지 않음).
  (2) 처음 화면에서 Ctrl/⌘+0을 누르고 있으면 처음 누름만 브라우저가 받는다(되풀이는 384차 onceKey가 기본 동작을 막음 — 되돌린 결과는 같다).
  (3) 실제 Firefox 줄 단위 휠·트랙패드·휴대폰 벌리기·400% 리플로 확인은 하지 않음 — 부하로 생략.
  (4) CI 다음 줄이기 후보: 조각만이 아니라 validate-mobile(빌드 18~25초·휴대폰 로딩 비교 40~47초)과 조각의 import 몫(워커 합 70~105초 — 시험 합과 맞먹음)을 함께 — 조각 수 5 → 6은 어림 −6초뿐이고 동시 작업 한도에서 줄을 설 위험.
  (5) 391차 (1) 처음 보기 모드는 시작 결정이라 쓰는 도중 손가락 기기가 되어도 저절로 보기 모드로 바뀌지 않는다(눈 단추로) — 저절로 바꾸면 작업 화면이 뒤집혀 둠.
  (6) 391차 (2) 대화 상자가 열린 채 배율만 바뀌면 미리보기 캔버스(블록·참조 편집·글 스타일)는 다음 그리기까지 옛 배율이다(고르면 다시 그림 — 판정 없음).
  (7) 391차 (3) 실제 2-in-1·펜·모니터 옮기기·브라우저 확대 확인은 하지 않음 — 부하로 생략. (8) 390차 (1)~(3)·(5)와 그 앞 차수 보고 둔 것 그대로
- [x] 화면 자판(소프트 키보드) 견딤(393차 — STEP 282·SKP 285차와 같은 주제): 18자리. 어긴 것 — 자판이 떠 상자가 줄 때 초점 칸을 굴리지 않아 긴 대화 상자 아래쪽 칸·도면 위 글 상자가
  줄어든 화면 밖에 남을 수 있음(가), 명령행·대화 상자 글·숫자 칸·찾기·대치 칸의 첫 글자 대문자(나 — DIMPOST 「mm」·하이퍼링크 주소·대소문자 일치 찾기). (다)·(라) 어김 0.
  고침은 ui/layout.ts(watchViewport — 보이는 높이가 줄면 초점 글 칸을 nearest로 굴림)·commandline.ts·ui/dom.ts·textedit/palette.ts(`autocapitalize="off"`)(원문 0).
  `tests/ui/softkeyboard393.test.ts`(6 — 고치기 전 실패 3·어긴 것 8 → 0). 표는 CHANGELOG 393차 절
- [x] CI: 시험 조각의 import·transform 몫을 #447·#448로 잼(393차) — 조각 시간 차이는 러너 빠르기(같은 transform이 한 실행 안에서 1.8배). `experimental.fsModuleCache`는 로컬 재기에서 이득이 없어 CI 설정은 그대로
- [ ] 393차에 보고 두 것 — (1) 긴 폼의 오류 글은 몸 끝이라 낮은 화면에서 굴림 밖일 수 있다(자판과 상관없는 배치 — 붙박으면 칸을 가릴 수 있어 실기로 정할 일).
  (2) 키 큰 MTEXT가 도면 위 끝이면 글 도구 막대(확인 단추)가 상자 밑에 놓여(창 높이 기준) 자판 뒤일 수 있다 — 도면을 누르면 확인된다.
  (3) iOS 자동 고침(autocorrect)이 spellcheck false로 꺼지는지는 실기로 볼 일(명령 이름이 낱말로 바뀔 수 있음 — 표준 밖 속성이라 이번에 더하지 않음).
  (4) 이름 칸(도면층·필터 제자리 이름 바꾸기)의 첫 글자 대문자는 표시만 바뀐다(이름은 대소문자를 가리지 않음) — 둠.
  (5) 실제 iOS Safari·Android Chrome 자판·가로 화면·외부 키보드 확인은 하지 않음 — 부하로 생략.
  (6) CI 다음 후보: 조각 작업에 러너 CPU 이름을 남겨 러너 빠르기 흔들림을 잰 뒤 느린 러너에 걸린 조각을 줄이는 길을 가린다(import 몫은 isolate를 지키는 한 앱을 부르는 시험 167파일 쪽 일).
  (7) 392차 (1) 캔버스 위 Ctrl 없는 세로 휠(트랙패드 두 손가락 끌기 포함)은 확대다 — 맥 AutoCAD 꼴 화면 이동은 기능 제안(Shift+휠·가로 휠은 아무것도 하지 않음).
  (8) 392차 (2) 처음 화면에서 Ctrl/⌘+0을 누르고 있으면 처음 누름만 브라우저가 받는다(되풀이는 384차 onceKey가 기본 동작을 막음 — 되돌린 결과는 같다).
  (9) 392차 (3) 실제 Firefox 줄 단위 휠·트랙패드·휴대폰 벌리기·400% 리플로 확인은 하지 않음 — 부하로 생략.
  (10) 392차 (4) CI 다음 줄이기 후보: validate-mobile(빌드 18~25초·휴대폰 로딩 비교 40~47초)과 조각의 import 몫 — 393차가 import 몫을 잼(위 (6)).
  (11) 392차 (5)~(8) 그대로(391차 (1)~(3), 390차 (1)~(3)·(5)와 그 앞 차수 보고 둔 것)
- [x] 탭 숨김·되돌아옴(백그라운드 탭·절전) 견딤(394차 — STEP 283·SKP 286차와 같은 주제): 24줄(폴링 다섯은 한 줄). 어긴 것 — 숨을 때 바뀐 도면을 곧바로 자동 저장하지 않음(가),
  숨은 동안 뜬 알림이 돌아오기 전에 닫힘(나), 폴링 다섯이 숨은 탭에서도 돎(다), 숨는 순간 누르고 있던 Shift·Ctrl·스페이스·손가락·조준 시계·화면 이동·끌기·올가미가 남음(라).
  고침은 숨김 듣개 하나(app.ts `visibilitychange`)와 ui/dom.ts(알림 시계 멈춤·visibleInterval)·view.ts(releaseHeld)·autosave.ts(onHide)·폴링 다섯 파일(원문 0).
  `tests/ui/hiddentab394.test.ts`(6 — 고치기 전 실패 5·어긴 것 40 → 0). 표는 CHANGELOG 394차 절
- [x] CI: 시험 조각 5 → 6, 조각 작업·휴대폰 검사에 러너 CPU 한 줄(394차) — 줄 선 기다림 가운데 3초·최대 4초, 동시 작업 최대 10/20(NC 268차 잰 값). 어림: 가장 늦은 조각 97초 → 약 85~90초
- [ ] 394차에 보고 두 것 — (1) 시작 화면 최근 문서의 「n분 전」은 숨겼다 돌아와도·켜 둔 채로도 옛 글이다(숨김 탓 아님 — 387차는 되살린 쪽만 다시 읽음; 숨겼다 돌아오는 몫은 483차가 고침 — 남은 몫은 켜 둔 채 자정 넘김).
  (2) 자동 저장이 진행 중이면 숨김 저장을 건너뛴다(쌓이지 않게) — 진행 중 저장이 시작된 뒤의 고침은 다음 숨김·30초 시계까지 자동 저장본이 없다.
  (3) 저장은 엔진 워커 → IndexedDB로 비동기라 숨김 사건 안에서는 시작만 한다 — 브라우저가 곧바로 탭을 얼리거나 없애면 끝나지 않을 수 있다.
  (4) 실제 휴대폰에서 탭 바꾸기·화면 끄기·숨은 탭 없어짐·5분 넘게 숨김 확인은 하지 않음 — 부하로 생략.
  (5) CI: 조각 여섯의 효과와 러너 CPU별 조각 시간은 이 차수 PR CI부터 잰다 — 느린 러너에 걸린 조각을 줄이는 길은 그 값으로(393차 (6)의 앞 걸음).
  (6) 393차 (1)~(5)·(7)~(11) 그대로 — 긴 폼 오류 글 자리, 키 큰 MTEXT의 글 도구 막대, iOS autocorrect, 이름 칸 첫 글자 대문자, 실기 자판 확인, 392차·391차·390차와 그 앞 차수 보고 둔 것
- [x] 도면을 거듭 열고 닫기 견딤(395차 — STEP 284·SKP 287차와 같은 주제): 12줄. 어긴 것 — 닫은 도면의 깊이 확대 장면(GPU 버퍼·표시 목록)을 놓지 않음(나·마),
  LAYISO 저장이 문서 번호 열쇠라 닫아도 남고 엔진을 다시 띄운 뒤 같은 번호로 연 다른 도면의 LAYUNISO가 씀(가·마). 고침은 app.ts(닫을 때 놓음)·commands.ts(도면 열쇠 WeakMap — 원문 0).
  엔진 문서 closeDoc·화면 하나·창·문서 듣개·관찰자·object URL·폴링·늦은 부름은 통과. `tests/ui/reopen395.test.ts`(5 — 고치기 전 실패 2·어긴 것 3 → 0). 표는 CHANGELOG 395차 절
- [x] CI: 휴대폰 검사 두 작업의 한글 글꼴을 지난번 깐 꾸러미 파일 캐시로(395차 — NC 270차 꼴, `.github/korean-glyphs.sh`): 받기는 checkout 앞·스크립트는 checkout 바로 뒤, main 배포가 같은 열쇠로 남김.
  #450 글꼴·도구 기다림 validate-mobile 168초·browser-check 94초(apt 미러 느린 날)
- [ ] 395차에 보고 두 것 — (1) 연결한 외부 참조 파일(엔진 워커 문서·GPU 장면)·이미지·PDF는 도면을 모두 닫아도 앱 평생 남는다(도면 사이 함께 씀 — 놓으려면 쓰는 도면을 세야 함).
  (2) MVSETUP 제목 영역 기억은 배치 이름 열쇠라 다른 도면의 같은 이름 배치에 기본값으로 쓰인다(기본값뿐 — 둠).
  (3) 참조 편집·비교 세션은 닫힌 도면을 250 ms 시계로 알아채 끝낸다 — 그 사이 탭이 숨으면 보일 때까지 닫은 도면을 쥔다(394차 보이는 동안만 도는 시계).
  (4) 실제 Chrome에서 도면을 수십 번 열고 닫으며 힙·WebGL 문맥 수·개발 도구 듣개 수 확인과 휴대폰 확인은 하지 않음 — 부하로 생략.
  (5) CI: 글꼴 캐시 효과는 병합 뒤 main Deploy의 남기기와 다음 DWG PR의 「via cache」·기다림 단계 시간으로 본다(이 PR은 캐시가 없어 apt 길).
  (6) 394차 (1)~(6) 그대로 — 최근 문서 「n분 전」, 진행 중 자동 저장 뒤 고침, 숨김 저장 끝남 보장, 실기 탭 숨김, 조각 여섯 효과, 393차와 그 앞 차수 보고 둔 것
- [x] 같은 앱 두 탭 견딤(396차 — STEP 285·NC 273·SKP 288차와 같은 주제, 380차 여러 탭 감사를 다시 확인): 11줄. 어긴 것 — 다른 탭이 테마·ANNOAUTOSCALE을 바꾸면 이 탭은 옛 것을 보인 채
  그 단추가 다른 탭 값을 뒤집어 한 번 누름이 헛돎(나), 최근 문서·저장 글꼴·자동 저장 IndexedDB 연결에 onversionchange가 없어 일하는 동안 새 판 탭의 열기를 막음(라).
  고침은 recent.ts·fontstore.ts·autosave.ts(versionchange에 닫음)·ui/shell.ts(storage 듣개 하나 — 테마·상태 막대, 원문 0). 묶음 값·자동 저장 열쇠·최근 문서는 통과(가·다·마).
  `tests/ui/twotabs396.test.ts`(5 — 고치기 전 실패 2·어긴 것 7 → 0). 표는 CHANGELOG 396차 절
- [x] CI: 휴대폰 검사·브라우저 확인의 글꼴 기다림 단계 5 → 10분, 작업 끊기 25·20분(396차 — 공용 규칙 20번, #451 첫 실행이 apt 길 326초로 5분에 끊김)
- [ ] 396차에 보고 두 것 — (1) 앱이 들고 있는 설정 묶음(PICKFIRST·PICKADD 등)·팔레트 폭·플롯 스탬프는 다른 탭이 바꿔도 이 탭이 다시 읽을 때까지 옛 값이다(누름이 저장소 값을 뒤집는 꼴은 아님 — 둠).
  (2) 시작 화면 최근 문서 목록은 다른 탭이 연 문서를 시작 화면을 다시 열 때까지 보이지 않는다(IndexedDB는 storage 사건이 없다 — 387차는 되살린 쪽만 다시 읽음).
  (3) 서비스 워커의 공유 받기(tools/sw-template.js)는 한 연결로 거래 셋을 하고 onversionchange가 없다(셈 밖 — 공유 받는 동안만 열림).
  (4) 이 판 앞 탭(onversionchange 없는 옛 코드)이 열려 있으면 다음 판 올리기는 그 탭의 일하는 동안 여전히 blocked일 수 있다(이번 판부터 막힘).
  (5) 저장 글꼴 지우기는 모두 지운다 — 다른 탭이 그 사이 보관한 글꼴도(지우는 길은 건드리지 않음 — 확인받는 일).
  (6) 실제 브라우저 두 탭에서 같은 도면 고치기·설정 번갈아 바꾸기·새 판 탭 확인은 하지 않음 — 부하로 생략.
  (7) 395차 (1)~(6) 그대로 — 외부 참조 파일 앱 평생, MVSETUP 제목 영역 기억, 참조 편집·비교 세션 시계, 실기 열고 닫기, 글꼴 캐시 효과(다음 PR에서), 394차와 그 앞 차수 보고 둔 것
- [x] 처리하지 않은 약속 거절 전수 감사(397차 — STEP 286·NC 274차와 같은 주제): 37줄(void 부름 336줄·async 처리기 18·then 문 10 등). 어긴 것 — 고른 뒤 읽을 수 없게 된 파일(옮김·지움)의 거절을 `void`로 버린 네 길:
  파일 열기로 고른 스크립트·AutoLISP 파일(아무 글 없이 끝나고 함께 고른 도면도 열지 않음 — 가), SHX 글꼴 불러오기(가), 외부 참조·휴대폰 참조 파일 고르기의 PDF(먼저 이은 파일 요약도 없음 — 가·다),
  플롯 스타일 표 불러오기(CONVERTPSTYLES가 진행 중으로 남음 — 가·나). 고침은 ui/shell.ts·shxfonts.ts·refs.ts·ctblib.ts(원문 0). 전역 처리는 콘솔만으로 둠(라).
  `tests/ui/rejections397.test.ts`(4 — 고치기 전 실패 4·어긴 것 17 → 0). 표는 CHANGELOG 397차 절
- [x] CI: 휴대폰 검사의 기준(main 커밋) lighthouse 세 번을 main 배포(baseline-reports)가 재 남기고 PR은 그 보고서로 후보 세 번만(397차 — SKP 285·NC 271·STEP 284차 꼴, 없으면 전처럼 여섯 번)
- [ ] 397차에 보고 두 것 — (1) 언어 사전 조각을 받지 못하면(그 사전을 담아 두지 않은 채 망 끊김) 화면이 한국어로 남고 언어 메뉴가 없다 — 알릴 있는 원문이 없어 둠(첫 화면 조각).
  (2) 도면 복구 관리자 「삭제」·「모두 삭제」는 저장소에서 지우지 못해도 목록 줄을 지운다(반쯤 — 지우는 길은 건드리지 않음, 확인받는 일).
  (3) 자동 저장·편집 뒤 다시 그리기·저장 글꼴 보관의 실패는 조용하다(의도 — 369차·다음 차례 다시, 덧그림이 바뀐 객체를 그대로 보임, 이번에는 씀).
  (4) 전역 `unhandledrejection`·`error`는 콘솔만 — 앱 밖 주 세계 스크립트(Google 태그·서비스 워커 등록·브라우저 확장)의 오류와 가를 수 없다.
  (5) 실제 브라우저에서 망 끊김·저장 공간 가득·엔진 워커 멈춤 때 명령 누르기는 하지 않음 — 부하로 생략.
  (6) CI: 기준 보고서 길 효과는 병합 뒤 main Deploy의 baseline-reports 성공과 다음 DWG PR의 견줌 단계(약 45 → 25초 어림)로 본다(이 PR은 되돌림 길).
  (7) 396차 (1)~(7) 그대로 — 앱이 든 설정 묶음 옛 값, 다른 탭이 연 최근 문서, 서비스 워커 공유 받기 onversionchange, 옛 판 탭의 blocked, 저장 글꼴 모두 지우기, 실기 두 탭, 395차와 그 앞 차수 보고 둔 것
- [x] 휴대폰 뒤로 가기(안드로이드 뒤로 단추·뒤로 몸짓) 견딤 감사(398차 — STEP 287·NC 275차와 같은 주제): Esc 자리 28·자체 칸 열둘 꼴. 어긴 것 — Esc로 닫는 칸(대화 상자·바로 가기 메뉴·휴대폰 시트 팔레트·
  겹침 리본·접힌 리본 팝업·디자인센터·블록 팔레트·비교 설정 창·글 편집기)을 연 채 뒤로 단추를 쓰면 칸을 닫지 않고 앱을 떠남(가), 명령 진행 중 뒤로 단추도 앱을 떠남(나 — 한 곳으로 고침).
  고침은 ui/dom.ts closeOnBack 한 곳(CloseWatcher — 없으면 아무것도 하지 않음, history 꼴 0, 데스크톱 Esc 동작 그대로)과 부르는 여덟 파일(원문 0). 문서만 열린 때는 둠(다 — 387차 떠나기 경고).
  `tests/ui/backbutton398.test.ts`(7 — 고치기 전 실패 5·어긴 것 49 → 0). 표는 CHANGELOG 398차 절
- [x] CI: 러너별 시험 조각 시간 모아 보기(398차 — #450~#453 24작업: EPYC 7763이 9V74보다 약 1.3배·9V45·Xeon 6975P-C보다 약 1.5배 느림, 조각 일곱 어림 약 −10초 — 바꾸지 않음)
- [ ] 398차에 보고 두 것 — (1) iOS 사파리는 CloseWatcher가 없어 뒤로 몸짓이 그대로 앞 쪽으로 간다(history 꼴은 bfcache·주소 보기 링크와 엉켜 쓰지 않음 — 실기 확인 거리·다음 후보).
  (2) 휴대폰 보기 카드(결과·안내·정보)와 빠른 특성은 Esc로 닫는 칸이 아니라 뒤로 단추는 앱을 떠난다(정보 카드를 뒤로로 선택 해제할지 — 다음 후보).
  (3) SCRIPT·MULTIPLE·AutoLISP 평가·배열 항목·표 셀 고르기는 keydown Esc를 들어, 뒤로 단추는 그 안의 지금 명령만 그만둔다(SCRIPT는 다음 줄로 이어감).
  (4) 넓은 창으로 연 팔레트를 휴대폰 시트 폭으로 줄이면 뒤로 단추로 닫히지 않는다(연 때의 꼴 — 시트로 다시 열면 닫힘).
  (5) 실제 안드로이드 크롬의 뒤로 단추·뒤로 몸짓(칸·명령 진행 중)과 iOS 사파리 뒤로 몸짓은 확인하지 않음 — 부하로 생략.
  (6) CI: 시험 조각 일곱(어림 약 −10초)은 이 PR의 validate-mobile(후보 세 번 길 첫 실행) 값을 본 뒤 정한다(바꾸지 않음).
  (7) 397차 (1)~(7) 그대로 — 언어 사전 조각 실패, 복구 관리자 지우기 줄, 조용한 실패(의도), 전역 처리 콘솔만, 실기 망 끊김, 기준 보고서 길 효과(이 PR에서), 396차와 그 앞 차수 보고 둔 것
- [x] 화면 낭독기 알림 홍수·누락 견딤 감사(399차 — STEP 288·NC 276차와 같은 주제): aria-live 셋·role=status 여섯·정적 role=alert 열다섯. 어긴 것 — LIST·DBLIST 같은 긴 출력이 명령행 기록(role=log)에서
  한 번에 400줄 읽힘(가), 알림 상자 칸이 첫 알림과 함께 붙음·휴대폰 보기 카드가 숨김에서 글과 함께 보임·도면층 수 칸이 팔레트를 다시 그릴 때마다 새로 붙음(마), 시작 화면 열기 실패를 기록과
  안내 상자가 두 번 읽음(라). 끌기 일곱(60번씩) 동안 알림 칸 바뀜 0(물음은 알림 칸 밖)·같은 글 둘째도 읽힘(나)·role=alert는 오류에만(다). 고침은 commandline.ts(1초 10줄 — 넘는 줄 aria-live off,
  끝 줄 한 번)·ui/dom.ts(toastArea·loggedNow)·ui/shell.ts·ui/mobileview.ts(감싼 알림 칸)·ui/palettes.ts·layerfilter-ui.ts(몸 밖 알림 칸)(원문 0, 기록은 그대로).
  `tests/ui/liveregion399.test.ts`(5 — 고치기 전 실패 3·어긴 것 9 → 0). 표는 CHANGELOG 399차 절
- [x] CI: 시험 조각 여섯 → 일곱(399차 — #454 가장 늦은 작업이 시험 조각 92초, validate-mobile 68초; 어림 가장 늦은 조각 약 81초, 검사 9 → 10)
- [ ] 399차에 보고 두 것 — (1) 글자마다 검사하는 입력 오류 셋(호 문자 arctext·매개변수 식 constraints·필터 경고 layerfilter-ui)은 같은 글을 글자마다 다시 넣는다(사용자 걸음 — (가)의 꼴 밖).
  (2) 휴대폰 보기 카드는 보이는 동안 다시 그릴 때마다(스냅 칩 누르기·고른 것 바뀜) 단추 이름까지 통째로 다시 읽힌다 — 같은 글이면 그리지 않는 꼴은 초점 지키기와 함께 다음 후보.
  (3) 긴 출력의 「n줄 — 앞 몇 줄」 요약 글은 새 원문이라 넣지 않음(끝 줄이 요약인 명령은 그 줄이 읽힘; 끝 줄이 요약이 아닌 명령은 그 끝 줄).
  (4) 실제 VoiceOver·TalkBack·NVDA로 긴 출력 명령·그립 끌기·휴대폰 보기 카드 듣기는 하지 않음 — 부하로 생략.
  (5) CI: 조각 일곱의 효과(가장 늦은 시험 작업·검사 10의 줄 섬)는 이 PR CI로 본다.
  (6) 398차 (1)~(7) 그대로 — iOS 사파리 뒤로 몸짓, 휴대폰 보기 카드·빠른 특성 뒤로, keydown Esc 듣는 명령, 넓은 창 팔레트를 줄인 시트, 실기 뒤로, 조각 일곱(이번에 넣음), 397차와 그 앞 차수 보고 둔 것
- [x] 저장 실패 견딤 감사(400차 — STEP 289·NC 277차와 같은 주제): 저장소에 직접 닿는 파일 14·공용 보관 값을 쓰는 파일 12. 어긴 것 — 탭 숨김·30초 시계 자동 저장이 가득 찬·막힌 저장소에
  남지 못해도 알림 0, ALIASEDIT가 남기지 못해도 「별칭을 저장했습니다」, 넣은 SHX 글꼴·불러온 펜 표를 남기지 못해도 알림 0(모두 나). 설정은 이 세션에 고른 대로(가)·다음 차례에 다시 시도(다)·
  실패 때 지우기 0(라)·망가진 값은 기본값으로 읽고 지우지 않음(마)·최근 문서 목록은 남기지 못한 도면을 보이지 않음(나) — 통과. 고침은 autosave.ts(있는 원문 한 번 — 다시 되면 풂)·
  prefstore.ts `NOT_KEPT`(새 원문 1)·aliasedit.ts·fontstore.ts·shxfonts.ts·ctblib.ts. `tests/app/storagefail400.test.ts`(7 — 고치기 전 실패 4·어긴 것 14 → 0). 표는 CHANGELOG 400차 절
- [x] CI: 기준 보고서 작업을 배포 작업과 겹치기(400차 — NC 276차 꼴, needs 걷고 같은 vite build; 보고서 밀어 넣은 뒤 약 6분 20초 → 어림 약 1분)·actions/cache v5·upload-artifact v6(Node 24 —
  `tests/workflow-node24-400.test.ts`가 판을 센다)
- [ ] 400차에 보고 두 것 — (1) 최근 문서 더하기는 커밋 때 거래가 abort돼도 true를 돌려준다(쓰는 곳 0 — 목록은 저장소에서 다시 읽어 맞음). (2) SHX 「모두 지우기」는 거래가 요청 뒤 abort되면 약속이 끝나지 않는다
  (void로 불러 화면 영향 0, 「모두 지웠습니다」인데 남음 — 지우기 실패라 (가)~(마) 밖). (3) 저장 글꼴의 음수 값·최근 문서의 수가 아닌 크기·때(「NaN · Invalid Date」)는 이 앱이 쓰지 않는 꼴이라 둠.
  (4) 엔진 저장이 던지는(메모리) 자동 저장은 원문의 까닭(저장소)과 달라 조용히 다음 차례 — 알릴 원문은 새로 만들지 않음. (5) 사용자 결정 거리: 최근 문서 넘침 지우기(RECENT_MAX 8·RECENT_MAX_SIZE 60MB)·
  펜 표 4MB 거름은 그대로. (6) 실제 사파리 사생활 보호 창·저장 공간이 찬 기기에서 큰 도면 자동 저장·별칭·글꼴 확인은 하지 않음 — 부하로 생략. (7) CI: v5 restore가 v4로 남긴 캐시(글꼴·기준 보고서)를
  받는지와 겹친 기준 보고서가 몇 초에 남는지는 이 PR·병합 뒤 main 배포로 본다. (8) 399차 (1)~(6) 그대로 — 글자마다 검사하는 입력 오류 셋, 휴대폰 보기 카드 통째 다시 읽힘, 긴 출력 요약 원문, 실기 화면 낭독기,
  조각 일곱 효과(#455 가장 늦은 84초), 398차와 그 앞 차수 보고 둔 것
- [x] 끌어 놓기 견딤 감사(401차 — STEP 290·NC 278차와 같은 주제): 382차 표를 다시 봐 28경우. 어긴 것 — 함께 놓은 SHX 글꼴·펜 표(CTB·STB)를 도면으로 엔진에 넘겨 「DXF나 DWG 파일이 아닙니다」(다),
  스크립트 둘을 한 번에 놓으면 첫째가 돌지 않음(다), 스크립트와 함께 놓은 도면이 스크립트 도중 열려 남은 줄을 새 도면에 씀·명령 물음 중 놓은 스크립트 줄이 그 명령 입력으로 들어감(마),
  글 편집기를 연 채 놓은 파일이 확인한 글을 새 도면에 쓰게 함(마). 덮개(가·나)·폴더·0바이트(라)는 382차 꼴대로 통과. 고침은 ui/shell.ts openFiles·창 끌기(글 편집기를 모달처럼)·ctblib.ts addCtbFiles·
  edit/script/runner.ts finished(새 원문 0). `tests/ui/dragdrop401.test.ts`(8 — 고치기 전 실패 6·어긴 것 27 → 0). 표는 CHANGELOG 401차 절
- [x] CI: 무거운 시험 파일 재기(401차 — 무게표 위 여섯은 모두 CPU 계산, 진짜 기다림·견본 거듭 읽기·앱 거듭 띄우기 0; doctransfer129 합성 DWG 한 번 쓰기는 −0.09초라 되돌림 — 고친 것 0)
- [ ] 401차에 보고 두 것 — (1) 다른 놓기의 도면이 아직 읽히는 중 스크립트를 놓으면 그 도면이 열릴 때 스크립트 명령이 끊기고 남은 줄은 새 도면에 간다(열기 끝을 기다릴 약속이 없음 — 드묾).
  (2) 'Files' 꼴인데 파일 목록이 빈 놓기(일부 앱의 가상 파일)는 아무 일 없이 끝난다(던지지 않음 — 알릴 이름이 없어 있는 실패 글 틀에 넣지 못함). (3) 다른 탭의 도면 링크를 놓으면 막기만 한다(?open= 길로 여는 것은 기능 거리).
  (4) 끌기를 떠남 없이 끝낸 뒤 포인터 움직임을 삼키는 떠 있는 창(블록 팔레트) 위에서는 그 창을 벗어날 때까지 놓기 칸 강조가 남는다(도면이 열려 있으면 시작 화면이 숨어 보이지 않음).
  (5) 실제 데스크톱 크롬·파이어폭스·사파리에서 파일 여럿·섞인 종류·폴더·다른 탭 글 끌기·Esc로 끌기 그만두기·읽는 중 또 놓기는 하지 않음 — 부하로 생략. (6) CI: 무게표 위 CPU 시험의 CI 대 로컬 비는 3.1~3.4배 —
  새 파일 무게(×1.5)보다 크다(리드 무게표 갱신 때 참고). (7) 400차 (1)~(8) 그대로 — 최근 문서 더하기 true, SHX 「모두 지우기」 abort, 음수 글꼴 값·NaN 최근 항목, 엔진 저장 실패 자동 저장, 넘침 지우기·4MB 거름(사용자 결정 거리),
  실기 저장 실패, v5 캐시 호환·겹친 보고서(#456 — 병합 뒤 63초), 399차와 그 앞 차수 보고 둔 것
- [x] 키 누르고 있기 견딤 감사(402차 — STEP 291·NC 279차와 같은 주제): keydown 듣개 41파일을 384차 표와 함께 20줄로 묶어 1초(되풀이 30)를 흉내 냄. 어긴 것 — Ctrl+A·Ctrl+C가 되풀이마다 명령을 다시 시작(가),
  명령행 Enter로 연 대화 상자를 그 되풀이가 확인·상자 목록 Delete가 칸을 차례로 지움·블록 팔레트·디자인센터 Enter가 넣기를 다시 시작(가·마), 키보드로 고른 단추를 Enter 되풀이마다 다시 누름(가),
  누른 채 창을 떠났다 돌아온 되풀이가 이어짐(다). 되돌리기·다음 도면·명령행 기록 되풀이는 저장소 쓰기 0·한 그리기 틀·읽히는 줄 11/초로 통과(나), 글 칸 키(라)도 통과.
  고침은 앱 키 길 한 곳(app.ts 창 앞 단계 — 되풀이는 처음 누름을 받은 층에서만, 층 안 Enter·Delete와 키보드로 고른 단추 Enter는 처음 누름만, 창을 떠나면 잊음)·keys.ts onceKey(Ctrl+A·C)(새 원문 0).
  `tests/ui/keyrepeat402.test.ts`(8 — 고치기 전 실패 5·어긴 것 10 → 0). 표는 CHANGELOG 402차 절
- [x] CI: 무게표를 CI 실측으로 갱신(402차 — #456·#457 조각 일곱씩, 파일마다 지금 표 값과 두 실행의 가장 긴 값; 새 파일 열넷 더함, 바뀐 파일 225. 두 실행으로 견준 가장 무거운 조각 78.6·81.0 → 74.9·78.3초)
- [ ] 402차에 보고 두 것 — (1) 층 안 Enter 되풀이를 막아 찾기·바꾸기 칸에서 Enter를 누른 채 「다음 찾기」를 거듭하던 것도 처음 누름만 된다(다시 누르면 다음 — 되풀이로 바꾸기를 거듭하지 않게 함께 막음).
  (2) 새 시험 파일 무게 규칙: CI 대 로컬 시험 시간은 1.6~4.0배(가운데 약 2.4)라 새 파일 배율 1.5는 작다(keyrepeat402는 2.5배로 넣음); 로컬 5초 밑이라 표 밖인 새 진짜 앱 시험은 가운데 값(192 ms)으로 셈되는데
  CI에서는 1.2~2.7초다(리드 무게표 규칙 판단 거리). (3) 무게표를 바꿔 조각을 옮긴 파일 565는 로컬에서 돌리지 않음(전체 시험에 가까움 — 부하) — 391차 파일 끝 시계 정리가 맡고 CI가 본다. 조각 사이 어긋남은 실행마다 파일 시간이
  흔들린 몫이 커(밖 표본 줄어듦 0.4~1.7초) 더 줄이려면 러너 수. (4) 실제 키보드로 화살표·Enter·F 키·Delete·Ctrl+Z를 누른 채 두기, 누른 채 Alt+Tab은 하지 않음 — 부하로 생략.
  (5) 401차 (1)~(7) 그대로 — 읽히는 중 놓은 스크립트, 빈 'Files' 놓기, 다른 탭 링크 놓기, 떠 있는 창 위 놓기 칸 강조, 실기 끌어 놓기, CI 대 로컬 비, 400차와 그 앞 차수 보고 둔 것
- [x] 숫자 칸 경계값 견딤 감사(403차 — NC 280·STEP 292차와 같은 주제): 명령행 물음·대화 상자 숫자 칸 묶음 16 × 값 꼴 16(빈 칸·0·음수·1e309·Infinity·전각·쉼표 소수·단위 글·수식·수천 자).
  어긴 것 — 1e309·Infinity가 「0보다 큰가」만 보던 수 물음(TRACE 폭·EXOFFSET 거리 등)·SNAP 간격·문자 스타일 높이·테이블 여백·전역 선종류 축척·속성 정의·여러 줄 문자 높이로 들어감(가),
  SNAP 종횡비 길의 0·음수를 알림 없이 버림·치수 스타일 빈 칸을 0으로 씀(나), 입력 칸 상자·치수 스타일 칸이 전각 숫자·독일어 화면의 쉼표 소수를 거절(다), 치수 스타일 정수·색 칸과 편집기 높이 칸에 쓰는 값과 다른 글(라).
  고침은 명령행 공용 길(app.ts — 수 물음의 ±Infinity 거름)·대화 상자 숫자 칸 공용 읽기 parseDecimal(ui/dom.ts)과 그것을 쓰는 칸·SNAP(새 원문 0). 긴 붙여넣기(마)는 통과.
  `tests/ui/numedge403.test.ts`(7 — 고치기 전 실패 5·어긴 것 44 → 0). 표는 CHANGELOG 403차 절
- [x] CI: 시험 조각 일곱 → 여덟(403차 — #456~#458 가장 늦은 조각 84·87·78초, 순서기 셈으로 조각 무게 합 가장 큰 값 143.7 → 125.9초, 어림 −8~9초; 검사 10 → 11)
- [ ] 403차에 보고 두 것 — (1) ~~EATTEDIT 높이·폭 비율 칸(blockinsert.ts)도 「0보다 큰가」만이라 Infinity를 받는다(속성 든 블록을 세우는 시험 꼴이 필요 — 다음 차수).~~ — **488차가 고침**(셈: 그 둘이 무한을 도면에 넣음 — 칸 읽기 numOf가 Number라 numOf 부름 21줄이 403차 규칙 밖; numOf를 parseDecimal로, tests/numof488)
  (2) 선종류 관리자 전역·현재 객체 축척의 0·글·빈 칸과 직사각형 길이·넓이 0은 알림 없이 받지 않는다(받지는 않음 — 알림 글 자리). (3) 여러 줄 문자 편집기 서식 숫자 칸(자간·폭 비율·기울기)은 범위 밖이면 명령행 오류 줄을 내고 칸 글이 남는다(다음 서식 갱신에서 맞춤).
  (4) 사용자 결정 거리 — -ARRAY 행·열 1~32767(곱 약 10억 복사본)·MINSERT 한도·아주 작은 해치 축척·배열 항목 한도(그리기 일 한도라 바꾸지 않음). 메모리 실패 알림은 아주 큰 배열 개수 실기와 함께 부하로 생략.
  (5) 최근 입력 목록(메모리 10개 — 오른쪽 클릭 메뉴)은 글도 받는 물음에 붙여 넣은 긴 글을 그대로 담는다(저장소 아님). (6) 실제 한국어·일본어 입력기 전각 숫자·독일어 화면 쉼표·아주 큰 배열 개수는 하지 않음 — 부하로 생략.
  (7) 조각 수를 바꿔 조각을 옮긴 파일은 로컬에서 돌리지 않음(전체 시험에 가까움) — 391차 파일 끝 시계 정리가 맡고 CI가 본다.
  (8) 402차 (1)~(5) 그대로 — 찾기·바꾸기 Enter 되풀이, 새 시험 파일 무게 규칙, 조각을 옮긴 파일, 실기 키 누르고 있기, 401차와 그 앞 차수 보고 둔 것
- [x] 창 크기·화면 방향 바뀜 견딤 감사(404차 — NC 281차와 같은 주제): 크기 듣개 8파일과 375차 표가 덜 본 자리 12줄(경계 넘기·끌기 도중·크기 바뀜마다 일·화소 배율·기록 칸·화면 자판).
  어긴 것 — 넓게 연 팔레트가 시트가 된 뒤 뒤로 단추가 앱을 떠남·창 크기·확대 뒤 리본 패널 초점이 본문으로(가), 끌기 도중 크기 바뀜에 창 고르기 시작점·올가미·화면 이동 기준·시트 손잡이 높이가 튐(나),
  확대 한 번에 도면 전체를 두 번·같은 크기 알림마다 다시 그림(다), 크기 바뀜에 빠른 특성 창·깊이 확대 세부 장면이 옛 영역·낮아진 명령행 기록 칸이 마지막 줄을 가림(라). 화면 자판(마)·창 끌기 30번의 저장소·알림 칸은 통과.
  고침은 palettes.ts(fitBack·손잡이)·shell.ts(리본 초점·keepEnd 부름)·commandline.ts(keepEnd)·view.ts(같은 크기 건너뜀·keepHeld·보기 바뀜) — 새 원문·듣개·시계 0.
  `tests/ui/resize404.test.ts`(10 — 고치기 전 실패 7·어긴 것 18 → 0). 표는 CHANGELOG 404차 절
- [x] CI: 조각 여덟 결과·가장 긴 준비 단계 재기(404차 — #459 가장 늦은 77초는 조각 다섯이 EPYC 7763에 놓인 탓·import 합 500 → 570초; 준비 단계 가장 긴 setup-node 2~3초 — 줄일 몫이 3초 밑이라 바꾸지 않음)
- [ ] 404차에 보고 두 것 — (1) 팔레트 시트 손잡이를 끄는 도중 넓은 꼴로 넘어가면 그 끌기는 처음 꼴(시트 높이)로 끝까지 가고 떼면 시트 비율 하나를 저장한다(보이는 것은 넓은 팔레트 — 해 없음).
  (2) 끌기 도중 크기 바뀜은 실기에서 드물다(마우스 끌기 중 창 크기는 키보드 창 관리뿐, 손가락은 돌림) — 브라우저가 그때 pointercancel을 보내는지는 실기 확인 거리. 그립을 끄는 동안의 고무줄은 도면 점(press.world)이라 그대로.
  (3) 크롬 안드로이드는 interactive-widget이 없어 자판에 창 resize를 보내지 않지만 파이어폭스 안드로이드는 보낸다 — 리본 다시 그리기가 그때도 돌지만 리본에 글 칸이 없어 입력을 잃지 않음(통과).
  (4) 실제 휴대폰·태블릿 돌리기·창 끌기·분할 화면·브라우저 확대·화면 자판은 하지 않음 — 부하로 생략. (5) CI 조각 시간은 러너 CPU 섞임에 크게 흔들린다(7763 다섯 대 77초 대 9V74 섞임 53~57초) — 무게표·조각 수로 줄일 몫이 작다.
  (6) 403차 (1)~(8) 그대로 — EATTEDIT 높이·폭 비율, 선종류 관리자 0 알림, 편집기 서식 칸, 사용자 결정 거리(배열·MINSERT·해치·배열 항목 한도), 최근 입력 목록, 실기 입력기, 조각을 옮긴 파일, 402차와 그 앞 차수 보고 둔 것
- [x] 버튼 연타·겹친 실행 견딤 감사(405차 — 리본 명령 두 번 시작, 상자를 여는 단추의 둘째 누름이 상자를 닫음, 도면 탭·최근 문서·자동 저장본·상자 안 목록 줄의 둘째 누름이 다음 줄까지 지움, 메뉴 항목 뒤 단추 누름, 저장 중 또 저장, 상태 막대 aria-pressed(385차 (1)), 단추 touch-action·user-select — ui/dom.ts clickKind 한 곳, tests/ui/doubletap405.test.ts)
- [x] CI: 시험 조각 여덟 → 일곱 되돌림(405차 — 러너 비로 맞춘 가장 늦은 조각이 398차 비로 여덟 87.5 ↔ 일곱 76.7초, 고친 비로 75.0 ↔ 76.7초(3초 밑); 검사 11 → 10, 작업 대기 1~3초)
- [ ] 405차에 보고 두 것 — (1) 메뉴·대화 상자 단추를 두 번 누르면 둘째 누름이 그 뒤 그리기 영역에 닿아 점·고르기가 될 수 있다(명령 밖이면 두 번 누르기 편집도) — 그리기 영역은 pointer 사건이라 detail이 없어, 막으려면 운영 체제 두 번 누르기 시간을 짐작해야 한다(AutoCAD도 둘째 누름은 도면으로).
  (2) 손가락 연타의 click detail(톡 셈)은 브라우저 몫이다 — 안드로이드 크롬은 세지만 iOS 사파리가 세는지는 실기 확인 거리(세지 않으면 손가락 연타는 고치기 전 그대로 — 저장 중 또 저장은 함께 기다림이라 그대로 하나).
  (3) 398차 러너 비의 Xeon 0.66~0.70은 6975P에만 맞고 8370C(약 0.97)·8573C(약 0.76~0.95)는 7763에 가깝다 — 리드가 다음 CI 차수에 비를 다시 잰다. (4) 상자·팔레트 밖의 지우고 다시 그리는 목록은 시작 화면 최근 문서·도면 탭뿐(고침) — 팔레트 줄 단추(도면층 켜기·동결·잠금)는 켜고 끄기라 둘째 누름도 한 번 바꿈(그대로).
  (5) 실제 마우스 두 번 누르기·휴대폰 연타·큰 도면에서 반응이 없을 때 다시 누름은 하지 않음 — 부하로 생략. (6) 404차 (1)~(6) 그대로 — 시트 손잡이 경계 끌기, 끌기 도중 pointercancel 실기, 파이어폭스 안드로이드 자판 resize, 실기 크기 바꾸기, CI 러너 섞임, 403차와 그 앞 차수 보고 둔 것
- [x] 테마 바뀜 견딤 감사(406차 — 연 채 테마가 바뀌면 디자인센터·블록 팔레트 미리보기 선이 바탕에 묻힘, 밝은 테마 INSERT 미리보기가 늘 안 보임, 앱 메뉴 테마 항목이 다른 탭이 바꾼 뒤 글과 반대로 뒤집힘 — 미리보기 바탕은 도면 바탕·선은 밝은 고정 색, 메뉴는 글이 말하는 테마로, tests/ui/theme406.test.ts)
- [x] CI: 조각 일곱 무게표 max 점검(406차 — 표에 없던 doubletap405·numedge403과 1.5배 넘게 무거워진 viewonly·workerleak368을 세 실행 최댓값으로; 가장 무거운 조각 시험 시간 합 #461 80.1 → 73.9초, 세 실행 평균 79.5 → 77.6초)
- [ ] 406차에 보고 두 것 — (1) 다른 탭이 옵션 도면 배경색을 바꾸면 이 탭은 다음 새로 고침까지 옛 배경이다(이 탭 쓰기는 바꾼 칸만이라 덮지 않음 — 396차 기준 둠; 따라가려면 storage 듣개에서 배경도 다시 읽기).
  (2) 밝은 테마의 디자인센터·블록 팔레트 썸네일 바탕이 흰색에서 도면 바탕(어두움)으로 바뀌었다 — 블록 미리보기를 도면 영역처럼 둘지(지금), 테마 바탕에 두고 바뀜마다 다시 그릴지는 사용자 결정 거리.
  (3) 앱은 운영 체제 테마(prefers-color-scheme)·대비(prefers-contrast)를 따르지 않는다(고른 COLORTHEME, 기본 어둡게) — 처음 연 사람에게 운영 체제 테마를 따를지는 사용자 결정 거리.
  (4) 러너 비(405차 (3)을 다시 잼): Xeon 6975P-C 0.73·8370C 0.87·8573C 0.74·EPYC 9V74 0.77·9V45 0.65 — 러너는 고를 수 없어 판단 거리만. (5) 무게표로 조각을 옮긴 파일 593은 로컬에서 돌리지 않음(CI가 봄); theme406은 로컬 425 ms라 표 밖.
  (6) 실제 운영 체제 어두움 자동 바뀜·Windows 고대비 켜기를 도면을 연 채 하는 것은 하지 않음 — 부하로 생략. (7) 405차 (1)·(2)·(4)·(5)·(6) 그대로 — 그리기 영역 둘째 누름, iOS 톡 셈, 팔레트 줄 단추, 실기 연타, 404차와 그 앞 차수 보고 둔 것
- [x] 브라우저 글꼴 크기 설정 견딤 감사(407차 — 최소 글꼴 크기 16·20·24px에서 고정 높이 글 칸(파일·배치 탭, 상태 막대, 팔레트 머리, 리본 작은 단추, 입력 칸·단추 — 선택자·매체 58)이 글을 자르거나 겹침, 휴대폰 보기 띠 아이콘이 11px까지 줆 — height는 그대로 두고 min-height: min-content, 도면층 필터 나무 줄은 숫자 줄 높이, 띠 단추는 min-height 44·아이콘 24 이상, tests/ui/fontsize407.test.ts)
- [x] CI: 조각마다 import 몫(407차 — 조각 7/7 import의 약 41%가 일꾼 첫 파일의 차가운 import, 나머지는 격리로 앱 모듈을 파일마다 다시 평가; 변환 디스크 캐시는 로컬에서 느려짐, 격리를 그대로 두고 3초 넘게 줄일 길 없음 — 바꾸지 않음)
- [ ] 407차에 보고 두 것 — (1) 앱 글은 px라 브라우저 기본 글꼴 크기 설정(「매우 크게」)을 따르지 않는다(입력 칸 일부만 따름) — 확대로 1.4.4는 지키며, px → rem으로 바꿀지는 사용자 결정 거리.
  (2) 리본 큰 단추(폭 56px)의 띄어쓰기 없는 긴 라틴 이름(번역 화면)은 큰 글에서 옆 단추로 넘칠 수 있다(기본 글에서도 같은 꼴). (3) 주석 축척 메뉴는 큰 글에서 상태 막대(여는 단추)를 덮을 수 있다 — 끝 자리는 잰 높이로 창 안.
  (743차 덧말: (2)의 큰 단추는 고침 — 가장 긴 낱말만큼 넓어짐, 743차 줄)
  (4) min-height: min-content를 모르는 브라우저(파이어폭스의 블록 방향 intrinsic 낱말 — 확인 거리)는 지금처럼 고정 높이에 글이 잘린다(되돌림 없음). 실제 빌드에서 바꾼 칸 높이 견줌은 리드 몫.
  (5) CI import 몫을 크게 줄이는 길은 격리 끄기(약 −15초 어림 — 사용자 결정 거리)·시험이 src/editor.ts 대신 필요한 모듈만 부르기(시험마다 손봐야 함). (6) 실제 크롬 「글꼴 크기 매우 크게」·최소 글꼴 크기 24px로 도면을 연 채 보는 것은 하지 않음 — 부하로 생략.
  (7) 406차 (1)~(7) 그대로 — 다른 탭 도면 배경색, 블록 미리보기 바탕, 운영 체제 테마, 러너 비, 조각을 옮긴 파일, 실기 테마 바뀜, 405차와 그 앞 차수 보고 둔 것
- [x] 그래픽 문맥 잃음·되찾음 견딤 감사(408차 — 되찾은 뒤 편집 덧그림·깊이 확대 세부 장면이 옛 핸들로 빔, 잃은 동안 PNG·JPEG·BMP가 빈 그림을 저장, 잃은 동안 안내 없음, 그새 또 잃은 채 온 되찾음에 셰이더 오류 — 덧그림·세부 장면도 다시 올림, 내보내기는 되찾을 때까지 기다림, 「그래픽을 다시 준비하는 중…」 알림 하나, 잃은 채면 다음 되찾음에 맡김, tests/ui/contextlost408.test.ts)
- [x] CI: 가장 늦은 조각의 바닥 파일(408차 — 최근 셋의 가장 늦은 조각(81·90·78초)은 파일 하나에 묶이지 않음; 묶인 조각 1(draw-limits 36~48초)은 다른 일꾼 몫과 거의 같아 나눠도 0~2초 — 나누지 않음)
- [ ] 408차에 보고 두 것 — (1) 열기 미리보기(점진 장면)는 열기 도중 문맥을 되찾으면 열기가 끝날 때까지 빈다(잠깐 — 둠). (2) 외부 참조 비교·도면 비교의 되찾음은 옛 장면을 지우고 다시 짓는다(되찾은 gl에 옛 핸들 delete — 무시됨, 둠).
  (3) 내보내기 기다림은 5초 — 브라우저가 문맥을 끝내 돌려주지 않으면 「그림을 만들지 못했습니다」(새로 고침 안내를 둘지는 사용자 결정 거리). (4) 가장 늦은 조각은 EPYC 7763 러너에 놓인 조각 — 러너 수·러너 빠르기 몫.
  (5) 실제 휴대폰에서 앱을 뒤로 보냈다 돌아오기·크롬 WEBGL_lose_context로 잃게 하기는 하지 않음 — 부하로 생략. (6) 407차 (1)~(7) 그대로 — 기본 글꼴 크기 설정, 리본 긴 라틴 이름, 주석 축척 메뉴, min-content 모르는 브라우저, import 몫, 실기 글꼴 크기, 406차와 그 앞 차수 보고 둔 것
- [x] 오른쪽·가운데 단추·길게 누르기·문맥 메뉴 키 견딤 감사(409차 — 팔레트 크기·시트 손잡이·디자인센터·블록 팔레트 머리·글 편집기 폭 손잡이가 오른쪽·가운데·펜 옆 단추로도 끌고 오른쪽 클릭이 다음 크기·되돌리기 걸음을 만듦, 글 편집 중 가운데 누름이 글을 확정, 도면 탭 가운데 두 번 누르기가 다음 탭까지 닫음, 디자인센터·도면층 변환기·도면층 상태 줄을 가운데·오른쪽 누름이 고름, Shift+F10이 극좌표 추적을 바꿈 — 왼쪽만 끌기, 가운데는 도면으로, clickKind 'first', Shift+F10은 문맥 메뉴로, tests/ui/buttons409.test.ts)
- [x] CI: main 배포 시간(409차 — 배포 쪽 전체 시험 393초를 PR과 같은 조각 일곱으로 나눠 빌드와 병렬, 올리기가 둘을 기다림 — 배포 453 → 약 100초 어림; 시험 건너뛰기·일꾼 늘림은 하지 않음)
- [ ] 409차에 보고 두 것 — (1) 글 편집 중 도면을 오른쪽 클릭하면 확인(Enter 뜻) 뒤 그 contextmenu가 도면 메뉴를 연다(차례로) — AutoCAD는 편집기 메뉴; 고치려면 캔버스 문맥 메뉴 길이 편집기를 알아야 해 사용자 결정 거리.
  (2) 상태 막대·배치 탭 메뉴는 누른 점에서 고정 어림(−80~−250px) 위로 띄운다 — 메뉴 높이와 어림이 다르면 단추와 겹치거나 떠 보임(창 안 들임은 그대로); 높이를 재어 위로 여는 꼴은 공용 메뉴 바꿈이라 다음 차수 후보.
  (3) 글이 골라진 채 손잡이를 왼쪽으로 끄는 도중 오른쪽 클릭하면(브라우저 메뉴 — 고른 글은 넘김) pointerup을 잃을 수 있다 — 끌기 중 단추 없는 움직임으로 끝내기는 기존 시험 꼴과 엇갈려 하지 않음.
  (4) 배포를 조각으로 나눠 한 러너 전체 실행에서만 드러나던 파일 끝 차례 오류(공용 규칙 19번)는 391차 setupFiles가 맡는다 — 다음 main 배포에서 실행 시간·dist 캐시 받기를 리드가 본다.
  (5) 실제 마우스 오른쪽·가운데 단추로 손잡이 끌기·휴대폰 길게 누르기·펜 옆 단추·키보드 메뉴 키는 하지 않음 — 부하로 생략. (6) 408차 (1)~(6) 그대로 — 열기 미리보기, 비교 되찾음, 내보내기 기다림 5초, 늦은 조각 러너, 실기 문맥 잃음, 407차와 그 앞 차수 보고 둔 것
- [x] 저장된 값 읽기 견딤 감사(410차 — 손으로 비운 값이 0으로 읽혀 AUTOSNAP·PICKFIRST·SAVETIME·XFADECTL·FIELDEVAL이 꺼짐, 정수 변수 소수가 그대로, 자동 구속 공차 Infinity·TXT2MTXT·도면층 상태 옵션의 칸 꼴, QuickCalc null 기록에 던짐, 별칭 removed 칸 하나로 모두 잃음, 펜 표 이름 꼴로 뒤 표를 못 읽고 지움, 최근 문서·복구 관리자 NaN, 저장 글꼴 읽기가 끝나지 않음 — 공용 prefNumber·prefFields로 칸마다, IndexedDB는 이상한 기록만 건너뛰고 지우지 않음, tests/ui/storedvalues410.test.ts)
- [x] CI: 가장 늦은 조각 러너 맞춤 표(410차 — 러너 CPU로 맞춘 조각 시간 벌어짐 1.08·1.33·1.16배, 하나 빼고 맞춘 밖 표본으로 옛 표 85.8·max 전체 83.3·통째 85.2·1초 문턱 max 81.9초 — 무게표 8줄만 올림)
- [ ] 410차에 보고 두 것 — (1) 최근 문서 목록은 getAll로 도면 바이트(8개 × 60 MB까지)까지 읽어 이름만 쓴다 — 열쇠·이름만 읽으려면 저장 꼴(색인)을 바꿔야 해 다음 후보.
  (2) 참조 편집·전자 전송 설정은 칸 꼴을 보지 않는다(쓰기 전에 늘 대화 상자에 보임 — 둠). SELECT 이름 필터 행 안쪽·펜 표 펜 항목 안쪽 꼴도 보지 않음(손으로 고친 값만).
  (3) 펜 표를 새로 넣으면 이름이 글이 아닌 항목은 다시 쓰지 않는다(쓸 수 없는 값을 남길지 — 사용자 결정 거리). (4) 무게표 1초 문턱은 같은 밖 표본으로 고른 것 — 다음 실행 셋의 가장 늦은 조각을 본다; 남는 몫은 러너(8370C·7763 느림).
  (5) 실제 브라우저 개발자 도구로 저장 값을 고쳐 다시 열기는 하지 않음 — 부하로 생략. (6) 409차 (1)~(6) 그대로 — 편집 중 오른쪽 클릭 메뉴, 상태 막대 메뉴 높이, 끌기 중 오른쪽 클릭, 배포 파일 끝 차례, 실기 단추, 408차와 그 앞 차수 보고 둔 것
- [x] 긴 동기 일이 입력을 막는 자리 견딤 감사(411차 — 도면층·치수 탭이 열린 채 고를 때마다 도면층 행을 통째 다시 그림, 고른 것 바뀜·편집마다 특성 팔레트·빠른 특성이 고른 핸들을 모두 정렬, 특성 공통 값을 객체마다 두 번 글로, 도면층 거르기 글자·행 누름마다 모든 객체를 셈 — 고른 것 바뀜은 그 탭을 건너뜀, 고른 것 사본과 공용 sameSelection, 첫 값 글 한 번, 편집 세대로 쥔 셈, tests/ui/inp411.test.ts)
- [x] CI: 조각 시간 몫 표(411차 — 준비 6~23초·vitest 안 시험 아닌 몫 51~56%, 가장 늦은 조각 탓은 #464 준비·#465 러너·#466 시험 합으로 실행마다 다름 — 세 실행 모두 3초 넘게 줄 길이 없어 바꾸지 않음)
- [ ] 411차에 보고 두 것 — (1) 도면층 탭은 거르기 글자·행 누름·켜고 끄기·도면 탭 바꾸기마다 모든 행(행마다 단추 넷·select 둘·option 26)을 통째 다시 그린다 — 도면층 5천에 jsdom 3~8초(브라우저도 수백 ms 어림);
  가상 목록·바뀐 행만 고치기는 초점 되돌림(256차)·행 표지·화면 읽기 꼴을 바꾸는 큰 구조라 사용자 결정 거리. (2) 특성 탭 「도면층」 칸은 다시 그릴 때마다 도면층 전부를 정렬해 option으로 만든다(5천) — 찾기 칸 꼴 고르기는 큰 구조.
  (3) 최근 문서 목록 getAll 바이트(410차 (1) — 열기 뒤 목록·언어 바꿈에서도 돈다) 그대로. (4) 고른 것 차례가 뒤섞인 10만 고름의 옛 정렬 시간은 재지 않음(큰 재기 꼴마다 한 번 — 핸들 차례는 6 ms).
  (5) 가장 늦은 조각 탓이 실행마다 다르다(준비·러너·무게표) — 410차 무게표로 돈 실행이 쌓이면 14번 갱신 거리. (6) 실제 큰 도면을 느린 휴대폰에서 열고 바로 누르기·크롬 성능 패널 INP는 하지 않음 — 부하로 생략.
  (7) 410차 (1)~(6) 그대로 — 최근 문서 바이트, 대화 상자 설정 칸 꼴, 펜 표 이름 꼴 항목, 무게표 문턱, 실기 저장 값, 409차와 그 앞 차수 보고 둔 것
- [x] 새 판 배포 뒤 열린 탭 견딤 감사(412차 — 옛 탭이 처음 받는 조각이 서버에 없으면 명령·저장·PDF 넷이 영어 원문·「손상된 파일」로 알리고 언어 메뉴는 조용히 아무 일도 안 함, 다른 탭이 먼저 새로 고친 뒤 이 탭의 「새로 고침」이 아무 일도 안 함, 판 A→B→C에 「새 버전이 있습니다」 알림이 쌓이고 옛 알림은 버려진 판에 보냄, 버려진 기다리던 판의 캐시가 다음 활성까지 쌓임 — failureLine이 조각 받기 실패를 있는 안내 글 한 줄로, 언어 메뉴는 첫 화면 고리 하나로 「새로 고침」 알림, 새 판 알림 하나·맡은 워커가 바뀌었으면 곧바로 다시 읽기, 설치가 끝나면 버려진 판 캐시를 지움(맡은 판이 넘겨받는 중이면 둠 — 리드 검토), tests/app/swupdate412.test.ts)
- [x] CI: 시험 아닌 몫이 어디서 오는지 표(412차 — import 87~93%·environment 5~11%·setup 1~2%, 위험 0인 길(DOM 안 쓰는 jsdom 파일을 node로)은 대상 0파일이라 바꾸지 않음)
- [ ] 412차에 보고 두 것 — (1) 옛 캐시 지우기를 늦추지 않았다 — 옛 탭은 새 판 활성 뒤 바뀐 조각마다 「새로 고침」 안내를 받는다(옛 판이 담지 않은 조각은 늦춰도 404, 옛 탭이 다 닫혔는지 서비스 워커가 가를 길이 없음).
  (2) 다른 탭이 새 판으로 바꾼 것만으로는 이 탭에 알리지 않는다(새 듣개 0 — 조각을 받을 때·알림의 새로 고침에서 알게 됨). (3) 이 탭의 새로 고침은 자동 저장 물음 뒤 떠나기 경고(387차)도 띄운다 — 두 번 물음(잃지 않음; 경고 글은 브라우저 몫).
  (4) 앞 판이 맡은 동안 온라인으로 연 새 판 쪽은 그 HTML을 앞 판 캐시에 넣는다 — 그 쪽이 조각을 받기 전에 끊기면 오프라인에서 어긋날 수 있다(드묾 — 둠). (5) 명령 안 조각 받기 실패는 명령행 줄뿐(언어 메뉴만 단추 든 알림) — 홈 화면 앱은 브라우저 새로 고침 단추가 없어 앱을 닫았다 열어야 한다.
  (6) 시험 아닌 몫의 대부분(import 격리 다시 평가)을 줄이는 길은 격리·덮는 시험을 바꿔 사용자 결정 거리. (7) 실제 브라우저에서 새 판 배포를 맞아 두 탭 새로 고침·조각 받기는 하지 않음 — 부하로 생략.
  (8) 411차 (1)~(7) 그대로 — 도면층 탭 행 통째 다시 그리기, 특성 탭 도면층 칸 option, 최근 문서 getAll 바이트, 뒤섞인 고름 정렬 시간, 늦은 조각 탓, 실기 INP, 410차와 그 앞 차수 보고 둔 것
- [x] 링크로 여는 길 견딤 감사(413차 — `?open=`을 받는 동안 화면에 아무것도 없고 멈출 길이 없음, 망·CORS·도중 끊김·메모리·잘못된 주소 글 실패가 「Failed to fetch」·「Load failed」·「Invalid URL」 같은 영어 원문, 리다이렉트로 닿은 http 다른 출처를 받음, 보기 링크의 빈 숫자 칸이 0으로 맞춰짐 — 받는 동안 진행 상자·받은 몫 막대·「취소」, 「파일을 받지 못했습니다: <호스트>」와 있는 안내 줄, 마지막 주소도 같은 정책, 빈 칸은 버림, tests/app/openlink413.test.ts)
- [x] CI: 최근 실행 실패 기록 감사(413차 — 최근 60번(398~412차 PR·main 배포·gh-pages) 실패 0·다시 돌림 0, 고칠 흔들림 없음)
- [ ] 413차에 보고 두 것 — (1) `?open=`은 https면 다른 출처도 받는다(NC·STEP은 같은 출처만) — 좁힐지는 사용자 결정 거리. (2) 링크로 연 도면은 최근 문서에 넣지 않는다 — 넣을지(남의 서버 파일을 이 브라우저에 담고 오프라인에서 다시 엶)는 사용자 결정 거리.
  (3) site-kit `withoutLaunchQuery`가 퍼센트 부호화한 열쇠(`rec%65nt`)를 지우지 않음 — 371차 보고 그대로(앱이 만드는 주소에는 없는 꼴). (4) 새 창으로 열리며 연결 프로그램 큐에도 같은 시작 주소가 오면 두 길이 함께 읽을 수 있다 — 여는 동안 같은 id는 하나(372차)·같은 알림은 하나, 큐 부름 차례는 브라우저 몫이라 실기 확인 거리.
  (5) 받는 동안 다른 열기가 끝나면 진행 상자가 다음 받은 조각까지 잠깐 숨고, 받기 실패는 다른 열기의 상자를 그 열기의 다음 진행까지 걷는다(열기 수 셈에 받기를 넣지 않음 — 작은 깜빡임, 둠). (6) Content-Disposition 이름은 쓰지 않는다(다른 출처는 Expose-Headers가 있어야 읽힘) — 주소 끝에 이름이 없으면 drawing.dxf.
  (7) 빈칸만인 `?open=%20`은 앱 쪽 주소를 받아 「DXF나 DWG 파일이 아닙니다」(쓸모없는 받기 한 번 — 알아듣는 글이라 둠). (8) 실제 휴대폰에서 공유 받기·남이 보낸 `?open=`·보기 링크·느린 네트워크로 열기는 하지 않음 — 부하로 생략.
  (9) 412차 (1)~(8) 그대로 — 옛 캐시 지우기 늦추지 않음, 다른 탭 새 판 알림 없음, 두 번 물음, 앞 판 캐시의 새 판 HTML, 명령 안 조각 실패는 명령행 줄뿐, import 격리, 실기 새 판 배포, 411차와 그 앞 차수 보고 둔 것
- [x] 다른 웹페이지 안에 넣었을 때 견딤 감사(414차 — sandbox 틀(allow-same-origin 없음)에서 서비스 워커를 읽기만 해도 던져 편집기 시작이 끊기고 `?open=`·`?recent=` 주소 인자가 빠짐, 엔진 워커를 띄울 수 없으면 「파일을 열지 못했습니다: Failed to construct 'Worker'…」 영어 원문과 엉뚱한 할 일, 주소 경로를 바꾸지 못해 언어 바꾸기가 반쯤 멈춤, 부모가 넘긴 1 GiB 넘는 도면을 크기로 조용히 거절, 부모 페이지에 초점이 있는데 열지 못한 안내 상자가 부모 페이지까지 굴림, 숨긴 틀(크기 0)에서 연 도면이 틀이 커진 뒤 점 하나 — 서비스 워커 확인이 던지면 파일 열기 연결만, 워커를 못 띄우면 있는 「도면 처리 모듈을 불러오지 못했습니다.」, 주소만 그대로 두고 화면 언어는 바꿈, 크기 상한 없음, 틀 안·초점 없음이면 굴리지 않음, 크기 0에서 저절로 맞춘 첫 화면은 처음 커질 때 다시 맞춤, tests/app/embed414.test.ts)
- [x] CI: 휴대폰 예산 여유 추세 감사(414차 — DWG 휴대폰 검사에는 예산 파일·예산 판정이 없어 문턱이 없다; 로그에 남는 후보 세 번의 lighthouse 시간 가운데 값은 399~413차 5.6~7.5초(차수 사이 최대 1.5초, 늘어나는 추세 없음), editor 조각은 20차수 +10.7 kB·첫 화면 index JS +24 B — 바꾸지 않음, 제안만)
- [ ] 414차에 보고 둔 것 — (1) sandbox 틀(allow-same-origin 없음)에서는 엔진 워커를 띄울 수 없어 도면을 열지 못한다 — 할 일 줄은 있는 「인터넷 연결을 확인한 뒤 페이지를 새로 고치십시오.」라 그 틀에는 맞지 않는다(틀 전용 안내는 새 원문, blob 워커로 우회는 큰 구조 — 사용자 결정 거리).
  (2) 하이퍼링크는 noopener라 allow-popups 없는 틀에서 새 창이 막혀도 알 수 없어 「하이퍼링크를 열었습니다」가 남는다(주소는 명령행에) — noopener를 빼면 알 수 있으나 보안 꼴이 바뀐다. (3) allow-downloads 없는 틀은 저장(내려받기)을 브라우저가 콘솔에만 알리고 막는다 — 앱이 알 길 없음(넣는 쪽 몫).
  (4) 다른 출처 틀의 「다른 이름으로 저장」은 「파일에 쓰지 못해 내려받기로 저장합니다: <브라우저 원문>」(370차 꼴 — 원문을 빼려면 새 열쇠). (5) 부모가 넘긴 DWG·DXF 아닌 파일은 앱 화면에 알리지 않는다(부모에 unsupported — site-kit 약속, 넣는 쪽 요소가 알림); 섞이면 DWG·DXF만 연다(남의 페이지가 스크립트를 돌리지 못하게).
  (6) site-kit `canUseServiceWorker`가 틀 안인지보다 `navigator.serviceWorker`를 먼저 읽는다 — 앱이 감쌌고 차례는 site-kit 몫. (7) 휴대폰 검사 요약 표(FCP·LCP·JS 바이트)는 단계 요약·아티팩트에만 있어 로그로 추세를 볼 수 없다 — 로그에 남길지·예산 파일을 둘지는 리드 결정 거리.
  (8) 실제 남의 사이트(sandbox·제3자 저장소 막힘 Safari·Chrome)에 넣어 열기·파일 넘기기는 하지 않음 — 부하로 생략. (9) 413차 (1)~(8) 그대로 — `?open=` 다른 출처 정책, 링크로 연 도면과 최근 문서, site-kit 퍼센트 열쇠, 연결 프로그램 큐 두 길, 받기 중 상자 깜빡임, Content-Disposition 이름, `?open=%20`, 실기 링크 열기, 412차와 그 앞 차수 보고 둔 것
- [x] 브라우저 기능이 없을 때 견딤 감사(415차 — 압축 스트림이 없는 Safari 15.4~16.3에서 CONVERTCTB가 「오류: … CompressionStream」 영어 원문으로 끝나 STB를 만들지 못하고 멀쩡한 CTB를 「CTB 파일이 아닙니다」라 함, Firefox ESR 115의 PASTESPEC이 클립보드를 읽지도 않고 「붙여 넣을 내용이 없습니다」 — 압축하지 않은 zlib(저장 블록)로 쓰기, 플롯 표 길과 같은 「플롯 스타일 표 파일을 읽지 못했습니다.」, 클립보드 없음과 같은 까닭; 앱 소스의 뒤돌아보기·정적 블록·기준 브라우저에 없는 새 내장 0을 시험으로 고정, tests/app/nofeature415.test.ts)
- [x] CI: 캐시 맞음 감사(415차 — 최근 15번(400~414차 PR) 휴대폰 검사의 글꼴 30/30·npm 137/137·기준 보고서 15/15 맞음, 기준 빌드는 0번 봄 — 놓침 0; 저장소 캐시 1.85 GB / 10 GB — 바꾸지 않음, 제안만)
- [ ] 415차에 보고 둔 것 — (1) pdf.js 6.3(PDF 언더레이·PDFIMPORT)은 클래스 정적 블록(Safari 16.4 전)·`Promise.withResolvers`(Safari 17.4·Firefox 121 전)·`URL.parse`(Safari 18·Firefox 126 전)를 써서 그 브라우저들에서 「PDF를 그리지 못했습니다: <브라우저 원문>」 — 꾸러미 몫, legacy 빌드로 바꿀지는 사용자 결정 거리.
  (2) 압축을 풀 수 없는 브라우저(Safari 16.4 전)는 CTB·STB를 읽지 못해 「플롯 스타일 표 파일을 읽지 못했습니다.」만 남는다(까닭 없음 — 대체 길은 inflate 구현, 까닭 글은 새 원문). 같은 브라우저에서 CONVERTCTB가 만든 STB는 내려받지만 곧바로 불러 두지는 못한다.
  (3) 파일 고르기 창의 `cancel` 사건이 없는 Safari 16.4 전에는 창을 닫아도 명령이 진행 중으로 남는다(Esc·다른 명령으로 끝남) — 창 focus로 알아채는 길은 새 듣개라 둠. (4) Firefox 121 전은 CSS `:has()` 규칙(휴대폰 팔레트·명령행·태블릿 접힌 패널 꾸밈)이 빠진다.
  (5) 캐시는 러너 이미지가 바뀐 뒤 첫 main 배포 전의 PR·잠금 파일을 바꾼 PR의 첫 실행·배포가 끝나기 전에 연 PR에서 놓칠 수 있다 — 「병합 → 배포 끝 → 다음 PR」 차례 유지(리드 흐름). (6) 실제 옛 iOS Safari 15.4·Firefox ESR 115에서 열기·측정은 하지 않음 — 부하로 생략.
  (7) 414차 (1)~(9) 그대로 — sandbox 틀 엔진 워커·할 일 줄, 하이퍼링크 noopener, allow-downloads, 다른 출처 틀 저장 원문, 부모가 넘긴 DWG·DXF 아닌 파일, site-kit 서비스 워커 확인 차례, 휴대폰 검사 요약 표, 실기 임베드, 413차와 그 앞 차수 보고 둔 것
- [x] 도면 글자 인코딩 견딤 감사(416차 — 코드 페이지가 없거나 ANSI_1252로 틀렸거나 모르는 이름(CP949·dos949·MS949·EUC-KR 등)인 옛 DXF(R2007 전)의 CP949 한글이 「°Å½Ç」 같은 깨진 글로 도면층·블록·글·찾기·저장에 나옴 — 높은 바이트가 모두 CP949 짝이고 한글 음절 짝이 절반 이상·둘 넘게 잇달아 있을 때만 ANSI_949로 읽고 읽기 경고로 알림, 같은 코드 페이지의 다른 이름은 그 코드 페이지로; 서유럽 1252·UTF-8 도면과 저장 왕복 바이트는 그대로, tests/app/encoding416.test.ts)
- [x] CI: 경고 감사(416차 — 최근 휴대폰 검사·SEO·배포 각 두 실행 작업 40의 check-run 주석 0개, 로그 경고는 setup-node 런타임 Node 경고·npm deprecated 셋·vite 조각 크기·동적 가져오기·pdf.js legacy 안내·페이지 콘솔 경고 — 날짜·판이 든 것 0, 실패로 바뀔 것 0; 바꾸지 않음)
- [ ] 416차에 보고 둔 것 — (1) DWG(R13~R2004·R12)는 헤더 번호의 코드 페이지대로 풀어, 번호가 30(ANSI_1252)인데 글이 한국어인 DWG는 그대로 깨진다 — 문자열이 객체마다 그때그때 풀려 한 곳에서 추정할 수 없다(두 번 읽기); R12 DWG의 번호 0·자리 없음(R10 전)은 UTF8로 풀려 옛 DOS 도면의 높은 바이트가 U+FFFD일 수 있다 — 실도면 표본이 없어 판 별 기본값 판단 근거 없음.
  (2) 이진 DXF의 `$DWGCODEPAGE`는 정해진 이름만 정규식으로 잡아 `CP949` 꼴은 1252로 읽는다(이진 DXF는 AutoCAD 계열이 써 드묾). (3) R2007+ DXF인데 UTF-8이 아닌 파일(다른 도구)은 U+FFFD — 추정하려면 모든 2007+ 도면에 엄격 풀기 한 번이 더 든다.
  (4) 적힌 코드 페이지가 932·936·950인데 글이 한국어인 DXF는 추정하지 않는다(GBK는 완성형 바이트를 한자로 풀어 오류가 안 남). (5) `\M+4xxxx`·JOHAB·ANSI_1361(조합형)은 브라우저에 풀개가 없어 완성형으로 푼다 — 글자가 다르다(드묾).
  (6) vite 「동적 가져오기가 조각을 나누지 못함」 12모듈(util2-select·tablecmds·tablecell·sysvars·shxfonts·refs·modify·layers·fieldcmds·editcmds·blocks·annot2-misc) — 그 import()는 효과가 없다(코드 구조 몫). (7) 실제 국내 옛 DWG·DXF(코드 페이지 빠짐·틀림)와 일본어 도면 열기는 하지 않음 — 부하로 생략.
  (8) 415차 (1)~(7) 그대로 — pdf.js legacy 빌드(사용자 결정 거리), 압축을 풀 수 없는 브라우저의 CTB·STB, 파일 고르기 `cancel`, CSS `:has()`, 캐시 놓칠 수 있는 길, 실기 옛 브라우저, 414차와 그 앞 차수 보고 둔 것
- [x] 치수·숫자 표시 일관성 감사(417차 — 0으로 반올림된 음수가 명령행 DIST·ID·LIST·측정·정보 카드·도면 위 표시·상태 막대·특성 팔레트에 「-0.0000」·「-0」·`-0'-0"`로, 건축·공학·분수 단위 1e21 이상이 숫자 스무 자리·「1e+21」로 보이던 것은 formatLength·formatAngle에서 고침(AutoLISP rtos·치수 숫자 문자는 rawLength·rawAngle로 그대로);
  특성 팔레트·빠른 특성의 치수 측정값이 숫자 칸 꼴이라 각도 치수를 라디안 「0.581776」·길이를 「12.34549」로 보여 LIST·정보 카드 「33.3333°」·「12.3455」와 달랐던 것은 측정값 글 함수 하나로, tests/app/numfmt417.test.ts)
- [x] CI: 도구 판 고정 감사(417차 — 실행 때 받는 도구·판: uses 주판 태그·ubuntu-latest·Node 22·러너 Chrome·한글 글꼴 캐시·잠금 파일·lighthouse 13.5.0; 판이 없던 browser-check의 `@playwright/cli`(0.x)만 지금 받는 0.1.25로 고정)
- [ ] 417차에 보고 둔 것 — (1) 동적 입력 각도 칸과 동적 입력 칸이 없는 점 물음의 커서 툴팁은 각도를 소수 한 자리 도로 고정해 AUNITS·AUPREC를 따르지 않는다(툴팁은 ANGBASE·ANGDIR도) — 추적 툴팁(AUNITS·다시 읽히는 자릿수)·상태 막대(AUPREC 반올림)와 꼴이 달라, 고를 꼴이 셋이라 사용자 결정 거리.
  (2) 단위 없는 비율(선종류 축척·삽입 축척·폭 비율·줄 간격·해치 축척·DIMSCALE)은 LIST 소수 넷째·팔레트 여섯째(고치는 칸)이고 1e21이면 「1e+21」(깨진 파일만). (3) 건축 단위 12.34549는 `1'-3/8"` — AutoCAD는 `1'-0 3/8"`로 0 인치를 적는다고 알고 있다(꼴 정확성 주제).
  (4) 2π에 아주 가까운 방향은 AUPREC 0에서 「360°」(LIST·DIST가 같은 꼴). (5) uses는 주판 태그(SHA 고정은 판을 바꾸는 일 — 판 셈 시험이 태그 꼴을 읽음), 남의 action peaceiris/actions-gh-pages@v4·ubuntu-latest·Node 22.x는 떠다닌다.
  (6) 실제 휴대폰에서 측정 띠·명령행 DIST를 같은 두 점에 견주기와 건축 단위 도면 열기는 하지 않음 — 부하로 생략. (7) 416차 (1)~(8) 그대로 — DWG 헤더 번호 코드 페이지·R12, 이진 DXF 이름, R2007+ UTF-8 아님, 932·936·950 한국어, 조합형, vite 동적 가져오기 12모듈, 실기 옛 도면, 415차와 그 앞 차수 보고 둔 것
- [x] 움직임 줄이기 설정 견딤 감사(418차 — 운영 체제 「동작 줄이기」를 켜도 여는 중 진행 막대가 0.15초 미끄러지며 늘고 시작 화면 놓기 칸 강조가 번지던 것을 맨 위 단계 `@media (prefers-reduced-motion: reduce)` 덩이 하나로 바로 끝냄(진행 막대는 단계로 채움, 켜지 않은 사용자 그대로);
  보기 바꾸는 길(확대 범위·이전 보기·명명된 보기·찾기 결과·휠·핀치·손가락 뗌)은 한 번에 끝 자리(보간·관성 0), requestAnimationFrame 14줄은 한 번 그리기·그리기 일 나눔·따라가기, smooth 굴림·깜박임 0, tests/app/motion418.test.ts)
- [x] CI: 작업 시간 제한 감사(418차 — 작업 단위 timeout-minutes가 없던 SEO validate·배포 build·배포 deploy에 최근 실제 시간 × 3 이상(최소 10분)으로 10·10·20분; deploy는 글꼴 캐시 없는 첫 실행의 apt 길을 셈, 워크플로 시험에 작업 시간 제한 표)
- [ ] 418차에 보고 둔 것 — (1) SEO validation 워크플로에는 concurrency가 없어 같은 PR에 새로 밀면 옛 실행이 끝까지 돈다(약 40초라 영향 작음). (2) 실제 iOS·Android·macOS 「동작 줄이기」를 켠 채 패널·시트·진행 표시·확대 범위 보기는 하지 않음 — 부하로 생략.
  (3) 417차 (1)~(7) 그대로 — 동적 입력 각도·커서 툴팁 각도 꼴(사용자 결정 거리), 단위 없는 비율 1e21, 건축 0 인치, 2π 가까운 방향 「360°」, uses 주판 태그·남의 action·ubuntu-latest·Node 22.x, 실기 측정 견줌, 416차와 그 앞 차수 보고 둔 것
- [x] 빈 상태 견딤 감사(419차 — 고른 것 없이 끝난 LIST·AREA 객체(O)가 아무 글 없이 끝나던 것은 「선택된 객체가 없습니다.」, 도면층 탭 거른 줄 0에도 켜져 눌러도 아무 일 없던 「모두 켜기」·「동결 해제」는 끔,
  치수 탭 「재지정 값 불일치」 0의 빈 표 머리만은 「조건에 맞는 객체가 없습니다.」, 휴대폰 보기에서 객체가 없는 도면(머리만 있는 DXF·블록 정의만)이 빈 화면만이던 것은 카드에 「객체 0개 — 도면이 비어 있습니다.」;
  도면 없음·0바이트·찾기 0·빈 도면 확대 범위(유한한 기본 보기)는 통과, 새 원문 0, tests/app/empty419.test.ts)
- [x] CI: PR 한 번의 러너 분 합계·중복 일 감사(419차 — PR 한 번 러너 621~698초 가운데 시험 조각 77~79%, 중복 vite build 셋·test:seo 둘은 임계 경로 밖이라 그대로;
  seo-check.yml에만 없던 앞 실행 멈춤(concurrency — group seo-validation-PR 번호·cancel-in-progress)을 더하고 워크플로 시험에 PR 워크플로 앞 실행 멈춤 표)
- [ ] 419차에 보고 둔 것 — (1) 절이 하나도 없는 DXF(「0 / EOF」만)는 엔진 읽기가 구조 오류(「DXF 구조를 읽을 수 없습니다…」)로 거절한다 — 빈 도면으로 열지는 엔진 몫.
  (2) 빈 도면 ZOOM 범위는 원점·배율 1 기본 보기(379차 — 유한), AutoCAD는 도면 한계로 간다 — 바꾸면 모든 새 도면 첫 보기가 바뀌어 사용자 결정 거리.
  (3) 휴대폰 보기의 「찾지 못한 참조 파일」 안내는 STANDARD 글 스타일의 txt.shx처럼 글이 없어도 글 스타일이 가리키는 SHX를 센다(객체가 있는 도면에서도 글이 0이면 안내가 뜬다).
  (4) 끈·얼린 도면층에만 객체가 있는 도면·배치에만 객체가 있는 도면은 화면이 비어도 안내가 없다(도면은 비지 않음 — 도면층 시트·배치 탭으로).
  (5) 브라우저 확인 작업이 휴대폰 검사의 빌드를 아티팩트로 받으면 PR마다 약 10초 러너가 준다(뚜렷하지 않고 작업 의존이 생겨 하지 않음). (6) 실제 휴대폰에서 도면 없음·빈 도면·찾기 0 화면 보기는 하지 않음 — 부하로 생략.
  (7) 418차 (2)·(3) 그대로 — 실기 「동작 줄이기」, 417차 (1)~(7)(동적 입력 각도·커서 툴팁 각도 꼴 — 사용자 결정 거리 등)와 그 앞 차수 보고 둔 것
- [x] 단축키 도움말과 실제 동작 일치 감사(420차 — 표준 구성 상자 풍선 글의 받지 않는 키 (F3)·(Del)을 뺌, 앱이 받는데 도움말 창에 없던 키 21개(F7·F9·Ctrl 별칭·Ctrl+H·I·K·0·8·2·J·M·\·Shift+Z·Shift+A·Delete·Backspace·도면 탭 Delete 닫기)를 표에,
  글 편집기 기호 메뉴 줄 바꿈하지 않는 공백은 맥에서 ⇧⌘Space, 메뉴 kbd 「Del」 → 「Delete」; 키 동작은 그대로, 자판 배치 셋·맥 ⌘ 통과, tests/app/shortcuts420.test.ts)
- [x] CI: 실패 진단 감사(420차 — 시험 조각 실패는 vitest GitHub 보고기가 파일·시험 이름을 알림에(그대로), 휴대폰 검사 두 작업은 실패 때만 설치·서버·확인 기록 끝 줄을 작업 요약·알림에,
  browser-check 기록은 실패 때만 7일 아티팩트로 — 성공 실행 0초, 워크플로 시험에 실패 진단 표)
- [ ] 420차에 보고 둔 것 — (1) Ctrl+N·Ctrl+Tab·Ctrl+PgUp/PgDn은 보통 브라우저 탭에서 페이지에 오지 않는다(새 창·탭 바꾸기 — 설치한 앱 창은 온다) — 표에 「설치한 앱에서만」을 붙일지 사용자 결정 거리.
  (2) 독일어 화면은 번역하는 풍선 글이 Strg·Umschalt·Leertaste·Entf, 번역하지 않는 kbd·도움말 표 키 칸이 Ctrl·Shift·Space·Delete로 섞인다(NC·STEP과 같은 결정 거리). 맥은 글 편집기만 ⌘, 앱 나머지는 Ctrl(둘 다 닿음) — 표기를 맞출지 결정 거리.
  (3) 명령행에 초점이 있으면(키보드로 명령을 친 뒤) Ctrl+Z·Y·A·C·X·V·2·E·Shift+L·Shift+C·Shift+V가 그 글 칸의 키로 가 도면에 닿지 않는다 — 동작을 바꾸는 일이라 사용자 결정 거리. (745차 덧말: 고침 — 명령행이 비었으면 도면의 키, 친 글이 있으면 그 글의 키. V·Shift+V는 글 붙여넣기 그대로)
  (4) 리본 「그룹 선택」 단추는 PICKSTYLE 값을 묻는데 풍선 글은 「켜기·끄기 (Ctrl+Shift+A)」(키는 켜고 끔). 대화 상자 단추·칸의 AutoCAD 접근 글자 「(C)」·「(S)」 꼴은 Alt+글자를 받지 않는다(수백 원문 — 결정 거리).
  (5) 알림 「입력란에서 Ctrl+V를 쓰십시오」(오른쪽 클릭 붙여넣기)·글 편집기 「Ctrl+V로 붙여넣으십시오」는 맥에서 ⌘V다. 도움말 표 「Shift+Ctrl+L」과 다른 줄 「Ctrl+Shift+…」 차례가 섞인다(이름은 같음).
  (6) 실제 macOS·Windows 자판, 독일어·프랑스어 자판 배치, 한글 입력 중 단축키는 하지 않음 — 부하로 생략. (7) 419차 (1)~(7) 그대로 — EOF만 DXF, 빈 도면 ZOOM 범위(결정 거리), SHX 안내 셈, 끈 도면층만 도면 안내, 빌드 아티팩트, 실기와 그 앞 차수 보고 둔 것
- [x] 설치 앱(홈 화면·독립 창) 견딤 감사(421차 — 독립 창에서 포트폴리오·OpenCAD 도구 목록·안내 링크는 새 창(target=_blank·rel=noopener), 보기 링크 복사 실패는 주소 막대 대신 링크 글 상자,
  이미 열린 창에 온 파일·주소(런치 큐)는 열린 대화 상자·글 편집기가 닫힌 뒤에, 공유 받기 여러 파일은 모두 담아 모두 엶, 알림 줄·떠 있는 언어 단추·대화 상자 끝은 안전 영역,
  밝은 테마 첫 그림 전 테마 스크립트(index.html), 응용프로그램 메뉴·WebGL 실패 화면에 「새로 고침」; 보통 탭 그대로, 새 사전 글 0, tests/app/standalone421.test.ts)
- [x] CI: main 배포 실패가 묻히지 않는지 감사(421차 — 11-26~27 main 배포 52번 잇달아 실패·사이트 약 38시간 옛 판·그 사이 PR 53개 병합이 PR 검사에 보이지 않았다;
  PR 휴대폰 검사 browser-check에 「Note a failed main deploy」 — 끝난 main 배포가 실패면 경고·작업 요약 한 줄, PR 검사는 막지 않음(continue-on-error), 그 작업만 actions: read, 약 1초)
- [ ] 421차에 보고 둔 것 — (1) index.html 정적 소개(앱이 준비되기 전·편집기 준비 실패 화면)의 포트폴리오·도구 목록·안내·GitHub 링크는 독립 창에서도 같은 창으로 넘어간다(잃을 도면 없음 — 바꾸면 다섯 언어 정적 쪽도 바뀜),
  WebGL 실패 화면의 두 링크도 같다. (2) 가로 화면 노치 쪽: 알림 줄 right 16px가 안전 영역(약 47px) 안 — 보통 탭(viewport-fit=cover)도 같은 꼴이라 독립 창 몫 밖.
  (3) 앱 정보 theme_color·background_color는 어두운 색 하나(밝은 테마 사용자도 시작 화면(splash)은 어두움 — 앱 정보는 사용자 설정을 모름), iOS 상태 막대 꼴 black-translucent는 실행 때만 읽혀
  밝은 테마에서도 위 띠가 어두움(흰 상태 글이 읽히게). (4) 다른 웹페이지에 넣은(iframe) 앱에 부모가 넘긴 파일은 열린 대화 상자 뒤에서도 연다(런치 큐만 기다리게 함 — 414차 길, 판단 거리).
  (5) 여러 파일 공유가 8개를 넘으면 최근 문서 8개 한도로 앞의 것이 밀려 「저장해 둔 파일을 찾지 못해…」로 알린다(말없이 버리지는 않음).
  (6) main 배포 실패를 PR 경고 밖(이슈 열기·메일 등)으로 알리는 것은 사용자 결정 거리. (7) 실제 iOS·Android 홈 화면에 더해 열기·바깥 링크·노치·홈 표시줄은 하지 않음 — 부하로 생략.
  (8) 420차 (1)~(7) 그대로 — Ctrl+N·Tab·PgUp/PgDn(설치 앱에서만 닿음 — 결정 거리), 독일어 Strg/Entf 섞임·맥 표기, 명령행 초점 Ctrl+Z, PICKSTYLE 풍선 글·접근 글자, 맥 ⌘V 알림, 실기와 그 앞 차수 보고 둔 것 (745차 덧말: 명령행 초점 Ctrl+Z는 고침)
- [x] 가만히 있을 때 일 감사(422차 — 글 편집기가 열린 동안 틀마다(60 Hz) 카메라·그리기 영역을 읽던 고리를 없애고 앱의 보기 바뀜 뒤 다음 틀 한 번 자리 맞춤(TextEditor.follow);
  보기 그리기는 요청이 있을 때만, 자동 저장은 바뀐 것 없으면 직렬화 0, 엔진 워커·pdf.js·닫은 명령·상자·팔레트는 가만히 0 — 통과 확인, tests/app/idle422.test.ts)
- [x] CI: 배포 뒤 실제 사이트 확인 감사(422차 — Pages 빌드 40번 모두 성공, Deploy 끝 → Pages 끝 23~43초, CDN max-age 600; deploy 작업 맨 끝 「Confirm the live site serves this build」 —
  dist/sw.js 판 줄이 실제 주소 sw.js에 보일 때까지 3초마다, 660초 안에 안 보이면 ::error·요약으로 실패, deploy 작업 시간 제한 20 → 30분)
- [ ] 422차에 보고 둔 것 — (1) 블록 팔레트를 연 채 두면 0.8초마다 서명(블록 이름 목록을 거르고 한국어 정렬)을 새로 센다 — 블록이 많은 도면에서 일이 크다. 편집 세대로 먼저 거르면 편집 세션 밖에서 블록이 바뀌는 길을
  놓칠 수 있어(동작 바뀜) 판단 거리. (2) 자동 저장 30초 시계는 고친 도면이 없어도 앱이 사는 동안 돈다(SAVETIME 읽기·문서 훑기 — 일은 작음, 주기·동작은 바꾸지 않는다는 지시대로 둠).
  (3) 실제 사이트 확인은 판 값(앱 지문)이 같은 차수에서 곧바로 끝난다 — 그 차수의 Pages 빌드 실패는 사이트가 같은 앱을 내놓으므로 잡지 않음(맞는 동작). 첫 실행 실측(Deploy 시간 전후)은 병합 뒤 리드가 본다.
  (4) 실제 휴대폰·노트북에서 도면을 연 채 5분 두고 배터리·온도·성능 기록은 하지 않음 — 부하로 생략.
  (5) 421차 (1)~(8) 그대로 — 정적 소개·WebGL 실패 화면 링크, 가로 노치 쪽 알림 줄, 앱 정보 머리 색·iOS 상태 막대 꼴, iframe 부모 파일, 공유 8개 넘음, 배포 실패 바깥 알림(결정 거리), 실기와 그 앞 차수 보고 둔 것
- [x] 보기 접근성 설정 견딤 감사(423차 — 「대비 증가」 덩이: 바탕 틴트만으로 보이던 켬·고름(리본·표 고른 줄·파일·팔레트 탭·도면 비교·도면층 필터 막대)에 글 색 안쪽 테두리,
  입력 칸 테두리 --border-soft를 3:1 위로, 자리 글을 흐린 글 색·투명도 1로; 「대비 증가」·「투명도 줄이기」 덩이: 명령행 판(--cmd-bg)을 같은 색 불투명으로(흰 획 위 오류 글 4.3·옵션 낱말 3.8:1이었다);
  색 반전은 견본·캔버스가 함께 뒤집혀 짝이 맞음(둠), 데이터 절약은 판단만; 보통 화면 그대로·스크립트 0, tests/app/a11yprefs423.test.ts)
- [x] CI: main 배포의 시험 되풀이 감사(423차 — 최근 main 배포 다섯 모두 병합 PR 머리와 트리가 같고 그 조각 일곱이 통과, 올리기가 build 끝 뒤 44~59초를 시험만 기다림;
  deploy.yml test 조각 첫 단계가 같은 트리·PR 조각 통과를 API로 보면 나머지를 건너뜀(아니면 전처럼), 그 작업만 checks·pull-requests 읽기 — 어림 벽시계 98~122 → 약 55~75초, 조각 러너 약 450초 줄음)
- [ ] 423차에 보고 둔 것 — (1) 보통 설정의 자리 글은 브라우저 기본 색(밝은 테마 흰 칸 위 약 2.4:1 — Chromium darkGray)이고 켬·고름은 바탕 틴트만(1.0~1.3:1) — 보통 화면 색을 바꾸는 것은 사용자 결정 거리(대비 증가 덩이만 더함).
  (2) 데이터 절약(Save-Data·prefers-reduced-data)에서 서비스 워커 미리 담기(편집기가 뜬 뒤 새로 받는 몫 약 0.65 MB)를 미룰지 — 오프라인 견딤과 맞바꾸는 사용자 결정 거리.
  (3) 스마트 반전이 Safari에서 WebGL 도면 캔버스·이미지를 뒤집는지(뒤집지 않으면 견본만 뒤집혀 짝이 어긋날 수 있음)는 실기 확인 거리 — 다시 뒤집는 덩이는 넣지 않음(NC 301차 판단).
  (4) 투명도 줄이기에서 기준 위인 반투명 판(도면 비교·참조 편집 막대·글 편집기 상자·동적 입력 툴팁)은 그대로 둠. (5) main 시험 건너뛰기 뒤로는 같은 트리 두 번째 실행이 잡던 흔들림을 main에서 잡지 않음(PR 조각 결과를 믿음) —
  첫 main 배포에서 조각 판정 초·벽시계는 병합 뒤 리드가 본다. (6) 실제 iPhone 「대비 증가」·「투명도 줄이기」·반전, Android 데이터 절약 보기는 하지 않음 — 부하로 생략.
  (7) 422차 (1)~(5) 그대로 — 블록 팔레트 0.8초 서명, 자동 저장 30초 시계, 같은 판 차수의 사이트 확인, 실기와 그 앞 차수 보고 둔 것
- [x] 이름이 하는 일을 알려 주는지 감사(424차 — 진짜 앱 20 상태·칸 1957: 단추 든 알림 둘의 「새로 고침」·「알림 닫기」는 제 알림 글을, 같은 이름 다른 크기 최근 문서의 ✕는 그 줄의 크기·때 글을,
  리본 파라메트릭 「수평」·「수직」(기하 구속 ↔ 치수 구속)은 패널 이름을 설명(aria-describedby)으로 — 보이는 글 그대로; 이름 없음·기호만·토글 엇갈림 0, 영역 이름 0 어김, 번역 빠짐 0,
  상태가 바뀐 뒤 이름·상태 속성이 따라감, tests/app/names424.test.ts)
- [x] CI: 단계 시간 흔들림 감사(424차 — PR 실행 열 번의 작업·단계 최소·가운데·최대: browser-check 확인 단계 8~44초의 까닭은 쪽을 열기 전 Chrome 찬 시작(약 32초 ↔ 1.4초) — validate-mobile과 같은
  Chrome 데우기를 browser-check에도(checkout 뒤 뒤에서, 도구 기다림이 warm.rc까지) — 어림 가장 나쁜 browser-check 88 → 약 60~66초; 시험 조각 흔들림은 러너 CPU 세대(EPYC 7763 ↔ 9V45)라 둠)
- [ ] 424차에 보고 둔 것 — (1) 제목 차례 뜀 셋(시작 화면 h1 → 카드 h3, 편집 화면 팔레트 묶음 h4 — h1 없음, 대화 상자 h2 → 몸 h4)은 제목 태그를 바꿔야 해 사용자 결정 거리(h3에 aria-level은 ARIA in HTML이 허용하지 않음).
  (2) 리본 파라메트릭 「수평」·「수직」은 설명으로 가르지만 음성 제어 「수평 누르기」는 여전히 둘(번호 고르기) — 보이는 글·풍선 글을 「수평 구속」처럼 바꾸는 것은 사용자 결정 거리.
  (3) 같은 파일을 두 번 연 도면 탭은 이름·✕ 이름이 같다(탭 차례로만 갈림 — 브라우저 탭 관례, 둠). (4) 탭 목록 셋(리본·팔레트·배치)은 이름이 없다(영역이 아님 — 둠).
  (5) 시험 조각 vitest 흔들림(38~81초)은 러너 CPU 세대 몫 — 무게표·조각 수 그대로(공용 규칙 14번: 러너 수로만 준다). 데우기 첫 실행 실측은 병합 뒤 리드가 본다.
  (6) 실제 iOS VoiceOver 로터 단추·제목 목록, Android TalkBack, 음성 제어로 같은 이름 단추 고르기는 하지 않음 — 부하로 생략.
  (7) 423차 (1)~(7) 그대로 — 보통 설정 자리 글·켬 틴트(결정 거리), 데이터 절약 미리 담기(결정 거리), 스마트 반전 WebGL(실기 확인 거리), 기준 위 반투명 판, main 시험 건너뛰기 첫 실측, 실기와 그 앞 차수 보고 둔 것
- [x] 되돌리기 어려운 일·실수 회복 감사(425차 — 16 일 가운데 되돌릴 수 없던 셋: 시작 화면 최근 문서 ✕·「모두 지우기」는 지금처럼 바로 지우고 「되돌리기」 알림(10초 — 올림·초점·숨은 탭 동안 멈춤)으로
  이름·크기·때·바이트·차례를 그대로 되살림(지울 크기 합이 한 파일 최대 60 MB를 넘으면 열쇠로만 세고 바이트를 읽지 않아 되돌리기 없이 지금처럼), 도면 복구 관리자 줄 「삭제」는 「모두 삭제」처럼 묻는다
  (모달 상자라 알림 줄이 가림); 도면 안의 일은 UNDO, 닫기·모두 삭제는 묻기 — 지킴, tests/app/undo425.test.ts)
- [x] CI: Actions 캐시 쓰임·쫓겨남 감사(425차 — 152개 1,897 MiB(한도 18.5%): 만든 뒤 쓰이지 않는 mobile-baseline-<커밋> 118개 1,499 MiB는 7일 규칙이 상한(≈ 1.8 GB);
  최근 PR 8 실행 npm 72/72·글꼴 16/16·기준 보고서 8/8 맞음 — 쫓겨남 0; setup-node 흔들림(1.3~9.0초)은 node·npm·yarn 판 읽기 찬 시작 — 캐시 놓침과 무관, 바꿈 0)
- [ ] 425차에 보고 둔 것 — (1) SHX 글꼴 「모두 지우기」(상자 아래 첫 단추)·QuickCalc 「기록 지우기」(「=」 바로 옆)는 확인·되돌리기가 없다 — 원래 글꼴 파일·식에서 다시 만들 수 있어 둠(되돌리려면 글꼴을 엔진에 다시 보내고 모든 도면을 다시 그려야 함).
  (2) FILTER 「현재 필터 리스트 삭제」는 바로 지우지만 지운 필터의 줄이 편집 목록에 남아 「다른 이름으로 저장」으로 다시 — 둠. (3) 되돌린 최근 문서는 그사이 다른 탭이 새로 남긴 것과 합쳐 8개(RECENT_MAX)를 잠깐 넘을 수 있다 — 다음에 남길 때 가장 옛것부터 빠짐(둠).
  (4) 큰 합(60 MB 넘음)의 「모두 지우기」는 지금처럼 되돌리기 없이 지운다 — 묻는 상자를 더할지는 사용자 결정 거리. (5) 저장소 캐시가 한도의 50%를 넘으면 deploy 끝에 지금 main 머리 빼고 하루 넘은 mobile-baseline-*만 지우는 단계(그 작업만 actions: write)를 고려 — 지금은 18.5%라 둠.
  (6) 실제 휴대폰에서 잘못 누르기·되돌리기·화면 낭독기는 하지 않음 — 부하로 생략. (7) 424차 (1)~(7) 그대로 — 제목 차례 뜀(결정 거리), 파라메트릭 음성 제어(결정 거리), 같은 파일 두 탭, 탭 목록 이름, 시험 조각 CPU 세대, 실기와 그 앞 차수 보고 둔 것
- [x] 한 손가락·한 번 누름으로 다 되는지 감사(426차 — WCAG 2.5.1·2.5.4: 몸짓 일 11 가운데 한 손가락 길이 없던 넷은 모두 휴대폰 보기 모드(리본·명령행이 숨어 「전체 보기」뿐) —
  두 손가락 벌리기·오므리기·트랙패드 벌리기·두 손가락 이동·한 손가락 끌기 → 더 보기 메뉴에 리본과 같은 「확대」·「축소」·「초점이동」(PAN 두 점 — 측정 띠가 물음, 재는 중에도 그대로)과
  그 셋을 이르는 더 보기 이름(화면 낭독기); 편집 화면은 리본·명령행 ZOOM·PAN, 끌기는 2.5.7 차수 — 지킴, 쓸어 넘기기·기기 움직임 0, tests/app/gestures426.test.ts)
- [x] CI: 꾸러미 취약점·낡음 감사(426차 — npm audit: high 1(ws — jsdom 22 딸림, 개발 도구만)·앱 번들 0; 낡음: pdfjs-dist 6.3.289 → 6.5.438(앱 — 결정 거리)·jsdom 22 → 31·vite 8·vitest 5(큰 판);
  package.json·lock·설치 판 어긋남 0, Dependabot 꺼짐; browser-check에 앱 번들 높음 이상 취약점 경고 단계(늘 돎·실패로 만들지 않음, 성공 실행 로컬 +0.43초), 판 바꿈·audit fix 0)
- [ ] 426차에 보고 둔 것 — (1) 더 보기 「확대」·「축소」는 한 번에 한 걸음(2배·½배 — 메뉴를 다시 열어 누름); 보기 단추 줄에 확대·축소 단추를 따로 둘지는 사용자 결정 거리(좁은 화면 여덟 칸이 이미 글자 줄이기 단계).
  (2) 보기 모드 Enter·Space 직전 명령 반복(VIEW_COMMANDS)은 확대·축소·초점이동을 다시 돌리지 않는다(키보드 길 — 둠). (3) pdfjs-dist 6.3.289 → 6.5.438(앱 번들 — 알려진 취약점 0)은 pdf.js legacy 빌드 결정 거리와 함께 사용자 결정;
  jsdom 22 → 31(ws high 딸림 — 개발 도구만)·vite 8·vite-node 6·vitest 5는 큰 판이라 둠. (4) 시작 화면 안내·단축키 도움말의 「두 손가락으로 확대·축소」 글에 메뉴 길을 더할지(새 원문) — 둠.
  (5) 실제 휴대폰에서 한 손가락·스타일러스·스위치로 확대·이동은 하지 않음 — 부하로 생략. (6) 425차 (1)~(7) 그대로 — SHX 글꼴 「모두 지우기」·QuickCalc 「기록 지우기」, FILTER 삭제, 되돌린 최근 문서 8개 넘음,
  큰 합 「모두 지우기」(결정 거리), 캐시 한도 50% 단계, 실기와 그 앞 차수 보고 둔 것
- [x] 맥락 바뀜 없이 감사(427차 — WCAG 3.2.1·3.2.2: 초점만으로 바뀌는 칸 0, 탭 줄 아홉 수동 활성; 값만으로 예고 없는 대화 상자 — 리본 도면층 상태 「새 도면층 상태…」·「도면층 상태 관리…」
  (저장된 상태가 없으면 첫 ↓가 곧 상자)·표 셀 팔레트 「색 선택...」 둘·글 편집기 「색상 선택...」·「기타...」·「열 설정...」 → 칸 설명으로 예고(동작 그대로); 글 편집기 막대 고르기 칸 아홉은
  ↓ 한 번에 초점이 글 칸으로 → 키보드로 고른 값(:focus-visible)이면 그 칸에, 마우스·손가락은 지금처럼; tests/app/context427.test.ts)
- [x] CI: 시험 조각 균형 다시 맞추기 셈(427차 — 최근 성공 PR 다섯: 가장 늦은 조각 81~90초·폭 22~38초, 늦은 조각은 늘 7763·9V74·8370C 러너; 다시 나눈 가장 무거운 조각 시험 합 84.1 →
  올리기만 78.0초(−7.3%, 밖 표본 78.2) → 무게표 올리기만(193 — 표에 없던 새 시험 16 포함, 내림 0); 통째로 새로 74.7초는 내리기라 둠, 러너 몫으로는 92.1 → 90.1초)
- [ ] 427차에 보고 둔 것 — (1) 글 편집기의 「고르면 실행하고 이름표로 돌아가는」 칸(Aa·자리맞추기·줄 간격두기·글머리·열·기호)은 닫힌 상자 ↓가 늘 첫 항목만 다시 매긴다(값이 처음으로 돌아감 — Alt+↓ 펼침 목록으로는
  모두 고름); 메뉴 단추로 바꿀지는 사용자 결정 거리. 리본 도면층 상태도 같은 꼴(↓는 첫 상태만 — 예고는 더함). (2) 키보드로 고른 뒤 글 칸으로 돌아가려면 Shift+Tab — 단축키를 둘지는 결정 거리.
  (3) 무게표 통째로 새로(479개 내림 — 제 표본·밖 표본 −11.2%, 러너 몫 −5.6%)는 「내리지 않음」 규칙이라 리드 판단 거리. (4) 시험 조각 시간 폭은 러너 CPU 세대 몫이 커 무게로는 더 줄기 어렵다(14번 — 러너 수).
  (5) 실제 화면 낭독기·키보드로 고르는 칸 지나가기는 하지 않음 — 부하로 생략. (6) 426차 (1)~(6) 그대로 — 보기 모드 확대·축소 단추(결정 거리), VIEW_COMMANDS, pdfjs-dist 6.5·jsdom 31(결정 거리),
  「두 손가락으로 확대·축소」 안내 글, 실기와 그 앞 차수 보고 둔 것
- [x] 표·묶음·목록 구조 감사(428차 — WCAG 1.3.1: 자리 42줄 가운데 어긴 꼴 15 — 특성 팔레트 묶음(group + 제목)·읽기 전용 이름-값 줄(term·definition)·도면층/치수/찾기 표 이름(지금 탭),
  리본 패널(group + 이름 띠), 최근 문서 ul(글머리표 지움 — role=list), 도면층 필터·디자인센터·참조 편집 나무 aria-level, 전송 파일 목록(treeitem 없는 tree → group), CDORDER(부모 없는 option → listbox),
  도면 정보 짝·표 이름, 도움말 표 이름, 도면층 필터 특성 표 둘 이름, 배치 마법사 지금 단계 aria-current·라디오 radiogroup, 색 고르기 「고른 색」 — 보이는 글·태그·CSS·듣개 0, 새 원문 0; tests/app/structure428.test.ts)
- [x] CI: 작업·단계 시간 한도 감사(428차 — 작업 여덟·한도 단계 여덟 모두 최근 성공 실행 다섯의 가장 긴 시간 × 10배 넘음(가장 좁은 것 test 조각 90초 ↔ 15분), 한도 없는 작업 0;
  20배 넘는 셋(validate-mobile 21.7·browser-check 25.0·deploy 20.7배)은 글꼴 apt 첫 실행 길을 품어 표에만 — 워크플로 바꿈 0, 「× 2 이상」 단언을 새 시험에)
- [ ] 428차에 보고 둔 것 — (1) 머리 칸 없는 표(도면 정보 「객체 종류」·도움말 둘·찾기 결과·도면 비교 정보·빠른 선택 정보 — 첫 열이 이름): 줄 머리는 th scope=row가 맞으나 td에는 역할을 줄 수 없고
  th로 바꾸면 table.grid 머리 꼴(붙박이·배경)을 받아 모양이 바뀜 — 사용자 결정 거리. (2) 제목(h4) 뒤에 칸이 평평한 상자 셋(문자 스타일·비교 설정·전송 설정)은 묶음 그릇을 새로 싸야 group이 됨(제목으로 구조는 있음) — 둠.
  (3) 빈 안내 글만 든 listbox·tree(블록 팔레트·디자인센터 나무·내용 — 「…없습니다」)는 비었을 때 그릇 역할을 떼는 코드가 필요 — 둠. (4) CDORDER 색 줄·찾기/치수 결과 줄은 마우스로만 고름(2.1.1 — 이번 주제 밖),
  디자인센터 내용 option은 고름을 class로만(aria-selected 없음 — 4.1.2). (5) lighthouse·playwright-cli 뒤 설치(`npm install`)는 자체 한도·재시도·캐시 없이 기다림 단계 10분만 끊는다 — NC 307차가 정한 꼴을 따름.
  (6) 실제 화면 낭독기로 표·묶음·목록 듣기는 하지 않음 — 부하로 생략. (7) 427차 (1)~(6) 그대로 — 글 편집기 칸 ↓ 첫 항목(결정 거리), 글 칸으로 돌아가는 단축키(결정 거리), 무게표 통째로 새로(리드 판단),
  조각 폭 러너 몫, 실기와 그 앞 차수 보고 둔 것
- [x] 중복 입력 감사(429차 — WCAG 3.3.7: 흐름 27줄 — 명령 옵션 앞 값(OFFSET·FILLET·ROTATE·SCALE·PLOT — 도면마다 「<앞 값>」), 찾기 글·도면층 찾기(탭·닫고 열기·도면·언어 바꿈), 명령행 거절 글(기록 ↑)은 지킴;
  받지 않은 글을 기억한 값으로 되돌리던 여섯 — 특성 팔레트·표 셀·동적 블록·연관 배열(읽지 못한 글 알림도)·빠른 특성 칸은 친 글을 남기고(Esc는 도면 값), 치수 스타일 수정 상자는 탭을 오가도
  받지 않은 글·알림을 되놓음 — 새 원문 0·새 듣개 0·첫 화면 0 B; tests/app/reentry429.test.ts)
- [x] CI: 뒤 도구 설치 한도·다시 하기(429차 — NC #351 재발 막기: lighthouse·playwright-cli 뒤 설치 셋에 한 번 75초(가장 긴 설치 12초 × 6)·한 번 다시 하기, 끝 값을 audit.rc에 — 가장 나쁜 때 160초;
  npm ci 단계 1~4초(가장 늦은 조각의 2.3~4.6%) — node_modules 캐시 이득 0~2초라 바꾸지 않음)
- [ ] 429차에 보고 둔 것 — (1) 받지 않은 글을 남긴 팔레트·빠른 특성 칸 다섯은 오류를 명령행 기록 줄로만 알린다(aria-invalid·칸에 잇는 오류 글 없음 — 354차 표대로; 칸에 잇는 꼴은 3.3.1 차수 거리).
  (2) 팔레트가 다른 까닭(고른 것 바뀜·도면 바뀜)으로 다시 그려지면 받지 않은 글은 사라진다(대상이 바뀐 것이라 둠 — 치는 중 같은 대상 다시 그리기는 257차가 지킴).
  (3) COPY 배열 항목 수는 「<2>」 고정(AutoCAD 같은 꼴 — 앞 값은 명령행 ↑로 고름); 앞 값으로 바꿀지는 결정 거리. (4) 실제 휴대폰에서 명령 다시 부름·탭 오가기 뒤 값 보기는 하지 않음 — 부하로 생략.
  (5) 428차 (1)~(4)·(6)·(7) 그대로 — 머리 칸 없는 표(결정 거리), 제목 뒤 평평한 상자 셋, 빈 안내 글 listbox·tree, CDORDER·결과 줄 마우스로만·디자인센터 aria-selected, 실기와 그 앞 차수 보고 둔 것
  (428차 (5) 뒤 설치 한도·재시도는 이번 차수에 고침)
- [x] 저절로 움직이거나 바뀌는 내용 감사(430차 — WCAG 2.2.2·2.3.1: 움직이는 것 17갈래(진행 막대·점진 미리보기·덧그림·나눠 그리기·기록 굴림·보기 바꿈·알림·폴링·자동 저장 등) 가운데
  저절로 시작해 움직이는 것 0·멈출 길이 없던 것 0, 알림 칸 10갈래에 포인터 움직임으로 쓰는 것 0(좌표 표시는 알림 칸 밖), 깜박임 0·번쩍임 최대 0번/초 — 어긴 것 0, 고침 0;
  tests/app/motion430.test.ts)
- [x] CI: 러너 대기열 표(430차 — 최근 성공 PR 실행 20(100작업): 대기 중앙값 3초·최대 4초, 10초 넘은 실행 0/20, 조각 일곱 사이 대기 폭 0~1초, 가장 늦은 작업 끝에서 대기 몫 2.1~4.5% —
  조각을 묶으면 벽시계가 약 20~35초 늘어 바꾸지 않음)
- [ ] 430차에 보고 둔 것 — (1) 여는 중 진행 글(.busy)은 알림 칸 밖이라 화면 낭독기가 진행·끝남을 듣지 않는다(잦은 알림은 없음 — 끝남을 알릴지는 4.1.3 차수 거리).
  (2) 큰 로컬 도면을 여는 동안에는 「취소」 단추가 없다(주소 받기만 — 엔진 워커 읽기를 끊는 길이 필요해 둠). (3) 휴대폰 보기 카드는 다시 그릴 때마다 같은 글도 새 마디로 넣는다
  (물음·결과·고름이 바뀔 때만 다시 그려 포인터 움직임에는 쓰지 않음 — 둠). (4) 실제 화면 낭독기로 포인터를 움직이며 듣기·움직임 줄이기 설정에서 보기는 하지 않음 — 부하로 생략.
  (5) 429차 (1)~(3) 그대로 — 팔레트 칸 오류는 기록 줄로만, 다른 까닭으로 다시 그리면 받지 않은 글이 사라짐, COPY 배열 「<2>」 고정(결정 거리); 428차 (1)~(4)·(6)·(7)과 실기·그 앞 차수 보고 둔 것
- [x] 블록 건너뛰기 감사(431차 — WCAG 2.4.1: 쪽 처음부터 본문 첫 칸까지 Tab — 시작 화면 14·여는 중 22·도면 열림 넓은 화면 리본 85·좁은 화면 16·휴대폰 보기 모드 6(실제는 언어·전체 화면 단추 +2),
  건너뛰기 길은 영역 main 하나뿐(화면 낭독기만)·글자 → 명령행은 드러나지 않음 → 앱 뿌리 첫 칸에 「본문으로 건너뛰기」 링크: 초점이 갈 때만 왼쪽 위(clip-path 접힘·안전 영역·z 40 —
  알림·메뉴·대화 상자 밑), 누르면 주소 그대로 본문 첫 칸(진행 상자 「취소」 → 작업 영역 → 보기 단추 줄)으로 — 사전 열쇠 그대로·새 창 듣개 0; tests/app/bypass431.test.ts)
- [x] CI: 느린 시험 상위 감사(431차 — 무게표 상위 10(222초·33%) 까닭: 셈 자체 7·같은 준비 되풀이 1(doctransfer129)·실제 앱 칸마다 기다림 1·언어 × 화면 1; 고른 perf/progressive는
  같은 입력 한 번으로 −1.9%라 되돌림 — 바꿈 0)
- [ ] 431차에 보고 둔 것 — (1) 제목 막대·리본·도면 탭·상태 막대는 영역 밖이다(banner·navigation·contentinfo 없음 — 화면 낭독기는 main으로 건너뛰고 키보드는 링크로 지킴; header·footer로 바꾸면
  태그·CSS·표 시험이 바뀌어 둠). (2) 영역 사이를 옮기는 키(F6 꼴)는 두지 않았다(브라우저 기본 — 새 키는 결정 거리). (3) 번역층이 링크 주소 `#`를 언어 주소로 바꿔, 가운데 단추로 누르면 앱이 새 탭으로
  열린다(왼쪽 누름·Enter는 막음 — 해 없음). (4) perf/doctransfer129의 합성 도면 DWG 쓰기·읽기 10번을 한 번 만든 바이트 읽기로 줄이는 거리(어림 30~50%, 재지 않음 — 한 파일만 재는 규칙).
  (5) 실제 키보드로 쪽 처음부터 본문까지 Tab 해 보기는 하지 않음 — 부하로 생략. (6) 430차 (1)~(5) 그대로 — 여는 중 진행 글 알림 칸 밖, 큰 로컬 도면 「취소」 없음, 휴대폰 카드 새 마디,
  실기와 429·428차·그 앞 차수 보고 둔 것
- [x] 일관된 식별 감사(432차 — WCAG 3.2.4: 같은 일이 나오는 자리(빠른 막대·제목 막대·상태 막대·도면 탭·시작 화면·리본·앱 메뉴·오른쪽 누름 셋·휴대폰 단추 줄·더 보기)의 이름·그림·키 안내·번역 —
  리본 「범위」 → 「전체 보기」, 빠른 막대 「다시 실행」 → 「명령 복구」·「PDF로 인쇄」 → 「플롯」, 오른쪽 누름 「좌표 확인」 → 「점 좌표 (ID)」·「빠른 선택...」 → 「신속 선택」, 익스프레스 「중복 삭제」·「블록 대체」,
  그림 탭 「+」 → open·리본 VPMAX → viewport, 「Shift+Ctrl+L」 → 「Ctrl+Shift+L」, 사전 값 번역 갈림 여섯; tests/app/consistent432.test.ts)
- [x] CI: main 배포 단계 시간 감사(432차 — 임계 경로 79~109초(가운데 94초): 실제 사이트 확인 29%·빌드 25%·build 준비 12%; 병합 바로 뒤 PR 연결을 못 찾은 시험 조각이 시험을 다 돌려
  올리기가 18초 늦던 것 → 판정 셸이 3초 뒤 두 번까지 다시 묻기(판정 조건 그대로))
- [ ] 432차에 보고 둔 것 — (1) 보이는 이름이 있는 리본·메뉴 단추가 빠른 막대·상태 막대 그림을 다른 일에 쓴다(save: 내보내기·블록 쓰기·다른 이름으로 저장, open: 복구·참조 열기·스크립트,
  undo·redo: 도면층 이전·속성 동기화 등, props: 도면 특성, viewport: 뷰포트 명령) — 이름이 일을 가름; 초점이동과 이동은 같은 SVG — 새 그림은 사용자 결정 거리. (2) 아이콘만 있는
  제목 막대 휴대폰 보기(eye)·테마(sun — 어두운 테마)가 도면층 팔레트 켜짐·동결 해제 그림과 같다(관례 그림끼리 — 결정 거리). (3) 앱 메뉴 「새로 만들기」 ↔ 빠른 막대 「새 도면」(「새」 같음 — 둠),
  리본 「ID 점」(AutoCAD 낱말 — 둠), 쓰이지 않게 된 열쇠 「다시 실행 (Ctrl+Y)」·「PDF로 인쇄 (Ctrl+P)」(i18n-start320이 값을 단언 — 둠). (4) de 「복사 선택」 Wählen Sie Kopieren 말투(낱말은 같음).
  (5) 실제 음성 조작으로 같은 일 이름 부르기는 하지 않음 — 부하로 생략. (6) 431차 (1)~(6) 그대로 — 영역 밖 막대들, F6 없음, 링크 주소 `#` 가운데 단추, doctransfer129 거리,
  실기와 430·429·428차·그 앞 차수 보고 둔 것
- [x] 화면 방향 감사(433차 — WCAG 1.3.4: 매니페스트·viewport·src 방향 잠금 0, 「돌리세요」 안내 0, 방향 질의 0(낮은 창 질의는 줄이기만), 휴대폰 두 방향 같은 보기 모드 판단·태블릿 두 방향 같은 배치;
  CSS 규칙으로 센 휴대폰 가로 캔버스 164~263px·명령행 위 94~164px — 가로로 눕힌 작은 휴대폰(폭 760 밑·높이 480 밑)의 아래 팔레트 시트가 작업 영역 비율이라 목록 0~40px(세로에서 고른 1/4로 돌리면 0)
  → 그 창에서 시트 최소 높이 = 손잡이 + 머리 + 목록 96px(CSS만, 작업 영역을 넘지 않음); tests/app/orientation433.test.ts)
- [x] CI: 시험 준비 오버헤드 감사(433차 — 최근 PR 셋 조각 21의 tests 밖 몫 61.6%(import 42%·transform 14%·environment 4%·setup 1%; NC 34%의 두 배 가까이 — 파일마다 앱 모듈을 isolate로 새로 가져옴);
  15% 넘게 줄일 꼴은 isolate false뿐(결정 거리) → 견줌 건너뜀·바꿈 0)
- [ ] 433차에 보고 둔 것 — (1) 낮고 좁은 창에서는 시트 세 크기(1/4·1/2·4/5)가 대개 최소 높이 151px로 모여, 시트를 연 동안 편집 화면 명령행(z 4 — 시트 z 5 밑)이 가려진다(초점이 들면 z 7로 위,
  닫으면 보임 — 작업 영역 164px에 둘이 다 들어갈 자리가 없음; 고르기 전에도 1/2부터 입력 줄 일부가 가려졌다). (2) 아이폰 가로 홈 표시줄(안전 영역 21px)은 상태 막대·배치 탭이 받아 작업 영역이 그만큼 준다(177~242px — 셈 밖으로 둠).
  (3) `experimental.fsModuleCache`(vitest 4.1 실험)와 CI 캐시로 transform 몫 약 5~7초/조각(8~10%) — 실험 기능·캐시 열쇠 관리가 들어 둠; isolate false는 사용자 결정 거리.
  (4) 실제 휴대폰·태블릿을 가로로 두고 도면 열기·명령·팔레트는 하지 않음 — 부하로 생략. (5) 432차 (1)~(6) 그대로 — 관례 그림 겹침·eye/sun(결정 거리), 「새로 만들기」·「ID 점」, de 「복사 선택」,
  실기와 431·430·429·428차·그 앞 차수 보고 둔 것
- [x] 글 아닌 내용 대체 감사(434차 — WCAG 1.1.1: 아이콘 SVG 틀·도면층 필터·주석 축척 틀은 숨김, 도면층 그림 단추·상태 막대·색 견본·썸네일은 이름·옆 글 — 지킴;
  도면 캔버스(이름·역할 없음 → role=img 「도면」 + 지금 도면 탭·배치 탭 글 설명, 연 도면 없으면 숨김)·덧그림 캔버스(숨김)·여러 줄 편집 도구 그림 열둘(숨김)·
  INSERT·치수 스타일 둘·문자 스타일 미리보기(role=img 「미리보기」)·CAD 표준 ▲▼(aria-label)·문자 스타일 주석 표지 ▲(role=img 「주석」) — aria·role·id만, 새 원문 0; tests/app/nontext434.test.ts)
- [x] CI: 작업 끝 정리 단계 시간 감사(434차 — 최근 PR 다섯씩 가장 늦은 작업 끝 몫 3~4초 = Post 0.4~0.5초 + 워크플로 밖 러너 마무리 2~3초; PR은 npm 캐시를 저장하지 않음(primary key 맞음)·
  main도 같은 열쇠로 받기만 — 5초 문턱 밑 → 바꿈 0)
- [ ] 434차에 보고 둔 것 — (1) 특성 팔레트·리본 색 단추(.prop-color·.rprop-color)는 aria-label 「색」이 안의 색 이름 글(값)을 가려 화면 낭독기가 지금 색을 듣지 못한다
  (353차 VALUE_BUTTONS 판정 — 1.1.1은 옆 글로 지킴, 값 노출(4.1.2)은 사용자 결정 거리). (2) 메뉴 항목 켜짐 표시 「✓」(kbd·글 앞)는 menuitemcheckbox·aria-checked가 아니다(4.1.2 — 글자 이름 「check mark」로 둠).
  (3) 도면 캔버스 설명은 도면 탭·배치 탭 글까지 — 도면 내용(객체)은 LIST·특성 팔레트·명령행 글로. (4) 실제 화면 낭독기로 견본·그림 단추·캔버스 듣기는 하지 않음 — 부하로 생략.
  (5) 433차 (1)~(5) 그대로 — 낮고 좁은 창 시트·명령행 겹침, 아이폰 가로 안전 영역, fsModuleCache·isolate false(결정 거리), 실기와 432·431·430·429·428차·그 앞 차수 보고 둔 것
- [x] 링크 목적 감사(435차 — WCAG 2.4.4: 앱 링크 15자리 — 건너뛰기·제목 막대·시작 화면 끝 줄·안내·정보 상자·WebGL 없음 쪽·도면 하이퍼링크는 글·둘레 글로 가는 곳을 말함, 같은 글·다른 곳 0,
  새 창은 모두 noopener, 다섯 언어 지킴; 내려받기 링크(export.ts download — 모든 저장·내보내기)가 누른 뒤 1초 동안 이름 없는 링크로 남던 것 → hidden(보이는 화면 그대로); tests/app/linkpurpose435.test.ts)
- [x] CI: 실행 경고 주석 감사(435차 — 최근 성공 실행 셋씩(PR mobile-validation·seo-check, main deploy) 작업 60개 annotations 0; action 다섯 모두 workflow-node24-400 표 안·낡은 명령 0 → 바꿈 0)
- [ ] 435차에 보고 둔 것 — (1) 새 창 링크에 「(새 창)」 예고가 없다(3.2.5 AAA — 늘 새 창 넷·설치 앱 창 여섯·도면 하이퍼링크 새 탭; 새 원문이 들어 사용자 결정 거리).
  (2) 시작 화면 끝 줄 「GitHub」는 둘레 글로 목적을 안다(2.4.4) — 글만으로(2.4.9 AAA)는 약함. (3) 건너뛰기 링크 가운데 단추 누름은 번역층이 `#`을 앱 주소로 바꿔 새 탭에 앱이 열린다(431차 보고 그대로).
  (4) 실제 화면 낭독기 링크 목록으로 훑기는 하지 않음 — 부하로 생략. (5) 434차 (1)~(5) 그대로 — 색 단추 값 노출·메뉴 ✓ aria-checked(4.1.2), 도면 캔버스 설명 범위, 실기와 433·432·431차·그 앞 차수 보고 둔 것
- [x] 동시 입력 방식 감사(436차 — WCAG 2.5.6 + 2.1.1: 손가락 판정은 styles.css 넷·mobileview.ts isCoarse·onCoarseChange(accept·처음 보기 모드)뿐, 판정 CSS가 숨기는 것은 안내 글뿐,
  손가락·마우스는 사건마다(pointerType) — 손가락 판정 + 마우스·마우스 판정 + 손가락·손가락 판정 + 키보드 모두 막힌 길 0, 보기 모드는 연필 단추로 나감;
  눈 단추에 초점이 있는데 마우스·키보드를 붙여 손가락 기기가 아니게 되거나 연필·눈 단추를 키보드로 눌러 그 단추가 숨으면 초점이 문서로 빠지던 것 → 짝 단추·본문 첫 칸으로(ui/shell.ts modeRefocus — 새 듣개 0·새 원문 0);
  tests/app/concurrent436.test.ts)
- [x] CI: 실패 이력·불안정 시험 감사(436차 — 최근 실패 mobile-validation 12·seo-check 7·deploy 15(400 실행 가운데 52, 11-26~27): 시험 끝 뒤 동적 가져오기 15·단언 6·수정일 6·형 오류 4·시험 시간 1·휴대폰 검사 시간 2;
  다시 돌려 통과한 불안정 0, deploy viewonly 불안정은 CI 2차 #362·공용 규칙 5번 뒤 재발 0(424·432차 뒤도 0) → 바꿈 0)
- [ ] 436차에 보고 둔 것 — (1) 손가락 판정 + 마우스면 시작 화면 「끌어다 놓으십시오」 안내 글만 숨는다(끌어 놓기는 됨 — 안내 글을 판정과 상관없이 둘지 사용자 결정 거리).
  (2) 선택 순환 메뉴(SELECTIONCYCLING 2)의 객체 강조는 마우스 올림에만 — 키보드 화살표 초점·손가락에는 강조가 없다(고르기는 항목 글로 됨). (3) iOS Safari는 길게 눌러 contextmenu를 보내지 않아
  (751차 덧말: 도면 위는 앱이 길게 누르기로 메뉴를 엶 — 도면층 줄은 그대로)
  도면층 줄의 「그룹 필터에 추가」 바로 가기 메뉴·끌어 놓기에 아이폰 손가락이 닿는 다른 길은 보지 않았다(판정과 상관없는 기기 몫 — 이번 셈 밖). (4) 판정이 바뀌기 전에 브라우저가 먼저 초점을 바로잡으면(눈 단추가 이미 숨음) 되찾지 못한다.
  (5) 실제 태블릿 + 트랙패드·터치 노트북에서 끌기·휠·오른쪽 누름·명령행은 하지 않음 — 부하로 생략. (6) 435차 (1)~(5) 그대로 — 새 창 예고(결정 거리)·「GitHub」 글만 목적(2.4.9)·건너뛰기 가운데 단추 누름, 실기와 434·433·432차·그 앞 차수 보고 둔 것
- [x] 초점 표시·UI 경계 대비 감사(437차 — WCAG 1.4.11: 초점 고리 32·켬 표시·그림 단추 14·도면 표지 넷을 두 테마 × 보통·대비 높이기에서 정적 셈, 전역 고리 2px 3.26~4.91:1;
  밝은 테마 고른 도면 탭 ✕ 아이콘 1.03:1 → 탭 글 색, 탭 ✕ 초점 고리가 칸 opacity로 2.70·2.86:1 → 초점이면 진하게, 밝은 테마 어두운 판(고른 탭·참조 편집 막대) 안 고리 2.03~2.85:1 → 칸 글 색,
  도면층 표 고르기 칸 초점이 흐린 테두리뿐 1.09~1.51:1 → 강조 테두리, 스냅 표지 흰 바탕 2.01:1 → #1ca35a 3.26:1(어두움 4.56); 새 듣개 0·새 원문 0; tests/app/uicontrast437.test.ts)
- [x] CI: 시간 추세 감사(437차 — 최근 성공 PR 스물: 휴대폰 검사·시험 벽시계 89.6 → 94.6초·seo 42.8 → 40.0초, 가장 늦은 조각은 실행마다 다름(러너 몫)·기울기 14~18초 그대로,
  무게표 밖 새 시험 아홉(2초 밑 — CI 합 약 12초)이 조각마다 약 3초 → 바꿈 0)
- [ ] 437차에 보고 둔 것 — (1) 메뉴 항목 안쪽 초점 고리는 바깥 메뉴 바탕 3.98:1이나 안쪽 올림 바탕 2.43:1(어두운 테마), 밝은 테마 명령행 초점 테두리·글 편집기 상자 윤곽은 도면 쪽 1.97:1
  (판 쪽 2.97~5.03:1) — 한쪽만 3:1(359차 판정 꼴). (2) 1px 테두리·윤곽 초점 칸 일곱(찾기·대화 상자 값·특성 값·도면층 표 고르기·명령행·글 편집기 상자)은 2.4.13 AAA(2px) 밑 —
  2px로 하면 칸 크기·글 자리가 바뀌어 사용자 결정 거리. (3) 배치(종이 공간) 덧그림은 흰 용지 위에서도 어두운 바탕용 옅은 색(view.ts 덧그림 판정 — 추적선 약 1.7:1·올림 흰 획·UCS 아이콘) —
  판정 한 줄을 바꾸면 격자·UCS·올림·미리보기·추적 색이 함께 바뀌어 사용자 결정 거리. 핫 그립은 배치 용지 밖 회색 위 2.62:1, 올림 그립은 흰 위 2.42:1(올림 표시), 끌기 창 고르기 사각형은 흰 위 1.8~2.8:1(끌기 중 표시).
  (4) 언어 메뉴 고리는 시스템 고르기 색(Highlight — site-kit 메뉴, 정적 셈 불가). (5) 상태 막대 켬/끔은 아이콘 색(강조 ↔ 글 색 2.60:1 어두운)과 틴트로만 갈림 — 결정 거리 ① 갈래.
  (6) 실제 화면에서 초점 고리·켬 표시·대비 높이기·강제 색은 하지 않음 — 부하로 생략. (7) 436차 (1)~(6) 그대로 — 시작 화면 끌어 놓기 안내 글·선택 순환 강조·iOS 길게 누름·판정 전 초점, 실기와 435·434·433차·그 앞 차수 보고 둔 것
- [x] 약어·전문 용어 풀이 감사(438차 — WCAG 3.1.4·3.1.3 AAA 판단 거리: 약어 39(지킴 27·풀이 없음 2·판단 거리 10)·용어 9, 상태 막대 켬/끔은 그림 단추 + 우리말 이름이라 약어 이름 0;
  특성 팔레트·리본 고르기 상자·색 고르기 창에 보이는 ByLayer·ByBlock의 풀이가 화면 어디에도 없던 것 → 칸 설명 「도면층 설정을 따름」·「블록 참조 설정을 따름」(새 원문 둘·사전 넷, 새 듣개 0);
  tests/app/abbr438.test.ts)
- [x] CI: 필수 검사 설정 감사(438차 — main 보호 규칙 404·규칙 묶음 []·main 규칙 [] → 필수 검사 0, 지금 PR 검사 10은 모두 필수 밖, 조각 결과를 모으는 작업 없음 → 설정은 바꾸지 않음(사용자 몫))
- [ ] 438차에 보고 둔 것 — (1) 필수 검사 0 — 둔다면 browser-check·validate·validate-mobile과 시험 조각을 모으는 작업 하나(조각 이름 test (n/7)을 필수로 두면 조각 수를 바꿀 때마다 설정을 고침) — 사용자 결정 거리.
  (2) 풀이 없는 약어 판단 거리: 첫 화면 AutoCAD 판 이름(R2.6·R12·R2000·R2018)·정적 안내 「AI·CAD/CAM 개발자」·정보 창 「ODA 공개 명세」(정적 글·정보 창 문단 열쇠가 바뀜), ACI(도면층 변환·치수 스타일·
  플롯 스타일 바꾸기·도면층 필터 창 넷 — 새 원문이 한도 셋을 넘음), CSV·DWT·JPEG(형식 이름), 2D·3D(흔한 꼴), 명령행 「임시 OTRACK 점 지정:」(AutoCAD 안내 글 — 둘레 「임시 추적점」).
  (3) 전문 용어 블록·선종류 축척·주석 축척·배치(종이 공간)는 낱말만(3.1.3 AAA) — 도움말(F1) 창에 낱말 풀이 표를 둘지 사용자 결정 거리. (4) 리본 색 단추(이미 칸 설명이 있음)·리본 「ByLayer로」 단추는
  둘레 풀이(색 고르기 창·옆 고르기 상자). (5) CAD를 처음 쓰는 사람·화면 낭독기로 약어 풀이가 닿는지 실제 확인은 하지 않음 — 부하로 생략. (6) 437차 (1)~(7) 그대로 — 메뉴 안쪽 고리·1px 초점 칸(2.4.13)·
  배치 덧그림 색·언어 메뉴 고리·상태 막대 켬/끔 색, 실기와 436·435·434차·그 앞 차수 보고 둔 것
- [x] 끼어듦 감사(439차 — WCAG 2.2.4 AAA 판단 거리: 알림 자리 22(polite 알림 칸 넷·role=status 넷·alert는 모두 실패·거절 글·assertive 0), 여는 동안 진척·명령행 입력·화면 이동에 알림 칸 바뀜 0,
  엔진 워커 열기·새 판·되돌리기·다시 그리기가 옮기는 초점 0; 최근 문서 ✕가 저장소 지우기 끝에 늘 다음 줄로 초점을 옮겨 그사이 옮긴 초점·마우스로 누른 ✕(Safari)의 다른 칸 초점을 빼앗던 것 →
  ✕ 초점이 빠졌을 때만(ui/shell.ts refocusStuck — 새 듣개 0·새 원문 0); tests/app/interrupt439.test.ts)
- [x] CI: 산출물 올리기 감사(439차 — upload-artifact 셋 모두 받아 쓰는 곳 0, 성공 때도 올리는 content-history(537개)·mobile-validation(528개 약 760 MB)이 기본 90일로 쌓임 → retention-days 7만,
  올리기 단계 1~2초는 임계 경로 밖, 지난 산출물은 지우지 않음)
- [ ] 439차에 보고 둔 것 — (1) 명령행 기록·알림을 끄거나 미루는 설정이 없다(2.2.4 AAA — 새 설정·원문이 들어 사용자 결정 거리). (2) 여는 동안 시작한 명령은 열기가 끝나면 새 도면으로 바뀌며
  조용히 그만둔다(activate의 cancel — 401차 갈래, 동작이 크게 바뀌어 둠). (3) 초점이 시작 화면·탭 줄 「+」·덮개 「취소」에 있으면 열기 끝에 그 칸이 사라져 본문(= 도면 키 받기)으로 간다(지금 길 그대로).
  (4) 쌓인 산출물 1,065개(약 760 MB)는 기본 보관대로 만료 — 지우기는 사용자 결정 거리. (5) 화면 낭독기로 열기·끌기할 때 말하기가 끼어드는지 실제 확인은 하지 않음 — 부하로 생략.
  (6) 438차 (1)~(6) 그대로 — 필수 검사 0·풀이 없는 약어 판단 거리·전문 용어 낱말 풀이 표, 실기와 437·436·435차·그 앞 차수 보고 둔 것
- [x] 일관된 차례 감사(440차 — WCAG 3.2.3: 묶음 15 × 상태(시작·도면·명령 중·고름·오류 알림·보기 모드·블록 편집기·배치) × 폭 다섯 × 언어 다섯, 남은 항목 차례가 바뀐 곳 0·소스 CSS order·reverse 0;
  휴대폰 더 보기의 확대·축소·초점이동이 리본 「탐색」 차례(초점이동·확대·축소)와 달랐던 것 → 배열 차례 맞춤(ui/mobileview.ts), 휴대폰 가로 측정 결과 띠의 다시 재기·✕가 칸 자리로
  보이는 차례와 Tab 차례가 갈렸던 것 → 칸 번호 맞바꿈(styles.css); 새 원문 0·새 듣개 0·크기 0; tests/app/navorder440.test.ts)
- [x] CI: 동시 실행 그룹 감사(440차 — 그룹 셋(pages·PR 번호 둘) 모두 취소 true, 최근 취소 배포 24(잇단 밀기)·휴대폰 검사 6(같은 PR 새 커밋)·SEO 0, 작업 시간 제한으로 끊긴 실행 0,
  배포는 한 번 밀기라 반쯤 된 배포 없음, PR 그룹은 pull_request만이라 빈 번호 겹침 없음 → 워크플로 바꿈 없음, 그룹 표를 시험으로 고정)
- [ ] 440차에 보고 둔 것 — (1) 휴대폰 단추 줄·더 보기와 리본의 패널을 건너는 차례(단추 줄은 전체 보기가 맨 앞 — 할 일 차례)는 다시 짜면 휴대폰 화면 전체가 바뀌어 사용자 결정 거리.
  (2) PR 쪽 「Note a failed main deploy」는 cancelled를 세지 않아 작업 끊기(timeout-minutes)로 끝난 배포가 묻힐 수 있다 — 지난 24건에 0이라 그대로. (3) 더 보기 단추 이름 「…·확대·축소·초점이동」은
  메뉴 차례(초점이동·확대·축소)와 낱말 차례가 다르다(설명 글 — 바꾸면 새 원문·사전 넷). (4) 실제 휴대폰·태블릿에서 막대 차례가 같은지 확인은 하지 않음 — 부하로 생략.
  (5) 439차 (1)~(6) 그대로 — 기록·알림 끄기 설정·여는 동안 시작한 명령·열기 끝 초점·쌓인 산출물 지우기, 실기와 438·437·436차·그 앞 차수 보고 둔 것
- [x] 긴 글 읽기 꼴 감사(441차 — WCAG 1.4.8 AAA: 글 덩이 23, 넓은 화면 1920px 줄 길이 40em 넘음 15·60em 넘음 8; 안내 문단·시작 화면 소개·열기 오류 안내·시작 화면 꼬리(63~77em)와
  시스템 변수 창 안내 둘(60.8em)을 그 칸만 max-width 40em(styles.css 넷·sysvars.ts 인라인 둘 — 새 원문 0·새 듣개 0); 줄 높이 1.3 밑 0·justify 0·nowrap 0; tests/app/readable441.test.ts — 정적 셈)
- [x] CI: 시간 제한 끊김 드러내기 감사(441차 — 시간 제한은 최근 성공 최댓값의 8.0~150배(빠듯함 0), 취소 30건 가운데 시간 제한 끊김 0; 작업 끊기로 cancelled가 된 main 배포가
  PR 쪽 경고에 묻히던 것 → 「Note a failed main deploy」에 cancelled 갈래(그때만 작업 목록 한 번 더 — 제한에 30초 안으로 닿은 사이트 작업이면 경고·요약 한 줄), 제한 값은 시험이 deploy.yml과 견줌)
- [ ] 441차에 보고 둔 것 — (1) 명령행 기록 61.8em(명령행 760px)·보기 모드 카드(손가락 1920px 화면 113~131em)는 모든 화면에 뜨는 공용 칸이라 사용자 결정 거리.
  (2) 줄 김 판단 10(첫 화면 소개 52.0·플롯 안내 57.5·오류 본문 46.7·대화 상자 기본 40.8·특성 팔레트를 넓힌 때 42.1em 등)·여러 줄 글 줄 높이 1.4·1.35(일곱 자리 — 앱 기본 줄 간격 1.5는 이미 결정 거리)·
  문단 틈 1.5배 밑 다섯은 판단만. (3) 배포 실행 자신의 작업 요약에는 시간 제한 끊김이 남지 않는다(끊긴 작업 안 요약 단계가 돌지 못함 — 다음 PR 검사 경고로만). (4) 난독·저시력 사용자가 도움말·명령 안내를
  읽기 쉬운지 실제 확인은 하지 않음 — 부하로 생략. (5) 440차 (1)~(5) 그대로 — 패널을 건너는 휴대폰 차례·더 보기 이름 낱말 차례, 실기와 439·438차·그 앞 차수 보고 둔 것
  (440차 (2) cancelled 묻힘은 441차가 고침)
- [x] 위치 알림 감사(442차 — WCAG 2.4.8 AAA: 위치 자리 15(창 제목·도면 탭·배치 탭·리본·팔레트 탭·블록 편집기 줄·상태 막대 공간 글·참조 편집 띠·명령 기록·물음·상태 단추·
  보기 모드 단추·제목 막대·캔버스 설명) 모두 보조 기술에 닿음; 블록 안 블록을 참조 편집하는 동안 바깥 참조가 화면 어디에도 없던 것 → 띠 이름 칸이 「A > B」(refedit.ts refEditPath —
  새 원문 0·새 듣개 0·새 칸 0); 블록 편집기는 겹치지 않고 뷰포트 안은 상태 막대에 보임; tests/app/location442.test.ts — 실제 앱)
- [x] CI: Node 판 맞춤 감사(442차 — 워크플로 setup-node 일곱 모두 22·로컬 24, 도구 요구 판(vite >=22.12·pdfjs-dist >=22.13 등)은 CI 22가 넘음, Node 23·24 전용 쓰임 0·판 차이 실패 0;
  판을 뿌리 .nvmrc(22) 하나에서 읽게 일곱 자리를 node-version-file: .nvmrc로(NC 320차 꼴 — 판은 그대로, engines는 넣지 않음), 시험이 checkout 뒤인지·.nvmrc 값을 견줌)
- [ ] 442차에 보고 둔 것 — (1) 블록 편집기·배치에 들어가도 창 제목은 파일 이름 그대로(2.4.2는 쪽 주제 — 바꾸면 새 원문)·물음 줄에는 명령 이름이 없음(기록 「명령: X」에만)·
  상태 막대 공간 글은 바뀔 때 알리지 않음·긴 참조 편집 깊이는 띠 240px에서 말줄임 — 판단만. (2) 휴대폰 보기 모드는 상태 막대를 숨겨 뷰포트 안(MSPACE)이면 글로 보이는 곳이 없다(테두리만) — 판단 거리.
  (3) @types/node 26 ↔ Node 22 판 줄 맞추기는 이미 사용자 결정 거리. (4) 화면 낭독기로 블록 편집기·배치 안 위치가 들리는지 실제 확인은 하지 않음 — 부하로 생략.
  (5) 끝 묶음에서 i18n-relabel341이 환경이 닫힌 뒤 jsdom 관찰자 알림으로 「document is not defined」를 stderr에 남긴다(실패 아님 — 바꾸지 않은 자리, dom.ts 관찰자).
  (6) 441차 (1)~(5) 그대로 — 명령행 기록·보기 카드 줄 길이 결정 거리, 줄 김·줄 높이·문단 틈 판단, 배포 실행 자신의 요약, 실기와 440·439차·그 앞 차수 보고 둔 것
- [x] 시간 지나 잃는 자료 감사(443차 — WCAG 2.2.6 AAA: 자료 자리 8(IndexedDB 셋 — 최근 문서·자동 저장본·SHX 글꼴, localStorage 두 갈래 — 설정·사용자가 만든 것, sessionStorage 둘·Cache Storage — 셈 밖),
  persist 부름 0; 브라우저가 사이트 자료를 지우면 최근 문서가 까닭 없이 사라지던 것 → 카드 안내 아래 문단 하나(shell.ts — 새 원문 1·사전 넷·새 듣개 0·CSS 0); tests/app/expiry443.test.ts — 실제 앱)
- [x] CI: 실패 진단 요약 감사(443차 — 요약 쓰는 단계 10·cancelled() 요약 0, 최근 실패 다섯 모두 시험 실패라 주석에 파일·까닭이 남음; 끊긴 시험 조각은 요약이 러너 CPU 줄뿐이던 것 →
  mobile-validation.yml test 맨 끝 if: cancelled() 단계(걸린 초·제한·끊긴 단계 한 줄 — 그 작업만 actions: read, 성공·실패 실행 0초), 제한·이름은 시험이 작업 값과 견줌)
- [ ] 443차에 보고 둔 것 — (1) 기억한 설정·SHX 글꼴이 지워지면 기본값·대체 글꼴 안내로 보이고, 사용자가 만든 별칭·명명된 필터·펜 표·플롯 스탬프 등은 「이 브라우저에만」 안내뿐(지워질 수 있는 때 없음 —
  안내 자리 넷, 새 원문 한도 밖) — 판단 거리. (2) 되돌리기 알림 10초에 남은 시간 글이 없다(멈춤은 있음) — 판단 거리. (3) 「최근 문서 기억」 누를 칸에서만 persist()는 사용자 결정 거리(이미 올림).
  (4) validate-mobile·browser-check가 작업 시간 제한으로 끊기면 실패 때 진단 단계가 돌지 않아 요약이 비는 것은 그대로(단계 제한이 먼저 걸려 failure로 끝나는 길이 대부분) — 다음 거리.
  (5) Safari에서 7일 뒤 최근 문서·iOS 설치 앱 실제 확인은 하지 않음 — 부하로 생략. (6) 442차 (1)~(6) 그대로 — 창 제목·물음 줄 명령 이름·보기 모드 공간 글·@types/node 판, 실기와 441·440차·그 앞 차수 보고 둔 것
  (705차 덧말: (2) **풀림(705차 — 남은 시간 글 대신 알림을 24시간으로: WCAG 2.2.1 「20 Hour Exception」, 리드 결정 12-11 앱 공통 — STEP 503차 꼴; 위 705차 줄)**)
- [x] 문맥 도움말 감사(444차 — WCAG 3.3.5 AAA: 칸 갈래 11(특성 팔레트 70칸·빠른 특성·시스템 변수 창·명령행 물음·옵션·플롯·도면층 표·리본 고르기 상자·찾기 칸·치수 스타일 62칸),
  넘는 값을 오류 없이 다른 값으로 바꾸는 칸 가운데 도움이 화면 어디에도 없던 것 하나 — 타원 「반지름 비율」(단축÷장축·0~1, 10은 1로) → 특성 팔레트 칸 밑 도움 줄·칸 설명, 빠른 특성 title
  (propedit.ts Field hint — 새 원문 1·사전 넷·CSS 0·새 듣개 0); tests/app/help444.test.ts — 칸마다 −1·0·10을 넣어 바꾸는 칸을 가름, 실제 팔레트·빠른 특성)
- [x] CI: 워크플로 셸 문법 미리 검사(444차 — run: 블록 49(deploy 17·mobile-validation 29·seo-check 3, 모두 기본 bash·`${{ }}` 든 2)와 .github/korean-glyphs.sh, 문법 오류 0·bash 4+ 꼴 0;
  tests/workflow-shell444.test.ts가 줄 단위로 뽑아 bash -n·sh -n — 모르는 꼴·셸은 어김, 뽑은 수 = 키 줄 수, 짝 어긋난 견본이 잡히는지)
- [ ] 444차에 보고 둔 것 — (1) 0보다 커야 하는 특성 칸 15의 범위가 넣은 뒤 명령행에만·전역 폭·연결선 거리(0 밑 0)·블록 축척 0(지금 값)은 이름으로 드러남·시스템 변수 창 범위는 틀린 값 뒤 문구이고
  설명 줄이 값 칸 설명으로 잇지 않음·옵션 창 저장 간격·길게 누르는 시간은 단위만·도면층 필터 정의 칸 title은 마우스만·치수 스타일 색 칸 셋의 ACI 풀이가 선 탭 첫 칸에만·placeholder만 칸 넷 — 판단 거리.
  (2) CHPROP 투명도 물음에 범위가 없고 0~90 밖은 오류 없이 끝 값 — 물음에 범위 보이기·넘는 값 거절은 사용자 결정 거리(물음 원문·조각 열쇠·동작이 엮임)(714차 덧말: 넘는 값은 -LAYER처럼 거절하고 범위를 알림 — 풀림; 물음 글은 그대로). (3) `nohup sh -c '…'` 안 글은
  바깥 블록 bash -n이 따옴표 짝만 본다(뽑으려면 셸 따옴표 풀기). (4) CAD를 처음 쓰는 사람이 특성·시스템 변수 칸에 넣을 값을 아는지 실제 확인은 하지 않음 — 부하로 생략.
  (5) 443차 (1)~(6) 그대로 — 사용자가 만든 것 안내·되돌리기 남은 시간·persist() 누를 칸·validate-mobile·browser-check 끊김 요약, 실기와 442·441차·그 앞 차수 보고 둔 것
- [x] 입력 칸 꼴 감사(445차 — WCAG 1.3.5 AA: 자판 칸 53자리(공용 함수 단위)·자판 없는 칸 56; 사용자 정보 칸 1 — 플롯 스탬프 로그인 이름에 autocomplete="username"(form 칸 정의 선택 속성);
  명령행·form 글·숫자·찾기·대치 autocorrect off(첫 글자 대문자는 393차), 관리 창 textIn·익스프레스 textInput·도면층 탭 찾기·제자리 이름·치수 스타일 머리말·꼬리말·필드 날짜 형식
  autocapitalize·autocorrect off, 색 고르기 색인 번호 inputmode numeric — 속성 19·파일 10, type 바꿈 0·새 원문 0·새 듣개 0; tests/app/inputs445.test.ts — 실제 칸·1.3.5 훑기·소스 표)
- [x] CI: 실패 주석 한도 감사(445차 — 보고기 vitest 기본(default + github-actions)·작업 요약에는 셈만; 지난 실패 30실행의 작업 주석 최다 2 — 한 단계 error 10 넘은 실행 0
  → 단계 더함 0, 고칠 꼴 셋은 420차 시험 출력 가드를 뒤집거나 시험 이름이 없어 표·판단만)
- [ ] 445차에 보고 둔 것 — (1) 창마다 따로 만든 이름·거르개 칸 13자리(도면층 필터 이름·와일드카드 열·도면층 찾기, 도면층 변환·걷기 거르개, 객체 도면층 복사 대상, 블록 팔레트 거르개,
  매개변수 이름·식)에 자동 대문자·자동 고침이 남음 — 같은 꼴을 공용 함수(textIn 꼴)로 모으며, 판단 거리. (2) 창마다 따로 만든 양수 칸 decimal 없음(LTSCALE·CELTSCALE·표 스타일 여백·높이·
  여러 줄 스타일 각도·배치 마법사 행·열·간격·공차 값 — 같은 칸 함수가 글·음수와 함께) — 판단 거리. (3) 특성 팔레트 갈래 글 칸(문자 내용·속성 태그) 자동 고침(숫자·글이 같은 칸 길) — 판단 거리.
  (4) textIn·textInput을 끄면서 도면 특성 제목·주제·작성자·키워드·속성 프롬프트(사람 글)도 자동 대문자가 꺼짐(form 글 칸과 같은 꼴) — 판단 거리. (5) enterkeyhint 0·Safari 연락처 자동 채움 짐작 — 판단 거리.
  (6) 도면 특성 「작성자」 칸에 autocomplete="name"을 줄지는 사용자 결정 거리(1.3.5 밖 — 남의 이름일 수 있고 저장된 개인 이름이 공유 도면에 들어갈 길).
  (7) iOS·안드로이드 실기기에서 명령행 자동 대문자·자동 고침·숫자 칸 자판 확인은 하지 않음 — 부하로 생략. (8) 444차 (1)~(5) 그대로 — 특성·시스템 변수 칸 범위 판단 거리·CHPROP 투명도 결정 거리·
  `nohup sh -c` 안 글, 실기와 443·442차·그 앞 차수 보고 둔 것
- [x] 랜드마크 감사(446차 — WCAG 1.3.1·2.4.1 랜드마크 길·1.3.6 판단 거리: 정적 소개·앱 상태 열하나의 랜드마크를 HTML-AAM 꼴로 셈 — 모달 밖 main 하나·이름 없는 같은 역할 0·
  site-kit 동의 상자와 겹침 0·이름 네 언어 번역; 대화 상자 dialog()의 머리·바닥 줄이 role=dialog 안이라 쪽 banner·contentinfo로 나가던 것 → role=none 속성 2, 새 원문 0·새 듣개 0;
  tests/app/landmarks446.test.ts — 상태별 랜드마크 표·밖 덩이 표·스스로 확인)
- [x] CI: 빌드 재현성 감사(446차 — 앱 지문 = index.html 내용 지문(날짜 뺌)+assets js·mjs·css 이름 정렬·sha256; 산출물에 날짜·임의 값·절대 경로 0; 같은 트리 두 빌드 dist 267파일
  다른 것 0; 배포 main과 로컬 빌드의 자산 이름 14·서비스 워커 판 이름 둘 같음 → tests/build-repro446.test.ts 빌드 글 정적 검사. 445차 느린 실행은 같은 시각 네 워크플로가 모두 2~4배 — 러너·GitHub 몫, 바꿈 0)
- [ ] 446차에 보고 둔 것 — (1) 편집 화면의 제목 막대·리본 탭·리본·도면 탭·배치 탭·상태 막대·휴대폰 보기 단추 줄이 랜드마크 밖 — 판단 거리(2.4.1은 431차 건너뛰기 링크로 지킴, 역할이 드러난
  칸은 그 역할로 읽힘; 제목 막대 role=banner·상태 막대 role=contentinfo는 속성 하나씩으로 될 수 있으나 상태 막대가 「문서 정보」인지 뜻이 엇갈림; 리본·도면 탭·보기 단추 줄은 감싸는 요소가
  필요해 DOM 짜임 = 결정 거리 「도구 막대를 랜드마크 안으로」와 같음). (2) 1.3.6(AAA) — 편집 화면 도구 영역의 목적이 랜드마크로 드러나지 않음 — 판단 거리. (3) 글 편집기(MTEXT·TEXT)의
  글 칸·도구 막대와 비모달 창(디자인센터·블록 팔레트·리본 접힌 패널)은 body 직속이라 랜드마크 밖(dialog·toolbar·textbox 역할로 읽힘) — 판단 거리. (4) 445차 느린 실행의 단계 시간은
  GitHub API 502로 셈 밖. (5) VoiceOver 로터·NVDA D 키로 랜드마크 건너다니기 실제 확인은 하지 않음 — 부하로 생략. (6) 445차 (1)~(8) 그대로 — 이름·거르개 칸 13자리·양수 칸 decimal·
  특성 팔레트 글 칸 자동 고침·사람 글 칸 자동 대문자·enterkeyhint 판단 거리·「작성자」 autocomplete 결정 거리, 실기와 444·443차·그 앞 차수 보고 둔 것
- [x] 쉬운 말·날 오류 글 감사(447차 — WCAG 3.1.2 부분 언어·3.1.5 판단 거리: 오류 값을 잇는 자리 31파일 47줄 가운데 화면에 보이는 42 — 브라우저·엔진의 영어 예외 글이 한국어(일본어·
  중국어·독일어) 화면 글 마디 안에 lang 없이 섞임 → filetext.ts rawMark·errText·errLine + ui/dom.ts showText(lang="en" translate="no" 마디) + fileguard.ts 줄 통째 번역, 날 글만 홀로 6줄은
  있는 원문 「오류: {0}」; 새 원문 0·새 듣개 0; tests/app/plain447.test.ts — 글 자리 표·보여 주는 칸·다섯 언어 실제 명령행·독일어 알림/상자)
- [x] CI: 시험 환경 맞춤 감사(447차 — 워크플로·vite 설정에 TZ·LANG·test.env 0(러너 UTC·C.UTF-8, 로컬 KST·LANG 빔); 날짜·지역 API를 쓰는 시험 23파일을 두 환경으로 한 번씩 — 결과 같음 →
  고친 시험 0·test.env 안 둠, 시험 파일 표와 판정을 plain447 바)에 고정)
- [ ] 447차에 보고 둔 것 — (1) 다음 할 일이 없는 명령 실패 기록 줄(「…하지 못했습니다: {날 글}」 — 28줄 대부분) — 판단 거리(새 원문 필요 — 결정 거리 「오류 글에 다음 할 일 안내 원문」과 같음).
  (2) 풀이 없는 기술 낱말(주소 받기 「HTTP 404」·WebGL2·PURGE·RECOVER) — 판단 거리. (3) 한글이 든 날 글(영어 예외 글 + 한국어 파일 이름)은 lang 마디로 나누지 않음,
  매개변수 관리자 값 칸 풍선 글(title — 오류 글 통째 속성)은 부분 lang을 달 수 없음 — 판단 거리. (4) 코어·엔진이 한국어 글 안에 끼운 영어 조각(그 글을 앱이 받아 보임)은 셈 밖으로 둠.
  (5) 영어가 아닌 화면에서 열기 실패·LISP 오류를 화면 낭독기로 듣는 실제 확인은 하지 않음 — 부하로 생략. (6) 446차 (1)~(6) 그대로 — 편집 화면 도구 영역 랜드마크 밖·1.3.6·글 편집기와
  비모달 창 랜드마크 밖 판단 거리, 「도구 막대를 랜드마크 안으로」 결정 거리, 실기와 445·444차·그 앞 차수 보고 둔 것
- [x] id 참조 무결성 감사(448차 — WCAG 4.1.2·1.3.1: src/app·editor.ts 가리키는 자리 39·16파일(labelledby 19·describedby 9·controls 4·activedescendant 1·list 6·for 0),
  실제 앱 상태 30여 개에서 같은 id·없는 id·위젯 밖 고른 칸·레이블 못 받는 for·되만들기 겹침·site-kit 겹침 모두 0 → 고칠 것 0; 숨은 대상 11은 표로;
  tests/app/idref448.test.ts — 자리 표·상태마다 ①~⑤·숨은 대상 표·site-kit 겹침·스스로 확인)
- [x] CI: 실패한 시험 조각 가르기(448차 — 지난 30일 성공 아닌 실행 9: 시험 실패 2·휴대폰 견줌 1·조각 하나만 cancelled 1·실행 전체 취소 5, 러너 없음·시간 제한 0;
  mobile-validation.yml `triage` — 조각 failure·cancelled일 때만, 작업 목록을 받아 러너 없음·러너 잃음·준비·끊김·시험·그 밖으로 가르고 요약 표, 늦게 채워지면 15초 쉬고 두 번까지 더,
  끝내 단계 0이면 경고 없이; 배포 조각에는 두지 않음; tests/triage448.test.ts — 워크플로 글·가짜 gh로 실제 bash)
- [ ] 448차에 보고 둔 것 — (1) 명령행 자동 완성 목록이 위젯 역할·고른 칸 이음(aria-activedescendant) 없이 보이는 표시만(화살표로 고른 명령이 화면 낭독기에 들리지 않음) — 판단 거리
  (combobox·listbox·option 역할과 이름 원문이 필요). (2) 별칭 편집·블록 정의 값 목록 id는 임의 6자 꼴 — 판단 거리(겹칠 일이 거의 없음). (3) 빈 물음 때 명령 입력 칸 설명이 숨은 빈 글
  (360차 보고 그대로). (4) triage 작업의 시간 제한 cancelled 판정·늦은 목록 다시 받기는 문서·NC 실측 근거 — 이 저장소 첫 실패·끊김 때 실측. PR 검사 목록에 건너뜀 한 줄이 늘어남.
  (5) VoiceOver·TalkBack으로 명령행 자동 완성·대화 상자 칸 이름·설명 실제 확인은 하지 않음 — 부하로 생략. (6) 447차 (1)~(6) 그대로 — 다음 할 일 없는 실패 기록 줄·풀이 없는 기술 낱말·
  한글 든 날 글 판단 거리, 「오류 글에 다음 할 일 안내 원문」 결정 거리, 실기와 446·445차·그 앞 차수 보고 둔 것
- [x] 겹친 비동기 일 견딤 감사(449차 — 경쟁 상태: 기다림 줄 106·33파일 가운데 사이에 다른 일을 할 수 있는 자리 28, 막는 꼴 있음 23·어김 5 →
  engine.ts 끈 워커의 늦은 오류 사건·메시지를 워커 같음 확인으로 버림(새 도면 열기 실패·오류 알림·새 워커에 닫기/다시 맞추기가 나던 것),
  PDFIMPORT·PDFATTACH·PDFLAYERS는 PDF 해석기를 기다리는 사이 그만두면 상자를 늦게 띄우지 않음, 전체 보기는 기다린 도면일 때만; 새 원문·듣개 0;
  tests/app/race449.test.ts — 정적 표·실제 앱에서 차례 뒤집기 ⑥⑦·①·③·전체 보기·④)
- [x] CI: 로그 잡음·`npm ci` 곁일 감사(449차 — npm ci 한 번마다 감사 요청 1번·감사·후원·빈 줄 10줄(PR 10번·main 2번), 앱 번들 취약점은 426차 browser-check 단계가 따로 봄 →
  9자리 `--no-audit --no-fund`; DEP0040·DEP0169는 setup-node 런타임 것이라 셈 밖; triage 준비 단계 판정은 앞부분 맞춤이라 그대로; tests/npmci449.test.ts)
- [ ] 449차에 보고 둔 것 — (1) 겹친 열기에서 마지막에 보이는 탭은 마지막에 끝난 열기(두 탭 모두 열림 — 덮지 않음) — 마지막에 시작한 열기를 보일지 판단 거리(보이는 탭 정책).
  (2) 이은 PDF가 있을 때 빠진 참조 참고 줄이 PDF 그리기 뒤에 도면 이름 없이 찍혀 그 사이 고른 다른 도면 위에 남을 수 있음 — 판단 거리(바쁨 막이 누름을 막아 좁은 조건).
  (3) site-kit 언어 메뉴가 사전을 받은 뒤 메뉴 단추로 초점을 옮김(그 사이 옮긴 초점을 가져갈 수 있음) — site-kit 몫. (4) PDF 해석기 밖의 기다림 뒤 상자를 띄우는 명령 전체(명령 체계 — 372차 셈 밖),
  공간 그리기·PDF 그리기·주소 받기 실패의 `setBusy(null)`이 그 사이 다른 열기의 바쁨 막을 걷는 것(373차 보고 그대로), 해석 워커 하나라 겹친 열기가 앞 열기의 글꼴 받기를 기다림 — 판단 거리.
  (5) `npm ci` 깃발의 효과(단계 시간 — 전 2~4초)는 다음 PR 실행에서 리드가 잰다; npm warn deprecated 셋(jsdom 22 개발 도구)은 426차 결정 거리라 둠.
  (6) 느린 망에서 도면 둘을 빠르게 이어 열기·언어 두 번 실제 확인은 하지 않음 — 부하로 생략. (7) 448차 (1)~(6) 그대로 — 명령행 자동 완성 위젯 역할·값 목록 임의 id·빈 물음 설명 판단 거리,
  triage 실측, 실기와 447·446차·그 앞 차수 보고 둔 것
- [x] 파일 글 방향 가둠 감사(450차 — WCAG 1.3.2: 섞은 글 마디 601·속성 26·파일 글만 담은 마디 55·창 제목 3·보는 중 열기 실패 알림 1, 이미 있던 ft() 표시는 번역층 지킴이 벗겨 화면에 가둠 0 →
  filetext.ts bidiEdges·isolateText(가둘 글만 FSI…PDI — 왼쪽 글자 이름은 그대로)·ft() 짝 맞춤·docTitle 가둠, fileguard.ts 바깥 짝만 찾기·오른쪽 글 파일 글은 가둔 채 되돌림,
  ui/dom.ts h() translate="no" 마디 dir="auto"·짝 맞춤, 보는 중 열기 실패 알림 이름 ft(); 새 원문·듣개 0; tests/app/bidi450.test.ts — 이름 넷(① 오른쪽 글자 ② U+202E ③ 닫지 않은 RLI ④ 짝 없는 PDI)을 실제 앱에)
- [x] CI: 시간 의존 시험 감사(450차 — 진짜 시계를 읽는 시험 51파일·50 ms 넘는 고정 기다림 10 가운데 기댐 3 → relang349 Date.now 멈춤·phonebar29 단조 시계 멈춤·script/run 조건 기다림;
  지난 30일 실패에 시간 단언 0; tests/clock450.test.ts — 진짜 시계 파일 표·허용 오차 단언 자리·고정 기다림 표)
- [ ] 450차에 보고 둔 것 — (1) 번역층 밖에서 표시를 벗겨 넣는 자리(XDLIST 상자 pre)·`data-i18n-skip` 칸(휴대폰 카드 도면층 이름 — 줄 끝), 옛 지킴이 왼쪽 글자 이름 안의 LRI·FSI·PDI를 지우는 것 — 판단 거리(차례는 안전).
  (2) `dir="auto"` 칸의 오른쪽 글자 이름이 오른쪽 맞춤으로 보임 — 판단 거리(표 칸·탭). (3) 화면 낭독기가 FSI·PDI를 읽지 않는지·아랍어 이름을 VoiceOver·TalkBack으로 듣는 실제 확인은 하지 않음 — 부하로 생략.
  (4) 성능 한도 시험 15파일의 한도 대 CI 시간 여유는 재지 않음(부하 — 리드가 CI 기록으로). (5) 449차 (1)~(7) 그대로 — 겹친 열기 마지막 탭·빠진 참조 참고 줄·site-kit 언어 메뉴 끝 초점·명령 체계 기다림 판단 거리,
  `npm ci` 깃발 효과 실측, 실기와 448·447차·그 앞 차수 보고 둔 것
- [x] 보이지 않는 글자 감사(451차 — ㉠ 앱이 화면에만 붙이는 가둠 글자(ft()·rawMark·isolateText·h() 짝 맞춤)가 값으로 새는지 값 자리 21: 새는 길 4 →
  명령행 「복사」 unmark, 최근 문서 되돌리기 초점 찾기 unmark 견줌, 화면 이름 붙여넣기(도면층 찾기·명령행 Ctrl+V·메뉴 붙여넣기) filetext.ts edgeUnmark(앞끝 FSI·뒤끝 PDI만);
  ㉡ 이름 끝 U+200B·빈칸이 붙은 SHX 글꼴·펜 표·스크립트·AutoLISP를 도면으로 엔진에 넘겨 못 엶 → kindName(판정 이름에서만)을 openFiles 갈래·readShx·휴대폰 SHX 셈에; 새 원문·듣개 0;
  tests/app/invisible451.test.ts — 실제 앱에서 복사·저장 이름·최근 문서·주소·언어 바꾼 창 제목·되돌리기 초점·붙여넣기·열기 갈래, 값 자리 소스 훑기)
- [x] CI: 워크플로 되풀이 단계 감사(451차 — 14묶음 58자리, 최근 20커밋 중 6이 복사본을 손으로 고침; 로컬 복합 액션·재사용 워크플로는 가르기 판정·검사 이름과 맞물려 두지 않음 →
  tests/steps451.test.ts — 묶음마다 같은 글·자리 수 고정, 일부러 다른 자리 예외 표; 워크플로 글 바꿈 0)
- [ ] 451차에 보고 둔 것 — (1) 결정 거리 셋(NC 329와 같음): 보이지 않는 글자만 다른 이름을 같은 최근 문서·참조로 볼지, 찾기 칸이 보이지 않는 글자를 건너뛸지, 보이지 않는 글자뿐인 이름을 빈 이름으로 볼지.
  (2) 판단 거리: 확장자·내용 다름 경고가 끝 글자 붙은 이름에 빠짐, baseName이 끝 글자 붙은 확장자를 떼지 않아 내보내기 이름에 확장자가 남음, XATTACH·PDFATTACH·참조 잇기 확장자 판정(이름 같음 결정과 묶임),
  부모 창 파일 확장자 거름(site-kit), 문서 제목 FSI…PDI가 북마크·인쇄 PDF 이름으로 가는 것, 문자 찾기 칸에 붙여 넣은 글(도면 글), 가장자리가 가둠 글자인 원래 이름을 edgeUnmark가 뗌(드묾),
  브라우저 기본 Ctrl+C로 기록 줄을 복사하면 가둠 글자가 남음(복사 듣개를 더하지 않음 — 받는 쪽 붙여넣기에서 뗌). (3) 아랍어 이름 도면을 저장해 OS 파일 이름을 보는 실제 확인은 하지 않음 — 부하로 생략.
  (4) 450차 (1)~(5) 그대로 — 번역층 밖 표시 벗김·data-i18n-skip 칸·dir="auto" 오른쪽 맞춤 판단 거리, 화면 낭독기 실기, 성능 한도 여유, 449차 이하 보고 둔 것
- [x] AltGr·Option 글자 입력 견딤 감사(452차 — 키 처리기 76줄: Ctrl 단축키 갈래는 모두 Alt가 있으면 넘기고 글 칸은 글자 키를 막지 않음(①②④ 어김 0), 도면 초점의 아무 데서나 치기·고른 표 셀 바로 입력이
  Ctrl·Alt가 붙은 키를 모두 버려 독일어 윈도 AltGr+Q·맥 Option+L의 상대 좌표 @와 {·[·€ 등을 칠 수 없음 → keys.ts typedChar(AltGr·Option 특수 글자는 글자, Ctrl·⌘ 단축키·윈도 Alt+글자는 아님)를 두 자리에;
  단축키·새 원문·듣개 0; tests/app/altgr452.test.ts — 실제 앱 글 칸 일곱·도면 초점·점 물음·표 셀에 AltGr·Option 꼴 열여덟)
- [x] CI: 망 의존 단계 견딤 감사(452차 — .github 전체 망 단계 28자리: 재시도 따로 10·npm 내장 10·없음 8(알리기만·안전한 쪽·드문 길·gh-pages 올리기); 지난 30일 실패 55 가운데 망 탓 0 → 워크플로 바꾸지 않음)
- [ ] 452차에 보고 둔 것 — (1) 판단 거리: 도면층 도구 목록 Ctrl+A는 Alt를 보지 않음(AltGr+A 글자는 a가 아님), 그립 Ctrl 지켜보기는 AltGr를 누르는 동안 Ctrl로 봄(떼면 돌아옴),
  맥 Option+빈칸·죽은 키는 보내지 않음, 리눅스 AltGr. (2) 윈도 독일어 자판 AltGr+Q(@)·맥 독일어 자판 Option+L(@)로 명령행에 치는 실제 확인은 하지 않음 — 부하로 생략.
  (3) 망 단계: 재시도 없는 gh 알리기 여섯·기준 빌드 git fetch·gh-pages 올리기는 실패한 적이 없어 둠(실패가 생기면 그때 작게). (4) 451차 (1)~(4) 그대로 — 보이지 않는 글자 결정 거리 셋·판단 거리, 실기, 450차 이하 보고 둔 것
- [x] 값 위젯 감사(453차 — 값 위젯 둘: 도면 비교 설정의 여백 막대(range 1~25)·허용 오차 숫자 칸(number 0~14); 대화 상자·특성 판·도면층 상태의 숫자 칸은 글 칸, 여는 중·인쇄 진행 막은 역할 없는 그림 막대 + 글.
  여백 막대에 aria-valuetext가 없어 낭독기가 날 수·백분율로 읽고(①), 두 칸을 키로 한 걸음 옮기면 창을 통째로 다시 채우며 초점이 문서로 빠져 다음 키가 듣지 않음(⑤) →
  compare-ui.ts 막대 aria-valuetext = 옆에 보이는 값 글(있는 input 듣개에서 함께 바꿈)·다시 채운 뒤 같은 자리 새 칸에 초점; 새 원문·듣개 0;
  tests/app/valuetext453.test.ts — 실제 앱 -COMPARE 설정 창에서 ①~⑤·값 위젯 표, src/app 소스 표)
- [x] CI: 대소문자·경로 차이 감사(453차 — 추적 파일 1,547·대소문자만 다른 파일·폴더 이름 0·core.ignorecase 참·TypeScript 7 forceConsistentCasingInFileNames 기본 참;
  이름으로 부르는 자리(vi.mock 1,017·readFileSync 503·import.meta.url 217·existsSync 113·readdirSync 81·statSync 45·fetch 14·워커·?url·웹 자산·워크플로 경로) 어긋남 0 →
  tests/pathcase453.test.ts — 대소문자만 다른 이름, 상대·뿌리 경로·웹 자산·글꼴 이름의 대소문자 일치, tsconfig 고정)
- [ ] 453차에 보고 둔 것 — (1) 결정 거리: 여백 막대 값 글의 단위·뜻(「도면 대각선의 {0}/1000」 꼴 — 새 원문). (2) 판단 거리: 여는 중·인쇄 진행 막을 진행 막대 역할로 드러낼지(NC 331과 같음),
  막대 PageUp·PageDown 걸음(브라우저 기본 그대로). (3) VoiceOver·TalkBack으로 여백 막대를 옮길 때 값이 읽히는지 실제 확인은 하지 않음 — 부하로 생략.
  (4) 452차 (1)~(4) 그대로 — AltGr 판단 거리·실기·망 단계 둠, 451차 이하 보고 둔 것
- [x] 보이는 머리글 감사(454차 — 머리글 요소 h1 2·h2 5·h3 5·h4 27, role heading 0; 실제 앱 상태 열다섯에서 누르는 칸 안·값 글·빈·잇단 같은 머리글 0,
  머리 꼴 칸 가운데 디자인센터·블록 팔레트 창 머리의 굵은 제목(span.t)만 머리글이 아님 → role=heading·aria-level 2(공용 대화 상자 h2와 같은 단계; 요소·CSS·원문·듣개 0);
  리본 판 이름·고른 종류·상표·탭 줄·이름표·legend·메뉴 묶음 이름은 둠; tests/app/headings454.test.ts — 상태마다 머리글 표·머리 꼴 칸 판정·소스 표·스스로 확인)
- [x] CI: 시험 중 콘솔 잡음 감사(454차 — #509 조각 일곱 로그 2,504줄 중 콘솔 묶음 126줄(5.0%); 예상 밖 둘(listeners364 가짜 화면에 떼기가 없어 BLOCKSPALETTECLOSE가 다섯 번 던짐,
  relabel341 확인 창을 연 채 전역을 풀어 늦은 관찰자가 document 없이 돎)·예상 하나(exportfail370 메모리 실패 console.error)를 시험에서 고치고 받아 단언 — 로컬 콘솔 묶음 7 → 0)
- [ ] 454차에 보고 둔 것 — (1) 판단 거리: SHX 글꼴 상자 「이 도면이 쓰는 SHX 글꼴」(목록 이름으로 둘지 머리글로 둘지), 휴대폰 알림 카드 제목(알림 영역 안), 편집 화면 h1 없음·
  팔레트를 머리글로 나누기(2.4.10 — 새 원문), 비교 설정 창 보이는 제목 없음. (2) 콘솔: 시험이 일부러 찍는 측정 표·줄 61줄(front337·storedvalues410·annoscale/roundtrip — 실패 글에만 둘지),
  pdf.js 「legacy build」 경고(legacy 빌드 결정 거리와 엮임), setupFiles 받지 않은 console.error 알림(득실 표만). (3) VoiceOver 로터·NVDA H 키 실제 확인은 하지 않음 — 부하로 생략.
  (4) 453차 (1)~(4) 그대로 — 여백 막대 값 글 결정 거리·진행 막 판단 거리·실기, 452차 이하 보고 둔 것
- [x] 수에 따른 말 꼴 감사(455차 — 사전 열쇠 9,482·자리 든 열쇠 2,148; 한국어 원문 수 자리 뒤 한 꼴 조사 5 중 틀린 셋(치수 변수 범위 「0와」·DWG 판 경고 「AC1014은」 둘)을
  과(와)·은(는)으로(src 둘·네 사전 열쇠 옮김, 값 그대로), 코드 길로 맞는 둘(비교 설정 최솟값 0·1, 「구속 N개를」)은 둠; 영어·독일어 「{n} + 복수 명사」 어림 약 420 가운데
  1이 자주 나오는 객체·블록·도면층 갈래(영어 값 172·독일어 값 162)를 사전이 이미 쓰던 수 무관 꼴(object(s)·Objekt(e)·Block/Blöcke·Layer(n))로, 일본어·중국어 바뀜 0;
  tests/plural455.test.ts — 고친 갈래 0·다음 차수 갈래 표·한국어 한 꼴 표와 코드 길·수 0·1·2 넣어 봄)
- [x] CI: 건너뛰는 시험 감사(455차 — skipIf·runIf 93줄/60파일·only·skip·todo·fails 0; #510 조각 합 파일 745 = 추적 745·시험 6,175 중 건너뜀 219·todo 0;
  조용히 통과하던 dwg/writer 원본 본문 시험(몸 안 return)을 it.skipIf로, 표본이 없으면 생기지 않던 layerstate/record each 둘을 자리 행으로 드러냄;
  tests/skips455.test.ts — 조건 줄 표·조용한 return 표·빈 each 0·it·단언 없는 파일 0·include·allowOnly)
- [ ] 455차에 보고 둔 것 — (1) 다음 차수: 영어·독일어 수 자리 뒤 복수 꼴 남은 갈래(도형 5·블록 참조·속성 23·배치 13/4·쪽 1·줄 60·시간 4/3·바이트 1·스타일 24/20·기타 —
  영어/독일어 자리 수), 동사 수 일치(were·wurden — 괄호 꼴과 함께 둠), 축척 수 자리(Maßstäbe), 로·으로 조사(코드 페이지 자리 — 셈 밖 표). (2) 판단 거리: `expect.requireAssertions`,
  로컬에 표본 일부만 있을 때만 닿는 「없으면 return」 넷(바깥 describe가 CI에서 건너뜀). (3) 결정 거리(다시 제안 않음): 단·복수 열쇠 나누기(PluralRules).
  (4) 영어·독일어 화면에서 객체 하나를 고를 때 명령행 글 실제 확인은 하지 않음 — 부하로 생략. (5) 454차 (1)~(4) 그대로 — 머리글 판단 거리·콘솔 측정 표·실기, 453차 이하 보고 둔 것
- [x] 목록 정렬·이름 비교 감사(456차 — src 정렬 233줄·localeCompare 57줄(부름 59 — 지역 인자 없음 20·'ko' 옵션 없음 37)·Intl.Collator 0; 사람에게 보이는 이름 목록 56자리 중
  자연 순서(「Layer9」 < 「Layer10」)를 지키는 것은 데이터 추출 하나, 실행 환경 지역에 따라 갈리는 것 15; 새 src/app/nameorder.ts nameOrder(Collator(화면 언어, numeric) —
  모르는 꼬리표·DOM 없는 곳·문서 뿌리 없는 가짜 문서는 한국어)로 도면층 판·블록 팔레트·삽입 대화 상자·BEDIT 목록(지역 인자 없음)을 세움, 첫 화면 JS 그대로;
  tests/sort456.test.ts — 다섯 화면 언어 차례·고친 넷·지역 인자 없는 부름 표)
- [x] CI: 쓰지 않는 것 감사(456차 — tsconfig noUnusedLocals·noUnusedParameters 참; src 선언 내보내기 고유 이름 5,031 = 시험 밖이 부름 3,803·시험만 393·그 파일 안에서만 755·
  아무도 안 씀 80 → src/app 한두 줄 아홉을 지움(−45줄); 쓰지 않는 src 코드 파일 0·쓰지 않는 의존 0/10·부르는 곳 없는 스크립트 2/15(preview·test:watch — 둠);
  tests/unused456.test.ts — 아무도 안 씀 둔 표 71·가져오지 않는 src 파일 = 앰비언트 형 선언 하나)
- [ ] 456차에 보고 둔 것 — (1) 다음 차수: 이름 목록 51자리를 nameOrder로(도면층 고르기·복사·변환기·거르기·상태·userBlocks 다섯 대화 상자·외부 참조·뷰·UCS·
  글꼴(SHX 코드 점 차례)·문자·치수·지시선·플롯 스타일·이름 바꾸기·전송 보고서 — 지역 인자 없는 15부터), 아무도 안 쓰는 내보내기 71(src/app 9 — escapeHtml·onIsoChange·
  transmitPackage 등, 코어 쪽 62), 그 파일 안에서만 쓰는 755의 export 떼기. (2) 판단 거리: 원문 고정 낱말 목록(QSELECT 종류·필드 이름)을 번역 뒤 낱말 차례로 세울지,
  명령 자동 완성 같은 점수 안 차례. (3) 결정 거리(다시 제안 않음): 목록을 파일 차례 대신 이름 차례로(배치 탭·선 종류·디자인센터). (4) 독일어·일본어 브라우저에서
  도면층 판 이름 차례 실제 확인은 하지 않음 — 부하로 생략. (5) 455차 (1)~(5) 그대로 — 복수 꼴 남은 갈래·requireAssertions·PluralRules·실기, 454차 이하 보고 둔 것
- [x] 긴 작업 취소 감사(457차 — 끊는 꼴 17줄·src/app Esc 29줄; 긴 작업 25 = 멈추는 길 있음 20·실제로 멈춤 3(주소 받기·스크립트·AutoLISP)·결과만 버림 3(449 PDF 셋)·
  멈춘 뒤 상태 어김 14·멈추는 길 없음 5; 엔진 워커가 열린 도면 모두를 쥐어 명령 안 워커 일은 늦은 결과를 버리는 길로 — PLOT(PDF·SVG·인쇄)·ETRANSMIT의 늦은 내려받기,
  COMPARE(파일)가 버리기 전에 앞 비교를 닫고 막을 다시 띄우던 것, IMPORT의 늦은 블록 확정을 고침(신호 확인 일곱 줄), 첫 화면 JS 그대로;
  tests/app/cancel457.test.ts — 일마다 Esc·다른 명령으로 멈춤·대조·정적 표)
- [x] CI: 배포 산출물 크기 감사(457차 — 표·득실만, 바꾸지 않음: dist 40.7 MB 중 맵 12개 21.5 MB(52.7% — editor 맵 13.5 MB)·압축하면 Pages 산출물 14.1 MB의 약 42%;
  JS 12개 모두 sourceMappingURL 줄·PRECACHE 맵 0(sw.test 고정)·맵을 쓰는 곳 0; main 배포 85초(gh-pages 밀기 5·사이트 확인 28초)·Pages 빌드 30초;
  네 꼴(그대로·hidden·밀기 전 맵 빼고 CI 산출물로만·끄기) 득실 — 권함은 hidden + 밀기 전 맵 빼기, 결정은 사용자)
- [ ] 457차에 보고 둔 것 — (1) 다음 차수: 멈춘 뒤 상태 어김 남은 일곱(PUBLISH·-PLOT·PREVIEW·WBLOCK·COMPAREEXPORT·XCOMPARE 참조 다시 읽은 뒤·다른 도면 읽기 넷 —
  같은 꼴 신호 확인), 명령이 스스로 공간을 바꾸면(App.setSpace) 그 명령 자신을 끊는 것(배치 탭의 COMPARE·XCOMPARE·다른 배치 -PLOT — 사용자가 배치 탭을 누를 때의
  명령 취소와 갈라야 함). (2) 판단 거리: 저장·참조 편집 저장·XOPEN은 멈춘 뒤에도 결과를 남김(둠), 멈춘 뒤 바쁨 막은 워커 일이 끝날 때 내려감, Esc를 주소 열기 「취소」에 잇기.
  (3) 결정 거리: 도면 열기 바쁨 막의 「취소」(첫 도면이면 워커를 끝냄), 배포 소스 맵 꼴(리드 — 다시 제안 않음). (4) 큰 DWG를 여는 중 Esc로 멈출 때 휴대폰에서 바쁨 표시가
  내려가는지 실제 확인은 하지 않음 — 부하로 생략. (5) 456차 (1)~(5) 그대로 — 이름 목록 51자리·내보내기 71·번역 뒤 차례·이름 차례 결정·실기, 455차 이하 보고 둔 것
- [x] 파일 글 주입 감사(458차 — src HTML 자리 71줄은 비우기·고정 아이콘·고정 원문·h() 구현·dialog 글 몸뿐(파일 글 0 — 376차가 화면 자리 고정)·파일 글 href 0·
  new RegExp 15·new Function 2(전송 코덱 — JSON 글 리터럴 열쇠)·eval 0; 파일·스크립트 글로 찾는 {} 이름 표 일곱을 Object.create(null)로 —
  MTEXT 단 확장 자료(constructor 뒤 ACAD 자료를 모두 버림)·DWGPROPS·비교 정보 판 이름($ACADVER constructor → 함수 글)·색 이름 셋(색 번호가 함수)·
  -LAYERSTATE 옵션; 와일드카드 거꾸로 범위 [z-a]가 던지던 것을 맞지 않음으로; tests/inject458.test.ts)
- [x] 명령이 스스로 배치·모형을 바꾸면 그 명령이 취소되던 것(458차 — 457차 판독을 진짜 App으로 재현: -PLOT 다른 배치 뒤 물음 거절·배치 탭 -COMPARE 조용히 버림;
  App.setSpace는 사용자가 바꿈(trySetSpace)·명령 밖·입력을 기다리는 명령일 때만 취소; tests/app/setspace458.test.ts)
- [x] CI: 시험 속 고정 대기 감사(458차 — 104자리·1,530 ms = 글·주석 8 + 마감 고리 7 + 실제 89자리·970 ms; embed414 창 크기 셋 고정 200 ms × 3을
  미룸 시계(keepEnd) 조건으로 → 88자리·770 ms, clock450 WAITS 9 → 8; tests/sleeps458.test.ts — 예산·100 ms 이상 표·식 대기·시간만 보는 고리 표)
- [ ] 458차에 보고 둔 것 — (1) 다음 차수: 파일 글 이름 표 셋(연관 배열 PARAM_CLASS·연관 망 LAYOUTS·GEO_OF·표 스타일 DXF_KIND_ORDER — 시험 도면 짜임이 큼),
  와일드카드 별 여럿 무늬의 되돌이 시간(도면층 필터 식이 파일에서 옴 — 선형 맞춤으로 바꿀지), LISP WCMATCH 거꾸로 범위(지금은 LISP 오류 줄 — AutoLISP는 nil 추정),
  고정 대기 남은 것(dimvp23 가리킴 60 ms → 조건, 정리 200 ms 둘은 미룸이 걸렸는지 시험이 모름), 457차 멈춘 뒤 상태 어김 남은 일곱(PUBLISH·-PLOT·PREVIEW·WBLOCK·
  COMPAREEXPORT·XCOMPARE 참조 다시 읽은 뒤·다른 도면 읽기 넷). (2) 판단 거리: 부정 기다림(touchtile243·hiddentab394·motion430)을 가짜 시계로 바꿀지(시험 뜻이 바뀔 수 있음),
  투명 명령이 공간을 바꿀 때 바깥 명령을 둘지(지금은 둠 — 그런 명령 0). (3) 결정 거리(다시 제안 않음): CSP `<meta>`·코어 머무르기를 가짜 시계로·배포 소스 맵 꼴.
  (4) 태그 꼴 도면층 이름의 DXF를 휴대폰에서 열어 도면층 판에 글로만 보이는지 실제 확인은 하지 않음 — 부하로 생략.
  (5) 457차 (2)~(5) 그대로 — 저장·XOPEN 결과 남김·바쁨 막·Esc와 주소 「취소」·도면 열기 「취소」·실기, 456차 이하 보고 둔 것
- [x] 브라우저·OS 예약 단축키 충돌 감사(459차 — 앱 키 처리기 표: 도움말 창에 든 확실한 예약 키는 Ctrl+N·Ctrl+Tab·Ctrl+PgUp/PgDn 셋(브라우저 탭에서는 앱에 오지 않음 — 결정 거리),
  브라우저 기능과 겹치는 도움말 앱 키(Ctrl+F·G·L·S·P·O·0·F1·F3·F5·F7·F11·F12)는 앱 뜻 그대로, 글 칸 편집 키(Ctrl/⌘+C·V·X·A·Z·Y) 먹힘 0, 화면 낭독기 조합 겹침 0;
  도움말에 없는 수식 조합 다섯(Shift+F3 앞 찾기·Shift/Ctrl+F5 캐시 무시 새로 고침·Shift+Esc 작업 관리자·Ctrl+Shift+Delete 사용 기록 삭제·글 편집기 Ctrl+Shift+Y 내려받기)을
  객체 스냅·등각평면·취소·지우기·다시 하기로 먹고 막던 것을 keys.ts browserKey 한 판정으로 넘김; tests/app/reserved459.test.ts)
- [x] CI: 시험 무게표 낡음 감사(459차 — 열쇠 712·시험 파일 753·무게 없는 41(CI 37.8초)·없는 파일 무게 0; 453~458차 실행 여섯의 배정 흉내 = CI;
  그 실행을 뺀 다섯으로 만든 표로 흉내 — 가장 긴 조각 평균 94.4 → 83.5초·최장-최단 37.3 → 17.3초 → 여섯 번의 파일별 가장 긴 값으로 통째로(열쇠 753);
  tests/weights459.test.ts — 없는 파일 무게 0·무게 없는 시험 파일 12 이하·jq -S 꼴)
- [ ] 459차에 보고 둔 것 — (1) 다음 차수: 대화 상자·메뉴·팔레트 안 Esc 처리 23자리가 수식 키를 보지 않아 Shift+Esc(작업 관리자)도 그 상자를 닫고 막음,
  글 편집기 Ctrl+Shift+F(필드 — 적히지 않은 조합이나 막는 브라우저 기능을 찾지 못함), 458차 (1) 그대로(파일 글 이름 표 셋·와일드카드 되돌이·LISP WCMATCH·dimvp23·
  457차 멈춘 뒤 상태 어김 일곱). (2) 판단 거리: 무게표를 통째로 바꿔 거의 모든 파일의 조각이 옮김 — 조각 순서 의존은 이 PR CI가 본다(효과는 리드가 그 실행에서 잼), 458차 (2) 그대로.
  (3) 결정 거리: 도움말의 확실한 예약 키 셋(Ctrl+N·Ctrl+Tab·Ctrl+PgUp/PgDn — 도움말 줄을 고칠지·다른 키를 함께 보일지), 맥 ⌘ 별칭이 맥 브라우저 ⌘ 기능(찾기·주소·인쇄·
  쪽 저장·탭 1~9·확대 되돌림)을 막음(⌘ 받기를 그만둘지·도움말에 ⌘ 꼴), F7 격자가 캐럿 탐색을 막음(NC와 같음)·F11·F12·F5, 458차 (3) 그대로.
  (4) Windows Chrome·Mac Safari에서 도움말 단축키가 실제로 도는지 실제 확인은 하지 않음 — 부하로 생략. (5) 458차 (4)·(5) 그대로 — 태그 꼴 도면층 이름 실기·457차 이하 보고 둔 것
- [x] 큰 목록 DOM 크기 감사(460차 — 화면 목록은 모두 전부 그림(가상화·잘라 그림 0): 도면층 판 줄당 52마디(1,001줄 52,052)·찾기 결과 줄당 5·블록 팔레트 항목당 3 — 비례, 전체 수 글 있음;
  ④ 찾기(FIND 탭) findTargets가 객체 2,001개에서 멈춰 셈 글이 틀리고 「모두 대치」가 그 뒤를 조용히 남기던 한도를 거둠, 도면층 행 메뉴 「그룹 필터에 추가」가 앞 12개만 보이던 것을 모두로;
  tests/app/biglist460.test.ts — 시험 안에서 만든 도면층 1,000·문자 2,500·블록 1,000 DXF)
- [x] CI: 시험 중 바깥 망 요청 감사(460차 — 주소 글 시험 파일 88은 jsdom 문서 주소·fetch 가짜 응답(예약 이름)·도면 글·워크플로 글뿐, 앱 망 길을 부르는 시험 넷 모두 fetch 가짜(가짜 두는 파일 68),
  jsdom 자원 받지 않음·방문 통계는 main.ts만; 의심 시험 넷 소켓 연결 0·최근 실패 실행 넷 망 탓 0; tests/network460.test.ts — 호스트 갈래·바깥 부르는 꼴 0·앱 망 길 fetch 가짜·src fetch( 자리 표)
- [ ] 460차에 보고 둔 것 — (1) 다음 차수: 명령 기록 굴림 400줄(지난 줄은 버림)과 LIST 200·DBLIST 5,000 출력 자름(안내·전체 수 있음 — 기록 창 전체 보기·내보내기와 함께),
  블록 팔레트 항목마다 Tab 자리(로빙 tabindex로 바꾸면 키 규칙 바뀜), 디자인센터 내용 option에 aria-selected 없음(class만 — 4.1.2), 459차 (1) 그대로(대화 상자 안 Shift+Esc 23자리·
  글 편집기 Ctrl+Shift+F·458차 (1)). (2) 판단 거리: 459차 (2) 그대로. (3) 결정 거리: 도면층 판·찾기 결과·치수 탭·블록 팔레트·디자인센터 내용을 가상화(보이는 줄만 — 도면층 1만 개면 52만 마디;
  키·찾기 이동·낭독기 수 알림을 함께 바꿔야 함), setupFiles에서 바깥 fetch 막기(득실 표 — 정적 가드 network460으로 둠), 459차 (3) 그대로.
  (4) 도면층 수천 개 DWG를 휴대폰에서 열고 도면층 판을 굴릴 때 버벅임·낭독기가 항목 수를 읽는지 실제 확인은 하지 않음 — 부하로 생략. (5) 459차 (4)·(5) 그대로 — 단축키 실기·458차 이하 보고 둔 것
- [x] 진행 표시 정확성 감사(461차 — 진행은 바쁨 덮개 하나(단계 글·막대 폭, aria 값 0): ① 주소로 열기 받기 100% 뒤 3%·여러 도면 읽기(디자인센터·도면층 변환기·CAD 표준·블록 팔레트)
  파일마다 95% 뒤 5%·파일에서 비교 90% 뒤 50%를 몫으로 이음(받기 0.3·파일 i/n·읽기 0~0.45), ④ setBusy가 진행 알림마다 같은 글·숨김을 다시 쓰던 것을 바뀔 때만;
  ②③⑤ 어김 0; tests/app/progress461.test.ts — 진짜 EngineClient·가짜 Worker·진짜 덮개 마디)
- [x] CI: 워크플로 조건 단계 감사(461차 — if: 23: 늘 거짓 0·호스트 러너에서 늘 참 4(글꼴 캐시 열쇠 — 까닭 주석 있어 둠)·뜻 있음 19, id 12·출력 쓰는 자리 8 모두 읽음, 작업 outputs 0;
  30일 실행 기록과 단계 결론이 맞음; 바꾼 워크플로 0; tests/conditions461.test.ts — 조건 표·on:에 없는 이벤트 0·없는 출력 0·읽는 곳 없는 id·출력 0)
- [ ] 461차에 보고 둔 것 — (1) 다음 차수: 배치 그리기·PDF 쪽 여럿 그리기(정한 50%)에 진행 값(714차가 함 — 배치는 모름 꼴, PDF는 그린 쪽 몫), 겹친 열기 둘이 한 막대에 번갈아 씀(449차 겹침), 휴대폰 검사의 `npm run test:seo`
  (SEO validation과 같은 명령 — content-history 산출물 앞 단계, 1초), 460차 (1) 그대로(명령 기록 400줄·LIST·DBLIST·블록 팔레트 Tab 자리·디자인센터 aria-selected·459차 (1)).
  (2) 판단 거리: 열기 덮개는 90~99%에서 문서가 보이는 때 거둠(100% 안 거침 — NC 꼴)·장면 뒤 워커가 큰 문서를 묶는 동안 90%에서 머묾(워커 안), 459차 (2) 그대로.
  (3) 결정 거리: 움직이는 모름 막대(정한 %·길이 모름 3% 멈춤 — NC 339 결정 거리; 714차가 풂 — STEP 510·NC 519·SKP 504차 꼴), 덮개 글을 낭독기에 알릴지(role=status·aria-live — 새 aria), 여러 파일 놓기의 전체 「i/N」(새 원문),
  460차 (3) 그대로(가상화·setupFiles 바깥 fetch 막기·459차 (3)). (4) 느린 망으로 큰 DWG 주소를 휴대폰에서 열 때 막대가 뒤로 가지 않고 끝에 사라지는지·낭독기가 진행을 지나치게
  읽지 않는지 실제 확인은 하지 않음 — 부하로 생략. (5) 460차 (4)·(5) 그대로 — 도면층 수천 개 실기·459차 이하 보고 둔 것
- [x] 창↔워커 큰 자료 복제·옮김 감사(462차 — src postMessage( 4줄·메인 보내기 12·워커 post 17: ① SHX 글꼴 등록이 사본 버퍼를 옮기지 않고 또 복제해 순간 세 벌 → 사본을 옮김;
  ② 옮긴 뒤 다시 읽기 0·instanceof 판정 0·창 message 듣개 0, ③ adopt 문서 왕복(설계)·⑤ 0; tests/app/transfer462.test.ts — 진짜 App·EngineClient·워커 처리기를 structuredClone 다리로)
- [x] CI: 시험 격리·차례 의존 감사(462차 — stubGlobal 135·가짜 시계 22·spyOn 116·localStorage 7·전역 defineProperty 17·process.env 6파일: 되돌림 없음은 글로만·맨 위·beforeAll·
  시험마다 새 객체뿐, 시험 안 stubGlobal을 파일 끝에만 되돌리는 1(fetcherr281 — 시험마다 다시 걺); seed 462 차례 섞기 셋·-t 하나 결과 바뀜 0, 30일 다시 돌린 실행 3 차례 탓 0;
  고친 시험 0; tests/isolation462.test.ts — 되돌림 꼴·허용 목록 8·시험 안 stub 표·setup·sequencer 꼴)
- [ ] 462차에 보고 둔 것 — (1) 다음 차수: 저장 바이트의 워커 안 slice 한 벌(쓰기 버퍼 길이 맞춤 — 결과 길이를 함께 보내면 없앨 수 있음), 미리 보기 조각마다 스타일 표를
  처음부터 다시 보냄(작음), 461차 (1) 그대로(배치·PDF 쪽 여럿 그리기 진행 값·겹친 열기 한 막대·휴대폰 검사 test:seo·460차 (1)). (2) 판단 거리: 461차 (2) 그대로.
  (3) 결정 거리: SharedArrayBuffer·교차 출처 격리로 adopt·replace·워커 문서 껍데기 복제 없애기, vitest 공용 unstubGlobals·restoreMocks·sequence.shuffle 켜기(득실 표 —
  맨 위·beforeAll 가짜 69파일 손질), 461차 (3) 그대로. (4) 휴대폰에서 아주 큰 DWG를 열고 편집·비교할 때 탭이 메모리로 죽지 않는지·개발자 도구 메모리 기록에서 파일 바이트가
  두 벌 남지 않는지 실제 확인은 하지 않음 — 부하로 생략. (5) 461차 (4)·(5) 그대로 — 느린 망 큰 DWG 주소 실기·460차 이하 보고 둔 것
- [x] 주소로 열기 응답 처리 감사(463차 — 받는 길 ?open= 하나: ① 서버 이름(Content-Disposition)·되돌린 뒤 주소 이름을 버리고 빈 경로에 「drawing.dxf」를 지어내며 %2F·%0A가
  이름에 남던 것 → 서버 이름 > 확장자 있는 주소 끝·최종 주소 끝 > drawing, 마지막 마디·제어 글자 걷음; ④ 206 부분 몸을 연 도면으로 열던 것 → 「HTTP 206」(204·205도);
  ② 웹 페이지는 엔진 형식 판별이 해석 전에 거름·③ 압축 응답 진행 1 넘음 0·⑤ 표만; tests/app/response463.test.ts — 진짜 App·진짜 Response, 고치기 전 실패 열한 경우)
- [x] CI: 시험 안 무거운 준비 되풀이 감사(463차 — 무게표 상위 20: 시험 대상 아홉·앱/번역 화면 여덟·읽기 전용 준비 되풀이 셋(doctransfer129 dwgDoc 10번 6% 밑·progressive
  글꼴 모음 — 한 번으로 줄여도 바뀜 0이라 되돌림·labelinname353 src 두 번 1% 밑) — 고친 파일 0·무게표 바꿈 0(NC 341과 같은 결과 — 갈래 닫음); tests/setupcost463.test.ts)
- [ ] 463차에 보고 둔 것 — (1) 다음 차수: 같은 출처 압축 응답(Content-Encoding)은 받기 막대를 모름 꼴로(지금은 일찍 0.3에 머묾 — 다른 출처는 머리를 못 읽음),
  462차 (1) 그대로(저장 바이트 워커 안 slice 한 벌·미리 보기 스타일 표·461차 (1)). (2) 판단 거리: 462차 (2) 그대로. (3) 결정 거리: 웹 페이지를 받았을 때 전용 안내
  (「도면 대신 웹 페이지가 왔습니다」 — 새 원문, 지금은 「DXF나 DWG 파일이 아닙니다」 + 확장자 안내), filename* 비 UTF-8 문자 집합, 다른 출처 Content-Disposition(서버가
  내보여야 읽힘 — NC 341 결정 거리와 같음), 462차 (3) 그대로. (4) 실제 서버(한글 이름 파일·Content-Disposition·gzip 응답·로그인 쪽으로 넘기는 주소)로 주소 열기를 해 도면 이름·안내·
  진행이 맞는지 실제 확인은 하지 않음 — 부하로 생략. (5) 462차 (4)·(5) 그대로 — 휴대폰 큰 DWG 메모리 실기·461차 이하 보고 둔 것
- [x] 숫자 표시 일관성 감사(464차 — 길이·각도 글은 417차 formatLength·formatAngle 하나, 셈 수는 344차 묶음 없는 꼴 그대로: ③ MASSPROP 큰 관성 모멘트가 JS 지수 꼴 「3.3333e+8」 →
  앱 과학 꼴 「3.3333E+08」, ①②⑤ 저장된 UCS 원점이 -UCS ? 넷째·UCS 관리자 둘째 자리로 「-0.0000」·「-0.00」·LUNITS 안 따름 → formatLength(도면 단위); ④ 통과;
  tests/app/numfmt464.test.ts — 진짜 App, 고치기 전 실패 셋·src/app `toFixed(` 자리 수 표 225곳)
- [x] CI: 워크플로 토큰 권한 감사(464차 — 작업 9 넘침·모자람 0, write는 deploy 하나(맨 위), PR 워크플로 write 0, 토큰 로그 꼴·pull_request_target·workflow_run 0,
  저장소 기본 권한 read, 최근 40 실행 403 0 — 워크플로 바꿈 0; tests/permissions464.test.ts)
- [ ] 464차에 보고 둔 것 — (1) 다음 차수: ~~-VIEW ? 목록(넷째) ↔ VIEW 대화 상자(둘째) 뷰 크기~~(557차가 고침)·설계 센터 블록 기준점(둘째 — 다른 도면 단위)·~~용지 크기(페이지 설정 둘째 ↔ 플롯 첫째)~~(558차가 고침)·
  MASSPROP 주 방향 성분 「-0.0000」 후보·날 숫자 템플릿(`축척 = ${s.scale}` 꼴 — 1e-7이면 「1e-7」) 훑기, 463차 (1) 그대로. (2) 판단 거리: 463차 (2) 그대로.
  (3) 결정 거리: UCS X축 각도가 AUNITS·AUPREC을 따를지(AUPREC 0이면 소수가 사라짐), 명령 물음 각도 기본값이 AUNITS를 따를지, 417차 동적 입력 각도 셋 꼴 그대로,
  deploy.yml 맨 위 write를 deploy 작업으로(NC 342 — PR에서 검증할 수 없음), 463차 (3) 그대로. (4) inch·feet 도면과 큰 개수 도면을 열어 특성 판·상태 막대·측정의 자릿수·
  셈 수 꼴, 영어 화면 자릿수 구분 꼴 실제 확인은 하지 않음 — 부하로 생략. (5) 463차 (4)·(5) 그대로 — 실제 서버 주소 열기·휴대폰 큰 DWG 메모리 실기·462차 이하 보고 둔 것
- [x] 저장된 뷰 크기가 -VIEW ? 목록(소수 넷째 고정)과 뷰 관리자(둘째 고정)에서 다르고 도면 단위를 따르지 않던 것(557차, 464차 (1) 첫 자리 — 작업자가 고름): 진짜 App
  (모형 뷰 폭 123.45678 · 높이 45.25)에서 십진 LUPREC 4 관리자 「123.46 × 45.25」, LUPREC 0 두 자리 「123.4568」·「123.46」, 건축 두 자리 십진(고치기 전 12자리 가운데 10 틀림).
  이제 `app/viewcmds.ts` 두 자리가 464차 UCS 원점처럼 `formatLength(v, st.units)`(시험 `tests/app/viewsize557.test.ts`, numfmt464 표의 viewcmds.ts 줄 지움). 보이는 꼴만 바뀌어 결정 거리 아님.
- [x] 같은 배치의 용지 크기가 페이지 설정 관리자(소수 둘째 고정, 인치 배치는 mm 값에 「in」)와 플롯 「배치 용지」 항목(첫째 고정)에서 다르던 것(558차, 557차 다음 후보 — 리드가 정함):
  진짜 App(사용자 크기 mm 배치 600.25 × 450.75 · 인치 배치 400.05 × 300.04)에서 플롯 「600.3 × 450.8 mm」·「400.1 × 300 mm」, 관리자 「400.05 × 300.04 in」(고치기 전 어긴 것 3,
  두 화면이 다른 배치 2/2). 이제 `app/papers.ts` `paperSizeText`(소수 둘째·mm — 사용자 크기 이름과 같은 꼴) 하나를 둘이 함께 씀(시험 `tests/app/papersize558.test.ts`,
  numfmt464 표 pagesetup-ui.ts 2·plot.ts 줄 지움). 축척 칸은 두 상자가 같은 `pageFormOf` — 셈 0(가드). 인치 배치를 인치로 보일지는 근거 없이 갈려 플롯 쪽 mm에 맞춤(정한 것).
- [x] 같은 배치의 용지 크기가 디자인센터 배치 설명(날 값·곱셈표 앞뒤 빈칸 없음)과 플롯 스탬프(소수 넷째)에서 558차 용지 크기 글과 다르던 것(559차, 558차 다음 후보 — 리드가 정함):
  진짜 App(용지 이름 없는 배치 600.25 × 450.75 · 1000/3 × 600.125 · 500 × 350)에서 디자인센터 「600.25×450.75 mm」·「333.3333333333333×600.125 mm」·「500×350 mm」,
  스탬프 「333.3333 × 600.125 mm」(고치기 전 어긴 것 4 — 디자인센터 3/3·스탬프 1/3). 이제 두 자리도 `app/papers.ts` `paperSizeText`를 씀(시험 `tests/app/papersize559.test.ts`,
  네 사전의 디자인센터 설명 틀 두 열쇠를 `{0} {1} · 객체 {2}개`·`용지 {0} · 객체 {1}개`로). 보이는 글만 바뀌어 결정 거리 아님.
- [x] 디자인센터 블록 설명의 기준점이 그 도면 단위(LUNITS·LUPREC)를 따르지 않던 것(560차, 559차 다음 후보 — 리드가 정함): 진짜 App에서 설명 칸 기준점이 소수 둘째 고정
  「12.35, 7.50」이라 같은 도면에서 ID가 같은 점을 보이는 글(십진 LUPREC 4 「12.3456, 7.5000」·LUPREC 0 「12, 8」·건축 「1'-3/8", 0'-7 1/2"」·열린 다른 도면 건축 「2'-6 1/4", 0'-6 1/2"」)과
  달랐다(고치기 전 어긴 것 4, 가드 LUPREC 2는 같음). 이제 `formatLength(v, unitSettings(doc))` — `doc`은 훑는 원천 도면이라 열린 다른 도면·읽은 파일도 그 헤더(시험 `tests/app/basepoint560.test.ts`,
  numfmt464 표 designcenter.ts 줄 지움·합 211). 보이는 글만 바뀌어 결정 거리 아님.
- [x] 디자인센터 스타일 설명의 값이 날 값이던 것(562차, 560차 다음 후보 — 리드가 정함): 진짜 App에서 값을 0.1 + 0.2·1/3으로 둔 도면(십진 LUPREC 0·건축)의 디자인센터 줄 설명이
  문자 스타일 높이 「0.30000000000000004」·DIMTXT 「0.3333333333333333」·DIMASZ 「0.30000000000000004」·테이블 데이터 문자 높이 「0.3333333333333333」이라 같은 값을 보이는 관리자 글
  (STYLE 높이 칸 「0.3」·치수 스타일 관리자 「0.333333」·「0.3」·테이블 스타일 관리자 「0.3333」)과 달랐다(고치기 전 어긴 것 8, 다중 지시선·끝이 있는 값은 같음). 이제 도우미 `valueText(v, 자릿수)`로
  그 관리자와 같은 꼴(6·4 — 관리자들처럼 도면 단위 밖; 시험 `tests/app/dcvalues562.test.ts`, numfmt464 표 designcenter.ts 1·합 212). 보이는 글만 바뀌어 결정 거리 아님.
- [x] 다중 지시선 스타일의 문자 높이·화살촉 크기가 두 화면 다 날 값이던 것(563차, 562차 다음 후보 — 리드가 정함): 진짜 App에서 같은 값을 다중 지시선 스타일과 치수 스타일
  DIMTXT·DIMASZ에 넣은 도면(십진 LUPREC 4·0)의 디자인센터 설명과 MLEADERSTYLE 관리자 설명이 「0.3333333333333333」·「0.30000000000000004」·「0.6666666666666666」·「3.3000000000000003」이라
  이웃 치수 스타일 관리자 글(「0.333333」·「0.3」·「0.666667」·「3.3」)과 달랐다(고치기 전 어긴 것 8, 끝이 있는 값은 같음). 이제 562차 `valueText`를 `core/units.ts`로 옮겨 두 화면 모두
  소수 여섯째(시험 `tests/app/mlvalues563.test.ts`, numfmt464 표 designcenter.ts 줄 뺌·합 211). 보이는 글만 바뀌어 결정 거리 아님.
- [x] MLEADERSTYLE 관리자 설명 한 줄의 연결선 길이·축척이 날 값이던 것(564차, 563차 남은 일 — 리드가 정함): 진짜 App에서 연결선 0.1 + 0.2·1.1 × 3, 축척 1/3·2/3(십진 LUPREC 4·0)이
  「0.30000000000000004」·「3.3000000000000003」·「0.3333333333333333」·「0.6666666666666666」로 같은 줄 문자 높이(「0.3」·「3.3」)·치수 스타일 관리자 전체 축척(「0.333333」·「0.666667」)과
  달랐다(고치기 전 어긴 것 4, 끝이 있는 값·연결선 없음은 같음). 이제 둘 다 `valueText(…, 6)` — 축척은 417차 판단(단위 없는 비율은 도면 단위 밖, 날 값을 두라는 결정 아님)대로 이웃 관리자 꼴
  (시험 `tests/app/mlvalues564.test.ts`, i18n-leader300 소스 줄). 보이는 글만 바뀌어 결정 거리 아님.
- [x] 디자인센터 치수 스타일 설명의 DIMSCALE이 날 값이던 것(565차, 564차 다음 후보 — 리드가 정함): 진짜 App에서 DIMSCALE 1/3(십진 LUPREC 0)·0.1 + 0.2(건축)가
  「0.3333333333333333」·「0.30000000000000004」로 치수 스타일 관리자 전체 축척(「0.333333」·「0.3」)과 달랐다(고치기 전 어긴 것 2, 끝이 있는 값 1·2.5와 DIMSCALE 없음 「1」은 같음).
  이제 `valueText(v.DIMSCALE ?? 1, 6)` — 417차 판단(단위 없는 비율은 도면 단위 밖, 날 값을 두라는 결정 아님 — 564차가 읽음)대로 관리자 꼴(시험 `tests/app/dimscale565.test.ts`, dcvalues562 셈 2 고정 지움).
  보이는 글만 바뀌어 결정 거리 아님.
- [x] 해치 무늬 축척 글이 날 값인지 셈(566차, 564·565차 다음 후보 — 리드가 정함): 진짜 App에서 무늬 축척 1/3·0.1 + 0.2가 -HATCHEDIT 축척 물음 기본값·HATCH 「현재 설정」 둘 다
  「0.3333333333333333」·「0.30000000000000004」(첫 셈 4, 끝이 있는 값 1·2.5는 「1」·「2.5」). 고치지 않음 — 결정 거리(아래 줄): 같은 뜻 이웃(-HATCH 물음 `fmt4`·LIST `toFixed(4)`)은
  소수 넷째 끝 0 남김이라 따르면 1도 「1.0000」으로 바뀌고(리드 가드와 어긋남), 끝 0 뺀 소수 넷째는 같은 뜻 이웃에 없는 꼴(시험 `tests/app/hatchscale566.test.ts` — 셈 4·가드 고정).
- [x] 외부 참조 XATTACH 회전 각도 물음 기본값이 날 값인지 셈(567차, 566차 「다른 앱 후보」 꼴 — 리드가 정함): 회전은 R 낱말에 친 각으로만 정해지고(삽입점 끌기는 미리 보기뿐),
  R에 단위 글자 각 `1r`·`0.7854r`·`10d20'`(227차)을 치면 명령행 판의 다시 R 물음(`app/blkcmds-xref.ts:76`)·삽입점 뒤 물음(`:167`) 기본값이 「57.29577951308232」·「45.00010522957485」·「10.333333333333336」
  (첫 셈 6, 끝이 있는 값 Enter·45·90·`45d30'`·`100g`는 「0」·「45」·「90」·「45.5」·「90」). 고치지 않음 — 결정 거리(아래 줄): 같은 뜻 회전 물음 이웃이 ATTEDIT `+toFixed(4)` ↔ CHANGE 블록 회전 `toFixed(0)`으로 갈림
  (시험 `tests/app/xrefrot567.test.ts` — 셈 6·가드 고정). PDFATTACH 회전 물음(`:387`)은 명령행 판에서 늘 처음 0이라 셈 0(코드 근거).
- [x] 시험 안정 — `tests/ui/reopen395.test.ts` 「나)」가 무거운 부하에서 흔들린 까닭(568차, 567차 끝 묶음에서 한 번 실패 — 리드가 정함): 고정 기다림이 늦은 일보다 먼저 끝난 것이 아니라, 앞 시험의 고침이 건
  깊이 확대 다시 나누기 시계(`app/app.ts` `scheduleDetail` — 벽시계 250 ms)가 느려진 「나)」 안에서 울려 기본 장면이 없는 가짜 도면의 장면을 놓음(임시 300 ms로 같은 실패 재현). 시계를 거두고 시험 동안 막아 고침(단언 그대로, 앱 코드 0).
  같은 꼴(고정 기다림 뒤 앱 시계가 바꾸는 상태를 읽는 tests/ui 시험) 셈 0.
- [x] 시험 안정 — 셸 시험 `spawnSync` 20초 상한(569차, 568차 끝 묶음에서 `tests/provenmerge465.test.ts`·`tests/workflow-node24-400.test.ts`가 「끝 값 null」로 한 번 끊김 — 리드가 정함): 셸 안 진짜 쉼 0 s·따로 셸 하나 약 60~350 ms인데
  무거운 부하에서 20 s에 끊겼고, 실패 글은 `status`만 써 시간 초과라는 말이 없었다(`it` 상한 120 s는 동기 몸을 끊지 못함). 파일마다 도우미 하나로 상한 60 s(`it` 상한보다 작게)·끊기면
  「시간 초과 — 60000 ms 상한 …(신호 SIGTERM)」으로 곧 실패(단언 그대로, 앱 코드 0 — 임시 1 ms로 옛 글·새 글 재현). 같은 꼴 triage448·expiry443·reentry429도 함께(421차 셸은 상한도 새로).
- [x] 접근성 — 465차 보고 둔 것 (1)(570차 — 리드가 정함): 글 편집기 「형식 더 보기」 단추에 `aria-expanded`가 없어 화면 읽기가 펼침 상태를 몰랐다 → 처음 false·누를 때마다 맞춤(휴대폰 「⋯ 도구 더 보기」 꼴;
  휴대폰 꼴의 이 단추는 display:none이라 맞추지 않음). 다시 그린 뒤 같은 자리로 돌려주는 초점 셋(특성 팔레트 특성 칸·치수 스타일 탭·도면 비교 설정)은 `preventScroll`, 시작 화면 최근 목록
  (되돌리기 알림 → 되살린 줄 — 다른 자리)은 스크롤이 맞아 그대로. 시험 안정: `tests/app/readable441.test.ts` 셸 상한 없음 → 569차 도우미 꼴(60 s·까닭 글). tests/app/expanded570.test.ts — 진짜 시작 길, 고치기 전 실패 둘
- [x] 접근성 — 클래스로만 나타내던 고른 상태(571차 — 리드가 정함): 설계 센터 내용 목록(listbox·여러 개 고르기)의 option이 `sel`만이라 화면 읽기가 고른 항목을 몰랐다 →
  그릴 때·고름이 바뀔 때(그냥·Ctrl·Shift) `aria-selected`를 `sel`과 같게(안 고른 것 false). 색 고르기 격자 고른 색(`on`만) → 저장소 토글 단추 꼴 `aria-pressed`(위 「고른 색」 글은 그대로).
  tests/app/selstate571.test.ts — 진짜 시작 길, 고치기 전 실패 둘(설계 센터 4/4 ×6 걸음·격자 255/255 ×5 걸음)
- [x] 접근성 — 설계 센터 나무 키보드·고른 종류 줄(572차 — 리드가 정함): 나무 줄이 `tabindex`·키 처리 없이 click만이라 키보드로 종류를 고를 수 없었고(WCAG 2.1.1) 고른 종류 줄은 `on`만(4.1.2) →
  W3C APG 나무 꼴(로빙 tabindex — 고른 종류 줄만 0·↑↓·Home/End·→ 펼침/첫 종류 줄·← 도면 줄/접음·Enter/Space는 누름과 같음·다시 그린 뒤 같은 줄 preventScroll·나무 Enter는 창 넣기로 올리지 않음)과
  종류 줄 `aria-selected`(도면 줄은 고름이 없어 없음). tests/app/treekeys572.test.ts — 진짜 시작 길, 고치기 전 실패 둘(어긴 것 23·17)
- [ ] 다음 후보(571차 셈 — 클래스로만 나타내는 고른 상태, 고치지 않음): 관리자 표 줄(`app/mgr-ui.ts:212` `on`)·도면층 상태 표(`app/layerstate-ui.ts:408` `sel` — 편집 상자 도면층 표 `:168`도)는 맨 `<table>` 줄이라 grid 꼴(aria-selected)부터 정함.
  명령행 기록 펼침(`expanded`)은 펼치는 단추가 없어(두 번 누름·F2) 그대로.
- [x] 접근성 — 설계 센터 내용 목록 키보드(573차 — 리드가 정함): listbox(여러 개 고르기 — `app/designcenter.ts`)가 `tabindex: 0`이지만 화살표·Space·`aria-activedescendant`가 없어 키보드로 항목을 고를 수 없었다(WCAG 2.1.1) →
  APG 여러 개 고르기 꼴(활성 항목 `aria-activedescendant` = 번호 id — polar-addlist 꼴·초점이 오면 첫 고른 항목/첫 항목·↑↓·Home/End는 활성만(블록 격자는 ←→도 앞뒤 한 칸)·Space = Ctrl+누름·Shift+화살표 = anchor부터 범위·
  Ctrl/⌘+A 모두(shortcutKey)·누름도 활성·다시 그려도 같은 id·없어지면 지움·초점 있을 때 outline). 창 Enter·Esc·더블클릭 그대로. tests/app/listkeys573.test.ts — 진짜 시작 길, 고치기 전 실패 둘(어긴 것 50·16)
- [x] 접근성 — 도면층 도구 목록 키보드(575차 — 리드가 정함, 573차 셈): `PickList`(`app/layertools-ui.ts` — 도면층 탐색·변환·필터 삭제·그룹 필터·도면층 상태·CAD 표준·도면층으로 복사, 목록 10곳)가 `tabindex: 0`이지만
  Ctrl/⌘+A만 있어 키보드로 항목을 고를 수 없었다(WCAG 2.1.1) → 573차 꼴(활성 항목 `aria-activedescendant` = 목록마다 접두어가 다른 번호 id·초점이 오면 첫 고른 항목/첫 항목·↑↓·Home/End·Space = Ctrl+누름·Shift+화살표 범위·
  Ctrl/⌘+A·누름도 활성·다시 그려도 같은 id·없어지면 지움·초점 있을 때 outline). 하나 고르기는 ↑↓·Home/End가 고름도 함께(고름이 초점을 따름). Enter는 더블클릭 일이 있는 목록만 같은 일(하나 고르기는 먼저 고름).
  키보드 길 onChange는 고름이 바뀔 때만. tests/app/picklistkeys575.test.ts — 진짜 도면층 탐색 상자 + 하나 고르기·목록 둘 id, 고치기 전 실패 셋(어긴 것 61·33·5)
- [x] 접근성 — 치수 스타일·문자 스타일 목록 키보드(576차 — 리드가 정함, 575차 셈): 치수 스타일 관리자 스타일 목록(`app/dimstyle.ts`)·문자 스타일 목록(`app/textedit/styledlg.ts`)은 `tabindex: 0`인 하나 고르기 listbox인데
  F2·Delete만 있어 키보드로 다른 스타일을 고를 수 없었다(WCAG 2.1.1) → APG 하나 고르기 꼴(575차 PickList 하나 고르기와 같은 뜻 — 고름이 초점을 따름): ↑↓·Home/End가 고름을 옮김(끝에서 돌지 않음, 누름과 같은 길 —
  미리보기·설명·칸이 따라가고 문자 스타일은 고친 채면 먼저 물음)·활성 항목 `aria-activedescendant` = 고른 줄(줄 id `dsm-opt-N`·`tsd-opt-N` — 다시 그려도 같은 이름이면 같은 id, `<스타일 재지정>` 줄 포함, 거르기로 숨으면 지움)·
  보이게 스크롤·F2·Delete 그대로(고른 줄 모양은 이미 있는 배경·outline). tests/app/stylelistkeys576.test.ts — 진짜 DIMSTYLE·STYLE, 고치기 전 실패 둘(어긴 것 54·40)
- [x] 접근성 — CDORDER 색 순서 목록 키보드(577차 — 리드가 정함, 576차 셈): CDORDER(색상별 그리기 순서) 상자의 색 순서 목록(`app/express-draw.ts`)은 listbox인데 tabindex·키 처리가 없고 줄은 누름만이라
  키보드로는 상자를 연 때 고른 첫 색만 「위로」·「아래로」로 옮길 수 있었다(WCAG 2.1.1) → 576차 꼴(APG 하나 고르기 — 고름이 초점을 따름): 목록 `tabindex: 0`·↑↓·Home/End가 고름을 옮김(끝에서 돌지 않음, 굴림 막음, 누름과 같은 길)·
  활성 항목 `aria-activedescendant` = 고른 줄(줄 id `cdo-opt-N` — 색 열쇠마다 번호라 위로·아래로로 다시 그려도 같은 색이면 같은 id)·키·위로·아래로로 옮긴 줄을 보이게 스크롤. 옮기기는 단추 그대로(Alt/Ctrl/⌘+화살표 0).
  tests/app/cdorderkeys577.test.ts — 진짜 CDORDER(키보드로 바꾼 순서가 확인 뒤 결과 줄에 그대로인지까지), 고치기 전 어긴 것 44
- [x] 셈(577차 — `role: 'option'` 아홉 자리·listbox 여덟): option은 모두 listbox 안(밖 0, setAttribute·큰따옴표 꼴 0)이고 부모 listbox인데 키보드로 고를 수 없는 자리는 CDORDER 고침 뒤 0 — 이 갈래 다음 후보 없음
  (주석 축척 ↑↓ 그대로·블록 팔레트 항목 tabindex 0·키 처리(4023 Tab 자리 판단 그대로)·추가 각도·설계 센터(573)·도면층 도구(575)·두 스타일 목록(576)·CDORDER(577)는 활성 항목·화살표 있음).
- [ ] 결정 거리(577차): CDORDER 순서 옮기기 단축키(Alt/Ctrl+↑↓ 등) — APG 재배열 목록은 「위로」·「아래로」 단추가 기본이고 새 키는 다른 단축키·화면 읽기 프로그램 키와 겹칠 수 있어 사용자 결정. 지금은 단추만.
  **결정(12-10 — 그대로: AutoCAD처럼 단추만)** — AutoCAD CDORDER 도움말은 색 목록 순서를 「Move Up」·「Move Down」 단추로만 옮기고 키보드 단축키가 없다(669차 확인).
- [ ] 다음 후보(562~570차가 남긴 것): HATCHEDIT 선 간격 물음 기본값 `<${c.spacing}>`(`app/hatchedit.ts:227` 날 값 — 같은 뜻 이웃이 -HATCH 선 간격 `fmt4`·HATCH 「현재 설정」 `_USER` 간격 `formatLength` 둘이라 566차 축척처럼 갈릴 수 있음, 먼저 진짜 App 시험으로 셈)·
  결정 거리: XATTACH 회전 각도 물음 기본값(`app/blkcmds-xref.ts:76`·`:167` 날 값 — ① 끝 0 뺀 소수 넷째 `+toFixed(4)`(ATTEDIT 새 회전 각도 `app/dashcmds-insert.ts:423`·-HATCH 각도 꼴 — 끝이 있는 값 그대로, 57.2958) ② 정수 `toFixed(0)`(CHANGE 새 블록 회전 각도 `app/propcmds.ts:208`·ROTATE·HATCHEDIT 각도 꼴 — 57, `45d30'`의 45.5가 「46」); 기본값이 변수인 각도 물음 넓게도 ① 4줄·② 7줄·-STYLE 기울기 `degText` 소수 여섯째 1줄; 고르면 xrefrot567 셈 6을 0으로)·
  결정 거리 표시: 그라데이션 색조 물음 기본값 `<${g.tint}>`(`app/dashcmds-hatch.ts:665` 날 값 — 같은 뜻 이웃인 HATCH 대화 상자 숫자 칸·「현재 설정」 `(색조 …)`도 모두 날 값이라 따를 꼴이 없음)·
  MLEADERSTYLE 고침 상자 숫자 칸 6개(`app/annot2-leader.ts:589`~`:607` — 날 값을 칸에 넣고 확인하면 칸 글 그대로 저장, 칸 글만 자르면 고치지 않은 값까지 바뀌어 보이는 글과 저장 값을 갈라야 함)·
  결정 거리: 해치 무늬 축척 글(`app/hatchedit.ts:237` -HATCHEDIT 물음 기본값 `<${c.scale}>`·`app/hatchcmd.ts:269` HATCH 「현재 설정」 `s.scale` 날 값 — ① 이웃 -HATCH·LIST 꼴 소수 넷째 끝 0 남김(1도 「1.0000」 — AutoCAD 물음 꼴) ② 끝 0 뺀 소수 넷째 `+toFixed(4)`(끝이 있는 값 그대로 — MLEADER 연결선 물음 꼴); 고르면 hatchscale566 셈 4를 0으로, `tests/i18n-hatch294.test.ts`가 「축척 = 1」 번역 글·소스 줄 앞 조각을 고정)·
  결정 거리: 디자인센터 치수 스타일 설명의 DIMTXT·DIMASZ가 스타일에 없을 때 「-」(`app/designcenter.ts:461` `valueText(undefined)`) ↔ 치수 스타일 관리자 앱 기본값 「0.18」(`styleVars` — 566차 시험으로 셈, 미터식 도면에서도 0.18; AutoCAD 처음 값이 영국식 0.18·미터식 2.5로 갈려 근거가 서지 않음)
  — **풀림(669차 — AutoCAD처럼 두 화면 같은 셈)**: 디자인센터도 관리자와 같은 `styleVars`(관리자·편집 커널·DWG 저장이 쓰는 기본값)로 보임; 값이 없는 변수를
  MEASUREMENT로 가를지(미터식 2.5)는 그리기·저장까지 바뀌는 원칙 부딪침이라 리드 결정 거리(669차 줄)·
  결정 거리: 문자 스타일 높이의 두 꼴(STYLE 대화 상자 소수 여섯째 ↔ -STYLE ? 목록·물음 기본값 `app/dashcmds-tables.ts:217`·`:257` `fmt4` 소수 넷째 고정 — 563차 셈: 어느 쪽이 맞는지 AutoCAD 근거가 서지 않음)
  — **풀림(669차 — AutoCAD처럼 LUPREC)**: -STYLE 두 자리를 TEXT 높이 물음과 같은 `formatLength`(LUNITS·LUPREC)로; STYLE 대화 상자 높이 칸은 입력 칸이라
  소수 여섯째 그대로(칸 글을 줄이면 저장 값이 바뀜)·
  배치 플롯 스탬프의 축척 글(`app/filecmds-stamp.ts:88` 저장 축척 trimNum 소수 넷째 ↔ 두 대화 상자의 배치 축척 칸 1:1 — 어느 축척을 찍을지부터, AutoCAD 플롯 스탬프 근거 없음). 먼저 진짜 App 시험으로 센다.
  결정 거리: 같은 뷰의 공간 낱말(-VIEW ? 「종이」 ↔ 뷰 관리자 「배치」 — `app/viewcmds.ts:97`·`:180` — AutoCAD 한국어판 낱말 근거 없음).
- [x] 초점 복귀 감사(465차 — 겹쳐 뜨는 것 12 갈래·닫는 길 46: ① 글 편집기 「형식 더 보기」·휴대폰 「⋯ 도구 더 보기」를 다시 눌러 접으면 사파리 꼴에서 숨은 칸에 남았다 본문으로 →
  그 단추로, ⑤ 편집기 닫기(명령행)·하위 상자 뒤 글 상자 여덟 자리 preventScroll; 메뉴·대화 상자·접힌 패널·시트는 통과; tests/app/focusreturn465.test.ts — 진짜 시작 길, 고치기 전 실패 넷)
- [x] CI: 병합 직후 배포 판정 감사(465차 — 판정 단계가 있는 main 배포 42 가운데 표본 조각 35에서 「no merged」로 다 돈 것 1(0bafde84 #7 — 올리기 15초 더 기다림);
  커밋 글 첫 줄 `(#N)` 대체 길(env로만·숫자만·병합됨·main·병합 커밋 = 이 커밋 — 첫 빈 답 뒤 쉬지 않음, 판정 실패면 시험 길 그대로); tests/provenmerge465.test.ts)
- [ ] 465차에 보고 둔 것 — (1) 다음 차수: 464차 (1) 그대로(다시 그린 뒤 돌려주는 focus 넷·편집기 「형식 더 보기」 aria-expanded는 570차가 마침 — 위 [x]). (2) 판단 거리: 메뉴 단추를 다시 누르면 닫을지(지금은 다시 연다 — W3C APG 메뉴 단추 꼴), 464차 (2) 그대로.
  (3) 결정 거리: 모델리스 팔레트(데스크톱 특성 팔레트·블록 팔레트·설계 센터)를 닫으면 연 단추·명령행으로 돌려줄지(지금은 본문 = 도면 — 255차 판단), 단추 든 알림을 닫은 뒤 초점(연 자리 없음),
  연 곳이 빠진 대화 상자를 닫은 뒤 초점, 464차 (3) 그대로. (4) 사파리·맥 파이어폭스에서 키보드만으로 대화 상자·메뉴를 열고 다시 눌러·Esc로 닫을 때 초점, 병합 뒤 main 배포에서
  판정 단계가 `(#N)` 길로 건너뛰는지 실제 확인은 하지 않음 — 부하로 생략(배포는 리드가 병합 뒤 본다). (5) 464차 (4)·(5) 그대로 — inch·feet 자릿수·실제 서버 주소 열기·휴대폰 큰 DWG 메모리 실기·463차 이하 보고 둔 것
- [x] 시간 재기 감사(466차 — 시계 읽기 파일 36·벽 25·단조 44·대체 8: ① 자동 저장 간격이 벽시계 차이라 시계를 앞뒤로 돌리면 다음 30초 차례에 곧바로 저장 → 단조 시계(performance 없으면 벽);
  ② 도면 변수 날짜·최근 문서·자동 저장본 때·보고 날짜는 벽시계 그대로, ③ 섞어 빼기 0, ⑤ 한쪽 시계만 가짜인 시험 12 어김 0(storagefail400은 두 시계를 함께 옮기게); tests/app/clock466.test.ts)
- [x] CI: 시험 무게표 다시 맞춤(466차 — 460~465차 PR 실행 여섯의 파일별 가장 긴 값, 배정 흉내 = CI; 그 실행 뺀 표로 가장 긴 조각 평균 94.0 → 87.5초·최장-최단 34.9 → 17.5초 — 여섯 모두 줆;
  열쇠 756 → 768·무게 없는 12 → 0)
- [ ] 466차에 보고 둔 것 — (1) 다음 차수: 465차 (1) 그대로(시계 쪽은 어김 하나를 고쳐 남은 후보 없음). (2) 판단 거리: 465차 (2) 그대로. (3) 결정 거리: 465차 (3) 그대로
  (도면 변수 날짜 TDCREATE·TDUPDATE·DATE·CDATE·PLOTSTAMP는 벽시계 — 리드 판단, 바꾸지 않음). (4) 명령 실행·자동 저장 중 시스템 시계를 실제로 바꿔 걸린 시간·저장 간격이 튀지 않는지,
  다음 PR 실행들의 조각 폭 실제 확인은 하지 않음 — 부하로 생략(조각 폭은 리드가 이 PR과 다음 PR에서 본다). (5) 465차 (4)·(5) 그대로 — 사파리 초점·main 배포 판정·inch·feet 자릿수·실제 서버 주소 열기·휴대폰 큰 DWG 메모리 실기·464차 이하 보고 둔 것
- [x] 오류 글의 날 원문 감사(467차 — 오류를 보이는 자리 47(errText 31·errLine 6·failureLine 8·rawMark 2): ② 값이 없는 예외가 「오류: undefined」·「파일을 열지 못했습니다: [object Object]」·빈 까닭으로 → 틀 자리 「—」·「오류: —」·
  이미 있는 「파일을 열지 못했습니다.」(새 원문 0); ① 모르는 날 문장은 447차대로 lang="en"; ③ 망·메모리·조각·저장소·워커 길은 지킴; tests/app/rawerror467.test.ts — 실제 화면 ko·en)
- [x] CI: 시험 조각 폭의 까닭 가름(467차 — #522 조각 파일 시간 합 폭 37.4초 = 러너 CPU 네 가지(같은 일 양 1.57배)가 첫째·준비 8~14초 둘째; CPU 비로 맞추면 7.9초·흉내와 ±4% — 무게표 그대로)
- [ ] 467차에 보고 둔 것 — (1) 다음 차수: errText 틀 자리 31의 메모리·조각 받기 실패를 failureLine(있는 안내 글 한 줄)으로(③ — 381·412차가 명령·저장 길만 옮김), 466차 (1) 그대로.
  (2) 판단 거리: 466차 (2) 그대로. (3) 결정 거리: 모르는 날 문장을 덮을지(447차는 lang="en"으로 둠)·권한/찾을 수 없음 새 원문·내부 꼴 자리 글을 「—」 대신 새 원문(사전 넷)으로 할지·조각 수 늘리기·
  흉내를 「일 양 × CPU 비」로 셈하기, 466차 (3) 그대로. (4) 실제 브라우저에서 저장 공간 가득·워커 막힘·주소 끊김·외부 참조 찾을 수 없음을 만들어 오류 글이 화면 언어로 나오는지,
  다음 PR 실행들의 조각 폭 실제 확인은 하지 않음 — 부하로 생략. (5) 466차 (4)·(5) 그대로 — 시스템 시계 실기·사파리 초점·main 배포 판정·inch·feet 자릿수·실제 서버 주소 열기·휴대폰 큰 DWG 메모리 실기·465차 이하 보고 둔 것
- [x] 영어·독일어 수에 따른 말 꼴 — 배치 갈래(468차 — 455차가 남긴 갈래 가운데 뷰포트·배치 영어 13·독일어 4: 「Created 1 viewports.」·「Added 1 layouts」·「1 Layouts wurden hinzugefügt」 →
  사전이 이미 쓰던 viewport(s)·layout(s)·Layout(s), 열쇠·src·일본어·중국어 바뀜 0; tests/plural468.test.ts — 고치기 전 실패 셋, plural455 배치 줄 0·0)
- [x] CI: 임계 경로 다시 봄(468차 — #523·#522 가장 긴 작업 = 시험 조각 95·91초, 준비 5~10초 — 467차 가름 그대로, 바꿈 0)
- [ ] 468차에 보고 둔 것 — (1) 다음 차수: 455차가 남긴 영어·독일어 복수 꼴 갈래 — 블록 참조·속성 23/23·스타일·선종류 24/20·시간 4/3·쪽 1·바이트 1·도형 5/5·줄 60/60(한 차수에 한 갈래 —
  tests/plural455.test.ts LATER 표), 456차 이름 목록 51자리 nameOrder(지역 인자 없는 15부터), 467차 (1) 그대로. (2) 판단 거리: 467차 (2) 그대로. (3) 결정 거리: 단·복수 열쇠 나누기(PluralRules — 455차),
  동사 수 일치(were·wurden·refer — 괄호 꼴과 함께 둠), 467차 (3) 그대로. (4) 영어·독일어 화면에서 MVIEW·디자인센터로 뷰포트·배치 하나를 만들 때 명령행 글 실제 확인은 하지 않음 — 부하로 생략.
  (5) 467차 (4)·(5) 그대로 — 저장 공간 가득·워커 막힘 오류 글 실기·시스템 시계 실기·사파리 초점·main 배포 판정·inch·feet 자릿수·실제 서버 주소 열기·휴대폰 큰 DWG 메모리 실기·466차 이하 보고 둔 것
- [x] 멈춘 뒤 상태 어김 남은 갈래(469차 — 457차 (1)·458·459차 (1)이 넘긴 일곱을 닫음: PUBLISH·-PLOT PDF 내려받기, PREVIEW·PLOT 「미리보기」 상자, WBLOCK·-WBLOCK 내려받기와 객체 지우기,
  COMPAREEXPORT 스냅샷 탭(워커 문서 닫음), XCOMPARE 다시 읽는 사이 앞 비교 닫힘, PSETUPIN·LAYOUT T·-LAYERSTATE 불러오기 늦은 확정, 이번에 찾은 LAYOUT SA 내려받기 — 워커 일 뒤 신호 확인 13줄;
  tests/app/cancel469.test.ts — 진짜 App, 고치기 전 실패 23)
- [x] CI: 임계 경로 다시 봄(469차 — #524 가장 긴 작업 = 시험 조각 56~82초·validate-mobile 57초, 467차 가름 그대로 — 바꿈 0)
- [ ] 469차에 보고 둔 것 — (1) 다음 차수: LAYERSTATE 관리자 「가져오기」(상자 안 — 상자를 닫거나 탭을 바꾸면 늦게 넣는지), 468차 (1) 그대로(455차 복수 꼴 남은 갈래 —
  블록 참조·속성 23/23·스타일 24/20·시간 4/3·쪽 1·바이트 1·도형 5/5·줄 60/60, 456차 이름 목록 51자리 nameOrder, 467차 (1)). (2) 판단 거리: 멈춘 뒤 바쁨 막이 워커 일이 끝날 때 내려감(457차 판단 그대로),
  NEW 템플릿 파일·XOPEN은 멈춘 뒤에도 새 탭(열기 결정 거리와 함께), 467차 (2) 그대로. (3) 결정 거리: 457차 (3)·468차 (3) 그대로. (4) 큰 도면으로 PUBLISH·WBLOCK 중 Esc를 눌러 내려받기가 없는지
  실제 브라우저 확인은 하지 않음 — 부하로 생략. (5) 468차 (4)·(5) 그대로 — MVIEW 영어·독일어 명령행 실기·467차 이하 보고 둔 것
- [x] 목록이 빈 파일 놓기·LAYERSTATE 관리자 「가져오기」 늦은 넣기(470차 — 파일 꼴 끌기인데 목록이 빈 놓기(약속 파일)가 알림 없이 끝나던 것 → 이미 있는 「파일을 읽지 못했습니다.」 경고,
  469차 (1)의 관리자 「가져오기」를 읽는 사이 닫으면 닫힌 뒤 상태를 넣고 묻는 상자를 띄우던 것 → 넣지 않음; 머리에 적힌 크기로 버퍼를 먼저 잡는 자리 열넷은 이미 막힘·섹션 크기는 앞 차수 판단;
  tests/app/latepick470.test.ts — 진짜 시작 길, 고치기 전 실패 3)
- [x] CI: 임계 경로 다시 봄(470차 — #525 가장 긴 작업 = 시험 조각 72~92초·validate-mobile 57초, 467차 가름 그대로 — 바꿈 0)
- [ ] 470차에 보고 둔 것 — (1) 다음 차수: 468차 (1) 그대로(455차 복수 꼴 남은 갈래 — 블록 참조·속성 23/23·스타일 24/20·시간 4/3·쪽 1·바이트 1·도형 5/5·줄 60/60,
  456차 이름 목록 51자리 nameOrder, 467차 (1)), 모달 상자가 열린 채 파일을 읽는 다른 처리기(`pickFiles(`·`readDrawingFile(`를 부르는 상자 안 단추)가 닫힌 뒤 늦게 넣는지(이번 꼴).
  (2) 판단 거리: R2004·R2007 섹션 크기는 파일에 적힌 대로(src/core/limits.ts — 깨진 크기 칸은 기기가 못 잡으면 메모리 안내), 469차 (2) 그대로. (3) 결정 거리: 빈 놓기 알림을
  새 원문(놓은 항목에서 파일을 받지 못함 — 저장한 뒤 다시 놓거나 파일 열기, 사전 넷)으로 바꿀지, 469차 (3) 그대로. (4) 실제 브라우저에서 메일 첨부를 놓아 알림이 뜨는지·관리자 가져오기 중
  Esc 실제 확인은 하지 않음 — 부하로 생략. (5) 469차 (4)·(5) 그대로 — 큰 도면 PUBLISH·WBLOCK 중 Esc 실기·468차 이하 보고 둔 것
- [x] 기다리는 사이 도면이 바뀐 그림 내보내기·인쇄·붙여넣기(471차 — STEP 359차 꼴: PNGOUT·JPGOUT·BMPOUT·SVGOUT이 그림을 만드는 사이 탭 바꿈·도면 닫기·다른 도면 열기 뒤
  떠난 도면의 그림을 지금 도면 이름으로 내려받고 「저장했습니다」(마지막 도면을 닫았으면 「오류: …」), WMFOUT 내려받기·끝 글, PLOT 「인쇄」 인쇄 창, PASTESPEC 상자·그림 연결이
  그만둔 뒤에도 나오던 것 → 기다린 뒤 신호·같은 도면 확인으로 버림; 470차 (1)의 상자 안 파일 읽기 처리기는 판정 없음(앱 전역 연결·다시 열 때 새로 그림);
  tests/app/lateexport471.test.ts — 진짜 시작 길, 고치기 전 실패 11)
- [x] CI: 임계 경로 다시 봄(471차 — #526 가장 긴 작업 = 시험 조각 69~90초·validate-mobile 70초, 467차 가름 그대로 — 바꿈 0)
- [ ] 471차에 보고 둔 것 — (1) 다음 차수: 468차 (1) 그대로(455차 복수 꼴 남은 갈래 — 블록 참조·속성 23/23·스타일 24/20·시간 4/3·쪽 1·바이트 1·도형 5/5·줄 60/60,
  456차 이름 목록 51자리 nameOrder, 467차 (1)). (2) 판단 거리: 비교 정보·보기 링크 복사는 기다리기 전에 정한 글이라 둠, 470차 (2) 그대로. (3) 결정 거리: 470차 (3) 그대로.
  (4) 실제 브라우저에서 큰 화면 PNG 내보내기 중 탭 바꿈·사파리 붙여넣기 허락 중 탭 바꿈 실제 확인은 하지 않음 — 부하로 생략. (5) 470차 (4)·(5) 그대로 — 469차 이하 보고 둔 것
- [x] 영어·독일어 수에 따른 말 꼴 — 블록 참조·속성 갈래(472차 — 455차가 남긴 갈래 가운데 참조·속성·태그 영어 23·독일어 23: 「Synchronized 1 references in block DOOR.」·
  「1 Attribute geändert.」 → 사전이 이미 쓰던 꼴 reference(s)·attribute(s)·tag(s)·Referenz(en)·Attribut(e)·Tag(s)·「Verbleibende Tags: {0}」, 같은 값 안 뜻 잘못 다섯
  (COUNT 「Block {0} species」 → kind(s), ATTOUT 「Block {0} attributes」, 「Changed {0} properties」, 「external references {1}」, 독일어 「{0} Tags sind bereits vorhanden」 — {0}은 태그 이름);
  열쇠·src·일본어·중국어 바뀜 0; tests/plural472.test.ts — 고치기 전 실패 넷, plural455 블록 참조·속성 줄 0·0; 최근 문서 「모두 지우기」(SKP 364차 꼴)는 열쇠·바이트 읽기·비우기가 한 거래라 어김 없음,
  미리 잡은 큰 배열을 잘라 쥐는 자리(STEP 360차 꼴)는 grep 셋 모두 곧 옮기거나 글로 풀어 없음)
- [x] CI: 임계 경로 다시 봄(472차 — #527 가장 긴 작업 = 시험 조각 52~96초·validate-mobile 65초, 467차 가름 그대로 — 바꿈 0)
- [ ] 472차에 보고 둔 것 — (1) 다음 차수: 455차 복수 꼴 남은 갈래 — 스타일·선종류 24/20·시간 4/3·쪽 1·바이트 1·도형 5/5·줄 60/60(한 차수에 한 갈래 — tests/plural455.test.ts LATER 표),
  456차 이름 목록 51자리 nameOrder, 467차 (1). (2) 판단 거리: 동사 수 일치(were·wurden·haben)는 455차 판단대로 괄호 꼴과 함께 둠, 471차 (2) 그대로. (3) 결정 거리: 단·복수 열쇠 나누기(PluralRules — 455차),
  470차 (3) 그대로. (4) 영어·독일어 화면에서 ATTSYNC·BATTMAN으로 참조 하나를 동기화할 때 명령행 글 실제 확인은 하지 않음 — 부하로 생략. (5) 471차 (4)·(5) 그대로 — 470차 이하 보고 둔 것
- [x] 영어·독일어 수에 따른 말 꼴 — 455차가 남긴 갈래 모두(473차 — 줄 60/60·스타일·선종류 24/20·도형 5/5·시간 4/3·쪽 1/1·바이트 1/1, 열쇠 65:
  「Insert row above: table of 1 rows × 1 columns」·「1 Linien wurden abgerundet.」·「Deleted 1 text styles.」·「1 days 12:00:00」·「every 1 minutes」 → 사전이 이미 쓰던 꼴 row(s)·line(s)·text style(s)·day(s)·
  Zeile(n)·Linie(n)·Textstil(e)·Tag(e) …, 도형 경고 셋은 「명사: {n}」 꼴(낱말 entities·grafische Objekte 그대로), 독일어 바이트는 단위 꼴 「{0} Byte」; 같은 값 안 뜻 잘못 넷
  (독일어 「Zeilen waren」 → Linie(n) wurden, 이어진 객체 간격띄우기 「by {0} lines」·「um {0} Linien」 → chain(s)·Kette(n), 「Draw {1} times」 → 「Draw calls {1}」, 독일어 「Extrahierte …」·「Erstellte …」 어순);
  열쇠·src·일본어·중국어 바뀜 0; tests/plural473.test.ts — 고치기 전 실패 넷, plural455 LATER 표 모두 0 — **455차 복수 꼴 줄기 끝**)
- [x] CI: 임계 경로 다시 봄(473차 — 472차 PR Mobile validation 1분 37초·SEO 48초, main 배포 1분 29초, 467차 가름 그대로 — 바꿈 0)
- [ ] 473차에 보고 둔 것 — (1) 다음 차수: 456차 이름 목록 51자리 nameOrder, 467차 (1). 455차 복수 꼴 갈래 밖에서 같은 꼴이 보이면(「{0} groups」·「{0} records」 꼴 — 455차 셈 밖 명사) 새 갈래로 셈부터.
  (2) 판단 거리: 동사 수 일치(were·wurden — 「1 line(s) were filleted」)는 455차 판단대로 괄호 꼴과 함께 둠, 모든 배치 플롯은 배치 둘 이상에서만 보여도 같은 꼴로 둠, 471차 (2) 그대로.
  (3) 결정 거리: 단·복수 열쇠 나누기(PluralRules — 455차), 470차 (3) 그대로. (4) 영어·독일어 화면에서 표 행 하나 넣기·선 하나 모깎기·선종류 하나 불러오기 명령행 글 실제 확인은 하지 않음 — 부하로 생략.
  (5) 472차 (4)·(5) 그대로 — 471차 이하 보고 둔 것
- [x] 배열 명령의 빠진 번역을 진짜 앱으로 확인(474차 — 285·286차 보고 (1)): ARRAY·ARRAYRECT·ARRAYPOLAR(편집 고리 옵션 모두·그립 모두·연관 예/아니오)·-ARRAY·ARRAYEDIT(소스 → ARRAYCLOSE)를
  영어·독일어 화면에서 돌려 보니 키워드·그립·예/아니오 조각(286차)과 결과 줄의 항목 이름표·배열 유형·「항목은 돌리지 않았습니다.」·ARRAYEDIT 「연관 = 예」(339차)는 한글 0, 남은 것 하나 —
  간격두기(S) 둘째 물음 「행 사이의 거리 지정 <1.5000>:」은 옵션 목록이 없어 App이 표현식(E)을 기본값 뒤에 덧붙여(「… <1.5000> [표현식(E)]:」) 사전 열쇠와 맞지 않았다 →
  물음을 「행 사이의 거리 지정 또는 [표현식(E)] <…>:」로(옆 물음 꼴·AutoCAD 차례), 사전 넷 열쇠 하나 바꿈(9482 그대로); tests/arraywords474.test.ts — 고치기 전 실패 둘(영어·독일어 각 한글 줄 2),
  배열 파일 askNumber 물음은 `[`를 품는다(소스 가드))
- [x] CI: 임계 경로 다시 봄(474차 — 473차 PR Mobile validation 1분 30초·SEO 37초, main 배포 1분 10초, 467차 가름 그대로 — 바꿈 0)
- [ ] 474차에 보고 둔 것 — (1) 다음 차수: ~~옵션 목록 없는 물음에 App.promptOf가 키워드를 덧붙이는 꼴(「… <기본값> [옵션]:」)이 배열 밖 명령에도 있는지 — 덧붙인 꼴은 338차 소스 스캐너(옵션 목록 「[…(X)」이 든 템플릿)가 보지 않는다
  (askNumber 꼴 도우미가 키워드를 더하는 곳을 셈부터)~~ — **475차가 셈·고침**(어김 셋 — STRETCH·PEDIT·UNDO 뒤(B), 정적 가드 askprompt475); 286차 (3) 통째 ↔ 앞 조각 말투(독일어 Reihe ↔ Anordnung, 중국어 배열 낱말, 영어 대문자 Edit); 285차 (2)~(7) 그대로;
  456차 이름 목록 51자리 nameOrder, 467차 (1). (2) 확인 밖: ARRAYPATH(경로 곡선을 화면에서 골라야 함 — 가짜 엔진에 고르기 장면 없음, 286차 소스 시험 몫)·일본어·중국어 화면은 진짜 앱으로 돌리지 않음.
  (3) 결정 거리: 473차 (3) 그대로. (4) 실제 브라우저에서 영어·독일어 ARRAYRECT 간격두기 물음 확인은 하지 않음 — 부하로 생략. (5) 473차 (5) 그대로 — 472차 이하 보고 둔 것
- [x] 옵션 목록 없는 물음에 키워드가 덧붙어 번역이 깨지는 꼴을 명령 전체에서(475차 — 474차 보고 (1)): src 전체 셈(getPoint·getEntity와 감싼 도우미 42 — 고정점, 같은 조건 짝)
  확정 17·후보 15 가운데 어김 셋 — STRETCH 「객체 선택:」+선택 방식 다섯·PEDIT 「폴리선으로 변환하겠습니까? <Y>」·UNDO 뒤(B) 「…확인? <Y>:」 → 474차 꼴 「… 또는 [옵션] <기본값>:」,
  사전 넷 열쇠 9482 → 9490(STRETCH 통째·키워드 넷, PEDIT·UNDO 앞 조각·통째로 옛 둘 바꿈, 휴대폰 <기본값> 단추 「첫 번째 점을 변위로 사용」); tests/askprompt475.test.ts —
  고치기 전 5/5 실패, 정적 가드(글 물음 216 + 도우미 25는 「[」를 품는다)·진짜 앱 영어·독일어 한글 0)
- [x] CI: 임계 경로 다시 봄(475차 — 474차 PR Mobile validation 1분 42초·SEO 43초, main 배포 1분 26초, 467차 가름 그대로 — 바꿈 0)
- [ ] 475차에 보고 둔 것 — (1) 다음 차수: ~~휴대폰 카드 <기본값> 단추의 글(물음 꼬리 「<…>」 안 원문)이 사전에 통째 열쇠가 없어 틀 「{0} 사용」 꼴에 걸리는 자리가 다른 물음에도 있는지
  (475차는 STRETCH·MOVE·COPY의 「첫 번째 점을 변위로 사용」 하나만 — 단추 글 = <> 안 원문을 src에서 모아 네 사전 번역층으로 셈부터)~~ — **476차가 셈·고침**(어김 14, 정적 가드 askcard476);
  474차 (1)의 나머지(286차 (3)·285차 (2)~(7)·456차 nameOrder·467차 (1)) 그대로.
  (2) 정적 가드 밖: 물음 글·키워드가 다른 조건 글로 함께 갈리는 자리(「pts.length < 2」 ↔ 「pts.length >= 2」 등)·소문자 지역 변수 키워드·「../」 경로로 가져온 도우미는 가드가 보지 않는다(475차 셈은 손으로 읽어 어김 0).
  (3) 결정 거리: 473차 (3) 그대로. (4) 실제 브라우저·일본어·중국어 화면의 STRETCH·PEDIT·UNDO 물음 확인은 하지 않음 — 부하로 생략. (5) 474차 (5) 그대로 — 473차 이하 보고 둔 것
- [x] 휴대폰 카드 <기본값> 단추 글의 빠진 번역을 명령 전체에서(476차 — 475차 보고 (1)): src 전체 셈(getPoint·getEntity·getSelection과 감싼 도우미 97 — 고정점, 부르는 자리 갈래 1916의
  단추 글 791) 옵션 단추 어김 0·<기본값> 단추 14가 네 언어 모두 한글을 남김(ZOOM 「실시간」·INSERT Y·Z 축척 「X 축척 비율 사용」·3DFACE·DIM 도면층 「"현재 사용"」·ARRAYPATH·COMPARE·
  -HATCH·-INSERT 속성·-DIMSTYLE·SSX·TORIENT·선택 「전체 공간」·VPLAYER·-WBLOCK) → 사전 넷에 단추 글 통째 열쇠 14(값 = 물음 통째 번역의 <> 안 글), 9490 → 9504;
  tests/askcard476.test.ts — 고치기 전 4/4 실패, 정적 가드(src/app 글 물음의 옵션·<기본값> 단추 글이 네 사전 번역층으로 한글 0)·진짜 앱 영어·독일어 카드 단추 한글 0)
- [x] CI: 임계 경로 다시 봄(476차 — 475차 PR Mobile validation 1분 41초·SEO 35초, main 배포 1분 30초, 467차 가름 그대로 — 바꿈 0)
- [ ] 476차에 보고 둔 것 — (1) 다음 차수: ~~475차 (2)(정적 가드 밖 꼴 셋 — 476차 셈은 어김이 있어 넓히지 않음)~~ — **477차가 넓힘**(새 어김 0, askprompt475), 474차 (1)의 나머지(286차 (3)·285차 (2)~(7)·456차 nameOrder·467차 (1)) 그대로.
  (2) 사전 값 다듬기 거리: 일본어 「X 축척 비율 사용」 물음 통째 값이 셋으로 갈림(Xスケール比率を使用·Xスケール比率の使用·X尺度比の使用 — 단추는 「입력」 물음 꼴),
  중국어 「가장 읽기 쉬운 방향」 값 「读取方向」(물음 통째 값 그대로 — 뜻이 「읽는 방향」), 일본어 「Enter =フィルタから減算」 빈칸 — 단추 값은 물음 통째 값과 같게 두었다.
  일본어 「찾아보기」 값 「参照」는 「참조」 값과 같다(거꾸로 찾기 겹침 — 정적 HTML에 「참조」 글 0이라 둠).
  (3) 정적 가드 밖: 코드가 조각을 이어 만든 물음(「… <」 + 값 + 「>:」)·도우미가 매개변수로 받은 한국어 낱말을 <> 안에 끼우는 꼴은 글 훑기가 보지 않는다(476차 구문 나무 셈은 어김 0).
  (4) 결정 거리: 473차 (3) 그대로. (5) 실제 브라우저·일본어·중국어 화면의 카드 단추 확인은 하지 않음 — 부하로 생략. (6) 475차 (5) 그대로 — 474차 이하 보고 둔 것
- [x] 커서 옆 안내(동적 입력 툴팁)의 빠진 번역을 명령 전체에서(477차 — 476차 「다른 앱 후보」): 앱이 물음에서 「[」부터·끝 쌍점을 잘라 둔 안내 글은 사전에 그 꼴 열쇠가 없어
  영어·독일어 화면에 한국어로 남았다 — 셈(부르는 자리 갈래 1916의 안내 글 1175) 통째는 옮겨지는데 안내만 남는 것 724(「다음 점 지정 또는」·「주석 객체 선택」·「도넛의 중심 지정 <종료>」 등)
  → fileguard.ts uiTextGuarded가 잘라 낸 끝(「 [」·「[」·「:」)을 되붙여 옮긴 뒤 다시 뗌(사전 바꿈 0), 724 → 0; tests/asktip477.test.ts — 고치기 전 3/3 실패(계산 가드 어김 3532)
- [x] 475차 정적 가드 밖 꼴 셋으로 askprompt475 넓힘(477차 — 475차 보고 (2)): 조건으로 함께 갈린 물음·키워드 짝(같은·뒤집은 조건·드모르간·템플릿 안 조건), 소문자 지역 변수 키워드,
  「../」로 가져온 도우미 — 새 어김 0(글 물음 216 → 320·도우미 25 → 154·조건 짝 170·지역 변수 34)
- [x] CI: 임계 경로 다시 봄(477차 — 476차 PR 시험 조각 일곱 1분 10초~1분 32초·Mobile validation 53초·validate 38초, 467차 가름 그대로 — 바꿈 0)
- [ ] 477차에 보고 둔 것 — (1) 다음 차수: ~~통째 물음 자체가 영어·독일어에 한글을 남기는 것 약 열여덟(커서 옆 안내 셈이 찾음 — 기록 줄·휴대폰 카드·명령행도 같음):
  -LAYER 켜기·동결해제·플롯·색상·선종류·선가중치·투명도 「… 도면층의 이름 리스트 입력 또는 <객체 선택>:」(layercmd.ts), -LAYERSTATE 「… 도면층의 이름 리스트 입력:」(layerstate-cmd.ts),
  VPLAYER 「동결할/동결 해제할/재설정할 도면층 이름 입력 또는 <…>:」(vpcmds.ts — 틀이 동사 낱말을 그대로 끼움), ARRAY 그립 「배열 지정 또는 [종료(X)]:」(assocarray-grips.ts),
  PLINE 호 「호의 반지름 지정(방향 전환은 Ctrl 키) <값>:」·「현의 길이 지정(…) <값>:」(draw.ts — 본문 열쇠가 쌍점 붙은 꼴뿐), SSX 「(지금 …)」(express-select.ts) — 셈부터(.runtime/r477/asktip.mjs 꼴)~~
  — **478차가 다시 세고 고침**(진짜 어김 넷 자리 36 물음 — -LAYER·ARRAY 그립·PLINE 호는 부르는 자리가 넘기지 않는 갈래); 476차 (1)의 나머지 그대로. (2) 셈 밖: 일본어·중국어에만 남는 안내 다섯, 앱 코드가 끼우는 틀 낱말(ALIGN 「${서수} 근원점」 등 — 셈의 자리 채움이 만든 거짓 포함).
  (3) 결정 거리: 473차 (3) 그대로. (4) 실제 브라우저·일본어·중국어 화면의 커서 옆 안내 확인은 하지 않음 — 부하로 생략. (5) 476차 (2)·(3) 그대로 — 475차 이하 보고 둔 것
- [x] 통째 물음 자체가 영어·독일어에 한국어 낱말을 남기던 것(478차 — 477차 보고 (1)): 통째 꼴 셈(도우미 조건 갈래를 부르는 자리 인자로 가름·뒤집힌 조건 짝·진짜 값 84로 판정) —
  -LAYERSTATE 편집 이름 리스트 물음 14·VPLAYER 3·SSX 필터 값 16·PEDIT 폭(W) 1(477차 목록 밖) → 사전 넷에 통째 열쇠 31(코드 바꿈 0, 열쇠 9504 → 9535);
  tests/askwhole478.test.ts — 정적 가드 셋(도우미 쌍점 물음·조건 낱말 고르기 템플릿·SSX 이름 표)·진짜 명령, 고치기 전 5/5 실패
- [x] CI: 임계 경로 다시 봄(478차 — 477차 PR #533 시험 조각 일곱 58초~1분 33초·validate-mobile 1분 6초·validate 32초, 467차 가름 그대로 — 바꿈 0)
- [ ] 478차에 보고 둔 것 — (1) 다음 차수: ~~틀 자리 값 낱말 — -LAYER·-LAYERSTATE 색상(C) 물음의 「1 (빨간색)」(layerColorText — 색 1~7 이름), 선가중치(LW) 「기본값」(lineweightText -3)은
  번역층이 틀이 잡은 값을 그대로 끼워 영어·독일어에 한국어 낱말이 남는다(-LAYER ? 표의 색 칸도 같음) — 값 낱말을 옮기는 길(코드)이 든다~~ — **479차가 셈·고침**(-LAYER ? 표는 색 칸만이 아니라 통째); 476차 (1)의 나머지 그대로.
  (2) 셈 밖: 셈 도구는 형을 보지 않아(typescript 7 — JS API 없음) 기본값 인자가 빌 수 있는지 손으로 읽음(18곳 모두 수 — 거짓 갈래), 조건이 다른 글로 갈리는 키워드(배열 펼침·「pts.length === 0」 대 「pts.length」)는 짝을 못 맞춤.
  (3) 결정 거리: 473차 (3) 그대로. (4) 실제 브라우저·일본어·중국어 화면 확인은 하지 않음 — 부하로 생략. (5) 477차 (2)·(5) 그대로 — 476차 이하 보고 둔 것
- [x] 틀 자리에 끼운 값 낱말이 영어·독일어에 한국어로 남던 것(479차 — 478차 보고 (1)): 셈(글 조립 자리마다 값 갈래 — 도우미 return 글·표 찾기·조건 글자를 번역층으로) 「틀은 옮겨지는데 값 낱말이 남는」
  자리 129(거짓 포함) 가운데 -LAYER·-LAYERSTATE 색상·선가중치 물음 넷(「1 (빨간색)」·「기본값」)과 -LAYER ? 표(머리·상태·색·선가중치·플롯 칸 통째) → 도우미가 화면 언어 낱말을 냄
  (layerColorText 이름 매퍼·uiText, 표 상태·플롯은 -LAYER 옵션 번역 낱말 — 사전 바꿈 0, 한국어 화면 글자 바뀜 0); tests/askvalue479.test.ts — 고치기 전 4/4 실패, 정적 가드(src/app 템플릿의 도면층 값 도우미 자리는 uiText)
- [x] CI: 임계 경로 다시 봄(479차 — 478차 PR #534 시험 조각 일곱 1분 8초~1분 36초·validate-mobile 57초·validate 45초, 467차 가름 그대로 — 바꿈 0)
- [ ] 479차에 보고 둔 것 — (1) 다음 차수: ~~같은 꼴의 남은 값 낱말(479차 셈 `.runtime` askvalue 꼴로 다시 셈부터): STATUS(util2-misc — 현재 색상 colorName 색 이름·채우기 줄 on() 켜기/끄기·
  객체 스냅 모드 「없음」, 한계·사용 줄은 padWide로 이은 줄이라 통째 한국어 — 한 차수로), CDORDER colorKeyLabel(edit/express/cdorder — 목록 「1. 빨간색 (1)」·결과 줄 색 순서),
  LAYTRANS 설정 줄 yn() 예/아니오(edit/layertools/translate — edit 층은 번역층을 가져오지 않으니 앱이 매퍼를 넘기는 꼴), 자리 글 「없음」·「(없음)」·「예/아니요」(mlinecmds 616·refedit-ui 193·
  annot2-leader 639·blkcmds-xref 350·filecmds-plot 60·edit/util/audit 111)~~ — **480차가 다시 세고 고침**(STATUS·CDORDER·PLOTSTYLE·MLSTYLE·REFEDIT; STATUS 현재 색상·지시선·XATTACH·
  AUDIT는 실제 글이 이미 옮겨지는 거짓, LAYTRANS는 내려받는 로그 파일이라 화면 밖), 동적 블록 상자 알림 show()(dynblock 422 — 확인 거리); 476차 (1)의 나머지 그대로.
  (2) 셈 밖·주제 꼴 밖: 종류 이름 표(KIND_LABEL·SSX_LABEL·typeLabel·kindLabel·STEPS 등)·LISP 인쇄 꼴(prin1 「<선택 세트: n>」·「<엔티티 이름: …>」)·MSG 표 메시지가 틀 자리에 남는 자리 —
  셈 표만(`.map(…).join(…)` 안 도우미는 셈이 못 봄). (3) 다듬기 거리: 사전 「켜기」 값 Enable·Einschalten(상태 뜻이면 On·Ein — 바꾸면 다른 자리를 흔듦 — 사용자 결정 거리).
  (4) 실제 브라우저·일본어·중국어 화면 확인은 하지 않음 — 부하로 생략. (5) 478차 (2)·(3)·(5) 그대로 — 477차 이하 보고 둔 것
- [x] 479차가 남긴 값 낱말 나머지(480차 — 479차 보고 (1)): 479차 셈을 다시 돌려(124 자리 — 479 뒤 바뀜 0) 목록 자리마다 실제 글로 가름 → STATUS 한계·사용·화면 표시·삽입 기준점은·
  스냅 해상도는·그리드 간격은 줄(통째 한국어)과 현재 공간 값·블록 편집기·두께·채우기 줄 켜기/끄기·객체 스냅 모드, CDORDER 목록·결과 줄 색 이름, PLOTSTYLE 상자 알림·MLSTYLE 설명·
  REFEDIT 경로의 「없음」·「(없음)」·「*여러 값*」·예/아니요를 화면 언어 낱말로(uiText·틀 「{0} 한계」·「{0} 사용」·「(블록 편집기: {0})」에 옮긴 이름, colorKeyLabel 낱말 매퍼,
  켜기/끄기는 상태 낱말 켜짐·꺼짐 — 사전 바꿈 0, 한국어 화면 글자 바뀜 0), 124 → 115; tests/askvalue480.test.ts — 고치기 전 3/4 실패, 정적 가드(479차 도우미 가드 + colorKeyLabel·고친 넷의 값 낱말 자리)
- [x] CI: 임계 경로 다시 봄(480차 — 479차 PR #535 시험 조각 일곱 1분 6초~1분 34초·validate-mobile 1분 3초·validate 30초, 467차 가름 그대로 — 바꿈 0)
- [ ] 480차에 보고 둔 것 — (1) 다음 차수: 479 목록 밖 같은 꼴(이번 셈 자리 목록 — 실제 글로 다시 가름부터): ~~CAL 스냅 물음 「>> 끝점 선택:」(util2-misc 413 — SNAP_NAMES 값)~~ — **490차가 고침**,
  배치 만들기 결과 「(…, 가로)」(filecmds-layout 859)·~~표 방향 「위로/아래로」(tablecmds 878)~~(**741차가 고침**)·시스템 변수 「(읽기 전용)」(sysvars 609)·DIMSTYLE 「 (현재)」(dimstyle 742)·
  붙여넣기 원본 「이 앱 클립보드 비어 있음」(blkcmds-misc 416)·QSELECT 「, 선택 불가」(util2-select 70)·탭 「 · 저장하지 않은 변경 있음」(shell 1879) 등 조건 글자, 동적 블록 「읽기 전용: …」 알림(dynblock 422 —
  이름 칸이 도면 매개변수 이름인지 먼저); 479차 (1)·(2)의 나머지(종류 이름 표·LISP 인쇄 꼴) 그대로.
  (2) 새로 봄: 상자 글 마디가 여러 줄 글(MLSTYLE 설명 — 줄바꿈 든 textContent)을 틀로 옮기면 번역 결과에서 줄바꿈이 빈칸으로 모인다(번역층 셈 — 실기 확인 거리).
  (741차 덧말: 그 설명은 `pre`라 번역층이 아예 건너뛰어 이름표가 한국어로 남던 자리 — 줄마다 옮겨 끼움, 줄바꿈 그대로)
  (3) 결정 거리: LAYTRANS 변환 로그처럼 내려받는 기록 파일의 글은 화면 언어와 상관없이 한국어(전송 보고서와 같은 꼴 — 파일 글 언어를 화면 언어로 할지) — **741차 결정: 화면 언어로**(앱이 짓는 글은 제품 언어, 741차 줄). 479차 (3) 「켜기」 값 그대로.
  (4) 정적 가드 밖: src/app 전체의 템플릿 값 낱말 글자 자리 24(15줄) 가운데 통째 열쇠로 이미 옮겨지는 것이 많아 글 훑기로는 가를 수 없음 — 가드는 고친 넷만.
  (5) 실제 브라우저·일본어·중국어 화면 확인은 하지 않음 — 부하로 생략. (6) 479차 (4)·(5) 그대로 — 478차 이하 보고 둔 것
- [x] CI: 시험 조각 안 차례(481차 — SKP 372차 꼴 먼저 셈): #533~#536 실행 넷의 조각 28개 가운데 20개가 맨 끝에 얇은 i18n-screens327-<언어> 하나만 혼자 돌았다(꼬리 2.3~9.8초 —
  CI 기본 차례가 파일 바이트 큰 것부터라 3~5 KB 파일이 조각 91~106번째). 순서기가 조각 실행에서만 조각 안 차례도 무게 큰 것부터(나눔·로컬 차례 그대로) — 흉내로 가장 늦은 조각 창
  −1.0~−4.6초; tests/order481.test.ts(고치기 전 1/2 실패), 462차 가드 다)를 「조각 없는 실행은 부모 sort」로. 임계 경로 표(가장 큰 단일 단계 = 가장 늦은 조각 vitest 82~88초) — 다른 길은 앞 판단 안, 워크플로 바꿈 0
- [ ] 481차에 보고 둔 것 — (1) 다음 CI 차수: 이 PR과 뒤 차수 PR 실행에서 가장 늦은 조각 vitest가 실제로 주는지(흉내 −1~−5초 — SKP 372차는 흉내 −2.3 ↔ 실제 −5초)와 조각 끝 꼬리가
  사라졌는지(끝 파일 시간·혼자 꼬리 — `.runtime/r481/ci481.mjs`·`sim481.mjs` 꼴). (2) 무게 없는 시험 파일이 weights459 한도 12에 닿아 있다(467~480차 새 시험 12 — 이번 새 시험은 무게를 넣음) —
  다음 새 시험부터는 로컬 2초 밑이어도 무게를 넣거나 리드 CI 차수가 표를 새로 함. (3) 480차 (1)~(6) 그대로 — 479차 이하 보고 둔 것
- [x] CI: 시험 조각 무게표 다시 맞춤(482차 — 481차 (2)): 무게 없는 시험 12(= weights459 한도)를 #533~#537 PR 실행 다섯의 파일별 가장 긴 CI 시간으로 표 통째(그 파일을 바꾼 차수 실행부터의 값만) —
  열쇠 771 → 783·무게 없는 파일 12 → 0, 하나 빼고 맞춘 흉내 조각 시험 합 최장 95.1 → 89.1초·폭 34.1 → 17.4초(다섯 실행 모두 최장·폭이 함께 줆). 한도 12·순서기·워크플로 그대로
- [x] CI: 481차 효과(482차 — 481차 (1)): #537(sort 덮기 뒤 첫 실행)의 가장 늦은 조각 vitest 61초 ↔ #533~#536 82~88초. 조각 끝 i18n-screens327 5/7 → 0/7·혼자 꼬리 ≥ 3초 4~5 → 0.
  날 차이의 많은 몫은 러너(#537에 EPYC 7763 없음 — 같은 내용 파일 시간 합 −10~−17%), 러너를 덜어 낸 조각 창 ÷ (파일 합 ÷ 일꾼) 2.52~2.55 → 2.30(−9%) — 실행 하나라 잡음 큼
- [ ] 482차에 보고 둔 것 — (1) 다음 CI 차수: 새 무게표 첫 실행(이 PR)과 뒤 실행의 조각 폭(흉내 폭 17초 안팎)·481차 꼬리 없음이 이어지는지(`.runtime/r482/reweigh482.mjs` 꼴 — 러너 CPU 섞임을 함께).
  (2) 무게 없는 시험 파일 0 — 새 시험은 로컬 2초 밑이어도 CI 값이 생기면 다음 다시 맞춤에서 넣는다(한도 12 그대로). (3) 481차 (3) 그대로 — 480차 이하 보고 둔 것
- [x] 시작 화면 최근 문서를 탭에 돌아오면 다시 읽음(483차 — NC 362차 꼴, 394차 (1)의 「숨겼다 돌아와도」 몫): 앱의 하나뿐인 숨김 듣개가 다시 보일 때 새 걸이 onShow를 부르고
  시작 화면이 보이면 최근 문서를 다시 읽는다(새 듣개 0, 도면을 보는 동안은 읽지 않음). 전에는 숨긴 사이 다른 탭이 연 문서가 빠지고, 자정을 넘겨 돌아오면 어제 연 파일이 날짜 없이
  「오후 3:00」(같은 날 꼴)로 남았다. tests/recentvisible483(고치기 전 4 가운데 2 실패)
- [ ] 483차에 보고 둔 것 — (1) ~~탭을 숨기지 않고 켜 둔 채 자정을 넘기면 시작 화면 때 글은 여전히 옛 글(394차 (1)의 「켜 둔 채로」 몫 — 다음 자정에 한 번 다시 읽는 시계를 둘지는 다음 후보)~~ — **484차가 고침**.
  (2) 다른 앱 후보: 시작 화면 최근 목록을 숨김 → 보임에 다시 읽는지(NC 362·DWG 483 꼴). (3) 482차 (1)~(3) 그대로 — 481차 이하 보고 둔 것
- [x] 시작 화면 최근 문서 때 글을 켜 둔 채 자정을 넘기면 그 자리에서 다시 씀(484차 — 483차 (1), 394차 (1)의 「켜 둔 채로」 몫): 목록을 그릴 때마다 다음 날 0시(지역 시각) 뒤 1초에
  한 번 울리는 시계를 걸고(앞 시계는 거둠, 빈 목록은 걸지 않음), 울리면 시작 화면이 보일 때만 줄마다 때 글을 그 자리에서 다시 쓰고 다음 자정 시계를 건다(줄을 새로 만들지 않아 키보드 초점 그대로;
  숨었으면 쓰지 않고 다시 걸지 않음 — 열 때 다시 읽음). 전에는 어제 연 파일이 날짜 없이 「오후 3:00」(같은 날 꼴)으로, 해를 넘기면 연도 없이 남았다. tests/recentmidnight484(고치기 전 3/3 실패)
- [ ] 484차에 보고 둔 것 — (1) SKP 378차 꼴(브라우저가 닫은 IndexedDB 연결을 쥔 채 새로 고칠 때까지 저장소 기능이 모두 실패)은 DWG에 없음 — 최근 문서·글꼴 저장소·자동 저장 셋 모두
  부를 때마다 새로 열고 일이 끝나면 닫는다(쥔 연결 0 — 484차 셈). (2) 여러 탭: 다른 탭의 설정 묶음·팔레트 폭·플롯 스탬프·도면 배경색은 396·406차 「둠」 그대로. 시작 화면을 두 창에 함께
  띄워 둔 채(둘 다 보임) 한 창에서 최근 문서를 지우면 다른 창은 숨겼다 보이거나 다시 열 때까지 옛 목록(storage 사건 없음 — IndexedDB) — 판단 거리(BroadcastChannel 새 듣개).
  (3) 잠든 동안 시계가 멈추는 브라우저는 깨어 탭이 다시 보일 때(483차) 맞춘다 — 보인 채 잠들고 깨어도 보임 사건이 없는 환경은 잠든 시간만큼 늦게 다시 씀(실기 확인 거리). (4) 483차 (2)·(3) 그대로
- [x] 창·판 끌기 손잡이를 누른 채 탭이 숨으면 끌기를 놓음(485차 — SKP 379차 꼴, 394차 그리기 화면 「숨으면 놓기」의 둘째 장부): 디자인센터·블록 팔레트 머리·팔레트 크기·
  글 편집기 폭 손잡이 넷이 ui/dom.ts holdDrag 하나로 — 숨김(setTabHidden)·다시 누름에 남은 끌기를 취소로 끝내고, 두 머리는 취소도 본다. 전에는 숨었다 돌아와 단추 없이 지나기만 해도
  창이 커서를 따라다니고 MTEXT 폭이 바뀌었으며, 팔레트 손잡이는 한 번 누르면 두 칸 뛰었다. tests/holddrag485(고치기 전 3/3 실패)
- [ ] 485차에 보고 둔 것 — (1) 다음 후보: 480차 (1) 번역 몫(동적 블록 「읽기 전용: …」 알림 — 이름 칸이 도면 매개변수 이름인지 먼저·종류 이름 표·LISP 인쇄 꼴 — 479 askvalue 셈 도구를 넓혀 실제 글로 다시 가름부터).
  (2) 실제 휴대폰·태블릿에서 손잡이를 누른 채 앱을 바꿨다 돌아오는 확인은 하지 않음(실기 확인 거리 — 브라우저가 떼기·취소를 보내는지에 따라 다름). (3) 484차 (2)~(4) 그대로
- [x] 영어·독일어 화면에서 고친 도면 탭의 풍선 글 「· 저장하지 않은 변경 있음」이 한국어로 남던 것(486차 — 480차 (1) 「탭 · 저장하지 않은 변경 있음」, 480차 셈 도구로 다시 셈:
  번역층 세 길 모두 한국어 1 자리): 사전 넷에 틀 열쇠 「{0} · 저장하지 않은 변경 있음」(값 = 있는 조각 열쇠 값 앞에 {0}, 코드 바꿈 0 — 한국어 화면 그대로, 열쇠 9,535 → 9,536).
  STEP 372차 꼴(끊긴 때 단추 없는 알림)은 DWG에 끊긴 때 단추를 빼는 갈래가 없어 0. tests/tabtitle486(고치기 전 2/4 실패)
- [ ] 486차에 보고 둔 것 — (1) 다음 후보: 480차 (1) 나머지 — 붙여넣기 원본 「이 앱 클립보드 비어 있음」(blkcmds-misc — 명령행·상자 길 한국어, ui 길은 옮겨짐: 어느 길로 보이는지부터)·
  종류 이름 표·LISP 인쇄 꼴·CAL 스냅 물음 등. 동적 블록 「읽기 전용: …」·QSELECT 「, 선택 불가」·「 (현재)」 넷은 다시 세어 0(머리·조건 글자는 옮겨짐 — 남은 것은 도면 매개변수 이름·값).
  (2) 실제 브라우저·일본어·중국어 화면 확인은 하지 않음 — 부하로 생략. (3) 485차 (2)·(3) 그대로
- [x] 영어·독일어 화면에서 배치 마법사(LAYOUTWIZARD) 상자 머리의 단계 이름(여덟 가운데 일곱)과 마침 쪽 요약의 끼운 낱말(플롯 장치 「없음」·SVG 설명·뷰포트 종류·「맞춤」·
  「, 위치는 배치에서 지정」)이 한국어로 남던 것(487차 — 486차 「다른 앱 후보」 꼴을 앱 전체 조건 상태 조각 13줄로 다시 세어 이 상자만 어김): 끼우는 낱말을 uiText로 화면 언어
  낱말로 끼움(479차 길 — 사전 바꿈 0, 한국어 화면 그대로; data-i18n-ui-copy는 「: 」로 나눠 용지 줄까지 되돌려 버림). 「이 앱 클립보드 비어 있음」은 닿지 않는 꼴이라 0.
  tests/layoutwizard487(고치기 전 2/3 실패)
- [ ] 487차에 보고 둔 것 — (1) 다음 후보: 480차 (1) 나머지(종류 이름 표·LISP 인쇄 꼴·CAL 스냅 물음 등). (2) 마법사 단계 「방향」의 영어 값 Direction(AutoCAD 영어판은 Orientation —
  홀로 쓴 「방향」 값은 다른 자리도 써서 바꾸면 그 자리 뜻도 바뀜: 마법사만 「용지 방향」 꼴 새 원문으로 나눌지는 판단 거리). (3) 마법사가 열린 채 언어를 바꾸면 끼운 낱말은 다음
  쪽을 그릴 때까지 앞 언어(모달 상자라 언어 메뉴에 닿기 어려움 — 실기 확인 거리). (4) 486차 (2)·(3) 그대로
- [ ] 488차에 보고 둔 것 — (1) ~~다음 후보: 대화 상자·팔레트 칸을 numOf·parseDecimal 없이 `Number(<칸>.value)`로 바로 읽는 자리 14줄(13파일 — 도면 비교 설정·필드·블록 정의·표 칸 팔레트·
  도면층 상태·여러 줄 스타일·치수 스타일·팔레트·셸·글 편집기·색 고르기·문자 스타일 상자 등; `grep -rnE 'Number\([A-Za-z_.]+\.value(\.trim\(\))?\)' <뿌리>/src/app`) — 뒤에서 유한 값을
  거르는지는 세지 않음(자리마다 먼저 셈).~~ — **489차가 셈·고침**(숫자 든 이름까지 17줄 — 틀린 값이 들어가던 일곱 줄만 parseDecimal로, select·range·보이기만 열 줄은 그대로; tests/numfield489). (2) 459차 (1) Esc 수식 키는 지금 29줄(`key === 'Escape'`·`!==` 가운데 수식 키 낱말 없는 줄 — 명령 취소 길이 섞인 거짓 갈래 포함, Shift+Esc가
  무엇을 해야 하는지 판단 거리 섞임). (3) 403차 (2)·(3) 그대로
- [x] 대화 상자 칸을 비우면 0, 0x10을 치면 16이 도면·설정에 들어가던 일곱 칸(489차 — 488차 (1) 다음 후보를 숫자 든 칸 이름까지 17줄로 다시 셈): 도면 비교 설정 허용 오차(빈칸 → COMPARETOLERANCE 0)·
  도면층 상태 편집 투명도(빈칸 0%·0x10 16%)·여러 줄 스타일 편집 요소 간격띄우기(빈칸 0·0x10 16)와 마구리 각도(0x10 16°)·색 선택 색인 번호(0x10 색 16)·여러 줄 문자 편집기 기울기 각도(빈칸 0·0x10 16°)·
  폭 비율·자간(0x 꼴)을 403차 규칙 parseDecimal로 — 있던 거름 갈래(되돌림·알림·서식 그대로)로 감, 전각 숫자·독일어 0,25는 새로 읽음, 한국어 화면 그대로. select 여덟·range 하나·
  QuickCalc 보이기만 하나는 틀린 값이 들어가지 않아 그대로(정적 가드가 이 열 줄만 허용). tests/numfield489(고치기 전 6/6 실패)
- [ ] 489차에 보고 둔 것 — (1) 다음 후보: 403차 (2) — 비교 허용 오차·투명도·색인 번호 칸은 받지 않는 값을 알림 없이 칸만 되돌린다(여러 줄 스타일·문자 편집기는 알림). 알릴지·어떤 글인지는
  판단 거리 섞임(새 원문이면 사전 넷). (2) 실제 브라우저의 number 칸(허용 오차)은 지역 소수점 입력을 브라우저가 먼저 거르므로 독일어 화면 0,5가 어떻게 오는지는 실기 확인 거리.
  (3) 488차 (2)·(3) 그대로
- [x] 영어·독일어 화면에서 CAL 점 고르기 물음의 스냅 이름이 한국어로 남던 것(490차 — 480차 (1) 「CAL 스냅 물음」, 작업자가 고름 — 다시 셈 1자리: 같은 파일 STATUS 줄은 이미 uiText):
  end·mid·cen·int·nea·qua·per·ins·nod·tan·app 열하나의 물음 「>> {0} 선택:」 틀에 날 한국어 이름을 끼워 「>>끝점 Select:」 꼴(물음 줄·기록 줄·휴대폰 카드·커서 옆 안내 — 44)이던 것을
  화면 언어 낱말로 끼우고 물음이 떠 있는 동안 언어를 바꾸면 다시 만듦(479차 uiText·341차 relabel 길 — 사전 바꿈 0, 한국어 화면 그대로). tests/calsnap490(고치기 전 3 가운데 2 실패)
- [ ] 490차에 보고 둔 것 — (1) 다음 후보: 480차 (1)의 다른 조건 글자 — 시스템 변수 「(읽기 전용)」(sysvars 540·609)·표 방향 「위로/아래로」(tablecmds 878)·배치 만들기 결과 「(…, 가로)」(filecmds-layout —
  지금 grep 꼴이 바뀜, 다시 찾기부터)를 사전 틀 열쇠와 줄마다 대조해 실제로 남는지부터; 464차 (1)의 날 `${…scale}` 숫자 템플릿 다섯(hatchcmd·annot2-leader·hatchedit·filecmds-layout·편집기 캐시 열쇠 — 1e-7 축척이 실제로 오는지부터).
  (2) 판단 거리: 영어·독일어 사전 값 「>>{0} Select:」·「>>{0} Wählen Sie:」의 빈칸·낱말 차례(AutoCAD 영어판 「>> Select entity for END snap:」 — 값을 바꿀지). (3) 실제 브라우저에서 CAL 물음이 떠 있는 동안
  언어를 바꾸는 확인은 하지 않음(실기 확인 거리 — 시험은 relabel 함수와 341차 가드로). (4) 489차 (1)~(3) 그대로
- [x] 물음 틀 자리에 한국어 이름 표 값을 uiText 없이 끼우는 꼴 전체 셈(491차 — 리드가 정함, 490차 꼴): 물음 글의 이름 표 값 자리 33(옵션 6·기본값 21·머리 6)과
  물음 도우미 매개변수 자리를 부르는 곳(표·함수 값 0·날 글 87)을 실제 값으로 영어·독일어로 옮겨 한글 남음 0 — 490차 CAL 스냅 이름이 마지막 하나. 고칠 물음 0이라
  가드만: tests/askname491(물음 머리 자리는 통째 열쇠 자리 표 여섯에만·값마다 한글 0, 490차 앞 줄을 잡는 가드 자체 시험 — calsnap490 SNAP_NAMES 가드를 모든 이름 표로)
- [ ] 491차에 보고 둔 것 — (1) 물음 밖 같은 꼴 16자리는 492차가 실제 표시 길로 다시 세어 고침(아래 492차 줄). (2) 490차 (1)~(4) 그대로
- [x] 물음 밖(상자 이름표·aria-label·명령행 결과 줄) 템플릿에 한국어 이름 표 값을 끼우는 꼴(492차 — 리드가 정함, 491차 (1)): 16자리를 실제 표시 길(번역층 글 통째 translate·
  명령행 translateTail)로 다시 세어 영어·독일어 한글 남음 13(보임 6 — OVERKILL 「무시: {0}」·STANDARDS 「{0} 표준」·CHECKSTANDARDS 문제 글 둘·특성 창 「배열({0})」·XBIND 「결합됨: {0}.」 ·
  화면 읽개 7 — STANDARDS aria-label·TABLESTYLE 셀 칸 aria-label 여섯)을 표 값 uiText로 고침(사전 바꿈 0). 자동 구속 「{0} 적용」(닿는 값 아홉 통째 열쇠)·DESIGNCENTER 「{0} 추가(A)」는 0,
  ETRANSMIT 보고서는 화면 밖. 가드: tests/formname492(물음 밖 머리 자리 날 이름 표 값은 KNOWN 22자리에만·값마다 한글 0 — askname491을 물음 밖으로 넓힘)
- [ ] 492차에 보고 둔 것 — (1) 판단 거리: uiText로 끼운 낱말은 사전 값 그대로라 영어 「Layers Standard」(「도면층」 = Layers)·「array(Rectangle)」·「Bound: block 2.」처럼
  대소문자·단수/복수가 둘레 글과 어긋남(낱말 값 또는 틀 값을 다듬을지 — 다른 자리에 같은 열쇠가 쓰여 값 바꿈은 넓게 흔듦). (2) 실기 확인 거리: 상자가 열린 채 화면 언어를 바꾸면
  uiText로 끼운 낱말은 열 때 언어로 남는다(상자는 모달 — 언어 메뉴를 누를 수 있는지부터). (3) ETRANSMIT 보고서 글 언어는 480차 결정 거리 그대로. (4) 셈 도구는 표 전체 값을 끼워 보므로
  닿지 않는 값이 「샘」으로 나온다(이번 자동 구속 「고정·부드럽게·대칭 적용」 — 셈마다 닿는 값을 코드로 확인)
- [x] 나올 수 없는 배치 값(±1E300 꼴 — 블록 참조 삽입점·배율·블록 기준점·안쪽 참조 배율·MINSERT 간격)이 범위를 1E300까지 키워 줌 맞춤이 멀쩡한 객체를 한 점으로 만들던 것(493차 —
  리드가 정함, SKP 386~388·STEP 378·379 꼴): 합성 DXF 변환 칸 셈 86 + 대조 9(앱 워커 길)에서 범위 > 1E30 26·화면 Float32 좌표 무한 15 → 블록 참조 칸 배치 행렬 x'·y' 줄이
  유한하고 |값| ≤ 2^64가 아니면 그 칸만 빼고 entity.failed 경고(새 원문 0) → 26 → 8·15 → 5, 대조 어김 0. 시험: tests/robust/placement493
- [ ] 493차에 보고 둔 것 — (1) 블록 밖 객체의 좌표·크기 칸 ±1E300 — 494차가 함(아래 줄). (2) 셈이 보지 않은 변환 길: ACAD_TABLE·치수 블록(build.ts의
  다른 블록 내용 부름 — blockContents 넷)·뷰포트 축척(메인 스레드 배치 길 — 워커 셈 밖)·DWG 이진 입력(읽기가 다른 기본값을 둘 수 있음). (3) 2^64 밑이어도 1E19 꼴 삽입점은 범위를
  키운다(나올 수 없는 값만 뺀다는 2026-11-02 지시 — 상한을 낮출지는 판단 거리)
- [x] 블록 밖 객체의 나올 수 없는 좌표·크기(±1E300 꼴 — 원 중심·반지름·글 삽입점·높이·폭·선 끝점·호·폴리선 정점·폭·해치 경계·타원 중심·장축·비·스플라인 조정점)가 범위를 1E300까지
  키워 줌 맞춤이 멀쩡한 객체를 한 점으로 만들던 것(494차 — 리드가 정함, 493차 남은 (1)): 셈 84 + 대조 18(앱 워커 길)에서 범위 > 1E30 33·화면 좌표 무한 26 → 최상위 객체를 마감할 때
  (closeEntity — 모든 종류가 같은 객체 상자를 키우므로 한 곳) 상자가 ±2^64 밖이면 그 객체만 빼고 entity.failed 경고(새 원문 0) → 33 → 0·26 → 0, 대조 어김 0. 시험: tests/robust/entitycoord494
- [ ] 494차에 보고 둔 것 — (1) 블록 안 객체가 나올 수 없는 좌표면 그 블록 참조째 빠진다(경고는 냄 — 안쪽 객체 하나만 빼려면 블록 안 객체마다 임시 그림 수·상자를 적어 되돌리는 길이 듦;
  표시 목록 조각에 비교를 넣는 길은 가장 뜨거운 길이라 큰 도면 시간부터 재야 함). (2) 셈이 보지 않은 종류: 여러 줄 글·치수 글·점·솔리드·이미지·외부 참조 삽입점(이미지·외부 참조는
  상자를 키우는지부터)·배치 공간 뷰포트 — 496차가 셈하고 상자 밖 두 갈래(무한선·뷰포트)를 고침(아래 줄). (3) 셈은 DXF 글 입력뿐 — DWG 이진 double(1E300·무한)은 읽기가 다른 기본값을 둘 수 있어 따로 셈 — 497차가 셈하고 조각이 버리던 무한·NaN 갈래를 고침(아래 줄)
- [x] CI: 시험 조각 무게표 다시 맞춤(495차 — 리드가 정함, 482차 꼴): 무게 없는 시험 12(483~494차 새 시험 = weights459 한도)를 #544~#549 PR 실행 여섯의 파일별 가장 긴 CI 시간으로
  표 통째(그 시험 파일 블롭이 지금 머리와 같은 실행의 값만 — 여섯에 값이 없는 entitycoord494 하나만 #550 값) — 열쇠 783 → 795·무게 없는 파일 12 → 0, 하나 빼고 맞춘 흉내 조각 시험 합
  최장 103.5 → 90.1초·폭 40.1 → 14.4초(여섯 실행 모두 최장·폭이 함께 줆). 한도 12·순서기·워크플로 그대로
- [ ] 495차에 보고 둔 것 — (1) 다음 CI 차수: 새 무게표 첫 실행(이 PR)과 뒤 실행의 조각 폭(흉내 폭 14초 안팎)·가장 늦은 조각 vitest(#544~#549 77~86초 — 늦은 조각은 대개 EPYC 7763)를
  `.runtime/r495/reweigh495.mjs` 꼴로(러너 CPU 섞임을 함께). (2) 얇은 i18n-screens327 다섯이 481차 뒤 조각 앞에서 무거운 파일과 겹쳐 돌며 8~11 → 12~17초로 늘었다 — 조각 안 차례를
  다시 볼지는 다음 CI 차수의 실행으로. (3) 무게 없는 시험 파일 0 — 새 시험은 로컬 2초 밑이어도 CI 값이 생기면 다음 다시 맞춤에서 넣는다(한도 12 그대로)
- [x] CI: 시험 조각 무게표 다시 맞춤(506차 — 리드가 정함, 495차 꼴, 한도 막힘 풀기 몫으로만): 무게 없는 시험 10(496~505차 새 시험)을 #555~#560 PR 실행 여섯의 파일별 가장 긴 CI 시간으로
  표 통째(그 시험 파일 블롭이 지금 머리와 같은 실행의 값만 — 여섯에 값이 없는 mtextcols505 하나만 #561 값) — 열쇠 795 → 805·무게 없는 파일 10 → 0. 흉내 값(실제 이득 아님 — NC 378·STEP 388)
  조각 시험 합 최장 102.9 → 93.9초·폭 39.8 → 19.3초. 495차 (1)을 대 봄: 495차 흉내 폭 14.4초 → 그 표로 돈 실제 #555~#560 폭 31.8~48.2초(평균 39.8)·가장 늦은 조각 75.9~82.6초 — 흉내 이득이 나오지 않음. 한도 12·순서기·워크플로 그대로
- [ ] 506차에 보고 둔 것 — (1) 다음 다시 맞춤은 무게 없는 시험 파일이 다시 10 가까울 때(한도 12 그대로 — 표를 새로 해도 조각 폭은 러너 CPU 섞임이 정하므로 이득으로 하지 않는다;
  줄이려면 러너 수 — 사용자 결정 거리). (2) 495차 (2) 그대로 — 얇은 i18n-screens327 다섯(12.4~16.4초)의 조각 안 차례는 실행으로만 다시 본다
- [x] CI: 시험 조각 무게표 다시 맞춤(517차 — 리드가 정함, 506차 꼴, 한도 막힘 풀기 몫으로만): 무게 없는 시험 10(507~516차 새 시험)을 #566~#571 PR 실행 여섯의 파일별 가장 긴 CI 시간으로
  표 통째(그 시험 파일 블롭이 지금 머리와 같은 실행의 값만 — 여섯에 값이 없는 ulclip516 하나만 #572 값) — 열쇠 805 → 815·무게 없는 파일 10 → 0·지운 열쇠 0. 흉내 값(실제 이득 아님)
  조각 시험 합 최장 102.0 → 90.2초·폭 36.6 → 13.4초. 506차 흉내를 대 봄: 506차 흉내 최장 93.9·폭 19.3초 → 그 표로 돈 실제 #566~#571 최장 92.9~108.6(평균 102.0)·폭 25.7~43.1(평균 36.6)초·
  가장 늦은 조각 72.3~82.3초 — 이번에도 흉내 이득이 나오지 않음. 한도 12·순서기·워크플로 그대로
- [ ] 517차에 보고 둔 것 — (1) 다음 다시 맞춤은 무게 없는 시험 파일이 다시 10일 때(한도 12 그대로 — 표를 새로 해도 조각 폭은 러너 CPU 섞임이 정하므로 이득으로 하지 않는다;
  줄이려면 러너 수 — 사용자 결정 거리). (2) 506차 (2) 그대로 — 얇은 i18n-screens327 다섯의 조각 안 차례는 실행으로만 다시 본다
- [x] CI: 시험 조각 무게표 다시 맞춤(528차 — 리드가 정함, 517차 꼴, 한도 막힘 풀기 몫으로만): 무게 없는 시험 10(518~527차 새 시험)을 #577~#582 PR 실행 여섯의 파일별 가장 긴 CI 시간으로
  표 통째(그 시험 파일 블롭이 지금 머리와 같은 실행의 값만 — 여섯에 값이 없는 curvesize527 하나만 #583 값) — 열쇠 815 → 825·무게 없는 파일 10 → 0·지운 열쇠 0. 흉내 값(실제 이득 아님)
  조각 시험 합 최장 105.1 → 91.4초·폭 42.3 → 18.0초. 517차 흉내를 대 봄: 517차 흉내 최장 90.2·폭 13.4초 → 그 표로 돈 실제 #577~#582 최장 97.3~119.6(평균 105.1)·폭 32.9~49.3(평균 42.3)초·
  가장 늦은 조각 77.1~87.6초 — 이번에도 흉내 이득이 나오지 않음. 한도 12·순서기·워크플로 그대로
- [ ] 528차에 보고 둔 것 — (1) 다음 다시 맞춤은 무게 없는 시험 파일이 다시 10일 때(한도 12 그대로 — 표를 새로 해도 조각 폭은 러너 CPU 섞임이 정하므로 이득으로 하지 않는다;
  줄이려면 러너 수 — 사용자 결정 거리). (2) 506차 (2) 그대로 — 얇은 i18n-screens327 다섯의 조각 안 차례는 실행으로만 다시 본다
- [x] CI: 시험 조각 무게표 다시 맞춤(539차 — 리드가 정함, 528차 꼴, 한도 막힘 풀기 몫으로만): 무게 없는 시험 10(529~538차 새 시험)을 #588~#593 PR 실행 여섯의 파일별 가장 긴 CI 시간으로
  표 통째(그 시험 파일 블롭이 지금 머리와 같은 실행의 값만 — 여섯에 같은 블롭 값이 없는 askstring538 하나만 #594 값) — 열쇠 825 → 835·무게 없는 파일 10 → 0·지운 열쇠 0. 흉내 값(실제 이득 아님)
  조각 시험 합 최장 100.7 → 90.8초·폭 38.3 → 19.5초. 528차 흉내를 대 봄: 528차 흉내 최장 91.4·폭 18.0초 → 그 표로 돈 실제 #588~#593 최장 92.7~106.7(평균 100.7)·폭 32.9~46.1(평균 38.3)초·
  가장 늦은 조각 76.2~82.6초 — 이번에도 흉내 이득이 나오지 않음. 한도 12·순서기·워크플로 그대로
- [ ] 539차에 보고 둔 것 — (1) 다음 다시 맞춤은 무게 없는 시험 파일이 다시 10일 때(한도 12 그대로 — 표를 새로 해도 조각 폭은 러너 CPU 섞임이 정하므로 이득으로 하지 않는다;
  줄이려면 러너 수 — 사용자 결정 거리). (2) 506차 (2) 그대로 — 얇은 i18n-screens327 다섯의 조각 안 차례는 실행으로만 다시 본다
- [x] CI: 시험 조각 무게표 다시 맞춤(550차 — 리드가 정함, 539차 꼴, 한도 막힘 풀기 몫으로만): 무게 없는 시험 10(540~549차 새 시험)을 #598~#603 PR 실행 여섯의 파일별 가장 긴 CI 시간으로
  표 통째(그 시험 파일 블롭이 지금 머리와 같은 실행의 값만 — 여섯에 같은 블롭 값이 없는 editheight549 하나만 #604 값) — 열쇠 835 → 845·무게 없는 파일 10 → 0·지운 열쇠 0. 흉내 값(실제 이득 아님)
  조각 시험 합 최장 101.0 → 87.3초·폭 36.1 → 15.4초. 539차 흉내를 대 봄: 539차 흉내 최장 90.8·폭 19.5초 → 그 표로 돈 실제 #598~#603 최장 93.1~107.9(평균 101.0)·폭 30.0~43.0(평균 36.1)초·
  가장 늦은 조각 74.3~84.2초 — 이번에도 흉내 이득이 나오지 않음. 한도 12·순서기·워크플로 그대로
- [ ] 550차에 보고 둔 것 — (1) 다음 다시 맞춤은 무게 없는 시험 파일이 다시 10일 때(한도 12 그대로 — 표를 새로 해도 조각 폭은 러너 CPU 섞임이 정하므로 이득으로 하지 않는다;
  줄이려면 러너 수 — 사용자 결정 거리). (2) 506차 (2) 그대로 — 얇은 i18n-screens327 다섯의 조각 안 차례는 실행으로만 다시 본다
- [x] CI: 시험 조각 무게표 다시 맞춤(561차 — 리드가 정함, 550차 꼴, 한도 막힘 풀기 몫으로만): 무게 없는 시험 10(551~560차 새 시험)을 #609~#614 PR 실행 여섯의 파일별 가장 긴 CI 시간으로
  표 통째(그 시험 파일 블롭이 지금 머리와 같은 실행의 값만 — 여섯에 같은 블롭 값이 없는 basepoint560·numfmt464 둘만 #615 값) — 열쇠 845 → 855·무게 없는 파일 10 → 0·지운 열쇠 0. 흉내 값(실제 이득 아님)
  조각 시험 합 최장 100.4 → 91.1초·폭 35.4 → 16.7초. 550차 흉내를 대 봄: 550차 흉내 최장 87.3·폭 15.4초 → 그 표로 돈 실제 #609~#614 최장 94.1~107.1(평균 100.4)·폭 30.6~41.6(평균 35.4)초·
  가장 늦은 조각 75.8~83.8초 — 이번에도 흉내 이득이 나오지 않음. 한도 12·순서기·워크플로 그대로
- [ ] 561차에 보고 둔 것 — (1) 다음 다시 맞춤은 무게 없는 시험 파일이 다시 10일 때(한도 12 그대로 — 표를 새로 해도 조각 폭은 러너 CPU 섞임이 정하므로 이득으로 하지 않는다;
  줄이려면 러너 수 — 사용자 결정 거리). (2) 506차 (2) 그대로 — 얇은 i18n-screens327 다섯의 조각 안 차례는 실행으로만 다시 본다
- [x] CI: 시험 조각 무게표 다시 맞춤(574차 — 리드가 정함, 561차 꼴, 한도 막힘 풀기 몫으로만): 무게 없는 시험 10(562~573차 새 시험)을 #622~#627 PR 실행 여섯의 파일별 가장 긴 CI 시간으로
  표 통째(그 시험 파일 블롭이 지금 머리와 같은 실행의 값만 — 여섯에 같은 블롭 값이 없는 listkeys573·idref448·hovercontent351 셋만 #629 값) — 열쇠 855 → 865·무게 없는 파일 10 → 0·지운 열쇠 0. 흉내 값(실제 이득 아님)
  조각 시험 합 최장 104.6 → 93.4초·폭 43.6 → 21.2초. 561차 흉내를 대 봄: 561차 흉내 최장 91.1·폭 16.7초 → 그 표로 돈 실제 #622~#627 최장 99.5~109.4(평균 104.6)·폭 36.6~49.2(평균 43.6)초·
  가장 늦은 조각 76.1~87.4초 — 이번에도 흉내 이득이 나오지 않음. 한도 12·순서기·워크플로 그대로
- [ ] 574차에 보고 둔 것 — (1) 다음 다시 맞춤은 무게 없는 시험 파일이 다시 10일 때(한도 12 그대로 — 표를 새로 해도 조각 폭은 러너 CPU 섞임이 정하므로 이득으로 하지 않는다;
  줄이려면 러너 수 — 사용자 결정 거리). (2) 506차 (2) 그대로 — 얇은 i18n-screens327 다섯의 조각 안 차례는 실행으로만 다시 본다
- [x] CI: 시험 조각 무게표 다시 맞춤(584차 — 리드가 정함, 574차 꼴, 한도 막힘 풀기 몫으로만): 무게 없는 시험 9(575~583차 새 시험)를 우리 PR 실행 여섯(#634·#635·#636·#637·#639·#640)의 파일별 가장 긴 CI 시간으로
  표 통째(그 시험 파일 블롭이 지금 머리와 같은 실행의 값만 — 여섯에 같은 블롭 값이 없는 mlsplinearrow583 하나만 #641 값; 다른 세션 PR 실행은 셈 밖, tests/convert/* 열쇠는 그대로) — 열쇠 873 → 882·무게 없는 파일 9 → 0·지운 열쇠 0.
  흉내 값(실제 이득 아님) 조각 시험 합 최장 109.3 → 98.5초·폭 43.4 → 18.9초. 574차 흉내를 대 봄: 574차 흉내 최장 93.4·폭 21.2초 → 그 표로 돈 실제 #634~#640 최장 106.8~112.5(평균 109.3)·폭 32.1~51.1(평균 43.4)초·
  가장 늦은 조각 83.1~88.4초 — 이번에도 흉내 이득이 나오지 않음. 한도 12·순서기·워크플로 그대로
- [ ] 584차에 보고 둔 것 — (1) 다음 다시 맞춤은 무게 없는 시험 파일이 다시 10 가까울 때(한도 12 그대로 — 표를 새로 해도 조각 폭은 러너 CPU 섞임이 정하므로 이득으로 하지 않는다;
  줄이려면 러너 수 — 사용자 결정 거리). (2) 506차 (2) 그대로 — 얇은 i18n-screens327 다섯의 조각 안 차례는 실행으로만 다시 본다
- [x] CI: 시험 조각 무게표 다시 맞춤(593차 — 리드가 정함, 584차 꼴, 한도 막힘 풀기 몫으로만): 무게 없는 시험 8(585~592차 새 시험)을 우리 PR 실행 여섯(#644·#645·#646·#647·#649·#650)의 파일별 가장 긴 CI 시간으로
  표 통째(그 시험 파일 블롭이 지금 머리와 같은 실행의 값만 — 여섯에 같은 블롭 값이 없는 mtextcolwrap592 하나만 #651 값; 다른 세션 PR·병합 실행은 셈 밖, tests/commands/*·tests/convert/* 열쇠는 그대로 값만) — 열쇠 885 → 893·무게 없는 파일 8 → 0·지운 열쇠 0.
  흉내 값(실제 이득 아님) 조각 시험 합 최장 107.0 → 91.9초·폭 42.0 → 13.7초. 584차 흉내를 대 봄: 584차 흉내 최장 98.5·폭 18.9초 → 그 표로 돈 실제 #644~#650 최장 85.3~113.1(평균 107.0)·폭 18.0~56.5(평균 42.0)초·
  가장 늦은 조각 66.9~86.0초 — 이번에도 흉내 이득이 나오지 않음. 한도 12·순서기·워크플로 그대로
- [ ] 593차에 보고 둔 것 — (1) 다음 다시 맞춤은 무게 없는 시험 파일이 다시 10 가까울 때(한도 12 그대로 — 표를 새로 해도 조각 폭은 러너 CPU 섞임이 정하므로 이득으로 하지 않는다;
  줄이려면 러너 수 — 사용자 결정 거리). (2) 506차 (2) 그대로 — 얇은 i18n-screens327 다섯의 조각 안 차례는 실행으로만 다시 본다
- [x] CI: 시험 조각 무게표 다시 맞춤(604차 — 리드가 정함, 593차 꼴, 한도 막힘 풀기 몫으로만): 무게 없는 시험 9(594~603차 새 시험)를 우리 PR 실행 여섯(#656·#657·#658·#659·#660·#661)의 파일별 가장 긴 CI 시간으로
  표 통째(그 시험 파일 블롭이 지금 머리와 같은 실행의 값만 — 여섯에 같은 블롭 값이 없는 hatchgripedge603 하나만 #662 값; 다른 세션 PR·병합 실행은 셈 밖, tests/commands/*·tests/convert/* 열쇠는 그대로 값만) — 열쇠 893 → 902·무게 없는 파일 9 → 0·지운 열쇠 0.
  흉내 값(실제 이득 아님) 조각 시험 합 최장 110.4 → 97.5초·폭 43.1 → 18.9초. 593차 흉내를 대 봄: 593차 흉내 최장 91.9·폭 13.7초 → 그 표로 돈 실제 #656~#661 최장 104.0~116.0(평균 110.4)·폭 30.3~50.2(평균 43.1)초·
  가장 늦은 조각 84.4~92.9초 — 이번에도 흉내 이득이 나오지 않음. 한도 12·순서기·워크플로 그대로
- [ ] 604차에 보고 둔 것 — (1) 다음 다시 맞춤은 무게 없는 시험 파일이 다시 10 가까울 때(한도 12 그대로 — 표를 새로 해도 조각 폭은 러너 CPU 섞임이 정하므로 이득으로 하지 않는다;
  줄이려면 러너 수 — 사용자 결정 거리). (2) 506차 (2) 그대로 — 얇은 i18n-screens327 다섯의 조각 안 차례는 실행으로만 다시 본다
- [x] CI: 시험 조각 무게표 다시 맞춤(614차 — 리드가 정함, 604차 꼴, 한도 막힘 풀기 몫으로만): 무게 없는 시험 12(우리 605~612차 새 시험 8 + 다른 세션 새 시험 넷)를 우리 PR 실행 여섯(#668·#670·#671·#672·#673·#674)의 파일별 가장 긴 CI 시간으로
  표 통째(그 시험 파일 블롭이 지금 머리와 같은 실행의 값만 — #674 트리 = main 트리라 여섯에 값 없는 파일 0; 다른 세션 PR·병합 실행은 셈 밖, tests/commands/*·tests/convert/* 열쇠는 그대로 값만, 다른 세션 새 시험 넷은 우리 실행 값으로) — 열쇠 902 → 914·무게 없는 파일 12 → 0·지운 열쇠 0.
  흉내 값(실제 이득 아님) 조각 시험 합 최장 106.2 → 96.2초·폭 38.2 → 18.2초. 604차 흉내를 대 봄: 604차 흉내 최장 97.5·폭 18.9초 → 그 표로 돈 실제 #668~#674 최장 97.5~113.1(평균 106.2)·폭 31.0~45.3(평균 38.2)초·
  가장 늦은 조각 80.1~91.6초 — 이번에도 흉내 이득이 나오지 않음. 한도 12·순서기·워크플로 그대로
- [ ] 614차에 보고 둔 것 — (1) 다음 다시 맞춤은 무게 없는 시험 파일이 다시 10 가까울 때(한도 12 그대로 — 표를 새로 해도 조각 폭은 러너 CPU 섞임이 정하므로 이득으로 하지 않는다;
  줄이려면 러너 수 — 사용자 결정 거리). 다른 세션(도구 쪽·주소로 열기·공유용 HTML·위챗 등)이 무게 없이 더한 시험도 같은 한도에 든다 — 이번 12 가운데 넷이 그것이었다(613차 새 시험이 13번째가 되어 막힘).
  (2) 506차 (2) 그대로 — 얇은 i18n-screens327 다섯의 조각 안 차례는 실행으로만 다시 본다
- [x] CI: 시험 조각 무게표 다시 맞춤(624차 — 리드가 정함, 614차 꼴, 한도 막힘 풀기 몫으로만): 무게 없는 시험 10(우리 613·615~623차 새 시험)을 우리 PR 실행 여섯(#679·#680·#681·#682·#683·#684)의 파일별 가장 긴 CI 시간으로
  표 통째(그 시험 파일 블롭이 지금 머리와 같은 실행의 값만 — 여섯에 같은 블롭 값이 없는 fieldchprop623 하나만 #685 값; 다른 세션 PR 실행은 셈 밖) — 열쇠 914 → 924·무게 없는 파일 10 → 0·지운 열쇠 0.
  흉내 값(실제 이득 아님) 조각 시험 합 최장 110.5 → 97.3초·폭 45.6 → 17.6초. 614차 흉내를 대 봄: 614차 흉내 최장 96.2·폭 18.2초 → 그 표로 돈 실제 #679~#684 최장 107.7~113.2(평균 110.5)·폭 37.8~54.7(평균 45.6)초·
  가장 늦은 조각 83.6~95.2초 — 이번에도 흉내 이득이 나오지 않음. 한도 12·순서기·워크플로 그대로
- [ ] 624차에 보고 둔 것 — (1) 다음 다시 맞춤은 무게 없는 시험 파일이 다시 10 가까울 때(한도 12 그대로 — 표를 새로 해도 조각 폭은 러너 CPU 섞임이 정하므로 이득으로 하지 않는다;
  줄이려면 러너 수 — 사용자 결정 거리). 다른 세션이 무게 없이 더한 시험도 같은 한도에 든다(이번 10 가운데는 0).
  (2) 506차 (2) 그대로 — 얇은 i18n-screens327 다섯의 조각 안 차례는 실행으로만 다시 본다
- [x] CI: 시험 조각 무게표 다시 맞춤(635차 — 리드가 정함, 624차 꼴, 한도 막힘 풀기 몫으로만): 무게 없는 시험 10(우리 625~634차 새 시험)을 우리 PR 실행 여섯(#690·#691·#692·#693·#694·#695)의 파일별 가장 긴 CI 시간으로
  표 통째(그 시험 파일 블롭이 지금 머리와 같은 실행의 값만 — 여섯에 같은 블롭 값이 없는 undoredo634 하나만 #696 값; 다른 세션 PR 실행은 셈 밖) — 열쇠 924 → 934·무게 없는 파일 10 → 0·지운 열쇠 0.
  흉내 값(실제 이득 아님) 조각 시험 합 최장 106.1 → 97.5초·폭 40.7 → 19.2초. 624차 흉내를 대 봄: 624차 흉내 최장 97.3·폭 17.6초 → 그 표로 돈 실제 #690~#695 최장 81.7~113.8(평균 106.1)·폭 15.1~52.0(평균 40.7)초·
  가장 늦은 조각 68.2~92.4초(낮은 한 번 #694 — 러너 묶음 몫, 나머지 다섯 88.0~92.4초) — 이번에도 흉내 이득이 나오지 않음. 한도 12·순서기·워크플로 그대로
- [ ] 635차에 보고 둔 것 — (1) 다음 다시 맞춤은 무게 없는 시험 파일이 다시 10 가까울 때(한도 12 그대로 — 표를 새로 해도 조각 폭은 러너 CPU 섞임이 정하므로 이득으로 하지 않는다;
  줄이려면 러너 수 — 사용자 결정 거리). 다른 세션이 무게 없이 더한 시험도 같은 한도에 든다(이번 10 가운데는 0).
  (2) 506차 (2) 그대로 — 얇은 i18n-screens327 다섯의 조각 안 차례는 실행으로만 다시 본다
- [x] CI: 시험 조각 무게표 다시 맞춤(645차 — 리드가 정함, 635차 꼴, 한도 막힘 풀기 몫으로만): 무게 없는 시험 9(우리 636~644차 새 시험)를 우리 PR 실행 여섯(#700·#701·#702·#703·#704·#705)의 파일별 가장 긴 CI 시간으로
  표 통째(그 시험 파일 블롭이 지금 머리와 같은 실행의 값만 — 여섯에 같은 블롭 값이 없는 lockanno644 하나만 #706 값; 다른 세션 PR 실행은 셈 밖) — 열쇠 934 → 943·무게 없는 파일 9 → 0·지운 열쇠 0.
  흉내 값(실제 이득 아님) 조각 시험 합 최장 111.3 → 96.9초·폭 45.0 → 19.4초. 635차 흉내를 대 봄: 635차 흉내 최장 97.5·폭 19.2초 → 그 표로 돈 실제 #700~#705 최장 109.0~113.8(평균 111.3)·폭 39.9~51.3(평균 45.0)초·
  가장 늦은 조각 89.5~93.2초(평균 91.0 — 여섯 가운데 다섯이 EPYC 7763 러너) — 이번에도 흉내 이득이 나오지 않음. 무게 상위 20에 sweep/sweep이 들고 ui/labelinname353이 빠짐(setupcost463 그대로 통과). 한도 12·순서기·워크플로 그대로
- [ ] 645차에 보고 둔 것 — (1) 다음 다시 맞춤은 무게 없는 시험 파일이 다시 10 가까울 때(한도 12 그대로 — 표를 새로 해도 조각 폭은 러너 CPU 섞임이 정하므로 이득으로 하지 않는다;
  줄이려면 러너 수 — 사용자 결정 거리). 다른 세션이 무게 없이 더한 시험도 같은 한도에 든다(이번 9 가운데는 0).
  (2) 506차 (2) 그대로 — 얇은 i18n-screens327 다섯의 조각 안 차례는 실행으로만 다시 본다
- [x] CI: 시험 조각 무게표 다시 맞춤(654차 — 리드가 정함, 645차 꼴, 한도 막힘 풀기 몫으로만): 무게 없는 시험 8(우리 646~653차 새 시험)을 우리 PR 실행 여섯(#709·#710·#711·#712·#713·#714)의 파일별 가장 긴 CI 시간으로
  표 통째(그 시험 파일 블롭이 지금 머리와 같은 실행의 값만 — 여섯에 같은 블롭 값이 없는 annocopyspace653 하나만 #715 값; 다른 세션 PR 실행은 셈 밖) — 열쇠 943 → 951·무게 없는 파일 8 → 0·지운 열쇠 0.
  흉내 값(실제 이득 아님) 조각 시험 합 최장 102.5 → 94.2초·폭 33.0 → 17.4초. 645차 흉내를 대 봄: 645차 흉내 최장 96.9·폭 19.4초 → 그 표로 돈 실제 #709~#714 최장 81.6~115.7(평균 102.5)·폭 12.2~48.2(평균 33.0)초·
  가장 늦은 조각 70.2~94.8초(평균 85.1) — 낮은 두 번(#710·#712)은 EPYC 7763 러너가 없던 실행이고 7763이 든 넷은 조각 합 최장 108.9~115.7초로 전과 같은 띠(흉내 이득으로 보지 않음 — 러너 몫).
  무게 상위 20에 app/biglist460이 들고 sweep/sweep이 빠짐(setupcost463 그대로 통과). 한도 12·순서기·워크플로 그대로
- [ ] 654차에 보고 둔 것 — (1) 다음 다시 맞춤은 무게 없는 시험 파일이 다시 8~10 가까울 때(한도 12 그대로 — 표를 새로 해도 조각 폭은 러너 CPU 섞임이 정하므로 이득으로 하지 않는다;
  줄이려면 러너 수 — 사용자 결정 거리). 다른 세션이 무게 없이 더한 시험도 같은 한도에 든다(이번 8 가운데는 0).
  (2) 506차 (2) 그대로 — 얇은 i18n-screens327 다섯의 조각 안 차례는 실행으로만 다시 본다
- [x] CI: 시험 조각 무게표 다시 맞춤(664차 — 리드가 정함, 654차 꼴, 한도 막힘 풀기 몫으로만): 무게 없는 시험 9(우리 655~663차 새 시험)를 우리 PR 실행 여섯(#719·#720·#721·#722·#723·#724)의 파일별 가장 긴 CI 시간으로
  표 통째(그 시험 파일 블롭이 지금 머리와 같은 실행의 값만 — 여섯에 같은 블롭 값이 없는 viewlinkbase663 하나만 #725 값; 다른 세션 PR 실행은 셈 밖) — 열쇠 951 → 960·무게 없는 파일 9 → 0·지운 열쇠 0.
  흉내 값(실제 이득 아님) 조각 시험 합 최장 111.6 → 97.8초·폭 42.4 → 16.3초. 654차 흉내를 대 봄: 654차 흉내 최장 94.2·폭 17.4초 → 그 표로 돈 실제 #719~#724 최장 104.5~114.4(평균 111.6)·폭 36.8~48.4(평균 42.4)초·
  가장 늦은 조각 84.5~96.4초(평균 91.6) — 가장 낮은 한 번(#721)은 EPYC 7763 러너가 없던 실행이고 7763이 든 다섯은 조각 합 최장 111.3~114.4초(흉내 이득으로 보지 않음 — 러너 몫).
  무게 상위 20에 ui/labelinname353이 들고 app/biglist460이 빠짐(setupcost463 그대로 통과). 한도 12·순서기·워크플로 그대로
- [ ] 664차에 보고 둔 것 — (1) 다음 다시 맞춤은 무게 없는 시험 파일이 다시 8~10 가까울 때(한도 12 그대로 — 표를 새로 해도 조각 폭은 러너 CPU 섞임이 정하므로 이득으로 하지 않는다;
  줄이려면 러너 수 — 사용자 결정 거리). 다른 세션이 무게 없이 더한 시험도 같은 한도에 든다(이번 9 가운데는 0).
  (2) 506차 (2) 그대로 — 얇은 i18n-screens327 다섯의 조각 안 차례는 실행으로만 다시 본다
- [x] CI: 시험 조각 무게표 다시 맞춤(673차 — 리드가 정함, 664차 꼴, 한도 막힘 풀기 몫으로만): 무게 없는 시험 9(우리 665~672차 새 시험)를 우리 PR 실행 여섯(#727·#728·#729·#730·#731·#732)의 파일별 가장 긴 CI 시간으로
  표 통째(그 시험 파일 블롭이 지금 머리와 같은 실행의 값만 — 여섯에 같은 블롭 값이 없는 둘은 차례대로 mtextexplodeloss671 #733 값·mtextframe672 #734 값; 다른 세션 PR 실행은 셈 밖) — 열쇠 960 → 969·무게 없는 파일 9 → 0·지운 열쇠 0.
  흉내 값(실제 이득 아님) 조각 시험 합 최장 111.7 → 101.9초·폭 39.8 → 18.6초. 664차 흉내를 대 봄: 664차 흉내 최장 97.8·폭 16.3초 → 그 표로 돈 실제 #727~#732 최장 107.1~115.7(평균 111.7)·폭 33.1~47.8(평균 39.8)초·
  가장 늦은 조각 89.9~95.7초(평균 92.0) — 여섯 모두 가장 늦은 조각이 EPYC 7763 러너(흉내 이득으로 보지 않음 — 러너 몫; 664차 전 표의 실제 111.6·42.4와 거의 같음).
  무게 상위 20에 sweep/sweep이 들고 i18n.test가 빠짐(setupcost463 그대로 통과). 한도 12·순서기·워크플로 그대로
- [ ] 673차에 보고 둔 것 — (1) 다음 다시 맞춤은 무게 없는 시험 파일이 다시 8~10 가까울 때(한도 12 그대로 — 표를 새로 해도 조각 폭은 러너 CPU 섞임이 정하므로 이득으로 하지 않는다;
  줄이려면 러너 수 — 사용자 결정 거리). 다른 세션이 무게 없이 더한 시험도 같은 한도에 든다(이번 9 가운데는 0).
  (2) 506차 (2) 그대로 — 얇은 i18n-screens327 다섯의 조각 안 차례는 실행으로만 다시 본다
- [x] CI: 시험 조각 무게표 다시 맞춤(680차 — 리드가 정함, 673차 꼴, 한도 막힘 풀기 몫으로만): 무게 없는 시험 9(우리 674~679차 새 시험)를 우리 PR 실행 여섯(#734·#735·#736·#737·#738·#739)의 파일별 가장 긴 CI 시간으로
  표 통째(그 시험 파일 블롭이 지금 머리와 같은 실행의 값만 — 여섯에 같은 블롭 값이 없는 둘은 차례대로 dimdraw678 #740 값·prestagecancel679 #741 값; 다른 세션 PR 실행은 셈 밖) — 열쇠 969 → 978·무게 없는 파일 9 → 0·지운 열쇠 0.
  흉내 값(실제 이득 아님) 조각 시험 합 최장 109.6 → 98.5초·폭 35.7 → 14.0초. 673차 흉내를 대 봄: 673차 흉내 최장 101.9·폭 18.6초 → 그 표로 돈 실제 #735~#741 최장 103.6~116.1(평균 111.4)·폭 30.7~48.5(평균 39.9)초·
  가장 늦은 조각 89.0~97.2초(평균 93.9) — 일곱 가운데 다섯이 EPYC 7763 러너(흉내 이득으로 보지 않음 — 러너 몫; 673차 전 표의 실제 111.7·39.8과 거의 같음).
  무게 상위 20에 i18n.test가 다시 들고 arraywords474가 빠짐(setupcost463 그대로 통과). 한도 12·순서기·워크플로 그대로
- [ ] 680차에 보고 둔 것 — (1) 다음 다시 맞춤은 무게 없는 시험 파일이 다시 8~10 가까울 때(한도 12 그대로 — 표를 새로 해도 조각 폭은 러너 CPU 섞임이 정하므로 이득으로 하지 않는다;
  줄이려면 러너 수 — 사용자 결정 거리). 다른 세션이 무게 없이 더한 시험도 같은 한도에 든다(이번 9 가운데는 0).
  (2) 506차 (2) 그대로 — 얇은 i18n-screens327 다섯의 조각 안 차례는 실행으로만 다시 본다
- [x] CI: 시험 조각 무게표 다시 맞춤(689차 — 리드가 정함, 680차 꼴, 한도 막힘 풀기 몫으로만): 무게 없는 시험 10(우리 681~688차 새 시험)을 우리 PR 실행 여섯(#743·#744·#745·#746·#747·#748)의 파일별 가장 긴 CI 시간으로
  표 통째(그 시험 파일 블롭이 지금 머리와 같은 실행의 값만 — 여섯에 같은 블롭 값이 없는 셋은 차례대로 clipreps687 #749 값·annofieldpaste688·explodenested688 #750 값; 다른 세션 PR 실행은 셈 밖) — 열쇠 978 → 988·무게 없는 파일 10 → 0·지운 열쇠 0.
  흉내 값(실제 이득 아님) 조각 시험 합 최장 109.6 → 101.3초·폭 39.4 → 16.9초. 680차 흉내를 대 봄: 680차 흉내 최장 98.5·폭 14.0초 → 그 표로 돈 실제 #743~#750 최장 83.1~115.1(평균 107.0)·폭 19.0~50.5(평균 38.3)초·
  가장 늦은 조각 70.9~100.7초(평균 91.1) — 여섯 가운데 다섯의 가장 늦은 조각이 EPYC 7763 러너(흉내 이득으로 보지 않음 — 러너 몫; 680차 전 표의 실제 111.4·39.9와 크게 다르지 않음).
  무게 상위 20에 arraywords474가 다시 들고 sweep/sweep이 빠짐(setupcost463 그대로 통과). 한도 12·순서기·워크플로 그대로
- [ ] 689차에 보고 둔 것 — (1) 다음 다시 맞춤은 무게 없는 시험 파일이 다시 8~10 가까울 때(한도 12 그대로 — 표를 새로 해도 조각 폭은 러너 CPU 섞임이 정하므로 이득으로 하지 않는다;
  줄이려면 러너 수 — 사용자 결정 거리). 다른 세션이 무게 없이 더한 시험도 같은 한도에 든다(이번 10 가운데는 0).
  (2) 506차 (2) 그대로 — 얇은 i18n-screens327 다섯의 조각 안 차례는 실행으로만 다시 본다
- [x] CI: 시험 조각 무게표 다시 맞춤(696차 — 리드가 정함, 689차 꼴, 한도 막힘 풀기 몫으로만): 무게 없는 시험 10(우리 690~695차 새 시험)을 우리 PR 실행 여섯(#751·#752·#753·#754·#755·#756)의 파일별 가장 긴 CI 시간으로
  표 통째(그 시험 파일 블롭이 지금 머리와 같은 실행의 값만 — 여섯에 같은 블롭 값이 없는 다섯(allrange695·msvpfind695·nodocrecall695·direct/viewerr270·workflow-node24-400)은 #757 값; 다른 세션 PR 실행은 셈 밖) — 열쇠 988 → 998·무게 없는 파일 10 → 0·지운 열쇠 0.
  흉내 값(실제 이득 아님) 조각 시험 합 최장 110.5 → 96.2초·폭 38.5 → 16.0초. 689차 흉내를 대 봄: 689차 흉내 최장 101.3·폭 16.9초 → 그 표로 돈 실제 #751~#757 최장 94.6~121.4(평균 111.9)·폭 27.8~50.4(평균 38.6)초·
  가장 늦은 조각 83.4~98.9초(평균 93.4) — 일곱 가운데 다섯의 가장 늦은 조각이 EPYC 7763 러너(흉내 이득으로 보지 않음 — 러너 몫; 689차 전 표의 실제 107.0·38.3과 크게 다르지 않음).
  무게 상위 20 바뀜 없음(setupcost463 그대로 통과). 한도 12·순서기·워크플로 그대로
- [ ] 696차에 보고 둔 것 — (1) 다음 다시 맞춤은 무게 없는 시험 파일이 다시 8~10 가까울 때(한도 12 그대로 — 표를 새로 해도 조각 폭은 러너 CPU 섞임이 정하므로 이득으로 하지 않는다;
  줄이려면 러너 수 — 사용자 결정 거리). 다른 세션이 무게 없이 더한 시험도 같은 한도에 든다(이번 10 가운데는 0).
  (2) 506차 (2) 그대로 — 얇은 i18n-screens327 다섯의 조각 안 차례는 실행으로만 다시 본다
- [x] CI: 시험 조각 무게표 다시 맞춤(704차 — 리드가 정함, 696차 꼴, 한도 막힘 풀기 몫으로만): 무게 없는 시험 9(우리 697~703차 새 시험)를 우리 PR 실행 여섯(#759·#760·#761·#762·#763·#764)의 파일별 가장 긴 CI 시간으로
  표 통째(그 시험 파일 블롭이 지금 머리와 같은 실행의 값만 — 여섯에 같은 블롭 값이 없는 하나(openitems703)는 #765 값; 다른 세션 PR 실행은 셈 밖) — 열쇠 998 → 1007·무게 없는 파일 9 → 0·지운 열쇠 0.
  흉내 값(실제 이득 아님) 조각 시험 합 최장 109.5 → 95.4초·폭 41.8 → 14.3초. 696차 흉내를 대 봄: 696차 흉내 최장 96.2·폭 16.0초 → 그 표로 돈 실제 #759~#765 최장 97.8~120.0(평균 109.1)·폭 28.5~58.3(평균 40.7)초·
  가장 늦은 조각 91.1~98.7초(평균 95.2) — 일곱 가운데 여섯의 가장 늦은 조각이 EPYC 7763 러너(흉내 이득으로 보지 않음 — 러너 몫; 696차 전 표의 실제 111.9·38.6과 크게 다르지 않음).
  무게 상위 20에 sweep/sweep이 다시 들고 ui/labelinname353이 빠짐(sweep은 beforeEach 0 — setupcost463 그대로 통과). 한도 12·순서기·워크플로 그대로
- [ ] 704차에 보고 둔 것 — (1) 다음 다시 맞춤은 무게 없는 시험 파일이 다시 8~10 가까울 때(한도 12 그대로 — 표를 새로 해도 조각 폭은 러너 CPU 섞임이 정하므로 이득으로 하지 않는다;
  줄이려면 러너 수 — 사용자 결정 거리). 다른 세션이 무게 없이 더한 시험도 같은 한도에 든다(이번 9 가운데는 0).
  (2) 506차 (2) 그대로 — 얇은 i18n-screens327 다섯의 조각 안 차례는 실행으로만 다시 본다
- [x] 494차 셈이 보지 않은 종류의 나올 수 없는 좌표·크기(496차 — 리드가 정함, 494차 남은 (2)): 칸 21(여러 줄 글·블록 없는 치수 글 자리·화살 크기·점·$PDSIZE·솔리드·트레이스·3D 면·
  이미지·외부 참조 삽입·무한선·배치 뷰포트) × ±1E300·NaN 글·2E19 = 84 + 대조 14(앱 워커 길 + 화면 뷰포트 길)에서 객체 상자를 키우는 종류는 494차 길로 막힘(어김 0·경고와 함께 빠짐 40),
  상자 밖 두 갈래만 어김 18(무한선 3 — 화면에서 길이 0으로 경고 없이 사라짐, 뷰포트 보기 변환 15 — 화면 좌표 무한·모형이 한 점으로·틀만 빠지고 화면 길에 남음) → 무한선은 객체를 마감할 때
  지나는 점도 보고(dropIfBeyond), 뷰포트는 틀과 layoutViewports가 같은 판정(viewportOk — 2^64)으로 함께 빼고 entity.failed(새 원문 0) → 18 → 2, 대조 어김 0. 시험: tests/robust/entitykinds496
- [ ] 496차에 보고 둔 것 — (1) 뷰포트 폭·보기 높이가 NaN 글(읽기 기본값 0)이면 틀만 남고 화면 길에서 경고 없이 빠진다(0 크기 뷰포트는 원래 그리지 않음 — 경고를 낼지는 판단 거리:
  실제 파일의 0 크기 뷰포트와 가를 길이 듦). (2) $PDSIZE 같은 도면 변수 하나가 나올 수 없는 값이면 점과 블록 없는 치수의 정의점이 함께 커져 모두 경고와 함께 빠진다 — 그 변수만
  기본값으로 둘지(읽기·도면 변수 길). (3) 셈 밖: 뷰포트 비틀림 51·보기 방향 16·배치 용지 크기(PLOTSETTINGS)·$PLIMMIN/MAX. 494차 남은 (1)·(3)(블록 안 객체 하나만 빼기·DWG 이진 double)은 그대로
- [x] DWG 이진 입력의 나올 수 없는 double(497차 — 리드가 정함, 494차 남은 (3)): 저장소 DWG 쓰개가 좌표·크기 double을 거르지 않아 합성 DXF → 칸 바꿈 → AC1018 DWG 쓰기 → DWG 읽기 →
  앱 워커 길로 셈(칸 16 × ±1E300·+무한·NaN = 64 + 대조 11, 읽은 값 = 넣은 값 64/64). ±1E300과 참조·뷰포트·무한선의 무한·NaN은 493·494·496차 길로 막힘, 표시 목록 조각이 유한하지 않은
  좌표를 조용히 버려 상자가 자라지 않는 갈래만 어김 13(선·원·여러 줄 글이 경고 없이 사라짐 11·폴리선 그 변만 빠짐 2) → 객체가 버린 적이 있으면 dropIfBeyond가 그 객체만 빼고
  entity.failed(새 원문 0) → 13 → 0, 대조 어김 0, 정상 표본(합성 도면 DWG 다섯·앱 예제 셋·퇴화 정상 도면 둘) 장면 해시 전후 같음. 시험: tests/robust/dwgdouble497
- [ ] 497차에 보고 둔 것 — (1) 기본값으로 그리는 칸: 여러 줄 글 높이 NaN은 기본 높이로, 블록 참조 배율 NaN은 1로 경고 없이 그린다(빠지지 않음 — 경고를 낼지는 496차 (2)와 같은 판단 거리).
  (2) 셈 밖: DWG 이진의 다른 칸(호 각·타원 비·스플라인 매듭·해치 경계·치수 정의점·이미지·외부 참조·뷰포트 비틀림·헤더 범위)과 다른 쓰기 버전(AC1015·AC1032)·R12 DWG. (3) 이미지 그림
  삼각형·외부 참조 삽입점은 조각 판정 없이 상자만 키운다(외부 참조는 493차 placementOk가 먼저 거름 — 이미지 삼각형의 무한·NaN은 셈 밖). 494차 남은 (1)(블록 안 객체 하나만 빼기)은 그대로 —
  블록 안 무한·NaN도 그 참조째 빠진다(경고는 냄)
- [x] MATCHPROP·특성 팔레트로 치수를 주석으로 바꾸면 축척 배율로 다시 그린 새 `*D` 블록을 쓰고 원래 그림 블록이 쓰이지 않은 채 남던 것(120차 — 다른 치수·레코드가 쓰지 않으면 같은 명령 취소 단계에서 지운다)
- [x] EXPLODE한 주석 객체(120차, Autodesk EXPLODE 도움말: 지금 축척 표현만 분해하고 결과는 주석이 아니다): 분해 결과가 편집 고리에서 다시 주석이 되거나(주석 MTEXT의 TEXT 6,559개 원본)
  주석 스타일 문자로 보여 축척 배율만큼 커지던 것(주석 치수 4,231·다중 지시선 3,661개 등)을 막고, EXPLODE·BURST는 그 공간 주석 축척의 표현을 분해한다
- [ ] 주석이 아닌 블록 안의 주석 객체를 분해하면 지금 축척 레코드 하나만 얻는다(블록 정의 안 객체의 다른 축척 레코드는 옮기지 않는다 — 실제 도면 블록 참조 68개). 주석 블록 참조를 담은 블록·다중 지시선의 블록 내용을 분해한 참조는 블록 정의가 주석이라 편집 고리가 새 주석 참조로 본다(실제 도면에서 주석이 아닌 블록 안의 주석 블록 참조는 0개).
  123차에 다시 잼: 최상위의 주석이 아닌 블록 참조 71개(도면 15) 안의 주석 MTEXT(참조마다 셈) 363개 가운데 레코드가 둘 이상인 것은 38개(나머지는 하나), 주석 속성 정의 61개는 모두 하나다.
  EXPLODE가 이제 속성 정의를 옮기므로(아래) 주석 속성 정의는 표지만 남고 레코드는 옮기지 않는다(확정 고리는 속성 정의에 레코드를 만들지 않는다 — 다시 블록으로 만들어 넣으면 정의 높이를 용지 높이로 본다)
- [x] EXPLODE한 블록의 속성(123차, Autodesk EXPLODE 도움말: 속성이 든 블록을 분해하면 속성 값을 지우고 속성 정의를 다시 보인다): 예전에는 BURST처럼 값 문자를 남기고 상수가 아닌 정의를 버렸다.
  이제 EXPLODE와 분해해 넣기(INSERT 대화 상자의 분해, `-INSERT *이름`)는 블록 정의의 속성 정의를 참조 변환으로 옮기고 속성은 버린다. BURST와 범위·모서리 조회는 값 문자 그대로.
  실제 도면 143개의 최상위 참조 689개: 속성 정의 0 → 3,606개(분해 금지 블록 참조 1개의 16개를 뺀 모두). 참조의 속성 3,692개 가운데 값이 정의 기본값과 다른 것은 1,263개다(값을 남기려면 BURST)
- [ ] MINSERT로 넣은 블록의 EXPLODE: Autodesk EXPLODE 도움말은 MINSERT로 넣은 블록은 분해할 수 없다고 적지만 이 앱은 칸마다 펼친다(123차에 잼 — 실제 도면의 최상위 다중 삽입 1개. 막으면 할 수 있던 일이 줄어 그대로 둔다)
- [ ] 블록 밖의 여러 줄 속성 정의는 기본값(여러 줄 문자)을 그린다(한 줄 정의는 태그). AutoCAD가 무엇을 보이는지 도움말에서 찾지 못했다 — EXPLODE로 나올 수 있는 실제 도면의 여러 줄 정의는 25개
  (124차에 다시 잼: 실제 도면 841개의 최상위 여러 줄 속성 정의는 0개)
- [x] 블록 분해에서 옮길 수 없는 블록 내용(163차, Autodesk EXPLODE 도움말: 블록은 한 단계씩 분해하고, 비균등 축척 블록에서 분해할 수 없는 바디·3D 솔리드·영역은
  "*E" 익명 블록으로 모아 참조하며 모두 그러면 참조를 분해하지 않는다): 원본 ACIS 자료가 있는 영역·3D 솔리드·바디·곡면, 모르는 객체, 고르지 않게 축척한
  원호 정렬 문자를 EXPLODE·BURST·분해해 넣기가 버렸다(내용이 모두 그런 블록은 참조만 지웠다). 이제 분해하지 않고 원본을 남기며 변환 함수의 까닭을 알린다
- [ ] 163차에 보고 두 것(실물 표본·공개 근거 없이는 정하지 못한 것): AutoCAD처럼 옮길 수 있는 내용은 분해하고 옮길 수 없는 것만 "*E" 블록으로 모으기 —
  ACIS 객체를 새 핸들로 복사하면 원본 본문(dwgRaw)이 빠져 R2004+ DWG에는 모서리 3D 폴리선으로 쓰이고 R2013+ 자료 저장소 몫도 핸들에 묶여 값을 잃는다
  (균일 축척에서 AutoCAD는 솔리드를 옮겨 꺼내는데 이 앱은 ACIS 형상을 옮기지 못한다). 모르는 객체(프록시)를 AutoCAD가 분해에서 어떻게 다루는지는 공개 도움말에 없다.
  치수·표 블록 그림의 분해와 범위·모서리 조회는 옮길 수 있는 내용만 쓴다(그런 객체가 든 치수·표 블록 실물을 본 적이 없다)
- [x] R2018 이전 판의 여러 줄 속성(124차, DXF 참조서 ATTRIB의 AcDbXrecord 절과 AutoCAD가 같은 도면을 R2018~R14로 쓴 DWG·DXF 표본): 옛 판은 한 줄 속성 +
  확장 사전의 ACAD_MLATT(MText 플래그·태그·끼운 MTEXT 자료)·ACAD_XREC_ROUNDTRIP(ACAD_MATT_HEIGHT) XRECORD다. 읽은 뒤 R2018 모양(끼운 MTEXT, XRECORD 태그, 본문 글 "")으로 바꾸고
  (예전에는 한 줄 문자와 AutoCAD가 한 줄 꼴에 붙인 태그 `_001`), R2018 아래로 쓸 때 한 줄 꼴 글 = MTEXT 평문과 두 기록을 쓴다(예전에는 DWG가 R2018에서 읽은 속성의 값을 잃고 DXF는 한 줄).
  실제 도면 841개: R2018 꼴 32개(도면 7), 옛 꼴 22개(같은 표본 11판). 여러 줄 속성 도면 18개를 DWG·DXF AC1027·AC1015로 쓰고 다시 읽으면 모두 같다
- [ ] R2018 이전 판 여러 줄 속성의 남은 것(124차): 한 줄 꼴 속성 태그의 `_001`(AutoCAD 표본은 속성에만 붙였다 — 표본 하나라 규칙을 몰라 붙이지 않는다),
  ACAD_MLATT의 잠김(70)·보조 속성(70·340)·맞춤점(10)·주석 축척(40 — 표본은 모두 0·0·없음·1이라 그대로 쓴다)과 주석 여러 줄 속성의 옛 판 레코드, 배경 칸(참조서에는 있고 표본에는 없다),
  여러 문단 값을 한 줄 꼴로 바꾸는 규칙(표본 값은 한 줄 — 지금은 줄을 빈칸으로 잇는다). 실물은 표본 도면 하나(판 11개)뿐이다

## 품질 과제

- [x] 망가진 파일에 대한 견고성(35차): 파일에서 읽은 수가 할당과 반복 수를 정하는 자리를 DWG 컨테이너·객체, 자료 저장소, 표, 블록 펼침, 해치, 스플라인에서 막았다. 한도는 `src/core/limits.ts`, 합성 손상 파일 시험은 `tests/robust`
- [x] 명령을 골라야 닿는 블록 재귀에도 펼침 몫 두기(59차): 객체 범위·모서리·곡선 묶기는 부를 때마다 25만 + 도면 객체 수, 스냅은 커서 자리마다 20만.
  객체 범위는 몫이나 깊이 한도를 넘는 참조를 블록 상자로 낸다(깊이 9 블록 폭탄이 약 2시간에서 1.1초)
- [x] 모서리의 깊이 한도 4, 몫을 넘어 모서리·해치 경계를 펼치지 않았을 때 명령줄 안내(64차): 깊이를 16으로 올리고(일은 59차 몫이 묶는다),
  TRIM·EXTEND는 대상 하나에 모서리 모두가 몫 하나를 함께 쓴다. 몫을 넘으면 TRIM·EXTEND는 명령마다 한 번, HATCH·-HATCH·BOUNDARY·-BOUNDARY는 내부 점마다 알린다
- [x] COUNT가 다중 삽입의 칸을 펼치지 않고 세기(58차): 칸마다 핸들을 쌓지 않고 행 × 열로 더한다. 30000 × 30000 다중 삽입 100개가 1.07초·힙 +1,815MiB에서 0.4ms로
- [x] 최상위 해치의 고리 수 제곱과 무늬 선 수 × 변 수, 다중 지시선이 선종류 표를 훑는 일(61차): 고리 포함 관계를 상자 격자로 거르고(결과는 같다),
  구멍이 512개 넘는 바깥 고리는 구멍 사이 틈에서 칸으로 잘라 채운다(구멍 4만 개 271초 → 0.16초). 채우기 일이 해치 크기에 비례하는 한도를 넘으면 경계만(동심 고리 수천 개).
  무늬 선마다 변을 계수 정렬하고(4.7 → 1.6초) 해치 하나가 장면에 남은 일 + 꼬리를 넘으면 무늬를 멈춘다. 다중 지시선은 선종류를 핸들 표로 찾는다(2.3 → 0.03초)
- [x] 구멍이 많은데 어느 축에도 구멍 사이 틈이 없는 채우기 해치(91차): 영역을 축에 나란한 직선으로 반씩 잘라(가로지른 구멍은 칸 경계 고리에 잇는다)
  정점 256개 이하 칸마다 earcut을 부르고, 자른 칸의 정점 수를 일로 센다. 서로 감싼 ㄱ자 구멍 1,800개 136초 → 0.3초, 돌린 타공판·육각 원 구멍 1만 개는 경계만 → 채움
- [x] 구멍 상자가 서로 겹쳐 덮는 꼴의 고리 포함 관계(92차): 상자 격자가 품지 않는 고리를 견준 일이 고리·정점 수에 비례하는 문턱을 넘고 절반을 넘으면
  변 훑기로 갈아탄다(점을 y 순으로 훑고, 고리 왼쪽 x ~ 변의 큰 x 직사각형이 점을 품는 변만 최댓값 나무로 꺼낸다 — 결과는 같다).
  서로 감싼 ㄱ자 구멍 2,400개·4,800개·2만 개가 경계만 → 채움(포함 관계 일 4,609만 → 98만, 2만 개 32억 → 878만). 정상 꼴과 실제 도면은 갈아타지 않아 일까지 같다
- [x] 구멍이 512개 이하인데 earcut이 모양 탓에 느린 꼴(92차): 구멍이 64개 넘고 구멍 상자가 평균 4겹 넘게 서로 덮으면 칸 자르기로 채운다
  (서로 감싼 ㄱ자 구멍 500개 1.3~1.4초 → 0.02~0.04초). 덮는 정도는 그런 꼴이 24~333, 격자·타공판·육각 원 구멍·별꼴이 0.8 아래, 실제 도면은 구멍 17개까지라 닿지 않는다
- [x] 기운 막대 4,000개(93차): 변 훑기가 점 차례를 띠 32개로 나눠 기운 변을 띠마다 조각으로 자르고, 조각의 큰 x를 그 조각에 든 점의 y에서 잰 변의 x로 좁힌다
  (세로 변은 자르지 않는다 — 결과는 같다). 포함 관계 일 1,620만 → 130만이라 경계만 → 채움(채우기 일 2,381만 / 한도 3,458만), 기운 막대 2,000개 759만 → 65만
- [x] earcut 3.2.4가 돌린 타공판·육각 구멍에서 구멍을 덮는 일(93차): 구멍 변과 다리가 거의 한 줄에 놓여 방향 판정이 반올림에 흔들리면 고리가 스스로 겹쳐
  구멍 일부를 덮는다(92차에는 30도 22 × 22를 "5.7% 빠뜨린다"로 적었으나 실제로는 5.7% 많다). earcut마다 삼각형 넓이와 홀짝 넓이(신발끈 식)를 견주고
  넓이의 100만분의 1을 넘게 다르면 칸으로 잘라 다시 채워 넓이가 맞을 때만 바꾼다. 돌린 타공판·육각 구멍 7,326가지 가운데 어긋난 583가지(최대 +45%)가 모두 맞고,
  실제 도면 841개의 해치는 삼각형까지 같다
- [x] 고리가 변을 함께 쓰는 채우기 해치(94차): 판정 점(첫 변 중점)이 이웃 고리의 변 위라 맞붙은 사각형 12개 가운데 6개가 이웃의 구멍이 되던 꼴.
  판정 점이 다른 고리의 변에서 여유 안인 쌍만 찾아 "넓이가 크고 안쪽 점(가로 주사선의 가장 넓은 안 구간 가운데)을 품으면 품는다"로 다시 판정한다
  (DXF 75 = 0은 odd parity 영역이고 그런 경로는 92 깃발이 External·Outermost라 둘 다 채운다). 같은 고리를 두 번 적은 쌍과 진짜로 엇갈린 쌍은 예전 판정.
  실제 도면 841개에서 바뀐 earcut 호출 90번(도면 11개)이 모두 맞닿은 고리이고 넓이·점 표본이 맞으며, 나머지 도면은 삼각형까지 같다
- [ ] 고리가 서로·스스로 엇갈리는 채우기 해치(93차에 잼, 94차에 남은 것): 실제 도면 6개에서 earcut 19번이 넓이 검사에 걸린다(홀짝 넓이 대비 -78% ~ +49%).
  신발끈 식이 홀짝 넓이가 아니라 다시 채워도 맞지 않아 예전 삼각형 그대로다. 고리를 교점에서 나눠 홀짝 영역을 먼저 구하면 채울 수 있으나,
  AutoCAD가 엇갈린 경계를 그렇게 그리는지 공식 근거를 먼저 찾는다(DXF 참조는 75 = 0을 odd parity라고만 적는다).
  109차에 찾은 것: ObjectARX 참조 AcDbHatch 설명은 고리가 단순·닫힘·연속이고 끝점에서만 스스로 만나야 하며, 여러 고리는 떨어져 있거나 안팎으로 들어 있어야 하고,
  어기면 결과가 예측할 수 없고 일반 해치와 솔리드 채우기 사이에도 다를 수 있다고 적는다(AutoCAD의 경계 검사는 제한적). 엇갈린 고리를 채우는 규칙은 공식 문서에 없어
  고치지 않았다. 고친다면 실물(AutoCAD가 저장한 엇갈린 경계 해치의 그림·넓이)을 근거로 삼아야 한다
- [x] 칸 조각 안의 고리 포함 관계(94차에 남은 것, 95차): 칸 자르기가 늘 [바깥 고리, 그 구멍…]을 받으므로 통째로 남은 구멍은 깊이 1, 직선이 지나 이은 조각은 깊이 0을
  물려받고 구멍마다 품는 조각만 찾는다(판정 점이 조각 변 위면 안쪽 점으로). 바깥 변에 닿은 기운 막대 70개·변을 함께 쓰는 막대 쌍의 돌린 꼴이 넓이 0.4~21% 많던 것이 맞고,
  맞닿지 않은 합성 꼴 51가지는 삼각형이 같으며 일은 줄었다(기운 막대 4,000개 2,424만 → 928만). 실제 도면은 바뀐 호출 0
- [x] 해치 섬 감지 스타일 바깥만(Outer, 75 = 1)·무시(Ignore, 75 = 2)(94차에 남은 것, 95차): 고리 깊이로 바깥만은 깊이 1 이하, 무시는 깊이 0만 남겨 홀짝으로 채운다
  (DXF 참조 "outermost area only"·"through entire area", -HATCH "only the outermost level of the structure"). 경로 깃발은 객체를 골라 만든 해치에서 깊이와 맞지 않아 쓰지 않는다.
  실제 도면 841개에서 섬 안의 섬을 채우던 바깥만 해치 31개(도면 23개)가 바뀌고 넓이·점 표본이 맞으며, 나머지 823개 도면은 버퍼까지 같다
- [x] 바깥 고리와 변 일부를 함께 쓰는 구멍을 돌린 꼴(94·95차에 남은 것, 112차): `earcut`이 구멍을 덮어 넓이가 늘던 꼴(막대 하나 +17%, 네모 구멍 최대 +60%).
  넓이 검사에 걸리고 칸 다시 채우기도 실패한 입력에서 바깥 고리를 반시계·구멍을 시계로 놓고 반대 방향으로 겹치는 변을 지운 뒤 남은 변을 다시 잇는다(`mergeShared` — 구멍이 바깥 고리의 오목한 자리가 된다).
  가로지르는 변이 있으면 지우지 않고, 넓이 검사를 다시 지나야 바꾼다. 합성 5꼴 × 16각도에서 틀린 꼴 25 → 0. 실제 도면 841개 호출 37,901번 가운데 바뀐 호출 1번(자기 변을 되짚는 고리 — 넓이 +0.34% → 홀짝 넓이)
- [ ] 엇갈린 섬의 바깥만 채우기(95차에 남은 것): 깊이 2 고리가 첫 겹 섬 밖으로 나온 해치는 그 띠(고리 둘에 든 곳)도 채운다(실제 도면 해치 하나, 무늬 점 0.18%).
  공식 뜻("고리 하나에만 든 곳")대로 하려면 고리끼리 불리언 연산이 필요하다
- [x] 합법 DWG를 압축 비율로 거부하지 않기(36차): 한도를 형식의 상한 255:1 + 1MiB로 바꾸고 파일에서 푸는 크기의 합으로 묶었다
- [x] 축척 곱이 객체마다 선종류 무늬를 복사하는 일, 자르기 사전 캐시의 큰 사전 공유 줄이기(60차): 무늬는 그리면서 축척을 곱하고(요소 10만 개 선종류의 선 2만 개 22초 → 0.04초), 필터 사전의 SPATIAL 항목은 사전마다 한 번만 찾는다(6.0 → 0.03초)
- [x] 그리기 밖 호출자(객체 스냅 등)의 맞춤점 재계산 줄이기(41차): 스냅·길이·경로·경계가 풀어 둔 곡선을 다시 쓰고, 닫힌 스플라인은 스냅에 곡선을 풀지 않는다
- [x] `finish()` 단계 할당 실패를 장면 전체 실패가 아니게 하기(40차): 버퍼를 못 줄이면 남는 자리째 넘기고, 글리프를 못 묶으면 글자만 뺀다
- [x] 실제 AutoCAD 표로 표 예산 재기(48차): 공개 도면의 표 136개 가운데 가장 큰 표가 399행 × 2열(798칸)이라 문서 예산(100만 칸 이상)에 닿지 않는다
- [ ] 메모리가 적은 기기에서 표 예산 재기
- [x] 표마다 빈 칸 1,024개를 쌓는 입력의 힙 줄이기, 문서 표 칸 예산이 풀지 않은 표도 세는 일(`or.tableCells`) 고치기(63차): 문서 하나의 빈 칸 합을 65,536칸으로 묶어
  표 1,000개(DWG 24KB)가 7.1초·힙 +881MiB에서 0.39초·+58MiB로. 문서 칸 예산에는 푸는 표만 더한다
- [x] 객체 구역이 512MiB를 넘는 DWG를 끝까지 읽기(36차): 비트 위치가 2^32를 넘으면 `>>> 3`이 윗자리를 잃어 구역 앞쪽을 읽었다
- [x] 쓴 DWG가 0 구역 때문에 다시 열리지 않는 일 막기(37차): 건너뛰는 0 페이지의 합을 512KiB로 묶었다
- [x] 다른 프로그램이 0 페이지를 건너뛴 DWG 받기(38차): 형식이 정한 동작이라 파일 한도에 64MiB를 더 받는다
- [x] 파일 용량으로 도면을 막지 않기(39차): 512MB 열기 제한, DXF 300만 객체, DWG 섹션 크기 한도를 없앴다. 이제 막는 값은 브라우저가 잡을 수 있는 버퍼 크기다
- [x] 실제 AutoCAD 파일의 0 페이지 재기(48차): 0 페이지로 빠진 바이트는 파일당 최대 178,176바이트(자료 저장소, Template)라 쓰기의 `ZERO_PAGE_SKIP`(512KiB) 안쪽이다
- [x] 페이지가 3분의 1도 차지 않는 섹션이 있는지 실제 파일로 재기(48차): 663개 파일에서 일은 한도의 33% 이하였고, 그런 섹션은 없었다
- [x] 공개된 실제 도면으로 찾은 DWG 결함(48차): R2007+ 큰 사전을 버림, R2000·R2004로 저장한 4바이트 핸들 객체가 깨짐, 선가중치 0.30mm가 ByBlock이 됨, 페이지 지도가 32KiB를 넘는 도면을 열지 못함
- [x] R12(AC1009) DWG 읽기(49차): 에스토니아 국토청 전국 건물(224MB, 폴리선 92만 개)이 브라우저에서 읽기 5.8초·그리기 1.1초에 열린다. R12 DXF 뷰포트의 MVIEW 보기 정보도 읽는다
- [x] R10(AC1006) DWG 읽기(82차): 공개 형식 설명(dwg_ac1006.ksy, CC0)과 AutoCAD R10 객체별 표본 32개로 R12 리더를 넓혔다. JUMP 객체를 따라 읽는다
- [x] R9(AC1004) DWG 읽기(83차): 공개 형식 설명(dwg_ac1004.ksy, CC0)과 LibreDWG 시험 도면·짝 DXF로 R10 길을 넓혔다(핸들 없음, 선·점 2D, 점마다 Z 플래그, 2D 치수).
  옛 AutoCAD가 쓴 DXF의 `3DLINE`과 EOF 뒤 DOS 파일 끝 표시(Ctrl-Z)도 읽는다
- [x] R2.6(AC1003) DWG 읽기(84차): 공개 형식 설명(dwg_ac1003.ksy, CC0)과 LibreDWG 시험 도면 2개·짝 DXF로 확인하니 객체 배치가 R9와 같다. 머리 끝과 추가 구역만 다르다
- [x] R2.10(AC2.10) DWG 읽기와 R2.x `REPEAT`…`ENDREP`(85차): 배치가 R2.6과 같다. 되풀이 객체는 DWG·DXF 모두 익명 블록 + 배열 블록 참조로 접는다
- [ ] R2.5(AC1002)·R1.x(`AC1.40` 등) DWG: R2.5는 형식 설명만 있고 표본이 없으며, R1.x는 배치가 다르고 LibreDWG 시험 도면 1개뿐이다(지금은 지원하지 않는 판으로 알린다)
- [x] 메인 스레드의 객체 상자를 묶은 형식으로 두기(50차): 상자를 객체로 풀지 않고 고르기 격자도 형식 배열로. 그리스 우수관망(객체 42만 개) 메인 힙 539 → 405MB
- [x] 브라우저에서 569MB 킬시 지도(R2007, 객체 290만 개) 열기(51차): 경량 폴리선·해치 폴리선 경계의 정점을 `Float64Array`로 바꿔 JS 힙 밖에 둔다.
  메인 문서 힙 2,316 → 1,268MiB(경량 폴리선 하나 2,573 → 407B)로 줄어 약 33초에 열리고, 고르기·MOVE·U가 된다
- [x] 객체가 아주 많은 도면의 그리기 일 한도를 객체 수에 맞춰 늘리기(52차): 장면 일 한도를 6천만 고정에서 객체당 50(객체 120만 개 위로)으로.
  킬 지도가 블록 펼침·장면 조각 경고 없이 다 그려진다(조각 6,202만, 표시 목록 1,707MiB)
- [x] 블록 참조 축척 1·여러 줄 문자 방향 X를 얼린 점 하나로 함께 쓰기(96차): 객체 모양을 다시 재니 종류마다 숨은 클래스는 1~2개이고 사전 모드 객체는 없었다.
  객체마다 새로 만드는 작은 객체 가운데 가장 큰 몫이 블록 참조 축척 (1, 1, 1)(킬 지도 86만 개 가운데 99.98%)이었다. 킬 지도 메인 문서 힙 1,272 → 1,152MiB(블록 참조 하나 462 → 334B)
- [x] 묶음을 풀 때 정수는 정수로 돌려주기(96차): 실수 배열에서 읽은 -1이 최적화 단계에 따라 상자 든 실수가 되어 선가중치·투명도 칸이 실수 칸으로 바뀌고,
  그 모양의 모든 객체가 칸마다 실수 상자를 더 들었다(어느 종류가 걸리는지는 JIT 시점에 따름). 킬 지도 1,152 → 1,124MiB, 포르투갈 111.6 → 104.7MiB, 에스토니아 537 → 509MiB
- [ ] 킬 지도 메인 힙의 남은 큰 몫(96차에 다시 잼, 메인 문서 힙 1,124MiB): 선 360MiB(하나당 327B, 그중 점 둘이 약 190B), 블록 참조 275MiB(334B),
  경량 폴리선 178MiB(375B), 핸들 색인 112MiB, 여러 줄 문자 110MiB(407B), 해치 84MiB(922B). 킬 지도는 이제 열리므로(51~53차) 급하지 않다.
  줄이려면 모델 표현을 바꿔야 한다: 선의 두 점을 수 배열 6칸으로 두면 하나당 약 100B 줄지만(`Float64Array`는 작은 배열마다 드는 고정 비용 때문에 오히려 는다),
  `.start`·`.end`를 읽는 줄이 소스 103개 파일 435줄이고 `.insert`·`.scale`까지 194개 파일 1,119줄이다(96차에 잼, 다른 객체의 같은 이름 포함).
  핸들 색인(`Map`)을 작은 표로 바꾸면 문서를 구조화 복제할 때(워커와 주고받기, `structuredClone`) 메서드가 사라져 복제하는 자리를 모두 고쳐야 한다
  (735차 덧말: 객체마다 같은 값·빈 목록은 함께 씀 — 색 번호 색·속성 없는 블록 참조의 빈 `attribs`(합성 블록 참조 805 → 782B)·해치·스플라인·지시선. 점 객체·핸들 색인은 그대로)
- [x] POLYLINE·SPLINE·MESH·지시선의 평탄 좌표도 `Float64Array`로(54차): 포르투갈 지도 메인 문서 힙 169 → 106MiB. 정점이 적은 에스토니아 R12는 518 → 534MiB(형식 배열의 고정 비용)
- [x] 큰 폴리선 도면 읽기의 큰 GC 줄이기(53차): 읽는 동안 정점 배열을 두 배씩 키우는 덩어리에서 떼어 주고, 구조화 복제로 보내는 블록만 제 버퍼로 바꾼다.
  킬 지도 읽기 19.2~19.6 → 16.4~17.7초(Node), 큰 GC 3.3~3.7 → 1.0~2.0초
- [x] 메인이 다 푼 문서 묶음의 버퍼를 바로 놓아 주기(96차): 받는 동안의 큰 GC는 모두 바깥 메모리 압박으로 시작했다(킬 지도 19번).
  받은 버퍼를 `ArrayBuffer.transfer(0)`로 떼어 내 17~18번(에스토니아 건물 3 → 2번)
- [ ] 메인이 문서 묶음을 받을 때의 남은 큰 GC: 문서 자신의 형식 배열(킬 지도 59만 개, 약 1.1GiB)이 바깥 메모리를 늘려 시작한다.
  덩어리 뷰로 두면 줄지만 메인 객체는 복제(구조화 복제, 소스 168곳)되므로 덩어리 전체가 복사돼 남겼다(97차부터 편집 객체 복사 `cloneEntity`는 보는 부분만 옮긴다 — 나머지 자리가 남았다).
  125차에 다시 잼(Node): 킬 지도 받기 5.74초 가운데 큰 GC 17번 2,787ms(묶음 하나 최대 990ms). 17번은 형식 배열 약 1.1GiB를 V8이 큰 GC를 앞당기는 바깥 메모리 걸음(64MiB)으로
  나눈 수와 맞아, 같은 바이트를 작은 버퍼 여럿으로 잡는 한 횟수는 줄지 않는다(64MiB보다 큰 덩어리로 잡아야 준다). 지금 `structuredClone`이 src 66개 파일 175곳이라 그대로 두었다
- [ ] POLYLINE의 빈 칸(`bulges`·`widths`·`vflags`·`tangents`·`faceRecs` 다섯 가운데 에스토니아 건물은 넷이 비어 92만 7천 개에 Node 28MiB — 브라우저는 포인터 압축으로 절반쯤):
  DWG `readPolyline`과 DXF `polylineHead`의 객체 리터럴이 모양을 하나로 두려고 undefined로 만든다(경량 폴리선 `widths`는 `core/lwpoly.ts`).
  빼면 있는 칸 조합마다 모양이 갈리고 메인으로 보낼 때 모양도 따라 바뀌어, 형식별 칸 묶음 같은 모델 변경과 함께 봐야 한다(97차에 자리만 찾았다)
- [x] 메모리가 모자라 탭이 꺼질 때 안내(55차): 열기를 시작할 때 sessionStorage에 이름·크기를 적고 끝나면 지운다. 같은 탭에서 앱이 다시 시작할 때 남아 있으면
  시작 화면에 "지난번에 이 도면을 여는 동안 페이지가 닫혔습니다"와 할 일을 띄운다. 꺼지기 전에 미리 알리는 일은 남은 메모리를 볼 수단이 브라우저에 없어 하지 않는다
- [x] 큰 선택과 큰 객체에서 터지던 펼침 호출 없애기(42차): `push(...)`의 인자 한도는 메인 스레드 약 12만 개, 작업자 약 6.3만 개다
- [x] 도면 크기를 따르는 펼침 호출 훑기(110차): src의 호출 인자 펼침 451곳 가운데 길이가 객체·참조·등록된 응용프로그램·고른 객체·파일 자료·문자 내용·정점 수를 따르는
  펼침 인자 42개를 고침 — PURGE·-PURGE, ATTREDEF·BATTMAN 동기화, XBIND, 특성 팔레트, CDORDER, 연관 치수, DXF 쓰기 ACDSDATA, DWG R2007+ 필드·표 글자,
  LISP `entget`, PDF 채운 삼각형·숨은 글자, 제자리 문자 편집기, 데이터 추출 열 폭, TCOUNT, COMPARE 서명, NURBS 잇기(`unshiftAll`·`insertAll`·`charsOf`·`codePointsOf` 더함)
- [x] 110차 펼침 고친 곳의 시험과 남은 펼침(111차): 고친 인자 42개 가운데 시험이 없던 23개 중 22개에 20만 개 꼴 시험을 더함(`tests/robust/large-arrays111.test.ts` — 나머지 하나는 PDF 선 경로로 2만 개마다 비워 한도에 닿지 않음).
  ACIS 영역 펼치기의 곡선 조정점 z 모으기와 쌓기 원문 풀기(`decodeStack`)의 펼침을 고치고, -PURGE 이름 있는 객체가 항목마다 목록을 훑던 제곱도 없앰
- [ ] 펼침 호출에 남은 것(111차): DOM 목록 짓기(`h(...)`·`replaceChildren(...)` 약 100곳 — 도면층·블록 수. 표 기록이 12만 개를 넘는 도면은 못 봄).
  113차에 실제 도면 841개를 재니 블록 최대 21,655개(대부분 익명)·도면층 686개 — 한도의 약 18%라 고칠 근거가 아직 없다
- [x] 큰 스플라인의 베지어 분해 `toBezier`(112차): 매듭 무리를 왼쪽부터 한 번 훑어 조각마다 조정점을 깎는 꼴(The NURBS Book A5.6)로 바꿨다. 조각 2,000개 약 230 → 1~4ms, 2만 개 약 37초 → 약 10ms, 20만 개 약 100ms(예전 끝나지 않음).
  겹침이 차수보다 많은 매듭·순서가 틀린 매듭·정의역 끝과 거의 같은 매듭은 예전처럼 매듭마다 넣어 제곱이 남는다(뜻이 애매해 결과를 같게 두었다. 113차에 실제 도면 841개의 스플라인 1,698개를 재니 이런 매듭은 0개다).
  1e-12 안으로 거의 같은 안쪽 매듭은 예전 식이 곡선 밖으로 나갔다(거리 1.18) — 이제 곡선 위다
- [x] 전체 선택한 큰 도면의 편집이 멈추지 않게 하기(43차): 선 20만 개의 COPY·MOVE·ERASE·U가 끝까지 돈다(MOVE 7초, ERASE 4.5초)
- [x] 많은 객체를 숨길 때 GPU 버퍼를 한 번에 올리기(44차): 선 20만 개의 MOVE가 7초에서 1.4초로
- [x] 치수가 많은 큰 선택이 멈추지 않게 하기(47차): 치수 2만 개 + 해치 2만 개의 MOVE가 38초 넘게에서 1.4초로
- [x] 선 20만 개의 ERASE 2.6초 내역 재기(65차): 약 2.3초가 OOPS가 ERASE를 감싸 지운 객체마다 블록을 indexOf로 훑는 일(객체 수의 제곱)이었다.
  세션이 기억한 자리로 바꾸고 워커에는 지운 객체의 핸들만 보내, 배포 빌드에서 ERASE 2,993 → 470ms, MOVE 2,017 → 1,799ms
- [x] 연관 해치, 무늬 해치, 연관 치수가 많은 도면의 큰 선택 재기(66차): 연관 해치 1만(SOLID·ANSI31 반반)·연관 치수 1만·경계 1만을 모두 골라 MOVE 3.96 → 2.36초,
  ERASE 0.81 → 0.21초(연관 따라가기가 같은 편집의 객체 변경 목록을 키마다 훑던 제곱, 워커에 보내는 치수 블록·사전의 바꾸기 전 값)
- [x] 치수를 옮기거나 복사할 때 남던 블록·색인(69차): 변환이 만든 치수 블록을 다시 만든 뒤에도 넣어, MOVE마다 쓰이지 않는 `*D`가 치수 수만큼 남고
  COPY는 같은 이름을 두 번 넣어 블록 밖 색인이 남았다. 다시 만든 치수의 변환 블록은 넣지 않아 3만 개 MOVE 2.18 → 1.48초, COPY 2.20 → 1.45초
- [x] 다시 만들 치수 블록의 내용을 변환에서 옮기지 않기(70차): 생성기가 못 다룬 치수만 채운다. 3만 개 MOVE 1.51 → 1.04초, COPY 1.49 → 1.07초
- [x] 큰 선택의 치수 다시 만들기와 핸들 주기(77차): 치수 스타일 값을 편집 하나 동안 스타일마다 한 번만 풀고(치수 1만 개 그림 199 → 36ms), `newHandle`이 `$HANDSEED`를 다시 풀지 않는다.
  시험 하네스 COPY 921 → 670ms, MOVE 1,099 → 992ms
- [x] 속성 없는 블록 참조를 바꾸면 워커 문서가 어긋나던 결함(78차, 65차 회귀): 워커로 보내는 바꾸기 전 블록 참조에 빈 속성 배열을 둔다. 편집 훑기가 워커 문서도 견준다
- [x] 편집 훑기에 다시 하기 점검(81차): 다시 한 문서가 명령 직후와 같고 워커 문서도 같은지
- [x] 워커가 편집을 적용하지 못하면 알리고 메인 문서로 다시 맞추기(80차): 전에는 워커 오류를 버려 78차 결함이 65~77차 동안 조용히 지나갔다
- [x] 큰 편집을 워커에 묶음 부호화로 보내기(79차): 작업 256개 이상이면 codec.ts로 묶어 버퍼를 옮긴다. 3만 개 MOVE 메인 직렬화 306 → 185ms, 워커 역직렬화 약 460 → 61ms(Node)
- [x] 연관 도면 MOVE의 문서 적용(핸들 색인)과 연관 배열 따라가기 고리(86차): 다시 만든 치수 블록 객체가 옛 핸들을 물려받아 MOVE 한 번에 색인 작업 18만 번과
  `$HANDSEED` 9만 증가가 없어졌고, 배열이 없는 도면은 확정마다 바뀐 객체를 모으지 않는다(Node, 66차 도면 전체 MOVE 적용 96 → 80ms, 앱 고리를 단 확정 202 → 159ms)
- [x] 연관 도면 MOVE의 확정 고리(87차): 구속 그룹이 없는 도면은 그룹 캐시 반영을 건너뛰고, 반응자가 그대로인 바꾸기는 반응자 비교를 건너뛰며, 같은 핸들의 바꾸기는
  소유 블록을 다시 기억하지 않고, 정규화한 핸들은 `normalizeHandle`이 그대로 돌려준다(Node, 66차 도면 전체 MOVE 확정 158 → 136ms)
- [x] 객체 하나씩 그리는 고르기 형상의 고정비(88차): 표시 목록 빌더를 작게 시작해 3만 개 선택의 명령 미리보기 약 1.9 → 0.32초, COPY 뒤 선택 강조 215 → 43ms(Node)
- [x] 워커 전송 부호화의 모양 찾기(89차): 속성 자리·배열 안의 객체는 그 자리에서 지난번에 쓴 모양부터 맞춰 보고(맞으면 모양 찾기를 건너뛴다),
  자리 문자열은 바로 앞과 같으면 표를 찾지 않는다. 결과는 바이트까지 같고 66차 도면 전체 MOVE의 부호화가 약 9% 준다(Node CPU 시간 가운데 값 181 → 167ms)
- [x] 편집 객체 복사를 구조화 복제 대신 바로(97차): 앱처럼 받은 문서로 연관 도면 MOVE를 다시 재니 명령 단계(변환·연관 따라가기·치수 블록 다시 만들기·확정)가
  가장 컸고 그 안에서 한 줄로 가장 큰 몫이 `cloneEntity`의 `structuredClone`(약 20%)이었다. 일반 객체·배열·형식 배열만 바로 복사하고(원본 숨은 클래스를 이어받는 펼치기),
  그 밖의 값이 있으면 값 전체를 예전처럼 복사한다. 66차 도면 전체 MOVE 명령 628 → 512ms, COPY 556 → 417ms(Node CPU)
- [x] 워커 전송 부호화의 짐작 맞춤(97차): 짐작한 모양이 맞으면 이름을 모으지 않고, 수 태그는 한 번에 쓴다. 바이트 그대로, MOVE 부호화 약 6%·문서 보내기 약 7% 준다
- [x] 워커도 묶음 부호화한 편집을 다 풀면 받은 버퍼를 바로 놓아 주기(97차, 96차 메인 받기와 같은 방식)
- [x] 연관 도면 MOVE·COPY 명령 단계의 다음 몫(98차): 새 핸들은 지난번에 적은 씨앗 글자를 그대로 쓰고(16진 바꾸기 세 번 → 한 번), 연관 따라가기는 변환을 알 때
  편집 전 스냅 점을 만들지 않고 DIMASSOC 기록을 한 번만 풀며, 해치·치수 변환은 곧 새로 쓰는 칸(경계·무늬 선·정의점)을 복사하지 않는다. 편집 결과 지문 그대로,
  66차 도면 전체 MOVE 명령 500 → 479ms·COPY 433 → 382ms(Node CPU, 가장 작은 값), MOVE의 객체 변환 64 → 39ms
- [x] 편집 명령의 구조화 복제 가운데 시간이 보인 곳(98차): 큰 실제 도면 8개에서 편집 훑기 명령 19가지를 프로필해 보인 두 곳(FLATTEN 객체 복사 약 26%,
  EXPLODE 조각의 확장 자료 복사 약 11%)만 `cloneData`로. 나머지 자리는 그 명령들에서 시간이 보이지 않아 그대로 두었다
- [ ] 연관 도면의 COPY·MOVE에 남은 몫(Node, 98차에 다시 잼): 명령 단계 MOVE 약 480ms·COPY 약 390ms(COPY의 새 핸들 겹침 확인 약 16%는 100차에 없앴다 —
  아래 새 핸들 항목), 세션 첫 편집과 명령 취소·다시 하기 뒤의
  소유 블록 표 만들기(약 8% — 블록 정의 안 객체까지 모두 훑는다), 연관 따라가기 약 18%, 치수 블록 다시 만들기 약 14%, GC 약 7%, 덧그림의 객체 그리기(약 200ms — 89차 프로필로는
  표시 목록 마감 약 12%, 해치 무늬·삼각분할 약 7%, 객체마다 새로 잡는 단위 행렬 약 4%, 주석 축척 표 찾기 약 4%), MOVE의 워커 전송(부호화 약 155ms — 바이트를 지키며
  줄일 몫은 거의 남지 않았다. 배열 안 핸들 문자열 4만 개와 자리 문자열 21만 번의 문자열 표 찾기, 객체마다 얼림·원형 확인. 더 줄이려면 형식을 바꿔야 한다,
  `packOps` 약 20ms, 보내기의 문자열 표 복제 약 22ms), 미리보기에 남은 호출마다의 마감(버퍼 잘라 내기, 약 0.3초 가운데 절반),
  문서 적용(핸들 색인, 약 70~100ms), 확정 고리의 주석 축척(약 14ms)·반응자 비교(약 9.5ms)·경로 배열 후보 찾기(약 8ms)·지시선 연관(약 6ms).
  125차에 다시 잼(같은 하네스, 반복 3): 명령 MOVE 451ms·COPY 299ms(가장 작은 값), MOVE 덧그림 204ms·부호화 157ms·확정 64ms. 프로필이 고르게 퍼져
  (계획 자기 시간 9.4%, GC 8.4%, 연관 따라가기 7%, 핸들 색인 넣기 4.4%, 치수 블록 4%) 한 곳을 고쳐 얻을 몫이 작아 고르지 않았다
- [ ] 편집이 쓰는 다른 `structuredClone`(소스 약 164곳 — 치수 옮기기·동적 블록·표 등)도 `cloneData`로 바꿀 수 있다. 98차 프로필(편집 훑기 명령 19가지)에서는
  시간이 보이지 않았다. 다른 명령에서 보이면 자리마다 넘기는 값(Map 등)과 같은 객체 공유에 기대는지 보고 바꾼다
- [x] 큰 도면 EXPLODE·명령 취소(99차): 확정이 지우기마다 `splice`해 블록 길이 × 지운 수만큼 옮겼다(객체 42만 개 도면에서 명령의 87.7%). 같은 블록에 이어진
  지우기·넣기를 한 번 훑어 함께 하고(하나씩 한 것과 같은 결과, 워커 적용도 같은 길), 새 핸들의 다음 씨앗은 글자로 하나 늘린다.
  그리스 우수관망 EXPLODE 명령 약 31초 → 3.2~3.8초, 명령 취소 약 28초 → 약 1초, 다시 하기 약 29초 → 0.6~0.7초, 같은 편집의 워커 적용 86~93초 → 약 3초(Node).
  블록 펼치기는 0.4%뿐이라 펼침 다시 쓰기는 하지 않았다
- [x] `-OVERKILL` 중복 찾기(99차): 첫 수가 같은 묶음(폴리선의 첫 볼록도 0)에서 객체 쌍을 모두 견주던 것을, 값이 가장 여러 가지인 수 자리로 줄 세운 후보만 견준다
  (같은 쌍을 같은 차례로). 객체 7,483개 실제 도면 1.8~1.9초 → 약 70ms, 실제 도면 40개를 제자리·공차 안·공차 밖으로 COPY한 뒤의 -OVERKILL 합 26.0 → 2.2초
- [x] 새 핸들의 겹침 확인(100차): 받은 문서의 핸들 색인·사전 객체 색인(`HandleIndex`)이 넣은 열쇠 가운데 (길이, 글자 차례)로 가장 큰 것을 기억해,
  씨앗이 그보다 크면 이미 쓰인 핸들인지 찾지 않는다(세션 밖에서 넣어도 `set`을 지나 기억이 따라간다 — 98차가 멈춘 까닭). 같은 핸들·같은 `$HANDSEED`를 낸다.
  색인 42만 개 문서에서 새 핸들 124만 번 518 → 65ms(같은 프로세스), 연관 도면 COPY 명령 약 345~416 → 309~371ms
- [x] 큰 확정 뒤 소유 블록 찾기(103차): 확정이 넣은 객체마다 소유 블록을 적지 않고 넣은 블록만 미뤄 두며, 블록마다 "줄어드는 차례의 지우기 → 끝에 넣기"면
  지운 옛 자리·끝에 넣은 범위를 남겨 다음 명령이 밀린 자리를 옮겨 찾는다(못 찾으면 그 블록의 자리 표, 전체 표는 다시 만들지 않는다. 답은 늘 블록에서 확인).
  표를 만들 때 핸들이 겹친 문서는 102차 방법 그대로. 객체 42만 개 도면 EXPLODE + ERASE 2,000개 약 3.4~3.5 → 2.3~2.4초(ERASE 0.7~0.76초 → 약 20ms)
- [x] 큰 도면 EXPLODE의 폴리선 분해 조각(106차): 조각(LINE·ARC) 124만 개를 스프레드(`{ type, ...inherit(src), … }`) 대신 같은 속성 차례로 글자 그대로 만들고
  (`lineFrom`·`arcFrom`), LWPOLYLINE 정점을 객체로 풀지 않음. 확정 계획은 연관 기록이 없거나 사용자가 바꾼 객체가 없으면 지운 핸들 표 둘을 만들지 않고,
  잠긴 도면층 빼기는 도면층마다 한 번만 찾음. 객체 42만 개 도면 EXPLODE의 CPU 시간이 같은 프로세스 번갈아 19쌍 모두 줄고 쌍마다 비 가운데 0.84(약 −16%)
- [ ] 큰 도면 EXPLODE에 남은 몫(106차): 적용·확정 계획의 객체마다 일, GC, 블록 참조 펼치기.
  화면 덧그림·다시 그리기도 재 볼 것(명령 첫 소유 블록 표는 108차에 줄임).
  125차에 다시 잼(객체 42만 개 도면, 한 쌍): EXPLODE CPU 1,838·1,769ms, 다음 MOVE 2,000개 19ms. 프로필은 핸들 색인 넣기 21.2%(아래 항목 — 바꾸지 않기로 한 것),
  GC 11%, 확정 계획 자기 시간 8.8%, 적용의 넣기 8.2%, 새 객체 준비 4.9%이고, 같은 핸들을 명령·잠긴 도면층 빼기·확정 계획이 세 번 찾는 몫이 약 130ms다
- [ ] 핸들 색인 넣기(111차에 재고 바꾸지 않음): 객체 42만 개 도면 EXPLODE(새 열쇠 123만 5,850개)에서 명령 CPU 1,877ms 가운데 `HandleIndex.set` 자기 시간이 400ms(21.3%)로 한 함수로는 가장 크다.
  실제 열쇠로 번갈아 9번 잰 넣기 중앙값: `HandleIndex` 370ms, 일반 `Map` 306ms, 수 열쇠 `Map` 236ms, 수 열쇠 열린 주소 표 85ms(미리 크기)·110ms(넣은 차례 보존·두 배씩 키우기). 찾기는 90·91·113·97·83ms, 메모리(Node)는 `Map` 꼴 56MiB, 표 48·39MiB.
  슈퍼 호출은 비용이 없고 `top` 기억이 약 60ms다. `top`을 수로 기억하면 글자 풀기 때문에 오히려 느렸다(부하 낮은 판 410~445 → 434~526ms). `Map`에는 미리 크기를 잡는 길이 없다.
  표로 바꾸면 EXPLODE 약 14%·색인 메모리 약 30%를 줄일 수 있지만 `Map`의 내용을 쓰지 않게 되어 구조화 복제가 빈 `Map`이 되므로 문서 복제 자리·전체 훑기 21곳·찾기 430곳·워커 받기를 모두 확인해야 한다. 객체 수십만 개를 한 번에 넣는 편집에서만 보여 하지 않았다
  112차 설계(넣지 않음): 표를 `Map`의 자식이 아니라 `Map` 모양을 구현한 클래스(`implements Map`)로 두면 타입과 찾기·넣기·훑기 호출을 고치지 않아도 되고, 구조화 복제에 잘못 들어가면 메서드가 없어 곧 오류가 나서 빈 색인이 조용히 쓰이지 않는다.
  되살릴 자리는 문서 전체 복제(저장 `save.ts`·배치 템플릿 `layoutcmds-file.ts` — `structuredClone(문서)` 2곳)와 워커 받기(`doctransfer.ts`의 `ownIndexes`) 3곳이다. 다만 도면 크기 훑기(`entityIndex`·`objects`의 전체 훑기 약 70곳)는 Map의 산 반복기(돌다 지우거나 넣어도 이어지는) 뜻을 지켜야 하므로
  표의 항목 배열을 훑는 중에 압축하지 않고(지워도 묘비만 남기고, 크기 키울 때도 항목 배열 차례 유지), 열쇠 수 42만 + 넣기 123만 EXPLODE에서 넣는 쪽만 줄어 전체 효과는 14%다 — 큰 도면 전용 이득이라 위험과 견주어 넣지 않았다. 넣게 되면 시험은 빈 색인(복제 뒤)·지우며 돌기·넣으며 돌기·정규형이 아닌 핸들 차례·워커 왕복을 묶는다
- [x] 명령 첫 소유 블록 표(108차): 소유 블록 찾기 빠른 길의 기억을 Map 둘에서 수로 바꾼 핸들의 형식 배열 표 하나(`OwnerMemo` — 정규형이 아닌 핸들만 Map)로 바꾸고,
  명령 취소·다시 뒤에도 버리지 않고 고친다(옛 길은 전처럼). 객체 42만 개 도면에서 표 만들기 CPU 158~171 → 52~59ms,
  첫 명령 MOVE 2,000개 170~220 → 68~109ms, ERASE 2,000개 CPU 154~173 → 68~83ms, MOVE 뒤 명령 취소하고 다시 MOVE 2,000개 132~179 → 10~13ms,
  EXPLODE 뒤 명령 취소하고 MOVE 2,000개 134~144 → 13~17ms(같은 프로세스 번갈아). 남은 몫은 핸들 글자 읽기(약 25~30ms — 객체마다 핸들 문자열을 한 번 읽는다)
- [x] 큰 블록에서 바꾸기 확정의 자리 표(107차): 확정 계획이 소유 블록을 찾으며 확인한 자리를 바꾸기 변경에 짐작(`index`)으로 달고, 적용은 그 자리의 핸들이
  같으면 블록 전체의 핸들 표(`EntityFinder`)를 만들지 않는다(되돌리기·워커도 같은 자리). 객체 42만 개 도면 EXPLODE 뒤 MOVE 2,000개 433~530 → 17~26ms,
  EXPLODE 없이 MOVE 2,000개 244~323 → 172~224ms(같은 프로세스 번갈아 — 남은 몫은 명령 첫 소유 블록 표). ERASE·COPY는 그대로.
  106차 조각 뒤 이 MOVE가 약 6% 느렸던 까닭은 V8의 할당 자리 미리 옛 세대 두기(pretenuring)에 따른 조각 객체의 메모리 배치였다
  (숨은 꼴 수는 같고, 끄면 두 판의 핸들 훑기가 같아짐). 이제 MOVE는 그 표를 만들지 않는다
- [x] 다른 바꾸기 길의 자리 짐작(108차): CHPROP·CHANGE(특성·점)·특성 팔레트·MATCHPROP·FIND 바꾸기·SETBYLAYER도 `ownerOf`가 확인한 자리를 바꾸기 변경에 단다
  (`EditSession.hinted`). 객체 42만 개 도면에서 CHPROP 색 2,000개 148~167 → 63~74ms(107차 판과는 196~233 → 56~63ms), 전체 871~948 → 765~774ms,
  특성 팔레트 색 2,000개 159~202 → 75~88ms, 전체 2,949~3,026 → 2,728~2,902ms(같은 프로세스 번갈아, 문서·명령 취소·워커 같음)
- [x] 블록을 훑으며 바꾸는 길의 자리 짐작(108차에 남은 것, 109차): 이름 바꾸기(다섯 종류)·도면층 관리자·LAYMRG·LAYMCH·LAYCUR·도면층 변환기·SETBYLAYER 블록 정의 안·
  문자/치수 스타일 대화 상자·치수 다시 만들기·CONVERTPSTYLES가 훑은 자리를 단다(`EditSession.scanHints` — 핸들이 겹친 문서는 짐작 없이, 판정은 바꿀 객체가 있을 때만).
  객체 42만 개 도면에서 도면층 관리자 이름 바꾸기(객체 15만 9,265개) 458~596 → 368~557ms·명령 취소 297~455 → 170~188ms, LAYMRG 352~373 → 273~286ms,
  도면층 변환기 1,031~1,109 → 926~973ms, LAYCUR 2,000개의 명령 취소 106~141 → 2~86ms(같은 프로세스 번갈아, 문서·명령 취소·워커 같음).
  -RENAME이 바꿀 객체 약 12만 개를 넘으면 스택 넘침으로 죽던 것도 고침(`pushAll`)
- [x] 이름 바꾸기 변경의 깊은 복사(109차에 남은 것, 110차): RENAME·-RENAME(다섯 종류)·도면층 관리자·문자/치수 스타일 대화 상자 이름 바꾸기·도면층 변환기·SETBYLAYER가
  원본에서 먼저 보고 바꿀 객체만 얕은 사본(바뀌는 칸만 새 객체, 원본 본문은 `dropRawCopy`로 전처럼 뺌)으로 만든다. 객체 42만 개 도면에서
  -RENAME 도면층 513~571 → 285~352ms(변경 만들기 CPU 291~314 → 82~92ms), 도면층 관리자 361~420 → 309~342ms, 도면층 변환기 904~956 → 371~402ms,
  쓰지 않는 문자 스타일의 대화 상자 이름 바꾸기 1,321~1,410 → 21~25ms, SETBYLAYER 모형 공간 전체 608~624 → 371~514ms(같은 프로세스 번갈아, 문서·명령 취소·워커 같음)
- [ ] 첫 명령이 작은 이름 바꾸기면 소유 블록 표(객체 42만 개 약 50~70ms)를 앞당겨 만든다(109차 — 다음 편집 명령은 그 표를 쓴다).
  표 만들기 몫(110차에 다시 잼): 핸들 읽기만 11ms, 수 열쇠 만들기까지 29ms, 전체 72ms — 표의 세 배열을 하나로 엮어도 67ms라 남은 몫은 흩어진 메모리 접근이다
- [ ] 명령 밖의 워커 전송 부호화(100차에 다시 잼, 큰 도면 EXPLODE 변경 138만 개 — 객체 602만 개, 바이트 약 1억 6,850만, 약 0.75~0.8초): 99차 프로필의 "칸 값 쓰기 74%"는
  되부르기를 포함한 시간이었고, 자기 시간은 객체 하나 약 120ns로 고르게 퍼져 있다(모양별 쓰기 함수 약 32%, 객체 기록 약 25%, 자리 문자열 약 14%, 마감 복사 약 7%).
  쓰기 함수 안에서 객체 칸을 바로 보내는 판은 빨라지지 않았다. 더 줄이려면 형식을 바꿔야 한다(점 {x, y, z} 231만 개를 수 배열로 등 — 워커 풀기도 함께)
- [x] 지우거나 분해한 치수의 `*D` 블록(114차): 문서에는 명령 취소·OOPS를 위해 남기고, 저장할 때 이 세션에서 지운 치수의 블록 가운데 객체도 주석 축척 치수 레코드(DXF 2)도 쓰지 않는 것만 뺀다.
  표본 치수 8개를 모두 지운 저장의 `*D` 8 → 0, DXF 97,895 → 85,173바이트, DWG 16,940 → 14,188바이트
- [ ] 파일에서 온 쓰이지 않는 `*D`는 그대로 쓴다(114차에 실제 도면 840개를 잼): `*D` 8,361개 가운데 치수 레코드만 쓰는 것 1,253개(71차에 짐작만 했던 몫), 어디서도 쓰지 않는 것 98개(8개 도면).
  98개를 어느 프로그램이 왜 남겼는지 알 수 없어 이름만 보고 빼지 않는다
- [x] 지운 치수의 확장 사전·주석 축척 레코드와 블록 정의 안 치수의 `*D`(115차): 저장할 때 아직 지워진 채인 치수가 소유한 객체를 빼고 그 레코드만 쓰던 `*D`도 뺀다(DXF 쓰기만 빼고 DWG 쓰기는 소유자 없는 사전·레코드를 그대로 썼다).
  실제 도면 476개에서 치수 3,441개를 지운 저장: 빠지는 `*D` 1,124 → 3,418개(후보 전부), DWG의 치수 레코드 5,951 → 3,067개(DXF와 같은 수). 소거할 블록에 치수가 든 도면 29개: 빠지는 `*D` 169 → 412개. 끊긴 참조·다른 블록 차이 0
- [x] 객체를 뺐는데 DWG가 커지는 파일(116차에 잼 — 형식상 정상, 고치지 않음): 115차 저장 비교에서 객체를 더 뺀 쪽이 커진 DWG 54개(476개 가운데 — 115차 53개, 헤더에 저장 시각이 없는 파일은 쓸 때마다 시각이 달라 32바이트 경계 파일 하나가 오간다)를
  섹션·객체마다 견줬다. 커진 것은 AcDbObjects의 압축 쪽뿐이다(합 +77,600바이트, Handles −3,264, 나머지 섹션·쪽 지도 합 −256). 풀린 객체 자료는 54개 모두 줄었고(합 −220,625바이트, 뺀 객체 3,537개),
  남은 객체는 바이트가 같거나 작아졌다(바뀐 206개 합 −1,324 — 지운 DIMASSOC를 가리키던 반응자). R2004 이후 형식은 객체 자료를 0x7400바이트 쪽마다 따로 압축하는데,
  객체를 빼면 뒤 내용이 모두 앞으로 밀려 쪽마다 압축 결과가 달라진다. 나눠 재면 같은 정렬에서 뺀 효과는 54개 모두 줄어듦(합 −101,206, 중앙값 −1,669)이고 쪽 경계가 밀린 효과가 합 +179,147(중앙값 +3,243, 최대 +10,205)이다.
  같은 54개를 쪽 나누기 없이 한 덩어리로 압축하면 모두 작아진다(합 −111,452). 객체 자료 앞에 0을 32~12,345바이트 붙여 경계만 밀어 보면 차이가 −11,562 ~ +7,144바이트(표준 편차 2,478)라,
  몇 KB만 빠지는 파일에서는 이 흔들림이 이득보다 크다. 쪽 크기는 형식이 정하고(섹션 지도의 최대 크기 0x7400) 압축은 쪽마다 처음부터 시작하므로 쓰기 쪽에서 피할 길이 없다
  (압축기 — 3바이트 해시 하나로 바로 앞 자리만 찾는 탐욕 방식 — 를 바꾸는 것은 재지 않았다)
- [x] 큰 도면의 DWG 저장 시간(125차): 실제 도면 841개 훑기에서 DWG R2018 저장 합이 읽기의 3배(210.5 ↔ 70.1초)였고, 객체 92만 개 도면의 R2018 저장은 GC가 55%였다.
  R2004 이상은 객체 자료를 0x7400바이트 쪽마다 압축하는데 압축기가 부를 때마다 해시 표·출력 버퍼·(길이, 거리) 객체 목록을 새로 만들고 쓰기가 쪽마다 사본을 만들어
  바깥 메모리가 오가는 만큼 V8이 큰 GC를 앞당겼다. 압축기 버퍼를 다시 쓰고 찾는 대로 내보내며, 가득 찬 쪽은 뷰로, 쓴 객체는 `Map` 대신 넣은 차례의 두 배열(`ObjectStore`)에,
  객체 자료·R2000 파일 버퍼는 크기를 미리 잡는다. 쓰는 바이트는 그대로(841개 × DWG 다섯 판 4,200개 sha256 같음). 같은 프로세스 번갈아 CPU:
  92만 개 도면 R2018 40.1 → 14.2초(큰 GC 39 → 7번)·R2000 19.5 → 11.6초, 841개 합 R2018 131.3 → 84.2초·R2000 71.8 → 50.0초, 최대 RSS 6.2 → 4.7GiB
- [x] DWG 저장의 쓰기 계획·정점마다 이름 찾기, DXF 저장의 새 핸들(126차): 객체 696만 개 도면의 DWG R2018 저장(15.6초)에서 계획의 핸들 `Set` 줄과 저장 끝 묻기 줄이
  18.5%, 정점마다 이름을 대문자로 바꿔 찾기가 5.7%(그 87%가 정점·SEQEND), 같은 도면 DXF R2018 저장에서 새 핸들을 `BigInt`·16진 문자열 `Set`으로 세기가 20.6%였다.
  쓴 핸들·쓸 객체는 비트 표 핸들 값 모음(`src/core/handleset.ts`)에, 정점·SEQEND 공통 자료는 폴리선마다 한 번, 쓴 객체는 조밀하면 자리 표로 꺼내고,
  DXF는 정규 꼴 13자 이하 핸들을 값으로, 2^52 위 새 핸들은 기준과의 차로 센다. 쓰는 바이트·경고는 그대로(841개 × DWG 다섯 판 4,200개, DXF 네 판·R2018 이진 4,200개 sha256·경고 같음).
  같은 프로세스 번갈아 CPU: 에스토니아 건물 DWG R2018 15.4 → 11.3초·R2000 12.0 → 7.5초·DXF R2018 16.6 → 13.0초, 841개 합 DWG R2018 82.5 → 70.1초·DXF R2018 66.9 → 58.0초
- [ ] DWG·DXF 저장에 남은 몫(126차 프로필): DWG(에스토니아 건물 R2018 10.9초) GC 24.6%, 압축 18.5%(자기 시간), 객체 하나 마치기 11.3%(객체마다 바이트 배열 사본 —
  없애려면 객체를 한 버퍼에 바로 쓰도록 쓰기 틀을 바꿔야 하고 R2000 다시 쓰기와 얽힌다), 객체 지도 3.6%.
  DXF(같은 도면 R2018 13.9초) 실수 표기(`String(v)`) 14.4%, 조각 잇기(`join`) 13.3%, GC 11.9%, UTF-8 바꾸기 7.3%, 2^52 위 16진 만들기 4.8% — 앞의 셋은 바이트를 그대로 두고 줄일 길이 작다
- [x] DWG 도면 열기(읽기) 시간(127차): 워커의 여는 차례를 나눠 재니 큰 도면은 첫 조각까지의 대부분이 읽기였다(객체 92만 7천 개 R12 도면 읽기 9.0초 · 첫 조각 12.8초,
  객체 지도 302만 개 R2013 도면 7.3초 · 8.3초). 객체 CRC를 8바이트씩 표로, R2004 계열 압축 풀기를 닫힘 없이, 객체 지도·종류·읽은 도형을 핸들 자리 표(`src/core/handlemap.ts`)에,
  원본 본문 지문은 바꾸개가 바꿀 값이 없으면 바꾸개 없이, R12는 태그를 레코드마다가 아니라 묶어 넘기고 머리 읽기의 닫힘을 없앴다. 읽은 문서는 그대로(841개 깊은 지문 같음).
  같은 프로세스 번갈아 읽기 CPU: 92만 7천 개 R12 도면 8,294 → 4,260ms, 302만 개 R2013 도면 6,339 → 4,270ms, 42만 개 R2007 도면 1,546 → 1,199ms,
  10MB 아래 실제 도면 820개 합 28.1 → 20.4초, R12 46개 합 16.9 → 11.2초(킬 지도 R2007은 2~5%). 첫 조각까지 12.8 → 5.4초·8.3 → 6.6초
- [x] DXF 리더(R12 DWG도 같은 길)와 ASCII DXF 토큰화(128차): 실제 도면 841개를 워커의 여는 차례로 판마다·단계마다 나눠 재니 첫 조각까지의 83%가 읽기였다
  (127차 병합 판 CPU 합 — 읽기 42.2초·장면 12.0초·보내기 16.4초·받기 17.7초, R12 46개 읽기 13.8초). R12 DWG와 DXF가 지나는 DXF 리더의 공통 속성을
  `{ type, ...entityDefaults() }` 펼치기 대신 같은 차례의 객체 글로 만들고, 정점은 공통 속성 객체·태그 배열 없이 한 번 훑어 읽으며,
  ASCII DXF 토큰화기는 흔한 그룹 코드 줄·실수 줄을 줄 끝 찾기와 함께 푼다. 읽은 문서는 그대로(841개·DXF 사본 184개 깊은 지문 같음).
  같은 프로세스 번갈아 읽기 CPU: 92만 7천 개 R12 도면 4,132 → 2,382ms, R12 46개 합 10.8 → 8.8초, 큰 DXF 사본 2개 3,062 → 2,622ms, DXF 사본 182개 합 3,402 → 3,108ms
- [x] 문서 보내기·받기의 비도형 객체(129차): R2018 표본 51개의 문서 껍데기 구조화 복제 1,497ms 가운데 비도형 객체(토목 프로그램 사용자 객체와 원본 본문 — 바이트 배열 94만 개)가
  1,210ms였다. 비도형 객체가 1,000개 이상이면 `codec`으로 부호화해 껍데기와 같은 메시지로 보내고 메인이 같은 차례로 되살린다. 배치 객체(`layout`이 `doc.layouts`와 같은 객체)는
  껍데기에 남기고, 부호화할 객체가 문서의 다른 곳이나 다른 비도형 객체와 같은 객체를 함께 쓰면 구조화 복제로 보낸다(메인 코드는 그대로 — 받은 문서 840개 깊은 지문 같음, NaN 부호 비트만 워커와 같게).
  같은 프로세스 번갈아(실제 도면 840개, 보내기 / 받기 CPU 합): 부호화한 411개 11,978 / 11,142 → 14,239 / 7,028ms, 840개 합 38,254 → 37,111ms(130차에 하한을 4,000개로 — 아래)
- [x] 비도형 객체 4천 개 아래 도면은 구조화 복제로(130차): 129차 하한 1,000개로는 1천~4천 개 도면 25개의 보내기·받기 합이 늘었다. 하한을 4,000개로 —
  그 25개 보내기 / 받기 CPU 합 734 / 411 → 514 / 477ms(다섯 쌍, 같은 코드 대조 25개 926 / 456 · 903 / 455ms), 받은 문서·저장 바이트·편집 지문 같음
- [ ] 문서 보내기의 비도형 객체 부호화가 V8 직렬화보다 무겁다(129차, 130차에 다시 잼): 부호화의 거의 절반이 같은 객체 지키기(`seen` `Set`에 넣기)다
  (실제 도면 36개 부호화 합 833ms, 지키기 없이 439ms). `Set`이 커질수록 넣기가 비싸(비도형 객체 4만 7천 개 도면 부호화 96 → 지키기 없이 33ms) 큰 도면에서 더 크다.
  결과를 바꾸지 않는 줄이기 — `has` 뒤 `add` 대신 `add` 한 번과 크기 비교, 껍데기 나머지를 `Set` 대신 배열로 모아 끝에 `has`로 견주기 — 는 잡음 안이었고
  (뒤엣것은 같은 객체를 겹쳐 세어 4개가 부호화를 물렀다), 지키기를 빼면(36개 보내기 1,703 → 1,186ms, 128차 판 1,268ms) 비도형 객체끼리 함께 쓰는 객체를 놓친다
  (리더는 만들지 않지만 메인에서 만든 문서를 워커가 돌려줄 때는 있을 수 있음). 129차의 모양별 함수 다시 쓰기·맨 위 짐작·바이트 배열 지름길도 빨라지지 않았다.
  남은 길은 지키기를 워커가 메시지를 보낸 뒤 메인 풀기와 겹쳐 하는 것(같은 객체가 나오면 고쳐 보내기 — 주고받기 바꿈)이다
- [ ] DWG·DXF 열기에 남은 몫(127·128차 프로필): 작은 도면 820개(127차 바꾼 뒤 읽기 20.8초) R2004 계열 풀기 13.5%, GC 10.6%, 원본 본문 사본 8.4%, 지문 8.4%, `crc8` 5.3%.
  R12 큰 도면(128차 바꾼 뒤 2.5초)은 R12 바이트 풀기 25.3%·레코드 잇기 14.0%·GC 11.8%·핸들 색인 넣기 9.8%, DXF 사본(2.9초)은 토큰화기 25.8%·짧은 글 만들기 24.8%.
  R2007 컨테이너 읽기(그리스 우수관망 391ms — RS 블록 풀기 53%·압축 풀기 40%)는 닫힘 없애기·자리 더하기로 줄지 않았다(128차 시도).
  장면은 글자 배치(그리스 33.8%)·그리기 순서 정렬(14.3% — `BigInt`를 수로 바꿔도 15%만 줄고 문자열 `Map`이 남는다)·묶음 버퍼(에스토니아 9.1%)·블록 참조 행렬(체코 19%),
  문서 보내기·받기는 129차에 비도형 객체를 묶음 부호화로 바꿨다(위). 큰 도형 도면은 큰 블록 묶음의 부호화·풀기가 그대로 남는다(128차에 잰 R12 46개 보내기 4.9초·받기 5.8초)
- [x] MATCHPROP으로 치수 스타일·재지정 옮기기(71차): 치수 블록을 다시 그리고 DSTYLE 확장 자료도 맞춘다(전에는 옛 그림이 남고 DWG에 옛 재지정이 되살아났다)
- [x] MATCHPROP으로 표 스타일 옮기기(72차): 표 그림 블록(`*T`)을 새 스타일로 다시 만든다(전에는 옛 그림이 남았다)
- [x] 편집 직후의 ZOOM 범위·전체가 옛 장면 범위를 쓰지 않게 하기(45차): 미뤄 둔 다시 그리기를 먼저 끝낸다
- [x] 편집 직후의 모두 선택과 메뉴·단추의 전체 보기(46차): 지우고 되돌린 직후 0개를 고르던 결함을 고쳤다
- [x] 가운데 버튼 두 번 누르기의 전체 보기도 다시 그리기를 기다리기(57차): 뷰가 앱의 전체 보기(`zoomToExtents`)를 불러 미뤄 둔 다시 그리기를 먼저 끝낸다
- [x] 파일 크기의 제곱으로 느려지는 자리: 해치 고리 수의 제곱과 무늬 선 수 × 변 수(61차), DWG 블록 목록이 같은 도형을 되풀이해 가리키는 파일(62차 — 처음 한 번만 넣고 알린다.
  정점 6,000개 폴리선을 6,000번 가리킨 DWG 95KB가 읽기 1.7초·장면 2.9초·선분 3,599만 개에서 0.04초·객체 1개로)
- [x] 무늬 선마다 모든 변의 선 번호 범위를 구하는 일(무늬 선 수 × 변 수) — 86차에 재 보니 고칠 만큼 크지 않아 그대로 둔다: 실제 도면 50개의 무늬 해치 1,655개 무늬 자르기가 모두 합쳐 151ms,
  가장 무거운 해치가 4.5ms(GRAVEL 무늬 선 41개 × 변 851개)다. 합성 경계(변 5만 개)에서도 시간은 만드는 선분 수(약 60만 개)에 비례하고,
  무늬 선 하나의 준비(선 번호 범위 + 계수 정렬)는 변 5만 개에 약 0.9ms다. 기본 무늬는 무늬 선이 많아야 25개(GRAVEL, 방향 19개)라 같은 방향끼리 나눠 쓸 몫도 작다
- [x] Arial·Times와 글자 폭이 같은 OFL 글꼴(Liberation)로 트루타입 문자 배치 맞추기
- [x] 사용자 컴퓨터의 SHX 글꼴 불러오기(SHXFONTS, 일반·큰 글꼴·유니코드, 복합 선종류 도형과 SHAPE 객체)
- [x] 다각형·원 뷰포트 자르기(화면 스텐실, PDF·SVG 자르기 경로)
- [x] XCLIP 블록 자르기(사각형·다각형·반전, 경계 틀)(반전은 763차)
- [x] 프록시 그림(사용자 객체, ODA 명세 29장의 선·원·호·다각형·메시·셸·문자·색·변환)
- [x] 아주 깊이 확대했을 때 곡선 다시 나누기(보이는 영역 세부 장면)
- [x] PSLTSCALE(뷰포트마다 점선 무늬를 종이 길이로 맞춤, 화면·PDF·SVG·플롯)
- [x] 이미지·가리기 자르기 경계 방향, 맞춤 폴리선의 호, 폭 0 세그먼트, IMAGEFRAME·WIPEOUTFRAME(변수 객체에 저장)
- [x] 아주 큰 도면(수백만 객체) 읽기·메모리 최적화(DXF 바이트 토큰화로 문자열 한계 없이, 장면 상자·글리프를 형식 배열로, 워커→메인 상자 전송; 합성 300만 객체 DXF·DWG를 4GB 힙에서 읽고 그림)
- [x] 큰 도면 점진 빌드(첫 화면에 보이는 객체부터 그려 보이고 나머지는 만드는 대로 이어 그림), 메인 문서 사본 줄이기(장면 뒤에 큰 블록 객체를 묶음으로 부호화해 보냄), 묶음 그리기 호출 줄이기(전체 보기에서 작은 묶음을 큰 칸 무리로 합침)
- [x] 큰 도면 정점 평탄 좌표(경량 폴리선·해치 폴리선 경계 정점을 수 배열로 — 100만 객체 문서 힙 670→555MB), 워커 쪽 문서 부호화 더 빠르게(모양별 쓰기 함수·수 배열 한꺼번에 — 0.9~1.0→0.68초)
- [x] 나머지 정점 평탄 좌표(2026-10-28): 2D·3D POLYLINE·다각형 메시·폴리페이스 정점, 해치 모서리(선·호·타원호·스플라인) 경계, MESH 정점·면·모서리, 지시선 정점을 수 배열로
  (합성 객체 하나 2D 폴리선 1,207→506B·3D 1,516→609B·모서리 해치 1,972→1,109B·지시선 743→393B, 정점 섞음 100만 객체 문서 힙 1,050→685MB)
- [x] 스플라인 조정점·맞춤점 평탄 좌표(2026-10-29): 조정점·맞춤점을 수 배열로(실제 도면의 스플라인 856개 하나 1,866→1,106B,
  합성 2만 개 조정점 스플라인 965→358B·맞춤점 스플라인 790→293B. 실제 도면 412개의 저장 바이트·장면 지문 그대로)
- [ ] 다중 지시선(MULTILEADER) 정점 평탄 좌표: 선 하나의 정점이 평균 1개라(다중 지시선 2,507개에 점 2,600개) 선 객체 184 → 120B로 작아 뒤로 미룬다
- [ ] 점 객체·공통 속성 줄이기: 실제 도면 2,770개를 재 보니(2026-10-29, Node 힙) 선 596,425개 하나 570B 중 점 객체 둘이 210B(37%),
  점(POINT) 20,738개 하나 362B 중 점 객체 105B(29%)·고유 색 32B다. 점 객체 둘을 수 배열 하나로 바꿔도 선 하나가 약 104B(18%) 줄고(같은 Node에서 잰 어림), 공통 속성은 ByLayer 색을 이미 함께 쓰며
  도면층·선종류·소유자 이름을 하나로 모아도 객체 하나 19B(2%)라 30%에 못 미쳐 뒤로 미룬다.
  (735차 덧말: 색 번호 색(ByBlock·1~255)도 얼린 색 하나를 함께 써 고유 색 32B는 트루컬러·색상표 이름 색에만 남는다)
  26차에 다시 보니 `.start`·`.end`를 바로 읽는 줄이 소스 100개 파일 408줄(다른 모양 것도 섞임), LINE 종류를 가리키는 곳이 115곳이라
  스플라인처럼 쓰는 곳마다 풀어 쓰고 되담기에는 위험이 커서 하지 않았다(공개 객체 모양도 바뀐다)
- [x] 실제 도면 2,770개 훑기(읽기 → 장면 → DXF·DWG 쓰기 → 다시 읽기, ezdxf와 AutoCAD가 같은 도면을 쓴 DXF로 대조)에서 찾은 것:
  R2007 이전 DWG 이름의 \U+ 글자 풀기, DWG 문자 맞춤점 기본값 (0, 0)(가운데·오른쪽 맞춤 문자 위치), 호 길이·꺾기 반지름 치수 종류 값(AutoCAD 5·9),
  쉐이프 번호만 있는 SHAPE를 DXF에 번호(70)로 남기기, 없는 블록을 가리키는 블록 참조를 DWG에 빈 블록으로
- [x] 실제 도면 훑기 도구(`npm run sweep`, `sweep:compare`): 같은 표본으로 고치기 전·후를 견준다. 2,770개 한 바퀴가 4갈래로 약 1분(ezdxf 대조를 더하면 약 2분)
- [x] 편집 명령 불변식 훑기 도구(`npm run edit-audit`, 74차): 실제 도면마다 MOVE·COPY·ROTATE·MIRROR·EXPLODE·ERASE+OOPS 뒤 쓰이지 않는 익명 블록·블록 밖 색인·
  왕복 손실·명령 취소를 본다(69·71·72차 결함을 찾은 점검). 실제 도면 40개에서 찾은 표 대칭 뒤 남던 *T 블록도 고쳤다
- [x] 편집 훑기를 명령 19가지와 핸들 중복·소유자·색인 점검으로 넓히기(75차): 연관 배열이 복사한 치수 블록에 핸들·블록 레코드가 없던 것을 고쳤다
- [x] 배치(도면 공간)에서도 편집 훑기(76차, `--space`): 실제 도면 22개 배치에서 명령 418회 문제 0
- [x] 훑기 도구로 569MB 킬 지도 훑기(67차): 원본 요약(객체 290만 개)이 힙 5.2GiB였다. 요약을 V8 직렬화 덩어리(힙 밖 1.9GiB)에 두고 다시 읽은 문서는 요약을 쌓지 않고 견주어,
  힙이 가장 많을 때 2.8GiB로 끝까지 훑는다(22.6분). DXF R2018·DWG R2018·R2004 왕복은 필드 차이 없음, R2000 DWG는 트루컬러 3개(형식에 자리가 없다 — 56차에도 18개 파일)
- [x] 도면 841개 ezdxf 대조 훑기(68차): 숨긴 사용자 객체(시애틀 도면 틀의 숨긴 RTEXT, 276개 파일)를 그림으로 옮겨 쓸 때 조각이 보이던 것을 숨긴 채로.
  남은 대조 차이는 설계대로(그림 조각과 그 색, ACIS → 모서리 선, 블록 없는 치수의 `*D` 블록, 그림 없는 사용자 객체·DWG OLE 빼고 알리기)이거나
  비교·ezdxf 쪽 표현(소수 6자리 반올림의 반 값, LEADER 법선, ACAD_TABLE 선종류, 캐럿 표기, R12 MVIEW 뷰 높이, 핸들 없는 R11)이다
- [x] 훑기에 남은 왕복 차이(2026-10-27, 2,770개 — 같은 도면을 AutoCAD가 쓴 DWG·DXF 짝으로 옳은 값을 정함):
  DXF 문자열의 캐럿 표기(`^J`·`"^ "`)를 읽을 때 풀기(문자 차이 49 → 0개, DXF로 연 도면을 DWG로 저장하면 `^J` 글자가 들어가던 것),
  DWG R2013+ SPLINE의 첫 값·플래그·매듭 매개변수 ↔ DXF 70(1024·32·64·128, 닫힘 1) 맞추기(맞춤점 스플라인을 균일 매듭으로 쓰던 것),
  2D 폴리선 정점 Z를 고도로 덮어 쓰지 않기(정점 차이 88 → 0개). 비그래픽 객체가 빠지는 것은 설계대로임을 확인하고 훑기에서 따로 센다
  (같은 형식·판 저장은 원본 자료 그대로, 다른 형식·판은 옮길 자료가 없어 저장 전 확인에 알리고 뺀다 — 재질·비주얼 스타일은 AutoCAD가 다시 만든다)
- [x] 맞춤점 방식 스플라인의 DWG 저장(2026-10-28, 훑기 플래그 차이 42 → 2개·맞춤점 차이 23 → 1개): AutoCAD가 같은 도면을 쓴 DWG·DXF 짝으로
  AutoCAD의 보간을 정했다(3차, 조정점 = 맞춤점 + 2, 매듭 = 정규화하지 않은 맞춤점 매개변수, 끝 접선 = 그 끝의 도함수, 없으면 자연 끝 — 짝 22개에서 1e-12).
  다시 구한 곡선이 같을 때만 맞춤점 자료로 쓰고, 조정점만 남은 1024 스플라인은 맞춤점 자료를 되살린다. R2000~R2010은 현 길이만 맞춤점 자료(AutoCAD와 같다).
  DWG 맞춤점 자료를 읽으면 AutoCAD와 같은 조정점을 채우고(전에는 이 앱의 보간으로 그려 현 길이의 4~25% 달랐다), SPLINE·SPLINEDIT도 같은 보간
- [x] 로컬 대조 전체 시험의 스플라인 실패 15개(2026-10-28): 기준 DXF가 맞춤점 자료를 맞춤점만으로 쓰는 표현 차이(AutoCAD DXF와 DWG 리더에는 같은 조정점·매듭이 있다)를
  대조 비교에서 AutoCAD DXF 꼴로 맞추고, 그 근거를 AutoCAD가 쓴 표본 짝 시험으로 지킨다. 대조 자료를 모두 줄 때만 도는 `npm run test:oracle`로 큰 변경 전후에 확인한다
- [ ] 닫힌 맞춤점 스플라인과 맞춤 공차가 있는 스플라인의 AutoCAD 계산(주기 보간·근사): 실물 짝이 없어 DWG에는 조정점으로 쓰고 알린다.
  훑기에 남은 스플라인 차이 3개는 닫힌 곡선이다(AutoCAD DXF 70의 2048 비트 2개, 이 앱이 만든 닫힌 맞춤점 곡선 1개)
- [x] 알리지 않고 빠지던 비그래픽 객체(2026-10-27, 5개 파일 → 0): DXF로 옮길 수 없는 객체가 섞인 연관 동작을 통째로 뺄 때 저장 전 확인에 알리고,
  IMAGE를 지운 뒤 남은 그림 반응자도 빠진다고 알린다. 로컬 대조(쓴 DWG 31개·DWG 리더 8개·같은 핸들 3개)의 실패는 R2000~R2007 DXF가 동적 블록 정의를
  `*U<n>`으로 쓰는 기준 쪽 표현 차이(AutoCAD도 같다)라 대조 비교에서 맞췄다
- [ ] 연관 동작의 DWG 전용 객체(서수 치수 동작 몸체·점 참조 매개변수 등)를 DXF로 옮기기(AutoCAD가 같은 도면을 쓴 DWG·DXF 짝으로 배치를 정해야 한다)
- [ ] DWG 쓰기의 동적 블록 정의 익명 비트를 AutoCAD처럼 판에 맞추기(AutoCAD는 R2007 이하 DWG에 1, R2010 이상에 0 — AutoCAD에서 열어 확인 필요)
- [x] R2000~R2013 DXF·DWG의 여러 단 MTEXT(단마다 이어진 MTEXT 객체와 ACAD 확장 자료): 한 단을 골라도 모든 단을 함께 고른다(특성 팔레트·이동·지우기가 묶음 전체에),
  저장하면 단 객체와 확장 자료가 그대로 남는다
- [x] 여러 단 MTEXT 묶음 마무리(2026-11-06, 90차): 복사·붙여넣기·배열·회전·축척 복사·분해한 사본도 새 단끼리 이은 묶음(단 위치가 첫 단에서 단 폭 + 간격씩일 때),
  R2018로 저장하면 첫 단 자리의 한 객체로 합치고 R2013 이하로 저장하면 단 정보 확장 자료와 단 객체로 나눈다(AutoCAD가 같은 도면을 R2018·R2007로 쓴 짝 24개 객체와 같다),
  묶음 그립(위치·단 폭·간격·높이, 수동 높이는 단마다)과 묶음 전체의 제자리 편집(글이 단 사이로 흐른다), 화면에서 단을 단 폭으로 줄 바꾸기
- [x] 글자를 읽을 수 있게 두는 대칭을 묶음 전체 상자로(113차): 묶음의 모든 단을 고르고 배치가 맞으면 단 폭으로 잰 묶음 전체 상자를 거울상 자리에 둔다 — 단 차례가 그대로이고,
  다른 단이 묶음 상자 밖으로 나가지 않고, R2018로 합친 자리가 객체 하나를 대칭한 자리와 같으며(예전에는 첫 단 41이 전체 폭이 아닐 때 어긋났다), 대칭 복사본도 새 단끼리 이어진다(MIRROR·그립 대칭·ALIGN). 일부만 고른 묶음과 배치가 어긋난 묶음은 예전처럼 제 상자.
  실제 도면 841개에는 R2000~R2013 꼴 묶음이 없고 R2018 꼴 단 자료 1,714개도 모두 단 수 1 이하라 합성으로만 확인했다
- [ ] 여러 단 MTEXT 남은 것: 흐름 거꾸로·왼쪽 위가 아닌 부착점의 단 배치(근거가 없어 R2013 이하로는 단 정보를 빼고 쓴다), 묶음 { } 안이나 묶음 밖 서식 뒤의 문단을 단 객체로 나누기(AutoCAD가 어떻게 나누는지 근거 필요),
  R2013 이하 꼴 묶음을 화면에서 AutoCAD 2010+처럼 한 객체로 흘려 그리기(단 사이로 넘어가는 문단), 자동 높이 동적 단의 단 수를 화면 글꼴로 세기
- [x] 언어 사전의 오역(101차): STEP 56차 금지 낱말 짝 후보 389줄 판정(맞음 167·오역 205·용어 17)과 같은 꼴을 사전 전체에서 더 찾아 고침 —
  배치(layout)를 batch·placement·deployment로, 문자(text)를 character로, 치수·배열·축척·플롯·지시선·블록·해치의 동음이의, 이웃 줄로 밀린 번역, 바뀐 옵션 글자·명령 이름.
  바뀐 번역 영어 323·독일어 488·일본어 68·중국어 528개, 막는 시험(100차 사전 961곳 → 0곳)
- [x] 언어 사전의 부정·조건과 남은 용어(102차): 부정이 빠졌을 수 있는 줄 235 판정(맞음 193·다른 오역 함께 고침 37·뒤집힘 3·빠짐 2)과 같은 꼴을 사전 전체에서 더 찾아 고침 —
  끼어든 부정·"~이 아닙니다"를 "~일 수 없다"로 옮긴 것, 저장 경고의 쓰다(write)를 use로, 빠진 고를 글자, 플롯 안 함·현재 제외의 뒤집힘, 이웃 줄을 삼키거나 낱말을 잃은 번역,
  독일어 도면층 Ebene → Layer(성·격을 줄마다), 일본어 画層·중국어 图层 통일, 문자(TEXT)를 글자로 옮긴 곳, 중국어 치수 标注·尺寸线·尺寸界线, 1인칭.
  바뀐 번역 영어 166·독일어 496·일본어 118·중국어 410개, 막는 시험(101차 사전 1,139곳 → 0곳)
- [x] 프롬프트 괄호 짝과 중국어 옵션·용어(113차): 명령행이 읽는 [ ]·< > 짝이 깨진 번역 중국어 18줄·독일어 10줄, 영어로 남은 중국어 옵션 이름("Smelt(M)" 등), 플롯 绘图 → 打印, 도면 공간 → 图纸空间,
  솔리드 纯色 → 实体, 그대로 나오던 번역 틀 글. 바뀐 줄 중국어 93·독일어 10, 네 언어 괄호 짝과 중국어 옵션 영어 낱말·용어를 막는 시험(`tests/i18n-prompts.test.ts`)
- [x] 동음이의 자르기와 명령 취소(115차): 자르기를 TRIM(Trim·Stutzen·トリム·修剪)·CLIP(Clip·Zuschneiden·クリップ·反向剪裁)·CUTCLIP(Cut·Ausschneiden·切り取り·剪切)·다중선 절단(MLEDIT 도구 이름)으로 나누고,
  EXTRIM 메뉴가 "양쪽"으로 뒤집혀 있던 것을 고치고, 명령 취소를 Cancel·Abbrechen으로 옮긴 영어 24줄·독일어 21줄을 UNDO로 고침(Autodesk 언어별 도움말). 바뀐 번역 줄 영어 48·독일어 40·일본어 27·중국어 14개
- [x] CLIP의 자르기와 쓰다(사용·씀)(116차): CLIP 리본 단추·명령 이름은 한국어판에서 TRIM과 같은 "자르기"라 사전 열쇠가 같았다. CLIP 쪽 원문 끝에 보이지 않는 U+2060을 붙여 열쇠를 가르고
  (한국어 화면 글은 그대로, 첫 화면 조각의 번역층은 그대로 — 도면 글 표시 `ft()`의 U+2068·U+2069와 같은 길) Clip·Zuschneiden·クリップ·剪裁로 옮김(Autodesk CLIP·XCLIP 도움말의 명령 이름).
  쓰다가 든 열쇠 164개 가운데 네 언어가 write·use로 갈린 29줄을 소스의 쓰임으로 가려, 이름·명령·옵션을 쓰는(사용) 줄을 write로 옮긴 것과 저장 경고를 use로 옮긴 것을 고침
  (같은 줄의 3D 면 Gesicht·脸部, 와이어 电线, REFEDIT 작업 세트 개수, 단독 "작업 세트"는 REFSET 도움말 낱말로, 선택 순환 Select Cycle·Wählen Sie Zyklus는 SELECTIONCYCLING 도움말 낱말로). 바뀐 번역 줄 영어 11·독일어 13·일본어 10·중국어 9개
- [x] TEXTMASK 가리기와 기본값을 붙인 프롬프트(117차): TEXTMASK의 가리기 유형 "가리기(W)"와 WIPEOUT 이름을 숨기기(Hide·Ausblenden·隠す·隐藏)에서
  Wipeout·Abdeckung·ワイプアウト·区域覆盖로(Autodesk TEXTMASK·TEXTUNMASK·WIPEOUT·WIPEOUTFRAME 언어별 도움말), 유형 이름을 끼운 줄에 남던 한국어는 열쇠 8개로 막음.
  도우미가 " <기본값>:"을 붙인 프롬프트(소스에서 글 그대로 넘긴 96개 중 명령행 79개)가 일반 틀에 걸리거나 통째로 네 언어 모두 한국어로 보이던 것을
  화면 번역 고리(`fileguard.ts` translateTail — 본문만 옮기고 기본값·친 입력은 그대로)로 고치고, 이로써 처음 보이게 된 본문 오역(스플라인 차수를 주문으로, 맞춤 공차를 custom으로,
  도넛 甜甜圈, 단 간격 排水沟 등)을 SPLINE·SPLINEDIT·POLYGON·DONUT·단 설정 도움말 낱말로 고침. 프롬프트 앞 조각이 "(…[)"로 깨진 독일어·중국어 줄, DIMPOST·DIMAPOST의
  머리말·꼬리말(header/footer → prefix/suffix), 쓰다 줄 156개를 읽어 쓰기 경로 경고를 use로 옮긴 14열쇠도 고침. 바뀐 번역 줄 영어 28·독일어 55·일본어 33·중국어 44개, 더한 열쇠 8개
- [x] 기본값이 옵션 이름인 프롬프트와 SCALETEXT·치수 단위 탭·GRID 주(118차): 도우미가 "[예(Y)/아니오(N)] <예>:"·"<켜기>"처럼 옵션 이름을 기본값으로 끼운 줄을
  화면 번역 고리(`fileguard.ts` defaultWord — 그 옵션의 번역에서 고를 글자를 뗀 낱말, 명령행은 프롬프트 요소의 옵션 목록 `data-kw`)로 옮김. 117차 소스의 끼운 앱 글 템플릿 118개에서 한국어가 남은 명령행 템플릿 115 → 62(11개는 통째 글로).
  SCALETEXT 도면 높이(P)·객체 일치·축척 비율(Paper height·Papierhöhe·用紙上の高さ·图纸高度 — "Scale Scale (S)"·"尺度尺度(S)"이던 것), 치수 스타일 1차·대체 단위 탭
  (Primary·Alternate Units, Primär·Sekundäreinheiten, 基本·変換単位, 主·换算单位), GRID 주(M)를 Note·Hinweis·注記·注释(주석)로 옮긴 것(Major·Haupt·主軸·主)과 중국어 주 뷰포트·주 도면·주 격자선,
  가리기 프레임 줄·F키 켜기·끄기 줄(`<객체 스냅 켜기>` 등 8가지)·선가중치 표시 줄·F5 등각평면 줄(끼운 켜기·끄기·왼쪽 대신 통째 열쇠), 등각평면을 Conformal·Konforme·共形(등각 사상)으로 옮긴 것(ISOPLANE 도움말 Isoplane·isometrische Ebene·アイソメ平面·等轴测平面),
  AutoLISP 선택 세트(所选套装 → 选择集), 여러 줄 문자 단 설정의 열(列 → 栏·段組み, 단 설정·-MTEXT 도움말)과 거터(Dachrinne·排水沟·ガーター → Bundsteg·栏间距·段の間隔),
  맞춤(fit)·맞춤점을 Custom·Benutzerdefiniert·配合·Ausrichten·对齐로 옮긴 줄(SPLINE·SPLINEDIT 도움말 Fit·Anpassen·拟合), 치수 스타일 기호 및 화살표 탭을 고침. 바뀐 번역 줄 영어 28·독일어 46·일본어 40·중국어 58개, 더한 열쇠 32개
- [x] 열쇠 가르기(119차, 116차 CLIP "자르기"와 같은 U+2060 — 한국어 화면 글은 그대로): 치수 스타일 맞춤 탭(Fit·Anpassen·フィット·调整 — 맞춤 탭 도움말)과
  단 설정 대화 상자의 열 폭(Column width·Spaltenbreite·段の幅·栏宽 — 단 설정 대화 상자 도움말), 독일어 맞춤 옵션 Einpassungsoption. 더한 열쇠 2개(8,402 → 8,404).
  같은 차수에 주석 축척·주석 객체 낱말(Kommentarskala·评论评分·コメントオブジェクト 등 → Beschriftungsmaßstab·注释比例·異尺度対応オブジェクト, OBJECTSCALE 대화 상자 도움말)과
  맞춤 탭 칸 이름(전체 축척 사용을 Vollbildmodus·使用全屏(전체 화면)으로 옮긴 것 등 → Globaler Skalierfaktor·使用全局比例)도 고침. 바뀐 번역 줄 영어 9·독일어 19·일본어 10·중국어 15개
- [ ] 언어 사전에 남은 것(102차 점검, 119차 갱신): 길이 비로 찾는 밀림은 언어마다 상위 30~45줄만 읽음(그 아래는 판정 안 함).
  앱 글을 끼운 줄 가운데 설정 줄("연관 = 예"·"결합 = 예"·"섬 = 일반" 등 17)·옵션이 아닌 기본값(3)·문장 속에 끼운 앱 글(42)과 상태 막대 등각평면 메뉴("{0}등각평면 {1}")는 끼운 값이 한국어로 남는다
  (틀 {0}은 도면 자료일 수 있어 옮기지 않는다 — 줄마다 통째 열쇠로 쓰거나 값이 옵션인지 알 수 있는 자리에서만 옮긴다). 여러 줄 문자의 단(column — 한국어 열쇠는 "열")은
  118차에 여러 줄 문자에만 쓰는 열쇠를 栏·段組み로 고쳤고, 119차에 단 설정 대화 상자의 "열 폭"(段の幅·栏宽)과 치수 스타일 맞춤 탭(调整)을 U+2060으로 갈랐다(대화 상자 글).
  명령행 옵션 이름으로 쓰는 "맞춤"은 120차에 MVIEW를, 121차에 COPY 배열·TEXT 자리맞추기를 맞춤 탭과 같은 열쇠로(도움말 Fit·Anpassen·フィット·调整), -PLOT 축척 맞춤을 새 열쇠(U+2060 둘 —
  Fit·Einpassen·フィット·布满)로 갈랐다(옵션 이름 일치는 U+2060을 빼고 견준다). JUSTIFYTEXT 맞춤(도움말 拟合, 독일어 도움말은 영어 Fit)과 속성 정의 대화 상자의 자리맞추기 목록은 그대로다.
  121차에 LEADER 주석(A)를 새 열쇠(Annotation·Maßtext·注釈·注释)로 가르고 지시선 주석 줄의 독일어 Kommentar를 LEADER Maßtext·QLEADER Beschriftung으로, 중국어 격자 29줄을 栅格으로 고쳤다.
  "주석" 한 열쇠를 주석 특성(Annotative — Beschriftung·異尺度対応·注释性)·주석 탭(Annotate)·DWGPROPS 주석(Comments)이 함께 써 영어가 모두 Annotation이다.
  "주석"이 든 열쇠 77개 가운데 119차에는 주석 축척·주석 객체 줄을, 121차에는 지시선 주석 줄을 고쳤다. 주석 특성 옵션(텍스트 높이·-BLOCK의 "주석(A)" — 일본어 注釈·중국어 注释, -HATCH 주석(AN) — 영어 Annotation,
  "{0} 또는 [주석(A)]" 틀 — 영어 Comment)은 그대로다. GRID 주(M)는 主로 두었다(도움말 제목은 主栅格线). 중국어 눈금(tick) 두 줄이 网格인 것도 그대로다.
  -HATCH 솔리드와 함께 쓰는 "솔리드(S)"의 독일어 Vollflächig는 TEXTMASK 도움말(Volumenkörper)과 다르지만 -SCHRAFF 도움말을 확인하지 못해 그대로.
  풀다·받다는 사전을 읽어 보니 뜻이 틀린 줄을 찾지 못했다. 명령 취소의 일본어(取り消し 19줄)·중국어(撤销 59줄)는 뜻이 맞아 공식어(元に戻す·放弃)로 바꾸지 않았다. 중국어 도면(drawing) 绘图·图形 섞임(AutoCAD 도움말은 图形 — 114차에 문서를 뜻하는 68줄을 고치고, 도면을 绘图로 둔 17줄은 그대로: 도면 영역은 공식어 绘图区域이고, 높이·방향·번호·틀·범위·한계·머리말·폴더·요소는 공식어를 확인하지 못했다).
  원어민 감수는 여전히 필요
- [x] 도면에서 온 글은 번역하지 않기(104차): 사전 열쇠·다른 언어 번역 글과 같은 이름, 나눔 글이 든 이름이 화면 번역층에서 바뀌던 것을 막음 —
  번역층 고리(`fileGuard`)와 편집기 쪽 지킴(`ft()` 자리 표시, 값=글 고르기 항목, 명령행·알림의 이름 표), 팔레트·대화 상자·명령행 길 50여 곳.
  하네스(합성 DXF, 83걸음)에서 도면 이름이 바뀐 번역 쓰기 영어·독일어·일본어·중국어 각 711 → 0, 영어 → 한국어로 바꾸기 1,286 → 0
  (세어진 2·4번은 앱 글). 문자 스타일 대화 상자의 글꼴 이름("굴림" → "Roll")도 옮기지 않게 함
- [x] 명령행 출력·프롬프트의 도면 글(105차): 출력 길 1,418곳을 소스로 훑어 도면 글을 끼우는 444곳(94파일)과 문제 글 함수를 `ft()`로 감쌈 —
  문자 내용·속성 값·프롬프트·도면층 설명·하이퍼링크·외부 참조 경로·파일 이름·그룹·UCS·뷰·도면층 상태 이름, 친 입력의 되풀이, AutoLISP 출력·프롬프트.
  하네스(합성 DXF에 이름 표 밖 도면 글을 더함) 명령행 걸음에서 도면 글이 바뀐 번역 쓰기 영어·독일어·일본어·중국어 각 5 → 0, 영어 → 한국어로 바꾸기 10 → 2(앱 글).
  값(AutoLISP 오류 글·도면 변수·저장 DXF·키워드 값·기록 복사)에는 표시가 섞이지 않음(LISP 오류 글이 값이 되던 곳은 고침)
- [x] 휴대폰 보기 카드의 도면 글(106차): 명령행이 지켜보는 쪽에 도면 글 표시를 둔 글을 주고(`shownPrompt`), 카드는 결과 줄·프롬프트·키워드와
  `<기본값>` 단추에 표시를 그대로 그린다(값 — 명령 이름·키워드·단추 견주기 — 에서만 뺌). 하네스에서 고치기 전 바뀌던 `<기본값>` 단추("표준" → "Standard")와
  BCOUNT 줄의 블록 이름("표" → "Table")이 그대로
- [x] 간접 출력의 파일 글(107차): 스크립트 실행기가 다시 찍는 줄(구석·폴리곤 점 되풀이, "…에 객체가 없습니다", 멈춘 까닭의 명령 오류 글 — 명령행 출력 고리가
  표시를 둔 글도 함께 줌)과 파일 읽기 오류·알림(ATTEXT 템플릿·추출 알림, ATTIN 핸들, 치수 스타일 파일, 치수 스타일 가져오기 알림)의 파일 글을 `ft()`로 감쌈
- [x] 대화 상자 알림 글의 파일·도면 이름(108차): 확인(`ask`)·양식 안내(`note`)·검사 오류·알림 줄·대화 상자 제목에 끼우는 도면·파일 이름을 `ft()`로 감쌈 —
  페이지 설정·도면층 상태·도면층 필터 관리자, 플롯 스타일 선택, PLOTSTAMP 미리보기, 배치 내보내기·작성, 전송 요약, 이름 바꾸기, 매개변수 관리자,
  여러 줄 스타일, SHX 글꼴 목록, 속성 편집, 치수 스타일 삭제, MKLTYPE 등
- [x] 대화 상자 목록·표·고르기 항목의 도면 이름(109차): 값이 블록 키·핸들·번호라 고르기 항목 지킴(값 = 글)이 못 알아보던 고르기 항목과 표시 없이 넣던 칸 —
  LAYOUTMOVE, 다중 지시선·여러 줄·테이블 스타일 대화 상자의 스타일 고르기, TABLE 삽입, 특성 팔레트 다중 지시선 스타일, 사용자 화살촉 블록, SCALELISTEDIT·객체 축척 목록,
  블록 팔레트 라이브러리 파일, CAD 표준 파일 이름·비교 값 칸, 치수 스타일 비교 표, PUBLISH 시트 줄, 그룹 필터 메뉴(네 언어 시험)
- [ ] 도면 글 번역에 남은 것(105차·107차·108차·109차): 앱 글이 도면 이름과 우연히 같으면 그 줄·조각은 한국어로 남는다. 고르기 항목 지킴(값 = 글)·`listBox`처럼
  글이 값과 같다는 것으로 도면 글을 알아보는 곳은, 값을 따로 둔 새 대화 상자에서 다시 빠질 수 있다(새 대화 상자는 `ft`·`translate="no"`를 직접 쓴다).
  전송 보고서처럼 파일로 쓰는 글에는 표시를 넣지 않는다
- [x] EXPLODE 뒤 소유 블록 기억(101차 점검): 103차 "큰 확정 뒤 소유 블록 찾기"로 끝남(확정이 넣은 객체마다 적지 않고 밀린 자리를 옮겨 찾아, 다음 명령이 표 전체를 다시 만들지 않음)

## 다른 형식

OpenCAD의 다음 뷰어로 SKP(SketchUp), STEP, NC(G-code·MPR 등)를 같은 방식(서버 없이 브라우저 안에서)으로 만듭니다.
2026-10-16부터 형식마다 별도 저장소에서 개발하며, 남은 일도 각 저장소 README에 있습니다.

- [opencad-viewer3d](https://github.com/GyuTae-Kim/opencad-viewer3d): 공용 3D 뷰어 코어(WebGL2)
- [opencad-nc](https://github.com/GyuTae-Kim/opencad-nc): G-code·Heidenhain 평문·woodWOP MPR
- [opencad-step](https://github.com/GyuTae-Kim/opencad-step): STEP(AP203·AP214·AP242)
- [opencad-skp](https://github.com/GyuTae-Kim/opencad-skp): SketchUp 2021~2026

이 저장소에서 3D 문서를 열던 탭·리본·패널 화면(`src/app/view3d/`)은 커밋 `d7c584a`에서 볼 수 있습니다.
