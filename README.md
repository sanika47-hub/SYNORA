# SYNORA

**Intelligence Across Connections** — A network intelligence, resilience and automation laboratory.

SYNORA is a local interactive network-analysis prototype for exploring weighted
topologies, shortest routes, simulated link/device failures, capacity usage,
IPv4 subnet planning and selected configuration checks. An optional read-only
Cisco Packet Tracer bridge can import recognized lab topology information.

**Version:** 1.0

## Features

- Weighted graph modeling and interactive device/link editing.
- Dijkstra shortest path, cheapest distinct alternative and primary-edge-free route.
- Device/link failure simulation, connected components, articulation points and bridges.
- Demand-based capacity modeling and shared-link utilization estimates.
- Equal-size IPv4 subnet planning and overlap detection.
- Selected Cisco IOS configuration checks.
- Authorized local/private IPv4 ping and OS-based DNS lookup.
- JSON topology import/export and analysis reporting.
- Optional read-only Packet Tracer controller API integration.

## Architecture and stack

```text
Browser dashboard (HTML / CSS / JavaScript)
     |
     +--- Graph model and routing algorithms (core.js)
     |
     +--- Python localhost server (127.0.0.1:8872)
             |--- IPv4 subnet / overlap analysis
             |--- Authorized ping and DNS
             +--- Optional loopback Packet Tracer controller
```

The application uses the Python standard library and native JavaScript.
It does not require a cloud API, external graph library or paid service.

## Repository structure

```text
SYNORA/
├── README.md
├── requirements.txt
├── package.json
├── setup.bat
├── run.bat
├── server.py
├── sample_topology.json
├── tests/
│   ├── core.test.mjs
│   └── test_server.py
└── web/
    ├── index.html
    ├── style.css
    ├── app.js
    ├── core.js
    └── favicon.svg
```

## Quick start

Requires Python 3.10+ and a modern browser. On Windows, double-click
`setup.bat` (optional, creates a virtual environment), then `run.bat`.
Open http://127.0.0.1:8872/ if the browser does not open automatically.

Or run from PowerShell in the repository root:

```powershell
py -3 server.py
```

No external Python dependencies are required. Stop with Ctrl+C.
The server binds to localhost only; do not expose it to a public network.

## Demonstration

1. Select Research client (`PC`) as source and Application server (`DB`)
   as destination in the default campus topology. Primary route cost is 5;
   the next distinct route costs 8.
2. Toggle link `L8` to simulate failure. The primary route cost becomes 8.
3. Disable device `S3` and observe that DB becomes unreachable. Restore failures.
4. Inspect critical devices/links and compare the modeled effects of redundancy.
5. Review traffic demands and link capacity utilization.
6. In subnet planner, request eight subnets of `192.168.1.0/24`.
   The third subnet is `192.168.1.64/27`.
7. Export the analysis and topology JSON; import the sample to restore a model.

## Optional Packet Tracer integration

Cisco Packet Tracer is a separate installation, not included in this repository.
Only use a lab topology and test credentials that you are authorized to access.

1. Configure a Network Controller in Packet Tracer, with management connectivity
   and discovery. Enable its local REST API external/real-world access.
2. Confirm the actual controller HTTP port (often 58000). Keep access on loopback.
3. In SYNORA, open the Packet Tracer bridge and enter the port and lab credentials.
4. Fetch inventory and physical topology; review recognized nodes and links.
5. Imported costs (1) and capacities (100 Mbps) are assumptions. Edit them before
   performing routing or utilization analysis.

The bridge authenticates, reads inventory/topology and attempts to log out.
It does not write device configuration or store credentials to disk. Raw
snapshots may contain lab details; do not publish them. Unknown topology
formats may produce inventory only or skipped links. No native `.pkt` file
is bundled.

See the [Cisco controller help](https://tutorials.ptnetacad.net/help/default/config_NetworkControllers.htm)
and [REST API documentation](https://tutorials.ptnetacad.net/help/default/NetconRestAPI/index.html).

## Model boundaries and responsible use

- Positive-weight undirected graph; maximum 80 nodes, 300 links and 200 demands.
  Parallel edges are excluded. The disjoint alternative avoids primary edges;
  it is not a globally optimized pair of edge-disjoint routes.
- Capacity utilization models one shortest route per demand, not actual TCP
  congestion, queuing, scheduling or load balancing.
- SYNORA is not a packet-level simulator and does not emulate OSPF, STP, VLANs,
  ACLs, forwarding or routing convergence.
- Subnet planning supports up to 256 requested equal-size IPv4 subnets; /31
  uses point-to-point semantics and /32 identifies a single host.
- Configuration auditing covers selected rules, not a complete security policy.
- Ping is restricted to loopback and RFC1918 IPv4. Use only authorized targets.
  DNS may contact the configured OS resolver. No subnet scan or passive capture.
- Topology is stored in browser localStorage. Failure simulation resets on refresh.
  Actual controller compatibility depends on Packet Tracer version and configuration.

## Tests

Node.js 18+ is required for JavaScript tests only. Python tests use the standard library.

```powershell
node --test tests/core.test.mjs
py -3 -m unittest discover -s tests
```

Windows ping, the live browser UI and a real Packet Tracer controller should
be verified on the user's own machine.
