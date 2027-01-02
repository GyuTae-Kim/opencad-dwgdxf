/** 화면 골격: 제목 막대, 리본, 파일 탭, 배치 탭, 상태 막대, 시작 화면 */
import type { App, UiHooks } from '../app';
import { beginOpen, showAnalyticsSettings } from 'opencad-site-kit/analytics';
import { isFramed } from 'opencad-site-kit/embed/app';
import { openUrlFinalAllowed, openUrlInit, resolveOpenUrl } from 'opencad-site-kit/open-url';
import { MODEL_SPACE, tableKey } from '../../core/model';
import { unitAbbr } from '../../core/units';
import { ALL_SNAPS, SNAP_NAMES } from '../snap';
import { Palette, colorToHeader, currentColor } from './palettes';
import type { CadColor, Entity } from '../../core/model';
import { aciToRgb, rgbToCss } from '../../core/color';
import { colorText } from '../inquiry';
import { type Field, GENERAL_FIELDS, applyField, commonValue } from '../propedit';
import { currentLayer, setCurrentLayer } from '../layers';
import { layerStateNames, newLayerState, restoreLayerStateNamed } from '../layerstate';
import { runScriptFile, scriptRunner } from '../dashcmds';
import { loadLispFile } from '../lisp';
import { addShxFonts, readShx } from '../shxfonts';
import { addCtbFiles } from '../ctblib';
import { isoState, setIso } from '../viewtools-iso';
import { maximized, maximizedLabel } from '../viewtools-vpmax';
import { markBy, pickColor } from './colorpick';
import { type MenuItem, closeOnBack, dialog, focusables, formatBytes, h, iconSpan, inAppWindow, linksOutOfAppWindow, loggedNow, moveMenuOpener, clickKind, refocusStuck, relangToasts, showMenu, showText, tabKeyTarget, toast, toastArea, undoToast } from './dom';
import { applyUpdate } from '../pwa-app';
import { icon } from './icons';
import { MobileView, isCoarse, onCoarseChange, readMobileMode, startInViewMode } from './mobileview';
import { RECENT_MAX_SIZE, type RecentRecord, RecentStore, recentTimeLabel } from '../recent';
import { CHUNK_TEXT, MEMORY_TEXT, isMemoryFailure, openErrorInfo, type OpenErrorInfo } from '../openerror';
import { shareHtmlItems } from '../sharehtml';
import { OPEN_URL_MOVED, OPEN_URL_REFUSALS, askOpenUrl, confirmCrossOrigin, crossOriginFailure, openLinkItems, openOriginal, withoutOpenQuery } from '../openurl';
import { applyColorTheme, colorTheme, setColorTheme, THEME_EVENT } from '../theme';
import { type AnnoStatus, annoStatus } from '../annoscale-status';
import { DEGREE_UNITS, POLAR_COMMON_ANGLES, formatPolarAngle } from '../polar';
import { foldCount, layoutClasses, revealX, ribbonOverlay, statusHidden, watchViewport, wheelToHorizontal } from './layout';
import { ft, kindName, unmark } from '../filetext';
import { localizeNow } from '../i18n';
import { uiText } from '../i18n-text';
import { currentLanguage } from '../../../site/i18n-core.mjs';
import type { WeChatLanguage } from 'opencad-site-kit/wechat';

interface Btn {
  cmd?: string;
  label: string;
  icon: string;
  tip?: string;
  menu?: { label: string; cmd: string; icon?: string }[];
  noDoc?: boolean;
  run?: () => void;
}

interface Panel {
  title: string;
  large?: Btn[];
  cols?: Btn[][];
  /** 리본 안의 고르기 상자(현재 도면층, 색·선종류·선가중치) */
  custom?: 'layer' | 'props';
}

/** 리본 단추 풍선 도움말: 아직 없는 명령이면 "준비 중"을 붙인다(원문 한국어 — 화면 언어로는 번역 모듈이 바꾼다) */
export function ribbonTip(tip: string, known: boolean): string {
  return known ? tip : `${tip} — 준비 중`;
}

/** 파일 고르기가 거르는 확장자(마우스 기기만 — 손가락 기기는 거르지 않는다) */
const FILE_ACCEPT = '.dxf,.dwg,.scr,.lsp,.mnl,.DXF,.DWG,.SCR,.LSP,.MNL';

/** 누를 때마다 한 걸음인 리본 명령(405차 — 두 번 누르면 두 걸음): 확대·축소·이전 뷰 */
const STEP_CMDS = new Set(['ZOOMIN', 'ZOOMOUT', 'ZOOMPREVIOUS']);

