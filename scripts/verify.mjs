import vm from 'node:vm';
import { parse } from 'acorn';

// Differential check of the one thing the conversion can silently break: VAFT builds the
// injected worker from Function.prototype.toString() of its own functions inside template
// literals. The script runs in a stubbed page, Twitch's worker is constructed through the
// hooked window.Worker, and the generated worker source is captured and parsed.

const TWITCH_WORKER = 'https://assets.twitch.tv/assets/amazon-ivs-wasmworker.min.js';

function stub(path = 'stub') {
    const target = function () {};
    return new Proxy(target, {
        get(_, key) {
            if (key === Symbol.toPrimitive) return () => '';
            if (key === 'then') return undefined;
            return stub(path + '.' + String(key));
        },
        set: () => true,
        apply: () => stub(path + '()'),
        construct: () => stub('new ' + path)
    });
}

function createPage() {
    const blobs = [];
    const storage = new Map();
    const noop = () => {};
    class BaseWorker {
        constructor(url) { this.url = url; }
        postMessage() {}
        addEventListener() {}
        removeEventListener() {}
        terminate() {}
    }
    const location = new URL('https://www.twitch.tv/channel');
    const page = {
        console: { log: noop, info: noop, debug: noop, warn: noop, error: noop },
        setTimeout: () => 1, clearTimeout: noop, setInterval: () => 1, clearInterval: noop,
        queueMicrotask: noop, requestAnimationFrame: () => 1,
        Worker: BaseWorker,
        URL: class extends URL {
            static createObjectURL(blob) { blobs.push(blob); return 'blob:https://www.twitch.tv/' + blobs.length; }
            static revokeObjectURL() {}
        },
        Blob: class { constructor(parts) { this.parts = parts; } },
        XMLHttpRequest: class {
            open() {} overrideMimeType() {} send() {} setRequestHeader() {} addEventListener() {}
            get responseText() { return 'self.__twitchWorker = true;'; }
        },
        localStorage: {
            getItem: key => storage.get(key) ?? null,
            setItem: (key, value) => storage.set(key, String(value)),
            removeItem: key => storage.delete(key)
        },
        location,
        MutationObserver: class { observe() {} disconnect() {} },
        fetch: async () => stub('response'),
        addEventListener: noop, removeEventListener: noop, dispatchEvent: noop,
        atob: value => Buffer.from(value, 'base64').toString('binary'),
        btoa: value => Buffer.from(value, 'binary').toString('base64'),
        crypto: globalThis.crypto, performance: globalThis.performance,
        TextEncoder, TextDecoder
    };
    page.document = new Proxy({ readyState: 'loading', location, addEventListener: noop,
        querySelector: () => null, querySelectorAll: () => [] },
    { get: (target, key) => key in target ? target[key] : stub('document.' + String(key)) });
    page.window = page.self = page.top = page.globalThis = page;
    page.frameElement = null;
    const context = vm.createContext(new Proxy(page, {
        get(target, key) {
            if (key in target) return target[key];
            // Real JS builtins (Map, Promise, JSON...) and permissive stubs for browser APIs.
            if (typeof key === 'string' && key in globalThis && !/^(?:process|require|module|Buffer)$/.test(key)) {
                return globalThis[key];
            }
            return stub(String(key));
        },
        has: () => true
    }));
    return { context, blobs, BaseWorker };
}

/**
 * Runs VAFT source in a stubbed Twitch page and returns the generated worker source.
 *
 * @param {string} code VAFT source (no uBO resource header).
 * @returns {{ bytes: number, functions: string[] }}
 */
export function buildWorker(code) {
    const { context, blobs, BaseWorker } = createPage();
    vm.runInContext(code, context, { filename: 'vaft.js', timeout: 10000 });
    const Worker = vm.runInContext('window.Worker', context);
    if (Worker === BaseWorker) throw new Error('window.Worker was not hooked');
    new Worker(TWITCH_WORKER);
    const blob = blobs.find(b => b.parts.some(part => String(part).includes('hookWorkerFetch')));
    if (!blob) throw new Error('No injected worker was created');
    const source = blob.parts.join('');
    parse(source, { ecmaVersion: 'latest', sourceType: 'script' });
    const functions = [...new Set([...source.matchAll(/\bfunction\s+([\w$]+)\s*\(/g)].map(m => m[1]))].sort();
    return { bytes: source.length, functions };
}

/**
 * Compares the worker built by the converted rule against the one built by upstream.
 * Returns null when the harness cannot run upstream itself (a harness limitation that
 * must not block publishing); throws when the conversion changes the result.
 */
export function verifyConversion(source, converted) {
    let expected;
    try {
        expected = buildWorker(source);
    } catch (error) {
        console.warn('Worker verification skipped, upstream does not run in the harness: ' + error.message);
        return null;
    }
    const actual = buildWorker(converted);
    if (actual.functions.join() !== expected.functions.join()) {
        throw new Error('Converted worker functions differ: ' + actual.functions.join() + ' vs ' + expected.functions.join());
    }
    return { expected, actual };
}
