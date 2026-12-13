import {
  CONDITION_PRESETS,
  EQUIPMENT_PRESETS,
  SAFETY_PRESETS,
} from '@/data/equipment-presets';

export type EquipmentGroup = 'equipment' | 'safetyFeatures' | 'features';

export interface EquipmentCatalogItem {
  readonly group: EquipmentGroup;
  readonly label: string;
}

export interface AmbiguousEquipmentItem {
  readonly raw: string;
  readonly suggestions: readonly EquipmentCatalogItem[];
}

export interface EquipmentParseResult {
  readonly matched: readonly EquipmentCatalogItem[];
  readonly ambiguous: readonly AmbiguousEquipmentItem[];
  readonly unrecognized: readonly string[];
}

export interface EquipmentSelectionState {
  readonly equipment: readonly string[];
  readonly safetyFeatures: readonly string[];
  readonly features: readonly string[];
}

export interface EquipmentMergeResult {
  readonly equipment: string[];
  readonly safetyFeatures: string[];
  readonly features: string[];
  readonly newlyAdded: readonly EquipmentCatalogItem[];
  readonly alreadySelected: readonly EquipmentCatalogItem[];
}

export const EQUIPMENT_GROUP_LABELS: Record<EquipmentGroup, string> = {
  equipment: 'Oprema',
  safetyFeatures: 'Sigurnost',
  features: 'Stanje vozila',
};

// ─── Catalog index (strictly bound to data/equipment-presets.ts) ─────────────

const CATALOG_ITEMS: EquipmentCatalogItem[] = [
  ...EQUIPMENT_PRESETS.map((label) => ({ group: 'equipment' as const, label })),
  ...SAFETY_PRESETS.map((label) => ({ group: 'safetyFeatures' as const, label })),
  ...CONDITION_PRESETS.map((label) => ({ group: 'features' as const, label })),
];

const CATALOG_BY_LABEL = new Map<string, EquipmentCatalogItem>(
  CATALOG_ITEMS.map((item) => [item.label, item]),
);

function requireItem(label: string): EquipmentCatalogItem {
  const item = CATALOG_BY_LABEL.get(label);
  if (!item) {
    throw new Error(`Equipment parser references unknown catalog item: "${label}"`);
  }
  return item;
}

// ─── Text normalization & tokenization ───────────────────────────────────────

const CYRILLIC_TO_LATIN: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'dj', е: 'e', ж: 'z', з: 'z',
  и: 'i', ј: 'j', к: 'k', л: 'l', љ: 'lj', м: 'm', н: 'n', њ: 'nj', о: 'o',
  п: 'p', р: 'r', с: 's', т: 't', ћ: 'c', у: 'u', ф: 'f', х: 'h', ц: 'c',
  ч: 'c', џ: 'dz', ш: 's',
  А: 'A', Б: 'B', В: 'V', Г: 'G', Д: 'D', Ђ: 'Dj', Е: 'E', Ж: 'Z', З: 'Z',
  И: 'I', Ј: 'J', К: 'K', Л: 'L', Љ: 'Lj', М: 'M', Н: 'N', Њ: 'Nj', О: 'O',
  П: 'P', Р: 'R', С: 'S', Т: 'T', Ћ: 'C', У: 'U', Ф: 'F', Х: 'H', Ц: 'C',
  Ч: 'C', Џ: 'Dz', Ш: 'S',
};

function transliterateCyrillic(input: string): string {
  let out = '';
  for (const ch of input) {
    out += CYRILLIC_TO_LATIN[ch] ?? ch;
  }
  return out;
}

