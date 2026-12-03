"""Household storage rooms, categories, and box contents."""
import json
import math
import re
import secrets
import time

DEFAULT_LOCATIONS = {
    'kitchen': ('Pantry','Refrigerator','Freezer','Other'),
    'home': ('Bathroom','Closet','Medicine cabinet','Utility closet','Laundry room','Garage','Workshop','Other'),
}


def locations(c, home):
    names = {name.casefold(): name for values in DEFAULT_LOCATIONS.values() for name in values}
    for row in c.execute('SELECT name FROM home_locations WHERE home_id=? ORDER BY name', (home,)):
        names.setdefault(row['name'].casefold(), row['name'])
    for row in c.execute("SELECT DISTINCT json_extract(i.body,'$.location') AS name FROM items i JOIN users u ON u.id=i.user_id WHERE u.home_id=? AND u.approved=1", (home,)):
        if isinstance(row['name'], str) and row['name'].strip():
            names.setdefault(row['name'].casefold(), row['name'])
    return names


def initialize(c):
    c.execute('BEGIN IMMEDIATE')
    c.execute("""CREATE TABLE IF NOT EXISTS storage_types (
        id TEXT PRIMARY KEY, home_id TEXT NOT NULL REFERENCES homes(id),
        name TEXT NOT NULL COLLATE NOCASE, detail TEXT NOT NULL, UNIQUE(home_id,name))""")
    if c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='storage_location_boxes'").fetchone():
        return
    c.execute("""CREATE TABLE storage_location_boxes (
        id TEXT PRIMARY KEY, home_id TEXT NOT NULL REFERENCES homes(id),
        location TEXT NOT NULL COLLATE NOCASE, code TEXT COLLATE NOCASE,
        body TEXT NOT NULL, revision TEXT NOT NULL, updated REAL NOT NULL, UNIQUE(home_id,code))""")
    c.execute('CREATE INDEX storage_location_boxes_home ON storage_location_boxes(home_id,location)')
    if not c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='storage_boxes'").fetchone():
        return
    # Keep the prior tables available for release recovery. Only the shared location
    # and the replacement box table are used by the application after this migration.
    for room in c.execute('SELECT home_id,name FROM storage_rooms ORDER BY rowid').fetchall():
        home,name=room['home_id'],room['name']
        if name.casefold() not in locations(c,home):
            c.execute('INSERT INTO home_locations VALUES(?,?,?,?)',(home,'home',name,time.time()))
    for row in c.execute('SELECT b.*,r.name AS room FROM storage_boxes b JOIN storage_rooms r ON r.id=b.room_id').fetchall():
        name=locations(c,row['home_id'])[row['room'].casefold()]
        c.execute('INSERT INTO storage_location_boxes VALUES(?,?,?,?,?,?,?)',
                  (row['id'],row['home_id'],name,row['code'],row['body'],row['revision'],row['updated']))


