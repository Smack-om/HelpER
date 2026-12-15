/* HelpER — SQL DDL parser */
(function (root) {
  'use strict';
  const ER = root.ER = root.ER || {};
  const U = ER.util;

  const RESERVED = new Set([
    'PRIMARY', 'NOT', 'NULL', 'UNIQUE', 'REFERENCES', 'DEFAULT', 'CHECK',
    'CONSTRAINT', 'GENERATED', 'IDENTITY', 'AUTO_INCREMENT', 'AUTOINCREMENT',
    'COLLATE', 'COMMENT', 'KEY', 'INDEX', 'CHARSET', 'ENFORCED'
  ]);

  function normalizeType(type) {
    return String(type || '').replace(/\s+/g, ' ').trim();
  }

  function findFirstConstraint(text) {
    let depth = 0;
    let quote = null;
    let i = 0;
    while (i < text.length) {
      const ch = text[i];
      if (quote) {
        if (quote === ']') {
          if (ch === ']') quote = null;
        } else if (ch === quote) {
          if (text[i + 1] === quote) { i += 2; continue; }
          quote = null;
        }
        i++;
        continue;
      }
      if (ch === "'" || ch === '"' || ch === '`') { quote = ch; i++; continue; }
      if (ch === '[') { quote = ']'; i++; continue; }
      if (ch === '(') { depth++; i++; continue; }
      if (ch === ')') { depth = Math.max(0, depth - 1); i++; continue; }
      if (depth === 0 && /[A-Za-z_]/.test(ch)) {
        const start = i;
        while (i < text.length && /[A-Za-z0-9_]/.test(text[i])) i++;
        const word = text.slice(start, i).toUpperCase();
        if (RESERVED.has(word)) return start;
        continue;
      }
      i++;
    }
    return -1;
  }

  function matchingParen(text, open) {
    let depth = 0;
    let quote = null;
    for (let i = open; i < text.length; i++) {
      const ch = text[i];
      if (quote) {
        if (quote === ']') { if (ch === ']') quote = null; }
        else if (ch === quote) {
          if (text[i + 1] === quote) { i++; continue; }
          quote = null;
        }
        continue;
      }
      if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
      if (ch === '[') { quote = ']'; continue; }
      if (ch === '(') depth++;
      else if (ch === ')') {
        depth--;
        if (depth === 0) return i;
      }
    }
    return -1;
  }

  function parseColumnList(text) {
    return U.splitTopLevel(text, ',').map(function (part) {
      const t = part.text.trim();
      if (!t) return '';
      const id = U.readIdentifier(t, 0);
      if (id) return id.value;
      const m = /^[^\s]+/.exec(t);
      return m ? m[0] : t;
    }).filter(Boolean);
  }

  function parseReference(text, start) {
    const name = U.readQualifiedName(text, start);
    if (!name) return null;
    let p = name.end;
    while (p < text.length && /\s/.test(text[p])) p++;
    let columns = [];
    if (text[p] === '(') {
      const close = matchingParen(text, p);
      if (close > p) columns = parseColumnList(text.slice(p + 1, close));
    }
    return { name: name, columns: columns };
  }

  function parseSQL(code) {
    const errors = [];
    const warnings = [];
    const entities = [];
    const byId = new Map();
    const byShort = new Map();
    const fks = [];
    const alters = [];
    const lineStarts = U.buildLineStarts(code);

    function lineAt(offset) {
      return U.lineIndex(lineStarts, Math.max(0, offset));
    }
    function warn(line, message) { warnings.push({ line: line, message: message }); }
    function fail(line, message) { errors.push({ line: line, message: message }); }

    const clean = U.stripComments(code);
    const statements = U.splitStatements(clean);

    function registerEntity(name, line) {
      const id = U.normalizeId(name.value);
      if (byId.has(id)) {
        warn(line, 'Таблица «' + name.value + '» объявлена повторно — используется первое объявление.');
        return byId.get(id);
      }
      const short = name.parts[name.parts.length - 1];
      const entity = {
        id: id,
        name: short,
        schema: name.parts.slice(0, -1).join('.'),
        attrs: [],
        source: 'sql',
        line: line,
        x: 0, y: 0, w: 200, h: 80
      };
      entities.push(entity);
      byId.set(id, entity);
      const shortId = U.normalizeId(short);
      if (!byShort.has(shortId)) byShort.set(shortId, entity);
      return entity;
    }

    function findAttr(entity, name) {
      const n = U.normalizeId(name);
      return entity.attrs.find(function (a) { return U.normalizeId(a.name) === n; }) || null;
    }

    function addAttr(entity, attr, line) {
      if (findAttr(entity, attr.name)) {
        warn(line, 'Столбец «' + attr.name + '» в таблице «' + entity.name + '» объявлен повторно.');
        return null;
      }
      entity.attrs.push(attr);
      return attr;
    }

    function markColumns(entity, columns, flag, line) {
      columns.forEach(function (name) {
        const attr = findAttr(entity, name);
        if (!attr) {
          warn(line, 'В таблице «' + entity.name + '» не найден столбец «' + name + '» для ограничения.');
          return;
        }
        attr[flag] = true;
        if (flag === 'pk') attr.notNull = true;
      });
    }

    function extractParenList(text, startAt) {
      const open = text.indexOf('(', startAt == null ? 0 : startAt);
      if (open < 0) return null;
      const close = matchingParen(text, open);
      if (close < 0) return null;
      return { columns: parseColumnList(text.slice(open + 1, close)), end: close };
    }

    // ---- pass 1: CREATE TABLE -------------------------------------------------
    statements.forEach(function (stmt) {
      const raw = stmt.text;
      const stmtLine = lineAt(stmt.offset);
      const head = /^\s*CREATE\s+(?:OR\s+REPLACE\s+)?(?:GLOBAL\s+|LOCAL\s+)?(?:TEMPORARY\s+|TEMP\s+|UNLOGGED\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?/i.exec(raw);
      if (!head) {
        if (/^\s*ALTER\s+TABLE\b/i.test(raw)) alters.push(stmt);
        return;
      }
      const name = U.readQualifiedName(raw, head[0].length);
      if (!name) {
        fail(stmtLine, 'Не удалось прочитать имя таблицы после CREATE TABLE.');
        return;
      }
      const entity = registerEntity(name, stmtLine);
      let p = name.end;
      while (p < raw.length && /\s/.test(raw[p])) p++;
      if (raw[p] !== '(') {
        warn(stmtLine, 'Таблица «' + entity.name + '» создана без описания столбцов.');
        return;
      }
      const close = matchingParen(raw, p);
      if (close < 0) {
        fail(stmtLine, 'Не закрыта скобка в описании таблицы «' + entity.name + '».');
        return;
      }
      const body = raw.slice(p + 1, close);
      const bodyOffset = stmt.offset + p + 1;
      const pending = [];

      U.splitTopLevel(body, ',').forEach(function (part) {
        let def = part.text.trim();
        if (!def) return;
        const defLine = lineAt(bodyOffset + part.offset + (part.text.length - part.text.trimStart().length));
        let constraintName = '';

        const cm = /^CONSTRAINT\s+/i.exec(def);
        if (cm) {
          const cname = U.readQualifiedName(def, cm[0].length);
          if (cname) {
            constraintName = cname.value;
            def = def.slice(cname.end).trim();
          } else {
            def = def.slice(cm[0].length).trim();
          }
        }

        if (/^PRIMARY\s+KEY\b/i.test(def)) {
          const list = extractParenList(def, 0);
          if (!list) { warn(defLine, 'Не удалось прочитать PRIMARY KEY таблицы «' + entity.name + '».'); return; }
          pending.push({ type: 'pk', columns: list.columns, line: defLine });
          return;
        }
        if (/^FOREIGN\s+KEY\b/i.test(def)) {
          const first = extractParenList(def, 0);
          if (!first) { warn(defLine, 'Не удалось прочитать FOREIGN KEY таблицы «' + entity.name + '».'); return; }
          const after = def.slice(first.end + 1);
          const refWord = /\bREFERENCES\s+/i.exec(after);
          if (!refWord) { warn(defLine, 'В FOREIGN KEY не найдена ссылка REFERENCES.'); return; }
          const ref = parseReference(after, refWord.index + refWord[0].length);
          if (!ref) { warn(defLine, 'Не удалось прочитать таблицу в REFERENCES.'); return; }
          fks.push({
            tableId: entity.id,
            tableName: entity.name,
            columns: first.columns,
            refValue: ref.name.value,
            refParts: ref.name.parts,
            refColumns: ref.columns,
            name: constraintName,
            line: defLine
          });
          return;
        }
        if (/^UNIQUE(?:\s+(?:KEY|INDEX))?\b/i.test(def)) {
          const list = extractParenList(def, 0);
          if (list) pending.push({ type: 'unique', columns: list.columns, line: defLine });
          return;
        }
        if (/^(?:CHECK|KEY|INDEX|FULLTEXT|SPATIAL|EXCLUDE|PERIOD)\b/i.test(def)) return;

        // column definition
        const id = U.readIdentifier(def, 0);
        if (!id) { warn(defLine, 'Не удалось разобрать описание столбца в таблице «' + entity.name + '».'); return; }
        const rest = def.slice(id.end);
        const cut = findFirstConstraint(rest);
        const type = normalizeType(cut >= 0 ? rest.slice(0, cut) : rest);
        const attr = {
          name: id.value,
          type: type,
          pk: false, fk: false, notNull: false, unique: false, comment: ''
        };
        if (!addAttr(entity, attr, defLine)) return;

        if (/\bPRIMARY\s+KEY\b/i.test(rest)) { attr.pk = true; attr.notNull = true; }
        if (/\bNOT\s+NULL\b/i.test(rest)) attr.notNull = true;
        if (/\bUNIQUE\b/i.test(rest)) attr.unique = true;

        const refWord = /\bREFERENCES\s+/i.exec(rest);
        if (refWord) {
          const ref = parseReference(rest, refWord.index + refWord[0].length);
          if (ref) {
            attr.fk = true;
            fks.push({
              tableId: entity.id,
              tableName: entity.name,
              columns: [attr.name],
              refValue: ref.name.value,
              refParts: ref.name.parts,
              refColumns: ref.columns,
              name: constraintName,
              line: defLine
            });
          } else {
            warn(defLine, 'Не удалось прочитать REFERENCES для столбца «' + attr.name + '».');
          }
        }
      });

      pending.forEach(function (mark) {
        markColumns(entity, mark.columns, mark.type, mark.line);
      });
    });

    // ---- pass 2: ALTER TABLE --------------------------------------------------
    alters.forEach(function (stmt) {
      const raw = stmt.text;
      const stmtLine = lineAt(stmt.offset);
      const head = /^\s*ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?/i.exec(raw);
      if (!head) return;
      const name = U.readQualifiedName(raw, head[0].length);
      if (!name) { warn(stmtLine, 'Не удалось прочитать имя таблицы в ALTER TABLE.'); return; }
      const entity = byId.get(U.normalizeId(name.value));
      if (!entity) {
        warn(stmtLine, 'ALTER TABLE для неизвестной таблицы «' + name.value + '» пропущен.');
        return;
      }
      let rest = raw.slice(name.end).trim();
      const additions = U.splitTopLevel(rest, ',').map(function (x) { return x.text.trim(); }).filter(Boolean);
      additions.forEach(function (rawAdd) {
        let add = rawAdd.replace(/^ADD\s+/i, '').trim();
        let constraintName = '';
        const cm = /^CONSTRAINT\s+/i.exec(add);
        if (cm) {
          const cname = U.readQualifiedName(add, cm[0].length);
          if (cname) {
            constraintName = cname.value;
            add = add.slice(cname.end).trim();
          } else {
            add = add.slice(cm[0].length).trim();
          }
        }
        if (/^PRIMARY\s+KEY\b/i.test(add)) {
          const list = extractParenList(add, 0);
          if (list) markColumns(entity, list.columns, 'pk', stmtLine);
          return;
        }
        if (/^UNIQUE\b/i.test(add)) {
          const list = extractParenList(add, 0);
          if (list) markColumns(entity, list.columns, 'unique', stmtLine);
          return;
        }
        if (/^FOREIGN\s+KEY\b/i.test(add)) {
          const first = extractParenList(add, 0);
          if (!first) return;
          const after = add.slice(first.end + 1);
          const refWord = /\bREFERENCES\s+/i.exec(after);
          if (!refWord) { warn(stmtLine, 'В ALTER TABLE FOREIGN KEY не найдена ссылка REFERENCES.'); return; }
          const ref = parseReference(after, refWord.index + refWord[0].length);
          if (!ref) return;
          fks.push({
            tableId: entity.id,
            tableName: entity.name,
            columns: first.columns,
            refValue: ref.name.value,
            refParts: ref.name.parts,
            refColumns: ref.columns,
            name: constraintName,
            line: stmtLine
          });
        }
      });
    });

    // ---- resolve foreign keys -------------------------------------------------
    const relations = [];
    const relationKeys = new Set();

    function resolveEntity(refValue, refParts) {
      const full = U.normalizeId(refValue);
      if (byId.has(full)) return byId.get(full);
      const short = U.normalizeId(refParts[refParts.length - 1]);
      const candidate = byShort.get(short);
      if (candidate) {
        if (refParts.length > 1 && candidate.schema && U.normalizeId(candidate.schema) !== U.normalizeId(refParts.slice(0, -1).join('.'))) {
          warn(0, 'Ссылка «' + refValue + '» сопоставлена с таблицей «' + candidate.name + '» без учёта схемы.');
        }
        return candidate;
      }
      return null;
    }

    fks.forEach(function (fk) {
      const child = byId.get(fk.tableId);
      if (!child) return;
      const parent = resolveEntity(fk.refValue, fk.refParts);
      if (!parent) {
        warn(fk.line, 'Не найдена таблица «' + fk.refValue + '», на которую ссылается «' + child.name + '».');
        return;
      }
      fk.columns.forEach(function (col) {
        const attr = findAttr(child, col);
        if (attr) attr.fk = true;
        else warn(fk.line, 'Внешний ключ ссылается на неизвестный столбец «' + col + '» таблицы «' + child.name + '».');
      });
      if (fk.refColumns && fk.refColumns.length) {
        fk.refColumns.forEach(function (col) {
          if (!findAttr(parent, col)) {
            warn(fk.line, 'В таблице «' + parent.name + '» нет столбца «' + col + '» (REFERENCES).');
          }
        });
      }
      const optional = fk.columns.some(function (col) {
        const attr = findAttr(child, col);
        return attr ? (!attr.notNull && !attr.pk) : true;
      });
      const key = parent.id + '>' + child.id + ':' + fk.columns.join(',').toLowerCase();
      if (relationKeys.has(key)) return;
      relationKeys.add(key);
      relations.push({
        id: 'fk:' + relations.length + ':' + child.id,
        from: parent.id,
        to: child.id,
        fromCard: optional ? 'optionalOne' : 'one',
        toCard: 'many',
        label: fk.name || '',
        kind: 'fk',
        columns: fk.columns.slice(),
        refColumns: (fk.refColumns || []).slice(),
        dashed: false,
        sourceLine: fk.line
      });
    });

    if (!entities.length) {
      fail(1, 'Не найдено ни одной таблицы. Добавьте CREATE TABLE ... ( ... );');
    }

    return {
      entities: entities,
      relations: relations,
      errors: errors,
      warnings: warnings,
      source: 'sql'
    };
  }

  ER.parseSQL = parseSQL;
})(typeof window !== 'undefined' ? window : globalThis);
