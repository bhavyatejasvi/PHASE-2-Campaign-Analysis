"""NyayaBot Hackathon Pitch Deck Generator"""

from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.dml import MSO_THEME_COLOR
import pptx.oxml.ns as nsmap
from lxml import etree
import copy

# ── Color constants ──────────────────────────────────────────────────────────
DEEP_BLUE  = RGBColor(0x1A, 0x3C, 0x6B)
TEAL       = RGBColor(0x1D, 0x9E, 0x75)
LIGHT_GRAY = RGBColor(0xF4, 0xF6, 0xF9)
WHITE      = RGBColor(0xFF, 0xFF, 0xFF)
DARK_GRAY  = RGBColor(0x33, 0x33, 0x33)
GOLD       = RGBColor(0xE8, 0xA0, 0x20)
LIGHT_RED  = RGBColor(0xFD, 0xEC, 0xEA)
LIGHT_TEAL = RGBColor(0xE1, 0xF5, 0xEE)
LIGHT_BLUE = RGBColor(0xE3, 0xEE, 0xF9)
MID_GRAY   = RGBColor(0x99, 0x99, 0x99)

# ── Slide dimensions (16:9) ──────────────────────────────────────────────────
W = Inches(13.333)
H = Inches(7.5)

prs = Presentation()
prs.slide_width  = W
prs.slide_height = H

blank_layout = prs.slide_layouts[6]  # completely blank


# ── Helper utilities ──────────────────────────────────────────────────────────

def add_rect(slide, left, top, width, height, fill_color=None, line_color=None, line_width=Pt(0)):
    shape = slide.shapes.add_shape(
        pptx.enum.shapes.MSO_SHAPE_TYPE.AUTO_SHAPE if False else 1,  # MSO_CONNECTOR_TYPE is wrong; use freeform
        left, top, width, height
    )
    shape.line.width = line_width
    if fill_color:
        shape.fill.solid()
        shape.fill.fore_color.rgb = fill_color
    else:
        shape.fill.background()
    if line_color:
        shape.line.color.rgb = line_color
    else:
        shape.line.fill.background()
    return shape


def add_textbox(slide, left, top, width, height, text, font_size, color,
                bold=False, italic=False, align=PP_ALIGN.LEFT, font_name="Montserrat",
                word_wrap=True):
    txBox = slide.shapes.add_textbox(left, top, width, height)
    tf = txBox.text_frame
    tf.word_wrap = word_wrap
    p = tf.paragraphs[0]
    p.alignment = align
    run = p.add_run()
    run.text = text
    run.font.name = font_name
    run.font.size = Pt(font_size)
    run.font.color.rgb = color
    run.font.bold = bold
    run.font.italic = italic
    return txBox


def add_slide_chrome(slide, slide_number, show_wordmark=True):
    """Add slide number (bottom-right) and NyayaBot wordmark (bottom-left)."""
    # Slide number
    add_textbox(slide, W - Inches(0.6), H - Inches(0.35), Inches(0.5), Inches(0.3),
                str(slide_number), 9, MID_GRAY, align=PP_ALIGN.RIGHT)
    # Wordmark
    if show_wordmark:
        add_textbox(slide, Inches(0.2), H - Inches(0.35), Inches(1.5), Inches(0.3),
                    "NyayaBot", 9, DEEP_BLUE, bold=True)


def add_title_with_teal_border(slide, left, top, width, height, title_text,
                                font_size=22, color=DARK_GRAY):
    """Slide title with 4px teal left border."""
    # Teal bar
    add_rect(slide, left, top, Inches(0.05), height, fill_color=TEAL)
    # Title text
    add_textbox(slide, left + Inches(0.12), top, width - Inches(0.12), height,
                title_text, font_size, color, bold=True)


def add_bullet_line(tf, text, font_size=14, color=DARK_GRAY, bold=False, bullet_char="•  "):
    p = tf.add_paragraph()
    p.alignment = PP_ALIGN.LEFT
    run = p.add_run()
    run.text = bullet_char + text
    run.font.name = "Montserrat"
    run.font.size = Pt(font_size)
    run.font.color.rgb = color
    run.font.bold = bold


# ═══════════════════════════════════════════════════════════════════════════════
# SLIDE 1 — Title / Hero
# ═══════════════════════════════════════════════════════════════════════════════
slide1 = prs.slides.add_slide(blank_layout)

# Full Deep Blue background
add_rect(slide1, 0, 0, W, H, fill_color=DEEP_BLUE)

# Abstract graphic area (right side) — simple geometric teal shapes
for i, (x_off, y_off, sz) in enumerate([
    (Inches(9.5), Inches(1.0), Inches(2.8)),
    (Inches(10.2), Inches(1.8), Inches(1.8)),
    (Inches(9.8), Inches(3.2), Inches(2.2)),
]):
    rect = slide1.shapes.add_shape(1, x_off, y_off, sz, sz * 0.12)
    rect.fill.solid()
    rect.fill.fore_color.rgb = TEAL
    rect.line.fill.background()

# Vertical teal line (scales of justice suggestion)
add_rect(slide1, Inches(9.4), Inches(0.8), Inches(0.04), Inches(5), fill_color=TEAL)

# Circle accent
circle = slide1.shapes.add_shape(9, Inches(10.0), Inches(2.0), Inches(2.5), Inches(2.5))
circle.fill.background()
circle.line.color.rgb = TEAL
circle.line.width = Pt(2)

# Horizontal lines (circuit style)
for y_pos in [Inches(2.4), Inches(3.0), Inches(3.6), Inches(4.2)]:
    add_rect(slide1, Inches(9.6), y_pos, Inches(2.5), Inches(0.025), fill_color=TEAL)

# Overline
add_textbox(slide1, Inches(0.7), Inches(1.2), Inches(8), Inches(0.5),
            "HACKATHON MVP  ·  GENERATIVE & AGENTIC AI TRACK",
            11, TEAL, bold=True)

# Main title
add_textbox(slide1, Inches(0.7), Inches(1.9), Inches(8.5), Inches(1.4),
            "NyayaBot", 60, WHITE, bold=True)

# Subtitle
add_textbox(slide1, Inches(0.7), Inches(3.2), Inches(8.5), Inches(0.7),
            "AI-Powered Legal Aid & Welfare Assistant for Every Indian",
            22, LIGHT_GRAY)

# Tagline
add_textbox(slide1, Inches(0.7), Inches(4.0), Inches(8.5), Inches(0.7),
            "Speak your problem. Get your rights. Walk into the right office.",
            17, GOLD, bold=True)

# Bottom strip
add_rect(slide1, 0, H - Inches(0.6), W, Inches(0.6),
         fill_color=RGBColor(0x0F, 0x28, 0x4F))
add_textbox(slide1, Inches(0.5), H - Inches(0.5), Inches(6), Inches(0.4),
            "Team Name  ·  June 2026", 11, LIGHT_GRAY)

add_slide_chrome(slide1, 1, show_wordmark=False)
# Wordmark in teal on dark bg
add_textbox(slide1, Inches(0.2), H - Inches(0.35), Inches(1.5), Inches(0.3),
            "NyayaBot", 9, TEAL, bold=True)


