const SUFFIXES = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi'] as const;

const SUFFIX_MULTIPLIERS: Record<string, number> = {
  '': 1,
  K: 1e3,
  M: 1e6,
  B: 1e9,
  T: 1e12,
  QA: 1e15,
  QI: 1e18,
};

export function formatNumber(n: number, decimals = 2): string {
  if (!Number.isFinite(n)) return '0';
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs === 0) return '0';

  let tier = Math.floor(Math.log10(abs) / 3);
  if (tier <= 0) {
    return sign + parseFloat(abs.toFixed(decimals)).toString();
  }
  if (tier >= SUFFIXES.length) {
    tier = SUFFIXES.length - 1;
  }

  const scaled = abs / Math.pow(1000, tier);
  return `${sign}${parseFloat(scaled.toFixed(decimals))}${SUFFIXES[tier]}`;
}

export function parsePowerValue(input: string): number {
  const cleaned = input.trim().replace(/\s+/g, '').replace(',', '.');
  if (!cleaned) return 0;

  const match = cleaned.match(/^(-?\d+(?:\.\d+)?)(Qi|Qa|K|M|B|T)?$/i);
  if (!match) {
    const fallback = Number.parseFloat(cleaned);
    return Number.isFinite(fallback) ? fallback : 0;
  }

  const num = Number.parseFloat(match[1]);
  const suffix = (match[2] ?? '').toUpperCase();
  const mult = SUFFIX_MULTIPLIERS[suffix] ?? 1;
  return num * mult;
}
