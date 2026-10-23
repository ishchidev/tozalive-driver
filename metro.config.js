const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

// Windows: Metro's file watcher crashes on the deeply-nested `local-maven-repo`
// Maven trees bundled inside expo-* native packages (paths blow past the 260-char
// MAX_PATH limit). They're Android build artifacts irrelevant to the JS bundle —
// exclude them from the crawl. (Same fix as the citizen app's metro.config.js.)
const defaultBlockList = config.resolver.blockList;
config.resolver.blockList = [
  /.*[\\/]local-maven-repo[\\/].*/,
  ...(Array.isArray(defaultBlockList)
    ? defaultBlockList
    : defaultBlockList
      ? [defaultBlockList]
      : []),
];

module.exports = withNativeWind(config, { input: './src/global.css' });
