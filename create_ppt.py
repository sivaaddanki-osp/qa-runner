"""
Generate a professional project proposal PowerPoint for qa-runner.
"""

from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.chart import XL_CHART_TYPE

# ── Brand colors ──
DARK_BG      = RGBColor(0x0F, 0x17, 0x2A)  # Deep navy
ACCENT_BLUE  = RGBColor(0x38, 0x8B, 0xFD)  # Bright blue
ACCENT_GREEN = RGBColor(0x34, 0xD3, 0x99)  # Emerald green
ACCENT_AMBER = RGBColor(0xFB, 0xBF, 0x24)  # Amber/gold
ACCENT_RED   = RGBColor(0xEF, 0x44, 0x44)  # Red for contrast
WHITE        = RGBColor(0xFF, 0xFF, 0xFF)
LIGHT_GRAY   = RGBColor(0x94, 0xA3, 0xB8)  # Slate-400
MID_GRAY     = RGBColor(0x64, 0x74, 0x8B)  # Slate-500
CARD_BG      = RGBColor(0x1E, 0x29, 0x3B)  # Slightly lighter navy
SURFACE_BG   = RGBColor(0x16, 0x1F, 0x33)  # Between dark and card

prs = Presentation()
prs.slide_width  = Inches(13.333)
prs.slide_height = Inches(7.5)

W = prs.slide_width
H = prs.slide_height


# ── Helper functions ──

def add_bg(slide, color=DARK_BG):
    bg = slide.background
    fill = bg.fill
    fill.solid()
    fill.fore_color.rgb = color


def add_shape(slide, left, top, width, height, fill_color, corner_radius=Inches(0.15)):
    shape = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, left, top, width, height)
    shape.fill.solid()
    shape.fill.fore_color.rgb = fill_color
    shape.line.fill.background()
    shape.rotation = 0.0
    # Adjust corner radius
    shape.adjustments[0] = 0.04  # subtle rounding
    return shape


def add_rect(slide, left, top, width, height, fill_color):
    shape = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, left, top, width, height)
    shape.fill.solid()
    shape.fill.fore_color.rgb = fill_color
    shape.line.fill.background()
    return shape


def add_text_box(slide, left, top, width, height, text, font_size=18,
                 color=WHITE, bold=False, alignment=PP_ALIGN.LEFT, font_name="Segoe UI"):
    txBox = slide.shapes.add_textbox(left, top, width, height)
    tf = txBox.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = text
    p.font.size = Pt(font_size)
    p.font.color.rgb = color
    p.font.bold = bold
    p.font.name = font_name
    p.alignment = alignment
    return txBox


def add_multi_text(slide, left, top, width, height, lines, default_size=16,
                   default_color=LIGHT_GRAY, line_spacing=Pt(24)):
    """lines = list of (text, size, color, bold)"""
    txBox = slide.shapes.add_textbox(left, top, width, height)
    tf = txBox.text_frame
    tf.word_wrap = True
    for i, (text, size, color, bold) in enumerate(lines):
        if i == 0:
            p = tf.paragraphs[0]
        else:
            p = tf.add_paragraph()
        p.text = text
        p.font.size = Pt(size)
        p.font.color.rgb = color
        p.font.bold = bold
        p.font.name = "Segoe UI"
        p.space_after = line_spacing
    return txBox


def add_accent_line(slide, left, top, width, color=ACCENT_BLUE, height=Inches(0.04)):
    line = add_rect(slide, left, top, width, height, color)
    return line


def add_icon_card(slide, left, top, width, height, icon, title, desc,
                  accent=ACCENT_BLUE, bg=CARD_BG):
    card = add_shape(slide, left, top, width, height, bg)

    # Accent bar at top
    add_rect(slide, left + Inches(0.0), top, width, Inches(0.04), accent)

    # Icon circle
    circle = slide.shapes.add_shape(
        MSO_SHAPE.OVAL,
        left + Inches(0.3), top + Inches(0.35),
        Inches(0.6), Inches(0.6)
    )
    circle.fill.solid()
    circle.fill.fore_color.rgb = accent
    circle.line.fill.background()
    # Icon text inside circle
    tf = circle.text_frame
    tf.word_wrap = False
    p = tf.paragraphs[0]
    p.text = icon
    p.font.size = Pt(20)
    p.font.color.rgb = WHITE
    p.alignment = PP_ALIGN.CENTER
    tf.paragraphs[0].font.name = "Segoe UI Emoji"

    # Title
    add_text_box(slide, left + Inches(0.3), top + Inches(1.1),
                 width - Inches(0.6), Inches(0.4),
                 title, font_size=15, color=WHITE, bold=True)

    # Description
    add_text_box(slide, left + Inches(0.3), top + Inches(1.5),
                 width - Inches(0.6), height - Inches(1.8),
                 desc, font_size=11, color=LIGHT_GRAY)

    return card


def add_slide_number(slide, num, total):
    add_text_box(slide, W - Inches(1.2), H - Inches(0.45), Inches(1.0), Inches(0.3),
                 f"{num} / {total}", font_size=10, color=MID_GRAY, alignment=PP_ALIGN.RIGHT)


TOTAL_SLIDES = 14


# ════════════════════════════════════════════════════════════════════
# SLIDE 1 — Title Slide
# ════════════════════════════════════════════════════════════════════
slide = prs.slides.add_slide(prs.slide_layouts[6])  # blank
add_bg(slide)

# Decorative gradient bar at top
add_rect(slide, Inches(0), Inches(0), W, Inches(0.06), ACCENT_BLUE)

# Product name
add_text_box(slide, Inches(1.5), Inches(1.8), Inches(10), Inches(0.8),
             "qa-runner", font_size=56, color=ACCENT_BLUE, bold=True,
             font_name="Segoe UI", alignment=PP_ALIGN.CENTER)

# Tagline
add_text_box(slide, Inches(1.5), Inches(2.7), Inches(10), Inches(0.7),
             "AI-Powered Visual QA Automation", font_size=32, color=WHITE, bold=False,
             alignment=PP_ALIGN.CENTER)

# Accent line
add_accent_line(slide, Inches(5.5), Inches(3.5), Inches(2.3), ACCENT_BLUE)

# Subtitle
add_text_box(slide, Inches(2), Inches(3.9), Inches(9), Inches(0.6),
             "Write tests in Markdown. Let AI evaluate them.", font_size=20,
             color=LIGHT_GRAY, alignment=PP_ALIGN.CENTER)

