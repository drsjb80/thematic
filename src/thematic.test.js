// vim: ts=2 sw=2 expandtab
/* global describe, test, expect, beforeEach, afterEach, browser */

const logMessages = []
console.log = function (f) { logMessages.push(f) }

let menus = []
let locals = {
  userThemes: [{ type: 'theme', id: 'usertheme@usertheme.org', name: 'user', description: 'A user theme.' }
  ]
}
let syncs = {
  minutes: 15
}
let enabled = []

const clearCalledWith = []
const createCalledWith = []
const menuUpdates = []
const syncSetCalls = []
// Alarms that currently exist, by name, as alarms.get would report them
let alarmsByName = {}

function getMem (key, memory) {
  if (typeof key === 'undefined') {
    return Promise.resolve(memory)
  }

  // Like the real API, an array of keys returns just the keys that exist
  if (Array.isArray(key)) {
    const found = {}
    for (const name of key) {
      if (typeof memory[name] !== 'undefined') {
        found[name] = memory[name]
      }
    }
    return Promise.resolve(found)
  }

  if (typeof memory[key] === 'undefined') {
    return Promise.resolve({})
  }

  return Promise.resolve({ [key]: memory[key] })
}

global.browser = {
  alarms: {
    clear: function (f) {
      clearCalledWith.push(f)
      delete alarmsByName[f]
    },
    create: function (f, t) {
      createCalledWith.push([f, t])
      alarmsByName[f] = { name: f, ...t }
    },
    get: function (name) {
      return Promise.resolve(alarmsByName[name])
    },
    onAlarm: {
      onAlarmAddListenerCalledWith: [],
      addListener: function (f) {
        this.onAlarmAddListenerCalledWith.push(f)
        return undefined
      }
    }
  },
  i18n: {
    getMessage: function (name) { return 'msg:' + name }
  },
  storage: {
    onChanged: {
      addListener: function (f) { return undefined }
    },
    sync: {
      get: function (f) {
        return getMem(f, syncs)
      },
      set: function (f) {
        syncSetCalls.push(f)
        syncs = { ...syncs, ...f }
        return Promise.resolve()
      }
    },
    local: {
      get: function (f) {
        return getMem(f, locals)
      },
      set: function (f) {
        locals = { ...locals, ...f }
        return Promise.resolve()
      }
    }
  },
  runtime: {
    onMessage: {
      addListener: function (f) { return undefined }
    },
    onConnect: {
      addListener: function (f) { return undefined }
    },
    getBrowserInfo: function () {
      return Promise.resolve({ name: 'Firefox' })
    }
  },
  commands: {
    onCommand: {
      addListener: function (f) { return undefined }
    }
  },
  management: {
    getAll: function (f) {
      const builtins = [
        { type: 'theme', id: 'default-theme@mozilla.org', name: 'Default', description: 'A theme with the operating system color scheme.' },
        { type: 'theme', id: 'firefox-compact-dark@mozilla.org', name: 'Dark', description: 'A theme with a dark color scheme.' },
        { type: 'theme', id: 'firefox-compact-light@mozilla.org', name: 'Light', description: 'A theme with a light color scheme.' },
        { type: 'theme', id: 'firefox-alpenglow@mozilla.org', name: 'Firefox Alpenglow', description: 'Use a colorful appearance for buttons, menus, and windows.' },
        { type: 'extension', id: 'drsjb80@gmail.com', name: 'Thematic', description: 'Quickly switch between your themes or back to the default.' },
        { type: 'extension', id: 'yahoo@search.mozilla.org', name: 'Yahoo!', description: 'Yahoo' },
        { type: 'extension', id: 'startpage@search.mozilla.org', name: 'Startpage', description: 'Startpage' },
        { type: 'extension', id: 'duckduckgo@search.mozilla.org', name: 'DuckDuckGo', description: 'Search DuckDuckGo' },
        { type: 'extension', id: 'wikipedia@search.mozilla.org', name: 'Wikipedia (en)', description: 'Wikipedia, the Free Encyclopedia' }
      ]
      return Promise.resolve(builtins)
    },
    setEnabled: function (variable, value) {
      enabled.push([variable, value])
    },
    onInstalled: { addListener: function (f) { return undefined } },
    onUninstalled: { addListener: function (f) { return undefined } }
  },
  menus: {
    create: function (item) { menus.push(item) },
    update: function (id, props) { menuUpdates.push([id, props]); return Promise.resolve() },
    removeAll: function (f) { menus = []; return Promise.resolve() },
    onClicked: { addListener: function (f) { return undefined } }
  }
}

