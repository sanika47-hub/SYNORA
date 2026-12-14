import { demo, validate, routes, resilience, traffic, auditConfig, fromController } from './core.js';
const $ = id => document.getElementById(id);
const el = (tag, text, cls) => {
    const e = document.createElement(tag);
    e.textContent = text;
    if (cls)
        e.className = cls;
    return e;
};
let t;
try {
    t = validate(JSON.parse(localStorage.getItem('synora.topology') || 'null'));
}
catch {
    t = validate(demo);
}
let dn = new Set(), dl = new Set(), current = null, snapshot = null;
const name = id => t.nodes.find(n => n.id === id)?.name || id;
const linkName = id => {
    const l = t.links.find(e => e.id === id);
    return l ? `${l.id}: ${name(l.a)} ↔ ${name(l.b)}` : id;
};
function view(id) {
    document.querySelectorAll('main>section').forEach(s => s.hidden = s.id !== id);
    document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === id));
    if (id === 'traffic')
        renderTraffic();
}
document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => view(b.dataset.view));
function save() {
    localStorage.setItem('synora.topology', JSON.stringify(t));
}
function replace(raw) {
    t = validate(raw);
    dn = new Set([...dn].filter(x => t.nodes.some(n => n.id === x)));
    dl = new Set([...dl].filter(x => t.links.some(l => l.id === x)));
    save();
    options();
    render();
}
function selectOptions(id, items, fallback) {
    const box = $(id), prev = box.value;
    box.replaceChildren();
    for (const [v, n] of items) {
        const o = el('option', n);
        o.value = v;
        box.append(o);
    }
    if (items.some(([v]) => v === prev))
        box.value = prev;
    else if (items.some(([v]) => v === fallback))
        box.value = fallback;
}
function options() {
    const nodes = t.nodes.map(n => [n.id, n.name + ' (' + n.id + ')']);
    for (const id of ['source', 'target', 'editDevice', 'edgeA', 'edgeB', 'flowFrom', 'flowTo'])
        selectOptions(id, nodes, ['target', 'edgeB', 'flowTo'].includes(id) ? (t.nodes.at(-1)?.id) : id === 'source' ? 'PC' : undefined);
    selectOptions('editEdge', t.links.map(l => [l.id, linkName(l.id)]));
}
const svgNS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}, text) {
    const e = document.createElementNS(svgNS, tag);
    for (const [k, v] of Object.entries(attrs))
        e.setAttribute(k, v);
    if (text !== undefined)
        e.textContent = text;
    return e;
}
function toggle(set, id) {
    if (!id)
        return;
    set.has(id) ? set.delete(id) : set.add(id);
    render();
}
function routeText(box, path) {
    box.replaceChildren();
    if (!path) {
        box.append(el('p', 'No route available.', 'warn'));
        return;
    }
    box.append(el('div', `${path.cost} cost`, 'metric'), el('p', path.nodes.map(name).join(' → ')));
}
function render() {
    const g = $('graph');
    g.replaceChildren();
    const s = $('source').value, d = $('target').value;
    current = routes(t, s, d, dn, dl);
    const r = resilience(t, dn, dl);
    const f = traffic(t, dn, dl);
    const nm = new Map(t.nodes.map(n => [n.id, n]));
    const pl = new Set(current.primary?.links || []), al = new Set(current.alternate?.links || []);
    for (const l of t.links) {
        const a = nm.get(l.a), b = nm.get(l.b), down = dl.has(l.id) || dn.has(l.a) || dn.has(l.b), primary = pl.has(l.id), alt = al.has(l.id);
        const line = svg('line', {
            x1: a.x,
            y1: a.y,
            x2: b.x,
            y2: b.y,
            stroke: down ? '#ff7583' : primary ? '#69baff' : alt ? '#bba1ff' : '#51667d',
            'stroke-width': primary ? 5 : 3,
            'stroke-dasharray': down || alt && !primary ? '8 6' : 'none',
            class: 'edge'
        });
        const hit = svg('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: 'transparent', 'stroke-width': 20, class: 'edge' });
        hit.addEventListener('click', () => toggle(dl, l.id));
        hit.append(svg('title', {}, `${l.id}: ${l.cost} cost, ${l.capacity} Mbps. Toggle failure.`));
        g.append(line, hit);
        const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
        const label = svg('text', { x, y: y - 7, 'text-anchor': 'middle' }, String(l.cost));
        g.append(label);
    }
    for (const n of t.nodes) {
        const down = dn.has(n.id), group = svg('g', {
            transform: `translate(${n.x},${n.y})`,
            role: 'button',
            tabindex: '0',
            'aria-label': `Toggle ${n.name} failure`
        });
        group.append(svg('rect', {
            x: -49,
            y: -22,
            width: 98,
            height: 44,
            rx: 10,
            fill: down ? '#482330' : '#142a42',
            stroke: down ? '#ff7583' : r.articulation.includes(n.id) ? '#ffcc78' : '#69baff',
            'stroke-width': 2
        }), svg('text', { 'text-anchor': 'middle', y: 5 }, down ? 'DOWN' : n.type.toUpperCase().slice(0, 12)), svg('text', { 'text-anchor': 'middle', y: 39 }, n.name.length > 23 ? n.name.slice(0, 21) + '…' : n.name));
        group.append(svg('title', {}, `${n.id} ${n.name} ${n.ip}`));
        group.addEventListener('click', () => toggle(dn, n.id));
        group.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                toggle(dn, n.id);
            }
        });
        g.append(group);
    }
    $('nodeCount').textContent = `${t.nodes.length - dn.size}/${t.nodes.length}`;
    $('linkCount').textContent = `${f.links.filter(l => !l.down).length}/${t.links.length}`;
    $('loss').textContent = r.loss.toFixed(1) + '%';
    $('graphStatus').textContent = current.primary ? `Route available: ${name(s)} → ${name(d)}. ${dn.size} failed devices, ${dl.size} explicitly failed links.` : t.nodes.length ? 'No route between the selected endpoints.' : 'Add devices and links to begin.';
    routeText($('primary'), current.primary);
    routeText($('alternate'), current.alternate);
    routeText($('disjoint'), current.disjoint);
    $('critical').textContent = r.articulation.map(name).join(' • ') || 'None in current graph.';
    $('bridges').textContent = r.bridges.map(linkName).join(' • ') || 'None in current graph.';
    $('groups').textContent = `Connected components: ${r.groups.length}. Reachable pairs: ${r.reachablePairs}/${r.totalPairs} originally connected pairs.`;
    renderTraffic();
}
function renderTraffic() {
    const d = traffic(t, dn, dl), box = $('flowList');
    box.replaceChildren();
    for (const [i, f] of d.flows.entries()) {
        const row = el('div', '', 'finding');
        row.append(el('strong', `${name(f.source)} → ${name(f.target)} · ${f.mbps} Mbps`), el('p', f.route ? f.route.nodes.map(name).join(' → ') : 'Unrouted demand', 'muted'));
        const b = el('button', 'Remove flow');
        b.onclick = () => {
            const copy = structuredClone(t);
            copy.demands.splice(i, 1);
            replace(copy);
        };
        row.append(b);
        box.append(row);
    }
    if (!d.flows.length)
        box.append(el('p', 'No demands yet.', 'muted'));
    const out = $('trafficList');
    out.replaceChildren();
    for (const l of d.links) {
        const row = el('div', '', 'finding');
        row.append(el('strong', linkName(l.id)), el('p', l.down ? 'Link unavailable' : `${l.load} / ${l.capacity} Mbps · ${l.utilization.toFixed(1)}%`, l.utilization > 100 ? 'bad' : l.utilization >= 80 ? 'warn' : 'muted'));
        if (!l.down) {
            const progress = document.createElement('progress');
            progress.max = 100;
            progress.value = Math.min(100, l.utilization);
            progress.setAttribute('aria-label', `Utilization ${l.utilization.toFixed(1)} percent`);
            row.append(progress);
        }
        out.append(row);
    }
    const over = d.links.filter(l => !l.down && l.utilization > 100), unrouted = d.flows.filter(f => !f.route);
    $('trafficAdvice').textContent = over.length ? `${over.length} modeled overloaded link(s). Consider adding capacity or redundant paths, then retest costs and demands. ${unrouted.length} unrouted demand(s).` : `No modeled link exceeds capacity. ${unrouted.length} unrouted demand(s). This is not proof of real throughput.`;
}
function edit(fn) {
    try {
        fn();
        $('editError').textContent = '';
    }
    catch (e) {
        $('editError').textContent = e.message;
    }
}
$('source').onchange = $('target').onchange = render;
$('restore').onclick = () => {
    dn.clear();
    dl.clear();
    render();
};
$('demo').onclick = () => {
    if (confirm('Replace current topology with demo?')) {
        dn.clear();
        dl.clear();
        replace(demo);
        $('source').value = 'PC';
        $('target').value = 'DB';
        render();
    }
};
$('clear').onclick = () => {
    if (confirm('Clear all devices, links and demands?')) {
        dn.clear();
        dl.clear();
        replace({ nodes: [], links: [], demands: [] });
    }
};
function download(data, file) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = file;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
$('export').onclick = () => download(t, 'synora-topology.json');
$('report').onclick = () => download({
    time: new Date().toISOString(),
    model: t,
    failedNodes: [...dn],
    failedLinks: [...dl],
    source: $('source').value,
    target: $('target').value,
    routes: current,
    resilience: resilience(t, dn, dl),
    traffic: traffic(t, dn, dl),
    note: 'Hypothetical graph simulation, not measured network performance.'
}, 'synora-analysis.json');
$('import').onchange = async () => {
    try {
        const f = $('import').files[0];
        if (f && confirm('Replace current topology with imported JSON?')) {
            if (f.size > 1024 * 1024)
                throw Error('Import max 1 MiB.');
            const raw = validate(JSON.parse(await f.text()));
            dn.clear();
            dl.clear();
            replace(raw);
            $('editError').textContent = '';
        }
    }
    catch (e) {
        $('editError').textContent = e.message;
    }
    finally {
        $('import').value = '';
    }
};
function deviceFields() {
    return {
        id: $('deviceId').value.trim(),
        name: $('deviceName').value.trim(),
        type: $('deviceType').value,
        ip: $('deviceIP').value.trim()
    };
}
$('addDevice').onclick = () => edit(() => {
    const copy = structuredClone(t), f = deviceFields(), i = copy.nodes.length;
    if (!f.id)
        throw Error('Enter a device ID.');
    copy.nodes.push({ ...f, x: 100 + (i % 7) * 130, y: 75 + (Math.floor(i / 7) % 5) * 100 });
    replace(copy);
    $('editDevice').value = f.id;
});
$('editDevice').onchange = () => {
    const n = t.nodes.find(n => n.id === $('editDevice').value);
    if (n) {
        $('deviceId').value = n.id;
        $('deviceName').value = n.name;
        $('deviceIP').value = n.ip;
        $('deviceType').value = [...$('deviceType').options].some(o => o.value === n.type) ? n.type : 'Device';
    }
};
$('updateDevice').onclick = () => edit(() => {
    const copy = structuredClone(t), n = copy.nodes.find(n => n.id === $('editDevice').value);
    if (!n)
        throw Error('Select a device.');
    const f = deviceFields();
    if (f.id !== n.id)
        throw Error('Device ID cannot be changed; create a new device instead.');
    Object.assign(n, f);
    replace(copy);
});
$('toggleDevice').onclick = () => toggle(dn, $('editDevice').value);
$('removeDevice').onclick = () => edit(() => {
    const id = $('editDevice').value;
    if (!id || !confirm('Remove device and its links/demands?'))
        return;
    replace({
        nodes: t.nodes.filter(n => n.id !== id),
        links: t.links.filter(l => l.a !== id && l.b !== id),
        demands: t.demands.filter(d => d.source !== id && d.target !== id)
    });
});
$('addEdge').onclick = () => edit(() => {
    const copy = structuredClone(t);
    copy.links.push({
        id: 'L-' + crypto.randomUUID().slice(0, 8),
        a: $('edgeA').value,
        b: $('edgeB').value,
        cost: Number($('edgeCost').value),
        capacity: Number($('edgeCap').value)
    });
    replace(copy);
});
$('editEdge').onchange = () => {
    const l = t.links.find(l => l.id === $('editEdge').value);
    if (l) {
        $('edgeA').value = l.a;
        $('edgeB').value = l.b;
        $('edgeCost').value = l.cost;
        $('edgeCap').value = l.capacity;
    }
};
$('updateEdge').onclick = () => edit(() => {
    const copy = structuredClone(t), l = copy.links.find(l => l.id === $('editEdge').value);
    if (!l)
        throw Error('Select a link.');
    l.cost = Number($('edgeCost').value);
    l.capacity = Number($('edgeCap').value);
    replace(copy);
});
$('toggleEdge').onclick = () => toggle(dl, $('editEdge').value);
$('removeEdge').onclick = () => edit(() => {
    const id = $('editEdge').value;
    if (id && confirm('Remove this link?'))
        replace({ ...t, links: t.links.filter(l => l.id !== id) });
});
$('addFlow').onclick = () => {
    try {
        replace({
            ...t,
            demands: [
                ...t.demands,
                { source: $('flowFrom').value, target: $('flowTo').value, mbps: Number($('flowRate').value) }
            ]
        });
        $('flowError').textContent = '';
    }
    catch (e) {
        $('flowError').textContent = e.message;
    }
};
async function api(path, data) {
    const r = await fetch(path, {
        method: 'POST',
        headers: { 'X-Local-App': 'SYNORA', 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
    });
    const d = await r.json();
    if (!r.ok)
        throw Error(d.error);
    return d;
}
async function action(button, out, fn) {
    $(button).disabled = true;
    $(out).textContent = 'Working…';
    try {
        await fn();
    }
    catch (e) {
        $(out).textContent = e.message;
    }
    finally {
        $(button).disabled = false;
    }
}
$('subRun').onclick = () => action('subRun', 'subResult', async () => {
    const d = await api('/api/subnet', { cidr: $('cidr').value, count: Number($('subCount').value) }), out = $('subResult');
    out.replaceChildren(el('p', `${d.allocated.length} equal subnets allocated for requested minimum ${d.requested}. ${d.note}`));
    const table = el('table', ''), head = el('tr', '');
    for (const h of ['CIDR', 'Mask', 'First host', 'Last host', 'Broadcast', 'Usable'])
        head.append(el('th', h));
    table.append(head);
    for (const n of d.allocated) {
        const row = el('tr', '');
        for (const v of [n.cidr, n.mask, n.first, n.last, n.broadcast ?? 'N/A', n.usable])
            row.append(el('td', String(v)));
        table.append(row);
    }
    out.append(table);
});
$('overlapRun').onclick = () => action('overlapRun', 'overlapResult', async () => {
    const d = await api('/api/overlap', { networks: $('overlapInput').value.split(/[\n,]+/).map(s => s.trim()).filter(Boolean) }), out = $('overlapResult');
    out.replaceChildren(el('p', `${d.overlaps.length} overlapping pair(s).`));
    for (const o of d.overlaps)
        out.append(el('p', `${o.a} overlaps ${o.b}`, 'warn'));
});
$('configDemo').onclick = () => {
    $('config').value = 'hostname LAB-R1\nline vty 0 4\n transport input telnet\n password SAMPLE_ONLY\nip http server\naccess-list 101 permit ip any any\nsnmp-server community public RO';
};
$('clearConfig').onclick = () => {
    $('config').value = '';
    $('auditResult').replaceChildren();
};
$('auditRun').onclick = () => {
    const out = $('auditResult');
    out.replaceChildren();
    const text = $('config').value;
    if (!text.trim()) {
        out.textContent = 'Paste a configuration first.';
        return;
    }
    for (const f of auditConfig(text)) {
        const row = el('div', '', 'finding');
        row.append(el('strong', f.label, 'warn'), el('p', f.detail, 'muted'));
        out.append(row);
    }
    if (!out.children.length)
        out.textContent = 'No listed indicators found; configuration is not fully verified.';
};
$('pingRun').onclick = () => action('pingRun', 'pingResult', async () => {
    if (!$('authorized').checked)
        throw Error('Confirm authorization first.');
    const d = await api('/api/ping', { ip: $('pingIP').value });
    $('pingResult').textContent = d.output + '\n' + d.note;
});
$('dnsRun').onclick = () => action('dnsRun', 'dnsResult', async () => {
    if (!$('authorized').checked)
        throw Error('Confirm authorization first.');
    const d = await api('/api/dns', { host: $('dnsHost').value });
    $('dnsResult').textContent = d.addresses.join('\n') + '\n' + d.note;
});
$('ptConnect').onclick = () => action('ptConnect', 'ptStatus', async () => {
    if (!$('ptConsent').checked)
        throw Error('Confirm local controller connection first.');
    snapshot = null;
    $('ptRaw').textContent = '';
    $('ptImport').disabled = $('ptExport').disabled = true;
    const password = $('ptPass').value;
    $('ptPass').value = '';
    snapshot = await api('/api/packet-tracer', { port: Number($('ptPort').value), username: $('ptUser').value, password });
    $('ptRaw').textContent = JSON.stringify(snapshot, null, 2);
    $('ptExport').disabled = false;
    try {
        const d = fromController(snapshot);
        $('ptImport').disabled = false;
        $('ptStatus').textContent = `Fetched snapshot: ${d.topology.nodes.length} recognized nodes and ${d.topology.links.length} recognized links. ${d.skipped} skipped links. ${snapshot.warning || ''} ${d.assumption}`;
    }
    catch (e) {
        $('ptStatus').textContent = 'Fetched raw snapshot. ' + e.message;
    }
});
$('ptImport').onclick = () => {
    if (snapshot && confirm('Replace the design workspace with this imported model?')) {
        const d = fromController(snapshot);
        dn.clear();
        dl.clear();
        replace(d.topology);
        view('lab');
    }
};
$('ptExport').onclick = () => {
    if (snapshot)
        download(snapshot, 'synora-controller-snapshot.json');
};
options();
if (t.nodes.some(n => n.id === 'PC'))
    $('source').value = 'PC';
if (t.nodes.some(n => n.id === 'DB'))
    $('target').value = 'DB';
render();
$('editDevice').onchange();
$('editEdge').onchange();
