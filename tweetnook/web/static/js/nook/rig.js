'use strict';

// NookRig draws Nook from a pose and is the one object animation modules use. It holds the body
// transform, the folder's geometry (and the spinner ring it morphs into), composeSvg and module
// registration, and gathers the helpers from tracks.js (timing and poses), icons.js (icons, props
// and action lines) and eyes.js (the eye and its morphs), which load before it.
(function (root, factory) {
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = factory(require('./tracks.js'), require('./icons.js'), require('./eyes.js'));
    } else {
        root.NookRig = factory(root.NookTracks, root.NookIcons, root.NookEyes);
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (NookTracks, NookIcons, NookEyes) {
    const {
        EASING, KAPPA, clamp, lerp, lerpPt, smoothstep, windowEnv, pt, fmtPt, opacityAttr, placeAt,
        trackAt, splineTrack, phased, warp,
        BODY_CHANNELS, FACE_CHANNELS, BODY_DEFAULTS, FACE_DEFAULTS, EYE_NEUTRAL,
        bodyOf, faceOf, eyeOf, poseAt, loopPoseAt,
    } = NookTracks;
    const {
        NEUTRAL_FOLDER_PATH, NEUTRAL_EYE_PATH, XDS_ICONS, xdsIcon, glyphMarkup, sparkleMarkup, dropletMarkup, angerMarkup,
        actionLines, burstLines, streakLines,
    } = NookIcons;
    const {
        archCurve, archShape, strokedEye, eyeArchPath, archEyeMarkup,
        eyeXMarkup, eyeRingMarkup, eyeCheckMarkup, eyeSpiralMarkup,
        eyeMorphX, eyeMorphArc, eyeMorphCheck, eyeMorphSignal, eyeMorphPadlock, padlockBrowLift, eyeMorphEyeOff,
    } = NookEyes;

    // --- Body transform ---

    // Squash, stretch and shear anchor at the foot (baseY) so Nook stays grounded; tilt pivots
    // at (pivotX, pivotY). Returns the affine matrix [a, b, c, d, e, f].
    function bodyMatrix(body) {
        const {
            hop = 0, shiftX = 0, stretch = 0, lean = 0, tilt = 0,
            pivotX = 16, pivotY = 18, baseY = 25,
        } = bodyOf(body);
        const scaleY = Math.max(.4, 1 + stretch);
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
        return [a, b, c, d, e, f];
    }

    const zoomOf = body => {
        const { zoom = 1, zoomY = 18.5 } = bodyOf(body);
        return Math.abs(zoom - 1) > .0005 ? { zoom, zoomY } : null;
    };

    function bodyTransform(body) {
        const { hop = 0, shiftX = 0, stretch = 0, lean = 0, tilt = 0 } = bodyOf(body);
        const z = zoomOf(body);
        const zoomPart = z
            ? `translate(16 ${z.zoomY.toFixed(2)}) scale(${z.zoom.toFixed(4)}) translate(-16 ${(-z.zoomY).toFixed(2)})`
            : '';
        if (!hop && !shiftX && !stretch && !lean && !tilt) return zoomPart;
        const n = v => v.toFixed(3);
        const matrix = `matrix(${bodyMatrix(body).map(n).join(' ')})`;
        return zoomPart ? `${zoomPart} ${matrix}` : matrix;
    }

    // Where a point drawn on Nook's body at (x, y) lands after the body transform, for pinning
    // props to a spot on the body.
    function worldPoint(body, x, y) {
        const [a, b, c, d, e, f] = bodyMatrix(body);
        const wx = a * x + c * y + e;
        const wy = b * x + d * y + f;
        const z = zoomOf(body);
        return z ? [16 + z.zoom * (wx - 16), z.zoomY + z.zoom * (wy - z.zoomY)] : [wx, wy];
    }

    // Nook stands on two things: the foot's round cap at (6, 25) and the bottom of the belly curl
    // at (20, 25). Both touch the ground line at rest.
    const FOOT_X = 6, BELLY_X = 20, GROUND = 27;
    // How close (in tile units) the two contacts are to level while weight passes between them.
    // It rounds the bottom of the sway from side to side, which would otherwise be a hard V.
    const HANDOVER = .5;

    // The body with its weight on the ground: a tilt left rolls onto the foot, a tilt right onto
    // the belly, and the contact carrying the weight neither slides nor sinks. bodyMatrix tilts
    // about the body's centre, which on its own drags the foot sideways and pushes it through the
    // floor. `cheek` is the face's, which raises the belly curl.
    function plant({ stretch = 0, lean = 0, tilt = 0 }, cheek = 0) {
        const [a, b, c, d, e, f] = bodyMatrix({ stretch, lean, tilt });
        // A circle's lowest point under the body transform is hypot(b, d) radii below its centre;
        // both radii include the 2-unit half stroke.
        const drop = Math.hypot(b, d);
        const foot = b * FOOT_X + d * 25 + f + 2 * drop;
        const belly = b * BELLY_X + d * (19 - cheek) + f + 8 * drop;
        const near = Math.max(HANDOVER - Math.abs(foot - belly), 0) / HANDOVER;
        const lowest = Math.max(foot, belly) + (near * near - 1) * HANDOVER / 4;
        const onFoot = smoothstep(-HANDOVER, HANDOVER, foot - belly);
        // A squash still splays both contacts evenly about the body's centre; only the tilt's drag
        // is taken out.
        const splay = 1 / Math.sqrt(1 + stretch);
        const pinFoot = 16 + (FOOT_X - 16) * splay - (a * FOOT_X + c * 25 + e);
        const pinBelly = 16 + (BELLY_X - 16) * splay - (a * BELLY_X + c * 25 + e);
        return { hop: lowest - GROUND, shiftX: lerp(pinBelly, pinFoot, onFoot), stretch, lean, tilt };
    }

    // --- Folder ---

    function folderMetrics({ ear = 0, earShift = 0, brow = 0, cheek = 0, smile = 0, footLift = 0 } = {}) {
        return {
            footY: 25 - footLift,
            earRear: 6 - .65 * ear,
            earTipX: 12 + .25 * ear + earShift,
            earTipY: 6 - 1.15 * ear,
            topY: 9 - brow,
            cornerY: 12 - brow,
            curlY: 19 - cheek,
            curlAngle: (130 + smile) * Math.PI / 180,
        };
    }

    // Spinner ring geometry: Nook's open folder already faces bottom-left (~113.5°),
    // so polar morphing rounds it into a 272° ring while the eye glides into the gap.
    const SPINNER_METRICS = (() => {
        const r = 9.75;
        const gapMidRad = 113.5 * Math.PI / 180;
        return {
            r,
            gapMidRad,
            arcStartRad: (113.5 + 44) * Math.PI / 180,
            arcEndRad: (113.5 + 360 - 44) * Math.PI / 180,
            dotX: 16 + r * Math.cos(gapMidRad),
            dotY: 16 + r * Math.sin(gapMidRad),
        };
    })();

    function sampleFolderPolar({ ear = 0, cheek = 0, smile = 0 } = {}, count = 56) {
        const { earRear, earTipX, earTipY, curlY, curlAngle } = folderMetrics({ ear, cheek, smile });
        const earBase = 9 - .65 * ear;
        const segs = [
            { line: true, x0: 6, y0: 25, x1: 6, y1: earBase },
            { cx: 9, cy: earBase, r: 3, a0: Math.PI, a1: 1.5 * Math.PI },
            { line: true, x0: 9, y0: earRear, x1: earTipX, y1: earTipY },
            { line: true, x0: earTipX, y0: earTipY, x1: 15, y1: 9 },
            { line: true, x0: 15, y0: 9, x1: 23, y1: 9 },
            { cx: 23, cy: 12, r: 3, a0: 1.5 * Math.PI, a1: 2 * Math.PI },
            { line: true, x0: 26, y0: 12, x1: 26, y1: curlY },
            { cx: 20, cy: curlY, r: 6, a0: 0, a1: curlAngle },
        ];
        let total = 0;
        for (const seg of segs) {
            seg.len = seg.line ? Math.hypot(seg.x1 - seg.x0, seg.y1 - seg.y0) : seg.r * Math.abs(seg.a1 - seg.a0);
            seg.start = total;
            total += seg.len;
        }
        const points = [];
        let prevRaw = 0, prevTheta = 0;
        for (let i = 0; i <= count; i++) {
            const dist = (i / count) * total;
            const seg = segs.find(s => dist <= s.start + s.len) || segs[segs.length - 1];
            const t = seg.len ? clamp((dist - seg.start) / seg.len, 0, 1) : 0;
            const x = seg.line ? lerp(seg.x0, seg.x1, t) : seg.cx + seg.r * Math.cos(lerp(seg.a0, seg.a1, t));
            const y = seg.line ? lerp(seg.y0, seg.y1, t) : seg.cy + seg.r * Math.sin(lerp(seg.a0, seg.a1, t));
            const dx = x - 16, dy = y - 16;
            const raw = Math.atan2(dy, dx);
            let theta = i ? prevTheta + raw - prevRaw : (raw < 0 ? raw + 2 * Math.PI : raw);
            if (i) {
                while (theta - prevTheta < -Math.PI) theta += 2 * Math.PI;
                while (theta - prevTheta > Math.PI) theta -= 2 * Math.PI;
            }
            prevRaw = raw;
            prevTheta = theta;
            points.push({ r: Math.hypot(dx, dy), theta });
        }
        return points;
    }

    const REST_FOLDER_POLAR = sampleFolderPolar();

    // The vector spinner interpolates each point in polar coordinates around the ring.
    function spinnerPoints({ ear, cheek, smile, spinMorph, spinScale = 1 }) {
        const targetR = SPINNER_METRICS.r * spinScale;
        const base = !ear && !cheek && !smile ? REST_FOLDER_POLAR : sampleFolderPolar({ ear, cheek, smile });
        const last = base.length - 1;
        return base.map((p, i) => {
            const r = lerp(p.r, targetR, spinMorph);
            const th = lerp(p.theta, lerp(SPINNER_METRICS.arcStartRad, SPINNER_METRICS.arcEndRad, i / last), spinMorph);
            return [16 + r * Math.cos(th), 16 + r * Math.sin(th)];
        });
    }

    function folderPath(face) {
        const { ear = 0, cheek = 0, smile = 0, frown = 0, spinMorph = 0, spinScale = 1 } = faceOf(face);
        const sm = clamp(spinMorph, 0, 1);
        if (sm >= .9995) {
            const r = SPINNER_METRICS.r * spinScale;
            const x0 = 16 + r * Math.cos(SPINNER_METRICS.arcStartRad);
            const y0 = 16 + r * Math.sin(SPINNER_METRICS.arcStartRad);
            const x1 = 16 + r * Math.cos(SPINNER_METRICS.arcEndRad);
            const y1 = 16 + r * Math.sin(SPINNER_METRICS.arcEndRad);
            return `M${pt(x0, y0)}A${r.toFixed(2)} ${r.toFixed(2)} 0 1 1 ${pt(x1, y1)}`;
        }
        if (sm > .0005) {
            return spinnerPoints({ ear, cheek, smile, spinMorph: sm, spinScale })
                .map(([x, y], i) => (i ? 'L' : 'M') + pt(x, y)).join('');
        }
        const { footY, earRear, earTipX, earTipY, topY, cornerY, curlY, curlAngle: angle } = folderMetrics(faceOf(face));
        // Tangent-continuous fillet between the vertical left wall (x = 6) and the ear top
        // segment (6, earRear) -> (earTipX, earTipY) so ear perks/waves never kink at x = 9.
        const earDx = Math.max(.5, earTipX - 6);
        const earDy = earTipY - earRear;
        const earLen = Math.hypot(earDx, earDy);
        const earUx = earDx / earLen;
        const earUy = earDy / earLen;
        const tanHalf = (1 - earUy) / earUx;
        const earR = clamp(
            Math.min(3, earLen * .92 * tanHalf, Math.max(.5, footY - earRear - .5) * tanHalf),
            .2,
            3,
        );
        const earT = earR / tanHalf;
        const earArcStartY = earRear + earT;
        const earArcEndX = 6 + earT * earUx;
        const earArcEndY = earRear + earT * earUy;
        const tipX = 20 + 6 * Math.cos(angle);
        const tipY = curlY + 6 * Math.sin(angle);
        const head = `M6 ${footY.toFixed(2)}L6 ${earArcStartY.toFixed(2)}`
            + `A${earR.toFixed(2)} ${earR.toFixed(2)} 0 0 1 ${pt(earArcEndX, earArcEndY)}`
            + `L${pt(earTipX, earTipY)}L15 ${topY.toFixed(2)}L23 ${topY.toFixed(2)}`
            + `A3 3 0 0 1 26 ${cornerY.toFixed(2)}`;
        const f = clamp(frown, 0, 1);
        if (f <= .0005) {
            return head + `L26 ${curlY.toFixed(2)}A6 6 0 0 1 ${pt(tipX, tipY)}`;
        }
        // Smoothly morph the 2-segment smile arc (0->90deg, 90->angle) into an inverted frown arch.
        const da = angle - Math.PI * .5;
        const k2 = (4 / 3) * Math.tan(da * .25);
        const s0 = [26, curlY];
        const s1 = [26, curlY + 6 * KAPPA];
        const s2 = [20 + 6 * KAPPA, curlY + 6];
        const s3 = [20, curlY + 6];
        const t1 = [20 - 6 * k2, curlY + 6];
        const t2 = [tipX + 6 * k2 * Math.sin(angle), tipY - 6 * k2 * Math.cos(angle)];
        const t3 = [tipX, tipY];
        const fS0 = [26, curlY + 6.0];
        const fS1 = [24.2, curlY + 4.9];
        const fS2 = [22.2, curlY + 3.5];
        const fS3 = [20.0, curlY + 3.5];
        const fT1 = [17.4, curlY + 3.5];
        const fT2 = [15.4, curlY + 4.6];
        const fT3 = [14.4, curlY + 6.3];
        const lp = (a, b) => fmtPt(lerpPt(a, b, f));
        return head
            + `L${lp(s0, fS0)}`
            + `C${lp(s1, fS1)} ${lp(s2, fS2)} ${lp(s3, fS3)}`
            + `C${lp(t1, fT1)} ${lp(t2, fT2)} ${lp(t3, fT3)}`;
    }

    // Opaque bg mask matching Nook's hollow folder interior; append after underlay items so
    // tucked or collected props occlude cleanly at full size behind Nook's brow line.
    function pocketMaskMarkup(body, face, colors) {
        const { topY, cornerY } = folderMetrics(faceOf(face));
        const tr = bodyTransform(body);
        const trAttr = tr ? ` transform="${tr}"` : '';
        const d = `M6 ${topY.toFixed(2)}L23 ${topY.toFixed(2)}A3 3 0 0 1 26 ${cornerY.toFixed(2)}L26 26L6 26Z`;
        return `<path fill="${colors.bg}"${trAttr} d="${d}"/>`;
    }

    // Spinner-dot morph: the arch shrinks along a small hop into the dot that sits in the gap of
    // the spinner ring (pair with face.spinMorph).
    function spinnerEyeShape({ morph = 0, eye = EYE_NEUTRAL, dotOffset = [0, 0] }) {
        const shrink = clamp(morph, 0, 1);
        const x = SPINNER_METRICS.dotX + dotOffset[0], y = SPINNER_METRICS.dotY + dotOffset[1];
        if (shrink >= .995) return { cx: x, baseY: y, halfW: 0 };
        const rest = archShape(eye);
        const arcLift = Math.sin(shrink * Math.PI) * 1.15;
        const keep = 1 - shrink;
        return {
            cx: lerp(rest.cx, x, shrink) - arcLift * .45,
            baseY: lerp(rest.baseY, y, shrink) + arcLift * .35,
            halfW: Math.max(.015, rest.halfW * keep),
            rise: rest.rise * keep,
            slant: rest.slant * keep,
            peakShift: rest.peakShift * keep,
        };
    }

    function eyeMorphSpinnerDot(opts = {}) {
        const shape = spinnerEyeShape(opts);
        if (shape.halfW) return strokedEye(archCurve(shape), opts.color);
        return `<circle cx="${shape.cx.toFixed(2)}" cy="${shape.baseY.toFixed(2)}" r="2" fill="${opts.color}"/>`;
    }

    // --- Frame ---

    // One frame of Nook in its tile. Layers, back to front: shadow, underlay, Nook (folder and
    // eye, inside the body transform), overlay. With no pose or layers it returns the exact
    // neutral icon.
    function composeSvg({
        colors,
        pose = null,
        eyeCustom = null,
        underlay = '',
        overlay = '',
        shadow = null,
        clipId = 'nook-c',
        // Drawn behind Nook but outside the frame's clip, for a prop thrown above the frame.
        // It's visible only where the host widens the viewBox past 0 0 32 32.
        sky = '',
    } = {}) {
        const bg = colors.bg || '#ffffff';
        const text = colors.text || '#0f1419';
        const accent = colors.accent || '#1d9bf0';
        if (!pose && !eyeCustom && !underlay && !overlay && !shadow && !sky) {
            return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">'
                + `<rect width="32" height="32" rx="7.5" fill="${bg}"/>`
                + `<path fill="${text}" d="${NEUTRAL_FOLDER_PATH}"/>`
                + `<path fill="${accent}" d="${NEUTRAL_EYE_PATH}"/>`
                + '</svg>';
        }
        const bodyTr = pose?.body ? bodyTransform(pose.body) : '';
        const eyeNode = eyeCustom != null ? eyeCustom : archEyeMarkup(pose?.eye, accent);
        const shadowNode = shadow && shadow.opacity > .005
            ? `<ellipse cx="${(shadow.cx ?? 16).toFixed(2)}" cy="${(shadow.cy ?? 28.2).toFixed(2)}" rx="${(shadow.rx ?? 7.5).toFixed(2)}" ry="${(shadow.ry ?? 1.2).toFixed(2)}" fill="${text}" opacity="${clamp(shadow.opacity, 0, 1).toFixed(3)}"/>`
            : '';
        return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">'
            + `<defs><clipPath id="${clipId}"><rect width="32" height="32" rx="7.5"/></clipPath></defs>`
            + `<rect width="32" height="32" rx="7.5" fill="${bg}"/>`
            + sky
            + `<g clip-path="url(#${clipId})">`
            + shadowNode
            + underlay
            + (bodyTr ? `<g transform="${bodyTr}">` : '<g>')
            + `<path fill="none" stroke="${text}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" d="${folderPath(pose?.face)}"/>`
            + eyeNode
            + '</g>'
            + overlay
            + '</g></svg>';
    }

    // --- Module registration ---

    // Registers an animation module and gives it the shared render behaviour:
    //   render(t, colors, rig, opts)
    // returns the exact neutral icon at t <= 0 and t >= duration (companion tiles, which are not
    // Nook, draw their own empty tile), and passes the module's render a rig whose composeSvg
    // defaults to a clip id of opts.clipId, else 'c-' + id. Live inputs a module reads (such as
    // remaining or icon) come in opts. A clip that takes a prop over from another one mid-flight
    // sets drawStart (or, handing one on, drawEnd), so that end frame is drawn, not neutral.
    function defineAnim(spec, root = null, mod = null) {
        const draw = spec.render;
        const defaultClipId = 'c-' + spec.id;
        const neutralAt = t => (spec.drawStart ? t < 0 : t <= 0) || (spec.drawEnd ? t > spec.duration : t >= spec.duration);
        spec.render = function render(t, colors, r = api, opts = {}) {
            const clipId = opts.clipId || defaultClipId;
            const scoped = Object.create(r);
            scoped.composeSvg = args => r.composeSvg({ clipId, ...args });
            if (!spec.companion && neutralAt(t)) return scoped.composeSvg({ colors });
            return draw.call(spec, t, colors, scoped, opts.clipId ? opts : { ...opts, clipId });
        };
        if (mod) mod.exports = spec;
        if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[spec.id] = spec;
        return spec;
    }

    // Registers a family file: poses and helpers shared by one family's modules. A member loads
    // it with require('./families/<name>.js'), or in a page from NookFamilies once its script has
    // run, and gets it as the second argument of its factory.
    function defineFamily(name, family, root = null, mod = null) {
        if (mod) mod.exports = family;
        if (root) (root.NookFamilies = root.NookFamilies || {})[name] = family;
        return family;
    }

    const api = {
        NEUTRAL_FOLDER_PATH, NEUTRAL_EYE_PATH, XDS_ICONS, SPINNER_METRICS, EASING, KAPPA,
        clamp, lerp, lerpPt, smoothstep, windowEnv, pt, opacityAttr, placeAt,
        trackAt, splineTrack, phased, warp,
        BODY_CHANNELS, FACE_CHANNELS, BODY_DEFAULTS, FACE_DEFAULTS, EYE_NEUTRAL,
        bodyOf, faceOf, eyeOf, poseAt, loopPoseAt,
        bodyMatrix, bodyTransform, worldPoint, plant, folderMetrics, folderPath, spinnerPoints, spinnerEyeShape, pocketMaskMarkup,
        archShape, eyeArchPath, archEyeMarkup, xdsIcon,
        eyeXMarkup, eyeRingMarkup, eyeCheckMarkup, eyeSpiralMarkup,
        eyeMorphX, eyeMorphArc, eyeMorphCheck, eyeMorphSignal, eyeMorphPadlock, padlockBrowLift, eyeMorphEyeOff, eyeMorphSpinnerDot,
        glyphMarkup, sparkleMarkup, dropletMarkup, angerMarkup,
        actionLines, burstLines, streakLines,
        composeSvg, defineAnim, defineFamily,
    };
    return api;
});