# ═══════════════════════════════════════════════════════════════════════════════
# SLIDE 2 — The Problem (4W Canvas)
# ═══════════════════════════════════════════════════════════════════════════════
slide2 = prs.slides.add_slide(blank_layout)
add_rect(slide2, 0, 0, W, H, fill_color=WHITE)

# ── Header bar ────────────────────────────────────────────────────────────────
add_rect(slide2, 0, 0, W, Inches(0.75), fill_color=DEEP_BLUE)
add_title_with_teal_border(slide2, Inches(0.2), Inches(0.12), Inches(9), Inches(0.52),
                            "Problem Statement — 4W Canvas", 20, WHITE)
# Framework label (top-right)
add_textbox(slide2, Inches(10.5), Inches(0.18), Inches(2.6), Inches(0.38),
            "Problem Scoping Framework", 9, LIGHT_GRAY, italic=True, align=PP_ALIGN.RIGHT)

# ── Canvas grid layout ────────────────────────────────────────────────────────
# 2 × 2 grid with a thin center gutter
PAD   = Inches(0.25)   # outer margin
GUTTER= Inches(0.1)    # space between cells
CW    = (W - 2 * PAD - GUTTER) / 2        # cell width
CH    = (H - Inches(0.75) - 2 * PAD - GUTTER) / 2  # cell height
ROW1  = Inches(0.75) + PAD                # y of first row
ROW2  = ROW1 + CH + GUTTER               # y of second row
COL1  = PAD                              # x of left column
COL2  = PAD + CW + GUTTER               # x of right column

# ── Cell backgrounds ─────────────────────────────────────────────────────────
# WHO  — Deep Blue tint
add_rect(slide2, COL1, ROW1, CW, CH, fill_color=RGBColor(0xE8, 0xED, 0xF5))
# WHAT — Light Teal tint
add_rect(slide2, COL2, ROW1, CW, CH, fill_color=LIGHT_TEAL)
# WHERE — Light Blue tint
add_rect(slide2, COL1, ROW2, CW, CH, fill_color=LIGHT_BLUE)
# WHY  — Gold tint
add_rect(slide2, COL2, ROW2, CW, CH, fill_color=RGBColor(0xFD, 0xF4, 0xE3))

# ── Cell header strips ────────────────────────────────────────────────────────
STRIP_H = Inches(0.48)
cell_headers = [
    (COL1, ROW1, DEEP_BLUE,  "WHO",   "Stakeholders affected & who benefits"),
    (COL2, ROW1, TEAL,       "WHAT",  "Nature of the problem — symptoms & evidence"),
    (COL1, ROW2, RGBColor(0x1A,0x5C,0x9E), "WHERE", "Context — physical & digital spaces"),
    (COL2, ROW2, RGBColor(0xB8,0x7A,0x10), "WHY",   "Importance & alignment with broader goals"),
]
for cx, cy, hdr_color, w_label, w_desc in cell_headers:
    add_rect(slide2, cx, cy, CW, STRIP_H, fill_color=hdr_color)
    # Big W-label
    add_textbox(slide2, cx + Inches(0.12), cy + Inches(0.04),
                Inches(0.9), STRIP_H - Inches(0.06),
                w_label, 22, GOLD, bold=True)
    # Descriptor
    add_textbox(slide2, cx + Inches(1.05), cy + Inches(0.1),
                CW - Inches(1.15), STRIP_H - Inches(0.12),
                w_desc, 10, WHITE, italic=True)

# ── Cell content ──────────────────────────────────────────────────────────────
CONTENT_TOP_PAD = STRIP_H + Inches(0.12)
LINE_H = Inches(0.46)

def canvas_bullets(slide, cx, cy, items, color=DARK_GRAY, fs=12):
    """Render bullet lines inside a canvas cell."""
    for i, txt in enumerate(items):
        add_textbox(slide, cx + Inches(0.18),
                    cy + CONTENT_TOP_PAD + i * LINE_H,
                    CW - Inches(0.3), LINE_H,
                    "•  " + txt, fs, color)

# WHO
canvas_bullets(slide2, COL1, ROW1, [
    "500M+ low-income Indians with zero legal access",
    "Rural citizens, daily-wage workers, tenants, gig workers",
    "Victims of wage theft, illegal eviction, police misconduct",
    "Anyone facing a government office without a lawyer",
], color=DEEP_BLUE)

# WHAT
canvas_bullets(slide2, COL2, ROW1, [
    "75% rural citizens unaware of free legal aid (NALSA 2024)",
    "₹1.2 lakh crore in welfare benefits go unclaimed annually",
    "Middlemen charge ₹500–5,000 for constitutionally free services",
    "India spends just ₹0.75 per capita on legal aid per year",
], color=RGBColor(0x0D, 0x6B, 0x50))

# WHERE
canvas_bullets(slide2, COL1, ROW2, [
    "Police stations, labour offices, consumer forums, courts",
    "Tier-2/3 cities, rural districts, urban slums",
    "Basic ₹800 phones — WhatsApp, no app install required",
    "District Legal Services Authorities (DLSA) across India",
], color=RGBColor(0x1A,0x5C,0x9E))

# WHY
canvas_bullets(slide2, COL2, ROW2, [
    "Justice is a constitutional right — broken access is a crisis",
    "1:10,000 lawyer-to-population ratio cannot scale manually",
    "AI can replace ₹50,000 crore in middlemen and illegal fees",
    "Aligns with India's Digital Public Infrastructure mission",
], color=RGBColor(0x7A, 0x50, 0x08))

# ── Center intersection marker ─────────────────────────────────────────────
# Thin cross lines at the gutter
cross_x = COL1 + CW
cross_y = ROW1 + CH
add_rect(slide2, cross_x, ROW1, GUTTER, 2 * CH + GUTTER, fill_color=WHITE)
add_rect(slide2, COL1, cross_y, 2 * CW + GUTTER, GUTTER, fill_color=WHITE)
# Small diamond at intersection
diamond = slide2.shapes.add_shape(4, cross_x + Inches(0.01), cross_y + Inches(0.01),
                                   GUTTER - Inches(0.02), GUTTER - Inches(0.02))
diamond.fill.solid()
diamond.fill.fore_color.rgb = TEAL
diamond.line.fill.background()

add_slide_chrome(slide2, 2)


# ═══════════════════════════════════════════════════════════════════════════════
# SLIDE 3 — The Solution (3×2 rich module grid)
# ═══════════════════════════════════════════════════════════════════════════════
slide3 = prs.slides.add_slide(blank_layout)
add_rect(slide3, 0, 0, W, H, fill_color=LIGHT_GRAY)

# ── Header strip ──────────────────────────────────────────────────────────────
add_rect(slide3, 0, 0, W, Inches(0.82), fill_color=DEEP_BLUE)
add_title_with_teal_border(slide3, Inches(0.2), Inches(0.13), Inches(7), Inches(0.52),
                            "What NyayaBot Solves — 6 Core Modules", 19, WHITE)
add_textbox(slide3, Inches(7.8), Inches(0.2), Inches(5.3), Inches(0.38),
            "Voice or text · Any language · WhatsApp · Zero cost to user",
            10, LIGHT_GRAY, italic=True, align=PP_ALIGN.RIGHT)

