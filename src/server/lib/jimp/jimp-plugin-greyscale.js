// fix greyscale

const EPS = 1e-6;

const getGrey = (algorithm, R, G, B) => {
    let grey;
    if (algorithm === 'Luster') {
        grey = (Math.max(R, G, B) + Math.min(R, G, B)) * 0.5;
    } else if (algorithm === 'Luminance') {
        grey = 0.3 * R + 0.59 * G + 0.11 * B;
    } else {
        grey = 0.2126 * R + 0.7152 * G + 0.0722 * B;
    }
    return parseInt(grey + EPS, 10);
};

export default {
    greyscale(image, algorithm) {
        const { data } = image.bitmap;
        image.scan((x, y, idx) => {
            const grey = getGrey(algorithm, data[idx], data[idx + 1], data[idx + 2]);
            data[idx] = grey;
            data[idx + 1] = grey;
            data[idx + 2] = grey;
        });
        return image;
    }
};
