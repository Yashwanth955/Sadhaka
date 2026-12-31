import { Platform } from 'react-native';
import { initDb } from './DatabaseModel';
import { MOCK_USER_ID, MOCK_USER_PROFILE, getUserProfileFromDb, seedMockUserIfEmpty } from './UserModel';
import { getSessionHistory, MOCK_SESSIONS, seedMockSessionsIfEmpty } from './SessionModel';
import { getTestsFromLocalDb } from './TestDefinitionModel';
import testDefinitionsData from '../data/testDefinitionsData.json';
import { evaluateSaiTestPerformance, computeOverallInsights } from '../utils/saiNormsEvaluator.js';
import { saveLocalRecommendation } from './RecommendationModel';
import { isRepetitionTest } from '../assessment';

/**
 * Seeds both mock user and mock sessions if the database tables are empty.
 */
export async function seedMockDataIfEmpty(db) {
  await seedMockUserIfEmpty(db);
  await seedMockSessionsIfEmpty(db);
}

/**
 * Computes comprehensive progress metrics, weekly charts, readiness index,
 * streak, and personal bests for a user and timeFilter ('Day' | 'Week' | 'Month').
 *
 * @param {string|null} userId - The user's ID
 * @param {string} timeFilter - 'Day' | 'Week' | 'Month'
 * @returns {Promise<object>} Comprehensive progress metrics
 */
