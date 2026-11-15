/**
 * ============================================================================
 * WINTER ARC PHASE 3 — PONT DE SYNCHRONISATION GOOGLE SHEETS <-> PWA MOBILE
 * ============================================================================
 * À coller dans Google Sheets : Extensions -> Apps Script -> Code.gs
 * Puis : Déployer -> Nouveau déploiement -> Application Web :
 *   - Exécuter en tant que : Moi (votre compte Google)
 *   - Qui a accès : Tout le monde (protégé par votre Code PIN ci-dessous)
 */

var DEFAULT_PIN = '2026'; // <-- Changez votre code PIN ici si vous voulez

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

var BIO_SHEET_NAME = 'Biometrie_Nutrition_Genou';

function getExpectedPin() {
  var propPin = PropertiesService.getScriptProperties().getProperty('WINTER_ARC_PIN');
  return propPin ? String(propPin).trim() : DEFAULT_PIN;
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function verifyPin(pin) {
  return String(pin || '').trim() === getExpectedPin();
}

function doGet(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};
    if (!verifyPin(params.pin)) {
      return jsonResponse({ status: 'error', message: 'Code PIN invalide.' });
    }

    var action = params.action || 'ping';
    if (action === 'ping') {
      return jsonResponse({
        status: 'ok',
        message: 'Connexion Google Sheets Winter Arc opérationnelle !',
        spreadsheetName: SpreadsheetApp.getActiveSpreadsheet().getName(),
        serverTime: new Date().toISOString()
      });
    }

    if (action === 'pull') {
      return jsonResponse(pullAllData());
    }

    return jsonResponse({ status: 'error', message: 'Action GET inconnue : ' + action });
  } catch (err) {
    return jsonResponse({ status: 'error', message: String(err) });
  }
}

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var payload = JSON.parse(raw);

    if (!verifyPin(payload.pin)) {
      return jsonResponse({ status: 'error', message: 'Code PIN invalide.' });
    }

    var action = payload.action || 'push_all';
    var updatedExercises = 0;
    var updatedBiometrics = 0;

    if (action === 'ping') {
      return jsonResponse({
        status: 'ok',
        message: 'Connexion POST Winter Arc réussie !',
        spreadsheetName: SpreadsheetApp.getActiveSpreadsheet().getName(),
        serverTime: new Date().toISOString()
      });
    }

    if (action === 'push_logs' || action === 'push_all') {
      if (payload.logs) {
        updatedExercises = pushExerciseLogs(payload.logs);
      }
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
  }
}

function parseNumOrEmpty(val) {
  if (val === '' || val === null || val === undefined) return '';
  var s = String(val).replace(',', '.').trim();
  var n = Number(s);
  return isNaN(n) ? String(val) : n;
}

function pullAllData() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var logs = {};

  var weekIds = Object.keys(WEEK_SHEETS);
  for (var i = 0; i < weekIds.length; i++) {
    var weekId = weekIds[i];
    var sheetName = WEEK_SHEETS[weekId];
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) continue;

    // Lignes 9 à 39 (index 9..39 -> 31 lignes), Colonnes J à N (10..14)
    var range = sheet.getRange(9, 10, 31, 5);
    var values = range.getValues();
    var notes = sheet.getRange(9, 10, 31, 1).getNotes();

    for (var wIdx = 0; wIdx < 4; wIdx++) {
      for (var eIdx = 0; eIdx < 7; eIdx++) {
        var offset = wIdx * 8 + eIdx;
        var rowVals = values[offset];
        var noteText = notes[offset] ? notes[offset][0] : '';
        var key = weekId + '_' + wIdx + '_' + eIdx;

        logs[key] = {
          actualWeight: rowVals[0] !== '' && rowVals[0] !== null ? String(rowVals[0]) : '',
          actualReps: rowVals[1] !== '' && rowVals[1] !== null ? String(rowVals[1]) : '',
          actualRpe: rowVals[2] !== '' && rowVals[2] !== null ? String(rowVals[2]) : '',
          status: rowVals[4] ? String(rowVals[4]) : 'À FAIRE',
          done: String(rowVals[4]) === 'FAIT',
          sheetNote: noteText || ''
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
        date: b[0] ? formatDateCell(b[0]) : '',
        weight: b[1] !== '' && b[1] !== null ? String(b[1]) : '',
        waist: b[4] !== '' && b[4] !== null ? String(b[4]) : '',
        chest: b[6] !== '' && b[6] !== null ? String(b[6]) : '',
        arm: b[7] !== '' && b[7] !== null ? String(b[7]) : '',
        thigh: b[8] !== '' && b[8] !== null ? String(b[8]) : '',
        kneePain: b[9] !== '' && b[9] !== null ? String(b[9]) : '',
        lumbarPain: b[10] !== '' && b[10] !== null ? String(b[10]) : '',
        nutritionAdherence: nutrVal,
        creatineWater: String(b[12]).toUpperCase() === 'OUI',
        notes: b[13] ? String(b[13]) : ''
      });
    }
  }

  return {
    status: 'ok',
    logs: logs,
    biometrics: biometrics,
    serverTime: new Date().toISOString()
  };
}

