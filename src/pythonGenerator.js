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
def _koi_half_width(s: float) -> float:
    if s < 0.14:
        return 0.135 * (max(0.0, math.sin((s / 0.14) * (math.pi * 0.5))) ** 0.62)
    if s < 0.42:
        return 0.135 + 0.028 * math.sin(((s - 0.14) / 0.28) * math.pi)
    if s < 0.80:
        return 0.135 - 0.102 * smoothstep(0.42, 0.80, s)
    return 0.033 + ((s - 0.80) / 0.20) * 0.145


def _raster_koi(buf: Buffer, cx: float, cy: float, length: float, heading: float, phase: float, depth_tone: int, charset: str) -> None:
    cos_h = math.cos(heading)
    sin_h = math.sin(heading)
    reach_x = math.ceil(length * 0.85) + 2
    reach_y = math.ceil(length * ASPECT * 0.85) + 2
    x0 = max(0, math.floor(cx - reach_x))
    x1 = min(buf.cols - 1, math.ceil(cx + reach_x))
    y0 = max(0, math.floor(cy - reach_y))
    y1 = min(buf.rows - 1, math.ceil(cy + reach_y))

    for y in range(y0, y1 + 1):
        dy = (y - cy) / ASPECT
        for x in range(x0, x1 + 1):
            dx = x - cx
            along = dx * cos_h + dy * sin_h
            lat = -dx * sin_h + dy * cos_h

            s = 0.36 - along / length
            if s < -0.02 or s > 1.03:
                continue

            bend = math.sin(phase - s * 5.6) * length * (0.018 + s * s * 0.165)
            rel_lat = (lat - bend) / length
            abs_lat = abs(rel_lat)
            hw = _koi_half_width(clamp(s, 0.0, 1.0))

            if s > 0.89 and abs_lat < (s - 0.89) * 0.62:
                continue

            on_fin = False
            if 0.22 < s < 0.46:
                ft = (s - 0.22) / 0.24
                fin_edge = hw + math.sin(ft * math.pi) * 0.155
                if hw < abs_lat < fin_edge:
                    on_fin = True

            if abs_lat <= hw:
                cross = abs_lat / max(0.01, hw)
                ridge = 1.0 - cross * cross
                shimmer = 0.5 + 0.5 * math.sin(s * 13.0 - phase * 1.3 + rel_lat * 10.0)
                is_eye = 0.08 < s < 0.16 and hw * 0.42 < abs_lat < hw * 0.92
                if is_eye and depth_tone >= 2:
                    buf.put(x, y, "@", 3)
                else:
                    val = clamp(0.28 + ridge * 0.48 + shimmer * 0.24, 0.15, 0.98)
                    ch = ramp_char(charset, val)
                    tone = (3 if (ridge > 0.62 or shimmer > 0.84) else 2) if depth_tone >= 2 else (1 if ridge > 0.5 else 0)
                    buf.put(x, y, ch, tone)
            elif on_fin:
                buf.put(x, y, "~" if depth_tone >= 2 else ":", max(0, depth_tone - 1))
            elif abs_lat <= hw + 0.032 and depth_tone >= 2:
                buf.put(x, y, ".", 1)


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
                "vy": 2.6 + rng.next() * 3.8,
                "wobble": rng.next() * math.pi * 2.0,
                "big": rng.next() > 0.52,
            }
            for _ in range(16)
        ]
        state["companions"] = [
            {"x_off": rng.next() * cols, "y_base": 0.24, "amp": 0.08, "sp": 0.68, "scale": 0.52, "ph": rng.next() * 6.28},
            {"x_off": rng.next() * cols, "y_base": 0.78, "amp": 0.09, "sp": 0.56, "scale": 0.46, "ph": rng.next() * 6.28},
        ]
        state["fish_y"] = rows * 0.50

    direction = -1 if state["direction"] == "left" else 1
    eff_t = t * state["speed"]

    for r in range(2, rows - 1, 5):
        for c in range(cols):
            w = math.sin(c * 0.18 - eff_t * 1.8 * direction + r * 0.85)
            if w > 0.88:
                buf.put(c, r, "~" if w > 0.95 else "-", 0)

    hero_len = max(18.0, cols * 0.46)
    for cm in state["companions"]:
        c_len = hero_len * cm["scale"]
        c_span = cols + c_len * 1.1
        cx = ((cm["x_off"] + eff_t * 11.5 * cm["sp"] * direction) % c_span) - c_len * 0.55
        cy = rows * cm["y_base"] + math.sin(eff_t * 1.05 + cm["ph"]) * (rows * cm["amp"])
        dy_dt = math.cos(eff_t * 1.05 + cm["ph"]) * (rows * cm["amp"]) * 1.05
        c_head = math.atan2(dy_dt, 11.5 * cm["sp"] * direction)
        _raster_koi(buf, cx, cy, c_len, c_head, eff_t * 5.2 + cm["ph"], 1, state["charset"])

    span = cols + hero_len * 1.1
    vx = 15.5 * direction
    hx2 = ((eff_t * vx + cols * 0.52 + span * 0.5) % span) - hero_len * 0.55
    hy2 = rows * 0.58 + math.sin(eff_t * 1.15 + 2.4) * (rows * 0.14)
    vy2 = math.cos(eff_t * 1.15 + 2.4) * (rows * 0.14) * 1.15
    _raster_koi(buf, hx2, hy2, hero_len * 0.82, math.atan2(vy2, vx), eff_t * 6.4 + 2.1, 2, state["charset"])

    hx = ((eff_t * vx + cols * 0.52) % span) - hero_len * 0.55
    target_y = rows * 0.48 + math.sin(eff_t * 1.15) * (rows * 0.14)
    prev_y = state["fish_y"]
    state["fish_y"] = prev_y + (target_y - prev_y) * min(1.0, dt * 6.0 + (1.0 if t == 0.0 else 0.0))

    vy_world = math.cos(eff_t * 1.15) * (rows * 0.14) * 1.15
    heading = math.atan2(vy_world, vx)

    mouth_x = hx + math.cos(heading) * hero_len * 0.38
    mouth_y = state["fish_y"] + math.sin(heading) * hero_len * 0.38 * ASPECT

    for b in state["bubbles"]:
        by = (b["y"] - eff_t * b["vy"]) % rows
        bx = (b["x"] + math.sin(eff_t * 2.2 + b["wobble"]) * 1.4) % cols
        buf.put(bx, by, ("O" if by < rows * 0.4 else "o") if b["big"] else ".", 3 if b["big"] else 1)

    for w in range(1, 6):
        wx = hx - math.cos(heading) * (hero_len * 0.55 + w * 2.6)
        wy = state["fish_y"] - math.sin(heading) * (hero_len * 0.55 + w * 2.6) * ASPECT + math.sin(eff_t * 6.0 - w) * 0.7
        buf.put(wx, wy, "o" if w <= 2 else ".", 2 if w <= 2 else 0)

    mp = (eff_t * 2.2) % 1.0
    buf.put(mouth_x + direction * 1.5, mouth_y - 1.0 - mp * 6.0, "o" if mp < 0.45 else "O", 3)

    _raster_koi(buf, hx, state["fish_y"], hero_len, heading, eff_t * 6.8, 2, state["charset"])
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
        state["seeds"] = [rng.next() * math.pi * 2.0 for _ in range(16)]
        state["manual_out"] = False
        state["wind"] = 0.0

    eff_t = t * state["speed"]
    cycle = eff_t % 14.0
    auto_out = 9.2 <= cycle < 11.8
    is_lit = (not state["manual_out"]) and (not auto_out)
    if cycle >= 11.8:
        ignite_scale = smoothstep(11.8, 12.7, cycle)
    elif 8.6 < cycle < 9.2:
        ignite_scale = 1.0 - smoothstep(8.6, 9.2, cycle) * 0.75
    else:
        ignite_scale = 1.0

    if cycle < 9.2:
        melt_progress = cycle / 9.2
    elif cycle < 11.8:
        melt_progress = 1.0
    else:
        melt_progress = 1.0 - smoothstep(11.8, 14.0, cycle)

    cx = math.floor(cols * 0.5)
    base_y = rows - 2

    max_wax_h = max(6, math.floor(rows * 0.48))
    min_wax_h = max(3, math.floor(rows * 0.16))
    wax_h = max(3, math.floor(max_wax_h - melt_progress * (max_wax_h - min_wax_h) + 0.5))
    half_w = max(5, min(9, math.floor(cols * 0.11)))
    wax_top = base_y - wax_h
    wick_y = wax_top - 1

    if is_lit:
        flame_mid_y = wick_y - math.floor(rows * 0.19)
        halo_r = max(9, math.floor(rows * 0.52 * ignite_scale))
        t_tick = math.floor(eff_t * 6.0)
        for y in range(base_y):
            for x in range(cols):
                d = math.hypot((x - cx) * ASPECT, y - flame_mid_y)
                if 2.5 < d < halo_r:
                    glow = (1.0 - d / halo_r) * (0.7 + 0.3 * math.sin(eff_t * 8.5 + d * 0.6))
                    if glow > 0.24 and (x + y + t_tick) % 3 == 0:
                        buf.put(x, y, ":" if glow > 0.52 else ".", 0)

    plate_half = half_w + 6
    for dx in range(-plate_half, plate_half + 1):
        edge = abs(dx) >= plate_half - 1
        ch = ("\\\\" if dx < 0 else "/") if edge else "="
        buf.put(cx + dx, base_y, ch, 2 if (abs(dx) <= half_w + 1 and is_lit) else 1)
        if abs(dx) <= plate_half - 2:
            buf.put(cx + dx, base_y + 1, "-", 0)

    for y in range(wax_top, base_y):
        row_from_top = y - wax_top
        for dx in range(-half_w, half_w + 1):
            norm_x = dx / half_w
            is_edge = abs(dx) == half_w
            if y == wax_top:
                ch = "." if is_edge else ("_" if abs(dx) < half_w - 1 else "-")
                tone = 3 if is_lit else 1
            elif is_edge:
                ch = "|"
                tone = 1
            else:
                drip_l = math.floor(1.0 + (melt_progress * 0.75 + ((eff_t * 0.25) % 0.35)) * wax_h)
                drip_r = math.floor(1.0 + (melt_progress * 0.60 + ((eff_t * 0.18 + 0.2) % 0.3)) * wax_h)
                if (dx == -half_w + 1 or dx == -half_w + 2) and row_from_top <= drip_l:
                    ch = "o" if row_from_top == drip_l else ":"
                    tone = 2
                elif (dx == half_w - 1 or dx == half_w - 2) and row_from_top <= drip_r:
                    ch = "o" if row_from_top == drip_r else ":"
                    tone = 2
                else:
                    top_glow = (max(0.0, 1.0 - row_from_top / max(3.0, wax_h * 0.55)) * 0.45) if is_lit else 0.0
                    cyl = (1.0 - norm_x * norm_x) * 0.55 + top_glow
                    ch = ramp_char(state["charset"], clamp(cyl, 0.14, 0.85))
                    tone = 2 if (cyl > 0.68 and is_lit) else (1 if cyl > 0.35 else 0)
            buf.put(cx + dx, y, ch, tone)

    buf.put(cx, wick_y, "|" if is_lit else "*", 3 if is_lit else 2)

    if is_lit:
        flame_h = max(6, math.floor(rows * 0.44 * ignite_scale))
        max_flame_w = max(3.2, min(6.2, cols * 0.075)) * ignite_scale
        sway_base = (
            math.sin(eff_t * 6.8 + state["seeds"][0]) * 1.15
            + math.sin(eff_t * 12.4 + state["seeds"][1]) * 0.52
            + state["wind"]
        )
        for fy in range(flame_h):
            nh = fy / max(1, flame_h - 1)
            teardrop = math.sin((nh ** 0.62) * math.pi)
            half_span = max_flame_w * teardrop * (0.9 + 0.14 * math.sin(eff_t * 14.0 - fy * 0.9))
            bend = sway_base * nh * nh + math.sin(eff_t * 10.5 - fy * 0.85 + state["seeds"][2]) * 0.65 * nh
            py = wick_y - 1 - fy
            span_int = math.ceil(half_span) + 1
            for dx in range(-span_int, span_int + 1):
                dist_x = abs(dx) / max(0.5, half_span)
                if dist_x > 1.05:
                    continue
                px = math.floor(cx + bend + dx + 0.5)
                turb = math.sin(px * 0.7 - eff_t * 13.0 + fy * 0.9) * 0.15
                heat = clamp((1.0 - dist_x * dist_x) * (1.0 - nh * 0.42) + turb, 0.08, 1.0)
                if nh > 0.86:
                    ch = "^" if heat > 0.45 else "."
                    tone = 1
                elif heat > 0.74 and nh < 0.58:
                    ch = "@" if heat > 0.86 else "#"
                    tone = 3
                elif heat > 0.46:
                    ch = ramp_char(state["charset"], heat)
                    tone = 2
                else:
                    ch = "+" if heat > 0.28 else ":"
                    tone = 1
                buf.put(px, py, ch, tone)

        for sp in range(4):
            life = (eff_t * (1.5 + sp * 0.35) + state["seeds"][sp + 3]) % 1.0
            sy = wick_y - flame_h - life * max(4.0, rows * 0.22)
            sx = cx + sway_base * (1.0 + life * 0.7) + math.sin(eff_t * 5.0 + sp * 2.0) * (1.2 + life * 2.4)
            buf.put(sx, sy, "*" if life < 0.45 else ".", 3 if life < 0.4 else 1)
    else:
        smoke_h = max(8, wick_y)
        for s in range(1, smoke_h):
            ns = s / smoke_h
            drift = math.sin(eff_t * 2.8 - s * 0.42) * (1.0 + ns * 4.5) + state["wind"] * ns * 3.5
            spread = math.floor(ns * 2.4)
            for dx in range(-spread, spread + 1):
                density = (1.0 - ns * 0.82) * (1.0 - abs(dx) / (spread + 1.4))
                if density < 0.14:
                    continue
                if density > 0.65:
                    ch = "@"
                elif density > 0.45:
                    ch = "S"
                elif density > 0.30:
                    ch = "~"
                elif density > 0.20:
                    ch = ":"
                else:
                    ch = "."
                buf.put(cx + drift + dx, wick_y - s, ch, 1 if density > 0.5 else 0)