const thematic = require('./thematic.js')

beforeEach(() => {
  logMessages.length = 0
  menus.length = 0
  locals = {
    userThemes: [{ type: 'theme', id: 'usertheme@usertheme.org', name: 'user', description: 'A user theme.' }]
  }
  syncs = { minutes: 15 }
  enabled.length = 0
  clearCalledWith.length = 0
  createCalledWith.length = 0
  menuUpdates.length = 0
  syncSetCalls.length = 0
  alarmsByName = {}
})

const aBunchOfThemes = [
  { name: 'Theme one', id: 'one' },
  { name: 'Theme two', id: 'two' },
  { name: 'Theme three', id: 'three' },
  { name: 'Theme four', id: 'four' }
]

test('isBuiltInTheme', () => {
  // Test mozilla.org suffix detection
  expect(thematic.isBuiltInTheme({ id: 'default-theme@mozilla.org', name: 'Default' })).toBe(true)
  expect(thematic.isBuiltInTheme({ id: 'firefox-compact-dark@mozilla.org', name: 'Light' })).toBe(true)
  expect(thematic.isBuiltInTheme({ id: 'thunderbird-compact-dark@mozilla.org', name: 'Dark' })).toBe(true)

  // Test legacy ID detection
  expect(thematic.isBuiltInTheme({ id: '{972ce4c6-7e08-4474-a285-3208198ce6fd}', name: 'Classic' })).toBe(true)

  // Test name pattern detection (for new system themes)
  expect(thematic.isBuiltInTheme({ id: 'system-theme-auto@mozilla.org', name: 'System theme — auto' })).toBe(true)
  expect(thematic.isBuiltInTheme({ id: 'custom-id', name: 'System Theme' })).toBe(true)
  expect(thematic.isBuiltInTheme({ id: 'custom-id', name: 'Automatic' })).toBe(true)
  expect(thematic.isBuiltInTheme({ id: 'custom-id', name: 'Light Theme' })).toBe(true)

  // Test non-built-in themes
  expect(thematic.isBuiltInTheme({ id: 'custom-theme@example.com', name: 'My Theme' })).toBe(false)
  expect(thematic.isBuiltInTheme({ id: 'my-theme', name: 'Cool Stuff' })).toBe(false)

  // Test that blank name doesn't cause issues
  expect(thematic.isBuiltInTheme({ id: 'custom-id', name: '' })).toBe(false)
  expect(thematic.isBuiltInTheme({ id: 'custom-id', name: null })).toBe(false)
})

test('isDefaultTheme', () => {
  expect(thematic.isDefaultTheme({ id: 'foo' })).toBe(false)
  expect(thematic.isDefaultTheme({ id: 'default-theme@mozilla.org' })).toBe(true)
})

test('chooseNext', async () => {
  let items = { userThemes: [1, 2] }
  syncs.random = false
  expect(await thematic.chooseNext(0, items)).toBe(1)
  expect(await thematic.chooseNext(1, items)).toBe(0)
  syncs.random = true
  expect(await thematic.chooseNext(0, items)).toBe(1)
  expect(await thematic.chooseNext(1, items)).toBe(0)

  items = { userThemes: [1, 2, 3] }
  syncs.random = false
  expect(await thematic.chooseNext(0, items)).toBe(1)
  expect(await thematic.chooseNext(1, items)).toBe(2)
  expect(await thematic.chooseNext(2, items)).toBe(0)

  syncs.random = true
  expect(await thematic.chooseNext(0, items)).not.toBe(0)
})

test('getCurrentId', () => {
  expect(thematic.getCurrentId({ currentId: 'foo' }, [], {})).toBe('foo')

  expect(thematic.getCurrentId({}, [{ id: 'foo' }], {})).toBe('foo')
  expect(logMessages.pop()).toBe('Setting currentId to first user theme')

  expect(thematic.getCurrentId({}, [], { id: 'foo' })).toBe('foo')
  expect(logMessages.pop()).toBe('Setting currentId to default theme')
})

test('getDefaultTheme', () => {
  let theme = { name: 'Default', id: 'foo' }
  expect(thematic.getDefaultTheme([theme])).toBe(theme)

  theme = { name: 'foo', id: 'default-theme@mozilla.org' }
  expect(thematic.getDefaultTheme([theme])).toBe(theme)

  theme = { name: 'foo', id: 'foo' }
  expect(thematic.getDefaultTheme([theme])).toBeUndefined()
  expect(logMessages.pop()).toBe('No default theme found!')
})

