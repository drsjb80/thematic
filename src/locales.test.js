// vim: ts=2 sw=2 expandtab

const fs = require('fs')
const path = require('path')

const LOCALES_DIR = path.join(__dirname, '..', '_locales')

function readMessages (locale) {
  const text = fs.readFileSync(path.join(LOCALES_DIR, locale, 'messages.json'), 'utf8')
  // zh_CN's file starts with a byte-order mark, which JSON.parse rejects
  return JSON.parse(text.replace(/^\uFEFF/, ''))
}

const english = readMessages('en_US')
// Only folders are locales (skips files such as macOS's .DS_Store)
const otherLocales = fs.readdirSync(LOCALES_DIR, { withFileTypes: true })
  .filter(entry => entry.isDirectory() && entry.name !== 'en_US')
  .map(entry => entry.name)

test('there are translations to check', () => {
  expect(otherLocales.sort()).toStrictEqual(['de', 'it', 'zh_CN', 'zh_TW'])
})

describe.each(otherLocales)('%s', (locale) => {
  const messages = readMessages(locale)

  test('has every message the English version has', () => {
    const missing = Object.keys(english).filter(key => !(key in messages))
    expect(missing).toStrictEqual([])
  })

  test('has no messages the English version lacks', () => {
    const extra = Object.keys(messages).filter(key => !(key in english))
    expect(extra).toStrictEqual([])
  })

  test('every message has non-empty text', () => {
    const empty = Object.keys(messages).filter(key => !messages[key].message || !messages[key].message.trim())
    expect(empty).toStrictEqual([])
  })

  test('the add-on keeps its name', () => {
    expect(messages.extensionName.message).toBe('Thematic')
  })

  test('links are kept from the English text', () => {
    const links = (text) => (text.match(/https:\/\/\S+?(?=[\s。，]|$)/g) || []).map(link => link.replace(/\.$/, ''))
    expect(links(messages.troubleshootinghelp.message)).toStrictEqual(links(english.troubleshootinghelp.message))
  })
})
