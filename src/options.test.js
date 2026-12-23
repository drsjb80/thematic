// vim: ts=2 sw=2 expandtab
/* global describe, test, expect, beforeEach, afterEach, browser */

const fs = require('fs')
const path = require('path')

// A minimal stand-in for the DOM features options.js uses, so these tests
// don't need a browser-like environment such as jsdom.
function makeElement (id) {
  return {
    id,
    listeners: {},
    textContent: '',
    value: '',
    checked: false,
    addEventListener (type, listener) { this.listeners[type] = listener }
  }
}

const elementsById = {}
function element (id) {
  if (!elementsById[id]) {
    elementsById[id] = makeElement(id)
  }
  return elementsById[id]
}

let localizable = []
const documentListeners = {}
let locals = {}
let syncs = {}
const sentMessages = []
const storageListeners = []
let clipboardText = null
let clipboardFails = false

global.document = {
  getElementById: element,
  getElementsByClassName: function (name) { return name === 'i18n' ? localizable : [] },
  querySelector: function (selector) { return element('selector:' + selector) },
  addEventListener: function (type, listener) {
    documentListeners[type] = documentListeners[type] || []
    documentListeners[type].push(listener)
  }
}

global.browser = {
  i18n: {
    getMessage: function (name) { return 'msg:' + name }
  },
  storage: {
    sync: {
      get: function () { return Promise.resolve({ ...syncs }) },
      set: function (values) {
        syncs = { ...syncs, ...values }
        return Promise.resolve()
      }
    },
    local: {
      get: function (key) {
        const keys = Array.isArray(key) ? key : [key]
        const found = {}
        for (const name of keys) {
          if (typeof locals[name] !== 'undefined') {
            found[name] = locals[name]
          }
        }
        return Promise.resolve(found)
      }
    },
    onChanged: {
      addListener: function (f) { storageListeners.push(f) }
    }
  },
  runtime: {
    sendMessage: function (message) {
      sentMessages.push(message)
      return Promise.resolve({ response: 'OK' })
    },
    getBrowserInfo: function () { return Promise.resolve({ name: 'Firefox', version: '157.0.1' }) },
    getManifest: function () { return { version: '7.0.13' } }
  }
}

Object.defineProperty(global, 'navigator', {
  configurable: true,
  value: {
    clipboard: {
      writeText: function (text) {
        if (clipboardFails) {
          return Promise.reject(new Error('not allowed'))
        }
        clipboardText = text
        return Promise.resolve()
      }
    }
  }
})

console.log = function () {}

const options = require('./options.js')

test('localizeHtmlPage fills in every element marked for localization', () => {
  localizable = [element('autolabel'), element('keyboard_shortcuts')]
  options.localizeHtmlPage()
  expect(element('autolabel').textContent).toBe('msg:autolabel')
  expect(element('keyboard_shortcuts').textContent).toBe('msg:keyboard_shortcuts')
})

test('every element in options.html with a message ID is marked for localization', () => {
  // A missing class="i18n" leaves the element blank, as happened to the
  // keyboard shortcuts paragraph
  const html = fs.readFileSync(path.join(__dirname, 'options.html'), 'utf8')
  const messages = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '_locales', 'en_US', 'messages.json'), 'utf8'))
  const tags = html.match(/<[a-z]+[^>]*\sid="[^"]+"[^>]*>/g)
  const unmarked = tags
    .filter(tag => tag.match(/\sid="([^"]+)"/)[1] in messages)
    .filter(tag => !/\sclass="[^"]*\bi18n\b[^"]*"/.test(tag))
  expect(unmarked).toStrictEqual([])
})

// Lets pending promise callbacks finish
function flushPromises () {
  return new Promise(resolve => setImmediate(resolve))
}

test('loadOptions shows the defaults when nothing has been saved', async () => {
  syncs = {}
  options.loadOptions()
  await flushPromises()
  expect(element('auto').checked).toBe(false)
  expect(element('minutes').value).toBe(30)
  expect(element('random').checked).toBe(false)
})

test('loadOptions shows the saved settings', async () => {
  syncs = { auto: true, minutes: 5, random: true }
  options.loadOptions()
  await flushPromises()
  expect(element('auto').checked).toBe(true)
  expect(element('minutes').value).toBe(5)
  expect(element('random').checked).toBe(true)
})

test('saveOptions saves the settings and starts rotation when autoswitching is ticked', async () => {
  syncs = {}
  sentMessages.length = 0
  let prevented = false
  element('auto').checked = true
  element('minutes').value = '15'
  element('random').checked = false
  options.saveOptions({ preventDefault () { prevented = true } })
  await flushPromises()
  expect(prevented).toBe(true)
  expect(syncs).toStrictEqual({ auto: true, minutes: 15, random: false })
  expect(sentMessages).toStrictEqual([{ message: 'Start rotation' }])
})

test('saveOptions stops rotation when autoswitching is unticked', async () => {
  sentMessages.length = 0
  element('auto').checked = false
  element('minutes').value = '30'
  options.saveOptions({ preventDefault () {} })
  await flushPromises()
  expect(syncs.auto).toBe(false)
  expect(sentMessages).toStrictEqual([{ message: 'Stop rotation' }])
})

test('the form saves the settings when submitted', () => {
  expect(element('selector:form').listeners.submit).toBe(options.saveOptions)
})

test('loadOptions and localizeHtmlPage run when the page loads', () => {
  expect(documentListeners.DOMContentLoaded).toContain(options.loadOptions)
  expect(documentListeners.DOMContentLoaded).toContain(options.localizeHtmlPage)
})