# ── Grid dimensions ───────────────────────────────────────────────────────────
MARGIN   = Inches(0.28)
GAP      = Inches(0.1)
GRID_TOP = Inches(0.92)
FOOTER_H = Inches(0.62)
CRD_W    = (W - 2 * MARGIN - 2 * GAP) / 3
CRD_H    = (H - GRID_TOP - FOOTER_H - GAP - 2 * MARGIN * 0.5) / 2

# ── Module definitions ────────────────────────────────────────────────────────
# (icon, header_color, title, problem_line, bullets[3], stat_text)
PROB_BG  = RGBColor(0xFD, 0xEC, 0xEA)
PROB_TXT = RGBColor(0xB5, 0x25, 0x10)

modules = [
    # Row 1
    (
        "⚖", DEEP_BLUE,
        "FIR & Police Rights",
        "Police refuse FIRs; citizens have no escalation path",
        [
            "Zero FIR drafted from voice description in 30 sec",
            "Custodial rights explained in local language instantly",
            "Auto-escalation notice to SP / DGP if police don't act",
        ],
        "40% FIRs refused at station level  ·  NHRC 2023",
    ),
    (
        "📋", TEAL,
        "Welfare Scheme Navigator",
        "70%+ eligible citizens never apply — 1,000+ schemes exist",
        [
            "AI matches schemes to user profile in 60 seconds",
            "Pre-fills application forms; no literacy required",
            "Locates nearest office + exact documents checklist",
        ],
        "₹1.2 lakh crore in benefits unclaimed annually",
    ),
    (
        "💼", DEEP_BLUE,
        "Labour & Wage Rights",
        "Wage theft & wrongful termination go unaddressed",
        [
            "Demand notice for unpaid wages generated instantly",
            "ESIC / EPF claim drafts with submission walkthrough",
            "Labour court complaint with correct jurisdiction filed",
        ],
        "93% of Indian workers have no formal legal protection  ·  ILO",
    ),
    # Row 2
    (
        "🏠", TEAL,
        "Tenancy & Housing",
        "Illegal evictions, absent leases, PMAY access denied",
        [
            "Eviction shield notice sent to landlord via WhatsApp",
            "Rental agreement scanned & flagged for illegal clauses",
            "PMAY eligibility check with step-by-step application",
        ],
        "65M urban households lack formal tenancy protection",
    ),
    (
        "🏛", DEEP_BLUE,
        "Consumer & Court",
        "UPI fraud, defective goods — no complaint path without a lawyer",
        [
            "Consumer forum complaint drafted in under 2 minutes",
            "UPI fraud recovery escalation direct to NPCI / RBI",
            "Real-time court date & case status tracking via eCourts",
        ],
        "₹1,200 crore in unresolved consumer disputes  ·  NCDRC 2024",
    ),
    (
        "🗳", TEAL,
        "Civil Rights & RTI",
        "RTI denials, discrimination, Aadhaar-linked benefit blocks",
        [
            "RTI application drafted for any department in 2 minutes",
            "Discrimination complaint to NHRC / NCW / NCSC auto-filed",
            "Aadhaar & ration grievance escalated with case tracking",
        ],
        "200M+ citizens face identity & entitlement access barriers",
    ),
]

for idx, (icon, hdr_color, title, problem, bullets, stat) in enumerate(modules):
    col = idx % 3
    row = idx // 3
    cx = MARGIN + col * (CRD_W + GAP)
    cy = GRID_TOP + row * (CRD_H + GAP)

    # Card body
    card_bg = slide3.shapes.add_shape(1, cx, cy, CRD_W, CRD_H)
    card_bg.fill.solid()
    card_bg.fill.fore_color.rgb = WHITE
    card_bg.line.color.rgb = RGBColor(0xCC, 0xCC, 0xCC)
    card_bg.line.width = Pt(0.5)

    # Colored header strip
    HSTRIP = Inches(0.5)
    add_rect(slide3, cx, cy, CRD_W, HSTRIP, fill_color=hdr_color)

    # Icon
    add_textbox(slide3, cx + Inches(0.1), cy + Inches(0.04),
                Inches(0.42), HSTRIP - Inches(0.06),
                icon, 20, WHITE)

    # Module title
    add_textbox(slide3, cx + Inches(0.56), cy + Inches(0.07),
                CRD_W - Inches(0.65), HSTRIP - Inches(0.1),
                title, 13, WHITE, bold=True)

    # Problem tag label
    PROB_TAG_H = Inches(0.28)
    PROB_TAG_Y = cy + HSTRIP + Inches(0.06)
    add_rect(slide3, cx + Inches(0.1), PROB_TAG_Y,
             CRD_W - Inches(0.2), PROB_TAG_H, fill_color=PROB_BG)
    add_textbox(slide3, cx + Inches(0.14), PROB_TAG_Y + Inches(0.02),
                CRD_W - Inches(0.28), PROB_TAG_H - Inches(0.04),
                "⚠  " + problem, 9, PROB_TXT, italic=True)

    # Bullet lines
    BULLET_Y = PROB_TAG_Y + PROB_TAG_H + Inches(0.08)
    BULLET_LINE_H = Inches(0.35)
    for bi, b in enumerate(bullets):
        add_textbox(slide3, cx + Inches(0.14),
                    BULLET_Y + bi * BULLET_LINE_H,
                    CRD_W - Inches(0.22), BULLET_LINE_H,
                    "→  " + b, 10, DARK_GRAY)

    # Stat footer
    STAT_Y = cy + CRD_H - Inches(0.3)
    add_rect(slide3, cx, STAT_Y, CRD_W, Inches(0.3),
             fill_color=RGBColor(0xF0, 0xF3, 0xF8))
    add_textbox(slide3, cx + Inches(0.12), STAT_Y + Inches(0.04),
                CRD_W - Inches(0.18), Inches(0.24),
                stat, 8, GOLD, bold=True)

# ── Bottom footer strip ────────────────────────────────────────────────────────
footer_y = H - FOOTER_H
add_rect(slide3, 0, footer_y, W, FOOTER_H, fill_color=TEAL)

footer_stats = [
    ("6", "legal problem categories covered"),
    ("2 min", "problem → ready document, average"),
    ("12+", "Indian languages supported"),
    ("₹0", "cost to the end user"),
]
fs_w = W / len(footer_stats)
for fi, (num, lbl) in enumerate(footer_stats):
    fx = fi * fs_w
    add_textbox(slide3, fx + Inches(0.2), footer_y + Inches(0.04),
                fs_w - Inches(0.3), Inches(0.3),
                num, 18, GOLD, bold=True, align=PP_ALIGN.CENTER)
    add_textbox(slide3, fx + Inches(0.1), footer_y + Inches(0.32),
                fs_w - Inches(0.2), Inches(0.22),
                lbl, 9, WHITE, align=PP_ALIGN.CENTER)
    if fi < len(footer_stats) - 1:
        add_rect(slide3, fx + fs_w - Inches(0.02), footer_y + Inches(0.08),
                 Inches(0.02), FOOTER_H - Inches(0.16),
                 fill_color=RGBColor(0x15, 0x7A, 0x5C))

add_slide_chrome(slide3, 3)


