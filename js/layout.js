/* HelpER — layered layout + orthogonal router */
(function (root) {
  'use strict';
  const ER = root.ER = root.ER || {};
  const U = ER.util;

  const LAYER_GAP_X = 150;
  const STACK_GAP_Y = 46;
  const COMP_GAP = 96;
  const MAX_ROW = 1500;
  const OBSTACLE_PAD = 16;
  const STUB = 30;
  const FAN_GAP = 14;
  const FAN_LIMIT = 160;
  const BEND_COST = 42;
  const CROSS_COST = 60;

  /* ============================ LAYOUT ============================ */

  function layoutModel(model) {
    const entities = model.entities;
    const byId = new Map(entities.map(function (e) { return [e.id, e]; }));
    const adj = new Map(entities.map(function (e) { return [e.id, []]; }));
    const indeg = new Map(entities.map(function (e) { return [e.id, 0]; }));
    const degree = new Map(entities.map(function (e) { return [e.id, 0]; }));

    model.relations.forEach(function (rel) {
      if (rel.from === rel.to) return;
      if (!byId.has(rel.from) || !byId.has(rel.to)) return;
      adj.get(rel.from).push(rel.to);
      adj.get(rel.to).push(rel.from);
      degree.set(rel.from, degree.get(rel.from) + 1);
      degree.set(rel.to, degree.get(rel.to) + 1);
      indeg.set(rel.to, indeg.get(rel.to) + 1);
    });

    const seen = new Set();
    const comps = [];
    entities.forEach(function (entity) {
      if (seen.has(entity.id)) return;
      const stack = [entity.id];
      seen.add(entity.id);
      const ids = [];
      while (stack.length) {
        const id = stack.pop();
        ids.push(id);
        (adj.get(id) || []).forEach(function (next) {
          if (!seen.has(next)) { seen.add(next); stack.push(next); }
        });
      }
      comps.push(ids);
    });

    const compBoxes = comps.map(function (ids) {
      return layoutComponent(ids, byId, adj, indeg, degree);
    });

    packComponents(compBoxes, byId);
    return computeBBox(model);
  }

  function layoutComponent(ids, byId, adj, indeg, degree) {
    const idSet = new Set(ids);
    const levels = [];
    const visited = new Set();
    let seeds = ids.filter(function (id) { return (indeg.get(id) || 0) === 0; });
    seeds.sort(function (a, b) {
      const da = degree.get(a) || 0;
      const db = degree.get(b) || 0;
      if (db !== da) return db - da;
      return byId.get(a).name.localeCompare(byId.get(b).name, 'ru');
    });
    if (!seeds.length) {
      const best = ids.slice().sort(function (a, b) {
        const da = degree.get(a) || 0;
        const db = degree.get(b) || 0;
        if (db !== da) return db - da;
        return byId.get(a).name.localeCompare(byId.get(b).name, 'ru');
      });
      if (best.length) seeds = [best[0]];
    }

    const queue = [];
    seeds.forEach(function (id) {
      visited.add(id);
      setLevel(id, 0);
      queue.push(id);
    });

    while (queue.length) {
      const id = queue.shift();
      const level = byId.get(id).level;
      (adj.get(id) || []).forEach(function (next) {
        if (!idSet.has(next) || visited.has(next)) return;
        visited.add(next);
        setLevel(next, level + 1);
        queue.push(next);
      });
    }
    ids.forEach(function (id) {
      if (!visited.has(id)) {
        visited.add(id);
        setLevel(id, 0);
        queue.push(id);
      }
    });

    function setLevel(id, value) {
      byId.get(id).level = value;
      while (levels.length <= value) levels.push([]);
      levels[value].push(id);
    }

    levels.forEach(function (level) {
      level.sort(function (a, b) {
        return byId.get(a).name.localeCompare(byId.get(b).name, 'ru');
      });
    });

    reduceCrossings(levels, adj, byId);

    let cursorX = 0;
    levels.forEach(function (level) {
      const totalHeight = level.reduce(function (sum, id) { return sum + byId.get(id).h; }, 0) + STACK_GAP_Y * Math.max(0, level.length - 1);
      let maxWidth = 0;
      level.forEach(function (id) {
        const entity = byId.get(id);
        maxWidth = Math.max(maxWidth, entity.w);
      });
      let cursorY = -totalHeight / 2;
      level.forEach(function (id) {
        const entity = byId.get(id);
        entity.x = cursorX + (maxWidth - entity.w) / 2;
        entity.y = cursorY;
        cursorY += entity.h + STACK_GAP_Y;
      });
      cursorX += maxWidth + LAYER_GAP_X;
    });

    // Pull neighbouring layers towards each other vertically: a parent sits
    // opposite its children instead of drifting to an unrelated row.
    alignLevels(levels, adj, byId);

    const box = componentBox(ids, byId);
    ids.forEach(function (id) {
      const entity = byId.get(id);
      entity.x -= box.x;
      entity.y -= box.y;
    });
    return { ids: ids, width: box.width, height: box.height, byId: byId };
  }

  function reduceCrossings(levels, adj, byId) {
    for (let iter = 0; iter < 10; iter++) {
      for (let l = 1; l < levels.length; l++) {
        reorderLevel(levels, l, levels[l - 1], adj, byId, false);
        transposeLevel(levels[l], levels[l - 1], adj, byId);
      }
      for (let l = levels.length - 2; l >= 0; l--) {
        reorderLevel(levels, l, levels[l + 1], adj, byId, true);
        transposeLevel(levels[l], levels[l + 1], adj, byId);
      }
    }
  }

  function reorderLevel(levels, levelIndex, reference, adj, byId, keepMissing) {
    const level = levels[levelIndex];
    if (!level || level.length < 2 || !reference.length) return;
    const refIndex = new Map();
    reference.forEach(function (id, i) { refIndex.set(id, i); });
    const current = new Map();
    level.forEach(function (id, i) { current.set(id, i); });
    const scored = level.map(function (id, i) {
      let sum = 0;
      let count = 0;
      (adj.get(id) || []).forEach(function (neighbor) {
        if (refIndex.has(neighbor)) {
          sum += refIndex.get(neighbor);
          count++;
        }
      });
      return {
        id: id,
        index: i,
        score: count ? sum / count : (keepMissing ? current.get(id) : i)
      };
    });
    scored.sort(function (a, b) {
      if (a.score !== b.score) return a.score - b.score;
      return byId.get(a.id).name.localeCompare(byId.get(b.id).name, 'ru');
    });
    levels[levelIndex] = scored.map(function (x) { return x.id; });
  }

  /** Crossings between one level and a fixed reference level. */
  function pairCrossings(level, reference, adj) {
    const refIndex = new Map();
    reference.forEach(function (id, i) { refIndex.set(id, i); });
    const edges = [];
    level.forEach(function (id, i) {
      (adj.get(id) || []).forEach(function (neighbor) {
        if (refIndex.has(neighbor)) edges.push([i, refIndex.get(neighbor)]);
      });
    });
    let count = 0;
    for (let i = 0; i < edges.length; i++) {
      for (let j = i + 1; j < edges.length; j++) {
        if ((edges[i][0] - edges[j][0]) * (edges[i][1] - edges[j][1]) < 0) count++;
      }
    }
    return count;
  }

  /** Greedy adjacent swaps that reduce edge crossings with the reference level. */
  function transposeLevel(level, reference, adj, byId) {
    if (!level || level.length < 2 || !reference || !reference.length) return;
    let best = pairCrossings(level, reference, adj);
    for (let pass = 0; pass < 3 && best > 0; pass++) {
      let improved = false;
      for (let i = 0; i < level.length - 1; i++) {
        const a = level[i];
        level[i] = level[i + 1];
        level[i + 1] = a;
        const next = pairCrossings(level, reference, adj);
        if (next < best) {
          best = next;
          improved = true;
        } else {
          const b = level[i];
          level[i] = level[i + 1];
          level[i + 1] = b;
        }
      }
      if (!improved) break;
    }
  }

  /**
   * Slide each layer as a whole so that its entities sit opposite their
   * neighbours. Dashed damping keeps the component compact.
   */
  function alignLevels(levels, adj, byId) {
    if (levels.length < 2) return;
    for (let iter = 0; iter < 8; iter++) {
      const forward = iter % 2 === 0;
      const order = [];
      for (let i = 0; i < levels.length; i++) order.push(forward ? i : levels.length - 1 - i);
      order.forEach(function (index) {
        const level = levels[index];
        const ref = forward ? levels[index - 1] : levels[index + 1];
        if (!level || !ref || !ref.length) return;
        const refCenter = new Map();
        ref.forEach(function (id) {
          const e = byId.get(id);
          refCenter.set(id, e.y + e.h / 2);
        });
        let sum = 0;
        let count = 0;
        level.forEach(function (id) {
          const entity = byId.get(id);
          const targets = (adj.get(id) || []).filter(function (n) { return refCenter.has(n); });
          if (!targets.length) return;
          let target = 0;
          targets.forEach(function (n) { target += refCenter.get(n); });
          target /= targets.length;
          sum += target - (entity.y + entity.h / 2);
          count++;
        });
        if (!count) return;
        const shift = (sum / count) * 0.5;
        if (Math.abs(shift) < 1) return;
        level.forEach(function (id) {
          byId.get(id).y += shift;
        });
      });
    }
  }

  function componentBox(ids, byId) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    ids.forEach(function (id) {
      const e = byId.get(id);
      minX = Math.min(minX, e.x);
      minY = Math.min(minY, e.y);
      maxX = Math.max(maxX, e.x + e.w);
      maxY = Math.max(maxY, e.y + e.h);
    });
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  }

  function packComponents(comps, byId) {
    if (!comps.length) return;
    const rows = [];
    let row = { comps: [], width: 0, height: 0 };
    comps.forEach(function (comp) {
      const extra = row.comps.length ? COMP_GAP : 0;
      if (row.comps.length && row.width + extra + comp.width > MAX_ROW) {
        rows.push(row);
        row = { comps: [], width: 0, height: 0 };
      }
      const gap = row.comps.length ? COMP_GAP : 0;
      row.comps.push(comp);
      row.width += gap + comp.width;
      row.height = Math.max(row.height, comp.height);
    });
    if (row.comps.length) rows.push(row);

    let totalWidth = 0;
    rows.forEach(function (r) { totalWidth = Math.max(totalWidth, r.width); });

    let cursorY = 0;
    rows.forEach(function (r) {
      let cursorX = (totalWidth - r.width) / 2;
      r.comps.forEach(function (comp) {
        comp.ids.forEach(function (id) {
          const e = byId.get(id);
          e.x += cursorX;
          e.y += cursorY;
        });
        cursorX += comp.width + COMP_GAP;
      });
      cursorY += r.height + COMP_GAP;
    });
  }

  function computeBBox(model) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    model.entities.forEach(function (e) {
      minX = Math.min(minX, e.x);
      minY = Math.min(minY, e.y);
      maxX = Math.max(maxX, e.x + e.w);
      maxY = Math.max(maxY, e.y + e.h);
    });
    if (!isFinite(minX)) return { x: 0, y: 0, width: 100, height: 100 };
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  }

  /* ============================ ROUTING ============================ */

  const DIRS = [
    { dx: 1, dy: 0 },   // 0 right
    { dx: 0, dy: 1 },   // 1 down
    { dx: -1, dy: 0 },  // 2 left
    { dx: 0, dy: -1 }   // 3 up
  ];
  const DIR_INDEX = { right: 0, bottom: 1, left: 2, top: 3 };
  const NORMAL = { right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 }, top: { x: 0, y: -1 } };

  function routeModel(model, opts) {
    opts = opts || {};
    const entities = model.entities;
    const byId = new Map(entities.map(function (e) { return [e.id, e]; }));
    const rels = model.relations.filter(function (r) { return byId.has(r.from) && byId.has(r.to); });
    const groups = new Map();
    const stubs = [];
    const anchorSpread = isFinite(opts.anchorSpread) ? opts.anchorSpread : 9;
    const avoidCrossings = opts.avoidCrossings !== false;

    rels.forEach(function (rel) {
      rel._route = null;
      rel._fromAnchor = null;
      rel._toAnchor = null;
      rel._fromEntry = null;
      rel._toEntry = null;
      const a = byId.get(rel.from);
      const b = byId.get(rel.to);
      const cols = resolveColumns(rel, a, b);
      rel._cols = cols;
      if (a === b) return;
      const sides = chooseSides(a, b);
      rel._sides = sides;
      addEndpoint(groups, rel, 'from', a, sides.from, b, fieldCenter(a, cols.fromCols));
      addEndpoint(groups, rel, 'to', b, sides.to, a, fieldCenter(b, cols.toCols));
    });

    groups.forEach(function (entries) {
      const side = entries[0].side;
      if (side === 'left' || side === 'right') {
        attachFieldAnchors(entries, side, anchorSpread);
        return;
      }
      entries.sort(function (p, q) { return p.axis - q.axis; });
      const n = entries.length;
      entries.forEach(function (entry, i) {
        const node = entry.node;
        const t = (i + 1) / (n + 1);
        const along = node.w;
        const margin = Math.min(20, Math.max(9, along * 0.16));
        const pos = margin + t * Math.max(0, along - margin * 2);
        const x = node.x + pos;
        const y = side === 'bottom' ? node.y + node.h : node.y;
        setAnchor(entry, { x: x, y: y, side: side, dir: NORMAL[side] });
      });
    });

    // Nested lanes for a fan of links leaving one table side. The topmost link
    // gets the shortest stub, lower links step further out. This is what makes
    // a many-FK table look like neat nested L-shapes instead of a tight bundle
    // of vertical lines glued to the border.
    const fanDistances = new Map();
    groups.forEach(function (entries) {
      const side = entries[0].side;
      if (side !== 'left' && side !== 'right') return;
      if (entries.length < 2) return;
      const node = entries[0].node;
      const list = entries.slice().sort(function (a, b) {
        const ay = anchorY(a);
        const by = anchorY(b);
        if (ay !== by) return ay - by;
        const aa = a.which === 'from' ? a.rel.from : a.rel.to;
        const ab = b.which === 'from' ? b.rel.from : b.rel.to;
        return String(aa).localeCompare(String(ab));
      });
      list.forEach(function (entry, index) {
        const anchor = entry.which === 'from' ? entry.rel._fromAnchor : entry.rel._toAnchor;
        if (!anchor) return;
        const desired = Math.min(FAN_LIMIT, STUB + index * FAN_GAP);
        fanDistances.set(entry, safeFanDistance(node, side, anchor, desired, entities));
      });
    });

    // A table that receives many foreign keys gets a nested fan: one straight
    // corridor per row, stepped away from the border. This is the shape that
    // stays readable instead of a bundle of almost identical vertical lines.
    const fanPaths = new Map();
    groups.forEach(function (entries) {
      const side = entries[0].side;
      if (side !== 'left' && side !== 'right') return;
      if (entries.length < 3) return;
      const node = entries[0].node;
      const list = entries.filter(function (entry) {
        return entry.which === 'to' && entry.rel._fromAnchor && entry.rel._toAnchor;
      }).sort(function (a, b) { return anchorY(a) - anchorY(b); });
      if (list.length < 3) return;

      let limit = Infinity;
      for (let i = 0; i < list.length; i++) {
        const entry = list[i];
        const source = byId.get(entry.rel.from);
        const fromAnchor = entry.rel._fromAnchor;
        if (!source || !fromAnchor || Math.abs(fromAnchor.dir.y) > 0.1) return;
        if (side === 'left') {
          if (source.x + source.w > node.x + 1) return;
          limit = Math.min(limit, node.x - (source.x + source.w) - 10);
        } else {
          if (source.x < node.x + node.w - 1) return;
          limit = Math.min(limit, source.x - (node.x + node.w) - 10);
        }
      }
      if (!isFinite(limit) || limit < STUB) return;
      const dir = side === 'left' ? -1 : 1;
      const border = side === 'left' ? node.x : node.x + node.w;
      const step = list.length > 2 ? Math.min(FAN_GAP, (limit - STUB) / (list.length - 1)) : FAN_GAP;
      const lanes = fanLaneOrder(list, STUB, step, limit);
      list.forEach(function (entry, index) {
        // The elbow lanes are permuted to nest the corridors: a link whose
        // source sits high enough to cross another lane takes the next free
        // step out, so stubs never slice through neighbouring verticals.
        const distance = lanes[index];
        const lane = border + dir * distance;
        const fromAnchor = entry.rel._fromAnchor;
        const toAnchor = entry.rel._toAnchor;
        let points = [
          fromAnchor,
          { x: lane, y: fromAnchor.y },
          { x: lane, y: toAnchor.y },
          toAnchor
        ];
        points = simplify(points);
        if (points.length < 3) return;
        if (routeHitsEntities(points, entry.rel.from, entry.rel.to, entities)) return;
        fanPaths.set(entry.rel, { points: points, from: fromAnchor, to: toAnchor });
      });
    });
    fanPaths.forEach(function (fan) {
      fan.points.forEach(function (point) { stubs.push(point); });
    });

    // Self-loops bypass the port groups, so reserve their own spot inside the
    // attribute row instead of sharing an anchor with a normal relation.
    const usedPorts = new Map();
    rels.forEach(function (rel) {
      if (rel.from === rel.to) return;
      const a = byId.get(rel.from);
      const b = byId.get(rel.to);
      if (rel._fromAnchor) addUsedPort(usedPorts, a, rel._fromAnchor.side, rel._fromAnchor.y);
      if (rel._toAnchor) addUsedPort(usedPorts, b, rel._toAnchor.side, rel._toAnchor.y);
    });
    rels.forEach(function (rel) {
      if (rel.from !== rel.to) return;
      const node = byId.get(rel.from);
      const cols = rel._cols || { fromCols: [], toCols: [] };
      const fromY = pickFreePortY(node, 'right', fieldCenter(node, cols.fromCols), usedPorts);
      const toY = pickFreePortY(node, 'right', fieldCenter(node, cols.toCols), usedPorts);
      rel._selfYs = { fromY: fromY, toY: toY };
      addUsedPort(usedPorts, node, 'right', fromY);
      addUsedPort(usedPorts, node, 'right', toY);
    });

    rels.forEach(function (rel) {
      const a = byId.get(rel.from);
      const b = byId.get(rel.to);
      if (a === b) {
        const cols = rel._cols || { fromCols: [], toCols: [] };
        const ys = rel._selfYs || {
          fromY: fieldCenter(a, cols.fromCols),
          toY: fieldCenter(a, cols.toCols)
        };
        rel._route = selfLoop(a, rel, ys.fromY, ys.toY);
        return;
      }
      if (!rel._fromAnchor || !rel._toAnchor) return;
      const fromDistance = fanDistances.has(rel._fromEntry) ? fanDistances.get(rel._fromEntry) : STUB;
      const toDistance = fanDistances.has(rel._toEntry) ? fanDistances.get(rel._toEntry) : STUB;
      const fromStub = {
        x: rel._fromAnchor.x + rel._fromAnchor.dir.x * fromDistance,
        y: rel._fromAnchor.y + rel._fromAnchor.dir.y * fromDistance
      };
      const toStub = {
        x: rel._toAnchor.x + rel._toAnchor.dir.x * toDistance,
        y: rel._toAnchor.y + rel._toAnchor.dir.y * toDistance
      };
      rel._fromStub = fromStub;
      rel._toStub = toStub;
      stubs.push(fromStub, toStub);
    });

    // Obstacles (expanded entity rects)
    const obstacles = entities.map(function (e) {
      return {
        left: e.x - OBSTACLE_PAD,
        top: e.y - OBSTACLE_PAD,
        right: e.x + e.w + OBSTACLE_PAD,
        bottom: e.y + e.h + OBSTACLE_PAD
      };
    });

    const grid = buildGrid(obstacles, stubs);

    // Route short, direct connections first: they get the cleanest corridors,
    // longer links bend around them. Reusing a grid point costs extra, which
    // keeps unrelated lines from crossing in the same places.
    const routeOrder = rels.filter(function (rel) {
      return rel._fromAnchor && rel._toAnchor && rel._fromStub;
    }).slice().sort(function (a, b) {
      const da = Math.abs(a._fromStub.x - a._toStub.x) + Math.abs(a._fromStub.y - a._toStub.y);
      const db = Math.abs(b._fromStub.x - b._toStub.x) + Math.abs(b._fromStub.y - b._toStub.y);
      if (da !== db) return da - db;
      return String(a.id).localeCompare(String(b.id));
    });
    const usedPoints = avoidCrossings ? new Uint16Array(grid.nx * grid.ny) : null;

    routeOrder.forEach(function (rel) {
      const fan = fanPaths.get(rel);
      if (fan) {
        // Pre-built nested lane: keep it exactly as designed and reserve its
        // grid points so the A* router does not run other links through it.
        if (usedPoints) {
          fan.points.forEach(function (point) {
            const px = grid.xIndex.get(point.x);
            const py = grid.yIndex.get(point.y);
            if (px != null && py != null) usedPoints[py * grid.nx + px]++;
          });
        }
        rel._route = {
          points: fan.points,
          from: rel._fromAnchor,
          to: rel._toAnchor,
          sides: rel._sides,
          dashed: !!rel.dashed,
          fan: true
        };
        return;
      }
      const startDir = DIR_INDEX[rel._fromAnchor.side];
      const endDir = (DIR_INDEX[rel._toAnchor.side] + 2) % 4;
      const path = findPath(grid, rel._fromStub, rel._toStub, startDir, endDir, {
        used: usedPoints,
        crossCost: CROSS_COST
      });
      let points;
      if (path && path.length) {
        points = [rel._fromAnchor].concat(path, [rel._toAnchor]);
        points = simplify(points);
      } else {
        points = fallbackPath(rel._fromAnchor, rel._fromStub, rel._toStub, rel._toAnchor);
      }
      rel._route = {
        points: points,
        from: rel._fromAnchor,
        to: rel._toAnchor,
        sides: rel._sides,
        dashed: !!rel.dashed
      };
    });

    rels.forEach(function (rel) {
      if (rel._route) return;
      // Missing anchors (unlikely) — straight fallback.
      const a = byId.get(rel.from);
      const b = byId.get(rel.to);
      if (!a || !b) return;
      rel._route = {
        points: [
          { x: a.x + a.w / 2, y: a.y + a.h / 2 },
          { x: b.x + b.w / 2, y: b.y + b.h / 2 }
        ],
        from: null, to: null, sides: null, dashed: !!rel.dashed
      };
    });

    if (!opts || opts.spread !== false) spreadParallelRoutes(model);
  }

  const LANE_GAP = 10;
  const LANE_LIMIT = 60;

  /**
   * Orthogonal routes often share one corridor. Put every segment in that
   * corridor on its own lane, ordered by where the route comes from. The
   * ordering is what keeps a fan of links from crossing itself: lanes follow
   * the source ports instead of the order in which the router happened to
   * finish the lines.
   */
  function spreadParallelRoutes(model) {
    const entries = [];
    model.relations.forEach(function (rel, index) {
      const route = rel._route;
      if (!route || !route.points || route.points.length < 4) return;
      if (route.fan) return;
      const points = route.points;
      const axes = [];
      for (let i = 0; i < points.length - 1; i++) {
        axes.push(Math.abs(points[i].y - points[i + 1].y) < 0.01 ? 'h' : 'v');
      }
      entries.push({ rel: rel, index: index, points: points, axes: axes });
    });

    for (let pass = 0; pass < 2; pass++) {
      const segments = [];
      entries.forEach(function (entry) {
        const points = entry.points;
        const start = points[0];
        for (let i = 0; i <= points.length - 2; i++) {
          const a = points[i];
          const b = points[i + 1];
          const horizontal = Math.abs(a.y - b.y) < 0.01;
          const vertical = Math.abs(a.x - b.x) < 0.01;
          if (!horizontal && !vertical) continue;
          const lo = horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
          const hi = horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
          if (hi - lo < 5) continue;
          const da = Math.abs(a.x - start.x) + Math.abs(a.y - start.y);
          const db = Math.abs(b.x - start.x) + Math.abs(b.y - start.y);
          const origin = da <= db ? a : b;
          segments.push({
            entry: entry,
            index: i,
            horizontal: horizontal,
            coord: horizontal ? a.y : a.x,
            lo: lo,
            hi: hi,
            origin: horizontal ? origin.x : origin.y,
            endpoint: i === 0 || i === points.length - 2
          });
        }
      });

      const buckets = new Map();
      segments.forEach(function (segment) {
        const key = (segment.horizontal ? 'H' : 'V') + ':' + Math.round(segment.coord);
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(segment);
      });

      const deltas = new Map();
      buckets.forEach(function (list) {
        if (list.length < 2) return;
        list.sort(function (p, q) {
          if (p.origin !== q.origin) return p.origin - q.origin;
          return (p.entry.index - q.entry.index) || (p.index - q.index);
        });
        assignLanes(list, deltas, model);
      });

      if (!deltas.size) break;

      deltas.forEach(function (pointDeltas, entry) {
        pointDeltas.forEach(function (delta, index) {
          const point = entry.points[index];
          point.x += delta.dx;
          point.y += delta.dy;
        });
      });
    }

    // Lane offsets can touch the corner between a moved segment and its
    // neighbour. Snap every segment back to its original axis so all lines
    // stay strictly horizontal or vertical (right angles, never slanted).
    entries.forEach(rectifyEntry);
  }

  function rectifyEntry(entry) {
    const points = entry.points;
    const axes = entry.axes;
    if (!points || points.length < 2 || !axes) return;
    const last = points.length - 1;
    for (let i = 1; i < last - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      if (axes[i] === 'h') {
        const y = (a.y + b.y) / 2;
        a.y = y;
        b.y = y;
      } else {
        const x = (a.x + b.x) / 2;
        a.x = x;
        b.x = x;
      }
    }
    if (axes[0] === 'h') points[1].y = points[0].y;
    else points[1].x = points[0].x;
    if (axes[last - 1] === 'h') points[last - 1].y = points[last].y;
    else points[last - 1].x = points[last].x;
  }

  function assignLanes(group, deltas, model) {
    const movable = group.filter(function (segment) { return !segment.endpoint; });
    if (movable.length < 2) return;
    const count = movable.length;
    movable.forEach(function (segment, i) {
      // Reverse the order: routes that leave lower stay on the inner lane,
      // so a monotone fan never crosses itself in the corridor.
      let offset = ((count - 1) / 2 - i) * LANE_GAP;
      offset = U.clamp(offset, -LANE_LIMIT, LANE_LIMIT);
      offset = clampLaneOffset(model, segment, offset);
      if (Math.abs(offset) < 0.4) return;
      const dx = segment.horizontal ? 0 : offset;
      const dy = segment.horizontal ? offset : 0;
      addPointDelta(deltas, segment.entry, segment.index, dx, dy);
      addPointDelta(deltas, segment.entry, segment.index + 1, dx, dy);
    });
  }

  function clampLaneOffset(model, segment, offset) {
    let min = -Infinity;
    let max = Infinity;
    const pad = 6;
    model.entities.forEach(function (entity) {
      if (segment.horizontal) {
        if (entity.x > segment.hi + 4 || entity.x + entity.w < segment.lo - 4) return;
        if (entity.y + entity.h <= segment.coord) min = Math.max(min, entity.y + entity.h + pad);
        if (entity.y >= segment.coord) max = Math.min(max, entity.y - pad);
      } else {
        if (entity.y > segment.hi + 4 || entity.y + entity.h < segment.lo - 4) return;
        if (entity.x + entity.w <= segment.coord) min = Math.max(min, entity.x + entity.w + pad);
        if (entity.x >= segment.coord) max = Math.min(max, entity.x - pad);
      }
    });
    if (min > max) return 0;
    const target = U.clamp(segment.coord + offset, min, max);
    return target - segment.coord;
  }

  function addPointDelta(deltas, entry, index, dx, dy) {
    if (!deltas.has(entry)) deltas.set(entry, new Map());
    const pointDeltas = deltas.get(entry);
    if (!pointDeltas.has(index)) pointDeltas.set(index, { dx: 0, dy: 0 });
    const delta = pointDeltas.get(index);
    delta.dx += dx;
    delta.dy += dy;
  }

  function addEndpoint(groups, rel, which, node, side, other, rowY) {
    const key = node.id + '|' + side;
    if (!groups.has(key)) groups.set(key, []);
    const verticalSide = side === 'left' || side === 'right';
    const entry = {
      rel: rel,
      which: which,
      node: node,
      side: side,
      axis: verticalSide ? (other.y + other.h / 2) : (other.x + other.w / 2),
      rowY: rowY == null ? node.y + node.h / 2 : rowY
    };
    groups.get(key).push(entry);
    if (which === 'from') rel._fromEntry = entry;
    else rel._toEntry = entry;
  }

  function anchorY(entry) {
    const anchor = entry.which === 'from' ? entry.rel._fromAnchor : entry.rel._toAnchor;
    return anchor ? anchor.y : entry.rowY;
  }

  /**
   * How far a fan link may step out before its horizontal stub runs into a
   * neighbouring table.
   */
  function safeFanDistance(node, side, anchor, desired, entities) {
    const dir = side === 'left' ? -1 : 1;
    const border = side === 'left' ? node.x : node.x + node.w;
    const pad = 10;
    let maxAllowed = Infinity;
    entities.forEach(function (entity) {
      if (entity === node) return;
      if (anchor.y <= entity.y + pad || anchor.y >= entity.y + entity.h - pad) return;
      if (side === 'right' && entity.x >= border) {
        maxAllowed = Math.min(maxAllowed, entity.x - pad - border);
      } else if (side === 'left' && entity.x + entity.w <= border) {
        maxAllowed = Math.min(maxAllowed, border - (entity.x + entity.w) - pad);
      }
    });
    let distance = isFinite(maxAllowed) ? Math.min(desired, maxAllowed) : desired;
    if (!isFinite(distance) || distance <= 0) distance = STUB;
    // Also make sure the stub point itself is not inside a table.
    for (let d = Math.max(STUB, distance); d >= STUB; d -= 2) {
      const x = border + dir * d;
      let blocked = false;
      for (let i = 0; i < entities.length; i++) {
        const entity = entities[i];
        if (entity === node) continue;
        if (x > entity.x - 6 && x < entity.x + entity.w + 6 &&
            anchor.y > entity.y - 6 && anchor.y < entity.y + entity.h + 6) {
          blocked = true;
          break;
        }
      }
      if (!blocked) return d;
    }
    return STUB;
  }

  /**
   * Pick which elbow lane every fan link should use. A link crosses another
   * lane when its horizontal stub sits between the other link's source and
   * target rows, so the order of lanes matters. With a handful of links we
   * simply try every order and keep the one with the fewest crossings.
   */
  function fanLaneOrder(list, base, step, limit) {
    const n = list.length;
    const fromY = list.map(function (entry) { return entry.rel._fromAnchor.y; });
    const toY = list.map(function (entry) { return entry.rel._toAnchor.y; });
    function cost(order) {
      let total = 0;
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          if (i === j) continue;
          const lo = Math.min(fromY[j], toY[j]);
          const hi = Math.max(fromY[j], toY[j]);
          if (order[j] > order[i] && fromY[i] > lo + 0.5 && fromY[i] < hi - 0.5) total++;
          if (order[j] < order[i] && toY[i] > lo + 0.5 && toY[i] < hi - 0.5) total++;
        }
      }
      return total;
    }
    let order = null;
    if (n <= 8) {
      let best = Infinity;
      const current = new Array(n);
      const used = new Array(n).fill(false);
      (function search(at) {
        if (at === n) {
          const value = cost(current);
          if (value < best) {
            best = value;
            order = current.slice();
          }
          return;
        }
        for (let i = 0; i < n; i++) {
          if (used[i]) continue;
          used[i] = true;
          current[at] = i;
          search(at + 1);
          used[i] = false;
        }
      })(0);
    }
    if (!order) {
      order = list.map(function (entry, index) { return index; });
    }
    return order.map(function (laneIndex) {
      return Math.max(base, Math.min(limit, base + laneIndex * step));
    });
  }

  function setAnchor(entry, anchor) {
    if (entry.which === 'from') entry.rel._fromAnchor = anchor;
    else entry.rel._toAnchor = anchor;
  }

  /**
   * Attach side anchors to the attribute row. When several links leave the
   * same field, spread their ports vertically so the crow's feet / ticks stay
   * readable instead of collapsing into one black blob.
   */
  function attachFieldAnchors(entries, side, spread) {
    const gap = U.clamp(isFinite(spread) ? spread : 9, 3, 24);
    const groups = new Map();
    entries.forEach(function (entry) {
      const key = Math.round(entry.rowY);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(entry);
    });
    groups.forEach(function (list) {
      // Order the ports by the direction of the far end, so neighbouring
      // links leave in the same order and do not cross right at the border.
      list.sort(function (a, b) {
        if (a.axis !== b.axis) return a.axis - b.axis;
        return String(a.rel.id).localeCompare(String(b.rel.id));
      });
      const total = list.length;
      const node = list[0].node;
      const top = node.y + 6;
      const bottom = node.y + node.h - 6;
      const available = Math.max(0, bottom - top);
      const step = total > 1 ? Math.min(gap, available / (total - 1)) : 0;
      const span = step * (total - 1);
      let center = 0;
      list.forEach(function (entry) { center += entry.rowY; });
      center /= total;
      // Keep the whole symmetric fan inside the table instead of letting the
      // first or last port hit the border and bunch up.
      center = U.clamp(center, top + span / 2, bottom - span / 2);
      list.forEach(function (entry, index) {
        const offset = total > 1 ? (index - (total - 1) / 2) * step : 0;
        const y = Math.min(bottom, Math.max(top, center + offset));
        const x = side === 'left' ? node.x : node.x + node.w;
        setAnchor(entry, { x: x, y: y, side: side, dir: NORMAL[side] });
      });
    });
  }

  function portKey(node, side) {
    return node.id + '|' + side;
  }

  function addUsedPort(used, node, side, y) {
    const key = portKey(node, side);
    if (!used.has(key)) used.set(key, []);
    used.get(key).push(y);
  }

  /** Pick a y inside the attribute row that is at least 4 px away from other ports. */
  function pickFreePortY(node, side, y, used) {
    const key = portKey(node, side);
    const list = used.get(key) || [];
    const offsets = [0, -7, 7, -5, 5, -9, 9, -3, 3];
    const rowTop = y - 9;
    const rowBottom = y + 9;
    for (let i = 0; i < offsets.length; i++) {
      const candidate = U.clamp(y + offsets[i], rowTop, rowBottom);
      const clamped = Math.min(node.y + node.h - 6, Math.max(node.y + 6, candidate));
      if (!list.some(function (value) { return Math.abs(value - clamped) < 4.2; })) {
        return clamped;
      }
    }
    return U.clamp(y, node.y + 6, node.y + node.h - 6);
  }

  function resolveColumns(rel, a, b) {
    const refCols = (rel.refColumns || []).slice();
    const fkCols = (rel.columns || []).slice();
    if (refCols.length || fkCols.length) {
      return {
        fromCols: refCols.length ? refCols : pkColumns(a),
        toCols: fkCols.length ? fkCols : pkColumns(b)
      };
    }
    // Mermaid relations carry no column names: match FK names to the parent.
    if (a === b) {
      return { fromCols: pkColumns(a), toCols: fkFor(a, a, rel.label) };
    }
    const toFk = fkFor(b, a, rel.label);
    if (toFk.length) return { fromCols: pkColumns(a), toCols: toFk };
    const fromFk = fkFor(a, b, rel.label);
    if (fromFk.length) return { fromCols: fromFk, toCols: pkColumns(b) };
    return { fromCols: pkColumns(a), toCols: pkColumns(b) };
  }

  function pkColumns(entity) {
    return entity.attrs.filter(function (attr) { return attr.pk; }).map(function (attr) { return attr.name; });
  }

  function singular(name) {
    if (/ies$/i.test(name)) return name.slice(0, -3) + 'y';
    if (/ses$/i.test(name)) return name.slice(0, -2);
    if (/s$/i.test(name)) return name.slice(0, -1);
    return name;
  }

  function fkFor(entity, parent, label) {
    const fks = entity.attrs.filter(function (attr) { return attr.fk; });
    if (!fks.length) return [];
    const parentId = U.normalizeId(parent.name);
    const needles = [parentId, singular(parentId)];
    if (label) needles.push(U.normalizeId(label));
    const matched = fks.filter(function (attr) {
      const name = U.normalizeId(attr.name);
      return needles.some(function (needle) {
        if (needle.length < 3) return false;
        const stem = name.replace(/_id$/, '');
        return name.indexOf(needle) >= 0 || needle.indexOf(stem) >= 0;
      });
    });
    if (matched.length) return matched.map(function (attr) { return attr.name; });
    if (fks.length === 1) return [fks[0].name];
    return [];
  }

  function fieldCenter(entity, columns) {
    const metrics = ER.metrics || { HEADER_H: 38, ROW_H: 26 };
    if (!columns || !columns.length) return entity.y + entity.h / 2;
    for (let i = 0; i < columns.length; i++) {
      const target = U.normalizeId(columns[i]);
      const index = entity.attrs.findIndex(function (attr) { return U.normalizeId(attr.name) === target; });
      if (index >= 0) {
        const y = entity.y + metrics.HEADER_H + (index + 0.5) * metrics.ROW_H;
        return Math.min(entity.y + entity.h - 6, Math.max(entity.y + 6, y));
      }
    }
    return entity.y + entity.h / 2;
  }

  function chooseSides(a, b) {
    const dx = (b.x + b.w / 2) - (a.x + a.w / 2);
    // Always leave through a vertical edge: only left/right anchors can sit
    // exactly on an attribute row, and the request is field-to-field wiring.
    if (Math.abs(dx) < 12) {
      return { from: 'right', to: 'right' };
    }
    return dx > 0 ? { from: 'right', to: 'left' } : { from: 'left', to: 'right' };
  }

  function segmentHitsEntity(a, b, entity, pad) {
    const p = pad == null ? 3 : pad;
    const minX = Math.min(a.x, b.x);
    const maxX = Math.max(a.x, b.x);
    const minY = Math.min(a.y, b.y);
    const maxY = Math.max(a.y, b.y);
    return maxX > entity.x - p && minX < entity.x + entity.w + p &&
      maxY > entity.y - p && minY < entity.y + entity.h + p;
  }

  /** Does a polyline cut through any table other than its own endpoints? */
  function routeHitsEntities(points, fromId, toId, entities) {
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      for (let k = 0; k < entities.length; k++) {
        const entity = entities[k];
        if (entity.id === fromId || entity.id === toId) continue;
        if (segmentHitsEntity(a, b, entity, 4)) return true;
      }
    }
    return false;
  }

  function selfLoop(node, rel, fromY, toY) {
    const side = 'right';
    let sy = fromY == null ? node.y + node.h * 0.33 : fromY;
    let ey = toY == null ? node.y + node.h * 0.67 : toY;
    if (Math.abs(ey - sy) < 18) {
      sy = Math.max(node.y + 8, Math.min(node.y + node.h - 26, sy - 9));
      ey = sy + 18;
    }
    const out = Math.max(34, Math.min(52, node.w * 0.24));
    const from = { x: node.x + node.w, y: sy, side: side, dir: NORMAL.right };
    const to = { x: node.x + node.w, y: ey, side: side, dir: NORMAL.right };
    return {
      points: [
        { x: from.x, y: sy },
        { x: from.x + out, y: sy },
        { x: from.x + out, y: ey },
        { x: to.x, y: ey }
      ],
      from: from,
      to: to,
      sides: { from: 'right', to: 'right' },
      dashed: !!rel.dashed,
      self: true
    };
  }

  function buildGrid(obstacles, stubs) {
    const EPS = 0.25;
    let xset = new Set();
    let yset = new Set();
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    obstacles.forEach(function (o) {
      xset.add(o.left); xset.add(o.right);
      yset.add(o.top); yset.add(o.bottom);
      minX = Math.min(minX, o.left); maxX = Math.max(maxX, o.right);
      minY = Math.min(minY, o.top); maxY = Math.max(maxY, o.bottom);
    });
    if (!isFinite(minX)) { xset.add(0); xset.add(100); yset.add(0); yset.add(100); minX = 0; minY = 0; maxX = 100; maxY = 100; }
    xset.add(minX - 48); xset.add(maxX + 48);
    yset.add(minY - 48); yset.add(maxY + 48);
    stubs.forEach(function (s) { xset.add(s.x); yset.add(s.y); });

    function addMidpoints(set) {
      const arr = Array.from(set).sort(function (a, b) { return a - b; });
      for (let i = 0; i < arr.length - 1; i++) {
        if (arr[i + 1] - arr[i] > 86) set.add((arr[i] + arr[i + 1]) / 2);
      }
      return set;
    }
    addMidpoints(xset);
    addMidpoints(yset);

    const xs = Array.from(xset).sort(function (a, b) { return a - b; });
    const ys = Array.from(yset).sort(function (a, b) { return a - b; });
    const nx = xs.length;
    const ny = ys.length;
    const xIndex = new Map(xs.map(function (v, i) { return [v, i]; }));
    const yIndex = new Map(ys.map(function (v, i) { return [v, i]; }));

    function inside(x, y, o) {
      return x > o.left + EPS && x < o.right - EPS && y > o.top + EPS && y < o.bottom - EPS;
    }

    const blockedPoint = new Uint8Array(nx * ny);
    for (let yi = 0; yi < ny; yi++) {
      for (let xi = 0; xi < nx; xi++) {
        const x = xs[xi], y = ys[yi];
        for (let k = 0; k < obstacles.length; k++) {
          if (inside(x, y, obstacles[k])) { blockedPoint[yi * nx + xi] = 1; break; }
        }
      }
    }

    const hBlocked = new Uint8Array(Math.max(0, nx - 1) * ny);
    for (let yi = 0; yi < ny; yi++) {
      const y = ys[yi];
      for (let xi = 0; xi < nx - 1; xi++) {
        const x1 = xs[xi], x2 = xs[xi + 1];
        let blocked = 0;
        for (let k = 0; k < obstacles.length; k++) {
          const o = obstacles[k];
          if (y > o.top + EPS && y < o.bottom - EPS && Math.max(x1, o.left) < Math.min(x2, o.right) - EPS) {
            blocked = 1; break;
          }
        }
        hBlocked[yi * (nx - 1) + xi] = blocked;
      }
    }

    const vBlocked = new Uint8Array(nx * Math.max(0, ny - 1));
    for (let xi = 0; xi < nx; xi++) {
      const x = xs[xi];
      for (let yi = 0; yi < ny - 1; yi++) {
        const y1 = ys[yi], y2 = ys[yi + 1];
        let blocked = 0;
        for (let k = 0; k < obstacles.length; k++) {
          const o = obstacles[k];
          if (x > o.left + EPS && x < o.right - EPS && Math.max(y1, o.top) < Math.min(y2, o.bottom) - EPS) {
            blocked = 1; break;
          }
        }
        vBlocked[xi * (ny - 1) + yi] = blocked;
      }
    }

    return {
      xs: xs, ys: ys, nx: nx, ny: ny,
      xIndex: xIndex, yIndex: yIndex,
      blockedPoint: blockedPoint,
      hBlocked: hBlocked,
      vBlocked: vBlocked
    };
  }

  function findPath(grid, start, end, startDir, endDir, routeOpts) {
    routeOpts = routeOpts || {};
    const used = routeOpts.used || null;
    const crossCost = routeOpts.crossCost || 0;
    const sx = grid.xIndex.get(start.x);
    const sy = grid.yIndex.get(start.y);
    const ex = grid.xIndex.get(end.x);
    const ey = grid.yIndex.get(end.y);
    if (sx == null || sy == null || ex == null || ey == null) return null;
    const nx = grid.nx, ny = grid.ny;
    const startPoint = sy * nx + sx;
    const endPoint = ey * nx + ex;
    if (grid.blockedPoint[startPoint] || grid.blockedPoint[endPoint]) return null;
    const states = nx * ny * 4;
    const dist = new Float64Array(states);
    dist.fill(Infinity);
    const prev = new Int32Array(states);
    prev.fill(-1);
    const heap = new MinHeap();
    const startState = startPoint * 4 + startDir;
    dist[startState] = 0;
    heap.push(0, startState);
    const endX = grid.xs[ex], endY = grid.ys[ey];

    while (heap.size) {
      const top = heap.pop();
      const state = top.state;
      if (top.cost > dist[state] + 1e-9) continue;
      const point = state >> 2;
      const dir = state & 3;
      if (point === endPoint && dir === endDir) {
        const path = reconstruct(prev, state, grid);
        if (used) {
          path.forEach(function (p) {
            const px = grid.xIndex.get(p.x);
            const py = grid.yIndex.get(p.y);
            if (px != null && py != null) used[py * nx + px]++;
          });
        }
        return path;
      }
      const xi = point % nx;
      const yi = (point / nx) | 0;
      for (let nd = 0; nd < 4; nd++) {
        const nx2 = xi + DIRS[nd].dx;
        const ny2 = yi + DIRS[nd].dy;
        if (nx2 < 0 || nx2 >= nx || ny2 < 0 || ny2 >= ny) continue;
        if (DIRS[nd].dx === 1) {
          if (grid.hBlocked[yi * (nx - 1) + xi]) continue;
        } else if (DIRS[nd].dx === -1) {
          if (grid.hBlocked[yi * (nx - 1) + (xi - 1)]) continue;
        } else if (DIRS[nd].dy === 1) {
          if (grid.vBlocked[xi * (ny - 1) + yi]) continue;
        } else {
          if (grid.vBlocked[xi * (ny - 1) + (yi - 1)]) continue;
        }
        const nPoint = ny2 * nx + nx2;
        if (grid.blockedPoint[nPoint]) continue;
        const x2 = grid.xs[nx2], y2 = grid.ys[ny2];
        const seg = Math.abs(x2 - grid.xs[xi]) + Math.abs(y2 - grid.ys[yi]);
        const bend = nd === dir ? 0 : BEND_COST;
        const reuse = used ? used[nPoint] * crossCost : 0;
        const nState = nPoint * 4 + nd;
        const ndist = dist[state] + seg + bend + reuse;
        if (ndist < dist[nState] - 1e-9) {
          dist[nState] = ndist;
          prev[nState] = state;
          const h = Math.abs(x2 - endX) + Math.abs(y2 - endY);
          heap.push(ndist + h, nState);
        }
      }
    }
    return null;
  }

  function reconstruct(prev, state, grid) {
    const points = [];
    let cur = state;
    while (cur >= 0) {
      const point = cur >> 2;
      const xi = point % grid.nx;
      const yi = (point / grid.nx) | 0;
      points.push({ x: grid.xs[xi], y: grid.ys[yi] });
      cur = prev[cur];
    }
    points.reverse();
    return points;
  }

  function simplify(points) {
    const out = [];
    points.forEach(function (p) {
      const last = out[out.length - 1];
      if (last && Math.abs(last.x - p.x) < 0.01 && Math.abs(last.y - p.y) < 0.01) return;
      out.push(p);
    });
    if (out.length < 3) return out;
    const simplified = [out[0]];
    for (let i = 1; i < out.length - 1; i++) {
      const a = simplified[simplified.length - 1];
      const b = out[i];
      const c = out[i + 1];
      const abx = Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) >= 0.01;
      const bcy = Math.abs(b.x - c.x) < 0.01 && Math.abs(b.y - c.y) >= 0.01;
      const abh = Math.abs(a.y - b.y) < 0.01 && Math.abs(a.x - b.x) >= 0.01;
      const bch = Math.abs(b.y - c.y) < 0.01 && Math.abs(b.x - c.x) >= 0.01;
      if ((abx && bcy) || (abh && bch)) continue;
      simplified.push(b);
    }
    simplified.push(out[out.length - 1]);
    return simplified;
  }

  function fallbackPath(from, fromStub, toStub, to) {
    const points = [from, fromStub];
    const horizontal = Math.abs(toStub.x - fromStub.x) >= Math.abs(toStub.y - fromStub.y);
    if (horizontal) {
      const midX = (fromStub.x + toStub.x) / 2;
      points.push({ x: midX, y: fromStub.y }, { x: midX, y: toStub.y });
    } else {
      const midY = (fromStub.y + toStub.y) / 2;
      points.push({ x: fromStub.x, y: midY }, { x: toStub.x, y: midY });
    }
    points.push(toStub, to);
    return simplify(points);
  }

  /* ============================ Min-heap ============================ */

  function MinHeap() {
    this.costs = [];
    this.states = [];
    this.size = 0;
  }
  MinHeap.prototype.push = function (cost, state) {
    let i = this.size++;
    this.costs[i] = cost;
    this.states[i] = state;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.costs[parent] <= this.costs[i]) break;
      this.swap(i, parent);
      i = parent;
    }
  };
  MinHeap.prototype.pop = function () {
    const cost = this.costs[0];
    const state = this.states[0];
    const last = --this.size;
    if (last > 0) {
      this.costs[0] = this.costs[last];
      this.states[0] = this.states[last];
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let smallest = i;
        if (l < this.size && this.costs[l] < this.costs[smallest]) smallest = l;
        if (r < this.size && this.costs[r] < this.costs[smallest]) smallest = r;
        if (smallest === i) break;
        this.swap(i, smallest);
        i = smallest;
      }
    }
    this.costs.length = this.size;
    this.states.length = this.size;
    return { cost: cost, state: state };
  };
  MinHeap.prototype.swap = function (a, b) {
    const c = this.costs[a]; this.costs[a] = this.costs[b]; this.costs[b] = c;
    const s = this.states[a]; this.states[a] = this.states[b]; this.states[b] = s;
  };

  /* ===================== quality + table arrangement ===================== */

  /** Route metrics used to compare candidate table arrangements. */
  function routeQuality(model) {
    const segments = [];
    let length = 0;
    let bends = 0;
    model.relations.forEach(function (rel) {
      const points = rel._route && rel._route.points;
      if (!points) return;
      let lastAxis = '';
      for (let i = 0; i < points.length - 1; i++) {
        const a = points[i];
        const b = points[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        if (Math.abs(dx) < 0.2 && Math.abs(dy) < 0.2) continue;
        length += Math.abs(dx) + Math.abs(dy);
        const horizontal = Math.abs(dy) < 0.2;
        const vertical = Math.abs(dx) < 0.2;
        if (!horizontal && !vertical) continue;
        const axis = horizontal ? 'h' : 'v';
        if (lastAxis && axis !== lastAxis) bends++;
        lastAxis = axis;
        segments.push({ rel: rel, a: a, b: b, h: horizontal });
      }
    });

    let cross = 0;
    for (let i = 0; i < segments.length; i++) {
      for (let j = i + 1; j < segments.length; j++) {
        const A = segments[i];
        const B = segments[j];
        if (A.rel === B.rel || A.h === B.h) continue;
        const H = A.h ? A : B;
        const V = A.h ? B : A;
        const y = H.a.y;
        const x1 = Math.min(H.a.x, H.b.x);
        const x2 = Math.max(H.a.x, H.b.x);
        const x = V.a.x;
        const y1 = Math.min(V.a.y, V.b.y);
        const y2 = Math.max(V.a.y, V.b.y);
        if (x > x1 + 0.6 && x < x2 - 0.6 && y > y1 + 0.6 && y < y2 - 0.6) cross++;
      }
    }

    let through = 0;
    segments.forEach(function (seg) {
      for (let k = 0; k < model.entities.length; k++) {
        const entity = model.entities[k];
        if (entity.id === seg.rel.from || entity.id === seg.rel.to) continue;
        if (segmentHitsEntity(seg.a, seg.b, entity, -0.5)) { through++; break; }
      }
    });

    return {
      cross: cross,
      through: through,
      length: Math.round(length),
      bends: bends,
      score: through * 2000 + cross * 200 + length * 0.35 + bends * 12
    };
  }

  function collectArrangeLayers(model) {
    const entities = model.entities;
    const byId = new Map(entities.map(function (e) { return [e.id, e]; }));
    const adj = new Map(entities.map(function (e) { return [e.id, []]; }));
    model.relations.forEach(function (rel) {
      if (rel.from === rel.to) return;
      if (!byId.has(rel.from) || !byId.has(rel.to)) return;
      adj.get(rel.from).push(rel.to);
      adj.get(rel.to).push(rel.from);
    });
    const comp = new Map();
    let compIndex = 0;
    entities.forEach(function (entity) {
      if (comp.has(entity.id)) return;
      const stack = [entity.id];
      comp.set(entity.id, compIndex);
      while (stack.length) {
        const id = stack.pop();
        (adj.get(id) || []).forEach(function (next) {
          if (!comp.has(next)) { comp.set(next, compIndex); stack.push(next); }
        });
      }
      compIndex++;
    });

    const groups = new Map();
    entities.forEach(function (entity) {
      const key = comp.get(entity.id);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(entity);
    });

    const layers = [];
    groups.forEach(function (list) {
      // Tables of one column may differ in width, so their centred x values
      // differ by a few pixels. Cluster by x with a tolerance well below the
      // 150 px gap between neighbouring columns, then stack each cluster.
      const byX = list.slice().sort(function (a, b) { return a.x - b.x; });
      const clusters = [];
      let cluster = null;
      byX.forEach(function (entity) {
        if (!cluster || entity.x - cluster.baseX > 120) {
          cluster = { entities: [entity], baseX: entity.x };
          clusters.push(cluster);
        } else {
          cluster.entities.push(entity);
        }
      });
      clusters.forEach(function (group) {
        const column = group.entities.slice().sort(function (a, b) { return a.y - b.y; });
        const maxW = Math.max.apply(null, column.map(function (e) { return e.w; }));
        layers.push({
          ids: column.map(function (e) { return e.id; }),
          top: column[0].y,
          centerX: group.baseX + maxW / 2
        });
      });
    });
    return { layers: layers, adj: adj, byId: byId };
  }

  function applyLayerOrder(layer, order, byId) {
    let y = layer.top;
    order.forEach(function (id) {
      const entity = byId.get(id);
      entity.x = layer.centerX - entity.w / 2;
      entity.y = y;
      y += entity.h + STACK_GAP_Y;
    });
  }

  function layerCandidates(layer, info) {
    const ids = layer.ids;
    const n = ids.length;
    const byId = info.byId;
    const adj = info.adj;
    const seen = new Set();
    const list = [];
    function add(order) {
      const key = order.join('\u0000');
      if (seen.has(key)) return;
      seen.add(key);
      list.push(order.slice());
    }
    const degree = new Map();
    const incoming = new Map();
    ids.forEach(function (id) { degree.set(id, 0); incoming.set(id, 0); });
    info.modelRelations.forEach(function (rel) {
      if (!degree.has(rel.from) || !degree.has(rel.to)) return;
      degree.set(rel.from, degree.get(rel.from) + 1);
      degree.set(rel.to, degree.get(rel.to) + 1);
      incoming.set(rel.to, incoming.get(rel.to) + 1);
    });
    const neighborCenter = new Map();
    ids.forEach(function (id) {
      let sum = 0;
      let count = 0;
      (adj.get(id) || []).forEach(function (other) {
        const entity = byId.get(other);
        if (!entity) return;
        sum += entity.y + entity.h / 2;
        count++;
      });
      neighborCenter.set(id, count ? sum / count : byId.get(id).y + byId.get(id).h / 2);
    });

    add(ids);
    add(ids.slice().reverse());
    add(ids.slice().sort(function (a, b) {
      return byId.get(a).name.localeCompare(byId.get(b).name, 'ru');
    }));
    add(ids.slice().sort(function (a, b) {
      const da = degree.get(a);
      const db = degree.get(b);
      if (db !== da) return db - da;
      return byId.get(a).name.localeCompare(byId.get(b).name, 'ru');
    }));
    add(ids.slice().sort(function (a, b) {
      return incoming.get(b) - incoming.get(a) ||
        byId.get(a).name.localeCompare(byId.get(b).name, 'ru');
    }));
    add(ids.slice().sort(function (a, b) {
      return neighborCenter.get(a) - neighborCenter.get(b);
    }));

    if (n <= 5) {
      const current = new Array(n);
      const used = new Array(n).fill(false);
      (function search(at) {
        if (at === n) { add(current); return; }
        for (let i = 0; i < n; i++) {
          if (used[i]) continue;
          used[i] = true;
          current[at] = ids[i];
          search(at + 1);
          used[i] = false;
        }
      })(0);
    } else {
      let seed = 0x9e3779b9;
      function random() {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      }
      for (let k = 0; k < 40; k++) {
        const order = ids.slice();
        for (let i = order.length - 1; i > 0; i--) {
          const j = Math.floor(random() * (i + 1));
          const tmp = order[i];
          order[i] = order[j];
          order[j] = tmp;
        }
        add(order);
      }
    }
    return list;
  }

  /**
   * Try different vertical orders of the tables inside each layout column and
   * keep the one with the fewest crossings and the least total line length.
   * This is the engine behind the "переставить таблицы" toolbar button.
   */
  function arrangeModel(model, opts) {
    opts = opts || {};
    if (!model || !model.entities || model.entities.length < 2) return null;
    const entities = model.entities;
    const info = collectArrangeLayers(model);
    info.modelRelations = model.relations;

    const snapshot = entities.map(function (e) { return [e.x, e.y]; });
    function positions() {
      return entities.map(function (e) { return [e.x, e.y]; });
    }
    function restore(pos) {
      if (!pos) return;
      entities.forEach(function (entity, index) {
        entity.x = pos[index][0];
        entity.y = pos[index][1];
      });
    }

    let budget = isFinite(opts.budget) ? opts.budget : 420;
    let bestScore = Infinity;
    let bestPos = null;
    let evaluate = function () {
      routeModel(model, opts);
      return routeQuality(model);
    };

    let quality = evaluate();
    bestScore = quality.score;
    bestPos = positions();

    for (let pass = 0; pass < 2 && budget > 0; pass++) {
      let improved = false;
      info.layers.forEach(function (layer) {
        if (layer.ids.length < 2 || budget <= 0) return;
        const before = positions();
        const candidates = layerCandidates(layer, info);
        let localScore = Infinity;
        let localPos = null;
        for (let i = 0; i < candidates.length && budget > 0; i++) {
          budget--;
          applyLayerOrder(layer, candidates[i], info.byId);
          const q = evaluate();
          if (q.score < localScore) {
            localScore = q.score;
            localPos = positions();
          }
        }
        restore(localPos || before);
        const q = evaluate();
        if (q.score < bestScore) {
          bestScore = q.score;
          bestPos = positions();
          improved = true;
        }
      });
      if (!improved) break;
    }

    restore(bestPos || snapshot);
    return evaluate();
  }

  ER.layoutModel = layoutModel;
  ER.routeModel = routeModel;
  ER.routeQuality = routeQuality;
  ER.arrangeModel = arrangeModel;
  ER.routeHitsEntities = routeHitsEntities;
  ER.routeConstants = { LAYER_GAP_X: LAYER_GAP_X, STACK_GAP_Y: STACK_GAP_Y, STUB: STUB };
})(typeof window !== 'undefined' ? window : globalThis);
