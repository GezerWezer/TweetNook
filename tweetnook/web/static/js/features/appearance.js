/**
 * Appearance: the theme, accent color, browser theme color and favicon, the font
 * picker (including fonts installed on this device) and text size, and the media
 * gallery style.
 */

const FAVICON_EYE_PATH = 'M14 19A2 2 0 0 1 18 19A2 2 0 0 0 22 19A6 6 0 0 0 10 19A2 2 0 0 0 14 19Z';

const FAVICON_EASING = {
    in: t => t * t,
    out: t => 1 - (1 - t) ** 3,
    smooth: t => t * t * (3 - 2 * t),
};

// Tracks use [time in ms, easing into the pose, ...values]. The eye values
// are rise, lean and lift. The ear uses lift and the smile uses degrees.
const FAVICON_EXPRESSIONS = [
    {
        // Blink quickly and let the arch rebound as it opens.
        eye: [
            [0, null, 4, 0, 0], [90, 'in', 0, 0, 0], [142, null, 0, 0, 0],
            [256, 'out', 4.27, 0, .17], [385, 'out', 4, 0, 0],
        ],
    },
    {
        // Hear something, look over, then check back before settling.
        eye: [
            [0, null, 4, 0, 0], [110, 'in', 3.18, .42, -.15], [215, 'out', 4.15, -2.35, .23],
            [470, null, 4.15, -2.35, .23], [575, 'out', 3.8, 1.9, .18], [730, null, 3.8, 1.9, .18],
            [850, 'out', 4.1, -.85, .12], [980, null, 4.1, -.85, .12], [1220, 'smooth', 4, 0, 0],
        ],
        ear: [
            [0, null, 0], [145, null, 0], [236, 'out', 1.35], [325, 'out', .95], [465, null, .95],
            [602, 'out', .3], [735, null, .3], [840, 'out', .72], [1050, 'smooth', 0],
        ],
    },
    {
        // Drift toward sleep in two dips, then catch it with a quick wake-up.
        eye: [
            [0, null, 4, 0, 0], [390, 'smooth', 2.6, -.23, -.15], [540, null, 2.6, -.23, -.15],
            [920, 'in', .42, -.1, -.2], [1060, null, .42, -.1, -.2],
            [1210, 'out', 4.3, 0, .26], [1400, 'out', 4, 0, 0],
        ],
        smile: [
            [0, null, 0], [235, null, 0], [923, 'smooth', -9], [1090, null, -9],
            [1280, 'out', 6], [1510, 'smooth', 0],
        ],
    },
    {
        // The second blink arrives before the first has fully opened.
        eye: [
            [0, null, 4, 0, 0], [80, 'in', 0, 0, 0], [125, null, 0, 0, 0],
            [230, 'out', 3.7, -.32, .05], [312, 'in', 0, 0, 0], [367, null, 0, 0, 0],
            [480, 'out', 4.36, .7, .23], [570, null, 4.36, .7, .23], [805, 'smooth', 4, 0, 0],
        ],
        ear: [[0, null, 0], [365, null, 0], [463, 'out', .92], [591, 'out', .25], [741, 'smooth', 0]],
        smile: [[0, null, 0], [421, null, 0], [560, 'out', 13], [686, 'out', 10], [865, 'smooth', 0]],
    },
];

function faviconTrackAt(track, elapsed) {
    if (!track) return null;
    for (let i = 1; i < track.length; i++) {
        const [end, easing, ...next] = track[i];
        if (elapsed >= end) continue;
        const [start, , ...previous] = track[i - 1];
        const progress = FAVICON_EASING[easing ?? 'smooth']((elapsed - start) / (end - start));
        return next.map((value, part) => previous[part] + (value - previous[part]) * progress);
    }
    return null;
}

function faviconPoseAt(expression, elapsed) {
    const eye = faviconTrackAt(expression.eye, elapsed);
    const ear = faviconTrackAt(expression.ear, elapsed);
    const smile = faviconTrackAt(expression.smile, elapsed);
    if (!eye && !ear && !smile) return null;
    return [...(eye ?? [4, 0, 0]), ear?.[0], smile?.[0]];
}

