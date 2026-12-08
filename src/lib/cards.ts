import type { Item } from "../core/types.ts";
export { safeHref } from "../core/items.ts";
import { sanitizeItem } from "../core/items.ts";

/** A sanitized card, before the board gives it a position. */
export type CardContent = Item;

/**
 * Turn one item written by an agent over MCP into a safe item. Kept under its old name for the tests and
 * callers that still say "card"; the rules live in src/core/items.ts.
 */
export const sanitizeAgentCard = (o: Record<string, unknown>): CardContent | null => sanitizeItem(o);
