from __future__ import annotations

import math
import subprocess
from pathlib import Path

import imageio_ffmpeg
from PIL import Image, ImageDraw, ImageFilter, ImageFont


ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT / "fsrm-social-ad.mp4"
WIDTH, HEIGHT, FPS, DURATION = 1080, 1920, 30, 20
BG = (19, 14, 27)
CREAM = (246, 238, 221)
MUTED = (179, 169, 192)
ACCENT = (244, 174, 63)
PLUM = (44, 31, 59)
SAGE = (166, 210, 174)
LINE = (255, 255, 255, 34)

FONT_DIR = Path(__file__).resolve().parents[1] / "public" / "fonts"


def font(size: int, weight: str = "regular") -> ImageFont.FreeTypeFont:
    path = {
        "regular": FONT_DIR / "ptsans-400.woff2",
        "medium": FONT_DIR / "spacegrotesk-500.woff2",
        "bold": FONT_DIR / "spacegrotesk-700.woff2",
    }[weight]
    return ImageFont.truetype(str(path), size)


def make_background() -> Image.Image:
    base = Image.new("RGB", (WIDTH, HEIGHT), BG)
    glow = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    draw = ImageDraw.Draw(glow)
    draw.ellipse((-380, 90, 520, 980), fill=(113, 70, 145, 78))
    draw.ellipse((650, 170, 1420, 1010), fill=(244, 174, 63, 54))
    draw.ellipse((150, 1120, 1030, 2080), fill=(64, 117, 91, 48))
    glow = glow.filter(ImageFilter.GaussianBlur(125))
    return Image.alpha_composite(base.convert("RGBA"), glow)


BACKGROUND = make_background()


def rounded(draw: ImageDraw.ImageDraw, box, radius: int, fill, outline=None, width=1):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def text_center(draw, xy, text, use_font, fill, spacing=8):
    draw.multiline_text(xy, text, font=use_font, fill=fill, anchor="mm", align="center", spacing=spacing)


