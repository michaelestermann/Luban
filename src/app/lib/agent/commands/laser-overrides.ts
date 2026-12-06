export interface ToolPathParams {
    preset: string;
    pathType?: string;
    speedMmPerMin?: number;
    powerPercent?: number;
    passes?: number;
    passDepthMm?: number;
    fillIntervalMm?: number;
}

/** The G-code config keys of a laser toolpath for the given changes (only those given). */
export function laserOverrides(changes: Omit<ToolPathParams, 'preset'>): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    if (changes.pathType) {
        out.pathType = changes.pathType;
    }
    if (changes.speedMmPerMin !== undefined) {
        out.workSpeed = changes.speedMmPerMin;
    }
    if (changes.powerPercent !== undefined) {
        out.fixedPower = changes.powerPercent;
        out.fixedPowerEnabled = true;
    }
    if (changes.passes !== undefined) {
        out.multiPasses = changes.passes;
        out.multiPassEnabled = changes.passes > 1;
    }
    if (changes.passDepthMm !== undefined) {
        out.multiPassDepth = changes.passDepthMm;
    }
    if (changes.fillIntervalMm !== undefined) {
        out.fillInterval = changes.fillIntervalMm;
    }
    return out;
}
