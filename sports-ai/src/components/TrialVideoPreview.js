import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import colors from '../theme/colors';
import typography from '../theme/typography';
import { getBackendBaseUrl } from '../config/apiConfig';

/**
 * Normalizes video URIs across platforms:
 * - Resolves relative backend API paths (/api/v1/...) against configured backend origin.
 * - On native (Android/iOS), prefixes raw filesystem paths starting with '/' with 'file://'.
 */
export function normalizeVideoUri(uri) {
  if (!uri || typeof uri !== 'string') return null;
  const trimmed = uri.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/api/')) {
    try {
      const origin = getBackendBaseUrl().replace(/\/api\/v1\/?$/, '');
      return `${origin}${trimmed}`;
    } catch (e) {
      return trimmed;
    }
  }
  if (Platform.OS !== 'web' && trimmed.startsWith('/') && !trimmed.startsWith('file://')) {
    return `file://${trimmed}`;
  }
  return trimmed;
}

let expoVideo = null;
try {
  expoVideo = require('expo-video');
} catch (e) {
  expoVideo = null;
}

// Error boundary to protect against unhandled native player crashes
class VideoErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(err) {
    console.log('[TrialVideoPreview] Video playback error caught by boundary:', err?.message || err);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback || null;
    }
    return this.props.children;
  }
}

// Dedicated component to safely call expo-video hook unconditionally
function ExpoVideoPlayerInner({ videoUri, duration, timeText }) {
  const player = expoVideo.useVideoPlayer(videoUri, (p) => {
    p.loop = true;
    p.play();
  });

  return (
    <View style={styles.container}>
      <expoVideo.VideoView
        style={styles.nativeVideo}
        player={player}
        nativeControls={true}
        allowsFullscreen={true}
        allowsPictureInPicture={true}
        contentFit="contain"
      />
      <View style={styles.badgeOverlay}>
        <View style={styles.recDot} />
        <Text style={styles.recText}>CAPTURED TRIAL FOOTAGE</Text>
        <Text style={styles.recDurationText}>{duration}s</Text>
      </View>
    </View>
  );
}

function NativeVideoFallback({ videoUri, duration, timeText }) {
  const fileName = videoUri ? videoUri.split('/').pop() : 'trial_video.mp4';

  return (
    <View style={styles.container}>
      <View style={styles.fallbackContainer}>
        <View style={styles.badgeOverlay}>
          <View style={styles.recDot} />
          <Text style={styles.recText}>CAPTURED TRIAL FOOTAGE</Text>
          <Text style={styles.recDurationText}>{duration}s</Text>
        </View>

        <View style={styles.fallbackCenterContent}>
          <View style={styles.fallbackIconBox}>
            <MaterialIcons name="videocam" size={38} color={colors.primary} />
          </View>
          <Text style={styles.fallbackTitle}>Trial Video Recorded</Text>
          <Text style={styles.fallbackSubtitle} numberOfLines={1}>
            {fileName}
          </Text>
        </View>

        <View style={styles.bottomBar}>
          <MaterialIcons name="storage" size={16} color={colors.hudCyan} />
          <Text style={styles.bottomBarText} numberOfLines={1}>
            {videoUri}
          </Text>
          <Text style={styles.bottomBarDuration}>{duration}s • {timeText}</Text>
        </View>
      </View>
    </View>
  );
}

