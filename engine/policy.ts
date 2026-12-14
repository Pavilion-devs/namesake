/**
 * Language policy. Namesake describes; it never accuses.
 * Token names are user-chosen and may contain any word, so they are masked before linting.
 */
export const BANNED = ["real", "fake", "fakes", "clone", "clones", "cloned", "scam", "scams", "scammer", "impostor", "imposter", "rug", "rugged", "rugpull", "legit", "fraud", "copycat"];

/** Words allowed in methodology/caveat text, but warned against as labels attached to an individual token. */
export const TOKEN_LABEL_WARN = ["wash", "mimicry"];

const RE = new RegExp(`\\b(${BANNED.join("|")})\\b`, "i");
const LABEL_WARN_RE = new RegExp(`\\b(${TOKEN_LABEL_WARN.join("|")})\\b`, "i");

export function policyViolation(text: string, tokenNames: string[] = []): string | null {
  let t = text;
  for (const n of tokenNames.filter(Boolean).sort((a, b) => b.length - a.length)) t = t.split(n).join(" ");
  const m = t.match(RE);
  return m ? m[1] : null;
}

export function tokenLabelWarning(labelText: string, tokenNames: string[] = []): string | null {
  let t = labelText;
  for (const n of tokenNames.filter(Boolean).sort((a, b) => b.length - a.length)) t = t.split(n).join(" ");
  const m = t.match(LABEL_WARN_RE);
  return m ? m[1] : null;
}

export function assertNeutral(texts: string[], tokenNames: string[] = []): void {
  for (const s of texts) {
    const v = policyViolation(s, tokenNames);
    if (v) throw new Error(`language policy: "${v}" in: ${s}`);
  }
}