# Decorative feature pills
pill_y = Inches(5.0)
pills = ["Natural Language Tests", "Self-Healing", "Multi-Device", "WCAG Audits", "Rich Reports"]
pill_start = Inches(1.8)
for i, label in enumerate(pills):
    px = pill_start + Inches(i * 2.05)
    pill = add_shape(slide, px, pill_y, Inches(1.9), Inches(0.42), CARD_BG)
    add_text_box(slide, px, pill_y + Inches(0.05), Inches(1.9), Inches(0.32),
                 label, font_size=11, color=ACCENT_GREEN, bold=False, alignment=PP_ALIGN.CENTER)

# Proposal info
add_text_box(slide, Inches(2), Inches(6.1), Inches(9), Inches(0.4),
             "Project Proposal  |  April 2026  |  Engineering & QA Division",
             font_size=13, color=MID_GRAY, alignment=PP_ALIGN.CENTER)

add_slide_number(slide, 1, TOTAL_SLIDES)


# ════════════════════════════════════════════════════════════════════
# SLIDE 2 — The Problem
# ════════════════════════════════════════════════════════════════════
slide = prs.slides.add_slide(prs.slide_layouts[6])
add_bg(slide)
add_rect(slide, Inches(0), Inches(0), W, Inches(0.06), ACCENT_RED)

add_text_box(slide, Inches(0.8), Inches(0.5), Inches(6), Inches(0.6),
             "The Problem", font_size=36, color=WHITE, bold=True)
add_text_box(slide, Inches(0.8), Inches(1.05), Inches(8), Inches(0.4),
             "Why traditional QA automation is failing teams", font_size=16, color=LIGHT_GRAY)
add_accent_line(slide, Inches(0.8), Inches(1.5), Inches(2), ACCENT_RED)

# Pain point cards — 2 rows of 3
pain_points = [
    ("Brittle Selectors", "CSS/XPath locators break with every UI change. Teams spend 40%+ of QA time fixing broken selectors, not finding bugs.", ACCENT_RED),
    ("High Maintenance", "A single button rename can cascade into dozens of test failures. Test suites become a maintenance burden, not an asset.", ACCENT_RED),
    ("Skill Gap", "Writing Selenium/Playwright tests requires programming skills. This creates a bottleneck — only devs can write and fix tests.", ACCENT_AMBER),
    ("Test Flakiness", "Timing issues, race conditions, and element detection failures cause false negatives. Teams lose trust in their test suites.", ACCENT_AMBER),
    ("Limited Coverage", "Cross-device and accessibility testing are tedious to set up. Most teams skip them entirely or test manually.", ACCENT_RED),
    ("Slow Feedback", "Non-technical stakeholders can't read or write tests. PMs wait for devs to translate requirements into test code.", ACCENT_AMBER),
]

for i, (title, desc, accent) in enumerate(pain_points):
    col = i % 3
    row = i // 3
    left = Inches(0.8) + Inches(col * 4.0)
    top = Inches(2.0) + Inches(row * 2.6)
    add_icon_card(slide, left, top, Inches(3.7), Inches(2.3),
                  str(i + 1), title, desc, accent=accent)

add_slide_number(slide, 2, TOTAL_SLIDES)


# ════════════════════════════════════════════════════════════════════
# SLIDE 3 — The Impact (Data)
# ════════════════════════════════════════════════════════════════════
slide = prs.slides.add_slide(prs.slide_layouts[6])
add_bg(slide)
add_rect(slide, Inches(0), Inches(0), W, Inches(0.06), ACCENT_AMBER)

add_text_box(slide, Inches(0.8), Inches(0.5), Inches(8), Inches(0.6),
             "The Cost of the Status Quo", font_size=36, color=WHITE, bold=True)
add_accent_line(slide, Inches(0.8), Inches(1.15), Inches(2), ACCENT_AMBER)

# Big stat cards
stats = [
    ("40%", "of QA engineering time\nspent on test maintenance", ACCENT_RED),
    ("73%", "of teams report test\nflakiness as top CI problem", ACCENT_AMBER),
    ("3-5x", "longer to write coded tests\nvs. natural language specs", ACCENT_RED),
    ("60%", "of orgs skip mobile/a11y\ntesting due to complexity", ACCENT_AMBER),
]

for i, (big_num, label, accent) in enumerate(stats):
    left = Inches(0.8) + Inches(i * 3.15)
    top = Inches(1.8)

    card = add_shape(slide, left, top, Inches(2.85), Inches(2.6), CARD_BG)
    add_rect(slide, left, top, Inches(2.85), Inches(0.04), accent)

    add_text_box(slide, left, top + Inches(0.4), Inches(2.85), Inches(1.0),
                 big_num, font_size=52, color=accent, bold=True, alignment=PP_ALIGN.CENTER)
    add_text_box(slide, left + Inches(0.2), top + Inches(1.5), Inches(2.45), Inches(1.0),
                 label, font_size=14, color=LIGHT_GRAY, alignment=PP_ALIGN.CENTER)

# Bottom callout
callout = add_shape(slide, Inches(0.8), Inches(5.0), Inches(11.7), Inches(1.5), SURFACE_BG)
add_text_box(slide, Inches(1.2), Inches(5.15), Inches(11), Inches(0.5),
             "Industry benchmarks (Gartner, World Quality Report 2024-25):", font_size=12, color=MID_GRAY)
add_text_box(slide, Inches(1.2), Inches(5.55), Inches(11), Inches(0.9),
             "Teams that adopt AI-assisted testing report 50-70% reduction in test maintenance effort, "
             "30% faster release cycles, and 2x improvement in defect detection rates. "
             "The shift from coded selectors to intent-based testing is the single largest efficiency gain available in QA today.",
             font_size=14, color=LIGHT_GRAY)

add_slide_number(slide, 3, TOTAL_SLIDES)


# ════════════════════════════════════════════════════════════════════
# SLIDE 4 — Our Solution
# ════════════════════════════════════════════════════════════════════
slide = prs.slides.add_slide(prs.slide_layouts[6])
add_bg(slide)
add_rect(slide, Inches(0), Inches(0), W, Inches(0.06), ACCENT_GREEN)

add_text_box(slide, Inches(0.8), Inches(0.5), Inches(8), Inches(0.6),
             "Introducing qa-runner", font_size=36, color=WHITE, bold=True)
