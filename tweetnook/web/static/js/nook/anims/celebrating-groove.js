'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    rig.defineAnim(factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    // A count-in crouch, four beats of hip sway (left, right, left, right) with a bounce on every
    // off-beat and heel kicks on the right-hand beats, a coil, the snap into the finale pose, a
    // drifting hold, then a fall that lands with weight and settles.
    //
    // Every channel is a spline, so the sway swings through the centre at speed and only rests at
    // its extremes, and each crouch is a rounded dip rather than a bounce off a hard floor. Each
    // beat's extreme is followed by a key a little short of it, so the pose lands slightly past
    // where it holds and drifts back. Hop and stretch have their own rows so the landing can hit
    // the floor at speed while the sway eases out; ear and brow trail the body by about 40ms.
    const { splineTrack } = rig;

    // [shiftX, lean, tilt]
    const SWAY = splineTrack([
        [0, 'hold', 0, 0, 0],
        [130, null, 0.15, -0.30, 1.4],           // count-in: a little lean against beat 1
        [240, null, -1.62, 0.80, -9.4],          // beat 1: left
        [305, null, -1.50, 0.72, -8.7],
        [430, null, -0.05, 0.00, -0.3],
        [560, null, 1.58, -0.80, 8.8],           // beat 2: right
        [625, null, 1.46, -0.72, 8.2],
        [750, null, 0.05, 0.00, 0.3],
        [880, null, -1.70, 0.90, -9.6],          // beat 3: left, bigger
        [945, null, -1.58, 0.82, -9.0],
        [1070, null, -0.05, 0.00, -0.3],
        [1200, null, 1.62, -0.85, 9.0],          // beat 4: right
        [1265, null, 1.50, -0.78, 8.4],
        [1450, null, 0.20, -0.55, 2.4],          // coil, swinging through into the snap
        [1545, null, -0.98, 1.30, -7.2],         // snap past the pose
        [1610, null, -0.90, 1.22, -6.7],
        [2070, null, -0.80, 1.08, -6.0],         // a hold that keeps drifting
        [2200, null, 0.00, -0.02, 0.1],
        [2280, null, 0.10, -0.16, 0.8],          // the landing's counter-swing
        [2390, null, -0.02, 0.03, -0.15],
        [2500, 'hold', 0, 0, 0],
    ]);

    // [hop, stretch]: the dips come 110-120ms before each beat and the rise to the beat is
    // quicker than the fall from it, so the bounce springs.
    const BOUNCE = splineTrack([
        [0, 'hold', 0, 0],
        [130, null, -0.85, -0.105],
        [230, null, 1.10, 0.050],
        [305, null, 0.98, 0.040],
        [430, null, -0.65, -0.095],
        [550, null, 0.98, 0.034],
        [625, null, 0.86, 0.026],
        [750, null, -0.70, -0.100],
        [870, null, 1.18, 0.050],
        [945, null, 1.05, 0.040],
        [1070, null, -0.75, -0.105],
        [1190, null, 1.00, 0.034],
        [1265, null, 0.88, 0.026],
        [1450, null, -0.95, -0.130],             // wind-up coil
        [1540, null, 1.42, 0.065],               // the snap overshoots...
        [1610, null, 1.30, 0.052],               // ...and settles into the pose
        [2070, null, 1.10, 0.040],
        [2195, 'hit', 0.00, 0.030],              // feet meet the floor at speed
        [2265, null, -0.34, -0.065],             // squash takes the weight
        [2370, null, 0.07, 0.012],
        [2500, 'hold', 0, 0],
    ]);

    // [ear, earShift, brow], about 40ms behind the body. The ear perks less on the right-hand
    // beats, whose clockwise tilt already raises it toward the top of the tile.
    const EAR = splineTrack([
        [0, 'hold', 0, 0, 0],
        [95, null, 0.20, 0.05, 0.05],
        [170, null, -0.65, 0.15, -0.30],
        [285, null, 1.28, -0.45, 0.60],
        [345, null, 1.18, -0.40, 0.56],
        [470, null, -0.45, -0.05, 0.10],
        [600, null, 0.82, 0.45, 0.52],
        [665, null, 0.76, 0.42, 0.48],
        [790, null, -0.48, 0.05, 0.10],
        [925, null, 1.32, -0.50, 0.70],
        [985, null, 1.22, -0.46, 0.66],
        [1110, null, -0.52, -0.05, 0.12],
        [1240, null, 0.84, 0.50, 0.56],
        [1305, null, 0.78, 0.46, 0.52],
        [1485, null, -0.80, 0.20, -0.35],
        [1580, null, 1.42, -0.38, 0.98],
        [1650, null, 1.32, -0.34, 0.92],
        [2100, null, 1.16, -0.30, 0.82],
        [2240, null, -0.36, 0.08, -0.10],        // flops after the feet land
        [2330, null, 0.14, -0.02, 0.05],
        [2420, null, -0.03, 0.00, 0.00],
        [2500, 'hold', 0, 0, 0],
    ]);

    // [footLift]: planted through the left-hand beats, peels up from each dip into a heel kick on
    // the right-hand beats, and lands at speed on the next dip.
    const FOOT = splineTrack([
        [0, 'hold', 0],
        [130, null, 0.12],
        [250, 'hold', 0],
        [340, 'hold', 0],
        [430, null, 0.35],
        [550, null, 2.85],
        [625, null, 2.60],
        [750, 'land', 0],
        [960, 'hold', 0],
        [1070, null, 0.35],
        [1190, null, 3.00],
        [1265, null, 2.75],
        [1450, 'land', 0],
        [1545, null, 2.30],                      // heel flair on the snap
        [1610, null, 2.15],
        [2070, null, 1.85],
        [2195, 'land', 0],
        [2500, 'hold', 0],
    ]);

    // [cheek, smile], about 25ms behind the body: the grin pops wide on the left-hand beats.
    const GRIN = splineTrack([
        [0, 'hold', 0, 0],
        [150, null, 0.75, -4.0],
        [270, null, 2.25, -11.2],
        [330, null, 2.10, -10.6],
        [455, null, 0.95, -5.2],
        [585, null, 0.58, -6.2],
        [650, null, 0.62, -6.0],
        [775, null, 1.00, -5.5],
        [905, null, 2.45, -12.2],
        [970, null, 2.30, -11.6],
        [1095, null, 1.05, -6.0],
        [1225, null, 0.62, -7.1],
        [1290, null, 0.66, -6.9],
        [1475, null, 0.85, -4.0],
        [1570, null, 2.20, -13.8],
        [1635, null, 2.12, -13.4],
        [2090, null, 1.95, -12.4],
        [2230, null, 0.40, -2.4],
        [2295, null, 0.30, -2.0],
        [2400, null, 0.06, -0.4],
        [2500, 'hold', 0, 0],
    ]);

    // [rise, gazeX, lift, slant, widthScale]: a happy squint that follows each sway, a tighter
    // squint into the coil, a beaming arch for the finale and a blink as the feet land.
    const EYE = splineTrack([
        [0, 'hold', 4, 0, 0, 0, 1],
        [130, null, 2.25, -0.35, 0.95, 0.10, 1.06],
        [250, null, 2.50, -1.00, 1.32, 0.26, 1.08],
        [310, null, 2.48, -0.95, 1.31, 0.24, 1.08],
        [440, null, 2.00, 0.00, 1.05, 0.00, 1.10],
        [570, null, 2.50, 1.00, 1.32, -0.26, 1.08],
        [630, null, 2.48, 0.95, 1.31, -0.24, 1.08],
        [760, null, 1.95, 0.00, 1.08, 0.00, 1.10],
        [890, null, 2.40, -1.05, 1.40, 0.28, 1.09],
        [950, null, 2.38, -1.00, 1.39, 0.26, 1.09],
        [1080, null, 1.90, 0.00, 1.10, 0.00, 1.11],
        [1210, null, 2.40, 1.05, 1.40, -0.28, 1.09],
        [1275, null, 2.38, 1.00, 1.39, -0.26, 1.09],
        [1455, null, 1.70, 0.10, 0.95, 0.00, 1.12],
        [1555, null, 4.80, -0.30, 0.86, 0.22, 1.04],
        [1620, null, 4.72, -0.28, 0.84, 0.20, 1.035],
        [2080, null, 4.60, -0.24, 0.76, 0.18, 1.03],
        [2215, null, 3.40, 0.00, 0.30, 0.02, 1.02],
        [2330, null, 4.08, 0.02, 0.05, -0.01, 1.00],
        [2500, 'hold', 4, 0, 0, 0, 1],
    ]);

    // A music note pops on each off-beat dip, thrown off the side Nook is about to sway away from:
    // into the top-right corner before the left-hand beats and the top-left corner before the
    // right-hand ones, the only sky that stays clear of the ear and brow until the note has
    // floated off. The notes are drawn in the sky layer, outside the tile's rounded clip, so a
    // corner never cuts them; Setup shows about 2.3 units above the tile at completion and the
    // Jobs panel 20, where a note fades once it is well clear of the tile. They rock with the
    // sway.
    const NOTES = [
        { start: 130, x: 27.1, y: 2.6, size: 5.0, float: 0.0030 },
        { start: 430, x: 3.2, y: 2.4, size: 4.6, float: 0.0050 },
        { start: 750, x: 27.1, y: 2.6, size: 5.0, float: 0.0030 },
        { start: 1070, x: 3.2, y: 2.2, size: 4.6, float: 0.0045 },
    ];
    const NOTE_PUFF = 0.6;      // the pop's small upward kick...
    const NOTE_TAU = 60;        // ...and how quickly it is spent (ms)
    const NOTE_ACCEL = 0.00003; // the float picks up after the note's first 300ms, so each is
                                // gone before the next note on its side pops
    const NOTE_LIFE = 950;

    // Snap rays on the finale pose, in the open strip right of Nook's wall (Nook leans left).
    const FINALE_LINES = rig.burstLines({ cx: 25.0, cy: 14.2, r0: 4.2, r1: 5.7, angles: [52, 90, 128] });

    function floatingNote(elapsed, spec, colors, rig) {
        const { start, x, y, size, float } = spec;
        const dt = elapsed - start;
        if (dt <= 0 || dt >= NOTE_LIFE) return '';
        const cy = y - NOTE_PUFF * (1 - Math.exp(-dt / NOTE_TAU)) - float * dt - NOTE_ACCEL * Math.max(0, dt - 300) ** 2;
        const pop = rig.EASING.backOut(rig.clamp(dt / 120, 0, 1));
        const show = rig.smoothstep(0, 55, dt) * (1 - rig.smoothstep(3, 9, -cy));
        const [, , tilt] = SWAY(elapsed - 60);
        return rig.xdsIcon('music', {
            cx: x,
            cy,
            size: size * (0.55 + 0.45 * pop),
            angle: tilt * 1.3,
            color: colors.accent,
            opacity: show,
            halo: colors.bg,
        });
    }

    return {
        id: 'celebrating-groove',
        family: 'Celebrating',
        variant: 'Happy Disco Groove',
        order: 61,
        description: 'Grooves through a punchy four-beat side-to-side disco dance with wide hip sways, high heel kicks, and music notes popping off on every off-beat before snapping into a cheeky finale pose and landing with a squash.',
        duration: 2500,
        keyTimes: [0, 130, 260, 580, 900, 1220, 1450, 1610, 2500],
        render(elapsed, colors, rig) {
            const [shiftX, lean, tilt] = SWAY(elapsed);
            const [hop, stretch] = BOUNCE(elapsed);
            const [ear, earShift, brow] = EAR(elapsed);
            const [footLift] = FOOT(elapsed);
            const [cheek, smile] = GRIN(elapsed);
            const eye = EYE(elapsed);

            const overlay = rig.actionLines({ lines: FINALE_LINES, elapsed, start: 1545, end: 1925, colors, stagger: 22 });
            let sky = '';
            for (let i = 0; i < NOTES.length; i++) {
                sky += floatingNote(elapsed, NOTES[i], colors, rig);
            }

            return rig.composeSvg({
                colors,
                pose: {
                    body: { hop, shiftX, stretch, lean, tilt },
                    face: { ear, earShift, brow, cheek, smile, footLift },
                    eye,
                },
                overlay,
                sky,
            });
        },
    };
});
