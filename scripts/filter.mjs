import assert from 'node:assert/strict';

// AdGuard compares custom filter versions as up to four dot-separated integers without
// leading zeros and skips the download unless the new one is strictly greater
// (AdguardBrowserExtension CustomFilterApi.isFilterNeedUpdate / utils/version.ts).
// Builds therefore carry a single-part UTC build stamp (YYYYMMDDHHMMSS), which stays
// comparable with every version published so far, and only bump it when the filter
// body changes, so rebuilds from converter fixes reach subscribers while no-op runs don't.
const VERSION = /^! Version: (\d+)$/m;
const VOLATILE = /^! (?:Version|TimeUpdated): .*$/gm;

export function stamp(date) {
    return date.toISOString().slice(0, 19).replace(/\D/g, '');
}

function nextVersion(previous, now) {
    const candidate = BigInt(stamp(now));
    const prior = previous ? BigInt(previous) : 0n;
    return String(candidate > prior ? candidate : prior + 1n);
}

const body = text => text.replace(VOLATILE, '');

/**
 * Assembles the filter list and decides its version.
 *
 * @param {object} input
 * @param {string} input.rule Converted AdGuard JS rule (single line).
 * @param {string} input.license Upstream license text.
 * @param {Record<string, string|number>} input.upstream Upstream metadata shown in the header.
 * @param {string|null} input.previous Previously published filter text, if any.
 * @param {Date} [input.now] Build time.
 * @returns {string} Filter text.
 */
export function buildFilter({ rule, license, upstream, previous, now = new Date() }) {
    assert.ok(!/[\r\n]/.test(rule), 'Rule must be a single line');
    const render = (version, updated) => [
        '! Title: AdGuard Twitch VAFT (experimental)',
        '! Description: Stable VAFT adapted for trusted AdGuard JavaScript filters.',
        '! Homepage: https://github.com/lucasvhol/adguard-twitch-vaft',
        '! Expires: 1 hour',
        '! Version: ' + version,
        '! TimeUpdated: ' + updated,
        '! Upstream commit: ' + upstream.commit,
        '! Upstream date: ' + upstream.date,
        '! Upstream SHA256: ' + upstream.sha256,
        '! VAFT internal version: ' + upstream.internalVersion,
        ...license.trimEnd().split(/\r?\n/).map(line => ('! ' + line).trimEnd()),
        rule, ''
    ].join('\n');

    const previousVersion = previous?.match(VERSION)?.[1] ?? null;
    const candidate = render('', '');
    if (previousVersion && previous && body(previous) === body(candidate)) return previous;
    return render(nextVersion(previousVersion, now), now.toISOString().replace(/\.\d{3}Z$/, 'Z'));
}
