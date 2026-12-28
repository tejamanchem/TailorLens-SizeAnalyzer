import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

export interface SilhouetteGuideProps {
  pose: 'front' | 'side';
  aligned: boolean;
  hasWarning: boolean;
}

/**
 * Animated SVG silhouette overlay guiding users into A-pose (Front) or neutral profile (Side).
 */
export function SilhouetteGuide({ pose, aligned, hasWarning }: SilhouetteGuideProps) {
  const pulse = useSharedValue(0.65);

  useEffect(() => {
    pulse.value = withRepeat(
      withSequence(withTiming(1, { duration: 1100 }), withTiming(0.65, { duration: 1100 })),
      -1,
      true,
    );
  }, [pulse]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
  }));

  const strokeColor = !aligned ? '#EF4444' : hasWarning ? '#F59E0B' : '#22C55E';

  return (
    <View pointerEvents="none" style={styles.container}>
      <Animated.View style={[styles.svgWrap, animatedStyle]}>
        <Svg viewBox="0 0 180 280" width="100%" height="100%">
          {pose === 'front' ? (
            <>
              <Circle
                cx={90}
                cy={34}
                r={19}
                fill="none"
                stroke={strokeColor}
                strokeWidth={2.5}
                strokeDasharray="6 5"
              />
              <Path
                d="M81 52 L81 62 L52 72 L24 128 L34 134 L60 92 L62 150 L58 262 L76 262 L90 176 L104 262 L122 262 L118 150 L120 92 L146 134 L156 128 L128 72 L99 62 L99 52"
                fill="none"
                stroke={strokeColor}
                strokeWidth={2.5}
                strokeDasharray="6 5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          ) : (
            <>
              <Circle
                cx={92}
                cy={34}
                r={18}
                fill="none"
                stroke={strokeColor}
                strokeWidth={2.5}
                strokeDasharray="6 5"
              />
              <Path
                d="M86 52 L84 65 Q72 95 76 130 Q78 156 80 190 L78 262 L102 262 L100 188 Q109 156 108 128 Q112 96 100 66 L98 52"
                fill="none"
                stroke={strokeColor}
                strokeWidth={2.5}
                strokeDasharray="6 5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <Path
                d="M90 76 L92 146"
                fill="none"
                stroke={strokeColor}
                strokeWidth={2}
                strokeDasharray="3 4"
              />
            </>
          )}
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
  },
  svgWrap: {
    width: '68%',
    height: '82%',
    maxWidth: 280,
    maxHeight: 500,
  },
});
