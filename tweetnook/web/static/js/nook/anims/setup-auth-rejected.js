'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const DURATION = 3260;
    const PUFF_T = 680;
    const FLICK_T = 1360;
    const GONE_T = 1860;

    // Step 2 -> Cookies rejected ("fail"), paced like importing-corrupt & idle animations:
    // 1) Official XDS bitten cookie rises into Nook's front grip; Nook leans in and actually
    //    inspects it calmly before a grey stale puff curls out of its bite mark.
    // 2) Crisp disgusted recoil + shiver as Nook's arch eye continuously scissors into ×,
    //    holding the recoil so it reads clearly, then winding up and flinging the cookie off-frame.
    // 3) Two unhurried "bleh, nope!" head-shakes before scissoring smoothly back to neutral.
    // [tMs, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_TRACK = [
        [0, null, 0, 0, 0, 0, 0],
        // Calm lean-in toward the cookie rising into grip
        [300, 'out', 0.20, -0.52, 0.028, 0.62, 3.0],
        // Curious sniff dip & readable inspection beat
        [600, 'smooth', -0.22, -0.45, -0.045, 0.88, 4.4],
        [750, 'smooth', -0.15, -0.48, -0.030, 0.82, 4.0],
        // YUCK! Crisp sour recoil back-left as the stale puff hits, held so it reads!
        [910, 'snap', -0.54, -1.18, -0.105, -0.92, -5.4],
        [1160, 'smooth', -0.56, -1.18, -0.108, -0.94, -5.5],
        // Deliberate wind-up left (still holding cookie in grip)
        [1310, 'in', -0.82, -1.25, -0.130, -1.10, -6.4],
        // Whip forward to fling the stale cookie spinning off top-right!
        [1450, 'snap', 0.60, 0.45, 0.068, 1.28, 6.8],
        [1680, 'out', 0.08, 0.14, 0.010, 0.32, 1.6],
        // Two unhurried "bleh, nope!" head-shakes
        [1910, 'snap', -0.20, -1.00, -0.042, -0.78, -4.4],
        [2160, 'snap', -0.20, 0.96, -0.042, 0.74, 4.2],
        [2420, 'out', -0.14, -0.16, -0.022, -0.14, -0.8],
        [2680, 'smooth', -0.08, -0.08, -0.012, -0.08, -0.4],
        [2960, 'out', 0.16, 0, 0.020, 0, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [tMs, easing, ear, earShift, brow, cheek, smile, footLift]
    const FACE_TRACK = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [315, 'out', 0.88, 0.24, 0.36, 0.28, 4, 0],
        [615, 'smooth', 0.64, 0.36, 0.14, 0.24, 3, 0],
        [765, 'smooth', 0.50, 0.28, 0.04, 0.10, 1, 0],
        // Sour disgust scrunch held cleanly!
        [925, 'snap', -1.08, -0.54, -0.60, -0.64, -13, 0.32],
        [1175, 'smooth', -1.05, -0.52, -0.58, -0.62, -13, 0],
        [1325, 'in', -1.14, -0.64, -0.64, -0.58, -12, 0],
        // Flick follow-through
        [1465, 'snap', 0.54, 0.72, 0.24, -0.30, -8, 0.62],
        [1700, 'out', -0.54, -0.18, -0.46, -0.48, -10, 0],
        // Unhurried "nope" shakes
        [1925, 'snap', -0.66, -0.32, -0.52, -0.52, -10, 0],
        [2175, 'snap', -0.62, 0.28, -0.50, -0.50, -9, 0],
        [2440, 'out', -0.36, -0.10, -0.32, -0.34, -7, 0],
        [2700, 'smooth', -0.18, -0.04, -0.16, -0.16, -3, 0],
        [2980, 'out', 0.30, 0, 0.14, 0.20, 3, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    // Curious right-gaze arch inspecting the cookie before the scissor morph begins at 760ms
    const EYE_ARCH_IN = [
        [0, null, 4.0, 0, 0, 0, 1.0],
        [300, 'out', 4.0, 1.30, 0.20, 0, 1.0],
        [600, 'smooth', 4.0, 1.45, 0.10, 0, 1.0],
        [760, 'smooth', 4.0, 1.40, 0.10, 0, 1.0],
    ];

    // Continuous scissor morph (760..2780ms): [tMs, easing, morph, cx, cy, size, angle]
    const EYE_MORPH_TRACK = [
        [760, null, 0, 16.4, 17.0, 3.00, 0],
        [915, 'snap', 1, 15.5, 16.9, 3.05, -9],
        [1160, 'smooth', 1, 15.5, 16.9, 3.05, -9],
        [1310, 'smooth', 1, 15.3, 16.9, 3.05, -10],
        [1450, 'snap', 1, 16.6, 16.9, 3.02, 8],
        [1680, 'out', 1, 16.1, 16.9, 2.98, 2],
        [1910, 'snap', 1, 15.3, 16.9, 2.98, -7],
        [2160, 'snap', 1, 16.6, 16.9, 2.98, 7],
        [2420, 'out', 1, 15.9, 16.9, 2.95, -2],
        [2480, 'smooth', 1, 16.0, 16.9, 2.95, -1],
        [2820, 'smooth', 0, 16.0, 17.0, 3.00, 0],
    ];

    // Held cookie track relative to Nook's front grip: [tMs, easing, dy, sx, sy, angle]
    const COOKIE_GRIP_TRACK = [
        [0, null, 11.5, 0.85, 0.85, 22],
        [60, 'linear', 11.0, 0.85, 0.85, 22],
        [330, 'backOut', 0, 1.00, 1.00, -10],
        // Gentle squash as Nook leans in to inspect / sniff it
        [600, 'smooth', 0.2, 1.06, 0.94, -14],
        [740, 'out', 0, 0.98, 1.02, -8],
        // Recoils & holds back during disgust beat, then winds up for the toss
        [920, 'snap', -0.4, 0.96, 1.04, -18],
        [1160, 'smooth', -0.4, 0.98, 1.02, -16],
        [1310, 'in', -0.2, 1.04, 0.96, -24],
        [FLICK_T, 'snap', -0.6, 0.94, 1.08, -4],
    ];

    function poseAt(t, rig) {
        let [hop, shiftX, stretch, lean, tilt] = rig.trackAt(BODY_TRACK, t) || [0, 0, 0, 0, 0];
        const [ear, earShift, brow, cheek, smile, footLift] = rig.trackAt(FACE_TRACK, t) || [0, 0, 0, 0, 0, 0];
        // Brief disgusted "ick!" shudder right when the stale puff hits
        if (t > 840 && t < 1100) {
            const u = (t - 840) / 260;
            const sh = Math.sin(u * Math.PI) * Math.sin(u * Math.PI * 5);
            shiftX += sh * 0.22;
            tilt += sh * 1.3;
        }
        return {
            body: { hop, shiftX, stretch, lean, tilt },
            face: { ear, earShift, brow, cheek, smile, footLift },
        };
    }

    function worldPoint(body, x, y) {
        const { hop = 0, shiftX = 0, stretch = 0, lean = 0, tilt = 0 } = body;
        const pivotX = 16, pivotY = 18, baseY = 25;
        const scaleY = Math.max(0.4, 1 + stretch);
        const scaleX = 1 / Math.sqrt(scaleY);
        const shear = -lean / 19;
        const rad = tilt * Math.PI / 180;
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

    function gripCookie(t, body, rig) {
        const [dy, sx, sy, angle] = rig.trackAt(COOKIE_GRIP_TRACK, t) || COOKIE_GRIP_TRACK[COOKIE_GRIP_TRACK.length - 1].slice(2);
        const [gx, gy] = worldPoint(body, 25.0, 22.0);
        return {
            cx: gx,
            cy: gy + dy,
            sx,
            sy,
            angle: body.tilt + angle,
            opacity: rig.clamp((t - 60) / 140, 0, 1),
        };
    }

    function cookieState(t, body, rig) {
        if (t <= 60 || t >= GONE_T) return null;
        if (t < FLICK_T) return gripCookie(t, body, rig);
        const launchPose = poseAt(FLICK_T, rig);
        const s = gripCookie(FLICK_T, launchPose.body, rig);
        const u = (t - FLICK_T) / (GONE_T - FLICK_T);
        const relax = rig.EASING.out(rig.clamp(u / 0.25, 0, 1));
        const shrink = 1 - 0.14 * u;
        return {
            cx: s.cx + 16.5 * u,
            cy: s.cy - 17.5 * u + 8.5 * u * u,
            sx: rig.lerp(s.sx, 1, relax) * shrink,
            sy: rig.lerp(s.sy, 1, relax) * shrink,
            angle: s.angle + 360 * (1 - (1 - u) ** 2),
            opacity: 1 - rig.clamp((u - 0.68) / 0.32, 0, 1),
        };
    }

    // Soft grey stale puff rising calmly in world space from the cookie's bite mark at PUFF_T
    function renderStalePuff(t, colors, rig) {
        const u = (t - PUFF_T) / 700;
        if (u <= 0 || u >= 1) return '';
        const origin = gripCookie(PUFF_T, poseAt(PUFF_T, rig).body, rig);
        const grow = rig.EASING.out(Math.min(1, u / 0.42));
        return rig.xdsIcon('cloud', {
            cx: origin.cx + 0.8 + 2.4 * rig.EASING.out(u),
            cy: origin.cy - 2.8 - 6.8 * rig.EASING.out(u),
            size: 2.5 + 5.2 * grow,
            angle: -8 + 14 * u,
            color: colors.text,
            opacity: 0.44 * (1 - rig.EASING.in(u)),
        });
    }

    const FLICK_LINES = [[20.8, 17.6, 25.0, 13.8], [23.4, 20.4, 27.6, 16.6]];
    const SHAKE_L = [[4.2, 11.4, 1.8, 10.6], [3.8, 16.4, 1.4, 16.4]];
    const SHAKE_R = [[27.8, 11.4, 30.2, 10.6], [28.2, 16.4, 30.6, 16.4]];

    return {
        id: 'setup-cookies-rejected',
        family: 'Setup',
        variant: 'Bad Cookie Rejected (× Eye)',
        order: 209,
        description: 'Holds an official XDS cookie up to inspect it; a stale puff drifts out of its bite mark, making Nook recoil with a continuous arch-to-× eye morph, fling the cookie off-frame, and shake its head.',
        duration: DURATION,
        keyTimes: [0, 330, 620, 990, 1450, 1680, 1920, 2600, DURATION],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }
            const { body, face } = poseAt(elapsed, rig);

            let eye = null;
            let eyeCustom = null;
            if (elapsed < 760) {
                eye = rig.trackAt(EYE_ARCH_IN, elapsed);
            } else if (elapsed < 2820) {
                const [morph, cx, cy, size, angle] = rig.trackAt(EYE_MORPH_TRACK, elapsed);
                const archGazeX = elapsed < 1500 ? 1.40 : 0;
                const archLift = elapsed < 1500 ? 0.10 : 0;
                eyeCustom = rig.eyeMorphX({
                    morph,
                    cx,
                    cy,
                    size,
                    angle,
                    strokeWidth: 3.3,
                    color: colors.accent,
                    archGazeX,
                    archLift,
                });
            } else {
                eye = [4, 0, 0, 0, 1];
            }

            const cookie = cookieState(elapsed, body, rig);
            let overlay = renderStalePuff(elapsed, colors, rig);
            if (cookie) {
                overlay += rig.xdsIcon('cookie', {
                    cx: cookie.cx,
                    cy: cookie.cy,
                    size: 8.8,
                    scaleX: cookie.sx,
                    scaleY: cookie.sy,
                    angle: cookie.angle,
                    color: colors.accent,
                    opacity: cookie.opacity,
                    halo: colors.bg,
                    haloWidth: 1.55,
                    thicken: 0.30,
                    backingColor: colors.bg,
                });
            }
            overlay += rig.actionLines({ lines: FLICK_LINES, elapsed, start: FLICK_T, end: FLICK_T + 340, colors, stagger: 18 })
                + rig.actionLines({ lines: SHAKE_L, elapsed, start: 1820, end: 2080, colors, stagger: 12 })
                + rig.actionLines({ lines: SHAKE_R, elapsed, start: 2070, end: 2330, colors, stagger: 12 });

            return rig.composeSvg({
                colors,
                clipId: 'c-' + this.id,
                pose: {
                    body,
                    face,
                    eye: eye || [4, 0, 0, 0, 1],
                },
                eyeCustom,
                overlay,
                shadow: null,
            });
        },
    };
});
