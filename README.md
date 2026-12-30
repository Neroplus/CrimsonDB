# Blood DBMS

<p align="center">
  <img src="assets/icon.png" alt="Blood DBMS icon" width="96" />
</p>

<p align="center">
  <strong>Fast, lightweight, native visual SQLite database manager built with the Blood programming language (<code>bsqlite</code>) and a ~230 KB Win32 C launcher.</strong><br />
  <sub><a href="README.es.md">Leer documentación en Español</a></sub>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-v1.0.0-2563eb?style=flat-square" alt="Version v1.0.0" />
  <img src="https://img.shields.io/badge/engine-Blood%200.0.26%20%2B%20bsqlite-e11d48?style=flat-square" alt="Engine Blood 0.0.26 and bsqlite" />
  <img src="https://img.shields.io/badge/platform-Windows%20x64-0f172a?style=flat-square" alt="Platform Windows x64" />
  <img src="https://img.shields.io/badge/installer-~2.5%20MB-16a34a?style=flat-square" alt="Installer size 2.5 MB" />
  <img src="https://img.shields.io/badge/license-MIT-64748b?style=flat-square" alt="MIT License" />
</p>

<p align="center">
  <img src="assets/screenshot.png" alt="Blood DBMS screenshot showing the sidebar with Super Tables, customers table, server-side pagination, and SQL definition in dark mode" width="100%" />
</p>

---

## Quick Download (Windows x64)

