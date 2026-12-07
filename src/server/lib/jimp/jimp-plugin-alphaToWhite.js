/**
 * justify opacity to img, just like put img before white paper
 */
export default {
    alphaToWhite(image) {
        const { data } = image.bitmap;
        image.scan((x, y, idx) => {
            const opacity = 1 - data[idx + 3] / 255;
            for (let i = 0; i < 3; i++) {
                data[idx + i] += (255 - data[idx + i]) * opacity;
            }

            data[idx + 3] = 255;
        });

        return image;
    }
};
