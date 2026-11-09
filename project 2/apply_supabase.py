"""
Automated Supabase Migration Runner for PeerPass
Usage:
    python apply_supabase.py [PASSWORD]
Or set environment variable SUPABASE_DB_PASSWORD.
"""
import sys
import os
# pyrefly: ignore[missing-import]
import pg8000.native

DB_HOST = "db.spambtycfsinmwgkiavz.supabase.co"
DB_PORT = 5432
DB_USER = "postgres"
DB_NAME = "postgres"

def run_migration(password: str):
    print(f"Connecting to {DB_HOST}:{DB_PORT} as {DB_USER}...")
    try:
        conn = pg8000.native.Connection(
            user=DB_USER,
            password=password,
            host=DB_HOST,
            port=DB_PORT,
            database=DB_NAME,
            ssl_context=True,
            timeout=10
        )
        print("Connected successfully!")
    except Exception as e:
        print(f"Connection failed: {e}")
        return False

    sql_path = os.path.join(os.path.dirname(__file__), "supabase", "setup.sql")
    with open(sql_path, "r", encoding="utf-8") as f:
        sql = f.read()

    print("Applying setup.sql...")
    try:
        conn.run(sql)
        print("Migration applied successfully!")
        return True
    except Exception as e:
        print(f"Error executing migration: {e}")
        return False
    finally:
        conn.close()

if __name__ == "__main__":
    pwd = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("SUPABASE_DB_PASSWORD")
    if not pwd:
        print("Please provide the Supabase database password:")
        pwd = input("Password: ").strip()
    if pwd:
        success = run_migration(pwd)
        sys.exit(0 if success else 1)
    else:
        print("No password provided.")
        sys.exit(1)