test('buildToolsMenuItem', () => {
  const expected = [{ id: 'one', type: 'normal', title: 'Theme one', contexts: ['tools_menu'] }]
  menus = []
  thematic.buildToolsMenuItem(aBunchOfThemes[0])
  expect(menus).toStrictEqual(expected)
})

test('buildThemes', async () => {
  const expected = {
    currentId: 'default-theme@mozilla.org',
    defaultTheme: {
      type: 'theme',
      id: 'default-theme@mozilla.org',
      name: 'Default',
      description: 'A theme with the operating system color scheme.'
    },
    defaultThemes: [
      {
        type: 'theme',
        id: 'default-theme@mozilla.org',
        name: 'Default',
        description: 'A theme with the operating system color scheme.'
      },
      {
        type: 'theme',
        id: 'firefox-compact-dark@mozilla.org',
        name: 'Dark',
        description: 'A theme with a dark color scheme.'
      },
      {
        type: 'theme',
        id: 'firefox-compact-light@mozilla.org',
        name: 'Light',
        description: 'A theme with a light color scheme.'
      },
      {
        type: 'theme',
        id: 'firefox-alpenglow@mozilla.org',
        name: 'Firefox Alpenglow',
        description: 'Use a colorful appearance for buttons, menus, and windows.'
      }
    ],
    userThemes: []
  }

  await thematic.buildThemes()
  expect(locals).toStrictEqual(expected)
})

test('buildThemes filters out themes with blank names', async () => {
  // Mock management.getAll to return a theme with a blank name
  browser.management.getAll = function () {
    return Promise.resolve([
      {
        type: 'theme',
        id: 'default-theme@mozilla.org',
        name: 'Default',
        description: 'A theme with the operating system color scheme.'
      },
      {
        type: 'theme',
        id: 'malformed-theme@mozilla.org',
        name: '', // Blank name should be filtered out
        description: 'A malformed theme'
      },
      {
        type: 'theme',
        id: 'my-user-theme',
        name: 'My Theme',
        description: 'A user-installed theme'
      }
    ])
  }

  // Reset locals for this test
  locals = {}

  await thematic.buildThemes()

  // Verify the blank-named theme is not in either defaultThemes or userThemes
  expect(locals.defaultThemes).toContainEqual({
    type: 'theme',
    id: 'default-theme@mozilla.org',
    name: 'Default',
    description: 'A theme with the operating system color scheme.'
  })

  expect(locals.userThemes).toContainEqual({
    type: 'theme',
    id: 'my-user-theme',
    name: 'My Theme',
    description: 'A user-installed theme'
  })

  expect(locals.currentId).toBe('my-user-theme')

  // Verify the malformed theme with blank name was filtered out
  const allThemesReturned = [...locals.defaultThemes, ...locals.userThemes]
  expect(allThemesReturned.find(t => t.id === 'malformed-theme@mozilla.org')).toBeUndefined()
})

test('startRotation', async () => {
  syncs.auto = false
  syncs.minutes = 15
  await thematic.startRotation()
  expect(syncs.auto).toBe(true)
  expect(createCalledWith.length).toBe(1)
  expect(createCalledWith.pop()[0]).toBe('rotate')
})

test('stopRotation', async () => {
  await thematic.stopRotation()
  expect(syncs.auto).toBe(false)
  expect(clearCalledWith.length).toBe(1)
  expect(clearCalledWith.pop()).toBe('rotate')
})

test('rotate', async () => {
  locals = { userThemes: [] }
  await thematic.rotate()
  expect(logMessages.pop()).toBe('No user themes found!')

  locals = {
    userThemes: [
      {
        type: 'theme',
        id: 'usertheme@usertheme.org',
        name: 'user',
        description: 'A user theme.'
      }
    ]
  }
  await thematic.rotate()
  expect(logMessages.pop()).toBe('No current theme Id found!')
  expect(logMessages.length).toBe(0)

  locals = {
    userThemes: [
      {
        type: 'theme',
        id: 'usertheme@usertheme.org',
        name: 'user',
        description: 'A user theme.'
      }
    ],
    currentId: 'Missing'
  }
  enabled = []
  await thematic.rotate()
  expect(logMessages.pop()).toBe('To: usertheme@usertheme.org')
  expect(logMessages.pop()).toBe('User theme index not found')
  expect(logMessages.pop()).toBe('From: Missing')
  expect(logMessages.length).toBe(0)
  expect(locals.currentId).toBe('usertheme@usertheme.org')
  expect(enabled).toStrictEqual([['usertheme@usertheme.org', true]])

  locals = {
    userThemes: [
      {
        type: 'theme',
        id: 'usertheme@usertheme.org',
        name: 'user',
        description: 'A user theme.'
      }
    ],
    currentId: 'usertheme@usertheme.org'
  }
  enabled = []
  await thematic.rotate()
  expect(logMessages.pop()).toBe('To: usertheme@usertheme.org')
  expect(logMessages.pop()).toBe('From: usertheme@usertheme.org')
  expect(logMessages.length).toBe(0)
  expect(enabled).toStrictEqual([['usertheme@usertheme.org', true]])
})

