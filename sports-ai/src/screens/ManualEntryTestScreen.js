import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import colors from '../theme/colors';
import typography from '../theme/typography';
import { spacing, borderRadius } from '../theme/spacing';
import { useAuth } from '../contexts/AuthContext';
import { AssessmentController } from '../controllers/AssessmentController';
import testDefinitionsData from '../data/testDefinitionsData.json';
import { evaluateSaiTestPerformance } from '../utils/saiNormsEvaluator';

// Test configuration: validation ranges and input helper types
export const MANUAL_TEST_CONFIGS = {
  heightTest: {
    label: 'Standing Height',
    unit: 'cm',
    min: 80.0,
    max: 240.0,
    step: '0.1',
    placeholder: 'e.g. 172.5',
    helperText: 'Measure standing tall without shoes, feet together against stadiometer or wall.',
    keyboardType: 'decimal-pad',
  },
  weightTest: {
    label: 'Body Weight',
    unit: 'kg',
    min: 20.0,
    max: 200.0,
    step: '0.1',
    placeholder: 'e.g. 64.0',
    helperText: 'Calibrated digital scale with light sports clothing.',
    keyboardType: 'decimal-pad',
  },
  bmiTest: {
    label: 'Body Mass Index (BMI)',
    unit: 'kg/m²',
    min: 10.0,
    max: 60.0,
    step: '0.1',
    placeholder: 'e.g. 21.6',
    helperText: 'Calculated as weight (kg) ÷ [height (m)]². Use calculator below or enter directly.',
    keyboardType: 'decimal-pad',
    supportsCalculator: true,
  },
  medicineBallThrow: {
    label: 'Backward Overhead Throw Distance',
    unit: 'meters',
    min: 1.0,
    max: 30.0,
    step: '0.01',
    placeholder: 'e.g. 7.50',
    helperText: 'Best distance of 2 trials. 1kg for U-12, 2kg for 12+ athletes.',
    keyboardType: 'decimal-pad',
  },
  beepTest: {
    label: 'Beep Test Final Level Completed',
    unit: 'level',
    min: 1.0,
    max: 21.0,
    step: '0.1',
    placeholder: 'e.g. 8.4 (Level 8, Shuttle 4)',
    helperText: 'Record the last successfully completed shuttle before failing two consecutive beeps.',
    keyboardType: 'decimal-pad',
  },
  sixHundredMeterRun: {
    label: '600m Run / Walk Time',
    unit: 'seconds',
    min: 60.0,
    max: 900.0,
    placeholderMinutes: '2',
    placeholderSeconds: '15',
    helperText: 'Enter total time elapsed to complete 600 meters on measured track.',
    isTimeInput: true,
  },
  endurance800m: {
    label: '800m Endurance Run Time (U-12)',
    unit: 'seconds',
    min: 90.0,
    max: 1200.0,
    placeholderMinutes: '3',
    placeholderSeconds: '10',
    helperText: 'Time taken to run 800m from standing start.',
    isTimeInput: true,
  },
  endurance1600m: {
    label: '1.6km (1 Mile) Endurance Run Time (12+)',
    unit: 'seconds',
    min: 240.0,
    max: 2400.0,
    placeholderMinutes: '6',
    placeholderSeconds: '45',
    helperText: 'Time taken to complete 1,600 meters from standing start.',
    isTimeInput: true,
  },
  reactionTest: {
    label: 'Reaction Time',
    unit: 'ms',
    min: 80.0,
    max: 2000.0,
    step: '1',
    placeholder: 'e.g. 215',
    helperText: 'Tap the target disk as quickly as possible when it turns green, or enter measured time.',
    keyboardType: 'number-pad',
    supportsInteractiveTap: true,
  },
};

