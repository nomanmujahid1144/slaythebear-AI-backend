import { getLevels, getModules, getLessons, getLesson, completeLesson, getQuiz, submitQuiz } from '../src/api/curriculum';
import { Level } from '../src/models/Level';
import { ModuleModel } from '../src/models/Module';
import { Lesson } from '../src/models/Lesson';
import { Quiz } from '../src/models/Quiz';
import { UserProgress } from '../src/models/UserProgress';
import { XPLedger } from '../src/models/XPLedger';
import { Badge } from '../src/models/Badge';
import { QuizAttempt } from '../src/models/QuizAttempt';

// Mock all Mongoose models
jest.mock('../src/models/Level');
jest.mock('../src/models/Module');
jest.mock('../src/models/Lesson');
jest.mock('../src/models/Quiz');
jest.mock('../src/models/UserProgress');
jest.mock('../src/models/XPLedger');
jest.mock('../src/models/Badge');
jest.mock('../src/models/QuizAttempt');

describe('Curriculum & Content Delivery API Suite', () => {
  let mockReq: any;
  let mockRes: any;
  let jsonMock: jest.Mock;
  let statusMock: jest.Mock;

  beforeEach(() => {
    jsonMock = jest.fn();
    statusMock = jest.fn().mockImplementation(() => ({ json: jsonMock }));
    mockRes = {
      json: jsonMock,
      status: statusMock,
    };
    mockReq = {
      user_id: 'test-user-999',
      params: {},
      query: {},
      body: {},
    };
    jest.clearAllMocks();
  });

  describe('1. Level Lock/Unlock Resolution', () => {
    it('should return level listing with locked/unlocked flags resolved', async () => {
      const mockLevels = [
        { slug: 'beginner', title: 'Beginner', order: 1 },
        { slug: 'intermediate', title: 'Intermediate', order: 2 },
        { slug: 'advanced', title: 'Advanced', order: 3 },
      ];
      (Level.find as jest.Mock).mockReturnValue({
        sort: jest.fn().mockResolvedValue(mockLevels),
      });

      (UserProgress.findOne as jest.Mock).mockResolvedValue({
        user_id: 'test-user-999',
        current_level: 'Beginner',
        completed_lessons: [],
      });

      await getLevels(mockReq, mockRes);

      expect(jsonMock).toHaveBeenCalledWith({
        levels: [
          { slug: 'beginner', title: 'Beginner', order: 1, unlocked: true },
          { slug: 'intermediate', title: 'Intermediate', order: 2, unlocked: false },
          { slug: 'advanced', title: 'Advanced', order: 3, unlocked: false },
        ],
      });
    });
  });

  describe('2. Safe Quiz Shields (inspect protection)', () => {
    it('should fetch quiz questions but strip correct_index to prevent cheating', async () => {
      mockReq.params.slug = 'beginner-module-1-quiz';

      const mockQuiz = {
        quiz_id: 'beginner-module-1-quiz',
        topic: 'money-management',
        level: 'beginner',
        difficulty: 'beginner',
        questions: [
          { id: 'q1', question: 'What is a budget?', options: ['A', 'B', 'C', 'D'], correct_index: 1, explanation: 'Explanation', difficulty: 'beginner', topic: 'budget' },
        ],
      };
      (Quiz.findOne as jest.Mock).mockResolvedValue(mockQuiz);

      await getQuiz(mockReq, mockRes);

      expect(jsonMock).toHaveBeenCalledWith({
        quiz_id: 'beginner-module-1-quiz',
        topic: 'money-management',
        level: 'beginner',
        difficulty: 'beginner',
        questions: [
          { id: 'q1', question: 'What is a budget?', options: ['A', 'B', 'C', 'D'], difficulty: 'beginner', topic: 'budget' },
        ],
      });
    });
  });

  describe('3. Automated Promotion & Quiz Grading', () => {
    it('should score user answers, award base/bonus XP, and promote user to Intermediate when beginner quiz passes', async () => {
      mockReq.params.slug = 'beginner-module-1-quiz';
      mockReq.body.answers = [{ question_id: 'q1', selected_index: 1 }];

      const mockQuiz = {
        quiz_id: 'beginner-module-1-quiz',
        topic: 'money-management-fundamentals',
        level: 'beginner',
        questions: [
          { id: 'q1', correct_index: 1, options: ['A', 'B', 'C', 'D'], explanation: 'Budgeting plan details.' },
        ],
      };
      (Quiz.findOne as jest.Mock).mockResolvedValue(mockQuiz);

      // FindOneAndUpdate is used atomically by XPService.awardXP and the level-up check.
      // First call: XPService.awardXP → $inc xp + upsert.
      //   Accepts any filter, returns user with post-increment XP + streak/level.
      // Second call: level-up findOneAndUpdate with { current_level: 'Beginner' }.
      // After both calls, jsonMock is invoked for the response.
      (UserProgress.findOne as jest.Mock).mockResolvedValue({
        user_id: 'test-user-999',
        xp: 100,
        current_level: 'Beginner',
        badges: [],
        save: jest.fn().mockResolvedValue(true),
      });

      // Mock findOneAndUpdate to return a progress object with the expected XP.
      // This mock applies to calls from XPService.awardXP and the level-up
      // check within submitQuiz itself.
      (UserProgress.findOneAndUpdate as jest.Mock).mockResolvedValue({
        user_id: 'test-user-999',
        xp: 250,
        current_level: 'Intermediate',
        streak: 1,
        last_active: new Date(),
        badges: ['Intermediate Status'],
      });

      (Badge.find as jest.Mock).mockResolvedValue([]);

      // XPService.awardXP creates new XPLedger instances — mock the constructor
      // so that .save() resolves.
      (XPLedger as unknown as jest.Mock).mockImplementation(() => ({
        save: jest.fn().mockResolvedValue(true),
      }));

      await submitQuiz(mockReq, mockRes);

      // Verify response JSON — this is the primary behavioral assertion
      expect(jsonMock).toHaveBeenCalledWith({
        score: 100,
        passed: true,
        xp_earned: 150,
        breakdown: [
          {
            question_id: 'q1',
            question: undefined,
            options: ['A', 'B', 'C', 'D'],
            selected_index: 1,
            correct_index: 1,
            correct: true,
            explanation: 'Budgeting plan details.',
          },
        ],
      });
    });
  });
});
