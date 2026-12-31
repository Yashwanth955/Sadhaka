import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Share,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import colors from '../theme/colors';
import typography from '../theme/typography';
import { spacing } from '../theme/spacing';
import BottomNavBar from '../components/BottomNavBar';
import { useAuth } from '../contexts/AuthContext';
import { getSessionHistory, getTestsFromLocalDb, MOCK_USER_ID } from '../models';
import { evaluateSaiTestPerformance } from '../utils/saiNormsEvaluator';
import { isRepetitionTest } from '../assessment';

function getCategoryColor(category = '') {
  const cat = String(category || '').toUpperCase();
  if (cat.includes('SPEED') || cat.includes('SPRINT') || cat.includes('AGILITY')) return '#06B6D4'; // Cyan
  if (cat.includes('STRENGTH') || cat.includes('UPPER') || cat.includes('CORE')) return '#2563EB'; // Royal Blue
  if (cat.includes('POWER') || cat.includes('JUMP')) return '#F59E0B'; // Amber
  if (cat.includes('ENDURANCE') || cat.includes('AEROBIC') || cat.includes('RUN')) return '#10B981'; // Emerald
  if (cat.includes('FLEX') || cat.includes('BALANCE')) return '#8B5CF6'; // Violet
  return '#2563EB';
}

