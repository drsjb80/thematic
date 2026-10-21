// vim: ts=2 sw=2 expandtab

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
      get: function () { return Promise.resolve({}) },
      set: function () { return Promise.resolve() }
    }
  },
  runtime: {
    sendMessage: function () { return Promise.resolve({ response: 'OK' }) }
  }
}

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

test('loadOptions and localizeHtmlPage run when the page loads', () => {
  expect(documentListeners.DOMContentLoaded).toContain(options.loadOptions)
  expect(documentListeners.DOMContentLoaded).toContain(options.localizeHtmlPage)
})