const RIBBON: { tab: string; panels: Panel[] }[] = [
  {
    tab: '홈',
    panels: [
      {
        title: '그리기',
        large: [
          { cmd: 'LINE', label: '선', icon: 'line', tip: '선 (L)' },
          { cmd: 'PLINE', label: '폴리선', icon: 'pline', tip: '폴리선 (PL)' },
          {
            cmd: 'CIRCLE',
            label: '원',
            icon: 'circle',
            tip: '원 (C)',
            menu: [
              { label: '중심, 반지름', cmd: 'CIRCLE', icon: 'circle' },
              { label: '2점', cmd: 'CIRCLE 2P', icon: 'circle' },
              { label: '3점', cmd: 'CIRCLE 3P', icon: 'circle' },
              { label: '접선, 접선, 반지름', cmd: 'CIRCLE T', icon: 'circle' },
              { label: '접선, 접선, 접선', cmd: 'CIRCLE TTT', icon: 'circle' },
            ],
          },
          {
            cmd: 'ARC',
            label: '호',
            icon: 'arc',
            tip: '호 (A)',
            menu: [
              // AutoCAD 리본의 호 방법 11가지: ARC에 미리 고른 응답(역슬래시 = 사용자 입력, ; = Enter)
              { label: '3점', cmd: 'ARC', icon: 'arc' },
              { label: '시작점, 중심점, 끝점', cmd: 'ARC \\ C', icon: 'arc' },
              { label: '시작점, 중심점, 각도', cmd: 'ARC \\ C \\ A', icon: 'arc' },
              { label: '시작점, 중심점, 길이', cmd: 'ARC \\ C \\ L', icon: 'arc' },
              { label: '시작점, 끝점, 각도', cmd: 'ARC \\ E \\ A', icon: 'arc' },
              { label: '시작점, 끝점, 방향', cmd: 'ARC \\ E \\ D', icon: 'arc' },
              { label: '시작점, 끝점, 반지름', cmd: 'ARC \\ E \\ R', icon: 'arc' },
              { label: '중심점, 시작점, 끝점', cmd: 'ARC C', icon: 'arc' },
              { label: '중심점, 시작점, 각도', cmd: 'ARC C \\ \\ A', icon: 'arc' },
              { label: '중심점, 시작점, 길이', cmd: 'ARC C \\ \\ L', icon: 'arc' },
              { label: '연속', cmd: 'ARC ;', icon: 'arc' },
            ],
          },
        ],
        cols: [
          [
            { cmd: 'RECTANG', label: '직사각형', icon: 'rect', tip: '직사각형 (REC)' },
            { cmd: 'POLYGON', label: '폴리곤', icon: 'polygon', tip: '정다각형 (POL)' },
            { cmd: 'ELLIPSE', label: '타원', icon: 'ellipse', tip: '타원 (EL)' },
          ],
          [
            { cmd: 'SPLINE', label: '스플라인', icon: 'spline', tip: '스플라인 (SPL)' },
            {
              cmd: 'HATCH',
              label: '해치',
              icon: 'hatch',
              tip: '해치 (H)',
              menu: [
                { label: '해치', cmd: 'HATCH', icon: 'hatch' },
                { label: '그라데이션', cmd: 'GRADIENT', icon: 'hatch' },
                { label: '해치 편집', cmd: 'HATCHEDIT', icon: 'hatch' },
                { label: '경계', cmd: 'BOUNDARY', icon: 'pline' },
              ],
            },
            {
              cmd: 'POINT',
              label: '점',
              icon: 'point',
              tip: '점 (PO)',
              menu: [
                { label: '여러 점', cmd: 'POINT', icon: 'point' },
                { label: '등분할', cmd: 'DIVIDE', icon: 'point' },
                { label: '길이 분할', cmd: 'MEASURE', icon: 'point' },
              ],
            },
          ],
          [
            { cmd: 'XLINE', label: '구성선', icon: 'xline', tip: '구성선 (XL)' },
            { cmd: 'RAY', label: '광선', icon: 'ray' },
            { cmd: 'DONUT', label: '도넛', icon: 'donut', tip: '도넛 (DO)' },
          ],
          [
            { cmd: 'HELIX', label: '나선', icon: 'spline', tip: '나선 (HELIX)' },
            { cmd: 'SKETCH', label: '스케치', icon: 'pline', tip: '마우스로 그리는 자유 곡선 (SKETCH)' },
            {
              cmd: '3DPOLY',
              label: '3D 폴리선',
              icon: 'pline',
              tip: '3D 폴리선 (3P)',
              menu: [
                { label: '3D 폴리선', cmd: '3DPOLY', icon: 'pline' },
                { label: '3D 면', cmd: '3DFACE', icon: 'polygon' },
                { label: '트레이스', cmd: 'TRACE', icon: 'pline' },
              ],
            },
          ],
          [
            { cmd: 'REVCLOUD', label: '구름형 수정 기호', icon: 'polygon', tip: '구름형 수정 기호 (REVCLOUD)' },
            { cmd: 'WIPEOUT', label: '가리기', icon: 'rect', tip: '뒤의 객체를 가리는 영역 (WIPEOUT)' },
            {
              cmd: 'MLINE',
              label: '여러 줄',
              icon: 'xline',
              tip: '여러 줄 (ML)',
              menu: [
                { label: '여러 줄', cmd: 'MLINE', icon: 'xline' },
                { label: '여러 줄 편집', cmd: 'MLEDIT', icon: 'xline' },
                { label: '여러 줄 스타일', cmd: 'MLSTYLE', icon: 'settings' },
              ],
            },
          ],
        ],
      },
      {
        title: '수정',
        cols: [
          [
            { cmd: 'MOVE', label: '이동', icon: 'move', tip: '이동 (M)' },
            {
              cmd: 'COPY',
              label: '복사',
              icon: 'copy',
              tip: '복사 (CO)',
              menu: [
                { label: '복사', cmd: 'COPY', icon: 'copy' },
                { label: '여러 번 복사', cmd: 'COPYM', icon: 'copy' },
                { label: '이동·복사·회전·축척', cmd: 'MOCORO', icon: 'move' },
              ],
            },
            { cmd: 'STRETCH', label: '신축', icon: 'stretch', tip: '신축 (S)' },
          ],
          [
            { cmd: 'ROTATE', label: '회전', icon: 'rotate', tip: '회전 (RO)' },
            { cmd: 'MIRROR', label: '대칭', icon: 'mirror', tip: '대칭 (MI)' },
            { cmd: 'SCALE', label: '축척\u{2060}', icon: 'scale', tip: '축척 (SC)' },
          ],
          [
            {
              cmd: 'TRIM',
              label: '자르기',
              icon: 'trim',
              tip: '자르기 (TR)',
              menu: [
                { label: '자르기', cmd: 'TRIM', icon: 'trim' },
                { label: '경계 한쪽 모두 자르기', cmd: 'EXTRIM', icon: 'trim' },
              ],
            },
            { cmd: 'EXTEND', label: '연장', icon: 'extend', tip: '연장 (EX)' },
            { cmd: 'OFFSET', label: '간격띄우기', icon: 'offset', tip: '간격띄우기 (O)' },
          ],
          [
            { cmd: 'FILLET', label: '모깎기', icon: 'fillet', tip: '모깎기 (F)' },
            { cmd: 'CHAMFER', label: '모따기', icon: 'chamfer', tip: '모따기 (CHA)' },
            {
              cmd: 'ARRAYRECT',
              label: '배열',
              icon: 'arrayRect',
              tip: '배열 (AR)',
              menu: [
                { label: '직사각형 배열', cmd: 'ARRAYRECT', icon: 'arrayRect' },
                { label: '원형 배열', cmd: 'ARRAYPOLAR', icon: 'arrayPolar' },
                { label: '경로 배열', cmd: 'ARRAYPATH', icon: 'spline' },
                { label: '배열 대화상자', cmd: 'ARRAYCLASSIC', icon: 'settings' },
                { label: '배열 편집', cmd: 'ARRAYEDIT', icon: 'arrayRect' },
                { label: '배열 원본 편집 저장', cmd: 'ARRAYCLOSE S', icon: 'save' },
                { label: '배열 원본 편집 취소', cmd: 'ARRAYCLOSE D', icon: 'close' },
              ],
            },
          ],
          [
            { cmd: 'ERASE', label: '지우기', icon: 'erase', tip: '지우기 (E, Delete)' },
            { cmd: 'EXPLODE', label: '분해', icon: 'explode', tip: '분해 (X)' },
            { cmd: 'JOIN', label: '결합', icon: 'join', tip: '결합 (J)' },
          ],
          [
            {
              cmd: 'PEDIT',
              label: '폴리선 편집',
              icon: 'pline',
              tip: '폴리선 편집 (PE)',
              menu: [
                { label: '폴리선 편집', cmd: 'PEDIT', icon: 'pline' },
                { label: '스플라인 편집', cmd: 'SPLINEDIT', icon: 'spline' },
                { label: '혼합 곡선', cmd: 'BLEND', icon: 'spline' },
                { label: '방향 반전', cmd: 'REVERSE', icon: 'redo' },
              ],
            },
            { cmd: 'ALIGN', label: '정렬', icon: 'move', tip: '정렬 (AL)' },
            { cmd: 'OVERKILL', label: '중복 정리', icon: 'erase', tip: '겹치거나 중복된 객체 정리 (OVERKILL)' },
          ],
        ],
      },
      {
        title: '주석',
        large: [{ cmd: 'MTEXT', label: '문자', icon: 'mtext', tip: '여러 줄 문자 (MT)' }],
        cols: [
          [
            { cmd: 'DIMLINEAR', label: '선형 치수', icon: 'dimLinear', tip: '선형 치수 (DLI)' },
            { cmd: 'MLEADER', label: '지시선', icon: 'leader', tip: '다중 지시선 (MLD)' },
            { cmd: 'TEXT', label: '단일 행', icon: 'text', tip: '단일 행 문자 (DT)' },
          ],
        ],
      },
      {
        title: '도면층\u{2060}',
        large: [{ cmd: 'LAYER', label: '도면층 특성', icon: 'layers', tip: '도면층 목록에서 켜기·동결·잠금·색을 바꿉니다 (LA)' }],
        custom: 'layer',
        cols: [
          [
            { cmd: 'LAYOFF', label: '끄기', icon: 'layerOff', tip: '고른 객체의 도면층을 끕니다' },
            { cmd: 'LAYFRZ', label: '동결', icon: 'snow', tip: '고른 객체의 도면층을 동결합니다' },
            { cmd: 'LAYISO', label: '격리', icon: 'layerIso', tip: '고른 객체의 도면층만 남깁니다' },
          ],
          [
            { cmd: 'LAYON', label: '모두 켜기', icon: 'layerAll' },
            { cmd: 'LAYTHW', label: '모두 동결 해제', icon: 'sun' },
            { cmd: 'LAYUNISO', label: '격리 해제', icon: 'layers' },
          ],
          [
            { cmd: 'LAYWALK', label: '도면층 탐색', icon: 'eye', tip: '고른 도면층만 잠시 보기 (LAYWALK)' },
            { cmd: 'COPYTOLAYER', label: '도면층에 복사', icon: 'copy', tip: '객체를 다른 도면층에 복사 (COPYTOLAYER)' },
            { cmd: 'LAYERP', label: '이전', icon: 'undo', tip: '도면층 설정을 한 단계 전으로 (LAYERP)' },
          ],
          [
            { cmd: 'LAYERSTATE', label: '도면층 상태', icon: 'layerAll', tip: '도면층 상태 저장·복원·가져오기 (LAS, Ctrl+Shift+L)' },
            { cmd: 'SETBYLAYER', label: 'ByLayer로', icon: 'matchprop', tip: '고른 객체의 색·선종류·선가중치·투명도를 ByLayer로 (SETBYLAYER)' },
          ],
        ],
      },
      {
        title: '특성',
        large: [{ cmd: 'MATCHPROP', label: '특성 일치', icon: 'matchprop', tip: '한 객체의 특성을 다른 객체에 복사합니다 (MA)' }],
        custom: 'props',
      },
      {
        title: '유틸리티',
        large: [
          {
            cmd: 'MEASUREGEOM',
            label: '측정',
            icon: 'ruler',
            tip: '빠른 측정·거리·반지름·각도·면적·부피 (MEA)',
            menu: [
              { label: '빠른 측정', cmd: 'MEASUREQUICK', icon: 'quick' },
              { label: '거리', cmd: 'DIST', icon: 'dist' },
              { label: '반지름', cmd: 'MEASURERADIUS', icon: 'radius' },
              { label: '각도', cmd: 'MEASUREANGLE', icon: 'angle' },
              { label: '면적', cmd: 'AREA', icon: 'area' },
              { label: '방 면적표', cmd: 'ROOMAREAS', icon: 'table' },
              { label: '구적도 · 면적 산출 근거', cmd: 'AREABASIS', icon: 'area' },
              { label: '도면층 물량표', cmd: 'LAYERQTY', icon: 'table' },
              { label: '배관 · 배선 수량', cmd: 'RUNQTY', icon: 'pline' },
              { label: '기호 세기', cmd: 'SYMBOLCOUNT', icon: 'find' },
              { label: '전기 회로 · 부하표', cmd: 'CIRCUITS', icon: 'table' },
              { label: '조도 계산', cmd: 'ROOMLIGHT', icon: 'table' },
              { label: '덮는 범위', cmd: 'COVERAGE', icon: 'table' },
              { label: '주차 구획', cmd: 'PARKING', icon: 'table' },
              { label: '계단', cmd: 'STAIR', icon: 'offset' },
              { label: '방의 전개도', cmd: 'ROOMELEV', icon: 'rect' },
              { label: '타일 나누기', cmd: 'TILELAYOUT', icon: 'table' },
              { label: '천장 나누기', cmd: 'CEILLAYOUT', icon: 'table' },
              { label: '관로 종단도', cmd: 'SEWER', icon: 'polyline' },
              { label: '철근 일람표', cmd: 'REBAR', icon: 'table' },
              { label: '보 · 기둥 물량', cmd: 'FRAMEQTY', icon: 'table' },
              { label: '철골 물량', cmd: 'STEELQTY', icon: 'table' },
              { label: '벽 물량', cmd: 'WALLQTY', icon: 'table' },
              { label: '기초 · 슬래브 물량', cmd: 'SLABQTY', icon: 'table' },
              { label: '지붕 물량', cmd: 'ROOFQTY', icon: 'table' },
              { label: '방수 · 단열 · 미장 물량', cmd: 'COATQTY', icon: 'table' },
              { label: '포장 · 경계석 물량', cmd: 'PAVEQTY', icon: 'table' },
              { label: '물량 내역서', cmd: 'BILLQTY', icon: 'table' },
              { label: '평면에서 IFC 만들기', cmd: 'IFCEXPORT', icon: 'save' },
              { label: '점 번호와 좌표표', cmd: 'POINTSET', icon: 'point' },
              { label: '지반 · 등고선 · 토공량', cmd: 'TERRAIN', icon: 'area' },
              { label: '부피', cmd: 'MEASUREVOLUME', icon: 'volume' },
            ],
          },
        ],
        cols: [
          [
            { cmd: 'ID', label: 'ID 점', icon: 'id', tip: '점의 좌표 (ID)' },
            { cmd: 'LIST', label: '리스트', icon: 'list', tip: '객체 정보를 명령행에 보입니다 (LI)' },
            { cmd: 'SELECTALL', label: '모두 선택', icon: 'selectAll', tip: 'Ctrl+A' },
          ],
          [
            {
              cmd: 'QSELECT',
              label: '신속 선택',
              icon: 'selectAll',
              tip: '종류·특성·값으로 고르기 (QSELECT)',
              menu: [
                { label: '신속 선택', cmd: 'QSELECT', icon: 'selectAll' },
                { label: '선택 필터', cmd: 'FILTER', icon: 'find' },
              ],
            },
            { cmd: 'SELECTSIMILAR', label: '유사 선택', icon: 'selectAll', tip: '같은 종류·도면층·이름의 객체 고르기' },
            { cmd: 'QUICKCALC', label: '계산기', icon: 'quick', tip: '계산기 (QC)' },
          ],
        ],
      },
      {
        title: '그룹',
        cols: [
          [
            { cmd: 'GROUP', label: '그룹', icon: 'blocks', tip: '그룹 만들기 (G)' },
            { cmd: 'UNGROUP', label: '그룹 해제', icon: 'explode' },
            { cmd: 'PICKSTYLE', label: '그룹 선택', icon: 'selectAll', tip: '그룹 단위 고르기 켜기·끄기 (Ctrl+Shift+A)' },
          ],
        ],
      },
    ],
  },
  {
    tab: '삽입',
    panels: [
      {
        title: '블록',
        large: [{ cmd: 'INSERT', label: '삽입', icon: 'insert', tip: '블록 삽입 (I)' }],
        cols: [
          [
            { cmd: 'BLOCK', label: '만들기', icon: 'block', tip: '블록 만들기 (B)' },
            { cmd: 'BEDIT', label: '편집', icon: 'block', tip: '블록 편집기 (BE)' },
            { cmd: 'WBLOCK', label: '블록 쓰기', icon: 'save', tip: '블록·객체를 새 도면 파일로 (W)' },
          ],
          [
            { cmd: 'BATTMAN', label: '속성 관리', icon: 'list', tip: '블록 속성 관리자' },
            { cmd: 'ATTSYNC', label: '속성 동기화', icon: 'redo' },
            { cmd: 'MINSERT', label: '다중 삽입', icon: 'arrayRect', tip: '행·열로 배열한 블록 참조' },
          ],
          [{ cmd: 'ATTIPEDIT', label: '속성 바로 편집', icon: 'insert', tip: '누른 속성 하나의 값 고치기 (ATTIPEDIT)' }],
          [
            { cmd: 'BCOUNT', label: '블록 개수', icon: 'list' },
            { cmd: 'BURST', label: '속성 남기고 분해', icon: 'explode' },
            { cmd: 'BLOCKREPLACE', label: '블록 대치', icon: 'insert' },
          ],
          [
            { cmd: 'ADCENTER', label: '디자인센터', icon: 'blocks', tip: '다른 도면의 블록·도면층·스타일 가져오기 (Ctrl+2)' },
            { cmd: 'BLOCKSPALETTE', label: '블록 팔레트', icon: 'blocks', tip: '현재 도면·최근·라이브러리 블록을 미리보기로 삽입 (BLOCKSPALETTE)' },
          ],
          [
            { cmd: 'ATTOUT', label: '속성 내보내기', icon: 'list', tip: '블록 속성을 탭 구분 파일로 (ATTOUT)' },
            { cmd: 'ATTIN', label: '속성 가져오기', icon: 'list', tip: '고친 속성 파일을 읽어 값 바꾸기 (ATTIN)' },
            { cmd: 'ATTEXT', label: '속성 추출', icon: 'table', tip: 'CDF·SDF·DXF로 속성 추출 (ATTEXT)' },
            { cmd: 'ATTNUMBER', label: '속성 번호 매기기', icon: 'list', tip: '고른 블록의 속성에 도면에 없는 번호를 차례로 (ATTNUMBER)' },
          ],
          [
            { cmd: 'DYNPROPS', label: '동적 특성', icon: 'props', tip: '동적 블록 참조의 매개변수 값' },
            { cmd: 'RESETBLOCK', label: '블록 재설정', icon: 'redo', tip: '동적 블록 참조를 정의 기본값으로' },
            { cmd: 'COUNT', label: '개수', icon: 'list', tip: '블록별 개수, 누르면 참조를 고르고 확대 (COUNT)' },
          ],
        ],
      },
      {
        title: '참조',
        large: [{ cmd: 'EXTERNALREFERENCES', label: '외부 참조', icon: 'folder', tip: '외부 참조·이미지·PDF 언더레이 (XR)' }],
        cols: [
          [
            // 끝의 U+2060: TRIM의 "자르기"와 사전 열쇠를 가른다(imageclip.ts의 CLIP 이름과 같다 — 116차)
            { cmd: 'CLIP', label: '자르기\u{2060}', icon: 'trim', tip: '블록·외부 참조·이미지·언더레이·뷰포트를 경계로 자르기 (CLIP)' },
            { cmd: 'IMAGECLIP', label: '이미지 자르기', icon: 'trim', tip: '래스터 이미지 자르기 (ICL)' },
            { cmd: 'PDFCLIP', label: 'PDF 자르기', icon: 'trim', tip: 'PDF 언더레이 자르기' },
          ],
          [
            { cmd: 'XATTACH', label: 'DWG 부착', icon: 'folder', tip: 'DWG·DXF를 외부 참조로 부착 (XA)' },
            { cmd: 'IMAGEATTACH', label: '이미지 부착', icon: 'sample', tip: '래스터 이미지 부착 (IAT)' },
            { cmd: 'PDFATTACH', label: 'PDF 부착', icon: 'exportPdf', tip: 'PDF 페이지를 언더레이로 부착' },
          ],
          [
            { cmd: 'XBIND', label: '기호 결합', icon: 'layers', tip: '외부 참조의 도면층·블록·스타일을 이 도면에 결합 (XB)' },
            { cmd: 'XOPEN', label: '참조 열기', icon: 'open', tip: '외부 참조를 새 탭으로 열기 (XOPEN)' },
          ],
          [
            { cmd: 'REFEDIT', label: '참조 편집', icon: 'block', tip: '블록·외부 참조를 제자리에서 고치기 (REFEDIT)' },
            { cmd: 'REFSET', label: '작업 세트', icon: 'selectAll', tip: '참조 편집 작업 세트에 객체 추가·제거' },
            { cmd: 'REFCLOSE', label: '참조 닫기', icon: 'close', tip: '참조 편집 변경 사항 저장·취소' },
          ],
        ],
      },
      {
        title: '데이터',
        cols: [
          [
            { cmd: 'FIELD', label: '필드', icon: 'text', tip: '날짜·파일 이름·객체 특성 등을 문자에 넣기' },
            { cmd: 'UPDATEFIELD', label: '필드 업데이트', icon: 'redo', tip: '고른 문자의 필드를 다시 계산' },
            { cmd: 'HYPERLINK', label: '하이퍼링크', icon: 'info', tip: '객체에 웹 주소·도면 안 위치 넣기(Ctrl+클릭으로 열기)' },
          ],
          [
            { cmd: 'DATAEXTRACTION', label: '데이터 추출', icon: 'table', tip: '블록 개수·속성을 표나 CSV로 (DX)' },
            { cmd: 'LAYERQTY', label: '도면층 물량표', icon: 'table', tip: '도면층마다 선 길이·해치 면적·블록 개수, 누르면 그 객체들을 고름 (LAYERQTY)' },
            { cmd: 'RUNQTY', label: '배관 · 배선', icon: 'pline', tip: '이어진 선을 따라가 굵기마다의 길이와 이음쇠 · 기호의 수를 셉니다 (RUNQTY)' },
            { cmd: 'SYMBOLCOUNT', label: '기호 세기', icon: 'find', tip: '블록이 아닌 기호 하나를 두르면 같은 모양을 모두 찾아 방 · 도면층마다 셉니다 (SYMBOLCOUNT)' },
            { cmd: 'CIRCUITS', label: '전기 회로', icon: 'table', tip: '배선을 따라가 전등과 콘센트의 회로를 가르고, 분전반마다의 부하표와 회로 번호와 화살표를 넣습니다 (CIRCUITS)' },
            { cmd: 'ROOMLIGHT', label: '조도 계산', icon: 'table', tip: '방마다 드는 등의 수와 점마다의 밝기를 내고, 등을 늘어놓아 넣습니다 (ROOMLIGHT)' },
            { cmd: 'COVERAGE', label: '덮는 범위', icon: 'table', tip: '감지기나 소화기가 덮지 못하는 데와 카메라에 보이지 않는 데를 방마다 찾습니다 (COVERAGE)' },
            { cmd: 'PARKING', label: '주차 구획', icon: 'table', tip: '선을 따라 놓거나 두른 자리에 채우고, 번호를 매기고, 종류마다 셉니다 (PARKING)' },
            { cmd: 'STAIR', label: '계단', icon: 'offset', tip: '층고에서 단을 셈해 평면 · 단면 · 표를 넣고, 값을 고치면 함께 다시 그립니다 (STAIR)' },
            { cmd: 'ROOMELEV', label: '방의 전개도', icon: 'rect', tip: '평면의 방마다 벽의 폭과 문 · 창의 자리를 읽어 방 안에서 바라본 전개도와 방향 표시를 넣고, 평면이 바뀌면 맞춥니다 (ROOMELEV)' },
            { cmd: 'TILELAYOUT', label: '타일 나누기', icon: 'table', tip: '전개도의 벽과 방의 바닥에 줄눈을 긋고 온 장 · 자른 장 · 드는 장수와 좁은 조각의 자리를 냅니다 (TILELAYOUT)' },
            { cmd: 'CEILLAYOUT', label: '천장 나누기', icon: 'table', tip: '방마다 천장재의 줄눈을 나눠 온 장 · 자른 장과 좁은 조각, 등과 디퓨저가 칸에 맞는지, 몰딩의 길이를 셈합니다 (CEILLAYOUT)' },
            { cmd: 'TERRAIN', label: '지반 · 토공량', icon: 'area', tip: '측량한 점에서 등고선과 종단 · 횡단면도, 깎기와 쌓기의 양을 냅니다 (TERRAIN)' },
            { cmd: 'SEWER', label: '관로 종단도', icon: 'polyline', tip: '관로의 선에서 맨홀마다의 관 바닥과 흙덮기를 셈해 종단도와 표를 넣고, 값을 고치면 함께 다시 그립니다 (SEWER)' },
            { cmd: 'REBAR', label: '철근 일람표', icon: 'table', tip: '배근의 글과 철근의 선에서 개수 · 길이 · 무게를 세어 모양 그림이 든 일람표를 넣고, 고치면 함께 바꿉니다 (REBAR)' },
            { cmd: 'FRAMEQTY', label: '보 · 기둥 물량', icon: 'table', tip: '구조 평면의 부호마다 길이를 재고 일람표의 단면과 배근을 찾아 콘크리트 · 거푸집 · 철근을 셈합니다 (FRAMEQTY)' },
            { cmd: 'STEELQTY', label: '철골 물량', icon: 'table', tip: '철골 평면의 부재마다 부호와 규격을 이어 길이와 무게와 칠하는 넓이를 셈합니다 (STEELQTY)' },
            { cmd: 'WALLQTY', label: '벽 물량', icon: 'table', tip: '평면의 벽을 종류마다 나눠 길이와 넓이를 재고 벽돌 · 석고보드 · 스터드의 수를 셈합니다 (WALLQTY)' },
            { cmd: 'SLABQTY', label: '기초 · 슬래브 물량', icon: 'table', tip: '평면의 기초와 슬래브를 일람표와 맞춰 콘크리트 · 거푸집 · 철근과 버림콘크리트의 양을 셈합니다 (SLABQTY)' },
            { cmd: 'ROOFQTY', label: '지붕 물량', icon: 'table', tip: '지붕 평면의 물매에서 면마다의 기운 넓이와 마루 · 추녀 · 골 · 처마 · 박공의 기운 길이와 자재의 장수를 셈합니다 (ROOFQTY)' },
            { cmd: 'COATQTY', label: '방수 · 단열 · 미장 물량', icon: 'table', tip: '방의 이름마다 바닥과 벽과 천장의 어디에 얼마나 높이 바르는지 정하면 넓이와 구석의 길이와 시키는 양을 셈합니다 (COATQTY)' },
            { cmd: 'PAVEQTY', label: '포장 · 경계석 물량', icon: 'table', tip: '대지와 조경의 평면에서 자재마다의 포장 넓이와 켜와 장수, 자재와 자재 사이의 경계석의 길이와 개수를 셈합니다 (PAVEQTY)' },
            { cmd: 'BILLQTY', label: '물량 내역서', icon: 'table', tip: '벽 · 마감 · 보 · 기둥 · 기초 · 슬래브 · 철근의 물량을 품목마다 모아 할증과 단가를 곱한 한 장의 내역서를 만듭니다 (BILLQTY)' },
          ],
        ],
      },
    ],
  },
  {
    tab: '주석',
    panels: [
      {
        title: '문자',
        large: [{ cmd: 'MTEXT', label: '여러 줄 문자', icon: 'mtext', tip: '여러 줄 문자 (MT)' }],
        cols: [
          [
            { cmd: 'TEXT', label: '단일 행', icon: 'text', tip: '단일 행 문자 (DT)' },
            { cmd: 'FIND', label: '찾기 및 대치', icon: 'find', tip: '도면 안의 문자를 찾아 이동하거나 바꿉니다 (FIND)' },
            { cmd: 'STYLE', label: '문자 스타일', icon: 'text', tip: '문자 스타일 (ST)' },
          ],
          [
            { cmd: 'TXT2MTXT', label: '여러 줄로 변환', icon: 'mtext', tip: '한 줄 문자를 여러 줄 문자로 결합 (TXT2MTXT)' },
            { cmd: 'TEXTALIGN', label: '문자 정렬', icon: 'text', tip: '기준 문자에 맞춰 문자 줄 세우기 (TEXTALIGN)' },
            { cmd: 'ARCTEXT', label: '원호 정렬 문자', icon: 'arc', tip: '호를 따라 문자 놓기 (ARCTEXT)' },
          ],
          [
            { cmd: 'SCALETEXT', label: '문자 축척', icon: 'scale', tip: '문자 높이를 한 번에 바꾸기' },
            { cmd: 'JUSTIFYTEXT', label: '자리맞추기', icon: 'text', tip: '위치는 그대로 두고 자리맞추기만 바꾸기' },
          ],
        ],
      },
      {
        title: '치수',
        large: [
          { cmd: 'DIM', label: '치수', icon: 'dimLinear', tip: '객체에 맞는 치수를 자동으로 (DIM)' },
          { cmd: 'DIMLINEAR', label: '선형', icon: 'dimLinear', tip: '선형 치수 (DLI)' },
        ],
        cols: [
          [
            { cmd: 'DIMALIGNED', label: '정렬', icon: 'dimAligned', tip: '정렬 치수 (DAL)' },
            { cmd: 'DIMANGULAR', label: '각도', icon: 'dimAngular', tip: '각도 치수 (DAN)' },
            { cmd: 'DIMRADIUS', label: '반지름', icon: 'dimRadius', tip: '반지름 치수 (DRA)' },
          ],
          [
            { cmd: 'DIMDIAMETER', label: '지름', icon: 'dimDiameter', tip: '지름 치수 (DDI)' },
            { cmd: 'DIMSTYLE', label: '치수 스타일', icon: 'dimLinear', tip: '치수 스타일 (D)' },
            { cmd: 'DIMLIST', label: '치수 목록', icon: 'dimlist', tip: '도면의 치수와 실제 측정값을 비교합니다' },
          ],
          [
            { cmd: 'DIMJOGGED', label: '꺾기', icon: 'dimRadius', tip: '꺾기 반지름 치수 (DJO)' },
            { cmd: 'QDIM', label: '빠른 치수', icon: 'dimLinear', tip: '고른 객체에 연속·기준선·반지름 치수 한 번에' },
            { cmd: 'PLANDIM', label: '평면 치수', icon: 'dimLinear', tip: '평면의 벽 · 개구부 · 축을 읽어 바깥 세 줄과 방 안의 치수를 한 번에 (PLANDIM)' },
            { cmd: 'DIMSPACE', label: '간격 조정', icon: 'dimAligned', tip: '평행 치수 간격 맞추기' },
          ],
          [
            { cmd: 'DIMBREAK', label: '끊기', icon: 'break', tip: '치수·지시선을 교차하는 곳에서 끊기' },
            { cmd: 'DIMJOGLINE', label: '꺾어진 선형', icon: 'dimLinear', tip: '선형 치수에 꺾기선 (DJL)' },
            { cmd: 'DIMOVERRIDE', label: '재지정', icon: 'settings', tip: '치수 변수 재지정 (DOV)' },
          ],
          [
            { cmd: 'DIMEDIT', label: '치수 편집', icon: 'dimLinear', tip: '문자·기울기 (DED)' },
            { cmd: 'DIMTEDIT', label: '문자 위치', icon: 'text', tip: '치수 문자 옮기기·정렬' },
            { cmd: 'TOLERANCE', label: '공차', icon: 'rect', tip: '기하 공차 (TOL)' },
          ],
          [
            { cmd: 'DIMREASSOCIATE', label: '다시 연관', icon: 'dimLinear', tip: '치수를 객체에 다시 연관 (DRE)' },
            { cmd: 'DIMDISASSOCIATE', label: '연관 해제', icon: 'dimLinear', tip: '치수의 연관 끊기 (DDA)' },
            { cmd: 'DIMREGEN', label: '치수 재생성', icon: 'redo', tip: '연관 치수를 다시 맞추기' },
          ],
          [{ cmd: 'DIMINSPECT', label: '검사', icon: 'dimLinear', tip: '검사 치수(레이블·검사율 프레임)' }],
        ],
      },
      {
        title: '지시선',
        large: [{ cmd: 'MLEADER', label: '다중 지시선', icon: 'leader', tip: '다중 지시선 (MLD)' }],
        cols: [
          [
            { cmd: 'QLEADER', label: '빠른 지시선', icon: 'leader', tip: '지시선과 여러 줄 문자 (LE)' },
            { cmd: 'MLEADEREDIT', label: '추가·제거', icon: 'leader', tip: '다중 지시선에 지시선 추가·제거 (MLE)' },
            { cmd: 'MLEADERALIGN', label: '정렬', icon: 'leader', tip: '다중 지시선 정렬 (MLA)' },
          ],
          [
            { cmd: 'MLEADERCOLLECT', label: '수집', icon: 'blocks', tip: '블록 다중 지시선 모으기 (MLC)' },
            { cmd: 'MLEADERSTYLE', label: '지시선 스타일', icon: 'settings', tip: '다중 지시선 스타일 (MLS)' },
            { cmd: 'LEADER', label: '옛 지시선', icon: 'leader', tip: '지시선과 주석 (LEAD)' },
          ],
        ],
      },
      {
        title: '표',
        large: [{ cmd: 'TABLE', label: '테이블', icon: 'table', tip: '표 삽입 (TB)' }],
        cols: [
          [
            { cmd: 'TABLEDIT', label: '셀 문자', icon: 'text', tip: '표 셀 문자 편집(표를 두 번 눌러도 됨)' },
            { cmd: 'TABLECELL', label: '셀 편집', icon: 'table', tip: '행·열 삽입·삭제, 병합, 정렬 (TCELL)' },
            { cmd: 'TABLESTYLE', label: '테이블 스타일', icon: 'settings', tip: '테이블 스타일 (TS)' },
          ],
          [
            { cmd: 'POINTSET', label: '좌표표', icon: 'point', tip: '점에 번호를 달고 좌표를 표와 파일로 내고, 잰 좌표와 비교합니다 (POINTSET)' },
          ],
        ],
      },
      {
        title: '중심선',
        cols: [
          [
            { cmd: 'CENTERMARK', label: '중심 표식', icon: 'circle', tip: '원·호의 중심 표식 (CM)' },
            { cmd: 'CENTERLINE', label: '중심선', icon: 'xline', tip: '두 선 사이 중심선 (CL)' },
          ],
        ],
      },
      {
        title: '주석 축척',
        large: [{ cmd: 'SCALELISTEDIT', label: '축척 리스트', icon: 'scale', tip: '도면 축척 편집 (SCALELISTEDIT)' }],
        cols: [
          [
            { cmd: 'OBJECTSCALE', label: '축척 추가/삭제', icon: 'scale', tip: '주석 객체 축척 (OBJECTSCALE)' },
            { cmd: 'AIOBJECTSCALEADD', label: '현재 축척 추가', icon: 'plus', tip: '고른 주석 객체에 현재 주석 축척 추가' },
            { cmd: 'AIOBJECTSCALEREMOVE', label: '현재 축척 삭제', icon: 'erase', tip: '고른 주석 객체에서 현재 주석 축척 삭제' },
          ],
          [
            { cmd: 'ANNORESET', label: '위치 재설정', icon: 'move', tip: '모든 축척 표현의 위치를 현재 표현의 위치로 (ANNORESET)' },
            { cmd: 'ANNOUPDATE', label: '주석 업데이트', icon: 'text', tip: '문자를 문자 스타일의 주석 설정에 맞춤' },
          ],
        ],
      },
    ],
  },
  {
    tab: '파라메트릭',
    panels: [
      {
        title: '기하학적',
        large: [{ cmd: 'AUTOCONSTRAIN', label: '자동 구속', icon: 'lock', tip: '선택한 객체에 기하 구속 자동 적용' }],
        cols: [
          [
            { cmd: 'GCCOINCIDENT', label: '일치', icon: 'point' },
            { cmd: 'GCCOLLINEAR', label: '동일선상', icon: 'line' },
            { cmd: 'GCCONCENTRIC', label: '동심', icon: 'circle' },
          ],
          [
            { cmd: 'GCFIX', label: '고정', icon: 'lock' },
            { cmd: 'GCPARALLEL', label: '평행', icon: 'xline' },
            { cmd: 'GCPERPENDICULAR', label: '직교', icon: 'ortho' },
          ],
          [
            { cmd: 'GCHORIZONTAL', label: '수평', icon: 'dimLinear' },
            { cmd: 'GCVERTICAL', label: '수직', icon: 'dimLinear' },
            { cmd: 'GCTANGENT', label: '접선', icon: 'arc' },
          ],
          [
            { cmd: 'GCSMOOTH', label: '부드럽게', icon: 'spline' },
            { cmd: 'GCSYMMETRIC', label: '대칭', icon: 'mirror' },
            { cmd: 'GCEQUAL', label: '동일', icon: 'ruler' },
          ],
          [{ cmd: 'CONSTRAINTBAR', label: '구속 막대', icon: 'eye', tip: '구속 막대 표시·숨기기 (CBAR)' }],
        ],
      },
      {
        title: '치수',
        large: [{ cmd: 'DCLINEAR', label: '선형', icon: 'dimLinear', tip: '선형 치수 구속' }],
        cols: [
          [
            { cmd: 'DCALIGNED', label: '정렬', icon: 'dimAligned' },
            { cmd: 'DCANGULAR', label: '각도', icon: 'dimAngular' },
            { cmd: 'DCRADIUS', label: '반지름', icon: 'dimRadius' },
          ],
          [
            { cmd: 'DCDIAMETER', label: '지름', icon: 'dimDiameter' },
            { cmd: 'DCHORIZONTAL', label: '수평', icon: 'dimLinear' },
            { cmd: 'DCVERTICAL', label: '수직', icon: 'dimLinear' },
          ],
          [{ cmd: 'DCDISPLAY', label: '표시', icon: 'eye', tip: '동적 치수 구속 표시·숨기기' }],
        ],
      },
      {
        title: '관리',
        cols: [
          [
            { cmd: 'DELCONSTRAINT', label: '구속 삭제', icon: 'erase', tip: '선택한 객체의 구속 모두 지우기' },
            { cmd: 'PARAMETERS', label: '매개변수 관리자', icon: 'list', tip: '치수 구속·사용자 매개변수 (PAR)' },
          ],
        ],
      },
    ],
  },
  {
    tab: '뷰',
    panels: [
      {
        title: '탐색',
        // 432차(WCAG 3.2.4): 오른쪽 누름·상태 막대·휴대폰 단추와 같은 이름 「전체 보기」 — AutoCAD 낱말 「범위」는 풍선에 괄호로(도움말 표와 같은 글)
        large: [{ cmd: 'ZOOMEXTENTS', label: '전체 보기', icon: 'extents', tip: '전체 보기(범위)' }],
        cols: [
          [
            { cmd: 'ZOOM W', label: '윈도우', icon: 'zoomWindow' },
            { cmd: 'ZOOMPREVIOUS', label: '이전', icon: 'zoomPrev' },
            { cmd: 'PAN', label: '초점이동', icon: 'pan' },
          ],
          [
            { cmd: 'ZOOMIN', label: '확대', icon: 'zoomIn' },
            { cmd: 'ZOOMOUT', label: '축소', icon: 'zoomOut' },
          ],
        ],
      },
      {
        title: '팔레트',
        cols: [
          [
            { cmd: 'PROPERTIES', label: '특성', icon: 'props' },
            { cmd: 'LAYER', label: '도면층', icon: 'layers' },
            { cmd: 'DIMLIST', label: '치수 목록', icon: 'dimlist' },
          ],
          [
            { cmd: 'FIND', label: '찾기 및 대치', icon: 'find' },
            { cmd: 'DWGINFO', label: '도면 정보', icon: 'info' },
            { cmd: 'UNITS', label: '도면 단위', icon: 'coord' },
          ],
        ],
      },
      {
        title: '뷰·좌표',
        cols: [
          [
            { cmd: 'VIEW', label: '뷰 관리자', icon: 'views', tip: '지금 화면을 이름 붙여 저장하고 다시 불러오기' },
            { cmd: 'VIEWLINK', label: '보기 링크', icon: 'link', tip: '지금 화면(가운데·배율·배치 탭)을 담은 주소 복사 — 파일은 담지 않습니다' },
            { cmd: 'UCS', label: 'UCS', icon: 'ucs', tip: '사용자 좌표계의 원점·방향 바꾸기' },
          ],
          [
            { cmd: 'UCSMAN', label: 'UCS 관리자', icon: 'coord' },
            { cmd: 'DSETTINGS', label: '제도 설정', icon: 'settings', tip: '스냅·격자, 극좌표 추적, 객체 스냅 설정' },
            { cmd: 'ISOLATEOBJECTS', label: '객체 격리', icon: 'isolate', tip: '고른 객체만 보이기(UNISOLATEOBJECTS로 끝)' },
          ],
          [{ cmd: 'UNISOLATEOBJECTS', label: '격리 끝', icon: 'eye' }],
        ],
      },
      {
        title: '모형 뷰포트',
        large: [
          {
            cmd: 'VPORTS',
            label: '뷰포트 구성',
            icon: 'viewport',
            tip: '모형 화면을 여러 타일 뷰포트로 나누기 (VPORTS)',
            menu: [
              { label: '하나', cmd: '-VPORTS SI', icon: 'viewport' },
              { label: '둘: 수직', cmd: '-VPORTS 2 V', icon: 'viewport' },
              { label: '둘: 수평', cmd: '-VPORTS 2 H', icon: 'viewport' },
              { label: '셋: 오른쪽', cmd: '-VPORTS 3 R', icon: 'viewport' },
              { label: '셋: 왼쪽', cmd: '-VPORTS 3 L', icon: 'viewport' },
              { label: '넷: 동일', cmd: '-VPORTS 4', icon: 'viewport' },
              { label: '결합', cmd: '-VPORTS J', icon: 'viewport' },
              { label: '뷰포트 대화상자…', cmd: 'VPORTS', icon: 'settings' },
            ],
          },
        ],
      },
      {
        title: '배치 뷰포트',
        cols: [
          [
            { cmd: 'MVIEW', label: '뷰포트 만들기', icon: 'viewport', tip: '배치에 뷰포트를 만들거나 켜기·끄기·잠그기' },
            { cmd: 'VPCLIP', label: '뷰포트 자르기', icon: 'polygon' },
            { cmd: 'VPLAYER', label: '뷰포트 도면층', icon: 'layers' },
          ],
          [
            { cmd: 'MSPACE', label: '모형 공간', icon: 'model', tip: '뷰포트 안으로 들어가 모형을 다루기(뷰포트 안을 두 번 눌러도 됨)' },
            { cmd: 'PSPACE', label: '종이 공간', icon: 'paper', tip: '뷰포트에서 나오기(뷰포트 밖을 두 번 눌러도 됨)' },
            { cmd: 'CHSPACE', label: '공간 변경', icon: 'move' },
          ],
          [
            // 그림은 상태 막대 VPMAX 단추와 같은 viewport(432차 — fullscreen은 제목 막대 「전체 화면」 한 일)
            { cmd: 'VPMAX', label: '최대화', icon: 'viewport', tip: '뷰포트를 화면 가득 모형 공간으로 (VPMAX, 복원은 VPMIN)' },
            { cmd: 'VPSYNC', label: '뷰포트 동기화', icon: 'viewport', tip: '기준 뷰포트의 축척·위치에 맞추기 (VPSYNC)' },
            { cmd: 'VPSCALE', label: '뷰포트 축척', icon: 'ruler', tip: '고른 뷰포트의 축척 보기 (VPSCALE)' },
          ],
        ],
      },
      {
        title: '표시',
        large: [
          { cmd: 'BACKGROUND', label: '배경색', icon: 'background', noDoc: true, tip: '검정·흰색 배경 전환' },
          { cmd: 'LWDISPLAY', label: '선가중치', icon: 'lineweight', noDoc: true, tip: '선가중치 표시 켜기·끄기' },
          { cmd: 'SHXFONTS', label: 'SHX 글꼴', icon: 'text', noDoc: true, tip: '이 컴퓨터의 SHX 글꼴을 불러와 도면 문자를 원래 글꼴로 그리기' },
          { cmd: 'FULLSCREEN', label: '전체 화면', icon: 'fullscreen', noDoc: true },
        ],
        cols: [
          [
            { cmd: 'FILL', label: '채우기', icon: 'hatch', tip: '해치·솔리드·폭 있는 폴리선 채우기 켜기·끄기 (FILL)' },
            { cmd: 'QTEXT', label: '빠른 문자', icon: 'text', tip: '문자를 테두리 사각형으로 (QTEXT)' },
            { cmd: 'ISODRAFT', label: '등각 제도', icon: 'polygon', tip: '등각투영 격자·스냅·직교 (ISODRAFT, F5로 평면 전환)' },
          ],
        ],
      },
    ],
  },
  {
    tab: '관리',
    panels: [
      {
        title: '정리',
        cols: [
          [
            { cmd: 'AUDIT', label: '감사', icon: 'info', tip: '도면 오류 찾기·고치기' },
            { cmd: 'DRAWINGRECOVERY', label: '도면 복구', icon: 'folder', tip: '자동 저장한 도면 열기 (DRM)', noDoc: true },
            { cmd: 'PURGE', label: '소거', icon: 'erase', tip: '쓰지 않는 블록·도면층·스타일 지우기' },
            { cmd: 'OVERKILL', label: '중복 정리', icon: 'erase' },
          ],
        ],
      },
      {
        title: '스크립트',
        large: [{ cmd: 'SCRIPT', label: '스크립트 실행', icon: 'open', noDoc: true, tip: '.scr 파일을 명령행에 차례로 넣기 (SCR, 파일을 끌어 놓아도 됨)' }],
        cols: [
          [
            { cmd: 'RESUME', label: '이어서', icon: 'redo', noDoc: true, tip: '멈춘 스크립트를 이어서 실행 (RESUME)' },
            { cmd: 'RSCRIPT', label: '처음부터', icon: 'undo', noDoc: true, tip: '스크립트를 처음부터 다시 (RSCRIPT)' },
          ],
          [{ cmd: 'APPLOAD', label: 'AutoLISP 로드', icon: 'folder', noDoc: true, tip: 'AutoLISP(.lsp) 파일 로드 (AP, 파일을 끌어 놓아도 됨)' }],
        ],
      },
      {
        title: 'CAD 표준',
        cols: [
          [
            { cmd: 'STANDARDS', label: '구성', icon: 'settings', tip: '표준 파일 연결 (STA)' },
            { cmd: 'CHECKSTANDARDS', label: '검사', icon: 'list', tip: '표준 위반 검사·수정 (CHK)' },
            { cmd: 'LAYTRANS', label: '도면층 변환기', icon: 'layers', tip: '다른 도면의 도면층으로 변환' },
          ],
        ],
      },
      {
        title: '도면',
        cols: [
          [
            { cmd: 'RENAME', label: '이름 바꾸기', icon: 'text', tip: '도면층·블록·스타일 등의 이름 (REN)' },
            { cmd: 'STATUS', label: '상태', icon: 'list' },
            { cmd: 'LIMITS', label: '도면 한계', icon: 'rect' },
          ],
          [
            { cmd: 'UNITS', label: '단위', icon: 'coord' },
            { cmd: 'DWGPROPS', label: '도면 특성', icon: 'props', tip: '제목·작성자·키워드·사용자 특성 (DWGPROPS)' },
            { cmd: 'DWGINFO', label: '도면 정보', icon: 'info' },
          ],
        ],
      },
      {
        title: '사용자화',
        cols: [
          [
            { cmd: 'OPTIONS', label: '옵션', icon: 'settings', noDoc: true, tip: '열기 및 저장·화면표시·선택·제도 설정 (OP)' },
            { cmd: 'SYSVDLG', label: '시스템 변수', icon: 'list', noDoc: true, tip: '시스템 변수 찾기·편집 (SYSVDLG)' },
            { cmd: 'ALIASEDIT', label: '별칭 편집', icon: 'text', noDoc: true, tip: '명령 별칭 추가·편집 (ALIASEDIT)' },
          ],
        ],
      },
    ],
  },
  {
    tab: '출력',
    panels: [
      {
        title: '플롯',
        large: [
          { cmd: 'PLOT', label: '플롯', icon: 'print', tip: '용지·축척·플롯 스타일을 골라 PDF로 출력 (Ctrl+P)' },
          { cmd: 'PUBLISH', label: '게시', icon: 'exportPdf', tip: '열린 도면의 배치를 PDF 하나로 (PUBLISH)' },
          { cmd: 'MODELSHEETS', label: '모형에 든 도면', icon: 'layers', tip: '모형에 늘어놓은 도면들을 테두리마다 한 장으로 PDF로 내거나 파일로 나누거나 배치로 (MODELSHEETS)' },
          { cmd: 'LAYOUTSET', label: '배치 한꺼번에 만들기', icon: 'viewport', tip: '모형에서 고른 자리마다 표제란 · 뷰포트 · 축척을 갖춘 배치를 한꺼번에 (LAYOUTSET)' },
          { cmd: 'ETRANSMIT', label: '전자 전송', icon: 'folder', tip: '도면과 참조 파일을 zip 하나로' },
          { cmd: 'SENDSET', label: '보낼 묶음 만들기', icon: 'folder', tip: '도면 여럿의 외부 참조를 결합하고 정리하고 이름을 바꿔 목록과 함께 ZIP 하나로 (SENDSET)' },
          { cmd: 'DWGCONVERT', label: '여러 도면 바꾸기', icon: 'copy', tip: '도면 여럿의 버전 · 문자 · 속성을 한꺼번에 바꾸거나 PDF로 (DWGCONVERT)' },
          { cmd: 'TITLESET', label: '여러 도면 표제란 고치기', icon: 'list', tip: '도면 여럿의 표제란 속성과 문자를 한 표에서 고쳐 새 파일로 (TITLESET)' },
          { cmd: 'WORDSET', label: '두 말 도면', icon: 'text', tip: '도면 여럿의 글을 표로 뽑고, 옮긴 표를 다시 넣어 새 파일로 (WORDSET)' },
          { cmd: 'CHECKSET', label: '여러 도면 점검', icon: 'find', tip: '내보내기 전에 도면 여럿의 치수 · 표제란 · 축척 · 참조 · 뷰포트를 한꺼번에 점검 (CHECKSET)' },
          { cmd: 'QTYSET', label: '여러 도면 수량', icon: 'table', tip: '도면 여럿의 블록 · 길이 · 넓이 · 문자를 한 표로 세기 (QTYSET)' },
          { cmd: 'SHEETLIST', label: '도면 목록표', icon: 'list', tip: '도면 여럿의 표제란에서 번호 · 이름 · 개정 · 축척을 모아 목록표로 (SHEETLIST)' },
        ],
        cols: [
          [
            { cmd: 'PAGESETUP', label: '페이지 설정 관리자', icon: 'paper', tip: '명명된 페이지 설정 만들기·고치기·현재로 설정 (PAGESETUP)' },
            { cmd: 'PSETUPIN', label: '페이지 설정 가져오기', icon: 'paper', tip: '다른 도면의 페이지 설정 가져오기 (PSETUPIN)' },
            { cmd: 'PLOTSTAMP', label: '플롯 스탬프', icon: 'settings', tip: '출력에 도면 이름·날짜 등을 찍기 (PLOTSTAMP)' },
            { cmd: 'PLOTSTYLE', label: '플롯 스타일', icon: 'props', tip: '객체의 이름 있는 플롯 스타일 (PLOTSTYLE)' },
          ],
          [
            { cmd: 'CONVERTCTB', label: 'CTB→STB', icon: 'paper', tip: '색상 종속 플롯 스타일 표를 이름 있는 표로 (CONVERTCTB)' },
            { cmd: 'CONVERTPSTYLES', label: '스타일 모드 변환', icon: 'paper', tip: '도면을 색상 종속 ↔ 이름 있는 플롯 스타일로 (CONVERTPSTYLES)' },
          ],
        ],
      },
      {
        title: '내보내기',
        large: [
          { cmd: 'EXPORT', label: '내보내기', icon: 'save', tip: '형식을 골라 내보내기 (EXP)' },
          { cmd: 'PNGOUT', label: 'PNG', icon: 'exportPng', tip: '지금 화면을 이미지로 저장' },
          { cmd: 'SVGOUT', label: 'SVG', icon: 'exportSvg', tip: '지금 공간을 벡터 그림으로 저장' },
        ],
        cols: [
          [
            { cmd: 'JPGOUT', label: 'JPEG', icon: 'exportPng', tip: '지금 화면을 JPEG로 저장' },
            { cmd: 'BMPOUT', label: 'BMP', icon: 'exportPng', tip: '지금 화면을 비트맵으로 저장' },
            { cmd: 'WMFOUT', label: 'WMF', icon: 'exportSvg', tip: '고른 객체를 Windows 메타파일로 (WMFOUT)' },
          ],
          [{ cmd: 'IFCEXPORT', label: '평면에서 IFC 만들기', icon: 'save', tip: '평면의 벽 · 문 · 창 · 방 · 기둥을 넣은 높이로 세워, 건물의 3D 모델을 주고받는 IFC 파일로 저장합니다 (IFCEXPORT)' }],
        ],
      },
    ],
  },
  {
    tab: '공동 작업',
    panels: [
      {
        title: '비교',
        large: [
          { cmd: 'COMPARE', label: '도면 비교', icon: 'layers', tip: '두 도면의 차이를 색과 구름형 리비전으로 (COMPARE)' },
          { cmd: 'COMPARESET', label: '여러 도면 비교', icon: 'layers', tip: '앞 판과 새 판의 도면 여럿을 한꺼번에 비교 (COMPARESET)' },
          { cmd: 'REVISIONSET', label: '개정 표시', icon: 'polygon', tip: '바뀐 자리에 구름과 번호를 달고 개정 표에 줄을 넣기, 도면 여럿을 한꺼번에 (REVISIONSET)' },
          { cmd: 'COMPARELIST', label: '바뀐 것 목록', icon: 'list', tip: '비교한 두 도면에서 무엇이 어떻게 바뀌었는지 한 줄씩 (COMPARELIST)' },
        ],
        cols: [
          [
            { cmd: 'COMPAREIMPORT', label: '객체 가져오기', icon: 'insert', tip: '비교 도면의 객체를 이 도면으로' },
            { cmd: 'COMPAREEXPORT', label: '스냅샷 내보내기', icon: 'save', tip: '비교 결과를 새 도면으로' },
            { cmd: 'COMPARECLOSE', label: '비교 닫기', icon: 'close', tip: '비교 표시를 끝냄' },
          ],
        ],
      },
      {
        title: '외부 참조 비교',
        large: [{ cmd: 'XCOMPARE', label: '외부 참조 비교', icon: 'layers', tip: '다시 불러온 외부 참조의 바뀐 곳을 색과 구름형 리비전으로 (XCOMPARE)' }],
        cols: [[{ cmd: 'XCOMPARECLOSE', label: '비교 닫기', icon: 'close', tip: '외부 참조 비교 끝내기' }]],
      },
    ],
  },
  {
    tab: 'Express Tools',
    panels: [
      {
        title: '문자',
        large: [{ cmd: 'TCASE', label: '대소문자', icon: 'text', tip: '문자의 대소문자 바꾸기 (TCASE)' }],
        cols: [
          [
            { cmd: 'TCOUNT', label: '번호 매기기', icon: 'list', tip: '고른 문자에 차례 번호 (TCOUNT)' },
            { cmd: 'TORIENT', label: '방향 맞추기', icon: 'rotate', tip: '문자를 읽기 쉬운 방향으로 (TORIENT)' },
            { cmd: 'TEXTFIT', label: '폭 맞춤', icon: 'scale', tip: '문자 폭을 끝점에 맞춤 (TEXTFIT)' },
          ],
          [
            { cmd: 'TEXTMASK', label: '문자 가리기', icon: 'background', tip: '문자 뒤에 가리개 (TEXTMASK)' },
            { cmd: 'TEXTUNMASK', label: '가리기 해제', icon: 'eyeOff', tip: '문자 가리개 지우기 (TEXTUNMASK)' },
            { cmd: 'TCIRCLE', label: '문자 둘레', icon: 'circle', tip: '문자 둘레에 원·슬롯·사각형 (TCIRCLE)' },
          ],
          [
            { cmd: 'TXTEXP', label: '문자 분해', icon: 'explode', tip: '문자를 폴리선 형상으로 (TXTEXP)' },
            { cmd: 'ARCTEXT', label: '원호 정렬 문자', icon: 'arc', tip: '호를 따라 놓인 문자 (ARCTEXT)' },
            { cmd: 'TXT2MTXT', label: '여러 줄로', icon: 'mtext', tip: '단일 행 문자를 여러 줄 문자로 (TXT2MTXT)' },
          ],
        ],
      },
      {
        title: '블록',
        cols: [
          [
            { cmd: 'GATTE', label: '전체 속성 편집', icon: 'insert', tip: '모든 블록 참조의 속성 값을 한 번에 (GATTE)' },
            { cmd: 'NCOPY', label: '중첩 복사', icon: 'copy', tip: '블록·외부 참조 안의 객체 복사 (NCOPY)' },
            { cmd: 'XLIST', label: '중첩 객체 정보', icon: 'info', tip: '블록·외부 참조 안 객체의 특성 (XLIST)' },
          ],
          [
            { cmd: 'BURST', label: '분해(속성 유지)', icon: 'explode', tip: '속성을 문자로 남기고 분해 (BURST)' },
            // 삽입 탭 블록 패널과 같은 이름·그림(432차 — WCAG 3.2.4)
            { cmd: 'BLOCKREPLACE', label: '블록 대치', icon: 'insert', tip: '블록 참조를 다른 블록으로 (BLOCKREPLACE)' },
          ],
        ],
      },
      {
        title: '수정',
        cols: [
          [
            { cmd: 'MPEDIT', label: '다중 폴리선 편집', icon: 'pline', tip: '여러 객체를 한 번에 PEDIT (MPEDIT)' },
            { cmd: 'EXOFFSET', label: '확장 간격띄우기', icon: 'offset', tip: '도면층·간격 유형·결합 옵션 (EXOFFSET)' },
            { cmd: 'BREAKLINE', label: '끊기선', icon: 'break', tip: '끊기선 기호 그리기 (BREAKLINE)' },
          ],
          [
            { cmd: 'FLATTEN', label: '평면화', icon: 'model', tip: 'Z·고도·두께를 0으로 (FLATTEN)' },
            { cmd: 'EXTRIM', label: '경계로 자르기', icon: 'trim', tip: '닫힌 경계 안·밖을 자름 (EXTRIM)' },
            { cmd: 'OVERKILL', label: '중복 정리', icon: 'erase', tip: '겹친 객체 지우기 (OVERKILL)' },
          ],
        ],
      },
      {
        title: '선택',
        cols: [
          [
            { cmd: 'SSX', label: '특성으로 선택', icon: 'selectAll', tip: '기준 객체와 같은 특성으로 선택 (SSX)' },
            { cmd: 'GETSEL', label: '도면층·유형 선택', icon: 'layers', tip: '도면층과 객체 유형으로 선택 (GETSEL)' },
          ],
        ],
      },
      {
        title: '도구',
        cols: [
          [
            { cmd: 'CDORDER', label: '색상 순서', icon: 'drawOrder', tip: '색상 순서로 그리기 순서 (CDORDER)' },
            { cmd: 'MKLTYPE', label: '선종류 만들기', icon: 'line', tip: '고른 형상으로 선종류 정의 (MKLTYPE)' },
            { cmd: 'SHOWURLS', label: 'URL 목록', icon: 'find', tip: '하이퍼링크 목록·편집 (SHOWURLS)' },
          ],
          [
            { cmd: 'REDIR', label: '경로 바꾸기', icon: 'folder', tip: '외부 참조·이미지·글꼴 경로 (REDIR)' },
            { cmd: 'XDLIST', label: '확장 데이터', icon: 'id', tip: '객체의 확장 데이터 보기 (XDLIST)' },
          ],
        ],
      },
    ],
  },
];