# ═══════════════════════════════════════════════════════════════════════════════
# SLIDE 4 — Why AI?
# ═══════════════════════════════════════════════════════════════════════════════
slide4 = prs.slides.add_slide(blank_layout)
add_rect(slide4, 0, 0, W, H, fill_color=LIGHT_GRAY)

# Title
add_title_with_teal_border(slide4, Inches(0.4), Inches(0.2), Inches(8), Inches(0.55),
                            "Why AI Changes Everything", 22, DARK_GRAY)

# Column headers
col_mid = W / 2
add_rect(slide4, Inches(0.5), Inches(0.95), W / 2 - Inches(0.8), Inches(0.5),
         fill_color=LIGHT_RED)
add_textbox(slide4, Inches(0.55), Inches(0.97), W / 2 - Inches(0.9), Inches(0.44),
            "Manual / Without AI", 13, DARK_GRAY, bold=True)

add_rect(slide4, col_mid + Inches(0.3), Inches(0.95), W / 2 - Inches(0.8), Inches(0.5),
         fill_color=LIGHT_TEAL)
add_textbox(slide4, col_mid + Inches(0.35), Inches(0.97), W / 2 - Inches(0.9), Inches(0.44),
            "NyayaBot — Generative + Agentic AI", 13, TEAL, bold=True)

# Center divider line
add_rect(slide4, col_mid + Inches(0.12), Inches(0.95), Inches(0.04), Inches(4.8),
         fill_color=MID_GRAY)
# Lightning bolt
add_textbox(slide4, col_mid - Inches(0.1), Inches(2.7), Inches(0.4), Inches(0.4),
            "⚡", 16, GOLD, align=PP_ALIGN.CENTER)

# Comparison rows
rows = [
    ("Legal language comprehension",
     "Lawyer needed, costs ₹2,000+ per consultation",
     "LLM explains rights in plain Hindi/regional language in 10 seconds"),
    ("Document drafting",
     "2–3 days, requires literacy + legal knowledge",
     "Generative AI drafts FIR/notice/complaint from 60-second voice input"),
    ("Scheme matching",
     "Manual search across 1,000+ portals, usually fails",
     "Agentic AI queries MyScheme API + state DBs, matches in 60 seconds"),
    ("Follow-up & escalation",
     "Person must revisit offices multiple times",
     "Agentic pipeline monitors status, auto-drafts next escalation step"),
]

for i, (topic, left_txt, right_txt) in enumerate(rows):
    y = Inches(1.6) + i * Inches(0.88)
    row_h = Inches(0.72)
    # Topic label
    add_rect(slide4, Inches(0.5), y, Inches(1.6), row_h,
             fill_color=RGBColor(0xE8, 0xEC, 0xF2))
    add_textbox(slide4, Inches(0.55), y + Inches(0.12), Inches(1.5), row_h - Inches(0.15),
                topic, 11, DEEP_BLUE, bold=True)
    # Left col
    add_rect(slide4, Inches(2.18), y, col_mid - Inches(2.1), row_h,
             fill_color=LIGHT_RED)
    add_textbox(slide4, Inches(2.25), y + Inches(0.1), col_mid - Inches(2.2), row_h - Inches(0.12),
                left_txt, 11, DARK_GRAY)
    # Right col
    add_rect(slide4, col_mid + Inches(0.3), y, W - col_mid - Inches(0.8), row_h,
             fill_color=LIGHT_TEAL)
    add_textbox(slide4, col_mid + Inches(0.38), y + Inches(0.1),
                W - col_mid - Inches(0.9), row_h - Inches(0.12),
                right_txt, 11, DARK_GRAY)

# Badges
badge_y = Inches(5.3)
for bx, blabel, bdesc in [
    (Inches(0.5),  "Generative AI", "Rights explanation · document drafting · multilingual output"),
    (Inches(5.5),  "Agentic AI",    "API orchestration · scheme matching · multi-step escalation"),
]:
    add_rect(slide4, bx, badge_y, Inches(4.5), Inches(0.55), fill_color=DEEP_BLUE)
    add_textbox(slide4, bx + Inches(0.12), badge_y + Inches(0.04), Inches(1.1), Inches(0.28),
                blabel, 11, WHITE, bold=True)
    add_textbox(slide4, bx + Inches(1.3), badge_y + Inches(0.04), Inches(3.1), Inches(0.45),
                "→  " + bdesc, 10, LIGHT_GRAY)

# Bottom note
add_textbox(slide4, Inches(0.5), H - Inches(0.75), Inches(12), Inches(0.45),
            "Solving this manually at scale would require 50,000+ trained legal aid workers. NyayaBot does it for ₹2 per conversation.",
            11, MID_GRAY, italic=True)

add_slide_chrome(slide4, 4)


# ═══════════════════════════════════════════════════════════════════════════════
# SLIDE 5 — MVP Demo  (3-panel: phone mockup | flow steps | scenario cards)
# ═══════════════════════════════════════════════════════════════════════════════
slide5 = prs.slides.add_slide(blank_layout)
add_rect(slide5, 0, 0, W, H, fill_color=RGBColor(0x0F, 0x28, 0x4F))

# ── Header ────────────────────────────────────────────────────────────────────
add_rect(slide5, 0, 0, W, Inches(0.72), fill_color=DEEP_BLUE)
add_title_with_teal_border(slide5, Inches(0.2), Inches(0.1), Inches(8.5), Inches(0.52),
                            "MVP Demo — NyayaBot in Action", 19, WHITE)
add_textbox(slide5, Inches(9.5), Inches(0.16), Inches(3.6), Inches(0.38),
            "Scenario: Wrongful Termination", 10, GOLD, bold=True, align=PP_ALIGN.RIGHT)

# ════════════════════════════════
# PANEL 1 — Phone mockup  (left)
# ════════════════════════════════
PH_L = Inches(0.3)
PH_T = Inches(0.82)
PH_W = Inches(4.05)
PH_H = Inches(6.35)

# Outer phone shell
shell = slide5.shapes.add_shape(1, PH_L, PH_T, PH_W, PH_H)
shell.fill.solid()
shell.fill.fore_color.rgb = RGBColor(0x1C, 0x1C, 0x1E)
shell.line.color.rgb = RGBColor(0x3A, 0x3A, 0x3C)
shell.line.width = Pt(1.5)

# Screen area
SCR_L = PH_L + Inches(0.1)
SCR_T = PH_T + Inches(0.3)
SCR_W = PH_W - Inches(0.2)
SCR_H = PH_H - Inches(0.5)
add_rect(slide5, SCR_L, SCR_T, SCR_W, SCR_H, fill_color=RGBColor(0xEB, 0xE5, 0xDC))

# Status bar
add_rect(slide5, SCR_L, SCR_T, SCR_W, Inches(0.22), fill_color=RGBColor(0x1F, 0x8B, 0x6B))
add_textbox(slide5, SCR_L + Inches(0.08), SCR_T + Inches(0.02),
            SCR_W - Inches(0.16), Inches(0.18),
            "9:41 AM                                             ●●●  WiFi  🔋", 7, WHITE)

