import test from 'tape';
import { projectSavePath } from '../src/app/lib/agent/project-path';

test('agent project path: home expanded, the mode\'s extension added once, only absolute paths', (t) => {
    t.equal(projectSavePath('~/Documents/star', 'laser', '/Users/me'), '/Users/me/Documents/star.snaplzr');
    t.equal(projectSavePath('/tmp/cube.snap3dp', 'printing', '/Users/me'), '/tmp/cube.snap3dp');
    t.equal(projectSavePath('/tmp/Sign.SNAPCNC', 'cnc', '/Users/me'), '/tmp/Sign.SNAPCNC');
    t.equal(projectSavePath('C:\\\\Users\\\\me\\\\plate', 'cnc', 'C:\\\\Users\\\\me'), 'C:\\\\Users\\\\me\\\\plate.snapcnc');
    t.throws(() => projectSavePath('star', 'laser', '/Users/me'), /absolute path/);
    t.end();
});