export function normalizeEquipmentText(input: string): string {
  return transliterateCyrillic(input)
    .normalize('NFKC')
    .replace(/đ/g, 'dj')
    .replace(/Đ/g, 'dj')
    .replace(/[čć]/gi, 'c')
    .replace(/š/gi, 's')
    .replace(/ž/gi, 'z')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[()[\]{}]/g, ' ')
    .replace(/[–—−]/g, '-')
    .replace(/°/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface TextToken {
  readonly raw: string;
  readonly norm: string;
  readonly start: number;
  readonly end: number;
}

function tokenizeSegment(segment: string): TextToken[] {
  const tokens: TextToken[] = [];
  const regex = /[^\s/+\-&.,:;!?()[\]{}°"'`]+/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(segment)) !== null) {
    const raw = match[0];
    const norm = normalizeEquipmentText(raw);
    if (!norm) continue;
    // normalizeEquipmentText might produce multiple space-separated words (rare)
    const parts = norm.split(' ').filter(Boolean);
    if (parts.length === 1) {
      tokens.push({
        raw,
        norm: parts[0],
        start: match.index,
        end: match.index + raw.length,
      });
    } else {
      for (const p of parts) {
        tokens.push({
          raw,
          norm: p,
          start: match.index,
          end: match.index + raw.length,
        });
      }
    }
  }
  return tokens;
}

function phraseToNormTokens(phrase: string): string[] {
  return tokenizeSegment(phrase).map((t) => t.norm);
}

// ─── Pattern definitions ─────────────────────────────────────────────────────

type PatternRule =
  | {
      readonly kind: 'matched';
      readonly tokens: readonly string[];
      readonly key: string;
      readonly items: readonly EquipmentCatalogItem[];
    }
  | {
      readonly kind: 'ambiguous';
      readonly tokens: readonly string[];
      readonly key: string;
      readonly suggestions: readonly EquipmentCatalogItem[];
    }
  | {
      readonly kind: 'blocked';
      readonly tokens: readonly string[];
      readonly key: string;
    };

const RULES_BY_KEY = new Map<string, PatternRule>();

function registerMatchedRule(phrase: string, targetLabels: readonly string[]) {
  const tokens = phraseToNormTokens(phrase);
  if (tokens.length === 0) return;
  const key = tokens.join(' ');
  const items = targetLabels.map(requireItem);
  // Explicit matched rules overwrite earlier automatic ones if needed,
  // unless an explicit ambiguous/blocked rule was already registered.
  const existing = RULES_BY_KEY.get(key);
  if (existing && existing.kind !== 'matched') return;
  RULES_BY_KEY.set(key, { kind: 'matched', tokens, key, items });
}

function registerAmbiguousRule(phrase: string, suggestionLabels: readonly string[]) {
  const tokens = phraseToNormTokens(phrase);
  if (tokens.length === 0) return;
  const key = tokens.join(' ');
  RULES_BY_KEY.set(key, {
    kind: 'ambiguous',
    tokens,
    key,
    suggestions: suggestionLabels.map(requireItem),
  });
}

function registerBlockedRule(phrase: string) {
  const tokens = phraseToNormTokens(phrase);
  if (tokens.length === 0) return;
  const key = tokens.join(' ');
  RULES_BY_KEY.set(key, { kind: 'blocked', tokens, key });
}

// 1. Register every canonical catalog label as an exact match
for (const item of CATALOG_ITEMS) {
  registerMatchedRule(item.label, [item.label]);
}

// 2. Register unambiguous synonyms mapped strictly to real catalog labels
const SYNONYMS: ReadonlyArray<readonly [string, readonly string[]]> = [
  // ── Safety ─────────────────────────────────────────────────────────────────
  ['Airbag za vozača', ['airbag vozaca', 'vozacev airbag', 'vazdusni jastuk za vozaca', 'vazdusni jastuk vozaca']],
  ['Airbag za suvozača', ['airbag suvozaca', 'suvozacev airbag', 'vazdusni jastuk za suvozaca', 'vazdusni jastuk suvozaca']],
  ['Bočni airbag', ['bocni airbag', 'bocni airbagovi', 'bocni vazdusni jastuci', 'bocni vazdusni jastuk', 'side airbag', 'airbag bocni', 'vazdusne zavese', 'airbag zavese']],
  ['Child lock', ['childlock', 'zakljucavanje za decu', 'zastita za decu']],
  ['ABS', ['abs sistem', 'anti lock braking system']],
  ['ESP', ['esp sistem', 'dsc', 'vsc', 'kontrola stabilnosti', 'elektronska kontrola stabilnosti']],
  ['ASR', ['asr sistem', 'kontrola proklizavanja', 'traction control', 'tcs']],
  ['Alarm', ['alarmni sistem', 'fabricki alarm', 'auto alarm']],
  ['Kodiran ključ', ['kodirani kljuc', 'imobilajzer', 'immobilizer']],
  ['Blokada motora', ['blokada paljenja', 'elektronska blokada motora']],
  ['Centralno zaključavanje', ['centralno', 'centralna brava', 'centralno zakljucavanje vrata']],
  ['Mehanička zaštita', ['zeder', 'igla', 'lavlja kandza', 'klin', 'mehanicka blokada', 'mehanicka zastita volana', 'zastita zeder', 'abloy', 'mul t lock']],
  ['Senzor mrtvog ugla', ['mrtav ugao', 'mrtvi ugao', 'senzori mrtvog ugla', 'upozorenje za mrtav ugao', 'blind spot', 'blind spot assist', 'blis', 'side assist', 'bsm']],
  ['OBD zaštita', ['obd', 'zastita obd', 'izmesan obd', 'izmesten obd', 'obd blokada', 'izmesten obd prikljucak']],
  ['Ulazak bez ključa', ['keyless entry', 'keyless access', 'otkljucavanje bez kljuca', 'comfort access', 'komforni pristup', 'komforno otkljucavanje', 'ulazak u vozilo bez kljuca']],
  ['Asistencija praćenja trake', ['pracenje trake', 'asistencija trake', 'upozorenje za napustanje trake', 'lane assist', 'line assist', 'lane keep assist', 'lane keeping assist', 'lka', 'ldw', 'active lane assist']],
  ['Vazdušni jastuci za kolena', ['airbag za kolena', 'vazdusni jastuk za kolena', 'jastuk za kolena', 'knee airbag']],
  ['Automatsko kočenje', ['automatsko kocenje u slucaju opasnosti', 'kocenje u nuzdi', 'front assist', 'city safety', 'aeb', 'pre sense', 'active brake assist', 'collision prevention assist', 'emergency brake']],

  // ── Equipment ──────────────────────────────────────────────────────────────
  ['Metalik boja', ['metalik', 'metalik lak', 'perla boja']],
  ['Branici u boji auta', ['branici u boji', 'branici u boji karoserije', 'odbojnici u boji auta']],
  ['Servo volan', ['servo', 'hidraulicni servo', 'elektricni servo', 'servotronic']],
  ['Multifunkcionalni volan', ['mf volan', 'multifunkcionalan volan', 'komande na volanu', 'volan sa komandama', 'multi volan', 'multifunction steering wheel']],
  ['Tempomat', ['cruise control', 'regulator brzine']],
  ['Adaptivni tempomat', [
    'tempomat adaptivni', 'tempomat acc', 'acc tempomat', 'acc',
    'adaptive cruise control', 'distronic', 'distronic plus',
    'radarski tempomat', 'tempomat sa radarom', 'aktivni tempomat',
    'inteligentni tempomat', 'dinamicki tempomat', 'pametni tempomat',
  ]],
  ['Daljinsko zaključavanje', ['daljinsko', 'daljinsko otkljucavanje', 'daljinac']],
  ['Putni računar', ['bord kompjuter', 'board computer', 'on board computer', 'trip computer']],
  ['Šiber', ['siberdah', 'elektricni siber', 'el siber', 'stakleni siber']],
  ['Panoramski krov', ['panorama', 'panorama krov', 'panoramski stakleni krov', 'stakleni krov', 'panoramic roof']],
  ['Tonirana stakla', ['zatamnjena stakla', 'fabricki zatamnjena stakla', 'atermicna stakla', 'privacy glass', 'tonirana']],
  ['Električni prozori', ['el prozori', 'el podizaci', 'elektricni podizaci', 'elektricni podizaci stakala', 'el podizaci stakala', 'podizaci stakala', 'sva 4 el podizaca', '4x el podizaci', 'prednji i zadnji el podizaci']],
  ['Električni retrovizori', ['el retrovizori', 'elektricno podesivi retrovizori', 'el podesivi retrovizori', 'podesivi retrovizori']],
  ['Grejači retrovizora', ['grejani retrovizori', 'grejanje retrovizora', 'el retrovizori sa grejacima']],
  ['Sedišta podesiva po visini', ['sediste podesivo po visini', 'podesavanje sedista po visini', 'visinski podesiva sedista']],
  ['Elektro podesiva sedišta', ['el podesiva sedista', 'elektricno podesiva sedista', 'elektricna sedista', 'el sedista', 'sedista na struju']],
  ['Grejanje sedišta', ['grejaci sedista', 'grejana sedista', 'grejanje prednjih sedista', 'grejanje zadnjih sedista', 'grejanje prednjih i zadnjih sedista', 'heated seats']],
  ['Svetla za maglu', ['maglenke', 'prednje maglenke', 'farovi za maglu', 'led maglenke', 'led svetla za maglu', 'fog lights']],
  ['Xenon svetla', ['xenon', 'ksenon', 'ksenon svetla', 'xenon farovi', 'bi xenon', 'bixenon', 'bi xenon svetla', 'bi xenon farovi', 'biksenon', 'biksenon svetla']],
  ['Senzori za svetla', ['senzor za svetla', 'senzor svetla', 'automatska svetla', 'auto svetla', 'light sensor']],
  ['Senzori za kišu', ['senzor za kisu', 'senzor kise', 'rain sensor']],
  ['Parking senzori', [
    'parking senzor', 'park senzori', 'senzori za parkiranje', 'pdc',
    'parktronik', 'parktronic', 'prednji parking senzori', 'zadnji parking senzori',
    'prednji i zadnji parking senzori', 'parking senzori napred', 'parking senzori nazad',
    'parking senzori napred i nazad', 'pdc napred i nazad', 'pdc napred nazad',
    'parking senzori 360',
  ]],
  ['Webasto', ['webasto grejanje', 'nezavisno grejanje', 'dodatno grejanje kabine', 'standheizung']],
  ['Krovni nosač', ['krovni nosaci', 'krovne sine', 'sine na krovu', 'roof rails']],
  ['Kuka za vuču', ['kuka', 'euro kuka', 'fabricka kuka', 'sklopiva kuka', 'elektricna kuka', 'vucna kuka', 'tow bar']],
  ['Aluminijumske felne', ['alu felne', 'alu felge', 'aluminijumske felge', 'aluminijumski naplaci', 'alloy wheels']],
  ['Navigacija', ['gps navigacija', 'fabricka navigacija', 'satelitska navigacija', 'velika navigacija', 'navi', 'gps']],
  ['Bluetooth', ['blutut', 'bluetooth konekcija', 'bt audio']],
  ['Radio/Kasetofon', ['kasetofon']],
  ['Radio CD', ['cd radio', 'cd plejer', 'cd player']],
  ['CD changer', ['cd sarzer', 'sarzer']],
  ['DVD/TV', ['dvd', 'dvd plejer', 'tv tuner']],
  ['LED prednja svetla', [
    'prednja led svetla', 'led svetla prednja', 'led farovi', 'prednji led farovi',
    'full led farovi', 'led kratka i duga svetla', 'led glavna svetla', 'led headlights',
  ]],
  ['LED zadnja svetla', [
    'zadnja led svetla', 'led svetla zadnja', 'led stop svetla', 'led stopovi',
    'led zadnji farovi', 'led stoplampe', 'led taillights', 'zadnji led farovi',
  ]],
  ['Grejači vetrobranskog stakla', ['grejac vetrobrana', 'grejanje vetrobranskog stakla', 'grejanje soferke', 'grejana sofersajbna', 'grejaci sofersajbne', 'grejac prednjeg stakla']],
  ['Automatsko parkiranje', ['samoparkiranje', 'sistem za automatsko parkiranje', 'park assist', 'parking assist', 'auto park', 'inteligentno parkiranje']],
  ['Kamera', [
    'parking kamera', 'rikverc kamera', 'zadnja kamera', 'kamera za voznju unazad',
    'kamera za parkiranje', 'kamera unazad', 'rear view camera', 'rear camera',
    'backup camera', 'reversing camera',
  ]],
  ['Hands free', ['handsfree', 'hendsfri']],
  ['Adaptivna svetla', ['adaptivni farovi', 'dinamicka svetla', 'pracenje krivine', 'svetla koja prate krivinu', 'cornering lights', 'afs', 'adaptivni led farovi']],
  ['Head-up display', ['head up', 'hud', 'projekcija na vetrobranu', 'headup display', 'head up displej']],
  ['ISOFIX sistem', ['isofix', 'izofiks', 'isofix prikljucci', 'isofix sedista']],
  ['Start-stop sistem', ['start stop', 'auto start stop']],
  ['Naslon za ruku', ['naslon za ruke', 'prednji naslon za ruku', 'centralni naslon za ruku', 'sredisnji naslon za ruku']],
  ['Multimedija', ['multimedia', 'multimedijalni sistem']],
  ['Glasovne komande', ['glasovno upravljanje', 'voice control', 'glasovni asistent']],
  ['Prednja noćna kamera', ['nocna kamera', 'night vision', 'night view', 'termalna kamera']],
  ['Elektro sklopivi retrovizori', ['el sklopivi retrovizori', 'sklopivi retrovizori', 'preklopivi retrovizori', 'elektricno sklapanje retrovizora', 'el preklopivi retrovizori']],
  ['Memorija sedišta', ['sedista sa memorijom', 'memory seats', 'memorija vozacevog sedista', 'memorija prednjih sedista']],
  ['Masažna sedišta', ['masaza sedista', 'sedista sa masazom', 'masaza u sedistima']],
  ['Sportska sedišta', ['sport sedista', 'sportski sicevi', 'kadice', 's line sedista', 'm sport sedista']],
  ['Sportsko vešanje', ['sport vesanje', 'sportski ovjes', 's line vesanje', 'm sport vesanje', 'sportska suspenzija']],
  ['DPF filter', ['dpf', 'partikularni filter', 'fap filter', 'dpf fap']],
  ['Dnevna svetla', ['led dnevna svetla', 'dnevna led svetla', 'drl', 'daytime running lights']],
  ['Torba za skije', ['ski bag']],
  ['Upravljanje na sva četiri točka', ['upravljanje na 4 tocka', '4ws', 'zakretanje zadnjih tockova', 'upravljanje zadnjim tockovima']],
  ['Brisači prednjih farova', ['prskalice farova', 'pranje farova', 'peraci farova']],
  ['360 kamera', ['kamera 360', 'kamera 360 stepeni', '360 stepeni kamera', '360 kamere', 'kamere 360', 'surround view', 'area view', 'kamera oko vozila']],
  ['Fabrički ugrađeno dečije sedište', ['integrisano decije sediste', 'ugrađeno decije sediste']],
  ['Ekran na dodir', ['touch screen', 'touchscreen', 'ekran osetljiv na dodir', 'tac skrin', 'touch displej']],
  ['Kožni volan', ['volan u kozi', 'koza na volanu']],
  ['Volan u kombinaciji drvo/koža', ['volan drvo koza', 'drvo koza volan']],
  ['Grejanje volana', ['grejani volan', 'grejac volana']],
  ['Elektro zatvaranje prtljažnika', ['el zatvaranje prtljaznika', 'elektricno zatvaranje prtljaznika', 'el zatvaranje gepeka', 'elektricno zatvaranje gepeka']],
  ['Zavesice na zadnjim prozorima', ['zavesice na prozorima', 'zadnje zavesice', 'roletne na zadnjim prozorima']],
  ['Privlačenje vrata pri zatvaranju', ['soft close', 'vakum vrata', 'vakuum vrata', 'soft close vrata']],
  ['USB', ['usb prikljucak', 'usb port', 'usb ulaz', 'usb c']],
  ['Paljenje bez ključa', ['keyless start', 'paljenje na dugme', 'start dugme', 'start stop dugme', 'push start', 'start engine dugme', 'pokretanje bez kljuca']],
  ['Hard disk', ['hdd', 'interna memorija', 'jukebox']],
  ['Ventilacija sedišta', ['hladjenje sedista', 'ventilisana sedista', 'klimatizovana sedista']],
  ['Vazdušno vešanje', ['vazdusni ovjes', 'airmatic', 'pneumatsko vesanje', 'vazdusni jastuci vesanje']],
  ['Ambijentalno osvetljenje', ['ambijentalna rasveta', 'ambient light', 'ambient lighting', 'ambijentalno svetlo']],
  ['Subwoofer', ['vufer', 'sabvufer']],
  ['MP3', ['mp3 plejer', 'mp3 player']],
  ['Digitalni radio', ['dab', 'dab radio', 'dab+', 'dab tuner']],
  ['Utičnica od 12V', ['uticnica 12v', '12v uticnica', 'uticnica 12 v', 'uticnica od 12 v']],
  ['Elektro otvaranje prtljažnika', ['el otvaranje prtljaznika', 'elektricno otvaranje prtljaznika', 'el otvaranje gepeka', 'elektricno otvaranje gepeka']],
  ['Zaključavanje diferencijala', ['blokada diferencijala', 'sper diferencijal', 'diff lock']],
  ['Otvor za skije', ['prolaz za skije', 'skijaski otvor']],
  ['Podešavanje volana po visini', ['volan podesiv po visini', 'podesiv volan po visini', 'podesavanje volana po visini i dubini']],
  ['Ostava sa hlađenjem', ['hladjena kaseta', 'hladjenje kasete', 'kaseta sa hladjenjem', 'frizider u kaseti']],
  ['Držači za čaše', ['drzac za case', 'cup holder', 'cup holders']],
  ['Ručice za menjanje brzina na volanu', ['f1 menjac', 'f1 saltanje', 'saltalice na volanu', 'polugice na volanu', 'paddle shifters', 'komande menjaca na volanu', 'tiptronic na volanu']],
  ['Retrovizor se obara pri rikvercu', ['obaranje retrovizora pri rikvercu', 'spustanje retrovizora pri rikvercu']],
  ['Automatsko zatamnjivanje retrovizora', ['samozatamnjujuci retrovizor', 'samozatamnjujuci retrovizori', 'elektrohromatski retrovizor']],
  ['Rezervni točak', ['rezervna guma', 'copavac']],
  ['Indikator niskog pritiska u gumama', ['kontrola pritiska u gumama', 'senzor pritiska u gumama', 'senzori pritiska u gumama', 'pritisak u gumama', 'tpms']],
  ['Keramičke kočnice', ['karbon keramicke kocnice', 'keramicki diskovi']],
  ['Elektronska ručna kočnica', ['elektricna rucna', 'elektronska rucna', 'el rucna kocnica', 'elektricna rucna kocnica', 'epb', 'auto hold']],
  ['Asistencija za kretanje na uzbrdici', ['pomoc pri kretanju na uzbrdici', 'asistencija na uzbrdici', 'hill holder', 'hill assist', 'hill start assist']],
  ['AUX konekcija', ['aux', 'aux ulaz', 'aux prikljucak']],
  ['Modovi vožnje', ['rezimi voznje', 'izbor moda voznje', 'drive select', 'driving modes', 'dna modovi']],
  ['Postolje za bežično punjenje telefona', ['bezicno punjenje telefona', 'bezicni punjac', 'wireless charging', 'indukciono punjenje']],
  ['Apple CarPlay', ['carplay', 'car play', 'bežični apple carplay', 'bezicni apple carplay']],
  ['Android Auto', ['androidauto', 'bezicni android auto']],
  ['Autonomna vožnja', ['autopilot', 'travel assist', 'poluautonomna voznja']],
  ['Virtuelna tabla', ['virtualna tabla', 'virtual cockpit', 'virtuelni kokpit', 'digitalna tabla', 'digitalni kokpit', 'digitalna instrument tabla', 'live cockpit', 'active info display']],
  ['Matrix farovi', ['matrix led', 'matrix led farovi', 'led matrix', 'led matrix farovi', 'matrix svetla', 'iq light', 'multibeam led', 'hd matrix']],

  // ── Condition / features ───────────────────────────────────────────────────
  ['Prvi vlasnik', ['1 vlasnik', '1. vlasnik', 'od prvog vlasnika']],
  ['Kupljen nov u Srbiji', ['kupljen u srbiji', 'kupljen nov u srb']],
  ['Garažiran', ['garazirano vozilo', 'uvek garaziran']],
  ['Servisna knjižica', ['servisna knjiga', 'elektronska servisna knjizica', 'kompletna servisna istorija', 'servisna istorija']],
  ['Rezervni ključ', ['dva kljuca', '2 kljuca', 'oba kljuca', 'dupli kljuc']],
  ['Prilagođeno invalidima', ['prilagodjen za invalide']],
  ['Vozilo auto škole', ['auto skola']],
];

for (const [label, aliases] of SYNONYMS) {
  for (const alias of aliases) {
    registerMatchedRule(alias, [label]);
  }
}

// 3. Compound phrases (1 pasted phrase -> 2 deterministic catalog items)
const COMPOUND_RULES: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['led prednja i zadnja svetla', ['LED prednja svetla', 'LED zadnja svetla']],
  ['prednja i zadnja led svetla', ['LED prednja svetla', 'LED zadnja svetla']],
  ['led svetla napred i nazad', ['LED prednja svetla', 'LED zadnja svetla']],
  ['led farovi i zadnja led svetla', ['LED prednja svetla', 'LED zadnja svetla']],
  ['elektro otvaranje i zatvaranje prtljaznika', ['Elektro otvaranje prtljažnika', 'Elektro zatvaranje prtljažnika']],
  ['el otvaranje i zatvaranje prtljaznika', ['Elektro otvaranje prtljažnika', 'Elektro zatvaranje prtljažnika']],
  ['elektro otvaranje i zatvaranje gepeka', ['Elektro otvaranje prtljažnika', 'Elektro zatvaranje prtljažnika']],
  ['el otvaranje i zatvaranje gepeka', ['Elektro otvaranje prtljažnika', 'Elektro zatvaranje prtljažnika']],
  ['otvaranje i zatvaranje gepeka na dugme', ['Elektro otvaranje prtljažnika', 'Elektro zatvaranje prtljažnika']],
  ['senzori za kisu i svetla', ['Senzori za kišu', 'Senzori za svetla']],
  ['senzori za svetla i kisu', ['Senzori za svetla', 'Senzori za kišu']],
  ['senzor kise i svetla', ['Senzori za kišu', 'Senzori za svetla']],
  ['senzor svetla i kise', ['Senzori za svetla', 'Senzori za kišu']],
  ['senzori za kisu i svetlo', ['Senzori za kišu', 'Senzori za svetla']],
  ['senzor za svetlo i kisu', ['Senzori za svetla', 'Senzori za kišu']],
  ['airbag za vozaca i suvozaca', ['Airbag za vozača', 'Airbag za suvozača']],
  ['vozacev i suvozacev airbag', ['Airbag za vozača', 'Airbag za suvozača']],
  ['prednji airbagovi', ['Airbag za vozača', 'Airbag za suvozača']],
  ['prednji vazdusni jastuci', ['Airbag za vozača', 'Airbag za suvozača']],
  ['ulazak i paljenje bez kljuca', ['Ulazak bez ključa', 'Paljenje bez ključa']],
  ['paljenje i ulazak bez kljuca', ['Paljenje bez ključa', 'Ulazak bez ključa']],
  ['keyless entry go', ['Ulazak bez ključa', 'Paljenje bez ključa']],
  ['keyless entry and go', ['Ulazak bez ključa', 'Paljenje bez ključa']],
  ['keyless entry start', ['Ulazak bez ključa', 'Paljenje bez ključa']],
  ['keyless go and entry', ['Ulazak bez ključa', 'Paljenje bez ključa']],
  ['centralno i daljinsko zakljucavanje', ['Centralno zaključavanje', 'Daljinsko zaključavanje']],
  ['centralno sa daljinskim', ['Centralno zaključavanje', 'Daljinsko zaključavanje']],
  ['centralna brava sa daljinskim', ['Centralno zaključavanje', 'Daljinsko zaključavanje']],
  ['grejanje i ventilacija sedista', ['Grejanje sedišta', 'Ventilacija sedišta']],
  ['grejanje i hladjenje sedista', ['Grejanje sedišta', 'Ventilacija sedišta']],
  ['grejanje sedista i volana', ['Grejanje sedišta', 'Grejanje volana']],
  ['grejanje sedista volana', ['Grejanje sedišta', 'Grejanje volana']],
  ['grejanje volana i sedista', ['Grejanje volana', 'Grejanje sedišta']],
  ['grejanje volana sedista', ['Grejanje volana', 'Grejanje sedišta']],
  ['keyless entry keyless go', ['Ulazak bez ključa', 'Paljenje bez ključa']],
  ['apple carplay i android auto', ['Apple CarPlay', 'Android Auto']],
  ['carplay i android auto', ['Apple CarPlay', 'Android Auto']],
  ['android auto i apple carplay', ['Android Auto', 'Apple CarPlay']],
  ['usb i aux', ['USB', 'AUX konekcija']],
  ['aux i usb', ['AUX konekcija', 'USB']],
  ['parking senzori i kamera', ['Parking senzori', 'Kamera']],
  ['parking senzori sa kamerom', ['Parking senzori', 'Kamera']],
  ['elektricni i grejani retrovizori', ['Električni retrovizori', 'Grejači retrovizora']],
  ['el retrovizori sa grejacima', ['Električni retrovizori', 'Grejači retrovizora']],
  ['elektricni i sklopivi retrovizori', ['Električni retrovizori', 'Elektro sklopivi retrovizori']],
  ['el sklopivi retrovizori sa grejacima', ['Elektro sklopivi retrovizori', 'Grejači retrovizora']],
];

