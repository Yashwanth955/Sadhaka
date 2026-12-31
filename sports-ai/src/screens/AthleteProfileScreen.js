import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  ImageBackground
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import colors from '../theme/colors';
import typography from '../theme/typography';
import { spacing, borderRadius } from '../theme/spacing';
import { useAuth } from '../contexts/AuthContext';
import BottomNavBar from '../components/BottomNavBar';
import { db } from '../config/firebase';
import { doc, getDoc } from 'firebase/firestore';
import {
  getUserProfileFromDb,
  getUserProgressMetrics,
  getUserTestPerformances,
  getSportsWithTestsAndPerformance,
  MOCK_USER_ID
} from '../models';
import AsyncStorage from '@react-native-async-storage/async-storage';

function calculateAge(dobString) {
  if (!dobString) return '17';
  const today = new Date();
  const birthDate = new Date(dobString);
  if (isNaN(birthDate.getTime())) return '17';
  let age = today.getFullYear() - birthDate.getFullYear();
  const m = today.getMonth() - birthDate.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }
  return age.toString();
}

export default function AthleteProfileScreen({ navigation }) {
  const { currentUser, userProfile, logout, DEFAULT_ATHLETE_AVATAR } = useAuth();
  const [userData, setUserData] = useState(null);
  const [dbMetrics, setDbMetrics] = useState(null);
  const [dbProfile, setDbProfile] = useState(null);
  const [userPerfs, setUserPerfs] = useState({});
  const [sportsData, setSportsData] = useState([]);
  const [isGovVerified, setIsGovVerified] = useState(false); // Never default to verified without server confirmation

  const avatarUri = userProfile?.photoURL || currentUser?.photoURL || DEFAULT_ATHLETE_AVATAR;
  const isMockUser = currentUser?.uid === MOCK_USER_ID;

  const displayName = userProfile?.fullName || currentUser?.displayName || dbProfile?.fullName || dbProfile?.name || userData?.fullName || userData?.name || (isMockUser ? 'Aarav Sharma' : 'Athlete');
  const displayAge = (userProfile?.age !== undefined && userProfile?.age !== null)
    ? String(userProfile.age)
    : (dbProfile?.age !== undefined && dbProfile?.age !== null
      ? String(dbProfile.age)
      : (userData?.dob || userProfile?.dob
        ? calculateAge(userData?.dob || userProfile?.dob)
        : (isMockUser ? '17' : '--')));
  const rawWeight = userProfile?.weight ?? dbProfile?.weight ?? userData?.weight;
  const displayWeight = (rawWeight !== undefined && rawWeight !== null) ? String(rawWeight) : (isMockUser ? '64' : '--');
  const rawHeight = userProfile?.height ?? dbProfile?.height ?? userData?.height;
  const displayHeight = (rawHeight !== undefined && rawHeight !== null) ? String(rawHeight) : (isMockUser ? '172' : '--');
  const displaySport = userProfile?.primarySport || dbProfile?.primarySport || userData?.primarySport || 'Cricket';
  const displayEmail = userProfile?.email || currentUser?.email || dbProfile?.email || userData?.email || (isMockUser ? 'aarav.sharma@sportsai.in' : '');

  // Calculate BMI
  const bmiVal = React.useMemo(() => {
    const h = parseFloat(displayHeight);
    const w = parseFloat(displayWeight);
    if (!isNaN(h) && !isNaN(w) && h > 0) {
      const meters = h / 100;
      return (w / (meters * meters)).toFixed(1);
    }
    return '--';
  }, [displayHeight, displayWeight]);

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
          console.warn('Error fetching user profile data:', error);
        }

        try {
          const [p, m, perfs, sports] = await Promise.all([
            getUserProfileFromDb(currentUser.uid),
            getUserProgressMetrics(currentUser.uid),
            getUserTestPerformances(currentUser.uid),
            getSportsWithTestsAndPerformance(currentUser.uid)
          ]);
          setDbProfile(p);
          setDbMetrics(m);
          setUserPerfs(perfs || {});
          setSportsData(sports || []);
        } catch (err) {
          console.warn('Error fetching local db profile:', err);
        }
        setIsGovVerified(userProfile?.isGovVerified === true);
      }
    }
    fetchUserData();

    const unsubscribe = navigation.addListener('focus', async () => {
      setIsGovVerified(userProfile?.isGovVerified === true);
    });

    return unsubscribe;
  }, [currentUser, userProfile, navigation, isMockUser]);

  const handleLogout = async () => {
    await logout();
    navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
  };

  const personalBestsList = React.useMemo(() => {
    if (userPerfs && Object.keys(userPerfs).length > 0) {
      return Object.values(userPerfs).map(p => ({
        id: p.testId,
        name: p.testName,
        score: `${p.bestScore} ${p.unit}`,
        tier: p.tier,
        category: p.category,
        icon: p.category === 'Speed' ? 'timer' : p.category === 'Power' ? 'height' : 'fitness-center'
      }));
    }
    return dbMetrics?.personalBests || [];
  }, [userPerfs, dbMetrics]);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.headerTitle}>Saadhaka</Text>
          <View style={styles.badgePassport}>
            <MaterialIcons name="badge" size={13} color="#2563EB" />
            <Text style={styles.badgePassportText}>ATHLETE PROFILE</Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.headerEditBtn}
          onPress={() => navigation.navigate('EditProfile')}
          activeOpacity={0.8}
        >
          <MaterialIcons name="edit" size={18} color={colors.primary} />
          <Text style={styles.headerEditText}>Edit</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        {/* NEAT ATHLETE DIGITAL SMART CARD */}
        <View style={styles.neatIdCard}>
          {/* Subtle Tricolor Accent Line */}
          <View style={styles.tricolorBar}>
            <View style={[styles.tricolorSegment, { backgroundColor: '#FF9933' }]} />
            <View style={[styles.tricolorSegment, { backgroundColor: '#FFFFFF' }]} />
            <View style={[styles.tricolorSegment, { backgroundColor: '#138808' }]} />
          </View>

          {/* Card Top: Official Org & Verification Badge */}
          <View style={styles.neatIdHeader}>
            <View style={styles.neatOrgRow}>
              <View style={styles.neatShieldCircle}>
                <MaterialIcons name="military-tech" size={16} color="#F59E0B" />
              </View>
              <View>
                <Text style={styles.neatOrgTitle}>NATIONAL SPORTS REGISTRY</Text>
                <Text style={styles.neatOrgSub}>National Athletic Talent Assessment Platform</Text>
              </View>
            </View>

            {isGovVerified ? (
              <View style={styles.neatVerifiedBadge}>
                <MaterialIcons name="verified" size={13} color="#10B981" />
                <Text style={styles.neatVerifiedText}>KYC VERIFIED</Text>
              </View>
            ) : (
              <View style={styles.neatPendingBadge}>
                <MaterialIcons name="schedule" size={13} color="#F59E0B" />
                <Text style={styles.neatPendingText}>KYC PENDING</Text>
              </View>
            )}
          </View>

          {/* Card Body: Avatar + Name + Registration ID + Sport/Location Pills */}
          <View style={styles.neatIdBody}>
            <TouchableOpacity
              style={styles.neatAvatarWrapper}
              onPress={() => navigation.navigate('EditProfile')}
              activeOpacity={0.85}
            >
              <Image source={{ uri: avatarUri }} style={styles.neatAvatar} />
              <View style={styles.neatCameraBadge}>
                <MaterialIcons name="edit" size={11} color="#FFFFFF" />
              </View>
            </TouchableOpacity>

            <View style={styles.neatInfoCol}>
              <Text style={styles.neatAthleteName} numberOfLines={1}>{displayName}</Text>

              {/* Registration ID Pill */}
              <View style={styles.neatIdPill}>
                <MaterialIcons name="badge" size={13} color="#38BDF8" />
                <Text style={styles.neatIdPillLabel}>ID:</Text>
                <Text style={styles.neatIdPillValue}>ATH-IND-2026-0842</Text>
              </View>

              {/* Tags: Sport & State */}
              <View style={styles.neatTagsRow}>
                <View style={styles.neatSportTag}>
                  <MaterialIcons name="sports" size={12} color="#F59E0B" />
                  <Text style={styles.neatSportText}>{displaySport}</Text>
                </View>

                <View style={styles.neatStateTag}>
                  <MaterialIcons name="place" size={12} color="#94A3B8" />
                  <Text style={styles.neatStateText}>{userProfile?.state || 'Delhi NCR'}</Text>
                </View>
              </View>
            </View>
          </View>

          {/* Bottom Action: Clean DigiLocker & Identity Gateway */}
          <TouchableOpacity
            style={styles.neatVerifyRow}
            onPress={() => navigation.navigate('GovIdentityVerification')}
            activeOpacity={0.8}
          >
            <View style={styles.neatVerifyLeft}>
              <View style={[styles.neatVerifyIconBox, { backgroundColor: isGovVerified ? 'rgba(16, 185, 129, 0.15)' : 'rgba(56, 189, 248, 0.15)' }]}>
                <MaterialIcons
                  name={isGovVerified ? "fingerprint" : "shield"}
                  size={16}
                  color={isGovVerified ? "#10B981" : "#38BDF8"}
                />
              </View>
              <View>
                <Text style={styles.neatVerifyTitle}>
                  {isGovVerified ? 'DigiLocker & Aadhaar Linked' : 'Government Identity Verification'}
                </Text>
                <Text style={styles.neatVerifySub}>
                  {isGovVerified ? 'UIDAI Token Verified • APAAR ID Active' : 'Tap to link DigiLocker, Aadhaar & State ID'}
                </Text>
              </View>
            </View>
            <View style={styles.neatVerifyRight}>
              <Text style={styles.neatVerifyActionText}>{isGovVerified ? 'View' : 'Verify'}</Text>
              <MaterialIcons name="chevron-right" size={18} color="#38BDF8" />
            </View>
          </TouchableOpacity>
        </View>

        {/* Physical Biometrics / Anthropometrics Grid */}
        <View style={styles.biometricsCard}>
          <View style={styles.cardHeaderSmall}>
            <MaterialIcons name="straighten" size={18} color={colors.primary} />
            <Text style={styles.cardHeaderTitle}>Physical Biometrics</Text>
          </View>

          <View style={styles.bioGrid}>
            <View style={styles.bioTile}>
              <Text style={styles.bioTileLabel}>AGE</Text>
              <Text style={styles.bioTileValue}>{displayAge}</Text>
              <Text style={styles.bioTileSub}>Years</Text>
            </View>

            <View style={styles.bioTile}>
              <Text style={styles.bioTileLabel}>HEIGHT</Text>
              <Text style={styles.bioTileValue}>{displayHeight}</Text>
              <Text style={styles.bioTileSub}>Centimeters</Text>
            </View>

            <View style={styles.bioTile}>
              <Text style={styles.bioTileLabel}>WEIGHT</Text>
              <Text style={styles.bioTileValue}>{displayWeight}</Text>
              <Text style={styles.bioTileSub}>Kilograms</Text>
            </View>

            <View style={[styles.bioTile, styles.bioTileAccent]}>
              <Text style={styles.bioTileLabel}>BMI</Text>
              <Text style={[styles.bioTileValue, { color: '#059669' }]}>{bmiVal}</Text>
              <View style={styles.bmiStatusPill}>
                <Text style={styles.bmiStatusText}>Optimal</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Sports Matrix Progress Overview */}
        <TouchableOpacity
          style={styles.sportsProgressBanner}
          activeOpacity={0.85}
          onPress={() => navigation.navigate('SportsPerformance')}
        >
          <View style={styles.sportsProgressLeft}>
            <View style={styles.sportsIconBox}>
              <MaterialIcons name="emoji-events" size={24} color="#FFFFFF" />
            </View>
            <View>
              <Text style={styles.sportsProgressTitle}>Sports & Tests Matrix</Text>
              <Text style={styles.sportsProgressSubtitle}>
                {sportsData.length || 11} Disciplines Tracked • National Standard Battery
              </Text>
            </View>
          </View>
          <View style={styles.sportsProgressRight}>
            <Text style={styles.matrixBtnText}>View Matrix</Text>
            <MaterialIcons name="arrow-forward" size={16} color={colors.primary} />
          </View>
        </TouchableOpacity>

        {/* Personal Bests Showcase */}
        <View style={styles.showcaseCard}>
          <View style={styles.showcaseHeader}>
            <View style={styles.showcaseHeaderLeft}>
              <MaterialIcons name="military-tech" size={20} color="#F59E0B" />
              <Text style={styles.showcaseTitle}>Personal Bests & Tiers</Text>
            </View>
            <TouchableOpacity
              onPress={() => navigation.navigate('AssessmentHistory')}
              activeOpacity={0.7}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Text style={styles.allTestsLink}>All Tests History ›</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.pbsList}>
            {personalBestsList && personalBestsList.length > 0 ? (
              personalBestsList.map((item, idx) => {
                const isExcellent = item.tier === 'Excellent';
                return (
                  <View key={item.id || idx} style={styles.pbItemRow}>
                    <View style={styles.pbItemLeft}>
                      <View style={[styles.pbIconBox, { backgroundColor: isExcellent ? '#ECFDF5' : '#EFF6FF' }]}>
                        <MaterialIcons
                          name={item.icon || 'directions-run'}
                          size={18}
                          color={isExcellent ? '#059669' : '#2563EB'}
                        />
                      </View>
                      <View>
                        <Text style={styles.pbItemName}>{item.name}</Text>
                        <Text style={styles.pbCategoryText}>Official Benchmark</Text>
                      </View>
                    </View>

                    <View style={styles.pbItemRight}>
                      <Text style={styles.pbScoreVal}>{item.score}</Text>
                      <View style={[styles.pbTierPill, { backgroundColor: isExcellent ? '#ECFDF5' : '#EFF6FF' }]}>
                        <Text style={[styles.pbTierText, { color: isExcellent ? '#059669' : '#2563EB' }]}>
                          {item.tier || 'Verified'}
                        </Text>
                      </View>
                    </View>
                  </View>
                );
              })
            ) : (
              <View style={styles.emptyRecentBox}>
                <Text style={styles.emptyRecentText}>No personal bests recorded yet. Complete assessments to track records.</Text>
              </View>
            )}
          </View>
        </View>


        {/* Clean Sign Out Only Action */}
        <TouchableOpacity
          style={styles.signOutCard}
          onPress={handleLogout}
          activeOpacity={0.85}
        >
          <View style={styles.signOutLeft}>
            <View style={styles.signOutIconBox}>
              <MaterialIcons name="logout" size={20} color="#DC2626" />
            </View>
            <View>
              <Text style={styles.signOutTitle}>Sign Out</Text>
              <Text style={styles.signOutSubtitle}>Log out of your Saadhaka account</Text>
            </View>
          </View>
          <MaterialIcons name="chevron-right" size={22} color="#DC2626" />
        </TouchableOpacity>
      </ScrollView>

      {/* Persistent Bottom Navigation */}
      <BottomNavBar activeTab="Profile" navigation={navigation} />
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
  badgePassport: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.full,
  },
  badgePassportText: {
    fontSize: 9,
    fontWeight: '700',
    color: colors.primary,
    fontFamily: 'Inter_600SemiBold',
    letterSpacing: 0.5,
  },
  headerEditBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
  },
  headerEditText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
    fontFamily: 'Inter_600SemiBold',
  },

  /* Hero Card */
  heroCard: {
    backgroundColor: '#0F172A', // Obsidian Slate
    borderRadius: borderRadius.xl,
    padding: spacing.md,
    marginTop: spacing.sm,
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
    top: -50,
    right: -50,
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: 'rgba(37, 99, 235, 0.25)',
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatarContainer: {
    position: 'relative',
  },
  avatarImage: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 3,
    borderColor: '#38BDF8', // Cyan 400
  },
  cameraIconBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#0F172A',
  },
  athleteInfoRight: {
    flex: 1,
  },
  nationalStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 4,
  },
  nationalStatusText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#38BDF8',
    letterSpacing: 0.5,
    fontFamily: 'Inter_600SemiBold',
  },
  athleteName: {
    fontSize: 20,
    fontWeight: '800',
    color: '#FFFFFF',
    fontFamily: 'Montserrat_700Bold',
  },
  athleteIdText: {
    fontSize: 11,
    color: '#94A3B8',
    fontFamily: 'Inter_500Medium',
    marginTop: 1,
  },
  tagsRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 6,
  },
  primarySportPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
  },
  primarySportText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#F59E0B',
    fontFamily: 'Inter_600SemiBold',
  },
  rankPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
  },
  rankPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#10B981',
    fontFamily: 'Inter_600SemiBold',
  },
  bioStrip: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.1)',
  },
  bioContentText: {
    fontSize: 11,
    color: '#CBD5E1',
    lineHeight: 16,
    fontFamily: 'Inter_400Regular',
  },

  /* Physical Biometrics Card */
  biometricsCard: {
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
  cardHeaderSmall: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: spacing.sm,
  },
  cardHeaderTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
    fontFamily: 'Montserrat_700Bold',
  },
  bioGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  bioTile: {
    flex: 1,
    backgroundColor: colors.surfaceVariant,
    borderRadius: borderRadius.md,
    padding: 10,
    alignItems: 'center',
  },
  bioTileAccent: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  bioTileLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: colors.textSecondary,
    fontFamily: 'Inter_600SemiBold',
    letterSpacing: 0.5,
  },
  bioTileValue: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.textPrimary,
    fontFamily: 'Montserrat_700Bold',
    marginTop: 3,
  },
  bioTileSub: {
    fontSize: 9,
    color: colors.textSecondary,
    fontFamily: 'Inter_400Regular',
    marginTop: 1,
  },
  bmiStatusPill: {
    backgroundColor: '#10B981',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: borderRadius.full,
    marginTop: 2,
  },
  bmiStatusText: {
    fontSize: 8,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: 'Inter_600SemiBold',
  },

  /* Sports Progress Banner */
  sportsProgressBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: borderRadius.xl,
    padding: spacing.md,
    marginBottom: spacing.md,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  sportsProgressLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  sportsIconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#D97706',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sportsProgressTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
    fontFamily: 'Montserrat_700Bold',
  },
  sportsProgressSubtitle: {
    fontSize: 11,
    color: colors.textSecondary,
    fontFamily: 'Inter_500Medium',
    marginTop: 2,
  },
  sportsProgressRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  matrixBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
    fontFamily: 'Inter_600SemiBold',
  },

  /* Personal Bests Showcase */
  showcaseCard: {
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
  showcaseHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  showcaseHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  showcaseTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
    fontFamily: 'Montserrat_700Bold',
  },
  allTestsLink: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
    fontFamily: 'Inter_600SemiBold',
  },
  pbsList: {
    gap: 8,
  },
  pbItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    padding: 10,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  pbItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pbIconBox: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pbItemName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
    fontFamily: 'Inter_600SemiBold',
  },
  pbCategoryText: {
    fontSize: 10,
    color: colors.textSecondary,
    fontFamily: 'Inter_400Regular',
    marginTop: 1,
  },
  pbItemRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  pbScoreVal: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textPrimary,
    fontFamily: 'Montserrat_700Bold',
  },
  pbTierPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: borderRadius.full,
  },
  pbTierText: {
    fontSize: 9,
    fontWeight: '700',
    fontFamily: 'Inter_600SemiBold',
  },

  /* NEAT ATHLETE DIGITAL SMART CARD */
  neatIdCard: {
    backgroundColor: '#0F172A', // Slate 900 Obsidian
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.25)', // Subtle cyan glow
    marginBottom: spacing.md,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  tricolorBar: {
    flexDirection: 'row',
    height: 3.5,
    width: '100%',
  },
  tricolorSegment: {
    flex: 1,
    height: '100%',
  },
  neatIdHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingTop: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.07)',
  },
  neatOrgRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  neatShieldCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  neatOrgTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: '#F59E0B',
    letterSpacing: 0.6,
    fontFamily: 'Montserrat_700Bold',
  },
  neatOrgSub: {
    fontSize: 9,
    color: '#94A3B8',
    fontFamily: 'Inter_400Regular',
    marginTop: 1,
  },
  neatVerifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderWidth: 1,
    borderColor: '#10B981',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.full,
  },
  neatVerifiedText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#10B981',
    letterSpacing: 0.4,
    fontFamily: 'Inter_600SemiBold',
  },
  neatPendingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderWidth: 1,
    borderColor: '#F59E0B',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.full,
  },
  neatPendingText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#F59E0B',
    letterSpacing: 0.4,
    fontFamily: 'Inter_600SemiBold',
  },
  neatIdBody: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    gap: 14,
  },
  neatAvatarWrapper: {
    position: 'relative',
  },
  neatAvatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    borderColor: '#38BDF8',
  },
  neatCameraBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#0F172A',
  },
  neatInfoCol: {
    flex: 1,
    gap: 4,
  },
  neatAthleteName: {
    fontSize: 18,
    fontWeight: '800',
    color: '#FFFFFF',
    fontFamily: 'Montserrat_700Bold',
  },
  neatIdPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.sm,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.25)',
  },
  neatIdPillLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#94A3B8',
    fontFamily: 'Inter_600SemiBold',
  },
  neatIdPillValue: {
    fontSize: 11,
    fontWeight: '700',
    color: '#38BDF8',
    fontFamily: 'Montserrat_700Bold',
    letterSpacing: 0.6,
  },
  neatTagsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  neatSportTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
  },
  neatSportText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#F59E0B',
    fontFamily: 'Inter_600SemiBold',
  },
  neatStateTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
  },
  neatStateText: {
    fontSize: 10,
    color: '#CBD5E1',
    fontFamily: 'Inter_500Medium',
  },
  neatVerifyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    backgroundColor: 'rgba(2, 132, 199, 0.08)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(56, 189, 248, 0.15)',
  },
  neatVerifyLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  neatVerifyIconBox: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  neatVerifyTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#E2E8F0',
    fontFamily: 'Inter_600SemiBold',
  },
  neatVerifySub: {
    fontSize: 9,
    color: '#94A3B8',
    fontFamily: 'Inter_400Regular',
    marginTop: 1,
  },
  neatVerifyRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 1,
  },
  neatVerifyActionText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#38BDF8',
    fontFamily: 'Inter_600SemiBold',
  },

  /* Clean Sign Out Only Card */
  signOutCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: borderRadius.xl,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    marginBottom: spacing.md,
  },
  signOutLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  signOutIconBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  signOutTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#DC2626',
    fontFamily: 'Montserrat_700Bold',
  },
  signOutSubtitle: {
    fontSize: 11,
    color: '#991B1B',
    fontFamily: 'Inter_400Regular',
    marginTop: 1,
  },
  emptyRecentBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: borderRadius.md,
    padding: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderStyle: 'dashed',
  },
  emptyRecentText: {
    fontSize: 12,
    color: colors.textSecondary,
    fontFamily: 'Inter_400Regular',
    textAlign: 'center',
  },
});
