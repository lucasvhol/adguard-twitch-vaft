import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { convert, extractSource } from './convert.mjs';

const repo = 'ryanbr/TwitchAdSolutions';
const path = 'vaft/vaft-ublock-origin.js';
const api = 'https://api.github.com/repos/' + repo;
const headers = { 'User-Agent': 'adguard-twitch-vaft-sync', Accept: 'application/vnd.github+json' };
// Public upstream uses an unauthenticated API request; no repository token is sent.
async function get(url, options = {}) {
    const response = await fetch(url, { ...options, signal: AbortSignal.timeout(45000) });
    if (!response.ok) throw new Error('HTTP ' + response.status + ' for ' + url);
    return response;
}

const commits = await (await get(api + '/commits?sha=master&path=' + path + '&per_page=1', { headers })).json();
const commit = commits[0];
assert.match(commit?.sha || '', /^[a-f0-9]{40}$/);
const base = 'https://raw.githubusercontent.com/' + repo + '/' + commit.sha + '/';
const [resource, license] = await Promise.all([
    get(base + path).then(r => r.text()),
    get(base + 'LICENSE').then(r => r.text())
]);
assert.match(license, /^MIT License\b/);
assert.match(license, /Copyright.*TwitchAdSolutions Contributors/);
const source = extractSource(resource);
const hash = createHash('sha256').update(resource).digest('hex');
const version = source.match(/\bourTwitchAdSolutionsVersion\s*=\s*(\d+)/)[1];
const rule = await convert(resource);
const filter = [
    '! Title: AdGuard Twitch VAFT (experimental)',
    '! Description: Stable VAFT adapted for trusted AdGuard JavaScript filters.',
    '! Homepage: https://github.com/lucasvhol/adguard-twitch-vaft',
    '! Expires: 1 hour',
    '! Version: ' + commit.commit.committer.date.replace(/\D/g, ''),
    '! Upstream commit: ' + commit.sha,
    '! Upstream SHA256: ' + hash,
    '! VAFT internal version: ' + version,
    ...license.trimEnd().split(/\r?\n/).map(line => '! ' + line),
    rule, ''
].join('\n');
const manifest = JSON.stringify({
    repository: repo, path, commit: commit.sha,
    source_url: base + path, source_sha256: hash, internal_version: Number(version),
    upstream_date: commit.commit.committer.date,
    upstream_message: commit.commit.message,
    rule_bytes: Buffer.byteLength(rule),
    filter_sha256: createHash('sha256').update(filter).digest('hex')
}, null, 2) + '\n';

for (const [file, content] of [['filter.txt', filter], ['upstream.json', manifest], ['LICENSE', license]]) {
    const old = await readFile(file, 'utf8').catch(error => {
        if (error.code !== 'ENOENT') throw error;
        return null;
    });
    if (old !== content) await writeFile(file, content);
}
console.log('Validated VAFT ' + version + ' at ' + commit.sha + ' (' + Buffer.byteLength(rule) + ' rule bytes)');
