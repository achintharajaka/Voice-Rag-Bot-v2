export type HomeSectionId = "diagnostics" | "controls" | "visualizer" | "transcript";
export type ModelsSectionId = "ai" | "memory" | "transport" | "voices";

export const DEFAULT_HOME_SECTION_ORDER: HomeSectionId[] = [
  "diagnostics",
  "controls",
  "visualizer",
  "transcript",
];

export const DEFAULT_MODELS_SECTION_ORDER: ModelsSectionId[] = [
  "ai",
  "memory",
  "transport",
  "voices",
];

/**
 * Ensures any persisted section order from localStorage contains every valid ID once
 * while dropping unknown IDs.
 */
export function normalizeSectionOrder<T extends string>(
  raw: unknown,
  defaults: readonly T[]
): T[] {
  if (!Array.isArray(raw)) return [...defaults];
  const validSet = new Set<string>(defaults);
  const seen = new Set<T>();
  const out: T[] = [];

  for (const item of raw) {
    if (typeof item === "string" && validSet.has(item) && !seen.has(item as T)) {
      seen.add(item as T);
      out.push(item as T);
    }
  }
  for (const def of defaults) {
    if (!seen.has(def)) out.push(def);
  }
  return out;
}

export function moveSectionByDelta<T extends string>(
  order: readonly T[],
  id: T,
  delta: -1 | 1
): T[] {
  const idx = order.indexOf(id);
  if (idx === -1) return [...order];
  const target = idx + delta;
  if (target < 0 || target >= order.length) return [...order];
  const next = [...order];
  const [removed] = next.splice(idx, 1);
  next.splice(target, 0, removed!);
  return next;
}

export function reorderSectionByDrop<T extends string>(
  order: readonly T[],
  draggedId: T,
  targetId: T
): T[] {
  if (draggedId === targetId) return [...order];
  const from = order.indexOf(draggedId);
  const to = order.indexOf(targetId);
  if (from === -1 || to === -1) return [...order];
  const next = [...order];
  const [removed] = next.splice(from, 1);
  next.splice(to, 0, removed!);
  return next;
}
