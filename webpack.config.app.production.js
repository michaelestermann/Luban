/* eslint no-var: 0 */
/* eslint prefer-arrow-callback: 0 */
const without = require('lodash/without');
// const crypto = require('crypto');
const path = require('path');
const webpack = require('webpack');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');
const { WebpackManifestPlugin } = require('webpack-manifest-plugin');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const ESLintPlugin = require('eslint-webpack-plugin');
const TerserPlugin = require('terser-webpack-plugin');
const nib = require('nib');


const stylusLoader = {
    loader: 'stylus-loader',
    options: {
        stylusOptions: {
            // nib - CSS3 extensions for Stylus, imported so the stylesheets need no '@import "nib"'
            use: [nib()],
            import: [require.resolve('nib/lib/nib/index.styl')]
        }
    }
};
const languages = require('./webpack.config.app-i18n').languages;
// const pkg = require('./package.json');

// Use publicPath for production
// const publicPath = (function calculatePublicPath(payload) {
//     const algorithm = 'sha1';
//     const buf = String(payload);
//     const hash = crypto.createHash(algorithm).update(buf).digest('hex');
//     return `/${hash.substr(0, 8)}/`; // 8 digits
// }(pkg.version));
const publicPath = './';
const timestamp = new Date().getTime();

module.exports = {
    mode: 'production',
    target: 'web',
    cache: true,
    // devtool: 'source-map', // used in pre-production, comment this on production
    context: path.resolve(__dirname, 'src/app'),
    resolve: {
        modules: [
            path.resolve(__dirname, 'packages/*'),
            path.resolve(__dirname, 'src/shared'),
            path.resolve(__dirname, 'src/app'),
            'node_modules'
        ],
        alias: {
            'process/browser': require.resolve('process/browser.js'),
            // src/node_modules has its own three for the server; one copy keeps instanceof working across libraries
            three: path.resolve(__dirname, 'node_modules/three')
        },
        extensions: ['.js', '.json', '.jsx', '.styl', '.ts', '.tsx'],
        fallback: {
            path: require.resolve('path-browserify'),
            fs: false, // the shared parsers only use fs on the server side
            timers: require.resolve('timers-browserify'),
            stream: require.resolve('stream-browserify'),
            util: require.resolve('util/'),
            assert: require.resolve('assert/'),
            process: require.resolve('process/browser')
        }
    },
    entry: {
        app: path.resolve(__dirname, 'src/app/index.jsx')
    },
    output: {
        path: path.resolve(__dirname, 'dist/Luban/src/app'),
        chunkFilename: `[name].[chunkhash].bundle.js?_=${timestamp}`,
        filename: `[name].[chunkhash].bundle.js?_=${timestamp}`,
        publicPath: publicPath,
    },
    optimization: {
        minimize: true,
        minimizer: [new TerserPlugin()],
        // same chunking as the development build: one runtime, node_modules in shared vendor chunks
        splitChunks: {
            chunks: 'all',
            name: false,
            cacheGroups: {
                vendors: {
                    test: /[\\/]node_modules[\\/]/,
                    priority: -10
                }
            },
        }
    },
    plugins: [
        new ESLintPlugin({
            extensions: ['js', 'jsx', 'ts', 'tsx'],
            exclude: ['node_modules'],
            fix: true,
            quiet: true,
        }),
        new webpack.ContextReplacementPlugin(
            /moment[/\\]locale$/,
            new RegExp(`^\\./(${without(languages, 'en').join('|')})$`)
        ),
        // Generates a manifest.json file in your root output directory with a mapping of all source file names to their corresponding output file.
        new WebpackManifestPlugin({
            fileName: 'manifest.json'
        }),
        new MiniCssExtractPlugin({
            filename: '[name].css',
            chunkFilename: '[id].css'
        }),
        new HtmlWebpackPlugin({
            filename: 'index.html',
            template: path.resolve(__dirname, 'src/app/resources/assets/index.html'),
            // keep the html-webpack-plugin 4 output: blocking scripts at the end of <body>
            inject: 'body',
            scriptLoading: 'blocking',
        }),
        new webpack.ProvidePlugin({
            process: 'process/browser'
        })
    ],
    module: {
        rules: [
            // workers
            {
                test: /\.worker\.(js|ts)$/,
                loader: 'worker-loader',
                options: {
                    filename: '[name].js',
                },
            },
            // TypeScript/TSX
            {
                test: /\.tsx?$/,
                use: [
                    {
                        loader: 'babel-loader',
                        options: {
                            presets: [
                                ['@babel/preset-env', { targets: { electron: '45' } }],
                            ],
                        },
                    },
                    {
                        loader: 'ts-loader',
                        options: {
                            transpileOnly: true
                        }
                    },
                ]
            },
            // JavaScript/JSX
            {
                test: /\.jsx?$/,
                exclude: /node_modules/,
                loader: 'babel-loader',
                options: { cacheDirectory: true },
            },
            // global styles
            {
                test: /\.styl$/,
                use: [
                    MiniCssExtractPlugin.loader,
                    {
                        loader: 'css-loader',
                        options: {
                            // css files imported by the global styles are plain css, not stylus
                            importLoaders: 0,
                            modules: {
                                mode: 'global',
                                exportLocalsConvention: 'camelCase',
                            },
                            esModule: false,
                        }
                    },
                    stylusLoader,
                ],
                include: [
                    path.resolve(__dirname, 'src/app/styles'),
                ]
            },
            // Stylus
            {
                test: /\.styl$/,
                use: [
                    // 'style-loader',
                    MiniCssExtractPlugin.loader,
                    {
                        loader: 'css-loader',
                        options: {
                            importLoaders: 1,
                            modules: {
                                mode: 'local',
                                exportLocalsConvention: 'camelCase',
                                localIdentName: '[path][name]__[local]--[hash:base64:5]',
                            },
                            esModule: false,
                        }
                    },
                    stylusLoader,
                ],
                exclude: [
                    path.resolve(__dirname, 'src/app/styles')
                ]
            },
            // CSS files
            {
                test: /\.css$/,
                use: ['style-loader', 'css-loader']
            },
            // image files
            {
                test: /\.(png|jpg|svg)$/,
                type: 'asset',
                parser: {
                    dataUrlCondition: { maxSize: 8192 }
                }
            },
            // font files
            {
                test: /\.(ttf|woff|woff2|eot)(\?v=[0-9]\.[0-9]\.[0-9])?$/,
                type: 'asset/resource'
            }
        ]
    },
    // Some libraries import Node modules but don't use them in the browser.
    // Tell Webpack to provide empty mocks for them so importing them works.
    node: {
    }
};