add_text_box(slide, Inches(0.8), Inches(1.05), Inches(10), Inches(0.4),
             "AI-powered visual QA that anyone on the team can use", font_size=16, color=LIGHT_GRAY)
add_accent_line(slide, Inches(0.8), Inches(1.5), Inches(2), ACCENT_GREEN)

# Left: description
add_text_box(slide, Inches(0.8), Inches(2.0), Inches(5.5), Inches(1.0),
             "qa-runner replaces brittle, code-heavy test suites with "
             "plain-English Markdown files that Claude AI interprets, "
             "evaluates, and self-heals — eliminating the #1 cost center in QA.",
             font_size=16, color=LIGHT_GRAY)

# Key value props
props = [
    ("Write tests in Markdown", "No code, no selectors, no framework lock-in. Anyone can author tests."),
    ("AI evaluates every step", "Claude reads the screen like a human — no brittle element matching."),
    ("Self-healing on failure", "When a step breaks, Claude suggests the fix automatically."),
    ("One command, all devices", "Desktop, mobile, and tablet testing with a single flag."),
    ("Rich HTML reports", "Device matrices, anomaly galleries, accessibility audits, regression diffs."),
]

for i, (title, desc) in enumerate(props):
    y = Inches(3.3) + Inches(i * 0.78)
    # Green bullet
    bullet = slide.shapes.add_shape(MSO_SHAPE.OVAL, Inches(0.8), y + Inches(0.07), Inches(0.18), Inches(0.18))
    bullet.fill.solid()
    bullet.fill.fore_color.rgb = ACCENT_GREEN
    bullet.line.fill.background()

    add_text_box(slide, Inches(1.15), y - Inches(0.05), Inches(5.2), Inches(0.3),
                 title, font_size=15, color=WHITE, bold=True)
    add_text_box(slide, Inches(1.15), y + Inches(0.22), Inches(5.2), Inches(0.35),
                 desc, font_size=12, color=LIGHT_GRAY)

# Right: code preview card
code_card = add_shape(slide, Inches(7.0), Inches(1.8), Inches(5.8), Inches(5.2), RGBColor(0x11, 0x18, 0x27))
add_rect(slide, Inches(7.0), Inches(1.8), Inches(5.8), Inches(0.45), RGBColor(0x1A, 0x23, 0x35))

# Window dots
for dx, c in enumerate([ACCENT_RED, ACCENT_AMBER, ACCENT_GREEN]):
    dot = slide.shapes.add_shape(MSO_SHAPE.OVAL,
        Inches(7.2) + Inches(dx * 0.28), Inches(1.9), Inches(0.16), Inches(0.16))
    dot.fill.solid()
    dot.fill.fore_color.rgb = c
    dot.line.fill.background()

add_text_box(slide, Inches(7.2), Inches(2.35), Inches(5.4), Inches(0.3),
             "login-flow.qa.md", font_size=11, color=MID_GRAY, font_name="Consolas")

code_lines = [
    ("---",                          MID_GRAY),
    ("suite: Login Flow",            ACCENT_BLUE),
    ("base_url: https://app.com",    ACCENT_BLUE),
    ("devices: [desktop, mobile]",   ACCENT_BLUE),
    ("---",                          MID_GRAY),
    ("",                             MID_GRAY),
    ("## Test: Successful Login",    ACCENT_GREEN),
    ("priority: critical",           ACCENT_AMBER),
    ("tags: [smoke, regression]",    ACCENT_AMBER),
    ("",                             MID_GRAY),
    ("- Navigate to /login",         WHITE),
    ("- Fill email: user@app.com",   WHITE),
    ("- Fill password: ${PASSWORD}",  WHITE),
    ("- Click: Sign In",             WHITE),
    ("- Assert: Dashboard visible",  ACCENT_GREEN),
    ("- Assert: page passes WCAG AA", ACCENT_GREEN),
    ("- Screenshot: post-login",     LIGHT_GRAY),
]

for j, (line_text, line_color) in enumerate(code_lines):
    add_text_box(slide, Inches(7.4), Inches(2.7) + Inches(j * 0.27),
                 Inches(5.2), Inches(0.28),
                 line_text, font_size=11, color=line_color, font_name="Consolas")

add_slide_number(slide, 4, TOTAL_SLIDES)


# ════════════════════════════════════════════════════════════════════
# SLIDE 5 — How It Works (Architecture Flow)
# ════════════════════════════════════════════════════════════════════
slide = prs.slides.add_slide(prs.slide_layouts[6])
add_bg(slide)
add_rect(slide, Inches(0), Inches(0), W, Inches(0.06), ACCENT_BLUE)

add_text_box(slide, Inches(0.8), Inches(0.5), Inches(8), Inches(0.6),
             "How It Works", font_size=36, color=WHITE, bold=True)
add_text_box(slide, Inches(0.8), Inches(1.05), Inches(10), Inches(0.4),
             "End-to-end test execution pipeline", font_size=16, color=LIGHT_GRAY)
add_accent_line(slide, Inches(0.8), Inches(1.5), Inches(2), ACCENT_BLUE)

# Flow steps
flow_steps = [
    ("1", "Write", ".qa.md Files", "Plain-English\nMarkdown tests\nwith YAML config", ACCENT_BLUE),
    ("2", "Parse", "Smart Parser", "Extracts suites,\nsteps, devices,\nauth & config", ACCENT_BLUE),
    ("3", "Drive", "Browser Engine", "Playwright drives\nreal Chromium per\ndevice profile", ACCENT_GREEN),
    ("4", "Evaluate", "Claude AI", "Screenshots +\nARIA tree sent to\nClaude for judgment", ACCENT_AMBER),
    ("5", "Heal", "Self-Healing", "On failure, Claude\nsuggests corrected\nstep automatically", ACCENT_RED),
    ("6", "Report", "Rich Output", "HTML reports with\nmatrices, diffs,\na11y & anomalies", ACCENT_GREEN),
]

