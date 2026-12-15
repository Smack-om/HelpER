/* HelpER — application */
(function (root) {
  'use strict';

  const ER = root.ER;
  const U = ER.util;
  const STORAGE_KEY = 'er-gost:v2';
  const LEGACY_KEY = 'er-gost:v1';
  const DEFAULTS = {
    mode: 'sql',
    notation: 'crow',
    theme: 'light',
    showTypes: true,
    showKeys: true,
    showRows: true,
    showGrid: true,
    frame: false,
    spread: true,
    corners: 'sharp',
    edgeWidth: 1,
    markerSize: 1,
    anchorSpread: 9,
    liveRoute: true,
    arcs: true,
    title: 'Схема данных',
    editorWidth: 460
  };

  const DEFAULT_STYLE = {
    preset: 'mono',
    headerFill: '',
    headerInk: '',
    bodyFill: '',
    bodyNone: false,
    line: '',
    ink: '',
    type: ''
  };

  const SHOP_SQL = `-- Интернет-магазин: таблицы, ключи и связи
CREATE TABLE customers (
  id          INT PRIMARY KEY,
  full_name   VARCHAR(120) NOT NULL,
  email       VARCHAR(120) NOT NULL UNIQUE,
  phone       VARCHAR(20),
  created_at  TIMESTAMP NOT NULL
);

CREATE TABLE categories (
  id        INT PRIMARY KEY,
  parent_id INT REFERENCES categories(id),
  name      VARCHAR(80) NOT NULL
);

CREATE TABLE products (
  id          INT PRIMARY KEY,
  category_id INT REFERENCES categories(id),
  name        VARCHAR(160) NOT NULL,
  price       NUMERIC(12, 2) NOT NULL,
  stock       INT NOT NULL DEFAULT 0
);

CREATE TABLE orders (
  id          INT PRIMARY KEY,
  customer_id INT NOT NULL REFERENCES customers(id),
  status      VARCHAR(20) NOT NULL,
  total       NUMERIC(12, 2) NOT NULL,
  created_at  TIMESTAMP NOT NULL
);

CREATE TABLE order_items (
  order_id   INT NOT NULL,
  product_id INT NOT NULL,
  quantity   INT NOT NULL,
  price      NUMERIC(12, 2) NOT NULL,
  PRIMARY KEY (order_id, product_id),
  FOREIGN KEY (order_id) REFERENCES orders(id),
  FOREIGN KEY (product_id) REFERENCES products(id)
);`;

const LIBRARY_SQL = `-- Библиотека: составные ключи и ALTER TABLE
CREATE TABLE authors (
  id        INT PRIMARY KEY,
  full_name VARCHAR(150) NOT NULL,
  country   VARCHAR(60)
);

CREATE TABLE genres (
  id   INT PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE
);

CREATE TABLE books (
  id             INT PRIMARY KEY,
  title          VARCHAR(200) NOT NULL,
  author_id      INT NOT NULL,
  genre_id       INT REFERENCES genres(id),
  isbn           VARCHAR(20) UNIQUE,
  published_year SMALLINT
);

ALTER TABLE books
  ADD CONSTRAINT fk_books_author
  FOREIGN KEY (author_id) REFERENCES authors(id);

CREATE TABLE readers (
  id            INT PRIMARY KEY,
  full_name     VARCHAR(150) NOT NULL,
  email         VARCHAR(120) NOT NULL UNIQUE,
  registered_at DATE NOT NULL
);

CREATE TABLE loans (
  id          INT PRIMARY KEY,
  book_id     INT NOT NULL REFERENCES books(id),
  reader_id   INT NOT NULL REFERENCES readers(id),
  loaned_at   DATE NOT NULL,
  due_at      DATE NOT NULL,
  returned_at DATE
);`;

const HR_SQL = `-- Кадры и проекты: иерархия и связь многие-ко-многим
CREATE TABLE departments (
  id   INT PRIMARY KEY,
  name VARCHAR(80) NOT NULL
);

CREATE TABLE employees (
  id            INT PRIMARY KEY,
  department_id INT REFERENCES departments(id),
  manager_id    INT REFERENCES employees(id),
  full_name     VARCHAR(120) NOT NULL,
  email         VARCHAR(120) NOT NULL UNIQUE,
  hired_at      DATE NOT NULL
);

CREATE TABLE projects (
  id            INT PRIMARY KEY,
  department_id INT NOT NULL REFERENCES departments(id),
  name          VARCHAR(120) NOT NULL,
  started_at    DATE
);

CREATE TABLE assignments (
  employee_id INT NOT NULL,
  project_id  INT NOT NULL,
  role        VARCHAR(60) NOT NULL,
  hours       INT,
  PRIMARY KEY (employee_id, project_id),
  FOREIGN KEY (employee_id) REFERENCES employees(id),
  FOREIGN KEY (project_id) REFERENCES projects(id)
);`;

const SHOP_MERMAID = `erDiagram
    CUSTOMER {
        int id PK
        string full_name
        string email UK
        string phone
    }
    CATEGORY {
        int id PK
        int parent_id FK
        string name
    }
    PRODUCT {
        int id PK
        int category_id FK
        string name
        numeric price
        int stock
    }
    ORDER {
        int id PK
        int customer_id FK
        timestamp created_at
        string status
        numeric total
    }
    ORDER_ITEM {
        int order_id PK,FK
        int product_id PK,FK
        int quantity
        numeric price
    }
    CUSTOMER ||--o{ ORDER : "оформляет"
    CATEGORY |o--o{ PRODUCT : "включает"
    CATEGORY |o--o{ CATEGORY : "подкатегории"
    ORDER ||--|{ ORDER_ITEM : "содержит"
    PRODUCT ||--o{ ORDER_ITEM : "входит в"`;

const UNIVERSITY_MERMAID = `erDiagram
    STUDENT {
        int id PK
        string full_name
        string group_name
        string email UK
    }
    TEACHER {
        int id PK
        string full_name
        string degree
    }
    COURSE {
        int id PK
        int teacher_id FK
        string title
        int credits
    }
    ENROLLMENT {
        int student_id PK,FK
        int course_id PK,FK
        date enrolled_at
        int grade
    }
    TEACHER ||--o{ COURSE : "ведёт"
    STUDENT ||--o{ ENROLLMENT : "записан"
    COURSE ||--o{ ENROLLMENT : "набирает"`;

  const EXAMPLES = [
    { id: 'shop-sql', mode: 'sql', label: 'Магазин — SQL', title: 'Схема данных интернет-магазина', code: SHOP_SQL },
    { id: 'library-sql', mode: 'sql', label: 'Библиотека — SQL', title: 'Схема данных библиотеки', code: LIBRARY_SQL },
    { id: 'hr-sql', mode: 'sql', label: 'Кадры и проекты — SQL', title: 'Схема данных отдела кадров', code: HR_SQL },
    { id: 'shop-mermaid', mode: 'mermaid', label: 'Магазин — Mermaid', title: 'Схема данных интернет-магазина', code: SHOP_MERMAID },
    { id: 'university-mermaid', mode: 'mermaid', label: 'Университет — Mermaid', title: 'Схема данных университета', code: UNIVERSITY_MERMAID }
  ];

  const state = {
    mode: DEFAULTS.mode,
    code: { sql: SHOP_SQL, mermaid: SHOP_MERMAID },
    notation: DEFAULTS.notation,
    theme: DEFAULTS.theme,
    showTypes: DEFAULTS.showTypes,
    showKeys: DEFAULTS.showKeys,
    showRows: DEFAULTS.showRows,
    showGrid: DEFAULTS.showGrid,
    frame: DEFAULTS.frame,
    spread: DEFAULTS.spread,
    corners: DEFAULTS.corners,
    edgeWidth: DEFAULTS.edgeWidth,
    markerSize: DEFAULTS.markerSize,
    anchorSpread: DEFAULTS.anchorSpread,
    liveRoute: DEFAULTS.liveRoute,
    arcs: DEFAULTS.arcs,
    renames: { tables: {}, fields: {} },
    style: Object.assign({}, DEFAULT_STYLE),
    title: DEFAULTS.title,
    editorWidth: DEFAULTS.editorWidth,
    model: null,
    view: { x: 0, y: 0, k: 1 },
    viewTouched: false,
    selected: null,
    selectedRel: null,
    manual: { sig: '', pos: {}, routes: {} },
    signature: '',
    lastBox: null,
    drag: null,
    edgeDrag: null,
    pan: null,
    resizing: false,
    issues: { errors: [], warnings: [] }
  };

  const els = {};
  let saveTimer = 0;
  let rebuildTimer = 0;
  let toastTimer = 0;
  let titleTimer = 0;
  let hintTimer = 0;
  let inlineEditCtx = null;

  /* History of manual layout changes (table moves, line edits, resets). */
  const undoStack = [];
  const UNDO_LIMIT = 80;

  function $(id) { return document.getElementById(id); }

  function init() {
    els.app = $('app');
    els.editor = $('editor');
    els.editorPane = $('editorPane');
    els.gutter = $('gutter');
    els.editorLanguage = $('editorLanguage');
    els.editorMeta = $('editorMeta');
    els.modeTabs = $('modeTabs');
    els.exampleSelect = $('exampleSelect');
    els.parsePill = $('parsePill');
    els.parsePillText = $('parsePillText');
    els.diagram = $('diagram');
    els.canvas = $('canvasWrap');
    els.emptyState = $('emptyState');
    els.notice = $('notice');
    els.noticeTitle = $('noticeTitle');
    els.noticeText = $('noticeText');
    els.noticeClose = $('noticeClose');
    els.canvasHint = $('canvasHint');
    els.zoomLabel = $('zoomLabel');
    els.zoomInBtn = $('zoomInBtn');
    els.zoomOutBtn = $('zoomOutBtn');
    els.fitBtn = $('fitBtn');
    els.layoutBtn = $('layoutBtn');
    els.arrangeBtn = $('arrangeBtn');
    els.settingsBtn = $('settingsBtn');
    els.settingsPopover = $('settingsPopover');
    els.settingsClose = $('settingsClose');
    els.notationSeg = $('notationSeg');
    els.themeSeg = $('themeSeg');
    els.titleInput = $('titleInput');
    els.optTypes = $('optTypes');
    els.optKeys = $('optKeys');
    els.optRows = $('optRows');
    els.optGrid = $('optGrid');
    els.optFrame = $('optFrame');
    els.optSpread = $('optSpread');
    els.optArcs = $('optArcs');
    els.cornerSeg = $('cornerSeg');
    els.stylePreset = $('stylePreset');
    els.styleHeaderFill = $('styleHeaderFill');
    els.styleHeaderInk = $('styleHeaderInk');
    els.styleBodyFill = $('styleBodyFill');
    els.styleLine = $('styleLine');
    els.styleInk = $('styleInk');
    els.styleType = $('styleType');
    els.edgeWidth = $('edgeWidth');
    els.edgeWidthValue = $('edgeWidthValue');
    els.markerSize = $('markerSize');
    els.markerSizeValue = $('markerSizeValue');
    els.anchorSpread = $('anchorSpread');
    els.anchorSpreadValue = $('anchorSpreadValue');
    els.optLiveRoute = $('optLiveRoute');
    els.optBodyNone = $('optBodyNone');
    els.resetStyleBtn = $('resetStyleBtn');
    els.resetRoutesBtn = $('resetRoutesBtn');
    els.resetLayoutBtn = $('resetLayoutBtn');
    els.lineTools = $('lineTools');
    els.lineToolsLabel = $('lineToolsLabel');
    els.lineResetBtn = $('lineResetBtn');
    els.lineDoneBtn = $('lineDoneBtn');
    els.exportBtn = $('exportBtn');
    els.exportMenu = $('exportMenu');
    els.helpBtn = $('helpBtn');
    els.helpDialog = $('helpDialog');
    els.helpClose = $('helpClose');
    els.docTitleBtn = $('docTitleBtn');
    els.splitter = $('splitter');
    els.statEntities = $('statEntities');
    els.statRelations = $('statRelations');
    els.statAttrs = $('statAttrs');
    els.statSource = $('statSource');
    els.statHealth = $('statHealth');
    els.statHealthText = $('statHealthText');
    els.toast = $('toast');

    loadStored();
    els.editor.value = state.code[state.mode];
    populateExamples();
    syncControls();
    applyTheme();
    applyGrid();
    updateTitle();
    updateGutter();
    updateEditorMeta();
    bindEvents();
    createInlineEditor();

    rebuild({ forceFit: true, initial: true });
    save();

    hintTimer = setTimeout(function () { els.canvasHint.classList.add('fade'); }, 6000);

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(U.debounce(function () {
        if (!state.viewTouched && state.lastBox) fitToBox(state.lastBox);
      }, 80));
      ro.observe(els.canvas);
    } else {
      window.addEventListener('resize', U.debounce(function () {
        if (!state.viewTouched && state.lastBox) fitToBox(state.lastBox);
      }, 120));
    }
  }

  /* ============================ persistence ============================ */

  function loadStored() {
    let saved = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) saved = JSON.parse(raw);
    } catch (err) { saved = null; }
    if (!saved || typeof saved !== 'object') {
      // Keep the diagram from the older storage version, but adopt the new
      // visual defaults (monochrome, Crow's foot, no labels).
      try {
        const legacyRaw = localStorage.getItem(LEGACY_KEY);
        if (legacyRaw) {
          const legacy = JSON.parse(legacyRaw);
          if (legacy && typeof legacy === 'object') {
            saved = {
              mode: legacy.mode,
              code: legacy.code,
              title: legacy.title,
              theme: legacy.theme,
              showTypes: legacy.showTypes,
              showKeys: legacy.showKeys,
              showGrid: legacy.showGrid,
              frame: legacy.frame,
              editorWidth: legacy.editorWidth
            };
          }
        }
      } catch (err) { saved = null; }
    }
    if (!saved || typeof saved !== 'object') return;
    if (saved.mode === 'sql' || saved.mode === 'mermaid') state.mode = saved.mode;
    if (saved.code && typeof saved.code === 'object') {
      if (typeof saved.code.sql === 'string') state.code.sql = saved.code.sql;
      if (typeof saved.code.mermaid === 'string') state.code.mermaid = saved.code.mermaid;
    }
    ['notation', 'theme', 'title'].forEach(function (key) {
      if (typeof saved[key] === 'string' && saved[key]) state[key] = saved[key];
    });
    ['showTypes', 'showKeys', 'showRows', 'showGrid', 'frame', 'spread'].forEach(function (key) {
      if (typeof saved[key] === 'boolean') state[key] = saved[key];
    });
    if (saved.corners === 'sharp' || saved.corners === 'round') state.corners = saved.corners;
    if (typeof saved.edgeWidth === 'number' && isFinite(saved.edgeWidth)) {
      state.edgeWidth = U.clamp(saved.edgeWidth, 0.5, 3);
    }
    if (typeof saved.markerSize === 'number' && isFinite(saved.markerSize)) {
      state.markerSize = U.clamp(saved.markerSize, 0.3, 1.8);
    }
    if (typeof saved.anchorSpread === 'number' && isFinite(saved.anchorSpread)) {
      state.anchorSpread = U.clamp(Math.round(saved.anchorSpread), 4, 24);
    }
    if (typeof saved.liveRoute === 'boolean') state.liveRoute = saved.liveRoute;
    if (typeof saved.arcs === 'boolean') state.arcs = saved.arcs;
    if (saved.renames && typeof saved.renames === 'object') {
      ['tables', 'fields'].forEach(function (group) {
        const source = saved.renames[group];
        if (!source || typeof source !== 'object') return;
        Object.keys(source).forEach(function (key) {
          if (typeof source[key] === 'string' && source[key].trim()) {
            state.renames[group][key] = source[key].trim();
          }
        });
      });
    }
    if (saved.style && typeof saved.style === 'object') {
      Object.keys(DEFAULT_STYLE).forEach(function (key) {
        if (typeof saved.style[key] === typeof DEFAULT_STYLE[key]) {
          state.style[key] = saved.style[key];
        }
      });
    }
    if (state.style.preset !== 'custom' && !(ER.STYLE_PRESETS && ER.STYLE_PRESETS[state.style.preset])) {
      state.style.preset = 'mono';
    }
    if (typeof saved.editorWidth === 'number' && isFinite(saved.editorWidth)) {
      state.editorWidth = U.clamp(saved.editorWidth, 320, 700);
    }
    if (saved.manual && typeof saved.manual === 'object' && typeof saved.manual.sig === 'string' && saved.manual.pos && typeof saved.manual.pos === 'object') {
      state.manual = {
        sig: saved.manual.sig,
        pos: saved.manual.pos,
        routes: (saved.manual.routes && typeof saved.manual.routes === 'object') ? saved.manual.routes : {}
      };
    }
  }

  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          mode: state.mode,
          code: state.code,
          notation: state.notation,
          theme: state.theme,
          showTypes: state.showTypes,
          showKeys: state.showKeys,
          showRows: state.showRows,
          showGrid: state.showGrid,
          frame: state.frame,
          spread: state.spread,
          corners: state.corners,
          edgeWidth: state.edgeWidth,
          markerSize: state.markerSize,
          anchorSpread: state.anchorSpread,
          liveRoute: state.liveRoute,
          arcs: state.arcs,
          renames: state.renames,
          style: state.style,
          title: state.title,
          editorWidth: state.editorWidth,
          manual: state.manual
        }));
      } catch (err) { /* storage may be unavailable */ }
    }, 350);
  }

  /* ============================ controls ============================ */

  function populateExamples() {
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Примеры схем…';
    els.exampleSelect.appendChild(placeholder);
    const groups = { sql: document.createElement('optgroup'), mermaid: document.createElement('optgroup') };
    groups.sql.label = 'SQL DDL';
    groups.mermaid.label = 'Mermaid ER';
    EXAMPLES.forEach(function (example) {
      const option = document.createElement('option');
      option.value = example.id;
      option.textContent = example.label;
      groups[example.mode].appendChild(option);
    });
    els.exampleSelect.appendChild(groups.sql);
    els.exampleSelect.appendChild(groups.mermaid);
  }

  function syncControls() {
    els.modeTabs.querySelectorAll('button').forEach(function (button) {
      const active = button.dataset.mode === state.mode;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    els.notationSeg.querySelectorAll('button').forEach(function (button) {
      button.classList.toggle('active', button.dataset.notation === state.notation);
    });
    els.themeSeg.querySelectorAll('button').forEach(function (button) {
      button.classList.toggle('active', button.dataset.theme === state.theme);
    });
    els.optTypes.checked = state.showTypes;
    els.optKeys.checked = state.showKeys;
    els.optRows.checked = state.showRows;
    els.optGrid.checked = state.showGrid;
    els.optFrame.checked = state.frame;
    els.optSpread.checked = state.spread;
    if (els.optArcs) els.optArcs.checked = state.arcs;
    if (els.optLiveRoute) els.optLiveRoute.checked = state.liveRoute;
    els.cornerSeg.querySelectorAll('button').forEach(function (button) {
      button.classList.toggle('active', button.dataset.corners === state.corners);
    });
    syncEdgeControls();
    syncStyleControls();
    els.titleInput.value = state.title;
    els.editorLanguage.textContent = state.mode === 'sql' ? 'SQL DDL' : 'Mermaid ER';
    els.editor.placeholder = state.mode === 'sql'
      ? 'CREATE TABLE users (\n  id INT PRIMARY KEY,\n  name VARCHAR(120) NOT NULL\n);'
      : 'erDiagram\n  USER {\n    int id PK\n    string name\n  }';
    applyEditorWidth();
  }

  function syncStyleControls() {
    if (!els.stylePreset) return;
    els.stylePreset.value = state.style.preset || 'mono';
    els.optBodyNone.checked = !!state.style.bodyNone;
    const theme = ER.resolveTheme ? ER.resolveTheme(state) : null;
    if (!theme) return;
    function color(value, fallback) {
      return /^#[0-9a-f]{6}$/i.test(value || '') ? value : fallback;
    }
    els.styleHeaderFill.value = color(theme.headerFill, '#ffffff');
    els.styleHeaderInk.value = color(theme.headerInk, '#000000');
    els.styleBodyFill.value = color(theme.entityFill, '#ffffff');
    els.styleLine.value = color(theme.edge, '#000000');
    els.styleInk.value = color(theme.ink, '#000000');
    els.styleType.value = color(theme.type, '#444444');
  }

  function formatEdgeWidth(value) {
    const rounded = Math.round(value * 100) / 100;
    return String(rounded).replace('.', ',') + ' px';
  }

  function syncEdgeControls() {
    if (!els.edgeWidth) return;
    els.edgeWidth.value = state.edgeWidth;
    els.edgeWidthValue.textContent = formatEdgeWidth(state.edgeWidth);
    els.markerSize.value = state.markerSize;
    els.markerSizeValue.textContent = Math.round(state.markerSize * 100) + '%';
    if (els.anchorSpread) {
      els.anchorSpread.value = state.anchorSpread;
      els.anchorSpreadValue.textContent = Math.round(state.anchorSpread) + ' px';
    }
  }

  function routeOptions() {
    return {
      spread: state.spread,
      anchorSpread: state.anchorSpread,
      avoidCrossings: true
    };
  }

  /** Freeze the currently visible preset into explicit colours before a tweak. */
  function ensureCustomStyle() {
    if (state.style.preset === 'custom') return;
    const theme = ER.resolveTheme(state);
    state.style.headerFill = theme.headerFill;
    state.style.headerInk = theme.headerInk;
    state.style.bodyFill = theme.entityFill;
    state.style.line = theme.edge;
    state.style.ink = theme.ink;
    state.style.type = theme.type;
    state.style.preset = 'custom';
  }

  function applyEditorWidth() {
    if (window.innerWidth <= 960) {
      els.editorPane.style.width = '';
      return;
    }
    els.editorPane.style.width = state.editorWidth + 'px';
  }

  function applyTheme() {
    els.app.dataset.canvasTheme = state.theme;
  }

  function applyGrid() {
    els.canvas.classList.toggle('no-grid', !state.showGrid);
  }

  function updateTitle() {
    els.docTitleBtn.textContent = state.title || 'Схема данных';
    els.docTitleBtn.title = 'Название: ' + (state.title || 'Схема данных');
  }

  /* ============================ editor ============================ */

  function updateGutter() {
    const value = els.editor.value;
    const lines = value.split('\n').length;
    const errorLines = new Set();
    const warnLines = new Set();
    state.issues.errors.forEach(function (issue) { if (issue.line) errorLines.add(issue.line); });
    state.issues.warnings.forEach(function (issue) { if (issue.line) warnLines.add(issue.line); });
    let html = '';
    for (let i = 1; i <= lines; i++) {
      let cls = 'ln';
      if (errorLines.has(i)) cls += ' err';
      else if (warnLines.has(i)) cls += ' warn';
      html += '<span class="' + cls + '">' + i + '</span>';
    }
    els.gutter.innerHTML = html;
    els.gutter.scrollTop = els.editor.scrollTop;
  }

  function updateEditorMeta() {
    const lines = els.editor.value.split('\n').length;
    els.editorMeta.textContent = lines + ' ' + U.plural(lines, 'строка', 'строки', 'строк') + ' · UTF-8';
  }

  function onEditorInput() {
    state.code[state.mode] = els.editor.value;
    updateGutter();
    updateEditorMeta();
    clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(function () { rebuild(); }, 320);
    save();
  }

  function scheduleRebuild(delay) {
    clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(function () { rebuild(); }, delay == null ? 0 : delay);
  }

  /* ============================ build / render ============================ */

  function computeSignature(model) {
    const entities = model.entities.map(function (e) { return e.id; }).sort().join(',');
    const relations = model.relations.map(function (r) { return r.from + '>' + r.to; }).sort().join(',');
    return entities + '|' + relations;
  }

  function renameFieldKey(entityId, attrName) {
    return entityId + '\u0000' + attrName;
  }

  /** Apply display-name overrides after parsing; anchors keep the real names. */
  function applyRenames(model) {
    const tables = (state.renames && state.renames.tables) || {};
    const fields = (state.renames && state.renames.fields) || {};
    model.entities.forEach(function (entity) {
      const tableLabel = tables[entity.id];
      if (typeof tableLabel === 'string' && tableLabel.trim()) entity.editLabel = tableLabel.trim();
      entity.attrs.forEach(function (attr) {
        const fieldLabel = fields[renameFieldKey(entity.id, attr.name)];
        if (typeof fieldLabel === 'string' && fieldLabel.trim()) attr.editLabel = fieldLabel.trim();
      });
    });
  }

  function rebuild(opts) {
    opts = opts || {};
    const parser = state.mode === 'sql' ? ER.parseSQL : ER.parseMermaid;
    let result;
    try {
      result = parser(state.code[state.mode]);
    } catch (err) {
      state.issues = { errors: [{ line: 1, message: 'Не удалось разобрать код: ' + err.message }], warnings: [] };
      updateGutter();
      updateStatus();
      showNotice('error', 'Ошибка разбора', state.issues.errors[0].message);
      return;
    }

    const errors = result.errors || [];
    const warnings = result.warnings || [];
    state.issues = { errors: errors, warnings: warnings };

    const oldModel = state.model;
    if (state.selected && !result.entities.some(function (e) { return e.id === state.selected; })) {
      state.selected = null;
    }
    if (state.selectedRel && !result.relations.some(function (r) { return r.id === state.selectedRel; })) {
      state.selectedRel = null;
    }

    applyRenames(result);
    ER.measureModel(result, state);
    const sig = computeSignature(result);
    const structural = sig !== state.signature;

    if (!opts.keepUndo && (structural || opts.forceLayout)) undoStack.length = 0;

    if (opts.forceLayout) {
      state.manual = { sig: '', pos: {}, routes: {} };
    } else if (state.manual.sig && state.manual.sig !== sig) {
      state.manual = { sig: '', pos: {}, routes: {} };
    }

    if (opts.forceLayout) {
      ER.layoutModel(result);
    } else if (state.manual.sig === sig && Object.keys(state.manual.pos).length) {
      applyManualPositions(result);
    } else if (!structural && oldModel) {
      copyPositions(oldModel, result);
    } else {
      ER.layoutModel(result);
    }

    state.model = result;
    state.signature = sig;
    ER.routeModel(result, routeOptions());
    applyManualRoutes(result);

    if (!result.entities.length) {
      els.diagram.innerHTML = '';
      els.emptyState.hidden = false;
      state.lastBox = null;
      updateStats();
      updateStatus();
      updateGutter();
      updateEditorMeta();
      updateLineTools();
      if (errors.length) {
        showNotice('error', 'Ошибка разбора', errors[0].message + (errors[0].line ? ' · строка ' + errors[0].line : ''));
      } else if (warnings.length) {
        showNotice('warn', 'Замечание', warnings[0].message);
      } else {
        hideNotice();
      }
      save();
      return;
    }

    els.emptyState.hidden = true;
    let rendered;
    try {
      rendered = ER.render(els.diagram, result, state);
    } catch (err) {
      showNotice('error', 'Ошибка отрисовки', err.message);
      return;
    }
    state.lastBox = rendered.bbox;
    applyView();
    updateLineTools();

    if (opts.forceFit || !state.viewTouched) {
      fitToBox(rendered.bbox);
    }

    updateStats();
    updateStatus();
    updateGutter();
    updateEditorMeta();

    if (errors.length) {
      showNotice('error', 'Ошибка разбора', errors[0].message + (errors[0].line ? ' · строка ' + errors[0].line : ''));
    } else {
      hideNotice();
    }
    save();
  }

  function copyPositions(source, target) {
    const map = new Map(source.entities.map(function (e) { return [e.id, e]; }));
    target.entities.forEach(function (entity) {
      const prev = map.get(entity.id);
      if (prev) {
        entity.x = prev.x;
        entity.y = prev.y;
      }
    });
  }

  function applyManualPositions(model) {
    model.entities.forEach(function (entity) {
      const pos = state.manual.pos[entity.id];
      if (pos && isFinite(pos[0]) && isFinite(pos[1])) {
        entity.x = pos[0];
        entity.y = pos[1];
      }
    });
  }

  function closePoint(point, target) {
    return Math.abs(point.x - target.x) <= 2 && Math.abs(point.y - target.y) <= 2;
  }

  /** Orientation of every saved segment: 'h' (horizontal) or 'v' (vertical). */
  function manualAxes(points) {
    const axes = [];
    for (let i = 0; i < points.length - 1; i++) {
      const dx = Math.abs(points[i + 1].x - points[i].x);
      const dy = Math.abs(points[i + 1].y - points[i].y);
      if (dx < 0.3 && dy < 0.3) return null;
      axes.push(dy <= dx ? 'h' : 'v');
    }
    return axes;
  }

  function anchorAxis(anchor) {
    return anchor && anchor.dir && Math.abs(anchor.dir.x) > 0.5 ? 'h' : 'v';
  }

  /**
   * Rebuild a hand-tuned route between new anchors while keeping the exact
   * sequence of horizontal/vertical segments. The tables can move, but the
   * line never gains or loses elbows.
   */
  function rebuildManualRoute(start, end, saved, axes) {
    const n = saved.length - 1;
    if (!axes || axes.length !== n || n < 1) return null;
    if (n === 1) return [{ x: start.x, y: start.y }, { x: end.x, y: end.y }];
    if (anchorAxis(start) !== axes[0] || anchorAxis(end) !== axes[n - 1]) return null;
    for (let i = 1; i < axes.length; i++) {
      if (axes[i] === axes[i - 1]) return null;
    }
    const dFrom = { x: start.x - saved[0].x, y: start.y - saved[0].y };
    const dTo = { x: end.x - saved[n].x, y: end.y - saved[n].y };
    const out = [{ x: start.x, y: start.y }];
    for (let i = 0; i < n - 1; i++) {
      const prev = out[i];
      if (i === n - 2) {
        // The elbow before the target is fully determined by the previous
        // segment and the last one.
        if (axes[i] === 'h') out.push({ x: end.x, y: prev.y });
        else out.push({ x: prev.x, y: end.y });
      } else {
        const k = i + 1;
        const t = k / n;
        const sx = saved[k].x + dFrom.x * (1 - t) + dTo.x * t;
        const sy = saved[k].y + dFrom.y * (1 - t) + dTo.y * t;
        if (axes[i] === 'h') out.push({ x: sx, y: prev.y });
        else out.push({ x: prev.x, y: sy });
      }
    }
    out.push({ x: end.x, y: end.y });
    return out;
  }

  function applyManualRoutes(model) {
    const routes = state.manual.routes;
    if (!routes) return;
    model.relations.forEach(function (rel) {
      const saved = routes[rel.id];
      if (!saved || saved.length < 2 || !rel._route || !rel._route.points) return;
      const palette = rel._route.points;
      if (palette.length < 2) return;
      const savedPoints = saved.map(function (pair) { return { x: pair[0], y: pair[1] }; });
      const fromAnchor = rel._route.from || palette[0];
      const toAnchor = rel._route.to || palette[palette.length - 1];
      let points;
      if (closePoint(savedPoints[0], fromAnchor) &&
          closePoint(savedPoints[savedPoints.length - 1], toAnchor)) {
        points = savedPoints.slice();
      } else {
        points = rebuildManualRoute(fromAnchor, toAnchor, savedPoints, manualAxes(savedPoints));
        if (!points) return;
        if (ER.routeHitsEntities && ER.routeHitsEntities(points, rel.from, rel.to, model.entities)) {
          return;
        }
      }
      // Keep the original anchor objects: they carry the border normal that
      // the cardinality marks (crow's foot / tick) are drawn from.
      points[0] = fromAnchor;
      points[points.length - 1] = toAnchor;
      rel._route.points = points;
      rel._route.from = fromAnchor;
      rel._route.to = toAnchor;
      rel._route.manual = true;
    });
  }

  function storeManualRoute(rel) {
    if (!rel || !rel._route || !rel._route.points) return;
    if (!state.manual.routes) state.manual.routes = {};
    state.manual.routes[rel.id] = rel._route.points.map(function (point) {
      return [Math.round(point.x * 10) / 10, Math.round(point.y * 10) / 10];
    });
    state.manual.sig = state.signature;
  }

  function snapshotManual() {
    if (!state.model) return;
    const pos = {};
    state.model.entities.forEach(function (e) {
      pos[e.id] = [Math.round(e.x), Math.round(e.y)];
    });
    state.manual.sig = state.signature;
    state.manual.pos = pos;
    if (!state.manual.routes) state.manual.routes = {};
  }

  function renderOnly() {
    if (!state.model || !state.model.entities.length) return;
    const rendered = ER.render(els.diagram, state.model, state);
    state.lastBox = rendered.bbox;
    applyView();
    updateLineTools();
  }

  function updateLineTools() {
    if (!els.lineTools) return;
    const rel = state.selectedRel && state.model
      ? state.model.relations.filter(function (item) { return item.id === state.selectedRel; })[0]
      : null;
    if (!rel) {
      els.lineTools.hidden = true;
      return;
    }
    const byId = new Map(state.model.entities.map(function (e) { return [e.id, e]; }));
    const from = byId.get(rel.from);
    const to = byId.get(rel.to);
    els.lineToolsLabel.textContent = (from ? ER.entityTitle(from) : '?') + ' → ' + (to ? ER.entityTitle(to) : '?');
    els.lineTools.hidden = false;
  }

  function cloneManual(manual) {
    return {
      sig: manual && manual.sig ? manual.sig : '',
      pos: JSON.parse(JSON.stringify((manual && manual.pos) || {})),
      routes: JSON.parse(JSON.stringify((manual && manual.routes) || {}))
    };
  }

  function cloneRenames(renames) {
    return {
      tables: JSON.parse(JSON.stringify((renames && renames.tables) || {})),
      fields: JSON.parse(JSON.stringify((renames && renames.fields) || {}))
    };
  }

  function captureCoords() {
    const coords = {};
    if (state.model) {
      state.model.entities.forEach(function (entity) {
        coords[entity.id] = [entity.x, entity.y];
      });
    }
    return coords;
  }

  /** Remember the manual layout before a change so Ctrl+Z can restore it. */
  function pushUndo() {
    if (!state.model || !state.model.entities.length) return;
    undoStack.push({
      sig: state.signature,
      manual: cloneManual(state.manual),
      renames: cloneRenames(state.renames),
      coords: captureCoords()
    });
    if (undoStack.length > UNDO_LIMIT) undoStack.shift();
  }

  function undo() {
    const snapshot = undoStack.pop();
    if (!snapshot) {
      toast('Нечего отменять');
      return;
    }
    if (!state.model || snapshot.sig !== state.signature) {
      undoStack.length = 0;
      toast('История отмены устарела', 'warn');
      return;
    }
    const namesBefore = JSON.stringify(state.renames);
    state.manual = cloneManual(snapshot.manual);
    state.renames = cloneRenames(snapshot.renames);
    state.model.entities.forEach(function (entity) {
      const coords = snapshot.coords[entity.id];
      if (coords) {
        entity.x = coords[0];
        entity.y = coords[1];
      }
    });
    state.selectedRel = null;
    if (JSON.stringify(state.renames) !== namesBefore) {
      // Labels affect the measured width, so rebuild the model around the
      // restored names while keeping the manual layout and history.
      rebuild({ keepUndo: true });
    } else {
      reroute();
      renderOnly();
    }
    save();
    toast('Действие отменено');
  }

  function resetRoute(id) {
    if (!state.model) return;
    pushUndo();
    if (state.manual.routes) delete state.manual.routes[id];
    ER.routeModel(state.model, routeOptions());
    applyManualRoutes(state.model);
    renderOnly();
    save();
  }

  function resetAllRoutes() {
    if (!state.model) return;
    pushUndo();
    state.manual.routes = {};
    ER.routeModel(state.model, routeOptions());
    renderOnly();
    save();
  }

  /** Reparse the editor immediately and lay the schema out from scratch. */
  function rebuildNow(opts) {
    clearTimeout(rebuildTimer);
    state.code[state.mode] = els.editor.value;
    rebuild(Object.assign({ forceLayout: true, forceFit: true }, opts || {}));
    state.viewTouched = false;
  }

  /* ============================ view ============================ */

  function applyView() {
    const view = state.view;
    const group = els.diagram.querySelector('.viewport');
    if (group) {
      group.setAttribute('transform', 'translate(' + view.x + ' ' + view.y + ') scale(' + view.k + ')');
    }
    els.zoomLabel.textContent = Math.round(view.k * 100) + '%';
  }

  function fitToBox(box) {
    if (!box) return;
    const width = els.canvas.clientWidth;
    const height = els.canvas.clientHeight;
    if (!width || !height) {
      setTimeout(function () { fitToBox(box); }, 60);
      return;
    }
    const margin = Math.min(64, Math.max(28, width * 0.04));
    const k = Math.min((width - margin * 2) / Math.max(1, box.width), (height - margin * 2) / Math.max(1, box.height), 1.7);
    const scale = U.clamp(k, 0.08, 2.5);
    state.view = {
      k: scale,
      x: (width - box.width * scale) / 2 - box.x * scale,
      y: (height - box.height * scale) / 2 - box.y * scale
    };
    state.viewTouched = false;
    applyView();
  }

  function zoomAt(cx, cy, factor) {
    const view = state.view;
    const k = U.clamp(view.k * factor, 0.1, 3);
    const wx = (cx - view.x) / view.k;
    const wy = (cy - view.y) / view.k;
    state.view = { k: k, x: cx - wx * k, y: cy - wy * k };
    state.viewTouched = true;
    applyView();
  }

  function zoomCenter(factor) {
    zoomAt(els.canvas.clientWidth / 2, els.canvas.clientHeight / 2, factor);
  }

  /* ============================ status / notices ============================ */

  function setStat(id, count, forms) {
    const b = els[id];
    if (!b) return;
    b.textContent = count;
    const parent = b.parentElement;
    Array.from(parent.childNodes).forEach(function (node) {
      if (node.nodeType === 3) parent.removeChild(node);
    });
    parent.appendChild(document.createTextNode(' ' + U.plural(count, forms[0], forms[1], forms[2])));
  }

  function updateStats() {
    const model = state.model;
    const entities = model ? model.entities.length : 0;
    const relations = model ? model.relations.length : 0;
    let attrs = 0;
    if (model) model.entities.forEach(function (e) { attrs += e.attrs.length; });
    setStat('statEntities', entities, ['сущность', 'сущности', 'сущностей']);
    setStat('statRelations', relations, ['связь', 'связи', 'связей']);
    setStat('statAttrs', attrs, ['атрибут', 'атрибута', 'атрибутов']);
    els.statSource.textContent = state.mode === 'sql' ? 'SQL → ER' : 'Mermaid → ER';
  }

  function updateStatus() {
    const errors = state.issues.errors || [];
    const warnings = state.issues.warnings || [];
    let kind = 'ok';
    let pill = 'разобрано';
    let health = 'Готово';
    if (errors.length) {
      kind = 'error';
      pill = 'ошибка';
      health = errors[0].message;
      if (errors[0].line) health += ' · стр. ' + errors[0].line;
    } else if (warnings.length) {
      kind = 'warn';
      pill = 'предупреждений: ' + warnings.length;
      health = warnings[0].message;
      if (warnings[0].line) health += ' · стр. ' + warnings[0].line;
    }
    els.parsePill.dataset.state = kind;
    els.parsePillText.textContent = pill;
    els.statHealth.dataset.state = kind;
    els.statHealthText.textContent = health.length > 90 ? health.slice(0, 88) + '…' : health;
    els.statHealth.title = health;
  }

  function showNotice(kind, title, text) {
    els.notice.hidden = false;
    els.notice.dataset.kind = kind;
    els.noticeTitle.textContent = title;
    els.noticeText.textContent = text;
  }

  function hideNotice() {
    els.notice.hidden = true;
  }

  function toast(message, kind) {
    clearTimeout(toastTimer);
    els.toast.textContent = message;
    els.toast.className = 'toast' + (kind === 'error' ? ' error' : '');
    els.toast.hidden = false;
    toastTimer = setTimeout(function () { els.toast.hidden = true; }, 2600);
  }

  /* ============================ interactions ============================ */

  function bindEvents() {
    els.modeTabs.addEventListener('click', function (e) {
      const button = e.target.closest('button[data-mode]');
      if (button) switchMode(button.dataset.mode);
    });

    els.exampleSelect.addEventListener('change', function () {
      const example = EXAMPLES.find(function (item) { return item.id === els.exampleSelect.value; });
      if (example) loadExample(example);
      els.exampleSelect.value = '';
    });

    els.editor.addEventListener('input', onEditorInput);
    els.editor.addEventListener('scroll', function () { els.gutter.scrollTop = els.editor.scrollTop; });
    els.editor.addEventListener('keydown', function (e) {
      if (e.key === 'Tab') {
        e.preventDefault();
        if (e.shiftKey) {
          const start = els.editor.selectionStart;
          const before = els.editor.value.slice(0, start);
          const lineStart = before.lastIndexOf('\n') + 1;
          const indent = before.slice(lineStart);
          if (/^ {1,2}$/.test(indent)) {
            els.editor.setRangeText('', lineStart, start, 'end');
          }
        } else {
          els.editor.setRangeText('  ', els.editor.selectionStart, els.editor.selectionEnd, 'end');
        }
        onEditorInput();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        rebuildNow();
        toast('Схема перестроена');
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        exportSVG();
      }
    });

    els.noticeClose.addEventListener('click', hideNotice);

    els.zoomInBtn.addEventListener('click', function () { zoomCenter(1.2); });
    els.zoomOutBtn.addEventListener('click', function () { zoomCenter(1 / 1.2); });
    els.zoomLabel.addEventListener('click', function () {
      zoomAt(els.canvas.clientWidth / 2, els.canvas.clientHeight / 2, 1 / state.view.k);
    });
    els.fitBtn.addEventListener('click', function () {
      if (state.lastBox) fitToBox(state.lastBox);
    });
    els.layoutBtn.addEventListener('click', function () {
      pushUndo();
      rebuildNow({ keepUndo: true });
      toast('Схема перестроена');
    });
    els.arrangeBtn.addEventListener('click', function () {
      if (!state.model || !state.model.entities.length) {
        toast('Нет таблиц для перестановки', 'warn');
        return;
      }
      pushUndo();
      // A fresh arrangement replaces hand-tuned lines; undo restores them.
      state.manual.routes = {};
      const quality = ER.arrangeModel(state.model, routeOptions());
      snapshotManual();
      renderOnly();
      save();
      toast(quality && quality.cross === 0
        ? 'Таблицы переставлены · пересечений нет'
        : 'Таблицы переставлены');
    });

    els.canvas.addEventListener('wheel', onWheel, { passive: false });
    els.canvas.addEventListener('pointerdown', onCanvasPointerDown);
    els.canvas.addEventListener('dblclick', onCanvasDoubleClick);
    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('pointercancel', onWindowPointerUp);

    els.notationSeg.addEventListener('click', function (e) {
      const button = e.target.closest('button[data-notation]');
      if (!button || button.dataset.notation === state.notation) return;
      state.notation = button.dataset.notation;
      syncControls();
      renderOnly();
      save();
    });

    els.settingsBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      toggleSettings();
    });
    els.settingsClose.addEventListener('click', closeSettings);
    els.docTitleBtn.addEventListener('click', function () {
      openSettings();
      els.titleInput.focus();
      els.titleInput.select();
    });

    els.titleInput.addEventListener('input', function () {
      state.title = els.titleInput.value;
      updateTitle();
      clearTimeout(titleTimer);
      titleTimer = setTimeout(function () {
        if (state.frame) {
          renderOnly();
          if (!state.viewTouched && state.lastBox) fitToBox(state.lastBox);
        }
        save();
      }, 150);
    });

    els.themeSeg.addEventListener('click', function (e) {
      const button = e.target.closest('button[data-theme]');
      if (!button || button.dataset.theme === state.theme) return;
      state.theme = button.dataset.theme;
      applyTheme();
      syncControls();
      renderOnly();
      save();
    });

    els.cornerSeg.addEventListener('click', function (e) {
      const button = e.target.closest('button[data-corners]');
      if (!button || button.dataset.corners === state.corners) return;
      state.corners = button.dataset.corners;
      syncControls();
      renderOnly();
      save();
    });

    els.edgeWidth.addEventListener('input', function () {
      state.edgeWidth = U.clamp(parseFloat(els.edgeWidth.value) || 1, 0.5, 3);
      els.edgeWidthValue.textContent = formatEdgeWidth(state.edgeWidth);
      renderOnly();
      save();
    });

    els.markerSize.addEventListener('input', function () {
      state.markerSize = U.clamp(parseFloat(els.markerSize.value) || 1, 0.3, 1.8);
      els.markerSizeValue.textContent = Math.round(state.markerSize * 100) + '%';
      renderOnly();
      save();
    });

    els.anchorSpread.addEventListener('input', function () {
      state.anchorSpread = U.clamp(Math.round(parseFloat(els.anchorSpread.value) || 9), 4, 24);
      els.anchorSpreadValue.textContent = Math.round(state.anchorSpread) + ' px';
      if (state.model) {
        reroute();
        renderOnly();
      }
      save();
    });

    els.optLiveRoute.addEventListener('change', function () {
      state.liveRoute = els.optLiveRoute.checked;
      save();
    });

    els.stylePreset.addEventListener('change', function () {
      const value = els.stylePreset.value;
      if (value === 'custom') {
        ensureCustomStyle();
      } else {
        state.style.preset = value;
        state.style.headerFill = '';
        state.style.headerInk = '';
        state.style.bodyFill = '';
        state.style.bodyNone = false;
        state.style.line = '';
        state.style.ink = '';
        state.style.type = '';
      }
      syncStyleControls();
      renderOnly();
      save();
    });

    [['styleHeaderFill', 'headerFill'], ['styleHeaderInk', 'headerInk'], ['styleBodyFill', 'bodyFill'], ['styleLine', 'line'], ['styleInk', 'ink'], ['styleType', 'type']].forEach(function (item) {
      els[item[0]].addEventListener('input', function () {
        ensureCustomStyle();
        state.style[item[1]] = els[item[0]].value;
        if (item[1] === 'bodyFill') state.style.bodyNone = false;
        syncStyleControls();
        renderOnly();
        save();
      });
    });

    els.optBodyNone.addEventListener('change', function () {
      ensureCustomStyle();
      state.style.bodyNone = els.optBodyNone.checked;
      syncStyleControls();
      renderOnly();
      save();
    });

    els.resetStyleBtn.addEventListener('click', function () {
      state.style = Object.assign({}, DEFAULT_STYLE);
      syncStyleControls();
      renderOnly();
      save();
      toast('Стиль сброшен');
    });

    els.resetRoutesBtn.addEventListener('click', function () {
      resetAllRoutes();
      toast('Ручные маршруты сброшены');
    });

    els.lineResetBtn.addEventListener('click', function () {
      if (state.selectedRel) resetRoute(state.selectedRel);
    });
    els.lineDoneBtn.addEventListener('click', function () {
      state.selectedRel = null;
      renderOnly();
      save();
    });

    els.optRows.addEventListener('change', function () {
      state.showRows = els.optRows.checked;
      renderOnly();
      save();
    });

    els.optSpread.addEventListener('change', function () {
      state.spread = els.optSpread.checked;
      if (state.model) {
        ER.routeModel(state.model, routeOptions());
        applyManualRoutes(state.model);
        renderOnly();
      }
      save();
    });

    if (els.optArcs) {
      els.optArcs.addEventListener('change', function () {
        state.arcs = els.optArcs.checked;
        renderOnly();
        save();
      });
    }

    [['optTypes', 'showTypes', true], ['optKeys', 'showKeys', true], ['optGrid', 'showGrid', false], ['optFrame', 'frame', true]].forEach(function (item) {
      const input = els[item[0]];
      const key = item[1];
      input.addEventListener('change', function () {
        state[key] = input.checked;
        if (key === 'showGrid') {
          applyGrid();
          save();
          return;
        }
        if (key === 'frame' || key === 'showTypes' || key === 'showKeys') {
          if (!state.model || !state.model.entities.length) { save(); return; }
          if (key === 'frame') {
            renderOnly();
            if (!state.viewTouched && state.lastBox) fitToBox(state.lastBox);
          } else {
            rebuild();
          }
        } else {
          renderOnly();
        }
        save();
      });
    });

    els.resetLayoutBtn.addEventListener('click', function () {
      pushUndo();
      state.manual = { sig: '', pos: {}, routes: {} };
      rebuildNow({ keepUndo: true });
      closeSettings();
      toast('Расположение сброшено');
    });

    els.exportBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      toggleExportMenu();
    });
    els.exportMenu.addEventListener('click', function (e) {
      const button = e.target.closest('button[data-export]');
      if (!button) return;
      closeMenus();
      const kind = button.dataset.export;
      if (kind === 'svg') exportSVG();
      else if (kind === 'png') exportPNG();
      else if (kind === 'print') printDiagram();
    });

    els.helpBtn.addEventListener('click', openHelp);
    els.helpClose.addEventListener('click', function () { els.helpDialog.close(); });
    els.helpDialog.addEventListener('click', function (e) {
      if (e.target === els.helpDialog) els.helpDialog.close();
    });

    document.addEventListener('pointerdown', function (e) {
      if (!els.exportMenu.hidden && !els.exportMenu.contains(e.target) && !els.exportBtn.contains(e.target)) {
        closeMenus();
      }
      if (!els.settingsPopover.hidden && !els.settingsPopover.contains(e.target) && !els.settingsBtn.contains(e.target) && !els.docTitleBtn.contains(e.target)) {
        closeSettings();
      }
    }, true);

    document.addEventListener('keydown', onGlobalKey);

    els.splitter.addEventListener('pointerdown', startResize);
    els.splitter.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      state.editorWidth = U.clamp(state.editorWidth + (e.key === 'ArrowRight' ? 24 : -24), 320, 700);
      applyEditorWidth();
      save();
    });
  }

  function onGlobalKey(e) {
    const tag = document.activeElement && document.activeElement.tagName;
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    const undoKey = e.key === 'z' || e.key === 'Z' || e.key === 'я' || e.key === 'Я';
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && undoKey && !typing && !els.helpDialog.open) {
      e.preventDefault();
      undo();
      return;
    }
    if (e.key === 'F1') {
      e.preventDefault();
      openHelp();
      return;
    }
    if (e.key === 'Escape') {
      if (inlineEditCtx) {
        closeInlineEdit(false);
        return;
      }
      closeMenus();
      closeSettings();
      if (!els.helpDialog.open && (state.selected || state.selectedRel)) {
        state.selected = null;
        state.selectedRel = null;
        renderOnly();
      }
      return;
    }
    if (typing) return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomCenter(1.2); }
    else if (e.key === '-') { e.preventDefault(); zoomCenter(1 / 1.2); }
    else if (e.key === '0') { e.preventDefault(); if (state.lastBox) fitToBox(state.lastBox); }
  }

  /* ============================ inline name editing ============================ */

  function createInlineEditor() {
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'inline-edit';
    input.maxLength = 120;
    input.spellcheck = false;
    input.autocomplete = 'off';
    input.setAttribute('aria-label', 'Название таблицы или поля');
    input.hidden = true;
    input.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        closeInlineEdit(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeInlineEdit(false);
      }
      e.stopPropagation();
    });
    input.addEventListener('blur', function () {
      closeInlineEdit(true);
    });
    els.canvas.appendChild(input);
    els.inlineEdit = input;
  }

  function onCanvasDoubleClick(e) {
    if (!state.model || !state.model.entities.length) return;
    const group = e.target.closest ? e.target.closest('.entity-group') : null;
    if (!group) return;
    const id = group.getAttribute('data-id');
    const entity = state.model.entities.find(function (item) { return item.id === id; });
    if (!entity) return;
    const world = canvasToModel(e.clientX, e.clientY);
    const relativeY = world.y - entity.y;
    const metrics = ER.metrics || { HEADER_H: 38, ROW_H: 26 };
    if (relativeY <= metrics.HEADER_H) {
      openInlineEdit({
        kind: 'table',
        entity: entity,
        original: entity.name,
        value: ER.entityTitle(entity),
        worldX: entity.x,
        worldY: entity.y,
        worldW: entity.w,
        worldH: metrics.HEADER_H,
        weight: 600
      });
      return;
    }
    const index = Math.floor((relativeY - metrics.HEADER_H) / metrics.ROW_H);
    if (index < 0 || index >= entity.attrs.length) return;
    const attr = entity.attrs[index];
    openInlineEdit({
      kind: 'field',
      entity: entity,
      attr: attr,
      original: attr.name,
      value: ER.attrTitle(attr),
      worldX: entity.x,
      worldY: entity.y + metrics.HEADER_H + index * metrics.ROW_H,
      worldW: entity.w,
      worldH: metrics.ROW_H,
      weight: attr.pk ? 600 : 400
    });
  }

  function openInlineEdit(ctx) {
    if (inlineEditCtx) closeInlineEdit(true);
    const input = els.inlineEdit;
    if (!input) return;
    const k = state.view.k;
    const left = state.view.x + ctx.worldX * k + 3;
    const top = state.view.y + ctx.worldY * k + 2;
    const width = Math.max(40, ctx.worldW * k - 6);
    const height = Math.max(16, ctx.worldH * k - 4);
    input.style.left = left + 'px';
    input.style.top = top + 'px';
    input.style.width = width + 'px';
    input.style.height = height + 'px';
    input.style.fontSize = Math.max(11, (ctx.kind === 'table' ? 12.5 : 12) * k) + 'px';
    input.style.fontWeight = ctx.weight || 400;
    input.value = ctx.value;
    input.hidden = false;
    inlineEditCtx = ctx;
    state.selected = ctx.entity.id;
    state.selectedRel = null;
    renderOnly();
    input.focus();
    input.select();
  }

  function closeInlineEdit(commit) {
    if (!inlineEditCtx) return;
    const ctx = inlineEditCtx;
    const input = els.inlineEdit;
    inlineEditCtx = null;
    const value = input ? input.value.trim() : '';
    if (input) {
      input.hidden = true;
      input.value = '';
    }
    if (!commit) return;
    if (value === ctx.value) return;
    const original = String(ctx.original || '').trim();
    pushUndo();
    if (ctx.kind === 'table') {
      if (!value || value === original) delete state.renames.tables[ctx.entity.id];
      else state.renames.tables[ctx.entity.id] = value;
    } else {
      const key = renameFieldKey(ctx.entity.id, ctx.attr.name);
      if (!value || value === original) delete state.renames.fields[key];
      else state.renames.fields[key] = value;
    }
    rebuild({ keepUndo: true });
    save();
  }

  /* ============================ pointer / zoom ============================ */

  function onWheel(e) {
    if (!state.model || !state.model.entities.length) return;
    if (inlineEditCtx) closeInlineEdit(true);
    e.preventDefault();
    const rect = els.canvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const factor = Math.exp(-e.deltaY * 0.0014);
    zoomAt(cx, cy, factor);
  }

  function onCanvasPointerDown(e) {
    if (e.button !== 0) return;
    if (!state.model || !state.model.entities.length) return;
    if (inlineEditCtx && !(e.target.closest && e.target.closest('.inline-edit'))) {
      closeInlineEdit(true);
    }

    const hit = e.target.closest ? e.target.closest('.edge-hit') : null;
    if (hit) {
      e.preventDefault();
      startEdgeDrag(hit.getAttribute('data-rel'), e);
      return;
    }

    const group = e.target.closest ? e.target.closest('.entity-group') : null;
    if (group) {
      e.preventDefault();
      const id = group.getAttribute('data-id');
      if (state.selected !== id || state.selectedRel) {
        state.selected = id;
        state.selectedRel = null;
        renderOnly();
      }
      const entity = state.model.entities.find(function (item) { return item.id === id; });
      if (!entity) return;
      state.drag = {
        id: id,
        sx: e.clientX,
        sy: e.clientY,
        ox: entity.x,
        oy: entity.y,
        moved: false,
        raf: 0
      };
      return;
    }
    els.diagram.classList.add('panning');
    state.pan = {
      sx: e.clientX,
      sy: e.clientY,
      ox: state.view.x,
      oy: state.view.y,
      moved: false
    };
  }

  function canvasToModel(clientX, clientY) {
    const rect = els.canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - state.view.x) / state.view.k,
      y: (clientY - rect.top - state.view.y) / state.view.k
    };
  }

  function distanceToSegment(px, py, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    if (!len2) return Math.hypot(px - a.x, py - a.y);
    let t = ((px - a.x) * dx + (py - a.y) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
  }

  const MERGE_GAP = 9;

  function pointGap(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  /**
   * When two bends end up almost on top of each other, drop both and join the
   * neighbours into one straight segment. Returns true when the route changed.
   */
  function mergeClosePoints(points) {
    if (!points || points.length < 4) return false;
    for (let i = 1; i < points.length - 2; i++) {
      if (pointGap(points[i], points[i + 1]) > MERGE_GAP) continue;
      const before = points[i - 1];
      const after = points[i + 2];
      const dx = Math.abs(before.x - after.x);
      const dy = Math.abs(before.y - after.y);
      // Only collapse the jog when the neighbours line up (otherwise removing
      // the pair would leave a diagonal segment instead of a straight line).
      if (dx > MERGE_GAP && dy > MERGE_GAP) continue;
      const beforeIsAnchor = i - 1 === 0;
      const afterIsAnchor = i + 2 === points.length - 1;
      if (!(beforeIsAnchor && afterIsAnchor)) {
        if (dx <= MERGE_GAP && dy > MERGE_GAP) {
          if (beforeIsAnchor) after.x = before.x;
          else before.x = after.x;
        } else if (dy <= MERGE_GAP && dx > MERGE_GAP) {
          if (beforeIsAnchor) after.y = before.y;
          else before.y = after.y;
        }
      }
      points.splice(i, 2);
      return true;
    }
    return false;
  }

  function startEdgeDrag(relId, e) {
    const rel = state.model.relations.filter(function (item) { return item.id === relId; })[0];
    if (!rel || !rel._route || !rel._route.points) return;
    if (state.selectedRel !== relId || state.selected) {
      state.selectedRel = relId;
      state.selected = null;
      renderOnly();
    }
    const points = rel._route.points;
    if (points.length < 4) return;
    const world = canvasToModel(e.clientX, e.clientY);
    let best = -1;
    let bestDistance = Infinity;
    for (let i = 1; i <= points.length - 3; i++) {
      const distance = distanceToSegment(world.x, world.y, points[i], points[i + 1]);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = i;
      }
    }
    if (best < 0) return;
    const a = points[best];
    const b = points[best + 1];
    const horizontal = Math.abs(a.y - b.y) < 0.01;
    const prev = points[best - 1];
    const next = points[best + 2];
    const snapshot = points.map(function (point) { return { x: point.x, y: point.y }; });
    let min = -Infinity;
    let max = Infinity;
    const current = horizontal ? a.y : a.x;
    const first = horizontal ? prev.y : prev.x;
    const second = horizontal ? next.y : next.x;
    if (first <= current && second <= current) {
      // A U-turn (self-loop or detour): the segment may only move outwards.
      min = Math.max(first, second) + 8;
    } else if (first >= current && second >= current) {
      min = -Infinity;
      max = Math.min(first, second) - 8;
    } else {
      min = Math.min(first, second) + 8;
      max = Math.max(first, second) - 8;
    }
    if (min > max) {
      const mid = (min + max) / 2;
      min = mid;
      max = mid;
    }
    state.edgeDrag = {
      relId: relId,
      index: best,
      horizontal: horizontal,
      sx: e.clientX,
      sy: e.clientY,
      points: snapshot,
      min: min,
      max: max,
      moved: false,
      raf: 0
    };
  }

  function onWindowPointerMove(e) {
    if (state.resizing) {
      const rect = els.editorPane.getBoundingClientRect();
      const width = U.clamp(e.clientX - rect.left, 320, Math.min(700, window.innerWidth * 0.66));
      state.editorWidth = Math.round(width);
      applyEditorWidth();
      return;
    }
    if (state.edgeDrag) {
      const drag = state.edgeDrag;
      if (drag.merged) return;
      const dx = (e.clientX - drag.sx) / state.view.k;
      const dy = (e.clientY - drag.sy) / state.view.k;
      if (!drag.moved && Math.hypot(dx, dy) < 1.5) return;
      if (!drag.moved) pushUndo();
      drag.moved = true;
      const rel = state.model && state.model.relations.filter(function (item) { return item.id === drag.relId; })[0];
      if (!rel || !rel._route || !rel._route.points) return;
      const points = rel._route.points;
      let value;
      if (drag.horizontal) {
        value = U.clamp(drag.points[drag.index].y + dy, drag.min, drag.max);
        points[drag.index].y = value;
        points[drag.index + 1].y = value;
      } else {
        value = U.clamp(drag.points[drag.index].x + dx, drag.min, drag.max);
        points[drag.index].x = value;
        points[drag.index + 1].x = value;
      }
      let merged = false;
      while (mergeClosePoints(points)) merged = true;
      if (merged) {
        drag.merged = true;
        if (drag.raf) {
          cancelAnimationFrame(drag.raf);
          drag.raf = 0;
        }
        renderOnly();
        return;
      }
      if (!drag.raf) {
        drag.raf = requestAnimationFrame(function () {
          drag.raf = 0;
          renderOnly();
        });
      }
      return;
    }
    if (state.drag) {
      const drag = state.drag;
      const dx = (e.clientX - drag.sx) / state.view.k;
      const dy = (e.clientY - drag.sy) / state.view.k;
      if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 2) return;
      if (!drag.moved) {
        pushUndo();
      }
      drag.moved = true;
      const entity = state.model && state.model.entities.find(function (item) { return item.id === drag.id; });
      if (!entity) return;
      entity.x = drag.ox + dx;
      entity.y = drag.oy + dy;
      if (!drag.raf) {
        drag.raf = requestAnimationFrame(function () {
          drag.raf = 0;
          if (!state.model) return;
          const hasManual = state.manual && state.manual.routes &&
            Object.keys(state.manual.routes).length > 0;
          if (state.liveRoute || hasManual) reroute();
          renderOnly();
        });
      }
      return;
    }
    if (state.pan) {
      const pan = state.pan;
      const dx = e.clientX - pan.sx;
      const dy = e.clientY - pan.sy;
      if (!pan.moved && Math.hypot(dx, dy) < 3) return;
      pan.moved = true;
      state.view.x = pan.ox + dx;
      state.view.y = pan.oy + dy;
      state.viewTouched = true;
      applyView();
    }
  }

  function reroute() {
    if (!state.model) return;
    ER.routeModel(state.model, routeOptions());
    applyManualRoutes(state.model);
  }

  function onWindowPointerUp() {
    if (state.resizing) {
      state.resizing = false;
      els.splitter.classList.remove('dragging');
      return;
    }
    if (state.edgeDrag) {
      const drag = state.edgeDrag;
      if (drag.raf) cancelAnimationFrame(drag.raf);
      const rel = state.model && state.model.relations.filter(function (item) { return item.id === drag.relId; })[0];
      if (drag.moved && rel) storeManualRoute(rel);
      state.edgeDrag = null;
      renderOnly();
      if (drag.moved) save();
      return;
    }
    if (state.drag) {
      const drag = state.drag;
      if (drag.raf) cancelAnimationFrame(drag.raf);
      if (drag.moved) {
        snapshotManual();
        reroute();
        renderOnly();
        save();
      }
      state.drag = null;
      return;
    }
    if (state.pan) {
      const pan = state.pan;
      state.pan = null;
      els.diagram.classList.remove('panning');
      if (!pan.moved && (state.selected || state.selectedRel)) {
        state.selected = null;
        state.selectedRel = null;
        renderOnly();
      }
    }
  }

  function startResize(e) {
    if (window.innerWidth <= 960 || e.button !== 0) return;
    e.preventDefault();
    state.resizing = true;
    els.splitter.classList.add('dragging');
  }

  /* ============================ mode / examples ============================ */

  function switchMode(mode) {
    if (mode === state.mode) return;
    state.mode = mode;
    state.selected = null;
    state.selectedRel = null;
    state.manual = { sig: '', pos: {}, routes: {} };
    state.renames = { tables: {}, fields: {} };
    state.signature = '';
    state.viewTouched = false;
    els.editor.value = state.code[mode];
    els.editor.scrollTop = 0;
    syncControls();
    updateGutter();
    updateEditorMeta();
    rebuild({ forceFit: true });
    save();
  }

  function loadExample(example) {
    closeMenus();
    closeSettings();
    state.mode = example.mode;
    state.code[example.mode] = example.code;
    state.title = example.title;
    state.selected = null;
    state.selectedRel = null;
    state.manual = { sig: '', pos: {}, routes: {} };
    state.renames = { tables: {}, fields: {} };
    state.signature = '';
    state.viewTouched = false;
    els.editor.value = example.code;
    els.editor.scrollTop = 0;
    syncControls();
    updateTitle();
    updateGutter();
    updateEditorMeta();
    rebuild({ forceFit: true });
    save();
    toast('Пример «' + example.label + '» загружен');
  }

  /* ============================ popovers ============================ */

  function positionFloating(element, anchor, align) {
    element.hidden = false;
    const rect = anchor.getBoundingClientRect();
    const width = element.offsetWidth || 280;
    const height = element.offsetHeight || 300;
    let left = align === 'left' ? rect.left : rect.right - width;
    left = U.clamp(left, 10, window.innerWidth - width - 10);
    let top = rect.bottom + 8;
    if (top + height > window.innerHeight - 10) {
      top = Math.max(10, window.innerHeight - height - 10);
    }
    element.style.left = left + 'px';
    element.style.top = top + 'px';
  }

  function toggleExportMenu() {
    const open = els.exportMenu.hidden;
    closeMenus();
    if (!open) return;
    positionFloating(els.exportMenu, els.exportBtn, 'right');
    els.exportBtn.setAttribute('aria-expanded', 'true');
  }

  function closeMenus() {
    els.exportMenu.hidden = true;
    els.exportBtn.setAttribute('aria-expanded', 'false');
  }

  function openSettings() {
    closeMenus();
    if (!els.settingsPopover.hidden) return;
    positionFloating(els.settingsPopover, els.settingsBtn, 'right');
    els.settingsBtn.setAttribute('aria-expanded', 'true');
    els.titleInput.value = state.title;
  }

  function closeSettings() {
    els.settingsPopover.hidden = true;
    els.settingsBtn.setAttribute('aria-expanded', 'false');
  }

  function toggleSettings() {
    if (els.settingsPopover.hidden) openSettings();
    else closeSettings();
  }

  function openHelp() {
    closeMenus();
    closeSettings();
    if (!els.helpDialog.open) els.helpDialog.showModal();
  }

  /* ============================ export ============================ */

  function exportState() {
    return Object.assign({}, state, { selected: null });
  }

  function fileBase() {
    const base = String(state.title || 'er-diagram')
      .toLowerCase()
      .replace(/[^\wа-яё\-]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64);
    return base || 'er-diagram';
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  function ensureDiagram() {
    if (!state.model || !state.model.entities.length) {
      toast('Нет данных для экспорта', 'error');
      return false;
    }
    return true;
  }

  function exportSVG() {
    if (!ensureDiagram()) return;
    try {
      const result = ER.toSVG(state.model, exportState());
      downloadBlob(new Blob([result.xml], { type: 'image/svg+xml;charset=utf-8' }), fileBase() + '.svg');
      toast('SVG сохранён');
    } catch (err) {
      toast('Не удалось сохранить SVG: ' + err.message, 'error');
    }
  }

  function exportPNG() {
    if (!ensureDiagram()) return;
    let result;
    try {
      result = ER.toSVG(state.model, exportState());
    } catch (err) {
      toast('Не удалось подготовить PNG: ' + err.message, 'error');
      return;
    }
    const blob = new Blob([result.xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = function () {
      try {
        const maxSide = 9000;
        const scale = Math.min(2, maxSide / result.width, maxSide / result.height);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(result.width * scale));
        canvas.height = Math.max(1, Math.round(result.height * scale));
        const ctx = canvas.getContext('2d');
        const theme = ER.THEMES[state.theme] || ER.THEMES.light;
        ctx.fillStyle = theme.paper;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(function (png) {
          if (!png) { toast('Браузер не смог создать PNG', 'error'); return; }
          downloadBlob(png, fileBase() + '.png');
          toast('PNG сохранён');
        }, 'image/png');
      } catch (err) {
        toast('Ошибка PNG: ' + err.message, 'error');
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      toast('Не удалось отрисовать PNG', 'error');
    };
    img.src = url;
  }

  function printDiagram() {
    if (!ensureDiagram()) return;
    let result;
    try {
      result = ER.toSVG(state.model, exportState());
    } catch (err) {
      toast('Не удалось подготовить печать', 'error');
      return;
    }
    const xml = result.xml.replace(/^<\?xml[^>]*>\s*/, '');
    const win = window.open('', '_blank');
    if (!win) {
      toast('Браузер заблокировал окно печати', 'error');
      return;
    }
    win.document.open();
    win.document.write('<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>' +
      U.escapeXml(state.title || 'ER-диаграмма') +
      '</title><style>@page{size:landscape;margin:10mm}html,body{margin:0;padding:0;height:100%;background:#fff}body{display:flex;align-items:center;justify-content:center}svg{display:block;max-width:100%;max-height:190mm;width:auto;height:auto}</style></head><body>' +
      xml + '</body></html>');
    win.document.close();
    setTimeout(function () { win.focus(); win.print(); }, 350);
  }

  /* ============================ boot ============================ */

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof window !== 'undefined' ? window : globalThis);
