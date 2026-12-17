'use strict';

// The neutral icon's paths, the app's canonical XDS icons as props, the small drawn props, and the
// comic action lines every animation shares. rig.js gathers this into NookRig.
(function (root, factory) {
    if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./tracks.js'));
    else root.NookIcons = factory(root.NookTracks);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (NookTracks) {
    const { EASING, clamp, lerp, pt, placeAt, opacityAttr } = NookTracks;

    const NEUTRAL_FOLDER_PATH = 'M8 25L8 9A1 1 0 0 1 9 8L12 8A2 2 0 0 0 12 4L9 4A5 5 0 0 0 4 9L4 25A2 2 0 0 0 8 25Z'
        + 'M10.586 7.414L13.586 10.414A2 2 0 0 0 16.414 7.586L13.414 4.586A2 2 0 0 0 10.586 7.414Z'
        + 'M15 11L23 11A1 1 0 0 1 24 12L24 19A4 4 0 0 1 17.429 22.064A2 2 0 0 0 14.858 25.128A8 8 0 0 0 28 19'
        + 'L28 12A5 5 0 0 0 23 7L15 7A2 2 0 0 0 15 11Z';
    const NEUTRAL_EYE_PATH = 'M14 19A2 2 0 0 1 18 19A2 2 0 0 0 22 19A6 6 0 0 0 10 19A2 2 0 0 0 14 19Z';

    // Canonical vector paths from design-assets/xds-svgs/ (24x24 viewBox),
    // each paired with its visual center (ox, oy) and nominal span for uniform sizing.
    const XDS_ICONS = {
        heart: {
            ox: 12, oy: 12.2, span: 20,
            d: 'M21.33 13.14c-1.42 2.61-4.2 5.4-8.82 8.09l-.5.29-.51-.3c-4.62-2.68-7.4-5.47-8.83-8.08S1.2 8.05 2.13 6.16a5.7 5.7 0 0 1 4.81-3.15c1.74-.09 3.55.6 5.06 2.15A6.6 6.6 0 0 1 17.06 3a5.7 5.7 0 0 1 4.81 3.15c.94 1.9.89 4.36-.54 6.98',
        },
        sparkle: {
            ox: 12, oy: 12, span: 20,
            d: 'M13 1.94c.18 3.02 1.04 5.16 2.47 6.59s3.57 2.3 6.59 2.47v2c-3.02.18-5.16 1.04-6.59 2.47s-2.3 3.57-2.47 6.59h-2c-.18-3.02-1.04-5.16-2.47-6.59S4.96 13.17 1.94 13v-2c3.02-.18 5.16-1.04 6.59-2.47s2.3-3.57 2.47-6.59z',
        },
        sparkles: {
            ox: 11.5, oy: 11.5, span: 21,
            d: 'M13 1.94c.18 3.02 1.04 5.16 2.47 6.59s3.57 2.3 6.59 2.47v2c-3.02.18-5.16 1.04-6.59 2.47s-2.3 3.57-2.47 6.59h-2c-.18-3.02-1.04-5.16-2.47-6.59S4.96 13.17 1.94 13v-2c3.02-.18 5.16-1.04 6.59-2.47s2.3-3.57 2.47-6.59zM5 .95c.12 1.23.36 1.89.76 2.29s1.06.64 2.29.76v1c-1.23.12-1.89.36-2.29.76S5.12 6.82 5 8.05H4c-.12-1.23-.36-1.89-.76-2.29S2.18 5.12.95 5V4c1.23-.12 1.89-.36 2.29-.76S3.88 2.18 4 .95z',
        },
        star: {
            ox: 12, oy: 11.8, span: 20,
            d: 'M10.07 2.06a2.25 2.25 0 0 1 3.86 0l2.4 3.99 4.52 1.05a2.25 2.25 0 0 1 1.2 3.66L19 14.27l.4 4.64a2.25 2.25 0 0 1-3.12 2.26L12 19.36l-4.28 1.81a2.25 2.25 0 0 1-3.12-2.26l.4-4.64-3.05-3.5a2.25 2.25 0 0 1 1.2-3.67l4.52-1.05z',
        },
        bookmark: {
            ox: 12, oy: 12, span: 20,
            d: 'M15.5 2q1.02-.01 1.72.04c.48.04.94.12 1.37.34.66.34 1.2.87 1.53 1.53.22.43.3.89.34 1.37q.05.7.04 1.72v14.67L12 17.13l-8.5 4.54V7q-.01-1.03.04-1.72c.04-.48.12-.94.34-1.37a3.5 3.5 0 0 1 1.53-1.53c.43-.22.89-.3 1.37-.34q.7-.05 1.72-.04z',
        },
        post: {
            ox: 12, oy: 12, span: 20,
            d: 'M6.5 2A3.5 3.5 0 0 0 3 5.5v13A3.5 3.5 0 0 0 6.5 22h11a3.5 3.5 0 0 0 3.5-3.5v-13A3.5 3.5 0 0 0 17.5 2zM16 14H8v-2h8zm0-4H8V8h8z',
            backingD: 'M6.5 2A3.5 3.5 0 0 0 3 5.5v13A3.5 3.5 0 0 0 6.5 22h11a3.5 3.5 0 0 0 3.5-3.5v-13A3.5 3.5 0 0 0 17.5 2z',
        },
        tag: {
            ox: 12, oy: 12, span: 20,
            d: 'M16.96 2c.93 0 1.82.37 2.48 1.03l1.53 1.53A3.5 3.5 0 0 1 22 7.04v4.92a3.5 3.5 0 0 1-1.03 2.48l-6.43 6.44a5 5 0 0 1-7.08 0l-4.34-4.34a5 5 0 0 1 0-7.08l6.44-6.43A3.5 3.5 0 0 1 12.03 2zM15 7a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
            backingD: 'M16.96 2c.93 0 1.82.37 2.48 1.03l1.53 1.53A3.5 3.5 0 0 1 22 7.04v4.92a3.5 3.5 0 0 1-1.03 2.48l-6.43 6.44a5 5 0 0 1-7.08 0l-4.34-4.34a5 5 0 0 1 0-7.08l6.44-6.43A3.5 3.5 0 0 1 12.03 2z',
        },
        replyFill: {
            ox: 12, oy: 11.4, span: 20.5,
            d: 'M14.12 2a8.13 8.13 0 0 1 3.93 15.24L10 21.7V18h-.07a8 8 0 1 1-.18-16z',
        },
        search: {
            ox: 11.8, oy: 11.8, span: 21,
            d: 'M10.75 1.5a9.25 9.25 0 0 1 7.36 14.85l4.27 4.27-1.76 1.76-4.27-4.27a9.25 9.25 0 1 1-5.6-16.61m0 2.5a6.75 6.75 0 1 0 0 13.5 6.75 6.75 0 0 0 0-13.5',
        },
        question: {
            ox: 11.9, oy: 12, span: 10.2,
            d: 'M11.7 14.6a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4m.25-7.6c1.93 0 3.2 1.07 3.2 2.6v.01c0 1.01-.5 1.72-1.44 2.28-.83.48-1.15.94-1.15 1.86h-1.78c-.04-1.14.13-1.97 1.2-2.6.87-.51 1.13-.84 1.13-1.48v-.01c0-.63-.51-1.1-1.28-1.1s-1.29.5-1.32 1.25l-1.83.01v-.01C8.7 8.16 9.88 7 11.95 7',
        },
        exclamation: {
            ox: 12, oy: 13.2, span: 9.2,
            d: 'M12 15.2a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4m0-6.45c.8 0 1.4.7 1.29 1.48L12.75 14h-1.5l-.54-3.77A1.3 1.3 0 0 1 12 8.75',
        },
        checkmark: {
            ox: 11.8, oy: 12, span: 16,
            d: 'M19.4 6.32 9.64 18.95 4.1 14.1l1.32-1.5 3.95 3.46L17.82 5.1z',
        },
        cloud: {
            ox: 11.8, oy: 12.2, span: 20,
            d: 'M12 4a7 7 0 0 1 6.94 6.09A5 5 0 0 1 18 20H7A6 6 0 0 1 5.6 8.17 7 7 0 0 1 12 4',
        },
        music: {
            ox: 11, oy: 11.2, span: 18.5,
            d: 'M20 15.5c0 2.1-1.97 3.5-4 3.5s-4-1.4-4-3.5 1.97-3.5 4-3.5c.7 0 1.4.17 2 .47V4.6L10 7v11.5c0 2.1-1.97 3.5-4 3.5s-4-1.4-4-3.5S3.97 15 6 15c.7 0 1.4.17 2 .47V5.51l12-3.6z',
        },
        glasses: {
            ox: 12, oy: 12, span: 24,
            d: 'M18 7a5 5 0 0 1 4.9 4H24v2h-1.1a5 5 0 0 1-9.89-.64q-.57-.2-1.01-.19-.44 0-1.02.2A5 5 0 0 1 1.1 13H0v-2h1.1a5 5 0 0 1 9.62-.65 5 5 0 0 1 2.56 0A5 5 0 0 1 18 7',
        },
        bolt: {
            ox: 12, oy: 12, span: 18,
            d: 'M5.04 14h7.2l-1.36 6.44L18.96 10h-7.2l1.36-6.44z',
        },
        spinner: {
            ox: 12, oy: 12, span: 20,
            d: 'M13 2v4h-2V2zm-2 16v4h2v-4zm6.3-14.54-2.44 3.17 1.59 1.22 2.43-3.17zM7.54 16.15l-2.43 3.17 1.59 1.22 2.43-3.17zm-1-6.86L2.73 8.12l-.59 1.91 3.83 1.17zm15.3 4.68-3.82-1.17-.59 1.91 3.83 1.17zm-.58-5.85-3.83 1.17.59 1.91 3.82-1.17zM5.97 12.8l-3.83 1.17.59 1.91 3.82-1.17zm3.17-6.17L6.71 3.46 5.1 4.67l2.44 3.18zm9.74 12.69-2.43-3.17-1.6 1.22 2.44 3.17z',
        },
        book: {
            ox: 12, oy: 12, span: 20,
            d: 'M20 22H7a3 3 0 0 1-3-3V6.24c0-.64 0-1.14.1-1.57A3.5 3.5 0 0 1 6.68 2.1c.43-.1.93-.1 1.57-.1H20zM7 18a1 1 0 0 0-1 1 1 1 0 0 0 1 1h11v-2zM8.25 4c-.76 0-.96 0-1.1.04a1.5 1.5 0 0 0-1.1 1.11C6 5.29 6 5.5 6 6.25v9.92A3 3 0 0 1 7 16h11V4z',
        },
        lockLocked: {
            ox: 12, oy: 12, span: 21,
            d: 'M12 1.5a5 5 0 0 1 5 5v.75q.33.08.64.23a5 5 0 0 1 2.38 2.38c.27.56.38 1.17.43 1.85q.06 1 .05 2.54.01 1.54-.05 2.54a5 5 0 0 1-.43 1.85 5 5 0 0 1-2.38 2.38c-.56.27-1.17.38-1.85.43q-1 .06-2.54.05h-2.5q-1.54.01-2.54-.05a5 5 0 0 1-1.85-.43 5 5 0 0 1-2.38-2.38 5 5 0 0 1-.43-1.85q-.06-1-.05-2.54-.01-1.54.05-2.54c.05-.68.16-1.29.43-1.85A5 5 0 0 1 7 7.25V6.5a5 5 0 0 1 5-5M9.5 15h5v-2h-5zM12 3.5a3 3 0 0 0-3 3v.51L10.75 7h3.9l.35.01V6.5a3 3 0 0 0-3-3',
        },
        lockUnlocked: {
            ox: 12, oy: 12, span: 21,
            d: 'M12 1.5c1.44 0 2.73.6 3.64 1.58L14.2 4.45A3 3 0 0 0 9 6.5v.51L10.75 7h3.9q.64.01 1.14.05c.68.05 1.29.16 1.85.43a5 5 0 0 1 2.38 2.38c.27.56.38 1.17.43 1.85q.06 1 .05 2.54.01 1.54-.05 2.54a5 5 0 0 1-.43 1.85 5 5 0 0 1-2.38 2.38c-.56.27-1.17.38-1.85.43q-1 .06-2.54.05h-2.5q-1.54.01-2.54-.05a5 5 0 0 1-1.85-.43 5 5 0 0 1-2.38-2.38 5 5 0 0 1-.43-1.85q-.06-1-.05-2.54-.01-1.54.05-2.54c.05-.68.16-1.29.43-1.85A5 5 0 0 1 7 7.25V6.5a5 5 0 0 1 5-5m-1 15h2V12h-2z',
        },
        photo: {
            ox: 12, oy: 12, span: 19,
            d: 'M14.1 2.5q1.65-.02 2.7.06c.74.06 1.38.18 1.97.48a5 5 0 0 1 2.19 2.19c.3.6.42 1.23.48 1.96q.08 1.06.06 2.71v4.2q.02 1.65-.06 2.7a5 5 0 0 1-.48 1.97 5 5 0 0 1-2.19 2.19c-.6.3-1.23.42-1.96.48q-1.06.08-2.71.06H9.9q-1.65.02-2.7-.06a5 5 0 0 1-1.97-.48 5 5 0 0 1-2.19-2.19c-.3-.6-.42-1.23-.48-1.96q-.07-1.06-.06-2.71V9.9q-.02-1.65.06-2.7c.06-.74.18-1.38.48-1.97a5 5 0 0 1 2.19-2.19c.6-.3 1.23-.42 1.96-.48q1.06-.07 2.71-.06zM4.5 14.44c.01.47.02 1.87.05 2.2.05.61.14.96.28 1.22a3 3 0 0 0 1.3 1.31c.27.14.62.23 1.22.28.62.05 1.41.05 2.55.05h6.18l-8.12-8.13zM15 7a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
            backingD: 'M14.1 2.5q1.65-.02 2.7.06c.74.06 1.38.18 1.97.48a5 5 0 0 1 2.19 2.19c.3.6.42 1.23.48 1.96q.08 1.06.06 2.71v4.2q.02 1.65-.06 2.7a5 5 0 0 1-.48 1.97 5 5 0 0 1-2.19 2.19c-.6.3-1.23.42-1.96.48q-1.06.08-2.71.06H9.9q-1.65.02-2.7-.06a5 5 0 0 1-1.97-.48 5 5 0 0 1-2.19-2.19c-.3-.6-.42-1.23-.48-1.96q-.07-1.06-.06-2.71V9.9q-.02-1.65.06-2.7c.06-.74.18-1.38.48-1.97a5 5 0 0 1 2.19-2.19c.6-.3 1.23-.42 1.96-.48q1.06-.07 2.71-.06z',
        },
        video: {
            ox: 12, oy: 12, span: 19,
            d: 'M21.5 9.9v4.2q.02 1.65-.06 2.7a5 5 0 0 1-.48 1.97 5 5 0 0 1-2.19 2.19c-.6.3-1.23.42-1.96.48q-1.06.08-2.71.06H9.9q-1.65.02-2.7-.06a5 5 0 0 1-1.97-.48 5 5 0 0 1-2.19-2.19c-.3-.6-.42-1.23-.48-1.96q-.07-1.06-.06-2.71V9.5h19zm-3.73-7.2q.52.1 1 .34a5 5 0 0 1 2.19 2.19c.3.6.42 1.23.48 1.96l.02.31h-6.1zM6.38 7.5H2.54l.02-.3c.06-.74.18-1.38.48-1.97a5 5 0 0 1 2.19-2.19c.6-.3 1.23-.42 1.96-.48q.72-.05 1.69-.06zm7.72-5h1.53l-2.5 5H8.62l2.5-5z',
            backingD: 'M14.1 2.5q1.65-.02 2.7.06c.74.06 1.38.18 1.97.48a5 5 0 0 1 2.19 2.19c.3.6.42 1.23.48 1.96q.08 1.06.06 2.71v4.2q.02 1.65-.06 2.7a5 5 0 0 1-.48 1.97 5 5 0 0 1-2.19 2.19c-.6.3-1.23.42-1.96.48q-1.06.08-2.71.06H9.9q-1.65.02-2.7-.06a5 5 0 0 1-1.97-.48 5 5 0 0 1-2.19-2.19c-.3-.6-.42-1.23-.48-1.96q-.07-1.06-.06-2.71V9.9q-.02-1.65.06-2.7c.06-.74.18-1.38.48-1.97a5 5 0 0 1 2.19-2.19c.6-.3 1.23-.42 1.96-.48q1.06-.07 2.71-.06z',
        },
        playCircle: {
            ox: 12, oy: 12, span: 20,
            d: 'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20M9.5 16.45l7-4.45-7-4.45z',
        },
        sun: {
            ox: 12, oy: 12, span: 22,
            d: 'M13 23h-2v-3h2zm-5.95-4.64L4.93 20.5 3.5 19.07l2.13-2.12zm13.44.71-1.42 1.42-2.12-2.13 1.41-1.41zM12 6a6 6 0 1 1 0 12 6 6 0 0 1 0-12M4 13H1v-2h3zm19 0h-3v-2h3zM7.05 5.64 5.64 7.05 3.5 4.93 4.93 3.5zm13.44-.71-2.13 2.12-1.41-1.41 2.12-2.13zM13 4h-2V1h2z',
        },
        cookie: {
            ox: 12, oy: 12, span: 20,
            d: 'M14.5 15a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3m-6-2a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3m4-3a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3m-4-3a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3M12 2q.7 0 1.36.1l1.2.16-.38 1.14a3.5 3.5 0 0 0 2.93 4.58l.9.1-.01.9V9a3 3 0 0 0 2.96 3l1.1.01-.12 1.1A10 10 0 1 1 12 2m0 2a8 8 0 1 0 7.78 9.85 5 5 0 0 1-3.71-4.04A5.5 5.5 0 0 1 12.02 4z',
            backingD: 'M12 2q.7 0 1.36.1l1.2.16-.38 1.14a3.5 3.5 0 0 0 2.93 4.58l.9.1-.01.9V9a3 3 0 0 0 2.96 3l1.1.01-.12 1.1A10 10 0 1 1 12 2z',
        },
        cloudOff: {
            ox: 12, oy: 12.2, span: 21,
            d: 'm21.7 3.7-19 19-1.4-1.4 2.33-2.34A5.99 5.99 0 0 1 5.6 8.16a7 7 0 0 1 11.13-2.3l3.56-3.57zM12 6a5 5 0 0 0-4.73 3.37l-.2.58-.61.09a4 4 0 0 0-1.38 7.46L15.32 7.26A5 5 0 0 0 12 6M18.82 9.42q.07.33.12.67A5 5 0 0 1 18 20H8.24l2-2H18a3 3 0 1 0 0-6h-1v-.76z',
        },
        eyeOff: {
            ox: 12, oy: 12, span: 21.5,
            d: 'M20.4 16.63c1.14-1.4 2-2.96 2.67-4.63l-.02-.06q-.91-2.34-2.44-4.3l-1.43 1.42A16 16 0 0 1 20.91 12q-.12.3-.37.79c-.37.7-.93 1.64-1.7 2.58C17.33 17.25 15.09 19 12 19q-1.29-.01-2.38-.37l-1.55 1.54A10 10 0 0 0 12 21c3.92 0 6.68-2.25 8.4-4.37M2.7 22.7l20-20-1.4-1.4-3.57 3.55A10 10 0 0 0 12 3C8.08 3 5.32 5.25 3.6 7.37A17 17 0 0 0 .93 12a17 17 0 0 0 3.8 5.86L1.28 21.3zM12 5C8.92 5 6.68 6.75 5.15 8.63A16 16 0 0 0 3.08 12l.38.79a16 16 0 0 0 2.68 3.66l2.41-2.42a4 4 0 0 1 5.48-5.48L16.3 6.3A8 8 0 0 0 12 5m0 5a2 2 0 0 0-1.93 2.52l2.45-2.45A2 2 0 0 0 12 10',
        },
        laptop: {
            ox: 12, oy: 12, span: 23,
            d: 'M18.5 3A3.5 3.5 0 0 1 22 6.5v9h1.5v2A3.5 3.5 0 0 1 20 21H4a3.5 3.5 0 0 1-3.5-3.5v-2H2v-9A3.5 3.5 0 0 1 5.5 3zm-16 14.5c0 .83.67 1.5 1.5 1.5h16c.83 0 1.5-.67 1.5-1.5h-6.26l-1 .5H9.76l-1-.5zM5.5 5C4.67 5 4 5.67 4 6.5v9h5.24l1 .5h3.52l1-.5H20v-9c0-.83-.67-1.5-1.5-1.5z',
            backingD: 'M18.5 3A3.5 3.5 0 0 1 22 6.5v9h1.5v2A3.5 3.5 0 0 1 20 21H4a3.5 3.5 0 0 1-3.5-3.5v-2H2v-9A3.5 3.5 0 0 1 5.5 3z',
        },
        articles: {
            ox: 13.0, oy: 12.5, span: 21,
            d: 'M18.93 12.69a2.39 2.39 0 1 1 3.38 3.38l-5.57 5.57a4 4 0 0 1-2.46 1.15L12 23l.2-2.28a4 4 0 0 1 1.16-2.46zM15.5 2q1.02-.01 1.72.04c.48.04.94.12 1.37.34.66.34 1.2.87 1.53 1.53.22.43.3.89.34 1.37q.05.7.04 1.72v3a4.4 4.4 0 0 0-2.98 1.28l-5.57 5.56a6 6 0 0 0-1.74 3.7L10.08 22H8.5q-1.03.01-1.72-.04a4 4 0 0 1-1.37-.34 3.5 3.5 0 0 1-1.53-1.53 4 4 0 0 1-.34-1.37q-.05-.7-.04-1.72V7q-.01-1.03.04-1.72c.04-.48.12-.94.34-1.37a3.5 3.5 0 0 1 1.53-1.53c.43-.22.89-.3 1.37-.34q.7-.05 1.72-.04zM8 12h5v-2H8zm0-4h8V6H8z',
        },
        newsCard: {
            ox: 12, oy: 12, span: 20,
            d: 'M10 11H8V9h2zM17 3q1.02-.01 1.72.04c.48.04.94.12 1.37.34.66.34 1.2.87 1.53 1.53.22.43.3.89.34 1.37q.05.7.04 1.72v8q.01 1.02-.04 1.72a4 4 0 0 1-.34 1.37 3.5 3.5 0 0 1-1.53 1.53c-.43.22-.89.3-1.37.34q-.7.05-1.72.04H7q-1.03.01-1.72-.04a4 4 0 0 1-1.37-.34 3.5 3.5 0 0 1-1.53-1.53 4 4 0 0 1-.34-1.37Q1.99 17.02 2 16V8q-.01-1.03.04-1.72c.04-.48.12-.94.34-1.37a3.5 3.5 0 0 1 1.53-1.53c.43-.22.89-.3 1.37-.34Q5.98 2.99 7 3zM6 15v2h12v-2zm0-2h6V7H6zm8 0h4v-2h-4zm0-4h4V7h-4z',
        },
        cardsFill: {
            ox: 12, oy: 11.75, span: 20,
            d: 'M18.5 6A3.5 3.5 0 0 1 22 9.5v8a3.5 3.5 0 0 1-3.5 3.5h-13A3.5 3.5 0 0 1 2 17.5v-8A3.5 3.5 0 0 1 5.5 6zM7 16h4v-1.8H7zm6-5v5h4v-5zm-6 1.8h4V11H7zM17 2.5a2 2 0 0 1 2 2H5c0-1.1.9-2 2-2z',
        },
        link: {
            ox: 12, oy: 12, span: 22,
            d: 'M1 12a7 7 0 0 1 7-7h2v2H8a5 5 0 1 0 0 10h2v2H8a7 7 0 0 1-7-7m20 0a5 5 0 0 0-5-5h-2V5h2a7 7 0 1 1 0 14h-2v-2h2a5 5 0 0 0 5-5m-4-1v2H7v-2z',
        },
        linkTilt: {
            ox: 12, oy: 12, span: 20,
            d: 'm7.05 9.88-1.42 1.41a5 5 0 0 0 7.07 7.07l1.42-1.41 1.41 1.41-1.41 1.42a7 7 0 0 1-9.9-9.9l1.41-1.42zm9.2-.71-7.08 7.07-1.41-1.41 7.07-7.07zM9.87 4.22a7 7 0 0 1 9.9 9.9l-1.42 1.42-1.41-1.42 1.41-1.41a5 5 0 1 0-7.07-7.07l-1.4 1.41-1.42-1.41z',
        },
        globe: {
            ox: 12, oy: 12, span: 20,
            d: 'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20m-.26 2a8 8 0 0 0-6.5 3.72l2.37 1.35.98 3.42v3.41l1.95 1.47 1.22-5.15 1.7-1.68L8.6 9.07l.49-2.44 1.95-.48zm3.68 4.1 1.46 2.92v2.93l2.32 1.55a8 8 0 0 0-1.02-8.58z',
        },
        // icon-zip.svg: outline then teeth, which sit wholly inside the outline's hole.
        zip: {
            ox: 12, oy: 12, span: 19,
            d: 'M14.1 2.5q1.65-.02 2.7.06c.74.06 1.38.18 1.97.48a5 5 0 0 1 2.19 2.19c.3.6.42 1.23.48 1.96q.08 1.06.06 2.71v4.2q.02 1.65-.06 2.7a5 5 0 0 1-.48 1.97 5 5 0 0 1-2.19 2.19c-.6.3-1.23.42-1.96.48q-1.06.08-2.71.06H9.9q-1.65.02-2.7-.06a5 5 0 0 1-1.97-.48 5 5 0 0 1-2.19-2.19c-.3-.6-.42-1.23-.48-1.96q-.07-1.06-.06-2.71V9.9q-.02-1.65.06-2.7c.06-.74.18-1.38.48-1.97a5 5 0 0 1 2.19-2.19c.6-.3 1.23-.42 1.96-.48q1.06-.07 2.71-.06zm-4.2 2c-1.14 0-1.93 0-2.55.05-.6.05-.95.14-1.21.28a3 3 0 0 0-1.31 1.3 3 3 0 0 0-.28 1.22c-.05.62-.05 1.41-.05 2.55v4.2c0 1.14 0 1.93.05 2.55.05.6.14.95.28 1.21a3 3 0 0 0 1.3 1.31c.27.14.62.23 1.22.28.62.05 1.41.05 2.55.05h4.2c1.14 0 1.93 0 2.55-.05.6-.05.95-.14 1.21-.28a3 3 0 0 0 1.31-1.3c.14-.27.23-.62.28-1.22.05-.62.05-1.41.05-2.55V9.9c0-1.14 0-1.93-.05-2.55a3 3 0 0 0-.28-1.21 3 3 0 0 0-1.3-1.31 3 3 0 0 0-1.22-.28c-.62-.05-1.41-.05-2.55-.05H14V6h-2V4.5z'
                + 'M12 16h-2v-2h2zm2-2h-2v-2h2zm-2-2h-2v-2h2zm2-2h-2V8h2zm-2-2h-2V6h2z',
        },
    };

    // --- Icons ---

    // Render any canonical XDS icon centered at (cx, cy) with desired outer size in 32x32 space.
    // Optional `thicken` (32x32 units) adds a same-color rounded stroke so outline XDS icons match
    // Nook's chunky 4px aesthetic; optional `backingColor` fills `icon.backingD` behind hollow icons.
    function xdsIcon(name, {
        cx = 16, cy = 16, size = 6, scaleX = 1, scaleY = 1,
        angle = 0, color, opacity = 1, halo = null, haloWidth = 1.4,
        thicken = 0, backingColor = null,
    } = {}) {
        const icon = XDS_ICONS[name];
        if (!icon || opacity <= .01 || size <= .05) return '';
        const s = size / icon.span;
        const sx = s * scaleX;
        const sy = s * scaleY;
        if (Math.abs(sx) <= .002 || Math.abs(sy) <= .002) return '';
        const tr = placeAt(cx, cy, angle)
            + ` scale(${sx.toFixed(4)} ${sy.toFixed(4)})`
            + ` translate(${(-icon.ox).toFixed(2)} ${(-icon.oy).toFixed(2)})`;
        const op = opacityAttr(opacity);
        const useBacking = Boolean(backingColor && icon.backingD);
        if (thicken > .005 || useBacking) {
            const absS = Math.max(.05, Math.abs(s));
            const thickSw = (thicken / absS).toFixed(2);
            const haloSw = ((haloWidth + thicken) / absS).toFixed(2);
            const bgNode = useBacking
                ? `<path fill="${backingColor}"${halo ? ` stroke="${halo}" stroke-width="${haloSw}" stroke-linejoin="round"` : ''} d="${icon.backingD}"/>`
                : (halo ? `<path fill="${halo}" stroke="${halo}" stroke-width="${haloSw}" stroke-linejoin="round" stroke-linecap="round" d="${icon.d}"/>` : '');
            const mainStroke = thicken > .005
                ? ` stroke="${color}" stroke-width="${thickSw}" stroke-linejoin="round" stroke-linecap="round"`
                : '';
            return `<g transform="${tr}"${op}>${bgNode}<path fill="${color}"${mainStroke} d="${icon.d}"/></g>`;
        }
        const haloAttr = halo
            ? ` stroke="${halo}" stroke-width="${(haloWidth / Math.max(.05, Math.abs(s))).toFixed(2)}" stroke-linejoin="round" paint-order="stroke"`
            : '';
        return `<path fill="${color}"${haloAttr}${op} transform="${tr}" d="${icon.d}"/>`;
    }

    // --- Props ---

    // Canonical sparkle uses XDS icon-sparkles-fill (size ~ radius*2.3 so existing size=2.2 callers look crisp).
    function sparkleMarkup({ cx, cy, size = 2.2, angle = 0, color, opacity = 1, halo = null } = {}) {
        return xdsIcon('sparkle', { cx, cy, size: size * 2.35, angle, color, opacity, halo });
    }

    // A filled glyph drawn in a unit box, placed at (cx, cy), turned and scaled.
    function glyphMarkup(d, unit, { cx, cy, size, angle = 0, color, opacity = 1, halo = null }) {
        if (opacity <= .01 || size <= .1) return '';
        const s = size / unit;
        const tr = placeAt(cx, cy, angle) + ` scale(${s.toFixed(3)})`;
        const haloAttr = halo ? ` stroke="${halo}" stroke-width="${(1.3 / Math.max(.1, s)).toFixed(2)}" stroke-linejoin="round" paint-order="stroke"` : '';
        return `<path fill="${color}"${haloAttr}${opacityAttr(opacity)} transform="${tr}" d="${d}"/>`;
    }

    const dropletMarkup = ({ size = 3.2, ...opts } = {}) => glyphMarkup('M0 -2.4C.9 -.9 1.6 .2 1.6 1.1A1.6 1.6 0 1 1 -1.6 1.1C-1.6 .2 -.9 -.9 0 -2.4Z', 4, { size, ...opts });

    // Canonical 4-curve cartoon anger vein mark (💢) with crisp halo.
    function angerMarkup({
        cx = 22, cy = 6.5, size = 5.4, angle = -10, color, halo = null, opacity = 1,
    } = {}) {
        if (opacity <= .01 || size <= .1) return '';
        const d = 'M1.15 -2.65Q1.15 -1.15 2.65 -1.15M2.65 1.15Q1.15 1.15 1.15 2.65M-1.15 2.65Q-1.15 1.15 -2.65 1.15M-2.65 -1.15Q-1.15 -1.15 -1.15 -2.65';
        const tr = placeAt(cx, cy, angle) + ` scale(${(size / 5.4).toFixed(3)})`;
        const haloNode = halo
            ? `<path fill="none" stroke="${halo}" stroke-width="3.3" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`
            : '';
        return `<g transform="${tr}"${opacityAttr(opacity)}>`
            + haloNode
            + `<path fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`
            + '</g>';
    }

    // --- Action lines ---

    // Shared comic action lines. Every animation draws them through here so they
    // keep one color, weight and rhythm: each line shoots out from its anchor
    // end, holds, then its tail chases the tip away. `lines` are
    // [x1, y1, x2, y2] from the anchor (near Nook) to the outer end.
    const ACTION_LINE_WIDTH = 1.7;
    function actionLines({
        lines = [], elapsed, start, end, colors, opacity = .9, stagger = 22,
    } = {}) {
        if (!lines.length || elapsed <= start || elapsed >= end) return '';
        const n = lines.length;
        const life = Math.max(1, end - start - stagger * (n - 1));
        const segs = [];
        for (let i = 0; i < n; i++) {
            const v = (elapsed - start - stagger * i) / life;
            if (v <= 0 || v >= 1) continue;
            const tip = EASING.out(clamp(v / .28, 0, 1));
            const tail = EASING.in(clamp((v - .62) / .38, 0, 1));
            if (tip - tail < .04) continue;
            const [x1, y1, x2, y2] = lines[i];
            const at = u => pt(lerp(x1, x2, u), lerp(y1, y2, u));
            segs.push(`M${at(tail)}L${at(tip)}`);
        }
        if (!segs.length) return '';
        return `<path fill="none" stroke="${colors.accent}" stroke-width="${ACTION_LINE_WIDTH.toFixed(2)}" stroke-linecap="round"${opacityAttr(opacity)} d="${segs.join('')}"/>`;
    }

    // Rays around a point, e.g. a shock burst or an impact. Angles are degrees
    // clockwise from straight up.
    function burstLines({ cx, cy, r0, r1, angles }) {
        return angles.map(deg => {
            const a = deg * Math.PI / 180;
            const s = Math.sin(a);
            const c = -Math.cos(a);
            return [cx + s * r0, cy + c * r0, cx + s * r1, cy + c * r1];
        });
    }

    // Parallel streaks trailing away from motion. Each point is the anchor end
    // (optionally with a length scale); the streak runs `length` units toward
    // `angle` (same convention as burstLines).
    function streakLines({ points, angle, length }) {
        const a = angle * Math.PI / 180;
        const dx = Math.sin(a) * length;
        const dy = -Math.cos(a) * length;
        return points.map(([x, y, scale = 1]) => [x, y, x + dx * scale, y + dy * scale]);
    }

    return {
        NEUTRAL_FOLDER_PATH, NEUTRAL_EYE_PATH, XDS_ICONS, xdsIcon, glyphMarkup, sparkleMarkup,
        dropletMarkup, angerMarkup, actionLines, burstLines, streakLines,
    };
});
