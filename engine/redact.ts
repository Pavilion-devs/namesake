/**
 * Display-layer content filter for offensive token names.
 * Pump.fun launches slurs and hate-speech tickers daily.
 * Namesake keeps aggregate census counts 100% honest (never drops tokens from statistics),
 * while marking unsafe names so hero cards, rising lists, OG PNGs, and generated X threads
 * never surface slurs directly.
 */

const SLUR_PATTERNS: RegExp[] = [
  /\bn+[i1!|l]+g+[a@e3]+[rsz]*\b/gi,
  /\bn+[e3]+g+[gy]+[iey]*\b/gi,
  /\bn+[i1!|l]+g+[e3]+[r]+\b/gi,
  /\bf+[a@]+g+(?:g*[o0]+t+s?|s)?\b/gi,
  /\bk+[i1!|]+k+[e3]+s?\b/gi,
  /\bch+[i1!|]+n+k+s?\b/gi,
  /\bsp+[i1!|]+c+s?\b/gi,
  /\bret+a+r+d+(?:ed|s)?\b/gi,
  /\bhitler\b/gi,
  /\bnazi+s?\b/gi,
  /\bswastika\b/gi,
  /\bholocaust\b/gi,
  /\bped[o0](?:phile|s)?\b/gi,
  /\brap(?:e|ist|ing)\b/gi,
  /\bc+[u\*]+n+t+s?\b/gi,
];

function maskWord(w: string): string {
  if (w.length <= 2) return "*".repeat(w.length);
  return `${w[0]}${"*".repeat(Math.max(1, w.length - 2))}${w[w.length - 1]}`;
}

export function isDisplaySafe(...texts: (string | null | undefined)[]): boolean {
  const joined = texts.filter(Boolean).join(" ");
  if (!joined) return true;
  return !SLUR_PATTERNS.some((re) => {
    re.lastIndex = 0;
    return re.test(joined);
  });
}

export function maskUnsafeText(text: string): string {
  let out = text;
  for (const re of SLUR_PATTERNS) {
    re.lastIndex = 0;
    out = out.replace(re, (m) => maskWord(m));
  }
  return out;
}

export function displaySafety(name: string, symbol: string, label: string): { display_safe: boolean; display_label: string } {
  const safe = isDisplaySafe(name, symbol, label);
  return {
    display_safe: safe,
    display_label: safe ? label : maskUnsafeText(label),
  };
}
