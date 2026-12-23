// vim: ts=2 sw=2 expandtab

const manifest = require('../manifest.json')
const { buildThunderbirdManifest } = require('../scripts/thunderbird-manifest.js')

function suggestedKeys () {
  return Object.values(manifest.commands).map(command => command.suggested_key.default)
}

test('a keyboard shortcut opens the popup', () => {
  // _execute_action is the built-in command that opens the action's popup
  expect(manifest.commands._execute_action.suggested_key.default).toBe('Alt+Shift+T')
  expect(manifest.action.default_popup).toBe('src/popup.html')
})

test('no two commands share a keyboard shortcut', () => {
  const keys = suggestedKeys()
  expect(new Set(keys).size).toBe(keys.length)
})

test('the background script handles every named command', () => {
  // Commands starting with _execute_ are handled by Firefox itself
  const named = Object.keys(manifest.commands).filter(name => !name.startsWith('_execute_'))
  expect(named).toStrictEqual(['Switch to default theme', 'Rotate to next theme', 'Toggle autoswitching'])
})

test('the troubleshooting log is loaded as a background script', () => {
  expect(manifest.background.scripts).toStrictEqual(['src/thematic.js', 'src/troubleshooting.js'])
})

test('the Thunderbird manifest leaves out only the autoswitching shortcut', () => {
  const { commands, ...rest } = buildThunderbirdManifest(manifest)
  const { commands: firefoxCommands, ...firefoxRest } = manifest
  expect(rest).toStrictEqual(firefoxRest)
  const expected = Object.keys(firefoxCommands).filter(name => name !== 'Toggle autoswitching')
  expect(Object.keys(commands)).toStrictEqual(expected)
  expect(firefoxCommands).toHaveProperty('Toggle autoswitching') // original unchanged
})

test('building the Thunderbird manifest fails if the autoswitching shortcut was renamed', () => {
  expect(() => buildThunderbirdManifest({ commands: {} })).toThrow('Toggle autoswitching')
})
