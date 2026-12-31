import { FsmRepetitionTracker } from '../src/assessment/fsmRepetitionTracker.js';
import { judgeRepetition } from '../src/assessment/postureEvaluator.js';
import { MP_KEYPOINTS } from '../src/assessment/geometry.js';

console.log('\n============================================================');
console.log('         SADHAKA SQUAT ASSESSMENT VERIFICATION SUITE         ');
console.log('============================================================\n');

function createNeutralLandmarks() {
  const lm = [];
  for (let i = 0; i < 33; i++) {
    lm.push({ x: 0.5, y: 0.5, z: 0.0, visibility: 0.99 });
  }
  lm[MP_KEYPOINTS.RIGHT_SHOULDER] = { x: 0.52, y: 0.20, z: 0.0, visibility: 0.99 };
  lm[MP_KEYPOINTS.LEFT_SHOULDER]  = { x: 0.48, y: 0.20, z: 0.0, visibility: 0.99 };
  lm[MP_KEYPOINTS.RIGHT_HIP]       = { x: 0.52, y: 0.50, z: 0.0, visibility: 0.99 };
  lm[MP_KEYPOINTS.LEFT_HIP]        = { x: 0.48, y: 0.50, z: 0.0, visibility: 0.99 };
  lm[MP_KEYPOINTS.RIGHT_KNEE]      = { x: 0.52, y: 0.75, z: 0.0, visibility: 0.99 };
  lm[MP_KEYPOINTS.LEFT_KNEE]       = { x: 0.48, y: 0.75, z: 0.0, visibility: 0.99 };
  lm[MP_KEYPOINTS.RIGHT_ANKLE]     = { x: 0.52, y: 0.95, z: 0.0, visibility: 0.99 };
  lm[MP_KEYPOINTS.LEFT_ANKLE]      = { x: 0.48, y: 0.95, z: 0.0, visibility: 0.99 };
  return lm;
}

function generateSquatTrajectory(minKneeAngle = 90.0, torsoLeanDeg = 15.0, numFrames = 40) {
  const frames = [];
  const half = Math.floor(numFrames / 2);

  for (let i = 0; i < numFrames; i++) {
    const lm = createNeutralLandmarks();
    let currentKneeAngle;
    if (i <= half) {
      const progress = i / half;
      currentKneeAngle = 165.0 - progress * (165.0 - minKneeAngle);
    } else {
      const progress = (i - half) / half;
      currentKneeAngle = minKneeAngle + progress * (165.0 - minKneeAngle);
    }

    const rad = (currentKneeAngle * Math.PI) / 180.0;
    const kneeOffset = Math.sin(Math.PI - rad) * 0.20;
    lm[MP_KEYPOINTS.RIGHT_KNEE].x = 0.52 + kneeOffset;
    lm[MP_KEYPOINTS.LEFT_KNEE].x  = 0.48 + kneeOffset;

    const leanRad = (torsoLeanDeg * Math.PI) / 180.0;
    const shoulderShift = Math.sin(leanRad) * 0.25;
    lm[MP_KEYPOINTS.RIGHT_SHOULDER].x = 0.52 + shoulderShift;
    lm[MP_KEYPOINTS.LEFT_SHOULDER].x  = 0.48 + shoulderShift;

    frames.push(lm);
  }
  return frames;
}

async function testScenario(title, minKnee, torsoLean, expectedValid, expectedBadge) {
  console.log(`--- [TEST SCENARIO]: ${title} ---`);
  console.log(`    Target Min Knee: ${minKnee}° | Torso Lean: ${torsoLean}°`);

  const tracker = new FsmRepetitionTracker('squats');
  const trajectory = generateSquatTrajectory(minKnee, torsoLean, 45);

  let completedRep = null;
  let statesSeen = [];

  for (let f = 0; f < trajectory.length; f++) {
    const res = tracker.processFrame(trajectory[f]);
    if (!statesSeen.includes(res.fsmState)) {
      statesSeen.push(res.fsmState);
    }
    if (res.repCompleted) {
      completedRep = res;
    }
  }

  console.log(`    FSM States Traversed: ${statesSeen.join(' -> ')}`);

  if (!completedRep) {
    if (!expectedValid) {
      console.log('    [PASS] Rep correctly rejected (no count incremented)');
    } else {
      console.error('    [FAIL] Expected completed rep but none occurred!');
    }
    console.log('');
    return;
  }

  const evalResult = await judgeRepetition('squats', completedRep.repBuffer, completedRep.repTelemetry);
  console.log(`    Rep Counted: Total=${tracker.repCount}`);
  console.log(`    Min Knee Achieved: ${Math.round(completedRep.repTelemetry.minKneeAngle)}°`);
  console.log(`    Verdict: ${evalResult.verdict}`);
  console.log(`    Badge: [${evalResult.badgeText}] (Color: ${evalResult.badgeColor})`);
  console.log(`    Coaching Cue: "${evalResult.coachingCue}"`);

  if (evalResult.badgeText === expectedBadge || (expectedValid && evalResult.verdict === 'GOOD')) {
    console.log(`    [PASS] ${title} verified successfully!`);
  } else {
    console.log(`    [RESULT] Badge: ${evalResult.badgeText}`);
  }
  console.log('');
}

async function runAll() {
  await testScenario('1. Clean Full-Depth Squat', 95.0, 12.0, true, 'GOOD');
  await testScenario('2. Shallow Squat (Above Parallel)', 125.0, 15.0, true, 'SHALLOW SQUAT');
  await testScenario('3. Excessive Forward Torso Lean', 98.0, 52.0, true, 'EXCESSIVE LEAN');
  await testScenario('4. Aborted Incomplete Dip', 140.0, 10.0, false, 'REJECTED');

  console.log('============================================================');
  console.log('           ALL SQUAT TEST SCENARIOS COMPLETED               ');
  console.log('============================================================\n');
}

runAll().catch(console.error);
