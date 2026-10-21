// vim: ts=2 sw=2 expandtab
/* global browser, module */

'use strict'

// Opt-in troubleshooting log, turned on from the options page.
//
// While it's on, Thematic records theme changes and what triggered them, with
// timestamps, in storage.local on this computer only. Nothing is sent
// anywhere. Turning it off deletes the log.
//
// Only this background script changes the log. The options page reads it,
// and asks for changes with { troubleshooting: 'enable' | 'disable' | 'clear' }
// messages, so a clear can't be undone by a save already in progress.

const LOG_KEY = 'troubleshootingLog'
const LOG_ENABLED_KEY = 'troubleshootingLogEnabled'
const LAST_THEME_KEY = 'troubleshootingLastTheme'
const MAX_LOG_LINES = 300

// Every read and write of the log runs one at a time, in order, so lines
// saved close together don't overwrite each other, and turning the log off
// can't be followed by a stray write.
let logQueue = Promise.resolve()

/**
 * Runs a log change after any earlier ones finish.
 * @param {Function} task - Async function that reads or changes the log
 * @returns {Promise} Settles when the task finishes
 */
function runLogTask (task) {
  const result = logQueue.then(task)
  logQueue = result.catch((err) => { console.log(err) })
  return result
}

/**
 * @returns {Promise<boolean>} True if the user turned the log on
 */
async function isLogEnabled () {
  const stored = await browser.storage.local.get(LOG_ENABLED_KEY)
  return stored[LOG_ENABLED_KEY] === true
}

/**
 * @param {Object} theme - Theme or extension info with id and name
 * @returns {string} The name and ID, as shown in the log
 */
function describeTheme (theme) {
  return `${theme.name} (${theme.id})`
}

/**
 * @param {Date} when - When the event happened
 * @param {string} message - What happened
 * @returns {string} One log line
 */
function formatLogLine (when, message) {
  return `[${when.toISOString()}] ${message}`
}

/**
 * Appends a line to the saved log, keeping only the newest lines.
 * Call this only from inside a runLogTask task.
 * @param {string} line - A line from formatLogLine
 */
async function appendLine (line) {
  const stored = await browser.storage.local.get(LOG_KEY)
  const lines = stored[LOG_KEY] || []
  lines.push(line)
  await browser.storage.local.set({ [LOG_KEY]: lines.slice(-MAX_LOG_LINES) })
}

/**
 * Adds a line to the log if the log is on; does nothing otherwise.
 * The time is taken now, not when the line is saved.
 * @param {string} message - What happened
 * @returns {Promise} Settles when the line is saved (or skipped)
 */
function logEvent (message) {
  const line = formatLogLine(new Date(), message)
  return runLogTask(async () => {
    if (await isLogEnabled()) {
      await appendLine(line)
    }
  }).catch(() => {}) // already logged by runLogTask
}

/**
 * Logs the enabled theme, flagging a change nothing reported, such as one
 * made while the background script wasn't running.
 * @param {string} reason - Why the check is being made
 * @returns {Promise} Settles when the check is logged (or skipped)
 */
function checkEnabledTheme (reason) {
  const when = new Date()
  return runLogTask(async () => {
    if (!(await isLogEnabled())) {
      return
    }
    const allExtensions = await browser.management.getAll()
    const enabledThemes = allExtensions.filter(info => info.type === 'theme' && info.enabled)
    const current = enabledThemes.map(describeTheme).join(', ') || 'none'

    const stored = await browser.storage.local.get(LAST_THEME_KEY)
    const lastSeen = stored[LAST_THEME_KEY]
    await browser.storage.local.set({ [LAST_THEME_KEY]: current })

    let note = ''
    if (typeof lastSeen !== 'undefined' && lastSeen !== current) {
      note = ` (changed without an event; last seen: ${lastSeen})`
    }
    await appendLine(formatLogLine(when, `${reason}: enabled theme is ${current}${note}`))
  }).catch(() => {}) // already logged by runLogTask
}

/**
 * Logs a theme being turned on or off, and remembers the enabled theme so
 * checkEnabledTheme doesn't flag this change.
 * @param {string} change - 'enabled' or 'disabled'
 * @param {Object} info - management.ExtensionInfo for the add-on
 * @returns {Promise} Settles when the change is logged (or skipped)
 */
