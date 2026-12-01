"""Verified recovery addresses and single-use email links."""
import hashlib
import hmac
import json
import os
import re
import secrets
import smtplib
import ssl
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from email.message import EmailMessage

TTL = 30 * 60
VERIFICATION_TTL = 60 * 60
MAIL_POOL = ThreadPoolExecutor(max_workers=2)
MAIL_SLOTS = threading.BoundedSemaphore(16)
EMAIL = re.compile(r"[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+")


def initialize(api):
    with api['db']() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS recovery_addresses(
            user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            email TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS recovery_links(
            digest TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            kind TEXT NOT NULL, email TEXT NOT NULL, salt TEXT NOT NULL, expires REAL NOT NULL
        );
        CREATE TABLE IF NOT EXISTS pending_signups(
            digest TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, salt TEXT NOT NULL,
            password TEXT NOT NULL, invite TEXT NOT NULL, setup TEXT NOT NULL, expires REAL NOT NULL
        );
        CREATE TABLE IF NOT EXISTS pending_signup_profiles(
            digest TEXT PRIMARY KEY REFERENCES pending_signups(digest) ON DELETE CASCADE,
            settings TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS password_alerts(
            reference TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            email TEXT NOT NULL, next_attempt REAL NOT NULL
        );
        CREATE INDEX IF NOT EXISTS pending_signups_expiry ON pending_signups(expires);
        CREATE INDEX IF NOT EXISTS recovery_email_lookup ON recovery_addresses(lower(email));
        CREATE INDEX IF NOT EXISTS recovery_links_user ON recovery_links(user_id, kind);
        """)


def configured():
    return bool(os.getenv('PANTRY_SMTP_HOST') and os.getenv('PANTRY_SMTP_FROM'))


MAIL_LINKS = {
    'signup': ('Verify your new PantriPortal account', 60),
    'verify': ('Verify your PantriPortal recovery email', 60),
    'reset': ('Reset your PantriPortal password', 30),
}


def send_message(email, subject, body, reference):
    message = EmailMessage()
    message['From'] = os.environ['PANTRY_SMTP_FROM']
    message['To'] = email
    message['Subject'] = subject
    message['X-PantriPortal-Reference'] = reference
    message.set_content(body)
    host = os.environ['PANTRY_SMTP_HOST']
    port = int(os.getenv('PANTRY_SMTP_PORT', '587'))
    context = ssl.create_default_context()
    # Port 465 begins TLS before any SMTP commands. Submission on other
    # ports requires a successful STARTTLS upgrade before authentication.
    connection = (smtplib.SMTP_SSL(host, port, timeout=8, context=context)
                  if port == 465 else smtplib.SMTP(host, port, timeout=8))
    with connection as smtp:
        if port != 465:
            smtp.starttls(context=context)
        username = os.getenv('PANTRY_SMTP_USERNAME')
        if username:
            smtp.login(username, os.environ['PANTRY_SMTP_PASSWORD'])
        smtp.send_message(message)


def deliver(email, kind, token):
    subject, minutes = MAIL_LINKS[kind]
    send_message(
        email, subject,
        f"{subject} by opening this single-use link:\n\n"
        f"https://www.pantriportal.com/#{kind}-account={token}\n\n"
        f"The link expires in {minutes} minutes. "
        "If you did not expect this email, you can ignore it.",
        secrets.token_hex(8),
    )


def change_password(c, api, uid, password, email, reference):
    salt = secrets.token_hex(16)
    c.execute('UPDATE users SET salt=?,password=? WHERE id=?', (salt, api['pw'](password, salt), uid))
    c.execute('DELETE FROM sessions WHERE user_id=?', (uid,))
    c.execute('DELETE FROM recovery_links WHERE user_id=?', (uid,))
    c.execute('INSERT INTO password_alerts VALUES(?,?,?,?)', (reference, uid, email, time.time()))


def password_alert(api, reference):
    if not configured():
        return
    # Reserve the next attempt before connecting so concurrent workers cannot send the same alert.
    with api['db']() as c:
        c.execute('BEGIN IMMEDIATE')
        row = c.execute('SELECT email FROM password_alerts WHERE reference=? AND next_attempt<=?',
                        (reference, time.time())).fetchone()
        if not row:
            return
        c.execute('UPDATE password_alerts SET next_attempt=? WHERE reference=?', (time.time() + 300, reference))
    try:
        send_message(row['email'], 'Your PantriPortal password changed',
                     'Your PantriPortal password was changed and existing sessions were signed out. '
                     'If you did not expect this, use Forgot password on PantriPortal or contact support.',
                     reference)
    except (OSError, smtplib.SMTPException, ValueError, KeyError):
        api['ops'].append_event(action='recovery.alert_failed', code='PP-RECOVERY-MAIL',
                                status=503, reference=reference, message='Password change alert delivery will be retried.')
        return
    with api['db']() as c:
        c.execute('DELETE FROM password_alerts WHERE reference=?', (reference,))


def dispatch_alert(api, reference):
    if MAIL_SLOTS.acquire(blocking=False):
        def attempt():
            try:
                password_alert(api, reference)
            finally:
                MAIL_SLOTS.release()
        MAIL_POOL.submit(attempt)


def retry_alerts(api):
    def worker():
        while True:
            try:
                with api['db']() as c:
                    rows = c.execute('SELECT reference FROM password_alerts WHERE next_attempt<=? LIMIT 50',
                                     (time.time(),)).fetchall()
                for row in rows:
                    dispatch_alert(api, row['reference'])
            except Exception as error:
                api['ops'].record_exception(error, secrets.token_hex(8))
            time.sleep(60)
    threading.Thread(target=worker, daemon=True, name='password-alerts').start()


USERNAME = re.compile(r'[a-zA-Z0-9_.-]{3,40}')


def valid_email(email):
    if not isinstance(email, str) or len(email) > 254 or not EMAIL.fullmatch(email):
        return False
    local, domain = email.split('@')
    return (len(local) <= 64 and not local.startswith('.') and not local.endswith('.')
            and '..' not in local and all(0 < len(label) <= 63 and not label.startswith('-')
                                         and not label.endswith('-') for label in domain.split('.')))


def valid_identifier(name):
    return isinstance(name, str) and (USERNAME.fullmatch(name) or valid_email(name))


def find_user(c, identifier):
    identifier = identifier.lower()
    if '@' not in identifier:
        return c.execute('SELECT * FROM users WHERE name=?', (identifier,)).fetchone()
    rows = c.execute(
        """SELECT u.* FROM users u JOIN recovery_addresses a ON a.user_id=u.id
           WHERE lower(a.email)=? LIMIT 2""", (identifier,)
    ).fetchall()
    return rows[0] if len(rows) == 1 else None


def require_unique_email(c, email, problem, uid=''):
    if c.execute('SELECT 1 FROM recovery_addresses WHERE lower(email)=? AND user_id<>?',
                 (email.lower(), uid)).fetchone():
        raise problem(409, 'This email address is already verified for another account.')


def signup_options(c, name, invite, setup, problem):
    if name == 'dcolanduno':
        raise problem(409, 'This account name is reserved for the main administrator.')
    if setup:
        row = c.execute("SELECT value FROM config WHERE key='admin_setup'").fetchone()
        if not row or not row['value'] or not hmac.compare_digest(setup, row['value']):
            raise problem(403, 'This administrator setup link is invalid or was already used.')
    if c.execute('SELECT 1 FROM users WHERE name=?', (name,)).fetchone():
        raise problem(409, 'That username is already taken.')
    if not invite:
        return None
    home = c.execute('SELECT id FROM homes WHERE join_code=?', (invite,)).fetchone()
    if not home:
        raise problem(404, 'That household invite code was not recognized.')
    return home['id']


def profile_settings(data, api, previous=None):
    problem = api['Problem']
    if not isinstance(data, dict):
        raise problem(400, 'Check your account and recipe preferences.')
    previous = previous or {}
    cleaned = {}
    fields = {'display_name': 100, 'diet': 80, 'allergens': 500, 'servings': 3, 'max_time': 3}
    for key, maximum in fields.items():
        value = data.get(key, previous.get(key, ''))
        if not isinstance(value, str) or len(value) > maximum:
            raise problem(400, 'Check the length of your account and recipe preferences.')
        value = value.strip()
        if key in ('servings', 'max_time') and value and not re.fullmatch(r'[0-9]{1,3}', value):
            raise problem(400, 'Servings and maximum time must be whole numbers.')
        cleaned[key] = value
    allowed = {provider['id'] for provider in api['recipe_providers']()}
    sources = data.get('recipe_services', previous.get('recipe_services', []))
    if not isinstance(sources, list) or len(sources) > len(allowed) or any(
        not isinstance(source, str) or source not in allowed for source in sources
    ):
        raise problem(400, 'Choose recipe services from the list.')
    cleaned['recipe_services'] = list(dict.fromkeys(sources))
    return cleaned


def register(h, data, api):
    problem = api['Problem']
    name, email, password = data.get('name', ''), data.get('email'), data.get('password')
    invite, setup = data.get('join_code', ''), data.get('setup', '')
    if not isinstance(name, str) or (name and not USERNAME.fullmatch(name)):
        raise problem(400, 'Use a 3–40 character username or leave it blank.')
    if not isinstance(password, str) or not 12 <= len(password) <= 128:
        raise problem(400, 'Use a password of 12–128 characters.')
    if not valid_email(email):
        raise problem(400, 'Enter a valid email address to create your account.')
    if not isinstance(invite, str) or len(invite) > 30:
        raise problem(400, 'Enter a household invite code.')
    if not isinstance(setup, str) or len(setup) > 128:
        raise problem(403, 'This administrator setup link is invalid or was already used.')
    name = name.lower() if name else 'member-' + secrets.token_hex(10)
    invite, setup = invite.strip().upper(), digest(setup) if setup else ''
    profile = profile_settings(data.get('profile', {}), api)
    require_mail(problem)
    api['limit']('signup-email:' + digest(email.lower()), 5, 3600)
    token, salt, now = secrets.token_urlsafe(32), secrets.token_hex(16), time.time()
    with api['db']() as c:
        c.execute('BEGIN IMMEDIATE')
        signup_options(c, name, invite, setup, problem)
        c.execute('DELETE FROM pending_signups WHERE expires<=?', (now,))
        c.execute('INSERT INTO pending_signups VALUES(?,?,?,?,?,?,?,?)',
                  (digest(token), name, email, salt, api['pw'](password, salt), invite, setup, now + VERIFICATION_TTL))
        c.execute('INSERT INTO pending_signup_profiles VALUES(?,?)', (digest(token), json.dumps(profile)))
    if not send(api, email, 'signup', token, h.request_id):
        require_mail(problem, failed=True)
    h.send(202, {'pending': True, 'message': 'Check your email for the verification link. Open it and enter the password you chose to finish creating your account.'})


def verify_signup(h, data, api):
    problem = api['Problem']
    token, password = data.get('token'), data.get('password')
    if not isinstance(token, str) or not re.fullmatch(r'[a-zA-Z0-9_-]{43}', token):
        raise problem(400, 'This account link has expired or is invalid.', 'PP-RECOVERY-LINK')
    if not isinstance(password, str) or not 12 <= len(password) <= 128:
        raise problem(400, 'Enter the password you chose during signup.')
    uid = secrets.token_hex(16)
    with api['db']() as c:
        c.execute('BEGIN IMMEDIATE')
        row = c.execute('SELECT * FROM pending_signups WHERE digest=? AND expires>?', (digest(token), time.time())).fetchone()
        if not row:
            raise problem(400, 'This account link has expired or is invalid.', 'PP-RECOVERY-LINK')
        if not hmac.compare_digest(api['pw'](password, row['salt']), row['password']):
            raise problem(403, 'The signup password was not recognized.')
        require_unique_email(c, row['email'], problem)
        home = signup_options(c, row['name'], row['invite'], row['setup'], problem)
        approved = home is None
        if approved:
            home = secrets.token_hex(12)
            c.execute('INSERT INTO homes VALUES(?,?,?,?)',
                      (home, row['name'] + "'s Home", secrets.token_urlsafe(9)[:12].upper(), time.time()))
        role = 'admin' if row['setup'] else 'user'
        c.execute('INSERT INTO users(id,name,salt,password,role,created,home_id,home_role,approved) VALUES(?,?,?,?,?,?,?,?,?)',
                  (uid, row['name'], row['salt'], row['password'], role, time.time(), home,
                   'admin' if approved else 'member', int(approved)))
        c.execute('INSERT INTO recovery_addresses VALUES(?,?)', (uid, row['email']))
        profile = c.execute('SELECT settings FROM pending_signup_profiles WHERE digest=?', (row['digest'],)).fetchone()
        if profile:
            c.execute('INSERT INTO user_settings VALUES(?,?,?)', (uid, profile['settings'], time.time()))
        c.execute('DELETE FROM pending_signups WHERE digest=?', (row['digest'],))
        if row['setup']:
            c.execute("UPDATE config SET value='' WHERE key='admin_setup'")
    if row['setup']:
        (api['DATA'] / 'admin-setup-token').unlink(missing_ok=True)
    h.actor = {'user_id': uid, 'name': row['name']}
    h.send(200, {'pending_approval': not approved, 'message': 'Email verified. Sign in with your username or email.' if approved else
               'Email verified. Your household administrator must approve your request before you can sign in.'})


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def issue(c, row, email, kind):
    token = secrets.token_urlsafe(32)
    now = time.time()
    c.execute('DELETE FROM recovery_links WHERE expires<=?', (now,))
    if kind == 'verify':
        c.execute("DELETE FROM recovery_links WHERE user_id=? AND kind='verify'", (row['id'],))
    c.execute('INSERT INTO recovery_links VALUES(?,?,?,?,?,?)',
              (digest(token), row['id'], kind, email, row['salt'],
               now + (VERIFICATION_TTL if kind == 'verify' else TTL)))
    return token


def send(api, email, kind, token, reference):
    try:
        deliver(email, kind, token)
    except (OSError, smtplib.SMTPException, ValueError, KeyError):
        with api['db']() as c:
            table = 'pending_signups' if kind == 'signup' else 'recovery_links'
            c.execute(f'DELETE FROM {table} WHERE digest=?', (digest(token),))
        api['ops'].append_event(action='recovery.mail_failed', code='PP-RECOVERY-MAIL',
                                status=503, reference=reference, message='Recovery email could not be sent.')
        return False
    return True


def forget(api, name, reference):
    try:
        with api['db']() as c:
            c.execute('BEGIN IMMEDIATE')
            user = find_user(c, name)
            if not user or not user['approved'] or user['disabled']:
                return
            address = c.execute('SELECT email FROM recovery_addresses WHERE user_id=?', (user['id'],)).fetchone()
            row = dict(user, email=address['email']) if address else None
            if not row or c.execute("""SELECT 1 FROM recovery_links
                WHERE user_id=? AND kind='reset' AND expires>?""",
                                    (row['id'], time.time() + TTL - 120)).fetchone():
                return
            token = issue(c, row, row['email'], 'reset')
        send(api, row['email'], 'reset', token, reference)
    except Exception as error:
        api['ops'].record_exception(error, reference)
        api['ops'].append_event(action='recovery.worker_failed', code='PP-INTERNAL',
                                status=500, reference=reference, message='Recovery request could not be processed.')
    finally:
        MAIL_SLOTS.release()


def public(h, path, ip, api):
    routes = {'/api/account/forgot', '/api/account/reset', '/api/account/verify', '/api/account/signup'}
    if h.command != 'POST' or path not in routes:
        return False
    problem = api['Problem']
    api['limit']('recovery-public:' + ip, 15, 900)
    data = h.body()
    if path.endswith('/signup'):
        verify_signup(h, data, api)
        return True
    if path.endswith('/forgot'):
        name = data.get('name')
        require_mail(problem)
        if (valid_identifier(name)
                and MAIL_SLOTS.acquire(blocking=False)):
            MAIL_POOL.submit(forget, api, name.lower(), h.request_id)
        h.send(202, {'message': 'If the account has a verified recovery email, a reset link will be sent. Contact support if you cannot access your recovery email.'})
        return True
    token = data.get('token')
    kind = 'verify' if path.endswith('/verify') else 'reset'
    password = data.get('password')
    if kind == 'reset' and (not isinstance(password, str) or not 12 <= len(password) <= 128):
        raise problem(400, 'Use a password of 12–128 characters.')
    with api['db']() as c:
        c.execute('BEGIN IMMEDIATE')
        row = None
        if isinstance(token, str) and re.fullmatch(r'[a-zA-Z0-9_-]{43}', token):
            row = c.execute("""SELECT l.*,u.name FROM recovery_links l JOIN users u ON u.id=l.user_id
                WHERE l.digest=? AND l.kind=? AND l.expires>? AND l.salt=u.salt
                AND u.approved=1 AND u.disabled=0""", (digest(token), kind, time.time())).fetchone()
        if not row:
            raise problem(400, 'This account link has expired or is invalid.', 'PP-RECOVERY-LINK')
        uid = row['user_id']
        if kind == 'verify':
            require_unique_email(c, row['email'], problem, uid)
            c.execute("""INSERT INTO recovery_addresses VALUES(?,?)
                ON CONFLICT(user_id) DO UPDATE SET email=excluded.email""", (uid, row['email']))
            c.execute('DELETE FROM recovery_links WHERE user_id=?', (uid,))
        else:
            change_password(c, api, uid, password, row['email'], h.request_id)
        h.actor = {'user_id': uid, 'name': row['name']}
    if kind == 'reset':
        dispatch_alert(api, h.request_id)
    h.send(200, {'message': 'Recovery email verified.' if kind == 'verify' else 'Password changed. Sign in with your new password.'})
    return True


def account(h, user, api):
    problem = api['Problem']
    uid = user['user_id']
    if h.command == 'GET':
        with api['db']() as c:
            row = c.execute('SELECT email FROM recovery_addresses WHERE user_id=?', (uid,)).fetchone()
        h.send(200, {'email': row['email'] if row else None, 'mail_configured': configured()})
        return
    require_mail(problem)
    api['limit']('recovery-enroll:' + uid, 5, 3600)
    data = h.body()
    email, password = data.get('email'), data.get('password')
    if not valid_email(email):
        raise problem(400, 'Enter a valid recovery email address.')
    with api['db']() as c:
        c.execute('BEGIN IMMEDIATE')
        row = c.execute('SELECT * FROM users WHERE id=? AND disabled=0 AND approved=1', (uid,)).fetchone()
        if (not row or not isinstance(password, str) or not 12 <= len(password) <= 128
                or not hmac.compare_digest(api['pw'](password, row['salt']), row['password'])):
            raise problem(403, 'The current password was not recognized.')
        token = issue(c, row, email, 'verify')
    if not send(api, email, 'verify', token, h.request_id):
        require_mail(problem, failed=True)
    h.send(202, {'message': 'Check your inbox and open the verification link.'})


def require_mail(problem, failed=False):
    if failed or not configured():
        raise problem(503, 'Recovery email could not be sent.', 'PP-RECOVERY-MAIL')


def admin_reset(h, user, api):
    problem, ops = api['Problem'], api['ops']
    if not ops.full_admin(user):
        raise problem(403, 'A full administrator is required to send password reset emails.')
    uid = h.body().get('id')
    if not isinstance(uid, str) or not re.fullmatch(r'[a-f0-9]{32}', uid):
        raise problem(400, 'Choose a valid account identifier.')
    require_mail(problem)
    api['limit']('recovery-admin:' + uid, 5, 3600)
    with api['db']() as c:
        c.execute('BEGIN IMMEDIATE')
        row = c.execute('SELECT * FROM users WHERE id=? AND approved=1 AND disabled=0', (uid,)).fetchone()
        address = c.execute('SELECT email FROM recovery_addresses WHERE user_id=?', (uid,)).fetchone()
        if not row or not address or ops.primary_admin(row, c):
            raise problem(409, 'Choose an active account with a verified recovery email. The main administrator manages their own recovery.')
        token = issue(c, row, address['email'], 'reset')
    if not send(api, address['email'], 'reset', token, h.request_id):
        require_mail(problem, failed=True)
    h.send(202, {'id': uid, 'message': 'Password reset email sent to the verified recovery address.'})


def admin_credentials(h, user, api, action):
    problem, ops = api['Problem'], api['ops']
    ops.require(user, 'users.manage')
    if not ops.full_admin(user):
        raise problem(403, 'A full administrator is required to manage account credentials.')
    data = h.body()
    uid, current = data.get('id'), data.get('administrator_password')
    if not isinstance(uid, str) or not re.fullmatch(r'[a-f0-9]{32}', uid):
        raise problem(400, 'Choose a valid account identifier.')
    if not isinstance(current, str) or not 12 <= len(current) <= 128:
        raise problem(400, 'Enter your current administrator password.')
    api['limit']('admin-credentials:' + user['user_id'], 8, 900)
    require_mail(problem)
    with api['db']() as c:
        c.execute('BEGIN IMMEDIATE')
        actor = c.execute('SELECT * FROM users WHERE id=? AND approved=1 AND disabled=0', (user['user_id'],)).fetchone()
        if not actor or not ops.full_admin(actor, c) or not hmac.compare_digest(api['pw'](current, actor['salt']), actor['password']):
            raise problem(403, 'The administrator password or access was not accepted.')
        row = c.execute("SELECT * FROM users WHERE id=? AND password<>''", (uid,)).fetchone()
        if not row:
            raise problem(404, 'Account not found.')
        if ops.primary_admin(row, c):
            raise problem(409, 'The protected main administrator manages their own credentials.')
        if action == 'password':
            password = data.get('password')
            if not isinstance(password, str) or not 12 <= len(password) <= 128:
                raise problem(400, 'Use a password of 12–128 characters.')
            address = c.execute('SELECT email FROM recovery_addresses WHERE user_id=?', (uid,)).fetchone()
            if not address:
                raise problem(409, 'Verify an email address for this account before changing its password.')
            change_password(c, api, uid, password, address['email'], h.request_id)
        else:
            email = data.get('email')
            if not valid_email(email):
                raise problem(400, 'Enter a valid recovery email address.')
            if not row['approved'] or row['disabled']:
                raise problem(409, 'Activate this account before sending an email verification link.')
            require_unique_email(c, email, problem, uid)
            token = issue(c, row, email, 'verify')
        ops.append_event(user, h.command, '/api/admin/ops/users/' + action,
                         'account.password_changed' if action == 'password' else 'account.email_verification_requested',
                         target=uid, reference=h.request_id, c=c)
    if action == 'password':
        dispatch_alert(api, h.request_id)
        h.send(200, {'id': uid, 'message': 'Password changed. Existing sessions ended and a notification was queued.'})
    elif send(api, email, 'verify', token, h.request_id):
        h.send(202, {'id': uid, 'message': 'Verification email sent. The current address stays active until the new address is verified.'})
    else:
        require_mail(problem, failed=True)
    return True
