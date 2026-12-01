const RENT_CONCESSION_PATTERN =
  /(\b\d+(?:\.\d+)?\s*(?:week|weeks|wk|wks|month|months|mo|mos)\s+free\b|\b(?:week|weeks|month|months)\s+free\b|\bfree\s+(?:rent|month|months|week|weeks)\b|\b\d+\s*%\s*off\s+(?:base\s+)?rent\b|\b(?:half|50%)\s+off\s+rent\b|\boff\s+(?:base\s+)?rent\b|\brent\s+credit\b|\bbase\s+rent\b|\bconcession\b)/i;

const NON_RENT_ONLY_PATTERN =
  /(\$0\s*deposit|zero\s+deposit|no\s+deposit|deposit|admin|application|app\s*fee|fee|fees|waiv|waived|waive)/i;

const NUMBER_WORD_VALUES = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
};

const SPECIAL_NUMBER_PATTERN =
  "(?:\\d+(?:\\.\\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)";

function getSpecialText(value) {
  return String(value || "").trim();
}

function parseFirstMoneyValue(value) {
  const match = String(value || "").replace(/,/g, "").match(/\d+(?:\.\d+)?/);
  const parsedValue = Number(match?.[0] || 0);

  return Number.isFinite(parsedValue) ? parsedValue : 0;
}

function parseSpecialNumber(value) {
  const normalizedValue = String(value || "").trim().toLowerCase();

  if (NUMBER_WORD_VALUES[normalizedValue]) {
    return NUMBER_WORD_VALUES[normalizedValue];
  }

  const parsedValue = Number(normalizedValue);
  return Number.isFinite(parsedValue) ? parsedValue : 0;
}

function sumSpecialMatches(value, pattern) {
  return [...getSpecialText(value).matchAll(pattern)].reduce(
    (total, match) => total + parseSpecialNumber(match[1]),
    0
  );
}

export function getRentConcessionDetails(value) {
  const specialText = getSpecialText(value);
  const freeWeekPattern = new RegExp(
    `(${SPECIAL_NUMBER_PATTERN})\\s*\\+?\\s*(?:week|weeks|wk|wks)\\s+(?:of\\s+)?free`,
    "gi"
  );
  const freeMonthPattern = new RegExp(
    `(${SPECIAL_NUMBER_PATTERN})\\s*\\+?\\s*(?:month|months|mo|mos)\\s+(?:of\\s+)?free`,
    "gi"
  );
  const numericFreeWeeks = sumSpecialMatches(specialText, freeWeekPattern);
  const numericFreeMonths = sumSpecialMatches(specialText, freeMonthPattern);
  const firstMonthFree =
    numericFreeMonths === 0 && /\b(?:first|one)\s+month(?:'s)?\s+free\b/i.test(specialText)
      ? 1
      : 0;
  const halfMonthFree = /\b(?:half|50%)\s+off\s+(?:the\s+)?first\s+month(?:'s)?(?:\s+rent)?\b/i.test(
    specialText
  )
    ? 0.5
    : 0;
  const freeWeeks = numericFreeWeeks + (numericFreeMonths + firstMonthFree + halfMonthFree) * 4;
  const rentCredit = [...specialText.matchAll(
    /\$\s*([\d,]+(?:\.\d+)?)\s*(?:(?:off|credit)(?:\s+(?:base\s+)?rent)?|look[-\s]?and[-\s]?lease\s+(?:special|credit))/gi
  )].reduce((total, match) => total + Number(match[1].replace(/,/g, "")), 0);
  const percentageMatch = specialText.match(
    /(\d+(?:\.\d+)?)\s*%\s*(?:off(?:\s+(?:base\s+)?rent)?|(?:base\s+)?rent\s+discount|discount(?:\s+on)?(?:\s+(?:base\s+)?rent)?)/i
  );
  const percentageDiscount = Number(percentageMatch?.[1] || 0);
  const leaseTermMatch = specialText.match(
    /(?:with|on|for)\s+(?:a\s+)?(\d+(?:\.\d+)?)\+?\s*[- ]?\s*months?(?:\s+lease)?/i
  );
  const leaseTermMonths = Number(leaseTermMatch?.[1] || 0);

  return {
    freeWeeks,
    rentCredit,
    percentageDiscount,
    leaseTermMonths,
    hasCalculableRentReduction:
      freeWeeks > 0 || rentCredit > 0 || percentageDiscount > 0,
  };
}

export function calculateEstimatedRentAfterSpecial({
  listedRent,
  specialLabel,
  freeWeeks = 0,
  rentCreditSpecial = 0,
  percentageDiscount = 0,
  leaseTermMonths = 0,
}) {
  const listedRentNumber = parseFirstMoneyValue(listedRent);
  const parsedSpecial = getRentConcessionDetails(specialLabel);
  const appliedFreeWeeks = Number(freeWeeks || 0) || parsedSpecial.freeWeeks;
  const appliedRentCredit =
    parseFirstMoneyValue(rentCreditSpecial) || parsedSpecial.rentCredit;
  const appliedPercentageDiscount =
    Number(percentageDiscount || 0) || parsedSpecial.percentageDiscount;
  const appliedLeaseTermMonths =
    parsedSpecial.leaseTermMonths || Number(leaseTermMonths || 0) || 12;
  const freeRentSavings =
    listedRentNumber && appliedFreeWeeks
      ? (listedRentNumber * (appliedFreeWeeks / 4)) / appliedLeaseTermMonths
      : 0;
  const creditSavings =
    appliedRentCredit && appliedLeaseTermMonths
      ? appliedRentCredit / appliedLeaseTermMonths
      : 0;
  const percentageSavings =
    listedRentNumber && appliedPercentageDiscount
      ? listedRentNumber * (appliedPercentageDiscount / 100)
      : 0;
  const monthlySavings = freeRentSavings + creditSavings + percentageSavings;
  const estimatedRent =
    listedRentNumber && monthlySavings
      ? Math.max(listedRentNumber - monthlySavings, 0)
      : listedRentNumber;

  return {
    listedRent: listedRentNumber,
    estimatedRent,
    monthlySavings,
    freeWeeks: appliedFreeWeeks,
    rentCredit: appliedRentCredit,
    percentageDiscount: appliedPercentageDiscount,
    leaseTermMonths: appliedLeaseTermMonths,
    hasCalculableRentReduction: listedRentNumber > 0 && monthlySavings > 0,
  };
}

export function isRentConcessionSpecialText(value) {
  const specialText = getSpecialText(value);

  return (
    getRentConcessionDetails(specialText).hasCalculableRentReduction ||
    RENT_CONCESSION_PATTERN.test(specialText)
  );
}

export function isNonRentOnlySpecialText(value) {
  const specialText = getSpecialText(value);

  return NON_RENT_ONLY_PATTERN.test(specialText) && !isRentConcessionSpecialText(specialText);
}

export function shouldShowRentConcessionMetrics({
  specialLabel,
  rent,
  effectiveRent,
  savings,
}) {
  if (isNonRentOnlySpecialText(specialLabel)) {
    return false;
  }

  if (isRentConcessionSpecialText(specialLabel)) {
    return true;
  }

  const rentNumber = parseFirstMoneyValue(rent);
  const effectiveRentNumber = parseFirstMoneyValue(effectiveRent);
  const savingsNumber = parseFirstMoneyValue(savings);

  return (
    (rentNumber > 0 && effectiveRentNumber > 0 && effectiveRentNumber < rentNumber) ||
    savingsNumber > 0
  );
}
