"""Loopback-only application host. No telemetry or remote dependencies."""
import json
import os
import sys
import threading
import webbrowser
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
ROOT = Path(__file__).resolve().parent / 'web'
PORT = 8872
APP = 'SYNORA'

class Handler(SimpleHTTPRequestHandler):

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, *_):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header(
            'Content-Security-Policy',
            "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
        )
        super().end_headers()

    def valid_host(self):
        return self.headers.get('Host') == f'127.0.0.1:{PORT}'

    def do_GET(self):
        if not self.valid_host():
            self.send_error(403)
            return
        if urlsplit(self.path).path not in (
            '/',
            '/index.html',
            '/style.css',
            '/app.js',
            '/core.js',
            '/favicon.svg'
        ):
            self.send_error(404)
            return
        super().do_GET()

    def do_HEAD(self):
        if not self.valid_host() or urlsplit(self.path).path not in (
            '/',
            '/index.html',
            '/style.css',
            '/app.js',
            '/core.js',
            '/favicon.svg'
        ):
            self.send_error(403)
            return
        super().do_HEAD()

    def reply(self, data, code=200):
        body = json.dumps(data, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        # Custom header and origin/host checks prevent cross-origin browser requests.
        if not self.valid_host() or self.headers.get('Origin') != f'http://127.0.0.1:{PORT}' or self.headers.get('X-Local-App') != APP:
            self.reply({'error': 'Local application request required.'}, 403)
            return
        try:
            n = int(self.headers.get('Content-Length', '0'))
            if not 0 < n <= 15 * 1024 * 1024:
                raise ValueError('Request is empty or too large (15 MiB max).')
            self.connection.settimeout(15)
            raw = self.rfile.read(n)
            data = handle_api(urlsplit(self.path).path, raw, self.headers)
            self.reply(data)
        except Exception as exc:
            self.reply({'error': str(exc)[:350]}, 400)

    def list_directory(self, path):
        self.send_error(403)

def main():
    try:
        server = ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
    except OSError as exc:
        print(f'Cannot start {APP}: {exc}. Close the existing instance and retry.')
        return 1
    url = f'http://127.0.0.1:{PORT}/'
    print(f'{APP} running at {url}\nPress Ctrl+C to stop. Localhost only.', flush=True)
    if '--no-browser' not in sys.argv:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0
import ipaddress
import subprocess
import platform
import re
import socket
import http.client

def subnet_plan(cidr, requested):
    net = ipaddress.IPv4Network(cidr, strict=False)
    count = int(requested)
    if not 1 <= count <= 256:
        raise ValueError('Subnet count must be between 1 and 256.')
    bits = (count - 1).bit_length()
    if net.prefixlen + bits > 32:
        raise ValueError('Not enough addresses for requested subnets.')
    children = list(net.subnets(new_prefix=net.prefixlen + bits)) if bits else [net]

    def describe(n):
        first = n.network_address if n.prefixlen >= 31 else n.network_address + 1
        last = n.broadcast_address if n.prefixlen >= 31 else n.broadcast_address - 1
        return {
            'cidr': str(n),
            'mask': str(n.netmask),
            'first': str(first),
            'last': str(last),
            'broadcast': str(n.broadcast_address) if n.prefixlen < 31 else None,
            'usable': n.num_addresses if n.prefixlen >= 31 else n.num_addresses - 2
        }
    return {'parent': describe(net), 'requested': count, 'allocated': [describe(n) for n in children], 'note': '/31 uses point-to-point semantics; /32 identifies a single host.'}

def overlaps(values):
    if len(values) > 100:
        raise ValueError('Maximum 100 networks.')
    nets = [ipaddress.IPv4Network(x, strict=False) for x in values]
    return {'networks': [str(n) for n in nets], 'overlaps': [{'a': str(a), 'b': str(b)} for i, a in enumerate(nets) for b in nets[i + 1:] if a.overlaps(b)]}

def authorized_ip(value):
    addr = ipaddress.IPv4Address(value)
    allowed = [ipaddress.IPv4Network(x) for x in ('127.0.0.0/8', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16')]
    if not any((addr in n for n in allowed)):
        raise ValueError('Diagnostics restricted to loopback and RFC1918 IPv4 addresses.')
    return str(addr)

def ping_target(value):
    ip = authorized_ip(value)
    windows = platform.system() == 'Windows'
    command = ['ping', '-n', '4', '-w', '1000', ip] if windows else ['ping', '-c', '4', '-W', '1', ip]
    try:
        p = subprocess.run(command, capture_output=True, text=True, errors='replace', timeout=12, shell=False)
    except FileNotFoundError:
        raise ValueError('Operating system ping command is unavailable.')
    text = (p.stdout + p.stderr)[:10000]
    loss = re.search('(\\d+(?:\\.\\d+)?)\\s*%\\s*(?:packet loss|loss)', text, re.I)
    return {
        'target': ip,
        'exit_code': p.returncode,
        'loss_percent': float(loss.group(1)) if loss else None,
        'output': text,
        'note': 'ICMP may be blocked; failure is not proof that a device is down.'
    }

def resolve_dns(host):
    host = host.strip().rstrip('.')
    if len(host) > 253 or not re.fullmatch('[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)*', host):
        raise ValueError('Enter a hostname without URL, port or path.')
    answers = sorted(set((x[4][0] for x in socket.getaddrinfo(host, None, socket.AF_UNSPEC))))
    return {
        'hostname': host,
        'addresses': answers,
        'note': 'Uses your OS resolver; may send a DNS query to configured DNS services.'
    }

def packet_tracer(port, username, password):
    port = int(port)
    if not 1024 <= port <= 65535 or port in (8871, 8872):
        raise ValueError('Use the Packet Tracer controller real-world HTTP port.')

    # Exact loopback destination, fixed API paths, no redirects or proxy.
    def call(method, path, data=None, token=None):
        conn = http.client.HTTPConnection('127.0.0.1', port, timeout=6)
        headers = {'Content-Type': 'application/json', 'Accept': 'application/json'}
        if token:
            headers['X-Auth-Token'] = token
        try:
            conn.request(
                method,
                '/api/v1/' + path,
                body=json.dumps(data) if data is not None else None,
                headers=headers
            )
            response = conn.getresponse()
            raw = response.read(5 * 1024 * 1024 + 1)
            if len(raw) > 5 * 1024 * 1024:
                raise ValueError('Controller response exceeds limit.')
            if not 200 <= response.status < 300:
                raise ValueError(f'Controller {path} returned HTTP {response.status}.')
            return json.loads(raw) if raw else {}
        finally:
            conn.close()
    ticket = call('POST', 'ticket', {'username': username, 'password': password})
    token = ticket.get('response', {}).get('serviceTicket')
    if not isinstance(token, str) or not token:
        raise ValueError('Controller did not return a service ticket.')
    try:
        inventory = call('GET', 'network-device', token=token)
        try:
            topology = call('GET', 'topology/physical-topology', token=token)
            warning = None
        except Exception as exc:
            topology, warning = ({}, str(exc))
        return {'inventory': inventory, 'topology': topology, 'warning': warning}
    finally:
        try:
            from urllib.parse import quote
            call('DELETE', 'ticket/' + quote(token, safe=''), token=token)
        except Exception:
            pass

def handle_api(path, raw, headers):
    if len(raw) > 200000:
        raise ValueError('Request too large.')
    d = json.loads(raw)
    if path == '/api/subnet':
        return subnet_plan(d['cidr'], d['count'])
    if path == '/api/overlap':
        return overlaps(d['networks'])
    if path == '/api/ping':
        return ping_target(d['ip'])
    if path == '/api/dns':
        return resolve_dns(d['host'])
    if path == '/api/packet-tracer':
        return packet_tracer(d['port'], d['username'], d['password'])
    raise ValueError('Unknown endpoint.')
if __name__ == '__main__':
    sys.exit(main())
