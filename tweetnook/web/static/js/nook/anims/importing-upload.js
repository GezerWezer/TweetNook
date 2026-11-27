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
    const { splineTrack } = rig;
    const { ZIP_H, zipMarkup, TOSS_APEX, clearTicks, clearThud } = importing;
    const STEP = 300;
    const LOOP_START = 650;
    const LOOP_LEN = 4 * STEP;
    const LOOP_END = LOOP_START + LOOP_LEN;
    const DURATION = LOOP_END + 560;
    const CONTACT = 420;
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

    // The loop's velocity where the intro joins it (leaving LOOP_START) and where the outro
    // leaves it (arriving at LOOP_END), so neither hand-off stops the motion dead.
    const flat = p => {
        const { body: b, face: f, eye: e } = loopPose(p);
        return [[b.hop, b.shiftX, b.stretch, b.lean, b.tilt], [f.ear, f.earShift, f.brow, f.cheek, f.smile, f.footLift], e];
    };
    const slope = (p0, p1) => {
        const b = flat(p1);
        return flat(p0).map((xs, k) => xs.map((x, i) => (b[k][i] - x) / (p1 - p0)));
    };
    const [L0_BODY, L0_FACE, L0_EYE] = flat(0);
    const [IN_BODY_V, IN_FACE_V, IN_EYE_V] = slope(0, 1);
    const [OUT_BODY_V, OUT_FACE_V, OUT_EYE_V] = slope(LOOP_LEN - 1, LOOP_LEN);
    const Z0 = loopZip(0);

    // The zip drops lightly onto the bar: Nook spots it (the ear first), lifts to meet it, gives
    // under it on contact and settles into the trot.
    // [t, mode, hop, shiftX, stretch, lean, tilt]
    const INTRO_BODY = splineTrack([
        [0, null, 0, 0, 0, 0, 0],
        [150, null, 0.1, 0.2, 0.025, 0.1, 0.5],
        [CONTACT - 50, 'hold', 0.14, 0.3, 0.03, 0.1, 0.6],
        [CONTACT, 'hit', 0.02, 0.28, 0.005, 0.08, 0.5],
        [CONTACT + 55, 'hold', -1.6, 0.2, -0.15, 0, 0],
        [LOOP_START, { vel: IN_BODY_V }, ...L0_BODY],
    ]);
    // [t, mode, ear, earShift, brow, cheek, smile, footLift] — the ear leads the look and trails
    // the impact.
    const INTRO_FACE = splineTrack([
        [0, null, 0, 0, 0, 0, 0, 0],
        [110, null, 1.2, 0.15, 0.5, 0.15, 2, 0],
        [CONTACT - 30, 'hold', 1.0, 0.2, 0.6, 0.2, 3, 0],
        [CONTACT + 15, 'hit', 0.75, 0.15, 0.45, 0.25, 4, 0],
        [CONTACT + 80, 'hold', -0.8, -0.2, -0.3, 0.4, 6, 0],
        [LOOP_START, { vel: IN_FACE_V }, ...L0_FACE],
    ]);
    // [t, mode, rise, gazeX, lift, slant, widthScale] — watches it fall, winces on contact.
    const INTRO_EYE = splineTrack([
        [0, null, 4, 0, 0, 0, 1],
        [150, null, 4.6, 0.5, 1.3, -0.1, 0.97],
        [CONTACT, 'launch', 4.8, 0.45, 1.4, -0.1, 0.97],
        [CONTACT + 45, 'hold', 1.4, 0.3, 0.6, -0.2, 1.04],
        [CONTACT + 85, 'hold', 1.7, 0.3, 0.65, -0.18, 1.03],
        [LOOP_START, { vel: IN_EYE_V }, ...L0_EYE],
    ]);

    // The toss carries straight on from the trot: a squat that sinks to rest, a spring out of it
    // that lets go of the zip on the way up, a hop, and a landing spent watching it go.
    const OUT = LOOP_END;
    const SQUAT = OUT + 150;
    const APEX = OUT + 275;
    const TOUCH = OUT + 370;
    const OUTRO_BODY = splineTrack([
        [OUT, { vel: OUT_BODY_V }, ...L0_BODY],
        [SQUAT, 'launch', -1.45, 0, -0.15, 0, 0],
        [SQUAT + 45, null, 0.05, 0, 0.075, 0, 0.4],
        [APEX, 'hold', 1.0, 0, 0.025, -0.15, 1.2],
        [TOUCH - 30, null, 0.45, 0, 0.045, -0.1, 0.9],
        [TOUCH, 'hit', 0, 0, 0.03, -0.05, 0.6],
        [TOUCH + 50, 'hold', -0.6, 0, -0.085, 0, 0.2],
        [TOUCH + 120, null, 0.15, 0, 0.02, 0, 0],
        [DURATION, 'hold', 0, 0, 0, 0, 0],
    ]);
    const OUTRO_FACE = splineTrack([
        [OUT, { vel: OUT_FACE_V }, ...L0_FACE],
        [SQUAT + 20, 'launch', -0.4, 0, 0, 0.5, 6, 0],
        [SQUAT + 100, null, 0.9, 0.2, 0.5, 0.2, 4, 0],
        [APEX + 25, 'hold', 1.1, 0.2, 0.6, 0.25, 4, 0],
        [TOUCH + 55, 'hold', 0.25, 0, 0.15, 0.4, 6, 0],
        [TOUCH + 125, null, 0.95, 0.1, 0.45, 0.3, 5, 0],
        [DURATION, 'hold', 0, 0, 0, 0, 0, 0],
    ]);
    const OUTRO_EYE = splineTrack([
        [OUT, { vel: OUT_EYE_V }, ...L0_EYE],
        [SQUAT, 'launch', 2.6, 0.3, 0.6, -0.05, 1.02],
        [SQUAT + 90, null, 4.8, 0.3, 1.3, 0, 0.96],
        [APEX + 40, 'hold', 4.9, 0.35, 1.45, 0, 0.96],
        [TOUCH + 50, null, 4.2, 0.4, 1.0, 0, 0.98],
        [TOUCH + 120, null, 4.5, 0.3, 1.1, 0, 0.97],
        [DURATION, 'hold', 4, 0, 0, 0, 1],
    ]);

    function poseAt(t) {
        if (t >= LOOP_START && t < LOOP_END) return loopPose(t - LOOP_START);
        const intro = t < LOOP_START;
        const [hop, shiftX, stretch, lean, tilt] = (intro ? INTRO_BODY : OUTRO_BODY)(t);
        const [ear, earShift, brow, cheek, smile, footLift] = (intro ? INTRO_FACE : OUTRO_FACE)(t);
        return {
            body: { hop, shiftX, stretch, lean, tilt },
            face: { ear, earShift, brow, cheek, smile, footLift },
            eye: (intro ? INTRO_EYE : OUTRO_EYE)(t),
        };
    }

    // Where the zip sits when balanced on the top bar: its base on the bar, standing along the
    // body's up direction. `slide` moves it along the bar, `bounce` lifts it off.
    function restingZip(t, rig, { slide = 0, bounce = 0, turn = 0 } = {}) {
        const { body, face } = poseAt(t);
        const [x, y] = rig.worldPoint(body, 19.4 + slide, 9 - face.brow - 1.75);
        const rad = body.tilt * Math.PI / 180;
        const lift = ZIP_H / 2 + bounce;
        return { cx: x + Math.sin(rad) * lift, cy: y - Math.cos(rad) * lift, angle: body.tilt + turn, barX: x, barY: y };
    }

    function scaled(z, w) {
        return { slide: z.slide * w, bounce: z.bounce * w, turn: z.turn * w };
    }

    // The zip leaves the bar when the spring has slowed to the speed a free throw from there
    // needs to stop at TOSS_APEX as the animation ends, so it never jumps ahead of the bar or
    // sinks into it.
    const FLIGHT_V = (t, cy) => 2 * (TOSS_APEX[1] - cy) / (DURATION - t);
    const LAUNCH = (() => {
        for (let t = SQUAT + 1; t < APEX; t++) {
            const v = restingZip(t + 0.5, rig).cy - restingZip(t - 0.5, rig).cy;
            if (v < 0 && v >= FLIGHT_V(t, restingZip(t, rig).cy)) return t;
        }
        return SQUAT + 45;
    })();
    const FROM = restingZip(LAUNCH, rig);
    const FROM_V = restingZip(LAUNCH + 0.5, rig).cy - restingZip(LAUNCH - 0.5, rig).cy;
    // [x, y, angle] the drop-in starts from, at rest above the 14-unit sky the Setup host draws.
    const DROP_FROM = [20.6, -19.5, -12];

    function zipState(t, rig) {
        const { clamp, lerp, EASING } = rig;
        if (t <= 0 || t > DURATION) return null;
        if (t < CONTACT) {
            // Falls from rest above the sky the host draws, so it comes into view already moving,
            // onto where the bar will be at contact.
            const u = t / CONTACT;
            const end = restingZip(CONTACT, rig);
            return {
                cx: lerp(DROP_FROM[0], end.cx, u),
                cy: lerp(DROP_FROM[1], end.cy, u * u),
                angle: lerp(DROP_FROM[2], end.angle, u),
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
        // Thrown: leaves at the bar's own speed and slows to rest at the apex exactly as the
        // animation ends, tumbling half a turn.
        const T = DURATION - LAUNCH;
        const u = clamp((t - LAUNCH) / T, 0, 1);
        const u2 = u * u, u3 = u2 * u;
        return {
            cx: lerp(FROM.cx, TOSS_APEX[0], 3 * u2 - 2 * u3),
            cy: (2 * u3 - 3 * u2 + 1) * FROM.cy + (u3 - 2 * u2 + u) * T * FROM_V + (3 * u2 - 2 * u3) * TOSS_APEX[1],
            angle: lerp(FROM.angle, TOSS_APEX[2], u),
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
        keyTimes: [0, 150, CONTACT + 55, LOOP_START + 0.36 * STEP, LOOP_START + 1.36 * STEP, SQUAT, SQUAT + 90, TOUCH + 50, DURATION],
        // Nook trots in place carrying the zip on its head; the ending tosses it to TOSS_APEX above
        // the frame, which is where importing-receive and importing-corrupt drop it from.
        loop: [LOOP_START, LOOP_END],
        marks: { carrying: LOOP_START, toss: LOOP_END },
        // The last frame still draws the zip at the apex, so the handoff never drops it.
        drawEnd: true,
        render(elapsed, colors, rig) {
            const { body, face, eye } = poseAt(elapsed);
            const zip = zipState(elapsed, rig);

            let overlay = '';
            let sky = '';
            // The zip is always drawn outside the frame's clip: on the way in, on the bar (whose
            // spring lifts it past the tile's top edge just before the throw) and in the air.
            // It stays inside the tile's rounded corners while it rides the bar.
            if (zip) sky = zipMarkup(zip, colors);
            if (zip?.flying) {
                // Two quick ticks either side of where it left, wide enough to clear the zip's
                // corners as it tumbles past them and high enough to clear Nook's hop.
                const streaks = [[FROM.cx - 7.7, FROM.cy - 2.2, FROM.cx - 8.3, FROM.cy - 4.6], [FROM.cx + 7.7, FROM.cy - 2.4, FROM.cx + 8.3, FROM.cy - 4.8]];
                sky += rig.actionLines({ lines: streaks, elapsed, start: LAUNCH + 10, end: LAUNCH + 240, colors, stagger: 18 });
            } else if (zip?.falling) {
                sky += rig.actionLines({ lines: clearTicks(restingZip(CONTACT, rig)), elapsed, start: CONTACT - 200, end: CONTACT, colors, stagger: 18 });
            }
            // A light tap off the bar where the zip lands, clear of the zip's halo.
            if (elapsed > CONTACT && elapsed < CONTACT + 220) {
                const r = restingZip(elapsed, rig);
                overlay += rig.actionLines({
                    lines: clearThud(r.barX, r.barY - 1.2),
                    elapsed, start: CONTACT, end: CONTACT + 220, colors, stagger: 12,
                });
            }
            return rig.composeSvg({
                colors,
                pose: { body, face, eye },
                overlay,
                sky,
                shadow: null,
            });
        },
    };
});
