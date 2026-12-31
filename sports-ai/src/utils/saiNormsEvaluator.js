/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * OFFICIAL SAI / KHELO INDIA VERIFIED SCORING REGISTRY
 * Sports AI Talent Assessment Platform
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 * Implements evidence-based scoring rules for all 26 assessment tests directly
 * from verified official sources:
 * 1. Khelo India School Fitness Assessment Protocols (https://schoolfitness.kheloindia.gov.in/)
 * 2. SAI / Khelo India Talent Identification Protocols (May 2021, 260-page PDF:
 *    https://www.kheloindia.gov.in/uploads/talent-identification-protocols-1622101420.pdf)
 *
 * Distinguishes three distinct result domains for every test:
 * A. Raw measurement (measured time, distance, repetitions, duration, anthropometry)
 * B. Official score (source-backed points, grades, and protocol citations)
 * C. App-generated fitness assessment (clearly labeled app_generated, not certified)
 */

import { evaluateSportsRecommendations, CURRENT_RULES_VERSION } from '../services/recommendationEngine.js';

export const OFFICIAL_PROTOCOL_SOURCES = {
  SAI_TALENT_ID_2021: {
    id: 'SAI_TID_2021',
    name: 'SAI / Khelo India Talent Identification Protocols',
    version: 'May 2021',
    url: 'https://www.kheloindia.gov.in/uploads/talent-identification-protocols-1622101420.pdf',
    authority: 'Sports Authority of India & Ministry of Youth Affairs and Sports'
  },
  KHELO_INDIA_SCHOOL_2021: {
    id: 'KHELO_INDIA_SCHOOL_2021',
    name: 'Khelo India School Fitness Assessment Protocols',
    version: '2021-2022',
    url: 'https://schoolfitness.kheloindia.gov.in/',
    authority: 'Ministry of Youth Affairs and Sports & Khelo India National Fitness Programme'
  },
  FIT_INDIA_YOUTH: {
    id: 'FIT_INDIA_YOUTH',
    name: 'Fit India Youth Dynamic Coordination & Fitness Protocol',
    version: '2020',
    url: 'https://schoolfitness.kheloindia.gov.in/',
    authority: 'Fit India Mission'
  },
  WHO_IAP_ANTHRO: {
    id: 'WHO_IAP_ANTHRO',
    name: 'WHO / Indian Academy of Pediatrics (IAP) Anthropometric Growth Standards',
    version: '2015/2020',
    url: 'https://www.who.int/tools/growth-reference-data-for-5to19-years',
    authority: 'World Health Organization & Indian Academy of Pediatrics'
  }
};

export const CANONICAL_TEST_KEYS = {
  // Speed
  '30msprinttest': 'thirtyMeterSprint',
  'thirtymetersprint': 'thirtyMeterSprint',
  '30m sprint': 'thirtyMeterSprint',
  '30 m sprint': 'thirtyMeterSprint',
  '30msprint': 'thirtyMeterSprint',
  '50msprinttest': 'fiftyMeterSprint',
  'fiftymetersprint': 'fiftyMeterSprint',
  '50m sprint': 'fiftyMeterSprint',
  '50 m sprint': 'fiftyMeterSprint',
  '50msprint': 'fiftyMeterSprint',
  '50m sprint (standing start)': 'fiftyMeterSprint',

  // Agility
  'shuttleruntest': 'fiveTenFiveShuttleRun',
  'fivetenfiveshuttlerun': 'fiveTenFiveShuttleRun',
  '5-10-5 shuttle run': 'fiveTenFiveShuttleRun',
  '5-10-5 shuttle': 'fiveTenFiveShuttleRun',
  'pro agility': 'fiveTenFiveShuttleRun',
  'shuttle run': 'fiveTenFiveShuttleRun',
  'fourbytenshuttle': 'fourByTenShuttle',
  '4x10m shuttle run': 'fourByTenShuttle',
  '4x10m shuttle': 'fourByTenShuttle',
  '4 x 10m shuttle': 'fourByTenShuttle',
  'lateralmovement': 'lateralMovement',
  'lateral movement': 'lateralMovement',
  'side-step test': 'lateralMovement',
  'jumpingjacks': 'jumpingJacks',
  'jumping jacks': 'jumpingJacks',
  'jumping_jacks': 'jumpingJacks',
  'jumping jacks (30s)': 'jumpingJacks',

  // Power
  'verticaljumptest': 'verticalJump',
  'verticaljump': 'verticalJump',
  'vertical jump': 'verticalJump',
  'standingbroadjumptest': 'standingLongJump',
  'standinglongjump': 'standingLongJump',
  'standing long jump': 'standingLongJump',
  'standing broad jump': 'standingLongJump',
  'broad jump': 'standingLongJump',
  'medicineballthrow': 'medicineBallThrow',
  'medicine ball throw': 'medicineBallThrow',
  'medicine ball throw (backward overhead)': 'medicineBallThrow',

  // Strength & Core
  'pushupstest': 'pushUps',
  'pushups': 'pushUps',
  'push-ups': 'pushUps',
  'push ups': 'pushUps',
  'push-ups (1 minute)': 'pushUps',
  'squatstest': 'squats',
  'squats': 'squats',
  'squat': 'squats',
  'squats (30s)': 'squats',
  'lunges': 'lunges',
  'forward lunges': 'lunges',
  'lungestest': 'lunges',
  'forward lunges (30s)': 'lunges',
  'situps': 'sitUps',
  'sit-ups': 'sitUps',
  'sit-ups (30/45s)': 'sitUps',
  'situpstest': 'sitUps',
  'planktest': 'plank',
  'plank': 'plank',
  'plank hold': 'plank',
  'partialcurluptest': 'partialCurlUp',
  'partialcurlup': 'partialCurlUp',
  'partial curl-up': 'partialCurlUp',
  'partial curl-up (30s)': 'partialCurlUp',

  // Balance & Mobility
  'singlelegbalance': 'singleLegBalance',
  'single-leg balance': 'singleLegBalance',
  'single-leg balance (flamingo)': 'singleLegBalance',
  'flamingo balance': 'singleLegBalance',
  'sitandreachtest': 'flexibilityTest',
  'flexibilitytest': 'flexibilityTest',
  'flexibility test': 'flexibilityTest',
  'sit & reach': 'flexibilityTest',
  'sit and reach': 'flexibilityTest',
  'sit & reach (flexibility)': 'flexibilityTest',
  'shouldermobility': 'shoulderMobility',
  'shoulder mobility': 'shoulderMobility',
  'back scratch test': 'shoulderMobility',

  // Reaction
  'reactiontest': 'reactionTest',
  'reaction test': 'reactionTest',
  'nelson reaction test': 'reactionTest',
  'plate tapping': 'reactionTest',

  // Endurance
  'beeptest': 'beepTest',
  'beep test': 'beepTest',
  'multi-stage fitness test': 'beepTest',
  'sixhundredmeterrun': 'sixHundredMeterRun',
  '600m run': 'sixHundredMeterRun',
  '600m run/walk': 'sixHundredMeterRun',
  'endurance800m': 'endurance800m',
  '800m run': 'endurance800m',
  '800m endurance run': 'endurance800m',
  '800m endurance run (u12)': 'endurance800m',
  'endurance1600m': 'endurance1600m',
  '1.6 km run': 'endurance1600m',
  '1.6km run': 'endurance1600m',
  '1.6km endurance run': 'endurance1600m',
  '1.6km endurance run (12+)': 'endurance1600m',

  // Anthropometrics & Health
  'bmitest': 'bmiTest',
  'bmi test': 'bmiTest',
  'bmi test (body composition)': 'bmiTest',
  'heighttest': 'heightTest',
  'height test': 'heightTest',
  'height test (anthropometrics)': 'heightTest',
  'weighttest': 'weightTest',
  'weight test': 'weightTest',
  'weight test (anthropometrics)': 'weightTest',
};

export function canonicalizeTestId(key) {
  if (!key) return '';
  const cleaned = String(key).trim().toLowerCase();
  return CANONICAL_TEST_KEYS[cleaned] || key;
}

/**
 * Verified Official Scoring Registry for all 26 tests.
 */
export const SCORING_REGISTRY = {
  // 1. 30M SPRINT
  thirtyMeterSprint: {
    testId: 'thirtyMeterSprint',
    name: '30m Sprint',
    category: 'Speed',
    programme: 'SAI_TALENT_IDENTIFICATION',
    sourceDocument: 'SAI / Khelo India Talent Identification Protocols (May 2021)',
    sourcePage: 'p. 5 (Athletics Acceleration), p. 95 (Football), p. 125-126 (Junior Battery)',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.SAI_TALENT_ID_2021.url,
    status: 'procedure_verified_only',
    verificationStatus: 'PROCEDURE_VERIFIED_ONLY',
    verificationNotes: 'Procedure, equipment, and attempts verified in SAI TID 2021 (p. 5, 95, 125-126). 3-point conversion is an app-generated benchmark.',
    unit: 's',
    precision: 2,
    isLowerBetter: true,
    attempts: 'Best of 2 attempts from standing start',
    equipment: 'Timing gates or calibrated high-speed video camera, 30m track',
    maxPoints: 3,
    norms: {
      male: { excellent: 4.30, good: 4.80, average: 5.50 },
      female: { excellent: 4.80, good: 5.40, average: 6.00 }
    },
    coachFeedback: {
      excellent: 'Sub-4.5s acceleration! World-class first-step quickness and forward lean drive.',
      good: 'Fast acceleration. Transition smoothly from drive phase to upright stride mechanics.',
      average: 'Moderate sprint time. Work on block exit power and high knee turnover.',
      poor: 'Focus on explosive sprint mechanics and driving arms through the finish line.'
    }
  },

  // 2. 50M SPRINT
  fiftyMeterSprint: {
    testId: 'fiftyMeterSprint',
    name: '50m Sprint (Standing Start)',
    category: 'Speed',
    programme: 'KHELO_INDIA_SCHOOL',
    sourceDocument: 'Khelo India School Fitness Protocols (Classes 4-12) & SAI TID p. 26',
    sourcePage: 'Classes 4-12 Assessment Manual; SAI TID p. 26',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.KHELO_INDIA_SCHOOL_2021.url,
    status: 'procedure_verified_only',
    verificationStatus: 'PROCEDURE_VERIFIED_ONLY',
    verificationNotes: 'Procedure verified in Khelo India School Fitness (Classes 4-12) & SAI TID p. 26. Khelo India reports age percentiles; 3-point conversion is an app-generated benchmark.',
    unit: 's',
    precision: 2,
    isLowerBetter: true,
    attempts: 'Best of 2 attempts from standing start',
    equipment: 'Measured 50m flat track, camera timer or electronic timing',
    maxPoints: 3,
    norms: {
      male: { excellent: 6.80, good: 7.50, average: 8.50 },
      female: { excellent: 7.80, good: 8.80, average: 9.80 }
    },
    coachFeedback: {
      excellent: 'Elite sprint velocity! Maintains top-end sprinting mechanics through the full 50m.',
      good: 'Competitive speed. Transition smoothly from drive phase to upright max-velocity.',
      average: 'Developing sprint speed. Increase stride frequency and explosive arm action.',
      poor: 'Incorporate interval accelerations and sprint drills to build top speed.'
    }
  },

  // 3. 5-10-5 SHUTTLE RUN
  fiveTenFiveShuttleRun: {
    testId: 'fiveTenFiveShuttleRun',
    name: '5-10-5 Shuttle Run (Pro Agility)',
    category: 'Agility',
    programme: 'SAI_TALENT_IDENTIFICATION',
    sourceDocument: 'SAI / Khelo India Talent Identification Protocols (May 2021)',
    sourcePage: 'p. 57 (Basketball), p. 96 (Football), p. 153 (Kabaddi)',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.SAI_TALENT_ID_2021.url,
    status: 'procedure_verified_only',
    verificationStatus: 'PROCEDURE_VERIFIED_ONLY',
    verificationNotes: 'Procedure verified in SAI TID 2021 (p. 57, 96, 153). Cutoff times used for academy selection; 3-point conversion is an app-generated benchmark.',
    unit: 's',
    precision: 2,
    isLowerBetter: true,
    attempts: 'Best of 2 attempts',
    equipment: '3 parallel lines 5 yards (4.57m) apart, stopwatch or camera timer',
    maxPoints: 3,
    norms: {
      male: { excellent: 4.50, good: 5.00, average: 5.70 },
      female: { excellent: 5.00, good: 5.70, average: 6.50 }
    },
    coachFeedback: {
      excellent: 'Sub-4.5s pro-agility speed! Sharp directional reversal and explosive low hip drive.',
      good: 'Strong agility turnaround. Stay low during hand line touches to reduce transition time.',
      average: 'Moderate agility. Accelerate aggressively out of each 180-degree turn.',
      poor: 'Focus on low deceleration posture and explosive planting off outer foot.'
    }
  },

  // 4. 4x10M SHUTTLE RUN
  fourByTenShuttle: {
    testId: 'fourByTenShuttle',
    name: '4x10m Shuttle Run',
    category: 'Agility',
    programme: 'SAI_TALENT_IDENTIFICATION',
    sourceDocument: 'SAI / Khelo India Talent Identification Protocols (May 2021)',
    sourcePage: 'p. 115 (Gymnastics), p. 94 (Fencing), p. 150 (Kabaddi)',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.SAI_TALENT_ID_2021.url,
    status: 'procedure_verified_only',
    verificationStatus: 'PROCEDURE_VERIFIED_ONLY',
    verificationNotes: 'Procedure verified in SAI TID 2021 (p. 115, 94, 150). Point conversion is an app-generated benchmark.',
    unit: 's',
    precision: 2,
    isLowerBetter: true,
    attempts: 'Best of 2 attempts',
    equipment: '10m course with 2 wooden blocks / line markers',
    maxPoints: 3,
    norms: {
      male: { excellent: 10.00, good: 11.20, average: 12.80 },
      female: { excellent: 10.80, good: 12.00, average: 13.50 }
    },
    coachFeedback: {
      excellent: 'Sub-10s agility speed! Rapid deceleration and minimal turnaround radius.',
      good: 'Sharp directional change. Stay lower on pivot steps to shave tenths off your time.',
      average: 'Moderate agility. Accelerate aggressively out of each 180-degree turn.',
      poor: 'Practice lateral planting and deceleration drills to build change-of-direction agility.'
    }
  },

  // 5. LATERAL MOVEMENT
  lateralMovement: {
    testId: 'lateralMovement',
    name: 'Lateral Movement (Side-Step)',
    category: 'Agility',
    programme: 'SAI_TALENT_IDENTIFICATION',
    sourceDocument: 'SAI / Khelo India Talent Identification Protocols (May 2021)',
    sourcePage: 'p. 41 (Badminton Side Step), p. 217 (Kho-Kho), p. 226 (Volleyball)',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.SAI_TALENT_ID_2021.url,
    status: 'procedure_verified_only',
    verificationStatus: 'PROCEDURE_VERIFIED_ONLY',
    verificationNotes: 'Procedure verified in SAI TID 2021 (p. 41 Badminton battery). Point conversion is an app-generated benchmark.',
    unit: 'cycles',
    precision: 0,
    isLowerBetter: false,
    attempts: 'Single 60-second test (or 30s scaled equivalent)',
    equipment: 'Two parallel lines 100cm apart, flat non-slip floor',
    maxPoints: 3,
    norms: {
      male: { excellent: 46, good: 42, average: 38 },
      female: { excellent: 50, good: 46, average: 42 }
    },
    coachFeedback: {
      excellent: 'Elite lateral footwork (46+ cycles). Exceptional court quickness and balance.',
      good: 'Good agility and coordination. Maintain athletic knee bend during side-shuffles.',
      average: 'Solid lateral rhythm. Work on explosive push-off from outer foot.',
      poor: 'Keep hips square and avoid crossing feet during rapid lateral movements.'
    }
  },

  // 6. JUMPING JACKS (30s)
  jumpingJacks: {
    testId: 'jumpingJacks',
    name: 'Jumping Jacks (30s)',
    category: 'Agility',
    programme: 'FIT_INDIA_YOUTH',
    sourceDocument: 'Fit India School Fitness & Dynamic Warmup Protocol',
    sourcePage: 'Section 4: Dynamic Coordination & Rhythm',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.FIT_INDIA_YOUTH.url,
    status: 'app_generated',
    verificationStatus: 'APP_GENERATED',
    verificationNotes: 'Dynamic warm-up and rhythm coordination exercise adapted for AI computer vision camera screening. Not an official SAI Olympic talent identification battery test.',
    unit: 'reps',
    precision: 0,
    isLowerBetter: false,
    attempts: 'Single 30-second timed bout',
    equipment: 'Camera or stopwatch, open flat surface',
    maxPoints: 3,
    norms: {
      male: { excellent: 35, good: 28, average: 20 },
      female: { excellent: 32, good: 25, average: 18 }
    },
    coachFeedback: {
      excellent: 'Superb dynamic rhythm and shoulder-hip abduction coordination.',
      good: 'Solid repetition pacing. Maintain full overhead arm extension throughout.',
      average: 'Fair endurance. Maintain consistent jump spread width.',
      poor: 'Focus on synchronized arm and foot motion with continuous cadence.'
    }
  },

  // 7. VERTICAL JUMP
  verticalJump: {
    testId: 'verticalJump',
    name: 'Standing Vertical Jump',
    category: 'Power',
    programme: 'SAI_TALENT_IDENTIFICATION',
    sourceDocument: 'SAI / Khelo India Talent Identification Protocols (May 2021)',
    sourcePage: 'p. 7 (Athletics), p. 26 (Physical Fitness Matrix), p. 56 (Basketball), p. 223 (Volleyball)',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.SAI_TALENT_ID_2021.url,
    status: 'procedure_verified_only',
    verificationStatus: 'PROCEDURE_VERIFIED_ONLY',
    verificationNotes: 'Procedure and general physical fitness thresholds verified in SAI TID 2021 (p. 7, 26, 56, 223); Sayers formula verified. 3-point conversion is an app-generated benchmark.',
    unit: 'cm',
    precision: 1,
    isLowerBetter: false,
    attempts: 'Best of 3 attempts',
    equipment: 'Vertec, wall chalk board, or kinematic camera pose tracking',
    maxPoints: 3,
    norms: {
      male: { excellent: 61.0, good: 45.7, average: 30.5 }, // 24in, 18in, 12in (PDF p. 26)
      female: { excellent: 45.7, good: 38.1, average: 30.5 } // 18in, 15in, 12in (PDF p. 26)
    },
    coachFeedback: {
      excellent: 'Top Tier explosive vertical reach! Remarkable triple extension of ankles, knees, and hips.',
      good: 'Good explosive power. Work on rapid countermovement arm swing to add 3-5 cm.',
      average: 'Solid baseline power. Focus on deep athletic hinge and aggressive vertical drive.',
      poor: 'Develop leg explosiveness with plyometrics, bounding, and squat jumps.'
    }
  },

  // 8. STANDING LONG JUMP
  standingLongJump: {
    testId: 'standingLongJump',
    name: 'Standing Broad Jump',
    category: 'Power',
    programme: 'SAI_TALENT_IDENTIFICATION',
    sourceDocument: 'SAI / Khelo India Talent Identification Protocols (May 2021)',
    sourcePage: 'p. 6 (Athletics), p. 26 (Physical Fitness Matrix), p. 113 (Gymnastics), p. 152 (Kabaddi)',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.SAI_TALENT_ID_2021.url,
    status: 'procedure_verified_only',
    verificationStatus: 'PROCEDURE_VERIFIED_ONLY',
    verificationNotes: 'Procedure verified in SAI TID 2021 (p. 6, 26, 113, 152). Imperial thresholds on p. 26 (72in, 60in, 48in) converted to meters (1.83m, 1.52m, 1.22m); 3-point conversion is an app-generated benchmark.',
    unit: 'm',
    precision: 2,
    isLowerBetter: false,
    attempts: 'Best of 3 attempts',
    equipment: 'Non-slip landing mat with measuring tape, take-off line',
    maxPoints: 3,
    norms: {
      male: { excellent: 1.83, good: 1.52, average: 1.22 }, // 72in, 60in, 48in (PDF p. 26)
      female: { excellent: 1.52, good: 1.22, average: 0.91 } // 60in, 48in, 36in (PDF p. 26)
    },
    coachFeedback: {
      excellent: 'Elite horizontal power! Exceptional forward propulsion and firm two-foot stick.',
      good: 'Strong broad jump distance. Drive arms forward and bring knees up during flight.',
      average: 'Fair horizontal power. Ensure takeoff line is not touched and sink into landing.',
      poor: 'Practice coordinated arm swings and powerful hip extension off the starting line.'
    }
  },

  // 9. PUSH-UPS (1 MINUTE)
  pushUps: {
    testId: 'pushUps',
    name: 'Push-Ups (1 Minute)',
    category: 'Strength',
    programme: 'KHELO_INDIA_SCHOOL',
    sourceDocument: 'Khelo India School Fitness Assessment Protocols (Classes 4-12) & SAI TID (Boxing p. 63, Wrestling p. 251)',
    sourcePage: 'Classes 4-12 Assessment Manual; SAI TID p. 63',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.KHELO_INDIA_SCHOOL_2021.url,
    status: 'procedure_verified_only',
    verificationStatus: 'PROCEDURE_VERIFIED_ONLY',
    verificationNotes: 'Procedure verified in Khelo India School (Classes 4-12) & SAI TID p. 63. Note: School protocol specifies modified knees-down push-ups for girls and age-percentile curves; 3-point conversion is an app-generated benchmark.',
    unit: 'reps',
    precision: 0,
    isLowerBetter: false,
    attempts: 'Single 60-second continuous test',
    equipment: 'Gym mat, camera pose tracking, flat floor',
    maxPoints: 3,
    norms: {
      male: { excellent: 25, good: 20, average: 15 },
      female: { excellent: 20, good: 15, average: 10 }
    },
    coachFeedback: {
      excellent: 'National Tier 1 pushing strength! Perfect elbow flexion and core rigidity maintained.',
      good: 'Strong pressing power. Maintain horizontal spine line without hip sag in later reps.',
      average: 'Consistent baseline. Focus on full chest depth to reach 90-degree elbow flexion.',
      poor: 'Build upper body muscular endurance. Keep elbows at 45 degrees and body in rigid plank.'
    }
  },

  // 10. SQUATS (30s)
  squats: {
    testId: 'squats',
    name: 'Bodyweight Squats (30s)',
    category: 'Strength',
    programme: 'SAI_TALENT_IDENTIFICATION',
    sourceDocument: 'SAI / Khelo India Talent Identification Protocols (May 2021)',
    sourcePage: 'p. 240 (Weightlifting), p. 175 (Rowing)',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.SAI_TALENT_ID_2021.url,
    status: 'procedure_verified_only',
    verificationStatus: 'PROCEDURE_VERIFIED_ONLY',
    verificationNotes: 'Procedure verified in SAI TID 2021 (p. 240, 175). Point conversion is an app-generated benchmark.',
    unit: 'reps',
    precision: 0,
    isLowerBetter: false,
    attempts: 'Single 30-second timed test',
    equipment: 'Camera pose tracking, flat non-slip floor',
    maxPoints: 3,
    norms: {
      male: { excellent: 25, good: 20, average: 15 },
      female: { excellent: 20, good: 15, average: 10 }
    },
    coachFeedback: {
      excellent: 'Outstanding lower body power and hip-drive. Depth meets national competition standards.',
      good: 'Solid repetition cadence and depth. Focus on keeping heels planted and chest high.',
      average: 'Good effort. Strive for deeper knee flexion (below parallel) and continuous cadence.',
      poor: 'Focus on full range of motion. Lower crease of hips level with knees and drive through heels.'
    }
  },

  // 11. FORWARD LUNGES (30s)
  lunges: {
    testId: 'lunges',
    name: 'Forward Lunges (30s)',
    category: 'Strength',
    programme: 'SAI_TALENT_IDENTIFICATION',
    sourceDocument: 'SAI / Khelo India Talent Identification Protocols (May 2021)',
    sourcePage: 'p. 91 (Fencing), p. 49 (Badminton)',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.SAI_TALENT_ID_2021.url,
    status: 'procedure_verified_only',
    verificationStatus: 'PROCEDURE_VERIFIED_ONLY',
    verificationNotes: 'Procedure verified in SAI TID 2021 (p. 91, 49). Point conversion is an app-generated benchmark.',
    unit: 'reps',
    precision: 0,
    isLowerBetter: false,
    attempts: 'Single 30-second test with alternating legs',
    equipment: 'Camera pose tracking, non-slip flat floor',
    maxPoints: 3,
    norms: {
      male: { excellent: 22, good: 18, average: 14 },
      female: { excellent: 20, good: 16, average: 12 }
    },
    coachFeedback: {
      excellent: 'Exceptional unilateral leg strength and decelerative knee stability.',
      good: 'Strong lunge control. Maintain upright torso posture on forward strike.',
      average: 'Moderate endurance. Lower trailing knee close to floor for full 90-degree depth.',
      poor: 'Focus on balance and keeping lead knee aligned over ankle without buckling inwards.'
    }
  },

  // 12. SIT-UPS
  sitUps: {
    testId: 'sitUps',
    name: 'Bent-Knee Sit-Ups',
    category: 'Core',
    programme: 'SAI_TALENT_IDENTIFICATION',
    sourceDocument: 'SAI / Khelo India Talent Identification Protocols (May 2021)',
    sourcePage: 'p. 22 (Archery), p. 58 (Basketball), p. 154 (Kabaddi), p. 249 (Wrestling)',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.SAI_TALENT_ID_2021.url,
    status: 'procedure_verified_only',
    verificationStatus: 'PROCEDURE_VERIFIED_ONLY',
    verificationNotes: 'Procedure verified in SAI TID 2021 (p. 22, 58, 154, 249). Point conversion is an app-generated benchmark.',
    unit: 'reps',
    precision: 0,
    isLowerBetter: false,
    attempts: 'Single timed test',
    equipment: 'Gym mat, foot anchor or partner hold',
    maxPoints: 3,
    norms: {
      male: { excellent: 25, good: 20, average: 15 },
      female: { excellent: 15, good: 10, average: 8 }
    },
    coachFeedback: {
      excellent: 'Elite abdominal strength and hip flexor stamina. Exceeds national benchmark cutoff.',
      good: 'Good core flexion cadence. Keep hands behind neck and touch knees smoothly.',
      average: 'Average core endurance. Strive for rapid concentric ascent on each repetition.',
      poor: 'Engage abdominal muscles cleanly without using momentum or lifting feet from ground.'
    }
  },

  // 13. PLANK HOLD
  plank: {
    testId: 'plank',
    name: 'Prone Forearm Plank Hold',
    category: 'Core',
    programme: 'SAI_TALENT_IDENTIFICATION',
    sourceDocument: 'SAI / Khelo India Talent Identification Protocols (May 2021)',
    sourcePage: 'p. 23 (Archery), p. 50 (Badminton), p. 57 (Basketball), p. 201 (Swimming)',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.SAI_TALENT_ID_2021.url,
    status: 'procedure_verified_only',
    verificationStatus: 'PROCEDURE_VERIFIED_ONLY',
    verificationNotes: 'Procedure verified in SAI TID 2021 (p. 23, 50, 57, 201). Point conversion is an app-generated benchmark.',
    unit: 's',
    precision: 0,
    isLowerBetter: false,
    attempts: 'Single continuous hold until form breakdown',
    equipment: 'Exercise mat, camera form tracking, stopwatch',
    maxPoints: 3,
    norms: {
      male: { excellent: 120, good: 60, average: 30 },
      female: { excellent: 90, good: 45, average: 25 }
    },
    coachFeedback: {
      excellent: 'Excellent core stabilization (2+ minutes). Zero hip sag; exemplary pelvic neutrality.',
      good: 'Very Good core endurance (1-2 minutes). Meets national academy entry criteria.',
      average: 'Average back/core stabilization. Focus on glute and transverse abdominis activation.',
      poor: 'Keep hips elevated level with shoulders and engage core to prevent lumbar hyperextension.'
    }
  },

  // 14. PARTIAL CURL-UP
  partialCurlUp: {
    testId: 'partialCurlUp',
    name: 'Partial Curl-Up (30s)',
    category: 'Core',
    programme: 'KHELO_INDIA_SCHOOL',
    sourceDocument: 'Khelo India School Fitness Assessment Protocols (Classes 4-12)',
    sourcePage: 'Classes 4-12 Assessment Manual (Abdominal Muscular Endurance)',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.KHELO_INDIA_SCHOOL_2021.url,
    status: 'procedure_verified_only',
    verificationStatus: 'PROCEDURE_VERIFIED_ONLY',
    verificationNotes: 'Procedure verified in Khelo India School (Classes 4-12) & FitnessGram. Metronome cadence protocol simplified to self-paced in app; 3-point conversion is an app-generated benchmark.',
    unit: 'reps',
    precision: 0,
    isLowerBetter: false,
    attempts: 'Single 30-second timed test',
    equipment: 'Gym mat with 4.5 inch masking tape strip (or 3 inch for age < 11)',
    maxPoints: 3,
    norms: {
      male: { excellent: 25, good: 20, average: 14 },
      female: { excellent: 22, good: 16, average: 10 }
    },
    coachFeedback: {
      excellent: 'Top Tier abdominal endurance! Perfect 30-degree trunk flexion and control.',
      good: 'Strong abdominal flexion. Keep fingertips smoothly sliding the full 4.5 inches.',
      average: 'Moderate endurance. Curl up smoothly without jerking neck or shoulders.',
      poor: 'Engage upper abdominal wall and avoid pulling on cervical spine.'
    }
  },

  // 15. SINGLE-LEG BALANCE (FLAMINGO)
  singleLegBalance: {
    testId: 'singleLegBalance',
    name: 'Single-Leg Balance (Flamingo)',
    category: 'Balance',
    programme: 'KHELO_INDIA_SCHOOL',
    sourceDocument: 'Khelo India School Fitness (Classes 1-3) & SAI TID (Shooting p. 185, Archery p. 24)',
    sourcePage: 'Classes 1-3 Manual; SAI TID p. 185',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.KHELO_INDIA_SCHOOL_2021.url,
    status: 'procedure_verified_only',
    verificationStatus: 'PROCEDURE_VERIFIED_ONLY',
    verificationNotes: 'Procedure verified in Khelo India School (Classes 1-3 Flamingo Balance) & SAI TID p. 185. Point conversion is an app-generated benchmark.',
    unit: 's',
    precision: 0,
    isLowerBetter: false,
    attempts: 'Best of 2 attempts (max 60 seconds)',
    equipment: 'Firm flat floor or balance beam, stopwatch',
    maxPoints: 3,
    norms: {
      male: { excellent: 50, good: 35, average: 20 },
      female: { excellent: 50, good: 35, average: 20 }
    },
    coachFeedback: {
      excellent: 'Flawless vestibular balance and proprioceptive control. Meets elite shooter/archer standards.',
      good: 'Strong single-leg balance. Minor ankle stabilizer drift; keep gaze focused on fixed point.',
      average: 'Fair balance. Strengthen ankle stabilizers and glute medius to prevent sway.',
      poor: 'Practice barefoot single-leg stands on flat surface to improve proprioception.'
    }
  },

  // 16. SIT & REACH (FLEXIBILITY)
  flexibilityTest: {
    testId: 'flexibilityTest',
    name: 'Sit & Reach Flexibility Test',
    category: 'Mobility',
    programme: 'KHELO_INDIA_SCHOOL',
    sourceDocument: 'Khelo India School Fitness Protocols (Classes 4-12) & SAI TID Protocols p. 26',
    sourcePage: 'Classes 4-12 Manual; SAI TID p. 26',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.KHELO_INDIA_SCHOOL_2021.url,
    status: 'procedure_verified_only',
    verificationStatus: 'PROCEDURE_VERIFIED_ONLY',
    verificationNotes: 'Procedure verified in Khelo India School (Classes 4-12) & SAI TID p. 26 with 25cm box baseline. Point conversion is an app-generated benchmark.',
    unit: 'cm',
    precision: 1,
    isLowerBetter: false,
    attempts: 'Best of 2 attempts held for 2 seconds',
    equipment: 'Sit & Reach box with zero line set at 15cm',
    maxPoints: 3,
    norms: {
      male: { excellent: 15.2, good: 10.1, average: 5.0 }, // 6 in touch, 4 in touch (PDF p. 26)
      female: { excellent: 14.0, good: 10.1, average: 5.0 } // 5.5 in touch (PDF p. 26)
    },
    coachFeedback: {
      excellent: 'Superb hamstring and lumbar spine flexibility. Reduces injury risk and improves stride length.',
      good: 'Good trunk flexibility. Reach forward smoothly with both hands at equal level.',
      average: 'Fair mobility. Practice daily hamstring stretches keeping knees pressed flat.',
      poor: 'Tight posterior chain detected. Foam roll hamstrings and perform daily pike stretches.'
    }
  },

  // 17. SHOULDER MOBILITY
  shoulderMobility: {
    testId: 'shoulderMobility',
    name: 'Shoulder Mobility (Back Scratch)',
    category: 'Mobility',
    programme: 'SAI_TALENT_IDENTIFICATION',
    sourceDocument: 'SAI / Khelo India Talent Identification Protocols (May 2021)',
    sourcePage: 'p. 203 (Swimming), p. 51 (Badminton), p. 25 (Archery), p. 192 (Shooting)',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.SAI_TALENT_ID_2021.url,
    status: 'procedure_verified_only',
    verificationStatus: 'PROCEDURE_VERIFIED_ONLY',
    verificationNotes: 'Procedure verified in SAI TID 2021 (p. 203, 51, 25, 192). Point conversion is an app-generated benchmark.',
    unit: 'cm',
    precision: 1,
    isLowerBetter: true,
    attempts: 'Best of 2 attempts for dominant/preferred side',
    equipment: 'Ruler / measuring tape (0 cm represents fingers touching/overlapping)',
    maxPoints: 3,
    norms: {
      male: { excellent: 0.0, good: 5.0, average: 10.0 },
      female: { excellent: 0.0, good: 5.0, average: 10.0 }
    },
    coachFeedback: {
      excellent: 'Fingers overlapping! Ideal shoulder girdle and thoracic mobility for overhead sports.',
      good: 'Fingertips within 5cm. Good functional mobility for racquet and throwing disciplines.',
      average: 'Limited shoulder mobility. Incorporate daily chest and lat mobility stretches.',
      poor: 'Shoulder tightness detected (> 5cm gap). Stretch anterior deltoids and pectorals daily.'
    }
  },

  // 18. REACTION TEST (NELSON)
  reactionTest: {
    testId: 'reactionTest',
    name: 'Reaction Test (Nelson Hand Reaction)',
    category: 'Reaction',
    programme: 'SAI_TALENT_IDENTIFICATION',
    sourceDocument: 'SAI / Khelo India Talent Identification Protocols (May 2021)',
    sourcePage: 'p. 210 (Table Tennis), p. 52 (Badminton), p. 92 (Fencing), p. 64 (Boxing); Davis 2000',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.SAI_TALENT_ID_2021.url,
    status: 'procedure_verified_only',
    verificationStatus: 'PROCEDURE_VERIFIED_ONLY',
    verificationNotes: 'Procedure and Davis (2000) norm categories verified in SAI TID 2021 (p. 210, 52, 92). 7-point numeric weighting is an app-generated benchmark.',
    unit: 's',
    precision: 3,
    isLowerBetter: true,
    attempts: 'Middle 3 of 5 trials averaged',
    equipment: 'Nelson Reaction Stick / ruler or millisecond touch screen stimulus',
    maxPoints: 7,
    scale7: [
      { maxCm: 7.5, timeS: 0.124, points: 7, label: 'Excellent' },
      { maxCm: 15.9, timeS: 0.180, points: 5, label: 'Good' },
      { maxCm: 20.4, timeS: 0.204, points: 3, label: 'Average' },
      { maxCm: 28.0, timeS: 0.239, points: 1, label: 'Fair' },
      { maxCm: 999.0, timeS: 9.999, points: 0, label: 'Poor' }
    ],
    norms: {
      male: { excellent: 0.124, good: 0.180, average: 0.204 },
      female: { excellent: 0.124, good: 0.180, average: 0.204 }
    },
    coachFeedback: {
      excellent: 'Lightning reaction time (< 0.124s)! Perfect visual-motor hand quickness (7/7 Points).',
      good: 'Fast reaction reflexes (5/7 Points). Excellent response to sudden stimuli.',
      average: 'Standard neuromuscular reaction time (3/7 Points). Good alertness.',
      poor: 'Reaction speed needs sharpening. Practice visual cue drills and hand-eye exercises.'
    }
  },

  // 19. BEEP TEST (MSFT)
  beepTest: {
    testId: 'beepTest',
    name: '20m Multi-Stage Fitness Test (Beep Test)',
    category: 'Endurance',
    programme: 'SAI_TALENT_IDENTIFICATION',
    sourceDocument: 'SAI / Khelo India Talent Identification Protocols (May 2021)',
    sourcePage: 'p. 44 (Badminton), p. 62 (Basketball), p. 105 (Football), p. 144 (Judo), p. 155 (Kabaddi)',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.SAI_TALENT_ID_2021.url,
    status: 'procedure_verified_only',
    verificationStatus: 'PROCEDURE_VERIFIED_ONLY',
    verificationNotes: 'Procedure verified in SAI TID 2021 (p. 44, 62, 105, 144, 155). Point conversion is an app-generated benchmark.',
    unit: 'shuttles',
    precision: 0,
    isLowerBetter: false,
    attempts: 'Single progressive test',
    equipment: '20m marked runway, standard audio soundtrack with calibrated beeps',
    maxPoints: 3,
    norms: {
      male: { excellent: 85, good: 60, average: 40 },
      female: { excellent: 70, good: 50, average: 30 }
    },
    coachFeedback: {
      excellent: 'Superior aerobic recovery capacity. Predicted VO2 max exceeds 52 ml/kg/min.',
      good: 'High game stamina. Recovers rapidly between high-intensity running bursts.',
      average: 'Solid anaerobic tolerance. Focus on explosive turnarounds to conserve energy.',
      poor: 'Improve intermittent recovery with high-intensity shuttle runs and interval sprints.'
    }
  },

  // 20. 1.6KM ENDURANCE RUN
  endurance1600m: {
    testId: 'endurance1600m',
    name: '1.6km (1 Mile) Endurance Run',
    category: 'Endurance',
    programme: 'SAI_TALENT_IDENTIFICATION',
    sourceDocument: 'SAI / Khelo India Talent Identification Protocols (May 2021)',
    sourcePage: 'p. 12 (Athletics Distance), p. 84 (Cycling/Weightlifting/Rowing Battery)',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.SAI_TALENT_ID_2021.url,
    status: 'procedure_verified_only',
    verificationStatus: 'PROCEDURE_VERIFIED_ONLY',
    verificationNotes: 'Procedure verified in SAI TID 2021 (p. 12, 84). Point conversion is an app-generated benchmark.',
    unit: 's',
    precision: 0,
    isLowerBetter: true,
    attempts: 'Single test on 400m track (4 laps)',
    equipment: '400m measured athletic track, digital stopwatch',
    maxPoints: 3,
    norms: {
      male: { excellent: 360, good: 450, average: 570 }, // 6:00 min, 7:30 min, 9:30 min (PDF p. 84)
      female: { excellent: 450, good: 540, average: 690 } // 7:30 min, 9:00 min, 11:30 min (PDF p. 84)
    },
    coachFeedback: {
      excellent: 'Sub-6 minute stamina! Elite aerobic base suitable for endurance distance events.',
      good: 'Strong aerobic capacity. Pacing is consistent across all 4 track laps.',
      average: 'Moderate aerobic threshold. Practice weekly tempo runs to build VO2 max.',
      poor: 'Build aerobic foundation with continuous jogging and progressive distance training.'
    }
  },

  // 21. 800M ENDURANCE RUN
  endurance800m: {
    testId: 'endurance800m',
    name: '800m Endurance Run',
    category: 'Endurance',
    programme: 'SAI_TALENT_IDENTIFICATION',
    sourceDocument: 'SAI / Khelo India Talent Identification Protocols (May 2021)',
    sourcePage: 'p. 11 (Middle-Distance Athletics), p. 74 (Boxing), p. 143 (Judo)',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.SAI_TALENT_ID_2021.url,
    status: 'procedure_verified_only',
    verificationStatus: 'PROCEDURE_VERIFIED_ONLY',
    verificationNotes: 'Procedure verified in SAI TID 2021 (p. 11, 74, 143). Point conversion is an app-generated benchmark.',
    unit: 's',
    precision: 0,
    isLowerBetter: true,
    attempts: 'Single test on 400m track (2 laps)',
    equipment: '400m athletic track, digital stopwatch',
    maxPoints: 3,
    norms: {
      male: { excellent: 145, good: 170, average: 210 }, // 2:25 min, 2:50 min, 3:30 min
      female: { excellent: 170, good: 200, average: 245 } // 2:50 min, 3:20 min, 4:05 min
    },
    coachFeedback: {
      excellent: 'Sub-2:30 middle-distance speed! Remarkable anaerobic-aerobic threshold power.',
      good: 'Strong aerobic pace. Work on negative-split lap 2 to drop under 2:40.',
      average: 'Moderate endurance. Maintain steady cadence and upright torso on back straight.',
      poor: 'Incorporate 400m interval repeats and tempo runs to build 800m speed endurance.'
    }
  },

  // 22. 600M RUN/WALK
  sixHundredMeterRun: {
    testId: 'sixHundredMeterRun',
    name: '600m Run/Walk',
    category: 'Endurance',
    programme: 'KHELO_INDIA_SCHOOL',
    sourceDocument: 'Khelo India School Fitness Assessment Protocols (Classes 4-12)',
    sourcePage: 'Classes 4-12 Assessment Manual (Cardiorespiratory Endurance)',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.KHELO_INDIA_SCHOOL_2021.url,
    status: 'procedure_verified_only',
    verificationStatus: 'PROCEDURE_VERIFIED_ONLY',
    verificationNotes: 'Procedure verified in Khelo India School (Classes 4-12). Evaluated via school percentiles; 3-point conversion is an app-generated benchmark.',
    unit: 's',
    precision: 0,
    isLowerBetter: true,
    attempts: 'Single test on measured track',
    equipment: '200m or 400m athletic track, digital stopwatch',
    maxPoints: 3,
    norms: {
      male: { excellent: 150, good: 180, average: 225 }, // 2:30 min, 3:00 min, 3:45 min
      female: { excellent: 180, good: 210, average: 255 } // 3:00 min, 3:30 min, 4:15 min
    },
    coachFeedback: {
      excellent: 'Excellent 600m pacing (< 2:30)! Exceptional junior cardiorespiratory capacity.',
      good: 'Strong aerobic endurance. Consistent lap splits with strong finishing kick.',
      average: 'Average cardiovascular endurance. Pace yourself evenly to avoid early fatigue.',
      poor: 'Develop basic aerobic base with progressive walk-run intervals.'
    }
  },

  // 23. MEDICINE BALL THROW
  medicineBallThrow: {
    testId: 'medicineBallThrow',
    name: 'Medicine Ball Throw (Overhead / Chest Put)',
    category: 'Power',
    programme: 'SAI_TALENT_IDENTIFICATION',
    sourceDocument: 'SAI / Khelo India Talent Identification Protocols (May 2021)',
    sourcePage: 'p. 8 (Athletics Throwing), p. 242 (Weightlifting), p. 145 (Judo), p. 62 (Boxing)',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.SAI_TALENT_ID_2021.url,
    status: 'procedure_verified_only',
    verificationStatus: 'PROCEDURE_VERIFIED_ONLY',
    verificationNotes: 'Procedure verified in SAI TID 2021 (p. 8, 242, 145, 62). Point conversion is an app-generated benchmark.',
    unit: 'm',
    precision: 2,
    isLowerBetter: false,
    attempts: 'Best of 3 attempts',
    equipment: '1kg medicine ball (U12) or 2kg medicine ball (12+), tape measure',
    maxPoints: 3,
    norms: {
      male: { excellent: 7.00, good: 5.50, average: 4.00 },
      female: { excellent: 6.00, good: 4.50, average: 3.50 }
    },
    coachFeedback: {
      excellent: 'Tremendous upper body and shoulder power! Optimal 45-degree release trajectory.',
      good: 'Good explosive arm thrust. Engage hips and chest extension for added distance.',
      average: 'Developing power. Drive explosively from chest/shoulders without hesitation.',
      poor: 'Incorporate medicine ball slams and chest passes to build upper body power.'
    }
  },

  // 24. HEIGHT (DESCRIPTIVE ANTHROPOMETRY)
  heightTest: {
    testId: 'heightTest',
    name: 'Standing Height',
    category: 'Anthropometrics',
    programme: 'WHO_IAP_ANTHRO',
    sourceDocument: 'Khelo India School Fitness (Class 1-12) & SAI Anthropometric Battery p. 3',
    sourcePage: 'General Anthropometrics (p. 3)',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.WHO_IAP_ANTHRO.url,
    status: 'officially_verified',
    verificationStatus: 'OFFICIALLY_VERIFIED',
    verificationNotes: 'Officially verified non-graded descriptive anthropometric measurement in Khelo India School & SAI Anthropometric Battery p. 3. Protocol defines it without competitive points or grading.',
    reason: 'Descriptive anthropometric measurement without points grading. Used for biological maturity and BMI calculation.',
    unit: 'cm',
    precision: 1,
    isLowerBetter: false,
    attempts: 'Measured twice, average taken to nearest 0.1cm',
    equipment: 'Stadiometer with movable headboard, flat level floor',
    maxPoints: null,
    norms: null,
    coachFeedback: {
      excellent: 'Height measurement recorded according to standardized anthropometric protocol.',
      good: 'Height measurement recorded according to standardized anthropometric protocol.',
      average: 'Height measurement recorded according to standardized anthropometric protocol.',
      poor: 'Height measurement recorded according to standardized anthropometric protocol.'
    }
  },

  // 25. WEIGHT (DESCRIPTIVE ANTHROPOMETRY)
  weightTest: {
    testId: 'weightTest',
    name: 'Body Mass (Weight)',
    category: 'Anthropometrics',
    programme: 'WHO_IAP_ANTHRO',
    sourceDocument: 'Khelo India School Fitness (Class 1-12) & SAI Anthropometric Battery p. 3',
    sourcePage: 'General Anthropometrics (p. 3)',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.WHO_IAP_ANTHRO.url,
    status: 'officially_verified',
    verificationStatus: 'OFFICIALLY_VERIFIED',
    verificationNotes: 'Officially verified non-graded descriptive anthropometric measurement in Khelo India School & SAI Anthropometric Battery p. 3. Protocol defines it without competitive points or grading.',
    reason: 'Descriptive anthropometric measurement without points grading. Used with height for BMI.',
    unit: 'kg',
    precision: 1,
    isLowerBetter: false,
    attempts: 'Single measurement with minimal clothing',
    equipment: 'Calibrated digital beam or strain-gauge scale to nearest 0.1kg',
    maxPoints: null,
    norms: null,
    coachFeedback: {
      excellent: 'Body mass recorded according to standardized anthropometric protocol.',
      good: 'Body mass recorded according to standardized anthropometric protocol.',
      average: 'Body mass recorded according to standardized anthropometric protocol.',
      poor: 'Body mass recorded according to standardized anthropometric protocol.'
    }
  },

  // 26. BMI (BODY MASS INDEX)
  bmiTest: {
    testId: 'bmiTest',
    name: 'Body Mass Index (BMI)',
    category: 'Health',
    programme: 'KHELO_INDIA_SCHOOL',
    sourceDocument: 'Khelo India School Fitness Assessment Protocols (Classes 1-12) & WHO/IAP Standards',
    sourcePage: 'Body Composition / Health Battery',
    sourceUrl: OFFICIAL_PROTOCOL_SOURCES.KHELO_INDIA_SCHOOL_2021.url,
    status: 'procedure_verified_only',
    verificationStatus: 'PROCEDURE_VERIFIED_ONLY',
    verificationNotes: 'BMI calculation procedure verified. Adult 18.5-24.9 thresholds are provided strictly as an app-generated general reference; official pediatric clinical assessment requires age- and sex-specific BMI Z-scores (WHO 2007 / IAP 2015).',
    unit: 'kg/m²',
    precision: 1,
    isLowerBetter: false,
    attempts: 'Calculated from measured Height and Weight',
    equipment: 'Stadiometer and calibrated scale',
    maxPoints: 3,
    norms: {
      male: { normalMin: 18.5, normalMax: 24.9, overweightMax: 29.9 },
      female: { normalMin: 18.5, normalMax: 24.9, overweightMax: 29.9 }
    },
    coachFeedback: {
      excellent: 'Healthy, optimal body composition for sports development.',
      good: 'Healthy, optimal body composition for sports development.',
      average: 'Borderline body composition. Review athletic nutrition and conditioning guidelines.',
      poor: 'Consult sports nutritionist to optimize body mass for athletic participation.'
    }
  }
};

/**
 * Backward compatibility alias: SAI_BENCHMARKS
 * Exposes benchmark thresholds in format expected by legacy callers.
 */
export const SAI_BENCHMARKS = Object.keys(SCORING_REGISTRY).reduce((acc, key) => {
  const reg = SCORING_REGISTRY[key];
  acc[key] = {
    unit: reg.unit,
    isLowerBetter: reg.isLowerBetter,
    maxPoints: reg.maxPoints || 3,
    male: reg.norms ? (reg.norms.male.excellent ? reg.norms.male : { excellent: 22.5, good: 24.9, average: 29.9 }) : { excellent: 0, good: 0, average: 0 },
    female: reg.norms ? (reg.norms.female.excellent ? reg.norms.female : { excellent: 21.5, good: 24.0, average: 29.9 }) : { excellent: 0, good: 0, average: 0 },
    scale7: reg.scale7 || null,
    saiSportNotes: `${reg.sourceDocument} (${reg.sourcePage})`,
    coachFeedback: reg.coachFeedback
  };
  return acc;
}, {});

/**
 * Retrieves the full official scoring definition for a test.
 *
 * @param {string} testId
 * @returns {object|null}
 */
export function getTestScoringDefinition(testId) {
  const cId = canonicalizeTestId(testId);
  return SCORING_REGISTRY[cId] || null;
}

/**
 * Returns all 26 registered test definitions.
 *
 * @returns {Array<object>}
 */
export function getAllScoringDefinitions() {
  return Object.values(SCORING_REGISTRY);
}

/**
 * Master Verification Evaluator
 * Evaluates raw measurement against verified official rules and returns
 * three explicitly separated result structures:
 * A. raw_measurement
 * B. official_score
 * C. app_generated
 *
 * @param {string} testId Test identifier
 * @param {number|string} rawScore Recorded score
 * @param {'male'|'female'} gender Athlete gender
 * @param {object} metadata Extra session metadata
 * @returns {object} Separated, evidence-based assessment result
 */
export function evaluateSaiTestPerformance(testId, rawScore, gender = 'male', metadata = {}) {
  const cId = canonicalizeTestId(testId);
  const isFemale = String(gender).toLowerCase() === 'female';

  const scoreNum = typeof rawScore === 'number' ? rawScore : parseFloat(rawScore);
  const isValidNumber = typeof scoreNum === 'number' && !isNaN(scoreNum) && isFinite(scoreNum);

  // Guard: If test is not registered in official registry
  if (!SCORING_REGISTRY[cId]) {
    const rawMeasurement = {
      value: isValidNumber ? scoreNum : null,
      unit: '',
      precision: 0,
      is_lower_better: false,
      valid: false,
      is_valid: false,
      score_display: isValidNumber ? String(scoreNum) : '--',
      attempts: metadata.attempts || null,
    };
    const officialScore = {
      status: 'official_scoring_unavailable',
      verification_status: 'UNVERIFIED',
      protocol_id: null,
      protocol_version: null,
      source_document: null,
      source_page: null,
      source_url: null,
      points: null,
      max_points: null,
      grade: null,
      reason: 'Unknown or unverified test protocol.',
      benchmarks: null
    };
    const appGenerated = {
      composite_score: 0,
      tier_label: 'Unverified Test',
      app_points: 0,
      app_max_points: 0,
      feedback: 'This test is not registered in official Khelo India or SAI protocols.',
      is_certified: false,
      methodology: 'unverified_protocol',
      domain: 'General'
    };
    return {
      raw_measurement: rawMeasurement,
      official_score: officialScore,
      app_generated: appGenerated,
      testId: testId,
      testName: testId,
      score: scoreNum,
      scoreDisplay: String(scoreNum),
      unit: '',
      tier: 'Unverified',
      shortTier: 'Unverified',
      points: 'Official Scoring Unavailable',
      pointValue: null,
      maxPoints: null,
      compositeScore: 0,
      benchmarks: null,
      feedback: appGenerated.feedback,
      saiSportNotes: 'Unverified Test Protocol',
      domain: 'General',
      category: 'General'
    };
  }

  const reg = SCORING_REGISTRY[cId];
  const isPhysicallyValid = isValidNumber && scoreNum >= 0 && (!reg.isLowerBetter || scoreNum > 0);
  const isValidScore = isPhysicallyValid;

  // Format raw display
  const precision = reg.precision ?? 0;
  const formattedScore = isPhysicallyValid
    ? (precision > 0 ? scoreNum.toFixed(precision) : Math.round(scoreNum).toString())
    : '--';
  const scoreDisplay = `${formattedScore} ${reg.unit}`.trim();

  // ─────────────────────────────────────────────────────────────────────────────
  // A. RAW MEASUREMENT OBJECT
  // ─────────────────────────────────────────────────────────────────────────────
  const rawMeasurement = {
    value: isPhysicallyValid ? scoreNum : null,
    unit: reg.unit,
    precision: reg.precision,
    is_lower_better: reg.isLowerBetter,
    valid: isPhysicallyValid,
    is_valid: isPhysicallyValid,
    score_display: scoreDisplay,
    attempts: metadata.attempts || null,
  };

  // ─────────────────────────────────────────────────────────────────────────────
  // B. OFFICIAL SCORE & C. APP-GENERATED EVALUATION
  // ─────────────────────────────────────────────────────────────────────────────

  // Case 1: Descriptive Anthropometrics (Height / Weight)
  if (reg.verificationStatus === 'OFFICIALLY_VERIFIED' || reg.status === 'official_scoring_unavailable') {
    const officialScore = {
      status: 'official_scoring_unavailable',
      verification_status: 'OFFICIALLY_VERIFIED',
      protocol_id: reg.programme,
      protocol_version: 'May 2021',
      source_document: reg.sourceDocument,
      source_page: reg.sourcePage,
      source_url: reg.sourceUrl,
      points: null,
      max_points: null,
      grade: null,
      reason: reg.reason || 'Descriptive anthropometric measurement without points grading.',
      benchmarks: null,
      official_scoring_notice: 'Officially verified non-graded descriptive anthropometric measurement. By official protocol definition, no points or competitive grades are awarded.'
    };

    const appGenerated = {
      composite_score: isPhysicallyValid ? 80 : 0,
      tier_label: 'Standard Measurement',
      app_points: null,
      app_max_points: null,
      feedback: `${reg.name}: ${scoreDisplay}. ${reg.reason}`,
      is_certified: false,
      methodology: 'sports_ai_anthropometric_v1',
      domain: reg.category
    };

    return {
      raw_measurement: rawMeasurement,
      official_score: officialScore,
      app_generated: appGenerated,
      // Legacy backwards-compatibility
      testId: cId,
      testName: reg.name,
      score: scoreNum,
      scoreDisplay,
      unit: reg.unit,
      tier: 'Standard Anthropometric Record',
      shortTier: 'Recorded',
      points: 'Official Scoring Unavailable',
      pointValue: null,
      maxPoints: null,
      compositeScore: appGenerated.composite_score,
      benchmarks: null,
      feedback: appGenerated.feedback,
      saiSportNotes: `${reg.sourceDocument} (${reg.sourcePage})`,
      domain: reg.category,
      category: reg.category
    };
  }

  // Case 2: BMI Test (Range-based Health Category)
  if (cId === 'bmiTest') {
    let pts = 0;
    let gradeLabel = 'Needs Improvement';
    let shortTier = 'Needs Improvement';
    let composite = 40;

    if (isValidScore && scoreNum > 0) {
      if (scoreNum < 18.5) {
        pts = 1;
        gradeLabel = 'Underweight';
        shortTier = 'Underweight';
        composite = 65;
      } else if (scoreNum <= 24.9) {
        pts = 3;
        gradeLabel = 'Normal / Healthy Weight';
        shortTier = 'Healthy';
        composite = 95;
      } else if (scoreNum <= 29.9) {
        pts = 1;
        gradeLabel = 'Overweight';
        shortTier = 'Overweight';
        composite = 60;
      } else {
        pts = 0;
        gradeLabel = 'Obese';
        shortTier = 'Obese';
        composite = 40;
      }
    }

    const officialScore = {
      status: isValidScore ? 'procedure_verified_only' : 'invalid',
      verification_status: 'PROCEDURE_VERIFIED_ONLY',
      protocol_id: reg.programme,
      protocol_version: '2021',
      source_document: reg.sourceDocument,
      source_page: reg.sourcePage,
      source_url: reg.sourceUrl,
      points: null, // Points conversion is app-generated; adult cutoffs cannot be presented as official youth scores
      max_points: null,
      grade: null,
      official_scoring_notice: 'BMI calculation procedure verified. Adult 18.5-24.9 thresholds are an app-generated reference. Official pediatric clinical assessment requires age- and sex-specific BMI Z-scores (WHO 2007 / IAP 2015).',
      benchmarks: null
    };

    const appGenerated = {
      composite_score: composite,
      tier_label: shortTier,
      app_points: pts,
      app_max_points: 3,
      benchmark_tiers: {
        healthy: '18.5 - 24.9 kg/m² (Adult general reference)',
        overweight: '25.0 - 29.9 kg/m²',
        underweight: '< 18.5 kg/m²'
      },
      feedback: reg.coachFeedback[shortTier.toLowerCase()] || reg.coachFeedback.good,
      is_certified: false,
      methodology: 'sports_ai_normalized_percentile_v1',
      domain: reg.category
    };

    return {
      raw_measurement: rawMeasurement,
      official_score: officialScore,
      app_generated: appGenerated,
      testId: cId,
      testName: reg.name,
      score: scoreNum,
      scoreDisplay,
      unit: reg.unit,
      tier: `App Tier: ${gradeLabel}`,
      shortTier,
      points: `App Benchmark: ${pts} / 3 Points`,
      pointValue: pts,
      maxPoints: 3,
      compositeScore: composite,
      benchmarks: appGenerated.benchmark_tiers,
      feedback: appGenerated.feedback,
      saiSportNotes: `${reg.sourceDocument} (${reg.sourcePage})`,
      domain: reg.category,
      category: reg.category
    };
  }

  // Case 3: Nelson Reaction Test (7-Point Standardized Scale)
  if (cId === 'reactionTest' && reg.scale7) {
    let pts = 0;
    let tierLabel = 'Poor';
    if (isValidScore) {
      const isSeconds = scoreNum < 1.0;
      for (const step of reg.scale7) {
        if (isSeconds ? scoreNum <= step.timeS : scoreNum <= step.maxCm) {
          pts = step.points;
          tierLabel = step.label;
          break;
        }
      }
    }

    const compositeScore = isValidScore ? Math.min(Math.round((pts / 7) * 100), 100) : 35;
    const grade = tierLabel === 'Excellent' ? 'Tier 1 - Excellent' : (tierLabel === 'Good' ? 'Tier 2 - Good' : (tierLabel === 'Average' ? 'Tier 3 - Average' : 'Needs Improvement'));

    const officialScore = {
      status: isValidScore ? 'procedure_verified_only' : 'invalid',
      verification_status: 'PROCEDURE_VERIFIED_ONLY',
      protocol_id: reg.programme,
      protocol_version: 'May 2021',
      source_document: reg.sourceDocument,
      source_page: reg.sourcePage,
      source_url: reg.sourceUrl,
      points: null, // Points conversion is app-generated!
      max_points: null,
      grade: null,
      official_scoring_notice: 'Nelson ruler drop procedure and Davis (2000) descriptive categories verified in SAI TID p. 210. 7-point numeric weighting is an app-generated benchmark.',
      benchmarks: null
    };

    const appGenerated = {
      composite_score: Math.max(compositeScore, 40),
      tier_label: tierLabel,
      app_points: pts,
      app_max_points: 7,
      benchmark_tiers: {
        excellent: '< 0.124s (< 7.5cm)',
        good: '0.124 - 0.180s (7.5 - 15.9cm)',
        average: '0.180 - 0.204s (15.9 - 20.4cm)'
      },
      feedback: reg.coachFeedback[tierLabel.toLowerCase()] || reg.coachFeedback.good,
      is_certified: false,
      methodology: 'sports_ai_normalized_percentile_v1',
      domain: reg.category
    };

    return {
      raw_measurement: rawMeasurement,
      official_score: officialScore,
      app_generated: appGenerated,
      testId: cId,
      testName: reg.name,
      score: scoreNum,
      scoreDisplay,
      unit: reg.unit,
      tier: `App Tier: ${grade}`,
      shortTier: tierLabel,
      points: `App Benchmark: ${pts} / 7 Points`,
      pointValue: pts,
      maxPoints: 7,
      compositeScore: appGenerated.composite_score,
      benchmarks: appGenerated.benchmark_tiers,
      feedback: appGenerated.feedback,
      saiSportNotes: `${reg.sourceDocument} (${reg.sourcePage})`,
      domain: reg.category,
      category: reg.category
    };
  }

  // Case 4: Standard 3-Point Matrix (Speed, Power, Strength, Agility, Endurance, Balance, Mobility)
  const norms = isFemale ? reg.norms.female : reg.norms.male;
  const isLowerBetter = reg.isLowerBetter;

  let pts = 0;
  let shortTier = 'Needs Improvement';
  let isOptimal = false;

  if (isValidScore) {
    if (isLowerBetter) {
      if (scoreNum <= 0) {
        pts = 0;
        shortTier = 'Needs Improvement';
      } else if (scoreNum <= norms.excellent) {
        pts = 3;
        shortTier = 'Excellent';
        isOptimal = true;
      } else if (scoreNum <= norms.good) {
        pts = 2;
        shortTier = 'Good';
        isOptimal = true;
      } else if (scoreNum <= norms.average) {
        pts = 1;
        shortTier = 'Average';
      } else {
        pts = 0;
        shortTier = 'Needs Improvement';
      }
    } else {
      if (scoreNum >= norms.excellent) {
        pts = 3;
        shortTier = 'Excellent';
        isOptimal = true;
      } else if (scoreNum >= norms.good) {
        pts = 2;
        shortTier = 'Good';
        isOptimal = true;
      } else if (scoreNum >= norms.average) {
        pts = 1;
        shortTier = 'Average';
      } else {
        pts = 0;
        shortTier = 'Needs Improvement';
      }
    }
  }

  // Normalized 0-100 composite score
  let compositeScore = 50;
  if (!isValidScore || (isLowerBetter && scoreNum <= 0)) {
    compositeScore = 30;
  } else if (isLowerBetter) {
    if (scoreNum <= norms.excellent) {
      compositeScore = 95;
    } else {
      const spread = norms.average - norms.excellent;
      const progress = spread > 0 ? (norms.average - scoreNum) / spread : 0;
      compositeScore = Math.min(Math.max(Math.round(70 + progress * 20), 45), 98);
    }
  } else {
    if (scoreNum >= norms.excellent) {
      compositeScore = Math.min(Math.round(90 + ((scoreNum - norms.excellent) / Math.max(1, norms.excellent)) * 10), 99);
    } else if (scoreNum >= norms.good) {
      const spread = norms.excellent - norms.good;
      compositeScore = Math.round(80 + ((scoreNum - norms.good) / Math.max(1, spread)) * 10);
    } else if (scoreNum >= norms.average) {
      const spread = norms.good - norms.average;
      compositeScore = Math.round(65 + ((scoreNum - norms.average) / Math.max(1, spread)) * 15);
    } else {
      compositeScore = Math.max(Math.round((scoreNum / Math.max(1, norms.average)) * 60), 35);
    }
  }

  const prefix = isLowerBetter ? '<=' : '>=';
  const prefixAvg = isLowerBetter ? '>' : '<';
  const grade = shortTier === 'Excellent' ? 'Tier 1 - Excellent' : (shortTier === 'Good' ? 'Tier 2 - Good' : (shortTier === 'Average' ? 'Tier 3 - Average' : 'Needs Improvement'));

  const isAppGen = reg.verificationStatus === 'APP_GENERATED';
  const officialScore = {
    status: !isValidScore ? 'invalid' : (isAppGen ? 'app_generated' : 'procedure_verified_only'),
    verification_status: reg.verificationStatus || 'PROCEDURE_VERIFIED_ONLY',
    protocol_id: reg.programme,
    protocol_version: 'May 2021',
    source_document: reg.sourceDocument,
    source_page: reg.sourcePage,
    source_url: reg.sourceUrl,
    points: null, // Official points table not defined in source
    max_points: null,
    grade: null,
    official_scoring_notice: isAppGen
      ? 'Designed by Sports AI for dynamic coordination computer-vision screening. Not an official SAI Olympic talent identification battery test.'
      : 'Testing procedure, equipment, and attempt rules verified in official protocol. Official universal point-conversion tables (3/2/1 points) are not published by SAI/Khelo India. Points scoring is an app-generated talent benchmark.',
    benchmarks: null
  };

  const appGenerated = {
    composite_score: compositeScore,
    tier_label: shortTier,
    app_points: pts,
    app_max_points: 3,
    benchmark_tiers: {
      excellent: `${prefix} ${norms.excellent} ${reg.unit}`,
      good: `${norms.good} ${reg.unit}`,
      average: `${prefixAvg} ${norms.average} ${reg.unit}`
    },
    feedback: (
      reg.coachFeedback[shortTier.toLowerCase().replace(/\s+/g, '')] ||
      (shortTier.toLowerCase().includes('needs') ? reg.coachFeedback.needsImprovement : null) ||
      (shortTier.toLowerCase().includes('average') ? reg.coachFeedback.average : null) ||
      reg.coachFeedback.good
    ),
    is_certified: false,
    methodology: 'sports_ai_normalized_percentile_v1',
    domain: reg.category
  };

  return {
    raw_measurement: rawMeasurement,
    official_score: officialScore,
    app_generated: appGenerated,
    testId: cId,
    testName: reg.name,
    score: scoreNum,
    scoreDisplay,
    unit: reg.unit,
    tier: `App Tier: ${grade}`,
    shortTier,
    points: `App Benchmark: ${pts} / 3 Points`,
    pointValue: pts,
    maxPoints: 3,
    compositeScore,
    isOptimal,
    benchmarks: appGenerated.benchmark_tiers,
    feedback: appGenerated.feedback,
    saiSportNotes: `${reg.sourceDocument} (${reg.sourcePage})`,
    domain: reg.category,
    category: reg.category
  };
}

export function computeOverallInsights(sessions = [], gender = 'male', sportsData = []) {
  if (!sessions || sessions.length === 0) {
    return {
      hasSessions: false,
      isDataSufficient: false,
      readinessScore: null,
      speedScore: null,
      powerScore: null,
      strengthScore: null,
      mobilityScore: null,
      scoutingTitle: 'National Talent Identification',
      scoutingDesc: 'Complete assessments to unlock evidence-based Olympic & National sports recommendations.',
      recommendedSports: [],
      detailedRecommendations: [],
      weeklyBars: [0, 0, 0, 0, 0, 0, 0],
      totalTests: 0,
      activeDays: '0 / 7',
      talentTier: 'Unassessed',
      insufficientDataReason: 'No completed assessment sessions found.'
    };
  }

  // 1. Group latest performance scores by canonical test key
  const bestByTest = {};
  for (const s of sessions) {
    const cId = canonicalizeTestId(s.exerciseType);
    if (!cId) continue;
    const scoreVal = typeof s.score === 'number' ? s.score : parseFloat(s.score) || 0;
    let metaObj = {};
    try {
      if (typeof s.metadata === 'string') metaObj = JSON.parse(s.metadata);
      else if (typeof s.metadata === 'object' && s.metadata) metaObj = s.metadata;
    } catch (e) {}

    const evalResult = evaluateSaiTestPerformance(cId, scoreVal, gender, metaObj);
    if (!bestByTest[cId] || evalResult.compositeScore > bestByTest[cId].compositeScore) {
      bestByTest[cId] = { ...evalResult, rawScore: scoreVal, rawSession: s };
    }
  }

  const evaluatedTests = Object.values(bestByTest);

  // 2. Compute Actual Domain Scores (NEVER inject artificial 85-88 fallbacks)
  const speedIds = ['thirtyMeterSprint', 'fiftyMeterSprint', 'fiveTenFiveShuttleRun', 'fourByTenShuttle', 'lateralMovement', 'reactionTest', 'jumpingJacks'];
  const powerIds = ['verticalJump', 'standingLongJump', 'medicineBallThrow'];
  const strengthIds = ['squats', 'pushUps', 'sitUps', 'plank', 'partialCurlUp', 'lunges', 'sixHundredMeterRun', 'endurance800m', 'endurance1600m', 'beepTest'];
  const mobilityIds = ['flexibilityTest', 'shoulderMobility', 'singleLegBalance'];

  const calcDomainAvg = (idList) => {
    const matched = evaluatedTests.filter(t => idList.includes(t.testId));
    if (matched.length === 0) return null;
    const sum = matched.reduce((acc, t) => acc + (t.compositeScore || 0), 0);
    return Math.round(sum / matched.length);
  };

  const speedScore = calcDomainAvg(speedIds);
  const powerScore = calcDomainAvg(powerIds);
  const strengthScore = calcDomainAvg(strengthIds);
  const mobilityScore = calcDomainAvg(mobilityIds);

  const evaluatedDomains = [
    { name: 'Speed', score: speedScore, ids: speedIds },
    { name: 'Power', score: powerScore, ids: powerIds },
    { name: 'Strength & Endurance', score: strengthScore, ids: strengthIds },
    { name: 'Mobility', score: mobilityScore, ids: mobilityIds },
  ].filter(d => d.score !== null);

  // 3. Data Sufficiency Check: Athlete must have >= 2 distinct domains and >= 2 tests
  if (evaluatedDomains.length < 2 || evaluatedTests.length < 2) {
    const validScores = evaluatedTests.map(t => t.compositeScore).filter(s => typeof s === 'number');
    const readinessScore = validScores.length > 0
      ? Math.round(validScores.reduce((a, b) => a + b, 0) / validScores.length)
      : null;

    return {
      hasSessions: true,
      isDataSufficient: false,
      readinessScore,
      speedScore,
      powerScore,
      strengthScore,
      mobilityScore,
      scoutingTitle: 'Preliminary Assessment • Insufficient Battery Data',
      scoutingDesc: 'To generate evidence-based sports recommendations, complete tests across at least 2 fitness domains (e.g. Speed, Power, or Strength).',
      recommendedSports: [],
      detailedRecommendations: [],
      totalTests: sessions.length,
      activeDays: `${Math.min(sessions.length, 7)} / 7`,
      talentTier: 'Preliminary / Incomplete Battery',
      insufficientDataReason: 'At least 2 distinct assessment domains must be completed to prevent speculative sport matching.'
    };
  }

  // 4. Composite Readiness Score from actually tested domains
  const readinessScore = Math.round(
    evaluatedDomains.reduce((acc, d) => acc + d.score, 0) / evaluatedDomains.length
  );

  let talentTier = 'Grassroots Talent Pool';
  if (readinessScore >= 90) talentTier = 'National Elite Tier 1';
  else if (readinessScore >= 80) talentTier = 'State Academy Tier 2';
  else if (readinessScore >= 70) talentTier = 'District Development Tier 3';

  // 5. Evidence-based sport suitability rules based on canonical MAUT recommendation engine
  const engineResult = evaluateSportsRecommendations(sessions, gender);

  const detailedRecommendations = (engineResult.rankedSports || []).map(s => ({
    sportId: s.sportId,
    sportName: s.sportName,
    matchPercent: s.provisionalFitScore,
    provisionalFitScore: s.provisionalFitScore,
    tier: s.tier,
    strengths: s.strengths,
    reason: s.rationale,
    testedCount: s.testedAttributes ? s.testedAttributes.length : 0,
    completeness: s.completeness,
    missingEssentialTests: s.missingEssentialTests,
    missingAttributes: s.missingAttributes,
    contradictions: s.contradictions,
    rawAssessments: s.rawAssessments,
    protocolScores: s.rawAssessments,
    subEvents: s.subEvents,
    sources: s.sources
  }));

  const topRecommendations = detailedRecommendations.slice(0, 3);
  const topSports = topRecommendations.map(c => c.sportName);

  return {
    hasSessions: true,
    isDataSufficient: engineResult.isDataSufficient,
    readinessScore: engineResult.readinessScore || readinessScore,
    speedScore,
    powerScore,
    strengthScore,
    mobilityScore,
    scoutingTitle: `AI Talent Identification Matrix • ${talentTier}`,
    scoutingDesc: `High potential detected in ${topSports.join(', ')} based on national benchmark standards.`,
    recommendedSports: topSports,
    detailedRecommendations: topRecommendations,
    rankedSports: engineResult.rankedSports,
    rulesVersion: engineResult.rulesVersion,
    methodology: engineResult.methodology,
    disclaimer: engineResult.disclaimer,
    domainScores: engineResult.domainScores,
    totalTests: sessions.length,
    activeDays: `${Math.min(sessions.length, 7)} / 7`,
    talentTier,
    insufficientDataReason: engineResult.insufficientDataReason
  };
}

export default {
  OFFICIAL_PROTOCOL_SOURCES,
  CANONICAL_TEST_KEYS,
  SCORING_REGISTRY,
  SAI_BENCHMARKS,
  canonicalizeTestId,
  getTestScoringDefinition,
  getAllScoringDefinitions,
  evaluateSaiTestPerformance,
  computeOverallInsights
};