let response = ''
function receiveResponse (m) { response = m }

test('handleMessage', () => {
  thematic.handleMessage({ message: 'Start rotation' }, {}, receiveResponse)
  expect(response).toStrictEqual({ response: 'OK' })
  thematic.handleMessage({ message: 'Stop rotation' }, {}, receiveResponse)
  expect(response).toStrictEqual({ response: 'OK' })
  thematic.handleMessage({ message: 'Bad message' }, {}, receiveResponse)
  expect(response).toStrictEqual({ response: 'Not OK' })
})

test('bad command', async () => {
  await thematic.commands('bad command')
  expect(logMessages.pop()).toBe('bad command not recognized')
  expect(logMessages.length).toBe(0)
})

test('rotate to next command', async () => {
  locals = {
    userThemes: [
      { id: 'theme1', name: 'Theme 1' },
      { id: 'theme2', name: 'Theme 2' }
    ],
    currentId: 'theme1'
  }
  enabled = []
  await thematic.commands('Rotate to next theme')
  expect(locals.currentId).toBe('theme2')
  expect(enabled).toStrictEqual([['theme2', true]])
})

test('switch to default command with no locals', async () => {
  locals = []
  await thematic.commands('Switch to default theme')
  const errorMsg = logMessages.pop()
  expect(errorMsg).toMatch(/Cannot read propert(y|ies).*of undefined/)
  expect(logMessages.length).toBe(0)
})

test('switch to default command with no defaultTheme', async () => {
  locals = {}
  await thematic.commands('Switch to default theme')
  const errorMsg = logMessages.pop()
  expect(errorMsg).toMatch(/Cannot read propert(y|ies).*of undefined/)
  expect(logMessages.length).toBe(0)
})

test('switch to default command good', async () => {
  locals = {
    defaultTheme: {
      id: 'foo'
    }
  }
  syncs = { auto: true }
  enabled = []
  clearCalledWith.length = 0
  await thematic.commands('Switch to default theme')
  expect(logMessages.length).toBe(0)
  expect(enabled).toStrictEqual([['foo', true]])
  expect(syncs.auto).toBe(false)
  expect(clearCalledWith.length).toBe(1)
  expect(clearCalledWith[0]).toBe('rotate')
})

test('isMozillaTheme', () => {
  expect(thematic.isMozillaTheme({ id: 'default-theme@mozilla.org' })).toBe(true)
  expect(thematic.isMozillaTheme({ id: 'firefox-compact-dark@mozilla.org' })).toBe(true)
  expect(thematic.isMozillaTheme({ id: 'thunderbird-compact-dark@mozilla.org' })).toBe(true)
  expect(thematic.isMozillaTheme({ id: 'custom-theme@example.com' })).toBe(false)
  expect(thematic.isMozillaTheme({ id: 'my-theme' })).toBe(false)
})

test('buildToolsMenu on Firefox', async () => {
  const themes = {
    userThemes: [
      { id: 'user1@user.com', name: 'User Theme 1' }
    ],
    defaultThemes: [
      { id: 'default-theme@mozilla.org', name: 'Default' }
    ]
  }
  menus = []
  await thematic.buildToolsMenu(themes)
  expect(menus.length).toBe(5)
  expect(menus[0]).toStrictEqual({ id: 'user1@user.com', type: 'normal', title: 'User Theme 1', contexts: ['tools_menu'] })
  expect(menus[1]).toStrictEqual({ type: 'separator', contexts: ['tools_menu'] })
  expect(menus[2]).toStrictEqual({ id: 'default-theme@mozilla.org', type: 'normal', title: 'Default', contexts: ['tools_menu'] })
  expect(menus[3]).toStrictEqual({ type: 'separator', contexts: ['tools_menu'] })
  expect(menus[4]).toStrictEqual({ id: 'thematic-autoswitch', type: 'checkbox', title: 'msg:autoswitchlabel', checked: false, contexts: ['tools_menu'] })
})