for (const [phrase, targets] of COMPOUND_RULES) {
  registerMatchedRule(phrase, targets);
}

// 4. Ambiguous phrases (never auto-checked; shown below for manual verification)
const AMBIGUOUS_RULES: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['led svetla', ['LED prednja svetla', 'LED zadnja svetla']],
  ['full led', ['LED prednja svetla', 'LED zadnja svetla']],
  ['full led svetla', ['LED prednja svetla', 'LED zadnja svetla']],
  ['led', ['LED prednja svetla', 'LED zadnja svetla']],
  ['keyless', ['Ulazak bez ključa', 'Paljenje bez ključa']],
  ['keyless go', ['Ulazak bez ključa', 'Paljenje bez ključa']],
  ['keyless sistem', ['Ulazak bez ključa', 'Paljenje bez ključa']],
  ['bez kljuca', ['Ulazak bez ključa', 'Paljenje bez ključa']],
  ['airbag', ['Airbag za vozača', 'Airbag za suvozača', 'Bočni airbag', 'Vazdušni jastuci za kolena']],
  ['airbagovi', ['Airbag za vozača', 'Airbag za suvozača', 'Bočni airbag', 'Vazdušni jastuci za kolena']],
  ['vazdusni jastuci', ['Airbag za vozača', 'Airbag za suvozača', 'Bočni airbag', 'Vazdušni jastuci za kolena']],
  ['elektro gepek', ['Elektro otvaranje prtljažnika', 'Elektro zatvaranje prtljažnika']],
  ['el gepek', ['Elektro otvaranje prtljažnika', 'Elektro zatvaranje prtljažnika']],
  ['elektricni gepek', ['Elektro otvaranje prtljažnika', 'Elektro zatvaranje prtljažnika']],
  ['elektro prtljaznik', ['Elektro otvaranje prtljažnika', 'Elektro zatvaranje prtljažnika']],
  ['elektricni prtljaznik', ['Elektro otvaranje prtljažnika', 'Elektro zatvaranje prtljažnika']],
  ['prednja kamera', ['Kamera', '360 kamera', 'Prednja noćna kamera']],
  ['kamere', ['Kamera', '360 kamera', 'Prednja noćna kamera']],
  ['park pilot', ['Parking senzori', 'Automatsko parkiranje']],
  ['parking pilot', ['Parking senzori', 'Automatsko parkiranje']],
  ['parking pomoc', ['Parking senzori', 'Automatsko parkiranje']],
  ['pomoc pri parkiranju', ['Parking senzori', 'Automatsko parkiranje']],
  ['senzori', ['Parking senzori', 'Senzori za svetla', 'Senzori za kišu', 'Senzor mrtvog ugla']],
  ['radio', ['Radio CD', 'Radio/Kasetofon', 'Digitalni radio']],
  ['zastita', ['Mehanička zaštita', 'OBD zaštita']],
];

