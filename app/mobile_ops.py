"""Native account lifecycle using the existing session and household boundaries."""
import hmac
import secrets


def handle(h, u, path, api):
    if path == '/api/mobile/household-transfer' and h.command == 'POST':
        return transfer(h, u, api)
    if path != '/api/mobile/account' or h.command != 'DELETE':
        return False
    return delete_account(h, u, api)


def delete_account(h, u, api, *, administrator=False):
    fail = api['Problem']
    ops = api['ops']
    data = h.body()
    if not administrator and data.get('confirmation') != 'DELETE':
        raise fail(400, 'Type DELETE to confirm permanent deletion of your personal data.')
    password = data.get('password')
    if not isinstance(password, str) or not 12 <= len(password) <= 128:
        raise fail(400, 'Enter your current password.')
    actor_id = u['user_id']
    api['limit']('delete-account:' + actor_id, 5, 900)
    with api['db']() as c:
        c.execute('BEGIN IMMEDIATE')
        actor = c.execute('SELECT * FROM users WHERE id=? AND disabled=0 AND approved=1', (actor_id,)).fetchone()
        if not actor or (administrator and not ops.full_admin(actor, c)):
            raise fail(403, 'A full administrator is required to delete another account.' if administrator else 'Sign in again before deleting your account.')
        if not hmac.compare_digest(api['pw'](password, actor['salt']), actor['password']):
            raise fail(403, 'Your current password was not recognized.')
        if administrator:
            target = data.get('id')
            if not isinstance(target, str):
                raise fail(400, 'Choose a valid account identifier.')
            if target == actor_id:
                raise fail(409, 'Use your account settings to delete your own account.')
            u = c.execute("SELECT *,id AS user_id FROM users WHERE id=? AND password<>''", (target,)).fetchone()
            if not u:
                raise fail(404, 'Account not found.')
            if data.get('confirmation') != u['name']:
                raise fail(400, 'Type the account username to confirm deletion.')
        else:
            u = c.execute('SELECT *,id AS user_id FROM users WHERE id=?', (actor_id,)).fetchone()
        if ops.primary_admin(u, c):
            raise fail(409, 'The protected main administrator cannot be deleted.')
        others = c.execute('SELECT id,home_role FROM users WHERE home_id=? AND id<>? AND approved=1 AND disabled=0 ORDER BY created', (u['home_id'], u['user_id'])).fetchall()
        if others and u['home_role'] == 'admin' and not any(x['home_role'] == 'admin' for x in others):
            raise fail(409, 'Another household administrator is required before deleting this account. Contact the administrator to transfer household ownership.')
        uid = u['user_id']
        if not others and c.execute('SELECT 1 FROM users WHERE home_id=? AND id<>? AND disabled=0 AND approved=0', (u['home_id'], uid)).fetchone():
            raise fail(409, 'Review pending household join requests before deleting the only active household account.')
        if administrator and not others and c.execute("SELECT 1 FROM users WHERE home_id=? AND id<>? AND password<>''", (u['home_id'], uid)).fetchone():
            raise fail(409, 'Restore access for another household member before deleting this account.')
        if others:
            successor = next((x['id'] for x in others if x['home_role'] == 'admin'), others[0]['id'])
            c.execute('UPDATE items SET user_id=? WHERE user_id=?', (successor, uid))
            c.execute('UPDATE recipes SET owner_id=? WHERE owner_id=?', (successor, uid))
        else:
            c.execute('DELETE FROM items WHERE user_id=?', (uid,))
            c.execute('DELETE FROM recipes WHERE home_id=?', (u['home_id'],))
            for table in ('storage_location_boxes','storage_boxes','storage_rooms','storage_types'):
                if not c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",(table,)).fetchone():
                    continue
                c.execute('DELETE FROM '+table+' WHERE home_id=?', (u['home_id'],))
            c.execute('DELETE FROM home_locations WHERE home_id=?', (u['home_id'],))
            c.execute('DELETE FROM activity WHERE home_id=?', (u['home_id'],))
            c.execute('UPDATE homes SET name=?,join_code=? WHERE id=?', ('Deleted household', secrets.token_urlsafe(18), u['home_id']))
        lists = [r['id'] for r in c.execute('SELECT id FROM grocery_lists WHERE user_id=?', (uid,))]
        for lid in lists:
            for table in ('grocery_lines', 'grocery_generations', 'grocery_plan_sources'):
                c.execute('DELETE FROM ' + table + ' WHERE list_id=?', (lid,))
        for table in ('sessions', 'imports', 'recipe_sources', 'user_settings', 'meal_plans', 'grocery_lists', 'medicine_records', 'medicine_cabinets', 'medicine_benefit_entries', 'medicine_benefit_profiles', 'recovery_links', 'recovery_addresses', 'password_alerts', 'admin_permissions'):
            c.execute('DELETE FROM ' + table + ' WHERE user_id=?', (uid,))
        c.execute('DELETE FROM personal_recipes WHERE owner_id=?', (uid,))
        # Shared household records and audit signatures must survive account removal.
        # A disabled anonymous row preserves their foreign keys without retaining login credentials.
        shared = [r['body'] for r in c.execute('SELECT body FROM items WHERE user_id IN (SELECT id FROM users WHERE home_id=?)', (u['home_id'],))]
        shared += [r['body'] for r in c.execute('SELECT body FROM recipes WHERE home_id=?', (u['home_id'],))]
        shared += [r['body'] for r in c.execute('SELECT body FROM meal_plans WHERE user_id IN (SELECT id FROM users WHERE home_id=? AND id<>?)', (u['home_id'], uid))]
        shared += [r['body'] for r in c.execute('SELECT l.body FROM grocery_lines l JOIN grocery_lists g ON g.id=l.list_id JOIN users owner ON owner.id=g.user_id WHERE owner.home_id=? AND owner.id<>?', (u['home_id'], uid))]
        shared += [r['body'] for r in c.execute('SELECT body FROM personal_recipes WHERE owner_id IN (SELECT id FROM users WHERE home_id=? AND id<>?)', (u['home_id'], uid))]
        shared += [r['body'] for r in c.execute('SELECT body FROM storage_location_boxes WHERE home_id=?', (u['home_id'],))]
        media = c.execute('SELECT id FROM media WHERE user_id=?', (uid,)).fetchall()
        removable = [r['id'] for r in media if not any('/media/' + r['id'] + '.jpg' in body for body in shared)]
        for mid in removable:
            c.execute('DELETE FROM media WHERE id=?', (mid,))
        if others:
            c.execute('UPDATE media SET user_id=? WHERE user_id=?', (successor, uid))
        c.execute('UPDATE users SET name=?,salt=?,password=?,disabled=1,approved=0,role=? WHERE id=?', ('deleted_' + secrets.token_hex(12), secrets.token_hex(16), '', 'user', uid))
        if administrator:
            ops.append_event({'user_id': actor_id, 'name': actor['name']}, h.command, '/api/admin/ops/users', 'account.deleted',
                             target=uid, reference=h.request_id,
                             message='Administrator deleted an account and revoked its sessions.', c=c)
    for mid in removable:
        (api['MEDIA'] / (mid + '.jpg')).unlink(missing_ok=True)
    h.send(200, {'ok': True, 'message': 'Account and personal records deleted. Shared records used by other household members and security audit history are retained.'})
    return True


