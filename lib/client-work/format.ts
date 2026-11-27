export function dateToInputValue(date: Date | null): string {
  return date ? date.toISOString().slice(0, 10) : "";
}
