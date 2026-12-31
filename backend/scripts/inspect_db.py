import sqlite3

con = sqlite3.connect('sports_ai.db')
cur = con.cursor()
tables = [r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'")]
counts = {t: cur.execute(f"SELECT count(*) FROM {t}").fetchone()[0] for t in tables}
print("Database Tables & Counts:")
for t, c in counts.items():
    print(f"  {t}: {c}")

print("\nUsers sample:")
for row in cur.execute("SELECT id, email, full_name, role, gender, age, primary_sport FROM users LIMIT 10"):
    print(f"  {row}")

print("\nColumns in users table:")
for col in cur.execute("PRAGMA table_info(users)").fetchall():
    print(f"  {col[1]} ({col[2]})")
