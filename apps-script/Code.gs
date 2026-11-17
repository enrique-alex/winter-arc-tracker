/**
 * ============================================================================
 * WINTER ARC PHASE 3 — PONT DE SYNCHRONISATION SÉCURISÉ GOOGLE SHEETS <-> PWA
 * ============================================================================
 * À coller dans Google Sheets : Extensions -> Apps Script -> Code.gs
 *
 * SÉCURITÉ RECOMMANDÉE (20 secondes) :
 * 1. Dans Apps Script : Paramètres du projet (icône engrenage) -> Propriétés du script
 *    -> Ajouter : Propriété = WINTER_ARC_PIN  |  Valeur = <ton_code_secret_perso>
 *    (Ainsi ton vrai PIN n'apparaît même pas dans le code source !)
 *    Sinon, remplace '2026' ci-dessous par un code personnel à 6+ chiffres/lettres.
 * 2. Dans Google Drive (bouton "Partager" de ton Sheet) : mets "Accès général : Restreint"
 *    (l'Apps Script s'exécute en tant que "Moi", il fonctionne en mode 100% privé !).
 *
 * Puis : Déployer -> Nouveau déploiement (ou Gérer les déploiements -> Nouvelle version)
 *   - Type : Application Web
 *   - Exécuter en tant que : Moi (votre compte Google)
 *   - Qui a accès : Tout le monde (protégé par PIN + anti-brute-force)
 */

var DEFAULT_PIN = '2026'; // <-- À remplacer par un PIN perso (ou via Propriétés du script WINTER_ARC_PIN)
var MAX_PIN_ATTEMPTS = 5;
var LOCKOUT_SECONDS = 600;

var WEEK_SHEETS = {
  S17: 'Semaine_17',
  S18: 'Semaine_18',
  S19: 'Semaine_19',
  S20: 'Semaine_20',
  S21: 'Semaine_21',
  S22: 'Semaine_22',
  S23: 'Semaine_23',
  S24: 'S24_DELOAD'
};

var VALID_STATUSES = {
  'À FAIRE': true,
  'EN COURS': true,
  'FAIT': true,
  'SAUTÉ': true
};

var BIO_SHEET_NAME = 'Biometrie_Nutrition_Genou';

