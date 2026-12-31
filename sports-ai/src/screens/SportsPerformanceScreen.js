import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Image,
  ImageBackground,
  ActivityIndicator
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import colors from '../theme/colors';
import typography from '../theme/typography';
import { spacing, borderRadius } from '../theme/spacing';
import { useAuth } from '../contexts/AuthContext';
import { getSportsWithTestsAndPerformance } from '../models';
import BottomNavBar from '../components/BottomNavBar';

export default function SportsPerformanceScreen({ route, navigation }) {
  const { currentUser, userProfile, DEFAULT_ATHLETE_AVATAR } = useAuth() || {};
  const avatarUri = userProfile?.photoURL || currentUser?.photoURL || DEFAULT_ATHLETE_AVATAR;
  const athleteGender = (userProfile?.gender || currentUser?.gender || 'male').toLowerCase() === 'female' ? 'female' : 'male';
  const primarySportName = route?.params?.primarySport || userProfile?.primarySport || 'Cricket';

  const [sportsData, setSportsData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState(route?.params?.sportName || '');
  const [activeFilter, setActiveFilter] = useState('all'); // 'all' | 'in_progress' | 'high_match'
  const [expandedSports, setExpandedSports] = useState({});

  useEffect(() => {
    async function loadSportsPerformance() {
      try {
        const data = await getSportsWithTestsAndPerformance(currentUser?.uid, athleteGender);
        setSportsData(data || []);

        // Expand the athlete's primary sport by default, or the first sport
        const initialExpanded = {};
        if (data && data.length > 0) {
          const primaryMatch = data.find(
            s => s.sportName.toLowerCase() === primarySportName.toLowerCase() || s.sportId.toLowerCase() === primarySportName.toLowerCase()
          );
          if (primaryMatch) {
            initialExpanded[primaryMatch.sportId] = true;
          } else {
            initialExpanded[data[0].sportId] = true;
          }
        }
        setExpandedSports(initialExpanded);
      } catch (err) {
        console.warn('[SportsPerformanceScreen] Error loading sports performance data:', err);
      } finally {
        setLoading(false);
      }
    }

    loadSportsPerformance();
  }, [currentUser?.uid, athleteGender, primarySportName]);

  const toggleExpand = (sportId) => {
    setExpandedSports(prev => ({
      ...prev,
      [sportId]: !prev[sportId]
    }));
  };

  // Summary statistics
  const totalSportsCount = sportsData.length;
  const activeSportsCount = useMemo(() => {
    return sportsData.filter(s => s.completedCount > 0).length;
  }, [sportsData]);

  const totalPossibleTestsAcrossAll = useMemo(() => {
    return sportsData.reduce((acc, s) => acc + s.totalTests, 0);
  }, [sportsData]);

  const totalTestsCompletedAcrossAll = useMemo(() => {
    return sportsData.reduce((acc, s) => acc + s.completedCount, 0);
  }, [sportsData]);

  // Filtered sports list
  const filteredSports = useMemo(() => {
    return sportsData.filter(sport => {
      // Search
      if (searchQuery.trim().length > 0) {
        const q = searchQuery.toLowerCase();
        const matchesName = (sport.sportName || '').toLowerCase().includes(q);
        const matchesTests = sport.tests?.some(t => (t.name || '').toLowerCase().includes(q));
        if (!matchesName && !matchesTests) return false;
      }

      // Filter tabs
      if (activeFilter === 'in_progress' && sport.completedCount === 0) return false;
      if (activeFilter === 'high_match' && sport.completionRate < 40) return false;

      return true;
    });
  }, [sportsData, searchQuery, activeFilter]);

  const getTierBadge = (tier) => {
    switch (tier) {
      case 'Excellent':
        return { bg: '#ECFDF5', text: '#059669', border: '#A7F3D0', icon: 'stars' };
      case 'Good':
        return { bg: '#EFF6FF', text: '#2563EB', border: '#BFDBFE', icon: 'thumb-up' };
      case 'Average':
        return { bg: '#FFFBEB', text: '#D97706', border: '#FDE68A', icon: 'remove' };
      default:
        return { bg: '#FEF2F2', text: '#DC2626', border: '#FECACA', icon: 'trending-up' };
    }
  };

  const getSuitabilityColor = (score) => {
    if (score >= 85) return '#059669'; // High emerald
    if (score >= 70) return '#2563EB'; // Blue
    if (score >= 50) return '#D97706'; // Amber
    return '#64748B'; // Muted
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          {navigation?.canGoBack?.() && (
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
              <MaterialIcons name="arrow-back" size={24} color={colors.primary} />
            </TouchableOpacity>
          )}
          <Text style={styles.headerTitle}>Saadhaka</Text>
          <View style={styles.badgeMatrix}>
            <MaterialIcons name="emoji-events" size={14} color="#D97706" />
            <Text style={styles.badgeMatrixText}>SPORTS MATRIX</Text>
          </View>
        </View>
        <TouchableOpacity 
          style={styles.avatarButton} 
          onPress={() => navigation.navigate('Profile')}
          activeOpacity={0.8}
        >
          <Image source={{ uri: avatarUri }} style={styles.avatar} />
        </TouchableOpacity>
      </View>

      <ScrollView 
        style={styles.flex} 
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero Section */}
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View>
              <Text style={styles.heroPreTitle}>TALENT IDENTIFICATION & SPORT READINESS</Text>
              <Text style={styles.heroTitle}>Sports Performance</Text>
            </View>
            <View style={styles.heroIconBox}>
              <MaterialIcons name="sports" size={28} color="#FFFFFF" />
            </View>
          </View>

          <Text style={styles.heroSubtitle}>
            Explore test requirements for Olympic and national sports disciplines. View how much you have performed and your benchmark tiers.
          </Text>

          {/* Quick Stats Grid */}
          <View style={styles.statsGrid}>
            <View style={styles.statBox}>
              <Text style={styles.statVal}>{totalSportsCount}</Text>
              <Text style={styles.statLabel}>Disciplines</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statBox}>
              <Text style={styles.statVal}>{activeSportsCount}</Text>
              <Text style={styles.statLabel}>Active Sports</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statBox}>
              <Text style={styles.statVal}>
                {totalPossibleTestsAcrossAll > 0 
                  ? `${Math.round((totalTestsCompletedAcrossAll / totalPossibleTestsAcrossAll) * 100)}%` 
                  : '0%'}
              </Text>
              <Text style={styles.statLabel}>Coverage</Text>
            </View>
          </View>
        </View>

        {/* Search Bar */}
        <View style={styles.searchContainer}>
          <MaterialIcons name="search" size={20} color={colors.outline} style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search sports (e.g. Cricket, Kabaddi, Athletics)..."
            placeholderTextColor={colors.outline}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')} style={styles.clearBtn}>
              <MaterialIcons name="close" size={18} color={colors.outline} />
            </TouchableOpacity>
          )}
        </View>

        {/* Filter Pills */}
        <View style={styles.filterRow}>
          <TouchableOpacity
            style={[styles.filterPill, activeFilter === 'all' && styles.filterPillActive]}
            onPress={() => setActiveFilter('all')}
          >
            <Text style={[styles.filterPillText, activeFilter === 'all' && styles.filterPillTextActive]}>
              All Sports ({totalSportsCount})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.filterPill, activeFilter === 'in_progress' && styles.filterPillActive]}
            onPress={() => setActiveFilter('in_progress')}
          >
            <Text style={[styles.filterPillText, activeFilter === 'in_progress' && styles.filterPillTextActive]}>
              Tested Sports ({activeSportsCount})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.filterPill, activeFilter === 'high_match' && styles.filterPillActive]}
            onPress={() => setActiveFilter('high_match')}
          >
            <Text style={[styles.filterPillText, activeFilter === 'high_match' && styles.filterPillTextActive]}>
              High Match (&gt;40%)
            </Text>
          </TouchableOpacity>
        </View>

        {/* Loading */}
        {loading && (
          <View style={styles.loaderContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loaderText}>Calculating sports performance matrix...</Text>
          </View>
        )}

        {/* Empty State */}
        {!loading && filteredSports.length === 0 && (
          <View style={styles.emptyContainer}>
            <MaterialIcons name="sports-tennis" size={48} color={colors.outline} />
            <Text style={styles.emptyTitle}>No Sports Found</Text>
            <Text style={styles.emptyText}>
              No sports match your filter. Reset filters to see all available sports.
            </Text>
            <TouchableOpacity
              style={styles.resetButton}
              onPress={() => {
                setSearchQuery('');
                setActiveFilter('all');
              }}
            >
              <Text style={styles.resetButtonText}>Reset Filters</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Sports Cards List with Tests Under Each */}
        {!loading && (
          <View style={styles.sportsList}>
            {filteredSports.map((sport) => {
              const isExpanded = Boolean(expandedSports[sport.sportId]);
              const isPrimary = sport.sportName.toLowerCase() === primarySportName.toLowerCase();
              const suitabilityColor = getSuitabilityColor(sport.suitabilityScore);

              return (
                <View key={sport.sportId} style={styles.sportCard}>
                  {/* Sport Card Hero Header */}
                  <TouchableOpacity
                    style={styles.sportHeaderTouch}
                    activeOpacity={0.9}
                    onPress={() => toggleExpand(sport.sportId)}
                  >
                    <ImageBackground
                      source={{ uri: sport.image }}
                      style={styles.sportBanner}
                      imageStyle={styles.sportBannerImage}
                    >
                      <View style={styles.sportBannerOverlay} />

                      {/* Header Top: Badges */}
                      <View style={styles.bannerTopRow}>
                        <View style={styles.sportIconPill}>
                          <MaterialIcons name={sport.icon} size={18} color="#FFFFFF" />
                          <Text style={styles.sportIconPillText}>{sport.sportName}</Text>
                        </View>

                        {isPrimary && (
                          <View style={styles.primaryPill}>
                            <MaterialIcons name="star" size={14} color="#D97706" />
                            <Text style={styles.primaryPillText}>PRIMARY SPORT</Text>
                          </View>
                        )}
                      </View>

                      {/* Header Bottom: Score & Expand chevron */}
                      <View style={styles.bannerBottomRow}>
                        <View>
                          <Text style={styles.suitabilityLabel}>TALENT SUITABILITY</Text>
                          <Text style={[styles.suitabilityScore, { color: '#FFFFFF' }]}>
                            {sport.suitabilityScore}% Match
                          </Text>
                        </View>

                        <View style={styles.expandChevronBox}>
                          <Text style={styles.expandLabel}>
                            {isExpanded ? 'Hide Tests' : 'View Tests'}
                          </Text>
                          <MaterialIcons
                            name={isExpanded ? 'expand-less' : 'expand-more'}
                            size={24}
                            color="#FFFFFF"
                          />
                        </View>
                      </View>
                    </ImageBackground>

                    {/* Progress Bar Row */}
                    <View style={styles.progressSummaryRow}>
                      <View style={styles.progressTextRow}>
                        <Text style={styles.progressLabel}>
                          Tests Performed: <Text style={styles.progressBold}>{sport.completedCount} / {sport.totalTests}</Text>
                        </Text>
                        <Text style={[styles.progressPercent, { color: suitabilityColor }]}>
                          {sport.completionRate}% Done
                        </Text>
                      </View>

                      <View style={styles.progressBarBackground}>
                        <View
                          style={[
                            styles.progressBarFill,
                            {
                              width: `${Math.max(sport.completionRate, 3)}%`,
                              backgroundColor: sport.completionRate > 0 ? suitabilityColor : colors.outlineVariant
                            }
                          ]}
                        />
                      </View>
                    </View>
                  </TouchableOpacity>

                  {/* Expanded Section: Tests Under This Sport */}
                  {isExpanded && (
                    <View style={styles.testsContainer}>
                      <View style={styles.testsSectionHeader}>
                        <MaterialIcons name="playlist-add-check" size={18} color={colors.primary} />
                        <Text style={styles.testsSectionTitle}>
                          Required Tests for {sport.sportName}
                        </Text>
                      </View>

                      <View style={styles.testsList}>
                        {sport.tests.map((test, idx) => {
                          const perf = test.performance;
                          const hasPerformed = Boolean(perf && perf.performed);
                          const tierStyle = hasPerformed ? getTierBadge(perf.tier) : null;

                          return (
                            <View key={`${sport.sportId}-${test.id}-${idx}`} style={styles.testItemCard}>
                              {/* Left Status Icon */}
                              <View style={styles.testStatusIconBox}>
                                {hasPerformed ? (
                                  <MaterialIcons name="check-circle" size={24} color={colors.success} />
                                ) : (
                                  <MaterialIcons name="radio-button-unchecked" size={24} color={colors.outline} />
                                )}
                              </View>

                              {/* Test Info & Performance Details */}
                              <View style={styles.testMainContent}>
                                <View style={styles.testTopLine}>
                                  <Text style={styles.testItemName}>{test.name}</Text>
                                  <View style={styles.catMiniBadge}>
                                    <Text style={styles.catMiniBadgeText}>
                                      {(test.category || 'Fitness').toUpperCase()}
                                    </Text>
                                  </View>
                                </View>

                                {/* Performance Result or Benchmark Target */}
                                {hasPerformed ? (
                                  <View style={styles.performedStatsRow}>
                                    <View style={styles.scorePill}>
                                      <Text style={styles.scorePillLabel}>Best:</Text>
                                      <Text style={styles.scorePillVal}>
                                        {perf.bestScore} {perf.unit}
                                      </Text>
                                    </View>

                                    <View style={[styles.tierBadge, { backgroundColor: tierStyle.bg, borderColor: tierStyle.border }]}>
                                      <MaterialIcons name={tierStyle.icon} size={12} color={tierStyle.text} />
                                      <Text style={[styles.tierBadgeText, { color: tierStyle.text }]}>
                                        {perf.tier}
                                      </Text>
                                    </View>

                                    <Text style={styles.attemptsMiniText}>
                                      {perf.attempts} trial{perf.attempts !== 1 ? 's' : ''}
                                    </Text>
                                  </View>
                                ) : (
                                  <View style={styles.targetRow}>
                                    <Text style={styles.targetText}>
                                      Benchmark: Excellent{' '}
                                      <Text style={styles.targetBold}>
                                        {test.benchmarkExcellent !== undefined && test.benchmarkExcellent !== null
                                          ? `${test.benchmarkDirection === 'lower_is_better' ? '≤' : '≥'} ${test.benchmarkExcellent} ${test.benchmarkUnit || ''}`
                                          : 'Standard Benchmark'}
                                      </Text>
                                    </Text>
                                  </View>
                                )}
                              </View>

                              {/* Quick CTA Button: Retake or Perform Test */}
                              <TouchableOpacity
                                style={[
                                  styles.quickTestBtn,
                                  hasPerformed ? styles.retakeBtn : styles.startTestBtn
                                ]}
                                activeOpacity={0.8}
                                onPress={() =>
                                  navigation.navigate('TestInstructions', {
                                    testId: test.id,
                                    testName: test.name,
                                    sportId: sport.sportId
                                  })
                                }
                              >
                                <Text
                                  style={[
                                    styles.quickTestBtnText,
                                    hasPerformed ? styles.retakeBtnText : styles.startTestBtnText
                                  ]}
                                >
                                  {hasPerformed ? 'Retake' : 'Perform'}
                                </Text>
                                <MaterialIcons
                                  name="chevron-right"
                                  size={16}
                                  color={hasPerformed ? colors.primary : '#FFFFFF'}
                                />
                              </TouchableOpacity>
                            </View>
                          );
                        })}
                      </View>
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Persistent Bottom Navigation */}
      <BottomNavBar activeTab="SportsPerformance" navigation={navigation} />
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
    paddingTop: spacing.sm,
    paddingBottom: 110, // Give room for BottomNavBar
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
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  backButton: {
    padding: 4,
    marginRight: 2,
  },
  headerTitle: {
    ...typography.brandTitle,
    color: colors.primary,
  },
  badgeMatrix: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.full,
  },
  badgeMatrixText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#D97706',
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

  /* Hero Card */
  heroCard: {
    backgroundColor: '#0F172A', // Obsidian Slate
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginTop: spacing.sm,
    marginBottom: spacing.md,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  heroPreTitle: {
    fontSize: 10,
    fontWeight: '700',
    color: '#38BDF8', // Cyan 400
    letterSpacing: 0.8,
    marginBottom: 2,
    fontFamily: 'Inter_600SemiBold',
  },
  heroTitle: {
    ...typography.headlineMd,
    color: '#FFFFFF',
  },
  heroIconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroSubtitle: {
    ...typography.bodyMd,
    fontSize: 13,
    color: '#94A3B8',
    lineHeight: 18,
    marginTop: 6,
    marginBottom: spacing.md,
  },
  statsGrid: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: borderRadius.md,
    paddingVertical: 10,
    paddingHorizontal: 12,
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  statBox: {
    alignItems: 'center',
  },
  statVal: {
    fontSize: 18,
    fontWeight: '800',
    color: '#FFFFFF',
    fontFamily: 'Montserrat_800ExtraBold',
  },
  statLabel: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 1,
    fontFamily: 'Inter_500Medium',
  },
  statDivider: {
    width: 1,
    height: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
  },

  /* Search Container */
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
    marginBottom: spacing.sm,
    height: 48,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    ...typography.bodyMd,
    fontSize: 14,
    color: colors.textPrimary,
  },
  clearBtn: {
    padding: 4,
  },

  /* Filter Row */
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: spacing.md,
  },
  filterPill: {
    flex: 1,
    paddingVertical: 7,
    alignItems: 'center',
    borderRadius: borderRadius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  filterPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
    fontFamily: 'Inter_600SemiBold',
  },
  filterPillTextActive: {
    color: '#FFFFFF',
  },

  /* Sports List & Cards */
  sportsList: {
    gap: spacing.md,
  },
  sportCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  sportHeaderTouch: {
    overflow: 'hidden',
  },
  sportBanner: {
    height: 120,
    justifyContent: 'space-between',
    padding: spacing.sm,
  },
  sportBannerImage: {
    borderTopLeftRadius: borderRadius.xl,
    borderTopRightRadius: borderRadius.xl,
  },
  sportBannerOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
  },
  bannerTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sportIconPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
  },
  sportIconPillText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
    fontFamily: 'Inter_600SemiBold',
  },
  primaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.full,
  },
  primaryPillText: {
    color: '#B45309',
    fontWeight: '700',
    fontSize: 10,
    fontFamily: 'Inter_600SemiBold',
  },
  bannerBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  suitabilityLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 0.5,
    fontFamily: 'Inter_600SemiBold',
  },
  suitabilityScore: {
    fontSize: 18,
    fontWeight: '800',
    fontFamily: 'Montserrat_700Bold',
  },
  expandChevronBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
  },
  expandLabel: {
    fontSize: 11,
    color: '#FFFFFF',
    fontWeight: '600',
    fontFamily: 'Inter_600SemiBold',
  },

  /* Progress Summary Bar Row */
  progressSummaryRow: {
    padding: spacing.sm,
    backgroundColor: colors.surface,
  },
  progressTextRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  progressLabel: {
    fontSize: 12,
    color: colors.textSecondary,
    fontFamily: 'Inter_500Medium',
  },
  progressBold: {
    fontWeight: '700',
    color: colors.textPrimary,
  },
  progressPercent: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: 'Inter_600SemiBold',
  },
  progressBarBackground: {
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.surfaceVariant,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 4,
  },

  /* Tests Under Sport Container */
  testsContainer: {
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
    backgroundColor: '#F8FAFC',
    padding: spacing.sm,
  },
  testsSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: spacing.sm,
  },
  testsSectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
    fontFamily: 'Inter_600SemiBold',
  },
  testsList: {
    gap: 8,
  },
  testItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: 10,
    gap: 10,
  },
  testStatusIconBox: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  testMainContent: {
    flex: 1,
  },
  testTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  testItemName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
    fontFamily: 'Inter_600SemiBold',
    flex: 1,
  },
  catMiniBadge: {
    backgroundColor: colors.surfaceVariant,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: borderRadius.sm,
    marginLeft: 6,
  },
  catMiniBadgeText: {
    fontSize: 9,
    fontWeight: '600',
    color: colors.textSecondary,
    fontFamily: 'Inter_500Medium',
  },

  /* Performed stats row */
  performedStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  scorePill: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 3,
  },
  scorePillLabel: {
    fontSize: 10,
    color: colors.textSecondary,
    fontFamily: 'Inter_500Medium',
  },
  scorePillVal: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.textPrimary,
    fontFamily: 'Montserrat_700Bold',
  },
  tierBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
    borderWidth: 1,
  },
  tierBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    fontFamily: 'Inter_600SemiBold',
  },
  attemptsMiniText: {
    fontSize: 10,
    color: colors.textSecondary,
    fontFamily: 'Inter_500Medium',
  },

  /* Target row */
  targetRow: {
    marginTop: 2,
  },
  targetText: {
    fontSize: 11,
    color: colors.textSecondary,
    fontFamily: 'Inter_500Medium',
  },
  targetBold: {
    color: colors.textPrimary,
    fontWeight: '600',
  },

  /* Quick CTA button */
  quickTestBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: borderRadius.md,
  },
  startTestBtn: {
    backgroundColor: colors.primary,
  },
  retakeBtn: {
    backgroundColor: colors.primaryContainer,
  },
  quickTestBtnText: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: 'Inter_600SemiBold',
  },
  startTestBtnText: {
    color: '#FFFFFF',
  },
  retakeBtnText: {
    color: colors.primary,
  },

  /* Empty & Loading */
  loaderContainer: {
    padding: 40,
    alignItems: 'center',
  },
  loaderText: {
    marginTop: 10,
    fontSize: 13,
    color: colors.textSecondary,
  },
  emptyContainer: {
    padding: 40,
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    marginTop: 10,
  },
  emptyTitle: {
    ...typography.headlineMd,
    fontSize: 18,
    color: colors.textPrimary,
    marginTop: 12,
    marginBottom: 6,
  },
  emptyText: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 16,
  },
  resetButton: {
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: borderRadius.md,
  },
  resetButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
});
