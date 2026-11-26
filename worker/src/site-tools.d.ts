/**
 * Types for site-tools.js, the site's task and note tools that
 * scripts/build-tools.mjs bundles for /mcp (see src/lib/core/agent-tools.ts).
 */

export interface SiteTool {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: { readOnlyHint?: boolean; consequentialHint?: boolean; untrustedContentHint?: boolean };
  execute(args: Record<string, unknown>): unknown;
}

export interface Trashed {
  what: string;
  restore: () => void;
}

/** The 25 tools that only touch stored data. */
export const DATA_TOOLS: SiteTool[];
/** The undo list, handed to each workspace in turn. */
export const trashBin: { take(): Trashed[]; put(items: Trashed[]): void };
/** Point every store at this workspace data. */
export function hydrate(data: Record<string, unknown>): void;
/** The workspace data as it is now. */
export function dump(): Record<string, unknown>;
/** Whether anything changed since the last hydrate. */
export function changed(): boolean;
/** The time zone the tools read local time in. Returns the zone in use. */
export function setZone(tz: string): string;
