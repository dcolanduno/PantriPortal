import secrets
import unittest
from unittest.mock import patch

import test_app
from test_app import client, server


class VerifiedSignupTests(unittest.TestCase):
    setUpClass = classmethod(test_app.AppTests.setUpClass.__func__)
    tearDownClass = classmethod(test_app.AppTests.tearDownClass.__func__)
    call = test_app.AppTests.call
    begin = test_app.AppTests.begin_signup

    def setUp(self):
        server.RATE.clear()
        self.browser = client()
        suffix = secrets.token_hex(6)
        self.data = {'name': 'test_' + suffix, 'email': suffix + '@example.org', 'password': secrets.token_urlsafe(24)}

    def test_signup_requires_email_and_issues_no_session_until_verified(self):
        for email in (None, 'not-an-email', 'double..dot@example.org'):
            self.call(self.browser, '/api/register', 'POST', dict(self.data, email=email), status=400)
        response, token = self.begin(self.browser, self.data)
        self.assertTrue(response['pending'])
        self.assertNotIn('csrf', response)
        self.assertIsNone(self.call(self.browser, '/api/me')['name'])
        self.call(self.browser, '/api/login', 'POST', self.data, status=401)
        link = {'token': token, 'password': self.data['password']}
        self.call(self.browser, '/api/account/signup', 'POST', dict(link, password='wrong-long-password'), status=403)
        self.call(self.browser, '/api/account/signup', 'POST', link)
        self.call(self.browser, '/api/account/signup', 'POST', link, status=400)
        self.assertIsNone(self.call(self.browser, '/api/me')['name'])
        for name in (self.data['name'], self.data['email'].upper()):
            result = self.call(self.browser, '/api/login', 'POST', dict(self.data, name=name))
            self.assertEqual(result['name'], self.data['name'])
            self.assertEqual(self.call(self.browser, '/api/account/recovery')['email'], self.data['email'])

    def test_username_is_optional(self):
        details = dict(self.data, name='')
        _, token = self.begin(self.browser, details)
        self.call(self.browser, '/api/account/signup', 'POST', {'token': token, 'password': details['password']})
        result = self.call(self.browser, '/api/login', 'POST', dict(details, name=details['email']))
        self.assertTrue(result['name'].startswith('member-'))

    def test_signup_saves_profile_and_recipe_import_preferences(self):
        profile = {'display_name': 'Pantri Test User', 'diet': 'vegetarian', 'servings': '4', 'recipe_services': ['paprika', 'pepperplate']}
        details = dict(self.data, profile=profile)
        response, token = self.begin(self.browser, details)
        self.assertTrue(response['pending'])
        self.call(self.browser, '/api/account/signup', 'POST', {'token': token, 'password': details['password']})
        user = self.call(self.browser, '/api/login', 'POST', details)
        stored = self.call(self.browser, '/api/settings')['settings']
        for key, value in profile.items():
            self.assertEqual(stored[key], value)
        updated = self.call(self.browser, '/api/settings', 'PUT', {'settings': {'max_time': '30'}}, user['csrf'])['settings']
        self.assertEqual(updated['display_name'], profile['display_name'])
        self.assertEqual(updated['recipe_services'], profile['recipe_services'])
        providers = self.call(client(), '/api/signup/recipe-services')['providers']
        self.assertTrue(any(p['id']=='paprika' for p in providers))

    def test_unconfigured_or_failed_mail_leaves_no_account_and_retry_works(self):
        with patch.object(server.recovery, 'configured', return_value=False):
            self.call(self.browser, '/api/register', 'POST', self.data, status=503)
        with patch.object(server.recovery, 'configured', return_value=True), patch.object(server.recovery, 'deliver', side_effect=OSError):
            self.call(self.browser, '/api/register', 'POST', self.data, status=503)
        with server.db() as c:
            self.assertIsNone(c.execute('SELECT 1 FROM pending_signups WHERE name=?', (self.data['name'],)).fetchone())
            self.assertIsNone(c.execute('SELECT 1 FROM users WHERE name=?', (self.data['name'],)).fetchone())
        _, token = self.begin(self.browser, self.data)
        self.call(self.browser, '/api/account/signup', 'POST', {'token': token, 'password': self.data['password']})
        duplicate = dict(self.data, name=self.data['name'] + '_2', email=self.data['email'].upper())
        _, token = self.begin(self.browser, duplicate)
        self.call(self.browser, '/api/account/signup', 'POST', {'token': token, 'password': duplicate['password']}, status=409)
