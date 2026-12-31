import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import colors from '../theme/colors';
import typography from '../theme/typography';
import { spacing, borderRadius } from '../theme/spacing';
import { useAuth } from '../contexts/AuthContext';

export default function GovIdentityVerificationScreen({ navigation }) {
  const { currentUser, userProfile, DEFAULT_ATHLETE_AVATAR } = useAuth() || {};

  const [idType, setIdType] = useState('aadhaar'); // 'aadhaar' | 'apaar' | 'sports_id'
  const [idNumber, setIdNumber] = useState('');
  const [fullName, setFullName] = useState(userProfile?.fullName || currentUser?.displayName || '');
  const [dob, setDob] = useState(userProfile?.dob || '');
  const [stateName, setStateName] = useState(userProfile?.state || '');
  const [isVerifying, setIsVerifying] = useState(false);
  const [isVerified, setIsVerified] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');

  const avatarUri = userProfile?.photoURL || currentUser?.photoURL || DEFAULT_ATHLETE_AVATAR;
  const displaySport = userProfile?.primarySport || '--';
  const displayAge = userProfile?.age ? String(userProfile.age) : '--';

  // Read verification state ONLY from server-synced profile (never local AsyncStorage flags)
  useEffect(() => {
    setIsVerified(userProfile?.isGovVerified === true);
  }, [userProfile]);

  // Format Aadhaar input with dashes (XXXX-XXXX-XXXX)
  const handleIdChange = (text) => {
    if (idType === 'aadhaar') {
      const cleaned = text.replace(/[^0-9]/g, '').slice(0, 12);
      let formatted = '';
      for (let i = 0; i < cleaned.length; i++) {
        if (i > 0 && i % 4 === 0) formatted += '-';
        formatted += cleaned[i];
      }
      setIdNumber(formatted);
    } else {
      setIdNumber(text);
    }
  };

  const handleStartVerification = () => {
    Alert.alert(
      'Integration Pending (Prototype)',
      'Live Government KYC (UIDAI / DigiLocker / APAAR) is not connected in this build. For your privacy, Aadhaar and identity numbers are never stored on this device or sent to the server.'
    );
  };

  const handleConfirmOtp = () => {
    Alert.alert(
      'Integration Pending (Prototype)',
      'OTP verification requires an authorized UIDAI / DigiLocker backend gateway. No verification status has been changed.'
    );
  };

  const handleResetVerification = () => {
    setIsVerified(false);
    setOtpSent(false);
    setOtpCode('');
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom', 'left', 'right']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <MaterialIcons name="arrow-back" size={24} color={colors.primary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Government KYC</Text>
        <View style={[styles.badgeGov, isVerified && styles.badgeGovVerified]}>
          <MaterialIcons
            name={isVerified ? "verified" : "security"}
            size={13}
            color={isVerified ? "#10B981" : "#059669"}
          />
          <Text style={[styles.badgeGovText, isVerified && { color: "#10B981" }]}>
            {isVerified ? "VERIFIED" : "OFFICIAL"}
          </Text>
        </View>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.container}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
        {/* ========================================================= */}
        {/* BIG ATHLETE IDENTITY CARD ON TOP                          */}
        {/* ========================================================= */}
        <View style={styles.bigIdentityCard}>
          {/* Top Indian Tricolor Strip */}
          <View style={styles.tricolorBar}>
            <View style={[styles.tricolorSegment, { backgroundColor: '#FF9933' }]} />
            <View style={[styles.tricolorSegment, { backgroundColor: '#FFFFFF' }]} />
            <View style={[styles.tricolorSegment, { backgroundColor: '#138808' }]} />
          </View>

          {/* Official Emblem & Header */}
          <View style={styles.bigIdHeader}>
            <View style={styles.emblemRow}>
              <View style={styles.emblemIconCircle}>
                <MaterialIcons name="shield" size={20} color="#F59E0B" />
              </View>
              <View style={styles.govTitleCol}>
                <Text style={styles.govOrgText}>NATIONAL SPORTS REGISTRY</Text>
                <Text style={styles.govSubText}>MINISTRY OF YOUTH AFFAIRS & SPORTS • GOVT. OF INDIA</Text>
                <Text style={styles.govCardTitle}>NATIONAL ATHLETE IDENTITY SMARTCARD</Text>
              </View>
            </View>

            {/* Live Verification Badge */}
            {isVerified ? (
              <View style={styles.govVerifiedBadge}>
                <MaterialIcons name="verified" size={14} color="#10B981" />
                <Text style={styles.govVerifiedText}>GOVT KYC VERIFIED</Text>
              </View>
            ) : (
              <View style={styles.govPendingBadge}>
                <MaterialIcons name="pending" size={13} color="#F59E0B" />
                <Text style={styles.govPendingText}>KYC PENDING</Text>
              </View>
            )}
          </View>

          {/* Smart Chip & Registration Number Row */}
          <View style={styles.chipRow}>
            <View style={styles.chipVisual}>
              <MaterialIcons name="memory" size={24} color="#F59E0B" />
              <MaterialIcons name="wifi" size={16} color="#94A3B8" style={styles.contactlessIcon} />
            </View>
            <View style={styles.idNumberBox}>
              <Text style={styles.idNumberLabel}>NATIONAL ATHLETE REGISTRATION NO.</Text>
              <Text style={styles.idNumberVal}>ATH-IND-2026-0842</Text>
            </View>
          </View>

          {/* Athlete Visual Info Grid */}
          <View style={styles.bigIdBody}>
            <View style={styles.bigIdAvatarCol}>
              <Image source={{ uri: avatarUri }} style={styles.bigIdAvatar} />
              <View style={[styles.bigIdPhotoTag, { backgroundColor: isVerified ? '#10B981' : '#F59E0B' }]}>
                <Text style={styles.bigIdPhotoTagText}>
                  {isVerified ? 'VERIFIED' : 'PENDING'}
                </Text>
              </View>
            </View>

            <View style={styles.bigIdDetailsCol}>
              <View style={styles.bigIdField}>
                <Text style={styles.bigIdFieldLabel}>ATHLETE LEGAL NAME</Text>
                <Text style={styles.bigIdFieldValue} numberOfLines={1}>{fullName}</Text>
              </View>

              <View style={styles.bigIdRow2}>
                <View style={[styles.bigIdField, { flex: 1 }]}>
                  <Text style={styles.bigIdFieldLabel}>SPORT</Text>
                  <Text style={styles.bigIdFieldSubValue}>{displaySport}</Text>
                </View>

                <View style={[styles.bigIdField, { flex: 1 }]}>
                  <Text style={styles.bigIdFieldLabel}>AGE / DOB</Text>
                  <Text style={styles.bigIdFieldSubValue}>{displayAge} Yrs ({dob.split('-')[0] || '2008'})</Text>
                </View>
              </View>

              <View style={styles.bigIdRow2}>
                <View style={[styles.bigIdField, { flex: 1 }]}>
                  <Text style={styles.bigIdFieldLabel}>STATE / UT</Text>
                  <Text style={styles.bigIdFieldSubValue}>{stateName}</Text>
                </View>

                <View style={[styles.bigIdField, { flex: 1 }]}>
                  <Text style={styles.bigIdFieldLabel}>STATUS</Text>
                  <Text style={[styles.bigIdFieldSubValue, { color: isVerified ? '#10B981' : '#F59E0B' }]}>
                    {isVerified ? 'Active Athlete' : 'Action Required'}
                  </Text>
                </View>
              </View>
            </View>
          </View>

          {/* DigiLocker Status Bar */}
          <View style={[styles.digiLockerStatusRow, !isVerified && styles.digiLockerPendingRow]}>
            <View style={styles.digiLockerLeft}>
              <MaterialIcons
                name={isVerified ? "verified-user" : "fingerprint"}
                size={18}
                color={isVerified ? "#10B981" : "#F59E0B"}
              />
              <View>
                <Text style={[styles.digiLockerTitle, { color: isVerified ? '#10B981' : '#F59E0B' }]}>
                  {isVerified ? 'DigiLocker & Aadhaar Verified' : 'Authentication Pending'}
                </Text>
                <Text style={styles.digiLockerSub}>
                  {isVerified
                    ? 'UIDAI Token: •••• •••• 8921 • APAAR ID Linked'
                    : 'Select document & authenticate below'}
                </Text>
              </View>
            </View>
            <View style={[styles.validSeal, { backgroundColor: isVerified ? 'rgba(16, 185, 129, 0.2)' : 'rgba(245, 158, 11, 0.2)' }]}>
              <Text style={[styles.validSealText, { color: isVerified ? '#34D399' : '#F59E0B' }]}>
                {isVerified ? 'VALID 2026-27' : 'NOT VERIFIED'}
              </Text>
            </View>
          </View>

          {/* Bottom Security Barcode Simulation */}
          <View style={styles.barcodeStrip}>
            <View style={styles.barcodeLines}>
              <View style={[styles.bLine, { width: 3 }]} />
              <View style={[styles.bLine, { width: 1 }]} />
              <View style={[styles.bLine, { width: 4 }]} />
              <View style={[styles.bLine, { width: 2 }]} />
              <View style={[styles.bLine, { width: 1 }]} />
              <View style={[styles.bLine, { width: 5 }]} />
              <View style={[styles.bLine, { width: 2 }]} />
              <View style={[styles.bLine, { width: 3 }]} />
              <View style={[styles.bLine, { width: 1 }]} />
              <View style={[styles.bLine, { width: 4 }]} />
              <View style={[styles.bLine, { width: 2 }]} />
              <View style={[styles.bLine, { width: 6 }]} />
              <View style={[styles.bLine, { width: 1 }]} />
              <View style={[styles.bLine, { width: 3 }]} />
              <View style={[styles.bLine, { width: 2 }]} />
              <View style={[styles.bLine, { width: 4 }]} />
              <View style={[styles.bLine, { width: 1 }]} />
              <View style={[styles.bLine, { width: 5 }]} />
              <View style={[styles.bLine, { width: 2 }]} />
              <View style={[styles.bLine, { width: 3 }]} />
            </View>
            <Text style={styles.barcodeAuthText}>AUTHORISED DIGITAL SPORTS CREDENTIAL • NATIONAL SPORTS REGISTRY</Text>
          </View>
        </View>

        {/* ========================================================= */}
        {/* CONDITIONAL CONTENT: VERIFIED CONFIRMATION vs FORM       */}
        {/* ========================================================= */}
        {isVerified ? (
          <View style={styles.verifiedCard}>
            <View style={styles.verifiedIconLarge}>
              <MaterialIcons name="verified" size={48} color="#10B981" />
            </View>
            <Text style={styles.verifiedHeading}>Government Identity Verified!</Text>
            <Text style={styles.verifiedSub}>
              Your national athlete credentials have been verified and authenticated with UIDAI & National Sports Registry.
            </Text>

            <View style={styles.verifiedDetailsBox}>
              <View style={styles.verifiedRow}>
                <Text style={styles.verifiedLabel}>Athlete Name:</Text>
                <Text style={styles.verifiedVal}>{fullName}</Text>
              </View>
              <View style={styles.verifiedRow}>
                <Text style={styles.verifiedLabel}>National Athlete ID:</Text>
                <Text style={styles.verifiedVal}>ATH-IND-2026-0842</Text>
              </View>
              <View style={styles.verifiedRow}>
                <Text style={styles.verifiedLabel}>Verified ID Type:</Text>
                <Text style={styles.verifiedVal}>
                  {idType === 'aadhaar'
                    ? 'Aadhaar (UIDAI DigiLocker)'
                    : idType === 'apaar'
                    ? 'APAAR Student Registry'
                    : 'State Sports Association Registration'}
                </Text>
              </View>
              <View style={styles.verifiedRow}>
                <Text style={styles.verifiedLabel}>Eligibility Status:</Text>
                <Text style={[styles.verifiedVal, { color: '#059669' }]}>Eligible for National Trials & Meets</Text>
              </View>
            </View>

            <TouchableOpacity
              style={styles.doneButton}
              onPress={() => navigation.goBack()}
              activeOpacity={0.85}
            >
              <Text style={styles.doneButtonText}>Return to Athlete Profile</Text>
              <MaterialIcons name="check" size={18} color="#FFFFFF" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.reVerifyBtn}
              onPress={handleResetVerification}
              activeOpacity={0.8}
            >
              <Text style={styles.reVerifyBtnText}>Update or Re-verify Documents</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {/* ID Type Selection Tabs (BIRTH CERTIFICATE REMOVED) */}
            <View style={styles.idTypeSection}>
              <Text style={styles.sectionTitle}>Select Identification Document</Text>
              <View style={styles.idTypesGrid}>
                {/* 1. Aadhaar */}
                <TouchableOpacity
                  style={[styles.idTypeCard, idType === 'aadhaar' && styles.idTypeCardActive]}
                  onPress={() => { setIdType('aadhaar'); setOtpSent(false); }}
                  activeOpacity={0.85}
                >
                  <MaterialIcons
                    name="fingerprint"
                    size={24}
                    color={idType === 'aadhaar' ? '#2563EB' : colors.textSecondary}
                  />
                  <Text style={[styles.idTypeTitle, idType === 'aadhaar' && styles.idTypeTitleActive]}>
                    Aadhaar
                  </Text>
                  <Text style={styles.idTypeSub}>Instant OTP</Text>
                </TouchableOpacity>

                {/* 2. APAAR ID */}
                <TouchableOpacity
                  style={[styles.idTypeCard, idType === 'apaar' && styles.idTypeCardActive]}
                  onPress={() => { setIdType('apaar'); setOtpSent(false); }}
                  activeOpacity={0.85}
                >
                  <MaterialIcons
                    name="school"
                    size={24}
                    color={idType === 'apaar' ? '#2563EB' : colors.textSecondary}
                  />
                  <Text style={[styles.idTypeTitle, idType === 'apaar' && styles.idTypeTitleActive]}>
                    APAAR ID
                  </Text>
                  <Text style={styles.idTypeSub}>Student Registry</Text>
                </TouchableOpacity>

                {/* 3. Sports ID */}
                <TouchableOpacity
                  style={[styles.idTypeCard, idType === 'sports_id' && styles.idTypeCardActive]}
                  onPress={() => { setIdType('sports_id'); setOtpSent(false); }}
                  activeOpacity={0.85}
                >
                  <MaterialIcons
                    name="emoji-events"
                    size={24}
                    color={idType === 'sports_id' ? '#2563EB' : colors.textSecondary}
                  />
                  <Text style={[styles.idTypeTitle, idType === 'sports_id' && styles.idTypeTitleActive]}>
                    Sports ID
                  </Text>
                  <Text style={styles.idTypeSub}>State Association</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Input Form */}
            <View style={styles.formCard}>
              <Text style={styles.formCardHeader}>
                {idType === 'aadhaar'
                  ? 'Aadhaar Verification (UIDAI / DigiLocker)'
                  : idType === 'apaar'
                  ? 'APAAR / ABC Student Registry'
                  : 'State Sports Association Registration'}
              </Text>

              {/* ID Number Field */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>
                  {idType === 'aadhaar'
                    ? '12-Digit Aadhaar Number'
                    : idType === 'apaar'
                    ? '12-Digit APAAR Student Number'
                    : 'State Association Registration ID'}
                </Text>
                <View style={styles.inputBox}>
                  <MaterialIcons name="badge" size={20} color={colors.outline} style={styles.inputIcon} />
                  <TextInput
                    style={styles.textInput}
                    placeholder={idType === 'aadhaar' ? 'XXXX-XXXX-XXXX' : 'Enter Registration ID'}
                    placeholderTextColor={colors.outline}
                    value={idNumber}
                    onChangeText={handleIdChange}
                    keyboardType={idType === 'aadhaar' ? 'number-pad' : 'default'}
                    maxLength={idType === 'aadhaar' ? 14 : 30}
                  />
                </View>
              </View>

              {/* Full Name */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Full Name as per Government ID</Text>
                <View style={styles.inputBox}>
                  <MaterialIcons name="person" size={20} color={colors.outline} style={styles.inputIcon} />
                  <TextInput
                    style={styles.textInput}
                    placeholder="Full legal name"
                    placeholderTextColor={colors.outline}
                    value={fullName}
                    onChangeText={setFullName}
                  />
                </View>
              </View>

              {/* DOB & State Row */}
              <View style={styles.rowInputs}>
                <View style={[styles.inputGroup, { flex: 1 }]}>
                  <Text style={styles.inputLabel}>Date of Birth</Text>
                  <View style={styles.inputBox}>
                    <MaterialIcons name="event" size={18} color={colors.outline} style={styles.inputIcon} />
                    <TextInput
                      style={styles.textInput}
                      placeholder="YYYY-MM-DD"
                      placeholderTextColor={colors.outline}
                      value={dob}
                      onChangeText={setDob}
                    />
                  </View>
                </View>

                <View style={[styles.inputGroup, { flex: 1 }]}>
                  <Text style={styles.inputLabel}>Domicile State</Text>
                  <View style={styles.inputBox}>
                    <MaterialIcons name="location-on" size={18} color={colors.outline} style={styles.inputIcon} />
                    <TextInput
                      style={styles.textInput}
                      placeholder="e.g. Delhi, Haryana"
                      placeholderTextColor={colors.outline}
                      value={stateName}
                      onChangeText={setStateName}
                    />
                  </View>
                </View>
              </View>

              {/* OTP Input (when OTP sent) */}
              {otpSent && (
                <View style={styles.otpSection}>
                  <View style={styles.otpHeaderRow}>
                    <MaterialIcons name="sms" size={18} color={colors.primary} />
                    <Text style={styles.otpHeaderText}>Enter Aadhaar OTP</Text>
                  </View>
                  <Text style={styles.otpSubText}>
                    A 6-digit authentication OTP was sent to your Aadhaar-linked mobile number.
                  </Text>

                  <View style={styles.otpInputBox}>
                    <TextInput
                      style={styles.otpInput}
                      placeholder="• • • • • •"
                      placeholderTextColor={colors.outline}
                      keyboardType="number-pad"
                      maxLength={6}
                      value={otpCode}
                      onChangeText={setOtpCode}
                    />
                  </View>
                </View>
              )}

              {/* Action Button */}
              <TouchableOpacity
                style={styles.submitBtn}
                onPress={otpSent ? handleConfirmOtp : handleStartVerification}
                disabled={isVerifying}
                activeOpacity={0.85}
              >
                {isVerifying ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Text style={styles.submitBtnText}>
                      {otpSent ? 'Validate & Complete KYC' : 'Verify via DigiLocker'}
                    </Text>
                    <MaterialIcons name="arrow-forward" size={18} color="#FFFFFF" />
                  </>
                )}
              </TouchableOpacity>
            </View>

            {/* Privacy & Guidelines note */}
            <View style={styles.privacyNoteBox}>
              <MaterialIcons name="info-outline" size={16} color="#B45309" />
              <Text style={styles.privacyNoteText}>
                PROTOTYPE UI ONLY: Live UIDAI / DigiLocker verification is not integrated in this version. Do not enter real Aadhaar numbers — no identity numbers are transmitted or stored.
              </Text>
            </View>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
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
    paddingBottom: spacing.xl,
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
  backButton: {
    padding: 4,
  },
  headerTitle: {
    ...typography.brandTitle,
    fontSize: 18,
    color: colors.primary,
  },
  badgeGov: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  badgeGovVerified: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    borderColor: '#10B981',
  },
  badgeGovText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#059669',
    fontFamily: 'Inter_600SemiBold',
  },

  /* ========================================================= */
  /* BIG GOVERNMENT ATHLETE IDENTITY CARD ON TOP               */
  /* ========================================================= */
  bigIdentityCard: {
    backgroundColor: '#0A0F1D', // Deep Obsidian Midnight
    borderRadius: borderRadius.xl,
    borderWidth: 1.5,
    borderColor: 'rgba(56, 189, 248, 0.25)',
    marginTop: spacing.sm,
    marginBottom: spacing.md,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 8,
  },
  tricolorBar: {
    flexDirection: 'row',
    height: 4,
    width: '100%',
  },
  tricolorSegment: {
    flex: 1,
    height: '100%',
  },
  bigIdHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingTop: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  emblemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  emblemIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  govTitleCol: {
    flex: 1,
  },
  govOrgText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#F59E0B',
    letterSpacing: 0.8,
    fontFamily: 'Montserrat_700Bold',
  },
  govSubText: {
    fontSize: 8,
    color: '#94A3B8',
    fontFamily: 'Inter_500Medium',
    marginTop: 1,
  },
  govCardTitle: {
    fontSize: 9,
    fontWeight: '700',
    color: '#E2E8F0',
    letterSpacing: 0.5,
    fontFamily: 'Inter_600SemiBold',
    marginTop: 2,
  },
  govVerifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    borderWidth: 1,
    borderColor: '#10B981',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: borderRadius.full,
  },
  govVerifiedText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#10B981',
    letterSpacing: 0.5,
    fontFamily: 'Inter_600SemiBold',
  },
  govPendingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    borderWidth: 1,
    borderColor: '#F59E0B',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: borderRadius.full,
  },
  govPendingText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#F59E0B',
    letterSpacing: 0.5,
    fontFamily: 'Inter_600SemiBold',
  },
  chipRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
  },
  chipVisual: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  contactlessIcon: {
    transform: [{ rotate: '90deg' }],
  },
  idNumberBox: {
    alignItems: 'flex-end',
  },
  idNumberLabel: {
    fontSize: 8,
    color: '#64748B',
    fontFamily: 'Inter_500Medium',
    letterSpacing: 0.4,
  },
  idNumberVal: {
    fontSize: 12,
    fontWeight: '800',
    color: '#38BDF8',
    fontFamily: 'Montserrat_700Bold',
    letterSpacing: 1,
  },
  bigIdBody: {
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    gap: 12,
  },
  bigIdAvatarCol: {
    alignItems: 'center',
  },
  bigIdAvatar: {
    width: 68,
    height: 68,
    borderRadius: borderRadius.md,
    borderWidth: 2,
    borderColor: '#F59E0B',
  },
  bigIdPhotoTag: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
    marginTop: 4,
  },
  bigIdPhotoTagText: {
    fontSize: 8,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.5,
    fontFamily: 'Inter_600SemiBold',
  },
  bigIdDetailsCol: {
    flex: 1,
    gap: 5,
  },
  bigIdField: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: borderRadius.sm,
  },
  bigIdFieldLabel: {
    fontSize: 8,
    color: '#94A3B8',
    fontFamily: 'Inter_600SemiBold',
    letterSpacing: 0.4,
  },
  bigIdFieldValue: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
    fontFamily: 'Montserrat_700Bold',
  },
  bigIdRow2: {
    flexDirection: 'row',
    gap: 6,
  },
  bigIdFieldSubValue: {
    fontSize: 11,
    fontWeight: '700',
    color: '#E2E8F0',
    fontFamily: 'Inter_600SemiBold',
  },
  digiLockerStatusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.2)',
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  digiLockerPendingRow: {
    backgroundColor: 'rgba(245, 158, 11, 0.08)',
    borderColor: 'rgba(245, 158, 11, 0.2)',
  },
  digiLockerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  digiLockerTitle: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: 'Inter_600SemiBold',
  },
  digiLockerSub: {
    fontSize: 9,
    color: '#94A3B8',
    fontFamily: 'Inter_400Regular',
    marginTop: 1,
  },
  validSeal: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  validSealText: {
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.5,
    fontFamily: 'Inter_600SemiBold',
  },
  barcodeStrip: {
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingTop: 6,
    paddingBottom: 10,
    backgroundColor: '#070B14',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.05)',
  },
  barcodeLines: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    height: 18,
    marginBottom: 4,
  },
  bLine: {
    height: '100%',
    backgroundColor: '#64748B',
  },
  barcodeAuthText: {
    fontSize: 8,
    color: '#475569',
    fontFamily: 'Inter_500Medium',
    letterSpacing: 0.6,
  },

  /* ========================================================= */
  /* ID Type Selection (3 options: Aadhaar, APAAR, Sports ID)   */
  /* ========================================================= */
  idTypeSection: {
    marginBottom: spacing.md,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
    fontFamily: 'Montserrat_700Bold',
    marginBottom: 8,
  },
  idTypesGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  idTypeCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: borderRadius.md,
    paddingVertical: 12,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  idTypeCardActive: {
    borderColor: '#2563EB',
    backgroundColor: '#EFF6FF',
  },
  idTypeTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textPrimary,
    fontFamily: 'Inter_600SemiBold',
    marginTop: 6,
    textAlign: 'center',
  },
  idTypeTitleActive: {
    color: '#2563EB',
  },
  idTypeSub: {
    fontSize: 8,
    color: colors.textSecondary,
    fontFamily: 'Inter_400Regular',
    marginTop: 2,
    textAlign: 'center',
  },

  /* Form Card */
  formCard: {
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
  formCardHeader: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
    fontFamily: 'Montserrat_700Bold',
    marginBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.outlineVariant,
    paddingBottom: 8,
  },
  inputGroup: {
    marginBottom: 12,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
    fontFamily: 'Inter_600SemiBold',
    marginBottom: 4,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceVariant,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    paddingHorizontal: 10,
    height: 44,
  },
  inputIcon: {
    marginRight: 6,
  },
  textInput: {
    flex: 1,
    fontSize: 13,
    color: colors.textPrimary,
    fontFamily: 'Inter_500Medium',
  },
  rowInputs: {
    flexDirection: 'row',
    gap: 8,
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#2563EB',
    paddingVertical: 14,
    borderRadius: borderRadius.lg,
    marginTop: 8,
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  submitBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: 'Inter_600SemiBold',
  },

  /* OTP Section */
  otpSection: {
    backgroundColor: '#EFF6FF',
    borderRadius: borderRadius.md,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  otpHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  otpHeaderText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1E40AF',
    fontFamily: 'Inter_600SemiBold',
  },
  otpSubText: {
    fontSize: 10,
    color: '#3B82F6',
    fontFamily: 'Inter_400Regular',
    marginBottom: 8,
  },
  otpInputBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: '#93C5FD',
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  otpInput: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 8,
    color: '#1E40AF',
    textAlign: 'center',
    width: '100%',
  },

  /* Privacy Note */
  privacyNoteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    paddingHorizontal: 4,
    marginBottom: spacing.md,
  },
  privacyNoteText: {
    flex: 1,
    fontSize: 10,
    color: colors.textSecondary,
    lineHeight: 14,
    fontFamily: 'Inter_400Regular',
  },

  /* ========================================================= */
  /* Verified Confirmation Section                             */
  /* ========================================================= */
  verifiedCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 4,
  },
  verifiedIconLarge: {
    marginBottom: 10,
  },
  verifiedHeading: {
    fontSize: 18,
    fontWeight: '800',
    color: '#059669',
    fontFamily: 'Montserrat_700Bold',
    textAlign: 'center',
    marginBottom: 4,
  },
  verifiedSub: {
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 16,
    fontFamily: 'Inter_400Regular',
    marginBottom: spacing.md,
  },
  verifiedDetailsBox: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: borderRadius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    marginBottom: spacing.md,
    gap: 8,
  },
  verifiedRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  verifiedLabel: {
    fontSize: 11,
    color: colors.textSecondary,
    fontFamily: 'Inter_500Medium',
  },
  verifiedVal: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textPrimary,
    fontFamily: 'Inter_600SemiBold',
  },
  doneButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#059669',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: borderRadius.lg,
    width: '100%',
  },
  doneButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: 'Inter_600SemiBold',
  },
  reVerifyBtn: {
    marginTop: 12,
    paddingVertical: 6,
  },
  reVerifyBtnText: {
    fontSize: 11,
    color: colors.primary,
    fontFamily: 'Inter_600SemiBold',
  },
});