`,

  butterfly: `
def _raster_butterfly(buf: Buffer, cx: float, cy: float, span: float, heading: float, flap_phase: float, depth_tone: int, charset: str) -> None:
    cos_h = math.cos(heading)
    sin_h = math.sin(heading)
    flap_open = 0.24 + 0.76 * abs(math.sin(flap_phase))
    reach_x = math.ceil(span * 0.8) + 2
    reach_y = math.ceil(span * ASPECT * 0.8) + 2
    x0 = max(0, math.floor(cx - reach_x))
    x1 = min(buf.cols - 1, math.ceil(cx + reach_x))
    y0 = max(0, math.floor(cy - reach_y))
    y1 = min(buf.rows - 1, math.ceil(cy + reach_y))

    for y in range(y0, y1 + 1):
        dy = (y - cy) / ASPECT
        for x in range(x0, x1 + 1):
            dx = x - cx
            u = (dx * cos_h + dy * sin_h) / span
            v = (-dx * sin_h + dy * cos_h) / span
            v_abs = abs(v)

            if v_abs < 0.055 and -0.36 < u < 0.32:
                buf.put(x, y, "o" if u > 0.22 else "|", 3 if depth_tone >= 2 else 1)
                continue

            uv = v_abs / flap_open
            fu = u - 0.14
            fv = uv - 0.04
            fr = math.hypot(fu * 1.15, fv * 0.86)
            f_ang = math.atan2(fu, fv + 0.001)
            f_lim = 0.54 + 0.14 * math.cos(f_ang * 2.1 - 0.45) - 0.08 * math.sin(f_ang * 3.0)
            hit = False
            margin = 1.0
            if fv >= 0.0 and fu > -0.22 and fr < f_lim:
                hit = True
                margin = fr / f_lim
            else:
                hu = u + 0.28
                hv = uv - 0.03
                hr = math.hypot(hu * 1.1, hv * 1.02)
                h_ang = math.atan2(hu, hv + 0.001)
                h_lim = 0.42 + 0.10 * math.cos(h_ang * 2.0 + 0.5)
                if hv >= 0.0 and hu < 0.22 and hr < h_lim:
                    hit = True
                    margin = hr / h_lim
            if not hit:
                continue

            shimmer = 0.5 + 0.5 * math.sin(uv * 11.0 + u * 8.0 - flap_phase * 1.4)
            is_spot = margin > 0.72 and math.sin(u * 24.0 + uv * 18.0) > 0.55
            shade = 0.96 if is_spot else (0.78 if margin > 0.82 else clamp(0.32 + shimmer * 0.52, 0.18, 0.92))
            ch = "*" if is_spot else ramp_char(charset, shade)
            tone = (3 if (is_spot or shimmer > 0.74) else (1 if margin > 0.82 else 2)) if depth_tone >= 2 else (1 if shimmer > 0.5 else 0)
            buf.put(x, y, ch, tone)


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
                "lag": 0.08 + i * 0.11,
                "ox": (rng.next() - 0.5) * 4.5,
                "oy": (rng.next() - 0.5) * 2.5,
            }
            for i in range(18)
        ]

    eff_t = t * state["speed"]
    comp_span = max(10.0, cols * 0.19)
    cx2 = cols * 0.5 + math.cos(eff_t * 0.85 + 1.8) * (cols * 0.34)
    cy2 = rows * 0.5 + math.sin(eff_t * 1.7 + 1.8) * (rows * 0.28)
    dx2 = -math.sin(eff_t * 0.85 + 1.8) * (cols * 0.34) * 0.85
    dy2 = math.cos(eff_t * 1.7 + 1.8) * (rows * 0.28) * 1.7 / ASPECT
    _raster_butterfly(buf, cx2, cy2, comp_span, math.atan2(dy2, dx2), eff_t * 7.5 + 1.2, 1, state["charset"])

    tx = cols * 0.5 + math.sin(eff_t * 1.05) * (cols * 0.29)
    ty = rows * 0.5 + math.sin(eff_t * 2.10) * (rows * 0.22)
    follow = 1.0 if t == 0.0 else min(1.0, dt * 5.0)
    state["bx"] += (tx - state["bx"]) * follow
    state["by"] += (ty - state["by"]) * follow

    vx = math.cos(eff_t * 1.05) * (cols * 0.29) * 1.05
    vy = math.cos(eff_t * 2.10) * (rows * 0.22) * 2.10 / ASPECT
    heading = math.atan2(vy, vx)

    for i, d in enumerate(state["dust"]):
        past_t = eff_t - d["lag"]
        px = cols * 0.5 + math.sin(past_t * 1.05) * (cols * 0.29) + d["ox"]
        py = rows * 0.5 + math.sin(past_t * 2.10) * (rows * 0.22) + d["oy"] + math.sin(eff_t * 3.0 + i) * 0.5
        buf.put(px, py, "*" if i < 5 else ("+" if i < 11 else "."), 3 if i < 6 else (1 if i < 12 else 0))

    hero_span = max(16.0, cols * 0.36)
    _raster_butterfly(buf, state["bx"], state["by"], hero_span, heading, eff_t * 8.2, 2, state["charset"])