function getExpectedPin() {
  var propPin = PropertiesService.getScriptProperties().getProperty('WINTER_ARC_PIN');
  return propPin ? String(propPin).trim() : String(DEFAULT_PIN || '').trim();
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function constantTimeEqual(a, b) {
  var strA = String(a || '');
  var strB = String(b || '');
  var maxLen = Math.max(strA.length, strB.length);
  var diff = strA.length ^ strB.length;
  for (var i = 0; i < maxLen; i++) {
    var ca = i < strA.length ? strA.charCodeAt(i) : 0;
    var cb = i < strB.length ? strB.charCodeAt(i) : 0;
    diff |= (ca ^ cb);
  }
  return diff === 0;
}

function verifyPinWithRateLimit(pin) {
  var expected = getExpectedPin();
  if (!expected || expected.length < 4) {
    return { ok: false, message: 'Code PIN serveur non configuré (min 4 caractères).' };
  }

  var cache = CacheService.getScriptCache();
  var lockUntilRaw = cache.get('pin_lock_until');
  var now = Date.now();
  if (lockUntilRaw && Number(lockUntilRaw) > now) {
    return {
      ok: false,
      message: 'Trop de tentatives invalides. Réessaie dans quelques minutes.'
    };
  }

  var candidate = String(pin || '').trim();
  if (!candidate || !constantTimeEqual(candidate, expected)) {
    var countRaw = cache.get('pin_fail_count');
    var nextCount = (countRaw ? Number(countRaw) : 0) + 1;
    cache.put('pin_fail_count', String(nextCount), LOCKOUT_SECONDS);
    if (nextCount >= MAX_PIN_ATTEMPTS) {
      cache.put('pin_lock_until', String(now + LOCKOUT_SECONDS * 1000), LOCKOUT_SECONDS);
      return {
        ok: false,
        message: 'PIN bloqué 10 min après 5 tentatives invalides.'
      };
    }
    return { ok: false, message: 'Code PIN invalide.' };
  }

  cache.remove('pin_fail_count');
  cache.remove('pin_lock_until');
  return {
    ok: true,
    pinIsDefault: expected === '2026'
  };
}

/**
 * GET volontairement désactivé pour ne jamais exposer le Code PIN dans l'URL.
 * Toutes les opérations (ping, pull, push) passent désormais par doPost JSON.
 */
function doGet() {
  return jsonResponse({
    status: 'error',
    message: 'Requêtes GET désactivées par sécurité (le PIN ne doit jamais transiter en URL). Utilise l’application Winter Arc mise à jour.'
  });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  var hasLock = false;
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var payload = JSON.parse(raw);

    var auth = verifyPinWithRateLimit(payload && payload.pin);
    if (!auth.ok) {
      return jsonResponse({ status: 'error', message: auth.message });
    }

    var action = (payload && payload.action) ? String(payload.action) : 'push_all';

    if (action === 'ping') {
      var ssPing = SpreadsheetApp.getActiveSpreadsheet();
      return jsonResponse({
        status: 'ok',
        message: 'Connexion sécurisée Google Sheets Winter Arc opérationnelle !',
        spreadsheetName: ssPing.getName(),
        spreadsheetUrl: ssPing.getUrl(),
        pinIsDefault: auth.pinIsDefault,
        serverTime: new Date().toISOString()
      });
    }

    if (action === 'pull') {
      var pulled = pullAllData();
      pulled.pinIsDefault = auth.pinIsDefault;
      return jsonResponse(pulled);
    }

    // Mutations protégées par verrou exclusif pour éviter toute corruption concurrente
    hasLock = lock.tryLock(15000);
    if (!hasLock) {
      return jsonResponse({
        status: 'error',
        message: 'Une autre synchronisation est en cours. Réessaie dans 2 secondes.'
      });
    }

    var updatedExercises = 0;
    var updatedBiometrics = 0;

    if (action === 'push_logs' || action === 'push_all') {
      if (payload.logs && typeof payload.logs === 'object') {
        updatedExercises = pushExerciseLogs(payload.logs);
      }
    } else if (action !== 'push_biometrics') {
      return jsonResponse({ status: 'error', message: 'Action POST inconnue : ' + action });
    }

    if (action === 'push_biometrics' || action === 'push_all') {
      if (payload.biometrics && payload.biometrics.length) {
        updatedBiometrics = pushBiometrics(payload.biometrics);
      }
    }

    SpreadsheetApp.flush();

    return jsonResponse({
      status: 'ok',
      updatedExercises: updatedExercises,
      updatedBiometrics: updatedBiometrics,
      serverTime: new Date().toISOString()
    });
  } catch (err) {
    return jsonResponse({ status: 'error', message: String(err) });
  } finally {
    if (hasLock) {
      try {
        lock.releaseLock();
      } catch (_ignore) {}
    }
  }
}

function isValidIntRange(n, min, max) {
  return typeof n === 'number' && isFinite(n) && Math.floor(n) === n && n >= min && n <= max;
}

function parseNumOrEmpty(val) {
  if (val === '' || val === null || val === undefined) return '';
  var s = String(val).replace(',', '.').trim();
  if (!/^[-+]?\d+(?:\.\d+)?$/.test(s)) return '';
  var n = Number(s);
  return (typeof n === 'number' && isFinite(n)) ? Math.round(n * 100) / 100 : '';
}

function sanitizeSheetText(val, maxLen) {
  if (val === '' || val === null || val === undefined) return '';
  var limit = maxLen || 800;
  var s = String(val).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').slice(0, limit);
  var trimmed = s.replace(/^\s+/, '');
  if (trimmed.length > 0 && /^[=+\-@\t\r]/.test(trimmed)) {
    return "'" + s;
  }
  return s;
}

function formatNumCell(val) {
  if (val === '' || val === null || val === undefined) return '';
  if (typeof val === 'number' && isFinite(val)) {
    return String(Math.round(val * 100) / 100);
  }
  if (val instanceof Date) return '';
  return String(val).replace(',', '.').trim();
}

