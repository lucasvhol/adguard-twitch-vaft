import { createHash } from 'node:crypto';
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import assert from 'node:assert/strict';

const repo = 'ryanbr/TwitchAdSolutions';
const branch = 'master';
const path = 'vaft/vaft-ublock-origin.js';
const api = 'https://api.github.com/repos/' + repo;
const sha40 = /^[a-f0-9]{40}$/;

// GITHUB_TOKEN raises the API limit from 60 req/h per shared runner IP to 1,000 req/h per repo.
// It is only ever sent to api.github.com.
const token = process.env.GITHUB_TOKEN;
const headers = {
    'User-Agent': 'adguard-twitch-vaft-sync',
    'X-GitHub-Api-Version': '2022-11-28',
    ...(token && { Authorization: 'Bearer ' + token })
};

const RETRIES = 4;
function retryable(response) {
    if (response.status === 429 || response.status >= 500) return true;
    return response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0';
}
function backoff(response, attempt) {
    const after = Number(response?.headers.get('retry-after'));
    if (after > 0) return Math.min(after, 60) * 1000;
    const reset = Number(response?.headers.get('x-ratelimit-reset'));
    if (reset > 0) return Math.min(Math.max(reset * 1000 - Date.now(), 1000), 60000);
    return 2 ** attempt * 1000;
}

async function get(url, accept = 'application/vnd.github+json') {
    for (let attempt = 0; ; attempt++) {
        let response, failure;
        try {
            response = await fetch(url, { headers: { ...headers, Accept: accept }, signal: AbortSignal.timeout(30000) });
        } catch (error) {
            failure = error; // network error or timeout
        }
        if (response?.ok) return response;
        if (attempt >= RETRIES || !(failure || retryable(response))) {
            throw failure ?? new Error('HTTP ' + response.status + ' for ' + url + ': '
                + (await response.text()).slice(0, 300));
        }
        await response?.body?.cancel();
        const wait = backoff(response, attempt);
        console.warn('Retrying ' + url + ' in ' + wait + ' ms (attempt ' + (attempt + 1) + '/' + RETRIES + ')');
        await sleep(wait);
    }
}

const json = url => get(url).then(r => r.json());
// Content API (authenticated) instead of raw.githubusercontent.com, which is rate limited per IP.
const raw = (file, ref) => get(api + '/contents/' + file + '?ref=' + ref, 'application/vnd.github.raw+json').then(r => r.text());

async function resolveCommit(pinned) {
    if (pinned) {
        assert.match(pinned, sha40, 'UPSTREAM_SHA must be a full commit SHA');
        return json(api + '/commits/' + pinned);
    }
    const [commit] = await json(api + '/commits?sha=' + branch + '&path=' + encodeURIComponent(path) + '&per_page=1');
    assert.match(commit?.sha || '', sha40, 'Upstream commit lookup returned no SHA');
    return commit;
}

async function readCurrent() {
    try {
        return JSON.parse(await readFile('upstream.json', 'utf8'));
    } catch (error) {
        if (error.code === 'ENOENT') return {};
        throw error;
    }
}

async function output(values) {
    const lines = Object.entries(values).map(([key, value]) => key + '=' + value).join('\n') + '\n';
    if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, lines);
    else process.stdout.write(lines);
}

// --check: cheap change detection without loading the converter dependencies.
if (process.argv.includes('--check')) {
    const [commit, current] = await Promise.all([resolveCommit(), readCurrent()]);
    const changed = commit.sha !== current.commit;
    console.log(changed
        ? 'Upstream changed: ' + (current.commit || 'none') + ' -> ' + commit.sha
        : 'Upstream unchanged at ' + commit.sha);
    await output({ changed, sha: commit.sha });
    process.exit(0);
}

const { convert, extractSource } = await import('./convert.mjs');
const { buildFilter } = await import('./filter.mjs');
const { verifyConversion } = await import('./verify.mjs');
const commit = await resolveCommit(process.env.UPSTREAM_SHA);
const [resource, license] = await Promise.all([raw(path, commit.sha), raw('LICENSE', commit.sha)]);
assert.match(license, /^MIT License\b/);
assert.match(license, /Copyright.*TwitchAdSolutions Contributors/);
const source = extractSource(resource);
const hash = createHash('sha256').update(resource).digest('hex');
const version = source.match(/\bourTwitchAdSolutionsVersion\s*=\s*(\d+)/)[1];
const rule = await convert(resource);
const verified = verifyConversion(source, rule.slice(rule.indexOf('#%#') + 3));
if (verified) {
    console.log('Worker verified: ' + verified.actual.functions.length + ' functions, '
        + verified.expected.bytes + ' -> ' + verified.actual.bytes + ' bytes');
}
const base = 'https://raw.githubusercontent.com/' + repo + '/' + commit.sha + '/';
const readOptional = file => readFile(file, 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
});
const filter = buildFilter({
    rule, license, previous: await readOptional('filter.txt'),
    upstream: { commit: commit.sha, date: commit.commit.committer.date, sha256: hash, internalVersion: version }
});
const manifest = JSON.stringify({
    repository: repo, path, commit: commit.sha,
    source_url: base + path, source_sha256: hash, internal_version: Number(version),
    upstream_date: commit.commit.committer.date,
    upstream_message: commit.commit.message,
    rule_bytes: Buffer.byteLength(rule),
    filter_version: filter.match(/^! Version: (\d+)$/m)[1],
    filter_sha256: createHash('sha256').update(filter).digest('hex')
}, null, 2) + '\n';

for (const [file, content] of [['filter.txt', filter], ['upstream.json', manifest], ['LICENSE', license]]) {
    if (await readOptional(file) !== content) await writeFile(file, content);
}
await output({ version, sha: commit.sha, short_sha: commit.sha.slice(0, 7), rule_bytes: Buffer.byteLength(rule) });
console.log('Validated VAFT ' + version + ' at ' + commit.sha + ' (' + Buffer.byteLength(rule) + ' rule bytes)');