def transfer(h, u, api):
    fail = api['Problem']
    d = h.body()
    password = d.get('password')
    if u['home_role'] != 'admin':
        raise fail(403, 'Only a household administrator can transfer household ownership.')
    if not isinstance(password, str) or not 12 <= len(password) <= 128:
        raise fail(400, 'Enter your current password.')
    api['limit']('transfer-home:' + u['user_id'], 5, 900)
    with api['db']() as c:
        c.execute('BEGIN IMMEDIATE')
        owner = c.execute('SELECT * FROM users WHERE id=?', (u['user_id'],)).fetchone()
        if owner['home_role'] != 'admin' or owner['disabled'] or not owner['approved']:
            raise fail(403, 'Household ownership changed. Refresh before continuing.')
        if api['ops'].primary_admin(u, c):
            raise fail(409, 'The protected main administrator retains household administrator access.')
        if not hmac.compare_digest(api['pw'](password, owner['salt']), owner['password']):
            raise fail(403, 'Your current password was not recognized.')
        target = c.execute('SELECT * FROM users WHERE id=? AND home_id=? AND id<>? AND approved=1 AND disabled=0', (d.get('id'), u['home_id'], u['user_id'])).fetchone()
        if not target:
            raise fail(404, 'Choose another approved member of your household.')
        c.execute("UPDATE users SET home_role='admin' WHERE id=?", (target['id'],))
        c.execute("UPDATE users SET home_role='member' WHERE id=?", (u['user_id'],))
    h.send(200, {'ok': True})
    return True