`,

  eye: `
EYE_PALETTES = {
    "neon": {
        "skin_dark": (78, 56, 46),
        "skin_mid": (148, 112, 92),
        "skin_hi": (188, 148, 124),
        "lid_rim": (54, 38, 32),
        "sclera_shadow": (128, 136, 152),
        "sclera_bright": (232, 236, 244),
        "caruncle": (178, 114, 108),
        "iris_limbal": (64, 34, 15),
        "iris_mid": (168, 92, 28),
        "iris_gold": (236, 154, 52),
        "iris_core": (252, 188, 88),
        "pupil_void": (4, 6, 12),
        "glint": (248, 252, 255),
        "nebula_core": (255, 118, 158),
        "nebula_mid": (232, 70, 116),
        "nebula_outer": (146, 44, 88),
    },
    "amber": {
        "skin_dark": (84, 54, 38),
        "skin_mid": (158, 114, 84),
        "skin_hi": (200, 152, 116),
        "lid_rim": (58, 36, 24),
        "sclera_shadow": (142, 134, 132),
        "sclera_bright": (240, 234, 224),
        "caruncle": (188, 112, 98),
        "iris_limbal": (78, 32, 10),
        "iris_mid": (204, 102, 22),
        "iris_gold": (250, 174, 48),
        "iris_core": (255, 214, 96),
        "pupil_void": (4, 6, 12),
        "glint": (255, 250, 238),
        "nebula_core": (255, 132, 124),
        "nebula_mid": (232, 74, 98),
        "nebula_outer": (144, 40, 68),
    },
    "matrix": {
        "skin_dark": (56, 68, 62),
        "skin_mid": (108, 124, 114),
        "skin_hi": (148, 166, 154),
        "lid_rim": (34, 48, 42),
        "sclera_shadow": (122, 146, 138),
        "sclera_bright": (222, 242, 232),
        "caruncle": (146, 118, 116),
        "iris_limbal": (18, 64, 36),
        "iris_mid": (34, 158, 84),
        "iris_gold": (102, 226, 142),
        "iris_core": (182, 252, 204),
        "pupil_void": (4, 6, 12),
        "glint": (238, 255, 244),
        "nebula_core": (252, 118, 158),
        "nebula_mid": (208, 66, 114),
        "nebula_outer": (118, 44, 82),
    },
    "rose": {
        "skin_dark": (82, 54, 60),
        "skin_mid": (152, 110, 112),
        "skin_hi": (194, 150, 148),
        "lid_rim": (56, 32, 38),
        "sclera_shadow": (140, 132, 144),
        "sclera_bright": (242, 234, 240),
        "caruncle": (192, 108, 118),
        "iris_limbal": (76, 20, 38),
        "iris_mid": (186, 54, 92),
        "iris_gold": (244, 118, 150),
        "iris_core": (255, 178, 198),
        "pupil_void": (4, 6, 12),
        "glint": (255, 246, 250),
        "nebula_core": (255, 134, 170),
        "nebula_mid": (236, 68, 114),
        "nebula_outer": (146, 36, 78),
    },
    "ice": {
        "skin_dark": (66, 74, 88),
        "skin_mid": (122, 134, 152),
        "skin_hi": (164, 178, 198),
        "lid_rim": (40, 48, 62),
        "sclera_shadow": (132, 148, 168),
        "sclera_bright": (236, 244, 252),
        "caruncle": (164, 126, 134),
        "iris_limbal": (32, 58, 86),
        "iris_mid": (82, 152, 208),
        "iris_gold": (146, 212, 248),
        "iris_core": (212, 244, 255),
        "pupil_void": (4, 6, 12),
        "glint": (248, 252, 255),
        "nebula_core": (252, 132, 176),
        "nebula_mid": (216, 80, 136),
        "nebula_outer": (128, 48, 98),
    },
}


def _lerp_rgb(a, b, f: float):
    k = clamp(f, 0.0, 1.0)
    return (
        math.floor(a[0] + (b[0] - a[0]) * k + 0.5),
        math.floor(a[1] + (b[1] - a[1]) * k + 0.5),
        math.floor(a[2] + (b[2] - a[2]) * k + 0.5),
    )


def _scale_rgb(c, f: float):
    return (
        math.floor(clamp(c[0] * f, 0.0, 255.0) + 0.5),
        math.floor(clamp(c[1] * f, 0.0, 255.0) + 0.5),
        math.floor(clamp(c[2] * f, 0.0, 255.0) + 0.5),
    )


