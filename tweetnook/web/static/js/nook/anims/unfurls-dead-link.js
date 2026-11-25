'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const unfurls = node ? require('./families/unfurls.js') : root.NookFamilies['unfurls'];
    rig.defineAnim(factory(rig, unfurls), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, unfurls) {
    // Unfurls 5 — Fail State (Dead Link Snaps in Two):
    // Deep crouch keeps crisp daylight above Nook's brow throughout the strain and crack.
    // A bare XDS chain link glides in; Nook coils and flicks to unfurl it — the link shudders
    // taut for a beat and CRACKS cleanly into its exact XDS left & right broken halves! Both
    // halves spring cleanly apart inside the sky (well clear of the rounded tile corners),
    // then tumble off-screen as Nook glances left->right with a wry frown and blinks it off.
    // Exact shared seam at LOOP_START = 540ms with all 5 Unfurls variants.
    const { LOOP_START, BASE_BODY, BASE_FACE, BASE_EYE } = unfurls;
    const PERIOD = 3500;
    const LOOP_END = LOOP_START + PERIOD; // 4040
    const LOOP = [LOOP_START, LOOP_END];
    const DURATION = LOOP_END + 900;      // 4940

    // Exact canonical XDS icon-link subpaths decomposed along the real joint:
    // Left half keeps the entire intact center connector bar (M17 11v2H7v-2z);
    // Right half is the clean detached right C-loop (M21 12...).
    // Together at intact coordinates they are pixel-identical to rig.XDS_ICONS.link.
    const LINK_LEFT_D = 'M1 12a7 7 0 0 1 7-7h2v2H8a5 5 0 1 0 0 10h2v2H8a7 7 0 0 1-7-7M17 11v2H7v-2z';
    const LINK_RIGHT_D = 'M21 12a5 5 0 0 0-5-5h-2V5h2a7 7 0 1 1 0 14h-2v-2h2a5 5 0 0 0 5-5';
    const LEFT_OX = 8.5;
    const RIGHT_OX = 18.5;

    function renderHalfLink(d, {
        cx, cy, ox = 12, oy = 12, size = 8.2, angle = 0, scaleX = 1, scaleY = 1, color, halo, opacity = 1,
    }) {
        if (opacity <= 0.01) return '';
        const s = size / 22;
        const sx = s * scaleX;
        const sy = s * scaleY;
        const thickSw = (0.34 / s).toFixed(2);
        const haloSw = ((1.15 + 0.34) / s).toFixed(2);
        const tr = `translate(${cx.toFixed(2)} ${cy.toFixed(2)})`
            + (angle ? ` rotate(${angle.toFixed(2)})` : '')
            + ` scale(${sx.toFixed(4)} ${sy.toFixed(4)})`
            + ` translate(${(-ox).toFixed(2)} ${(-oy).toFixed(2)})`;
        const op = opacity < 1 ? ` opacity="${Math.max(0, Math.min(1, opacity)).toFixed(3)}"` : '';
        const bgNode = halo
            ? `<path fill="${halo}" stroke="${halo}" stroke-width="${haloSw}" stroke-linejoin="round" stroke-linecap="round" d="${d}"/>`
            : '';
        return `<g transform="${tr}"${op}>${bgNode}<path fill="${color}" stroke="${color}" stroke-width="${thickSw}" stroke-linejoin="round" stroke-linecap="round" d="${d}"/></g>`;
    }

    // Local loop clock p in [0..3500ms]:
    //   0..660:    bare chain link glides in cleanly from right
    //   660..1020: Nook coils & snaps upward -> link shudders taut & CRACKS cleanly in two!
    //   1020..2360: Startled recoil -> wry frown watching both broken halves separate & tumble
    //   2360..3500: Quick blink shake-off -> back to ready BASE
    const CYCLE_BODY = [
        [0, null, ...BASE_BODY],
        [340, 'out', -1.88, -0.08, -0.098, 0.36, 1.8],
        [670, 'smooth', -2.04, -0.42, -0.114, -0.08, -0.4],
        [870, 'in', -2.48, -0.50, -0.162, -0.42, -2.4],
        [1020, 'snap', -1.54, -0.35, -0.070, 0.60, 3.2],
        [1240, 'snap', -2.36, -0.66, -0.148, -0.56, -3.4],
        [1680, 'smooth', -2.44, -0.56, -0.156, -0.34, -2.2],
        [2320, 'smooth', -2.42, -0.52, -0.154, -0.26, -1.8],
        [2680, 'in', -2.20, -0.48, -0.132, -0.14, -0.8],
        [3020, 'backOut', -1.90, -0.44, -0.100, -0.06, -0.4],
        [PERIOD, 'smooth', ...BASE_BODY],
    ];
    const CYCLE_FACE = [
        [0, null, ...BASE_FACE],
        [355, 'out', 0.88, 0.28, 0.28, 0.40, 4, 0, 0],
        [685, 'smooth', 0.76, 0.14, 0.22, 0.42, 5, 0, 0],
        [880, 'in', 0.18, -0.20, -0.22, 0.30, 3, 0, 0],
        [1035, 'snap', 1.22, 0.24, 0.60, 0.62, 7, 0.50, 0],
        [1255, 'snap', 1.08, -0.32, 0.48, 0.04, 0, 0.28, 0.25],
        [1695, 'in', -0.84, -0.28, -0.54, -0.34, -5, 0, 0.86],
        [2335, 'smooth', -0.82, -0.26, -0.50, -0.32, -5, 0, 0.84],
        [2700, 'smooth', 0.12, -0.04, -0.08, 0.08, 1, 0, 0.22],
        [3040, 'backOut', 0.74, 0.12, 0.22, 0.40, 4, 0, 0],
        [PERIOD, 'smooth', ...BASE_FACE],
    ];
    const CYCLE_EYE = [
        [0, null, ...BASE_EYE],
        [345, 'out', 4.38, 1.45, 0.96, -0.10, 0.96],
        [670, 'smooth', 4.34, 0.44, 1.10, -0.04, 0.97],
        [870, 'in', 2.36, 0.28, 0.74, 0, 1.02],
        [1025, 'snap', 4.58, 0.24, 1.24, -0.08, 0.95],
        [1245, 'snap', 4.48, -0.62, 0.96, -0.14, 0.94],
        [1685, 'in', 1.56, -0.45, 0.60, -0.30, 1.03],
        [2060, 'smooth', 1.54, 0.58, 0.60, -0.26, 1.03],
        [2340, 'smooth', 1.52, 0.25, 0.58, -0.28, 1.03],
        [2685, 'in', 0.42, 0.25, 0.44, 0, 1.04],
        [3025, 'backOut', 4.34, 0.82, 0.86, -0.06, 0.97],
        [PERIOD, 'smooth', ...BASE_EYE],
    ];

    const TRACKS = unfurls.poseTracks(
        { body: CYCLE_BODY, face: CYCLE_FACE, eye: CYCLE_EYE },
        unfurls.haltOutro(LOOP_END, DURATION),
    );

    return {
        id: 'unfurls-dead-link',
        family: 'Unfurls',
        variant: 'Fail State: Broken Link Snap',
        order: 254,
        description: 'A bare XDS chain link shudders taut and snaps cleanly into two broken halves on Nook’s unfurl flick, tumbling apart off-screen while Nook recoils with a wry frown and blinks it off.',
        duration: DURATION,
        keyTimes: [0, 540, 1140, 1740, 2240, 2740, 3340, 4040, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { unfurl: LOOP_START, done: LOOP_END },
        render(elapsed, colors, rig) {
            const { clamp, lerp, EASING } = rig;
            const { body, face, eye } = rig.loopPoseAt(elapsed, LOOP, TRACKS);

            let behindItems = '';
            let overlay = '';

            if (elapsed > LOOP_START && elapsed < LOOP_END) {
                const p = (elapsed - LOOP_START) % PERIOD;

                // Phase A: Intact XDS chain link glides in high and coils down (60..890ms)
                if (p > 60 && p < 890) {
                    let cx = 18.8, cy = 4.75, angle = 0, sx = 1, sy = 1, op = 1;
                    if (p < 650) {
                        const u = (p - 60) / 590;
                        cx = lerp(34.6, 18.8, EASING.out(u));
                        cy = 4.75 - 0.80 * Math.sin(Math.PI * u);
                        angle = lerp(-12, 0, EASING.out(u));
                        op = clamp((p - 60) / 95, 0, 1);
                    } else {
                        const u = (p - 650) / 240;
                        cy = lerp(4.75, 5.45, EASING.in(u));
                        sx = lerp(1.0, 0.92, u);
                        sy = lerp(1.0, 1.06, u);
                    }
                    behindItems += rig.xdsIcon('link', {
                        cx, cy, size: 8.2, scaleX: sx, scaleY: sy, angle,
                        color: colors.text, thicken: 0.34, halo: colors.bg, haloWidth: 1.15, opacity: op,
                    });
                }

                // Sharp snap impact burst right at the right-loop break joint (1005..1245ms)
                if (p > 1005 && p < 1255) {
                    const rays = rig.burstLines({
                        cx: 19.8, cy: 4.8, r0: 1.3, r1: 3.7,
                        angles: [-32, 0, 32],
                    });
                    overlay += rig.actionLines({
                        lines: rays, elapsed: p, start: 1005, end: 1245, colors, opacity: 0.95, stagger: 12,
                    });
                }

                // Phase B: Taut pull at the right joint (890..1010ms) -> clean snap separation where the
                // left half keeps the intact center bar and the right C-loop pops free (1010..2480ms)
                if (p >= 890 && p < 2480) {
                    const linkS = 8.2 / 22;
                    let lx, ly, lAng, rx, ry, rAng, sx = 1, sy = 1, op = 1;
                    if (p < 1010) {
                        const u = (p - 890) / 120;
                        const eo = EASING.out(u);
                        const pull = EASING.in(u);
                        const shudder = 0.24 * Math.sin(u * Math.PI * 4);
                        sx = lerp(0.92, 1.03, eo);
                        sy = lerp(1.06, 0.97, eo);
                        ly = lerp(5.45, 4.75, eo);
                        ry = ly;
                        lx = 18.8 + (LEFT_OX - 12) * linkS * sx - 0.35 * pull + shudder;
                        rx = 18.8 + (RIGHT_OX - 12) * linkS * sx + 0.65 * pull + shudder;
                        lAng = -3.5 * pull;
                        rAng = 4.5 * pull;
                    } else if (p < 1480) {
                        const u = (p - 1010) / 470;
                        const e = EASING.out(u);
                        const rel = clamp((p - 1010) / 140, 0, 1);
                        sx = lerp(1.03, 1.0, EASING.out(rel));
                        sy = lerp(0.97, 1.0, EASING.out(rel));
                        const xL0 = 18.8 + (LEFT_OX - 12) * linkS * 1.03 - 0.35;
                        const xR0 = 18.8 + (RIGHT_OX - 12) * linkS * 1.03 + 0.65;
                        lx = lerp(xL0, 10.6, e);
                        ly = lerp(4.75, 5.15, e) - 0.95 * Math.sin(Math.PI * u);
                        lAng = lerp(-3.5, -24, e);
                        rx = lerp(xR0, 25.0, e);
                        ry = lerp(4.75, 5.15, e) - 1.00 * Math.sin(Math.PI * u);
                        rAng = lerp(4.5, 34, e);
                    } else if (p < 2020) {
                        const u = (p - 1480) / 540;
                        const es = EASING.smooth(u);
                        lx = lerp(10.6, 9.6, es);
                        ly = 5.15 + 0.30 * u;
                        lAng = lerp(-24, -32, u);
                        rx = lerp(25.0, 25.9, es);
                        ry = 5.15 + 0.30 * u;
                        rAng = lerp(34, 44, u);
                    } else {
                        const u = (p - 2020) / 460;
                        const ei = EASING.in(u);
                        lx = lerp(9.6, -5.5, ei);
                        ly = lerp(5.45, 7.6, ei);
                        lAng = lerp(-32, -98, ei);
                        rx = lerp(25.9, 37.5, ei);
                        ry = lerp(5.45, 7.8, ei);
                        rAng = lerp(44, 110, ei);
                        op = clamp((2480 - p) / 90, 0, 1);
                    }
                    behindItems += renderHalfLink(LINK_LEFT_D, {
                        cx: lx, cy: ly, ox: LEFT_OX, oy: 12, size: 8.2, angle: lAng,
                        scaleX: sx, scaleY: sy, color: colors.text, halo: colors.bg, opacity: op,
                    });
                    behindItems += renderHalfLink(LINK_RIGHT_D, {
                        cx: rx, cy: ry, ox: RIGHT_OX, oy: 12, size: 8.2, angle: rAng,
                        scaleX: sx, scaleY: sy, color: colors.text, halo: colors.bg, opacity: op,
                    });
                }
            }

            const underlay = behindItems ? behindItems + rig.pocketMaskMarkup(body, face, colors) : '';

            return rig.composeSvg({
                colors,
                pose: { body, face, eye },
                underlay,
                overlay,
                shadow: null,
            });
        },
    };
});
