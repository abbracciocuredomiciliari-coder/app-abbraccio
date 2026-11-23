// Formatta una durata in minuti come ore (es. 780 → "13 h", 90 → "1,5 h")
export function formatOreMinuti(minuti?: number | null): string {
  if (!minuti || minuti <= 0) return '';
  const ore = minuti / 60;
  return `${Number.isInteger(ore) ? ore : ore.toFixed(1).replace('.', ',')} h`;
}
