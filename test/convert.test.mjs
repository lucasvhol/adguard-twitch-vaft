import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { convert, extractSource, flattenTemplates } from '../scripts/convert.mjs';

const tick = String.fromCharCode(96);
test('resource header is required', () => {
    assert.throws(() => extractSource('not a resource\n(function(){})();'));
});

test('multiline template values and escapes survive conversion', () => {
    const input = 'const x = ' + tick + 'first\nsecond\\\nthird\\\\\nfourth' + tick + '; x;';
    const output = flattenTemplates(input);
    assert.ok(!/[\r\n]/.test(output));
    assert.equal(vm.runInNewContext(output), vm.runInNewContext(input));
});

test('reject multiline tagged templates instead of changing raw contents', () => {
    assert.throws(() => flattenTemplates('tag' + tick + 'a\nb' + tick), /tagged template/);
});

test('convert a realistic worker serialization fixture', async () => {
    const body = '(function(){const ourTwitchAdSolutionsVersion=222;function hookWorkerFetch(){return 42;} const workerCode='
        + tick + 'start\n' + '$' + '{hookWorkerFetch.toString()}\nend' + tick
        + '; globalThis.fixture=workerCode;})();';
    const rule = await convert('twitch-videoad.js text/javascript\n' + body);
    assert.ok(rule.startsWith('twitch.tv#%#'));
    assert.ok(!/[\r\n]/.test(rule));
    const context = {};
    vm.runInNewContext(rule.slice('twitch.tv#%#'.length), context);
    assert.ok(context.fixture.startsWith('start\nfunction hookWorkerFetch'));
    assert.ok(context.fixture.endsWith('\nend'));
});
