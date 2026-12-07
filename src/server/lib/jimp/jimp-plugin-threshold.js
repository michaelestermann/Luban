// copy from https://github.com/oliver-moran/jimp/blob/master/packages/plugin-threshold/src/index.js
import { limit255 } from '@jimp/utils';

/**
 * Applies a minimum color threshold to a greyscale image.  Converts image to greyscale by default
 * @param {Object} options
 *  max: A number auto limited between 0 - 255
 *  replace: (optional) A number auto limited between 0 - 255 (default 255)
 *  autoGreyscale: (optional) A boolean whether to apply greyscale beforehand (default true)
 */
export default {
    threshold(image, { max, replace = 255, autoGreyscale = true }) {
        if (typeof max !== 'number') {
            throw new Error('max must be a number');
        }

        if (typeof replace !== 'number') {
            throw new Error('replace must be a number');
        }

        if (typeof autoGreyscale !== 'boolean') {
            throw new Error('autoGreyscale must be a boolean');
        }

        max = limit255(max);
        replace = limit255(replace);

        if (autoGreyscale) {
            image.greyscale();
        }

        const { data } = image.bitmap;
        image.scan((x, y, idx) => {
            const grey = data[idx] < max ? data[idx] : replace;

            data[idx] = grey;
            data[idx + 1] = grey;
            data[idx + 2] = grey;
        });

        return image;
    }
};