export async function getUserProgressMetrics(userId = null, timeFilter = 'Week') {
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const curDate = new Date();
  const pastMonths = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(curDate.getFullYear(), curDate.getMonth() - i, 1);
    pastMonths.push({
      label: monthNames[d.getMonth()],
      month: d.getMonth(),
      year: d.getFullYear(),
    });
  }

  if (!userId) {
    const isMonth = timeFilter === 'Month';
    const isDay = timeFilter === 'Day';
    return {
      profile: null,
      hasSessions: false,
      totalTests: 0,
      activeDaysThisWeek: isMonth ? '0 / 6' : isDay ? '0 hrs' : '0 / 7',
      activeLabel: isMonth ? 'Active Months (Past 6 Months)' : isDay ? 'Active Hours (Today)' : 'Active Days (This Week)',
      activeValue: isMonth ? '0 / 6' : isDay ? '0 hrs' : '0 / 7',
      trainingStreak: 0,
      readinessScore: 0,
      weeklyBars: isMonth ? [0, 0, 0, 0, 0, 0] : isDay ? [0, 0, 0, 0, 0] : [0, 0, 0, 0, 0, 0, 0],
      days: isMonth ? pastMonths.map(m => m.label) : isDay ? ['7AM', '10AM', '1PM', '4PM', '7PM'] : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      trendBadge: '0%',
      chartTitle: isMonth ? 'Monthly Progression' : isDay ? 'Readiness Index' : 'Overall Score',
      chartLabel: isMonth ? 'MONTHLY METRICS' : isDay ? "TODAY'S INTENSITY" : 'PERFORMANCE TREND',
      recentTests: [],
      allSessions: [],
      personalBests: []
    };
  }

  const db = await initDb();
  const isMock = userId === MOCK_USER_ID;

  if (db && isMock) {
    await seedMockDataIfEmpty(db);
  }

  // Retrieve user profile from DB (or fallback)
  const profile = await getUserProfileFromDb(userId);

  // Retrieve all sessions for this user
  let sessions = await getSessionHistory(userId);
  if (isMock && (!sessions || sessions.length === 0)) {
    sessions = await getSessionHistory(MOCK_USER_ID);
    if (!sessions || sessions.length === 0) {
      sessions = MOCK_SESSIONS;
    }
  } else if (!sessions) {
    sessions = [];
  }

  const hasSessions = Boolean(sessions && sessions.length > 0);
  const streak = profile?.trainingStreak ?? 0;
  const readinessScore = profile?.readinessScore ?? 0;

  // Test definitions lookup
  const allTests = await getTestsFromLocalDb();
  const testMap = {};
  allTests.forEach(t => { testMap[t.id] = t; });

  const athleteGender = (profile?.gender || 'male').toLowerCase() === 'female' ? 'female' : 'male';
  const overallInsights = computeOverallInsights(sessions, athleteGender);

  // Format all sessions with test definition data & national benchmark norms
  const formattedAll = sessions.map((s, idx) => {
    const cId = canonicalizeTestId(s.exerciseType);
    const def = testMap[cId] || testDefinitionsData[cId] || testMap[s.exerciseType] || testDefinitionsData[s.exerciseType] || {};
    const unit = def.benchmarkUnit || '';
    const dateObj = new Date(s.createdAt);
    const dateText = dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const timeText = dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    let metaObj = {};
    try {
      if (typeof s.metadata === 'string') metaObj = JSON.parse(s.metadata);
      else if (typeof s.metadata === 'object' && s.metadata) metaObj = s.metadata;
    } catch (e) {}

    const saiEval = evaluateSaiTestPerformance(
      cId || s.exerciseType,
      s.score,
      athleteGender,
      metaObj
    );

    let icon = 'fitness-center';
    if (def.category === 'Speed') icon = 'timer';
    else if (def.category === 'Power') icon = 'height';
    else if (def.category === 'Agility') icon = 'directions-run';
    else if (def.category === 'Strength') icon = 'fitness-center';

    const isRep = isRepetitionTest(s.exerciseType) || isRepetitionTest(cId);
    let repHistory = [];
    if (isRep) {
      try {
        if (typeof s.telemetry_history === 'string') repHistory = JSON.parse(s.telemetry_history);
        else if (Array.isArray(s.telemetry_history)) repHistory = s.telemetry_history;
        else if (typeof s.repHistory === 'string') repHistory = JSON.parse(s.repHistory);
        else if (Array.isArray(s.repHistory)) repHistory = s.repHistory;
      } catch (e) {}
    }

    return {
      ...s,
      id: s.id || String(idx + 1),
      exerciseType: s.exerciseType,
      testId: cId || s.exerciseType,
      title: def.name || s.exerciseType,
      category: def.category || 'Fitness',
      score: s.score,
      scoreText: saiEval.scoreDisplay || `${s.score}${unit ? ' ' + unit : ''}`.trim(),
      badge: saiEval.shortTier || (idx === 0 ? 'Personal Best' : (s.score >= 50 ? 'Top 15%' : 'Completed')),
      tier: saiEval.tier,
      points: saiEval.points,
      compositeScore: saiEval.compositeScore,
      saiSportNotes: saiEval.saiSportNotes,
      dateText: `${def.category || 'Fitness'} • ${dateText}`,
      timeText,
      feedback: s.feedback || saiEval.feedback || '',
      icon: icon,
      createdAt: s.createdAt,
      dateString: dateObj.toDateString(),
      videoUri: s.videoUri || s.video_uri || null,
      remoteVideoUri: s.remoteVideoUri || null,
      duration: Number(s.duration) || 30,
      metadata: s.client_metadata || s.metadata || null,
      telemetry_history: s.telemetry_history || null,
      repHistory,
    };
  });

  // Dynamic values computed from real user sessions depending on timeFilter ('Day' | 'Week' | 'Month')
  const now = Date.now();
  let weeklyBars = [0, 0, 0, 0, 0, 0, 0];
  let days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  let totalTests = sessions.length;
  let activeLabel = 'Active Days (This Week)';
  let activeValue = '0 / 7';
  let trendBadge = '--';
  let chartTitle = 'Overall Score';
  let chartLabel = 'PERFORMANCE TREND';
  let recentTests = formattedAll.slice(0, 5);

  if (timeFilter === 'Day') {
    days = ['7AM', '10AM', '1PM', '4PM', '7PM'];
    weeklyBars = [0, 0, 0, 0, 0];
    activeLabel = 'Active Hours (Today)';
    activeValue = '0 hrs';
    chartTitle = 'Readiness Index';
    chartLabel = "TODAY'S INTENSITY";
    recentTests = formattedAll.slice(0, 3);
  } else if (timeFilter === 'Month') {
    days = pastMonths.map(m => m.label);
    weeklyBars = [0, 0, 0, 0, 0, 0];
    activeLabel = 'Active Months (Past 6 Months)';
    activeValue = '0 / 6';
    chartTitle = 'Monthly Progression';
    chartLabel = 'MONTHLY METRICS';
    recentTests = formattedAll.slice(0, 5);
  }

  if (hasSessions) {
    if (timeFilter === 'Day') {
      days = ['7AM', '10AM', '1PM', '4PM', '7PM'];
      activeLabel = 'Active Hours (Today)';
      chartTitle = 'Readiness Index';
      chartLabel = "TODAY'S INTENSITY";
      recentTests = formattedAll.slice(0, 3);

      const todayDateStr = new Date().toDateString();
      const todaySessions = sessions.filter(s => new Date(s.createdAt).toDateString() === todayDateStr);
      const activeHoursSet = new Set(todaySessions.map(s => new Date(s.createdAt).getHours()));
      activeValue = `${activeHoursSet.size} hrs`;

      const slotBins = [
        todaySessions.filter(s => new Date(s.createdAt).getHours() < 9),
        todaySessions.filter(s => { const h = new Date(s.createdAt).getHours(); return h >= 9 && h < 12; }),
        todaySessions.filter(s => { const h = new Date(s.createdAt).getHours(); return h >= 12 && h < 15; }),
        todaySessions.filter(s => { const h = new Date(s.createdAt).getHours(); return h >= 15 && h < 18; }),
        todaySessions.filter(s => new Date(s.createdAt).getHours() >= 18),
      ];
      weeklyBars = slotBins.map(bin => {
        if (bin.length === 0) return 0;
        const sum = bin.reduce((acc, s) => {
          const evalRes = evaluateSaiTestPerformance(canonicalizeTestId(s.exerciseType), s.score, athleteGender);
          return acc + (evalRes.compositeScore || 50);
        }, 0);
        return Math.round(sum / bin.length);
      });
    } else if (timeFilter === 'Month') {
      days = pastMonths.map(m => m.label);
      activeLabel = 'Active Months (Past 6 Months)';
      chartTitle = 'Monthly Progression';
      chartLabel = 'MONTHLY METRICS';
      recentTests = formattedAll.slice(0, 5);

      const monthBins = pastMonths.map(m => {
        return sessions.filter(s => {
          if (!s.createdAt) return false;
          const sDate = new Date(s.createdAt);
          return sDate.getFullYear() === m.year && sDate.getMonth() === m.month;
        });
      });
      const activeMonths = monthBins.filter(bin => bin.length > 0).length;
      activeValue = `${activeMonths} / 6`;
      weeklyBars = monthBins.map(bin => {
        if (bin.length === 0) return 0;
        const sum = bin.reduce((acc, s) => {
          const evalRes = evaluateSaiTestPerformance(canonicalizeTestId(s.exerciseType), s.score, athleteGender);
          return acc + (evalRes.compositeScore || 50);
        }, 0);
        return Math.round(sum / bin.length);
      });
    } else {
      // Default: Week
      days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      activeLabel = 'Active Days (This Week)';
      const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
      const weekSessions = sessions.filter(s => new Date(s.createdAt).getTime() >= sevenDaysAgo);
      const activeDatesSet = new Set(weekSessions.map(s => new Date(s.createdAt).toDateString()));
      activeValue = `${activeDatesSet.size} / 7`;

      const dayMap = { 1: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 0: 6 };
      const dayBins = [[], [], [], [], [], [], []];
      weekSessions.forEach(s => {
        const dayIdx = dayMap[new Date(s.createdAt).getDay()];
        if (dayIdx !== undefined) dayBins[dayIdx].push(s);
      });
      weeklyBars = dayBins.map(bin => {
        if (bin.length === 0) return 0;
        const sum = bin.reduce((acc, s) => {
          const evalRes = evaluateSaiTestPerformance(canonicalizeTestId(s.exerciseType), s.score, athleteGender);
          return acc + (evalRes.compositeScore || 50);
        }, 0);
        return Math.round(sum / bin.length);
      });
    }

    if (sessions.length >= 2) {
      const mid = Math.floor(sessions.length / 2);
      const recentHalf = sessions.slice(0, mid);
      const olderHalf = sessions.slice(mid);
      const avgScore = (arr) => arr.reduce((acc, s) => acc + (parseFloat(s.score) || 0), 0) / (arr.length || 1);
      const rAvg = avgScore(recentHalf);
      const oAvg = avgScore(olderHalf);
      if (oAvg > 0) {
        const pct = Math.round(((rAvg - oAvg) / oAvg) * 100);
        trendBadge = pct >= 0 ? `+${pct}%` : `${pct}%`;
      } else {
        trendBadge = '+0%';
      }
    } else {
      trendBadge = '0%';
    }
  }

  // Real personal bests computed directly from user sessions
  let personalBests = [];
  if (hasSessions) {
    const bestByExercise = {};
    sessions.forEach(s => {
      const cId = canonicalizeTestId(s.exerciseType);
      const def = testMap[cId] || testDefinitionsData[cId] || {};
      const scoreNum = parseFloat(s.score) || 0;
      const isLowerBetter = def.benchmarkDirection === 'lower_is_better' || def.detectionMethod === 'fall_count_fixed';

      const current = bestByExercise[cId];
      const isBetter = !current || (isLowerBetter ? scoreNum < current.rawScore : scoreNum > current.rawScore);

      if (isBetter) {
        const saiEval = evaluateSaiTestPerformance(cId, scoreNum, athleteGender);
        bestByExercise[cId] = {
          id: String(s.id || cId),
          name: def.name || s.exerciseType,
          score: `${scoreNum} ${def.benchmarkUnit || ''}`.trim(),
          rawScore: scoreNum,
          category: def.category || 'Fitness',
          tier: saiEval.tier,
          icon: def.category === 'Speed' ? 'timer' : (def.category === 'Power' ? 'height' : 'fitness-center')
        };
      }
    });
    personalBests = Object.values(bestByExercise);
  }

  const metricsResult = {
    profile: profile || (isMock ? MOCK_USER_PROFILE : null),
    hasSessions,
    totalTests,
    activeDaysThisWeek: activeValue,
    activeLabel,
    activeValue,
    trainingStreak: streak,
    readinessScore: overallInsights.readinessScore,
    speedScore: overallInsights.speedScore,
    powerScore: overallInsights.powerScore,
    strengthScore: overallInsights.strengthScore,
    scoutingTitle: overallInsights.scoutingTitle,
    scoutingDesc: overallInsights.scoutingDesc,
    recommendedSports: overallInsights.recommendedSports,
    detailedRecommendations: overallInsights.detailedRecommendations || [],
    rankedSports: overallInsights.rankedSports || [],
    rulesVersion: overallInsights.rulesVersion || 'v1.0.0',
    methodology: overallInsights.methodology || 'provisional_rules',
    disclaimer: overallInsights.disclaimer || '',
    domainScores: overallInsights.domainScores || {},
    isDataSufficient: Boolean(overallInsights.isDataSufficient),
    insufficientDataReason: overallInsights.insufficientDataReason || '',
    talentTier: overallInsights.talentTier,
    weeklyBars,
    days,
    trendBadge,
    chartTitle,
    chartLabel,
    recentTests,
    allSessions: formattedAll,
    personalBests
  };

  // Asynchronously cache recommendation in local SQLite / webStore for offline use
  if (userId && overallInsights.isDataSufficient) {
    saveLocalRecommendation({
      userId,
      rulesVersion: overallInsights.rulesVersion,
      methodology: overallInsights.methodology,
      isDataSufficient: overallInsights.isDataSufficient,
      readinessScore: overallInsights.readinessScore,
      domainScores: overallInsights.domainScores,
      rankedSports: overallInsights.rankedSports,
      disclaimer: overallInsights.disclaimer,
      rawMeasurements: sessions
    }).catch(err => {
      console.warn('[ProgressModel] Offline recommendation cache notice:', err?.message || err);
    });
  }

  return metricsResult;
}