function formatRpeCell(val, timeZone) {
  if (val === '' || val === null || val === undefined) return '';
  if (typeof val === 'number' && isFinite(val)) {
    return String(Math.round(val * 10) / 10);
  }
  // Récupération défensive si un RPE (ex: 8.5) a été auto-converti en Date (8 mai)
  if (val instanceof Date) {
    var tz = timeZone || Session.getScriptTimeZone();
    var day = Number(Utilities.formatDate(val, tz, 'd'));
    var month = Number(Utilities.formatDate(val, tz, 'M'));
    if (day >= 6 && day <= 10 && month === 5) {
      return String(day) + '.5';
    }
    return '';
  }
  var s = String(val).replace(',', '.').trim();
  return /^\d+(?:\.\d+)?$/.test(s) ? s : '';
}

function formatDateCell(val, timeZone) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, timeZone || Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(val || '');
}

function pullAllData() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var tz = ss.getSpreadsheetTimeZone();
  var logs = {};

  var weekIds = Object.keys(WEEK_SHEETS);
  for (var i = 0; i < weekIds.length; i++) {
    var weekId = weekIds[i];
    var sheetName = WEEK_SHEETS[weekId];
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) continue;

    // Lignes 9 à 39 (31 lignes), Colonnes J à N (10..14)
    var range = sheet.getRange(9, 10, 31, 5);
    var values = range.getValues();
    var notes = sheet.getRange(9, 10, 31, 1).getNotes();

    for (var wIdx = 0; wIdx < 4; wIdx++) {
      for (var eIdx = 0; eIdx < 7; eIdx++) {
        var offset = wIdx * 8 + eIdx;
        var rowVals = values[offset];
        var noteText = notes[offset] ? notes[offset][0] : '';
        var key = weekId + '_' + wIdx + '_' + eIdx;
        var rawStatus = rowVals[4] ? String(rowVals[4]).trim() : 'À FAIRE';
        var status = Object.prototype.hasOwnProperty.call(VALID_STATUSES, rawStatus) ? rawStatus : 'À FAIRE';

        logs[key] = {
          actualWeight: formatNumCell(rowVals[0]),
          actualReps: formatNumCell(rowVals[1]),
          actualRpe: formatRpeCell(rowVals[2], tz),
          status: status,
          done: status === 'FAIT',
          sheetNote: noteText ? String(noteText) : ''
        };
      }
    }
  }

  var bioSheet = ss.getSheetByName(BIO_SHEET_NAME);
  var biometrics = [];
  if (bioSheet) {
    // Rows 6 to 13, cols B (2) to O (15) -> 14 cols
    var bioValues = bioSheet.getRange(6, 2, 8, 14).getValues();
    for (var r = 0; r < bioValues.length; r++) {
      var b = bioValues[r];
      var nutrRaw = b[11];
      var nutrVal = '';
      if (nutrRaw !== '' && nutrRaw !== null && !isNaN(Number(nutrRaw))) {
        var num = Number(nutrRaw);
        nutrVal = num <= 1 && num > 0 ? String(Math.round(num * 100)) : String(Math.round(num));
      }

      biometrics.push({
        weekId: 'S' + (17 + r),
        date: b[0] ? formatDateCell(b[0], tz) : '',
        weight: formatNumCell(b[1]),
        waist: formatNumCell(b[4]),
        chest: formatNumCell(b[6]),
        arm: formatNumCell(b[7]),
        thigh: formatNumCell(b[8]),
        kneePain: formatNumCell(b[9]),
        lumbarPain: formatNumCell(b[10]),
        nutritionAdherence: nutrVal,
        creatineWater: String(b[12]).toUpperCase() === 'OUI',
        notes: b[13] ? String(b[13]) : ''
      });
    }
  }

  return {
    status: 'ok',
    spreadsheetName: ss.getName(),
    spreadsheetUrl: ss.getUrl(),
    logs: logs,
    biometrics: biometrics,
    serverTime: new Date().toISOString()
  };
}

