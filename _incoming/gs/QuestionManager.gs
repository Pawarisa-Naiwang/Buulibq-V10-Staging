/**
 * ============================================================================
 * BUU LIBRARY QUEST - STAGES & QUESTION BANK MANAGER (QuestionManager.gs)
 * ============================================================================
 */

/**
 * Admin: Creates a new stage
 */
function createStage(token, payload) {
  const session = checkAdminPermission(token, 'ADMIN');
  const stageName = String((payload && payload.stage_name) || '').trim();
  if (!stageName) throw new Error('กรุณาระบุชื่อด่าน');

  return withScriptLock(() => {
    const nowIso = new Date().toISOString();
    const newStage = {
      stage_id: String((payload && payload.stage_id) || generateId('STG')).trim(),
      stage_name: stageName,
      description: String((payload && payload.description) || '').trim(),
      theme: String((payload && payload.theme) || 'pastel-lavender').trim(),
      background: String((payload && payload.background) || '').trim(),
      character_image: String((payload && payload.character_image) || '').trim(),
      status: String((payload && payload.status) || 'ACTIVE').trim().toUpperCase(),
      question_limit: Number(payload && payload.question_limit) || 10,
      created_at: nowIso,
      updated_at: nowIso
    };

    appendRowObject('Stages', newStage);
    logActivity(session.admin_id, '', 'CREATE_STAGE', `Created stage ${newStage.stage_id}: ${stageName}`);
    return newStage;
  });
}

/**
 * Admin: Updates stage settings & visuals
 */
function updateStage(token, payload) {
  const session = checkAdminPermission(token, 'ADMIN');
  const stageId = String((payload && payload.stage_id) || '').trim();
  if (!stageId) throw new Error('กรุณาระบุ stage_id');

  return withScriptLock(() => {
    const updates = { updated_at: new Date().toISOString() };
    if (payload.stage_name !== undefined) updates.stage_name = String(payload.stage_name).trim();
    if (payload.description !== undefined) updates.description = String(payload.description).trim();
    if (payload.theme !== undefined) updates.theme = String(payload.theme).trim();
    if (payload.background !== undefined) updates.background = String(payload.background).trim();
    if (payload.character_image !== undefined) updates.character_image = String(payload.character_image).trim();
    if (payload.status !== undefined) updates.status = String(payload.status).trim().toUpperCase();
    if (payload.question_limit !== undefined) updates.question_limit = Number(payload.question_limit) || 10;

    const updated = updateRowById('Stages', 'stage_id', stageId, updates);
    if (!updated) throw new Error('ไม่พบข้อมูลด่านที่ต้องการแก้ไข');

    logActivity(session.admin_id, '', 'UPDATE_STAGE', `Updated stage ${stageId}`);
    return updated;
  });
}

/**
 * Admin: Deletes a stage
 */
function deleteStage(token, payload) {
  const session = checkAdminPermission(token, 'SUPER_ADMIN');
  const stageId = String((payload && payload.stage_id) || '').trim();
  if (!stageId) throw new Error('กรุณาระบุ stage_id');

  return withScriptLock(() => {
    if (contentJsonMode_()) {
      if (contentGetQuestions_().some(q=>q.stage_id===stageId)) throw new Error('STAGE_HAS_QUESTIONS');
      for (const table of ['GameRooms','GameAttempts','Leaderboards','PlayerCheckpoints']) {
        if (getSheetDataAsObjects(table,false).some(r=>String(r.stage_id)===stageId)) throw new Error('STAGE_HAS_HISTORY');
      }
    }
    const deleted = deleteRowById('Stages', 'stage_id', stageId);
    if (!deleted) throw new Error('ไม่พบด่านที่ต้องการลบ');

    logActivity(session.admin_id, '', 'DELETE_STAGE', `Deleted stage ${stageId}`);
    return { deleted: true, stage_id: stageId };
  });
}

/**
 * Admin: Lists all questions (including correct_answer & inactive ones)
 */
function getAdminQuestions(token, payload) {
  checkAdminPermission(token, 'ADMIN');
  const stageId = payload && payload.stage_id ? String(payload.stage_id).trim() : '';
  let questions = contentJsonMode_() ? contentGetQuestions_() : getSheetDataAsObjects('Questions');

  if (stageId) {
    questions = questions.filter(q => String(q.stage_id) === stageId);
  }

  return questions.sort((a, b) => Number(a.sort_order) - Number(b.sort_order));
}

/**
 * Admin: Adds a new question to the bank
 */
function addQuestion(token, payload) {
  if(contentJsonMode_()) return contentAdminEdit_(token,payload,"ADD");
  const session = checkAdminPermission(token, 'ADMIN');
  const stageId = String((payload && payload.stage_id) || '').trim();
  const questionText = String((payload && payload.question_text) || '').trim();
  const correctAns = String((payload && payload.correct_answer) || '').trim().toUpperCase();

  if (!stageId || !questionText || !['A', 'B', 'C', 'D'].includes(correctAns)) {
    throw new Error('ข้อมูลข้อสอบไม่ครบถ้วน (ต้องระบุ stage_id, คำถาม และเฉลย A/B/C/D)');
  }

  return withScriptLock(() => {
    const existing = getSheetDataAsObjects('Questions').filter(q => String(q.stage_id) === stageId);
    const maxOrder = existing.reduce((max, q) => Math.max(max, Number(q.sort_order) || 0), 0);

    const newQuestion = {
      question_id: generateId('QST'),
      stage_id: stageId,
      question_text: questionText,
      option_a: String((payload && payload.option_a) || '').trim(),
      option_b: String((payload && payload.option_b) || '').trim(),
      option_c: String((payload && payload.option_c) || '').trim(),
      option_d: String((payload && payload.option_d) || '').trim(),
      correct_answer: correctAns,
      explanation: String((payload && payload.explanation) || '').trim(),
      score: Number(payload && payload.score) || 100,
      image_url: String((payload && payload.image_url) || '').trim(),
      sort_order: Number(payload && payload.sort_order) || (maxOrder + 1),
      is_active: payload && payload.is_active !== undefined ? Boolean(payload.is_active) : true
    };

    appendRowObject('Questions', newQuestion);
    logActivity(session.admin_id, '', 'ADD_QUESTION', `Added question ${newQuestion.question_id} to ${stageId}`);
    return newQuestion;
  });
}

/**
 * Admin: Updates an existing question
 */
function updateQuestion(token, payload) {
  if(contentJsonMode_()) return contentAdminEdit_(token,payload,"UPDATE");
  const session = checkAdminPermission(token, 'ADMIN');
  const questionId = String((payload && payload.question_id) || '').trim();
  if (!questionId) throw new Error('กรุณาระบุ question_id');

  return withScriptLock(() => {
    const updates = {};
    const fields = ['stage_id', 'question_text', 'option_a', 'option_b', 'option_c', 'option_d', 'explanation', 'image_url'];
    fields.forEach(f => {
      if (payload[f] !== undefined) updates[f] = String(payload[f]).trim();
    });

    if (payload.correct_answer !== undefined) {
      const ans = String(payload.correct_answer).trim().toUpperCase();
      if (!['A', 'B', 'C', 'D'].includes(ans)) throw new Error('เฉลยต้องเป็น A, B, C หรือ D เท่านั้น');
      updates.correct_answer = ans;
    }
    if (payload.score !== undefined) updates.score = Number(payload.score) || 100;
    if (payload.sort_order !== undefined) updates.sort_order = Number(payload.sort_order) || 1;
    if (payload.is_active !== undefined) updates.is_active = Boolean(payload.is_active);

    const updated = updateRowById('Questions', 'question_id', questionId, updates);
    if (!updated) throw new Error('ไม่พบข้อสอบที่ต้องการแก้ไข');

    logActivity(session.admin_id, '', 'UPDATE_QUESTION', `Updated question ${questionId}`);
    return updated;
  });
}

