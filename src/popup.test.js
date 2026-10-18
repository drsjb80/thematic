// vim: ts=2 sw=2 expandtab

// A minimal stand-in for the few DOM features popup.js uses, so these tests
// don't need a browser-like environment such as jsdom.
function makeElement (tag) {
  return {
    tag,
    attributes: {},
    listeners: {},
    children: [],
    textContent: '',
    scrolledIntoView: false,
    setAttribute (name, value) { this.attributes[name] = value },
    scrollIntoView () { this.scrolledIntoView = true },
    addEventListener (type, listener) { this.listeners[type] = listener },
    appendChild (child) { this.children.push(child) },
    removeChild (child) { this.children.splice(this.children.indexOf(child), 1) },
    get firstChild () { return this.children[0] }
  }
}

const popupContent = makeElement('div')
const autoswitchRow = makeElement('div')
const autoswitchCheckbox = makeElement('input')
const autoswitchLabel = makeElement('span')
const elementsById = {
  'popup-content': popupContent,
  'autoswitch-row': autoswitchRow,
  autoswitch: autoswitchCheckbox,
  autoswitchlabel: autoswitchLabel
}
let syncs = {}
let browserName = 'Firefox'
const sentMessages = []
const documentListeners = {}
let locals = {}
let enabled = []
const connections = []
let windowClosed = false

global.document = {
  createElement: makeElement,
  getElementById: function (id) { return elementsById[id] || null },
  addEventListener: function (type, listener) { documentListeners[type] = listener }
}

global.window = {
  close: function () { windowClosed = true }
}

global.browser = {
  runtime: {
    connect: function (info) { connections.push(info) },
    getBrowserInfo: function () { return Promise.resolve({ name: browserName }) },
    sendMessage: function (message) {
      sentMessages.push(message)
      return Promise.resolve({ response: 'OK' })
    }
  },
  i18n: {
    getMessage: function (name) { return 'msg:' + name }
  },
  storage: {
    sync: {
      get: function (key) {
        return Promise.resolve(key in syncs ? { [key]: syncs[key] } : {})
      }
    },
    local: {
      get: function (key) {
        if (typeof key === 'undefined') {
          return Promise.resolve(locals)
        }
        return Promise.resolve(key in locals ? { [key]: locals[key] } : {})
      },
      set: function (values) {
        locals = { ...locals, ...values }
        return Promise.resolve()
      }
    }
  },
  management: {
    setEnabled: function (id, value) {
      enabled.push([id, value])
      return Promise.resolve()
    }
  }
}

console.log = function () {}

const themes = {
  currentId: 'user1',
  userThemes: [{ id: 'user1', name: 'User 1' }, { id: 'user2', name: 'User 2' }],
  defaultThemes: [{ id: 'default-theme@mozilla.org', name: 'Default' }]
}

locals = { ...themes }
const popup = require('./popup.js')

// Lets pending promise callbacks (like the chained .then calls) finish
function flushPromises () {
  return new Promise(resolve => setImmediate(resolve))
}

beforeEach(async () => {
  locals = { ...themes }
  enabled = []
  windowClosed = false
  await popup.buildPopup()
})

test('the popup connects to the background script so closing it can restore the theme', () => {
  expect(connections).toStrictEqual([{ name: 'popup' }])
})

test('buildPopup lists user themes, a divider, then built-in themes', () => {
  const tags = popupContent.children.map(child => child.tag)
  const ids = popupContent.children.map(child => child.attributes.id)
  expect(tags).toStrictEqual(['div', 'div', 'hr', 'div'])
  expect(ids).toStrictEqual(['user1', 'user2', undefined, 'default-theme@mozilla.org'])
})

test('buildPopup replaces entries instead of adding duplicates', async () => {
  await popup.buildPopup()
  expect(popupContent.children.length).toBe(4)
})

