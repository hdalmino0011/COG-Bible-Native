import { QuizQuestion } from '../types';
import { GUESS_THE_BOOK_QUESTIONS } from './quizGuessTheBook';
import { IDENTIFICATION_QUESTIONS } from './quizIdentification';
import { MULTIPLE_CHOICE_QUESTIONS } from './quizMultipleChoice';

export const QUIZ_QUESTIONS: QuizQuestion[] = [
  ...GUESS_THE_BOOK_QUESTIONS,
  ...IDENTIFICATION_QUESTIONS,
  ...MULTIPLE_CHOICE_QUESTIONS
];

/**
 * Unbiased Fisher-Yates shuffle returning a new array without mutating input.
 */
export function shuffleArray<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Shuffles a question pool and randomizes the answer option order for every
 * multiple_choice and guess_the_book question while accurately remapping
 * `answer` to the new index of the correct option.
 */
export function prepareQuizSession(
  pool: readonly QuizQuestion[],
  requestedCount: number | 'all'
): QuizQuestion[] {
  const shuffledPool = shuffleArray(pool);
  const count =
    requestedCount === 'all'
      ? shuffledPool.length
      : Math.min(Math.max(1, Number(requestedCount)), shuffledPool.length);

  return shuffledPool.slice(0, count).map((q) => {
    if (
      q.type !== 'identification' &&
      Array.isArray(q.options) &&
      q.options.length > 1 &&
      typeof q.answer === 'number' &&
      q.answer >= 0 &&
      q.answer < q.options.length
    ) {
      const indexedOptions = q.options.map((text, idx) => ({
        text,
        isCorrect: idx === q.answer
      }));
      const shuffledOptions = shuffleArray(indexedOptions);
      const newAnswerIndex = shuffledOptions.findIndex((o) => o.isCorrect);

      return {
        ...q,
        options: shuffledOptions.map((o) => o.text),
        answer: newAnswerIndex
      };
    }
    return { ...q };
  });
}

/**
 * Case-insensitive, punctuation-tolerant answer validation utility.
 * Guarantees that typing "moses", "Moses", " MOSES " or acceptable variants
 * evaluates accurately without false rejections.
 */
export function isQuizAnswerCorrect(
  userAnswer: string | number | undefined,
  question: QuizQuestion
): boolean {
  if (userAnswer === undefined || userAnswer === null) return false;

  // 1. Multiple Choice validation
  if (question.type === 'multiple_choice') {
    return Number(userAnswer) === Number(question.answer);
  }

  // 2. Guess the Book validation (can be option index OR typed string)
  if (question.type === 'guess_the_book') {
    if (typeof question.answer === 'number' && typeof userAnswer === 'number') {
      return Number(userAnswer) === question.answer;
    }
    if (
      typeof question.answer === 'number' &&
      typeof userAnswer === 'string' &&
      userAnswer.trim() !== '' &&
      !isNaN(Number(userAnswer))
    ) {
      return Number(userAnswer) === question.answer;
    }
  }

  // 3. String / Identification validation (Case-Insensitive & Punctuation-Agnostic)
  const normalize = (str: string) =>
    str
      .trim()
      .toLowerCase()
      .replace(/[-–—]/g, ' ')
      .replace(/[.,'’"?!;:()]/g, '')
      .replace(/^the\s+/i, '')
      .replace(/^a\s+/i, '')
      .replace(/^mount\s+/i, '')
      .replace(/^mt\s+/i, '')
      .replace(/^isle\s+of\s+/i, '')
      .replace(/^island\s+of\s+/i, '')
      .replace(/^pool\s+of\s+/i, '')
      .replace(/^river\s+/i, '')
      .replace(/^valley\s+of\s+/i, '')
      .replace(/^feast\s+of\s+/i, '')
      .replace(/^king\s+/i, '')
      .replace(/^bundok\s+/i, '')
      .replace(/^bukid\s+/i, '')
      .replace(/\s+/g, ' ')
      .trim();

  const userClean = normalize(String(userAnswer));
  if (!userClean) return false;

  // If question answer is an index and user typed a string, check against option text
  if (
    typeof question.answer === 'number' &&
    question.options &&
    question.options[question.answer]
  ) {
    const optClean = normalize(question.options[question.answer]);
    if (userClean === optClean) return true;
  }

  const targetClean = normalize(String(question.answer));
  if (userClean === targetClean) return true;

  if (question.acceptableAnswers && question.acceptableAnswers.length > 0) {
    return question.acceptableAnswers.some(
      (acc) => normalize(acc) === userClean
    );
  }

  return false;
}