export const CANONICAL_TEST_KEYS = {
  '30msprinttest': 'thirtyMeterSprint',
  'thirtymetersprint': 'thirtyMeterSprint',
  '30m sprint': 'thirtyMeterSprint',
  '30 m sprint': 'thirtyMeterSprint',
  '50msprinttest': 'fiftyMeterSprint',
  'fiftymetersprint': 'fiftyMeterSprint',
  '50m sprint': 'fiftyMeterSprint',
  '50m sprint (standing start)': 'fiftyMeterSprint',
  'verticaljumptest': 'verticalJump',
  'verticaljump': 'verticalJump',
  'vertical jump': 'verticalJump',
  'pushupstest': 'pushUps',
  'pushups': 'pushUps',
  'push-ups': 'pushUps',
  'push ups': 'pushUps',
  'planktest': 'plank',
  'plank': 'plank',
  'shuttleruntest': 'fiveTenFiveShuttleRun',
  'fivetenfiveshuttlerun': 'fiveTenFiveShuttleRun',
  '5-10-5 shuttle run': 'fiveTenFiveShuttleRun',
  'shuttle run': 'fiveTenFiveShuttleRun',
  'squatstest': 'squats',
  'squats': 'squats',
  'squats (30s)': 'squats',
  'standingbroadjumptest': 'standingLongJump',
  'standinglongjump': 'standingLongJump',
  'standing long jump': 'standingLongJump',
  'partialcurluptest': 'partialCurlUp',
  'partialcurlup': 'partialCurlUp',
  'partial curl-up': 'partialCurlUp',
  'partial curl-up (30s)': 'partialCurlUp',
  'sitandreachtest': 'flexibilityTest',
  'flexibilitytest': 'flexibilityTest',
  'flexibility test': 'flexibilityTest',
  'sit & reach': 'flexibilityTest',
  'reactiontest': 'reactionTest',
  'reaction test': 'reactionTest',
  'beeptest': 'beepTest',
  'beep test': 'beepTest',
  'singlelegbalance': 'singleLegBalance',
  'single-leg balance': 'singleLegBalance',
  'single-leg balance (flamingo)': 'singleLegBalance',
  'shouldermobility': 'shoulderMobility',
  'shoulder mobility': 'shoulderMobility',
  'lateralmovement': 'lateralMovement',
  'lateral movement': 'lateralMovement',
  'bmitest': 'bmiTest',
  'bmi test': 'bmiTest',
  'heighttest': 'heightTest',
  'height test': 'heightTest',
  'weighttest': 'weightTest',
  'weight test': 'weightTest',
  'medicineballthrow': 'medicineBallThrow',
  'medicine ball throw': 'medicineBallThrow',
  'fourbytenshuttle': 'fourByTenShuttle',
  '4x10m shuttle run': 'fourByTenShuttle',
  'situps': 'sitUps',
  'sit-ups': 'sitUps',
  'sit-ups (30/45s)': 'sitUps',
  'endurance800m': 'endurance800m',
  '800m run': 'endurance800m',
  '800m endurance run': 'endurance800m',
  'endurance1600m': 'endurance1600m',
  '1.6 km run': 'endurance1600m',
  '1.6km run': 'endurance1600m',
  '1.6km endurance run': 'endurance1600m',
  'sixhundredmeterrun': 'sixHundredMeterRun',
  '600m run': 'sixHundredMeterRun',
  '600m run/walk': 'sixHundredMeterRun',
};

