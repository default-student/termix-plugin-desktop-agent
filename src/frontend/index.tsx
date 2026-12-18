import type { TermixApp } from "@termix-ssh/plugin-sdk/frontend";

/**
 * Desktop Agent has no screens of its own: the host settings come from the
 * manifest and the actions show in Operations Center.
 */
export function activate(_app: TermixApp): void {}