function logThemeChange (change, info) {
  if (info.type !== 'theme') {
    return Promise.resolve()
  }
  const when = new Date()
  return runLogTask(async () => {
    if (!(await isLogEnabled())) {
      return
    }
    if (change === 'enabled') {
      await browser.storage.local.set({ [LAST_THEME_KEY]: describeTheme(info) })
    }
    await appendLine(formatLogLine(when, `theme ${change}: ${describeTheme(info)}`))
  }).catch(() => {}) // already logged by runLogTask
}

/**
 * Turns the log on and records the theme that's enabled right now.
 * @returns {Promise} Settles when done
 */
function enableLog () {
  const when = new Date()
  return runLogTask(async () => {
    await browser.storage.local.set({ [LOG_ENABLED_KEY]: true })
    await appendLine(formatLogLine(when, 'troubleshooting log turned on'))
  }).then(() => checkEnabledTheme('starting point'))
}

/**
 * Turns the log off and deletes everything it recorded.
 * @returns {Promise} Settles when done
 */
function disableLog () {
  return runLogTask(async () => {
    await browser.storage.local.set({ [LOG_ENABLED_KEY]: false })
    await browser.storage.local.remove([LOG_KEY, LAST_THEME_KEY])
  })
}

/**
 * Deletes the recorded lines but leaves the log on.
 * @returns {Promise} Settles when done
 */
function clearLog () {
  return runLogTask(async () => {
    await browser.storage.local.remove(LOG_KEY)
  })
}

const LOG_ACTIONS = {
  enable: enableLog,
  disable: disableLog,
  clear: clearLog
}

/**
 * Handles log requests from the options page, and logs other messages.
 * Returns a promise only for log requests, so it never answers messages
 * meant for thematic.js.
 * @param {Object} request - The message
 * @returns {Promise|undefined} The response to a log request
 */
function handleLogMessage (request) {
  if (typeof request.troubleshooting === 'undefined') {
    logEvent(`message received: ${request.message}`)
    return undefined
  }
  // Only accept the known actions
  if (!Object.prototype.hasOwnProperty.call(LOG_ACTIONS, request.troubleshooting)) {
    return Promise.resolve({ response: 'Not OK' })
  }
  return LOG_ACTIONS[request.troubleshooting]().then(() => ({ response: 'OK' }))
}

/**
 * Logs the popup opening and closing.
 * @param {Object} port - runtime.Port opened by an extension page
 */
function logConnection (port) {
  logEvent(`popup opened (port '${port.name}')`)
  port.onDisconnect.addListener(() => logEvent(`popup closed (port '${port.name}')`))
}

/**
 * Logs an alarm firing, with when it was meant to fire. A big gap usually
 * means the computer was asleep.
 * @param {Object} alarm - alarms.Alarm that fired
 */
function logAlarm (alarm) {
  const scheduled = new Date(alarm.scheduledTime).toISOString()
  logEvent(`alarm '${alarm.name}' fired (scheduled for ${scheduled})`)
}

// These events wake the background script anyway, so logging them costs
// nothing extra. Window focus isn't logged: it would wake the background
// script every time the user switched apps.
browser.management.onEnabled.addListener((info) => logThemeChange('enabled', info))
browser.management.onDisabled.addListener((info) => logThemeChange('disabled', info))
browser.alarms.onAlarm.addListener(logAlarm)
browser.runtime.onConnect.addListener(logConnection)
browser.runtime.onMessage.addListener(handleLogMessage)
browser.commands.onCommand.addListener((command) => logEvent(`keyboard command: ${command}`))
browser.menus.onClicked.addListener((info) => logEvent(`Tools menu clicked: ${info.menuItemId}`))
// The background script is about to stop, so this may not finish saving
browser.runtime.onSuspend.addListener(() => logEvent('background script suspending'))

checkEnabledTheme('background script started').catch((err) => { console.log(err) })

if (typeof module !== 'undefined') {
  module.exports = {
    LOG_KEY,
    LOG_ENABLED_KEY,
    LAST_THEME_KEY,
    MAX_LOG_LINES,
    describeTheme,
    formatLogLine,
    logEvent,
    checkEnabledTheme,
    logThemeChange,
    enableLog,
    disableLog,
    clearLog,
    handleLogMessage,
    logConnection,
    logAlarm
  }
}