# WA chat header
WA_HDR_H = Inches(0.52)
WA_HDR_T = SCR_T + Inches(0.22)
add_rect(slide5, SCR_L, WA_HDR_T, SCR_W, WA_HDR_H, fill_color=RGBColor(0x07, 0x5E, 0x54))
# Avatar circle
av = slide5.shapes.add_shape(9, SCR_L + Inches(0.1), WA_HDR_T + Inches(0.08),
                              Inches(0.36), Inches(0.36))
av.fill.solid(); av.fill.fore_color.rgb = TEAL; av.line.fill.background()
add_textbox(slide5, SCR_L + Inches(0.13), WA_HDR_T + Inches(0.1),
            Inches(0.3), Inches(0.26), "N", 11, WHITE, bold=True, align=PP_ALIGN.CENTER)
# Name + status
add_textbox(slide5, SCR_L + Inches(0.52), WA_HDR_T + Inches(0.06),
            Inches(2.5), Inches(0.22), "NyayaBot", 10, WHITE, bold=True)
add_textbox(slide5, SCR_L + Inches(0.52), WA_HDR_T + Inches(0.28),
            Inches(2.0), Inches(0.18), "● online", 8, RGBColor(0xA8, 0xE6, 0xCF))
# Icons placeholder
add_textbox(slide5, SCR_L + SCR_W - Inches(0.7), WA_HDR_T + Inches(0.12),
            Inches(0.6), Inches(0.28), "📞  ⋮", 9, WHITE, align=PP_ALIGN.RIGHT)

# Chat bubbles
CHAT_TOP = WA_HDR_T + WA_HDR_H + Inches(0.1)
WA_USER_BG = RGBColor(0xDC, 0xF8, 0xC6)   # WhatsApp send green
WA_BOT_BG  = WHITE
WA_TIME    = RGBColor(0x99, 0x99, 0x99)

def wa_bubble(slide, text, is_user, y, width=None, time_str=""):
    bw  = width or (SCR_W - Inches(0.6))
    bx  = SCR_L + (SCR_W - bw - Inches(0.1)) if is_user else SCR_L + Inches(0.1)
    bg  = WA_USER_BG if is_user else WA_BOT_BG
    lines = len(text) // 38 + 1
    bh  = Inches(0.18 * lines + 0.32)
    bubble = slide.shapes.add_shape(1, bx, y, bw, bh)
    bubble.fill.solid(); bubble.fill.fore_color.rgb = bg; bubble.line.fill.background()
    add_textbox(slide, bx + Inches(0.1), y + Inches(0.06),
                bw - Inches(0.14), bh - Inches(0.1), text, 9, DARK_GRAY)
    if time_str:
        add_textbox(slide, bx + bw - Inches(0.7), y + bh - Inches(0.18),
                    Inches(0.65), Inches(0.16), time_str, 6.5, WA_TIME, align=PP_ALIGN.RIGHT)
    return y + bh + Inches(0.1)

cy = CHAT_TOP
cy = wa_bubble(slide5, "Meri job chali gayi bina notice ke. Kya main kuch kar sakta hoon?",
               True, cy, Inches(3.2), "9:41")
cy = wa_bubble(slide5, "Aapko Industrial Disputes Act ke under retrenchment compensation ka haq hai. Main abhi aapki help karta hoon.",
               False, cy, Inches(3.5), "9:41")
cy = wa_bubble(slide5, "Kitne saal se kaam kar rahe the? Kaun si company hai?",
               False, cy, Inches(3.5), "9:41")
cy = wa_bubble(slide5, "3 saal. Company ka naam Raj Textiles Pvt Ltd hai.",
               True, cy, Inches(3.0), "9:42")
cy = wa_bubble(slide5, "📄 Demand Notice ready — Raj Textiles ko bhejne ke liye:\n45 days salary + gratuity claim included.",
               False, cy, Inches(3.5), "9:42")
cy = wa_bubble(slide5, "🏢 Nearest Labour Commissioner:\nBarakhamba Rd, New Delhi · 2.3 km",
               False, cy, Inches(3.5), "9:42")

# WA input bar
INPUT_T = SCR_T + SCR_H - Inches(0.42)
add_rect(slide5, SCR_L, INPUT_T, SCR_W, Inches(0.42), fill_color=RGBColor(0xF0, 0xF0, 0xF0))
add_rect(slide5, SCR_L + Inches(0.1), INPUT_T + Inches(0.08),
         SCR_W - Inches(0.75), Inches(0.26), fill_color=WHITE)
add_textbox(slide5, SCR_L + Inches(0.16), INPUT_T + Inches(0.1),
            SCR_W - Inches(0.9), Inches(0.22), "Type a message...", 8, MID_GRAY, italic=True)
add_textbox(slide5, SCR_L + SCR_W - Inches(0.56), INPUT_T + Inches(0.07),
            Inches(0.42), Inches(0.28), "🎤", 14, TEAL, align=PP_ALIGN.CENTER)

# ════════════════════════════════
# PANEL 2 — Conversation flow  (center)
# ════════════════════════════════
FL_X = Inches(4.55)
FL_W = Inches(3.5)

add_textbox(slide5, FL_X, Inches(0.82), FL_W, Inches(0.35),
            "HOW IT FLOWS", 9, TEAL, bold=True)

steps = [
    ("0 s",   "🎙", "Voice input received",     "User speaks in Hindi via WhatsApp"),
    ("3 s",   "🔤", "Transcribed + classified",  "Whisper STT · language auto-detected"),
    ("6 s",   "🧠", "Rights analysis",           "Claude Sonnet reasons on legal context"),
    ("14 s",  "🔗", "APIs queried",              "Labour DB · Google Maps · EPFO portal"),
    ("22 s",  "📄", "Document drafted",          "Demand notice generated as PDF"),
    ("24 s",  "✅", "Response delivered",        "Rights + PDF + office address sent"),
]

for si, (ts, icon, title, sub) in enumerate(steps):
    sy = Inches(1.28) + si * Inches(0.86)
    # Step connector line
    if si < len(steps) - 1:
        add_rect(slide5, FL_X + Inches(0.3), sy + Inches(0.52),
                 Inches(0.04), Inches(0.42), fill_color=TEAL)
    # Circle marker
    dot = slide5.shapes.add_shape(9, FL_X + Inches(0.12), sy + Inches(0.06),
                                   Inches(0.42), Inches(0.42))
    dot.fill.solid()
    dot.fill.fore_color.rgb = TEAL if si < 5 else GOLD
    dot.line.fill.background()
    add_textbox(slide5, FL_X + Inches(0.14), sy + Inches(0.1),
                Inches(0.38), Inches(0.28), icon, 11, WHITE, align=PP_ALIGN.CENTER)
    # Step text
    add_textbox(slide5, FL_X + Inches(0.65), sy + Inches(0.04),
                FL_W - Inches(0.7), Inches(0.22), title, 10, WHITE, bold=True)
    add_textbox(slide5, FL_X + Inches(0.65), sy + Inches(0.26),
                FL_W - Inches(0.7), Inches(0.18), sub, 8, MID_GRAY)
    # Timestamp badge
    add_rect(slide5, FL_X + Inches(2.85), sy + Inches(0.08),
             Inches(0.55), Inches(0.22), fill_color=RGBColor(0x1A, 0x48, 0x7A))
    add_textbox(slide5, FL_X + Inches(2.86), sy + Inches(0.09),
                Inches(0.53), Inches(0.2), ts, 8, GOLD, bold=True, align=PP_ALIGN.CENTER)

