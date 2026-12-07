// the path serializers of opentype.js 0.9, which Luban's text toolpaths were made with:
// opentype.js 2 optimizes the path, flips it vertically and rounds differently by default

function floatToString(v, decimalPlaces) {
    if (Math.round(v) === v) {
        return `${Math.round(v)}`;
    }
    return v.toFixed(decimalPlaces);
}

function packValues(values, decimalPlaces) {
    let s = '';
    values.forEach((v, i) => {
        if (v >= 0 && i > 0) {
            s += ' ';
        }
        s += floatToString(v, decimalPlaces);
    });
    return s;
}

export function toPathData(path, decimalPlaces = 2) {
    let d = '';
    for (const cmd of path.commands) {
        if (cmd.type === 'M') {
            d += `M${packValues([cmd.x, cmd.y], decimalPlaces)}`;
        } else if (cmd.type === 'L') {
            d += `L${packValues([cmd.x, cmd.y], decimalPlaces)}`;
        } else if (cmd.type === 'C') {
            d += `C${packValues([cmd.x1, cmd.y1, cmd.x2, cmd.y2, cmd.x, cmd.y], decimalPlaces)}`;
        } else if (cmd.type === 'Q') {
            d += `Q${packValues([cmd.x1, cmd.y1, cmd.x, cmd.y], decimalPlaces)}`;
        } else if (cmd.type === 'Z') {
            d += 'Z';
        }
    }
    return d;
}

export function toSVG(path, decimalPlaces = 2) {
    let svg = `<path d="${toPathData(path, decimalPlaces)}"`;
    if (path.fill && path.fill !== 'black') {
        svg += ` fill="${path.fill}"`;
    }
    if (path.stroke) {
        svg += ` stroke="${path.stroke}" stroke-width="${path.strokeWidth}"`;
    }
    return `${svg}/>`;
}
