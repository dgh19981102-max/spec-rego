import assert from 'node:assert/strict';
import test from 'node:test';
import { rego, RegoError } from '../src/index.js';

function evalVal(query) {
  return JSON.parse(rego({ query }))[0].expressions[0].value;
}

test('L072-uri parses full, relative, opaque, and IPv6 URIs', () => {
  assert.deepEqual(evalVal('uri.parse("https://example.com:8080/api?q=1#top")'), {
    fragment: 'top',
    hostname: 'example.com',
    path: '/api',
    port: '8080',
    raw_path: '/api',
    raw_query: 'q=1',
    scheme: 'https',
  });
  assert.deepEqual(evalVal('uri.parse("https://example.com/path%2Fwith%2Fslashes")'), {
    hostname: 'example.com',
    path: '/path/with/slashes',
    raw_path: '/path%2Fwith%2Fslashes',
    scheme: 'https',
  });
  assert.deepEqual(evalVal('uri.parse("http://[fe80::1%25eth0]:80/p")'), {
    hostname: 'fe80::1%eth0',
    path: '/p',
    port: '80',
    raw_path: '/p',
    scheme: 'http',
  });
  assert.deepEqual(evalVal('uri.parse("mailto:user@example.com")'), { scheme: 'mailto' });
  assert.deepEqual(evalVal('uri.parse("")'), {});
});

test('L072-uri validates and reports Go net/url errors', () => {
  assert.equal(evalVal('uri.is_valid("https://example.com/path")'), true);
  assert.equal(evalVal('uri.is_valid("")'), false);
  assert.equal(evalVal('uri.is_valid("http://[1.2.3.4]/")'), false);
  assert.equal(evalVal('uri.is_valid("http://exa%6dple.com/")'), false);
  assert.throws(
    () => rego({ query: 'uri.parse("http://a<b@example.com/")', strict: true }),
    (err) => err instanceof RegoError && err.message.includes('net/url: invalid userinfo'),
  );
  assert.throws(
    () => rego({ query: 'uri.parse("http://[:::1]/")', strict: true }),
    (err) => err instanceof RegoError && err.message.includes('ParseAddr(":::1")'),
  );
});
