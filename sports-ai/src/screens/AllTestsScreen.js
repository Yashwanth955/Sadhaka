import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Image,
  ActivityIndicator
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import colors from '../theme/colors';
import typography from '../theme/typography';
import { spacing, borderRadius } from '../theme/spacing';
import { useAuth } from '../contexts/AuthContext';
import { getTestsFromLocalDb, getUserTestPerformances, formatGenderBenchmark } from '../models';
import testDefinitionsData from '../data/testDefinitionsData.json';
import BottomNavBar from '../components/BottomNavBar';

const CATEGORIES = [
  'All',
  'Speed',
  'Agility',
  'Power',
  'Strength',
  'Core',
  'Balance',
  'Mobility',
  'Endurance',
  'Anthropometrics',
  'Health'
];

export default function AllTestsScreen({ route, navigation }) {
  const { currentUser, userProfile, DEFAULT_ATHLETE_AVATAR } = useAuth() || {};
  const avatarUri = userProfile?.photoURL || currentUser?.photoURL || DEFAULT_ATHLETE_AVATAR;
  const athleteGender = (userProfile?.gender || currentUser?.gender || 'male').toLowerCase() === 'female' ? 'female' : 'male';

  const [tests, setTests] = useState([]);
  const [performances, setPerformances] = useState({});
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState(route?.params?.sportName || '');
  const [selectedCategory, setSelectedCategory] = useState(route?.params?.category || 'All');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'completed' | 'pending'

  useEffect(() => {
    async function loadAllTestsData() {
      try {
        const [localTests, userPerfs] = await Promise.all([
          getTestsFromLocalDb(),
          getUserTestPerformances(currentUser?.uid, athleteGender)
        ]);

        let testList = [];
        if (localTests && localTests.length > 0) {
          testList = localTests;
        } else {
          // Fallback to static JSON definition if local DB hasn't synced yet
          testList = Object.values(testDefinitionsData);
        }

        // Sort tests: completed first or category-wise
        setTests(testList);
        setPerformances(userPerfs || {});
      } catch (err) {
        console.warn('[AllTestsScreen] Error loading tests from DB:', err);
        setTests(Object.values(testDefinitionsData));
      } finally {
        setLoading(false);
      }
    }

    loadAllTestsData();
  }, [currentUser?.uid, athleteGender]);

  // Compute test summary metrics
  const totalCount = tests.length;
  const completedCount = useMemo(() => {
    return tests.filter(t => performances[t.id]?.performed).length;
  }, [tests, performances]);

  const aiTrackedCount = useMemo(() => {
    return tests.filter(t => t.detectionMethod !== 'manual_entry').length;
  }, [tests]);

  // Filtered test list
  const filteredTests = useMemo(() => {
    return tests.filter(test => {
      // Category filter
      if (selectedCategory !== 'All' && test.category?.toLowerCase() !== selectedCategory.toLowerCase()) {
        return false;
      }

      // Status filter
      const isPerformed = Boolean(performances[test.id]?.performed);
      if (statusFilter === 'completed' && !isPerformed) return false;
      if (statusFilter === 'pending' && isPerformed) return false;

      // Search query
      if (searchQuery.trim().length > 0) {
        const query = searchQuery.toLowerCase();
        const matchesName = (test.name || '').toLowerCase().includes(query);
        const matchesCat = (test.category || '').toLowerCase().includes(query);
        const matchesDesc = (test.shortDescription || '').toLowerCase().includes(query);
        if (!matchesName && !matchesCat && !matchesDesc) return false;
      }

      return true;
    });
  }, [tests, performances, selectedCategory, statusFilter, searchQuery]);

  const getCategoryColor = (category) => {
    switch ((category || '').toLowerCase()) {
      case 'speed': return '#2563EB';
      case 'agility': return '#D97706';
      case 'power': return '#7C3AED';
      case 'strength': return '#DC2626';
      case 'core': return '#059669';
      case 'balance': return '#0284C7';
      case 'mobility': return '#4F46E5';
      case 'endurance': return '#EA580C';
      case 'anthropometrics': return '#0D9488';
      case 'health': return '#16A34A';
      default: return colors.primary;
    }
  };

  const getTierColor = (tier) => {
    switch (tier) {
      case 'Excellent': return { bg: '#ECFDF5', text: '#059669', border: '#A7F3D0' };
      case 'Good': return { bg: '#EFF6FF', text: '#2563EB', border: '#BFDBFE' };
      case 'Average': return { bg: '#FFFBEB', text: '#D97706', border: '#FDE68A' };
      default: return { bg: '#FEF2F2', text: '#DC2626', border: '#FECACA' };
    }
  };

  const getMethodBadge = (method) => {
    switch (method) {
      case 'timed_crossing':
      case 'timed_best_attempt':
      case 'open_ended_reps':
      case 'timed_reps':
      case 'timed_hold':
      case 'fall_count_fixed':
        return { label: 'Full AI Pose', icon: 'camera-alt', color: '#0284C7', bg: '#E0F2FE' };
      case 'timed_reaction':
        return { label: 'Screen Reaction', icon: 'touch-app', color: '#7C3AED', bg: '#EDE9FE' };
      case 'manual_entry':
        return { label: 'Manual Entry', icon: 'edit', color: '#64748B', bg: '#F1F5F9' };
      default:
        return { label: 'AI Assisted', icon: 'auto-awesome', color: '#2563EB', bg: '#EFF6FF' };
    }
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
          <View style={styles.badgeKhel}>
            <MaterialIcons name="verified" size={14} color={colors.primary} />
            <Text style={styles.badgeKhelText}>NATIONAL BATTERY</Text>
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
              <Text style={styles.heroPreTitle}>TALENT IDENTIFICATION BATTERY</Text>
              <Text style={styles.heroTitle}>All Fitness Tests</Text>
            </View>
            <View style={styles.heroIconBox}>
              <MaterialIcons name="fitness-center" size={28} color="#FFFFFF" />
            </View>
          </View>
          <Text style={styles.heroSubtitle}>
            Standardized National Assessment Battery. AI vision tracks posture, reps, jump displacement, and speed.
          </Text>

          {/* Key metrics counters */}
          <View style={styles.metricsRow}>
            <View style={styles.metricItem}>
              <Text style={styles.metricVal}>{totalCount}</Text>
              <Text style={styles.metricLabel}>Total Tests</Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.metricItem}>
              <Text style={styles.metricVal}>{completedCount}</Text>
              <Text style={styles.metricLabel}>Completed</Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.metricItem}>
              <Text style={styles.metricVal}>{aiTrackedCount}</Text>
              <Text style={styles.metricLabel}>AI Camera</Text>
            </View>
          </View>
        </View>

        {/* Search Bar */}
        <View style={styles.searchContainer}>
          <MaterialIcons name="search" size={20} color={colors.outline} style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search test name (e.g. Sprint, Squats, Jump)..."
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

        {/* Status Filter Tabs (All / Completed / Pending) */}
        <View style={styles.statusTabsRow}>
          <TouchableOpacity
            style={[styles.statusTab, statusFilter === 'all' && styles.statusTabActive]}
            onPress={() => setStatusFilter('all')}
          >
            <Text style={[styles.statusTabText, statusFilter === 'all' && styles.statusTabTextActive]}>
              All ({totalCount})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.statusTab, statusFilter === 'completed' && styles.statusTabActive]}
            onPress={() => setStatusFilter('completed')}
          >
            <Text style={[styles.statusTabText, statusFilter === 'completed' && styles.statusTabTextActive]}>
              Completed ({completedCount})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.statusTab, statusFilter === 'pending' && styles.statusTabActive]}
            onPress={() => setStatusFilter('pending')}
          >
            <Text style={[styles.statusTabText, statusFilter === 'pending' && styles.statusTabTextActive]}>
              Pending ({totalCount - completedCount})
            </Text>
          </TouchableOpacity>
        </View>

        {/* Category Filter Pills (Horizontal Scroll) */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryScroll}
        >
          {CATEGORIES.map((cat) => {
            const isSelected = selectedCategory === cat;
            return (
              <TouchableOpacity
                key={cat}
                style={[styles.categoryPill, isSelected && styles.categoryPillSelected]}
                onPress={() => setSelectedCategory(cat)}
                activeOpacity={0.7}
              >
                <Text style={[styles.categoryPillText, isSelected && styles.categoryPillTextSelected]}>
                  {cat}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Section Heading & Result Count */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            {selectedCategory === 'All' ? 'Available Tests' : `${selectedCategory} Tests`}
          </Text>
          <Text style={styles.sectionCount}>
            Showing {filteredTests.length} test{filteredTests.length !== 1 ? 's' : ''}
          </Text>
        </View>

        {/* Loading Indicator */}
        {loading && (
          <View style={styles.loaderContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loaderText}>Loading tests catalog...</Text>
          </View>
        )}

        {/* Empty State */}
        {!loading && filteredTests.length === 0 && (
          <View style={styles.emptyContainer}>
            <MaterialIcons name="search-off" size={48} color={colors.outline} />
            <Text style={styles.emptyTitle}>No Tests Found</Text>
            <Text style={styles.emptyText}>
              No tests match your current search criteria. Try selecting another category or clearing your search.
            </Text>
            <TouchableOpacity
              style={styles.resetButton}
              onPress={() => {
                setSearchQuery('');
                setSelectedCategory('All');
                setStatusFilter('all');
              }}
            >
              <Text style={styles.resetButtonText}>Reset Filters</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Test Cards List */}
        {!loading && (
          <View style={styles.listContainer}>
            {filteredTests.map((test) => {
              const catColor = getCategoryColor(test.category);
              const methodConfig = getMethodBadge(test.detectionMethod);
              const perf = performances[test.id];
              const isPerformed = Boolean(perf && perf.performed);
              const tierStyle = isPerformed ? getTierColor(perf.tier) : null;
              const benchmarks = formatGenderBenchmark(test, athleteGender);
              const isComingSoon = test.implementationStatus === 'coming_soon';

              return (
                <TouchableOpacity
                  key={test.id}
                  style={styles.testCard}
                  activeOpacity={0.92}
                  disabled={isComingSoon}
                  onPress={() =>
                    navigation.navigate('TestInstructions', {
                      testId: test.id,
                      testName: test.name,
                      gender: athleteGender,
                    })
                  }
                >
                  {/* Left Color Accent Bar */}
                  <View style={[styles.cardAccent, { backgroundColor: catColor }]} />

                  <View style={styles.cardMain}>
                    {/* Tags row: Category & Detection Mode */}
                    <View style={styles.tagRow}>
                      <View style={[styles.catBadge, { backgroundColor: `${catColor}15` }]}>
                        <Text style={[styles.catBadgeText, { color: catColor }]}>
                          {(test.category || 'Fitness').toUpperCase()}
                        </Text>
                      </View>

                      <View style={[styles.methodBadge, { backgroundColor: methodConfig.bg }]}>
                        <MaterialIcons name={methodConfig.icon} size={13} color={methodConfig.color} />
                        <Text style={[styles.methodBadgeText, { color: methodConfig.color }]}>
                          {methodConfig.label}
                        </Text>
                      </View>
                    </View>

                    {/* Test Title & Description */}
                    <Text style={styles.testTitle}>{test.name}</Text>
                    <Text style={styles.testDescription} numberOfLines={2}>
                      {test.shortDescription || `AI evaluates ${test.category?.toLowerCase() || ''} performance.`}
                    </Text>

                    {/* Benchmark Standards Strip */}
                    {benchmarks && (
                      <View style={styles.benchmarkStrip}>
                        <View style={styles.benchmarkItem}>
                          <Text style={styles.benchLabel}>Excellent</Text>
                          <Text style={styles.benchVal}>{benchmarks.excellent}</Text>
                        </View>
                        <View style={styles.benchDivider} />
                        <View style={styles.benchmarkItem}>
                          <Text style={styles.benchLabel}>Good</Text>
                          <Text style={styles.benchVal}>{benchmarks.good}</Text>
                        </View>
                        <View style={styles.benchDivider} />
                        <View style={styles.benchmarkItem}>
                          <Text style={styles.benchLabel}>Average</Text>
                          <Text style={styles.benchVal}>{benchmarks.average}</Text>
                        </View>
                      </View>
                    )}

                    {/* Performance Status Box */}
                    {isPerformed ? (
                      <View style={[styles.perfBox, { backgroundColor: tierStyle.bg, borderColor: tierStyle.border }]}>
                        <View style={styles.perfBoxLeft}>
                          <MaterialIcons name="emoji-events" size={18} color={tierStyle.text} />
                          <View>
                            <Text style={styles.perfLabel}>Your Best Score</Text>
                            <Text style={[styles.perfScore, { color: tierStyle.text }]}>
                              {perf.bestScore} {perf.unit}
                            </Text>
                          </View>
                        </View>
                        <View style={styles.perfBoxRight}>
                          <View style={[styles.tierPill, { backgroundColor: tierStyle.text }]}>
                            <Text style={styles.tierPillText}>{perf.tier}</Text>
                          </View>
                          <Text style={styles.attemptsText}>{perf.attempts} trial{perf.attempts !== 1 ? 's' : ''}</Text>
                        </View>
                      </View>
                    ) : (
                      <View style={styles.pendingBox}>
                        <MaterialIcons name="info-outline" size={16} color={colors.outline} />
                        <Text style={styles.pendingText}>Not tested yet • Benchmark ready</Text>
                      </View>
                    )}

                    {/* Action Footer */}
                    <View style={styles.cardFooter}>
                      <TouchableOpacity
                        style={[styles.actionButton, isComingSoon && styles.disabledButton]}
                        disabled={isComingSoon}
                        activeOpacity={0.8}
                        onPress={() =>
                          navigation.navigate('TestInstructions', {
                            testId: test.id,
                            testName: test.name,
                            gender: athleteGender
                          })
                        }
                      >
                        <Text style={[styles.actionButtonText, isComingSoon && styles.disabledButtonText]}>
                          {isComingSoon
                            ? 'Coming Soon'
                            : isPerformed
                            ? 'Retake Assessment'
                            : 'Start Assessment'}
                        </Text>
                        {!isComingSoon && (
                          <MaterialIcons name="arrow-forward" size={16} color={colors.onPrimary} />
                        )}
                      </TouchableOpacity>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Persistent Bottom Navigation */}
      <BottomNavBar activeTab="AllTests" navigation={navigation} />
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
  badgeKhel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.full,
  },
  badgeKhelText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.primary,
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

  /* Hero Section */
  heroCard: {
    backgroundColor: '#1E3A8A', // Deep Olympic Blue
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginTop: spacing.sm,
    marginBottom: spacing.md,
    shadowColor: '#1E3A8A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 4,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  heroPreTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#93C5FD',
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
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroSubtitle: {
    ...typography.bodyMd,
    fontSize: 13,
    color: '#E0E7FF',
    lineHeight: 18,
    marginTop: 6,
    marginBottom: spacing.md,
  },
  metricsRow: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: borderRadius.md,
    paddingVertical: 10,
    paddingHorizontal: 12,
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  metricItem: {
    alignItems: 'center',
  },
  metricVal: {
    fontSize: 18,
    fontWeight: '800',
    color: '#FFFFFF',
    fontFamily: 'Montserrat_800ExtraBold',
  },
  metricLabel: {
    fontSize: 11,
    color: '#BFDBFE',
    marginTop: 1,
    fontFamily: 'Inter_500Medium',
  },
  metricDivider: {
    width: 1,
    height: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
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

  /* Status Filter Tabs */
  statusTabsRow: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceVariant,
    borderRadius: borderRadius.md,
    padding: 4,
    marginBottom: spacing.sm,
  },
  statusTab: {
    flex: 1,
    paddingVertical: 7,
    alignItems: 'center',
    borderRadius: borderRadius.sm,
  },
  statusTabActive: {
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 2,
  },
  statusTabText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    fontFamily: 'Inter_600SemiBold',
  },
  statusTabTextActive: {
    color: colors.primary,
  },

  /* Category Filter Scroll */
  categoryScroll: {
    flexDirection: 'row',
    gap: 8,
    paddingBottom: spacing.sm,
  },
  categoryPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  categoryPillSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  categoryPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    fontFamily: 'Inter_600SemiBold',
  },
  categoryPillTextSelected: {
    color: '#FFFFFF',
  },

  /* Section Header */
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    ...typography.headlineMd,
    fontSize: 18,
    color: colors.textPrimary,
  },
  sectionCount: {
    fontSize: 12,
    color: colors.textSecondary,
    fontFamily: 'Inter_500Medium',
  },

  /* Test Cards */
  listContainer: {
    gap: spacing.sm,
  },
  testCard: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  cardAccent: {
    width: 6,
  },
  cardMain: {
    flex: 1,
    padding: spacing.sm,
  },
  tagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  catBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: borderRadius.sm,
  },
  catBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    fontFamily: 'Inter_600SemiBold',
    letterSpacing: 0.5,
  },
  methodBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: borderRadius.sm,
  },
  methodBadgeText: {
    fontSize: 10,
    fontWeight: '600',
    fontFamily: 'Inter_500Medium',
  },
  testTitle: {
    ...typography.headlineMd,
    fontSize: 17,
    color: colors.textPrimary,
    marginBottom: 4,
  },
  testDescription: {
    ...typography.bodyMd,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
    marginBottom: 10,
  },

  /* Benchmark Strip */
  benchmarkStrip: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceVariant,
    borderRadius: borderRadius.sm,
    paddingVertical: 6,
    paddingHorizontal: 8,
    marginBottom: 10,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  benchmarkItem: {
    flex: 1,
    alignItems: 'center',
  },
  benchLabel: {
    fontSize: 10,
    color: colors.textSecondary,
    fontFamily: 'Inter_500Medium',
  },
  benchVal: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textPrimary,
    fontFamily: 'Inter_600SemiBold',
    marginTop: 1,
  },
  benchDivider: {
    width: 1,
    height: 18,
    backgroundColor: colors.outlineVariant,
  },

  /* Performance Box */
  perfBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: 10,
    marginBottom: 10,
  },
  perfBoxLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  perfLabel: {
    fontSize: 10,
    color: colors.textSecondary,
    fontFamily: 'Inter_500Medium',
  },
  perfScore: {
    fontSize: 15,
    fontWeight: '800',
    fontFamily: 'Montserrat_700Bold',
  },
  perfBoxRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  tierPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
  },
  tierPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: 'Inter_600SemiBold',
  },
  attemptsText: {
    fontSize: 10,
    color: colors.textSecondary,
    fontFamily: 'Inter_500Medium',
  },

  /* Pending Box */
  pendingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F8FAFC',
    borderRadius: borderRadius.sm,
    padding: 8,
    marginBottom: 10,
  },
  pendingText: {
    fontSize: 11,
    color: colors.textSecondary,
    fontFamily: 'Inter_500Medium',
  },

  /* Footer & Action Button */
  cardFooter: {
    marginTop: 2,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingVertical: 10,
    borderRadius: borderRadius.md,
  },
  actionButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.onPrimary,
    fontFamily: 'Inter_600SemiBold',
  },
  disabledButton: {
    backgroundColor: colors.outlineVariant,
  },
  disabledButtonText: {
    color: colors.outline,
  },

  /* Empty & Loading States */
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
