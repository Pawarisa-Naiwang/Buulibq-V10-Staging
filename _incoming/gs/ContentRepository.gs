/** BUU test-only repository. No public routes. Use an isolated Apps Script project. */
function contentValidateDocument_(doc, stages) {
  if (!doc || doc.schema_version !== '1.0.0' || !Array.isArray(doc.questions) || doc.question_count !== doc.questions.length) throw new Error('INVALID_DOCUMENT');
  const ids = new Set(), stageIds = new Set(stages.map(s => String(s.stage_id)));
  const required = ['question_id','stage_id','question_text','option_a','option_b','option_c','option_d'];
  for (const q of doc.questions) {
    if (!q || required.some(k => typeof q[k] !== 'string' || !q[k].trim())) throw new Error('INVALID_FIELD');
    if (new Set(['option_a','option_b','option_c','option_d'].map(k=>q[k].trim().normalize('NFKC').toLowerCase())).size!==4) throw new Error('DUPLICATE_OPTIONS:'+q.question_id);
    if (ids.has(q.question_id)) throw new Error('DUPLICATE_ID');
    ids.add(q.question_id);
    if (!stageIds.has(q.stage_id)) throw new Error('INVALID_STAGE');
    if (!['A','B','C','D'].includes(q.correct_answer) || typeof q.score !== 'number' || !Number.isFinite(q.score) || q.score <= 0 || !Number.isInteger(q.sort_order) || q.sort_order < 1 || typeof q.is_active !== 'boolean') throw new Error('INVALID_QUESTION');
    if (typeof q.explanation !== 'string' || typeof q.image_url !== 'string' || (q.image_url && !/^https:\/\/[^\s]+$/i.test(q.image_url))) throw new Error('INVALID_TEXT_OR_URL');
    for (const k of ['created_at','updated_at']) if (q[k] !== null && (typeof q[k] !== 'string' || !Number.isFinite(Date.parse(q[k])))) throw new Error('INVALID_DATE');
    if (q.image_id !== null && typeof q.image_id !== 'string') throw new Error('INVALID_IMAGE_ID');
  }
  return doc;
}
function contentNormalizeSheetRow_(r) {
  const q = {};
  for (const k of ['question_id','stage_id','question_text','option_a','option_b','option_c','option_d','correct_answer','explanation','image_url']) q[k] = String(r[k] == null ? '' : r[k]);
  q.score = Number(r.score); q.sort_order = Number(r.sort_order);
  const b = String(r.is_active).toUpperCase();
  if (!['TRUE','FALSE'].includes(b)) throw new Error('INVALID_BOOLEAN');
  q.is_active = b === 'TRUE';
  for (const k of ['created_at','updated_at']) q[k] = r[k] == null || r[k] === '' ? null : (r[k] instanceof Date ? r[k].toISOString() : String(r[k]));
  q.image_id = null;
  return q;
}
function contentHash_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8).map(b => ('0'+(b & 255).toString(16)).slice(-2)).join('');
}
function contentTestProperties_() {
  const p = PropertiesService.getScriptProperties();
  if (p.getProperty('CONTENT_TEST_ONLY') !== 'YES') throw new Error('TEST_PROJECT_REQUIRED');
  return p;
}
function contentGetActivePointer_() {
  const raw = contentTestProperties_().getProperty('CONTENT_ACTIVE_POINTER');
  return raw ? JSON.parse(raw) : null;
}
function contentReadVersion_(pointer) {
  if (!pointer || !pointer.file_id || !pointer.hash || !pointer.content_version) throw new Error('INVALID_POINTER');
  const raw = DriveApp.getFileById(pointer.file_id).getBlob().getDataAsString('UTF-8');
  if (contentHash_(raw) !== pointer.hash) throw new Error('CONTENT_HASH_MISMATCH');
  const doc = JSON.parse(raw);
  if (doc.content_version !== pointer.content_version || doc.schema_version !== '1.0.0' || !Array.isArray(doc.questions) || doc.question_count !== doc.questions.length) throw new Error('CONTENT_VERSION_MISMATCH');
  return doc;
}
function contentCommitVersion_(questions, stages, expectedVersion, source) {
  const p = contentTestProperties_();
  return withScriptLock(() => {
    const old = contentGetActivePointer_();
    if ((old ? old.content_version : null) !== expectedVersion) throw new Error('VERSION_CONFLICT');
    const version = 'CV_'+Utilities.getUuid();
    const doc = contentValidateDocument_({schema_version:'1.0.0',content_version:version,previous_content_version:expectedVersion,created_at:new Date().toISOString(),source:String(source),question_count:questions.length,questions:questions},stages);
    const raw = JSON.stringify(doc), hash = contentHash_(raw);
    const folderId = p.getProperty('CONTENT_ROOT_FOLDER_ID');
    if (!folderId) throw new Error('MISSING_PRIVATE_FOLDER');
    const folder = DriveApp.getFolderById(folderId);
    if (folder.getSharingAccess() !== DriveApp.Access.PRIVATE) throw new Error('FOLDER_NOT_PRIVATE');
    const file = folder.createFile('questions-'+version+'.json',raw,'application/json');
    const pointer = {file_id:file.getId(),content_version:version,hash:hash};
    if (file.getSharingAccess() !== DriveApp.Access.PRIVATE) throw new Error('FILE_NOT_PRIVATE');
    contentReadVersion_(pointer);
    p.setProperty('CONTENT_ACTIVE_POINTER',JSON.stringify(pointer));
    return pointer;
  });
}
function contentGetQuestions_() { return contentReadVersion_(contentGetActivePointer_()).questions; }
function contentSelectStageQuestions_(questions, stage) {
  if (!stage || String(stage.status).toUpperCase() !== 'ACTIVE') throw new Error('STAGE_NOT_ACTIVE');
  const limit = Number(stage.question_limit)>0 ? Math.floor(Number(stage.question_limit)) : 10;
  return questions.filter(q=>String(q.stage_id)===String(stage.stage_id)&&String(q.is_active).toUpperCase()!=='FALSE'&&q.is_active!==false).sort((a,b)=>Number(a.sort_order)-Number(b.sort_order)).slice(0,limit);
}
function contentMigrateFromSheet_(dryRun) {
  contentTestProperties_();
  const stages = getSheetDataAsObjects('Stages',false);
  const rows = getSheetDataAsObjects('Questions',false);
  const questions = rows.map(contentNormalizeSheetRow_);
  contentValidateDocument_({schema_version:'1.0.0',question_count:questions.length,questions},stages);
  const verification = contentVerifyMigration_(rows,{schema_version:'1.0.0',question_count:questions.length,questions},stages);
  if (dryRun !== false) return {question_count:questions.length,stage_count:stages.length,committed:false,verified:verification.verified};
  return contentCommitVersion_(questions,stages,null,'SHEET_MIGRATION');
}
function contentDryRunMigrationTest() { return contentMigrateFromSheet_(true); }

