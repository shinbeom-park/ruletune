const RRN_WEIGHTS = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5] as const;

function rrnCheckDigit(body12: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(body12[i]) * RRN_WEIGHTS[i];
  }
  return String((11 - (sum % 11)) % 10);
}

export function isValidCivilDate(
  yy: number,
  mm: number,
  dd: number,
  century: 1800 | 1900 | 2000,
): boolean {
  if (mm < 1 || mm > 12 || dd < 1) return false;
  const year = century + yy;
  const days = [
    31,
    isLeapYear(year) ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];
  return dd <= days[mm - 1];
}

function isLeapYear(year: number) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function centuryFromGenderDigit(
  digit: string,
): 1800 | 1900 | 2000 | null {
  switch (digit) {
    case "9":
    case "0":
      return 1800;
    case "1":
    case "2":
    case "5":
    case "6":
      return 1900;
    case "3":
    case "4":
    case "7":
    case "8":
      return 2000;
    default:
      return null;
  }
}

export function isKoreanCitizenGender(digit: string) {
  return "1234".includes(digit);
}

export function isForeignResidentGender(digit: string) {
  return "5678".includes(digit);
}

export function isValidLuhn(digits: string): boolean {
  if (!/^\d{13,19}$/.test(digits)) return false;
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

/** 테스트·픽스처용. 운영 경로에서 주민번호를 만들지 않는다. */
export function makeValidRrn(
  yyMMdd: string,
  gender: string,
  serial5: string,
): string {
  const body12 = `${yyMMdd}${gender}${serial5}`;
  return `${yyMMdd}-${gender}${serial5}${rrnCheckDigit(body12)}`;
}
