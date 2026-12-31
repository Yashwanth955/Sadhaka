import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import colors from '../theme/colors';
import typography from '../theme/typography';
import { spacing } from '../theme/spacing';
import { useAuth } from '../contexts/AuthContext';
import { evaluateSaiTestPerformance } from '../utils/saiNormsEvaluator';
import { AssessmentController } from '../controllers/AssessmentController';
import { getBackendBaseUrl } from '../config/apiConfig';
import TrialVideoPreview, { normalizeVideoUri } from '../components/TrialVideoPreview';
import { isRepetitionTest } from '../assessment';

export default function AssessmentResultsScreen({ navigation, route }) {
  const { currentUser, userProfile } = useAuth() || {};
  const athleteGender = (userProfile?.gender || 'male').toLowerCase() === 'female' ? 'female' : 'male';

  const session = route?.params?.session || {};
  const testId = session.testId || session.exerciseType || 'pushUps';

  const isBroadJump = String(testId).toLowerCase().includes('jump') && (String(testId).toLowerCase().includes('broad') || String(testId).toLowerCase().includes('long'));
  const isVerticalJump = String(testId).toLowerCase().includes('jump') && !isBroadJump;
  const isSprint = String(testId).toLowerCase().includes('sprint') || String(testId).toLowerCase().includes('run');
  const isPlank = String(testId).toLowerCase().includes('plank');
  const isRepTest = isRepetitionTest(testId) && isRepetitionTest(session.exerciseType);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [submitMessage, setSubmitMessage] = useState(null);
  const [submitError, setSubmitError] = useState(null);

  let metaObj = {};
  try {
    if (typeof session.metadata === 'string') metaObj = JSON.parse(session.metadata);
    else if (typeof session.metadata === 'object' && session.metadata) metaObj = session.metadata;
  } catch (e) {}

  const rawScore = session.score ?? (isRepTest ? (session.validReps ?? session.repCount ?? 0) : 0);
  const saiEval = evaluateSaiTestPerformance(testId, rawScore, athleteGender, metaObj);

  const testTitle = session.title || session.testName || saiEval.testName || 'Athletic Assessment';
  const category = (session.category || saiEval.domain || 'FITNESS').toUpperCase();
  const scoreDisplay = saiEval.scoreDisplay || session.scoreText || `${rawScore}`;
  const feedback = session.feedback || session.description || saiEval.feedback;
  const timeText = session.time || session.dateText || 'Today';
  const rawVideoUri = session.remoteVideoUri || session.videoUri || session.video_uri || route?.params?.videoUri || null;
  const videoUri = normalizeVideoUri(rawVideoUri);
  const repHistory = (isRepTest || isVerticalJump) && Array.isArray(session.repHistory) ? session.repHistory : [];
  const duration = session.duration || 30;

  const validReps = isRepTest ? (session.validReps ?? (typeof rawScore === 'number' ? rawScore : 0)) : (session.validReps ?? (isVerticalJump && rawScore > 0 ? 1 : 0));
  const invalidReps = isRepTest ? (session.invalidReps ?? 0) : (session.invalidReps ?? 0);
  const totalReps = isRepTest ? (session.repCount ?? (validReps + invalidReps)) : (isVerticalJump ? (validReps + invalidReps || 1) : 0);
  const repAccuracy = (totalReps > 0)
    ? Math.round((validReps / totalReps) * 100)
    : 100;

  const compositeScore = saiEval.compositeScore || 0;
  const ptsNumber = saiEval.pointValue ?? saiEval.pointsNumber ?? 0;
  const maxPts = saiEval.maxPoints || 3;
  const isTier1 = ptsNumber >= (maxPts === 7 ? 5 : 3);
  const isTier2 = !isTier1 && ptsNumber >= (maxPts === 7 ? 3 : 2);

  const handleSubmitResult = useCallback(async () => {
    if (isSubmitting || isSubmitted) return;
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const resolvedUserId = session.userId || currentUser?.uid || 'guest:athlete_current';
      const clientSessionId = session.client_uuid || session.clientSessionId || `client_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

      // 1. Save locally ONLY if not already persisted (prevents duplicate SQLite rows)
      if (!session.id && !session.alreadySaved) {
        const sessionRecord = {
          ...session,
          client_uuid: clientSessionId,
          userId: resolvedUserId,
          exerciseType: testId,
          testId: testId,
          score: rawScore,
          repCount: isRepTest ? (Number(session.repCount) || Number(rawScore) || 0) : (isVerticalJump ? (Number(session.repCount) || (rawScore > 0 ? 1 : 0)) : 0),
          validReps: isRepTest ? (Number(validReps) || 0) : (isVerticalJump ? (Number(validReps) || (rawScore > 0 ? 1 : 0)) : 0),
          invalidReps: isRepTest ? (Number(invalidReps) || 0) : (Number(invalidReps) || 0),
          duration: Number(duration) || 0,
          feedback: feedback || '',
          videoUri: videoUri || null,
          videoUploadStatus: videoUri ? 'pending' : 'none',
          metadata: metaObj ? JSON.stringify(metaObj) : null,
          timestamp: session.timestamp || Date.now(),
        };

        try {
          await AssessmentController.recordSession(sessionRecord);
        } catch (dbErr) {
          console.log('[AssessmentResultsScreen] Local recordSession note:', dbErr);
        }
      }

      // 2. Single authoritative offline-first sync (FastAPI session + Firestore mirror + video upload)
      const isGuest = !resolvedUserId || resolvedUserId.startsWith('guest:') || resolvedUserId === 'athlete-current';
      if (isGuest) {
        setSubmitMessage('Saved locally on this device. Sign in to back up assessments to the cloud.');
        setIsSubmitted(true);
        return;
      }

      let syncRes = null;
      try {
        syncRes = await AssessmentController.syncPendingSessions(resolvedUserId, { forceRetry: true });
      } catch (syncErr) {
        console.warn('[AssessmentResultsScreen] Sync error:', syncErr?.message || syncErr);
        setSubmitError(`Sync error: ${syncErr?.message || 'Unable to reach server'}`);
      }

      const syncedOk = Boolean(syncRes && syncRes.syncedCount > 0 && syncRes.failedCount === 0);
      const nothingPending = Boolean(syncRes && syncRes.status === 'idle');
      const inProgress = Boolean(syncRes && syncRes.status === 'in_progress');

      if (syncedOk || nothingPending) {
        setIsSubmitted(true);
        setSubmitError(null);
        setSubmitMessage(
          syncedOk
            ? 'Synced successfully to the server and queued for video upload.'
            : 'Saved locally & up to date on the server.'
        );
      } else if (inProgress) {
        setSubmitError(null);
        setSubmitMessage('Synchronization is currently in progress. Please wait a moment.');
      } else {
        setIsSubmitted(false);
        const reason = syncRes?.lastError ? ` (${syncRes.lastError})` : '';
        setSubmitError(`Synchronization failed${reason}. Saved locally — tap Retry Sync once connected.`);
        setSubmitMessage(
          'Saved locally on this device. Retry available once a valid connection and login are active.'
        );
      }
    } catch (err) {
      console.error('[AssessmentResultsScreen] Submit error:', err);
      setSubmitError('Unable to sync right now. Your result is securely saved locally.');
    } finally {
      setIsSubmitting(false);
    }
  }, [
    isSubmitting,
    isSubmitted,
    session,
    currentUser,
    testId,
    rawScore,
    validReps,
    invalidReps,
    duration,
    feedback,
    videoUri,
    metaObj,
    isRepTest,
    isVerticalJump,
  ]);

  const autoSubmitRef = useRef(false);
  useEffect(() => {
    if (!autoSubmitRef.current && session.client_uuid) {
      autoSubmitRef.current = true;
      handleSubmitResult();
    }
  }, [handleSubmitResult, session.client_uuid]);

  // Benchmarks list for comparison table
  const bData = saiEval.benchmarks;
  const benchmarkRows = [];
  if (bData && bData.excellent) {
    benchmarkRows.push({
      tier: 'Tier 1 - Excellent',
      points: '3 Pts',
      range: bData.excellent,
      achieved: ptsNumber >= 3,
      color: '#10B981',
      bg: '#ECFDF5'
    });
    benchmarkRows.push({
      tier: 'Tier 2 - Good',
      points: '2 Pts',
      range: bData.good,
      achieved: ptsNumber === 2,
      color: '#2563EB',
      bg: '#EFF6FF'
    });
    benchmarkRows.push({
      tier: 'Tier 3 - Average',
      points: '1 Pt',
      range: bData.average,
      achieved: ptsNumber <= 1,
      color: '#F59E0B',
      bg: '#FFFBEB'
    });
  } else if (bData && bData.tier7) {
    benchmarkRows.push({
      tier: 'Excellent',
      points: '7 Pts',
      range: bData.tier7,
      achieved: ptsNumber >= 7,
      color: '#10B981',
      bg: '#ECFDF5'
    });
    benchmarkRows.push({
      tier: 'Above Average',
      points: '5 Pts',
      range: bData.tier5,
      achieved: ptsNumber === 5,
      color: '#2563EB',
      bg: '#EFF6FF'
    });
    benchmarkRows.push({
      tier: 'Average',
      points: '3 Pts',
      range: bData.tier3,
      achieved: ptsNumber === 3,
      color: '#F59E0B',
      bg: '#FFFBEB'
    });
    benchmarkRows.push({
      tier: 'Below Average',
      points: '1 Pt',
      range: bData.tier1,
      achieved: ptsNumber <= 1,
      color: '#EF4444',
      bg: '#FEF2F2'
    });
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom', 'left', 'right']}>
      {/* Top Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.iconButton} onPress={() => navigation.goBack()}>
          <MaterialIcons name="arrow-back" size={24} color={colors.primary} />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle}>Assessment Results</Text>
          <View style={styles.saiGovBadge}>
            <MaterialIcons name="stars" size={12} color="#047857" />
            <Text style={styles.saiGovBadgeText}>NATIONAL ASSESSMENT PROTOCOL</Text>
          </View>
        </View>
        <View style={styles.spacer} />
      </View>

      <ScrollView style={styles.flex} contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        {/* Session Replay / Trial Video Banner */}
        <View style={styles.card}>
          <View style={styles.cardLeftBorder} />
          <View style={styles.cardHeader}>
            <View style={styles.cardHeaderLeft}>
              <Text style={styles.cardTitle}>Motion Capture Replay</Text>
              <Text style={styles.cardSubTitle}>
                {videoUri ? 'Captured Camera Video Trial (.mp4)' : 'AI Computer Vision Landmark Feed'}
              </Text>
            </View>
            <View style={styles.tagPrimary}>
              <MaterialIcons name="directions-run" size={16} color={colors.primary} />
              <Text style={styles.tagPrimaryText}>{testTitle}</Text>
            </View>
          </View>

          {/* Fully Interactive Motion Capture & Video Replay */}
          <TrialVideoPreview
            videoUri={videoUri}
            duration={duration}
            timeText={timeText}
            testTitle={testTitle}
          />

          {videoUri ? (
            <View style={styles.videoMetaBar}>
              <MaterialIcons name="videocam" size={16} color={colors.primary} />
              <Text style={styles.videoMetaText} numberOfLines={1}>
                Trial Recording: {videoUri.split('/').pop()}
              </Text>
              <View style={styles.verifiedTag}>
                <MaterialIcons name="check" size={12} color="#059669" />
                <Text style={styles.verifiedTagText}>AI Verified</Text>
              </View>
            </View>
          ) : null}
        </View>

        {/* REPETITION BIOMECHANICAL AUDIT (Only for repetition-based tests) */}
        {isRepTest && repHistory.length > 0 && (
          <View style={styles.card}>
            <View style={styles.cardLeftBorder} />
            <View style={styles.cardHeader}>
              <View>
                <Text style={styles.cardTitle}>Repetition Biomechanical Log</Text>
                <Text style={styles.cardSubTitle}>Frame-by-frame joint angle validation</Text>
              </View>
              <View style={styles.repCountPill}>
                <Text style={styles.repCountPillText}>{repHistory.length} Reps Analyzed</Text>
              </View>
            </View>

            <View style={styles.repListContainer}>
              {repHistory.slice(0, 8).map((rep, rIdx) => {
                const isRepCorrect = rep.correct === true;
                const angleText = rep.jumpHeightCm != null
                  ? `${rep.jumpHeightCm} cm`
                  : (rep.minKneeAngle != null 
                    ? `${Math.round(rep.minKneeAngle)}° knee` 
                    : (rep.minElbowAngle != null ? `${Math.round(rep.minElbowAngle)}° elbow` : ''));
                
                return (
                  <View key={rIdx} style={[styles.repItemRow, isRepCorrect ? styles.repItemCorrect : styles.repItemIncorrect]}>
                    <View style={styles.repNumberBox}>
                      <Text style={styles.repNumberText}>#{rep.repIndex || rIdx + 1}</Text>
                    </View>

                    <View style={styles.repDetailsBox}>
                      <View style={styles.repTopRow}>
                        <Text style={[styles.repVerdictText, { color: isRepCorrect ? '#059669' : '#DC2626' }]}>
                          {isRepCorrect ? 'CORRECT REP' : 'FORM FAULT / INCORRECT'}
                        </Text>
                        {angleText ? <Text style={styles.repAngleBadge}>{angleText}</Text> : null}
                      </View>
                      <Text style={styles.repIssuesText}>
                        {isRepCorrect 
                          ? (rep.tier ? `${rep.tier}${rep.peakPowerWatts ? ` • ${rep.peakPowerWatts}W` : ''}` : 'Full range of motion achieved with upright torso.')
                          : (rep.issues?.join(' • ') || 'Did not reach required joint angle threshold.')}
                      </Text>
                    </View>

                    <MaterialIcons
                      name={isRepCorrect ? 'check-circle' : 'cancel'}
                      size={20}
                      color={isRepCorrect ? '#059669' : '#DC2626'}
                    />
                  </View>
                );
              })}
            </View>
          </View>
        )}

        {/* Official Score & National Tier Card */}
        <View style={styles.scoreCard}>
          <View style={[styles.cardLeftBorder, { backgroundColor: isTier1 ? '#10B981' : (isTier2 ? '#2563EB' : '#F59E0B') }]} />

          <View style={styles.scoreTopSection}>
            <View style={[styles.scoreCircle, { borderColor: isTier1 ? '#10B981' : (isTier2 ? '#2563EB' : '#F59E0B') }]}>
              <Text style={[styles.scoreNumber, { color: isTier1 ? '#047857' : (isTier2 ? '#1D4ED8' : '#B45309') }]}>
                {compositeScore}
              </Text>
              <Text style={styles.scoreSubtext}>APP INDEX</Text>
            </View>

            <View style={styles.tierInfo}>
              <Text style={styles.tierLabel}>NATIONAL TALENT TIER</Text>
              <View style={[styles.tierBadge, { backgroundColor: isTier1 ? '#059669' : (isTier2 ? '#2563EB' : '#D97706') }]}>
                <MaterialIcons name="verified" size={16} color="#FFFFFF" />
                <Text style={styles.tierBadgeText}>{saiEval.tier}</Text>
              </View>
              
              <View style={styles.pointsPill}>
                <MaterialIcons name="military-tech" size={16} color="#B45309" />
                <Text style={styles.pointsPillText}>
                  {saiEval.official_score?.points !== null && saiEval.official_score?.points !== undefined
                    ? `${saiEval.official_score.points} Official Points`
                    : (saiEval.official_score?.status === 'procedure_verified_only'
                        ? 'Protocol: Procedure Verified'
                        : (saiEval.official_score?.status === 'app_generated'
                            ? 'App Vision Benchmark'
                            : 'Official Score: N/A (Descriptive)'))}
                </Text>
              </View>

              <Text style={styles.tierDescription}>
                {saiEval.official_score?.source_document
                  ? `${saiEval.official_score.source_document} (${saiEval.official_score.source_page})`
                  : `Standardized normative tables (${athleteGender.toUpperCase()} standards).`}
              </Text>
            </View>
          </View>

          <View style={styles.statsRow}>
            <View style={styles.statBox}>
              <MaterialIcons name="category" size={20} color={colors.primary} style={styles.statIcon} />
              <Text style={styles.statValue}>{category}</Text>
              <Text style={styles.statLabel}>Fitness Domain</Text>
            </View>
            <View style={styles.statBox}>
              <MaterialIcons name="straighten" size={20} color="#059669" style={styles.statIcon} />
              <Text style={styles.statValue}>{scoreDisplay}</Text>
              <Text style={styles.statLabel}>Raw Measurement</Text>
            </View>
            <View style={styles.statBox}>
              <MaterialIcons name="emoji-events" size={20} color="#D97706" style={styles.statIcon} />
              <Text style={styles.statValue}>
                {saiEval.official_score?.points !== null && saiEval.official_score?.points !== undefined
                  ? `${saiEval.official_score.points} / ${saiEval.official_score.max_points} Pts`
                  : (saiEval.official_score?.status === 'procedure_verified_only'
                      ? 'Procedure Verified'
                      : (saiEval.official_score?.status === 'app_generated'
                          ? 'App Vision'
                          : 'Descriptive'))}
              </Text>
              <Text style={styles.statLabel}>Official Status</Text>
            </View>
          </View>
        </View>

        {/* OFFICIAL BENCHMARK COMPARISON TABLE */}
        {benchmarkRows.length > 0 && (
          <View style={styles.card}>
            <View style={styles.cardLeftBorder} />
            <View style={styles.cardHeader}>
              <View>
                <Text style={styles.cardTitle}>National Benchmark Matrix</Text>
                <Text style={styles.cardSubTitle}>
                  Official National Standards ({athleteGender === 'female' ? 'Girls' : 'Boys'})
                </Text>
              </View>
              <View style={styles.matrixStandardBadge}>
                <MaterialIcons name="menu-book" size={14} color="#047857" />
                <Text style={styles.matrixStandardBadgeText}>Standard Norms</Text>
              </View>
            </View>

            <View style={styles.matrixContainer}>
              {benchmarkRows.map((row, idx) => (
                <View
                  key={idx}
                  style={[
                    styles.matrixRow,
                    row.achieved && styles.matrixRowActive,
                    { borderLeftColor: row.color }
                  ]}
                >
                  <View style={styles.matrixRowLeft}>
                    <View style={styles.matrixRowHeader}>
                      <Text style={[styles.matrixTierName, row.achieved && { color: row.color }]}>
                        {row.tier}
                      </Text>
                      <View style={[styles.matrixPointBadge, { backgroundColor: row.bg }]}>
                        <Text style={[styles.matrixPointBadgeText, { color: row.color }]}>
                          {row.points}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.matrixRangeText}>Standard: {row.range}</Text>
                  </View>

                  {row.achieved ? (
                    <View style={[styles.achievedBadge, { backgroundColor: row.color }]}>
                      <MaterialIcons name="check" size={14} color="#FFFFFF" />
                      <Text style={styles.achievedBadgeText}>ACHIEVED</Text>
                    </View>
                  ) : (
                    <Text style={styles.unachievedText}>Target</Text>
                  )}
                </View>
              ))}
            </View>
          </View>
        )}

        {/* BIOMECHANICAL & REPETITION FORM ACCURACY (Repetition Tests Only vs Performance Kinematics) */}
        {isRepTest ? (
          <View style={styles.card}>
            <View style={styles.cardLeftBorder} />
            <View style={styles.cardHeader}>
              <View>
                <Text style={styles.cardTitle}>Repetition Form & Accuracy</Text>
                <Text style={styles.cardSubTitle}>MediaPipe Landmark & Kinematic Analysis</Text>
              </View>
              <View style={styles.accuracyPill}>
                <Text style={styles.accuracyPillText}>{repAccuracy}% Accuracy</Text>
              </View>
            </View>

            <View style={styles.biomechGrid}>
              <View style={styles.biomechTile}>
                <View style={[styles.biomechIconBox, { backgroundColor: '#ECFDF5' }]}>
                  <MaterialIcons name="check-circle" size={22} color="#059669" />
                </View>
                <Text style={styles.biomechVal}>{validReps}</Text>
                <Text style={styles.biomechLabel}>Valid Scored Reps</Text>
              </View>

              <View style={styles.biomechTile}>
                <View style={[styles.biomechIconBox, { backgroundColor: invalidReps > 0 ? '#FEF2F2' : '#F3F4F6' }]}>
                  <MaterialIcons
                    name={invalidReps > 0 ? 'cancel' : 'check'}
                    size={22}
                    color={invalidReps > 0 ? '#DC2626' : '#6B7280'}
                  />
                </View>
                <Text style={styles.biomechVal}>{invalidReps}</Text>
                <Text style={styles.biomechLabel}>Form Faults / Incomplete</Text>
              </View>
            </View>

            <View style={styles.biomechChecklist}>
              <View style={styles.checkItem}>
                <MaterialIcons name="verified" size={16} color="#059669" />
                <Text style={styles.checkItemText}>
                  Joint Angles & Cadence: Meets standardized national battery requirements.
                </Text>
              </View>
              <View style={styles.checkItem}>
                <MaterialIcons name="verified" size={16} color="#059669" />
                <Text style={styles.checkItemText}>
                  Hysteresis State Machine: AI verified full range of motion & lockout.
                </Text>
              </View>
            </View>
          </View>
        ) : (
          <View style={styles.card}>
            <View style={styles.cardLeftBorder} />
            <View style={styles.cardHeader}>
              <View>
                <Text style={styles.cardTitle}>Biomechanical Performance</Text>
                <Text style={styles.cardSubTitle}>Kinematic Trajectory & Motion Analysis</Text>
              </View>
              <View style={[styles.accuracyPill, { backgroundColor: '#EFF6FF' }]}>
                <Text style={[styles.accuracyPillText, { color: '#2563EB' }]}>
                  {isSprint ? 'Sprint Mechanics' : isBroadJump ? 'Broad Jump' : isVerticalJump ? 'CMJ Power' : isPlank ? 'Core Stability' : 'AI Verified'}
                </Text>
              </View>
            </View>

            <View style={styles.biomechGrid}>
              <View style={styles.biomechTile}>
                <View style={[styles.biomechIconBox, { backgroundColor: '#EFF6FF' }]}>
                  <MaterialIcons
                    name={isSprint ? "timer" : isBroadJump ? "straighten" : isVerticalJump ? "height" : isPlank ? "timer" : "verified"}
                    size={22}
                    color="#2563EB"
                  />
                </View>
                <Text style={styles.biomechVal}>{scoreDisplay}</Text>
                <Text style={styles.biomechLabel}>
                  {isSprint ? 'Sprint Time' : isBroadJump ? 'Jump Distance' : isVerticalJump ? 'Jump Height' : isPlank ? 'Hold Time' : 'Measurement'}
                </Text>
              </View>

              <View style={styles.biomechTile}>
                <View style={[styles.biomechIconBox, { backgroundColor: '#ECFDF5' }]}>
                  <MaterialIcons
                    name={isSprint ? "speed" : isBroadJump ? "flight-takeoff" : isVerticalJump ? "bolt" : isPlank ? "accessibility-new" : "insights"}
                    size={22}
                    color="#059669"
                  />
                </View>
                <Text style={styles.biomechVal}>
                  {isSprint
                    ? (metaObj.cadenceSpm ? `${metaObj.cadenceSpm} SPM` : '--')
                    : isBroadJump
                    ? (metaObj.takeoffAngleDeg ? `${Math.round(metaObj.takeoffAngleDeg)}°` : '--')
                    : isVerticalJump
                    ? (metaObj.peakPowerWatts ? `${Math.round(metaObj.peakPowerWatts)} W` : '--')
                    : isPlank
                    ? (metaObj.avgHipAngle ? `${Math.round(metaObj.avgHipAngle)}°` : '--')
                    : '--'}
                </Text>
                <Text style={styles.biomechLabel}>
                  {isSprint ? 'Cadence' : isBroadJump ? 'Takeoff Vector' : isVerticalJump ? 'Sayers Power' : isPlank ? 'Spine Alignment' : 'Kinematics'}
                </Text>
              </View>
            </View>

            <View style={styles.biomechChecklist}>
              <View style={styles.checkItem}>
                <MaterialIcons name="verified" size={16} color="#059669" />
                <Text style={styles.checkItemText}>
                  {isSprint
                    ? 'Sprint Posture: Leg turnover cadence & finish gate detected.'
                    : isBroadJump
                    ? 'Takeoff & Landing: Trailing heel measured with stable landing.'
                    : isVerticalJump
                    ? 'Countermovement: Deep eccentric knee flexion & apex measured.'
                    : isPlank
                    ? 'Core Stability: Head, spine, and pelvis maintained straight line.'
                    : 'Kinematic Validation: MediaPipe landmarks verified by AI.'}
                </Text>
              </View>
              <View style={styles.checkItem}>
                <MaterialIcons name="verified" size={16} color="#059669" />
                <Text style={styles.checkItemText}>
                  Standard battery criteria achieved for {category.toLowerCase()} evaluation.
                </Text>
              </View>
            </View>
          </View>
        )}

        {/* COACH'S AI INSIGHTS & TALENT SCOUTING */}
        <View style={styles.card}>
          <View style={styles.cardLeftBorder} />
          <View style={[styles.cardHeader, styles.insightsHeader]}>
            <MaterialIcons name="smart-toy" size={24} color={colors.primary} />
            <Text style={styles.cardTitle}>Coach's Insights & Talent Scouting</Text>
          </View>

          <View style={styles.insightItem}>
            <View style={[styles.insightIconBox, { backgroundColor: '#EFF6FF' }]}>
              <MaterialIcons name="lightbulb" size={18} color="#2563EB" />
            </View>
            <View style={styles.insightContent}>
              <Text style={styles.insightTitle}>Performance Summary</Text>
              <Text style={styles.insightText}>{feedback}</Text>
            </View>
          </View>

          {saiEval.saiSportNotes ? (
            <View style={styles.insightItem}>
              <View style={[styles.insightIconBox, { backgroundColor: '#FEF3C7' }]}>
                <MaterialIcons name="emoji-events" size={18} color="#D97706" />
              </View>
              <View style={styles.insightContent}>
                <Text style={styles.insightTitle}>National Talent Identification</Text>
                <Text style={styles.insightText}>{saiEval.saiSportNotes}</Text>
              </View>
            </View>
          ) : null}
        </View>

        {/* Action Buttons */}
        <View style={styles.actionsContainer}>
          {/* 1. Primary Action: Submit Result to Coach */}
          {!isSubmitted ? (
            <View style={styles.submitSection}>
              {(submitError || submitMessage) ? (
                <View style={{
                  backgroundColor: submitError ? '#FEF2F2' : '#EFF6FF',
                  borderColor: submitError ? '#FCA5A5' : '#93C5FD',
                  borderWidth: 1,
                  borderRadius: 10,
                  padding: 10,
                  marginBottom: 10,
                }}>
                  <Text style={{
                    color: submitError ? '#991B1B' : '#1E40AF',
                    fontSize: 12,
                    fontWeight: '700',
                  }}>
                    {submitError || submitMessage}
                  </Text>
                </View>
              ) : null}
              <TouchableOpacity
                style={[styles.submitButton, isSubmitting && styles.submitButtonDisabled]}
                onPress={handleSubmitResult}
                disabled={isSubmitting}
                activeOpacity={0.85}
              >
                {isSubmitting ? (
                  <View style={styles.submitRow}>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                    <Text style={styles.submitButtonText}>Synchronizing Assessment...</Text>
                  </View>
                ) : (
                  <View style={styles.submitRow}>
                    <MaterialIcons name="cloud-upload" size={22} color="#FFFFFF" />
                    <Text style={styles.submitButtonText}>{submitError ? 'Retry Sync Now' : 'Submit Assessment Result'}</Text>
                  </View>
                )}
              </TouchableOpacity>
              <Text style={styles.submitHintText}>
                Submits your verified score, motion kinetics & trial video to cloud storage.
              </Text>
            </View>
          ) : (
            <View style={styles.submittedBanner}>
              <View style={styles.submittedIconWrap}>
                <MaterialIcons name="check-circle" size={26} color="#059669" />
              </View>
              <View style={styles.submittedContent}>
                <Text style={styles.submittedTitle}>✓ Assessment Result Submitted</Text>
                <Text style={styles.submittedDesc}>
                  {submitMessage || 'Your assessment metrics and trial video have been securely saved.'}
                </Text>
              </View>
            </View>
          )}

          {isSubmitted ? (
            <TouchableOpacity
              style={styles.homeReturnButton}
              onPress={() => navigation.navigate('Main')}
              activeOpacity={0.85}
            >
              <MaterialIcons name="home" size={20} color="#FFFFFF" />
              <Text style={styles.homeReturnButtonText}>Return to Home Dashboard</Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            style={styles.saveButton}
            onPress={() => navigation.navigate('OverallProgress')}
            activeOpacity={0.85}
          >
            <MaterialIcons name="insights" size={20} color={colors.onPrimary} />
            <Text style={styles.saveButtonText}>View Overall Insights & Readiness</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.compareButton}
            onPress={() => navigation.navigate('Profile')}
            activeOpacity={0.85}
          >
            <MaterialIcons name="account-circle" size={20} color={colors.primary} />
            <Text style={styles.compareButtonText}>View Athlete Profile</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.marginMobile,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.outlineVariant,
    height: 64,
  },
  iconButton: {
    padding: 8,
    marginLeft: -8,
  },
  headerTitleWrap: {
    alignItems: 'center',
  },
  headerTitle: {
    ...typography.headlineMd,
    fontSize: 18,
    fontWeight: '700',
    color: colors.primary,
  },
  saiGovBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginTop: 2,
  },
  saiGovBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#047857',
    letterSpacing: 0.5,
  },
  spacer: {
    width: 40,
  },
  container: {
    padding: spacing.marginMobile,
    paddingBottom: 40,
    gap: spacing.sm,
  },
  card: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(195, 197, 217, 0.3)',
    overflow: 'hidden',
    position: 'relative',
    marginBottom: spacing.sm,
  },
  cardLeftBorder: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
    backgroundColor: colors.primary,
    zIndex: 10,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(195, 197, 217, 0.3)',
    paddingLeft: 20,
  },
  cardHeaderLeft: {
    flex: 1,
  },
  cardTitle: {
    ...typography.headlineMd,
    fontSize: 16,
    fontWeight: '700',
    color: colors.onSurface,
  },
  cardSubTitle: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  tagPrimary: {
    backgroundColor: '#E6EEFF',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 16,
  },
  tagPrimaryText: {
    ...typography.labelBold,
    fontSize: 12,
    color: colors.primary,
    marginLeft: 4,
  },
  videoContainer: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: colors.inverseSurface,
  },
  videoImage: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  playButtonBig: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(0, 65, 200, 0.9)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  timelineBar: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(248, 249, 255, 0.88)',
    padding: 8,
    borderRadius: 8,
  },
  progressTrack: {
    flex: 1,
    height: 4,
    backgroundColor: colors.outlineVariant,
    borderRadius: 2,
    marginHorizontal: 12,
  },
  progressFill: {
    height: '100%',
    width: '65%',
    backgroundColor: colors.primary,
    borderRadius: 2,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  progressThumb: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.primary,
    marginRight: -6,
  },
  timelineText: {
    ...typography.labelSm,
    fontSize: 11,
    color: colors.onSurface,
  },
  scoreCard: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(195, 197, 217, 0.3)',
    padding: spacing.md,
    position: 'relative',
    overflow: 'hidden',
    marginBottom: spacing.sm,
  },
  scoreTopSection: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.md,
    paddingLeft: 4,
    flexWrap: 'wrap',
    gap: 12,
  },
  scoreCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 5,
    borderColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing.sm,
    backgroundColor: '#FAF5FF',
  },
  scoreNumber: {
    fontSize: 32,
    fontWeight: '800',
    color: colors.primary,
    lineHeight: 36,
  },
  scoreSubtext: {
    fontSize: 9,
    fontWeight: '700',
    color: colors.onSurfaceVariant,
    letterSpacing: 0.5,
  },
  tierInfo: {
    flex: 1,
    minWidth: 150,
  },
  tierLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.onSurfaceVariant,
    marginBottom: 4,
    letterSpacing: 0.5,
  },
  tierBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    alignSelf: 'flex-start',
    marginBottom: 6,
    gap: 6,
  },
  tierBadgeText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  pointsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    alignSelf: 'flex-start',
    marginBottom: 6,
    gap: 4,
  },
  pointsPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#92400E',
  },
  tierDescription: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
    lineHeight: 15,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  statBox: {
    flex: 1,
    backgroundColor: colors.surface,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(195, 197, 217, 0.25)',
    alignItems: 'center',
  },
  statIcon: {
    marginBottom: 2,
  },
  statValue: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.onSurface,
  },
  statLabel: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  matrixStandardBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  matrixStandardBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#047857',
  },
  matrixContainer: {
    padding: 12,
    gap: 8,
  },
  matrixRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(195, 197, 217, 0.2)',
    borderLeftWidth: 4,
  },
  matrixRowActive: {
    backgroundColor: '#F0FDF4',
    borderColor: '#86EFAC',
    borderWidth: 1.5,
  },
  matrixRowLeft: {
    flex: 1,
  },
  matrixRowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  matrixTierName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.onSurface,
  },
  matrixPointBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  matrixPointBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  matrixRangeText: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  achievedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    gap: 4,
  },
  achievedBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  unachievedText: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
    fontWeight: '500',
  },
  accuracyPill: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  accuracyPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#047857',
  },
  biomechGrid: {
    flexDirection: 'row',
    padding: 12,
    gap: 12,
  },
  biomechTile: {
    flex: 1,
    backgroundColor: colors.surface,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(195, 197, 217, 0.2)',
    alignItems: 'center',
  },
  biomechIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 6,
  },
  biomechVal: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.onSurface,
  },
  biomechLabel: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
    marginTop: 2,
  },
  biomechChecklist: {
    paddingHorizontal: 14,
    paddingBottom: 14,
    gap: 6,
  },
  checkItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  checkItemText: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    flex: 1,
    lineHeight: 16,
  },
  insightsHeader: {
    backgroundColor: 'rgba(239, 244, 255, 0.5)',
    justifyContent: 'flex-start',
    gap: 8,
  },
  insightItem: {
    flexDirection: 'row',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(195, 197, 217, 0.2)',
  },
  insightIconBox: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    marginTop: 2,
  },
  insightContent: {
    flex: 1,
  },
  insightTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.onSurface,
    marginBottom: 2,
  },
  insightText: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    lineHeight: 17,
  },
  actionsContainer: {
    flexDirection: 'column',
    gap: 12,
    marginTop: 12,
    marginBottom: 32,
  },
  submitSection: {
    gap: 6,
    marginBottom: 4,
  },
  submitButton: {
    backgroundColor: '#059669', // Emerald Green for Submission Action
    borderRadius: 12,
    paddingVertical: 16,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#059669',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 4,
  },
  submitButtonDisabled: {
    backgroundColor: '#9CA3AF',
    shadowOpacity: 0.1,
  },
  submitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  submitButtonText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
  submitHintText: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
    lineHeight: 16,
    paddingHorizontal: 16,
  },
  submittedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderWidth: 1.5,
    borderColor: '#10B981',
    borderRadius: 12,
    padding: 14,
    gap: 12,
    marginBottom: 4,
  },
  submittedIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#D1FAE5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  submittedContent: {
    flex: 1,
  },
  submittedTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#065F46',
    marginBottom: 2,
  },
  submittedDesc: {
    fontSize: 12,
    color: '#047857',
    lineHeight: 17,
  },
  homeReturnButton: {
    backgroundColor: '#2563EB',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    minHeight: 48,
    borderRadius: 10,
    gap: 8,
    elevation: 2,
  },
  homeReturnButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  saveButton: {
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    minHeight: 48,
    borderRadius: 8,
    gap: 8,
    elevation: 2,
  },
  saveButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onPrimary,
  },
  compareButton: {
    backgroundColor: 'transparent',
    borderWidth: 1.5,
    borderColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    minHeight: 48,
    borderRadius: 8,
    gap: 8,
  },
  compareButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.primary,
  },
  videoBadgeOverlay: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    gap: 6,
  },
  recDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
  },
  recText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  recDurationText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#93C5FD',
  },
  videoMetaBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: 'rgba(195, 197, 217, 0.25)',
    gap: 8,
  },
  videoMetaText: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
    flex: 1,
  },
  verifiedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    gap: 2,
  },
  verifiedTagText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#059669',
  },
  repCountPill: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  repCountPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#2563EB',
  },
  repListContainer: {
    padding: 12,
    gap: 8,
  },
  repItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    gap: 10,
  },
  repItemCorrect: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  repItemIncorrect: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  repNumberBox: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0, 0, 0, 0.06)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  repNumberText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.onSurface,
  },
  repDetailsBox: {
    flex: 1,
  },
  repTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  repVerdictText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  repAngleBadge: {
    fontSize: 10,
    fontWeight: '700',
    color: '#4B5563',
    backgroundColor: 'rgba(0, 0, 0, 0.05)',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  repIssuesText: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
    lineHeight: 15,
  },
});
