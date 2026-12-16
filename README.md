# AdGuard Twitch VAFT

Experimental AdGuard Browser Extension adapter for stable VAFT from [ryanbr/TwitchAdSolutions](https://github.com/ryanbr/TwitchAdSolutions).

## Installation

Requires AdGuard Browser Extension 5.2+ with custom JavaScript support. In Chromium, enable **Allow user scripts** in the extension's Details page.

1. Open AdGuard settings → Filters → Custom filters → Add custom filter.
2. Enter the following URL and mark the filter as trusted.
3. Disable other VAFT installations and reload Twitch.

https://raw.githubusercontent.com/lucasvhol/adguard-twitch-vaft/main/filter.txt

The URL becomes available after the first successful sync. The filter executes third-party JavaScript scoped to Twitch; subscribing as trusted opts into subsequent upstream updates.

## Updates

[GitHub Actions](https://github.com/lucasvhol/adguard-twitch-vaft/actions) checks stable upstream every 30 minutes with a single authenticated GitHub API call and exits early when the upstream commit for `vaft/vaft-ublock-origin.js` is unchanged. When it changes, the workflow downloads the commit-pinned script and license, converts the uBlock resource into a single AdGuard JavaScript rule, and validates syntax before publishing changed outputs. Failed builds leave the previous filter intact. Run the workflow manually with **force** to rebuild without an upstream change.

GitHub delays or drops scheduled runs under load, so updates can lag upstream by hours; AdGuard refresh adds further delay. GitHub also disables scheduled workflows in public repositories after 60 days without activity.

The converter avoids identifier mangling and compression because VAFT serializes functions into workers. Syntax validation does not establish browser injection timing, rule-size acceptance, or live Twitch playback compatibility. If AdGuard rejects the rule or playback breaks, disable it and report the issue.

See upstream.json for source revision, hash and internal version. Git history preserves previous builds; use a previous commit-pinned raw filter URL for rollback.

## License

MIT. Upstream copyright and license are retained in LICENSE and the distributed filter. All VAFT credit belongs to TwitchAdSolutions contributors.
