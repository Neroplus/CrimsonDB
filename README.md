# Blood DBMS

<p align="center">
  <img src="assets/icon.png" alt="Ícono de Blood DBMS" width="96" />
</p>

<p align="center">
  <strong>Gestor visual de bases de datos SQLite rápido, ligero y nativo, construido con el lenguaje Blood (<code>bsqlite</code>) y un lanzador Win32 en C.</strong><br />
  <sub><em>Fast, lightweight, native visual SQLite database manager built with the Blood language and a ~230 KB Win32 C launcher (~2.5 MB Windows installer).</em></sub>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-v1.0.0-2563eb?style=flat-square" alt="Versión v1.0.0" />
  <img src="https://img.shields.io/badge/engine-Blood%200.0.26%20%2B%20bsqlite-e11d48?style=flat-square" alt="Motor Blood 0.0.26 y bsqlite" />
  <img src="https://img.shields.io/badge/platform-Windows%20x64-0f172a?style=flat-square" alt="Plataforma Windows x64" />
  <img src="https://img.shields.io/badge/installer-~2.5%20MB-16a34a?style=flat-square" alt="Tamaño del instalador 2.5 MB" />
  <img src="https://img.shields.io/badge/license-MIT-64748b?style=flat-square" alt="Licencia MIT" />
</p>

<p align="center">
  <img src="assets/screenshot.png" alt="Captura de pantalla de Blood DBMS mostrando el panel lateral con Super Tablas, la tabla de clientes, paginación y definición SQL en tema oscuro" width="100%" />
</p>

---

## Descarga rápida (Windows x64)

