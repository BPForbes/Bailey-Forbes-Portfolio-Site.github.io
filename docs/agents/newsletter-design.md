# Newsletter design standard

How to write a project's `newsletter.html`, `newsletter.md` or `newsletter.txt`. One file, at
the root of the project's default branch, becomes two things that say the same: an email to
the project's subscribers, and a page on bailey-forbes.com where code previews and definitions
open. The sync checks the file against this standard. A file that breaks it is not sent, and
the sync's log gives the line and what to write instead.

**Merging a change to the file emails real people.** Changing any other file does not, even one
the newsletter shows.

## Start here

1. Copy [`newsletter.md`](https://github.com/BPForbes/Bailey-Forbes-Portfolio-Site.github.io/blob/main/docs/agents/newsletter-starter/newsletter.md)
   or [`newsletter.html`](newsletter-starter/newsletter.html) from `newsletter-starter/` to the
   root of the project. Keep only one of the two. They hold the same newsletter.
2. Replace every word. Take each fact from the repository (`AGENTS.md`, hard rule 1).
3. Commit it, then check it from a checkout of this repository after `npm ci`:

   ```bash
   node scripts/newsletter-preview.mjs /path/to/project/newsletter.md --out .preview
   ```

   It prints the plain-text copy, and writes `email.html` and `index.html` (the page). Code is
   read from the project's last commit. To see the page with its styles, run
   `python3 -m http.server 4173` here and open `http://localhost:4173/.preview/`.
   It sends nothing.

To convert an existing Markdown, text, LaTeX or source file to this standard's HTML:

```bash
node scripts/newsletter-preview.mjs --to-html notes.md
```

## The look is fixed

Every newsletter has the same frame, so a file holds content only. The values are in
`newsletter-worker/email/tokens.mjs` (email) and `css/styles.css` (page), and
`tools/contrast.py` checks both.

| Part | Light | Dark |
|---|---|---|
| Background | `#ffffff` | `#0e1217` |
| Text | `#10151c` | `#f2f5f8` |
| Small text | `#323b48` | `#cfd7e1` |
| Links | `#0b57c9` | `#8ab6ff` |
| Button | `#10151c`, white words | `#f2f5f8`, dark words |
| Code and notes | `#f3f5f7` | `#161b22` |
| Added, removed lines | `#dcf3e4`, `#fbe3e1` | `#12301f`, `#3b1a1a` |

- Font: Archivo, then Helvetica or Arial where a mail app blocks web fonts. Code is in the
  reader's own monospace font.
- Email sizes: main heading 28px, first paragraph 18px, text 16px, headings 21px and 17px,
  code and small text 14px. Nothing is smaller.
- Width: 600px. Corners: 6px.
- The frame adds the logo, date, "Read on the web", sign-off, and the unsubscribe and
  preference links. Do not write your own.

An HTML file may not carry `<style>`, `<link>`, `<script>`, `style=`, `bgcolor`, `align`,
`width`, or any class except `button` and `note`. The `<title>` is the subject.

## Blocks

| Block | `newsletter.md` | `newsletter.html` |
|---|---|---|
| Subject and main heading | `# Heading`, once | `<title>` is the subject; `<h1>` is the heading |
| Headings | `##`, `###` | `<h2>`, `<h3>` |
| Paragraph, list, quote, table | Markdown | `<p>`, `<ul>`, `<ol>`, `<blockquote>`, `<table>` |
| Bold, italic, struck, code | Markdown | `<strong>`, `<em>`, `<del>`, `<code>` |
| Note | `> [!NOTE]` | `<div class="note">` |
| Button, on its own line | `[Words](https://… "button")` | `<a class="button" href="https://…">` |
| Picture with a caption | `![Alt text](https://… "Caption")` | `<figure><img src alt><figcaption>` |
| Commands | ` ```bash ` | `<pre data-lang="bash">` |
| Code written in the file | ` ```c `, or any language | `<pre data-lang="c">` |
| Link to code, with a preview | `[words](src/heap.c#L40-L62)` | `<a data-code="src/heap.c#L40-L62">` |
| Code from the repository | `[!code](src/heap.c#L40-L62)` | `<div data-include="src/heap.c#L40-L62"></div>` |
| What changed in code | `[!diff](src/heap.c#L40-L62 "v1.0.0")` | `<div data-include="src/heap.c#L40-L62" data-from="v1.0.0"></div>` |
| A change written in the file | ` ```diff ` | `<pre data-lang="diff">` |
| Another file's content | `[!include](docs/notes.txt)` | `<div data-include="docs/notes.txt"></div>` |
| Definition | `[heap](#more "Memory handed out on request")` | `<a data-define="Memory handed out on request">` |
| Formula in a sentence | `$a^2$` | `<span data-math>a^2</span>` |
| Formula on its own line | `$$ … $$` | `<div data-math>…</div>` |
| Diagram | ` ```mermaid ` | `<pre data-lang="mermaid">` |

`[!code]`, `[!diff]` and `[!include]` stand alone on a line. In `newsletter.txt` the first line
is the subject, blank lines make paragraphs, and only web addresses become links.

### Code

- A path starts at the file that names it, as on GitHub, or at the root with a leading `/`. Only
  files of the newsletter's own public repository can be shown.
- Links open GitHub at the newsletter's commit, so the lines never move.
- An excerpt is 40 lines at most, and a change 60. Show the few lines that matter.
- `[!diff]` compares with a tag, branch or commit, and the lines must really have changed.
- Colours cover the 190 or so languages highlight.js knows. Others, such as HCL and linker
  scripts, show as plain code.

### Formulas

- KaTeX reads the LaTeX. It does mathematics, not whole LaTeX documents.
- Write a price as `\$5` when a second dollar sign follows in the same paragraph.
- An included `.tex` file holds one formula, without the dollar signs.

### Diagrams

- `accTitle:` is required. It is read out where the picture is not seen. Add `accDescr:` for
  what the diagram means.
- Draw top to bottom (`flowchart TB`) with about eight boxes at most. Most readers are on a
  phone, and a diagram wider than 1,104px is refused.
- No `style`, `classDef`, `click` or configuration lines. The standard sets the colours.

### Included files

Markdown, HTML, text and LaTeX files are converted. Any other file is shown as code. An included
file cannot include another.

## What a reader gets

| Block | In the email | On the page |
|---|---|---|
| Link to code | A link to the lines on GitHub | The same, and a preview on hover, focus or tap |
| Definition | A link to the definition on the page | A preview, and a list at the end |
| Commands | A command block | The same, with a Copy button |
| Formula, diagram | A picture, light or dark | Set by KaTeX; drawn as SVG |

Previews close when the pointer leaves, when the reader taps elsewhere, or with Escape. Mail apps
run no scripts, so an email cannot have them: never write "hover over this".

If a formula or diagram cannot be drawn, or its picture is not live in time, the email waits for
the next sync.

## Writing

- Write for someone who has not seen the project for months. Lead with what they can do now.
- Short sentences, plain words, no hype. No claim without a source in the repository.
- Put the upgrade command near the top when readers must act.
- One button at most, for the one thing to do next.
- Link words that say where they go, never "here".
- Keep the email under 90 KB, or it is refused. Gmail cuts long ones.

## Before you merge

- [ ] The preview command accepts the file.
- [ ] You read the email at phone width, in light and dark.
- [ ] Every number, version and command is from the repository.
- [ ] Every picture has alt text, and the text makes sense without the pictures.
- [ ] The person who owns the project agreed to send it.

## Related instruction files

These files refer to each other. A change to one that affects another should update both.

- [`AGENTS.md`](../../AGENTS.md): the whole repository
- [`DESIGN.md`](../../DESIGN.md): the design rule set, and the email notes in Part B
- [`newsletter-worker/AGENTS.md`](../../newsletter-worker/AGENTS.md): the newsletter API
- [`docs/agents/deployment.md`](deployment.md): the sync and the newsletter runbook
- [`docs/agents/multi-repo.md`](multi-repo.md): how the other project repositories connect
- [`src/AGENTS.md`](../../src/AGENTS.md): the page's preview script
