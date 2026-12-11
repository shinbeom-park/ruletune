import { detectMatches, PLACEHOLDER_PATTERN } from "@/lib/masking/detect";
import {
  MASK_OFFICIAL_NAMES,
  type MaskDraft,
  type MaskItem,
  type MaskType,
  type Segment,
  type TextSelection,
} from "@/lib/masking/types";

function nextPlaceholder(type: MaskType, reserved: ReadonlySet<string>) {
  let number = 1;
  while (reserved.has(`[${type}_${number}]`)) number++;
  return `[${type}_${number}]`;
}

function maskKind(type: MaskType, required: boolean): MaskItem["kind"] {
  if (type === "가린정보") return "manual";
  return required ? "required" : "recommended";
}

function officialName(type: MaskType) {
  return type === "가린정보" ? "직접 가린 부분" : MASK_OFFICIAL_NAMES[type];
}

function makeItem(
  placeholder: string,
  type: MaskType,
  required: boolean,
): MaskItem {
  return {
    placeholder,
    type,
    required,
    kind: maskKind(type, required),
    officialName: officialName(type),
  };
}

export function collectReservedPlaceholders(text: string): Set<string> {
  return new Set(text.match(new RegExp(PLACEHOLDER_PATTERN.source, "gu")));
}

export function createMaskDraft(
  text: string,
  extraReserved: ReadonlySet<string> = new Set(),
): MaskDraft {
  const reserved = new Set([
    ...extraReserved,
    ...collectReservedPlaceholders(text),
  ]);
  const valueKey = new Map<string, string>();
  const matches = detectMatches(text);
  const segments: Segment[] = [];
  let cursor = 0;

  for (const match of matches) {
    if (match.start < cursor) continue;
    if (cursor < match.start) {
      pushTextOrPlaceholder(segments, text.slice(cursor, match.start));
    }
    const key = `${match.type}:${match.value}`;
    let placeholder = valueKey.get(key);
    if (!placeholder) {
      placeholder = nextPlaceholder(match.type, reserved);
      reserved.add(placeholder);
      valueKey.set(key, placeholder);
    }
    segments.push({
      kind: "mask",
      item: makeItem(placeholder, match.type, match.required),
      original: [{ kind: "text", text: match.value }],
    });
    cursor = match.end;
  }
  if (cursor < text.length) {
    pushTextOrPlaceholder(segments, text.slice(cursor));
  }
  return { segments, reserved };
}

function pushTextOrPlaceholder(segments: Segment[], chunk: string) {
  const re = new RegExp(PLACEHOLDER_PATTERN.source, "gu");
  let end = 0;
  for (const match of chunk.matchAll(re)) {
    if (end < match.index) {
      segments.push({ kind: "text", text: chunk.slice(end, match.index) });
    }
    segments.push({ kind: "placeholder", text: match[0] });
    end = match.index + match[0].length;
  }
  if (end < chunk.length) {
    segments.push({ kind: "text", text: chunk.slice(end) });
  }
}

function displayText(segment: Segment) {
  return segment.kind === "mask" ? segment.item.placeholder : segment.text;
}

export function getMaskPreview(draft: MaskDraft) {
  const items: MaskItem[] = [];
  const seen = new Set<string>();
  for (const segment of draft.segments) {
    if (segment.kind !== "mask") continue;
    if (seen.has(segment.item.placeholder)) continue;
    seen.add(segment.item.placeholder);
    items.push(segment.item);
  }
  return {
    masked: draft.segments.map(displayText).join(""),
    items,
  };
}

export function maskText(
  text: string,
  extraReserved: ReadonlySet<string> = new Set(),
) {
  return getMaskPreview(createMaskDraft(text, extraReserved));
}

export function mappingFromDraft(draft: MaskDraft): Map<string, string> {
  const mapping = new Map<string, string>();
  for (const segment of draft.segments) {
    if (segment.kind !== "mask") continue;
    mapping.set(segment.item.placeholder, flattenOriginal(segment.original));
  }
  return mapping;
}

function flattenOriginal(segments: readonly Segment[]): string {
  return segments
    .map((segment) =>
      segment.kind === "mask"
        ? flattenOriginal(segment.original)
        : displayText(segment),
    )
    .join("");
}

function partitionSelection(draft: MaskDraft, { start, end }: TextSelection) {
  const before: Segment[] = [];
  const selected: Segment[] = [];
  const after: Segment[] = [];
  let offset = 0;
  for (const segment of draft.segments) {
    const length = displayText(segment).length;
    const from = Math.max(0, start - offset);
    const to = Math.min(length, end - offset);
    offset += length;

    if (from >= length) before.push(segment);
    else if (to <= 0) after.push(segment);
    else if (segment.kind !== "text") selected.push(segment);
    else {
      if (from > 0) {
        before.push({ kind: "text", text: segment.text.slice(0, from) });
      }
      selected.push({ kind: "text", text: segment.text.slice(from, to) });
      if (to < length) {
        after.push({ kind: "text", text: segment.text.slice(to) });
      }
    }
  }
  return { before, selected, after };
}

export function canMaskSelection(draft: MaskDraft, selection: TextSelection) {
  return (
    selection.start < selection.end &&
    partitionSelection(draft, selection).selected.some(
      (segment) => segment.kind === "text" && segment.text.trim().length > 0,
    )
  );
}

export function maskSelection(
  draft: MaskDraft,
  selection: TextSelection,
): MaskDraft {
  if (!canMaskSelection(draft, selection)) return draft;

  const { before, selected, after } = partitionSelection(draft, selection);
  const type = "가린정보";
  const placeholder = nextPlaceholder(type, draft.reserved);
  return {
    reserved: new Set([...draft.reserved, placeholder]),
    segments: [
      ...before,
      {
        kind: "mask",
        item: makeItem(placeholder, type, false),
        original: selected,
      },
      ...after,
    ],
  };
}

export function unmaskItem(draft: MaskDraft, placeholder: string): MaskDraft {
  return {
    ...draft,
    segments: draft.segments.flatMap((segment) =>
      segment.kind === "mask" &&
      segment.item.placeholder === placeholder &&
      !segment.item.required
        ? segment.original
        : [segment],
    ),
  };
}
