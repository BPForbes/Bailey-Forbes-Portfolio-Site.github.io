const PORTFOLIO = {
  compiled: "2026-09-26",
  source: "Public git history, merged pull requests, and version/entries release notes on github.com/BPForbes",
  projects: {
    emr: "Electronic medical record",
    "homework-central": "Homework Central",
    flinstone: "Flinstone Kernel",
    keyquorum: "KeyQuorum",
    qpu: "QPU",
    "mitm-lab": "Extending MiTM via reverse shells",
    "devops-team": "DevOps Multi-Agent Team"
  },
  projectOrder: [
    "emr",
    "qpu",
    "flinstone",
    "homework-central",
    "keyquorum",
    "devops-team",
    "mitm-lab"
  ],
  languages: {
    emr: [
      { name: "Kotlin", pct: 40, color: "#7f51c1" },
      { name: "Java", pct: 35, color: "#ac5107" },
      { name: "Firebase / REST", pct: 25, color: "#e45d84" }
    ],
    "homework-central": [
      { name: "C#", pct: 58.9, color: "#7853c5" },
      { name: "TypeScript", pct: 26.1, color: "#3f93f7" },
      { name: "CSS", pct: 7.6, color: "#ba3661" },
      { name: "PowerShell", pct: 3.8, color: "#046b96" },
      { name: "Shell", pct: 3.5, color: "#4b8e0c" }
    ],
    flinstone: [
      { name: "C", pct: 80.9, color: "#7056c9" },
      { name: "Shell", pct: 5.7, color: "#4b8e0c" },
      { name: "Assembly", pct: 4.1, color: "#e8605b" },
      { name: "JavaScript", pct: 4.1, color: "#046b96" },
      { name: "Python", pct: 2.8, color: "#0599ef" },
      { name: "C++", pct: 1.8, color: "#b7376b" }
    ],
    keyquorum: [
      { name: "Rust", pct: 96.5, color: "#e56636" },
      { name: "SQL", pct: 3.5, color: "#0465af" }
    ],
    qpu: [
      { name: "TypeScript", pct: 92.4, color: "#3f93f7" },
      { name: "CSS", pct: 6.1, color: "#ba3661" },
      { name: "JavaScript", pct: 0.8, color: "#046b96" },
      { name: "HTML", pct: 0.7, color: "#e76250" }
    ],
    "devops-team": [
      { name: "JavaScript", pct: 86.9, color: "#046b96" },
      { name: "TypeScript", pct: 13, color: "#3f93f7" },
      { name: "Shell", pct: 0.1, color: "#4b8e0c" }
    ]
  },
  events: [
    {
      date: "2021-08",
      kind: "release",
      project: "emr",
      title: "Planning and proof of concept",
      detail: "Engagement opens for an organization serving 26 hospital locations. August is planning and a PoC: scope Kotlin patient services, Java staff APIs, Firebase, and the move off spreadsheet workflows."
    },
    {
      date: "2021-10",
      kind: "feature",
      project: "emr",
      title: "Initial front end",
      detail: "September\u2013October: first client-facing UI, including login and the screens that sit on top of the PoC."
    },
    {
      date: "2021-12",
      kind: "feature",
      project: "emr",
      title: "Client full stack",
      detail: "Remainder of 2021 is client-based end-to-end work \u2014 PPI and patient workflow records, Firebase persistence, and Kotlin patient services \u2014 rather than staff operations."
    },
    {
      date: "2022-02",
      kind: "feature",
      project: "emr",
      title: "Staff-side services",
      detail: "January\u2013February is primarily staff-based: Java staff endpoints, credentials, and the operational side of the record system."
    },
    {
      date: "2022-03",
      kind: "feature",
      project: "emr",
      title: "Wiring client and staff",
      detail: "March into April connects the two stacks: client/patient flows and staff credentials share the same records and permissions."
    },
    {
      date: "2022-04",
      kind: "feature",
      project: "emr",
      title: "HIPAA drill and hardening",
      detail: "Security and documentation ran the whole engagement; April is when HIPAA was drilled in earnest. April\u2013May concentrates on securing paths, backups, and automated checks."
    },
    {
      date: "2022-05",
      kind: "release",
      project: "emr",
      title: "Sponsor handoff",
      detail: "May closes securing and transfers administrative ownership after onboarding. Team measured about 60% improvement in record-processing efficiency versus the spreadsheet baseline."
    },
    {
      date: "2024-07-31",
      kind: "release",
      project: "mitm-lab",
      title: "Report and demonstration completed",
      detail: "Security research with Deecon Precht at Indiana University Southeast: a reverse shell extends a local ARP-spoofing MiTM attack past its own network segment, run on an isolated private network, plus the detection and prevention measures that stop it."
    },
    {
      date: "2025-05-28",
      kind: "release",
      project: "flinstone",
      title: "Flinstone repository created",
      detail: "Bailey-Forbes-Flinstone starts as a C filesystem and shell with hardware-level disk operations. This becomes the long-running kernel line.",
      href: "https://github.com/BPForbes/Bailey-Forbes-Flinstone"
    },
    {
      date: "2025-09",
      kind: "feature",
      project: "homework-central",
      title: "Baker Hill internship",
      detail: "C#/.NET and TypeScript production work on loan-origination systems. NuComply integration is separated from HTTP transport and cut from months to days."
    },
    {
      date: "2026-02-14",
      kind: "feature",
      project: "flinstone",
      title: "OS transformation wave",
      detail: "ASM memory layer, design-pattern file manager, drivers, thread-safe allocator, embedded x86 VM, MLQ scheduler, and unified x86-64/AArch64 driver API."
    },
    {
      date: "2026-04-12",
      kind: "feature",
      project: "flinstone",
      title: "Memory-safety and bare-metal pass",
      detail: "Six memory-safety bugs closed; layered driver model and architecture checks land on develop/main."
    },
    {
      date: "2026-05-07",
      kind: "feature",
      project: "flinstone",
      title: "WebAssembly host",
      detail: "Emscripten build embeds the VM in-page, with async stdin and interactive-mode fixes."
    },
    {
      date: "2026-05-11",
      kind: "release",
      project: "flinstone",
      title: "2.2.4 \u2192 3.2.0 version train",
      detail: "Semver lock files, FAT32 host volumes, AArch64 Makefile defaults for Raspberry Pi, FAT32-backed shell history, and cursor editing."
    },
    {
      date: "2026-05-12",
      kind: "release",
      project: "flinstone",
      title: "3.3.0 contracts, jail, audit",
      detail: "Versioned subsystem contracts, fs_jail discipline, and a post-exec audit log split from FL1 command history."
    },
    {
      date: "2026-05-18",
      kind: "release",
      project: "flinstone",
      title: "4.0.0 system contracts",
      detail: "Major release: inheritable P0\u2013P9 contracts for foundations, runtime, identity, networking, drivers, storage, observability, operations, virtualization, and hardening."
    },
    {
      date: "2026-05-19",
      kind: "release",
      project: "flinstone",
      title: "4.0.1 host hardening",
      detail: "Serial Makefile default, IPC errno semantics, VFS/FAT32 overflow guards, shell pool lifecycle, and PIC EOI fixes."
    },
    {
      date: "2026-05-23",
      kind: "release",
      project: "flinstone",
      title: "4.1.0 identity and auth",
      detail: "SQLite user_db, PBKDF2 passwords, login/su/sudo, elevation pool, fs_jail elevation checks, and P0\u2013P2 integration."
    },
    {
      date: "2026-05-24",
      kind: "release",
      project: "flinstone",
      title: "4.1.1 issue sweep",
      detail: "GM=1 BUILD 3 closes GitHub issues #169\u2013#222: ARM ABI, session hardening, batch argv clamps, SHA-256 dep fetches, threadpool OOM paths."
    },
    {
      date: "2026-06-07",
      kind: "release",
      project: "homework-central",
      title: "Homework Central repository",
      detail: "Public repo opens for a purpose-built replacement of a 16,000-member Discord community.",
      href: "https://github.com/BPForbes/Homework-Central"
    },
    {
      date: "2026-06-08",
      kind: "release",
      project: "qpu",
      title: "QPU browser workbench",
      detail: "BPForbes.QPU.github.io (moved from BPForbes.github.io) ships a TypeScript/React circuit workbench: AST compiler, hamburger file tools, .qpucir storage, and PDF docs on Pages.",
      href: "https://github.com/BPForbes/BPForbes.QPU.github.io"
    },
    {
      date: "2026-06-09",
      kind: "feature",
      project: "qpu",
      title: "Circuit Correction Lab",
      detail: "Truth-table module tests, local Ollama correction, catalog downloads, and later partial truth tables plus a custom-gate engine."
    },
    {
      date: "2026-06-19",
      kind: "release",
      project: "flinstone",
      title: "4.2.0 P3 networking",
      detail: "netdev, TAP, ARP, IPv4/IPv6, UDP/TCP shims, DNS, DHCP, Wi-Fi station, multi-device chat server, and WSL/Linux hosting. Latest GM main promote."
    },
    {
      date: "2026-06-27",
      kind: "feature",
      project: "homework-central",
      title: "Login and RBAC",
      detail: "PR #3: React/C# login with a role-based permission model. PR #4 the next day encodes permissions as bitmasks."
    },
    {
      date: "2026-06-28",
      kind: "feature",
      project: "homework-central",
      title: "One-command Docker stack",
      detail: "run-dev scripts start Postgres, FCaptcha, the ASP.NET API, and the Vite frontend. Visual Studio F5 integration follows."
    },
    {
      date: "2026-06-30",
      kind: "feature",
      project: "homework-central",
      title: ".NET 10 and tenant isolation",
      detail: "Upgrade to .NET 10.0.301, GitHub Actions CI, and per-developer tenant databases for /devlogin."
    },
    {
      date: "2026-07-01",
      kind: "feature",
      project: "homework-central",
      title: "Chat rooms and visibility",
      detail: "Resource visibility primitive and chat-room access model (issue #10 / PR #12). Typing, reconnect, and seed-gate fixes land the same week."
    },
    {
      date: "2026-07-04",
      kind: "feature",
      project: "homework-central",
      title: "Captcha and self-serve roles",
      detail: "Signup/dashboard FCaptcha verification and a Get Roles room. Docker image builds are optimized."
    },
    {
      date: "2026-07-08",
      kind: "feature",
      project: "homework-central",
      title: "Mentions, inbox, custom roles",
      detail: "Mentions with cooldowns, inbox bulk delete, role colors, @ autocomplete, and infrastructure permission fixes."
    },
    {
      date: "2026-07-15",
      kind: "feature",
      project: "homework-central",
      title: "Water-theme UI redesign",
      detail: "Persistent navigation, admin rail, custom channels, and a Preview editor gate rebase onto main (#47)."
    },
    {
      date: "2026-07-16",
      kind: "feature",
      project: "homework-central",
      title: "Tickets, media, Trial Tutor",
      detail: "PR #50 adds moderation tickets, media, votes, Trial Tutor, and an assessment pipeline \u2014 the Discord-replacement surface."
    },
    {
      date: "2026-07-21",
      kind: "feature",
      project: "homework-central",
      title: "Moderation neural net",
      detail: "CPU ChatMonitor models, tutor subject processor, concurrent ticket generation, and training-session removal. R\xE9sum\xE9 cites 35,600+ trainable weights."
    },
    {
      date: "2026-07-23",
      kind: "feature",
      project: "homework-central",
      title: "2D neural mesh and faster training",
      detail: "Mesh slices, worker projection, Kubernetes training/viz split, and fewer LLM round-trips for synthetic sessions."
    },
    {
      date: "2026-08-05",
      kind: "feature",
      project: "homework-central",
      title: "Live audit and weight UX",
      detail: "Single training LLM per NN session, live audit/weight UI, plus CodeQL and OOM fixes."
    },
    {
      date: "2026-08-24",
      kind: "release",
      project: "keyquorum",
      title: "KeyQuorum scaffolding",
      detail: "SQLite schema, password manager, expiring share links, password-locked files, then a hardened CLI the same day.",
      href: "https://github.com/BPForbes/KeyQuorum"
    },
    {
      date: "2026-08-25",
      kind: "feature",
      project: "keyquorum",
      title: "Hardware-key registry and recursive splits",
      detail: "Key generation/register, M-of-N trees, signature verification, export bundles, PIN unlock windows."
    },
    {
      date: "2026-08-30",
      kind: "feature",
      project: "keyquorum",
      title: "Arena tree and bridges",
      detail: "LCA reconstruct, cross-branch bridges, PSS eviction, then private sign bridges across independent stores."
    },
    {
      date: "2026-09-01",
      kind: "feature",
      project: "keyquorum",
      title: "Mailbox relay",
      detail: "Axum mailbox with API keys is introduced, reverted, then re-landed with hardened merge, URL, and store integrity checks."
    },
    {
      date: "2026-09-02",
      kind: "feature",
      project: "keyquorum",
      title: "Provider trust and TTL",
      detail: "Date-based TTL for files, signed provider certificates, and a decision to drop network presence checks from the product."
    },
    {
      date: "2026-09-08",
      kind: "feature",
      project: "homework-central",
      title: "Training pause and DevOps gates",
      detail: "Continuous training can pause without resetting the ticket cursor. DevOps thought files and CodeRabbit CLI gates land around it."
    },
    {
      date: "2026-09-13",
      kind: "release",
      project: "flinstone",
      title: "4.3.0 production Wi-Fi",
      detail: "Closes the P3-10 and P4-01 station path: in-tree 802.11ax drivers, WPA2 and WPA3-SAE supplication, management-frame and EAPOL over-the-air transport, FullMAC and nl80211 backends, ESP AT over UART, TWT negotiation, and post-association DHCP.",
      href: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/commit/0dec66f"
    },
    {
      date: "2026-09-13",
      kind: "release",
      project: "flinstone",
      title: "4.4.0 browser-kernel contract",
      detail: "A schema-versioned P8 browser-kernel artifact contract, an architecture compatibility audit, a static lab harness, and a fail-closed v86/QEMU serial-marker CI promotion gate \u2014 without claiming v86 compatibility before a freestanding boot path existed.",
      href: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/commit/332fea9"
    },
    {
      date: "2026-09-14",
      kind: "release",
      project: "flinstone",
      title: "4.5.0 freestanding boot boundary",
      detail: "A fail-closed x86-64 freestanding BIOS boot candidate with long-mode entry, lab identity, concurrent sessions, keyboard and VGA validation, and a main-only Pages deploy of the validated lab. The entry is explicit that the guest is not the hosted ELF: filesystem, networking and server stay unavailable.",
      href: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/commit/55c5fff"
    },
    {
      date: "2026-09-14",
      kind: "feature",
      project: "flinstone",
      title: "4.5.1 relay CI and Cloudflare lab",
      detail: "Waits for the hub listen port before the WebSocket connect so relay CI stops flaking, documents the portfolio iframe integration, and ships Cloudflare Worker artifacts for first-visit lab boot on bailey-forbes.com.",
      href: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/commit/73e39e5"
    },
    {
      date: "2026-09-15",
      kind: "feature",
      project: "flinstone",
      title: "4.5.2 QMP cont timeout",
      detail: "Fixes the published lab\u2019s \u201CQEMU command timed out: cont\u201D. Resume is ignored unless the guest is paused, QMP commands are serialized so cont cannot race an in-flight VGA dump, and the guest shell runs every hosted verb as a lab analog.",
      href: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/commit/3f04eaf"
    },
    {
      date: "2026-09-15",
      kind: "feature",
      project: "flinstone",
      title: "4.5.3 guest DNS and lab chrome",
      detail: "Guest DNS prefers same-origin /lab-dns and only falls back to Cloudflare DoH when that path is missing, so ping works both locally and on Pages behind the isolation service worker. Lab chrome moves to a frosted window with a 24-bit VGA palette.",
      href: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/commit/ce8d63e"
    },
    {
      date: "2026-09-15",
      kind: "release",
      project: "flinstone",
      title: "4.5.4 Emscripten shell and shared relay",
      detail: "The default lab boots a sandboxed Emscripten Flinstone Shell, so su, useradd, sessions and server chat map onto the same identity and relay. Visitors auto-join a shared room backed by a Cloudflare Durable Object, falling back to same-origin BroadcastChannel if the hub is down. Latest GM promote on main.",
      href: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/commit/da46784"
    },
    {
      date: "2026-09-12",
      kind: "feature",
      project: "qpu",
      title: "Pages recovery and embed mode",
      detail: "Fixes the white screen the repository rename left on GitHub Pages, then adds a compact embed mode so the workbench can be hosted inside a portfolio guest window rather than only run standalone.",
      href: "https://github.com/BPForbes/BPForbes.QPU.github.io/commit/da9f3e8"
    },
    {
      date: "2026-09-13",
      kind: "release",
      project: "qpu",
      title: "Textbook circuits and Play Sequence",
      detail: "Ships a set of textbook circuits, a Play Sequence runner that steps a circuit gate by gate, and vertical scrubbing through the playground.",
      href: "https://github.com/BPForbes/BPForbes.QPU.github.io/commit/56d04a1"
    },
    {
      date: "2026-09-13",
      kind: "feature",
      project: "qpu",
      title: "Mobile-safe playground routes",
      detail: "Splits the playground into separate routes that survive a narrow viewport, then adds horizontal scrolling across those pages so a wide circuit stays reachable on a phone.",
      href: "https://github.com/BPForbes/BPForbes.QPU.github.io/commit/6a34025"
    },
    {
      date: "2026-09-13",
      kind: "feature",
      project: "qpu",
      title: "Circuit protocol reference",
      detail: "Expands the QPU circuit protocol PDF reference that ships with the workbench.",
      href: "https://github.com/BPForbes/BPForbes.QPU.github.io/commit/87b77d4"
    },
    {
      date: "2026-09-17",
      kind: "release",
      project: "flinstone",
      title: "5.0.0 project-metadata contract",
      detail: "Flinstone becomes the source of truth for its own public metadata: every validated push to main publishes `project-metadata.json` inside the same Pages deployment as the lab, pinned to the exact commit the kernel was built from, and refused if the build manifest came from a different one.",
      href: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/commit/d698eae"
    },
    {
      date: "2026-09-17",
      kind: "feature",
      project: "qpu",
      title: "DECLARECHILD binding and published metadata",
      detail: "`DECLARECHILD` binds child processes before nested `RUNCHILD` expansion, and the workbench deploy publishes its own `project-metadata.json` for this site to read.",
      href: "https://github.com/BPForbes/BPForbes.QPU.github.io/commit/1925135"
    },
    {
      date: "2026-09-18",
      kind: "feature",
      project: "flinstone",
      title: "5.1.0 portfolio notification and curated releases",
      detail: "The kernel tells this site when a validated lab has actually been published \u2014 gated on the Pages job itself, not just a green run \u2014 and gains a hand-curated `releases[]` list so portfolio-worthy versions are chosen deliberately rather than scraped from the version train.",
      href: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/commit/e55f8c6"
    },
    {
      date: "2026-09-18",
      kind: "feature",
      project: "qpu",
      title: "Measurement meters and classical wires",
      detail: "Measurements draw as meters feeding a classical register on double lines, and CZ/CY render as boxed controlled gates, so a circuit reads like a textbook diagram.",
      href: "https://github.com/BPForbes/BPForbes.QPU.github.io/commit/142a529"
    },
    {
      date: "2026-09-19",
      kind: "release",
      project: "homework-central",
      title: "Ticket-rooms integration lands on main",
      detail: "The two-month integration branch merges: tickets, media and votes, the moderation neural net on Math.NET with TorchSharp-accelerated training, MinIO S3 attachments, API compression, a Rust LRU cache with a C# fallback, CodeQL gating, and an API that answers `/healthz` while migrations still run.",
      href: "https://github.com/BPForbes/Homework-Central/commit/4f27eed"
    },
    {
      date: "2026-09-19",
      kind: "feature",
      project: "keyquorum",
      title: "Authenticated org updates",
      detail: "Hardware-key reissue and key-tree restructure travel as signed, sealed update envelopes. A store applies one only when it is addressed to a label it holds, signed by the subject or an ancestor whose key it already has, and strictly in order, with a UNIQUE key as the last replay guard.",
      href: "https://github.com/BPForbes/KeyQuorum/commit/a2a2147"
    },
    {
      date: "2026-09-22",
      kind: "feature",
      project: "keyquorum",
      title: "USB slots and key COPY/MOVE",
      detail: "Device containers hold several passphrase-wrapped identities as slots, and quorum counts distinct physical devices rather than slots. Non-root restructures need a parent countersignature, and keys copy or move transactionally between devices \u2014 a moved identity leaves a ghost that keeps its history but can never sign or unlock.",
      href: "https://github.com/BPForbes/KeyQuorum/commit/cae17b8"
    },
    {
      date: "2026-09-23",
      kind: "feature",
      project: "qpu",
      title: "Teaching layer and measure gauge",
      detail: "A beginner layer with in-app gate help, a learning path and advanced example circuits, then the documented protocol operations executed for real and a measurement gauge on the canvas.",
      href: "https://github.com/BPForbes/BPForbes.QPU.github.io/commit/52b81f4"
    },
    {
      date: "2026-09-24",
      kind: "feature",
      project: "qpu",
      title: "Branching, recursion, and rotation gates",
      detail: "Measurement-controlled IF/ELSE and bounded recursion with frame inspection, RX/RY/RZ and CPHASE, consistent inverse support for every reversible gate, purity and entanglement indicators, and teleportation as a runnable example.",
      href: "https://github.com/BPForbes/BPForbes.QPU.github.io/commit/23e64ef"
    },
    {
      date: "2026-09-25",
      kind: "release",
      project: "qpu",
      title: "PhysicsEngine",
      detail: "One authoritative physics boundary for every state change: state-vector and density-matrix kernels, X/Y/Z measurement, Kraus noise channels with T1/T2 decoherence, Hamiltonian evolution, calibrated drive pulses and three-level leakage \u2014 validated on every call in development and covered by its own 134-test suite.",
      href: "https://github.com/BPForbes/BPForbes.QPU.github.io/commit/0b0d607"
    },
    {
      date: "2026-09-26",
      kind: "release",
      project: "keyquorum",
      title: "KeyQuorum Lab in the browser",
      detail: "The crate's own quorum, custody, approval, visibility and sealed-delivery code compiles to WebAssembly and runs over seeded people and mock USB drives, with live file expiry and a real ghost identity \u2014 embedded on this site as a live lab.",
      href: "https://github.com/BPForbes/KeyQuorum/commit/944b454"
    },
    {
      date: "2026-09-27",
      kind: "feature",
      project: "keyquorum",
      title: "Add a LaTeX manual for KeyQuorum",
      detail: "Documents the customer-facing keyquorum/keyquorum-device CLI end to end: hardware keys, devices and custody modes, quorum trees and locked files, password/vault protection, signatures/export/share, private sign bridges, authenticated updates (reissue/restructure), device transfer, direct file delivery, and the mailbox\u2026",
      href: "https://github.com/BPForbes/KeyQuorum/pull/37",
      identity: "pr:BPForbes/KeyQuorum#37"
    },
    {
      date: "2026-09-27",
      kind: "feature",
      project: "keyquorum",
      title: "Guided tutorials in the Lab",
      detail: "Guided tutorials are step-by-step walkthroughs of how to use the Lab GUI. Each module covers one part of the lab, a visitor picks the one they want, and each step waits for the real action to happen in the lab before moving on, rather than advancing on a click. The first modules landed with the LaTeX manual (#37), were expanded into complete workflows the next day (#38), and now teach the shorter verbs from #71.",
      href: "https://github.com/BPForbes/KeyQuorum/commit/b226705"
    },
    {
      date: "2026-09-30",
      kind: "feature",
      project: "keyquorum",
      title: "Add export support for tracked-file (.kqtf) bundles",
      detail: "- Provide a portable, sealed `KQXB` export path for complete tracked-file containers (`.kqtf`) so a verified tracked-file can be handed to a recipient without access to the local DB.",
      href: "https://github.com/BPForbes/KeyQuorum/pull/69",
      identity: "pr:BPForbes/KeyQuorum#69"
    },
    {
      date: "2026-10-02",
      kind: "feature",
      project: "keyquorum",
      title: "Feature-gate legacy CLI tests, migrate legacy inbox files, and narrow CI feature set",
      detail: "- Limit CI to the explicit runtime/profile features the project uses and avoid building unrelated feature sets by removing `--all-features` from CI jobs. - Preserve compatibility for older test code and legacy CLI verbs by introducing an opt-in feature for legacy tests.",
      href: "https://github.com/BPForbes/KeyQuorum/pull/73",
      identity: "pr:BPForbes/KeyQuorum#73"
    },
    {
      date: "2026-10-02",
      kind: "feature",
      project: "keyquorum",
      title: "Shorter command verbs (#71)",
      detail: "One-shot CLI workflows: setup, use, doctor, send and inbox replace multi-step flag chains. Defaults resolve from the flag, a recent parameter, then the stored identity, and the older deliver, file receive and relay pull spellings still work and print a note naming their replacement.\n\nThe work also covers the follow-ups merged with it: relay selection and per-relay inbox storage (#72), then migration of old inbox files, an opt-in legacy-tests feature and a narrower CI feature set (#73). The Lab GUI and its tutorials now use the new verbs, and the documentation covers both the new and the legacy spellings.",
      href: "https://github.com/BPForbes/KeyQuorum/commit/72c9bd7"
    },
    {
      date: "2026-10-12",
      kind: "release",
      project: "flinstone",
      title: "5.2.0 netlab security lab",
      detail: "`netlab`, a self-contained network-security teaching lab, arrives as a shell command for the hosted shell and the browser kernel: simulated pods of hosts, a topology view, a simulated traceroute and frame monitor, an ARP-spoof walkthrough, a pcap writer, and a defensive pcap analyzer that flags duplicate IP-to-MAC bindings. It opens no sockets and reads no real interface, and it sits behind a `SECFEAT` build flag that is off by default, so a plain build and the main lab ship without it.",
      href: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/pull/371",
      identity: "pr:BPForbes/Bailey-Forbes-Flinstone#371"
    },
    {
      date: "2026-10-20",
      kind: "release",
      project: "flinstone",
      title: "5.2.1 the lab reports its own version",
      detail: "The browser lab's `version` command prints the build's own `VERSION_LINE` instead of a hard-coded \"4.5.2 lab\", so a main build shows its release and a develop build shows its prerelease line.",
      href: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/pull/377"
    },
    {
      date: "2026-10-20",
      kind: "release",
      project: "flinstone",
      title: "5.2.2 main and develop labs side by side",
      detail: "Main publishes its lab to the root of a `publisher` deployment branch that holds built labs only and keeps the develop slot as it was, so a main deploy no longer removes the In development lab.",
      href: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/pull/380"
    },
    {
      date: "2026-10-03",
      kind: "feature",
      project: "keyquorum",
      title: "Add security scanning CI, an SBOM job, a security policy and strict SOC 2 review rules",
      detail: "Adds the quick SOC 2-readiness items: automated dependency, secret and static scanning, an SBOM, a security policy, and strict review rules for CodeRabbit, Codex and Claude. No Rust or Lab behavior changes.",
      href: "https://github.com/BPForbes/KeyQuorum/pull/74",
      identity: "pr:BPForbes/KeyQuorum#74"
    },
    {
      date: "2026-10-04",
      kind: "feature",
      project: "keyquorum",
      title: "SOC 2 audit: relay hardening, signed audit trail, zeroized secrets, outbox and inbox ring buffers",
      detail: "A repository audit against the SOC 2 Trust Services Criteria, built on the review rules and security tooling from #74. Every control, its evidence and the audit log are in the new `docs/soc2-controls.md`. `main` (through `d0b10af`, all Dependabot upgrades) is merged in, and the conflicts are resolved.",
      href: "https://github.com/BPForbes/KeyQuorum/pull/84",
      identity: "pr:BPForbes/KeyQuorum#84"
    },
    {
      date: "2026-10-08",
      kind: "feature",
      project: "keyquorum",
      title: "Add sealed backups, blob storage, packages, and enrollment support",
      detail: "This PR implements four major features for KeyQuorum: sealed database backups to R2, large letter storage in R2 buckets, provider packages (`.kqpkg`) for client setup, and enrollment requests (`.kqreq`) for key distribution.",
      href: "https://github.com/BPForbes/KeyQuorum/pull/105",
      identity: "pr:BPForbes/KeyQuorum#105"
    },
    {
      date: "2026-10-09",
      kind: "feature",
      project: "keyquorum",
      title: "Add an isolated Access-protected console preview candidate",
      detail: "The public relay bot preview does not serve the admin console. This adds a separate Access-protected console preview that composes the existing relay and admin handlers around one preview-local Durable Object. Its root opens `/relay/admin/`;",
      href: "https://github.com/BPForbes/KeyQuorum/pull/117",
      identity: "pr:BPForbes/KeyQuorum#117"
    },
    {
      date: "2026-10-19",
      kind: "feature",
      project: "keyquorum",
      title: "Add ffi/identity: C-callable account heritage for Flinstone",
      detail: "A standalone crate, `ffi/identity`, built as `libkeyquorum_identity.a` with `include/keyquorum_identity.h`, so the Flinstone shell can use KeyQuorum's rules for account heritage instead of re-implementing them in C.",
      href: "https://github.com/BPForbes/KeyQuorum/pull/129",
      identity: "pr:BPForbes/KeyQuorum#129"
    },
    {
      date: "2026-10-29",
      kind: "feature",
      project: "keyquorum",
      title: "Export history event and outcome names (files ABI 2)",
      detail: 'Adds `kq_file_event_name(code)` and `kq_file_outcome_name(code)` to the files C ABI. Each returns the static NUL-terminated name of a history event type or outcome ("EditCheckedIn", "Success", ...), or `NULL` for a code this build does not know (a history written by a newer build). The caller never frees the string.',
      href: "https://github.com/BPForbes/KeyQuorum/pull/148",
      identity: "pr:BPForbes/KeyQuorum#148"
    },
    {
      date: "2026-11-07",
      kind: "feature",
      project: "keyquorum",
      title: "A `no_std` core for the Flinstone image",
      detail: "A `host` feature splits the crate: without it the crypto, key, file-history, slot-token, bridge-proof and access-policy code builds as `no_std` with no SQLite, `std` or OS, and `ffi/identity` exposes it to C for Flinstone's freestanding image. Default builds are unchanged. Adds signed error reports (KQER) and an `x86_64-unknown-none` build.",
      href: "https://github.com/BPForbes/KeyQuorum/pull/180"
    },
    {
      date: "2026-11-10",
      kind: "feature",
      project: "keyquorum",
      title: "`kq_file_head_author` (files ABI 5)",
      detail: "Names the author of a file's single head for Flinstone, with distinct results for a fork, an empty file, a malformed container and a short buffer, and adds a `wasm32` no-default-features CI build. A re-proposal of #186, which was merged and then reverted.",
      href: "https://github.com/BPForbes/KeyQuorum/pull/187"
    },
    {
      date: "2026-11-11",
      kind: "feature",
      project: "keyquorum",
      title: "Parent-key assembly from children (ABI 6)",
      detail: "A parent account's signing seed is split among its children and assembled again from the unlocked ones, with no database, so Flinstone can do it from C (`kq_assembly_*`). The recovered seed is accepted only if it derives the parent's expected public key.",
      href: "https://github.com/BPForbes/KeyQuorum/pull/188"
    },
    {
      date: "2026-11-16",
      kind: "feature",
      project: "keyquorum",
      title: "Co-signed sudo and in-library slot provisioning (ABI 7)",
      detail: "`kq_slot_seal` lets an embedder make a slot token from an account's own keys without the `keyquorum-device` CLI, and `kq_sudo_sign` / `kq_sudo_verify` give an elevation two signatures, the invoking account's and Root's, passing only when both verify.",
      href: "https://github.com/BPForbes/KeyQuorum/pull/194"
    },
    {
      date: "2026-11-05",
      kind: "release",
      project: "devops-team",
      title: "First version: skill, language setup and Claude mod",
      detail: "The repository opens with the team skill, a file that says what build, test, lint and scan mean for each language, and a mod that holds back `git push` until the person allows it.",
      href: "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/commit/13ad2ff7a2822abb5d44730309ebd4644f77bbb6"
    },
    {
      date: "2026-11-05",
      kind: "feature",
      project: "devops-team",
      title: "Install by chat through an MCP server",
      detail: "An assistant can set up a project by talking to the server. The same day adds setup data for services such as Docker and cloud hosts, a sandbox, linked change stories, a cleanup skill with clean-code rules, and an optional Lean 4 proof step.",
      href: "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/commit/58dc91ab324a1d0ae7a56b452237da9b2a5bcf34"
    },
    {
      date: "2026-11-20",
      kind: "feature",
      project: "devops-team",
      title: "Repository mind map",
      detail: "A map of the project\u2019s modules, files, functions and docs that an agent reads before it opens files.",
      href: "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/1"
    },
    {
      date: "2026-11-20",
      kind: "feature",
      project: "devops-team",
      title: "Comment rules and project standards",
      detail: "A lint gate, a comment audit and a `standards.json` that sets limits such as function size and nesting, with overrides for each project.",
      href: "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/2"
    },
    {
      date: "2026-11-24",
      kind: "feature",
      project: "devops-team",
      title: "The person outranks every agent",
      detail: "Client authority, an identity for each agent, and the `/devops` command modes.",
      href: "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/7"
    },
    {
      date: "2026-11-24",
      kind: "feature",
      project: "devops-team",
      title: "Goal board and checked hand-offs",
      detail: "Hand-offs become JSON messages that a server checks, records and routes. Work is assigned to named agents, and a team cannot judge what it wrote. Built across pull requests 9, 10 and 11.",
      href: "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/9"
    },
    {
      date: "2026-11-24",
      kind: "feature",
      project: "devops-team",
      title: "Team leads and Scrum meetings",
      detail: "Team leads run planning, daily scrums, refinement and retrospectives, and sign their team\u2019s work done.",
      href: "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/25"
    },
    {
      date: "2026-11-25",
      kind: "feature",
      project: "devops-team",
      title: "On and off switch",
      detail: "`/devops on` and `/devops off` turn the whole skill on or off, and the choice lasts between sessions.",
      href: "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/27"
    },
    {
      date: "2026-11-25",
      kind: "feature",
      project: "devops-team",
      title: "Business Analyst and a joint Sprint Review",
      detail: "The person becomes the Agile client. A Business Analyst keeps their goals, and all the teams share one Sprint Review.",
      href: "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/29"
    },
    {
      date: "2026-11-28",
      kind: "feature",
      project: "devops-team",
      title: "Autopilot sprints and a dashboard",
      detail: "Sprints follow one another until the client is satisfied. Each agent gets a catalog of the code its work touches, and a dashboard shows the run.",
      href: "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/31"
    },
    {
      date: "2026-11-28",
      kind: "release",
      project: "devops-team",
      title: "Version 0.2.0",
      detail: "Versioning for the project itself, with 0.2.0 as its first tagged version.",
      href: "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/32"
    },
    {
      date: "2026-12-08",
      kind: "feature",
      project: "devops-team",
      title: "Approvals that cannot be skipped",
      detail: "A publication gate and a chain of recorded signatures from teammate to client. This brings the 0.3.0 version number to main.",
      href: "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/33"
    },
    {
      date: "2026-12-08",
      kind: "feature",
      project: "devops-team",
      title: "Work items and permissions",
      detail: "Each role gets its own commands and permissions, work gets tracked items, and a goal closes at a stated level.",
      href: "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/34"
    },
    {
      date: "2026-12-08",
      kind: "feature",
      project: "devops-team",
      title: "Claude Code, Cursor and Codex from one role registry",
      detail: "Twelve roles live in one file, and setup writes the right agents for each of the three hosts.",
      href: "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/36"
    },
    {
      date: "2026-12-08",
      kind: "feature",
      project: "devops-team",
      title: "Goal completion lifecycle",
      detail: "The path from a finished goal to the client\u2019s decision. The pull request says seven agent teams built it with the skill itself.",
      href: "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/37"
    },
    {
      date: "2026-12-08",
      kind: "feature",
      project: "devops-team",
      title: "Replacing agents that ignore the client",
      detail: "An agent that skips or argues past an order is replaced, and its work is handed on. Adds strictness levels.",
      href: "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/40"
    },
    {
      date: "2026-12-08",
      kind: "feature",
      project: "devops-team",
      title: "Project memory",
      detail: "A log of the person\u2019s feedback and overrides that later sessions read.",
      href: "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/41"
    },
    {
      date: "2026-12-10",
      kind: "feature",
      project: "devops-team",
      title: "Project map with boundaries",
      detail: "Symbol search, a ranked map and module boundaries. The pull request reports its example falling from 28,971 to 9,156 tokens.",
      href: "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/42"
    },
    {
      date: "2026-12-10",
      kind: "feature",
      project: "devops-team",
      title: "A shared sprint clock",
      detail: "Agents share one virtual day and tick. The clock stops at each meeting until the team lead holds it or the client waives it.",
      href: "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/43"
    },
    {
      date: "2026-12-24",
      kind: "release",
      project: "devops-team",
      title: "Version 0.3.0",
      detail: "Tags main as it stood after the 10 December work: recorded approvals, work items and permissions, project memory, and the shared sprint clock.",
      href: "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/commit/99a46472327cdfd4c5e79f102a08f06713132b6a"
    }
  ],
  namedReleases: {
    flinstone: [
      {
        id: "2-2-4-3-2-3",
        version: "2.2.4 \u2013 3.2.3",
        startDate: "2026-05-11",
        endDate: "2026-05-12",
        summary: "Shell \xB7 FAT32 \xB7 AArch64 \xB7 disk history",
        description: "Syscall-style shell dispatch, FAT32 host volumes, AArch64/Pi defaults, disk-backed history, OS roadmap.",
        url: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/main/version/locked"
      },
      {
        id: "3-3-0",
        version: "3.3.0",
        startDate: "2026-05-12",
        endDate: null,
        summary: "fs_jail \xB7 audit \xB7 FL1 history",
        description: "Contract surfaces for fs_jail and audit; FL1 history vs post-exec audit log.",
        url: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/main/version/locked"
      },
      {
        id: "4-0-0-4-0-1",
        version: "4.0.0 / 4.0.1",
        startDate: "2026-05-18",
        endDate: "2026-05-19",
        summary: "Contracts \xB7 IPC/VFS \xB7 serial-j1",
        description: "Inheritable system contracts; then IPC/VFS/shell hardening and serial -j1 default builds.",
        url: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/main/version/locked"
      },
      {
        id: "4-1-0-4-1-1",
        version: "4.1.0 / 4.1.1",
        startDate: "2026-05-23",
        endDate: "2026-05-24",
        summary: "Identity \xB7 su/sudo \xB7 issue sweep",
        description: "Identity stack; then issues #169-#222 (ARM ABI, sessions, batch argv, SHA-256 fetches, threadpool).",
        url: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/main/version/locked"
      },
      {
        id: "4-2-0",
        version: "4.2.0",
        startDate: "2026-06-19",
        endDate: null,
        summary: "P3 networking \xB7 WSL \xB7 Linux hosting",
        description: "P3 networking, server foundations, WSL and native Linux integration.",
        url: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/main/version/locked"
      },
      {
        id: "4-3-0",
        version: "4.3.0",
        startDate: "2026-09-13",
        endDate: null,
        summary: "Wi-Fi \xB7 WPA2/WPA3-SAE \xB7 nl80211",
        description: "Production Wi-Fi: 802.11ax drivers, WPA2 and WPA3-SAE supplication, FullMAC and nl80211 backends, TWT, and post-association DHCP.",
        url: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/main/version/locked"
      },
      {
        id: "4-4-0",
        version: "4.4.0",
        startDate: "2026-09-14",
        endDate: null,
        summary: "Browser-kernel contract \xB7 CI gate",
        description: "Schema-versioned P8 browser-kernel artifact contract, a static lab harness, and a fail-closed CI promotion gate.",
        url: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/main/version/locked"
      },
      {
        id: "4-5-0",
        version: "4.5.0",
        startDate: "2026-09-14",
        endDate: null,
        summary: "Freestanding boot \xB7 lab identity",
        description: "Freestanding x86-64 BIOS boot candidate with long-mode entry, lab identity, and concurrent sessions. States plainly that the guest is not the hosted ELF.",
        url: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/main/version/locked"
      },
      {
        id: "4-5-1-4-5-3",
        version: "4.5.1 \u2013 4.5.3",
        startDate: "2026-09-15",
        endDate: null,
        summary: "Relay CI \xB7 Cloudflare lab \xB7 guest DNS",
        description: "Relay CI stabilised and Cloudflare Worker artifacts for first-visit lab boot; the QMP cont timeout fixed; guest DNS moved to same-origin /lab-dns with a Cloudflare DoH fallback.",
        url: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/main/version/locked"
      },
      {
        id: "4-5-4",
        version: "4.5.4",
        startDate: "2026-09-15",
        endDate: null,
        summary: "Emscripten shell \xB7 shared relay",
        description: "Sandboxed Emscripten Flinstone Shell as the default lab, and a shared relay room on a Cloudflare Durable Object with BroadcastChannel fallback. Latest GM promote on main.",
        url: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/main/version/locked"
      },
      {
        id: "5-0-0",
        version: "5.0.0",
        startDate: "2026-09-17",
        endDate: null,
        summary: "Project-metadata contract \xB7 Pages",
        description: "Flintstone publishes project-metadata.json alongside its validated browser lab on every promoted deploy: GitHub-derived languages, a merged-pull-request timeline, and release milestones, gated by the same fail-closed promotion checks as the lab itself.",
        url: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/main/version/locked"
      },
      {
        id: "5-1-0",
        version: "5.1.0",
        startDate: "2026-09-18",
        endDate: null,
        summary: "Portfolio notification \xB7 curated releases",
        description: "Notifies bailey-forbes.com only after the validated lab is actually published, and adds a hand-curated releases list to project-metadata.json.",
        url: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/main/version/locked"
      },
      {
        id: "5-2-0",
        version: "5.2.0",
        startDate: "2026-10-12",
        endDate: null,
        summary: "netlab teaching lab \xB7 SECFEAT flag",
        description: "A simulated network-security teaching lab (pods, traceroute, ARP-spoof walkthrough, pcap writer and analyzer) that opens no sockets, behind a SECFEAT build flag that is off by default.",
        url: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/main/version/locked"
      },
      {
        id: "5-2-1-5-2-2",
        version: "5.2.1 / 5.2.2",
        startDate: "2026-10-20",
        endDate: null,
        summary: "Lab version line \xB7 publisher branch",
        description: "The browser lab prints the build's own version line; then main publishes its lab from a publisher branch so a main deploy keeps the In development lab.",
        url: "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/main/version/locked"
      }
    ]
  }
};
export {
  PORTFOLIO
};
