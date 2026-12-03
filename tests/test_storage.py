import unittest
from test_app import AppTests, client


class StorageTests(unittest.TestCase):
    setUpClass = classmethod(AppTests.setUpClass.__func__)
    tearDownClass = classmethod(AppTests.tearDownClass.__func__)
    call = AppTests.call
    register = AppTests.register

    def test_box_lifecycle_and_household_boundaries(self):
        owner, outsider = client(), client()
        subject, other = self.register(owner), self.register(outsider)
        def request(path='', method='GET', payload=None, status=200, browser=owner, session=subject):
            return self.call(browser, '/api/storage'+path, method, payload, session['csrf'], status)
        room = 'Test dining room'
        self.call(owner, '/api/locations', 'POST', {'name':room,'mode':'home'}, subject['csrf'], 201)
        category = request('/types', 'POST', {'name':'Kitchenware'}, 201)['id']
        box = {'name':'Moving box', 'location':room, 'code':'GAR-014', 'weight':15,
               'items':[{'name':'Dinner plates','quantity':6,'type_id':category,'fragile':True}]}
        identifier = request('/boxes', 'POST', box, 201)['id']
        stored, = request()['boxes']
        self.assertEqual((stored['weight'],stored['items'][0]['quantity']), (15,6))
        self.assertTrue(stored['items'][0]['fragile'])
        request('/boxes','POST',dict(box,code='gar-014'),409)
        self.call(owner, '/api/locations?mode=home&name=Test+dining+room', 'DELETE', {}, subject['csrf'], 409)
        request('/types/'+category,'DELETE',{},409)
        self.assertEqual(request(browser=outsider,session=other)['boxes'],[])
        request('/boxes/'+identifier,'PUT',dict(box,revision=stored['revision']),404,outsider,other)
        request('/boxes','POST',box,400,outsider,other)
        request('/boxes/'+identifier,'PUT',dict(box,revision=stored['revision'],name='Moved contents'))
        request('/boxes/'+identifier,'PUT',dict(box,revision=stored['revision']),409)
        item={'name':'Mugs','quantity':4,'type_id':category}
        request('/boxes/'+identifier+'/items','POST',item,404,outsider,other)
        request('/boxes/'+identifier+'/items','POST',item,201)
        self.assertEqual([item['name'] for item in request()['boxes'][0]['items']],['Dinner plates','Mugs'])
        new_revision = request()['boxes'][0]['revision']
        request('/boxes/'+identifier,'DELETE',{'revision':new_revision})
        self.call(owner, '/api/locations?mode=home&name=Test+dining+room', 'DELETE', {}, subject['csrf'])
        request('/types/'+category,'DELETE',{})
        self.assertEqual(request()['boxes'],[])
