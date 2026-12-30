const dbInput = document.getElementById("db-path");
    const tableList = document.getElementById("table-list");
    const schemaCode = document.getElementById("schema-code");
    const statusMsg = document.getElementById("status-msg");
    const dbActiveLabel = document.getElementById("db-active-label");

    let tablasActuales = [];
    let tablaSeleccionada = null;
    let columnasTablaActual = []; // [{cid, name, type, notnull, dflt_value, pk}]
    let datosTablaActual = { columnas: [], filas: [] };
    let filasVisiblesActuales = [];
    let rowidsSeleccionados = new Set();
    let rowidEditando = null;
    let paginaActual = 1;
    let filasPorPagina = 10;
    let ordenActual = { col: null, dir: null }; // dir: 'asc' | 'desc' | null
    let reglasFiltro = []; // [{ col, op, val1, val2 }]
    let tablasExpandidas = new Set();
    let columnasPorTabla = {}; // { nombreTabla: [{ name, type, pk, notnull, unique, fk }] }
    let fksPorTabla = {}; // { nombreTabla: [{ from, toTable, toCol, onDelete }] }
    let builderFks = []; // [{ col, refTable, refCol, onDelete }]
    let posicionesDiagrama = {}; // { nombreTabla: { x, y } }
    let ordenTablasSueltas = []; // [nombre1, nombre2, ...]
    let tablaArrastradaSidebar = null;
    let superTablas = []; // [{ id, nombre, color, abierta, tablas: [] }]
    let superTablaDestinoCrear = "";
    let erScopeActual = ""; // id de Super Tabla, o "__UNGROUPED__" para tablas sueltas
    let estilosRelacionesER = {}; // { "fromTable.fromCol->toTable.toCol": { label: "1 → N", dir: "padre_a_hija" | "hija_a_padre" | "sin_flecha" } }

    function claveRelacionER(rel) {
      return `${rel.fromTable}.${rel.fromCol}->${rel.toTable}.${rel.toCol}`;
    }

    function cargarEstilosRelacionesStorage() {
      try {
        const raw = localStorage.getItem(claveStorage("blood_er_rels"));
        estilosRelacionesER = raw ? JSON.parse(raw) : {};
      } catch (_) {
        estilosRelacionesER = {};
      }
    }

    function guardarEstilosRelacionesStorage() {
      try {
        localStorage.setItem(claveStorage("blood_er_rels"), JSON.stringify(estilosRelacionesER));
      } catch (_) {}
      sincronizarStudioDisco();
    }

    function obtenerEstiloRelacion(rel) {
      const k = claveRelacionER(rel);
      return estilosRelacionesER[k] || { label: "1 → N", dir: "padre_a_hija" };
    }

    function abrirModalEditarCardinalidad(fromTable, fromCol, toTable, toCol) {
      const rel = { fromTable, fromCol, toTable, toCol };
      const est = obtenerEstiloRelacion(rel);
      const presets = ["1 → N", "N → 1", "1 → 1", "N → M", "1 : N", "0..1 → N"];

      abrirModal({
        titulo: "Editar cardinalidad visual (sin tocar datos)",
        bodyHtml: `
          <div style="font-size:0.88rem;color:var(--muted);">
            Relación: <strong>${esc(toTable)}.${esc(toCol)}</strong> ↔ <strong>${esc(fromTable)}.${esc(fromCol)}</strong><br>
            Este cambio es solo visual para el diagrama y la imagen PNG; tus datos y SQL no se modifican.
          </div>
          <div class="field">
            <label for="m-card-dir">Dirección de la flecha</label>
            <select id="m-card-dir" style="width:100%;">
              <option value="padre_a_hija" ${est.dir === "padre_a_hija" ? "selected" : ""}>De ${esc(toTable)} hacia ${esc(fromTable)} (Padre → Hija)</option>
              <option value="hija_a_padre" ${est.dir === "hija_a_padre" ? "selected" : ""}>De ${esc(fromTable)} hacia ${esc(toTable)} (Hija → Padre)</option>
              <option value="sin_flecha" ${est.dir === "sin_flecha" ? "selected" : ""}>Línea sin flecha (bidireccional)</option>
            </select>
          </div>
          <div class="field">
            <label for="m-card-label">Etiqueta de cardinalidad</label>
            <input id="m-card-label" type="text" value="${esc(est.label)}" placeholder="Ej. 1 → N, 1 → 1, N → M">
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${presets.map(p => `<button type="button" class="btn-ghost" style="padding:4px 9px;font-size:0.78rem;" onclick="document.getElementById('m-card-label').value='${p}'">${p}</button>`).join("")}
          </div>`,
        footHtml: `
          <button class="btn-ghost" onclick="cerrarModal()">Cancelar</button>
          <button class="btn-ok" onclick="guardarEstiloCardinalidad('${esc(fromTable)}','${esc(fromCol)}','${esc(toTable)}','${esc(toCol)}')">Guardar cardinalidad</button>`
      });
    }

    function guardarEstiloCardinalidad(fromTable, fromCol, toTable, toCol) {
      const k = claveRelacionER({ fromTable, fromCol, toTable, toCol });
      const dir = document.getElementById("m-card-dir").value || "padre_a_hija";
      const label = (document.getElementById("m-card-label").value || "1 → N").trim();
      estilosRelacionesER[k] = { dir, label };
      guardarEstilosRelacionesStorage();
      cerrarModal();
      dibujarLineasDiagrama();
      setStatus(`Cardinalidad actualizada a "${label}" (solo visual, datos intactos).`, "ok");
    }
    const COLORES_SUPER = ["#fb7185", "#60a5fa", "#4ade80", "#fbbf24", "#c084fc", "#2dd4bf"];

    /* ========= MODAL PROPIO DE LA PÁGINA ========= */
    let nuevaTablaNombreModal = "";

    function abrirModal({ titulo, bodyHtml, footHtml, wide = false, onOpen }) {
      const box = document.querySelector("#modal-backdrop .modal-box");
      if (box) box.classList.toggle("modal-wide", !!wide);
      document.getElementById("modal-titulo").textContent = titulo;
      document.getElementById("modal-body").innerHTML = bodyHtml;
      document.getElementById("modal-foot").innerHTML = footHtml;
      document.getElementById("modal-backdrop").classList.add("open");
      if (onOpen) setTimeout(onOpen, 20);
    }

    function cerrarModal() {
      document.getElementById("modal-backdrop").classList.remove("open");
      if (typeof window._confirmModalResolve === "function") {
        const fn = window._confirmModalResolve;
        window._confirmModalResolve = null;
        fn(false);
      }
    }

    function resolverConfirmModal(valor) {
      const fn = window._confirmModalResolve;
      window._confirmModalResolve = null;
      cerrarModal();
      if (typeof fn === "function") fn(!!valor);
    }

    function confirmarModal({ titulo, mensaje, textoConfirmar }) {
      return new Promise((resolve) => {
        window._confirmModalResolve = resolve;
        abrirModal({
          titulo: titulo || tr("Confirmar acción", "Confirm action"),
          bodyHtml: `<p style="margin:0;font-size:0.9rem;line-height:1.45;">${esc(mensaje)}</p>`,
          footHtml: `
            <button class="btn-ghost" onclick="resolverConfirmModal(false)">${tr("Cancelar", "Cancel")}</button>
            <button class="btn-danger" style="padding:8px 14px;" onclick="resolverConfirmModal(true)">${esc(textoConfirmar || tr("Confirmar", "Confirm"))}</button>`
        });
      });
    }

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && document.getElementById("modal-backdrop").classList.contains("open")) {
        cerrarModal();
      }
    });

    function abrirModalNuevaTabla(superId = "") {
      const st = superTablas.find(s => s.id === superId);
      const superOpts = `<option value="" ${!superId ? "selected" : ""}></option>` +
        superTablas.map(s => `<option value="${esc(s.id)}" ${s.id === superId ? "selected" : ""}>${esc(s.nombre)}</option>`).join("");

      abrirModal({
        titulo: st
          ? `${tr("Paso 1 de 2 · Nueva subtabla en", "Step 1 of 2 · New subtable in")} "${st.nombre}"`
          : tr("Paso 1 de 2 · Nueva tabla", "Step 1 of 2 · New table"),
        bodyHtml: `
          <div class="field">
            <label for="m-tabla-nombre">${tr("Nombre de la tabla", "Table name")}</label>
            <input id="m-tabla-nombre" type="text" value="${esc(nuevaTablaNombreModal)}" placeholder="${tr("Ej. clientes, productos, facturas", "E.g. customers, products, orders")}" onkeydown="if(event.key==='Enter')irAPaso2NuevaTabla()">
          </div>
          <div class="field">
            <label for="m-tabla-super">${tr("Agrupar en Super Tabla (opcional)", "Group in Super Table (optional)")}</label>
            <select id="m-tabla-super" style="width:100%;">${superOpts}</select>
          </div>`,
        footHtml: `
          <button class="btn-ghost" onclick="cerrarModal()">${tr("Cancelar", "Cancel")}</button>
          <button class="btn-ok" onclick="irAPaso2NuevaTabla()">${tr("Siguiente: Columnas →", "Next: Columns →")}</button>`,
        onOpen: () => {
          const inp = document.getElementById("m-tabla-nombre");
          if (inp) inp.focus();
        }
      });
    }

    function irAPaso2NuevaTabla() {
      const nombre = (document.getElementById("m-tabla-nombre").value || "").trim().replace(/"/g, "");
      const superId = document.getElementById("m-tabla-super").value;
      if (!nombre) {
        setStatus("Escribe un nombre para la nueva tabla.", "err");
        document.getElementById("m-tabla-nombre").focus();
        return;
      }
      nuevaTablaNombreModal = nombre;
      superTablaDestinoCrear = superId;
      builderCols = [];
      builderFks = [];
      abrirModalPaso2Columnas();
    }

    function abrirModalPaso2Columnas() {
      const st = superTablas.find(s => s.id === superTablaDestinoCrear);
      const sub = st ? ` (${tr("en Super Tabla", "in Super Table")} "${st.nombre}")` : "";
      abrirModal({
        titulo: `${tr("Paso 2 de 2 · Columnas de", "Step 2 of 2 · Columns of")} "${nuevaTablaNombreModal}"${sub}`,
        wide: true,
        bodyHtml: `
          <div>
            <div style="font-weight:700;font-size:0.92rem;color:var(--heading-accent);margin-bottom:8px;">${tr("Columnas (campos de la tabla)", "Columns (table fields)")}</div>
            <div id="columnas-builder"></div>
            <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">
              <button class="btn-ghost" onclick="agregarColumnaUI()">${tr("+ Agregar columna", "+ Add column")}</button>
              <button class="btn-ghost" onclick="builderCols=[];builderFks=[];renderBuilderCols();renderBuilderFks();actualizarPreviewCrear()">${tr("Limpiar campos", "Clear fields")}</button>
            </div>
          </div>

          <div style="margin-top:6px;">
            <div style="font-weight:700;font-size:0.92rem;color:var(--heading-accent);margin-bottom:6px;">${tr("Llaves foráneas / Relaciones (Opcional)", "Foreign Keys / Relationships (Optional)")}</div>
            <div class="fk-wizard">
              <span style="font-size:0.82rem;color:#86efac;font-weight:700;">${tr("Vincular con:", "Link with:")}</span>
              <select id="wiz-ref-table" onchange="actualizarWizCols()"></select>
              <select id="wiz-ref-col"></select>
              <button type="button" class="btn-ok" style="padding:6px 11px;font-size:0.8rem;" onclick="vincularRapidoEnCrear()">${tr("+ Vincular automáticamente", "+ Auto-link")}</button>
            </div>
            <div id="fks-builder"></div>
            <button class="btn-ghost" style="padding:5px 10px;font-size:0.8rem;margin-top:4px;" onclick="agregarFkUI()">${tr("+ Agregar FK manual", "+ Add manual FK")}</button>
          </div>

          <div class="sql-preview" id="preview-create-sql" style="margin:4px 0 0 0;"></div>`,
        footHtml: `
          <button class="btn-ghost" onclick="abrirModalNuevaTabla(superTablaDestinoCrear)">${tr("← Atrás", "← Back")}</button>
          <button class="btn-ghost" onclick="cerrarModal()">${tr("Cancelar", "Cancel")}</button>
          <button class="btn-ok" onclick="crearTablaDesdeUI()">${tr("Crear tabla", "Create table")}</button>`,
        onOpen: () => {
          renderBuilderCols();
          poblarAsistenteFkCrear();
          renderBuilderFks();
          actualizarPreviewCrear();
        }
      });
    }

    function claveStorage(prefijo) {
      return `${prefijo}::${dbInput.value.trim() || "default"}`;
    }

    function claveSuperStorage() {
      return claveStorage("blood_supertablas");
    }

    function cargarPosicionesDiagramaStorage() {
      try {
        const raw = localStorage.getItem(claveStorage("blood_er_pos"));
        posicionesDiagrama = raw ? JSON.parse(raw) : {};
      } catch (_) {
        posicionesDiagrama = {};
      }
    }

    let timerSyncDisco = null;
    function sincronizarStudioDisco() {
      clearTimeout(timerSyncDisco);
      timerSyncDisco = setTimeout(async () => {
        const db_path = dbInput.value.trim();
        if (!db_path) return;
        const estado_json = JSON.stringify({
          superTablas,
          posicionesDiagrama,
          ordenTablasSueltas,
          estilosRelacionesER
        }, null, 2);
        try {
          await fetch("/api/studio/guardar", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ db_path, estado_json })
          });
        } catch (_) {}
      }, 250);
    }

    async function cargarEstadoStudioDisco() {
      // Primero cargar respaldo de localStorage por si el archivo .studio.json aún no existe
      cargarSuperTablasStorage();
      cargarPosicionesDiagramaStorage();
      cargarOrdenTablasStorage();
      cargarEstilosRelacionesStorage();

      const db_path = dbInput.value.trim();
      if (!db_path) return;
      try {
        const res = await fetch("/api/studio/cargar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ db_path })
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data.ok && data.existe && data.estado_json) {
          const parsed = JSON.parse(data.estado_json);
          if (Array.isArray(parsed.superTablas)) superTablas = parsed.superTablas;
          if (parsed.posicionesDiagrama && typeof parsed.posicionesDiagrama === "object") posicionesDiagrama = parsed.posicionesDiagrama;
          if (Array.isArray(parsed.ordenTablasSueltas)) ordenTablasSueltas = parsed.ordenTablasSueltas;
          if (parsed.estilosRelacionesER && typeof parsed.estilosRelacionesER === "object") estilosRelacionesER = parsed.estilosRelacionesER;
        } else if (superTablas.length > 0 || Object.keys(posicionesDiagrama).length > 0) {
          // Migrar automáticamente estado existente de localStorage al archivo .studio.json
          sincronizarStudioDisco();
        }
      } catch (_) {}
    }

    function guardarPosicionesDiagramaStorage() {
      try {
        localStorage.setItem(claveStorage("blood_er_pos"), JSON.stringify(posicionesDiagrama));
      } catch (_) {}
      sincronizarStudioDisco();
    }

    function cargarOrdenTablasStorage() {
      try {
        const raw = localStorage.getItem(claveStorage("blood_orden_tablas"));
        ordenTablasSueltas = raw ? JSON.parse(raw) : [];
      } catch (_) {
        ordenTablasSueltas = [];
      }
    }

    function guardarOrdenTablasStorage() {
      try {
        localStorage.setItem(claveStorage("blood_orden_tablas"), JSON.stringify(ordenTablasSueltas));
      } catch (_) {}
      sincronizarStudioDisco();
    }

    function cargarSuperTablasStorage() {
      try {
        const raw = localStorage.getItem(claveSuperStorage());
        superTablas = raw ? JSON.parse(raw) : [];
      } catch (_) {
        superTablas = [];
      }
    }

    function guardarSuperTablasStorage() {
      try {
        localStorage.setItem(claveSuperStorage(), JSON.stringify(superTablas));
      } catch (_) {}
      sincronizarStudioDisco();
    }

    function obtenerSuperDeTabla(nombreTabla) {
      return superTablas.find(s => (s.tablas || []).includes(nombreTabla)) || null;
    }

    function obtenerTablasMismaSuper(superId, excluirNombre = "") {
      if (superId) {
        const st = superTablas.find(s => s.id === superId);
        const setSt = new Set(st ? (st.tablas || []) : []);
        return tablasActuales.filter(t => setSt.has(t.nombre) && t.nombre !== excluirNombre);
      }
      // Si es tabla suelta (sin Super Tabla), solo mostrar otras tablas sueltas
      const agrupadas = new Set();
      superTablas.forEach(s => (s.tablas || []).forEach(n => agrupadas.add(n)));
      return tablasActuales.filter(t => !agrupadas.has(t.nombre) && t.nombre !== excluirNombre);
    }

    let colorSuperElegido = COLORES_SUPER[0];

    function seleccionarColorSuper(color) {
      colorSuperElegido = color;
      document.querySelectorAll(".color-opt").forEach(el => {
        el.classList.toggle("selected", el.dataset.color === color);
      });
    }

    function crearSuperTablaPrompt() {
      colorSuperElegido = COLORES_SUPER[superTablas.length % COLORES_SUPER.length];
      abrirModal({
        titulo: tr("Nueva Super Tabla (Grupo)", "New Super Table (Group)"),
        bodyHtml: `
          <div class="field">
            <label for="m-super-nombre">${tr("Nombre de la Super Tabla", "Super Table name")}</label>
            <input id="m-super-nombre" type="text" placeholder="${tr("Ej. Tienda, Inventario, Usuarios", "E.g. Store, Inventory, Users")}" onkeydown="if(event.key==='Enter')confirmarCrearSuperTabla()">
          </div>
          <div class="field">
            <label>${tr("Color del grupo", "Group color")}</label>
            <div class="color-picker">
              ${COLORES_SUPER.map(c => `<div class="color-opt ${c === colorSuperElegido ? "selected" : ""}" data-color="${c}" style="background:${c};" onclick="seleccionarColorSuper('${c}')"></div>`).join("")}
            </div>
          </div>`,
        footHtml: `
          <button class="btn-ghost" onclick="cerrarModal()">${tr("Cancelar", "Cancel")}</button>
          <button class="btn-ok" onclick="confirmarCrearSuperTabla()">${tr("Crear Super Tabla", "Create Super Table")}</button>`,
        onOpen: () => {
          const inp = document.getElementById("m-super-nombre");
          if (inp) inp.focus();
        }
      });
    }

    function confirmarCrearSuperTabla() {
      const nombre = (document.getElementById("m-super-nombre").value || "").trim();
      if (!nombre) {
        document.getElementById("m-super-nombre").focus();
        return;
      }
      superTablas.push({
        id: "st_" + Date.now(),
        nombre,
        color: colorSuperElegido,
        abierta: true,
        tablas: []
      });
      guardarSuperTablasStorage();
      cerrarModal();
      renderTablas();
      setStatus(`Super Tabla "${nombre}" creada. Usa el botón + dentro de ella para crear subtablas.`, "ok");
    }

    let superSeleccionadaId = null;

    function toggleSuperTabla(id) {
      const st = superTablas.find(s => s.id === id);
      if (!st) return;
      st.abierta = !st.abierta;
      guardarSuperTablasStorage();
      renderTablas();
    }

    function actualizarPestanasPorContexto() {
      const esSuper = !!superSeleccionadaId;
      const visiblesSuper = new Set(["super", "diagrama", "objetos", "exportar", "sql"]);
      const visiblesTabla = new Set(["examinar", "insertar", "editar", "diagrama", "objetos", "exportar", "sql"]);
      const permitidas = esSuper ? visiblesSuper : visiblesTabla;

      document.querySelectorAll(".tab").forEach(btn => {
        const key = btn.dataset.tab;
        btn.style.display = permitidas.has(key) ? "" : "none";
      });
    }

    async function seleccionarSuperTabla(id) {
      const st = superTablas.find(s => s.id === id);
      if (!st) return;
      superSeleccionadaId = id;
      tablaSeleccionada = null;
      erScopeActual = id;
      modoExportar = "super";
      st.abierta = true;
      guardarSuperTablasStorage();
      actualizarPestanasPorContexto();
      renderTablas();

      const nombresExistentes = new Set(tablasActuales.map(t => t.nombre));
      const listaTablas = (st.tablas || []).filter(n => nombresExistentes.has(n));
      schemaCode.textContent = `Super Tabla: ${st.nombre}\nTablas (${listaTablas.length}): ${listaTablas.join(", ") || "Ninguna"}`;
      setStatus(`Super Tabla "${st.nombre}" seleccionada (${listaTablas.length} tabla(s)).`, "ok");

      irAPestana("super");
    }

    async function renderResumenSuperTabla() {
      const cont = document.getElementById("super-resumen-contenedor");
      if (!cont) return;
      const st = superTablas.find(s => s.id === superSeleccionadaId);
      if (!st) {
        cont.innerHTML = '<div class="empty">Selecciona una Super Tabla en el panel izquierdo.</div>';
        return;
      }
      const nombresExistentes = new Set(tablasActuales.map(t => t.nombre));
      const tablasGrupo = (st.tablas || []).filter(n => nombresExistentes.has(n)).map(n => tablasActuales.find(t => t.nombre === n));

      cont.innerHTML = '<div class="empty">Calculando estadísticas de la Super Tabla...</div>';

      const detalles = [];
      let totalFilas = 0;
      let totalCols = 0;
      let totalFks = 0;

      for (const t of tablasGrupo) {
        let filas = 0;
        try {
          const q = await apiQuery(`SELECT COUNT(*) FROM "${t.nombre}"`, "query");
          filas = (q.filas && q.filas[0] && q.filas[0][0]) ? Number(q.filas[0][0]) : 0;
          conteoFilasPorTabla[t.nombre] = filas;
        } catch (_) {}
        let cols = columnasPorTabla[t.nombre];
        if (!cols) {
          try { cols = await cargarColumnasDeTabla(t.nombre); } catch (_) { cols = []; }
        }
        const fks = fksPorTabla[t.nombre] || [];
        const pks = cols.filter(c => c.pk).length;
        const uqs = cols.filter(c => c.unique && !c.pk).length;
        totalFilas += filas;
        totalCols += cols.length;
        totalFks += fks.length;
        detalles.push({ nombre: t.nombre, filas, cols: cols.length, pks, fks: fks.length, uqs });
      }

      const setNombres = new Set(tablasGrupo.map(t => t.nombre));
      const triggersCount = (objetosBdCache.triggers || []).filter(tr => setNombres.has(tr.tbl_name)).length;
      const indicesCount = (objetosBdCache.indexes || []).filter(ix => setNombres.has(ix.tbl_name)).length;
      const maxF = Math.max(1, ...detalles.map(d => d.filas));

      renderTablas();

      cont.innerHTML = `
        <div class="toolbar">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <span class="super-dot" style="background:${st.color};width:12px;height:12px;"></span>
            <h2 style="margin:0;">${tr("Super Tabla", "Super Table")}: ${esc(st.nombre)}</h2>
            <span style="font-size:0.84rem;color:var(--muted);">${tablasGrupo.length} ${tr("tabla(s)", "table(s)")} · ${totalFilas.toLocaleString()} ${tr("registro(s)", "row(s)")}</span>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn-ghost" onclick="abrirModalNuevaTabla('${esc(st.id)}')">${tr("+ Nueva tabla aquí", "+ New table here")}</button>
            <button class="btn-ghost" onclick="irAPestana('diagrama')">${tr("Ver Diagrama ER", "View ER Diagram")}</button>
            <button class="btn-ok" onclick="irAPestana('exportar')">${tr("Exportar", "Export")} "${esc(st.nombre)}"</button>
          </div>
        </div>

        <div class="stats-grid">
          <div class="stat-card"><div class="stat-label">${tr("Tablas", "Tables")}</div><div class="stat-val">${tablasGrupo.length}</div></div>
          <div class="stat-card"><div class="stat-label">${tr("Total de filas", "Total rows")}</div><div class="stat-val">${totalFilas.toLocaleString()}</div></div>
          <div class="stat-card"><div class="stat-label">${tr("Columnas totales", "Total columns")}</div><div class="stat-val">${totalCols}</div></div>
          <div class="stat-card"><div class="stat-label">${tr("Llaves foráneas", "Foreign keys")}</div><div class="stat-val">${totalFks}</div></div>
          <div class="stat-card"><div class="stat-label">Triggers</div><div class="stat-val">${triggersCount}</div></div>
          <div class="stat-card"><div class="stat-label">${tr("Índices", "Indexes")}</div><div class="stat-val">${indicesCount}</div></div>
        </div>

        ${detalles.length === 0
          ? `<div class="empty">${tr("Esta Super Tabla aún no tiene tablas.", "This Super Table has no tables yet.")}</div>`
          : `<div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>${tr("Tabla", "Table")}</th>
                    <th>${tr("Filas", "Rows")}</th>
                    <th>${tr("Proporción", "Share")}</th>
                    <th>${tr("Columnas", "Columns")}</th>
                    <th>${tr("Llaves", "Keys")}</th>
                    <th style="width:140px;">${tr("Acciones", "Actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  ${detalles.map(d => {
                    const pct = totalFilas > 0 ? Math.round((d.filas / totalFilas) * 100) : 0;
                    const barW = Math.round((d.filas / maxF) * 100);
                    return `
                      <tr>
                        <td><strong>${esc(d.nombre)}</strong></td>
                        <td style="font-family:monospace;">${d.filas.toLocaleString()}</td>
                        <td>
                          <span class="super-bar-track"><span class="super-bar-fill" style="width:${barW}%;background:${st.color};"></span></span>
                          <span style="font-size:0.78rem;color:var(--muted);">${pct}%</span>
                        </td>
                        <td>${d.cols}</td>
                        <td>
                          ${d.pks ? `<span class="col-badge b-pk">${d.pks} PK</span>` : ""}
                          ${d.fks ? `<span class="col-badge b-fk">${d.fks} FK</span>` : ""}
                          ${d.uqs ? `<span class="col-badge b-uq">${d.uqs} UQ</span>` : ""}
                          ${!d.pks && !d.fks && !d.uqs ? '<span style="color:var(--muted);font-size:0.78rem;">—</span>' : ""}
                        </td>
                        <td>
                          <button class="btn-ghost" style="padding:4px 10px;font-size:0.8rem;" onclick="seleccionarTabla('${esc(d.nombre)}')">${tr("Abrir tabla →", "Open table →")}</button>
                        </td>
                      </tr>`;
                  }).join("")}
                </tbody>
              </table>
            </div>`}`;
    }

    function eliminarSuperTabla(e, id) {
      e.stopPropagation();
      const st = superTablas.find(s => s.id === id);
      if (!st) return;
      abrirModal({
        titulo: `Quitar Super Tabla "${st.nombre}"`,
        bodyHtml: `<p style="margin:0;font-size:0.9rem;color:var(--text);">¿Quieres quitar este grupo? <strong>Tus tablas internas NO se borran</strong>, solo volverán a aparecer sueltas.</p>`,
        footHtml: `
          <button class="btn-ghost" onclick="cerrarModal()">Cancelar</button>
          <button class="btn-danger" style="padding:8px 14px;" onclick="confirmarEliminarSuperTabla('${st.id}')">Quitar grupo</button>`
      });
    }

    function confirmarEliminarSuperTabla(id) {
      superTablas = superTablas.filter(s => s.id !== id);
      guardarSuperTablasStorage();
      cerrarModal();
      renderTablas();
      if (document.getElementById("view-diagrama").classList.contains("active")) renderDiagramaER(false);
    }

    function asignarTablaASuper(e, nombreTabla) {
      e.stopPropagation();
      if (superTablas.length === 0) {
        crearSuperTablaPrompt();
        return;
      }
      const listaBtns = superTablas.map(s => `
        <button class="super-pick-btn" onclick="moverTablaASuperId('${esc(nombreTabla)}', '${esc(s.id)}')">
          <span class="super-dot" style="background:${s.color};"></span>
          <span>${esc(s.nombre)}</span>
        </button>`).join("");

      abrirModal({
        titulo: `Mover "${nombreTabla}" a una Super Tabla`,
        bodyHtml: `
          <div class="super-pick-list">
            ${listaBtns}
            <button class="super-pick-btn" style="opacity:0.8;" onclick="moverTablaASuperId('${esc(nombreTabla)}', '')">
              <span>Sacar de su Super Tabla (dejar suelta)</span>
            </button>
          </div>`,
        footHtml: `<button class="btn-ghost" onclick="cerrarModal()">Cancelar</button>`
      });
    }

    function moverTablaASuperId(nombreTabla, superId) {
      superTablas.forEach(s => { s.tablas = (s.tablas || []).filter(t => t !== nombreTabla); });
      if (superId) {
        const st = superTablas.find(s => s.id === superId);
        if (st) {
          st.tablas.push(nombreTabla);
          st.abierta = true;
          setStatus(`"${nombreTabla}" agrupada dentro de "${st.nombre}".`, "ok");
        }
      } else {
        setStatus(`"${nombreTabla}" quedó fuera de Super Tablas.`, "ok");
      }
      guardarSuperTablasStorage();
      cerrarModal();
      renderTablas();
      if (document.getElementById("view-diagrama").classList.contains("active")) renderDiagramaER(false);
    }

    // Tema claro / oscuro
    function aplicarTemaGuardado() {
      const tema = localStorage.getItem("blood_studio_tema") || "dark";
      document.body.classList.toggle("light", tema === "light");
      const btn = document.getElementById("btn-tema");
      if (btn) btn.textContent = tema === "light" ? "🌙 Oscuro" : "☀️ Claro";
    }

    function alternarTema() {
      const esClaro = document.body.classList.toggle("light");
      localStorage.setItem("blood_studio_tema", esClaro ? "light" : "dark");
      const btn = document.getElementById("btn-tema");
      if (btn) btn.textContent = esClaro ? "🌙 Oscuro" : "☀️ Claro";
    }

    // Estado del constructor visual de columnas (empieza vacío para que tú decidas todo)
    let builderCols = [];

    function esc(s) {
      return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }

    function escSqlValor(val, tipo) {
      if (val === "" || val === null || val === undefined) return "NULL";
      const t = (tipo || "").toUpperCase();
      if ((t.includes("INT") || t.includes("REAL") || t.includes("NUM")) && !isNaN(Number(val))) {
        return String(Number(val));
      }
      return "'" + String(val).replace(/'/g, "''") + "'";
    }

    function setStatus(texto, tipo) {
      statusMsg.textContent = texto;
      statusMsg.className = tipo === "err" ? "status-err" : tipo === "ok" ? "status-ok" : "";
    }

    function irAPestana(nombre) {
      document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b.dataset.tab === nombre));
      document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === "view-" + nombre));
      if (nombre === "super") {
        renderResumenSuperTabla();
      } else if (nombre === "editar") {
        renderEditarTabla();
      } else if (nombre === "diagrama") {
        renderDiagramaER(true);
      } else if (nombre === "objetos") {
        renderObjetosBD();
      } else if (nombre === "insertar") {
        renderFormularioInsertar();
      } else if (nombre === "exportar") {
        poblarSelectorExportar();
      } else if (nombre === "sql") {
        renderHistorialYFavoritasSql();
      }
    }

    async function apiQuery(query, mode) {
      const db_path = dbInput.value.trim();
      const res = await fetch("/api/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ db_path, query, mode })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.message || "Error al ejecutar SQL");
      return data;
    }

    async function iniciarImportarDb() {
      if (window.bloodDesktop && typeof window.bloodDesktop.importDb === "function") {
        setStatus(tr("Elige el archivo .db a importar...", "Choose a .db file to import..."), "");
        try {
          const res = await window.bloodDesktop.importDb();
          if (!res || res.canceled) return;
          if (!res.ok) throw new Error(res.message || "No se pudo importar la base de datos");
          dbInput.value = res.db_path;
          setStatus(tr(`Base de datos "${res.db_path}" importada y abierta.`, `Database "${res.db_path}" imported and opened.`), "ok");
          await cargarTablas();
        } catch (err) {
          setStatus("Error al importar DB: " + err.message, "err");
        }
        return;
      }
      document.getElementById("import-db-input").click();
    }

    async function importarArchivoDb(input) {
      const file = input.files && input.files[0];
      if (!file) return;
      setStatus(`Importando "${file.name}"...`, "");
      try {
        const buffer = await file.arrayBuffer();
        const safeName = file.name.replace(/[^\x20-\x7E]/g, "_");
        const res = await fetch("/api/importar-db", {
          method: "POST",
          headers: {
            "Content-Type": "application/octet-stream",
            "X-Db-Name": safeName
          },
          body: buffer
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.message || "No se pudo importar el archivo .db");
        dbInput.value = data.db_path;
        setStatus(`Base de datos "${data.db_path}" importada y abierta.`, "ok");
        await cargarTablas();
      } catch (err) {
        setStatus("Error al importar DB: " + err.message, "err");
      } finally {
        input.value = "";
      }
    }

    async function cargarListaBasesDeDatos() {
      try {
        const res = await fetch("/api/dbs");
        const data = await res.json();
        const dl = document.getElementById("db-list");
        if (dl && data && Array.isArray(data.dbs)) {
          dl.innerHTML = data.dbs.map(p => `<option value="${esc(p)}"></option>`).join("");
        }
      } catch (_) {}
    }

    async function cargarTablas(seleccionarNombre = null) {
      const db_path = dbInput.value.trim();
      if (!db_path) return;
      setStatus("Abriendo " + db_path + "...", "");
      try {
        const res = await fetch("/api/tablas", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ db_path })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.message || "Error al abrir la base de datos");

        if (data.db_path) dbInput.value = data.db_path;
        tablasActuales = data.tablas || [];
        await cargarEstadoStudioDisco();
        dbActiveLabel.textContent = "DB: " + data.db_path;
        renderTablas();
        cargarListaBasesDeDatos();
        cargarConteosYObjetosSidebar();
        poblarAsistenteFkCrear();
        poblarVinculadorER();
        setStatus(
          idiomaActual === "en"
            ? `Connected to ${data.db_path} (${tablasActuales.length} table(s)).`
            : `Conectado a ${data.db_path} (${tablasActuales.length} tabla(s)).`,
          "ok"
        );

        if (seleccionarNombre && tablasActuales.find(t => t.nombre === seleccionarNombre)) {
          await seleccionarTabla(seleccionarNombre);
        } else if (tablasActuales.length > 0 && !tablasActuales.find(t => t.nombre === tablaSeleccionada)) {
          await seleccionarTabla(tablasActuales[0].nombre);
        } else if (tablasActuales.length === 0) {
          tablaSeleccionada = null;
          columnasTablaActual = [];
          datosTablaActual = { columnas: [], filas: [] };
          schemaCode.textContent = "Base de datos vacía. Usa '+ Crear tabla' para empezar.";
          document.getElementById("examinar-titulo").textContent = "Sin tablas todavía";
          document.getElementById("examinar-contador").textContent = "";
          document.getElementById("insertar-titulo").textContent = "Rellenar o eliminar datos";
          document.getElementById("exportar-titulo").textContent = "Exportar archivo";
          document.getElementById("examinar-wrap").innerHTML = '<div class="empty">Esta base de datos no tiene tablas. Haz clic en <strong>+ Tabla</strong> en el panel izquierdo para crear la primera.</div>';
          renderFormularioInsertar();
          renderEditarTabla();
        }
      } catch (err) {
        setStatus("Error: " + err.message, "err");
      }
    }

    function detectarUnicasDesdeSql(sqlDef) {
      const unicas = new Set();
      if (!sqlDef) return unicas;
      const rx = /"([^"]+)"\s+[^,)]*\bUNIQUE\b/gi;
      let m;
      while ((m = rx.exec(sqlDef)) !== null) unicas.add(m[1].toLowerCase());
      return unicas;
    }

    function extraerFksDesdeSql(sqlDef) {
      const fks = [];
      if (!sqlDef) return fks;
      // 1. Nivel de tabla: FOREIGN KEY ("col") REFERENCES "tabla"("col")
      const rx1 = /FOREIGN\s+KEY\s*\(\s*"?([^"\s,)]+)"?\s*\)\s*REFERENCES\s*"?([^"\s(]+)"?\s*\(\s*"?([^"\s)]+)"?\s*\)(?:\s+ON\s+DELETE\s+(CASCADE|SET\s+NULL|RESTRICT|NO\s+ACTION))?/gi;
      let m;
      while ((m = rx1.exec(sqlDef)) !== null) {
        fks.push({ from: m[1], toTable: m[2], toCol: m[3], onDelete: (m[4] || "NO ACTION").toUpperCase() });
      }
      // 2. Nivel de columna (ej. ALTER TABLE ADD COLUMN "col" INT REFERENCES "tabla"("col"))
      const rx2 = /"([^"]+)"\s+[A-Za-z0-9_() ]*?\bREFERENCES\s+"?([^"\s(]+)"?\s*\(\s*"?([^"\s)]+)"?\s*\)/gi;
      while ((m = rx2.exec(sqlDef)) !== null) {
        if (!fks.some(f => f.from.toLowerCase() === m[1].toLowerCase() && f.toTable === m[2])) {
          fks.push({ from: m[1], toTable: m[2], toCol: m[3], onDelete: "NO ACTION" });
        }
      }
      return fks;
    }

    async function cargarColumnasDeTabla(nombre) {
      const meta = await apiQuery(`PRAGMA table_info("${nombre}")`, "query");
      const info = tablasActuales.find(t => t.nombre === nombre);
      const sqlDef = info ? info.definicion : "";
      const unicas = detectarUnicasDesdeSql(sqlDef);
      const fks = extraerFksDesdeSql(sqlDef);
      fksPorTabla[nombre] = fks;
      const fkSet = new Set(fks.map(f => f.from.toLowerCase()));
      const cols = (meta.filas || []).map(f => ({
        cid: f[0],
        name: f[1],
        type: f[2],
        notnull: f[3] === "1",
        dflt: f[4],
        pk: f[5] === "1",
        unique: unicas.has(String(f[1]).toLowerCase()),
        fk: fkSet.has(String(f[1]).toLowerCase())
      }));
      columnasPorTabla[nombre] = cols;
      return cols;
    }

    async function toggleDesplegableTabla(e, nombre) {
      e.stopPropagation();
      if (tablasExpandidas.has(nombre)) {
        tablasExpandidas.delete(nombre);
        renderTablas();
        return;
      }
      tablasExpandidas.add(nombre);
      if (!columnasPorTabla[nombre]) {
        try { await cargarColumnasDeTabla(nombre); } catch (_) {}
      }
      renderTablas();
    }

    function renombrarTabla(e, nombreActual) {
      e.stopPropagation();
      abrirModal({
        titulo: `${tr("Renombrar tabla", "Rename table")} "${nombreActual}"`,
        bodyHtml: `
          <div class="field">
            <label for="m-ren-tabla">${tr("Nuevo nombre de la tabla", "New table name")}</label>
            <input id="m-ren-tabla" type="text" value="${esc(nombreActual)}" onkeydown="if(event.key==='Enter')confirmarRenombrarTabla('${esc(nombreActual)}')">
          </div>`,
        footHtml: `
          <button class="btn-ghost" onclick="cerrarModal()">${tr("Cancelar", "Cancel")}</button>
          <button class="btn-ok" onclick="confirmarRenombrarTabla('${esc(nombreActual)}')">${tr("Guardar nombre", "Save name")}</button>`,
        onOpen: () => {
          const inp = document.getElementById("m-ren-tabla");
          if (inp) { inp.focus(); inp.select(); }
        }
      });
    }

    async function confirmarRenombrarTabla(nombreActual) {
      const nuevo = (document.getElementById("m-ren-tabla").value || "").trim();
      if (!nuevo || nuevo === nombreActual) { cerrarModal(); return; }
      const limpio = nuevo.replace(/"/g, "");
      cerrarModal();
      try {
        if (nombreActual.toLowerCase() === limpio.toLowerCase()) {
          const tmp = `${limpio}__tmp_${Date.now()}`;
          await apiQuery(`ALTER TABLE "${nombreActual}" RENAME TO "${tmp}"; ALTER TABLE "${tmp}" RENAME TO "${limpio}";`, "script");
        } else {
          await apiQuery(`ALTER TABLE "${nombreActual}" RENAME TO "${limpio}"`, "script");
        }
        superTablas.forEach(st => {
          st.tablas = (st.tablas || []).map(t => t === nombreActual ? limpio : t);
        });
        guardarSuperTablasStorage();
        if (posicionesDiagrama[nombreActual]) {
          posicionesDiagrama[limpio] = posicionesDiagrama[nombreActual];
          delete posicionesDiagrama[nombreActual];
          guardarPosicionesDiagramaStorage();
        }
        ordenTablasSueltas = ordenTablasSueltas.map(t => t === nombreActual ? limpio : t);
        guardarOrdenTablasStorage();
        if (tablaSeleccionada === nombreActual) tablaSeleccionada = limpio;
        setStatus(`Tabla renombrada: "${nombreActual}" → "${limpio}".`, "ok");
        await cargarTablas(limpio);
      } catch (err) {
        setStatus("No se pudo renombrar la tabla: " + err.message, "err");
      }
    }

    function renombrarColumna(e, nombreTabla, colActual) {
      e.stopPropagation();
      abrirModal({
        titulo: `${tr("Renombrar columna", "Rename column")} "${colActual}"`,
        bodyHtml: `
          <div class="field">
            <label for="m-ren-col">${tr("Nuevo nombre en", "New name in")} "${esc(nombreTabla)}"</label>
            <input id="m-ren-col" type="text" value="${esc(colActual)}" onkeydown="if(event.key==='Enter')confirmarRenombrarColumna('${esc(nombreTabla)}', '${esc(colActual)}')">
          </div>`,
        footHtml: `
          <button class="btn-ghost" onclick="cerrarModal()">${tr("Cancelar", "Cancel")}</button>
          <button class="btn-ok" onclick="confirmarRenombrarColumna('${esc(nombreTabla)}', '${esc(colActual)}')">${tr("Guardar nombre", "Save name")}</button>`,
        onOpen: () => {
          const inp = document.getElementById("m-ren-col");
          if (inp) { inp.focus(); inp.select(); }
        }
      });
    }

    async function confirmarRenombrarColumna(nombreTabla, colActual) {
      const nuevo = (document.getElementById("m-ren-col").value || "").trim();
      if (!nuevo || nuevo === colActual) { cerrarModal(); return; }
      const limpio = nuevo.replace(/"/g, "");
      cerrarModal();
      try {
        await apiQuery(`ALTER TABLE "${nombreTabla}" RENAME COLUMN "${colActual}" TO "${limpio}"`, "script");
        delete columnasPorTabla[nombreTabla];
        setStatus(`Columna renombrada: "${colActual}" → "${limpio}".`, "ok");
        await cargarTablas(nombreTabla);
      } catch (err) {
        setStatus("No se pudo renombrar la columna: " + err.message, "err");
      }
    }

    function onDragStartTabla(e, nombre) {
      tablaArrastradaSidebar = nombre;
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", nombre);
    }

    function onDragOverTabla(e) {
      e.preventDefault();
      e.currentTarget.classList.add("drag-over");
    }

    function onDragLeaveTabla(e) {
      e.currentTarget.classList.remove("drag-over");
    }

    function onDropSobreTabla(e, destinoNombre, superIdDestino) {
      e.preventDefault();
      e.currentTarget.classList.remove("drag-over");
      const origen = tablaArrastradaSidebar || e.dataTransfer.getData("text/plain");
      tablaArrastradaSidebar = null;
      if (!origen || origen === destinoNombre) return;

      // 1. Quitar de cualquier Super Tabla actual
      superTablas.forEach(s => { s.tablas = (s.tablas || []).filter(t => t !== origen); });

      if (superIdDestino) {
        const st = superTablas.find(s => s.id === superIdDestino);
        if (st) {
          const idx = st.tablas.indexOf(destinoNombre);
          if (idx >= 0) st.tablas.splice(idx, 0, origen);
          else st.tablas.push(origen);
          guardarSuperTablasStorage();
        }
      } else {
        // Reordenar entre tablas sueltas
        const todasSueltas = tablasActuales
          .map(t => t.nombre)
          .filter(n => !superTablas.some(s => (s.tablas || []).includes(n)));
        const orden = [
          ...ordenTablasSueltas.filter(n => todasSueltas.includes(n) && n !== origen),
          ...todasSueltas.filter(n => !ordenTablasSueltas.includes(n) && n !== origen)
        ];
        const idx = orden.indexOf(destinoNombre);
        if (idx >= 0) orden.splice(idx, 0, origen);
        else orden.push(origen);
        ordenTablasSueltas = orden;
        guardarSuperTablasStorage();
        guardarOrdenTablasStorage();
      }
      renderTablas();
      setStatus(`Orden actualizado: "${origen}" movida.`, "ok");
    }

    let filtroSidebar = "";
    let conteoFilasPorTabla = {};
    let objetosSidebarAbiertos = { views: false, triggers: false, indexes: false };

    function filtrarSidebar(texto) {
      filtroSidebar = (texto || "").trim().toLowerCase();
      renderTablas();
    }

    function formatearConteoCorto(n) {
      if (n === undefined || n === null || isNaN(n)) return "";
      if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
      if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K`;
      return String(n);
    }

    async function cargarConteosYObjetosSidebar() {
      const dbSnap = dbInput.value.trim();
      const nuevosConteos = {};
      for (const t of tablasActuales) {
        if (dbInput.value.trim() !== dbSnap) return;
        try {
          const q = await apiQuery(`SELECT COUNT(*) FROM "${t.nombre}"`, "query");
          nuevosConteos[t.nombre] = (q.filas && q.filas[0] && q.filas[0][0]) ? Number(q.filas[0][0]) : 0;
        } catch (_) {}
      }
      if (dbInput.value.trim() !== dbSnap) return;
      conteoFilasPorTabla = nuevosConteos;

      try {
        const qObj = await apiQuery(
          "SELECT type, name, tbl_name, COALESCE(sql, '') FROM sqlite_master WHERE type IN ('view','trigger','index') AND name NOT LIKE 'sqlite_%' ORDER BY type, name",
          "query"
        );
        const views = [], triggers = [], indexes = [];
        (qObj.filas || []).forEach(f => {
          const item = { type: f[0], name: f[1], tbl_name: f[2], sql: f[3] };
          if (item.type === "view") views.push(item);
          else if (item.type === "trigger") triggers.push(item);
          else if (item.type === "index") indexes.push(item);
        });
        objetosBdCache = { views, triggers, indexes };
        renderTablas();
      } catch (_) {}

      renderTablas();
    }

    function toggleObjetoSidebar(clave) {
      objetosSidebarAbiertos[clave] = !objetosSidebarAbiertos[clave];
      renderTablas();
    }

    function renderUnaTablaSidebar(t, superId = "", maxFilas = 1) {
      const abierta = tablasExpandidas.has(t.nombre);
      const cols = columnasPorTabla[t.nombre] || [];
      const cnt = conteoFilasPorTabla[t.nombre];
      const pct = cnt !== undefined && maxFilas > 0 ? Math.max(cnt > 0 ? 8 : 0, Math.round((cnt / maxFilas) * 100)) : 0;
      const meterHtml = cnt !== undefined
        ? `<span class="row-meter" title="${cnt.toLocaleString()} ${tr("fila(s)", "row(s)")}"><span class="row-meter-fill" style="width:${pct}%;"></span><span class="row-meter-txt">${formatearConteoCorto(cnt)}</span></span>`
        : "";
      const subHtml = abierta
        ? `<div class="col-tree">${
            cols.length > 0
              ? cols.map(c => `
                  <div class="col-tree-item" title="${esc(c.name)} (${esc(c.type || "NULL")})">
                    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(c.name)}${c.pk ? '<span class="col-badge b-pk">PK</span>' : ""}${c.fk ? '<span class="col-badge b-fk">FK</span>' : ""}${c.unique && !c.pk ? '<span class="col-badge b-uq">UQ</span>' : ""}</span>
                    <span style="display:inline-flex;align-items:center;gap:4px;flex-shrink:0;">
                      <span class="col-type">${esc(c.type || "NULL")}</span>
                      <button class="mini-btn" onclick="renombrarColumna(event, '${esc(t.nombre)}', '${esc(c.name)}')" title="${tr("Renombrar columna", "Rename column")}">✏️</button>
                    </span>
                  </div>`).join("")
              : `<div class="col-tree-item" style="color:#64748b;">${tr("Cargando columnas...", "Loading columns...")}</div>`
          }</div>`
        : "";
      return `
        <div>
          <div class="table-item ${t.nombre === tablaSeleccionada ? "active" : ""}"
               draggable="true"
               ondragstart="onDragStartTabla(event, '${esc(t.nombre)}')"
               ondragover="onDragOverTabla(event)"
               ondragleave="onDragLeaveTabla(event)"
               ondrop="onDropSobreTabla(event, '${esc(t.nombre)}', '${esc(superId)}')"
               oncontextmenu="abrirMenuContextualTabla(event, '${esc(t.nombre)}')"
               onclick="seleccionarTabla('${esc(t.nombre)}')"
               title="${tr("Clic derecho para más opciones (Generar SQL, Editar, Diagrama...)", "Right-click for more options (Generate SQL, Edit, Diagram...)")}">
            <span class="tree-toggle" onclick="toggleDesplegableTabla(event, '${esc(t.nombre)}')" title="${tr("Mostrar/ocultar columnas", "Show/hide columns")}">${abierta ? "▾" : "▸"}</span>
            <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(t.nombre)}</span>
            ${meterHtml}
            <button class="mini-btn" onclick="asignarTablaASuper(event, '${esc(t.nombre)}')" title="${tr("Agregar o mover a una Super Tabla", "Add or move to a Super Table")}">+</button>
          </div>
          ${subHtml}
        </div>`;
    }

    function tablaCoincideFiltro(nombre) {
      if (!filtroSidebar) return true;
      if (nombre.toLowerCase().includes(filtroSidebar)) return true;
      const cols = columnasPorTabla[nombre] || [];
      return cols.some(c => c.name.toLowerCase().includes(filtroSidebar));
    }

    function renderTablas() {
      if (tablasActuales.length === 0 && superTablas.length === 0) {
        tableList.innerHTML = '<div style="color:#64748b;font-size:0.84rem;padding:6px;">Sin tablas aún.</div>';
        return;
      }

      const maxFilas = Math.max(1, ...Object.values(conteoFilasPorTabla).map(v => Number(v) || 0));
      const nombresExistentes = new Set(tablasActuales.map(t => t.nombre));
      const agrupadas = new Set();
      let html = "";

      // 1. Renderizar Super Tablas (grupos)
      superTablas.forEach(st => {
        const tablasGrupoTodas = (st.tablas || []).filter(n => nombresExistentes.has(n));
        tablasGrupoTodas.forEach(n => agrupadas.add(n));
        const tablasGrupo = tablasGrupoTodas.filter(n => tablaCoincideFiltro(n));
        if (filtroSidebar && tablasGrupo.length === 0 && !st.nombre.toLowerCase().includes(filtroSidebar)) return;
        const abierta = filtroSidebar ? true : st.abierta;
        const itemsHtml = tablasGrupo.length > 0
          ? tablasGrupo.map(n => renderUnaTablaSidebar(tablasActuales.find(t => t.nombre === n), st.id, maxFilas)).join("")
          : '<div style="font-size:0.76rem;color:#64748b;padding:5px 8px;">Vacía · Pulsa + en una tabla para meterla aquí.</div>';
        html += `
          <div class="super-group" style="border-left:3px solid ${st.color};">
            <div class="super-head ${superSeleccionadaId === st.id ? "active" : ""}" onclick="seleccionarSuperTabla('${st.id}')" title="${tr("Clic para ver resumen y estadísticas de", "Click to view summary and stats for")} ${esc(st.nombre)}">
              <span onclick="event.stopPropagation();toggleSuperTabla('${st.id}')" title="${tr("Expandir / contraer", "Expand / collapse")}">${abierta ? "▾" : "▸"}</span>
              <span class="super-dot" style="background:${st.color};"></span>
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(st.nombre)}</span>
              <span style="font-size:0.72rem;color:#94a3b8;">(${tablasGrupo.length})</span>
              <span class="super-actions">
                <button class="mini-btn" onclick="event.stopPropagation();abrirModalNuevaTabla('${st.id}')" title="${tr("Crear nueva subtabla en", "Create new subtable in")} ${esc(st.nombre)}">+</button>
                <button class="mini-btn" onclick="eliminarSuperTabla(event, '${st.id}')" title="${tr("Quitar Super Tabla", "Remove Super Table")}">✕</button>
              </span>
            </div>
            ${abierta ? `<div class="super-body">${itemsHtml}</div>` : ""}
          </div>`;
      });

      // 2. Renderizar tablas sueltas respetando el orden personalizado
      const sueltasMap = new Map(tablasActuales.filter(t => !agrupadas.has(t.nombre) && tablaCoincideFiltro(t.nombre)).map(t => [t.nombre, t]));
      const sueltasOrdenadas = [
        ...ordenTablasSueltas.filter(n => sueltasMap.has(n)).map(n => sueltasMap.get(n)),
        ...[...sueltasMap.values()].filter(t => !ordenTablasSueltas.includes(t.nombre))
      ];
      if (sueltasOrdenadas.length > 0) {
        if (superTablas.length > 0) {
          html += `<div style="font-size:0.72rem;color:#64748b;text-transform:uppercase;margin:8px 0 4px 2px;">${esc(t("sidebar_other"))}</div>`;
        }
        html += sueltasOrdenadas.map(t => renderUnaTablaSidebar(t, "", maxFilas)).join("");
      }

      // 3. Secciones desplegables de Vistas, Triggers e Índices en el árbol izquierdo (estilo DBeaver)
      const fMatch = o => !filtroSidebar || o.name.toLowerCase().includes(filtroSidebar) || (o.tbl_name || "").toLowerCase().includes(filtroSidebar);
      const views = (objetosBdCache.views || []).filter(fMatch);
      const triggers = (objetosBdCache.triggers || []).filter(fMatch);
      const indexes = (objetosBdCache.indexes || []).filter(fMatch);

      const renderGrupoObj = (clave, titulo, lista, tipoSql, onClickFn) => {
        const ab = filtroSidebar ? lista.length > 0 : objetosSidebarAbiertos[clave];
        return `
          <div>
            <div class="tree-obj-head" onclick="toggleObjetoSidebar('${clave}')">
              <span>${ab ? "▾" : "▸"}</span>
              <span style="flex:1;">${titulo}</span>
              <span style="font-size:0.7rem;opacity:0.75;">(${lista.length})</span>
            </div>
            ${ab ? (lista.length > 0
              ? lista.map(o => `<div class="tree-obj-item" onclick="${onClickFn(o)}" title="${esc(o.tbl_name ? o.tbl_name + ' · ' : '')}${esc(o.name)}">
                  <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;">${esc(o.name)}</span>
                  ${o.tbl_name ? `<span style="font-size:0.68rem;color:var(--muted);">${esc(o.tbl_name)}</span>` : ""}
                  <button class="mini-btn" onclick="event.stopPropagation();eliminarObjetoBD('${tipoSql}','${esc(o.name)}')" title="${esc(t("delete_btn"))}">✕</button>
                </div>`).join("")
              : `<div style="font-size:0.74rem;color:var(--muted);padding:3px 20px;">${esc(t("none"))}</div>`
            ) : ""}
          </div>`;
      };

      html += `<div class="tree-obj-section">
        ${renderGrupoObj("views", t("sidebar_views"), views, "VIEW", o => `verDatosVista('${esc(o.name)}')`)}
        ${renderGrupoObj("triggers", t("sidebar_triggers"), triggers, "TRIGGER", o => `verSqlObjeto('trigger','${esc(o.name)}')`)}
        ${renderGrupoObj("indexes", t("sidebar_indexes"), indexes, "INDEX", o => `verSqlObjeto('index','${esc(o.name)}')`)}
      </div>`;

      tableList.innerHTML = html;
    }

    let totalFilasServidor = 0;
    let timerBuscar = null;
    let reqSeqFilas = 0;
    let abortFilas = null;

    function onCambioBusqueda() {
      clearTimeout(timerBuscar);
      paginaActual = 1;
      cargarPaginaDesdeServidor();
    }

    function onCambioBusquedaDebounced() {
      clearTimeout(timerBuscar);
      timerBuscar = setTimeout(() => {
        paginaActual = 1;
        cargarPaginaDesdeServidor();
      }, 220);
    }

    async function cargarPaginaDesdeServidor(skipCount = false) {
      if (!tablaSeleccionada) return;
      if (abortFilas) {
        try { abortFilas.abort(); } catch (_) {}
      }
      abortFilas = new AbortController();
      const miSeq = ++reqSeqFilas;

      const db_path = dbInput.value.trim();
      const buscar_col = document.getElementById("buscar-col").value || "__ALL__";
      const buscar_val = (document.getElementById("buscar-val").value || "").trim();
      const buscar_exacto = !!document.getElementById("buscar-exacto").checked;

      try {
        const res = await fetch("/api/filas", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: abortFilas.signal,
          body: JSON.stringify({
            db_path,
            tabla: tablaSeleccionada,
            pagina: paginaActual,
            por_pagina: filasPorPagina,
            buscar_col,
            buscar_val,
            buscar_exacto,
            orden_col: ordenActual.col || "",
            orden_dir: ordenActual.dir || "",
            skip_count: skipCount
          })
        });
        const data = await res.json();
        if (miSeq !== reqSeqFilas) return; // Descartar respuestas viejas que llegaron tarde
        if (!res.ok || !data.ok) throw new Error(data.message || "Error al consultar filas");
        datosTablaActual = { columnas: data.columnas || [], filas: data.filas || [] };
        if (typeof data.total === "number" && data.total >= 0) {
          totalFilasServidor = data.total;
          if (!buscar_val && conteoFilasPorTabla[tablaSeleccionada] !== data.total) {
            conteoFilasPorTabla[tablaSeleccionada] = data.total;
            renderTablas();
          }
        }
        paginaActual = data.pagina || 1;
        renderTablaExaminar();
      } catch (err) {
        if (err && err.name === "AbortError") return;
        if (miSeq !== reqSeqFilas) return;
        setStatus("Error al leer filas: " + err.message, "err");
      }
    }

    async function seleccionarTabla(nombre) {
      const veniaDeSuper = !!superSeleccionadaId;
      superSeleccionadaId = null;
      tablaSeleccionada = nombre;
      modoExportar = "tabla";
      const stDeTabla = obtenerSuperDeTabla(nombre);
      erScopeActual = stDeTabla ? stDeTabla.id : "__UNGROUPED__";
      tablasExpandidas.add(nombre);
      actualizarPestanasPorContexto();
      renderTablas();
      if (veniaDeSuper) {
        const activa = document.querySelector(".tab.active");
        if (activa && activa.dataset.tab === "super") {
          irAPestana("examinar");
        }
      }
      const tabActivaAhora = document.querySelector(".tab.active");
      if (tabActivaAhora && tabActivaAhora.dataset.tab === "exportar") {
        poblarSelectorExportar();
      }
      const info = tablasActuales.find(t => t.nombre === nombre);
      schemaCode.textContent = info ? info.definicion : "";
      document.getElementById("examinar-titulo").textContent = `Tabla: ${nombre}`;
      document.getElementById("insertar-titulo").textContent = `Rellenar datos en "${nombre}"`;
      document.getElementById("exportar-titulo").textContent = `Exportar Super Tabla`;

      try {
        // 1. Obtener columnas reales con PRAGMA table_info
        columnasTablaActual = await cargarColumnasDeTabla(nombre);
        renderTablas();

        rowidsSeleccionados.clear();
        rowidEditando = null;
        paginaActual = 1;
        ordenActual = { col: null, dir: null };

        // Actualizar selector de columnas de Búsqueda
        const selBuscar = document.getElementById("buscar-col");
        const prevBuscar = selBuscar.value;
        selBuscar.innerHTML = `<option value="__ALL__">${tr("En cualquier columna", "In any column")}</option>` +
          columnasTablaActual.map(c => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join("");
        if ([...selBuscar.options].some(o => o.value === prevBuscar)) selBuscar.value = prevBuscar;

        // 2. Cargar solo la página actual desde el servidor Blood (/api/filas)
        await cargarPaginaDesdeServidor();
        renderFormularioInsertar();
        renderEditarTabla();
        if (document.getElementById("view-diagrama").classList.contains("active")) {
          renderDiagramaER(false);
        }
      } catch (err) {
        setStatus("Error al leer la tabla: " + err.message, "err");
      }
    }

    function aplicarTamanoPagina() {
      const val = parseInt(document.getElementById("limite-filas").value, 10);
      filasPorPagina = isNaN(val) || val < 0 ? 10 : val;
      paginaActual = 1;
      cargarPaginaDesdeServidor();
    }

    function irAPagina(num) {
      paginaActual = num;
      rowidEditando = null;
      cargarPaginaDesdeServidor(true);
    }

    function limpiarBusqueda() {
      document.getElementById("buscar-col").value = "__ALL__";
      document.getElementById("buscar-val").value = "";
      paginaActual = 1;
      cargarPaginaDesdeServidor();
    }

    function agregarReglaFiltro() {
      const primeraCol = columnasTablaActual.length > 0 ? columnasTablaActual[0].name : "__ALL__";
      reglasFiltro.push({ col: primeraCol, op: "contains", val1: "", val2: "" });
      renderReglasFiltro();
    }

    function quitarReglaFiltro(idx) {
      reglasFiltro.splice(idx, 1);
      renderReglasFiltro();
      renderTablaExaminar();
    }

    function limpiarFiltros() {
      reglasFiltro = [];
      renderReglasFiltro();
      renderTablaExaminar();
    }

    function renderReglasFiltro() {
      const box = document.getElementById("filter-rules");
      if (reglasFiltro.length === 0) {
        box.innerHTML = '<div style="font-size:0.82rem;color:#64748b;">Sin filtros activos. Haz clic en <strong>+ Agregar filtro</strong> para filtrar por columna, rango, fecha o valor.</div>';
        return;
      }
      const colOpts = (sel) => `<option value="__ALL__" ${sel === "__ALL__" ? "selected" : ""}>Cualquier columna</option>` +
        columnasTablaActual.map(c => `<option value="${esc(c.name)}" ${sel === c.name ? "selected" : ""}>${esc(c.name)} (${esc(c.type || "TEXT")})</option>`).join("");

      box.innerHTML = reglasFiltro.map((r, i) => `
        <div class="filter-row">
          <select onchange="reglasFiltro[${i}].col=this.value;renderTablaExaminar()">${colOpts(r.col)}</select>
          <select onchange="reglasFiltro[${i}].op=this.value;renderReglasFiltro();renderTablaExaminar()">
            <option value="contains" ${r.op === "contains" ? "selected" : ""}>contiene</option>
            <option value="not_contains" ${r.op === "not_contains" ? "selected" : ""}>no contiene</option>
            <option value="eq" ${r.op === "eq" ? "selected" : ""}>es igual a (=)</option>
            <option value="neq" ${r.op === "neq" ? "selected" : ""}>es distinto de (!=)</option>
            <option value="starts" ${r.op === "starts" ? "selected" : ""}>empieza con</option>
            <option value="ends" ${r.op === "ends" ? "selected" : ""}>termina con</option>
            <option value="gt" ${r.op === "gt" ? "selected" : ""}>mayor que (&gt;)</option>
            <option value="gte" ${r.op === "gte" ? "selected" : ""}>mayor o igual (&gt;=)</option>
            <option value="lt" ${r.op === "lt" ? "selected" : ""}>menor que (&lt;)</option>
            <option value="lte" ${r.op === "lte" ? "selected" : ""}>menor o igual (&lt;=)</option>
            <option value="between" ${r.op === "between" ? "selected" : ""}>entre (rango)</option>
            <option value="is_null" ${r.op === "is_null" ? "selected" : ""}>está vacío (NULL)</option>
            <option value="not_null" ${r.op === "not_null" ? "selected" : ""}>no está vacío</option>
          </select>
          ${(r.op === "is_null" || r.op === "not_null") ? "" : `<input type="text" value="${esc(r.val1)}" placeholder="Valor..." oninput="reglasFiltro[${i}].val1=this.value;renderTablaExaminar()" style="width:170px;">`}
          ${r.op === "between" ? `<input type="text" value="${esc(r.val2)}" placeholder="Hasta..." oninput="reglasFiltro[${i}].val2=this.value;renderTablaExaminar()" style="width:140px;">` : ""}
          <button class="btn-danger" onclick="quitarReglaFiltro(${i})">Quitar</button>
        </div>
      `).join("");
    }

    function alternarOrden(colName) {
      if (ordenActual.col !== colName) {
        ordenActual = { col: colName, dir: "asc" };
      } else if (ordenActual.dir === "asc") {
        ordenActual = { col: colName, dir: "desc" };
      } else {
        ordenActual = { col: null, dir: null };
      }
      paginaActual = 1;
      cargarPaginaDesdeServidor();
    }

    function cumpleFiltroValor(celda, op, val1, val2) {
      const cStr = String(celda ?? "");
      if (op === "is_null") return cStr === "NULL" || cStr.trim() === "";
      if (op === "not_null") return cStr !== "NULL" && cStr.trim() !== "";
      if (val1 === "") return true;

      const cLow = cStr.toLowerCase();
      const v1Low = val1.toLowerCase();
      const cNum = Number(cStr), v1Num = Number(val1), v2Num = Number(val2);
      const ambosNum = !isNaN(cNum) && !isNaN(v1Num) && cStr !== "NULL" && cStr.trim() !== "";

      if (op === "contains") return cLow.includes(v1Low);
      if (op === "not_contains") return !cLow.includes(v1Low);
      if (op === "eq") return ambosNum ? cNum === v1Num : cLow === v1Low;
      if (op === "neq") return ambosNum ? cNum !== v1Num : cLow !== v1Low;
      if (op === "starts") return cLow.startsWith(v1Low);
      if (op === "ends") return cLow.endsWith(v1Low);
      if (op === "gt") return ambosNum ? cNum > v1Num : cStr > val1;
      if (op === "gte") return ambosNum ? cNum >= v1Num : cStr >= val1;
      if (op === "lt") return ambosNum ? cNum < v1Num : cStr < val1;
      if (op === "lte") return ambosNum ? cNum <= v1Num : cStr <= val1;
      if (op === "between") {
        if (val2 === "") return ambosNum ? cNum >= v1Num : cStr >= val1;
        const rangoNum = ambosNum && !isNaN(v2Num);
        return rangoNum ? (cNum >= v1Num && cNum <= v2Num) : (cStr >= val1 && cStr <= val2);
      }
      return true;
    }

    function actualizarBotonSeleccionadas() {
      const btn = document.getElementById("btn-borrar-sel");
      if (!btn) return;
      btn.textContent = `Borrar seleccionadas (${rowidsSeleccionados.size})`;
      btn.style.display = rowidsSeleccionados.size > 0 ? "inline-block" : "none";
    }

    function toggleFilaSel(rowid, checked) {
      if (checked) rowidsSeleccionados.add(String(rowid));
      else rowidsSeleccionados.delete(String(rowid));
      actualizarBotonSeleccionadas();
    }

    function toggleTodasVisibles(checked) {
      filasVisiblesActuales.forEach(f => {
        if (checked) rowidsSeleccionados.add(String(f[0]));
        else rowidsSeleccionados.delete(String(f[0]));
      });
      renderTablaExaminar();
    }

    function renderTablaExaminar() {
      const wrap = document.getElementById("examinar-wrap");
      if (!tablaSeleccionada || datosTablaActual.columnas.length === 0) {
        wrap.innerHTML = '<div class="empty">Selecciona una tabla a la izquierda.</div>';
        return;
      }

      const colsVisibles = datosTablaActual.columnas.slice(1);
      const filasPagina = datosTablaActual.filas || [];
      const totalFiltradas = totalFilasServidor;
      const porPag = filasPorPagina > 0 ? filasPorPagina : Math.max(1, totalFiltradas);
      const totalPaginas = Math.max(1, Math.ceil(totalFiltradas / porPag));
      const inicio = filasPorPagina > 0 ? (paginaActual - 1) * porPag : 0;
      const fin = Math.min(inicio + filasPagina.length, totalFiltradas);

      filasVisiblesActuales = filasPagina;
      actualizarBotonSeleccionadas();

      const infoOrden = ordenActual.col ? ` · ${tr("Orden", "Sort")}: ${ordenActual.col} (${ordenActual.dir === "asc" ? tr("▲ creciente", "▲ asc") : tr("▼ decreciente", "▼ desc")})` : "";
      document.getElementById("examinar-titulo").textContent = `${tr("Tabla", "Table")}: ${tablaSeleccionada}`;
      document.getElementById("examinar-contador").textContent =
        `${totalFiltradas} ${tr("fila(s)", "row(s)")} · ${colsVisibles.length} ${tr("columna(s)", "column(s)")}${infoOrden}`;

      const pagBox = document.getElementById("examinar-paginacion");
      const todasMarcadas = filasPagina.length > 0 && filasPagina.every(f => rowidsSeleccionados.has(String(f[0])));

      const renderTh = c => {
        const esActiva = ordenActual.col === c;
        const cls = esActiva ? (ordenActual.dir === "asc" ? "sortable sort-asc" : "sortable sort-desc") : "sortable";
        const icono = esActiva ? (ordenActual.dir === "asc" ? "▲" : "▼") : "⇅";
        return `<th class="${cls}" onclick="alternarOrden('${esc(c)}')" title="${tr("Clic para ordenar por", "Click to sort by")} ${esc(c)}"><span class="th-inner">${esc(c)} <span class="sort-icon">${icono}</span></span></th>`;
      };

      if (filasPagina.length === 0) {
        wrap.innerHTML = `
          <table><thead><tr><th></th>${colsVisibles.map(renderTh).join("")}<th>${tr("Acción", "Action")}</th></tr></thead></table>
          <div class="empty">${tr("No se encontraron filas con esa búsqueda o filtro.", "No rows matched that search or filter.")}</div>`;
        if (pagBox) pagBox.style.display = "none";
        return;
      }

      wrap.innerHTML = `
        <table>
          <thead>
            <tr>
              <th style="width:36px;"><input type="checkbox" ${todasMarcadas ? "checked" : ""} onchange="toggleTodasVisibles(this.checked)" title="${tr("Seleccionar todas en esta página", "Select all on this page")}"></th>
              ${colsVisibles.map(renderTh).join("")}
              <th style="width:130px;">${tr("Acciones", "Actions")}</th>
            </tr>
          </thead>
          <tbody>
            ${filasPagina.map(fila => {
              const rowid = String(fila[0]);
              const celdas = fila.slice(1);
              const marcada = rowidsSeleccionados.has(rowid);
              const enEdicion = rowidEditando === rowid;

              if (enEdicion) {
                return `<tr>
                  <td><input type="checkbox" ${marcada ? "checked" : ""} onchange="toggleFilaSel('${rowid}', this.checked)"></td>
                  ${celdas.map((v, ci) => {
                    const colName = colsVisibles[ci];
                    const meta = columnasTablaActual.find(c => c.name === colName);
                    const esPkAuto = meta && meta.pk && (meta.type || "").toUpperCase().includes("INT");
                    if (esPkAuto) return `<td style="color:#94a3b8;" title="Llave primaria (no editable)">${esc(v)}</td>`;
                    const esNullIni = v === "NULL";
                    const valLimpio = esNullIni ? "" : v;
                    return `<td>
                      <div class="inline-edit-cell">
                        <input id="edit-cell-${ci}" class="inline-edit-input" type="text" value="${esc(valLimpio)}" ${esNullIni ? "disabled" : ""} onkeydown="if(event.key==='Enter')guardarEdicionFila('${rowid}');if(event.key==='Escape')cancelarEdicionFila();">
                        <label class="null-chk-mini" title="Guardar valor NULL explícito">
                          <input id="edit-null-${ci}" type="checkbox" ${esNullIni ? "checked" : ""} onchange="const inp=document.getElementById('edit-cell-${ci}');inp.disabled=this.checked;if(this.checked)inp.value='';">NULL
                        </label>
                      </div>
                    </td>`;
                  }).join("")}
                  <td>
                    <span class="row-actions">
                      <button class="btn-ok" style="padding:4px 9px;font-size:0.78rem;" onclick="guardarEdicionFila('${rowid}')" title="Guardar cambios">✓</button>
                      <button class="btn-ghost" style="padding:4px 8px;font-size:0.78rem;" onclick="cancelarEdicionFila()" title="Cancelar">✕</button>
                    </span>
                  </td>
                </tr>`;
              }

              return `<tr>
                <td><input type="checkbox" ${marcada ? "checked" : ""} onchange="toggleFilaSel('${rowid}', this.checked)"></td>
                ${celdas.map((v, ci) => {
                  if (v === "NULL") return `<td class="null-val" ondblclick="iniciarEdicionFila('${rowid}', ${ci})" title="${tr("Doble clic para editar", "Double-click to edit")}">NULL</td>`;
                  if (typeof v === "string" && v.startsWith("<BLOB ") && v.endsWith(" bytes>")) {
                    const colName = colsVisibles[ci];
                    return `<td><button class="btn-ghost" style="padding:3px 9px;font-size:0.78rem;" onclick="verArchivoBlob('${esc(colName)}', ${rowid})">📎 ${tr("Ver / Descargar", "View / Download")} ${esc(v.replace("<BLOB ", "(").replace(">", ")"))}</button></td>`;
                  }
                  return `<td ondblclick="iniciarEdicionFila('${rowid}', ${ci})" title="${tr("Doble clic para editar", "Double-click to edit")}">${esc(v)}</td>`;
                }).join("")}
                <td>
                  <span class="row-actions">
                    <button class="btn-edit" onclick="iniciarEdicionFila('${rowid}')" title="${tr("Editar esta fila", "Edit this row")}">✏️</button>
                    <button class="mini-btn" onclick="duplicarFilaPorRowid('${rowid}')" title="${tr("Duplicar esta fila", "Duplicate this row")}">⧉</button>
                    <button class="mini-btn" onclick="abrirModalCopiarFila('${rowid}')" title="${tr("Copiar como SQL o JSON", "Copy as SQL or JSON")}">📋</button>
                    <button class="btn-danger" onclick="borrarFilaPorRowid(${rowid})">${tr("Borrar", "Delete")}</button>
                  </span>
                </td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>`;

      // Renderizar barra de paginación
      if (pagBox) {
        if (filasPorPagina > 0 && totalPaginas > 1) {
          pagBox.style.display = "flex";
          const ventana = [];
          const desde = Math.max(1, paginaActual - 2);
          const hasta = Math.min(totalPaginas, paginaActual + 2);
          if (desde > 1) {
            ventana.push(1);
            if (desde > 2) ventana.push("...");
          }
          for (let p = desde; p <= hasta; p++) ventana.push(p);
          if (hasta < totalPaginas) {
            if (hasta < totalPaginas - 1) ventana.push("...");
            ventana.push(totalPaginas);
          }

          pagBox.innerHTML = `
            <span>${tr("Mostrando", "Showing")} <strong>${inicio + 1}–${fin}</strong> ${tr("de", "of")} <strong>${totalFiltradas}</strong> ${tr("fila(s) · Página", "row(s) · Page")} ${paginaActual} ${tr("de", "of")} ${totalPaginas}</span>
            <div class="page-btns">
              <button class="page-btn" ${paginaActual === 1 ? "disabled" : ""} onclick="irAPagina(1)">«</button>
              <button class="page-btn" ${paginaActual === 1 ? "disabled" : ""} onclick="irAPagina(${paginaActual - 1})">${tr("‹ Anterior", "‹ Prev")}</button>
              ${ventana.map(p => p === "..."
                ? `<span style="padding:0 4px;">…</span>`
                : `<button class="page-btn ${p === paginaActual ? "active" : ""}" onclick="irAPagina(${p})">${p}</button>`
              ).join("")}
              <button class="page-btn" ${paginaActual === totalPaginas ? "disabled" : ""} onclick="irAPagina(${paginaActual + 1})">${tr("Siguiente ›", "Next ›")}</button>
              <button class="page-btn" ${paginaActual === totalPaginas ? "disabled" : ""} onclick="irAPagina(${totalPaginas})">»</button>
            </div>`;
        } else {
          pagBox.style.display = "flex";
          pagBox.innerHTML = `<span>${tr("Mostrando todas las", "Showing all")} <strong>${totalFiltradas}</strong> ${tr("fila(s) en 1 página.", "row(s) on 1 page.")}</span>`;
        }
      }
    }

    function iniciarEdicionFila(rowid, focoColIdx = null) {
      rowidEditando = String(rowid);
      renderTablaExaminar();
      const target = focoColIdx !== null ? document.getElementById(`edit-cell-${focoColIdx}`) : document.querySelector(".inline-edit-input");
      if (target && !target.disabled) {
        target.focus();
        target.select();
      }
    }

    function cancelarEdicionFila() {
      rowidEditando = null;
      renderTablaExaminar();
    }

    async function guardarEdicionFila(rowid) {
      if (!tablaSeleccionada) return;
      const colsVisibles = datosTablaActual.columnas.slice(1);
      const campos = [];
      colsVisibles.forEach((colName, ci) => {
        const input = document.getElementById(`edit-cell-${ci}`);
        if (!input) return; // Omite la llave primaria autoincremental
        const nullChk = document.getElementById(`edit-null-${ci}`);
        const esNull = !!(nullChk && nullChk.checked);
        const meta = columnasTablaActual.find(c => c.name === colName);
        const tipo = (meta && meta.type ? meta.type : "NULL").toUpperCase();
        campos.push({
          columna: colName,
          tipo,
          valor: esNull ? "" : input.value,
          es_null: esNull,
          vacio_es_texto: !esNull && tipo.includes("TEXT")
        });
      });
      if (campos.length === 0) {
        cancelarEdicionFila();
        return;
      }
      const pkCol = columnasTablaActual.find(c => c.pk && (c.type || "").toUpperCase().includes("INT"));
      try {
        const res = await fetch("/api/fila/actualizar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            db_path: dbInput.value.trim(),
            tabla: tablaSeleccionada,
            rowid: Number(rowid),
            pk_col: pkCol ? pkCol.name : "",
            campos
          })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.message || "Error al actualizar");
        rowidEditando = null;
        setStatus(`Fila actualizada correctamente en "${tablaSeleccionada}".`, "ok");
        await cargarPaginaDesdeServidor();
      } catch (err) {
        setStatus("Error al guardar cambios: " + err.message, "err");
      }
    }

    async function borrarRowidsEnLotes(rowids) {
      const nums = rowids.map(r => Number(r)).filter(n => !isNaN(n));
      const res = await fetch("/api/fila/borrar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          db_path: dbInput.value.trim(),
          tabla: tablaSeleccionada,
          rowids: nums
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.message || "Error al eliminar filas");
    }

    async function borrarSeleccionadas() {
      if (!tablaSeleccionada || rowidsSeleccionados.size === 0) {
        setStatus("Marca primero al menos una casilla para borrar.", "err");
        return;
      }
      const ids = Array.from(rowidsSeleccionados);
      const ok = await confirmarModal({
        titulo: tr("Borrar filas seleccionadas", "Delete selected rows"),
        mensaje: tr(`¿Eliminar las ${ids.length} fila(s) seleccionada(s) de "${tablaSeleccionada}"?`, `Delete the ${ids.length} selected row(s) from "${tablaSeleccionada}"?`),
        textoConfirmar: tr("Eliminar filas", "Delete rows")
      });
      if (!ok) return;
      try {
        setStatus(`Eliminando ${ids.length} fila(s)...`, "");
        await borrarRowidsEnLotes(ids);
        rowidsSeleccionados.clear();
        setStatus(`Se eliminaron ${ids.length} fila(s) correctamente.`, "ok");
        await seleccionarTabla(tablaSeleccionada);
      } catch (err) {
        setStatus("Error al borrar seleccionadas: " + err.message, "err");
      }
    }

    async function borrarFiltradas() {
      if (!tablaSeleccionada) return;
      const val1 = document.getElementById("filtro-val").value.trim();
      if (!val1) {
        setStatus("Escribe un filtro primero antes de usar 'Borrar filas filtradas'.", "err");
        return;
      }
      const ids = filasVisiblesActuales.map(f => f[0]);
      if (ids.length === 0) {
        setStatus("No hay filas visibles que coincidan con ese filtro.", "err");
        return;
      }
      const ok = await confirmarModal({
        titulo: tr("Borrar filas filtradas", "Delete filtered rows"),
        mensaje: tr(`¿Eliminar las ${ids.length} fila(s) que coinciden con el filtro actual en "${tablaSeleccionada}"?`, `Delete the ${ids.length} row(s) matching the current filter in "${tablaSeleccionada}"?`),
        textoConfirmar: tr("Eliminar filas", "Delete rows")
      });
      if (!ok) return;
      try {
        setStatus(`Eliminando ${ids.length} fila(s) filtradas...`, "");
        await borrarRowidsEnLotes(ids);
        setStatus(`Se eliminaron ${ids.length} fila(s) filtradas.`, "ok");
        await seleccionarTabla(tablaSeleccionada);
      } catch (err) {
        setStatus("Error al borrar filtradas: " + err.message, "err");
      }
    }

    async function borrarPorCreacion() {
      if (!tablaSeleccionada) return;
      const orden = document.getElementById("borrado-orden").value; // ASC = más antiguas, DESC = más recientes
      const n = parseInt(document.getElementById("borrado-cantidad").value, 10);
      if (!n || n < 1) {
        setStatus("Indica una cantidad válida (mayor a 0).", "err");
        return;
      }
      const etiqueta = orden === "ASC" ? tr("más antiguas", "oldest") : tr("más recientes", "newest");
      const ok = await confirmarModal({
        titulo: tr("Borrado rápido por creación", "Fast delete by creation"),
        mensaje: tr(`¿Borrar las ${n} fila(s) ${etiqueta} de "${tablaSeleccionada}"?`, `Delete the ${n} ${etiqueta} row(s) from "${tablaSeleccionada}"?`),
        textoConfirmar: tr("Borrar filas", "Delete rows")
      });
      if (!ok) return;
      try {
        setStatus(`Eliminando las ${n} fila(s) ${etiqueta}...`, "");
        const res = await apiQuery(
          `DELETE FROM "${tablaSeleccionada}" WHERE rowid IN (SELECT rowid FROM "${tablaSeleccionada}" ORDER BY rowid ${orden} LIMIT ${n})`,
          "exec"
        );
        setStatus(res.mensaje, "ok");
        await seleccionarTabla(tablaSeleccionada);
      } catch (err) {
        setStatus("Error en borrado rápido: " + err.message, "err");
      }
    }

    async function vaciarTablaActual() {
      if (!tablaSeleccionada) return;
      const ok = await confirmarModal({
        titulo: tr(`Vaciar tabla "${tablaSeleccionada}"`, `Truncate table "${tablaSeleccionada}"`),
        mensaje: tr(`¿Vaciar TODAS las filas de "${tablaSeleccionada}" y reiniciar el contador de ID a 1?`, `Delete ALL rows from "${tablaSeleccionada}" and reset its auto-increment ID counter to 1?`),
        textoConfirmar: tr("Vaciar tabla", "Truncate table")
      });
      if (!ok) return;
      try {
        const res = await apiQuery(`DELETE FROM "${tablaSeleccionada}"`, "exec");
        try {
          await apiQuery(`DELETE FROM sqlite_sequence WHERE name = '${tablaSeleccionada.replace(/'/g, "''")}'`, "exec");
        } catch (_) {}
        setStatus(`Tabla "${tablaSeleccionada}" vaciada y contador de ID reiniciado a 1. ${res.mensaje}`, "ok");
        await seleccionarTabla(tablaSeleccionada);
      } catch (err) {
        setStatus("Error al vaciar tabla: " + err.message, "err");
      }
    }

    async function borrarFilaPorRowid(rowid) {
      if (!tablaSeleccionada) return;
      try {
        await borrarRowidsEnLotes([rowid]);
        setStatus("Fila eliminada correctamente.", "ok");
        await cargarPaginaDesdeServidor();
      } catch (err) {
        setStatus("Error al borrar fila: " + err.message, "err");
      }
    }

    async function eliminarTablaActual() {
      if (!tablaSeleccionada) return;
      const ok = await confirmarModal({
        titulo: tr(`Eliminar tabla "${tablaSeleccionada}"`, `Drop table "${tablaSeleccionada}"`),
        mensaje: tr(`¿Seguro que quieres eliminar por completo la tabla "${tablaSeleccionada}" y todos sus datos?`, `Are you sure you want to permanently drop table "${tablaSeleccionada}" and all its data?`),
        textoConfirmar: tr("Eliminar tabla", "Drop table")
      });
      if (!ok) return;
      try {
        await apiQuery(`DROP TABLE "${tablaSeleccionada}"`, "script");
        setStatus(`Tabla "${tablaSeleccionada}" eliminada.`, "ok");
        tablaSeleccionada = null;
        await cargarTablas();
      } catch (err) {
        setStatus("Error al eliminar tabla: " + err.message, "err");
      }
    }

    function bytesAHex(uint8) {
      let hex = "";
      for (let i = 0; i < uint8.length; i++) {
        hex += uint8[i].toString(16).padStart(2, "0");
      }
      return hex;
    }

    function detectarTipoArchivoBytes(u8) {
      if (u8.length >= 4 && u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4E && u8[3] === 0x47) return { mime: "image/png", ext: "png", img: true };
      if (u8.length >= 3 && u8[0] === 0xFF && u8[1] === 0xD8 && u8[2] === 0xFF) return { mime: "image/jpeg", ext: "jpg", img: true };
      if (u8.length >= 4 && u8[0] === 0x47 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x38) return { mime: "image/gif", ext: "gif", img: true };
      if (u8.length >= 12 && u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46 && u8[8] === 0x57 && u8[9] === 0x45) return { mime: "image/webp", ext: "webp", img: true };
      if (u8.length >= 4 && u8[0] === 0x25 && u8[1] === 0x50 && u8[2] === 0x44 && u8[3] === 0x46) return { mime: "application/pdf", ext: "pdf", pdf: true };
      return { mime: "application/octet-stream", ext: "bin" };
    }

    let blobPreviewUrlActual = null;
    async function verArchivoBlob(columna, rowid) {
      if (!tablaSeleccionada) return;
      setStatus(`Cargando archivo de ${tablaSeleccionada}.${columna} (fila #${rowid})...`, "");
      try {
        const res = await fetch("/api/blob", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            db_path: dbInput.value.trim(),
            tabla: tablaSeleccionada,
            columna,
            rowid: Number(rowid)
          })
        });
        if (!res.ok) throw new Error("No se pudo leer el archivo BLOB");
        const buf = await res.arrayBuffer();
        const u8 = new Uint8Array(buf);
        const info = detectarTipoArchivoBytes(u8);
        const blob = new Blob([u8], { type: info.mime });
        if (blobPreviewUrlActual) URL.revokeObjectURL(blobPreviewUrlActual);
        blobPreviewUrlActual = URL.createObjectURL(blob);
        const nombreDescarga = `${tablaSeleccionada}_${columna}_${rowid}.${info.ext}`;
        const kb = (u8.length / 1024).toFixed(1);

        let previewHtml = `<div style="padding:18px;text-align:center;color:var(--muted);">Archivo binario (${kb} KB · .${info.ext}). Pulsa <strong>Descargar</strong> para abrirlo.</div>`;
        if (info.img) {
          previewHtml = `<div style="text-align:center;"><img src="${blobPreviewUrlActual}" style="max-width:100%;max-height:55vh;border-radius:6px;border:1px solid var(--border);"></div>`;
        } else if (info.pdf) {
          previewHtml = `<iframe src="${blobPreviewUrlActual}" style="width:100%;height:55vh;border:1px solid var(--border);border-radius:6px;"></iframe>`;
        }

        abrirModal({
          titulo: `Archivo adjunto · ${columna} (${kb} KB)`,
          wide: !!(info.img || info.pdf),
          bodyHtml: previewHtml,
          footHtml: `
            <button class="btn-ghost" onclick="cerrarModal()">Cerrar</button>
            <a href="${blobPreviewUrlActual}" download="${esc(nombreDescarga)}" style="text-decoration:none;"><button class="btn-ok" type="button">Descargar ${esc(nombreDescarga)}</button></a>`
        });
        setStatus(`Archivo cargado (${kb} KB).`, "ok");
      } catch (err) {
        setStatus("Error al abrir archivo: " + err.message, "err");
      }
    }

    /* ========= FORMULARIO VISUAL DE INSERTAR ========= */
    function renderFormularioInsertar() {
      const cont = document.getElementById("insertar-contenedor");
      const tit = document.getElementById("insertar-titulo");
      if (!tablaSeleccionada || columnasTablaActual.length === 0) {
        if (tit) tit.textContent = tr("Rellenar o eliminar datos en la tabla", "Insert or delete rows");
        cont.innerHTML = `<div class="empty">${tr("Primero selecciona o crea una tabla.", "Select or create a table first.")}</div>`;
        return;
      }
      if (tit) tit.textContent = `${tr("Rellenar datos en", "Insert data into")} "${tablaSeleccionada}"`;

      const fksTabla = fksPorTabla[tablaSeleccionada] || [];
      cont.innerHTML = `
        <form id="form-insertar" onsubmit="guardarFilaDesdeUI(event)">
          <div class="form-grid">
            ${columnasTablaActual.map((col, idx) => {
              const esAutoId = col.pk && (col.type || "").toUpperCase().includes("INT");
              const esBlob = (col.type || "").toUpperCase().includes("BLOB");
              const fkInfo = fksTabla.find(f => f.from.toLowerCase() === col.name.toLowerCase());
              const req = col.notnull && !esAutoId ? "required" : "";
              if (esBlob) {
                return `
                  <div class="field">
                    <label for="campo-${idx}">
                      ${esc(col.name)}
                      <span>BLOB · ${tr("Archivo adjunto", "File attachment")}${col.notnull ? ` · ${tr("Obligatorio", "Required")}` : ""}</span>
                    </label>
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                      <input id="campo-${idx}" type="file" data-blob="1" ${req} style="display:none;" onchange="const s=document.getElementById('blob-fname-${idx}');if(s)s.textContent=(this.files&&this.files[0])?this.files[0].name:tr('Ningún archivo seleccionado','No file selected');">
                      <button type="button" class="btn-ghost" onclick="document.getElementById('campo-${idx}').click()">${tr("Elegir archivo", "Choose file")}</button>
                      <span id="blob-fname-${idx}" style="font-size:0.8rem;color:var(--muted);">${tr("Ningún archivo seleccionado", "No file selected")}</span>
                    </div>
                  </div>`;
              }
              if (fkInfo) {
                const mostrarChkNullFk = !col.notnull;
                return `
                  <div class="field">
                    <label for="campo-${idx}">
                      ${esc(col.name)}
                      <span style="display:inline-flex;align-items:center;gap:8px;">
                        <span style="color:#86efac;">FK → ${esc(fkInfo.toTable)}.${esc(fkInfo.toCol)}${col.notnull ? ` · ${tr("Obligatorio", "Required")}` : ""}</span>
                        ${mostrarChkNullFk ? `<label class="null-chk-mini"><input id="campo-null-${idx}" type="checkbox" onchange="const el=document.getElementById('campo-${idx}');el.disabled=this.checked;if(this.checked){el.value='';cerrarFkDropdown(${idx});}">NULL</label>` : ""}
                      </span>
                    </label>
                    <div class="fk-combo">
                      <input id="campo-${idx}" type="text" autocomplete="off"
                             data-fk-table="${esc(fkInfo.toTable)}"
                             data-fk-col="${esc(fkInfo.toCol)}"
                             placeholder="${tr(`Escribe ID o busca en ${fkInfo.toTable}...`, `Type ID or search in ${fkInfo.toTable}...`)}"
                             onfocus="buscarOpcionesFk(${idx}, this.value)"
                             oninput="buscarOpcionesFkDebounced(${idx}, this.value)"
                             onblur="setTimeout(() => cerrarFkDropdown(${idx}), 160)"
                             ${req}>
                      <div id="fk-dd-${idx}" class="fk-dropdown"></div>
                    </div>
                    <div id="fk-hint-${idx}" class="fk-hint"></div>
                  </div>`;
              }
              const placeholder = esAutoId ? tr("Automático (déjalo vacío)", "Automatic (leave empty)") : `${tr("Escribe", "Enter")} ${col.name}...`;
              const esTipoNull = !col.type || col.type.toUpperCase() === "NULL";
              const mostrarChkNull = !esAutoId && !col.notnull;
              return `
                <div class="field">
                  <label for="campo-${idx}">
                    ${esc(col.name)}
                    <span style="display:inline-flex;align-items:center;gap:8px;">
                      <span>${esc(col.type || "NULL")}${col.pk ? " · PK" : ""}${col.notnull && !esAutoId ? ` · ${tr("Obligatorio", "Required")}` : ""}</span>
                      ${mostrarChkNull ? `<label class="null-chk-mini"><input id="campo-null-${idx}" type="checkbox" ${esTipoNull ? "checked" : ""} onchange="const el=document.getElementById('campo-${idx}');el.disabled=this.checked;if(this.checked)el.value='';">NULL</label>` : ""}
                    </span>
                  </label>
                  <input id="campo-${idx}" type="text" placeholder="${esc(placeholder)}" ${esTipoNull ? "disabled" : ""} ${req}>
                </div>
              `;
            }).join("")}
          </div>
          <div style="margin-top:16px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
            <button type="submit" class="btn-ok">${tr("Guardar fila en", "Save row in")} "${esc(tablaSeleccionada)}"</button>
            <button type="button" class="btn-ghost" onclick="irAPestana('examinar')">${tr("Ver tabla", "View table")}</button>
          </div>
        </form>
        <div style="margin-top:20px;padding-top:16px;border-top:1px solid var(--border);">
          <h2 style="margin:0 0 8px 0;font-size:0.98rem;">${tr("Importar datos desde CSV", "Import data from CSV")}</h2>
          <p style="margin:0 0 10px 0;font-size:0.84rem;color:var(--muted);">
            ${tr("Carga filas masivamente a", "Bulk-load rows into")} <strong>${esc(tablaSeleccionada)}</strong> ${tr("desde un archivo .csv (exportado de Excel, Google Sheets u otra BD).", "from a .csv file (exported from Excel, Google Sheets, or another DB).")}
          </p>
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
            <input id="csv-file-input" type="file" accept=".csv,.txt" style="display:none;" onchange="const s=document.getElementById('csv-file-name');if(s)s.textContent=(this.files&&this.files[0])?this.files[0].name:tr('Ningún archivo seleccionado','No file selected');">
            <button type="button" class="btn-ghost" onclick="document.getElementById('csv-file-input').click()">${tr("Elegir archivo", "Choose file")}</button>
            <span id="csv-file-name" style="font-size:0.82rem;color:var(--muted);max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${tr("Ningún archivo seleccionado", "No file selected")}</span>
            <select id="csv-sep" style="width:150px;">
              <option value="auto">${tr("Separador: Auto", "Delimiter: Auto")}</option>
              <option value=",">${tr("Coma (,)", "Comma (,)")}</option>
              <option value=";">${tr("Punto y coma (;)", "Semicolon (;)")}</option>
            </select>
            <label class="chk"><input id="csv-tiene-header" type="checkbox" checked> ${tr("1ra fila son encabezados", "1st row is headers")}</label>
            <button type="button" class="btn-ok" onclick="importarCsvATablaActual()">${tr("Importar CSV", "Import CSV")}</button>
          </div>
        </div>

        <div style="margin-top:20px;padding-top:16px;border-top:1px solid var(--border);">
          <h2 style="margin:0 0 8px 0;font-size:0.98rem;">${tr("Rellenado automático de prueba", "Automatic test data generator")}</h2>
          <p style="margin:0 0 10px 0;font-size:0.84rem;color:var(--muted);">
            ${tr("Genera filas con datos realistas según el nombre y tipo de cada columna (nombres, precios, correos, fechas, textos o números).", "Generates realistic rows based on each column's name and type (names, prices, emails, dates, text, or numbers).")}
          </p>
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
            <label style="font-size:0.85rem;color:#cbd5e1;">${tr("Cantidad de filas (sin límite):", "Number of rows (unlimited):")}</label>
            <input id="auto-cantidad" type="number" min="1" value="50" style="width:120px;">
            <button type="button" onclick="rellenarAutomatico()">${tr("Generar filas automáticamente", "Generate rows automatically")}</button>
          </div>
        </div>

        <div style="margin-top:20px;padding-top:16px;border-top:1px solid var(--border);">
          <h2 style="margin:0 0 8px 0;font-size:0.98rem;color:#fca5a5;">${tr("Borrado rápido y masivo", "Fast & bulk delete")}</h2>
          <p style="margin:0 0 12px 0;font-size:0.84rem;color:var(--muted);">
            ${tr("Elimina grandes cantidades de filas por orden de creación, por condición en una columna, o vacía/elimina la tabla completa.", "Delete large amounts of rows by creation order, by column condition, or empty/drop the entire table.")}
          </p>

          <div class="bulk-box">
            <div class="filter-row">
              <span class="pill-label">${tr("Por creación:", "By creation:")}</span>
              <select id="borrado-orden">
                <option value="ASC">${tr("Más antiguas primero", "Oldest first")}</option>
                <option value="DESC">${tr("Más recientes primero", "Newest first")}</option>
              </select>
              <input id="borrado-cantidad" type="number" min="1" value="10" style="width:95px;">
              <button type="button" class="btn-danger" onclick="borrarPorCreacion()">${tr("Borrar esas N filas", "Delete those N rows")}</button>
            </div>

            <div class="bulk-divider">
              <span class="pill-label">${tr("Por condición:", "By condition:")}</span>
              <select id="borrado-col">
                ${columnasTablaActual.map(c => `<option value="${esc(c.name)}">${esc(c.name)} (${esc(c.type || "NULL")})</option>`).join("")}
              </select>
              <select id="borrado-op">
                <option value="=">${tr("es igual a (=)", "equals (=)")}</option>
                <option value="!=">${tr("es distinto de (!=)", "not equals (!=)")}</option>
                <option value="<">${tr("menor / antes de (<)", "less / before (<)")}</option>
                <option value=">">${tr("mayor / después de (>)", "greater / after (>)")}</option>
                <option value="LIKE">${tr("contiene", "contains")}</option>
              </select>
              <input id="borrado-val" type="text" placeholder="${tr("Valor o fecha (ej. 2026-12-28)", "Value or date (e.g. 2026-12-28)")}" style="width:210px;">
              <button type="button" class="btn-danger" onclick="borrarPorCondicionSql()">${tr("Eliminar coincidencias", "Delete matches")}</button>
            </div>

            <div class="bulk-divider">
              <span class="pill-label">${tr("Tabla completa:", "Full table:")}</span>
              <button type="button" class="btn-danger" onclick="vaciarTablaActual()">${tr("Vaciar todas las filas", "Truncate all rows")}</button>
              <button type="button" class="btn-danger" onclick="eliminarTablaActual()">${tr("Eliminar tabla completa", "Drop table")}</button>
            </div>
          </div>
        </div>`;
    }

    const fkTimers = {};

    function cerrarFkDropdown(idx) {
      const dd = document.getElementById(`fk-dd-${idx}`);
      if (dd) dd.classList.remove("open");
    }

    function seleccionarOpcionFk(idx, valor, desc) {
      const inp = document.getElementById(`campo-${idx}`);
      const hint = document.getElementById(`fk-hint-${idx}`);
      if (inp) inp.value = valor;
      if (hint) hint.textContent = desc ? `✓ ${desc}` : "";
      cerrarFkDropdown(idx);
    }

    function buscarOpcionesFkDebounced(idx, texto) {
      const hint = document.getElementById(`fk-hint-${idx}`);
      if (hint) hint.textContent = "";
      clearTimeout(fkTimers[idx]);
      fkTimers[idx] = setTimeout(() => buscarOpcionesFk(idx, texto), 150);
    }

    async function buscarOpcionesFk(idx, texto) {
      const inp = document.getElementById(`campo-${idx}`);
      const dd = document.getElementById(`fk-dd-${idx}`);
      if (!inp || !dd || inp.disabled) return;
      const refTable = inp.getAttribute("data-fk-table");
      const refCol = inp.getAttribute("data-fk-col");
      if (!refTable || !refCol) return;

      try {
        const res = await fetch("/api/filas", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            db_path: dbInput.value.trim(),
            tabla: refTable,
            pagina: 1,
            por_pagina: 25,
            buscar_col: "__ALL__",
            buscar_val: (texto || "").trim(),
            buscar_exacto: false,
            orden_col: refCol,
            orden_dir: "asc",
            skip_count: true
          })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) return;

        // data.columnas[0] es _rowid_; el resto son las columnas reales
        const cols = (data.columnas || []).slice(1);
        const filas = (data.filas || []).map(f => f.slice(1));
        const idxKey = cols.findIndex(c => c.toLowerCase() === refCol.toLowerCase());

        if (idxKey < 0 || filas.length === 0) {
          dd.innerHTML = `<div class="fk-option" style="color:var(--muted);cursor:default;">${tr("Sin coincidencias en", "No matches in")} "${esc(refTable)}"</div>`;
          dd.classList.add("open");
          return;
        }

        const descIdxs = cols.map((_, i) => i).filter(i => i !== idxKey).slice(0, 2);
        dd.innerHTML = filas.map(f => {
          const valId = String(f[idxKey]);
          const desc = descIdxs
            .map(i => f[i])
            .filter(v => v !== undefined && v !== "NULL" && !String(v).startsWith("<BLOB "))
            .join(" · ");
          const vSafe = esc(valId).replace(/'/g, "\\'");
          const dSafe = esc(desc).replace(/'/g, "\\'");
          return `<div class="fk-option" onmousedown="event.preventDefault();seleccionarOpcionFk(${idx}, '${vSafe}', '${dSafe}')">
            <span class="fk-opt-id">${esc(valId)}</span>
            <span class="fk-opt-desc">${esc(desc || refTable)}</span>
          </div>`;
        }).join("");
        dd.classList.add("open");
      } catch (_) {}
    }

    async function borrarPorCondicionSql() {
      if (!tablaSeleccionada) return;
      const col = document.getElementById("borrado-col").value;
      const op = document.getElementById("borrado-op").value;
      const val = document.getElementById("borrado-val").value.trim();
      if (!val) {
        setStatus("Escribe un valor para eliminar coincidencias.", "err");
        return;
      }
      const colMeta = columnasTablaActual.find(c => c.name === col);
      const sqlCond = op === "LIKE"
        ? `"${col}" LIKE '%${val.replace(/'/g, "''")}%'`
        : `"${col}" ${op} ${escSqlValor(val, colMeta ? colMeta.type : "TEXT")}`;
      const ok = await confirmarModal({
        titulo: tr("Eliminar por condición", "Delete by condition"),
        mensaje: tr(`¿Eliminar todas las filas de "${tablaSeleccionada}" donde ${sqlCond}?`, `Delete all rows from "${tablaSeleccionada}" where ${sqlCond}?`),
        textoConfirmar: tr("Eliminar coincidencias", "Delete matches")
      });
      if (!ok) return;
      try {
        const res = await apiQuery(`DELETE FROM "${tablaSeleccionada}" WHERE ${sqlCond}`, "exec");
        setStatus(res.mensaje, "ok");
        await seleccionarTabla(tablaSeleccionada);
      } catch (err) {
        setStatus("Error al eliminar por condición: " + err.message, "err");
      }
    }

    function generarValorFalso(col, indice) {
      const n = (col.name || "").toLowerCase();
      const t = (col.type || "").toUpperCase();
      if (!t || t === "NULL") return null;
      const nombres = ["Ana López", "Carlos Pérez", "Sofía Gómez", "Mateo Ruiz", "Lucía Torres", "Diego Morales", "Valentina Cruz", "Javier Díaz", "Camila Ortiz", "Andrés Vega"];
      const productos = ["Teclado mecánico", "Mouse inalámbrico", "Monitor 27\"", "Auriculares Studio", "Cable USB-C", "Soporte portátil", "Lámpara LED", "Micrófono USB", "Webcam HD", "Alfombrilla XL"];
      const categorias = ["General", "Trabajo", "Estudio", "Personal", "Urgente"];
      const ciudades = ["Madrid", "Bogotá", "Ciudad de México", "Buenos Aires", "Lima", "Santiago", "Quito", "Montevideo"];
      const estados = ["Activo", "Pendiente", "Completado", "En progreso"];
      const pick = arr => arr[(indice + Math.floor(Math.random() * arr.length)) % arr.length];

      if (t.includes("INT")) {
        if (n.includes("edad")) return 18 + Math.floor(Math.random() * 48);
        if (n.includes("cant") || n.includes("stock")) return 1 + Math.floor(Math.random() * 50);
        if (n.includes("anio") || n.includes("año") || n.includes("year")) return 2020 + Math.floor(Math.random() * 7);
        return 10 + Math.floor(Math.random() * 990);
      }
      if (t.includes("REAL") || t.includes("FLOAT") || t.includes("NUM")) {
        return Number((5 + Math.random() * 245).toFixed(2));
      }
      if (n.includes("email") || n.includes("correo") || n.includes("mail")) {
        return `usuario${indice + 1}@correo.com`;
      }
      if (n.includes("tel") || n.includes("cel") || n.includes("phone")) {
        return `+52 55 ${1000 + Math.floor(Math.random() * 8999)} ${1000 + Math.floor(Math.random() * 8999)}`;
      }
      if (n.includes("cedula") || n.includes("dni") || n.includes("doc") || n.includes("ident")) {
        const base = (Date.now() % 10000000) + 10000000 + (indice * 137);
        return t.includes("INT") ? base : `V-${base}`;
      }
      if (n.includes("apellido")) {
        const apellidos = ["López", "Pérez", "Gómez", "Ruiz", "Torres", "Morales", "Cruz", "Díaz", "Ortiz", "Vega", "Ramírez", "Herrera"];
        return pick(apellidos);
      }
      if (n.includes("nombre") || n.includes("cliente") || n.includes("usuario") || n.includes("autor")) {
        return pick(nombres);
      }
      if (n.includes("prod") || n.includes("item") || n.includes("articulo")) {
        return pick(productos);
      }
      if (n.includes("cat") || n.includes("tipo")) {
        return pick(categorias);
      }
      if (n.includes("estado") || n.includes("status")) {
        return pick(estados);
      }
      if (n.includes("ciudad") || n.includes("pais") || n.includes("lugar")) {
        return pick(ciudades);
      }
      if (n.includes("fecha") || n.includes("date") || n.includes("creado") || n.includes("hora") || n.includes("time")) {
        const base = new Date(Date.now() - (indice * 3600 * 1000));
        return base.toISOString().replace("T", " ").slice(0, 19);
      }
      if (n.includes("titulo") || n.includes("asunto")) {
        return `Registro de ejemplo #${indice + 1}`;
      }
      if (n.includes("desc") || n.includes("nota") || n.includes("cont") || n.includes("detalle")) {
        return `Descripción generada automáticamente para la fila #${indice + 1}.`;
      }
      return `${col.name}_${indice + 1}`;
    }

    async function rellenarAutomatico() {
      if (!tablaSeleccionada || columnasTablaActual.length === 0) return;
      const cantInput = document.getElementById("auto-cantidad");
      const cantidad = parseInt(cantInput.value, 10);
      if (!cantidad || cantidad < 1) {
        setStatus("Indica una cantidad válida (1 o más).", "err");
        return;
      }

      const colsEditables = columnasTablaActual.filter(
        col => !(col.pk && (col.type || "").toUpperCase().includes("INT"))
      );

      // Si la tabla tiene llaves foráneas (FK), leer valores REALES existentes de cada tabla padre
      const fks = fksPorTabla[tablaSeleccionada] || [];
      const valoresFkReales = {}; // { colLocalLower: [val1, val2, ...] }
      for (const fk of fks) {
        try {
          const r = await apiQuery(`SELECT "${fk.toCol}" FROM "${fk.toTable}" LIMIT 1000`, "query");
          const vals = (r.filas || []).map(f => f[0]).filter(v => v !== "NULL");
          if (vals.length === 0) {
            setStatus(`No se puede rellenar "${tablaSeleccionada}": la tabla padre "${fk.toTable}" está vacía. Rellena primero "${fk.toTable}".`, "err");
            return;
          }
          valoresFkReales[fk.from.toLowerCase()] = vals;
        } catch (err) {
          setStatus(`Error leyendo la tabla padre "${fk.toTable}" para la llave foránea "${fk.from}": ` + err.message, "err");
          return;
        }
      }

      // Insertar en lotes grandes (5,000 filas por transacción BEGIN...COMMIT) para máxima velocidad
      const LOTE_TX = 5000;
      const SUB_LOTE = 500;
      const totalLotes = Math.ceil(cantidad / LOTE_TX);
      let insertadas = 0;
      const t0 = performance.now();

      try {
        for (let lote = 0; lote < totalLotes; lote++) {
          const inicio = lote * LOTE_TX;
          const fin = Math.min(inicio + LOTE_TX, cantidad);
          setStatus(`Insertando bloque ${lote + 1} de ${totalLotes} (${fin.toLocaleString()} / ${cantidad.toLocaleString()} filas)...`, "");

          const stmts = ["PRAGMA synchronous = NORMAL;", "BEGIN TRANSACTION;"];
          if (colsEditables.length === 0) {
            for (let i = inicio; i < fin; i++) stmts.push(`INSERT INTO "${tablaSeleccionada}" DEFAULT VALUES;`);
          } else {
            const colNames = colsEditables.map(c => `"${c.name}"`).join(", ");
            for (let s = inicio; s < fin; s += SUB_LOTE) {
              const sFin = Math.min(s + SUB_LOTE, fin);
              const tuplas = [];
              for (let i = s; i < sFin; i++) {
                const vals = colsEditables.map(c => {
                  const listaFk = valoresFkReales[c.name.toLowerCase()];
                  if (listaFk && listaFk.length > 0) {
                    const elegido = listaFk[Math.floor(Math.random() * listaFk.length)];
                    return escSqlValor(elegido, c.type);
                  }
                  return escSqlValor(generarValorFalso(c, i), c.type);
                });
                tuplas.push(`(${vals.join(", ")})`);
              }
              stmts.push(`INSERT INTO "${tablaSeleccionada}" (${colNames}) VALUES ${tuplas.join(", ")};`);
            }
          }
          stmts.push("COMMIT;");
          await apiQuery(stmts.join("\n"), "script");
          insertadas = fin;
        }
        const seg = ((performance.now() - t0) / 1000).toFixed(2);
        setStatus(`¡Listo! Se insertaron ${insertadas.toLocaleString()} fila(s) en ${seg} s en "${tablaSeleccionada}".`, "ok");
        await seleccionarTabla(tablaSeleccionada);
        irAPestana("examinar");
      } catch (err) {
        setStatus(`Error tras insertar ${insertadas} filas: ` + err.message, "err");
      }
    }

    async function guardarFilaDesdeUI(e) {
      e.preventDefault();
      if (!tablaSeleccionada) return;

      const campos = [];
      for (let idx = 0; idx < columnasTablaActual.length; idx++) {
        const col = columnasTablaActual[idx];
        const el = document.getElementById(`campo-${idx}`);
        const esAutoId = col.pk && (col.type || "").toUpperCase().includes("INT");
        const esBlob = (col.type || "").toUpperCase().includes("BLOB");

        if (esBlob) {
          const file = el && el.files && el.files[0];
          if (file) {
            const buf = await file.arrayBuffer();
            const hex = bytesAHex(new Uint8Array(buf));
            campos.push({ columna: col.name, tipo: "BLOB", valor: hex });
          } else {
            campos.push({ columna: col.name, tipo: "BLOB", valor: "" });
          }
          continue;
        }

        const nullChk = document.getElementById(`campo-null-${idx}`);
        const esNull = !!(nullChk && nullChk.checked);
        const val = el ? el.value : "";
        if (esAutoId && val.trim() === "") continue; // SQLite genera el ID solo
        const tipoCol = (col.type || "NULL").toUpperCase();
        campos.push({
          columna: col.name,
          tipo: tipoCol,
          valor: esNull ? "" : val,
          es_null: esNull,
          vacio_es_texto: !esNull && tipoCol.includes("TEXT")
        });
      }

      try {
        const res = await fetch("/api/fila/insertar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            db_path: dbInput.value.trim(),
            tabla: tablaSeleccionada,
            campos
          })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.message || "Error al guardar fila");
        setStatus(`Fila guardada en "${tablaSeleccionada}".`, "ok");
        await cargarPaginaDesdeServidor();
        irAPestana("examinar");
      } catch (err) {
        setStatus("Error al guardar fila: " + err.message, "err");
      }
    }

    /* ========= CONSTRUCTOR VISUAL DE TABLAS (PHPMYADMIN) ========= */
    function limpiarBuilderTabla() {
      document.getElementById("nueva-tabla-nombre").value = "";
      builderCols = [];
      builderFks = [];
      renderBuilderCols();
      renderBuilderFks();
      actualizarPreviewCrear();
    }

    function renderBuilderCols() {
      const box = document.getElementById("columnas-builder");
      if (builderCols.length === 0) {
        box.innerHTML = '<div style="font-size:0.84rem;color:var(--muted);padding:10px;border:1px dashed var(--border);border-radius:6px;margin-bottom:6px;">Sin columnas todavía. Pulsa <strong>+ Agregar columna</strong> para empezar desde cero.</div>';
        return;
      }
      box.innerHTML = builderCols.map((c, i) => `
        <div class="col-row">
          <input type="text" value="${esc(c.nombre)}" placeholder="Nombre de columna" oninput="builderCols[${i}].nombre=this.value;renderBuilderFks();actualizarPreviewCrear()">
          <select onchange="builderCols[${i}].tipo=this.value;actualizarPreviewCrear()">
            <option value="TEXT" ${c.tipo === "TEXT" ? "selected" : ""}>TEXT (Texto)</option>
            <option value="INTEGER" ${c.tipo === "INTEGER" ? "selected" : ""}>INTEGER (Número entero)</option>
            <option value="REAL" ${c.tipo === "REAL" ? "selected" : ""}>REAL (Decimal)</option>
            <option value="BLOB" ${c.tipo === "BLOB" ? "selected" : ""}>BLOB (Binario)</option>
            <option value="NULL" ${c.tipo === "NULL" ? "selected" : ""}>NULL (Vacío / Sin tipo)</option>
          </select>
          <label class="chk"><input type="checkbox" ${c.pk ? "checked" : ""} onchange="builderCols[${i}].pk=this.checked;actualizarPreviewCrear()"> PK</label>
          <label class="chk"><input type="checkbox" ${c.ai ? "checked" : ""} onchange="builderCols[${i}].ai=this.checked;actualizarPreviewCrear()"> Auto-ID</label>
          <label class="chk" title="Evita que este campo se repita (ej. cédula o correo)"><input type="checkbox" ${c.unique ? "checked" : ""} onchange="builderCols[${i}].unique=this.checked;actualizarPreviewCrear()"> Único</label>
          <label class="chk"><input type="checkbox" ${c.notnull ? "checked" : ""} onchange="builderCols[${i}].notnull=this.checked;actualizarPreviewCrear()"> Obligatorio</label>
          <button class="btn-danger" onclick="quitarColumnaUI(${i})">Quitar</button>
        </div>
      `).join("");
    }

    function agregarColumnaUI() {
      builderCols.push({ nombre: "", tipo: "TEXT", pk: false, ai: false, notnull: false, unique: false });
      renderBuilderCols();
      renderBuilderFks();
      actualizarPreviewCrear();
      const inputs = document.querySelectorAll('#columnas-builder input[type="text"]');
      if (inputs.length > 0) inputs[inputs.length - 1].focus();
    }

    function quitarColumnaUI(i) {
      builderCols.splice(i, 1);
      renderBuilderCols();
      renderBuilderFks();
      actualizarPreviewCrear();
    }

    async function poblarAsistenteFkCrear() {
      const selT = document.getElementById("wiz-ref-table");
      const selC = document.getElementById("wiz-ref-col");
      if (!selT || !selC) return;
      const candidatas = obtenerTablasMismaSuper(superTablaDestinoCrear, nuevaTablaNombreModal);
      if (candidatas.length === 0) {
        selT.innerHTML = '<option value="">(Sin otras tablas en esta Super Tabla)</option>';
        selC.innerHTML = '<option value="">-</option>';
        return;
      }
      selT.innerHTML = candidatas.map(t => `<option value="${esc(t.nombre)}">${esc(t.nombre)}</option>`).join("");
      await actualizarWizCols();
    }

    async function actualizarWizCols() {
      const selT = document.getElementById("wiz-ref-table");
      const selC = document.getElementById("wiz-ref-col");
      if (!selT || !selC || !selT.value) return;
      const t = selT.value;
      if (!columnasPorTabla[t]) {
        try { await cargarColumnasDeTabla(t); } catch (_) {}
      }
      const cols = columnasPorTabla[t] || [];
      selC.innerHTML = cols.map(c => `<option value="${esc(c.name)}">${esc(c.name)} (${esc(c.type || "TEXT")})</option>`).join("");
    }

    function vincularRapidoEnCrear() {
      const refTable = document.getElementById("wiz-ref-table").value;
      const refCol = document.getElementById("wiz-ref-col").value;
      if (!refTable || !refCol) {
        setStatus("Primero necesitas tener al menos una tabla existente para vincularla.", "err");
        return;
      }
      const refMeta = (columnasPorTabla[refTable] || []).find(c => c.name === refCol);
      const tipoCol = refMeta && (refMeta.type || "").toUpperCase().includes("INT") ? "INTEGER" : "TEXT";
      const nombreColLocal = `${refTable}_${refCol}`;

      // Si no existe esa columna en el constructor, la crea automáticamente
      if (!builderCols.some(c => c.nombre.trim().toLowerCase() === nombreColLocal.toLowerCase())) {
        builderCols.push({ nombre: nombreColLocal, tipo: tipoCol, pk: false, ai: false, notnull: true, unique: false });
      }
      // Agrega la FK automáticamente
      if (!builderFks.some(f => f.col === nombreColLocal && f.refTable === refTable)) {
        builderFks.push({ col: nombreColLocal, refTable, refCol, onDelete: "CASCADE" });
      }
      renderBuilderCols();
      renderBuilderFks();
      actualizarPreviewCrear();
      setStatus(`Columna "${nombreColLocal}" (${tipoCol}) y llave foránea hacia "${refTable}.${refCol}" agregadas automáticamente.`, "ok");
    }

    async function poblarVinculadorER() {
      const sHija = document.getElementById("er-link-hija");
      const sPadre = document.getElementById("er-link-padre");
      if (!sHija || !sPadre) return;
      if (tablasActuales.length < 2) {
        sHija.innerHTML = '<option value="">(Necesitas 2+ tablas)</option>';
        sPadre.innerHTML = '<option value="">-</option>';
        document.getElementById("er-link-padre-col").innerHTML = '<option value="">-</option>';
        return;
      }
      const opts = tablasActuales.map(t => `<option value="${esc(t.nombre)}">${esc(t.nombre)}</option>`).join("");
      sHija.innerHTML = opts;
      sPadre.innerHTML = opts;
      if (tablasActuales.length >= 2) sHija.selectedIndex = 1;
      await actualizarColsPadreER();
    }

    async function actualizarColsPadreER() {
      const padre = document.getElementById("er-link-padre").value;
      const sCol = document.getElementById("er-link-padre-col");
      if (!padre || !sCol) return;
      if (!columnasPorTabla[padre]) {
        try { await cargarColumnasDeTabla(padre); } catch (_) {}
      }
      const cols = columnasPorTabla[padre] || [];
      sCol.innerHTML = cols.map(c => `<option value="${esc(c.name)}">${esc(c.name)} (${esc(c.type || "TEXT")})</option>`).join("");
    }

    async function vincularTablasExistentes() {
      const hija = document.getElementById("er-link-hija").value;
      const padre = document.getElementById("er-link-padre").value;
      const padreCol = document.getElementById("er-link-padre-col").value;
      if (!hija || !padre || !padreCol) {
        setStatus("Necesitas al menos 2 tablas para vincularlas.", "err");
        return;
      }
      if (hija === padre) {
        setStatus("Elige dos tablas distintas para vincular.", "err");
        return;
      }
      const padreMeta = (columnasPorTabla[padre] || []).find(c => c.name === padreCol);
      const tipo = padreMeta && (padreMeta.type || "").toUpperCase().includes("INT") ? "INTEGER" : "TEXT";
      const nuevaCol = `${padre}_${padreCol}`;
      try {
        await apiQuery(`ALTER TABLE "${hija}" ADD COLUMN "${nuevaCol}" ${tipo} REFERENCES "${padre}"("${padreCol}")`, "script");
        setStatus(`¡Vinculadas! Se agregó "${nuevaCol}" en "${hija}" apuntando a "${padre}.${padreCol}".`, "ok");
        await cargarTablas(hija);
        await renderDiagramaER(true);
      } catch (err) {
        setStatus("No se pudo vincular (revisa si la columna '" + nuevaCol + "' ya existe): " + err.message, "err");
      }
    }

    async function agregarFkUI() {
      const candidatas = obtenerTablasMismaSuper(superTablaDestinoCrear, nuevaTablaNombreModal);
      if (candidatas.length === 0) {
        setStatus("No hay otras tablas dentro de esta misma Super Tabla para referenciar.", "err");
        return;
      }
      const refTable = candidatas[0].nombre;
      if (!columnasPorTabla[refTable]) {
        try { await cargarColumnasDeTabla(refTable); } catch (_) {}
      }
      const refCols = columnasPorTabla[refTable] || [];
      const refCol = refCols.length > 0 ? refCols[0].name : "id";
      const localCol = builderCols.length > 1 ? builderCols[builderCols.length - 1].nombre : builderCols[0].nombre;
      builderFks.push({ col: localCol, refTable, refCol, onDelete: "CASCADE" });
      renderBuilderFks();
      actualizarPreviewCrear();
    }

    async function cambiarTablaRefFk(idx, nuevaTabla) {
      builderFks[idx].refTable = nuevaTabla;
      if (!columnasPorTabla[nuevaTabla]) {
        try { await cargarColumnasDeTabla(nuevaTabla); } catch (_) {}
      }
      const cols = columnasPorTabla[nuevaTabla] || [];
      builderFks[idx].refCol = cols.length > 0 ? cols[0].name : "id";
      renderBuilderFks();
      actualizarPreviewCrear();
    }

    function quitarFkUI(idx) {
      builderFks.splice(idx, 1);
      renderBuilderFks();
      actualizarPreviewCrear();
    }

    function renderBuilderFks() {
      const box = document.getElementById("fks-builder");
      if (!box) return;
      if (builderFks.length === 0) {
        box.innerHTML = '<div style="font-size:0.82rem;color:#64748b;margin-bottom:6px;">Sin llaves foráneas todavía.</div>';
        return;
      }
      const localOpts = sel => builderCols
        .filter(c => c.nombre.trim() !== "")
        .map(c => `<option value="${esc(c.nombre.trim())}" ${sel === c.nombre.trim() ? "selected" : ""}>${esc(c.nombre.trim())}</option>`)
        .join("");
      const candidatasFk = obtenerTablasMismaSuper(superTablaDestinoCrear, nuevaTablaNombreModal);
      const tableOpts = sel => candidatasFk
        .map(t => `<option value="${esc(t.nombre)}" ${sel === t.nombre ? "selected" : ""}>${esc(t.nombre)}</option>`)
        .join("");

      box.innerHTML = builderFks.map((fk, i) => {
        const refCols = columnasPorTabla[fk.refTable] || [{ name: fk.refCol || "id" }];
        const refColOpts = refCols
          .map(c => `<option value="${esc(c.name)}" ${fk.refCol === c.name ? "selected" : ""}>${esc(c.name)}</option>`)
          .join("");
        return `
          <div class="fk-row">
            <select onchange="builderFks[${i}].col=this.value;actualizarPreviewCrear()" title="Columna local">${localOpts(fk.col)}</select>
            <span style="color:#86efac;font-weight:700;">→</span>
            <select onchange="cambiarTablaRefFk(${i}, this.value)" title="Tabla destino">${tableOpts(fk.refTable)}</select>
            <select onchange="builderFks[${i}].refCol=this.value;actualizarPreviewCrear()" title="Columna destino">${refColOpts}</select>
            <select onchange="builderFks[${i}].onDelete=this.value;actualizarPreviewCrear()" title="Al borrar en tabla destino">
              <option value="NO ACTION" ${fk.onDelete === "NO ACTION" ? "selected" : ""}>ON DELETE NO ACTION</option>
              <option value="CASCADE" ${fk.onDelete === "CASCADE" ? "selected" : ""}>ON DELETE CASCADE</option>
              <option value="SET NULL" ${fk.onDelete === "SET NULL" ? "selected" : ""}>ON DELETE SET NULL</option>
              <option value="RESTRICT" ${fk.onDelete === "RESTRICT" ? "selected" : ""}>ON DELETE RESTRICT</option>
            </select>
            <button class="btn-danger" onclick="quitarFkUI(${i})">Quitar</button>
          </div>`;
      }).join("");
    }

    /* ========= EDITAR ESTRUCTURA DE TABLA SELECCIONADA ========= */
    function renderEditarTabla() {
      const cont = document.getElementById("editar-contenedor");
      const tit = document.getElementById("editar-titulo");
      if (!cont || !tit) return;

      if (!tablaSeleccionada || columnasTablaActual.length === 0) {
        tit.textContent = tr("Editar estructura de la tabla", "Edit table structure");
        cont.innerHTML = `<div class="empty">${tr("Selecciona una tabla en el panel izquierdo para editar sus columnas, agregar campos nuevos o renombrarla.", "Select a table on the left sidebar to edit columns, add fields, or rename it.")}</div>`;
        return;
      }

      tit.textContent = `${tr("Editar tabla", "Edit table")}: "${tablaSeleccionada}"`;
      const stActual = obtenerSuperDeTabla(tablaSeleccionada);
      const otrasTablas = obtenerTablasMismaSuper(stActual ? stActual.id : "", tablaSeleccionada);

      cont.innerHTML = `
        <div class="bulk-box" style="margin-bottom:14px;">
          <div class="filter-row">
            <span class="pill-label">${tr("Nombre de la tabla:", "Table name:")}</span>
            <input id="edit-tbl-nombre" type="text" value="${esc(tablaSeleccionada)}" style="width:240px;font-weight:600;">
            <button class="btn-ok" onclick="guardarNombreTablaDesdeEditar()">${tr("Guardar nombre", "Save name")}</button>
            <button class="btn-danger" style="margin-left:auto;" onclick="eliminarTablaActual()">${tr("Eliminar tabla completa", "Drop table")}</button>
          </div>
        </div>

        <h3 style="margin:0 0 8px 0;font-size:0.96rem;color:var(--heading-accent);">${tr("Columnas actuales", "Current columns")} (${columnasTablaActual.length})</h3>
        <div class="table-wrap" style="margin-bottom:16px;">
          <table>
            <thead>
              <tr>
                <th>${tr("Columna", "Column")}</th>
                <th>${tr("Tipo", "Type")}</th>
                <th>${tr("Restricciones", "Constraints")}</th>
                <th style="width:170px;">${tr("Acciones", "Actions")}</th>
              </tr>
            </thead>
            <tbody>
              ${columnasTablaActual.map(c => `
                <tr>
                  <td><strong>${esc(c.name)}</strong></td>
                  <td><code>${esc(c.type || "NULL")}</code></td>
                  <td>
                    ${c.pk ? '<span class="col-badge b-pk">PK</span>' : ""}
                    ${c.fk ? '<span class="col-badge b-fk">FK</span>' : ""}
                    ${c.unique && !c.pk ? '<span class="col-badge b-uq">UNIQUE</span>' : ""}
                    ${c.notnull && !c.pk ? '<span style="font-size:0.75rem;color:var(--muted);margin-left:4px;">NOT NULL</span>' : ""}
                  </td>
                  <td>
                    <span class="row-actions">
                      <button class="btn-edit" onclick="abrirModalEditarColumna('${esc(c.name)}')">${tr("✏️ Editar", "✏️ Edit")}</button>
                      ${c.pk ? "" : `<button class="btn-ghost" style="padding:4px 8px;font-size:0.76rem;" onclick="crearIndiceEnColumna('${esc(c.name)}')" title="${tr("Acelera búsquedas y ordenamiento en tablas grandes", "Speeds up search and sorting on large tables")}">${tr("⚡ Índice", "⚡ Index")}</button>`}
                      ${c.pk ? "" : `<button class="btn-danger" onclick="eliminarColumnaDeTabla('${esc(c.name)}')">${tr("Eliminar", "Delete")}</button>`}
                    </span>
                  </td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>

        <h3 style="margin:0 0 8px 0;font-size:0.96rem;color:var(--heading-accent);">${tr("Agregar nueva columna a", "Add new column to")} "${esc(tablaSeleccionada)}"</h3>
        <div class="bulk-box">
          <div class="filter-row">
            <input id="add-col-name" type="text" placeholder="${tr("Nombre de la nueva columna", "New column name")}" style="width:210px;">
            <select id="add-col-type">
              <option value="TEXT">${tr("TEXT (Texto)", "TEXT (String)")}</option>
              <option value="INTEGER">${tr("INTEGER (Número entero)", "INTEGER (Whole number)")}</option>
              <option value="REAL">${tr("REAL (Decimal)", "REAL (Decimal)")}</option>
              <option value="BLOB">${tr("BLOB (Binario)", "BLOB (Binary)")}</option>
              <option value="NULL">${tr("NULL (Vacío / Sin tipo)", "NULL (Empty / Untyped)")}</option>
            </select>
            <input id="add-col-default" type="text" placeholder="${tr("Valor por defecto (opcional)", "Default value (optional)")}" style="width:190px;">
            <button class="btn-ok" onclick="agregarColumnaATablaActual()">${tr("+ Agregar columna", "+ Add column")}</button>
          </div>
          ${otrasTablas.length > 0 ? `
          <div class="bulk-divider">
            <span class="pill-label" style="color:#86efac;">${tr("O vincular como FK:", "Or link as FK:")}</span>
            <select id="edit-fk-table" onchange="actualizarEditFkCols()">
              <option value="">${tr("Elegir tabla destino...", "Choose target table...")}</option>
              ${otrasTablas.map(t => `<option value="${esc(t.nombre)}">${esc(t.nombre)}</option>`).join("")}
            </select>
            <select id="edit-fk-col"><option value="">${tr("Columna destino...", "Target column...")}</option></select>
            <button class="btn-ok" onclick="agregarFkATablaActual()">${tr("+ Agregar columna FK", "+ Add FK column")}</button>
          </div>` : ""}
        </div>`;
    }

    function abrirModalEditarColumna(colName) {
      if (!tablaSeleccionada) return;
      const col = columnasTablaActual.find(c => c.name === colName);
      if (!col) return;
      const info = tablasActuales.find(t => t.nombre === tablaSeleccionada);
      const sqlDef = info ? info.definicion : "";
      const tieneAi = col.pk && /AUTOINCREMENT/i.test(sqlDef);
      const tipoUp = (col.type || "").toUpperCase();
      const tipoNorm = (!tipoUp || tipoUp === "NULL") ? "NULL" : tipoUp.includes("INT") ? "INTEGER" : tipoUp.includes("REAL") ? "REAL" : tipoUp.includes("BLOB") ? "BLOB" : "TEXT";

      abrirModal({
        titulo: `Editar columna "${col.name}" en "${tablaSeleccionada}"`,
        bodyHtml: `
          <div class="field">
            <label for="ec-nombre">Nombre de la columna</label>
            <input id="ec-nombre" type="text" value="${esc(col.name)}" onkeydown="if(event.key==='Enter')guardarEdicionColumna('${esc(col.name)}')">
          </div>
          <div class="field">
            <label for="ec-tipo">Tipo de dato</label>
            <select id="ec-tipo" style="width:100%;">
              <option value="TEXT" ${tipoNorm === "TEXT" ? "selected" : ""}>TEXT (Texto)</option>
              <option value="INTEGER" ${tipoNorm === "INTEGER" ? "selected" : ""}>INTEGER (Número entero)</option>
              <option value="REAL" ${tipoNorm === "REAL" ? "selected" : ""}>REAL (Decimal)</option>
              <option value="BLOB" ${tipoNorm === "BLOB" ? "selected" : ""}>BLOB (Binario)</option>
              <option value="NULL" ${tipoNorm === "NULL" ? "selected" : ""}>NULL (Vacío / Sin tipo)</option>
            </select>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <label class="chk"><input id="ec-pk" type="checkbox" ${col.pk ? "checked" : ""}> PK (Llave primaria)</label>
            <label class="chk"><input id="ec-ai" type="checkbox" ${tieneAi ? "checked" : ""}> Auto-ID</label>
            <label class="chk"><input id="ec-uq" type="checkbox" ${col.unique ? "checked" : ""}> Único (UNIQUE)</label>
            <label class="chk"><input id="ec-nn" type="checkbox" ${col.notnull ? "checked" : ""}> Obligatorio (NOT NULL)</label>
          </div>
          <div style="font-size:0.8rem;color:var(--muted);">
            Tus filas existentes se conservarán automáticamente al aplicar los cambios.
          </div>`,
        footHtml: `
          <button class="btn-ghost" onclick="cerrarModal()">Cancelar</button>
          <button class="btn-ok" onclick="guardarEdicionColumna('${esc(col.name)}')">Guardar cambios</button>`,
        onOpen: () => {
          const inp = document.getElementById("ec-nombre");
          if (inp) { inp.focus(); inp.select(); }
        }
      });
    }

    async function guardarEdicionColumna(colOriginal) {
      if (!tablaSeleccionada) return;
      const nuevoNombre = (document.getElementById("ec-nombre").value || "").trim().replace(/"/g, "");
      const nuevoTipo = document.getElementById("ec-tipo").value;
      const nuevoPk = document.getElementById("ec-pk").checked;
      const nuevoAi = document.getElementById("ec-ai").checked;
      const nuevoUq = document.getElementById("ec-uq").checked;
      const nuevoNn = document.getElementById("ec-nn").checked;

      if (!nuevoNombre) {
        setStatus("El nombre de la columna no puede quedar vacío.", "err");
        return;
      }

      const tabla = tablaSeleccionada;
      const info = tablasActuales.find(t => t.nombre === tabla);
      const sqlOrig = info ? info.definicion : "";
      const fks = fksPorTabla[tabla] || [];
      const tmp = `${tabla}__edit_${Date.now()}`;

      // Construir las definiciones actualizadas de todas las columnas
      const defs = columnasTablaActual.map(c => {
        const esEsta = c.name === colOriginal;
        const nom = esEsta ? nuevoNombre : c.name;
        const tip = esEsta ? nuevoTipo : (c.type || "NULL");
        const pk = esEsta ? nuevoPk : c.pk;
        const ai = esEsta ? nuevoAi : (c.pk && /AUTOINCREMENT/i.test(sqlOrig));
        const uq = esEsta ? nuevoUq : c.unique;
        const nn = esEsta ? nuevoNn : c.notnull;

        let line = `  "${nom}" ${tip}`;
        if (pk) {
          line += " PRIMARY KEY";
          if (ai && tip.toUpperCase().includes("INT")) line += " AUTOINCREMENT";
        } else {
          if (nn && tip.toUpperCase() !== "NULL") line += " NOT NULL";
          if (uq) line += " UNIQUE";
        }
        return line;
      });

      // Conservar llaves foráneas existentes (actualizando el nombre si se renombró la columna)
      fks.forEach(fk => {
        const colLocal = fk.from === colOriginal ? nuevoNombre : fk.from;
        let fkLine = `  FOREIGN KEY ("${colLocal}") REFERENCES "${fk.toTable}"("${fk.toCol}")`;
        if (fk.onDelete && fk.onDelete !== "NO ACTION") fkLine += ` ON DELETE ${fk.onDelete}`;
        defs.push(fkLine);
      });

      const colsNuevas = columnasTablaActual.map(c => `"${c.name === colOriginal ? nuevoNombre : c.name}"`).join(", ");
      const colsViejas = columnasTablaActual.map(c => `"${c.name}"`).join(", ");

      const script = [
        "PRAGMA foreign_keys = OFF;",
        `CREATE TABLE "${tmp}" (\n${defs.join(",\n")}\n);`,
        `INSERT INTO "${tmp}" (${colsNuevas}) SELECT ${colsViejas} FROM "${tabla}";`,
        `DROP TABLE "${tabla}";`,
        `ALTER TABLE "${tmp}" RENAME TO "${tabla}";`,
        "PRAGMA foreign_keys = ON;"
      ].join("\n");

      cerrarModal();
      try {
        await apiQuery(script, "script");
        delete columnasPorTabla[tabla];
        setStatus(`Columna "${nuevoNombre}" actualizada correctamente en "${tabla}".`, "ok");
        await cargarTablas(tabla);
      } catch (err) {
        setStatus("No se pudo actualizar la columna (revisa si hay duplicados para UNIQUE o valores vacíos para NOT NULL): " + err.message, "err");
      }
    }

    async function guardarNombreTablaDesdeEditar() {
      const nuevo = (document.getElementById("edit-tbl-nombre").value || "").trim().replace(/"/g, "");
      if (!nuevo || nuevo === tablaSeleccionada) return;
      const actual = tablaSeleccionada;
      try {
        if (actual.toLowerCase() === nuevo.toLowerCase()) {
          const tmp = `${nuevo}__tmp_${Date.now()}`;
          await apiQuery(`ALTER TABLE "${actual}" RENAME TO "${tmp}"; ALTER TABLE "${tmp}" RENAME TO "${nuevo}";`, "script");
        } else {
          await apiQuery(`ALTER TABLE "${actual}" RENAME TO "${nuevo}"`, "script");
        }
        superTablas.forEach(st => { st.tablas = (st.tablas || []).map(t => t === actual ? nuevo : t); });
        guardarSuperTablasStorage();
        if (posicionesDiagrama[actual]) {
          posicionesDiagrama[nuevo] = posicionesDiagrama[actual];
          delete posicionesDiagrama[actual];
          guardarPosicionesDiagramaStorage();
        }
        ordenTablasSueltas = ordenTablasSueltas.map(t => t === actual ? nuevo : t);
        guardarOrdenTablasStorage();
        tablaSeleccionada = nuevo;
        setStatus(`Tabla renombrada a "${nuevo}".`, "ok");
        await cargarTablas(nuevo);
      } catch (err) {
        setStatus("No se pudo renombrar la tabla: " + err.message, "err");
      }
    }

    async function agregarColumnaATablaActual() {
      if (!tablaSeleccionada) return;
      const nombre = (document.getElementById("add-col-name").value || "").trim().replace(/"/g, "");
      const tipo = document.getElementById("add-col-type").value;
      const def = (document.getElementById("add-col-default").value || "").trim();
      if (!nombre) {
        setStatus("Escribe el nombre de la nueva columna.", "err");
        return;
      }
      let sql = `ALTER TABLE "${tablaSeleccionada}" ADD COLUMN "${nombre}" ${tipo}`;
      if (def !== "") sql += ` DEFAULT ${escSqlValor(def, tipo)}`;
      try {
        await apiQuery(sql, "script");
        delete columnasPorTabla[tablaSeleccionada];
        setStatus(`Columna "${nombre}" agregada a "${tablaSeleccionada}".`, "ok");
        await cargarTablas(tablaSeleccionada);
      } catch (err) {
        setStatus("No se pudo agregar la columna: " + err.message, "err");
      }
    }

    async function actualizarEditFkCols() {
      const t = document.getElementById("edit-fk-table").value;
      const sCol = document.getElementById("edit-fk-col");
      if (!t || !sCol) return;
      if (!columnasPorTabla[t]) {
        try { await cargarColumnasDeTabla(t); } catch (_) {}
      }
      const cols = columnasPorTabla[t] || [];
      sCol.innerHTML = cols.map(c => `<option value="${esc(c.name)}">${esc(c.name)} (${esc(c.type || "TEXT")})</option>`).join("");
    }

    async function agregarFkATablaActual() {
      if (!tablaSeleccionada) return;
      const padre = document.getElementById("edit-fk-table").value;
      const padreCol = document.getElementById("edit-fk-col").value;
      if (!padre || !padreCol) {
        setStatus("Elige la tabla y columna destino para la llave foránea.", "err");
        return;
      }
      const meta = (columnasPorTabla[padre] || []).find(c => c.name === padreCol);
      const tipo = meta && (meta.type || "").toUpperCase().includes("INT") ? "INTEGER" : "TEXT";
      const nuevaCol = `${padre}_${padreCol}`;
      try {
        await apiQuery(`ALTER TABLE "${tablaSeleccionada}" ADD COLUMN "${nuevaCol}" ${tipo} REFERENCES "${padre}"("${padreCol}")`, "script");
        delete columnasPorTabla[tablaSeleccionada];
        setStatus(`Llave foránea "${nuevaCol}" → "${padre}.${padreCol}" agregada a "${tablaSeleccionada}".`, "ok");
        await cargarTablas(tablaSeleccionada);
      } catch (err) {
        setStatus("No se pudo agregar la llave foránea: " + err.message, "err");
      }
    }

    async function crearIndiceEnColumna(colName) {
      if (!tablaSeleccionada) return;
      const idxName = `idx_${tablaSeleccionada}_${colName}`.replace(/[^a-zA-Z0-9_]/g, "_");
      setStatus(`Creando índice "${idxName}" en "${tablaSeleccionada}.${colName}"...`, "");
      try {
        await apiQuery(`CREATE INDEX IF NOT EXISTS "${idxName}" ON "${tablaSeleccionada}"("${colName}");`, "script");
        objetosSidebarAbiertos.indexes = true;
        await cargarConteosYObjetosSidebar();
        setStatus(`Índice "${idxName}" creado. Buscar y ordenar por "${colName}" ahora será instantáneo.`, "ok");
      } catch (err) {
        setStatus("Error al crear índice: " + err.message, "err");
      }
    }

    async function eliminarColumnaDeTabla(colName) {
      if (!tablaSeleccionada) return;
      abrirModal({
        titulo: `Eliminar columna "${colName}"`,
        bodyHtml: `<p style="margin:0;font-size:0.9rem;">¿Seguro que quieres eliminar la columna <strong>${esc(colName)}</strong> de la tabla <strong>${esc(tablaSeleccionada)}</strong>? Se perderán sus valores.</p>`,
        footHtml: `
          <button class="btn-ghost" onclick="cerrarModal()">Cancelar</button>
          <button class="btn-danger" style="padding:8px 14px;" onclick="confirmarEliminarColumna('${esc(colName)}')">Eliminar columna</button>`
      });
    }

    async function confirmarEliminarColumna(colName) {
      cerrarModal();
      try {
        await apiQuery(`ALTER TABLE "${tablaSeleccionada}" DROP COLUMN "${colName}"`, "script");
        delete columnasPorTabla[tablaSeleccionada];
        setStatus(`Columna "${colName}" eliminada de "${tablaSeleccionada}".`, "ok");
        await cargarTablas(tablaSeleccionada);
      } catch (err) {
        setStatus("No se pudo eliminar la columna (puede tener índice, UNIQUE o FK asociada): " + err.message, "err");
      }
    }

    /* ========= CONSTRUCTOR VISUAL DE TABLAS (PASO 2 DEL MODAL) ========= */
    function construirSqlCreate() {
      const nombre = (nuevaTablaNombreModal || "mi_tabla").trim().replace(/"/g, "");
      const defs = builderCols
        .filter(c => c.nombre.trim() !== "")
        .map(c => {
          let line = `  "${c.nombre.trim()}" ${c.tipo}`;
          if (c.pk) {
            line += " PRIMARY KEY";
            if (c.ai && c.tipo === "INTEGER") line += " AUTOINCREMENT";
          } else {
            if (c.notnull && c.tipo !== "NULL") line += " NOT NULL";
            if (c.unique) line += " UNIQUE";
          }
          return line;
        });
      builderFks.forEach(fk => {
        if (fk.col && fk.refTable && fk.refCol) {
          let fkLine = `  FOREIGN KEY ("${fk.col}") REFERENCES "${fk.refTable}"("${fk.refCol}")`;
          if (fk.onDelete && fk.onDelete !== "NO ACTION") fkLine += ` ON DELETE ${fk.onDelete}`;
          defs.push(fkLine);
        }
      });
      return `CREATE TABLE IF NOT EXISTS "${nombre}" (\n${defs.join(",\n")}\n);`;
    }

    function actualizarPreviewCrear() {
      const el = document.getElementById("preview-create-sql");
      if (el) el.textContent = construirSqlCreate();
    }

    async function crearTablaDesdeUI() {
      const nombre = (nuevaTablaNombreModal || "").trim().replace(/"/g, "");
      if (!nombre) {
        setStatus("Escribe primero el nombre de la tabla.", "err");
        return;
      }
      if (builderCols.filter(c => c.nombre.trim() !== "").length === 0) {
        setStatus("Agrega al menos una columna con nombre antes de crear la tabla.", "err");
        return;
      }
      const sql = construirSqlCreate();
      try {
        await apiQuery(sql, "script");
        if (superTablaDestinoCrear) {
          const st = superTablas.find(s => s.id === superTablaDestinoCrear);
          if (st && !st.tablas.includes(nombre)) {
            st.tablas.push(nombre);
            st.abierta = true;
            guardarSuperTablasStorage();
          }
          superTablaDestinoCrear = "";
        }
        nuevaTablaNombreModal = "";
        builderCols = [];
        builderFks = [];
        cerrarModal();
        setStatus(`Tabla "${nombre}" creada correctamente. ¡Ahora puedes rellenarla!`, "ok");
        await cargarTablas(nombre);
        irAPestana("insertar");
      } catch (err) {
        setStatus("Error al crear tabla: " + err.message, "err");
      }
    }

    /* ========= DIAGRAMA ER INTERACTIVO (SEPARADO POR SUPER TABLA) ========= */
    function obtenerTablasDelMerActual() {
      const todasNombres = new Set(tablasActuales.map(t => t.nombre));
      const agrupadas = new Set();
      superTablas.forEach(st => (st.tablas || []).forEach(n => { if (todasNombres.has(n)) agrupadas.add(n); }));

      // Asegurar que erScopeActual sea válido
      if (erScopeActual && erScopeActual !== "__UNGROUPED__" && !superTablas.some(s => s.id === erScopeActual)) {
        erScopeActual = "";
      }
      if (!erScopeActual) {
        const stSel = tablaSeleccionada ? obtenerSuperDeTabla(tablaSeleccionada) : null;
        if (stSel) erScopeActual = stSel.id;
        else if (superTablas.length > 0) erScopeActual = superTablas[0].id;
        else erScopeActual = "__UNGROUPED__";
      }

      if (erScopeActual === "__UNGROUPED__") {
        return {
          etiqueta: "Otras tablas",
          tablas: tablasActuales.filter(t => !agrupadas.has(t.nombre))
        };
      }
      const st = superTablas.find(s => s.id === erScopeActual);
      if (!st) return { etiqueta: "Sin grupo", tablas: [] };
      const setSt = new Set(st.tablas || []);
      return {
        etiqueta: st.nombre,
        tablas: tablasActuales.filter(t => setSt.has(t.nombre))
      };
    }

    function poblarSelectorMerSuper() {
      const sel = document.getElementById("er-super-select");
      if (!sel) return;
      const todasNombres = new Set(tablasActuales.map(t => t.nombre));
      const agrupadas = new Set();
      superTablas.forEach(st => (st.tablas || []).forEach(n => { if (todasNombres.has(n)) agrupadas.add(n); }));
      const haySueltas = tablasActuales.some(t => !agrupadas.has(t.nombre));

      const opts = superTablas.map(st => {
        const cnt = (st.tablas || []).filter(n => todasNombres.has(n)).length;
        return `<option value="${esc(st.id)}" ${erScopeActual === st.id ? "selected" : ""}>MER: ${esc(st.nombre)} (${cnt})</option>`;
      });
      if (haySueltas || opts.length === 0) {
        const cntSueltas = tablasActuales.filter(t => !agrupadas.has(t.nombre)).length;
        opts.push(`<option value="__UNGROUPED__" ${erScopeActual === "__UNGROUPED__" ? "selected" : ""}>MER: Otras tablas (${cntSueltas})</option>`);
      }
      sel.innerHTML = opts.join("");
    }

    function cambiarSuperDiagrama(scopeId) {
      erScopeActual = scopeId;
      renderDiagramaER(false);
    }

    function exportarDiagramaPng() {
      const { etiqueta, tablas: tablasMer } = obtenerTablasDelMerActual();
      if (tablasMer.length === 0) {
        setStatus("No hay tablas en este MER para exportar.", "err");
        return;
      }
      const esClaro = document.body.classList.contains("light");
      const pad = 44;
      const nodeW = 272;
      const headH = 38;
      const rowH = 28;

      // Recolectar relaciones internas del MER
      const nombresMer = new Set(tablasMer.map(t => t.nombre));
      const relaciones = [];
      tablasMer.forEach(t => {
        (fksPorTabla[t.nombre] || []).forEach(fk => {
          if (nombresMer.has(fk.toTable)) {
            relaciones.push({ fromTable: t.nombre, fromCol: fk.from, toTable: fk.toTable, toCol: fk.toCol });
          }
        });
      });

      // Calcular el bounding box exacto de TODAS las tablas para cubrirlas con margen parejo
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      const rawCajas = {};
      tablasMer.forEach(t => {
        const pos = posicionesDiagrama[t.nombre] || { x: 40, y: 40 };
        const cols = columnasPorTabla[t.nombre] || [];
        const h = headH + Math.max(1, cols.length) * rowH + 14;
        rawCajas[t.nombre] = { x: pos.x, y: pos.y, w: nodeW, h, cols };
        minX = Math.min(minX, pos.x);
        minY = Math.min(minY, pos.y);
        maxX = Math.max(maxX, pos.x + nodeW);
        maxY = Math.max(maxY, pos.y + h);
      });

      // Altura de la barra inferior de leyenda (PK, FK, UQ, NN + relaciones)
      const relFilas = relaciones.length > 0 ? Math.ceil(relaciones.length / 2) : 0;
      const footerH = 66 + (relFilas > 0 ? (relFilas * 22 + 12) : 0);

      const offsetX = pad - minX;
      const offsetY = pad - minY;
      const diagramW = Math.max(660, (maxX - minX) + pad * 2);
      const diagramH = Math.max(240, (maxY - minY) + pad * 2);
      const totalW = diagramW;
      const totalH = diagramH + footerH;

      const cajas = {};
      tablasMer.forEach(t => {
        const rc = rawCajas[t.nombre];
        cajas[t.nombre] = { x: rc.x + offsetX, y: rc.y + offsetY, w: rc.w, h: rc.h, cols: rc.cols };
      });

      const scale = 2;
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(totalW * scale);
      canvas.height = Math.ceil(totalH * scale);
      const ctx = canvas.getContext("2d");
      ctx.scale(scale, scale);

      const roundRect = (x, y, w, h, r) => {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
      };

      const drawBadge = (x, y, text, bg, fg) => {
        ctx.font = "700 9.5px Segoe UI, sans-serif";
        const bw = ctx.measureText(text).width + 10;
        roundRect(x, y - 10, bw, 14, 3);
        ctx.fillStyle = bg;
        ctx.fill();
        ctx.fillStyle = fg;
        ctx.textAlign = "left";
        ctx.fillText(text, x + 5, y);
        return bw + 4;
      };

      // Fondo + cuadrícula de puntos
      ctx.fillStyle = esClaro ? "#f8fafc" : "#090e1a";
      ctx.fillRect(0, 0, totalW, totalH);
      ctx.fillStyle = esClaro ? "rgba(100,116,139,0.22)" : "rgba(148,163,184,0.16)";
      for (let gx = 16; gx < totalW; gx += 22) {
        for (let gy = 16; gy < diagramH; gy += 22) {
          ctx.beginPath();
          ctx.arc(gx, gy, 1, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 1. Dibujar líneas de llaves foráneas con pastilla de cardinalidad limpia
      relaciones.forEach(rel => {
        const cPadre = cajas[rel.toTable];
        const cHija = cajas[rel.fromTable];
        if (!cPadre || !cHija) return;
        const est = obtenerEstiloRelacion(rel);
        const orig = est.dir === "hija_a_padre" ? cHija : cPadre;
        const dest = est.dir === "hija_a_padre" ? cPadre : cHija;
        const origColName = est.dir === "hija_a_padre" ? rel.fromCol : rel.toCol;
        const destColName = est.dir === "hija_a_padre" ? rel.toCol : rel.fromCol;

        const idx1 = Math.max(0, orig.cols.findIndex(c => c.name === origColName));
        const idx2 = Math.max(0, dest.cols.findIndex(c => c.name === destColName));
        const haciaDer = (dest.x + dest.w / 2) >= (orig.x + orig.w / 2);
        const x1 = haciaDer ? orig.x + orig.w : orig.x;
        const y1 = orig.y + headH + 7 + idx1 * rowH + rowH / 2;
        const x2 = haciaDer ? dest.x : dest.x + dest.w;
        const y2 = dest.y + headH + 7 + idx2 * rowH + rowH / 2;
        const dx = Math.max(55, Math.abs(x2 - x1) * 0.45);
        const cx1 = haciaDer ? x1 + dx : x1 - dx;
        const cx2 = haciaDer ? x2 - dx : x2 + dx;

        ctx.strokeStyle = "#fb7185";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.bezierCurveTo(cx1, y1, cx2, y2, x2, y2);
        ctx.stroke();

        ctx.fillStyle = "#fcd34d";
        ctx.beginPath();
        ctx.arc(x1, y1, 4, 0, Math.PI * 2);
        ctx.fill();

        if (est.dir !== "sin_flecha") {
          const dir = haciaDer ? 1 : -1;
          ctx.fillStyle = "#fb7185";
          ctx.beginPath();
          ctx.moveTo(x2, y2);
          ctx.lineTo(x2 - dir * 10, y2 - 5);
          ctx.lineTo(x2 - dir * 10, y2 + 5);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillStyle = "#fcd34d";
          ctx.beginPath();
          ctx.arc(x2, y2, 4, 0, Math.PI * 2);
          ctx.fill();
        }

        // Pastilla limpia para la etiqueta de cardinalidad (sin que la línea la atraviese)
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        ctx.font = "600 11px Segoe UI, sans-serif";
        const tw = Math.max(46, ctx.measureText(est.label).width + 16);
        roundRect(mx - tw / 2, my - 10, tw, 20, 10);
        ctx.fillStyle = esClaro ? "#ffffff" : "#0f172a";
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = esClaro ? "#cbd5e1" : "#334155";
        ctx.stroke();
        ctx.fillStyle = esClaro ? "#9f1239" : "#fda4af";
        ctx.textAlign = "center";
        ctx.fillText(est.label, mx, my + 4);
      });

      // 2. Dibujar tarjetas de cada tabla con badges PK / FK / UQ / NN y pill de Super Tabla
      tablasMer.forEach(t => {
        const c = cajas[t.nombre];
        const st = obtenerSuperDeTabla(t.nombre);
        const borde = st ? st.color : (esClaro ? "#cbd5e1" : "#334155");

        ctx.save();
        roundRect(c.x, c.y, c.w, c.h, 9);
        ctx.fillStyle = esClaro ? "#ffffff" : "#131d31";
        ctx.fill();
        ctx.lineWidth = st ? 2 : 1.2;
        ctx.strokeStyle = borde;
        ctx.stroke();
        ctx.clip();

        // Encabezado limpio estilo pizarra
        const grad = ctx.createLinearGradient(c.x, c.y, c.x + c.w, c.y);
        grad.addColorStop(0, "#1e293b");
        grad.addColorStop(1, "#0f172a");
        ctx.fillStyle = grad;
        ctx.fillRect(c.x, c.y, c.w, headH);

        ctx.fillStyle = "#f8fafc";
        ctx.font = "700 13.5px Segoe UI, sans-serif";
        ctx.textAlign = "left";
        ctx.fillText(t.nombre, c.x + 12, c.y + 24);
        const nameW = ctx.measureText(t.nombre).width;

        if (st) {
          ctx.font = "700 10px Segoe UI, sans-serif";
          const pw = ctx.measureText(st.nombre).width + 12;
          roundRect(c.x + 18 + nameW, c.y + 11, pw, 16, 8);
          ctx.fillStyle = st.color;
          ctx.fill();
          ctx.fillStyle = "#0f172a";
          ctx.fillText(st.nombre, c.x + 24 + nameW, c.y + 22);
        }

        ctx.fillStyle = "rgba(248,250,252,0.72)";
        ctx.font = "500 10.5px Segoe UI, sans-serif";
        ctx.textAlign = "right";
        ctx.fillText(`${c.cols.length} cols`, c.x + c.w - 11, c.y + 23);

        // Columnas con punto indicador + badges de color reales (PK, FK, UQ, NN) + tipo de dato
        c.cols.forEach((col, idx) => {
          const cy = c.y + headH + 7 + idx * rowH + 17;

          // Punto indicador de columna
          ctx.fillStyle = col.pk ? "#fcd34d" : (col.fk ? "#4ade80" : "#475569");
          ctx.beginPath();
          ctx.arc(c.x + 14, cy - 4, 2.8, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = esClaro ? "#1e293b" : "#e2e8f0";
          ctx.font = "500 12px Segoe UI, sans-serif";
          ctx.textAlign = "left";
          ctx.fillText(col.name, c.x + 23, cy);
          let bx = c.x + 29 + ctx.measureText(col.name).width;
          if (col.pk) bx += drawBadge(bx, cy - 1, "PK", esClaro ? "#fef3c7" : "rgba(251,191,36,0.22)", esClaro ? "#92400e" : "#fcd34d");
          if (col.fk) bx += drawBadge(bx, cy - 1, "FK", esClaro ? "#dcfce7" : "rgba(34,197,94,0.22)", esClaro ? "#166534" : "#86efac");
          if (col.unique && !col.pk) bx += drawBadge(bx, cy - 1, "UQ", esClaro ? "#dbeafe" : "rgba(59,130,246,0.24)", esClaro ? "#1d4ed8" : "#93c5fd");
          if (col.notnull && !col.pk) bx += drawBadge(bx, cy - 1, "NN", esClaro ? "#f1f5f9" : "rgba(148,163,184,0.2)", esClaro ? "#475569" : "#cbd5e1");

          ctx.fillStyle = "#64748b";
          ctx.font = "500 10.5px Consolas, monospace";
          ctx.textAlign = "right";
          ctx.fillText(col.type || "NULL", c.x + c.w - 11, cy);
        });
        ctx.restore();
      });

      // 3. Barra inferior de leyenda (PK, FK, UQ, NN + relaciones)
      const fy = diagramH;
      ctx.fillStyle = esClaro ? "#ffffff" : "#0f172a";
      ctx.fillRect(0, fy, totalW, footerH);
      ctx.strokeStyle = esClaro ? "#cbd5e1" : "#1e293b";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, fy + 0.5);
      ctx.lineTo(totalW, fy + 0.5);
      ctx.stroke();

      // Fila 1 de la leyenda: título del MER + significado de badges
      ctx.fillStyle = esClaro ? "#0f172a" : "#f8fafc";
      ctx.font = "700 11.5px Segoe UI, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(`Blood DBMS · MER: ${etiqueta} (${tablasMer.length} tablas · ${relaciones.length} relaciones)`, 22, fy + 24);

      let lx = 22;
      const ly = fy + 48;
      const itemsLeyenda = [
        { code: "PK", desc: "Primary Key", bg: esClaro ? "#fef3c7" : "rgba(251,191,36,0.22)", fg: esClaro ? "#92400e" : "#fcd34d" },
        { code: "FK", desc: "Foreign Key", bg: esClaro ? "#dcfce7" : "rgba(34,197,94,0.22)", fg: esClaro ? "#166534" : "#86efac" },
        { code: "UQ", desc: "Unique", bg: esClaro ? "#dbeafe" : "rgba(59,130,246,0.24)", fg: esClaro ? "#1d4ed8" : "#93c5fd" },
        { code: "NN", desc: "Not Null", bg: esClaro ? "#f1f5f9" : "rgba(148,163,184,0.2)", fg: esClaro ? "#475569" : "#cbd5e1" }
      ];
      itemsLeyenda.forEach(item => {
        lx += drawBadge(lx, ly - 1, item.code, item.bg, item.fg);
        ctx.fillStyle = esClaro ? "#475569" : "#94a3b8";
        ctx.font = "500 11px Segoe UI, sans-serif";
        ctx.textAlign = "left";
        ctx.fillText(item.desc, lx + 2, ly);
        lx += ctx.measureText(item.desc).width + 18;
      });

      // Fila 2+: detalle de relaciones FK
      if (relaciones.length > 0) {
        const colW = Math.floor((totalW - 44) / 2);
        relaciones.forEach((rel, idx) => {
          const est = obtenerEstiloRelacion(rel);
          const colIdx = idx % 2;
          const rowIdx = Math.floor(idx / 2);
          const rx = 22 + colIdx * colW;
          const ry = fy + 72 + rowIdx * 22;
          ctx.fillStyle = esClaro ? "#334155" : "#cbd5e1";
          ctx.font = "500 11px Consolas, monospace";
          ctx.textAlign = "left";
          const txt = `${rel.toTable}.${rel.toCol}  ${est.label}  ${rel.fromTable}.${rel.fromCol}`;
          ctx.fillText(txt, rx, ry);
        });
      }

      const slug = etiqueta.toLowerCase().replace(/[^a-z0-9_-]+/g, "_");
      const a = document.createElement("a");
      a.download = `diagrama_${slug}.png`;
      a.href = canvas.toDataURL("image/png");
      document.body.appendChild(a);
      a.click();
      a.remove();
      setStatus(`Diagrama exportado como diagrama_${slug}.png`, "ok");
    }

    async function renderDiagramaER(recargarMetadatos) {
      const nodesBox = document.getElementById("er-nodes");
      const svg = document.getElementById("er-svg");
      const relLista = document.getElementById("er-relaciones-lista");
      if (!nodesBox || !svg) return;

      if (recargarMetadatos) {
        for (const t of tablasActuales) {
          try { await cargarColumnasDeTabla(t.nombre); } catch (_) {}
        }
        renderTablas();
      }

      const { etiqueta, tablas: tablasMer } = obtenerTablasDelMerActual();
      poblarSelectorMerSuper();

      if (tablasMer.length === 0) {
        nodesBox.innerHTML = `<div class="empty">La Super Tabla <strong>${esc(etiqueta)}</strong> aún no tiene tablas para mostrar en su MER.</div>`;
        svg.innerHTML = "";
        relLista.textContent = "";
        return;
      }

      const colGap = 310;
      const rowGap = 250;
      const porFila = 3;

      tablasMer.forEach((t, idx) => {
        if (!posicionesDiagrama[t.nombre]) {
          posicionesDiagrama[t.nombre] = {
            x: 34 + (idx % porFila) * colGap,
            y: 34 + Math.floor(idx / porFila) * rowGap
          };
        }
      });

      nodesBox.innerHTML = tablasMer.map(t => {
        const pos = posicionesDiagrama[t.nombre];
        const cols = columnasPorTabla[t.nombre] || [];
        const st = obtenerSuperDeTabla(t.nombre);
        const bordeEstilo = st ? `border-color:${st.color};box-shadow:0 0 0 1px ${st.color}, 0 8px 22px rgba(0,0,0,0.35);` : "";
        const pillGrupo = st ? `<span class="er-group-pill" style="background:${st.color};">${esc(st.nombre)}</span>` : "";
        return `
          <div class="er-node" data-table="${esc(t.nombre)}" style="left:${pos.x}px;top:${pos.y}px;${bordeEstilo}">
            <div class="er-node-head" onmousedown="iniciarArrastreNodo(event, '${esc(t.nombre)}')">
              <span>${esc(t.nombre)}${pillGrupo}</span>
              <span style="font-size:0.72rem;opacity:0.75;">${cols.length} cols</span>
            </div>
            <div class="er-node-body">
              ${cols.map(c => `
                <div class="er-col" data-table="${esc(t.nombre)}" data-col="${esc(c.name)}"
                     onmousedown="iniciarArrastreFk(event, '${esc(t.nombre)}', '${esc(c.name)}')"
                     title="Arrastra hacia otra columna para crear una llave foránea">
                  <span style="display:inline-flex;align-items:center;"><span class="er-port"></span>${esc(c.name)}${c.pk ? '<span class="col-badge b-pk">PK</span>' : ""}${c.fk ? '<span class="col-badge b-fk">FK</span>' : ""}${c.unique && !c.pk ? '<span class="col-badge b-uq">UQ</span>' : ""}</span>
                  <span class="col-type">${esc(c.type || "NULL")}</span>
                </div>`).join("")}
            </div>
          </div>`;
      }).join("");

      dibujarLineasDiagrama();
    }

    function dibujarLineasDiagrama() {
      const svg = document.getElementById("er-svg");
      const stage = document.getElementById("er-stage");
      const relLista = document.getElementById("er-relaciones-lista");
      if (!svg || !stage) return;

      const { etiqueta, tablas: tablasMer } = obtenerTablasDelMerActual();
      const nombresMer = new Set(tablasMer.map(t => t.nombre));
      const relaciones = [];
      tablasMer.forEach(t => {
        const fks = fksPorTabla[t.nombre] || [];
        fks.forEach(fk => {
          if (nombresMer.has(fk.toTable)) {
            relaciones.push({ fromTable: t.nombre, fromCol: fk.from, toTable: fk.toTable, toCol: fk.toCol, onDelete: fk.onDelete });
          }
        });
      });

      if (relaciones.length === 0) {
        svg.innerHTML = "";
        relLista.innerHTML = `MER de <strong>${esc(etiqueta)}</strong> · Sin relaciones todavía. Arrastra desde una columna hacia otra para crear una llave foránea.`;
        return;
      }

      const stageRect = stage.getBoundingClientRect();
      let paths = `
        <defs>
          <marker id="er-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#fb7185" />
          </marker>
        </defs>`;

      relaciones.forEach(rel => {
        const est = obtenerEstiloRelacion(rel);
        const origTable = est.dir === "hija_a_padre" ? rel.fromTable : rel.toTable;
        const origCol = est.dir === "hija_a_padre" ? rel.fromCol : rel.toCol;
        const destTable = est.dir === "hija_a_padre" ? rel.toTable : rel.fromTable;
        const destCol = est.dir === "hija_a_padre" ? rel.toCol : rel.fromCol;

        const origNode = document.querySelector(`.er-node[data-table="${CSS.escape(origTable)}"]`);
        const destNode = document.querySelector(`.er-node[data-table="${CSS.escape(destTable)}"]`);
        if (!origNode || !destNode) return;

        const origColEl = origNode.querySelector(`.er-col[data-col="${CSS.escape(origCol)}"]`) || origNode;
        const destColEl = destNode.querySelector(`.er-col[data-col="${CSS.escape(destCol)}"]`) || destNode;

        const or = origColEl.getBoundingClientRect();
        const dr = destColEl.getBoundingClientRect();
        const onr = origNode.getBoundingClientRect();
        const dnr = destNode.getBoundingClientRect();

        const origCenterX = onr.left + onr.width / 2;
        const destCenterX = dnr.left + dnr.width / 2;
        const haciaDerecha = destCenterX >= origCenterX;

        const x1 = (haciaDerecha ? onr.right : onr.left) - stageRect.left;
        const y1 = (or.top + or.height / 2) - stageRect.top;
        const x2 = (haciaDerecha ? dnr.left : dnr.right) - stageRect.left;
        const y2 = (dr.top + dr.height / 2) - stageRect.top;

        const dx = Math.max(55, Math.abs(x2 - x1) * 0.45);
        const cx1 = haciaDerecha ? x1 + dx : x1 - dx;
        const cx2 = haciaDerecha ? x2 - dx : x2 + dx;
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        const markerAttr = est.dir === "sin_flecha" ? "" : ' marker-end="url(#er-arrow)"';
        const pillW = Math.max(46, est.label.length * 7 + 16);
        const esClaro = document.body.classList.contains("light");
        const pillBg = esClaro ? "#ffffff" : "#0f172a";
        const pillTxt = esClaro ? "#9f1239" : "#fda4af";

        paths += `
          <path d="M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}"
                fill="none" stroke="#fb7185" stroke-width="2.2"${markerAttr} />
          <circle cx="${x1}" cy="${y1}" r="4" fill="#fcd34d" />
          ${est.dir === "sin_flecha" ? `<circle cx="${x2}" cy="${y2}" r="4" fill="#fcd34d" />` : ""}
          <g class="er-label-hit" onclick="abrirModalEditarCardinalidad('${esc(rel.fromTable)}','${esc(rel.fromCol)}','${esc(rel.toTable)}','${esc(rel.toCol)}')">
            <title>Clic para editar cardinalidad y dirección</title>
            <rect x="${mx - pillW / 2}" y="${my - 11}" width="${pillW}" height="20" rx="10" fill="${pillBg}" stroke="#334155" stroke-width="1" />
            <text x="${mx}" y="${my + 3}" fill="${pillTxt}" font-size="11" font-weight="600" font-family="Segoe UI, sans-serif" text-anchor="middle">${esc(est.label)}</text>
          </g>`;
      });

      svg.innerHTML = paths;
      relLista.innerHTML = `<div style="margin-bottom:4px;font-size:0.8rem;color:var(--muted);">Haz clic en cualquier etiqueta <strong>1 → N</strong> (en la línea o abajo) para cambiar su cardinalidad o dirección sin tocar tus datos:</div>` +
        relaciones.map(r => {
          const est = obtenerEstiloRelacion(r);
          return `<span class="rel-chip" onclick="abrirModalEditarCardinalidad('${esc(r.fromTable)}','${esc(r.fromCol)}','${esc(r.toTable)}','${esc(r.toCol)}')">
            <code>${esc(r.toTable)}.${esc(r.toCol)}</code>
            <strong style="color:#fb7185;">${esc(est.label)}</strong>
            <code>${esc(r.fromTable)}.${esc(r.fromCol)}</code>
            <span>✏️</span>
          </span>`;
        }).join("");
    }

    let arrastreActivo = null;
    let arrastreFk = null; // { fromTable, fromCol, x1, y1, curX, curY, targetEl }

    function iniciarArrastreNodo(e, nombre) {
      const node = document.querySelector(`.er-node[data-table="${CSS.escape(nombre)}"]`);
      if (!node) return;
      arrastreActivo = {
        nombre,
        node,
        startX: e.clientX,
        startY: e.clientY,
        origX: posicionesDiagrama[nombre].x,
        origY: posicionesDiagrama[nombre].y
      };
    }

    function iniciarArrastreFk(e, fromTable, fromCol) {
      e.stopPropagation();
      e.preventDefault();
      const stage = document.getElementById("er-stage");
      const colEl = e.currentTarget;
      if (!stage || !colEl) return;
      const sr = stage.getBoundingClientRect();
      const cr = colEl.getBoundingClientRect();
      arrastreFk = {
        fromTable,
        fromCol,
        x1: (cr.left + cr.width / 2) - sr.left,
        y1: (cr.top + cr.height / 2) - sr.top,
        curX: e.clientX - sr.left,
        curY: e.clientY - sr.top,
        targetEl: null
      };
      dibujarLineaTemporalFk();
    }

    function dibujarLineaTemporalFk() {
      const svg = document.getElementById("er-svg");
      if (!svg) return;
      const prev = document.getElementById("er-temp-fk-line");
      if (prev) prev.remove();
      if (!arrastreFk) return;

      const { x1, y1, curX, curY } = arrastreFk;
      const dx = Math.max(45, Math.abs(curX - x1) * 0.4);
      const haciaDer = curX >= x1;
      const cx1 = haciaDer ? x1 + dx : x1 - dx;
      const cx2 = haciaDer ? curX - dx : curX + dx;

      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.id = "er-temp-fk-line";
      path.setAttribute("d", `M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${curY}, ${curX} ${curY}`);
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", "#4ade80");
      path.setAttribute("stroke-width", "2.5");
      path.setAttribute("stroke-dasharray", "6 4");
      svg.appendChild(path);
    }

    function abrirModalConfirmarFkArrastre(fromTable, fromCol, toTable, toCol) {
      abrirModal({
        titulo: "Crear relación (Llave foránea)",
        bodyHtml: `
          <div style="font-size:0.92rem;line-height:1.5;">
            ¿Crear llave foránea conectando:<br>
            <strong style="color:#86efac;">${esc(fromTable)}.${esc(fromCol)}</strong> (FK)
            &nbsp;→&nbsp;
            <strong style="color:#fcd34d;">${esc(toTable)}.${esc(toCol)}</strong>?
          </div>
          <div class="field">
            <label for="m-fk-ondelete">Al borrar en "${esc(toTable)}" (ON DELETE)</label>
            <select id="m-fk-ondelete" style="width:100%;">
              <option value="NO ACTION">NO ACTION (por defecto)</option>
              <option value="RESTRICT">RESTRICT (bloquear borrado si hay registros)</option>
              <option value="CASCADE">CASCADE (borrar también los registros relacionados)</option>
              <option value="SET NULL">SET NULL (dejar vacío)</option>
            </select>
          </div>`,
        footHtml: `
          <button class="btn-ghost" onclick="cerrarModal()">Cancelar</button>
          <button class="btn-ok" onclick="aplicarFkPorArrastre('${esc(fromTable)}', '${esc(fromCol)}', '${esc(toTable)}', '${esc(toCol)}')">Crear llave foránea</button>`
      });
    }

    async function aplicarFkPorArrastre(fromTable, fromCol, toTable, toCol) {
      const onDelete = document.getElementById("m-fk-ondelete").value || "NO ACTION";
      cerrarModal();

      if (!columnasPorTabla[fromTable]) {
        try { await cargarColumnasDeTabla(fromTable); } catch (_) {}
      }
      const cols = columnasPorTabla[fromTable] || [];
      const info = tablasActuales.find(t => t.nombre === fromTable);
      const sqlOrig = info ? info.definicion : "";
      const fks = [...(fksPorTabla[fromTable] || [])];

      if (fks.some(f => f.from === fromCol && f.toTable === toTable && f.toCol === toCol)) {
        setStatus("Esa llave foránea ya existe.", "err");
        return;
      }
      fks.push({ from: fromCol, toTable, toCol, onDelete });

      const tmp = `${fromTable}__fk_${Date.now()}`;
      const defs = cols.map(c => {
        const tip = c.type || "TEXT";
        let line = `  "${c.name}" ${tip}`;
        if (c.pk) {
          line += " PRIMARY KEY";
          if (/AUTOINCREMENT/i.test(sqlOrig) && tip.toUpperCase().includes("INT")) line += " AUTOINCREMENT";
        } else {
          if (c.notnull) line += " NOT NULL";
          if (c.unique) line += " UNIQUE";
        }
        return line;
      });
      fks.forEach(fk => {
        let fkLine = `  FOREIGN KEY ("${fk.from}") REFERENCES "${fk.toTable}"("${fk.toCol}")`;
        if (fk.onDelete && fk.onDelete !== "NO ACTION") fkLine += ` ON DELETE ${fk.onDelete}`;
        defs.push(fkLine);
      });

      const colList = cols.map(c => `"${c.name}"`).join(", ");
      const script = [
        "PRAGMA foreign_keys = OFF;",
        `CREATE TABLE "${tmp}" (\n${defs.join(",\n")}\n);`,
        `INSERT INTO "${tmp}" (${colList}) SELECT ${colList} FROM "${fromTable}";`,
        `DROP TABLE "${fromTable}";`,
        `ALTER TABLE "${tmp}" RENAME TO "${fromTable}";`,
        "PRAGMA foreign_keys = ON;"
      ].join("\n");

      try {
        await apiQuery(script, "script");
        delete columnasPorTabla[fromTable];
        setStatus(`Llave foránea creada: ${fromTable}.${fromCol} → ${toTable}.${toCol}`, "ok");
        await cargarTablas(fromTable);
        await renderDiagramaER(true);
      } catch (err) {
        setStatus("No se pudo crear la llave foránea: " + err.message, "err");
      }
    }

    window.addEventListener("mousemove", (e) => {
      if (arrastreFk) {
        const stage = document.getElementById("er-stage");
        if (stage) {
          const sr = stage.getBoundingClientRect();
          arrastreFk.curX = e.clientX - sr.left;
          arrastreFk.curY = e.clientY - sr.top;
          dibujarLineaTemporalFk();
        }
        if (arrastreFk.targetEl) {
          arrastreFk.targetEl.classList.remove("fk-drop-target");
          arrastreFk.targetEl = null;
        }
        const el = document.elementFromPoint(e.clientX, e.clientY);
        const colEl = el ? el.closest(".er-col") : null;
        if (colEl && colEl.dataset.table && colEl.dataset.table !== arrastreFk.fromTable) {
          colEl.classList.add("fk-drop-target");
          arrastreFk.targetEl = colEl;
        }
        return;
      }
      if (!arrastreActivo) return;
      const nx = Math.max(10, arrastreActivo.origX + (e.clientX - arrastreActivo.startX));
      const ny = Math.max(10, arrastreActivo.origY + (e.clientY - arrastreActivo.startY));
      posicionesDiagrama[arrastreActivo.nombre] = { x: nx, y: ny };
      arrastreActivo.node.style.left = nx + "px";
      arrastreActivo.node.style.top = ny + "px";
      dibujarLineasDiagrama();
    });

    window.addEventListener("mouseup", () => {
      if (arrastreFk) {
        const fk = arrastreFk;
        arrastreFk = null;
        const prev = document.getElementById("er-temp-fk-line");
        if (prev) prev.remove();
        if (fk.targetEl) {
          fk.targetEl.classList.remove("fk-drop-target");
          const toTable = fk.targetEl.dataset.table;
          const toCol = fk.targetEl.dataset.col;
          if (toTable && toCol && toTable !== fk.fromTable) {
            abrirModalConfirmarFkArrastre(fk.fromTable, fk.fromCol, toTable, toCol);
          }
        }
        return;
      }
      if (arrastreActivo) {
        guardarPosicionesDiagramaStorage();
        arrastreActivo = null;
      }
    });

    /* ========= EXPORTAR SUPER TABLA O TABLA INDIVIDUAL (.db, .xls, .csv, .sql, .json) ========= */
    let modoExportar = "super";

    function poblarSelectorExportar() {
      actualizarInfoExportar();
    }

    function obtenerScopeExportar() {
      if (superSeleccionadaId) {
        const st = superTablas.find(s => s.id === superSeleccionadaId);
        if (st) {
          const setSt = new Set(st.tablas || []);
          return {
            esTabla: false,
            nombre: st.nombre,
            etiqueta: st.nombre,
            tablas: tablasActuales.filter(t => setSt.has(t.nombre))
          };
        }
      }
      if (tablaSeleccionada) {
        const t = tablasActuales.find(x => x.nombre === tablaSeleccionada);
        if (t) {
          return { esTabla: true, nombre: t.nombre, etiqueta: t.nombre, tablas: [t] };
        }
      }
      return { esTabla: true, nombre: "tabla", etiqueta: "Sin selección", tablas: [] };
    }

    function actualizarInfoExportar() {
      const info = obtenerScopeExportar();
      const tit = document.getElementById("exportar-titulo");
      const sub = document.getElementById("exportar-subtitulo");
      const en = idiomaActual === "en";
      if (info.esTabla) {
        if (tit) tit.textContent = info.tablas.length > 0
          ? (en ? `Export table "${info.etiqueta}"` : `Exportar tabla "${info.etiqueta}"`)
          : (en ? "Select a table or Super Table" : "Selecciona una tabla o Super Tabla");
        if (sub) {
          sub.textContent = info.tablas.length > 0
            ? (en ? `Exports only the data and schema of table "${info.etiqueta}".` : `Exportará únicamente los datos y estructura de la tabla "${info.etiqueta}".`)
            : (en ? "Click a table or Super Table on the left sidebar to export it." : "Haz clic en una tabla o Super Tabla en el panel izquierdo para exportarla.");
        }
      } else {
        if (tit) tit.textContent = en ? `Export Super Table "${info.etiqueta}"` : `Exportar Super Tabla "${info.etiqueta}"`;
        if (sub) {
          const lista = info.tablas.map(t => t.nombre).join(", ");
          sub.textContent = info.tablas.length > 0
            ? (en ? `Includes ${info.tablas.length} table(s): ${lista}.` : `Incluye ${info.tablas.length} tabla(s): ${lista}.`)
            : (en ? "This Super Table has no tables yet." : "Esta Super Tabla no tiene tablas todavía.");
        }
      }
    }

    function descargarArchivo(nombreArchivo, contenido, mime) {
      const blob = new Blob([contenido], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = nombreArchivo;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }

    async function recolectarDatosSuperTabla(tablasGrupo) {
      const resultado = [];
      for (const t of tablasGrupo) {
        const colsMeta = columnasPorTabla[t.nombre] || await cargarColumnasDeTabla(t.nombre);
        const q = await apiQuery(`SELECT * FROM "${t.nombre}" ORDER BY rowid ASC`, "query");
        resultado.push({
          nombre: t.nombre,
          definicion: t.definicion || "",
          colsMeta,
          columnas: q.columnas || [],
          filas: q.filas || []
        });
      }
      return resultado;
    }

    function construirScriptSqlGrupo(paquete, incluirMeta = false) {
      const partes = ["PRAGMA foreign_keys = OFF;"];
      paquete.forEach(t => {
        if (t.definicion) partes.push(t.definicion + ";");
      });
      paquete.forEach(t => {
        t.filas.forEach(f => {
          const vals = f.map((v, i) => {
            if (v === "NULL") return "NULL";
            const tipo = t.colsMeta[i] ? t.colsMeta[i].type : "TEXT";
            return escSqlValor(v, tipo);
          });
          partes.push(`INSERT INTO "${t.nombre}" (${t.columnas.map(c => `"${c}"`).join(", ")}) VALUES (${vals.join(", ")});`);
        });
      });
      if (incluirMeta) {
        const nombresExp = new Set(paquete.map(t => t.nombre));
        const supersExp = superTablas
          .map(st => ({ ...st, tablas: (st.tablas || []).filter(n => nombresExp.has(n)) }))
          .filter(st => st.tablas.length > 0);
        const posExp = {};
        nombresExp.forEach(n => { if (posicionesDiagrama[n]) posExp[n] = posicionesDiagrama[n]; });
        const metaJson = JSON.stringify({
          superTablas: supersExp,
          posicionesDiagrama: posExp,
          ordenTablasSueltas: ordenTablasSueltas.filter(n => nombresExp.has(n)),
          estilosRelacionesER
        }).replace(/'/g, "''");
        partes.push(`CREATE TABLE IF NOT EXISTS "_blood_studio_meta" (clave TEXT PRIMARY KEY, valor TEXT);`);
        partes.push(`INSERT OR REPLACE INTO "_blood_studio_meta" (clave, valor) VALUES ('estado', '${metaJson}');`);
      }
      partes.push("PRAGMA foreign_keys = ON;");
      return partes.join("\n");
    }

    async function exportarSuperTabla(formato) {
      const { nombre, etiqueta, tablas: tablasGrupo } = obtenerScopeExportar();
      if (tablasGrupo.length === 0) {
        setStatus(`La Super Tabla "${etiqueta}" no tiene tablas para exportar.`, "err");
        return;
      }
      const slug = nombre.toLowerCase().replace(/[^a-z0-9_-]+/g, "_") || "supertabla";
      setStatus(`Recopilando todas las tablas de "${etiqueta}"...`, "");

      try {
        const paquete = await recolectarDatosSuperTabla(tablasGrupo);
        const totalFilas = paquete.reduce((acc, t) => acc + t.filas.length, 0);

        if (formato === "sql") {
          const script = construirScriptSqlGrupo(paquete);
          descargarArchivo(`${slug}.sql`, script, "application/sql;charset=utf-8");
          setStatus(`Exportado ${slug}.sql (${paquete.length} tablas, ${totalFilas} filas).`, "ok");
        } else if (formato === "json") {
          const tablasObj = {};
          paquete.forEach(t => {
            tablasObj[t.nombre] = t.filas.map(f => {
              const o = {};
              t.columnas.forEach((c, i) => o[c] = f[i] === "NULL" ? null : f[i]);
              return o;
            });
          });
          const payload = { super_tabla: etiqueta, tablas: tablasObj };
          descargarArchivo(`${slug}.json`, JSON.stringify(payload, null, 2), "application/json;charset=utf-8");
          setStatus(`Exportado ${slug}.json (${paquete.length} tablas, ${totalFilas} filas).`, "ok");
        } else if (formato === "csv") {
          const escCsv = v => {
            if (v === "NULL" || v === null || v === undefined) return "";
            const s = String(v);
            if (/[",\r\n;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
            return s;
          };
          paquete.forEach(t => {
            const lineas = [
              t.columnas.map(escCsv).join(","),
              ...t.filas.map(f => f.map(escCsv).join(","))
            ];
            const tSlug = t.nombre.toLowerCase().replace(/[^a-z0-9_-]+/g, "_") || "tabla";
            descargarArchivo(`${tSlug}.csv`, "\uFEFF" + lineas.join("\r\n"), "text/csv;charset=utf-8");
          });
          setStatus(`Exportado CSV (${paquete.length} archivo(s), ${totalFilas} filas).`, "ok");
        } else if (formato === "excel") {
          // Generar libro real de Excel (SpreadsheetML XML) con una pestaña por cada tabla
          const xmlEsc = s => String(s === "NULL" || s === null || s === undefined ? "" : s)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
          const nombresUsados = new Set();
          const nombreHoja = raw => {
            let clean = String(raw || "Tabla").replace(/[\[\]\*\/\\\?\:]/g, "_").slice(0, 28) || "Tabla";
            let final = clean, k = 2;
            while (nombresUsados.has(final.toLowerCase())) { final = `${clean}_${k++}`.slice(0, 31); }
            nombresUsados.add(final.toLowerCase());
            return final;
          };

          const hojasXml = paquete.map(t => {
            const sheetName = xmlEsc(nombreHoja(t.nombre));
            const headRow = `<Row>${t.columnas.map(c => `<Cell ss:StyleID="sHead"><Data ss:Type="String">${xmlEsc(c)}</Data></Cell>`).join("")}</Row>`;
            const dataRows = t.filas.map(f => `<Row>${f.map((v, i) => {
              if (v === "NULL" || v === null || v === undefined || v === "") {
                return `<Cell><Data ss:Type="String"></Data></Cell>`;
              }
              const tipoMeta = (t.colsMeta[i] ? t.colsMeta[i].type : "").toUpperCase();
              const esNum = (tipoMeta.includes("INT") || tipoMeta.includes("REAL") || tipoMeta.includes("NUM")) && !isNaN(Number(v));
              return esNum
                ? `<Cell><Data ss:Type="Number">${Number(v)}</Data></Cell>`
                : `<Cell><Data ss:Type="String">${xmlEsc(v)}</Data></Cell>`;
            }).join("")}</Row>`).join("\n");
            return `  <Worksheet ss:Name="${sheetName}">\n    <Table>\n      ${headRow}\n      ${dataRows}\n    </Table>\n  </Worksheet>`;
          }).join("\n");

          const excelXml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Default" ss:Name="Normal">
   <Font ss:FontName="Calibri" ss:Size="11"/>
  </Style>
  <Style ss:ID="sHead">
   <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#1E293B" ss:Pattern="Solid"/>
  </Style>
 </Styles>
${hojasXml}
</Workbook>`;
          descargarArchivo(`${slug}.xls`, excelXml, "application/vnd.ms-excel;charset=utf-8");
          setStatus(`Exportado ${slug}.xls (${paquete.length} hojas de Excel, ${totalFilas} filas).`, "ok");
        } else if (formato === "db") {
          // El backend construye el .db temporal (con metadatos de Super Tablas embebidos), lo envía y borra el temporal
          const script = construirScriptSqlGrupo(paquete, true);
          const rDown = await fetch("/api/exportar-super-db", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ script })
          });
          if (!rDown.ok) throw new Error("No se pudo construir o descargar el archivo .db");
          const blob = await rDown.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `${slug}.db`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
          setStatus(`Exportado ${slug}.db (${paquete.length} tablas, ${totalFilas} filas).`, "ok");
        }
      } catch (err) {
        setStatus("Error al exportar Super Tabla: " + err.message, "err");
      }
    }

    /* ========= DUPLICAR Y COPIAR FILA (ESTILO PHPMYADMIN / PGADMIN) ========= */
    async function duplicarFilaPorRowid(rowid) {
      if (!tablaSeleccionada) return;
      const fila = (datosTablaActual.filas || []).find(f => String(f[0]) === String(rowid));
      if (!fila) return;
      const colsVisibles = datosTablaActual.columnas.slice(1);
      const celdas = fila.slice(1);

      const camposEditables = [];
      let tieneUnica = false;
      colsVisibles.forEach((colName, ci) => {
        const meta = columnasTablaActual.find(c => c.name === colName);
        if (!meta) return;
        const esPkAuto = meta.pk && (meta.type || "").toUpperCase().includes("INT");
        if (esPkAuto) return;
        const v = celdas[ci];
        if (typeof v === "string" && v.startsWith("<BLOB ") && v.endsWith(" bytes>")) return;
        if (meta.unique || meta.pk) tieneUnica = true;
        const esNull = v === "NULL" || v === null || v === undefined;
        const tipo = (meta.type || "NULL").toUpperCase();
        camposEditables.push({
          columna: colName,
          tipo,
          valor: esNull ? "" : String(v),
          es_null: esNull,
          unique: !!(meta.unique || meta.pk),
          vacio_es_texto: !esNull && tipo.includes("TEXT")
        });
      });

      // Si hay columnas UNIQUE (ej. cédula o correo), abrir modal pre-rellenado como en phpMyAdmin
      if (tieneUnica) {
        abrirModal({
          titulo: `Duplicar fila en "${tablaSeleccionada}"`,
          bodyHtml: `
            <p style="margin:0 0 10px 0;font-size:0.84rem;color:var(--muted);">
              Esta tabla tiene campos <strong>UNIQUE</strong>. Cambia el valor único y guarda el duplicado:
            </p>
            ${camposEditables.map((c, idx) => `
              <div class="field">
                <label for="dup-val-${idx}">
                  ${esc(c.columna)}
                  <span>${esc(c.tipo)}${c.unique ? ' · <strong style="color:#60a5fa;">UNIQUE (cambia este valor)</strong>' : ""}</span>
                </label>
                <input id="dup-val-${idx}" type="text" value="${esc(c.unique ? "" : c.valor)}" placeholder="${c.unique ? `Nuevo valor único (antes: ${esc(c.valor)})` : ""}" onkeydown="if(event.key==='Enter')confirmarDuplicarFilaModal()">
              </div>`).join("")}`,
          footHtml: `
            <button class="btn-ghost" onclick="cerrarModal()">Cancelar</button>
            <button class="btn-ok" onclick="confirmarDuplicarFilaModal()">Guardar duplicado</button>`,
          onOpen: () => {
            const firstUq = camposEditables.findIndex(c => c.unique);
            const el = document.getElementById(`dup-val-${firstUq >= 0 ? firstUq : 0}`);
            if (el) el.focus();
          }
        });
        window._dupCamposActual = camposEditables;
        return;
      }

      await enviarInsercionDuplicada(camposEditables);
    }

    async function confirmarDuplicarFilaModal() {
      const base = window._dupCamposActual || [];
      const campos = base.map((c, idx) => {
        const el = document.getElementById(`dup-val-${idx}`);
        const val = el ? el.value : c.valor;
        const esNull = !val && c.es_null;
        return {
          columna: c.columna,
          tipo: c.tipo,
          valor: val,
          es_null: esNull,
          vacio_es_texto: !esNull && c.tipo.includes("TEXT")
        };
      });
      cerrarModal();
      await enviarInsercionDuplicada(campos);
    }

    async function enviarInsercionDuplicada(campos) {
      try {
        const res = await fetch("/api/fila/insertar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ db_path: dbInput.value.trim(), tabla: tablaSeleccionada, campos })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.message || "No se pudo duplicar la fila");
        setStatus(`Fila duplicada en "${tablaSeleccionada}".`, "ok");
        await cargarPaginaDesdeServidor();
      } catch (err) {
        setStatus("No se pudo duplicar: " + err.message, "err");
      }
    }

    function abrirModalCopiarFila(rowid) {
      if (!tablaSeleccionada) return;
      const fila = (datosTablaActual.filas || []).find(f => String(f[0]) === String(rowid));
      if (!fila) return;
      const colsVisibles = datosTablaActual.columnas.slice(1);
      const celdas = fila.slice(1);

      const valsSql = celdas.map((v, i) => {
        if (v === "NULL") return "NULL";
        const meta = columnasTablaActual.find(c => c.name === colsVisibles[i]);
        return escSqlValor(v, meta ? meta.type : "TEXT");
      });
      const insertSql = `INSERT INTO "${tablaSeleccionada}" (${colsVisibles.map(c => `"${c}"`).join(", ")}) VALUES (${valsSql.join(", ")});`;
      const objJson = {};
      colsVisibles.forEach((c, i) => { objJson[c] = celdas[i] === "NULL" ? null : celdas[i]; });
      const textoJson = JSON.stringify(objJson, null, 2);

      abrirModal({
        titulo: `Copiar fila #${rowid} de "${tablaSeleccionada}"`,
        wide: true,
        bodyHtml: `
          <div class="field">
            <label>SQL INSERT</label>
            <textarea id="copy-row-sql" style="width:100%;height:78px;font-family:Consolas,monospace;font-size:0.8rem;" readonly>${esc(insertSql)}</textarea>
          </div>
          <div class="field">
            <label>JSON</label>
            <textarea id="copy-row-json" style="width:100%;height:130px;font-family:Consolas,monospace;font-size:0.8rem;" readonly>${esc(textoJson)}</textarea>
          </div>`,
        footHtml: `
          <button class="btn-ghost" onclick="cerrarModal()">Cerrar</button>
          <button class="btn-ghost" onclick="copiarDesdeId('copy-row-json','JSON')">Copiar JSON</button>
          <button class="btn-ok" onclick="copiarDesdeId('copy-row-sql','SQL INSERT')">Copiar SQL</button>`
      });
    }

    async function copiarDesdeId(elId, etiqueta) {
      const el = document.getElementById(elId);
      if (!el) return;
      try {
        await navigator.clipboard.writeText(el.value);
      } catch (_) {
        el.select();
        document.execCommand("copy");
      }
      setStatus(`${etiqueta} copiado al portapapeles.`, "ok");
    }

    /* ========= IMPORTAR .SQL Y .CSV ========= */
    async function importarArchivoSql(input) {
      const file = input.files && input.files[0];
      if (!file) return;
      setStatus(`Ejecutando script SQL "${file.name}"...`, "");
      try {
        const script = await file.text();
        if (!script.trim()) throw new Error("El archivo SQL está vacío.");
        await apiQuery(script, "script");
        setStatus(`Script "${file.name}" ejecutado correctamente.`, "ok");
        await cargarTablas(tablaSeleccionada);
      } catch (err) {
        setStatus("Error al importar SQL: " + err.message, "err");
      } finally {
        input.value = "";
      }
    }

    function parsearCsv(texto, sep) {
      const filas = [];
      let fila = [];
      let campo = "";
      let enComillas = false;
      for (let i = 0; i < texto.length; i++) {
        const ch = texto[i];
        const sig = texto[i + 1];
        if (enComillas) {
          if (ch === '"' && sig === '"') { campo += '"'; i++; }
          else if (ch === '"') enComillas = false;
          else campo += ch;
        } else {
          if (ch === '"') enComillas = true;
          else if (ch === sep) { fila.push(campo); campo = ""; }
          else if (ch === "\r" && sig === "\n") { fila.push(campo); filas.push(fila); fila = []; campo = ""; i++; }
          else if (ch === "\n" || ch === "\r") { fila.push(campo); filas.push(fila); fila = []; campo = ""; }
          else campo += ch;
        }
      }
      if (campo !== "" || fila.length > 0) {
        fila.push(campo);
        filas.push(fila);
      }
      return filas.filter(r => r.some(c => c.trim() !== ""));
    }

    async function importarCsvATablaActual() {
      if (!tablaSeleccionada) return;
      const inp = document.getElementById("csv-file-input");
      const file = inp && inp.files && inp.files[0];
      if (!file) {
        setStatus("Elige primero un archivo .csv.", "err");
        return;
      }
      const sepSel = document.getElementById("csv-sep").value;
      const tieneHeader = document.getElementById("csv-tiene-header").checked;
      try {
        const raw = (await file.text()).replace(/^\uFEFF/, "");
        const primeraLinea = raw.split(/\r?\n/)[0] || "";
        const sep = sepSel === "auto"
          ? ((primeraLinea.split(";").length > primeraLinea.split(",").length) ? ";" : ",")
          : sepSel;
        const rows = parsearCsv(raw, sep);
        if (rows.length === 0) throw new Error("El archivo CSV no contiene filas.");

        const colsTablaMap = new Map(columnasTablaActual.map(c => [c.name.toLowerCase(), c]));
        let colsDestino = [];
        let inicioDatos = 0;

        if (tieneHeader) {
          const headers = rows[0].map(h => h.trim());
          inicioDatos = 1;
          colsDestino = headers.map(h => colsTablaMap.get(h.toLowerCase()) || null);
          if (colsDestino.every(c => !c)) {
            // Si los encabezados no coinciden por nombre, mapear por posición (saltando PK auto)
            const editables = columnasTablaActual.filter(c => !(c.pk && (c.type || "").toUpperCase().includes("INT")));
            colsDestino = headers.map((_, idx) => editables[idx] || null);
          }
        } else {
          const editables = columnasTablaActual.filter(c => !(c.pk && (c.type || "").toUpperCase().includes("INT")));
          colsDestino = rows[0].map((_, idx) => editables[idx] || null);
        }

        const indicesValidos = colsDestino.map((c, idx) => c ? idx : -1).filter(i => i >= 0);
        if (indicesValidos.length === 0) throw new Error("Ninguna columna del CSV coincide con la tabla.");

        const colNamesSql = indicesValidos.map(i => `"${colsDestino[i].name}"`).join(", ");
        const datos = rows.slice(inicioDatos);
        if (datos.length === 0) throw new Error("El CSV solo tenía encabezados y ninguna fila de datos.");

        setStatus(`Importando ${datos.length} fila(s) desde "${file.name}"...`, "");
        const loteTx = 2000;
        let insertadas = 0;
        for (let off = 0; off < datos.length; off += loteTx) {
          const fin = Math.min(off + loteTx, datos.length);
          const stmts = ["BEGIN TRANSACTION;"];
          for (let r = off; r < fin; r++) {
            const vals = indicesValidos.map(ci => {
              const rawVal = datos[r][ci] !== undefined ? datos[r][ci].trim() : "";
              if (rawVal === "" || rawVal.toUpperCase() === "NULL") return "NULL";
              return escSqlValor(rawVal, colsDestino[ci].type || "TEXT");
            });
            stmts.push(`INSERT INTO "${tablaSeleccionada}" (${colNamesSql}) VALUES (${vals.join(", ")});`);
          }
          stmts.push("COMMIT;");
          await apiQuery(stmts.join("\n"), "script");
          insertadas = fin;
        }
        inp.value = "";
        setStatus(`¡Listo! Se importaron ${insertadas} fila(s) desde "${file.name}" a "${tablaSeleccionada}".`, "ok");
        await cargarPaginaDesdeServidor();
        irAPestana("examinar");
      } catch (err) {
        setStatus("Error al importar CSV: " + err.message, "err");
      }
    }

    /* ========= MANTENIMIENTO Y ESTADÍSTICAS DE LA BD ========= */
    function formatearTamanoBytes(bytes) {
      if (bytes < 1024) return `${bytes} B`;
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
      return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    }

    async function abrirModalMantenimiento() {
      abrirModal({
        titulo: tr("Mantenimiento y estadísticas de la base de datos", "Database Maintenance & Statistics"),
        wide: true,
        bodyHtml: `<div class="empty">${tr("Analizando base de datos...", "Analyzing database...")}</div>`,
        footHtml: `<button class="btn-ghost" onclick="cerrarModal()">${tr("Cerrar", "Close")}</button>`
      });
      try {
        const res = await fetch("/api/db/info", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ db_path: dbInput.value.trim() })
        });
        const info = await res.json();
        if (!res.ok || !info.ok) throw new Error(info.message || "No se pudo leer información de la BD");

        // Conteo de filas por tabla
        const conteos = [];
        for (const t of tablasActuales) {
          try {
            const q = await apiQuery(`SELECT COUNT(*) FROM "${t.nombre}"`, "query");
            const n = (q.filas && q.filas[0] && q.filas[0][0]) ? Number(q.filas[0][0]) : 0;
            conteos.push({ nombre: t.nombre, filas: n });
          } catch (_) {
            conteos.push({ nombre: t.nombre, filas: 0 });
          }
        }

        const totalFilas = conteos.reduce((a, b) => a + b.filas, 0);
        const okInt = String(info.integridad || "").toLowerCase() === "ok";

        document.getElementById("modal-body").innerHTML = `
          <div class="stats-grid">
            <div class="stat-card"><div class="stat-label">${tr("Tamaño en disco", "Disk size")}</div><div class="stat-val">${esc(formatearTamanoBytes(info.tamano_bytes))}</div></div>
            <div class="stat-card"><div class="stat-label">${tr("Tablas / Filas", "Tables / Rows")}</div><div class="stat-val">${info.tablas} · ${totalFilas.toLocaleString()}</div></div>
            <div class="stat-card"><div class="stat-label">${tr("Vistas / Triggers", "Views / Triggers")}</div><div class="stat-val">${info.vistas} / ${info.triggers}</div></div>
            <div class="stat-card"><div class="stat-label">${tr("Índices", "Indexes")}</div><div class="stat-val">${info.indices}</div></div>
            <div class="stat-card"><div class="stat-label">${tr("Integridad", "Integrity")}</div><div class="stat-val" style="color:${okInt ? "#4ade80" : "#f87171"};">${esc(info.integridad)}</div></div>
            <div class="stat-card"><div class="stat-label">${tr("SQLite · Modo", "SQLite · Mode")}</div><div class="stat-val" style="font-size:0.9rem;">${esc(info.sqlite_version)} · ${esc(info.journal_mode)}</div></div>
          </div>

          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
            <button class="btn-ok" onclick="ejecutarMantenimiento('VACUUM')">${tr("Compactar BD (VACUUM)", "Compact DB (VACUUM)")}</button>
            <button class="btn-ghost" onclick="ejecutarMantenimiento('FK_CHECK')">${tr("Verificar llaves foráneas", "Check foreign keys")}</button>
            <button class="btn-ghost" onclick="ejecutarMantenimiento('INTEGRITY')">${tr("Verificar integridad completa", "Full integrity check")}</button>
          </div>
          <div id="mant-resultado" style="font-size:0.84rem;color:var(--muted);margin-bottom:10px;"></div>

          ${conteos.length > 0 ? `
          <div class="table-wrap" style="max-height:220px;">
            <table>
              <thead><tr><th>${tr("Tabla", "Table")}</th><th style="text-align:right;">${tr("Filas", "Rows")}</th></tr></thead>
              <tbody>
                ${conteos.map(c => `<tr><td><strong>${esc(c.nombre)}</strong></td><td style="text-align:right;font-family:monospace;">${c.filas.toLocaleString()}</td></tr>`).join("")}
              </tbody>
            </table>
          </div>` : ""}`;
      } catch (err) {
        document.getElementById("modal-body").innerHTML = `<div class="empty" style="color:#f87171;">${esc(err.message)}</div>`;
      }
    }

    async function ejecutarMantenimiento(accion) {
      const box = document.getElementById("mant-resultado");
      if (box) box.textContent = `${tr("Ejecutando", "Running")} ${accion}...`;
      const t0 = performance.now();
      try {
        if (accion === "VACUUM") {
          await apiQuery("VACUUM", "exec");
          const ms = (performance.now() - t0).toFixed(1);
          setStatus(tr(`VACUUM completado en ${ms} ms. Espacio compactado.`, `VACUUM completed in ${ms} ms. Space compacted.`), "ok");
          await abrirModalMantenimiento();
          const b2 = document.getElementById("mant-resultado");
          if (b2) b2.innerHTML = `<span style="color:#4ade80;">✓ ${tr("VACUUM completado en", "VACUUM completed in")} ${ms} ms.</span>`;
        } else if (accion === "FK_CHECK") {
          const q = await apiQuery("PRAGMA foreign_key_check;", "query");
          const ms = (performance.now() - t0).toFixed(1);
          const errs = (q.filas || []).length;
          if (errs === 0) {
            if (box) box.innerHTML = `<span style="color:#4ade80;">✓ ${tr("Todas las llaves foráneas son válidas (0 errores", "All foreign keys are valid (0 errors")} · ${ms} ms).</span>`;
            setStatus(tr(`Llaves foráneas verificadas sin errores (${ms} ms).`, `Foreign keys verified with 0 errors (${ms} ms).`), "ok");
          } else {
            if (box) box.innerHTML = `<span style="color:#f87171;">✕ ${tr(`Se encontraron ${errs} referencia(s) huérfana(s) en llaves foráneas`, `Found ${errs} orphaned foreign key reference(s)`)} (${ms} ms).</span>`;
          }
        } else if (accion === "INTEGRITY") {
          const q = await apiQuery("PRAGMA integrity_check;", "query");
          const ms = (performance.now() - t0).toFixed(1);
          const msgs = (q.filas || []).map(f => f[0]).join(" | ");
          const ok = msgs.toLowerCase() === "ok";
          if (box) box.innerHTML = `<span style="color:${ok ? "#4ade80" : "#f87171"};">${ok ? "✓" : "✕"} PRAGMA integrity_check (${ms} ms): ${esc(msgs)}</span>`;
        }
      } catch (err) {
        if (box) box.innerHTML = `<span style="color:#f87171;">Error: ${esc(err.message)}</span>`;
      }
    }

    /* ========= GESTOR VISUAL DE VISTAS, TRIGGERS E ÍNDICES ========= */
    let objetosBdCache = { views: [], triggers: [], indexes: [] };

    async function renderObjetosBD() {
      const cont = document.getElementById("objetos-contenedor");
      if (!cont) return;
      cont.innerHTML = '<div class="empty">Cargando Vistas, Triggers e Índices...</div>';
      try {
        const q = await apiQuery(
          "SELECT type, name, tbl_name, COALESCE(sql, '') FROM sqlite_master WHERE type IN ('view','trigger','index') AND name NOT LIKE 'sqlite_%' ORDER BY type, name",
          "query"
        );
        const views = [], triggers = [], indexes = [];
        (q.filas || []).forEach(f => {
          const item = { type: f[0], name: f[1], tbl_name: f[2], sql: f[3] };
          if (item.type === "view") views.push(item);
          else if (item.type === "trigger") triggers.push(item);
          else if (item.type === "index") indexes.push(item);
        });
        objetosBdCache = { views, triggers, indexes };
        renderTablas();

        const tablaVistas = views.length === 0
          ? `<div class="empty" style="padding:14px;">${tr("No hay vistas creadas todavía.", "No views created yet.")}</div>`
          : `<div class="table-wrap"><table>
              <thead><tr><th>${tr("Nombre de Vista", "View Name")}</th><th>${tr("Acciones", "Actions")}</th></tr></thead>
              <tbody>${views.map(v => `
                <tr>
                  <td><strong>${esc(v.name)}</strong></td>
                  <td><span class="row-actions">
                    <button class="btn-ghost" style="padding:4px 9px;font-size:0.78rem;" onclick="verDatosVista('${esc(v.name)}')">${tr("Ver datos", "View data")}</button>
                    <button class="btn-edit" onclick="abrirModalEditarVista('${esc(v.name)}')">${tr("✏️ Editar", "✏️ Edit")}</button>
                    <button class="btn-ghost" style="padding:4px 9px;font-size:0.78rem;" onclick="verSqlObjeto('view','${esc(v.name)}')">${tr("Ver SQL", "View SQL")}</button>
                    <button class="btn-danger" onclick="eliminarObjetoBD('VIEW','${esc(v.name)}')">${tr("Eliminar", "Delete")}</button>
                  </span></td>
                </tr>`).join("")}
              </tbody></table></div>`;

        const tablaTriggers = triggers.length === 0
          ? `<div class="empty" style="padding:14px;">${tr("No hay triggers creados todavía.", "No triggers created yet.")}</div>`
          : `<div class="table-wrap"><table>
              <thead><tr><th>${tr("Nombre de Trigger", "Trigger Name")}</th><th>${tr("Tabla", "Table")}</th><th>${tr("Acciones", "Actions")}</th></tr></thead>
              <tbody>${triggers.map(trObj => `
                <tr>
                  <td><strong>${esc(trObj.name)}</strong></td>
                  <td><code>${esc(trObj.tbl_name)}</code></td>
                  <td><span class="row-actions">
                    <button class="btn-edit" onclick="abrirModalEditarTrigger('${esc(trObj.name)}')">${tr("✏️ Editar", "✏️ Edit")}</button>
                    <button class="btn-ghost" style="padding:4px 9px;font-size:0.78rem;" onclick="verSqlObjeto('trigger','${esc(trObj.name)}')">${tr("Ver SQL", "View SQL")}</button>
                    <button class="btn-danger" onclick="eliminarObjetoBD('TRIGGER','${esc(trObj.name)}')">${tr("Eliminar", "Delete")}</button>
                  </span></td>
                </tr>`).join("")}
              </tbody></table></div>`;

        const tablaIndices = indexes.length === 0
          ? `<div class="empty" style="padding:14px;">${tr("No hay índices personalizados creados todavía.", "No custom indexes created yet.")}</div>`
          : `<div class="table-wrap"><table>
              <thead><tr><th>${tr("Nombre de Índice", "Index Name")}</th><th>${tr("Tabla", "Table")}</th><th>${tr("Definición", "Definition")}</th><th>${tr("Acciones", "Actions")}</th></tr></thead>
              <tbody>${indexes.map(ix => `
                <tr>
                  <td><strong>${esc(ix.name)}</strong></td>
                  <td><code>${esc(ix.tbl_name)}</code></td>
                  <td style="font-family:Consolas,monospace;font-size:0.78rem;color:var(--muted);">${esc(ix.sql)}</td>
                  <td><span class="row-actions">
                    <button class="btn-danger" onclick="eliminarObjetoBD('INDEX','${esc(ix.name)}')">${tr("Eliminar", "Delete")}</button>
                  </span></td>
                </tr>`).join("")}
              </tbody></table></div>`;

        cont.innerHTML = `
          <div class="obj-section"><h3>${tr("Vistas (VIEW)", "Views (VIEW)")} · ${views.length}</h3>${tablaVistas}</div>
          <div class="obj-section"><h3>Triggers · ${triggers.length}</h3>${tablaTriggers}</div>
          <div class="obj-section"><h3>${tr("Índices", "Indexes")} · ${indexes.length}</h3>${tablaIndices}</div>`;
      } catch (err) {
        cont.innerHTML = `<div class="empty" style="color:#f87171;">Error al cargar objetos: ${esc(err.message)}</div>`;
      }
    }

    function abrirModalEditarVista(nombreOriginal) {
      const obj = (objetosBdCache.views || []).find(v => v.name === nombreOriginal);
      if (!obj) return;
      const m = (obj.sql || "").match(/\bAS\s+([\s\S]+)$/i);
      const selectActual = m ? m[1].trim() : (obj.sql || "");
      abrirModal({
        titulo: `Editar Vista "${nombreOriginal}"`,
        wide: true,
        bodyHtml: `
          <div class="field">
            <label for="ev-nombre">Nombre de la vista</label>
            <input id="ev-nombre" type="text" value="${esc(nombreOriginal)}">
          </div>
          <div class="field">
            <label for="ev-select">Consulta SELECT de la vista</label>
            <textarea id="ev-select" style="width:100%;height:150px;font-family:'Cascadia Code',Consolas,monospace;font-size:0.84rem;" spellcheck="false">${esc(selectActual)}</textarea>
          </div>`,
        footHtml: `
          <button class="btn-ghost" onclick="cerrarModal()">Cancelar</button>
          <button class="btn-ok" onclick="confirmarEditarVista('${esc(nombreOriginal)}')">Guardar cambios</button>`,
        onOpen: () => { const el = document.getElementById("ev-select"); if (el) el.focus(); }
      });
    }

    async function confirmarEditarVista(nombreOriginal) {
      const nuevoNombre = (document.getElementById("ev-nombre").value || "").trim().replace(/"/g, "");
      const nuevoSelect = (document.getElementById("ev-select").value || "").trim().replace(/;+\s*$/, "");
      if (!nuevoNombre || !nuevoSelect) {
        setStatus("El nombre y la consulta SELECT no pueden quedar vacíos.", "err");
        return;
      }
      cerrarModal();
      const script = [
        "BEGIN TRANSACTION;",
        `DROP VIEW IF EXISTS "${nombreOriginal}";`,
        `CREATE VIEW "${nuevoNombre}" AS ${nuevoSelect};`,
        "COMMIT;"
      ].join("\n");
      try {
        await apiQuery(script, "script");
        setStatus(`Vista "${nuevoNombre}" actualizada correctamente.`, "ok");
        await renderObjetosBD();
      } catch (err) {
        setStatus("Error al actualizar la vista (no se perdió la versión anterior): " + err.message, "err");
      }
    }

    function abrirModalEditarTrigger(nombreOriginal) {
      const obj = (objetosBdCache.triggers || []).find(t => t.name === nombreOriginal);
      if (!obj) return;
      abrirModal({
        titulo: `Editar Trigger "${nombreOriginal}"`,
        wide: true,
        bodyHtml: `
          <div class="field">
            <label for="et-sql">Definición SQL completa del trigger</label>
            <textarea id="et-sql" style="width:100%;height:190px;font-family:'Cascadia Code',Consolas,monospace;font-size:0.84rem;" spellcheck="false">${esc(obj.sql || "")}</textarea>
          </div>`,
        footHtml: `
          <button class="btn-ghost" onclick="cerrarModal()">Cancelar</button>
          <button class="btn-ok" onclick="confirmarEditarTrigger('${esc(nombreOriginal)}')">Guardar cambios</button>`,
        onOpen: () => { const el = document.getElementById("et-sql"); if (el) el.focus(); }
      });
    }

    async function confirmarEditarTrigger(nombreOriginal) {
      const nuevoSql = (document.getElementById("et-sql").value || "").trim();
      if (!nuevoSql) {
        setStatus("El SQL del trigger no puede quedar vacío.", "err");
        return;
      }
      const sqlFinal = nuevoSql.endsWith(";") ? nuevoSql : `${nuevoSql};`;
      cerrarModal();
      const script = [
        "BEGIN TRANSACTION;",
        `DROP TRIGGER IF EXISTS "${nombreOriginal}";`,
        sqlFinal,
        "COMMIT;"
      ].join("\n");
      try {
        await apiQuery(script, "script");
        setStatus(`Trigger actualizado correctamente.`, "ok");
        await renderObjetosBD();
      } catch (err) {
        setStatus("Error al actualizar el trigger (no se perdió el anterior): " + err.message, "err");
      }
    }

    function verSqlObjeto(tipo, nombre) {
      const lista = tipo === "view" ? objetosBdCache.views : tipo === "trigger" ? objetosBdCache.triggers : objetosBdCache.indexes;
      const obj = lista.find(o => o.name === nombre);
      if (!obj) return;
      abrirModal({
        titulo: `Definición SQL · ${nombre}`,
        wide: true,
        bodyHtml: `<pre class="schema-code" style="max-height:55vh;font-size:0.84rem;padding:12px;">${esc(obj.sql)}</pre>`,
        footHtml: `<button class="btn-ghost" onclick="cerrarModal()">Cerrar</button>`
      });
    }

    async function verDatosVista(nombreVista) {
      irAPestana("sql");
      document.getElementById("sql-editor").value = `SELECT * FROM "${nombreVista}" LIMIT 100;`;
      await ejecutarSqlManual();
    }

    async function eliminarObjetoBD(tipoSql, nombre) {
      abrirModal({
        titulo: `Eliminar ${tipoSql} "${nombre}"`,
        bodyHtml: `<p style="margin:0;font-size:0.9rem;">¿Seguro que quieres eliminar <strong>${esc(nombre)}</strong>?</p>`,
        footHtml: `
          <button class="btn-ghost" onclick="cerrarModal()">Cancelar</button>
          <button class="btn-danger" style="padding:8px 14px;" onclick="confirmarEliminarObjetoBD('${tipoSql}','${esc(nombre)}')">Eliminar</button>`
      });
    }

    async function confirmarEliminarObjetoBD(tipoSql, nombre) {
      cerrarModal();
      try {
        await apiQuery(`DROP ${tipoSql} IF EXISTS "${nombre}";`, "script");
        setStatus(`${tipoSql} "${nombre}" eliminado.`, "ok");
        await renderObjetosBD();
      } catch (err) {
        setStatus("Error al eliminar objeto: " + err.message, "err");
      }
    }

    function abrirModalCrearVista() {
      const defTabla = tablaSeleccionada || (tablasActuales[0] ? tablasActuales[0].nombre : "mi_tabla");
      abrirModal({
        titulo: "Crear nueva Vista (VIEW)",
        wide: true,
        bodyHtml: `
          <div class="field">
            <label for="mv-nombre">Nombre de la vista</label>
            <input id="mv-nombre" type="text" placeholder="Ej. vista_resumen_ventas">
          </div>
          <div class="field">
            <label for="mv-select">Consulta SELECT de la vista</label>
            <textarea id="mv-select" style="width:100%;height:110px;font-family:Consolas,monospace;" spellcheck="false">SELECT * FROM "${esc(defTabla)}"</textarea>
          </div>`,
        footHtml: `
          <button class="btn-ghost" onclick="cerrarModal()">Cancelar</button>
          <button class="btn-ok" onclick="confirmarCrearVista()">Crear Vista</button>`,
        onOpen: () => { const el = document.getElementById("mv-nombre"); if (el) el.focus(); }
      });
    }

    async function confirmarCrearVista() {
      const nombre = (document.getElementById("mv-nombre").value || "").trim().replace(/"/g, "");
      const sel = (document.getElementById("mv-select").value || "").trim().replace(/;+$/, "");
      if (!nombre || !sel) { setStatus("Completa el nombre y la consulta SELECT.", "err"); return; }
      cerrarModal();
      try {
        await apiQuery(`CREATE VIEW "${nombre}" AS ${sel};`, "script");
        setStatus(`Vista "${nombre}" creada correctamente.`, "ok");
        await renderObjetosBD();
      } catch (err) {
        setStatus("Error al crear vista: " + err.message, "err");
      }
    }

    function abrirModalCrearTrigger() {
      if (tablasActuales.length === 0) { setStatus("Crea primero una tabla.", "err"); return; }
      const optsTablas = tablasActuales.map(t => `<option value="${esc(t.nombre)}" ${t.nombre === tablaSeleccionada ? "selected" : ""}>${esc(t.nombre)}</option>`).join("");
      abrirModal({
        titulo: "Crear nuevo Trigger",
        wide: true,
        bodyHtml: `
          <div class="form-grid" style="grid-template-columns:1fr 1fr;">
            <div class="field">
              <label for="mt-nombre">Nombre del trigger</label>
              <input id="mt-nombre" type="text" placeholder="Ej. trg_descontar_stock">
            </div>
            <div class="field">
              <label for="mt-tabla">Tabla</label>
              <select id="mt-tabla">${optsTablas}</select>
            </div>
            <div class="field">
              <label for="mt-momento">Momento</label>
              <select id="mt-momento">
                <option value="BEFORE">BEFORE (Antes)</option>
                <option value="AFTER" selected>AFTER (Después)</option>
              </select>
            </div>
            <div class="field">
              <label for="mt-evento">Evento</label>
              <select id="mt-evento">
                <option value="INSERT">INSERT</option>
                <option value="UPDATE">UPDATE</option>
                <option value="DELETE">DELETE</option>
              </select>
            </div>
          </div>
          <div class="field">
            <label for="mt-body">Cuerpo SQL (dentro de BEGIN ... END)</label>
            <textarea id="mt-body" style="width:100%;height:110px;font-family:Consolas,monospace;" spellcheck="false" placeholder="Ej. UPDATE producto SET stock = stock - NEW.cantidad WHERE id = NEW.producto_id;"></textarea>
          </div>`,
        footHtml: `
          <button class="btn-ghost" onclick="cerrarModal()">Cancelar</button>
          <button class="btn-ok" onclick="confirmarCrearTrigger()">Crear Trigger</button>`,
        onOpen: () => { const el = document.getElementById("mt-nombre"); if (el) el.focus(); }
      });
    }

    async function confirmarCrearTrigger() {
      const nombre = (document.getElementById("mt-nombre").value || "").trim().replace(/"/g, "");
      const tabla = document.getElementById("mt-tabla").value;
      const momento = document.getElementById("mt-momento").value;
      const evento = document.getElementById("mt-evento").value;
      const cuerpo = (document.getElementById("mt-body").value || "").trim();
      if (!nombre || !cuerpo) { setStatus("Completa el nombre y el cuerpo SQL del trigger.", "err"); return; }
      const cuerpoFinal = cuerpo.endsWith(";") ? cuerpo : `${cuerpo};`;
      cerrarModal();
      try {
        await apiQuery(`CREATE TRIGGER "${nombre}" ${momento} ${evento} ON "${tabla}" FOR EACH ROW BEGIN\n  ${cuerpoFinal}\nEND;`, "script");
        setStatus(`Trigger "${nombre}" creado en "${tabla}".`, "ok");
        await renderObjetosBD();
      } catch (err) {
        setStatus("Error al crear trigger: " + err.message, "err");
      }
    }

    async function abrirModalCrearIndice() {
      if (tablasActuales.length === 0) { setStatus("Crea primero una tabla.", "err"); return; }
      const tablaDef = tablaSeleccionada || tablasActuales[0].nombre;
      if (!columnasPorTabla[tablaDef]) { try { await cargarColumnasDeTabla(tablaDef); } catch (_) {} }
      const optsTablas = tablasActuales.map(t => `<option value="${esc(t.nombre)}" ${t.nombre === tablaDef ? "selected" : ""}>${esc(t.nombre)}</option>`).join("");
      const optsCols = (columnasPorTabla[tablaDef] || []).map(c => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join("");
      abrirModal({
        titulo: "Crear nuevo Índice",
        bodyHtml: `
          <div class="field">
            <label for="mi-tabla">Tabla</label>
            <select id="mi-tabla" onchange="actualizarColsModalIndice()">${optsTablas}</select>
          </div>
          <div class="field">
            <label for="mi-col">Columna a indexar</label>
            <select id="mi-col">${optsCols}</select>
          </div>
          <div class="field">
            <label for="mi-nombre">Nombre del índice (opcional)</label>
            <input id="mi-nombre" type="text" placeholder="Se genera automáticamente si lo dejas vacío">
          </div>
          <label class="chk"><input id="mi-unique" type="checkbox"> Índice único (UNIQUE)</label>`,
        footHtml: `
          <button class="btn-ghost" onclick="cerrarModal()">Cancelar</button>
          <button class="btn-ok" onclick="confirmarCrearIndice()">Crear Índice</button>`
      });
    }

    async function actualizarColsModalIndice() {
      const tabla = document.getElementById("mi-tabla").value;
      const sel = document.getElementById("mi-col");
      if (!columnasPorTabla[tabla]) { try { await cargarColumnasDeTabla(tabla); } catch (_) {} }
      sel.innerHTML = (columnasPorTabla[tabla] || []).map(c => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join("");
    }

    async function confirmarCrearIndice() {
      const tabla = document.getElementById("mi-tabla").value;
      const col = document.getElementById("mi-col").value;
      const uq = document.getElementById("mi-unique").checked;
      let nombre = (document.getElementById("mi-nombre").value || "").trim().replace(/"/g, "");
      if (!nombre) nombre = `idx_${tabla}_${col}`.replace(/[^a-zA-Z0-9_]/g, "_");
      cerrarModal();
      try {
        await apiQuery(`CREATE ${uq ? "UNIQUE " : ""}INDEX IF NOT EXISTS "${nombre}" ON "${tabla}"("${col}");`, "script");
        setStatus(`Índice "${nombre}" creado correctamente.`, "ok");
        await renderObjetosBD();
      } catch (err) {
        setStatus("Error al crear índice: " + err.message, "err");
      }
    }

    /* ========= CONSOLA SQL AVANZADA (HISTORIAL, FAVORITAS, EXPLAIN, TIEMPO MS) ========= */
    const SQL_HIST_KEY = "blood_db_sql_historial";
    const SQL_FAV_KEY = "blood_db_sql_favoritas";

    function obtenerHistorialSql() {
      try { return JSON.parse(localStorage.getItem(SQL_HIST_KEY) || "[]"); } catch (_) { return []; }
    }
    function agregarHistorialSql(sql) {
      const limpio = sql.trim();
      if (!limpio) return;
      const lista = obtenerHistorialSql().filter(q => q !== limpio);
      lista.unshift(limpio);
      localStorage.setItem(SQL_HIST_KEY, JSON.stringify(lista.slice(0, 20)));
      renderHistorialYFavoritasSql();
    }
    function limpiarHistorialSql() {
      localStorage.removeItem(SQL_HIST_KEY);
      renderHistorialYFavoritasSql();
    }
    function obtenerFavoritasSql() {
      try { return JSON.parse(localStorage.getItem(SQL_FAV_KEY) || "[]"); } catch (_) { return []; }
    }
    function guardarConsultaFavorita() {
      const sql = (document.getElementById("sql-editor").value || "").trim();
      if (!sql) { setStatus("Escribe primero una consulta SQL para guardarla.", "err"); return; }
      abrirModal({
        titulo: "Guardar consulta favorita",
        bodyHtml: `
          <div class="field">
            <label for="fav-sql-nombre">Nombre de la consulta</label>
            <input id="fav-sql-nombre" type="text" placeholder="Ej. Top 10 clientes con más compras" onkeydown="if(event.key==='Enter')confirmarGuardarFavorita()">
          </div>`,
        footHtml: `
          <button class="btn-ghost" onclick="cerrarModal()">Cancelar</button>
          <button class="btn-ok" onclick="confirmarGuardarFavorita()">Guardar</button>`,
        onOpen: () => { const el = document.getElementById("fav-sql-nombre"); if (el) el.focus(); }
      });
    }
    function confirmarGuardarFavorita() {
      const nombre = (document.getElementById("fav-sql-nombre").value || "").trim();
      const sql = (document.getElementById("sql-editor").value || "").trim();
      if (!nombre || !sql) return;
      const favs = obtenerFavoritasSql().filter(f => f.nombre !== nombre);
      favs.unshift({ nombre, sql });
      localStorage.setItem(SQL_FAV_KEY, JSON.stringify(favs.slice(0, 30)));
      cerrarModal();
      renderHistorialYFavoritasSql();
      setStatus(`Consulta "${nombre}" guardada en favoritas.`, "ok");
    }
    function borrarFavoritaSql(e, idx) {
      e.stopPropagation();
      const favs = obtenerFavoritasSql();
      favs.splice(idx, 1);
      localStorage.setItem(SQL_FAV_KEY, JSON.stringify(favs));
      renderHistorialYFavoritasSql();
    }
    function cargarQueryEnEditor(sql) {
      const ed = document.getElementById("sql-editor");
      if (ed) { ed.value = sql; ed.focus(); }
    }
    function renderHistorialYFavoritasSql() {
      const hBox = document.getElementById("sql-historial-lista");
      const fBox = document.getElementById("sql-favoritas-lista");
      if (!hBox || !fBox) return;
      const hist = obtenerHistorialSql();
      const favs = obtenerFavoritasSql();
      hBox.innerHTML = hist.length === 0
        ? '<span style="font-size:0.78rem;color:var(--muted);">Aún no has ejecutado consultas.</span>'
        : hist.map((q, i) => `<span class="sql-chip" title="${esc(q)}" onclick="cargarQueryEnEditor(obtenerHistorialSql()[${i}])">${esc(q.replace(/\s+/g, " "))}</span>`).join("");
      fBox.innerHTML = favs.length === 0
        ? '<span style="font-size:0.78rem;color:var(--muted);">Usa ★ Guardar para añadir favoritas.</span>'
        : favs.map((f, i) => `<span class="sql-chip" title="${esc(f.sql)}" onclick="cargarQueryEnEditor(obtenerFavoritasSql()[${i}].sql)">★ ${esc(f.nombre)} <span style="opacity:0.65;margin-left:3px;" onclick="borrarFavoritaSql(event,${i})">✕</span></span>`).join("");
    }

    function detectarModo(sql) {
      const limpio = sql.trim().replace(/^--.*$/gm, "").trim();
      const upper = limpio.toUpperCase();
      if (limpio.replace(/;+\s*$/, "").includes(";")) return "script";
      if (upper.startsWith("SELECT") || upper.startsWith("PRAGMA") || upper.startsWith("WITH") || upper.startsWith("EXPLAIN")) return "query";
      if (upper.startsWith("CREATE") || upper.startsWith("DROP") || upper.startsWith("ALTER")) return "script";
      return "exec";
    }

    async function ejecutarSqlManual() {
      const sql = document.getElementById("sql-editor").value.trim();
      if (!sql) return;
      const mode = detectarModo(sql);
      const t0 = performance.now();
      try {
        const data = await apiQuery(sql, mode);
        const ms = (performance.now() - t0).toFixed(1);
        agregarHistorialSql(sql);
        const badge = document.getElementById("sql-tiempo-badge");
        if (badge) badge.textContent = `${ms} ms · ${(data.filas || []).length} fila(s)`;
        setStatus(`${data.mensaje} (${ms} ms)`, "ok");
        const wrap = document.getElementById("sql-results-wrap");
        if (data.columnas && data.columnas.length > 0) {
          wrap.innerHTML = `
            <table>
              <thead><tr>${data.columnas.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead>
              <tbody>${data.filas.map(f => `<tr>${f.map(v => v === "NULL" ? '<td class="null-val">NULL</td>' : `<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody>
            </table>`;
        } else {
          wrap.innerHTML = `<div class="empty">${esc(data.mensaje)} (${ms} ms)</div>`;
          await cargarTablas(tablaSeleccionada);
        }
      } catch (err) {
        setStatus(err.message, "err");
      }
    }

    async function explicarSqlManual() {
      const sql = document.getElementById("sql-editor").value.trim().replace(/;+\s*$/, "");
      if (!sql) { setStatus("Escribe una consulta SELECT para analizar su plan.", "err"); return; }
      const qPlan = sql.toUpperCase().startsWith("EXPLAIN") ? sql : `EXPLAIN QUERY PLAN ${sql}`;
      const t0 = performance.now();
      try {
        const data = await apiQuery(qPlan, "query");
        const ms = (performance.now() - t0).toFixed(1);
        const detalles = (data.filas || []).map(f => String(f[f.length - 1] || "")).join(" | ");
        const usaIndice = /USING (COVERING )?INDEX|INTEGER PRIMARY KEY/i.test(detalles);
        const wrap = document.getElementById("sql-results-wrap");
        const resumen = usaIndice
          ? `<div class="explain-banner explain-ok">✓ <strong>Consulta optimizada</strong>: usa índice o llave primaria (${ms} ms).</div>`
          : `<div class="explain-banner explain-warn">⚠ <strong>Escaneo completo (SCAN)</strong>: considera crear un índice en <strong>Editar tabla → ⚡ Índice</strong> para acelerarla (${ms} ms).</div>`;
        wrap.innerHTML = resumen + `
          <table>
            <thead><tr>${(data.columnas || []).map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead>
            <tbody>${(data.filas || []).map(f => `<tr>${f.map(v => `<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody>
          </table>`;
        setStatus(`Plan de ejecución analizado en ${ms} ms.`, "ok");
      } catch (err) {
        setStatus("Error en EXPLAIN: " + err.message, "err");
      }
    }

    document.getElementById("sql-editor").addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        ejecutarSqlManual();
      }
    });

    /* ========= MENÚ CONTEXTUAL (CLIC DERECHO) Y ATAJOS ESTILO DBEAVER ========= */
    function cerrarMenuContextual() {
      const m = document.getElementById("ctx-menu");
      if (m) m.classList.remove("open");
    }

    function abrirMenuContextualTabla(e, nombreTabla) {
      e.preventDefault();
      e.stopPropagation();
      const menu = document.getElementById("ctx-menu");
      if (!menu) return;
      const tEsc = esc(nombreTabla);
      menu.innerHTML = `
        <button class="ctx-item" onclick="accionCtxTabla('${tEsc}','ver_datos')"><span>${tr("Ver datos", "Browse data")}</span><span class="ctx-kbd">Enter</span></button>
        <button class="ctx-item" onclick="accionCtxTabla('${tEsc}','editar')"><span>${tr("Editar estructura", "Edit structure")}</span><span class="ctx-kbd">F4</span></button>
        <button class="ctx-item" onclick="accionCtxTabla('${tEsc}','diagrama')"><span>${tr("Ver Diagrama ER", "View ER Diagram")}</span><span class="ctx-kbd">Ctrl+Shift+↵</span></button>
        <div class="ctx-sep"></div>
        <button class="ctx-item" onclick="accionCtxTabla('${tEsc}','generar_sql')"><span>${tr("Generar SQL (SELECT/INSERT/DDL)", "Generate SQL (SELECT/INSERT/DDL)")}</span></button>
        <button class="ctx-item" onclick="accionCtxTabla('${tEsc}','consola')"><span>${tr("Leer datos en Consola SQL", "Read data in SQL Console")}</span></button>
        <div class="ctx-sep"></div>
        <button class="ctx-item" onclick="accionCtxTabla('${tEsc}','importar_csv')"><span>${tr("Importar datos (CSV)", "Import data (CSV)")}</span></button>
        <button class="ctx-item" onclick="accionCtxTabla('${tEsc}','exportar')"><span>${tr("Exportar archivo", "Export file")}</span></button>
        <div class="ctx-sep"></div>
        <button class="ctx-item" onclick="accionCtxTabla('${tEsc}','renombrar')"><span>${tr("Renombrar", "Rename")}</span><span class="ctx-kbd">F2</span></button>
        <button class="ctx-item" onclick="accionCtxTabla('${tEsc}','duplicar_tabla')"><span>${tr("Duplicar estructura", "Duplicate structure")}</span></button>
        <button class="ctx-item" onclick="accionCtxTabla('${tEsc}','refrescar')"><span>${tr("Refrescar", "Refresh")}</span><span class="ctx-kbd">F5</span></button>
        <div class="ctx-sep"></div>
        <button class="ctx-item danger" onclick="accionCtxTabla('${tEsc}','vaciar')"><span>${tr("Vaciar filas", "Truncate rows")}</span></button>
        <button class="ctx-item danger" onclick="accionCtxTabla('${tEsc}','eliminar')"><span>${tr("Eliminar tabla", "Drop table")}</span><span class="ctx-kbd">Del</span></button>`;

      menu.classList.add("open");
      const mw = menu.offsetWidth || 230;
      const mh = menu.offsetHeight || 340;
      const left = Math.min(e.clientX, window.innerWidth - mw - 10);
      const top = Math.min(e.clientY, window.innerHeight - mh - 10);
      menu.style.left = Math.max(8, left) + "px";
      menu.style.top = Math.max(8, top) + "px";
    }

    async function accionCtxTabla(nombreTabla, accion) {
      cerrarMenuContextual();
      if (tablaSeleccionada !== nombreTabla && accion !== "refrescar") {
        await seleccionarTabla(nombreTabla);
      }
      if (accion === "ver_datos") {
        irAPestana("examinar");
      } else if (accion === "editar") {
        irAPestana("editar");
      } else if (accion === "diagrama") {
        const st = obtenerSuperDeTabla(nombreTabla);
        erScopeActual = st ? st.id : "__UNGROUPED__";
        irAPestana("diagrama");
      } else if (accion === "consola") {
        irAPestana("sql");
        document.getElementById("sql-editor").value = `SELECT * FROM "${nombreTabla}" LIMIT 100;`;
        await ejecutarSqlManual();
      } else if (accion === "generar_sql") {
        await abrirModalGenerarSqlTabla(nombreTabla);
      } else if (accion === "importar_csv") {
        irAPestana("insertar");
        setTimeout(() => { const el = document.getElementById("csv-file-input"); if (el) el.scrollIntoView({ behavior: "smooth", block: "center" }); }, 60);
      } else if (accion === "exportar") {
        irAPestana("exportar");
      } else if (accion === "renombrar") {
        renombrarTabla({ stopPropagation: () => {} }, nombreTabla);
      } else if (accion === "duplicar_tabla") {
        abrirModalDuplicarTabla(nombreTabla);
      } else if (accion === "refrescar") {
        await cargarTablas(tablaSeleccionada);
      } else if (accion === "vaciar") {
        await vaciarTablaActual();
      } else if (accion === "eliminar") {
        await eliminarTablaActual();
      }
    }

    async function abrirModalGenerarSqlTabla(nombreTabla) {
      if (!columnasPorTabla[nombreTabla]) {
        try { await cargarColumnasDeTabla(nombreTabla); } catch (_) {}
      }
      const cols = columnasPorTabla[nombreTabla] || [];
      const info = tablasActuales.find(t => t.nombre === nombreTabla);
      const colList = cols.map(c => `"${c.name}"`).join(", ");
      const editables = cols.filter(c => !(c.pk && (c.type || "").toUpperCase().includes("INT")));
      const pkCol = (cols.find(c => c.pk) || cols[0] || { name: "id" }).name;

      const sqls = {
        SELECT: `SELECT ${colList || "*"}\nFROM "${nombreTabla}"\nLIMIT 100;`,
        INSERT: `INSERT INTO "${nombreTabla}" (${editables.map(c => `"${c.name}"`).join(", ")})\nVALUES (${editables.map(c => (c.type || "").toUpperCase().includes("INT") || (c.type || "").toUpperCase().includes("REAL") ? "0" : `'valor_${c.name}'`).join(", ")});`,
        UPDATE: `UPDATE "${nombreTabla}"\nSET ${editables.map(c => `"${c.name}" = ${(c.type || "").toUpperCase().includes("INT") || (c.type || "").toUpperCase().includes("REAL") ? "0" : `'nuevo_valor'`}`).join(",\n    ")}\nWHERE "${pkCol}" = 1;`,
        DELETE: `DELETE FROM "${nombreTabla}"\nWHERE "${pkCol}" = 1;`,
        DDL: (info && info.definicion ? info.definicion + ";" : `-- Sin definición DDL`)
      };
      window._genSqlActual = sqls;

      abrirModal({
        titulo: `${tr("Generar SQL", "Generate SQL")} · "${nombreTabla}"`,
        wide: true,
        bodyHtml: `
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
            <button class="btn-ghost" onclick="document.getElementById('gen-sql-ta').value=window._genSqlActual.SELECT">SELECT</button>
            <button class="btn-ghost" onclick="document.getElementById('gen-sql-ta').value=window._genSqlActual.INSERT">INSERT</button>
            <button class="btn-ghost" onclick="document.getElementById('gen-sql-ta').value=window._genSqlActual.UPDATE">UPDATE</button>
            <button class="btn-ghost" onclick="document.getElementById('gen-sql-ta').value=window._genSqlActual.DELETE">DELETE</button>
            <button class="btn-ghost" onclick="document.getElementById('gen-sql-ta').value=window._genSqlActual.DDL">DDL (CREATE TABLE)</button>
          </div>
          <textarea id="gen-sql-ta" style="width:100%;height:170px;font-family:'Cascadia Code',Consolas,monospace;font-size:0.84rem;" spellcheck="false">${esc(sqls.SELECT)}</textarea>`,
        footHtml: `
          <button class="btn-ghost" onclick="cerrarModal()">${tr("Cerrar", "Close")}</button>
          <button class="btn-ghost" onclick="copiarDesdeId('gen-sql-ta','SQL')">${tr("Copiar SQL", "Copy SQL")}</button>
          <button class="btn-ok" onclick="abrirGenSqlEnConsola()">${tr("Abrir en Consola SQL", "Open in SQL Console")}</button>`
      });
    }

    function abrirGenSqlEnConsola() {
      const ta = document.getElementById("gen-sql-ta");
      const sql = ta ? ta.value : "";
      cerrarModal();
      irAPestana("sql");
      cargarQueryEnEditor(sql);
    }

    function abrirModalDuplicarTabla(nombreOrigen) {
      abrirModal({
        titulo: `${tr("Duplicar estructura de", "Duplicate structure of")} "${nombreOrigen}"`,
        bodyHtml: `
          <div class="field">
            <label for="dup-tbl-nombre">${tr("Nombre de la nueva tabla", "New table name")}</label>
            <input id="dup-tbl-nombre" type="text" value="${esc(nombreOrigen)}_${tr("copia", "copy")}" onkeydown="if(event.key==='Enter')confirmarDuplicarTabla('${esc(nombreOrigen)}')">
          </div>
          <label class="chk"><input id="dup-tbl-datos" type="checkbox"> ${tr("Copiar también todas las filas", "Also copy all rows")}</label>`,
        footHtml: `
          <button class="btn-ghost" onclick="cerrarModal()">${tr("Cancelar", "Cancel")}</button>
          <button class="btn-ok" onclick="confirmarDuplicarTabla('${esc(nombreOrigen)}')">${tr("Duplicar tabla", "Duplicate table")}</button>`,
        onOpen: () => { const el = document.getElementById("dup-tbl-nombre"); if (el) { el.focus(); el.select(); } }
      });
    }

    async function confirmarDuplicarTabla(nombreOrigen) {
      const nuevo = (document.getElementById("dup-tbl-nombre").value || "").trim().replace(/"/g, "");
      const copiarDatos = document.getElementById("dup-tbl-datos").checked;
      if (!nuevo) { setStatus("Escribe un nombre para la tabla duplicada.", "err"); return; }
      const info = tablasActuales.find(t => t.nombre === nombreOrigen);
      if (!info || !info.definicion) { setStatus("No se encontró la definición de la tabla.", "err"); return; }
      const ddlNuevo = info.definicion.replace(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?"?[^"\s(]+"?/i, `CREATE TABLE "${nuevo}"`);
      const script = copiarDatos
        ? `${ddlNuevo};\nINSERT INTO "${nuevo}" SELECT * FROM "${nombreOrigen}";`
        : `${ddlNuevo};`;
      cerrarModal();
      try {
        await apiQuery(script, "script");
        const st = obtenerSuperDeTabla(nombreOrigen);
        if (st && !st.tablas.includes(nuevo)) {
          st.tablas.push(nuevo);
          guardarSuperTablasStorage();
        }
        setStatus(`Tabla "${nuevo}" creada a partir de "${nombreOrigen}".`, "ok");
        await cargarTablas(nuevo);
      } catch (err) {
        setStatus("Error al duplicar tabla: " + err.message, "err");
      }
    }

    document.addEventListener("click", cerrarMenuContextual);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        cerrarMenuContextual();
        return;
      }
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : "";
      const escribiendo = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (escribiendo) return;

      if (e.key === "F2" && tablaSeleccionada) {
        e.preventDefault();
        renombrarTabla({ stopPropagation: () => {} }, tablaSeleccionada);
      } else if (e.key === "F4" && tablaSeleccionada) {
        e.preventDefault();
        irAPestana("editar");
      } else if (e.key === "F5") {
        e.preventDefault();
        cargarTablas(tablaSeleccionada);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === "Enter") {
        e.preventDefault();
        irAPestana("diagrama");
      }
    });

    /* ========= CONFIGURACIÓN: TEMA, IDIOMA (ES / EN) Y CRÉDITOS ========= */
    const I18N = {
      es: {
        open_db: "Abrir DB",
        import_db: "Importar DB",
        import_sql: "Importar SQL",
        maintenance: "Mantenimiento",
        tables: "Tablas",
        add_group: "+ Grupo",
        add_table: "+ Tabla",
        sql_def: "Definición SQL",
        tab_super: "Resumen Super Tabla",
        tab_browse: "Examinar datos",
        tab_insert: "Rellenar / Eliminar",
        tab_edit: "Editar tabla",
        tab_er: "Diagrama ER",
        tab_objects: "Vistas / Triggers / Índices",
        tab_export: "Exportar archivo",
        tab_sql: "Consola SQL",
        show_rows: "Ver filas:",
        save: "Guardar",
        search_label: "Buscar:",
        any_column: "En cualquier columna",
        exact_only: "Solo exacto",
        clear: "Limpiar",
        er_title: "Diagrama Entidad-Relación (ER)",
        er_sub: "Arrastra el encabezado para mover tablas, o arrastra desde una columna hasta otra para crear una llave foránea.",
        download_png: "Descargar imagen (.png)",
        obj_title: "Objetos de la base de datos",
        obj_sub: "Administra Vistas (VIEW), Triggers e Índices visualmente como en pgAdmin y phpMyAdmin.",
        new_view: "+ Nueva Vista",
        new_trigger: "+ Nuevo Trigger",
        new_index: "+ Nuevo Índice",
        exp_db_t: "Base de datos Blood / SQLite (.db)",
        exp_db_d: "Genera un archivo .db limpio con la estructura, llaves y datos seleccionados listo para importar o usar en otro proyecto.",
        exp_db_b: "Descargar .db",
        exp_xls_t: "Excel (.xls)",
        exp_xls_d: "Exporta cada tabla en su propia hoja de Excel con encabezados en negrita y cada dato en su celda exacta (sin errores de comas).",
        exp_xls_b: "Descargar Excel (.xls)",
        exp_csv_t: "Valores separados por comas (.csv)",
        exp_csv_d: "Archivo .csv estándar UTF-8 compatible con Excel, Google Sheets, Python o reimportación. Si es Super Tabla, descarga un .csv por tabla.",
        exp_csv_b: "Descargar .csv",
        exp_sql_t: "Respaldo SQL (.sql)",
        exp_sql_d: "Incluye los comandos CREATE TABLE, llaves foráneas y todos los INSERT INTO de tu selección.",
        exp_sql_b: "Descargar .sql",
        exp_json_t: "Datos JSON (.json)",
        exp_json_d: "Archivo JSON estructurado con los registros seleccionados, ideal para apps web, Astro o APIs.",
        exp_json_b: "Descargar .json",
        sql_title: "Consola SQL avanzada",
        sql_save: "★ Guardar",
        sql_run: "Ejecutar SQL",
        sql_history: "Historial reciente",
        sql_favs: "Consultas favoritas",
        sql_empty: "Los resultados de tu consulta aparecerán aquí.",
        sql_ph: "Escribe cualquier comando SQL (SELECT, JOIN, CREATE VIEW, CREATE TRIGGER...)",
        filter_ph: "Filtrar tablas, vistas, triggers...",
        search_ph: "Escribe el dato específico (ej. cédula, ID, nombre...)",
        db_ph: "Elige o escribe una base de datos .db",
        sidebar_views: "Vistas",
        sidebar_triggers: "Triggers",
        sidebar_indexes: "Índices",
        sidebar_other: "Otras tablas",
        none: "Ninguno",
        delete_btn: "Borrar",
        theme_label: "Apariencia (Tema)",
        theme_light: "☀️ Claro",
        theme_dark: "🌙 Oscuro",
        settings_title: "Configuración y Créditos",
        lang_label: "Idioma de la interfaz",
        credits_title: "Créditos",
        credits_desc: "Gestor visual de bases de datos SQLite construido con el lenguaje Blood (bsqlite), diseñado para ser rápido, modular y fácil de usar.",
        credits_stack: "Motor: Blood 0.0.26 + bsqlite · Interfaz: HTML/CSS/JS nativo",
        credits_authors: "Creado por Neroplus · Blood DBMS v1.0",
        close: "Cerrar",
        tip_import_db: "Elegir un archivo .db desde el Explorador de Windows",
        tip_import_sql: "Ejecutar un respaldo .sql en esta base de datos",
        tip_maintenance: "Estadísticas, tamaño de archivo, VACUUM e integridad",
        tip_settings: "Configuración, tema, idioma y créditos",
        tip_add_group: "Crear una Super Tabla para agrupar tablas",
        tip_add_table: "Crear una tabla nueva",
        tip_limit_rows: "Filas por página (0 = todas en una página)",
        tip_exact_only: "Si está marcado, solo muestra filas donde el valor sea idéntico",
        tip_er_select: "Elegir qué Super Tabla mostrar en este MER",
        tip_sql_save: "Guardar esta consulta en favoritas",
        tip_explain: "Analiza si la consulta usa índices (EXPLAIN QUERY PLAN)",
        tip_clear_hist: "Limpiar historial"
      },
      en: {
        open_db: "Open DB",
        import_db: "Import DB",
        import_sql: "Import SQL",
        maintenance: "Maintenance",
        tables: "Tables",
        add_group: "+ Group",
        add_table: "+ Table",
        sql_def: "SQL Definition",
        tab_super: "Super Table Summary",
        tab_browse: "Browse Data",
        tab_insert: "Insert / Delete",
        tab_edit: "Edit Table",
        tab_er: "ER Diagram",
        tab_objects: "Views / Triggers / Indexes",
        tab_export: "Export File",
        tab_sql: "SQL Console",
        show_rows: "Rows per page:",
        save: "Save",
        search_label: "Search:",
        any_column: "In any column",
        exact_only: "Exact match",
        clear: "Clear",
        er_title: "Entity-Relationship Diagram (ER)",
        er_sub: "Drag a header to move tables, or drag from one column to another to create a foreign key.",
        download_png: "Download image (.png)",
        obj_title: "Database Objects",
        obj_sub: "Visually manage Views, Triggers, and Indexes just like pgAdmin and phpMyAdmin.",
        new_view: "+ New View",
        new_trigger: "+ New Trigger",
        new_index: "+ New Index",
        exp_db_t: "Blood / SQLite Database (.db)",
        exp_db_d: "Generates a clean .db file with the selected schema, keys, and data ready to import or use in another project.",
        exp_db_b: "Download .db",
        exp_xls_t: "Excel (.xls)",
        exp_xls_d: "Exports each table into its own Excel worksheet with bold headers and clean cell values.",
        exp_xls_b: "Download Excel (.xls)",
        exp_csv_t: "Comma-Separated Values (.csv)",
        exp_csv_d: "Standard UTF-8 .csv compatible with Excel, Google Sheets, Python, or re-import. Downloads one .csv per table.",
        exp_csv_b: "Download .csv",
        exp_sql_t: "SQL Backup (.sql)",
        exp_sql_d: "Includes CREATE TABLE statements, foreign keys, and all INSERT INTO rows for your selection.",
        exp_sql_b: "Download .sql",
        exp_json_t: "JSON Data (.json)",
        exp_json_d: "Structured JSON file with your selected records, ideal for web apps, Astro, or APIs.",
        exp_json_b: "Download .json",
        sql_title: "Advanced SQL Console",
        sql_save: "★ Save",
        sql_run: "Run SQL",
        sql_history: "Recent History",
        sql_favs: "Favorite Queries",
        sql_empty: "Your query results will appear here.",
        sql_ph: "Type any SQL command (SELECT, JOIN, CREATE VIEW, CREATE TRIGGER...)",
        filter_ph: "Filter tables, views, triggers...",
        search_ph: "Type exact value (e.g. ID, name...)",
        db_ph: "Pick or type a .db database path",
        sidebar_views: "Views",
        sidebar_triggers: "Triggers",
        sidebar_indexes: "Indexes",
        sidebar_other: "Other tables",
        none: "None",
        delete_btn: "Delete",
        theme_label: "Appearance (Theme)",
        theme_light: "☀️ Light",
        theme_dark: "🌙 Dark",
        settings_title: "Settings & Credits",
        lang_label: "Interface language",
        credits_title: "Credits",
        credits_desc: "Visual SQLite database manager built with the Blood programming language (bsqlite), designed to be fast, modular, and intuitive.",
        credits_stack: "Engine: Blood 0.0.26 + bsqlite · Frontend: Native HTML/CSS/JS",
        credits_authors: "Created by Neroplus · Blood DBMS v1.0",
        close: "Close",
        tip_import_db: "Pick a .db file from Windows File Explorer",
        tip_import_sql: "Run a .sql backup script on this database",
        tip_maintenance: "Stats, file size, VACUUM, and integrity checks",
        tip_settings: "Settings, theme, language, and credits",
        tip_add_group: "Create a Super Table to group tables",
        tip_add_table: "Create a new table",
        tip_limit_rows: "Rows per page (0 = all rows on one page)",
        tip_exact_only: "When checked, only shows exact value matches",
        tip_er_select: "Choose which Super Table to display in this ER diagram",
        tip_sql_save: "Save this query to favorites",
        tip_explain: "Analyze whether the query uses indexes (EXPLAIN QUERY PLAN)",
        tip_clear_hist: "Clear history"
      }
    };

    let idiomaActual = localStorage.getItem("blood_db_lang") || "es";

    function tr(es, en) {
      return idiomaActual === "en" ? en : es;
    }

    function t(clave) {
      const dic = I18N[idiomaActual] || I18N.es;
      return dic[clave] || I18N.es[clave] || clave;
    }

    function aplicarIdioma(lang) {
      idiomaActual = lang === "en" ? "en" : "es";
      localStorage.setItem("blood_db_lang", idiomaActual);
      document.documentElement.lang = idiomaActual;

      document.querySelectorAll("[data-i18n]").forEach(el => {
        const key = el.getAttribute("data-i18n");
        if (key) el.textContent = t(key);
      });
      document.querySelectorAll("[data-i18n-title]").forEach(el => {
        const key = el.getAttribute("data-i18n-title");
        if (key) el.title = t(key);
      });

      const fSide = document.getElementById("sidebar-filter");
      if (fSide) fSide.placeholder = t("filter_ph");
      const fBusc = document.getElementById("buscar-val");
      if (fBusc) fBusc.placeholder = t("search_ph");
      const sqlEd = document.getElementById("sql-editor");
      if (sqlEd) sqlEd.placeholder = t("sql_ph");
      if (dbInput) dbInput.placeholder = t("db_ph");

      renderTablas();
      if (tablaSeleccionada) {
        renderTablaExaminar();
        renderFormularioInsertar();
        renderEditarTabla();
      }
      if (superSeleccionadaId) {
        renderResumenSuperTabla();
      }
      const vObj = document.getElementById("view-objetos");
      if (vObj && vObj.classList.contains("active")) {
        renderObjetosBD();
      }
      actualizarInfoExportar();
      renderHistorialYFavoritasSql();
    }

    function seleccionarTemaDesdeModal(modo) {
      const esClaro = modo === "light";
      document.body.classList.toggle("light", esClaro);
      localStorage.setItem("blood_studio_tema", esClaro ? "light" : "dark");
      if (document.getElementById("view-diagrama").classList.contains("active")) {
        dibujarLineasDiagrama();
      }
      abrirModalAjustes();
    }

    function cambiarIdiomaDesdeModal(lang) {
      aplicarIdioma(lang);
      abrirModalAjustes();
      setStatus(lang === "en" ? "Language switched to English." : "Idioma cambiado a Español.", "ok");
    }

    function abrirModalAjustes() {
      const fav = document.querySelector('link[rel="icon"]');
      const iconSrc = fav ? fav.href : "";
      const esClaro = document.body.classList.contains("light");
      abrirModal({
        titulo: t("settings_title"),
        bodyHtml: `
          <div class="field">
            <label>${esc(t("theme_label"))}</label>
            <div style="display:flex;gap:8px;">
              <button type="button" class="${!esClaro ? "btn-ok" : "btn-ghost"}" style="flex:1;" onclick="seleccionarTemaDesdeModal('dark')">${esc(t("theme_dark"))}</button>
              <button type="button" class="${esClaro ? "btn-ok" : "btn-ghost"}" style="flex:1;" onclick="seleccionarTemaDesdeModal('light')">${esc(t("theme_light"))}</button>
            </div>
          </div>

          <div class="field" style="margin-top:10px;">
            <label for="cfg-idioma">${esc(t("lang_label"))}</label>
            <select id="cfg-idioma" onchange="cambiarIdiomaDesdeModal(this.value)" style="width:100%;">
              <option value="es" ${idiomaActual === "es" ? "selected" : ""}>Español (ES)</option>
              <option value="en" ${idiomaActual === "en" ? "selected" : ""}>English (EN)</option>
            </select>
          </div>

          <div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border);">
            <div style="font-size:0.78rem;text-transform:uppercase;letter-spacing:0.05em;color:var(--muted);font-weight:700;margin-bottom:10px;">
              ${esc(t("credits_title"))}
            </div>
            <div style="display:flex;gap:12px;align-items:center;background:var(--panel-dark);border:1px solid var(--border);border-radius:10px;padding:12px;">
              ${iconSrc ? `<img src="${iconSrc}" alt="Blood DBMS" style="width:44px;height:44px;border-radius:10px;flex-shrink:0;">` : ""}
              <div style="min-width:0;">
                <div style="font-weight:700;font-size:1rem;color:var(--text);">Blood DBMS <span style="font-size:0.75rem;font-weight:600;color:var(--accent);margin-left:4px;">v1.0</span></div>
                <div style="font-size:0.82rem;color:var(--muted);margin-top:3px;line-height:1.45;">${esc(t("credits_desc"))}</div>
                <div style="font-size:0.76rem;color:var(--muted);margin-top:6px;font-family:Consolas,monospace;">${esc(t("credits_stack"))}</div>
                <div style="font-size:0.78rem;color:var(--text);margin-top:4px;font-weight:600;">${esc(t("credits_authors"))}</div>
              </div>
            </div>
          </div>`,
        footHtml: `<button class="btn-ok" onclick="cerrarModal()">${esc(t("close"))}</button>`
      });
    }

    const _urlParams = new URLSearchParams(window.location.search);
    if (_urlParams.get("lang") === "en" || _urlParams.get("lang") === "es") {
      idiomaActual = _urlParams.get("lang");
    }
    if (_urlParams.get("db")) {
      dbInput.value = _urlParams.get("db");
    }
    const _fav = document.querySelector('link[rel="icon"]');
    const _bIcon = document.getElementById("brand-icon");
    if (_fav && _bIcon) _bIcon.src = _fav.href;
    renderHistorialYFavoritasSql();
    aplicarTemaGuardado();
    aplicarIdioma(idiomaActual);
    cargarTablas();
