import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { space } from '@/theme/tokens';
import { Background } from './Background';
import { IconButton } from './Button';
import { Txt } from './Txt';

/** Layout of the screens presented as modals: title, close button, scrolling body, optional footer. */
export function ModalScreen({ title, children, footer, closable = true }: { title: string; children: ReactNode; footer?: ReactNode; closable?: boolean }) {
  const insets = useSafeAreaInsets();
  // iOS page sheets don't overlap the status bar; Android modals do.
  const top = Platform.OS === 'ios' ? space.lg : insets.top + space.sm;
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Background glow={false} />
      <View style={[styles.header, { paddingTop: top }]}>
        <Txt variant="title" style={{ flex: 1 }} numberOfLines={2}>
          {title}
        </Txt>
        {closable && <IconButton icon="close" label="close" onPress={() => router.back()} size={40} />}
      </View>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      {footer && <View style={[styles.footer, { paddingBottom: insets.bottom + space.lg }]}>{footer}</View>}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.xl,
    paddingBottom: space.md,
    gap: space.md,
  },
  body: {
    paddingHorizontal: space.xl,
    paddingBottom: space.xxxl,
    gap: space.xl,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  footer: {
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
});
