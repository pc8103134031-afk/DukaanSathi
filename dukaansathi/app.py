"""DukaanSathi: a voice-first bookkeeping prototype for small Indian shops."""
from datetime import date, datetime
from pathlib import Path
import os
import sqlite3

from flask import Flask, jsonify, render_template, request

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = Path(os.getenv("DATABASE_PATH", BASE_DIR / "data" / "dukaansathi.db"))
app = Flask(__name__)
app.config["JSON_SORT_KEYS"] = False


def get_db():
    """Open a short-lived SQLite connection with dictionary-like rows."""
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    return connection


def initialize_database():
    """Create the tables needed by the demo; safe to run on every start."""
    with get_db() as db:
        db.executescript(
            """
            CREATE TABLE IF NOT EXISTS transactions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                kind TEXT NOT NULL CHECK(kind IN ('sale','expense','credit')),
                amount REAL NOT NULL CHECK(amount > 0),
                person TEXT DEFAULT '',
                note TEXT DEFAULT '',
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS products (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                quantity INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT NOT NULL
            );
            """
        )


def money(value):
    """Return a safe numeric amount for JSON responses."""
    return round(float(value or 0), 2)


def dashboard_data():
    today = date.today().isoformat()
    with get_db() as db:
        totals = db.execute(
            """SELECT
                COALESCE(SUM(CASE WHEN kind='sale' THEN amount END),0) AS sales,
                COALESCE(SUM(CASE WHEN kind='expense' THEN amount END),0) AS expenses,
                COALESCE(SUM(CASE WHEN kind='credit' THEN amount END),0) AS credit
               FROM transactions WHERE substr(created_at,1,10)=?""",
            (today,),
        ).fetchone()
        recent = db.execute(
            "SELECT * FROM transactions ORDER BY id DESC LIMIT 8"
        ).fetchall()
        products = db.execute(
            "SELECT * FROM products ORDER BY name COLLATE NOCASE"
        ).fetchall()
    sales = money(totals["sales"])
    expenses = money(totals["expenses"])
    return {
        "sales": sales,
        "expenses": expenses,
        "credit": money(totals["credit"]),
        "net": round(sales - expenses, 2),
        "recent": [dict(row) for row in recent],
        "products": [dict(row) for row in products],
    }


@app.get("/")
def home():
    return render_template("index.html")


@app.get("/health")
def health():
    return jsonify({"status": "ok", "app": "DukaanSathi"})


@app.get("/api/dashboard")
def get_dashboard():
    return jsonify(dashboard_data())


@app.post("/api/transactions")
def add_transaction():
    payload = request.get_json(silent=True) or request.form
    kind = str(payload.get("kind", "")).strip().lower()
    person = str(payload.get("person", "")).strip()[:80]
    note = str(payload.get("note", "")).strip()[:160]
    try:
        amount = float(payload.get("amount", 0))
    except (TypeError, ValueError):
        return jsonify({"error": "Please enter a valid amount."}), 400
    if kind not in {"sale", "expense", "credit"}:
        return jsonify({"error": "Choose sale, expense or udhaar."}), 400
    if amount <= 0 or amount > 100000000:
        return jsonify({"error": "Amount must be greater than zero."}), 400
    if kind == "credit" and not person:
        return jsonify({"error": "Enter the customer's name for udhaar."}), 400
    timestamp = datetime.now().astimezone().isoformat(timespec="seconds")
    with get_db() as db:
        cursor = db.execute(
            "INSERT INTO transactions(kind,amount,person,note,created_at) VALUES(?,?,?,?,?)",
            (kind, amount, person, note, timestamp),
        )
        transaction_id = cursor.lastrowid
    return jsonify({"message": "Transaction saved.", "id": transaction_id,
                    "dashboard": dashboard_data()}), 201


@app.post("/api/products")
def update_product():
    payload = request.get_json(silent=True) or request.form
    name = str(payload.get("name", "")).strip()[:80]
    try:
        quantity = int(payload.get("quantity", 0))
    except (TypeError, ValueError):
        return jsonify({"error": "Quantity must be a whole number."}), 400
    if not name or quantity < 0 or quantity > 1000000:
        return jsonify({"error": "Enter a product name and valid quantity."}), 400
    timestamp = datetime.now().astimezone().isoformat(timespec="seconds")
    with get_db() as db:
        db.execute(
            """INSERT INTO products(name,quantity,updated_at) VALUES(?,?,?)
               ON CONFLICT(name) DO UPDATE SET quantity=excluded.quantity,
               updated_at=excluded.updated_at""",
            (name, quantity, timestamp),
        )
    return jsonify({"message": f"{name} stock updated.", "dashboard": dashboard_data()}), 201


@app.delete("/api/transactions/<int:transaction_id>")
def delete_transaction(transaction_id):
    with get_db() as db:
        cursor = db.execute("DELETE FROM transactions WHERE id=?", (transaction_id,))
    if cursor.rowcount == 0:
        return jsonify({"error": "Transaction not found."}), 404
    return jsonify({"message": "Transaction deleted.", "dashboard": dashboard_data()})


@app.errorhandler(404)
def not_found(_error):
    if request.path.startswith("/api/"):
        return jsonify({"error": "Not found."}), 404
    return render_template("index.html"), 200


initialize_database()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.getenv("PORT", "5000")), debug=False)
