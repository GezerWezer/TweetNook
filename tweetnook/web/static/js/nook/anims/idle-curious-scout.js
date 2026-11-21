'use strict';
(function (root, factory) {
    const anim = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = anim;
    if (root) (root.NOOK_ANIMS = root.NOOK_ANIMS || {})[anim.id] = anim;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const EXPR = {"eye":[[0,null,4,0,0,0,1],[115,"out",4.3,0.15,0.1,0,0.98],[245,"snap",4.4,-1.6,0.35,-0.25,1],[575,null,4.4,-1.6,0.35,-0.25,1],[655,"in",0.55,-0.1,0.1,0,1.04],[775,"snap",4.3,1.5,0.45,0.22,1],[1080,null,4.3,1.5,0.45,0.22,1],[1190,"in",2.2,0.3,0.05,0,1.02],[1430,"out",4,0,0,0,1]],"body":[[0,null,0,0,0,0],[115,"in",-0.35,-0.04,0.15,0.6],[270,"snap",0.3,0.03,-1.2,-3.4],[580,null,0.25,0.02,-1.1,-3],[805,"smooth",0.25,0.025,1.15,3.2],[1090,null,0.2,0.02,1.05,2.8],[1460,"smooth",0,0,0,0]],"face":[[0,null,0,0,0],[105,"snap",1.35,0,0],[245,"out",0.95,0.15,2],[355,"snap",1.3,0.2,2],[575,null,1,0.2,2],[800,"out",0.65,0.35,3],[1080,null,0.55,0.35,3],[1450,"smooth",0,0,0]]};
    return {
        id: "idle-curious-scout",
        family: 'Idle',
        variant: "Curious Scout",
        order: 1,
        description: "Ear perks at a sound first, peeks left, blinks across to check right, then settles.",
        duration: 1460,
        keyTimes: [0,110,260,420,655,785,1080,1190,1460],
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
