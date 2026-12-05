const appConfig = require("./app.json").expo;
const path = require("node:path");

process.env.DOTENV_CONFIG_PATH ??= path.resolve(__dirname, "../../.env");
require("dotenv/config");

module.exports = ({ config }) => ({
  ...config,
  ...appConfig,
  extra: {
    ...appConfig.extra,
    eas: {
      ...appConfig.extra?.eas,
      projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID || undefined,
    },
  },
});
