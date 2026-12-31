import React, { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { POSE_CONNECTIONS } from '../pose/poseConstants';
import colors from '../theme/colors';

/**
 * Draws MediaPipe's 33 keypoints + bones over the camera preview.
 * High-performance batched SVG Path drawing eliminates 70+ separate
 * Line and Circle DOM nodes per frame, preventing JS bridge lag.
 */
function SkeletonOverlay({
  keypoints,
  width,
  height,
  minConfidence = 0.5,
  showLowConfidence = true,
}) {
  const { normalBonesPath, lowBonesPath, normalJointsPath, lowJointsPath, hasJoints } = useMemo(() => {
    if (!keypoints?.length || !width || !height) {
      return { normalBonesPath: '', lowBonesPath: '', normalJointsPath: '', lowJointsPath: '', hasJoints: false };
    }

    const jointsOut = new Array(keypoints.length);
    let normalJointsD = '';
    let lowJointsD = '';

    for (let i = 0; i < keypoints.length; i++) {
      const kp = keypoints[i];
      const x = typeof kp.screenX === 'number' ? kp.screenX : kp.x * width;
      const y = typeof kp.screenY === 'number' ? kp.screenY : kp.y * height;
      const low = kp.isLowConfidence ?? kp.confidence < minConfidence;
      jointsOut[i] = { x, y, low };

      const r = low ? 3 : 4;
      // High-performance SVG circle arc
      const dotPath = `M ${(x - r).toFixed(1)} ${y.toFixed(1)} a ${r} ${r} 0 1,0 ${(r * 2)} 0 a ${r} ${r} 0 1,0 -${(r * 2)} 0 `;
      if (low) {
        if (showLowConfidence) lowJointsD += dotPath;
      } else {
        normalJointsD += dotPath;
      }
    }

    let normalBonesD = '';
    let lowBonesD = '';

    for (let i = 0; i < POSE_CONNECTIONS.length; i++) {
      const [a, b] = POSE_CONNECTIONS[i];
      const ja = jointsOut[a];
      const jb = jointsOut[b];
      if (!ja || !jb) continue;
      const isLow = ja.low || jb.low;
      if (isLow && !showLowConfidence) continue;

      const seg = `M ${ja.x.toFixed(1)} ${ja.y.toFixed(1)} L ${jb.x.toFixed(1)} ${jb.y.toFixed(1)} `;
      if (isLow) {
        lowBonesD += seg;
      } else {
        normalBonesD += seg;
      }
    }

    return {
      normalBonesPath: normalBonesD,
      lowBonesPath: lowBonesD,
      normalJointsPath: normalJointsD,
      lowJointsPath: lowJointsD,
      hasJoints: true,
    };
  }, [keypoints, width, height, minConfidence, showLowConfidence]);

  if (!hasJoints) return null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width={width} height={height}>
        {normalBonesPath ? (
          <Path
            d={normalBonesPath}
            stroke={colors.hudCyan}
            strokeWidth={2.5}
            strokeLinecap="round"
          />
        ) : null}
        {lowBonesPath ? (
          <Path
            d={lowBonesPath}
            stroke="rgba(6, 182, 212, 0.25)"
            strokeWidth={1.5}
            strokeLinecap="round"
          />
        ) : null}
        {normalJointsPath ? (
          <Path
            d={normalJointsPath}
            fill={colors.hudLime}
            stroke={colors.darkCanvas}
            strokeWidth={1}
          />
        ) : null}
        {lowJointsPath ? (
          <Path
            d={lowJointsPath}
            fill="rgba(148, 163, 184, 0.45)"
          />
        ) : null}
      </Svg>
    </View>
  );
}

export default memo(SkeletonOverlay);
