# Stockwise

Local multi-business inventory and billing pilot. Requires Node.js 24 or later.

Run npm start and open http://127.0.0.1:3000. Use the same hostname throughout the session. Choose Create a business for a separate account with an empty My store and its own Demo store. Use the business name in the sidebar to edit invoice details for the active store. New invoices snapshot those details.

Choose Access original store to open the pre-account records. This uses STORE_PASSWORD when configured. Without it anyone on this computer can access the original store in development. Keep the development server private. Use the store switcher to see the original demo. Sign out before handing over the computer.

Run npm test for the inventory, UI simulation and HTTP account tests.

## Backup and recovery

Run npm run backup with the same DATA_DIR as the server. The default is ./data. The command takes an online SQLite copy, checks integrity and removes sessions from the copy. Set BACKUP_DIR to choose a separate destination. Protect copies like the live database. Arrange encrypted off-host storage, retention and scheduling before taking customer data.

To rehearse recovery, copy a backup into a new empty directory as stockwise.sqlite and start a separate local instance with that DATA_DIR and another PORT. Check store records, invoice totals and account access. For actual recovery stop the service, preserve its current data directory, switch to the verified directory and restart. Owner credentials come from the environment.

## Hosting constraints

Use one instance with a writable persistent disk. The Dockerfile and render.yaml are templates. Production requires NODE_ENV=production, a long random STORE_PASSWORD of at least 16 characters, HTTPS and a proxy preserving the public Host. ALLOW_REGISTRATION=true enables public signups in production. Leave it unset to close registration. Sessions expire after 12 hours. The authentication throttle is process-wide.

Each registered business has an owner login and optional staff codes. Email verification, password recovery, recurring charges and automated offsite backups are pending. The app stores versioned JSON snapshots in SQLite. Plan a tested PostgreSQL migration and load tests before scaling. GST uses one rate per invoice on tax-exclusive prices. Validate invoicing requirements before commercial use.

## Local PostgreSQL migration on Windows

Run .\migrate.ps1 in PowerShell from the project directory. This requires PostgreSQL on 127.0.0.1 port 5432 and the postgres installer password. Close other Stockwise copies first. The script installs pg 8 if missing, checks access, stops the original local server if still running, backs up SQLite and copies stores and business accounts into a new database. It skips sessions. It verifies rows and exercises rollback before activating data/postgres.json. Keep this local app credential file private and outside version control. Restarted sessions require sign-in.

Check /health for database postgres. Run npm run backup for a PostgreSQL archive. Set PG_BIN for other PostgreSQL client paths. Retain the original SQLite file. For rollback before new writes, stop the server, move postgres.json out of data to a private location and restart. After PostgreSQL writes, reconcile those changes before any rollback. A failed migration can leave a newly generated database and role for review. Do not delete unrelated databases.

## Customers, staff and administration

Customers groups invoices by phone number, falling back to the customer name. Enter a consistent phone number for repeat customers. Same-name customers without phone numbers share a summary. Anonymous walk-ins without a phone remain separate. Untracked invoices do not contribute to the outstanding balance.

Owners of registered businesses use Team & plan to generate reusable staff codes and revoke them. Staff use Staff or admin sign-in. A code is a private credential and is shown once. Revoke and replace lost codes. Cashiers can view bills and customers and record invoices and receipts. Viewers can read and export business data including cost and profit. Both roles apply across live and demo stores. The original local store requires STORE_PASSWORD to add staff.

For local administration use Staff or admin sign-in and the private code from data/admin-key.txt. Keep that file private. In production set STOCKWISE_ADMIN_KEY to a separate high-entropy secret of at least 24 characters. Admin sign-in is disabled in production without this key. Rotate the key and restart the service to invalidate existing admin sessions.

The dashboard lists registered businesses only. Accounts start on Starter with one staff seat and no expiry. Business allows five and Premium fifteen. A blank end date gives ongoing access. Suspension or expiry blocks subsequent store requests until reactivated. Dates include the final day in server time. Plan changes are manual and do not collect payments. The original store is independent of subscriptions.
