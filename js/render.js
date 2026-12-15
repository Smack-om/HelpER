/* HelpER — measurement and SVG renderer */
(function (root) {
  'use strict';
  const ER = root.ER = root.ER || {};
  const U = ER.util;

  const UI = '"Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif';
  const MONO = '"Cascadia Mono", "JetBrains Mono", "SFMono-Regular", Consolas, "Courier New", monospace';

  const FONTS = {
    header: '600 12.5px ' + UI,
    attr: '400 12px ' + UI,
    attrPk: '600 12px ' + UI,
    type: '400 10.5px ' + MONO,
    key: '600 12px ' + UI,
    card: '700 9.5px ' + UI,
    frame: '400 8px ' + UI,
    frameSmall: '600 7px ' + UI,
    frameTitle: '600 10px ' + UI,
    legend: '400 7.5px ' + UI
  };

  const HEADER_H = 38;
  const ROW_H = 26;
  const EMPTY_ROW_H = 30;
  const STROKE = 1;
  const KEY_GAP = 36;

  /** Thickness of relation lines, configurable from the settings panel. */
  function edgeStroke(state) {
    const value = Number(state && state.edgeWidth);
    return isFinite(value) && value > 0 ? value : STROKE;
  }

  /** Scale factor for cardinality marks (crow's foot prongs, GOST badges). */
  function markerScale(state) {
    const value = Number(state && state.markerSize);
    return isFinite(value) && value > 0 ? value : 1;
  }

  const THEMES = {
    light: {
      paper: '#ffffff',
      entityFill: '#ffffff',
      headerFill: '#ffffff',
      ink: '#000000',
      inkSoft: '#000000',
      muted: '#666666',
      type: '#444444',
      rowLine: '#000000',
      edge: '#000000',
      labelBg: '#ffffff',
      accent: '#000000',
      accentSoft: 'rgba(0, 0, 0, .06)',
      frame: '#000000',
      frameSoft: '#555555'
    },
    dark: {
      paper: '#0e0e0e',
      entityFill: '#0e0e0e',
      headerFill: '#161616',
      ink: '#f5f5f5',
      inkSoft: '#f5f5f5',
      muted: '#a3a3a3',
      type: '#c7c7c7',
      rowLine: '#7a7a7a',
      edge: '#f5f5f5',
      labelBg: '#0e0e0e',
      accent: '#f5f5f5',
      accentSoft: 'rgba(245, 245, 245, .10)',
      frame: '#f5f5f5',
      frameSoft: '#a3a3a3'
    }
  };

  /*
   * Diagram colour presets. `null` means "take the canvas theme default",
   * so the monochrome style follows light/dark canvas automatically.
   */
  const STYLE_PRESETS = {
    mono: {},
    sky: {
      headerFill: '#9dc6e8', headerInk: '#ffffff',
      ink: '#111827', line: '#334155', type: '#475569'
    },
    ocean: {
      headerFill: '#1f4e79', headerInk: '#ffffff',
      ink: '#0f172a', line: '#1e293b', type: '#475569'
    },
    graphite: {
      headerFill: '#3f3f46', headerInk: '#fafafa',
      ink: '#18181b', line: '#27272a', type: '#52525b'
    },
    sand: {
      headerFill: '#e6d8bd', headerInk: '#3f3a2f',
      bodyFill: '#fffaf0', ink: '#2b2a26', line: '#4a463c',
      rowLine: '#c9bda6', type: '#6b6455', muted: '#8b816d'
    },
    mint: {
      headerFill: '#cfe8df', headerInk: '#17453a',
      ink: '#1c2b27', line: '#2f4f46', type: '#527065',
      muted: '#6f8a80'
    },
    legacy: {
      headerFill: '#efeee7', headerInk: '#191c24',
      bodyFill: '#fffefa', ink: '#191c24', line: '#22252d',
      rowLine: '#dcd9cf', type: '#697386', muted: '#7a8090'
    }
  };

  function resolveTheme(state) {
    const base = THEMES[state.theme] || THEMES.light;
    const theme = {};
    Object.keys(base).forEach(function (key) { theme[key] = base[key]; });
    const style = state.style || {};
    const preset = STYLE_PRESETS[style.preset] || STYLE_PRESETS.mono;
    const dark = state.theme === 'dark';

    /*
     * On the dark canvas a preset may only tint the header: its ink, line and
     * type colours are designed for light paper and would be unreadable. The
     * text/line palette therefore always comes from the canvas theme unless
     * the user fixed those colours by hand (a custom style).
     */
    function pick(key, fallback) {
      if (style[key]) return style[key];
      if (!dark && preset[key]) return preset[key];
      return fallback;
    }

    theme.ink = pick('ink', base.ink);
    theme.inkSoft = theme.ink;
    theme.muted = pick('muted', base.muted);
    theme.type = pick('type', base.type);
    theme.edge = pick('line', base.edge);
    theme.rowLine = pick('rowLine', theme.edge);
    theme.frame = theme.edge;
    theme.frameSoft = theme.muted;
    theme.accent = theme.ink;
    theme.headerFill = style.headerFill || preset.headerFill || base.headerFill;
    theme.headerInk = style.headerInk || preset.headerInk || theme.ink;

    if (style.bodyNone) {
      theme.entityFill = base.paper;
    } else if (style.bodyFill) {
      theme.entityFill = style.bodyFill;
    } else if (!dark && preset.bodyFill) {
      theme.entityFill = preset.bodyFill;
    } else {
      theme.entityFill = base.entityFill;
    }
    theme.labelBg = theme.entityFill;
    return theme;
  }

  const CARD_TEXT = {
    one: '1',
    optionalOne: '0..1',
    many: 'М',
    manyOptional: '0..М'
  };

  function svgEl(tag, attrs) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) {
      for (const key in attrs) {
        if (Object.prototype.hasOwnProperty.call(attrs, key) && attrs[key] != null) {
          el.setAttribute(key, attrs[key]);
        }
      }
    }
    return el;
  }

  function addText(parent, value, attrs) {
    const text = svgEl('text', attrs);
    text.textContent = value;
    parent.appendChild(text);
    return text;
  }

  function fitText(text, maxWidth, font) {
    if (maxWidth <= 0) return '';
    if (U.measure(text, font) <= maxWidth) return text;
    let result = text;
    const ellipsis = '…';
    while (result.length > 1 && U.measure(result + ellipsis, font) > maxWidth) {
      result = result.slice(0, -1);
    }
    return result + ellipsis;
  }

  /** Text shown in the diagram; editable labels override the parsed name. */
  function entityTitle(entity) {
    if (!entity) return '';
    return String(entity.editLabel || entity.label || entity.name || '');
  }

  function attrTitle(attr) {
    if (!attr) return '';
    return String(attr.editLabel || attr.name || '');
  }

  function displayName(entity) {
    return entityTitle(entity).toUpperCase();
  }

  function measureModel(model, state) {
    const showTypes = state.showTypes !== false;
    const showKeys = state.showKeys !== false;
    model.entities.forEach(function (entity) {
      const headerText = displayName(entity);
      const headerWidth = U.measure(headerText, FONTS.header) + 34;
      let rowsWidth = 0;
      entity.attrs.forEach(function (attr) {
        const keyWidth = showKeys ? KEY_GAP : 0;
        const nameWidth = U.measure(attrTitle(attr), attr.pk ? FONTS.attrPk : FONTS.attr);
        const typeWidth = showTypes && attr.type ? U.measure(attr.type, FONTS.type) + 16 : 0;
        rowsWidth = Math.max(rowsWidth, 12 + keyWidth + nameWidth + 18 + typeWidth + 12);
      });
      let width = Math.max(212, headerWidth, rowsWidth);
      width = Math.min(392, width);
      const rows = Math.max(1, entity.attrs.length);
      // Every attribute row must be exactly ROW_H tall, including the last one.
      const height = HEADER_H + (entity.attrs.length ? rows * ROW_H : EMPTY_ROW_H);
      entity.w = Math.round(width);
      entity.h = Math.round(height);
    });
  }

  function contentBBox(model) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    model.entities.forEach(function (e) {
      minX = Math.min(minX, e.x);
      minY = Math.min(minY, e.y);
      maxX = Math.max(maxX, e.x + e.w);
      maxY = Math.max(maxY, e.y + e.h);
    });
    model.relations.forEach(function (rel) {
      if (!rel._route || !rel._route.points) return;
      rel._route.points.forEach(function (p) {
        minX = Math.min(minX, p.x);
        minY = Math.min(minY, p.y);
        maxX = Math.max(maxX, p.x);
        maxY = Math.max(maxY, p.y);
      });
    });
    if (!isFinite(minX)) return { x: 0, y: 0, width: 240, height: 120 };
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  }

  function frameBox(bbox) {
    const left = bbox.x - 30;
    const top = bbox.y - 25;
    const right = Math.max(bbox.x + bbox.width + 26, left + 340);
    const bottom = bbox.y + bbox.height + 86;
    return { x: left, y: top, width: right - left, height: bottom - top };
  }

  function roundedPath(points, radius) {
    if (!points || !points.length) return '';
    if (points.length === 1) return 'M ' + points[0].x + ' ' + points[0].y;
    const r = radius == null ? 9 : radius;
    let d = 'M ' + points[0].x + ' ' + points[0].y;
    for (let i = 1; i < points.length - 1; i++) {
      const prev = points[i - 1];
      const cur = points[i];
      const next = points[i + 1];
      const inLen = Math.hypot(cur.x - prev.x, cur.y - prev.y);
      const outLen = Math.hypot(next.x - cur.x, next.y - cur.y);
      const rr = Math.min(r, inLen / 2, outLen / 2);
      if (rr < 0.5) {
        d += ' L ' + cur.x + ' ' + cur.y;
        continue;
      }
      const p1 = {
        x: cur.x + (prev.x - cur.x) * (rr / inLen),
        y: cur.y + (prev.y - cur.y) * (rr / inLen)
      };
      const p2 = {
        x: cur.x + (next.x - cur.x) * (rr / outLen),
        y: cur.y + (next.y - cur.y) * (rr / outLen)
      };
      d += ' L ' + p1.x.toFixed(2) + ' ' + p1.y.toFixed(2);
      d += ' Q ' + cur.x.toFixed(2) + ' ' + cur.y.toFixed(2) + ' ' + p2.x.toFixed(2) + ' ' + p2.y.toFixed(2);
    }
    const last = points[points.length - 1];
    d += ' L ' + last.x + ' ' + last.y;
    return d;
  }

  function sharpPath(points) {
    if (!points || !points.length) return '';
    let d = 'M ' + points[0].x + ' ' + points[0].y;
    for (let i = 1; i < points.length; i++) {
      d += ' L ' + points[i].x + ' ' + points[i].y;
    }
    return d;
  }

  /** Radius of the little bridge drawn where one link crosses another. */
  const ARC_RADIUS = 5.5;

  function pathForRoute(points, corners) {
    return corners === 'sharp' ? sharpPath(points) : roundedPath(points, 10);
  }

  /**
   * Where does a vertical segment of one link cross a horizontal segment of
   * another? Each such point becomes a hop ("мостик") in the vertical line.
   */
  function collectRouteHops(model) {
    const verticals = [];
    const horizontals = [];
    model.relations.forEach(function (rel) {
      const points = rel._route && rel._route.points;
      if (!points || !points.length) return;
      for (let i = 0; i < points.length - 1; i++) {
        const a = points[i];
        const b = points[i + 1];
        const dx = Math.abs(a.x - b.x);
        const dy = Math.abs(a.y - b.y);
        if (dx < 0.3 && dy >= 0.3) {
          verticals.push({
            rel: rel, index: i, x: a.x,
            y1: Math.min(a.y, b.y), y2: Math.max(a.y, b.y)
          });
        } else if (dy < 0.3 && dx >= 0.3) {
          horizontals.push({
            rel: rel, y: a.y,
            x1: Math.min(a.x, b.x), x2: Math.max(a.x, b.x)
          });
        }
      }
    });

    const hops = new Map();
    verticals.forEach(function (v) {
      let list = null;
      horizontals.forEach(function (h) {
        if (h.rel === v.rel) return;
        if (v.x <= h.x1 + 0.6 || v.x >= h.x2 - 0.6) return;
        if (h.y <= v.y1 + ARC_RADIUS + 2 || h.y >= v.y2 - ARC_RADIUS - 2) return;
        if (!list) list = [];
        list.push(h.y);
      });
      if (!list) return;
      list.sort(function (a, b) { return a - b; });
      const groups = [];
      list.forEach(function (y) {
        const last = groups[groups.length - 1];
        if (last && y - last.max < ARC_RADIUS * 2 + 2) {
          last.sum += y;
          last.count++;
          last.max = y;
        } else {
          groups.push({ sum: y, count: 1, max: y });
        }
      });
      const centers = groups.map(function (group) {
        return group.sum / group.count;
      });
      if (!hops.has(v.rel.id)) hops.set(v.rel.id, new Map());
      hops.get(v.rel.id).set(v.index, centers);
    });
    return hops;
  }

  /** Straight run that turns into a sequence of semicircular bridges. */
  function straightWithHops(from, to, ys) {
    if (!ys || !ys.length || Math.abs(from.x - to.x) >= 0.3) {
      return ' L ' + to.x + ' ' + to.y;
    }
    const dir = to.y >= from.y ? 1 : -1;
    const r = ARC_RADIUS;
    // Crossings are stored top-to-bottom; walk them in the direction the
    // segment is actually drawn, otherwise upward links skip every other one.
    const ordered = ys.slice().sort(function (a, b) { return (a - b) * dir; });
    let d = '';
    let cursor = from.y;
    for (let i = 0; i < ordered.length; i++) {
      const c = ordered[i];
      if ((c - cursor) * dir <= r * 2 + 1) continue;
      if ((to.y - c) * dir <= r + 1) break;
      const a = c - dir * r;
      const b = c + dir * r;
      d += ' L ' + from.x.toFixed(2) + ' ' + a.toFixed(2);
      // Sweep is chosen so the bridge always bulges to the right (+x).
      d += ' A ' + r + ' ' + r + ' 0 0 ' + (dir > 0 ? 1 : 0) + ' ' +
        from.x.toFixed(2) + ' ' + b.toFixed(2);
      cursor = b;
    }
    d += ' L ' + to.x + ' ' + to.y;
    return d;
  }

  /** Same geometry as pathForRoute, but with bridges inserted at crossings. */
  function pathForRouteWithHops(points, corners, segHops, radius) {
    if (!points || !points.length) return '';
    if (points.length === 1) return 'M ' + points[0].x + ' ' + points[0].y;
    const r = radius == null ? 10 : radius;
    const round = corners !== 'sharp';
    let d = 'M ' + points[0].x + ' ' + points[0].y;
    let from = points[0];
    for (let i = 1; i < points.length - 1; i++) {
      const prev = points[i - 1];
      const cur = points[i];
      const next = points[i + 1];
      const inLen = Math.hypot(cur.x - prev.x, cur.y - prev.y);
      const outLen = Math.hypot(next.x - cur.x, next.y - cur.y);
      let rr = round ? Math.min(r, inLen / 2, outLen / 2) : 0;
      if (rr < 0.5) rr = 0;
      const p1 = rr ? {
        x: cur.x + (prev.x - cur.x) * (rr / inLen),
        y: cur.y + (prev.y - cur.y) * (rr / inLen)
      } : { x: cur.x, y: cur.y };
      const p2 = rr ? {
        x: cur.x + (next.x - cur.x) * (rr / outLen),
        y: cur.y + (next.y - cur.y) * (rr / outLen)
      } : { x: cur.x, y: cur.y };
      d += straightWithHops(from, p1, segHops(i - 1));
      if (rr) {
        d += ' Q ' + cur.x + ' ' + cur.y + ' ' + p2.x + ' ' + p2.y;
      }
      from = p2;
    }
    d += straightWithHops(from, points[points.length - 1], segHops(points.length - 2));
    return d;
  }

  /**
   * The border normal is stored on the anchor. Older saved routes may have lost
   * it, so fall back to the direction of the first/last route segment.
   */
  function anchorWithNormal(anchor, neighbour, fallback) {
    if (!anchor) return null;
    if (anchor.dir && (anchor.dir.x || anchor.dir.y)) return anchor;
    if (!neighbour) return { x: anchor.x, y: anchor.y, dir: fallback };
    const dx = neighbour.x - anchor.x;
    const dy = neighbour.y - anchor.y;
    let dir = fallback;
    if (Math.abs(dx) >= Math.abs(dy)) dir = { x: dx >= 0 ? 1 : -1, y: 0 };
    else dir = { x: 0, y: dy >= 0 ? 1 : -1 };
    return { x: anchor.x, y: anchor.y, dir: dir };
  }

  function drawCardinalityGost(g, anchor, card, theme, scale, strokeW) {
    if (!anchor) return;
    const s = scale || 1;
    const width = strokeW || STROKE;
    const normal = anchor.dir || { x: 0, y: 0 };
    const text = CARD_TEXT[card] || '1';
    const fontSize = 9.5 * s;
    const font = '700 ' + fontSize + 'px ' + UI;
    const w = U.measure(text, font) + 9 * s;
    const h = 14 * s;
    const cx = anchor.x + normal.x * 15 * s;
    const cy = anchor.y + normal.y * 15 * s;
    g.appendChild(svgEl('rect', {
      x: cx - w / 2,
      y: cy - h / 2,
      width: w,
      height: h,
      rx: 3 * s,
      fill: theme.labelBg,
      stroke: theme.rowLine,
      'stroke-width': width
    }));
    addText(g, text, {
      x: cx,
      y: cy + fontSize * 0.36,
      'text-anchor': 'middle',
      fill: theme.ink,
      'font-family': UI,
      'font-size': fontSize,
      'font-weight': 700,
      'letter-spacing': '0.02em'
    });
  }

  function drawCardinalityCrow(g, anchor, card, theme, scale, strokeW) {
    if (!anchor) return;
    const s = scale || 1;
    const width = strokeW || STROKE;
    const n = anchor.dir || { x: 1, y: 0 };
    const px = -n.y;
    const py = n.x;
    const edge = theme.edge;
    function line(x1, y1, x2, y2) {
      g.appendChild(svgEl('line', {
        x1: x1, y1: y1, x2: x2, y2: y2,
        stroke: edge, 'stroke-width': width, 'stroke-linecap': 'round'
      }));
    }
    const many = card === 'many' || card === 'manyOptional';
    if (many) {
      const converge = { x: anchor.x + n.x * 14 * s, y: anchor.y + n.y * 14 * s };
      // The prongs must land exactly on the entity border: no gap at the edge.
      const spread = { x: anchor.x, y: anchor.y };
      const spreadW = 6.2 * s;
      line(converge.x, converge.y, spread.x, spread.y);
      line(converge.x, converge.y, spread.x + px * spreadW, spread.y + py * spreadW);
      line(converge.x, converge.y, spread.x - px * spreadW, spread.y - py * spreadW);
    } else {
      const tick = { x: anchor.x + n.x * 10.5 * s, y: anchor.y + n.y * 10.5 * s };
      line(tick.x - px * 5.5 * s, tick.y - py * 5.5 * s, tick.x + px * 5.5 * s, tick.y + py * 5.5 * s);
    }
  }

  function drawEdges(g, model, state, theme, exportMode) {
    const selected = state.selected;
    const selectedRel = state.selectedRel;
    const byId = new Map(model.entities.map(function (e) { return [e.id, e]; }));
    const edgeW = edgeStroke(state);
    const markScale = markerScale(state);
    const hopMap = state.arcs === false ? null : collectRouteHops(model);

    model.relations.forEach(function (rel) {
      const route = rel._route;
      if (!route || !route.points || !route.points.length) return;
      const connected = !selected || rel.from === selected || rel.to === selected;
      const dim = selected && !connected;
      const active = selectedRel && rel.id === selectedRel;
      const ownHops = hopMap ? hopMap.get(rel.id) : null;
      const d = ownHops
        ? pathForRouteWithHops(route.points, state.corners, function (index) {
          return ownHops.get(index);
        })
        : pathForRoute(route.points, state.corners);

      const path = svgEl('path', {
        class: 'edge-path' + (active ? ' is-selected' : ''),
        d: d,
        fill: 'none',
        stroke: theme.edge,
        'stroke-width': edgeW,
        'stroke-linecap': 'round',
        'stroke-linejoin': state.corners === 'sharp' ? 'miter' : 'round',
        'stroke-dasharray': route.dashed ? '6 4' : null,
        opacity: dim ? 0.16 : 1
      });
      const title = svgEl('title');
      const from = byId.get(rel.from);
      const to = byId.get(rel.to);
      title.textContent = (from ? entityTitle(from) : '?') + ' → ' + (to ? entityTitle(to) : '?') +
        (rel.label ? ' — ' + rel.label : '') + ' · потяните линию, чтобы изменить маршрут';
      path.appendChild(title);
      g.appendChild(path);

      if (!exportMode) {
        const hit = svgEl('path', {
          class: 'edge-hit',
          d: d,
          fill: 'none',
          stroke: 'transparent',
          'stroke-width': Math.max(14, edgeW * 6),
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          'pointer-events': 'stroke',
          'data-rel': rel.id,
          style: 'cursor: grab'
        });
        g.appendChild(hit);
      }

      const opacity = dim ? 0.16 : 1;
      const markers = svgEl('g', { class: 'edge-markers', opacity: opacity });
      const pts = route.points;
      const fromAnchor = anchorWithNormal(route.from, pts[1], { x: 1, y: 0 });
      const toAnchor = anchorWithNormal(route.to, pts[pts.length - 2], { x: -1, y: 0 });
      if (state.notation === 'crow') {
        drawCardinalityCrow(markers, fromAnchor, rel.fromCard, theme, markScale, edgeW);
        drawCardinalityCrow(markers, toAnchor, rel.toCard, theme, markScale, edgeW);
      } else {
        drawCardinalityGost(markers, fromAnchor, rel.fromCard, theme, markScale, edgeW);
        drawCardinalityGost(markers, toAnchor, rel.toCard, theme, markScale, edgeW);
      }
      g.appendChild(markers);
    });
  }

  /** Small square handles at route bends; the line itself stays one pixel thick. */
  function drawRouteHandles(g, model, state, theme) {
    if (!state.selectedRel) return;
    const rel = model.relations.filter(function (item) { return item.id === state.selectedRel; })[0];
    if (!rel || !rel._route || !rel._route.points) return;
    const points = rel._route.points;
    for (let i = 1; i < points.length - 1; i++) {
      g.appendChild(svgEl('rect', {
        x: points[i].x - 3.5,
        y: points[i].y - 3.5,
        width: 7,
        height: 7,
        fill: theme.paper,
        stroke: theme.edge,
        'stroke-width': STROKE,
        'pointer-events': 'none'
      }));
    }
  }

  function drawEntity(g, entity, state, theme, isDim) {
    const showTypes = state.showTypes !== false;
    const showKeys = state.showKeys !== false;
    const selected = state.selected === entity.id;
    const group = svgEl('g', {
      class: 'entity-group' + (selected ? ' is-selected' : ''),
      'data-id': entity.id,
      opacity: isDim ? 0.32 : 1,
      style: 'cursor: move'
    });

    const title = svgEl('title');
    title.textContent = (entity.schema ? entity.schema + '.' : '') + entityTitle(entity) +
      (entity.attrs.length ? '\n' + entity.attrs.map(function (a) { return attrTitle(a) + (a.type ? ' : ' + a.type : ''); }).join('\n') : '') +
      '\nДвойной щелчок — изменить название';
    group.appendChild(title);

    if (selected) {
      group.appendChild(svgEl('rect', {
        x: entity.x - 4.5,
        y: entity.y - 4.5,
        width: entity.w + 9,
        height: entity.h + 9,
        rx: 3,
        fill: 'none',
        stroke: theme.edge,
        'stroke-width': STROKE,
        'stroke-dasharray': '4 3',
        opacity: 0.55
      }));
    }

    group.appendChild(svgEl('rect', {
      x: entity.x,
      y: entity.y,
      width: entity.w,
      height: entity.h,
      fill: theme.entityFill,
      stroke: theme.edge,
      'stroke-width': STROKE
    }));

    group.appendChild(svgEl('rect', {
      x: entity.x + 0.5,
      y: entity.y + 0.5,
      width: entity.w - 1,
      height: HEADER_H - 0.5,
      fill: theme.headerFill,
      stroke: 'none'
    }));
    group.appendChild(svgEl('line', {
      x1: entity.x,
      y1: entity.y + HEADER_H,
      x2: entity.x + entity.w,
      y2: entity.y + HEADER_H,
      stroke: theme.edge,
      'stroke-width': STROKE
    }));

    const headerText = displayName(entity);
    const fittedHeader = fitText(headerText, entity.w - 24, FONTS.header);
    addText(group, fittedHeader, {
      x: entity.x + entity.w / 2,
      y: entity.y + 24.5,
      'text-anchor': 'middle',
      fill: theme.headerInk,
      'font-family': UI,
      'font-size': 12.5,
      'font-weight': 600,
      'letter-spacing': '0.055em'
    });

    if (!entity.attrs.length) {
      addText(group, 'без атрибутов', {
        x: entity.x + entity.w / 2,
        y: entity.y + HEADER_H + 20,
        'text-anchor': 'middle',
        fill: theme.muted,
        'font-family': UI,
        'font-size': 10.5,
        'font-style': 'italic'
      });
    } else {
      const keyWidth = showKeys ? KEY_GAP : 0;
      const showRows = state.showRows !== false;
      entity.attrs.forEach(function (attr, index) {
        const rowY = entity.y + HEADER_H + index * ROW_H;
        if (index > 0 && showRows) {
          group.appendChild(svgEl('line', {
            x1: entity.x,
            y1: rowY,
            x2: entity.x + entity.w,
            y2: rowY,
            stroke: theme.rowLine,
            'stroke-width': STROKE
          }));
        }
        const baseline = rowY + 17;
        if (showKeys && (attr.pk || attr.fk)) {
          let keyX = entity.x + 12;
          if (attr.pk) {
            addText(group, 'PK', {
              x: keyX,
              y: baseline,
              fill: theme.ink,
              'font-family': UI,
              'font-size': 12,
              'font-weight': 700,
              'letter-spacing': '0.02em'
            });
            keyX += U.measure('PK', FONTS.key) + 3;
          }
          if (attr.fk) {
            addText(group, 'FK', {
              x: keyX,
              y: baseline,
              fill: theme.ink,
              'font-family': UI,
              'font-size': 12,
              'font-weight': 700,
              'letter-spacing': '0.02em'
            });
          }
        }

        const nameX = entity.x + 12 + keyWidth;
        const typeWidth = showTypes && attr.type ? U.measure(attr.type, FONTS.type) : 0;
        const nameMax = entity.w - (nameX - entity.x) - typeWidth - (typeWidth ? 18 : 14);
        const nameText = fitText(attrTitle(attr), nameMax, attr.pk ? FONTS.attrPk : FONTS.attr);
        addText(group, nameText, {
          x: nameX,
          y: baseline,
          fill: theme.ink,
          'font-family': UI,
          'font-size': 12,
          'font-weight': attr.pk ? 600 : 400
        });
        if (showTypes && attr.type) {
          const typeText = fitText(attr.type, Math.max(20, entity.w * 0.44), FONTS.type);
          addText(group, typeText, {
            x: entity.x + entity.w - 12,
            y: baseline,
            'text-anchor': 'end',
            fill: theme.type,
            'font-family': MONO,
            'font-size': 10.5
          });
        }
      });
    }

    g.appendChild(group);
  }

  function drawFrame(g, state, theme, bbox) {
    const box = frameBox(bbox);
    g.appendChild(svgEl('rect', {
      x: box.x, y: box.y, width: box.width, height: box.height,
      fill: theme.paper, stroke: 'none'
    }));
    g.appendChild(svgEl('rect', {
      x: box.x, y: box.y, width: box.width, height: box.height,
      fill: 'none', stroke: theme.frame, 'stroke-width': STROKE
    }));
    const inset = 6;
    g.appendChild(svgEl('rect', {
      x: box.x + inset, y: box.y + inset,
      width: box.width - inset * 2, height: box.height - inset * 2,
      fill: 'none', stroke: theme.frame, 'stroke-width': STROKE
    }));

    const stampW = 272;
    const stampH = 56;
    const sx = box.x + box.width - inset - 3 - stampW;
    const sy = box.y + box.height - inset - 3 - stampH;
    const stamp = svgEl('g');
    stamp.appendChild(svgEl('rect', {
      x: sx, y: sy, width: stampW, height: stampH,
      fill: theme.paper, stroke: theme.frame, 'stroke-width': STROKE
    }));
    const r1 = sy + 15;
    const r2 = sy + 40;
    stamp.appendChild(svgEl('line', { x1: sx, y1: r1, x2: sx + stampW, y2: r1, stroke: theme.frame, 'stroke-width': STROKE }));
    stamp.appendChild(svgEl('line', { x1: sx, y1: r2, x2: sx + stampW, y2: r2, stroke: theme.frame, 'stroke-width': STROKE }));
    stamp.appendChild(svgEl('line', { x1: sx + 196, y1: sy, x2: sx + 196, y2: sy + stampH, stroke: theme.frame, 'stroke-width': STROKE }));

    addText(stamp, 'СХЕМА ДАННЫХ · ER', {
      x: sx + 6, y: sy + 10.5, fill: theme.frame, 'font-family': UI,
      'font-size': 7, 'font-weight': 700, 'letter-spacing': '0.12em'
    });
    addText(stamp, 'ГОСТ 19.701-90', {
      x: sx + 202, y: sy + 10.5, fill: theme.frameSoft, 'font-family': UI,
      'font-size': 6.5, 'font-weight': 600, 'letter-spacing': '0.04em'
    });
    addText(stamp, 'Разраб.', {
      x: sx + 6, y: sy + 32, fill: theme.frameSoft, 'font-family': UI,
      'font-size': 6.5, 'font-weight': 600
    });
    addText(stamp, 'Дата', {
      x: sx + 78, y: sy + 32, fill: theme.frameSoft, 'font-family': UI,
      'font-size': 6.5, 'font-weight': 600
    });
    addText(stamp, 'Лист 1', {
      x: sx + 202, y: sy + 32, fill: theme.frame, 'font-family': UI,
      'font-size': 8.5, 'font-weight': 600
    });
    const title = state.title || 'Схема данных';
    addText(stamp, fitText(title, 180, FONTS.frameTitle), {
      x: sx + 6, y: sy + 51, fill: theme.frame, 'font-family': UI,
      'font-size': 10, 'font-weight': 600
    });
    addText(stamp, 'Листов 1', {
      x: sx + 202, y: sy + 51, fill: theme.frame, 'font-family': UI,
      'font-size': 8.5, 'font-weight': 600
    });
    g.appendChild(stamp);

    if (box.width > 640) {
      addText(g, 'Засечка — «один»  ·  «лапка» — «многие»  ·  PK — первичный ключ  ·  FK — внешний ключ', {
        x: box.x + inset + 4,
        y: box.y + box.height - inset - 8,
        fill: theme.frameSoft,
        'font-family': UI,
        'font-size': 7.5
      });
    }
  }

  function render(svg, model, state, opts) {
    opts = opts || {};
    const theme = resolveTheme(state);
    const bbox = contentBBox(model);
    const box = state.frame ? frameBox(bbox) : bbox;
    const exportMode = !!opts.export;
    const pad = exportMode ? 26 : 0;
    const out = { x: box.x - pad, y: box.y - pad, width: box.width + pad * 2, height: box.height + pad * 2 };

    svg.innerHTML = '';
    if (exportMode) {
      svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      svg.setAttribute('viewBox', out.x + ' ' + out.y + ' ' + out.width + ' ' + out.height);
      svg.setAttribute('width', Math.max(1, Math.ceil(out.width)));
      svg.setAttribute('height', Math.max(1, Math.ceil(out.height)));
      svg.appendChild(svgEl('rect', {
        x: out.x, y: out.y, width: out.width, height: out.height, fill: theme.paper
      }));
    }

    const rootG = svgEl('g', { class: 'viewport' });
    if (!exportMode) {
      const view = state.view || { x: 0, y: 0, k: 1 };
      rootG.setAttribute('transform', 'translate(' + view.x + ' ' + view.y + ') scale(' + view.k + ')');
    }
    svg.appendChild(rootG);

    if (state.frame) drawFrame(rootG, state, theme, bbox);

    const edgesG = svgEl('g', { class: 'edges', 'pointer-events': 'none' });
    rootG.appendChild(edgesG);
    drawEdges(edgesG, model, state, theme, exportMode);

    const nodesG = svgEl('g', { class: 'nodes' });
    rootG.appendChild(nodesG);
    const selected = state.selected;
    const neighbours = new Set();
    if (selected) {
      neighbours.add(selected);
      model.relations.forEach(function (rel) {
        if (rel.from === selected) neighbours.add(rel.to);
        if (rel.to === selected) neighbours.add(rel.from);
      });
    }
    model.entities.forEach(function (entity) {
      const dim = !!selected && !neighbours.has(entity.id);
      drawEntity(nodesG, entity, state, theme, dim);
    });

    if (!exportMode) {
      const editG = svgEl('g', { class: 'edge-edit', 'pointer-events': 'none' });
      rootG.appendChild(editG);
      drawRouteHandles(editG, model, state, theme);
    }

    return { bbox: out, contentBox: bbox, theme: theme };
  }

  function toSVG(model, state) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const result = render(svg, model, state, { export: true });
    const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
    title.textContent = state.title || 'ER-диаграмма';
    svg.insertBefore(title, svg.firstChild);
    const xml = new XMLSerializer().serializeToString(svg);
    return { xml: '<?xml version="1.0" encoding="UTF-8"?>\n' + xml, width: result.bbox.width, height: result.bbox.height };
  }

  ER.FONTS = FONTS;
  ER.THEMES = THEMES;
  ER.STYLE_PRESETS = STYLE_PRESETS;
  ER.resolveTheme = resolveTheme;
  ER.metrics = { HEADER_H: HEADER_H, ROW_H: ROW_H, EMPTY_ROW_H: EMPTY_ROW_H, STROKE: STROKE, KEY_GAP: KEY_GAP };
  ER.entityTitle = entityTitle;
  ER.attrTitle = attrTitle;
  ER.measureModel = measureModel;
  ER.render = render;
  ER.toSVG = toSVG;
  ER.renderUtils = { fitText: fitText, roundedPath: roundedPath, sharpPath: sharpPath, pathForRoute: pathForRoute, svgEl: svgEl, contentBBox: contentBBox, frameBox: frameBox };
})(typeof window !== 'undefined' ? window : globalThis);