function formatDateCell(val) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(val);
}

function pushExerciseLogs(logsMap) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var keys = Object.keys(logsMap);
  var count = 0;

  // Group by weekId to minimize sheet calls
  var byWeek = {};
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    var parts = k.split('_');
    if (parts.length !== 3) continue;
    var weekId = parts[0];
    if (!byWeek[weekId]) byWeek[weekId] = [];
    byWeek[weekId].push({
      wIdx: Number(parts[1]),
      eIdx: Number(parts[2]),
      entry: logsMap[k]
    });
  }

  var weekIds = Object.keys(byWeek);
  for (var w = 0; w < weekIds.length; w++) {
    var wid = weekIds[w];
    var sheetName = WEEK_SHEETS[wid];
    if (!sheetName) continue;
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) continue;

    var items = byWeek[wid];
    for (var j = 0; j < items.length; j++) {
      var item = items[j];
      var row = 9 + item.wIdx * 8 + item.eIdx;
      var entry = item.entry;

      // Col J, K, L (10, 11, 12) - never overwrite M (13, tonnage formula)
      var weightVal = parseNumOrEmpty(entry.actualWeight);
      var repsVal = parseNumOrEmpty(entry.actualReps);
      var rpeVal = entry.actualRpe ? String(entry.actualRpe) : '';
      var statusVal = entry.status || (entry.done ? 'FAIT' : 'À FAIRE');

      sheet.getRange(row, 10, 1, 3).setValues([[weightVal, repsVal, rpeVal]]);
      sheet.getRange(row, 14).setValue(statusVal);

      if (entry.sheetNote !== undefined) {
        sheet.getRange(row, 10).setNote(entry.sheetNote || '');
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
    var idx = -1;
    if (b.weekId && b.weekId.indexOf('S') === 0) {
      idx = Number(b.weekId.substring(1)) - 17;
    } else {
      idx = i;
    }
    if (idx < 0 || idx > 7) continue;
    var row = 6 + idx;

    // B: Date, C: Poids (skip D,E formulas), F: Taille (skip G formula), H,I,J,K,L,M,N,O
    sheet.getRange(row, 2, 1, 2).setValues([[b.date || '', parseNumOrEmpty(b.weight)]]);
    sheet.getRange(row, 6).setValue(parseNumOrEmpty(b.waist));

    var nutrPct = '';
    if (b.nutritionAdherence !== '' && b.nutritionAdherence !== null && b.nutritionAdherence !== undefined) {
      var n = Number(String(b.nutritionAdherence).replace('%', '').replace(',', '.'));
      if (!isNaN(n)) nutrPct = n > 1 ? n / 100 : n;
    }

    sheet.getRange(row, 8, 1, 8).setValues([[
      parseNumOrEmpty(b.chest),
      parseNumOrEmpty(b.arm),
      parseNumOrEmpty(b.thigh),
      parseNumOrEmpty(b.kneePain),
      parseNumOrEmpty(b.lumbarPain),
      nutrPct,
      b.creatineWater ? 'OUI' : 'NON',
      b.notes || ''
    ]]);
    count++;
  }
  return count;
}
