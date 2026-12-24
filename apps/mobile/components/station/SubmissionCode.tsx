import * as Clipboard from 'expo-clipboard';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { StationAction } from './StationAction';
import { Colors, Radii, Spacing, Typography } from '@/constants/theme';

export function SubmissionCode({ code }: { code: string }) {
  if (!code) return null;

  return (
    <View style={styles.card}>
      <Text style={styles.body}>Guarda este código privado para eliminar tu envío desde la Política de Tratamiento de Datos.</Text>
      <Text style={styles.code} selectable>{code}</Text>
      <StationAction style={styles.action} accessibilityRole="button" onPress={() => {
        void Clipboard.setStringAsync(code).then(() => Alert.alert('Código copiado')).catch(() => {
          Alert.alert('No se pudo copiar', 'Mantén presionado el código para seleccionarlo.');
        });
      }}>
        <Text style={styles.actionText}>Copiar código</Text>
      </StationAction>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { alignSelf: 'stretch', gap: Spacing.sm, padding: Spacing.md, borderRadius: Radii.md, borderWidth: 1, borderColor: Colors.border },
  body: { ...Typography.caption, color: Colors.textSoft },
  code: { ...Typography.body, color: Colors.text },
  action: { justifyContent: 'center', minHeight: 48, alignSelf: 'flex-start' },
  actionText: { ...Typography.label, color: Colors.signalLight },
});