for i, (num, title, subtitle, desc, accent) in enumerate(flow_steps):
    left = Inches(0.5) + Inches(i * 2.12)
    top = Inches(2.2)

    # Card
    card = add_shape(slide, left, top, Inches(1.95), Inches(3.8), CARD_BG)
    add_rect(slide, left, top, Inches(1.95), Inches(0.04), accent)

    # Number circle
    circle = slide.shapes.add_shape(MSO_SHAPE.OVAL,
        left + Inches(0.65), top + Inches(0.3), Inches(0.65), Inches(0.65))
    circle.fill.solid()
    circle.fill.fore_color.rgb = accent
    circle.line.fill.background()
    tf = circle.text_frame
    p = tf.paragraphs[0]
    p.text = num
    p.font.size = Pt(22)
    p.font.color.rgb = WHITE
    p.font.bold = True
    p.font.name = "Segoe UI"
    p.alignment = PP_ALIGN.CENTER

    # Title
    add_text_box(slide, left, top + Inches(1.15), Inches(1.95), Inches(0.35),
                 title, font_size=18, color=WHITE, bold=True, alignment=PP_ALIGN.CENTER)
    add_text_box(slide, left, top + Inches(1.5), Inches(1.95), Inches(0.35),
                 subtitle, font_size=12, color=accent, alignment=PP_ALIGN.CENTER)
    add_text_box(slide, left + Inches(0.15), top + Inches(2.1), Inches(1.65), Inches(1.5),
                 desc, font_size=12, color=LIGHT_GRAY, alignment=PP_ALIGN.CENTER)

    # Arrow between cards
    if i < len(flow_steps) - 1:
        arrow_left = left + Inches(1.95)
        arrow_top = top + Inches(1.7)
        add_text_box(slide, arrow_left - Inches(0.05), arrow_top, Inches(0.3), Inches(0.3),
                     ">", font_size=18, color=MID_GRAY, bold=True, alignment=PP_ALIGN.CENTER,
                     font_name="Consolas")

# Bottom command example
cmd_bar = add_shape(slide, Inches(0.8), Inches(6.3), Inches(11.7), Inches(0.65), RGBColor(0x11, 0x18, 0x27))
add_text_box(slide, Inches(1.0), Inches(6.35), Inches(0.5), Inches(0.3),
             "$", font_size=14, color=ACCENT_GREEN, bold=True, font_name="Consolas")
add_text_box(slide, Inches(1.4), Inches(6.35), Inches(10.5), Inches(0.5),
             "qa-runner tests/ --devices all --baseline ./screenshots --notify slack --format html",
             font_size=14, color=WHITE, font_name="Consolas")

add_slide_number(slide, 5, TOTAL_SLIDES)


# ════════════════════════════════════════════════════════════════════
# SLIDE 6 — Core Features Deep Dive
# ════════════════════════════════════════════════════════════════════
slide = prs.slides.add_slide(prs.slide_layouts[6])
add_bg(slide)
add_rect(slide, Inches(0), Inches(0), W, Inches(0.06), ACCENT_GREEN)

add_text_box(slide, Inches(0.8), Inches(0.5), Inches(8), Inches(0.6),
             "Core Features", font_size=36, color=WHITE, bold=True)
add_accent_line(slide, Inches(0.8), Inches(1.1), Inches(2), ACCENT_GREEN)

features = [
    ("AI", "AI Step Evaluation",
     "Claude reads screenshots and ARIA trees to evaluate assertions — "
     "no CSS selectors, no XPath. Works even after UI redesigns.",
     ACCENT_BLUE),
    ("FIX", "Self-Healing Tests",
     "When a step fails, Claude analyzes what changed and suggests "
     "corrected step text. Optional auto-apply or manual approval.",
     ACCENT_GREEN),
    ("EYE", "Anomaly Detection",
     "Claude independently flags visual and functional issues beyond "
     "your explicit assertions. Catches what you didn't think to test.",
     ACCENT_AMBER),
    ("A11Y", "Accessibility Audits",
     "Built-in axe-core integration. 'Assert: page passes WCAG AA' "
     "triggers a full WCAG audit with violations, impact, and fix guidance.",
     ACCENT_RED),
    ("DIFF", "Regression Detection",
     "Pixel-level comparison against baseline screenshots. Generates "
     "visual diff overlays with exact % change for every screen.",
     ACCENT_BLUE),
    ("GEN", "Test Generation",
     "Point at a URL — Claude generates a complete .qa.md test file "
     "with smoke, functional, and visual test cases. Instant coverage.",
     ACCENT_GREEN),
]

for i, (icon, title, desc, accent) in enumerate(features):
    col = i % 3
    row = i // 3
    left = Inches(0.8) + Inches(col * 4.0)
    top = Inches(1.6) + Inches(row * 2.8)
    add_icon_card(slide, left, top, Inches(3.7), Inches(2.5), icon, title, desc, accent)

add_slide_number(slide, 6, TOTAL_SLIDES)


# ════════════════════════════════════════════════════════════════════
# SLIDE 7 — Multi-Device & Cross-Platform
# ════════════════════════════════════════════════════════════════════
slide = prs.slides.add_slide(prs.slide_layouts[6])
add_bg(slide)
add_rect(slide, Inches(0), Inches(0), W, Inches(0.06), ACCENT_BLUE)

add_text_box(slide, Inches(0.8), Inches(0.5), Inches(8), Inches(0.6),
             "Multi-Device Testing", font_size=36, color=WHITE, bold=True)
add_text_box(slide, Inches(0.8), Inches(1.05), Inches(10), Inches(0.4),
             "One command. Every device. Real browser simulation.", font_size=16, color=LIGHT_GRAY)
add_accent_line(slide, Inches(0.8), Inches(1.5), Inches(2), ACCENT_BLUE)

# Device cards
devices = [
    ("Desktop", "1920x1080 / 1280x800", "Full viewport\nMouse interactions\nKeyboard navigation", ACCENT_BLUE),
    ("iPhone 14 Pro", "393x852 @3x", "Touch simulation\niOS Safari UA\nNotch-safe layout", ACCENT_GREEN),
    ("Pixel 7", "412x915 @2.625x", "Android Chrome UA\nTouch simulation\nMaterial viewport", ACCENT_GREEN),
    ("iPad Air", "820x1180 @2x", "Tablet viewport\nTouch + keyboard\nSplit-view ready", ACCENT_AMBER),
    ("Galaxy S23", "360x780 @3x", "Compact mobile\nAndroid UA\nEdge-to-edge", ACCENT_GREEN),
    ("Surface Pro", "912x1368 @2x", "Desktop tablet\nStylus support\nWindows UA", ACCENT_AMBER),
]

