#!/usr/bin/env python3
"""
Contrast check for the colour tokens in css/styles.css, all four renderings.

The colours are read from the stylesheet itself, so there is no second copy to
keep in step: change a token there and this checks the new one. The newsletter's
emails have a palette of their own, read from its own file in the same way.

Run: python3 tools/contrast.py — exits non-zero on any pair under its WCAG 2.2
floor (4.5:1 text, 3:1 control boundaries and focus), on a plain text role under
7:1, which is this site's own rule, and on a token it needs and cannot read.
"""
import os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
STYLES = os.path.join(HERE, "..", "css", "styles.css")
EMAIL_TOKENS = os.path.join(HERE, "..", "newsletter-worker", "email", "tokens.mjs")

def lum(h):
    h=h.lstrip('#'); r,g,b=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    f=lambda c: c/12.92 if c<=0.03928 else ((c+0.055)/1.055)**2.4
    return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b)
def cr(a,b):
    la,lb=lum(a),lum(b); hi,lo=max(la,lb),min(la,lb); return (hi+0.05)/(lo+0.05)

# ---------------------------------------------------------------------------
# What has to be told apart from what.
#
# The page paints four surfaces, and any text role can land on any of them. The
# two plain text roles carry the reading: no pale grey, so 7:1 in every rendering.
# --action is on the list as a fill: a filled button has no border, so its fill
# is the edge a visitor sees.
# ---------------------------------------------------------------------------
SURFACES = ("--surface-page", "--surface-band", "--surface-raised", "--surface-sunken")
READING = ("--text", "--text-muted")
TEXT = READING + ("--accent", "--accent-hover", "--status-ok", "--status-wait", "--status-error")
CODE_WORDS = ("--code-keyword", "--code-string", "--code-number", "--code-comment", "--code-name")
EDGES = ("--border-interactive", "--focus", "--action")

def pairs():
    """(foreground, background, ratio needed) for one rendering."""
    found = []
    for surface in SURFACES:
        found += [(role, surface, 7.0 if role in READING else 4.5) for role in TEXT]
        found += [(edge, surface, 3.0) for edge in EDGES]
    found += [("--text-on-action", fill, 4.5) for fill in ("--action", "--action-hover", "--accent")]
    found += [(role, "--surface-invert", 7.0) for role in ("--text-on-invert", "--text-on-invert-muted")]
    # Code in a newsletter, and the lines that changed in it.
    found += [(word, fill, 4.5) for word in CODE_WORDS + ("--text",) for fill in ("--surface-band", "--code-added", "--code-removed")]
    # The path the rocket flies along, and the marks on it.
    found.append(("--border-interactive", "--sky", 3.0))
    return found

# Printed, never failed. The rocket is a picture of the flight: real radio buttons
# beside it choose the stop and say which one is open, so nobody has to see it.
FOR_INFORMATION = (("--hull-shade", "--sky"),)

NEEDED = sorted({name for fg, bg, _ in pairs() for name in (fg, bg)} | {name for pair in FOR_INFORMATION for name in pair})

# ---------------------------------------------------------------------------
# Reading the stylesheet.
#
# A token may be set in four blocks, and the browser takes the strongest one
# that applies:
#
#   PLAIN    :root                     every browser
#   SCHEMES  :root, where light-dark() works: as strong as PLAIN, so the later
#            line wins
#   HIGH     :root, high contrast chosen in the Display control: stronger
#   SYSTEM   :root, high contrast asked for by the system: as strong as HIGH
#
# A token set in any other block, by a section that wants a colour of its own,
# would be painted and never checked. That stops the script: teach it the block.
# ---------------------------------------------------------------------------
PLAIN = (":root",)
SCHEMES = ("@supports (color: light-dark(#fff, #000))", ":root")
HIGH = (':root[data-contrast="high"]',)
SYSTEM = ("@media (prefers-contrast: more)", ':root:not([data-contrast="standard"])')

def stop(message):
    sys.exit(f"tools/contrast.py: css/styles.css {message}")