export default function TrialVideoPreview({
  videoUri,
  duration = 30,
  timeText = 'Today',
  testTitle = 'Athletic Assessment',
}) {
  const normalizedUri = normalizeVideoUri(videoUri);

  // Fallback when no video recording was attached (e.g. manual assessment)
  if (!normalizedUri) {
    return (
      <View style={styles.container}>
        <View style={styles.noVideoCard}>
          <View style={styles.noVideoIconBox}>
            <MaterialIcons name="insights" size={32} color={colors.primary} />
          </View>
          <Text style={styles.noVideoTitle}>Biomechanical Landmark Telemetry</Text>
          <Text style={styles.noVideoSubtitle}>
            Real-time pose coordinates and joint kinetics were captured directly by MediaPipe AI.
          </Text>
        </View>
      </View>
    );
  }

  // 1. Web Environment: Render full HTML5 <video> player with controls
  if (Platform.OS === 'web') {
    const isLocalFileUri = normalizedUri.startsWith('file://');
    if (isLocalFileUri) {
      return (
        <NativeVideoFallback
          videoUri={normalizedUri}
          duration={duration}
          timeText={timeText}
        />
      );
    }

    return (
      <View style={styles.container}>
        <video
          src={normalizedUri}
          controls
          playsInline
          autoPlay
          muted
          loop
          preload="metadata"
          style={{
            width: '100%',
            height: '100%',
            minHeight: 220,
            maxHeight: 280,
            borderRadius: 14,
            backgroundColor: '#0B0F19',
            objectFit: 'contain',
            display: 'block',
          }}
        />
        <View style={styles.webBadgeOverlay}>
          <View style={styles.recDot} />
          <Text style={styles.recText}>CAPTURED TRIAL FOOTAGE</Text>
          <Text style={styles.recDurationText}>{duration}s</Text>
        </View>
      </View>
    );
  }

  // 2. Native Environment: If expo-video is available, render ExpoVideoPlayerInner with ErrorBoundary
  if (expoVideo && typeof expoVideo.useVideoPlayer === 'function' && expoVideo.VideoView) {
    return (
      <VideoErrorBoundary
        fallback={
          <NativeVideoFallback
            videoUri={normalizedUri}
            duration={duration}
            timeText={timeText}
          />
        }
      >
        <ExpoVideoPlayerInner
          videoUri={normalizedUri}
          duration={duration}
          timeText={timeText}
        />
      </VideoErrorBoundary>
    );
  }

  // 3. Fallback when expo-video is not linked
  return (
    <NativeVideoFallback
      videoUri={normalizedUri}
      duration={duration}
      timeText={timeText}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    aspectRatio: 16 / 9,
    minHeight: 180,
    maxHeight: 260,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#0B0F19',
    position: 'relative',
    marginTop: 10,
    marginBottom: 4,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  nativeVideo: {
    width: '100%',
    height: '100%',
  },
  fallbackContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#0F172A',
    padding: 16,
    position: 'relative',
  },
  fallbackCenterContent: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackIconBox: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(56, 189, 248, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.3)',
  },
  fallbackTitle: {
    ...typography.labelBold,
    color: '#F8FAFC',
    fontSize: 15,
    marginBottom: 4,
  },
  fallbackSubtitle: {
    ...typography.bodyMd,
    color: colors.hudCyan,
    fontSize: 12,
    textAlign: 'center',
  },
  badgeOverlay: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    zIndex: 5,
  },
  webBadgeOverlay: {
    position: 'absolute',
    top: 10,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    zIndex: 5,
    pointerEvents: 'none',
  },
  recDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
  },
  recText: {
    ...typography.labelSm,
    fontSize: 9,
    fontWeight: '800',
    color: '#F8FAFC',
    letterSpacing: 0.5,
  },
  recDurationText: {
    ...typography.labelSm,
    fontSize: 10,
    fontWeight: '700',
    color: colors.hudCyan,
    marginLeft: 4,
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.9)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.1)',
  },
  bottomBarText: {
    ...typography.labelSm,
    color: '#F8FAFC',
    fontSize: 11,
    flex: 1,
  },
  bottomBarDuration: {
    ...typography.labelSm,
    color: colors.hudCyan,
    fontSize: 11,
    fontWeight: '700',
  },
  noVideoCard: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    backgroundColor: colors.surfaceContainer,
  },
  noVideoIconBox: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  noVideoTitle: {
    ...typography.labelBold,
    color: colors.textPrimary,
    fontSize: 14,
    marginBottom: 4,
  },
  noVideoSubtitle: {
    ...typography.bodyMd,
    color: colors.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
  },
});
