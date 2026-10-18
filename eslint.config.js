// ESLint flat config (ESLint 9+). neostandard is the maintained successor
// to the "standard" style this project used with .eslintrc.json.
const { globalIgnores } = require('eslint/config')
const neostandard = require('neostandard')

module.exports = [
  // Skip everything git ignores (coverage, test reports, node_modules, ...)
  // so generated output is never linted.
  globalIgnores(neostandard.resolveIgnoresFromGitignore()),
  // Extension code runs in the browser with the WebExtension `browser` API;
  // tests run under Jest.
  ...neostandard({ env: ['browser', 'webextensions', 'jest'] })
]