test('buildPopup without user themes shows only built-in themes', async () => {
  locals = { defaultThemes: themes.defaultThemes }
  await popup.buildPopup()
  expect(popupContent.children.map(child => child.attributes.id)).toStrictEqual(['default-theme@mozilla.org'])
})

test('buildPopup copes with no stored themes', async () => {
  locals = {}
  await popup.buildPopup()
  expect(popupContent.children.length).toBe(0)
})

test('hovering an entry previews its theme', async () => {
  const user2 = popupContent.children[1]
  user2.listeners.mouseenter()
  await flushPromises()
  expect(enabled).toStrictEqual([['user2', true]])
  expect(locals.currentId).toBe('user1')
})

test('leaving the popup restores the current theme', async () => {
  popupContent.children[3].listeners.mouseenter()
  popupContent.listeners.mouseleave()
  await flushPromises()
  expect(enabled).toStrictEqual([['default-theme@mozilla.org', true], ['user1', true]])
})

test('leaving the popup restores a currentId changed while it was open', async () => {
  locals.currentId = 'user2'
  popupContent.listeners.mouseleave()
  await flushPromises()
  expect(enabled).toStrictEqual([['user2', true]])
})

test('clicking an entry chooses its theme and closes the popup', async () => {
  popupContent.children[1].listeners.click()
  await flushPromises()
  expect(locals.currentId).toBe('user2')
  expect(enabled).toStrictEqual([['user2', true]])
  expect(windowClosed).toBe(true)
})

test('only theme entries handle clicks, so the divider cannot store a blank theme', () => {
  const divider = popupContent.children[2]
  expect(divider.listeners.click).toBeUndefined()
  expect(documentListeners.click).toBeUndefined()
})

test('restoreCurrentTheme does nothing without a currentId', async () => {
  locals = {}
  await popup.restoreCurrentTheme()
  expect(enabled.length).toBe(0)
})

test('buildMenuItem shows the theme name', () => {
  const item = popup.buildMenuItem({ id: 'x', name: 'Theme X' })
  expect(item.textContent).toBe('Theme X')
  expect(item.attributes).toStrictEqual({ id: 'x', class: 'button', role: 'option', 'aria-selected': 'false' })
})

// ---- autoswitching checkbox ----

async function setUpToggle (auto, name) {
  syncs = auto === undefined ? {} : { auto }
  browserName = name || 'Firefox'
  autoswitchRow.hidden = false
  autoswitchCheckbox.checked = false
  autoswitchLabel.textContent = ''
  sentMessages.length = 0
  await popup.setUpAutoswitchToggle()
}

test('the autoswitch checkbox is labelled and shows the stored setting', async () => {
  await setUpToggle(true)
  expect(autoswitchLabel.textContent).toBe('msg:autoswitchlabel')
  expect(autoswitchCheckbox.checked).toBe(true)
  expect(autoswitchRow.hidden).toBe(false)
})

test('the autoswitch checkbox is unticked when the setting was never saved', async () => {
  await setUpToggle(undefined)
  expect(autoswitchCheckbox.checked).toBe(false)
})

test('ticking the autoswitch checkbox asks the background script to start rotation', async () => {
  await setUpToggle(false)
  autoswitchCheckbox.checked = true
  autoswitchCheckbox.listeners.change()
  expect(sentMessages).toStrictEqual([{ message: 'Start rotation' }])
})

test('unticking the autoswitch checkbox asks the background script to stop rotation', async () => {
  await setUpToggle(true)
  autoswitchCheckbox.checked = false
  autoswitchCheckbox.listeners.change()
  expect(sentMessages).toStrictEqual([{ message: 'Stop rotation' }])
})

test('the autoswitch checkbox is hidden in Thunderbird', async () => {
  await setUpToggle(true, 'Thunderbird')
  expect(autoswitchRow.hidden).toBe(true)
})

// ---- keyboard navigation ----
// Entries in the test popup: user1 (current), user2, divider, Default