/** 이보다 큰 파일은 열기 전에 시간·메모리를 알린다 */
const BIG_FILE_BYTES = 100 * 1024 * 1024;

/**
 * 아주 큰 파일을 열기 전 알림(파일 고르기·끌어 놓기와 공유 받은 큰 파일 — 733차 readRecent, 주소로 받는 큰 파일 — 734차 openUrl). 글은 함수로 — 떠 있는 채 언어를 바꾸면 크기를 새 언어 꼴로
 * 다시 쓴다(349차 — relangToasts)
 */
const bigFileNote = (f: { size: number }): void => void toast(() => `큰 파일(${formatBytes(f.size)})이라 여는 데 시간이 걸리고 메모리를 많이 씁니다. 다른 탭을 닫아 두면 좋습니다.`, 'warn', 8000);

/**
 * from 다음의 Tab 차례 요소에 초점을 준다(283차 — 접힌 리본 패널 팝업 끝에서 Tab): 문서 차례로 from 뒤의 보이는 켜진 컨트롤(focusables) 가운데
 * tabindex -1(로빙 tabindex로 비운 탭·메뉴 항목)과 skip(팝업) 안을 뺀 첫 요소 — 조상이 숨어 초점을 받지 못하면 그다음으로(브라우저 Tab 차례와 같은 셈). 준 곳이 없으면 false
 */
function focusAfter(from: HTMLElement, skip: Element): boolean {
  const all = focusables(document).filter((el) => el.tabIndex >= 0 && !skip.contains(el));
  const i = all.indexOf(from);
  if (i < 0) return false;
  for (const el of all.slice(i + 1)) {
    el.focus();
    if (document.activeElement === el) return true;
  }
  return false;
}

/** 리본 패널(몸의 자식 하나) 안 초점 받는 칸(404차 — 다시 그린 뒤 초점 되돌리기) */
const ribbonFields = (panel: Element | undefined): HTMLElement[] => (panel ? [...panel.querySelectorAll<HTMLElement>('button, select, input, [tabindex]')] : []);

/** 리본 몸 안 초점 자리: [패널 차례(몸의 자식 — 펼친 패널·접힌 패널 모두 탭의 패널 차례), 그 패널 안 칸 차례]. 몸 밖이면 null */
function ribbonSpot(ribbon: HTMLElement, el: Element | null): [number, number] | null {
  if (!el || el === ribbon || !ribbon.contains(el)) return null;
  const i = [...ribbon.children].findIndex((k) => k.contains(el));
  return i < 0 ? null : [i, ribbonFields(ribbon.children[i]).indexOf(el as HTMLElement)];
}

/** 주소로 열기 막대에서 받기가 쓰는 앞 몫 — 다 받으면 여는 단계(App.openFile의 from)가 그 뒤를 잇는다(461차 ① — 전에는 받기 100% 뒤 3%부터 다시 채웠다) */
const URL_SHARE = 0.3;

/** 받은 도면 이름의 마지막 마디(`/`·`\` 뒤)에서 제어 글자를 걷는다(463차 — %2F·%0A를 풀거나 서버 이름에 든 「../」·줄바꿈이 문서 이름·제목에 남지 않게) */
const tidyName = (s: string): string => s.replace(/\p{Cc}/gu, '').split(/[/\\]/).pop()!.trim();

/** 주소 끝 마디를 푼 이름. 끊긴 퍼센트 꼴(%E0%A4%A)은 풀지 못한다 — 받은 도면을 버리지 않고 주소 글 그대로의 이름으로(371차) */
function urlName(u: URL): string {
  const raw = u.pathname.split('/').pop() ?? '';
  try {
    return tidyName(decodeURIComponent(raw));
  } catch {
    return tidyName(raw);
  }
}

/**
 * 서버가 준 이름(Content-Disposition — 463차): filename*=UTF-8''…(%풀기)가 filename보다 앞. 머리 값은 바이트가 latin1 글자로 오므로 날 UTF-8
 * filename="한글.dwg"는 바이트로 되돌려 UTF-8로 다시 풀고, UTF-8이 아니면 받은 글 그대로. 다른 출처는 서버가 머리를 내보여야(Access-Control-Expose-Headers) 읽힌다
 */
function serverName(v: string | null | undefined): string {
  if (!v) return '';
  const star = /filename\*\s*=\s*utf-8''([^;\s]+)/i.exec(v);
  if (star)
    try {
      const n = tidyName(decodeURIComponent(star[1]!));
      if (n) return n;
    } catch {
      /* filename으로 */
    }
  const m = /(?:^|;)\s*filename\s*=\s*(?:"((?:\\.|[^"\\])*)"|([^;]*))/i.exec(v);
  const raw = m ? (m[1]?.replace(/\\(.)/g, '$1') ?? m[2]!.trim()) : '';
  try {
    return tidyName(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(raw, (c) => c.charCodeAt(0))));
  } catch {
    return tidyName(raw);
  }
}

export class Shell implements UiHooks {
  private readonly title: HTMLDivElement;
  private readonly ribbonTabs: HTMLDivElement;
  private readonly ribbon: HTMLDivElement;
  private readonly fileTabs: HTMLDivElement;
  readonly drawingHost: HTMLDivElement;
  private readonly start: HTMLDivElement;
  private readonly busy: HTMLDivElement;
  private readonly busyText: HTMLDivElement;
  private readonly busyBar: HTMLDivElement;
  /** 진행 상자의 「취소」(413차 — 받는 동안만 보임)와 그때 부를 것 */
  private readonly busyStop: HTMLButtonElement;
  private busyCancel: (() => void) | undefined;
  private readonly layoutTabs: HTMLDivElement;
  private readonly status: HTMLDivElement;
  private readonly coords: HTMLSpanElement;
  private readonly fileInput: HTMLInputElement;
  private activeTab = 0;
  private app!: App;
  /** 제목 막대 「전체 화면」 단추(740차 — 켜짐 표시) */
  private fsBtn: HTMLElement | null = null;
  palette!: Palette;
  /** 휴대폰 보기 모드(보기 단추 줄·측정 띠·정보 카드) */
  mobile!: MobileView;
  readonly recent = new RecentStore();
  private readonly workspace: HTMLElement;
  private readonly guide: HTMLElement | null;
  private readonly root: HTMLElement;
  /** 리본을 작업 영역 위에 겹쳐 펼치는 배치(좁거나 낮은 화면) */
  private overlayMode = false;
  /** 넓은 화면에서 사용자가 리본을 접어 두었는지 */
  private wideCollapsed = false;

