import { parse } from 'acorn';
import { minify } from 'terser';
import assert from 'node:assert/strict';

const options = { ecmaVersion: 'latest', sourceType: 'script' };
const multiline = /[\r\n\u2028\u2029]/;
const prefix = 'twitch.tv#%#';

function inspect(code) {
    const quasis = [];
    function visit(node, tagged = false) {
        if (!node || typeof node !== 'object') return;
        if (node.type === 'TemplateLiteral') {
            for (const quasi of node.quasis) quasis.push({ ...quasi, tagged });
        }
        for (const [key, value] of Object.entries(node)) {
            if (Array.isArray(value)) value.forEach(child => visit(child));
            else if (value && typeof value === 'object') {
                visit(value, node.type === 'TaggedTemplateExpression' && key === 'quasi');
            }
        }
    }
    visit(parse(code, options));
    return quasis.sort((a, b) => a.start - b.start);
}

export function flattenTemplates(code) {
    const before = inspect(code);
    for (const quasi of [...before].reverse()) {
        const raw = code.slice(quasi.start, quasi.end);
        if (!multiline.test(raw)) continue;
        if (quasi.tagged) throw new Error('Multiline tagged template cannot safely be flattened');
        const escaped = raw.replace(/(\\*)(\r\n|[\r\n\u2028\u2029])/g, (_, slashes, newline) =>
            slashes.length % 2
                ? slashes.slice(0, -1)
                : slashes + (newline === '\u2028' ? '\\u2028' : newline === '\u2029' ? '\\u2029' : '\\n'));
        code = code.slice(0, quasi.start) + escaped + code.slice(quasi.end);
    }
    const after = inspect(code);
    assert.deepEqual(after.map(q => q.value.cooked), before.map(q => q.value.cooked),
        'Template contents changed during conversion');
    assert.ok(!multiline.test(code), 'Unexpected remaining line break');
    return code;
}

export function extractSource(resource) {
    const normalized = resource.replace(/^\uFEFF/, '');
    const first = normalized.indexOf('\n');
    assert.ok(first > 0, 'Missing uBlock resource header');
    assert.match(normalized.slice(0, first).trim(), /^twitch-videoad\.js\s+text\/javascript$/);
    const code = normalized.slice(first + 1).trim();
    assert.match(code, /^\(function\s*\(/);
    assert.match(code, /\bfunction\s+hookWorkerFetch\b/);
    assert.match(code, /\bourTwitchAdSolutionsVersion\s*=\s*\d+/);
    parse(code, options);
    return code;
}

export async function convert(resource) {
    const source = extractSource(resource);
    const result = await minify(source, {
        compress: false, mangle: false, ecma: 2020,
        format: { beautify: false, comments: false, ascii_only: true }
    });
    assert.ok(result.code, 'Empty minifier output');
    const code = flattenTemplates(result.code);
    assert.ok(code.length > 100, 'Unexpectedly short VAFT output');
    assert.match(code, /\bfunction\s+hookWorkerFetch\b/);
    parse(code, options);
    const rule = prefix + code;
    assert.ok(!multiline.test(rule));
    return rule;
}
