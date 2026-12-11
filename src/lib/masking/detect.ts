import {
  centuryFromGenderDigit,
  isForeignResidentGender,
  isKoreanCitizenGender,
  isValidCivilDate,
  isValidLuhn,
} from "@/lib/masking/checksum";
import type { DetectedMatch } from "@/lib/masking/types";

export const PLACEHOLDER_PATTERN = /\[[\p{L}\p{N}_]+_\d+\]/gu;

const DRIVER_AREA = /^(1[1-9]|2[0-8])$/;
const REGION =
  "서울특별시|부산광역시|대구광역시|인천광역시|광주광역시|대전광역시|울산광역시|세종특별자치시|경기도|강원특별자치도|강원도|충청북도|충청남도|전북특별자치도|전라북도|전라남도|경상북도|경상남도|제주특별자치도|서울시|부산시|대구시|인천시|광주시|대전시|울산시|세종시|경기|강원|충북|충남|전북|전남|경북|경남|제주|서울|부산|대구|인천|광주|대전|울산|세종";
const NEXT_GEN_PASSPORT = /^(?:[A-Z]\d{3}[A-Z]\d{4})$/;
const LEGACY_PASSPORT = /^(?:[A-Z]{1,2}\d{7,8})$/;

function covered(
  spans: readonly [number, number][],
  start: number,
  end: number,
) {
  return spans.some(([from, to]) => start < to && end > from);
}

function placeholderSpans(text: string): [number, number][] {
  const spans: [number, number][] = [];
  const re = new RegExp(PLACEHOLDER_PATTERN.source, PLACEHOLDER_PATTERN.flags);
  for (const match of text.matchAll(re)) {
    spans.push([match.index, match.index + match[0].length]);
  }
  return spans;
}

function pushMatch(
  out: DetectedMatch[],
  occupied: [number, number][],
  match: DetectedMatch,
) {
  if (match.start >= match.end) return;
  if (covered(occupied, match.start, match.end)) return;
  out.push(match);
  occupied.push([match.start, match.end]);
}

/** 전각 숫자를 반각으로 바꾸고, 탐지 인덱스를 원문 위치로 되돌린다. */
function normalizeDetectText(text: string): {
  text: string;
  map: number[];
} {
  const chars: string[] = [];
  const map: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0xff10 && code <= 0xff19) {
      chars.push(String.fromCharCode(code - 0xff10 + 0x30));
    } else {
      chars.push(text[i]);
    }
    map.push(i);
  }
  return { text: chars.join(""), map };
}

function originalSpan(
  map: number[],
  start: number,
  length: number,
): { start: number; end: number } {
  const from = map[start] ?? start;
  const last = map[start + length - 1] ?? from + length - 1;
  return { start: from, end: last + 1 };
}

function isValidRegistrationNumber(digits: string, citizen: boolean): boolean {
  if (!/^\d{13}$/.test(digits)) return false;
  const gender = digits[6];
  if (!/[1-8]/.test(gender)) return false;
  const century = centuryFromGenderDigit(gender);
  if (!century) return false;
  if (citizen && !isKoreanCitizenGender(gender)) return false;
  if (!citizen && !isForeignResidentGender(gender)) return false;
  return isValidCivilDate(
    Number(digits.slice(0, 2)),
    Number(digits.slice(2, 4)),
    Number(digits.slice(4, 6)),
    century,
  );
}

function collectRegistration(
  text: string,
  map: number[],
  occupied: [number, number][],
  out: DetectedMatch[],
  original: string,
  citizen: boolean,
) {
  const re = /(?<!\d)(\d{6})[\s-]?([1-8]\d{6})(?!\d)/g;
  for (const match of text.matchAll(re)) {
    const digits = `${match[1]}${match[2]}`;
    if (!isValidRegistrationNumber(digits, citizen)) continue;
    const span = originalSpan(map, match.index, match[0].length);
    pushMatch(out, occupied, {
      start: span.start,
      end: span.end,
      value: original.slice(span.start, span.end),
      type: citizen ? "주민번호" : "외국인등록번호",
      required: true,
    });
  }
}

