import { Mesh, Raycaster, Triangle, Vector3 } from 'three';

export interface StopPointSuggestion {
    // the stop height: the top of the last layer below the cavity's ceiling
    height: number;
    // true for a cavity walled in all around, false for a hole across a wall (most likely bridged)
    closed: boolean;
    count: number;
    width: number;
    depth: number;
}

interface Ceiling {
    z: number;
    area: number;
    point: Vector3;
    min: Vector3;
    max: Vector3;
}

const DOWNWARD = -0.99;
const MIN_AREA = 1;
const HORIZONTAL_DIRECTIONS = Array.from({ length: 8 }, (_, i) => new Vector3(Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4), 0));
const DOWN = new Vector3(0, 0, -1);
const EPSILON = 1e-3;

const vertexKey = (v: Vector3) => `${Math.round(v.x * 100)},${Math.round(v.y * 100)},${Math.round(v.z * 100)}`;

// faces looking down that are not on the plate, joined into one ceiling where they share vertices
function findCeilings(meshes: Mesh[], minZ: number): Ceiling[] {
    const triangles: { z: number, triangle: Triangle, area: number, keys: string[] }[] = [];
    const normal = new Vector3();
    for (const mesh of meshes) {
        mesh.updateMatrixWorld();
        const position = mesh.geometry.getAttribute('position');
        const index = mesh.geometry.getIndex();
        const count = index ? index.count : position.count;
        for (let i = 0; i < count; i += 3) {
            const triangle = new Triangle();
            [triangle.a, triangle.b, triangle.c].forEach((vertex, k) => {
                vertex.fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld);
            });
            triangle.getNormal(normal);
            const z = triangle.a.z;
            if (normal.z > DOWNWARD || z < minZ || Math.abs(triangle.b.z - z) > EPSILON || Math.abs(triangle.c.z - z) > EPSILON) {
                continue;
            }
            triangles.push({ z, triangle, area: triangle.getArea(), keys: [triangle.a, triangle.b, triangle.c].map(vertexKey) });
        }
    }

    const parent = triangles.map((_, i) => i);
    const find = (i: number): number => {
        while (parent[i] !== i) {
            parent[i] = parent[parent[i]];
            i = parent[i];
        }
        return i;
    };
    const owner = new Map<string, number>();
    triangles.forEach(({ keys }, i) => {
        for (const key of keys) {
            if (owner.has(key)) {
                parent[find(i)] = find(owner.get(key));
            } else {
                owner.set(key, i);
            }
        }
    });

    const groups = new Map<number, Ceiling & { largest: number }>();
    triangles.forEach(({ z, triangle, area }, i) => {
        const root = find(i);
        let ceiling = groups.get(root);
        if (!ceiling) {
            ceiling = { z, area: 0, largest: 0, point: new Vector3(), min: new Vector3(Infinity, Infinity, z), max: new Vector3(-Infinity, -Infinity, z) };
            groups.set(root, ceiling);
        }
        ceiling.area += area;
        for (const vertex of [triangle.a, triangle.b, triangle.c]) {
            ceiling.min.min(vertex);
            ceiling.max.max(vertex);
        }
        if (area > ceiling.largest) {
            ceiling.largest = area;
            triangle.getMidpoint(ceiling.point);
        }
    });
    return [...groups.values()].filter((ceiling) => ceiling.area >= MIN_AREA);
}

// whether a ray from the cavity meets the inside of a wall: a face turned towards it
function hitsWall(raycaster: Raycaster, meshes: Mesh[], origin: Vector3, direction: Vector3, far = Infinity): boolean {
    raycaster.set(origin, direction);
    raycaster.far = far;
    const [hit] = raycaster.intersectObjects(meshes, false);
    if (!hit?.face) {
        return false;
    }
    const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    return normal.dot(direction) < 0;
}

/**
 * Heights worth a stop point: right below the ceiling of a cavity, before the print closes it, so that magnets, nuts or
 * other parts can be put in. A cavity walled in all around is a strong suggestion, a hole across a wall a weak one.
 *
 * @param meshes the models as printed, in world space (z = 0 on the plate)
 * @param layerHeights the top of every printed layer, as in the G-code (raft included)
 * @param zOffset the height of the model's bottom in the G-code (the raft below it)
 */
export function findStopPointSuggestions(meshes: Mesh[], layerHeights: number[], zOffset = 0): StopPointSuggestion[] {
    if (!meshes.length || !layerHeights.length) {
        return [];
    }
    const raycaster = new Raycaster();
    const suggestions = new Map<number, StopPointSuggestion>();
    for (const ceiling of findCeilings(meshes, 0.05)) {
        const below = ceiling.point.clone().setZ(ceiling.z - 0.05);
        if (!hitsWall(raycaster, meshes, below, DOWN, below.z - EPSILON)) {
            continue;
        }
        const walls = HORIZONTAL_DIRECTIONS.map((direction) => hitsWall(raycaster, meshes, below, direction));
        const closed = walls.every(Boolean);
        const across = walls.some((wall, i) => wall && walls[(i + 4) % 8]);
        if (!closed && !across) {
            continue;
        }
        const ceilingZ = ceiling.z + zOffset;
        const height = layerHeights.filter((z) => z <= ceilingZ + EPSILON).pop();
        if (height === undefined || height <= layerHeights[0] || height >= layerHeights[layerHeights.length - 1]) {
            continue;
        }
        const existing = suggestions.get(height);
        if (existing) {
            existing.count++;
            existing.closed = existing.closed || closed;
        } else {
            suggestions.set(height, {
                height,
                closed,
                count: 1,
                width: ceiling.max.x - ceiling.min.x,
                depth: ceiling.max.y - ceiling.min.y,
            });
        }
    }
    return [...suggestions.values()].sort((a, b) => a.height - b.height);
}
