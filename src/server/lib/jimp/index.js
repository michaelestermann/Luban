import { createJimp } from '@jimp/core';
import { defaultFormats, defaultPlugins } from 'jimp';
import JPEG from 'jpeg-js';

import greyscale from './jimp-plugin-greyscale';
import halftone from './jimp-plugin-halftone';
import threshold from './jimp-plugin-threshold';
import alphaToWhite from './jimp-plugin-alphaToWhite';
import bw from './jimp-plugin-bw';
import legacy from './jimp-plugin-legacy';

// jpeg-js as in jimp 0.16, whose pixels Luban's images were made with, with room for large photos;
// hasAlpha: the image is blended onto its background below, as jimp 0.16 did it
const jpeg = () => ({
    mime: 'image/jpeg',
    hasAlpha: true,
    encode: (bitmap, { quality = 100 } = {}) => JPEG.encode(bitmap, quality).data,
    decode: (data) => JPEG.decode(data, { maxMemoryUsageInMB: 6144, maxResolutionInMP: 600 })
});

// add jimp plugins here, write processor outside is not recommended
const Jimp = createJimp({
    plugins: [...defaultPlugins, legacy, greyscale, halftone, threshold, alphaToWhite, bw],
    formats: [...defaultFormats.filter((format) => format().mime !== 'image/jpeg'), jpeg]
});

const limit255 = (value) => Math.max(Math.min(value, 255), 0);

// jimp 0.16's source-over blend onto the background, done to the image itself before it's written without alpha
function blendOntoBackground(image) {
    const { data } = image.bitmap;
    const background = Buffer.alloc(4);
    background.writeUInt32BE(image.background >>> 0, 0);
    const dst = [...background].map((v) => v / 255);
    for (let idx = 0; idx < data.length; idx += 4) {
        const a = data[idx + 3] / 255;
        const alpha = dst[3] + a - dst[3] * a;
        for (let c = 0; c < 3; c++) {
            data[idx + c] = limit255(((data[idx + c] / 255) * a + dst[c] * dst[3] * (1 - a)) / alpha * 255);
        }
        data[idx + 3] = limit255(alpha * 255);
    }
}

const getBuffer = Jimp.prototype.getBuffer;
Jimp.prototype.getBuffer = function getBufferAsBefore(mime, options) {
    if (mime === 'image/jpeg') {
        blendOntoBackground(this);
    }
    return getBuffer.call(this, mime, options);
};

export default Jimp;
