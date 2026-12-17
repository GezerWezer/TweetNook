'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    rig.defineAnim(factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    const DURATION = 3250;

    function smooth01(t, t0, t1) {
        if (t <= t0) return 0;
        if (t >= t1) return 1;
        const u = (t - t0) / (t1 - t0);
        return u * u * (3 - 2 * u);
    }

    function ellipsePoint(cx, cy, rx, ry, tiltRad, theta) {
        const lx = rx * Math.cos(theta);
        const ly = ry * Math.sin(theta);
        const cosT = Math.cos(tiltRad);
        const sinT = Math.sin(tiltRad);
        return [
            cx + lx * cosT - ly * sinT,
            cy + lx * sinT + ly * cosT,
        ];
    }

    // [t, easing, hop, shiftX, stretch, lean, tilt]
    const BODY_BASE = [
        [0, null, 0, 0, 0, 0, 0],
        [105, 'out', -0.68, -1.08, -0.065, -1.30, -6.2],
        [190, 'in', -0.18, 0.25, 0.032, 0.50, 2.2],
        [320, 'out', 0, 0, 0, 0, 0],
        [1640, 'smooth', 0, 0, 0, 0, 0],
        // Settle into an unhurried dazed lopsided hang (1720..2230ms)
        [1900, 'out', -0.36, -0.42, -0.030, -0.45, -4.6],
        [2150, 'smooth', -0.42, -0.52, -0.034, -0.52, -5.2],
        // Quick crouch into rapid brrr! head-shake
        [2260, 'in', -1.25, 0, -0.102, 0, -1.5],
        [2420, 'out', 0.38, 0, 0.042, 0, 0],
        [2680, 'smooth', 0.14, 0, 0.016, 0, 0],
        [2795, 'out', 0.36, 0, 0.040, 0, 0.6],
        [2925, 'smooth', -0.10, 0, -0.020, 0, -0.25],
        [3075, 'out', 0.03, 0, 0.006, 0, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0],
    ];

    // [t, easing, ear, earShift, brow, cheek, smile, footLift]
    const FACE_BASE = [
        [0, null, 0, 0, 0, 0, 0, 0],
        [105, 'out', 0.60, -0.46, 0.45, 0.16, 3, 0.16],
        [195, 'in', -0.46, 0.20, -0.28, -0.30, -7, 0],
        [320, 'out', 0, 0, 0, 0, 0, 0],
        [1640, 'smooth', 0, 0, 0, 0, 0, 0],
        [1850, 'out', -0.42, -0.28, -0.30, -0.30, -7, 0.20],
        [2150, 'smooth', -0.50, -0.32, -0.34, -0.34, -8, 0.18],
        [2260, 'in', -0.75, 0, -0.70, -0.40, -11, 0],
        [2680, 'out', 0.28, 0, 0.12, 0.12, 0, 0],
        [2795, 'out', 0.58, 0.12, 0.40, 0.32, 6, 0],
        [2920, 'smooth', 0.14, 0, -0.12, 0.06, 1, 0],
        [3070, 'out', -0.04, 0, 0.04, 0, 0, 0],
        [DURATION, 'smooth', 0, 0, 0, 0, 0, 0],
    ];

    // Arch eye track (active before 190ms and from 2260ms to DURATION)
    // [t, easing, rise, gazeX, lift, slant, widthScale]
    const EYE_ARCH = [
        [0, null, 4.0, 0, 0, 0, 1.0],
        [80, 'out', 4.45, -0.95, 0.16, -0.34, 1.04],
        [140, 'in', 2.38, -0.45, 0.34, -0.16, 0.94],
        [190, 'in', -0.40, 0.14, 0.56, 0, 0.78],
        [2260, null, -0.86, 0, 0.54, 0, 0.85],
        [2665, 'smooth', -0.76, 0, 0.50, 0, 0.87],
        [2790, 'backOut', 4.38, 0, 0.08, 0, 1.03],
        [2910, 'in', -0.52, 0, 0.46, 0, 0.91],
        [3040, 'backOut', 4.10, 0, 0, 0, 1.01],
        [DURATION, 'smooth', 4.0, 0, 0, 0, 1.0],
    ];

    return {
        id: 'confused-spiral',
        family: 'Confused',
        variant: 'Dizzy Spiral Wobble',
        order: 31,
        description: 'Spins via a quick blink into a hypnotic spiral eye while swaying in a wide drunken figure-8 under two orbiting stars, lingers in a dazed tilted pause, then shakes its head brrr! and blinks clear.',
        duration: DURATION,
        keyTimes: [0, 205, 580, 1020, 1440, 1960, 2430, 2795, DURATION],

        render(elapsed, colors, rig) {
            const baseB = rig.trackAt(BODY_BASE, elapsed) || [0, 0, 0, 0, 0];
            const baseF = rig.trackAt(FACE_BASE, elapsed) || [0, 0, 0, 0, 0, 0];

            // 1. Wide Drunken Figure-8 Wobble + Dazed Pause (~2070ms total dizzy charm: 190ms .. 2260ms)
            const wobbleIn = smooth01(elapsed, 160, 320);
            const wobbleOut = 1 - smooth01(elapsed, 2165, 2262);
            const wobbleEnv = wobbleIn * wobbleOut;
            // Smoothly damp wobble amplitude into the dazed pause (1640..2200ms)
            const pauseDamp = 1 - 0.66 * smooth01(elapsed, 1580, 1880);

            const sWobble = rig.clamp((elapsed - 180) / 1820, 0, 1);
            const phi = 11.4 * (1 - (1 - sWobble) ** 1.82) + 0.25 * smooth01(elapsed, 1880, 2250);

            const wAmp = wobbleEnv * pauseDamp;
            const wShiftX = 1.88 * Math.sin(phi) * wAmp;
            const wTilt = 9.5 * Math.sin(phi - 1.35) * wAmp;
            const wLean = 1.15 * Math.sin(phi - 1.05) * wAmp;
            const wHop = (-0.92 - 0.50 * Math.cos(2 * phi - 0.4) * pauseDamp) * wobbleEnv;
            const wStretch = (-0.042 + 0.038 * Math.cos(2 * phi - 0.4) * pauseDamp) * wobbleEnv;

            const wEar = (-1.04 + 0.30 * Math.sin(phi - 1.6) * pauseDamp) * wobbleEnv;
            const wEarShift = 0.68 * Math.sin(phi - 1.55) * wAmp;
            const wBrow = (-0.52 + 0.22 * Math.cos(phi - 0.9) * pauseDamp) * wobbleEnv;
            const wCheek = (-0.42 + 0.40 * Math.sin(phi - 1.3) * pauseDamp) * wobbleEnv;
            const wSmile = (-13 + 7.5 * Math.sin(phi - 0.8) * pauseDamp) * wobbleEnv;
            const wFootLift = Math.max(0, 0.56 * Math.sin(phi - 0.4)) * wAmp;

            // 2. Energetic Head-Shake "brrr!" (2260ms .. 2685ms)
            let shakeEnv = 0;
            let shakeTheta = 0;
            if (elapsed > 2260 && elapsed < 2685) {
                const u = (elapsed - 2260) / 425;
                shakeEnv = Math.sin(Math.PI * u) ** 1.22 * (1 - 0.22 * u);
                shakeTheta = u * 4.25 * Math.PI * 2;
            }
            const sShiftX = 1.72 * Math.sin(shakeTheta) * shakeEnv;
            const sTilt = 9.4 * Math.sin(shakeTheta - 0.25) * shakeEnv;
            const sLean = 1.95 * Math.sin(shakeTheta) * shakeEnv;
            const sEarShift = 1.38 * Math.sin(shakeTheta - 0.68) * shakeEnv;
            const sEar = 0.44 * Math.cos(shakeTheta * 2) * shakeEnv;
            const sCheek = 0.34 * Math.sin(shakeTheta - 0.5) * shakeEnv;
            const sSmile = 5.2 * Math.sin(shakeTheta) * shakeEnv;

            const shiftX = baseB[1] + wShiftX + sShiftX;
            const hop = baseB[0] + wHop;
            const stretch = baseB[2] + wStretch;
            const lean = baseB[3] + wLean + sLean;
            const tilt = baseB[4] + wTilt + sTilt;

            const pose = {
                body: { hop, shiftX, stretch, lean, tilt },
                face: {
                    ear: baseF[0] + wEar + sEar,
                    earShift: baseF[1] + wEarShift + sEarShift,
                    brow: baseF[2] + wBrow,
                    cheek: baseF[3] + wCheek + sCheek,
                    smile: baseF[4] + wSmile + sSmile,
                    footLift: baseF[5] + wFootLift,
                },
                eye: [4, 0, 0, 0, 1],
            };

            // 3. Eye: Blink -> Continuously Spinning Spiral -> Squint Shake -> Unhurried Blink Recovery
            let eyeCustom = null;
            if (elapsed >= 190 && elapsed < 2260) {
                const openU = rig.clamp((elapsed - 190) / 95, 0, 1);
                const closeU = smooth01(elapsed, 2175, 2260);
                const openScaleY = openU < 1 ? 0.18 + 0.82 * rig.EASING.backOut(openU) : 1;
                const sy = openScaleY * (1 - 0.82 * closeU);
                const sx = (1.12 - 0.12 * smooth01(elapsed, 190, 275)) * (1 + 0.10 * closeU);

                const spinMain = rig.clamp((elapsed - 190) / 1620, 0, 1);
                const spinTail = rig.clamp((elapsed - 1810) / 450, 0, 1);
                const spiralAngle = 25 + 1280 * spinMain + 185 * (1 - (1 - spinTail) ** 2.1);

                const wanderAmp = smooth01(elapsed, 230, 380) * (1 - closeU);
                const eyeCx = 16 + 0.72 * Math.cos(phi - 0.4) * wanderAmp * (0.45 + 0.55 * pauseDamp);
                const eyeCy = 17.50 + 0.30 * Math.sin(2 * phi) * wanderAmp * (0.45 + 0.55 * pauseDamp);
                const sw = 2.15 + 0.70 * (1 - smooth01(elapsed, 190, 270)) + 0.70 * closeU;

                const rawSpiral = rig.eyeSpiralMarkup({
                    cx: eyeCx,
                    cy: eyeCy,
                    radius: 4.12,
                    // Leave a full pixel between the coils at the sprite scale.
                    turns: colors.pixel ? 1.3 : 1.5,
                    angle: spiralAngle,
                    strokeWidth: colors.pixel ? sw * .75 : sw,
                    color: colors.accent,
                    opacity: 1,
                });
                if (Math.abs(sx - 1) > 0.005 || Math.abs(sy - 1) > 0.005) {
                    eyeCustom = `<g transform="translate(${eyeCx.toFixed(2)} ${eyeCy.toFixed(2)}) `
                        + `scale(${sx.toFixed(3)} ${sy.toFixed(3)}) `
                        + `translate(${(-eyeCx).toFixed(2)} ${(-eyeCy).toFixed(2)})">${rawSpiral}</g>`;
                } else {
                    eyeCustom = rawSpiral;
                }
            } else {
                const arch = rig.trackAt(EYE_ARCH, elapsed) || [4, 0, 0, 0, 1];
                const shakeGaze = 1.32 * Math.sin(shakeTheta) * shakeEnv;
                const shakeSlant = 0.52 * Math.sin(shakeTheta) * shakeEnv;
                pose.eye = [
                    arch[0],
                    arch[1] + shakeGaze,
                    arch[2],
                    arch[3] + shakeSlant,
                    arch[4],
                ];
            }

            // 4. Two clear orbiting canonical XDS stars overhead (size ~ 5.8, 215ms .. 2610ms)
            let overlay = '';
            if (elapsed > 215 && elapsed < 2610) {
                const tOrb = Math.min(elapsed, 2260);
                const sOrb = rig.clamp((tOrb - 215) / 2045, 0, 1);
                const thetaBase = -2.85 + 18.6 * (1 - (1 - sOrb) ** 1.58);

                const popU = rig.clamp((elapsed - 215) / 150, 0, 1);
                const popScale = popU < 1 ? rig.EASING.backOut(popU) : 1;
                const inOp = smooth01(elapsed, 215, 295);

                const lagPhi = Math.max(0, phi - 0.45);
                const lagShift = elapsed < 2260
                    ? 1.25 * Math.sin(lagPhi) * wAmp + 0.65 * baseB[1]
                    : 0.45 * baseB[1];
                const orbitCx = 16 + lagShift;
                const orbitCy = 4.65 - 0.16 * Math.min(0, hop + 0.9);
                const orbitRx = 5.25;
                const orbitRy = 1.05;
                const orbitTilt = (0.34 * (wTilt + baseB[4]) * Math.PI) / 180;

                if (elapsed <= 2260) {
                    const stars = [thetaBase, thetaBase + Math.PI];
                    stars.sort((a, b) => Math.sin(a) - Math.sin(b));

                    for (let i = 0; i < stars.length; i++) {
                        const th = stars[i];
                        const depth = Math.sin(th);
                        const [sx, sy] = ellipsePoint(orbitCx, orbitCy, orbitRx, orbitRy, orbitTilt, th);
                        const starSize = 5.8 * popScale * (0.90 + 0.16 * depth);
                        const starOp = inOp * (0.80 + 0.20 * depth);

                        overlay += rig.xdsIcon('star', {
                            cx: sx,
                            cy: sy,
                            size: starSize,
                            angle: (th * 85) % 360,
                            color: colors.accent,
                            opacity: starOp,
                            halo: colors.bg,
                            haloWidth: 1.45,
                        });
                    }
                } else {
                    // Flung outward left & right by the rapid brrr! head-shake
                    const pFling = rig.clamp((elapsed - 2260) / 350, 0, 1);
                    const flingEase = 1 - (1 - pFling) ** 2.4;
                    const flingFade = 0.92 * (1 - pFling) ** 1.5;
                    const flingSize = Math.max(0.8, 5.6 * (1 - 0.68 * pFling));
                    const baseAngles = [thetaBase, thetaBase + Math.PI];

                    for (let i = 0; i < baseAngles.length; i++) {
                        const th = baseAngles[i];
                        const [bx, by] = ellipsePoint(orbitCx, orbitCy, orbitRx, orbitRy, 0, th);
                        const dir = bx < orbitCx ? -1 : 1;
                        const fx = bx + dir * 5.0 * flingEase;
                        const fy = by - 0.85 * flingEase + 2.4 * pFling * pFling;
                        overlay += rig.xdsIcon('star', {
                            cx: fx,
                            cy: fy,
                            size: flingSize,
                            angle: ((th * 85) + dir * 210 * pFling) % 360,
                            color: colors.accent,
                            opacity: flingFade,
                            halo: colors.bg,
                            haloWidth: 1.4,
                        });
                    }
                }
            }

            return rig.composeSvg({
                colors,
                pose,
                eyeCustom,
                overlay,
            });
        },
    };
});
