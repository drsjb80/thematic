/* global browser, module */
// vim: ts=2 sw=2 expandtab

'use strict'

/**
 * Finds the default theme from a list of all themes.
 * Tries by name first, then by known Mozilla IDs, then returns the first built-in theme.
 * @param {Array} allThemes - Array of theme objects with id and name properties
 * @returns {Object} The default theme object, or undefined if not found
 */
function getDefaultTheme (allThemes) {
  let themes = allThemes.filter(info => info.name === 'Default')
  if (themes.length > 0) {
    console.log(themes[0])
    return themes[0]
  }

  themes = allThemes.filter(info => info.id === 'default-theme@mozilla.org')
  if (themes.length > 0) {
    console.log(themes[0])
    return themes[0]
  }

  // grab the first built-in theme
  for (const theme of allThemes) {
    if (isBuiltInTheme(theme)) {
      console.log(theme)
      return theme
    }
  }
  console.log('No default theme found!')
}

/**
 * Checks if a theme is a built-in theme (Mozilla or Thunderbird official).
 * Uses multiple heuristics to catch both existing and newly-added built-in themes:
 * 1. Theme ID ends with 'mozilla.org' (covers most Mozilla/Thunderbird built-ins)
 * 2. Theme ID matches a known legacy built-in ID
 * 3. Theme name matches a known built-in naming pattern (catches new system themes)
 * @param {Object} theme - Theme object with id and name properties
 * @returns {boolean} True if the theme is identified as built-in
 */
function isBuiltInTheme (theme) {
  // Check ID suffix (most common for mozilla-owned themes)
  if (theme.id.endsWith('mozilla.org')) {
    return true
  }

  // Check legacy ID (built-in theme that doesn't end in mozilla.org)
  if (theme.id === '{972ce4c6-7e08-4474-a285-3208198ce6fd}') {
    return true
  }

  // Check theme name pattern for newly-added system themes
  // Matches: "Default", "Light", "Dark", "Automatic", "System theme", etc.
  if (theme.name && /^(default|light|dark|automatic|system theme)/i.test(theme.name)) {
    return true
  }

  return false
}

/**
 * Checks if a theme is a built-in default theme (Mozilla or Thunderbird official).
 * DEPRECATED: Use isBuiltInTheme() instead. Kept for backwards compatibility.
 * @param {Object} theme - Theme object with an id property
 * @returns {boolean} True if the theme ID is in the list of default theme IDs
 */
function isDefaultTheme (theme) {
  return [
    'firefox-compact-dark@mozilla.org',
    'firefox-compact-light@mozilla.org',
    'default-theme@mozilla.org',
    'firefox-alpenglow@mozilla.org',
    'thunderbird-compact-dark@mozilla.org',
    'thunderbird-compact-light@mozilla.org',
    '{972ce4c6-7e08-4474-a285-3208198ce6fd}'
  ].includes(theme.id)
}

/**
 * Determines the current theme ID to use.
 * Priority: stored currentId > first user theme > default theme
 * @param {Object} c - Stored config with currentId property (empty object if not set)
 * @param {Array} userThemes - Array of user-installed theme objects
 * @param {Object} defaultTheme - The default theme object to fall back to
 * @returns {string} Theme ID to use as current
 */
function getCurrentId (c, userThemes, defaultTheme) {
  if (Object.keys(c).length !== 0) {
    return c.currentId
  }

  if (userThemes.length > 0) {
    console.log('Setting currentId to first user theme')
    return userThemes[0].id
  }

  console.log('Setting currentId to default theme')
  return defaultTheme.id
}

/**
 * Fetches all installed themes, categorizes them, and stores the data.
 * Separates Mozilla default themes from user-installed themes.
 * Filters out any themes with missing or blank names to prevent "blank theme" entries.
 * Updates the tools menu and sets the current theme if not already set.
 * An existing currentId is never overwritten.
 * @async
 */
