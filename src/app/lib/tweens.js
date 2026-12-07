import { Group } from '@tweenjs/tween.js';

// the tweens of Luban's canvases, updated together each frame (tween.js 21+ has no implicit global group)
const tweens = new Group();

export default tweens;
