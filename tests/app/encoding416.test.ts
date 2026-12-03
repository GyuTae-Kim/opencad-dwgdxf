/**
 * 416차: 도면 글자 인코딩 견딤 감사.
 * - (가) 코드 페이지가 없거나(`$DWGCODEPAGE` 빠짐)·ANSI_1252로 틀렸거나·모르는 이름(CP949·dos949)인 R2007 전 DXF의 CP949 한글이
 *   서유럽 1252로 풀려 도면층·블록·글·찾기에 깨진 글(「거실」 → 「°Å½Ç」)로 나왔다. 보수적으로 추정한다: 높은 바이트가 모두 CP949 두 바이트 짝이고,
 *   KS X 1001 한글 음절 짝이 짝의 절반 이상이며, 한글 음절이 둘 넘게 잇달아 나오는 곳이 있을 때만 CP949(ANSI_949)로 읽는다.
 *   모르는 이름은 같은 코드 페이지의 다른 이름(CP949·DOS949·MS949·EUC-KR 등)이면 그 코드 페이지로.
 * - 오판 견줌: 원래 잘 보이던 서유럽 1252 도면(Ø50 ±0.1 Größe·°C·µm)과 한글 짝이 하나씩 떨어진 1252 글(INSTALAÇÃO)은 그대로 1252.
 * - (나) `\M+cxxxx`·`\U+xxxx`·`%%c`·`%%d`·`%%p`는 바로 풀린다. (다) UTF-8 도면은 코드 페이지와 상관없이 그대로.
 * - (마) 이름 대조(블록 삽입·도면층)와 저장 왕복: 1252·UTF-8 도면은 같은 바이트, 추정한 도면은 코드 페이지 바이트로 쓰면 원래 CP949 바이트,
 *   기본 저장(\U+XXXX)은 다시 읽어 같은 이름이고 헤더 `$DWGCODEPAGE`는 파일 값 그대로.
 * - (바) 추정은 읽기 경고 하나(명령행 「참고:」 줄·정보 대화 상자 참고 줄)로 알리고, 네 언어 사전에 한국어 없이 옮겨진다.
 */
import { describe, expect, it } from 'vitest';
import { codepageToEncoding, decodeCadEscapes } from '../../src/core/codepage';
import { type CadDocument, type InsertEntity, type TextEntity, tableKey } from '../../src/core/model';
import { countMatches } from '../../src/edit/annot/findreplace';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { parseTextString } from '../../src/text/mtext';
import { guardedTranslate, translateTail } from '../../src/app/fileguard';
import { translate } from '../../site/i18n.mjs';

type Tok = string | number[];
const enc = new TextEncoder();
const latin1 = new TextDecoder('latin1');

/** 줄마다 '\n'으로 이은 DXF 바이트(문자열은 TextEncoder — ASCII·UTF-8, 숫자 배열은 그 바이트 그대로) */
function bytes(toks: readonly Tok[]): Uint8Array {
  const parts = toks.map((t) => (typeof t === 'string' ? enc.encode(t) : Uint8Array.from(t)));
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length + 1, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
    out[o++] = 10;
  }
  return out;
}

const ascii = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));

interface Drawing {
  version: string;
  codepage: string | null;
  layer: Tok;
  block: Tok;
  text: Tok;
  mtext: Tok;
}

/** 도면층 하나·블록 하나(선)·TEXT·MTEXT·INSERT가 든 작은 DXF */
function drawing(o: Drawing): Uint8Array {
  return bytes([
    '0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', o.version,
    ...(o.codepage === null ? [] : ['9', '$DWGCODEPAGE', '3', o.codepage]),
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', '1',
    '0', 'LAYER', '2', o.layer, '70', '0', '62', '7', '6', 'CONTINUOUS',
    '0', 'ENDTAB', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'BLOCKS',
    '0', 'BLOCK', '8', '0', '2', o.block, '70', '0', '10', '0', '20', '0', '30', '0', '3', o.block,
    '0', 'LINE', '8', '0', '10', '0', '20', '0', '30', '0', '11', '1', '21', '0', '31', '0',
    '0', 'ENDBLK', '8', '0', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
    '0', 'TEXT', '8', o.layer, '10', '0', '20', '0', '30', '0', '40', '2.5', '1', o.text,
    '0', 'MTEXT', '8', o.layer, '10', '0', '20', '5', '30', '0', '40', '2.5', '1', o.mtext,
    '0', 'INSERT', '8', o.layer, '2', o.block, '10', '5', '20', '5', '30', '0',
    '0', 'ENDSEC', '0', 'EOF',
  ]);
}

