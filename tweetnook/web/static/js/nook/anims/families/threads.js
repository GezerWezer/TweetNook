'use strict';
// The thread-expansion family: Nook's tile (threads-pull*) and the post-queue tile above it
// (threads-pull*-top). Every clip loops from the same seam pose at LOOP_START, so variants swap
// at any cycle end and each -top companion stays in step with its bottom clip.
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../../rig.js') : root.NookRig;
    rig.defineFamily('threads', factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    const LOOP_START = 680;

    // Exact shared waiting seam pose across all threads-pull-* variants.
    const SEAM_BODY = [-0.36, -0.75, -0.045, -0.52, -2.2];

    const SEAM_FACE = [0.35, -0.08, 0.18, 0.18, 2, 0];

    const SEAM_EYE = [3.95, 0.72, 0.72, -0.10, 0.98];

    // Intro (0..680ms): Nook crouches eagerly watching the wooden-flange thread spool unroll
    // straight down from beneath the first post into clear sky, then catches it behind its brow.
    const INTRO_BODY = [
        [0, null, 0, 0, 0, 0, 0],
        [170, 'out', -0.45, -0.12, -0.042, 0.22, 1.0],
        [380, 'smooth', -0.82, -0.18, -0.068, 0.36, 1.6],
        [525, 'snap', -0.68, -0.35, -0.078, -0.22, -1.0],
        [LOOP_START, 'smooth', ...SEAM_BODY],
    ];

    const INTRO_FACE = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [180, 'out', 0.78, 0.12, 0.26, 0.28, 3, 0],
        [390, 'smooth', 0.96, 0.18, 0.30, 0.45, 5, 0.28],
        [535, 'snap', 0.58, 0.06, 0.62, 0.52, 6, 0],
        [LOOP_START, 'smooth', ...SEAM_FACE],
    ];

    const INTRO_EYE = [
        [0, null, 4, 0, 0, 0, 1],
        [170, 'out', 4.34, 0.72, 0.80, -0.12, 0.98],
        [380, 'smooth', 4.44, 0.88, 0.88, -0.14, 0.97],
        [525, 'snap', 2.45, 0.82, 0.72, -0.10, 0.99],
        [LOOP_START, 'smooth', ...SEAM_EYE],
    ];

    // The thread: an accent stroke as thick as Nook's own lines.
    function threadPath(d, colors, opacity = 1) {
        const opAttr = opacity < 0.999 ? ` opacity="${opacity.toFixed(3)}"` : '';
        return `<path fill="none" stroke="${colors.accent}" stroke-width="2.10" stroke-linecap="round"${opAttr} d="${d}"/>`;
    }

    // Control points of the thread from (x0, y0) to (x1, y1): an S-curve whose two bulges grow with
    // slack and a sideways push (the far bulge moves back by pushBack), easing off on short spans.
    function cordControls(x0, y0, x1, y1, slack, push = 0, pushBack = 0) {
        const dx = x1 - x0;
        const dy = y1 - y0;
        const len = Math.max(0.1, Math.hypot(dx, dy));
        const nx = -dy / len;
        const ny = dx / len;
        const bulge1 = (2.15 * slack + push) * Math.min(1, len / 11);
        const bulge2 = (-1.55 * slack - pushBack) * Math.min(1, len / 11);
        return [
            x0 + dx * 0.34 + nx * bulge1,
            y0 + dy * 0.34 + ny * bulge1,
            x0 + dx * 0.68 + nx * bulge2,
            y0 + dy * 0.68 + ny * bulge2,
        ];
    }

    function cordMarkup({ x0, y0, x1, y1, slack = 1, push = 0, pushBack = 0, colors, opacity = 1 }) {
        if (opacity <= 0.01) return '';
        const [c1x, c1y, c2x, c2y] = cordControls(x0, y0, x1, y1, slack, push, pushBack);
        return threadPath(`M${rig.pt(x0, y0)}C${rig.pt(c1x, c1y)} ${rig.pt(c2x, c2y)} ${rig.pt(x1, y1)}`, colors, opacity);
    }

    // The point at s (0..1, or a little past either end) along the thread with no push.
    function cordPoint(x0, y0, x1, y1, slack, s) {
        const [c1x, c1y, c2x, c2y] = cordControls(x0, y0, x1, y1, slack);
        const mt = 1 - s;
        return [
            mt * mt * mt * x0 + 3 * mt * mt * s * c1x + 3 * mt * s * s * c2x + s * s * s * x1,
            mt * mt * mt * y0 + 3 * mt * mt * s * c1y + 3 * mt * s * s * c2y + s * s * s * y1,
        ];
    }

    // Classic upright wooden-flange thread spool (bobbin) with scrolling wound-thread wraps
    // so it reads unmistakably as a spool of thread at both 116px and 28px.
    function spoolMarkup({ cx, cy, tilt = 0, rollPhase = 0, colors }) {
        const tr = `translate(${cx.toFixed(2)} ${cy.toFixed(2)})` + (tilt ? ` rotate(${tilt.toFixed(1)})` : '');
        const phase = ((rollPhase % 1) + 1) % 1;
        const wrapParts = [];
        for (let i = 0; i < 3; i++) {
            const wy = -2.25 + ((i + phase) / 3) * 4.50;
            wrapParts.push(`M-2.10 ${(wy + 0.30).toFixed(2)}L2.10 ${(wy - 0.30).toFixed(2)}`);
        }
        const flangesD = 'M-3.15 -3.28L3.15 -3.28Q3.65 -3.28 3.65 -2.78L3.65 -2.42Q3.65 -1.96 2.75 -1.92L-2.75 -1.92Q-3.65 -1.96 -3.65 -2.42L-3.65 -2.78Q-3.65 -3.28 -3.15 -3.28Z'
            + 'M-2.75 1.92L2.75 1.92Q3.65 1.96 3.65 2.42L3.65 2.78Q3.65 3.28 3.15 3.28L-3.15 3.28Q-3.65 3.28 -3.65 2.78L-3.65 2.42Q-3.65 1.96 -2.75 1.92Z';
        return `<g transform="${tr}">`
            + `<rect x="-2.48" y="-2.22" width="4.96" height="4.44" rx="0.40" fill="${colors.accent}" stroke="${colors.bg}" stroke-width="1.45" paint-order="stroke"/>`
            + `<path fill="none" stroke="${colors.bg}" stroke-width="0.62" stroke-linecap="round" d="${wrapParts.join('')}"/>`
            + `<path fill="${colors.text}" stroke="${colors.bg}" stroke-width="0.80" stroke-linejoin="round" paint-order="stroke" d="${flangesD}"/>`
            + '</g>';
    }

    function renderSpoolDrop(t, t0, t1, topX, slotX, slotY, colors, rig) {
        const { clamp, lerp, EASING } = rig;
        const p = clamp((t - t0) / (t1 - t0), 0, 1);
        let sx, sy, tilt, rollPhase, catchQ = 0;
        if (p < 0.72) {
            const q = EASING.out(p / 0.72);
            sx = lerp(topX - 0.5, 20.8, q);
            sy = lerp(-3.0, 4.4, q);
            tilt = Math.sin(q * Math.PI * 1.6) * 11 - 7;
            rollPhase = q * 2.4;
        } else {
            catchQ = EASING.in((p - 0.72) / 0.28);
            sx = lerp(20.8, slotX, catchQ);
            sy = lerp(4.4, slotY + 5.2, catchQ);
            tilt = lerp(-7, 0, catchQ);
            rollPhase = 2.4 + catchQ * 1.1;
        }
        const attachX = sx + 2.10 * (1 - catchQ);
        const attachY = sy - 0.35 * (1 - catchQ);
        const c1x = topX + 0.15;
        const c1y = lerp(-1.6, attachY, 0.42);
        const c2x = attachX + 0.40 * (1 - catchQ);
        const c2y = lerp(-1.6, attachY, 0.76);
        const cordD = `M${rig.pt(topX, -1.6)}C${rig.pt(c1x, c1y)} ${rig.pt(c2x, c2y)} ${rig.pt(attachX, attachY)}`;
        return threadPath(cordD, colors)
            + spoolMarkup({ cx: sx, cy: sy, tilt, rollPhase, colors });
    }

    // The thread comes free of the finished post from `at`: its top end slides down to the slot
    // as it fades.
    function releaseCord(u, at, { colors, rig, topX, topY, slotX, slotY }) {
        const { clamp, lerp, EASING } = rig;
        const p = EASING.in((u - at) / 220);
        return cordMarkup({
            x0: lerp(topX, slotX, p),
            y0: lerp(topY, slotY + 1.4, p),
            x1: slotX,
            y1: slotY + 1.4,
            slack: lerp(0.42, 0.08, p),
            colors,
            opacity: clamp(1 - (p - 0.68) / 0.32, 0, 1),
        });
    }

    // The next post's spool drops from dropAt (380ms) and Nook catches it; the thread then slackens
    // onto the seam by `period`. Times stay absolute so each variant computes what it did inline.
    function nextSpool(u, dropAt, period, { colors, rig, topX, topY, slotX, slotY }) {
        const { lerp, EASING } = rig;
        let behind = '';
        if (u >= dropAt && u < dropAt + 380) {
            behind = renderSpoolDrop(u, dropAt, dropAt + 380, topX, slotX, slotY, colors, rig);
        } else if (u >= dropAt + 380) {
            const p = EASING.smooth((u - (dropAt + 380)) / (period - (dropAt + 380)));
            behind = cordMarkup({ x0: topX, y0: topY, x1: slotX, y1: slotY + 1.4, slack: lerp(0.0, 1.0, p), colors });
        }
        const catchBurst = rig.burstLines({ cx: 21.8, cy: 7.4, r0: 1.5, r1: 3.4, angles: [-48, 0, 46] });
        const overlay = rig.actionLines({ lines: catchBurst, elapsed: u, start: dropAt + 350, end: dropAt + 505, colors, stagger: 12 });
        return { behind, overlay };
    }

    // How a pull that succeeds ends, from `at`: the thread comes free of the finished post with a
    // sparkle (its first angle `sparkleAngle`), then the next post's spool drops in.
    function finishPull(u, at, period, scene, sparkleAngle = 12) {
        const { colors, rig, remaining } = scene;
        const { clamp } = rig;
        let behind = '';
        let overlay = '';
        if (u < at + 220) {
            behind = releaseCord(u, at, scene);
        } else if (remaining > 1) {
            ({ behind, overlay } = nextSpool(u, at + 320, period, scene));
        }
        if (u > at && u < at + 360) {
            const spU = (u - at) / 360;
            const env = Math.sin(spU * Math.PI);
            overlay += rig.sparkleMarkup({
                cx: 26.2,
                cy: 6.2 - spU * 0.7,
                size: 0.70 + 1.35 * env,
                angle: sparkleAngle + spU * 38,
                color: colors.accent,
                halo: colors.bg,
                opacity: clamp(env * 1.15, 0, 1),
            });
        }
        return { behind, overlay };
    }

    // A threads-pull* module from its spec. Every variant shares the intro (Nook catches the first
    // post's spool), the outro (the thread comes free as Nook settles) and the framing: the thread
    // and whatever rides it draw behind the pocket mask, so they tuck behind Nook's brow.
    // spec.cycle(u, scene) draws the loop, from u, the time into it, and returns { behind, overlay }.
    // The scene holds colors, rig, the pose (body, face, eye), the thread's top end (topX, topY),
    // the slot it runs into (slotX, slotY, pinned to the body) and `remaining` (default 4).
    function pullAnim(spec) {
        const { tracks, cycle } = spec;
        const [, loopEnd] = spec.loop;
        spec.render = function render(elapsed, colors, rig, { remaining: queued }) {
            const remaining = queued ?? 4;
            const { clamp, lerp, EASING } = rig;
            const { body, face, eye } = rig.loopPoseAt(elapsed, spec.loop, tracks);
            const topX = 22.8;
            const topY = -1.6;
            const [slotX, slotY] = rig.worldPoint(body, 20.6, 9.2 - face.brow);

            let behindItems = '';
            let overlay = '';

            if (elapsed < LOOP_START) {
                if (elapsed >= 140 && elapsed < 520) {
                    behindItems += renderSpoolDrop(elapsed, 140, 520, topX, slotX, slotY, colors, rig);
                } else if (elapsed >= 520) {
                    const p = EASING.smooth((elapsed - 520) / (LOOP_START - 520));
                    behindItems += cordMarkup({ x0: topX, y0: topY, x1: slotX, y1: slotY + 1.4, slack: lerp(0.0, 1.0, p), colors });
                }
                const catchBurst = rig.burstLines({ cx: 21.8, cy: 7.4, r0: 1.5, r1: 3.4, angles: [-48, 0, 46] });
                overlay += rig.actionLines({ lines: catchBurst, elapsed, start: 490, end: 640, colors, stagger: 12 });
            } else if (elapsed < loopEnd) {
                const scene = { colors, rig, body, face, eye, topX, topY, slotX, slotY, remaining };
                ({ behind: behindItems, overlay } = cycle(elapsed - LOOP_START, scene));
            } else {
                const outT = elapsed - loopEnd;
                if (outT < 280) {
                    const p = EASING.in(clamp(outT / 280, 0, 1));
                    behindItems += cordMarkup({
                        x0: lerp(topX, slotX, p),
                        y0: lerp(topY, slotY + 1.4, p),
                        x1: slotX,
                        y1: slotY + 1.4,
                        slack: lerp(1.0, 0.15, p),
                        colors,
                        opacity: clamp(1 - (p - 0.65) / 0.35, 0, 1),
                    });
                }
            }

            const underlay = behindItems ? (behindItems + rig.pocketMaskMarkup(body, face, colors)) : '';
            return rig.composeSvg({ colors, pose: { body, face, eye }, underlay, overlay, shadow: null });
        };
        return spec;
    }

    const POST_D = 'M6.5 2A3.5 3.5 0 0 0 3 5.5v13A3.5 3.5 0 0 0 6.5 22h11a3.5 3.5 0 0 0 3.5-3.5v-13A3.5 3.5 0 0 0 17.5 2zM16 14H8v-2h8zm0-4H8V8h8z';

    // Active post pose around Slot 0 (cx=22.8, cy=26.0, size=10.6 -> bottom y=31.3): [dx, dy, tiltDeg, stretch]
    // Downward dy stays <= 0.58 so the bottom edge kisses y=32 without clipping.
    const SEAM_HUB = [0.10, 0.22, 1.3, -0.014];

    function postCardMarkup({ cx, cy, size = 10.6, tilt = 0, stretch = 0, opacity = 1, color }) {
        if (opacity <= 0.01 || cx < -9 || cx > 41) return '';
        const s = size / 20;
        const sy = Math.max(0.5, 1 + stretch);
        const sx = 1 / Math.sqrt(sy);
        const tr = `translate(${cx.toFixed(2)} ${cy.toFixed(2)})`
            + (tilt ? ` rotate(${tilt.toFixed(2)})` : '')
            + (stretch ? ` scale(${sx.toFixed(3)} ${sy.toFixed(3)})` : '');
        const iconTr = `scale(${s.toFixed(4)}) translate(-12 -12)`;
        const opAttr = opacity < 0.999 ? ` opacity="${Math.max(0, Math.min(1, opacity)).toFixed(3)}"` : '';
        return `<g transform="${tr}"${opAttr}><path fill="${color}" transform="${iconTr}" d="${POST_D}"/></g>`;
    }

    // Renders bottom-aligned queued posts behind Slot 0 (baseline y=31.3) according to `remaining`.
    function renderQueueBehind(remaining, shiftP, colors, rig) {
        const { lerp } = rig;
        let out = '';
        if (shiftP <= 0.001) {
            if (remaining >= 3) {
                out += postCardMarkup({ cx: 2.0, cy: 27.2, size: 8.2, opacity: 0.44, color: colors.text });
            }
            if (remaining >= 2) {
                out += postCardMarkup({ cx: 11.6, cy: 26.9, size: 8.8, opacity: 0.65, color: colors.text });
            }
            return out;
        }
        if (remaining >= 4) {
            out += postCardMarkup({
                cx: lerp(-7.6, 2.0, shiftP), cy: 27.2, size: 8.2,
                opacity: lerp(0.0, 0.44, shiftP), color: colors.text,
            });
        }
        if (remaining >= 3) {
            out += postCardMarkup({
                cx: lerp(2.0, 11.6, shiftP), cy: lerp(27.2, 26.9, shiftP), size: lerp(8.2, 8.8, shiftP),
                opacity: lerp(0.44, 0.65, shiftP), color: colors.text,
            });
        }
        return out;
    }

    // A top tile: no Nook, just its posts layer, on the tile background unless `transparent`
    // (the host layers it over another tile).
    function composeTopSvg({ colors, clipId, transparent = false, inner }) {
        const bg = colors.bg;
        const bgRect = transparent ? '' : `<rect width="32" height="32" rx="7.5" fill="${bg}"/>`;
        const clipRect = transparent
            ? '<rect width="32" height="32"/>'
            : '<rect width="32" height="32" rx="7.5"/>';
        return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">'
            + `<defs><clipPath id="${clipId}">${clipRect}</clipPath></defs>`
            + bgRect
            + `<g clip-path="url(#${clipId})">${inner}</g></svg>`;
    }

    // The post in Slot 0, posed by the hub track: [dx, dy, tiltDeg, stretch].
    function activePost(hub, colors, opacity = 1) {
        return postCardMarkup({
            cx: 22.8 + hub[0], cy: 26.0 + hub[1], size: 10.6,
            tilt: hub[2], stretch: hub[3], opacity, color: colors.text,
        });
    }

    // The next post moving up from Slot 1 into Slot 0 as the queue shifts (shiftP 0..1). From
    // settleAt it rides the hub and gives a small tremor for tremorMs as it takes the strain.
    function advancingPost(u, shiftP, settleAt, tremorMs, hub, colors, rig) {
        const { lerp } = rig;
        const settled = u >= settleAt;
        let tremorY = 0;
        let tremorTilt = 0;
        if (u >= settleAt && u < settleAt + tremorMs) {
            const tp = (u - settleAt) / tremorMs;
            tremorY = Math.sin(tp * Math.PI) * 0.14;
            tremorTilt = Math.sin(tp * Math.PI * 3) * 0.6;
        }
        return postCardMarkup({
            cx: lerp(11.6, 22.8, shiftP) + (settled ? hub[0] : 0),
            cy: lerp(26.9, 26.0, shiftP) + (settled ? hub[1] + tremorY : 0),
            size: lerp(8.8, 10.6, shiftP),
            tilt: (settled ? hub[2] + tremorTilt : 0),
            stretch: settled ? hub[3] : 0,
            opacity: lerp(0.65, 1.0, shiftP),
            color: colors.text,
        });
    }

    // A cycle that holds the queue while Nook works on the active post, then from advanceAt slides
    // the finished post off right and shifts the queue up behind it. Times stay absolute (u minus
    // a whole number) so every variant computes exactly what it did when it inlined this.
    function queueCycle(u, hub, remaining, colors, rig, advanceAt) {
        const { clamp, lerp, EASING } = rig;
        if (u < advanceAt) return renderQueueBehind(remaining, 0, colors, rig) + activePost(hub, colors);
        const shiftP = EASING.smooth(clamp((u - (advanceAt + 80)) / 300, 0, 1));
        let out = '';
        if (u < advanceAt + 420) {
            const exitP = EASING.in(clamp((u - (advanceAt + 60)) / 320, 0, 1));
            out += postCardMarkup({
                cx: lerp(22.8, 39.5, exitP), cy: 26.0 - Math.sin(exitP * Math.PI) * 0.8,
                size: 10.6, tilt: lerp(0, 8, exitP),
                opacity: clamp(1 - (exitP - 0.65) / 0.35, 0, 1),
                color: colors.text,
            });
        }
        out += renderQueueBehind(remaining, shiftP, colors, rig);
        if (remaining > 1) out += advancingPost(u, shiftP, advanceAt + 380, 260, hub, colors, rig);
        return out;
    }

    // A -top companion module from its spec. Every variant shares the intro (the queue slides in
    // from the left and dips onto SEAM_HUB as Nook catches the spool) and the outro (the queue
    // slides off as Nook settles); spec.cycle(u, hub, colors, rig, remaining) draws the posts
    // between, from u, the time into the loop, and the pose of spec.hubCycle at u. Reads
    // `opts.remaining` (default 4). No variant pool of its own: a caller keeps each companion in
    // step with the clip below, swapping it at the same seams.
    function topAnim(spec) {
        const { hubCycle, cycle } = spec;
        const [, loopEnd] = spec.loop;
        return Object.assign(spec, {
            companion: true,
            render(elapsed, colors, rig, { clipId, transparent, remaining: queued }) {
                const remaining = queued ?? 4;
                if (elapsed <= 0 || elapsed >= spec.duration) {
                    return composeTopSvg({ colors, clipId, transparent, inner: '' });
                }
                const { clamp, lerp, EASING } = rig;
                let postsLayer = '';

                if (elapsed < LOOP_START) {
                    // The post line slides in from the left (0..220ms), holds while Nook unrolls the
                    // spool below (220..520ms), then dips onto SEAM_HUB as Nook catches it.
                    const enterP = EASING.backOut(clamp(elapsed / 220, 0, 1));
                    const enterDx = lerp(-24.0, 0, enterP);
                    let hub = [0, 0, 0, 0];
                    if (elapsed >= 220 && elapsed < 520) {
                        const p = (elapsed - 220) / 300;
                        hub = [0, Math.sin(p * Math.PI) * 0.14, Math.sin(p * Math.PI * 3) * 0.6, 0];
                    } else if (elapsed >= 520) {
                        const cp = (elapsed - 520) / (LOOP_START - 520);
                        const dip = Math.sin(clamp(cp * 2, 0, 1) * Math.PI);
                        hub = [
                            lerp(0, SEAM_HUB[0], cp) + 0.12 * dip,
                            lerp(0, SEAM_HUB[1], cp) + 0.24 * dip,
                            lerp(0, SEAM_HUB[2], cp) + 1.3 * dip,
                            lerp(0, SEAM_HUB[3], cp) - 0.016 * dip,
                        ];
                    }
                    if (remaining >= 3) {
                        postsLayer += postCardMarkup({ cx: 2.0 + enterDx, cy: 27.2, size: 8.2, opacity: 0.44, color: colors.text });
                    }
                    if (remaining >= 2) {
                        postsLayer += postCardMarkup({ cx: 11.6 + enterDx, cy: 26.9, size: 8.8, opacity: 0.65, color: colors.text });
                    }
                    postsLayer += postCardMarkup({
                        cx: 22.8 + enterDx + hub[0], cy: 26.0 + hub[1], size: 10.6,
                        tilt: hub[2], stretch: hub[3], color: colors.text,
                    });
                } else if (elapsed < loopEnd) {
                    const u = elapsed - LOOP_START;
                    postsLayer = cycle(u, rig.trackAt(hubCycle, u), colors, rig, remaining);
                } else {
                    // The whole queue slides off, the active post right and the rest left.
                    const outT = elapsed - loopEnd;
                    const exitP = EASING.in(clamp((outT - 120) / 360, 0, 1));
                    const hub = [
                        lerp(SEAM_HUB[0], 0, clamp(outT / 140, 0, 1)),
                        lerp(SEAM_HUB[1], 0, clamp(outT / 140, 0, 1)),
                        lerp(SEAM_HUB[2], 0, clamp(outT / 140, 0, 1)),
                        lerp(SEAM_HUB[3], 0, clamp(outT / 140, 0, 1)),
                    ];
                    if (exitP < 0.99) {
                        const fadeOp = clamp(1 - (exitP - 0.65) / 0.35, 0, 1);
                        if (remaining >= 3) {
                            postsLayer += postCardMarkup({
                                cx: lerp(2.0, -10.0, exitP), cy: 27.2, size: 8.2,
                                opacity: 0.44 * fadeOp, color: colors.text,
                            });
                        }
                        if (remaining >= 2) {
                            postsLayer += postCardMarkup({
                                cx: lerp(11.6, -10.0, exitP), cy: 26.9, size: 8.8,
                                opacity: 0.65 * fadeOp, color: colors.text,
                            });
                        }
                        postsLayer += postCardMarkup({
                            cx: lerp(22.8 + hub[0], 39.5, exitP), cy: 26.0 + hub[1], size: 10.6,
                            tilt: hub[2] + exitP * 8, stretch: hub[3],
                            opacity: fadeOp, color: colors.text,
                        });
                    }
                }

                return composeTopSvg({ colors, clipId, transparent, inner: postsLayer });
            },
        });
    }

    // Every variant settles from the seam pose back to neutral the same way, from its own loop end.
    function outro(loopEnd, duration) {
        return {
            body: [
                [loopEnd, null, ...SEAM_BODY],
                [loopEnd + 200, 'out', 0.34, -0.25, 0.036, 0.18, 0.9],
                [loopEnd + 430, 'smooth', -0.07, 0.04, -0.012, -0.05, -0.25],
                [duration - 40, 'smooth', 0, 0, 0, 0, 0],
                [duration, 'linear', 0, 0, 0, 0, 0],
            ],
            face: [
                [loopEnd, null, ...SEAM_FACE],
                [loopEnd + 215, 'out', 0.74, 0.06, 0.38, 0.88, 9, 0.20],
                [loopEnd + 445, 'smooth', 0.12, 0, 0.06, 0.16, 2, 0],
                [duration - 35, 'smooth', 0, 0, 0, 0, 0, 0],
                [duration, 'linear', 0, 0, 0, 0, 0, 0],
            ],
            eye: [
                [loopEnd, null, ...SEAM_EYE],
                [loopEnd + 205, 'out', 2.40, 0.25, 0.42, 0, 1.01],
                [loopEnd + 435, 'smooth', 4.04, 0.02, 0.04, 0, 1],
                [duration - 35, 'smooth', 4, 0, 0, 0, 1],
                [duration, 'linear', 4, 0, 0, 0, 1],
            ],
        };
    }

    // Pose tracks for rig.loopPoseAt: the shared intro, a variant's own cycle, and an outro.
    function poseTracks(cycle, outroTracks) {
        return {
            body: [INTRO_BODY, cycle.body, outroTracks.body],
            face: [INTRO_FACE, cycle.face, outroTracks.face],
            eye: [INTRO_EYE, cycle.eye, outroTracks.eye],
        };
    }

    return {
        threadPath, cordControls, cordMarkup, cordPoint, spoolMarkup, renderSpoolDrop,
        LOOP_START, SEAM_BODY, SEAM_FACE, SEAM_EYE, INTRO_BODY, INTRO_FACE, INTRO_EYE, outro, poseTracks,
        nextSpool, finishPull, pullAnim,
        POST_D, SEAM_HUB, postCardMarkup, renderQueueBehind, composeTopSvg,
        activePost, advancingPost, queueCycle, topAnim,
    };
});
