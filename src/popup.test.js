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
    setAttribute (name, value) { this.attributes[name] = value },
    addEventListener (type, listener) { this.listeners[type] = listener },
    appendChild (child) { this.children.push(child) },
    removeChild (child) { this.children.splice(this.children.indexOf(child), 1) },
    get firstChild () { return this.children[0] }
  }
}

const popupContent = makeElement('div')
const documentListeners = {}
let locals = {}
let enabled = []
const connections = []
let windowClosed = false

global.document = {
  createElement: makeElement,
  getElementById: function (id) { return id === 'popup-content' ? popupContent : null },
  addEventListener: function (type, listener) { documentListeners[type] = listener }
}

global.window = {
  close: function () { windowClosed = true }
}

global.browser = {
  runtime: {
    connect: function (info) { connections.push(info) }
  },
  storage: {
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
  expect(item.attributes).toStrictEqual({ id: 'x', class: 'button' })
})
