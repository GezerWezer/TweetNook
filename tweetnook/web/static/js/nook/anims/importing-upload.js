'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const importing = node ? require('./families/importing.js') : root.NookFamilies['importing'];
    rig.defineAnim(factory(rig, importing), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, importing) {
    // Intro (the zip drops lightly onto Nook's head and Nook steadies it), a seamless loop of
    // Nook trotting in place under the load, and an outro (a squat and a spring toss the zip up
    // above the frame; it reaches the top of its arc, TOSS_APEX, as the animation ends, and
    // importing-receive or importing-corrupt drops it back from that same point).
    // Every loop channel is a periodic function of the phase whose periods divide LOOP_LEN, so
    // LOOP_END renders exactly like LOOP_START.
    const { ZIP_H, zipMarkup, THUD_ANGLES, TOSS_APEX, landingTicks } = importing;
    const STEP = 300;
    const LOOP_START = 650;
    const LOOP_LEN = 4 * STEP;
    const LOOP_END = LOOP_START + LOOP_LEN;
    const DURATION = LOOP_END + 560;
    const CONTACT = 420;
    const LAUNCH = LOOP_END + 200;
    const TAU = Math.PI * 2;
    // Weighed down a little the whole time it carries the zip, which also keeps the zip's top
    // inside the frame.
    const BASE_HOP = -1.0;
    const BASE_STRETCH = -0.1;

    // One step: up on the first 72%, then a short landing squash below the baseline.
    function bob(u) {
        return u < 0.72 ? Math.sin(Math.PI * u / 0.72) : -0.4 * Math.sin(Math.PI * (u - 0.72) / 0.28);
    }
    const stepU = p => (((p % STEP) + STEP) % STEP) / STEP;

    function loopPose(p) {
        const u = stepU(p);
        const b = bob(u);
        // Rocks one way on even steps and back on odd ones; a slower sway spans the whole loop.
        const rock = Math.sin(TAU * p / (2 * STEP));
        const sway = Math.sin(TAU * p / LOOP_LEN);
        // Alternate feet: the foot lifts on even steps and the curl (raised by `cheek`) on odd.
        const even = Math.floor(p / STEP) % 2 === 0;
        const lift = u < 0.72 ? Math.sin(Math.PI * u / 0.72) : 0;
        return {
            body: {
                hop: BASE_HOP + 0.5 * b,
                shiftX: 0.45 * rock,
                stretch: BASE_STRETCH + (b > 0 ? 0.03 * b : 0.12 * b),
                lean: -0.3 + 0.3 * rock,
                tilt: 3.2 * rock + 0.8 * sway,
            },
            face: {
                ear: 0.55 + 0.3 * Math.sin(TAU * (p - 50) / STEP),
                earShift: -0.25 * rock,
                brow: 0.2,
                cheek: 0.35 + (even ? 0 : 1.1 * lift),
                smile: 5 + 1.5 * Math.max(0, b),
                footLift: even ? 2.0 * lift : 0,
            },
            // Looking up at the load, eyes following its wobble.
            eye: [4.2 + 0.2 * b, 0.35 + 0.3 * Math.sin(TAU * (p - 80) / (2 * STEP)), 1.0, -0.08, 0.98],
        };
    }
    // The zip lags the body: it slides along the bar and tips a beat behind each rock, and hops
    // off the bar a little after each step's peak.
    function loopZip(p) {
        const lag = Math.sin(TAU * (p - 80) / (2 * STEP));
        return { slide: 0.55 * lag, bounce: 0.25 * Math.max(0, bob(stepU(p - 60))), turn: 4 * lag };
    }

    const L0 = loopPose(0);
    const L0_BODY = [L0.body.hop, L0.body.shiftX, L0.body.stretch, L0.body.lean, L0.body.tilt];
    const L0_FACE = [L0.face.ear, L0.face.earShift, L0.face.brow, L0.face.cheek, L0.face.smile, L0.face.footLift];
    const L0_EYE = L0.eye;
    const Z0 = loopZip(0);

    // [t, easing, hop, shiftX, stretch, lean, tilt]
    const INTRO_BODY = [
        [0, null, 0, 0, 0, 0, 0],
        [150, 'out', 0.1, 0.2, 0.025, 0.1, 0.5],
        [CONTACT - 20, 'smooth', 0, 0.3, 0.02, 0.1, 0.6],
        [CONTACT + 30, 'heavyIn', -1.6, 0.2, -0.15, 0, 0],
        [560, 'out', -0.85, 0.1, -0.08, 0, 0],
        [LOOP_START, 'smooth', ...L0_BODY],
    ];
    // [t, easing, ear, earShift, brow, cheek, smile, footLift] — the ear spots it first.
    const INTRO_FACE = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [120, 'snap', 1.2, 0.15, 0.5, 0.15, 2, 0],
        [CONTACT - 20, 'smooth', 1.0, 0.2, 0.6, 0.2, 3, 0],
        [CONTACT + 30, 'heavyIn', -0.8, -0.2, -0.3, 0.4, 6, 0],
        [560, 'out', 0.8, 0.1, 0.25, 0.35, 6, 0],
        [LOOP_START, 'smooth', ...L0_FACE],
    ];
    // [t, easing, rise, gazeX, lift, slant, widthScale]
    const INTRO_EYE = [
        [0, null, 4, 0, 0, 0, 1],
        [150, 'out', 4.6, 0.5, 1.3, -0.1, 0.97],
        [CONTACT - 20, 'smooth', 4.8, 0.45, 1.4, -0.1, 0.97],
        [CONTACT + 30, 'snap', 1.4, 0.3, 0.6, -0.2, 1.04],
        [560, 'out', 4.3, 0.35, 1.0, -0.08, 0.98],
        [LOOP_START, 'smooth', ...L0_EYE],
    ];

    // The toss: a deep squat, a spring that lets go of the zip at LAUNCH, a short hop, and a
    // landing spent watching it go.
    const OUT = LOOP_END;
    const OUTRO_BODY = [
        [OUT, null, ...L0_BODY],
        [OUT + 130, 'in', -1.4, 0, -0.14, 0, 0],
        [OUT + 220, 'snap', 0.85, 0, 0.06, 0, 0],
        [OUT + 320, 'out', 1.0, 0, 0.04, 0, 0],
        [OUT + 430, 'heavyIn', -0.7, 0, -0.08, 0, 0],
        [OUT + 500, 'out', 0.25, 0, 0.03, 0, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];
    const OUTRO_FACE = [
        [OUT, null, ...L0_FACE],
        [OUT + 130, 'in', -0.4, 0, 0, 0.5, 6, 0],
        [OUT + 220, 'snap', 0.9, 0.2, 0.5, 0.2, 4, 0],
        [OUT + 430, 'heavyIn', 0.3, 0, 0.2, 0.4, 6, 0],
        [OUT + 500, 'out', 1.0, 0.1, 0.5, 0.3, 5, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];
    const OUTRO_EYE = [
        [OUT, null, ...L0_EYE],
        [OUT + 130, 'in', 2.6, 0.3, 0.6, -0.05, 1.02],
        [OUT + 220, 'snap', 4.8, 0.3, 1.3, 0, 0.96],
        [OUT + 430, 'smooth', 4.2, 0.4, 1.0, 0, 0.98],
        [OUT + 500, 'out', 4.5, 0.3, 1.2, 0, 0.97],
        [DURATION, 'smooth', 4, 0, 0, 0, 1],
    ];

    function track(tr, t, rig) {
        return rig.trackAt(tr, t) || tr[tr.length - 1].slice(2);
    }

    function poseAt(t, rig) {
        if (t >= LOOP_START && t < LOOP_END) return loopPose(t - LOOP_START);
        const intro = t < LOOP_START;
        const [hop, shiftX, stretch, lean, tilt] = track(intro ? INTRO_BODY : OUTRO_BODY, t, rig);
        const [ear, earShift, brow, cheek, smile, footLift] = track(intro ? INTRO_FACE : OUTRO_FACE, t, rig);
        return {
            body: { hop, shiftX, stretch, lean, tilt },
            face: { ear, earShift, brow, cheek, smile, footLift },
            eye: track(intro ? INTRO_EYE : OUTRO_EYE, t, rig),
        };
    }

    // Where the zip sits when balanced on the top bar: its base on the bar, standing along the
    // body's up direction. `slide` moves it along the bar, `bounce` lifts it off.
    function restingZip(t, rig, { slide = 0, bounce = 0, turn = 0 } = {}) {
        const { body, face } = poseAt(t, rig);
        const [x, y] = rig.worldPoint(body, 19.4 + slide, 9 - face.brow - 1.75);
        const rad = body.tilt * Math.PI / 180;
        const lift = ZIP_H / 2 + bounce;
        return { cx: x + Math.sin(rad) * lift, cy: y - Math.cos(rad) * lift, angle: body.tilt + turn, barX: x, barY: y };
    }

    function scaled(z, w) {
        return { slide: z.slide * w, bounce: z.bounce * w, turn: z.turn * w };
    }

    function zipState(t, rig) {
        const { clamp, lerp, EASING } = rig;
        if (t <= 150 || t > DURATION) return null;
        if (t < CONTACT) {
            // Falls in from above the frame onto where the bar will be at contact.
            const u = (t - 150) / (CONTACT - 150);
            const end = restingZip(CONTACT, rig);
            return {
                cx: lerp(20.6, end.cx, EASING.smooth(u)),
                cy: lerp(-5, end.cy, 0.2 * u + 0.8 * u * u),
                angle: lerp(-10, end.angle, EASING.smooth(u)),
                falling: true,
            };
        }
        if (t < LOOP_START) {
            // A small rebound off the bar, then the loop's wobble eases in.
            const bu = clamp((t - CONTACT - 20) / 140, 0, 1);
            const rebound = bu > 0 && bu < 1 ? 0.35 * 4 * bu * (1 - bu) : 0;
            const z = scaled(Z0, EASING.smooth(clamp((t - CONTACT) / (LOOP_START - CONTACT), 0, 1)));
            return restingZip(t, rig, { ...z, bounce: z.bounce + rebound });
        }
        if (t < LOOP_END) return restingZip(t, rig, loopZip(t - LOOP_START));
        if (t < LAUNCH) {
            // The wobble settles as Nook squats for the toss.
            return restingZip(t, rig, scaled(Z0, 1 - EASING.smooth(clamp((t - OUT) / 130, 0, 1))));
        }
        // Thrown: rises and slows under gravity, tumbling half a turn, to stop at the apex
        // exactly as the animation ends.
        const u = clamp((t - LAUNCH) / (DURATION - LAUNCH), 0, 1);
        const from = restingZip(LAUNCH, rig);
        return {
            cx: lerp(from.cx, TOSS_APEX[0], u),
            cy: lerp(from.cy, TOSS_APEX[1], 1 - (1 - u) ** 2),
            angle: lerp(from.angle, TOSS_APEX[2], u),
            flying: true,
        };
    }

    return {
        id: 'importing-upload',
        family: 'Importing',
        variant: 'Carrying the Zip',
        order: 185,
        description: 'The archive .zip drops lightly onto Nook\'s head; Nook steadies it and trots in place under the load, the zip wobbling a beat behind each step, until a squat and a spring toss it high above the frame and Nook lands watching it reach the top of its arc.',
        duration: DURATION,
        keyTimes: [0, 150, CONTACT + 30, LOOP_START + 0.36 * STEP, LOOP_START + 1.36 * STEP, OUT + 130, OUT + 220, OUT + 430, DURATION],
        // Nook trots in place carrying the zip on its head; the ending tosses it to TOSS_APEX above
        // the frame, which is where importing-receive and importing-corrupt drop it from.
        loop: [LOOP_START, LOOP_END],
        marks: { carrying: LOOP_START, toss: LOOP_END },
        // The last frame still draws the zip at the apex, so the handoff never drops it.
        drawEnd: true,
        render(elapsed, colors, rig) {
            const { body, face, eye } = poseAt(elapsed, rig);
            const zip = zipState(elapsed, rig);

            let underlay = '';
            let overlay = '';
            let sky = '';
            if (zip?.flying) {
                // In the air it's drawn outside the frame's clip so it stays visible above it.
                sky = zipMarkup(zip, colors);
                // Two quick ticks either side of where it left, clear of the zip itself.
                const from = restingZip(LAUNCH, rig);
                const streaks = [[from.cx - 4.6, from.cy - 0.8, from.cx - 5.5, from.cy - 2.6], [from.cx + 4.6, from.cy - 1.2, from.cx + 5.5, from.cy - 3.0]];
                sky += rig.actionLines({ lines: streaks, elapsed, start: LAUNCH, end: LAUNCH + 230, colors, stagger: 18 });
            } else if (zip) {
                underlay = zipMarkup(zip, colors);
                if (zip.falling) {
                    const streaks = landingTicks(restingZip(CONTACT, rig));
                    overlay += rig.actionLines({ lines: streaks, elapsed, start: CONTACT - 200, end: CONTACT, colors, stagger: 18 });
                }
            }
            // A light tap off the bar where the zip lands.
            if (elapsed > CONTACT && elapsed < CONTACT + 220) {
                const r = restingZip(elapsed, rig);
                overlay += rig.actionLines({
                    lines: rig.burstLines({ cx: r.barX, cy: r.barY - 1.2, r0: 4.1, r1: 6.0, angles: THUD_ANGLES }),
                    elapsed, start: CONTACT, end: CONTACT + 220, colors, stagger: 12,
                });
            }
            return rig.composeSvg({
                colors,
                pose: { body, face, eye },
                underlay,
                overlay,
                sky,
                shadow: null,
            });
        },
    };
});