for i, (name, res, details, accent) in enumerate(devices):
    col = i % 3
    row = i // 3
    left = Inches(0.8) + Inches(col * 4.0)
    top = Inches(2.0) + Inches(row * 2.5)

    card = add_shape(slide, left, top, Inches(3.7), Inches(2.2), CARD_BG)
    add_rect(slide, left, top, Inches(3.7), Inches(0.04), accent)

    add_text_box(slide, left + Inches(0.3), top + Inches(0.25), Inches(3.1), Inches(0.35),
                 name, font_size=16, color=WHITE, bold=True)
    add_text_box(slide, left + Inches(0.3), top + Inches(0.6), Inches(3.1), Inches(0.3),
                 res, font_size=12, color=accent)
    add_text_box(slide, left + Inches(0.3), top + Inches(1.0), Inches(3.1), Inches(1.0),
                 details, font_size=11, color=LIGHT_GRAY)

add_slide_number(slide, 7, TOTAL_SLIDES)


# ════════════════════════════════════════════════════════════════════
# SLIDE 8 — Comparison: Before & After
# ════════════════════════════════════════════════════════════════════
slide = prs.slides.add_slide(prs.slide_layouts[6])
add_bg(slide)
add_rect(slide, Inches(0), Inches(0), W, Inches(0.06), ACCENT_GREEN)

add_text_box(slide, Inches(0.8), Inches(0.5), Inches(8), Inches(0.6),
             "Before vs. After", font_size=36, color=WHITE, bold=True)
add_accent_line(slide, Inches(0.8), Inches(1.1), Inches(2), ACCENT_GREEN)

# Before card (left)
before_card = add_shape(slide, Inches(0.8), Inches(1.6), Inches(5.8), Inches(5.3), CARD_BG)
add_rect(slide, Inches(0.8), Inches(1.6), Inches(5.8), Inches(0.55), ACCENT_RED)
add_text_box(slide, Inches(0.8), Inches(1.65), Inches(5.8), Inches(0.45),
             "BEFORE  —  Traditional Automation", font_size=15, color=WHITE, bold=True,
             alignment=PP_ALIGN.CENTER)

before_lines = [
    'test("login flow", async ({ page }) => {',
    '  await page.goto("https://app.com/login");',
    '  const email = page.locator("#email-input");',
    '  await email.fill("user@app.com");',
    '  const pwd = page.locator(',
    '    "input[data-testid=\'pwd-field\']"',
    '  );',
    '  await pwd.fill("secret123");',
    '  await page.click(',
    '    "button.btn-primary.login-submit"',
    '  );',
    '  await page.waitForSelector(',
    '    ".dashboard-container"',
    '  );',
    '  expect(',
    '    await page.isVisible(".welcome-msg")',
    '  ).toBeTruthy();',
    '});',
    '',
    '// 18 lines of code',
    '// Breaks when any selector changes',
    '// Requires dev to write & maintain',
]

for j, line in enumerate(before_lines):
    color = ACCENT_RED if line.startswith('//') else LIGHT_GRAY
    add_text_box(slide, Inches(1.1), Inches(2.3) + Inches(j * 0.2),
                 Inches(5.3), Inches(0.22),
                 line, font_size=10, color=color, font_name="Consolas")

# After card (right)
after_card = add_shape(slide, Inches(6.9), Inches(1.6), Inches(5.8), Inches(5.3), CARD_BG)
add_rect(slide, Inches(6.9), Inches(1.6), Inches(5.8), Inches(0.55), ACCENT_GREEN)
add_text_box(slide, Inches(6.9), Inches(1.65), Inches(5.8), Inches(0.45),
             "AFTER  —  qa-runner", font_size=15, color=WHITE, bold=True,
             alignment=PP_ALIGN.CENTER)

after_lines = [
    '---',
    'suite: Login Flow',
    'base_url: https://app.com',
    '---',
    '',
    '## Test: Successful Login',
    'priority: critical',
    'tags: [smoke]',
    '',
    '- Navigate to /login',
    '- Fill email: user@app.com',
    '- Fill password: secret123',
    '- Click: Sign In',
    '- Assert: Dashboard visible',
    '',
    '',
    '# 6 readable lines',
    '# Survives UI redesigns',
    '# Anyone on the team can write this',
]

for j, line in enumerate(after_lines):
    if line.startswith('#'):
        color = ACCENT_GREEN
    elif line.startswith('- '):
        color = WHITE
    elif line.startswith('##'):
        color = ACCENT_BLUE
    else:
        color = LIGHT_GRAY
    add_text_box(slide, Inches(7.2), Inches(2.3) + Inches(j * 0.225),
                 Inches(5.3), Inches(0.24),
                 line, font_size=11, color=color, font_name="Consolas")

add_slide_number(slide, 8, TOTAL_SLIDES)


# ════════════════════════════════════════════════════════════════════
# SLIDE 9 — Use Cases
# ════════════════════════════════════════════════════════════════════
slide = prs.slides.add_slide(prs.slide_layouts[6])
add_bg(slide)
add_rect(slide, Inches(0), Inches(0), W, Inches(0.06), ACCENT_AMBER)

add_text_box(slide, Inches(0.8), Inches(0.5), Inches(8), Inches(0.6),
             "Use Cases", font_size=36, color=WHITE, bold=True)
add_text_box(slide, Inches(0.8), Inches(1.05), Inches(10), Inches(0.4),
             "Where qa-runner delivers immediate value", font_size=16, color=LIGHT_GRAY)
add_accent_line(slide, Inches(0.8), Inches(1.5), Inches(2), ACCENT_AMBER)

use_cases = [
    ("CI/CD Smoke Tests", "Run after every deploy. Exit code integration with "
     "GitHub Actions, Jenkins, or any CI. JSON reports for automated analysis. "
     "Slack/Teams notifications on failure.", ACCENT_BLUE),
    ("Cross-Device Regression", "Baseline screenshots on staging, compare against "
     "production. Pixel-diff overlays catch visual regressions across all device "
     "profiles in a single run.", ACCENT_GREEN),
    ("Accessibility Compliance", "Continuous WCAG AA monitoring. Catch accessibility "
     "violations before they reach production. Built-in axe-core with impact "
     "ratings and remediation guidance.", ACCENT_AMBER),
    ("QA Democratization", "PMs, designers, and stakeholders write and maintain "
     "tests directly. No dev bottleneck. Tests read like acceptance criteria. "
     "Onboard new QA in minutes, not weeks.", ACCENT_GREEN),
    ("Legacy App Testing", "No codebase integration needed — just a URL. Perfect "
     "for third-party apps, vendor portals, or legacy systems where you can't "
     "add test IDs or modify code.", ACCENT_BLUE),
    ("E2E User Journeys", "Full multi-page flows: login > search > add to cart > "
     "checkout > confirmation. Auth caching avoids re-login. Environment "
     "variables for secrets.", ACCENT_AMBER),
]