# ════════════════════════════════
# PANEL 3 — Scenario cards  (right)
# ════════════════════════════════
SC_X = Inches(8.25)
SC_W = Inches(4.85)

add_textbox(slide5, SC_X, Inches(0.82), SC_W, Inches(0.35),
            "3 LIVE SCENARIOS", 9, TEAL, bold=True)

scenarios = [
    (TEAL,       "💼  Labour Dispute",
     "Wrongful termination without notice",
     ["Demand notice PDF in 22 sec", "45 days salary + gratuity claim", "Labour office address + docs list"]),
    (DEEP_BLUE,  "📋  Welfare Scheme",
     "Family not receiving PM-KISAN benefits",
     ["Profile matched to 4 eligible schemes", "Pre-filled application form generated", "Nearest CSC centre found via Maps API"]),
    (RGBColor(0x5C,0x3A,0x9E), "⚖  FIR Filing",
     "Police refusing to register complaint",
     ["Zero FIR rights explained in Hindi", "Written complaint drafted instantly", "Escalation notice to SP auto-generated"]),
]

for sci, (hdr_col, stitle, sproblem, sbullets) in enumerate(scenarios):
    sy = Inches(1.25) + sci * Inches(1.78)
    # Card
    card = slide5.shapes.add_shape(1, SC_X, sy, SC_W, Inches(1.62))
    card.fill.solid(); card.fill.fore_color.rgb = RGBColor(0x18, 0x38, 0x68)
    card.line.color.rgb = hdr_col; card.line.width = Pt(1)
    # Left accent
    add_rect(slide5, SC_X, sy, Inches(0.06), Inches(1.62), fill_color=hdr_col)
    # Title
    add_textbox(slide5, SC_X + Inches(0.15), sy + Inches(0.1),
                SC_W - Inches(0.2), Inches(0.28), stitle, 12, WHITE, bold=True)
    # Problem
    add_textbox(slide5, SC_X + Inches(0.15), sy + Inches(0.38),
                SC_W - Inches(0.2), Inches(0.2), sproblem, 9,
                RGBColor(0xF4, 0xC4, 0x30), italic=True)
    # Bullets
    for bi, btext in enumerate(sbullets):
        add_textbox(slide5, SC_X + Inches(0.18), sy + Inches(0.62) + bi * Inches(0.28),
                    SC_W - Inches(0.25), Inches(0.26), "→  " + btext, 9, LIGHT_GRAY)

# ── Language pills footer ─────────────────────────────────────────────────────
langs = ["Hindi", "Marathi", "Tamil", "Telugu", "Bengali", "Kannada", "Gujarati", "+ 5 more"]
pill_y = H - Inches(0.42)
px = SC_X
for lang in langs:
    pw = Inches(1.02) if "+" not in lang else Inches(0.95)
    add_rect(slide5, px, pill_y, pw - Inches(0.05), Inches(0.28),
             fill_color=RGBColor(0x12, 0x50, 0x48))
    add_textbox(slide5, px + Inches(0.04), pill_y + Inches(0.03),
                pw - Inches(0.1), Inches(0.22), lang, 8, TEAL, align=PP_ALIGN.CENTER)
    px += pw

add_slide_chrome(slide5, 5, show_wordmark=False)
add_textbox(slide5, Inches(0.2), H - Inches(0.35), Inches(1.5), Inches(0.3),
            "NyayaBot", 9, TEAL, bold=True)


# ═══════════════════════════════════════════════════════════════════════════════
# SLIDE 6 — Impact + Monetisation
# ═══════════════════════════════════════════════════════════════════════════════
slide6 = prs.slides.add_slide(blank_layout)
add_rect(slide6, 0, 0, W, H, fill_color=WHITE)

add_title_with_teal_border(slide6, Inches(0.4), Inches(0.15), Inches(9), Inches(0.55),
                            "Impact & Monetisation", 22, DARK_GRAY)

# 4 metric cards
metrics = [
    ("500M+", "Potential users — unserved Indians with no legal access"),
    ("₹2",    "Cost per conversation vs ₹2,000+ for a lawyer"),
    ("2 min", "Problem description to ready-to-submit document"),
    ("12+",   "Indian languages via Whisper + Claude"),
]
mc_w = Inches(3.0)
mc_h = Inches(1.55)
mc_gap = Inches(0.18)
mc_total = 4 * mc_w + 3 * mc_gap
mc_start = (W - mc_total) / 2

for i, (num, lbl) in enumerate(metrics):
    mx = mc_start + i * (mc_w + mc_gap)
    my = Inches(0.85)
    add_rect(slide6, mx, my, mc_w, mc_h, fill_color=LIGHT_GRAY)
    add_textbox(slide6, mx + Inches(0.1), my + Inches(0.1), mc_w - Inches(0.2), Inches(0.75),
                num, 34, GOLD, bold=True, align=PP_ALIGN.CENTER)
    add_textbox(slide6, mx + Inches(0.1), my + Inches(0.88), mc_w - Inches(0.2), Inches(0.6),
                lbl, 10, DARK_GRAY, align=PP_ALIGN.CENTER)

# Bottom half split
half_y = Inches(2.65)
half_h = H - half_y - Inches(0.7)

# Social Impact
add_rect(slide6, Inches(0.4), half_y, Inches(6.0), half_h, fill_color=LIGHT_TEAL)
add_textbox(slide6, Inches(0.55), half_y + Inches(0.15), Inches(5.7), Inches(0.45),
            "Social Impact", 16, TEAL, bold=True)
impact_bullets = [
    "Replaces ₹50,000 crore in middlemen and illegal legal fees annually",
    "Unlocks access to ₹1.2 lakh crore in unclaimed welfare benefits",
    "Scales legal aid to match India's 1:10,000 lawyer-to-population gap",
]
for j, b in enumerate(impact_bullets):
    add_textbox(slide6, Inches(0.65), half_y + Inches(0.75) + j * Inches(0.72),
                Inches(5.6), Inches(0.6), "•  " + b, 13, DARK_GRAY)

# Monetisation
add_rect(slide6, Inches(6.9), half_y, Inches(6.0), half_h, fill_color=LIGHT_BLUE)
add_textbox(slide6, Inches(7.05), half_y + Inches(0.15), Inches(5.7), Inches(0.45),
            "Monetisation", 16, DEEP_BLUE, bold=True)
mono_bullets = [
    "B2G SaaS — License to state DLSA boards at ₹X/month",
    "Per-conversation API — NGOs, CSC operators pay ₹2–5 per query",
    "WhatsApp Business — Embedded in DigiLocker, MyGov channels",
]
for j, b in enumerate(mono_bullets):
    add_textbox(slide6, Inches(7.05), half_y + Inches(0.75) + j * Inches(0.72),
                Inches(5.8), Inches(0.6), "•  " + b, 13, DARK_GRAY)

