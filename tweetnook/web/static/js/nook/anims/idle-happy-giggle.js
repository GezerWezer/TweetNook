'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    rig.defineAnim(factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    const EXPR = {"eye":[[0,null,4,0,0,0,1],[125,"in",1.25,0,-0.35,0,1.05],[260,"snap",3.25,-0.25,1.3,-0.15,1.02],[405,"in",1.15,0,0.35,0,1.05],[545,"snap",3.25,0.25,1.35,0.15,1.02],[725,null,3.1,0.15,1.2,0.08,1.02],[950,"out",4.25,0,0.2,0,0.98],[1230,"smooth",4,0,0,0,1]],"body":[[0,null,0,0,0,0,0],[125,"in",-0.85,0,-0.085,0,0],[260,"snap",0.7,0,0.04,-0.35,-5.2],[405,"in",-0.35,0,-0.045,0,0],[545,"snap",0.65,0,0.035,0.35,5.2],[735,"in",-0.25,0,-0.025,0,0],[940,"out",0.15,0,0.015,0,0],[1230,"smooth",0,0,0,0,0]],"face":[[0,null,0,0,0,0,0],[125,"in",-0.45,0,0,-0.2,-2],[275,"snap",1,0,0,1.35,7],[415,"in",0.25,0,0,0.65,3],[565,"snap",1,0,0,1.4,8],[760,"out",0.65,0,0,1.05,6],[1240,"smooth",0,0,0,0,0]]};
    return {
        id: "idle-happy-giggle",
        family: 'Idle',
        variant: "Happy Rocking Giggle",
        order: 3,
        description: "Crouches and squints, then rocks side-to-side in a two-beat chuckle.",
        duration: 1240,
        keyTimes: [0,125,265,405,550,725,860,1020,1240],
        render(elapsed, colors, rig) {
            return rig.composeSvg({ colors, pose: rig.poseAt(elapsed, EXPR) });
        },
    };
});