function pushExerciseLogs(logsMap) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var keys = Object.keys(logsMap);
  var count = 0;

  var byWeek = {};
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    var parts = k.split('_');
    if (parts.length !== 3) continue;
    var weekId = parts[0];
    if (!Object.prototype.hasOwnProperty.call(WEEK_SHEETS, weekId)) continue;
    var wIdx = Number(parts[1]);
    var eIdx = Number(parts[2]);
    if (!isValidIntRange(wIdx, 0, 3) || !isValidIntRange(eIdx, 0, 6)) continue;

    var entry = logsMap[k];
    if (!entry || typeof entry !== 'object') continue;
    if (!byWeek[weekId]) byWeek[weekId] = [];
    byWeek[weekId].push({
      wIdx: wIdx,
      eIdx: eIdx,
      entry: entry
    });
  }

  var weekIds = Object.keys(byWeek);
  for (var w = 0; w < weekIds.length; w++) {
    var wid = weekIds[w];
    var sheetName = WEEK_SHEETS[wid];
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) continue;

    var items = byWeek[wid];
    for (var j = 0; j < items.length; j++) {
      var item = items[j];
      var row = 9 + item.wIdx * 8 + item.eIdx;
      var entry = item.entry;

      // Col J, K, L (10, 11, 12) en vraies valeurs numériques — ne jamais écraser M (formule tonnage)
      var weightVal = parseNumOrEmpty(entry.actualWeight);
      var repsVal = parseNumOrEmpty(entry.actualReps);
      var rpeVal = parseNumOrEmpty(entry.actualRpe);

      var requestedStatus = entry.status ? String(entry.status).trim() : (entry.done ? 'FAIT' : 'À FAIRE');
      var statusVal = Object.prototype.hasOwnProperty.call(VALID_STATUSES, requestedStatus)
        ? requestedStatus
        : (entry.done ? 'FAIT' : 'À FAIRE');

      // Force le format numérique 'General' sur Col L pour éviter toute interprétation Date (ex: 8.5 -> 8 mai)
      sheet.getRange(row, 12).setNumberFormat('General');
      sheet.getRange(row, 10, 1, 3).setValues([[weightVal, repsVal, rpeVal]]);
      sheet.getRange(row, 14).setValue(statusVal);

      if (entry.sheetNote !== undefined) {
        sheet.getRange(row, 10).setNote(sanitizeSheetText(entry.sheetNote, 600));
      }
      count++;
    }
  }

  return count;
}

function pushBiometrics(bioList) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(BIO_SHEET_NAME);
  if (!sheet) return 0;

  var count = 0;
  for (var i = 0; i < bioList.length; i++) {
    var b = bioList[i];
    if (!b || typeof b !== 'object') continue;

    var idx = -1;
    if (b.weekId && String(b.weekId).indexOf('S') === 0) {
      idx = Number(String(b.weekId).substring(1)) - 17;
    } else {
      idx = i;
    }
    if (!isValidIntRange(idx, 0, 7)) continue;
    var row = 6 + idx;

    var dateVal = '';
    if (b.date) {
      var rawDate = String(b.date).trim();
      dateVal = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : sanitizeSheetText(rawDate, 20);
    }

    // B: Date, C: Poids (skip D,E formulas), F: Taille (skip G formula), H..O
    sheet.getRange(row, 2, 1, 2).setValues([[dateVal, parseNumOrEmpty(b.weight)]]);
    sheet.getRange(row, 6).setValue(parseNumOrEmpty(b.waist));

    var nutrPct = '';
    if (b.nutritionAdherence !== '' && b.nutritionAdherence !== null && b.nutritionAdherence !== undefined) {
      var n = Number(String(b.nutritionAdherence).replace('%', '').replace(',', '.').trim());
      if (isFinite(n) && n >= 0 && n <= 100) {
        nutrPct = n > 1 ? n / 100 : n;
      }
    }

    sheet.getRange(row, 8, 1, 8).setValues([[
      parseNumOrEmpty(b.chest),
      parseNumOrEmpty(b.arm),
      parseNumOrEmpty(b.thigh),
      parseNumOrEmpty(b.kneePain),
      parseNumOrEmpty(b.lumbarPain),
      nutrPct,
      b.creatineWater ? 'OUI' : 'NON',
      sanitizeSheetText(b.notes || '', 800)
    ]]);
    count++;
  }
  return count;
}
