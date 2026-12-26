import type { EditorActions } from './app/startup';
import { App } from './app/app';
import { registerCommands } from './app/commands';
import { registerDrawCommands } from './app/draw';
import { registerBlockCommands } from './app/blocks';
import { registerEditCommands } from './app/editcmds';
import { registerTableCommands } from './app/tables';
import { registerPlotCommands } from './app/plot';
import { registerModifyCommands } from './app/modify';
import { registerGripMenu } from './app/gripmenu';
import { registerSaveCommands } from './app/save';
import { registerAnnotateCommands } from './app/annotate';
import { registerDimCommands } from './app/dimcmds';
import { registerHatchCommands } from './app/hatchcmd';
import { registerLayoutCommands } from './app/layoutcmds';
import { noteMissingShx, registerShxCommands, restoreShxFonts } from './app/shxfonts';
import { noteMissingRefs, registerRefCommands } from './app/refs';
import { registerIsolateCommands } from './app/isolate';
import { registerViewportCommands } from './app/vpcmds';
import { registerViewCommands } from './app/viewcmds';
import { registerDraftingCommands } from './app/drafting';
import { registerUcsCommands } from './app/ucs';
import { registerLayerToolCommands } from './app/laytools';
import { registerPropCommands } from './app/propcmds';
import { registerDimStyleCommands } from './app/dimstyle';
import { registerUtil2Commands } from './app/util2';
import { registerModify2Commands } from './app/modify2';
import { registerAnnot2Commands } from './app/annot2';
import { registerDimAssocCommands } from './app/dimassoc';
import { registerDimInspectCommands } from './app/diminspect';
import { registerDynBlockCommands } from './app/dynblock';
import { noteForeignConstraints, registerConstraintCommands } from './app/constraints';
import { drawConstraintOverlay } from './app/constraints-draw';
import { registerAnnoScaleCommands } from './app/annoscale';
import { registerHelixCommands } from './app/helix';
import { registerCompareCommands } from './app/compare';
import { registerSketchCommands } from './app/sketch';
import { registerCountCommands } from './app/count';
import { registerImageClipCommands } from './app/imageclip';
import { registerExportCommands } from './app/exportcmd';
import { registerLayerTools2Commands } from './app/layertools2';
import { registerCmds2Commands } from './app/cmds2';
import { registerTextToolCommands } from './app/textools';
import { registerRefEditCommands } from './app/refedit';
import { registerTransmitCommands } from './app/transmit';
import { registerBatchCommands } from './app/batch';
import { registerTableEditCommands } from './app/tablecmds';
import { registerTableCellSelection } from './app/tablecell';
import { fieldDisplay, onFieldDisplayChange, registerFieldCommands } from './app/fieldcmds';
import { displayFlags } from './render/styles';
import { registerMLineCommands } from './app/mlinecmds';
import { registerVportCommands } from './app/vports';
import { registerAutosaveCommands } from './app/autosave';
import { registerHyperlinkCommands } from './app/hyperlink';
import { registerHatchEditCommands } from './app/hatchedit';
import { registerDataExtractCommands } from './app/dataextract';
import { registerSelectionCyclingCommands } from './app/selcycle';
import { registerXclipCommands } from './app/xclip';
import { registerThemeCommands } from './app/theme';
import { registerExportLayoutCommands } from './app/exportlayout';
import { registerPdfImportCommands } from './app/pdfimport';
import { registerLayerStateCommands } from './app/layerstate';
import { registerExpressCommands } from './app/express';
import { registerViewToolCommands } from './app/viewtools';
import { registerAssocArrayCommands } from './app/assocarray';
import { registerLayerFilterCommands } from './app/layerfilter';
import { registerDashCommands } from './app/dashcmds';
import { registerEditCmds2 } from './app/editcmds2';
import { registerFileCommands } from './app/filecmds';
import { registerBlkCommands } from './app/blkcmds';
import { registerLispCommands } from './app/lisp';
import { registerManageCommands } from './app/manage';
import { handleLaunchQuery, installPwa } from './app/pwa-app';
import { Shell } from './app/ui/shell';
import { dialog, h, inAppWindow, showText, toast } from './app/ui/dom';
import { errText } from './app/filetext';
import { openErrorInfo } from './app/openerror';
import { takeInterruptedOpens } from './app/openmarker';
import { installViewLinks } from './app/viewlink-app';
import { installFileGuard } from './app/fileguard';
import { startTryCommand } from './app/trycmd';
import { baseName, download, exportRaster, exportSvg } from './app/export';

