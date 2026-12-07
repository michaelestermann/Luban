import { ColorManagement } from 'three';

// Luban's colors and lights were tuned on three.js r124. r152 added sRGB color management and r155 dropped the
// factor PI of the old lighting model, so color management stays off and every light intensity is scaled by PI.
// Import this module before anything that creates three.js colors.
ColorManagement.enabled = false;

export const LEGACY_LIGHT_SCALE = Math.PI;
