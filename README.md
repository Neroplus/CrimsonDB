# Blood DBMS

<p align="center">
  <img src="assets/icon.png" alt="Blood DBMS" width="96" />
</p>

<p align="center">
  <strong>Gestor visual de bases de datos SQLite rápido, ligero y nativo, construido con el lenguaje Blood (<code>bsqlite</code>) y un lanzador Win32 en C (~2.5 MB).</strong>
</p>

![Blood DBMS Interface](assets/screenshot.png)

---

## Características principales

- **Backend nativo en Blood (`main.blood`)**
  - Consultas parametrizadas (`sql.Val`) para CRUD seguro contra inyección SQL.
  - Paginación real en servidor (`LIMIT` / `OFFSET` + búsqueda parametrizada) optimizada para tablas con decenas de miles de registros.
  - Soporte binario **`BLOB`** (carga, previsualización de imágenes/PDF y descarga de archivos adjuntos).
  - Blindaje **anti-CSRF local** (`Origin`, `Host`, `Sec-Fetch-Site`) y validación estricta de rutas `.db`.
  - Metadatos de **Super Tablas** y **Diagrama ER** guardados dentro del propio archivo `.db` (`_blood_studio_meta` oculto) para máxima portabilidad.
  - Pruebas unitarias integradas (`blood test`).

- **Interfaz visual profesional (`frontend/`)**
  - **Super Tablas (grupos)**: agrupa tablas por módulo con vista de resumen estadístico y aislamiento completo en MER y exportación.
  - **Examinar datos**: búsqueda exacta/parcial con `AbortController`, ordenamiento por columna, edición en línea (doble clic), casilla explícita `NULL`, duplicación inteligente (respeta `UNIQUE`) y copia como `INSERT` SQL / `JSON`.
  - **Rellenar / Eliminar**: formulario visual con **Combobox buscable en vivo para Llaves Foráneas** (escala a 30,000+ filas), importación de **CSV**, generador masivo de datos de prueba en transacciones y borrado rápido.
  - **Editar tabla**: constructor visual en 2 pasos, editor completo de columnas (`PK`, `AI`, `UNIQUE`, `NOT NULL`, `INTEGER`, `TEXT`, `REAL`, `BLOB`, `NULL`) conservando datos y FKs, y creación de índices en 1 clic.
  - **Diagrama ER interactivo**: arrastra tablas, crea llaves foráneas arrastrando de columna a columna, edita cardinalidades visualmente y exporta a **PNG en alta resolución (2x)** con leyenda de llaves y relaciones.
  - **Objetos BD**: gestor y editor transaccional de **Vistas (`VIEW`)**, **Triggers** e **Índices**, además de árbol lateral con filtro, barritas proporcionales de filas y menú contextual (clic derecho estilo DBeaver).
  - **Consola SQL avanzada**: tiempo de ejecución en `ms`, historial reciente, consultas favoritas y botón **`Explain`** (`EXPLAIN QUERY PLAN`).
  - **Mantenimiento**: tamaño en disco, conteo de filas por tabla, `VACUUM`, `PRAGMA foreign_key_check` y `PRAGMA integrity_check`.
  - **Exportación / Importación**: `.db`, Excel multi-hoja (`.xls`), `.csv`, `.sql` y `.json`.
  - **Tema Claro / Oscuro** e interfaz bilingüe (**Español / English**).

- **Empaquetado ligero para Windows (`native/`)**
  - Lanzador nativo Win32 en C (`~230 KB`, sin consola negra, cierra el servidor automáticamente con *Win32 Job Object*).
  - Instalador NSIS completo de **~2.5 MB** y versión portable de **~6.5 MB** (sin Electron).

---

## Estructura del proyecto

```text
.
├── main.blood              # Servidor HTTP + motor SQLite (bsqlite) + tests unitarios
├── package.blood           # Manifiesto del paquete Blood
├── package.lock            # Lockfile de dependencias Blood
├── frontend/
│   ├── index.html          # Estructura de la interfaz web
│   ├── styles.css          # Estilos (Tema Oscuro / Claro)
│   └── app.js              # Lógica del cliente, ER Diagram, i18n (ES/EN)
├── assets/
│   ├── icon.png            # Ícono oficial de Blood DBMS
│   └── blood_db_studio.ico # Ícono multi-resolución para Windows
├── native/
│   ├── launcher.c          # Lanzador nativo Win32 (sin consola negra)
│   ├── launcher.rc         # Recurso del ícono incrustado
│   └── installer_lite.nsi  # Script NSIS para el instalador de Windows
├── bases_de_datos/         # (Ignorado en Git) Bases de datos locales .db
└── releases/               # (Ignorado en Git) Instalador .exe y carpeta portable
```

---

## Requisitos para compilar desde el código fuente

- [Blood](https://blood-lang.org/) (`0.0.26` o superior)
- LLVM / Clang + Visual Studio Build Tools (en Windows)
- *(Opcional, para generar el instalador)* NSIS (`makensis.exe`)

---

## Cómo ejecutar en desarrollo

```powershell
# Verificar tipos y permisos
blood check

# Ejecutar pruebas automáticas
blood test

# Iniciar el servidor local en http://127.0.0.1:8090
blood run
```

Luego abre `http://127.0.0.1:8090` en tu navegador.

---

## Cómo compilar la versión de escritorio (Windows)

```powershell
# 1. Compilar el backend nativo en Blood
blood build blood_db_studio.main -o releases\Blood_DBMS_Portable\blood_db_studio.exe

# 2. Compilar el recurso de ícono y el lanzador Win32 en C
cd native
llvm-rc /fo launcher.res launcher.rc
clang -O2 -DUNICODE -D_UNICODE launcher.c launcher.res -o "..\releases\Blood_DBMS_Portable\Blood DBMS.exe" -lws2_32 -lshell32 -luser32 "-Wl,/SUBSYSTEM:WINDOWS,/ENTRY:wWinMainCRTStartup"

# 3. (Opcional) Generar el instalador de Windows (~2.5 MB)
makensis installer_lite.nsi
```

Los entregables listos para distribuir en **GitHub Releases** quedarán en la carpeta `releases/`:
- `releases/Blood_DBMS_Setup_1.0.0.exe` (Instalador de Windows)
- `releases/Blood_DBMS_Portable/` (Versión portable)

---

## Créditos

Creado por **Nero** · **Blood DBMS v1.0**

## Notas del Autor
Se realizo este programa con la intención de facilitar el manejo de las base de datos, pensado en que fuera un proyecto personal. Rellena las necesidades básicas, cumple con
estándares de calidad y velocidad, además de poseer una interfaz bastante amigable.