for (const [phrase, suggestions] of AMBIGUOUS_RULES) {
  registerAmbiguousRule(phrase, suggestions);
}

// 5. Blockers to prevent false partial extraction inside unrelated phrases
const BLOCKED_PHRASES: readonly string[] = [
  'kamera za citanje znakova',
  'kamera za citanje saobracajnih znakova',
  'kamera za prepoznavanje znakova',
  'kamera za prepoznavanje saobracajnih znakova',
  'kamera za saobracajne znakove',
  'kamera za pracenje trake',
  'kamera za snimanje voznje',
  'dash cam',
  'dashcam',
  'dash kamera',
  'led osvetljenje enterijera',
  'led osvetljenje kabine',
  'led osvetljenje tablice',
  'led migavci',
];

for (const phrase of BLOCKED_PHRASES) {
  registerBlockedRule(phrase);
}

// Sort all rules by token count descending, then normalized phrase length descending
const SORTED_RULES: readonly PatternRule[] = Array.from(RULES_BY_KEY.values()).sort((a, b) => {
  if (b.tokens.length !== a.tokens.length) {
    return b.tokens.length - a.tokens.length;
  }
  return b.key.length - a.key.length;
});

const RULES_BY_FIRST_TOKEN = new Map<string, PatternRule[]>();
for (const rule of SORTED_RULES) {
  const first = rule.tokens[0];
  const existing = RULES_BY_FIRST_TOKEN.get(first);
  if (existing) {
    existing.push(rule);
  } else {
    RULES_BY_FIRST_TOKEN.set(first, [rule]);
  }
}