# Post-hackathon note
add_textbox(slide6, Inches(0.5), H - Inches(0.65), Inches(12), Inches(0.4),
            "Post-hackathon path: pilot with 1 state DLSA → scale to national NALSA network",
            11, MID_GRAY, italic=True)

add_slide_chrome(slide6, 6)


# ═══════════════════════════════════════════════════════════════════════════════
# SLIDE 7 — Technical Architecture  (3-layer swim-lane + right spec panel)
# ═══════════════════════════════════════════════════════════════════════════════
slide7 = prs.slides.add_slide(blank_layout)
add_rect(slide7, 0, 0, W, H, fill_color=WHITE)

# ── Header ─────────────────────────────────────────────────────────────────────
add_rect(slide7, 0, 0, W, Inches(0.72), fill_color=DEEP_BLUE)
add_title_with_teal_border(slide7, Inches(0.2), Inches(0.1), Inches(9), Inches(0.52),
                            "System Architecture — How NyayaBot Is Built", 19, WHITE)
add_textbox(slide7, Inches(10.0), Inches(0.16), Inches(3.1), Inches(0.38),
            "MVP stack · production-ready", 9, LIGHT_GRAY, italic=True, align=PP_ALIGN.RIGHT)

# ── Layout constants ────────────────────────────────────────────────────────────
DIAG_L = Inches(0.28)
DIAG_W = Inches(9.2)
SPEC_X = Inches(9.7)
SPEC_W = W - SPEC_X - Inches(0.2)
LANE_T  = [Inches(0.82), Inches(2.72), Inches(4.62)]
LANE_H  = Inches(1.72)
LANE_GAP = Inches(0.18)

# ── Swim-lane backgrounds + labels ─────────────────────────────────────────────
lane_defs = [
    (RGBColor(0xE8, 0xED, 0xF5), "INPUT LAYER",        "User interaction & ingestion"),
    (RGBColor(0xE1, 0xF5, 0xEE), "INTELLIGENCE LAYER", "AI processing & reasoning"),
    (RGBColor(0xF4, 0xF6, 0xF9), "DATA LAYER",         "External APIs & persistence"),
]
for li, (bg, lane_lbl, lane_sub) in enumerate(lane_defs):
    add_rect(slide7, DIAG_L, LANE_T[li], DIAG_W, LANE_H, fill_color=bg)
    # Left label strip
    add_rect(slide7, DIAG_L, LANE_T[li], Inches(0.22), LANE_H,
             fill_color=DEEP_BLUE if li == 0 else (TEAL if li == 1 else MID_GRAY))
    add_textbox(slide7, DIAG_L + Inches(0.26), LANE_T[li] + Inches(0.12),
                Inches(1.1), Inches(0.25), lane_lbl, 8, DEEP_BLUE, bold=True)
    add_textbox(slide7, DIAG_L + Inches(0.26), LANE_T[li] + Inches(0.38),
                Inches(1.1), Inches(0.2), lane_sub, 7, MID_GRAY, italic=True)

# ── Component boxes ─────────────────────────────────────────────────────────────
# Each: (lane_index, col_position 0–1, width_fraction, fill, title, tech, detail, latency)
COMP_H = Inches(1.2)

def comp_box(slide, lane_i, x_abs, cw, fill, title, tech_line, detail, latency_str):
    cy = LANE_T[lane_i] + (LANE_H - COMP_H) / 2
    box = slide.shapes.add_shape(1, x_abs, cy, cw, COMP_H)
    box.fill.solid(); box.fill.fore_color.rgb = fill
    tc = WHITE if fill in (DEEP_BLUE, TEAL, RGBColor(0x5C,0x35,0xA0)) else DARK_GRAY
    box.line.color.rgb = RGBColor(0xBB,0xBB,0xBB); box.line.width = Pt(0.5)
    add_textbox(slide, x_abs+Inches(0.1), cy+Inches(0.08), cw-Inches(0.14), Inches(0.28),
                title, 11, tc, bold=True)
    add_textbox(slide, x_abs+Inches(0.1), cy+Inches(0.36), cw-Inches(0.14), Inches(0.2),
                tech_line, 8, tc if fill in (DEEP_BLUE,TEAL) else TEAL, italic=True)
    add_textbox(slide, x_abs+Inches(0.1), cy+Inches(0.58), cw-Inches(0.14), Inches(0.35),
                detail, 8.5, tc if fill in (DEEP_BLUE,TEAL) else DARK_GRAY)
    if latency_str:
        add_rect(slide, x_abs+cw-Inches(0.82), cy+Inches(0.04),
                 Inches(0.76), Inches(0.22), fill_color=GOLD)
        add_textbox(slide, x_abs+cw-Inches(0.8), cy+Inches(0.05),
                    Inches(0.74), Inches(0.18), latency_str, 7.5, DARK_GRAY,
                    bold=True, align=PP_ALIGN.CENTER)

# LAYER 0 — INPUT
SL = DIAG_L + Inches(1.45)
BW0 = Inches(2.3)
GAP0 = Inches(0.22)
comp_box(slide7, 0, SL,             BW0, DEEP_BLUE,
         "WhatsApp User", "Twilio Webhook  ·  webhook.site",
         "Voice/text msg arrives at /webhook endpoint", "0–1 s")
comp_box(slide7, 0, SL+BW0+GAP0,   BW0, DEEP_BLUE,
         "Twilio Messaging", "POST /2010-04-01/Messages",
         "Parses From, Body, MediaUrl; routes to Node.js", "< 200 ms")
comp_box(slide7, 0, SL+2*(BW0+GAP0), BW0, RGBColor(0x1A,0x5C,0x9E),
         "Whisper STT", "openai.audio.transcriptions.create",
         "Audio → text; lang detection; returns JSON", "1.5–3 s")

# LAYER 1 — INTELLIGENCE
BW1 = Inches(2.1)
GAP1 = Inches(0.22)
# Claude is centre + wider
CLAUDE_W = Inches(2.8)
CLAUDE_X = DIAG_L + Inches(1.45) + BW1 + GAP1
comp_box(slide7, 1, DIAG_L+Inches(1.45), BW1, TEAL,
         "Intent Classifier", "Claude claude-haiku-4-5",
         "Classifies: FIR / Labour / Scheme / Housing / RTI", "~2 s")
comp_box(slide7, 1, CLAUDE_X, CLAUDE_W, DEEP_BLUE,
         "Core Reasoning Engine", "Claude claude-sonnet-4-6  ·  tools enabled",
         "Legal reasoning → tool calls → document generation", "4–8 s")
comp_box(slide7, 1, CLAUDE_X+CLAUDE_W+GAP1, BW1, TEAL,
         "Response Formatter", "Node.js  ·  jsPDF  ·  docx",
         "Formats text + PDF; sends via Twilio reply", "~1 s")

# LAYER 2 — DATA
BW2 = Inches(1.52)
GAP2 = Inches(0.16)
data_nodes = [
    ("MyScheme API", "api.myscheme.gov.in", "Scheme eligibility + state filters"),
    ("eCourts API",  "services.ecourts.gov.in", "Case status, court dates, cause lists"),
    ("Google Maps",  "maps.googleapis.com", "Nearest office · distance · directions"),
    ("EPFO Portal",  "epfindia.gov.in/site_en", "PF balance, ECR, grievance status"),
    ("Supabase DB",  "PostgreSQL  ·  RLS enabled", "User sessions, documents, audit log"),
]
for di, (dn, dt, dd) in enumerate(data_nodes):
    comp_box(slide7, 2, DIAG_L+Inches(1.45)+di*(BW2+GAP2), BW2,
             RGBColor(0xF4,0xF6,0xF9), dn, dt, dd, "")

