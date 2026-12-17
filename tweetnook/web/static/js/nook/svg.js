'use strict';

// NookSvg: renders NookPlayer frame mixes into a persistent inline <svg> by updating
// attributes and caching serialized overlay/underlay slots instead of re-parsing an SVG string.
(function (root, factory) {
    if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./pixel.js'), require('./pixel-layers.js'));
    else root.NookSvg = factory(root.NookPixel, root.NookPixelLayers);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (NookPixel, NookPixelLayers) {
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const wrapOp = (markup, op) => (op >= 0.999 ? markup : `<g opacity="${op.toFixed(3)}">${markup}</g>`);
    const serialize = list => (list.length ? list.map(([s, op]) => wrapOp(s, op)).join('') : '');

    // Keep paint references live in a clip's markup. The same accent draws the eye
    // and the props, whose layers can supply different paints. Halos stay opaque.
    function readColors(svgEl, { dialog = false } = {}) {
        const style = getComputedStyle(svgEl || document.documentElement);
        const read = name => style.getPropertyValue(name).trim();
        const bg = (dialog && read('--dialog-bg')) || read('--bg-primary');
        return {
            pixel: Boolean(NookPixel.palette(document.documentElement.dataset?.theme)),
            bg: bg || (dialog ? '#000000' : '#ffffff'),
            text: read('--nook-ink') ? 'var(--nook-ink)' : read('--text-primary') || (dialog ? '#e7e9ea' : '#0f1419'),
            accent: read('--nook-accent') ? 'var(--nook-accent)' : read('--accent-color') || '#1d9bf0',
        };
    }

    function svgNode(doc, tag, attrs = {}) {
        const el = doc.createElementNS(SVG_NS, tag);
        for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
        return el;
    }

    function create(svgEl, {
        rig = typeof globalThis !== 'undefined' ? globalThis.NookRig : null,
        sky = 14,
        trail = { behind: 48, ahead: 14 },
        // Units past the tile's sides that a framed Nook may draw into. A host with no visible
        // tile (the jobs panel) widens the clip to the whole viewBox, so a hop or a lean isn't
        // cut at an edge nobody can see; the default keeps the tile's rounded clip.
        side = null,
        idPrefix = 'nook-setup',
        onUnframed = null,
    } = {}) {
        const doc = svgEl?.ownerDocument || document;
        const clipId = `${idPrefix}-clip`;
        const fadeId = `${idPrefix}-trail-fade`;
        const trailId = `${idPrefix}-trail`;
        let nodes = null;
        let domCache = null;
        // How far above the tile and past its sides a widened clip reaches (see setClip).
        let clipTop = sky;
        let clipSide = side;

        function ensureSvgDom() {
            if (!svgEl || nodes) return nodes;
            const { behind, ahead } = trail;
            const x = -behind;
            const y = -sky;
            const w = 32 + behind + ahead;
            const h = 32 + sky;
            const at = frameX => ((frameX - x) / w).toFixed(3);
            const defs = svgNode(doc, 'defs');
            const clip = svgNode(doc, 'clipPath', { id: clipId });
            const clipRect = svgNode(doc, 'rect', side == null
                ? { width: '32', height: '32', rx: '7.5' }
                : { x: String(-clipSide), y: String(-clipTop), width: String(32 + 2 * clipSide), height: String(32 + clipTop) });
            clip.appendChild(clipRect);
            const grad = svgNode(doc, 'linearGradient', {
                id: fadeId,
                gradientUnits: 'userSpaceOnUse',
                x1: String(x),
                x2: String(x + w),
                y1: '0',
                y2: '0',
            });
            for (const [frameX, shade] of [[x, '#000'], [-22, '#555'], [2, '#fff'], [32, '#fff'], [x + w, '#000']]) {
                grad.appendChild(svgNode(doc, 'stop', { offset: at(frameX), 'stop-color': shade }));
            }
            const mask = svgNode(doc, 'mask', {
                id: trailId,
                maskUnits: 'userSpaceOnUse',
                x: String(x),
                y: String(y),
                width: String(w),
                height: String(h),
            });
            mask.appendChild(svgNode(doc, 'rect', {
                x: String(x), y: String(y), width: String(w), height: String(h), fill: `url(#${fadeId})`,
            }));
            defs.append(clip, grad, mask);

            const bg = svgNode(doc, 'rect', { class: 'nook-tile', width: '32', height: '32', rx: '7.5' });
            const skyLayer = svgNode(doc, 'g', { class: 'nook-props' });
            const stage = svgNode(doc, 'g', { 'clip-path': `url(#${clipId})` });
            const shadow = svgNode(doc, 'ellipse', { display: 'none' });
            const under = svgNode(doc, 'g', { class: 'nook-props' });
            const body = svgNode(doc, 'g', { class: 'nook-pose' });
            const folder = svgNode(doc, 'path', {
                fill: 'none',
                'stroke-width': '4',
                'stroke-linecap': 'round',
                'stroke-linejoin': 'round',
            });
            const eyePath = svgNode(doc, 'path', {
                fill: 'none',
                'stroke-width': '4',
                'stroke-linecap': 'round',
            });
            const eyeCustom = svgNode(doc, 'g', { display: 'none' });
            body.append(folder, eyePath, eyeCustom);
            const over = svgNode(doc, 'g', { class: 'nook-props' });
            stage.append(shadow, under, body, over);

            const neutral = svgNode(doc, 'g', { class: 'nook-rest', display: 'none' });
            const neutralFolder = svgNode(doc, 'path', { d: rig.NEUTRAL_FOLDER_PATH });
            const neutralEye = svgNode(doc, 'path', { d: rig.NEUTRAL_EYE_PATH });
            neutral.append(neutralFolder, neutralEye);

            const opaque = svgNode(doc, 'g');
            svgEl.replaceChildren(defs, bg, skyLayer, stage, neutral, opaque);
            nodes = {
                bg, sky: skyLayer, stage, shadow, under, body, folder, eyePath, eyeCustom,
                over, neutral, neutralFolder, neutralEye, opaque, clipRect,
            };
            domCache = {
                unframed: null,
                pixelMode: false,
                maskMode: 'clip',
                bgShown: true,
                neutral: null,
                stageShown: true,
                bg: '',
                neutralText: '',
                neutralAccent: '',
                folderStroke: '',
                folderFill: 'none',
                bodyTr: '',
                folderD: '',
                eyeD: '',
                eyeStroke: '',
                eyeSingle: null,
                eyeCustom: '',
                shadowShown: false,
                shadow: '',
                sky: '',
                under: '',
                over: '',
                opaque: '',
            };
            return nodes;
        }

        function setLayer(el, key, markup) {
            if (markup !== domCache[key]) {
                el.innerHTML = markup;
                domCache[key] = markup;
            }
        }

        let raster;
        const framed = { sky, behind: side || 0, ahead: side || 0 };
        const running = { sky, ...trail };

        function artwork(markup, colors, pixels, bounds) {
            if (!pixels || !markup) return markup;
            raster ||= NookPixelLayers.create(doc);
            return raster(markup, colors, pixels, bounds);
        }

        const palette = () => NookPixel.palette(doc.documentElement?.dataset?.theme);

        function tiles(list, colors, pixels = palette()) {
            return list.map(([s, op]) => {
                const tile = s.replace('<svg ', '<svg width="32" height="32" ');
                return wrapOp(artwork(tile, colors, pixels), op);
            }).join('');
        }

        function apply(m, colors = {}, unframed = false) {
            const n = ensureSvgDom();
            if (!n) return;
            const bg = colors.bg || '#ffffff';
            const text = colors.text || '#0f1419';
            const accent = colors.accent || '#1d9bf0';

            if (unframed !== domCache.unframed) {
                const { behind, ahead } = trail;
                svgEl.setAttribute('viewBox', unframed
                    ? `${-behind} ${-sky} ${32 + behind + ahead} ${32 + sky}`
                    : `${-(side || 0)} -${sky} ${32 + 2 * (side || 0)} ${32 + sky}`);
                onUnframed?.(unframed);
                domCache.unframed = unframed;
            }

            const opaqueOnly = m.opaque.length === 1 && m.opaque[0][1] >= 0.999
                && !m.over.length && !m.under.length && !m.sky.length;
            const pixels = palette();
            setLayer(n.opaque, 'opaque', tiles(m.opaque, colors, pixels));

            const showBg = !opaqueOnly && !unframed;
            if (showBg !== domCache.bgShown) {
                if (showBg) n.bg.removeAttribute('display');
                else n.bg.setAttribute('display', 'none');
                domCache.bgShown = showBg;
            }
            if (showBg && bg !== domCache.bg) {
                n.bg.setAttribute('fill', bg);
                domCache.bg = bg;
            }

            if (opaqueOnly) {
                if (domCache.neutral !== false) { n.neutral.setAttribute('display', 'none'); domCache.neutral = false; }
                if (domCache.stageShown !== false) { n.stage.setAttribute('display', 'none'); domCache.stageShown = false; }
                setLayer(n.sky, 'sky', '');
                return;
            }

            // Both resting and moving sprites use the pose so a blink never switches
            // back to the smooth icon. A theme change can reuse this same SVG.
            if (pixels && !n.sprite) {
                n.sprite = svgNode(doc, 'g', { 'shape-rendering': 'crispEdges' });
                n.spriteEye = svgNode(doc, 'g', { 'shape-rendering': 'crispEdges' });
            }
            if (Boolean(pixels) !== domCache.pixelMode) {
                const layers = pixels ? [n.sprite, n.spriteEye] : [n.eyePath, n.eyeCustom];
                n.body.replaceChildren(n.folder, ...layers);
                domCache.pixelMode = Boolean(pixels);
            }
            const useNeutral = Boolean(m.neutral && !unframed && !pixels);
            if (useNeutral) {
                if (domCache.neutral !== true) { n.neutral.removeAttribute('display'); domCache.neutral = true; }
                if (domCache.stageShown !== false) { n.stage.setAttribute('display', 'none'); domCache.stageShown = false; }
                setLayer(n.sky, 'sky', '');
                if (text !== domCache.neutralText) { n.neutralFolder.setAttribute('fill', text); domCache.neutralText = text; }
                if (accent !== domCache.neutralAccent) { n.neutralEye.setAttribute('fill', accent); domCache.neutralAccent = accent; }
                return;
            }

            if (domCache.neutral !== false) { n.neutral.setAttribute('display', 'none'); domCache.neutral = false; }
            if (domCache.stageShown !== true) { n.stage.removeAttribute('display'); domCache.stageShown = true; }

            const maskMode = unframed ? 'trail' : 'clip';
            if (maskMode !== domCache.maskMode) {
                if (unframed) {
                    n.stage.removeAttribute('clip-path');
                    n.stage.setAttribute('mask', `url(#${trailId})`);
                } else {
                    n.stage.removeAttribute('mask');
                    n.stage.setAttribute('clip-path', `url(#${clipId})`);
                }
                domCache.maskMode = maskMode;
            }

            const bounds = unframed ? running : framed;
            const props = list => artwork(serialize(list), colors, pixels, bounds);
            setLayer(n.sky, 'sky', props(m.sky));
            setLayer(n.under, 'under', props(m.under));
            setLayer(n.over, 'over', props(m.over));

            const sh = m.shadow && m.shadow.opacity > 0.005 ? m.shadow : null;
            if (!sh) {
                if (domCache.shadowShown !== false) { n.shadow.setAttribute('display', 'none'); domCache.shadowShown = false; }
            } else {
                if (domCache.shadowShown !== true) { n.shadow.removeAttribute('display'); domCache.shadowShown = true; }
                const cx = (sh.cx ?? 16).toFixed(2);
                const cy = (sh.cy ?? 28.2).toFixed(2);
                const rx = (sh.rx ?? 7.5).toFixed(2);
                const ry = (sh.ry ?? 1.2).toFixed(2);
                const op = Math.max(0, Math.min(1, sh.opacity)).toFixed(3);
                const shKey = `${cx},${cy},${rx},${ry},${text},${op}`;
                if (shKey !== domCache.shadow) {
                    n.shadow.setAttribute('cx', cx);
                    n.shadow.setAttribute('cy', cy);
                    n.shadow.setAttribute('rx', rx);
                    n.shadow.setAttribute('ry', ry);
                    n.shadow.setAttribute('fill', text);
                    n.shadow.setAttribute('opacity', op);
                    domCache.shadow = shKey;
                }
            }

            // Turn the geometry before rasterizing so the pixel grid stays upright.
            const spinning = pixels && (m.face.spinMorph > .0005 || m.eyes.some(e => e.orbit));
            const bodyTr = m.body && !spinning ? rig.bodyTransform(m.body) : '';
            if (bodyTr !== domCache.bodyTr) {
                if (bodyTr) n.body.setAttribute('transform', bodyTr);
                else n.body.removeAttribute('transform');
                domCache.bodyTr = bodyTr;
            }

            // The open sprint still needs the pocket fill to hide the trail behind the eye.
            const folderD = pixels && !unframed ? '' : rig.folderPath(m.face || {});
            const stroke = pixels ? 'none' : text;
            const folderFill = unframed ? bg : 'none';
            if (folderD !== domCache.folderD) { n.folder.setAttribute('d', folderD); domCache.folderD = folderD; }
            if (stroke !== domCache.folderStroke) { n.folder.setAttribute('stroke', stroke); domCache.folderStroke = stroke; }
            if (folderFill !== domCache.folderFill) { n.folder.setAttribute('fill', folderFill); domCache.folderFill = folderFill; }

            if (pixels) {
                const matrix = spinning ? rig.bodyMatrix(m.body) : null;
                setLayer(n.sprite, 'sprite', NookPixel.folder(m.face, pixels, rig, matrix));
                const drawEye = e => e.arch || e.orbit
                    ? NookPixel.eye(e, pixels, rig, matrix)
                    : artwork(e.markup, colors, pixels, { expression: true, matrix });
                const eyes = m.eyes.map(e => wrapOp(drawEye(e), Math.min(1, e.op))).join('');
                setLayer(n.spriteEye, 'spriteEye', eyes);
                return;
            }

            const singleArch = m.eyes.length === 1 && m.eyes[0].arch && m.eyes[0].op >= 0.999;
            if (singleArch) {
                if (domCache.eyeSingle !== true) {
                    n.eyePath.removeAttribute('display');
                    n.eyeCustom.setAttribute('display', 'none');
                    if (domCache.eyeCustom) { n.eyeCustom.innerHTML = ''; domCache.eyeCustom = ''; }
                    domCache.eyeSingle = true;
                }
                const eyeD = rig.eyeArchPath(m.eyes[0].arch);
                if (eyeD !== domCache.eyeD) { n.eyePath.setAttribute('d', eyeD); domCache.eyeD = eyeD; }
                if (accent !== domCache.eyeStroke) { n.eyePath.setAttribute('stroke', accent); domCache.eyeStroke = accent; }
            } else {
                if (domCache.eyeSingle !== false) {
                    n.eyePath.setAttribute('display', 'none');
                    n.eyeCustom.removeAttribute('display');
                    domCache.eyeSingle = false;
                }
                const custom = m.eyes.map(e => wrapOp(e.arch ? rig.archEyeMarkup(e.arch, accent) : e.markup, Math.min(1, e.op))).join('');
                if (custom !== domCache.eyeCustom) {
                    n.eyeCustom.innerHTML = custom;
                    domCache.eyeCustom = custom;
                }
            }
        }

        // A widened clip (side) reaches into the sky and past the sides by default. Some clips rely
        // on the tile's edges instead, and the host clips there while they play: a companion tile
        // drawn above the frame owns everything past y = 0, where Nook's paired clips cut their
        // half of a crossing prop (a thread, a spool), so setClip({ top: 0 }); an animation that
        // leaves the tile on purpose has to vanish at its side, so setClip({ side: 0 }).
        function setClip({ top = sky, side: sideRoom = side } = {}) {
            if (side == null || (top === clipTop && sideRoom === clipSide)) return;
            clipTop = top;
            clipSide = sideRoom;
            if (nodes) setClipRect();
        }

        function setClipRect() {
            nodes.clipRect.setAttribute('x', String(-clipSide));
            nodes.clipRect.setAttribute('y', String(-clipTop));
            nodes.clipRect.setAttribute('width', String(32 + 2 * clipSide));
            nodes.clipRect.setAttribute('height', String(32 + clipTop));
        }

        return { apply, setClip, tiles };
    }

    return { create, readColors };
});
