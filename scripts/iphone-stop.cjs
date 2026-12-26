// Loaded into Expo's tool by iphone.mjs. Expo asks its Apple questions on the way to a build or an
// upload, and has no command that asks only those. This stops it right before the build or upload.
const Module = require('node:module')
const { writeFileSync } = require('node:fs')

const load = Module._load
Module._load = function (request, ...rest) {
  const loaded = load.call(this, request, ...rest)
  if (/mutations\/BuildMutation$/.test(request)) {
    loaded.BuildMutation.createIosBuildAsync = async () => {
      console.log('\nThe signing for this app is saved at Expo.')
      process.exit(0)
    }
  }
  if (/mutations\/SubmissionMutation$/.test(request)) {
    loaded.SubmissionMutation.createIosSubmissionAsync = async (_client, { config }) => {
      writeFileSync(process.env.IPHONE_APP_NUMBER, config.ascAppIdentifier)
      console.log("\nThe app exists at Apple, and its upload key is saved at Expo.")
      process.exit(0)
    }
  }
  return loaded
}