function pressKey (key) {
  const event = {
    key,
    defaultPrevented: false,
    preventDefault () { this.defaultPrevented = true }
  }
  documentListeners.keydown(event)
  return event
}

function highlightedIds () {
  return popupContent.children
    .filter(child => child.attributes.class === 'button highlighted')
    .map(child => child.attributes.id)
}

test('the popup listens for keys', () => {
  expect(typeof documentListeners.keydown).toBe('function')
})

test('the down arrow starts from the current theme and previews the next one', async () => {
  const event = pressKey('ArrowDown')
  await flushPromises()
  expect(highlightedIds()).toStrictEqual(['user2'])
  expect(enabled).toStrictEqual([['user2', true]])
  expect(event.defaultPrevented).toBe(true)
})

test('the arrows skip the divider', () => {
  pressKey('ArrowDown')
  pressKey('ArrowDown')
  expect(highlightedIds()).toStrictEqual(['default-theme@mozilla.org'])
})

test('the down arrow wraps from the last theme to the first', () => {
  pressKey('ArrowDown')
  pressKey('ArrowDown')
  pressKey('ArrowDown')
  expect(highlightedIds()).toStrictEqual(['user1'])
})

test('the up arrow from the first theme wraps to the last', () => {
  pressKey('ArrowUp')
  expect(highlightedIds()).toStrictEqual(['default-theme@mozilla.org'])
})

test('with no current theme in the list, the arrows start at either end', async () => {
  locals = { ...themes, currentId: 'not-listed' }
  await popup.buildPopup()
  pressKey('ArrowDown')
  expect(highlightedIds()).toStrictEqual(['user1'])

  await popup.buildPopup()
  pressKey('ArrowUp')
  expect(highlightedIds()).toStrictEqual(['default-theme@mozilla.org'])
})

test('only one entry is highlighted, and screen readers are told which', () => {
  pressKey('ArrowDown')
  pressKey('ArrowDown')
  const [user1, user2, , defaultTheme] = popupContent.children
  expect(highlightedIds()).toStrictEqual(['default-theme@mozilla.org'])
  expect(defaultTheme.attributes['aria-selected']).toBe('true')
  expect(user2.attributes['aria-selected']).toBe('false')
  expect(user1.attributes['aria-selected']).toBe('false')
  expect(popupContent.attributes.role).toBe('listbox')
})

test('the highlighted entry is scrolled into view', () => {
  pressKey('ArrowDown')
  expect(popupContent.children[1].scrolledIntoView).toBe(true)
})

test('Return chooses the highlighted theme and closes the popup', async () => {
  pressKey('ArrowDown')
  const event = pressKey('Enter')
  await flushPromises()
  expect(locals.currentId).toBe('user2')
  expect(windowClosed).toBe(true)
  expect(event.defaultPrevented).toBe(true)
})

test('Return does nothing when no theme is highlighted', async () => {
  const event = pressKey('Enter')
  await flushPromises()
  expect(locals.currentId).toBe('user1')
  expect(windowClosed).toBe(false)
  expect(event.defaultPrevented).toBe(false)
})

test('other keys are left alone', () => {
  const event = pressKey('a')
  expect(highlightedIds()).toStrictEqual([])
  expect(event.defaultPrevented).toBe(false)
})

test('hovering moves the highlight, and the arrows continue from there', () => {
  popupContent.children[3].listeners.mouseenter()
  expect(highlightedIds()).toStrictEqual(['default-theme@mozilla.org'])
  pressKey('ArrowUp')
  expect(highlightedIds()).toStrictEqual(['user2'])
})

test('leaving the list clears the highlight', () => {
  pressKey('ArrowDown')
  popupContent.listeners.mouseleave()
  expect(highlightedIds()).toStrictEqual([])
})

test('keys do nothing in an empty popup', async () => {
  locals = {}
  await popup.buildPopup()
  const event = pressKey('ArrowDown')
  expect(event.defaultPrevented).toBe(false)
})
