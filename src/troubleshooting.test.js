// vim: ts=2 sw=2 expandtab

// ---- fake browser ----

let locals = {}
let installed = []
const listeners = {}

function event (name) {
  return {
    addListener: function (f) {
      listeners[name] = listeners[name] || []
      listeners[name].push(f)
    }
  }
}

function pick (memory, keys) {
  const found = {}
  for (const key of keys) {
    if (typeof memory[key] !== 'undefined') {
      found[key] = memory[key]
    }
  }
  return found
}

global.browser = {
  storage: {
    local: {
      get: function (key) {
        if (typeof key === 'undefined') {
          return Promise.resolve({ ...locals })
        }
        return Promise.resolve(pick(locals, Array.isArray(key) ? key : [key]))
      },
      set: function (values) {
        locals = { ...locals, ...values }
        return Promise.resolve()
      },
      remove: function (key) {
        for (const name of Array.isArray(key) ? key : [key]) {
          delete locals[name]
        }
        return Promise.resolve()
      }
    }
  },
  management: {
    getAll: function () { return Promise.resolve(installed) },
    onEnabled: event('management.onEnabled'),
    onDisabled: event('management.onDisabled')
  },
  alarms: { onAlarm: event('alarms.onAlarm') },
  runtime: {
    onConnect: event('runtime.onConnect'),
    onMessage: event('runtime.onMessage'),
    onSuspend: event('runtime.onSuspend')
  },
  commands: { onCommand: event('commands.onCommand') },
  menus: { onClicked: event('menus.onClicked') }
}

const consoleLines = []
console.log = function (line) { consoleLines.push(line) }

const log = require('./troubleshooting.js')

// ---- helpers ----

const mine = { type: 'theme', id: 'mine@example.com', name: 'Mine', enabled: true }
const defaultTheme = { type: 'theme', id: 'default-theme@mozilla.org', name: 'Default', enabled: false }

// The saved lines without their timestamps
function savedMessages () {
  return (locals[log.LOG_KEY] || []).map(line => line.replace(/^\[[^\]]+\] /, ''))
}

function turnOn () {
  locals = { [log.LOG_ENABLED_KEY]: true }
}

beforeEach(async () => {
  // Let anything started at load time (the startup check) finish first
  await new Promise(resolve => setImmediate(resolve))
  locals = {}
  installed = [mine, defaultTheme, { type: 'extension', id: 'ext', name: 'Ext', enabled: true }]
  consoleLines.length = 0
})

// ---- tests ----

test('formatLogLine puts an ISO timestamp before the message', () => {
  expect(log.formatLogLine(new Date('2026-10-21T12:00:00Z'), 'hello')).toBe('[2026-10-21T12:00:00.000Z] hello')
})

test('nothing is saved while the log is off', async () => {
  await log.logEvent('hello')
  await log.checkEnabledTheme('background script started')
  await log.logThemeChange('enabled', mine)
  expect(locals).toStrictEqual({})
})

test('lines are saved with a timestamp while the log is on', async () => {
  turnOn()
  await log.logEvent('hello')
  expect(locals[log.LOG_KEY]).toHaveLength(1)
  expect(locals[log.LOG_KEY][0]).toMatch(/^\[\d{4}-\d\d-\d\dT[\d:.]+Z\] hello$/)
})

test('only the newest 300 lines are kept', async () => {
  turnOn()
  locals[log.LOG_KEY] = Array.from({ length: log.MAX_LOG_LINES }, (_, i) => 'old ' + i)
  await log.logEvent('newest')
  expect(locals[log.LOG_KEY]).toHaveLength(log.MAX_LOG_LINES)
  expect(locals[log.LOG_KEY][0]).toBe('old 1')
  expect(savedMessages().pop()).toBe('newest')
})

test('lines logged at the same time are all saved, in order', async () => {
  turnOn()
  await Promise.all([log.logEvent('one'), log.logEvent('two'), log.logEvent('three')])
  expect(savedMessages()).toStrictEqual(['one', 'two', 'three'])
})

test('checkEnabledTheme records the enabled theme', async () => {
  turnOn()
  await log.checkEnabledTheme('background script started')
  expect(savedMessages()).toStrictEqual(['background script started: enabled theme is Mine (mine@example.com)'])
  expect(locals[log.LAST_THEME_KEY]).toBe('Mine (mine@example.com)')
})

test('checkEnabledTheme flags a change no event reported', async () => {
  turnOn()
  locals[log.LAST_THEME_KEY] = 'Other (other@example.com)'
  await log.checkEnabledTheme('background script started')
  expect(savedMessages()).toStrictEqual([
    'background script started: enabled theme is Mine (mine@example.com) (changed without an event; last seen: Other (other@example.com))'
  ])
})

test('checkEnabledTheme reports none when no theme is enabled', async () => {
  turnOn()
  installed = [{ ...mine, enabled: false }]
  await log.checkEnabledTheme('background script started')
  expect(savedMessages()).toStrictEqual(['background script started: enabled theme is none'])
})

test('a reported theme change is not flagged later', async () => {
  turnOn()
  await log.logThemeChange('enabled', mine)
  await log.checkEnabledTheme('background script started')
  expect(savedMessages()).toStrictEqual([
    'theme enabled: Mine (mine@example.com)',
    'background script started: enabled theme is Mine (mine@example.com)'
  ])
})