test('buildToolsMenu on Firefox with no user themes', async () => {
  const themes = {
    userThemes: [],
    defaultThemes: [
      { id: 'default-theme@mozilla.org', name: 'Default' }
    ]
  }
  menus = []
  await thematic.buildToolsMenu(themes)
  expect(menus.length).toBe(3)
  expect(menus[0]).toStrictEqual({ id: 'default-theme@mozilla.org', type: 'normal', title: 'Default', contexts: ['tools_menu'] })
  expect(menus[2]).toStrictEqual({ id: 'thematic-autoswitch', type: 'checkbox', title: 'msg:autoswitchlabel', checked: false, contexts: ['tools_menu'] })
})

test('buildToolsMenu on Thunderbird lists the themes without the autoswitching checkbox', async () => {
  browser.runtime.getBrowserInfo = function () {
    return Promise.resolve({ name: 'Thunderbird' })
  }
  const themes = {
    userThemes: [{ id: 'user1@user.com', name: 'User Theme 1' }],
    defaultThemes: [{ id: 'default-theme@mozilla.org', name: 'Default' }]
  }
  menus = []
  await thematic.buildToolsMenu(themes)
  expect(menus).toStrictEqual([
    { id: 'user1@user.com', type: 'normal', title: 'User Theme 1', contexts: ['tools_menu'] },
    { type: 'separator', contexts: ['tools_menu'] },
    { id: 'default-theme@mozilla.org', type: 'normal', title: 'Default', contexts: ['tools_menu'] }
  ])
  browser.runtime.getBrowserInfo = function () {
    return Promise.resolve({ name: 'Firefox' })
  }
})

test('startRotation on Thunderbird', async () => {
  browser.runtime.getBrowserInfo = function () {
    return Promise.resolve({ name: 'Thunderbird' })
  }
  syncs = { auto: false }
  createCalledWith.length = 0
  await thematic.startRotation()
  expect(syncs.auto).toBe(false)
  expect(createCalledWith.length).toBe(0)
  browser.runtime.getBrowserInfo = function () {
    return Promise.resolve({ name: 'Firefox' })
  }
})

test('stopRotation on Thunderbird', async () => {
  browser.runtime.getBrowserInfo = function () {
    return Promise.resolve({ name: 'Thunderbird' })
  }
  syncs = { auto: true }
  clearCalledWith.length = 0
  await thematic.stopRotation()
  expect(syncs.auto).toBe(true)
  expect(clearCalledWith.length).toBe(0)
  browser.runtime.getBrowserInfo = function () {
    return Promise.resolve({ name: 'Firefox' })
  }
})

test('toggle autoswitching command when auto is true', async () => {
  syncs = { auto: true, minutes: 30 }
  clearCalledWith.length = 0
  await thematic.commands('Toggle autoswitching')
  expect(syncs.auto).toBe(false)
  expect(logMessages.length).toBe(0)
  expect(clearCalledWith.length).toBe(1)
  expect(clearCalledWith[0]).toBe('rotate')
})

test('toggle autoswitching command when auto is false', async () => {
  syncs = { auto: false, minutes: 30 }
  locals.currentId = 'usertheme@usertheme.org'
  createCalledWith.length = 0
  await thematic.commands('Toggle autoswitching')
  expect(syncs.auto).toBe(true)
  expect(createCalledWith.length).toBe(1)
  expect(createCalledWith[0][0]).toBe('rotate')
})

test('rotate when no user themes does nothing', async () => {
  locals = {
    userThemes: []
  }
  enabled = []
  await thematic.rotate()
  expect(enabled.length).toBe(0)
})

test('handleMessage with Start rotation', () => {
  let response = {}
  const sendResponse = (r) => { response = r }
  thematic.handleMessage({ message: 'Start rotation' }, {}, sendResponse)
  expect(response).toStrictEqual({ response: 'OK' })
})

test('handleMessage with Stop rotation', () => {
  let response = {}
  const sendResponse = (r) => { response = r }
  thematic.handleMessage({ message: 'Stop rotation' }, {}, sendResponse)
  expect(response).toStrictEqual({ response: 'OK' })
})

test('handleMessage leaves troubleshooting log requests to troubleshooting.js', () => {
  let response
  const result = thematic.handleMessage({ troubleshooting: 'clear' }, {}, (r) => { response = r })
  expect(result).toBeUndefined()
  expect(response).toBeUndefined()
  expect(logMessages.length).toBe(0)
})

test('handleMessage with unknown message', () => {
  let response = {}
  const sendResponse = (r) => { response = r }
  thematic.handleMessage({ message: 'Unknown' }, {}, sendResponse)
  expect(response).toStrictEqual({ response: 'Not OK' })
})

