const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function read(iso) {
  const [, year, month, day] = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(iso) ?? [];
  const name = MONTHS[Number(month) - 1];
  if (year === void 0 || name === void 0) return void 0;
  return { year, month: name, ...day === void 0 ? {} : { day: Number(day) } };
}
function formatDate(iso) {
  const at = read(iso);
  if (at === void 0) return iso;
  return at.day === void 0 ? `${at.month} ${at.year}` : `${at.day} ${at.month} ${at.year}`;
}
function formatSpan(from, to) {
  const start = read(from);
  const end = to === null ? void 0 : read(to);
  if (to === null || from === to || start === void 0 || end === void 0) return formatDate(from);
  if (start.year !== end.year || start.day === void 0 || end.day === void 0) return `${formatDate(from)} \u2013 ${formatDate(to)}`;
  return start.month === end.month ? `${start.day}\u2013${formatDate(to)}` : `${start.day} ${start.month} \u2013 ${formatDate(to)}`;
}
export {
  formatDate,
  formatSpan
};
