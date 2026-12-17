'use strict';

/**
 * The animation on agent tagging's "Good to know" page in Setup. Nook, the archive, deals three
 * posts through the orchestrator agent to three subagents on a belt. Each thinks for a while,
 * turns its post into a tag, and the tags ride back to Nook. Every loop the belt brings three
 * fresh subagents, since each run's batches go to new ones.
 *
 * It's drawn every frame into the figure's <svg> layers with Nook's rig, which Setup loads when
 * it opens. The page leaves the figure out while Nook is kept still (nook-motion.js).
 */

const SETUP_FIGURE = (() => {
    const DURATION = 7200;
    const NOOK_PT = [54, 92];
    const ORCH_PT = [172, 92];
    const FORK_X = 232;
    const PROP_X = 296;
    const BELT_X = 366;
    const WIN_LEFT = BELT_X - 34;
    const RETURN_Y = 168;
    // Three working slots 44px apart, with room above for the next subagent to queue and below
    // for a finished one to roll out.
    const SLOT_Y = [48, 92, 136];
    const PITCH = 44;
    // When each post leaves Nook, reaches its subagent, starts and stops thinking (morphAt is
    // when it becomes a tag), and leaves and reaches Nook again as a tag. phase offsets the
    // in-eye bead rhythm per slot.
    const BATCH = [
        { icon: 'post', dispatchAt: 1180, arriveAt: 2040, thinkAt: 2220, morphAt: 4140, launchAt: 5300, catchAt: 6220, phase: 0 },
        { icon: 'photo', dispatchAt: 1320, arriveAt: 2140, thinkAt: 2380, morphAt: 4960, launchAt: 5440, catchAt: 6340, phase: 2.1 },
        { icon: 'video', dispatchAt: 1460, arriveAt: 2260, thinkAt: 2440, morphAt: 4760, launchAt: 5560, catchAt: 6440, phase: 4.2 },
    ];
    const THINK_STYLES = ['ponder', 'weigh', 'recall', 'squint', 'double-blink', 'pulse-dots', 'head-cock'];
    return { DURATION, NOOK_PT, ORCH_PT, FORK_X, PROP_X, BELT_X, WIN_LEFT, RETURN_Y, SLOT_Y, PITCH, BATCH, THINK_STYLES };
})();