async function buildThemes () {
  const allExtensions = await browser.management.getAll()
  let allThemes = allExtensions.filter(info => info.type === 'theme')
  // console.log(allThemes)

  // Filter out themes with missing or blank names to prevent blank entries in UI
  allThemes = allThemes.filter(theme => theme.name && theme.name.trim())

  const c = await browser.storage.local.get('currentId')
  const defaultTheme = getDefaultTheme(allThemes)
  const defaultThemes = allThemes.filter(theme => isBuiltInTheme(theme))
  const userThemes = allThemes.filter(theme => !isBuiltInTheme(theme))

  const themes = {
    defaultTheme,
    defaultThemes,
    userThemes
  }

  // Only store a currentId when none exists yet. Writing back the value we
  // read earlier could overwrite a newer one saved by rotate() in the meantime.
  if (typeof c.currentId === 'undefined') {
    themes.currentId = getCurrentId(c, userThemes, defaultTheme)
  }

  await browser.storage.local.set(themes)
  // Wait for the menu so queued checkbox updates find the item (see
  // queueStorageChange)
  await buildToolsMenu(themes)
}

/**
 * Checks if a theme is made by Mozilla (not a user-installed theme).
 * DEPRECATED: Use isBuiltInTheme() instead.
 * @param {Object} theme - Theme object with an id property
 * @returns {boolean} True if the theme ID ends with 'mozilla.org'
 */
function isMozillaTheme (theme) {
  return theme.id.endsWith('mozilla.org')
}

// Tail of the queue of pending theme tasks; see runInOrder()
let themeTaskQueue = Promise.resolve()

/**
 * Runs theme-changing tasks one at a time, in the order they were requested.
 * Under Manifest V3 the background script is an event page that Firefox stops
 * when idle. On wake from sleep the restart and any missed alarms can all fire
 * together; without this queue their storage reads and writes would interleave.
 * @param {Function} task - Async function to run once earlier tasks finish
 * @returns {Promise} Settles with the task's result
 */
function runInOrder (task) {
  const result = themeTaskQueue.then(task)
  // Keep the queue going even if this task fails
  themeTaskQueue = result.catch((err) => { console.log(err) })
  return result
}

function buildThemesHelper () {
  return runInOrder(buildThemes)
}

buildThemesHelper()

/*
async function asyncHelper(fn) {
  await fn()
}

asyncHelper(buildThemes)
*/

/**
 * Chooses the next theme index to switch to.
 * If random mode is enabled, picks a random theme (different from current).
 * Otherwise cycles to the next theme in order.
 * @async
 * @param {number} currentIndex - Index of the currently active theme
 * @param {Object} items - Object containing userThemes array
 * @returns {Promise<number>} Index of the next theme to activate
 */
async function chooseNext (currentIndex, items) {
  // With zero or one theme there is nothing else to pick. Returning early also
  // stops the random loop below from spinning forever looking for a new index.
  if (items.userThemes.length < 2) {
    return 0
  }

  const pref = await browser.storage.sync.get('random')
  if (pref.random) {
    let newIndex = currentIndex
    while (newIndex === currentIndex) {
      const a = Math.floor(Math.random() * items.userThemes.length)
      newIndex = a
    }
    return newIndex
  }
  return (currentIndex + 1) % items.userThemes.length
}

/**
 * Rotates to the next theme, respecting the random setting.
 * Enables the next theme; Firefox disables the previous one itself.
 * Logs errors if no themes are available or current theme is missing.
 * @async
 */