// ─── Segmentation & camelCase splitting ──────────────────────────────────────

const IGNORED_SECTION_HEADERS = new Set([
  'oprema',
  'dodatna oprema',
  'sigurnost',
  'bezbednost',
  'stanje',
  'stanje vozila',
  'ostalo',
  'ostala oprema',
  'spisak opreme',
  'karakteristike',
  'paket opreme',
  'komfor',
]);

const CONNECTOR_TOKENS = new Set([
  'i', 'sa', 'u', 'na', 'za', 'od', 'po', 'and', 'with', 'plus',
]);

const PRESERVED_CAMEL_REGEX =
  /(?:CarPlay|AndroidAuto|BiXenon|ParkPilot|KeylessGo|SoftClose|TouchScreen|AirMatic|MultiBeam|LiveCockpit|AutoHold|ActiveInfo)/gi;

function splitJoinedCamelCase(segment: string): string {
  const protectedRanges: Array<{ start: number; end: number }> = [];
  PRESERVED_CAMEL_REGEX.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = PRESERVED_CAMEL_REGEX.exec(segment)) !== null) {
    protectedRanges.push({ start: m.index, end: m.index + m[0].length });
  }

  // Replace lower-to-upper transitions except inside preserved camelCase tokens,
  // and separate glued "360 kamera" or uppercase acronyms (e.g. "ABSESP").
  return segment
    .replace(/([a-zčćšžđа-яђјљњћџ])([A-ZČĆŠŽĐА-ЯЂЈЉЊЋЏ])/g, (full, left, right, offset: number) => {
      const insidePreserved = protectedRanges.some(
        (range) => offset >= range.start && offset + 1 < range.end,
      );
      if (insidePreserved) {
        return full;
      }
      return `${left}\n${right}`;
    })
    .replace(/([a-zčćšžđа-яђјљњћџ])(360\s*kamera)/gi, '$1\n$2')
    .replace(/(ABS|ESP|ASR|OBD|USB|AUX|MP3|DVD\/TV|12V)(?=[A-ZČĆŠŽĐА-ЯЂЈЉЊЋЏ])/g, '$1\n');
}

