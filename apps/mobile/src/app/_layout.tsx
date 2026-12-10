import { BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque';
import { Fraunces_600SemiBold, Fraunces_700Bold, Fraunces_900Black, useFonts } from '@expo-google-fonts/fraunces';
import { Geist_400Regular, Geist_500Medium, Geist_600SemiBold } from '@expo-google-fonts/geist';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Background } from '@/components/ui/Background';
import { configureFeedback } from '@/feedback';
import { I18nProvider, resolveLang } from '@/i18n';
import { PrefsProvider, usePrefs } from '@/state/prefs';
import { Surface } from '@/theme/surface';
import { day } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync().catch(() => {});

// Screens are see-through: the paper is drawn once, behind them all. The table draws its own room.
const navTheme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: 'transparent', card: day.paper, primary: day.ink, text: day.ink, border: day.rule },
};

export default function RootLayout() {
  // Fonts ship inside the app: nothing is fetched at runtime.
  const [fontsLoaded] = useFonts({
    Fraunces_600SemiBold,
    Fraunces_700Bold,
    Fraunces_900Black,
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
    Geist_400Regular,
    Geist_500Medium,
    Geist_600SemiBold,
  });
  if (!fontsLoaded) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: day.paper }}>
      <SafeAreaProvider>
        <PrefsProvider>
          <App />
        </PrefsProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

// A table covers everything, even a modal it was opened from (e.g. an invite link).
const room = {
  presentation: 'fullScreenModal',
  gestureEnabled: false,
  animation: 'fade',
  contentStyle: { backgroundColor: day.paper },
} as const;

const modal = {
  presentation: 'modal',
  contentStyle: { backgroundColor: day.paper },
} as const;

function App() {
  const { settings } = usePrefs();
  useEffect(() => {
    configureFeedback({ sound: settings.sound, haptics: settings.haptics });
  }, [settings.sound, settings.haptics]);
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  return (
    <I18nProvider lang={resolveLang(settings.lang)}>
      <Surface mode="day">
        <ThemeProvider value={navTheme}>
          <View style={{ flex: 1 }}>
            <Background />
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: 'transparent' },
                animation: 'fade_from_bottom',
              }}
            >
              <Stack.Screen name="index" options={{ presentation: 'card' }} />
              <Stack.Screen name="games" options={{ presentation: 'card', animation: 'slide_from_right' }} />
              <Stack.Screen name="room/[code]" options={room} />
              <Stack.Screen name="solo" options={room} />
              <Stack.Screen name="join" options={modal} />
              <Stack.Screen name="profile" options={modal} />
              <Stack.Screen name="settings" options={modal} />
              <Stack.Screen name="rules" options={modal} />
            </Stack>
          </View>
        </ThemeProvider>
      </Surface>
    </I18nProvider>
  );
}
