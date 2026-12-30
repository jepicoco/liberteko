const winston = require('winston');
const DailyRotateFile = require('winston-daily-rotate-file');
const path = require('path');
const fs = require('fs');

// Créer le dossier logs s'il n'existe pas
const logsDir = path.join(__dirname, '../../logs');
try {
  if (process.env.JEST_WORKER_ID === undefined && typeof fs.existsSync === 'function' && !fs.existsSync(logsDir)) {
    fs.mkdirSync(logsDir, { recursive: true });
  }
} catch (e) {
  // Environnement de test avec fs mocke, ou dossier non inscriptible: on continue
}

// Format personnalisé pour les logs
const customFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.metadata({ fillExcept: ['message', 'level', 'timestamp'] }),
  winston.format.printf(({ timestamp, level, message, metadata }) => {
    let log = `${timestamp} [${level.toUpperCase()}] ${message}`;

    // Ajouter les métadonnées en JSON si présentes
    if (metadata && Object.keys(metadata).length > 0) {
      log += ` ${JSON.stringify(metadata)}`;
    }

    return log;
  })
);

const isTestEnv = process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined;

// Configuration du logger
const transports = [];

if (isTestEnv) {
  // En test: aucun fichier ecrit, aucune sortie console (les suites peuvent mocker fs)
  transports.push(new winston.transports.Console({ silent: true }));
} else {
  // Transport pour les logs généraux avec rotation quotidienne
  transports.push(new DailyRotateFile({
    filename: path.join(logsDir, 'app-%DATE%.log'),
    datePattern: 'YYYY-MM-DD',
    maxSize: '20m',
    maxFiles: '14d',
    format: customFormat,
    level: 'info'
  }));

  // Transport pour les erreurs avec rotation quotidienne
  transports.push(new DailyRotateFile({
    filename: path.join(logsDir, 'error-%DATE%.log'),
    datePattern: 'YYYY-MM-DD',
    maxSize: '20m',
    maxFiles: '30d',
    format: customFormat,
    level: 'error'
  }));
}

// Ajouter la console en mode développement
if (!isTestEnv && process.env.NODE_ENV !== 'production') {
  transports.push(
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        winston.format.printf(({ timestamp, level, message, metadata }) => {
          let log = `${timestamp} ${level} ${message}`;
          if (metadata && Object.keys(metadata).length > 0) {
            log += ` ${JSON.stringify(metadata)}`;
          }
          return log;
        })
      )
    })
  );
}

// Créer le logger
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  transports,
  exitOnError: false
});

// ============================================================
// Wrapper compatible "console"
// ------------------------------------------------------------
// Permet d'appeler logger.error('Erreur X:', error) ou
// logger.info('Import', { count: 3 }) comme avec console.*:
//  - les chaines/nombres sont concatenes dans le message
//  - une instance d'Error ajoute sa stack dans les metadonnees
//  - un objet est fusionne dans les metadonnees
// ============================================================

function safeStringify(value) {
  try {
    return JSON.stringify(value);
  } catch (e) {
    return String(value);
  }
}

function normalizeArgs(args) {
  const parts = [];
  const meta = {};
  for (const arg of args) {
    if (arg instanceof Error) {
      parts.push(arg.message);
      meta.stack = arg.stack;
      if (arg.name && arg.name !== 'Error') meta.errorName = arg.name;
      if (arg.code) meta.code = arg.code;
    } else if (Array.isArray(arg)) {
      parts.push(safeStringify(arg));
    } else if (arg !== null && typeof arg === 'object') {
      Object.assign(meta, arg);
    } else if (arg !== undefined) {
      parts.push(String(arg));
    }
  }
  return { message: parts.join(' '), meta };
}

function logWithLevel(level, args) {
  const { message, meta } = normalizeArgs(args);
  return logger.log(level, message, meta);
}

const wrappedLogger = {
  error: (...args) => logWithLevel('error', args),
  warn: (...args) => logWithLevel('warn', args),
  info: (...args) => logWithLevel('info', args),
  http: (...args) => logWithLevel('http', args),
  debug: (...args) => logWithLevel('debug', args),
  log: (level, ...args) => logWithLevel(level, args),
  // Acces a l'instance winston brute si besoin (transports, niveaux...)
  winston: logger,
  stream: {
    write: (message) => logWithLevel('http', [String(message).trim()])
  }
};

module.exports = wrappedLogger;

