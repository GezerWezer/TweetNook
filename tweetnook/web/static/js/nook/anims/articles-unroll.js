'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const articles = node ? require('./families/articles.js') : root.NookFamilies['articles'];
    rig.defineAnim(factory(rig, articles), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, articles) {
    // Articles 1 — Stub to Full Article Unroll (Core Loop):
    // A compact preview stub glides into the sky above Nook's crouch and settles. Nook coils, and
    // the stub rolls flat with it; Nook flicks, tossing the roll up to the top of the frame, where
    // it becomes the article and unrolls downward like a blind. Nook reads it left to right, then
    // the article lifts, drops into Nook's pocket and Nook catches it with a squash.
    const { LOOP_START, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, ARTICLE, STUB, HALF_H, ARTICLE_W, STUB_W } = articles;
    const PERIOD = 3400;
    const LOOP_END = LOOP_START + PERIOD; // 3940
    const LOOP = [LOOP_START, LOOP_END];
    const DURATION = LOOP_END + 900;      // 4840

    // Loop clock p in [0..3400ms]:
    //   0..700:     the stub glides in from the right and settles above the brow; Nook tracks it
    //   700..1340:  Nook coils (the stub rolls flat), flicks it up, and it unrolls into the article
    //   1340..2380: a left-to-right read of the article
    //   2380..3400: the article dips, lifts, drops into the pocket -> catch squash -> seam
    const CYCLE = articles.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [340, null, -1.90, -0.100],
            [690, null, -2.06, -0.118],
            [880, 'launch', -2.50, -0.165],
            [990, null, -1.52, -0.066],
            [1180, null, -2.12, -0.122],
            [1400, null, -1.98, -0.108],
            [2200, null, -1.96, -0.105],
            [2390, null, -2.12, -0.124],
            [2520, null, -1.86, -0.095],
            [2675, 'hit', -2.15, -0.130],
            [2770, null, -2.56, -0.172],
            [3030, null, -1.80, -0.087],
            [3220, null, -2.10, -0.120],
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [360, null, -0.12, 0.36, 1.8],
            [700, null, -0.45, -0.10, -0.5],
            [890, null, -0.52, -0.42, -2.4],
            [1010, null, -0.36, 0.55, 2.9],
            [1220, null, -0.52, -0.22, -1.2],
            [1520, null, -0.66, -0.45, -2.2],
            [2220, null, -0.36, 0.34, 1.7],
            [2520, null, -0.44, 0.06, 0.3],
            [2790, null, -0.48, -0.10, -0.5],
            [3060, null, -0.46, -0.18, -1.0],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [380, null, 0.88, 0.28, 0.30, 0.38, 4, 0, 0],
            [715, null, 0.74, 0.14, 0.22, 0.42, 5, 0, 0],
            [905, null, 0.16, -0.18, -0.24, 0.30, 3, 0, 0],
            [1020, null, 1.22, 0.26, 0.60, 0.78, 9, 0.50, 0],
            [1230, null, 0.84, 0.06, 0.30, 0.84, 10, 0, 0],
            [1370, null, 0.98, 0.12, 0.36, 0.86, 10, 0, 0],
            [1790, null, 0.78, -0.10, 0.22, 0.64, 7, 0, 0],
            [2210, null, 0.84, 0.20, 0.28, 0.90, 10, 0, 0],
            [2540, null, 0.98, 0.08, 0.80, 0.82, 9, 0.18, 0],
            [2700, null, 0.70, -0.02, 0.10, 1.00, 11, 0, 0],
            [2795, null, 0.30, -0.08, -0.18, 1.12, 13, 0, 0],
            [3060, null, 0.90, 0.06, 0.36, 0.98, 10, 0, 0],
            [3240, null, 0.56, 0.10, 0.12, 0.40, 4.5, 0, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [330, null, 4.36, 1.50, 0.95, -0.10, 0.96],
            [560, null, 4.34, 0.80, 1.05, -0.06, 0.97],
            [700, null, 4.32, 0.48, 1.10, -0.04, 0.97],
            [870, null, 2.40, 0.32, 0.72, 0, 1.02],
            [985, null, 4.56, 0.26, 1.26, -0.08, 0.95],
            [1180, null, 4.40, -0.20, 1.18, -0.08, 0.96],
            [1440, null, 3.70, -1.15, 1.12, -0.14, 0.98],
            [2140, null, 3.62, 1.32, 1.16, 0.14, 0.98],
            [2400, null, 4.10, 0.40, 1.16, -0.02, 0.97],
            [2520, null, 4.44, 0.34, 1.30, -0.04, 0.96],
            [2690, null, 2.60, 0.22, 1.50, -0.05, 0.97],
            [2790, null, -0.82, 0.16, 2.25, -0.06, 0.97],
            [3070, null, 3.62, 0.60, 0.96, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = articles.ending(LOOP_END, DURATION);

    // The stub: [cx, cy, angle, scaleX, scaleY]. After the shared glide and coil it is tossed up
    // to where the article's top edge will hang.
    const SWAP = 990;   // the roll becomes the article here, at the same footprint
    const FADE = 50;    // the article fades in over the roll, which it covers exactly
    const TOP = 0.70;   // the article's top edge while it hangs
    const ROLL_SY = 0.30;
    const ROLL_SX = 1.15;
    const STUB_PATH = rig.splineTrack([
        ...articles.STUB_GLIDE,
        [SWAP, 'hold', 19.4, TOP + HALF_H * STUB * ROLL_SY, -1, ROLL_SX, ROLL_SY],
    ]);
    // The article unrolls from the roll's footprint with its top edge fixed: [scaleX, scaleY, angle].
    const UNROLL = rig.splineTrack([
        [SWAP, 'launch', (ROLL_SX * STUB * STUB_W) / (ARTICLE * ARTICLE_W), (ROLL_SY * STUB) / ARTICLE, -1],
        [1150, null, 1.02, 1.07, -3],
        [1250, null, 0.995, 0.975, -2],
        [1340, 'hold', 1, 1, -1.5],
    ]);
    // Hanging and read: [cx, cy, angle]; a dip, then the lift before the drop.
    const HOVER = rig.splineTrack([
        [1340, 'hold', 19.4, TOP + HALF_H * ARTICLE, -1.5],
        [1760, null, 19.15, 4.88, -1.0],
        [2180, null, 19.62, 4.80, 1.6],
        [2380, 'hold', 19.5, 4.98, 1.0],
        [2520, 'hold', 19.5, 4.55, 0],
    ]);
    const DROP = [2520, 2850];

    return {
        id: 'articles-unroll',
        family: 'Articles',
        variant: 'Stub → Full Article Unroll',
        order: 240,
        description: 'A compact preview stub glides into the open sky, Nook coils and flicks it upward so it unrolls into a full XDS article page, scans the fresh lines, and tucks it full-size behind its brow.',
        duration: DURATION,
        keyTimes: [0, 540, 1140, 1980, 2580, 3140, 3540, 3940, DURATION],
        // Every articles clip shares this seam pose at LOOP_START, so the active reads shuffle at
        // cycle ends and rate-limit or fail can be queued in at any seam.
        loop: [LOOP_START, LOOP_END],
        marks: { read: LOOP_START, done: LOOP_END },
        variants: ['articles-unroll', 'articles-deep-read', 'articles-page-flip'],
        render(elapsed, colors, rig) {
            const { smoothstep } = rig;
            const { body, face, eye } = articles.poseAt(elapsed, LOOP, CYCLE, END);

            let behindItems = '';
            let overlay = '';

            if (elapsed > LOOP_START && elapsed < LOOP_END) {
                const p = (elapsed - LOOP_START) % PERIOD;

                // The article: unrolling, hanging, then dropping into the pocket.
                let art = null;
                if (p > SWAP && p < DROP[1]) {
                    if (p < 1340) {
                        const [sx, sy, angle] = UNROLL(p);
                        art = [19.4, TOP + HALF_H * ARTICLE * sy, angle, sx, sy];
                    } else if (p < DROP[0]) {
                        art = [...HOVER(p), 1, 1];
                    } else {
                        art = articles.stow(body, face, HOVER(DROP[0]), (p - DROP[0]) / (DROP[1] - DROP[0]));
                    }
                }

                // The stub, until the article has faded in over it. Through the fade it keeps the
                // article's footprint, so none of it shows around the article's edges.
                if (p > 0 && p < SWAP + FADE) {
                    let stub = STUB_PATH(Math.min(p, SWAP));
                    if (art) {
                        const [cx, cy, angle, sx, sy] = art;
                        stub = [cx, cy, angle, (sx * ARTICLE * ARTICLE_W) / (STUB * STUB_W), (sy * ARTICLE) / STUB];
                    }
                    behindItems += articles.icon(rig, 'post', colors, stub, STUB);
                }
                if (art) behindItems += articles.icon(rig, 'articles', colors, art, ARTICLE, smoothstep(SWAP, SWAP + FADE, p));

                // Pop rays out to either side of the unrolling page: clear of its full width, above
                // the perked ear on the left and inside the tile's rounded corner on the right.
                if (p > SWAP && p < SWAP + 260) {
                    const rays = rig.burstLines({ cx: 19.4, cy: 2.6, r0: 6.4, r1: 7.7, angles: [-100, -82, 82, 100] });
                    overlay += rig.actionLines({
                        lines: rays, elapsed: p, start: SWAP, end: SWAP + 260, colors, opacity: 0.9, stagger: 16,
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
