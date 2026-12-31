import React, { useEffect, useState, Suspense, lazy } from 'react';
import * as SplashScreen from 'expo-splash-screen';
import { AuthProvider, useAuth } from './src/contexts/AuthContext';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { 
  Montserrat_600SemiBold, Montserrat_700Bold, Montserrat_800ExtraBold 
} from '@expo-google-fonts/montserrat';
import { 
  Inter_400Regular, Inter_500Medium, Inter_600SemiBold 
} from '@expo-google-fonts/inter';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { View, Text, ActivityIndicator } from 'react-native';

import { initDb, inspectLocalDb } from './src/models';
import { useNetworkSync } from './src/hooks/useNetworkSync';

// MVC Views - Screens
import {
  LoginScreen,
  SignUpScreen,
  AthleteHomeDashboardScreen,
  AthleteProfileScreen,
  ChooseYourSportScreen,
  ChooseEventScreen,
  SportAssessmentsScreen,
  TestInstructionsScreen,
  AssessmentResultsScreen,
  OnboardingCarouselScreen,
  BasicDetailsScreen,
  SportsRecommendationScreen,
  OverallProgressDashboardScreen,
  AssessmentHistoryScreen,
  EditProfileScreen,
  AllTestsScreen,
  SportsPerformanceScreen,
  GovIdentityVerificationScreen,
  ManualEntryTestScreen
} from './src/views/screens';

// Import Platform for web detection
import { Platform } from 'react-native';

// Keep native splash screen visible until fonts & local SQLite initialize
if (Platform.OS !== 'web') {
  SplashScreen.preventAutoHideAsync().catch(() => {});
}

function CameraUnavailableFallback() {
  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0B0F19', padding: 24 }}>
      <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '600', textAlign: 'center', marginBottom: 8 }}>
        Camera Module Unavailable
      </Text>
      <Text style={{ color: '#94A3B8', textAlign: 'center' }}>
        This build does not include the native MediaPipe/VisionCamera module. Use Manual Assessment or rebuild with EAS / dev-client.
      </Text>
    </View>
  );
}

class CameraErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(err) {
    console.warn('[App] CameraScreen error boundary caught:', err?.message || err);
  }
  render() {
    if (this.state.hasError) {
      return <CameraUnavailableFallback />;
    }
    return this.props.children;
  }
}

// Lazy: MediaPipe/VisionCamera native modules only exist in an EAS/dev-client build
const CameraScreen = lazy(() =>
  import('./src/screens/CameraScreen').catch(() => ({ default: CameraUnavailableFallback }))
);

const Stack = createNativeStackNavigator();

function CameraScreenRoute(props) {
  // Show web-incompatible message when running on web
  if (Platform.OS === 'web') {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0B0F19' }}>
        <Text style={{ color: '#FFFFFF', textAlign: 'center', padding: 20 }}>
          Camera functionality is not available on web browsers.\n\n
          Please use the mobile app for pose detection features.
        </Text>
      </View>
    );
  }

  return (
    <CameraErrorBoundary>
      <Suspense
        fallback={
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0B0F19' }}>
            <ActivityIndicator size="large" color="#06B6D4" />
          </View>
        }
      >
        <CameraScreen {...props} />
      </Suspense>
    </CameraErrorBoundary>
  );
}

function AppNavigator() {
  const { currentUser, loading } = useAuth();
  useNetworkSync(currentUser?.uid);

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#FFFFFF' }}>
        <ActivityIndicator size="large" color="#0041c8" />
      </View>
    );
  }

  return (
    <NavigationContainer>
      <StatusBar style="dark" />
      <Stack.Navigator
        initialRouteName={currentUser ? "Main" : "Login"}
        screenOptions={{
          headerShown: false,
        }}
      >
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="SignUp" component={SignUpScreen} />
        <Stack.Screen name="Main" component={AthleteHomeDashboardScreen} options={{ animation: 'none' }} />
        <Stack.Screen name="Profile" component={AthleteProfileScreen} options={{ animation: 'none' }} />
        <Stack.Screen name="AllTests" component={AllTestsScreen} options={{ animation: 'none' }} />
        <Stack.Screen name="ChooseSport" component={AllTestsScreen} options={{ animation: 'none' }} />
        <Stack.Screen name="ChooseYourSport" component={ChooseYourSportScreen} options={{ animation: 'none' }} />
        <Stack.Screen name="ChooseEvent" component={ChooseEventScreen} />
        <Stack.Screen name="SportAssessments" component={SportAssessmentsScreen} />
        <Stack.Screen name="SportsPerformance" component={SportsPerformanceScreen} options={{ animation: 'none' }} />
        <Stack.Screen name="TestInstructions" component={TestInstructionsScreen} />
        <Stack.Screen
          name="Camera"
          component={CameraScreenRoute}
          options={{ animation: 'fade', gestureEnabled: false }}
        />
        <Stack.Screen name="AssessmentResults" component={AssessmentResultsScreen} />
        <Stack.Screen name="OnboardingCarousel" component={OnboardingCarouselScreen} />
        <Stack.Screen name="BasicDetails" component={BasicDetailsScreen} />
        <Stack.Screen name="SportsRecommendation" component={SportsRecommendationScreen} options={{ animation: 'none' }} />
        <Stack.Screen name="OverallProgress" component={OverallProgressDashboardScreen} options={{ animation: 'none' }} />
        <Stack.Screen name="OverallProgressDashboard" component={OverallProgressDashboardScreen} options={{ animation: 'none' }} />
        <Stack.Screen name="AssessmentHistory" component={AssessmentHistoryScreen} options={{ animation: 'none' }} />
        <Stack.Screen name="EditProfile" component={EditProfileScreen} />
        <Stack.Screen name="GovIdentityVerification" component={GovIdentityVerificationScreen} />
        <Stack.Screen name="ManualEntryTest" component={ManualEntryTestScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    Montserrat_600SemiBold,
    Montserrat_700Bold,
    Montserrat_800ExtraBold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
  });
  const [dbReady, setDbReady] = useState(false);

  // App Startup Wiring: Initialize SQLite & Refresh Reference Data from Firestore
  useEffect(() => {
    let cancelled = false;
    async function bootstrapDatabase() {
      try {
        await initDb();
        console.log('[App] SQLite database initialized successfully.');
        await inspectLocalDb();
      } catch (err) {
        console.warn('[App] Startup database initialization warning:', err);
      } finally {
        if (!cancelled) setDbReady(true);
      }
    }

    bootstrapDatabase();
    return () => { cancelled = true; };
  }, []);

  const appReady = (fontsLoaded || Boolean(fontError)) && dbReady;

  useEffect(() => {
    if (appReady && Platform.OS !== 'web') {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [appReady]);

  if (!appReady) {
    if (Platform.OS !== 'web') {
      // Native splash screen stays visible; avoid duplicate React splash
      return null;
    }
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0A0F1D', padding: 24 }}>
        <Text style={{ color: '#38BDF8', fontSize: 32, fontWeight: '800', letterSpacing: 1.5, marginBottom: 6 }}>
          SADHAKA
        </Text>
        <Text style={{ color: '#94A3B8', fontSize: 12, letterSpacing: 0.6, marginBottom: 24 }}>
          AI-Powered Sports Talent Assessment
        </Text>
        <ActivityIndicator size="large" color="#38BDF8" />
      </View>
    );
  }

  return (
    <SafeAreaProvider style={{ flex: 1 }}>
      <AuthProvider>
        <AppNavigator />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
