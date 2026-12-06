import test from 'tape';
import { describeJog, jogGcode } from '../src/app/lib/agent/machine-moves';

test('agent machine moves: a jog is relative G-code as Luban\'s jog buttons send it', (t) => {
    t.equal(jogGcode({ x: 10, z: -0.5 }, 1500), 'G91\nG0 X10 Z-0.5 F1500\nG90');
    t.equal(jogGcode({ x: 0 }, 1500), null, 'nothing to move');
    t.equal(describeJog({ x: 10, y: -5, b: 90 }), 'X +10 mm, Y -5 mm, B +90 °');
    t.end();
});
