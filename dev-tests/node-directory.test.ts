import assert from 'node:assert/strict';
import { toDirectory } from '../src/lib/symbol/nodeDirectory';

const list = toDirectory([
  [
    { endpoint: 'https://b.example.com:3001', roles: 3, isHealthy: true, height: 10 },
    { endpoint: 'https://down.example.com:3001', roles: 3, isHealthy: false },
    { endpoint: 'http://plain.example.com:3000', roles: 3 },
    { endpoint: 'https://peer-only.example.com:3001', roles: 1 },
    { endpoint: '', roles: 3 },
  ],
  [{ endpoint: 'https://a.example.com:3001/', roles: 2 }, { endpoint: 'https://b.example.com:3001', roles: 3 }],
  { error: 'not a list' },
]);
assert.deepEqual(list.map((n) => n.url), ['https://a.example.com:3001', 'https://b.example.com:3001', 'https://down.example.com:3001']);
assert.equal(list[2].healthy, false);
console.log('all passed');
