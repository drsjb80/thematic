# Thematic

[![Test](https://github.com/drsjb80/thematic/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/drsjb80/thematic/actions/workflows/test.yml)

Easily switch between themes in Firefox and Thunderbird. This extension allows you to switch between installed themes via keyboard shortcuts or automatically rotate through themes at a customizable interval. You can also enable random theme selection for unpredictable variety.

**Note:** Autoswitching is not supported in Thunderbird.

## Installation

- **Firefox**: [Install from Mozilla Add-ons](https://addons.mozilla.org/en-US/firefox/addon/personaswitcher/)
- **Thunderbird**: [Install from Thunderbird Add-ons](https://addons.thunderbird.net/en-US/thunderbird/addon/thematic/)

## Keyboard Shortcuts

- **Alt+Shift+D** - Switch to default theme
- **Alt+Shift+R** - Rotate to next theme
- **Alt+Shift+A** - Toggle autoswitching
- **Alt+Shift+T** - Open the Thematic popup (hover a theme to preview it, click to choose it)

These shortcuts can be customized in Firefox's extension settings (about:addons).

## Features & Configuration

Open the **Options** page to configure:

- **Autoswitching** - Automatically rotate themes at a set interval
- **Interval** - How many minutes between theme changes (default: 30)
- **Random Mode** - Select themes randomly instead of cycling through in order

When autoswitching is enabled, themes rotate based on your interval setting. When disabled, use keyboard shortcuts to manually switch themes.

### The Thematic popup

Click the Thematic toolbar button, or press **Alt+Shift+T**, to open the popup:

- **Preview themes** - Hover over a theme to try it out; your current theme comes back when you move away or close the popup
- **Choose a theme** - Click a theme to make it your current one
- **Keyboard** - Use the **↑** and **↓** arrow keys to move through the themes (previewing each one), **Return** to choose the highlighted theme, and **Escape** to close the popup without changing anything
- **Autoswitch themes** - Tick the checkbox at the top to turn autoswitching on or off

### The Tools menu

Your themes are also listed in the **Tools → Thematic** menu. In Firefox, there is an **Autoswitch themes** checkbox at the bottom. Turning autoswitching on or off anywhere (popup, Tools menu, keyboard shortcut, or Options page) keeps all of them in step.

The Tools menu can't preview themes as you point at them; use the popup for that.

## Using Thematic with Firefox Sync

If you use Firefox Sync with **Add-ons** turned on, Firefox copies which themes are turned on and off between your computers. Because Thematic changes themes often, your other computers keep receiving those changes, and Firefox can end up showing the **Default** theme instead of the theme Thematic chose. This is most noticeable after waking a computer from sleep or coming back to it after a while, which is when Sync catches up.

To keep each computer's theme independent while still syncing your add-ons:

1. Type `about:config` in the address bar and accept the warning.
2. Search for `services.sync.addons.ignoreUserEnabledChanges`.
3. Set it to `true`. If it doesn't exist, create it as a **Boolean** and set it to `true`.
4. Do the same on each computer that uses Firefox Sync. If Sync's **Settings** option is turned on, Firefox may copy this setting to your other computers for you, but check each one to be sure.

This tells Firefox Sync to ignore add-ons being turned on or off on your other computers. Be aware that it applies to **all** add-ons, not just themes: turning an extension off on one computer will no longer turn it off on the others. Installing and removing add-ons still syncs as before.

If you'd rather not change `about:config`, you can instead turn off **Add-ons** in Firefox's **Settings → Sync**.

## Reporting Problems

If your theme changes when you don't expect it to, a troubleshooting log helps find out why:

1. Open Thematic's **Options** page and tick **Keep a troubleshooting log**.
2. Keep using Firefox until the problem happens again.
3. Back on the Options page, click **Copy log**, and paste it into a [new issue](https://github.com/drsjb80/thematic/issues) along with what you saw.

The log records theme changes and what triggered them (rotation timer, popup, keyboard shortcut, Tools menu), with times, plus your Thematic and Firefox versions when copied. It is kept only on your computer and is never sent anywhere; you choose what to paste. Unticking the box deletes it, and **Clear log** empties it while leaving logging on.

## Using Firefox Themes in Thunderbird

Thunderbird doesn't have its own theme system, but you can install Firefox themes in Thunderbird using one of these methods:

### Method 1: BrowseInTab Add-on (Recommended)

1. Install [BrowseInTab](https://addons.thunderbird.net/en-us/thunderbird/addon/browseintab/) in Thunderbird
2. Open a Firefox theme URL in Thunderbird's browser tab
3. Click "Download file" (ignore the "Download Firefox" prompt)
4. Thunderbird automatically recognizes and installs it as a theme

<img src="install3.png">

### Method 2: Manual Download

1. Find the Firefox theme you want
2. Right-click "Install Theme" and copy the link
3. Use curl, wget, or another browser to download the `.xpi` file locally
4. In Thunderbird, go to **Tools → Extensions and Themes**
5. Click the settings icon and select **Install Add-on From File...**
6. Select the downloaded `.xpi` file

<img src="install2.png">

**Note:** Thunderbird may require a restart to recognize newly installed themes.

<img src="install1.png">
