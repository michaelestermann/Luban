export interface Jog {
    x?: number;
    y?: number;
    z?: number;
    b?: number;
}

const AXES: (keyof Jog)[] = ['x', 'y', 'z', 'b'];

/** The relative move G-code of Luban's jog buttons, or null when nothing moves. */
export function jogGcode(jog: Jog, speedMmPerMin: number): string | null {
    const parts = AXES.filter((axis) => jog[axis]).map((axis) => `${axis.toUpperCase()}${jog[axis]}`);
    return parts.length ? `G91\nG0 ${parts.join(' ')} F${speedMmPerMin}\nG90` : null;
}

/** "X +10 mm, Z -0.5 mm" (B in degrees) for the approval. */
export function describeJog(jog: Jog): string {
    return AXES.filter((axis) => jog[axis])
        .map((axis) => `${axis.toUpperCase()} ${jog[axis] > 0 ? '+' : ''}${jog[axis]} ${axis === 'b' ? '°' : 'mm'}`)
        .join(', ');
}