// CP949(완성형) 바이트 — 「거실 평면도」·「벽체」
const GEOSIL = [0xb0, 0xc5, 0xbd, 0xc7, 0x20, 0xc6, 0xf2, 0xb8, 0xe9, 0xb5, 0xb5];
const BYEOK = [0xba, 0xae, 0xc3, 0xbc];
const KO_TEXT = [...GEOSIL, ...ascii(' 1:100')];
const KO_MTEXT = [...ascii('\\P'), ...BYEOK, ...ascii(' 200')];
// 서유럽 1252 바이트 — 「Ø50 ±0.1 Größe」(치수 글의 Ø·±), 「20°C 5µm Äb」(높은 바이트가 모두 CP949 확장 짝이 되는 1252 글), 「INSTALAÇÃO」(한글 짝 하나)
const WE_TEXT = [0xd8, ...ascii('50 '), 0xb1, ...ascii('0.1 Gr'), 0xf6, 0xdf, 0x65];
const WE_PAIRS = [...ascii('20'), 0xb0, ...ascii('C 5'), 0xb5, ...ascii('m '), 0xc4, 0x62];
const WE_ACAO = [...ascii('INSTALA'), 0xc7, 0xc3, 0x4f];
const WE_LAYER = [...ascii('Gr'), 0xf6, 0xdf, 0x65];

const KO = (codepage: string | null, version = 'AC1015'): Uint8Array => drawing({ version, codepage, layer: GEOSIL, block: BYEOK, text: KO_TEXT, mtext: KO_MTEXT });
const FIND = { matchCase: false, wholeWord: false };
const GUESS = 'text.codepage_guessed';
const guessMessage = (from: string) => `글자가 한국어로 보여 코드 페이지 ${from} 대신 ANSI_949로 읽었습니다.`;

const ents = (doc: CadDocument) => [...doc.entityIndex.values()];
const textOf = (doc: CadDocument, type: 'TEXT' | 'MTEXT') => (ents(doc).find((e) => e.type === type) as TextEntity | undefined)?.text;
const insertOf = (doc: CadDocument) => ents(doc).find((e) => e.type === 'INSERT') as InsertEntity | undefined;
const layerNames = (doc: CadDocument) => [...doc.layers.values()].map((l) => l.name);
const blockNames = (doc: CadDocument) => [...doc.blocks.values()].map((b) => b.name).filter((n) => !n.startsWith('*'));

