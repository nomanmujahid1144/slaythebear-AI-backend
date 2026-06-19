import { Quiz } from '../models/Quiz';
import { QuizAttempt } from '../models/QuizAttempt';
import { XPService } from './xpService';
import { IQuiz, IQuizQuestion, IQuizAttemptAnswer } from '../types';

export class QuizService {
  /**
   * Returns a new quiz. For the MVP this draws from a fixed bank of questions
   * rather than generating them; a real deployment would call an LLM with a
   * strict output schema instead.
   */
  public static async generateQuiz(
    user_id: string,
    topic: string,
    level: string
  ): Promise<IQuiz> {
    const quizId = `quiz_${Math.random().toString(36).substring(2, 15)}`;
    
    // Core question bank based on educational topics (budgeting, markets, compound interest, etc.)
    const questions: IQuizQuestion[] = [
      {
        id: 'q1',
        question: 'What is compound interest?',
        options: [
          'Interest calculated solely on the initial principal of a deposit',
          'Interest calculated on the initial principal and also on the accumulated interest of previous periods',
          'A flat fee charged by brokers per trade',
          'The penalty interest paid on late credit card balances',
        ],
        correct_index: 1,
        explanation: 'Compound interest is interest calculated on both the initial principal and all accumulated interest from prior periods.',
        difficulty: 'Beginner',
        topic: 'investing',
      },
      {
        id: 'q2',
        question: 'Which of the following describes the difference between a stocks and a bonds?',
        options: [
          'Stocks represent debt; bonds represent ownership equity',
          'Stocks represent equity ownership; bonds represent a debt obligation',
          'Bonds guarantee double returns; stocks are always risk-free',
          'Stocks are issued by governments; bonds are only issued by small startups',
        ],
        correct_index: 1,
        explanation: 'Stocks grant a share of ownership (equity) in a company, whereas bonds represent an IOU (debt obligation) from a government or corporation.',
        difficulty: 'Beginner',
        topic: 'investing',
      },
    ];

    const quiz = new Quiz({
      quiz_id: quizId,
      topic,
      level,
      difficulty: 'Beginner',
      questions,
      created_for: user_id,
      created_at: new Date(),
    });

    await quiz.save();
    return quiz.toObject();
  }

  /**
   * Evaluates user answers, computes score/XP, saves a QuizAttempt document, and awards XP.
   */
  public static async submitQuiz(
    user_id: string,
    quiz_id: string,
    answers: { question_id: string; selected_index: number }[]
  ): Promise<{ score: number; passed: boolean; xpEarned: number; correctAnswersCount: number }> {
    const quiz = await Quiz.findOne({ quiz_id });
    if (!quiz) {
      throw new Error('Quiz not found.');
    }

    let correctCount = 0;
    const attemptAnswers: IQuizAttemptAnswer[] = [];

    // Score questions one by one
    for (const q of quiz.questions) {
      const userAnswer = answers.find((ans) => ans.question_id === q.id);
      const isCorrect = userAnswer ? userAnswer.selected_index === q.correct_index : false;

      if (isCorrect) {
        correctCount += 1;
      }

      attemptAnswers.push({
        question_id: q.id,
        selected_index: userAnswer ? userAnswer.selected_index : -1,
        correct: isCorrect,
      });
    }

    const totalQuestions = quiz.questions.length;
    const score = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
    const passed = score >= 70; // 70% passing threshold
    
    // XP is awarded only on a PASS — never partial credit on a fail. A fail
    // earns 0 and is NOT written to the ledger, so it doesn't consume the
    // (user_id, quiz_id) idempotency slot and a later pass can still be rewarded.
    const xpEarned = passed ? correctCount * 10 + 50 : 0;

    // Save Attempt
    const attempt = new QuizAttempt({
      user_id,
      quiz_id,
      answers: attemptAnswers,
      score,
      xp_earned: xpEarned,
      passed,
      timestamp: new Date(),
    });
    await attempt.save();

    // Award the user XP in their ledger and update progress (pass only).
    if (passed && xpEarned > 0) {
      await XPService.awardXP(user_id, xpEarned, `Passed quiz ${quiz_id} with score ${score}%`, quiz_id);
    }

    return {
      score,
      passed,
      xpEarned,
      correctAnswersCount: correctCount,
    };
  }
}
