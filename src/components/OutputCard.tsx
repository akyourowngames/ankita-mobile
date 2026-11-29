import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { OutputArtifact } from '../assistant/outputs';
import { useApp } from '../core/AppContext';
import { useTheme } from '../theme/Theme';
import { METRICS, RADIUS, SPACING } from '../theme/tokens';
import { Icon, useUI } from './UI';
import { useOutputPreview } from './OutputPreviewHost';

const local = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, minHeight: METRICS.toolCardHeight, padding: SPACING.md, borderWidth: METRICS.hairline, borderRadius: RADIUS.card }, copy: { flex: 1, minWidth: 0, gap: SPACING.xxs } });
const KIND: Record<string, { icon: 'document-text-outline' | 'grid-outline' | 'checkbox-outline' | 'calendar-outline' | 'code-slash-outline'; label: string }> = {
  document: { icon: 'document-text-outline', label: 'Document' },
  table: { icon: 'grid-outline', label: 'Table' },
  checklist: { icon: 'checkbox-outline', label: 'Checklist' },
  calendar: { icon: 'calendar-outline', label: 'Calendar' },
  code: { icon: 'code-slash-outline', label: 'Code' },
};
export function OutputCard({ artifact }: { artifact: OutputArtifact }) {
  const app = useApp(), s = useUI(), t = useTheme(), open = useOutputPreview();
  const current = app.state.assistant.artifacts.find(item => item.id === artifact.id);
  if (!current) return null;
  const kind = KIND[current.kind] || KIND.document;
  return <Pressable accessibilityRole="button" accessibilityLabel={`Preview ${current.title}`} onPress={() => open(current.id)} style={[local.row, { backgroundColor: t.surface, borderColor: t.border }]}>
      <View style={[s.toolButton, { width: METRICS.touch, height: METRICS.touch, justifyContent: 'center', backgroundColor: t.elevated }]}><Icon name={kind.icon} color={t.accent} /></View>
      <View style={local.copy}><Text numberOfLines={1} style={s.label}>{current.title}</Text><Text style={s.caption}>{kind.label} · {new Date(current.updatedAt).toLocaleDateString()}</Text></View><Icon name="chevron-forward" small color={t.muted} />
    </Pressable>;
}
