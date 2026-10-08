'use strict';

const MAX_PRECISION = 100;
const MAX_WIDTH = 100000;
const PLACEHOLDER = /%(?:([1-9]\d*)\$|\(([^)]+)\))?(\+)?(0|'[^$])?(-)?(\d+)?(?:\.(\d+))?([%bcdeEfgGijosrtTuvxX])/g;

function typeOf(value) {
  return Object.prototype.toString.call(value).slice(8, -1).toLowerCase();
}

function namedValue(object, path) {
  const keys = [];
  String(path).replace(/(?:^|\.)([a-z_$][\w$]*)|\[(\d+)\]/gi, (match, name, index) => {
    keys.push(name ?? index);
    return match;
  });
  let value = object;
  for (const key of keys) {
    if (value == null || !Object.prototype.hasOwnProperty.call(Object(value), key)) {
      throw new Error(`[sprintf] property '${key}' does not exist`);
    }
    value = value[key];
  }
  return value;
}

function formatValue(type, value, precision, width) {
  if (typeof value === 'function') value = value();
  const digits = precision == null ? undefined : Number(precision);
  if (digits != null && (!Number.isInteger(digits) || digits < 0 || digits > MAX_PRECISION)) {
    throw new RangeError(`[sprintf] precision must be between 0 and ${MAX_PRECISION}`);
  }

  switch (type) {
    case 'b': return Number(value).toString(2);
    case 'c': return String.fromCharCode(Number(value));
    case 'd':
    case 'i': return String(Number.parseInt(value, 10));
    case 'e':
    case 'E': {
      const result = digits == null ? Number(value).toExponential() : Number(value).toExponential(digits);
      return type === 'E' ? result.toUpperCase() : result;
    }
    case 'f': return String(digits == null ? Number.parseFloat(value) : Number.parseFloat(value).toFixed(digits));
    case 'g':
    case 'G': {
      const result = String(digits == null ? Number.parseFloat(value) : Number.parseFloat(value).toPrecision(digits));
      return type === 'G' ? result.toUpperCase() : result;
    }
    case 'j': return JSON.stringify(value, null, width ? Number(width) : 0);
    case 'o': return Number(value).toString(8);
    case 'r': return typeof value === 'string' ? JSON.stringify(value) : String(value);
    case 's': {
      const result = String(value);
      return digits == null ? result : result.slice(0, digits);
    }
    case 't': return String(Boolean(value));
    case 'T': return typeOf(value);
    case 'u': return String(Number(value) >>> 0);
    case 'v': return String(value?.valueOf?.() ?? value);
    case 'x': return Number(value).toString(16);
    case 'X': return Number(value).toString(16).toUpperCase();
    default: throw new SyntaxError(`[sprintf] unsupported placeholder %${type}`);
  }
}

function sprintf(format, ...args) {
  if (typeof format !== 'string') throw new TypeError('[sprintf] format must be a string');
  let cursor = 0;
  let usedNamed = false;
  let usedPositional = false;
  let lastIndex = 0;
  let output = '';

  for (const match of format.matchAll(PLACEHOLDER)) {
    const literal = format.slice(lastIndex, match.index);
    if (literal.includes('%')) throw new SyntaxError('[sprintf] unexpected placeholder');
    output += literal;
    lastIndex = match.index + match[0].length;
    if (match[8] === '%') {
      output += '%';
      continue;
    }

    const [, explicit, named, plus, padding, left, width, precision, type] = match;
    usedNamed ||= Boolean(named);
    usedPositional ||= !named;
    if (usedNamed && usedPositional) throw new Error('[sprintf] mixing positional and named placeholders is not supported');

    const widthNumber = width == null ? 0 : Number(width);
    if (!Number.isInteger(widthNumber) || widthNumber < 0 || widthNumber > MAX_WIDTH) {
      throw new RangeError(`[sprintf] width must be between 0 and ${MAX_WIDTH}`);
    }

    const argument = named ? namedValue(args[0], named) : args[explicit ? Number(explicit) - 1 : cursor++];
    const numeric = /[b-dEefgGioxXu]/.test(type);
    const number = numeric ? Number(argument) : 0;
    const negative = numeric && number < 0;
    let rendered = formatValue(type, argument, precision, width);
    let sign = '';
    if (numeric && (negative || plus)) {
      sign = negative ? '-' : '+';
      rendered = rendered.replace(/^[+-]/, '');
    }
    const padCharacter = padding ? (padding === '0' ? '0' : padding.slice(1)) : ' ';
    const pad = padCharacter.repeat(Math.max(0, widthNumber - sign.length - rendered.length));
    output += left ? sign + rendered + pad : (padCharacter === '0' ? sign + pad + rendered : pad + sign + rendered);
  }

  const tail = format.slice(lastIndex);
  if (tail.includes('%')) throw new SyntaxError('[sprintf] unexpected placeholder');
  output += tail;
  return output;
}

function vsprintf(format, values) {
  return sprintf(format, ...(values ?? []));
}

module.exports = { sprintf, vsprintf };