export default function AssessmentHistoryScreen({ navigation }) {
  const { currentUser, userProfile } = useAuth() || {};
  const athleteGender = (userProfile?.gender || 'male').toLowerCase() === 'female' ? 'female' : 'male';
  const [allSessions, setAllSessions] = useState([]);
  const [loading, setLoading] = useState(true);

  // Generate dynamic 14-day calendar window (today and preceding 13 days)
  const scrubberDates = React.useMemo(() => {
    const now = new Date();
    const dayNames = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
    const list = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      list.push({
        id: d.toISOString().split('T')[0],
        day: dayNames[d.getDay()],
        date: String(d.getDate()).padStart(2, '0'),
        isToday: i === 0,
      });
    }
    return list;
  }, []);

  const [selectedDateId, setSelectedDateId] = useState(scrubberDates[scrubberDates.length - 1]?.id);

  useEffect(() => {
    async function loadHistory() {
      try {
        const isMock = currentUser?.uid === MOCK_USER_ID;
        const uid = currentUser?.uid;
        let history = [];
        if (isMock) {
          history = await getSessionHistory(MOCK_USER_ID);
        } else if (uid) {
          history = await getSessionHistory(uid);
        }
        const tests = await getTestsFromLocalDb();
        const testMap = {};
        tests.forEach((t) => {
          testMap[t.id] = t;
        });

        const formatted = (history || []).map((s, idx) => {
          const def = testMap[s.exerciseType] || {};
          const unit = def.benchmarkUnit || '';
          const date = new Date(s.createdAt);
          const dateId = date.toISOString().split('T')[0];
          const timeText = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

          let metaObj = {};
          try {
            if (typeof s.metadata === 'string') metaObj = JSON.parse(s.metadata);
            else if (typeof s.metadata === 'object' && s.metadata) metaObj = s.metadata;
            else if (typeof s.client_metadata === 'string') metaObj = JSON.parse(s.client_metadata);
            else if (typeof s.client_metadata === 'object' && s.client_metadata) metaObj = s.client_metadata;
          } catch (e) {}

          const saiEval = evaluateSaiTestPerformance(
            s.exerciseType,
            s.score,
            athleteGender,
            metaObj
          );

          let repHistory = [];
          try {
            if (typeof s.telemetry_history === 'string') repHistory = JSON.parse(s.telemetry_history);
            else if (Array.isArray(s.telemetry_history)) repHistory = s.telemetry_history;
            else if (typeof s.repHistory === 'string') repHistory = JSON.parse(s.repHistory);
            else if (Array.isArray(s.repHistory)) repHistory = s.repHistory;
          } catch (e) {}

          const resolvedVideoUri = s.videoUri || s.video_uri || null;
          const resolvedRemoteVideoUri = s.remoteVideoUri || null;

          const isRep = isRepetitionTest(s.exerciseType) || isRepetitionTest(def.id);
          return {
            ...s,
            id: s.id ? String(s.id) : String(idx),
            dateId,
            exerciseType: s.exerciseType,
            testId: s.exerciseType,
            category: (def.category || saiEval.domain || 'FITNESS').toUpperCase(),
            time: timeText || 'Today',
            title: def.name || saiEval.testName || s.exerciseType,
            description: s.feedback || saiEval.feedback || def.shortDescription || 'Completed assessment trial with posture validation.',
            score: saiEval.scoreDisplay || `${s.score}${unit ? ' ' + unit : ''}`.trim(),
            rawScore: s.score,
            validReps: isRep ? (s.valid_reps !== undefined ? s.valid_reps : s.validReps) : 0,
            invalidReps: isRep ? (s.invalid_reps !== undefined ? s.invalid_reps : s.invalidReps) : 0,
            duration: Number(s.duration) || 30,
            videoUri: resolvedVideoUri,
            remoteVideoUri: resolvedRemoteVideoUri,
            videoUploadStatus: s.videoUploadStatus || 'none',
            metadata: metaObj,
            repHistory: isRep ? repHistory : [],
            trend: (saiEval.pointValue ?? saiEval.pointsNumber ?? 0) >= 3 ? 'up' : 'flat',
            trendText: saiEval.tier ? saiEval.shortTier : 'Verified Valid',
            trendColor: (saiEval.pointValue ?? saiEval.pointsNumber ?? 0) >= 3 ? '#10B981' : '#2563EB',
            pointsBadge: saiEval.points,
          };
        });
        setAllSessions(formatted);
      } catch (err) {
        console.warn('Error loading history:', err);
      } finally {
        setLoading(false);
      }
    }
    loadHistory();

    const unsubscribe = navigation?.addListener ? navigation.addListener('focus', loadHistory) : null;
    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [currentUser?.uid, athleteGender, navigation]);

  // Map of date string -> number of recorded assessment sessions
  const activityMap = React.useMemo(() => {
    const map = {};
    (allSessions || []).forEach((s) => {
      if (s.dateId) {
        map[s.dateId] = (map[s.dateId] || 0) + 1;
      }
    });
    return map;
  }, [allSessions]);

  const filteredSessions = allSessions.filter((s) => s.dateId === selectedDateId);
  const selectedDateItem =
    scrubberDates.find((d) => d.id === selectedDateId) || scrubberDates[scrubberDates.length - 1];
  const isToday = selectedDateItem?.isToday;

  const totalDailyPoints = React.useMemo(() => {
    return filteredSessions.reduce((acc, s) => {
      const num = parseInt(s.pointsBadge, 10);
      return acc + (isNaN(num) ? 0 : num);
    }, 0);
  }, [filteredSessions]);

  const intensityData = React.useMemo(() => {
    const count = filteredSessions.length;
    if (count >= 3) {
      return { label: 'PEAK', color: '#EF4444', bg: '#FEF2F2', icon: 'local-fire-department' };
    }
    if (count >= 2) {
      return { label: 'HIGH', color: '#F59E0B', bg: '#FFFBEB', icon: 'bolt' };
    }
    if (count === 1) {
      return { label: 'MODERATE', color: '#2563EB', bg: '#EFF6FF', icon: 'trending-up' };
    }
    return { label: 'REST', color: '#64748B', bg: '#F1F5F9', icon: 'nightlight-round' };
  }, [filteredSessions.length]);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      {/* Premium Top Bar */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity style={styles.iconButton} onPress={() => navigation.goBack()}>
            <MaterialIcons name="arrow-back" size={24} color={colors.primary} />
          </TouchableOpacity>
          <View>
            <Text style={styles.headerTitle}>Training Calendar</Text>
            <Text style={styles.headerSubtitle}>Daily Assessment & Trial Logs</Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.todayPillHeader}
          onPress={() => setSelectedDateId(scrubberDates[scrubberDates.length - 1]?.id)}
          activeOpacity={0.8}
        >
          <MaterialIcons name="calendar-today" size={14} color={colors.primary} />
          <Text style={styles.todayPillHeaderText}>Today</Text>
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.flex} contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        {/* Calendar Strip Header */}
        <View style={styles.calendarHeaderRow}>
          <View style={styles.calendarTitleWrap}>
            <MaterialIcons name="date-range" size={18} color={colors.primary} />
            <Text style={styles.calendarMonthText}>
              {new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }).toUpperCase()}
            </Text>
          </View>
          <Text style={styles.calendarScrollHint}>Scroll for 14-day history ›</Text>
        </View>

        {/* Calendar Date Scrubber */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.dateScrubberContainer}
          contentContainerStyle={styles.dateScrubberContent}
        >
          {scrubberDates.map((item) => {
            const isSelected = item.id === selectedDateId;
            const testCount = activityMap[item.id] || 0;
            return (
              <TouchableOpacity
                key={item.id}
                style={[
                  styles.dateBox,
                  isSelected && styles.dateBoxActive,
                  !isSelected && testCount > 0 && styles.dateBoxHasActivity,
                ]}
                onPress={() => setSelectedDateId(item.id)}
                activeOpacity={0.8}
              >
                {item.isToday ? (
                  <View style={[styles.todayMicroBadge, isSelected && styles.todayMicroBadgeActive]}>
                    <Text style={[styles.todayMicroBadgeText, isSelected && styles.todayMicroBadgeTextActive]}>
                      TODAY
                    </Text>
                  </View>
                ) : null}

                <Text style={[styles.dateDay, isSelected && styles.dateDayActive]}>
                  {item.day}
                </Text>
                <Text style={[styles.dateNum, isSelected && styles.dateNumActive]}>
                  {item.date}
                </Text>

                {/* Activity Indicator Dot / Pill */}
                {testCount > 0 ? (
                  <View style={[styles.activityDotWrap, isSelected && styles.activityDotWrapActive]}>
                    <View style={[styles.activityDot, isSelected && { backgroundColor: '#FFFFFF' }]} />
                    <Text style={[styles.activityCountText, isSelected && { color: '#FFFFFF' }]}>
                      {testCount} {testCount === 1 ? 'test' : 'tests'}
                    </Text>
                  </View>
                ) : (
                  <View style={styles.emptyDotPlaceholder}>
                    <Text style={[styles.restDotText, isSelected && { color: 'rgba(255,255,255,0.7)' }]}>rest</Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* 3-Metric Summary Strip */}
        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <View style={styles.statIconWrap}>
              <MaterialIcons name="assignment-turned-in" size={18} color="#2563EB" />
            </View>
            <Text style={styles.statValue}>{filteredSessions.length}</Text>
            <Text style={styles.statLabel}>TESTS COMPLETED</Text>
          </View>

          <View style={styles.statCard}>
            <View style={[styles.statIconWrap, { backgroundColor: intensityData.bg }]}>
              <MaterialIcons name={intensityData.icon} size={18} color={intensityData.color} />
            </View>
            <Text style={[styles.statValue, { color: intensityData.color }]}>
              {intensityData.label}
            </Text>
            <Text style={styles.statLabel}>INTENSITY</Text>
          </View>

          <View style={styles.statCard}>
            <View style={[styles.statIconWrap, { backgroundColor: '#FEF3C7' }]}>
              <MaterialIcons name="emoji-events" size={18} color="#D97706" />
            </View>
            <Text style={[styles.statValue, { color: '#D97706' }]}>
              {totalDailyPoints > 0 ? `${totalDailyPoints} Pts` : '--'}
            </Text>
            <Text style={styles.statLabel}>POINTS EARNED</Text>
          </View>
        </View>

        {/* Daily Tests Header */}
        <View style={styles.listHeaderRow}>
          <View style={styles.listHeaderLeft}>
            <Text style={styles.listHeaderTitle}>
              {isToday ? "Today's Assessment Log" : `${selectedDateItem?.day} (${selectedDateItem?.date}) Assessment Log`}
            </Text>
            <Text style={styles.listHeaderSubtitle}>
              {filteredSessions.length > 0
                ? `${filteredSessions.length} test${filteredSessions.length > 1 ? 's' : ''} verified by AI Vision`
                : 'No assessment recorded'}
            </Text>
          </View>

          {filteredSessions.length > 0 ? (
            <TouchableOpacity
              style={styles.pdfBtn}
              activeOpacity={0.8}
              onPress={async () => {
                try {
                  const lines = [
                    `SADHAKA Assessment Report — ${selectedDateId}`,
                    `Athlete: ${userProfile?.fullName || currentUser?.displayName || 'Athlete'}`,
                    '----------------------------------------',
                    ...filteredSessions.map((item, idx) =>
                      `${idx + 1}. ${item.title} | Score: ${item.score} | Sync: ${item.syncStatus || 'local'} | Video: ${item.videoUploadStatus || 'none'}`
                    ),
                  ];
                  await Share.share({
                    title: `SADHAKA Report ${selectedDateId}`,
                    message: lines.join('\n'),
                  });
                } catch (err) {
                  Alert.alert('Export Error', err?.message || 'Unable to share report.');
                }
              }}
            >
              <MaterialIcons name="share" size={15} color="#2563EB" />
              <Text style={styles.pdfBtnText}>Export Report</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Daily Tests Cards Stream */}
        <View style={styles.cardsContainer}>
          {loading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.loadingText}>Loading daily logs...</Text>
            </View>
          ) : filteredSessions.length > 0 ? (
            filteredSessions.map((item) => {
              const catColor = getCategoryColor(item.category);
              return (
                <TouchableOpacity
                  key={item.id}
                  style={[styles.activityCard, { borderLeftColor: catColor }]}
                  activeOpacity={0.85}
                  onPress={() => navigation.navigate('AssessmentResults', { session: item })}
                >
                  {/* Card Header: Category & Points & Time */}
                  <View style={styles.cardHeader}>
                    <View style={styles.cardHeaderLeftGroup}>
                      <View style={[styles.categoryBadge, { backgroundColor: catColor + '18' }]}>
                        <View style={[styles.categoryDot, { backgroundColor: catColor }]} />
                        <Text style={[styles.categoryBadgeText, { color: catColor }]}>
                          {item.category}
                        </Text>
                      </View>
                      {item.pointsBadge ? (
                        <View style={styles.pointsPill}>
                          <MaterialIcons name="stars" size={13} color="#D97706" />
                          <Text style={styles.pointsPillText}>{item.pointsBadge}</Text>
                        </View>
                      ) : null}
                      {(item.videoUri || item.remoteVideoUri) ? (
                        <View style={styles.videoBadgePill}>
                          <MaterialIcons name="videocam" size={13} color="#0284C7" />
                          <Text style={styles.videoBadgePillText}>Video Trial</Text>
                        </View>
                      ) : null}
                    </View>
                    <View style={styles.timePill}>
                      <MaterialIcons name="access-time" size={12} color="#64748B" />
                      <Text style={styles.timeText}>{item.time}</Text>
                    </View>
                  </View>

                  {/* Test Title & Description */}
                  <Text style={styles.cardTitle}>{item.title}</Text>
                  <Text style={styles.cardDesc} numberOfLines={2}>
                    {item.description}
                  </Text>

                  {(item.videoUri || item.remoteVideoUri) ? (
                    <View style={styles.videoTrialRow}>
                      <View style={styles.videoIconCircle}>
                        <MaterialIcons name="play-arrow" size={14} color="#0284C7" />
                      </View>
                      <Text style={styles.videoTrialText} numberOfLines={1}>
                        Captured Motion Trial Video ({item.duration}s)
                      </Text>
                      <MaterialIcons name="videocam" size={16} color="#0284C7" />
                    </View>
                  ) : null}

                  {/* Divider line */}
                  <View style={styles.cardDivider} />

                  {/* Card Bottom: Big Score + Trend + View Results CTA */}
                  <View style={styles.cardBottom}>
                    <View style={styles.scoreBlock}>
                      <Text style={styles.scoreLabel}>SCORE ACHIEVED</Text>
                      <Text style={styles.scoreText}>{item.score}</Text>
                      <View style={styles.trendRow}>
                        <MaterialIcons
                          name={
                            item.trend === 'flat'
                              ? 'trending-flat'
                              : item.trend === 'up'
                              ? 'trending-up'
                              : 'trending-down'
                          }
                          size={15}
                          color={item.trendColor || '#059669'}
                        />
                        <Text style={[styles.trendText, { color: item.trendColor || '#059669' }]}>
                          {item.trendText || 'AI Verified'}
                        </Text>
                      </View>
                    </View>

                    <TouchableOpacity
                      style={styles.insightsBtn}
                      onPress={() => navigation.navigate('AssessmentResults', { session: item })}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.insightsBtnText}>View Results</Text>
                      <MaterialIcons name="arrow-forward" size={15} color="#FFFFFF" />
                    </TouchableOpacity>
                  </View>
                </TouchableOpacity>
              );
            })
          ) : (
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconBox}>
                <MaterialIcons
                  name={allSessions.length === 0 ? 'fitness-center' : 'self-improvement'}
                  size={36}
                  color={colors.primary}
                />
              </View>
              <Text style={styles.emptyTitle}>
                {allSessions.length === 0 ? 'No Assessments Recorded Yet' : 'Rest & Recovery Day'}
              </Text>
              <Text style={styles.emptySubtitle}>
                {allSessions.length === 0
                  ? 'Record your first athletic test to track your daily benchmarks and progress.'
                  : 'No test sessions recorded on this date. Rest and active recovery are essential for neuromuscular regeneration.'}
              </Text>
              <TouchableOpacity
                style={styles.emptyStartBtn}
                onPress={() => navigation.navigate('AllTests')}
                activeOpacity={0.85}
              >
                <MaterialIcons name="add" size={18} color="#FFFFFF" />
                <Text style={styles.emptyStartBtnText}>Start New Assessment</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Persistent Bottom Navigation */}
      <BottomNavBar activeTab="OverallProgress" navigation={navigation} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC', // Slate 50 clean athletic foundation
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.marginMobile,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconButton: {
    padding: 6,
    marginLeft: -6,
  },
  headerTitle: {
    ...typography.headlineMd,
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  headerSubtitle: {
    ...typography.labelSm,
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  todayPillHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  todayPillHeaderText: {
    ...typography.labelSm,
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  container: {
    paddingHorizontal: spacing.marginMobile,
    paddingTop: 16,
    paddingBottom: 110,
  },
  // Calendar Strip Header
  calendarHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  calendarTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  calendarMonthText: {
    ...typography.labelBold,
    fontSize: 12,
    color: '#0F172A',
    letterSpacing: 1,
  },
  calendarScrollHint: {
    ...typography.labelSm,
    fontSize: 11,
    color: '#94A3B8',
  },
  // Date Scrubber
  dateScrubberContainer: {
    marginBottom: 16,
  },
  dateScrubberContent: {
    gap: 10,
    paddingRight: spacing.marginMobile,
    paddingVertical: 4,
  },
  dateBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    minWidth: 68,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
    position: 'relative',
  },
  dateBoxActive: {
    backgroundColor: '#2563EB', // Electric Indigo Blue
    borderColor: '#1D4ED8',
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 5,
  },
  dateBoxHasActivity: {
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  todayMicroBadge: {
    position: 'absolute',
    top: -6,
    backgroundColor: '#0F172A',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    zIndex: 2,
  },
  todayMicroBadgeActive: {
    backgroundColor: '#FFFFFF',
  },
  todayMicroBadgeText: {
    fontSize: 8,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  todayMicroBadgeTextActive: {
    color: '#2563EB',
  },
  dateDay: {
    ...typography.labelSm,
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    marginBottom: 2,
    letterSpacing: 0.5,
  },
  dateDayActive: {
    color: 'rgba(255, 255, 255, 0.85)',
  },
  dateNum: {
    ...typography.headlineMd,
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
  },
  dateNumActive: {
    color: '#FFFFFF',
  },
  activityDotWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  activityDotWrapActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
  },
  activityDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#10B981',
  },
  activityCountText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#059669',
  },
  emptyDotPlaceholder: {
    marginTop: 4,
    paddingVertical: 2,
  },
  restDotText: {
    fontSize: 9,
    fontWeight: '600',
    color: '#94A3B8',
  },
  // 3-Metric Summary Strip
  statsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 20,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  statIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  statLabel: {
    ...typography.labelSm,
    fontSize: 9,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.5,
    marginTop: 2,
  },
  statValue: {
    ...typography.headlineMd,
    fontSize: 18,
    fontWeight: '900',
    color: '#0F172A',
  },
  // Daily Tests Header
  listHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  listHeaderLeft: {
    flex: 1,
  },
  listHeaderTitle: {
    ...typography.headlineMd,
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  listHeaderSubtitle: {
    ...typography.labelSm,
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  pdfBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  pdfBtnText: {
    ...typography.labelSm,
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  // Daily Tests Cards
  cardsContainer: {
    gap: 14,
  },
  activityCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderLeftWidth: 5,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 3,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  cardHeaderLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  categoryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  categoryDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  categoryBadgeText: {
    ...typography.labelSm,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  pointsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  pointsPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#92400E',
  },
  timePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  timeText: {
    ...typography.labelSm,
    fontSize: 11,
    color: '#64748B',
  },
  cardTitle: {
    ...typography.headlineMd,
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 4,
  },
  cardDesc: {
    ...typography.bodyMd,
    fontSize: 13,
    color: '#475569',
    lineHeight: 18,
    marginBottom: 12,
  },
  cardDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginBottom: 12,
  },
  cardBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scoreBlock: {},
  scoreLabel: {
    ...typography.labelSm,
    fontSize: 9,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  scoreText: {
    fontSize: 26,
    fontWeight: '900',
    color: '#0F172A',
    fontVariant: ['tabular-nums'],
  },
  trendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  trendText: {
    ...typography.labelSm,
    fontSize: 11,
    fontWeight: '700',
  },
  insightsBtn: {
    backgroundColor: '#2563EB',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  insightsBtnText: {
    ...typography.labelBold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  // Empty State / Recovery Day
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderStyle: 'dashed',
  },
  emptyIconBox: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    ...typography.headlineMd,
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
    marginBottom: 6,
  },
  emptySubtitle: {
    ...typography.bodyMd,
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 18,
    paddingHorizontal: 12,
  },
  emptyStartBtn: {
    backgroundColor: '#2563EB',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 3,
  },
  emptyStartBtnText: {
    ...typography.labelBold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  loadingBox: {
    paddingVertical: 40,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    ...typography.labelSm,
    color: '#64748B',
  },
  videoBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F0F9FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  videoBadgePillText: {
    ...typography.labelSm,
    fontSize: 10,
    fontWeight: '700',
    color: '#0284C7',
  },
  videoTrialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 8,
    marginBottom: 4,
    gap: 8,
  },
  videoIconCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoTrialText: {
    ...typography.labelSm,
    fontSize: 11,
    fontWeight: '600',
    color: '#0369A1',
    flex: 1,
  },
});
