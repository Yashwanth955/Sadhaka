import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Animated,
  ImageBackground
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import colors from '../theme/colors';
import typography from '../theme/typography';
import { spacing, borderRadius } from '../theme/spacing';
import BottomNavBar from '../components/BottomNavBar';
import { useAuth } from '../contexts/AuthContext';
import { db } from '../config/firebase';
import { doc, getDoc } from 'firebase/firestore';
import {
  getUserProgressMetrics,
  getUserTestPerformances,
  getSportsWithTestsAndPerformance,
  MOCK_USER_ID
} from '../models';
import { sportsImageMap } from '../data/sportsData';

export default function AthleteHomeDashboardScreen({ navigation }) {
  const { currentUser, userProfile, DEFAULT_ATHLETE_AVATAR } = useAuth();
  const avatarUri = userProfile?.photoURL || currentUser?.photoURL || DEFAULT_ATHLETE_AVATAR;
  const [userData, setUserData] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [sportsMatrix, setSportsMatrix] = useState([]);
  const [userPerfs, setUserPerfs] = useState({});

  // Animation values for Start Assessment CTA button
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const buttonPressAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    // Looping breathing/pulse animation for CTA button
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.025,
          duration: 1100,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1.0,
          duration: 1100,
          useNativeDriver: true,
        }),
      ])
    );
    pulseLoop.start();
    return () => pulseLoop.stop();
  }, [pulseAnim]);

  const handlePressIn = () => {
    Animated.spring(buttonPressAnim, {
      toValue: 0.96,
      useNativeDriver: true,
      speed: 40,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(buttonPressAnim, {
      toValue: 1.0,
      useNativeDriver: true,
      friction: 4,
    }).start();
  };

  useEffect(() => {
    async function fetchUserData() {
      if (currentUser?.uid) {
        try {
          const docRef = doc(db, 'users', currentUser.uid);
          const docSnap = await getDoc(docRef);
          if (docSnap.exists()) {
            setUserData(docSnap.data());
          }
        } catch (error) {
          console.warn('Error fetching user data:', error);
        }
      }

      try {
        const [dbMetrics, matrix, perfs] = await Promise.all([
          getUserProgressMetrics(currentUser?.uid),
          getSportsWithTestsAndPerformance(currentUser?.uid),
          getUserTestPerformances(currentUser?.uid)
        ]);
        setMetrics(dbMetrics);
        setSportsMatrix(matrix || []);
        setUserPerfs(perfs || {});
      } catch (err) {
        console.warn('Error fetching metrics from local DB:', err);
      }
    }
    fetchUserData();
  }, [currentUser]);

  const isMockUser = currentUser?.uid === MOCK_USER_ID;
  const primarySport = userData?.primarySport || userProfile?.primarySport || metrics?.profile?.primarySport || 'Cricket';

  // Extract top 3 recommended sports strictly from athlete's actual tested performance
  const topRecommendedSports = React.useMemo(() => {
    if (sportsMatrix && sportsMatrix.length > 0) {
      const performed = sportsMatrix.filter(s => (s.completedCount || 0) > 0);
      if (performed.length > 0) {
        return [...performed]
          .sort((a, b) => (b.suitabilityScore || 0) - (a.suitabilityScore || 0))
          .slice(0, 3);
      }
    }
    return [];
  }, [sportsMatrix]);

  const weeklyData = metrics?.weeklyBars || [0, 0, 0, 0, 0, 0, 0];
  const daysLabels = metrics?.days || ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const maxWeeklyVal = Math.max(...weeklyData, 10);
  const peakDayIdx = weeklyData.indexOf(Math.max(...weeklyData));

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      {/* Top Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.headerTitle}>Saadhaka</Text>
          <View style={[styles.nationalBadge, userProfile?.isGovVerified !== true && { backgroundColor: '#475569' }]}>
            <MaterialIcons name={userProfile?.isGovVerified === true ? 'verified' : 'person'} size={13} color="#FFFFFF" />
            <Text style={styles.nationalBadgeText}>
              {userProfile?.isGovVerified === true ? 'VERIFIED ATHLETE' : 'ATHLETE'}
            </Text>
          </View>
        </View>

        <TouchableOpacity onPress={() => navigation.navigate('Profile')} style={styles.avatarWrapper}>
          <Image source={{ uri: avatarUri }} style={styles.avatar} />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        {/* Personalized Greeting */}
        <View style={styles.greetingSection}>
          <View>
            <Text style={styles.greetingTitle}>
              Hello, {currentUser?.displayName?.split(' ')[0] || userProfile?.fullName?.split(' ')[0] || 'Athlete'} 👋
            </Text>
            <Text style={styles.greetingSubtitle}>
              Targeting National Excellence in <Text style={styles.primarySportHighlight}>{primarySport}</Text>
            </Text>
          </View>
        </View>

        {/* Hero Card: Overall Readiness Score */}
        <View style={styles.heroCard}>
          <View style={styles.heroGlowCircle} />
          <View style={styles.heroHeaderRow}>
            <View>
              <Text style={styles.heroLabel}>OVERALL READINESS SCORE</Text>
              <View style={styles.heroScoreRow}>
                <Text style={styles.heroScore}>
                  {metrics?.readinessScore != null ? metrics.readinessScore : '--'}
                </Text>
                <Text style={styles.heroScoreMax}>/100</Text>
              </View>
            </View>

            <View style={styles.tierContainer}>
              <View style={styles.tierBadge}>
                <MaterialIcons name="workspace-premium" size={16} color="#F59E0B" />
                <Text style={styles.tierBadgeText}>
                  {metrics?.talentTier || (metrics?.hasSessions ? 'ASSESSED' : 'UNASSESSED')}
                </Text>
              </View>
              <Text style={styles.tierSubtext}>
                {metrics?.hasSessions ? 'National Benchmark' : 'Take a test to assess'}
              </Text>
            </View>
          </View>

          {/* Quick Metrics Bar inside Hero */}
          <View style={styles.heroMetricsStrip}>
            <View style={styles.heroMetricItem}>
              <Text style={styles.heroMetricVal}>{metrics?.hasSessions ? (metrics?.trainingStreak ?? 0) : 0}d</Text>
              <Text style={styles.heroMetricLabel}>Streak</Text>
            </View>
            <View style={styles.heroMetricDivider} />
            <View style={styles.heroMetricItem}>
              <Text style={styles.heroMetricVal}>{metrics?.hasSessions ? (metrics?.activeDaysThisWeek || '0/7') : '0/7'}</Text>
              <Text style={styles.heroMetricLabel}>Active Days</Text>
            </View>
            <View style={styles.heroMetricDivider} />
            <View style={styles.heroMetricItem}>
              <Text style={styles.heroMetricVal}>{metrics?.hasSessions ? (metrics?.trendBadge || '0%') : '--'}</Text>
              <Text style={styles.heroMetricLabel}>Progress</Text>
            </View>
          </View>
        </View>

        {/* ANIMATED Start Assessment CTA Button */}
        <View style={styles.ctaWrapper}>
          <Animated.View
            style={[
              styles.animatedButtonContainer,
              {
                transform: [
                  { scale: pulseAnim },
                  { scale: buttonPressAnim }
                ]
              }
            ]}
          >
            <TouchableOpacity
              activeOpacity={0.9}
              style={styles.animatedButton}
              onPressIn={handlePressIn}
              onPressOut={handlePressOut}
              onPress={() => navigation.navigate('AllTests')}
            >
              <View style={styles.buttonLeftSection}>
                <View style={styles.buttonIconBubble}>
                  <MaterialIcons name="bolt" size={24} color="#FFFFFF" />
                </View>
                <View>
                  <Text style={styles.buttonTitle}>START FITNESS ASSESSMENT</Text>
                  <Text style={styles.buttonSubtitle}>
                    Real-Time AI Camera Pose Tracking
                  </Text>
                </View>
              </View>
              <View style={styles.buttonArrowCircle}>
                <MaterialIcons name="arrow-forward" size={18} color="#2563EB" />
              </View>
            </TouchableOpacity>
          </Animated.View>
        </View>

        {/* Today's Status */}
        <TouchableOpacity
          style={styles.statusCard}
          activeOpacity={0.8}
          onPress={() => navigation.navigate('AssessmentHistory')}
        >
          <View style={styles.cardHeader}>
            <View style={styles.cardHeaderLeft}>
              <MaterialIcons name="calendar-today" size={18} color={colors.primary} />
              <Text style={styles.cardTitle}>Today's Status</Text>
            </View>
            <View style={styles.cardHeaderRight}>
              <Text style={styles.detailsLink}>View History</Text>
              <MaterialIcons name="chevron-right" size={16} color={colors.primary} />
            </View>
          </View>

          <View style={styles.statusGridRow}>
            {/* Streak Box */}
            <View style={styles.statusTile}>
              <View style={styles.tileTop}>
                <MaterialIcons name="local-fire-department" size={20} color="#F97316" />
                <Text style={styles.tileVal}>{metrics?.hasSessions ? (metrics?.trainingStreak ?? 0) : 0}d</Text>
              </View>
              <Text style={styles.tileLabel}>Streak</Text>
            </View>

            {/* Goals Completed Box */}
            <View style={styles.statusTile}>
              <View style={styles.tileTop}>
                <MaterialIcons name="check-circle" size={20} color="#10B981" />
                <Text style={styles.tileVal}>{metrics?.hasSessions ? (metrics?.activeDaysThisWeek || '0/7') : '0/7'}</Text>
              </View>
              <Text style={styles.tileLabel}>Goals Done</Text>
            </View>
          </View>
        </TouchableOpacity>

        {/* HIGHLY ATTRACTIVE RECOMMENDED SPORTS SECTION */}
        <View style={styles.recommendedSection}>
          <View style={styles.cardHeader}>
            <View style={styles.cardHeaderLeft}>
              <MaterialIcons name="emoji-events" size={20} color="#D97706" />
              <Text style={styles.cardTitle}>Top Recommended Sports</Text>
            </View>
            <TouchableOpacity
              onPress={() => navigation.navigate('SportsPerformance')}
              style={styles.cardHeaderRight}
            >
              <Text style={styles.detailsLink}>Sports Matrix</Text>
              <MaterialIcons name="arrow-forward" size={16} color={colors.primary} />
            </TouchableOpacity>
          </View>

          {/* Cards for Top 3 Sports */}
          <View style={styles.sportsCardsStack}>
            {topRecommendedSports && topRecommendedSports.length > 0 ? (
              topRecommendedSports.map((sport, index) => {
                const rankMedal = index === 0 ? '🥇' : index === 1 ? '🥈' : '🥉';
                const rankColor = index === 0 ? '#F59E0B' : index === 1 ? '#64748B' : '#B45309';
                const sImg = sport.image || sportsImageMap[sport.sportId] || 'https://images.unsplash.com/photo-1540747913346-19e32dc3e97e?auto=format&fit=crop&w=800&q=80';
                const matchScore = sport.suitabilityScore || 0;

              return (
                <TouchableOpacity
                  key={sport.sportId || index}
                  style={styles.rankedSportCard}
                  activeOpacity={0.85}
                  onPress={() => navigation.navigate('SportsPerformance', { sportName: sport.sportName })}
                >
                  <ImageBackground
                    source={{ uri: sImg }}
                    style={styles.rankedSportImage}
                    imageStyle={{ borderRadius: borderRadius.md }}
                  >
                    <View style={styles.sportImageOverlay} />
                    <View style={styles.medalPill}>
                      <Text style={styles.medalEmoji}>{rankMedal}</Text>
                      <Text style={styles.rankNumber}>#{index + 1}</Text>
                    </View>
                  </ImageBackground>

                  <View style={styles.rankedSportContent}>
                    <View style={styles.rankedSportTop}>
                      <Text style={styles.rankedSportName}>{sport.sportName}</Text>
                      <View style={[styles.matchScorePill, { backgroundColor: index === 0 ? '#ECFDF5' : '#EFF6FF' }]}>
                        <MaterialIcons name="auto-awesome" size={12} color={index === 0 ? '#059669' : '#2563EB'} />
                        <Text style={[styles.matchScoreText, { color: index === 0 ? '#059669' : '#2563EB' }]}>
                          {matchScore}% Match
                        </Text>
                      </View>
                    </View>

                    <Text style={styles.suitabilityTagline}>
                      {index === 0
                        ? 'High National Talent Prospect'
                        : index === 1
                        ? 'Excellent Motor Skill Transfer'
                        : 'Strong Athletic Attribute Fit'}
                    </Text>

                    {/* Progress Fill Bar */}
                    <View style={styles.sportMatchBarBg}>
                      <View
                        style={[
                          styles.sportMatchBarFill,
                          {
                            width: `${matchScore}%`,
                            backgroundColor: index === 0 ? '#10B981' : '#3B82F6'
                          }
                        ]}
                      />
                    </View>

                    <View style={styles.sportFooterRow}>
                      <Text style={styles.testsSummaryText}>
                        {sport.completedCount || (index === 0 ? 6 : index === 1 ? 5 : 4)} / {sport.totalTests || 14} Tests Performed
                      </Text>
                      <View style={styles.viewTestsLink}>
                        <Text style={styles.viewTestsLinkText}>View Tests</Text>
                        <MaterialIcons name="chevron-right" size={14} color={colors.primary} />
                      </View>
                    </View>
                  </View>
                </TouchableOpacity>
              );
              })
            ) : (
              <View style={styles.emptySportsCard}>
                <MaterialIcons name="emoji-events" size={28} color="#D97706" />
                <Text style={styles.emptySportsTitle}>No Sports Assessed Yet</Text>
                <Text style={styles.emptySportsSub}>
                  Complete fitness assessments across multiple domains to unlock personalized sport recommendations.
                </Text>
              </View>
            )}
          </View>
        </View>

        {/* HIGHLY ATTRACTIVE OVERALL PROGRESS & WEEKLY CHART */}
        <TouchableOpacity
          style={styles.progressCard}
          activeOpacity={0.9}
          onPress={() => navigation.navigate('OverallProgress')}
        >
          <View style={styles.cardHeader}>
            <View style={styles.cardHeaderLeft}>
              <MaterialIcons name="insights" size={20} color={colors.primary} />
              <Text style={styles.cardTitle}>Performance Progression</Text>
            </View>
            <View style={styles.trendPillGreen}>
              <MaterialIcons name="trending-up" size={14} color="#059669" />
              <Text style={styles.trendPillGreenText}>
                {metrics?.hasSessions && metrics?.trendBadge && metrics?.trendBadge !== '--'
                  ? `${metrics.trendBadge} This Week`
                  : 'No prior baseline'}
              </Text>
            </View>
          </View>

          <Text style={styles.chartSubtitle}>
            Daily readiness & motor performance intensity relative to standard athletic benchmarks.
          </Text>

          {/* Interactive Styled Bar Chart */}
          <View style={styles.chartBox}>
            <View style={styles.chartBarsContainer}>
              {weeklyData.map((val, idx) => {
                const isPeak = idx === peakDayIdx;
                const barHeight = Math.max((val / maxWeeklyVal) * 100, 10);

                return (
                  <View key={idx} style={styles.barCol}>
                    {isPeak && (
                      <View style={styles.peakFloatingBadge}>
                        <Text style={styles.peakFloatingText}>{val}%</Text>
                      </View>
                    )}
                    <View style={styles.barTrack}>
                      <View
                        style={[
                          styles.barFill,
                          {
                            height: `${barHeight}%`,
                            backgroundColor: isPeak ? '#2563EB' : '#93C5FD',
                            shadowColor: isPeak ? '#2563EB' : 'transparent',
                            shadowOpacity: isPeak ? 0.35 : 0,
                            shadowRadius: 4,
                          }
                        ]}
                      />
                    </View>
                    <Text style={[styles.dayLabelText, isPeak && styles.dayLabelActive]}>
                      {daysLabels[idx] ? (typeof daysLabels[idx] === 'string' ? daysLabels[idx][0] : daysLabels[idx]) : 'D'}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>

          {/* Performance Benchmark Highlights Strip (real recorded personal bests only) */}
          <View style={styles.highlightsStrip}>
            <View style={styles.highlightPill}>
              <MaterialIcons name="timer" size={14} color="#2563EB" />
              <Text style={styles.highlightText}>
                Sprint: <Text style={styles.highlightBold}>
                  {userPerfs?.thirtyMeterSprint?.bestScore != null
                    ? `${userPerfs.thirtyMeterSprint.bestScore}s`
                    : (userPerfs?.['30mSprintTest']?.bestScore != null ? `${userPerfs['30mSprintTest'].bestScore}s` : '--')}
                </Text>
              </Text>
            </View>

            <View style={styles.highlightPill}>
              <MaterialIcons name="height" size={14} color="#7C3AED" />
              <Text style={styles.highlightText}>
                Vertical: <Text style={styles.highlightBold}>
                  {userPerfs?.verticalJump?.bestScore != null
                    ? `${userPerfs.verticalJump.bestScore}cm`
                    : (userPerfs?.verticalJumpTest?.bestScore != null ? `${userPerfs.verticalJumpTest.bestScore}cm` : '--')}
                </Text>
              </Text>
            </View>

            <View style={styles.highlightPill}>
              <MaterialIcons name="fitness-center" size={14} color="#059669" />
              <Text style={styles.highlightText}>
                Push-Ups: <Text style={styles.highlightBold}>
                  {userPerfs?.pushups?.bestScore != null
                    ? `${userPerfs.pushups.bestScore} reps`
                    : (userPerfs?.pushUps?.bestScore != null
                      ? `${userPerfs.pushUps.bestScore} reps`
                      : (userPerfs?.pushUpsTest?.bestScore != null ? `${userPerfs.pushUpsTest.bestScore} reps` : '--'))}
                </Text>
              </Text>
            </View>
          </View>

          <View style={styles.progressCardFooter}>
            <Text style={styles.progressFooterLink}>
              View Comprehensive Analytics & Benchmarks
            </Text>
            <MaterialIcons name="arrow-forward" size={16} color={colors.primary} />
          </View>
        </TouchableOpacity>
      </ScrollView>

      {/* Persistent Bottom Navigation */}
      <BottomNavBar activeTab="Main" navigation={navigation} />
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
    gap: 10,
  },
  headerTitle: {
    fontFamily: 'Montserrat_800ExtraBold',
    fontWeight: '800',
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: 0.5,
    color: colors.primary,
  },
  nationalBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#0F172A',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.full,
  },
  nationalBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: 'Inter_600SemiBold',
    letterSpacing: 0.5,
  },
  avatarWrapper: {
    padding: 2,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    borderColor: colors.primary,
  },

  /* Greeting Section */
  greetingSection: {
    marginVertical: spacing.sm,
  },
  greetingTitle: {
    ...typography.headlineMd,
    fontSize: 22,
    color: colors.textPrimary,
  },
  greetingSubtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 2,
    fontFamily: 'Inter_400Regular',
  },
  primarySportHighlight: {
    fontWeight: '700',
    color: colors.primary,
  },

  /* Hero Card */
  heroCard: {
    backgroundColor: '#0F172A', // Obsidian Deep Blue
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
  heroGlowCircle: {
    position: 'absolute',
    top: -40,
    right: -40,
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(37, 99, 235, 0.25)',
  },
  heroHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.md,
  },
  heroLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#38BDF8', // Neon Sky Blue
    letterSpacing: 0.8,
    marginBottom: 4,
    fontFamily: 'Inter_600SemiBold',
  },
  heroScoreRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  heroScore: {
    fontSize: 48,
    fontWeight: '800',
    color: '#FFFFFF',
    fontFamily: 'Montserrat_800ExtraBold',
    lineHeight: 52,
  },
  heroScoreMax: {
    fontSize: 18,
    fontWeight: '600',
    color: '#94A3B8',
    marginLeft: 4,
    fontFamily: 'Inter_600SemiBold',
  },
  tierContainer: {
    alignItems: 'flex-end',
    gap: 4,
  },
  tierBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
    borderWidth: 1,
    borderColor: '#F59E0B',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
  },
  tierBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#F59E0B',
    fontFamily: 'Inter_600SemiBold',
  },
  tierSubtext: {
    fontSize: 11,
    color: '#94A3B8',
    fontFamily: 'Inter_500Medium',
  },
  heroMetricsStrip: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: borderRadius.md,
    paddingVertical: 10,
    paddingHorizontal: 14,
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  heroMetricItem: {
    alignItems: 'center',
  },
  heroMetricVal: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
    fontFamily: 'Montserrat_700Bold',
  },
  heroMetricLabel: {
    fontSize: 10,
    color: '#94A3B8',
    marginTop: 2,
    fontFamily: 'Inter_500Medium',
  },
  heroMetricDivider: {
    width: 1,
    height: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
  },

  /* ANIMATED CTA BUTTON */
  ctaWrapper: {
    marginBottom: spacing.md,
  },
  animatedButtonContainer: {
    width: '100%',
  },
  animatedButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#2563EB', // Electric Blue
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: borderRadius.xl,
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 6,
  },
  buttonLeftSection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  buttonIconBubble: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
    fontFamily: 'Montserrat_700Bold',
    letterSpacing: 0.5,
  },
  buttonSubtitle: {
    fontSize: 11,
    color: '#BFDBFE',
    fontFamily: 'Inter_500Medium',
    marginTop: 2,
  },
  buttonArrowCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },



  /* Today's Status Card */
  statusCard: {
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
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  cardHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
    fontFamily: 'Montserrat_700Bold',
  },
  cardHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  detailsLink: {
    fontSize: 12,
    color: colors.primary,
    fontWeight: '600',
    fontFamily: 'Inter_600SemiBold',
  },
  statusGridRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statusTile: {
    flex: 1,
    backgroundColor: colors.surfaceVariant,
    borderRadius: borderRadius.md,
    padding: 10,
    alignItems: 'center',
  },
  statusTileAccent: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  tileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 4,
  },
  tileVal: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.textPrimary,
    fontFamily: 'Montserrat_700Bold',
  },
  tileLabel: {
    fontSize: 10,
    color: colors.textSecondary,
    fontFamily: 'Inter_500Medium',
  },

  /* Recommended Sports Section */
  recommendedSection: {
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
  sportsCardsStack: {
    gap: 10,
  },
  rankedSportCard: {
    flexDirection: 'row',
    backgroundColor: '#F8FAFC',
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    overflow: 'hidden',
    padding: 8,
    gap: 10,
  },
  rankedSportImage: {
    width: 80,
    height: 80,
    justifyContent: 'flex-start',
    padding: 4,
  },
  sportImageOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    borderRadius: borderRadius.md,
  },
  medalPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
    alignSelf: 'flex-start',
    gap: 2,
  },
  medalEmoji: {
    fontSize: 12,
  },
  rankNumber: {
    fontSize: 10,
    fontWeight: '800',
    color: '#0F172A',
    fontFamily: 'Inter_600SemiBold',
  },
  rankedSportContent: {
    flex: 1,
    justifyContent: 'space-between',
  },
  rankedSportTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rankedSportName: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
    fontFamily: 'Montserrat_700Bold',
  },
  matchScorePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
  },
  matchScoreText: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: 'Inter_600SemiBold',
  },
  suitabilityTagline: {
    fontSize: 11,
    color: colors.textSecondary,
    fontFamily: 'Inter_500Medium',
    marginTop: 1,
  },
  sportMatchBarBg: {
    height: 5,
    backgroundColor: colors.outlineVariant,
    borderRadius: 3,
    marginVertical: 4,
    overflow: 'hidden',
  },
  sportMatchBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  sportFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  testsSummaryText: {
    fontSize: 10,
    color: colors.textSecondary,
    fontFamily: 'Inter_500Medium',
  },
  viewTestsLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  viewTestsLinkText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.primary,
    fontFamily: 'Inter_600SemiBold',
  },

  /* Weekly Progress & Chart */
  progressCard: {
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
  trendPillGreen: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.full,
  },
  trendPillGreenText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#059669',
    fontFamily: 'Inter_600SemiBold',
  },
  chartSubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    fontFamily: 'Inter_400Regular',
    marginBottom: spacing.sm,
  },
  chartBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: borderRadius.lg,
    padding: 12,
    marginBottom: spacing.sm,
  },
  chartBarsContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 100,
    paddingTop: 16,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    height: '100%',
    justifyContent: 'flex-end',
  },
  peakFloatingBadge: {
    backgroundColor: '#2563EB',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: borderRadius.sm,
    marginBottom: 4,
  },
  peakFloatingText: {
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
  dayLabelText: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textSecondary,
    fontFamily: 'Inter_500Medium',
    marginTop: 6,
  },
  dayLabelActive: {
    color: '#2563EB',
    fontWeight: '700',
  },
  highlightsStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
    marginBottom: spacing.sm,
  },
  highlightPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surfaceVariant,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: borderRadius.sm,
    justifyContent: 'center',
  },
  highlightText: {
    fontSize: 10,
    color: colors.textSecondary,
    fontFamily: 'Inter_500Medium',
  },
  highlightBold: {
    color: colors.textPrimary,
    fontWeight: '700',
  },
  progressCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
    paddingTop: 10,
  },
  progressFooterLink: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
    fontFamily: 'Inter_600SemiBold',
  },
  emptySportsCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderStyle: 'dashed',
    gap: 6,
  },
  emptySportsTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
    fontFamily: 'Montserrat_700Bold',
  },
  emptySportsSub: {
    fontSize: 12,
    color: colors.textSecondary,
    fontFamily: 'Inter_400Regular',
    textAlign: 'center',
    lineHeight: 18,
  },
});
