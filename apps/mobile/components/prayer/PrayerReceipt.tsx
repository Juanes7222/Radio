import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PrayerLight } from './PrayerLight';
import { PrayerAction, prayerLayout } from './PrayerScaffold';
import { SubmissionCode } from '@/components/station/SubmissionCode';
import { Colors, Spacing } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';

export function PrayerReceipt({ onHistory, onBack, deletionCode }: { onHistory: () => void; onBack: () => void; deletionCode: string }) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();

  return (
    <ScrollView contentContainerStyle={[prayerLayout.column, styles.scroll, { paddingBottom: insets.bottom + Spacing.lg }]}>
      <Animated.View entering={reduceMotion ? undefined : FadeIn.duration(220)} style={styles.receipt}>
        <PrayerLight width={156} />
        <View style={styles.message}>
          <Ionicons name="checkmark-circle-outline" size={24} color={Colors.success} aria-hidden />
          <Text style={[prayerLayout.title, styles.center]} accessibilityRole="header">Tu petición fue recibida</Text>
          <Text style={[prayerLayout.body, styles.center]}>
            Gracias por compartirla. Puedes consultarla en Mis peticiones.
          </Text>
        </View>
        <SubmissionCode code={deletionCode} />
        <View style={styles.actions}>
          <PrayerAction primary label="Ver mis peticiones" icon="journal-outline" onPress={onHistory} />
          <PrayerAction label="Volver a Oración" onPress={onBack} />
        </View>
      </Animated.View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: 'center', paddingTop: Spacing.lg },
  receipt: { width: '100%', maxWidth: 344, alignSelf: 'center', alignItems: 'center', gap: Spacing.lg },
  message: { gap: Spacing.sm, alignItems: 'center' },
  center: { textAlign: 'center' },
  actions: { width: '100%', gap: Spacing.sm },
});