You do **not** need to install Blood or any external dependencies to use **Blood DBMS**. Download the latest release from [**GitHub Releases**](https://github.com/Neroplus/Blood-DBMS/releases/latest):

| Format | File | Size | Best for |
| :--- | :--- | :---: | :--- |
| **Windows Installer** | `Blood_DBMS_Setup_1.0.0.exe` | ~2.5 MB | Daily use: creates Desktop & Start Menu shortcuts and launches in < 1 second. |
| **Portable Version** | `Blood_DBMS_Portable_1.0.0.zip` | ~3.2 MB | USB drive or zero-install usage (unzip and open `Blood DBMS.exe`). |

> **Note:** The native launcher opens the UI in a clean app window using **Microsoft Edge** (preinstalled on Windows 10/11) or **Google Chrome**. If neither is installed, it automatically opens in your default browser along with a small prompt to stop the server when you finish.
>
> **Where are databases stored?** By default inside the `bases_de_datos/` folder next to the app (created automatically on first launch; if installed in a read-only directory, it uses `Documents\Blood DB Studio\bases_de_datos`). You can also open any `.db` by full path or import it via **Import DB**.

---

## Key Features

- **Super Tables (Groups)**: group related tables by module with a dedicated statistics summary (row counts, share bars, columns, keys, triggers, and indexes) and isolated ER Diagrams & exports.
- **Browse Data**: real server-side pagination (`LIMIT` / `OFFSET`) for tables with tens of thousands of rows, exact/partial search, column sorting, double-click inline editing, explicit `NULL` checkboxes, smart row duplication (respects `UNIQUE`), and copy row as SQL `INSERT` or `JSON`.
- **Insert & Delete**:
  - **Live searchable Foreign Key combobox** (queries up to 25 matching parent records from the server as you type — scales to large parent tables with no row limit).
  - Binary **`BLOB`** support (upload, inline image/PDF preview, and download).
  - Bulk **CSV** import (auto-detects `,` or `;`), transactional test-data generator, and fast bulk delete by creation order or SQL condition.
- **Table Structure Editor**: 2-step visual table builder, full column editor (`INTEGER`, `TEXT`, `REAL`, `BLOB`, `NULL`, `PK`, `Auto-ID`, `UNIQUE`, `NOT NULL`) preserving existing data & FKs, and 1-click index creation.
- **Interactive ER Diagram**: drag table cards, wire foreign keys by dragging from column to column, edit cardinality labels visually, and export crisp **2x PNG** diagrams with a full key & relationship legend.
- **Database Objects & DBeaver-style Sidebar**: visual transactional manager/editor for **Views (`VIEW`)**, **Triggers**, and **Indexes**, sidebar object filter, proportional row-count bars, and right-click context menu.
- **Advanced SQL Console**: execution time in `ms`, recent history, favorite queries, and **`Explain`** (`EXPLAIN QUERY PLAN`) index analyzer.
- **Maintenance & Export**: disk usage stats, `VACUUM`, `PRAGMA foreign_key_check`, `PRAGMA integrity_check`, and export to **`.db`**, **multi-sheet Excel (`.xls`)**, **`.csv`**, **`.sql`**, and **`.json`**.
- **Customization**: **Light / Dark** themes and bilingual UI (**English / Español**) inside Settings (⚙).

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `F2` | Rename the selected table |
| `F4` | Open the structure editor for the selected table |
| `F5` | Refresh tables and statistics |
| `Ctrl + Enter` | Run query in the SQL Console |
| `Ctrl + Shift + Enter` | Open the ER Diagram |
| `Double-click` on a cell | Edit the row inline |
| `Right-click` on a table | Open context menu (Browse data, Generate SQL, Duplicate, Export, etc.) |

---

## Architecture & Local Security

- **Parameterized queries (`sql.Val`)**: all CRUD operations use bound parameters to prevent SQL injection.
- **Local anti-CSRF protection**: all `/api/*` endpoints validate `Host`, `Origin`, and `Sec-Fetch-Site` so only local requests from `127.0.0.1:8090` / `localhost:8090` are accepted.
- **Portable metadata inside `.db`**: Super Tables, ER Diagram positions, and cardinality styles are stored in an internal `_blood_studio_meta` table inside the `.db` file itself (hidden in the Blood DBMS UI; takes precedence over the legacy `.studio.json` fallback, so moving a `.db` to another PC preserves everything).
- **Clean process lifecycle**: the native Win32 C launcher (`native/launcher.c`) runs `blood_db_studio.exe` with no console window inside a *Win32 Job Object*, automatically stopping the server when you close the app window.

---

## Project Structure

```text
.
├── main.blood              # HTTP server + SQLite engine (bsqlite) + unit tests
├── package.blood           # Blood package manifest
├── package.lock            # Blood dependency lockfile
├── LICENSE                 # MIT License
├── frontend/
│   ├── index.html          # UI markup
│   ├── styles.css          # Dark / Light theme styles
│   └── app.js              # Client logic, ER Diagram, and i18n (EN/ES)
├── assets/
│   ├── icon.png            # Official Blood DBMS icon
│   ├── blood_db_studio.ico # Multi-resolution Windows icon
│   └── screenshot.png      # Interface screenshot
├── native/
│   ├── launcher.c          # Native Win32 C launcher (~230 KB)
│   ├── launcher.rc         # Embedded icon resource
│   └── installer_lite.nsi  # NSIS script for the Windows installer (~2.5 MB)
├── bases_de_datos/         # (Gitignored) Local .db databases
└── releases/               # (Gitignored) Built installer & portable package
```

---

## Running in Development

Requires [Blood](https://blood-lang.org/) (`0.0.26` or later, includes `bsqlite` with no separate SQLite installation required):

```powershell
# Type-check and run unit tests
blood check
blood test

# Start the local server at http://127.0.0.1:8090 (creates bases_de_datos/ automatically)
blood run
```

Then open `http://127.0.0.1:8090` in your browser.

---

## License

Distributed under the **MIT** License. See [LICENSE](LICENSE) for details.

## Author's Notes

This program was built with the goal of making database management simpler, originally conceived as a personal project. It was also created so anyone can run and manage a database **without installing SQLite servers or other heavy software**—just open it and run it, since the database engine (`bsqlite`) is already built in, aiming to embrace the new **`bsqlite`** technology by giving it a clean, friendly graphical interface that meets high standards of quality and speed.

---

Created by [**Neroplus**](https://github.com/Neroplus) · **Blood DBMS v1.0**
