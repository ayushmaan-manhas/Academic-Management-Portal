// Helpers for searching text that a person typed.

// Makes typed text safe to use inside a regular expression: "a.b" must find "a.b",
// not "a", any character, "b".
export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Finds the text anywhere, whatever its case.
export function containsPattern(text: string): RegExp {
  return new RegExp(escapeRegex(text), 'i');
}

// Matches the whole value, whatever its case: "cbse" finds "CBSE" but not "CBSE Plus".
export function exactPattern(text: string): RegExp {
  return new RegExp(`^${escapeRegex(text)}$`, 'i');
}
