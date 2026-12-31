'use strict';

/**
 * Spotting browsers that erase saved games when they close. Pure helpers; js/app.js
 * gathers the facts and shows the result. Also loaded by the tests.
 *
 * No page can read that setting, so it is worked out from two things:
 *
 * 1. Chrome always says yes when an installed app asks to keep its data
 *    (navigator.storage.persist()), unless it is set to erase that data on close.
 *    A no from an installed app therefore gives the setting away before anything is
 *    lost. See persistent_storage_permission_context.cc in Chromium.
 * 2. Installing the app means the hub was opened before, so an installed app that
 *    starts with nothing stored was probably erased. That is weaker: a new computer
 *    with synced apps, or data cleared once on purpose, looks the same.
 */

const VISIT_KEY = 'arcade-hub-visit';
// Data that is still here in a new window this long after the first visit has
// outlived the browser being closed, near enough.
const VISIT_KEPT_MS = 12 * 60 * 60 * 1000;

/** Which browser this is, and whether it is on a computer. */
function saveBrowser(nav) {
  const ua = String(nav && nav.userAgent || '');
  const data = nav && nav.userAgentData;
  const brands = ((data && data.brands) || []).map(b => b.brand);
  const chromium = brands.includes('Chromium');
  const mobileUa = /android|iphone|ipad|ipod|mobile/i.test(ua);
  const computer = chromium
    ? !data.mobile && data.platform !== 'Android' && !mobileUa
    : !mobileUa;
  let name = 'other';
  if (brands.includes('Google Chrome')) name = 'chrome';
  else if (brands.includes('Microsoft Edge')) name = 'edge';
  else if (/firefox\//i.test(ua)) name = 'firefox';
  return { name, chromium, computer };
}

/**
 * What to tell the player, if anything.
 *   'likely' the browser is almost certainly set to erase saves
 *   'maybe'  saves may have been erased, or this may be a new computer
 *   ''       nothing to say
 *
 * @param {object} f
 * @param {{name: string, chromium: boolean, computer: boolean}} f.browser
 * @param {boolean} f.installed  running as an installed app
 * @param {boolean} f.fresh      nothing at all was stored when the hub opened
 * @param {boolean} f.kept       data from an earlier day was still here
 * @param {boolean} f.wasGranted storage was already marked to be kept when the hub opened
 * @param {boolean|null} f.granted the browser's answer now; null when it gave none
 */
function saveWarning(f) {
  if (!f.browser.computer || !f.browser.chromium || f.kept) return '';
  if (f.browser.name === 'chrome' && f.installed && f.granted === false) return 'likely';
  // Being marked to be kept outlives the data itself, so it shows an earlier visit too.
  if (f.fresh && (f.installed || f.wasGranted)) return 'maybe';
  return '';
}

/** Whether to add the quiet line about saves to a game's details. */
function saveTipNeeded(f) {
  if (!f.browser.computer || f.kept) return false;
  if (f.browser.name === 'chrome') return f.granted !== true;
  return f.browser.chromium || f.browser.name === 'firefox';
}

/**
 * Words for the notice. Chrome: support.google.com/chrome/answer/14114868. Edge:
 * "Manage cookies in Microsoft Edge" on support.microsoft.com. Both read Dec 2026.
 */
function saveHelp(kind, browser) {
  const name = { chrome: 'Chrome', edge: 'Edge', firefox: 'Firefox' }[browser.name] || 'your browser';
  const Name = name.charAt(0).toUpperCase() + name.slice(1);
  const steps = {
    chrome: [
      'Open a normal Chrome window. Click the three dots at the top right, then **Settings**.',
      'Click **Privacy and security**, then **Site settings**.',
      'Click **Additional content settings**, then **On-device site data**.',
      'Pick **Allow sites to save data on your device**.',
    ],
    edge: [
      'Open a normal Edge window. Click the three dots at the top right, then **Settings**.',
      'Click **Privacy, search, and services**, then **Clear browsing data**.',
      'Click **Choose what to clear every time you close the browser**.',
      'Turn off **Cookies and other site data**.',
    ],
    firefox: [
      'Open the Firefox menu at the top right, then **Settings**.',
      'Click **Privacy & Security** and find **Cookies and Site Data**.',
      'Untick **Delete cookies and site data when Firefox is closed**.',
    ],
  }[browser.name] || [
    'Open your browser\'s **Settings** and find the privacy page.',
    'Look for a setting that clears cookies or site data when the browser closes.',
    'Turn it off.',
  ];
  const text = {
    likely: {
      title: `${Name} looks set to erase your saved games`,
      body: `When you close ${name}, your worlds and progress will probably be lost. A quick change in ${name}'s settings stops that.`,
      after: 'Then close Arcade Hub and open it again. This message goes away once saves are safe.',
    },
    maybe: {
      title: 'Did your saved games disappear?',
      body: `If you've played on this computer before, ${name} may be erasing your games when it closes. If you're new here, you can skip this.`,
      after: 'New saves will stay after that.',
    },
    tip: {
      title: 'Keep your saved games safe',
      body: `Your games are saved in ${name}, on this computer. If ${name} is set to erase data when it closes, your progress goes too. Here's how to check.`,
      after: 'If it was already set that way, your saves are fine.',
    },
  }[kind];
  return { ...text, steps, grownUp: 'Kids: ask a grown-up to help with this.' };
}

// Node / test export (browser ignores)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { VISIT_KEY, VISIT_KEPT_MS, saveBrowser, saveWarning, saveTipNeeded, saveHelp };
}
