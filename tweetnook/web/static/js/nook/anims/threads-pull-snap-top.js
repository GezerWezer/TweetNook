'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    // Companion Top Tile for threads-pull-snap (Variant 4 Fail State: Bottom-Anchored Post Queue).
    // Active post strains stubbornly until the cord snaps below at u=1080ms, recoils upward,
    // then slides off-right in exact lockstep with Nook's broken swaying cord (exitDx = slideP * 15.8)
    // as the next post advances into place.
    const LOOP_START = 680;
    const PERIOD = 3860;
    const LOOP_END = LOOP_START + PERIOD; // 4540
    const DURATION = LOOP_END + 660;      // 5200

    const POST_D = 'M6.5 2A3.5 3.5 0 0 0 3 5.5v13A3.5 3.5 0 0 0 6.5 22h11a3.5 3.5 0 0 0 3.5-3.5v-13A3.5 3.5 0 0 0 17.5 2zM16 14H8v-2h8zm0-4H8V8h8z';

    const SEAM_HUB = [0.10, 0.22, 1.3, -0.014];
    const HUB_CYCLE = [
        [0, null, ...SEAM_HUB],
        [360, 'smooth', 0.30, 0.48, 4.4, -0.044],
        [540, 'smooth', 0.22, 0.36, 3.0, -0.030],
        [980, 'in', 0.48, 0.58, 5.8, -0.072],
        [1078, 'smooth', 0.50, 0.60, 6.0, -0.075],
        [1245, 'backOut', -0.54, -2.15, -7.6, 0.074],
        [1470, 'smooth', 0.14, 0.12, 1.5, -0.012],
        [1820, 'smooth', -0.10, -0.35, -1.6, 0.012],
        [2780, 'smooth', -0.06, -0.28, -1.3, 0.010],
        [3560, 'linear', 0.0, 0.0, 0.0, 0.0],
        [3650, 'snap', 0.24, 0.44, 2.5, -0.028],
        [PERIOD, 'smooth', ...SEAM_HUB],
    ];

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

    function composeTopSvg({ colors, clipId, inner }) {
        const bg = colors.bg;
        const transparent = Boolean(colors.transparent);
        const bgRect = transparent ? '' : `<rect width="32" height="32" rx="7.5" fill="${bg}"/>`;
        const clipRect = transparent
            ? '<rect width="32" height="32"/>'
            : '<rect width="32" height="32" rx="7.5"/>';
        return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">'
            + `<defs><clipPath id="${clipId}">${clipRect}</clipPath></defs>`
            + bgRect
            + `<g clip-path="url(#${clipId})">${inner}</g></svg>`;
    }

    return {
        id: 'threads-pull-snap-top',
        family: 'Threads Top',
        variant: 'Top: Fail — Bottom-Anchored Post Recoils & Exits',
        order: 233,
        companion: true,
        loop: [LOOP_START, LOOP_END],
        description: 'Bottom-anchored active post strains until the thread snaps below, recoils upward, then slides off-right in lockstep with Nook’s swaying broken cord as the next post moves in.',
        duration: DURATION,
        keyTimes: [0, 680, 1720, 2380, 2940, 3560, 4120, 4540, DURATION],

        render(elapsed, colors, rig) {
            const clipId = 'c-' + this.id;
            if (elapsed <= 0 || elapsed >= this.duration) {
                return composeTopSvg({ colors, clipId, inner: '' });
            }

            const { clamp, lerp, EASING } = rig;
            const remaining = colors.remaining == null ? 4 : colors.remaining;
            const hasNext = remaining > 1;
            let postsLayer = '';

            if (elapsed < LOOP_START) {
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
            } else if (elapsed < LOOP_END) {
                const u = elapsed - LOOP_START;
                const hub = rig.trackAt(HUB_CYCLE, u);
                let hubDraw = hub;

                if (u < 1080) {
                    let shakeX = 0;
                    if (u >= 800) {
                        const build = clamp((u - 800) / 280, 0, 1);
                        shakeX = Math.sin((u - 800) * 0.20) * (0.18 + 0.30 * build);
                    }
                    if (shakeX) hubDraw = [hub[0] + shakeX, hub[1], hub[2], hub[3]];
                    postsLayer += renderQueueBehind(remaining, 0, colors, rig);
                    postsLayer += postCardMarkup({
                        cx: 22.8 + hubDraw[0], cy: 26.0 + hubDraw[1], size: 10.6,
                        tilt: hubDraw[2], stretch: hubDraw[3], color: colors.text,
                    });
                } else {
                    const shiftP = EASING.smooth(clamp((u - 2940) / 320, 0, 1));

                    if (u < 3140) {
                        const slideP = u > 2780 ? EASING.in(clamp((u - 2780) / 360, 0, 1)) : 0;
                        const exitDx = slideP * 15.8;
                        const failHub = u > 2780
                            ? [hub[0] + exitDx, hub[1] - Math.sin(slideP * Math.PI) * 0.6, hub[2] + slideP * 7, hub[3]]
                            : hub;
                        postsLayer += postCardMarkup({
                            cx: 22.8 + failHub[0], cy: 26.0 + failHub[1], size: 10.6,
                            tilt: failHub[2], stretch: failHub[3],
                            opacity: clamp(1 - (slideP - 0.65) / 0.35, 0, 1),
                            color: colors.text,
                        });
                    }

                    if (u < 2940) {
                        postsLayer += renderQueueBehind(remaining, 0, colors, rig);
                    } else {
                        postsLayer += renderQueueBehind(remaining, shiftP, colors, rig);
                        if (hasNext) {
                            const settled = u >= 3260;
                            let tremorY = 0;
                            let tremorTilt = 0;
                            if (u >= 3260 && u < 3560) {
                                const tp = (u - 3260) / 300;
                                tremorY = Math.sin(tp * Math.PI) * 0.14;
                                tremorTilt = Math.sin(tp * Math.PI * 3) * 0.6;
                            }
                            postsLayer += postCardMarkup({
                                cx: lerp(11.6, 22.8, shiftP) + (settled ? hub[0] : 0),
                                cy: lerp(26.9, 26.0, shiftP) + (settled ? hub[1] + tremorY : 0),
                                size: lerp(8.8, 10.6, shiftP),
                                tilt: (settled ? hub[2] + tremorTilt : 0),
                                stretch: settled ? hub[3] : 0,
                                opacity: lerp(0.65, 1.0, shiftP),
                                color: colors.text,
                            });
                        }
                    }
                }
            } else {
                const outT = elapsed - LOOP_END;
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

            return composeTopSvg({ colors, clipId, inner: postsLayer });
        },
    };
});