function faviconEyeShape(rise = 4, lean = 0, lift = 0) {
    if (rise === 4 && lean === 0 && lift === 0) return { path: FAVICON_EYE_PATH, stroked: false };

    // Bend the centerline of the arch. The round caps at x=12 and x=20
    // keep the outline 12 units wide even when the arch lies flat.
    const baseline = 19 - lift;
    const peakX = 16 + lean;
    const peakY = baseline - rise;
    const leftY = baseline + .55 * Math.min(lean, 0);
    const rightY = baseline - .55 * Math.max(lean, 0);
    const leftSpan = peakX - 12;
    const rightSpan = 20 - peakX;
    const circleHandle = .55228475;
    const flatten = .25 * Math.max(0, 1 - rise / 4);
    const point = (x, y) => `${x.toFixed(2)} ${y.toFixed(2)}`;
    const path = `M${point(12, leftY)}`
        + `C${point(12 + flatten * leftSpan, leftY + (peakY - leftY) * circleHandle)} `
        + `${point(peakX - leftSpan * circleHandle, peakY)} ${point(peakX, peakY)}`
        + `C${point(peakX + rightSpan * circleHandle, peakY)} `
        + `${point(20 - flatten * rightSpan, rightY + (peakY - rightY) * circleHandle)} ${point(20, rightY)}`;
    return { path, stroked: true };
}

function faviconFolderPath(earLift = 0, smileTurn = 0) {
    const earY = y => earLift ? (y - earLift).toFixed(3) : y;
    // The smile tip travels around the curl's center at (20, 19).
    // Both arcs keep their original radii, so the stroke stays even.
    const angle = (130 + smileTurn) * Math.PI / 180;
    const tip = radius => `${(20 + radius * Math.cos(angle)).toFixed(3)} ${(19 + radius * Math.sin(angle)).toFixed(3)}`;
    return `M8 25L8 ${earY(9)}A1 1 0 0 1 9 ${earY(8)}L12 ${earY(8)}`
        + `A2 2 0 0 0 12 ${earY(4)}L9 ${earY(4)}A5 5 0 0 0 4 ${earY(9)}L4 25A2 2 0 0 0 8 25Z`
        + `M10.586 ${earY(7.414)}L13.586 10.414A2 2 0 0 0 16.414 7.586L13.414 ${earY(4.586)}`
        + `A2 2 0 0 0 10.586 ${earY(7.414)}Z`
        + `M15 11L23 11A1 1 0 0 1 24 12L24 19A4 4 0 0 1 ${smileTurn ? tip(4) : '17.429 22.064'}`
        + `A2 2 0 0 0 ${smileTurn ? tip(8) : '14.858 25.128'}A8 8 0 0 0 28 19`
        + 'L28 12A5 5 0 0 0 23 7L15 7A2 2 0 0 0 15 11Z';
}

// The tab animates before the Nook packs load. Draw on a 32px grid so
// high-density tabs keep the steps around the eye and the two rounded ends.
function pixelFavicon(steam, rise = 4, lean = 0, earLift = 0, smileTurn = 0) {
    const ink = steam ? '#111b18' : '#251b21';
    const face = steam ? '#94a77c' : '#ffcf43';
    const light = steam ? '#cedfae' : '#fff59d';
    const shade = steam ? '#5e704e' : '#f09328';
    const eye = steam ? '#ffdd53' : '#102396';
    const tab = earLift > .65 ? 2 : 3;
    const tip = smileTurn > 6 ? 21 : smileTurn < -6 ? 23 : 22;
    const lid = rise < 1 ? 'M10 17H22V20H10Z' : rise < 3
        ? 'M10 17H11V16H13V15H19V16H21V17H22V20H18V19H14V20H10Z'
        : 'M10 17H11V15H12V14H14V13H18V14H20V15H21V17H22V20H21V21H19V20H18V18H17V17H15V18H14V20H13V21H11V20H10Z';
    const vents = '<path fill="#36412d" d="M17 8h1v2h-1z m2 0h1v2h-1z m2 0h1v2h-1z"/><path fill="#ffdd53" d="M5 14h2v2H5z"/>';
    return '<g shape-rendering="crispEdges">'
        + `<path fill="${ink}" d="M3 26V7H4V5H5V${tab + 1}H7V${tab}H13V${tab + 1}H14V5H15V6H25V7H27V8H28V10H29V21H28V23H27V25H25V26H23V27H17V26H15V25H14V${tip + 1}H15V${tip}H18V23H21V22H23V20H24V12H23V11H14V10H13V9H12V8H9V9H8V26H7V27H4V26Z"/>`
        + `<path fill="${face}" d="M4 25V7H5V6H6V${tab + 2}H7V${tab + 1}H12V${tab + 2}H13V6H14V7H24V8H26V9H27V11H28V20H27V22H26V24H24V25H22V26H18V25H16V24H15V${tip + 1}H17V24H22V23H24V21H25V11H24V10H15V9H14V8H13V7H8V8H7V25H6V26H5V25Z"/>`
        + `<path fill="${light}" d="M7 ${tab + 1}h5v1H7zM4 8h1v16H4zM15 7h9v1H15zM15 ${tip + 1}h2v1h-2z"/>`
        + `<path fill="${shade}" d="M6 10h1v15H6zM27 11h1v9h-1zM26 20h1v2h-1zM25 22h1v2h-1zM23 24h1v1h-1zM18 25h4v1h-4z"/>`
        + (steam ? vents : '')
        + `<path fill="${eye}" transform="translate(${Math.round(lean / 2)} 0)" d="${lid}"/></g>`;
}

