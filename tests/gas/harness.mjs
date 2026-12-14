/**
 * Offline Node.js VM harness for Google Apps Script (`src/*.gs`).
 *
 * Mirrors GAS V8 flat global scope across all 13 `src/*.gs` files without
 * modifying any application file or calling any live Google / network service.
 *
 * Seams (per ADR-0003):
 *   - Seam A: Pure logic (via `runAllTests()` and direct calls)
 *   - Seam B: Thin crypto/utility (`Utilities` backed by `node:crypto`)
 *   - Seam C: AuthZ, Session, Tambon scoping & PDPA (`CacheService`,
 *             `SpreadsheetApp`, `ContentService`, `PropertiesService`, `HtmlService`)
 *   - Seam D: Excluded live services (`UrlFetchApp`, `DriveApp`, `ScriptApp`)
 *             injected as fail-fast throwing stubs.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '..', '..');
export const GAS_SRC_DIR = path.join(REPO_ROOT, 'src');

/**
 * Load order ensures `Utils.gs` (`deepFreeze`) is declared before `Config.gs`
 * executes its top-level `CONFIG` / `MODULE_REGISTRY` initializers.
 * In GAS V8, function declarations hoist across all script files.
 */
export const GAS_SOURCE_FILES = Object.freeze([
  'Utils.gs',
  'Config.gs',
  'Auth.gs',
  'UserAuth.gs',
  'Sheet.gs',
  'Retry.gs',
  'SyncApi.gs',
  'ClientApi.gs',
  'Entry.gs',
  'Excel.gs',
  'Fetch.gs',
  'Setup.gs',
  'Tests.gs',
]);

class FakeRange {
  constructor(sheet, startRow, startCol, numRows, numCols) {
    this._sheet = sheet;
    this._startRow = startRow;
    this._startCol = startCol;
    this._numRows = numRows;
    this._numCols = numCols;
  }

  getValues() {
    const out = [];
    for (let r = 0; r < this._numRows; r++) {
      const rowData = this._sheet._rows[this._startRow - 1 + r] || [];
      const slice = [];
      for (let c = 0; c < this._numCols; c++) {
        const v = rowData[this._startCol - 1 + c];
        slice.push(v === undefined ? '' : v);
      }
      out.push(slice);
    }
    return out;
  }

  getDisplayValues() {
    return this.getValues().map((row) =>
      row.map((cell) => {
        if (cell === null || cell === undefined) return '';
        if (typeof cell === 'boolean') return cell ? 'TRUE' : 'FALSE';
        return String(cell);
      }),
    );
  }

  setValues(values) {
    for (let r = 0; r < values.length; r++) {
      const rowIdx = this._startRow - 1 + r;
      while (this._sheet._rows.length <= rowIdx) {
        this._sheet._rows.push([]);
      }
      for (let c = 0; c < values[r].length; c++) {
        const colIdx = this._startCol - 1 + c;
        this._sheet._rows[rowIdx][colIdx] = values[r][c];
      }
    }
    return this;
  }

  setValue(value) {
    return this.setValues([[value]]);
  }

  setFontWeight() {
    return this;
  }

  setBackground() {
    return this;
  }

  setFontColor() {
    return this;
  }
}

export class FakeSheet {
  constructor(name, rows = []) {
    this._name = name;
    this._rows = rows.map((row) => row.slice());
  }

  getName() {
    return this._name;
  }

  getLastRow() {
    return this._rows.length;
  }

  getLastColumn() {
    return this._rows.reduce((max, row) => Math.max(max, row.length), 0);
  }

  getDataRange() {
    const rows = Math.max(1, this.getLastRow());
    const cols = Math.max(1, this.getLastColumn());
    return new FakeRange(this, 1, 1, rows, cols);
  }

  getRange(row, col, numRows = 1, numCols = 1) {
    return new FakeRange(this, row, col, numRows, numCols);
  }

