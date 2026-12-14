import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demo, validate, routes, shortest } from '../web/core.js';

const topology = validate(demo);

test('campus demo calculates primary and alternate routes', () => {
    const result = routes(topology, 'PC', 'DB');
    assert.equal(result.primary.cost, 5);
    assert.equal(result.alternate.cost, 8);
});

test('failure simulation reroutes traffic and detects an unreachable destination', () => {
    const alternate = shortest(topology, 'PC', 'DB', new Set(), new Set(['L8']));
    assert.equal(alternate.cost, 8);
    assert.equal(shortest(topology, 'PC', 'DB', new Set(['S3'])), null);
});

test('invalid topology endpoints are rejected', () => {
    const invalid = {
        nodes: [{ id: 'A' }],
        links: [{ id: 'L1', a: 'A', b: 'missing', cost: 1, capacity: 10 }],
    };
    assert.throws(() => validate(invalid));
});
