const fs = require('fs');
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');
const exclusionList = require(path.join(__dirname, 'node_modules', 'metro-config', 'src', 'defaults', 'exclusionList')).default;

const config = getDefaultConfig(__dirname);
const { transformer, resolver } = config;

config.transformer = {
  ...transformer,
  babelTransformerPath: require.resolve('react-native-svg-transformer'),
};

const escapeForRegex = (value) => value.replace(/[|\\{}()[\]^$+*?.]/g, '\\$&');
const keptRoots = new Set([
  'app',
  'assets',
  'components',
  'constants',
  'hooks',
  'node_modules',
  'services',
  'theme',
  'utils',
]);

const topLevelIgnoredDirs = fs
  .readdirSync(__dirname, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && !keptRoots.has(entry.name))
  .map((entry) => entry.name);

const ignorePaths = topLevelIgnoredDirs.map((relativePath) => {
  const absolutePath = path.join(__dirname, relativePath);
  return new RegExp(`${escapeForRegex(absolutePath)}(?:[/\\\\].*)?$`);
});

config.resolver = {
  ...resolver,
  assetExts: [
    ...resolver.assetExts.filter((ext) => ext !== 'svg'),
    'moc3',
    'model3',
    'physics3',
    'cdi3',
    'exp3',
  ],
  sourceExts: [...resolver.sourceExts, 'svg'],
  alias: {
    'react-native/Libraries/Utilities/LoadingView': require.resolve(
      'react-native/Libraries/Components/ActivityIndicator/ActivityIndicator',
    ),
  },
  blockList: exclusionList(ignorePaths),
  extraNodeModules: {},
};

// three 0.187: its CommonJS build (package "main") calls Node's process.emitWarning, which React Native
// lacks ("process.emitWarning is not a function"). Resolve the bare `three` import to the ES-module build instead.
const THREE_ESM = path.join(__dirname, 'node_modules', 'three', 'build', 'three.module.js');
const prevResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'three') return { type: 'sourceFile', filePath: THREE_ESM };
  // react-native-youtube-iframe's web build needs react-native-web-webview (not installed). The native Theatre never
  // runs on web, so resolve it to an empty module there instead of failing the web bundle.
  if (platform === 'web' && moduleName === 'react-native-web-webview') return { type: 'empty' };
  return prevResolveRequest ? prevResolveRequest(context, moduleName, platform) : context.resolveRequest(context, moduleName, platform);
};

config.server = {
  ...config.server,
  enhanceMiddleware: (middleware) => {
    return (req, res, next) => {
      if (req.url && req.url.includes('.bundle')) {
        res.setHeader('Content-Type', 'application/javascript');
      }
      return middleware(req, res, next);
    };
  },
};

module.exports = config;