export default function ManualEntryTestScreen({ route, navigation }) {
  const { currentUser, userProfile } = useAuth() || {};
  const testId = route?.params?.testId || 'heightTest';
  const testDefinition = testDefinitionsData[testId] || {
    id: testId,
    name: route?.params?.testName || 'Fitness Assessment',
    benchmarkUnit: 'units',
  };

  const config = MANUAL_TEST_CONFIGS[testId] || {
    label: testDefinition.name,
    unit: testDefinition.benchmarkUnit || 'units',
    min: 0,
    max: 10000,
    placeholder: 'Enter value',
    helperText: 'Enter your verified assessment result.',
    keyboardType: 'decimal-pad',
  };

  // Direct score input
  const [inputValue, setInputValue] = useState('');
  const [minutesValue, setMinutesValue] = useState('');
  const [secondsValue, setSecondsValue] = useState('');

  // BMI Calculator modal helper
  const [calcHeight, setCalcHeight] = useState(
    userProfile?.height ? String(userProfile.height) : ''
  );
  const [calcWeight, setCalcWeight] = useState(
    userProfile?.weight ? String(userProfile.weight) : ''
  );

  // Interactive Reaction Tap Test State
  const [tapState, setTapState] = useState('IDLE'); // 'IDLE' | 'WAITING' | 'READY_TO_TAP' | 'DONE' | 'EARLY'
  const [measuredReactionMs, setMeasuredReactionMs] = useState(null);
  const timerStartRef = useRef(null);
  const waitTimeoutRef = useRef(null);

  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    return () => {
      if (waitTimeoutRef.current) clearTimeout(waitTimeoutRef.current);
    };
  }, []);

  // Handle interactive reaction test tap
  const handleStartReactionTest = () => {
    setTapState('WAITING');
    setMeasuredReactionMs(null);

    const randomDelay = Math.floor(Math.random() * 2500) + 1500; // 1.5s - 4s
    waitTimeoutRef.current = setTimeout(() => {
      timerStartRef.current = Date.now();
      setTapState('READY_TO_TAP');
    }, randomDelay);
  };

  const handleReactionTap = () => {
    if (tapState === 'WAITING') {
      if (waitTimeoutRef.current) clearTimeout(waitTimeoutRef.current);
      setTapState('EARLY');
    } else if (tapState === 'READY_TO_TAP') {
      const elapsed = Date.now() - timerStartRef.current;
      setMeasuredReactionMs(elapsed);
      setInputValue(String(elapsed));
      setTapState('DONE');
    }
  };

  // Auto calculate BMI from height/weight inputs
  const handleCalculateBmi = () => {
    const h = parseFloat(calcHeight);
    const w = parseFloat(calcWeight);
    if (!h || !w || h <= 0 || w <= 0) {
      Alert.alert('Invalid Input', 'Please enter valid positive height (cm) and weight (kg).');
      return;
    }
    const heightInMeters = h / 100.0;
    const bmi = w / (heightInMeters * heightInMeters);
    const rounded = Math.round(bmi * 10) / 10;
    setInputValue(String(rounded));
  };

  // Validate and submit score
  const handleSubmit = async () => {
    let finalScore = null;

    if (config.isTimeInput) {
      const m = parseInt(minutesValue || '0', 10);
      const s = parseFloat(secondsValue || '0');
      if (isNaN(m) || isNaN(s) || m < 0 || s < 0 || s >= 60) {
        Alert.alert('Invalid Time', 'Please enter valid minutes (>=0) and seconds (0-59).');
        return;
      }
      finalScore = m * 60 + s;
    } else {
      finalScore = parseFloat(inputValue);
    }

    if (finalScore === null || isNaN(finalScore)) {
      Alert.alert('Missing Score', 'Please enter a valid numeric measurement.');
      return;
    }

    if (finalScore < config.min || finalScore > config.max) {
      Alert.alert(
        'Out of Range',
        `Score must be between ${config.min} and ${config.max} ${config.unit}.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const durationSeconds = config.isTimeInput ? Math.round(finalScore) : 0;
      const feedbackText = `Verified manual measurement recorded: ${finalScore} ${config.unit}.`;

      const athleteGender = userProfile?.gender || 'male';
      const saiEval = evaluateSaiTestPerformance(testId, finalScore, athleteGender, {
        entryType: 'manual_entry',
        unit: config.unit
      });

      const resolvedUserId = currentUser?.uid || route?.params?.userId || 'guest:anonymous';
      const clientUuid = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : `manual_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;

      const sessionPayload = {
        client_uuid: clientUuid,
        userId: resolvedUserId,
        exerciseType: testId,
        testId: testId,
        testName: testDefinition.name || config.label,
        repCount: 1,
        score: finalScore,
        feedback: feedbackText,
        duration: durationSeconds,
        validReps: 1,
        invalidReps: 0,
        repHistory: [],
        metadata: JSON.stringify({
          entryType: 'manual_entry',
          unit: config.unit,
          recordedAt: new Date().toISOString(),
          raw_measurement: saiEval.raw_measurement,
          official_score: saiEval.official_score,
          app_generated: saiEval.app_generated
        }),
        videoUri: null,
        timestamp: Date.now(),
      };

      await AssessmentController.recordSession(sessionPayload);

      navigation.replace('AssessmentResults', { session: sessionPayload });
    } catch (err) {
      console.warn('[ManualEntryTestScreen] Save error:', err);
      Alert.alert('Save Error', 'Could not record assessment locally: ' + (err?.message || err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <MaterialIcons name="arrow-back" size={24} color={colors.primary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {testDefinition.name}
        </Text>
        <View style={{ width: 40 }} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* Instruction Card */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <MaterialIcons name="fact-check" size={24} color={colors.primary} />
            <Text style={styles.cardTitle}>{config.label}</Text>
          </View>
          <Text style={styles.helperText}>{config.helperText}</Text>
          <View style={styles.unitBadge}>
            <Text style={styles.unitBadgeText}>Official Unit: {config.unit}</Text>
          </View>
        </View>

        {/* Interactive Reaction Tap Test Section */}
        {config.supportsInteractiveTap && (
          <View style={styles.interactiveCard}>
            <Text style={styles.interactiveTitle}>Live Reaction Tap Test</Text>
            <Text style={styles.interactiveSub}>
              Press Start. When the button turns green, tap it immediately!
            </Text>

            {tapState === 'IDLE' && (
              <TouchableOpacity style={styles.tapStartBtn} onPress={handleStartReactionTest}>
                <MaterialIcons name="play-arrow" size={24} color="#FFF" />
                <Text style={styles.tapStartBtnText}>Start Reaction Test</Text>
              </TouchableOpacity>
            )}

            {tapState === 'WAITING' && (
              <TouchableOpacity
                style={[styles.tapBox, { backgroundColor: '#F59E0B' }]}
                onPress={handleReactionTap}
                activeOpacity={0.9}
              >
                <Text style={styles.tapBoxText}>WAIT FOR GREEN...</Text>
              </TouchableOpacity>
            )}

            {tapState === 'READY_TO_TAP' && (
              <TouchableOpacity
                style={[styles.tapBox, { backgroundColor: '#22C55E' }]}
                onPress={handleReactionTap}
                activeOpacity={0.9}
              >
                <Text style={styles.tapBoxText}>TAP NOW!</Text>
              </TouchableOpacity>
            )}

            {tapState === 'EARLY' && (
              <View style={styles.resultBox}>
                <Text style={[styles.resultText, { color: '#EF4444' }]}>Too early! Wait for green.</Text>
                <TouchableOpacity style={styles.retryBtn} onPress={handleStartReactionTest}>
                  <Text style={styles.retryBtnText}>Try Again</Text>
                </TouchableOpacity>
              </View>
            )}

            {tapState === 'DONE' && (
              <View style={styles.resultBox}>
                <Text style={styles.resultText}>Reaction: {measuredReactionMs} ms</Text>
                <TouchableOpacity style={styles.retryBtn} onPress={handleStartReactionTest}>
                  <Text style={styles.retryBtnText}>Retest</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}

        {/* BMI Calculator Helper */}
        {config.supportsCalculator && (
          <View style={styles.calculatorCard}>
            <Text style={styles.calculatorTitle}>BMI Quick Calculator</Text>
            <View style={styles.calcRow}>
              <View style={styles.calcCol}>
                <Text style={styles.inputLabel}>Height (cm)</Text>
                <TextInput
                  style={styles.calcInput}
                  value={calcHeight}
                  onChangeText={setCalcHeight}
                  keyboardType="decimal-pad"
                  placeholder="172"
                  placeholderTextColor={colors.darkTextSecondary}
                />
              </View>
              <View style={styles.calcCol}>
                <Text style={styles.inputLabel}>Weight (kg)</Text>
                <TextInput
                  style={styles.calcInput}
                  value={calcWeight}
                  onChangeText={setCalcWeight}
                  keyboardType="decimal-pad"
                  placeholder="65"
                  placeholderTextColor={colors.darkTextSecondary}
                />
              </View>
            </View>
            <TouchableOpacity style={styles.calcButton} onPress={handleCalculateBmi}>
              <MaterialIcons name="calculate" size={18} color="#FFF" />
              <Text style={styles.calcButtonText}>Calculate BMI</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Score Input Form */}
        <View style={styles.formCard}>
          <Text style={styles.formTitle}>Record Measurement</Text>

          {config.isTimeInput ? (
            <View style={styles.timeInputRow}>
              <View style={styles.timeCol}>
                <Text style={styles.inputLabel}>Minutes</Text>
                <TextInput
                  style={styles.timeInput}
                  value={minutesValue}
                  onChangeText={setMinutesValue}
                  keyboardType="number-pad"
                  placeholder={config.placeholderMinutes}
                  placeholderTextColor={colors.darkTextSecondary}
                />
              </View>
              <Text style={styles.timeSeparator}>:</Text>
              <View style={styles.timeCol}>
                <Text style={styles.inputLabel}>Seconds</Text>
                <TextInput
                  style={styles.timeInput}
                  value={secondsValue}
                  onChangeText={setSecondsValue}
                  keyboardType="decimal-pad"
                  placeholder={config.placeholderSeconds}
                  placeholderTextColor={colors.darkTextSecondary}
                />
              </View>
            </View>
          ) : (
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>
                {config.label} ({config.unit})
              </Text>
              <TextInput
                style={styles.scoreInput}
                value={inputValue}
                onChangeText={setInputValue}
                keyboardType={config.keyboardType || 'decimal-pad'}
                placeholder={config.placeholder}
                placeholderTextColor={colors.darkTextSecondary}
              />
            </View>
          )}

          <Text style={styles.rangeHint}>
            Valid protocol range: {config.min} - {config.max} {config.unit}
          </Text>

          <TouchableOpacity
            style={[styles.submitButton, submitting && styles.submitButtonDisabled]}
            disabled={submitting}
            onPress={handleSubmit}
          >
            {submitting ? (
              <ActivityIndicator color="#FFF" size="small" />
            ) : (
              <>
                <Text style={styles.submitButtonText}>Save & View Results</Text>
                <MaterialIcons name="arrow-forward" size={20} color="#FFF" />
              </>
            )}
          </TouchableOpacity>
        </View>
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
  header: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: colors.outline + '20',
  },
  backButton: {
    padding: spacing.xs,
  },
  headerTitle: {
    ...typography.titleLarge,
    color: colors.primary,
    fontWeight: '700',
    flex: 1,
    textAlign: 'center',
  },
  content: {
    padding: spacing.md,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.outline + '20',
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  cardTitle: {
    ...typography.titleMedium,
    fontWeight: '700',
    color: colors.textPrimary,
    marginLeft: spacing.sm,
  },
  helperText: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
    marginBottom: spacing.md,
    lineHeight: 20,
  },
  unitBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.primary + '14',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: borderRadius.sm,
  },
  unitBadgeText: {
    ...typography.bodySmall,
    color: colors.primary,
    fontWeight: '600',
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.outline + '20',
    marginBottom: spacing.lg,
  },
  formTitle: {
    ...typography.titleMedium,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.md,
  },
  inputGroup: {
    marginBottom: spacing.sm,
  },
  inputLabel: {
    ...typography.bodySmall,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: 6,
  },
  scoreInput: {
    height: 52,
    borderWidth: 1.5,
    borderColor: colors.primary + '40',
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    fontSize: 18,
    fontWeight: '700',
    color: colors.textPrimary,
    backgroundColor: '#F8FAFC',
  },
  timeInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  timeCol: {
    flex: 1,
  },
  timeSeparator: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.textPrimary,
    marginHorizontal: spacing.sm,
    marginTop: 18,
  },
  timeInput: {
    height: 52,
    borderWidth: 1.5,
    borderColor: colors.primary + '40',
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    fontSize: 18,
    fontWeight: '700',
    color: colors.textPrimary,
    backgroundColor: '#F8FAFC',
    textAlign: 'center',
  },
  rangeHint: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    marginBottom: spacing.lg,
    fontStyle: 'italic',
  },
  submitButton: {
    height: 52,
    backgroundColor: colors.primary,
    borderRadius: borderRadius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  submitButtonDisabled: {
    opacity: 0.6,
  },
  submitButtonText: {
    ...typography.bodyMedium,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  calculatorCard: {
    backgroundColor: '#F1F5F9',
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  calculatorTitle: {
    ...typography.bodyMedium,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  calcRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginBottom: spacing.sm,
  },
  calcCol: {
    flex: 1,
  },
  calcInput: {
    height: 44,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.outline + '40',
    borderRadius: borderRadius.sm,
    paddingHorizontal: spacing.sm,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  calcButton: {
    backgroundColor: '#0F766E',
    height: 40,
    borderRadius: borderRadius.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  calcButtonText: {
    color: '#FFF',
    fontWeight: '600',
    fontSize: 14,
  },
  interactiveCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.outline + '20',
    marginBottom: spacing.md,
    alignItems: 'center',
  },
  interactiveTitle: {
    ...typography.titleMedium,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 4,
  },
  interactiveSub: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.md,
  },
  tapStartBtn: {
    backgroundColor: colors.primary,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: borderRadius.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tapStartBtnText: {
    color: '#FFF',
    fontWeight: '700',
    fontSize: 15,
  },
  tapBox: {
    width: '100%',
    height: 120,
    borderRadius: borderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tapBoxText: {
    fontSize: 22,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 1,
  },
  resultBox: {
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  resultText: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  retryBtn: {
    paddingVertical: 6,
    paddingHorizontal: 16,
    backgroundColor: colors.outline + '20',
    borderRadius: borderRadius.sm,
  },
  retryBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
});
