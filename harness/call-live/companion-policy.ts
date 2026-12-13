// Browser-only stand-in for the CJS companion policy the transport imports.
export function companionTarget(input: unknown) { return String(input ?? ''); }
export default { companionTarget };
