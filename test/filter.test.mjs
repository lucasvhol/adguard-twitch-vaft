import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFilter, stamp } from '../scripts/filter.mjs';

const input = {
    rule: 'twitch.tv#%#(function(){})();',
    license: 'MIT License\n\nCopyright (c) 2020-present TwitchAdSolutions Contributors\n',
    upstream: { commit: 'a'.repeat(40), date: '2026-12-16T05:27:58Z', sha256: 'b'.repeat(64), internalVersion: 227 },
    previous: null
};
const version = text => text.match(/^! Version: (\d+)$/m)[1];

test('version is a single integer AdGuard can compare (no leading zeros, no separators)', () => {
    const filter = buildFilter({ ...input, now: new Date('2026-01-02T03:04:05Z') });
    assert.equal(version(filter), '20260102030405');
    assert.match(filter, /^! TimeUpdated: 2026-01-02T03:04:05Z$/m);
    assert.ok(filter.endsWith(input.rule + '\n'));
    assert.ok(!/ $/m.test(filter), 'no trailing whitespace');
});

test('unchanged body keeps the published file byte-for-byte', () => {
    const first = buildFilter({ ...input, now: new Date('2026-01-02T03:04:05Z') });
    assert.equal(buildFilter({ ...input, previous: first, now: new Date('2026-02-01T00:00:00Z') }), first);
});

test('a rebuild with a changed rule but the same upstream commit gets a higher version', () => {
    const first = buildFilter({ ...input, now: new Date('2026-01-02T03:04:05Z') });
    const second = buildFilter({ ...input, rule: input.rule + ';', previous: first, now: new Date('2026-01-02T04:00:00Z') });
    assert.ok(BigInt(version(second)) > BigInt(version(first)));
});

test('version never goes backwards, even with a skewed clock or the legacy upstream-date scheme', () => {
    const legacy = '! Version: 20261216052758\n' + input.rule + '\n';
    const next = buildFilter({ ...input, previous: legacy, now: new Date('2026-12-16T05:00:00Z') });
    assert.equal(version(next), '20261216052759');
    assert.equal(stamp(new Date('2026-12-16T05:00:00.999Z')), '20261216050000');
});
