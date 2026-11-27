'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    const articles = node ? require('./families/articles.js') : root.NookFamilies['articles'];
    rig.defineAnim(factory(rig, articles), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig, articles) {
    // Articles 3 — Multi-Page Flip & Stack:
    // An accent article cover glides in upper right. Two text-coloured pages slide out from behind
    // it, arch left with a 3D turn and drop behind Nook's brow, each caught with a bounce. Then the
    // cover centres for a hero hold, drops into the pocket, and Nook puffs up proudly.
    const { LOOP_START, SEAM_Y, SEAM_X, SEAM_FACE, SEAM_EYE, STUB, ENTER_X } = articles;
    const PERIOD = 3600;
    const LOOP_END = LOOP_START + PERIOD; // 4140
    const LOOP = [LOOP_START, LOOP_END];
    const DURATION = LOOP_END + 900;      // 5040

    // Loop clock p in [0..3600ms]:
    //   0..560:     the cover glides in upper right and settles
    //   520..1140:  page 1 slides out from behind it, arches left, turns and drops -> bounce
    //   1260..1880: page 2 does the same
    //   1940..2520: the cover slides to the centre for a hero hold
    //   2520..3600: it lifts, drops into the pocket -> proud chest puff -> seam
    const CYCLE = articles.splines({
        bodyY: [
            [0, 'hold', ...SEAM_Y],
            [280, null, -1.94, -0.104],
            [560, null, -2.05, -0.115],
            [800, null, -1.94, -0.104],
            [1000, 'hit', -2.12, -0.125],
            [1080, null, -2.42, -0.155],
            [1300, null, -1.90, -0.098],
            [1540, null, -1.94, -0.104],
            [1740, 'hit', -2.14, -0.127],
            [1820, null, -2.44, -0.158],
            [2100, null, -1.88, -0.096],
            [2520, null, -1.94, -0.104],
            [2670, null, -1.84, -0.094],
            [2820, 'hit', -2.15, -0.130],
            [2910, null, -2.56, -0.172],
            [3200, null, -1.64, -0.070],
            [3420, null, -2.10, -0.120],
            [PERIOD, 'hold', ...SEAM_Y],
        ],
        bodyX: [
            [0, 'hold', ...SEAM_X],
            [290, null, -0.12, 0.35, 1.8],
            [560, null, -0.35, 0.15, 0.8],
            [830, null, -0.62, -0.48, -2.6],
            [1090, null, -0.58, -0.22, -1.2],
            [1310, null, -0.35, 0.25, 1.4],
            [1570, null, -0.68, -0.56, -3.0],
            [1830, null, -0.55, -0.20, -1.0],
            [2120, null, -0.45, 0.08, 0.4],
            [2540, null, -0.46, 0.02, 0.1],
            [2930, null, -0.48, -0.08, -0.4],
            [3240, null, -0.45, -0.18, -1.1],
            [PERIOD, 'hold', ...SEAM_X],
        ],
        face: [
            [0, 'hold', ...SEAM_FACE],
            [305, null, 0.84, 0.26, 0.28, 0.38, 4, 0, 0],
            [575, null, 0.78, 0.18, 0.34, 0.46, 5, 0, 0],
            [830, null, 1.04, -0.18, 0.62, 0.65, 7, 0.50, 0],
            [1015, null, 0.70, -0.14, 0.20, 0.85, 9, 0, 0],
            [1100, null, 0.40, -0.12, 0.02, 1.00, 10, 0, 0],
            [1320, null, 0.90, 0.22, 0.42, 0.68, 7, 0, 0],
            [1575, null, 1.10, -0.22, 0.66, 0.78, 9, 0.58, 0],
            [1755, null, 0.72, -0.12, 0.20, 0.92, 10, 0, 0],
            [1840, null, 0.40, -0.10, 0.02, 1.08, 11, 0, 0],
            [2140, null, 0.94, 0.10, 0.46, 0.88, 10, 0.18, 0],
            [2560, null, 0.98, 0.10, 0.84, 0.84, 9, 0.22, 0],
            [2840, null, 0.70, -0.02, 0.10, 1.00, 11, 0, 0],
            [2930, null, 0.34, -0.08, -0.18, 1.16, 13, 0, 0],
            [3220, null, 0.94, 0.08, 0.42, 1.18, 12, 0.28, 0],
            [3430, null, 0.56, 0.10, 0.14, 0.42, 4.5, 0, 0],
            [PERIOD, 'hold', ...SEAM_FACE],
        ],
        eye: [
            [0, 'hold', ...SEAM_EYE],
            [285, null, 4.34, 1.42, 0.96, -0.10, 0.96],
            [545, null, 4.34, 0.95, 1.10, -0.08, 0.97],
            [810, null, 4.38, -0.82, 1.18, -0.14, 0.96],
            [1000, null, 3.20, -0.40, 1.00, -0.08, 0.99],
            [1080, null, 1.75, -0.25, 0.92, -0.04, 1.02],
            [1300, null, 4.34, 0.90, 1.12, 0.08, 0.97],
            [1550, null, 4.42, -0.88, 1.20, -0.14, 0.96],
            [1740, null, 3.20, -0.35, 1.00, -0.08, 0.99],
            [1820, null, 1.65, -0.20, 0.92, -0.04, 1.02],
            [2100, null, 4.38, 0.30, 1.14, -0.04, 0.97],
            [2540, null, 4.44, 0.26, 1.24, -0.04, 0.96],
            [2835, null, 2.60, 0.20, 1.50, -0.05, 0.97],
            [2925, null, -1.00, 0.15, 2.25, -0.06, 0.96],
            [3230, null, 3.45, 0.55, 1.02, -0.05, 0.97],
            [PERIOD, 'hold', ...SEAM_EYE],
        ],
    });
    const END = articles.ending(LOOP_END, DURATION);

    // The cover: [cx, cy, angle]. A recoil as each page slides out from behind it is added on top.
    const COVER = rig.splineTrack([
        [0, null, ENTER_X, 5.7, 11],
        [260, null, 27.0, 4.35, 5],
        [440, null, 21.65, 4.85, 2.2],
        [560, 'hold', 22.0, 4.9, 3],
        [1940, 'hold', 22.0, 4.9, 3],
        [2200, null, 18.75, 4.75, -2.5],
        [2340, null, 19.08, 4.92, -1.8],
        [2520, 'hold', 19.0, 4.9, -2],
        [2670, 'hold', 19.05, 4.5, 0],
    ]);
    const DROP = [2670, 2980];
    // Each page starts hidden behind the cover, slides out and arches left, turning edge-on and
    // over, comes to rest at the top of its fall and drops into the pocket face down.
    const PAGES = [
        { t0: 520, tDrop: 845, tEnd: 1140 },
        { t0: 1260, tDrop: 1585, tEnd: 1880 },
    ];
    const REST = [14.8, 4.6, -12];

    return {
        id: 'articles-page-flip',
        family: 'Articles',
        variant: 'Multi-Page Flip & Stack',
        order: 242,
        description: 'Two crisp text-contrast pages arch off an XDS article cover with 3D turns and tuck behind Nook’s brow in rhythm, then the full cover centers and shelves with a proud bounce.',
        duration: DURATION,
        keyTimes: [0, 540, 1340, 2080, 2740, 3260, 3680, 4140, DURATION],
        loop: [LOOP_START, LOOP_END],
        marks: { read: LOOP_START, done: LOOP_END },
        render(elapsed, colors, rig) {
            const { lerp, EASING, smoothstep } = rig;
            const { body, face, eye } = articles.poseAt(elapsed, LOOP, CYCLE, END);

            let behindItems = '';

            if (elapsed > LOOP_START && elapsed < LOOP_END) {
                const p = (elapsed - LOOP_START) % PERIOD;

                // Pages first, so they slide out from behind the cover rather than appearing on it.
                for (const pg of PAGES) {
                    if (p <= pg.t0 || p >= pg.tEnd) continue;
                    let page;
                    if (p < pg.tDrop) {
                        const u = (p - pg.t0) / (pg.tDrop - pg.t0);
                        const e = EASING.smooth(u);
                        const turn = Math.cos(Math.PI * smoothstep(0.2, 0.85, u));
                        page = [
                            lerp(22.0, REST[0], e),
                            lerp(4.9, REST[1], e) - 1.55 * articles.bump(u),
                            lerp(3, REST[2], e),
                            Math.sign(turn || 1) * Math.max(0.12, Math.abs(turn)),
                            1,
                        ];
                    } else {
                        const u = (p - pg.tDrop) / (pg.tEnd - pg.tDrop);
                        page = [...articles.stow(body, face, REST, u, { slotX: 18.2, angle: -4 }), -1, 1];
                    }
                    behindItems += articles.icon(rig, 'post', colors, page, STUB);
                }

                if (p > 0 && p < DROP[1]) {
                    let cover;
                    if (p < DROP[0]) {
                        const [cx, cy, angle] = COVER(p);
                        const kick = PAGES.reduce((s, pg) => s + articles.bump((p - pg.t0 - 20) / 240), 0);
                        cover = [cx + 0.5 * kick, cy - 0.3 * kick, angle + 4 * kick];
                    } else {
                        cover = articles.stow(body, face, COVER(DROP[0]), (p - DROP[0]) / (DROP[1] - DROP[0]), { slotX: 19.0, angle: -4 });
                    }
                    behindItems += articles.icon(rig, 'articles', colors, cover, 8.4);
                }
            }

            const underlay = behindItems ? behindItems + rig.pocketMaskMarkup(body, face, colors) : '';

            return rig.composeSvg({
                colors,
                pose: { body, face, eye },
                underlay,
                shadow: null,
            });
        },
    };
});