def handle(h, u, path, api):
    if not path.startswith('/api/storage'):
        return False
    tail = path.removeprefix('/api/storage')
    if tail and not tail.startswith('/'):
        return False
    home = u['home_id']
    method = h.command
    admin = u['home_role'] == 'admin'

    def fail(status, message):
        raise api['Problem'](status, message)

    def text(value, label, maximum, required=False):
        if not isinstance(value, str) or len(value) > maximum or (required and not value.strip()):
            fail(400, f'Enter a valid {label}.')
        return value.strip()

    def amount(value, label, max_value):
        if type(value) not in (float, int) or not 0 < value <= max_value or not math.isfinite(value):
            fail(400, f'Enter a positive {label} up to {max_value:,}.')
        return value

    def box_json(row):
        return dict(json.loads(row['body']), id=row['id'], location=row['location'],
                    code=row['code'] or '', revision=row['revision'], updated=row['updated'])

    if tail == '' and method == 'GET':
        with api['db']() as c:
            places = sorted(locations(c,home).values(), key=str.casefold)
            types = [dict(r) for r in c.execute('SELECT id,name,detail FROM storage_types WHERE home_id=? ORDER BY name', (home,))]
            boxes = [box_json(r) for r in c.execute('SELECT * FROM storage_location_boxes WHERE home_id=? ORDER BY updated DESC', (home,))]
        h.send(200, {'locations': places, 'types': types, 'boxes': boxes, 'can_manage': admin})
        return True

    def clean_item(entry, types):
        if not isinstance(entry, dict):
            fail(400, 'Enter a valid item.')
        category = text(entry.get('type_id', ''), 'item type', 24)
        if category and category not in types:
            fail(400, 'Choose an item type from this household.')
        return {'name': text(entry.get('name'), 'item name', 120, True),
                'quantity': amount(entry.get('quantity'), 'item quantity', 100000),
                'type_id': category, 'notes': text(entry.get('notes', ''), 'item notes', 500),
                'fragile': entry.get('fragile') is True, 'heat': entry.get('heat') is True}

    def type_ids(c):
        return {r[0] for r in c.execute('SELECT id FROM storage_types WHERE home_id=?', (home,))}

    append_route = re.fullmatch(r'/boxes/([a-f0-9]{24})/items', tail)
    if append_route and method == 'POST':
        entry = h.body()
        identifier = append_route[1]
        with api['db']() as c:
            c.execute('BEGIN IMMEDIATE')
            row = c.execute('SELECT body FROM storage_location_boxes WHERE id=? AND home_id=?', (identifier, home)).fetchone()
            if not row:
                fail(404, 'Storage box not found.')
            box = json.loads(row['body'])
            if len(box['items']) >= 150:
                fail(409, 'This box already has 150 item rows.')
            box['items'].append(clean_item(entry, type_ids(c)))
            c.execute('UPDATE storage_location_boxes SET body=?,revision=?,updated=? WHERE id=?',
                      (json.dumps(box, ensure_ascii=False), secrets.token_hex(16), time.time(), identifier))
            api['record_activity'](c, u, None, 'storage.item.added', 'An item was added to a storage box')
        h.send(201, {'id': identifier})
        return True

    route = re.fullmatch(r'/(types|boxes)(?:/([a-f0-9]{24}))?', tail)
    if not route:
        fail(404, 'Storage route not found.')
    kind, identifier = route.groups()
    if (method == 'POST' and identifier) or (method in ('PUT', 'DELETE') and not identifier) or method not in ('POST', 'PUT', 'DELETE'):
        fail(405, 'Choose a valid storage action.')
    if (kind != 'boxes' or method == 'DELETE') and not admin:
        fail(403, 'Household administrator access is required.')

    data = h.body(200_000) if method != 'DELETE' else h.body()
    if kind == 'boxes' and method != 'DELETE':
        image = text(data.get('image', ''), 'label photo', 80)
        if image:
            if not re.fullmatch(r'/media/[a-f0-9]{64}\.jpg', image):
                fail(400, 'Upload a label photo from this household.')
            h.check_image_owner(image, u)

    table = {'types': 'storage_types', 'boxes': 'storage_location_boxes'}[kind]
    with api['db']() as c:
        c.execute('BEGIN IMMEDIATE')
        row = c.execute(f'SELECT * FROM {table} WHERE home_id=? AND id=?', (home, identifier)).fetchone() if identifier else None
        if identifier and not row:
            fail(404, 'Storage record not found.')
        identifier = identifier or secrets.token_hex(12)
        if kind != 'boxes':
            if method == 'DELETE':
                in_use = c.execute("SELECT 1 FROM storage_location_boxes, json_each(body,'$.items') WHERE home_id=? AND json_extract(value,'$.type_id')=?", (home, identifier)).fetchone()
                if in_use:
                    fail(409, 'Move the boxes or reassign the items before removing this entry.')
                c.execute(f'DELETE FROM {table} WHERE id=? AND home_id=?', (identifier, home))
            else:
                name = text(data.get('name'), 'name', 80, True)
                detail = text(data.get('detail', ''), 'description', 500)
                if c.execute(f'SELECT 1 FROM {table} WHERE home_id=? AND name=? AND id<>?', (home, name, identifier)).fetchone():
                    fail(409, 'That name is already in use.')
                if row:
                    c.execute(f'UPDATE {table} SET name=?,detail=? WHERE id=?', (name, detail, identifier))
                else:
                    if c.execute(f'SELECT count(*) FROM {table} WHERE home_id=?', (home,)).fetchone()[0] >= 150:
                        fail(409, 'This household has reached the limit of 150 entries in this list.')
                    c.execute(f'INSERT INTO {table} VALUES(?,?,?,?)', (identifier, home, name, detail))
        else:
            if row and data.get('revision') != row['revision']:
                fail(409, 'This box changed. Reopen it before editing.')
            if method == 'DELETE':
                c.execute('DELETE FROM storage_location_boxes WHERE id=?', (identifier,))
            else:
                requested = text(data.get('location'), 'location', 120, True)
                location = locations(c,home).get(requested.casefold())
                if not location:
                    fail(400, 'Choose a shared location from this household.')
                code = text(data.get('code', ''), 'label code', 80) or None
                if code and c.execute('SELECT 1 FROM storage_location_boxes WHERE home_id=? AND code=? AND id<>?', (home, code, identifier)).fetchone():
                    fail(409, 'A box already uses this label code.')
                entries = data.get('items', [])
                if not isinstance(entries, list) or len(entries) > 150 or any(not isinstance(entry, dict) for entry in entries):
                    fail(400, 'A box can have up to 150 item rows.')
                types = type_ids(c)
                items = [clean_item(entry, types) for entry in entries]
                weight = data.get('weight')
                body = {'name': text(data.get('name'), 'box name', 120, True),
                        'notes': text(data.get('notes', ''), 'box notes', 1000),
                        'image': image, 'items': items,
                        'weight': None if weight is None else amount(weight, 'box weight', 100000),
                        'weight_unit': 'kg' if data.get('weight_unit') == 'kg' else 'lb',
                        'fragile': data.get('fragile') is True, 'heat': data.get('heat') is True}
                values = (location, code, json.dumps(body, ensure_ascii=False), secrets.token_hex(16), time.time())
                if row:
                    c.execute('UPDATE storage_location_boxes SET location=?,code=?,body=?,revision=?,updated=? WHERE id=?', (*values, identifier))
                else:
                    if c.execute('SELECT count(*) FROM storage_location_boxes WHERE home_id=?', (home,)).fetchone()[0] >= 500:
                        fail(409, 'This household has reached the limit of 500 boxes.')
                    c.execute('INSERT INTO storage_location_boxes VALUES(?,?,?,?,?,?,?)', (identifier, home, *values))
        api['record_activity'](c, u, None, 'storage.' + method.lower(), f'Storage {kind} changed')
    h.send(201 if method == 'POST' else 200, {'id': identifier})
    return True