// Colours come from the theme's custom properties, resolved to rgba so a subagent can fade
// between two of them as it powers on.
function setupFigureColors(el) {
    const style = getComputedStyle(el);
    const ctx = document.createElement('canvas').getContext('2d');
    const rgba = (name, fallback) => {
        ctx.fillStyle = fallback;
        ctx.fillStyle = style.getPropertyValue(name).trim() || fallback;
        const v = ctx.fillStyle;
        if (v.startsWith('#')) return [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16)).concat(1);
        return v.match(/[\d.]+/g).map(Number).concat(1).slice(0, 4);
    };
    const css = ([r, g, b, a]) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${+a.toFixed(3)})`;
    const parts = {
        bg: rgba('--bg-primary', '#ffffff'),
        surface: rgba('--bg-secondary', '#f7f9f9'),
        text: rgba('--text-primary', '#0f1419'),
        muted: rgba('--text-secondary', '#536471'),
        rail: rgba('--input-border', '#cfd9de'),
        accent: rgba('--accent-color', '#1d9bf0'),
    };
    const [r, g, b] = parts.bg;
    const colors = Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, css(v)]));
    colors.light = r * .299 + g * .587 + b * .114 > 150;
    colors.mix = (from, to, t) => {
        const u = Math.max(0, Math.min(1, t));
        return css(parts[from].map((v, i) => v + (parts[to][i] - v) * u));
    };
    return colors;
}

// Draws the figure from Nook's rig, which has to be loaded first: tracks and paths are built on
// the first frame.
function setupFigureRenderer(rig) {
    const F = SETUP_FIGURE;
    const { clamp, lerp, pt, opacityAttr: opAttr, splineTrack, EASING } = rig;
    const smooth = x => rig.smoothstep(0, 1, x);
    const easeIn = t => EASING.heavyIn(clamp(t, 0, 1));
    const easeOut = t => EASING.out(clamp(t, 0, 1));
    const easeInOut = t => EASING.smooth(clamp(t, 0, 1));
    const easeBackOut = t => {
        const u = clamp(t, 0, 1);
        return 1 + 2.70158 * (u - 1) ** 3 + 1.70158 * (u - 1) ** 2;
    };

    // --- Paths: straight runs and rounded elbows, measured so a post can travel along them and
    // the rail behind it can light up exactly as far as it has gone. ---
    function quadSplit(p0, p1, p2, u) {
        const a = [lerp(p0[0], p1[0], u), lerp(p0[1], p1[1], u)];
        const b = [lerp(p1[0], p2[0], u), lerp(p1[1], p2[1], u)];
        return [a, [lerp(a[0], b[0], u), lerp(a[1], b[1], u)]];
    }
    function quadSub(p0, p1, p2, f0, f1) {
        const [a1, m1] = quadSplit(p0, p1, p2, f1);
        if (f0 <= 1e-4) return [p0, a1, m1];
        const t = clamp(f0 / Math.max(1e-6, f1), 0, 1);
        const a0 = [lerp(p0[0], a1[0], t), lerp(p0[1], a1[1], t)];
        const b0 = [lerp(a1[0], m1[0], t), lerp(a1[1], m1[1], t)];
        return [[lerp(a0[0], b0[0], t), lerp(a0[1], b0[1], t)], b0, m1];
    }
    const segLine = (a, b) => ({ a, b, len: Math.hypot(b[0] - a[0], b[1] - a[1]) });
    function segQuad(a, q, b) {
        let len = 0, prev = a;
        for (let i = 1; i <= 8; i++) {
            const p = quadSplit(a, q, b, i / 8)[1];
            len += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
            prev = p;
        }
        return { a, q, b, len };
    }
    const pathLen = segs => segs.reduce((sum, s) => sum + s.len, 0);
    function pathPoint(segs, u) {
        let dist = clamp(u, 0, 1) * pathLen(segs);
        for (const s of segs) {
            if (dist <= s.len || s === segs[segs.length - 1]) {
                const f = s.len ? clamp(dist / s.len, 0, 1) : 0;
                return s.q ? quadSplit(s.a, s.q, s.b, f)[1] : [lerp(s.a[0], s.b[0], f), lerp(s.a[1], s.b[1], f)];
            }
            dist -= s.len;
        }
        return segs[segs.length - 1].b;
    }
    const pathD = segs => `M${pt(...segs[0].a)}` + segs.map(s => (s.q ? `Q${pt(...s.q)} ${pt(...s.b)}` : `L${pt(...s.b)}`)).join('');
    function pathSliceD(segs, u0, u1) {
        const a0 = clamp(u0, 0, 1), a1 = clamp(u1, 0, 1);
        if (a1 - a0 <= .002) return '';
        const total = pathLen(segs);
        const d0 = a0 * total, d1 = a1 * total;
        let acc = 0, d = '';
        for (const s of segs) {
            const sStart = acc, sEnd = acc + s.len;
            acc = sEnd;
            if (sEnd <= d0 || sStart >= d1 || s.len <= 1e-4) continue;
            const f0 = clamp((d0 - sStart) / s.len, 0, 1);
            const f1 = clamp((d1 - sStart) / s.len, 0, 1);
            if (f1 - f0 <= 1e-4) continue;
            if (s.q) {
                const [p0, q, p2] = quadSub(s.a, s.q, s.b, f0, f1);
                d += (d ? '' : `M${pt(...p0)}`) + `Q${pt(...q)} ${pt(...p2)}`;
            } else {
                const p0 = [lerp(s.a[0], s.b[0], f0), lerp(s.a[1], s.b[1], f0)];
                const p1 = [lerp(s.a[0], s.b[0], f1), lerp(s.a[1], s.b[1], f1)];
                d += (d ? '' : `M${pt(...p0)}`) + `L${pt(...p1)}`;
            }
        }
        return d;
    }

    const { FORK_X, PROP_X, WIN_LEFT, RETURN_Y, NOOK_PT, ORCH_PT, BELT_X, SLOT_Y, PITCH, BATCH } = F;
    // Base rails don't overlap, so the grey never paints over a lit stretch.
    const TRUNK = [segLine([78, 92], [142, 92])];
    const STEM = [segLine([196, 92], [FORK_X, 92])];
    const BRANCHES = [
        [segLine([FORK_X, 92], [FORK_X, 58]), segQuad([FORK_X, 58], [FORK_X, 48], [FORK_X + 10, 48]), segLine([FORK_X + 10, 48], [WIN_LEFT, 48])],
        [segLine([FORK_X, 92], [WIN_LEFT, 92])],
        [segLine([FORK_X, 92], [FORK_X, 136]), segLine([FORK_X, 136], [WIN_LEFT, 136])],
    ];
    const POST_PATH = [
        [segLine([72, 92], [FORK_X, 92]), segLine([FORK_X, 92], [FORK_X, 58]), segQuad([FORK_X, 58], [FORK_X, 48], [FORK_X + 10, 48]), segLine([FORK_X + 10, 48], [PROP_X, 48])],
        [segLine([72, 92], [PROP_X, 92])],
        [segLine([72, 92], [FORK_X, 92]), segLine([FORK_X, 92], [FORK_X, 136]), segLine([FORK_X, 136], [PROP_X, 136])],
    ];
    // The dashed return runs down from the fork and back along the bottom into Nook.
    const RETURN_BUS = [
        segLine([FORK_X, 136], [FORK_X, RETURN_Y - 10]),
        segQuad([FORK_X, RETURN_Y - 10], [FORK_X, RETURN_Y], [FORK_X - 10, RETURN_Y]),
        segLine([FORK_X - 10, RETURN_Y], [NOOK_PT[0] + 10, RETURN_Y]),
        segQuad([NOOK_PT[0] + 10, RETURN_Y], [NOOK_PT[0], RETURN_Y], [NOOK_PT[0], RETURN_Y - 10]),
        segLine([NOOK_PT[0], RETURN_Y - 10], [NOOK_PT[0], 106]),
    ];
    const RETURN_ARMS = [
        [segLine([PROP_X, 48], [FORK_X + 10, 48]), segQuad([FORK_X + 10, 48], [FORK_X, 48], [FORK_X, 58]), segLine([FORK_X, 58], [FORK_X, 92])],
        [segLine([PROP_X, 92], [FORK_X, 92])],
        [segLine([PROP_X, 136], [FORK_X, 136])],
    ];
    const RETURN_VERT = [segLine([FORK_X, 92], [FORK_X, 136])];
    const TAG_PATH = [
        [...RETURN_ARMS[0], ...RETURN_VERT, ...RETURN_BUS],
        [...RETURN_ARMS[1], ...RETURN_VERT, ...RETURN_BUS],
        [...RETURN_ARMS[2], ...RETURN_BUS],
    ];
    const RETURN_SPINE_D = pathD(RETURN_BUS);
    const FORK_DIST = FORK_X - 72;
    const POST_LENS = POST_PATH.map(pathLen);
    const BRANCH_LENS = BRANCHES.map(pathLen);
    const ARM_LENS = RETURN_ARMS.map(pathLen);
    const VERT_LEN = pathLen(RETURN_VERT);
    const BUS_LEN = pathLen(RETURN_BUS);
    const TAG_LENS = TAG_PATH.map(pathLen);

    // --- Characters' tracks. Every channel ends where it starts, so the loop has no seam. ---
    // Orchestrator [gazeX, gazeY]: watches the belt, Nook as the posts leave, the subagents as
    // they think, then the tags on their way home.
    const ORCH_GAZE = splineTrack([
        [0, 'hold', 2.3, -1.5], [480, null, 2.6, -.1], [940, 'hold', 2.3, 1.2], [1095, null, 0, .3],
        [1230, 'smooth', -2.2, 0], [1380, null, -1.6, 0], [1620, 'smooth', 2.4, -.9], [1860, null, 2.6, .1],
        [2100, null, 2.4, .9], [2440, 'smooth', 2.35, -.55], [3080, null, 2.45, .1], [3720, null, 2.35, .7],
        [4240, 'smooth', 2.45, -.6], [4820, null, 2.45, .3], [5280, 'hold', 2.3, .2], [5600, null, 1.7, 1.6],
        [5920, null, -.4, 2.1], [6200, 'smooth', -2, .8], [6420, null, -1.9, .05], [6740, 'hold', -1.8, 0],
        [6960, null, .5, -.85], [7140, 'hold', 2.3, -1.5], [F.DURATION, 'hold', 2.3, -1.5],
    ]);
    // [dy, tilt, scaleX, scaleY]: leans toward Nook, pushes right as it deals, perks up at the end.
    const ORCH_BODY = splineTrack([
        [0, 'hold', 0, -1.4, 1, 1], [500, null, .2, 0, 1, 1], [960, null, .4, 1.8, 1.015, .985],
        [1210, 'smooth', .4, -2.2, 1.028, .974], [1620, 'smooth', -1, 3.2, .962, 1.042], [2060, null, -.3, 1.6, .99, 1.012],
        [2420, 'smooth', 0, .2, 1, 1], [3180, null, .25, -.8, 1.006, .994], [3920, null, -.1, .9, .996, 1.005],
        [4980, 'smooth', -.9, 1.3, .974, 1.028], [5300, 'smooth', 0, .2, 1, 1], [5880, null, .6, -.8, 1.014, .986],
        [6180, 'smooth', .8, -1.8, 1.032, .968], [6420, 'out', -1.3, -2.4, .958, 1.046], [6720, 'smooth', -.3, -1.6, .992, 1.008],
        [6940, null, 0, -.8, 1, 1], [7140, 'hold', 0, -1.4, 1, 1], [F.DURATION, 'hold', 0, -1.4, 1, 1],
    ]);
    // [happy, blink]
    const ORCH_EXPR = splineTrack([
        [0, 'hold', 0, 0], [1015, 'hold', 0, 0], [1095, 'land', 0, 1], [1120, 'hold', 0, 1], [1205, 'out', 0, 0],
        [2980, 'hold', 0, 0], [3060, 'land', 0, 1], [3080, 'hold', 0, 1], [3170, 'out', 0, 0],
        [4460, 'hold', 0, 0], [4540, 'land', 0, 1], [4560, 'hold', 0, 1], [4650, 'out', 0, 0],
        [6160, 'hold', 0, 0], [6440, 'smooth', 1, 0], [6740, 'hold', 1, 0], [7000, 'smooth', 0, 0], [F.DURATION, 'hold', 0, 0],
    ]);
    // Nook's body: a bob per post dealt, a squash catching the tags and a happy hop.
    const NOOK_BODY = splineTrack([
        [0, 'hold', 0, 0, 0, 0, 0], [920, 'hold', 0, 0, 0, 0, 0], [1120, 'smooth', -.18, 0, -.024, -.15, -.6],
        [1230, 'snap', .2, 0, .025, .45, 1.8], [1310, null, .05, 0, .006, .18, .7], [1370, 'snap', .22, 0, .026, .48, 1.9],
        [1450, null, .05, 0, .006, .2, .8], [1515, 'snap', .24, 0, .028, .52, 2.1], [1840, 'smooth', 0, 0, 0, 0, 0],
        [5840, 'hold', 0, 0, 0, 0, 0], [6120, 'smooth', -.25, 0, -.028, .14, .6], [6290, 'land', -.78, 0, -.088, -.12, -.9],
        [6500, 'out', 1.05, 0, .092, .2, 1.4], [6720, 'smooth', .36, 0, .034, .08, .5], [6940, null, -.06, 0, -.008, 0, 0],
        [7120, 'hold', 0, 0, 0, 0, 0], [F.DURATION, 'hold', 0, 0, 0, 0, 0],
    ]);
    // [ear, earShift, brow, cheek, smile, footLift]
    const NOOK_FACE = splineTrack([
        [0, 'hold', .45, 0, .2, .3, 3.8, 0], [940, 'hold', .45, 0, .2, .3, 3.8, 0], [1040, null, .78, .08, .32, .35, 4.2, 0],
        [1250, 'smooth', .92, .12, .38, .48, 5, .08], [1390, null, .96, .14, .4, .52, 5.2, .1], [1540, null, 1.02, .16, .42, .56, 5.6, .12],
        [1880, 'smooth', .45, 0, .2, .3, 3.8, 0], [4260, 'hold', .45, 0, .2, .3, 3.8, 0], [4460, 'smooth', .72, .06, .3, .42, 4.8, 0],
        [4780, 'smooth', .45, 0, .2, .3, 3.8, 0], [5880, 'hold', .45, 0, .2, .3, 3.8, 0], [6140, 'smooth', .85, .1, .44, .48, 5.5, 0],
        [6310, 'smooth', .55, .04, .28, .92, 9.5, 0], [6520, 'out', 1.28, .18, .58, 1.48, 15.2, .45], [6760, 'smooth', 1.1, .12, .46, 1.36, 14, .08],
        [7060, 'hold', .45, 0, .2, .3, 3.8, 0], [F.DURATION, 'hold', .45, 0, .2, .3, 3.8, 0],
    ]);
    // [rise, gazeX, lift, slant, widthScale]
    const NOOK_EYE = splineTrack([
        [0, 'hold', 4.1, 1.15, .3, -.04, .98], [1050, 'hold', 4.1, 1.15, .3, -.04, .98], [1240, 'smooth', 4.35, 1.42, .42, -.06, .97],
        [1720, null, 4.28, 1.38, .38, -.05, .98], [2150, 'smooth', 4.1, 1.15, .3, -.04, .98], [3460, 'hold', 4.1, 1.15, .3, -.04, .98],
        [3545, 'land', .45, 1.15, .1, 0, 1.03], [3565, 'hold', .48, 1.15, .1, 0, 1.03], [3665, 'out', 4.12, 1.15, .3, -.04, .98],
        [5680, 'hold', 4.1, 1.15, .3, -.04, .98], [6040, 'smooth', 4.18, .85, -.35, .06, .99], [6220, 'smooth', 3.4, .45, .35, 0, .98],
        [6460, 'out', -.95, .05, 1.95, -.03, .95], [6760, 'hold', -.85, .08, 1.85, -.03, .95], [7060, 'smooth', 4.1, 1.15, .3, -.04, .98],
        [F.DURATION, 'hold', 4.1, 1.15, .3, -.04, .98],
    ]);

    // --- Agents: the ring-and-eyes agent icon. The orchestrator has the full icon with its
    // crescent; subagents are the single ring. Each eye expression (pill, squint slit, blink,
    // happy arch) passes through a tiny bead on its way to another, so none of them snaps. ---
    function agentEye({ cx, cy, r, eyeW, halfSpan0, wScale, happy = 0, blink = 0, slit = 0, dot = 0, squint = 0, tall = 0, dotScale = 1, color }) {
        const effHappy = clamp(happy, 0, 1);
        const effSlit = clamp(slit, 0, 1) * (1 - clamp(effHappy * 2.5, 0, 1));
        const effBlink = clamp(blink, 0, 1) * (1 - clamp(effHappy * 2.5, 0, 1)) * (1 - clamp(effSlit * 2.5, 0, 1));
        const effDot = smooth(clamp(dot, 0, 1));
        let baseSpan = Math.max(.02, halfSpan0 * (1 + .3 * tall) * (1 - .58 * clamp(squint, 0, 1)));
        if (effDot > .001) baseSpan = lerp(baseSpan, .02, effDot);
        const baseSw = eyeW * wScale * lerp(1, dotScale, effDot);
        const stroke = (sw, d) => `<path fill="none" stroke="${color}" stroke-width="${sw.toFixed(2)}" stroke-linecap="round" d="${d}"/>`;
        const pill = (y, hs) => stroke(baseSw, `M${pt(cx, y - hs)}L${pt(cx, y + hs)}`);
        if (effHappy > .001) {
            const MID = .42;
            if (effHappy <= MID) {
                const u = smooth(effHappy / MID);
                return pill(cy - lerp(0, r * .035, u), lerp(baseSpan, .02, u));
            }
            const v = smooth((effHappy - MID) / (1 - MID));
            const aw = lerp(.02, eyeW * .7 * wScale, v);
            const ah = lerp(0, r * .195, v);
            const y = cy - r * .035;
            return stroke(lerp(baseSw, eyeW * .78 * wScale, v), `M${pt(cx - aw, y + ah * .55)}Q${pt(cx, y - ah * 1.15)} ${pt(cx + aw, y + ah * .55)}`);
        }
        if (effSlit > .001) {
            const MID = .44;
            if (effSlit <= MID) return pill(cy, lerp(baseSpan, .02, smooth(effSlit / MID)));
            const v = smooth((effSlit - MID) / (1 - MID));
            const bw = lerp(.02, eyeW * .62 * wScale, v);
            return stroke(lerp(baseSw, eyeW * .74 * wScale, v), `M${pt(cx - bw, cy)}L${pt(cx + bw, cy)}`);
        }
        if (effBlink > .001) {
            const MID = .54;
            if (effBlink <= MID) {
                const u = smooth(effBlink / MID);
                return pill(cy + lerp(0, r * .03, u), lerp(baseSpan, .02, u));
            }
            const v = smooth((effBlink - MID) / (1 - MID));
            const bw = lerp(.02, eyeW * .52 * wScale, v);
            const dip = lerp(0, r * .045, v);
            const y = cy + r * .03;
            return stroke(lerp(baseSw, eyeW * .78 * wScale, v), `M${pt(cx - bw, y - dip * .25)}Q${pt(cx, y + dip)} ${pt(cx + bw, y - dip * .25)}`);
        }
        return pill(cy, baseSpan);
    }

    function agent({
        cx, cy, r = 17, sw = 4, gazeX = 0, gazeY = 0, blink = 0, happy = 0, slit = 0, dot = 0,
        squintL = 0, squintR = 0, tallL = 0, tallR = 0, eyeLiftL = 0, eyeLiftR = 0, dotScaleL = 1, dotScaleR = 1,
        gapMul = 1, tilt = 0, scaleX = 1, scaleY = 1, crescent = false, active = 1, colors,
    }) {
        const strokeCol = colors.mix('muted', 'text', active);
        const eyeCol = colors.mix('muted', 'accent', active);
        const eyeW = r * .21;
        const halfSpan0 = Math.max(.02, (r * .44 - eyeW) * .5);
        // Turning the head foreshortens the eyes toward each other.
        const gNorm = clamp(gazeX / (r * .22), -1.2, 1.2);
        const eyeGap = r * .295 * gapMul * (1 - .045 * gNorm * gNorm);
        const ey = -r * .08 + gazeY;
        const eye = (x, lift, squint, tall, dotScale, wScale) => agentEye({
            cx: x, cy: ey + lift, r, eyeW, halfSpan0, wScale, happy, blink, slit, dot, squint, tall, dotScale, color: eyeCol,
        });
        const eyes = eye(-eyeGap + gazeX, eyeLiftL, squintL, tallL, dotScaleL, 1 - .06 * Math.max(0, -gNorm))
            + eye(eyeGap + gazeX, eyeLiftR, squintR, tallR, dotScaleR, 1 - .06 * Math.max(0, gNorm));
        const crescentNode = crescent
            ? `<circle cx="${(-r * .58 - gazeX * .14).toFixed(2)}" cy="${(-gazeY * .08).toFixed(2)}" r="${(r * .94).toFixed(2)}" fill="${strokeCol}"/>`
                + `<circle r="${(r + sw * .5 + 2).toFixed(2)}" fill="${colors.surface}"/>`
            : '';
        const tr = `translate(${pt(cx, cy)})`
            + (Math.abs(tilt) > .1 ? ` rotate(${tilt.toFixed(2)})` : '')
            + (Math.abs(scaleX - 1) > .002 || Math.abs(scaleY - 1) > .002 ? ` scale(${scaleX.toFixed(3)} ${scaleY.toFixed(3)})` : '');
        return `<g transform="${tr}">${crescentNode}<circle r="${r.toFixed(2)}" fill="${colors.surface}" stroke="${strokeCol}" stroke-width="${sw}"/>${eyes}</g>`;
    }

    // How a subagent thinks: one of seven, picked per slot each loop. Each adds to `cur`,
    // weighted by env so it eases in and out.
    function think(style, thDt, thDur, env, phase, cur) {
        const u = clamp(thDt / Math.max(1, thDur), 0, 1);
        if (style === 'ponder') {
            cur.gx = lerp(cur.gx, .95 + .45 * Math.sin(u * Math.PI * 1.5), env);
            cur.gy += -1.65 * env;
            cur.squintL = Math.max(cur.squintL, .82 * env);
            cur.eyeLiftL += .3 * env;
            cur.tallR = Math.max(cur.tallR, .38 * env);
            cur.eyeLiftR += -.52 * env;
            cur.tilt += (6 + 1.4 * Math.sin(u * Math.PI * 1.8)) * env;
            cur.dy += -.45 * Math.sin(u * Math.PI * 1.8) * env;
        } else if (style === 'weigh') {
            const s1 = smooth((u - .3) / .16);
            const s2 = smooth((u - .68) / .16);
            cur.gx = lerp(cur.gx, lerp(lerp(-1.95, 1.85, s1), -.35, s2), env);
            cur.gy += lerp(-.7, -1.65, s2) * env;
            cur.squintL = Math.max(cur.squintL, .34 * env);
            cur.squintR = Math.max(cur.squintR, .34 * env);
            cur.tilt += lerp(lerp(-4.8, 4.8, s1), -1.5, s2) * env;
        } else if (style === 'recall') {
            const arcU = easeInOut(u / .78);
            const ang = lerp(-2.55, -.55, arcU);
            cur.gx = lerp(cur.gx, 1.95 * Math.cos(ang), env);
            cur.gy += (-1.2 + .85 * Math.sin(ang)) * env;
            cur.squintR = Math.max(cur.squintR, .36 * env);
            cur.eyeLiftL += -.26 * env;
            cur.tilt += lerp(-5, 5.5, arcU) * env;
        } else if (style === 'squint') {
            cur.slit = Math.max(cur.slit, env);
            cur.gapMul = lerp(cur.gapMul, .91, env);
            cur.gx = lerp(cur.gx, -1.65 + .35 * Math.sin(u * Math.PI * 2), env);
            cur.gy += -.25 * env;
            cur.tilt += (-5.6 - 1.1 * Math.sin(u * Math.PI)) * env;
            cur.scX += .03 * env;
            cur.scY -= .03 * env;
        } else if (style === 'double-blink') {
            const shift = smooth((u - .4) / .18);
            cur.gx = lerp(cur.gx, lerp(-1, .7, shift), env);
            cur.gy += -1.45 * env;
            const b1 = u > .2 && u < .34 ? Math.sin(((u - .2) / .14) * Math.PI) : 0;
            const b2 = u > .62 && u < .76 ? Math.sin(((u - .62) / .14) * Math.PI) : 0;
            cur.blink = Math.max(cur.blink, Math.max(b1, b2) * env);
            cur.tilt += lerp(-5.4, 4.6, shift) * env;
        } else if (style === 'pulse-dots') {
            cur.dot = Math.max(cur.dot, env);
            cur.gx = lerp(cur.gx, 0, env);
            cur.gy += -.3 * env;
            const wL = Math.max(0, Math.sin(thDt * .0084 + phase));
            const wR = Math.max(0, Math.sin(thDt * .0084 + phase + Math.PI));
            cur.eyeLiftL += -1.35 * wL * env;
            cur.eyeLiftR += -1.35 * wR * env;
            cur.dotScaleL = lerp(1, 1.24, wL * env);
            cur.dotScaleR = lerp(1, 1.24, wR * env);
            cur.tilt += 3.6 * Math.sin(thDt * .0042 + phase) * env;
        } else if (style === 'head-cock') {
            cur.tallL = Math.max(cur.tallL, .38 * env);
            cur.tallR = Math.max(cur.tallR, .38 * env);
            cur.gx = lerp(cur.gx, -1.7, env);
            cur.gy += -.35 * env;
            cur.tilt += lerp(-9.5, 7.5, smooth((u - .42) / .18)) * env;
            cur.dy += -.55 * Math.sin(u * Math.PI * 2) * env;
        }
    }

    function nook(pose, colors) {
        const tr = rig.bodyTransform(pose.body);
        return `<g transform="translate(${NOOK_PT[0]} ${NOOK_PT[1]}) scale(1.48) translate(-16 -16)">`
            + rig.pocketMaskMarkup(pose.body, pose.face, { bg: colors.surface })
            + (tr ? `<g transform="${tr}">` : '<g>')
            + `<path fill="none" stroke="${colors.text}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" d="${rig.folderPath(pose.face)}"/>`
            + rig.archEyeMarkup(pose.eye, colors.accent)
            + '</g></g>';
    }

    const icon = (name, opts, c) => rig.xdsIcon(name, { backingColor: c.surface, halo: c.surface, haloWidth: 3.2, ...opts });
    const burst = (c, opts) => rig.actionLines({
        lines: rig.burstLines(opts), elapsed: opts.elapsed, start: opts.start, end: opts.end, colors: c,
    });

    // One frame at t ms into the loop, as markup for each layer. styles: each slot's way of
    // thinking this loop.
    return function frame(t, c, styles) {
        const railOp = c.light ? .85 : .72;
        let rails = '', belt = '', win = '', under = '', props = '', fx = '', chars = '';

        // The belt rolls down three slots at the start of each loop: the finished subagents leave
        // at the bottom while three fresh ones come down into the working slots.
        const beltOffset = easeInOut(t / 1080) * 3 * PITCH;
        const beltLeft = BELT_X - 30, beltRight = BELT_X + 30;
        belt += `<rect x="${beltLeft}" width="60" height="184" fill="${c.bg}" opacity="${c.light ? .55 : .42}"/>`;
        for (const x of [beltLeft, beltRight]) belt += `<line x1="${x}" x2="${x}" y2="184" stroke="${c.rail}" stroke-width="1.6"${opAttr(railOp * .65)}/>`;
        for (let ry = (beltOffset % 22) - 22; ry <= 190; ry += 22) {
            belt += `<line x1="${beltLeft + 4}" y1="${ry.toFixed(1)}" x2="${beltRight - 4}" y2="${ry.toFixed(1)}" stroke="${c.rail}" stroke-width="1.1" opacity="${c.light ? .32 : .24}"/>`;
        }
        // k 0..2 are this loop's subagents, rolling into slots 0..2; k 3..5 last loop's, rolling
        // out; k < 0 queue above; k 6 is already below, so the last frame matches the first.
        for (let k = -4; k <= 6; k++) {
            const y = SLOT_Y[0] + (k - 3) * PITCH + beltOffset;
            if (y < -26 || y > 210) continue;
            const cur = {
                gx: 0, gy: 0, dy: 0, happy: 0, blink: 0, slit: 0, dot: 0, squintL: 0, squintR: 0, tallL: 0, tallR: 0,
                eyeLiftL: 0, eyeLiftR: 0, dotScaleL: 1, dotScaleR: 1, gapMul: 1, tilt: 0, scX: 1, scY: 1, active: 0,
            };
            if (k >= 3) {
                cur.happy = 1;
                cur.active = 1 - smooth((y - 138) / 28);
            } else if (k < 0) {
                cur.gy = 1.05;
            } else {
                const item = BATCH[k];
                cur.active = smooth((y - 14) / 30);
                // Wakes and looks left for its post, then back for its smile.
                const wake = smooth((t - (930 + k * 35)) / 310);
                const lookLeft = wake * (1 - smooth((t - (item.morphAt - 140)) / 280));
                cur.gx = -2 * lookLeft;
                cur.gy = lerp(1.05, 0, wake);
                // A damped wobble as the belt stops.
                const stopT = t - (980 + k * 24);
                if (stopT > 0 && stopT < 340) {
                    const u = stopT / 340;
                    const damp = Math.sin(u * Math.PI * 1.5) * (1 - u) ** 1.35;
                    cur.dy += 1.05 * damp;
                    cur.scX += .055 * damp;
                    cur.scY -= .055 * damp;
                }
                // A small welcome as its post arrives.
                const catchDt = t - (item.arriveAt - 60);
                if (catchDt > 0 && catchDt < 280) {
                    const b = Math.sin((catchDt / 280) * Math.PI);
                    cur.tilt -= 2.4 * b;
                    cur.scX -= .03 * b;
                    cur.scY += .035 * b;
                }
                const thinkEnd = item.morphAt - 180;
                const thinkEnv = smooth((t - item.thinkAt) / 240) * (1 - smooth((t - (thinkEnd - 160)) / 170));
                const ahaEnv = smooth((t - (thinkEnd - 25)) / 120) * (1 - smooth((t - (item.morphAt + 10)) / 120));
                if (thinkEnv > .001) think(styles[k], t - item.thinkAt, thinkEnd - item.thinkAt, thinkEnv, item.phase, cur);
                if (ahaEnv > .001) {
                    cur.tallL = Math.max(cur.tallL, .28 * ahaEnv);
                    cur.tallR = Math.max(cur.tallR, .28 * ahaEnv);
                    cur.gy -= .35 * ahaEnv;
                    cur.dy -= .65 * ahaEnv;
                    cur.scX -= .03 * ahaEnv;
                    cur.scY += .04 * ahaEnv;
                }
                // Done: the eyes turn to happy arches with a little hop.
                const mDt = t - item.morphAt;
                if (mDt > -90) {
                    if (mDt < 460) {
                        const pre = mDt < 20 ? Math.sin(clamp((mDt + 90) / 110, 0, 1) * Math.PI) : 0;
                        const pop = mDt >= 10 && mDt < 240 ? Math.sin(clamp((mDt - 10) / 230, 0, 1) * Math.PI) : 0;
                        const setU = clamp((mDt - 240) / 220, 0, 1);
                        const settle = mDt >= 240 ? Math.sin(setU * Math.PI) * (1 - setU) : 0;
                        cur.dy += .65 * pre - 1.55 * pop + .35 * settle;
                        cur.scX += .045 * pre - .062 * pop + .02 * settle;
                        cur.scY += -.045 * pre + .075 * pop - .02 * settle;
                    }
                    cur.happy = smooth((mDt + 20) / 270);
                }
                // A nod as its tag leaves.
                const lDt = t - item.launchAt;
                if (lDt > 0 && lDt < 340) {
                    const w = Math.sin((lDt / 340) * Math.PI);
                    cur.tilt -= 2.8 * w;
                    cur.dy -= .4 * w;
                }
            }
            belt += agent({
                cx: BELT_X, cy: y + cur.dy, r: 12, sw: 3.1, gazeX: cur.gx, gazeY: cur.gy, blink: cur.blink, happy: cur.happy,
                slit: cur.slit, dot: cur.dot, squintL: cur.squintL, squintR: cur.squintR, tallL: cur.tallL, tallR: cur.tallR,
                eyeLiftL: cur.eyeLiftL, eyeLiftR: cur.eyeLiftR, dotScaleL: cur.dotScaleL, dotScaleR: cur.dotScaleR,
                gapMul: cur.gapMul, tilt: cur.tilt, scaleX: cur.scX, scaleY: cur.scY, active: cur.active, colors: c,
            });
        }

        // The working window lights up while this loop's subagents work.
        const winActive = smooth((t - 960) / 300) * (1 - smooth((t - 6500) / 380));
        const winRect = `x="${BELT_X - 34}" y="27" width="68" height="130" rx="14" fill="none"`;
        win += `<rect ${winRect} stroke="${c.rail}" stroke-width="1.6"${opAttr(railOp * .72)}/>`;
        if (winActive > .01) win += `<rect ${winRect} stroke="${c.accent}" stroke-width="2"${opAttr(winActive * .76)}/>`;

        for (const segs of [TRUNK, STEM, ...BRANCHES]) rails += `<path d="${pathD(segs)}" stroke="${c.rail}" stroke-width="2.6"${opAttr(railOp)}/>`;
        rails += `<path d="${RETURN_SPINE_D}" stroke="${c.rail}" stroke-width="2.4" stroke-dasharray="4 5"${opAttr(railOp * .85)}/>`;
        const lit = (segs, u0, u1) => {
            if (u1 - u0 <= .003) return;
            const d = pathSliceD(segs, u0, u1);
            if (d) rails += `<path d="${d}" stroke="${c.accent}" stroke-width="2.6" opacity=".88"/>`;
        };

        // Each post lights the rail just behind it on its way out. The trunk and stem are shared,
        // so they light from the furthest head to the nearest tail.
        let trunkHead = 0, trunkTail = 1, stemHead = 0, stemTail = 1;
        BATCH.forEach((it, i) => {
            const dur = it.arriveAt - it.dispatchAt;
            if (t < it.dispatchAt || t > it.arriveAt + 390) return;
            const head = POST_LENS[i] * easeInOut((t - it.dispatchAt) / dur) + 36 * smooth((t - (it.arriveAt - 180)) / 220);
            const tail = (POST_LENS[i] + 36) * easeInOut((t - (it.dispatchAt + 290)) / (dur + 80));
            trunkHead = Math.max(trunkHead, clamp((head - 6) / 64, 0, 1));
            trunkTail = Math.min(trunkTail, clamp((tail - 6) / 64, 0, 1));
            stemHead = Math.max(stemHead, clamp((head - 124) / 36, 0, 1));
            stemTail = Math.min(stemTail, clamp((tail - 124) / 36, 0, 1));
            lit(BRANCHES[i], clamp((tail - FORK_DIST) / BRANCH_LENS[i], 0, 1), clamp((head - FORK_DIST) / BRANCH_LENS[i], 0, 1));
        });
        lit(TRUNK, trunkTail, trunkHead);
        lit(STEM, stemTail, stemHead);

        // And each tag lights its way back.
        let vertHead = 0, vertTail = 1, spineHead = 0, spineTail = 1;
        BATCH.forEach((it, i) => {
            const dur = it.catchAt - it.launchAt;
            if (t < it.launchAt || t > it.catchAt + 310) return;
            const head = TAG_LENS[i] * easeInOut((t - it.launchAt) / dur);
            const tail = TAG_LENS[i] * easeInOut((t - (it.launchAt + 280)) / dur);
            const arm = ARM_LENS[i];
            lit(RETURN_ARMS[i], clamp(tail / arm, 0, 1), clamp(head / arm, 0, 1));
            if (i < 2) {
                vertHead = Math.max(vertHead, clamp((head - arm) / VERT_LEN, 0, 1));
                vertTail = Math.min(vertTail, clamp((tail - arm) / VERT_LEN, 0, 1));
            }
            const spineStart = i < 2 ? arm + VERT_LEN : arm;
            spineHead = Math.max(spineHead, clamp((head - spineStart) / BUS_LEN, 0, 1));
            spineTail = Math.min(spineTail, clamp((tail - spineStart) / BUS_LEN, 0, 1));
        });
        lit(RETURN_VERT, vertTail, vertHead);
        lit(RETURN_BUS, spineTail, spineHead);

        // Posts travel out, flip into tags in front of their subagent, and the tags travel home.
        // Where a post or tag passes behind Nook or the orchestrator it's drawn underneath them.
        BATCH.forEach((it, i) => {
            const slotY = SLOT_Y[i];
            if (t >= it.dispatchAt && t < it.arriveAt) {
                const u = (t - it.dispatchAt) / (it.arriveAt - it.dispatchAt);
                const [px, py] = pathPoint(POST_PATH[i], easeInOut(u));
                const mk = icon(it.icon, {
                    cx: px, cy: py, size: 18.5 * lerp(.72, 1, easeOut(u / .24)), angle: lerp(-8, 0, u),
                    color: c.text, opacity: smooth(u / .14),
                }, c);
                if (px < 78 || (px > 146 && px < 198)) under += mk;
                else props += mk;
            } else if (t >= it.arriveAt && t < it.launchAt) {
                const flipU = clamp((t - (it.morphAt - 120)) / 240, 0, 1);
                const bobEnv = smooth((t - it.arriveAt) / 180) * (1 - smooth((t - (it.launchAt - 180)) / 180));
                const bob = Math.sin((t - it.arriveAt) * .0085) * lerp(1, .35, smooth(flipU)) * bobEnv;
                if (flipU < .5) {
                    const q = flipU / .5;
                    props += icon(it.icon, {
                        cx: PROP_X, cy: slotY + bob, size: 18.5,
                        scaleX: lerp(1, .08, easeIn(q)), scaleY: lerp(1, 1.14, easeIn(q)), color: c.text,
                    }, c);
                } else {
                    const q = (flipU - .5) / .5;
                    props += icon('tag', {
                        cx: PROP_X, cy: slotY + bob, size: 19,
                        scaleX: lerp(.08, 1, easeBackOut(q)), scaleY: lerp(1.14, 1, easeOut(q)),
                        angle: lerp(-12, 0, easeOut(q)), color: c.accent,
                    }, c);
                }
                fx += burst(c, { cx: PROP_X, cy: slotY, r0: 11.5, r1: 18, angles: [-45, 0, 45, 180], elapsed: t, start: it.morphAt - 15, end: it.morphAt + 300 });
            } else if (t >= it.launchAt && t <= it.catchAt) {
                const u = (t - it.launchAt) / (it.catchAt - it.launchAt);
                const [px, py] = pathPoint(TAG_PATH[i], easeInOut(u));
                const mk = icon('tag', { cx: px, cy: py, size: 19, angle: lerp(0, -10, u), color: c.accent, opacity: 1 - smooth((u - .9) / .1) }, c);
                if (u > .84) under += mk;
                else props += mk;
            }
        });

        const [gazeX, gazeY] = ORCH_GAZE(t);
        const [dy, tilt, scaleX, scaleY] = ORCH_BODY(t);
        const [happy, blink] = ORCH_EXPR(t);
        chars += agent({ cx: ORCH_PT[0] + 3, cy: ORCH_PT[1] + dy, gazeX, gazeY, blink, happy, tilt, scaleX, scaleY, crescent: true, colors: c });
        fx += burst(c, { cx: NOOK_PT[0], cy: NOOK_PT[1], r0: 26, r1: 35, angles: [-72, -35, 42], elapsed: t, start: 6280, end: 6680 });
        chars += nook({ body: NOOK_BODY(t), face: NOOK_FACE(t), eye: NOOK_EYE(t) }, c);

        return { rails, belt, win, under, chars, props, fx };
    };
}

// Each slot's way of thinking for a loop: three different ones, none repeating the slot's last.
// The first loop shows three that read at a glance.
function setupFigureStyles(previous, random = Math.random) {
    if (!previous) return ['pulse-dots', 'squint', 'ponder'];
    const chosen = [];
    for (let slot = 0; slot < 3; slot++) {
        const pool = SETUP_FIGURE.THINK_STYLES.filter(style => !chosen.includes(style) && style !== previous[slot]);
        chosen.push(pool[Math.floor(random() * pool.length)]);
    }
    return chosen;
}

// Plays the figure in `svg` while start()ed. It loads Setup's Nook first if it isn't yet, and
// rereads the theme's colours every loop so a theme change shows up.
function setupTaggingFigure(svg) {
    const layers = Object.fromEntries([...svg.querySelectorAll('[data-layer]')].map(el => [el.dataset.layer, el]));
    let frame = null, colors = null, styles = null;
    let on = false, rafId = 0, t = 0, last = 0;

    function draw() {
        const parts = frame(t, colors, styles);
        for (const [name, markup] of Object.entries(parts)) layers[name].innerHTML = markup;
    }

    function tick(now) {
        rafId = 0;
        if (!on) return;
        t += Math.min(80, now - last);
        last = now;
        if (t >= SETUP_FIGURE.DURATION) {
            t %= SETUP_FIGURE.DURATION;
            styles = setupFigureStyles(styles);
            colors = setupFigureColors(svg);
        }
        draw();
        rafId = requestAnimationFrame(tick);
    }

    return {
        async start() {
            if (on) return;
            on = true;
            if (!window.NookRig) await nookLoad('setup');
            if (!on) return;
            frame ||= setupFigureRenderer(window.NookRig);
            colors = setupFigureColors(svg);
            styles = setupFigureStyles(null);
            t = 0;
            last = performance.now();
            draw();
            rafId = requestAnimationFrame(tick);
        },
        stop() {
            on = false;
            if (rafId) cancelAnimationFrame(rafId);
            rafId = 0;
        },
    };
}

// The figure's player for each <svg>, so the page's x-effect starts and stops the same one.
const setupTaggingFigures = new WeakMap();
function playSetupTaggingFigure(svg, playing) {
    if (!setupTaggingFigures.has(svg)) setupTaggingFigures.set(svg, setupTaggingFigure(svg));
    const figure = setupTaggingFigures.get(svg);
    if (playing) figure.start();
    else figure.stop();
}
