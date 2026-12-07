import { limit255 } from '@jimp/utils';

/**
 * Applies a bwThreshold  to a greyscale image.
 * @param {number} threshold A number auto limited between 0 - 255. value > threshold => 255, else 0
 */
export default {
    bw(image, threshold) {
        if (typeof threshold !== 'number') {
            throw new Error('threshold must be a number');
        }

        const limit = limit255(threshold);
        const { data } = image.bitmap;

        image.scan((x, y, idx) => {
            const value = data[idx] < limit ? 0 : 255;
            data[idx] = value;
            data[idx + 1] = value;
            data[idx + 2] = value;
        });

        return image;
    }
};