test('chooseNext cycles through all themes', async () => {
  const items = { userThemes: [1, 2, 3] }
  syncs = { random: false }
  expect(await thematic.chooseNext(0, items)).toBe(1)
  expect(await thematic.chooseNext(1, items)).toBe(2)
  expect(await thematic.chooseNext(2, items)).toBe(0)
})

test('chooseNext with single theme wraps around', async () => {
  const items = { userThemes: [{ id: 'only-theme' }] }
  syncs = { random: false }
  expect(await thematic.chooseNext(0, items)).toBe(0)
})

test('switch to default command sets currentId and calls stopRotation', async () => {
  locals = {
    defaultTheme: { id: 'default-theme@mozilla.org' }
  }
  syncs = { auto: true }
  enabled = []
  clearCalledWith.length = 0
  await thematic.commands('Switch to default theme')
  expect(locals.currentId).toBe('default-theme@mozilla.org')
  expect(syncs.auto).toBe(false)
  expect(clearCalledWith.length).toBe(1)
  expect(clearCalledWith[0]).toBe('rotate')
})

test('getDefaultTheme returns undefined when no default found', () => {
  const themes = [
    { id: 'custom1@example.com', name: 'Custom 1' },
    { id: 'custom2@example.com', name: 'Custom 2' }
  ]
  const result = thematic.getDefaultTheme(themes)
  expect(result).toBeUndefined()
  expect(logMessages[logMessages.length - 1]).toBe('No default theme found!')
})

test('chooseNext in random mode with one theme returns instead of looping forever', async () => {
  syncs = { random: true }
  expect(await thematic.chooseNext(0, { userThemes: [{ id: 'only-theme' }] })).toBe(0)
})

test('chooseNext in random mode with an unknown current index picks a valid theme', async () => {
  syncs = { random: true }
  const next = await thematic.chooseNext(-1, { userThemes: [1, 2, 3] })
  expect(next).toBeGreaterThanOrEqual(0)
  expect(next).toBeLessThan(3)
})

test('rotate never disables a theme, so there is no gap showing the default theme', async () => {
  locals = {
    userThemes: [{ id: 'theme1', name: 'Theme 1' }, { id: 'theme2', name: 'Theme 2' }],
    currentId: 'theme1'
  }
  syncs = { random: false }
  enabled = []
  await thematic.rotate()
  expect(enabled.some(([, value]) => value === false)).toBe(false)
  expect(enabled).toStrictEqual([['theme2', true]])
})

test('overlapping rotations run one after another', async () => {
  // Simulates several alarms firing at once when the machine wakes from sleep
  locals = {
    userThemes: [
      { id: 'theme1', name: 'Theme 1' },
      { id: 'theme2', name: 'Theme 2' },
      { id: 'theme3', name: 'Theme 3' }
    ],
    currentId: 'theme1'
  }
  syncs = { random: false }
  enabled = []
  await Promise.all([thematic.rotate(), thematic.rotate()])
  expect(enabled).toStrictEqual([['theme2', true], ['theme3', true]])
  expect(locals.currentId).toBe('theme3')
})

test('a failed rotation does not block later rotations', async () => {
  locals = {
    userThemes: [{ id: 'theme1', name: 'Theme 1' }, { id: 'theme2', name: 'Theme 2' }],
    currentId: 'theme1'
  }
  syncs = { random: false }
  enabled = []
  const realSetEnabled = browser.management.setEnabled
  browser.management.setEnabled = function () { return Promise.reject(new Error('boom')) }
  await expect(thematic.rotate()).rejects.toThrow('boom')
  browser.management.setEnabled = realSetEnabled

  await thematic.rotate()
  expect(enabled).toStrictEqual([['theme1', true]])
})

test('buildThemes does not overwrite a currentId saved after it was read', async () => {
  // Storage already holds a newer currentId, but buildThemes reads a stale one
  locals = { currentId: 'newer' }
  const realGet = browser.storage.local.get
  browser.storage.local.get = function (key) {
    if (key === 'currentId') {
      return Promise.resolve({ currentId: 'stale' })
    }
    return realGet(key)
  }
  await thematic.buildThemes()
  browser.storage.local.get = realGet
  expect(locals.currentId).toBe('newer')
})

function makePort (name) {
  const port = { name, disconnectListeners: [] }
  port.onDisconnect = {
    addListener: function (f) { port.disconnectListeners.push(f) }
  }
  return port
}

test('closing the popup restores the current theme', async () => {
  locals = { currentId: 'theme1' }
  enabled = []
  const port = makePort('popup')
  thematic.handleConnect(port)
  expect(port.disconnectListeners.length).toBe(1)
  await port.disconnectListeners[0]()
  expect(enabled).toStrictEqual([['theme1', true]])
})

