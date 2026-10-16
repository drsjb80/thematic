// ESLint flat config (ESLint 9+). neostandard is the maintained successor
// to the "standard" style this project used with .eslintrc.json.
const neostandard = require('neostandard')

module.exports = neostandard({
  // Extension code runs in the browser with the WebExtension `browser` API;
  // tests run under Jest.
  env: ['browser', 'webextensions', 'jest'],
  // Generated output, not source
  ignores: ['coverage/**', 'playwright-report/**', 'test-results/**', 'web-ext-artifacts/**']
})
