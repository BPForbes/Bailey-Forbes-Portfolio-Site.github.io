/**
 * What a project has in development, ahead of its main branch.
 *
 * Hand-curated, like `data.ts`, and for the same reason: no repository
 * publishes this in a form the daily sync reads yet. Flinstone records each
 * in-flight change as a `PRERELEASE=1` row under
 * `version/entries/preproduction <A>.<B>.<C>/` on its `develop` branch, one row
 * per build (`DEV_VERSION`), and its shell prints the newest as
 * `VERSION_LINE`. Every line below restates one of those rows; the dates are
 * their `RELEASE_DATE` stamps.
 *
 * The site shows the whole set as one layer, the version they are building
 * toward, rather than as thirteen releases: none of them is a release, and a
 * reader comparing main with develop wants to know what develop adds, not how
 * many times it was stamped. Grouping here is display only. Nothing in the
 * Flinstone repository is renamed, merged or retagged by it.
 */

export interface DevelopmentBuild {
  /** `DEV_VERSION` of the row. */
  build: number;
  /** `RELEASE_DATE` of the row, YYYY-MM-DD. */
  date: string;
  /** One line, in the site's words, restating the row's DESCRIPTION. */
  title: string;
}

export interface DevelopmentLine {
  /** The version the builds lead to, A.B.C. */
  version: string;
  /** What the project's own shell prints for the newest build. */
  versionLine: string;
  /** Where the rows live, for a reader who wants the full text. */
  url: string;
  /** Oldest first. */
  builds: readonly DevelopmentBuild[];
}

const FLINSTONE_DEVELOPMENT: DevelopmentLine = {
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
    { build: 13, date: "2026-11-18", title: "The freestanding VGA console wraps long lines, and `make baremetal` builds a bootable image." },
  ],
};

const DEVELOPMENT: Readonly<Record<string, DevelopmentLine>> = {
  flinstone: FLINSTONE_DEVELOPMENT,
};

/** The project's development line, or undefined when it has none on the site. */
export function developmentFor(project: string): DevelopmentLine | undefined {
  return Object.prototype.hasOwnProperty.call(DEVELOPMENT, project) ? DEVELOPMENT[project] : undefined;
}
