import { Ionicons } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../components/ui';
import { colors, font, space } from '../lib/theme';
import { useAuth } from '../providers/AuthProvider';

const SLIDES = [
  {
    icon: 'people' as const,
    tint: colors.primary,
    title: 'Stay close to\nyour family',
    body: 'See where your loved ones are on one private map — whether they are across town or in another city.',
  },
  {
    icon: 'shield-checkmark' as const,
    tint: colors.accent,
    title: 'Built on trust\nand consent',
    body: 'Everyone chooses to share. Pause any time — your family sees “Sharing paused”, never a hidden location.',
  },
  {
    icon: 'alert-circle' as const,
    tint: colors.danger,
    title: 'Help is one\nhold away',
    body: 'Hold the SOS button to alert your whole family with your exact location in an emergency.',
  },
];

export default function Onboarding() {
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const list = useRef<FlatList>(null);
  const { completeOnboarding } = useAuth();
  const last = index === SLIDES.length - 1;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.top}>
        <View style={styles.brand}>
          <Ionicons name="location" size={18} color="#fff" />
        </View>
        <Text style={styles.brandText}>Kinmap</Text>
        <View style={{ flex: 1 }} />
        {!last && (
          <Pressable onPress={completeOnboarding} hitSlop={12}>
            <Text style={styles.skip}>Skip</Text>
          </Pressable>
        )}
      </View>

      <FlatList
        ref={list}
        data={SLIDES}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(s) => s.title}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item }) => (
          <View style={[styles.slide, { width }]}>
            <View style={[styles.art, { backgroundColor: item.tint + '14' }]}>
              <View style={[styles.artInner, { backgroundColor: item.tint + '22' }]}>
                <View style={[styles.artCore, { backgroundColor: item.tint }]}>
                  <Ionicons name={item.icon} size={56} color="#fff" />
                </View>
              </View>
            </View>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.body}>{item.body}</Text>
          </View>
        )}
      />

      <View style={styles.footer}>
        <View style={styles.dots}>
          {SLIDES.map((s, i) => (
            <View key={s.title} style={[styles.dot, i === index && styles.dotActive]} />
          ))}
        </View>
        <Button
          title={last ? 'Get started' : 'Next'}
          icon={last ? 'arrow-forward' : undefined}
          onPress={() => {
            if (last) return completeOnboarding();
            list.current?.scrollToIndex({ index: index + 1, animated: true });
            setIndex(index + 1);
          }}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#fff' },
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.xl, paddingTop: space.md, gap: 8 },
  brand: { width: 30, height: 30, borderRadius: 9, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  brandText: { fontSize: 18, fontWeight: '800', color: colors.text, letterSpacing: -0.3 },
  skip: { ...font.bodyStrong, color: colors.textMuted },
  slide: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xxl },
  art: { width: 250, height: 250, borderRadius: 125, alignItems: 'center', justifyContent: 'center', marginBottom: 40 },
  artInner: { width: 180, height: 180, borderRadius: 90, alignItems: 'center', justifyContent: 'center' },
  artCore: { width: 112, height: 112, borderRadius: 56, alignItems: 'center', justifyContent: 'center' },
  title: { ...font.h1, fontSize: 30, textAlign: 'center', lineHeight: 36 },
  body: { ...font.body, color: colors.textMuted, textAlign: 'center', marginTop: space.md, lineHeight: 22 },
  footer: { paddingHorizontal: space.xl, paddingBottom: space.xl },
  dots: { flexDirection: 'row', justifyContent: 'center', marginBottom: space.xl, gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.border },
  dotActive: { width: 24, backgroundColor: colors.primary },
});