for i, (title, desc, accent) in enumerate(use_cases):
    col = i % 2
    row = i // 2
    left = Inches(0.8) + Inches(col * 6.2)
    top = Inches(1.9) + Inches(row * 1.75)
    w = Inches(5.9)

    card = add_shape(slide, left, top, w, Inches(1.55), CARD_BG)
    add_rect(slide, left, top, Inches(0.06), Inches(1.55), accent)  # side accent

    add_text_box(slide, left + Inches(0.3), top + Inches(0.15), w - Inches(0.5), Inches(0.35),
                 title, font_size=15, color=WHITE, bold=True)
    add_text_box(slide, left + Inches(0.3), top + Inches(0.5), w - Inches(0.5), Inches(0.95),
                 desc, font_size=11.5, color=LIGHT_GRAY)

add_slide_number(slide, 9, TOTAL_SLIDES)


# ════════════════════════════════════════════════════════════════════
# SLIDE 10 — Benefits & ROI
# ════════════════════════════════════════════════════════════════════
slide = prs.slides.add_slide(prs.slide_layouts[6])
add_bg(slide)
add_rect(slide, Inches(0), Inches(0), W, Inches(0.06), ACCENT_GREEN)

add_text_box(slide, Inches(0.8), Inches(0.5), Inches(8), Inches(0.6),
             "Benefits & Expected ROI", font_size=36, color=WHITE, bold=True)
add_accent_line(slide, Inches(0.8), Inches(1.1), Inches(2), ACCENT_GREEN)

# ROI metric cards (top row)
roi_items = [
    ("70%", "Less Test\nMaintenance", "AI adapts to UI\nchanges automatically", ACCENT_GREEN),
    ("3x", "Faster Test\nAuthoring", "Markdown vs. coded\ntest frameworks", ACCENT_BLUE),
    ("5x", "More Device\nCoverage", "One command tests\nall device profiles", ACCENT_AMBER),
    ("100%", "Team Can\nContribute", "No programming\nskills required", ACCENT_GREEN),
]

for i, (num, title, desc, accent) in enumerate(roi_items):
    left = Inches(0.8) + Inches(i * 3.15)
    top = Inches(1.6)

    card = add_shape(slide, left, top, Inches(2.85), Inches(2.4), CARD_BG)
    add_rect(slide, left, top, Inches(2.85), Inches(0.04), accent)

    add_text_box(slide, left, top + Inches(0.25), Inches(2.85), Inches(0.7),
                 num, font_size=44, color=accent, bold=True, alignment=PP_ALIGN.CENTER)
    add_text_box(slide, left, top + Inches(1.0), Inches(2.85), Inches(0.6),
                 title, font_size=14, color=WHITE, bold=True, alignment=PP_ALIGN.CENTER)
    add_text_box(slide, left, top + Inches(1.6), Inches(2.85), Inches(0.6),
                 desc, font_size=11, color=LIGHT_GRAY, alignment=PP_ALIGN.CENTER)

# Qualitative benefits (bottom)
add_text_box(slide, Inches(0.8), Inches(4.3), Inches(4), Inches(0.4),
             "Strategic Benefits", font_size=18, color=WHITE, bold=True)

benefits = [
    "Shift-left testing: QA starts at story writing, not after dev handoff",
    "Eliminate test flakiness: AI-based evaluation removes timing/selector brittleness",
    "Catch the invisible: Anomaly detection finds bugs you didn't think to assert",
    "Accessibility by default: WCAG audits run with every test, not as an afterthought",
    "Zero lock-in: Plain Markdown files — no proprietary test format or vendor dependency",
    "CI/CD native: Exit codes, JSON output, and webhook notifications for pipeline integration",
]

for i, benefit in enumerate(benefits):
    y = Inches(4.8) + Inches(i * 0.38)
    bullet = slide.shapes.add_shape(MSO_SHAPE.OVAL, Inches(0.8), y + Inches(0.06),
                                     Inches(0.12), Inches(0.12))
    bullet.fill.solid()
    bullet.fill.fore_color.rgb = ACCENT_GREEN
    bullet.line.fill.background()

    add_text_box(slide, Inches(1.1), y - Inches(0.02), Inches(11.5), Inches(0.35),
                 benefit, font_size=13, color=LIGHT_GRAY)

add_slide_number(slide, 10, TOTAL_SLIDES)


# ════════════════════════════════════════════════════════════════════
# SLIDE 11 — CI/CD Integration
# ════════════════════════════════════════════════════════════════════
slide = prs.slides.add_slide(prs.slide_layouts[6])
add_bg(slide)
add_rect(slide, Inches(0), Inches(0), W, Inches(0.06), ACCENT_BLUE)

add_text_box(slide, Inches(0.8), Inches(0.5), Inches(8), Inches(0.6),
             "CI/CD & Team Integration", font_size=36, color=WHITE, bold=True)
add_accent_line(slide, Inches(0.8), Inches(1.1), Inches(2), ACCENT_BLUE)

# GitHub Actions example (left)
gha_card = add_shape(slide, Inches(0.8), Inches(1.6), Inches(6.0), Inches(5.3), RGBColor(0x11, 0x18, 0x27))
add_rect(slide, Inches(0.8), Inches(1.6), Inches(6.0), Inches(0.45), RGBColor(0x1A, 0x23, 0x35))

for dx, c in enumerate([ACCENT_RED, ACCENT_AMBER, ACCENT_GREEN]):
    dot = slide.shapes.add_shape(MSO_SHAPE.OVAL,
        Inches(1.0) + Inches(dx * 0.28), Inches(1.7), Inches(0.16), Inches(0.16))
    dot.fill.solid()
    dot.fill.fore_color.rgb = c
    dot.line.fill.background()

add_text_box(slide, Inches(1.0), Inches(2.15), Inches(5.6), Inches(0.3),
             ".github/workflows/qa.yml", font_size=11, color=MID_GRAY, font_name="Consolas")

