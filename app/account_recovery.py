"""Verified recovery addresses and single-use email links."""
import hashlib
import hmac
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
        CREATE INDEX IF NOT EXISTS recovery_links_user ON recovery_links(user_id, kind);
        """)


def configured():
    return bool(os.getenv('PANTRY_SMTP_HOST') and os.getenv('PANTRY_SMTP_FROM'))


def deliver(email, kind, token):
    message = EmailMessage()
    message['From'] = os.environ['PANTRY_SMTP_FROM']
    message['To'] = email
    message['Subject'] = 'Verify your PantriPortal recovery email' if kind == 'verify' else 'Reset your PantriPortal password'
    message.set_content(
        f"{message['Subject']} by opening this single-use link:\n\n"
        f"https://www.pantriportal.com/#{kind}-account={token}\n\n"
        f"The link expires in {60 if kind == 'verify' else 30} minutes. "
        "If you did not expect this email, you can ignore it."
    )
    with smtplib.SMTP(os.environ['PANTRY_SMTP_HOST'], int(os.getenv('PANTRY_SMTP_PORT', '587')), timeout=8) as smtp:
        smtp.starttls(context=ssl.create_default_context())
        username = os.getenv('PANTRY_SMTP_USERNAME')
        if username:
            smtp.login(username, os.environ['PANTRY_SMTP_PASSWORD'])
        smtp.send_message(message)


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
            c.execute('DELETE FROM recovery_links WHERE digest=?', (digest(token),))
        api['ops'].append_event(action='recovery.mail_failed', code='PP-RECOVERY-MAIL',
                                status=503, reference=reference, message='Recovery email could not be sent.')
        return False
    return True


def forget(api, name, reference):
    try:
        with api['db']() as c:
            c.execute('BEGIN IMMEDIATE')
            row = c.execute("""SELECT u.id,u.salt,a.email FROM users u
                JOIN recovery_addresses a ON a.user_id=u.id
                WHERE u.name=? AND u.approved=1 AND u.disabled=0""", (name,)).fetchone()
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
    routes = {'/api/account/forgot', '/api/account/reset', '/api/account/verify'}
    if h.command != 'POST' or path not in routes:
        return False
    problem = api['Problem']
    api['limit']('recovery-public:' + ip, 15, 900)
    data = h.body()
    if path.endswith('/forgot'):
        name = data.get('name')
        require_mail(problem)
        if (isinstance(name, str) and re.fullmatch(r'[a-zA-Z0-9_.-]{3,40}', name)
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
            c.execute("""INSERT INTO recovery_addresses VALUES(?,?)
                ON CONFLICT(user_id) DO UPDATE SET email=excluded.email""", (uid, row['email']))
        else:
            salt = secrets.token_hex(16)
            c.execute('UPDATE users SET salt=?,password=? WHERE id=?', (salt, api['pw'](password, salt), uid))
            c.execute('DELETE FROM sessions WHERE user_id=?', (uid,))
        c.execute('DELETE FROM recovery_links WHERE user_id=?', (uid,))
        h.actor = {'user_id': uid, 'name': row['name']}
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
    if not isinstance(email, str) or len(email) > 254 or not EMAIL.fullmatch(email):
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