  constructor(root: HTMLElement) {
    this.root = root;
    // Keep the same useful guide for static crawlers and the running start screen.
    this.guide = root.querySelector<HTMLElement>('#viewer-guide');
    // 손가락 기기(휴대폰)는 확장자만 적은 accept를 시스템 형식으로 못 바꾸면 .dwg·.dxf를 흐리게 막는다(iOS) — 거르지 않고 연 뒤 알린다
    this.fileInput = h('input', { type: 'file', accept: isCoarse() ? undefined : FILE_ACCEPT, multiple: true, hidden: true });
    // 쓰는 동안 손가락 기기가 되거나 그만두면(391차 — 2-in-1 키보드 떼기·마우스 꽂기) accept도 따라간다: 처음 한 번 정한 값이 남지 않게
    onCoarseChange(() => {
      if (isCoarse()) this.fileInput.removeAttribute('accept');
      else this.fileInput.accept = FILE_ACCEPT;
      // 마우스·키보드를 붙이면 눈 단추(손가락 기기의 편집 화면에서만 보임)가 숨는다 — 그 단추의 초점이 문서로 빠지지 않게(436차)
      this.modeRefocus();
      this.app.cmd.leaveKeys();
    });
    this.title = h('div', { class: 'titlebar' });
    this.ribbonTabs = h('div', { class: 'ribbon-tabs', role: 'tablist' });
    this.ribbon = h('div', { class: 'ribbon', id: 'ribbon-panel', role: 'tabpanel' });
    this.fileTabs = h('div', { class: 'filetabs', role: 'group', 'aria-label': '열린 도면 목록' });
    this.workspace = h('main', { class: 'workspace' });
    this.drawingHost = h('div', { style: 'position:relative;display:flex;flex:1;min-width:0' });
    this.start = h('div', { class: 'start' });
    this.busyText = h('div');
    this.busyBar = h('div');
    this.busyStop = h('button', { type: 'button', class: 'btn', hidden: true, style: 'margin-top:12px', onclick: () => this.busyCancel?.() }, '취소');
    this.busy = h('div', { class: 'busy', hidden: true }, h('div', { class: 'busy-box' }, this.busyText, h('div', { class: 'bar' }, this.busyBar), this.busyStop));
    this.drawingHost.append(this.start, this.busy);
    this.workspace.append(this.drawingHost);
    this.layoutTabs = h('div', { class: 'layouttabs' });
    // 도움말 "상태 막대의 좌표 표시 바꾸기": 점을 물을 때 좌표 표시를 누르면(또는 Ctrl+I) 표시 방식(COORDS)을 돌린다
    this.coords = h('span', { class: 'coords', title: '좌표 (Ctrl+I) · 점을 지정할 때 누르면 표시 방식(COORDS)을 바꿉니다' });
    this.coords.addEventListener('click', () => {
      if (this.app?.pendingInput?.kind === 'point') this.app.cycleCoords();
    });
    this.status = h('div', { class: 'statusbar' });
    root.replaceChildren(this.title, this.ribbonTabs, this.ribbon, this.fileTabs, this.workspace, this.layoutTabs, this.status, this.fileInput);
    // 본문으로 건너뛰기(431차 — WCAG 2.4.1): 쪽 첫 Tab 칸. 도면을 연 넓은 화면은 제목 막대·리본 단추·도면 탭을 지나 명령행까지 Tab 80번 넘게였다.
    // 누르면 주소는 그대로(보기 링크 #view=를 건드리지 않게 기본 동작을 막음) 본문 첫 칸으로(skipToMain). 초점이 갈 때만 보인다(styles.css .skip-link)
    root.prepend(h('a', { class: 'btn primary skip-link', href: '#', onclick: (ev: Event) => (ev.preventDefault(), this.skipToMain()) }, '본문으로 건너뛰기'));
    this.fileInput.addEventListener('change', () => {
      const files = [...(this.fileInput.files ?? [])];
      this.fileInput.value = '';
      void this.openFiles(files);
    });
    // 끌어다 놓기(어디에나). 382차: 시작 화면 놓기 칸 강조는 파일을 끌 때만 켜고, 마지막으로 들어간 칸을 떠날 때(창 밖·Esc)·놓을 때·끌기 뒤 첫 포인터
    // 움직임(떠남을 보내지 않는 끝 — Alt+Tab·탭 숨김·Safari; 끄는 동안에는 포인터 사건이 없다)에 뗀다 — 전에는 자식 칸 경계의 떠남마다 떼어 깜박였다(들어감이 먼저 온다).
    // 파일이 아닌 바깥 끌기(다른 페이지의 글·링크)를 글 칸에 놓으면 막지 않는다 — 브라우저가 글을 넣는다(글 편집기는 insertFromDrop으로 받는다).
    // 앱 끌기(블록 팔레트·도면층 필터 — application/x-opencad-…)와 글 칸 밖은 지금처럼 막는다(링크·그림 주소로 옮겨 가지 않게).
    // 모달 상자가 열려 있으면 파일을 받지 않는다(놓을 수 없음) — 누르기는 막이 막는데 놓기만 지나가 뒤에서 새 도면 탭이 열리고 상자가 옛 도면 값으로 남았다
    let entered: EventTarget | null = null;
    const zone = (on: boolean) => this.start.querySelector('.dropzone')?.classList.toggle('drag', on);
    const off = () => zone(false);
    const types = (ev: DragEvent) => [...(ev.dataTransfer?.types ?? [])];
    const textInField = (ev: DragEvent) => {
      const t = ev.target as HTMLElement;
      const ty = types(ev);
      return !ty.includes('Files') && !ty.some((x) => x.startsWith('application/x-opencad')) && (!!t.isContentEditable || ((t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) && t.selectionStart !== null && !t.readOnly && !t.disabled));
    };
    // 401차: 글 편집기(.te-wrap — MTEXT·TEXT·표 셀)가 열려 있어도 같다 — 새 탭이 명령만 끊고 편집기는 남아, 확인한 글이 새 도면에 들어갔다(탭 누르기는
    // 바깥 누르기 = 확인이 먼저라 이 꼴이 없다). 편집기 안 글 끌기는 위 textInField가 먼저 넘긴다
    const modal = () => !!document.querySelector('.dialog-back, .te-wrap');
    window.addEventListener('dragenter', (ev) => (entered = ev.target));
    window.addEventListener('dragover', (ev) => {
      if (textInField(ev)) return;
      ev.preventDefault();
      const file = types(ev).includes('Files');
      if (file && modal() && ev.dataTransfer) ev.dataTransfer.dropEffect = 'none';
      zone(file && !modal());
      if (file) window.addEventListener('pointermove', off, { once: true });
    });
    window.addEventListener('dragleave', (ev) => {
      if (ev.target === entered) off();
    });
    window.addEventListener('drop', (ev) => {
      off();
      if (textInField(ev)) return;
      ev.preventDefault();
      const files = [...(ev.dataTransfer?.files ?? [])];
      if (files.length && !modal()) void this.openFiles(files);
      // 470차: 끌기 꼴은 파일인데 목록이 빈 놓기(약속 파일 — 메일 첨부·다른 앱이 끝내 넘기지 않는 파일)는 알림 없이 끝났다. 이미 있는 원문으로 알린다
      else if (!files.length && types(ev).includes('Files') && !modal()) toast('파일을 읽지 못했습니다.', 'warn');
    });
  }

  attach(app: App): void {
    this.app = app;
    // 좁거나 낮은 화면에서는 리본을 접어 두고, 탭을 누르면 작업 영역 위에 겹쳐 펼친다
    this.applyLayout();
    let rt = 0;
    window.addEventListener('resize', () => {
      this.applyLayout();
      // 저장한 팔레트 폭이 새 창에 넘치면 줄여 보인다(375차 — 넓어지면 저장한 폭)
      this.palette?.fitWidth();
      clearTimeout(rt);
      rt = window.setTimeout(() => {
        this.buildRibbon();
        this.fitStatus();
        // 낮아진 명령행 기록 칸도 마지막 줄을 보인다(404차)
        app.cmd.keepEnd();
      }, 150);
    });
    // 뒤로·앞으로 가기로 되살린 쪽(387차 — pageshow persisted: 떠날 때 화면 그대로)의 시작 화면 최근 문서는 다시 읽는다. 전에는 그사이 다른 탭이
    // 연 문서가 빠지고 「n분 전」 글이 떠날 때 그대로였다. 처음 읽기(persisted 아님)는 시작 화면을 열 때 이미 읽는다
    window.addEventListener('pageshow', (ev) => {
      if ((ev as PageTransitionEvent).persisted && !this.start.hidden) void this.refreshRecent();
    });
    // 숨었던 탭이 다시 보일 때도(483차 — 앱의 숨김 듣개가 부름) 같다: 전에는 그사이 다른 탭이 연 문서가 빠지고, 자정을 넘기면 어제 연 파일이
    // 날짜 없이 시각만(같은 날 꼴) 보였다. 도면을 보는 동안(시작 화면 숨음)은 읽지 않는다 — 시작 화면을 열 때 읽는다
    app.onShow = () => {
      if (!this.start.hidden) void this.refreshRecent();
    };
    // 다른 탭이 이 브라우저 보관 값을 바꾸면(storage — 다른 탭의 쓰기만 온다) 테마를 다시 입히고 상태 막대를 다시 그린다(396차 — 전에는 옛 테마·옛
    // ANNOAUTOSCALE을 보인 채 그 단추가 다른 탭이 쓴 값을 뒤집어 한 번 누름이 헛돌고(보이는 것 그대로) 다른 탭 값까지 되돌렸다)
    window.addEventListener('storage', () => {
      applyColorTheme(colorTheme());
      this.refreshStatus();
    });
    // 전체 화면에 들고 날 때(단추·명령 말고 Esc·브라우저가 끝낸 것까지) 제목 막대·리본 「전체 화면」의 켜짐 표시를 맞춘다(740차 — 앱 한 번)
    document.addEventListener('fullscreenchange', () => this.refreshFullscreen());
    for (const el of [this.ribbonTabs, this.fileTabs, this.layoutTabs, this.status]) wheelToHorizontal(el);
    new ResizeObserver(() => this.scheduleFitStatus()).observe(this.status);
    watchViewport(this.workspace);
    this.palette = new Palette(app, this.workspace);
    this.mobile = new MobileView(
      app,
      {
        openPalette: (tab) => this.openPalette(tab),
        closePalette: () => this.palette.close(),
        modeChanged: () => {
          this.applyLayout();
          this.scheduleFitStatus();
          // 키보드로 누른 연필·눈 단추는 바뀐 모드에서 숨는다(436차)
          this.modeRefocus();
        },
      },
      this.root,
    );
    this.root.insertBefore(this.mobile.bar, this.ribbonTabs);
    // 카드는 알림 칸(감싼 칸)째로(399차)
    this.drawingHost.append(this.mobile.region);
    // 알림 상자 칸은 빈 채로 미리 붙인다(399차 — 첫 알림 때 만들면 글이 든 채 붙어 화면 낭독기가 첫 알림을 읽지 않았다)
    toastArea();
    // 도면 위 측정 결과 글·커서 툴팁이 비킬 판: 측정 띠·정보 카드, 휴대폰의 특성 시트(넓은 화면 옆 창은 보기와 겹치지 않아 빠진다)
    app.coverEls.push(this.mobile.card, this.palette.el);
    this.mobile.apply(startInViewMode(readMobileMode(), isCoarse(), window.innerWidth, window.innerHeight));
    this.buildTitle();
    this.buildRibbon();
    this.buildStatus();
    this.buildStart();
    this.refreshTabs();
    this.refreshLayouts();
  }

  pickFiles(): void {
    this.fileInput.click();
  }

  /**
   * 건너뛰기 링크를 누름(431차): 본문 첫 칸으로 — 여는 중이면 진행 상자의 「취소」, 아니면 작업 영역(시작 화면·명령행·측정 띠·팔레트)의 Tab 칸 차례,
   * 휴대폰 보기 모드는 보기 단추 줄. 그 가운데 정말 초점을 받는 첫 칸(focusAfter 꼴 — CSS로 숨은 칸(보기 모드의 명령행)은 받지 못해 다음으로)
   */
  private skipToMain(): void {
    for (const el of [...focusables(this.busy), ...focusables(this.workspace), ...focusables(this.mobile.bar)]) {
      if (el.tabIndex < 0) continue;
      el.focus();
      if (document.activeElement === el) return;
    }
  }

  /**
   * 제목 막대 모드 단추(연필·눈)에 있던 초점이 그 단추가 숨어 문서로 빠지지 않게(436차 — WCAG 2.5.6·2.4.3): 단추를 키보드로 눌러 모드가 바뀌거나, 태블릿에
   * 마우스·키보드를 붙여 손가락 기기가 아니게 되면(눈 단추는 손가락 기기의 편집 화면에서만 보인다 — styles.css) 키보드 사용자가 제자리를 잃었다.
   * 보이는 짝 단추로, 짝도 숨었으면 본문 첫 칸(건너뛰기 링크와 같은 차례 — 도면을 열었으면 명령행)으로. 단추가 아직 보이거나 초점이 다른 곳이면 그대로(refocusStuck)
   */
  private modeRefocus(): void {
    const held = document.activeElement;
    if (!held?.classList.contains('mode-btn')) return;
    const btns = [...this.title.querySelectorAll<HTMLElement>('.mode-btn')];
    const main = [...focusables(this.busy), ...focusables(this.workspace), ...focusables(this.mobile.bar)].filter((el) => el.tabIndex >= 0);
    refocusStuck(held, btns, [...btns, ...main]);
  }

  /**
   * 설치 앱 창이 넘긴 파일·주소(런치 큐 — 이미 열린 창에 온 두 번째 파일, 421차)는 대화 상자(ui/dom.ts dialog())·글 편집기(document.body.append)가 닫힌 뒤에 연다:
   * 열린 채 새 도면 탭을 뒤에서 열면 상자·편집기가 앞 도면에 묶인 채 남아 글 편집기 확인이 새 도면에 썼다(401차가 끌어 놓기에서 막은 꼴 — 끌어 놓기는 받지
   * 않지만 런치 큐는 한 번만 와 버릴 수 없다). 둘 다 body 바로 밑이라 그 붙음이 모두 풀리고 새로 뜬 것도 없으면 끊고 연다
   */
  afterModal(): Promise<void> {
    const open = () => [...document.querySelectorAll<HTMLElement>('.dialog-back, .te-wrap')];
    const held = open();
    if (!held.length) return Promise.resolve();
    return new Promise((done) => {
      const obs = new MutationObserver(() => {
        if (held.some((el) => el.isConnected) || open().length) return;
        obs.disconnect();
        done();
      });
      obs.observe(document.body, { childList: true });
    });
  }

  async openFiles(files: File[]): Promise<void> {
    // 함께 놓은(고른) SHX 글꼴·펜 표(CTB·STB)는 도면으로 열지 않고 SHXFONTS·플롯 「플롯 스타일 불러오기」와 같게 등록하고 같은 글로 알린다(401차 — 전에는
    // 엔진에 넘겨 「DXF나 DWG 파일이 아닙니다」·「확장자만 바꾼 파일은…」로 끝났다). 글꼴은 함께 놓은 도면보다 먼저(그 도면이 원래 글꼴로 그려지게)
    // 451차: 갈래는 판정 이름(filetext.ts kindName)으로 — 이름 끝에 U+200B·빈칸이 붙은 글꼴·펜 표·스크립트·AutoLISP를 도면으로 엔진에 넘겨 열지 못했다(넘기는 이름은 원문 그대로)
    const kind = (f: File): string => kindName(f.name);
    const shx = files.filter((f) => /\.shx$/i.test(kind(f)));
    if (shx.length) {
      const n = await addShxFonts(this.app, await readShx(shx), true);
      this.app.cmd.print(n ? `SHX 글꼴 ${n}개를 불러왔습니다. 도면을 다시 그립니다.` : 'SHX 글꼴로 읽을 수 있는 파일이 없습니다.', n ? undefined : 'err');
      if (n) toast(`SHX 글꼴 ${n}개를 불러왔습니다.`, 'info', 3000);
    }
    const pens = files.filter((f) => /\.(ctb|stb)$/i.test(kind(f)));
    if (pens.length) {
      const got = await addCtbFiles(pens);
      if (got.length) this.app.cmd.print(`플롯 스타일 표 ${got.map((t) => ft(t.name)).join(', ')}을(를) 불러왔습니다.`);
      else this.app.cmd.print('플롯 스타일 표 파일을 읽지 못했습니다.', 'err');
    }
    for (const f of files) {
      const k = kind(f);
      if (/\.(shx|ctb|stb)$/i.test(k)) continue;
      // 휴대폰 보기 모드는 보기만(250차): 스크립트·AutoLISP는 명령을 돌려 도면을 고칠 수 있어 돌리지 않고 알린다.
      // 끌어 놓기·파일 고르기·홈 화면 공유가 모두 이 길이다. 도면 파일(새 도면 탭)은 그대로 연다
      if (this.app.viewOnly && /\.(scr|lsp|mnl)$/i.test(k)) {
        toast('휴대폰 보기 모드에서는 스크립트·AutoLISP 파일을 실행하지 않습니다. 편집 화면(제목 막대의 연필 단추)에서 여십시오.', 'warn');
        continue;
      }
      // 스크립트 파일은 도면으로 열지 않고 명령행에 차례로 넣고, AutoLISP 파일은 읽어 평가한다(APPLOAD와 같다).
      // 읽지 못하면(파일을 옮김·지움 — 397차) 도면을 못 읽은 때와 같은 글로 알리고 다음 파일로: 전에는 거절이 이 함수 밖(부르는 넷 모두 void)으로 버려져
      // 아무 글 없이 끝나고 함께 놓은 남은 파일도 열지 않았다
      // 스크립트는 명령을 고를 때(app.run)처럼 도는 명령·물음을 끝내고 시작하고(401차 — 전에는 점을 묻던 명령에 스크립트 첫 줄들이 그 입력으로 들어갔다),
      // 끝까지 돌거나 멈춘 뒤 다음 파일로 간다(ScriptRunner.finished — 함께 놓은 둘째 스크립트·도면이 끼어들지 않게). AutoLISP는 지금 명령이 끝난 뒤 시작한다(lisp.ts)
      const script = /\.scr$/i.test(k);
      if (script || /\.(lsp|mnl)$/i.test(k)) {
        if (script && (this.app.pendingInput || this.app.busyCommand)) this.app.cancel();
        try {
          await (script ? runScriptFile(this.app, f) : loadLispFile(this.app, f));
        } catch {
          this.app.reportOpenError(f.name, openErrorInfo('read'));
          continue;
        }
        if (script) await scriptRunner(this.app).finished;
        continue;
      }
      // 크기로 막지 않고 기기가 잡을 수 있는 만큼 연다. 아주 큰 파일은 미리 알린다(휴대폰은 메모리가 모자라면 탭째 닫힐 수 있다)
      if (f.size > BIG_FILE_BYTES) bigFileNote(f);
      const attempt = beginOpen('local', f.name.split('.').pop() ?? 'other');
      let buf: ArrayBuffer;
      try {
        buf = await f.arrayBuffer();
      } catch (e) {
        attempt.error('read_error');
        // 큰 파일을 못 읽는 것은 대개 메모리 때문이다. 파일이 없어졌으면 크기와 상관없이 위치를 확인하게 한다
        const gone = e instanceof DOMException && e.name === 'NotFoundError';
        this.app.reportOpenError(f.name, openErrorInfo(f.size > BIG_FILE_BYTES && !gone ? 'memory' : 'read'));
        continue;
      }
      // 작업자로 넘기면 buf가 비므로 최근 문서에 넣을 파일만 복사한다. 큰 파일까지 복사하면 메모리를 두 배로 쓴다
      const copy = buf.byteLength <= RECENT_MAX_SIZE ? buf.slice(0) : null;
      const st = await this.app.openFile(f.name, buf, 'local', attempt);
      if (st && copy) void this.recent.add(f.name, copy).then(() => this.refreshRecent());
    }
  }

  // -------------------------------------------------------------------------