gha_lines = [
    ("name: Visual QA",                    ACCENT_BLUE),
    ("on: [push, pull_request]",           ACCENT_BLUE),
    ("",                                   MID_GRAY),
    ("jobs:",                              WHITE),
    ("  qa-tests:",                        WHITE),
    ("    runs-on: ubuntu-latest",         LIGHT_GRAY),
    ("    steps:",                         WHITE),
    ("      - uses: actions/checkout@v4",  LIGHT_GRAY),
    ("      - run: npm ci",                LIGHT_GRAY),
    ("      - run: npx playwright install", LIGHT_GRAY),
    ("      - run: |",                     LIGHT_GRAY),
    ("          qa-runner .qa/ \\",         ACCENT_GREEN),
    ("            --devices all \\",        ACCENT_GREEN),
    ("            --baseline ./baselines \\", ACCENT_GREEN),
    ("            --format json \\",        ACCENT_GREEN),
    ("            --notify slack",          ACCENT_GREEN),
    ("        env:",                        LIGHT_GRAY),
    ("          ANTHROPIC_API_KEY: ${{secrets.KEY}}", ACCENT_AMBER),
    ("          QA_WEBHOOK_URL: ${{secrets.SLACK}}", ACCENT_AMBER),
    ("      - uses: actions/upload-artifact@v4", LIGHT_GRAY),
    ("        with:",                       LIGHT_GRAY),
    ("          name: qa-report",           LIGHT_GRAY),
    ("          path: qa-report.html",      LIGHT_GRAY),
]

for j, (line, color) in enumerate(gha_lines):
    add_text_box(slide, Inches(1.0), Inches(2.5) + Inches(j * 0.185),
                 Inches(5.6), Inches(0.2),
                 line, font_size=9, color=color, font_name="Consolas")

# Integration points (right)
add_text_box(slide, Inches(7.2), Inches(1.6), Inches(5.5), Inches(0.4),
             "Integration Points", font_size=20, color=WHITE, bold=True)

integrations = [
    ("Exit Codes", "Returns 0 on all-pass, 1 on any failure. Native CI/CD gate.", ACCENT_GREEN),
    ("JSON Reports", "Machine-readable output for dashboards, analytics, and trend tracking.", ACCENT_BLUE),
    ("HTML Reports", "Self-contained artifacts. Upload to S3, attach to PRs, email to stakeholders.", ACCENT_BLUE),
    ("Slack / Teams", "Webhook notifications with pass/fail summary. Immediate team visibility.", ACCENT_AMBER),
    ("Watch Mode", "File-system watcher for local TDD workflow. Re-runs on .qa.md save.", ACCENT_GREEN),
    ("Env Variables", "Secrets via ${VAR} substitution. Works with CI secret stores natively.", ACCENT_AMBER),
]

for i, (title, desc, accent) in enumerate(integrations):
    y = Inches(2.2) + Inches(i * 0.82)

    bullet = slide.shapes.add_shape(MSO_SHAPE.OVAL, Inches(7.2), y + Inches(0.06),
                                     Inches(0.15), Inches(0.15))
    bullet.fill.solid()
    bullet.fill.fore_color.rgb = accent
    bullet.line.fill.background()

    add_text_box(slide, Inches(7.55), y - Inches(0.03), Inches(5.1), Inches(0.3),
                 title, font_size=14, color=WHITE, bold=True)
    add_text_box(slide, Inches(7.55), y + Inches(0.25), Inches(5.1), Inches(0.4),
                 desc, font_size=11, color=LIGHT_GRAY)

add_slide_number(slide, 11, TOTAL_SLIDES)


# ════════════════════════════════════════════════════════════════════
# SLIDE 12 — Technical Architecture
# ════════════════════════════════════════════════════════════════════
slide = prs.slides.add_slide(prs.slide_layouts[6])
add_bg(slide)
add_rect(slide, Inches(0), Inches(0), W, Inches(0.06), ACCENT_BLUE)

add_text_box(slide, Inches(0.8), Inches(0.5), Inches(8), Inches(0.6),
             "Technical Architecture", font_size=36, color=WHITE, bold=True)
add_accent_line(slide, Inches(0.8), Inches(1.1), Inches(2), ACCENT_BLUE)

# Architecture layers
layers = [
    ("CLI Layer", "Commander.js entry point  |  Option parsing  |  Command routing (run / generate / record)",
     ACCENT_BLUE, Inches(1.6)),
    ("Parser Layer", "YAML frontmatter extraction  |  Markdown step parsing  |  Folder resolution  |  Config merge",
     ACCENT_GREEN, Inches(2.5)),
    ("Runner / Orchestrator", "Suite iteration  |  Device matrix  |  Step execution  |  Claude API integration  |  Self-healing loop",
     ACCENT_AMBER, Inches(3.4)),
    ("Engine Abstraction", "IBrowserEngine interface  |  PlaywrightEngine (production)  |  ChromeEngine (future)",
     ACCENT_BLUE, Inches(4.3)),
    ("Feature Modules", "Test Generator  |  Session Recorder  |  Regression Differ  |  Auth Cache  |  Watch Mode  |  Notifier",
     ACCENT_GREEN, Inches(5.2)),
    ("Reporter Layer", "HTML (Handlebars)  |  JSON  |  Device matrix  |  Anomaly gallery  |  A11y panel  |  Diff overlays",
     ACCENT_AMBER, Inches(6.1)),
]

for title, desc, accent, top in layers:
    bar = add_shape(slide, Inches(0.8), top, Inches(11.7), Inches(0.75), CARD_BG)
    add_rect(slide, Inches(0.8), top, Inches(0.06), Inches(0.75), accent)

    add_text_box(slide, Inches(1.1), top + Inches(0.05), Inches(3.0), Inches(0.35),
                 title, font_size=14, color=accent, bold=True)
    add_text_box(slide, Inches(4.0), top + Inches(0.05), Inches(8.3), Inches(0.65),
                 desc, font_size=12, color=LIGHT_GRAY)

add_slide_number(slide, 12, TOTAL_SLIDES)


# ════════════════════════════════════════════════════════════════════
# SLIDE 13 — Roadmap
# ════════════════════════════════════════════════════════════════════
slide = prs.slides.add_slide(prs.slide_layouts[6])
add_bg(slide)
add_rect(slide, Inches(0), Inches(0), W, Inches(0.06), ACCENT_AMBER)

