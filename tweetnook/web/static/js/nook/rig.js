'use strict';

// NookRig draws Nook from a pose and holds every helper the animation modules share: tracks and
// easing, pose normalising, the body transform, the folder and eye geometry, custom-eye morphs,
// canonical icons and props, action lines, and `defineAnim`, which registers a module.
(function (root, factory) {
    if (typeof module !== 'undefined' && module.exports) module.exports = factory();
    else root.NookRig = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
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

    // --- Math, easing and SVG formatting ---

    const EASING = {
        linear: t => t,
        in: t => t * t * (.35 + .65 * t),
        heavyIn: t => t * t * t,
        out: t => 1 - (1 - t) ** 3,
        snap: t => 1 - (1 - t) ** 4,
        smooth: t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2,
        quint: t => t < .5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2,
        backOut: t => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2,
        elasticOut: t => t === 0 || t === 1 ? t : 2 ** (-9 * t) * Math.sin((t * 9 - .75) * (2 * Math.PI / 3)) + 1,
    };

    // Bezier handle length for a quarter circle.
    const KAPPA = .55228475;

    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const lerp = (a, b, t) => a + (b - a) * t;
    const lerpPt = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

    // 0 at or below e0, 1 at or above e1, eased in between.
    function smoothstep(e0, e1, x) {
        if (x <= e0) return 0;
        if (x >= e1) return 1;
        const u = (x - e0) / (e1 - e0);
        return u * u * (3 - 2 * u);
    }

    // Fades in across s0..s1 and out across e0..e1.
    const windowEnv = (t, s0, s1, e0, e1) => smoothstep(s0, s1, t) * (1 - smoothstep(e0, e1, t));

    const pt = (x, y) => `${x.toFixed(2)} ${y.toFixed(2)}`;
    const fmtPt = p => pt(p[0], p[1]);
    const opacityAttr = opacity => (opacity < 1 ? ` opacity="${clamp(opacity, 0, 1).toFixed(3)}"` : '');
    // The start of a transform that places a prop: move to (cx, cy), then turn it.
    const placeAt = (cx, cy, angle = 0) => `translate(${cx.toFixed(2)} ${cy.toFixed(2)})` + (angle ? ` rotate(${angle.toFixed(2)})` : '');
    const rotateAttr = (angle, cx, cy) => (angle ? ` transform="rotate(${angle.toFixed(2)} ${cx.toFixed(2)} ${cy.toFixed(2)})"` : '');

    // --- Tracks ---

    // A track is rows of [timeMs, easing into this row, ...values]. Returns the values at
    // `elapsed`, or null once the track has ended.
    function trackAt(track, elapsed) {
        if (!track) return null;
        for (let i = 1; i < track.length; i++) {
            const [end, easing, ...next] = track[i];
            if (elapsed >= end) continue;
            const [start, , ...previous] = track[i - 1];
            const span = end - start;
            const raw = span > 0 ? clamp((elapsed - start) / span, 0, 1) : 1;
            const fn = typeof easing === 'function' ? easing : (EASING[easing ?? 'smooth'] || EASING.smooth);
            const progress = fn(raw);
            return next.map((value, part) => previous[part] + (value - previous[part]) * progress);
        }
        return null;
    }

    // A track whose rows are passed through with continuous velocity, where trackAt's per-segment
    // easings would stop the motion dead at every key. Returns at(t), which holds the first and
    // last rows outside their times.
    // Rows are [t, mode, ...values]. With a null mode a key's slope comes from its neighbours
    // (Fritsch-Butland, so a key that is a peak or a dip comes to rest there and nothing
    // overshoots). The other modes set how fast the motion arrives and leaves, as multiples of
    // the neighbouring segment's average slope:
    //   'hold'   arrives and leaves at rest (a readable pose, a cushioned turn)
    //   'hit'    arrives and leaves at speed (an impact: a catch, a landing)
    //   'launch' arrives at rest and leaves at speed (a spring out of a squat)
    //   'land'   arrives at speed and leaves at rest (a squash that gives under a load)
    // or { vel: [...] }, explicit slopes per channel in units per ms (a hand-off to a loop).
    // An easing name ('snap', 'out', 'smooth', 'in') shapes the segment arriving at that row like
    // trackAt's easing of that name. A plain spline from rest peaks at 1.5x its average speed, a
    // snap at 4x, so a beat ported from trackAt as a spline goes soft. Two keys inside the segment
    // are sampled from the easing, with its slope there, so the motion keeps the easing's timing,
    // while the segment's ends keep the spline's slopes: a snap leaving rest ramps up over a few
    // ms instead of jumping to full speed, and an 'in' cushions into a dip.
    const SPEED = 1.6;
    const MODES = { hold: [0, 0], hit: [SPEED, SPEED], launch: [0, SPEED], land: [SPEED, 0] };
    const SHAPED_AT = { snap: [.15, .4], out: [.2, .5], smooth: [.25, .75], in: [.55, .85] };
    function shapeRows(rows) {
        const keys = [];
        rows.forEach((row, i) => {
            const at = SHAPED_AT[row[1]];
            if (!at || !i) { keys.push(row); return; }
            const prev = rows[i - 1], ease = EASING[row[1]], h = row[0] - prev[0];
            for (const f of at) {
                const p = ease(f), slope = (ease(f + 1e-4) - ease(f - 1e-4)) / 2e-4 / h;
                keys.push([lerp(prev[0], row[0], f), { vel: row.slice(2).map((v, c) => (v - prev[c + 2]) * slope) },
                    ...row.slice(2).map((v, c) => lerp(prev[c + 2], v, p))]);
            }
            keys.push([row[0], null, ...row.slice(2)]);
        });
        return keys;
    }
    function splineTrack(track) {
        const rows = shapeRows(track);
        const n = rows.length;
        const ch = rows[0].length - 2;
        // Per row, per channel: the slope arriving and the slope leaving.
        const tin = [], tout = [];
        for (let i = 0; i < n; i++) {
            tin.push([]); tout.push([]);
            const mode = rows[i][1];
            for (let c = 0; c < ch; c++) {
                const v = rows[i][c + 2];
                const dPrev = i > 0 ? (v - rows[i - 1][c + 2]) / (rows[i][0] - rows[i - 1][0]) : 0;
                const dNext = i < n - 1 ? (rows[i + 1][c + 2] - v) / (rows[i + 1][0] - rows[i][0]) : 0;
                let a, b;
                if (mode && typeof mode === 'object') {
                    a = b = mode.vel[c];
                } else if (MODES[mode]) {
                    a = MODES[mode][0] * dPrev;
                    b = MODES[mode][1] * dNext;
                } else if (i === 0 || i === n - 1 || dPrev * dNext <= 0) {
                    a = b = 0;
                } else {
                    const h0 = rows[i][0] - rows[i - 1][0], h1 = rows[i + 1][0] - rows[i][0];
                    const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
                    a = b = (w1 + w2) / (w1 / dPrev + w2 / dNext);
                }
                tin[i].push(a); tout[i].push(b);
            }
        }
        return function at(t) {
            if (t <= rows[0][0]) return rows[0].slice(2);
            for (let i = 1; i < n; i++) {
                const t1 = rows[i][0];
                if (t > t1) continue;
                const t0 = rows[i - 1][0], h = t1 - t0, u = (t - t0) / h;
                const u2 = u * u, u3 = u2 * u;
                const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
                const out = [];
                for (let c = 0; c < ch; c++) {
                    out.push(h00 * rows[i - 1][c + 2] + h10 * h * tout[i - 1][c] + h01 * rows[i][c + 2] + h11 * h * tin[i][c]);
                }
                return out;
            }
            return rows[n - 1].slice(2);
        };
    }

    // A looping channel in three parts: the intro track runs on the clip's own time up to the
    // loop start, the cycle track repeats (on time since the loop start) until the loop end, and
    // the outro track runs on the clip's own time again, holding its last row once it ends.
    function phased(t, [loopStart, loopEnd], intro, cycle, outro) {
        if (t < loopStart) return trackAt(intro, t);
        if (t < loopEnd) return trackAt(cycle, (t - loopStart) % cycle[cycle.length - 1][0]);
        return trackAt(outro, t) || outro[outro.length - 1].slice(2);
    }

    // Piecewise-linear time remap through [shownMs, authoredMs] points, for playing an
    // animation's authored timeline at a different pace in places.
    function warp(points, shown) {
        for (let i = 1; i < points.length; i++) {
            const [s1, a1] = points[i];
            const [s0, a0] = points[i - 1];
            if (shown <= s1) return a0 + (a1 - a0) * (shown - s0) / (s1 - s0);
        }
        return points[points.length - 1][1];
    }

    // --- Pose ---
    //
    // A pose is { body, face, eye }. Body and face are objects; a track may also hold them as
    // arrays in the channel order below. The eye is always [rise, gazeX, lift, slant, widthScale].
    const BODY_CHANNELS = ['hop', 'shiftX', 'stretch', 'lean', 'tilt'];
    const FACE_CHANNELS = ['ear', 'earShift', 'brow', 'cheek', 'smile', 'footLift', 'frown'];
    // zoom scales the whole character around (16, zoomY), before the body transform.
    const BODY_DEFAULTS = { hop: 0, shiftX: 0, stretch: 0, lean: 0, tilt: 0, pivotX: 16, pivotY: 18, baseY: 25, zoom: 1, zoomY: 18.5 };
    const FACE_DEFAULTS = { ear: 0, earShift: 0, brow: 0, cheek: 0, smile: 0, footLift: 0, frown: 0, spinMorph: 0, spinScale: 1 };
    const EYE_NEUTRAL = [4, 0, 0, 0, 1];

    const fromChannels = (channels, values) => Object.fromEntries(channels.map((k, i) => [k, values[i]]));
    const bodyOf = v => (!v ? fromChannels(BODY_CHANNELS, [0, 0, 0, 0, 0]) : Array.isArray(v) ? fromChannels(BODY_CHANNELS, v) : v);
    const faceOf = v => (!v ? fromChannels(FACE_CHANNELS, [0, 0, 0, 0, 0, 0, 0]) : Array.isArray(v) ? fromChannels(FACE_CHANNELS, v) : v);
    const eyeOf = v => (!v ? EYE_NEUTRAL.slice()
        : Array.isArray(v) ? v
            : [v.rise ?? 4, v.gazeX ?? 0, v.lift ?? 0, v.slant ?? 0, v.widthScale ?? 1]);

    // The pose at `t` from { body, face, eye } tracks; a channel whose track has ended is neutral.
    function poseAt(t, tracks) {
        return {
            body: bodyOf(trackAt(tracks.body, t)),
            face: faceOf(trackAt(tracks.face, t)),
            eye: eyeOf(trackAt(tracks.eye, t)),
        };
    }

    // The pose at `t` for a looping clip, from { body, face, eye } each [intro, cycle, outro].
    function loopPoseAt(t, loop, tracks) {
        const channel = parts => (parts ? phased(t, loop, ...parts) : null);
        return {
            body: bodyOf(channel(tracks.body)),
            face: faceOf(channel(tracks.face)),
            eye: eyeOf(channel(tracks.eye)),
        };
    }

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
            const targetR = SPINNER_METRICS.r * spinScale;
            const base = !ear && !cheek && !smile ? REST_FOLDER_POLAR : sampleFolderPolar({ ear, cheek, smile });
            const last = base.length - 1;
            let out = '';
            for (let i = 0; i <= last; i++) {
                const r = lerp(base[i].r, targetR, sm);
                const th = lerp(base[i].theta, lerp(SPINNER_METRICS.arcStartRad, SPINNER_METRICS.arcEndRad, i / last), sm);
                out += (i ? 'L' : 'M') + pt(16 + r * Math.cos(th), 16 + r * Math.sin(th));
            }
            return out;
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

    // --- Eye arch ---

    // Side glances slide the eye across the cavity and narrow it, as if seen at an angle.
    const foreshorten = gazeX => 1 - .105 * Math.min(2.4, Math.abs(gazeX));

    // The arch as two cubic curves from its left foot over the peak to its right foot.
    function archCurve({ cx, baseY, halfW, rise, slant, peakShift }) {
        const leftX = cx - halfW;
        const rightX = cx + halfW;
        const leftY = baseY - slant;
        const rightY = baseY + slant;
        const peakX = cx + peakShift;
        const peakY = .5 * (leftY + rightY) - rise;
        const leftSpan = peakX - leftX;
        const rightSpan = rightX - peakX;
        const inward = .33 * Math.max(0, 1 - Math.abs(rise) / 4);
        return `M${pt(leftX, leftY)}`
            + `C${pt(leftX + inward * leftSpan, leftY + (peakY - leftY) * KAPPA)} `
            + `${pt(peakX - leftSpan * KAPPA, peakY)} ${pt(peakX, peakY)}`
            + `C${pt(peakX + rightSpan * KAPPA, peakY)} `
            + `${pt(rightX - inward * rightSpan, rightY + (peakY - rightY) * KAPPA)} ${pt(rightX, rightY)}`;
    }

    // The arch's resting shape for an eye pose: the closing lid tucks the feet toward the
    // eye-line and widens slightly; a raised arch narrows.
    function archShape(eye) {
        const [rise = 4, gazeX = 0, lift = 0, slant = 0, widthScale = 1] = eyeOf(eye);
        const autoWidth = clamp(1 - .035 * (rise - 4), .88, 1.12);
        const tuck = rise < 4 ? .28 * (4 - rise) : -.1 * (rise - 4);
        return {
            cx: 16 + gazeX,
            baseY: 19 - lift - tuck,
            halfW: 4 * foreshorten(gazeX) * autoWidth * widthScale,
            rise,
            slant,
            peakShift: .24 * gazeX,
        };
    }

    const eyeArchPath = eye => archCurve(archShape(eye));
    const strokedEye = (d, color) => `<path fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round" d="${d}"/>`;
    const archEyeMarkup = (eye, color) => strokedEye(eyeArchPath(eye), color);

    // The arch as a circle for the morph helpers, which start from it.
    function archBaseRef(gazeX = 0, lift = 0) {
        return { acx: 16 + gazeX, acy: 19 - lift, ar: 4 * foreshorten(gazeX) };
    }

    // The resting arch's seven Bezier points (two quarter circles).
    function archPoints(gazeX, lift) {
        const { acx, acy, ar } = archBaseRef(gazeX, lift);
        return [
            [acx - ar, acy], [acx - ar, acy - ar * KAPPA], [acx - ar * KAPPA, acy - ar],
            [acx, acy - ar],
            [acx + ar * KAPPA, acy - ar], [acx + ar, acy - ar * KAPPA], [acx + ar, acy],
        ];
    }

    // The three corners of the checkmark glyph, turned by `angle` and scaled about (cx, cy).
    const CHECK_POINTS = [[-3.5, .2], [-1.0, 2.7], [3.8, -2.5]];
    const CHECK_PATH = 'M-3.5 .2L-1.0 2.7L3.8 -2.5';
    function checkPoints(cx, cy, scale, angle) {
        const rad = angle * Math.PI / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        return CHECK_POINTS.map(([dx, dy]) => [cx + (dx * cos - dy * sin) * scale, cy + (dx * sin + dy * cos) * scale]);
    }

    // A diagonal knockout slash that draws from `from` toward `to` as progress goes 0 -> 1,
    // over a wider halo so it reads across whatever it crosses.
    function slashMarkup({ from: [x0, y0], to: [x1, y1], progress, width, haloWidth, color, halo }) {
        const d = `M${pt(x0, y0)}L${pt(lerp(x0, x1, progress), lerp(y0, y1, progress))}`;
        return (halo ? `<path fill="none" stroke="${halo}" stroke-width="${haloWidth.toFixed(2)}" stroke-linecap="round" d="${d}"/>` : '')
            + `<path fill="none" stroke="${color}" stroke-width="${width.toFixed(2)}" stroke-linecap="round" d="${d}"/>`;
    }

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

    // --- Static custom eyes (prefer the eyeMorph* helpers for new work) ---

    function eyeXMarkup({
        cx = 16, cy = 17.2, size = 2.85, stretchX = 1, stretchY = 1,
        angle = 0, strokeWidth = 3.1, color, opacity = 1,
    } = {}) {
        if (opacity <= .01 || size <= .05) return '';
        const dx = size * stretchX;
        const dy = size * stretchY;
        return `<path fill="none" stroke="${color}" stroke-width="${strokeWidth.toFixed(2)}" stroke-linecap="round"${opacityAttr(opacity)}${rotateAttr(angle, cx, cy)} `
            + `d="M${pt(cx - dx, cy - dy)}L${pt(cx + dx, cy + dy)}M${pt(cx + dx, cy - dy)}L${pt(cx - dx, cy + dy)}"/>`;
    }

    function eyeRingMarkup({
        cx = 16, cy = 17.0, rx = 3.0, ry = 3.0,
        strokeWidth = 3.1, filled = false, color, opacity = 1, angle = 0,
    } = {}) {
        if (opacity <= .01 || rx <= .02 || ry <= .02) return '';
        const shape = `<ellipse cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" rx="${rx.toFixed(2)}" ry="${ry.toFixed(2)}"`;
        const tail = `${opacityAttr(opacity)}${rotateAttr(angle, cx, cy)}/>`;
        return filled
            ? `${shape} fill="${color}"${tail}`
            : `${shape} fill="none" stroke="${color}" stroke-width="${strokeWidth.toFixed(2)}"${tail}`;
    }

    function eyeHeartMarkup({
        cx = 16, cy = 17.2, scale = 1, scaleX = 1, scaleY = 1,
        angle = 0, color, opacity = 1, halo = null, haloWidth = 1.3,
    } = {}) {
        return xdsIcon('heart', { cx, cy, size: 9.6 * scale, scaleX, scaleY, angle, color, opacity, halo, haloWidth });
    }

    function eyeStarMarkup({ cx = 16, cy = 17.0, scale = 1, angle = 0, color, opacity = 1 } = {}) {
        return xdsIcon('sparkle', { cx, cy, size: 10.2 * scale, angle, color, opacity });
    }

    function eyeCheckMarkup({
        cx = 16, cy = 17.2, scale = 1, angle = 0, strokeWidth = 3.3, color, opacity = 1,
    } = {}) {
        if (opacity <= .01 || scale <= .05) return '';
        const tr = placeAt(cx, cy, angle) + ` scale(${scale.toFixed(3)})`;
        return `<path fill="none" stroke="${color}" stroke-width="${strokeWidth.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"${opacityAttr(opacity)} transform="${tr}" d="${CHECK_PATH}"/>`;
    }

    function eyeSpiralMarkup({
        cx = 16, cy = 17.2, radius = 3.9, turns = 1.6, angle = 0,
        strokeWidth = 2.4, color, opacity = 1,
    } = {}) {
        if (opacity <= .01 || radius <= .1) return '';
        const steps = 28;
        const pts = [];
        const baseRad = angle * Math.PI / 180;
        for (let i = 0; i <= steps; i++) {
            const u = i / steps;
            const r = .35 + (radius - .35) * u;
            const a = baseRad + u * turns * Math.PI * 2;
            pts.push(`${i === 0 ? 'M' : 'L'}${pt(cx + r * Math.cos(a), cy + r * Math.sin(a))}`);
        }
        return `<path fill="none" stroke="${color}" stroke-width="${strokeWidth.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"${opacityAttr(opacity)} d="${pts.join('')}"/>`;
    }

    // --- Continuous eye morphs: each starts on Nook's exact 4px arch at morph = 0 ---

    // Scissor morph: the arch splits at its crown and crosses into a bold ×.
    function eyeMorphX({
        morph = 1, cx = 16, cy = 16.9, size = 3.0, angle = 0,
        strokeWidth = 3.3, color, opacity = 1,
        archGazeX = 0, archLift = 0,
    } = {}) {
        if (opacity <= .01) return '';
        const m = clamp(morph, 0, 1);
        const arch = archPoints(archGazeX, archLift);
        const a1 = arch.slice(0, 4);
        const a2 = arch.slice(3);
        const rad = angle * Math.PI / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const rot = (dx, dy) => [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
        const line = (p, q) => [p, lerpPt(p, q, 1 / 3), lerpPt(p, q, 2 / 3), q];
        const t1 = line(rot(-size, size), rot(size, -size));
        const t2 = line(rot(-size, -size), rot(size, size));
        const c1 = a1.map((p, i) => lerpPt(p, t1[i], m));
        const c2 = a2.map((p, i) => lerpPt(p, t2[i], m));
        const sw = lerp(4, strokeWidth, m);
        return `<path fill="none" stroke="${color}" stroke-width="${sw.toFixed(2)}" stroke-linecap="round"${opacityAttr(opacity)} `
            + `d="M${fmtPt(c1[0])}C${fmtPt(c1[1])} ${fmtPt(c1[2])} ${fmtPt(c1[3])}`
            + `M${fmtPt(c2[0])}C${fmtPt(c2[1])} ${fmtPt(c2[2])} ${fmtPt(c2[3])}"/>`;
    }

    // Arc morph: the 180deg arch curls into a full O ring (sweepDeg 360), a spinning loader arc,
    // or unzips symmetrically into a crescent grin.
    function eyeMorphArc({
        morph = 1, cx = 16, cy = 16.8, rx = 3.2, ry = 3.2,
        startDeg = 90, sweepDeg = 360, strokeWidth = 3.35,
        color, opacity = 1, archGazeX = 0, archLift = 0,
    } = {}) {
        if (opacity <= .01) return '';
        const m = clamp(morph, 0, 1);
        const { acx, acy, ar } = archBaseRef(archGazeX, archLift);
        const x = lerp(acx, cx, m);
        const y = lerp(acy, cy, m);
        const rX = Math.max(.08, lerp(ar, rx, m));
        const rY = Math.max(.08, lerp(ar, ry, m));
        const st = lerp(180, startDeg, m);
        const swp = clamp(lerp(180, sweepDeg, m), 2, 360);
        const sw = lerp(4, strokeWidth, m);
        const half = swp * .5;
        const at = deg => {
            const a = deg * Math.PI / 180;
            return pt(x + rX * Math.cos(a), y + rY * Math.sin(a));
        };
        const rStr = `${rX.toFixed(2)} ${rY.toFixed(2)}`;
        return `<path fill="none" stroke="${color}" stroke-width="${sw.toFixed(2)}" stroke-linecap="round"${opacityAttr(opacity)} `
            + `d="M${at(st)}A${rStr} 0 0 1 ${at(st + half)}A${rStr} 0 0 1 ${at(st + swp)}"/>`;
    }

    // Check morph: the arch crown dips into a checkmark valley while the right end whips upward.
    function eyeMorphCheck({
        morph = 1, cx = 16.4, cy = 15.9, scale = 1, angle = 0,
        strokeWidth = 3.5, color, opacity = 1,
        archGazeX = 0, archLift = 0,
    } = {}) {
        if (opacity <= .01) return '';
        const m = clamp(morph, 0, 1);
        const [q0, q1, q2] = checkPoints(cx, cy, scale, angle);
        const cPts = [
            q0, lerpPt(q0, q1, 1 / 3), lerpPt(q0, q1, 2 / 3),
            q1,
            lerpPt(q1, q2, 1 / 3), lerpPt(q1, q2, 2 / 3), q2,
        ];
        const p = archPoints(archGazeX, archLift).map((point, i) => lerpPt(point, cPts[i], m));
        const sw = lerp(4, strokeWidth, m);
        return `<path fill="none" stroke="${color}" stroke-width="${sw.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"${opacityAttr(opacity)} `
            + `d="M${fmtPt(p[0])}C${fmtPt(p[1])} ${fmtPt(p[2])} ${fmtPt(p[3])}C${fmtPt(p[4])} ${fmtPt(p[5])} ${fmtPt(p[6])}"/>`;
    }

    // Signal morph: the arch splits into 3 chunky ascending bars (morph), can fold them straight
    // into a bold checkmark (checkMorph), or cut a knockout slash across them (slash).
    function eyeMorphSignal({
        morph = 1, checkMorph = 0, cx = 16, cy = 16.6, bars = [1, 1, 1],
        strokeWidth = 2.85, color, halo = null, slash = 0, opacity = 1,
        checkCx = 16.4, checkCy = 15.9, checkScale = 1, checkAngle = 0,
    } = {}) {
        if (opacity <= .01) return '';
        const m = clamp(morph, 0, 1);
        const cm = clamp(checkMorph, 0, 1);
        const k60 = .357266;
        const arcSeg = (aDeg, bDeg) => {
            const a = aDeg * Math.PI / 180;
            const b = bDeg * Math.PI / 180;
            const dir = b > a ? 1 : -1;
            const p0 = [16 + 4 * Math.cos(a), 19 + 4 * Math.sin(a)];
            const p3 = [16 + 4 * Math.cos(b), 19 + 4 * Math.sin(b)];
            const p1 = [p0[0] - dir * 4 * k60 * Math.sin(a), p0[1] + dir * 4 * k60 * Math.cos(a)];
            const p2 = [p3[0] + dir * 4 * k60 * Math.sin(b), p3[1] - dir * 4 * k60 * Math.cos(b)];
            return [p0, p1, p2, p3];
        };
        const archSegs = [arcSeg(180, 240), arcSeg(240, 300), arcSeg(360, 300)];
        const xs = [-3.65, 0, 3.65];
        const maxH = [1.4, 3.3, 5.2];
        const baseY = cy + 2.55;
        const lineSeg = (p0, p3) => [p0, lerpPt(p0, p3, 1 / 3), lerpPt(p0, p3, 2 / 3), p3];

        let checkSegs = null;
        if (cm > .001) {
            const [q0, q1, q2] = checkPoints(checkCx, checkCy, checkScale, checkAngle);
            const qm = lerpPt(q1, q2, .5);
            checkSegs = [lineSeg(q1, q0), lineSeg(q1, qm), lineSeg(qm, q2)];
        }

        const sw = lerp(lerp(4, strokeWidth, m), 3.5, cm);
        let inner = '';
        for (let i = 0; i < 3; i++) {
            const lvl = clamp(bars[i] ?? 0, 0, 1.25);
            const h = Math.max(.18, maxH[i] * Math.max(.16, lvl));
            const barSeg = lineSeg([cx + xs[i], baseY], [cx + xs[i], baseY - h]);
            let cur = archSegs[i].map((p, j) => lerpPt(p, barSeg[j], m));
            if (checkSegs) {
                cur = cur.map((p, j) => lerpPt(p, checkSegs[i][j], cm));
            }
            const targetOp = lvl < .08 ? .25 : clamp(.28 + .72 * lvl, .25, 1);
            const segOp = lerp(lerp(1, targetOp, m), 1, cm);
            const bOp = segOp < .99 ? ` opacity="${segOp.toFixed(3)}"` : '';
            inner += `<path fill="none" stroke="${color}" stroke-width="${sw.toFixed(2)}" stroke-linecap="round"${bOp} `
                + `d="M${fmtPt(cur[0])}C${fmtPt(cur[1])} ${fmtPt(cur[2])} ${fmtPt(cur[3])}"/>`;
        }
        if (slash > .02) {
            inner += slashMarkup({
                from: [cx - 4.35, cy - 3.3], to: [cx + 4.35, cy + 3.55], progress: clamp(slash, 0, 1),
                width: strokeWidth, haloWidth: strokeWidth + 1.9, color, halo,
            });
        }
        return `<g${opacityAttr(opacity)}>${inner}</g>`;
    }

    // Padlock morph: the arch tightens into the shackle of the app's lock icon while the body grows
    // out from under its feet; `locked` (0..1) clicks it shut. The proportions come from the XDS
    // icon-lock-locked-fill and icon-lock-unlocked-fill: shackle r 4 centred 0.5 above a 17 x 14.5
    // body with r 5 corners, a slot 5 wide when shut and 4.5 tall when open, and an open arch that
    // stops about 40deg short. Scaled to fit under a raised brow, with the shackle thickened to
    // Nook's weight; opening also lifts it a little so the click has somewhere to fall.
    const PADLOCK = { r: 2.11, sw: 2.4, cy: 13.16, leg: .26, open: .5, openEnd: 322, bw: 8.95, bh: 7.63, br: 2.63, keyOpen: .66, keyShut: .79, keyW: 1.25 };

    // Where the padlock's parts sit, in Nook-local units before its own squash and turn. The arch
    // rises and slims on the morph's own easing, so its top moves one way and never overshoots
    // where it settles; the body's top follows the arch's feet up.
    function padlockGeom({ morph = 1, locked = 1, cx = 16, lift = 0, shackleDrop = 0 } = {}) {
        const m = clamp(morph, 0, 1);
        const lk = clamp(locked, 0, 1);
        const openRise = (1 - lk) * PADLOCK.open - shackleDrop;
        const bodyTop = lerp(19.4, PADLOCK.cy + PADLOCK.leg - lift, m);
        return {
            m, lk, openRise, bodyTop,
            shCx: lerp(16, cx, m),
            shCy: lerp(19, PADLOCK.cy - lift - openRise, m),
            r: lerp(4, PADLOCK.r, m),
            sw: lerp(4, PADLOCK.sw, m),
            pivotY: bodyTop + PADLOCK.bh * .5,
        };
    }

    // The y of the shackle's top edge after the padlock's squash and turn.
    function padlockTop({ angle = 0, scaleY = 1, ...state } = {}) {
        const g = padlockGeom(state);
        const cy = g.pivotY + (g.shCy - g.pivotY) * scaleY * Math.cos(angle * Math.PI / 180);
        return cy - (g.r + g.sw / 2) * scaleY;
    }

    // How far the brow (inner edge at y = 11 - brow) must lift for the padlock's shackle to clear
    // it by 0.6, given the same state as eyeMorphPadlock. A clip adds this to its brow, so its brow
    // keys are expression on top. A soft max, faded in over the first third of the morph, keeps
    // the brow from kinking where the need starts.
    function padlockBrowLift(state) {
        const x = 11.6 - padlockTop(state);
        return (x + Math.sqrt(x * x + .36)) * .5 * EASING.smooth(clamp((state.morph ?? 1) / .3, 0, 1));
    }

    function eyeMorphPadlock({
        morph = 1, locked = 1, cx = 16, lift = 0, shackleDrop = 0, angle = 0,
        scaleX = 1, scaleY = 1, color, bgColor, opacity = 1,
    } = {}) {
        if (opacity <= .01) return '';
        const { m, lk, openRise, bodyTop, shCx, shCy, r, sw, pivotY } = padlockGeom({ morph, locked, cx, lift, shackleDrop });

        // The left leg always reaches into the body. Open, the arch's right end stops short so it
        // clears the body; shutting closes the arch, then seats the right leg.
        const sink = 1.4;
        const leftLen = m * (PADLOCK.leg + sink + openRise);
        const close = clamp(lk / .4, 0, 1);
        const seat = clamp((lk - .4) / .6, 0, 1);
        const endDeg = lerp(360, lerp(PADLOCK.openEnd, 360, close), m);
        const rightLen = m * seat * (PADLOCK.leg + sink);
        const at = deg => pt(shCx + r * Math.cos(deg * Math.PI / 180), shCy + r * Math.sin(deg * Math.PI / 180));
        const rStr = `${r.toFixed(2)} ${r.toFixed(2)}`;
        let d = (leftLen > .04 ? `M${pt(shCx - r, shCy + leftLen)}L` : 'M') + pt(shCx - r, shCy)
            + `A${rStr} 0 0 1 ${at((180 + endDeg) / 2)}A${rStr} 0 0 1 ${at(endDeg)}`;
        if (rightLen > .04) d += `L${pt(shCx + r, shCy + rightLen)}`;
        let inner = `<path fill="none" stroke="${color}" stroke-width="${sw.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`;

        // The body grows linearly across morph .15..1, so its bottom edge only moves up toward where
        // it settles and never dips onto the cheek's curl on the way.
        const bu = clamp((m - .15) / .85, 0, 1);
        if (bu > .02) {
            const bw = lerp(2 * r + sw * .6, PADLOCK.bw, bu);
            const bh = lerp(.8, PADLOCK.bh, bu);
            const br = Math.min(PADLOCK.br, bh * .45, bw * .45);
            inner += `<rect x="${(shCx - bw / 2).toFixed(2)}" y="${bodyTop.toFixed(2)}" width="${bw.toFixed(2)}" height="${bh.toFixed(2)}" rx="${br.toFixed(2)}" fill="${color}"/>`;
            // The icons' slot: upright while open, turning flat as the lock shuts.
            const ku = clamp((bu - .45) / .55, 0, 1);
            if (ku > .05) {
                const ky = bodyTop + bh * lerp(.52, .48, lk);
                const half = lerp(PADLOCK.keyOpen, PADLOCK.keyShut, lk) * ku;
                const dx = Math.sin(lk * Math.PI / 2) * half;
                const dy = Math.cos(lk * Math.PI / 2) * half;
                inner += `<path fill="none" stroke="${bgColor}" stroke-width="${(PADLOCK.keyW * ku).toFixed(2)}" stroke-linecap="round" d="M${pt(shCx - dx, ky - dy)}L${pt(shCx + dx, ky + dy)}"/>`;
            }
        }
        const trAttr = angle || scaleX !== 1 || scaleY !== 1
            ? ` transform="translate(${shCx.toFixed(2)} ${pivotY.toFixed(2)}) rotate(${angle.toFixed(2)}) scale(${scaleX.toFixed(3)} ${scaleY.toFixed(3)}) translate(${(-shCx).toFixed(2)} ${(-pivotY).toFixed(2)})"`
            : '';
        return `<g${trAttr}${opacityAttr(opacity)}>${inner}</g>`;
    }

    // Eye-off morph: the arch opens downward into a chunky almond eye with a pupil, then a bold
    // diagonal knockout slash sweeps top-left -> bottom-right.
    function eyeMorphEyeOff({
        morph = 1, slash = 1, cx = 15.6, cy = 16.25, rx = 4.65, ry = 3.20,
        pupilX = 0, pupilY = 0, archGazeX = 0, archLift = 0,
        strokeWidth = 2.45, slashWidth = 2.45, color, halo = null, opacity = 1,
    } = {}) {
        if (opacity <= .01) return '';
        const m = clamp(morph, 0, 1);
        const sl = clamp(slash, 0, 1);
        const { acx: aCx, acy: aBy, ar: halfW } = archBaseRef(archGazeX, archLift);
        const aLx = aCx - halfW;
        const aRx = aCx + halfW;
        const aPx = aCx + .24 * archGazeX;
        const aPy = aBy - 4;
        const aLS = aPx - aLx;
        const aRS = aRx - aPx;

        // Upper lid from the arch, and once opening, the lower lid back to the start.
        const lid = sign => [
            [lerp(aLx, cx - rx + .34 * rx, m), lerp(aBy - 4 * KAPPA, cy + sign * .62 * ry, m)],
            [lerp(aPx - aLS * KAPPA, cx - .46 * rx, m), lerp(aPy, cy + sign * ry, m)],
            [lerp(aPx, cx, m), lerp(aPy, cy + sign * ry, m)],
            [lerp(aPx + aRS * KAPPA, cx + .46 * rx, m), lerp(aPy, cy + sign * ry, m)],
            [lerp(aRx, cx + rx - .34 * rx, m), lerp(aBy - 4 * KAPPA, cy + sign * .62 * ry, m)],
        ];
        const lx = lerp(aLx, cx - rx, m);
        const rxEnd = lerp(aRx, cx + rx, m);
        const midY = lerp(aBy, cy, m);
        const [u1, u2, uP, u3, u4] = lid(-1);
        let eyeD = `M${pt(lx, midY)}C${fmtPt(u1)} ${fmtPt(u2)} ${fmtPt(uP)}`
            + `C${fmtPt(u3)} ${fmtPt(u4)} ${pt(rxEnd, midY)}`;
        if (m > .01) {
            const [b1, b2, bP, b3, b4] = lid(1);
            eyeD += `C${fmtPt(b4)} ${fmtPt(b3)} ${fmtPt(bP)}`
                + `C${fmtPt(b2)} ${fmtPt(b1)} ${pt(lx, midY)}Z`;
        }

        const sw = lerp(4.0, strokeWidth, m);
        let inner = `<path fill="none" stroke="${color}" stroke-width="${sw.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" d="${eyeD}"/>`;
        const pU = clamp((m - .38) / .62, 0, 1);
        if (pU > .05) {
            inner += `<circle cx="${(cx + pupilX * pU).toFixed(2)}" cy="${(cy + pupilY * pU).toFixed(2)}" r="${(1.25 * pU).toFixed(2)}" fill="${color}"/>`;
        }
        if (sl > .02) {
            inner += slashMarkup({
                from: [cx - 3.70, cy - 3.55], to: [cx + 3.70, cy + 3.55], progress: sl,
                width: slashWidth, haloWidth: slashWidth + 1.75, color, halo,
            });
        }
        return `<g${opacityAttr(opacity)}>${inner}</g>`;
    }

    // Spinner-dot morph: the arch shrinks along a small hop into the dot that sits in the gap of
    // the spinner ring (pair with face.spinMorph).
    function eyeMorphSpinnerDot({ morph = 0, eye = EYE_NEUTRAL, dotOffset = [0, 0], color } = {}) {
        const shrink = clamp(morph, 0, 1);
        if (shrink >= .995) {
            const cx = (SPINNER_METRICS.dotX + dotOffset[0]).toFixed(2);
            const cy = (SPINNER_METRICS.dotY + dotOffset[1]).toFixed(2);
            return `<circle cx="${cx}" cy="${cy}" r="2" fill="${color}"/>`;
        }
        const rest = archShape(eye);
        const [rise = 4, gazeX = 0, , slant = 0] = eye;
        const arcLift = Math.sin(shrink * Math.PI) * 1.15;
        const keep = 1 - shrink;
        return strokedEye(archCurve({
            cx: lerp(rest.cx, SPINNER_METRICS.dotX + dotOffset[0], shrink) - arcLift * .45,
            baseY: lerp(rest.baseY, SPINNER_METRICS.dotY + dotOffset[1], shrink) + arcLift * .35,
            halfW: Math.max(.015, rest.halfW * keep),
            rise: rise * keep,
            slant: slant * keep,
            peakShift: .24 * gazeX * keep,
        }), color);
    }

    // --- Props ---

    // Canonical sparkle uses XDS icon-sparkles-fill (size ~ radius*2.3 so existing size=2.2 callers look crisp).
    function sparkleMarkup({ cx, cy, size = 2.2, angle = 0, color, opacity = 1, halo = null } = {}) {
        return xdsIcon('sparkle', { cx, cy, size: size * 2.35, angle, color, opacity, halo });
    }

    function zzzMarkup({
        cx, cy, size = 3.6, angle = 0, strokeWidth = 1.7, color, opacity = 1, halo = null,
    } = {}) {
        if (opacity <= .01 || size <= .1) return '';
        const h = size * .5;
        const w = size * .44;
        const tr = placeAt(cx, cy, angle);
        const op = opacityAttr(opacity);
        const d = `M${pt(-w, -h)}L${pt(w, -h)}L${pt(-w, h)}L${pt(w, h)}`;
        const bgHalo = halo
            ? `<path fill="none" stroke="${halo}" stroke-width="${(strokeWidth + 1.4).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"${op} transform="${tr}" d="${d}"/>`
            : '';
        return bgHalo + `<path fill="none" stroke="${color}" stroke-width="${strokeWidth.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"${op} transform="${tr}" d="${d}"/>`;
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
    const leafMarkup = ({ size = 4.6, ...opts } = {}) => glyphMarkup('M-3 0C-1.6 -2.3 1.4 -2.3 3 0C1.4 2.3 -1.6 2.3 -3 0Z', 6, { size, ...opts });

    // Shared minimal rounded cup/bowl used across the cozy tea, espresso and popcorn animations.
    function cupMarkup({
        cx = 25.5, cy = 27.5, size = 5.4, angle = 0,
        strokeColor, bgColor, accentColor,
        halo = null, opacity = 1,
    } = {}) {
        if (opacity <= .01 || size <= .1) return '';
        const tr = placeAt(cx, cy, angle) + ` scale(${(size / 5.4).toFixed(3)})`;
        const bodyD = 'M-2.65 -1.65L-2.15 1.05Q-1.92 1.90 0 1.90Q1.92 1.90 2.15 1.05L2.65 -1.65Z';
        const rimD = 'M-1.55 -1.05Q0 -.70 1.55 -1.05';
        const haloNode = halo
            ? `<path fill="none" stroke="${halo}" stroke-width="3.6" stroke-linejoin="round" d="${bodyD}"/>`
            : '';
        return `<g transform="${tr}"${opacityAttr(opacity)}>`
            + haloNode
            + `<path fill="${bgColor}" stroke="${strokeColor}" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" d="${bodyD}"/>`
            + (accentColor ? `<path fill="none" stroke="${accentColor}" stroke-width="1.75" stroke-linecap="round" d="${rimD}"/>` : '')
            + '</g>';
    }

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
        bodyMatrix, bodyTransform, worldPoint, folderPath, pocketMaskMarkup,
        eyeArchPath, archEyeMarkup, xdsIcon,
        eyeXMarkup, eyeRingMarkup, eyeHeartMarkup, eyeStarMarkup, eyeCheckMarkup, eyeSpiralMarkup,
        eyeMorphX, eyeMorphArc, eyeMorphCheck, eyeMorphSignal, eyeMorphPadlock, padlockBrowLift, eyeMorphEyeOff, eyeMorphSpinnerDot,
        sparkleMarkup, zzzMarkup, dropletMarkup, leafMarkup, cupMarkup, angerMarkup,
        actionLines, burstLines, streakLines,
        composeSvg, defineAnim, defineFamily,
    };
    return api;
});
