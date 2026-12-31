import { StandingBroadJumpEngine, BROAD_JUMP_CONFIG } from './broadJumpEngine.js';

describe('StandingBroadJumpEngine', () => {
  let engine;

  // Helper to generate normalized MediaPipe landmarks
  function createLandmarks({
    heelX = 0.20,
    heelY = 0.90,
    ankleY = 0.88,
    kneeAngle = 175,
    eyeY = 0.15,
  } = {}) {
    // 33 landmarks array
    const lms = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.95 }));

    // Head / Eye
    lms[2] = { x: heelX, y: eyeY, visibility: 0.99 }; // LEFT_EYE
    lms[5] = { x: heelX, y: eyeY, visibility: 0.99 }; // RIGHT_EYE
    lms[0] = { x: heelX, y: eyeY, visibility: 0.99 }; // NOSE

    // Hips
    lms[23] = { x: heelX, y: 0.55, visibility: 0.99 }; // LEFT_HIP
    lms[24] = { x: heelX, y: 0.55, visibility: 0.99 }; // RIGHT_HIP

    // Knees (adjusted for angle)
    const kneeBendOffset = (180 - kneeAngle) * 0.002;
    lms[25] = { x: heelX + kneeBendOffset, y: 0.72, visibility: 0.99 }; // LEFT_KNEE
    lms[26] = { x: heelX + kneeBendOffset, y: 0.72, visibility: 0.99 }; // RIGHT_KNEE

    // Ankles
    lms[27] = { x: heelX, y: ankleY, visibility: 0.99 }; // LEFT_ANKLE
    lms[28] = { x: heelX, y: ankleY, visibility: 0.99 }; // RIGHT_ANKLE

    // Heels
    lms[29] = { x: heelX, y: heelY, visibility: 0.99 }; // LEFT_HEEL
    lms[30] = { x: heelX + 0.02, y: heelY, visibility: 0.99 }; // RIGHT_HEEL

    return lms;
  }

  beforeEach(() => {
    engine = new StandingBroadJumpEngine({ gender: 'male', userHeightMeters: 1.75 });
  });

  test('Initializes in WAIT_START state with zero distance', () => {
    expect(engine.phase).toBe('WAIT_START');
    expect(engine.totalJumps).toBe(0);
    expect(engine.bestDistanceCm).toBe(0);
  });

  test('Calibrates height and transitions to TAKEOFF_READY upon standing lockout', () => {
    const lms = createLandmarks({ heelX: 0.20, heelY: 0.90, ankleY: 0.88, kneeAngle: 175, eyeY: 0.15 });

    // Initial frame
    let res = engine.update(lms, 1000);
    expect(res.phase).toBe('WAIT_START');

    // After 500ms standing steadily
    res = engine.update(lms, 1600);
    expect(res.phase).toBe('TAKEOFF_READY');
    expect(engine.takeoffHeelPos).toBeDefined();
    expect(engine.scaleNormToMeters).toBeGreaterThan(1.5);
  });

  test('Transitions through CROUCH, AIRBORNE, and LANDED with polynomial distance recognition', () => {
    const startX = 0.20;
    const landingX = 0.75; // Jump displacement: 0.55 normalized units

    // 1. Stand at start line to calibrate
    engine.update(createLandmarks({ heelX: startX, heelY: 0.90, kneeAngle: 175 }), 1000);
    engine.update(createLandmarks({ heelX: startX, heelY: 0.90, kneeAngle: 175 }), 1600);
    expect(engine.phase).toBe('TAKEOFF_READY');

    // 2. Crouch down
    let res = engine.update(createLandmarks({ heelX: startX, heelY: 0.90, kneeAngle: 105 }), 1800);
    expect(res.phase).toBe('CROUCH_PROPULSION');
    expect(res.depthProgress).toBeGreaterThan(0.7);

    // 3. Explode into flight (heels lift)
    res = engine.update(createLandmarks({ heelX: 0.40, heelY: 0.78, kneeAngle: 165 }), 2000);
    expect(res.phase).toBe('AIRBORNE');

    // Peak flight (heel reaches highest elevation)
    res = engine.update(createLandmarks({ heelX: 0.58, heelY: 0.72, kneeAngle: 145 }), 2150);
    expect(res.phase).toBe('AIRBORNE');

    // 4. Descend to ground near landing area
    res = engine.update(createLandmarks({ heelX: landingX, heelY: 0.88, kneeAngle: 130 }), 2300);
    expect(res.phase).toBe('LANDING_STABILIZE');

    // 5. Stabilize contact across landing window (capture repResult emitted once upon landing)
    let landedResult = null;
    for (const [t, k] of [[2350, 120], [2400, 125], [2450, 135], [2500, 145]]) {
      res = engine.update(createLandmarks({ heelX: landingX, heelY: 0.90, kneeAngle: k }), t);
      if (res.repResult) landedResult = res.repResult;
    }

    expect(res.phase).toBe('LANDED');
    expect(landedResult).not.toBeNull();
    expect(landedResult.jumpDistanceMeters).toBeGreaterThan(1.0);
    expect(landedResult.jumpDistanceCm).toBeGreaterThan(100);
    expect(res.bestDistanceM).toBe(landedResult.jumpDistanceMeters);
    expect(landedResult.tier).toBeDefined();
  });

  test('Correctly identifies National Top Tier (Tier 1)', () => {
    const tierResult = engine._evaluateSaiTier(2.35);
    expect(tierResult.tier).toContain('Tier 1');
    expect(tierResult.verdict).toBe('GOOD');
  });

  test('Correctly identifies State Benchmark (Tier 2)', () => {
    const tierResult = engine._evaluateSaiTier(1.95);
    expect(tierResult.tier).toContain('Tier 2');
    expect(tierResult.verdict).toBe('GOOD');
  });

  test('Applies JumpResultRecognition polynomial perspective calibration', () => {
    const rawDistM = engine._calculatePhysicalDistance(0.50);
    expect(rawDistM).toBeGreaterThan(0.5);
    expect(typeof rawDistM).toBe('number');
  });
});
