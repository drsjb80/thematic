// vim: ts=2 sw=2 expandtab
/* global browser, module */

'use strict'

function saveOptions (e) {
  console.log('saveOptions')
  e.preventDefault()
  const autoEl = document.getElementById('auto')
  const minutesEl = document.getElementById('minutes')
  const randomEl = document.getElementById('random')
  browser.storage.sync.set({
    auto: autoEl.checked,
    minutes: parseInt(minutesEl.value, 10),
    random: randomEl.checked
  }).then(() => {
    const message = autoEl.checked ? 'Start rotation' : 'Stop rotation'
    browser.runtime.sendMessage({ message })
      .then(console.log, console.log)
  }).catch(console.log)
}

function loadOptions () {
  console.log('loadOptions')
  browser.storage.sync.get().then((prefs) => {
    document.getElementById('auto').checked =
      prefs.auto === undefined ? false : prefs.auto
    document.getElementById('minutes').value =
      prefs.minutes === undefined ? 30 : prefs.minutes
    document.getElementById('random').checked =
      prefs.random === undefined ? false : prefs.random
  }).catch(console.log)
}

/**
 * Hides the autoswitching settings in Thunderbird, which doesn't support them.
 * The random setting stays: the rotate keyboard shortcut uses it there too.
 * @async
 */
async function hideUnsupportedSettings () {
  const info = await browser.runtime.getBrowserInfo()
  if (info.name === 'Thunderbird') {
    document.getElementById('autoswitch-settings').hidden = true
  }
}

function setUpSettings () {
  hideUnsupportedSettings().catch(console.log)
}

// https://developer.mozilla.org/en-US/docs/Displaying_web_content_in_an_extension_without_security_issues
function localizeHtmlPage () {
  for (const obj of document.getElementsByClassName('i18n')) {
    console.log('obj: ' + obj)
    obj.textContent = browser.i18n.getMessage(obj.id.toString())
  }
}

// ---- troubleshooting log ----
// troubleshooting.js in the background owns the log. This page only reads
// it, and asks the background script for any change, so the two never
// write over each other. These keys must match troubleshooting.js.
const LOG_KEY = 'troubleshootingLog'
const LOG_ENABLED_KEY = 'troubleshootingLogEnabled'

function showLog (lines) {
  document.getElementById('logtext').value = lines.join('\n')
}

function showStatus (messageName) {
  document.getElementById('logstatus').textContent = browser.i18n.getMessage(messageName)
}

/**
 * Shows whether the log is on, and what it holds.
 * @async
 */
async function loadTroubleshooting () {
  const stored = await browser.storage.local.get([LOG_ENABLED_KEY, LOG_KEY])
  document.getElementById('troubleshooting').checked = stored[LOG_ENABLED_KEY] === true
  showLog(stored[LOG_KEY] || [])
}

/**
 * Builds the text to paste into a bug report: versions, then the log.
 * @async
 * @returns {Promise<string>} The report, or '' if the log is empty
 */
async function buildLogReport () {
  const stored = await browser.storage.local.get(LOG_KEY)
  const lines = stored[LOG_KEY] || []
  if (lines.length === 0) {
    return ''
  }
  const info = await browser.runtime.getBrowserInfo()
  const version = browser.runtime.getManifest().version
  return [`Thematic ${version} on ${info.name} ${info.version}`, ...lines].join('\n')
}

/**
 * Copies the report to the clipboard, or says how to copy it by hand.
 * @async
 */
async function copyLog () {
  const report = await buildLogReport()
  if (report === '') {
    showStatus('logempty')
    return
  }
  try {
    await navigator.clipboard.writeText(report)
    showStatus('logcopied')
  } catch (err) {
    console.log(err)
    showStatus('logcopyfailed')
  }
}

/**
 * Asks the background script to clear the log.
 * @async
 */
async function clearLog () {
  await browser.runtime.sendMessage({ troubleshooting: 'clear' })
  showStatus('logcleared')
}

/**
 * Asks the background script to turn the log on or off.
 * @async
 * @param {boolean} on - True to start logging; false stops and deletes it
 */
async function setTroubleshooting (on) {
  await browser.runtime.sendMessage({ troubleshooting: on ? 'enable' : 'disable' })
}

/**
 * Keeps the log on screen up to date as the background script adds lines.
 * @param {Object} changes - storage.StorageChange objects keyed by name
 * @param {string} areaName - Storage area that changed
 */
function handleLogChange (changes, areaName) {
  if (areaName === 'local' && LOG_KEY in changes) {
    showLog(changes[LOG_KEY].newValue || [])
  }
}

function setUpTroubleshooting () {
  const checkbox = document.getElementById('troubleshooting')
  checkbox.addEventListener('change', () => {
    setTroubleshooting(checkbox.checked).catch(console.log)
  })
  document.getElementById('copylog').addEventListener('click', () => {
    copyLog().catch(console.log)
  })
  document.getElementById('clearlog').addEventListener('click', () => {
    clearLog().catch(console.log)
  })
  browser.storage.onChanged.addListener(handleLogChange)
  loadTroubleshooting().catch(console.log)
}

document.addEventListener('DOMContentLoaded', loadOptions)
document.addEventListener('DOMContentLoaded', localizeHtmlPage)
document.addEventListener('DOMContentLoaded', setUpSettings)
document.addEventListener('DOMContentLoaded', setUpTroubleshooting)
document.querySelector('form').addEventListener('submit', saveOptions)

if (typeof module !== 'undefined') {
  module.exports = {
    saveOptions,
    loadOptions,
    hideUnsupportedSettings,
    setUpSettings,
    localizeHtmlPage,
    loadTroubleshooting,
    buildLogReport,
    copyLog,
    clearLog,
    setTroubleshooting,
    handleLogChange,
    setUpTroubleshooting
  }
}
