import React, { memo, type ReactNode } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Icon, useUI } from './UI';
import { useTheme } from '../theme/Theme';
import { FONT_SIZE as F, METRICS as M, RADIUS as R, SPACING as S, TYPE } from '../theme/tokens';

const local = StyleSheet.create({
  h1: { fontFamily: TYPE.display, fontWeight: '600', fontSize: F.title + 2, lineHeight: M.titleLine - 6, letterSpacing: M.letterSpacing },
  h2: { fontFamily: TYPE.display, fontWeight: '600', fontSize: F.title, lineHeight: 26 },
  h3: { fontFamily: TYPE.strong, fontWeight: '600', fontSize: F.body, lineHeight: M.textLine },
  paragraph: { minWidth: 0 },
  listRow: { flexDirection: 'row', alignItems: 'flex-start', gap: S.sm, minWidth: 0 },
  bullet: { minWidth: S.md, fontFamily: TYPE.strong, fontWeight: '600' },
  quote: { borderLeftWidth: 2, paddingLeft: S.md, paddingVertical: S.xs },
  rule: { height: StyleSheet.hairlineWidth, marginVertical: S.xs },
  inlineCode: { fontFamily: TYPE.code, backgroundColor: '#FFFFFF14', borderRadius: R.tail / 2, paddingHorizontal: S.xs },
});

const HEADING = /^(#{1,6})\s+(.*)$/;
const UNORDERED = /^(\s*)[-*+]\s+(.*)$/;
const ORDERED = /^(\s*)(\d+)[.)]\s+(.*)$/;
const QUOTE = /^\s*>\s?(.*)$/;
const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const INLINE = /(\*\*[^*\n]+\*\*|\*[^*\n]+\*|__[^_\n]+__|_[^_\n]+_|`[^`\n]+`|~~[^~\n]+~~|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g;

export const MessageBody = memo(function MessageBody({ content }: { content: string }) {
  const s = useUI(), t = useTheme();
  const inline = (text: string): ReactNode[] => text.split(INLINE).filter(part => part !== '').map((part, index) => {
    const link = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(part);
    if (link) return <Text key={index} style={{ color: t.accent }} onPress={() => void Linking.openURL(link[2]).catch(() => {})}>{link[1]}</Text>;
    if (part.startsWith('**') && part.endsWith('**')) return <Text key={index} style={{ fontWeight: '600' }}>{part.slice(2, -2)}</Text>;
    if (part.startsWith('__') && part.endsWith('__')) return <Text key={index} style={{ fontWeight: '600' }}>{part.slice(2, -2)}</Text>;
    if ((part.startsWith('*') && part.endsWith('*')) || (part.startsWith('_') && part.endsWith('_'))) return <Text key={index} style={{ fontStyle: 'italic' }}>{part.slice(1, -1)}</Text>;
    if (part.startsWith('~~') && part.endsWith('~~')) return <Text key={index} style={{ textDecorationLine: 'line-through' }}>{part.slice(2, -2)}</Text>;
    if (part.startsWith('`') && part.endsWith('`')) return <Text key={index} style={local.inlineCode}>{part.slice(1, -1)}</Text>;
    return part;
  });

  const indent = (spaces: string) => Math.min(Math.floor(spaces.length / 2), 3) * S.md;
  const renderText = (text: string, key: string) => {
    const nodes: ReactNode[] = [];
    let paragraph: string[] = [];
    const flush = () => {
      if (!paragraph.length) return;
      nodes.push(<Text selectable key={`p-${key}-${nodes.length}`} style={s.body}>{inline(paragraph.join(' '))}</Text>);
      paragraph = [];
    };
    for (const raw of text.split('\n')) {
      const line = raw.trimEnd();
      if (!line.trim()) { flush(); continue; }
      const heading = HEADING.exec(line.trimStart());
      if (heading) {
        flush();
        const level = heading[1].length;
        nodes.push(<Text selectable key={`h-${key}-${nodes.length}`} style={level === 1 ? local.h1 : level === 2 ? local.h2 : local.h3}>{inline(heading[2])}</Text>);
        continue;
      }
      if (RULE.test(line)) { flush(); nodes.push(<View key={`rule-${key}-${nodes.length}`} style={[local.rule, { backgroundColor: t.border }]} />); continue; }
      const quote = QUOTE.exec(line);
      if (quote) {
        flush();
        nodes.push(<View key={`q-${key}-${nodes.length}`} style={[local.quote, { borderColor: t.accent }]}><Text selectable style={s.secondary}>{inline(quote[1])}</Text></View>);
        continue;
      }
      const ordered = ORDERED.exec(line);
      if (ordered) {
        flush();
        nodes.push(<View key={`ol-${key}-${nodes.length}`} style={[local.listRow, { paddingLeft: indent(ordered[1]) }]}><Text style={[s.body, local.bullet]}>{ordered[2]}.</Text><Text selectable style={[s.body, s.flex]}>{inline(ordered[3])}</Text></View>);
        continue;
      }
      const bullet = UNORDERED.exec(line);
      if (bullet) {
        flush();
        nodes.push(<View key={`ul-${key}-${nodes.length}`} style={[local.listRow, { paddingLeft: indent(bullet[1]) }]}><Text style={[s.body, local.bullet]}>•</Text><Text selectable style={[s.body, s.flex]}>{inline(bullet[2])}</Text></View>);
        continue;
      }
      paragraph.push(line.trim());
    }
    flush();
    return nodes;
  };

  const parts = content.split(/```([^\n]*)\n([\s\S]*?)(?:```|$)/g);
  const rendered: ReactNode[] = [];
  for (let index = 0; index < parts.length; index += 3) {
    if (parts[index]) rendered.push(<View key={`text-${index}`} style={s.smallGap}>{renderText(parts[index], String(index))}</View>);
    if (parts[index + 2] !== undefined) rendered.push(<View key={`code-${index}`} style={s.code}>
      <View style={s.spread}><Text style={s.caption}>{parts[index + 1] || 'Code'}</Text><Pressable accessibilityRole="button" accessibilityLabel="Copy code" style={s.toolButton} onPress={() => void Clipboard.setStringAsync(parts[index + 2])}><Icon name="copy-outline" small color={t.muted} /><Text style={s.caption}>Copy</Text></Pressable></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}><Text selectable style={s.codeText}>{parts[index + 2].trimEnd()}</Text></ScrollView>
    </View>);
  }
  return <View style={s.smallGap}>{rendered}</View>;
});