describe('autoswitching settings', () => {
  const realGetBrowserInfo = browser.runtime.getBrowserInfo

  beforeEach(() => {
    element('autoswitch-settings').hidden = false
  })

  afterEach(() => {
    browser.runtime.getBrowserInfo = realGetBrowserInfo
  })

  test('are hidden in Thunderbird', async () => {
    browser.runtime.getBrowserInfo = () => Promise.resolve({ name: 'Thunderbird' })
    await options.hideUnsupportedSettings()
    expect(element('autoswitch-settings').hidden).toBe(true)
  })

  test('are shown in Firefox', async () => {
    await options.hideUnsupportedSettings()
    expect(element('autoswitch-settings').hidden).toBe(false)
  })

  test('are checked for support when the page loads', async () => {
    browser.runtime.getBrowserInfo = () => Promise.resolve({ name: 'Thunderbird' })
    expect(documentListeners.DOMContentLoaded).toContain(options.setUpSettings)
    options.setUpSettings()
    await flushPromises()
    expect(element('autoswitch-settings').hidden).toBe(true)
  })

  test('are grouped in options.html without the random setting, which Thunderbird uses', () => {
    const html = fs.readFileSync(path.join(__dirname, 'options.html'), 'utf8')
    const group = html.match(/<div id="autoswitch-settings">([\s\S]*?)<\/div>/)[1]
    expect(group).toContain('id="auto"')
    expect(group).toContain('id="minutes"')
    expect(group).not.toContain('id="random"')
  })
})

// ---- troubleshooting log ----

const LOG_KEY = 'troubleshootingLog'
const LOG_ENABLED_KEY = 'troubleshootingLogEnabled'

beforeEach(() => {
  locals = {}
  sentMessages.length = 0
  clipboardText = null
  clipboardFails = false
  element('logtext').value = ''
  element('logstatus').textContent = ''
  element('troubleshooting').checked = false
})

test('options.js and troubleshooting.js use the same storage keys', () => {
  const keysIn = (file) => {
    const source = fs.readFileSync(path.join(__dirname, file), 'utf8')
    return {
      log: source.match(/const LOG_KEY = '([^']+)'/)[1],
      enabled: source.match(/const LOG_ENABLED_KEY = '([^']+)'/)[1]
    }
  }
  expect(keysIn('options.js')).toStrictEqual(keysIn('troubleshooting.js'))
  expect(keysIn('options.js')).toStrictEqual({ log: LOG_KEY, enabled: LOG_ENABLED_KEY })
})

test('the page shows whether the log is on and what it holds', async () => {
  locals = { [LOG_ENABLED_KEY]: true, [LOG_KEY]: ['[t1] one', '[t2] two'] }
  await options.loadTroubleshooting()
  expect(element('troubleshooting').checked).toBe(true)
  expect(element('logtext').value).toBe('[t1] one\n[t2] two')
})

test('the page shows the log as off and empty by default', async () => {
  await options.loadTroubleshooting()
  expect(element('troubleshooting').checked).toBe(false)
  expect(element('logtext').value).toBe('')
})

test('the copied report starts with the Thematic and Firefox versions', async () => {
  locals = { [LOG_KEY]: ['[t1] one', '[t2] two'] }
  await options.copyLog()
  expect(clipboardText).toBe('Thematic 7.0.13 on Firefox 157.0.1\n[t1] one\n[t2] two')
  expect(element('logstatus').textContent).toBe('msg:logcopied')
})

test('copying an empty log says so and copies nothing', async () => {
  await options.copyLog()
  expect(clipboardText).toBe(null)
  expect(element('logstatus').textContent).toBe('msg:logempty')
})

test('if the clipboard refuses, the page says how to copy by hand', async () => {
  clipboardFails = true
  locals = { [LOG_KEY]: ['[t1] one'] }
  await options.copyLog()
  expect(element('logstatus').textContent).toBe('msg:logcopyfailed')
})

test('clearing asks the background script, which owns the log', async () => {
  await options.clearLog()
  expect(sentMessages).toStrictEqual([{ troubleshooting: 'clear' }])
  expect(element('logstatus').textContent).toBe('msg:logcleared')
})

test('the checkbox asks the background script to turn the log on or off', async () => {
  await options.setTroubleshooting(true)
  await options.setTroubleshooting(false)
  expect(sentMessages).toStrictEqual([{ troubleshooting: 'enable' }, { troubleshooting: 'disable' }])
})

test('new lines appear on the page as they are logged', () => {
  options.handleLogChange({ [LOG_KEY]: { newValue: ['[t1] one'] } }, 'local')
  expect(element('logtext').value).toBe('[t1] one')
  options.handleLogChange({ [LOG_KEY]: {} }, 'local') // cleared
  expect(element('logtext').value).toBe('')
})

test('other storage changes leave the log on the page alone', () => {
  element('logtext').value = 'kept'
  options.handleLogChange({ auto: { newValue: true } }, 'sync')
  options.handleLogChange({ [LOG_KEY]: { newValue: ['x'] } }, 'sync')
  expect(element('logtext').value).toBe('kept')
})

test('setUpTroubleshooting wires up the controls when the page loads', async () => {
  expect(documentListeners.DOMContentLoaded).toContain(options.setUpTroubleshooting)
  options.setUpTroubleshooting()
  expect(storageListeners).toContain(options.handleLogChange)

  element('troubleshooting').checked = true
  element('troubleshooting').listeners.change()
  element('clearlog').listeners.click()
  await new Promise(resolve => setImmediate(resolve))
  expect(sentMessages).toStrictEqual([{ troubleshooting: 'enable' }, { troubleshooting: 'clear' }])

  locals = { [LOG_KEY]: ['[t1] one'] }
  element('copylog').listeners.click()
  await new Promise(resolve => setImmediate(resolve))
  expect(clipboardText).toMatch(/\[t1\] one$/)
})