async function rotateOnce () {
  const items = await browser.storage.local.get()

  if (items.userThemes.length < 1) {
    console.log('No user themes found!')
    return
  }

  if (typeof items.currentId === 'undefined') {
    console.log('No current theme Id found!')
    return
  }

  const previousId = items.currentId
  console.log('From: ' + previousId)
  const previousIndex = items.userThemes.findIndex((t) => t.id === previousId)

  if (previousIndex === -1) {
    // this will get resolved below as 1 will be added to this :/
    console.log('User theme index not found')
  }

  // Don't disable the previous theme first: enabling a theme already replaces
  // the active one, and a gap with no theme enabled shows the default theme.

  const currentIndex = await chooseNext(previousIndex, items)
  const currentId = items.userThemes[currentIndex].id
  console.log('To: ' + currentId)

  await browser.storage.local.set({ currentId })
  await browser.management.setEnabled(currentId, true)
}

/**
 * Queues a rotation so overlapping requests (e.g. several alarms on wake)
 * run one after another instead of racing.
 * @returns {Promise} Settles when this rotation finishes
 */
function rotate () {
  return runInOrder(rotateOnce)
}

browser.alarms.onAlarm.addListener(rotate)

/**
 * Re-enables the stored current theme, undoing any popup hover preview.
 * @async
 */
async function restoreCurrentTheme () {
  const c = await browser.storage.local.get('currentId')
  if (typeof c.currentId === 'undefined') {
    return
  }
  await browser.management.setEnabled(c.currentId, true)
}

/**
 * Restores the current theme when the popup closes.
 * The popup previews themes on hover and can close without a mouseleave
 * (Escape, clicking elsewhere, hiding Firefox). The popup's own page is gone
 * by then, so the background script does the restore when the popup's
 * connection drops.
 * @param {Object} port - runtime.Port opened by the popup
 */
function handleConnect (port) {
  if (port.name !== 'popup') {
    return
  }
  port.onDisconnect.addListener(() => {
    // Errors are already logged by runInOrder
    return runInOrder(restoreCurrentTheme).catch(() => {})
  })
}

browser.runtime.onConnect.addListener(handleConnect)

/**
 * Starts the automatic theme rotation timer (Firefox only, not supported in Thunderbird).
 * Creates an alarm that triggers the rotate function periodically.
 * Safe to call when rotation is already running: the background script calls
 * this every time it starts, and it leaves a running alarm alone.
 * @async
 */
async function startRotation () {
  const info = await browser.runtime.getBrowserInfo()
  if (info.name !== 'Thunderbird') {
    const prefs = await browser.storage.sync.get(['auto', 'minutes'])
    // Saving an unchanged value still fires storage.onChanged, so skip it
    if (prefs.auto !== true) {
      await browser.storage.sync.set({ auto: true })
    }

    // Re-creating an alarm restarts its countdown. Under Manifest V3 the
    // background script restarts often, so recreating it every time would
    // keep pushing the next rotation back by a full interval.
    const minutes = rotationMinutes(prefs.minutes)
    const existing = await browser.alarms.get('rotate')
    if (!existing || existing.periodInMinutes !== minutes) {
      await browser.alarms.create('rotate', { periodInMinutes: minutes })
    }
  }
}

// Matches the interval the options page shows before it has been saved
const DEFAULT_MINUTES = 30

/**
 * Returns the stored rotation interval if it is valid, otherwise the default.
 * The interval is only stored once the options page is saved, so it can be
 * missing; it could also be out of range if storage was edited by hand.
 * @param {*} stored - Value read from storage.sync 'minutes'
 * @returns {number} Whole minutes between 1 and 999
 */
function rotationMinutes (stored) {
  const minutes = Number(stored)
  if (Number.isInteger(minutes) && minutes >= 1 && minutes <= 999) {
    return minutes
  }
  return DEFAULT_MINUTES
}

/**
 * Stops the automatic theme rotation timer (Firefox only, not supported in Thunderbird).
 * Clears any active alarm and updates the auto setting to false.
 * @async
 */
async function stopRotation () {
  const info = await browser.runtime.getBrowserInfo()
  if (info.name !== 'Thunderbird') {
    await browser.storage.sync.set({ auto: false })
    await browser.alarms.clear('rotate')
  }
}