function cleanSegmentEdges(segment: string): string {
  let cleaned = segment
    .replace(/^[\s•·▪▫▸►‣⁃◦✔✓✅☑★☆\-–—*+]+/, '')
    .trim();

  if (!/^\d+[.)]\s*vlasnik\b/i.test(cleaned)) {
    cleaned = cleaned.replace(/^\d+[.)]\s+/, '');
  }

  return cleaned
    .replace(/[:.;,\s]+$/, '')
    .trim();
}

function preSegmentInput(text: string): string[] {
  const initialChunks = text
    .split(/(?:\r?\n|\t| {2,}|[,;|•·▪▫▸►‣⁃◦✔✓✅☑★☆])+/g)
    .map(cleanSegmentEdges)
    .filter(Boolean);

  const expanded: string[] = [];
  for (const chunk of initialChunks) {
    const norm = normalizeEquipmentText(chunk);
    if (!norm || IGNORED_SECTION_HEADERS.has(norm)) {
      continue;
    }

    // If the whole chunk already maps to a single rule, keep it intact (protects e.g. Apple CarPlay)
    if (RULES_BY_KEY.has(norm)) {
      expanded.push(chunk);
      continue;
    }

    const camelSplit = splitJoinedCamelCase(chunk);
    if (camelSplit !== chunk) {
      const subParts = camelSplit
        .split('\n')
        .map(cleanSegmentEdges)
        .filter((part) => {
          const partNorm = normalizeEquipmentText(part);
          return Boolean(partNorm) && !IGNORED_SECTION_HEADERS.has(partNorm);
        });
      expanded.push(...subParts);
    } else {
      expanded.push(chunk);
    }
  }

  return expanded;
}

