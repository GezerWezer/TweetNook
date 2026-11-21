'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const EXPR = {"eye":[[0,null,4,0,0,0,1],[55,"in",3.65,0,-0.1,0,1.02],[125,"in",-0.6,0,0,0,1.05],[195,null,-0.6,0,0,0,1.05],[305,"snap",4.5,0,0.25,0,0.96],[455,"out",4,0,0,0,1]],"body":[[0,null,0,0,0,0],[150,"in",-0.22,-0.028,0,0],[315,"out",0.22,0.022,0,0],[475,"smooth",0,0,0,0]],"face":[[0,null,0,0,0],[190,null,-0.15,0,0],[330,"out",0.45,0.2,2],[485,"smooth",0,0,0]]};
    return {
        id: "idle-snappy-blink",
        family: 'Idle',
        variant: "Snappy Blink",
        order: 2,
        description: "Crisp natural blink into a soft curved lid with a springy tall rebound.",
        duration: 485,
        keyTimes: [0,55,95,145,195,250,305,380,485],
        render(elapsed, colors, rig) {
            if (elapsed <= 0 || elapsed >= this.duration) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }
            const eye = rig.trackAt(EXPR.eye, elapsed);
            const body = rig.trackAt(EXPR.body, elapsed);
            const face = rig.trackAt(EXPR.face, elapsed);
            if (!eye && !body && !face) {
                return rig.composeSvg({ colors, clipId: 'c-' + this.id });
            }
            return rig.composeSvg({
                colors,
                clipId: 'c-' + this.id,
                pose: {
                    eye: eye || [4, 0, 0, 0, 1],
                    body: body || [0, 0, 0, 0],
                    face: face || [0, 0, 0],
                },
            });
        },
    };
});