browser.storage.sync.get('auto').then((pref) => {
  if (pref.auto) {
    startRotation().catch((err) => { console.log(err) })
  }
})

/**
 * Turns autoswitching on (switching theme right away) or off.
 * Shared by the keyboard shortcut, popup, Tools menu, and options page.
 * Does nothing on Thunderbird (autoswitching not supported).
 * @async
 * @param {boolean} on - True to start autoswitching, false to stop it
 */
async function setAutoswitching (on) {
  const info = await browser.runtime.getBrowserInfo()
  if (info.name === 'Thunderbird') {
    return // without this, rotate() below would still switch the theme once
  }
  if (on) {
    await startRotation()
    await rotate()
  } else {
    await stopRotation()
  }
}

/**
 * Flips autoswitching to the opposite of its stored setting.
 * @async
 */
async function toggleAutoswitching () {
  const pref = await browser.storage.sync.get('auto')
  await setAutoswitching(!pref.auto)
}

/**
 * Handles messages from the popup and options pages.
 * Supports 'Start rotation' and 'Stop rotation' commands.
 * Troubleshooting log requests are left to troubleshooting.js.
 * @param {Object} request - Message object with a 'message' property
 * @param {Object} sender - Info about the message sender
 * @param {Function} sendResponse - Callback to send a response back to sender
 */
function handleMessage (request, sender, sendResponse) {
  if (typeof request.troubleshooting !== 'undefined') {
    return // answered by troubleshooting.js; responding here would pre-empt it
  }
  console.log('Message from the popup or options script: ' + request.message)
  switch (request.message) {
    case 'Start rotation':
      setAutoswitching(true).catch((err) => { console.log(err) })
      sendResponse({ response: 'OK' })
      break
    case 'Stop rotation':
      setAutoswitching(false).catch((err) => { console.log(err) })
      sendResponse({ response: 'OK' })
      break
    default:
      console.log('Unknown message received')
      sendResponse({ response: 'Not OK' })
      break
  }
}

browser.runtime.onMessage.addListener(handleMessage)

/**
 * Handles keyboard shortcut commands.
 * Supported commands:
 * - 'Switch to default theme': Switches to the default theme and stops auto-rotation
 * - 'Rotate to next theme': Manually rotates to the next theme
 * - 'Toggle autoswitching': Enables/disables automatic theme rotation
 * @async
 * @param {string} command - The command name to execute
 */
async function commands (command) {
  switch (command) {
    case 'Switch to default theme':
      try {
        const c = await browser.storage.local.get('defaultTheme')
        const defaultTheme = c.defaultTheme
        await browser.storage.local.set({ currentId: defaultTheme.id })
        browser.management.setEnabled(defaultTheme.id, true)
        await stopRotation()
      } catch (error) {
        console.log(error.message)
      }
      break
    case 'Rotate to next theme':
      await rotate()
      break
    case 'Toggle autoswitching':
      try {
        await toggleAutoswitching()
      } catch (error) {
        console.log(error.message)
      }
      break
    default:
      console.log(`${command} not recognized`)
      break
  }
}

async function commandsHelper (command) {
  await commands(command)
}

browser.commands.onCommand.addListener(commandsHelper)

/**
 * Creates a single menu item for a theme in the Tools menu.
 * @param {Object} theme - Theme object with id and name properties
 */
function buildToolsMenuItem (theme) {
  browser.menus.create({
    id: theme.id,
    type: 'normal',
    title: theme.name,
    contexts: ['tools_menu']
  })
}

// Menu item ID for the autoswitching checkbox, distinct from theme IDs
const AUTOSWITCH_MENU_ID = 'thematic-autoswitch'

/**
 * Builds the Tools menu with theme options.
 * Shows user themes first, then a separator, then default themes, then
 * a separator and the autoswitching checkbox. The last two are left out on
 * Thunderbird (autoswitching not supported).
 * @async
 * @param {Object} themes - Object with userThemes and defaultThemes arrays
 */
