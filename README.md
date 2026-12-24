# Stockwise

Stockwise is a web application for small retailers who manage inventory, issue invoices, and track customer balances. Each business has its own live store and a separate demo store with sample data.

Saving an invoice deducts stock and records the sale. When a customer pays the balance later, Stockwise updates the invoice and customer ledger without recording a second sale.

[Quick start](#quick-start) · [Access and roles](#access-and-roles) · [PostgreSQL setup](#postgresql-setup) · [Backups](#backups) · [Deployment](#deployment)

## Features

| Area | What you can do |
| --- | --- |
| Inventory | Find products by name or barcode, update stock levels, and set low-stock alerts. |
| Purchasing | Compare supplier quotes and estimate replenishment needs from the last 30 days of sales. |
| Billing | Create itemized invoices, apply percentage or fixed discounts, and print or save invoices as PDFs. |
| GST | Apply one rate per invoice to tax-exclusive prices after discounts. Choose CGST and SGST or IGST. |
| Customers | Review invoices, partial payments, payment methods, and outstanding balances. |
| Reporting | Review sales, gross profit, and stock health. Export reports as Excel XML or print them to PDF. |
| Administration | Manage staff access, plan limits, subscription expiry, and suspension. |

## Quick start

Install **Node.js 24 or later** and npm. A fresh installation uses SQLite and requires no separate database server.

```sh
git clone https://github.com/rajathacharya/Stockwise.git
cd Stockwise
npm ci
npm start
```

Open [Stockwise](http://127.0.0.1:3000) and choose **Create a business**. Use the sidebar to switch from **My store** to **Demo store**. Try issuing an invoice in **Billing**, then open **Customers** to see its balance.

Before issuing live invoices, select your business name in the sidebar and enter the address, phone number, and GSTIN. New invoices retain the business details in effect when they were issued.

If port 3000 is occupied, start the server on another port in PowerShell.

```powershell
$env:PORT = "3001"
npm.cmd start
```

Open [Stockwise on port 3001](http://127.0.0.1:3001). Use the same hostname throughout your session. Press **Ctrl+C** in the terminal to stop the server.

### Project commands

| Command | Purpose |
| --- | --- |
| `npm start` | Start the Node.js server and serve the frontend. |
| `npm test` | Run inventory, billing, access control, and simulated UI tests. |
| `npm run backup` | Back up the active database. |
| `npm run format` | Format the source code and tests with Prettier. |

## Access and roles

| Role | Access |
| --- | --- |
| Business owner | Manage products, sales, invoices, reports, business details, and staff. |
| Cashier | View customers and invoices, issue bills, and record payments. |
| Viewer | Read and export business data, including costs and gross profit. |
| Platform administrator | Manage registered businesses and their subscriptions. |

Owners can create and revoke staff codes under **Team & plan**. Each code appears once and remains reusable until revoked. Staff use **Staff or admin sign-in**. Their permissions cover both stores.

For local administration, use the private code in `data/admin-key.txt` unless you configured `STOCKWISE_ADMIN_KEY`. Keep this code separate from staff credentials.

**Access original store** opens records created before business registration. In development, anyone with local access can open this store if `STORE_PASSWORD` is unset. Set a password before adding staff to it.

### Plans and payment tracking

| Plan | Staff seats per business |
| --- | ---: |
| Starter | 1 |
| Business | 5 |
| Premium | 15 |

New businesses start on Starter with no expiry. Administrators can set an inclusive end date or suspend access. Subscription changes are manual and do not collect recurring payments.

The customer ledger groups invoices by phone number. When a phone number is missing, customers with the same name share a summary. Anonymous walk-ins remain separate. Older invoices marked **Untracked** are excluded from outstanding balances.

## PostgreSQL setup

Stockwise supports SQLite and PostgreSQL. Both store versioned snapshots for each store. Open [the health endpoint](http://127.0.0.1:3000/health) on the active port to check which database the server is using.

For an existing Windows installation, run the migration **once**.

1. Start Stockwise with SQLite at least once to initialize the database. Stop all running Stockwise instances.
2. Confirm PostgreSQL is available at `127.0.0.1:5432`. The migration uses the default local data directory and port settings.
3. Open a fresh PowerShell terminal in the project directory and run `.\migrate.ps1`.
4. Enter the PostgreSQL administrator password at the local prompt.
5. Confirm that `/health` reports `"database": "postgres"`, then sign in again.

The script backs up SQLite, creates a PostgreSQL database and application role, verifies copied records, and tests transaction rollback. It skips active sessions. The server uses PostgreSQL when it finds `postgres.json` in the data directory.

Keep the original SQLite file. Before any new PostgreSQL writes, you can stop the server, move `postgres.json` to a private location, and restart with SQLite. After new writes, reconcile those records before switching back.

## Backups

Run `npm run backup` with the same `DATA_DIR` as the server. Backups exclude active sessions and default to `data/backups/`.

- **SQLite** creates a database copy and runs an integrity check. To test recovery, place a copy named `stockwise.sqlite` in a separate, empty data directory.
- **PostgreSQL** creates a custom-format archive with `pg_dump` and checks its catalog with `pg_restore`. Set `PG_BIN` if your client tools are outside the default Windows PostgreSQL 19 directory or the system path on other platforms.

Test restores in an isolated environment. Verify account access, stock quantities, and invoice balances before replacing live data.

## Deployment

The [Dockerfile](Dockerfile) and [Render configuration](render.yaml) are starting points for a single server instance. Use persistent storage, HTTPS, and a reverse proxy that preserves the public host header.

| Environment variable | Purpose |
| --- | --- |
| `NODE_ENV` | Set to `production` for hosted deployments. |
| `STORE_PASSWORD` | Required in production. Use a random password of at least 16 characters. |
| `STOCKWISE_ADMIN_KEY` | Separate random secret of at least 24 characters. Production admin access is disabled without it. |
| `ALLOW_REGISTRATION` | Set to `true` to allow public registration in production. |
| `PORT` | HTTP port. Defaults to `3000`. |
| `DATA_DIR` | Directory for local data and database configuration. Defaults to `./data`. |
| `BACKUP_DIR` | Optional backup destination. |
| `TZ` | Server time zone. Defaults to `Asia/Kolkata`. |

> **Keep credentials private.** Exclude the data directory, admin key, database credentials, environment files, and backups from version control and deployment images.

Before onboarding customers, arrange encrypted offsite backups, test recovery, and review GST invoicing requirements for your business. Email verification, self-service password recovery, and automated subscription billing are pending.
