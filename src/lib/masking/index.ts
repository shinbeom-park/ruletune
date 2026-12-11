export {
  canMaskSelection,
  collectReservedPlaceholders,
  createMaskDraft,
  getMaskPreview,
  mappingFromDraft,
  maskSelection,
  maskText,
  unmaskItem,
} from "@/lib/masking/engine";
export { detectMatches, detectRequiredUnmasked } from "@/lib/masking/detect";
export { restorePlaceholders } from "@/lib/masking/restore";
