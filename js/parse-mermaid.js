/* HelpER — Mermaid erDiagram parser */
(function (root) {
  'use strict';
  const ER = root.ER = root.ER || {};
  const U = ER.util;

  function tokenize(line) {
    const tokens = [];
    let i = 0;
    while (i < line.length) {
      while (i < line.length && /\s/.test(line[i])) i++;
      if (i >= line.length) break;
      const ch = line[i];
      if (ch === '"' || ch === "'") {
        const quote = ch;
        let value = '';
        i++;
        while (i < line.length) {
          if (line[i] === quote) {
            if (line[i + 1] === quote) { value += quote; i += 2; continue; }
            i++;
            break;
          }
          value += line[i];
          i++;
        }
        tokens.push({ value: value, quoted: true });
        continue;
      }
      const start = i;
      while (i < line.length && !/\s/.test(line[i])) i++;
      tokens.push({ value: line.slice(start, i), quoted: false });
    }
    return tokens;
  }

  function cleanLabel(value) {
    if (value == null) return '';
    let v = String(value).trim();
    if ((v[0] === '"' && v[v.length - 1] === '"') || (v[0] === "'" && v[v.length - 1] === "'")) {
      v = v.slice(1, -1).trim();
    }
    return v;
  }

  function cardFromMarker(marker) {
    switch (marker) {
      case '||': return 'one';
      case '|o':
      case 'o|': return 'optionalOne';
      case '}|':
      case '|{': return 'many';
      case '}o':
      case 'o{': return 'manyOptional';
      default: return 'one';
    }
  }

  function parseMermaid(code) {
    const errors = [];
    const warnings = [];
    const entities = [];
    const byId = new Map();
    const relations = [];
    const lines = code.split(/\r?\n/);
    let sawHeader = false;
    let current = null;
    let currentStartLine = 0;
    let unknownCount = 0;

    function warn(line, message) {
      if (warnings.length < 40) warnings.push({ line: line, message: message });
    }

    function ensureEntity(rawName, line) {
      const name = String(rawName || '').trim();
      if (!name) return null;
      const id = name;
      if (byId.has(id)) return byId.get(id);
      const entity = {
        id: id,
        name: name,
        schema: '',
        attrs: [],
        source: 'mermaid',
        line: line,
        x: 0, y: 0, w: 200, h: 80
      };
      entities.push(entity);
      byId.set(id, entity);
      return entity;
    }

    function findAttr(entity, name) {
      const n = U.normalizeId(name);
      return entity.attrs.find(function (a) { return U.normalizeId(a.name) === n; }) || null;
    }

    for (let index = 0; index < lines.length; index++) {
      const lineNo = index + 1;
      let line = lines[index];
      if (!line.trim()) continue;
      if (/^\s*%%/.test(line)) continue;

      if (/^\s*erDiagram\s*$/i.test(line)) {
        sawHeader = true;
        continue;
      }

      if (current) {
        const trimmed = line.trim();
        if (trimmed === '}') {
          current = null;
          continue;
        }
        if (/^}\s*$/.test(trimmed)) {
          current = null;
          continue;
        }
        let attrLine = trimmed.replace(/\s*}\s*$/, '');
        const tokens = tokenize(attrLine);
        if (!tokens.length) continue;
        let type = tokens[0].value;
        let name = tokens.length > 1 ? tokens[1].value : '';
        if (!name) { warn(lineNo, 'У столбца «' + type + '» не задано имя.'); continue; }
        let comment = '';
        const keys = [];
        for (let t = 2; t < tokens.length; t++) {
          const tok = tokens[t];
          if (tok.quoted) { comment = tok.value; continue; }
          tok.value.split(/[,;]+/).forEach(function (piece) {
            piece.split(/\s+/).forEach(function (key) {
              if (!key) return;
              const upper = key.toUpperCase();
              if (upper === 'PK' || upper === 'FK' || upper === 'UK' || upper === 'UNIQUE') {
                keys.push(upper === 'UNIQUE' ? 'UK' : upper);
              }
            });
          });
        }
        const attr = {
          name: name,
          type: type.replace(/\s+/g, ' ').trim(),
          pk: keys.indexOf('PK') >= 0,
          fk: keys.indexOf('FK') >= 0,
          notNull: keys.indexOf('PK') >= 0,
          unique: keys.indexOf('UK') >= 0,
          comment: comment
        };
        if (findAttr(current, attr.name)) {
          warn(lineNo, 'Столбец «' + attr.name + '» в сущности «' + current.name + '» объявлен повторно.');
        } else {
          current.attrs.push(attr);
        }
        continue;
      }

      // Entity block: NAME {   (alias [Label] is a harmless extension)
      const entityOpen = /^\s*([A-Za-z0-9_\u0400-\u04FF][\w\u0400-\u04FF.-]*)\s*(?:\[\s*"([^"]*)"\s*\])?\s*\{\s*$/.exec(line);
      if (entityOpen) {
        const entity = ensureEntity(entityOpen[1], lineNo);
        if (!entity) continue;
        if (entityOpen[2]) entity.label = entityOpen[2];
        current = entity;
        currentStartLine = lineNo;
        continue;
      }

      // Relationship
      const relMatch = /^\s*([A-Za-z0-9_\u0400-\u04FF][\w\u0400-\u04FF.-]*)\s+([|o}{]{2}(?:--|\.\.)[|o}{]{2})\s+([A-Za-z0-9_\u0400-\u04FF][\w\u0400-\u04FF.-]*)\s*(?::\s*(.*))?$/.exec(line);
      if (relMatch) {
        const leftName = relMatch[1];
        const token = relMatch[2];
        const rightName = relMatch[3];
        const label = cleanLabel(relMatch[4]);
        const marker = /^([|o}{]{2})(--|\.\.)([|o}{]{2})$/.exec(token);
        if (!marker) {
          warn(lineNo, 'Не удалось разобрать мощность связи «' + token + '».');
          continue;
        }
        const left = ensureEntity(leftName, lineNo);
        const right = ensureEntity(rightName, lineNo);
        if (!left || !right) continue;
        relations.push({
          id: 'm:' + relations.length + ':' + left.id + '>' + right.id,
          from: left.id,
          to: right.id,
          fromCard: cardFromMarker(marker[1]),
          toCard: cardFromMarker(marker[3]),
          label: label,
          kind: 'mermaid',
          columns: [],
          refColumns: [],
          dashed: marker[2] === '..',
          sourceLine: lineNo
        });
        continue;
      }

      if (/^\s*(?:direction|classDef|style|class|click|callback)\b/i.test(line)) continue;
      if (/^\s*[\w-]+\s*:\s*/.test(line)) continue; // generic name : description
      unknownCount++;
      if (unknownCount <= 6) {
        warn(lineNo, 'Строка не распознана и пропущена: «' + line.trim().slice(0, 70) + '».');
      }
    }

    if (current) {
      warn(currentStartLine, 'Сущность «' + current.name + '» не закрыта символом }.');
    }
    if (!sawHeader) {
      warn(1, 'Не найден заголовок erDiagram — разбор выполнен в мягком режиме.');
    }
    if (!entities.length) {
      errors.push({ line: 1, message: 'Не найдено ни одной сущности. Ожидается блок erDiagram и сущности вида CUSTOMER { ... }.' });
    }

    return {
      entities: entities,
      relations: relations,
      errors: errors,
      warnings: warnings,
      source: 'mermaid'
    };
  }

  ER.parseMermaid = parseMermaid;
})(typeof window !== 'undefined' ? window : globalThis);
