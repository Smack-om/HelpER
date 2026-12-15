/* HelpER — utilities */
(function (root) {
  'use strict';
  const ER = root.ER = root.ER || {};

  let measureCtx = null;
  const measureCache = new Map();

  function getMeasureCtx() {
    if (measureCtx) return measureCtx;
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    measureCtx = canvas.getContext('2d');
    return measureCtx;
  }

  function measure(text, font) {
    const key = font + '\u0000' + text;
    const hit = measureCache.get(key);
    if (hit !== undefined) return hit;
    let width;
    const ctx = getMeasureCtx();
    if (ctx) {
      ctx.font = font;
      width = ctx.measureText(text).width;
    } else {
      const m = /(\d+(?:\.\d+)?)px/.exec(font);
      const size = m ? parseFloat(m[1]) : 12;
      width = text.length * size * 0.56;
    }
    measureCache.set(key, width);
    return width;
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function debounce(fn, ms) {
    let t = 0;
    return function () {
      const args = arguments;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(null, args); }, ms);
    };
  }

  function escapeXml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function uid(prefix) {
    return (prefix || 'id') + '-' + Math.random().toString(36).slice(2, 9);
  }

  function plural(n, one, few, many) {
    const a = Math.abs(n) % 100;
    const b = a % 10;
    if (a > 10 && a < 20) return many;
    if (b > 1 && b < 5) return few;
    if (b === 1) return one;
    return many;
  }

  /**
   * Split text by a separator at the top level (outside quotes and brackets).
   * Returns [{ text, offset }].
   */
  function splitTopLevel(text, separator) {
    const sep = separator || ',';
    const parts = [];
    let start = 0;
    let depth = 0;
    let quote = null;
    let i = 0;
    while (i < text.length) {
      const ch = text[i];
      if (quote) {
        if (quote === ']' && ch === ']') { quote = null; }
        else if (ch === quote) {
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
      if (ch === sep && depth === 0) {
        parts.push({ text: text.slice(start, i), offset: start });
        start = i + 1;
      }
      i++;
    }
    parts.push({ text: text.slice(start), offset: start });
    return parts;
  }

  /** Replace SQL comments with spaces while keeping line breaks and offsets. */
  function stripComments(code) {
    let out = '';
    let i = 0;
    const n = code.length;
    let quote = null;
    while (i < n) {
      const ch = code[i];
      if (quote) {
        out += ch;
        if (quote === ']') {
          if (ch === ']') quote = null;
        } else if (ch === quote) {
          if (code[i + 1] === quote) { out += code[i + 1]; i += 2; continue; }
          quote = null;
        }
        i++;
        continue;
      }
      if (ch === "'" || ch === '"' || ch === '`') { quote = ch; out += ch; i++; continue; }
      if (ch === '[') { quote = ']'; out += ch; i++; continue; }
      if (ch === '-' && code[i + 1] === '-') {
        while (i < n && code[i] !== '\n') { out += ' '; i++; }
        continue;
      }
      if (ch === '/' && code[i + 1] === '*') {
        out += '  ';
        i += 2;
        while (i < n && !(code[i] === '*' && code[i + 1] === '/')) {
          out += code[i] === '\n' ? '\n' : ' ';
          i++;
        }
        if (i < n) { out += '  '; i += 2; }
        continue;
      }
      out += ch;
      i++;
    }
    return out;
  }

  /** Split SQL text into statements at top-level semicolons. */
  function splitStatements(code) {
    const parts = [];
    let start = 0;
    let depth = 0;
    let quote = null;
    let i = 0;
    while (i < code.length) {
      const ch = code[i];
      if (quote) {
        if (quote === ']') {
          if (ch === ']') quote = null;
        } else if (ch === quote) {
          if (code[i + 1] === quote) { i += 2; continue; }
          quote = null;
        }
        i++;
        continue;
      }
      if (ch === "'" || ch === '"' || ch === '`') { quote = ch; i++; continue; }
      if (ch === '[') { quote = ']'; i++; continue; }
      if (ch === '(') { depth++; i++; continue; }
      if (ch === ')') { depth = Math.max(0, depth - 1); i++; continue; }
      if (ch === ';' && depth === 0) {
        if (code.slice(start, i).trim()) parts.push({ text: code.slice(start, i), offset: start });
        start = i + 1;
      }
      i++;
    }
    if (code.slice(start).trim()) parts.push({ text: code.slice(start), offset: start });
    return parts;
  }

  function lineIndex(lineStarts, offset) {
    let lo = 0, hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= offset) lo = mid; else hi = mid - 1;
    }
    return lo + 1;
  }

  function buildLineStarts(code) {
    const starts = [0];
    for (let i = 0; i < code.length; i++) {
      if (code[i] === '\n') starts.push(i + 1);
    }
    return starts;
  }

  /** Read a quoted or bare SQL identifier at position. */
  function readIdentifier(text, pos) {
    let i = pos;
    while (i < text.length && /\s/.test(text[i])) i++;
    if (i >= text.length) return null;
    const ch = text[i];
    if (ch === '"' || ch === '`' || ch === '[') {
      const close = ch === '[' ? ']' : ch;
      let value = '';
      i++;
      while (i < text.length) {
        if (text[i] === close) {
          if (ch !== '[' && text[i + 1] === close) { value += close; i += 2; continue; }
          return { value: value, end: i + 1, quoted: true };
        }
        value += text[i];
        i++;
      }
      return { value: value, end: i, quoted: true };
    }
    const m = /^[A-Za-z_@#\u0080-\uFFFF][\w$@#\u0080-\uFFFF]*/.exec(text.slice(i));
    if (!m) return null;
    return { value: m[0], end: i + m[0].length, quoted: false };
  }

  /** Parse a possibly schema-qualified name. */
  function readQualifiedName(text, pos) {
    const parts = [];
    let i = pos;
    let end = pos;
    for (;;) {
      const id = readIdentifier(text, i);
      if (!id) break;
      parts.push(id.value);
      end = id.end;
      i = id.end;
      while (i < text.length && /\s/.test(text[i])) i++;
      if (text[i] === '.') { i++; continue; }
      break;
    }
    if (!parts.length) return null;
    return { parts: parts, value: parts.join('.'), end: end };
  }

  function normalizeId(name) {
    return String(name).trim().toLowerCase();
  }

  ER.util = {
    measure: measure,
    clamp: clamp,
    debounce: debounce,
    escapeXml: escapeXml,
    uid: uid,
    plural: plural,
    splitTopLevel: splitTopLevel,
    stripComments: stripComments,
    splitStatements: splitStatements,
    buildLineStarts: buildLineStarts,
    lineIndex: lineIndex,
    readIdentifier: readIdentifier,
    readQualifiedName: readQualifiedName,
    normalizeId: normalizeId
  };
})(typeof window !== 'undefined' ? window : globalThis);