// ─── Token-span matching engine ──────────────────────────────────────────────

function tokensMatchRule(tokens: readonly TextToken[], startIndex: number, rule: PatternRule): boolean {
  if (startIndex + rule.tokens.length > tokens.length) return false;
  for (let i = 0; i < rule.tokens.length; i++) {
    if (tokens[startIndex + i].norm !== rule.tokens[i]) return false;
  }
  return true;
}

const NEGATION_TOKENS = new Set(['bez', 'nema', 'nije']);
const WHEEL_SIZE_QUALIFIER_RE = /^(?:r)?(?:1[4-9]|2[0-4])(?:\s*(?:coli|cola|col|inch|inca))?$/i;

function isNegatedAt(tokens: readonly TextToken[], startIndex: number, rule: PatternRule): boolean {
  if (startIndex === 0) return false;
  if (NEGATION_TOKENS.has(rule.tokens[0])) return false;
  return NEGATION_TOKENS.has(tokens[startIndex - 1].norm);
}

interface ScanBuckets {
  readonly matched: EquipmentCatalogItem[];
  readonly ambiguous: AmbiguousEquipmentItem[];
  readonly unrecognized: string[];
}

function scanSubSegment(subSegment: string, buckets: ScanBuckets): void {
  const cleaned = cleanSegmentEdges(subSegment);
  if (!cleaned) return;

  const normWhole = normalizeEquipmentText(cleaned);
  if (!normWhole || IGNORED_SECTION_HEADERS.has(normWhole)) return;

  const tokens = tokenizeSegment(cleaned);
  if (tokens.length === 0) return;

  // 1. Exact whole-segment match first
  const wholeKey = tokens.map((t) => t.norm).join(' ');
  const exactRule = RULES_BY_KEY.get(wholeKey);
  if (exactRule) {
    if (exactRule.kind === 'matched') {
      buckets.matched.push(...exactRule.items);
    } else if (exactRule.kind === 'ambiguous') {
      buckets.ambiguous.push({ raw: cleaned, suggestions: exactRule.suggestions });
    } else {
      buckets.unrecognized.push(cleaned);
    }
    return;
  }

  // 2. If the segment contains slash/plus/ampersand separators, try splitting by them
  if (/[+/&]/.test(cleaned)) {
    const slashParts = cleaned
      .split(/\s*[+/&]\s*/)
      .map(cleanSegmentEdges)
      .filter(Boolean);
    if (slashParts.length > 1) {
      for (const part of slashParts) {
        scanSubSegment(part, buckets);
      }
      return;
    }
  }

  // 3. Longest-match-first non-overlapping token-span scan
  let cursor = 0;
  let unrecognizedStartIndex: number | null = null;
  let hasAlloyMatchInSegment = false;
  const segmentUnrecognized: string[] = [];

  const flushUnrecognized = (endExclusive: number) => {
    if (unrecognizedStartIndex === null) return;
    const spanTokens = tokens.slice(unrecognizedStartIndex, endExclusive);
    // Drop standalone connector words left between recognized items (e.g., "i", "sa")
    let firstReal = 0;
    while (firstReal < spanTokens.length && CONNECTOR_TOKENS.has(spanTokens[firstReal].norm)) {
      firstReal++;
    }
    let lastReal = spanTokens.length - 1;
    while (lastReal >= firstReal && CONNECTOR_TOKENS.has(spanTokens[lastReal].norm)) {
      lastReal--;
    }
    if (firstReal <= lastReal) {
      const sliceStart = spanTokens[firstReal].start;
      const sliceEnd = spanTokens[lastReal].end;
      const rawSlice = cleanSegmentEdges(cleaned.slice(sliceStart, sliceEnd));
      if (rawSlice && !IGNORED_SECTION_HEADERS.has(normalizeEquipmentText(rawSlice))) {
        segmentUnrecognized.push(rawSlice);
      }
    }
    unrecognizedStartIndex = null;
  };

  while (cursor < tokens.length) {
    const candidates = RULES_BY_FIRST_TOKEN.get(tokens[cursor].norm);
    let matchedRule: PatternRule | undefined;

    if (candidates) {
      for (const rule of candidates) {
        if (tokensMatchRule(tokens, cursor, rule) && !isNegatedAt(tokens, cursor, rule)) {
          matchedRule = rule;
          break;
        }
      }
    }

    if (matchedRule) {
      if (matchedRule.kind === 'blocked') {
        if (unrecognizedStartIndex === null) {
          unrecognizedStartIndex = cursor;
        }
        cursor += matchedRule.tokens.length;
        continue;
      }

      flushUnrecognized(cursor);
      if (matchedRule.kind === 'matched') {
        if (matchedRule.items.some((item) => item.label === 'Aluminijumske felne')) {
          hasAlloyMatchInSegment = true;
        }
        buckets.matched.push(...matchedRule.items);
      } else {
        const spanTokens = tokens.slice(cursor, cursor + matchedRule.tokens.length);
        const rawSlice = cleanSegmentEdges(
          cleaned.slice(spanTokens[0].start, spanTokens[spanTokens.length - 1].end),
        );
        buckets.ambiguous.push({
          raw: rawSlice || cleaned,
          suggestions: matchedRule.suggestions,
        });
      }
      cursor += matchedRule.tokens.length;
    } else {
      if (unrecognizedStartIndex === null) {
        unrecognizedStartIndex = cursor;
      }
      cursor += 1;
    }
  }

  flushUnrecognized(tokens.length);

  for (const rawSlice of segmentUnrecognized) {
    const normSlice = normalizeEquipmentText(rawSlice);
    if (hasAlloyMatchInSegment && WHEEL_SIZE_QUALIFIER_RE.test(normSlice)) {
      continue;
    }
    buckets.unrecognized.push(rawSlice);
  }
}