# ── Arrows between layers ─────────────────────────────────────────────────────
for arrow_x in [Inches(4.2), Inches(6.55)]:
    add_rect(slide7, arrow_x, LANE_T[0]+LANE_H, Inches(0.05), LANE_GAP, fill_color=MID_GRAY)
    add_rect(slide7, arrow_x, LANE_T[1]+LANE_H, Inches(0.05), LANE_GAP, fill_color=MID_GRAY)
add_rect(slide7, DIAG_L+Inches(1.45), LANE_T[1]+LANE_H,
         DIAG_W-Inches(1.65), Inches(0.04), fill_color=RGBColor(0xCC,0xCC,0xCC))

# ── Right spec panel ───────────────────────────────────────────────────────────
add_rect(slide7, SPEC_X, Inches(0.82), SPEC_W, H - Inches(1.2),
         fill_color=DEEP_BLUE)

spec_sections = [
    ("DEPLOYMENT",  ["Runtime: Node.js 20 + TypeScript", "Host: Railway / Render (free tier MVP)",
                     "DB: Supabase (Postgres + Storage)", "Env: .env secrets, no hardcoded keys"]),
    ("COST / CONV", ["Whisper: ~₹0.25 per 60-sec audio", "Claude Sonnet: ~₹1.20 per call",
                     "Twilio WA: ~₹0.15 per message", "Total: ₹1.60–2.00 per full query"]),
    ("KEY DECISIONS", ["Stateless per-query: no auth needed", "Tool-use for all external API calls",
                       "PDF via jsPDF — no server storage", "Hindi-first prompts in system context"]),
]
sy = Inches(0.92)
for sec_title, sec_items in spec_sections:
    add_rect(slide7, SPEC_X, sy, SPEC_W, Inches(0.24), fill_color=TEAL)
    add_textbox(slide7, SPEC_X+Inches(0.1), sy+Inches(0.03),
                SPEC_W-Inches(0.12), Inches(0.2), sec_title, 8, WHITE, bold=True)
    sy += Inches(0.26)
    for item in sec_items:
        add_textbox(slide7, SPEC_X+Inches(0.12), sy,
                    SPEC_W-Inches(0.16), Inches(0.25), "· " + item, 8, LIGHT_GRAY)
        sy += Inches(0.26)
    sy += Inches(0.1)

# ── Bottom tech-badge strip ────────────────────────────────────────────────────
strip_y = H - Inches(0.58)
add_rect(slide7, 0, strip_y, W, Inches(0.58), fill_color=RGBColor(0xE8, 0xED, 0xF5))
badges = [
    ("Claude Sonnet 4.6", DEEP_BLUE),
    ("Whisper v3", DEEP_BLUE),
    ("Twilio WA API", TEAL),
    ("Node.js 20", RGBColor(0x21,0x7A,0x3C)),
    ("Supabase", RGBColor(0x1C,0x9E,0x6A)),
    ("Google Maps", RGBColor(0x41,0x85,0xF4)),
    ("jsPDF 2.x", MID_GRAY),
    ("Railway.app", RGBColor(0x6B,0x21,0xA8)),
]
bx = Inches(0.3)
for blbl, bcol in badges:
    bw_badge = Inches(1.42)
    add_rect(slide7, bx, strip_y+Inches(0.14), bw_badge, Inches(0.3), fill_color=bcol)
    add_textbox(slide7, bx+Inches(0.06), strip_y+Inches(0.17),
                bw_badge-Inches(0.1), Inches(0.24), blbl, 8, WHITE,
                bold=True, align=PP_ALIGN.CENTER)
    bx += bw_badge + Inches(0.12)

add_slide_chrome(slide7, 7)


# ═══════════════════════════════════════════════════════════════════════════════
# SLIDE 8 — Closing / Hero
# ═══════════════════════════════════════════════════════════════════════════════
slide8 = prs.slides.add_slide(blank_layout)
add_rect(slide8, 0, 0, W, H, fill_color=DEEP_BLUE)

# Centered quote
quote = (
    '"India spends ₹0.75 per person on legal aid.\n'
    'NyayaBot costs ₹2 per conversation —\n'
    'and gives every Indian a lawyer in their pocket."'
)
q_box = slide8.shapes.add_textbox(Inches(1.5), Inches(1.3), Inches(10.3), Inches(2.8))
qtf = q_box.text_frame
qtf.word_wrap = True
qp = qtf.paragraphs[0]
qp.alignment = PP_ALIGN.CENTER
qrun = qp.add_run()
qrun.text = quote
qrun.font.name = "Montserrat"
qrun.font.size = Pt(28)
qrun.font.color.rgb = WHITE
qrun.font.bold = True

# Gold rule
add_rect(slide8, Inches(3.5), Inches(4.35), Inches(6.3), Inches(0.06), fill_color=GOLD)

# Tagline
add_textbox(slide8, Inches(0.5), Inches(4.6), Inches(12.3), Inches(0.7),
            "NyayaBot — Justice, Finally Accessible",
            22, TEAL, bold=True, align=PP_ALIGN.CENTER)

# Bottom strip
add_rect(slide8, 0, H - Inches(0.65), W, Inches(0.65),
         fill_color=RGBColor(0x0F, 0x28, 0x4F))
add_textbox(slide8, Inches(0.5), H - Inches(0.55), Inches(9), Inches(0.42),
            "Team Name  ·  bhavya.tejasvi@influencer.in  ·  github.com/nyayabot",
            11, LIGHT_GRAY)

# Small closing graphic: scales icon in chat bubble (geometric)
# Outer chat bubble shape
bubble_x, bubble_y = Inches(10.5), Inches(4.5)
bubble_w, bubble_h = Inches(2.3), Inches(1.8)
bub = slide8.shapes.add_shape(1, bubble_x, bubble_y, bubble_w, bubble_h)
bub.fill.solid()
bub.fill.fore_color.rgb = RGBColor(0x22, 0x4D, 0x85)
bub.line.color.rgb = TEAL
bub.line.width = Pt(1.5)
# Scales of justice (text emoji as placeholder)
add_textbox(slide8, bubble_x + Inches(0.6), bubble_y + Inches(0.35),
            Inches(1.1), Inches(0.9), "⚖", 36, TEAL, align=PP_ALIGN.CENTER)

add_slide_chrome(slide8, 8, show_wordmark=False)
add_textbox(slide8, Inches(0.2), H - Inches(0.35), Inches(1.5), Inches(0.3),
            "NyayaBot", 9, TEAL, bold=True)


# ── Save ──────────────────────────────────────────────────────────────────────
output_path = r"c:\Users\Dell\Desktop\influencer.in\Phase 2 campaign analysis\NyayaBot_Pitch_Deck_v4.pptx"
prs.save(output_path)
print(f"Saved: {output_path}")
