/**
 * Dates the way the site writes them: "20 Oct 2026", or "Oct 2026" for work
 * recorded by the month. A date it cannot read is shown as it came, not hidden.
 *
 * Spelled out rather than left to toLocaleDateString: en-GB shortens September
 * to "Sept", and the exact words depend on the browser, so a date here would
 * not always match the prose beside it.
 */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

interface Parts {
  readonly year: string;
  readonly month: string;
  readonly day?: number;
}

function read(iso: string): Parts | undefined {
  const [, year, month, day] = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(iso) ?? [];
  const name = MONTHS[Number(month) - 1];
  if (year === undefined || name === undefined) return undefined;
  return { year, month: name, ...(day === undefined ? {} : { day: Number(day) }) };
}

export function formatDate(iso: string): string {
  const at = read(iso);
  if (at === undefined) return iso;
  return at.day === undefined ? `${at.month} ${at.year}` : `${at.day} ${at.month} ${at.year}`;
}

/** From one day to another, each part said once: "18–19 May 2026", "30 Apr – 2 May 2026". */
export function formatSpan(from: string, to: string | null): string {
  const start = read(from);
  const end = to === null ? undefined : read(to);
  if (to === null || from === to || start === undefined || end === undefined) return formatDate(from);
  if (start.year !== end.year || start.day === undefined || end.day === undefined) return `${formatDate(from)} – ${formatDate(to)}`;
  return start.month === end.month ? `${start.day}–${formatDate(to)}` : `${start.day} ${start.month} – ${formatDate(to)}`;
}
