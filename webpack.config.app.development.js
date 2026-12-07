/* eslint no-var: 0 */
/* eslint prefer-arrow-callback: 0 */
const without = require('lodash/without');
const path = require('path');
const webpack = require('webpack');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');
const { WebpackManifestPlugin } = require('webpack-manifest-plugin');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const ESLintPlugin = require('eslint-webpack-plugin');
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
const pkg = require('./package.json');

const { CLIENT_PORT, SERVER_PORT } = pkg.config;

const devServer = {
    hot: true,
    port: CLIENT_PORT,
    static: {
        directory: path.resolve(__dirname, 'output/src/app'),
    },
    proxy: [
        {
            context: ['/api', '/data', '/worker', '/resources'],
            target: `http://localhost:${SERVER_PORT}`,
            changeOrigin: true,
            secure: false
        },
        {
            context: ['/socket.io'],
            target: `ws://localhost:${SERVER_PORT}`,
            ws: true,
            changeOrigin: true,
            secure: false
        }
    ],
    devMiddleware: {
        index: true,
        writeToDisk: true,
    }
};

module.exports = {
    mode: 'development',
    target: 'web',
    // devtool: 'eval',
    stats: {
        children: true
    },
    devtool: 'eval-cheap-source-map',
    context: path.resolve(__dirname, 'src/app'),
    resolve: {
        modules: [
            path.resolve(__dirname, 'packages/*'),
            path.resolve(__dirname, 'src/shared'),
            path.resolve(__dirname, 'src/app'),
            'node_modules',
        ],
        alias: {
            'threads/dist/master/pool-types': path.resolve(__dirname, 'node_modules/threads/dist/master/pool-types.js'),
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
        app: path.resolve(__dirname, 'src/app/index.jsx'),
        // 'Pool.worker': path.resolve(__dirname, 'src/app/lib/manager/Pool.worker.js')
    },
    output: {
        path: path.resolve(__dirname, 'output/src/app'),
        hashFunction: 'xxhash64',
        filename: '[name].[hash].bundle.js',
        publicPath: '',
        globalObject: 'this',
        libraryTarget: 'umd',
    },
    optimization: {
        minimize: false,
        emitOnErrors: false,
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
            fix: false,
            quiet: true,
        }),
        new webpack.ContextReplacementPlugin(
            /moment[/\\]locale$/,
            new RegExp(`^\\./(${without(languages, 'en').join('|')})$`)
        ),
        // Generates a manifest.json file in your root output directory with a mapping of all source file names to their corresponding output file.
        new WebpackManifestPlugin(),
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
                include: [
                    path.resolve(__dirname, 'src/app/lib/manager/'),
                ],
                exclude: /node_modules/,
                loader: 'worker-loader',
                options: {
                    publicPath: '/worker/',
                    filename: '[name].js',
                },
            },
            // TypeScript/TSX
            {
                test: /\.tsx?$/,
                loader: 'ts-loader',
                // exclude: /node_modules/,
                options: {
                    transpileOnly: true,
                },
            },
            // JavaScript/JSX
            {
                test: /\.jsx?$/,
                include: [
                    path.resolve(__dirname, 'packages/*'),
                    path.resolve(__dirname, 'src/app'),
                    path.resolve(__dirname, 'src/shared'),
                ],
                exclude: /node_modules/,
                loader: 'babel-loader',
                options: { cacheDirectory: true },
            },
            // Stylus
            {
                test: /\.styl$/,
                oneOf: [
                    // global styles
                    {
                        include: [
                            path.resolve(__dirname, 'src/app/styles')
                        ],
                        use: [
                            'style-loader',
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
                    },
                    // module
                    {
                        exclude: [
                            path.resolve(__dirname, 'src/app/styles')
                        ],
                        use: [
                            'style-loader',
                            {
                                loader: 'css-loader',
                                options: {
                                    importLoaders: 1, // loaders applied before css loader
                                    modules: {
                                        mode: 'local',
                                        exportLocalsConvention: 'camelCase',
                                        localIdentName: '[path][name]__[local]--[hash:base64:5]',
                                    },
                                    esModule: false,
                                }
                            },
                            stylusLoader,
                        ]
                    },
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
            },
        ]
    },
    // Some libraries import Node modules but don't use them in the browser.
    // Tell Webpack to provide empty mocks for them so importing them works.
    node: {
    },
    devServer: devServer,
};
