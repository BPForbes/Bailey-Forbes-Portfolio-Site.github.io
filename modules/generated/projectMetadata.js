const GENERATED_PROJECT_METADATA = {
  "schemaVersion": 1,
  "generatedAt": "2026-12-25T12:15:30.251Z",
  "projects": {
    "devops-team": {
      "repository": "BPForbes/Devops-Multi-Agent-Team-Skill",
      "repositoryUrl": "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill",
      "owner": "BPForbes",
      "name": "Devops-Multi-Agent-Team-Skill",
      "defaultBranch": "main",
      "createdAt": "2026-11-05T14:37:35Z",
      "pushedAt": "2026-12-24T14:37:17Z",
      "commitCount": 646,
      "mergedPullRequestCount": 29,
      "pullRequestCount": 56,
      "latestVersion": "0.3.0",
      "latestVersionSource": "git-tag",
      "languages": [
        {
          "name": "JavaScript",
          "bytes": 2285050,
          "pct": 86.9
        },
        {
          "name": "TypeScript",
          "bytes": 341734,
          "pct": 13
        },
        {
          "name": "Shell",
          "bytes": 108,
          "pct": 0.1
        }
      ],
      "generatedTimelineEvents": [
        {
          "date": "2026-12-08",
          "kind": "feature",
          "project": "devops-team",
          "title": "Fire seats that ignore the person, imply prerequisites, add strictness levels",
          "detail": "Stacked on #37 (`claude/adoring-babbage-clvrg5-sprint1`).",
          "href": "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/40",
          "identity": "pr:BPForbes/Devops-Multi-Agent-Team-Skill#40"
        },
        {
          "date": "2026-12-08",
          "kind": "feature",
          "project": "devops-team",
          "title": "Discover roles from agents/, make non-standard roles non-authoritative, migrate inline comments to docs (stacked on #34)",
          "detail": "Stacked on #34 (`claude/adoring-babbage-clvrg5-pod`). Roles now come from `agents/` instead of a hand-written list, a non-standard role found there can take work but has no authority, the research-to-sign-off flow names every standard role, and inline comments in the plugin source move to `docs/orchestrator-design.md`.",
          "href": "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/35",
          "identity": "pr:BPForbes/Devops-Multi-Agent-Team-Skill#35"
        },
        {
          "date": "2026-12-02",
          "kind": "feature",
          "project": "devops-team",
          "title": "Sprint 1: QA and Security fixes, Node 18 test fix (stacked on #37)",
          "detail": "This PR is stacked on #37 (`claude/adoring-babbage-clvrg5-sprint1`, head `41b996c`). It carries the rest of sprint 1: `41b996c..a8787cd`, the QA and Security fixes merged on top of the feature work, plus the Node 18 test fix `ae49607`. 29 files.",
          "href": "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/38",
          "identity": "pr:BPForbes/Devops-Multi-Agent-Team-Skill#38"
        },
        {
          "date": "2026-11-25",
          "kind": "feature",
          "project": "devops-team",
          "title": "Persist /devops off via enabledPlugins; add skill on|off controls",
          "detail": "Agents were ignoring `/devops off` because that switch only flipped session state (and older plugin builds did not even list it). This PR makes the skill-wide switch also write project `.claude/settings.json`, and adds per-skill `skillOverrides` helpers.",
          "href": "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/28",
          "identity": "pr:BPForbes/Devops-Multi-Agent-Team-Skill#28"
        },
        {
          "date": "2026-11-25",
          "kind": "feature",
          "project": "devops-team",
          "title": "Add development bypass and /devops on|off skill switch",
          "detail": "Role contingencies in the DevOps multi-agent skill could deadlock development (no coding or pushing) even when the human ordered the work. This change makes **explicit human development orders win over this skill\u2019s process rules**, and adds a master switch to turn the whole skill on or off.",
          "href": "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/27",
          "identity": "pr:BPForbes/Devops-Multi-Agent-Team-Skill#27"
        },
        {
          "date": "2026-11-24",
          "kind": "feature",
          "project": "devops-team",
          "title": "Phase 12: security sign-off gate, per-team boards, needs_attention",
          "detail": "Stacked on the phase 11 end-to-end PR (#23).",
          "href": "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/24",
          "identity": "pr:BPForbes/Devops-Multi-Agent-Team-Skill#24"
        },
        {
          "date": "2026-11-20",
          "kind": "feature",
          "project": "devops-team",
          "title": "Add a comment gate, a comment-or-docs rule and per-language comment style guides",
          "detail": "Coders, Cleaners and Reviewers now ask three questions before a comment (needed? more than the executed code? the design choice, not the implementation?), decide whether the text belongs in the docs instead, and follow the language's standard comment style guide (languages.json docs.guide, shown in the profile).",
          "href": "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/2",
          "identity": "pr:BPForbes/Devops-Multi-Agent-Team-Skill#2"
        },
        {
          "date": "2026-11-20",
          "kind": "feature",
          "project": "devops-team",
          "title": "Add a repository mind map that seats read before opening files",
          "detail": "New scripts/devops-mindmap.mjs and MCP tools mindmap_build, mindmap_status and mindmap_query. The map records documentation (title, summary, headings, links), modules (dependencies both ways, libraries, exports), file imports and importers, functions and classes with signatures and line ranges, call links, libraries de\u2026",
          "href": "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/pull/1",
          "identity": "pr:BPForbes/Devops-Multi-Agent-Team-Skill#1"
        }
      ],
      "source": "github",
      "fetchedAt": "2026-12-25T12:15:30.251Z"
    },
    "flinstone": {
      "repository": "BPForbes/Bailey-Forbes-Flinstone",
      "repositoryUrl": "https://github.com/BPForbes/Bailey-Forbes-Flinstone",
      "owner": "BPForbes",
      "name": "Bailey-Forbes-Flinstone",
      "defaultBranch": "main",
      "createdAt": "2025-05-28T17:51:02Z",
      "pushedAt": "2026-12-11T12:23:43Z",
      "commitCount": 525,
      "mergedPullRequestCount": 191,
      "pullRequestCount": 253,
      "latestVersion": "5.2.2",
      "latestVersionSource": "version-manifest:version/locked",
      "languages": [
        {
          "name": "C",
          "bytes": 2909179,
          "pct": 76.8
        },
        {
          "name": "Shell",
          "bytes": 213436,
          "pct": 5.6
        },
        {
          "name": "Python",
          "bytes": 178807,
          "pct": 4.7
        },
        {
          "name": "JavaScript",
          "bytes": 156772,
          "pct": 4.1
        },
        {
          "name": "Assembly",
          "bytes": 143978,
          "pct": 3.8
        },
        {
          "name": "Makefile",
          "bytes": 76697,
          "pct": 2
        },
        {
          "name": "C++",
          "bytes": 62853,
          "pct": 1.7
        },
        {
          "name": "CSS",
          "bytes": 15101,
          "pct": 0.4
        },
        {
          "name": "CMake",
          "bytes": 13576,
          "pct": 0.4
        },
        {
          "name": "HTML",
          "bytes": 10731,
          "pct": 0.3
        },
        {
          "name": "Nix",
          "bytes": 1846,
          "pct": 0.1
        },
        {
          "name": "Linker Script",
          "bytes": 252,
          "pct": 0.1
        }
      ],
      "generatedTimelineEvents": [
        {
          "date": "2026-10-20",
          "kind": "feature",
          "project": "flinstone",
          "title": "Lab: publish main to the root of the publisher deployment branch (5.2.2)",
          "detail": "Merged pull request #380: Lab: publish main to the root of the publisher deployment branch (5.2.2).",
          "href": "https://github.com/BPForbes/Bailey-Forbes-Flinstone/pull/380",
          "identity": "pr:BPForbes/Bailey-Forbes-Flinstone#380"
        },
        {
          "date": "2026-10-20",
          "kind": "feature",
          "project": "flinstone",
          "title": "Lab version command reports the build's version (5.2.1)",
          "detail": "Merged pull request #377: Lab version command reports the build's version (5.2.1).",
          "href": "https://github.com/BPForbes/Bailey-Forbes-Flinstone/pull/377",
          "identity": "pr:BPForbes/Bailey-Forbes-Flinstone#377"
        },
        {
          "date": "2026-10-12",
          "kind": "feature",
          "project": "flinstone",
          "title": "Promote develop to main: netlab security lab (SECFEAT) and the second Pages variant",
          "detail": "Merged pull request #371: Promote develop to main: netlab security lab (SECFEAT) and the second Pages variant.",
          "href": "https://github.com/BPForbes/Bailey-Forbes-Flinstone/pull/371",
          "identity": "pr:BPForbes/Bailey-Forbes-Flinstone#371"
        },
        {
          "date": "2026-09-17",
          "kind": "feature",
          "project": "flinstone",
          "title": "Publish project-metadata.json with the validated browser lab (v5.0.0)",
          "detail": "Merged pull request #360: feat(metadata): publish project-metadata.json with the validated browser lab (v5.0.0).",
          "href": "https://github.com/BPForbes/Bailey-Forbes-Flinstone/pull/360",
          "identity": "pr:BPForbes/Bailey-Forbes-Flinstone#360"
        },
        {
          "date": "2026-09-15",
          "kind": "feature",
          "project": "flinstone",
          "title": "Emscripten Flinstone Shell sandbox and relay identity fixes",
          "detail": "Merged pull request #359: feat(lab): Emscripten Flinstone Shell sandbox and relay identity fixes.",
          "href": "https://github.com/BPForbes/Bailey-Forbes-Flinstone/pull/359",
          "identity": "pr:BPForbes/Bailey-Forbes-Flinstone#359"
        },
        {
          "date": "2026-09-14",
          "kind": "feature",
          "project": "flinstone",
          "title": "Add x86_64 freestanding BIOS boot candidate, schema-v2 metadata, browser-lab harness, and promotion gate updates",
          "detail": "Merged pull request #355: Add x86_64 freestanding BIOS boot candidate, schema-v2 metadata, browser-lab harness, and promotion gate updates.",
          "href": "https://github.com/BPForbes/Bailey-Forbes-Flinstone/pull/355",
          "identity": "pr:BPForbes/Bailey-Forbes-Flinstone#355"
        },
        {
          "date": "2026-09-14",
          "kind": "feature",
          "project": "flinstone",
          "title": "Add kernel artifact contract and fix network defects",
          "detail": "Merged pull request #354: feat(browser): add kernel artifact contract and fix network defects.",
          "href": "https://github.com/BPForbes/Bailey-Forbes-Flinstone/pull/354",
          "identity": "pr:BPForbes/Bailey-Forbes-Flinstone#354"
        },
        {
          "date": "2026-09-13",
          "kind": "feature",
          "project": "flinstone",
          "title": "Close #328 \u2014 P3-10 / P4-01 production Wi-Fi \u2705 (#338)",
          "detail": "Merged pull request #339: feat(wifi): close #328 \u2014 P3-10 / P4-01 production Wi-Fi \u2705 (#338).",
          "href": "https://github.com/BPForbes/Bailey-Forbes-Flinstone/pull/339",
          "identity": "pr:BPForbes/Bailey-Forbes-Flinstone#339"
        },
        {
          "date": "2026-05-24",
          "kind": "feature",
          "project": "flinstone",
          "title": "Merge(develop\u2192main): promote develop to main \u2014 4.1.1 GM=1 BUILD 3",
          "detail": "Merged pull request #229: merge(develop\u2192main): promote develop to main \u2014 4.1.1 GM=1 BUILD 3.",
          "href": "https://github.com/BPForbes/Bailey-Forbes-Flinstone/pull/229",
          "identity": "pr:BPForbes/Bailey-Forbes-Flinstone#229"
        }
      ],
      "namedReleases": [
        {
          "id": "5-0-0",
          "version": "5.0.0",
          "startDate": "2026-09-17",
          "endDate": null,
          "summary": "Project-metadata contract \xB7 Pages",
          "description": "Flintstone publishes project-metadata.json alongside its validated browser lab on every promoted deploy: GitHub-derived languages, a merged-pull-request timeline, and release milestones, gated by the same fail-closed promotion checks as the lab itself. Latest GA on main.",
          "url": "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/152dacd491db0ffcfc9e4b5b035cf8de025e723b/version/locked"
        },
        {
          "id": "4-5-4",
          "version": "4.5.4",
          "startDate": "2026-09-15",
          "endDate": null,
          "summary": "Emscripten shell \xB7 shared relay",
          "description": "Sandboxed Emscripten Flinstone Shell as the default lab, and a shared relay room on a Cloudflare Durable Object with BroadcastChannel fallback. Latest GM promote on main.",
          "url": "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/152dacd491db0ffcfc9e4b5b035cf8de025e723b/version/locked"
        },
        {
          "id": "4-5-1-4-5-3",
          "version": "4.5.1 \u2013 4.5.3",
          "startDate": "2026-09-15",
          "endDate": null,
          "summary": "Relay CI \xB7 Cloudflare lab \xB7 guest DNS",
          "description": "Relay CI stabilised and Cloudflare Worker artifacts for first-visit lab boot; the QMP cont timeout fixed; guest DNS moved to same-origin /lab-dns with a Cloudflare DoH fallback.",
          "url": "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/152dacd491db0ffcfc9e4b5b035cf8de025e723b/version/locked"
        },
        {
          "id": "4-5-0",
          "version": "4.5.0",
          "startDate": "2026-09-14",
          "endDate": null,
          "summary": "Freestanding boot \xB7 lab identity",
          "description": "Freestanding x86-64 BIOS boot candidate with long-mode entry, lab identity, and concurrent sessions. States plainly that the guest is not the hosted ELF.",
          "url": "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/152dacd491db0ffcfc9e4b5b035cf8de025e723b/version/locked"
        },
        {
          "id": "4-4-0",
          "version": "4.4.0",
          "startDate": "2026-09-14",
          "endDate": null,
          "summary": "Browser-kernel contract \xB7 CI gate",
          "description": "Schema-versioned P8 browser-kernel artifact contract, a static lab harness, and a fail-closed CI promotion gate.",
          "url": "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/152dacd491db0ffcfc9e4b5b035cf8de025e723b/version/locked"
        },
        {
          "id": "4-3-0",
          "version": "4.3.0",
          "startDate": "2026-09-13",
          "endDate": null,
          "summary": "Wi-Fi \xB7 WPA2/WPA3-SAE \xB7 nl80211",
          "description": "Production Wi-Fi: 802.11ax drivers, WPA2 and WPA3-SAE supplication, FullMAC and nl80211 backends, TWT, and post-association DHCP.",
          "url": "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/152dacd491db0ffcfc9e4b5b035cf8de025e723b/version/locked"
        },
        {
          "id": "4-2-0",
          "version": "4.2.0",
          "startDate": "2026-06-19",
          "endDate": null,
          "summary": "P3 networking \xB7 WSL \xB7 Linux hosting",
          "description": "P3 networking, server foundations, WSL and native Linux integration.",
          "url": "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/152dacd491db0ffcfc9e4b5b035cf8de025e723b/version/locked"
        },
        {
          "id": "4-1-0-4-1-1",
          "version": "4.1.0 / 4.1.1",
          "startDate": "2026-05-23",
          "endDate": "2026-05-24",
          "summary": "Identity \xB7 su/sudo \xB7 issue sweep",
          "description": "Identity stack; then issues #169-#222 (ARM ABI, sessions, batch argv, SHA-256 fetches, threadpool).",
          "url": "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/152dacd491db0ffcfc9e4b5b035cf8de025e723b/version/locked"
        },
        {
          "id": "4-0-0-4-0-1",
          "version": "4.0.0 / 4.0.1",
          "startDate": "2026-05-18",
          "endDate": "2026-05-19",
          "summary": "Contracts \xB7 IPC/VFS \xB7 serial-j1",
          "description": "Inheritable system contracts; then IPC/VFS/shell hardening and serial -j1 default builds.",
          "url": "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/152dacd491db0ffcfc9e4b5b035cf8de025e723b/version/locked"
        },
        {
          "id": "3-3-0",
          "version": "3.3.0",
          "startDate": "2026-05-12",
          "endDate": null,
          "summary": "fs_jail \xB7 audit \xB7 FL1 history",
          "description": "Contract surfaces for fs_jail and audit; FL1 history vs post-exec audit log.",
          "url": "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/152dacd491db0ffcfc9e4b5b035cf8de025e723b/version/locked"
        },
        {
          "id": "2-2-4-3-2-3",
          "version": "2.2.4 \u2013 3.2.3",
          "startDate": "2026-05-11",
          "endDate": "2026-05-12",
          "summary": "Shell \xB7 FAT32 \xB7 AArch64 \xB7 disk history",
          "description": "Syscall-style shell dispatch, FAT32 host volumes, AArch64/Pi defaults, disk-backed history, OS roadmap.",
          "url": "https://github.com/BPForbes/Bailey-Forbes-Flinstone/tree/152dacd491db0ffcfc9e4b5b035cf8de025e723b/version/locked"
        }
      ],
      "source": "contract",
      "fetchedAt": "2026-12-25T12:15:26.871Z"
    },
    "homework-central": {
      "repository": "BPForbes/Homework-Central",
      "repositoryUrl": "https://github.com/BPForbes/Homework-Central",
      "owner": "BPForbes",
      "name": "Homework-Central",
      "defaultBranch": "main",
      "description": "A community platform for people to collaborate when it comes to each other\u2019s education.",
      "createdAt": "2026-06-07T21:07:48Z",
      "pushedAt": "2026-12-11T08:23:27Z",
      "commitCount": 27,
      "mergedPullRequestCount": 65,
      "pullRequestCount": 82,
      "languages": [
        {
          "name": "C#",
          "bytes": 1998210,
          "pct": 67.3
        },
        {
          "name": "TypeScript",
          "bytes": 602509,
          "pct": 20.3
        },
        {
          "name": "CSS",
          "bytes": 123961,
          "pct": 4.2
        },
        {
          "name": "Shell",
          "bytes": 92015,
          "pct": 3.1
        },
        {
          "name": "PowerShell",
          "bytes": 84717,
          "pct": 2.9
        },
        {
          "name": "Rust",
          "bytes": 53821,
          "pct": 1.8
        },
        {
          "name": "Dockerfile",
          "bytes": 6058,
          "pct": 0.2
        },
        {
          "name": "JavaScript",
          "bytes": 2039,
          "pct": 0.1
        },
        {
          "name": "HTML",
          "bytes": 845,
          "pct": 0.1
        }
      ],
      "generatedTimelineEvents": [
        {
          "date": "2026-07-23",
          "kind": "feature",
          "project": "homework-central",
          "title": "Add 2D neural mesh slices, worker projection, and k8s training/viz split",
          "detail": "- Adds **2D slice** mode on the neural mesh: one layer at a time, **top-down** or **side** perspective, with Prev/Next slice navigation (Volume mode unchanged). - Moves mesh build/projection onto a **Web Worker** so orbit/slice stays off the UI thread.",
          "href": "https://github.com/BPForbes/Homework-Central/pull/62",
          "identity": "pr:BPForbes/Homework-Central#62"
        },
        {
          "date": "2026-07-21",
          "kind": "feature",
          "project": "homework-central",
          "title": "Add tutor subject text processor (aliases, case-fold, spell-check)",
          "detail": "Adds a deterministic **tutor subject text processor / extractor** for intake free-text (`tutor-subjects`). This is vocabulary + Levenshtein \u2014 not a new neural cascade \u2014 so applicants get immediate verify/re-enter feedback before ticket creation.",
          "href": "https://github.com/BPForbes/Homework-Central/pull/55",
          "identity": "pr:BPForbes/Homework-Central#55"
        },
        {
          "date": "2026-07-21",
          "kind": "feature",
          "project": "homework-central",
          "title": "Add training session removal and concurrent ticket generation",
          "detail": "This PR adds the ability to remove neural network training sessions and optimizes synthetic ticket generation by running it concurrently instead of sequentially.",
          "href": "https://github.com/BPForbes/Homework-Central/pull/52",
          "identity": "pr:BPForbes/Homework-Central#52"
        },
        {
          "date": "2026-07-15",
          "kind": "feature",
          "project": "homework-central",
          "title": "UI redesign onto main (water theme, Preview editor gate)",
          "detail": "Replays the water-themed UI redesign and related backend work onto current `main`. The previous `claude/ui-redesign-ground-up-tbtuj5` branch had rewritten SHAs with no common history, so GitHub could not open a PR.",
          "href": "https://github.com/BPForbes/Homework-Central/pull/47",
          "identity": "pr:BPForbes/Homework-Central#47"
        },
        {
          "date": "2026-07-15",
          "kind": "feature",
          "project": "homework-central",
          "title": "Claude/UI redesign ground up tbtuj5",
          "detail": "**Summary**",
          "href": "https://github.com/BPForbes/Homework-Central/pull/45",
          "identity": "pr:BPForbes/Homework-Central#45"
        },
        {
          "date": "2026-07-15",
          "kind": "feature",
          "project": "homework-central",
          "title": "Claude/UI redesign custom channels conflicts 4f93xy",
          "detail": "Merged pull request #43: Claude/UI redesign custom channels conflicts 4f93xy.",
          "href": "https://github.com/BPForbes/Homework-Central/pull/43",
          "identity": "pr:BPForbes/Homework-Central#43"
        },
        {
          "date": "2026-07-15",
          "kind": "feature",
          "project": "homework-central",
          "title": "Redesign chat layout with persistent water-themed navigation",
          "detail": "- keep chat navigation permanently visible and keep formatting controls available in preview mode - optimize water rendering by removing nested blur, repaint-heavy animation, and universal transition fan-out - add compositor-only water motion and throttled backend-mutation droplet feedback - round and fill chat surface\u2026",
          "href": "https://github.com/BPForbes/Homework-Central/pull/40",
          "identity": "pr:BPForbes/Homework-Central#40"
        },
        {
          "date": "2026-07-10",
          "kind": "feature",
          "project": "homework-central",
          "title": "Claude/UI redesign custom channels conflicts 4f93xy",
          "detail": "Merged pull request #39: Claude/UI redesign custom channels conflicts 4f93xy.",
          "href": "https://github.com/BPForbes/Homework-Central/pull/39",
          "identity": "pr:BPForbes/Homework-Central#39"
        },
        {
          "date": "2026-07-08",
          "kind": "feature",
          "project": "homework-central",
          "title": "Add inbox clear-all and delete-selected actions",
          "detail": "Adds the ability to manage inbox notifications by deleting selected items or clearing the entire inbox.",
          "href": "https://github.com/BPForbes/Homework-Central/pull/28",
          "identity": "pr:BPForbes/Homework-Central#28"
        },
        {
          "date": "2026-07-08",
          "kind": "feature",
          "project": "homework-central",
          "title": "Message and chat upgrades \u2014 mentions, cooldowns, and inbox",
          "detail": "Includes merge of `cursor/custom-rooms-nav-2fed`:",
          "href": "https://github.com/BPForbes/Homework-Central/pull/23",
          "identity": "pr:BPForbes/Homework-Central#23"
        },
        {
          "date": "2026-07-04",
          "kind": "feature",
          "project": "homework-central",
          "title": "Add signup/dashboard captcha verification and self-service Get Roles room",
          "detail": "Adds a reusable text captcha module (arithmetic or retype-code challenges, backed by IMemoryCache, single-use). Signup grants VerifiedUser instead of Guest when the captcha is solved correctly;",
          "href": "https://github.com/BPForbes/Homework-Central/pull/21",
          "identity": "pr:BPForbes/Homework-Central#21"
        },
        {
          "date": "2026-07-01",
          "kind": "feature",
          "project": "homework-central",
          "title": "Add resource visibility primitive and chat room access model (issue #10)",
          "detail": "- **Resource visibility policy** (issue #10): JWT `account_class` claim, EF global query filters via `IScopedResource`/`IAccessScopeAccessor` so Real/Developer/DevAdmin accounts only see data in their own scope, docs + tests.",
          "href": "https://github.com/BPForbes/Homework-Central/pull/12",
          "identity": "pr:BPForbes/Homework-Central#12"
        }
      ],
      "source": "github",
      "fetchedAt": "2026-12-25T12:15:28.490Z"
    },
    "keyquorum": {
      "repository": "BPForbes/KeyQuorum",
      "repositoryUrl": "https://github.com/BPForbes/KeyQuorum",
      "owner": "BPForbes",
      "name": "KeyQuorum",
      "defaultBranch": "main",
      "description": "KeyQuorum is a secure file-sharing system centered on hardware key sharing. Files are encrypted and bound to registered physical tokens, such as USB devices. Access requires the necessary hardware keys to be presented before a protected file can be unlocked, providing layered, hardware-backed access control.",
      "createdAt": "2026-08-24T17:17:46Z",
      "pushedAt": "2026-12-25T00:54:06Z",
      "commitCount": 170,
      "mergedPullRequestCount": 117,
      "pullRequestCount": 182,
      "languages": [
        {
          "name": "Rust",
          "bytes": 4126730,
          "pct": 82.2
        },
        {
          "name": "JavaScript",
          "bytes": 516491,
          "pct": 10.3
        },
        {
          "name": "TypeScript",
          "bytes": 281023,
          "pct": 5.6
        },
        {
          "name": "C",
          "bytes": 37545,
          "pct": 0.8
        },
        {
          "name": "CSS",
          "bytes": 30821,
          "pct": 0.6
        },
        {
          "name": "HCL",
          "bytes": 15427,
          "pct": 0.3
        },
        {
          "name": "Shell",
          "bytes": 4269,
          "pct": 0.1
        },
        {
          "name": "HTML",
          "bytes": 1732,
          "pct": 0.1
        }
      ],
      "generatedTimelineEvents": [
        {
          "date": "2026-11-16",
          "kind": "feature",
          "project": "keyquorum",
          "title": "Co-signed sudo and in-library slot provisioning (ABI 7)",
          "detail": "Before: an embedder could open a slot token (KQST) through the C ABI but could not make one, so Flinstone needed the `keyquorum-device` CLI and a user typing the token's path, device id and public keys.",
          "href": "https://github.com/BPForbes/KeyQuorum/pull/194",
          "identity": "pr:BPForbes/KeyQuorum#194"
        },
        {
          "date": "2026-11-11",
          "kind": "feature",
          "project": "keyquorum",
          "title": "KQ-16: store-free parent-key assembly and kq_assembly_* C ABI (ABI 6)",
          "detail": "Issue #161, Part 2 (KQ-18): a parent account's 32-byte signing seed is split among its children and assembled again from the unlocked ones, with no database, so Flinstone (C) can do it.",
          "href": "https://github.com/BPForbes/KeyQuorum/pull/188",
          "identity": "pr:BPForbes/KeyQuorum#188"
        },
        {
          "date": "2026-11-10",
          "kind": "feature",
          "project": "keyquorum",
          "title": "KQ-20 + remaining KQ-01: kq_file_head_author (ABI 5) and wasm32 no-default CI (re-proposal of #186)",
          "detail": "Re-proposal of #186. #186 was merged as `ad79632` and reverted on `main` as `47fdc7b` at the owner's request, and a merged PR cannot be reopened. This branch keeps all four #186 commits (`e3b3953`, `7abeb81`, `2bf9aed`, `851af99`) and adds `46ef7fa` (merge of `main`), `5b9155d` (revert of the revert) and `5407fa6` (one\u2026",
          "href": "https://github.com/BPForbes/KeyQuorum/pull/187",
          "identity": "pr:BPForbes/KeyQuorum#187"
        },
        {
          "date": "2026-11-09",
          "kind": "feature",
          "project": "keyquorum",
          "title": "KQ-20 + remaining KQ-01: kq_file_head_author (ABI 5) and wasm32 no-default CI",
          "detail": "Implements KQ-20 (#172) and the remaining in-repo parts of the KeyQuorum stories that #180 started (#155, #160, #164, #165, #167, #169, #171). Neither this PR nor #180 closes those stories: each issue keeps its own pin, consumer and owner-decision conditions, listed in the completion list below.",
          "href": "https://github.com/BPForbes/KeyQuorum/pull/186",
          "identity": "pr:BPForbes/KeyQuorum#186"
        },
        {
          "date": "2026-10-29",
          "kind": "feature",
          "project": "keyquorum",
          "title": "Export history event and outcome names (files ABI 2)",
          "detail": 'Adds `kq_file_event_name(code)` and `kq_file_outcome_name(code)` to the files C ABI. Each returns the static NUL-terminated name of a history event type or outcome ("EditCheckedIn", "Success", ...), or `NULL` for a code this build does not know (a history written by a newer build). The caller never frees the string.',
          "href": "https://github.com/BPForbes/KeyQuorum/pull/148",
          "identity": "pr:BPForbes/KeyQuorum#148"
        },
        {
          "date": "2026-10-19",
          "kind": "feature",
          "project": "keyquorum",
          "title": "Add ffi/identity: C-callable account heritage for Flinstone",
          "detail": "A standalone crate, `ffi/identity`, built as `libkeyquorum_identity.a` with `include/keyquorum_identity.h`, so the Flinstone shell can use KeyQuorum's rules for account heritage instead of re-implementing them in C.",
          "href": "https://github.com/BPForbes/KeyQuorum/pull/129",
          "identity": "pr:BPForbes/KeyQuorum#129"
        },
        {
          "date": "2026-10-09",
          "kind": "feature",
          "project": "keyquorum",
          "title": "Add an isolated Access-protected console preview candidate",
          "detail": "The public relay bot preview does not serve the admin console. This adds a separate Access-protected console preview that composes the existing relay and admin handlers around one preview-local Durable Object. Its root opens `/relay/admin/`;",
          "href": "https://github.com/BPForbes/KeyQuorum/pull/117",
          "identity": "pr:BPForbes/KeyQuorum#117"
        },
        {
          "date": "2026-10-08",
          "kind": "feature",
          "project": "keyquorum",
          "title": "Add sealed backups, blob storage, packages, and enrollment support",
          "detail": "This PR implements four major features for KeyQuorum: sealed database backups to R2, large letter storage in R2 buckets, provider packages (`.kqpkg`) for client setup, and enrollment requests (`.kqreq`) for key distribution.",
          "href": "https://github.com/BPForbes/KeyQuorum/pull/105",
          "identity": "pr:BPForbes/KeyQuorum#105"
        },
        {
          "date": "2026-10-04",
          "kind": "feature",
          "project": "keyquorum",
          "title": "SOC 2 audit: relay hardening, signed audit trail, zeroized secrets, outbox and inbox ring buffers",
          "detail": "A repository audit against the SOC 2 Trust Services Criteria, built on the review rules and security tooling from #74. Every control, its evidence and the audit log are in the new `docs/soc2-controls.md`. `main` (through `d0b10af`, all Dependabot upgrades) is merged in, and the conflicts are resolved.",
          "href": "https://github.com/BPForbes/KeyQuorum/pull/84",
          "identity": "pr:BPForbes/KeyQuorum#84"
        },
        {
          "date": "2026-10-03",
          "kind": "feature",
          "project": "keyquorum",
          "title": "Add security scanning CI, an SBOM job, a security policy and strict SOC 2 review rules",
          "detail": "Adds the quick SOC 2-readiness items: automated dependency, secret and static scanning, an SBOM, a security policy, and strict review rules for CodeRabbit, Codex and Claude. No Rust or Lab behavior changes.",
          "href": "https://github.com/BPForbes/KeyQuorum/pull/74",
          "identity": "pr:BPForbes/KeyQuorum#74"
        },
        {
          "date": "2026-10-02",
          "kind": "feature",
          "project": "keyquorum",
          "title": "Feature-gate legacy CLI tests, migrate legacy inbox files, and narrow CI feature set",
          "detail": "- Limit CI to the explicit runtime/profile features the project uses and avoid building unrelated feature sets by removing `--all-features` from CI jobs. - Preserve compatibility for older test code and legacy CLI verbs by introducing an opt-in feature for legacy tests.",
          "href": "https://github.com/BPForbes/KeyQuorum/pull/73",
          "identity": "pr:BPForbes/KeyQuorum#73"
        },
        {
          "date": "2026-09-30",
          "kind": "feature",
          "project": "keyquorum",
          "title": "Add export support for tracked-file (.kqtf) bundles",
          "detail": "- Provide a portable, sealed `KQXB` export path for complete tracked-file containers (`.kqtf`) so a verified tracked-file can be handed to a recipient without access to the local DB.",
          "href": "https://github.com/BPForbes/KeyQuorum/pull/69",
          "identity": "pr:BPForbes/KeyQuorum#69"
        }
      ],
      "source": "github",
      "fetchedAt": "2026-12-25T12:15:29.580Z"
    },
    "qpu": {
      "repository": "BPForbes/BPForbes.QPU.github.io",
      "repositoryUrl": "https://github.com/BPForbes/BPForbes.QPU.github.io",
      "owner": "BPForbes",
      "name": "BPForbes.QPU.github.io",
      "defaultBranch": "main",
      "createdAt": "2026-06-08T12:42:57Z",
      "pushedAt": "2026-09-25T20:08:11Z",
      "commitCount": 55,
      "mergedPullRequestCount": 43,
      "pullRequestCount": 49,
      "languages": [
        {
          "name": "TypeScript",
          "bytes": 1222022,
          "pct": 93.9
        },
        {
          "name": "CSS",
          "bytes": 52305,
          "pct": 4
        },
        {
          "name": "JavaScript",
          "bytes": 23893,
          "pct": 1.8
        },
        {
          "name": "HTML",
          "bytes": 3562,
          "pct": 0.3
        }
      ],
      "generatedTimelineEvents": [],
      "source": "contract",
      "fetchedAt": "2026-12-25T12:15:27.716Z"
    }
  }
};
export {
  GENERATED_PROJECT_METADATA
};
