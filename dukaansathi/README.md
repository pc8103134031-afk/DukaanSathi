# DukaanSathi

A voice-first bookkeeping prototype for small Indian shops. It includes a Flask backend, SQLite storage, a responsive dashboard, browser speech recognition/speech synthesis, manual transaction entry and stock updates.

## Run locally on Windows

1. Install Python 3.11+ and VS Code.
2. Open this folder in VS Code.
3. In the VS Code terminal run:

   ```powershell
   py -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   py app.py
   ```

4. Open http://127.0.0.1:5000 in Chrome.

If PowerShell blocks activation, use `cmd` terminal and run `.venv\Scripts\activate.bat`.

## Run with Docker

Install Docker Desktop, open a terminal in this folder and run:

```powershell
docker compose up --build
```

Open http://localhost:3000. Stop with `Ctrl+C`, then optionally run `docker compose down`.

## Voice commands to try

- `Aaj 500 rupaye ki sale hui`
- `Aaj 250 rupaye ka kharcha hua`
- `Ramesh ne 200 rupaye udhaar liye`

Speech recognition is browser-dependent. If it is unavailable or mishears a phrase, type the command or use Quick Entry. The prototype shows a confirmation before saving voice transactions.

## API endpoints

- `GET /health` – health check
- `GET /api/dashboard` – summary, recent transactions and products
- `POST /api/transactions` – save a sale, expense or credit entry
- `DELETE /api/transactions/<id>` – delete a transaction
- `POST /api/products` – add/update a product quantity

## Prototype limitations

This is a hackathon demo, not production accounting software. It does not calculate true profit because product purchase costs and taxes are not modelled. Credit totals show credit recorded today, not repayments or lifetime outstanding balances. Browser speech recognition support and language accuracy vary. Do not enter real customer-sensitive data in this demo.
