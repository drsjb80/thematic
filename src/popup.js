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

// Theme entries in display order, as { element, themeId }. The arrow keys
// move through these, skipping the divider.
let menuEntries = []

// Index into menuEntries of the highlighted entry, or -1 for none
let highlightedIndex = -1

// The current theme when the popup opened; the arrow keys start from it
let startingThemeId

/**
 * Turns an entry's highlight on or off, for both the eye and screen readers.
 * @param {Object} element - A theme entry element
 * @param {boolean} on - True to highlight it
 */
function setHighlighted (element, on) {
  element.setAttribute('class', on ? 'button highlighted' : 'button')
  element.setAttribute('aria-selected', on ? 'true' : 'false')
}

/**
 * Highlights an entry, scrolls it into view, and previews its theme.
 * Used by both the arrow keys and the pointer, so they share one highlight.
 * @param {number} index - Index into menuEntries
 */
function highlightEntry (index) {
  if (highlightedIndex !== -1) {
    setHighlighted(menuEntries[highlightedIndex].element, false)
  }
  highlightedIndex = index
  const entry = menuEntries[index]
  setHighlighted(entry.element, true)
  entry.element.scrollIntoView({ block: 'nearest' })
  browser.management.setEnabled(entry.themeId, true).catch(console.log)
}

/**
 * Removes the highlight, if any.
 */
function clearHighlight () {
  if (highlightedIndex !== -1) {
    setHighlighted(menuEntries[highlightedIndex].element, false)
    highlightedIndex = -1
  }
}

/**
 * Works out which entry an arrow key moves to, wrapping at either end.
 * With nothing highlighted yet, it starts from the current theme, so the
 * down arrow goes to the next theme in the same order rotation uses.
 * @param {number} step - 1 for down, -1 for up
 * @returns {number} Index into menuEntries
 */
function nextIndex (step) {
  let start = highlightedIndex
  if (start === -1) {
    start = menuEntries.findIndex(entry => entry.themeId === startingThemeId)
  }
  if (start === -1) {
    return step === 1 ? 0 : menuEntries.length - 1
  }
  return (start + step + menuEntries.length) % menuEntries.length
}

/**
 * Up and down arrows move the highlight; Return chooses the highlighted theme.
 * Escape needs no handling: it closes the popup, and the background script
 * then restores the current theme.
 * @param {Object} event - The keydown event
 */
function handleKeydown (event) {
  if (menuEntries.length === 0) {
    return
  }
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault() // don't also scroll the popup
    const step = event.key === 'ArrowDown' ? 1 : -1
    highlightEntry(nextIndex(step))
  } else if (event.key === 'Enter' && highlightedIndex !== -1) {
    event.preventDefault()
    chooseTheme(menuEntries[highlightedIndex].themeId).catch(console.log)
  }
}

/**
 * Creates a popup entry that chooses its theme on click.
 * buildPopup adds the hover preview, which needs the entry's position.
 * @param {Object} theme - Theme object with id and name properties
 * @returns {Object} The new menu item element
 */
function buildMenuItem (theme) {
  const newChoice = document.createElement('div')
  newChoice.setAttribute('id', theme.id)
  newChoice.setAttribute('class', 'button')
  newChoice.setAttribute('role', 'option')
  newChoice.setAttribute('aria-selected', 'false')
  newChoice.textContent = theme.name
  // Only theme entries respond to clicks, so clicking the divider or empty
  // space can't store a blank currentId.
  newChoice.addEventListener('click', () => {
    chooseTheme(theme.id).catch(console.log)
  })
  return newChoice
}

/**
 * Adds an entry to the popup and lets hovering it highlight and preview it.
 * @param {Object} container - The popup-content element
 * @param {Object} theme - Theme object with id and name properties
 */
function addEntry (container, theme) {
  const element = buildMenuItem(theme)
  const index = menuEntries.length
  menuEntries.push({ element, themeId: theme.id })
  element.addEventListener('mouseenter', () => {
    highlightEntry(index)
  })
  container.appendChild(element)
}

/**
 * Fills the popup with user themes, a divider, then the built-in themes.
 * @async
 */
async function buildPopup () {
  const items = await browser.storage.local.get()
  const currentDiv = document.getElementById('popup-content')
  currentDiv.setAttribute('role', 'listbox')
  currentDiv.addEventListener('mouseleave', () => {
    clearHighlight()
    restoreCurrentTheme().catch(console.log)
  })

  while (currentDiv.firstChild) {
    currentDiv.removeChild(currentDiv.firstChild)
  }
  menuEntries = []
  highlightedIndex = -1
  startingThemeId = items.currentId

  if (typeof items.userThemes !== 'undefined' && items.userThemes.length > 0) {
    for (const theme of items.userThemes) {
      addEntry(currentDiv, theme)
    }
    currentDiv.appendChild(document.createElement('hr'))
  }

  if (typeof items.defaultThemes !== 'undefined') {
    for (const theme of items.defaultThemes) {
      addEntry(currentDiv, theme)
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
document.addEventListener('keydown', handleKeydown)

if (typeof module !== 'undefined') {
  module.exports = {
    restoreCurrentTheme,
    chooseTheme,
    buildMenuItem,
    buildPopup,
    setUpAutoswitchToggle,
    handleKeydown
  }
}