test('closing the popup restores a currentId changed while it was open', async () => {
  locals = { currentId: 'theme1' }
  enabled = []
  const port = makePort('popup')
  thematic.handleConnect(port)
  locals = { currentId: 'theme2' }
  await port.disconnectListeners[0]()
  expect(enabled).toStrictEqual([['theme2', true]])
})

test('connections from other pages are ignored', () => {
  const port = makePort('something-else')
  thematic.handleConnect(port)
  expect(port.disconnectListeners.length).toBe(0)
})

test('restoreCurrentTheme does nothing without a currentId', async () => {
  locals = {}
  enabled = []
  await thematic.restoreCurrentTheme()
  expect(enabled.length).toBe(0)
})

// ---- autoswitching from the popup and Tools menu ----

test('rotationMinutes keeps a valid stored interval', () => {
  expect(thematic.rotationMinutes(15)).toBe(15)
  expect(thematic.rotationMinutes(1)).toBe(1)
  expect(thematic.rotationMinutes(999)).toBe(999)
})

test('rotationMinutes falls back to 30 for a missing or invalid interval', () => {
  expect(thematic.rotationMinutes(undefined)).toBe(30)
  expect(thematic.rotationMinutes(NaN)).toBe(30)
  expect(thematic.rotationMinutes(0)).toBe(30)
  expect(thematic.rotationMinutes(1000)).toBe(30)
  expect(thematic.rotationMinutes(2.5)).toBe(30)
  expect(thematic.rotationMinutes('abc')).toBe(30)
})

test('startRotation uses 30 minutes when the options page was never saved', async () => {
  syncs = {}
  await thematic.startRotation()
  expect(createCalledWith).toStrictEqual([['rotate', { periodInMinutes: 30 }]])
})

test('setAutoswitching(true) starts rotation and switches theme right away', async () => {
  locals = {
    userThemes: [{ id: 'theme1', name: 'Theme 1' }, { id: 'theme2', name: 'Theme 2' }],
    currentId: 'theme1'
  }
  syncs = { minutes: 10 }
  enabled = []
  await thematic.setAutoswitching(true)
  expect(syncs.auto).toBe(true)
  expect(createCalledWith).toStrictEqual([['rotate', { periodInMinutes: 10 }]])
  expect(enabled).toStrictEqual([['theme2', true]])
})

test('setAutoswitching(false) stops rotation', async () => {
  syncs = { auto: true }
  await thematic.setAutoswitching(false)
  expect(syncs.auto).toBe(false)
  expect(clearCalledWith).toStrictEqual(['rotate'])
})

test('toggleAutoswitching flips the stored setting', async () => {
  locals.currentId = 'usertheme@usertheme.org'
  syncs = { auto: false }
  await thematic.toggleAutoswitching()
  expect(syncs.auto).toBe(true)
  await thematic.toggleAutoswitching()
  expect(syncs.auto).toBe(false)
})

describe('autoswitching on Thunderbird, which does not support it', () => {
  const realGetBrowserInfo = browser.runtime.getBrowserInfo

  beforeEach(() => {
    browser.runtime.getBrowserInfo = () => Promise.resolve({ name: 'Thunderbird' })
    locals = {
      userThemes: [{ id: 'theme1', name: 'Theme 1' }, { id: 'theme2', name: 'Theme 2' }],
      currentId: 'theme1'
    }
    syncs = {}
    enabled = []
  })

  afterEach(() => {
    browser.runtime.getBrowserInfo = realGetBrowserInfo
  })

  test('setAutoswitching(true) leaves the theme alone', async () => {
    await thematic.setAutoswitching(true)
    expect(enabled).toStrictEqual([])
    expect(locals.currentId).toBe('theme1')
    expect(createCalledWith.length).toBe(0)
  })

  test('the toggle shortcut leaves the theme alone', async () => {
    await thematic.commands('Toggle autoswitching')
    expect(enabled).toStrictEqual([])
    expect(locals.currentId).toBe('theme1')
  })

  test('the rotate shortcut still switches theme', async () => {
    await thematic.commands('Rotate to next theme')
    expect(enabled).toStrictEqual([['theme2', true]])
  })
})

test('the Tools menu checkbox shows autoswitching as on when it is on', async () => {
  syncs = { auto: true }
  menus = []
  await thematic.buildToolsMenu({ userThemes: [], defaultThemes: [] })
  expect(menus[1]).toMatchObject({ id: 'thematic-autoswitch', type: 'checkbox', checked: true })
})

