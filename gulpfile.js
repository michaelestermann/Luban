// Babel 8 is ESM-only, so gulp can no longer register it for a gulpfile.babel.js by itself
require('@babel/register').default({
    extensions: ['.js'],
    ignore: [/node_modules/],
});

module.exports = require('./gulp');
