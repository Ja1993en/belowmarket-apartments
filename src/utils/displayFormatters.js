const INVALID_CURRENCY_VALUE_PATTERN = /(?:nan|[-+]?infinity)|\u221e/i;

export function parseCurrency(value) {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : 0;
  }

  const textValue = String(value ?? "").trim();
  if (!textValue || INVALID_CURRENCY_VALUE_PATTERN.test(textValue)) return 0;

  const match = textValue.replace(/,/g, "").match(/\d+(?:\.\d+)?/);
  const parsedValue = Number(match?.[0] || 0);

  return Number.isFinite(parsedValue) && parsedValue > 0 ? parsedValue : 0;
}

export function parseCurrencyValues(value) {
  const textValue = String(value ?? "").trim();
  if (!textValue || INVALID_CURRENCY_VALUE_PATTERN.test(textValue)) return [];

  return (textValue.replace(/,/g, "").match(/\d+(?:\.\d+)?/g) || [])
    .map(Number)
    .filter((parsedValue) => Number.isFinite(parsedValue) && parsedValue > 0);
}

export function sanitizeRentValue(value, fallback = "") {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : fallback;
  }

  const textValue = String(value ?? "").trim();
  if (!textValue || INVALID_CURRENCY_VALUE_PATTERN.test(textValue)) return fallback;
  if (/contact|verify|call|ask|varies|not listed/i.test(textValue)) return textValue;

  return parseCurrencyValues(textValue).length > 0 ? textValue : fallback;
}

export function formatCurrency(value, fallback = "") {
  const numberValue = parseCurrency(value);

  if (!numberValue) return fallback;

  return `$${Math.round(numberValue).toLocaleString()}`;
}

export function formatRent(value, fallback = "Contact") {
  const sanitizedValue = sanitizeRentValue(value, "");
  if (!sanitizedValue) return fallback;

  const textValue = String(sanitizedValue).trim();

  if (/[$%]|contact|verify|call|ask/i.test(textValue)) {
    return textValue;
  }

  const currencyValue = parseCurrency(textValue);
  if (!currencyValue) return textValue;

  const suffix = /\/\s*mo|monthly/i.test(textValue) ? "/mo" : "";
  return `${formatCurrency(currencyValue)}${suffix}`;
}

export function formatSavings(value, fallback = "Verify") {
  if (value === null || value === undefined || value === "") return fallback;

  const textValue = String(value).trim();
  if (!textValue || INVALID_CURRENCY_VALUE_PATTERN.test(textValue)) return fallback;

  if (/[$%]|\/\s*mo|monthly|verify|none/i.test(textValue)) {
    return textValue;
  }

  const currencyValue = parseCurrency(textValue);
  if (!currencyValue) return textValue;

  return `${formatCurrency(currencyValue)}/mo`;
}

export function formatPercent(value, fallback = "") {
  if (value === null || value === undefined || value === "") return fallback;

  const textValue = String(value).trim();
  if (!textValue) return fallback;
  if (textValue.includes("%")) return textValue;

  const numberValue = Number(textValue.replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(numberValue)) return fallback;

  return `${Math.round(numberValue)}%`;
}

export function formatAvailability(value, fallback = "") {
  if (value === null || value === undefined) return fallback;

  const textValue = String(value).trim();
  if (!textValue) return fallback;

  const availableCountMatch = textValue.match(
    /^(\d+)(?:\s+available(?:\s+units?)?)?$/i
  );

  if (availableCountMatch) {
    return `${Number(availableCountMatch[1])} available`;
  }

  return textValue.replace(/\s+available\s+units?$/i, " available");
}