export function canonicalizeTestId(key) {
  if (!key) return '';
  const cleaned = String(key).trim().toLowerCase();
  return CANONICAL_TEST_KEYS[cleaned] || key;
}

/**
 * Retrieves user's performance record for each test:
 * best score, attempts, latest timestamp, and national benchmark tier.
 */
export async function getUserTestPerformances(userId = null, gender = 'male') {
  const isMock = !userId || userId === MOCK_USER_ID || String(userId).includes('mock') || userId === 'user_athlete_001';
  const targetUid = userId || MOCK_USER_ID;

  let sessions = await getSessionHistory(targetUid);
  if (isMock && (!sessions || sessions.length === 0)) {
    sessions = MOCK_SESSIONS;
  } else if (!sessions) {
    sessions = [];
  }

  // Load test definitions
  const allTests = await getTestsFromLocalDb();
  const testMap = {};
  allTests.forEach(t => { testMap[t.id] = t; });

  const { calculateBenchmarkTier } = require('./TestDefinitionModel');

  const performanceMap = {};

  for (const session of sessions) {
    const rawType = session.exerciseType;
    const cId = canonicalizeTestId(rawType);
    if (!cId) continue;

    const def = testMap[cId] || testDefinitionsData[cId] || {};
    const isLowerBetter = def.benchmarkDirection === 'lower_is_better' || def.detectionMethod === 'fall_count_fixed';
    const scoreNum = Number(session.score);

    if (!performanceMap[cId]) {
      performanceMap[cId] = {
        testId: cId,
        testName: def.name || rawType,
        category: def.category || 'Fitness',
        unit: def.benchmarkUnit || '',
        performed: true,
        bestScore: scoreNum,
        latestScore: scoreNum,
        attempts: 1,
        lastAttemptAt: session.createdAt,
        feedback: session.feedback || '',
        allScores: [scoreNum],
      };
    } else {
      const existing = performanceMap[cId];
      existing.attempts += 1;
      existing.allScores.push(scoreNum);

      if (new Date(session.createdAt) >= new Date(existing.lastAttemptAt)) {
        existing.latestScore = scoreNum;
        existing.lastAttemptAt = session.createdAt;
        if (session.feedback) existing.feedback = session.feedback;
      }

      if (isLowerBetter) {
        if (scoreNum < existing.bestScore) {
          existing.bestScore = scoreNum;
        }
      } else {
        if (scoreNum > existing.bestScore) {
          existing.bestScore = scoreNum;
        }
      }
    }
  }

  // Compute national benchmark tier for each test with performance
  for (const [cId, perf] of Object.entries(performanceMap)) {
    const def = testMap[cId] || testDefinitionsData[cId] || {};
    perf.tier = calculateBenchmarkTier(perf.bestScore, def, gender);
    const saiEval = evaluateSaiTestPerformance(cId, perf.bestScore, gender);
    perf.saiTier = saiEval.tier;
    perf.saiPoints = saiEval.points;
    perf.saiComposite = saiEval.compositeScore;
    perf.benchmarks = saiEval.benchmarks;
    perf.saiSportNotes = saiEval.saiSportNotes;
  }

  return performanceMap;
}

