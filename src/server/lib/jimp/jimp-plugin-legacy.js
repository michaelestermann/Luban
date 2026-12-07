// resize, rotate, brightness and contrast as jimp 0.16.2 did them (MIT, Oliver Moran), so laser and CNC images come out as before:
// jimp 1+ rounds resized pixels, rotates without the border pixel, and its brightness multiplies
import Resize from './legacy-resize';

const limit255 = (value) => Math.max(Math.min(value, 255), 0);

function resizeBitmap(bitmap, w, h) {
    w = Math.round(w);
    h = Math.round(h);
    let result;
    new Resize(bitmap.width, bitmap.height, w, h, true, true, (buffer) => {
        result = { data: Buffer.from(buffer), width: w, height: h };
    }).resize(bitmap.data);
    return result;
}

// blits src onto the image with jimp 0.16's integer blending
function blit(image, src, x, y) {
    x = Math.round(x);
    y = Math.round(y);
    const { data, width, height } = image.bitmap;
    const s = src.bitmap;
    for (let sy = 0; sy < s.height; sy++) {
        for (let sx = 0; sx < s.width; sx++) {
            const xOffset = x + sx;
            const yOffset = y + sy;
            if (xOffset >= 0 && yOffset >= 0 && width - xOffset > 0 && height - yOffset > 0) {
                const idx = (s.width * sy + sx) << 2;
                const dstIdx = (width * yOffset + xOffset) << 2;
                const a = s.data[idx + 3];
                for (let c = 0; c < 3; c++) {
                    const dst = data[dstIdx + c];
                    data[dstIdx + c] = ((a * (s.data[idx + c] - dst) - dst + 255) >> 8) + dst;
                }
                data[dstIdx + 3] = limit255(data[dstIdx + 3] + a);
            }
        }
    }
}

function crop(image, x, y, w, h) {
    x = Math.round(x);
    y = Math.round(y);
    w = Math.round(w);
    h = Math.round(h);
    const { data, width } = image.bitmap;
    const out = Buffer.allocUnsafe(w * h * 4);
    for (let row = 0; row < h; row++) {
        const start = (width * (y + row) + x) << 2;
        data.copy(out, row * w * 4, start, start + w * 4);
    }
    image.bitmap = { data: out, width: w, height: h };
}

export default {
    resize(image, { w, h }) {
        image.bitmap = resizeBitmap(image.bitmap, w, h);
        return image;
    },

    // clockwise by deg, the canvas grown to hold the rotated image
    rotate(image, deg) {
        deg %= 360;
        const rad = (deg * Math.PI) / 180;
        const cosine = Math.cos(rad);
        const sine = Math.sin(rad);

        const { width, height } = image.bitmap;
        let w = Math.ceil(Math.abs(width * cosine) + Math.abs(height * sine)) + 1;
        let h = Math.ceil(Math.abs(width * sine) + Math.abs(height * cosine)) + 1;
        if (w % 2 !== 0) {
            w++;
        }
        if (h % 2 !== 0) {
            h++;
        }

        const original = image.clone();
        image.scan((x, y, idx) => {
            image.bitmap.data.writeUInt32BE(image.background >>> 0, idx);
        });
        const max = Math.max(w, h, width, height);
        image.bitmap = resizeBitmap(image.bitmap, max, max);
        blit(image, original, image.bitmap.width / 2 - width / 2, image.bitmap.height / 2 - height / 2);

        const bW = image.bitmap.width;
        const bH = image.bitmap.height;
        const src = image.bitmap.data;
        const dst = Buffer.alloc(src.length);
        for (let y = 1; y <= bH; y++) {
            for (let x = 1; x <= bW; x++) {
                const cx = x - bW / 2;
                const cy = y - bH / 2;
                const sourceX = cosine * cx - sine * cy + bW / 2 + 0.5;
                const sourceY = cosine * cy + sine * cx + bH / 2 + 0.5;
                const dstIdx = (bW * (y - 1) + x - 1) << 2;
                if (sourceX >= 0 && sourceX < bW && sourceY >= 0 && sourceY < bH) {
                    const srcIdx = ((bW * (sourceY | 0) + sourceX) | 0) << 2;
                    dst.writeUInt32BE(src.readUInt32BE(srcIdx), dstIdx);
                } else {
                    dst.writeUInt32BE(image.background >>> 0, dstIdx);
                }
            }
        }
        image.bitmap.data = dst;

        crop(image, bW / 2 - w / 2, bH / 2 - h / 2, w, h);
        return image;
    },

    brightness(image, val) {
        if (typeof val !== 'number' || val < -1 || val > +1) {
            throw new Error('val must be a number between -1 and +1');
        }
        const { data } = image.bitmap;
        image.scan((x, y, idx) => {
            for (let c = 0; c < 3; c++) {
                data[idx + c] = val < 0 ? data[idx + c] * (1 + val) : data[idx + c] + (255 - data[idx + c]) * val;
            }
        });
        return image;
    },

    contrast(image, val) {
        if (typeof val !== 'number' || val < -1 || val > +1) {
            throw new Error('val must be a number between -1 and +1');
        }
        const factor = (val + 1) / (1 - val);
        const adjust = (value) => limit255(Math.floor(factor * (value - 127) + 127));
        const { data } = image.bitmap;
        image.scan((x, y, idx) => {
            for (let c = 0; c < 3; c++) {
                data[idx + c] = adjust(data[idx + c]);
            }
        });
        return image;
    }
};