def declarations(css):
    """Every declaration, in order, as (the blocks around it, property, value)."""
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    blocks, start = [], 0
    # Quoted text is stepped over whole: a brace inside it opens nothing.
    for mark in re.finditer(r'"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'|[{};]', css):
        if mark.group()[0] in "\"'": continue
        text = " ".join(css[start:mark.start()].split())
        start = mark.end()
        if mark.group() == "{":
            blocks.append(text)
            continue
        name, colon, value = text.partition(":")
        if colon: yield tuple(blocks), name.strip(), value.strip()
        if mark.group() == "}": blocks.pop()

with open(STYLES, encoding="utf-8") as handle:
    DECLARED = list(declarations(handle.read()))

elsewhere = sorted({f"{name} in {' '.join(blocks)}" for blocks, name, _ in DECLARED
                    if name in NEEDED and blocks not in (PLAIN, SCHEMES, HIGH, SYSTEM)})
if elsewhere:
    stop(f"sets {', '.join(elsewhere)}, which this check does not read")

def cascade(*layers):
    """Every token's value where these blocks apply, the strongest layer last."""
    return {name: value for layer in layers for blocks, name, value in DECLARED if blocks in layer}

def colour(name, values, theme):
    """The #rrggbb a token comes out as in one theme, or None."""
    value = values.get(name, "")
    schemes = re.fullmatch(r"light-dark\(\s*([^,]+?)\s*,\s*([^,]+?)\s*\)", value)
    if schemes: value = schemes[1 if theme == "light" else 2]
    link = re.fullmatch(r"var\(\s*(--[\w-]+)\s*\)", value)
    if link: return colour(link[1], values, theme)
    if re.fullmatch(r"#[0-9a-fA-F]{3}", value): value = "#" + "".join(digit * 2 for digit in value[1:])
    return value.lower() if re.fullmatch(r"#[0-9a-fA-F]{6}", value) else None

def palette(theme, *layers):
    values = cascade(*layers)
    found = {name: colour(name, values, theme) for name in NEEDED}
    missing = [f"{name} ({values.get(name, 'not set')})" for name in NEEDED if found[name] is None]
    if missing:
        stop(f"has no colour this check can read for {', '.join(missing)}")
    return found

# ---------------------------------------------------------------------------
# The four renderings.
#
# The terminal transcripts and the sky the rocket flies in set color-scheme:
# dark, and light-dark() answers to the color-scheme of the element that uses
# it. So they have the dark colours whatever the page around them has: in a
# light page they are proved by "dark" below, and in a light high-contrast page
# by "dark-hc". Anything else that fixes its scheme is named the same way.
# ---------------------------------------------------------------------------
STANDARD = (PLAIN, SCHEMES)
themes = {
    "light": palette("light", STANDARD),
    "dark": palette("dark", STANDARD),
    "light-hc": palette("light", STANDARD, (HIGH,)),
    "dark-hc": palette("dark", STANDARD, (HIGH,)),
}
fails = 0

def report(name, t):
    global fails
    print(f"== {name}")
    for fg,bg,req in pairs():
        r=cr(t[fg],t[bg]); flag="" if r>=req else "  <-- FAIL"
        if r<req: fails+=1
        print(f"  {fg:>22} on {bg:<16} {r:5.2f} (need {req}){flag}")
    for fg,bg in FOR_INFORMATION:
        print(f"  {fg:>22} on {bg:<16} {cr(t[fg],t[bg]):5.2f} (for information: decoration)")

for name,t in themes.items():
    report(name, t)

for blocks,name,value in DECLARED:
    if name == "color-scheme" and not blocks[-1].startswith(":root"):
        print(f"== {blocks[-1]} is always {value}: see {value} and {value}-hc")

# The other ways to arrive at a rendering. With the same colours they are proved
# above; with others they are a rendering of their own, and checked as one.
for name,twin,t in (
    ("light-hc by the system setting", "light-hc", palette("light", STANDARD, (SYSTEM,))),
    ("dark-hc by the system setting", "dark-hc", palette("dark", STANDARD, (SYSTEM,))),
    ("light without light-dark()", "light", palette("light", (PLAIN,))),
):
    if t == themes[twin]: print(f"== {name}: the same colours as {twin}")
    else: report(name, t)

# ---------------------------------------------------------------------------
# Email: the newsletter's own palette (newsletter-worker/email/tokens.mjs), both
# themes. Text and small labels need 4.5:1 on the ground and on the card, and the
# button text on the button. Hairlines are decoration and are not checked.
# The palettes are read from tokens.mjs itself, so this check cannot drift from it.
EMAIL_ROLES = ("ground","card","text","muted","action","label","button","button_text")
EMAIL_WORDS = ("keyword","string","number","comment","name")
CODE_ROLES = EMAIL_WORDS + ("surface","added","removed")
def email_palette(source, name, roles=EMAIL_ROLES):
    block = re.search(r"export const " + name + r" = \{(.*?)\};", source, re.S)
    if not block:
        sys.exit(f"tools/contrast.py: {name} not found in {EMAIL_TOKENS}")
    values = {re.sub(r"(?<!^)(?=[A-Z])", "_", key).lower(): value
              for key, value in re.findall(r"(\w+):\s*'(#[0-9a-fA-F]{6})'", block.group(1))}
    missing = [role for role in roles if role not in values]
    if missing:
        sys.exit(f"tools/contrast.py: {name} in {EMAIL_TOKENS} has no {', '.join(missing)}")
    return values
with open(EMAIL_TOKENS, encoding="utf-8") as handle:
    _tokens = handle.read()
EMAIL = {"email-light": email_palette(_tokens, "LIGHT"), "email-dark": email_palette(_tokens, "DARK")}
EMAIL_CODE = {"email-light": email_palette(_tokens, "CODE_LIGHT", CODE_ROLES), "email-dark": email_palette(_tokens, "CODE_DARK", CODE_ROLES)}
print("== email")
for name,t in EMAIL.items():
    email_pairs=[(role,surface) for role in ("text","muted","action","label") for surface in ("card","ground")]
    email_pairs.append(("button_text","button"))
    # Code, a changed line, and the notes that share its surface.
    t = dict(t, **EMAIL_CODE[name])
    email_pairs += [(role, surface) for role in ("text","action") + EMAIL_WORDS for surface in ("surface","added","removed")]
    for fg,bg in email_pairs:
        r=cr(t[fg],t[bg]); flag="" if r>=4.5 else "  <-- FAIL"
        if r<4.5: fails+=1
        print(f"  {name:>11} {fg:>11} on {bg:<6} {r:5.2f} (need 4.5){flag}")
print("FAILS:",fails)
sys.exit(1 if fails else 0)
