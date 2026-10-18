// vim: ts=2 sw=2 expandtab
/* global browser, module */

'use strict'

// this isn't called until popup clicked for the first time and it
// disappears every time the popup disappears.

// Let the background script know when this popup closes, so it can restore
// the current theme. Hovering previews themes, and the popup can close
// without a mouseleave (Escape, clicking elsewhere, hiding Firefox), which
// would otherwise leave the previewed theme applied.
browser.runtime.connect({ name: 'popup' })

/**
 * Re-applies the stored current theme, undoing any hover preview.
 * Reads storage fresh because a rotation may have run while the popup was open.
 * @async
 */
async function restoreCurrentTheme () {
  const c = await browser.storage.local.get('currentId')
  if (typeof c.currentId !== 'undefined') {
    await browser.management.setEnabled(c.currentId, true)
  }
}

/**
 * Makes a theme the current one, then closes the popup.
 * @async
 * @param {string} themeId - ID of the chosen theme
 */
async function chooseTheme (themeId) {
  console.log('Setting currentId to: ' + themeId)
  await browser.storage.local.set({ currentId: themeId })
  await browser.management.setEnabled(themeId, true)
  window.close()
}

/**
 * Creates a popup entry that previews its theme on hover and chooses it on click.
 * @param {Object} theme - Theme object with id and name properties
 * @returns {Object} The new menu item element
 */
function buildMenuItem (theme) {
  const newChoice = document.createElement('div')
  newChoice.setAttribute('id', theme.id)
  newChoice.setAttribute('class', 'button')
  newChoice.textContent = theme.name
  newChoice.addEventListener('mouseenter', () => {
    browser.management.setEnabled(theme.id, true).catch(console.log)
  })
  // Only theme entries respond to clicks, so clicking the divider or empty
  // space can't store a blank currentId.
  newChoice.addEventListener('click', () => {
    chooseTheme(theme.id).catch(console.log)
  })
  return newChoice
}

/**
 * Fills the popup with user themes, a divider, then the built-in themes.
 * @async
 */
async function buildPopup () {
  const items = await browser.storage.local.get()
  const currentDiv = document.getElementById('popup-content')
  currentDiv.addEventListener('mouseleave', () => {
    restoreCurrentTheme().catch(console.log)
  })

  while (currentDiv.firstChild) {
    currentDiv.removeChild(currentDiv.firstChild)
  }

  if (typeof items.userThemes !== 'undefined' && items.userThemes.length > 0) {
    for (const theme of items.userThemes) {
      currentDiv.appendChild(buildMenuItem(theme))
    }
    currentDiv.appendChild(document.createElement('hr'))
  }

  if (typeof items.defaultThemes !== 'undefined') {
    for (const theme of items.defaultThemes) {
      currentDiv.appendChild(buildMenuItem(theme))
    }
  }
}

/**
 * Sets up the autoswitching checkbox at the top of the popup.
 * Changing it asks the background script to start or stop rotation, the same
 * messages the options page sends. Hidden in Thunderbird, which doesn't
 * support autoswitching.
 * @async
 */
async function setUpAutoswitchToggle () {
  const row = document.getElementById('autoswitch-row')
  const checkbox = document.getElementById('autoswitch')
  const label = document.getElementById('autoswitchlabel')

  const info = await browser.runtime.getBrowserInfo()
  if (info.name === 'Thunderbird') {
    row.hidden = true
    return
  }

  label.textContent = browser.i18n.getMessage('autoswitchlabel')
  const pref = await browser.storage.sync.get('auto')
  checkbox.checked = pref.auto === true
  checkbox.addEventListener('change', () => {
    const message = checkbox.checked ? 'Start rotation' : 'Stop rotation'
    browser.runtime.sendMessage({ message }).catch(console.log)
  })
}

buildPopup().catch(console.log)
setUpAutoswitchToggle().catch(console.log)

if (typeof module !== 'undefined') {
  module.exports = {
    restoreCurrentTheme,
    chooseTheme,
    buildMenuItem,
    buildPopup,
    setUpAutoswitchToggle
  }
}
