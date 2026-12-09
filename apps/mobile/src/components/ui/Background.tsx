import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, Path, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useMode } from '@/theme/surface';
import { color, day } from '@/theme/tokens';

/**
 * The room behind a screen, and the status bar that goes with it.
 * Day: cream paper with the faint diamond weave of a card-room tablecloth.
 * Night (the table): ink-teal gradient, a lamp glow from above, the same weave.
 */
export const Background = memo(function Background({ glow = true }: { glow?: boolean }) {
  const mode = useMode();
  if (mode === 'day') {
    return (
      <View style={[StyleSheet.absoluteFill, { backgroundColor: day.paper }]} pointerEvents="none">
        <StatusBar style="dark" />
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
          <Defs>
            <Pattern id="weaveDay" width={26} height={26} patternUnits="userSpaceOnUse">
              <Path d="M0 13L13 0L26 13L13 26Z" stroke={day.ink} strokeOpacity={0.045} strokeWidth={1} fill="none" />
            </Pattern>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#weaveDay)" />
        </Svg>
      </View>
    );
  }
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <StatusBar style="light" />
      <LinearGradient colors={[color.nightTop, color.night, color.nightBottom]} locations={[0, 0.55, 1]} style={StyleSheet.absoluteFill} />
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          <Pattern id="weave" width={26} height={26} patternUnits="userSpaceOnUse">
            <Path d="M0 13L13 0L26 13L13 26Z" stroke="#E3B562" strokeOpacity={0.035} strokeWidth={1} fill="none" />
          </Pattern>
          <RadialGradient id="lamp" cx="50%" cy="0%" rx="85%" ry="55%">
            <Stop offset="0" stopColor="#E3B562" stopOpacity={glow ? 0.13 : 0} />
            <Stop offset="1" stopColor="#E3B562" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="vignette" cx="50%" cy="55%" rx="80%" ry="70%">
            <Stop offset="0.6" stopColor="#000" stopOpacity={0} />
            <Stop offset="1" stopColor="#000" stopOpacity={0.45} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#weave)" />
        <Rect width="100%" height="100%" fill="url(#lamp)" />
        <Rect width="100%" height="100%" fill="url(#vignette)" />
      </Svg>
    </View>
  );
});
