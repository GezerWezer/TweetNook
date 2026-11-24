'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) {
        (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
        root.NookStampedDynamic = {
            create: anim.createController,
            slamDropForQueue: anim.slamDropForQueue,
            TAP_PERIOD: anim.TAP_PERIOD,
            BASE_SLAM_DROP: anim.BASE_SLAM_DROP,
        };
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Dynamic pages-sync animation: incoming pages drop solidly (opacity 1, no fade-in) onto
    // a tumbled pile across Nook's brow while constant-pace desk taps drive the pile down into
    // Nook's pocket behind pocketMaskMarkup (base 3 taps per page, gently scaling with queue
    // depth; no checkmark seal).
    //
    // Runtime wiring uses `anim.createController()` (`addPage()`, `step(dtMs)`, `render(colors, rig)`).
    // `anim.render(elapsed, colors, rig)` replays a deterministic scripted burst of the same
    // controller for studio catalog previews, NookPlayer, and QA tools.

    const POST_SIZE = 6.6;
    const MOUND_X = 19.7;          // centered on Nook's brow (x = 15..26), clear of left ear
    const BASE_CY = -3.35;         // single-page rest sitting flush on brow
    const DROP_START_CY = -14.80;  // fully above y = 0 clip rim (including halo)
    const DROP_DURATION = 180;
    const TUCK_THRESHOLD = -0.20;  // past this cyOffset, page slides cleanly behind pocketMask
    const TUCK_CY = 5.20;          // fully occluded inside pocketMaskMarkup
    const TUCK_DURATION = 115;
    const SHIFT_DURATION = 84;
    const TAP_PERIOD = 425;        // fixed pace matching syncing-stamped
    const BASE_SLAM_DROP = 1.12;   // base 3-tap drop (-3.35 -> -2.23 -> -1.11 -> tuck)
    const MAX_VISIBLE_PAGES = 6;   // 6 pile seats (keeps peak SVG elements <= 12)

    // Deterministic catalog preview loop timing (exact byte-identical seam at LOOP_START / LOOP_END)
    const LOOP_START = 320;
    const PERIOD = 3600;
    const LOOP_END = LOOP_START + PERIOD; // 3920
    const DURATION = LOOP_END + 400;      // 4320
    const PREVIEW_STEP = 10;

    // Wait-pose baseline at p = 0 and p = PERIOD (waitBreath = 0, loadLevel = 0, zero props)
    const BASE_BODY = [-0.08, -0.010, 0.06, 0.25, 0];
    const BASE_FACE = [0.36, 0.16, 2.0, 0.28, 0.08, 0];
    const BASE_EYE = [4.18, 0.35, 0.48, -0.06, 1.00];

    const INTRO_BODY = [
        [0, null, 0, 0, 0, 0, 0],
        [170, 'out', -0.11, -0.014, 0.07, 0.30, 0],
        [LOOP_START, 'smooth', ...BASE_BODY],
    ];
    const INTRO_FACE = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [175, 'out', 0.42, 0.16, 2.0, 0.32, 0.10, 0],
        [LOOP_START, 'smooth', ...BASE_FACE],
    ];
    const INTRO_EYE = [
        [0, null, 4.0, 0, 0, 0, 1.0],
        [170, 'out', 4.22, 0.36, 0.52, -0.06, 1.00],
        [LOOP_START, 'smooth', ...BASE_EYE],
    ];

    const OUTRO_BODY = [
        [LOOP_END, null, ...BASE_BODY],
        [LOOP_END + 160, 'out', 0.12, 0.015, -0.03, -0.25, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];
    const OUTRO_FACE = [
        [LOOP_END, null, ...BASE_FACE],
        [LOOP_END + 170, 'out', 0.42, 0.26, 3.5, 0.16, 0.04, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];
    const OUTRO_EYE = [
        [LOOP_END, null, ...BASE_EYE],
        [LOOP_END + 165, 'out', 4.22, 0.06, 0.18, 0, 1.01],
        [DURATION, 'smooth', 4.0, 0, 0, 0, 1.0],
    ];

    // Tumbled pile seats around (MOUND_X, BASE_CY):
    // Seat 0 is the iconic single crooked page; seats 1..2 splay wide right & left as the base
    // of the heap; seats 3..5 crisscross higher on top to form an unmistakable messy pile.
    const MOUND_SEATS = [
        { dx: -0.35, h: 0.00, angle:  10.5 }, // 0: center base (iconic single page)
        { dx:  2.95, h: 0.70, angle:  31.0 }, // 1: wide splayed right base
        { dx: -2.20, h: 1.05, angle: -23.0 }, // 2: wide splayed left base (bottom clears ear)
        { dx:  0.95, h: 2.35, angle: -17.0 }, // 3: mid crisscrossed sheet
        { dx: -1.10, h: 3.35, angle:  23.0 }, // 4: upper-left tumbled sheet
        { dx:  0.45, h: 4.65, angle: -12.0 }, // 5: jaunty crown on top of the pile
    ];

    // Fixed single desk-tap cycle (u in [0..1], slam impact at u = 0.56 -> ~238ms,
    // matching syncing-stamped's hop / slam / rebound / breath rhythm).
    // [u, easing, hop, stretch, lean, tilt, shiftX]
    const TAP_BODY = [
        [0.00, null, 0.00, 0.000, 0.00, 0.0, 0.00],
        [0.32, 'out', 1.36, 0.048, -0.22, -1.3, -0.09],
        [0.56, 'heavyIn', -0.52, -0.110, 0.24, 0.5, 0.02],
        [0.78, 'backOut', 0.16, 0.018, -0.03, -0.2, 0.00],
        [1.00, 'smooth', 0.00, 0.000, 0.00, 0.0, 0.00],
    ];
    // [u, easing, ear, cheek, smile, brow, earShift, footLift]
    const TAP_FACE = [
        [0.00, null, 0.45, 0.18, 2.0, 0.48, 0.10, 0.00],
        [0.33, 'out', 0.28, 0.10, 1.2, 0.54, -0.08, 0.58],
        [0.58, 'snap', -0.72, -0.12, -1.5, 0.12, -0.20, 0.00],
        [0.80, 'backOut', 0.54, 0.26, 3.2, 0.48, 0.12, 0.00],
        [1.00, 'smooth', 0.45, 0.18, 2.0, 0.48, 0.10, 0.00],
    ];
    // [u, easing, rise, gazeX, lift, slant, widthScale]
    const TAP_EYE = [
        [0.00, null, 4.24, 0.40, 0.85, -0.08, 1.01],
        [0.32, 'out', 4.15, 0.36, 0.82, -0.08, 1.00],
        [0.56, 'snap', 2.75, 0.28, 0.30, 0.08, 1.06],
        [0.80, 'backOut', 4.30, 0.38, 0.86, -0.08, 1.01],
        [1.00, 'smooth', 4.24, 0.40, 0.85, -0.08, 1.01],
    ];

    function slamDropForQueue(q) {
        if (q <= 1) return BASE_SLAM_DROP;
        const n = q - 1;
        // Gentle sublinear curve: 1.12px base (3 taps) softly scaling toward 2.67px max on huge queues
        return BASE_SLAM_DROP + (1.55 * n) / (n + 16);
    }

    function worldPoint(body, x, y) {
        const { hop = 0, shiftX = 0, stretch = 0, lean = 0, tilt = 0 } = body;
        const pivotX = 16, pivotY = 18, baseY = 25;
        const scaleY = Math.max(0.4, 1 + stretch);
        const scaleX = 1 / Math.sqrt(scaleY);
        const shear = -lean / 19;
        const rad = (tilt * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const dyPivot = baseY - pivotY;
        const a = cos * scaleX;
        const b = sin * scaleX;
        const c = cos * shear - sin * scaleY;
        const d = sin * shear + cos * scaleY;
        const e = pivotX + shiftX - dyPivot * sin - pivotX * a - baseY * c;
        const f = pivotY - hop + dyPivot * cos - pivotX * b - baseY * d;
        return [a * x + c * y + e, b * x + d * y + f];
    }

    function createController(opts = {}) {
        const id = opts.id || 'syncing-pages-pile';
        const previewPeriod = opts.previewPeriod || 0;
        let nextPageId = 0;
        let pages = [];           // active visible pages (dropping, stacked, tucking)
        let overflow = 0;         // extra queued pages waiting cleanly above the top rim
        let filedCount = 0;
        let totalAdded = 0;
        let tapCount = 0;
        let lastSlamDrop = BASE_SLAM_DROP;

        // Nook motion state
        let timeMs = 0;
        let nextDropReadyMs = 0;  // natural 85ms stagger when pages arrive in a burst
        let tapActive = false;
        let tapPhase = 0;         // 0..1 within current 425ms tap
        let tapImpacted = false;  // whether current tap already triggered slam impact
        let tapParity = 1;        // alternates subtle tilt sign each tap
        let tapDelayMs = 0;       // brief reactive beat before first tap after idle drop
        let loadLevel = 0;        // smoothed crouch depth (0..1) under pile height
        let catchDip = 0;         // decaying catch-squash impulse when a page lands
        let satisfyPulse = 0;     // decaying pleased rebound pulse after finishing a pile

        function activeNonTucking() {
            return pages.filter(p => p.state !== 'tucking');
        }

        function pickOpenSeat() {
            const active = activeNonTucking();
            if (active.length === 0) return 0;
            const used = new Set();
            for (const p of active) {
                if (p.targetCy < -2.10) used.add(p.seatIdx);
            }
            for (let s = 0; s < MOUND_SEATS.length; s++) {
                if (!used.has(s)) return s;
            }
            return MOUND_SEATS.length - 1;
        }

        function spawnVisiblePage(stagger = true) {
            const pid = nextPageId++;
            const active = activeNonTucking();
            const seatIdx = pickOpenSeat();
            const seat = MOUND_SEATS[seatIdx];

            let targetCy = BASE_CY - seat.h;
            if (active.length > 0 && seatIdx > 0) {
                let minCy = Infinity;
                for (const p of active) {
                    if (p.targetCy < minCy) minCy = p.targetCy;
                }
                targetCy = Math.max(-8.35, Math.min(targetCy, minCy - 0.45));
            }

            const dropDelay = stagger ? Math.max(0, nextDropReadyMs - timeMs) : 0;
            if (stagger) {
                nextDropReadyMs = Math.max(timeMs, nextDropReadyMs) + 85;
            }
            pages.push({
                id: pid,
                seatIdx,
                origDx: seat.dx,
                origAngle: seat.angle,
                targetCy,
                targetDx: seat.dx,
                targetAngle: seat.angle,
                state: 'dropping',
                dropDelay,
                dropT: 0,
                settleT: 0,
                fromCy: DROP_START_CY,
                fromDx: seat.dx,
                fromAngle: seat.angle + (seat.angle >= 0 ? 3.5 : -3.5),
                shiftT: 1,
                shiftDur: SHIFT_DURATION,
                tuckT: 0,
                curCy: DROP_START_CY,
                curDx: seat.dx,
                curAngle: seat.angle + (seat.angle >= 0 ? 3.5 : -3.5),
            });
        }

        function addPage() {
            totalAdded++;
            const active = activeNonTucking();
            const wasEmpty = active.length === 0 && overflow === 0;
            if (active.length < MAX_VISIBLE_PAGES) {
                spawnVisiblePage(true);
            } else {
                overflow++;
            }
            if (wasEmpty && !tapActive) {
                tapDelayMs = 240;
            }
            return getState();
        }

        function addPages(count) {
            const n = Math.max(0, Math.floor(count));
            for (let i = 0; i < n; i++) addPage();
            return getState();
        }

        function reset() {
            pages = [];
            overflow = 0;
            filedCount = 0;
            totalAdded = 0;
            tapCount = 0;
            lastSlamDrop = BASE_SLAM_DROP;
            timeMs = 0;
            nextDropReadyMs = 0;
            tapActive = false;
            tapPhase = 0;
            tapImpacted = false;
            tapDelayMs = 0;
            loadLevel = 0;
            catchDip = 0;
            satisfyPulse = 0;
        }

        function triggerTapImpact() {
            tapCount++;
            const active = activeNonTucking();
            const queueSize = active.length + overflow;
            const drop = slamDropForQueue(queueSize);
            lastSlamDrop = drop;

            let tuckedAny = false;
            for (const p of pages) {
                if (p.state === 'tucking') continue;
                if (p.state === 'dropping') {
                    // Still mid-air — lower landing seat slightly with pile, never below BASE_CY
                    p.targetCy = Math.min(BASE_CY, p.targetCy + drop * 0.5);
                    continue;
                }
                p.fromCy = p.curCy;
                p.fromDx = p.curDx;
                p.fromAngle = p.curAngle;
                p.targetCy += drop;

                if (p.targetCy > TUCK_THRESHOLD) {
                    p.state = 'tucking';
                    p.tuckT = 0;
                    p.shiftT = 0;
                    p.shiftDur = TUCK_DURATION;
                    tuckedAny = true;
                } else {
                    const funnel = Math.max(0, Math.min(1, (p.targetCy + 5.2) / 4.4));
                    p.targetDx = p.origDx * (1 - funnel * 0.82);
                    p.targetAngle = p.targetCy > -2.10
                        ? -2.6 * funnel + p.origAngle * (1 - funnel) * 0.35
                        : p.origAngle * (1 - funnel * 0.35);
                    p.shiftT = 0;
                    p.shiftDur = SHIFT_DURATION;
                }
            }

            if (overflow > 0 && queueSize >= 14) {
                const extraDrain = Math.min(overflow, Math.floor((queueSize - 10) / 8));
                overflow -= extraDrain;
                filedCount += extraDrain;
            }
            while (overflow > 0 && activeNonTucking().length < MAX_VISIBLE_PAGES && pages.length < 7) {
                overflow--;
                spawnVisiblePage(false);
            }

            if (tuckedAny && activeNonTucking().length === 0 && overflow === 0) {
                satisfyPulse = 1;
            }
        }

        function step(dtMs) {
            const dt = Math.max(0, Math.min(80, dtMs));
            if (dt === 0) return;
            timeMs += dt;

            catchDip = Math.max(0, catchDip - dt / 180);
            satisfyPulse = Math.max(0, satisfyPulse - dt / 420);

            const pileCount = activeNonTucking().length + overflow;
            const targetLoad = Math.min(1, Math.max(0, (pileCount - 1) / 4));
            const alpha = 1 - Math.exp(-dt / 150);
            loadLevel += (targetLoad - loadLevel) * alpha;

            const hasReadyPages = pages.some(
                p => p.state === 'stacked' || (p.state === 'dropping' && p.dropDelay === 0 && p.dropT > 0.55)
            );
            if (tapActive) {
                tapPhase += dt / TAP_PERIOD;
                if (!tapImpacted && tapPhase >= 0.56) {
                    tapImpacted = true;
                    triggerTapImpact();
                }
                if (tapPhase >= 1) {
                    if (hasReadyPages || overflow > 0) {
                        tapPhase -= 1;
                        tapImpacted = false;
                        tapParity = -tapParity;
                    } else {
                        tapActive = false;
                        tapPhase = 0;
                        tapImpacted = false;
                        lastSlamDrop = BASE_SLAM_DROP;
                    }
                }
            } else if (hasReadyPages || overflow > 0) {
                if (tapDelayMs > 0) {
                    tapDelayMs = Math.max(0, tapDelayMs - dt);
                }
                if (tapDelayMs <= 0) {
                    tapActive = true;
                    tapPhase = 0;
                    tapImpacted = false;
                }
            }

            for (const p of pages) {
                if (p.state === 'dropping') {
                    if (p.dropDelay > 0) {
                        p.dropDelay = Math.max(0, p.dropDelay - dt);
                        continue;
                    }
                    p.dropT += dt / DROP_DURATION;
                    if (p.dropT >= 1) {
                        p.state = 'stacked';
                        p.dropT = 1;
                        p.settleT = 0;
                        p.shiftT = 1;
                        p.curCy = p.targetCy;
                        p.curDx = p.targetDx;
                        p.curAngle = p.targetAngle;
                        catchDip = Math.min(1, catchDip + 0.85);
                    } else {
                        const u = p.dropT;
                        const fall = 0.55 * u + 0.45 * u * u;
                        p.curCy = DROP_START_CY + (p.targetCy - DROP_START_CY) * fall;
                        p.curDx = p.fromDx + (p.targetDx - p.fromDx) * u;
                        p.curAngle = p.fromAngle + (p.targetAngle - p.fromAngle) * u;
                    }
                } else if (p.state === 'stacked') {
                    if (p.shiftT < 1) {
                        p.shiftT = Math.min(1, p.shiftT + dt / p.shiftDur);
                        const e = 1 - Math.pow(1 - p.shiftT, 4);
                        p.curCy = p.fromCy + (p.targetCy - p.fromCy) * e;
                        p.curDx = p.fromDx + (p.targetDx - p.fromDx) * e;
                        p.curAngle = p.fromAngle + (p.targetAngle - p.fromAngle) * e;
                    } else {
                        p.settleT = Math.min(1, p.settleT + dt / 70);
                        const bounce = Math.sin(p.settleT * Math.PI) * 0.16 * (1 - p.settleT);
                        p.curCy = p.targetCy + bounce;
                        p.curDx = p.targetDx;
                        p.curAngle = p.targetAngle;
                    }
                } else if (p.state === 'tucking') {
                    p.tuckT += dt / TUCK_DURATION;
                    const u = Math.min(1, p.tuckT);
                    const e = 1 - Math.pow(1 - u, 4);
                    p.curCy = p.fromCy + (TUCK_CY - p.fromCy) * e;
                    p.curDx = p.fromDx * (1 - e);
                    p.curAngle = p.fromAngle * (1 - e);
                }
            }

            const before = pages.length;
            pages = pages.filter(p => !(p.state === 'tucking' && p.tuckT >= 1));
            filedCount += before - pages.length;

            while (overflow > 0 && activeNonTucking().length < MAX_VISIBLE_PAGES && pages.length < 7) {
                overflow--;
                spawnVisiblePage(false);
            }
        }

        function computePose(rig) {
            const pileCount = activeNonTucking().length + overflow;
            // In deterministic preview mode, smoothly clear tiny exponential loadLevel tail before seam
            const effLoad = previewPeriod && timeMs > previewPeriod - 260
                ? loadLevel * Math.max(0, (previewPeriod - timeMs) / 260)
                : loadLevel;

            const crouchHop = -2.25 * effLoad;
            const crouchStretch = -0.115 * effLoad;

            const dipWave = Math.sin(catchDip * Math.PI);
            const dipHop = -0.32 * dipWave;
            const dipStretch = -0.036 * dipWave;

            const satWave = Math.sin(satisfyPulse * Math.PI);
            const waitBreath = previewPeriod
                ? Math.sin((2 * Math.PI * timeMs) / previewPeriod)
                : Math.sin(timeMs * 0.0042);

            let hop, stretch, lean, tilt, shiftX;
            let ear, cheek, smile, brow, earShift, footLift;
            let eye;

            if (tapActive) {
                const [tHop, tStretch, tLean, tTilt, tShiftX] = rig.trackAt(TAP_BODY, tapPhase);
                const [tEar, tCheek, tSmile, tBrow, tEarShift, tFoot] = rig.trackAt(TAP_FACE, tapPhase);
                const tEye = rig.trackAt(TAP_EYE, tapPhase);

                const hopScale = tHop > 0 ? rig.lerp(1.0, 0.78, effLoad) : 1.0;
                hop = crouchHop + tHop * hopScale + dipHop * 0.35;
                stretch = crouchStretch + tStretch + dipStretch * 0.35;
                lean = tLean * tapParity;
                tilt = tTilt * tapParity;
                shiftX = tShiftX * tapParity;

                ear = tEar + satWave * 0.25;
                cheek = tCheek + satWave * 0.32;
                smile = tSmile + satWave * 3.5;
                brow = tBrow - 0.14 * effLoad;
                earShift = tEarShift;
                footLift = tFoot;

                eye = [
                    tEye[0],
                    tEye[1] + 0.10 * effLoad,
                    tEye[2] + 0.18 * effLoad,
                    tEye[3],
                    tEye[4],
                ];
            } else {
                hop = crouchHop - 0.08 + 0.10 * waitBreath + dipHop + 0.24 * satWave;
                stretch = crouchStretch - 0.010 + 0.010 * waitBreath + dipStretch + 0.022 * satWave;
                lean = 0.06 + 0.06 * dipWave;
                tilt = 0.25 + 0.35 * dipWave - 0.5 * satWave;
                shiftX = 0;

                ear = 0.36 + 0.14 * waitBreath + 0.30 * dipWave + 0.42 * satWave;
                cheek = 0.16 + 0.38 * satWave;
                smile = 2.0 + 4.5 * satWave;
                brow = 0.28 + 0.20 * dipWave + 0.12 * satWave;
                earShift = 0.08 + 0.12 * dipWave;
                footLift = 0;

                const gazeUp = pileCount > 0 ? 0.95 : 0.48 + 0.10 * waitBreath;
                eye = [
                    4.18 + 0.22 * satWave + 0.15 * dipWave,
                    0.35 + 0.18 * dipWave,
                    gazeUp + 0.24 * satWave,
                    -0.06,
                    1.00 + 0.02 * satWave,
                ];
            }

            return {
                body: { hop, shiftX, stretch, lean, tilt },
                face: { ear, earShift, brow, cheek, smile, footLift },
                eye,
                hopInertia: tapActive ? Math.max(0, rig.trackAt(TAP_BODY, tapPhase)[0]) * 0.20 : 0,
            };
        }

        function render(colors, rig) {
            const clipId = 'c-' + id;
            const { body, face, eye, hopInertia } = computePose(rig);

            let behindItems = '';
            if (pages.length > 0) {
                const [slotX, slotY] = worldPoint(body, MOUND_X, 9 - face.brow);
                const ordered = pages.slice().sort((a, b) => {
                    if (b.curCy !== a.curCy) return b.curCy - a.curCy;
                    return a.id - b.id;
                });
                for (const p of ordered) {
                    if (p.state === 'dropping' && p.dropDelay > 0) continue;
                    const lag = p.state === 'stacked' ? hopInertia : 0;
                    behindItems += rig.xdsIcon('post', {
                        cx: slotX + p.curDx,
                        cy: slotY + p.curCy + lag,
                        size: POST_SIZE,
                        scaleX: 1,
                        scaleY: 1,
                        angle: body.tilt + p.curAngle,
                        color: colors.accent,
                        halo: colors.bg,
                        haloWidth: 1.45,
                        opacity: 1,
                    });
                }
            }

            const underlay = behindItems ? behindItems + rig.pocketMaskMarkup(body, face, colors) : '';

            return rig.composeSvg({
                colors,
                clipId,
                pose: { body, face, eye },
                underlay,
                shadow: null,
            });
        }

        function getState() {
            const visibleInPile = activeNonTucking().length;
            const inPile = visibleInPile + overflow;
            return {
                inPile,
                visibleInPile,
                overflow,
                tucking: pages.length - visibleInPile,
                filedCount,
                totalAdded,
                tapCount,
                tapping: tapActive,
                slamDrop: inPile > 0 ? slamDropForQueue(inPile) : lastSlamDrop,
                tapPeriod: TAP_PERIOD,
                loadLevel,
            };
        }

        return {
            id,
            addPage,
            addPages,
            step,
            render,
            reset,
            getState,
        };
    }

    // Scripted arrival schedule for deterministic catalog/NookPlayer playback of the same controller
    const PREVIEW_EVENTS = [
        [40, 1],
        [240, 3],
    ];

    function simulatePreview(p) {
        const ctrl = createController({ id: 'syncing-pages-pile', previewPeriod: PERIOD });
        let evIdx = 0;
        let t = 0;
        while (t < p) {
            while (evIdx < PREVIEW_EVENTS.length && PREVIEW_EVENTS[evIdx][0] <= t) {
                ctrl.addPages(PREVIEW_EVENTS[evIdx][1]);
                evIdx++;
            }
            const nextEv = evIdx < PREVIEW_EVENTS.length ? PREVIEW_EVENTS[evIdx][0] : Infinity;
            const dt = Math.min(PREVIEW_STEP, p - t, nextEv - t);
            if (dt <= 0) break;
            ctrl.step(dt);
            t += dt;
        }
        return ctrl;
    }

    return {
        id: 'syncing-pages-pile',
        family: 'Syncing',
        variant: 'Pages Pile & Desk-Tap (Dynamic)',
        order: 56,
        dynamic: true,
        description: 'Dynamic pages-sync animation: incoming pages drop solidly onto a tumbled pile across Nook’s brow while constant-pace desk taps drive the pile down (base 3 taps per page, gently scaling with queue depth) — no checkmark seal.',
        duration: DURATION,
        loop: [LOOP_START, LOOP_END],
        keyTimes: [0, 320, 560, 960, 1420, 1920, 2460, 3920, DURATION],
        createController,
        slamDropForQueue,
        TAP_PERIOD,
        BASE_SLAM_DROP,
        render(elapsed, colors, rig) {
            const clipId = 'c-' + this.id;
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId });
            }
            if (elapsed < LOOP_START) {
                const [hop, stretch, lean, tilt, shiftX] = rig.trackAt(INTRO_BODY, elapsed);
                const [ear, cheek, smile, brow, earShift, footLift] = rig.trackAt(INTRO_FACE, elapsed);
                const eye = rig.trackAt(INTRO_EYE, elapsed);
                return rig.composeSvg({
                    colors,
                    clipId,
                    pose: {
                        body: { hop, shiftX, stretch, lean, tilt },
                        face: { ear, earShift, brow, cheek, smile, footLift },
                        eye,
                    },
                    shadow: null,
                });
            }
            if (elapsed >= LOOP_END) {
                const [hop, stretch, lean, tilt, shiftX] = rig.trackAt(OUTRO_BODY, elapsed) || OUTRO_BODY[OUTRO_BODY.length - 1].slice(2);
                const [ear, cheek, smile, brow, earShift, footLift] = rig.trackAt(OUTRO_FACE, elapsed) || OUTRO_FACE[OUTRO_FACE.length - 1].slice(2);
                const eye = rig.trackAt(OUTRO_EYE, elapsed) || OUTRO_EYE[OUTRO_EYE.length - 1].slice(2);
                return rig.composeSvg({
                    colors,
                    clipId,
                    pose: {
                        body: { hop, shiftX, stretch, lean, tilt },
                        face: { ear, earShift, brow, cheek, smile, footLift },
                        eye,
                    },
                    shadow: null,
                });
            }
            const p = (elapsed - LOOP_START) % PERIOD;
            return simulatePreview(p).render(colors, rig);
        },
    };
});
