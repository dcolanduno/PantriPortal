"""Native sessions retain web CSRF, household isolation and administrator protection."""
import secrets
import unittest
import urllib.request
import json
import test_app as webtests
from test_app import client, server

class MobileTests(unittest.TestCase):
    setUpClass = classmethod(webtests.AppTests.setUpClass.__func__)
    tearDownClass = classmethod(webtests.AppTests.tearDownClass.__func__)
    call = webtests.AppTests.call
    register = webtests.AppTests.register

    def setUp(self):
        server.RATE.clear()
        self.web = client()
        self.name = 'mobile_' + secrets.token_hex(5)
        self.password = secrets.token_urlsafe(24)
        self.auth = webtests.AppTests.complete_signup(self, self.web, {'name': self.name, 'password': self.password}, '/api/mobile/register')

    def native(self, path, method='GET', body=None, status=200, token=None, csrf=None):
        req = urllib.request.Request(self.base + path, method=method,
            data=json.dumps(body).encode() if body is not None else None,
            headers={'Content-Type':'application/json', 'Origin':self.base,
                     'Authorization':'Bearer ' + (self.auth['session_token'] if token is None else token),
                     'X-CSRF-Token':self.auth['csrf'] if csrf is None else csrf})
        try: response = urllib.request.urlopen(req)
        except urllib.error.HTTPError as e: response = e
        self.assertEqual(response.status, status)
        return json.loads(response.read())

    def test_native_login_and_web_response_boundaries(self):
        self.assertEqual(self.native('/api/me')['name'], self.name)
        self.native('/api/items', 'POST', {'name':'Native beans'}, 201)
        self.assertEqual(len(self.native('/api/items')['items']), 1)
        self.native('/api/items', 'POST', {'name':'No CSRF'}, 403, csrf='bad')
        self.native('/api/items', status=401, token='invalid')
        web_auth = self.call(client(), '/api/login', 'POST', {'name':self.name,'password':self.password})
        self.assertNotIn('session_token', web_auth)
        other = self.register(client())
        self.assertNotIn('session_token', other)
        self.native('/api/logout', 'POST', {})
        self.native('/api/items', status=401)

    def test_account_deletion_reauth_and_private_cleanup(self):
        self.native('/api/mobile/account','DELETE',{'password':self.password,'confirmation':'wrong'},400)
        self.native('/api/mobile/account','DELETE',{'password':'incorrect-password','confirmation':'DELETE'},403)
        self.native('/api/mobile/account','DELETE',{'password':self.password,'confirmation':'DELETE'},403,csrf='bad')
        doctor = self.native('/api/medicine/records','POST',{'kind':'doctor','name':'Private doctor'},201)
        item = self.native('/api/items','POST',{'name':'Shared beans'},201)['item']
        with server.db() as c:
            uid=c.execute('SELECT id FROM users WHERE name=?',(self.name,)).fetchone()['id']
            c.execute('INSERT INTO user_settings VALUES(?,?,?)',(uid,'{}',0))
        self.native('/api/mobile/account','DELETE',{'password':self.password,'confirmation':'DELETE'})
        self.native('/api/me',status=200)  # Optional-auth endpoint reports a signed-out account.
        self.native('/api/items',status=401)
        with server.db() as c:
            u=c.execute('SELECT * FROM users WHERE id=?',(uid,)).fetchone()
            self.assertEqual(u['disabled'],1)
            self.assertNotEqual(u['name'],self.name)
            self.assertEqual(u['password'],'')
            self.assertIsNone(c.execute('SELECT 1 FROM medicine_records WHERE id=?',(doctor['id'],)).fetchone())
            self.assertIsNone(c.execute('SELECT 1 FROM user_settings WHERE user_id=?',(uid,)).fetchone())
            self.assertIsNone(c.execute('SELECT 1 FROM items WHERE id=?',(item['id'],)).fetchone())
        self.call(client(),'/api/mobile/login','POST',{'name':self.name,'password':self.password},status=401)

    def test_protected_admin_cannot_be_deleted(self):
        from unittest.mock import patch
        with patch.object(server.ops, 'primary_admin', return_value=True):
            self.native('/api/mobile/account','DELETE',{'password':self.password,'confirmation':'DELETE'},409)
        self.assertEqual(self.native('/api/me')['name'],self.name)

    def test_other_household_remains_isolated(self):
        other_client=client();other=self.register(other_client)
        self.native('/api/items','POST',{'name':'Private household'},201)
        self.assertEqual(self.call(other_client,'/api/items')['items'],[])

    def test_shared_records_survive_deletion_and_transfer_requires_reauth(self):
        home=self.native('/api/home')
        member_client=client();member_name='member_'+secrets.token_hex(5)
        self.assertTrue(webtests.AppTests.complete_signup(self, member_client, {'name':member_name,'password':self.password,'join_code':home['join_code']})['pending_approval'])
        member=next(m for m in self.native('/api/home')['members'] if m['name']==member_name)
        self.native('/api/home/approve','POST',{'id':member['id'],'action':'approve'})
        import base64, io
        from PIL import Image
        raw=io.BytesIO();Image.new('RGB',(4,4),'green').save(raw,format='PNG')
        encoded='data:image/png;base64,'+base64.b64encode(raw.getvalue()).decode()
        photo=self.native('/api/upload','POST',{'image':encoded},201)['image']
        item=self.native('/api/items','POST',{'name':'Shared rice','image':photo},201)['item']
        private_raw=io.BytesIO();Image.new('RGB',(4,4),'blue').save(private_raw,format='PNG')
        private=self.native('/api/upload','POST',{'image':'data:image/png;base64,'+base64.b64encode(private_raw.getvalue()).decode()},201)['image']
        self.native('/api/mobile/account','DELETE',{'password':self.password,'confirmation':'DELETE'},409)
        self.native('/api/mobile/household-transfer','POST',{'id':member['id'],'password':'incorrect-password'},403)
        self.native('/api/mobile/household-transfer','POST',{'id':member['id'],'password':self.password})
        self.assertEqual(self.native('/api/home')['home_role'],'member')
        self.native('/api/mobile/account','DELETE',{'password':self.password,'confirmation':'DELETE'})
        self.call(member_client,'/api/login','POST',{'name':member_name,'password':self.password})
        self.assertIn(item['id'],[i['id'] for i in self.call(member_client,'/api/items')['items']])
        member_home=self.call(member_client,'/api/home')
        self.assertEqual(member_home['home_role'],'admin')
        self.assertEqual([m['name'] for m in member_home['members']],[member_name])
        self.assertEqual(member_client.open(self.base+photo).status,200)
        self.assertFalse((server.MEDIA/private.rsplit('/',1)[-1]).exists())
