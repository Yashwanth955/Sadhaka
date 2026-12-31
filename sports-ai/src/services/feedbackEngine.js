import { evaluateSaiTestPerformance } from '../utils/saiNormsEvaluator.js';

const EXERCISE_ALIASES = {
  pushups: 'pushUps',
  pushup: 'pushUps',
  squats: 'squats',
  squat: 'squats',
  situps: 'sitUps',
  situp: 'sitUps',
  jumping_jacks: 'jumpingJacks',
  jumpingjacks: 'jumpingJacks',
  verticaljump: 'verticalJump',
  standinglongjump: 'standingLongJump',
  partialcurlup: 'partialCurlUp',
  partialcurlups: 'partialCurlUp',
  plank: 'plank',
  thirtymetersprint: 'thirtyMeterSprint',
  fiftymetersprint: 'fiftyMeterSprint',
};

function canonicalize(exercise) {
  const key = String(exercise || '').toLowerCase().replace(/[-\s]/g, '');
  return EXERCISE_ALIASES[key] || exercise;
}

const REP_GUIDANCE = {
  pushUps: {
    low: 'Keep your head, hips, and heels in one straight line. Lower under control and keep elbows roughly 45 degrees from your body.',
    mixed: 'When fatigue starts, brace your abdomen, avoid hip sag or pike, and pause briefly at the top before the next rep.',
    high: 'Excellent pressing consistency. Maintain the same chest depth and controlled tempo for every repetition.',
  },
  squats: {
    low: 'Set your feet shoulder-width apart, keep heels planted, and lower until your thighs are parallel before driving up.',
    mixed: 'Control the descent, keep knees tracking over toes, and finish every rep at full standing lockout.',
    high: 'Excellent squat consistency. Keep the same depth, balanced pressure through both feet, and tall chest.',
  },
  sitUps: {
    low: 'Keep feet anchored, exhale as you rise, and bring your chest fully toward your knees without pulling your neck.',
    mixed: 'Slow the lowering phase and avoid using momentum. Return your shoulders to the mat between repetitions.',
    high: 'Strong core endurance. Keep the same full ascent and controlled return as fatigue increases.',
  },
  lunges: {
    low: 'Take a long enough step for the front knee to stay over the ankle and lower the back knee toward the floor.',
    mixed: 'Keep the torso upright, push through the front heel, and stabilize before changing legs.',
    high: 'Excellent unilateral control. Keep both sides equally deep and maintain knee alignment.',
  },
  jumpingJacks: {
    low: 'Open your feet and raise both arms fully overhead on every repetition.',
    mixed: 'Keep a steady rhythm and synchronize the arm and foot movement instead of rushing.',
    high: 'Excellent rhythm and coordination. Maintain full arm extension without shortening the movement.',
  },
  partialCurlUp: {
    low: 'Keep your lower back controlled, brace your abdomen, and slide your hands the full target distance.',
    mixed: 'Use a steady cadence and complete the same range on every curl-up without jerking.',
    high: 'Excellent abdominal control. Maintain consistent target distance and breathing.',
  },
};

function repFeedback(exercise, validReps, invalidReps, saiFeedback) {
  const totalReps = validReps + invalidReps;
  const guidance = REP_GUIDANCE[exercise] || {
    low: 'Start in the correct position and complete every phase of the movement.',
    mixed: 'Slow down and keep the movement consistent from repetition to repetition.',
    high: 'Maintain this controlled technique and consistent range of motion.',
  };

  if (totalReps === 0) {
    return `No complete repetitions were scored. ${guidance.low}`;
  }

  if (validReps === 0) {
    return `No valid repetitions yet. ${guidance.low} ${saiFeedback}`;
  }

  if (invalidReps > 0) {
    const accuracy = Math.round((validReps / totalReps) * 100);
    return `${validReps} of ${totalReps} repetitions were valid (${accuracy}% form accuracy). ${saiFeedback} ${guidance.mixed}`;
  }

  return `${validReps} repetitions completed with clean form. ${saiFeedback} ${guidance.high}`;
}

export function generateAssessmentFeedback({
  exercise,
  score = 0,
  validReps = 0,
  invalidReps = 0,
  gender = 'male',
  metadata = {},
  lastRepResult = null,
} = {}) {
  const testId = canonicalize(exercise);
  const evaluation = evaluateSaiTestPerformance(testId, Number(score) || 0, gender, metadata);
  const isRepExercise = testId !== 'plank' && (validReps > 0 || invalidReps > 0 || [
    'pushUps',
    'squats',
    'sitUps',
    'lunges',
    'jumpingJacks',
    'partialCurlUp',
  ].includes(testId));

  let summary;
  if (isRepExercise) {
    summary = repFeedback(testId, Number(validReps) || 0, Number(invalidReps) || 0, evaluation.feedback);
  } else if (testId === 'verticalJump') {
    summary = score > 0
      ? `${evaluation.feedback} Keep the landing balanced and use a fast arm swing on the next attempt.`
      : 'No jump was scored. Stand fully inside the frame, hold the baseline, then dip and jump vertically.';
  } else if (testId === 'standingLongJump') {
    summary = score > 0
      ? `${evaluation.feedback} Keep both feet behind the line and land with both feet together.`
      : 'No broad jump was scored. Stand behind the takeoff line and make a clear two-foot takeoff.';
  } else if (testId === 'thirtyMeterSprint' || testId === 'fiftyMeterSprint' || testId === 'sprint') {
    summary = score > 0
      ? `${evaluation.feedback} Continue driving the knees and cross the finish line at full speed.`
      : 'No sprint time was recorded. Start moving after the ready cue and cross the camera finish line.';
  } else if (testId === 'plank') {
    summary = score > 0
      ? `${evaluation.feedback} Keep shoulders, hips, and heels aligned; stop when you can no longer hold a neutral spine.`
      : 'No valid plank hold was recorded. Set your elbows under your shoulders and keep your hips level.';
  } else {
    summary = evaluation.feedback || `Assessment completed with a score of ${score}.`;
  }

  if (lastRepResult?.issues?.length) {
    summary += ` Last form issue: ${lastRepResult.issues[0]}.`;
  }

  return {
    summary,
    tier: evaluation.tier,
    shortTier: evaluation.shortTier,
    score: evaluation.score,
    accuracy: validReps + invalidReps > 0
      ? Math.round((validReps / (validReps + invalidReps)) * 100)
      : null,
    evaluation,
  };
}