function collectPassports(
  text: string,
  map: number[],
  occupied: [number, number][],
  out: DetectedMatch[],
  original: string,
) {
  const labeled =
    /여권\s*(?:번호)?\s*[:：]?\s*([A-Z]{1,2}\d{7,8}|[A-Z]\d{3}[A-Z]\d{4})/gi;
  for (const match of text.matchAll(labeled)) {
    const value = match[1];
    const offset = match[0].toUpperCase().lastIndexOf(value.toUpperCase());
    const startNorm = match.index + offset;
    const span = originalSpan(map, startNorm, value.length);
    pushMatch(out, occupied, {
      start: span.start,
      end: span.end,
      value: original.slice(span.start, span.end),
      type: "여권번호",
      required: true,
    });
  }

  const korean = /(?<![A-Z0-9])([MSRDG])(\d{8})(?![A-Z0-9])/g;
  for (const match of text.matchAll(korean)) {
    const span = originalSpan(map, match.index, match[0].length);
    pushMatch(out, occupied, {
      start: span.start,
      end: span.end,
      value: original.slice(span.start, span.end),
      type: "여권번호",
      required: true,
    });
  }

  const nextGen = /(?<![A-Z0-9])([A-Z]\d{3}[A-Z]\d{4})(?![A-Z0-9])/g;
  for (const match of text.matchAll(nextGen)) {
    if (!NEXT_GEN_PASSPORT.test(match[1])) continue;
    const span = originalSpan(map, match.index, match[0].length);
    pushMatch(out, occupied, {
      start: span.start,
      end: span.end,
      value: original.slice(span.start, span.end),
      type: "여권번호",
      required: true,
    });
  }
}

function collectDriverLicenses(
  text: string,
  map: number[],
  occupied: [number, number][],
  out: DetectedMatch[],
  original: string,
) {
  const re = /(?<!\d)(\d{2})-(\d{2})-(\d{6})-(\d{2})(?!\d)/g;
  for (const match of text.matchAll(re)) {
    if (!DRIVER_AREA.test(match[1])) continue;
    const span = originalSpan(map, match.index, match[0].length);
    pushMatch(out, occupied, {
      start: span.start,
      end: span.end,
      value: original.slice(span.start, span.end),
      type: "운전면허번호",
      required: true,
    });
  }
}

function collectPasswords(
  text: string,
  map: number[],
  occupied: [number, number][],
  out: DetectedMatch[],
  original: string,
) {
  const re =
    /(?:계정\s*)?(?:비밀번호|패스워드|password|passwd|pwd)\s*[:：=]\s*(\S{4,64})/gi;
  for (const match of text.matchAll(re)) {
    const value = match[1];
    if (/[가-힣]/.test(value) && value.length > 24) continue;
    const startNorm = match.index + match[0].length - value.length;
    const span = originalSpan(map, startNorm, value.length);
    pushMatch(out, occupied, {
      start: span.start,
      end: span.end,
      value: original.slice(span.start, span.end),
      type: "계정비밀번호",
      required: true,
    });
  }
}

function collectSecrets(
  text: string,
  map: number[],
  occupied: [number, number][],
  out: DetectedMatch[],
  original: string,
) {
  const patterns: RegExp[] = [
    /sk\x2dant-[A-Za-z0-9\-_]{8,}/g,
    /sk\x2dproj-[A-Za-z0-9\-_]{8,}/g,
    /sk\x2d[A-Za-z0-9]{20,}/g,
    /github_pat_[A-Za-z0-9_]{20,}/g,
    /ghp_[A-Za-z0-9]{20,}/g,
    /AKIA[0-9A-Z]{16}/g,
    /xox[baprs]-[A-Za-z0-9-]{10,}/g,
    /Bearer\s+[A-Za-z0-9\-._~+/]+=*/g,
  ];
  for (const re of patterns) {
    for (const match of text.matchAll(re)) {
      const span = originalSpan(map, match.index, match[0].length);
      pushMatch(out, occupied, {
        start: span.start,
        end: span.end,
        value: original.slice(span.start, span.end),
        type: "인증키",
        required: true,
      });
    }
  }

  const labeled =
    /(?:api[_-]?key|secret[_-]?key|access[_-]?token|인증키|토큰)\s*[:：=]\s*([A-Za-z0-9_\-./+]{8,80})/gi;
  for (const match of text.matchAll(labeled)) {
    const value = match[1];
    const startNorm = match.index + match[0].length - value.length;
    const span = originalSpan(map, startNorm, value.length);
    pushMatch(out, occupied, {
      start: span.start,
      end: span.end,
      value: original.slice(span.start, span.end),
      type: "인증키",
      required: true,
    });
  }
}