// ─── Public API ──────────────────────────────────────────────────────────────

export function parsePastedEquipment(input: string): EquipmentParseResult {
  const buckets: ScanBuckets = {
    matched: [],
    ambiguous: [],
    unrecognized: [],
  };

  if (!input || !input.trim()) {
    return buckets;
  }

  const segments = preSegmentInput(input);
  for (const segment of segments) {
    scanSubSegment(segment, buckets);
  }

  // Deduplicate preserving first-seen order
  const seenMatched = new Set<string>();
  const matched: EquipmentCatalogItem[] = [];
  for (const item of buckets.matched) {
    const key = `${item.group}:${item.label}`;
    if (!seenMatched.has(key)) {
      seenMatched.add(key);
      matched.push(item);
    }
  }

  const seenAmbiguous = new Set<string>();
  const ambiguous: AmbiguousEquipmentItem[] = [];
  for (const entry of buckets.ambiguous) {
    const key = normalizeEquipmentText(entry.raw);
    if (key && !seenAmbiguous.has(key)) {
      seenAmbiguous.add(key);
      ambiguous.push(entry);
    }
  }

  const seenUnrecognized = new Set<string>();
  const unrecognized: string[] = [];
  for (const raw of buckets.unrecognized) {
    const key = normalizeEquipmentText(raw);
    if (key && !seenUnrecognized.has(key)) {
      seenUnrecognized.add(key);
      unrecognized.push(raw);
    }
  }

  return { matched, ambiguous, unrecognized };
}

export function mergeRecognizedEquipment(
  current: EquipmentSelectionState,
  matched: readonly EquipmentCatalogItem[],
): EquipmentMergeResult {
  const nextEquipment = [...current.equipment];
  const nextSafety = [...current.safetyFeatures];
  const nextFeatures = [...current.features];

  const equipmentSet = new Set(nextEquipment);
  const safetySet = new Set(nextSafety);
  const featuresSet = new Set(nextFeatures);

  const newlyAdded: EquipmentCatalogItem[] = [];
  const alreadySelected: EquipmentCatalogItem[] = [];
  const seenInBatch = new Set<string>();

  for (const item of matched) {
    const key = `${item.group}:${item.label}`;
    if (seenInBatch.has(key)) continue;
    seenInBatch.add(key);

    if (item.group === 'equipment') {
      if (equipmentSet.has(item.label)) {
        alreadySelected.push(item);
      } else {
        equipmentSet.add(item.label);
        nextEquipment.push(item.label);
        newlyAdded.push(item);
      }
    } else if (item.group === 'safetyFeatures') {
      if (safetySet.has(item.label)) {
        alreadySelected.push(item);
      } else {
        safetySet.add(item.label);
        nextSafety.push(item.label);
        newlyAdded.push(item);
      }
    } else {
      if (featuresSet.has(item.label)) {
        alreadySelected.push(item);
      } else {
        featuresSet.add(item.label);
        nextFeatures.push(item.label);
        newlyAdded.push(item);
      }
    }
  }

  return {
    equipment: nextEquipment,
    safetyFeatures: nextSafety,
    features: nextFeatures,
    newlyAdded,
    alreadySelected,
  };
}