add_text_box(slide, Inches(0.8), Inches(0.5), Inches(8), Inches(0.6),
             "Roadmap & Next Steps", font_size=36, color=WHITE, bold=True)
add_accent_line(slide, Inches(0.8), Inches(1.1), Inches(2), ACCENT_AMBER)

# Timeline phases
phases = [
    ("Phase 1 — Now", "Q2 2026", [
        "MVP CLI with Playwright engine",
        "Claude-powered step evaluation",
        "HTML + JSON report generation",
        "Multi-device testing (8 profiles)",
        "Self-healing with manual approval",
    ], ACCENT_GREEN, "COMPLETE"),
    ("Phase 2 — Near", "Q3 2026", [
        "Web dashboard for report viewing",
        "Team collaboration features",
        "Parallel test execution",
        "Historical trend analysis",
        "Custom device profile creation",
    ], ACCENT_BLUE, "PLANNED"),
    ("Phase 3 — Next", "Q4 2026", [
        "Chrome extension for recording",
        "API testing capabilities",
        "Performance budgets + Lighthouse",
        "Multi-browser (Firefox, WebKit)",
        "Enterprise SSO integration",
    ], ACCENT_AMBER, "FUTURE"),
    ("Phase 4 — Vision", "2027+", [
        "Visual regression ML models",
        "Auto-generated test suites from analytics",
        "Real device cloud integration",
        "Compliance reporting (SOC2, HIPAA)",
        "Plugin ecosystem",
    ], MID_GRAY, "VISION"),
]

for i, (title, timeline, items, accent, badge) in enumerate(phases):
    left = Inches(0.5) + Inches(i * 3.2)
    top = Inches(1.6)

    card = add_shape(slide, left, top, Inches(3.0), Inches(5.3), CARD_BG)
    add_rect(slide, left, top, Inches(3.0), Inches(0.04), accent)

    # Badge
    badge_shape = add_shape(slide, left + Inches(0.2), top + Inches(0.25), Inches(1.3), Inches(0.32), accent)
    tf = badge_shape.text_frame
    p = tf.paragraphs[0]
    p.text = badge
    p.font.size = Pt(9)
    p.font.color.rgb = WHITE if accent != MID_GRAY else DARK_BG
    p.font.bold = True
    p.font.name = "Segoe UI"
    p.alignment = PP_ALIGN.CENTER

    add_text_box(slide, left + Inches(0.2), top + Inches(0.7), Inches(2.6), Inches(0.35),
                 title, font_size=15, color=WHITE, bold=True)
    add_text_box(slide, left + Inches(0.2), top + Inches(1.05), Inches(2.6), Inches(0.3),
                 timeline, font_size=12, color=accent)

    for j, item in enumerate(items):
        y = top + Inches(1.5) + Inches(j * 0.65)
        dot = slide.shapes.add_shape(MSO_SHAPE.OVAL,
            left + Inches(0.25), y + Inches(0.06), Inches(0.1), Inches(0.1))
        dot.fill.solid()
        dot.fill.fore_color.rgb = accent
        dot.line.fill.background()

        add_text_box(slide, left + Inches(0.5), y - Inches(0.03), Inches(2.3), Inches(0.55),
                     item, font_size=11, color=LIGHT_GRAY)

add_slide_number(slide, 13, TOTAL_SLIDES)


# ════════════════════════════════════════════════════════════════════
# SLIDE 14 — Call to Action / Approval Request
# ════════════════════════════════════════════════════════════════════
slide = prs.slides.add_slide(prs.slide_layouts[6])
add_bg(slide)
add_rect(slide, Inches(0), Inches(0), W, Inches(0.06), ACCENT_GREEN)

add_text_box(slide, Inches(1.5), Inches(1.2), Inches(10), Inches(0.8),
             "Request for Approval", font_size=42, color=WHITE, bold=True,
             alignment=PP_ALIGN.CENTER)

add_accent_line(slide, Inches(5.5), Inches(2.1), Inches(2.3), ACCENT_GREEN)

add_text_box(slide, Inches(2), Inches(2.5), Inches(9), Inches(0.7),
             "qa-runner is ready to transform how our teams approach quality assurance.",
             font_size=18, color=LIGHT_GRAY, alignment=PP_ALIGN.CENTER)

# What we're asking for
ask_items = [
    ("1", "Approve the project for production adoption across engineering teams", ACCENT_GREEN),
    ("2", "Allocate Claude API budget for test execution (est. ~$200/month at scale)", ACCENT_BLUE),
    ("3", "Designate pilot team for Phase 2 feedback and iteration", ACCENT_AMBER),
    ("4", "Include qa-runner in CI/CD pipeline standards for new projects", ACCENT_GREEN),
]

for i, (num, text, accent) in enumerate(ask_items):
    y = Inches(3.4) + Inches(i * 0.7)

    circle = slide.shapes.add_shape(MSO_SHAPE.OVAL,
        Inches(2.5), y, Inches(0.45), Inches(0.45))
    circle.fill.solid()
    circle.fill.fore_color.rgb = accent
    circle.line.fill.background()
    tf = circle.text_frame
    p = tf.paragraphs[0]
    p.text = num
    p.font.size = Pt(16)
    p.font.color.rgb = WHITE
    p.font.bold = True
    p.alignment = PP_ALIGN.CENTER

    add_text_box(slide, Inches(3.2), y + Inches(0.04), Inches(8), Inches(0.4),
                 text, font_size=16, color=WHITE)

# Bottom section
add_rect(slide, Inches(0), Inches(6.0), W, Inches(1.5), SURFACE_BG)

add_text_box(slide, Inches(2), Inches(6.15), Inches(9), Inches(0.5),
             "\"The best test suite is the one your whole team can write.\"",
             font_size=18, color=ACCENT_GREEN, bold=False, alignment=PP_ALIGN.CENTER,
             font_name="Segoe UI")

add_text_box(slide, Inches(2), Inches(6.7), Inches(9), Inches(0.4),
             "qa-runner  |  github.com/your-org/qa-runner  |  Questions? Let's discuss.",
             font_size=13, color=MID_GRAY, alignment=PP_ALIGN.CENTER)

add_slide_number(slide, 14, TOTAL_SLIDES)


# ── Save ──
output_path = r"C:\Users\SADDANKI\code\qa-runner\qa-runner-proposal.pptx"
prs.save(output_path)
print(f"Presentation saved to: {output_path}")
print(f"Total slides: {TOTAL_SLIDES}")