  appendRow(row) {
    this._rows.push(row.slice());
    return this;
  }

  clearContents() {
    this._rows = [];
    return this;
  }

  autoResizeColumns() {
    return this;
  }
}

export class FakeSpreadsheet {
  constructor(name = 'Synthetic3DoctorWorkbook', initialSheets = {}) {
    this._name = name;
    this._sheets = new Map();
    for (const [sheetName, rows] of Object.entries(initialSheets)) {
      this._sheets.set(sheetName, new FakeSheet(sheetName, rows));
    }
  }

  getName() {
    return this._name;
  }

  getSheets() {
    return Array.from(this._sheets.values());
  }

  getSheetByName(name) {
    return this._sheets.get(name) || null;
  }

  insertSheet(name) {
    const sheet = new FakeSheet(name, []);
    this._sheets.set(name, sheet);
    return sheet;
  }
}

export function createFakeCache(options = {}) {
  const maxBytes = options.maxBytes ?? 100000;
  const store = new Map();
  const operations = [];

  const scriptCache = {
    get(key) {
      operations.push({ op: 'get', key });
      return store.has(key) ? store.get(key) : null;
    },
    put(key, value, ttl) {
      const str = String(value);
      if (str.length > maxBytes) {
        throw new Error(`Argument too large: value (${str.length} > ${maxBytes})`);
      }
      operations.push({ op: 'put', key, ttl, size: str.length });
      store.set(key, str);
    },
    remove(key) {
      operations.push({ op: 'remove', key });
      store.delete(key);
    },
  };

  return {
    service: {
      getScriptCache: () => scriptCache,
    },
    store,
    operations,
  };
}

export function createFakeProperties(initial = {}) {
  const store = new Map(Object.entries(initial));
  const scriptProperties = {
    getProperty(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setProperty(key, value) {
      store.set(key, String(value));
    },
    deleteProperty(key) {
      store.delete(key);
    },
  };

  return {
    service: {
      getScriptProperties: () => scriptProperties,
    },
    store,
  };
}

function formatDateWithPattern(date, timeZone, pattern) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timeZone || 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const byType = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return String(pattern)
    .replace(/yyyy/g, byType.year)
    .replace(/MM/g, byType.month)
    .replace(/dd/g, byType.day)
    .replace(/HH/g, byType.hour)
    .replace(/mm/g, byType.minute)
    .replace(/ss/g, byType.second);
}

export function createFakeUtilities(options = {}) {
  let uuidIndex = 0;
  const fixedUuids = Array.isArray(options.uuids) ? options.uuids : null;

  return {
    DigestAlgorithm: Object.freeze({
      SHA_256: 'sha256',
      MD5: 'md5',
    }),
    getUuid() {
      if (fixedUuids && uuidIndex < fixedUuids.length) {
        return fixedUuids[uuidIndex++];
      }
      return crypto.randomUUID();
    },
    /**
     * GAS `Utilities.computeDigest` returns Java signed bytes (`-128..127`).
     */
    computeDigest(algorithm, value) {
      const alg = algorithm === 'SHA_256' ? 'sha256' : algorithm === 'MD5' ? 'md5' : String(algorithm).toLowerCase();
      const digest = crypto.createHash(alg).update(String(value), 'utf8').digest();
      return Array.from(digest, (byte) => (byte > 127 ? byte - 256 : byte));
    },
    base64Encode(data) {
      if (Array.isArray(data)) {
        const buf = Buffer.from(data.map((b) => ((b % 256) + 256) % 256));
        return buf.toString('base64');
      }
      return Buffer.from(String(data), 'utf8').toString('base64');
    },
    formatDate(date, timeZone, pattern) {
      return formatDateWithPattern(date instanceof Date ? date : new Date(date), timeZone, pattern);
    },
    sleep() {
      throw new Error('SEAM_D_VIOLATION: Utilities.sleep must not be called in offline tests');
    },
    newBlob(data) {
      const bytes = Array.isArray(data)
        ? data.slice()
        : Array.from(Buffer.from(String(data), 'utf8'));
      return {
        getBytes: () => bytes.slice(),
      };
    },
  };
}