def render(t: float, dt: float, cols: int, rows: int, state: dict) -> None:
    buf = state["buf"]
    buf.clear()

    pal = EYE_PALETTES.get(state.get("color", "neon"), EYE_PALETTES["neon"])

    if not state.get("init") or state.get("init_cols") != cols or state.get("init_rows") != rows:
        rng = Mulberry32(state["seed"])
        state["init"] = True
        state["init_cols"] = cols
        state["init_rows"] = rows
        iris_waves = []
        for _ in range(8):
            iris_waves.append({
                "freq": 7 + math.floor(rng.next() * 19.0),
                "phase": rng.next() * math.pi * 2.0,
                "amp": 0.08 + rng.next() * 0.14,
                "twist": (rng.next() - 0.5) * 2.4,
            })
        state["iris_waves"] = iris_waves
        star_count = max(68, math.floor((cols * rows) / 19.0))
        stars = []
        for _ in range(star_count):
            stars.append({
                "ang": rng.next() * math.pi * 2.0,
                "rad": 0.08 + (rng.next() ** 0.72) * 1.65,
                "depth": 0.35 + rng.next() * 0.95,
                "phase": rng.next() * math.pi * 2.0,
                "freq": 2.0 + rng.next() * 4.5,
                "appear": rng.next() * 0.85,
                "tint": rng.next(),
                "sparkle": rng.next(),
            })
        state["stars"] = stars

    eff_t = t * state["speed"]
    cycle = eff_t % 18.0

    if cycle < 0.35:
        openness = 0.08
    elif cycle < 2.2:
        openness = 0.08 + 0.92 * smoothstep(0.35, 2.2, cycle)
    elif cycle < 16.0:
        openness = 1.0
        if 3.55 <= cycle <= 4.15:
            bp = smoothstep(3.55, 3.82, cycle) if cycle < 3.82 else (1.0 - smoothstep(3.82, 4.15, cycle))
            openness = 1.0 - 0.94 * bp
    else:
        openness = 0.08

    if cycle < 6.0:
        zoom = 1.0
    elif cycle < 11.4:
        zp = smoothstep(6.0, 11.4, cycle)
        zoom = 9.2 ** (zp ** 1.12)
    elif cycle < 16.4:
        zoom = 9.2
    else:
        zoom = 1.0

    if cycle < 11.8:
        space_mix = 0.0
        space_alpha = 0.0
        eye_alpha = 1.0
    elif cycle < 16.0:
        space_mix = smoothstep(11.8, 13.4, cycle)
        space_alpha = space_mix
        eye_alpha = 1.0 - smoothstep(11.8, 12.8, cycle)
    else:
        space_mix = 1.0
        space_alpha = 1.0 - smoothstep(16.0, 17.1, cycle)
        eye_alpha = smoothstep(16.75, 17.95, cycle)

    cx = (cols - 1) * 0.5
    cy = (rows - 1) * 0.5
    base_scale = max(6.5, rows * 0.48)
    eye_rx = 1.18
    iris_r = 0.51
    pupil_breath = 0.04 * math.sin(eff_t * 1.45) * (1.0 - smoothstep(5.5, 9.0, cycle))
    pupil_r = 0.225 * (1.0 + pupil_breath)

    center_pull = smoothstep(2.4, 6.4, zoom)
    hl_center_x = -0.14 * (1.0 - center_pull)
    hl_center_y = -0.115 * (1.0 - center_pull)
    hl_radius = 0.072 * (1.0 - center_pull) + (0.135 / zoom) * center_pull

    if space_alpha > 0.01:
        neb_r = 0.12 + 0.50 * space_mix
        neb_pulse = 1.0 + 0.05 * math.sin(eff_t * 1.9)
        core_col = _lerp_rgb(pal["glint"], pal["nebula_core"], smoothstep(0.0, 0.65, space_mix))

        if eye_alpha < 0.08:
            for y in range(rows):
                for x in range(cols):
                    buf.put(x, y, " ", 0, pal["pupil_void"])

        space_elapsed = max(0.0, cycle - 11.8)
        for st in state["stars"]:
            vis = smoothstep(st["appear"] * 0.75, st["appear"] * 0.75 + 0.28, space_mix) * space_alpha
            if vis < 0.12:
                continue
            r_now = ((st["rad"] + space_elapsed * 0.075 * st["depth"]) % 1.78) + 0.06
            a_now = st["ang"] + space_elapsed * 0.04 * (st["depth"] - 0.5)
            sx = cx + (math.cos(a_now) * r_now * base_scale) / ASPECT
            sy = cy + math.sin(a_now) * r_now * base_scale
            tw = 0.5 + 0.5 * math.sin(eff_t * st["freq"] + st["phase"])
            base_col = (252, 198, 230) if st["tint"] > 0.74 else ((210, 234, 255) if st["tint"] > 0.42 else (255, 238, 206))
            col = _scale_rgb(base_col, clamp(vis * (0.45 + 0.55 * tw), 0.15, 1.0))
            if st["sparkle"] > 0.76 and tw > 0.66 and vis > 0.42:
                buf.put(sx, sy, "*", 3, col)
                if tw > 0.84:
                    arm_col = _scale_rgb(base_col, vis * 0.55)
                    buf.put(sx - 1.0, sy, "-", 1, arm_col)
                    buf.put(sx + 1.0, sy, "-", 1, arm_col)
            elif tw > 0.54 and vis > 0.32:
                buf.put(sx, sy, "+", 2, col)
            elif tw > 0.28:
                buf.put(sx, sy, ".", 1, col)
            else:
                buf.put(sx, sy, ",", 0, col)

        for y in range(rows):
            vy = (y - cy) / base_scale
            for x in range(cols):
                vx = ((x - cx) * ASPECT) / base_scale
                d = math.hypot(vx, vy)
                ang = math.atan2(vy, vx)
                wisp = (
                    0.08 * math.sin(ang * 3.0 + eff_t * 0.65)
                    + 0.055 * math.cos(ang * 5.0 - eff_t * 0.9)
                    + 0.04 * math.sin(d * 8.0 - eff_t * 1.6)
                )
                dn = d / max(0.08, neb_r * (neb_pulse + wisp))
                if dn < 1.24:
                    g = clamp(1.0 - dn / 1.24, 0.0, 1.0)
                    g_pow = (g ** 1.42) * space_alpha
                    if g_pow > 0.06:
                        if dn < 0.30:
                            rgb = _scale_rgb(core_col, 0.78 + 0.22 * g_pow)
                            ch = "@" if g_pow > 0.70 else ("*" if g_pow > 0.45 else "+")
                            tone = 3
                        elif dn < 0.68:
                            m = (dn - 0.30) / 0.38
                            rgb = _scale_rgb(_lerp_rgb(core_col, pal["nebula_mid"], m), 0.58 + 0.42 * g_pow)
                            sh = clamp(0.24 + g_pow * 0.68 + 0.06 * math.sin(ang * 6.0 - eff_t * 2.0), 0.16, 0.94)
                            ch = ramp_char(state["charset"], sh)
                            tone = 2
                        else:
                            m = (dn - 0.68) / 0.56
                            rgb = _scale_rgb(_lerp_rgb(pal["nebula_mid"], pal["nebula_outer"], m), 0.42 + 0.58 * g_pow)
                            ch = "+" if g_pow > 0.20 else (":" if g_pow > 0.12 else ".")
                            tone = 1
                        buf.put(x, y, ch, tone, rgb)

        for st in state["stars"]:
            if st["sparkle"] <= 0.80:
                continue
            vis = smoothstep(st["appear"] * 0.75, st["appear"] * 0.75 + 0.28, space_mix) * space_alpha
            if vis < 0.48:
                continue
            tw = 0.5 + 0.5 * math.sin(eff_t * st["freq"] + st["phase"])
            if tw <= 0.74:
                continue
            r_now = ((st["rad"] + space_elapsed * 0.075 * st["depth"]) % 1.78) + 0.06
            a_now = st["ang"] + space_elapsed * 0.04 * (st["depth"] - 0.5)
            sx = cx + (math.cos(a_now) * r_now * base_scale) / ASPECT
            sy = cy + math.sin(a_now) * r_now * base_scale
            buf.put(sx, sy, "*", 3, _scale_rgb(pal["glint"], vis))

    if eye_alpha <= 0.02:
        return

    pixel_step_y = 1.0 / (base_scale * zoom)
    iris_blend_fade = 1.0 - smoothstep(11.8, 12.8, cycle)

    for y in range(rows):
        vy = (y - cy) / base_scale
        ey = vy / zoom
        for x in range(cols):
            vx = ((x - cx) * ASPECT) / base_scale
            ex = vx / zoom

            u = ex / eye_rx
            abs_u = abs(u)
            in_horiz = abs_u < 1.0

            y_top = 0.0
            y_bot = 0.0
            if in_horiz:
                arch_base = max(0.0, 1.0 - u * u)
                upper_curve = (arch_base ** 0.78) * (0.64 - 0.06 * u)
                lower_curve = (arch_base ** 0.85) * (0.50 + 0.04 * u)
                close_line = 0.14 * arch_base
                y_top = close_line - (close_line + upper_curve) * openness
                y_bot = close_line + (lower_curve - close_line) * openness

            if in_horiz and y_top < ey < y_bot:
                dx = ex
                dy = ey
                r = math.hypot(dx, dy)
                ang = math.atan2(dy, dx)

                lid_dist_top = ey - y_top
                lid_shadow = 0.58 + 0.42 * smoothstep(0.0, 0.20, lid_dist_top)

                dh1 = math.hypot(dx - hl_center_x, dy - hl_center_y)
                dh2 = math.hypot(dx - 0.135, dy - 0.095)
                is_main_hl = dh1 <= hl_radius
                is_sub_hl = center_pull < 0.45 and dh2 <= 0.032

                if is_main_hl or is_sub_hl:
                    norm_h = (1.0 - dh1 / max(0.001, hl_radius)) if is_main_hl else 0.5
                    h_alpha = eye_alpha * (iris_blend_fade if center_pull > 0.5 else 1.0)
                    if h_alpha > 0.08:
                        ch = "@" if norm_h > 0.52 else ("*" if norm_h > 0.26 else ("+" if norm_h > 0.10 else "."))
                        buf.put(x, y, ch, 3 if norm_h > 0.22 else 2, _scale_rgb(pal["glint"], h_alpha * (0.55 + 0.45 * norm_h)))
                    continue

                if r <= pupil_r:
                    if r >= pupil_r * 0.88 and zoom < 5.5:
                        buf.put(x, y, ".", 0, _scale_rgb(pal["iris_limbal"], 0.55 * eye_alpha))
                    elif space_alpha < 0.04:
                        buf.put(x, y, " ", 0, pal["pupil_void"])
                    continue

                if r <= iris_r:
                    rn = (r - pupil_r) / max(0.001, iris_r - pupil_r)
                    wave_sum = 0.0
                    for iw in state["iris_waves"]:
                        wave_sum += math.sin(ang * iw["freq"] + iw["phase"] + rn * iw["twist"]) * iw["amp"]
                    fine_spokes = 0.16 * math.sin(ang * 34.0 + rn * 5.0 - eff_t * 0.45)
                    fibers = clamp(0.52 + wave_sum + fine_spokes, 0.0, 1.0)
                    collarette = math.exp(-(((rn - 0.28) / 0.17) ** 2))
                    limbal = 1.0 - 0.72 * smoothstep(0.78, 1.0, rn)

                    lum = clamp((0.30 + fibers * 0.42 + collarette * 0.30) * limbal * lid_shadow, 0.14, 0.98)
                    if rn > 0.78:
                        rgb = _lerp_rgb(pal["iris_mid"], pal["iris_limbal"], smoothstep(0.78, 1.0, rn))
                    elif collarette > 0.45:
                        rgb = _lerp_rgb(pal["iris_gold"], pal["iris_core"], clamp(collarette * 0.85 + fibers * 0.2, 0.0, 1.0))
                    else:
                        rgb = _lerp_rgb(pal["iris_mid"], pal["iris_gold"], clamp(fibers * 0.95, 0.0, 1.0))
                    rgb = _scale_rgb(rgb, lid_shadow * eye_alpha)
                    ch = ramp_char(state["charset"], lum)
                    tone = 1 if rn > 0.84 else (3 if (collarette > 0.48 or fibers > 0.74) else 2)
                    buf.put(x, y, ch, tone, rgb)
                    continue

                corner_shade = 1.0 - 0.42 * smoothstep(0.50, 1.0, abs_u)
                vert_shade = 1.0 - 0.20 * smoothstep(0.28, 0.65, abs(ey))
                sclera_val = clamp(0.92 * corner_shade * vert_shade * lid_shadow, 0.26, 0.96)
                rgb = _lerp_rgb(pal["sclera_shadow"], pal["sclera_bright"], sclera_val)
                if u < -0.82:
                    rgb = _lerp_rgb(rgb, pal["caruncle"], smoothstep(-0.82, -0.98, u) * 0.75)
                rgb = _scale_rgb(rgb, eye_alpha)
                ch = ramp_char(state["charset"], clamp(sclera_val * 0.82, 0.18, 0.88))
                buf.put(x, y, ch, 3 if sclera_val > 0.65 else 2, rgb)
                continue

            if zoom > 4.2:
                continue

            rim_thick_top = max(0.055, pixel_step_y * 1.18)
            rim_thick_bot = max(0.045, pixel_step_y * 0.95)
            if abs_u <= 1.03:
                u_c = clamp(u, -1.0, 1.0)
                a_b = max(0.0, 1.0 - u_c * u_c)
                u_crv = (a_b ** 0.78) * (0.64 - 0.06 * u_c)
                l_crv = (a_b ** 0.85) * (0.50 + 0.04 * u_c)
                c_l = 0.14 * a_b
                rim_top = c_l - (c_l + u_crv) * openness
                rim_bot = c_l + (l_crv - c_l) * openness

                if rim_top - rim_thick_top <= ey <= rim_top:
                    if openness < 0.18:
                        ch = ("\\\\" if u < 0.0 else "/") if abs_u > 0.72 else "="
                    else:
                        ch = "/" if u < -0.45 else ("\\\\" if u > 0.45 else "=")
                    buf.put(x, y, ch, 1, _scale_rgb(pal["lid_rim"], eye_alpha * 1.35))
                    continue

                if rim_bot <= ey <= rim_bot + rim_thick_bot:
                    ch = "-" if openness < 0.18 else ("\\\\" if u < -0.48 else ("/" if u > 0.48 else "_"))
                    buf.put(x, y, ch, 1, _scale_rgb(pal["skin_dark"], eye_alpha * 1.15))
                    continue

                if openness > 0.25 and abs_u < 0.90 and (rim_top - rim_thick_top - 0.16) < ey < (rim_top - rim_thick_top):
                    if (x + y) % 3 == 0:
                        ch = "\\\\" if u < -0.22 else ("/" if u > 0.22 else "|")
                        buf.put(x, y, ch, 0, _scale_rgb(pal["lid_rim"], eye_alpha * 1.2))
                        continue

            vig = math.hypot(vx / 1.62, vy / 1.12)
            edge_fade = 1.0 - smoothstep(0.68, 1.10, vig)
            if edge_fade * eye_alpha < 0.08:
                continue

            u_crease = ex / 1.24
            crease_arch = max(0.0, 1.0 - u_crease * u_crease)
            y_crease = -(crease_arch ** 0.72) * (0.76 - 0.05 * u_crease) - 0.06 * (1.0 - openness)
            crease_dist = abs(ey - y_crease)
            on_crease = abs(u_crease) < 0.96 and crease_dist < max(0.048, pixel_step_y * 0.9)

            lower_fold_y = (crease_arch ** 0.85) * 0.68 + 0.12
            on_under_eye = abs(u_crease) < 0.88 and abs(ey - lower_fold_y) < max(0.045, pixel_step_y * 0.85)

            orbital = math.exp(-((ex / 1.05) ** 2) - (((ey + 0.05) / 0.72) ** 2))
            grain = 0.05 * math.sin(x * 1.9 + y * 2.7)
            skin_shade = clamp((0.26 + orbital * 0.46 - ey * 0.12 + grain) * edge_fade, 0.05, 0.82)

            if on_crease:
                buf.put(x, y, "~" if crease_dist < 0.025 else "-", 0, _scale_rgb(pal["skin_dark"], eye_alpha * edge_fade))
            elif on_under_eye:
                buf.put(x, y, ".", 0, _scale_rgb(pal["skin_dark"], eye_alpha * edge_fade * 0.95))
            elif skin_shade * eye_alpha > 0.10:
                skin_col = (
                    _lerp_rgb(pal["skin_mid"], pal["skin_hi"], (skin_shade - 0.48) / 0.34)
                    if skin_shade > 0.48
                    else _lerp_rgb(pal["skin_dark"], pal["skin_mid"], skin_shade / 0.48)
                )
                ch = "+" if skin_shade > 0.62 else ("=" if skin_shade > 0.48 else ("-" if skin_shade > 0.34 else (":" if skin_shade > 0.20 else ".")))
                buf.put(x, y, ch, 1 if skin_shade > 0.45 else 0, _scale_rgb(skin_col, eye_alpha))
