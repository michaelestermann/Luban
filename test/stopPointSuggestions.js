import test from 'tape';
import { BoxGeometry, Mesh, MeshBasicMaterial } from 'three';
import { findStopPointSuggestions } from '../src/app/lib/stop-point-suggestions';

function box(width, depth, height, x, y, z, inverted = false) {
    const geometry = new BoxGeometry(width, depth, height);
    geometry.translate(x, y, z + height / 2);
    if (inverted) {
        // a hollow inside a solid: the faces look into the cavity
        const index = geometry.getIndex();
        for (let i = 0; i < index.count; i += 3) {
            const b = index.getX(i + 1);
            index.setX(i + 1, index.getX(i + 2));
            index.setX(i + 2, b);
        }
    }
    return new Mesh(geometry, new MeshBasicMaterial());
}

const layers = (top) => Array.from({ length: Math.round(top / 0.2) }, (_, i) => Math.round((i + 1) * 2) / 10);

test('stop point suggestions: a closed cavity stops right below its ceiling', (t) => {
    const meshes = [box(20, 20, 20, 0, 0, 0), box(8, 6, 7, 0, 0, 5, true)];
    const [suggestion, ...rest] = findStopPointSuggestions(meshes, layers(20));
    t.equal(rest.length, 0, 'the plain top of the block and the cavity floor are no suggestions');
    t.equal(suggestion.height, 12, 'the last layer below the ceiling at 12 mm');
    t.ok(suggestion.closed);
    t.equal(Math.round(suggestion.width), 8);
    t.equal(Math.round(suggestion.depth), 6);
    t.end();
});

test('stop point suggestions: a hole across a wall is a weak suggestion, an overhang none', (t) => {
    const bridge = [box(25, 10, 2, 0, 0, 0), box(5, 10, 8, -10, 0, 2), box(5, 10, 8, 10, 0, 2), box(25, 10, 3, 0, 0, 10)];
    const [suggestion] = findStopPointSuggestions(bridge, layers(13));
    t.equal(suggestion.height, 10);
    t.notOk(suggestion.closed);

    const overhang = [box(5, 10, 10, 0, 0, 0), box(15, 10, 3, 5, 0, 10)];
    t.deepEqual(findStopPointSuggestions(overhang, layers(13)), []);
    t.end();
});

test('stop point suggestions: the raft below the model moves the heights', (t) => {
    const meshes = [box(20, 20, 20, 0, 0, 0), box(8, 6, 7, 0, 0, 5, true)];
    const raft = 1.2;
    const heights = layers(21.2).filter((z) => z >= 0.6);
    const [suggestion] = findStopPointSuggestions(meshes, heights, raft);
    t.equal(suggestion.height, 13.2);
    t.end();
});