async function buildToolsMenu (themes) {
  await browser.menus.removeAll()

  if (themes.userThemes.length !== 0) {
    for (const theme of themes.userThemes) {
      buildToolsMenuItem(theme)
    }

    browser.menus.create({
      type: 'separator',
      contexts: ['tools_menu']
    })
  }

  for (const theme of themes.defaultThemes) {
    buildToolsMenuItem(theme)
  }

  const info = await browser.runtime.getBrowserInfo()
  if (info.name === 'Thunderbird') {
    return
  }

  const pref = await browser.storage.sync.get('auto')
  browser.menus.create({
    type: 'separator',
    contexts: ['tools_menu']
  })
  browser.menus.create({
    id: AUTOSWITCH_MENU_ID,
    type: 'checkbox',
    title: browser.i18n.getMessage('autoswitchlabel'),
    checked: pref.auto === true,
    contexts: ['tools_menu']
  })
}

/**
 * Keeps the Tools menu checkbox in step when autoswitching is changed from
 * somewhere else (popup, keyboard shortcut, or options page).
 * @async
 * @param {Object} changes - storage.StorageChange objects keyed by name
 * @param {string} areaName - Storage area that changed
 */
async function handleStorageChange (changes, areaName) {
  if (areaName !== 'sync' || !('auto' in changes)) {
    return
  }
  const info = await browser.runtime.getBrowserInfo()
  if (info.name === 'Thunderbird') {
    return // no autoswitching checkbox there
  }
  await browser.menus.update(AUTOSWITCH_MENU_ID, { checked: changes.auto.newValue === true })
}

/**
 * Runs handleStorageChange in the theme task queue, after any menu rebuild.
 * The background script rebuilds the Tools menu each time it starts, and a
 * checkbox update arriving mid-rebuild fails because the item doesn't
 * exist yet.
 * @param {Object} changes - storage.StorageChange objects keyed by name
 * @param {string} areaName - Storage area that changed
 * @returns {Promise} Settles when the change has been handled
 */
function queueStorageChange (changes, areaName) {
  // Errors are already logged by runInOrder
  return runInOrder(() => handleStorageChange(changes, areaName)).catch(() => {})
}

browser.storage.onChanged.addListener(queueStorageChange)

function extensionInstalled (info) {
  if (info.type === 'theme') {
    buildThemesHelper()
  }
}
browser.management.onInstalled.addListener(extensionInstalled)
browser.management.onUninstalled.addListener(extensionInstalled)

/**
 * Handles Tools menu clicks: the autoswitching checkbox or a theme.
 * @param {Object} info - menus.OnClickData for the clicked item
 * @returns {Promise} Settles when the click has been handled
 */
function handleMenuClick (info) {
  console.log(info)
  if (info.menuItemId === AUTOSWITCH_MENU_ID) {
    // info.checked is the checkbox's new state
    return setAutoswitching(info.checked).catch((err) => { console.log(err) })
  }
  const currentId = info.menuItemId
  return browser.storage.local.set({ currentId }).then(() => {
    return browser.management.setEnabled(currentId, true)
  }).catch((err) => { console.log(err) })
}

browser.menus.onClicked.addListener(handleMenuClick)

if (typeof module !== 'undefined') {
  module.exports = {
    isBuiltInTheme,
    isDefaultTheme,
    isMozillaTheme,
    chooseNext,
    getCurrentId,
    getDefaultTheme,
    buildToolsMenuItem,
    buildToolsMenu,
    buildThemes,
    stopRotation,
    startRotation,
    rotate,
    handleMessage,
    commands,
    restoreCurrentTheme,
    handleConnect,
    rotationMinutes,
    setAutoswitching,
    toggleAutoswitching,
    handleMenuClick,
    handleStorageChange,
    queueStorageChange
  }
}
