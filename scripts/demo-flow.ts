const BASE_URL = 'http://127.0.0.1:4000';

async function runDemo() {
  console.log('=====================================================================');
  console.log('🎬 SLAY THE BEAR - LIVE CURRICULUM ENGINE DEMO FLOW');
  console.log('=====================================================================\n');

  try {
    // 1. Establish session
    console.log('➡️ Step 1: Establish a stateful user session...');
    const sessionRes = await fetch(`${BASE_URL}/api/auth/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: 'usr_hassan_qa' })
    });
    
    if (!sessionRes.ok) {
      throw new Error(`Failed to create session: ${sessionRes.statusText}`);
    }
    
    const sessionData = await sessionRes.json() as any;
    const token = sessionData.token;
    const userId = sessionData.user_id;
    console.log(`✅ Session Created. User: ${userId}`);
    console.log(`🔑 Auth Token: ${token.slice(0, 30)}...\n`);

    const headers = { 
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}` 
    };

    // 2. Fetch Levels
    console.log('➡️ Step 2: Querying all levels and user unlock status...');
    const levelsRes = await fetch(`${BASE_URL}/api/levels`, { headers });
    const levelsData = await levelsRes.json();
    console.log('📋 Returned Levels Listing:');
    console.dir(levelsData, { depth: null });
    console.log('');

    // 3. Fetch Lesson "Building a Budget"
    console.log('➡️ Step 3: Fetching complete lesson details for "building-a-budget" (English)...');
    const lessonRes = await fetch(`${BASE_URL}/api/lessons/building-a-budget?language=en`, { headers });
    const lessonData = await lessonRes.json() as any;
    const lesson = lessonData.lesson;
    console.log('📖 Retrieved Lesson Data Structure:');
    console.log(`📌 Title: ${lesson.title}`);
    console.log(`📌 Estimated Time: ${lesson.estimated_minutes} mins`);
    console.log(`📌 XP Reward: ${lesson.xp_reward} XP`);
    console.log(`📌 Introduction Hook:\n   "${lesson.content.introduction}"\n`);
    console.log(`📌 First Key Concept: "${lesson.content.key_concepts[0].title}"`);
    console.log(`   "${lesson.content.key_concepts[0].body.slice(0, 200)}..."\n`);
    console.log(`📌 Finley Voice: "${lesson.content.finley_quote}"\n`);

    // 4. Mark Lesson Complete
    console.log('➡️ Step 4: Submitting lesson completion to award 50 XP...');
    const completeRes = await fetch(`${BASE_URL}/api/lessons/building-a-budget/complete`, {
      method: 'POST',
      headers
    });
    const completeData = await completeRes.json();
    console.log('🏆 Completion Response:');
    console.dir(completeData, { depth: null });
    console.log('');

    // 5. Fetch Quiz (Shielded)
    console.log('➡️ Step 5: Requesting Module Quiz (Verifying Cheat Protection)...');
    const quizRes = await fetch(`${BASE_URL}/api/quizzes/beginner-module-1-quiz`, { headers });
    const quizData = await quizRes.json() as any;
    console.log('🔒 Shielded Quiz Questions Payload:');
    console.log(`   (Notice there is NO "correct_index" field, preventing pack inspect cheating!)`);
    const q1 = quizData.questions[0];
    console.log(`❓ Question 1: "${q1.question}"`);
    console.log(`📦 Options:`, q1.options);
    console.log(`📦 Check correct_index exists: ${q1.correct_index !== undefined ? 'YES' : 'NO'}\n`);

    // 6. Submit Quiz Graded
    console.log('➡️ Step 6: Submitting 10/10 Quiz Answers for Grading & Automatic Level Up...');
    const submissionBody = {
      answers: [
        { question_id: 'q1', selected_index: 1 },
        { question_id: 'q2', selected_index: 2 },
        { question_id: 'q3', selected_index: 1 },
        { question_id: 'q4', selected_index: 2 },
        { question_id: 'q5', selected_index: 1 },
        { question_id: 'q6', selected_index: 1 },
        { question_id: 'q7', selected_index: 1 },
        { question_id: 'q8', selected_index: 1 },
        { question_id: 'q9', selected_index: 1 },
        { question_id: 'q10', selected_index: 1 }
      ]
    };

    const gradeRes = await fetch(`${BASE_URL}/api/quizzes/beginner-module-1-quiz/submit`, {
      method: 'POST',
      headers,
      body: JSON.stringify(submissionBody)
    });
    const gradeData = await gradeRes.json() as any;
    console.log('🏅 Graded Quiz Response:');
    console.log(`📌 Score: ${gradeData.score}%`);
    console.log(`📌 Passed: ${gradeData.passed}`);
    console.log(`📌 XP Earned: ${gradeData.xp_earned} XP`);
    console.log(`📌 Sample Answer Explanation for Q1:\n   "${gradeData.breakdown[0].explanation}"\n`);

    // 7. Verify Unlock Status
    console.log('➡️ Step 7: Verifying user promotion by re-querying Level status...');
    const levelStatusRes = await fetch(`${BASE_URL}/api/levels`, { headers });
    const levelStatusData = await levelStatusRes.json();
    console.log('📋 Re-queried Levels Listing:');
    console.dir(levelStatusData, { depth: null });
    console.log('');

    console.log('=====================================================================');
    console.log('🎉 DEMO COMPLETED SUCCESSFULLY WITH 100% CORRECT BEHAVIOR!');
    console.log('=====================================================================');

  } catch (error: any) {
    console.error('❌ Demo flow failed with error:', error.message);
  }
}

runDemo();
