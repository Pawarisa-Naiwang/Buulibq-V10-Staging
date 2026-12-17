// Test-only JSON admin adapter. Existing API authorization remains mandatory.
function contentAdminState_() {
  const pointer=contentGetActivePointer_();
  return {pointer,questions:contentReadVersion_(pointer).questions,stages:getSheetDataAsObjects('Stages',false)};
}
function contentAdminCommit_(state,questions,session,action) {
  const pointer=contentCommitVersion_(questions,state.stages,state.pointer.content_version,action);
  try { logActivity(session.admin_id,'',action,pointer.content_version); } catch(e) { console.warn('CONTENT_AUDIT_FAILED'); }
  return pointer.content_version;
}
function contentAdminEdit_(token,payload,action) {
  const session=checkAdminPermission(token,'ADMIN'), p=payload||{}, s=contentAdminState_(), qs=s.questions;
  const i=qs.findIndex(q=>q.question_id===p.question_id), now=new Date().toISOString();
  let result;
  if(action==='ADD') {
    result={question_id:'QST_'+Utilities.getUuid(),stage_id:p.stage_id,question_text:p.question_text,option_a:p.option_a,option_b:p.option_b,option_c:p.option_c,option_d:p.option_d,correct_answer:p.correct_answer,explanation:'',image_url:'',image_id:null,score:100,sort_order:Math.max(0,...qs.filter(q=>q.stage_id===p.stage_id).map(q=>q.sort_order))+1,is_active:true,created_at:now,updated_at:now};
    contentAdminFields_(result,p); qs.push(result);
  } else if(action==='REORDER') {
    const ids=p.ordered_ids;
    if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||ids.some(id=>!qs.some(q=>q.question_id===id))) throw new Error('INVALID_ORDER');
    const stage=qs.find(q=>q.question_id===ids[0]).stage_id;
    if(ids.some(id=>qs.find(q=>q.question_id===id).stage_id!==stage)||ids.length!==qs.filter(q=>q.stage_id===stage).length) throw new Error('ORDER_REQUIRES_FULL_STAGE');
    ids.forEach((id,n)=>{const q=qs.find(q=>q.question_id===id);q.sort_order=n+1;q.updated_at=now;}); result={reordered:ids.length};
  } else {
    if(i<0) throw new Error('QUESTION_NOT_FOUND');
    if(action==='DELETE') {qs.splice(i,1);result={deleted:true,question_id:p.question_id};}
    else {result=qs[i];if(action==='TOGGLE')result.is_active=!result.is_active;else if(action==='UPDATE')contentAdminFields_(result,p);else throw new Error('INVALID_ACTION');result.updated_at=now;}
  }
  contentAdminCommit_(s,qs,session,action+'_QUESTION');return result;
}
function contentAdminFields_(q,p) {
  for(const k of ['stage_id','question_text','option_a','option_b','option_c','option_d','correct_answer','explanation','score','image_url','image_id','sort_order','is_active']) if(Object.prototype.hasOwnProperty.call(p,k))q[k]=p[k];
  if(!q.image_url)q.image_id=null;
}
function contentImportPlan_(existing,p,stages) {
  if(!p||p.schema_version!=='1.0.0'||!Array.isArray(p.questions)||p.questions.length>5000||JSON.stringify(p.questions).length>2000000)throw new Error('INVALID_IMPORT');
  const incoming=p.questions.map(q=>{const out={};for(const k of ['question_id','stage_id','question_text','option_a','option_b','option_c','option_d','correct_answer','explanation','score','image_url','sort_order','is_active','created_at','updated_at','image_id'])out[k]=q[k];return out;});
  contentValidateDocument_({schema_version:'1.0.0',question_count:incoming.length,questions:incoming},stages);
  const mode=p.mode, old=new Map(existing.map(q=>[q.question_id,q])), next=new Map(old);let skipped=0;
  if(!['APPEND','MERGE','REPLACE_STAGE','REPLACE_ALL'].includes(mode))throw new Error('INVALID_MODE');
  if(mode==='REPLACE_ALL')next.clear();
  if(mode==='REPLACE_STAGE'){if(!stages.some(s=>s.stage_id===p.stage_id)||incoming.some(q=>q.stage_id!==p.stage_id||old.has(q.question_id)&&old.get(q.question_id).stage_id!==p.stage_id))throw new Error('INVALID_REPLACE_STAGE');for(const [id,q] of next)if(q.stage_id===p.stage_id)next.delete(id);}
  for(const q of incoming){if(mode==='APPEND'&&old.has(q.question_id)){skipped++;continue;}next.set(q.question_id,q);}
  const questions=[...next.values()];contentValidateDocument_({schema_version:'1.0.0',question_count:questions.length,questions},stages);
  return {questions,added:questions.filter(q=>!old.has(q.question_id)).length,updated:questions.filter(q=>old.has(q.question_id)&&Object.keys(q).some(k=>old.get(q.question_id)[k]!==q[k])).length,removed:existing.filter(q=>!next.has(q.question_id)).length,skipped};
}
function contentAdminImport_(token,p,preview) {
  const session=checkAdminPermission(token,'ADMIN'),s=contentAdminState_(),plan=contentImportPlan_(s.questions,p,s.stages);
  const digest=contentHash_(JSON.stringify({mode:p.mode,stage_id:p.stage_id||'',questions:p.questions,version:s.pointer.content_version}));
  const result={added:plan.added,updated:plan.updated,removed:plan.removed,skipped:plan.skipped,expected_version:s.pointer.content_version,preview_hash:digest};
  if(preview)return result;
  if(p.confirmed!==true||p.expected_version!==s.pointer.content_version||p.preview_hash!==digest)throw new Error('PREVIEW_REQUIRED_OR_STALE');
  result.content_version=contentAdminCommit_(s,plan.questions,session,'IMPORT_QUESTIONS_JSON');return result;
}
function previewQuestionsImport(token,payload){if(!contentJsonMode_()){checkAdminPermission(token,'ADMIN');return sheetAppendPreview_(payload);}return contentAdminImport_(token,payload,true);}
function contentAdminExport_(token,p){const session=checkAdminPermission(token,'ADMIN'),s=contentAdminState_();p=p||{};const questions=s.questions.filter(q=>(!p.stage_id||q.stage_id===p.stage_id)&&(!Array.isArray(p.question_ids)||p.question_ids.includes(q.question_id)));logActivity(session.admin_id,'','EXPORT_QUESTIONS_JSON',String(questions.length));return {schema_version:'1.0.0',content_version:s.pointer.content_version,exported_at:new Date().toISOString(),question_count:questions.length,questions};}

function sheetAppendPreview_(p) {
  if (!p || p.mode !== 'APPEND' || p.schema_version !== '1.0.0' || !Array.isArray(p.questions) || !p.questions.length || p.questions.length > 5000) throw new Error('SHEET_MODE_APPEND_ONLY');
  backupValidateJsonSize_(p.questions);
  const stages = new Set(getSheetDataAsObjects('Stages').map(s => String(s.stage_id)));
  p.questions.forEach((q,i) => backupValidateQuestion_(q,i,stages));
  const version = contentHash_(JSON.stringify(getSheetDataAsObjects('Questions')));
  return {added:p.questions.length,updated:0,removed:0,skipped:0,expected_version:version,preview_hash:contentHash_(JSON.stringify({version,mode:p.mode,stage_id:p.stage_id||'',questions:p.questions}))};
}
