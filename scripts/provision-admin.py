"""Provision an individual administrator using existing Compose PostgreSQL."""
import argparse
import getpass
import hashlib
import re
import secrets
import subprocess

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('username')
args = parser.parse_args()
if not re.fullmatch(r'[a-zA-Z0-9_.-]{1,80}', args.username):
    parser.error('Use a username of 1–80 letters, digits, underscores, periods or hyphens')
password = getpass.getpass('Password: ')
if len(password) < 12 or len(password) > 256 or password != getpass.getpass('Confirm: '):
    parser.error('Passwords must match and contain 12–256 characters')
salt = secrets.token_bytes(16)
digest = hashlib.pbkdf2_hmac('sha256', password.encode(), salt, 600_000)
sql = ("INSERT INTO admin_accounts (username,salt,password_hash) VALUES "
       f"('{args.username}',decode('{salt.hex()}','hex'),decode('{digest.hex()}','hex')) "
       "ON CONFLICT (username) DO UPDATE SET salt=EXCLUDED.salt,password_hash=EXCLUDED.password_hash;\n")
subprocess.run(['docker', 'compose', 'exec', '-T', 'db', 'sh', '-c',
                'exec psql -Xq -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'],
               input=sql.encode(), check=True)
