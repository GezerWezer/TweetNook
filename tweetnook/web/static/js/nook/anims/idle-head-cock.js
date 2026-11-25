'use strict';
(function (root, factory) {
    const node = typeof module !== 'undefined' && module.exports;
    const rig = node ? require('../rig.js') : root.NookRig;
    rig.defineAnim(factory(rig), root, node && module);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (rig) {
    const EXPR = {"eye":[[0,null,4,0,0,0,1],[110,"in",3.4,0.15,-0.15,0,1.02],[305,"snap",4.6,-0.6,0.35,-0.35,0.95],[510,null,4.6,-0.6,0.35,-0.35,0.95],[580,"in",-0.45,-0.4,0.1,-0.2,1.04],[645,null,-0.45,-0.4,0.1,-0.2,1.04],[755,"snap",4.55,-0.5,0.35,-0.3,0.96],[880,null,4.55,-0.5,0.35,-0.3,0.96],[1020,"snap",4.35,0,0.85,0,0.98],[1180,null,4.2,0,0.65,0,0.99],[1450,"smooth",4,0,0,0,1]],"body":[[0,null,0,0,0,0,0],[110,"in",-0.3,0,-0.035,0.15,1],[315,"snap",0.15,0,0.015,-0.7,-10.8],[450,"out",0.1,0,0.01,-0.6,-9.6],[880,null,0.1,0,0.01,-0.6,-9.6],[1025,"snap",0.55,0,0.04,0.1,1.2],[1190,"out",0.15,0,0.01,0,0],[1450,"smooth",0,0,0,0,0]],"face":[[0,null,0,0,0,0,0],[120,"in",-0.2,0,0,0,0],[325,"snap",1.15,0,0,0.2,2],[880,null,1,0,0,0.2,2],[1035,"snap",1.05,0,0,0.95,6],[1200,"out",0.55,0,0,0.7,4],[1450,"smooth",0,0,0,0,0]]};
    return {
        id: "idle-head-cock",
        family: 'Idle',
        variant: "Quizzical Head-Cock",
        order: 4,
        description: "Tilts sideways at -11°, blinks diagonally while tilted, then pops upright.",
        duration: 1450,
        keyTimes: [0,110,315,510,610,755,1025,1190,1450],
        render(elapsed, colors, rig) {
            return rig.composeSvg({ colors, pose: rig.poseAt(elapsed, EXPR) });
        },
    };
});