export function startEditor(root: HTMLElement): EditorActions {
  const shell = new Shell(root);
  let app: App;
  try {
    app = new App(shell.drawingHost);
  } catch (e) {
    root.innerHTML = '';
    root.append(
      h(
        'div',
        { style: 'padding:40px;max-width:640px;margin:auto;line-height:1.7' },
        h('h2', {}, '이 브라우저에서는 OpenCAD를 실행할 수 없습니다'),
        // 뜻밖의 영어 예외 글은 lang="en" 마디로(447차 — WCAG 3.1.2; 예상한 실패 글은 한국어 원문 그대로)
        showText(h('p'), errText(e)),
        h('p', {}, '최신 Chrome, Edge, Firefox, Safari에서 열어 주십시오. 하드웨어 가속(WebGL2)이 꺼져 있으면 켜 주십시오.'),
        h('a', { href: 'https://gyutae-kim.github.io/' }, '김규태 포트폴리오로 돌아가기'),
        ' · ',
        h('a', { href: 'https://gyutae-kim.github.io/opencad' }, 'OpenCAD 도구 목록'),
        // 홈 화면·설치 앱 창(421차)에는 브라우저 새로 고침이 없다 — 하드웨어 가속을 켠 뒤 다시 읽을 길(첫 화면 실패의 「새로고침」 단추와 같은 꼴)
        inAppWindow() && h('p', {}, h('button', { type: 'button', class: 'btn', onclick: () => location.reload() }, '새로 고침')),
      ),
    );
    throw e;
  }
  root.addEventListener('languagechange', () => app.view.requestRender());
  // 떠 있는 물음에 화면 언어로 끼운 앱 낱말이 있으면 새 언어로 다시 만든다(341차 — App.relabelPrompt)
  root.addEventListener('languagechange', () => app.relabelPrompt());
  // 도면에서 온 글은 화면 번역층이 바꾸지 않는다(104차)
  installFileGuard(app);
  app.ui = shell;
  shell.attach(app);
  registerCommands(app);
  registerDrawCommands(app);
  registerBlockCommands(app);
  registerEditCommands(app);
  registerTableCommands(app);
  registerPlotCommands(app);
  registerModifyCommands(app);
  registerGripMenu(app);
  registerSaveCommands(app);
  registerAnnotateCommands(app);
  registerDimCommands(app);
  registerHatchCommands(app);
  registerLayoutCommands(app);
  registerShxCommands(app);
  registerRefCommands(app);
  registerIsolateCommands(app);
  registerViewportCommands(app);
  registerViewCommands(app);
  registerDraftingCommands(app);
  registerUcsCommands(app);
  registerLayerToolCommands(app);
  registerPropCommands(app);
  registerDimStyleCommands(app);
  // OOPS가 등록된 ERASE를 감싸므로 그리기 명령 뒤에 등록한다
  registerUtil2Commands(app);
  registerModify2Commands(app);
  registerAnnot2Commands(app);
  registerDimAssocCommands(app);
  registerDimInspectCommands(app);
  registerDynBlockCommands(app);
  registerConstraintCommands(app);
  registerAnnoScaleCommands(app);
  registerHelixCommands(app);
  registerCompareCommands(app);
  registerSketchCommands(app);
  registerCountCommands(app);
  registerImageClipCommands(app);
  registerExportCommands(app);
  registerLayerTools2Commands(app);
  registerCmds2Commands(app);
  registerTextToolCommands(app);
  registerRefEditCommands(app);
  registerTransmitCommands(app);
  registerBatchCommands(app);
  app.view.extraOverlay = (g, W, dark) => drawConstraintOverlay(app, g, W, dark);
  registerTableEditCommands(app);
  registerTableCellSelection(app);
  registerFieldCommands(app);
  registerMLineCommands(app);
  registerVportCommands(app);
  registerAutosaveCommands(app);
  registerHyperlinkCommands(app);
  registerHatchEditCommands(app);
  registerDataExtractCommands(app);
  registerSelectionCyclingCommands(app);
  registerXclipCommands(app);
  registerThemeCommands(app);
  registerExportLayoutCommands(app);
  registerPdfImportCommands(app);
  registerLayerStateCommands(app);
  registerExpressCommands(app);
  registerViewToolCommands(app);
  registerAssocArrayCommands(app);
  registerLayerFilterCommands(app);
  registerEditCmds2(app);
  registerFileCommands(app);
  registerBlkCommands(app);
  // 명령행 버전 명령은 이미 등록된 이름을 건너뛰므로 맨 뒤에 둔다
  registerDashCommands(app);
  registerLispCommands(app);
  registerManageCommands(app);
  // 필드 회색 배경(FIELDDISPLAY): 화면 표시 설정만 바꾸고 다시 그린다
  displayFlags.fieldBackground = fieldDisplay() === 1;
  onFieldDisplayChange((v) => {
    displayFlags.fieldBackground = v === 1;
    app.view.requestRender();
  });
  // 보기 링크(#view=): 지금 화면을 담은 주소 복사, 주소의 보기를 처음 연 도면에 적용
  const viewLinks = installViewLinks(app, (st, keep) => shell.mobile?.keepView(st, keep));
  app.onOpened = (st) => {
    viewLinks.opened(st);
    noteMissingShx(app, st);
    noteForeignConstraints(app, st);
    void noteMissingRefs(app, st);
  };
  void restoreShxFonts(app);

  app.register({ name: 'OPEN', title: '열기', noDoc: true, run: () => shell.pickFiles() });
  app.register({
    name: 'CLOSE',
    title: '닫기',
    run: () => {
      if (app.active) app.close(app.active);
    },
  });
  app.register({ name: 'DWGINFO', title: '도면 정보', run: () => shell.showInfo() });
  app.register({
    name: 'FULLSCREEN',
    aliases: ['CLEANSCREENON'],
    title: '전체 화면',
    noDoc: true,
    transparent: true,
    run: () => {
      const cannot = () => toast('전체 화면을 쓸 수 없습니다.', 'warn');
      // 나가기 거절은 잡고(filecmds 꼴), 들어가기를 못 쓰는 브라우저(iPhone Safari — 명령행·리본에서 부름)도 알린다(370차 — 전에는 글 없이 끝남)
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      else if (typeof document.documentElement.requestFullscreen !== 'function') cannot();
      else void document.documentElement.requestFullscreen().catch(cannot);
    },
  });
  for (const [name, kind, label] of [
    ['PNGOUT', 'png', 'PNG'],
    ['JPGOUT', 'jpg', 'JPEG'],
    ['BMPOUT', 'bmp', 'BMP'],
  ] as const) {
    app.register({
      name,
      aliases: name === 'BMPOUT' ? ['BMP'] : name === 'JPGOUT' ? ['JPEG'] : [],
      title: `${label}로 내보내기`,
      async run(ctx) {
        const st = app.active!;
        const b = await exportRaster(app, kind);
        // 그림을 만드는 사이 탭 바꿈·도면 닫기·다른 도면 열기·Esc로 그만두었으면 알림·내려받기 없이 버린다(471차 — 떠난 도면의 그림을 지금 도면 이름으로 내려받았다)
        if (ctx.signal?.aborted || app.active !== st) return;
        // 캔버스가 그림을 내주지 않으면(toBlob null — 캔버스가 휴대폰 한도보다 큼, 2D 문맥 없음) 알리고 끝낸다(370차 — 전에는 글 없이 끝남)
        if (!b) return ctx.print('그림을 만들지 못했습니다', 'err');
        download(b, `${baseName(st.name)}.${kind}`);
        ctx.print(`지금 화면을 ${label}로 저장했습니다.`);
        await (await import('./app/drawnlate')).tellLate(app, ctx);
      },
    });
  }
  app.register({
    name: 'SVGOUT',
    aliases: ['EXPORTSVG'],
    title: 'SVG로 내보내기',
    async run(ctx) {
      const st = app.active!;
      const b = await exportSvg(app);
      // 배치 쪽을 만드는 사이 그만두었거나 도면이 바뀌었으면 버린다(471차 — PNGOUT과 같은 꼴)
      if (ctx.signal?.aborted || app.active !== st) return;
      if (!b) return;
      download(b, `${baseName(st.name)}.svg`);
      ctx.print(!st.onLayout ? '지금 화면 범위를 SVG로 저장했습니다.' : '배치 용지를 SVG로 저장했습니다(단위 mm).');
      await (await import('./app/drawnlate')).tellLate(app, ctx);
    },
  });
  app.register({
    name: 'HELP',
    aliases: ['?'],
    title: '도움말',
    noDoc: true,
    transparent: true,
    run: () => {
      const rows: [string, string][] = [
        ['휠', '커서 위치를 기준으로 확대·축소'],
        ['가운데 버튼 끌기 · Alt+끌기 · Space+끌기', '화면 이동'],
        ['가운데 버튼 두 번 누르기', '전체 보기(범위)'],
        ['왼쪽 클릭', '객체 선택(Shift+클릭 = 선택 빼기)'],
        ['빈 곳에서 오른쪽으로 끌기 / 왼쪽으로 끌기', '윈도우 선택 / 걸침 선택'],
        ['객체 두 번 클릭', '객체 종류에 맞는 편집(문자 편집기·표 셀 편집·빠른 특성·PEDIT·블록 편집기 등 — 그 밖에는 특성 팔레트)'],
        ['오른쪽 클릭', '바로가기 메뉴(명령 중에는 Enter·옵션·스냅 재지정)'],
        // 키 칸은 app.ts onKey·keys.ts 표가 받는 키를 모두 적는다(420차 — 괄호 안은 같은 일을 하는 다른 키, tests/app/shortcuts420)
        ['Esc · Ctrl+\\', '명령 취소, 선택 해제'],
        ['Enter · Space · Ctrl+J · Ctrl+M', '입력 마침, 빈 입력이면 직전 명령 반복'],
        ['선택한 객체의 파란 그립 누르기', '그립 편집: 신축(Enter로 이동 → 회전 → 축척 → 대칭)'],
        ['F1 · F2 · F3(Ctrl+F) · F8(Ctrl+L) · F10(Ctrl+U) · F11 · F12', '도움말 · 명령 기록 펼치기 · 객체 스냅 · 직교 · 극좌표 추적 · 객체 스냅 추적 · 동적 입력'],
        ['F7(Ctrl+G) · F9(Ctrl+B)', '격자 · 스냅'],
        ['Ctrl+N · Ctrl+O · Ctrl+S · Ctrl+Shift+S', '새 도면 · 열기 · 저장 · 다른 이름으로 저장'],
        ['Ctrl+Z · Ctrl+Y(Ctrl+Shift+Z) · Ctrl+C · Ctrl+X · Ctrl+V', '명령 취소 · 복구 · 복사 · 잘라내기 · 붙여넣기'],
        ['Ctrl+Shift+C', '기준점을 사용하여 복사'],
        ['Ctrl+Shift+V', '블록으로 붙여넣기'],
        ['F5 · Ctrl+E', '등각평면 전환(등각투영 제도가 켜졌을 때)'],
        ['Ctrl+Shift+L', '도면층 상태 관리자'],
        ['Ctrl+R', '최대화한 뷰포트에서 다음 뷰포트로'],
        ['Ctrl+1 · Ctrl+A · Ctrl+P · Ctrl+9', '특성 · 모두 선택 · 플롯 · 명령행 숨기기'],
        ['Ctrl+2 · Ctrl+8 · Ctrl+0 · Ctrl+K · Ctrl+I · Ctrl+H(Ctrl+Shift+A)', '디자인센터 · 빠른 계산기 · 전체 화면 · 하이퍼링크 삽입 · 좌표 표시 방식 · 그룹 선택 켜기·끄기'],
        ['Ctrl+Tab · Ctrl+PgUp/PgDn', '다음 도면 · 배치 전환'],
        ['Delete · Backspace', '고른 객체 지우기(도면 탭에서는 Delete가 그 도면 닫기 — 저장하지 않은 변경이 있으면 묻는다)'],
        ['터치', '한 손가락 = 이동, 두 손가락 = 확대·축소, 탭 = 선택, 길게 누르기 = 정밀 조준(보기 모드와 명령이 점·객체를 물을 때 — 그 밖에는 바로 가기 메뉴)'],
      ];
      const cmds = [...app.commands.values()]
        .filter((c) => !['MEASURERADIUS', 'MEASUREVOLUME', 'MEASUREQUICK', 'ZOOMIN', 'ZOOMOUT', 'GRIPEDIT'].includes(c.name))
        .sort((a, b) => a.name.localeCompare(b.name));
      dialog(
        '도움말',
        h(
          'div',
          {},
          // 표 이름 = 바로 위 제목(428차 — WCAG 1.3.1: 한 상자에 표 둘)
          h('h4', { style: 'margin:0 0 6px', id: 'help-ops' }, '조작'),
          h('table', { class: 'grid', 'aria-labelledby': 'help-ops' }, h('tbody', {}, ...rows.map(([k, v]) => h('tr', {}, h('td', { style: 'white-space:normal;color:var(--text-dim);width:45%' }, k), h('td', { style: 'white-space:normal' }, v))))),
          h('h4', { style: 'margin:14px 0 6px', id: 'help-cmds' }, '명령(명령행에 입력)'),
          h(
            'table',
            { class: 'grid', 'aria-labelledby': 'help-cmds' },
            h('tbody', {}, ...cmds.map((c) => h('tr', {}, h('td', { style: 'font-family:var(--mono)' }, c.name), h('td', { style: 'font-family:var(--mono);color:var(--text-dim)' }, (c.aliases ?? []).join(', ')), h('td', { 'data-i18n-ui-copy': '' }, c.title)))),
          ),
          h('h4', { style: 'margin:14px 0 6px' }, '점 입력'),
          h('div', { style: 'color:var(--text-dim)' }, '100,50 (절대 좌표) · @20,0 (직전 점에서 상대) · @30<45 (거리<각도) · 숫자만 입력하면 커서 방향으로 그 거리'),
        ),
      );
    },
  });
  app.register({
    name: 'ABOUT',
    title: 'OpenCAD 정보',
    noDoc: true,
    run: () => {
      dialog(
        'OpenCAD DWG·DXF',
        `<p>CAD 파일을 특정 프로그램 없이 누구나 열고 고칠 수 있게 하려는 OpenCAD 프로젝트의 2D 캐드입니다. DWG·DXF 도면을 열거나 새로 만들어 그리고 고친 뒤 DWG·DXF로 저장합니다. 서버 없이 브라우저 안에서만 동작하며, 연 파일은 이 컴퓨터를 떠나지 않습니다.</p>
         <p>다른 사이트의 파일 주소로 열면 OpenCAD 서버를 거치지 않고 그 사이트에서 이 브라우저로 바로 받습니다.</p>
         <p>DXF·DWG 리더와 쓰기(DWG는 ODA 공개 명세 기반)를 직접 구현했습니다. 글꼴: Hershey Roman Simplex(공개 도메인), Noto Sans KR(SIL OFL 1.1).</p>
         <p>소스: <a href="https://github.com/GyuTae-Kim/opencad-dwgdxf" target="_blank" rel="noopener">github.com/GyuTae-Kim/opencad-dwgdxf</a> (MIT)</p>`,
      );
    },
  });

  app.activate(null);

  // 지난번 열기가 끝나지 못했으면(여는 동안 탭이 꺼졌거나 닫혔다) 시작 화면에 알린다. 첫 화면을 그린 뒤에 띄워야 안내 상자로 스크롤하는 위치가 맞는다
  const interrupted = takeInterruptedOpens();
  if (interrupted.length)
    setTimeout(() => {
      // 크기는 따로 넘긴다 — 안내 상자의 「이름 (1.5 KB)」를 언어를 바꿀 때 새 언어 꼴로 다시 쓴다(349차)
      for (const m of interrupted) app.reportOpenError(m.name, openErrorInfo('interrupted'), m.size);
    }, 0);

  // 홈 화면 앱: 오프라인(서비스 워커)과 새 판 알림, 데스크톱에서 연결 프로그램으로 연 파일, 공유 받은 도면(?recent=)
  installPwa(app, shell);
  void handleLaunchQuery(shell);

  // 주소에 ?sample 이 있으면 예제를, ?open=주소 가 있으면 그 파일을 연다(다른 사이트 파일은 받기 전에 확인 창 — Shell.openStartUrl, 규칙은 opencad-site-kit/open-url).
  // ?sample&cmd=명령 은 예제를 연 뒤 그 명령을 시작한다(AutoCAD 명령어 사전 쪽의 「써 보기」 — 사전의 써 보기 목록에 든 이름만, app/trycmd.ts)
  const params = new URLSearchParams(location.search);
  if (params.has('sample')) {
    const cmd = params.get('cmd');
    void shell.openSample().then(() => cmd !== null && startTryCommand(app, cmd));
  }
  const openUrl = params.get('open');
  if (openUrl) void shell.openStartUrl(openUrl);

  // 개발용 접근
  (window as unknown as { opencad: App }).opencad = app;
  return {
    openFiles: (files) => shell.openFiles(files),
    openSample: () => shell.openSample(),
    newDrawing: () => app.run('NEW'),
    openRecent: async (name, bytes) => { await app.openFile(name, bytes); },
  };
}