function faviconUpdater() {
    let link, reducedMotion, timer, frame, colors;
    let expressionIndex = 0;

    function mark(rise, lean, eyeLift, earLift, smileTurn) {
        const { text, accent, theme } = colors;
        if (theme === 'windows-95' || theme === 'steam-green') {
            return pixelFavicon(theme === 'steam-green', rise, lean, earLift, smileTurn);
        }
        const { path, stroked } = faviconEyeShape(rise, lean, eyeLift);
        const eyePaint = stroked ? `fill="none" stroke="${accent}" stroke-width="4" stroke-linecap="round"`
            : `fill="${accent}"`;
        return `<path fill="${text}" d="${faviconFolderPath(earLift, smileTurn)}"/><path ${eyePaint} d="${path}"/>`;
    }

    function show(...pose) {
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">'
            + `<rect width="32" height="32" rx="7.5" fill="${colors.bg}"/>`
            + (colors.defs || '') + mark(...pose) + '</svg>';
        const href = 'data:image/svg+xml,' + encodeURIComponent(svg);
        if (link.href !== href) link.href = href;
    }

    function rest(delay) {
        clearTimeout(timer);
        if (frame !== undefined) cancelAnimationFrame(frame);
        frame = undefined;
        show();
        if (!document.hidden && !reducedMotion.matches) timer = setTimeout(play, delay);
    }

    // Swap SVG frames because browsers can freeze animations inside the favicon image.
    function play() {
        const expression = FAVICON_EXPRESSIONS[expressionIndex];
        expressionIndex = (expressionIndex + 1) % FAVICON_EXPRESSIONS.length;
        let start, lastPaint = -Infinity;
        function step(now) {
            start ??= now;
            const pose = faviconPoseAt(expression, now - start);
            if (!pose) {
                rest(10000);
                return;
            }
            // Sample the easing at roughly 30 fps to cap tab icon updates.
            if (now - lastPaint >= 32) {
                show(...pose);
                lastPaint = now;
            }
            frame = requestAnimationFrame(step);
        }
        frame = requestAnimationFrame(step);
    }

    return function updateFavicon() {
        if (!link) {
            link = document.querySelector('link[rel="icon"]');
            if (!link) return;
            reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
            const resume = () => rest(4500);
            document.addEventListener('visibilitychange', resume);
            reducedMotion.addEventListener('change', resume);
        }
        const style = document.documentElement.style;
        colors = {
            theme: document.documentElement.dataset.theme,
            bg: style.getPropertyValue('--bg-primary') || '#ffffff',
            text: style.getPropertyValue('--text-primary') || '#0f1419',
            accent: style.getPropertyValue('--accent-color') || '#1d9bf0',
        };
        if (colors.theme === 'frutiger-aero') {
            // The favicon is a separate SVG document. Copy just the two paints
            // on theme change so its small frames need no filters or page URLs.
            const blue = document.getElementById('nook-aero-blue');
            const lime = document.getElementById('nook-aero-lime');
            colors.defs = `<defs>${blue.outerHTML}${lime.outerHTML}</defs>`;
            colors.text = 'url(#nook-aero-blue)';
            colors.accent = 'url(#nook-aero-lime)';
        }
        rest(4500);
    };
}