/**
 * Retrieves all sports definitions, enriched with their respective tests and
 * the athlete's completed performance metrics, attempt counts, and benchmark tiers.
 */
export async function getSportsWithTestsAndPerformance(userId = null, gender = 'male') {
  const { getSportsFromLocalDb } = require('./SportModel');
  const { sportsList, sportsImageMap, getTestsForSport } = require('../data/sportsData');
  const { calculateBenchmarkTier } = require('./TestDefinitionModel');

  const [sportsDb, allTestsDb, performanceMap] = await Promise.all([
    getSportsFromLocalDb(),
    getTestsFromLocalDb(),
    getUserTestPerformances(userId, gender)
  ]);

  const testMap = {};
  allTestsDb.forEach(t => { testMap[t.id] = t; });
  Object.keys(testDefinitionsData).forEach(k => {
    if (!testMap[k]) testMap[k] = testDefinitionsData[k];
  });

  // Base sports catalog
  const catalog = (sportsDb && sportsDb.length > 0) ? sportsDb : sportsList.map(s => ({
    id: s.id,
    sportId: s.id,
    sportName: s.name,
    image: s.image,
    icon: s.icon,
    testIds: []
  }));

  const results = [];

  for (const sport of catalog) {
    const sId = sport.sportId || sport.id;
    const sName = sport.sportName || sport.name;
    const sIcon = sport.icon || 'fitness-center';
    const sImage = sport.image || sportsImageMap[sId] || 'https://images.unsplash.com/photo-1461896836934-ffe607ba8211?auto=format&fit=crop&w=800&q=80';

    // Get test IDs for this sport
    let testIdList = Array.isArray(sport.testIds) && sport.testIds.length > 0
      ? sport.testIds
      : null;

    if (!testIdList) {
      const fallbackTests = getTestsForSport(sId);
      testIdList = fallbackTests.map(t => canonicalizeTestId(t.title));
    }

    // Resolve test definition and attach performance
    const tests = [];
    let completedCount = 0;
    let excellentCount = 0;
    let goodCount = 0;
    let averageCount = 0;

    for (const rawTId of testIdList) {
      const cId = canonicalizeTestId(rawTId);
      const testDef = testMap[cId] || testDefinitionsData[cId] || {
        id: cId,
        name: rawTId,
        category: 'Fitness',
        shortDescription: 'Physical fitness benchmark'
      };

      const perf = performanceMap[cId];
      const hasPerformed = Boolean(perf && perf.performed);

      if (hasPerformed) {
        completedCount++;
        if (perf.tier === 'Excellent') excellentCount++;
        else if (perf.tier === 'Good') goodCount++;
        else if (perf.tier === 'Average') averageCount++;
      }

      tests.push({
        id: testDef.id || cId,
        name: testDef.name || rawTId,
        category: testDef.category || 'Fitness',
        shortDescription: testDef.shortDescription || '',
        detectionMethod: testDef.detectionMethod || 'full_ai',
        implementationStatus: testDef.implementationStatus || 'full_ai',
        statusNote: testDef.statusNote || '',
        benchmarkUnit: testDef.benchmarkUnit || '',
        benchmarkDirection: testDef.benchmarkDirection || 'higher_is_better',
        benchmarkExcellent: gender === 'female' ? testDef.benchmarkExcellentFemale : testDef.benchmarkExcellentMale,
        benchmarkGood: gender === 'female' ? testDef.benchmarkGoodFemale : testDef.benchmarkGoodMale,
        benchmarkAverage: gender === 'female' ? testDef.benchmarkAverageFemale : testDef.benchmarkAverageMale,
        performance: hasPerformed ? perf : { performed: false }
      });
    }

    const totalTests = tests.length;
    const completionRate = totalTests > 0 ? Math.round((completedCount / totalTests) * 100) : 0;

    // Calculate a talent identification suitability score (0-100) strictly from user tests
    let suitabilityScore = 0;
    if (totalTests > 0 && completedCount > 0) {
      const completedRatio = completedCount / totalTests;
      const tierWeight = ((excellentCount * 100 + goodCount * 85 + averageCount * 70 + (completedCount - excellentCount - goodCount - averageCount) * 55) / completedCount);
      suitabilityScore = Math.min(Math.round(tierWeight * 0.7 + completedRatio * 30), 98);
    }

    results.push({
      sportId: sId,
      sportName: sName,
      icon: sIcon,
      image: sImage,
      totalTests,
      completedCount,
      completionRate,
      suitabilityScore,
      tests,
      hasSubEvents: Boolean(sport.hasSubEvents),
      subEvents: sport.subEvents
    });
  }

  return results;
}

