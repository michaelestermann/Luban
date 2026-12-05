import test from 'tape';
import JSZip from 'jszip';
import ThreeMFLoader from '../src/shared/lib/3MFLoader';

const RELS = '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';

// written without whitespace between tags, as Fusion exports it
const MODEL = '<?xml version="1.0"?><model xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" '
    + 'xmlns:m="http://schemas.microsoft.com/3dmanufacturing/material/2015/02" unit="millimeter" xml:lang="en-US">'
    + '<metadata name="CreationDate">0000-00-00</metadata><resources><m:colorgroup id="2"><m:color color="#CAD1EE"/></m:colorgroup>'
    + '<object id="3" name="body" type="model" pid="2" pindex="0"><mesh><vertices>'
    + '<vertex x="0" y="0" z="0"/><vertex x="10" y="0" z="0"/><vertex x="0" y="10" z="0"/>'
    + '</vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object></resources>'
    + '<build><item objectid="3"/></build></model>';

const load3mf = async (model) => {
    const zip = new JSZip();
    zip.file('_rels/.rels', RELS);
    zip.file('3D/3dmodel.model', model);
    const buffer = await zip.generateAsync({ type: 'arraybuffer' });
    return new Promise((resolve, reject) => new ThreeMFLoader().loadFromBuffer(buffer, resolve, reject));
};

test('3MFLoader: loads a model written without whitespace between namespaced tags', async (t) => {
    try {
        const group = await load3mf(MODEL);
        let vertices = 0;
        group.traverse((child) => {
            if (child.isMesh) {
                vertices += child.geometry.getAttribute('position').count;
            }
        });
        t.equal(vertices, 3, 'one triangle');
    } catch (e) {
        t.fail(`load failed: ${e && e.message}`);
    }
    t.end();
});
