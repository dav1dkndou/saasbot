type AbbreviationUnit = {
  threshold: number;
  suffix: string;
};

const ABBREVIATION_UNITS: readonly AbbreviationUnit[] = [
  { threshold: 1_000_000_000, suffix: 'Miliar' },
  { threshold: 1_000_000, suffix: 'Jt' },
  { threshold: 1_000, suffix: 'Rb' }
];

function formatAbbreviated(value: number, threshold: number, precision: number): string {
  const normalizedValue = value / threshold;
  return normalizedValue % 1 === 0 ? normalizedValue.toFixed(0) : normalizedValue.toFixed(precision);
}

function formatCompactNumber(value: number, precision: number): string {
  for (const unit of ABBREVIATION_UNITS) {
    if (value >= unit.threshold) {
      return `${formatAbbreviated(value, unit.threshold, precision)} ${unit.suffix}`;
    }
  }

  return value.toString();
}

export function formatCurrency(amount: number, precision: number = 1): string {
  return `Rp ${formatCompactNumber(amount, precision)}`;
}

export function formatCurrencyFull(amount: number): string {
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

export function formatNumber(amount: number, precision: number = 1): string {
  return formatCompactNumber(amount, precision);
}