/** 바이트 안에서 바늘 바이트를 찾는다 */
function hasBytes(hay: Uint8Array, needle: readonly number[]): boolean {
  outer: for (let i = 0; i + needle.length <= hay.length; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

/** 쓴 DXF의 헤더 변수 값(이름 줄 뒤 둘째 줄) */
function headerValue(data: Uint8Array, name: string): string | undefined {
  const lines = latin1.decode(data).split(/\r?\n/).map((l) => l.trim());
  const i = lines.indexOf(name);
  return i < 0 ? undefined : lines[i + 2];
}

const uplus = (s: string) => [...s].map((c) => (c.charCodeAt(0) < 0x80 ? c : `\\U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`)).join('');

/** 한국어 도면을 읽은 결과가 맞는지(어긴 것을 모은다) */
function checkKorean(label: string, doc: CadDocument, bad: string[]): void {
  const want = (what: string, got: unknown, exp: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(exp)) bad.push(`${label}: ${what} = ${JSON.stringify(got)} (기대 ${JSON.stringify(exp)})`);
  };
  want('도면층 목록에 「거실 평면도」', layerNames(doc).includes('거실 평면도'), true);
  want('블록 이름', blockNames(doc), ['벽체']);
  // 글 내용은 리더가 \U+XXXX를 그대로 두고(그리기·편집이 푼다) — 보이는 글자로 견준다
  want('TEXT 글', decodeCadEscapes(textOf(doc, 'TEXT') ?? ''), '거실 평면도 1:100');
  want('MTEXT 글', decodeCadEscapes(textOf(doc, 'MTEXT') ?? ''), '\\P벽체 200');
  want('TEXT 도면층', ents(doc).find((e) => e.type === 'TEXT')?.layer, '거실 평면도');
  const ins = insertOf(doc);
  want('INSERT 블록 이름', ins?.block, '벽체');
  // 이름 대조: 삽입이 가리키는 블록·글의 도면층이 표에 있다
  want('INSERT 블록이 블록 표에 있음', !!ins && doc.blocks.has(tableKey(ins.block)), true);
  want('글의 도면층이 도면층 표에 있음', doc.layers.has(tableKey('거실 평면도')), true);
  want('찾기 「거실」 TEXT', countMatches(textOf(doc, 'TEXT') ?? '', 'text', '거실', FIND), 1);
  want('찾기 「벽체」 MTEXT', countMatches(textOf(doc, 'MTEXT') ?? '', 'mtext', '벽체', FIND), 1);
}

const LANGS = ['en', 'de', 'ja', 'zh-CN'] as const;
const HANGUL = /[가-힣]/;
const tr = (l: string) => (x: string) => guardedTranslate(x, l) ?? translate(x, l);
const show = (l: string) => (x: string) => translateTail(x, tr(l)(x), tr(l));

describe('도면 글자 인코딩 견딤(416차)', () => {
  it('시험 바이트 표본은 CP949·1252로 그 글이다', () => {
    const ko = new TextDecoder('euc-kr');
    const we = new TextDecoder('windows-1252');
    expect([ko.decode(Uint8Array.from(GEOSIL)), ko.decode(Uint8Array.from(BYEOK)), we.decode(Uint8Array.from(WE_TEXT)), we.decode(Uint8Array.from(WE_PAIRS)), we.decode(Uint8Array.from(WE_ACAO))]).toEqual([
      '거실 평면도',
      '벽체',
      'Ø50 ±0.1 Größe',
      '20°C 5µm Äb',
      'INSTALAÇÃO',
    ]);
  });

  it('(가) 코드 페이지가 없거나·ANSI_1252로 틀렸거나·모르는 이름인 CP949 옛 DXF는 한글 도면층·블록·글·찾기로 읽힌다(추정은 경고 하나)', () => {
    const bad: string[] = [];
    // [적힌 코드 페이지, 기대 doc.codepage, 추정 경고]
    const cases: [string | null, string, boolean][] = [
      [null, 'ANSI_949', true],
      ['ANSI_1252', 'ANSI_949', true],
      ['CP949', 'CP949', false],
      ['dos949', 'DOS949', false],
      ['MS949', 'MS949', false],
      ['EUC-KR', 'EUC-KR', false],
      ['KSC5601', 'KSC5601', false],
      ['ANSI_949', 'ANSI_949', false],
    ];
    for (const [cp, docCp, guessed] of cases) {
      const label = `$DWGCODEPAGE ${cp ?? '(없음)'}`;
      const doc = readDxf(KO(cp));
      checkKorean(label, doc, bad);
      if (doc.codepage !== docCp) bad.push(`${label}: doc.codepage = ${doc.codepage} (기대 ${docCp})`);
      const w = doc.warnings.filter((x) => x.code === GUESS);
      const exp = guessed ? [guessMessage(cp ?? 'ANSI_1252')] : [];
      if (JSON.stringify(w.map((x) => x.message)) !== JSON.stringify(exp)) bad.push(`${label}: 추정 경고 = ${JSON.stringify(w.map((x) => x.message))} (기대 ${JSON.stringify(exp)})`);
    }
    // 모르는 이름의 별칭: 같은 코드 페이지
    for (const n of ['CP949', 'dos949', 'MS949', 'windows-949', 'EUC-KR', 'euckr', 'UHC', 'KS_C_5601-1987']) if (codepageToEncoding(n) !== 'euc-kr') bad.push(`codepageToEncoding(${n}) = ${codepageToEncoding(n)} (기대 euc-kr)`);
    for (const [n, e] of [['CP1251', 'windows-1251'], ['CP932', 'shift_jis'], ['DOS866', 'ibm866'], ['DOS850', 'windows-1252'], ['ANSI_1252', 'windows-1252'], ['XYZ', 'windows-1252']] as const) if (codepageToEncoding(n) !== e) bad.push(`codepageToEncoding(${n}) = ${codepageToEncoding(n)} (기대 ${e})`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(가) 오판 견줌: 서유럽 1252 도면(Ø·±·°·µ·ö·ß)과 한글 짝이 하나씩 떨어진 1252 글은 추정하지 않고 1252 그대로', () => {
    const bad: string[] = [];
    for (const cp of [null, 'ANSI_1252']) {
      for (const [name, text, exp] of [
        ['Ø50 ±0.1 Größe', WE_TEXT, 'Ø50 ±0.1 Größe'],
        ['20°C 5µm Äb(확장 짝)', WE_PAIRS, '20°C 5µm Äb'],
        ['INSTALAÇÃO(한글 짝 하나)', WE_ACAO, 'INSTALAÇÃO'],
      ] as const) {
        const label = `${cp ?? '(없음)'} · ${name}`;
        const doc = readDxf(drawing({ version: 'AC1015', codepage: cp, layer: WE_LAYER, block: WE_ACAO, text: [...text], mtext: [...WE_TEXT] }));
        if (textOf(doc, 'TEXT') !== exp) bad.push(`${label}: TEXT = ${textOf(doc, 'TEXT')} (기대 ${exp})`);
        if (textOf(doc, 'MTEXT') !== 'Ø50 ±0.1 Größe') bad.push(`${label}: MTEXT = ${textOf(doc, 'MTEXT')}`);
        if (!layerNames(doc).includes('Größe')) bad.push(`${label}: 도면층 = ${JSON.stringify(layerNames(doc))}`);
        if (JSON.stringify(blockNames(doc)) !== JSON.stringify(['INSTALAÇÃO'])) bad.push(`${label}: 블록 = ${JSON.stringify(blockNames(doc))}`);
        if (doc.codepage !== 'ANSI_1252') bad.push(`${label}: doc.codepage = ${doc.codepage}`);
        if (doc.warnings.some((w) => w.code === GUESS)) bad.push(`${label}: 추정 경고가 났다`);
      }
    }
    // 한글이 한 음절씩만 있으면(잇단 둘이 없으면) 추정하지 않는다 — 1252로 적힌 대로
    const one = readDxf(drawing({ version: 'AC1015', codepage: 'ANSI_1252', layer: ascii('A'), block: ascii('B'), text: [0xb0, 0xa1, 0x20, 0xb0, 0xa1], mtext: ascii('x') }));
    if (textOf(one, 'TEXT') !== new TextDecoder('windows-1252').decode(Uint8Array.from([0xb0, 0xa1, 0x20, 0xb0, 0xa1])) || one.codepage !== 'ANSI_1252') bad.push(`떨어진 한 음절: ${textOf(one, 'TEXT')} · ${one.codepage}`);
    // 한글 짝 뒤에 홀로 남은 높은 바이트(1252 글자)가 하나라도 있으면 추정하지 않는다
    const mixed = readDxf(drawing({ version: 'AC1015', codepage: 'ANSI_1252', layer: GEOSIL, block: ascii('B'), text: [...KO_TEXT, 0x20, 0xb1, 0x30], mtext: ascii('x') }));
    if (mixed.codepage !== 'ANSI_1252' || layerNames(mixed).includes('거실 평면도')) bad.push(`홀로 남은 ±: ${mixed.codepage} · ${JSON.stringify(layerNames(mixed))}`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(나) \\M+cxxxx·\\U+xxxx·%%c·%%d·%%p는 이름·글·찾기에서 바로 풀린다', () => {
    const bad: string[] = [];
    const want = (what: string, got: unknown, exp: unknown) => {
      if (JSON.stringify(got) !== JSON.stringify(exp)) bad.push(`${what} = ${JSON.stringify(got)} (기대 ${JSON.stringify(exp)})`);
    };
    want('decodeCadEscapes \\M+5B0A1(GBK)', decodeCadEscapes('\\M+5B0A1'), '啊');
    want('decodeCadEscapes \\M+3B0A1(완성형)', decodeCadEscapes('\\M+3B0A1'), '가');
    want('decodeCadEscapes \\U+AC00', decodeCadEscapes('\\U+AC00'), '가');
    want('TEXT 특수 글', String.fromCodePoint(...parseTextString('%%c50 %%d %%p0.1 \\U+AC00 \\M+5B0A1 \\M+3B0A1')), '∅50 ° ±0.1 가 啊 가');
    // ASCII뿐인 1252 도면의 이름·글에 든 이스케이프
    const doc = readDxf(drawing({ version: 'AC1015', codepage: 'ANSI_1252', layer: '\\M+3B0C5\\M+3BDC7', block: '\\U+BCBD\\U+CCB4', text: '\\U+AC70\\U+C2E4 %%c50', mtext: '\\M+3B0C5\\M+3BDC7', }));
    want('도면층 이름(\\M+3)', layerNames(doc).includes('거실'), true);
    want('블록 이름(\\U+)', blockNames(doc), ['벽체']);
    want('INSERT 블록이 블록 표에 있음', doc.blocks.has(tableKey(insertOf(doc)?.block ?? '')), true);
    want('찾기 「거실」 TEXT(\\U+)', countMatches(textOf(doc, 'TEXT') ?? '', 'text', '거실', FIND), 1);
    want('찾기 「거실」 MTEXT(\\M+)', countMatches(textOf(doc, 'MTEXT') ?? '', 'mtext', '거실', FIND), 1);
    want('찾기 「⌀50」 TEXT(%%c)', countMatches(textOf(doc, 'TEXT') ?? '', 'text', '∅50', FIND), 1);
    want('추정 경고 없음', doc.warnings.some((w) => w.code === GUESS), false);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(다) UTF-8 도면(AC1021+, 또는 R2007 전 올바른 UTF-8)은 코드 페이지와 상관없이 그대로', () => {
    const bad: string[] = [];
    for (const [version, cp] of [['AC1024', 'ANSI_1252'], ['AC1032', 'ANSI_949'], ['AC1015', 'ANSI_1252'], ['AC1015', null]] as const) {
      const label = `${version} · ${cp ?? '(없음)'}`;
      const doc = readDxf(drawing({ version, codepage: cp, layer: '거실 평면도', block: '벽체', text: '거실 평면도 1:100', mtext: '\\P벽체 200' }));
      checkKorean(label, doc, bad);
      if (doc.codepage !== (cp ?? 'ANSI_1252')) bad.push(`${label}: doc.codepage = ${doc.codepage}`);
      if (doc.warnings.some((w) => w.code === GUESS)) bad.push(`${label}: 추정 경고가 났다`);
      const we = readDxf(drawing({ version, codepage: cp, layer: 'Größe', block: 'B', text: 'Ø50 ±0.1 Größe', mtext: 'x' }));
      if (textOf(we, 'TEXT') !== 'Ø50 ±0.1 Größe') bad.push(`${label}: UTF-8 서유럽 TEXT = ${textOf(we, 'TEXT')}`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(마) 저장 왕복: 1252·UTF-8 도면은 같은 바이트, 추정한 도면은 코드 페이지 바이트로 원래 CP949 바이트·기본 저장은 다시 읽어 같은 이름', () => {
    const bad: string[] = [];
    // 서유럽 1252 — 코드 페이지 바이트로 쓰면 원래 바이트, 기본(\U+XXXX)은 그 글자 그대로
    const we = readDxf(drawing({ version: 'AC1015', codepage: 'ANSI_1252', layer: WE_LAYER, block: ascii('B'), text: WE_TEXT, mtext: ascii('x') }));
    const weCp = writeDxf(we, { version: 'AC1015', codepage: 'ANSI_1252' }).data;
    if (!hasBytes(weCp, WE_TEXT) || !hasBytes(weCp, WE_LAYER)) bad.push('1252 → ANSI_1252 바이트: 원래 바이트가 없다');
    if (headerValue(weCp, '$DWGCODEPAGE') !== 'ANSI_1252') bad.push(`1252 → ANSI_1252: $DWGCODEPAGE = ${headerValue(weCp, '$DWGCODEPAGE')}`);
    const weEsc = latin1.decode(writeDxf(we, { version: 'AC1015' }).data);
    if (!weEsc.includes(uplus('Ø50 ±0.1 Größe'))) bad.push('1252 → 기본: \\U+00D850 꼴이 없다');
    // UTF-8 — R2018로 쓰면 같은 UTF-8 바이트
    const u8 = readDxf(drawing({ version: 'AC1032', codepage: 'ANSI_1252', layer: '거실 평면도', block: '벽체', text: 'Ø50 ±0.1 Größe', mtext: 'x' }));
    const u8Out = writeDxf(u8, { version: 'AC1032' }).data;
    if (!hasBytes(u8Out, [...enc.encode('거실 평면도')]) || !hasBytes(u8Out, [...enc.encode('Ø50 ±0.1 Größe')])) bad.push('UTF-8 → R2018: 같은 UTF-8 바이트가 없다');
    // 추정한 CP949 — 코드 페이지 바이트로 쓰면 원래 CP949 바이트, 기본 저장은 \U+XXXX(바른 글자)이고 헤더는 파일 값 그대로
    for (const cp of ['ANSI_1252', null]) {
      const label = `CP949 · ${cp ?? '(없음)'}`;
      const ko = readDxf(KO(cp));
      const out = writeDxf(ko, { version: 'AC1015', codepage: ko.codepage }).data;
      for (const [what, b] of [['도면층', GEOSIL], ['블록', BYEOK], ['TEXT', KO_TEXT]] as const) if (!hasBytes(out, b)) bad.push(`${label} → ANSI_949 바이트: ${what} 원래 CP949 바이트가 없다`);
      const esc = writeDxf(ko, { version: 'AC1015' }).data;
      const escText = latin1.decode(esc);
      if (!escText.includes(uplus('거실 평면도'))) bad.push(`${label} → 기본: ${uplus('거실 평면도')}가 없다`);
      const wantCp = cp ?? 'ANSI_949';
      if (headerValue(esc, '$DWGCODEPAGE') !== wantCp) bad.push(`${label} → 기본: $DWGCODEPAGE = ${headerValue(esc, '$DWGCODEPAGE')} (기대 ${wantCp})`);
      const back = readDxf(esc);
      checkKorean(`${label} → 기본 → 다시 읽기`, back, bad);
      if (back.warnings.some((w) => w.code === GUESS)) bad.push(`${label} → 다시 읽기: 추정 경고가 났다(ASCII 파일)`);
      const backCp = readDxf(out);
      checkKorean(`${label} → ANSI_949 바이트 → 다시 읽기`, backCp, bad);
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(바) 추정 알림은 읽기 경고 하나 — 명령행 「참고:」 줄과 경고 글이 네 언어 모두 한국어 없이 옮겨진다', () => {
    const bad: string[] = [];
    const doc = readDxf(KO('ANSI_1252'));
    const w = doc.warnings.filter((x) => x.code === GUESS);
    if (w.length !== 1) bad.push(`추정 경고 수 = ${w.length}`);
    const msg = w[0]?.message ?? guessMessage('ANSI_1252');
    for (const l of LANGS) {
      const t = tr(l)(msg);
      if (HANGUL.test(t)) bad.push(`${l}: 경고 글 = ${t}`);
      else if (!t.includes('ANSI_1252') || !t.includes('ANSI_949')) bad.push(`${l}: 코드 페이지 이름이 빠짐 = ${t}`);
      const line = show(l)(`참고: ${msg}`);
      if (HANGUL.test(line)) bad.push(`${l}: 명령행 줄 = ${line}`);
      else if (!line.includes(t)) bad.push(`${l}: 명령행 줄이 경고 글 번역을 품지 않음 = ${line}`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});