`,

  cat: `
def render(t: float, dt: float, cols: int, rows: int, state: dict) -> None:
    buf = state["buf"]
    buf.clear()

    eff_t = t * state["speed"]
    cx = cols * 0.44
    ground_y = rows - 2
    scale = min(cols * ASPECT, rows) / 22.0
    breathe = math.sin(eff_t * 2.2) * 0.35 * scale

    body_cx = cx
    body_cy = ground_y - 5.2 * scale + breathe * 0.4
    body_rx = 7.4 * scale / ASPECT
    body_ry = 5.4 * scale

    head_cx = cx
    head_cy = ground_y - 12.2 * scale + breathe
    head_rx = 6.2 * scale / ASPECT
    head_ry = 4.3 * scale

    for x in range(math.floor(cx - body_rx * 1.4), math.ceil(cx + body_rx * 2.0) + 1):
        buf.put(x, ground_y, "-" if x % 2 == 0 else ".", 0)

    tail_segs = 22
    for s in range(tail_segs + 1):
        u = s / tail_segs
        wave = math.sin(eff_t * 3.1 - u * 4.4) * (1.2 + u * 4.2) * scale
        tx = body_cx + body_rx * 0.75 + u * 10.5 * scale / ASPECT + wave * 0.85
        ty = ground_y - 1.2 * scale - (u ** 0.85) * 11.5 * scale + math.cos(eff_t * 2.4 - u * 3.0) * 0.9 * scale
        thickness = 1 if u > 0.8 else 2
        for ox in range(-thickness, thickness + 1):
            ch = "@" if u > 0.85 else (":" if abs(ox) == thickness else "#")
            buf.put(tx + ox, ty, ch, 3 if u > 0.7 else 2)

    for y in range(max(0, math.floor(body_cy - body_ry - 1)), ground_y):
        for x in range(max(0, math.floor(body_cx - body_rx - 1)), min(cols - 1, math.ceil(body_cx + body_rx + 1)) + 1):
            nx = (x - body_cx) / body_rx
            ny = (y - body_cy) / body_ry
            d = nx * nx * (1.0 + ny * 0.22) + ny * ny
            if d <= 1.0:
                shade = clamp(0.85 - d * 0.55 - nx * 0.15, 0.18, 0.92)
                buf.put(x, y, ramp_char(state["charset"], shade), 1 if d > 0.82 else 2)

    ear_flick = 0.8 if (eff_t % 5.2) > 4.9 else 0.0
    for side in (-1, 1):
        tip_x = head_cx + side * (head_rx * 0.74) + (ear_flick if side == 1 else 0.0)
        tip_y = head_cy - head_ry * 1.65 + (abs(ear_flick) * 0.4 if side == 1 else 0.0)
        base_y = head_cy - head_ry * 0.45
        for y in range(max(0, math.floor(tip_y)), math.ceil(base_y) + 1):
            frac = clamp((y - tip_y) / max(1.0, base_y - tip_y), 0.0, 1.0)
            half_span = frac * 2.8 * scale / ASPECT
            mid_x = tip_x - side * frac * 1.4 * scale / ASPECT
            for x in range(math.floor(mid_x - half_span), math.ceil(mid_x + half_span) + 1):
                inner = abs(x - mid_x) < half_span * 0.48 and frac > 0.35
                buf.put(x, y, ":" if inner else "#", 3 if inner else 2)

    for y in range(max(0, math.floor(head_cy - head_ry - 1)), min(rows - 1, math.ceil(head_cy + head_ry + 1)) + 1):
        for x in range(max(0, math.floor(head_cx - head_rx - 1)), min(cols - 1, math.ceil(head_cx + head_rx + 1)) + 1):
            nx = (x - head_cx) / head_rx
            ny = (y - head_cy) / head_ry
            d = nx * nx + ny * ny
            if d <= 1.0:
                shade = clamp(0.88 - d * 0.52, 0.22, 0.95)
                buf.put(x, y, ramp_char(state["charset"], shade), 1 if d > 0.84 else 2)

    auto_blink = (eff_t % 4.0) > 3.72
    gaze_off = math.sin(eff_t * 0.9) * 0.8
    eye_y = math.floor(head_cy - 0.5 * scale)
    eye_sep = max(3, math.floor(head_rx * 0.42))
    for side in (-1, 1):
        ex = head_cx + side * eye_sep + gaze_off
        if auto_blink:
            buf.put(ex - 1, eye_y, "-", 3)
            buf.put(ex, eye_y, "-", 3)
            buf.put(ex + 1, eye_y, "-", 3)
        else:
            buf.put(ex - 1, eye_y, "(", 3)
            buf.put(ex, eye_y, "@", 3)
            buf.put(ex + 1, eye_y, ")", 3)

    buf.put(head_cx, eye_y + 2, "v", 3)
    buf.put(head_cx - 1, eye_y + 3, "\\\\", 1)
    buf.put(head_cx + 1, eye_y + 3, "/", 1)

    w_bend = math.sin(eff_t * 4.2) * 0.45
    for side in (-1, 1):
        for k in range(1, 6):
            buf.put(head_cx + side * (head_rx * 0.72 + k), eye_y + 1 + w_bend * (k / 5.0), "-", 1)
            buf.put(head_cx + side * (head_rx * 0.72 + k), eye_y + 2 + (1 if k > 3 else 0), "_", 1)
`,

  dog: `
