"""Verify subnet and diagnostic boundaries without network access."""

import unittest

import server


class ServerTests(unittest.TestCase):
    def test_subnet_plan(self):
        result = server.subnet_plan('192.168.1.0/24', 8)
        self.assertEqual(result['allocated'][2]['cidr'], '192.168.1.64/27')
        self.assertEqual(len(result['allocated']), 8)

    def test_overlap(self):
        result = server.overlaps(['192.168.1.0/24', '192.168.1.64/26'])
        self.assertEqual(len(result['overlaps']), 1)

    def test_authorized_ip_boundary(self):
        self.assertEqual(server.authorized_ip('127.0.0.1'), '127.0.0.1')
        with self.assertRaises(ValueError):
            server.authorized_ip('8.8.8.8')


if __name__ == '__main__':
    unittest.main()
