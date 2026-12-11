import { PLACEHOLDER_PATTERN } from "@/lib/masking/detect";
import type { MappingTable, RestoreResult } from "@/lib/masking/types";

const EXACT_PLACEHOLDER = new RegExp(PLACEHOLDER_PATTERN.source, "gu");
const ANY_BRACKET = /\[[^[\]]{1,48}\]/g;
const LOOKS_LIKE_PLACEHOLDER = /\p{L}[\p{L}\p{N}_]*_\d+/u;

function uniqueMatches(text: string, re: RegExp): string[] {
  return [...text.matchAll(new RegExp(re.source, re.flags))].map(
    (match) => match[0],
  );
}

export function restorePlaceholders(
  text: string,
  mapping: MappingTable,
  reserved: ReadonlySet<string> = new Set(),
): RestoreResult {
  if (mapping.size === 0) {
    return { text, state: "masked", reason: "missing_map" };
  }

  const allowed = new Set([...mapping.keys(), ...reserved]);
  const exact = uniqueMatches(text, EXACT_PLACEHOLDER);

  for (const token of uniqueMatches(text, ANY_BRACKET)) {
    if (allowed.has(token)) continue;
    if (exact.includes(token)) continue;
    if (LOOKS_LIKE_PLACEHOLDER.test(token.replace(/^\[|\]$/g, ""))) {
      return { text, state: "masked", reason: "altered" };
    }
  }

  for (const token of exact) {
    if (!allowed.has(token)) {
      return { text, state: "masked", reason: "unissued" };
    }
  }

  let restored = text;
  let replaced = 0;
  for (const [placeholder, original] of mapping) {
    if (!restored.includes(placeholder)) continue;
    restored = restored.split(placeholder).join(original);
    replaced += 1;
  }

  const missing = [...mapping.keys()].some(
    (placeholder) => !text.includes(placeholder),
  );
  if (replaced === 0) {
    return { text, state: "masked", reason: "ok" };
  }
  return {
    text: restored,
    state: missing ? "partial" : "restored",
    reason: "ok",
  };
}