No necesitas instalar Blood ni dependencias externas para usar **Blood DBMS**. Descarga la última versión desde [**GitHub Releases**](https://github.com/Neroplus/Blood-DBMS/releases/latest):

| Formato | Archivo | Peso | Recomendado para |
| :--- | :--- | :---: | :--- |
| **Instalador de Windows** | `Blood_DBMS_Setup_1.0.0.exe` | ~2.5 MB | Uso diario: crea accesos directos en el Escritorio y Menú Inicio, y abre en < 1 segundo. |
| **Versión Portable** | `Blood_DBMS_Portable_1.0.0.zip` | ~3.2 MB | Llevar en USB o ejecutar sin instalar nada (descomprime y abre `Blood DBMS.exe`). |

> **Nota:** El lanzador nativo abre la interfaz en modo ventana de aplicación usando **Microsoft Edge** (preinstalado en Windows 10/11) o **Google Chrome**. Si ninguno está instalado, la abre automáticamente en tu navegador predeterminado junto a un aviso para detener el servidor cuando termines.
>
> **¿Dónde se guardan tus bases de datos?** Por defecto en la carpeta `bases_de_datos/` junto a la aplicación (se crea automáticamente al iniciar; si la carpeta de instalación es de solo lectura, se usa `Documentos\Blood DB Studio\bases_de_datos`). También puedes abrir cualquier `.db` por ruta completa o importarlo con **Importar DB**.

---

## Características principales

- **Super Tablas (grupos)**: organiza tablas relacionadas por módulo con vista de resumen estadístico (filas, proporción, columnas, llaves, triggers e índices) y aislamiento en el Diagrama ER y exportación.
- **Examinar datos**: paginación real en servidor (`LIMIT` / `OFFSET`) para tablas de decenas de miles de filas, búsqueda exacta o parcial, ordenamiento por columna, edición en línea con doble clic, casilla explícita `NULL`, duplicación inteligente (respeta `UNIQUE`) y copia de filas como `INSERT` SQL o `JSON`.
- **Rellenar y eliminar**:
  - **Combobox buscable en vivo para Llaves Foráneas** (consulta hasta 25 coincidencias en el servidor mientras escribes; escala a tablas padre de 30,000+ registros).
  - Soporte binario **`BLOB`** (subida, previsualización de imágenes/PDF y descarga).
  - Importación masiva desde **CSV** (detección automática de `,` o `;`), generador automático de datos de prueba en transacciones y borrado masivo por orden de creación o condición.
- **Editor de estructura**: creación de tablas en 2 pasos, modificación completa de columnas (`INTEGER`, `TEXT`, `REAL`, `BLOB`, `NULL`, `PK`, `Auto-ID`, `UNIQUE`, `NOT NULL`) preservando datos y FKs, y creación de índices en 1 clic.
- **Diagrama ER interactivo**: arrastra tarjetas, crea llaves foráneas arrastrando de columna a columna, ajusta cardinalidades visualmente y exporta a **PNG (2x)** con leyenda de llaves y relaciones.
- **Objetos BD y árbol estilo DBeaver**: gestión y edición transaccional de **Vistas (`VIEW`)**, **Triggers** e **Índices**, filtro lateral de objetos, barras proporcionales de filas y menú contextual con clic derecho.
- **Consola SQL avanzada**: medición de tiempo en `ms`, historial reciente, consultas favoritas y analizador **`Explain`** (`EXPLAIN QUERY PLAN`).
- **Mantenimiento y portabilidad**: estadísticas de disco, `VACUUM`, `PRAGMA foreign_key_check`, `PRAGMA integrity_check` y exportación en **`.db`**, **Excel multi-hoja (`.xls`)**, **`.csv`**, **`.sql`** y **`.json`**.
- **Personalización**: tema **Claro / Oscuro** e interfaz bilingüe (**Español / English**) desde el menú de configuración (⚙).

---

## Atajos de teclado

| Atajo | Acción |
| :--- | :--- |
| `F2` | Renombrar la tabla seleccionada |
| `F4` | Abrir el editor de estructura de la tabla seleccionada |
| `F5` | Refrescar tablas y estadísticas |
| `Ctrl + Enter` | Ejecutar consulta en la Consola SQL |
| `Ctrl + Shift + Enter` | Abrir el Diagrama ER |
| `Doble clic` en una celda | Editar la fila en línea |
| `Clic derecho` en una tabla | Abrir menú contextual (Ver datos, Generar SQL, Duplicar, Exportar, etc.) |

---

## Arquitectura y seguridad local

- **Consultas parametrizadas (`sql.Val`)**: todas las operaciones CRUD usan parámetros vinculados para evitar inyección SQL.
- **Blindaje anti-CSRF local**: las rutas `/api/*` validan `Host`, `Origin` y `Sec-Fetch-Site` para aceptar únicamente peticiones locales desde `127.0.0.1:8090` / `localhost:8090`.
- **Metadatos portables dentro del `.db`**: las Super Tablas, posiciones del Diagrama ER y estilos de cardinalidad se guardan en una tabla auxiliar `_blood_studio_meta` dentro del propio archivo `.db` (oculta en la interfaz de Blood DBMS; prevalece sobre el respaldo legado `.studio.json`, así que solo necesitas copiar el `.db` para llevarte todo a otra PC).
- **Gestión limpia del proceso**: el lanzador nativo Win32 (`native/launcher.c`) ejecuta `blood_db_studio.exe` sin ventana de consola dentro de un *Win32 Job Object*, cerrando el servidor automáticamente cuando cierras la ventana de la app.

---

## Estructura del proyecto

```text
.
├── main.blood              # Servidor HTTP + motor SQLite (bsqlite) + tests unitarios
├── package.blood           # Manifiesto del paquete Blood
├── package.lock            # Lockfile de dependencias Blood
├── LICENSE                 # Licencia MIT
├── frontend/
│   ├── index.html          # Estructura de la interfaz
│   ├── styles.css          # Estilos (Tema Oscuro / Claro)
│   └── app.js              # Lógica del cliente, Diagrama ER e i18n (ES/EN)
├── assets/
│   ├── icon.png            # Ícono oficial de Blood DBMS
│   ├── blood_db_studio.ico # Ícono multi-resolución para Windows
│   └── screenshot.png      # Captura de la interfaz
├── native/
│   ├── launcher.c          # Lanzador nativo Win32 en C (~230 KB)
│   ├── launcher.rc         # Recurso del ícono incrustado
│   └── installer_lite.nsi  # Script NSIS para el instalador (~2.5 MB)
├── bases_de_datos/         # (Ignorado en Git) Bases de datos locales .db
└── releases/               # (Ignorado en Git) Instalador .exe y carpeta portable
```

---

## Compilar desde el código fuente

### Requisitos
- [Blood](https://blood-lang.org/) (`0.0.26` o superior, incluye `bsqlite` sin requerir instalar SQLite aparte)
- LLVM / Clang (target MSVC) + Visual Studio Build Tools *(en Windows, para compilar el lanzador en C)*
- *(Opcional, para generar el instalador)* [NSIS](https://nsis.sourceforge.io/) (`makensis.exe`)

### Ejecutar en desarrollo
```powershell
# Verificar tipos, permisos y pruebas automáticas
blood check
blood test

# Iniciar el servidor local en http://127.0.0.1:8090 (crea bases_de_datos/ automáticamente)
blood run
```
Luego abre `http://127.0.0.1:8090` en tu navegador. *(El backend en Blood puede ejecutarse en desarrollo en cualquier plataforma soportada por Blood; el lanzador nativo y el instalador son específicos de Windows x64).*

### Compilar la versión de escritorio (Windows)
Ejecuta estos comandos desde la raíz del repositorio (`blood_db_studio.main` corresponde al módulo definido en `package.blood`):

```powershell
# 1. Preparar la carpeta portable y compilar el backend en Blood
New-Item -ItemType Directory -Force -Path "releases\Blood_DBMS_Portable\bases_de_datos" | Out-Null
blood build blood_db_studio.main -o "releases\Blood_DBMS_Portable\blood_db_studio.exe"
Copy-Item "frontend\index.html","frontend\styles.css","frontend\app.js","assets\blood_db_studio.ico" "releases\Blood_DBMS_Portable\" -Force

# 2. Compilar el recurso de ícono y el lanzador nativo Win32 en C
Push-Location native
llvm-rc /fo launcher.res launcher.rc
clang -O2 -DUNICODE -D_UNICODE launcher.c launcher.res -o "..\releases\Blood_DBMS_Portable\Blood DBMS.exe" -lws2_32 -lshell32 -luser32 "-Wl,/SUBSYSTEM:WINDOWS,/ENTRY:wWinMainCRTStartup"
Remove-Item launcher.res -Force

# 3. (Opcional) Generar el instalador de Windows (~2.5 MB)
makensis installer_lite.nsi
Pop-Location
```

Los entregables listos para distribuir quedarán en `releases/`:
- `releases/Blood_DBMS_Setup_1.0.0.exe` (Instalador de Windows)
- `releases/Blood_DBMS_Portable/` (Versión portable)

---

## Licencia

Distribuido bajo la licencia **MIT**. Consulta el archivo [LICENSE](LICENSE) para más detalles.

## Notas del Autor

Se realizó este programa con la intención de facilitar el manejo de las bases de datos, pensado originalmente como un proyecto personal. Cubre las necesidades esenciales, cumple con estándares de calidad y velocidad, y ofrece una interfaz amigable.

---

Creado por **Nero** · **Blood DBMS v1.0**
