// Graph algorithms use an undirected, positively weighted network model.
export const demo = {
    nodes: [
        { id: 'G', name: 'WAN gateway', type: 'Router', ip: '10.0.0.1', x: 500, y: 65 },
        { id: 'R1', name: 'Core router A', type: 'Router', ip: '10.0.0.2', x: 265, y: 180 },
        { id: 'R2', name: 'Core router B', type: 'Router', ip: '10.0.0.3', x: 735, y: 180 },
        { id: 'S1', name: 'Admin switch', type: 'Switch', ip: '10.0.10.2', x: 140, y: 315 },
        { id: 'S2', name: 'Research switch', type: 'Switch', ip: '10.0.20.2', x: 500, y: 315 },
        { id: 'S3', name: 'Data centre switch', type: 'Switch', ip: '10.0.30.2', x: 860, y: 315 },
        { id: 'PC', name: 'Research client', type: 'Host', ip: '10.0.20.10', x: 400, y: 470 },
        { id: 'DB', name: 'Application server', type: 'Server', ip: '10.0.30.10', x: 800, y: 470 }
    ],
    links: [
        { id: 'L1', a: 'G', b: 'R1', cost: 3, capacity: 1000 },
        { id: 'L2', a: 'G', b: 'R2', cost: 4, capacity: 1000 },
        { id: 'L3', a: 'R1', b: 'R2', cost: 2, capacity: 500 },
        { id: 'L4', a: 'R1', b: 'S1', cost: 2, capacity: 100 },
        { id: 'L5', a: 'R1', b: 'S2', cost: 2, capacity: 100 },
        { id: 'L6', a: 'R2', b: 'S2', cost: 5, capacity: 100 },
        { id: 'L7', a: 'R2', b: 'S3', cost: 2, capacity: 200 },
        { id: 'L8', a: 'S2', b: 'S3', cost: 3, capacity: 100 },
        { id: 'L9', a: 'S2', b: 'PC', cost: 1, capacity: 100 },
        { id: 'L10', a: 'S3', b: 'DB', cost: 1, capacity: 200 }
    ],
    demands: [
        { source: 'PC', target: 'DB', mbps: 80 },
        { source: 'PC', target: 'G', mbps: 45 },
        { source: 'S1', target: 'DB', mbps: 50 }
    ]
};
export function validate(raw) {
    if (!raw || !Array.isArray(raw.nodes) || !Array.isArray(raw.links) || raw.nodes.length > 80 || raw.links.length > 300)
        throw Error('Topology needs nodes and links arrays (max 80 nodes, 300 links).');
    const ids = new Set();
    const nodes = raw.nodes.map((n, i) => {
        const id = String(n.id || '').trim();
        if (!id || id.length > 80 || ids.has(id))
            throw Error('Device IDs must be unique and nonempty (80 characters max).');
        ids.add(id);
        const angle = 2 * Math.PI * i / Math.max(1, raw.nodes.length);
        return {
            id,
            name: String(n.name || id).slice(0, 80),
            type: String(n.type || 'Device').slice(0, 40),
            ip: String(n.ip || '').slice(0, 80),
            x: Number.isFinite(n.x) ? Math.max(50, Math.min(950, n.x)) : 500 + 390 * Math.cos(angle),
            y: Number.isFinite(n.y) ? Math.max(40, Math.min(490, n.y)) : 265 + 205 * Math.sin(angle)
        };
    });
    const lids = new Set();
    const pairs = new Set();
    const links = raw.links.map((l, i) => {
        const id = String(l.id || 'L' + (i + 1)), a = String(l.a), b = String(l.b), cost = Number(l.cost), capacity = Number(l.capacity);
        const pair = JSON.stringify([a, b].sort());
        if (!ids.has(a) || !ids.has(b) || a === b || lids.has(id) || pairs.has(pair) || !Number.isFinite(cost) || cost <= 0 || cost > 1e9 || !Number.isFinite(capacity) || capacity <= 0 || capacity > 1e9)
            throw Error('Links must join distinct existing devices, with unique IDs/endpoints and positive cost/capacity.');
        lids.add(id);
        pairs.add(pair);
        return { id, a, b, cost, capacity };
    });
    const demands = (raw.demands || []);
    if (!Array.isArray(demands) || demands.length > 200)
        throw Error('Maximum 200 demands.');
    return {
        nodes,
        links,
        demands: demands.map(d => {
            const source = String(d.source), target = String(d.target), mbps = Number(d.mbps);
            if (!ids.has(source) || !ids.has(target) || source === target || !Number.isFinite(mbps) || mbps <= 0 || mbps > 1e9)
                throw Error('Invalid traffic demand.');
            return { source, target, mbps };
        })
    };
}
export function adjacency(t, downNodes = new Set(), downLinks = new Set()) {
    const m = new Map(t.nodes.filter(n => !downNodes.has(n.id)).map(n => [n.id, []]));
    for (const l of t.links)
        if (!downLinks.has(l.id) && m.has(l.a) && m.has(l.b)) {
            m.get(l.a).push({ to: l.b, ...l });
            m.get(l.b).push({ to: l.a, ...l });
        }
    return m;
}
export function shortest(t, source, target, dn = new Set(), dl = new Set()) {
    const a = adjacency(t, dn, dl);
    if (!a.has(source) || !a.has(target))
        return null;
    const d = new Map([...a.keys()].map(k => [k, Infinity]));
    d.set(source, 0);
    const prev = new Map();
    const remaining = new Set(a.keys());
    while (remaining.size) {
        let best = null;
        for (const n of remaining)
            if (best === null || d.get(n) < d.get(best))
                best = n;
        if (d.get(best) === Infinity)
            break;
        remaining.delete(best);
        if (best === target)
            break;
        for (const e of a.get(best)) {
            const nd = d.get(best) + e.cost;
            if (nd < d.get(e.to)) {
                d.set(e.to, nd);
                prev.set(e.to, { node: best, link: e.id });
            }
        }
    }
    if (!Number.isFinite(d.get(target)))
        return null;
    const nodes = [target], links = [];
    let cur = target;
    while (cur !== source) {
        const p = prev.get(cur);
        if (!p)
            return null;
        links.unshift(p.link);
        nodes.unshift(p.node);
        cur = p.node;
    }
    return { nodes, links, cost: d.get(target) };
}
// Cheapest alternative found by forbidding each edge of the primary route in turn.
export function routes(t, s, d, dn = new Set(), dl = new Set()) {
    const primary = shortest(t, s, d, dn, dl);
    if (!primary)
        return { primary: null, alternate: null, disjoint: null };
    let alternate = null;
    for (const e of primary.links) {
        const p = shortest(t, s, d, dn, new Set([...dl, e]));
        if (p && (!alternate || p.cost < alternate.cost))
            alternate = p;
    }
    return { primary, alternate, disjoint: shortest(t, s, d, dn, new Set([...dl, ...primary.links])) };
}
export function components(t, dn = new Set(), dl = new Set()) {
    const a = adjacency(t, dn, dl), seen = new Set(), groups = [];
    for (const id of a.keys())
        if (!seen.has(id)) {
            const stack = [id], group = [];
            seen.add(id);
            while (stack.length) {
                const n = stack.pop();
                group.push(n);
                for (const e of a.get(n))
                    if (!seen.has(e.to)) {
                        seen.add(e.to);
                        stack.push(e.to);
                    }
            }
            groups.push(group);
        }
    return groups;
}
export function resilience(t, dn = new Set(), dl = new Set()) {
    const base = components(t, dn, dl).length;
    const articulation = [], bridges = [];
    for (const n of t.nodes)
        if (!dn.has(n.id) && components(t, new Set([...dn, n.id]), dl).length > base)
            articulation.push(n.id);
    for (const l of t.links)
        if (!dl.has(l.id) && !dn.has(l.a) && !dn.has(l.b) && components(t, dn, new Set([...dl, l.id])).length > base)
            bridges.push(l.id);
    const original = components(t);
    const active = components(t, dn, dl);
    const pairs = g => g.reduce((n, c) => n + c.length * (c.length - 1) / 2, 0);
    const before = pairs(original), after = pairs(active);
    return {
        articulation,
        bridges,
        groups: active,
        reachablePairs: after,
        totalPairs: before,
        loss: before ? 100 * (before - after) / before : 0
    };
}
export function traffic(t, dn = new Set(), dl = new Set()) {
    const load = new Map(t.links.map(l => [l.id, 0]));
    const flows = [];
    for (const d of t.demands) {
        const route = shortest(t, d.source, d.target, dn, dl);
        if (route)
            for (const id of route.links)
                load.set(id, load.get(id) + d.mbps);
        flows.push({ ...d, route });
    }
    return {
        flows,
        links: t.links.map(l => ({
            ...l,
            load: load.get(l.id),
            utilization: 100 * load.get(l.id) / l.capacity,
            down: dl.has(l.id) || dn.has(l.a) || dn.has(l.b)
        }))
    };
}
export function auditConfig(text) {
    const results = [];
    const add = (label, detail) => results.push({ label, detail });
    if (/^\s*(?:enable password|password)\s+\S+/mi.test(text))
        add('Plain or reversibly stored password directive', 'Use supported secret hashing and review credential storage.');
    if (/^\s*transport input\s+(?:all|.*\btelnet\b)/mi.test(text))
        add('Telnet permitted', 'Prefer SSH where supported; test management access before changes.');
    if (/^\s*ip http server\s*$/mi.test(text))
        add('Unencrypted HTTP management enabled', 'Review need for HTTP and use secure management where available.');
    if (/^\s*snmp-server community\s+(public|private)\b/mi.test(text))
        add('Common SNMP community name', 'Review and replace with appropriate authenticated management.');
    if (/^\s*access-list\s+\d+\s+permit\s+ip\s+any\s+any\s*$/mi.test(text))
        add('Broad extended ACL permit', 'Check intended policy and rule order. A broad permit can be intentional.');
    if (/^\s*switchport mode dynamic\s+/mi.test(text))
        add('Dynamic switchport mode', 'Consider explicitly configured access/trunk modes after reviewing topology.');
    if (/^\s*line vty\b/mi.test(text) && !/^\s*(?:login local|login authentication)\b/mi.test(text))
        add('VTY authentication needs review', 'No recognized local/AAA login directive in supplied excerpt.');
    return results;
}
// Conservative import of common controller physical-topology shapes.
// Unknown links are never invented, and supplied weights are modeling defaults.
export function fromController(snapshot) {
    const r = snapshot.topology?.response ?? snapshot.topology ?? {};
    const rawNodes = Array.isArray(r.nodes) ? r.nodes : [];
    const inv = snapshot.inventory?.response ?? snapshot.inventory ?? [];
    const devices = rawNodes.length ? rawNodes : Array.isArray(inv) ? inv : [];
    const nodes = devices.map(n => ({
        id: String(n.id ?? n.deviceId ?? n.instanceUuid ?? n.managementIpAddress ?? ''),
        name: n.label ?? n.hostname ?? n.name ?? n.id,
        type: n.deviceType ?? n.family ?? n.type ?? 'Device',
        ip: n.ip ?? n.managementIpAddress ?? ''
    }));
    if (!nodes.length)
        throw Error('No recognized nodes in controller response. Inspect the raw JSON.');
    const ids = new Set(nodes.map(n => n.id));
    const links = [], pairs = new Set();
    let skipped = 0;
    const endpoint = v => String(typeof v === 'object' && v !== null ? v.id ?? v.deviceId ?? '' : v ?? '');
    for (const l of (Array.isArray(r.links) ? r.links : [])) {
        const a = endpoint(l.source ?? l.sourceDeviceId ?? l.sourceNodeId ?? l.a), b = endpoint(l.target ?? l.targetDeviceId ?? l.targetNodeId ?? l.b), pair = JSON.stringify([a, b].sort());
        if (!ids.has(a) || !ids.has(b) || a === b || pairs.has(pair)) {
            skipped++;
            continue;
        }
        pairs.add(pair);
        links.push({ id: 'PT-' + (links.length + 1), a, b, cost: 1, capacity: 100 });
    }
    return {
        topology: validate({ nodes, links, demands: [] }),
        skipped,
        assumption: 'All imported link costs = 1, capacity = 100 Mbps; edit these values. Unrecognized or parallel links are omitted.'
    };
}