function appearanceMethods() {
    return {
        darkMode: true,
        
        THEMES: THEMES,
        currentTheme: 'classic-light',
        currentAccent: null,

        fontFamily: 'system',
        installedFonts: [],
        fontDiscoveryBusy: false,
        fontDiscoveryMessage: '',
        fontSize: 'default',
        TEXT_SIZES: [
            {key: 'small', label: 'Small', px: '14px'},
            {key: 'default', label: 'Default', px: '15px'},
            {key: 'large', label: 'Large', px: '16px'},
            {key: 'xl', label: 'Larger', px: '18px'},
        ],

        verifiedBadges: true, // browser-local appearance
        tintVerifiedBadges: true, // blue badges take the accent color; browser-local appearance
        mediaGallery: 'date', // 'grid' | 'carousel' | 'date'; browser-local appearance

        FONT_OPTIONS: [
            // The theme's font (--font-ui), which is Chirp unless a theme sets one.
            {key: 'system', label: 'Theme Default', family: 'var(--font-ui)'},
            {key: 'serif', label: 'System Serif', family: 'serif'},
            {key: 'mono', label: 'System Monospace', family: 'monospace'},
            {key: 'inter', label: 'Inter', family: '"Inter", sans-serif'},
            {key: 'roboto', label: 'Roboto', family: '"Roboto", sans-serif'},
            {key: 'jakarta', label: 'Plus Jakarta Sans', family: '"Plus Jakarta Sans", sans-serif'},
            {key: 'outfit', label: 'Outfit', family: '"Outfit", sans-serif'},
            {key: 'nunito', label: 'Nunito', family: '"Nunito", sans-serif'},
            {key: 'jetbrains', label: 'JetBrains Mono', family: '"JetBrains Mono", monospace'}
        ],

        setVerifiedBadges(show) {
            this.verifiedBadges = Boolean(show);
            localStorage.setItem('tvx-verified-badges', this.verifiedBadges ? 'on' : 'off');
            this.applyVerifiedBadges();
        },

        applyVerifiedBadges() {
            document.documentElement.classList.toggle('hide-verified-badges', !this.verifiedBadges);
            document.documentElement.classList.toggle('untinted-verified-badges', !this.tintVerifiedBadges);
        },

        setTintVerifiedBadges(tint) {
            this.tintVerifiedBadges = Boolean(tint);
            localStorage.setItem('tvx-tint-verified-badges', this.tintVerifiedBadges ? 'on' : 'off');
            this.applyVerifiedBadges();
        },

        setMediaGallery(style) {
            const next = ['grid', 'carousel', 'date'].includes(style) ? style : 'date';
            if (next === this.mediaGallery) return;
            this.mediaGallery = next;
            localStorage.setItem('tvx-media-gallery', next);
            // Detail/reply templates react to the preference. The feed is rendered
            // outside Alpine, so refresh its cards explicitly as well.
            this.renderFeedList(this.tweets);
        },

        useCarouselForTweet(tweet) {
            if (this.mediaGallery !== 'date') return this.mediaGallery === 'carousel';
            const source = this.getRetweet(tweet) || tweet;
            const created = source?.created_at;
            // Unknown dates keep the grid; collection and archive dates never
            // tell us when the author composed the attachment layout.
            return typeof created === 'string' && Date.parse(created) >= MEDIA_CAROUSEL_INTRODUCED_AT;
        },

        applyTheme(key, persist = true) {
            const theme = THEMES[key];
            if (!theme) return;
            this.currentTheme = key;
            const painted = paintTheme(key);
            this.darkMode = painted.darkMode;
            this.currentAccent = painted.accent;
            this.updateBrowserTheme();

            if (persist) localStorage.setItem('tvx-theme', key);
            this.updateFavicon();
        },

        updateBrowserTheme(progress = this.activityShadeProgress) {
            progress = Math.max(0, Math.min(1, Number(progress) || 0));
            this.activityShadeProgress = progress;
            const background = THEMES[this.currentTheme]?.['--bg-primary'] || '#000000';
            // Match the Jobs scrim composited over the selected theme's background.
            const tint = [91, 112, 131];
            const alpha = .4 * progress;
            const color = progress ? '#' + tint.map((channel, index) => {
                const base = parseInt(background.slice(1 + index * 2, 3 + index * 2), 16);
                return Math.round(channel * alpha + base * (1 - alpha)).toString(16).padStart(2, '0');
            }).join('') : background;
            // Keep frame-by-frame paint values on their surfaces. Inherited root
            // variables force Safari to restyle the entire archive on every tick.
            const scrim = document.querySelector('.nook-sync-scrim');
            const edge = document.querySelector('.nook-sync-edge');
            if (scrim) scrim.style.opacity = String(progress);
            if (edge) edge.style.backgroundColor = color;
            document.documentElement.style.backgroundColor = progress ? color : '';
            document.body.style.backgroundColor = progress ? color : '';
            document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
        },

        setAccent(accent) {
            this.currentAccent = accent.color;
            const root = document.documentElement;
            root.style.setProperty('--accent-color', accent.color);
            root.style.setProperty('--accent-hover', accent.hover);
            root.style.setProperty('--accent-text', accent.text);
            localStorage.setItem('tvx-accent-' + this.currentTheme, accent.color);
            this.updateFavicon();
        },

        updateFavicon: faviconUpdater(),

        canDiscoverFonts() {
            return window.isSecureContext && typeof window.queryLocalFonts === 'function';
        },

        // The first family in the theme's stack, which is what Theme Default asks for.
        themeFontName() {
            const stack = THEMES[this.currentTheme]?.['--font-ui'] || CHIRP_FONT;
            return stack.split(',')[0].trim().replace(/^["']|["']$/g, '');
        },

        fontChoices() {
            const choices = this.FONT_OPTIONS.map(font => ({
                ...font,
                label: font.key === 'system' ? `${font.label} (${this.themeFontName()})`
                    : ['serif', 'mono'].includes(font.key) ? font.label : `${font.label} (if installed)`,
            }));
            const families = new Set(this.installedFonts);
            if (this.fontFamily.startsWith('local:')) families.add(this.fontFamily.slice(6));
            for (const family of [...families].sort((a, b) => a.localeCompare(b))) {
                choices.push({ key: `local:${family}`, label: family, family: this.localFontFamily(family) });
            }
            return choices;
        },

        localFontFamily(name) {
            // Escape a CSS string, keeping arbitrary font names out of CSS syntax.
            const escaped = String(name).replace(/[\\"\n\r\f]/g, character =>
                `\\${character.charCodeAt(0).toString(16)} `);
            return `"${escaped}", sans-serif`;
        },

        async discoverFonts() {
            if (this.fontDiscoveryBusy || !this.canDiscoverFonts()) return;
            this.fontDiscoveryBusy = true;
            this.fontDiscoveryMessage = '';
            try {
                const fonts = await window.queryLocalFonts();
                this.installedFonts = [...new Set(fonts.map(font => font.family).filter(Boolean))];
                this.fontDiscoveryMessage = `${this.installedFonts.length} fonts added.`;
            } catch (error) {
                this.fontDiscoveryMessage = error.name === 'NotAllowedError'
                    ? 'This browser wasn’t allowed to list your fonts.'
                    : 'Could not list your fonts.';
            } finally {
                this.fontDiscoveryBusy = false;
            }
        },

        // The Font dropdown: each name in its own font, then the way to add this device's. Only
        // browsers that can list installed fonts offer that.
        fontOptions() {
            const options = this.fontChoices().map(font => ({ value: font.key, label: font.label, font: font.family }));
            if (this.canDiscoverFonts() && !this.installedFonts.length) options.push({ value: 'load', label: 'Load fonts from this device…' });
            return options;
        },

        selectFont(key) {
            if (key === 'load') return this.discoverFonts();
            const font = this.fontChoices().find(font => font.key === key);
            if (!font) return;
            this.setFont(font.key, font.family);
            nookSettingsSaved(this);
        },

        setFont(key, family) {
            this.fontFamily = key;
            document.body.style.fontFamily = family;
            localStorage.setItem('tvx-font', key);
            localStorage.setItem('tvx-font-family', family);
        },

        setFontSize(key, px) {
            this.fontSize = key;
            document.documentElement.style.setProperty('--font-size-base', px);
            localStorage.setItem('tvx-font-size', key);
            localStorage.setItem('tvx-font-size-px', px);
        },
    };
}
