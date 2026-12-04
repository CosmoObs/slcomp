export type ReferencePart = string | { text: string; href: string };
export function referenceParts(text: string): ReferencePart[];