// Dedicated private index in isolated test spreadsheet; no per-attempt Script Properties.
function contentSnapshotIndex_() {
  contentTestProperties_();
  const sheet=getSpreadsheet().getSheetByName('ContentSnapshotIndex');
  if(!sheet) throw new Error('SNAPSHOT_INDEX_NOT_INITIALIZED');
  return sheet;
}
function contentInitializeSnapshotIndexTest() {
  contentTestProperties_();
  return withScriptLock(()=>{
    const ss=getSpreadsheet();
    if(ss.getSheetByName('ContentSnapshotIndex')) return {created:false};
    ss.insertSheet('ContentSnapshotIndex').appendRow(['snapshot_key','file_id','hash']);
    return {created:true};
  });
}
function contentSnapshotRef_(key) {
  const sheet=contentSnapshotIndex_(), n=sheet.getLastRow();
  if(n<2) return null;
  const matches=sheet.getRange(2,1,n-1,1).createTextFinder(key).matchEntireCell(true).findAll();
  if(matches.length>1) throw new Error('DUPLICATE_SNAPSHOT_REFERENCE');
  if(!matches.length) return null;
  const row=sheet.getRange(matches[0].getRow(),2,1,2).getValues()[0];
  return {file_id:String(row[0]),hash:String(row[1])};
}
function contentWriteSnapshotRef_(key,ref) {
  contentSnapshotIndex_().appendRow([key,ref.file_id,ref.hash]);
  SpreadsheetApp.flush();
}

