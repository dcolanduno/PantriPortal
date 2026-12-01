import os
import secrets
import threading
import unittest
from unittest.mock import patch

import test_app
from test_app import client, server


class AccountRecoveryTests(unittest.TestCase):
    setUpClass = classmethod(test_app.AppTests.setUpClass.__func__)
    tearDownClass = classmethod(test_app.AppTests.tearDownClass.__func__)
    call = test_app.AppTests.call
    register = test_app.AppTests.register

    def setUp(self):
        server.RATE.clear()
        self.user = client()
        self.admin = client()
        self.credentials = {'name': 'test_' + secrets.token_hex(6), 'password': secrets.token_urlsafe(24)}
        self.csrf = test_app.AppTests.complete_signup(self, self.user, self.credentials)['csrf']
        admin = self.register(self.admin)
        self.admin_csrf = admin['csrf']
        with server.db() as c:
            c.execute("UPDATE users SET role='admin' WHERE name=?", (admin['name'],))
            self.uid = c.execute('SELECT id FROM users WHERE name=?', (self.credentials['name'],)).fetchone()[0]
            c.execute('DELETE FROM recovery_addresses WHERE user_id=?', (self.uid,))

    def test_enroll_forgot_reset_and_admin_reset(self):
        sent = []
        ready = threading.Event()
        alert = threading.Event()

        def capture(*args):
            sent.append(args)
            ready.set()

        with patch.dict(os.environ, PANTRY_SMTP_HOST='relay.example', PANTRY_SMTP_FROM='sender@example.net'), patch.object(server.recovery, 'deliver', side_effect=capture), patch.object(server.recovery, 'send_message', side_effect=lambda *args: alert.set()):
            enrollment = {'email': 'user@example.net', 'password': self.credentials['password']}
            self.call(self.user, '/api/account/recovery', 'POST', enrollment, self.csrf, 202)
            self.assertIsNone(self.call(self.user, '/api/account/recovery')['email'])
            verify = sent.pop()[2]
            self.call(client(), '/api/account/verify', 'POST', {'token': verify})
            self.call(client(), '/api/account/verify', 'POST', {'token': verify}, status=400)
            self.assertEqual(self.call(self.user, '/api/account/recovery')['email'], enrollment['email'])

            self.call(self.user, '/api/admin/ops/users/reset-password', 'POST', {'id': self.uid}, self.csrf, 403)
            users = self.call(self.admin, '/api/admin/ops/users')
            self.assertTrue(next(row for row in users['users'] if row['id'] == self.uid)['recovery_verified'])
            self.assertNotIn(enrollment['email'], str(users))

            ready.clear()
            anonymous = client()
            expected = self.call(anonymous, '/api/account/forgot', 'POST', {'name': enrollment['email'].upper()}, status=202)
            self.assertTrue(ready.wait(5))
            email, kind, reset = sent.pop()
            self.assertEqual((email, kind), (enrollment['email'], 'reset'))
            self.assertEqual(expected, self.call(anonymous, '/api/account/forgot', 'POST', {'name': 'missing-user'}, status=202))
            with server.db() as c:
                self.assertIsNone(c.execute('SELECT 1 FROM recovery_links WHERE digest=?', (reset,)).fetchone())

            self.call(self.admin, '/api/admin/ops/users/reset-password', 'POST', {'id': self.uid}, self.admin_csrf, 202)
            admin_reset = sent.pop()[2]
            new_password = secrets.token_urlsafe(24)
            self.call(anonymous, '/api/account/reset', 'POST', {'token': admin_reset, 'password': new_password})
            self.assertTrue(alert.wait(5))
            for stale in (admin_reset, reset, verify):
                error = self.call(anonymous, '/api/account/reset', 'POST', {'token': stale, 'password': new_password}, status=400)
                self.assertEqual(error['code'], 'PP-RECOVERY-LINK')
            self.call(self.user, '/api/items', status=401)
            self.call(anonymous, '/api/login', 'POST', self.credentials, status=401)
            self.call(anonymous, '/api/login', 'POST', dict(self.credentials, password=new_password))
            metrics = self.call(self.admin, '/api/admin/ops/metrics?days=1')
            self.assertTrue(any(e['error_code'] == 'PP-RECOVERY-LINK' for e in metrics['errors']))
            logs = self.call(self.admin, '/api/admin/ops/logs?code=PP-RECOVERY-LINK&status=400')
            self.assertGreaterEqual(logs['total'], 3)
            for secret in (verify, reset, admin_reset, new_password, enrollment['email']):
                self.assertNotIn(secret, str(logs))

    def test_smtp_465_uses_tls_before_authentication(self):
        settings = dict(PANTRY_SMTP_HOST='relay.example', PANTRY_SMTP_PORT='465',
                        PANTRY_SMTP_FROM='sender@example.net', PANTRY_SMTP_USERNAME='sender@example.net',
                        PANTRY_SMTP_PASSWORD='test-fixture-secret')
        with patch.dict(os.environ, settings), patch.object(server.recovery.smtplib, 'SMTP_SSL') as relay, patch.object(server.recovery.smtplib, 'SMTP') as plaintext:
            server.recovery.deliver('user@example.net', 'signup', 'fixture-token')
            relay.assert_called_once()
            plaintext.assert_not_called()
            smtp = relay.return_value.__enter__.return_value
            smtp.starttls.assert_not_called()
            smtp.login.assert_called_once_with(settings['PANTRY_SMTP_USERNAME'], settings['PANTRY_SMTP_PASSWORD'])
            message = smtp.send_message.call_args.args[0]
            self.assertIn('#signup-account=fixture-token', message.get_content())

    def test_relay_failure_removes_token_and_records_code(self):
        with patch.dict(os.environ, PANTRY_SMTP_HOST='relay.example', PANTRY_SMTP_FROM='sender@example.net'), patch.object(server.recovery, 'deliver', side_effect=OSError):
            result = self.call(self.user, '/api/account/recovery', 'POST',
                               {'email': 'user@example.net', 'password': self.credentials['password']}, self.csrf, 503)
        self.assertEqual(result['code'], 'PP-RECOVERY-MAIL')
        with server.db() as c:
            self.assertIsNone(c.execute('SELECT 1 FROM recovery_links WHERE user_id=?', (self.uid,)).fetchone())