def render(t: float, dt: float, cols: int, rows: int, state: dict) -> None:
    buf = state["buf"]
    buf.clear()

    eff_t = t * state["speed"]
    ground_y = rows - 2
    scale = min(cols * ASPECT, rows) / 22.0
    lift = abs(math.sin(eff_t * 3.4)) * 0.8 * scale

    cx = cols * 0.45
    body_cx = cx + 1.5 * scale / ASPECT
    body_cy = ground_y - 5.8 * scale - lift * 0.85
    body_rx = 9.0 * scale / ASPECT
    body_ry = 4.2 * scale

    head_cx = cx - 6.2 * scale / ASPECT
    head_cy = ground_y - 11.4 * scale - lift
    head_rx = 5.4 * scale / ASPECT
    head_ry = 4.1 * scale

    for x in range(2, cols - 2):
        buf.put(x, ground_y, "_" if x % 4 == 0 else ".", 0)

    wag_swing = math.sin(t * (11.0 * state["speed"])) * 0.95
    for s in range(15):
        u = s / 14.0
        ang = -0.85 + wag_swing * (0.65 + u * 0.65)
        tx = body_cx + body_rx * 0.86 + math.cos(ang) * u * 7.5 * scale / ASPECT
        ty = body_cy - 0.8 * scale + math.sin(ang) * u * 7.5 * scale
        buf.put(tx, ty, "@" if u > 0.7 else "#", 3 if u > 0.55 else 2)
        buf.put(tx + 1, ty, "*" if u > 0.7 else "=", 3 if u > 0.55 else 1)

    for lx_off in (-0.58, -0.22, 0.34, 0.66):
        lx = body_cx + lx_off * body_rx
        leg_bottom = min(ground_y - 1, body_cy + body_ry + 2.2 * scale)
        for y in range(math.floor(body_cy + body_ry * 0.5), math.ceil(leg_bottom) + 1):
            buf.put(lx, y, "|", 1)
            buf.put(lx + 1, y, "#", 1)

    for y in range(max(0, math.floor(body_cy - body_ry - 1)), min(ground_y - 1, math.ceil(body_cy + body_ry + 1)) + 1):
        for x in range(max(0, math.floor(body_cx - body_rx - 1)), min(cols - 1, math.ceil(body_cx + body_rx + 1)) + 1):
            nx = (x - body_cx) / body_rx
            ny = (y - body_cy) / body_ry
            d = nx * nx + ny * ny
            if d <= 1.0:
                is_collar = -0.78 < nx < -0.58
                buf.put(x, y, "=" if is_collar else ramp_char(state["charset"], clamp(0.84 - d * 0.5, 0.2, 0.9)), 3 if is_collar else 2)

    for y in range(max(0, math.floor(head_cy - head_ry - 1)), min(ground_y - 1, math.ceil(head_cy + head_ry + 1)) + 1):
        for x in range(max(0, math.floor(head_cx - head_rx * 1.35)), min(cols - 1, math.ceil(head_cx + head_rx + 1)) + 1):
            nx = (x - head_cx) / head_rx
            ny = (y - head_cy) / head_ry
            d_head = nx * nx + ny * ny
            sx = (x - (head_cx - head_rx * 0.85)) / (head_rx * 0.65)
            sy = (y - (head_cy + head_ry * 0.22)) / (head_ry * 0.52)
            d_snout = sx * sx + sy * sy
            if d_head <= 1.0 or d_snout <= 1.0:
                d = min(d_head, d_snout)
                buf.put(x, y, ramp_char(state["charset"], clamp(0.88 - d * 0.52, 0.22, 0.94)), 1 if d > 0.8 else 2)

    ear_lift = math.sin(eff_t * 6.8) * 0.9
    for ey in range(max(4, math.floor(5.2 * scale))):
        ex = head_cx + head_rx * 0.45 + ey * 0.35 + ear_lift * 0.3
        py = head_cy - head_ry * 0.5 + ey - max(0.0, -ear_lift) * 0.4
        buf.put(ex, py, "#", 1)
        buf.put(ex + 1, py, "%", 1)
        buf.put(ex + 2, py, ":", 0)

    buf.put(head_cx - head_rx * 0.28, head_cy - head_ry * 0.22, "@", 3)
    buf.put(head_cx - head_rx * 1.38, head_cy + head_ry * 0.12, "@", 3)
    if math.sin(eff_t * 6.5) > -0.1:
        tongue_len = 2 if math.sin(eff_t * 6.5) > 0.55 else 1
        for tl in range(1, tongue_len + 1):
            buf.put(head_cx - head_rx * 1.05, head_cy + head_ry * 0.65 + tl, "U" if tl == tongue_len else "|", 3)
`,

  rocket: `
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
                "sp": 5.0 + rng.next() * 18.0,
                "bright": rng.next(),
            }
            for _ in range(42)
        ]
        state["plume"] = [
            {
                "age_off": rng.next(),
                "spread": (rng.next() - 0.5) * 2.0,
                "sp": 1.4 + rng.next() * 2.2,
            }
            for _ in range(32)
        ]
        state["rx"] = cols * 0.5

    eff_t = t * state["speed"]
    cycle = eff_t % 10.0
    is_launching = cycle > 2.8
    star_mult = 2.8 if is_launching else 0.65

    for st in state["stars"]:
        sy = (st["y"] + eff_t * st["sp"] * star_mult) % rows
        ch = "|" if (is_launching and st["sp"] > 14.0) else ("*" if st["bright"] > 0.7 else ".")
        buf.put(st["x"], sy, ch, 2 if st["bright"] > 0.75 else 0)

    target_x = cols * 0.5 + math.sin(eff_t * 1.15) * (cols * 0.10)
    state["rx"] += (target_x - state["rx"]) * (1.0 if t == 0.0 else min(1.0, dt * 7.0))

    if cycle < 2.8:
        ry = rows * 0.50 + math.sin(eff_t * 24.0) * 0.35
    elif cycle < 7.0:
        p = (cycle - 2.8) / 4.2
        ry = rows * 0.50 - p * p * (rows + 14.0)
    else:
        p = (cycle - 7.0) / 3.0
        ry = rows + 10.0 - smoothstep(0.0, 1.0, p) * (rows * 0.50 + 10.0)

    jitter_x = math.sin(eff_t * 46.0) * 0.65 if is_launching else math.sin(eff_t * 30.0) * 0.25
    cx = state["rx"] + jitter_x
    rock_h = max(10, math.floor(rows * 0.54))
    rock_half_w = max(3.6, cols * 0.068)
    nose_y = ry - rock_h * 0.52
    tail_y = ry + rock_h * 0.48

    plume_len = rows * (0.46 if is_launching else 0.24)
    for i, pl in enumerate(state["plume"]):
        age = (eff_t * pl["sp"] + pl["age_off"]) % 1.0
        py = tail_y + 0.5 + age * plume_len
        spread = pl["spread"] * (rock_half_w * 0.42 + age * rock_half_w * 1.55)
        px = cx + spread + math.sin(eff_t * 18.0 + i) * 0.4
        ch = "@" if age < 0.25 else ("#" if age < 0.48 else ("*" if age < 0.72 else (":" if age < 0.88 else ".")))
        tone = 3 if age < 0.32 else (2 if age < 0.65 else (1 if age < 0.85 else 0))
        buf.put(px, py, ch, tone)

    for y in range(math.floor(nose_y), math.ceil(tail_y) + 1):
        ny = clamp((y - nose_y) / max(1.0, tail_y - nose_y), 0.0, 1.0)
        if ny < 0.32:
            half_w = rock_half_w * ((ny / 0.32) ** 0.72)
        else:
            half_w = rock_half_w * (1.0 - (ny - 0.32) * 0.12)
        fin_extra = (((ny - 0.62) / 0.38) * (rock_half_w * 1.05)) if ny > 0.62 else 0.0
        total_half = math.ceil(half_w + fin_extra)

        for dx in range(-total_half, total_half + 1):
            adx = abs(dx)
            if adx <= half_w:
                pd = math.hypot((dx * ASPECT) / (rock_half_w * 0.28), (ny - 0.44) / 0.11)
                if pd < 1.0:
                    buf.put(cx + dx, y, "O" if pd < 0.55 else "o", 3)
                else:
                    cyl = 1.0 - ((adx / max(0.5, half_w)) ** 2)
                    ch = "^" if ny < 0.12 else ramp_char(state["charset"], clamp(0.35 + cyl * 0.58, 0.2, 0.95))
                    buf.put(cx + dx, y, ch, 3 if (ny < 0.22 or cyl > 0.65) else 2)
            elif fin_extra > 0.0 and adx <= half_w + fin_extra:
                buf.put(cx + dx, y, "/" if dx < 0 else "\\\\", 1)
`,

  heart: `
