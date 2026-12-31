import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import colors from '../theme/colors';
import typography from '../theme/typography';
import { spacing, borderRadius } from '../theme/spacing';
import { useAuth } from '../contexts/AuthContext';
import BottomNavBar from '../components/BottomNavBar';
import {
  getUserProgressMetrics,
  getUserTestPerformances,
  getSportsWithTestsAndPerformance,
  MOCK_USER_ID
} from '../models';

export default function OverallProgressDashboardScreen({ navigation }) {
  const { currentUser, userProfile, DEFAULT_ATHLETE_AVATAR } = useAuth();
  const avatarUri = userProfile?.photoURL || currentUser?.photoURL || DEFAULT_ATHLETE_AVATAR;

  const [metrics, setMetrics] = useState(null);
  const [timeFilter, setTimeFilter] = useState('Week'); // 'Day' | 'Week' | 'Month'
  const [selectedSport, setSelectedSport] = useState('All');
  const [userPerfs, setUserPerfs] = useState({});
  const [sportsData, setSportsData] = useState([]);

  useEffect(() => {
    async function loadMetrics() {
      try {
        const [data, perfs, sports] = await Promise.all([
          getUserProgressMetrics(currentUser?.uid, timeFilter),
          getUserTestPerformances(currentUser?.uid),
          getSportsWithTestsAndPerformance(currentUser?.uid)
        ]);
        setMetrics(data);
        setUserPerfs(perfs || {});
        setSportsData(sports || []);
      } catch (err) {
        console.warn('Failed to load metrics from local DB:', err);
      }
    }
    loadMetrics();

    const unsubscribe = navigation?.addListener ? navigation.addListener('focus', loadMetrics) : null;
    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [currentUser?.uid, timeFilter, navigation]);

  const isMock = currentUser?.uid === MOCK_USER_ID;
  const defaultBars = timeFilter === 'Day' ? [0, 0, 0, 0, 0] : timeFilter === 'Month' ? [0, 0, 0, 0, 0, 0] : [0, 0, 0, 0, 0, 0, 0];
  const bars = metrics?.weeklyBars || defaultBars;
  const days = metrics?.days || (timeFilter === 'Day' ? ['7AM', '10AM', '1PM', '4PM', '7PM'] : timeFilter === 'Month' ? ['M1', 'M2', 'M3', 'M4', 'M5', 'M6'] : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);

  const maxVal = Math.max(...bars, 10);
  const peakIdx = bars.indexOf(Math.max(...bars));

  // Filter recent assessment trials by selectedSport pill
  const filteredRecentTests = useMemo(() => {
    const list = metrics?.recentTests || [];
    if (selectedSport === 'All') return list;
    const sportObj = (sportsData || []).find(
      s => (s.sportName || s.name || '').toLowerCase() === selectedSport.toLowerCase()
    );
    const allowedIds = new Set(
      (sportObj?.testIds || []).map(id => String(id).toLowerCase())
    );
    const target = selectedSport.toLowerCase();
    return list.filter(item => {
      const tid = String(item.testId || item.exerciseType || '').toLowerCase();
      if (allowedIds.size > 0 && allowedIds.has(tid)) return true;
      return (
        String(item.sport || '').toLowerCase().includes(target) ||
        String(item.category || '').toLowerCase().includes(target) ||
        String(item.title || '').toLowerCase().includes(target)
      );
    });
  }, [metrics?.recentTests, selectedSport, sportsData]);

  // Dynamic pillar scores calculated strictly from athlete sessions
  const speedScore = metrics?.speedScore != null ? `${metrics.speedScore}%` : '--';
  const powerScore = metrics?.powerScore != null ? `${metrics.powerScore}%` : '--';
  const enduranceScore = metrics?.strengthScore != null ? `${metrics.strengthScore}%` : '--';
  const readinessVal = metrics?.readinessScore != null ? String(metrics.readinessScore) : '--';
  const talentTierText = metrics?.talentTier || (metrics?.hasSessions ? 'In Progress' : 'Unassessed');
  const scoutingTitle = metrics?.scoutingTitle || (metrics?.hasSessions ? 'AI Talent Identification Matrix' : 'No Assessment Data');
  const scoutingDesc = metrics?.scoutingDesc || (metrics?.hasSessions ? 'Complete tests across multiple domains to unlock talent matrix.' : 'Complete assessments to unlock evidence-based talent insights.');

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.headerTitle}>Saadhaka</Text>
          <View style={styles.badgeAi}>
            <MaterialIcons name="insights" size={13} color="#7C3AED" />
            <Text style={styles.badgeAiText}>AI INSIGHTS</Text>
          </View>
        </View>

        <TouchableOpacity style={styles.avatarButton} onPress={() => navigation.navigate('Profile')}>
          <Image source={{ uri: avatarUri }} style={styles.avatar} />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        {/* Title & Time Range Filter */}
        <View style={styles.titleRow}>
          <View>
            <Text style={styles.mainTitle}>Performance Insights</Text>
            <Text style={styles.subTitle}>Performance Assessment Analytics</Text>
          </View>

          <View style={styles.timeFilterContainer}>
            {['Day', 'Week', 'Month'].map((filter) => {
              const isActive = timeFilter === filter;
              return (
                <TouchableOpacity
                  key={filter}
                  style={[styles.timePill, isActive && styles.timePillActive]}
                  onPress={() => setTimeFilter(filter)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.timePillText, isActive && styles.timePillTextActive]}>
                    {filter}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* HERO ATHLETIC READINESS CARD */}
        <View style={styles.heroCard}>
          <View style={styles.heroGlow} />

          <View style={styles.heroTopLine}>
            <View>
              <Text style={styles.heroPreTitle}>OVERALL READINESS INDEX</Text>
              <View style={styles.scoreRow}>
                <Text style={styles.scoreBig}>
                  {metrics?.readinessScore != null ? metrics.readinessScore : '--'}
                </Text>
                <Text style={styles.scoreMax}>/100</Text>
              </View>
            </View>

            <View style={styles.trendBox}>
              <View style={styles.trendPill}>
                <MaterialIcons name="trending-up" size={14} color="#10B981" />
                <Text style={styles.trendPillText}>
                  {metrics?.trendBadge && metrics?.trendBadge !== '--' ? `${metrics.trendBadge} vs prior period` : 'No prior baseline'}
                </Text>
              </View>
              <Text style={styles.trendSub}>{talentTierText}</Text>
            </View>
          </View>

          {/* 3 Pillars Breakdown */}
          <View style={styles.pillarsStrip}>
            <View style={styles.pillarItem}>
              <View style={styles.pillarTop}>
                <MaterialIcons name="speed" size={14} color="#38BDF8" />
                <Text style={styles.pillarVal}>{speedScore}</Text>
              </View>
              <Text style={styles.pillarLabel}>Speed & Agility</Text>
            </View>
            <View style={styles.pillarDivider} />

            <View style={styles.pillarItem}>
              <View style={styles.pillarTop}>
                <MaterialIcons name="bolt" size={14} color="#F59E0B" />
                <Text style={styles.pillarVal}>{powerScore}</Text>
              </View>
              <Text style={styles.pillarLabel}>Explosive Power</Text>
            </View>
            <View style={styles.pillarDivider} />

            <View style={styles.pillarItem}>
              <View style={styles.pillarTop}>
                <MaterialIcons name="fitness-center" size={14} color="#10B981" />
                <Text style={styles.pillarVal}>{enduranceScore}</Text>
              </View>
              <Text style={styles.pillarLabel}>Core & Strength</Text>
            </View>
          </View>
        </View>

        {/* Sports Focus Filter Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.sportsScroll}
        >
          {['All', 'Athletics', 'Cricket', 'Kabaddi', 'Football', 'Hockey'].map((sport) => {
            const isSelected = selectedSport === sport;
            return (
              <TouchableOpacity
                key={sport}
                style={[styles.sportPill, isSelected && styles.sportPillActive]}
                onPress={() => setSelectedSport(sport)}
                activeOpacity={0.75}
              >
                <Text style={[styles.sportPillText, isSelected && styles.sportPillTextActive]}>
                  {sport}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* INTERACTIVE WEEKLY PROGRESS CHART */}
        <View style={styles.chartCard}>
          <View style={styles.chartCardHeader}>
            <View>
              <Text style={styles.chartLabelText}>INTENSITY & BENCHMARKS</Text>
              <Text style={styles.chartTitleText}>
                {timeFilter === 'Day' ? 'Daily' : timeFilter === 'Month' ? 'Monthly' : 'Weekly'} Performance Curve
              </Text>
            </View>
            <View style={styles.benchmarkTargetIndicator}>
              <View style={styles.targetDot} />
              <Text style={styles.targetText}>Target Benchmark (80%)</Text>
            </View>
          </View>

          {/* Bar Chart Visualization */}
          <View style={styles.chartArea}>
            {/* Target line */}
            <View style={styles.benchmarkLineContainer}>
              <View style={styles.benchmarkLine} />
            </View>

            <View style={styles.barsContainer}>
              {bars.map((val, idx) => {
                const isPeak = idx === peakIdx;
                const hPercent = Math.max((val / maxVal) * 100, 8);

                return (
                  <View key={idx} style={styles.barColumn}>
                    {isPeak && (
                      <View style={styles.peakBadge}>
                        <Text style={styles.peakBadgeText}>{val}%</Text>
                      </View>
                    )}
                    <View style={styles.barTrack}>
                      <View
                        style={[
                          styles.barFill,
                          {
                            height: `${hPercent}%`,
                            backgroundColor: isPeak ? '#2563EB' : '#93C5FD',
                            shadowColor: isPeak ? '#2563EB' : 'transparent',
                            shadowOpacity: isPeak ? 0.3 : 0,
                            shadowRadius: 4,
                          }
                        ]}
                      />
                    </View>
                    <Text style={[styles.barDayText, isPeak && styles.barDayTextActive]} numberOfLines={1}>
                      {days[idx] || ''}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>

          <View style={styles.chartFooterNote}>
            <MaterialIcons name="info-outline" size={14} color={colors.textSecondary} />
            <Text style={styles.chartFooterNoteText}>
              {Math.max(...bars) > 0
                ? `Peak score of ${Math.max(...bars)}% recorded in this cycle.`
                : 'No assessment trials recorded in this cycle. Take a test to track your curve.'}
            </Text>
          </View>
        </View>

        {/* AI TALENT IDENTIFICATION SCOUTING BANNER */}
        <TouchableOpacity
          style={styles.scoutingBanner}
          activeOpacity={0.9}
          onPress={() => navigation.navigate('SportsRecommendation')}
        >
          <View style={styles.scoutingBannerLeft}>
            <View style={styles.scoutingIconBox}>
              <MaterialIcons name="auto-awesome" size={24} color="#FFFFFF" />
            </View>
            <View style={styles.scoutingTexts}>
              <Text style={styles.scoutingTitle}>{scoutingTitle}</Text>
              <Text style={styles.scoutingDesc}>
                {scoutingDesc}
              </Text>
            </View>
          </View>

          <View style={styles.scoutingArrow}>
            <MaterialIcons name="arrow-forward" size={18} color="#FFFFFF" />
          </View>
        </TouchableOpacity>

        {/* ACTIVITY SUMMARY METRICS GRID */}
        <View style={styles.summarySection}>
          <Text style={styles.sectionHeading}>Activity & Trial Metrics</Text>

          <View style={styles.summaryGrid}>
            <View style={styles.summaryTile}>
              <View style={[styles.summaryIcon, { backgroundColor: '#EFF6FF' }]}>
                <MaterialIcons name="assignment-turned-in" size={20} color="#2563EB" />
              </View>
              <Text style={styles.summaryVal}>{metrics?.totalTests ?? 0}</Text>
              <Text style={styles.summaryLabel}>Total Tests Recorded</Text>
            </View>

            <View style={styles.summaryTile}>
              <View style={[styles.summaryIcon, { backgroundColor: '#ECFDF5' }]}>
                <MaterialIcons name="calendar-today" size={20} color="#059669" />
              </View>
              <Text style={styles.summaryVal}>{metrics?.activeValue || '0 / 7'}</Text>
              <Text style={styles.summaryLabel}>{metrics?.activeLabel || 'Active Days This Cycle'}</Text>
            </View>
          </View>
        </View>

        {/* RECENT ASSESSMENTS LIST */}
        <View style={styles.recentSection}>
          <View style={styles.recentHeaderRow}>
            <Text style={styles.sectionHeading}>Recent Assessment Trials</Text>
            <TouchableOpacity onPress={() => navigation.navigate('AssessmentHistory')}>
              <Text style={styles.historyLinkText}>View History ›</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.recentCardsStack}>
            {filteredRecentTests.length > 0 ? (
              filteredRecentTests.map((item, idx) => (
                <TouchableOpacity
                  key={item.id || idx}
                  style={styles.recentCard}
                  activeOpacity={0.8}
                  onPress={() =>
                    navigation.navigate('AssessmentResults', {
                      session: {
                        ...item,
                        score: typeof item.rawScore === 'number' ? item.rawScore : (typeof item.score === 'number' ? item.score : parseFloat(item.scoreText) || 0),
                        scoreText: item.scoreText,
                        description: item.feedback
                      }
                    })
                  }
                >
                  <View style={styles.recentCardLeft}>
                    <View style={styles.recentCardIconBox}>
                      <MaterialIcons name={item.icon || 'fitness-center'} size={20} color={colors.primary} />
                    </View>
                    <View style={styles.recentCardTexts}>
                      <Text style={styles.recentCardTitle}>{item.title}</Text>
                      <Text style={styles.recentCardDate}>{item.dateText}</Text>
                    </View>
                  </View>

                  <View style={styles.recentCardRight}>
                    <Text style={styles.recentCardScore}>{item.scoreText}</Text>
                    <View
                      style={[
                        styles.recentBadgePill,
                        item.badge === 'Personal Best' ? styles.badgePb : styles.badgeCompleted
                      ]}
                    >
                      <MaterialIcons
                        name={item.badge === 'Personal Best' ? 'stars' : 'check'}
                        size={12}
                        color={item.badge === 'Personal Best' ? '#B45309' : '#059669'}
                      />
                      <Text
                        style={[
                          styles.recentBadgeText,
                          item.badge === 'Personal Best' ? styles.textPb : styles.textCompleted
                        ]}
                      >
                        {item.badge}
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>
              ))
            ) : (
              <View style={styles.emptyRecentBox}>
                <Text style={styles.emptyRecentText}>No assessments recorded in this period.</Text>
              </View>
            )}
          </View>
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
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  container: {
    paddingHorizontal: spacing.marginMobile,
    paddingTop: spacing.xs,
    paddingBottom: 115, // Space for BottomNavBar
  },

  /* Header */
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.marginMobile,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.outlineVariant,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    ...typography.brandTitle,
    color: colors.primary,
  },
  badgeAi: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F3E8FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.full,
  },
  badgeAiText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#7C3AED',
    fontFamily: 'Inter_600SemiBold',
    letterSpacing: 0.5,
  },
  avatarButton: {
    padding: 2,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    borderColor: colors.primary,
  },

  /* Title & Filter Row */
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
  },
  mainTitle: {
    ...typography.headlineMd,
    fontSize: 20,
    color: colors.textPrimary,
  },
  subTitle: {
    fontSize: 12,
    color: colors.textSecondary,
    fontFamily: 'Inter_400Regular',
    marginTop: 2,
  },
  timeFilterContainer: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceVariant,
    borderRadius: borderRadius.full,
    padding: 3,
  },
  timePill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: borderRadius.full,
  },
  timePillActive: {
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  timePillText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
    fontFamily: 'Inter_600SemiBold',
  },
  timePillTextActive: {
    color: colors.primary,
  },

  /* Hero Readiness Card */
  heroCard: {
    backgroundColor: '#0F172A',
    borderRadius: borderRadius.xl,
    padding: spacing.md,
    marginBottom: spacing.md,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 6,
  },
  heroGlow: {
    position: 'absolute',
    top: -40,
    right: -40,
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(56, 189, 248, 0.2)',
  },
  heroTopLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.md,
  },
  heroPreTitle: {
    fontSize: 10,
    fontWeight: '700',
    color: '#38BDF8',
    letterSpacing: 0.8,
    fontFamily: 'Inter_600SemiBold',
    marginBottom: 4,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  scoreBig: {
    fontSize: 44,
    fontWeight: '800',
    color: '#FFFFFF',
    fontFamily: 'Montserrat_800ExtraBold',
    lineHeight: 48,
  },
  scoreMax: {
    fontSize: 18,
    fontWeight: '600',
    color: '#94A3B8',
    marginLeft: 4,
    fontFamily: 'Inter_600SemiBold',
  },
  trendBox: {
    alignItems: 'flex-end',
    gap: 4,
  },
  trendPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    borderWidth: 1,
    borderColor: '#10B981',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.full,
  },
  trendPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#10B981',
    fontFamily: 'Inter_600SemiBold',
  },
  trendSub: {
    fontSize: 11,
    color: '#94A3B8',
    fontFamily: 'Inter_500Medium',
  },
  pillarsStrip: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: borderRadius.md,
    paddingVertical: 10,
    paddingHorizontal: 12,
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  pillarItem: {
    alignItems: 'center',
  },
  pillarTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  pillarVal: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
    fontFamily: 'Montserrat_700Bold',
  },
  pillarLabel: {
    fontSize: 9,
    color: '#94A3B8',
    marginTop: 2,
    fontFamily: 'Inter_500Medium',
  },
  pillarDivider: {
    width: 1,
    height: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
  },

  /* Sports Scroll Filter */
  sportsScroll: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: spacing.md,
  },
  sportPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  sportPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  sportPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    fontFamily: 'Inter_600SemiBold',
  },
  sportPillTextActive: {
    color: '#FFFFFF',
  },

  /* Chart Card */
  chartCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    marginBottom: spacing.md,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  chartCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.md,
  },
  chartLabelText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textSecondary,
    letterSpacing: 0.6,
    fontFamily: 'Inter_600SemiBold',
  },
  chartTitleText: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
    fontFamily: 'Montserrat_700Bold',
    marginTop: 2,
  },
  benchmarkTargetIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  targetDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#3B82F6',
  },
  targetText: {
    fontSize: 9,
    color: colors.textSecondary,
    fontFamily: 'Inter_500Medium',
  },
  chartArea: {
    height: 120,
    justifyContent: 'flex-end',
    position: 'relative',
    marginBottom: spacing.sm,
  },
  benchmarkLineContainer: {
    position: 'absolute',
    top: 25,
    left: 0,
    right: 0,
  },
  benchmarkLine: {
    borderBottomWidth: 1,
    borderBottomColor: '#BFDBFE',
    borderStyle: 'dashed',
  },
  barsContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 100,
    paddingTop: 16,
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
    height: '100%',
    justifyContent: 'flex-end',
  },
  peakBadge: {
    backgroundColor: '#2563EB',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: borderRadius.sm,
    marginBottom: 4,
  },
  peakBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
    fontFamily: 'Inter_600SemiBold',
  },
  barTrack: {
    width: 14,
    height: 64,
    backgroundColor: '#E2E8F0',
    borderRadius: 7,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    borderRadius: 7,
  },
  barDayText: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.textSecondary,
    fontFamily: 'Inter_500Medium',
    marginTop: 6,
    textAlign: 'center',
  },
  barDayTextActive: {
    color: '#2563EB',
    fontWeight: '700',
  },
  chartFooterNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F8FAFC',
    borderRadius: borderRadius.sm,
    padding: 8,
  },
  chartFooterNoteText: {
    fontSize: 11,
    color: colors.textSecondary,
    fontFamily: 'Inter_400Regular',
    flex: 1,
    lineHeight: 15,
  },

  /* Scouting Banner */
  scoutingBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#1E3A8A', // Deep Olympic Blue
    borderRadius: borderRadius.xl,
    padding: spacing.md,
    marginBottom: spacing.md,
    shadowColor: '#1E3A8A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  scoutingBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  scoutingIconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoutingTexts: {
    flex: 1,
  },
  scoutingTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: 'Montserrat_700Bold',
  },
  scoutingDesc: {
    fontSize: 11,
    color: '#BFDBFE',
    fontFamily: 'Inter_400Regular',
    marginTop: 2,
    lineHeight: 15,
  },
  scoutingArrow: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },

  /* Summary Section */
  summarySection: {
    marginBottom: spacing.md,
  },
  sectionHeading: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
    fontFamily: 'Montserrat_700Bold',
    marginBottom: spacing.sm,
  },
  summaryGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  summaryTile: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.sm,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  summaryIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  summaryVal: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textPrimary,
    fontFamily: 'Montserrat_800ExtraBold',
  },
  summaryLabel: {
    fontSize: 11,
    color: colors.textSecondary,
    fontFamily: 'Inter_500Medium',
    marginTop: 2,
  },

  /* Recent Tests */
  recentSection: {
    marginBottom: spacing.md,
  },
  recentHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  historyLinkText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
    fontFamily: 'Inter_600SemiBold',
  },
  recentCardsStack: {
    gap: 8,
  },
  recentCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  recentCardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  recentCardIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surfaceVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentCardTexts: {
    flex: 1,
  },
  recentCardTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
    fontFamily: 'Inter_600SemiBold',
  },
  recentCardDate: {
    fontSize: 10,
    color: colors.textSecondary,
    fontFamily: 'Inter_400Regular',
    marginTop: 2,
  },
  recentCardRight: {
    alignItems: 'flex-end',
    gap: 3,
  },
  recentCardScore: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textPrimary,
    fontFamily: 'Montserrat_700Bold',
  },
  recentBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
  },
  badgePb: {
    backgroundColor: '#FEF3C7',
  },
  badgeCompleted: {
    backgroundColor: '#ECFDF5',
  },
  recentBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    fontFamily: 'Inter_600SemiBold',
  },
  textPb: {
    color: '#B45309',
  },
  textCompleted: {
    color: '#059669',
  },
  emptyRecentBox: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  emptyRecentText: {
    fontSize: 12,
    color: colors.textSecondary,
    fontFamily: 'Inter_400Regular',
  },
});
