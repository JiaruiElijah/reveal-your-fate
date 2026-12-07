(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.TarotReadingCore = factory(root);
}(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var VARIANTS = Object.freeze(['A', 'B', 'C']);
  var CARD_COUNT = 22;
  var DRAW_COUNT = 3;
  var SCHEMA_VERSION = 1;
  var MAX_SNAPSHOT_LENGTH = 512000;
  var sequence = 0;
  var own = function (value, key) { return Object.prototype.hasOwnProperty.call(value, key); };
  var record = function (value) { return value !== null && typeof value === 'object' && !Array.isArray(value); };
  var textValue = function (value, max) { return typeof value === 'string' && value.length > 0 && value.length <= max; };

  function randomInt(maxExclusive) {
    if (!Number.isInteger(maxExclusive) || maxExclusive < 1 || maxExclusive > 4294967296) {
      throw new RangeError('maxExclusive must be an integer from 1 through 2^32.');
    }
    if (root.crypto && typeof root.crypto.getRandomValues === 'function') {
      var value = new Uint32Array(1);
      var limit = 4294967296 - (4294967296 % maxExclusive);
      do { root.crypto.getRandomValues(value); } while (value[0] >= limit);
      return value[0] % maxExclusive;
    }
    return Math.floor(Math.random() * maxExclusive);
  }

  function normalizeDeck(deck) {
    if (!Array.isArray(deck) || deck.length !== CARD_COUNT) {
      throw new TypeError('The deck must contain exactly 22 Major Arcana cards.');
    }
    var ids = new Set();
    var numbers = new Set();
    return Array.from(deck, function (card) {
      if (!record(card) || !textValue(card.id, 80) || !/^[A-Za-z0-9_-]+$/.test(card.id) ||
          !Number.isInteger(card.number) || card.number < 0 || card.number >= CARD_COUNT ||
          !textValue(card.name, 200) || !textValue(card.group, 80) ||
          (own(card, 'zhName') && !textValue(card.zhName, 80))) {
        throw new TypeError('Each deck card needs a valid id, number, name and group.');
      }
      if (ids.has(card.id) || numbers.has(card.number)) throw new TypeError('Deck ids and numbers must be unique.');
      ids.add(card.id);
      numbers.add(card.number);
      var result = { id: card.id, number: card.number, name: card.name, group: card.group };
      if (own(card, 'zhName')) result.zhName = card.zhName;
      return result;
    });
  }

  function shuffleDeck(deck) {
    var cards = normalizeDeck(deck);
    for (var index = cards.length - 1; index > 0; index -= 1) {
      var other = randomInt(index + 1);
      var card = cards[index];
      cards[index] = cards[other];
      cards[other] = card;
    }
    return cards;
  }

  function cloneSnapshot(value) {
    if (value === undefined) return null;
    var seen = new Set();
    var nodes = 0;
    function visit(item, depth) {
      nodes += 1;
      if (depth > 12 || nodes > 50000) throw new TypeError('The drawing snapshot is too large or too deeply nested.');
      if (item === null || typeof item === 'string' || typeof item === 'boolean') return item;
      if (typeof item === 'number' && Number.isFinite(item)) return item;
      if (typeof item !== 'object' || !item) throw new TypeError('The drawing snapshot must contain JSON values only.');
      if (seen.has(item)) throw new TypeError('The drawing snapshot cannot contain cycles.');
      seen.add(item);
      var result;
      if (Array.isArray(item)) {
        result = item.map(function (entry) { return visit(entry, depth + 1); });
      } else {
        var prototype = Object.getPrototypeOf(item);
        // A plain object from another window/VM has a different Object.prototype.
        if (prototype !== null && Object.getPrototypeOf(prototype) !== null) throw new TypeError('The drawing snapshot must use plain objects.');
        result = {};
        Object.keys(item).forEach(function (key) {
          if (key === '__proto__' || key === 'constructor' || key === 'prototype') throw new TypeError('Unsupported drawing snapshot key.');
          result[key] = visit(item[key], depth + 1);
        });
      }
      seen.delete(item);
      return result;
    }
    var copy = visit(value, 0);
    if (JSON.stringify(copy).length > MAX_SNAPSHOT_LENGTH) throw new TypeError('The drawing snapshot is too large.');
    return copy;
  }

  function createReading(deck, options) {
    options = options || {};
    var remaining = normalizeDeck(deck);
    var choose = options.randomInt === undefined ? randomInt : options.randomInt;
    if (typeof choose !== 'function') throw new TypeError('randomInt must be a function.');
    function pick(max) {
      var value = choose(max);
      if (!Number.isInteger(value) || value < 0 || value >= max) throw new RangeError('randomInt returned a value outside its requested range.');
      return value;
    }
    // Use the order the player selected from the shuffled deck, or draw distinct cards.
    var selected = [];
    if (options.selectedIds === undefined) {
      for (var i = 0; i < DRAW_COUNT; i += 1) selected.push(remaining.splice(pick(remaining.length), 1)[0]);
    } else {
      var ids = options.selectedIds;
      if (!Array.isArray(ids) || ids.length !== DRAW_COUNT || new Set(ids).size !== DRAW_COUNT) {
        throw new TypeError('Select exactly three distinct card ids.');
      }
      var byId = new Map(remaining.map(function (card) { return [card.id, card]; }));
      selected = Array.from(ids, function (id) {
        var card = byId.get(id);
        if (!card) throw new TypeError('Selected card ids must belong to the deck.');
        return card;
      });
    }
    var cards = selected.map(function (card) {
      var result = {
        cardId: card.id,
        number: card.number,
        name: card.name,
        group: card.group,
        variant: VARIANTS[pick(VARIANTS.length)],
        revealed: false
      };
      if (own(card, 'zhName')) result.zhName = card.zhName;
      return result;
    });
    // Draw orientations after assigning all layouts so the layout sequence stays stable.
    cards.forEach(function (card) { card.reversed = pick(2) === 1; });
    var time = options.now === undefined ? Date.now() : (typeof options.now === 'function' ? options.now() : options.now);
    if (typeof time !== 'number' || !Number.isFinite(time)) throw new TypeError('now must provide a finite timestamp.');
    var date = new Date(time);
    if (!Number.isFinite(date.getTime())) throw new RangeError('The timestamp is outside the supported date range.');
    sequence += 1;
    return {
      version: SCHEMA_VERSION,
      id: 'reading-' + (date.getTime() < 0 ? 'n' : '') + Math.abs(date.getTime()).toString(36) + '-' + sequence.toString(36),
      createdAt: date.toISOString(),
      drawingSnapshot: cloneSnapshot(options.drawingSnapshot),
      cards: cards
    };
  }

  function validCardState(card) {
    // Readings saved before orientations were added are upright by default.
    return record(card) && typeof card.revealed === 'boolean' &&
      (!own(card, 'reversed') || typeof card.reversed === 'boolean');
  }

  function assertCardStates(reading) {
    if (!record(reading) || !Array.isArray(reading.cards) || reading.cards.length !== DRAW_COUNT ||
        !reading.cards.every(validCardState)) {
      throw new TypeError('A reading must contain three card states.');
    }
  }

  function revealCard(reading, index) {
    assertCardStates(reading);
    if (!Number.isInteger(index) || index < 0 || index >= DRAW_COUNT) throw new RangeError('Card index must be 0, 1 or 2.');
    if (reading.cards[index].revealed) return reading;
    return Object.assign({}, reading, {
      cards: reading.cards.map(function (card, cardIndex) {
        return Object.assign({}, card, { revealed: cardIndex === index || card.revealed });
      })
    });
  }

  function revealedCount(reading) {
    if (reading === null || reading === undefined) return 0;
    assertCardStates(reading);
    return reading.cards.reduce(function (count, card) { return count + (card.revealed ? 1 : 0); }, 0);
  }

  function exactKeys(value, required, optional) {
    var allowed = required.concat(optional || []);
    return required.every(function (key) { return own(value, key); }) &&
      Object.keys(value).every(function (key) { return allowed.indexOf(key) !== -1; });
  }

  function validateReading(reading, deck) {
    try {
      var catalog = new Map(normalizeDeck(deck).map(function (card) { return [card.id, card]; }));
      if (!record(reading) || !exactKeys(reading, ['version', 'id', 'createdAt', 'drawingSnapshot', 'cards']) ||
          reading.version !== SCHEMA_VERSION || !textValue(reading.id, 120) || !/^reading-[a-z0-9]+-[a-z0-9]+$/.test(reading.id) ||
          typeof reading.createdAt !== 'string' || new Date(reading.createdAt).toISOString() !== reading.createdAt ||
          !Array.isArray(reading.cards) || reading.cards.length !== DRAW_COUNT) return false;
      cloneSnapshot(reading.drawingSnapshot);
      var drawnIds = new Set();
      return reading.cards.every(function (card) {
        if (!validCardState(card) ||
            !exactKeys(card, ['cardId', 'number', 'name', 'group', 'variant', 'revealed'], ['zhName', 'reversed'])) return false;
        var original = catalog.get(card.cardId);
        if (!original || drawnIds.has(card.cardId) || card.number !== original.number || card.name !== original.name || card.group !== original.group ||
            VARIANTS.indexOf(card.variant) === -1 ||
            own(card, 'zhName') !== own(original, 'zhName') || card.zhName !== original.zhName) return false;
        drawnIds.add(card.cardId);
        return true;
      });
    } catch (error) {
      return false;
    }
  }

  return Object.freeze({
    VARIANTS: VARIANTS,
    shuffleDeck: shuffleDeck,
    createReading: createReading,
    revealCard: revealCard,
    revealedCount: revealedCount,
    validateReading: validateReading,
    randomInt: randomInt
  });
}));