  private buildTitle(): void {
    const app = this.app;
    // 메뉴를 연다고·열림 상태를 알린다(263차 — 253차 휴대폰 더 보기·254차 상태 막대 「⋯」 꼴, WCAG 4.1.2): 처음 false, 열면 true, 어떻게 닫히든 onClose로 false.
    // 리본 펼침 단추·객체 스냅 「▾」·주석 축척 단추도 같다
    const appBtn = h('button', { class: 'app-button', title: '응용프로그램 메뉴', 'aria-label': '응용프로그램 메뉴', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, 'A');
    appBtn.addEventListener('click', () => {
      const r = appBtn.getBoundingClientRect();
      // 메뉴 단추(이 단추·리본 펼침·상태 막대 「⋯」·「▾」·주석 축척·휴대폰 더 보기)는 연 단추를 넘긴다: 누르기로 연 메뉴도 첫 항목에 초점을 두고(ui/dom.ts showMenu),
      // 닫으면 이 단추로 — 누른 단추가 초점을 받지 않는 Safari·iOS에서도(262차)
      showMenu(r.left, r.bottom + 2, [
        { label: '새로 만들기', icon: 'new', kbd: 'Ctrl+N', run: () => void app.run('NEW') },
        { label: '열기…', icon: 'open', kbd: 'Ctrl+O', run: () => this.pickFiles() },
        { label: '예제 도면 열기', icon: 'sample', run: () => void this.openSample() },
        { separator: true },
        { label: '저장', icon: 'save', kbd: 'Ctrl+S', disabled: !app.active, run: () => void app.run('QSAVE') },
        { label: '다른 이름으로 저장…', icon: 'save', kbd: 'Ctrl+Shift+S', disabled: !app.active, run: () => void app.run('SAVEAS') },
        // 열린 도면만: 받는 사람이 브라우저에서 바로 보는 HTML 한 파일(sharehtml.ts — 누를 때 공유 모듈을 받는다)
        ...shareHtmlItems(app),
        { label: '도면 복구 관리자…', icon: 'folder', run: () => void app.run('DRAWINGRECOVERY') },
        { label: '복구(파일 열고 검사)…', icon: 'open', run: () => void app.run('RECOVER') },
        { separator: true },
        { label: 'PNG로 내보내기', icon: 'exportPng', disabled: !app.active, run: () => void app.run('PNGOUT') },
        { label: 'SVG로 내보내기', icon: 'exportSvg', disabled: !app.active, run: () => void app.run('SVGOUT') },
        { label: '플롯(PDF)…', icon: 'print', kbd: 'Ctrl+P', disabled: !app.active, run: () => void app.run('PLOT') },
        { label: '게시(배치를 PDF로)…', icon: 'exportPdf', disabled: !app.active, run: () => void app.run('PUBLISH') },
        { label: '모형에 든 도면…', icon: 'layers', disabled: !app.active, run: () => void app.run('MODELSHEETS') },
        { label: '배치 한꺼번에 만들기…', icon: 'viewport', disabled: !app.active, run: () => void app.run('LAYOUTSET') },
        { label: '보낼 묶음 만들기…', icon: 'folder', run: () => void app.run('SENDSET') },
        { label: '여러 도면 바꾸기…', icon: 'copy', run: () => void app.run('DWGCONVERT') },
        { label: '여러 도면 표제란 고치기…', icon: 'list', run: () => void app.run('TITLESET') },
        { label: '두 말 도면…', icon: 'text', run: () => void app.run('WORDSET') },
        { label: '여러 도면 점검…', icon: 'find', run: () => void app.run('CHECKSET') },
        { label: '여러 도면 수량…', icon: 'table', run: () => void app.run('QTYSET') },
        { label: '도면 목록표…', icon: 'list', run: () => void app.run('SHEETLIST') },
        { label: '여러 도면 비교…', icon: 'layers', run: () => void app.run('COMPARESET') },
        { label: '개정 표시…', icon: 'polygon', run: () => void app.run('REVISIONSET') },
        { separator: true },
        { label: '도면 특성…', icon: 'props', disabled: !app.active, run: () => void app.run('DWGPROPS') },
        { label: '도면 정보', icon: 'info', disabled: !app.active, run: () => void app.run('DWGINFO') },
        // 주소로 연 도면만(파일을 골라 연 도면은 넣을 주소가 없다): 이 앱 + ?open=<받은 주소> 공유 링크
        ...openLinkItems(app.active),
        { label: '닫기', icon: 'close', disabled: !app.active, run: () => app.active && app.close(app.active) },
        { label: '모두 닫기', icon: 'close', disabled: !app.active, run: () => void app.run('CLOSEALL') },
        { label: '모두 저장', icon: 'save', disabled: !app.active, run: () => void app.run('SAVEALL') },
        { separator: true },
        { label: '옵션…', icon: 'settings', run: () => void app.run('OPTIONS') },
        // 좁은 휴대폰에서는 제목 막대의 테마 단추를 감추므로 여기서도 바꾼다. 글이 말하는 테마로(406차 — 전에는 지금 값을 뒤집어, 연 채 다른 탭이
        // 테마를 바꾸면 「밝은 테마로 바꾸기」가 어둡게 했다)
        colorTheme() === 1
          ? { label: '어두운 테마로 바꾸기', icon: 'moon', run: () => this.toggleTheme(0) }
          : { label: '밝은 테마로 바꾸기', icon: 'sun', run: () => this.toggleTheme(1) },
        // 홈 화면·설치 앱 창(421차)에는 브라우저 새로 고침이 없다 — 「새로 고치십시오」 안내(조각·엔진 워커를 받지 못함·그래픽을 되찾지 못함)를 따를 길.
        // 새 판 바꾸기와 같은 길(저장하지 않은 도면은 묻고 자동 저장). 보통 탭은 그대로
        ...(inAppWindow() ? [{ label: '새로 고침', icon: 'redo', run: () => void applyUpdate(app, () => location.reload()) }] : []),
        { label: '단축키·도움말', icon: 'help', kbd: 'F1', run: () => void app.run('HELP') },
        // 다른 웹페이지에 넣은(iframe) 화면은 방문 통계를 켜지 않으므로 설정도 감춘다
        ...(isFramed() ? [] : [{ label: '방문 통계 설정', icon: 'settings', run: showAnalyticsSettings }]),
        { label: 'OpenCAD 정보', icon: 'info', run: () => void app.run('ABOUT') },
      ], { opener: appBtn, onClose: () => appBtn.setAttribute('aria-expanded', 'false') });
      // 연 뒤에 true(showMenu가 앞 메뉴를 닫으며 그 onClose를 먼저 부른다)
      appBtn.setAttribute('aria-expanded', 'true');
    });
    const qat = h(
      'div',
      { class: 'qat' },
      this.iconBtn('new', '새 도면 (Ctrl+N)', () => void app.run('NEW')),
      this.iconBtn('open', '열기 (Ctrl+O)', () => this.pickFiles()),
      this.iconBtn('save', '저장 (Ctrl+S)', () => void app.run('QSAVE')),
      this.iconBtn('undo', '명령 취소 (Ctrl+Z)', () => app.undoStep(), true),
      // 432차(WCAG 3.2.4): 오른쪽 누름·명령 제목·글 편집기와 같은 이름 「명령 복구」(틀 「명령 복구 ({0}Y)」가 네 언어로), 리본·앱 메뉴와 같은 「플롯」
      this.iconBtn('redo', '명령 복구 (Ctrl+Y)', () => void app.run('REDO'), true),
      this.iconBtn('print', '플롯 (Ctrl+P)', () => void app.run('PLOT')),
    );
    const titleText = h('div', { class: 'title' }, h('b', {}, 'OpenCAD'), ' DWG·DXF');
    const right = h(
      'div',
      { class: 'title-right' },
      h('a', { class: 'portfolio-link', href: 'https://gyutae-kim.github.io/', title: '김규태 포트폴리오로 돌아가기' }, '← 포트폴리오'),
      // 손가락 기기: 휴대폰 보기 모드 ↔ 편집 화면
      h('button', { class: 'icon-btn mode-btn view-only', title: '편집 화면으로(리본·명령행)', 'aria-label': '편집 화면으로', html: icon('pencil'), onclick: () => this.mobile.setMode('edit') }),
      h('button', { class: 'icon-btn mode-btn edit-only', title: '휴대폰 보기 모드로(보기·치수 확인)', 'aria-label': '휴대폰 보기 모드로', html: icon('eye'), onclick: () => this.mobile.setMode('view') }),
      this.themeButton(),
      this.iconBtn('help', '도움말 (F1)', () => void app.run('HELP')),
      this.iconBtn('fullscreen', '전체 화면', () => void app.run('FULLSCREEN')),
    );
    // 전체 화면을 못 쓰는 브라우저(iPhone Safari)에서는 단추를 감춘다
    const fs = right.lastElementChild as HTMLElement;
    if (document.fullscreenEnabled === false || typeof document.documentElement.requestFullscreen !== 'function') fs.hidden = true;
    // 켜고 끄는 단추라 지금 전체 화면인지를 켜짐 표시·aria-pressed로 보인다(740차 — 들고 날 때 attach의 fullscreenchange 듣개가 맞춤)
    this.fsBtn = fs;
    this.refreshFullscreen();
    this.title.append(appBtn, qat, titleText, right);
    // 설치 앱 창은 포트폴리오 링크를 새 창으로(421차 — 같은 창에서 넘어가면 연 도면을 버리고 돌아올 뒤로 단추가 없다)
    linksOutOfAppWindow(this.title);
  }

  /** 화면 테마 단추(COLORTHEME): 누르면 밝게 ↔ 어둡게, 이 브라우저에 기억한다. 도면 영역 색은 그대로 */
  private themeButton(): HTMLButtonElement {
    const b = h('button', { type: 'button', class: 'icon-btn theme-btn' });
    const paint = () => {
      const light = colorTheme() === 1;
      const label = light ? '어두운 테마로 바꾸기' : '밝은 테마로 바꾸기';
      b.innerHTML = icon(light ? 'moon' : 'sun');
      b.title = label;
      b.setAttribute('aria-label', label);
    };
    b.addEventListener('click', () => this.toggleTheme());
    window.addEventListener(THEME_EVENT, paint);
    paint();
    return b;
  }

  /** 테마를 바꾼다: to가 없으면 지금 값을 뒤집는다(제목 막대 단추 — 글·그림이 THEME_EVENT로 늘 지금 값을 따른다) */
  private toggleTheme(to = colorTheme() === 1 ? 0 : 1): void {
    setColorTheme(to);
    this.app.view.requestOverlay();
  }

  /**
   * 아이콘 단추(빠른 막대·제목 막대·상태 막대). 두 번 누르기(405차 — clickKind): 한 번만 할 일(새 도면·열기·저장·플롯·도움말·전체 화면)은 첫 누름만,
   * step(누를 때마다 한 걸음 — 되돌리기·다시 실행·상태 막대 켜고 끄기)은 같은 단추의 둘째 누름도 하고 다른 곳에서 넘어온 둘째 누름만 거른다
   */
  private iconBtn(name: string, label: string, run: () => void, step = false): HTMLButtonElement {
    const onclick = (ev: Event) => {
      const k = clickKind(ev);
      if (k === 'first' || (step && k === 'same')) run();
    };
    return h('button', { class: step ? 'icon-btn step' : 'icon-btn', title: label, 'aria-label': label, html: icon(name), onclick });
  }

  /** 창 크기에 맞춰 배치 클래스를 붙이고, 겹침 리본으로 바뀌거나 돌아올 때 펼침 상태를 맞춘다 */
  private applyLayout(): void {
    const w = window.innerWidth;
    const hgt = window.innerHeight;
    const want = layoutClasses(w, hgt);
    for (const c of [...this.root.classList]) if ((c.startsWith('layout-') || c === 'ribbon-overlay') && !want.includes(c)) this.root.classList.remove(c);
    this.root.classList.add(...want);
    const overlay = ribbonOverlay(w, hgt);
    if (overlay === this.overlayMode) return;
    this.overlayMode = overlay;
    // 겹침 리본은 닫힌 채로 시작하고, 넓은 화면으로 돌아오면 사용자가 고른 상태로
    this.setRibbonOpen(overlay ? false : !this.wideCollapsed);
  }

  private ribbonOpen(): boolean {
    return !this.ribbon.classList.contains('collapsed');
  }

  private offRibbon: ((ev: Event) => void) | null = null;
  /** 겹침 리본의 뒤로 단추 감시자를 거두는 것(398차) */
  private ribbonBack: (() => void) | null = null;

  /** 리본 펼치기·접기. 겹침 리본은 바깥을 누르면 닫힌다(뒤로 단추도 — 398차, Esc와 같은 접기) */
  private setRibbonOpen(open: boolean): void {
    this.ribbon.classList.toggle('collapsed', !open);
    if (!this.overlayMode) this.wideCollapsed = !open;
    if (this.offRibbon) {
      window.removeEventListener('pointerdown', this.offRibbon, true);
      window.removeEventListener('keydown', this.offRibbon, true);
      this.offRibbon = null;
    }
    this.ribbonBack?.();
    this.ribbonBack = null;
    if (open && this.overlayMode) {
      this.ribbonBack = closeOnBack(() => this.setRibbonOpen(false));
      this.offRibbon = (ev: Event) => {
        if (ev.type === 'keydown') {
          if ((ev as KeyboardEvent).key === 'Escape' && !document.querySelector('.menu')) this.setRibbonOpen(false);
          return;
        }
        const t = ev.target as Element | null;
        if (t?.closest?.('.ribbon, .ribbon-tabs, .menu, .ribbon-pop, .dialog-back, .colorpick')) return;
        // 도면을 눌러 리본을 닫을 때는 그 누름으로 객체를 고르거나 점을 찍지 않는다
        if (t?.closest?.('.drawing')) ev.stopPropagation();
        this.setRibbonOpen(false);
      };
      window.addEventListener('pointerdown', this.offRibbon, true);
      window.addEventListener('keydown', this.offRibbon, true);
    }
  }

  /** 겹침 리본에서 명령을 고르면 리본을 닫아 도면을 보이게 한다 */
  private afterRibbonCommand(): void {
    if (this.overlayMode) this.setRibbonOpen(false);
  }

  private buildRibbon(): void {
    // 펼친 접힌 패널 팝업은 연 단추가 새로 바뀌므로 닫는다(282차 — 전에는 팝업과 바깥 누르기 지켜보기가 남았다). 초점이 그 팝업 안이었으면
    // 다시 그린 뒤 같은 패널의 새 접힌 단추로, 그 패널이 더는 접히지 않으면(창이 넓어짐) 고른 리본 탭으로
    const open = this.foldedPop;
    const back = open?.pop.contains(document.activeElement) ? open.panel : null;
    // 리본 패널 안 키보드 초점(명령 단추·도면층 고르기 상자 등 — 접힌 팝업 밖)은 다시 그린 뒤 같은 패널의 같은 차례 칸으로(404차 — 창 크기 바뀜(브라우저
    // 확대 Ctrl +/- 포함)마다 150ms 뒤 다시 그려 초점이 본문으로 빠졌다). 그 패널이 접히거나 펴졌으면 그 패널의 첫 칸(접힌 단추)
    const spot = back ? null : ribbonSpot(this.ribbon, document.activeElement);
    this.closeFoldedPop(false);
    // 탭을 다시 만들어도 키보드 초점은 같은 자리의 탭에 남긴다
    const focusedTab = [...this.ribbonTabs.children].indexOf(document.activeElement as Element);
    this.ribbonTabs.innerHTML = '';
    RIBBON.forEach((t, i) => {
      const on = i === this.activeTab;
      const b = h('button', { type: 'button', class: `ribbon-tab ${on ? 'active' : ''}`, role: 'tab', id: `ribbon-tab-${i}`, 'aria-selected': on ? 'true' : 'false', 'aria-controls': 'ribbon-panel', tabindex: on ? 0 : -1 }, t.tab);
      b.addEventListener('click', () => {
        this.setRibbonOpen(this.activeTab === i ? !this.ribbonOpen() : true);
        this.activeTab = i;
        this.buildRibbon();
      });
      // 왼쪽·오른쪽 화살표·Home·End로 탭을 옮겨 다니고 Enter·Space로 연다(탭 목록은 Tab 한 번이면 지나간다).
      // 수정 키(Alt·Ctrl·Meta·Shift)와 함께 누른 키는 넘긴다(259차 — tabKeyTarget, 브라우저·앱 단축키 그대로)
      b.addEventListener('keydown', (ev) => {
        const to = tabKeyTarget(ev as KeyboardEvent, i, RIBBON.length);
        if (to < 0) return;
        ev.preventDefault();
        ev.stopPropagation();
        (this.ribbonTabs.children[to] as HTMLElement | undefined)?.focus();
      });
      b.addEventListener('dblclick', () => {
        if (this.overlayMode) return;
        this.setRibbonOpen(!this.ribbonOpen());
        this.buildRibbon();
      });
      this.ribbonTabs.append(b);
    });
    if (focusedTab >= 0) (this.ribbonTabs.children[focusedTab] as HTMLElement | undefined)?.focus({ preventScroll: true });
    revealX(this.ribbonTabs, this.ribbonTabs.children[this.activeTab] as HTMLElement | undefined ?? null);
    this.ribbon.setAttribute('aria-labelledby', `ribbon-tab-${this.activeTab}`);
    this.ribbon.innerHTML = '';
    const tab = RIBBON[this.activeTab]!;
    this.combos = null;
    const els = tab.panels.map((p, i) => {
      const el = this.panelElement(p, i);
      this.ribbon.append(el);
      return el;
    });
    // 폭은 화면 언어 글로 잰다(743차 — 번역층은 이 함수가 끝난 뒤에 돌아, 한국어 폭으로 접으면 독일어 리본이 1440px에서 493px까지 넘쳐 오른쪽 패널을 옆으로 굴려야 보였다)
    localizeNow.fn?.();
    // 자리가 모자라면 오른쪽 패널부터 단추 하나로 접는다(겹침 리본은 줄을 바꿔 다 보인다)
    let folds: HTMLDivElement[] = [];
    if (!this.overlayMode && this.ribbonOpen() && this.ribbon.scrollWidth > this.ribbon.clientWidth + 1) {
      const cs = getComputedStyle(this.ribbon);
      const avail = this.ribbon.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const full = els.map((e) => e.getBoundingClientRect().width);
      folds = tab.panels.map((p) => this.foldedPanel(p));
      for (const f of folds) this.ribbon.append(f);
      localizeNow.fn?.();
      const folded = folds.map((f) => f.getBoundingClientRect().width);
      const k = foldCount(full, folded, avail);
      tab.panels.forEach((p, i) => {
        if (i < tab.panels.length - k) {
          folds[i]!.remove();
          return;
        }
        els[i]!.replaceWith(folds[i]!);
        // 접힌 패널의 고르기 상자는 펼칠 때 다시 만든다
        const cb = this.combos as Shell['combos'];
        if (cb && p.custom === 'layer') {
          delete cb.layer;
          delete cb.layerState;
        }
        if (cb && p.custom === 'props') {
          delete cb.color;
          delete cb.linetype;
          delete cb.lineweight;
        }
      });
    }
    if (back) {
      const f = folds[tab.panels.indexOf(back)];
      ((f?.isConnected ? f.querySelector<HTMLElement>('button.folded') : null) ?? (this.ribbonTabs.children[this.activeTab] as HTMLElement | undefined))?.focus({ preventScroll: true });
    }
    this.refreshRibbonState();
    // 켜고 끈 뒤에 둔다(꺼진 칸은 초점을 받지 못한다)
    if (spot) {
      const list = ribbonFields(this.ribbon.children[spot[0]]);
      const on = (el: HTMLElement | undefined) => (el && !(el as HTMLButtonElement).disabled ? el : undefined);
      (on(list[spot[1]]) ?? list.find((el) => on(el)) ?? (this.ribbonTabs.children[this.activeTab] as HTMLElement | undefined))?.focus({ preventScroll: true });
    }
  }

  /**
   * 패널 몸. 같은 리본 탭에 글이 같고 명령이 다른 단추(424차 — 파라메트릭 「수평」·「수직」: 기하 구속 GC… ↔ 치수 구속 DC…)는 패널 이름(titleId)을
   * 설명으로 둔다 — 화면 낭독기가 「수평, 기하학적」·「수평, 치수」로 가른다(보이는 글은 그대로)
   */
  private panelBody(p: Panel, titleId: string): HTMLDivElement {
    const all = (RIBBON[this.activeTab]?.panels ?? []).flatMap((q) => [...(q.large ?? []), ...(q.cols ?? []).flat()]);
    const twin = (b: Btn) => (all.some((x) => x.label === b.label && x.cmd !== b.cmd) ? titleId : undefined);
    const body = h('div', { class: 'rpanel-body' });
    for (const b of p.large ?? []) body.append(this.ribbonButton(b, true, twin(b)));
    if (p.custom === 'layer') body.append(this.layerCombo());
    if (p.custom === 'props') body.append(this.propCombos());
    for (const col of p.cols ?? []) body.append(h('div', { class: 'rbtn-col' }, ...col.map((b) => this.ribbonButton(b, false, twin(b)))));
    return body;
  }

  private panelElement(p: Panel, i: number): HTMLDivElement {
    const id = `ribbon-panel-title-${this.activeTab}-${i}`;
    // 패널 = 단추 묶음, 이름은 아래 이름 띠(428차 — WCAG 1.3.1: 전에는 눈으로만 묶였다)
    return h('div', { class: 'rpanel', role: 'group', 'aria-labelledby': id }, this.panelBody(p, id), h('div', { class: 'rpanel-title', id }, p.title));
  }

  /** 펼친 접힌 패널 팝업(282차): 연 단추·그 패널·바깥 누르기 지켜보기. 닫기는 closeFoldedPop 하나로 모은다 */
  private foldedPop: { pop: HTMLElement; btn: HTMLButtonElement; panel: Panel; off: (ev: Event) => void; back: () => void } | null = null;

  /**
   * 접힌 패널 팝업 닫기 — 닫는 길(Esc·팝업 안 리본 단추·연 단추 다시 누르기·바깥 누르기·다른 접힌 패널 열기·리본 다시 그리기)이 모두 여기로 온다(282차):
   * 팝업을 지우고 바깥 누르기 지켜보기를 풀고 연 단추를 aria-expanded="false"로 둔다. back이면 초점이 팝업 안이었을 때 연 단추로 돌려준다 — 키보드로 열었으면 늘,
   * 손가락·마우스로 열어도 열 때 초점을 팝업 안으로 옮겼으므로(255차 시트·262차 메뉴 꼴, 돌려주지 않으면 팝업과 함께 본문으로 빠진다).
   * 바깥 누르기·다른 접힌 패널 열기는 누른 곳이 초점을 받으므로 돌려주지 않는다(262차 메뉴 꼴)
   */
  private closeFoldedPop(back: boolean): void {
    const f = this.foldedPop;
    if (!f) return;
    this.foldedPop = null;
    const inside = f.pop.contains(document.activeElement);
    window.removeEventListener('pointerdown', f.off, true);
    window.removeEventListener('click', f.off, true);
    f.back();
    // 팝업 안 펼침 단추(▾)로 연 메뉴가 열려 있으면 그 메뉴를 닫을 때 이 단추로 돌려준다(283차 — 282차 보고 (1): 연 단추가 팝업과 함께 문서에서 빠져 본문으로 갔다)
    moveMenuOpener(f.pop, f.btn);
    f.pop.remove();
    f.btn.setAttribute('aria-expanded', 'false');
    if (back && inside && f.btn.isConnected) f.btn.focus({ preventScroll: true });
  }

  /**
   * 접힌 패널: 누르면 패널 내용을 아래 팝업(role=dialog — 단추·고르기 상자가 섞인 패널이라 메뉴가 아님)으로 펼치고, 열린 채 다시 누르면 닫는다
   * (282차 — 263차 보고 (1), W3C APG 공개 단추 꼴: aria-haspopup="dialog"·aria-expanded. 전에는 "true"(= 메뉴)에 열림 상태가 없고, 다시 누르면 다시 열었다).
   * 열면 초점을 팝업의 첫 켜진 컨트롤로(켜진 것이 없으면 팝업 자체 — 263차 메뉴 꼴) 옮긴다 — 손가락·마우스로 열어도(262차 메뉴·255차 시트 꼴, 보이는 표시는 :focus-visible 규칙대로).
   * 팝업 안 Esc는 닫고 연 단추로(앱 취소로 넘기지 않음 — 255차 시트 꼴). 리본을 다시 그리면 buildRibbon이 닫는다.
   * Tab 차례는 팝업 내용이 연 단추 바로 뒤에 있는 것처럼(283차): 끝에서 Tab이면 닫고 연 단추 다음 요소로, 처음에서 Shift+Tab이면 닫고 연 단추로
   */
  private foldedPanel(p: Panel): HTMLDivElement {
    const ic = p.large?.[0]?.icon ?? p.cols?.[0]?.[0]?.icon ?? 'menu';
    // 제목과 「 ▾」는 다른 글 마디로(329차): 한 마디 「뷰·좌표 ▾」는 번역층이 틀 「뷰{0}」로 잡아 「View·좌표 ▾」처럼 한국어가 남았다
    const btn = h('button', { class: 'rbtn-lg folded', 'data-i18n-ui-copy': '', title: `${p.title} 패널 펼치기`, 'aria-haspopup': 'dialog', 'aria-expanded': 'false' }, iconSpan(ic), h('span', {}, p.title, ' ▾'));
    btn.addEventListener('click', () => {
      if (this.foldedPop?.btn === btn) {
        this.closeFoldedPop(true);
        return;
      }
      this.closeFoldedPop(false);
      const pop = h('div', { class: 'ribbon-pop', role: 'dialog', 'aria-label': p.title }, this.panelBody(p, 'ribbon-pop-title'), h('div', { class: 'rpanel-title', id: 'ribbon-pop-title' }, p.title));
      document.body.append(pop);
      const r = btn.getBoundingClientRect();
      const pr = pop.getBoundingClientRect();
      pop.style.left = `${Math.max(4, Math.min(r.left, window.innerWidth - pr.width - 4))}px`;
      pop.style.top = `${r.bottom + 2}px`;
      this.refreshRibbonState();
      // 바깥 누르기는 닫는다. 팝업 안은 닫지 않고, 안 리본 단추만 그 단추의 click이 명령을 돌린 뒤 닫는다 — 전에는 누르기(pointerdown)에서 지울 차례를 잡아
      // 손을 뗄 때 그 단추가 문서에 없었다(click은 누른 곳·뗀 곳의 공통 조상으로 가 단추에 닿지 않을 수 있음). 연 단추는 제 click이 닫는다(토글).
      // 연 click은 창 capture 단계를 이미 지났으므로 곧바로 지켜본다
      const off = (ev: Event) => {
        const t = ev.target as Node;
        if (btn.contains(t)) return;
        if (!pop.contains(t)) {
          this.closeFoldedPop(false);
          return;
        }
        if (ev.type === 'click' && (t as HTMLElement).closest?.('button.rbtn-lg, button.rbtn-sm'))
          setTimeout(() => {
            if (this.foldedPop?.pop === pop) this.closeFoldedPop(true);
          }, 0);
      };
      pop.addEventListener('keydown', (ev) => {
        if (ev.defaultPrevented) return;
        if (ev.key === 'Escape') {
          ev.preventDefault();
          ev.stopPropagation();
          this.closeFoldedPop(true);
          return;
        }
        // Tab 차례(283차 — 282차 보고 (3)): 팝업은 본문 끝에 붙어, 끝 컨트롤에서 Tab이면 문서 끝(브라우저 화면)으로, 첫 컨트롤에서 Shift+Tab이면 문서의 앞 요소로 빠졌다.
        // 팝업 내용이 연 단추 바로 뒤에 있는 차례로 옮긴다 — 끝(켜진 컨트롤이 없으면 팝업 자체)에서 Tab이면 닫고 연 단추 다음 요소로, 처음(또는 팝업 자체)에서 Shift+Tab이면
        // 닫고 연 단추로(열어 두면 연 단추에서 다시 Tab이 문서 차례로 팝업을 건너뛴다 — 팝업은 초점이 안에 있는 동안만 연다). 연 단추 뒤가 문서 끝이면 연 단추로 두고
        // 기본 동작을 막지 않아 브라우저가 거기서 이어 옮긴다. 가운데 컨트롤·수정 키(Ctrl+Tab 다음 도면 등)·입력기 조합 중은 넘긴다
        if (ev.key !== 'Tab' || ev.altKey || ev.ctrlKey || ev.metaKey || ev.isComposing) return;
        const list = focusables(pop);
        const at = document.activeElement;
        if (!(ev.shiftKey ? at === pop || at === list[0] : at === (list[list.length - 1] ?? pop))) return;
        ev.stopPropagation();
        if (!ev.shiftKey && focusAfter(btn, pop)) {
          ev.preventDefault();
          this.closeFoldedPop(false);
          return;
        }
        if (ev.shiftKey) ev.preventDefault();
        this.closeFoldedPop(true);
      });
      window.addEventListener('pointerdown', off, true);
      window.addEventListener('click', off, true);
      // 뒤로 단추(398차)는 팝업의 Esc와 같게 닫는다(초점이 안이면 연 단추로)
      this.foldedPop = { pop, btn, panel: p, off, back: closeOnBack(() => this.closeFoldedPop(true)) };
      btn.setAttribute('aria-expanded', 'true');
      const first = focusables(pop)[0];
      if (first) first.focus({ preventScroll: true });
      else {
        pop.tabIndex = -1;
        pop.focus({ preventScroll: true });
      }
    });
    return h('div', { class: 'rpanel' }, h('div', { class: 'rpanel-body' }, btn), h('div', { class: 'rpanel-title' }, p.title));
  }

  /** 리본의 고르기 상자들 */
  combos: { layer?: HTMLSelectElement; layerState?: HTMLSelectElement; color?: HTMLButtonElement; linetype?: HTMLSelectElement; lineweight?: HTMLSelectElement } | null = null;

  private layerCombo(): HTMLElement {
    const sel = h('select', { 'aria-label': '도면층', title: '현재 도면층 (객체를 고르면 그 객체의 도면층)' }) as HTMLSelectElement;
    sel.addEventListener('change', () => {
      const app = this.app;
      const st = app.active;
      if (!st || !sel.value) return;
      if (st.selection.size) applyField(app, [...st.selection], GENERAL_FIELDS[0]!, sel.value);
      else setCurrentLayer(app, sel.value);
      this.refreshRibbonState();
    });
    // 도면층 상태: 고르면 복원, 끝의 두 항목은 새 상태·관리자. 닫힌 상자의 ↓·End는 브라우저에 따라 바로 고름이라 상자를 여는 두 항목도 설명(title)으로
    // 미리 알린다(427차 — WCAG 3.2.2: 저장된 상태가 없으면 첫 ↓가 곧 「새 도면층 상태…」 상자였다. 동작은 그대로)
    const ls = h('select', { 'aria-label': '도면층 상태', title: '도면층 상태 (고르면 복원 — 「…」로 끝나는 항목은 대화 상자를 엽니다)' }) as HTMLSelectElement;
    ls.addEventListener('change', async () => {
      const app = this.app;
      const v = ls.value;
      ls.value = '';
      if (!app.active || !v) return;
      if (v === '\u0001new') await newLayerState(app);
      else if (v === '\u0001manage') await app.run('LAYERSTATE');
      else if (restoreLayerStateNamed(app, v)) app.cmd.print(`도면층 상태 "${v}"을(를) 복원했습니다.`);
      this.refreshRibbonState();
    });
    this.combos = { ...(this.combos ?? {}), layer: sel, layerState: ls };
    return h('div', { class: 'rprop-col' }, h('label', { class: 'rprop' }, iconSpan('layers'), sel), h('label', { class: 'rprop' }, iconSpan('layerAll'), ls));
  }

  private propCombos(): HTMLElement {
    const app = this.app;
    const color = h('button', { class: 'rprop-color', 'aria-label': '색', title: '색 (객체를 고르면 그 객체의 색)' }) as HTMLButtonElement;
    color.addEventListener('click', async () => {
      const st = app.active;
      if (!st) return;
      const sel = [...st.selection].map((x) => st.doc.entityIndex.get(x)).filter((e): e is Entity => !!e);
      const cur = sel.length ? commonValue(GENERAL_FIELDS[1]!, sel).value as CadColor | undefined : currentColor(st.doc);
      const c = await pickColor(cur ?? { aci: 256 }, { allowBy: true });
      if (!c) return;
      if (sel.length) applyField(app, sel.map((e) => e.handle), GENERAL_FIELDS[1]!, c);
      else this.setHeader('$CECOLOR', colorToHeader(c));
      this.refreshRibbonState();
    });
    const lt = h('select', { 'aria-label': '선종류', title: '선종류' }) as HTMLSelectElement;
    lt.addEventListener('change', () => {
      const st = app.active;
      if (!st || !lt.value) return;
      if (st.selection.size) applyField(app, [...st.selection], GENERAL_FIELDS[2]!, lt.value);
      else this.setHeader('$CELTYPE', lt.value);
    });
    const lw = h('select', { 'aria-label': '선가중치', title: '선가중치' }) as HTMLSelectElement;
    lw.addEventListener('change', () => {
      const st = app.active;
      if (!st || !lw.value) return;
      if (st.selection.size) applyField(app, [...st.selection], GENERAL_FIELDS[4]!, lw.value);
      else this.setHeader('$CELWEIGHT', Number(lw.value));
    });
    this.combos = { ...(this.combos ?? {}), color, linetype: lt, lineweight: lw };
    return h(
      'div',
      { class: 'rprop-col' },
      h('div', { class: 'rprop' }, iconSpan('background'), color),
      h('label', { class: 'rprop' }, iconSpan('dimlist'), lt),
      h('label', { class: 'rprop' }, iconSpan('lineweight'), lw),
    );
  }

  private setHeader(name: string, after: string | number): void {
    const st = this.app.active;
    if (!st) return;
    const before = st.doc.header.get(name);
    if (before === after) return;
    st.session.commit({ label: 'SETVAR', ops: [{ kind: 'header', name, before, after }] });
  }

  /** 리본 고르기 상자에 지금 값(고른 객체가 있으면 그 값)을 보인다 */
  private refreshCombos(): void {
    const c = this.combos;
    const st = this.app?.active;
    if (!c) return;
    const fill = (sel: HTMLSelectElement, opts: { value: string; label: string }[], value: string | undefined, varies: boolean) => {
      // 목록에 없는 지금 값(외부 참조 도면층이 현재 도면층인 옛 파일 등)도 빈칸 대신 보인다(715차 — 특성 팔레트 칸과 같은 꼴)
      if (!varies && value && !opts.some((o) => o.value.toUpperCase() === value.toUpperCase())) opts = [{ value, label: value }, ...opts];
      const key = JSON.stringify(opts) + String(varies);
      if (sel.dataset.key !== key) {
        sel.innerHTML = '';
        if (varies) sel.append(h('option', { value: '' }, '*여러 개*'));
        // 값 = 글인 항목(도면층·도면층 상태·선종류 이름)은 브라우저 쪽 번역도 옮기지 않게(389차 — fileguard.ts와 같은 규칙)
        for (const o of opts) sel.append(h('option', { value: o.value, translate: o.value === o.label ? 'no' : undefined }, o.label));
        sel.dataset.key = key;
      }
      const m = opts.find((o) => o.value.toUpperCase() === (value ?? '').toUpperCase());
      sel.value = varies ? '' : (m?.value ?? '');
      // ByLayer·ByBlock이면 그 풀이를 칸 설명으로(438차 — WCAG 3.1.4; title은 칸 이름이라 aria-description)
      markBy(sel, sel.selectedOptions[0]?.textContent, 'aria-description');
    };
    for (const el of [c.layer, c.layerState, c.color, c.linetype, c.lineweight]) if (el) el.disabled = !st;
    if (c.layerState) {
      const names = st ? layerStateNames(this.app) : [];
      const opts = [{ value: '', label: names.length ? '도면층 상태 고르기' : '도면층 상태 없음' }, ...names.map((n) => ({ value: n, label: n })), { value: '\u0001new', label: '새 도면층 상태…' }, { value: '\u0001manage', label: '도면층 상태 관리…' }];
      fill(c.layerState, opts, '', false);
    }
    if (!st) {
      if (c.color) c.color.textContent = '';
      return;
    }
    const sel = [...st.selection].map((x) => st.doc.entityIndex.get(x)).filter((e): e is Entity => !!e);
    const pick = (f: Field, cur: unknown) => (sel.length ? commonValue(f, sel) : { value: cur, varies: false });
    const hdr = st.doc.header;
    if (c.layer) {
      const v = pick(GENERAL_FIELDS[0]!, currentLayer(this.app));
      fill(c.layer, GENERAL_FIELDS[0]!.options!(st.doc), v.value as string | undefined, v.varies);
    }
    if (c.color) {
      const v = pick(GENERAL_FIELDS[1]!, currentColor(st.doc));
      const col = v.value as CadColor | undefined;
      const rgb = col ? (col.rgb !== undefined && col.aci !== 0 && col.aci !== 256 ? col.rgb : col.aci > 0 && col.aci < 256 ? aciToRgb(col.aci, true) : null) : null;
      c.color.innerHTML = '';
      c.color.append(h('span', { class: 'swatch', style: rgb === null ? 'background:transparent' : `background:${rgbToCss(rgb)}` }), v.varies ? '*여러 개*' : col ? colorText(col) : '');
    }
    if (c.linetype) {
      const v = pick(GENERAL_FIELDS[2]!, String(hdr.get('$CELTYPE') ?? 'ByLayer'));
      fill(c.linetype, GENERAL_FIELDS[2]!.options!(st.doc), v.value as string | undefined, v.varies);
    }
    if (c.lineweight) {
      const v = pick(GENERAL_FIELDS[4]!, String(hdr.get('$CELWEIGHT') ?? -1));
      fill(c.lineweight, GENERAL_FIELDS[4]!.options!(st.doc), v.value as string | undefined, v.varies);
    }
  }

  private ribbonButton(b: Btn, large: boolean, describedBy?: string): HTMLButtonElement {
    // 펼침 메뉴가 있는 단추는 메뉴 단추(263차 — 응용프로그램 메뉴 A 꼴: aria-haspopup, 열림 상태 aria-expanded). 메뉴 없는 단추는 그대로
    const el = h(
      'button',
      {
        class: large ? 'rbtn-lg' : 'rbtn-sm',
        title: b.tip ?? b.label,
        'data-tip': b.tip ?? b.label,
        'data-cmd': b.cmd ?? '',
        'data-nodoc': b.noDoc ? '1' : '',
        'aria-haspopup': b.menu ? 'menu' : undefined,
        'aria-expanded': b.menu ? 'false' : undefined,
        'aria-describedby': describedBy,
      },
      iconSpan(b.icon),
      large ? h('span', {}, b.label) : b.label,
    );
    // 두 번 누르기(405차 — clickKind): 둘째 누름이 이 단추에 처음 닿았으면(앞 누름이 닫은 메뉴·상자 뒤) 하지 않고, 같은 단추의 둘째는 펼침 메뉴(바깥 누르기가 닫은 메뉴를
    // 다시 엶)·한 걸음씩 확대만 한다 — 명령을 다시 시작해 첫 명령을 취소하고 「명령: …」 줄을 둘 남기지 않게
    el.addEventListener('click', (ev) => {
      const k = clickKind(ev);
      if (k === 'stray' || (k === 'same' && !b.menu && !STEP_CMDS.has(b.cmd ?? ''))) return;
      if (b.menu) {
        const r = el.getBoundingClientRect();
        const go = (cmd: string) => {
          this.afterRibbonCommand();
          void this.runCmd(cmd);
        };
        showMenu(r.left, r.bottom + 2, [
          ...b.menu.map((m) => ({ label: m.label, icon: m.icon, run: () => go(m.cmd) })),
          { separator: true },
          { label: `${b.label} (${b.cmd})`, icon: b.icon, run: () => go(b.cmd!) },
        ], { opener: el, onClose: () => el.setAttribute('aria-expanded', 'false') });
        el.setAttribute('aria-expanded', 'true');
        return;
      }
      this.afterRibbonCommand();
      if (b.run) b.run();
      else if (b.cmd) void this.runCmd(b.cmd);
    });
    return el;
  }

  private runCmd(s: string): Promise<void> {
    const [name, ...rest] = s.split(' ');
    return this.app.run(name!, rest.length ? rest.join(' ') : undefined);
  }

  /** 「전체 화면」 단추 둘(제목 막대·리본 「표시」)의 켜짐 표시·aria-pressed = 지금 전체 화면인가(740차 — 전에는 전체 화면 중에도 안 눌린 모양) */
  private refreshFullscreen(): void {
    const on = !!document.fullscreenElement;
    this.fsBtn?.classList.toggle('on', on);
    this.fsBtn?.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (this.app) this.refreshRibbonState();
  }

  private refreshRibbonState(): void {
    const has = !!this.app?.active;
    for (const el of document.querySelectorAll<HTMLButtonElement>('.ribbon button[data-cmd], .ribbon-pop button[data-cmd]')) {
      const c = el.dataset.cmd ?? '';
      const known = !c || !!this.app?.findCommand(c.split(' ')[0]!);
      el.disabled = (!has && !el.dataset.nodoc) || !known;
      // 명령이 아직 없으면 "준비 중"을 붙이고, 명령이 생기면(편집기 모듈을 늦게 불러온 뒤) 원래 풍선 도움말로 되돌린다
      // (번역된 화면에서는 title이 번역문이라 견주지 않고, 마지막으로 쓴 상태만 기억한다)
      const ready = known ? '1' : '0';
      if (el.dataset.ready !== ready) {
        el.dataset.ready = ready;
        el.title = ribbonTip(el.dataset.tip ?? el.title.replace(/ — 준비 중$/, ''), known);
      }
      // 켜짐 표시를 보이는 리본 단추는 화면 읽기 상태(aria-pressed)도 함께(737차 — 상태 막대 405차 꼴, WCAG 4.1.2: 전에는 on뿐이라 눌림이 가지 않았다).
      // 「배경색」은 같은 명령의 상태 막대 단추와 같이 흰 배경일 때 켜짐(738차 — 전에는 리본만 켜짐 표시도 aria-pressed도 없었다)
      // 「전체 화면」(FULLSCREEN)은 지금 전체 화면이면 켜짐(740차 — 제목 막대 단추와 같이)
      const pressed =
        c === 'LWDISPLAY' ? !!this.app.view.lwDisplay : c === 'BACKGROUND' ? this.app.view.modelBg === 0xffffff : c === 'FULLSCREEN' ? !!document.fullscreenElement : null;
      if (pressed !== null) {
        el.classList.toggle('on', pressed);
        el.setAttribute('aria-pressed', pressed ? 'true' : 'false');
      }
    }
    this.refreshCombos();
  }

  // -------------------------------------------------------------------------
  // 탭
  // -------------------------------------------------------------------------

  refreshTabs(): void {
    const app = this.app;
    // 다시 만들어도 키보드 초점은 같은 자리의 탭(이름 단추·닫기 단추)에 남긴다
    const focusables = () => [...this.fileTabs.querySelectorAll<HTMLElement>('.filetab-open, .filetab .x')];
    const focusedAt = focusables().indexOf(document.activeElement as HTMLElement);
    this.fileTabs.innerHTML = '';
    // 탭 하나 = 여는 단추 + 닫기 단추(나란한 두 단추라 키보드·화면 읽기 프로그램에서 겹친 컨트롤이 되지 않는다). 지금 탭은 aria-current,
    // id는 도면 캔버스 설명(434차 — view.ts aria-describedby)
    const tab = (label: Node, on: boolean, activate: () => void, title?: string, close?: HTMLButtonElement): HTMLDivElement => {
      const open = h('button', { type: 'button', class: 'filetab-open', title, id: on ? 'filetab-current' : undefined, 'aria-current': on ? 'true' : undefined }, label);
      // 닫은 탭 뒤로 당겨진 탭에 닿은 둘째 누름은 그 도면으로 바꾸지 않는다(405차 — clickKind 'stray')
      open.addEventListener('click', (ev) => clickKind(ev) !== 'stray' && activate());
      this.tabKeys(open, close ? () => close.click() : undefined);
      const t = h('div', { class: `filetab ${on ? 'active' : ''}` }, open, close ?? null);
      // 탭의 빈 곳을 눌러도 연다
      t.addEventListener('click', (ev) => {
        if (ev.target === t) activate();
      });
      return t;
    };
    this.fileTabs.append(tab(h('span', {}, '시작'), !app.active, () => app.activate(null)));
    for (const d of app.docs) {
      // 닫기 단추 이름은 보이는 탭 글과 같은 저장 이름(다른 이름으로 저장한 도면은 처음 이름 name과 다르다 — 363차)
      const x = h('button', { type: 'button', class: 'icon-btn x', title: '닫기', 'aria-label': `${ft(d.saveName)} 닫기`, html: icon('close2') });
      // 한 번만(405차 — 두 번 누르면 둘째 누름이 닫은 탭 뒤로 당겨진 다음 탭 ✕에 닿아 그 도면까지 닫았다)
      x.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (clickKind(ev) === 'first') app.close(d);
      });
      const dirty = d.session?.dirty;
      const t = tab(h('span', { translate: 'no' }, `${d.saveName}${dirty ? ' *' : ''}`), app.active === d, () => app.activate(d), `${ft(d.saveName)}${d.size ? ` (${formatBytes(d.size)})` : ''}${dirty ? ' · 저장하지 않은 변경 있음' : ''}`, x);
      // 가운데 누름으로 닫기(브라우저 탭 관례) — 한 번만(409차: 두 번 누르면 둘째 auxclick이 닫은 탭 뒤로 당겨진 다음 탭에 닿아 그 도면까지 닫았다 — 위 ✕와 같은 clickKind)
      t.addEventListener('auxclick', (ev) => {
        if ((ev as MouseEvent).button === 1 && clickKind(ev) === 'first') app.close(d);
      });
      this.fileTabs.append(t);
    }
    // 그림은 빠른 막대·앱 메뉴·시작 화면 열기와 같은 open(432차 — WCAG 3.2.4; 「+」는 AutoCAD에서 새 도면이라 헷갈렸다)
    const plus = h('button', { type: 'button', class: 'icon-btn', title: '열기', 'aria-label': '파일 열기', html: icon('open') });
    plus.addEventListener('click', (ev) => clickKind(ev) === 'first' && this.pickFiles());
    this.fileTabs.append(plus);
    if (focusedAt >= 0) {
      const list = focusables();
      list[Math.min(focusedAt, list.length - 1)]?.focus({ preventScroll: true });
    }
    revealX(this.fileTabs, this.fileTabs.querySelector<HTMLElement>('.filetab.active'));
    this.refreshRibbonState();
  }

  /**
   * 도면 탭 이름 단추 키보드: 왼쪽·오른쪽 화살표·Home·End로 탭을 옮기고, Delete로 닫는다(Enter·Space는 단추가 받는다).
   * 수정 키(Alt·Ctrl·Meta·Shift)와 함께 누른 화살표·Home·End는 넘긴다(259차 — tabKeyTarget, 브라우저·앱 단축키 그대로). Delete도 수정 키와 함께면 닫지 않고 넘긴다(260차)
   */
  private tabKeys(open: HTMLElement, close?: () => void): void {
    open.addEventListener('keydown', (ev) => {
      const k = ev as KeyboardEvent;
      const tabs = [...this.fileTabs.querySelectorAll<HTMLElement>('.filetab-open')];
      const to = tabKeyTarget(k, tabs.indexOf(open), tabs.length);
      if (to >= 0) tabs[to]!.focus();
      // 누르고 있는 Delete(384차)는 처음 누름만 닫는다 — 닫은 뒤 초점이 같은 자리(옆 도면 탭)로 가 되풀이마다 다음 도면을 닫았다
      else if (k.key === 'Delete' && close && !(k.altKey || k.ctrlKey || k.metaKey || k.shiftKey)) {
        if (!k.repeat) close();
      } else return;
      k.preventDefault();
      k.stopPropagation();
    });
  }

  refreshLayouts(): void {
    const app = this.app;
    const st = app.active;
    // 다시 그리기 전 초점이 배치 탭에 있었으면 그 배치(data-layout 열쇠)를 둔다 — 아래에서 같은 배치의 탭에 돌려준다(261차)
    const a = document.activeElement as HTMLElement | null;
    const focusKey = a && this.layoutTabs.contains(a) ? (a.dataset.layout ?? null) : null;
    this.layoutTabs.innerHTML = '';
    // 블록 편집기 줄(이름 글·동작 단추)은 탭 목록이 아니다
    this.layoutTabs.removeAttribute('role');
    if (!st) return;
    if (st.blockEdit) {
      const be = st.blockEdit;
      const close = h('button', { class: 'layouttab blockedit-close', title: '블록 편집기 닫기 (BCLOSE)' }, '블록 편집기 닫기');
      close.addEventListener('click', () => void app.run('BCLOSE'));
      const save = h('button', { class: 'layouttab', title: '블록 저장 (BSAVE)' }, '블록 저장');
      save.addEventListener('click', () => void app.run('BSAVE'));
      // 긴 블록 이름은 말줄임(386차 — styles.css .layouttab) — 같은 글을 title로
      const label = `블록 편집기: ${ft(be.name)}`;
      this.layoutTabs.append(h('span', { id: 'layouttab-current', class: 'layouttab active blockedit-label', title: label }, label), save, close);
      return;
    }
    // 보통 상태의 배치 탭 줄은 W3C APG 탭 꼴(261차 — 260차 보고 (1), 리본·팔레트 탭 꼴): tablist·tab·aria-selected, 고른 탭만 tabindex 0(Tab 한 자리 —
    // 고른 탭이 없으면 첫 탭). 왼쪽·오른쪽 화살표(끝에서 돌아감)·Home·End는 초점만 옮기고 Enter·Space(단추 누르기)로 고른다(수동 — 누르기는 지금처럼 공간 바꾸기).
    // 수정 키(Alt·Ctrl·Meta·Shift)와 함께 누른 화살표·Home·End는 넘긴다(tabKeyTarget — Alt+← 뒤로 같은 브라우저·앱 단축키 그대로).
    // 공간 바꾸기는 비동기라 끝난 뒤 이 줄을 다시 그린다 — 초점은 위 열쇠로 같은 배치의 탭(누른 탭 = 새 고른 탭)에, 없으면 고른 탭에 돌려준다(256차 restoreFocus 꼴)
    this.layoutTabs.setAttribute('role', 'tablist');
    const keys = st.layouts.map((l) => tableKey(l.blockName));
    const sel = Math.max(0, keys.indexOf(st.displaySpace));
    st.layouts.forEach((l, i) => {
      const key = keys[i]!;
      const label = key === MODEL_SPACE ? '모형' : l.name;
      const on = st.displaySpace === key;
      // 배치 이름(도면 글)은 길면 말줄임(386차 — styles.css .layouttab 200px) — 전체 이름은 title(ft)
      const b = h('button', { class: `layouttab ${on ? 'active' : ''}`, id: on ? 'layouttab-current' : undefined, role: 'tab', 'aria-selected': on ? 'true' : 'false', tabindex: i === sel ? 0 : -1, 'data-layout': key, ...(key !== MODEL_SPACE ? { translate: 'no', title: ft(l.name) } : {}) }, label);
      b.addEventListener('click', () => void app.trySetSpace(l.blockName));
      b.addEventListener('keydown', (ev) => {
        const to = tabKeyTarget(ev, i, keys.length);
        if (to < 0) return;
        ev.preventDefault();
        ev.stopPropagation();
        (this.layoutTabs.children[to] as HTMLElement | undefined)?.focus();
      });
      b.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        // 휴대폰 보기 모드는 메뉴를 열지 않는다(247차 — 도면 영역·도면층 시트 행 메뉴와 같은 규칙). 누르기(배치 바꾸기)는 그대로
        if (app.viewOnly) return;
        const paper = key !== MODEL_SPACE;
        const go = async (cmd: string, arg?: string) => {
          // 그 배치로 바꾸지 못했거나(그리기 실패 — 알림은 trySetSpace) 그사이 다른 탭·도면을 골랐으면(372차) 다른 배치에 명령을 돌리지 않는다
          if (paper && st.displaySpace !== key && (!(await app.trySetSpace(l.blockName)) || app.active !== st || st.displaySpace !== key)) return;
          void app.run(cmd, arg);
        };
        showMenu(ev.clientX, ev.clientY - (paper ? 214 : 80), [
          { label: '새 배치', run: () => void app.run('LAYOUT', 'N') },
          ...(paper
            ? [
                { label: '배치 복사…', run: () => void go('LAYOUT', 'C') },
                { label: '이름 바꾸기…', run: () => void go('LAYOUT', 'R') },
                { label: '삭제', run: () => void go('LAYOUT', 'D') },
                { label: '다른 이름으로 저장…', run: () => void go('LAYOUT', 'SA') },
                { label: '이동 또는 복사…', run: () => void app.run('LAYOUTMOVE', label) },
              ]
            : []),
          { label: '템플릿에서…', run: () => void app.run('LAYOUT', 'T') },
          { label: '배치 마법사…', run: () => void app.run('LAYOUTWIZARD') },
          { label: '배치 한꺼번에 만들기…', run: () => void app.run('LAYOUTSET') },
          { separator: true },
          { label: '페이지 설정…', run: () => void go('PAGESETUP') },
          { label: '플롯…', run: () => void go('PLOT') },
        ]);
      });
      this.layoutTabs.append(b);
    });
    if (focusKey !== null) {
      const tabs = [...this.layoutTabs.children] as HTMLElement[];
      (tabs.find((t) => t.dataset.layout === focusKey) ?? tabs[sel])?.focus({ preventScroll: true });
    }
    revealX(this.layoutTabs, this.layoutTabs.querySelector<HTMLElement>('.layouttab.active'));
  }

  // -------------------------------------------------------------------------
  // 상태 막대
  // -------------------------------------------------------------------------

  private statusBtns: Record<string, HTMLButtonElement> = {};
  private spaceLabel = h('span', { class: 'status-text' });
  private unitLabel = h('span', { class: 'status-text' });
  private selLabel = h('span', { class: 'status-text' });
  /** 주석 축척 항목(annoscale-status.ts) */
  private annoItems: AnnoStatus | null = null;

  private buildStatus(): void {
    const app = this.app;
    const mk = (key: string, ic: string, label: string, run: () => void) => {
      const b = this.iconBtn(ic, label, run, true);
      this.statusBtns[key] = b;
      return b;
    };
    const osnap = mk('osnap', 'osnap', '객체 스냅 (F3) · 오른쪽 클릭으로 종류 선택', () => app.toggleOsnap());
    osnap.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      this.snapMenu(ev.clientX, ev.clientY);
    });
    const polar = mk('polar', 'polarTrack', '극좌표 추적 (F10) · 오른쪽 클릭으로 증분 각도 선택', () => app.togglePolar());
    polar.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      // 흔한 증분 각도(POLARANG — 이 브라우저). 목록에 없는 각도를 정해 두었으면 그것도 맨 앞에. 도면의 각도 단위(AUNITS·AUPREC)로 보인다
      const cur = app.settings.polarAng;
      const au = app.active?.units ?? DEGREE_UNITS;
      const angles = POLAR_COMMON_ANGLES.some((d) => Math.abs(d - cur) < 1e-9) ? POLAR_COMMON_ANGLES : [cur, ...POLAR_COMMON_ANGLES];
      showMenu(ev.clientX, ev.clientY - 250, [
        { heading: '극좌표 증분 각도' },
        ...angles.map((d) => ({
          label: `${Math.abs(cur - d) < 1e-9 ? '✓ ' : ' '}${formatPolarAngle(d, au)}${au.aunits === 0 ? '°' : ''}`,
          run: () => {
            app.polarInc = (d * Math.PI) / 180;
            if (!app.polarOn) app.togglePolar();
            this.refreshStatus();
          },
        })),
        { separator: true },
        { label: '추적 설정…', run: () => void app.run('DSETTINGS', 'P') },
      ]);
    });
    // 등각투영 제도: 누르면 켜기·끄기, 오른쪽 클릭으로 평면 고르기(F5·Ctrl+E로 평면 전환)
    const iso = mk('iso', 'polygon', '등각투영 제도 (ISODRAFT) · 오른쪽 클릭으로 평면 선택, F5로 평면 전환', () => {
      const st = app.active;
      if (!st) return;
      setIso(app, st, { style: isoState(st).style === 1 ? 0 : 1 });
    });
    iso.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      const st = app.active;
      if (!st) return;
      const cur = isoState(st);
      showMenu(ev.clientX, ev.clientY - 150, [
        { heading: '등각투영 제도' },
        ...(['왼쪽', '위', '오른쪽'] as const).map((name, i) => ({
          label: `${cur.style === 1 && cur.pair === i ? '✓ ' : ' '}등각평면 ${name}`,
          run: () => setIso(app, st, { style: 1, pair: i as 0 | 1 | 2 }),
        })),
        { label: `${cur.style === 0 ? '✓ ' : ' '}직교(끄기)`, run: () => setIso(app, st, { style: 0 }) },
      ]);
    });
    // 메뉴 단추(263차 — 응용프로그램 메뉴 A 꼴): 열림 상태는 snapMenu가 이 단추로 열 때만 맞춘다(객체 스냅 단추 오른쪽 클릭으로 연 같은 메뉴는 그대로)
    const caret = h('button', { class: 'icon-btn', title: '객체 스냅 종류', 'aria-label': '객체 스냅 종류', 'aria-haspopup': 'menu', 'aria-expanded': 'false', style: 'width:14px;padding:0', html: '▾' });
    caret.addEventListener('click', (ev) => this.snapMenu(ev.clientX, ev.clientY - 260, caret));
    const sep = () => h('span', { class: 'status-sep' });
    this.annoItems = annoStatus(app);
    // 주석 축척 항목: 동기화 경고, 축척 단추, 표시, 자동 추가 순서
    const annoPrio = [85, 65, 15, 15];
    // 열림 상태도 알린다(254차 — WCAG 4.1.2, 253차 휴대폰 더 보기 꼴): 처음 false, 메뉴가 열리면 true, 닫히면 false(statusMoreMenu)
    this.statusMore = h('button', { class: 'icon-btn status-more', title: '상태 막대의 나머지 항목', 'aria-label': '상태 막대의 나머지 항목', 'aria-haspopup': 'menu', 'aria-expanded': 'false', hidden: true }, '⋯');
    this.statusMore.addEventListener('click', () => this.statusMoreMenu());
    // 넘치면 prio가 낮은 것부터 "⋯" 메뉴로 옮긴다(데스크톱 폭에서는 다 들어간다)
    const items: [HTMLElement | undefined, number][] = [
      [this.coords, 20],
      [sep(), 0],
      [this.spaceLabel, 10],
      [sep(), 0],
      [osnap, 100],
      [caret, 45],
      [mk('grid', 'grid', '격자 표시 (F7)', () => app.toggleGrid()), 60],
      [mk('snap', 'gridSnap', '스냅 모드 (F9) · 격자 간격으로 점을 맞춥니다', () => app.toggleSnap()), 55],
      [mk('ortho', 'ortho', '직교 (F8)', () => app.toggleOrtho()), 95],
      [iso, 30],
      [polar, 90],
      [mk('otrack', 'otrack', '객체 스냅 추적 (F11) · 스냅점 위에 잠시 머물면 그 점에서 정렬선을 씁니다', () => app.toggleOtrack()), 50],
      [mk('dyn', 'dyn', '동적 입력 (F12) · 커서 옆에 프롬프트·거리·입력 중인 값', () => app.toggleDyn()), 40],
      [mk('lw', 'lineweight', '선가중치 표시', () => void app.run('LWDISPLAY')), 35],
      [mk('bg', 'background', '배경색 전환', () => void app.run('BACKGROUND')), 25],
      [sep(), 0],
      [this.selLabel, 70],
      [h('span', { class: 'status-spacer' }), 1000],
      ...this.annoItems.elements.map((el, i): [HTMLElement, number] => [el, annoPrio[i] ?? 15]),
      [sep(), 0],
      [this.unitLabel, 12],
      [mk('vpmax', 'viewport', '뷰포트 최대화·복원 (VPMAX·VPMIN) · 최대화 중 Ctrl+R로 다음 뷰포트', () => void app.run(maximized(app.active) ? 'VPMIN' : 'VPMAX')), 75],
      [mk('ext', 'extents', '전체 보기', () => void app.zoomToExtents()), 80],
      [mk('props', 'props', '특성 팔레트 (Ctrl+1)', () => this.openPalette('props')), 85],
    ];
    this.statusItems = items.filter((x): x is [HTMLElement, number] => !!x[0]).map(([el, prio]) => ({ el, prio }));
    this.status.append(...this.statusItems.map((x) => x.el), this.statusMore);
    this.refreshStatus();
  }

  private statusItems: { el: HTMLElement; prio: number }[] = [];
  private statusMore!: HTMLButtonElement;
  private fitRaf = 0;

  private scheduleFitStatus(): void {
    if (!this.fitRaf) this.fitRaf = requestAnimationFrame(() => this.fitStatus());
  }

  /** 상태 막대가 넘치면 덜 중요한 항목을 숨기고 "⋯" 단추로 모은다 */
  private fitStatus(): void {
    cancelAnimationFrame(this.fitRaf);
    this.fitRaf = 0;
    const bar = this.status;
    if (!bar.isConnected || !bar.clientWidth) return;
    // 넘치지 않고 숨긴 것도 없으면 그대로 둔다(넓은 화면)
    if (this.statusMore.hidden && bar.scrollWidth <= bar.clientWidth) return;
    for (const it of this.statusItems) it.el.classList.remove('st-hidden');
    this.statusMore.hidden = false;
    const moreRect = this.statusMore.getBoundingClientRect();
    this.statusMore.hidden = true;
    const cs = getComputedStyle(bar);
    const gap = parseFloat(cs.columnGap) || 0;
    const avail = bar.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const list = this.statusItems.map((it) => {
      if (it.el.classList.contains('status-spacer')) return { w: 0, prio: it.prio };
      const ics = getComputedStyle(it.el);
      if (ics.display === 'none') return { w: 0, prio: it.prio };
      // 구분선의 좌우 여백(margin)까지 센다
      const w = it.el.getBoundingClientRect().width + (parseFloat(ics.marginLeft) || 0) + (parseFloat(ics.marginRight) || 0);
      return { w: w + gap, prio: it.prio };
    });
    const moreW = moreRect.width + gap;
    const hidden = statusHidden(list, avail, moreW);
    // 숨긴 항목 양옆의 구분선이 겹치지 않게: 앞뒤에 보이는 내용이 없는 구분선도 숨긴다
    this.statusItems.forEach((it, i) => it.el.classList.toggle('st-hidden', hidden.has(i)));
    let prevContent = false;
    for (const it of this.statusItems) {
      if (it.el.classList.contains('st-hidden') || it.el.classList.contains('status-spacer')) continue;
      if (it.el.classList.contains('status-sep')) {
        if (!prevContent) it.el.classList.add('st-hidden');
        prevContent = false;
      } else if (it.el.getBoundingClientRect().width > 0) prevContent = true;
    }
    this.statusMore.hidden = hidden.size === 0;
  }

  /** "⋯" 메뉴: 숨긴 상태 막대 항목 */
  private statusMoreMenu(): void {
    const r = this.statusMore.getBoundingClientRect();
    const items: MenuItem[] = [];
    const texts: string[] = [];
    for (const it of this.statusItems) {
      const el = it.el;
      if (!el.classList.contains('st-hidden') || el.classList.contains('status-sep')) continue;
      if (el instanceof HTMLButtonElement) {
        if (el.hidden || el.style.display === 'none') continue;
        const title = (el.title || el.getAttribute('aria-label') || '').split(/ \(| · /)[0]!.trim();
        const text = el.classList.contains('icon-btn') ? '' : (el.textContent ?? '').replace(/▾/g, '').trim();
        const label = text ? `${title} ${text}` : title;
        items.push({
          label: `${el.classList.contains('on') ? '✓ ' : '\u2003'}${label}`,
          disabled: el.disabled,
          run: () => el.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left, clientY: r.top })),
        });
      } else if (el.textContent?.trim()) texts.push(el.textContent.trim());
    }
    // 메뉴가 어떻게 닫히든(Esc·Tab·항목 고르기·바깥 누르기·다른 메뉴) onClose로 false
    showMenu(r.left, r.top, [...(texts.length ? [{ heading: texts.join(' · ') }] : []), ...items], {
      opener: this.statusMore,
      onClose: () => this.statusMore.setAttribute('aria-expanded', 'false'),
    });
    // 연 뒤에 true(showMenu가 앞 메뉴를 닫으며 그 onClose를 먼저 부른다)
    this.statusMore.setAttribute('aria-expanded', 'true');
    // 단추 바로 위에 붙인다(메뉴 높이는 손가락 입력에서 더 크다)
    const m = [...document.querySelectorAll<HTMLElement>('.menu')].pop();
    if (m) m.style.top = `${Math.max(4, r.top - m.getBoundingClientRect().height - 4)}px`;
  }

  /** 객체 스냅 메뉴(opener: 「▾」 단추로 열면 그 단추 — 닫으면 초점을 돌려주고, 열림 상태 aria-expanded를 맞춘다(263차)) */
  private snapMenu(x: number, y: number, opener?: HTMLElement): void {
    const app = this.app;
    showMenu(x, y, [
      { heading: '객체 스냅' },
      ...ALL_SNAPS.map((k) => ({
        label: `${app.snapModes.has(k) ? '✓ ' : ' '}${SNAP_NAMES[k]}`,
        run: () => {
          if (app.snapModes.has(k)) app.snapModes.delete(k);
          else app.snapModes.add(k);
          this.refreshStatus();
        },
      })),
      { separator: true },
      { label: '모두 켜기', run: () => (ALL_SNAPS.forEach((k) => app.snapModes.add(k)), this.refreshStatus()) },
      { label: '모두 끄기', run: () => (app.snapModes.clear(), this.refreshStatus()) },
    ], { opener, onClose: () => opener?.setAttribute('aria-expanded', 'false') });
    opener?.setAttribute('aria-expanded', 'true');
  }

  refreshStatus(): void {
    const app = this.app;
    if (!app) return;
    const st = app.active;
    // 켜짐은 보이는 표시(on)와 화면 읽기 상태(aria-pressed)를 함께 맞춘다(405차 — 385차에 보고 둔 (1), WCAG 4.1.2: 전에는 on뿐이라 두 번 눌러도 상태가 가지 않았다)
    const on = (b: HTMLButtonElement | undefined, v: boolean) => {
      b?.classList.toggle('on', v);
      b?.setAttribute('aria-pressed', v ? 'true' : 'false');
    };
    const s = this.statusBtns;
    on(s.osnap, app.osnapOn);
    on(s.ortho, app.orthoOn);
    on(s.grid, app.gridOn);
    on(s.snap, app.snapOn);
    on(s.polar, app.polarOn);
    on(s.otrack, app.otrackOn);
    on(s.dyn, app.dynOn);
    on(s.lw, app.view.lwDisplay);
    on(s.bg, app.view.modelBg === 0xffffff);
    on(s.iso, isoState(st).style === 1);
    const vpm = this.statusBtns.vpmax;
    if (vpm) {
      const label = maximizedLabel(app);
      on(vpm, !!label);
      // 배치나 최대화 중일 때만 보인다
      vpm.style.display = st && (label || !st.isModel || st.msVp) ? '' : 'none';
      vpm.title = label ? `${label} · 누르면 복원 (VPMIN), Ctrl+R 다음 뷰포트` : '뷰포트 최대화 (VPMAX)';
    }
    // 블록·배치 이름은 도면 글(ft — 상태 줄 번역이 옮기지 않는다, 104차)
    this.spaceLabel.textContent = st
      ? st.blockEdit
        ? `블록 편집기: ${ft(st.blockEdit.name)}`
        : st.msVp
          ? `배치: ${ft(st.layoutFor(st.msVp.layout)?.name ?? '')} · 모형 공간(뷰포트)`
          : st.isModel
            ? '모형'
            : `배치: ${ft(st.layoutFor(st.space)?.name ?? '')}`
      : '';
    if (st) {
      const abbr = unitAbbr(st.units.insunits);
      this.unitLabel.textContent = abbr ? `단위: ${abbr}` : '단위 없음';
      this.selLabel.textContent = st.selection.size ? `선택 ${st.selection.size}개` : '';
    } else {
      this.unitLabel.textContent = '';
      this.selLabel.textContent = '';
      this.coords.textContent = '';
    }
    this.annoItems?.refresh();
    this.refreshRibbonState();
    this.scheduleFitStatus();
  }

  setCoords(text: string): void {
    this.coords.textContent = text;
  }

  refreshPalette(selection = false): void {
    this.palette?.refresh(selection);
    this.mobile?.refresh();
  }

  openPalette(tab: string): void {
    this.palette.open(tab);
  }

  /**
   * 진행 덮개. fraction은 막대 몫(0~1), 얼마나 걸릴지 모르면 0보다 작은 수(714차 — 조각이 오가는 모름 꼴, styles.css .bar > .unknown): 전에는 크기 모르는
   * 받기 3%·저장과 비교 50%·글꼴 받기 62%처럼 지어낸 폭에 멈춰 있어 멈춘 앱으로 보였다(STEP 510·NC 519·SKP 504차와 같은 꼴)
   */
  setBusy(text: string | null, fraction = 0, cancel?: () => void): void {
    this.busyCancel = cancel;
    // 바뀐 값만 쓴다(461차 ④ — 워커 진행 알림마다 같은 단계 글로 글 마디를 새로 만들고 같은 숨김·폭을 다시 썼다)
    if (this.busyStop.hidden !== !cancel) this.busyStop.hidden = !cancel;
    if (!text) {
      if (!this.busy.hidden) this.busy.hidden = true;
      if (this.busy.classList.contains('see-through')) this.busy.classList.remove('see-through');
      return;
    }
    const fresh = this.busy.hidden;
    if (fresh) this.busy.hidden = false;
    if (this.busyText.textContent !== text) this.busyText.textContent = text;
    const unknown = fraction < 0;
    if (this.busyBar.classList.contains('unknown') !== unknown) this.busyBar.classList.toggle('unknown', unknown);
    // 모름 꼴은 같은 일에서 채운 폭을 그대로 둔다(동작 줄이기의 멈춘 막대가 뒤로 가지 않게)
    if (unknown && !fresh) return;
    const width = `${Math.round(Math.max(0.03, Math.min(1, fraction)) * 100)}%`;
    if (this.busyBar.style.width !== width) this.busyBar.style.width = width;
  }

  /** 진행 상자 뒤로 그림이 보이게(도면을 여는 동안의 미리 보기). 화면은 여전히 덮어 조작은 막는다 */
  setBusySeeThrough(on: boolean): void {
    this.busy.classList.toggle('see-through', on);
  }

  // -------------------------------------------------------------------------
  // 시작 화면
  // -------------------------------------------------------------------------

  // role=list: 글머리표를 지운 목록(styles.css list-style: none)은 WebKit(Safari·VoiceOver)이 목록 뜻을 뺀다(428차)
  private recentList = h('ul', { class: 'recent', role: 'list', 'aria-labelledby': 'start-recent-title' });
  private recentClear = h('button', { type: 'button', class: 'recent-clear', hidden: true, title: '최근 문서 목록을 모두 지웁니다(원래 파일은 그대로)' }, '모두 지우기');
  private recentSeq = 0;
  /** 시작 화면 위의 열기 실패 안내(닫거나 다른 파일을 열면 사라진다) */
  private startError = h('div', { class: 'start-error', role: 'alert', hidden: true });

  showStart(show: boolean): void {
    this.start.hidden = !show;
    // 좁은 화면의 제목 막대는 도면을 볼 때와 시작 화면의 단추가 다르다(745차 — styles.css .qat)
    this.root.classList.toggle('on-start', show);
    if (show) void this.refreshRecent();
    else this.startError.hidden = true;
  }

  /** 시작 화면에 열기 실패 안내를 남긴다: 파일 이름, 무엇이 문제인지, 무엇을 하면 되는지 */
  /** 안내 상자 이름 줄을 만드는 함수 — 크기를 붙인 이름(열기 중단 「이름 (1.5 KB)」)만: 언어를 바꾸면 relang이 새 언어 꼴로 다시 쓴다(349차) */
  private startErrorName: (() => string) | null = null;

  showOpenError(name: string, info: OpenErrorInfo, size?: number): void {
    this.startErrorName = size === undefined ? null : () => `${name} (${formatBytes(size)})`;
    const close = h('button', { type: 'button', class: 'icon-btn start-error-close', title: '안내 닫기', 'aria-label': '안내 닫기', html: icon('close2') });
    close.addEventListener('click', () => (this.startError.hidden = true));
    this.startError.replaceChildren(
      h('div', { class: 'start-error-body' }, h('strong', { class: 'start-error-name', translate: 'no' }, this.startErrorName?.() ?? name), showText(h('p', { class: 'start-error-msg' }), info.message), h('p', { class: 'start-error-hint' }, info.hint)),
      close,
    );
    // 같은 틱에 명령행 기록(알림 영역)에 같은 소식(이름 — 까닭·할 일)을 적었고 기록이 읽히면 상자는 보이기만 한다(399차 — 356차 알림 꼴:
    // 전에는 기록 두 줄과 이 상자가 같은 소식을 두 번 읽었다. 기록이 숨었거나 없으면 전처럼 바로 읽히는 알림)
    if (loggedNow()) this.startError.removeAttribute('role');
    else this.startError.setAttribute('role', 'alert');
    this.startError.hidden = false;
    // 다른 웹페이지에 넣은 틀에서 부모 페이지에 초점이 있으면(부모가 넘긴 파일을 열지 못함) 굴리지 않는다(414차 — 틀 밖 부모 페이지까지 굴려 사용자가 보던
    // 자리를 빼앗았다). 상자는 보인다. 넣지 않은 화면은 그대로
    if (!isFramed() || document.hasFocus()) this.startError.scrollIntoView?.({ block: 'nearest' });
  }

  private buildStart(): void {
    // 접근 이름은 보이는 글(353차 — WCAG 2.5.3): 전에는 aria-label 「도면 파일 열기」가 보이는 안내 글(기기마다 하나 — 끌어다 놓기·골라 열기)을 덮어 다섯 언어 모두 이름에 없었다
    const drop = h(
      'div',
      { class: 'dropzone', role: 'button', tabindex: 0 },
      iconSpan('folder', 'big'),
      h('strong', { class: 'fine-only' }, 'DXF·DWG 파일을 여기에 끌어다 놓으십시오'),
      h('strong', { class: 'coarse-only' }, 'DXF·DWG 도면을 골라 여십시오'),
      h('span', { class: 'fine-only' }, '또는'),
      h('button', { class: 'btn primary', onclick: (ev: Event) => (ev.stopPropagation(), clickKind(ev) === 'first' && this.pickFiles()) }, iconSpan('open'), '파일 열기'),
      // 파일 주소(GitHub·포럼 첨부 등 공개 파일)로 열기 — 놓기 칸 안이라 누름·Enter가 칸의 고르기 창으로 번지지 않게 막는다(다른 키·단축키는 그대로)
      h(
        'button',
        {
          type: 'button',
          class: 'btn start-url',
          onclick: (ev: Event) => (ev.stopPropagation(), clickKind(ev) === 'first' && void this.askUrl()),
          onkeydown: (ev: Event) => void ((ev as KeyboardEvent).key === 'Enter' && ev.stopPropagation()),
        },
        iconSpan('link'),
        '주소로 열기',
      ),
    );
    // 고르기 창·새 도면은 두 번 눌러도 한 번(405차 — clickKind; 새 도면은 엔진을 기다리는 동안 둘째 누름이 도면 하나를 더 만들었다)
    drop.addEventListener('click', (ev) => clickKind(ev) === 'first' && this.pickFiles());
    drop.addEventListener('keydown', (ev) => {
      // 누르고 있는 Enter는 처음 누름만 고르기 창을 연다(384차)
      if ((ev as KeyboardEvent).key === 'Enter' && !(ev as KeyboardEvent).repeat) this.pickFiles();
    });
    const sample = h('button', { class: 'btn', onclick: () => void this.openSample() }, iconSpan('sample'), '예제 도면 열기');
    const newDrawing = h(
      'div',
      { class: 'start-new' },
      h('button', { class: 'btn primary', onclick: (ev: Event) => void (clickKind(ev) === 'first' && this.app.run('NEW', 'metric')) }, iconSpan('new'), '새 도면 (mm)'),
      h('button', { class: 'btn', title: 'acad 서식(영국식, 인치)', onclick: (ev: Event) => void (clickKind(ev) === 'first' && this.app.run('NEW', 'imperial')) }, '인치'),
    );
    this.start.append(
      h(
        'div',
        { class: 'start-inner' },
        h('h1', {}, 'OpenCAD 무료 DWG·DXF 캐드'),
        this.startError,
        // 소개와 지원 범위는 화면마다 둘: 편집 화면·데스크톱(그리기·편집·저장)과 휴대폰 보기 모드(보기·치수 확인). CSS가 #app.view-mode로 고른다
        h('p', { class: 'lead edit-copy' }, 'DWG·DXF 도면을 열거나 새로 만들어 그리고, 고치고, 저장하는 무료 2D 웹 캐드입니다. 설치나 회원가입 없이 브라우저에서 바로 사용하며, 도면 파일은 서버로 보내지 않고 이 컴퓨터에서 처리합니다.'),
        h('p', { class: 'lead view-copy' }, '휴대폰에서 DWG·DXF 도면을 열어 보고 치수를 확인하는 무료 2D 웹 캐드입니다. 설치나 회원가입 없이 브라우저에서 바로 쓰며, 도면 파일은 서버로 보내지 않고 이 기기에서 처리합니다.'),
        h(
          'div',
          { class: 'start-grid' },
          drop,
          h(
            'div',
            { class: 'start-side' },
            // 휴대폰 보기 모드에서는 새 도면(그리기)을 숨겨 예제 도면이 먼저 보이게 한다
            h('div', { class: 'card start-new-card' }, h('h3', {}, '새로 그리기'), h('div', { style: 'margin-bottom:8px;color:var(--text-dim)' }, '빈 도면을 만들어 바로 그리기를 시작합니다(Ctrl+N).'), newDrawing),
            h(
              'div',
              { class: 'card recent-card' },
              h('div', { class: 'recent-head' }, h('h3', { id: 'start-recent-title' }, '최근 문서'), this.recentClear),
              this.recentList,
              h('p', { class: 'recent-note' }, '최근 문서는 이 기기의 이 브라우저에만 저장하며 서버로 보내지 않습니다.'),
              // 앱은 persist()를 부르지 않아(Firefox 권한 물음 — 2.2.4) 브라우저가 이 사이트 자료를 지울 수 있다: 지워지면 목록이 「아직 연 문서가 없습니다.」만이라
              // 까닭을 몰랐다(443차 — WCAG 2.2.6, NC 321차와 같은 원문). 목록이 비어도 차도 보인다
              h('p', { class: 'recent-note' }, '브라우저가 사이트 자료를 지우면 사라집니다(비공개 창을 닫을 때, Safari에서 7일 동안 열지 않을 때).'),
            ),
            h('div', { class: 'card' }, h('h3', {}, '처음이라면'), h('div', { style: 'margin-bottom:8px;color:var(--text-dim)' }, '예제 도면으로 기능을 둘러볼 수 있습니다.'), sample),
            h(
              'div',
              { class: 'card edit-copy' },
              h('h3', {}, '지원 범위'),
              h('ul', {}, h('li', {}, 'DXF R12~R2018(ASCII·이진) 열기·저장'), h('li', {}, 'DWG R2.6~R2018 열기, R2000~R2018 저장'), h('li', {}, '그리기·수정·그립, 치수·해치·문자·표, 블록·도면층·배치 편집'), h('li', {}, '측정, 객체 스냅, PNG·SVG·PDF 출력')),
            ),
            h(
              'div',
              { class: 'card view-copy' },
              h('h3', {}, '휴대폰에서 할 수 있는 것'),
              h(
                'ul',
                {},
                h('li', {}, 'DWG R2.6~R2018, DXF R12~R2018(ASCII·이진) 도면 열기'),
                h('li', {}, '전체 보기, 한 손가락으로 이동, 두 손가락으로 확대·축소'),
                h('li', {}, '거리·반지름·각도·면적 재기(길게 누르면 정밀 조준)'),
                h('li', {}, '객체를 눌러 길이·반지름·치수 값 보기, 도면층 켜고 끄기, 치수 목록'),
                h('li', {}, '그리기·고치기·저장은 제목 막대의 연필 단추(편집 화면)나 컴퓨터에서'),
              ),
            ),
          ),
        ),
        h(
          'div',
          { class: 'start-foot', html: '오픈소스 OpenCAD 프로젝트의 DWG·DXF 2D 캐드입니다(MIT). SKP·STEP·NC는 OpenCAD의 다른 도구로 엽니다. · <a href="https://gyutae-kim.github.io/opencad">OpenCAD 도구 목록</a> · <a href="https://gyutae-kim.github.io/">김규태 포트폴리오</a> · <a href="https://github.com/GyuTae-Kim/opencad-dwgdxf" target="_blank" rel="noopener">GitHub</a>' },
        ),
      ),
    );
    if (this.guide) this.start.querySelector('.start-inner')!.append(this.guide);
    // 끝 줄 OpenCAD 도구 목록·포트폴리오와 안내 링크도 설치 앱 창에서는 새 창으로(421차)
    linksOutOfAppWindow(this.start);
    void this.showWeChatNotice();
    this.recentClear.addEventListener('click', () => {
      // 다 지우면 이 단추가 숨는다 — 초점을 「아직 연 문서가 없습니다」 줄로(289차, 아래 줄 ✕의 마지막 줄 꼴 — 초점이 문서로 빠지지 않게)
      const held = document.activeElement;
      // 지운 기록을 사본으로 받아 「되돌리기」 알림(425차 — 잘못 누른 한 번에 목록이 말없이 사라졌다; 크기 합이 한 파일 최대를 넘으면 사본 없이 지금처럼)
      void this.recent.clear(true).then(async (gone) => {
        await this.refreshRecent();
        refocusStuck(held, [this.recentClear], [this.recentList.querySelector<HTMLElement>('.recent-empty')]);
        this.offerUndo(gone, `최근 문서 ${gone?.length}개를 모두 지웠습니다.`);
      });
    });
    // 화면 언어 꼴 수·날짜(날짜 표기 10월 27일 ↔ Oct 27·파일 크기 1.5 KB ↔ 1,5 KB)를 넣은 칸을 새 언어로(349차 — relang)
    this.root.addEventListener('languagechange', () => this.relang());
  }

  /**
   * 화면 언어를 바꾼 뒤(languagechange — 349차): 화면 언어 꼴 수·날짜를 넣은 칸 가운데 떠 있는 채 언어를 바꿀 수 있는 것을 새 꼴로 다시 그린다.
   * 번역층은 글 마디·속성을 원문으로 다시 옮기지만 틀 {0}에 넣은 수(파일 크기 「1.5 KB」 ↔ 독일어 「1,5 KB」 — 348차 decimalText)는 넣은 때 꼴 그대로라서:
   * 시작 화면 최근 문서 목록(날짜 표기도)·파일 탭 풀이 글·시작 화면 안내 상자의 이름 줄(열기 중단 「이름 (크기)」 — 번역하지 않는 칸)·떠 있는 알림(큰 파일·열기 중단).
   * 대화 상자(도면 정보·DWGPROPS·도면 비교 정보)는 뒤 막이 머리줄의 언어 메뉴를 덮어 열린 동안 바꿀 수 없고, 명령행 기록 줄(TIME·ETRANSMIT·WMFOUT 결과)은 찍은 때 글 그대로(339차)
   */
  private relang(): void {
    void this.refreshRecent();
    // 위챗 알림 띠는 site-kit 글이라 번역층이 옮기지 않는다 — 그 언어로 다시 만든다(닫았으면 다시 띄우지 않음)
    void this.showWeChatNotice();
    // 앱을 붙이기 전(attach)에는 탭이 없다. 리본 접기·상태 막대 숨김은 새 언어 글의 폭으로 다시 잰다(743차)
    if (this.app) {
      this.refreshTabs();
      this.buildRibbon();
      this.scheduleFitStatus();
    }
    const name = this.startError.querySelector('.start-error-name');
    if (name && this.startErrorName) name.textContent = this.startErrorName();
    relangToasts();
  }

  /** 시작 화면의 위챗 알림 띠(있으면)와 차례 번호(언어를 거듭 바꿔도 마지막 것만 — 늦게 받은 모듈이 앞 띠를 남기지 않게) */
  private weChatBar: HTMLElement | null = null;
  private weChatSeq = 0;

  /**
   * 위챗(MicroMessenger) 안 브라우저면 시작 화면 맨 위에 「저장·내보내기는 브라우저에서 열어야 한다」 띠(opencad-site-kit/wechat — 위챗으로 받은 파일 여는 법 쪽 링크,
   * 닫으면 그 탭에서는 다시 띄우지 않음). 위챗일 때만 모듈을 나눠 받고(첫 화면 크기), 다른 웹페이지에 넣은 화면(iframe)에서는 띄우지 않는다.
   * 띠 글은 지금 화면 언어 — 번역층이 다시 옮기지 않게 translate="no"(사전 밖 site-kit 글)
   */
  private async showWeChatNotice(): Promise<void> {
    if (!/MicroMessenger/i.test(navigator.userAgent) || isFramed()) return;
    const seq = ++this.weChatSeq;
    const { weChatNotice } = await import('opencad-site-kit/wechat');
    if (seq !== this.weChatSeq) return;
    const bar = weChatNotice({ lang: currentLanguage(location.href) as WeChatLanguage });
    this.weChatBar?.remove();
    this.weChatBar = bar;
    if (!bar) return;
    bar.setAttribute('translate', 'no');
    this.start.querySelector('.start-inner')?.prepend(bar);
  }

  private async refreshRecent(): Promise<void> {
    const seq = ++this.recentSeq;
    const list = await this.recent.list().catch(() => []);
    if (seq !== this.recentSeq) return;
    this.recentClear.hidden = !list.length;
    const now = Date.now();
    // 날이 바뀌면 때 글을 다시 쓰는 시계(484차) — 새로 그릴 때마다 다시 건다(빈 목록은 걸지 않음)
    this.recentDayTurn(list, now);
    if (!list.length) {
      // 마지막 줄 ✕·「모두 지우기」 뒤 초점을 받는 줄(289차 — tabindex -1: 코드로만 받고 Tab 차례에는 들지 않는다. 전에는 li라 focus()가 듣지 않아 문서로 빠졌다)
      this.recentList.replaceChildren(h('li', { class: 'recent-empty', tabindex: -1 }, '아직 연 문서가 없습니다.'));
      return;
    }
    this.recentList.replaceChildren(
      ...list.map((r, i) => {
        // 파일 이름과 날짜(지금 화면 언어로 적는다 — datetext.ts)는 번역하지 않는다
        const open = h('button', { type: 'button', class: 'recent-open' }, h('span', { class: 'recent-name', translate: 'no' }, r.name), h('small', { translate: 'no', id: `recent-meta-${i}` }, `${formatBytes(r.size)} · ${recentTimeLabel(r.time, now)}`));
        open.addEventListener('click', (ev) => void (clickKind(ev) !== 'stray' && this.openRecent(r.id)));
        // 열쇠가 이름·크기라 같은 이름 다른 크기 줄이 둘일 수 있다(424차 — 「최근 문서에서 지우기: 이름」이 둘): 그 줄의 크기·때 글을 설명으로
        const del = h('button', { type: 'button', class: 'icon-btn recent-del', title: '목록에서 지우기', 'aria-label': `최근 문서에서 지우기: ${ft(r.name)}`, 'aria-describedby': `recent-meta-${i}`, html: icon('close2') });
        del.addEventListener('click', (ev) => {
          // 한 번만(405차 — 두 번 누르면 둘째 누름이 지운 줄 뒤로 당겨진 다음 줄 ✕에 닿아 그 줄까지 지웠다)
          if (clickKind(ev) !== 'first') return;
          // 지운 줄의 다음 줄(없으면 앞 줄)로 키보드 초점을 옮긴다 — ✕에 있던 초점이 줄과 함께 빠졌을 때만(439차 — WCAG 2.2.4: 저장소 지우기가 끝나면 늘 옮겨,
          // 그사이 옮긴 초점·마우스로 눌러 ✕가 초점을 받지 않는 브라우저의 다른 칸 초점을 빼앗았다. 「모두 지우기」와 같은 refocusStuck 꼴)
          const held = document.activeElement;
          const row = del.closest('li');
          const next = (row?.nextElementSibling ?? row?.previousElementSibling)?.querySelector<HTMLElement>('.recent-open');
          void this.recent.remove(r.id, true).then(async (gone) => {
            await this.refreshRecent();
            const again = next && [...this.recentList.querySelectorAll<HTMLElement>('.recent-open')].find((b) => b.textContent === next.textContent);
            refocusStuck(held, [del], [again, this.recentList.querySelector<HTMLElement>('.recent-open, .recent-empty')]);
            this.offerUndo(gone, `최근 문서에서 지웠습니다: ${ft(r.name)}`);
          });
        });
        return h('li', { class: 'recent-row' }, open, del);
      }),
    );
  }

  /** 시작 화면 최근 문서 때 글을 날이 바뀔 때 다시 쓰는 시계(484차) */
  private recentDay = 0;

  /**
   * 보이는 최근 문서 줄의 때 글을 다음 자정(이 기기 시각)에 그 자리에서 다시 쓴다(484차 — ROADMAP 483차 보고 (1)·394차 (1)의 「켜 둔 채로」 몫: 전에는 탭을
   * 숨기지 않고 켜 둔 채 자정을 넘기면 어제 연 파일이 날짜 없이 「오후 3:00」(같은 날 꼴)으로, 해를 넘기면 연도 없이 남았다 — 시작 화면을 열 때·탭에 돌아올 때만
   * 다시 읽었다). 줄을 새로 만들지 않아 줄에 있던 키보드 초점은 그대로. 시작 화면이 숨었으면 쓰지 않고 다시 걸지 않는다(열 때 다시 읽고 건다).
   * 잠든 동안 시계가 멈추는 브라우저는 깨어 탭이 다시 보일 때(483차) 맞춘다
   */
  private recentDayTurn(list: readonly { size: number; time: number }[], now: number): void {
    clearTimeout(this.recentDay);
    if (!list.length) return;
    const d = new Date(now);
    // 다음 날 0시(일광 절약 시간이 바뀌는 날도 Date가 맞춘다) 뒤 1초 — 시계가 조금 이르게 울려도 날이 바뀐 뒤
    const wait = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() - now + 1000;
    this.recentDay = window.setTimeout(() => {
      if (this.start.hidden) return;
      const t = Date.now();
      list.forEach((r, i) => {
        const meta = this.recentList.querySelector(`#recent-meta-${i}`);
        if (meta) meta.textContent = `${formatBytes(r.size)} · ${recentTimeLabel(r.time, t)}`;
      });
      this.recentDayTurn(list, t);
    }, wait);
  }

  /**
   * 지운 최근 문서의 「되돌리기」 알림(425차). 사본이 없으면(크기 합이 한 파일 최대를 넘어 읽지 않음·저장소를 못 씀) 알리지 않는다. 되돌리면 지운 기록을
   * 그대로 되살려(때·차례 그대로) 다시 그리고, 알림 단추와 함께 초점이 빠졌으면 되살린 첫 줄로
   */
  private offerUndo(gone: RecentRecord[], text: string): void {
    if (!gone?.length) return;
    undoToast(text, () =>
      void this.recent.restore(gone).then(async () => {
        await this.refreshRecent();
        const now = document.activeElement;
        if (now && now !== document.body && now.isConnected) return;
        // 이름 마디 글은 짝 맞춤 글자가 붙을 수 있어(450차 ui/dom.ts h() — 짝 없는 PDI·닫지 않은 가둠이 든 이름) 표시를 뺀 글로 견준다(451차 — 전에는 그 이름의 줄을 찾지 못해 초점이 문서로)
        const want = unmark(gone[0]!.name);
        [...this.recentList.querySelectorAll<HTMLElement>('.recent-open')].find((b) => unmark(b.firstElementChild?.textContent ?? '') === want)?.focus();
      }),
    );
  }

  /**
   * 최근 문서 다시 열기(공유 받기·?recent=도 이것으로). 파일이 없으면 목록에서 지우고, 잠깐 못 읽었으면 남겨 다시 누를 수 있게 한다.
   * dropOnFail이면(공유로 받은 파일) 열지 못한 파일을 목록에 남기지 않는다
   */
  openRecent(id: string, dropOnFail = false): Promise<boolean> {
    // 같은 줄을 여는 동안 또 누르면(두 번 누르기·Enter 되풀이 — 저장소 읽기는 여는 중 상자 앞이다) 새로 열지 않고 그 열기를 함께 기다린다(372차 — 같은 도면 탭 둘)
    const jobs = (this.recentJobs ??= new Map());
    let job = jobs.get(id);
    if (!job) {
      job = this.readRecent(id, dropOnFail).finally(() => jobs.delete(id));
      jobs.set(id, job);
    }
    return job;
  }

  /** 여는 중인 최근 문서(id마다 — 372차) */
  private recentJobs: Map<string, Promise<boolean>> | undefined;

  private async readRecent(id: string, dropOnFail: boolean): Promise<boolean> {
    const got = await this.recent.read(id);
    if (got.kind === 'missing') {
      toast('저장해 둔 파일을 찾지 못해 목록에서 지웠습니다.', 'warn');
      await this.recent.remove(id);
      void this.refreshRecent();
      return false;
    }
    if (got.kind === 'error') {
      toast('저장해 둔 파일을 지금 읽지 못했습니다. 잠시 뒤 다시 눌러 보십시오.', 'warn');
      return false;
    }
    const attempt = beginOpen('local', got.name.split('.').pop() ?? 'other');
    let data: ArrayBuffer;
    if (got.kind === 'file') {
      // 공유 받은 큰 파일(733차 — 최근 문서 한 파일 최대보다 커서 서비스 워커가 받은 파일 그대로 담음; 전에는 60MB보다 크면 받지 않았다): 파일 고르기(openFiles)와
      // 같게 아주 큰 파일은 미리 알리고 바이트를 읽지 못하면 메모리 탓으로 알린다. 최근 문서는 60MB까지만 남기므로(RecentStore.add — 파일 고르기도 남기지 않는다)
      // 읽은 뒤 기록을 지운다 — 여는 동안 탭이 꺼져도 큰 기록이 남지 않게 열기 전에
      if (got.size > BIG_FILE_BYTES) bigFileNote(got);
      try {
        data = await got.file.arrayBuffer();
      } catch (e) {
        attempt.error('read_error');
        const gone = e instanceof DOMException && e.name === 'NotFoundError';
        this.app.reportOpenError(got.name, openErrorInfo(got.size > BIG_FILE_BYTES && !gone ? 'memory' : 'read'));
        await this.recent.remove(id);
        void this.refreshRecent();
        return false;
      }
      await this.recent.remove(id);
    } else data = got.data;
    const st = await this.app.openFile(got.name, data, 'local', attempt);
    if (!st && dropOnFail) await this.recent.remove(id);
    void this.refreshRecent();
    return !!st;
  }

  /** 받는 중인 예제 도면 열기(372차) */
  private sampleJob: Promise<void> | null = null;

  /** 예제 도면을 받아 연다. 받는 동안 또 부르면(두 번 누르기·Enter 되풀이 — 받기는 여는 중 상자 앞이라 막이 없다) 새로 받지 않고 그 열기를 함께 기다린다(372차 — 같은 예제 탭 둘) */
  openSample(): Promise<void> {
    if (!this.sampleJob) {
      const job = this.fetchSample().finally(() => {
        if (this.sampleJob === job) this.sampleJob = null;
      });
      this.sampleJob = job;
    }
    return this.sampleJob;
  }

  private async fetchSample(): Promise<void> {
    const attempt = beginOpen('sample', 'dxf');
    try {
      const url = new URL('samples/opencad-sample.dxf', document.baseURI);
      const r = await fetch(url);
      if (!r.ok) throw new Error(String(r.status));
      // 같은 사이트 예제도 주소로 연 파일이다 — 「링크 복사」가 ?open=<예제 주소> 링크를 만든다(692차: 탭을 열기 전에 적게 openFile에 넘김)
      await this.app.openFile('opencad-sample.dxf', await r.arrayBuffer(), 'sample', attempt, 0, url.href);
    } catch {
      attempt.error('fetch_error');
      this.app.reportFetchError('예제 도면을 받지 못했습니다.');
    }
  }

  /**
   * 시작 주소의 ?open=(남이 보낸 「이 파일 보기」 링크): 다른 사이트 파일이면 받기 전에 확인 창(사이트 이름·받을 주소 — 「열기」를 고른 뒤에만 받는다).
   * 취소하면 시작 화면 그대로 두고 주소에서 ?open=만 뺀다(새로 고침에 다시 묻지 않게 — 다른 인자·조각은 그대로). 같은 사이트·받지 않는 주소는 openUrl 그대로
   */
  async openStartUrl(raw: string): Promise<void> {
    const target = resolveOpenUrl(raw, document.baseURI);
    if (target.ok && target.crossOrigin && !(await confirmCrossOrigin(target))) {
      history.replaceState(history.state, '', withoutOpenQuery(location.href));
      return;
    }
    await this.openUrl(raw);
  }

  /** 「주소로 열기」 상자를 띄우고 받는 일(하나만 — 아래 askUrl) */
  private urlJob: Promise<void> | null = null;

  /**
   * 시작 화면 「주소로 열기」: 주소를 넣는 상자 — 사용자가 넣은 주소라 다른 사이트 확인 창 없이 받는다(까닭 글은 시작 주소와 같다).
   * 상자·받기가 진행 중이면 새로 띄우지 않고 그 일을 함께 기다린다(372차 예제 받기 꼴): 칸에서 Enter로 확인하면 keydown이 상자를 닫아 초점이 이 단추로
   * 돌아오고, 같은 Enter의 keypress가 이 단추를 눌러 상자가 다시 떴다(브라우저 확인)
   */
  askUrl(): Promise<void> {
    if (!this.urlJob) {
      const job = (async () => {
        const raw = await askOpenUrl(document.baseURI);
        if (raw) await this.openUrl(raw);
      })().finally(() => {
        if (this.urlJob === job) this.urlJob = null;
      });
      this.urlJob = job;
    }
    return this.urlJob;
  }

  /**
   * 주소의 도면을 받아 연다(시작 주소 ?open=·시작 화면 「주소로 열기」). 주소 규칙은 opencad-site-kit/open-url: 같은 사이트는 전처럼, 다른 사이트는 https만
   * (GitHub 파일 쪽 주소는 원본 파일 주소로) 쿠키·보낸 쪽 주소 없이 받고, 넘겨진 끝 주소도 같은 규칙으로 본다. 받지 못하면 그 까닭을 알림과 명령행 기록에(281차).
   * 받는 동안은 진행 상자(받은 몫 막대)와 「취소」(413차 — 취소는 알리지 않는다).
   * 망·도중 끊김·메모리 실패는 브라우저 영어 원문(「Failed to fetch」·「Load failed」…) 대신 주소의 호스트와 있는 안내 글 한 줄(413차). 다른 사이트가 응답 없이
   * 실패하면(CORS 막힘과 연결 끊김을 가를 수 없다) 그 사이트 이름과 내려받아 직접 열라는 글, 알림에 「원래 주소 열기」(새 창).
   * 받은 도면에는 받은 주소를 적어 둔다(「링크 복사」). 시작 주소의 다른 사이트 확인은 openStartUrl
   */
  async openUrl(openUrl: string): Promise<void> {
    const target = resolveOpenUrl(openUrl, document.baseURI);
    // 빈 주소는 받기를 시작하지 않는다(?open 없이 연 것과 같다 — 전에는 빈칸만인 ?open=%20이 앱 쪽을 받아 「DXF나 DWG 파일이 아닙니다」)
    if (!target.ok && target.reason === 'empty') return;
    const attempt = beginOpen('url', openUrl.split(/[?#]/)[0]!.split('.').pop() ?? 'other');
    const ui = this.app.ui;
    const stop = new AbortController();
    const cancel = () => stop.abort();
    // 까닭(받기 전 거름·넘겨진 끝 주소·상태)이 없으면 망 실패 — 호스트와 안내 줄
    let why = target.ok || target.reason === 'empty' ? '' : OPEN_URL_REFUSALS[target.reason];
    let host = '';
    // 응답이 왔는가(다른 사이트가 응답 없이 실패한 것과 몸을 받다 끊긴 것을 가른다)
    let answered = false;
    try {
      if (!target.ok) throw 0;
      host = target.host;
      const u = new URL(target.url);
      // 받기 전 진행 글은 주소 끝 이름 — 빈 경로 끝에 확장자를 지어내지 않는다(463차 — 「drawing.dxf」는 DWG 내용이면 확장자 참고가 거짓이었다)
      const first = urlName(u);
      let name = first || 'drawing';
      let label = `${ft(name)} 여는 중…`;
      ui.setBusy(label, -1, cancel);
      const r = await fetch(target.url, { signal: stop.signal, ...openUrlInit(target) });
      answered = true;
      // 넘겨진 끝 주소: 같은 사이트에서 시작했으면 같은 사이트만(확인 없이 다른 사이트로 새지 않게), 다른 사이트에서 시작했으면 https만
      const end = r.url ?? '';
      if (!openUrlFinalAllowed(end, target, location.href)) why = /^https:/i.test(end) ? OPEN_URL_MOVED : OPEN_URL_REFUSALS.insecure;
      // 200~203만 온 파일이다 — 206 부분 몸·204·205 빈 몸은 상태 그대로(463차 — 전에는 206 부분 몸을 다 받은 도면으로 열었다)
      else if (!r.ok || r.status > 203) why = `HTTP ${r.status}`;
      if (why) throw 0;
      // 이름: 서버가 준 이름 > 주소 끝·되돌린 뒤 최종 주소 끝 가운데 DWG·DXF 확장자가 있는 쪽(처음 주소 먼저) > 주소 끝 > 최종 주소 끝(463차 — 전에는 주소 끝만)
      const last = r.redirected && r.url ? urlName(new URL(r.url)) : '';
      name = serverName(r.headers?.get('content-disposition')) || [first, last].find((n) => /\.(dwg|dxf)$/i.test(n)) || first || last || 'drawing';
      label = `${ft(name)} 여는 중…`;
      // 받은 몫만 몸 흐름에 끼워 세고 모으기는 브라우저에 맡긴다(리드 검토 — 조각을 모아 다시 잇던 것은 큰 도면에서 메모리를 두 벌 썼다; 전과 같은 한 벌 꼴).
      // 막대는 길이를 모르면 모름 꼴, gzip으로 온 글 파일은 content-length가 압축 크기라 그보다 더 받으면 모름 꼴(714차 — 전에는 다 받은 폭에 멈췄다).
      // 크기로 거절하거나 자르지 않는다
      const total = Number(r.headers?.get('content-length')) || 0;
      // 아주 큰 파일은 파일 고르기·공유 받기처럼 미리 알린다(734차 — 같은 파일은 여는 길마다 같은 알림; 전에는 받는 진행 막대만).
      // 받는 크기를 알면 받기 전에, gzip으로 온 글 파일처럼 받은 뒤에야 알면 열기 전에 한 번
      const noted = total > BIG_FILE_BYTES;
      if (noted) bigFileNote({ size: total });
      let got = 0;
      const data =
        r.body && typeof TransformStream === 'function'
          ? await new Response(
              r.body.pipeThrough(
                new TransformStream<Uint8Array, Uint8Array>({
                  transform(chunk, c) {
                    got += chunk.byteLength;
                    ui.setBusy(label, total && got <= total ? (got / total) * URL_SHARE : -1, cancel);
                    c.enqueue(chunk);
                  },
                }),
              ),
            ).arrayBuffer()
          : await r.arrayBuffer();
      if (!noted && data.byteLength > BIG_FILE_BYTES) bigFileNote({ size: data.byteLength });
      // 받은 주소는 탭을 열기 전에 적는다(692차 — 주소 줄 맞추기가 이 도면을 링크 도면으로 셈)
      await this.app.openFile(name, data, 'url', attempt, URL_SHARE, target.url);
    } catch (e) {
      attempt.error('fetch_error');
      ui.setBusy(null);
      if (stop.signal.aborted) return;
      if (!why && !answered && target.ok && target.crossOrigin && e instanceof TypeError) {
        // 원래 주소: 넣은 주소 그대로(GitHub 파일 쪽이면 그 쪽 — 내려받기 단추가 있다)
        const source = new URL(openUrl.trim(), document.baseURI).href;
        this.app.reportFetchError(crossOriginFailure(host), 0, undefined, { label: '원래 주소 열기', run: () => openOriginal(source) });
        return;
      }
      this.app.reportFetchError(`파일을 받지 못했습니다: ${why || host}`, 7000, why ? undefined : isMemoryFailure(e) ? MEMORY_TEXT : CHUNK_TEXT);
    }
  }

  showInfo(): void {
    const st = this.app.active;
    if (!st) return;
    const d = st.doc;
    const counts = new Map<string, number>();
    for (const e of d.entityIndex.values()) counts.set(e.type, (counts.get(e.type) ?? 0) + 1);
    const rows = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    // 이름-값 줄 = 이름 칸 term·값 칸 definition(값 칸 이름 = 이름 칸), 「객체 종류」 표 이름 = 그 제목(428차 — WCAG 1.3.1: 전에는 눈으로만 짝·표 이름)
    let n = 0;
    const pair = (k: string, v: string) => h('div', { class: 'form-row' }, h('span', { role: 'term', id: `info-k${++n}` }, k), h('b', { role: 'definition', 'aria-labelledby': `info-k${n}` }, v));
    dialog(
      '도면 정보',
      h(
        'div',
        {},
        pair('파일', `${ft(st.name)} (${formatBytes(st.size)})`),
        pair('형식', `${d.format.toUpperCase()} ${d.version}${d.binary ? ' 이진' : ''}`),
        pair('코드 페이지', d.codepage),
        pair('도면층·블록', `${d.layers.size}개 · ${[...d.blocks.values()].filter((b) => !b.name.startsWith('*')).length}개`),
        pair('배치', `${d.layouts.length - 1}개`),
        pair('읽기 시간', `${Math.round(st.readMs)} ms`),
        h('h4', { style: 'margin:12px 0 6px', id: 'info-kinds' }, '객체 종류'),
        h('table', { class: 'grid', 'aria-labelledby': 'info-kinds' }, h('tbody', {}, ...rows.map(([t, c]) => h('tr', {}, h('td', {}, t), h('td', { style: 'text-align:right' }, String(c)))))),
        st.warnings.length ? h('h4', { style: 'margin:12px 0 6px' }, '참고') : null,
        // 「· {0}」 열쇠가 없어 줄이 통째로 한국어였다(317차) — 경고 글을 먼저 화면 언어로(MATCHPROP 꼴, 한국어는 그대로)
        ...st.warnings.map((w) => h('div', { style: 'color:var(--text-dim)' }, `· ${uiText(w.message)}${w.count ? ` (${w.count})` : ''}`)),
      ),
    );
  }
}
