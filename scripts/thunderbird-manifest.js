// vim: ts=2 sw=2 expandtab

// Prints manifest.json with the parts Thunderbird doesn't support left out.
// The shortcuts page lists every command in the manifest, and an add-on can't
// remove one while running, so Thunderbird needs its own manifest.

const AUTOSWITCH_COMMAND = 'Toggle autoswitching'

/**
 * @param {Object} manifest - The parsed manifest.json, which is not changed
 * @returns {Object} A copy for Thunderbird
 */
function buildThunderbirdManifest (manifest) {
  if (!(AUTOSWITCH_COMMAND in manifest.commands)) {
    throw new Error(`manifest.json has no "${AUTOSWITCH_COMMAND}" command to leave out`)
  }
  const commands = { ...manifest.commands }
  delete commands[AUTOSWITCH_COMMAND]
  return { ...manifest, commands }
}

if (require.main === module) {
  const manifest = require('../manifest.json')
  console.log(JSON.stringify(buildThunderbirdManifest(manifest), null, 2))
}

module.exports = { buildThunderbirdManifest }