def ball(draw: ImageDraw.ImageDraw, cx: int, cy: int, radius: int):
    draw.ellipse((cx - radius, cy - radius, cx + radius, cy + radius), fill=CREAM)
    points = []
    for i in range(5):
        angle = -math.pi / 2 + i * (2 * math.pi / 5)
        points.append((cx + math.cos(angle) * radius * 0.39, cy + math.sin(angle) * radius * 0.39))
    draw.polygon(points, fill=ACCENT)
    for x, y in points:
        draw.line((cx, cy, int(x), int(y)), fill=BG, width=max(2, radius // 17))
    draw.ellipse((cx - radius, cy - radius, cx + radius, cy + radius), outline=(255, 255, 255, 125), width=3)


def brand(draw: ImageDraw.ImageDraw, scene: int, progress: float):
    ball(draw, 86, 94, 30)
    draw.text((137, 67), "FSRM", font=font(36, "bold"), fill=CREAM)
    draw.text((139, 111), "FOOTBALL SCORE RESULT MAKER", font=font(16, "medium"), fill=MUTED)
    rounded(draw, (888, 68, 1000, 122), 26, (255, 255, 255, 19), outline=LINE)
    draw.text((944, 95), f"0{scene + 1} / 05", font=font(16, "bold"), fill=CREAM, anchor="mm")
    rounded(draw, (72, 1790, 1008, 1798), 4, (255, 255, 255, 30))
    rounded(draw, (72, 1790, 72 + int(936 * progress), 1798), 4, ACCENT)


def label(draw, y: int, index: str, title: str, subtitle: str):
    draw.text((86, y), index, font=font(22, "bold"), fill=ACCENT)
    draw.text((86, y + 48), title, font=font(55, "bold"), fill=CREAM)
    draw.text((86, y + 122), subtitle, font=font(28), fill=MUTED)


def phone_shell(draw, top: int, bottom: int):
    rounded(draw, (115, top, 965, bottom), 52, (28, 22, 38, 245), outline=(255, 255, 255, 55), width=3)
    rounded(draw, (460, top + 18, 620, top + 29), 6, (255, 255, 255, 80))


def draw_link_scene(draw, enter: float):
    label(draw, 300, "01", "Start with a match", "Paste a link from your match page.")
    y = 560 + int((1 - enter) * 55)
    phone_shell(draw, y, 1435)
    rounded(draw, (160, y + 100, 920, y + 185), 22, (255, 255, 255, 17), outline=LINE)
    draw.text((202, y + 142), "Pick the match", font=font(28, "bold"), fill=CREAM, anchor="lm")
    rounded(draw, (160, y + 245, 920, y + 365), 20, (12, 8, 18, 210), outline=(255, 255, 255, 38))
    draw.text((198, y + 305), "sofascore.com / match / ...", font=font(24), fill=MUTED, anchor="lm")
    rounded(draw, (160, y + 400, 920, y + 492), 20, ACCENT)
    text_center(draw, (540, y + 446), "CREATE DESIGN", font(25, "bold"), (34, 23, 15))
    draw.text((190, y + 580), "Works with", font=font(20, "medium"), fill=MUTED)
    for i, name in enumerate(("SofaScore", "FotMob", "LiveScore")):
        x = 160 + i * 250
        rounded(draw, (x, y + 625, x + 224, y + 690), 25, (255, 255, 255, 16), outline=LINE)
        draw.text((x + 112, y + 658), name, font=font(19, "medium"), fill=CREAM, anchor="mm")
    draw.text((540, 1510), "One link gets your match ready.", font=font(28, "medium"), fill=CREAM, anchor="mm")


def mini_design(draw, x: int, y: int, name: str, variant: int, selected: bool):
    w, h = 228, 315
    panel = (28, 22, 38, 245)
    rounded(draw, (x, y, x + w, y + h), 28, panel, outline=ACCENT if selected else LINE, width=3 if selected else 2)
    colors = [(48, 34, 63), (17, 26, 34), (31, 54, 43)]
    rounded(draw, (x + 18, y + 18, x + w - 18, y + h - 78), 19, colors[variant])
    draw.ellipse((x + 70, y + 49, x + 158, y + 136), fill=(255, 255, 255, 14))
    if variant == 1:
        draw.polygon([(x + 18, y + 172), (x + w - 18, y + 128), (x + w - 18, y + 236), (x + 18, y + 268)], fill=(110, 67, 144))
    elif variant == 2:
        draw.line((x + 32, y + 210, x + w - 32, y + 210), fill=(166, 210, 174, 180), width=3)
        for dx in (66, 162):
            draw.ellipse((x + dx - 26, y + 176, x + dx + 26, y + 228), outline=SAGE, width=3)
    draw.text((x + w // 2, y + 198), "2  -  1", font=font(32, "bold"), fill=CREAM, anchor="mm")
    draw.text((x + w // 2, y + h - 46), name, font=font(22, "bold"), fill=CREAM, anchor="mm")
    if selected:
        rounded(draw, (x + w - 50, y + 12, x + w - 12, y + 50), 19, ACCENT)
        draw.line((x + w - 40, y + 31, x + w - 33, y + 38, x + w - 21, y + 24), fill=(34, 23, 15), width=3)


def draw_design_scene(draw, enter: float, elapsed: float):
    label(draw, 300, "02", "Choose your look", "Browse styles. Switch with one tap.")
    y = 545 + int((1 - enter) * 50)
    selected = elapsed > 1.8
    mini_design(draw, 126, y, "Classic", 0, False)
    mini_design(draw, 426, y, "Derby", 1, selected)
    mini_design(draw, 726, y, "Pitchside", 2, False)
    rounded(draw, (145, y + 360, 935, y + 525), 26, (255, 255, 255, 14), outline=LINE)
    draw.text((188, y + 400), "DERBY" if selected else "CLASSIC", font=font(17, "bold"), fill=MUTED)
    description = "Bring the rivalry to life." if selected else "A clean look for every fixture."
    draw.text((188, y + 449), description, font=font(27, "medium"), fill=CREAM)
    rounded(draw, (188, y + 495, 891, y + 507), 6, (255, 255, 255, 24))
    rounded(draw, (188, y + 495, 188 + int(703 * min(elapsed / 1.8, 1)), y + 507), 6, ACCENT)
    draw.text((540, 1510), "Find the one that feels like yours.", font=font(28, "medium"), fill=CREAM, anchor="mm")


def draw_result_card(draw, x: int, y: int, width: int, height: int, compact: bool = False):
    rounded(draw, (x, y, x + width, y + height), 32, (17, 30, 29), outline=(255, 255, 255, 55), width=2)
    field_bottom = y + int(height * 0.56)
    draw.rounded_rectangle((x + 28, y + 38, x + width - 28, field_bottom - 10), radius=18, outline=(166, 210, 174, 76), width=2)
    draw.line((x + 28, y + height * 0.32, x + width - 28, y + height * 0.32), fill=(166, 210, 174, 62), width=2)
    circle_radius = int(height * 0.16)
    center_x, center_y = x + width // 2, y + int(height * 0.32)
    draw.ellipse((center_x - circle_radius, center_y - circle_radius, center_x + circle_radius, center_y + circle_radius), outline=(166, 210, 174, 76), width=2)
    draw.ellipse((center_x - 5, center_y - 5, center_x + 5, center_y + 5), fill=(166, 210, 174, 100))
    accent_h = y + int(height * 0.56)
    rounded(draw, (x + 20, accent_h, x + width - 20, y + height - 23), 25, (9, 13, 16, 215))
    title_size = 18 if compact else 22
    score_size = 50 if compact else 66
    small_size = 14 if compact else 18
    draw.text((x + width // 2, y + 30), "SAMPLE MATCH  ·  FULL TIME", font=font(small_size, "bold"), fill=ACCENT, anchor="mm")
    row_y = y + int(height * 0.73)
    left_cx, right_cx = x + int(width * 0.22), x + int(width * 0.78)
    badge = 30 if compact else 42
    for cx, color in ((left_cx, (96, 72, 136)), (right_cx, (65, 110, 78))):
        draw.ellipse((cx - badge, row_y - badge, cx + badge, row_y + badge), fill=color, outline=(255, 255, 255, 130), width=2)
    draw.text((left_cx, row_y), "N", font=font(24 if compact else 30, "bold"), fill=CREAM, anchor="mm")
    draw.text((right_cx, row_y), "R", font=font(24 if compact else 30, "bold"), fill=CREAM, anchor="mm")
    draw.text((x + width // 2, row_y), "2  -  1", font=font(score_size, "bold"), fill=CREAM, anchor="mm")
    draw.text((left_cx, row_y + badge + 19), "NORTHSIDE", font=font(title_size, "bold"), fill=CREAM, anchor="mm")
    draw.text((right_cx, row_y + badge + 19), "RIVERSIDE", font=font(title_size, "bold"), fill=CREAM, anchor="mm")


def draw_customize_scene(draw, enter: float, elapsed: float):
    label(draw, 300, "03", "Make it yours", "Shape the details. Keep it simple.")
    y = 540 + int((1 - enter) * 50)
    draw_result_card(draw, 155, y, 770, 640)
    rounded(draw, (155, y + 690, 925, y + 860), 28, (255, 255, 255, 15), outline=LINE)
    draw.text((197, y + 730), "Your colours", font=font(24, "bold"), fill=CREAM)
    for i, color in enumerate((ACCENT, (169, 154, 255), SAGE, (255, 143, 163))):
        cx = 218 + i * 82
        draw.ellipse((cx - 19, y + 786 - 19, cx + 19, y + 786 + 19), fill=color)
        if i == 0:
            draw.ellipse((cx - 25, y + 786 - 25, cx + 25, y + 786 + 25), outline=CREAM, width=2)
    rounded(draw, (600, y + 775, 875, y + 794), 9, (255, 255, 255, 40))
    knob_x = 600 + int(235 * min(elapsed / 1.4, 1))
    draw.ellipse((knob_x - 17, y + 765, knob_x + 17, y + 803), fill=ACCENT)
    draw.text((540, 1510), "Personalized and ready to share.", font=font(28, "medium"), fill=CREAM, anchor="mm")


def draw_export_scene(draw, enter: float, elapsed: float):
    label(draw, 300, "04", "Download & share", "A crisp PNG, ready for matchday.")
    y = 565 + int((1 - enter) * 45)
    draw_result_card(draw, 190, y, 700, 725)
    rounded(draw, (185, y + 785, 895, y + 895), 28, ACCENT)
    draw.ellipse((235, y + 814, 286, y + 865), outline=(34, 23, 15), width=4)
    draw.line((260, y + 839, 260, y + 823), fill=(34, 23, 15), width=4)
    draw.line((260, y + 839, 272, y + 839), fill=(34, 23, 15), width=4)
    draw.text((330, y + 840), "DOWNLOAD PNG", font=font(26, "bold"), fill=(34, 23, 15), anchor="lm")
    if elapsed <= 2.7:
        draw.text((540, 1570), "Your matchday graphic is done.", font=font(30, "medium"), fill=CREAM, anchor="mm")


def scene_index(t: float) -> int:
    return min(int(t // 4), 4)


def draw_frame(t: float) -> Image.Image:
    frame = BACKGROUND.convert("RGB")
    draw = ImageDraw.Draw(frame, "RGBA")
    scene = scene_index(t)
    local = t - scene * 4
    enter = min(1.0, max(0.0, local / 0.42))
    brand(draw, scene, min(1.0, t / DURATION))

    if scene == 0:
        ball(draw, 540, 500 - int(math.sin(t * 2.2) * 18), 118)
        text_center(draw, (540, 830), "MATCHDAY\nMADE YOURS.", font(92, "bold"), CREAM, spacing=4)
        text_center(draw, (540, 1085), "Your match. Your look.\nReady to share.", font(37, "medium"), MUTED, spacing=14)
        rounded(draw, (278, 1270, 802, 1350), 40, ACCENT)
        text_center(draw, (540, 1310), "MEET FSRM", font(24, "bold"), (34, 23, 15))
    elif scene == 1:
        draw_link_scene(draw, enter)
    elif scene == 2:
        draw_design_scene(draw, enter, local)
    elif scene == 3:
        draw_customize_scene(draw, enter, local)
    else:
        if local > 2.7:
            rounded(draw, (75, 330, 1005, 1510), 55, (19, 14, 27), outline=(255, 255, 255, 60), width=2)
            ball(draw, 540, 565, 66)
            text_center(draw, (540, 785), "PICK THE MATCH.\nPICK THE LOOK.\nSHARE THE RESULT.", font(55, "bold"), CREAM, spacing=10)
            text_center(draw, (540, 1020), "Create your next matchday post with FSRM.", font(29, "medium"), MUTED)
            rounded(draw, (270, 1130, 810, 1220), 45, ACCENT)
            text_center(draw, (540, 1175), "OPEN FSRM", font(26, "bold"), (34, 23, 15))
        else:
            draw_export_scene(draw, enter, local)
    return frame


def main():
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    executable = imageio_ffmpeg.get_ffmpeg_exe()
    command = [
        executable, "-y", "-loglevel", "error",
        "-f", "rawvideo", "-pix_fmt", "rgb24",
        "-s:v", f"{WIDTH}x{HEIGHT}", "-r", str(FPS), "-i", "-",
        "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "20",
        "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(OUTPUT),
    ]
    process = subprocess.Popen(command, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    try:
        for frame_number in range(FPS * DURATION):
            frame = draw_frame(frame_number / FPS)
            process.stdin.write(frame.tobytes())
        process.stdin.close()
        error = process.stderr.read().decode("utf-8", errors="replace")
        status = process.wait()
        if status:
            raise RuntimeError(f"ffmpeg exited with {status}: {error}")
    except Exception:
        if process.poll() is None:
            process.kill()
        raise
    if not OUTPUT.is_file() or OUTPUT.stat().st_size == 0:
        raise RuntimeError("The encoder completed without producing a video file.")
    print(f"Created {OUTPUT} ({OUTPUT.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
