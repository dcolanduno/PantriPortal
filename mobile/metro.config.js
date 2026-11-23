const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");
const config = getDefaultConfig(__dirname);
// Share the tested GS1 parser and built-in recipes with the maintained website.
config.watchFolders = [path.resolve(__dirname, "../app")];
module.exports = config;