function collectAddresses(
  text: string,
  map: number[],
  occupied: [number, number][],
  out: DetectedMatch[],
  original: string,
) {
  const unit = /(?<![가-힣0-9])(\d{1,4}\s*동\s*\d{1,4}\s*호)/g;
  for (const match of text.matchAll(unit)) {
    const span = originalSpan(map, match.index, match[1].length);
    pushMatch(out, occupied, {
      start: span.start,
      end: span.end,
      value: original.slice(span.start, span.end),
      type: "상세주소",
      required: true,
    });
  }

  const street = new RegExp(
    `(?:${REGION})\\s+[가-힣0-9]+(?:시|군|구)?\\s*[가-힣A-Za-z0-9]+(?:로|길)\\s*\\d{1,5}(?:-\\d{1,4})?(?:\\s*\\S{0,24}\\s*\\d{1,4}\\s*호)?`,
    "g",
  );
  for (const match of text.matchAll(street)) {
    if (match[0].length < 8) continue;
    const span = originalSpan(map, match.index, match[0].length);
    pushMatch(out, occupied, {
      start: span.start,
      end: span.end,
      value: original.slice(span.start, span.end),
      type: "상세주소",
      required: true,
    });
  }
}

function collectPhones(
  text: string,
  map: number[],
  occupied: [number, number][],
  out: DetectedMatch[],
  original: string,
) {
  const re = /(?<!\d)(01[016789])-?(\d{3,4})-?(\d{4})(?!\d)/g;
  for (const match of text.matchAll(re)) {
    const compact = `${match[1]}${match[2]}${match[3]}`;
    if (compact.length < 10 || compact.length > 11) continue;
    const span = originalSpan(map, match.index, match[0].length);
    pushMatch(out, occupied, {
      start: span.start,
      end: span.end,
      value: original.slice(span.start, span.end),
      type: "휴대전화번호",
      required: false,
    });
  }
}

function collectCards(
  text: string,
  map: number[],
  occupied: [number, number][],
  out: DetectedMatch[],
  original: string,
) {
  const grouped = /(?<!\d)([3-6]\d{3}(?:[ -]\d{4}){2,4})(?!\d)/g;
  for (const match of text.matchAll(grouped)) {
    const digits = match[1].replace(/[ -]/g, "");
    if (digits.length < 13 || digits.length > 19) continue;
    if (!isValidLuhn(digits)) continue;
    const span = originalSpan(map, match.index, match[1].length);
    pushMatch(out, occupied, {
      start: span.start,
      end: span.end,
      value: original.slice(span.start, span.end),
      type: "카드번호",
      required: false,
    });
  }

  const compact = /(?<!\d)([3-6]\d{15,18})(?!\d)/g;
  for (const match of text.matchAll(compact)) {
    if (!isValidLuhn(match[1])) continue;
    const span = originalSpan(map, match.index, match[1].length);
    pushMatch(out, occupied, {
      start: span.start,
      end: span.end,
      value: original.slice(span.start, span.end),
      type: "카드번호",
      required: false,
    });
  }
}

export function detectMatches(text: string): DetectedMatch[] {
  const { text: normalized, map } = normalizeDetectText(text);
  const occupied = placeholderSpans(normalized);
  const out: DetectedMatch[] = [];
  collectRegistration(normalized, map, occupied, out, text, true);
  collectRegistration(normalized, map, occupied, out, text, false);
  collectPassports(normalized, map, occupied, out, text);
  collectDriverLicenses(normalized, map, occupied, out, text);
  collectPasswords(normalized, map, occupied, out, text);
  collectSecrets(normalized, map, occupied, out, text);
  collectAddresses(normalized, map, occupied, out, text);
  collectPhones(normalized, map, occupied, out, text);
  collectCards(normalized, map, occupied, out, text);
  return out.sort((a, b) => a.start - b.start || b.end - a.end);
}

export function detectRequiredUnmasked(text: string): DetectedMatch[] {
  return detectMatches(text).filter((match) => match.required);
}

export function isPassportNumber(value: string) {
  const upper = value.toUpperCase();
  return LEGACY_PASSPORT.test(upper) || NEXT_GEN_PASSPORT.test(upper);
}