export function createFakeContentService() {
  return {
    MimeType: Object.freeze({
      JSON: 'application/json',
      TEXT: 'text/plain',
    }),
    createTextOutput(content) {
      let mimeType = 'text/plain';
      return {
        setMimeType(type) {
          mimeType = type;
          return this;
        },
        getContent() {
          return String(content);
        },
        getMimeType() {
          return mimeType;
        },
      };
    },
  };
}

export function createFakeHtmlService() {
  return {
    XFrameOptionsMode: Object.freeze({
      ALLOWALL: 'ALLOWALL',
    }),
    createHtmlOutput(html) {
      let xFrameOptionsMode = null;
      return {
        setXFrameOptionsMode(mode) {
          xFrameOptionsMode = mode;
          return this;
        },
        getContent() {
          return String(html);
        },
        getXFrameOptionsMode() {
          return xFrameOptionsMode;
        },
      };
    },
  };
}

export function createFailFastService(serviceName, violations) {
  return new Proxy(
    {},
    {
      get(_target, prop) {
        const message = `SEAM_D_VIOLATION: ${serviceName}.${String(prop)} must never be called in offline verification`;
        violations.push(message);
        throw new Error(message);
      },
    },
  );
}

/**
 * Create an isolated VM context loaded with all 13 `src/*.gs` files.
 */
export function createGasRuntime(options = {}) {
  const violations = [];
  const logs = { log: [], warn: [], error: [] };
  const silent = options.silent !== false;

  const cache = createFakeCache(options.cacheOptions);
  const properties = createFakeProperties(options.properties || {});
  const spreadsheet = new FakeSpreadsheet('Synthetic3DoctorWorkbook', options.sheets || {});
  const utilities = createFakeUtilities(options.utilitiesOptions || {});
  const contentService = createFakeContentService();
  const htmlService = createFakeHtmlService();

  const consoleProxy = {
    log: (...args) => {
      logs.log.push(args);
      if (!silent) console.log(...args);
    },
    warn: (...args) => {
      logs.warn.push(args);
      if (!silent) console.warn(...args);
    },
    error: (...args) => {
      logs.error.push(args);
      if (!silent) console.error(...args);
    },
  };

  const sandbox = {
    console: consoleProxy,
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    TypeError,
    RangeError,
    Set,
    Map,
    WeakSet,
    WeakMap,
    Intl,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent,
    // Seam B
    Utilities: utilities,
    // Seam C
    CacheService: cache.service,
    PropertiesService: properties.service,
    ContentService: contentService,
    HtmlService: htmlService,
    SpreadsheetApp: {
      getActiveSpreadsheet: () => spreadsheet,
      openById: () => {
        const message = 'SEAM_D_VIOLATION: SpreadsheetApp.openById must never be called in offline verification';
        violations.push(message);
        throw new Error(message);
      },
    },
    LockService: {
      getScriptLock: () => ({
        waitLock() {},
        releaseLock() {},
      }),
    },
    // Seam D — fail-fast throwing stubs proving zero outbound / live service calls
    UrlFetchApp: createFailFastService('UrlFetchApp', violations),
    DriveApp: createFailFastService('DriveApp', violations),
    ScriptApp: createFailFastService('ScriptApp', violations),
    Session: createFailFastService('Session', violations),
  };

  const ctx = vm.createContext(sandbox);

  for (const filename of GAS_SOURCE_FILES) {
    const filePath = path.join(GAS_SRC_DIR, filename);
    const code = fs.readFileSync(filePath, 'utf8');
    vm.runInContext(code, ctx, { filename: `src/${filename}` });
  }

  return {
    ctx,
    cache,
    properties,
    spreadsheet,
    violations,
    logs,
  };
}
