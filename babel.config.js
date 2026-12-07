// webpack (and babel-loader) handle ES modules themselves; the Electron main process, the tests and gulp need CommonJS
module.exports = (api) => ({
    presets: [
        ['@babel/preset-env', {
            targets: { electron: '45', node: '22' },
            modules: api.caller((caller) => !!caller?.supportsStaticESM) ? false : 'commonjs',
        }],
        // Babel 8 keeps imports that are only used as types; Babel 7 dropped them, which keeps worker modules out of the tests
        ['@babel/preset-typescript', { onlyRemoveTypeImports: false }],
    ],
    plugins: [
        // bind operator: https://github.com/tc39/proposal-bind-operator
        '@babel/plugin-proposal-function-bind',
        // export default from: https://github.com/tc39/proposal-export-default-from
        '@babel/plugin-proposal-export-default-from',
        // do expressions: https://github.com/tc39/proposal-do-expressions
        '@babel/plugin-proposal-do-expressions',
        '@babel/plugin-proposal-throw-expressions',
        ['@babel/plugin-proposal-decorators', { version: 'legacy' }],
        '@babel/plugin-transform-runtime',
    ],
    overrides: [
        // Babel 8 would parse JSX in .ts files too, where <T>(…) is a generic arrow function
        { exclude: /\.ts$/, presets: ['@babel/preset-react'] },
    ],
});
