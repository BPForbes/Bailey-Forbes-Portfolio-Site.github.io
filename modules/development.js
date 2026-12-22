const FLINSTONE_DEVELOPMENT = {
  version: "5.3.0",
  versionLine: "PRE 5.3.0, BUILD 13",
  url: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/develop/version/entries/preproduction%205.3.0",
  builds: [
    { build: 1, date: "2026-10-19", title: "Accounts get KeyQuorum-style heritage key ids (Root, Root.Flinstone, Root.Flinstone.Bob)." },
    { build: 2, date: "2026-10-20", title: "Each account gets its own sealed Ed25519 signing key, and bridges between accounts are signed." },
    { build: 3, date: "2026-10-20", title: "The lab prints its own version line, and a push to develop no longer replaces the main lab." },
    { build: 4, date: "2026-10-20", title: "Main and develop labs are published side by side from a publisher branch." },
    { build: 5, date: "2026-10-20", title: "KeyQuorum co-signed file delivery in the hosted shell: a file is released only after both sides sign." },
    { build: 6, date: "2026-10-20", title: "Users connected to the server in the browser lab can send files, plainly or co-signed." },
    { build: 7, date: "2026-10-21", title: "Every server file share keeps an append-only history, shown by `server file history`." },
    { build: 8, date: "2026-10-29", title: "A reuse-before-implementing rule for contributors, and one shared hex codec in place of four copies." },
    { build: 9, date: "2026-10-30", title: "Shared SQLite, wire-codec and file-staging helpers replace duplicated copies (issue 384)." },
    { build: 10, date: "2026-10-30", title: "Findings from the first full CodeQL scan of develop fixed, including bounded copies and jail checks." },
    { build: 11, date: "2026-11-06", title: "Delayed, periodic and durable work in the kernel workqueue, with a ticker thread that drives it." },
    { build: 12, date: "2026-11-16", title: "KeyQuorum pinned to its merged main at ABI 7 (co-signed sudo, in-library slot sealing)." },
    { build: 13, date: "2026-11-18", title: "The freestanding VGA console wraps long lines, and `make baremetal` builds a bootable image." }
  ]
};
const DEVELOPMENT = {
  flinstone: FLINSTONE_DEVELOPMENT
};
function developmentFor(project) {
  return Object.prototype.hasOwnProperty.call(DEVELOPMENT, project) ? DEVELOPMENT[project] : void 0;
}
export {
  developmentFor
};
