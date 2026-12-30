export const DEFAULT_COLLABORATION_ATTRIBUTION = 'IN COLLABORATION WITH';

export const ALLOWED_COLLABORATION_ATTRIBUTIONS = [
  'IN COLLABORATION WITH',
  'IN ASSOCIATION WITH',
  'POWERED BY',
  'KNOWLEDGE PARTNER',
  'SUPPORTED BY',
] as const;

export type CollaborationAttributionLabel = (typeof ALLOWED_COLLABORATION_ATTRIBUTIONS)[number];

export function normalizeAttribution(raw?: string | null): CollaborationAttributionLabel {
  const upper = String(raw || '').trim().toUpperCase();
  if ((ALLOWED_COLLABORATION_ATTRIBUTIONS as readonly string[]).includes(upper)) {
    return upper as CollaborationAttributionLabel;
  }
  return DEFAULT_COLLABORATION_ATTRIBUTION;
}