/**
 * Admin: Deletes a question
 */
function deleteQuestion(token, payload) {
  if(contentJsonMode_()) return contentAdminEdit_(token,payload,"DELETE");
  const session = checkAdminPermission(token, 'ADMIN');
  const questionId = String((payload && payload.question_id) || '').trim();
  if (!questionId) throw new Error('กรุณาระบุ question_id');

  return withScriptLock(() => {
    const deleted = deleteRowById('Questions', 'question_id', questionId);
    if (!deleted) throw new Error('ไม่พบข้อสอบที่ต้องการลบ');

    logActivity(session.admin_id, '', 'DELETE_QUESTION', `Deleted question ${questionId}`);
    return { deleted: true, question_id: questionId };
  });
}

/**
 * Admin: Toggles is_active flag on a question
 */
function toggleQuestion(token, payload) {
  if(contentJsonMode_()) return contentAdminEdit_(token,payload,"TOGGLE");
  const session = checkAdminPermission(token, 'ADMIN');
  const questionId = String((payload && payload.question_id) || '').trim();
  if (!questionId) throw new Error('กรุณาระบุ question_id');

  return withScriptLock(() => {
    const questions = getSheetDataAsObjects('Questions');
    const q = questions.find(item => String(item.question_id) === questionId);
    if (!q) throw new Error('ไม่พบข้อสอบที่ระบุ');

    const currentActive = !(String(q.is_active).toUpperCase() === 'FALSE' || q.is_active === false);
    const updated = updateRowById('Questions', 'question_id', questionId, {
      is_active: !currentActive
    });

    logActivity(session.admin_id, '', 'TOGGLE_QUESTION', `Toggled ${questionId} to ${!currentActive}`);
    return updated;
  });
}

/**
 * Admin: Batch updates sort_order for questions
 */
function reorderQuestions(token, payload) {
  if(contentJsonMode_()) return contentAdminEdit_(token,payload,"REORDER");
  const session = checkAdminPermission(token, 'ADMIN');
  const orderedIds = (payload && payload.ordered_ids) || [];
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
    throw new Error('กรุณาระบุรายการลำดับข้อสอบ');
  }

  return withScriptLock(() => {
    const orderMap = {};
    orderedIds.forEach((id, index) => {
      orderMap[String(id)] = index + 1;
    });

    const allQuestions = getSheetDataAsObjects('Questions');
    const updatedList = allQuestions.map(q => {
      if (orderMap[String(q.question_id)] !== undefined) {
        return Object.assign({}, q, { sort_order: orderMap[String(q.question_id)] });
      }
      return q;
    });

    replaceSheetData('Questions', updatedList);
    logActivity(session.admin_id, '', 'REORDER_QUESTIONS', `Reordered ${orderedIds.length} questions`);
    return { reordered: orderedIds.length };
  });
}

/**
 * Admin: Resets default 4 stages and 40 BUU Library questions
 */
function resetDefaultQuestions(token, payload) {
  if(contentJsonMode_()) { checkAdminPermission(token,"ADMIN"); throw new Error("JSON_MODE_OPERATION_NOT_READY"); }
  const session = checkAdminPermission(token, 'SUPER_ADMIN');
  return withScriptLock(() => {
    const result = seedDefaultStagesAndQuestions(true);
    logActivity(session.admin_id, '', 'RESET_DEFAULT_QUESTIONS', 'Reset all 4 stages and 40 default questions');
    return result;
  });
}

/**
 * Seeds 4 Distinct BUU Library Stages & 40 Educational Questions (10 per stage)
 */
