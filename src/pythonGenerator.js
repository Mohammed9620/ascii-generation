import { ASPECT, DEFAULT_FPS } from './prng.js';
import { SIZE_PRESETS, COLOR_THEMES, CHARSETS } from './panel.js';

function pyStr(str) {
  return JSON.stringify(String(str));
}

function pyPalette(palette) {
  return `(${palette.map((rgb) => `(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`).join(', ')})`;
}

const SCENE_SNIPPETS = {
  fish: `
FISH_FRAMES = [
    [
        "        _____      ",
        "  \\\\\\\\  /     \\\\__    ",
        "   \\\\\\\\/  ___   o\\\\   ",
        "   //\\\\  ~~~    /   ",
        "  //  \\\\_____/      ",
    ],
    [
        "        _____      ",
        "   \\\\  /     \\\\__    ",
        "   =\\\\/  ___   o\\\\   ",
        "   =/\\\\  ~~~    /   ",
        "   /  \\\\_____/      ",
    ],
    [
        "        _____      ",
        "  /|  /     \\\\__    ",
        "  >|\\\\/  ___   o\\\\   ",
        "  >|/\\\\  ~~~    /   ",
        "  \\\\|  \\\\_____/      ",
    ],
    [
        "        _____      ",
        "   \\\\  /     \\\\__    ",
        "   =\\\\/  ___   o\\\\   ",
        "   =/\\\\  ~~~    /   ",
        "   /  \\\\_____/      ",
    ],
]


def render(t: float, dt: float, cols: int, rows: int, state: dict) -> None:
    buf = state["buf"]
    buf.clear()

    if not state.get("init") or state.get("init_cols") != cols or state.get("init_rows") != rows:
        rng = Mulberry32(state["seed"])
        state["init"] = True
        state["init_cols"] = cols
        state["init_rows"] = rows
        state["bubbles"] = [
            {
                "x": rng.next() * cols,
                "y": rng.next() * rows,
                "vy": 2.2 + rng.next() * 3.0,
                "wobble": rng.next() * math.pi * 2.0,
                "big": rng.next() > 0.55,
            }
            for _ in range(10)
        ]
        state["fish_y"] = rows * 0.5

    direction = -1 if state["direction"] == "left" else 1
    eff_t = t * state["speed"]

    for r in range(2, rows - 1, 5):
        for c in range(cols):
            wave = math.sin(c * 0.19 - eff_t * 1.6 * direction + r * 0.9)
            if wave > 0.86:
                buf.put(c, r, "~" if wave > 0.94 else "-", 0)

    span = cols + 22
    base_x = ((eff_t * 11.0 * direction + cols * 0.45) % span) - 11.0
    target_y = rows * 0.5 + math.sin(eff_t * 2.1) * (rows * 0.16)
    blend = min(1.0, dt * 6.0 + (1.0 if t == 0.0 else 0.0))
    state["fish_y"] = state["fish_y"] + (target_y - state["fish_y"]) * blend

    frame_idx = math.floor(eff_t * 7.0) % len(FISH_FRAMES)
    mouth_x = base_x + (9.0 if direction == 1 else -9.0)

    for b in state["bubbles"]:
        by = (b["y"] - eff_t * b["vy"]) % rows
        bx = (b["x"] + math.sin(eff_t * 2.2 + b["wobble"]) * 1.3) % cols
        ch = ("O" if by < rows * 0.35 else "o") if b["big"] else "."
        buf.put(bx, by, ch, 3 if b["big"] else 1)

    trail_phase = (eff_t * 1.8) % 1.0
    buf.put(mouth_x + direction * 1.5, state["fish_y"] - 1.0 - trail_phase * 5.0, "o" if trail_phase < 0.5 else "O", 3)
    buf.draw_sprite(FISH_FRAMES[frame_idx], base_x, state["fish_y"], 2, direction == -1, "o")
`,

  candle: `
def render(t: float, dt: float, cols: int, rows: int, state: dict) -> None:
    buf = state["buf"]
    buf.clear()

    if not state.get("init") or state.get("init_cols") != cols or state.get("init_rows") != rows:
        rng = Mulberry32(state["seed"])
        state["init"] = True
        state["init_cols"] = cols
        state["init_rows"] = rows
        state["flicker_seeds"] = [rng.next() * math.pi * 2.0 for _ in range(12)]
        state["manual_out"] = False
        state["wind"] = 0.0

    eff_t = t * state["speed"]
    cycle = eff_t % 18.0
    cx = math.floor(cols * 0.5)
    base_y = rows - 2

    auto_out = 14.5 <= cycle < 17.0
    is_lit = (not state["manual_out"]) and (not auto_out)
    melt_progress = (cycle / 14.5) if cycle < 14.5 else (1.0 if cycle < 17.0 else 1.0 - (cycle - 17.0))

    max_wax_h = max(4, math.floor(rows * 0.44))
    min_wax_h = max(2, math.floor(rows * 0.16))
    wax_h = max(2, math.floor(max_wax_h - melt_progress * (max_wax_h - min_wax_h) + 0.5))
    wax_w = max(6, min(10, math.floor(cols * 0.14)))
    half_w = math.floor(wax_w / 2.0)
    wax_top = base_y - wax_h

    for dx in range(-half_w - 3, half_w + 4):
        buf.put(cx + dx, base_y, "'" if abs(dx) == half_w + 3 else "=", 0)

    for y in range(wax_top, base_y):
        is_top = y == wax_top
        for dx in range(-half_w, half_w + 1):
            ch = " "
            tone = 1
            if dx == -half_w or dx == half_w:
                ch = "|"
                tone = 1
            elif is_top:
                ch = "_"
                tone = 2
            elif dx == -half_w + 1 and (y - wax_top) <= 1 + math.floor(melt_progress * 3.0):
                ch = ":"
                tone = 2
            elif dx == half_w - 1 and (y - wax_top) <= math.floor(melt_progress * 2.5):
                ch = "."
                tone = 2
            else:
                ch = "~" if y == wax_top + 1 else " "
                tone = 0
            if ch != " ":
                buf.put(cx + dx, y, ch, tone)

    wick_y = wax_top - 1
    buf.put(cx, wick_y, "|", 2 if is_lit else 0)

    if is_lit:
        flame_h = max(4, min(7, math.floor(rows * 0.28)))
        f_sway = (
            math.sin(eff_t * 7.5 + state["flicker_seeds"][0]) * 0.55
            + math.sin(eff_t * 13.2 + state["flicker_seeds"][1]) * 0.28
            + state["wind"]
        )
        for fy in range(flame_h):
            norm_h = fy / (flame_h - 1)
            half_span = max(0, math.floor((1.0 - abs(norm_h - 0.35) * 1.45) * 2.6 + 0.5))
            offset_x = f_sway * norm_h * norm_h
            py = wick_y - 1 - fy
            for dx in range(-half_span, half_span + 1):
                px = math.floor(cx + offset_x + dx + 0.5)
                if fy == flame_h - 1:
                    ch = "^" if norm_h > 0.85 else "."
                    tone = 1
                elif abs(dx) == 0 and fy <= 2:
                    ch = "@" if fy == 0 else "#"
                    tone = 3
                elif abs(dx) <= 1 and fy <= 3:
                    ch = ramp_char(state["charset"], 0.72 - fy * 0.08)
                    tone = 2
                else:
                    ch = "+" if math.sin(eff_t * 11.0 + fy + dx) > 0 else ":"
                    tone = 1
                buf.put(px, py, ch, tone)

        spark_y = wick_y - flame_h - 1 - math.floor((eff_t * 3.2) % 3.0)
        spark_x = cx + math.floor(f_sway * 1.4 + math.sin(eff_t * 6.0) + 0.5)
        buf.put(spark_x, spark_y, ".", 1)
    else:
        for s in range(1, 7):
            sy = wick_y - s - math.floor((eff_t * 2.6) % 1.5)
            sx = cx + math.floor(math.sin(eff_t * 3.5 + s * 0.8) * (0.8 + s * 0.35) + state["wind"] * s * 0.25 + 0.5)
            ch = "~" if s < 3 else ("s" if s < 5 else ".")
            buf.put(sx, sy, ch, 0)
`,

  butterfly: `
BUTTERFLY_FRAMES = [
    [
        "  .---.   .---.  ",
        " /  o  \\\\ /  o  \\\\ ",
        "|   *   Y   *   |",
        " \\\\  .  / \\\\  .  / ",
        "  \`---'   \`---'  ",
    ],
    [
        "    .--. .--.    ",
        "   / o  Y  o \\\\   ",
        "  |  *  |  *  |  ",
        "   \\\\ .  |  . /   ",
        "    \`--' \`--'    ",
    ],
    [
        "      .   .      ",
        "     /|\\\\ /|\\\\     ",
        "     || Y ||     ",
        "     \\\\| | |/     ",
        "      '   '      ",
    ],
    [
        "    .--. .--.    ",
        "   / o  Y  o \\\\   ",
        "  |  *  |  *  |  ",
        "   \\\\ .  |  . /   ",
        "    \`--' \`--'    ",
    ],
]


def render(t: float, dt: float, cols: int, rows: int, state: dict) -> None:
    buf = state["buf"]
    buf.clear()

    if not state.get("init") or state.get("init_cols") != cols or state.get("init_rows") != rows:
        rng = Mulberry32(state["seed"])
        state["init"] = True
        state["init_cols"] = cols
        state["init_rows"] = rows
        state["bx"] = cols * 0.5
        state["by"] = rows * 0.5
        state["dust"] = [
            {
                "phase": i * 0.42 + rng.next() * 0.5,
                "ox": (rng.next() - 0.5) * 6.0,
                "oy": (rng.next() - 0.5) * 3.0,
            }
            for i in range(12)
        ]

    eff_t = t * state["speed"]
    tx = cols * 0.5 + math.sin(eff_t * 1.15) * (cols * 0.28)
    ty = rows * 0.5 + math.sin(eff_t * 2.3) * (rows * 0.22)
    follow = 1.0 if t == 0.0 else min(1.0, dt * 4.5)
    state["bx"] += (tx - state["bx"]) * follow
    state["by"] += (ty - state["by"]) * follow

    for i, d in enumerate(state["dust"]):
        age = eff_t - d["phase"] * 0.32
        dx = cols * 0.5 + math.sin(age * 1.15) * (cols * 0.28) + d["ox"]
        dy = rows * 0.5 + math.sin(age * 2.3) * (rows * 0.22) + d["oy"] + math.sin(eff_t * 2.0 + i) * 0.6
        buf.put(dx, dy, "*" if i % 3 == 0 else ".", 1 if i % 2 == 0 else 0)

    frame_idx = math.floor(eff_t * 9.0) % len(BUTTERFLY_FRAMES)
    buf.draw_sprite(BUTTERFLY_FRAMES[frame_idx], state["bx"], state["by"], 2, False, "o*Y")
`,

  eye: `
def render(t: float, dt: float, cols: int, rows: int, state: dict) -> None:
    buf = state["buf"]
    buf.clear()

    if not state.get("init") or state.get("init_cols") != cols or state.get("init_rows") != rows:
        state["init"] = True
        state["init_cols"] = cols
        state["init_rows"] = rows
        state["gaze_x"] = 0.0
        state["gaze_y"] = 0.0

    eff_t = t * state["speed"]
    blink_cycle = eff_t % 3.6
    openness = 1.0
    if blink_cycle > 3.25:
        bp = (blink_cycle - 3.25) / 0.35
        openness = abs(math.cos(bp * math.pi))

    target_gx = math.sin(eff_t * 0.9) * 0.45
    target_gy = math.sin(eff_t * 0.55) * 0.25
    lerp_k = 1.0 if t == 0.0 else min(1.0, dt * 10.0)
    state["gaze_x"] += (target_gx - state["gaze_x"]) * lerp_k
    state["gaze_y"] += (target_gy - state["gaze_y"]) * lerp_k

    cx = cols * 0.5
    cy = rows * 0.5
    rx = max(10.0, cols * 0.34)
    ry = max(4.0, rows * 0.36) * max(0.08, openness)
    iris_r = max(3.0, min(rx * ASPECT * 0.52, rows * 0.26))
    pupil_r = iris_r * 0.44
    iris_cx = cx + state["gaze_x"] * (rx * 0.32)
    iris_cy = cy + state["gaze_y"] * (rows * 0.16)

    for y in range(rows):
        for x in range(cols):
            nx = (x - cx) / rx
            if abs(nx) > 1.04:
                continue
            lid_h = max(0.0, 1.0 - nx * nx) * ry
            dy = y - cy
            abs_dy = abs(dy)
            if abs(abs_dy - lid_h) < 0.72:
                if openness < 0.2:
                    ch = "-"
                elif dy < 0:
                    ch = "/" if nx < -0.35 else ("\\\\" if nx > 0.35 else "-")
                else:
                    ch = "\\\\" if nx < -0.35 else ("/" if nx > 0.35 else "_")
                buf.put(x, y, ch, 2)
                continue
            if abs_dy < lid_h:
                idx = (x - iris_cx) * ASPECT
                idy = y - iris_cy
                d = math.hypot(idx, idy)
                if d <= pupil_r:
                    is_glint = idx < -pupil_r * 0.2 and idy < -pupil_r * 0.1 and d > pupil_r * 0.2
                    buf.put(x, y, "*" if is_glint else "@", 3 if is_glint else 0)
                elif d <= iris_r:
                    radial = 1.0 - (d - pupil_r) / max(0.1, iris_r - pupil_r)
                    ch = ramp_char(state["charset"], 0.35 + radial * 0.55)
                    buf.put(x, y, ch, 3 if radial > 0.55 else 2)
                else:
                    buf.put(x, y, ".", 0)
`,

  cat: `
def render(t: float, dt: float, cols: int, rows: int, state: dict) -> None:
    buf = state["buf"]
    buf.clear()

    eff_t = t * state["speed"]
    cx = math.floor(cols * 0.48)
    cy = math.floor(rows * 0.54)

    auto_blink = (eff_t % 4.0) > 3.72
    eye_str = "-   -" if auto_blink else "o   o"
    cat_lines = [
        "  /\\\\_/\\\\   ",
        f" ( {eye_str} ) ",
        " =( ^ )=  ",
        "  /   \\\\   ",
        " (|   |)  ",
        "  \\\\___/   ",
    ]
    breathe_y = -0.3 if math.sin(eff_t * 2.1) > 0.7 else 0.0
    buf.draw_sprite(cat_lines, cx, cy + breathe_y, 2, False, "o^")

    tail_base_x = cx + 5
    tail_base_y = cy + 2
    for s in range(6):
        sway = math.sin(eff_t * 2.8 - s * 0.55) * (0.7 + s * 0.28)
        tx = tail_base_x + s * 0.85 + sway * 0.6
        ty = tail_base_y - s * 0.75 + math.cos(eff_t * 2.2 + s * 0.4) * 0.35
        ch = "~" if s == 5 else (")" if s % 2 == 0 else "(")
        buf.put(tx, ty, ch, 3 if s >= 4 else 1)

    for dx in range(-6, 9):
        buf.put(cx + dx, cy + 4, "-" if dx % 2 == 0 else ".", 0)
`,

  dog: `
def render(t: float, dt: float, cols: int, rows: int, state: dict) -> None:
    buf = state["buf"]
    buf.clear()

    eff_t = t * state["speed"]
    wag_idx = math.floor(t * (9.0 * state["speed"])) % 4
    tails = ["\\\\", "|", "/", "|"]
    tail_ch = tails[wag_idx]
    tail_tip = "\\\\" if wag_idx == 0 else ("/" if wag_idx == 2 else "^")

    pant = math.sin(eff_t * 5.0) > 0.15
    head_bob = -1 if math.sin(eff_t * 3.4) > 0.35 else 0
    cx = math.floor(cols * 0.5)
    base_y = math.floor(rows * 0.58)

    head = [
        "   /^-----^\\\\  ",
        "  /  o   o  \\\\ ",
        " ( ==  Y  == )",
        "   \\\\   U   /  " if pant else "   \\\\  ---  /  ",
    ]
    body = [
        "    /====\\\\    ",
        "   /|    |\\\\   ",
        "  / |____| \\\\  ",
        "    ||  ||    ",
    ]
    buf.draw_sprite(head, cx - 2, base_y - 3 + head_bob * 0.4, 2, False, "oU")
    buf.draw_sprite(body, cx - 2, base_y + 1, 1, False, "=")

    buf.put(cx + 4, base_y + 1, tail_ch, 3)
    buf.put(cx + 5 + (1 if wag_idx == 2 else (-1 if wag_idx == 0 else 0)), base_y, tail_tip, 3)

    for dx in range(-10, 11):
        buf.put(cx + dx, base_y + 4, "_" if dx % 3 == 0 else ".", 0)
`,

  rocket: `
ROCKET_BODY = [
    "    /\\\\    ",
    "   /  \\\\   ",
    "  | /\\\\ |  ",
    "  |(oo)|  ",
    "  |    |  ",
    " /| || |\\\\ ",
    "/_|_||_|_\\\\",
]


def render(t: float, dt: float, cols: int, rows: int, state: dict) -> None:
    buf = state["buf"]
    buf.clear()

    if not state.get("init") or state.get("init_cols") != cols or state.get("init_rows") != rows:
        rng = Mulberry32(state["seed"])
        state["init"] = True
        state["init_cols"] = cols
        state["init_rows"] = rows
        state["stars"] = [
            {
                "x": rng.next() * cols,
                "y": rng.next() * rows,
                "sp": 4.0 + rng.next() * 12.0,
                "ch": "*" if rng.next() > 0.6 else ".",
            }
            for _ in range(28)
        ]
        state["rx"] = cols * 0.5

    eff_t = t * state["speed"]
    cycle = eff_t % 10.0
    is_launching = cycle > 3.2
    star_mult = 2.6 if is_launching else 0.7

    for st in state["stars"]:
        sy = (st["y"] + eff_t * st["sp"] * star_mult) % rows
        buf.put(st["x"], sy, "|" if (is_launching and st["sp"] > 11.0) else st["ch"], 1 if st["ch"] == "*" else 0)

    target_x = cols * 0.5 + math.sin(eff_t * 1.4) * (cols * 0.08)
    state["rx"] += (target_x - state["rx"]) * (1.0 if t == 0.0 else min(1.0, dt * 7.0))

    if cycle < 3.2:
        ry = rows * 0.6 + math.sin(eff_t * 18.0) * 0.35
    elif cycle < 7.2:
        p = (cycle - 3.2) / 4.0
        ry = rows * 0.6 - p * p * (rows + 10.0)
    else:
        p = (cycle - 7.2) / 2.8
        ry = rows + 6.0 - p * (rows * 0.4 + 6.0)

    jitter_x = math.sin(eff_t * 42.0) * 0.6 if is_launching else 0.0
    cx = state["rx"] + jitter_x

    flame_len = 6 if is_launching else 3
    flame_chars = ["V", "v", "*", "^", ":"]
    for f in range(flame_len):
        spread = max(0, 2 - math.floor(f * 0.45))
        for dx in range(-spread, spread + 1):
            flick = math.sin(eff_t * 24.0 + f * 1.9 + dx * 2.3)
            if flick > -0.35 or f < 2:
                ch = flame_chars[(f + math.floor(eff_t * 16.0 + abs(dx))) % len(flame_chars)]
                buf.put(cx + dx, ry + 4.0 + f, ch, 3 if f < 2 else (2 if f < 4 else 1))

    buf.draw_sprite(ROCKET_BODY, cx, ry, 2, False, "o/\\\\")
`,

  heart: `
def render(t: float, dt: float, cols: int, rows: int, state: dict) -> None:
    buf = state["buf"]
    buf.clear()

    eff_t = t * state["speed"]
    beat_p = (eff_t * 1.15) % 1.0
    lub = math.exp(-(((beat_p - 0.14) / 0.065) ** 2))
    dub = 0.65 * math.exp(-(((beat_p - 0.32) / 0.075) ** 2))
    pulse = lub + dub
    scale = 1.0 + pulse * 0.16

    cx = cols * 0.5
    cy = rows * 0.52
    radius = min(cols * ASPECT, rows) * 0.38 * scale

    for y in range(rows):
        for x in range(cols):
            nx = ((x - cx) * ASPECT) / radius
            ny = -(y - cy) / radius
            a = nx * nx + ny * ny - 1.0
            val = a * a * a - nx * nx * ny * ny * ny
            if val <= 0.0:
                depth = clamp(((-val) ** 0.25) + pulse * 0.25, 0.1, 1.0)
                ch = ramp_char(state["charset"], depth)
                tone = 3 if depth > 0.76 else (2 if depth > 0.48 else 1)
                buf.put(x, y, ch, tone)
            elif val < 0.22 + pulse * 0.26:
                buf.put(x, y, ":" if val < 0.08 else ".", 0)
`,

  tree: `
def render(t: float, dt: float, cols: int, rows: int, state: dict) -> None:
    buf = state["buf"]
    buf.clear()

    if not state.get("init") or state.get("init_cols") != cols or state.get("init_rows") != rows:
        rng = Mulberry32(state["seed"])
        state["init"] = True
        state["init_cols"] = cols
        state["init_rows"] = rows
        state["leaves"] = [
            {
                "x": cols * (0.28 + rng.next() * 0.44),
                "y": rows * (0.15 + rng.next() * 0.65),
                "vy": 1.6 + rng.next() * 2.0,
                "phase": rng.next() * math.pi * 2.0,
                "ch": "," if rng.next() > 0.5 else "*",
            }
            for _ in range(14)
        ]

    direction = -1 if state["direction"] == "left" else 1
    eff_t = t * state["speed"]
    wind = direction * 1.1 + math.sin(eff_t * 1.7) * 0.8

    cx = math.floor(cols * 0.5)
    ground_y = rows - 2

    for x in range(2, cols - 2):
        buf.put(x, ground_y, "," if x % 5 == 0 else "_", 0)

    trunk_top = math.floor(rows * 0.55)
    for y in range(trunk_top, ground_y):
        h_ratio = (ground_y - y) / max(1, ground_y - trunk_top)
        sway = math.floor(wind * 0.25 * h_ratio + 0.5)
        half = 2 if y >= ground_y - 2 else 1
        for dx in range(-half, half + 1):
            ch = "|" if (dx == -half or dx == half) else "#"
            buf.put(cx + sway + dx, y, ch, 1)

    canopy_cy = math.floor(rows * 0.36)
    canopy_rx = max(8, math.floor(cols * 0.22))
    canopy_ry = max(4, math.floor(rows * 0.26))
    for y in range(1, trunk_top + 2):
        height_factor = clamp((ground_y - y) / rows, 0.0, 1.0)
        row_sway = math.sin(eff_t * 2.1 + y * 0.35) * 0.8 + wind * height_factor * 1.4
        for x in range(1, cols - 1):
            nx = (x - (cx + row_sway)) / canopy_rx
            ny = (y - canopy_cy) / canopy_ry
            d = nx * nx + ny * ny + math.sin(x * 0.7 + y * 1.1) * 0.14
            if d < 1.0:
                shade = clamp(1.0 - d * 0.75 + math.sin(eff_t * 3.0 + x * 0.4) * 0.1, 0.15, 1.0)
                ch = ramp_char(state["charset"], shade)
                tone = 3 if shade > 0.72 else (2 if shade > 0.42 else 1)
                buf.put(x, y, ch, tone)

    span_y = max(4, ground_y - math.floor(rows * 0.22))
    for i, lf in enumerate(state["leaves"]):
        ly = math.floor(rows * 0.22) + ((lf["y"] + eff_t * lf["vy"]) % span_y)
        lx = (lf["x"] + eff_t * wind * 2.1 + math.sin(eff_t * 2.5 + lf["phase"]) * 2.4) % cols
        buf.put(lx, ly, lf["ch"], 3 if i % 3 == 0 else 2)
`,

  car: `
CAR_BASE = [
    "      ________       ",
    "   __/  |  \\\\  \\\\__    ",
    "  |__   |   \\\\____\\\\__ ",
    " [===|___________|==]",
    "     (o)       (o)   ",
]
WHEEL_CHARS = ["o", "+", "x", "*"]


def render(t: float, dt: float, cols: int, rows: int, state: dict) -> None:
    buf = state["buf"]
    buf.clear()

    direction = -1 if state["direction"] == "left" else 1
    eff_t = t * state["speed"]
    road_y = rows - 3

    for i in range(14):
        sx = (i * 11.7 - eff_t * 3.5 * direction) % cols
        sy = 2 + (i * 3) % max(3, road_y - 7)
        buf.put(sx, sy, "+" if i % 4 == 0 else ".", 0)

    for x in range(cols):
        buf.put(x, road_y + 1, "_", 0)
        dash = math.floor((x + eff_t * 24.0 * direction) % 8.0)
        if dash < 4:
            buf.put(x, road_y, "=", 1)

    car_x = cols * 0.5 + math.sin(eff_t * 1.4) * (cols * 0.1)
    bounce = -0.35 if (math.floor(eff_t * 14.0) % 4 == 0) else 0.0
    car_y = road_y - 3 + bounce

    spoke = WHEEL_CHARS[math.floor(eff_t * 16.0) % len(WHEEL_CHARS)]
    frames = [line.replace("o", spoke) if idx == 4 else line for idx, line in enumerate(CAR_BASE)]

    beam_start = car_x + direction * 11.0
    for d in range(11):
        bx = beam_start + d * direction
        spread = math.floor(d / 4.0)
        for dy in range(-spread, spread + 1):
            ch = "=" if d < 4 else ("-" if d < 8 else ".")
            buf.put(bx, car_y + 1 + dy, ch, 3 if d < 5 else 1)

    for p in range(4):
        age = (eff_t * 3.5 + p * 0.25) % 1.0
        ex = car_x - direction * (11.0 + age * 10.0)
        ey = car_y + 2.0 - age * 2.2 + math.sin(eff_t * 6.0 + p) * 0.4
        buf.put(ex, ey, "o" if age < 0.35 else ("O" if age < 0.7 else "."), 1 if age < 0.4 else 0)

    buf.draw_sprite(frames, car_x, car_y, 2, direction == -1, spoke)
`,

  fire: `
def render(t: float, dt: float, cols: int, rows: int, state: dict) -> None:
    buf = state["buf"]
    buf.clear()

    if not state.get("init") or state.get("init_cols") != cols or state.get("init_rows") != rows:
        rng = Mulberry32(state["seed"])
        state["init"] = True
        state["init_cols"] = cols
        state["init_rows"] = rows
        state["col_phase"] = [rng.next() * math.pi * 2.0 for _ in range(cols)]
        state["embers"] = [
            {
                "x": rng.next() * cols,
                "y": rng.next() * rows,
                "sp": 4.0 + rng.next() * 7.0,
                "phase": rng.next() * math.pi * 2.0,
            }
            for _ in range(14)
        ]

    eff_t = t * state["speed"]
    denom = max(1, rows - 1)
    for y in range(rows):
        ny = y / denom
        heat_base = ny ** 1.45
        for x in range(cols):
            n1 = math.sin(x * 0.28 + eff_t * 4.2 + state["col_phase"][x] * 0.25)
            n2 = math.sin(x * 0.55 - eff_t * 7.4 + y * 0.42)
            n3 = math.cos(x * 0.17 + y * 0.65 + eff_t * 5.8)
            turb = (n1 * 0.45 + n2 * 0.35 + n3 * 0.2) * 0.32
            intensity = clamp(heat_base * 1.15 + turb - (1.0 - ny) * 0.22, 0.0, 1.0)
            if intensity > 0.14:
                ch = ramp_char(state["charset"], intensity)
                tone = 3 if intensity > 0.8 else (2 if intensity > 0.55 else (1 if intensity > 0.32 else 0))
                buf.put(x, y, ch, tone)

    for i, em in enumerate(state["embers"]):
        ey = (em["y"] - eff_t * em["sp"]) % rows
        ex = (em["x"] + math.sin(eff_t * 3.0 + em["phase"]) * 2.4) % cols
        if ey < rows * 0.72:
            buf.put(ex, ey, "*" if i % 2 == 0 else ".", 3)
`,

  rain: `
def render(t: float, dt: float, cols: int, rows: int, state: dict) -> None:
    buf = state["buf"]
    buf.clear()

    if not state.get("init") or state.get("init_cols") != cols or state.get("init_rows") != rows:
        rng = Mulberry32(state["seed"])
        state["init"] = True
        state["init_cols"] = cols
        state["init_rows"] = rows
        count = max(36, math.floor((cols * rows) / 28.0))
        state["drops"] = [
            {
                "x": rng.next() * cols,
                "y": rng.next() * rows,
                "sp": 14.0 + rng.next() * 18.0,
                "depth": rng.next(),
            }
            for _ in range(count)
        ]

    direction = -1 if state["direction"] == "left" else 1
    eff_t = t * state["speed"]
    wind = direction * 4.2
    drop_char = "\\\\" if wind > 1.8 else ("/" if wind < -1.8 else "|")
    ground_y = rows - 1

    for x in range(cols):
        buf.put(x, ground_y, "_", 0)

    for d in state["drops"]:
        y = (d["y"] + eff_t * d["sp"]) % rows
        x = (d["x"] + eff_t * wind * (0.6 + d["depth"] * 0.6)) % cols
        if y >= ground_y - 0.9:
            buf.put(x - 1, ground_y, ".", 2)
            buf.put(x, ground_y, "o" if d["depth"] > 0.5 else "v", 3)
            buf.put(x + 1, ground_y, ".", 2)
        else:
            ch = drop_char if d["depth"] > 0.65 else ("'" if d["depth"] > 0.3 else ".")
            tone = 3 if d["depth"] > 0.72 else (2 if d["depth"] > 0.35 else 1)
            buf.put(x, y, ch, tone)
            if d["depth"] > 0.75 and y >= 1:
                buf.put((x - (1 if wind > 1.8 else (-1 if wind < -1.8 else 0))) % cols, y - 1, ":", 1)
`,

  waves: `
def render(t: float, dt: float, cols: int, rows: int, state: dict) -> None:
    buf = state["buf"]
    buf.clear()

    direction = -1 if state["direction"] == "left" else 1
    eff_t = t * state["speed"]

    for x in range(cols):
        w1 = math.sin(x * 0.16 - eff_t * 2.2 * direction) * (rows * 0.12)
        w2 = math.sin(x * 0.31 + eff_t * 1.4 * direction) * (rows * 0.06)
        w3 = math.cos(x * 0.09 - eff_t * 0.9 * direction) * (rows * 0.08)
        surface_y = rows * 0.44 + w1 + w2 + w3
        for y in range(rows):
            depth = y - surface_y
            if depth < -0.5:
                continue
            if depth < 0.85:
                buf.put(x, y, "^" if abs(w1) > rows * 0.08 else "~", 3)
            else:
                norm = clamp(1.0 - depth / (rows * 0.65), 0.12, 0.92)
                shimmer = math.sin(x * 0.24 - eff_t * 2.6 * direction + y * 0.8) * 0.14
                ch = ramp_char(state["charset"], clamp(norm + shimmer, 0.1, 0.95))
                tone = 2 if depth < 3.0 else (1 if depth < 7.5 else 0)
                buf.put(x, y, ch, tone)
`,

  stars: `
def render(t: float, dt: float, cols: int, rows: int, state: dict) -> None:
    buf = state["buf"]
    buf.clear()

    if not state.get("init") or state.get("init_cols") != cols or state.get("init_rows") != rows:
        rng = Mulberry32(state["seed"])
        state["init"] = True
        state["init_cols"] = cols
        state["init_rows"] = rows
        count = max(42, math.floor((cols * rows) / 24.0))
        state["stars"] = [
            {
                "x": rng.next() * cols,
                "y": rng.next() * rows,
                "phase": rng.next() * math.pi * 2.0,
                "freq": 1.4 + rng.next() * 3.8,
                "drift": 0.3 + rng.next() * 1.4,
                "tier": rng.next(),
            }
            for _ in range(count)
        ]

    eff_t = t * state["speed"]
    for s in state["stars"]:
        sx = (s["x"] - eff_t * s["drift"]) % cols
        sy = s["y"]
        bright = 0.5 + 0.5 * math.sin(eff_t * s["freq"] + s["phase"])
        if bright > 0.88 and s["tier"] > 0.55:
            ch, tone = "*", 3
        elif bright > 0.68 and s["tier"] > 0.3:
            ch, tone = "+", 2
        elif bright > 0.42:
            ch, tone = ".", 1
        else:
            ch, tone = ",", 0
        buf.put(sx, sy, ch, tone)

    shoot_cycle = eff_t % 4.5
    if shoot_cycle < 0.75:
        p = shoot_cycle / 0.75
        sx = cols * 0.15 + p * cols * 0.7
        sy = rows * 0.14 + p * rows * 0.38
        buf.put(sx, sy, "*", 3)
        buf.put(sx - 1.0, sy - 0.5, "-", 2)
        buf.put(sx - 2.0, sy - 1.0, ".", 1)
`,

  matrix: `
MATRIX_GLYPHS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ#$%&*+-=<>"


def render(t: float, dt: float, cols: int, rows: int, state: dict) -> None:
    buf = state["buf"]
    buf.clear()

    if not state.get("init") or state.get("init_cols") != cols or state.get("init_rows") != rows:
        rng = Mulberry32(state["seed"])
        state["init"] = True
        state["init_cols"] = cols
        state["init_rows"] = rows
        state["streams"] = [
            {
                "offset": rng.next() * (rows + 14),
                "speed": 6.0 + rng.next() * 14.0,
                "len": 5 + math.floor(rng.next() * max(6, rows * 0.55)),
                "glyph_seed": math.floor(rng.next() * 997.0),
            }
            for _ in range(cols)
        ]

    eff_t = t * state["speed"]
    cs = state["charset"]
    use_custom = len(cs) >= 2 and cs != " .:-=+*#%@"
    glyph_pool = (cs.strip() or MATRIX_GLYPHS) if use_custom else MATRIX_GLYPHS
    pool_len = len(glyph_pool)

    for x in range(cols):
        st = state["streams"][x]
        cycle = rows + st["len"] + 4
        head_y = ((st["offset"] + eff_t * st["speed"]) % cycle) - 2.0
        for k in range(st["len"]):
            y = math.floor(head_y) - k
            if y < 0 or y >= rows:
                continue
            tick = math.floor(eff_t * 8.0 + y * 3 + st["glyph_seed"])
            ch = glyph_pool[(tick + x * 7) % pool_len]
            tone = 3 if k == 0 else (2 if k < st["len"] * 0.32 else (1 if k < st["len"] * 0.7 else 0))
            buf.put(x, y, ch, tone)
`,

  snow: `
def render(t: float, dt: float, cols: int, rows: int, state: dict) -> None:
    buf = state["buf"]
    buf.clear()

    if not state.get("init") or state.get("init_cols") != cols or state.get("init_rows") != rows:
        rng = Mulberry32(state["seed"])
        state["init"] = True
        state["init_cols"] = cols
        state["init_rows"] = rows
        count = max(40, math.floor((cols * rows) / 26.0))
        state["flakes"] = [
            {
                "x": rng.next() * cols,
                "y": rng.next() * rows,
                "sp": 2.2 + rng.next() * 4.2,
                "sway": 1.2 + rng.next() * 2.6,
                "phase": rng.next() * math.pi * 2.0,
                "size": rng.next(),
            }
            for _ in range(count)
        ]

    direction = -1 if state["direction"] == "left" else 1
    eff_t = t * state["speed"]

    for x in range(cols):
        mound = 2 if math.sin(x * 0.18 + 1.2) > 0.25 else 1
        for m in range(mound):
            buf.put(x, rows - 1 - m, "_" if m == 0 else ".", 1 if m == 0 else 2)

    for f in state["flakes"]:
        fy = (f["y"] + eff_t * f["sp"]) % (rows - 1)
        fx = (f["x"] + eff_t * direction * 1.4 + math.sin(eff_t * 1.5 + f["phase"]) * f["sway"]) % cols
        ch = "*" if f["size"] > 0.72 else ("+" if f["size"] > 0.4 else ("o" if f["size"] > 0.2 else "."))
        tone = 3 if f["size"] > 0.7 else (2 if f["size"] > 0.35 else 1)
        buf.put(fx, fy, ch, tone)
`,
};

function buildImageSceneSnippet(imageData) {
  const safePalette = JSON.stringify(imageData?.palette || [[56, 189, 248]]);
  const safeRle = JSON.stringify(imageData?.rleRows || []);
  const imgCols = imageData?.cols || 72;
  const imgRows = imageData?.rows || 24;

  return `
BAKED_COLS = ${imgCols}
BAKED_ROWS = ${imgRows}
BAKED_PALETTE = ${safePalette}
BAKED_RLE_ROWS = ${safeRle}


def _decode_rle_rows():
    decoded = []
    for row_runs in BAKED_RLE_ROWS:
        cells = []
        for count, ch, pidx in row_runs:
            cells.extend([(ch, pidx)] * count)
        decoded.append(cells)
    return decoded


def render(t: float, dt: float, cols: int, rows: int, state: dict) -> None:
    buf = state["buf"]
    buf.clear()

    if not state.get("decoded"):
        state["decoded"] = _decode_rle_rows()

    grid = state["decoded"]
    src_rows = len(grid)
    if src_rows == 0:
        return
    src_cols = len(grid[0]) if grid[0] else 0
    if src_cols == 0:
        return

    off_x = math.floor((cols - src_cols) / 2.0)
    off_y = math.floor((rows - src_rows) / 2.0)

    eff_t = t * state["speed"]
    reveal_rows = src_rows if eff_t >= 1.2 or t == 0.0 else max(1, math.floor((eff_t / 1.2) * src_rows))
    scan_y = math.floor((eff_t * 12.0) % max(1, src_rows))

    for ry in range(min(src_rows, reveal_rows)):
        row = grid[ry]
        py = off_y + ry
        if py < 0 or py >= rows:
            continue
        is_scan = (t > 0.0 and ry == scan_y)
        for rx, (ch, pidx) in enumerate(row):
            px = off_x + rx
            if px < 0 or px >= cols or ch == " ":
                continue
            rgb = BAKED_PALETTE[pidx] if 0 <= pidx < len(BAKED_PALETTE) else (220, 232, 245)
            if is_scan:
                rgb = (min(255, rgb[0] + 45), min(255, rgb[1] + 55), min(255, rgb[2] + 65))
            buf.put(px, py, ch, 2, rgb)
`;
}

export function generatePython(scene, config) {
  const preset = SIZE_PRESETS[config.size] || SIZE_PRESETS.medium;
  const theme = COLOR_THEMES[config.color] || COLOR_THEMES.neon;
  const charsetObj = CHARSETS[config.charset] || CHARSETS.classic;

  const cols = scene.id === 'image' && scene.imageData ? scene.imageData.cols : preset.cols;
  const rows = scene.id === 'image' && scene.imageData ? scene.imageData.rows : preset.rows;
  const colorMode = theme.mode === 'mono' ? 'mono' : 'auto';
  const sceneCode =
    scene.id === 'image'
      ? buildImageSceneSnippet(scene.imageData)
      : SCENE_SNIPPETS[scene.id] || SCENE_SNIPPETS.fish;

  return `#!/usr/bin/env python3
"""
ASCII Generation — ${scene.name} (${scene.id})
Generated algorithmically (Python 3.8+, standard library only, zero pip installs).

Run in a real terminal (Windows Terminal, PowerShell, macOS Terminal, or Linux terminal — not IDLE):
    python ascii_${scene.id}.py

Controls:
    q / Esc   Quit cleanly and restore terminal
    Space     Pause / resume animation
    + / -     Increase / decrease playback speed
    r         Restart animation from t = 0

CLI flags:
    --once            Render a single static frame and exit (safe for non-TTY pipes)
    --frames N        Render N frames and exit
    --cols N --rows N Override grid dimensions
    --color MODE      auto | truecolor | 256 | 16 | mono
    --seed N          Deterministic PRNG seed
    --no-sync         Disable DEC 2026 synchronized output wrapper
"""

import argparse
import ctypes
import math
import os
import shutil
import sys
import time

# === CONFIG ===
FPS = ${DEFAULT_FPS}
COLS = ${cols}
ROWS = ${rows}
MAX_COLS = 120
MAX_ROWS = 40
SPEED = ${Number(config.speed ?? 1.0)}
COLOR_MODE = ${pyStr(colorMode)}
COLOR_THEME = ${pyStr(config.color || 'neon')}
PALETTE = ${pyPalette(theme.palette)}
CHARSET = ${pyStr(charsetObj.chars)}
DIRECTION = ${pyStr(config.direction || 'right')}
SEED = ${Number(config.seed ?? 1337)}
ASPECT = ${ASPECT}


# === ENGINE ===
class Mulberry32:
    """Deterministic 32-bit PRNG matching the browser JavaScript preview."""

    def __init__(self, seed: int) -> None:
        self.a = seed & 0xFFFFFFFF

    def next(self) -> float:
        self.a = (self.a + 0x6D2B79F5) & 0xFFFFFFFF
        t = ((self.a ^ (self.a >> 15)) * (1 | self.a)) & 0xFFFFFFFF
        t = (((t + (((t ^ (t >> 7)) * (61 | t)) & 0xFFFFFFFF)) & 0xFFFFFFFF) ^ t) & 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296.0


def clamp(v: float, lo: float, hi: float) -> float:
    return lo if v < lo else (hi if v > hi else v)


MIRROR_MAP = {
    "<": ">", ">": "<", "/": "\\\\", "\\\\": "/",
    "(": ")", ")": "(", "[": "]", "]": "[", "{": "}", "}": "{",
}


def mirror_line(line: str) -> str:
    return "".join(MIRROR_MAP.get(ch, ch) for ch in reversed(line))


def ramp_char(charset: str, value: float) -> str:
    n = len(charset)
    if n <= 1:
        return charset[0] if charset else "#"
    idx = int(clamp(math.floor(value * (n - 1) + 0.5), 0, n - 1))
    return charset[idx]


class Buffer:
    def __init__(self, cols: int, rows: int) -> None:
        self.cols = cols
        self.rows = rows
        size = cols * rows
        self.chars = [" "] * size
        self.tones = [-1] * size
        self.rgbs = [None] * size

    def clear(self) -> None:
        size = self.cols * self.rows
        self.chars = [" "] * size
        self.tones = [-1] * size
        self.rgbs = [None] * size

    def put(self, x: float, y: float, ch: str, tone: int = 2, rgb=None) -> None:
        ix = math.floor(x)
        iy = math.floor(y)
        if 0 <= ix < self.cols and 0 <= iy < self.rows:
            idx = iy * self.cols + ix
            self.chars[idx] = ch
            self.tones[idx] = tone
            self.rgbs[idx] = rgb

    def draw_sprite(self, lines, cx: float, cy: float, tone: int = 2, flip_x: bool = False, accent=None) -> None:
        h = len(lines)
        w = max((len(s) for s in lines), default=0)
        start_x = math.floor(cx - w / 2.0)
        start_y = math.floor(cy - h / 2.0)
        for row_idx, raw in enumerate(lines):
            line = mirror_line(raw.ljust(w)) if flip_x else raw
            for col_idx, ch in enumerate(line):
                if ch == " ":
                    continue
                cell_tone = 3 if (accent and ch in accent) else tone
                self.put(start_x + col_idx, start_y + row_idx, ch, cell_tone)


def enable_windows_vt() -> bool:
    if os.name != "nt":
        return True
    try:
        kernel32 = ctypes.windll.kernel32
        handle = kernel32.GetStdHandle(-11)  # STD_OUTPUT_HANDLE
        mode = ctypes.c_uint32()
        if not kernel32.GetConsoleMode(handle, ctypes.byref(mode)):
            return False
        return bool(kernel32.SetConsoleMode(handle, mode.value | 0x0004))
    except Exception:
        return False


def detect_color_mode(requested: str, vt_ok: bool) -> str:
    if requested != "auto":
        return requested
    if os.environ.get("NO_COLOR"):
        return "mono"
    term = os.environ.get("TERM", "").lower()
    if term == "dumb" or not vt_ok:
        return "mono"
    colorterm = os.environ.get("COLORTERM", "").lower()
    if "truecolor" in colorterm or "24bit" in colorterm or os.environ.get("WT_SESSION"):
        return "truecolor"
    if "256color" in term:
        return "256"
    return "16"


ANSI_16 = [
    (30, 0, 0, 0), (31, 170, 0, 0), (32, 0, 170, 0), (33, 170, 85, 0),
    (34, 0, 0, 170), (35, 170, 0, 170), (36, 0, 170, 170), (37, 170, 170, 170),
    (90, 85, 85, 85), (91, 255, 85, 85), (92, 85, 255, 85), (93, 255, 255, 85),
    (94, 85, 85, 255), (95, 255, 85, 255), (96, 85, 255, 255), (97, 255, 255, 255),
]


def rgb_to_ansi(r: int, g: int, b: int, mode: str) -> str:
    if mode == "mono":
        return ""
    if mode == "truecolor":
        return f"\\x1b[38;2;{r};{g};{b}m"
    if mode == "256":
        if r == g == b:
            if r < 8:
                idx = 16
            elif r > 248:
                idx = 231
            else:
                idx = 232 + int(((r - 8) / 247.0) * 24)
        else:
            ri = int(r / 255.0 * 5 + 0.5)
            gi = int(g / 255.0 * 5 + 0.5)
            bi = int(b / 255.0 * 5 + 0.5)
            idx = 16 + 36 * ri + 6 * gi + bi
        return f"\\x1b[38;5;{idx}m"
    best_code = 37
    best_dist = 10**9
    for code, cr, cg, cb in ANSI_16:
        dist = (r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2
        if dist < best_dist:
            best_dist = dist
            best_code = code
    return f"\\x1b[{best_code}m"


def format_frame(buf: Buffer, color_mode: str, is_tty: bool, use_sync: bool) -> str:
    parts = []
    if is_tty:
        if use_sync:
            parts.append("\\x1b[?2026h")
        parts.append("\\x1b[H")

    cols = buf.cols
    rows = buf.rows
    chars = buf.chars
    tones = buf.tones
    rgbs = buf.rgbs
    ansi_cache = {}

    for r in range(rows):
        off = r * cols
        last_code = ""
        row_has_color = False
        for c in range(cols):
            idx = off + c
            ch = chars[idx]
            if color_mode != "mono" and ch != " ":
                rgb = rgbs[idx]
                if rgb is None:
                    t = tones[idx]
                    rgb = PALETTE[t] if 0 <= t < len(PALETTE) else PALETTE[-1]
                key = (rgb[0], rgb[1], rgb[2])
                code = ansi_cache.get(key)
                if code is None:
                    code = rgb_to_ansi(rgb[0], rgb[1], rgb[2], color_mode)
                    ansi_cache[key] = code
                if code != last_code:
                    parts.append(code)
                    last_code = code
                    row_has_color = True
            elif last_code and ch == " ":
                parts.append("\\x1b[0m")
                last_code = ""
            parts.append(ch)

        if row_has_color and last_code:
            parts.append("\\x1b[0m")
        if r < rows - 1:
            parts.append("\\n")

    if is_tty and use_sync:
        parts.append("\\x1b[?2026l")
    return "".join(parts)


class KeyReader:
    """Minimal cross-platform stdlib non-blocking key reader."""

    def __init__(self, enabled: bool) -> None:
        self.enabled = enabled and sys.stdin.isatty()
        self._posix_fd = None
        self._old_settings = None

    def __enter__(self):
        if not self.enabled or os.name == "nt":
            return self
        try:
            import termios
            import tty
            self._posix_fd = sys.stdin.fileno()
            self._old_settings = termios.tcgetattr(self._posix_fd)
            tty.setcbreak(self._posix_fd)
        except Exception:
            self.enabled = False
        return self

    def __exit__(self, exc_type, exc, tb):
        if self._posix_fd is not None and self._old_settings is not None:
            try:
                import termios
                termios.tcsetattr(self._posix_fd, termios.TCSADRAIN, self._old_settings)
            except Exception:
                pass

    def poll(self):
        if not self.enabled:
            return None
        if os.name == "nt":
            try:
                import msvcrt
                if msvcrt.kbhit():
                    return msvcrt.getwch()
            except Exception:
                return None
            return None
        try:
            import select
            ready, _, _ = select.select([sys.stdin], [], [], 0)
            if ready:
                return sys.stdin.read(1)
        except Exception:
            return None
        return None


# === SCENE ===${sceneCode}

def parse_args():
    parser = argparse.ArgumentParser(description="ASCII Generation — ${scene.name}")
    parser.add_argument("--once", action="store_true", help="Render one frame and exit")
    parser.add_argument("--frames", type=int, default=0, help="Render N frames and exit")
    parser.add_argument("--fps", type=float, default=FPS, help="Target frames per second")
    parser.add_argument("--cols", type=int, default=0, help="Override column width")
    parser.add_argument("--rows", type=int, default=0, help="Override row height")
    parser.add_argument("--color", choices=["auto", "truecolor", "256", "16", "mono"], default=COLOR_MODE)
    parser.add_argument("--seed", type=int, default=SEED, help="Deterministic PRNG seed")
    parser.add_argument("--no-sync", action="store_true", help="Disable DEC 2026 synchronized output")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    is_tty = sys.stdout.isatty()
    vt_ok = enable_windows_vt() if is_tty else False
    color_mode = detect_color_mode(args.color, vt_ok)
    if not is_tty and args.color == "auto":
        color_mode = "mono"

    fixed_frames = 1 if args.once else (args.frames if args.frames > 0 else (0 if is_tty else 1))
    fps = max(1.0, args.fps)
    frame_dt = 1.0 / fps
    use_sync = not args.no_sync

    def resolve_size():
        if args.cols > 0 or args.rows > 0:
            c = max(20, min(MAX_COLS, args.cols or COLS))
            r = max(10, min(MAX_ROWS, args.rows or ROWS))
            return c, r
        if not is_tty or fixed_frames > 0:
            return COLS, ROWS
        ts = shutil.get_terminal_size((COLS, ROWS))
        return max(20, min(MAX_COLS, ts.columns)), max(10, min(MAX_ROWS, ts.lines - 1))

    cols, rows = resolve_size()
    state = {
        "buf": Buffer(cols, rows),
        "seed": args.seed,
        "speed": float(SPEED),
        "charset": CHARSET,
        "direction": DIRECTION,
        "aspect": ASPECT,
    }

    if fixed_frames > 0:
        t = 0.0
        for idx in range(fixed_frames):
            render(t, frame_dt, cols, rows, state)
            out = format_frame(state["buf"], color_mode, False, False)
            sys.stdout.write(out + ("\\n" if idx < fixed_frames - 1 else "\\n"))
            sys.stdout.flush()
            t += frame_dt
        return

    paused = False
    t = 0.0
    last_term = (cols, rows)

    try:
        sys.stdout.write("\\x1b[?1049h\\x1b[?25l\\x1b[2J\\x1b[H")
        sys.stdout.flush()
        next_frame = time.perf_counter()

        with KeyReader(is_tty) as keys:
            while True:
                key = keys.poll()
                if key in ("q", "Q", "\\x1b"):
                    break
                if key == " ":
                    paused = not paused
                elif key in ("+", "="):
                    state["speed"] = min(4.0, round(state["speed"] + 0.25, 2))
                elif key == "-":
                    state["speed"] = max(0.25, round(state["speed"] - 0.25, 2))
                elif key in ("r", "R"):
                    t = 0.0
                    state["init"] = False
                    paused = False

                cur_cols, cur_rows = resolve_size()
                if (cur_cols, cur_rows) != last_term:
                    cols, rows = cur_cols, cur_rows
                    last_term = (cols, rows)
                    state["buf"] = Buffer(cols, rows)
                    state["init"] = False
                    sys.stdout.write("\\x1b[2J\\x1b[H")

                render(t, frame_dt, cols, rows, state)
                frame = format_frame(state["buf"], color_mode, True, use_sync)
                sys.stdout.write(frame)
                sys.stdout.flush()

                if not paused:
                    t += frame_dt

                next_frame += frame_dt
                now = time.perf_counter()
                sleep_for = next_frame - now
                if sleep_for > 0:
                    time.sleep(sleep_for)
                elif sleep_for < -frame_dt:
                    next_frame = now
    except KeyboardInterrupt:
        pass
    finally:
        sys.stdout.write("\\x1b[0m\\x1b[?25h\\x1b[?1049l")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
`;
}
