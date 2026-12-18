# AdGuard Twitch VAFT

Experimental AdGuard adapter for stable VAFT from [ryanbr/TwitchAdSolutions](https://github.com/ryanbr/TwitchAdSolutions), published as a trusted custom filter with one JavaScript (`#%#`) rule.

## Compatibility

| AdGuard product | Status |
| --- | --- |
| Browser Extension 5.2+ on Chromium (MV3) | Supported. Enable **Allow user scripts** on the extension's Details page (Chrome 138+), or Developer mode on older Chrome. AdGuard runs the rule with `chrome.userScripts.execute` in the page's main world. |
| Browser Extension on Firefox (addons.mozilla.org build) | Not supported. To meet AMO policy the extension only runs JS rules that ship inside the extension or come from *User rules*; JS rules from custom filters are dropped. Use the upstream [userscript](https://github.com/ryanbr/TwitchAdSolutions/raw/master/vaft/vaft.user.js) instead. |
| AdGuard for Windows, Mac, Android | Expected to work as a trusted custom filter. Not yet tested. |
| AdGuard for Safari / iOS | Untested. JS rules there run through the Advanced Blocking extension. |

## Installation

1. Open AdGuard settings → Filters → Custom filters → Add custom filter.
2. Enter the following URL and mark the filter as trusted.
3. Disable other VAFT installations and reload Twitch.

https://raw.githubusercontent.com/lucasvhol/adguard-twitch-vaft/main/filter.txt

The URL becomes available after the first successful sync. The filter executes third-party JavaScript scoped to Twitch; subscribing as trusted opts into subsequent upstream updates.

## Updates

[GitHub Actions](https://github.com/lucasvhol/adguard-twitch-vaft/actions) checks stable upstream every 30 minutes with a single authenticated GitHub API call and exits early when the upstream commit for `vaft/vaft-ublock-origin.js` is unchanged. When it changes, the workflow downloads the commit-pinned script and license, converts the uBlock resource into a single AdGuard JavaScript rule, and validates it before publishing changed outputs. Validation parses the rule, then runs both the upstream script and the converted rule in a stubbed Twitch page, constructs Twitch's worker through the hooked `window.Worker`, and fails the build if the generated worker does not parse or contains different functions.

`! Version:` is the UTC build time (`YYYYMMDDHHMMSS`) and only increases when the filter body changes. AdGuard skips a custom filter download unless its version is higher than the installed one, so a rebuild with the same upstream commit (for example after a converter fix) still reaches subscribers. `! TimeUpdated:` carries the same build time. Failed builds leave the previous filter intact. Run the workflow manually with **force** to rebuild without an upstream change.

GitHub delays or drops scheduled runs under load, so updates can lag upstream by hours; AdGuard refresh adds further delay. GitHub also disables scheduled workflows in public repositories after 60 days without activity.

The converter avoids identifier mangling and compression because VAFT serializes functions into workers. The worker check does not establish browser injection timing, rule-size acceptance, or live Twitch playback compatibility. If AdGuard rejects the rule or playback breaks, disable it and report the issue.

See upstream.json for source revision, hash and internal version. Git history preserves previous builds; use a previous commit-pinned raw filter URL for rollback.

## License

MIT. Upstream copyright and license are retained in LICENSE and the distributed filter. All VAFT credit belongs to TwitchAdSolutions contributors.
