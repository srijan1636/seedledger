/** Turns whole paise into text like ₹1,23,456.50 (Indian digit grouping). */
export function formatPaise(paise: number): string {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const rest = abs % 100;
  const rupeeText = new Intl.NumberFormat("en-IN").format(rupees);
  return `${sign}₹${rupeeText}.${String(rest).padStart(2, "0")}`;
}