function seedDefaultStagesAndQuestions(forceReset = false) {
  const existingStages = getSheetDataAsObjects('Stages');
  const existingQuestions = getSheetDataAsObjects('Questions');

  if (!forceReset && existingStages.length > 0 && existingQuestions.length > 0) {
    return { skipped: true, stages: existingStages.length, questions: existingQuestions.length };
  }

  const nowIso = new Date().toISOString();

  const defaultStages = [
    {
      stage_id: 'STG_01',
      stage_name: 'OPAC Detective (นักสืบสืบค้นทรัพยากร)',
      description: 'เรียนรู้เทคนิคการสืบค้นหนังสือและทรัพยากรสารสนเทศผ่านระบบ BUU OPAC การใช้ตัวดำเนินการบูลีน และเลขหมู่หนังสือ LC',
      theme: 'pastel-lavender',
      background: '',
      character_image: '',
      status: 'ACTIVE',
      question_limit: 10,
      created_at: nowIso,
      updated_at: nowIso
    },
    {
      stage_id: 'STG_02',
      stage_name: 'Library Explorer (นักสำรวจหอสมุด ม.บูรพา)',
      description: 'ทำความรู้จักบริการพื้นที่การเรียนรู้ ชั้นหนังสือ โซน Co-Working Space และบริการยืม-คืนทรัพยากรของสำนักหอสมุด ม.บูรพา',
      theme: 'mint-sky',
      background: '',
      character_image: '',
      status: 'ACTIVE',
      question_limit: 10,
      created_at: nowIso,
      updated_at: nowIso
    },
    {
      stage_id: 'STG_03',
      stage_name: 'Smart Study Challenge (ภารกิจฐานข้อมูลอิเล็กทรอนิกส์)',
      description: 'เจาะลึกการเข้าถึงฐานข้อมูลออนไลน์ E-Journals, E-Books, ThaiLIS และการใช้งานเครือข่ายนอกมหาวิทยาลัย (OpenAthens / VPN)',
      theme: 'peach-cream',
      background: '',
      character_image: '',
      status: 'ACTIVE',
      question_limit: 10,
      created_at: nowIso,
      updated_at: nowIso
    },
    {
      stage_id: 'STG_04',
      stage_name: 'The Library Master (ปรมาจารย์จริยธรรมและการอ้างอิง)',
      description: 'เชี่ยวชาญการประเมินความน่าเชื่อถือของสารสนเทศ การเขียนอ้างอิง APA 7th, โปรแกรมจัดการบรรณานุกรม และจริยธรรมทางวิชาการ',
      theme: 'royal-twilight',
      background: '',
      character_image: '',
      status: 'ACTIVE',
      question_limit: 10,
      created_at: nowIso,
      updated_at: nowIso
    }
  ];

  const defaultQuestions = [
    // ==================== STAGE 1: OPAC Detective (10 Questions) ====================
    {
      question_id: 'QST_0101', stage_id: 'STG_01', sort_order: 1, score: 100, is_active: true, image_url: '',
      question_text: 'ระบบสืบค้นทรัพยากรสารสนเทศหลักของสำนักหอสมุด มหาวิทยาลัยบูรพา มีชื่อเรียกว่าอะไร?',
      option_a: 'BUU OPAC (Online Public Access Catalog)',
      option_b: 'BUU E-Banking System',
      option_c: 'BUU Registrar Portal',
      option_d: 'BUU Smart Dormitory',
      correct_answer: 'A',
      explanation: 'BUU OPAC คือระบบฐานข้อมูลรายการทรัพยากรออนไลน์ที่ใช้ค้นหาหนังสือ วารสาร และสื่อโสตทัศน์ของสำนักหอสมุด ม.บูรพา'
    },
    {
      question_id: 'QST_0102', stage_id: 'STG_01', sort_order: 2, score: 100, is_active: true, image_url: '',
      question_text: 'สำนักหอสมุด มหาวิทยาลัยบูรพา ใช้ระบบการจัดหมวดหมู่หนังสือสากลระบบใดเป็นหลัก?',
      option_a: 'ระบบทศนิยมดิวอี้ (Dewey Decimal Classification - DDC)',
      option_b: 'ระบบหอสมุดรัฐสภาอเมริกัน (Library of Congress - LC)',
      option_c: 'ระบบจัดเรียงตามสีปกหนังสือ',
      option_d: 'ระบบจัดเรียงตามปีที่พิมพ์เท่านั้น',
      correct_answer: 'B',
      explanation: 'ห้องสมุดระดับอุดมศึกษาส่วนใหญ่รวมถึง ม.บูรพา ใช้ระบบหอสมุดรัฐสภาอเมริกัน (LC) ซึ่งขึ้นต้นด้วยตัวอักษรภาษาอังกฤษ A-Z'
    },
    {
      question_id: 'QST_0103', stage_id: 'STG_01', sort_order: 3, score: 100, is_active: true, image_url: '',
      question_text: 'หากต้องการค้นหาหนังสือที่เกี่ยวข้องกับ "การตลาด" และ "ดิจิทัล" โดยต้องมีทั้งสองคำปรากฏร่วมกัน ควรใช้ตัวดำเนินการบูลีน (Boolean Operator) ใด?',
      option_a: 'OR',
      option_b: 'NOT',
      option_c: 'AND',
      option_d: 'NEAR',
      correct_answer: 'C',
      explanation: 'ตัวดำเนินการ AND ใช้เชื่อมคำค้นเพื่อจำกัดขอบเขตให้แคบลง โดยผลลัพธ์ต้องมีคำค้นทั้งสองคำปรากฏอยู่ด้วย'
    },
    {
      question_id: 'QST_0104', stage_id: 'STG_01', sort_order: 4, score: 100, is_active: true, image_url: '',
      question_text: 'ข้อมูลส่วนใดในหน้าจอผลลัพธ์ OPAC ที่สำคัญที่สุดในการเดินไปหยิบหนังสือบนชั้นวาง?',
      option_a: 'เลขมาตรฐานสากลประจำหนังสือ (ISBN)',
      option_b: 'เลขเรียกหนังสือ (Call Number) และสถานะ (Status)',
      option_c: 'จำนวนหน้าของหนังสือ',
      option_d: 'ชื่อสำนักพิมพ์และโรงพิมพ์',
      correct_answer: 'B',
      explanation: 'เลขเรียกหนังสือ (Call Number) บอกตำแหน่งที่อยู่บนชั้นหนังสือ ส่วนสถานะ (Status) บอกว่าหนังสืออยู่บนชั้นหรือถูกยืมไปแล้ว'
    },
    {
      question_id: 'QST_0105', stage_id: 'STG_01', sort_order: 5, score: 100, is_active: true, image_url: '',
      question_text: 'หากค้นหาหนังสือในระบบ OPAC แล้วพบสถานะขึ้นว่า "CHECKED OUT" หรือ "DUE [วันที่]" หมายความว่าอย่างไร?',
      option_a: 'หนังสือชำรุดกำลังซ่อมแซม',
      option_b: 'หนังสือถูกสมาชิกท่านอื่นยืมออกไปแล้ว และจะครบกำหนดส่งคืนตามวันที่ระบุ',
      option_c: 'หนังสือสูญหายถาวร',
      option_d: 'หนังสืออยู่ในห้องหนังสือหายาก ห้ามอ่าน',
      correct_answer: 'B',
      explanation: 'สถานะ DUE หมายถึงหนังสือถูกยืมออกไปแล้ว โดยผู้ใช้งานสามารถกดจอง (Hold/Request) ผ่านระบบออนไลน์ได้'
    },
    {
      question_id: 'QST_0106', stage_id: 'STG_01', sort_order: 6, score: 100, is_active: true, image_url: '',
      question_text: 'การใส่เครื่องหมายอัญประกาศครอบกลุ่มคำ เช่น "Artificial Intelligence" ในช่องสืบค้นมีประโยชน์อย่างไร?',
      option_a: 'ค้นหาคำที่มีความหมายตรงกันข้าม',
      option_b: 'ค้นหาเฉพาะคำที่สะกดผิด',
      option_c: 'ค้นหาคำทั้งวลีที่เรียงต่อกันตรงตัวตามลำดับที่ระบุ (Exact Phrase)',
      option_d: 'ค้นหาเฉพาะหนังสือภาษาไทยเท่านั้น',
      correct_answer: 'C',
      explanation: 'Phrase Searching ด้วยเครื่องหมายคำพูด "..." ช่วยให้ระบบค้นหาคำที่เรียงต่อกันเป็นกลุ่มคำเฉพาะเจาะจง ลดผลลัพธ์ที่ไม่เกี่ยวข้อง'
    },
    {
      question_id: 'QST_0107', stage_id: 'STG_01', sort_order: 7, score: 100, is_active: true, image_url: '',
      question_text: 'เลขเรียกหนังสือระบบ LC ที่ขึ้นต้นด้วยหมวดอักษร "Q" (เช่น QA76.73) เกี่ยวข้องกับสาขาวิชาใด?',
      option_a: 'วิทยาศาสตร์และวิทยาการคอมพิวเตอร์ (Science & Computer Science)',
      option_b: 'ดนตรีและการละคร (Music)',
      option_c: 'ประวัติศาสตร์ไทย (History)',
      option_d: 'เกษตรศาสตร์และประมง (Agriculture)',
      correct_answer: 'A',
      explanation: 'ในระบบ LC หมวด Q คือวิทยาศาสตร์ (Science) โดย QA คือคณิตศาสตร์และวิทยาการคอมพิวเตอร์'
    },
    {
      question_id: 'QST_0108', stage_id: 'STG_01', sort_order: 8, score: 100, is_active: true, image_url: '',
      question_text: 'สัญลักษณ์ "*" (Truncation) ท้ายรากศัพท์ เช่น educat* ในการสืบค้นฐานข้อมูลหมายถึงอะไร?',
      option_a: 'ตัดคำนั้นออกจากผลการค้นหา',
      option_b: 'ค้นหาทุกคำที่ขึ้นต้นด้วย educat เช่น educate, education, educational',
      option_c: 'ค้นหาเฉพาะบทความที่ได้รับรางวัล',
      option_d: 'จำกัดปีที่พิมพ์เฉพาะปีปัจจุบัน',
      correct_answer: 'B',
      explanation: 'Truncation (*) ใช้แทนตัวอักษรที่ตามหลังรากศัพท์ได้ไม่จำกัดจำนวน ช่วยให้ได้คำศัพท์ที่ผันรูปหลากหลายครบถ้วน'
    },
    {
      question_id: 'QST_0109', stage_id: 'STG_01', sort_order: 9, score: 100, is_active: true, image_url: '',
      question_text: 'ตัวดำเนินการบูลีน "NOT" ใช้ในสถานการณ์ใด?',
      option_a: 'ต้องการรวมคำพ้องความหมายเข้าด้วยกัน',
      option_b: 'ต้องการตัดคำที่ไม่ต้องการออกจากผลการสืบค้น เช่น jaguar NOT car',
      option_c: 'ต้องการค้นหาเฉพาะชื่อผู้แต่ง',
      option_d: 'ต้องการเรียงลำดับผลลัพธ์ตามตัวอักษร',
      correct_answer: 'B',
      explanation: 'NOT ใช้คัดกรองผลลัพธ์ที่มีคำที่ไม่ต้องการออกไป เช่น ค้นหาเสือจากัวร์โดยไม่เอารถยนต์ยี่ห้อ Jaguar'
    },
    {
      question_id: 'QST_0110', stage_id: 'STG_01', sort_order: 10, score: 100, is_active: true, image_url: '',
      question_text: 'หากต้องการค้นหางานวิจัยระดับปริญญานิพนธ์ของนิสิตมหาวิทยาลัยบูรพา ควรเลือกประเภททรัพยากรใดในระบบสืบค้น?',
      option_a: 'Fiction / นวนิยาย',
      option_b: 'Thesis / วิทยานิพนธ์และงานวิจัย (BUUIR)',
      option_c: 'Audio Visual / สื่อโสตทัศน์',
      option_d: 'Daily Newspapers / หนังสือพิมพ์รายวัน',
      correct_answer: 'B',
      explanation: 'วิทยานิพนธ์และสารนิพนธ์ของ ม.บูรพา จัดเก็บอยู่ในหมวด Thesis และคลังปัญญาของมหาวิทยาลัย (BUU Institutional Repository - BUUIR)'
    },

    // ==================== STAGE 2: Library Explorer (10 Questions) ====================
    {
      question_id: 'QST_0201', stage_id: 'STG_02', sort_order: 1, score: 100, is_active: true, image_url: '',
      question_text: 'นิสิตระดับปริญญาตรี มหาวิทยาลัยบูรพา สามารถยืมหนังสือทั่วไปได้สูงสุดกี่เล่ม และระยะเวลากี่วัน?',
      option_a: '5 เล่ม นาน 7 วัน',
      option_b: '15 เล่ม นาน 14 วัน',
      option_c: '30 เล่ม นาน 60 วัน',
      option_d: '2 เล่ม นาน 3 วัน',
      correct_answer: 'B',
      explanation: 'นิสิตระดับปริญญาตรีมีสิทธิ์ยืมหนังสือทั่วไปได้สูงสุด 15 เล่ม ระยะเวลา 14 วัน (และสามารถยืมต่อออนไลน์ได้หากไม่มีผู้จอง)'
    },
    {
      question_id: 'QST_0202', stage_id: 'STG_02', sort_order: 2, score: 100, is_active: true, image_url: '',
      question_text: 'หากต้องการใช้ห้องประชุมกลุ่มย่อย (Group Study Room) หรือห้องติวหนังสือในสำนักหอสมุด ต้องดำเนินการอย่างไร?',
      option_a: 'เดินเข้าไปนั่งได้ทันทีโดยไม่ต้องลงทะเบียน',
      option_b: 'จองผ่านระบบจองห้องออนไลน์ของหอสมุด และยืนยันการเข้าใช้งานตามเวลาที่กำหนด',
      option_c: 'เขียนจดหมายขออนุญาตอธิการบดีล่วงหน้า 1 เดือน',
      option_d: 'ชำระค่าบริการชั่วโมงละ 500 บาท',
      correct_answer: 'B',
      explanation: 'นิสิตสามารถจองห้องศึกษาค้นคว้ากลุ่มผ่านระบบออนไลน์ของสำนักหอสมุด ม.บูรพา ได้ฟรี โดยใช้รหัสนิสิตในการจองและเช็กอิน'
    },
    {
      question_id: 'QST_0203', stage_id: 'STG_02', sort_order: 3, score: 100, is_active: true, image_url: '',
      question_text: 'หนังสือประเภทใดที่ไม่สามารถยืมออกนอกห้องสมุดได้ (ใช้ศึกษาภายในห้องสมุดเท่านั้น)?',
      option_a: 'หนังสือนวนิยายแปล',
      option_b: 'หนังสืออ้างอิง (Reference Books - อักษร R) และวารสารฉบับปัจจุบัน',
      option_c: 'หนังสือหมวดวิทยาการคอมพิวเตอร์',
      option_d: 'หนังสือพ็อกเก็ตบุ๊กทั่วไป',
      correct_answer: 'B',
      explanation: 'หนังสืออ้างอิง (ที่มีตัวอักษร อ. หรือ R นำหน้าเลขเรียกหนังสือ) เช่น พจนานุกรม สารานุกรม มีไว้สำหรับค้นคว้าอ้างอิงภายในหอสมุดเท่านั้น'
    },
    {
      question_id: 'QST_0204', stage_id: 'STG_02', sort_order: 4, score: 100, is_active: true, image_url: '',
      question_text: 'เครื่องยืม-คืนหนังสืออัตโนมัติ (Self-Check Machine) ของสำนักหอสมุด ใช้เทคโนโลยีใดในการอ่านข้อมูลหนังสือ?',
      option_a: 'RFID (Radio Frequency Identification)',
      option_b: 'เครื่องพิมพ์ดีดไฟฟ้า',
      option_c: 'แผ่นฟลอปปีดิสก์',
      option_d: 'การสแกนลายนิ้วมือบนปกหนังสือ',
      correct_answer: 'A',
      explanation: 'สำนักหอสมุดติดตั้งระบบ RFID ทำให้สามารถวางหนังสือซ้อนกันหลายเล่มเพื่อยืมหรือคืนผ่านเครื่องอัตโนมัติได้อย่างรวดเร็ว'
    },
    {
      question_id: 'QST_0205', stage_id: 'STG_02', sort_order: 5, score: 100, is_active: true, image_url: '',
      question_text: 'หากหนังสือที่ต้องการยืมไม่มีให้บริการในสำนักหอสมุด ม.บูรพา นิสิตสามารถใช้บริการใดเพื่อขอยืมจากห้องสมุดสถาบันอื่นได้?',
      option_a: 'บริการยืมระหว่างห้องสมุด (Interlibrary Loan - ILL)',
      option_b: 'บริการฝากซื้อของออนไลน์',
      option_c: 'บริการถ่ายเอกสารสี',
      option_d: 'บริการซ่อมแซมหนังสือ',
      correct_answer: 'A',
      explanation: 'บริการยืมระหว่างห้องสมุด (ILL) ช่วยอำนวยความสะดวกในการขอยืมตัวเล่มหรือขอสำเนาบทความจากเครือข่ายห้องสมุดสถาบันอุดมศึกษาทั่วประเทศ'
    },
    {
      question_id: 'QST_0206', stage_id: 'STG_02', sort_order: 6, score: 100, is_active: true, image_url: '',
      question_text: 'ข้อใดคือมารยาทและข้อปฏิบัติที่ถูกต้องในการเข้าใช้พื้นที่ Quiet Zone (โซนเงียบ) ของหอสมุด?',
      option_a: 'เปิดลำโพงดูวิดีโอติวหนังสือร่วมกับเพื่อน',
      option_b: 'ปิดเสียงโทรศัพท์มือถือ งดใช้เสียงสนทนา และใช้พื้นที่เพื่ออ่านหนังสืออย่างสงบ',
      option_c: 'นำอาหารคาวและเครื่องดื่มที่ไม่มีฝาปิดเข้ามารับประทาน',
      option_d: 'รับโทรศัพท์คุยธุระเสียงดัง',
      correct_answer: 'B',
      explanation: 'Quiet Zone จัดเตรียมไว้สำหรับผู้ที่ต้องการสมาธิสูง จึงต้องงดใช้เสียงและปิดเสียงอุปกรณ์สื่อสารทุกชนิด'
    },
    {
      question_id: 'QST_0207', stage_id: 'STG_02', sort_order: 7, score: 100, is_active: true, image_url: '',
      question_text: 'กรณีต้องการคืนหนังสือนอกเวลาทำการของสำนักหอสมุด นิสิตสามารถทำได้อย่างไร?',
      option_a: 'วางทิ้งไว้หน้าประตูทางเข้า',
      option_b: 'หย่อนหนังสือลงในตู้รับคืนหนังสืออัตโนมัติ (Book Drop) หน้าอาคารหอสมุด',
      option_c: 'นำกลับบ้านและรอเปิดเทอมหน้า',
      option_d: 'ฝากไว้ที่ร้านสะดวกซื้อใกล้เคียง',
      correct_answer: 'B',
      explanation: 'ตู้ Book Drop เปิดให้บริการตลอด 24 ชั่วโมง เจ้าหน้าที่จะทำการตัดยอดการคืนให้ในวันทำการถัดไป'
    },
    {
      question_id: 'QST_0208', stage_id: 'STG_02', sort_order: 8, score: 100, is_active: true, image_url: '',
      question_text: 'บริการ "Book Delivery" หรือบริการจัดส่งหนังสือของสำนักหอสมุด ม.บูรพา มีวัตถุประสงค์เพื่ออะไร?',
      option_a: 'ส่งหนังสือไปขายตามร้านหนังสือ',
      option_b: 'อำนวยความสะดวกจัดส่งหนังสือที่ยืมไปยังคณะ/หน่วยงาน หรือทางไปรษณีย์ให้แก่สมาชิก',
      option_c: 'จัดส่งอาหารกลางวันให้นิสิต',
      option_d: 'รับบริจาคเสื้อผ้าเก่า',
      correct_answer: 'B',
      explanation: 'บริการ Book Delivery ช่วยให้อาจารย์ บุคลากร และนิสิต สามารถขอยืมหนังสือออนไลน์และรับเล่มได้โดยไม่ต้องเดินทางมาที่หอสมุดด้วยตนเอง'
    },
    {
      question_id: 'QST_0209', stage_id: 'STG_02', sort_order: 9, score: 100, is_active: true, image_url: '',
      question_text: 'หากต้องการความช่วยเหลือในการสืบค้นข้อมูลวิจัยหรือการเลือกใช้ฐานข้อมูล ควรติดต่อจุดบริการใด?',
      option_a: 'เคาน์เตอร์บริการตอบคำถามและช่วยการค้นคว้า (Reference & Information Desk)',
      option_b: 'แผนกซ่อมบำรุงอาคาร',
      option_c: 'ห้องควบคุมระบบไฟฟ้า',
      option_d: 'ศูนย์อาหารมหาวิทยาลัย',
      correct_answer: 'A',
      explanation: 'บรรณารักษ์ประจำจุดบริการตอบคำถามและช่วยการค้นคว้าพร้อมให้คำปรึกษาด้านการสืบค้นเชิงลึกและงานวิจัย'
    },
    {
      question_id: 'QST_0210', stage_id: 'STG_02', sort_order: 10, score: 100, is_active: true, image_url: '',
      question_text: 'สิ่งใดใช้เป็นหลักฐานยืนยันตัวตนในการผ่านประตูอัตโนมัติและยืมทรัพยากรของสำนักหอสมุด ม.บูรพา?',
      option_a: 'บัตรประจำตัวนิสิต / บุคลากร หรือ Virtual ID ผ่านแอปพลิเคชัน',
      option_b: 'ใบเสร็จค่าลงทะเบียนเรียนเทอมแรก',
      option_c: 'บัตรสมาชิกห้างสรรพสินค้า',
      option_d: 'สมุดบัญชีธนาคาร',
      correct_answer: 'A',
      explanation: 'นิสิตและบุคลากรสามารถใช้บัตรประจำตัวหรือระบบแสดงตัวตนดิจิทัล (Virtual Student/Staff ID) เพื่อเข้าใช้บริการได้ทันที'
    },

    // ==================== STAGE 3: Smart Study Challenge (10 Questions) ====================
    {
      question_id: 'QST_0301', stage_id: 'STG_03', sort_order: 1, score: 100, is_active: true, image_url: '',
      question_text: 'เมื่อนิสิตอยู่ที่หอพักหรือที่บ้าน (นอกเครือข่ายอินเทอร์เน็ตมหาวิทยาลัย) ต้องการดาวน์โหลดบทความจากฐานข้อมูล ScienceDirect หรือ IEEE ต้องเข้าใช้งานผ่านระบบใด?',
      option_a: 'เข้าผ่านเว็บไซต์ Google ทั่วไปแล้วกดซื้อบทความ',
      option_b: 'เข้าสู่ระบบผ่าน OpenAthens หรือ BUU VPN โดยใช้บัญชี Buu Account',
      option_c: 'สมัครสมาชิกใหม่ด้วยอีเมลส่วนตัวฟรี',
      option_d: 'ไม่สามารถเข้าใช้งานนอกมหาวิทยาลัยได้ทุกกรณี',
      correct_answer: 'B',
      explanation: 'OpenAthens และ BUU VPN ช่วยยืนยันสิทธิ์ความเป็นสมาชิกของ ม.บูรพา ทำให้เข้าถึงฐานข้อมูลที่หอสมุดบอกรับได้จากทุกที่ทั่วโลก'
    },
    {
      question_id: 'QST_0302', stage_id: 'STG_03', sort_order: 2, score: 100, is_active: true, image_url: '',
      question_text: 'ระบบสืบค้นแบบ Single Search ที่ช่วยให้ค้นหาข้อมูลจากทุกฐานข้อมูลและหนังสือในห้องสมุดพร้อมกันในช่องเดียวของ ม.บูรพา คือระบบใด?',
      option_a: 'BUU Discovery Service (EDS)',
      option_b: 'BUU Reg Online',
      option_c: 'BUU Moodle',
      option_d: 'BUU Wi-Fi',
      correct_answer: 'A',
      explanation: 'BUU Discovery Service รวบรวมทรัพยากรทั้งตัวเล่มใน OPAC, E-Books, E-Journals และคลังปัญญาไว้ในจุดสืบค้นเดียว'
    },
    {
      question_id: 'QST_0303', stage_id: 'STG_03', sort_order: 3, score: 100, is_active: true, image_url: '',
      question_text: 'ฐานข้อมูลใดเป็นแหล่งรวมวิทยานิพนธ์และงานวิจัยฉบับเต็มของสถาบันอุดมศึกษาในประเทศไทย?',
      option_a: 'ThaiLIS Digital Collection (TDC)',
      option_b: 'IMDb',
      option_c: 'TripAdvisor',
      option_d: 'GitHub',
      correct_answer: 'A',
      explanation: 'ThaiLIS (TDC) คือเครือข่ายห้องสมุดสถาบันอุดมศึกษาไทยที่รวบรวมวิทยานิพนธ์และรายงานการวิจัยฉบับเต็มของมหาวิทยาลัยต่างๆ ในไทย'
    },
    {
      question_id: 'QST_0304', stage_id: 'STG_03', sort_order: 4, score: 100, is_active: true, image_url: '',
      question_text: 'ฐานข้อมูล Scopus และ Web of Science มีจุดเด่นสำคัญอย่างไรต่อนักวิจัยและนิสิต?',
      option_a: 'เป็นฐานข้อมูลรวมสูตรอาหารนานาชาติ',
      option_b: 'เป็นฐานข้อมูลบรรณานุกรมและดัชนีการอ้างอิง (Citation Index) ที่ใช้ตรวจสอบคุณภาพวารสารวิชาการระดับนานาชาติ',
      option_c: 'เป็นเว็บสำหรับดูภาพยนตร์สารคดี',
      option_d: 'เป็นระบบจองตั๋วเครื่องบิน',
      correct_answer: 'B',
      explanation: 'Scopus และ Web of Science ใช้สืบค้นบทความวิจัยคุณภาพสูง ตรวจสอบค่า Impact Factor, Quartile (Q1-Q4) และการถูกอ้างอิง'
    },
    {
      question_id: 'QST_0305', stage_id: 'STG_03', sort_order: 5, score: 100, is_active: true, image_url: '',
      question_text: 'ฐานข้อมูล "TCI" (Thai-Journal Citation Index Centre) ใช้สำหรับตรวจสอบข้อมูลใด?',
      option_a: 'คุณภาพและกลุ่มมาตรฐานของวารสารวิชาการในประเทศไทย (TCI กลุ่ม 1, กลุ่ม 2)',
      option_b: 'พยากรณ์อากาศประจำวันในจังหวัดชลบุรี',
      option_c: 'อัตราแลกเปลี่ยนเงินตราต่างประเทศ',
      option_d: 'ตารางเดินรถโดยสารสาธารณะ',
      correct_answer: 'A',
      explanation: 'ศูนย์ดัชนีการอ้างอิงวารสารไทย (TCI) ทำหน้าที่ประเมินและจัดกลุ่มคุณภาพวารสารวิชาการที่ตีพิมพ์ในประเทศไทย'
    },
    {
      question_id: 'QST_0306', stage_id: 'STG_03', sort_order: 6, score: 100, is_active: true, image_url: '',
      question_text: 'รหัส "DOI" (Digital Object Identifier) ที่ปรากฏบนบทความวิจัยออนไลน์มีหน้าที่อะไร?',
      option_a: 'รหัสผ่านสำหรับเปิดไฟล์ PDF',
      option_b: 'รหัสประจำตัวถาวรของวัตถุดิจิทัล ที่ใช้ระบุตำแหน่งและอ้างอิงบทความได้อย่างแม่นยำไม่เปลี่ยนแปลงแม้ย้าย URL',
      option_c: 'จำนวนเงินค่าตีพิมพ์บทความ',
      option_d: 'หมายเลขโทรศัพท์ของผู้เขียนบทความ',
      correct_answer: 'B',
      explanation: 'DOI ทำหน้าที่เหมือนเลขบัตรประชาชนของบทความวิชาการออนไลน์ ทำให้ลิงก์อ้างอิงเข้าถึงบทความต้นฉบับได้เสมอ'
    },
    {
      question_id: 'QST_0307', stage_id: 'STG_03', sort_order: 7, score: 100, is_active: true, image_url: '',
      question_text: 'Open Access Journal หมายถึงวารสารวิชาการรูปแบบใด?',
      option_a: 'วารสารที่ต้องเสียค่าสมัครสมาชิกแพงที่สุด',
      option_b: 'วารสารที่เปิดให้ผู้อ่านเข้าถึง อ่าน และดาวน์โหลดบทความฉบับเต็มได้ฟรีโดยไม่มีค่าใช้จ่าย',
      option_c: 'วารสารที่อ่านได้เฉพาะในห้องสมุดรัฐสภา',
      option_d: 'วารสารที่ตีพิมพ์เฉพาะบทคัดย่อเท่านั้น',
      correct_answer: 'B',
      explanation: 'Open Access ส่งเสริมการเข้าถึงองค์ความรู้ทางวิชาการอย่างเสรี ผู้วิจัยและนิสิตสามารถดาวน์โหลดฉบับเต็มไปศึกษาได้ทันที'
    },
    {
      question_id: 'QST_0308', stage_id: 'STG_03', sort_order: 8, score: 100, is_active: true, image_url: '',
      question_text: 'หากต้องการอ่านหนังสืออิเล็กทรอนิกส์ (E-Books) ภาษาไทยและภาษาอังกฤษของสำนักหอสมุด ม.บูรพา ผ่านแท็บเล็ต สามารถใช้งานแพลตฟอร์มใดได้บ้าง?',
      option_a: '2ebook Library, ProQuest Ebook Central และ CU e-Library',
      option_b: 'Spotify และ Joox',
      option_c: 'Steam และ Epic Games',
      option_d: 'Shopee และ Lazada',
      correct_answer: 'A',
      explanation: 'สำนักหอสมุดบอกรับแพลตฟอร์ม E-Book ชั้นนำทั้งภาษาไทย (เช่น 2ebook, CU e-Library) และต่างประเทศ (ProQuest Ebook Central)'
    },
    {
      question_id: 'QST_0309', stage_id: 'STG_03', sort_order: 9, score: 100, is_active: true, image_url: '',
      question_text: 'การคัดกรองผลการสืบค้น (Limit/Filter) ในฐานข้อมูลออนไลน์ด้วยตัวเลือก "Peer-Reviewed" หรือ "Scholarly Journals" มีประโยชน์อย่างไร?',
      option_a: 'ได้เฉพาะข่าวบันเทิงล่าสุด',
      option_b: 'มั่นใจได้ว่าบทความผ่านการประเมินคุณภาพจากผู้ทรงคุณวุฒิในสาขาวิชาก่อนตีพิมพ์',
      option_c: 'ได้เฉพาะบทความที่มีความยาวไม่เกิน 1 หน้า',
      option_d: 'ได้เฉพาะบทความที่ไม่มีรายการอ้างอิง',
      correct_answer: 'B',
      explanation: 'Peer-Reviewed Journal คือวารสารที่มีผู้เชี่ยวชาญ (Reviewers) ตรวจสอบความถูกต้องทางวิชาการก่อนเผยแพร่ จึงมีความน่าเชื่อถือสูง'
    },
    {
      question_id: 'QST_0310', stage_id: 'STG_03', sort_order: 10, score: 100, is_active: true, image_url: '',
      question_text: 'ฐานข้อมูล "PubMed" และ "CINAHL" เหมาะสำหรับการสืบค้นข้อมูลในกลุ่มสาขาวิชาใดมากที่สุด?',
      option_a: 'วิศวกรรมโยธาและสถาปัตยกรรม',
      option_b: 'วิทยาศาสตร์สุขภาพ การแพทย์ พยาบาล และสาธารณสุข',
      option_c: 'ศิลปกรรมศาสตร์และการออกแบบ',
      option_d: 'นิติศาสตร์และรัฐศาสตร์',
      correct_answer: 'B',
      explanation: 'PubMed และ CINAHL เป็นฐานข้อมูลหลักระดับโลกทางด้านการแพทย์ พยาบาลศาสตร์ และวิทยาศาสตร์สุขภาพ'
    },

    // ==================== STAGE 4: The Library Master (10 Questions) ====================
    {
      question_id: 'QST_0401', stage_id: 'STG_04', sort_order: 1, score: 100, is_active: true, image_url: '',
      question_text: 'การนำผลงานหรือข้อความของผู้อื่นมาใส่ในรายงานของตนโดยไม่อ้างอิงแหล่งที่มา และแอบอ้างว่าเป็นผลงานของตนเอง เรียกว่าอะไร?',
      option_a: 'Peer Review (การประเมินโดยผู้ทรงคุณวุฒิ)',
      option_b: 'Plagiarism (การโจรกรรมทางวรรณกรรม / การคัดลอกผลงาน)',
      option_c: 'Citation Indexing (การจัดทำดัชนีการอ้างอิง)',
      option_d: 'Brainstorming (การระดมสมอง)',
      correct_answer: 'B',
      explanation: 'Plagiarism เป็นการละเมิดจริยธรรมทางวิชาการอย่างร้ายแรง สามารถป้องกันได้ด้วยการเรียบเรียงใหม่ (Paraphrase) และอ้างอิงให้ถูกต้อง'
    },
    {
      question_id: 'QST_0402', stage_id: 'STG_04', sort_order: 2, score: 100, is_active: true, image_url: '',
      question_text: 'เกณฑ์ "CRAAP Test" ที่ใช้ประเมินความน่าเชื่อถือของแหล่งสารสนเทศ ตัวอักษร "C" ตัวแรกหมายถึงข้อใด?',
      option_a: 'Currency (ความทันสมัยของข้อมูลและปีที่เผยแพร่)',
      option_b: 'Color (ความสวยงามของสีสันในเว็บไซต์)',
      option_c: 'Cost (ราคาจำหน่ายของหนังสือ)',
      option_d: 'Country (ประเทศที่ผลิตคอมพิวเตอร์)',
      correct_answer: 'A',
      explanation: 'CRAAP ย่อมาจาก Currency (ความทันสมัย), Relevance (ความตรงประเด็น), Authority (ความน่าเชื่อถือของผู้แต่ง), Accuracy (ความถูกต้อง), Purpose (วัตถุประสงค์)'
    },
    {
      question_id: 'QST_0403', stage_id: 'STG_04', sort_order: 3, score: 100, is_active: true, image_url: '',
      question_text: 'ซอฟต์แวร์จัดการบรรณานุกรม (Reference Management Software) ที่ช่วยจัดเก็บข้อมูลอ้างอิงและสร้างบรรณานุกรมอัตโนมัติใน Microsoft Word คือข้อใด?',
      option_a: 'EndNote, Zotero และ Mendeley',
      option_b: 'Adobe Photoshop และ Illustrator',
      option_c: 'VLC Media Player',
      option_d: 'WinRAR และ 7-Zip',
      correct_answer: 'A',
      explanation: 'EndNote, Zotero และ Mendeley เป็นเครื่องมือมาตรฐานในการจัดการรายการอ้างอิงและบรรณานุกรมอัตโนมัติตามรูปแบบสากล เช่น APA 7th'
    },
    {
      question_id: 'QST_0404', stage_id: 'STG_04', sort_order: 4, score: 100, is_active: true, image_url: '',
      question_text: 'การอ้างอิงในเนื้อหา (In-text Citation) ตามรูปแบบ APA 7th Edition สำหรับผู้แต่ง 1 คน ควรเขียนอย่างไร?',
      option_a: '(สมชาย ใจดี, 2567)',
      option_b: '(สมชาย ใจดี, หน้า 15, สำนักพิมพ์จุฬาฯ)',
      option_c: '[สมชาย ใจดี - อ้างอิงจากอินเทอร์เน็ต]',
      option_d: '(นายสมชาย ใจดี, ปริญญาเอก, 2567)',
      correct_answer: 'A',
      explanation: 'รูปแบบ APA 7th ใช้ระบบ (ชื่อผู้แต่ง, ปีที่พิมพ์) โดยไม่ต้องใส่คำนำหน้านาม ยศ หรือตำแหน่งทางวิชาการ'
    },
    {
      question_id: 'QST_0405', stage_id: 'STG_04', sort_order: 5, score: 100, is_active: true, image_url: '',
      question_text: 'ในรูปแบบการอ้างอิง APA 7th Edition หากผลงานมีผู้แต่งตั้งแต่ 3 คนขึ้นไป การอ้างอิงในเนื้อหา (In-text Citation) ตั้งแต่ครั้งแรกต้องเขียนอย่างไร?',
      option_a: 'ใส่ชื่อผู้แต่งทุกคนทุกครั้ง',
      option_b: 'ใส่ชื่อผู้แต่งคนแรกตามด้วย "และคณะ" (ภาษาไทย) หรือ "et al." (ภาษาอังกฤษ)',
      option_c: 'ใส่เฉพาะปีที่พิมพ์โดยไม่ต้องใส่ชื่อผู้แต่ง',
      option_d: 'ใส่เฉพาะชื่อสำนักพิมพ์',
      correct_answer: 'B',
      explanation: 'ตามเกณฑ์ APA 7th ผลงานที่มีผู้แต่ง 3 คนขึ้นไป ให้ย่อเหลือชื่อคนแรกตามด้วย "และคณะ" หรือ "et al." ตั้งแต่การอ้างอิงครั้งแรก'
    },
    {
      question_id: 'QST_0406', stage_id: 'STG_04', sort_order: 6, score: 100, is_active: true, image_url: '',
      question_text: 'เครื่องมือ "Turnitin" หรือ "อักขราวิสุทธิ์" ที่มหาวิทยาลัยบูรพาให้บริการ มีวัตถุประสงค์หลักเพื่ออะไร?',
      option_a: 'ตรวจสอบความคล้ายคลึงของข้อความ (Similarity Check) เพื่อป้องกันการคัดลอกผลงานทางวิชาการ',
      option_b: 'แปลภาษาไทยเป็นภาษาอังกฤษอัตโนมัติ 100%',
      option_c: 'ออกแบบปกวิทยานิพนธ์',
      option_d: 'คำนวณเกรดเฉลี่ยสะสม (GPAX)',
      correct_answer: 'A',
      explanation: 'Turnitin และอักขราวิสุทธิ์ ใช้ตรวจสอบความซ้ำซ้อนของเนื้อหาในวิทยานิพนธ์และบทความวิจัยก่อนการเผยแพร่'
    },
    {
      question_id: 'QST_0407', stage_id: 'STG_04', sort_order: 7, score: 100, is_active: true, image_url: '',
      question_text: 'สัญลักษณ์สัญญาอนุญาตแบบเปิด "Creative Commons (CC BY)" หมายความว่าอย่างไร?',
      option_a: 'ห้ามนำไปใช้ในทุกกรณี',
      option_b: 'อนุญาตให้นำไปใช้ ดัดแปลง และเผยแพร่ได้ โดยต้องระบุแหล่งที่มา (Attribution) ของเจ้าของผลงาน',
      option_c: 'ต้องจ่ายค่าลิขสิทธิ์ก่อนอ่านทุกครั้ง',
      option_d: 'อนุญาตให้แอบอ้างเป็นเจ้าของผลงานได้',
      correct_answer: 'B',
      explanation: 'CC BY (Attribution) เปิดโอกาสให้นำผลงานไปต่อยอดได้อย่างเสรี ภายใต้เงื่อนไขสำคัญคือต้องให้เครดิตอ้างอิงผู้สร้างสรรค์เดิม'
    },
    {
      question_id: 'QST_0408', stage_id: 'STG_04', sort_order: 8, score: 100, is_active: true, image_url: '',
      question_text: 'ในการเรียบเรียงความใหม่ (Paraphrasing) จากบทความวิชาการ ข้อใดปฏิบัติได้ถูกต้องตามหลักวิชาการ?',
      option_a: 'คัดลอกข้อความมาทั้งหมดแล้วเปลี่ยนคำเชื่อมเพียง 2 คำโดยไม่อ้างอิง',
      option_b: 'อ่านทำความเข้าใจแก่นความคิด แล้วเขียนอธิบายด้วยสำนวนภาษาของตนเอง พร้อมระบุแหล่งอ้างอิงเจ้าของแนวคิดเดิม',
      option_c: 'ใช้ Google Translate แปลกลับไปกลับมาแล้วนำมาส่งทันที',
      option_d: 'คัดลอกข้อความมาทั้งหมดโดยไม่ใส่เครื่องหมายคำพูด',
      correct_answer: 'B',
      explanation: 'การ Paraphrase ที่ถูกต้องคือการถ่ายทอดแนวคิดเดิมด้วยภาษาของเราเองอย่างครบถ้วน และยังคงต้องอ้างอิงที่มาของแนวคิดนั้นเสมอ'
    },
    {
      question_id: 'QST_0409', stage_id: 'STG_04', sort_order: 9, score: 100, is_active: true, image_url: '',
      question_text: 'ข้อใดคือความแตกต่างสำคัญระหว่าง "แหล่งสารสนเทศปฐมภูมิ (Primary Source)" และ "แหล่งสารสนเทศทุติยภูมิ (Secondary Source)"?',
      option_a: 'ปฐมภูมิคือข้อมูลต้นฉบับที่เกิดจากผู้วิจัยหรือผู้พบเห็นเหตุการณ์โดยตรง ส่วนทุติยภูมิคือการรวบรวม วิเคราะห์ หรือสรุปจากแหล่งปฐมภูมิอีกทอดหนึ่ง',
      option_b: 'ปฐมภูมิคือหนังสือระดับประถมศึกษา ส่วนทุติยภูมิคือหนังสือระดับมัธยมศึกษา',
      option_c: 'ปฐมภูมิอยู่ในรูปแบบกระดาษเท่านั้น ส่วนทุติยภูมิอยู่ในรูปแบบดิจิทัลเท่านั้น',
      option_d: 'ไม่มีความแตกต่างกัน ใช้แทนกันได้ทั้งหมด',
      correct_answer: 'A',
      explanation: 'รายงานผลการทดลองต้นฉบับ วิทยานิพนธ์ และข้อมูลสถิติจากแหล่งผลิตโดยตรงจัดเป็น Primary Source ส่วนสารานุกรมหรือบทความปริทัศน์จัดเป็น Secondary Source'
    },
    {
      question_id: 'QST_0410', stage_id: 'STG_04', sort_order: 10, score: 100, is_active: true, image_url: '',
      question_text: 'การใช้ปัญญาประดิษฐ์เชิงรู้สร้าง (Generative AI) ในการทำงานวิชาการอย่างมีจริยธรรม ควรปฏิบัติอย่างไร?',
      option_a: 'ให้ AI เขียนรายงานทั้งหมดแล้วส่งโดยไม่อ่านตรวจสอบความถูกต้อง',
      option_b: 'ใช้เป็นเครื่องมือช่วยระดมความคิดหรือตรวจสอบโครงสร้าง ตรวจสอบข้อเท็จจริงและแหล่งอ้างอิงต้นฉบับเสมอ และเปิดเผยการใช้งานตามเกณฑ์ของสถาบัน',
      option_c: 'ให้ AI สร้างรายชื่อหนังสืออ้างอิงปลอมขึ้นมาใส่ท้ายเล่ม',
      option_d: 'ป้อนข้อมูลความลับส่วนบุคคลหรือข้อมูลวิจัยที่ยังไม่เผยแพร่ลงใน AI สาธารณะ',
      correct_answer: 'B',
      explanation: 'Generative AI อาจสร้างข้อมูลคลาดเคลื่อนหรืออ้างอิงปลอม (Hallucination) ผู้ใช้จึงต้องตรวจสอบความถูกต้องจากแหล่งปฐมภูมิและยึดหลักความซื่อสัตย์ทางวิชาการ'
    }
  ];

  replaceSheetData('Stages', defaultStages);
  replaceSheetData('Questions', defaultQuestions);
  invalidateAllCaches();

  return {
    stages_seeded: defaultStages.length,
    questions_seeded: defaultQuestions.length
  };
}
// ============================================================
// ADMIN: GET ALL STAGES
// ============================================================

function questionIsActive_(question) {
  const value = question && question.is_active;
  if (value === true || value === 1) return true;
  const text = String(value == null ? "" : value).trim().toUpperCase();
  return text === "TRUE" || text === "1" || text === "YES" || text === "ACTIVE";
}

function getAdminStages(token, payload) {

  checkAdminPermission(token, "ADMIN");

  const stages =
    getSheetDataAsObjects("Stages");

  const questions = contentJsonMode_()
    ? contentGetQuestions_()
    : getSheetDataAsObjects("Questions");

  return stages.map(stage => {

    const stageQuestions =
      questions.filter(q =>

        String(q.stage_id) ===
        String(stage.stage_id)
      );

    const activeQuestions =
      stageQuestions.filter(q =>

        questionIsActive_(q)
      );

    return Object.assign({}, stage, {

      question_count:
        stageQuestions.length,

      active_question_count:
        activeQuestions.length

    });

  }).sort((a, b) =>

    String(a.stage_id)
      .localeCompare(String(b.stage_id))
  );
}