test('ticking the Tools menu checkbox turns autoswitching on', async () => {
  locals.currentId = 'usertheme@usertheme.org'
  syncs = { auto: false }
  await thematic.handleMenuClick({ menuItemId: 'thematic-autoswitch', checked: true })
  expect(syncs.auto).toBe(true)
  expect(createCalledWith.length).toBe(1)
})

test('unticking the Tools menu checkbox turns autoswitching off', async () => {
  syncs = { auto: true }
  await thematic.handleMenuClick({ menuItemId: 'thematic-autoswitch', checked: false })
  expect(syncs.auto).toBe(false)
  expect(clearCalledWith).toStrictEqual(['rotate'])
})

test('clicking a theme in the Tools menu chooses it', async () => {
  enabled = []
  await thematic.handleMenuClick({ menuItemId: 'theme2' })
  expect(locals.currentId).toBe('theme2')
  expect(enabled).toStrictEqual([['theme2', true]])
})

test('changing autoswitching elsewhere updates the Tools menu checkbox', async () => {
  await thematic.handleStorageChange({ auto: { oldValue: false, newValue: true } }, 'sync')
  expect(menuUpdates).toStrictEqual([['thematic-autoswitch', { checked: true }]])
})

test('other storage changes leave the Tools menu checkbox alone', async () => {
  await thematic.handleStorageChange({ minutes: { newValue: 5 } }, 'sync')
  await thematic.handleStorageChange({ auto: { newValue: true } }, 'local')
  expect(menuUpdates.length).toBe(0)
})

test('the Tools menu checkbox is not updated on Thunderbird', async () => {
  browser.runtime.getBrowserInfo = function () {
    return Promise.resolve({ name: 'Thunderbird' })
  }
  await thematic.handleStorageChange({ auto: { newValue: true } }, 'sync')
  browser.runtime.getBrowserInfo = function () {
    return Promise.resolve({ name: 'Firefox' })
  }
  expect(menuUpdates.length).toBe(0)
})

test('buildThemes finishes building the Tools menu before it resolves', async () => {
  syncs = { auto: true }
  menus = []
  await thematic.buildThemes()
  expect(menus[menus.length - 1]).toMatchObject({ id: 'thematic-autoswitch', checked: true })
})

test('a checkbox update waits for queued theme work, such as the startup menu rebuild', async () => {
  // Hold a rotation in the queue until we release it, standing in for the
  // menu rebuild that is queued when the background script starts
  let releaseRotation
  const realSetEnabled = browser.management.setEnabled
  browser.management.setEnabled = function () {
    return new Promise(resolve => { releaseRotation = resolve })
  }
  locals.currentId = 'usertheme@usertheme.org'
  const rotation = thematic.rotate()
  const update = thematic.queueStorageChange({ auto: { newValue: true } }, 'sync')

  await new Promise(resolve => setImmediate(resolve))
  expect(menuUpdates.length).toBe(0) // still waiting its turn

  releaseRotation()
  await Promise.all([rotation, update])
  browser.management.setEnabled = realSetEnabled
  expect(menuUpdates).toStrictEqual([['thematic-autoswitch', { checked: true }]])
})

test('startRotation leaves a running alarm alone, so restarts do not delay rotation', async () => {
  syncs = { auto: true, minutes: 15 }
  alarmsByName = { rotate: { name: 'rotate', periodInMinutes: 15, scheduledTime: 12345 } }
  await thematic.startRotation()
  expect(createCalledWith.length).toBe(0)
  expect(alarmsByName.rotate.scheduledTime).toBe(12345)
})

test('startRotation recreates the alarm when the interval changed', async () => {
  syncs = { auto: true, minutes: 5 }
  alarmsByName = { rotate: { name: 'rotate', periodInMinutes: 15 } }
  await thematic.startRotation()
  expect(createCalledWith).toStrictEqual([['rotate', { periodInMinutes: 5 }]])
})

test('startRotation creates the alarm when none exists', async () => {
  syncs = { auto: true, minutes: 15 }
  await thematic.startRotation()
  expect(createCalledWith).toStrictEqual([['rotate', { periodInMinutes: 15 }]])
})

test('startRotation does not resave auto when it is already on', async () => {
  syncs = { auto: true, minutes: 15 }
  await thematic.startRotation()
  expect(syncSetCalls.length).toBe(0)
})

test('startRotation then stopRotation then startRotation creates a fresh alarm', async () => {
  syncs = { minutes: 15 }
  await thematic.startRotation()
  await thematic.stopRotation()
  await thematic.startRotation()
  expect(createCalledWith.length).toBe(2)
  expect(syncs.auto).toBe(true)
})