test('changes to ordinary extensions are not logged', async () => {
  turnOn()
  await log.logThemeChange('disabled', { type: 'extension', id: 'ext', name: 'Ext' })
  expect(savedMessages()).toStrictEqual([])
})

test('enableLog turns the log on and records a starting point', async () => {
  await log.enableLog()
  expect(locals[log.LOG_ENABLED_KEY]).toBe(true)
  expect(savedMessages()).toStrictEqual([
    'troubleshooting log turned on',
    'starting point: enabled theme is Mine (mine@example.com)'
  ])
})

test('disableLog turns the log off and deletes everything it recorded', async () => {
  turnOn()
  await log.logThemeChange('enabled', mine)
  await log.disableLog()
  expect(locals).toStrictEqual({ [log.LOG_ENABLED_KEY]: false })
})

test('nothing is left behind by an event that arrives just before turning off', async () => {
  turnOn()
  const change = log.logThemeChange('enabled', mine)
  const off = log.disableLog()
  await Promise.all([change, off])
  expect(locals).toStrictEqual({ [log.LOG_ENABLED_KEY]: false })
})

test('clearLog deletes the lines but leaves the log on', async () => {
  turnOn()
  await log.logEvent('hello')
  await log.clearLog()
  expect(locals[log.LOG_KEY]).toBeUndefined()
  expect(locals[log.LOG_ENABLED_KEY]).toBe(true)
  await log.logEvent('after')
  expect(savedMessages()).toStrictEqual(['after'])
})

test('a line logged just before a clear is not brought back', async () => {
  turnOn()
  const line = log.logEvent('before')
  const clear = log.clearLog()
  await Promise.all([line, clear])
  expect(locals[log.LOG_KEY]).toBeUndefined()
})

test('handleLogMessage carries out log requests from the options page', async () => {
  expect(await log.handleLogMessage({ troubleshooting: 'enable' })).toStrictEqual({ response: 'OK' })
  expect(locals[log.LOG_ENABLED_KEY]).toBe(true)
  expect(await log.handleLogMessage({ troubleshooting: 'clear' })).toStrictEqual({ response: 'OK' })
  expect(locals[log.LOG_KEY]).toBeUndefined()
  expect(await log.handleLogMessage({ troubleshooting: 'disable' })).toStrictEqual({ response: 'OK' })
  expect(locals[log.LOG_ENABLED_KEY]).toBe(false)
})

test('handleLogMessage refuses unknown log requests', async () => {
  turnOn()
  expect(await log.handleLogMessage({ troubleshooting: 'constructor' })).toStrictEqual({ response: 'Not OK' })
  expect(await log.handleLogMessage({ troubleshooting: 'delete everything' })).toStrictEqual({ response: 'Not OK' })
  expect(locals).toStrictEqual({ [log.LOG_ENABLED_KEY]: true })
})

test('handleLogMessage logs other messages without answering them', async () => {
  turnOn()
  expect(log.handleLogMessage({ message: 'Start rotation' })).toBeUndefined()
  await log.logEvent('flush') // waits for the queued line
  expect(savedMessages()).toStrictEqual(['message received: Start rotation', 'flush'])
})

test('the popup opening and closing is logged', async () => {
  turnOn()
  let onDisconnect
  log.logConnection({ name: 'popup', onDisconnect: { addListener: (f) => { onDisconnect = f } } })
  await onDisconnect()
  expect(savedMessages()).toStrictEqual(["popup opened (port 'popup')", "popup closed (port 'popup')"])
})

test('alarms are logged with when they were scheduled', async () => {
  turnOn()
  log.logAlarm({ name: 'rotate', scheduledTime: Date.parse('2026-10-21T12:00:00Z') })
  await log.logEvent('flush')
  expect(savedMessages()[0]).toBe("alarm 'rotate' fired (scheduled for 2026-10-21T12:00:00.000Z)")
})

test('the events that wake the background script anyway are all logged', () => {
  expect(Object.keys(listeners).sort()).toStrictEqual([
    'alarms.onAlarm',
    'commands.onCommand',
    'management.onDisabled',
    'management.onEnabled',
    'menus.onClicked',
    'runtime.onConnect',
    'runtime.onMessage',
    'runtime.onSuspend'
  ])
})

test('keyboard commands, Tools menu clicks, and suspending are logged', async () => {
  turnOn()
  await listeners['commands.onCommand'][0]('Rotate to next theme')
  await listeners['menus.onClicked'][0]({ menuItemId: 'thematic-autoswitch' })
  await listeners['runtime.onSuspend'][0]()
  expect(savedMessages()).toStrictEqual([
    'keyboard command: Rotate to next theme',
    'Tools menu clicked: thematic-autoswitch',
    'background script suspending'
  ])
})

test('theme change events are logged', async () => {
  turnOn()
  await listeners['management.onEnabled'][0](mine)
  await listeners['management.onDisabled'][0](defaultTheme)
  expect(savedMessages()).toStrictEqual([
    'theme enabled: Mine (mine@example.com)',
    'theme disabled: Default (default-theme@mozilla.org)'
  ])
})