function contentSnapshotKey_(kind,id) {
  if (!['ATTEMPT','TRAINING'].includes(kind) || !id) throw new Error('INVALID_SNAPSHOT_KEY');
  return 'CONTENT_SNAP_'+contentHash_(kind+':'+String(id));
}
function contentReadSnapshot_(kind,id) {
  const ref=contentSnapshotRef_(contentSnapshotKey_(kind,id));
  if (!ref) throw new Error('SNAPSHOT_NOT_FOUND');
  const cacheKey='BUU_SNAPSHOT_'+contentHash_(ref.file_id+':'+ref.hash);
  let cache=null, body=null;
  try { cache=CacheService.getScriptCache(); body=cache.get(cacheKey); } catch (_) {}
  if (!body || contentHash_(body)!==ref.hash) {
    body=DriveApp.getFileById(ref.file_id).getBlob().getDataAsString('UTF-8');
    if(contentHash_(body)!==ref.hash) throw new Error('SNAPSHOT_HASH_MISMATCH');
    try { if(cache && Utilities.newBlob(body).getBytes().length<95000) cache.put(cacheKey,body,300); } catch (_) {}
  }
  if(contentHash_(body)!==ref.hash) throw new Error('SNAPSHOT_HASH_MISMATCH');
  const doc=JSON.parse(body);
  if(doc.kind!==kind || doc.id!==String(id) || !Array.isArray(doc.questions)||!doc.questions.length) throw new Error('INVALID_SNAPSHOT');
  return doc;
}
function contentPinSnapshot_(kind,id,stage) {
  return withScriptLock(()=>{
    const p=contentTestProperties_(), key=contentSnapshotKey_(kind,id);
    if(contentSnapshotRef_(key)) return contentReadSnapshot_(kind,id);
    const pointer=contentGetActivePointer_();
    const questions=contentSelectStageQuestions_(contentReadVersion_(pointer).questions,stage);
    if(!questions.length) throw new Error('EMPTY_SNAPSHOT');
    const doc={kind,id:String(id),content_version:pointer.content_version,stage_id:String(stage.stage_id),questions};
    const body=JSON.stringify(doc), hash=contentHash_(body);
    const folder=DriveApp.getFolderById(p.getProperty('CONTENT_ROOT_FOLDER_ID'));
    if(folder.getSharingAccess()!==DriveApp.Access.PRIVATE) throw new Error('FOLDER_NOT_PRIVATE');
    const file=folder.createFile('snapshot-'+Utilities.getUuid()+'.json',body,'application/json');
    if(file.getSharingAccess()!==DriveApp.Access.PRIVATE || contentHash_(file.getBlob().getDataAsString('UTF-8'))!==hash) throw new Error('SNAPSHOT_WRITE_FAILED');
    contentWriteSnapshotRef_(key,{file_id:file.getId(),hash});
    return contentReadSnapshot_(kind,id);
  });
}
function contentRestoreVersion_(pointer,stages,expectedVersion) {
  return contentCommitVersion_(contentReadVersion_(pointer).questions,stages,expectedVersion,'RESTORE');
}
function contentVerifyMigration_(rows,doc,stages) {
  const expected=rows.map(contentNormalizeSheetRow_);
  contentValidateDocument_(doc,stages);
  if(expected.length!==doc.questions.length) throw new Error('MIGRATION_COUNT_MISMATCH');
  const actual=new Map(doc.questions.map(q=>[q.question_id,q]));
  for(const q of expected) {
    const a=actual.get(q.question_id);
    if(!a || Object.keys(q).some(k=>q[k]!==a[k])) throw new Error('MIGRATION_FIELD_MISMATCH:'+q.question_id);
  }
  return {verified:true,question_count:expected.length};
}
function contentJsonMode_() {
  const p=PropertiesService.getScriptProperties();
  if(p.getProperty('CONTENT_STORAGE_MODE')!=='JSON') return false;
  contentTestProperties_();
  return true;
}
function contentStageById_(id) {
  return getSheetDataAsObjects('Stages',true).find(s=>String(s.stage_id)===String(id));
}