def render(t: float, dt: float, cols: int, rows: int, state: dict) -> None:
    buf = state["buf"]
    buf.clear()

    eff_t = t * state["speed"]
    beat_p = (eff_t * 1.15) % 1.0
    lub = math.exp(-(((beat_p - 0.14) / 0.065) ** 2))
    dub = 0.68 * math.exp(-(((beat_p - 0.32) / 0.075) ** 2))
    pulse = lub + dub
    scale = 1.0 + pulse * 0.18

    cx = cols * 0.5
    cy = rows * 0.52
    radius = min(cols * ASPECT, rows) * 0.44 * scale
    wave_expand = beat_p * 1.55

    for y in range(rows):
        for x in range(cols):
            nx = ((x - cx) * ASPECT) / radius
            ny = -(y - cy) / radius
            a = nx * nx + ny * ny - 1.0
            val = a * a * a - nx * nx * ny * ny * ny

            if val <= 0.0:
                depth = (-val) ** 0.26
                light = clamp(depth * 0.72 + (-nx * 0.24 + ny * 0.28) + pulse * 0.24, 0.14, 1.0)
                ch = ramp_char(state["charset"], light)
                tone = 3 if light > 0.78 else (2 if light > 0.46 else 1)
                buf.put(x, y, ch, tone)
            else:
                ring_scale = 1.0 + wave_expand
                rnx = nx / ring_scale
                rny = ny / ring_scale
                ra = rnx * rnx + rny * rny - 1.0
                r_val = ra * ra * ra - rnx * rnx * rny * rny * rny
                if abs(r_val) < 0.18 and 0.08 < beat_p < 0.88:
                    buf.put(x, y, ":" if beat_p < 0.42 else ".", 1 if beat_p < 0.38 else 0)
                elif val < 0.20 + pulse * 0.28:
                    buf.put(x, y, "+" if val < 0.08 else ".", 1)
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
        leaves = []
        for _ in range(24):
            lx = cols * (0.20 + rng.next() * 0.60)
            ly = rows * (0.12 + rng.next() * 0.72)
            lvy = 1.8 + rng.next() * 2.6
            lph = rng.next() * math.pi * 2.0
            r1 = rng.next()
            if r1 > 0.55:
                lch = "*"
            else:
                r2 = rng.next()
                lch = "," if r2 > 0.3 else "~"
            leaves.append({"x": lx, "y": ly, "vy": lvy, "phase": lph, "ch": lch})
        state["leaves"] = leaves

    direction = -1 if state["direction"] == "left" else 1
    eff_t = t * state["speed"]
    wind = direction * 1.3 + math.sin(eff_t * 1.6) * 0.95

    cx = cols * 0.5
    ground_y = rows - 2

    for x in range(cols):
        hill = 1 if math.sin(x * 0.14) > 0.45 else 0
        buf.put(x, ground_y - hill, "," if x % 3 == 0 else "_", 0)
        if hill:
            buf.put(x, ground_y, ".", 0)

    trunk_top = math.floor(rows * 0.48)
    for y in range(trunk_top, ground_y):
        h_ratio = (ground_y - y) / max(1, ground_y - trunk_top)
        sway = wind * 0.55 * h_ratio * h_ratio
        half = 3 if y >= ground_y - 2 else (2 if y >= ground_y - 5 else 1)
        for dx in range(-half, half + 1):
            ch = "|" if abs(dx) == half else "#"
            buf.put(cx + sway + dx, y, ch, 1 if abs(dx) == 0 else 0)

    lobes = (
        (0.0, -0.22, 0.24, 0.26),
        (-0.15, -0.09, 0.19, 0.21),
        (0.15, -0.10, 0.19, 0.21),
    )
    base_cy = rows * 0.50

    for y in range(1, trunk_top + 3):
        h_factor = clamp((ground_y - y) / rows, 0.0, 1.0)
        row_sway = math.sin(eff_t * 2.2 + y * 0.32) * 0.95 + wind * h_factor * 1.85
        for x in range(1, cols - 1):
            best_d = 9.0
            for ox, oy, rx, ry in lobes:
                nx = (x - (cx + ox * cols + row_sway)) / (cols * rx)
                ny = (y - (base_cy + oy * rows)) / (rows * ry)
                d = nx * nx + ny * ny + math.sin(x * 0.65 + y * 1.05 - eff_t * 1.8) * 0.13
                if d < best_d:
                    best_d = d
            if best_d < 1.0:
                light = clamp(1.05 - best_d * 0.78 - ((y / rows) * 0.22) + math.sin(eff_t * 2.8 + x * 0.35) * 0.10, 0.16, 0.98)
                ch = ramp_char(state["charset"], light)
                tone = 3 if light > 0.72 else (2 if light > 0.42 else 1)
                buf.put(x, y, ch, tone)

    top_leaf_y = math.floor(rows * 0.18)
    span_y = max(4, ground_y - top_leaf_y)
    for i, lf in enumerate(state["leaves"]):
        ly = top_leaf_y + ((lf["y"] + eff_t * lf["vy"]) % span_y)
        lx = (lf["x"] + eff_t * wind * 2.6 + math.sin(eff_t * 2.8 + lf["phase"]) * 2.8) % cols
        buf.put(lx, ly, lf["ch"], 3 if i % 3 == 0 else 2)
`,

  car: `
def render(t: float, dt: float, cols: int, rows: int, state: dict) -> None:
    buf = state["buf"]
    buf.clear()

    direction = -1 if state["direction"] == "left" else 1
    eff_t = t * state["speed"]
    road_y = rows - 3

    for x in range(cols):
        world_x = math.floor((x + eff_t * 4.5 * direction) % 120.0)
        b_height = (2 + ((math.floor(world_x / 5.0) * 3) % 5)) if ((world_x * 7 + 3) % 13 < 4) else 0
        for h in range(1, b_height + 1):
            sy = road_y - 7 - h
            if sy >= 1:
                buf.put(x, sy, "_" if h == b_height else "|", 0)

    for i in range(16):
        sx = (i * 11.7 - eff_t * 2.2 * direction) % cols
        sy = 1 + (i * 3) % max(3, road_y - 10)
        buf.put(sx, sy, "+" if i % 4 == 0 else ".", 0)

    for x in range(cols):
        buf.put(x, road_y + 1, "_", 0)
        dash = math.floor((x + eff_t * 30.0 * direction) % 10.0)
        if dash < 5:
            buf.put(x, road_y, "=", 1)

    car_len = max(24, min(38, math.floor(cols * 0.48)))
    half_l = car_len * 0.5
    car_x = cols * (0.44 - direction * 0.04) + math.sin(eff_t * 1.25) * (cols * 0.08)
    bounce = -0.45 if math.sin(eff_t * 18.0) > 0.7 else 0.0
    wheel_y = road_y - 1.4
    body_base_y = road_y - 2.4 + bounce
    body_h = max(6, math.floor(rows * 0.34))

    beam_len = math.floor(cols * 0.28)
    front_x = car_x + direction * (half_l + 1.0)
    for d in range(beam_len):
        bx = front_x + d * direction
        spread = 0.5 + (d / beam_len) * 3.8
        for dy in range(-math.ceil(spread), math.ceil(spread) + 1):
            dist_n = abs(dy) / (spread + 0.5)
            if dist_n > 1.0:
                continue
            inten = (1.0 - d / beam_len) * (1.0 - dist_n * 0.65)
            ch = "=" if inten > 0.65 else ("-" if inten > 0.38 else ".")
            buf.put(bx, body_base_y - 1.5 + dy, ch, 3 if inten > 0.55 else (1 if inten > 0.25 else 0))

    for p in range(6):
        age = (eff_t * 3.8 + p * 0.166) % 1.0
        ex = car_x - direction * (half_l + 1.5 + age * 14.0)
        ey = body_base_y - age * 2.8 + math.sin(eff_t * 7.0 + p) * 0.45
        buf.put(ex, ey, "o" if age < 0.3 else ("O" if age < 0.65 else "."), 2 if age < 0.35 else 0)

    for dx in range(-math.ceil(half_l), math.ceil(half_l) + 1):
        s = (dx * direction) / half_l
        if abs(s) > 1.0:
            continue
        roof_frac = 0.46
        if -0.68 < s < 0.46:
            ct = (s + 0.68) / 1.14
            roof_frac = 0.46 + math.sin(ct * math.pi) * 0.54
        elif s >= 0.46:
            roof_frac = 0.46 * (1.0 - ((s - 0.46) / 0.54) * 0.38)
        top_y = math.floor(body_base_y - body_h * roof_frac)
        for y in range(top_y, math.floor(body_base_y) + 1):
            is_win = -0.46 < s < 0.28 and y < body_base_y - body_h * 0.46
            is_head = s > 0.86 and body_base_y - 2 <= y <= body_base_y - 1
            is_tail = s < -0.88 and body_base_y - 2 <= y <= body_base_y - 1
            if is_head:
                buf.put(car_x + dx, y, "@", 3)
            elif is_tail:
                buf.put(car_x + dx, y, "*", 3)
            elif is_win:
                buf.put(car_x + dx, y, "_" if y == top_y else "/", 3)
            else:
                shade = clamp(0.85 - abs(s) * 0.35 - ((body_base_y - y) / body_h) * 0.2, 0.25, 0.94)
                buf.put(car_x + dx, y, ramp_char(state["charset"], shade), 3 if y == top_y else 2)

    wheel_r = max(1.5, min(2.3, rows * 0.095))
    spoke_angle = eff_t * 14.0 * direction
    for w_sign in (-0.56, 0.56):
        wx = car_x + w_sign * half_l
        for dy in range(-math.ceil(wheel_r), math.ceil(wheel_r) + 1):
            for dx in range(-math.ceil(wheel_r / ASPECT), math.ceil(wheel_r / ASPECT) + 1):
                d = math.hypot(dx * ASPECT, dy)
                if d > wheel_r + 0.15:
                    continue
                if d > wheel_r - 0.55:
                    buf.put(wx + dx, wheel_y + dy, "O", 2)
                elif d < 0.55:
                    buf.put(wx + dx, wheel_y + dy, "@", 3)
                else:
                    ang = math.atan2(dy, dx * ASPECT) - spoke_angle
                    on_spoke = abs(math.sin(ang * 2.0)) < 0.42
                    buf.put(wx + dx, wheel_y + dy, "+" if on_spoke else ".", 3 if on_spoke else 1)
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
                "sp": 5.0 + rng.next() * 9.0,
                "phase": rng.next() * math.pi * 2.0,
                "big": rng.next() > 0.55,
            }
            for _ in range(26)
        ]

    eff_t = t * state["speed"]
    wind = math.sin(eff_t * 1.1) * 1.1
    denom = max(1, rows - 1)
    for y in range(rows):
        ny = y / denom
        heat_base = ny ** 1.28
        for x in range(cols):
            sx = x + wind * (1.0 - ny) * 3.0
            n1 = math.sin(sx * 0.25 + eff_t * 4.8 + state["col_phase"][x] * 0.3)
            n2 = math.sin(sx * 0.52 - eff_t * 8.4 + y * 0.48)
            n3 = math.cos(sx * 0.16 + y * 0.72 + eff_t * 6.4)
            tongue = math.sin(sx * 0.11 - eff_t * 2.2) * 0.16
            turb = (n1 * 0.42 + n2 * 0.36 + n3 * 0.22) * 0.34 + tongue
            intensity = clamp(heat_base * 1.22 + turb - (1.0 - ny) * 0.18, 0.0, 1.0)
            if intensity > 0.14:
                ch = ramp_char(state["charset"], intensity)
                tone = 3 if intensity > 0.80 else (2 if intensity > 0.54 else (1 if intensity > 0.30 else 0))
                buf.put(x, y, ch, tone)

    for em in state["embers"]:
        ey = (em["y"] - eff_t * em["sp"]) % rows
        ex = (em["x"] + math.sin(eff_t * 3.4 + em["phase"]) * 2.8 + wind * 1.5) % cols
        if ey < rows * 0.78:
            buf.put(ex, ey, "*" if em["big"] else ".", 3 if em["big"] else 2)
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
        count = max(54, math.floor((cols * rows) / 20.0))
        state["drops"] = [
            {
                "x": rng.next() * cols,
                "y": rng.next() * rows,
                "sp": 14.0 + rng.next() * 22.0,
                "depth": rng.next(),
            }
            for _ in range(count)
        ]

    direction = -1 if state["direction"] == "left" else 1
    eff_t = t * state["speed"]
    wind = direction * 4.8
    drop_char = "\\\\" if wind > 1.8 else ("/" if wind < -1.8 else "|")
    step_x = 1 if wind > 1.8 else (-1 if wind < -1.8 else 0)
    ground_y = rows - 1

    for x in range(cols):
        buf.put(x, ground_y, "_", 0)

    for d in state["drops"]:
        y = (d["y"] + eff_t * d["sp"]) % rows
        x = (d["x"] + eff_t * wind * (0.55 + d["depth"] * 0.65)) % cols
        if y >= ground_y - 1.1:
            buf.put(x - 2, ground_y, ".", 1)
            buf.put(x - 1, ground_y, "(", 2)
            buf.put(x, ground_y, "o" if d["depth"] > 0.5 else "v", 3)
            buf.put(x + 1, ground_y, ")", 2)
            buf.put(x + 2, ground_y, ".", 1)
        else:
            ch = drop_char if d["depth"] > 0.62 else ("'" if d["depth"] > 0.28 else ".")
            tone = 3 if d["depth"] > 0.72 else (2 if d["depth"] > 0.34 else 1)
            buf.put(x, y, ch, tone)
            if d["depth"] > 0.68 and y >= 1:
                buf.put((x - step_x) % cols, y - 1, drop_char, 2)
            if d["depth"] > 0.85 and y >= 2:
                buf.put((x - step_x * 2) % cols, y - 2, ":", 1)
