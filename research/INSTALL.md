# Enclave public application

The installable build is the contents of a new directory produced by `python3 scripts/public_site.py public/enclave`. Serve it over HTTPS at `/enclave/`. The development preview and single-file inspection copy do not register a worker.

## Updating the app

Rebuild and publish the entire directory together with every screened release. The script pins 24 public files by SHA-256, including the index, screened study notes, executable assets, icons and fonts. New hashes or worker logic cause a new version of `sw.js`. The browser verifies every response before replacing the current release. An interrupted download leaves the prior copy active. The timestamp in the header is the screening snapshot time, independent of when the page was opened.

The app checks for a new deployment on returning to a visible page, reconnecting and each hour while visible. A successful upgrade reloads the current route. Saved record URLs and category identifiers remain in local storage. A record that leaves the current release is excluded from the briefing and exports. Clearing site data can remove local preferences and offline copies. An installed app and the browser can have separate storage.

Research alerts require an explicit opt-in. The device compares the current published URL set with the prior set on opening or upgrading. The notification is generic. There is no subscription endpoint, external messaging service or background push. Turning alerts off removes the comparison set. External publications, RSS and registry websites require network access.

## Checking a release

Run `node --test tests/*.test.cjs` and `python3 -m unittest discover -s tests`. Serve the generated directory using `python3 tests/serve_public.py`. With a disposable local build, run `node tests/public-site.mjs`, followed by `node tests/public-site.mjs --desktop` on an isolated desktop with Chrome and a display. Use `xvfb-run -a` for the desktop command on a Linux runner without a display. The first command temporarily changes only the test server's generated files to verify rejection, upgrade and rollback. The desktop command installs, opens and removes the app in a temporary Chrome profile.

After publication use `--live` on both browser commands and run `python3 tests/site_links.py --live`. These checks only read the HTTPS site. For physical-device signoff, use the instructions in Download the App on iPhone, iPad, Android phone and tablet. Open the home-screen icon, wait for Offline ready, save a record and category, reopen offline, then reconnect after a new release. Check that the research timestamp reflects that release and that saved selections remain. Validate permission refusal and opt-out on a device that supports notifications.

## Rollback

Restore only the prior public `enclave/` directory. For a return to a version without an app worker, also publish `scripts/retire_enclave.js` at `/enclave/sw.js`. Leave that file available for returning offline users. It unregisters this scope and deletes only this app's versioned caches. Returning clients must reconnect to receive the rollback. Keep all unrelated website paths intact. For rollback to a previous installable release restore its complete package, including its matching worker. Verify the live files and browser behavior again.
