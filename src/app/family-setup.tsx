import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Banner, Button, Card, TextField } from '../components/ui';
import { colors, font, radius, space } from '../lib/theme';
import { useAuth } from '../providers/AuthProvider';
import { useFamily } from '../providers/FamilyProvider';

export default function FamilySetup() {
  const params = useLocalSearchParams<{ mode?: string }>();
  const [mode, setMode] = useState<'create' | 'join'>(params.mode === 'join' ? 'join' : 'create');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { createFamily, joinFamily, families } = useFamily();
  const { profile, signOut } = useAuth();
  const router = useRouter();
  const firstFamily = families.length === 0;

  const done = () => {
    if (!firstFamily && router.canGoBack()) router.back();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {!firstFamily && (
            <Pressable onPress={() => router.back()} hitSlop={10} style={{ marginBottom: space.lg }}>
              <Ionicons name="arrow-back" size={24} color={colors.text} />
            </Pressable>
          )}
          <Text style={font.h1}>{firstFamily ? `Hi ${profile?.display_name?.split(' ')[0] ?? 'there'} 👋` : 'Add a family'}</Text>
          <Text style={[font.body, { color: colors.textMuted, marginTop: 6, marginBottom: space.xl }]}>
            {firstFamily
              ? 'Start a new family circle or join one with an invite code.'
              : 'You can belong to as many families as you like and switch between them.'}
          </Text>

          <View style={styles.segment}>
            {(['create', 'join'] as const).map((m) => (
              <Pressable
                key={m}
                onPress={() => {
                  setMode(m);
                  setError(null);
                }}
                style={[styles.segBtn, mode === m && styles.segActive]}
              >
                <Ionicons name={m === 'create' ? 'add-circle-outline' : 'enter-outline'} size={18} color={mode === m ? colors.primary : colors.textMuted} />
                <Text style={[styles.segText, mode === m && { color: colors.primary }]}>{m === 'create' ? 'Create family' : 'Join family'}</Text>
              </Pressable>
            ))}
          </View>

          <Card style={{ padding: space.lg }}>
            {mode === 'create' ? (
              <>
                <TextField
                  label="Family name"
                  icon="home-outline"
                  placeholder="e.g. The Sharmas"
                  value={name}
                  onChangeText={setName}
                  maxLength={40}
                />
                <Text style={[font.small, { marginBottom: space.lg }]}>
                  You'll get a 6-character invite code to share with your family.
                </Text>
                {!!error && (
                  <View style={{ marginBottom: space.lg }}>
                    <Banner tone="danger" icon="alert-circle" text={error} />
                  </View>
                )}
                <Button
                  title="Create family"
                  icon="sparkles-outline"
                  onPress={async () => {
                    if (!name.trim()) return setError('Give your family a name');
                    try {
                      setError(null);
                      await createFamily(name);
                      done();
                    } catch (e: any) {
                      setError(e.message);
                    }
                  }}
                />
              </>
            ) : (
              <>
                <Text style={[font.small, { fontWeight: '600', color: colors.text, marginBottom: 6 }]}>Invite code</Text>
                <TextInput
                  value={code}
                  onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
                  placeholder="ABC234"
                  placeholderTextColor={colors.textFaint}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={6}
                  style={styles.codeInput}
                />
                <Text style={[font.small, { marginVertical: space.lg }]}>
                  Ask a family member for the code shown in their Family tab. Joining means they'll see your location while you share it.
                </Text>
                {!!error && (
                  <View style={{ marginBottom: space.lg }}>
                    <Banner tone="danger" icon="alert-circle" text={error} />
                  </View>
                )}
                <Button
                  title="Join family"
                  icon="enter-outline"
                  disabled={code.length !== 6}
                  onPress={async () => {
                    try {
                      setError(null);
                      await joinFamily(code);
                      done();
                    } catch (e: any) {
                      setError(/Invalid invite/.test(e.message) ? 'That code is not valid. Check it and try again.' : e.message);
                    }
                  }}
                />
              </>
            )}
          </Card>

          {firstFamily && (
            <Pressable onPress={signOut} style={{ alignSelf: 'center', marginTop: space.xxl }} hitSlop={8}>
              <Text style={[font.bodyStrong, { color: colors.textMuted }]}>Sign out</Text>
            </Pressable>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.xl, paddingTop: space.xxl },
  segment: {
    flexDirection: 'row',
    backgroundColor: '#E9EBF3',
    borderRadius: radius.md,
    padding: 4,
    marginBottom: space.lg,
  },
  segBtn: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', height: 42, borderRadius: 10 },
  segActive: { backgroundColor: '#fff', elevation: 2, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
  segText: { fontSize: 14.5, fontWeight: '700', color: colors.textMuted },
  codeInput: {
    height: 64,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: '#F8FAFC',
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: 10,
    textAlign: 'center',
    color: colors.text,
  },
});