`,

  waves: `
def render(t: float, dt: float, cols: int, rows: int, state: dict) -> None:
    buf = state["buf"]
    buf.clear()

    direction = -1 if state["direction"] == "left" else 1
    eff_t = t * state["speed"]

    for x in range(cols):
        bg_y = rows * 0.26 + math.sin(x * 0.13 - eff_t * 1.1 * direction) * (rows * 0.06)
        buf.put(x, bg_y, "~", 0)

    t_spray = math.floor(eff_t * 8.0)
    for x in range(cols):
        w1 = math.sin(x * 0.15 - eff_t * 2.4 * direction) * (rows * 0.14)
        w2 = math.sin(x * 0.29 + eff_t * 1.5 * direction) * (rows * 0.07)
        w3 = math.cos(x * 0.08 - eff_t * 0.95 * direction) * (rows * 0.08)
        surface_y = rows * 0.42 + w1 + w2 + w3

        if w1 < -rows * 0.10 and (x + t_spray) % 4 == 0:
            buf.put(x, surface_y - 1.5, ".", 3)

        for y in range(rows):
            depth = y - surface_y
            if depth < -0.5:
                continue
            if depth < 0.95:
                buf.put(x, y, "^" if abs(w1) > rows * 0.08 else "~", 3)
            else:
                norm = clamp(1.0 - depth / (rows * 0.68), 0.12, 0.94)
                shimmer = math.sin(x * 0.22 - eff_t * 2.8 * direction + y * 0.85) * 0.16
                ch = ramp_char(state["charset"], clamp(norm + shimmer, 0.1, 0.96))
                tone = 2 if depth < 3.2 else (1 if depth < 7.8 else 0)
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
        count = max(85, math.floor((cols * rows) / 13.0))
        state["stars"] = [
            {
                "x": rng.next() * cols,
                "y": rng.next() * rows,
                "phase": rng.next() * math.pi * 2.0,
                "freq": 1.5 + rng.next() * 4.2,
                "drift": 0.45 + rng.next() * 2.2,
                "tier": rng.next(),
            }
            for _ in range(count)
        ]

    eff_t = t * state["speed"]
    for s in state["stars"]:
        sx = (s["x"] - eff_t * s["drift"]) % cols
        sy = s["y"]
        bright = 0.5 + 0.5 * math.sin(eff_t * s["freq"] + s["phase"])
        if bright > 0.88 and s["tier"] > 0.52:
            buf.put(sx, sy, "*", 3)
            if bright > 0.94 and s["tier"] > 0.78:
                buf.put(sx - 1.0, sy, "-", 1)
                buf.put(sx + 1.0, sy, "-", 1)
        elif bright > 0.66 and s["tier"] > 0.28:
            buf.put(sx, sy, "+", 2)
        elif bright > 0.40:
            buf.put(sx, sy, ".", 1)
        else:
            buf.put(sx, sy, ",", 0)

    shoot_cycle = eff_t % 3.8
    if shoot_cycle < 0.85:
        p = shoot_cycle / 0.85
        sx = cols * 0.12 + p * cols * 0.76
        sy = rows * 0.12 + p * rows * 0.48
        buf.put(sx, sy, "@", 3)
        buf.put(sx - 1.2, sy - 0.6, "*", 3)
        buf.put(sx - 2.6, sy - 1.3, "=", 2)
        buf.put(sx - 4.0, sy - 2.0, "-", 1)
        buf.put(sx - 5.4, sy - 2.7, ".", 0)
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
                "offset": rng.next() * (rows + 16),
                "speed": 7.0 + rng.next() * 15.0,
                "len": 6 + math.floor(rng.next() * max(7, rows * 0.62)),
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
            tick = math.floor(eff_t * 9.0 + y * 3 + st["glyph_seed"])
            ch = glyph_pool[(tick + x * 7) % pool_len]
            tone = 3 if k == 0 else (2 if k < st["len"] * 0.34 else (1 if k < st["len"] * 0.72 else 0))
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
        count = max(56, math.floor((cols * rows) / 20.0))
        state["flakes"] = [
            {
                "x": rng.next() * cols,
                "y": rng.next() * rows,
                "sp": 2.6 + rng.next() * 5.0,
                "sway": 1.4 + rng.next() * 3.0,
                "phase": rng.next() * math.pi * 2.0,
                "size": rng.next(),
            }
            for _ in range(count)
        ]

    direction = -1 if state["direction"] == "left" else 1
    eff_t = t * state["speed"]

    for x in range(cols):
        mound = 2 if math.sin(x * 0.16 + 1.0) > 0.1 else 1
        for m in range(mound):
            buf.put(x, rows - 1 - m, "_" if m == mound - 1 else ".", 2 if m == mound - 1 else 1)

    for f in state["flakes"]:
        fy = (f["y"] + eff_t * f["sp"]) % (rows - 1)
        fx = (f["x"] + eff_t * direction * 1.8 + math.sin(eff_t * 1.6 + f["phase"]) * f["sway"]) % cols
        ch = "*" if f["size"] > 0.72 else ("+" if f["size"] > 0.42 else ("o" if f["size"] > 0.2 else "."))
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


def smoothstep(e0: float, e1: float, x: float) -> float:
    t = clamp((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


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
        "color": COLOR_THEME,
        "charset": CHARSET,
        "direction": DIRECTION,
        "aspect": ASPECT,
    }

    if fixed_frames > 0:
        t = 0.0
        for idx in range(fixed_frames):
            render(t, frame_dt, cols, rows, state)
            out = format_frame(state["buf"], color_mode, False, False)
            sys.stdout.write(out + "\\n")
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
